import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {jamo,similarity,findIn,endingOf,allowedEndings,minSyllablesOf,gate,judgeLine,nextTake,checkSpec,HIT,MISS,
 DRAMA_JUDGE_VERSION,CALL_RULES,CALL_WORDS,CALL_CELLS,callCheck,callCellId,expandCallCell} from '../tools/lib/드라마판정.mjs';
import {dramaReviewRows,dramaSpecOf} from '../tools/lib/drama-spec-review-unit.mjs';
import ep05 from '../experiences/drama/s1/ep05.mjs';
import ep06 from '../experiences/drama/s1/ep06.mjs';
import {여섯호칭,조사,이름,표,본보기줄,원문명세,어절꼴,칸표경우,문예} from './fixtures/부르는말-본보기.mjs';
import {STR} from '../experiences/drama/pilot/strings.mjs';
// 드라마 말하기 대사 판정(2026-10-29, docs/드라마말하기_기획.md §3-4·§4-1·§4-2): 자모 닮음, 끝맺음·높임, 길이, 빠진 말, 소리 관문, 테이크 다음 걸음, 칸 명세 점검.
// 네트워크·모델을 부르지 않는다. 대사는 1화 장면 1의 시안이다(대본 확정 전).

const L1={id:'ep1-s1-1',line:'교수님, 안녕하세요.',to:'professor',keys:[{word:'안녕하세요'}]};
const L2={id:'ep1-s1-2',line:'저는 몽골에서 온 바야르예요.',to:'professor',names:['바야르'],keys:[{word:'몽골에서'}]};
const L3={id:'ep1-s1-3',line:'과제에 대해 질문이 있어서 왔어요.',to:'professor',keys:[{word:'과제'},{word:'질문이 있어서',alts:['질문이 있어요','여쭤볼 게 있어서']}],variants:['과제 때문에 여쭤볼 게 있어서 왔어요.']};
const L4={id:'ep1-s1-4',line:'제출 기한이 언제까지예요?',to:'professor',keys:[{word:'언제까지'},{word:'제출 기한'}]};
const L5={id:'ep1-s1-5',line:'감사합니다. 다음 주에 뵙겠습니다.',to:'professor',keys:[{word:'감사합니다',alts:['감사해요','고맙습니다']},{word:'다음 주에 뵙겠습니다'}]};
const F1={id:'ep1-s2-1',line:'고마워, 내일 봐.',to:'friend',ending:['plain'],keys:[{word:'고마워'}]};
const SPECS=[L1,L2,L3,L4,L5,F1];
const say=(spec,transcript,extra={})=>judgeLine(spec,{transcript,...extra});

test('일반 대사의 행마다 시각, 장소와 대수를 짝지으며 완성된 절의 순서는 자유다',()=>{
 for(const [first,second] of [
  ['오전 9시에는','오후 3시에는'],['오전 9시','오후 9시'],['1호점에서는','2호점에서는'],['1번 정류장','2번 정류장'],
  ['9시에는 학생을 30명,','10시에는 학생을 30명,']
 ]){
  const model=first+' 버스 두 대, '+second+' 버스 세 대를 보냅니다.';
  const grade=answer=>{
   const result=say({line:model,to:'staff',keys:[]},answer);
   return [result.sure,result.checks.numbers];
  };
  assert.deepEqual(grade(model),[true,false],model);
  assert.deepEqual(grade(second+' 버스 세 대, '+first+' 버스 두 대를 보냅니다.'),[true,false],model);
  assert.deepEqual(grade(first+' 버스 세 대, '+second+' 버스 두 대를 보냅니다.'),[false,true],model);
  assert.deepEqual(grade('버스 세 대, 버스 두 대를 보냅니다.'),[false,false],model);
 }
});
test('연령과 참가 인원이 화제 뒤에 와도 전해 들은 말을 차량으로 세지 않는다',()=>{
 for(const topic of ['이번 학기에는','아침에는','저희는']){
  const spec={line:topic+' 20대 학생을 30명 모집했고 내일 공연을 한다고 해서 의상을 미리 예약했습니다.',keys:[],to:'staff'};
  const answer='20대 학생을 서른 명 모집했고 내일 공연을 한대 그래서 의상을 미리 예약했습니다.';
  assert.equal(say(spec,answer).sure,true);
  assert.equal(say(spec,answer.replace('20대','30대')).checks.numbers,true);
 }
});
test('같은 달 같은 발표가 한 번뿐이면 청자에게 지정한 네 차례는 순번이다',()=>{
 const lead='이번 달에 예정된 발표는 네 차례입니다. 네가 발표하면 됩니다. ';
 for(const period of ['이번 달','같은 달']){
  const line=lead+period+' 전체 발표는 한 번뿐입니다.';
  const spec={line,to:'staff',keys:[]};
  assert.equal(say(spec,line.replace('네 차례','너의 차례')).sure,true);
  assert.equal(say(spec,line.replace('네 차례','4차례')).checks.numbers,true);
 }
 for(const total of ['다음 달 전체 발표는 한 번뿐입니다.','이번 달 전체 점검은 한 번뿐입니다.','이번 달 전체 발표는 네 번뿐입니다.']){
  const line=lead+total;
  assert.equal(say({line,to:'staff',keys:[]},line.replace('네 차례','4차례')).sure,true);
 }
});

test('자모: 연음·받침·소리 없는 ㅇ·ㅔ와 ㅐ를 같게 본다',()=>{
 assert.equal(jamo('있어서'),jamo('이써서'));
 assert.equal(jamo('없어요'),jamo('업서요'));
 assert.equal(jamo('세요'),jamo('새요'));
 assert.ok(jamo('도서과네').includes(jamo('도서관')));
 assert.equal(jamo('TOPIK 2급'),'topik2'+jamo('급'));
 assert.equal(similarity('교수님','교수님'),1);
});

test('부분 문자열 자모 점수는 빈 입력과 31비트 경계에서도 편집 거리와 같다',()=>{
 function reference(word,heard){
  const w=jamo(word),h=jamo(heard);
  if(!w.length)return 1;
  let row=Array(h.length+1).fill(0);
  for(const ch of w){
   const next=[row[0]+1];
   for(let j=0;j<h.length;j++)next.push(Math.min(row[j+1]+1,next[j]+1,row[j]+Number(ch!==h[j])));
   row=next;
  }
  return 1-Math.min(...row)/w.length;
 }
 for(const n of [0,1,2,7,15,30,31,32,33,60]){
  for(const w of ['abc3'.repeat(15).slice(0,n),'a'.repeat(n),'밥'.repeat(n)]){
   for(const h of ['',w,'5'+w+'나','가나ABC123',w.slice(2)+'xyz','a'.repeat(75)]){
    assert.equal(findIn(w,h),reference(w,h),JSON.stringify([w,h]));
   }
  }
 }
});

test('인용한 질문 속 인물과 질문을 옮기는 인물을 구별한다',()=>{
 const flipped=(line,answer)=>say({line,to:'friend',ending:['plain'],keys:[]},answer).checks.flipped;
 for(const [subject,recipient] of [['내가','나한테'],['제가','저한테'],['니가','너에게']]){
  const line='엄마가 '+recipient+' 밥 먹었냐고 물어봤어.';
  assert.equal(flipped(line,subject+' 엄마한테 밥 먹었냐고 물어봤어.'),true);
  assert.equal(flipped(line,'밥 먹었냐고 '+recipient+' 엄마가 물어봤어.'),false);
 }
 for(const verb of ['물어봐','물었어','물어요','물어본 거야']){
  const line='이모가 엄마에게 밥 먹었냐고 '+verb;
  assert.equal(flipped(line,'엄마가 이모에게 밥 먹었냐고 '+verb),true);
 }
 const frame='민수가 지호한테 지호가 민수한테 화났냐고 물어봤어.';
 assert.equal(flipped(frame,'지호가 민수한테 화났냐고 민수가 지호한테 물어봤어.'),false);
 assert.equal(flipped('너 출발 전 늦으면 연락해.','출발 전 너 늦으면 연락해.'),false);
 assert.equal(flipped('내가 너 보면 인사할게.','너 내가 보면 인사할게.'),false);
});

test('빠진 말 문턱: 말했지만 잘못 받아 적힌 말은 HIT 위, 정말 빠진 말은 MISS 아래(10-29 재보기)',()=>{
 const said=[['질문이 있어서','과제에 대해 지문이 이써서 왔어요'],['몽골에서','저는 몽고에서 온 바야르예요'],['언제까지','제출 기하니 언제가지예요'],
  ['안녕하세요','교수님 안녕하세여'],['감사합니다','감사함니다 다음 주에 뵙겠습니다'],['도서관','도서과네 가요'],['여쭤볼 게 있어서','여쭈어 볼 게 있어서 왔어요']];
 for(const [w,h] of said)assert.ok(findIn(w,h)>=HIT,`${w} | ${h} → ${findIn(w,h)}`);
 const absent=[['질문이 있어서','과제 때문에 왔어요'],['질문이 있어서','교수님 안녕하세요'],['몽골에서','저는 바야르예요'],['언제까지','제출 기한이 뭐예요'],
  ['안녕하세요','교수님 질문 있어요'],['다음 주에 뵙겠습니다','감사합니다'],['여쭤볼 게 있어서','과제 때문에 왔어요'],['도서관','학교에 가요']];
 for(const [w,h] of absent)assert.ok(findIn(w,h)<MISS,`${w} | ${h} → ${findIn(w,h)}`);
});

test('끝맺음 낱말: 합쇼체·해요체는 확실하고, 반말 꼴은 이름씨 끝과 겹쳐 확실하지 않다',()=>{
 assert.deepEqual(endingOf('감사합니다'),{form:'formal',sure:true});
 assert.deepEqual(endingOf('합니까'),{form:'formal',sure:true});
 assert.deepEqual(endingOf('있어요'),{form:'polite',sure:true});
 assert.deepEqual(endingOf('네'),{form:'polite',sure:true});
 assert.deepEqual(endingOf('몰라'),{form:'plain',sure:false});
 // 「한국어」·「나라」는 이름씨다 — 반말로 확신하면 틀린 노트가 나간다.
 assert.equal(endingOf('한국어').sure,false);
 assert.equal(endingOf('나라').sure,false);
 assert.deepEqual(allowedEndings(L1),['polite','formal']);
 assert.deepEqual(allowedEndings(F1),['plain']);
 assert.deepEqual(allowedEndings({line:'내일 봐.'}),['plain','polite']);
 assert.equal(minSyllablesOf(L3),7);
 assert.equal(minSyllablesOf({line:'네',minSyllables:3}),3);
});

test('통과: 모범 대사·허용 변형·끝에 부르는 말·이름이 다르게 들린 것은 확실한 통과',()=>{
 for(const spec of SPECS){const r=say(spec,spec.line);assert.equal(r.verdict,'pass',spec.id);assert.equal(r.sure,true,spec.id);assert.equal(r.note,null);}
 assert.equal(say(L3,'과제 때문에 여쭤볼 게 있어서 왔어요').sure,true);
 const call=say(L1,'안녕하세요, 교수님');
 assert.equal(call.verdict,'pass');assert.equal(call.sure,true);
 // 이름은 소리가 달라도 고르지 않는다(바야르 → 바이어).
 const name=say(L2,'저는 몽골에서 온 바이어예요');
 assert.equal(name.verdict,'pass');assert.equal(name.sure,true);
 // 받아 적기가 조금 틀려도 핵심 말을 찾는다.
 assert.equal(say(L3,'과제에 대해 지문이 이써서 왔어요').verdict,'pass');
});

test('노트 1순위 — 끝맺음·높임: 반말 덩어리, 「요」만 뺀 끝말, 반말 대사에 높임',()=>{
 const hi=say(L1,'교수님 안녕');
 assert.equal(hi.verdict,'note');assert.deepEqual(hi.note,{kind:'ending',want:'polite',got:'plain',at:'안녕'});
 const dropped=say(L3,'과제에 대해 질문이 있어서 왔어');
 assert.equal(dropped.note.kind,'ending');assert.equal(dropped.note.at,'왔어');
 const copula=say(L2,'저는 몽골에서 온 바야르야');
 assert.equal(copula.note?.kind,'ending');
 const friend=say(F1,'고마워요, 내일 봐요');
 assert.deepEqual(friend.note,{kind:'ending',want:'plain',got:'polite',at:'봐요'});
 // 끝맺음이 틀렸으면 다른 노트(빠진 말)가 있어도 끝맺음 하나만 준다.
 const both=say(L3,'과제 때문에 왔어');
 assert.equal(both.note.kind,'ending');
 // 반말 덩어리는 홀로 선 낱말일 때만 — 높인 문장 안의 「몰라서」, 띄어 쓴 「안녕 하세요」, 머뭇거림 「어」에는 노트가 없다.
 assert.notEqual(say(L3,'과제를 잘 몰라서 질문이 있어서 왔어요').note?.kind,'ending');
 assert.equal(say(L1,'교수님 안녕 하세요').note,null);
 assert.equal(say(L1,'어 교수님 안녕하세요').note,null);
 assert.equal(say(L1,'교수님 반가워').note?.kind,'ending');
});

test('통째로 닮아도 끝맺음이 애매하면 혼자 해냄으로 세지 않는다(10-30 Fable)',()=>{
 // 「바야르예요」 대신 이름으로 끝냄 — 통째 닮음은 0.9를 넘지만 끝맺음을 알 수 없다.
 const r=say(L2,'저는 몽골에서 온 바야르');
 assert.equal(r.verdict,'pass');assert.equal(r.note,null);assert.equal(r.sure,false);
});

test('노트 2순위 — 길이, 3순위 — 빠진 말(2음절 이하는 단정하지 않음)',()=>{
 const short=say(L3,'질문');
 assert.deepEqual(short.note,{kind:'length',min:7});
 const missing=say(L3,'과제 때문에 왔어요');
 assert.deepEqual(missing.note,{kind:'missing',word:'질문이 있어서'});
 // 교수님께 「봐요」는 칸 명세가 허락하지 않은 말이다 — 「뵙겠습니다」가 빠진 것으로 본다(허락하려면 명세의 alts에 「봬요」를 넣는다).
 assert.deepEqual(say(L5,'감사해요 다음 주에 봐요').note,{kind:'missing',word:'다음 주에 뵙겠습니다'});
 // 「제출」·「과제」처럼 짧은 낱말은 빠져도 노트를 주지 않는다 — 대신 확실한 통과가 아니다.
 const shortKey=say(L4,'기한이 언제까지예요');
 assert.equal(shortKey.verdict,'pass');assert.equal(shortKey.sure,false);
});

test('확신이 없으면 노트 없음: 이름씨로 끝난 말·애매한 닮음은 노트 없이 통과하고 sure:false',()=>{
 const noun=say(L2,'저는 몽골 사람');
 assert.equal(noun.verdict,'pass');assert.equal(noun.note,null);assert.equal(noun.sure,false);
 assert.equal(noun.checks.ending.state,'unclear');
 // 「언제까지」를 「언제」로만 말했는지 받아 적기가 「까지」를 놓쳤는지 모른다 — 닮음이 문턱 사이라 노트를 주지 않는다.
 const half=say(L4,'제출 기한이 언제예요');
 assert.equal(half.note,null);assert.equal(half.sure,false);assert.deepEqual(half.checks.keys.unsure,['언제까지']);
 // 점수·등급처럼 읽히는 칸을 만들지 않는다.
 for(const r of [noun,half,say(L3,'질문'),say(L1,'교수님 안녕')])assert.ok(!/score|grade|점수|등급/i.test(JSON.stringify(r)));
});

test('소리 관문: 말 없음·한국어 아님·사람이 낼 수 없는 빠르기·받아 적기가 놓친 말은 판정하지 않는다',()=>{
 assert.equal(gate({transcript:''}),'no_speech');
 assert.equal(gate({transcript:'Hello my name is Bayar'}),'not_korean');
 // 들은 언어가 다르다고 와도 받아 적은 글이 한글이면 한국어로 본다 — 짧은 대답에서 언어를 틀린다(10-31 리허설 「과제요.」 → zh).
 assert.equal(gate({transcript:'과제요.',language:'other'}),'ok');
 assert.equal(gate({transcript:'안녕하세요',language:'other'}),'ok');
 assert.equal(gate({transcript:'Hello, professor.',language:'other'}),'not_korean');
 assert.equal(gate({transcript:'课题哟',language:'other'}),'not_korean');
 assert.equal(gate({transcript:'안녕 Bayar Bold',language:'other'}),'not_korean','한글이 다른 글자의 두 배가 안 되면 들은 언어를 믿는다');
 // 다른 글자는 문자권을 가리지 않고 센다(GPT 2차 검수 GA2 — 버마어가 0으로 빠졌다).
 assert.equal(gate({transcript:'네 မင်္ဂလာပါ',language:'other'}),'not_korean');
 assert.equal(gate({transcript:'မင်္ဂလာပါ ခင်ဗျာ'}),'not_korean');
 assert.equal(gate({transcript:'과제에 대해 질문이 있어서 왔어요 제출 기한이 언제까지예요',seconds:2}),'too_fast');
 assert.equal(gate({transcript:'과제에 대해 질문이 있어서 왔어요',seconds:4}),'ok');
 assert.equal(say(L3,'').status,'no_speech');
 // 4초를 말했는데 두 음절만 받아 적혔으면 받아 적기가 놓친 것으로 본다 — 길이 노트를 주지 않는다.
 const lost=say(L3,'질문',{speechSeconds:4});
 assert.equal(lost.status,'unclear');assert.equal(lost.note,null);
 // 짧게 말했으면(1초에 두 음절) 길이 노트다.
 assert.equal(say(L3,'질문',{speechSeconds:1}).note.kind,'length');
});

test('테이크 다음 걸음: 안 들림은 세지 않음 → 되묻기 + 노트 → 모범 읽기 → 그대로 통과',()=>{
 const unheard=say(L3,'');
 assert.deepEqual(nextTake({result:unheard,attempt:1,unheard:1}),{action:'again',note:null,assisted:false,counted:false,again:false,recognition:false});
 assert.equal(nextTake({result:unheard,unheard:3}).action,'self_check');
 const off=say(L1,'교수님 안녕');
 assert.deepEqual(nextTake({result:off,attempt:1}),{action:'retake',note:off.note,assisted:false,counted:true,again:false,recognition:false});
 assert.equal(nextTake({result:off,attempt:2}).action,'model_reading');
 assert.equal(nextTake({result:off,attempt:2}).assisted,true);
 assert.deepEqual(nextTake({result:off,attempt:3}),{action:'pass_through',note:null,assisted:true,counted:true,again:true,recognition:true});
 const ok=say(L1,L1.line);
 assert.equal(nextTake({result:ok,attempt:1}).action,'cut');
 assert.equal(nextTake({result:ok,attempt:1}).assisted,false);
 // 모범 읽기를 들은 뒤(3번째)의 통과는 도움 받은 통과다.
 assert.equal(nextTake({result:ok,attempt:3}).assisted,true);
});

test('칸 명세 점검: 시안 대사는 문제 없음, 틀린 명세는 고를 곳을 낸다',()=>{
 for(const spec of SPECS)assert.deepEqual(checkSpec(spec),[],spec.id);
 const bad={id:'x',line:'저는 바야르예요.',names:['바야르'],keys:[{word:'바야르'},{word:'도서관'}],minSyllables:9,variants:['나는 바야르야.']};
 const problems=checkSpec(bad);
 assert.ok(problems.includes('핵심 말이 대사에 없음: 도서관'));
 assert.ok(problems.includes('이름이 핵심 말에 섞임: 바야르'));
 assert.ok(problems.includes('최소 길이가 대사보다 김'));
 assert.ok(problems.some(p=>p.startsWith('허용 변형이 통과하지 못함')));
 assert.deepEqual(checkSpec({line:''}),['id 없음','대사 없음']);
});

test('통째로 닮아도 핵심 말은 먼저 본다 — 짧은 핵심 말 하나를 바꾸면 확신하지 않고, 빠진 핵심 말이 있으면 통째 통과가 아니다(GPT 2차 검수 GA2)',()=>{
 const spec={id:'t6',line:'길을 잃었어요. 새솔대 정문이 어디에 있는지 아세요?',to:'stranger',keys:[{word:'길을 잃었어요',alts:['길을 잃어서']},{word:'정문'},{word:'어디에 있는지',alts:['어디 있는지']}]};
 const swapped=judgeLine(spec,{transcript:'길을 잃었어요. 새솔대 후문이 어디에 있는지 아세요?'});
 assert.ok(similarity(spec.line,'길을 잃었어요. 새솔대 후문이 어디에 있는지 아세요?')>=0.9,'통째 닮음은 0.9를 넘는다');
 assert.deepEqual([swapped.verdict,swapped.note,swapped.sure],['pass',null,false]);
 assert.deepEqual(judgeLine(spec,{transcript:spec.line}).sure,true);
 const library={id:'7',line:'네, 선배님! 그런데 혹시 도서관이 어디에 있는지 아세요?',to:'senior',names:['태오'],keys:[{word:'도서관'},{word:'어디에 있는지'}]};
 const missing=judgeLine(library,{transcript:'네, 선배님! 그런데 혹시 화장실이 어디에 있는지 아세요?'});
 assert.deepEqual([missing.checks.whole,missing.verdict,missing.note?.kind,missing.note?.word],[false,'note','missing','도서관'],'빠진 핵심 말이 있으면 통째 통과로 넘기지 않는다');
 // 소리가 닮은 말(도서실)은 애매라 빠졌다고 단정하지 않는다 — 통과하되 확신 아님.
 assert.deepEqual([judgeLine(library,{transcript:'네, 선배님! 그런데 혹시 도서실이 어디에 있는지 아세요?'}).sure],[false]);
});

test('스스로 만드는 말(free — 처음 보는 대사)은 빠진 말 노트를 주지 않는다: 바꿔 말한 맞는 말은 확신 없음, 끝맺음 · 길이 노트는 그대로, 확실한 통과는 핵심 말이 모두 들릴 때만(drama-judge-4)',()=>{
 const scene={id:'7',line:'네, 선배님! 그런데 혹시 도서관이 어디에 있는지 아세요?',to:'senior',names:['태오'],keys:[{word:'도서관'},{word:'어디에 있는지'}]};
 const free={...scene,free:true};
 const other='네, 선배님! 그런데 혹시 화장실이 어디에 있는지 아세요?';
 assert.equal(judgeLine(scene,{transcript:other}).note?.kind,'missing','장면 대사는 그대로 빠진 말 노트');
 const withheld=judgeLine(free,{transcript:other});
 assert.deepEqual([withheld.verdict,withheld.note,withheld.sure,withheld.checks.keys.missing,withheld.checks.keys.unsure],['pass',null,false,[],['도서관']]);
 assert.equal(judgeLine(free,{transcript:'네, 선배님! 그런데 혹시 도서관이 어디에 있는지 알아?'}).note?.kind,'ending','「아세요」의 반말 「알아」도 끝맺음 노트');
 assert.equal(judgeLine(free,{transcript:'네, 선배님! 그런데 혹시 도서관이 어디에 있는지 아세?'}).note?.kind,'ending','대사 끝에서 「요」만 뺀 꼴은 끝맺음 노트');
 assert.equal(judgeLine(free,{transcript:'도서관이요?'}).note?.kind,'length','한두 낱말은 길이 노트');
 assert.equal(judgeLine(free,{transcript:scene.line}).sure,true);
 assert.deepEqual(checkSpec(free),[],'모범 대사는 그대로 확실한 통과');
});

test('명시한 허용 변형은 다른 핵심 어휘도 통과하되 닮은 다른 장소는 확신하지 않는다',()=>{
 const spec={id:'accepted-variant',line:'아이스크림을 주세요.',to:'staff',ending:['polite','formal'],keys:[{word:'아이스크림'}],variants:['빙과를 주세요.']};
 for(const transcript of ['빙과를 주세요.','빙과를  주세요!']){
  const r=judgeLine(spec,{transcript});
  assert.deepEqual([r.verdict,r.note,r.sure,r.checks.exactVariant],['pass',null,true,true]);
 }
 assert.deepEqual(checkSpec(spec),[],'허용 변형은 자기 명세 검문도 통과');
 const location={id:'variant-place',line:'네, 선배님! 그런데 혹시 도서관이 어디에 있는지 아세요?',to:'senior',keys:[{word:'도서관'},{word:'어디에 있는지'}],variants:['선배님, 도서관이 어디에 있어요?']};
 const wrong=judgeLine(location,{transcript:'선배님, 화장실이 어디에 있어요?'});
 assert.notEqual(wrong.sure,true,'허용 변형과 가까운 다른 장소는 예외가 아니다');
 assert.equal(wrong.note?.kind,'missing');
 const rude=judgeLine({...spec,variants:['고마워. 빙과를 주세요.']},{transcript:'고마워. 빙과를 주세요.'});
 assert.equal(rude.note?.kind,'ending','허용 목록에 있어도 상대에 맞지 않는 끝맺음은 통과하지 않는다');
 assert.notEqual(rude.sure,true);
});

test('반말 확신 넓힘(drama-judge-5): 대사 · 허용 변형의 문장 끝말과 핵심 말 허용 표현의 끝말에서 「요」만 뺀 꼴도 반말로 확신한다 — 7번 「선배, 도서관 어디 있어?」(그림 시안 세션 · Fable)',()=>{
 const library={id:'7',line:'네, 선배님! 그런데 혹시 도서관이 어디에 있는지 아세요?',to:'senior',names:['권태오','태오'],keys:[{word:'도서관'},{word:'어디에 있는지',alts:['어디 있는지','어디예요','어디에 있어요','어딘지']}],variants:['선배님, 도서관이 어디예요?']};
 for(const t of ['선배, 도서관 어디 있어?','선배님, 그런데 도서관 어디에 있어?'])assert.equal(judgeLine(library,{transcript:t}).note?.kind,'ending',t);
 // 「…알아?」는 「아세요」의 반말이다 — 10-30에는 애매로 두었고, 11-17 합성 테이크에서 놓친 반말이라 끝맺음 노트를 준다.
 const casual=judgeLine(library,{transcript:'선배님, 도서관이 어디에 있는지 알아?'});
 assert.deepEqual([casual.note?.kind,casual.note?.at,casual.sure],['ending','알아',false]);
 // 높임 꼴은 그대로 확실한 통과 — 「있어서」처럼 반말 꼴이 끝에 오지 않는 말도 그대로.
 for(const t of ['선배님, 도서관이 어디에 있어요?','선배님, 도서관 어디예요?',library.line])assert.equal(judgeLine(library,{transcript:t}).sure,true,t);
 // 처음 보는 대사(free)도 끝맺음 노트는 그대로 준다 — 다른 문장의 끝말(「유학생이에요」 → 「유학생이에」)도 반말 꼴이 된다.
 const intro={id:'t5',line:'이번 학기에 새로 온 유학생이에요. 잘 부탁드립니다.',to:'group',free:true,keys:[{word:'새로 온 유학생'},{word:'잘 부탁드립니다',alts:['잘 부탁해요']}]};
 assert.equal(judgeLine(intro,{transcript:'이번 학기에 새로 온 유학생이야. 잘 부탁해.'}).note?.kind,'ending');
 assert.equal(judgeLine(intro,{transcript:'이번 학기에 새로 온 유학생이에요. 잘 부탁해요.'}).sure,true);
 assert.deepEqual(checkSpec(library),[]);assert.deepEqual(checkSpec(intro),[]);
});

// 11-17 합성 테이크 50개에서 코치가 놓친 반말(결정 11-17, 시범이 끝난 12-05에 판정 원본으로 옮김).
test('반말 끝 잡기: 모범 대사에 없는 끝말이라도 꼴만으로 확실한 반말이면 끝맺음 노트를 준다',()=>{
 const thanks={id:'5',line:'네, 알겠습니다. 감사합니다, 교수님.',to:'professor',keys:[{word:'알겠습니다',alts:['알겠어요']},{word:'감사합니다',alts:['고맙습니다']}]};
 const due={id:'t2',line:'이 책은 언제까지 반납해야 돼요?',to:'staff',free:true,keys:[{word:'언제까지'},{word:'반납',alts:['돌려드려']}]};
 const copy={id:'t4',line:'혹시 복사실이 어디에 있는지 아세요?',to:'staff',free:true,minSyllables:5,keys:[{word:'복사실'},{word:'어디'}]};
 const ask={id:'t1',line:'수강 신청에 대해 여쭤볼 게 있습니다.',to:'staff',free:true,keys:[{word:'수강 신청'}]};
 for(const [spec,transcript,at] of [
  [copy,'복사실이 어디에 있는지 알아?','알아'],[copy,'복사실 어디야','어디야'],[due,'이 책 언제까지 반납해야 돼','돼'],
  [ask,'수강 신청 때문에 물어볼 게 있어.','있어'],[ask,'수강 신청 방법을 잊어버렸어','잊어버렸어'],[ask,'수강 신청할 시간이 없어.','없어'],
  // 문장 부호 없이 이어 받아 적힌 말의 가운데.
  [thanks,'네 알겠어 감사합니다 교수님','알겠어'],[thanks,'네, 알겠어, 감사합니다, 교수님.','알겠어']
 ]){
  const r=judgeLine(spec,{transcript});
  assert.deepEqual([r.verdict,r.note?.kind,r.note?.got,r.note?.at],['note','ending','plain',at],transcript);
 }
});
test('반말 끝 잡기: 높임말, 이어지는 말과 남의 말을 옮긴 말에는 끝맺음 노트를 주지 않는다',()=>{
 const polite={id:'p',line:'수업이 끝나고 질문을 드려도 될까요?',to:'professor',free:true,minSyllables:3,keys:[]};
 for(const transcript of [
  '네 알겠어요 감사합니다','네 알겠어 요 감사합니다','네, 알겠어. 요. 감사합니다.','이 책 언제까지 반납해야 돼요','복사실 어디예요','맛있어 보여요','질문이 있어서 왔어요','늦었어 가지고 죄송합니다',
  '한국 사람들은 왜 밥 먹었어 하고 물을까요','한국 사람들은 왜 "밥 먹었어?" 하고 물을까요?','친구가 "어디야?"라고 물어봤어요.','엄마가 밥 먹었어 라고 하셨어요','친구가 지금 왔어 하면서 웃었어요',
  // 12-05 GPT 검수 GA1 · GA2: 옮긴 말 뒤에 부사가 오거나, 모범 대사에서 「요」를 뺀 꼴이 옮긴 말 안에 있는 경우.
  '한국 사람들은 왜 “밥 먹었어?” 이렇게 물어볼까요?','한국 사람들은 왜 밥 먹었어 이렇게 물어볼까요','친구가 고마워 하고 말했어요','친구가 자꾸 어디야 매일 물어봐요'
 ])assert.equal(judgeLine(polite,{transcript}).note,null,transcript);
 const library={id:'7',line:'네, 선배님! 그런데 혹시 도서관이 어디에 있는지 아세요?',to:'senior',keys:[{word:'도서관'},{word:'어디에 있는지',alts:['어디 있는지','어디에 있어요']}]};
 for(const transcript of ['선배님, 동기가 “도서관이 어디에 있는지 알아?”라고 물어봤는데, 선배님은 아세요?','선배님, 동기가 도서관 어디에 있어 하고 물어봤는데 어디에 있는지 아세요?'])
  assert.equal(judgeLine(library,{transcript}).note,null,transcript);
 // 이어지는 말처럼 시작해도 새 문장이면 반말을 그대로 잡는다.
 for(const transcript of ['네, 알겠어. 그런데 도서관이 어디예요?','네 알겠어 요즘 바쁘세요'])assert.equal(judgeLine(polite,{transcript}).note?.at,'알겠어',transcript);
 // 반말 뒤 세 어절 안에 말하기 줄기(묻 · 물어 · 여쭈 · 말하 · 얘기 …)가 보이면 옮긴 말과 가르지 못해 노트도 확실한 통과도 주지 않는다(보류).
 // 옮겨 전하는 「친구가 물어봤어요」도, 다음 문장의 부탁 「좀 물어봐도 돼요?」도 같다 — 맞는 말에 주는 노트가 놓친 반말보다 나쁘고,
 // 활용형을 하나씩 늘어놓던 목록은 회차마다 빠진 꼴이 나와 줄기로 묶었다(12-05 GPT 3회차 GA3 · 4회차 GB1, Fable 설계 검토).
 for(const transcript of ['밥 먹었어? 친구가 물어봤어요.','네 알겠어 하고 말했어요.','네 알겠어. 하나만 물어봐도 돼요?','네 알겠어. 좀 물어봐도 돼요? 복사실이 어디예요?','고마워, 물어봐 줘서.'])
  assert.deepEqual([judgeLine(polite,{transcript}).note,judgeLine(polite,{transcript}).sure],[null,false],transcript);
 for(const transcript of ['선배, 도서관 어디 있어? 좀 물어봐도 돼요?'])assert.deepEqual([judgeLine(library,{transcript}).note,judgeLine(library,{transcript}).sure],[null,false],transcript);
 // 새 규칙은 기존 규칙 뒤에서 노트를 더하기만 한다 — 모범 대사에서 「요」를 뺀 「있어」는 뒤에 「이렇게」가 와도 그대로 잡는다(12-05 GPT 2회차 GA2).
 assert.equal(judgeLine(library,{transcript:'선배님, 도서관 어디에 있어? 이렇게 더우니까 빨리 들어가고 싶어요.'}).note?.at,'있어');
 // 옮긴 말 뒤에 이어지는 말하는 사람의 끝이 반말이면 그대로 잡는다.
 assert.equal(judgeLine(polite,{transcript:'친구가 밥 먹었어 하고 물었어'}).note?.at,'물었어');
 // 12-05 GPT 3회차 GA1 · GA2: 따옴표 · 「라고」로 옮긴 반말은 기존 규칙(대사 끝말에서 「요」를 뺀 꼴 · 반말 덩어리)으로 잡혀도 노트를 주지 않고 보류한다.
 const library7={id:'s1e01-7',line:'네, 선배님! 그런데 혹시 도서관이 어디에 있는지 아세요?',to:'senior',variants:['선배님, 혹시 도서관이 어디에 있는지 아세요?','선배님, 도서관이 어디예요?'],keys:[{word:'도서관'},{word:'어디에 있는지',alts:['어디 있는지','어디예요','어디에 있어요','어딘지']}]};
 for(const transcript of ['선배님, 동기가 “도서관 어디에 있어?”라고 물어봤는데, 선배님은 어디에 있는지 아세요?','선배님, 친구가 도서관에 가도 괜찮아? 라고 물었는데, 혹시 도서관이 어디에 있는지 아세요?'])
  assert.deepEqual([judgeLine(library7,{transcript}).note,judgeLine(library7,{transcript}).sure],[null,false],transcript);
 // GB1(12-05 GPT 4회차): 「물어보니까」처럼 목록에 없던 활용형도 말하기 줄기로 보류한다 — 운영 7판의 확실한 통과가 노트로 바뀌던 말이다.
 for(const transcript of ['선배님, 동기한테 도서관 어디에 있는지 알아? 물어보니까 잘 모르더라고요. 혹시 선배님은 아세요?','선배님, 동기한테 도서관 어디에 있는지 알아? 물으니까 잘 모르더라고요. 혹시 선배님은 아세요?'])
  assert.deepEqual([judgeLine(library7,{transcript}).note,judgeLine(library7,{transcript}).sure],[null,false],transcript);
 // 12-05 GPT 5회차 GA1: 남의 말을 받는 「하다 · 이러다」의 꼴(하더라고요 · 하시더라고요 · 하던데요 · 하셨어요 · 했어요 · 하길래 · 하는데요 · 하고요 · 이러더라고요)도 보류한다 —
 // 줄기로 묶을 때 옛 목록의 「하더라 · 하시더」가 빠져 운영 7판의 확실한 통과가 노트로 바뀌던 말이다.
 for(const tail of ['하더라고요.','하시더라고요.','하던데요.','하셨어요.','했어요.','하길래 잘 모른다고 했어요.','하는데 잘 모르겠어요.','하고요.','해서요.','한대요.','이러더라고요.','그러더라고요.','그러는데요.','카톡이 왔어요.','문자를 보냈는데 답이 없어요.']){
  const transcript=`선배님, 동기가 도서관 어디에 있는지 알아? ${tail} 혹시 선배님은 아세요?`;
  assert.deepEqual([judgeLine(library7,{transcript}).note,judgeLine(library7,{transcript}).sure],[null,false],transcript);
 }
 // 높임말로 고칠 때 줄기가 바뀌어도(「알아 → 아세요 · 아십니까」) 고쳐 다시 말한 것이라 보류한다. 고치지 않은 「알아?」는 그대로 잡는다.
 for(const transcript of ['선배님, 도서관이 어디에 있는지 알아? 아, 아세요?','선배님, 도서관이 어디에 있는지 알아? 아니 혹시 아세요?','선배님, 도서관이 어디에 있는지 알아? 아니 아십니까?','선배님, 도서관이 어디에 있는지 알아? 아, 죄송해요. 혹시 아세요?','선배님, 도서관이 어디에 있는지 알아? 죄송합니다, 선배님 혹시 아세요?','선배님, 도서관이 어디에 있는지 알아? 저기, 그러니까 아세요?'])
  assert.deepEqual([judgeLine(library7,{transcript}).note,judgeLine(library7,{transcript}).sure],[null,false],transcript);
 // 고치지 않고 이어 간 「알아?」는 선배에게 반말로 물은 것이라 그대로 잡는다.
 assert.equal(judgeLine(library7,{transcript:'선배님, 도서관이 어디에 있는지 알아? 아무도 몰라요.'}).note?.at,'알아');
 // GA6: 정도를 말하는 「이렇게 더우니까」에는 말하기 줄기가 없다 — 앞의 「알아?」를 그대로 잡는다.
 assert.equal(judgeLine(library7,{transcript:'선배님, 도서관 어디에 있는지 알아? 이렇게 더우니까 빨리 들어가고 싶어요.'}).note?.at,'알아');
 // 반말이 맞는 줄에서는 이 규칙이 확실한 통과를 늘리지 않는다 — 「화 안 난 척했어?」는 「화난 거 아니야?」와 다른 질문이다(GPT GA3).
 const angry={id:'s1e06-7',line:'그럼 화난 거 아니야?',to:'friend',ending:['plain'],minSyllables:4,keys:[{word:'화난 거 아니야',alts:['화 안 난','화 안 났어']}]};
 assert.deepEqual([angry.line,'그럼 화 안 난 척했어?'].map(transcript=>[judgeLine(angry,{transcript}).note,judgeLine(angry,{transcript}).sure]),[[null,true],[null,false]]);
});

