// 밀착 관리 판정(public/students.js)의 순수 함수를 node에서 바로 부른다. 브라우저 검사만 보던 경계를 관문 시험으로 옮긴다(Fable ws-care-checkin F4).
// 주간 안부 타일 · 카드 큰 글 · 묶어 읽은 글 · 다음 할 일, 이번에 못 읽은 안부, 허가 칸의 적던 값을 본다. 학생 이름은 지어낸 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('./public/students.js',import.meta.url),'utf8');
function load(){
  const context=vm.createContext({console,window:{addEventListener(){}},document:{addEventListener(){}},sessionStorage:{getItem(){return null;},setItem(){},removeItem(){}}});
  vm.runInContext(source,context);
  return code=>vm.runInContext(code,context);
}
const WEEK='2026-11-30',LAST='2026-11-23';
const answer=(week,over={})=>({week,study:'good',money:'good',mind:'good',...over});
const checkin=(over)=>({consent:true,mind:true,week:WEEK,answer:null,last:null,quietWeeks:null,...over});
const tile=(run,c,week=WEEK,missed=false)=>run(`stCheckinTile(${JSON.stringify({checkin:c})},${JSON.stringify(week)},${missed})`);
const pick=t=>({level:t.level,value:t.value,sub:t.sub});

test('주간 안부 타일: 답 없는 주 1주는 급함이 아니고 2주부터 급함, 지난주 답은 「MM.DD 주」로 적는다',()=>{
  const run=load();
  assert.deepEqual(pick(tile(run,checkin({last:answer(LAST),quietWeeks:0}))),{level:'ok',value:'답함',sub:'11.23 주'});
  assert.deepEqual(pick(tile(run,checkin({last:answer(LAST),quietWeeks:1}))),{level:'ok',value:'답함',sub:'11.23 주'});
  assert.deepEqual(pick(tile(run,checkin({last:answer('2026-11-16'),quietWeeks:2}))),{level:'bad',value:'2주',sub:'답 없음 · 마지막 11.16 주'});
  assert.deepEqual(pick(tile(run,checkin({last:answer(WEEK),answer:answer(WEEK),quietWeeks:0}))),{level:'ok',value:'답함',sub:'이번 주'});
});

test('주간 안부 타일: 동의 없음 · 최근 26주 답 없음 · 스위치 꺼짐 · 이번에 못 읽음은 저마다 다른 글이고 색이 없다',()=>{
  const run=load();
  assert.deepEqual(pick(tile(run,{consent:false})),{level:'none',value:'—',sub:'안부 동의 없음'});
  assert.deepEqual(pick(tile(run,checkin({}))),{level:'none',value:'—',sub:'최근 26주 답 없음'});
  assert.deepEqual(pick(tile(run,null,'')),{level:'none',value:'—',sub:'학생 앱에서 준비 중'});
  assert.deepEqual(pick(tile(run,null,'',true)),{level:'none',value:'—',sub:'이번에는 읽지 못했어요'});
  assert.equal(run(`stWorkTile({},'',true).sub`),'이번에는 읽지 못했어요');
  assert.equal(run(`stWorkTile({},'').sub`),'학생 앱에서 준비 중');
});

test('「힘들어요」: 하나면 카드 큰 글에 그 이름, 둘이면 「안부 힘듦 2가지」, 묶어 읽은 글의 조사는 마지막 이름에 맞춘다',()=>{
  const run=load();
  const one=tile(run,checkin({last:answer(WEEK,{money:'hard'}),quietWeeks:0}));
  assert.equal(one.level,'warn');assert.equal(run(`stLeadTitle(${JSON.stringify(one)})`),'생활비 힘들어요');
  const two=tile(run,checkin({last:answer(LAST,{study:'hard',mind:'hard'}),quietWeeks:1}));
  assert.equal(run(`stLeadTitle(${JSON.stringify(two)})`),'안부 힘듦 2가지');
  const read=run(`stReading([${JSON.stringify(two)}],{stay:{mentorStaffId:'m'},stage:'enrolled'})`);
  assert.equal(read[0].text,'11.23 주 안부에서 수업 · 몸과 마음을 「힘들어요」라고 답했어요.');
  const money=run(`stReading([${JSON.stringify(one)}],{stay:{mentorStaffId:'m'},stage:'enrolled'})`);
  assert.equal(money[0].text,'이번 주 안부에서 생활비를 「힘들어요」라고 답했어요.');
  const quiet=tile(run,checkin({last:answer('2026-11-09'),quietWeeks:3}));
  assert.equal(run(`stLeadTitle(${JSON.stringify(quiet)})`),'안부 3주째 없음');
});