test('「가야 하나요?」와 부탁하는 「한 번만 · 한 가지만」은 수로 세지 않는다 — 맞는 말이 확실한 통과에서 빠지지 않게(12-05, 운영 7판과 견줘 찾음)',()=>{
 const copy={id:'t4',line:'혹시 복사실이 어디에 있는지 아세요?',to:'staff',free:true,minSyllables:5,keys:[{word:'복사실'},{word:'어디'}]};
 for(const transcript of ['선생님, 복사실에 가려면 어디로 가야 하나요?','한 가지만 여쭤볼게요. 복사실이 어디예요?','복사실이 어디예요? 한 번만 알려 주세요.','복사실이 어디예요? 한 번만 더 말씀해 주세요.'])
  assert.deepEqual([judgeLine(copy,{transcript}).note,judgeLine(copy,{transcript}).sure],[null,true],transcript);
 // 사실을 말하는 수는 그대로 견준다.
 const people={id:'n',line:'참가자는 하나입니다.',to:'staff',minSyllables:4,keys:[{word:'참가자'}]};
 assert.deepEqual(['참가자는 하나예요.','참가자는 하나요.','참가자는 둘이에요.'].map(transcript=>judgeLine(people,{transcript}).sure),[true,true,false]);
 // 허용 표현에 「내야 하나요 · 제출하나요」가 있어도 횟수를 말하는 줄이 아니다.
 const homework={id:'t8',line:'교수님, 과제를 어디에 내야 하는지 여쭤봐도 될까요?',to:'professor',minSyllables:6,keys:[{word:'과제'},{word:'어디에 내야',alts:['어디에 내야 하나요','어디에 제출하나요']}]};
 assert.equal(judgeLine(homework,{transcript:'한 가지만 여쭤볼게요. 교수님, 과제를 어디에 내야 하는지 여쭤봐도 될까요?'}).sure,true);
 // 띄어 받아 적은 물음 끝 「제출 하나요?」도 수가 아니고, 허용 표현 「제출하나요」에 그대로 맞는다(12-05 GPT 3회차 GA7).
 assert.equal(judgeLine(homework,{transcript:'교수님, 과제를 어디에 제출 하나요?'}).sure,true);
 // 대사가 다른 수(「일곱 시」)를 말해도 부탁 머리말 「한 가지만 여쭤볼게요」는 빼고 견준다(GA5).
 const show={id:'s1e05-5',line:'저녁 일곱 시 공연 표 맞죠? 이쪽 문으로 들어가시면 돼요.',to:'guest',keys:[{word:'들어가시면 돼요',alts:['들어가세요']},{word:'이쪽'},{word:'일곱 시',alts:['7시']}]};
 assert.deepEqual(['한 가지만 여쭤볼게요. 저녁 일곱 시 공연 표 맞죠? 이쪽 문으로 들어가시면 돼요.','한 가지만 여쭤볼게요. 저녁 여덟 시 공연 표 맞죠? 이쪽 문으로 들어가시면 돼요.'].map(transcript=>judgeLine(show,{transcript}).sure),[true,false]);
 // 일의 횟수를 말하는 「한 번만 빠졌습니다」는 부탁 머리말이 아니라 수로 견준다 — 노트 없이 확실한 통과에서만 빠진다(GA4).
 const absent={id:'s1e08-2',line:'학교 축제를 준비하느라 수업에 많이 빠졌습니다.',to:'professor',keys:[{word:'준비하느라'},{word:'수업에 많이 빠졌습니다',alts:['수업에 빠졌습니다','수업에 빠졌어요']}]};
 assert.deepEqual(['학교 축제를 준비하느라 수업에 한 번만 빠졌습니다.','학교 축제를 준비하느라 수업에 한 번 빠졌습니다.'].map(transcript=>[judgeLine(absent,{transcript}).note,judgeLine(absent,{transcript}).sure]),[[null,false],[null,false]]);
 // 물음 끝 「하나요」는 수가 아니라 세지도 빼지도 않는다 — 허용 표현 「어디에 내야 하나요」가 그대로 맞고, 「어디서 하나요」도 확실한 통과다(12-05 GPT 2회차 GA4).
 for(const transcript of ['교수님, 과제를 어디에 내야 하나요?','교수님, 과제를 어디에 내야 해요? 제출은 어디서 하나요?'])assert.equal(judgeLine(homework,{transcript}).sure,true,transcript);
 // 대사가 수를 말하지 않으면 「한 가지만 여쭙겠습니다 · 한 가지만 여쭤볼게요」도 확실한 통과다(GA5 · GA6).
 const meeting={id:'m',line:'중요한 회의는 어디에서 열려요?',to:'staff',minSyllables:4,keys:[{word:'회의'},{word:'어디'}]};
 assert.deepEqual([judgeLine(copy,{transcript:'선생님, 한 가지만 여쭙겠습니다. 복사실이 어디예요?'}).sure,judgeLine(meeting,{transcript:'한 가지만 여쭤볼게요. 중요한 회의는 어디에서 열려요?'}).sure],[true,true]);
 // 대사가 「하나 있어요」처럼 수를 말하면 들은 말의 「하나」를 빼지 않고 견준다(8화 s1e08-a2).
 const question={id:'h',line:'질문이 하나 있어요.',to:'professor',minSyllables:4,keys:[{word:'질문'},{word:'하나 있어요'}]};
 assert.deepEqual(['질문이 하나 있어요.','질문이 두 개 있어요.'].map(transcript=>judgeLine(question,{transcript}).sure),[true,false]);
 // 명세가 횟수나 가짓수를 말하는 줄에서는 「한 번 · 한 가지」를 그대로 견준다(12-05 GPT GA4).
 const once={id:'o',line:'담당자에게 한 번 물어봤어요.',to:'boss',minSyllables:4,keys:[{word:'담당자에게'}]},one={id:'q',line:'한 가지만 여쭤볼게요.',to:'boss',minSyllables:4,keys:[{word:'한 가지'}]};
 assert.deepEqual(['담당자에게 한 차례 물어봤어요.','담당자에게 두 번 물어봤어요.'].map(transcript=>judgeLine(once,{transcript}).sure),[true,false]);
 assert.deepEqual([checkSpec(one),judgeLine(one,{transcript:one.line}).sure],[[],true]);
});

// drama-judge-6(11-03): 모범에 「안」을 끼운 말이 통째 닮음으로 확실한 통과가 되던 것. 측정 C(U14)의 「많아요 → 안 많아요」에서 찾았다.
test('negation: a flipped meaning never earns a sure pass, and is not a note', () => {
 const spec={id:'neg',line:'평소에 비해 시험 기간에는 밤에 손님이 훨씬 많아요.',minSyllables:9,keys:[{word:'평소에 비해',alts:['평소보다']},{word:'많아요',alts:['붐벼요','자리가 없어요']}]};
 for(const said of ['평소에 비해 시험 기간에는 밤에 손님이 훨씬 안 많아요.','평소보다 밤에는 별로 안 많아요.','평소에 비해 시험 기간에는 밤에 손님이 많지 않아요.','평소에 비해 시험 기간에는 밤에 손님이 많지 못해요.','평소에 비해 시험 기간에는 밤에 손님이 훨씬 많지는 않아요.','평소에 비해 시험 기간에는 밤에 손님이 많진 않아요.','평소에 비해 시험 기간에는 밤에 손님이 많지도 않아요.']){
  const result=judgeLine(spec,{transcript:said});
  assert.equal(result.sure,false,said);
  assert.equal(result.checks.flipped,true,said);
 }
 const sure=judgeLine(spec,{transcript:spec.line});
 assert.equal(sure.verdict,'pass');
 assert.equal(sure.sure,true);
 // 허용 표현에 있는 부정은 그 부정만 맞다.
 assert.equal(judgeLine(spec,{transcript:'평소에 비해 시험 기간에는 밤에 자리가 없어요.'}).checks.flipped,false);
});

test('negation: dropping the negation of a negative model does not earn a sure pass, in any spelling', () => {
 const spec={id:'neg2',line:'도서관을 못 찾았어요.',keys:[{word:'도서관'}]};
 assert.equal(judgeLine(spec,{transcript:'도서관을 찾았어요.'}).sure,false);
 assert.equal(judgeLine(spec,{transcript:'도서관을 못 찾았어요.'}).sure,true);
 assert.equal(judgeLine(spec,{transcript:'도서관을 못찾았어요.'}).checks.flipped,false);
 assert.equal(checkSpec(spec).length,0);
});

test('negation: greetings, nouns and an answer word are not negation', () => {
 for(const line of ['안녕하세요, 교수님.','안내 데스크가 어디예요?','안전모를 쓰세요.','아니요, 작년에 비해 아침 손님이 늘었어요.','안에 있어요.']){
  const spec={id:'neg3',line,keys:[]};
  const result=judgeLine(spec,{transcript:line},{whole:false});
  assert.equal(result.checks.flipped,false,line);
  assert.equal(result.sure,true,line);
 }
});

test('negation: an allowed negative phrase only counts when it is actually said', () => {
 const spec={id:'neg4',line:'선생님 덕분에 살았어요. 정말 감사합니다.',keys:[{word:'덕분에',alts:['덕분이에요','아니었으면','없었으면']},{word:'감사합니다',alts:['고맙습니다']}]};
 assert.equal(judgeLine(spec,{transcript:'선생님 덕분이 아니에요. 감사합니다.'}).sure,false);
 assert.equal(judgeLine(spec,{transcript:'선생님이 아니었으면 큰일 날 뻔했어요. 정말 감사합니다.'}).checks.flipped,false);
});

// 수사와 단위 뒤의 조사·어미를 보존한다. 한글 ↔ 숫자 양방향으로 대조하고
// 단위까지 같은 오답(예: 두 배나 → 세 배나)도 확실한 통과가 되지 않아야 한다.
for (const [key, digits, spoken, wrong, template] of [
  ['두 배', '2배나', '두 배나', '세 배나', '손님이 지난주보다 @ 늘었어요.'],
  ['열 명', '10명인데', '열 명인데', '열한 명인데', '신청자가 @ 자리가 모자라요.'],
  ['세 개', '3개짜리를', '세 개짜리를', '네 개짜리를', '오늘은 @ 준비해 주세요.'],
  ['두 배', '2배네요', '두 배네요', '세 배네요', '이번 달 신청자는 지난달의 @.'],
  ['네 명', '4명이랑', '네 명이랑', '세 명이랑', '오늘은 학생 @ 같이 갑니다.'],
  ['두 배', '2배니까', '두 배니까', '세 배니까', '비용이 @ 신청 전에 확인하세요.'],
  ['세 권', '3권하고', '세 권하고', '네 권하고', '교재 @ 연습장을 준비했어요.'],
  ['서른 명', '30명인', '서른 명인', '스무 명인', '정원이 @ 반을 신청했어요.'],
  ['5퍼센트', '5%', '오퍼센트', '육퍼센트', '이번 달 신청 비율은 @ 정도예요.'],
  ['5퍼센트', '5퍼센트', '오프로', '육프로', '이번 달 신청 비율은 @ 정도예요.'],
]) {
  test('수량의 꼬리와 비율 단위 | ' + spoken, () => {
    const sentence = expression => template.replace('@', expression);
    for (const [written, heard] of [[spoken, digits], [digits, spoken]]) {
      const spec = {id: 'counter-ending', line: sentence(written), keys: [{word: key}]};
      assert.deepEqual(checkSpec(spec), []);
      assert.equal(say(spec, sentence(heard)).sure, true);
      assert.equal(say(spec, sentence(wrong)).sure, false);
    }
  });
}

for (const phrase of [
  '공원에서', '세대 차이에 대해', '세일 기간에', '세월이 지나도', '만일 비가 오면',
  '만점을 받고', '천장이 높은 곳에서', '한일 관계에 대해', '이 사람은', '이 분과',
  '이 시간에', '이 점을', '이 쪽에서', '이곳에서', '제가 한 일은', '이번 기회에',
]) {
  test('동음 명사와 지시어를 수량으로 읽지 않는다 | ' + phrase, () => {
    const spec = {id: 'lexical-number', line: '의견을 말씀해 주세요.', keys: [{word: '의견'}]};
    const result = judgeLine(spec, {transcript: phrase + ' 의견을 말씀해 주세요.'}, {whole: false});
    assert.equal(result.checks.numbers, false);
    assert.equal(result.sure, true);
  });
}
for (const [digits, korean, other] of [
  ['3명', '삼 명', '사 명'], ['1분', '일 분', '삼 분'], ['30명', '서른 명', '마흔 명'],
  ['3대', '세 대', '네 대'], ['10000점', '만 점', '천 점'], ['1000장', '천 장', '백 장'],
  ['110명', '백 십 명', '십 명'], ['250명', '이백 오십 명', '오십 명'],
  ['25000원', '이만 오천 원', '오천 원'], ['12000원', '일만 이천 원', '이천 원'],
]) {
  test('온전한 수량의 띄어쓰기 | ' + korean, () => {
    const sentence = value => '표에 적힌 수치는 ' + value + ' 정도예요.';
    const spec = value => ({id: 'spaced-number', line: sentence(value), keys: [{word: value}]});
    for (const [written, heard] of [[digits, korean], [korean, digits]]) {
      assert.equal(say(spec(written), sentence(heard)).sure, true);
      assert.equal(say(spec(written), sentence(other)).sure, false);
    }
    assert.equal(say(spec(other), sentence(korean)).sure, false);
  });
}
test('순서쌍도 붙여 쓴 인원과 숫자 앞뒤를 띄운 인원을 동일하게 읽는다', () => {
  const spec = {id: 'spaced-pairs', line: '아침에는 10명, 저녁에는 20명이 신청했어요.',
    keys: [], orderedPairs: [['아침', '10명'], ['저녁', '20명']]};
  assert.equal(say(spec, '아침에는 10 명, 저녁에는 20 명이 신청했어요.').sure, true);
  assert.equal(say(spec, '아침에는 20 명, 저녁에는 10 명이 신청했어요.').sure, false);
});
test('시 반은 정각과 다른 시각이고 30분을 붙여 읽은 경우와 같다', () => {
  const spec = time => ({id: 'half-hour', line: '행사는 ' + time + '에 시작해요.',
    keys: [{word: time}], orderedPairs: [['행사', time]]});
  for (const [written, spoken] of [['2시 30분', '두 시 반'], ['두 시 반', '2 시 30 분']]) {
    assert.deepEqual(checkSpec(spec(written)), []);
    assert.equal(say(spec(written), '행사는 ' + spoken + '에 시작해요.').sure, true);
    assert.equal(say(spec(written), '행사는 두 시에 시작해요.').sure, false);
  }
  assert.equal(say(spec('2시'), '행사는 두 시 반에 시작해요.').sure, false);
});
for (const [expected, other] of [['2시', '두 시간'], ['2배', '2배수']]) {
  test('수치의 단위 일부로 순서쌍을 충족하지 않는다 | ' + expected + ' ↔ ' + other, () => {
    const model = '표의 기준은 ' + expected + '이고 다음 기준도 ' + expected + '입니다.';
    const spec = {id: 'counter-prefix', line: model, keys: [{word: '표의 기준은 ' + expected}],
      orderedPairs: [['다음 기준', expected]]};
    assert.equal(say(spec, model).sure, true);
    assert.equal(say(spec, model.replace(expected + '입니다', other + '입니다')).sure, false);
  });
}

// 서술격의 현재·과거 연결형은 수량과 단위를 그대로 둔다. 핵심 말, 순서쌍,
// 숫자 덩이 세 검사가 각각 같은 수량으로 읽어야 모범과 받아쓰기가 모두 통과한다.
for (const [term, written, korean, other, template] of [
  ['2명', '2명이서', '두 명이서', '세 명이서', '오늘은 @ 면담을 진행해요.'],
  ['30명', '30명인데요', '서른 명인데요', '마흔 명인데요', '정원이 @ 빈자리가 있나요?'],
  ['3시', '3시니까요', '세 시니까요', '네 시니까요', '시작은 @.'],
  ['10명', '10명이었는데', '열 명이었는데', '아홉 명이었는데', '처음엔 @ 지금은 더 늘었어요.'],
  ['3명', '3명이었고', '세 명이었고', '네 명이었고', '지난주에는 @ 이번 주는 더 많아요.'],
  ['2배', '2배였는데요', '두 배였는데요', '세 배였는데요', '지난주 비용은 @.'],
  ['2배', '2배였고', '두 배였고', '세 배였고', '지난달 가격은 @ 이번 달에는 내렸어요.'],
  ['2명', '2명이지만', '두 명이지만', '세 명이지만', '도우미가 @ 충분해요.'],
  ['3명', '3명이어서', '세 명이어서', '네 명이어서', '한 조가 @ 자리가 넉넉해요.'],
  ['4명', '4명이라는', '네 명이라는', '세 명이라는', '참석자는 @ 답을 받았어요.'],
]) {
  test('수량의 서술격 활용 | ' + korean, () => {
    const sentence = value => template.replace('@', value);
    for (const [model, heard] of [[written, korean], [korean, written]]) {
      const spec = {id: 'inflected-count', line: sentence(model), keys: [{word: term}]};
      assert.equal(judgeLine(spec, {transcript: sentence(heard)}, {whole: false}).sure, true);
      assert.equal(say(spec, sentence(other)).checks.numbers, true);
    }
  });
}
test('인원 순서쌍은 과거와 현재 서술격을 함께 쓰거나 동아리 인원을 복수로 불러도 읽힌다', () => {
  const spec = {id: 'past-present-counts', line: '남자는 30명이고 여자는 110명입니다.',
    keys: [{word: '30명'}, {word: '110명'}], orderedPairs: [['남자', '30명'], ['여자', '110명']]};
  const right = '남자들은 서른 명이었는데 여자들은 백십 명입니다.';
  const swapped = '남자들은 백십 명이었는데 여자들은 서른 명입니다.';
  assert.equal(say(spec, right).sure, true);
  assert.equal(say(spec, swapped).sure, false);
});
test('메뉴 이름의 과거 서술격에서도 1위와 2위가 뒤바뀌면 오답이다', () => {
  const spec = {id: 'menu-ranks', line: '1위는 아메리카노이고 2위는 라떼예요.',
    keys: [], orderedPairs: [['1위', '아메리카노'], ['2위', '라떼']]};
  assert.equal(say(spec, '1위는 아메리카노였고 2위는 라떼였어요.').sure, true);
  assert.equal(say(spec, '1위는 라떼였고 2위는 아메리카노였어요.').sure, false);
});
test('다시 한 번과 다시 한번은 같은 부탁이고, 횟수로 요구한 한 번은 1번과 같다', () => {
  const polite = {id: 'once-more', line: '다시 한번 말씀해 주세요.', keys: [{word: '말씀해 주세요'}]};
  assert.equal(say(polite, '다시 한 번 말씀해 주세요.').sure, true);
  assert.equal(say({...polite, line: '다시 한 번 말씀해 주세요.'}, polite.line).sure, true);
  assert.equal(say({...polite, line: '다시 한번만 말씀해 주세요.'}, '다시 한 번만 말씀해 주세요.').sure, true);
  const count = {id: 'one-attempt', line: '한 번만 눌러 주세요.', keys: [{word: '한 번'}]};
  assert.equal(say(count, '1번만 눌러 주세요.').sure, true);
  assert.equal(say(count, '다시 한 번만 눌러 주세요.').sure, true);
  assert.equal(say(count, '두 번만 눌러 주세요.').sure, false);
  assert.equal(say(count, '다시 한번 눌러 주세요.').sure, false);
});
for (const [noun, counted] of [['잔', '두 잔'], ['팀', '두 팀'], ['봉지', '두 봉지'], ['그릇', '두 그릇']]) {
  test('지시어가 붙은 물건과 실제 수량을 구분한다 | 이 ' + noun, () => {
    const request = {id: 'this-item', line: '확인해 주세요.', keys: [{word: '확인'}]};
    assert.equal(say(request, '이 ' + noun + '도 확인해 주세요.').sure, true);
    const count = {id: 'two-items', line: '2' + noun + ' 확인해 주세요.', keys: [{word: '2' + noun}]};
    assert.equal(say(count, counted + ' 확인해 주세요.').sure, true);
    assert.equal(say(count, '이 ' + noun + ' 확인해 주세요.').sure, false);
  });
}

// 신청 예산의 전체 금액을 한 값으로 읽는다. 숫자와 한글이 섞여도 마지막 자리만
// 가리키는 명세는 통과하지 못한다(예: ‘1만 2천 원’의 2천 원).
for (const [digits, written, tail] of [
  ['12000원', '1만 2천 원', '2000원'],
  ['12000원', '1만 이천 원', '2000원'],
  ['12000원', '일만 2천 원', '2000원'],
  ['12500원', '1만2천500원', '500원'],
  ['35000원', '3.5만 원', '50000원'],
  ['11300원', '1.13만 원', '130000원'],
]) {
  test('예산의 자리 단위 전체를 비교한다 | ' + written, () => {
    const sentence = amount => '재료비는 ' + amount + '입니다.';
    const spec = (amount, value) => ({id: 'budget-place', line: sentence(amount),
      keys: [{word: value}], orderedPairs: [['재료비', value]]});
    for (const [model, heard] of [[digits, written], [written, digits]]) {
      const correct = spec(model, digits);
      assert.deepEqual(checkSpec(correct), []);
      assert.equal(judgeLine(correct, {transcript: sentence(heard)}, {whole: false}).sure, true);
      assert.equal(say(correct, sentence(tail)).sure, false);
    }
    assert.ok(checkSpec(spec(written, tail)).length > 0);
    assert.equal(say(spec(tail, tail), sentence(written)).sure, false);
  });
}

test('순서쌍 단위에서 3개짜리로는 3개이고 13개짜리나 3개월은 다른 값이다', () => {
  const spec = {id: 'bundle-size', line: '세트는 3개짜리로 골랐어요.',
    keys: [{word: '3개'}], orderedPairs: [['세트', '3개']]};
  assert.deepEqual(checkSpec(spec), []);
  assert.equal(say(spec, '세트는 세 개짜리로 골랐어요.').sure, true);
  assert.equal(say(spec, '세트는 열세 개짜리로 골랐어요.').sure, false);
  assert.equal(say(spec, '세트는 3개월짜리로 골랐어요.').sure, false);
});

test('분 동안은 지속 시간이며 사람을 가리키는 이 분께는 2분이 아니다', () => {
  const timer = {id: 'two-minutes', line: '발표는 2분 동안 이어져요.',
    keys: [{word: '2분'}], orderedPairs: [['발표', '2분']]};
  assert.equal(say(timer, '발표는 이 분 동안 이어져요.').sure, true);
  assert.equal(say(timer, '발표는 삼 분 동안 이어져요.').sure, false);
  assert.equal(say(timer, '발표는 이 분께 부탁했어요.').sure, false);
  assert.deepEqual(checkSpec({...timer, line: '발표는 이 분 동안 이어져요.'}), []);
  const person = {id: 'this-person', line: '발표를 부탁해 주세요.', keys: [{word: '발표'}]};
  assert.equal(say(person, '이 분께 발표를 부탁해 주세요.').sure, true);
});

test('붙여 쓴 한대만·한대가는 한 대이고 간접 인용 한대요는 수량의 근거가 아니다', () => {
  for (const [line, transcript] of [
    ['차는 한 대만 빌렸어요.', '차는 한대만 빌렸어요.'],
    ['차는 한 대가 왔어요.', '차는 한대가 왔어요.'],
  ]) {
    const spec = {id: 'one-car', line, keys: [{word: '한 대'}], orderedPairs: [['차', '1대']]};
    assert.deepEqual(checkSpec(spec), []);
    assert.equal(say(spec, transcript).sure, true);
    assert.equal(say(spec, transcript.replace('한대', '두대')).sure, false);
    assert.equal(say(spec, '차는 친구가 한대요.').sure, false);
  }
  const report = {id: 'reported-do', line: '발표는 동생이 맡는대요.', keys: [{word: '동생'}]};
  for (const transcript of ['이번 발표는 동생이 한대요.', '동생이 발표한대요.']) {
    const result = say(report, transcript);
    assert.equal(result.checks.numbers, false);
    assert.equal(result.sure, true);
  }
});

for (const [role, line, keys, orderedPairs] of [
  ['모범', '초인종은 다시 1번 눌렀어요.', [{word: '초인종'}], []],
  ['핵심 말', '초인종은 다시 한 번 눌렀어요.', [{word: '한 번'}], []],
  ['순서쌍', '초인종은 다시 한 번 눌렀어요.', [], [['초인종', '1번']]],
]) {
  test('추가 횟수가 ' + role + '에 명시되면 다시 한 번을 수량으로 읽는다', () => {
    const spec = {id: 'once-again', line, keys, orderedPairs};
    assert.deepEqual(checkSpec(spec), []);
    for (const transcript of ['초인종은 다시 1번 눌렀어요.', '초인종은 다시 한 번 눌렀어요.']) {
      assert.equal(judgeLine(spec, {transcript}, {whole: false}).sure, true);
    }
    assert.equal(say(spec, '초인종은 다시 두 번 눌렀어요.').sure, false);
  });
}

for (const [spoken, numeric, wrong] of [
  ['만 스무 살', '만 20살', '10020살'],
  ['만 삼 년', '만 3년', '10003년'],
  ['만 육 개월', '만 6개월', '10006개월'],
]) {
  test('나이·기간 앞의 만을 자리 단위로 더하지 않는다 | ' + numeric, () => {
    const sentence = amount => '신청 기준은 ' + amount + '입니다.';
    for (const [model, answer] of [[spoken, numeric], [numeric, spoken]]) {
      const value = numeric.slice(2);
      const spec = {id: 'full-age', line: sentence(model), keys: [{word: value}], orderedPairs: [['기준', value]]};
      assert.deepEqual(checkSpec(spec), []);
      assert.equal(say(spec, sentence(answer)).sure, true);
      assert.equal(say(spec, sentence(wrong)).sure, false);
    }
  });
}

for (const [model, replacement, other] of [
  ['접수 번호는 1234입니다.', '접수 번호는 1234예요.', '접수 번호는 1235예요.'],
  ['수업은 12시까지예요.', '수업은 12시까지입니다.', '수업은 12시부터입니다.'],
  ['면담은 9시부터입니다.', '면담은 9시부터예요.', '면담은 9시까지예요.'],
  ['신청자는 5명뿐이에요.', '신청자는 5명뿐입니다.', '신청자는 6명뿐입니다.'],
]) {
  test('번호와 역할 조사 뒤의 상이한 서술격도 같은 수를 가리킨다 | ' + model, () => {
    const end = ' 화면에서 확인해 주세요.';
    for (const [line, heard] of [[model, replacement], [replacement, model]]) {
      const spec = {id: 'number-copula', line: line + end, keys: [{word: '확인'}]};
      assert.equal(say(spec, heard + end).sure, true);
      assert.equal(say(spec, other + end).sure, false);
    }
  });
}

for (const [label, model, heard, wrong, unit, subject] of [
  ['초인종 횟수', '초인종은 다시 1번 눌렀어요.', '초인종은 다시 한번 눌렀어요.', '초인종은 다시 두번 눌렀어요.', '1번', '초인종'],
  ['차 대여 수량', '차는 한 대 빌렸어요.', '차는 한대 빌렸어요.', '차는 두대 빌렸어요.', '1대', '차'],
  ['택시 호출 수량', '택시는 한 대 불렀어요.', '택시는 한대 불렀어요.', '택시는 두대 불렀어요.', '1대', '택시'],
]) {
  test('명시한 ' + label + '은 붙여 쓴 받아쓰기도 해당 단위로 읽는다', () => {
    for (const spec of [
      {id: 'from-model', line: model, keys: [{word: subject}]},
      {id: 'from-key', line: heard, keys: [{word: unit}]},
      {id: 'from-pair', line: heard, keys: [], orderedPairs: [[subject, unit]]},
    ]) {
      assert.deepEqual(checkSpec(spec), []);
      assert.equal(judgeLine(spec, {transcript: heard}, {whole: false}).sure, true);
      assert.equal(say(spec, model).sure, true);
      assert.equal(say(spec, wrong).sure, false);
    }
  });
}
test('두 시간이나 지역에서 같은 직무를 맡은 사람도 대상별 인원을 대조한다',()=>{
 const rows=[
  ["오전에는 학생 두 명이 발표자입니다. 오후에는 학생 세 명이 발표자입니다.", [
   ["오후에는 학생 세 명이 발표자입니다. 오전에는 학생 두 명이 발표자입니다.", true],
   ["오전에는 학생 세 명이 발표자입니다. 오후에는 학생 두 명이 발표자입니다.", false],
   ["오후엔 학생 3명이 발표자입니다 오전엔 학생 2명이 발표자입니다.", true],
   ["오후엔 학생 2명이 발표자입니다 오전엔 학생 3명이 발표자입니다.", false],
  ]],
  ["서울에서는 직원 두 명이 담당자입니다. 부산에서는 직원 세 명이 담당자입니다.", [
   ["부산에서는 직원 3명이 담당자입니다. 서울에서는 직원 2명이 담당자입니다.", true],
   ["서울에서는 직원 3명이 담당자입니다. 부산에서는 직원 2명이 담당자입니다.", false],
  ]],
  ["서울에서는 직원 두 명이 발표자입니다. 부산에서는 직원 세 명이 진행자입니다.", [
   ["부산에서는 직원 세 명이 진행자입니다. 서울에서는 직원 두 명이 발표자입니다.", true],
   ["서울에서는 직원 두 명이 진행자입니다. 부산에서는 직원 세 명이 발표자입니다.", false],
  ]],
  ["커피 두 잔, 차 세 잔을 주문했습니다.", [
   ["세 잔은 차입니다. 두 잔은 커피입니다.", true],
   ["세 잔은 커피입니다. 두 잔은 차입니다.", false],
  ]],
  ["서울에는 직원 두 명이 담당자입니다. 부산에는 직원 세 명이 담당자입니다.", [
   ["부산에는 직원 세 명이 담당자입니다. 서울에는 직원 두 명이 담당자입니다.", true],
   ["서울에는 직원 세 명이 담당자입니다. 부산에는 직원 두 명이 담당자입니다.", false],
  ]],
 ];
 for(const [line,answers] of rows){
  for(const [transcript,correct] of answers){
   const result=say({line,to:'staff',keys:[]},transcript);
   assert.deepEqual([result.sure,result.checks.numbers],[correct,!correct],transcript);
  }
 }
});

// 짝을 지정하지 않은 대사에서는 수량을 생략해도 다음 줄로 진행한다.
// 모범에 나온 수량을 대상별로 모두 말해야 독립 성공으로 집계한다.
const drinksForEach = '학생 한 명당 커피 두 잔, 차 세 잔을 드립니다.';
for (const [label, line, transcript, sure, numbers] of [
  ['차 생략', drinksForEach, '학생에게 커피 두 잔씩 드립니다.', false, false],
  ['커피 생략', drinksForEach, '학생에게 차 세 잔씩 드립니다.', false, false],
  ['차를 생략하고 커피 수량을 틀림', drinksForEach, '학생에게 커피 네 잔씩 드립니다.', false, true],
  ['두 수량 모두 생략', drinksForEach, '학생에게 커피와 차를 드립니다.', false, false],
  ['두 수량과 수령인 유지', drinksForEach, '학생 한 명당 커피 2잔, 차 3잔을 드립니다.', true, false],
  ['품목과 수량을 함께 옮김', drinksForEach, '학생 한 명당 차 세 잔, 커피 두 잔을 드립니다.', true, false],
  ['수량만 맞바꿈', drinksForEach, '학생 한 명당 커피 세 잔, 차 두 잔을 드립니다.', false, true],
  ['시간대 수량 생략', '오전에는 학생 두 명입니다. 오후에는 학생 세 명입니다.', '오전에는 학생 두 명입니다. 오후에는 학생이 있습니다.', false, false],
  ['같은 수량의 다른 대상 생략', '커피 두 잔, 차 두 잔을 드립니다.', '커피 두 잔을 드립니다.', false, false],
  ['수량 하나 생략', '커피 두 잔을 드립니다.', '커피를 드립니다.', false, false],
  ['수량 없는 일반 대사', '혼자 커피를 주문해요.', '혼자 커피를 주문해요.', true, false],
]) {
  test('일반 대사 수량 생략 기준 | ' + label, () => {
    for (const constraints of [{}, { orderedPairs: [] }]) {
      const result = say({ line, to: 'staff', keys: [], ...constraints }, transcript);
      assert.deepEqual([result.verdict, result.sure, result.checks.numbers], ['pass', sure, numbers]);
    }
  });
}


test('지급 시점과 접속 부사를 수령인에서 분리하고 집단을 한정하는 관형절은 유지한다',()=>{
 const groups=[
  ["학생에게 매일 커피 한 잔씩 드립니다.",[
   ["매일 학생에게 커피 한 잔씩 드립니다.",true],
  ]],
  ["매일 학생에게 커피 한 잔씩 드립니다.",[
   ["학생에게 매일 커피 한 잔씩 드립니다.",true],
  ]],
  ["매일 학생에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["매일 모두에게 공책 두 권씩, 교재 한 권씩 드립니다.",true],
   ["매일 모두에게 공책 한 권씩, 교재 두 권씩 드립니다.",false],
  ]],
  ["매번 학생에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["매번 모두에게 공책 두 권씩, 교재 한 권씩 드립니다.",true],
   ["매번 모두에게 공책 한 권씩, 교재 두 권씩 드립니다.",false],
  ]],
  ["평일 학생에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["평일 모두에게 공책 두 권씩, 교재 한 권씩 드립니다.",true],
   ["평일 모두에게 공책 한 권씩, 교재 두 권씩 드립니다.",false],
  ]],
  ["주말 학생에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["주말 모두에게 공책 두 권씩, 교재 한 권씩 드립니다.",true],
   ["주말 모두에게 공책 한 권씩, 교재 두 권씩 드립니다.",false],
  ]],
  ["오전 학생에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["오전 모두에게 공책 두 권씩, 교재 한 권씩 드립니다.",true],
   ["오전 모두에게 공책 한 권씩, 교재 두 권씩 드립니다.",false],
  ]],
  ["당일 학생에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["당일 모두에게 공책 두 권씩, 교재 한 권씩 드립니다.",true],
   ["당일 모두에게 공책 한 권씩, 교재 두 권씩 드립니다.",false],
  ]],
  ["학생에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["학생 한 명당 공책 두 권, 선발된 학생 전원에게만 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 선발된 학생 모두에게만 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 선발된 학생 개개인에게만 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 앞줄에 앉은 학생 전원에게만 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 앞줄에 앉은 학생 모두에게만 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 앞줄에 앉은 학생 개개인에게만 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 필요한 학생 전원에게만 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 필요한 학생 모두에게만 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 필요한 학생 개개인에게만 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 일부 학생 전원에게만 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 일부 학생 모두에게만 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 일부 학생 개개인에게만 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 원하는 학생 전원에게만 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 원하는 학생 모두에게만 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 원하는 학생 개개인에게만 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 그리고 학생에게 교재 한 권을 드립니다.",true],
   ["학생 한 명당 공책 두 권, 또 학생에게 교재 한 권을 드립니다.",true],
   ["학생 한 명당 공책 두 권, 아울러 학생에게 교재 한 권을 드립니다.",true],
   ["매일 학생 한 명당 공책 두 권, 학생에게 교재 한 권을 드립니다.",true],
   ["학생 한 명당 공책 두 권, 선발된 학생 여러분께 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 그리고 학생에게 교재 두 권을 드립니다.",false],
   ["별동대 모두에게 공책 두 권씩, 교재 한 권씩 드립니다.","held"],
   ["학생 한 명당 공책 두 권, 선발된 학생 전원에게만 교재 한 권씩 드립니다.",false],
  ]],
  ["선발된 학생에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["선발된 학생 한 명당 공책 두 권, 선발된 학생 전원에게 교재 한 권을 드립니다.",true],
  ]],
  ["앞줄에 앉은 학생에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["앞줄에 앉은 학생 한 명당 공책 두 권, 앞줄에 앉은 학생 전원에게 교재 한 권을 드립니다.",true],
  ]],
  ["필요한 학생에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["필요한 학생 한 명당 공책 두 권, 필요한 학생 전원에게 교재 한 권을 드립니다.",true],
  ]],
  ["일부 학생에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["일부 학생 한 명당 공책 두 권, 일부 학생 전원에게 교재 한 권을 드립니다.",true],
  ]],
  ["원하는 학생에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["원하는 학생 한 명당 공책 두 권, 원하는 학생 전원에게 교재 한 권을 드립니다.",true],
  ]],
  ["교사에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["교사 여러분께 공책 두 권씩, 교재 한 권씩 드립니다.",true],
   ["교사 여러분께 공책 세 권씩, 교재 한 권씩 드립니다.",false],
  ]],
  ["교사 여러분께 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["교사에게 공책 두 권씩, 교재 한 권씩 드립니다.",true],
  ]],
  ["앞줄에 앉은 대표 학생에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["앞줄에 앉은 대표 학생 한 명당 공책 두 권, 뒷줄에 앉은 대표 학생 전원에게 교재 한 권을 드립니다.",false],
   ["앞줄에 앉은 대표 학생 한 명당 공책 두 권, 앞줄에 앉은 대표 학생 전원에게 교재 한 권을 드립니다.",true],
  ]],
  ["오늘은 학생에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["오늘은 차례대로 모두에게 공책 두 권씩, 교재 한 권씩 드립니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",[
   ["참가자는 빠진 사람 없이 각자 커피 두 잔, 차 세 잔을 받습니다.",true],
   ["각 조는 빠진 사람 없이 각자 커피 두 잔, 차 세 잔을 받습니다.",false],
  ]]
 ];
 for(const [line,cases] of groups){
  for(const [answer,correct] of cases){
   const result=say({line,to:'staff',keys:[]},answer);
   assert.equal(result.verdict,'pass',answer);
   assert.equal(result.sure,correct===true,answer);
   assert.equal(result.checks.numbers,correct===false,answer);
  }
 }
});
test('동일한 시간과 장소를 가리키는 부사격 구절은 수령인을 앞뒤로 옮겨 말할 수 있다',()=>{
 const item='교재 한 권씩 드립니다.';
 function check(model,answer,sure,numbers=false){
  const r=judgeLine({line:model,to:'staff',keys:[]},{transcript:answer});
  assert.deepEqual([r.verdict,r.sure,r.checks.numbers],['pass',sure,numbers],answer);
 }
 for(const where of ['수업 전에','입구 앞에서','행사 시작 전에','회의실 문 뒤에서도']){
  const after='학생에게 '+where+' '+item,before=where+' 학생에게 '+item;
  check(after,before,true);
  check(before,after,true);
  check(after,before.replace('한 권','두 권'),false,true);
 }
 check('학생에게 행사 전에 선정한 '+item,'행사 전에 선정한 학생에게만 '+item,false,true);
 check('학생에게 입구 앞에서 '+item,'회의실 안에서 학생에게 '+item,false);
});

test('같은 수령인과 같은 품목 사이에서 옮긴 방식어, 지급하는 쪽의 주어를 구별한다',()=>{
 function check(model,answer,sure,numbers=false){
  const result=judgeLine({line:model,to:'staff',keys:[]},{transcript:answer});
  assert.deepEqual([result.verdict,result.sure,result.checks.numbers],['pass',sure,numbers],answer);
 }
 const book='교재 한 권씩 드립니다.',items='공책 두 권씩, 교재 한 권씩 드립니다.';
 for(const way of ['미리','먼저','직접','평소보다 일찍','매일 저녁']){
  const after='학생에게 '+way+' '+book,before=way+' 학생에게 '+book;
  check(after,before,true);
  check(before,after,true);
  check(after,before.replace('한 권','두 권'),false,true);
 }
 for(const time of ['오늘은 차례대로','다음 주','매일 저녁']){
  const named=time+' 학생에게 '+items,collective=time+' 모두에게 '+items;
  check(named,collective,true);
  check(collective,named,true);
  check(named,collective.replace('교재 한','교재 두'),false,true);
 }
 for(const giver of ['저희는','저는','제가','교사가']){
  const model='학생에게 '+items,answer=giver+' 학생 한 명당 공책 두 권, 교재 한 권을 드립니다.';
  check(model,answer,true);
  check(answer,model,true);
  check(model,answer.replace('교재 한','교재 두'),false,true);
 }
 for(const group of ['여러분께','모두에게','전원에게']){
  check('신입생에게 '+items,'저희는 신입생 '+group+' '+items,true);
  check('신입생 '+group+' 미리 '+book,'미리 신입생 '+group+' '+book,true);
 }
 check('학생에게 우수 '+book,'우수 학생에게만 '+book,false,true);
 check('학생에게 '+items,'학생 한 명당 공책 두 권, 제가 뽑은 학생에게만 교재 한 권씩 드립니다.',false,true);
 check('제가 뽑은 학생에게 '+items,'제가 뽑은 학생에게만 '+items,true);
});

test('배분받는 사람의 범위는 원고와 발화에 실제로 남은 수식구를 비교한다',()=>{
 const line='학생에게 공책 두 권씩, 교재 한 권씩 드립니다.';
 function check(model,answer,sure,numbers=false){
  const result=judgeLine({line:model,to:'staff',keys:[]},{transcript:answer});
  assert.deepEqual([result.verdict,result.sure,result.checks.numbers],['pass',sure,numbers],answer);
 }
 for(const modifier of ['먼저 오는','아픈','우수','앞줄','희망','어린','외국인','아침에 온']){
  for(const target of [modifier+' 학생에게만',modifier+' 학생 전원에게만']){
   check(line,'학생 한 명당 공책 두 권, '+target+' 교재 한 권씩 드립니다.',false,true);
  }
  check(modifier+' '+line,modifier+' 학생에게만 공책 두 권씩, 교재 한 권씩 드립니다.',true);
 }
 check(line,'지역 학생에게 공책 두 권씩, 교재 한 권씩 드립니다.',false);
 check(line,'지역 학생에게만 공책 두 권씩, 교재 한 권씩 드립니다.',false,true);
 for(const connector of ['그리고','또','게다가','아울러','바로 그']){
  check(line,'학생 한 명당 공책 두 권, '+connector+' 학생에게 교재 한 권을 드립니다.',true);
 }
 const items=' 공책 두 권씩, 교재 한 권씩 드립니다.';
 for(const role of ['신입생','교사']){
  check(role+' 모두에게'+items,role+' 전원에게'+items,true);
  check(role+' 전원에게'+items,role+' 모두에게'+items,true);
  check(role+' 모두에게'+items,role+' 전원에게'+items.replace('두 권','세 권'),false,true);
 }
 for(const time of ['매 학기','수업 후']){
  check(time+' 학생에게'+items,time+' 모두에게'+items,true);
  check(time+' 모두에게'+items,time+' 학생에게'+items,true);
  check(time+' 학생에게'+items,time+' 모두에게'+items.replace('두 권','세 권'),false,true);
 }
 check('오늘은 학생에게'+items,'오늘은 골고루 모두에게'+items,true);
 check('학생에게 일괄적으로'+items,'일괄적으로 학생에게'+items,true);
});

test('반복해서 지칭한 수령인과 일부 학생에게만 지급한 품목을 구별한다', () => {
  const line = '학생에게 공책 두 권씩, 교재 한 권씩 드립니다.';
  for (const [qualifier, same] of [
    ['그', true], ['같은', true], ['바로 그', true], ['해당', true],
    ['필요한', false], ['도움이 필요한', false], ['원하는', false], ['일부', false], ['앞줄에 앉은 대표', false],
  ]) {
    const result = say({ line, to: 'staff', keys: [] },
      '학생 한 명당 공책 두 권, ' + qualifier + ' 학생에게 교재 한 권을 드립니다.');
    assert.deepEqual([result.verdict, result.sure, result.checks.numbers], ['pass', same, !same], qualifier);
  }
});

test('수령인이 긴 표현이어도 각 품목과 수량을 함께 옮기면 같은 답이다', () => {
  const line = '오늘은 모든 학생에게 커피 두 잔씩, 차 세 잔씩 드립니다.';
  for (const [answer, sure] of [
    ['오늘은 모든 학생에게 차 세 잔씩, 커피 두 잔씩 드립니다.', true],
    ['오늘은 모든 학생에게 차 두 잔씩, 커피 세 잔씩 드립니다.', false],
  ]) assert.equal(say({ line, to: 'staff', keys: [] }, answer).sure, sure, answer);
  const restricted = '원하는 학생에게 공책 두 권씩, 교재 한 권씩 드립니다.';
  const same = '원하는 학생 한 명당 공책 두 권, 원하는 학생에게 교재 한 권을 드립니다.';
  assert.equal(say({ line: restricted, to: 'staff', keys: [] }, same).sure, true);
});

test('단체에게 준 수량과 ‘모두에게’ 앞에 붙은 시간·장소를 확인한다', () => {
  for (const name of ['동아리', '모둠', '부서', '단체']) {
    const line = name + ' 1팀당 커피 두 잔, 차 세 잔을 드립니다.';
    const same = say({ line, to: 'staff', keys: [] }, name + '에게 커피 두 잔씩, 차 세 잔씩 드립니다.');
    assert.deepEqual([same.sure, same.checks.numbers], [true, false], name);
    const ambiguous = say({ line: name + '에게 공책 두 권씩 드립니다.', to: 'staff', keys: [] },
      '여러분께 공책 두 권씩 드립니다.');
    assert.deepEqual([ambiguous.sure, ambiguous.checks.numbers], [false, false], name);
  }
  const role = '신입생마다 공책 두 권, 교재 한 권을 줍니다.';
  const all = '신입생 전원에게 공책 두 권씩, 교재 한 권씩 줍니다.';
  for (const [line, answer] of [[role, all], [all, role]]) {
    assert.equal(say({ line, to: 'staff', keys: [] }, answer).sure, true);
  }
  for (const context of ['오늘은', '내일', '강당에서는']) {
    const rest = ' 공책 두 권씩, 교재 한 권씩 드립니다.';
    const result = say({ line: context + ' 학생에게' + rest, to: 'staff', keys: [] }, context + ' 모두에게' + rest);
    assert.deepEqual([result.verdict, result.sure, result.checks.numbers], ['pass', true, false], context);
  }
});

test('같은 기간의 발표 횟수는 가장 최근에 밝힌 달을 따른다',()=>{
 const before='이번 달에 예정된 발표는 ',after='입니다. 네가 발표하면 됩니다. ';
 for(const [tail,owner] of [
  ['다음 달은 시험 기간입니다. 같은 달 전체 발표는 한 번뿐입니다. 이번 달에는 모두 네 번 발표합니다.',false],
  ['지난 달은 시험 기간입니다. 같은 달 전체 발표는 한 번뿐입니다.',false],
  ['이번 달은 시험 기간입니다. 같은 달 전체 발표는 한 번뿐입니다.',true],
  ['다음 달은 시험 기간입니다. 이번 달 전체 발표는 한 번뿐입니다.',true],
 ]){
  const spec={line:before+'네 차례'+after+tail,to:'staff',keys:[]};
  for(const [expression,correct] of [['너의 차례',owner],['4차례',!owner]]){
   const result=say(spec,before+expression+after+tail);
   assert.deepEqual([result.sure,result.checks.numbers],[correct,!correct],tail+expression);
  }
 }
});

test('같은 달과 같은 학기는 명시한 달력값을 따르고 비교한 달은 같은 달로 보지 않는다',()=>{
 for(const [period,detail,owner] of [
  ["이번 달","이번 달은 5월이고 6월은 시험 기간입니다. 같은 달 전체 발표는 한 번뿐입니다. 이번 달에는 모두 네 번 발표합니다.",false],
  ["이번 달","한 달 동안 준비합니다. 같은 달 전체 발표는 한 번뿐입니다.",true],
  ["이번 달","매달 연습합니다. 같은 달 전체 발표는 한 번뿐입니다.",true],
  ["이번 달","이번 달은 5월이 아니라 6월입니다. 같은 달 전체 발표는 한 번뿐입니다.",true],
  ["이번 달","이번 달은 5월이 아니라 6월입니다. 5월 전체 발표는 한 번뿐입니다.",false],
  ["이번 달","이번 달은 5월이 아니라 6월입니다. 6월 전체 발표는 한 번뿐입니다.",true],
  ["이번 달","이번 달은 5월 말고 6월입니다. 같은 달 전체 발표는 한 번뿐입니다.",true],
  ["이번 달","이번 달은 5월이 아니고 유월입니다. 오월 전체 발표는 한 번뿐입니다.",false],
  ["이번 달","이번 달은 5월이 아니라 6월입니다. 다음 달은 평가 기간입니다. 같은 달 전체 발표는 한 번뿐입니다.",false],
  ["이번 학기","이번 학기는 1학기가 아니라 2학기입니다. 같은 학기 전체 발표는 한 번뿐입니다.",true],
  ["올해","올해는 2025년이 아니고 2026년입니다. 2025년 전체 발표는 한 번뿐입니다.",false],
  ["이 학기","이번 학기는 1학기입니다. 같은 학기 전체 발표는 한 번뿐입니다.",true],
  ["이 분기","이번 분기는 1분기입니다. 2분기 전체 발표는 한 번뿐입니다.",false],
  ["제 이 학기","이번 학기는 1학기입니다. 같은 학기 전체 발표는 한 번뿐입니다.",false],
  ["제2학기","2학기는 축제 기간입니다. 같은 학기 전체 발표는 한 번뿐입니다.",true],
  ["이번 달","이번 달은 5월이고 5월은 축제 기간입니다. 같은 달 전체 발표는 한 번뿐입니다.",true],
  ["이번 달","이번 달은 오월이고 유월은 시험 기간입니다. 같은 달 전체 발표는 한 번뿐입니다.",false],
  ["이번 달","이번 달은 5월입니다. 오월 전체 발표는 한 번뿐입니다.",true],
  ["이번 달","5월인 이번 달은 축제 기간입니다. 5월 전체 발표는 한 번뿐입니다.",true],
  ["이번 달","이번 달은 5월보다 바쁩니다. 5월 전체 발표는 한 번뿐입니다.",false],
  ["5월","6월은 시험 기간입니다. 같은 달 전체 발표는 한 번뿐입니다.",false],
  ["5월","오월은 축제 기간입니다. 같은 달 전체 발표는 한 번뿐입니다.",true],
  ["이번 학기","이번 학기는 1학기이고 2학기는 실습 기간입니다. 같은 학기 전체 발표는 한 번뿐입니다.",false],
  ["올해","올해는 2026년이고 2027년은 실습 기간입니다. 같은 해 전체 발표는 한 번뿐입니다.",false],
  ["이번 달","이번 달은 2026년 5월이고 2027년 5월은 실습 기간입니다. 같은 달 전체 발표는 한 번뿐입니다.",false],
 ]){
  const line=period+'에 예정된 발표는 네 차례입니다. 네가 발표하면 됩니다. '+detail;
  for(const [expression,correct] of [['너의 차례',owner],['4차례',!owner]]){
   const result=say({line,to:'staff',keys:[]},line.replace('네 차례',expression));
   assert.deepEqual([result.sure,result.checks.numbers],[correct,!correct],line+' '+expression);
  }
 }
});

test('차량 답에서 문장을 맺는 한대요는 1대가 아니며 횟수를 묻지 않은 부탁의 한번은 숫자가 아니다', () => {
  const car = {id: 'car', line: '차는 1대 빌렸어요.', keys: [{word: '한 대'}], orderedPairs: [['차', '1대']]};
  assert.equal(say(car, '차는 친구가 준비한대요.').sure, false);
  assert.equal(say(car, '차는 친구가 대신 한대요.').sure, false);
  assert.equal(say(car, '차는 친구가 대신 한대.').sure, false);
  const request = {id: 'request', line: '내용을 확인해 주세요.', keys: [{word: '확인'}]};
  const result = say(request, '내용을 다시 한번 확인해 주세요.');
  assert.equal(result.checks.numbers, false);
  assert.equal(result.sure, true);
});

test('재진술 뒤의 출구 번호와 조건절에서 말하는 횟수를 구분한다', () => {
  const exit = '3번 출구에서 만납니다.';
  const condition = '한번 말하면 알아들어야지.';
  for (const [line, transcript, correct] of [
    [exit, '다시 한 번 말하면, ' + exit, true],
    [exit, '다시 한 번 말하면 ' + exit, true],
    [exit, '다시 한 번 말하면 1번 출구에서 만납니다.', false],
    [exit, '한 번 더 말하면, ' + exit, true],
    [exit, '한번 더 말하면, ' + exit, true],
    ['한 번 더 말하면, ' + exit, '1번 출구에서 만납니다.', false],
    ['다시 한 번 말하면, ' + exit, '다시 1번 말하면, 1번 출구에서 만납니다.', false],
    [exit, '다시 1번 말하면, 2번 출구에서 만납니다.', false],
    [condition, '1번 말하면 알아들어야지.', true],
    ['한 번 말하면 알아들어야지.', condition, true],
    ['두 번 말하면 알아들어야지.', condition, false],
    ['두 번 더 말하면, 알아들어야지.', '한번 더 말하면, 알아들어야지.', false],
    ['한번 더 말하면, 알아들어야지.', '두 번 더 말하면, 알아들어야지.', false],
    ['다시 두 번 말하면, 알아들어야지.', '다시 한 번 말하면, 알아들어야지.', false],
  ]) {
    const result = say({id:'exit', line, keys:[]}, transcript);
    assert.deepEqual([result.sure, result.checks.numbers], [correct, !correct], transcript);
  }
});

test('정해진 기간의 회의 횟수와 차례의 주인을 양방향으로 구별한다', () => {
  const line = '이번 달에 잡힌 회의가 네 차례입니다.';
  for (const [phrase, correct] of [['4차례', true], ['4회', true], ['3회', false], ['당신 차례', false]]) {
    const other = line.replace('네 차례', phrase);
    for (const [model, heard] of [[line, other], [other, line]]) {
      const result = say({id:'count', line:model, keys:[]}, heard);
      assert.deepEqual([result.sure, result.checks.numbers], [correct, !correct], heard);
    }
  }
  const turn = '이번 주 첫 발표가 네 차례입니다. 앞으로 나오십시오.';
  for (const [changed, correct] of [['당신의 차례', true], ['4차례', false]]) {
    const other = turn.replace('네 차례', changed);
    for (const [model, heard] of [[turn, other], [other, turn]]) {
      const r = say({id:'turn', line:model, keys:[]}, heard);
      assert.deepEqual([r.sure, r.checks.numbers], [correct, !correct], heard);
    }
  }
});

test('차량명 뒤의 한대는 모범에 적힌 인용 또는 수량과 대조한다', () => {
  const line = '학교에서 내일부터 셔틀버스를 운행한다고 해서 미리 예약했습니다.';
  const reported = '학교에서 내일부터 셔틀버스 한대 그래서 몇 대인지는 모르지만 미리 예약했습니다.';
  const bicycle = '자전거 20대 학생들에게 대여하겠습니다.';
  const costume = '20대 학생이 공연을 한다고 해서 학생이 쓸 의상을 미리 예약했습니다.';
  const heardCostume = costume.replace('한다고 해서', '한대');
  for (const [model, heard, correct] of [
    [line, reported, true], [reported, line, true],
    [line, reported.replace('한대', '1대'), false],
    [line.replace('셔틀버스를', '셔틀버스 20대를'), reported, false],
    [bicycle, bicycle.replace('20대', '한대'), false],
    [bicycle, '자전거 한대 학생들한테 대여하겠습니다.', false],
    [bicycle.replace('20대', '한대'), bicycle, false],
    [costume, heardCostume, true], [heardCostume, costume, true],
    [costume, heardCostume.replace('20대', '30대'), false],
    ['셔틀버스 한대 운행합니다.', '셔틀버스 1대 운행합니다.', true],
    ['셔틀버스 1대 운행합니다.', '셔틀버스 한대 운행합니다.', true],
  ]) {
    const result = say({id:'bus', line:model, keys:[]}, heard);
    assert.deepEqual([result.sure, result.checks.numbers], [correct, !correct], heard);
  }
});

test('기간 뒤의 네 차례에서 청자 지시와 행사 횟수를 가르며 모호한 뜻은 보류한다', () => {
  const owner = '이번 주 첫 발표가 네 차례입니다. 먼저 발표해 주세요.';
  for (const boundary of [' ', ', ', '. ']) {
    const answer = owner.replace('. ', boundary);
    for (const form of ['네 차례', '당신의 차례', '4차례']) {
      const other = answer.replace('네 차례', form);
      for (const [line, heard] of [[owner, other], [other, owner]]) {
        const r = say({id:'turn', line, keys:[]}, heard);
        assert.deepEqual([r.sure, r.checks.numbers], [form !== '4차례', form === '4차례'], heard);
      }
    }
  }
  for (const topic of ['이번 주 청소는', '다음 주 발표는']) {
    const line = topic + ' 네 차례예요.';
    for (const form of ['네 차례', '니 차례', '4차례', '3차례']) {
      const other = line.replace('네 차례', form);
      for (const [model, heard] of [[line, other], [other, line]]) {
        const r = say({id:'ambiguous-turn', line:model, keys:[]}, heard);
        assert.deepEqual([r.sure, r.checks.numbers], [false, form === '3차례'], heard);
      }
    }
  }
});

test('연령대 대조는 명사의 조사와 휴지에 관계없이 같은 자리의 숫자를 찾는다', () => {
  const line = '20대 학생이 공연을 한다고 해서 학생이 쓸 의상을 미리 예약했습니다.';
  for (const who of ['20대 학생은', '20대, 학생도', '30대 학생은']) {
    const other = line.replace('20대 학생이', who).replace('한다고 해서', '한대');
    for (const [model, heard] of [[line, other], [other, line]]) {
      const r = say({id:'age', line:model, keys:[]}, heard);
      assert.deepEqual([r.sure, r.checks.numbers], [who.startsWith('20'), who.startsWith('30')], heard);
    }
  }
});

test('아침과 저녁의 차량 대수는 각각 말한 수로 대조한다', () => {
  const line = '아침 셔틀버스 두 대를 예약했고 저녁 셔틀버스도 두 대를 예약했습니다.';
  const other = '아침 셔틀버스 한 대를, 저녁 셔틀버스 두 대를 예약했습니다.';
  for (const [model, heard, sure, numbers] of [
    [line, '아침 셔틀버스 두 대를 예약했고 저녁 셔틀버스는 한대 예약했습니다.', false, true],
    [line, '아침 셔틀버스 한대 예약했고 저녁 셔틀버스는 두 대 예약했습니다.', false, true],
    [line, '아침 셔틀버스 두 대를 예약했고 저녁 셔틀버스도 예약했습니다.', false, false],
    [line, '저녁 셔틀버스 2대를 예약했고 아침 셔틀버스도 2대를 예약했습니다.', true, false],
    [line, line + ' 공연을 한대 그래서 표를 샀습니다.', true, false],
    [line, '아침 셔틀버스는 운행을 한대 그래서 두 대를 예약했고 저녁에도 두 대를 예약했습니다.', true, false],
    [line, '아침 셔틀버스는 운행을 한대 그래서 두 대를 예약했고 저녁에는 한대 예약했습니다.', false, true],
    [line, '아침 셔틀버스는 운행을 한대 그래서 예약했고 저녁에는 두 대를 예약했습니다.', false, false],
    [other, '저녁 셔틀버스 두 대를, 아침 셔틀버스 한 대를 예약했습니다.', true, false],
    [other, '아침 셔틀버스 두 대를, 저녁 셔틀버스 한 대를 예약했습니다.', false, true],
    [other, '한 대는 아침 셔틀버스로, 두 대는 저녁 셔틀버스로 예약했습니다.', true, false],
    [other, '두 대는 저녁 셔틀버스로, 한 대는 아침 셔틀버스로 예약했습니다.', true, false],
    [other, '두 대는 아침 셔틀버스로, 한 대는 저녁 셔틀버스로 예약했습니다.', false, true],
    ['버스 2대와 택시 2대를 부르겠습니다', '버스 2대와 택시 한대 부르겠습니다', false, true],
    ['버스 2대와 택시 3대를 부르겠습니다.', '택시 3대와 버스 2대를 부르겠습니다.', true, false],
    ['버스 2대와 택시 3대를 부르겠습니다.', '택시 2대와 버스 3대를 부르겠습니다.', false, true],
    ['20대와 30대 학생이 참여합니다.', '30대와 20대 학생이 참여합니다.', true, false],
    ['20대와 30대 학생이 참여합니다.', '30대와 40대 학생이 참여합니다.', false, true],
  ]) {
    const r = say({id:'shuttles', line:model, keys:[]}, heard);
    assert.deepEqual([r.sure, r.checks.numbers], [sure, numbers], heard);
  }
});

test('네 차례의 뜻을 하나로 정하는 것은 실제로 말한 일정이다', () => {
  const task = '이번 주 청소는 네 차례예요.';
  const days = ' 월요일과 화요일, 목요일과 토요일에 한 번씩 해야 해요.';
  const scheduled = '이번 달에 예정된 점검은 네 차례입니다. 모든 점검을 하십시오.';
  const all = '이번 달에 예정된 점검은 네 차례입니다. 네가 모든 점검을 하면 됩니다.';
  const first = '이번 주 첫 발표가 네 차례입니다. 네가 먼저 발표하면 됩니다.';
  const declared = '이번 주 첫 발표가 네 차례입니다. 네가 첫 번째로 발표하기로 했습니다.';
  for (const [model, heard, sure, numbers] of [
    [task.replace('네 차례', '4차례'), task, false, false],
    [task, task.replace('네 차례', '4차례'), false, false],
    [task + days, task.replace('네 차례', '4차례') + days, true, false],
    [task.replace('네 차례', '4차례') + days, task + days, true, false],
    [task + days, task.replace('네 차례', '3차례') + days, false, true],
    [scheduled, scheduled.replace('네 차례', '4차례'), true, false],
    [scheduled, scheduled.replace('네 차례', '당신의 차례'), false, true],
    [all, all.replace('네 차례', '4차례'), true, false],
    [all, all.replace('네 차례', '당신의 차례'), false, true],
    [scheduled.replace('모든 점검을', '빠짐없이 점검을'), scheduled.replace('모든 점검을', '빠짐없이 점검을').replace('네 차례', '4차례'), true, false],
    [first, first.replace('. ', ' '), true, false],
    [first, first.replace('네 차례', '4차례'), false, true],
    [declared, declared.replace('. ', ' '), true, false],
    [declared, declared.replace('네 차례', '4차례'), false, true],
  ]) {
    const r = say({id:'scheduled', line:model, keys:[]}, heard);
    assert.deepEqual([r.sure, r.checks.numbers], [sure, numbers], heard);
  }
});

test('차량 대수와 별도로 센 인원, 차량의 용도, 실제 연령대를 구별한다', () => {
  const joined = '버스를 20대, 학생을 30명, 승합차를 10대 준비했습니다.';
  const swapped = '버스를 10대, 학생을 30명, 승합차를 20대 준비했습니다.';
  const service = '버스는 20대, 학생 수송에 쓰고 승합차는 30대, 교사 수송에 쓰겠습니다.';
  const timetable = '아침 셔틀버스 한 대를, 저녁 셔틀버스 두 대를 예약했습니다.';
  for (const [model, heard, sure, numbers] of [
    [joined, swapped, false, true], [swapped, joined, false, true],
    [joined, '승합차를 10대, 학생을 30명, 버스를 20대 준비했습니다.', true, false],
    [service, '버스는 30대, 학생 수송에 쓰고 승합차는 20대, 교사 수송에 쓰겠습니다.', false, true],
    ['20대와 30대 학생을 20명 모집했습니다.', '30대와 20대 학생을 스무 명 모집했습니다.', true, false],
    [timetable, '아침에 두 대 저녁에 한 대 예약했습니다', false, true],
    [timetable, '저녁에 두 대 아침에 한 대 예약했습니다', true, false],
    [timetable, '셔틀버스 두 대를, 셔틀버스 한 대를 예약했습니다', false, false],
  ]) {
    const r = say({id:'binding', line:model, keys:[]}, heard);
    assert.deepEqual([r.sure,r.checks.numbers],[sure,numbers],heard);
  }
});

test('같은 기간에 그 활동이 단 한 번이고 청자가 맡으면 네 차례는 청자의 순번이다', () => {
  const first = '이번 달에 예정된 발표는 네 차례입니다. 네가 발표하면 됩니다. ';
  for (const [fact, form, correct] of [
    ['이번 달 전체 발표는 한 번만 합니다.', '너의 차례', true],
    ['이번 달 전체 발표는 한 번만 합니다.', '4차례', false],
    ['다음 달 전체 발표는 한 번만 합니다.', '4차례', true],
    ['이번 달 전체 점검은 한 번만 합니다.', '4차례', true],
    ['이번 달 전체 발표는 네 번만 합니다.', '4차례', true],
  ]) {
    const a = first + fact, b = first.replace('네 차례', form) + fact;
    for (const [line,heard] of [[a,b],[b,a]]) {
      const r = say({id:'only-turn',line,keys:[]},heard);
      assert.deepEqual([r.sure,r.checks.numbers],[correct,!correct],heard);
    }
  }
});

test('차례의 주인과 반복 횟수를 문맥에 맞게 대조한다', () => {
  const accepted = [
    ['이제 네 차례예요.', '이제 니 차례예요.'],
    ['이제 네 차례가 돌아왔어요.', '이제 당신 차례가 돌아왔어요.'],
    ['이제 내 차례예요.', '이제 제 차례예요.'],
    ['이번 차례에는 제가 설명하겠습니다.', '이 차례에는 제가 설명하겠습니다.'],
    ['연습을 네 차례 반복했습니다.', '연습을 4번 반복했습니다.'],
    ['발표 횟수는 총 네 차례예요.', '발표 횟수는 총 4번이에요.'],
  ];
  for (const [a, b] of accepted) for (const [line, transcript] of [[a, b], [b, a]]) {
    const r = say({id:'turn', line, keys:[], minSyllables:1}, transcript);
    assert.deepEqual([r.sure, r.checks.numbers], [true, false], transcript);
  }
  const wrong = say({id:'four', line:'연습을 네 차례 반복했습니다.', keys:[]}, '연습을 세 차례 반복했습니다.');
  assert.deepEqual([wrong.sure, wrong.checks.numbers], [false, true]);
});

test('재진술 서두와 실제 발화 횟수를 숫자 표기 양쪽에서 구분한다', () => {
  const destination = '2번 출구에서 만나겠습니다.';
  const once = '한 번 말하면 알아들어야지.';
  for (const [a, b] of [[once, '1번 말하면 알아들어야지.'],
    ['다시 한 번만 더 말씀드리면 ' + destination, '다시 1번만 더 말씀드리면 ' + destination]]) {
    for (const [line, transcript] of [[a, b], [b, a]]) {
      const r = say({id:'once', line, keys:[], minSyllables:1}, transcript);
      assert.deepEqual([r.sure, r.checks.numbers], [true, false], transcript);
    }
  }
  for (const [line, transcript] of [[once, '두 번 말하면 알아들어야지.'], ['두 번 말하면 알아들어야지.', once],
    [destination, '다시 1번만 더 말씀드리면 3번 출구에서 만나겠습니다.']]) {
    const r = say({id:'wrong', line, keys:[], minSyllables:1}, transcript);
    assert.deepEqual([r.sure, r.checks.numbers], [false, true], transcript);
  }
});

test('학생 운송에 쓸 버스 대수와 탑승 학생의 연령대를 구분한다', () => {
  const spec = {id:'bus', line:'시내버스 20대 학생 운송에 쓰겠습니다.', keys:[]};
  for (const [size, correct] of [['스무 대', true], ['한대', false], ['한 대', false], ['1대', false]]) {
    const r = say(spec, spec.line.replace('20대', size));
    assert.deepEqual([r.sure, r.checks.numbers], [correct, !correct], size);
  }
  const age = {id:'age', line:'시내버스에서 20대 학생이 내일 공연을 한다고 해서 미리 예약했습니다.', keys:[]};
  const reported = age.line.replace('공연을 한다고 해서', '공연을 한대 그래서');
  for (const [transcript, correct] of [[reported, true], [reported.replace('20대', '30대'), false]]) {
    const r = say(age, transcript);
    assert.deepEqual([r.sure, r.checks.numbers], [correct, !correct], transcript);
  }
});

test('버튼 1번을 선택하는 문항에서 한 번 더 누른 횟수는 번호의 근거가 되지 않는다', () => {
  const spec = {id: 'button-number', line: '문의 유형을 고를 때는 버튼 1번을 눌러 주세요.',
    keys: [], orderedPairs: [['버튼', '1번']]};
  assert.deepEqual(checkSpec(spec), []);
  for (const transcript of [
    '문의 유형을 고를 때는 버튼 1번을 눌러 주세요.',
    '문의 유형을 고를 때는 버튼 1번을 다시 한번 눌러 주세요.',
  ]) assert.equal(say(spec, transcript).sure, true);
  for (const transcript of [
    '문의 유형을 고를 때는 버튼을 다시 한 번 눌러 주세요.',
    '문의 유형을 고를 때는 버튼을 다시 한번 눌러 주세요.',
    '문의 유형을 고를 때는 버튼을 1번 눌러 주세요.',
  ]) {
    const result = say(spec, transcript);
    assert.equal(result.verdict, 'note');
    assert.equal(result.sure, false);
  }
});

test('버튼을 한 번 더 누르는 문항에서는 번호만 지정한 답이 횟수를 대신하지 않는다', () => {
  const spec = {id: 'button-count', line: '버튼을 다시 1번 눌러 주세요.',
    keys: [{word: '1번'}], orderedPairs: [['버튼', '1번']]};
  assert.deepEqual(checkSpec(spec), []);
  assert.equal(say(spec, '버튼을 다시 한번 눌러 주세요.').sure, true);
  assert.equal(say(spec, '버튼 1번을 눌러 주세요.').sure, false);
  const alternate = {...spec, variants: ['버튼 1번을 눌러 주세요.']};
  assert.equal(say(alternate, alternate.variants[0]).sure, true);
});

// drama-judge-7(11-03): 숫자 한 자리 차이가 자모로는 0.8을 넘어 같은 말로 잡히던 것.
test('numbers: a different number never earns a sure pass, the same number does', () => {
 const spec={id:'num',line:'네, 설문에 따르면 샐러드를 고른 학생은 14퍼센트였어요.',minSyllables:9,keys:[{word:'설문에 따르면'},{word:'14퍼센트',alts:['십사 퍼센트','14%']}]};
 for(const wrong of ['네, 설문에 따르면 샐러드를 고른 학생은 24퍼센트였어요.','설문에 따르면 샐러드는 41퍼센트였어요.']){
  const result=judgeLine(spec,{transcript:wrong});
  assert.equal(result.sure,false,wrong);
  assert.equal(result.checks.numbers,true,wrong);
 }
 assert.equal(judgeLine(spec,{transcript:spec.line}).sure,true);
 assert.equal(judgeLine(spec,{transcript:'설문에 따르면 샐러드는 14%였어요.'}).checks.numbers,false);
 assert.equal(judgeLine(spec,{transcript:'설문에 따르면 샐러드를 고른 학생은 십사 퍼센트였어요.'}).checks.numbers,false);
});

test('numbers: a line without numbers is not affected by a number in the answer that a key allows', () => {
 const spec={id:'num2',line:'학생 300명한테 물어본 결과 아침에는 샌드위치가 1위였어요.',keys:[{word:'300명',alts:['삼백 명']},{word:'물어본 결과'},{word:'샌드위치'}]};
 assert.equal(judgeLine(spec,{transcript:'학생 200명한테 물어본 결과 아침에는 샌드위치가 1위였어요.'}).sure,false);
 assert.equal(judgeLine(spec,{transcript:'학생 삼백 명한테 물어본 결과 아침에는 샌드위치가 1위였어요.'}).checks.numbers,false);
});

// GPT GA2 · Opus r18(11-03): 숫자는 묶음으로 본다 — 변형 하나의 숫자를 모두 말하면 받고, 그 가운데 하나만 떼어 틀린 사실로 말하면 받지 않는다.
test('numbers: the heard numbers must match one variant as a set', () => {
 const spec={id:'num3',free:true,line:'평소에 비해 시험 기간에는 밤에 손님이 훨씬 많아요.',minSyllables:9,keys:[{word:'평소에 비해',alts:['평소보다']},{word:'밤',alts:['8시']},{word:'많아요',alts:['늘었어요']}],
  variants:['평소에 비해 시험 기간 밤에는 손님이 30명에서 110명으로 늘었어요.','평소에 비해 시험 기간 밤에는 손님이 80명 더 많아요.']};
 assert.equal(judgeLine(spec,{transcript:'평소에 비해 시험 기간에는 밤에 손님이 30명에서 110명으로 늘어서 훨씬 많아요.'}).checks.numbers,false);
 assert.equal(judgeLine(spec,{transcript:'평소에 비해 시험 기간에는 밤에 손님이 80명 더 많아요.'}).checks.numbers,false);
 assert.equal(judgeLine(spec,{transcript:'평소에 비해 시험 기간에는 밤에 손님이 30명 늘었어요.'}).checks.numbers,true);
 assert.equal(judgeLine(spec,{transcript:'평소보다 시험 기간에 밤 8시에 손님이 훨씬 많아요.'}).checks.numbers,false);
});

// 아르곤 drama-judge-7c(11-03): 들린 칸의 숫자는 변형에서도 빼고, 변형 묶음 여럿을 함께 말해도 받는다.
test('numbers: a heard key slot removes its numbers from the variants too, and several variant groups may be combined', () => {
 const spec={id:'num4',free:true,line:'설문에 따르면 학생의 절반이 샌드위치를 골랐습니다.',keys:[{word:'샌드위치'},{word:'절반',alts:['50퍼센트']}],
  variants:['학생 300명한테 물어본 결과 50퍼센트가 샌드위치를 골랐습니다.','평소에 비해 30명에서 110명으로 늘었어요.','80명 더 많아요.']};
 assert.equal(judgeLine(spec,{transcript:'학생 300명한테 물어본 결과 절반이 샌드위치를 골랐습니다.'}).checks.numbers,false);
 assert.equal(judgeLine(spec,{transcript:'샌드위치는 절반, 30명에서 110명으로 80명 늘었어요.'}).checks.numbers,false);
 assert.equal(judgeLine(spec,{transcript:'샌드위치는 절반, 손님이 30명 늘었어요.'}).checks.numbers,true);
 assert.equal(judgeLine(spec,{transcript:'학생 200명한테 물어본 결과 절반이 샌드위치를 골랐습니다.'}).checks.numbers,true);
});

// Fable 설계 검토 A′(11-03): 숫자는 「숫자+붙은 꼬리」 덩이로 본다 — 변형의 「110명이나」 · 「80명 더」가 틀린 자리의 110 · 80을 열지 않는다.
test('numbers: a number is compared with its attached tail, so a variant number does not open a wrong role', () => {
 const spec={id:'num5',free:true,line:'평소에 비해 시험 기간에는 밤에 손님이 훨씬 많아요.',minSyllables:7,keys:[{word:'평소에 비해',alts:['평소보다']},{word:'밤',alts:['8시부터 10시','8시']},{word:'많아요',alts:['많아졌어요','늘어났어요']}],
  variants:['평소에 비해 시험 기간에는 밤 손님이 110명이나 돼요.','평소에 비해 시험 기간 밤에는 손님이 80명 더 많아요.','평소에 비해 시험 기간 밤에는 손님이 30명에서 110명으로 많아졌어요.']};
 for(const wrong of ['평소에 비해 시험 기간에는 밤에 손님이 110명 더 많아요.','평소에 비해 시험 기간에는 밤에 손님이 80명으로 많아졌어요.','평소보다 시험 기간에는 밤 8시부터 10시까지 손님이 10명에서 110명으로 많아졌어요.','평소보다 시험 기간에는 밤 8시에 손님이 8명 더 많아요.','평소에 비해 시험 기간에는 밤 손님이 110명이에요.'])
  assert.equal(judgeLine(spec,{transcript:wrong}).checks.numbers,true,wrong);
 for(const right of ['평소에 비해 시험 기간에는 밤에 손님이 110명으로 늘어났어요.','평소에 비해 시험 기간에는 밤에 손님이 110명이나 와요.','평소에 비해 시험 기간에는 밤에 손님이 80명 늘어났어요.','평소보다 시험 기간 밤 8시부터 10시에 손님이 훨씬 많아요.'])
  assert.equal(judgeLine(spec,{transcript:right}).checks.numbers,false,right);
 const pct={id:'pct',line:'설문에 따르면 저녁에는 커피 음료가 54퍼센트로 1위였어요.',keys:[{word:'설문에 따르면'},{word:'54퍼센트',alts:['54%']}]};
 assert.equal(judgeLine(pct,{transcript:'설문에 따르면 저녁에는 커피 음료가 54%로 1위였어요.'}).checks.numbers,false);
});

// 아르곤 drama-judge-7d(11-03): 들린 칸의 덩이 뒤에 붙은 조사 · 겹조사 · 모음 뒤 서술격 끝 때문에 맞는 답이 덜 세지 않게.
test('numbers: particles after a heard key number and copula endings after a vowel do not undercount a right answer', () => {
 const spec={id:'num6',free:true,line:'평소에 비해 시험 기간에는 밤에 손님이 훨씬 많아요.',keys:[{word:'평소에 비해',alts:['평소보다']},{word:'밤',alts:['8시부터 10시','8시']},{word:'많아요'}]};
 for(const right of ['평소보다 시험 기간에는 밤 8시부터 10시까지 손님이 훨씬 많아요.','평소보다 시험 기간에는 밤 8시부터 10시에는 손님이 훨씬 많아요.'])
  assert.equal(judgeLine(spec,{transcript:right}).checks.numbers,false,right);
 const pct={id:'pct2',line:'설문에 따르면 저녁에는 커피 음료가 54퍼센트로 1위였어요.',keys:[{word:'설문에 따르면'},{word:'54퍼센트',alts:['절반 넘게']}]};
 assert.equal(judgeLine(pct,{transcript:'설문에 따르면 저녁에는 커피 음료가 54%라서 1위고 제일 많아요.'}).checks.numbers,false);
 assert.equal(judgeLine(pct,{transcript:'설문에 따르면 저녁에는 커피 음료가 54%로 1위였어요.'}).checks.numbers,false);
 assert.equal(judgeLine(pct,{transcript:'설문에 따르면 저녁에는 커피 음료가 45%로 1위였어요.'}).checks.numbers,true);
});