test('다음 할 일: 수업만 힘들 때 출석 제안이 이미 수업 사정을 물으면 되풀이하지 않는다',()=>{
  const run=load();
  const study=tile(run,checkin({last:answer(WEEK,{study:'hard'}),quietWeeks:0}));
  const tiles=attendance=>JSON.stringify([{key:'attendance',level:attendance},study,{key:'topik',level:'none'},{key:'stay',level:'none'},{key:'work',level:'none'}]);
  const l=JSON.stringify({stay:{mentorStaffId:'m'},stage:'enrolled'}),todo=code=>JSON.parse(run(`JSON.stringify(${code})`));
  assert.deepEqual(todo(`stTodo(${tiles('warn')},${l})`),['출석이 내려가고 있어요. 다음 면담 때 수업 사정을 물어봐 주세요.']);
  assert.deepEqual(todo(`stTodo(${tiles('ok')},${l})`),['다음 면담 때 수업 사정을 물어봐 주세요.']);
  const mind=tile(run,checkin({last:answer(WEEK,{study:'hard',mind:'hard'}),quietWeeks:0}));
  assert.deepEqual(todo(`stTodo(${JSON.stringify([{key:'attendance',level:'ok'},mind,{key:'topik',level:'none'},{key:'stay',level:'none'},{key:'work',level:'none'}])},${l})`),['이번 주 안에 멘토가 따로 만나 이야기를 들어 주세요.']);
});

test('허가 칸: 그린 값과 달라진 칸만 적던 값에 담고, 다른 학생을 고른 다시 그리기에서는 담지 않는다',()=>{
  const run=load();
  const form=(hours,free)=>({dataset:{class:'c1',learner:'l1',baseHours:'20',baseFree:''},elements:{weeklyHours:{value:hours},offtimeFree:{checked:free}}});
  const root=f=>({querySelector:()=>f});
  run(`students.pick='c1:l1';students.permitDraft=null;`);
  const keep=(f)=>{const ctx=run('this');ctx.__root=root(f);run('studentsPermitKeep(__root)');return run('JSON.stringify(students.permitDraft)');};
  assert.equal(keep(form('20',false)),'null');
  assert.deepEqual(JSON.parse(keep(form('30',false))),{key:'c1:l1',hours:'30'});
  run(`students.permitDraft=null;`);
  assert.deepEqual(JSON.parse(keep(form('20',true))),{key:'c1:l1',free:true});
  run(`students.permitDraft=null;students.pick='c2:l2';`);
  assert.equal(keep(form('30',true)),'null');
});

test('허가 저장: 저장을 시작할 때도 중앙 값과 달라진 칸만 적던 값에 담는다(Fable ws-care-followup F1)',async()=>{
  const run=load();
  run(`students.data={classes:[{id:'c1',learners:[{id:'l1',shared:true,work:{permit:{hours:20,offtimeFree:false,revision:3},sharingRevision:'s1'}}]}]};
    studentsRequest=async()=>{throw Object.assign(new Error('잠시 뒤 다시 해 주세요.'),{status:503});};studentsPaint=()=>{};`);
  const ctx=run('this');
  ctx.__form={dataset:{class:'c1',learner:'l1'},reportValidity:()=>true,elements:{weeklyHours:{value:'30'},offtimeFree:{checked:false}}};
  await run('studentsSavePermit(__form)');
  assert.deepEqual(JSON.parse(run('JSON.stringify(students.permitDraft)')),{key:'c1:l1',hours:'30'});
  ctx.__form.elements={weeklyHours:{value:'20'},offtimeFree:{checked:true}};
  await run('studentsSavePermit(__form)');
  assert.deepEqual(JSON.parse(run('JSON.stringify(students.permitDraft)')),{key:'c1:l1',free:true});
});