// 각 줄은 같은 상황에서 한 낱말만 바뀐다. 긴 문장 전체가 비슷하거나 핵심 말이
// 그대로 남은 경우에도 반대되는 대답에 노트가 나오는지 양방향으로 확인한다.
const opposites = [
  ['늘다/줄다', [
    ['이번 주에 신청자가 @.', '늘어요', '줄어요'],
    ['새 학기에는 회원 수가 @.', '늘었습니다', '줄었습니다'],
    ['담당자가 @ 인원을 확인했어요.', '늘어난', '줄어든'],
    ['손님 수가 @ 대기 시간도 달라졌어요.', '늘면서', '줄면서'],
  ]],
  ['많다/적다', [
    ['오늘은 지난주보다 신청자가 @.', '많아요', '적어요'],
    ['올해는 행사에 온 손님이 @.', '많았습니다', '적었습니다'],
    ['손님이 @ 시간에 맞춰 준비하겠습니다.', '많은', '적은'],
    ['인원이 @ 반을 나누겠습니다.', '많으므로', '적으므로'],
  ]],
  ['아침/저녁', [
    ['다음 주 모임은 @에 시작해요.', '아침', '저녁'],
    ['이번 주 @에는 신입 회원이 모입니다.', '아침', '저녁'],
    ['내일 @부터 접수를 받겠습니다.', '아침', '저녁'],
    ['그날 @까지 답장을 보내 주세요.', '아침', '저녁'],
  ]],
  ['오르다/내리다', [
    ['이번 달부터 커피값이 @.', '올라요', '내려요'],
    ['지난달에 재료 가격이 @.', '올랐습니다', '내렸습니다'],
    ['담당자가 @ 가격을 확인했어요.', '오른', '내린'],
    ['물가가 @ 예산도 바뀌었습니다.', '오르면서', '내리면서'],
  ]],
  ['크다/작다', [
    ['올해는 입구에 붙인 안내판이 @.', '커요', '작아요'],
    ['지난해 쓰던 행사장의 규모가 @.', '컸습니다', '작았습니다'],
    ['동아리에서 @ 상자를 주문했어요.', '큰', '작은'],
    ['강의실이 @ 배치를 바꾸겠습니다.', '크므로', '작으므로'],
  ]],
  ['높다/낮다', [
    ['올해는 시식 행사 참여율이 @.', '높아요', '낮아요'],
    ['지난주에는 음료 선호도가 @.', '높았습니다', '낮았습니다'],
    ['담당자가 수요가 @ 곳을 골랐어요.', '높은', '낮은'],
    ['단가가 @ 다시 검토하겠습니다.', '높으므로', '낮으므로'],
  ]],
  ['빠르다/느리다', [
    ['이번 기계는 처리 속도가 @.', '빨라요', '느려요'],
    ['지난 행사에서는 접수가 @.', '빨랐습니다', '느렸습니다'],
    ['손님은 처리가 @ 창구를 골랐어요.', '빠른', '느린'],
    ['진행이 @ 일정을 조정하겠습니다.', '빠르므로', '느리므로'],
  ]],
  ['들어가다/나오다', [
    ['회의가 시작되면 담당자가 @.', '들어가요', '나와요'],
    ['담당자가 조금 전에 @.', '들어갔습니다', '나왔습니다'],
    ['지금 @ 사람의 명단을 확인하세요.', '들어가는', '나오는'],
    ['모두 함께 @ 서로 인사했어요.', '들어가면서', '나오면서'],
  ]],
  ['켜다/끄다', [
    ['선생님이 회의실 불을 @.', '켜요', '꺼요'],
    ['오늘은 일찍 안내판 조명을 @.', '켰습니다', '껐습니다'],
    ['입구에서 불을 @ 사람을 봤어요.', '켜는', '끄는'],
    ['화면을 @ 담당자에게 알렸어요.', '켜면서', '끄면서'],
  ]],
  ['열다/닫다', [
    ['직원이 식당 문을 @.', '열어요', '닫아요'],
    ['담당자가 방금 창문을 @.', '열었습니다', '닫았습니다'],
    ['입구에서 문을 @ 사람을 봤어요.', '여는', '닫는'],
    ['출입문을 @ 학생들에게 인사했어요.', '열면서', '닫으면서'],
  ]],
];

for (const [pair, cases] of opposites) {
  for (const [index, [template, left, right]] of cases.entries()) {
    for (const [target, opposite] of [[left, right], [right, left]]) {
      test('반의어 ' + pair + ' | ' + template.replace('@', target) + ' ↔ ' + opposite, () => {
        const sentence = word => '오늘 확인한 내용을 말씀드리겠습니다. ' + template.replace('@', word);
        // 절반은 바뀌는 말 자체가 핵심 말이고, 나머지는 앞 문장만 핵심 말이다.
        const keys = [{word: index % 2 === 0 ? target : '확인한 내용'}];
        const spec = {id: 'antonym', line: sentence(target), keys, free: true};
        for (const whole of [true, false]) {
          const judge = word => judgeLine(spec, {transcript: sentence(word)}, {whole});
          assert.equal(judge(target).sure, true);
          const result = judge(opposite);
          assert.equal(result.sure, false);
          assert.equal(result.verdict, 'note');
        }
      });
    }
  }
}

// 같은 첫 음절을 가진 명사나 다른 용언은 방향을 바꾸지 않는다.
// 부연 설명을 붙인 답은 모범 대사를 그대로 읽은 경우의 예외에도 의존하지 않는다.
const harmlessWords = [
  ['가방이 커요.', '작품을 담을', '가방이'],
  ['창문을 닫았어요.', '열쇠를 챙기고', '창문을'],
  ['화면을 껐어요.', '켜켜이 쌓인 종이를 치우고', '화면을'],
  ['담당자가 나왔어요.', '안내를 마치고', '담당자가'],
  ['이곳은 처리가 느려요.', '빠짐없이 확인하니', '처리가'],
  ['손님이 줄었어요.', '늘 그렇듯', '손님이'],
  ['가 본 적이 있어요.', '저도 그 카페에 많이', '가 본'],
  ['그 카페에 와 본 적은 있어요.', '많이 들렀다는 친구와 함께', '그 카페에'],
  ['회원 수가 늘었어요.', '표가 보여 주는 것처럼', '회원 수가'],
  ['카페 손님이 늘어서 기뻐요.', '도움을 주는 친구들 덕분에', '카페 손님'],
  ['관심이 늘었어요.', '선생님이 주는 대로 자료를 읽었더니', '관심이'],
  ['손님이 늘었어요.', '친구가 도와준다기에 함께 문을 열었더니', '손님이'],
  ['손님이 늘었어요.', '카운터 앞에 서는 줄을 정리했더니', '손님이'],
  ['창문을 닫았어요.', '열을 재고', '창문을'],
  ['창문을 닫았어요.', '마당에 날린 연을 보고', '창문을'],
  ['창문을 닫았어요.', '연 씨와 함께', '창문을'],
  ['조명을 켰어요.', '끈을 조이고', '조명을'],
  ['자료를 읽어 주세요.', '높이뛰기 대회의', '자료를'],
  ['참가자가 적어요.', '마감 전이라 그런지', '참가자가'],
  ['학생들이 조용히 들어가요.', '나무 그늘을 지나', '조용히'],
  ['커피값이 올랐어요.', '지난번과 달리', '커피값이'],
];
for (const [line, addition, word] of harmlessWords) {
  test('비반의어 보존 | ' + addition + ' ' + line, () => {
    const spec = {id: 'lexical-boundary', line, keys: [{word}]};
    assert.equal(judgeLine(spec, {transcript: addition + ' ' + line}, {whole: false}).sure, true);
  });
}

test('수량이 주어인 주는·준다·줍니다는 감소로 읽는다', () => {
  for (const [increase, decrease] of [
    ['참가자 수가 느는 추세예요.', '참가자 수가 주는 추세예요.'],
    ['점검 결과 예약 인원이 점점 늘어난다.', '점검 결과 예약 인원이 점점 준다.'],
    ['대기 시간이 크게 늡니다.', '대기 시간이 크게 줍니다.'],
    ['손님이 점점 늡니다.', '손님이 점점 줍니다.'],
    ['방문객이 꾸준히 늡니다.', '방문객이 꾸준히 줍니다.'],
    ['신청자는 차츰 늡니다.', '신청자는 차츰 줍니다.'],
  ]) {
    for (const [line, transcript] of [[increase, decrease], [decrease, increase]]) {
      const result = judgeLine({line, keys: []}, {transcript});
      assert.equal(result.verdict, 'note', transcript);
      assert.equal(result.sure, false, transcript);
    }
  }
});

test('다른 주어의 서술이나 관형절을 덧붙여도 본래 술어가 남으면 맞는다', () => {
  for (const [line, right, wrong] of [
    ['커피 나왔습니다.', '우유가 들어간 커피 나왔습니다.', '커피 들어갔습니다.'],
    ['손님이 늘었어요.', '가격은 줄었지만 손님이 늘었어요.', '손님이 줄었지만 재료량이 늘었어요.'],
    ['문을 닫아요.', '연어 굽는 연기 때문에 문을 닫아요.', '문을 열어요.'],
    ['바깥 기온이 높아요.', '낮 동안에는 바깥 기온이 높아요.', '낮 동안에는 바깥 기온이 낮아요.'],
    ['신청자가 늘었습니다.', '손님이 경품을 줍니다. 신청자가 늘었습니다.', '신청자가 줄었습니다.'],
  ]) {
    const spec = {line, keys: []};
    for (const whole of [false, true]) {
      assert.equal(judgeLine(spec, {transcript:right}, {whole}).sure, true, right);
      assert.equal(judgeLine(spec, {transcript:wrong}, {whole}).sure, false, wrong);
    }
  }
});

test('수량의 현재 비교와 이전 집단을 수식하는 허용 변형은 같은 방향으로 판정한다', () => {
  const spec={id:'이번주',line:'이번 주 참석자는 지난주보다 많은 30명이에요.',keys:[],
    orderedPairs:[['이번 주 참석자','30명']],variants:['이번 주 참석자는 더 적었던 지난주와 달리 30명이에요.']};
  assert.deepEqual(checkSpec(spec), []);
  for(const right of [spec.line,spec.variants[0],'이번 주 참석자는 훨씬 더 적었던 지난주와 달리 30명이에요.'])
    assert.equal(judgeLine(spec,{transcript:right}).sure,true,right);
  for(const wrong of ['이번 주 참석자는 지난주보다 적은 30명이에요.', '이번 주 참석자는 더 많았던 지난주와 달리 30명이에요.'])
    assert.equal(judgeLine(spec,{transcript:wrong}).sure,false,wrong);
});

test('팁을 주는 주어와 손님 수의 증감, 관형절의 주어와 본문 술어를 구별한다', () => {
  const tips={line:'손님이 늘었고 팁은 손님이 자주 줍니다.',keys:[{word:'손님이 늘었고'},{word:'팁은'}]};
  assert.equal(judgeLine(tips,{transcript:'손님이 늘었고 팁은 손님이 계속 줍니다.'}).sure,true);
  assert.equal(judgeLine({line:'손님이 점점 늡니다.',keys:[]},{transcript:'손님이 점점 줍니다.'}).sure,false);
  const coffee={line:'우유가 들어간 커피입니다.',keys:[{word:'우유가 들어간'}]};
  for(const text of ['우유가 들어간 커피가 나왔습니다.','우유가 들어간 커피 나왔습니다.'])
    assert.equal(judgeLine(coffee,{transcript:text},{whole:false}).sure,true,text);
  assert.equal(judgeLine(coffee,{transcript:'우유가 빠진 커피가 나왔습니다.'}).sure,false);
});

test('수입과 지출의 방향은 같은 주어의 주장과 대조한다', () => {
  const model='지출이 많아요. 수입도 많아요.';
  for(const wrong of ['지출이 많아요. 수입은 적은 편이에요.','지출이 적은 편이에요. 수입은 많아요.'])
    assert.equal(judgeLine({line:model,keys:[]},{transcript:wrong}).sure,false,wrong);
  const contrasted='지출이 많아요. 수입은 적어요.';
  assert.equal(judgeLine({line:contrasted,keys:[]},{transcript:'지출이 적어요. 수입은 많아요.'}).sure,false);
  assert.equal(judgeLine({line:contrasted,keys:[]},{transcript:'지출이 많아요. 수입은 적은 편이에요.'}).sure,true);
});

test('서로 다른 시간대의 두 사실은 공유 주어를 되풀이하거나 절 순서를 바꿔도 유지된다', () => {
  const spec={line:'아침에는 손님이 많고 저녁에는 적어요.',keys:[{word:'손님'}]};
  for(const right of ['아침에는 손님이 많고 저녁에는 손님이 적어요.','저녁에는 손님이 적고 아침에는 많아요.']){
    assert.equal(judgeLine(spec,{transcript:right},{whole:false}).sure,true,right);
  }
  const swapped='저녁에는 손님이 많고 아침에는 적어요.';
  assert.equal(judgeLine(spec,{transcript:swapped}).sure,false,swapped);
  const weekend={line:'평일에는 사람이 적지만 주말에는 많아요.',keys:[{word:'사람'}]};
  assert.equal(judgeLine(weekend,{transcript:'평일에는 사람이 적지만 주말에는 사람이 많아요.'}).sure,true);
});

test('아침과 저녁의 화제 조사를 바꿔도 다른 시간대의 술어로 채우지 않는다', () => {
  const days=[
    ['아침에는 손님이 많고 저녁에는 적어요.', '아침은 손님이 많고 저녁은 손님이 적어요.',
      '아침은 손님이 적고 저녁에는 적어요.', '아침에는 손님이 많고 저녁은 많아요.'],
    ['아침은 손님이 적고 저녁은 많아요.', '저녁에는 손님이 많고 아침에는 적어요.',
      '아침에는 손님이 많고 저녁은 많아요.', '아침은 손님이 적고 저녁에는 적어요.'],
  ];
  for(const [line,right,...wrong] of days){
    const spec={line,keys:[{word:'손님'}]};
    for(const whole of [false,true]){
      assert.equal(judgeLine(spec,{transcript:right},{whole}).sure,true,right);
      for(const transcript of wrong){
        const result=judgeLine(spec,{transcript},{whole});
        assert.equal(result.verdict,'note',transcript);
        assert.equal(result.sure,false,transcript);
      }
    }
  }
});

test('수입이 적은 편이라는 서술은 뒤 절이나 끝맺음이 바뀌어도 정도의 반전이다', () => {
  const spec={line:'지출이 많아요. 수입도 많아요.',keys:[{word:'지출'}]};
  for(const ending of ['적은 편이고 저축은 없어요.','적은 편이라서 따로 모아요.',
    '적은 편이지만 충분해요.','적은 편이네요.','적은 편이야.','적은 편 같아요.']){
    const result=judgeLine(spec,{transcript:'지출이 많아요. 수입은 '+ending});
    assert.equal(result.verdict,'note',ending);
    assert.equal(result.sure,false,ending);
  }
});

test('같은 아침 비교에 허용된 저녁 비교를 덧붙일 수 있고, 둘을 대체할 수는 없다', () => {
  const spec={id:'추가 비교',line:'방문객은 아침보다 많은 20명이에요.',keys:[],orderedPairs:[['방문객','20명']],
    variants:['방문객은 아침보다 많은 20명이에요. 저녁보다 많아요.']};
  assert.deepEqual(checkSpec(spec),[]);
  assert.equal(judgeLine(spec,{transcript:spec.variants[0]}).sure,true);
  assert.equal(judgeLine(spec,{transcript:'방문객은 저녁보다 많은 20명이에요.'}).sure,false);
});

test('방문객과 문의 건수의 비교 기준은 각 주어에 붙는다', () => {
  const spec={id:'두 기준',line:'방문객은 아침보다 많아요. 문의 건수는 적어요.',keys:[],
    variants:['방문객은 아침보다 많아요. 문의 건수는 저녁보다 적어요.']};
  assert.deepEqual(checkSpec(spec),[]);
  assert.equal(judgeLine(spec,{transcript:spec.variants[0]}).sure,true);
  assert.equal(judgeLine(spec,{transcript:'문의 건수는 저녁보다 적어요. 방문객은 아침보다 많아요.'}).sure,true);
  assert.equal(judgeLine(spec,{transcript:'방문객은 저녁보다 많아요. 문의 건수는 아침보다 적어요.'}).sure,false);
});

test('아침에 비하면과 아침보다는 같은 기준이므로 허용된 두 번째 비교를 유지한다', () => {
  const spec={id:'아침에 비하면',line:'방문객은 아침보다 많은 20명이에요.',keys:[],
    orderedPairs:[['방문객','20명']],variants:['방문객은 아침에 비하면 많은 20명이에요. 저녁보다 많아요.']};
  assert.deepEqual(checkSpec(spec),[]);
  assert.equal(judgeLine(spec,{transcript:spec.variants[0]}).sure,true);
  assert.equal(judgeLine(spec,{transcript:'방문객은 저녁에 비하면 많은 20명이에요.'}).sure,false);
});

test('같은 주어 앞에서도 이번 주는 시간 화제이고 팁은 건네는 대상이다', () => {
  const visits={line:'이번 주는 방문객이 계속 늘어요. 안내는 게시판에서 확인해 주세요.',keys:[{word:'방문객'}]};
  assert.equal(judgeLine(visits,{transcript:'이번 주는 방문객이 계속 줍니다. 안내는 게시판에서 확인해 주세요.'}).sure,false);
  const tips={line:'손님이 늘었고 팁은 단골 손님이 자주 줍니다.',keys:[{word:'손님이 늘었고'},{word:'팁은'}]};
  assert.equal(judgeLine(tips,{transcript:'손님이 늘었고 팁은 단골 손님이 계속 줍니다.'}).sure,true);
});

test('반대 관점의 허용 변형도 모범과 공통인 정도 표현이 핵심 말이면 그 정도를 지킨다', () => {
  const spec={line:'오늘은 어제보다 사람이 훨씬 많아요.',variants:['어제는 오늘보다 사람이 훨씬 적어요.'],keys:[{word:'훨씬'}]};
  assert.equal(judgeLine(spec,{transcript:spec.variants[0]}).sure,true);
  for(const text of ['어제는 오늘보다 사람이 조금 적어요.','어제는 오늘보다 사람이 적어요.'])
    assert.equal(judgeLine(spec,{transcript:text}).sure,false,text);
});

test('가게가 열린다는 말과 닫힌다는 말은 인용 어미까지 같아도 양방향으로 구별한다', () => {
  for(const suffix of ['다','다고 해요','다는 얘기예요']){
    const open='가게가 9시에 열린'+suffix+'.',closed='가게가 9시에 닫힌'+suffix+'.';
    for(const [line,wrong] of [[open,closed],[closed,open]])
      assert.equal(judgeLine({line,keys:[{word:'9시'}]},{transcript:wrong}).sure,false,wrong);
  }
});

test('비교 대상을 뒤집은 허용 변형은 같은 관계를 전할 때만 정도 부사를 허용한다', () => {
  const spec={line:'아침보다 저녁에 손님이 많아요.', keys:[{word:'손님이'},{word:'많아요'}],
    variants:['저녁보다 아침에 손님이 적어요.']};
  for(const right of ['저녁보다 아침에 손님이 적어요.','저녁보다 아침에 손님이 좀 적어요.',
    '저녁보다 아침에 손님이 훨씬 더 적어요.'])
    assert.equal(judgeLine(spec,{transcript:right}).sure,true,right);
  for(const wrong of ['아침보다 저녁에 손님이 좀 적어요.','저녁보다 아침에 손님이 좀 많아요.',
    '저녁보다 아침에 손님이 적지 않아요.'])
    assert.equal(judgeLine(spec,{transcript:wrong}).sure,false,wrong);
  const measured={line:'방문객은 아침보다 많은 20명이에요.', keys:[{word:'방문객'}],orderedPairs:[['방문객','20명']]};
  assert.equal(judgeLine(measured,{transcript:'방문객은 저녁보다 많은 20명이에요.'}).sure,false);
});

test('부정된 반대 방향이 변형이나 핵심어에 있어도 단순 반대 답을 허용하지 않는다', () => {
  const line = '지난주보다 손님이 많이 늘었어요.';
  const correct = '손님이 줄지 않고 지난주보다 많이 늘었어요.';
  const wrong = '지난주보다 손님이 많이 줄었어요.';
  const spec = {line, keys: [{word: '손님이', alts: ['손님이 줄지 않고']}], variants: [correct]};
  assert.equal(judgeLine(spec, {transcript: correct}).sure, true);
  for (const whole of [true, false]) {
    assert.equal(judgeLine(spec, {transcript: wrong}, {whole}).verdict, 'note');
    const denied = judgeLine(spec, {transcript:'지난주보다 손님이 많이 늘지 않았어요.'}, {whole});
    assert.equal(denied.sure, false);
    assert.equal(denied.note, null);
  }
  // 틀린 말을 허용 변형이나 핵심어의 다른 꼴에 넣어도 명시한 모범의 방향이 우선한다.
  for (const extra of [{variants: [wrong]}, {keys: [{word:'늘었어요', alts:['줄었어요']}]}]) {
    assert.equal(judgeLine({...spec,...extra}, {transcript: wrong}).sure, false);
  }
  const stayed = {line:'회원 수가 줄지 않았어요.', keys:[{word:'회원 수'}], variants:['회원 수가 같아요.']};
  assert.equal(judgeLine(stayed, {transcript:'회원 수가 줄었어요.'}).sure, false);
  assert.equal(judgeLine(stayed, {transcript:'회원 수가 같아요.'}).sure, true);
  const indirect = {line:'지난주보다 손님이 더 왔어요.', keys:[{word:'손님이'}],
    variants:['손님이 줄지는 전혀 않았고 많이 늘었어요.']};
  assert.equal(judgeLine(indirect, {transcript:indirect.variants[0]}).sure, true);
  assert.equal(judgeLine(indirect, {transcript:'손님이 줄었어요.'}).sure, false);
});

// 숫자 철자가 문장의 어느 쪽에 있더라도 같은 답이어야 한다. 오답에는 같은 단위를
// 유지해 단위의 자모가 비슷하다는 이유로 다른 수가 합격하는 회귀도 함께 잡는다.
const quantities = [
  ['30명', '삼십 명', '삼십일 명'],
  ['110명', '백십 명', '백일 명'],
  ['100명', '백 명', '천 명'],
  ['101명', '백일 명', '백이 명'],
  ['250명', '이백오십 명', '이백십오 명'],
  ['1000명', '천 명', '백 명'],
  ['1200명', '천이백 명', '천삼백 명'],
  ['10000원', '만 원', '십만 원'],
  ['15000원', '만오천 원', '만육천 원'],
  ['50%', '오십 퍼센트', '십오 퍼센트'],
  ['50%', '절반', '사십 퍼센트'],
  ['50%', '절반(50%)', '삼십 퍼센트'],
  ['14퍼센트', '십사 프로', '사십일 프로'],
  ['10명', '열 명', '아홉 명'],
  ['20명', '스무 명', '열 명'],
  ['21명', '스물한 명', '스물두 명'],
  ['30명', '서른 명', '스무 명'],
  ['40명', '마흔 명', '쉰 명'],
  ['50명', '쉰 명', '예순 명'],
  ['60명', '예순 명', '일흔 명'],
  ['70명', '일흔 명', '여든 명'],
  ['80명', '여든 명', '아흔 명'],
  ['90명', '아흔 명', '서른 명'],
  ['2배', '두 배', '세 배'],
  ['3개', '세 개', '네 개'],
  ['4장', '네 장', '세 장'],
  ['5권', '다섯 권', '여섯 권'],
  ['6잔', '여섯 잔', '일곱 잔'],
  ['7팀', '일곱 팀', '여덟 팀'],
  ['8시간', '여덟 시간', '아홉 시간'],
  ['9명', '아홉 명', '여덟 명'],
];
for (const [digits, korean, other] of quantities) {
  for (const [written, spoken] of [[digits, korean], [korean, digits]]) {
    test('수사 대조 | ' + written + ' → ' + spoken, () => {
      const sentence = amount => '표에 적힌 수치는 ' + amount + ' 정도입니다.';
      const spec = {id: 'quantity', line: sentence(written), keys: [{word: written}]};
      const result = judgeLine(spec, {transcript: sentence(spoken)}, {whole: false});
      assert.equal(result.checks.numbers, false);
      assert.equal(result.sure, true);
      const wrong = say(spec, sentence(other));
      assert.equal(wrong.checks.numbers, true);
      assert.equal(wrong.sure, false);
    });
  }
}

for (const phrase of ['한번', '하루', '혼자', '한동안', '두루', '열심히', '백화점에서',
  '사과를 들고', '이름을 적고', '일단', '일상에서', '한번쯤', '두 배추밭을 지나', '열 명단을 살피고']) {
  test('수사가 아닌 표현 | ' + phrase, () => {
    const spec = {id: 'idiom', line: '신청서를 확인해 주세요.', keys: [{word: '신청서'}]};
    const result = judgeLine(spec, {transcript: phrase + ' ' + spec.line}, {whole: false});
    assert.equal(result.checks.numbers, false);
    assert.equal(result.sure, true);
  });
}

const menuPairs = {
  id: 'menu-pairs',
  line: '아침에는 커피를 준비하고 저녁에는 샌드위치를 준비해요.',
  keys: [{word: '커피'}, {word: '샌드위치'}],
  orderedPairs: [['아침', '커피'], ['저녁', '샌드위치']],
};
const pairedAnswers = [
  ['모범', menuPairs.line, true],
  ['쉼표로 나눈 절', '아침에는 커피를, 저녁에는 샌드위치를 준비해요.', true],
  ['문장 둘', '아침에 커피를 준비해요. 저녁에는 샌드위치를 준비해요.', true],
  ['다른 조사', '아침엔 커피를 준비하고 저녁엔 샌드위치를 준비합니다.', true],
  ['문장 부호 없는 받아쓰기', '아침에 커피 저녁에 샌드위치를 준비해요', true],
  ['값끼리 교환', '아침에는 샌드위치를 준비하고 저녁에는 커피를 준비해요.', false],
  ['기준끼리 교환', '저녁에는 커피를 준비하고 아침에는 샌드위치를 준비해요.', false],
  ['절 통째로 역순', '저녁에는 샌드위치를 준비하고 아침에는 커피를 준비해요.', false],
  ['값 하나만 반복', '아침에는 커피를 준비하고 저녁에도 커피를 준비해요.', false],
  ['기준 하나만 반복', '아침에는 커피를 준비하고 아침에는 샌드위치를 준비해요.', false],
  ['기준만 앞에 몰아 말함', '아침과 저녁에 커피와 샌드위치를 준비해요.', false],
  ['서로 다른 문장에서 값 교환', '아침에는 샌드위치를 준비합니다. 저녁에는 커피를 준비해요.', false],
  ['마지막 짝 생략', '아침에는 커피를 준비해요.', false],
];
for (const [label, transcript, right] of pairedAnswers) {
  test('절의 순서와 짝 | ' + label, () => {
    for (const whole of [true, false]) {
      const result = judgeLine(menuPairs, {transcript}, {whole});
      assert.equal(result.sure, right);
      if (right) assert.equal(result.verdict, 'pass');
      if (['값끼리 교환', '기준끼리 교환', '절 통째로 역순'].includes(label)) {
        assert.equal(result.verdict, 'note');
      }
    }
  });
}
for (const [label, orderedPairs] of [
  ['문자열', '아침 커피'], ['각 짝이 문자열', ['아침', '커피']], ['빈 기준', [['', '커피']]],
  ['빈 값', [['저녁', '   ']]], ['없는 값', [['아침']]], ['세 항목', [['아침', '커피', '차']]],
  ['숫자형 값', [['아침', 20]]], ['모범에 없는 기준', [['점심', '커피']]],
  ['모범과 어긋난 짝', [['아침', '샌드위치'], ['저녁', '커피']]],
]) {
  test('순서 제약 명세 오류 | ' + label, () => {
    assert.ok(checkSpec({...menuPairs, orderedPairs}).length > 0);
  });
}
test('순서 제약 명세 점검은 허용 변형 자체가 틀린 짝을 가리켜도 거부한다', () => {
  const variants = ['아침에는 샌드위치를 준비하고 저녁에는 커피를 준비해요.'];
  assert.ok(checkSpec({...menuPairs, variants}).length > 0);
});
test('순서 제약이 있는 올바른 명세와 허용 변형은 점검을 통과한다', () => {
  const variants = ['아침에는 커피를, 저녁에는 샌드위치를 준비합니다.'];
  assert.deepEqual(checkSpec({...menuPairs, variants}), []);
});
test('제약 없는 기존 명세는 두 절을 온전히 바꾸어 말해도 확실히 통과한다', () => {
  const {orderedPairs, ...ordinary} = menuPairs;
  assert.equal(say(ordinary, '저녁에는 샌드위치를 준비하고 아침에는 커피를 준비해요.').sure, true);
});
test('세 쌍을 지정하면 가운데에 잘못 넣은 값도 차단한다', () => {
  const spec = {
    id: 'three-menu-pairs', line: '월요일에는 커피, 화요일에는 우유, 수요일에는 주스를 준비해요.',
    keys: [], orderedPairs: [['월요일', '커피'], ['화요일', '우유'], ['수요일', '주스']],
  };
  assert.equal(say(spec, spec.line).sure, true);
  assert.equal(say(spec, '월요일에는 커피, 화요일에는 주스, 수요일에는 우유를 준비해요.').sure, false);
});
test('기준과 값 사이에 숫자가 있어도 다음 절의 값과 짝짓지 않는다', () => {
  const spec = {id: 'number-pairs', line: '오전에는 30명, 오후에는 110명이 신청했어요.',
    keys: [], orderedPairs: [['오전', '30명'], ['오후', '110명']]};
  assert.equal(say(spec, '오전에는 삼십 명, 오후에는 백십 명이 신청했어요.').sure, true);
  assert.equal(say(spec, '오전에는 백십 명, 오후에는 삼십 명이 신청했어요.').sure, false);
});
test('숫자 제약은 자릿수 일부가 우연히 같아도 다른 인원을 잡는다', () => {
  const spec = {id: 'number-boundary', line: '참가자는 10명이에요.', keys: [{word: '10명'}]};
  for (const transcript of ['참가자는 백십 명이에요.', '참가자는 110명이에요.']) {
    assert.equal(say(spec, transcript).sure, false, transcript);
  }
});
test('역할 조사가 붙은 한글 숫자도 원래의 도착점과 출발점을 보존한다', () => {
  const spec = {id: 'count-roles', line: '학생이 30명에서 110명으로 늘었어요.', keys: [{word: '늘었어요'}]};
  assert.equal(say(spec, '학생이 삼십 명에서 백십 명으로 늘었어요.').sure, true);
  assert.equal(say(spec, '학생이 백십 명에서 삼십 명으로 늘었어요.').sure, false);
});
test('숫자가 다른 변형을 허용해도 그 변형에 없는 한글 숫자는 차단한다', () => {
  const spec = {id: 'count-variants', line: '회원은 절반입니다.', keys: [],
    variants: ['회원은 전체 백 명 중 오십 명입니다.']};
  assert.equal(say(spec, '회원은 전체 100명 중 50명입니다.').sure, true);
  assert.equal(say(spec, '회원은 전체 백 명 중 육십 명입니다.').sure, false);
});
test('키에서 허용한 수량을 한글로 말해도 통과하고 비슷한 다른 수량은 차단한다', () => {
  const spec = {id: 'count-key', line: '학생의 절반이 왔어요.',
    keys: [{word: '절반', alts: ['30명']}]};
  assert.equal(say(spec, '학생 삼십 명이 왔어요.').sure, true);
  assert.equal(say(spec, '학생 삼십일 명이 왔어요.').sure, false);
});
test('숫자를 한글로 바꿔도 원래 있던 부정 및 끝맺음 검사는 유지한다', () => {
  const spec = {id: 'count-negation', line: '학생 30명이 신청했어요.', keys: [{word: '신청'}]};
  assert.equal(say(spec, '학생 삼십 명이 신청하지 않았어요.').sure, false);
  assert.equal(say(spec, '학생 삼십 명이 신청했어.').note?.kind, 'ending');
});

for(const transcript of [
 '아침에는 커피잔을, 저녁에는 샌드위치를 준비해요.',
 '아침에는 커피 대신 샌드위치를, 저녁에는 샌드위치 대신 커피를 준비해요.',
 '아침에는 커피 말고 샌드위치를, 저녁에는 샌드위치 말고 커피를 준비해요.',
 '아침에는 커피와 샌드위치를, 저녁에는 샌드위치와 커피를 준비해요.',
]){
 test('같은 절에서 실제로 선택한 값만 인정 | '+transcript,()=>{
  assert.equal(say(menuPairs,transcript).verdict,'note');
 });
}
test('순서쌍은 서두의 주제 열거를 건너뛰고 실제 값이 있는 절 순서로 읽는다',()=>{
 const spec={line:'아침엔 10명, 저녁엔 20명이 와요.',keys:[],orderedPairs:[['아침','10명'],['저녁','20명']]};
 assert.equal(say(spec,'아침과 저녁을 비교하면 아침엔 10명, 저녁엔 20명이 와요.').sure,true);
 assert.equal(say(spec,'아침과 저녁을 비교하면 저녁엔 20명, 아침엔 10명이 와요.').sure,false);
 assert.equal(say(spec,'아침에는 손님이 적고 낮에는 10명이 왔고 저녁에는 20명이 왔어요.').sure,false);
});
test('모범의 다음 문장에서 나타난 감소가 아침 절의 증가를 무효화하지 않는다',()=>{
 const spec={line:'아침에는 30명으로 늘었어요. 낮에는 줄었고 저녁에는 110명으로 줄었어요.',
  keys:[],orderedPairs:[['아침','30명'],['저녁','110명']]};
 assert.equal(say(spec,spec.line).sure,true);
 assert.equal(say(spec,spec.line.replace('늘었어요','줄었어요')).verdict,'note');
});
test('인용과 보조 용언이 기준과 값 사이에 있어도 한 절이다',()=>{
 const examples=[
  [[['여행','45퍼센트'],['운동','30퍼센트']],'여행이라고 답한 사람은 45퍼센트이고 운동이라고 답한 사람은 30퍼센트예요.'],
  [[['아침','10명'],['저녁','20명']],'아침에는 일하고 있는 직원이 10명, 저녁에는 20명이에요.'],
  [[['영화','40퍼센트']],'영화를 보고 싶은 사람은 40퍼센트예요.'],
 ];
 for(const [orderedPairs,line] of examples){
  const spec={id:'clause',line,orderedPairs,keys:[]};
  assert.deepEqual(checkSpec(spec),[],line);
  assert.equal(say(spec,line).sure,true,line);
 }
});
test('같은 절의 모집 인원과 그중 실제 참석 인원을 구별한다',()=>{
 const spec={line:'아침에는 10명, 저녁에는 20명이 왔어요.',keys:[],orderedPairs:[['아침','10명'],['저녁','20명']]};
 assert.equal(say(spec,'아침에는 예약한 20명 중 10명이 왔고 저녁에는 20명이 왔어요.').sure,true);
 assert.equal(say(spec,'아침에는 예약한 10명 중 20명이 왔고 저녁에는 20명이 왔어요.').sure,false);
 assert.equal(say(spec,'아침에는 손님이 적었고 낮에 10명이 왔고 저녁에는 20명이 왔어요.').sure,false);
});
test('순서쌍에 대상 열을 선택해야 표의 다른 열을 배제한다',()=>{
 const spec={id:'table-column',line:'에코백은 10개, 머그잔은 20개를 준비합니다.',keys:[],
  orderedPairs:[['에코백','10개'],['머그잔','20개']]};
 const scoped={...spec,pairColumn:{target:'둘째 주',others:['첫째 주']}};
 const previous='첫째 주에는 '+spec.line;
 assert.deepEqual(checkSpec(scoped),[]);
 assert.equal(say(spec,previous).sure,true);
 assert.equal(say(scoped,previous).verdict,'note');
 assert.equal(say(scoped,'첫째 주와 달리 둘째 주에는 '+spec.line).sure,true);
 for(const invalid of [{...scoped,orderedPairs:undefined},{...scoped,pairColumn:{target:'둘째 주'}},
  ...[[],[''],[null],'예약자'].map(subjects=>({...scoped,pairColumn:{...scoped.pairColumn,subjects}})),
  {...scoped,pairColumn:{target:'둘째 주',others:['둘째 주']}},
  {...scoped,pairColumn:{target:'둘째 주',others:[{name:'첫째 주',values:['5개']}]}}]){
  assert.ok(checkSpec(invalid).some(problem=>problem.includes('pairColumn')));
  assert.throws(()=>say(invalid,spec.line),/pairColumn/);
 }
});
test('비교 기준의 차이와 그 시점의 수치는 역할이 다르다',()=>{
 const spec={id:'delta',line:'지난주보다 10명 늘었고 지난달보다 20명 늘었어요.',keys:[],
  orderedPairs:[['지난주','10명'],['지난달','20명']]};
 assert.deepEqual(checkSpec(spec),[]);
 assert.equal(say(spec,spec.line).sure,true);
 assert.equal(say(spec,'지난주에는 10명 늘었고 지난달에는 20명 늘었어요.').sure,false);
});
test('예약 총원과 그중 참석한 인원은 질문한 쪽을 찾는다',()=>{
 const spec={id:'reservation',line:'예약자 20명 중 10명이 왔어요.',keys:[],orderedPairs:[['예약자','20명']]};
 assert.deepEqual(checkSpec(spec),[]);
 assert.equal(say(spec,spec.line).sure,true);
 assert.equal(say(spec,'예약자 10명 중 20명이 왔어요.').verdict,'note');
 assert.equal(say(spec,'예약자는 20명이 왔어요.').verdict,'note');
 assert.equal(say(spec,'예약자는 20명입니다.').sure,true);
 const survey={id:'survey',line:'전체 100명 중 여행은 45명이에요.',keys:[],orderedPairs:[['전체','100명'],['여행','45명']]};
 assert.deepEqual(checkSpec(survey),[]);
 assert.equal(say(survey,survey.line).sure,true);
});
for(const topic of ['점심은','점심 시간에는','오후는']){
 test('다음 시간대의 인원을 아침 인원으로 세지 않는다 | '+topic,()=>{
  const spec={line:'아침에는 10명, 저녁에는 20명이 왔어요.',keys:[],orderedPairs:[['아침','10명'],['저녁','20명']]};
  assert.equal(say(spec,'아침에는 손님이 적었고 '+topic+' 10명이 왔고 저녁에는 20명이 왔어요.').verdict,'note');
 });
}
test('명사 광고와 같은 절의 장소는 기준과 수량을 나누지 않는다',()=>{
 for(const [label,amount,line] of [
  ['올해','1000000원','올해 광고 예산에는 100만 원을 배정했어요.'],
  ['아침','10명','아침에는 문을 열었고 가게에 10명이 왔어요.'],
 ]){
  const spec={id:'same-clause',line,keys:[],orderedPairs:[[label,amount]]};
  assert.deepEqual(checkSpec(spec),[]);
  assert.equal(say(spec,line).sure,true);
 }
});
test('비교하는 기준이 같아도 변화량과 변화 후 총원은 서로 대체할 수 없다',()=>{
 const delta='지난주보다 손님이 10명 늘었어요.';
 const total='지난주보다 손님이 늘어서 10명이 됐어요.';
 for(const [line,opposite] of [[delta,total],[total,delta]]){
  const spec={id:'change',line,keys:[],orderedPairs:[['지난주','10명']]};
  assert.deepEqual(checkSpec(spec),[]);
  assert.equal(say(spec,line).sure,true);
  assert.equal(say(spec,opposite).verdict,'note');
 }
});
test('수량 두 개를 보고한 뒤 증가 폭이 같은 숫자라고 설명할 수 있다',()=>{
 const spec={id:'change-after-totals',line:'작년에는 30명이었고 올해는 60명이에요. 작년보다 30명 늘었어요.',
  keys:[],orderedPairs:[['작년','30명'],['올해','60명']]};
 assert.deepEqual(checkSpec(spec),[]);
 assert.equal(say(spec,spec.line).sure,true);
});
for(const predicate of ['10명이 늘었어요','10명 정도 늘었어요','10명이 증가했어요','10명 더 왔어요']){
 test('같은 변화량에 조사를 붙이거나 풀어 말한다 | '+predicate,()=>{
  const lead='지난주보다 손님이 ';
  const base=lead+'10명 늘었어요.', other=lead+predicate+'.', total=lead+'늘어서 10명이 됐어요.';
  for(const [line,correct] of [[base,other],[other,base]]){
   const spec={line,keys:[],orderedPairs:[['지난주','10명']]};
   assert.equal(say(spec,correct).sure,true);
   assert.equal(say(spec,total).verdict,'note');
  }
 });
}
test('연결어미 뒤 새 장소나 시각의 인원을 바로 앞 화제에 붙이지 않는다',()=>{
 const spec={line:'서울에는 10명, 부산에는 20명이 왔어요.',keys:[],orderedPairs:[['서울','10명'],['부산','20명']]};
 for(const topic of ['대전에는','오후 3시에는','봄에는','정오에','정오에는']){
  assert.equal(say(spec,'서울에는 손님이 적었고 '+topic+' 10명이 왔고 부산에는 20명이 왔어요.').verdict,'note');
 }
 const price={id:'price',line:'가격은 싸고 낮은 수준인 3000원이에요.',keys:[],orderedPairs:[['가격','3000원']]};
 assert.deepEqual(checkSpec(price),[]);
});
test('연령대를 꾸미는 낮은 뒤에 인원이 있어도 같은 시간대에 속한다',()=>{
 const spec={id:'age-group',line:'아침에는 연령별로 나누고 낮은 연령대가 총 40명 참여합니다. 저녁에는 20명 참여합니다.',
  keys:[],orderedPairs:[['아침','40명'],['저녁','20명']]};
 assert.deepEqual(checkSpec(spec),[]);
 assert.equal(say(spec,spec.line).sure,true);
 assert.equal(say(spec,spec.line.replace('낮은 연령대가','낮에는 연령대별로')).sure,false);
});
test('두 수량을 모두 맞힌 뒤 차이를 설명하면 대상과 비교 기준에 맞게 증감을 확인한다',()=>{
 const spec={line:'아침에는 10명이 왔고 저녁에는 20명이 왔어요.',keys:[],orderedPairs:[['아침','10명'],['저녁','20명']]};
 for(const [subject,base,correct,opposite] of [['저녁','아침','많았어요','적었어요'],['아침','저녁','적었어요','많았어요']]){
  for(const lead of [subject+'에는 '+base+'보다 ',base+'보다 '+subject+'에 ']){
   const answer=spec.line+' '+lead+'10명 '+correct+'.';
   assert.equal(say(spec,answer).sure,true,answer);
   assert.equal(say(spec,answer.replace(correct,opposite)).verdict,'note');
  }
 }
});
test('정해진 순서로 말한 수량을 반복해도 짝이 바뀌지 않는다',()=>{
 const spec={line:'아침에는 10명이 왔고 저녁에는 20명이 왔어요.',keys:[],
  orderedPairs:[['아침','10명'],['저녁','20명']]};
 assert.equal(say(spec,'아침에는 10명, '+spec.line).sure,true);
 assert.equal(say(spec,spec.line+' 저녁에는 20명이 왔어요.').sure,true);
 assert.equal(say(spec,spec.line+' 저녁에는 10명이 왔어요.').sure,false);
});
test('소수점과 천 단위 쉼표는 값이 나오는 절을 자르지 않는다',()=>{
 const spec={id:'decimal',line:'인원은 1,200명, 비율은 3.5퍼센트입니다.',
  keys:[],orderedPairs:[['인원','1200명'],['비율','3.5퍼센트']]};
 assert.deepEqual(checkSpec(spec),[]);
 assert.equal(say(spec,spec.line).sure,true);
 assert.equal(say(spec,spec.line.replace('3.5','3.4')).sure,false);
});
test('빈 제약은 자유 어순이고 잘못 작성한 제약은 학생의 오답으로 기록하지 않는다',()=>{
 const spec={...menuPairs,orderedPairs:[]};
 assert.deepEqual(checkSpec(spec),[]);
 assert.equal(say(spec,'저녁에는 샌드위치를, 아침에는 커피를 준비해요.').sure,true);
 for(const orderedPairs of [null,[['아침']],[[null,'커피']]]){
  const broken={...spec,orderedPairs};
  assert.ok(checkSpec(broken).length);
  assert.throws(()=>say(broken,broken.line),/orderedPairs/);
 }
});
test('간접 인용 한대요와 수량 한 대를 구분한다',()=>{
 const practice={line:'친구가 연습해요.',keys:[{word:'친구'}]};
 assert.equal(say(practice,'친구가 연습을 혼자 한대요.').sure,true);
 const vehicles={line:'차 한 대가 있어요.',keys:[{word:'한 대'}]};
 assert.equal(say(vehicles,'차 1대가 있어요.').sure,true);
 assert.equal(say(vehicles,'차 두 대가 있어요.').sure,false);
});
test('각 절의 증감 방향은 숫자와 기준을 그대로 두어도 뒤바뀔 수 있다',()=>{
 const spec={line:'아침에는 30명으로 늘었고 저녁에는 20명으로 줄었어요.',keys:[],
  orderedPairs:[['아침','30명'],['저녁','20명']]};
 assert.equal(say(spec,spec.line).sure,true);
 assert.equal(say(spec,'아침에는 30명으로 줄었고 저녁에는 20명으로 늘었어요.').verdict,'note');
});
test('부정하고 고친 수량을 원래 기준의 값으로 세지 않는다',()=>{
 const spec={line:'첫날에는 10명, 이튿날에는 20명이 와요.',keys:[],
  orderedPairs:[['첫날','10명'],['이튿날','20명']]};
 assert.equal(say(spec,'첫날에는 10명이 아니라 20명, 이튿날에는 20명이 아니라 10명이 와요.').verdict,'note');
});
test('목적어가 있는 기록 동사 적고를 적은 수량으로 보지 않는다',()=>{
 assert.equal(say({line:'손님이 많아요.',keys:[{word:'많아요'}]},'직원이 이름을 적고 손님이 많아요.').sure,true);
});
test('비교 기준의 저녁과 보고 대상인 아침을 가른다',()=>{
 const spec={line:'아침에는 샌드위치를 찾아요.',keys:[{word:'샌드위치'}],orderedPairs:[['아침','샌드위치']]};
 assert.equal(say(spec,'저녁보다 아침에는 샌드위치를 찾아요.').sure,true);
 assert.equal(say(spec,'아침보다 저녁에 샌드위치를 찾아요.').verdict,'note');
});
test('같은 자리 숫자도 단위 명사가 달라지면 거른다',()=>{
 const spec={line:'시식용으로 열 개를 준비했어요.',keys:[{word:'열 개'}]};
 assert.equal(say(spec,'시식용으로 10개월을 준비했어요.').sure,false);
});
test('천 단위 구분 쉼표는 대응하는 한국어 수사와 같은 값이다',()=>{
 const spec={line:'이번 행사에는 1,100명이 왔어요.',keys:[{word:'1,100명'}]};
 assert.equal(say(spec,'이번 행사에는 천백 명이 왔어요.').sure,true);
 assert.equal(say(spec,'이번 행사에는 백십 명이 왔어요.').sure,false);
});
for(const [written,spoken] of [['30만 원','삼십만 원'],['103000원','십만 삼천 원'],['110명','백 십 명']]){
 test('자리 단위가 붙은 수사 | '+written+' = '+spoken,()=>{
  const spec={line:'표에 적힌 값은 '+written+' 정도입니다.',keys:[{word:written}]};
  assert.equal(say(spec,'표에 적힌 값은 '+spoken+' 정도입니다.').sure,true);
 });
}
for(const [left,right] of [['높아졌어요','낮아졌어요'],['커집니다','작아집니다'],['빨라진','느려진'],['열려요','닫혀요']]){
 test('상태 변화를 나타내는 활용 | '+left+' ↔ '+right,()=>{
  const sentence=word=>word.endsWith('진')?'처리가 '+word+' 기계를 골랐어요.':'상태를 비교해 보니 '+word+'.';
  for(const [expected,opposite] of [[left,right],[right,left]]){
   const spec={line:sentence(expected),keys:[]};
   assert.equal(say(spec,spec.line).sure,true);
   assert.equal(say(spec,sentence(opposite)).verdict,'note');
  }
 });
}

test('두 시간대의 모집 인원과 그 결정을 뒷받침하는 설명을 구별한다',async t=>{
 const card=JSON.parse(readFileSync(new URL('../experiences/topik-units/u15.json',import.meta.url),'utf8')).measure.B;
 const spec={id:card.id,line:card.말,...card.명세,free:card.formChecked===false};
 const purpose=' 신청자가 많은 시간에 시식 자리를 더 마련하고자 합니다.';
 const grade=body=>say(spec,body+purpose);
 const evening=' 저녁에는 20명을 모집합니다.';
 await t.test('저녁 인원의 미정을 직접 밝힌 이유·조건과 남의 말을 구분한다',()=>{
  const lead='아침에는 40명, 저녁에는 20명을 모집합니다. 앞서 언급한 저녁 인원은 아직 미정이고 ';
  for(const clause of ['신청서를 작성한다고 해서 인원이 바로 확정되는 것은 아닙니다.','신청서를 작성한다고 해도 인원은 달라질 수 있습니다.','신청자가 많다는 이유로 다음 주에 정합니다.','신청자가 많다는 것을 보고 정하겠습니다.','신청자가 많다는 점에서 다시 논의하겠습니다.']){
   assert.equal(grade(lead+clause).note?.word,'저녁 … 20명',clause);
  }
  for(const clause of ['신청서를 접수한다는 학생회 공지는 사실이 아닙니다.','신청서를 작성한다고 해서 인원이 바로 확정되는 것은 아니라는 공지를 들었습니다.']){
   const result=grade(lead+clause);
   assert.equal(result.note,null,clause);
   assert.equal(result.sure,false,clause);
  }
  assert.equal(grade(lead+'신청서를 작성한다고 해도 인원은 달라질 수 있어요.').note?.kind,'ending');
  for(const detail of ['제가 카메라는 미리 준비했습니다.','카메라는 제가 받았습니다.','다음 주에 정한다는 계획입니다.','신청자가 많다는 판단에 따라 다음 주에 정합니다.','신청자가 많다는 점 때문에 다음 주에 정합니다.','신청자가 많다며 다음 주에 정합니다.']){
   assert.equal(grade(lead+detail).note?.word,'저녁 … 20명',detail);
  }
  for(const message of ['신청서 접수는 가능하다는 공지를 받았습니다.','예상과 다르다는 공지를 받았습니다.','행사를 취소한다는 계획을 전달받았습니다.','오늘 신청서를 접수한다는 문자는 잘못 전송됐습니다.','신청서를 접수한다는 얘기를 들었습니다.','신청서를 접수한다는 연락을 받았습니다.']){
   const outcome=grade(lead+message);
   assert.equal(outcome.note,null,message);
   assert.equal(outcome.sure,false,message);
  }
  for(const reason of ['생각해서','판단해서','봐서','생각해','판단해','판단하여','보고','생각하기 때문에']){
   assert.equal(grade(lead+'신청자가 많다고 '+reason+' 다음 주에 정합니다.').note?.word,'저녁 … 20명');
  }
 });
 await t.test('인용된 명사의 종류와 판단을 내린 사람을 구별한다',()=>{
  const lead='아침에는 40명, 저녁에는 20명을 모집합니다. 앞서 언급한 저녁 인원은 아직 미정이고 ';
  const words=JSON.parse(readFileSync(new URL('../strata/topik-i.words.json',import.meta.url),'utf8')).words;
  const topics=words.filter(([,word,pos])=>pos==='명'&&/[다라]$/u.test(word)).map(([,word])=>word);
  for(const word of topics)assert.equal(grade(lead+word+'는 준비 안내를 받았습니다.').note?.word,'저녁 … 20명',word);
  for(const subject of ['신청서 접수가','신청서 접수는']){
   for(const message of ['공지를 확인했습니다.','안내를 봤습니다.','연락이 왔습니다.']){
    const r=grade(lead+subject+' 가능하다는 '+message);
    assert.equal(r.sure,false,message);
    assert.equal(r.note,null,message);
   }
  }
  for(const phrase of ['다음 주에 다시 논의한다는 계획을 세웠습니다.','신청자가 많다는 의견입니다.','신청자가 많다고 생각합니다.','신청자가 많다고 제가 판단하며 내일 정합니다.','신청자가 많다고 느낍니다.','신청자가 많다고 느껴서 정합니다.','신청자가 많다고 여겨서 정합니다.','신청자가 많다며 나중에 정하겠습니다.']){
   assert.equal(grade(lead+phrase).note?.word,'저녁 … 20명',phrase);
  }
  for(const reason of ['판단해','제가 판단하며','느껴서']){
   assert.equal(grade(lead+'신청자가 많다고 '+reason+' 신청서를 받을 예정입니다.').note?.word,'저녁 … 20명',reason);
  }
  assert.equal(grade(lead+'신청자가 많다고 해도 접수는 받습니다.').note?.word,'저녁 … 20명');
  for(const sentence of ['신청서 접수가 가능하다는 걸 알고 다음 주에 정합니다.','사이다는 준비했습니다.','신청자가 많다는 저의 판단에 따라 정합니다.']){
   assert.equal(grade(lead+sentence).note?.word,'저녁 … 20명',sentence);
  }
  for(const sentence of ['신청자가 많다고 교수님께서 판단합니다.','신청자가 많다고 판단하셨습니다.','신청서 접수가 가능하다는 걸 전해 들었습니다.']){
   const other=grade(lead+sentence);
   assert.equal(other.note,null,sentence);
   assert.equal(other.sure,false,sentence);
  }
  for(const fact of ['걸','것을']){
   for(const external of ['공지에서 읽었습니다.','홈페이지에서 봤습니다.','학생회 안내문에서 확인했습니다.']){
    const result=grade(lead+'온라인 접수는 가능하다는 '+fact+' '+external);
    assert.equal(result.note,null,external);
    assert.equal(result.sure,false,external);
   }
   for(const direct of ['현장에서 직접 확인했습니다.','알고 공지에서 다음 일정을 읽었습니다.','담당자에게 알렸습니다.']){
    assert.equal(grade(lead+'온라인 접수는 가능하다는 '+fact+' '+direct).note?.word,'저녁 … 20명',direct);
   }
  }
  for(const clause of ['신청자가 많다고 생각한 담당자에게 연락을 받았습니다.','신청자가 많다고 판단한 담당자의 연락을 받았습니다.']){
   const result=grade(lead+clause);
   assert.equal(result.note,null,clause);
   assert.equal(result.sure,false,clause);
  }
  for(const clause of ['신청자가 많다고 판단한 뒤 신청서를 받았습니다.','신청자가 많다는 결론을 내리고 다음 주에 정합니다.','신청자가 많다는 걸로 보고 다음 주에 정합니다.','사이다는 제가 준비했습니다.','사이다는 냉장고에 넣었습니다.','사이다는 두 병 준비했습니다.']){
   assert.equal(grade(lead+clause).note?.word,'저녁 … 20명',clause);
  }
  for(const clause of ['온라인 접수는 가능하다는 말에 안심했습니다.','온라인 접수는 가능하다는 걸 공지를 통해 확인했습니다.','온라인 접수는 가능하다는 걸 공지로 확인했습니다.']){
   const result=grade(lead+clause);
   assert.equal(result.sure,false,clause);
   assert.equal(result.note,null,clause);
  }
  for(const clause of ['사이다는 담당자가 준비했습니다.','사이다는 어제 많이 준비했습니다.','사이다는 빈 냉장고에 넣었습니다.','신청자가 많다는 전망을 바탕으로 다음 주에 정합니다.','신청자가 많다는 결론을 제가 직접 내리고 다음 주에 정합니다.','신청자가 많다고 제가 판단한 직후 담당자에게 연락을 받았습니다.','온라인 접수는 가능하다는 걸 공지에서 읽은 게 아니라 제가 직접 접수해 확인했습니다.','온라인 접수는 가능하다는 걸 공지에서 확인하지 않고 현장에서 직접 확인했습니다.']){
   assert.equal(grade(lead+clause).note?.word,'저녁 … 20명',clause);
  }
  for(const noun of ['평가를','전망을','결론을']){
   const result=grade(lead+'온라인 접수가 빠르다는 '+noun+' 홈페이지에서 읽었습니다.');
   assert.equal(result.note,null,noun);
   assert.equal(result.sure,false,noun);
  }
  assert.equal(grade(lead+'온라인 접수가 빠르다는 평가를 내리고 홈페이지에서 다음 일정을 읽었습니다.').note?.word,'저녁 … 20명');
  for(const clause of ['시식 자리가 모자라다는 게 공지 내용입니다.','온라인 접수는 가능하다는 걸 게시판을 통해 확인했습니다.','온라인 접수는 가능하다는 걸 담당자를 통해 확인했습니다.']){
   const result=grade(lead+clause);
   assert.equal(result.sure,false,clause);
   assert.equal(result.note,null,clause);
  }
  for(const clause of ['신청자가 많다는 전망에 근거해 다음 주에 정합니다.','온라인 접수는 가능하다는 걸 공지에서 안 읽고 제가 직접 접수해 확인했습니다.']){
   assert.equal(grade(lead+clause).note?.word,'저녁 … 20명',clause);
  }
  for(const detail of ['시식 자리가 모자라다는 게 공지 담당자인 제 판단입니다.','시식 자리가 모자라다는 게 공지 내용과 다른 제 판단입니다.','온라인 접수는 가능하다는 걸 제가 직접 접수 테스트를 통해 확인했습니다.','온라인 접수는 가능하다는 걸 공지로는 확인을 못 했고 제가 직접 접수해 확인했습니다.']){
   assert.equal(grade(lead+detail).note?.word,'저녁 … 20명',detail);
  }
  for(const detail of ['시식 자리가 모자라다는 게 공지 내용입니다.','온라인 접수는 가능하다는 걸 제가 직접 담당자를 통해 확인했습니다.']){
   const result=grade(lead+detail);
   assert.equal(result.note,null,detail);
   assert.equal(result.sure,false,detail);
  }
  for(const actor of ['제가','담당자가','교수님께서','담당자는']){
   const result=grade(lead+'온라인 접수는 가능하다는 걸 '+actor+' 직접 테스트를 통해 확인했습니다.');
   assert.equal(result.sure,false,actor);
   assert.equal(result.note?.word??null,actor==='제가'?'저녁 … 20명':null,actor);
  }
  for(const detail of ['시식 자리가 모자라다는 게 제 판단이 아닌 공지 내용입니다.','온라인 접수는 가능하다는 걸 담당 직원이 직접 실시한 접수 테스트를 통해 확인했습니다.']){
   const result=grade(lead+detail);
   assert.equal(result.note,null,detail);
   assert.equal(result.sure,false,detail);
  }
  for(const detail of ['시식 자리가 모자라다는 게 공지 담당자인 제 개인적인 판단입니다.','온라인 접수는 가능하다는 걸 제가 직접 신청하고 취소하는 테스트를 통해 확인했습니다.','온라인 접수는 가능하다는 걸 공지로는 확인을 전혀 못 했고 제가 직접 접수해 확인했습니다.']){
   assert.equal(grade(lead+detail).note?.word,'저녁 … 20명',detail);
  }
  for(const actor of ['제가','담당자가']){
   for(const activity of ['신청서가 잘 열리는지','접수가 가능한지','신청할 수 있는지','접수했다가 취소하는','신청하고 취소하는']){
    const result=grade(lead+'온라인 접수는 가능하다는 걸 '+actor+' 직접 '+activity+' 테스트를 통해 확인했습니다.');
    assert.equal(result.sure,false,activity);
    assert.equal(result.note?.word??null,actor==='제가'?'저녁 … 20명':null,actor+' '+activity);
   }
  }
  for(const detail of ['시식 자리가 모자라다는 게 공지 담당자인 제가 직접 내린 판단입니다.','온라인 접수는 가능하다는 걸 공지로는 확인을 아직 못 했고 제가 직접 접수해 확인했습니다.']){
   assert.equal(grade(lead+detail).note?.word,'저녁 … 20명',detail);
  }
  for(const detail of ['시식 자리가 모자라다는 게 제 판단이 전혀 아닌 공지 내용입니다.','시식 자리가 모자라다는 게 담당자가 직접 내린 공지 내용입니다.']){
   const result=grade(lead+detail);
   assert.equal(result.sure,false,detail);
   assert.equal(result.note,null,detail);
  }
  for(const detail of ['시식 자리가 모자라다는 게 공지 담당자인 제가 오늘 내린 판단입니다.','시식 자리가 모자라다는 걸 공지로는 확인을 끝내 못 했고 제가 직접 좌석을 배치해 확인했습니다.']){
   assert.equal(grade(lead+detail).note?.word,'저녁 … 20명',detail);
  }
  for(const detail of ['시식 자리가 모자라다는 게 제 판단은 분명히 아니고 학생회 공지 내용입니다.','시식 자리가 모자라다는 게 공지 담당자인 제가 아니라 담당자가 오늘 내린 판단입니다.']){
   const result=grade(lead+detail);
   assert.equal(result.sure,false,detail);
   assert.equal(result.note,null,detail);
  }
  const reported=grade(lead+'신청자가 많다고 공지를 받고 판단했습니다.');
  assert.equal(reported.note,null);
  assert.equal(reported.sure,false);
  for(const phrase of ['다시 논의한다는 계획을 전달받았습니다.','신청자가 많다고 생각한다는 공지를 받았습니다.','신청자가 많다고 담당자가 말했습니다.']){
   assert.equal(grade(lead+phrase).note,null,phrase);
  }
 });
 await t.test('담당자 수도 명으로 세지만 모집 수와는 별개다',()=>{
  for(const number of ['2명','20명']){
   const follow=' 아침에는 정했지만 저녁에는 '+number+'으로 할지 아직 정하지 못했습니다.';
   const main='아침에는 40명, 저녁에는 20명을 모집합니다. ';
   assert.equal(grade(main+'시식 담당자는'+follow).note,null);
   assert.equal(grade(main+'모집 인원은'+follow).note?.word,'저녁 … 20명');
  }
 });
 await t.test('결정한 대상, 결정 주체와 주제가 모호한 발화를 구별한다',()=>{
  const main='아침에는 40명, 저녁에는 20명을 모집합니다. ';
  const later=' 저녁에는 아직 정하지 못했습니다.';
  for(const verb of ['정했고','확정하고','잡았고','잡고','잡아두고','잡아뒀고','골랐고','골랐고, 한편','잡아두고, 다만','예약하며','선택하며','마련하며']){
   assert.equal(grade(main+'아침에는 시식 장소를 '+verb+later).note,null,verb);
   assert.equal(grade(main+'아침에는 모집 인원을 '+verb+later).note?.word,'저녁 … 20명',verb);
  }
  const choice=' 저녁에는 20명으로 할지 아직 정하지 못했습니다.';
  for(const topic of ['운영진은','운영진의 인원은','봉사자 수는']){
   const result=grade(main+topic+' 아침에는 정했지만'+choice);
   assert.equal(result.note,null,topic);
   assert.equal(result.sure,false,topic);
  }
  for(const agent of ['운영진이','시식 담당자가']){
   assert.equal(grade(main+agent+' 아침 모집 인원을 정했지만'+choice).note?.word,'저녁 … 20명',agent);
  }
  const blank='저녁에는 아직 정하지 못해서 비워 둔 ';
  const fill=' 칸을 나중에 채우겠습니다.';
  assert.equal(grade(main+blank+'시식 장소'+fill).note,null);
  assert.equal(grade(main+blank+'모집 인원'+fill).note?.word,'저녁 … 20명');
  assert.equal(grade(main+blank+'모집 인원 조정 계획'+fill).note?.word,'저녁 … 20명');
  assert.equal(grade(main+'아침에는 모집 인원을 정했지만 예약된 시식 장소를 고려하면서'+later).note?.word,'저녁 … 20명');
  for(const action of ['참고했고, 반면','살펴보고, 한편']){
   assert.equal(grade(main+'아침에는 모집 인원을 정하면서 예약된 시식 장소를 '+action+later).note?.word,'저녁 … 20명');
   assert.equal(grade(main+'아침에는 시식 장소를 정하면서 모집 인원을 '+action+later).note,null);
  }
  assert.equal(grade(main+'저녁에는 아직 정하지 못했기 때문에 비워 둔 시식 장소 입력란을 나중에 채우겠습니다.').note,null);
  assert.equal(grade(main+'저녁에는 아직 정하지 못해서 이미 확정한 시식 장소 항목을 먼저 채우겠습니다.').note?.word,'저녁 … 20명');
  for(const [description,settled] of [['확정한 적 없는',false],['확정한 적이 있는',true],['확정한 뒤 취소한',false],
   ['확정한 뒤 취소한 적 없는',true],['취소한 적 없는',false],['취소한 뒤 다시 확정한',true]]){
   const relative='저녁에는 아직 정하지 못해서 '+description;
   const write=' 칸을 비워 두겠습니다.';
   assert.equal(grade(main+relative+' 시식 장소'+write).note?.word,settled?'저녁 … 20명':undefined,description);
   assert.equal(grade(main+relative+' 모집 인원'+write).note?.word,'저녁 … 20명',description);
  }
 });
 await t.test('모집의 근거 자료와 별도로 결정하는 후보지를 구별한다',()=>{
  const main='아침은 25명입니다. 아니, 아침에는 40명을 모집하지만 그 인원은 ';
  const future=' 다음 주에 확정할 계획이라고 알리면서 신청서에 기입했습니다.';
  for(const object of ['대관 비용을 검토한 뒤','대관 비용을 확정한 뒤','대관 비용을 확정한 직후',
   '모집 계획을 검토하면서','인원 계획을 살펴보고',
   '모집 인원 조정 계획을 검토하면서','모집 인원 재조정 계획을 검토하면서','모집 인원 확대 계획을 검토하면서',
   '모집 인원 추가 확대 계획을 검토하면서','운영진이 모집 인원 추가 확대 계획을 검토하면서']){
   const result=grade(main+object+future+evening);
   assert.equal(result.verdict,'pass',object);
   assert.equal(result.sure,false,object);
  }
  assert.equal(grade(main+'시식 후보지를 검토 중이며'+future+evening).sure,true);
  assert.equal(grade(main+'대관 비용을 확정한 직후 시식 장소를'+future+evening).sure,true);
  assert.equal(grade(main+'시식 장소 조정 계획을 검토하면서'+future+evening).sure,true);
  assert.equal(grade(main+'시식 장소 확대 계획을 검토하면서'+future+evening).sure,true);
  assert.equal(grade(main+'모집 인원을 확인하고 시식 장소 추가 확대 계획을 검토하면서'+future+evening).sure,true);
  assert.equal(grade(main+'시식 후보지를 검토 중이며 그 인원을'+future+evening).sure,false);
 });
 await t.test('앞 동사가 취한 목적어는 뒤에서 결정할 대상을 바꾸지 않는다',()=>{
  const main='아침은 25명입니다. 아니, 아침에는 40명을 모집하지만 그 인원은 ';
  for(const stage of ['운영진과 의견을 모으고','신청 현황을 분석하고']){
   assert.equal(grade(main+stage+' 확정했습니다.'+evening).sure,true,stage);
  }
  assert.equal(grade(main+'운영진 회의에서 우선 확정을 마쳤습니다.'+evening).sure,true);
  assert.equal(grade(main+'신청서를 준비하고 다음 주에 확정하겠다고 보고했습니다.'+evening).sure,false);
  assert.equal(grade(main+'학생 의견을 종합하고 다음 주에 확정합니다.'+evening).note?.word,'아침 … 40명');
 });
 await t.test('신청서의 작성 학기와 지난 문장에서 정한 장소를 다음 행의 모집 조건으로 넘기지 않는다',()=>{
  const main='아침에는 40명, 저녁에는 20명을 모집합니다. ';
  const procedure=' 아침에는 지난 학기 신청서를 활용해서 정했지만 저녁에는 아직 정하지 못했습니다.';
  assert.equal(grade(main+'모집 인원을'+procedure).note?.word,'저녁 … 20명');
  assert.equal(grade(main+'시식 장소를'+procedure).note,null);
  assert.equal(grade(main+'시식 장소는 아침에는 주민 센터로 잡았습니다. 저녁에는 아직 정하지 못했습니다.').note,null);
  for(const choice of ['뽑을지','모집할지','선발할지','뽑을지는','모집할지도','뽑을지만','뽑을지조차','뽑을지조차도','뽑을지 여부를','뽑을지 말지']){
   assert.equal(grade('아침은 25명입니다. 아니, 아침에는 40명을 모집하기로 했고 저녁에는 20명을 '+choice+' 아직 정하지 못했습니다.').note?.word,'저녁 … 20명',choice);
  }
  assert.equal(grade(main+'시식 담당자는 아침에는 정했지만 저녁에는 2명을 뽑을지 여부를 아직 정하지 못했습니다.').note,null);
 });
 await t.test('신청서를 작성한 학기를 뒤에서 그 학기라고 명시하면 해당 열로 돌아간다',()=>{
  const document='지난 학기 신청서를 제출하고 ';
  const plan='아침에는 40명, 저녁에는 20명을 모집했습니다.';
  for(const reference of ['그 학기 ','같은 학기 ']){
   assert.equal(grade(document+reference+plan).note?.word,'아침 … 40명',reference);
  }
  for(const reference of ['','이번 학기 ','이번 학기 신청서를 활용해서 그 학기 ']){
   assert.equal(grade(document+reference+plan).sure,true,reference);
  }
 });
 await t.test('인원을 몇 명으로 정할지 묻는 대상에만 미정 노트를 준다',()=>{
  const correction='아침은 25명입니다. 아니, 아침에는 40명을 모집하기로 했고 ';
  const main='아침에는 40명, 저녁에는 20명을 모집합니다. ';
  for(const form of ['확정할지 여부를','결정할지 말지','확정될지 여부를','정해질지']){
   const question='저녁에는 20명으로 '+form+' 아직 결정하지 못했습니다.';
   assert.equal(grade(correction+question).note?.word,'저녁 … 20명',form);
   const staff=grade(main+'시식 담당자는 아침에는 정했지만 '+question);
   assert.equal(staff.note,null,form);
   assert.equal(staff.sure,false,form);
  }
 });
 await t.test('앞에서 마친 결정과 동시에 진행하면서 참고한 자료를 구분한다',()=>{
  const main='아침에는 40명, 저녁에는 20명을 모집합니다. ';
  const ending=', 반면 저녁에는 아직 정하지 못했습니다.';
  const done=grade(main+'모집 인원을 모두 확정한 뒤 아침에는 시식 장소를 확인했고'+ending);
  assert.equal(done.note,null);
  assert.equal(done.sure,false);
  assert.equal(grade(main+'시식 장소를 먼저 결정한 다음 아침에는 모집 인원을 확인했고'+ending).note?.word,'저녁 … 20명');
  assert.equal(grade(main+'아침에는 모집 인원을 정하면서 예약된 시식 장소를 확인했고'+ending).note?.word,'저녁 … 20명');
  for(const modifier of ['사람이 적은','이용자가 몰리는']){
   const qualified=', 다만 '+modifier+' 저녁에는 아직 정하지 못했습니다.';
   for(const verb of ['잡아두고','잡아뒀고','골랐고','예약하며']){
    assert.equal(grade(main+'아침에는 시식 장소를 '+verb+qualified).note,null,verb);
   }
   assert.equal(grade(main+'아침에는 모집 인원을 정했고'+qualified).note?.word,'저녁 … 20명',modifier);
  }
 });
 await t.test('크기에 맞춘 인원 추정과 가능성이 크다는 이유절을 구별한다',()=>{
  const guess='아침은 25명입니다. 아니, 아마 ';
  const decision=' 아침에는 40명을 모집합니다.'+evening;
  assert.equal(grade(guess+'회의실 크기에 맞춰'+decision).note?.word,'아침 … 40명');
  assert.equal(grade(guess+'수요가 늘 가능성이 크기에'+decision).sure,true);
 });
 await t.test('어제 끝낸 결정은 다음 행의 모집을 현재형으로 말해도 유효하다',()=>{
  const main='아침은 25명입니다. 아니, 아침에는 40명을 모집하기로 ';
  for(const final of ['모집합니다','모집했습니다']){
   const decision=' 회의에서 확정하고 저녁에는 20명을 '+final+'.';
   assert.equal(grade(main+'어제'+decision).sure,true);
   assert.equal(grade(main+'다음 주'+decision).note?.word,'아침 … 40명');
  }
  assert.equal(grade(main+'어제 회의에서 확정하고 오늘 결과를 발표했습니다.'+evening).sure,true);
  const earlier=main+'어제 회의에서 확정하고 오늘 ';
  assert.equal(grade(earlier+'취소했습니다.'+evening).note?.word,'아침 … 40명');
  assert.equal(grade(earlier+'변경했습니다.'+evening).sure,false);
  assert.equal(grade(earlier+'시식 장소 예약을 취소했습니다.'+evening).sure,true);
  assert.equal(grade(earlier+'변경하지 않았습니다.'+evening).sure,true);
 });
 await t.test('회의가 열릴 날짜와 회의 소유자의 개인 일정을 구별한다',()=>{
  for(const frame of ['모집하기로','모집하지만 그 인원은']){
   for(const lead of ['아침은 25명입니다. 아니, 아침에는 40명을 ','아침에는 25명을 모집합니다. 이건 초안입니다. 실제로 이번 학기에는 40명을 ']){
    const say=owner=>grade(lead+frame+' 지금 '+owner+' 회의에서 공식적으로 확정합니다.'+evening);
    for(const owner of ['곧 속개할 운영진의','내일 주최할 운영진의','곧 주관할 운영진의','곧 주재할 운영진의','다음 주에 재개최할 운영진의','내일 다시 주최할 운영진의']){
     assert.equal(say(owner).note?.word,'아침 … 40명',owner);
    }
    for(const owner of ['내일 출국할 선배의','모레 이사할 친구의','내일 다시 출국할 선배의','다음 주에 재입학할 후배의','서울 운영진의'])assert.equal(say(owner).sure,true,owner);
    const meeting=lead+frame+' 지금 다음 주에 재개최할 운영진의 회의에서 공식적으로 확정합니다.';
    const pending='그 회의는 아직 열리지 않았습니다.';
    assert.equal(grade(pending+' '+meeting+evening).note?.word,'아침 … 40명');
    assert.equal(grade(meeting+' '+pending+evening).note?.word,'아침 … 40명');
    for(const action of ['출근할','퇴근할','출퇴근할','근무할','야근할','일할','밤샐','교대 근무를 할']){
     const office=grade(lead+frame+' 지금 내일 '+action+' 담당자의 연구실에서 공식적으로 확정합니다.'+evening);
     assert.equal(office.sure,true,action);
    }
    for(const owner of ['내일 퇴임할 교장의','곧 떠날 대표의','내일 귀국할 이사장의'])assert.equal(say(owner).sure,true,owner);
    for(const site of ['내일 개관할 연구실','다음 주 공사할 건물','내일 주최할 담당자의 회의','내일 지을 새 건물','내일 연구실을 공사할 담당자의 연구실']){
     assert.equal(grade(lead+frame+' 지금 '+site+'에서 공식적으로 확정합니다.'+evening).note?.word,'아침 … 40명',site);
    }
    const studio=site=>grade(lead+frame+' 지금 내일 '+site+'에서 공식적으로 확정합니다.'+evening);
    assert.equal(studio('귀국할 선배를 위해 열릴 운영진의 회의').note?.word,'아침 … 40명');
    for(const participant of ['귀국할 선배를 모시고 다음 주에 열리는','귀국할 선배가 다음 주에 주재하실']){
     assert.equal(studio(participant+' 운영진의 회의').note?.word,'아침 … 40명',participant);
    }
    for(const other of ['다른 수업을 다음 주에 주관하실','다른 회의를 다음 주에 주재하실','다른 수업을 온라인으로 다음 주에 주관하실','다른 수업만 온라인으로 다음 주에 주관하실','다른 세미나만 다음 주에 주관하실','다른 워크숍만 온라인으로 다음 주에 주관하실','다른 수업을 다음 주에 온라인으로 주관하실']){
     const separate=grade(lead+frame+' 지금 '+other+' 교수님의 회의에서 공식적으로 확정합니다.'+evening);
     assert.equal(separate.note,null,other);
     assert.equal(separate.sure,false,other);
    }
    for(const venue of ['위원장만 다음 주에 주재할 회의','팀장만 다음 주에 주관할 회의']){
     assert.equal(grade(lead+frame+' 지금 '+venue+'에서 공식적으로 확정합니다.'+evening).note?.word,'아침 … 40명',venue);
    }
    for(const site of ['다른 행사만을 다음 주에 주관할 모임','다른 행사만 다음 주에 주관할 회의']){
     const result=grade(lead+frame+' 지금 '+site+'에서 공식적으로 확정합니다.'+evening);
     assert.equal(result.note,null,site);
     assert.equal(result.sure,false,site);
    }
    assert.equal(grade(lead+frame+' 지금 위원장만 다음 주에 주재할 운영진의 회의에서 공식적으로 확정합니다.'+evening).note?.word,'아침 … 40명');
    for(const object of ['설명회만','설명회만을','워크숍만','설명회장만','강의장만','공연장만']){
     const result=grade(lead+frame+' 지금 '+object+' 다음 주에 주재할 운영진의 회의에서 공식적으로 확정합니다.'+evening);
     assert.equal(result.note,null,object);
     assert.equal(result.sure,false,object);
    }
    for(const chair of ['교장만','교감만','교감만이','학장만이','이사장만','원장만','총장만','기관장만','팀장만','회장만']){
     assert.equal(grade(lead+frame+' 지금 '+chair+' 다음 주에 주재할 운영진의 회의에서 공식적으로 확정합니다.'+evening).note?.word,'아침 … 40명',chair);
    }
    for(const [participant,word] of [['교장만','아침 … 40명'],['설명회만',null]]){
     const result=grade(lead+frame+' 지금 '+participant+' 다음 주에 주재할 교수님의 회의에서 공식적으로 확정합니다.'+evening);
     assert.equal(result.note?.word??null,word,participant);
     assert.equal(result.sure,false,participant);
    }
    const next=grade(lead+frame+' 지금 다른 수업을 온라인으로 마치고 다음 주에 주관하실 교수님의 회의에서 공식적으로 확정합니다.'+evening);
    assert.equal(next.note?.word,'아침 … 40명');
    assert.equal(studio('귀국할 날 열릴 운영진의 회의').note?.word,'아침 … 40명');
    assert.equal(studio('식당 문을 열 담당자의 사무실').sure,true);
    assert.equal(studio('사무실 문을 열 담당자의 사무실').note?.word,'아침 … 40명');
    assert.equal(studio('당직을 설 담당자의 사무실').sure,true);
    assert.equal(studio('근무할 시식 담당자의 연구실').sure,true);
    assert.equal(studio('근무할 작가 선배의 연구실').sure,true);
    assert.equal(studio('근무할 대학가 식당 담당자의 사무실').sure,true);
    assert.equal(studio('귀국할 작가 선배를 위해 열릴 운영진의 회의').note?.word,'아침 … 40명');
    assert.equal(studio('근무할 시식 행사 담당자의 사무실').sure,true);
    assert.equal(studio('귀국할 날의 회의').note?.word,'아침 … 40명');
    assert.equal(studio('출근할 시간의 회의').note?.word,'아침 … 40명');
    for(const site of ['발표를 할 선배의 회의','행사를 진행할 담당자의 회의']){
     const result=studio(site);
     assert.equal(result.note,null,site);
     assert.equal(result.sure,false,site);
    }
    assert.equal(studio('행사를 준비할 담당자의 연구실').sure,true);
    assert.equal(studio('준비할 담당자의 연구실').sure,false);
    assert.equal(studio('준비할 담당자의 연구실').note,null);
    const venue=lead+frame+' 지금 내일 실시할 운영진의 회의에서 공식적으로 확정합니다. ';
    assert.equal(grade(venue+'그 회의는 아직 열리지 않았습니다.'+evening).note?.word,'아침 … 40명');
    assert.equal(grade(venue+'그 회의는 아직 열리지 않았습니다'+evening).note?.word,'아침 … 40명');
    for(const opening of ['그 회의는 아직 안 열렸습니다','그 회의는 다음 주에 열립니다','그 회의는 내일 시작합니다','그 회의는 아직 열리지 않았습니다 그래서 접수는 진행하지 않았습니다']){
     assert.equal(grade(venue+opening+evening).note?.word,'아침 … 40명',opening);
    }
    for(const aside of ['다른 회의도 있습니다. 그 회의는 아직 열리지 않았습니다.','그 회의는 당시에는 아직 열리지 않았습니다.','그 회의는 아직 열리지 않았습니까?']){
     assert.equal(grade(venue+aside+evening).note,null,aside);
    }
    const ambiguous=say('내일 발표할 선배의');
    assert.equal(ambiguous.note,null);
    assert.equal(ambiguous.sure,false);
   }
  }
 });
});


test('짝 명세가 없는 나열은 행 순서를 허용하고 같은 대상의 값과 단위를 대조한다',()=>{
 const groups=[
  {line:"A반은 학생 20명, B반은 학생 30명이 신청했습니다.",cases:[
   ["B반은 학생 서른 명, A반은 학생 스무 명이 신청했습니다.",true],
   ["B반은 학생 스무 명, A반은 학생 서른 명이 신청했습니다.",false],
  ]},
  {line:"9시 수업에는 학생 20명, 10시 수업에는 학생 30명이 참석했습니다.",cases:[
   ["10시 수업에는 학생 서른 명, 9시 수업에는 학생 스무 명이 참석했습니다.",true],
   ["10시 수업에는 학생 스무 명, 9시 수업에는 학생 서른 명이 참석했습니다.",false],
  ]},
  {line:"오전에는 학생 20명, 오후에는 학생 30명이 참석했습니다.", cases:[
   ["오후에는 학생 서른 명, 오전에는 학생 스무 명이 참석했습니다.",true],
   ["오전에는 학생 서른 명, 오후에는 학생 스무 명이 참석했습니다.",false],
   ["오전엔 학생 스무 명, 오후엔 학생 서른 명이 참석했습니다.",true],
   ["오전에는 학생 30명, 오후에는 학생 30명이 참석했습니다.",false],
  ]},
  {line:"커피 두 잔과 차 세 잔을 주문했습니다.", cases:[
   ["차 세 잔과 커피 두 잔을 주문했습니다.",true],
   ["커피 세 잔과 차 두 잔을 주문했습니다.",false],
   ["차 3잔하고 커피 2잔을 주문했습니다.",true],
   ["세 잔은 차로, 두 잔은 커피로 주문했습니다.",true],
   ["두 잔은 차로, 세 잔은 커피로 주문했습니다.",false],
  ]},
  {line:"사과 네 개와 배 두 개를 샀습니다.", cases:[
   ["배 2개와 사과 4개를 샀습니다.",true],
   ["배 4개와 사과 2개를 샀습니다.",false],
  ]},
  {line:"커피 두 잔, 안내 책자 다섯 권, 차 세 잔을 준비했습니다.", cases:[
   ["안내 책자 5권과 차 3잔, 커피 2잔을 준비했습니다.",true],
   ["커피 3잔, 안내 책자 5권, 차 2잔을 준비했습니다.",false],
  ]},
  {line:"커피 두 잔과 차 세 잔을 주문했습니다.",variants:["커피 두 잔, 우유 세 잔을 주문했습니다."], cases:[
   ["우유 3잔과 커피 2잔을 주문했습니다.",true],
   ["우유 2잔과 커피 3잔을 주문했습니다.",false],
   ["커피 2잔과 차 2잔을 주문했습니다.",false],
  ]},
  {line:"참여 인원이 30명에서 110명으로 늘었습니다.", cases:[
   ["참여 인원이 삼십 명에서 백십 명으로 늘었습니다.",true],
   ["참여 인원이 사십 명에서 백십 명으로 늘었습니다.",false],
  ]},
  {line:"커피 두 잔과 차 세 잔을 주문했습니다.",keys:[{"word":"커피","alts":["아메리카노"]},{"word":"차","alts":["홍차"]}], cases:[
   ["홍차 3잔과 아메리카노 2잔을 주문했습니다.",true],
   ["홍차 2잔과 아메리카노 3잔을 주문했습니다.",false],
  ]},
  {line:"커피는 3000원, 차는 2000원입니다.", cases:[
   ["차는 이천 원, 커피는 삼천 원입니다.",true],
   ["차는 삼천 원, 커피는 이천 원입니다.",false],
  ]},
  {line:"오전 신청률은 40%, 오후 신청률은 60%입니다.", cases:[
   ["오후 신청률은 육십 퍼센트, 오전 신청률은 사십 퍼센트입니다.",true],
   ["오전 신청률은 육십 퍼센트, 오후 신청률은 사십 퍼센트입니다.",false],
  ]}
 ];
 for(const {line,variants,keys=[],cases} of groups){
  for(const [answer,correct] of cases){
   const result=say({line,to:'staff',keys,variants},answer);
   assert.equal(result.verdict,'pass',answer);
   assert.equal(result.sure,correct,answer);
   assert.equal(result.checks.numbers,!correct,answer);
  }
 }
});


test('대상별 수량은 명과 팀처럼 서로 다른 단위를 사용해도 대조한다',()=>{
 const line="오전에는 학생 두 명, 오후에는 학생 세 팀이 신청했습니다.";
 for(const [answer,correct] of [
  ["오후에는 학생 세 팀, 오전에는 학생 두 명이 신청했습니다.",true],
  ["오전에는 학생 세 팀, 오후에는 학생 두 명이 신청했습니다.",false],
 ]){
  const result=say({line,to:'staff',keys:[]},answer);
  assert.equal(result.sure,correct,answer);
  assert.equal(result.checks.numbers,!correct,answer);
 }
});


test('수량 앞뒤의 대상, 각각의 목록, 배분 수와 빈 순서 명세를 함께 확인한다',()=>{
 const groups=[
  {line:"커피를 두 잔, 차를 세 잔 준비했습니다.",cases:[
   ["세 잔은 차입니다. 두 잔은 커피입니다.",true],
   ["세 잔은 커피입니다. 두 잔은 차입니다.",false],
   ["두 잔은 커피예요. 세 잔은 차예요.",true],
   ["두 잔은 차예요. 세 잔은 커피예요.",false],
   ["두 잔은 커피이고 세 잔은 차입니다.",true],
   ["두 잔은 차이고 세 잔은 커피입니다.",false],
   ["커피를 두 잔씩, 차를 세 잔씩 준비했습니다.",false],
   ["커피와 차를 각각 두 잔, 세 잔 준비했습니다.",true],
   ["커피와 차를 각각 세 잔, 두 잔 준비했습니다.",false],
   ["차와 커피를 각각 세 잔과 두 잔 준비했습니다.",true],
   ["차와 커피를 각각 두 잔과 세 잔 준비했습니다.",false],
  ]},
  {line:"참가자에게 물 두 잔씩, 차 세 잔씩 준비했습니다.",cases:[
   ["참가자에게 차 3잔씩, 물 2잔씩 준비했습니다.",true],
   ["참가자에게 물 3잔씩, 차 2잔씩 준비했습니다.",false],
   ["참가자에게 물 2잔, 차 3잔을 준비했습니다.",false],
  ]},
  {line:"오전에는 학생 20명, 오후에는 학생 30명이 참석했습니다.",orderedPairs:[],cases:[
   ["오후에는 학생 서른 명, 오전에는 학생 스무 명이 참석했습니다.",true],
   ["오전에는 학생 서른 명, 오후에는 학생 스무 명이 참석했습니다.",false],
  ]},
  {line:"아침에는 예약을 받고 저녁에는 상담을 합니다. 커피 두 잔과 차 세 잔을 준비했습니다.",orderedPairs:[["아침","예약"],["저녁","상담"]],cases:[
   ["아침에는 예약을 받고 저녁에는 상담을 합니다. 차 세 잔과 커피 두 잔을 준비했습니다.",true],
   ["아침에는 예약을 받고 저녁에는 상담을 합니다. 차 두 잔과 커피 세 잔을 준비했습니다.",false],
  ]},
  {line:"커피를 두 잔, 차를 세 잔, 우유를 네 잔 준비했습니다.",cases:[
   ["우유, 커피 및 차를 각각 네 잔, 두 잔, 세 잔 준비했습니다.",true],
   ["우유, 커피 및 차를 각각 두 잔, 네 잔, 세 잔 준비했습니다.",false],
  ]},
  {line:"커피와 차를 각각 두 잔, 세 잔 준비했습니다.",cases:[
   ["차 3잔과 커피 2잔을 준비했습니다.",true],
   ["차 2잔과 커피 3잔을 준비했습니다.",false],
  ]},
  {line:"커피를 두 잔, 차를 세 잔 준비했습니다.",orderedPairs:[],cases:[
   ["커피를 세 잔, 차를 두 잔 준비했습니다.",false],
  ]},
  {line:"아침에는 10명이 오고 저녁에는 20명이 옵니다. 준비팀 세 명과 안내팀 다섯 명이 돕습니다.",orderedPairs:[["아침","10명"],["저녁","20명"]],cases:[
   ["아침에는 10명이 오고 저녁에는 20명이 옵니다. 안내팀 다섯 명과 준비팀 세 명이 돕습니다.",true],
   ["아침에는 10명이 오고 저녁에는 20명이 옵니다. 안내팀 세 명과 준비팀 다섯 명이 돕습니다.",false],
  ]}
 ];
 for(const {line,orderedPairs,cases} of groups){
  for(const [answer,correct] of cases){
   const result=say({line,to:'staff',keys:[],orderedPairs},answer);
   assert.equal(result.verdict,'pass',answer);
   assert.equal(result.sure,correct,answer);
   assert.equal(result.checks.numbers,!correct,answer);
  }
 }
});


test('수 앞의 시간대·장소와 수 뒤의 직무를 함께 대조한다',()=>{
 const groups=[
  ["오전에는 학생 두 명이 발표자입니다. 오후에는 학생 세 명이 발표자입니다.",[
   ["오후에는 학생 세 명이 발표자입니다. 오전에는 학생 두 명이 발표자입니다.",true],
   ["오전에는 학생 세 명이 발표자입니다. 오후에는 학생 두 명이 발표자입니다.",false],
   ["오후엔 학생 3명이 발표자입니다 오전엔 학생 2명이 발표자입니다.",true],
   ["오후엔 학생 2명이 발표자입니다 오전엔 학생 3명이 발표자입니다.",false],
  ]],
  ["서울에서는 직원 두 명이 담당자입니다. 부산에서는 직원 세 명이 담당자입니다.",[
   ["부산에서는 직원 3명이 담당자입니다. 서울에서는 직원 2명이 담당자입니다.",true],
   ["서울에서는 직원 3명이 담당자입니다. 부산에서는 직원 2명이 담당자입니다.",false],
  ]],
  ["서울에서는 직원 두 명이 발표자입니다. 부산에서는 직원 세 명이 진행자입니다.",[
   ["부산에서는 직원 세 명이 진행자입니다. 서울에서는 직원 두 명이 발표자입니다.",true],
   ["서울에서는 직원 두 명이 진행자입니다. 부산에서는 직원 세 명이 발표자입니다.",false],
  ]],
  ["커피 두 잔, 차 세 잔을 주문했습니다.",[
   ["세 잔은 차입니다. 두 잔은 커피입니다.",true],
   ["세 잔은 커피입니다. 두 잔은 차입니다.",false],
  ]],
  ["서울에는 직원 두 명이 담당자입니다. 부산에는 직원 세 명이 담당자입니다.",[
   ["부산에는 직원 세 명이 담당자입니다. 서울에는 직원 두 명이 담당자입니다.",true],
   ["서울에는 직원 세 명이 담당자입니다. 부산에는 직원 두 명이 담당자입니다.",false],
  ]]
 ];
 for(const [line,cases] of groups){
  for(const [answer,correct] of cases){
   const judged=say({line,to:'staff',keys:[]},answer);
   assert.equal(judged.verdict,'pass',answer);
   assert.equal(judged.sure,correct,answer);
   assert.equal(judged.checks.numbers,!correct,answer);
  }
 }
});


test('나열 전체의 목표와 한 명당 주는 수량을 각 대상에서 검산한다',()=>{
 const groups=[
  ["오전에는 20명, 오후에는 30명이 목표입니다.",[
   ["오후에는 30명, 오전에는 20명이 목표입니다.",true],
   ["오후에는 20명, 오전에는 30명이 목표입니다.",false],
   ["오후에는 30명 오전에는 20명이 목표입니다.",true],
  ]],
  ["오전에는 학생 20명, 오후에는 학생 30명이 참석 예정입니다.",[
   ["오후에는 학생 서른 명, 오전에는 학생 스무 명이 참석 예정입니다.",true],
   ["오후에는 학생 스무 명, 오전에는 학생 서른 명이 참석 예정입니다.",false],
  ]],
  ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",[
   ["참가자에게 커피 두 잔씩, 차 세 잔씩 드립니다.",true],
   ["참가자에게 커피 세 잔씩, 차 두 잔씩 드립니다.",false],
   ["참가자에게 차 3잔씩, 커피 2잔씩 드립니다.",true],
   ["참가자에게 차 2잔씩, 커피 3잔씩 드립니다.",false],
   ["참가자 두 명당 커피 두 잔, 차 세 잔을 드립니다.",false],
   ["참가자에게 커피 두 잔, 차 세 잔을 드립니다.",false],
   ["참가자 1인당 커피 2잔, 차 3잔을 드립니다.",true],
  ]],
  ["참가자에게 커피 두 잔씩, 차 세 잔씩 드립니다.",[
   ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",true],
   ["참가자 한 명당 커피 세 잔, 차 두 잔을 드립니다.",false],
  ]],
  ["참가자 한 명당 커피 두 잔, 참가자 한 명당 차 세 잔을 드립니다.",[
   ["참가자에게 커피 두 잔씩, 차 세 잔씩 드립니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 행사 전체는 차 세 잔을 준비합니다.",[
   ["참가자에게 커피 두 잔씩, 행사 전체는 차 세 잔을 준비합니다.",true],
   ["참가자에게 커피 두 잔씩, 행사 전체는 차 세 잔씩 준비합니다.",false],
  ]]
 ];
 for(const [line,cases] of groups){
  for(const [answer,correct] of cases){
   const result=say({line,to:'staff',keys:[]},answer);
   assert.equal(result.verdict,'pass',answer);
   assert.equal(result.sure,correct,answer);
   assert.equal(result.checks.numbers,!correct,answer);
  }
 }
});


test('배분하는 수량과 독립 지표를 구분하고 수령인별 표현을 대조한다',()=>{
 const groups=[
  ["참가자 한 명당 커피 두 잔, 전체 비용은 오천 원입니다.",[
   ["참가자 한 명당 커피 두 잔, 총액은 오천 원입니다.",true],
   ["참가자 한 명당 커피 두 잔, 총액은 삼천 원입니다.",false],
   ["참가자 한 명당 커피 세 잔, 총액은 오천 원입니다.",false],
   ["참가자에게 커피 두 잔씩, 총액은 오천 원입니다.",true],
   ["참가자에게 커피 두 잔씩, 등록비 총액은 오천 원씩입니다.",false],
  ]],
  ["학생 한 명당 공책 세 권, 등록비는 만 원입니다.",[
   ["학생에게 공책 세 권씩, 등록비는 1만 원입니다.",true],
   ["학생에게 공책 세 권씩, 등록비는 1만 원씩입니다.",false],
  ]],
  ["참가자 한 명당 커피 두 잔, 접수 시간은 30분입니다.",[
   ["참가자에게 커피 두 잔씩, 접수 시간은 삼십 분입니다.",true],
  ]],
  ["참가자 한 명당 쿠폰 두 장, 모집일은 5일입니다.",[
   ["참가자에게 쿠폰 두 장씩, 모집일은 오 일입니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 차는 세 잔을 드립니다.",[
   ["참가자에게 커피 두 잔씩, 차는 세 잔씩 드립니다.",true],
   ["참가자에게 커피 두 잔씩, 차는 두 잔씩 드립니다.",false],
  ]],
  ["참가자 한 명당 커피 두 잔, 차 세 잔입니다.",[
   ["참가자에게 커피 두 잔씩, 차 세 잔씩 드립니다.",true],
  ]],
  ["참가자 한 명당 커피는 두 잔, 차는 세 잔입니다.",[
   ["참가자에게 커피는 두 잔씩, 차는 세 잔씩 드립니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 차는 세 잔 드립니다.",[
   ["참가자에게 커피 두 잔씩, 차는 세 잔씩 드립니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 전체 비용은 오천 원을 넘습니다.",[
   ["참가자 한 명당 커피 두 잔, 총액은 오천 원을 넘습니다.",true],
  ]],
  ["학생 한 명당 지원금은 천 원, 전체 비용은 오천 원입니다.",[
   ["학생 한 명당 지원금은 천 원, 총액은 오천 원입니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",[
   ["참가자마다 커피 두 잔, 차 세 잔을 드립니다.",true],
   ["참가자마다 커피 세 잔, 차 두 잔을 드립니다.",false],
   ["참가자들은 각자 커피 두 잔, 차 세 잔을 드립니다.",true],
   ["참가자들은 각자 커피 세 잔, 차 두 잔을 드립니다.",false],
   ["참가자들은 각각 커피 두 잔, 차 세 잔을 드립니다.",true],
   ["참가자들은 각각 커피 세 잔, 차 두 잔을 드립니다.",false],
   ["커피와 차를 각각 두 잔, 세 잔 드립니다.",false],
   ["학급마다 커피 두 잔, 차 세 잔을 드립니다.",false],
  ]],
  ["참가자마다 커피 두 잔, 차 세 잔을 드립니다.",[
   ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",true],
   ["참가자에게 커피 두 잔씩, 차 세 잔씩 드립니다.",true],
  ]],
  ["참가자들은 각자 커피 두 잔, 차 세 잔을 드립니다.",[
   ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",true],
  ]],
  ["참가자들은 각각 커피 두 잔, 차 세 잔을 드립니다.",[
   ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 전체 등록비는 오천 원을 받습니다.",[
   ["참가자 한 명당 커피 두 잔, 참가 등록비는 오천 원을 받습니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 차는 세 잔 받습니다.",[
   ["참가자에게 커피 두 잔씩, 차 세 잔씩 드립니다.",true],
  ]]
 ];
 for(const [line,cases] of groups){
  for(const [answer,correct] of cases){
   const result=say({line,to:'staff',keys:[]},answer);
   assert.equal(result.verdict,'pass',answer);
   assert.equal(result.sure,correct,answer);
   assert.equal(result.checks.numbers,!correct,answer);
  }
 }
});

test('배분받는 대상과 뒤에 이어지는 각 품목의 수량을 함께 확인한다',()=>{
 const groups=[
  ["참가자 한 명당 커피는 두 잔, 쿠폰은 세 장을 받습니다.",[
   ["참가자는 커피 두 잔씩, 쿠폰은 세 장씩 받습니다.",true],
   ["참가자는 커피 세 잔씩, 쿠폰은 두 장씩 받습니다.",false],
  ]],
  ["참가자는 커피 두 잔씩, 쿠폰은 세 장씩 받습니다.",[
   ["참가자 한 명당 커피는 두 잔, 쿠폰은 세 장을 받습니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",[
   ["각 학급은 각자 커피 두 잔, 차 세 잔을 받습니다.",false],
   ["학급들은 각각 커피 두 잔, 차 세 잔을 받습니다.",false],
   ["각 조는 각자 커피 두 잔, 차 세 잔을 받습니다.",false],
   ["각 팀은 각각 커피 두 잔, 차 세 잔을 받습니다.",false],
   ["참가자는 각자 커피 두 잔, 차 세 잔을 받습니다.",true],
   ["참가자들은 각각 커피 두 잔, 차 세 잔을 받습니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 차 세 잔입니다.",[
   ["참가자 한 명당 커피 두 잔, 차는 세 잔입니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 차는 세 잔입니다.",[
   ["참가자 한 명당 커피 두 잔, 차 세 잔입니다.",true],
   ["참가자 한 명당 커피 두 잔, 차 네 잔입니다.",false],
  ]],
  ["참가자 한 명당 커피 두 잔, 쿠폰 세 장입니다.",[
   ["참가자 한 명당 커피 두 잔, 쿠폰은 세 장입니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 쿠폰은 세 장입니다.",[
   ["참가자 한 명당 커피 두 잔, 쿠폰 세 장입니다.",true],
   ["참가자 한 명당 커피 두 잔, 쿠폰 네 장입니다.",false],
   ["참가자에게 커피 두 잔씩 드리고, 쿠폰은 총 세 장입니다.",false],
  ]],
  ["참가자 한 명당 커피 두 잔, 오이 세 개입니다.",[
   ["참가자 한 명당 커피 두 잔, 오이는 세 개입니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 오이는 세 개입니다.",[
   ["참가자 한 명당 커피 두 잔, 오이 세 개입니다.",true],
   ["참가자 한 명당 커피 두 잔, 오이 네 개입니다.",false],
  ]],
  ["참가자 한 명당 커피 두 잔, 떡볶이 세 그릇입니다.",[
   ["참가자 한 명당 커피 두 잔, 떡볶이는 세 그릇입니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 떡볶이는 세 그릇입니다.",[
   ["참가자 한 명당 커피 두 잔, 떡볶이 세 그릇입니다.",true],
   ["참가자 한 명당 커피 두 잔, 떡볶이 네 그릇입니다.",false],
  ]],
  ["참가자 한 명당 커피 두 잔, 전체 비용은 오천 원입니다.",[
   ["참가자에게 커피 두 잔씩 드립니다. 총액은 오천 원입니다.",true],
   ["참가자에게 커피 세 잔씩 드립니다. 총액은 오천 원입니다.",false],
  ]],
  ["참가자 두 명당 커피 두 잔, 차 세 잔입니다.",[
   ["참가자마다 커피 두 잔, 차 세 잔입니다.",false],
  ]],
  ["한 명당 커피 두 잔, 차 세 잔을 드립니다.",[
   ["각 조는 각자 커피 두 잔, 차 세 잔을 받습니다.",false],
  ]],
  ["참가자 한 명당 커피 두 잔, 차 세 잔을 받습니다.",[
   ["학급들은 커피 두 잔씩, 차 세 잔씩 받습니다.",false],
  ]],
  ["한 팀당 커피 두 잔, 차 세 잔을 받습니다.",[
   ["각 팀은 각자 커피 두 잔, 차 세 잔을 받습니다.",true],
  ]]
 ];
 for(const [line,cases] of groups){
  for(const [answer,correct] of cases){
   const result=say({line,to:'staff',keys:[]},answer);
   assert.equal(result.verdict,'pass',answer);
   assert.equal(result.sure,correct,answer);
   assert.equal(result.checks.numbers,!correct,answer);
  }
 }
});

test('수령인이 같은지, 남은 재고인지, 역할별 수량을 바꿨는지 구별한다',()=>{
 const groups=[
  ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",[
   ["참가자분들에게 커피 두 잔씩, 차 세 잔씩 드립니다.",true],
   ["참가자분들에게 커피 네 잔씩, 차 세 잔씩 드립니다.",false],
   ["참가자는 모두 각자 커피 두 잔, 차 세 잔을 받습니다.",true],
   ["각 학급은 모두 각자 커피 두 잔, 차 세 잔을 받습니다.",false],
   ["참가자들은 다 각자 커피 두 잔, 차 세 잔을 받습니다.",true],
   ["그분들은 모두 각자 커피 두 잔, 차 세 잔을 받습니다.","held"],
   ["그분들은 각자 커피 세 잔, 차 두 잔을 받습니다.",false],
   ["모두에게 커피 두 잔씩, 차 세 잔씩 드립니다.",true],
   ["여러분께 커피 두 잔씩, 차 세 잔씩 드립니다.",true],
   ["참가하신 분들께 커피 두 잔씩, 차 세 잔씩 드립니다.",true],
   ["사람마다 커피 두 잔, 차 세 잔을 드립니다.",true],
   ["저는 커피 두 잔씩, 차 세 잔씩 받습니다.",true],
   ["참가자 한 사람당 커피 두 잔, 차 세 잔을 드립니다.",true],
   ["학생들에게 커피 두 잔씩, 차 세 잔씩 드립니다.","held"],
  ]],
  ["참가자분들에게 커피 두 잔씩, 차 세 잔씩 드립니다.",[
   ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",true],
  ]],
  ["손님 한 명당 음료 두 잔, 남은 종이컵은 세 개입니다.",[
   ["손님에게 음료 두 잔씩 드립니다. 남은 종이컵은 세 개입니다.",true],
   ["손님에게 음료 두 잔씩, 종이컵 세 개씩 드립니다.",false],
   ["손님에게 음료 두 잔씩, 종이컵은 총 세 개 남았습니다.",true],
   ["손님 한 명당 음료 두 잔, 남은 종이컵은 네 개입니다.",false],
   ["손님에게 음료 두 잔씩, 남은 종이컵은 세 개입니다.",true],
   ["손님에게 음료 두 잔씩, 남은 종이컵은 세 개씩입니다.",false],
  ]],
  ["손님 한 명당 음료 두 잔, 남은 종이컵 세 개를 드립니다.",[
   ["손님에게 음료 두 잔씩, 남은 종이컵 세 개씩 드립니다.",true],
  ]],
  ["학생 한 명당 공책 두 권, 쿠폰 재고는 세 장입니다.",[
   ["학생에게 공책 두 권씩 줍니다. 남은 쿠폰은 세 장입니다.",true],
   ["학생에게 공책 두 권씩, 쿠폰 세 장씩 줍니다.",false],
  ]],
  ["성인 한 명당 사과 두 개, 어린이에게는 사과 한 개씩 드립니다.",[
   ["성인에게는 사과 두 개씩, 어린이에게는 사과 한 개씩 드립니다.",true],
   ["어린이에게는 사과 한 개씩, 성인에게는 사과 두 개씩 드립니다.",true],
   ["어린이에게는 사과 두 개씩, 성인에게는 사과 한 개씩 드립니다.",false],
   ["성인 한 명당 사과 두 개, 어린이 한 명당 사과 한 개를 드립니다.",true],
  ]],
  ["성인 한 명당 사과 두 개, 어린이에게는 사과 한 개씩 줍니다.",[
   ["성인에게 사과 두 개씩, 어린이에게는 사과 한 개씩 줍니다.",true],
   ["성인에게 사과 한 개씩, 어린이에게는 사과 두 개씩 줍니다.",false],
   ["저는 사과 두 개씩 받고, 다른 분은 사과 한 개씩 받습니다.","held"],
  ]]
 ];
 for(const [line,cases] of groups){
  for(const [answer,correct] of cases){
   const result=say({line,to:'staff',keys:[]},answer);
   assert.equal(result.verdict,'pass',answer);
   assert.equal(result.sure,correct===true,answer);
   assert.equal(result.checks.numbers,correct===false,answer);
  }
 }
});

test('동반 부사와 여격을 가리고 장소별 수량을 인당 수량과 대조한다',()=>{
 const groups=[
  ["참가자 한 명당 커피 두 잔과 함께 쿠키 한 개를 드립니다.",[
   ["참가자에게 커피 두 잔씩과 쿠키 한 개씩 드립니다.",true],
   ["참가자에게 커피 두 잔씩, 쿠키 두 개씩 드립니다.",false],
   ["참가자에게 커피 두 잔씩과 함께 쿠키 한 개씩 드립니다.",true],
  ]],
  ["참가자에게 커피 두 잔씩과 쿠키 한 개씩 드립니다.",[
   ["참가자 한 명당 커피 두 잔과 함께 쿠키 한 개를 드립니다.",true],
  ]],
  ["성인 한 명당 사과 두 개, 어린이께는 사과 한 개씩 드립니다.",[
   ["성인에게 사과 두 개씩, 어린이에게 사과 한 개씩 드립니다.",true],
   ["성인에게 사과 한 개씩, 어린이에게 사과 두 개씩 드립니다.",false],
  ]],
  ["테이블마다 컵 두 개를 드립니다.",[
   ["여러분께 컵 두 개씩 드립니다.",false],
   ["각 테이블에 컵 두 개씩 드립니다.",true],
   ["각 객실에 컵 두 개씩 드립니다.",false],
  ]],
  ["여러분께 컵 두 개씩 드립니다.",[
   ["테이블마다 컵 두 개를 드립니다.",false],
  ]],
  ["참가자마다 컵 두 개를 드립니다.",[
   ["여러분께 컵 두 개씩 드립니다.",true],
  ]],
  ["참가자 두 명당 컵 두 개를 드립니다.",[
   ["여러분께 컵 두 개씩 드립니다.",false],
  ]],
  ["단위마다 컵 두 개를 드립니다.",[
   ["여러분께 컵 두 개씩 드립니다.","held"],
  ]],
  ["객실마다 수건 두 장을 드립니다.",[
   ["여러분께 수건 두 장씩 드립니다.",false],
  ]],
  ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",[
   ["참가자들은 모두 함께 각자 커피 두 잔, 차 세 잔을 받습니다.",true],
  ]],
  ["참가자분마다 컵 두 개를 드립니다.",[
   ["여러분께 컵 두 개씩 드립니다.",true],
  ]]
 ];
 for(const [line,cases] of groups){
  for(const [answer,correct] of cases){
   const result=say({line,to:'staff',keys:[]},answer);
   assert.equal(result.verdict,'pass',answer);
   assert.equal(result.sure,correct===true,answer);
   assert.equal(result.checks.numbers,correct===false,answer);
  }
 }
});

test('지급 목록의 범위와 수령인별 몫을 대조한다',()=>{
 const groups=[
  ["동아리 1팀당 커피 두 잔, 차 세 잔을 드립니다.",[
   ["사람마다 커피 두 잔, 차 세 잔을 드립니다.",false],
   ["동아리 개개인에게 커피 두 잔씩, 차 세 잔씩 드립니다.",false],
  ]],
  ["사람마다 커피 두 잔, 차 세 잔을 드립니다.",[
   ["동아리 1팀당 커피 두 잔, 차 세 잔을 드립니다.",false],
  ]],
  ["성인 한 명당 사과 두 개, 어린이에게는 배 한 개씩 줍니다.",[
   ["모두 각자 사과 두 개, 배 한 개를 받습니다.",false],
  ]],
  ["모두 각자 사과 두 개, 배 한 개를 받습니다.",[
   ["성인 한 명당 사과 두 개, 어린이에게는 배 한 개씩 줍니다.",false],
  ]],
  ["학생 한 명당 드리는 물품은 공책 두 권, 여분의 쿠폰 세 장입니다.",[
   ["학생에게 공책 두 권씩, 여분의 쿠폰 세 장씩 드립니다.",true],
   ["학생에게 공책 두 권씩, 여분의 쿠폰 네 장씩 드립니다.",false],
  ]],
  ["학생에게 공책 두 권씩, 여분의 쿠폰 세 장씩 드립니다.",[
   ["학생 한 명당 드리는 물품은 공책 두 권, 여분의 쿠폰 세 장입니다.",true],
  ]],
  ["신입생 한 명당 공책 두 권, 그 신입생에게 교재 한 권을 줍니다.",[
   ["신입생에게 공책 두 권씩, 교재 한 권씩 줍니다.",true],
   ["신입생에게 공책 두 권씩, 교재 두 권씩 줍니다.",false],
  ]],
  ["신입생에게 공책 두 권씩, 교재 한 권씩 줍니다.",[
   ["신입생 한 명당 공책 두 권, 그 신입생에게 교재 한 권을 줍니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",[
   ["참가자는 전부 각자 커피 두 잔, 차 세 잔을 받습니다.",true],
   ["참가자 개개인에게 커피 두 잔씩, 차 세 잔씩 드립니다.",true],
   ["참가자 개개인에게 커피 두 잔씩, 차 네 잔씩 드립니다.",false],
  ]],
  ["참가자는 전부 각자 커피 두 잔, 차 세 잔을 받습니다.",[
   ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",true],
  ]],
  ["손님 한 명당 음료 두 잔, 남은 종이컵은 세 개뿐입니다.",[
   ["손님에게 음료 두 잔씩, 남은 종이컵은 세 개입니다.",true],
   ["손님에게 음료 두 잔씩, 남은 종이컵은 세 개씩입니다.",false],
  ]],
  ["손님에게 음료 두 잔씩, 남은 종이컵은 세 개입니다.",[
   ["손님 한 명당 음료 두 잔, 남은 종이컵은 세 개뿐입니다.",true],
  ]],
  ["성인 한 명당 사과 두 개, 어린이에게는 배를 각 한 개 줍니다.",[
   ["성인에게 사과 두 개씩, 어린이에게는 배 한 개씩 줍니다.",true],
   ["성인에게 사과 세 개씩, 어린이에게는 배 한 개씩 줍니다.",false],
  ]],
  ["성인에게 사과 두 개씩, 어린이에게는 배 한 개씩 줍니다.",[
   ["성인 한 명당 사과 두 개, 어린이에게는 배를 각 한 개 줍니다.",true],
  ]],
  ["참가자 개개인에게 커피 두 잔씩, 차 세 잔씩 드립니다.",[
   ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",true],
  ]],
  ["학생 1인당 드리는 물품은 공책 두 권, 여분의 쿠폰 세 장입니다.",[
   ["학생에게 공책 두 권씩, 여분의 쿠폰 세 장씩 드립니다.",true],
   ["학생에게 공책 두 권씩 드립니다. 여분의 쿠폰은 총 세 장입니다.",false],
  ]]
 ];
 for(const [line,cases] of groups){
  for(const [answer,correct] of cases){
   const result=say({line,to:'staff',keys:[]},answer);
   assert.equal(result.verdict,'pass',answer);
   assert.equal(result.sure,correct,answer);
   assert.equal(result.checks.numbers,!correct,answer);
  }
 }
});

test('여격으로 밝힌 수령인과 각 품목 바로 앞의 장소를 확인한다',()=>{
 const groups=[
  ["신입생에게 공책 두 권씩, 교재 한 권씩 줍니다.",[
   ["여러분께 공책 두 권씩, 교재 한 권씩 드립니다.",true],
  ]],
  ["여러분께 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["신입생에게 공책 두 권씩, 교재 한 권씩 줍니다.",true],
  ]],
  ["수강생마다 공책 두 권, 교재 한 권을 드립니다.",[
   ["여러분께 공책 두 권씩, 교재 한 권씩 드립니다.",true],
   ["여러분께 공책 세 권씩, 교재 한 권씩 드립니다.",false],
  ]],
  ["봉사자에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["여러분께 공책 두 권씩, 교재 한 권씩 드립니다.",true],
   ["여러분께 공책 세 권씩, 교재 한 권씩 드립니다.",false],
  ]],
  ["방문객에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["여러분께 공책 두 권씩, 교재 한 권씩 드립니다.",true],
   ["여러분께 공책 세 권씩, 교재 한 권씩 드립니다.",false],
  ]],
  ["각 테이블에 컵 두 개씩, 각 교실에 의자 세 개씩 드립니다.",[
   ["각 교실에 의자 세 개씩, 각 테이블에 컵 두 개씩 드립니다.",true],
   ["각 교실에 컵 두 개씩, 각 테이블에 의자 세 개씩 드립니다.",false],
  ]],
  ["학생에게 책 두 권씩, 각 교실에 공책 세 권씩 둡니다.",[
   ["각 교실에 공책 세 권씩, 학생에게 책 두 권씩 줍니다.",true],
  ]],
  ["학급에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["여러분께 공책 두 권씩, 교재 한 권씩 드립니다.",false],
  ]]
 ];
 for(const [line,cases] of groups){
  for(const [answer,correct] of cases){
   const result=say({line,to:'staff',keys:[]},answer);
   assert.equal(result.verdict,'pass',answer);
   assert.equal(result.sure,correct,answer);
   assert.equal(result.checks.numbers,!correct,answer);
  }
 }
});

test('수령 범위, 지급 목록, 품목별 수량을 모범의 역할과 대조한다',()=>{
 const groups=[
  ["학생에게 공책 두 권씩, 교재 한 권씩 드립니다.",[
   ["학생 한 명당 공책 두 권, 대표 학생에게 교재 한 권을 드립니다.",false],
   ["학생 한 명당 공책 두 권, 그 학생에게 교재 한 권을 드립니다.",true],
  ]],
  ["각 테이블에 컵 두 개씩, 각 객실에 수건 세 장씩 준비합니다.",[
   ["테이블마다 컵 두 개, 객실마다 수건 세 장을 준비합니다.",true],
  ]],
  ["테이블마다 컵 두 개, 객실마다 수건 세 장을 준비합니다.",[
   ["각 테이블에 컵 두 개씩, 각 객실에 수건 세 장씩 준비합니다.",true],
  ]],
  ["모두에게 공책 두 권씩, 어린이에게 사과 한 개씩 드립니다.",[
   ["어린이에게 사과 한 개씩, 모두에게 공책 두 권씩 드립니다.",true],
   ["모두에게 사과 한 개씩, 어린이에게 공책 두 권씩 드립니다.",false],
  ]],
  ["민수에게 사과와 배를 각 한 개 드립니다.",[
   ["민수에게 사과와 배를 각각 한 개 드립니다.",true],
   ["민수에게 사과와 배를 각각 두 개 드립니다.",false],
  ]],
  ["민수에게 사과와 배를 각각 한 개 드립니다.",[
   ["민수에게 사과와 배를 각 한 개 드립니다.",true],
  ]],
  ["신입생마다 공책 두 권, 교재 한 권을 줍니다.",[
   ["신입생 모두에게 공책 두 권씩, 교재 한 권씩 줍니다.",true],
  ]],
  ["신입생 모두에게 공책 두 권씩, 교재 한 권씩 줍니다.",[
   ["신입생마다 공책 두 권, 교재 한 권을 줍니다.",true],
  ]],
  ["테이블마다 컵 두 개를 드립니다.",[
   ["탁자마다 컵 두 개를 드립니다.","held"],
  ]],
  ["탁자마다 컵 두 개를 드립니다.",[
   ["테이블마다 컵 두 개를 드립니다.","held"],
  ]],
  ["성인 한 명당 사과 두 개, 어린이에게는 배 한 개씩 줍니다.",[
   ["함께 모두 각자 사과 두 개, 배 한 개를 받습니다.",false],
  ]],
  ["학생 한 명당 지급되는 물품은 공책 두 권, 여분의 쿠폰 세 장입니다.",[
   ["학생에게 공책 두 권씩, 여분의 쿠폰 세 장씩 드립니다.",true],
  ]],
  ["학생에게 공책 두 권씩, 여분의 쿠폰 세 장씩 드립니다.",[
   ["학생 한 명당 지급되는 물품은 공책 두 권, 여분의 쿠폰 세 장입니다.",true],
  ]],
  ["신입생 한 명당 공책 두 권, 그 신입생분에게 교재 한 권을 줍니다.",[
   ["신입생에게 공책 두 권씩, 교재 한 권씩 줍니다.",true],
  ]],
  ["신입생에게 공책 두 권씩, 교재 한 권씩 줍니다.",[
   ["신입생 한 명당 공책 두 권, 그 신입생분에게 교재 한 권을 줍니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",[
   ["참가자는 빠짐없이 각자 커피 두 잔, 차 세 잔을 받습니다.",true],
   ["참가자 개개인마다 커피 두 잔, 차 세 잔을 드립니다.",true],
  ]],
  ["참가자는 빠짐없이 각자 커피 두 잔, 차 세 잔을 받습니다.",[
   ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",true],
  ]],
  ["손님 한 명당 음료 두 잔, 남은 종이컵은 세 개뿐이죠.",[
   ["손님에게 음료 두 잔씩, 남은 종이컵은 세 개입니다.",true],
   ["손님에게 음료 두 잔씩, 남은 종이컵은 세 개씩입니다.",false],
  ]],
  ["손님에게 음료 두 잔씩, 남은 종이컵은 세 개입니다.",[
   ["손님 한 명당 음료 두 잔, 남은 종이컵은 세 개뿐이죠.",true],
  ]],
  ["성인 한 명당 사과 두 개, 어린이에게만 배를 각 한 개 줍니다.",[
   ["성인에게 사과 두 개씩, 어린이에게만 배 한 개씩 줍니다.",true],
   ["성인에게 사과 두 개씩, 어린이에게는 배 한 개씩 줍니다.",true],
   ["성인에게 사과 한 개씩, 어린이에게는 배 두 개씩 줍니다.",false],
  ]],
  ["성인에게 사과 두 개씩, 어린이에게만 배 한 개씩 줍니다.",[
   ["성인 한 명당 사과 두 개, 어린이에게만 배를 각 한 개 줍니다.",true],
  ]],
  ["참가자 개개인마다 커피 두 잔, 차 세 잔을 드립니다.",[
   ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",true],
  ]],
  ["오늘 사과 두 개를 주문했습니다.",[
   ["오늘 배 두 개를 주문했습니다.","held"],
  ]],
  ["오전에는 신입생 두 명을 만났습니다.",[
   ["오전에는 직원 두 명을 만났습니다.","held"],
  ]]
 ];
 for(const [line,cases] of groups){
  for(const [answer,correct] of cases){
   const result=say({line,to:'staff',keys:[]},answer);
   assert.equal(result.verdict,'pass',answer);
   assert.equal(result.sure,correct===true,answer);
   assert.equal(result.checks.numbers,correct===false,answer);
  }
 }
 const table={line:'테이블마다 컵 두 개를 드립니다.',to:'staff',keys:[{word:'테이블',alts:['탁자']}]};
 assert.equal(say(table,'탁자마다 컵 두 개를 드립니다.').sure,true);
});

test('같은 주어의 맨수와 단위, 공동 수량과 사람의 행위를 대조한다',()=>{
 const groups=[
  ["민수에게 사과 한 개, 배 한 개를 드립니다.",[
   ["민수에게 사과와 배를 각각 한 개 드립니다.",true],
   ["민수에게 사과와 배를 각각 두 개 드립니다.",false],
   ["민수에게 사과와 귤을 각각 한 개 드립니다.","held"],
   ["민수에게 사과와 배를 각 한 개 드립니다.",true],
  ]],
  ["민수에게 사과와 배를 각각 한 개 드립니다.",[
   ["민수에게 사과 한 개, 배 한 개를 드립니다.",true],
   ["민수에게 사과 한 개를 드립니다.","held"],
  ]],
  ["커피 두 잔, 차 두 잔을 주문했습니다.",[
   ["커피와 차를 각각 두 잔 주문했습니다.",true],
  ]],
  ["참가자는 두 명입니다.",[
   ["참가자는 둘입니다.",true],
   ["참가자는 넷입니다.",false],
   ["교사는 둘입니다.","held"],
   ["둘입니다.","held",{"minSyllables":1}],
   ["두 명이 참가했습니다.",true],
  ]],
  ["참가자는 둘입니다.",[
   ["참가자는 두 명입니다.",true],
   ["참가자는 있습니다.","held"],
  ]],
  ["참가자는 두 명이에요.",[
   ["참가자는 둘이에요.",true],
   ["참가자는 넷이에요.",false],
  ]],
  ["참가자는 둘이에요.",[
   ["참가자는 두 명이에요.",true],
  ]],
  ["참가자는 여섯 명입니다.",[
   ["참가자는 여섯입니다.",true],
   ["참가자는 넷입니다.",false],
  ]],
  ["참가자는 여섯입니다.",[
   ["참가자는 여섯 명입니다.",true],
  ]],
  ["참가자는 세 명이에요.",[
   ["참가자는 셋이에요.",true],
   ["참가자는 넷이에요.",false],
  ]],
  ["참가자는 셋이에요.",[
   ["참가자는 세 명이에요.",true],
  ]],
  ["참가자는 두 사람입니다.",[
   ["참가자는 둘입니다.",true],
  ]],
  ["준비물은 두 개입니다.",[
   ["준비물은 둘입니다.",true],
  ]],
  ["교육 기간은 이 주입니다.",[
   ["교육 기간은 둘입니다.","held"],
  ]],
  ["참가자는 두 명입니다. 교사는 세 명입니다.",[
   ["교사는 셋입니다. 참가자는 둘입니다.",true],
   ["참가자는 셋입니다. 교사는 둘입니다.",false],
  ]],
  ["발표자는 세 명입니다.",[
   ["세 명이 발표합니다.",true],
   ["두 명이 발표합니다.",false],
   ["세 명이 관람합니다.","held"],
   ["세 명이 발표를 듣습니다.","held"],
  ]],
  ["세 명이 발표합니다.",[
   ["발표자는 세 명입니다.",true],
  ]]
 ];
 for(const [line,cases] of groups){
  for(const [answer,correct,extra] of cases){
   const result=say({line,to:'staff',keys:[],...extra},answer);
   assert.equal(result.verdict,'pass',answer);
   assert.equal(result.sure,correct===true,answer);
   assert.equal(result.checks.numbers,correct===false,answer);
  }
 }
});

test('이미 밝힌 수량을 옮겨 적거나 기록해 두면 동일한 날의 확인값을 유지한다',()=>{
 const model='손님에게 음료 두 잔씩, 오늘 남은 종이컵은 세 개입니다.';
 const today='손님 한 명당 음료 두 잔, 오늘 남은 종이컵은 세 개밖에 남아 있지 않습니다.';
 const yesterday=today.replace('오늘 남은','어제 남은').replace('않습니다','않았습니다');
 function check(answer,sure,numbers=false){
  const r=judgeLine({line:model,to:'staff',keys:[]},{transcript:answer});
  assert.deepEqual([r.verdict,r.sure,r.checks.numbers],['pass',sure,numbers],answer);
 }
 for(const verb of ['기록해 두었습니다','옮겨 적었습니다','기재해 뒀습니다','옮겨 적어 놓았습니다']){
  const report=' 지금은 장부에 종이컵 수를 '+verb+'.';
  check(today+report,true);
  check(yesterday+report,false);
 }
 check(today+' 지금은 장부에 종이컵 수를 모른다고 기록해 두었습니다.',false);
 check(today+' 지금은 장부에 종이컵 수를 기록해 두지 않았습니다.',false);
 check(today+' 지금은 장부에 종이컵 수를 기록해 두었습니다. 현재는 종이컵이 네 개입니다.',false,true);
 check(today+' 지금은 종이컵 재고를 전부 다 썼습니다.',false,true);
});

test('종이컵 재고를 다 쓰면 0개이고 그 수를 쓰거나 장부에 쓰면 수량 기록이다',()=>{
 const model='손님에게 음료 두 잔씩, 오늘 남은 종이컵은 세 개입니다.';
 const report='손님 한 명당 음료 두 잔, 오늘 남은 종이컵은 세 개밖에 남아 있지 않습니다. 지금은 ';
 function check(ending,sure,numbers=false){
  const r=judgeLine({line:model,to:'staff',keys:[]},{transcript:report+ending});
  assert.deepEqual([r.verdict,r.sure,r.checks.numbers],['pass',sure,numbers],ending);
 }
 for(const target of ['종이컵 재고를','종이컵 잔량을','종이컵 수량을','장부에 적힌 종이컵 재고를']){
  check(target+' 다 썼습니다.',false,true);
 }
 check('그 수를 다 썼습니다.',true);
 check('종이컵 숫자를 전부 썼습니다.',true);
 check('기록지에 종이컵 재고를 다 썼습니다.',true);
 check('종이컵 재고를 장부에 다 썼습니다.',true);
 check('종이컵 재고를 적었습니다.',true);
 check('음료 재고를 다 썼습니다.',true);
});

test('오늘 확인한 재고 수를 동료에게 전달하는 행위는 오늘의 확인값을 바꾸지 않는다',()=>{
 const model='손님에게 음료 두 잔씩, 오늘 남은 종이컵은 세 개입니다.';
 const today='손님 한 명당 음료 두 잔, 오늘 남은 종이컵은 세 개밖에 남아 있지 않습니다.';
 const yesterday=today.replace('오늘 남은','어제 남은').replace('않습니다','않았습니다');
 function check(answer,sure,numbers=false){
  const r=judgeLine({line:model,to:'staff',keys:[]},{transcript:answer});
  assert.deepEqual([r.verdict,r.sure,r.checks.numbers],['pass',sure,numbers],answer);
 }
 check(today+' 지금은 동료에게 종이컵 수를 알려 줬습니다.',true);
 check(today+' 지금은 종이컵 수를 동료에게 전했습니다.',true);
 check(yesterday+' 지금은 동료에게 종이컵 수를 알려 줬습니다.',false);
 check(yesterday+' 지금은 재고가 미정입니다. 오늘도 그대로입니다.',false);
 check(today+' 지금은 동료에게 종이컵 수를 모른다고 알려 줬습니다.',false);
 check(today.replace('세 개','네 개')+' 지금은 동료에게 종이컵 수를 알려 줬습니다.',false,true);
});

test('단순한 재고 유지는 직전 수량을 가리키고 날짜를 명시해야 해당 날짜의 수량을 쓴다',()=>{
 const model='손님에게 음료 두 잔씩, 오늘 남은 종이컵은 세 개입니다.';
 const previous='손님 한 명당 음료 두 잔, 어제 남은 종이컵은 세 개밖에 남아 있지 않았습니다.';
 const unclear=previous+' 지금은 정확한 종이컵 수를 모릅니다.';
 function check(answer,sure,numbers=false){
  const r=judgeLine({line:model,to:'staff',keys:[]},{transcript:answer});
  assert.deepEqual([r.verdict,r.sure,r.checks.numbers],['pass',sure,numbers],answer);
 }
 check(unclear+' 오늘도 그대로입니다.',false);
 check(unclear+' 오늘도 그 수량을 유지합니다.',false);
 check(unclear+' 오늘은 어제와 같습니다.',true);
 check(unclear+' 오늘은 어제와 같은 세 개입니다.',true);
 check(unclear.replace('세 개밖에','네 개밖에')+' 오늘은 어제와 같습니다.',false,true);
 check(unclear+' 지금은 종이컵이 세 개입니다. 오늘도 그대로입니다.',true);
 const current=previous.replace('어제','오늘').replace('않았습니다','않습니다');
 const recorded=current+' 지금은 장부에 종이컵 수를 기록했습니다.';
 check(recorded,true);
 check(previous+' 지금은 장부에 종이컵 수를 기록했습니다.',false);
 for(const manner of ['그대로','다시 정확히','직접 꼼꼼하게']){
  const entry=' 지금은 장부에 종이컵 수를 '+manner+' 기록했습니다.';
  check(current+entry,true);
  check(previous+entry,false);
  check(current.replace('세 개밖에','네 개밖에')+entry,false,true);
 }
 check(current+' 지금은 장부에 종이컵 수를 모른다고 기록했습니다.',false);
 check(recorded+' 지금은 종이컵 수를 모릅니다.',false);
 check(recorded+' 종이컵을 전부 폐기했습니다.',false,true);
 check(recorded+' 지금은 종이컵이 네 개입니다.',false,true);
 check(current+' 지금은 장부에 종이컵 수를 기록했지만 현재는 종이컵을 다 썼습니다.',false,true);
 check(previous+' 오늘도 그대로입니다.',true);
 check(previous+' 지금은 종이컵을 전부 다 썼습니다. 오늘도 그대로입니다.',false,true);
});

test('재고를 확인한 행위와 현재 수량을 밝힌 답을 구별한다',()=>{
 const model='손님에게 음료 두 잔씩, 오늘 남은 종이컵은 세 개입니다.';
 const previous='손님 한 명당 음료 두 잔, 어제 남은 종이컵은 세 개밖에 남아 있지 않았습니다.';
 function check(line,answer,sure,numbers=false){
  const r=judgeLine({line,to:'staff',keys:[]},{transcript:answer});
  assert.deepEqual([r.verdict,r.sure,r.checks.numbers],['pass',sure,numbers],answer);
 }
 for(const action of ['종이컵 재고를 확인했습니다.','종이컵 재고를 확인했습니다. 몇 개 남았는지 모릅니다.','종이컵의 수량을 점검했습니다.','세어 봤습니다.']){
  check(model,previous+' 지금은 '+action,false);
 }
 for(const result of ['오늘도 그대로입니다.','지금은 어제와 같은 세 개입니다.','현재는 종이컵이 세 개입니다.']){
  check(model,previous+' '+result,true);
 }
 check(model,previous+' 지금은 어제와 같은 네 개입니다.',false,true);
 check(model,previous+' 지금은 종이컵 재고를 확인했습니다. 오늘도 종이컵은 세 개입니다.',true);
 const basic=model.replace('오늘 ',''),undated=previous.replace('어제 ','');
 check(basic,undated+' 지금은 정확한 종이컵 수를 모릅니다.',false);
 check(basic,undated+' 지금은 정확한 쿠폰 수를 모릅니다.',true);
 check(basic,undated+' 지금은 남은 시간을 확인했습니다.',true);
});

test('재고는 요구된 시점의 마지막 확인값으로 대조하고 다른 품목은 따로 센다',()=>{
 const model='손님에게 음료 두 잔씩, 오늘 남은 종이컵은 세 개입니다.';
 const previous='손님 한 명당 음료 두 잔, 어제 남은 종이컵은 세 개밖에 남아 있지 않았습니다.';
 function check(line,answer,sure,numbers=false){
  const r=judgeLine({line,to:'staff',keys:[]},{transcript:answer});
  assert.deepEqual([r.verdict,r.sure,r.checks.numbers],['pass',sure,numbers],answer);
 }
 for(const present of ['오늘도 종이컵은 세 개입니다','지금도 세 개입니다','오늘도 그 수량을 유지합니다','지금도 그대로입니다']){
  check(model,previous+' '+present+'.',true);
 }
 check(model,previous.replace('세 개','다섯 개')+' 오늘도 종이컵은 세 개입니다.',true);
 check(model,previous+' 오늘도 종이컵은 네 개입니다.',false,true);
 check(model,previous.replace('두 잔','세 잔')+' 오늘도 종이컵은 세 개입니다.',false,true);
 const base=model.replace('오늘 ',''),old=previous.replace('어제 ','');
 check(base,old+' 지금은 종이컵을 전부 다 썼습니다.',false,true);
 check(base,old+' 지금은 남은 종이컵이 몇 개인지 모릅니다.',false);
 check(base,old+' 지금은 남은 쿠폰의 수를 모릅니다.',true);
 check(base,old+' 지금은 쿠폰을 전부 다 썼습니다.',true);
 check(model,previous+' 지금은 종이컵 수량을 모릅니다. 오늘은 종이컵이 세 개입니다.',true);
});

test('재고를 언제 확인했는지와 나중에 남은 수량을 대조한다',()=>{
 const base='손님에게 음료 두 잔씩, 남은 종이컵은 세 개입니다.';
 const today=base.replace('남은 종이컵','오늘 남은 종이컵');
 const stock='손님 한 명당 음료 두 잔, 남은 종이컵은 세 개밖에 남아 있지 않았';
 function check(line,answer,sure,numbers=false){
  const r=judgeLine({line,to:'staff',keys:[]},{transcript:answer});
  assert.deepEqual([r.verdict,r.sure,r.checks.numbers],['pass',sure,numbers],answer);
 }
 check(base,stock+'습니다.',true);
 check(stock+'습니다.',base,true);
 const yesterday=(stock+'습니다.').replace('남은 종이컵','어제 남은 종이컵');
 check(today,yesterday,false);
 check(yesterday,today,false);
 for(const state of ['다 썼습니다','전량 소진됐습니다','종이컵을 전부 사용했습니다','남은 게 없습니다','0개입니다']){
  check(base,stock+'지만 지금은 '+state+'.',false,true);
 }
 check(base,stock+'지만 지금은 그 수량을 철회합니다.',false);
 check(base,stock+'지만 지금은 쿠폰을 다 썼습니다.',true);
 check(base,stock+'고 쿠폰도 있었지만 지금은 다 썼습니다.',true);
 check(base,stock+'지만 지금은 다 확인했습니다.',true);
});

test('한정한 재고와 인당 지급 수량에서 상태 보조 용언의 부정만 흡수한다',()=>{
 const base='손님에게 음료 두 잔씩, 남은 종이컵은 세 개입니다.';
 const limited='손님 한 명당 음료 두 잔, 남은 종이컵은 세 개밖에 남아 있지 않습니다.';
 const team=limited.replace('손님 한 명당','한 팀당');
 const examples=[
  ['서술과 재고 한정',base,limited,true],
  ['재고 한정과 서술',limited,base,true],
  ['붙인 보조 용언',base,limited.replace('남아 있지','남아있지'),true],
  ['보조사',base,limited.replace('있지','있지는'),true],
  ['줄인 보조사',base,limited.replace('있지 않습니다','있진 않아요'),true],
  ['남아 있던 재고',base,limited.replace('않습니다','않았습니다'),true],
  ['짧은 부정',base,limited.replace('남아 있지 않습니다','안 남아 있습니다'),true],
  ['한정어뿐',limited,base.replace('세 개입니다','세 개뿐입니다'),true],
  ['다른 음료 수',base,limited.replace('두 잔','세 잔'),false],
  ['다른 재고 수',base,limited.replace('세 개','네 개'),false],
  ['다른 재고 단위',base,limited.replace('세 개','세 장'),false],
  ['배분 대상은 한 팀',base,team,false],
  ['배분 대상 역방향',team,base,false],
  ['남은 컵의 1인당 배분',limited,'손님에게 음료 두 잔씩, 종이컵 세 개씩 드리겠습니다.',false],
  ['재고를 언급하지 않음',limited,'손님에게 음료 두 잔씩 드립니다.','held'],
  ['별도의 부정',base,limited+' 빈 좌석은 남아 있지 않습니다.','held'],
  ['한 절에서 별도의 부정',base,limited.replace('않습니다.','않고 다른 자리는 없습니다.'),'held'],
  ['잔량과 다른 행위',base,limited.replace('남아 있지 않습니다','남기지 않았습니다'),false],
  ['한정 수 없이 재고를 부정',base,'손님에게 음료 두 잔씩 드립니다. 남은 종이컵은 없습니다.','held']
 ];
 for(const [label,line,answer,correct] of examples){
  const result=say({line,to:'staff',keys:[],minSyllables:1},answer);
  assert.equal(result.verdict,'pass',label);
  assert.equal(result.sure,correct===true,label);
  assert.equal(result.checks.numbers,correct===false,label);
 }
});

test('품목별 수량을 정정한 뒤 새로 밝힌 수와 수령인 범위를 대조한다',()=>{
 const model='학생 한 명당 공책 두 권, 교재 두 권을 드립니다.';
 const prefix='각 학생에게 공책과 교재를 ';
 const shared=prefix+'각각 두 권씩 드립니다.';
 const total=prefix+'총 두 권씩 드립니다.';
 const change=prefix+'각각 두 권씩이 아니라 총 두 권씩 드립니다.';
 const restored=prefix+'각각 세 권씩이 아니라 두 권씩 드립니다.';
 const restated=prefix+'각각 두 권씩이 아니라 각각 세 권씩 드립니다.';
 const rows=[
  ['개별 두 권의 대체 총합',model,change,false],['개별 두 권의 대체 총합 역순',change,model,false],
  ['합쳐서 두 권',model,change.replace('총','합쳐서'),false],
  ['실제 총합의 모델',total,change,true],['실제 총합 역순',change,total,true],
  ['다른 합계',total,change.replace('총 두 권','총 세 권'),false],
  ['개별 수량 정정',model,restored,true],['개별 수량 정정 역순',restored,model,true],
  ['개별 수량 다른 값',model,restated,false],['개별 수량 다른 값 역순',restated,model,false],
  ['같은 수의 재확정',model,restored.replace('세 권씩이','두 권씩이'),true],
  ['각 품목의 수를 철회하고 나열',model,prefix+'각각 세 권씩이 아니라 공책 두 권씩, 교재 두 권씩 드립니다.',true],
  ['철회만 함',model,prefix+'각각 두 권씩이 아닙니다.','held'],
  ['다른 행위의 뒷 부정',model,restored+' 남은 자리는 없습니다.','held'],
  ['다른 수령인',model,restored.replace('각 학생에게','각 팀에게'),false],
  ['총합을 다시 언급',total,change.replace('총 두 권','합계 두 권'),true],
  ['합계의 뜻',model,change.replace('총 두 권','합계 두 권'),false],
  ['음료와 별개로 남은 재고',shared,shared+' 남은 재고는 없습니다.','held'],
  ['아무 수량도 제시하지 않음',model,'각 학생에게 공책과 교재를 드립니다.','held'],
  ['직접 밝힌 총량과 품목당 수량',model,total,false],['직접 밝힌 총량과 품목당 수량 역순',total,model,false],
 ];
 for(const whom of ['모두에게','전원에게','여러분께','모든 학생에게','학생 모두에게']){
  const said=whom+' 공책과 교재를 각각 두 권씩 드립니다.';
  const bare=said.replace('두 권씩','두 권');
  rows.push([whom+' 모호함',said,bare,'held'],[whom+' 모호함 역순',bare,said,'held'],[whom+' 같은 수와 대상',said,said,true],[whom+' 다른 값',said,bare.replace('두 권','세 권'),false]);
 }
 for(const [label,line,answer,correct] of rows){
  const result=say({line,to:'staff',keys:[],minSyllables:1},answer);
  assert.deepEqual([result.verdict,result.sure,result.checks.numbers],['pass',correct===true,correct===false],label);
 }
});

test('나눠 줄 품목, 남은 재고와 각각 주문한 두 품목에서 실제 수량을 확인한다',()=>{
 const gift='학생에게 공책 두 권씩, 여분의 쿠폰 세 장씩 드리겠습니다.';
 const list='학생 한 명당 나눠 줄 물품은 공책 두 권, 여분의 쿠폰 세 장입니다.';
 const stock='손님에게 음료 두 잔씩, 남은 종이컵은 세 개입니다.';
 const remaining='손님 한 명당 음료 두 잔, 남은 종이컵은 세 개밖에 안 남았습니다.';
 const order='커피 두 잔, 차 두 잔을 주문했습니다.';
 const both='커피와 차는 각각 두 잔을 주문했습니다.';
 const examples=[
  [gift,list,true],[list,gift,true],[gift,list.replace('나눠 줄','나누어 드리는'),true],
  [list,gift.replace('세 장','네 장'),false],
  [list,'학생에게 공책 두 권씩 드리겠습니다. 여분의 쿠폰은 총 세 장입니다.',false],
  [list,'학생에게 공책과 여분의 쿠폰을 드리겠습니다.','held'],
  [stock,remaining,true],[remaining,stock,true],[stock,remaining.replace('밖에 안','밖에는 안'),true],
  [stock,remaining.replace('세 개밖에','네 개밖에'),false],
  [remaining,'손님에게 음료 두 잔씩, 남은 종이컵은 세 개씩 드립니다.',false],
  [stock,'손님에게 음료 두 잔씩 드립니다. 남은 종이컵은 없습니다.','held'],
  [stock,remaining+' 시식 자리는 없습니다.','held'],
  [order,both,true],[both,order,true],[order,both.replace('두 잔','세 잔'),false],
  [order,'커피 두 잔을 주문했습니다.','held'],[both,'차 두 잔을 주문했습니다.','held'],
  [order,both+' 시식 자리는 없습니다.','held']
 ];
 for(const [line,answer,correct] of examples){
  const result=say({line,to:'staff',keys:[]},answer);
  assert.equal(result.verdict,'pass',answer);
  assert.equal(result.sure,correct===true,answer);
  assert.equal(result.checks.numbers,correct===false,answer);
 }
});

test('지급될 물품의 범위와 실제 남은 수량을 확인한다',()=>{
 const groups=[
  ["학생 한 명당 지급될 물품은 공책 두 권, 여분의 쿠폰 세 장입니다.",[
   ["학생에게 공책 두 권씩, 여분의 쿠폰 세 장씩 드리겠습니다.",true],
   ["학생에게 공책 두 권씩, 여분의 쿠폰 네 장씩 드리겠습니다.",false],
   ["학생에게 공책과 여분의 쿠폰을 드리겠습니다.","held"],
   ["학생에게 공책 두 권씩 드리겠습니다. 여분의 쿠폰은 총 세 장입니다.",false],
  ]],
  ["학생에게 공책 두 권씩, 여분의 쿠폰 세 장씩 드리겠습니다.",[
   ["학생 한 명당 지급될 물품은 공책 두 권, 여분의 쿠폰 세 장입니다.",true],
  ]],
  ["학생 한 명당 드릴 물품은 공책 두 권, 여분의 쿠폰 세 장입니다.",[
   ["학생에게 공책 두 권씩, 여분의 쿠폰 세 장씩 드리겠습니다.",true],
  ]],
  ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",[
   ["참가자는 예외 없이 각자 커피 두 잔, 차 세 잔을 받습니다.",true],
   ["참가자는 예외 없이 각자 커피 네 잔, 차 세 잔을 받습니다.",false],
   ["참가자는 예외 없이 각자 커피와 차를 받습니다.","held"],
   ["각 조는 예외 없이 각자 커피 두 잔, 차 세 잔을 받습니다.",false],
  ]],
  ["참가자는 예외 없이 각자 커피 두 잔, 차 세 잔을 받습니다.",[
   ["참가자 한 명당 커피 두 잔, 차 세 잔을 드립니다.",true],
  ]],
  ["손님 한 명당 음료 두 잔, 남은 종이컵은 세 개밖에 없습니다.",[
   ["손님에게 음료 두 잔씩, 남은 종이컵은 세 개입니다.",true],
   ["손님에게 음료 두 잔씩, 남은 종이컵은 네 개입니다.",false],
   ["손님에게 음료 두 잔씩, 남은 종이컵은 세 개씩입니다.",false],
   ["손님에게 음료 두 잔씩 드립니다. 남은 종이컵은 없습니다.","held"],
   ["손님에게 음료를 드립니다. 남은 종이컵도 있습니다.","held"],
   ["손님에게 음료 두 잔씩, 남은 종이컵은 세 개입니다. 시식 자리는 없습니다.","held"],
  ]],
  ["손님에게 음료 두 잔씩, 남은 종이컵은 세 개입니다.",[
   ["손님 한 명당 음료 두 잔, 남은 종이컵은 세 개밖에 없습니다.",true],
  ]],
  ["남은 종이컵은 세 개밖에 없습니다.",[
   ["남은 종이컵은 세 개입니다.",true],
  ]],
  ["남은 종이컵은 세 개입니다.",[
   ["남은 종이컵은 세 개밖에 없습니다.",true],
   ["남은 종이컵은 세 개밖에는 없어요.",true],
  ]],
  ["성인 한 명당 사과 두 개, 어린이에게는 배 한 개씩 줍니다.",[
   ["예외 없이 각자 사과 두 개, 배 한 개를 받습니다.",false],
  ]]
 ];
 for(const [line,cases] of groups){
  for(const [answer,correct] of cases){
   const result=say({line,to:'staff',keys:[]},answer);
   assert.equal(result.verdict,'pass',answer);
   assert.equal(result.sure,correct===true,answer);
   assert.equal(result.checks.numbers,correct===false,answer);
  }
 }
});

test('재고의 긴 부정과 각 품목에 적용하는 씩을 구분한다',()=>{
 const stock='손님에게 음료 두 잔씩, 남은 종이컵은 세 개입니다.';
 const limited='손님 한 명당 음료 두 잔, 남은 종이컵은 세 개밖에 남지 않았습니다.';
 const order='커피 두 잔, 차 두 잔을 주문했습니다.';
 const both='커피와 차는 각각 두 잔씩 주문했습니다.';
 const fruit='민수에게 사과 한 개, 배 한 개를 드립니다.';
 const eachFruit='민수에게 사과와 배를 각각 한 개씩 드립니다.';
 const person='손님 한 명당 커피 두 잔, 차 두 잔을 드립니다.';
 const personEach='손님 한 명당 커피와 차를 각각 두 잔씩 드립니다.';
 const rows=[
  ['남다 긴 부정',stock,limited,true],['남다 긴 부정 역방향',limited,stock,true],
  ['밖에는',stock,limited.replace('밖에','밖에는'),true],['부정 해요체',stock,limited.replace('않았습니다','않아요'),true],
  ['음료 수 오류',stock,limited.replace('두 잔','한 잔'),false],['컵 수 오류',stock,limited.replace('세 개','네 개'),false],
  ['수량 누락',stock,'손님에게 음료 두 잔씩 드렸습니다. 남은 종이컵은 없습니다.','held'],
  ['뒤에 다른 부정',stock,limited+' 다른 자리는 없습니다.','held'],
  ['남기다의 실제 부정',stock,limited.replace('남지 않았습니다','남기지 않았습니다'),false],
  ['같은 품목당 주문 수',order,both,true],['품목당 주문 역방향',both,order,true],
  ['목적격 품목',order,both.replace('차는','차를'),true],['명시한 수령인과 품목별 수',fruit,eachFruit,true],
  ['수령인과 품목별 수 역방향',eachFruit,fruit,true],['과일 수 오류',fruit,eachFruit.replace('한 개','두 개'),false],
  ['한 품목의 수 오류',eachFruit,fruit.replace('배 한 개','배 두 개'),false],['단위 오류',order,both.replace('두 잔','두 개'),false],
  ['품목 목록 합계',order,'커피와 차를 총 두 잔 주문했습니다.','held'],
  ['다른 총합',order,'커피와 차를 총 여섯 잔 주문했습니다.',false],
  ['한 가지 누락',both,'차 두 잔을 주문했습니다.','held'],
  ['각각과 뒤 부정',order,both+' 빈 자리는 없습니다.','held'],
  ['실제 사람당 양',person,personEach,true],['사람당 양 역방향',personEach,person,true],
  ['사람당 양을 총량으로',personEach,'커피 두 잔, 차 두 잔을 드립니다.',false],
  ['총량을 사람당 양으로',order,personEach,false],
 ];
 for(const [label,line,answer,correct] of rows){
  const result=say({line,to:'staff',keys:[]},answer);
  assert.equal(result.verdict,'pass',label);
  assert.equal(result.sure,correct===true,label);
  assert.equal(result.checks.numbers,correct===false,label);
 }
});

test('같은 품목별 수량을 한 번 말해도 수령인 한 명에게 주는 몫을 대조한다',()=>{
 const model='학생 한 명당 공책 두 권, 교재 두 권을 드립니다.';
 const items='공책과 교재를 각각 두 권씩 드립니다.';
 for(const group of ['학생 세 명에게','학생 두 분께','세 학생에게','학생들에게']){
  const line=group+' '+items,answer=line.replace('두 권씩','두 권');
  for(const [model,heard] of [[line,answer],[answer,line]]){
   const result=say({line:model,to:'staff',keys:[]},heard);
   assert.deepEqual([result.verdict,result.sure,result.checks.numbers],['pass',false,false],heard);
  }
 }
 for(const person of ['각 학생에게','학생 개개인에게','학생에게','학생들에게']){
  const joined=person+' '+items, separate=person+' 공책 두 권씩, 교재 두 권씩 드립니다.';
  for(const [line,answer,correct] of [
   [model,joined,true],[joined,model,true],[separate,joined,true],[joined,separate,true],
   [joined,person+' 교재 두 권씩 드립니다.','held'],
   [model,joined.replace('두 권','세 권'),false],[model,joined.replace('두 권','두 장'),false],
   [model,'각 팀에게 '+items,false],[model,items,false],
  ]){
   const result=say({line,to:'staff',keys:[]},answer);
   assert.deepEqual([result.verdict,result.sure,result.checks.numbers],['pass',correct===true,correct===false],answer);
  }
 }
});

test('병렬 품목을 30번 이어 말해도 바로 판정하고, 이랑과 랑으로 묶은 수량은 그대로 읽는다',()=>{
 const spec={line:'사과 3개를 주세요.',to:'staff',keys:[]};
 say(spec,'각 형이랑 사과 3개');
 for(const heard of ['각 '+'형이랑 '.repeat(30)+'사과 3개','각 '+'형이랑 '.repeat(250)+'사과 3개']){
  const start=performance.now();
  say(spec,heard);
  const took=performance.now()-start;
  if(heard.length<200)assert.ok(took<50,took+'ms');
  else assert.ok(took<1000,took+'ms');
 }
 for(const word of ['빵이랑','우유랑','빵과','우유와','빵하고','빵 및']){
  const line=word+' 사과를 각각 두 개씩 주세요.';
  assert.equal(say({line,to:'staff',keys:[]},line).checks.numbers,false,line);
  assert.equal(say({line,to:'staff',keys:[]},line.replace('두 개','세 개')).checks.numbers,true,line);
 }
});

test('빈 입력(null)은 예외 없이 말이 없는 것으로 본다',()=>{
 for(const heard of [null,undefined,{}])assert.deepEqual(judgeLine(L1,heard),{status:'no_speech',verdict:null,note:null,sure:false,checks:null});
});

test('기준과 값에 중괄호 같은 정규식 글자가 있어도 글자 그대로 맞춘다',()=>{
 const pairs=[['가{반','두 개'],['나}반','세 개']];
 const line='가{반 두 개, 나}반 세 개를 준비합니다.';
 assert.equal(say({line,to:'staff',keys:[],orderedPairs:pairs},line).verdict,'pass');
});

test('소유자와 약속의 주어는 같은 절에서 찾고 조사와 띄어쓰기를 허용한다',()=>{
 const promise={line:'간식은 내가 살게요.',keys:[{word:'내가 살게요'},{word:'간식'}]};
 for(const transcript of ['제가 바로 간식을 살게요.','내가 간식 살 게요.','간식은 내가 꼭 살게요.']){
  assert.equal(say(promise,transcript).sure,true,transcript);
 }
 for(const transcript of ['간식은 네가 살래요?','내가 먹을게요. 간식은 네가 살게요.','간식은 내가 살래요?']){
  assert.equal(say(promise,transcript).sure,false,transcript);
 }
 const bag={line:'내 가방을 가져와요.',keys:[{word:'내 가방을'}]};
 for(const [transcript,sure] of [['제 가방은 가져와요.',true],['제가방을 가져와요.',true],['네 가방을 가져와요.',false],['언니 가방을 가져와요.',false]]){
  assert.equal(say(bag,transcript).sure,sure,transcript);
 }
});

test('다짐과 거절의 대상을 확인하고 명세가 허용한 변형과 다른 절의 과거형을 보존한다',()=>{
 const resolve={line:'이제 확인하겠습니다.',keys:[{word:'확인하겠습니다'}]};
 assert.equal(say(resolve,'이제 확인했습니다.').sure,false);
 assert.equal(say(resolve,'주소는 확인했습니다. 파일도 확인하겠습니다.').sure,true);
 const question={line:'제가 먼저 갈게요.',keys:[],variants:['제가 먼저 갈게요?']};
 assert.equal(say(question,question.variants[0]).sure,true);
 const wish={line:'신청하고 싶어요.',keys:[]};
 assert.equal(say(wish,'신청하기 싫어요.').sure,false);
 assert.equal(say(wish,'고기는 싫어요. 신청하고 싶어요.').sure,true);
 for(const [line,heard] of [['걱정 마세요.','걱정하지 마세요.'],['걱정하지 마세요.','걱정 마세요.'],
  ['걱정하지 마세요.','걱정마세요.'],['걱정 마세요.','걱정하지마세요.'],
  ['그거 말고 이거 주세요.','그거는 말고 이거 주세요.']]){
  assert.equal(say({line,keys:[],minSyllables:1},heard).sure,true,heard);
 }
});

test('연결어미를 합쇼체 물음과 구분하고, 다른 문장의 과거형으로 주말을 추정하지 않는다',()=>{
 for(const w of ['합니까','있습니까','아십니까'])assert.deepEqual(endingOf(w),{form:'formal',sure:true},w);
 for(const w of ['보이니까','먹으니까','크니까'])assert.notEqual(endingOf(w).form,'formal',w);
 const spec={line:'지난 주말에 친구를 만났어요.',free:true,keys:[{word:'지난 주말'},{word:'만났어요'}]};
 for(const [heard,sure] of [['주말에 친구를 만났어요.',true],['다음 주말에 친구를 만났어요.',false],
  ['주말에 만날 거예요. 어제도 만났어요.',false],['주말에 갈 곳을 고르려고 지난달에 친구를 만났어요.',false]]){
  assert.equal(say(spec,heard).sure,sure,heard);
 }
});

test('입력 상한까지 한 단어 또는 짧은 어절을 반복해도 대사 판정이 끝난다',()=>{
 const spec={line:'내 이름은 내가 쓸게요.',keys:[{word:'내 이름'},{word:'내가 쓸게요'}]};
 for(const phrase of ['가','내가 ','예약할 자리 ','이쪽 문으로 ','말고 ','네가 조금 늦으면 ','누가 누구에게 먹었냐고 물어봐. ']){
  const heard=phrase.repeat(Math.ceil(1200/phrase.length)).slice(0,1199)+'?';
  const start=performance.now();
  assert.equal(say(spec,heard).status,'ok');
  assert.ok(performance.now()-start<1000,phrase);
 }
});

// Claude 교차 검수 drama-judge-limits-20261206 P2 세 건(CA1 · CA2 · CA3).
test('CA1: 받침 있는 명사의 가운데 반말 서술격(유학생이야)도 대본의 높임 서술격과 대조한다',()=>{
 const intro={line:'저는 유학생이에요. 잘 부탁드립니다.',to:'professor',keys:[{word:'유학생'},{word:'잘 부탁드립니다'}]};
 const off=judgeLine(intro,{transcript:'저는 유학생이야 잘 부탁드립니다'});
 assert.equal(off.note?.kind,'ending');
 assert.equal(off.checks.ending.got,'plain');
 assert.equal(judgeLine(intro,{transcript:'저는 유학생이에요 잘 부탁드립니다'}).sure,true);
 // 받침 없는 명사(이야기야)는 기존대로 한 글자만 뗀 어간으로 잡는다.
 const story={line:'이것은 제 이야기입니다. 잘 들어 주세요.',to:'group',keys:[]};
 assert.equal(judgeLine(story,{transcript:'이것은 제 이야기야 잘 들어 주세요'}).note?.kind,'ending');
 // 부름말은 대본에 같은 서술격이 없으므로 말투 어긋남이 아니다.
 const call={line:'민수야, 같이 가자.',to:'friend',ending:['plain'],keys:[]};
 assert.notEqual(judgeLine(call,{transcript:'민수야 같이 가자'}).note?.kind,'ending');
});
test('CA2: 다짐을 허용 표현(확인할게요)으로 말하면 다른 절의 과거형을 봐주고, 과거형만이면 보류한다',()=>{
 const spec={line:'이제 확인하겠습니다.',to:'staff',keys:[{word:'확인하겠습니다',alts:['확인할게요']}]};
 const both=judgeLine(spec,{transcript:'주소는 확인했습니다. 파일도 확인할게요.'});
 assert.equal(both.checks.flipped,false);
 assert.equal(both.sure,true);
 const past=judgeLine(spec,{transcript:'주소는 확인했습니다.'});
 assert.equal(past.checks.flipped,true);
 assert.equal(past.sure,false);
});
test('CA3: 반말 금지와 여러 활용의 「-지 말-」을 부정으로 세고, 마시다 · 하지만 · 마지막은 세지 않는다',()=>{
 const flipped=(spec,t)=>judgeLine(spec,{transcript:t}).checks.flipped;
 const go={line:'같이 가.',to:'friend',ending:['plain'],keys:[]};
 assert.equal(flipped(go,'같이 가.'),false);
 assert.equal(flipped(go,'같이 가지 마.'),true);
 assert.equal(flipped(go,'같이 가지마'),true);
 const join={line:'같이 해요.',to:'friend',keys:[]};
 for(const t of ['같이 하지 맙시다.','같이 하지 말라고요.','같이 하지 마시고요.'])assert.equal(flipped(join,t),true,t);
 for(const line of ['커피 마시고 갈게요.','하지만 괜찮아요.','마지막으로 확인했어요.','가지마다 열매가 있어요.','어떻게 하는지 말씀해 주세요.']){
  const r=judgeLine({line,to:'friend',keys:[]},{transcript:line});
  assert.equal(r.checks.flipped,false,line);
  assert.equal(r.sure,true,line);
 }
 // 「걱정 마」와 「걱정하지 마」는 같은 금지다.
 assert.equal(flipped({line:'걱정 마세요.',to:'friend',keys:[]},'걱정하지 마세요.'),false);
 assert.equal(flipped({line:'걱정 마.',to:'friend',ending:['plain'],keys:[]},'걱정하지 마.'),false);
});

// ── 부르는 말(2026-12-08, WORLD 그룹 합류 설계 docs/WORLD_그룹합류_설계_20261207.md 5절 판정기 줄 · 7절 「부르는 말 판정」) ──
// 본보기 줄, 두 표, 문을 적은 예는 tests/fixtures/부르는말-본보기.mjs에 있다(talk 사본 시험이 같은 것을 돌린다). 대본에 기대지 않는다.
const 결과꼴=result=>result.verdict==='pass'?'pass':result.note?.kind??result.status;
const 칸명세=(calls,wrongCalls,callName='카린')=>({id:'x-call-table',line:calls.length?`${calls[0]}, 내일 3시에 갈게요.`:'내일 3시에 갈게요.',to:'senior',
 keys:[{word:'내일'},{word:'갈게요'}],calls,wrongCalls,callName,names:[callName]});
const 펼친칸=(id,door,addr,team)=>{const raw=원문명세(id);return expandCallCell(raw,{door,addr,team,name:이름[team][raw.상대]});};
const 칸이름=({door,addr,team})=>`${door} ${team} ${addr}`;

test('부르는 말: 규칙판은 call-rules-1, 여섯 호칭과 칸 여덟(문 둘과 addr · team 짝 넷)은 설계 3-5 표 그대로이고 talk 칸 항목 id는 줄 id 뒤 「:문.addr.team」이다',()=>{
 assert.equal(CALL_RULES,'call-rules-1');
 assert.deepEqual([...CALL_WORDS],[...여섯호칭]);
 assert.deepEqual(CALL_CELLS.map(칸이름),['idol rivet 언니','idol noctin 형','idol rivet 선배','idol noctin 선배','actor rivet 언니','actor noctin 형','actor rivet 선배','actor noctin 선배']);
 assert.deepEqual(CALL_CELLS.map(cell=>callCellId('s1e05-r2',cell)),['s1e05-r2:idol.eonni.rivet','s1e05-r2:idol.hyeong.noctin','s1e05-r2:idol.seonbae.rivet',
  's1e05-r2:idol.seonbae.noctin','s1e05-r2:actor.eonni.rivet','s1e05-r2:actor.hyeong.noctin','s1e05-r2:actor.seonbae.rivet','s1e05-r2:actor.seonbae.noctin']);
 // 언니는 늘 리벳, 형은 늘 녹틴이다. 표에 없는 칸은 id를 만들지 않는다.
 for(const cell of [{door:'idol',addr:'언니',team:'noctin'},{door:'actor',addr:'형',team:'rivet'},{door:'singer',addr:'선배',team:'rivet'},{door:'idol',addr:'선배님',team:'rivet'}])
  assert.throws(()=>callCellId('s1e05-r2',cell),TypeError,칸이름(cell));
});

test('부르는 말 첫 표(여섯 호칭 모두): 어절이 호칭 그대로, 호칭 뒤 조사 하나, 상대 이름 바로 뒤 호칭(뒤에 조사 하나까지)이면 세고 다른 말이 앞뒤에 붙으면 세지 않는다',()=>{
 for(const h of 여섯호칭){
  const 꼴=어절꼴(h);
  assert.ok(꼴.length>=조사.length+12,h);
  for(const [said,counted] of 꼴){
   assert.deepEqual(callCheck({calls:[h],wrongCalls:[],callName:'카린'},said).heard,counted?[h]:[],`받는 말 ${h}: ${said}`);
   // 같은 어절이 받지 않는 말이면 센 것만 틀린 호칭이다.
   assert.equal(callCheck({calls:[],wrongCalls:[h],callName:'카린'},said).note?.kind??null,counted?'call-wrong':null,`받지 않는 말 ${h}: ${said}`);
  }
 }
 // 이름이 붙은 꼴은 그 상대의 이름만 센다(다른 멤버의 이름이거나 상대 이름을 모르면 세지 않는다).
 assert.deepEqual(callCheck({calls:['언니'],wrongCalls:[],callName:'카린'},'루이언니, 내일 3시에 갈게요.').heard,[]);
 assert.deepEqual(callCheck({calls:['언니'],wrongCalls:[]},'카린언니, 내일 3시에 갈게요.').heard,[]);
 // 「선배님」은 「선배」에 「님」이 붙은 꼴이 아니다(님은 조사 목록에 없다). 두 호칭이 다 칸에 있으면 어절마다 긴 것으로 센다.
 assert.deepEqual(callCheck({calls:['선배'],wrongCalls:[]},'선배님, 선배님께서').heard,[]);
 assert.deepEqual(callCheck({calls:['선배','선배님'],wrongCalls:[]},'선배님, 선배, 선배님께서').heard,['선배님','선배','선배님']);
 // 띄어쓰기와 문장 부호로 나눈 어절을 받아 적은 차례대로 센다.
 assert.deepEqual(callCheck({calls:['언니'],wrongCalls:['형']},'「언니」!내일…형?').heard,['언니','형']);
 // 두 칸이 다 없는 명세는 검사하지 않는다.
 assert.equal(callCheck({line:'언니, 내일 3시에 갈게요.'},'형, 내일 3시에 갈게요.'),null);
 assert.equal(callCheck(null,'형'),null);
});

test('부르는 말 둘째 표(여섯 호칭과 세 칸 모두): 받는 말은 세면 다음 판정으로 가고 하나도 세지 않으면 호칭이 들리지 않음, 받지 않는 말은 세면 틀린 호칭(받는 말을 함께 불렀어도), 어느 쪽도 아닌 호칭은 판정에 영향이 없다',()=>{
 const cases=칸표경우();
 assert.equal(cases.length,여섯호칭.length*10);
 assert.deepEqual([...new Set(cases.map(c=>c[1]))],['받는 말','받지 않는 말','어느 쪽도 아님']);
 const checked=new Set();
 for(const [h,column,counted,calls,wrongCalls,said,want,compare] of cases){
  const spec=칸명세(calls,wrongCalls),label=`${h} · ${column} · ${counted?'셈':'세지 않음'}: ${said}`,key=JSON.stringify([calls,wrongCalls]);
  if(!checked.has(key)){checked.add(key);assert.deepEqual(checkSpec(spec),[],`명세 ${key}`);}
  const result=say(spec,said);
  assert.equal(결과꼴(result),want,label);
  assert.equal(result.checks.calls.heard.includes(h),counted&&column!=='어느 쪽도 아님',label);
  if(compare!==undefined){
   // 어느 쪽도 아닌 호칭을 뺀 글과 부르는 말 검사 결과가 같다.
   const base=say(spec,compare);
   assert.equal(결과꼴(result),결과꼴(base),`${label} — 「${compare}」와 같다`);
   assert.deepEqual(result.checks.calls,base.checks.calls,label);
  }
 }
});

test('부르는 말 문을 적은 예(설계 7절 전부와 장 A 완료 조건): 칸 펼치기로 편 학생 칸으로 판정하고, 같은 문장에서 호칭만 맞게 바꾼 답은 붙는다',()=>{
 for(const [id,door,addr,team,said,want] of 문예){
  const spec=펼친칸(id,door,addr,team),result=say(spec,said),label=`${id} ${door} ${team} ${addr}: ${said}`;
  assert.equal(결과꼴(result),want,label);
  if(want==='call-wrong'){
   assert.ok(spec.wrongCalls.includes(result.note.got),label);
   assert.equal(result.note.want,spec.calls[0]??null,label);
  }
  if(want==='call-unheard')assert.deepEqual(result.note,{kind:'call-unheard',want:spec.calls[0]},label);
 }
 // 틀린 호칭 노트는 들린 말과 받는 말을 함께 보인다(막내에게는 받는 말이 없다).
 assert.deepEqual(say(펼친칸('x-call-leader','idol','언니','rivet'),'형, 내일 3시에 갈게요').note,{kind:'call-wrong',got:'형',want:'언니'});
 assert.deepEqual(say(펼친칸('x-call-visual','actor','선배','noctin'),'선배님, 내일 대본을 읽어 올게요').note,{kind:'call-wrong',got:'선배님',want:'선배'});
 assert.deepEqual(say(펼친칸('x-call-maknae','idol','형','noctin'),'형, 우리 말 놓자').note,{kind:'call-wrong',got:'형',want:null});
 assert.deepEqual(say(펼친칸('x-call-leader','idol','언니','rivet'),'선배님, 내일 3시에 갈게요').note,{kind:'call-unheard',want:'언니'});
 // 두 노트는 끝맺음 노트보다 먼저다. 받아 적기가 호칭을 놓친 답도 노트를 받는다(짧은 열쇠말을 단정하지 않는 규칙의 예외).
 assert.equal(say(펼친칸('x-call-leader','idol','언니','rivet'),'형, 내일 3시에 갈게').note.kind,'call-wrong');
 assert.equal(say(펼친칸('x-call-leader','idol','언니','rivet'),'내일 3시에 갈게').note.kind,'call-unheard');
 assert.equal(say(펼친칸('x-call-leader','idol','언니','rivet'),'언니, 내일 3시에 갈게').note.kind,'ending');
});

test('부르는 말 칸 펼치기: 5화 리더 첫 답은 아이돌 문이 칸에 따라 「언니,」 「형,」 「선배,」로, 배우 문은 네 칸 모두 「선배님,」으로 시작하고, 막내 답에는 호칭이 없다(원문은 그대로, 표가 없으면 같은 명세)',()=>{
 const start={idol:{언니:'언니, ',형:'형, ',선배:'선배, '},actor:{언니:'선배님, ',형:'선배님, ',선배:'선배님, '}};
 for(const id of ['x-call-leader','x-call-greet']){
  const raw=원문명세(id),before=JSON.stringify(raw);
  for(const cell of CALL_CELLS){
   const spec=expandCallCell(raw,{...cell,name:이름[cell.team].리더}),label=`${id} ${칸이름(cell)}`;
   assert.ok(spec.line.startsWith(start[cell.door][cell.addr]),`${label}: ${spec.line}`);
   assert.equal(spec.line,raw.line.replace('{호칭}',spec.calls[0]),label);
   assert.equal('부르는말' in spec,false,label);
   assert.equal(spec.상대,'리더',label);
   assert.equal(spec.callName,이름[cell.team].리더,label);
   assert.ok(spec.names.includes(이름[cell.team].리더),label);
   assert.deepEqual(checkSpec(spec),[],label);
  }
  assert.equal(JSON.stringify(raw),before,'칸 펼치기는 원문을 고치지 않는다');
 }
 for(const cell of CALL_CELLS){
  const spec=펼친칸('x-call-maknae',cell.door,cell.addr,cell.team);
  assert.equal(spec.line,'그래, 우리 말 놓자.');
  assert.deepEqual([spec.calls,spec.wrongCalls],[[],[...여섯호칭]]);
  assert.equal(spec.callName,이름[cell.team].막내);
 }
 // 허용 변형의 호칭 자리도 같은 호칭으로 채운다.
 const withVariant={...원문명세('x-call-greet'),variants:['{호칭}, 앞으로 잘 부탁드려요.']};
 assert.deepEqual(expandCallCell(withVariant,{door:'idol',addr:'형',team:'noctin',name:'태혁'}).variants,['형, 앞으로 잘 부탁드려요.']);
 // 표가 없는 명세는 같은 명세를 돌려주고, 표에 없는 칸은 던진다. 이름을 주지 않으면 names와 callName을 더하지 않는다.
 assert.equal(expandCallCell(L1,{door:'idol',addr:'언니',team:'rivet',name:'카린'}),L1);
 assert.throws(()=>expandCallCell(원문명세('x-call-leader'),{door:'idol',addr:'언니',team:'noctin',name:'태혁'}),TypeError);
 assert.throws(()=>expandCallCell(원문명세('x-call-leader'),{}),TypeError);
 const nameless=expandCallCell(원문명세('x-call-leader'),{door:'idol',addr:'언니',team:'rivet'});
 assert.equal('callName' in nameless,false);
 assert.equal('names' in nameless,false);
});

test('부르는 말 checkSpec: 본보기 네 줄(호칭 자리 없는 막내 줄 포함)은 통과하고, 호칭 자리 · 표의 꼴 · 규칙판 · 상대 · 칸마다 편 명세가 어긋나면 문제로 낸다',()=>{
 for(const row of 본보기줄())assert.deepEqual(checkSpec(원문명세(row.id)),[],row.id);
 const leader=()=>원문명세('x-call-leader'),maknae=()=>원문명세('x-call-maknae');
 const 고친표=(spec,edit)=>{const table=structuredClone(spec.부르는말);edit(table);return {...spec,부르는말:table};};
 const rejects=[
  ['규칙판이 다름',{...leader(),부르는말:표(leader().부르는말.아이돌,leader().부르는말.배우,'call-rules-0')},/규칙판\(call-rules-0\)이 판정기의 규칙판\(call-rules-1\)과 다름/],
  ['규칙판이 없음',고친표(leader(),table=>{delete table.규칙판;}),/규칙판\(없음\)/],
  ['호칭 자리 없이 호칭을 글자로',{...leader(),line:'언니, 내일 3시에 갈게요.'},/호칭 자리\(\{호칭\}\)가 꼭 하나여야 함\(0개\)/],
  ['호칭 자리 둘',{...leader(),line:'{호칭}, {호칭}, 내일 3시에 갈게요.'},/꼭 하나여야 함\(2개\)/],
  ['호칭 자리가 맨 앞이 아님',{...leader(),line:'내일 {호칭}, 3시에 갈게요.'},/맨 앞에 두고 바로 뒤에 쉼표/],
  ['호칭 자리 뒤에 쉼표가 없음',{...leader(),line:'{호칭} 내일 3시에 갈게요.'},/맨 앞에 두고 바로 뒤에 쉼표/],
  ['호칭 자리 뒤에 조사',{...leader(),line:'{호칭}이, 내일 3시에 갈게요.'},/맨 앞에 두고 바로 뒤에 쉼표/],
  ['허용 변형에 호칭 자리 없음',{...leader(),variants:['내일 3시에 갈게요.']},/꼭 하나여야 함\(0개\): 내일 3시에 갈게요\./],
  ['막내 줄에 호칭 자리',{...maknae(),line:'{호칭}, 우리 말 놓자.'},/받는 말이 없는 줄\(막내\)에는 호칭 자리/],
  ['받는 말이 빈 칸과 있는 칸이 섞임',고친표(leader(),table=>{table.배우.noctin.형={calls:[],wrongCalls:[...여섯호칭]};}),/빈 칸과 있는 칸이 섞임/],
  ['받는 말과 받지 않는 말이 겹침',고친표(leader(),table=>{table.아이돌.rivet.언니.wrongCalls.push('언니');}),/아이돌 rivet 언니 칸: 받는 말과 받지 않는 말이 겹침: 언니/],
  ['칸이 빠짐',고친표(leader(),table=>{delete table.아이돌.noctin.형;}),/칸이 빠짐: 아이돌 noctin 형/],
  ['문이 빠짐',고친표(leader(),table=>{delete table.배우;}),/배우 문이 없음/],
  ['모르는 문',고친표(leader(),table=>{table.가수=table.아이돌;}),/모르는 문: 가수/],
  ['없는 칸',고친표(leader(),table=>{table.아이돌.rivet.형=table.아이돌.noctin.형;}),/없는 칸: 아이돌 rivet 형/],
  ['여섯 호칭 밖의 말',고친표(leader(),table=>{table.아이돌.rivet.언니.calls=['언니님'];}),/여섯 호칭/],
  ['상대가 둘',{...leader(),상대:['리더','비주얼']},/상대는 한 사람/],
  ['상대가 없음',(({상대:_,...rest})=>rest)(leader()),/상대는 한 사람/],
  ['허용 변형에 받지 않는 말',{...leader(),variants:['{호칭}, 형이랑 내일 3시에 갈게요.']},/아이돌 rivet 언니 칸: 받지 않는 말\(형\)이 모범 대사나 허용 변형에 있음/],
  ['막내 줄에 호칭',{...maknae(),line:'그래, 형도 우리 말 놓자.'},/받는 말이 없는 줄에 호칭\(형\)/],
  ['id 없음',(({id:_,...rest})=>rest)(leader()),/id 없음/],
  ['표가 문 꼴이 아님',{...leader(),부르는말:['call-rules-1']},/\{규칙판, 아이돌, 배우\} 꼴/],
 ];
 for(const [label,spec,pattern] of rejects){
  const problems=checkSpec(spec);
  assert.ok(problems.some(problem=>pattern.test(problem)),`${label}: ${problems.join(' | ')}`);
 }
 // 펼친 명세도 바로 본다: 받는 말의 첫 호칭이 한 어절이 아니거나, 호칭 자리가 남거나, 두 칸이 여섯 호칭에서 고른 목록이 아니거나, 받지 않는 말이 있으면 문제다.
 const cell=펼친칸('x-call-leader','idol','언니','rivet');
 assert.deepEqual(checkSpec(cell),[]);
 for(const [label,spec,pattern] of [
  ['첫 호칭이 한 어절이 아님',{...cell,line:'언니가, 내일 3시에 갈게요.'},/첫 호칭\(언니\)이 한 어절로 없음/],
  ['호칭 자리가 남음',{...cell,line:'{호칭}, 내일 3시에 갈게요.'},/채워지지 않음/],
  ['받는 말이 목록이 아님',{...cell,calls:'언니'},/여섯 호칭/],
  ['같은 호칭을 두 번',{...cell,wrongCalls:['형','형']},/여섯 호칭/],
  ['받지 않는 말이 모범 대사에',{...cell,line:'언니, 형이랑 내일 3시에 갈게요.'},/받지 않는 말\(형\)/],
 ]){
  const problems=checkSpec(spec);
  assert.ok(problems.some(problem=>pattern.test(problem)),`${label}: ${problems.join(' | ')}`);
 }
});

test('부르는 말 checkSpec(GA2): 표의 칸마다 calls와 wrongCalls 목록이 둘 다 있어야 한다. 빈 목록은 되고, 빠지거나 목록이 아니면 문제로 내며 칸 펼치기는 던진다',()=>{
 const 문키={idol:'아이돌',actor:'배우'};
 const 고친표=(spec,edit)=>{const table=structuredClone(spec.부르는말);edit(table);return {...spec,부르는말:table};};
 const 둘다있어야=/calls와 wrongCalls 목록이 둘 다 있어야 함/;
 for(const id of ['x-call-leader','x-call-maknae']){
  const raw=원문명세(id);
  assert.deepEqual(checkSpec(raw),[],id);
  for(const cell of CALL_CELLS)for(const key of ['calls','wrongCalls'])for(const [꼴,bad] of [['빠짐',undefined],['글자','언니'],['null',null],['객체',{0:'언니'}]]){
   const label=`${id} ${칸이름(cell)} ${key} ${꼴}`;
   const spec=고친표(raw,table=>{const 칸=table[문키[cell.door]][cell.team][cell.addr];if(bad===undefined)delete 칸[key];else 칸[key]=bad;});
   const problems=checkSpec(spec);
   assert.ok(problems.some(problem=>둘다있어야.test(problem)&&problem.endsWith(`${문키[cell.door]} ${cell.team} ${cell.addr}`)),`${label}: ${problems.join(' | ')}`);
   assert.throws(()=>expandCallCell(spec,{...cell,name:'카린'}),{name:'TypeError',message:둘다있어야},label);
  }
 }
 // 검수 예: 막내 줄의 아이돌 noctin 형 칸에서 wrongCalls만 빼면 빈 목록으로 바뀌어 「형, 우리 말 놓자」가 틀린 호칭 노트를 받지 못했다
 const maknae=원문명세('x-call-maknae');
 const noWrong=고친표(maknae,table=>{delete table.아이돌.noctin.형.wrongCalls;});
 assert.ok(checkSpec(noWrong).some(problem=>둘다있어야.test(problem)),'wrongCalls가 빠진 막내 칸');
 assert.throws(()=>expandCallCell(noWrong,{door:'idol',addr:'형',team:'noctin',name:'태혁'}),TypeError);
 assert.deepEqual(say(펼친칸('x-call-maknae','idol','형','noctin'),'형, 우리 말 놓자').note,{kind:'call-wrong',got:'형',want:null});
 // 칸 하나가 목록 대신 배열 자체면 칸 꼴이 아니다
 const arrayCell=고친표(maknae,table=>{table.배우.rivet.선배=[];});
 assert.ok(checkSpec(arrayCell).some(problem=>둘다있어야.test(problem)),'배열인 칸');
 // 빈 목록은 칸 꼴로는 된다(칸 펼치기가 던지지 않는다). 막내 칸의 받지 않는 말이 비면 원칙 표 대조가 문제로 낸다(핵심 재검수 GA2)
 const bothEmpty=고친표(maknae,table=>{table.아이돌.rivet.언니={calls:[],wrongCalls:[]};});
 assert.ok(!checkSpec(bothEmpty).some(problem=>둘다있어야.test(problem)));
 assert.ok(checkSpec(bothEmpty).some(problem=>/원칙 표/.test(problem)&&problem.endsWith('아이돌 rivet 언니')));
 assert.deepEqual([expandCallCell(bothEmpty,{door:'idol',addr:'언니',team:'rivet'}).calls,expandCallCell(bothEmpty,{door:'idol',addr:'언니',team:'rivet'}).wrongCalls],[[],[]]);
});

test('부르는 말 checkSpec(핵심 재검수 GA2): 표의 칸은 설계 3-5 원칙 표(call-rules-1)의 그 상대 줄과 같아야 한다. 호칭 하나를 빼거나 더하거나 첫 호칭을 바꾸면 문제다',()=>{
 const 문키={idol:'아이돌',actor:'배우'};
 const 고친표=(spec,edit)=>{const table=structuredClone(spec.부르는말);edit(table);return {...spec,부르는말:table};};
 const 원칙=/원칙 표\(call-rules-1/;
 // 본보기 네 줄(아이돌 손위, 배우 첫 답, 배우 편한 뒤, 막내)은 원칙 표 그대로다
 for(const row of 본보기줄())assert.deepEqual(checkSpec(원문명세(row.id)),[],row.id);
 // 검수 예: 막내 줄 아이돌 noctin 형 칸의 받지 않는 말에서 「형」만 빼면 「형, 우리 말 놓자」가 틀린 호칭 노트를 받지 못한다
 const maknae=원문명세('x-call-maknae');
 const noHyeong=고친표(maknae,table=>{table.아이돌.noctin.형.wrongCalls=table.아이돌.noctin.형.wrongCalls.filter(word=>word!=='형');});
 assert.deepEqual(checkSpec(noHyeong).filter(problem=>원칙.test(problem)).map(problem=>problem.split(': ').at(-1)),['아이돌 noctin 형']);
 // 칸마다 받지 않는 말 하나를 빼거나, 원칙에 없는 호칭을 더하거나, 받는 말 차례를 바꾸면 그 칸이 걸린다
 for(const id of ['x-call-leader','x-call-visual','x-call-maknae'])for(const cell of CALL_CELLS){
  const where=`${문키[cell.door]} ${cell.team} ${cell.addr}`;
  const raw=원문명세(id),now=raw.부르는말[문키[cell.door]][cell.team][cell.addr];
  const edits=[['받지 않는 말 하나 뺌',칸=>{칸.wrongCalls=칸.wrongCalls.slice(1);}]];
  const extra=여섯호칭.find(word=>!now.calls.includes(word)&&!now.wrongCalls.includes(word));
  if(extra)edits.push(['원칙에 없는 받지 않는 말 더함',칸=>{칸.wrongCalls=[...칸.wrongCalls,extra];}]);
  if(now.calls.length>1)edits.push(['받는 말 차례 바꿈',칸=>{칸.calls=[...칸.calls].reverse();}]);
  for(const [what,edit] of edits){
   const problems=checkSpec(고친표(raw,table=>edit(table[문키[cell.door]][cell.team][cell.addr])));
   assert.ok(problems.some(problem=>원칙.test(problem)&&problem.endsWith(where)),`${id} ${where} ${what}: ${problems.join(' | ')}`);
  }
 }
 // 배우 문의 리더 줄은 때가 정한 원칙 하나만 되고(1209-2 GA6), 비주얼 줄은 첫 답 줄이 안 된다(리더가 편하게 부르라고 한 뒤라 선배님을 받지 않는다)
 const visual=원문명세('x-call-visual'),leader=원문명세('x-call-leader');
 const leaderAfter={...leader,부르는말:{...leader.부르는말,배우:structuredClone(visual.부르는말.배우)}};
 assert.deepEqual(checkSpec({...leaderAfter,부르는때:'뒤'}),[]);
 for(const [spec,row] of [[{...leader,부르는때:'뒤'},/편하게 부르라고 한 뒤/],[leaderAfter,/리더에게 낸 첫 답/]]){
  const problems=checkSpec(spec).filter(problem=>원칙.test(problem));
  assert.equal(problems.length,4,problems.join(' | '));
  assert.ok(problems.every(problem=>row.test(problem)));
 }
 const {부르는때:_때,...noTime}=leader;
 assert.ok(checkSpec(noTime).some(problem=>/때\(부르는때/.test(problem)),'때를 모르면 고르지 않고 문제로 낸다');
 assert.ok(!('부르는때' in expandCallCell(leader,{door:'actor',addr:'언니',team:'rivet',name:'카린'})),'펼친 명세에는 때가 남지 않는다');
 const visualFirst=checkSpec({...visual,부르는말:{...visual.부르는말,배우:structuredClone(leader.부르는말.배우)}});
 assert.equal(visualFirst.filter(problem=>원칙.test(problem)).length,4,visualFirst.join(' | '));
 // 때는 대본의 자리가 정한다: 5화 방에서 리더가 편하게 부르라고 한 줄의 앞은 첫 답, 그 뒤와 6화부터는 뒤다
 const 리더때=ep=>dramaReviewRows(ep).map(dramaSpecOf).filter(spec=>spec.상대==='리더'&&spec.부르는말).map(spec=>[spec.id,spec.부르는때]);
 assert.deepEqual(리더때(ep05),[['s1e05-8','첫답']]);
 assert.ok(리더때(ep06).length>0&&리더때(ep06).every(([,때])=>때==='뒤'));
 const 옮김=structuredClone(ep05),방=옮김.촬영일.find(day=>day.방장면).줄,첫답=방.find(row=>row.id==='s1e05-8');
 방.splice(방.indexOf(첫답),1);방.push(첫답);
 const 뒤로간=dramaReviewRows(옮김).map(dramaSpecOf).find(spec=>spec.id==='s1e05-8');
 assert.equal(checkSpec(뒤로간).filter(problem=>/편하게 부르라고 한 뒤/.test(problem)).length,4,'편하게 부르라고 한 뒤에 첫 답 표를 두면 네 칸이 걸린다');
 // 두 문을 다 막내 줄 표로 바꾼 손위 줄도 걸린다(호칭 자리는 받는 말이 없는 줄 꼴로 맞춰도)
 const asMaknae={...leader,line:'내일 3시에 갈게요.',부르는말:structuredClone(maknae.부르는말)};
 assert.ok(checkSpec(asMaknae).some(problem=>원칙.test(problem)&&/아이돌 문의 리더/.test(problem)),checkSpec(asMaknae).join(' | '));
});

test('부르는 말: 표가 있는 명세를 칸 펼치기 없이 판정기에 넣으면 소리 관문보다 먼저 TypeError를 던지고 판정하지 않는다',()=>{
 for(const row of 본보기줄()){
  const raw=원문명세(row.id);
  for(const transcript of ['언니, 내일 3시에 갈게요.','형, 내일 3시에 갈게요.','',undefined])
   assert.throws(()=>judgeLine(raw,{transcript,seconds:6}),{name:'TypeError',message:/부르는말 표가 있는 명세는 칸 펼치기/},`${row.id} ${transcript}`);
  assert.throws(()=>judgeLine(raw),TypeError,row.id);
 }
});

test('부르는 말: 두 칸도 표도 없는 명세는 새 검사를 건너뛰어 판정이 그대로다(이름 목록에 호칭을 둔 줄도 지금처럼 판정, 판정기 판도 그대로)',()=>{
 const titled={id:'call-names',line:'언니, 내일 3시에 갈게요.',to:'senior',names:['누나','언니','형','오빠'],keys:[{word:'3시'},{word:'갈게요'}],상대:'리더'};
 const heardList=['','안녕하세요.','형, 내일 3시에 갈게요.','언니, 내일 3시에 갈게요.','카린언니, 내일 3시에 갈게요.','선배님, 안녕하세요.','내일 3시에 갈게요, 언니.',
  '고마워, 내일 봐.','형광펜으로 표시하고 내일 갈게요','I am a new student'];
 for(const spec of [...SPECS,titled])for(const transcript of [spec.line,...(spec.variants||[]),...heardList])for(const whole of [true,false]){
  const label=`${spec.id} ${whole?'통째':'나눠'}: ${transcript}`,result=judgeLine(spec,{transcript,seconds:6},{whole});
  assert.equal(callCheck(spec,transcript),null,label);
  assert.ok(!result.checks||!('calls' in result.checks),label);
  // 빈 두 칸(받는 말도 받지 않는 말도 없음)을 더하면 부르는 말 기록만 붙고 나머지는 같다 — 노트를 주지 않는 부르는 말 검사는 다른 길에 손대지 않는다.
  const neutral=judgeLine({...spec,calls:[],wrongCalls:[]},{transcript,seconds:6},{whole});
  if(neutral.checks){assert.deepEqual(neutral.checks.calls,{heard:[],note:null},label);delete neutral.checks.calls;}
  assert.deepEqual(neutral,result,label);
 }
 // 부르는 말 검사를 더하기 전 판정기에서 옮긴 값: 표가 없으면 「형」도 「선배님」도 지금처럼 노트 없이 확실히 붙는다(이름 목록의 호칭을 건너뛰는 규칙 그대로).
 for(const [transcript,verdict,kind,sure] of [
  ['형, 내일 3시에 갈게요.','pass',null,true],['카린언니, 내일 3시에 갈게요.','pass',null,true],['선배님, 내일 3시에 갈게요.','pass',null,true],
  ['내일 3시에 갈게요.','pass',null,true],['형광펜으로 표시하고 내일 3시에 갈게요','pass',null,true],['내일 3시에 갈게.','note','ending',false],
 ]){
  const result=say(titled,transcript,{seconds:6});
  assert.deepEqual([result.verdict,result.note?.kind??null,result.sure],[verdict,kind,sure],transcript);
 }
 assert.equal(DRAMA_JUDGE_VERSION,'drama-judge-8','판정기 판을 올리지 않는다(올리면 1화 학생 줄의 검수 지문이 모두 바뀐다)');
});

test('부르는 말 노트 뒤의 흐름은 지금 대사 화면의 차례 그대로다: 첫 어긋남은 노트와 다시 하기, 둘째는 모범 읽기, 셋째는 그대로 통과',()=>{
 const spec=펼친칸('x-call-leader','idol','언니','rivet');
 for(const said of ['형, 내일 3시에 갈게요.','내일 3시에 갈게요.']){
  const result=say(spec,said);
  assert.deepEqual([result.status,result.verdict,result.sure],['ok','note',false],said);
  assert.deepEqual(nextTake({result,attempt:1}),{action:'retake',note:result.note,assisted:false,counted:true,again:false,recognition:false});
  assert.equal(nextTake({result,attempt:2}).action,'model_reading');
  assert.equal(nextTake({result,attempt:3}).action,'pass_through');
 }
});

test('부르는 말 노트 문구(제품 글 표 experiences/drama/pilot/strings.mjs): 틀린 호칭은 들린 말과 받는 말을 함께, 막내에게는 호칭 없이, 들리지 않음은 틀렸다는 말 없이 먼저 불러 보자고 한다',()=>{
 const ko=STR.ko;
 assert.equal(ko.noteCallWrong('형','언니'),'「형」 말고 「언니」로 불러 볼까요?');
 assert.equal(ko.noteCallWrong('언니','형'),'「언니」 말고 「형」으로 불러 볼까요?');
 assert.equal(ko.noteCallWrong('선배','선배님'),'「선배」 말고 「선배님」으로 불러 볼까요?');
 assert.equal(ko.noteCallWrong('선배님','선배'),'「선배님」 말고 「선배」로 불러 볼까요?');
 assert.equal(ko.noteCallWrong('형',null),'동갑이니까 호칭 없이 말해 봐요.');
 assert.equal(ko.noteCallUnheard('언니'),'「언니」 하고 먼저 불러 볼까요?');
 // 판정기 노트를 그대로 글로 옮긴다.
 const note=say(펼친칸('x-call-leader','idol','언니','rivet'),'형, 내일 3시에 갈게요.').note;
 assert.equal(ko.noteCallWrong(note.got,note.want),'「형」 말고 「언니」로 불러 볼까요?');
 for(const [lang,table] of Object.entries(STR)){
  for(const want of 여섯호칭){
   assert.ok(table.noteCallWrong('오빠',want).includes(want)&&table.noteCallWrong('오빠',want).includes('오빠'),`${lang} ${want}`);
   assert.ok(table.noteCallUnheard(want).includes(want),`${lang} ${want}`);
  }
  assert.ok(!table.noteCallWrong('오빠',null).includes('오빠'),`${lang}: 막내에게는 들린 호칭을 되풀이하지 않는다`);
 }
});
