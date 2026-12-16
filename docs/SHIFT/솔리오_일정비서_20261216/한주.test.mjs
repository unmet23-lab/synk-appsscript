import {test} from 'node:test';
import {lab, calendarMirror, holds, restoreExport} from './변경실험.mjs';
import assert from 'node:assert/strict';
import {meeting, project, shopCase, mailCase} from './가상자료.mjs';
import {transcript, options, workday, preview, googleBusy, followUp, notify, trip} from './한주.mjs';

test('실제 모티프 판정과 한국어 전사, 현지 오늘 기준', () => {
  assert.deepEqual(transcript(meeting), {date:'2027-01-22', time:'15:00'});
  const next = {...meeting, spokenAt:'2027-01-17T15:10:00Z'};
  assert.equal(transcript(next).date, '2027-01-29');
  assert.equal(transcript({...next,zone:'America/Los_Angeles'}).date, '2027-01-22');
});
test('낮은 신뢰도와 불완전한 말은 제안하지 않는다', () => {
  for (const patch of [{confidence:0.2}, {backgroundNoise:true}, {said:'다음 주 금요일 세 시'},
    {said:'다음 주 금요일 오후 13시'}, {said:'다음 주 금요일 오후 3시와 오후 5시'},
    {said:'다음 주 금요일 오후 세 시 약속을 취소해 줘'}]) {
    assert.equal(transcript({...meeting,...patch}), null);
  }
});
test('점심, 이동, 개인 약속을 함께 대조하고 선호만 바꾼다', () => {
  const before = structuredClone(meeting);
  assert.deepEqual(options(meeting), ['10:00','16:30']);
  assert.deepEqual(options({...meeting,preferred:'afternoon'}), ['16:30','10:00']);
  assert.deepEqual(meeting, before);
});
test('날짜가 같아도 겹치지 않으면 원래 요청을 우선한다', () => {
  assert.equal(options({...meeting,busy:[]})[0],'15:00');
});
test('점유를 모르거나 시간이 모자라면 확정 후보 없음', () => {
  for (const busy of [null, [{start:'09:00',end:'18:00'}], [{start:'15:00',end:'12:00'}]]) {
    assert.deepEqual(options({...meeting,busy}), []);
  }
});
test('공방의 실제 작업 시간과 수금 상태를 대조한다', () => {
  const {plan, morning} = shopCase();
  assert.deepEqual([plan[0].startTime, plan[0].endTime], ['14:00','15:30']);
  assert.equal(morning.unknown, 1);
  assert.equal(shopCase(20000).morning.due, 22000);
  assert.equal(shopCase(42000).morning.dueCount, 0);
  assert.equal(shopCase(42000).morning.pickup, 1);
  const busy = plan.map(o=>({start:o.startTime,end:o.endTime}));
  assert.ok(!options({...meeting,busy,said:'다음 주 금요일 오후 2시 30분 상담'}).includes('14:30'));
});
test('치프가 이미 끝낸 메일과 미룬 메일을 빼고 오늘 마감을 먼저 표시한다', () => {
  assert.deepEqual(mailCase().ids, ['today','later']);
});
test('주말과 사업장 휴무, 연도 경계를 건너뛴다', () => {
  assert.equal(workday('2027-01-04',-1,['2027-01-01']), '2026-12-31');
  assert.equal(workday('2027-01-22',1), '2027-01-25');
});
test('구글 가상 응답에서 기간, 권한, 손실과 일부 실패를 구분한다', () => {
  const span = {timeMin:'2027-01-21T15:00:00Z', timeMax:'2027-01-22T15:00:00Z'};
  const busy = [{start:'2027-01-22T05:00:00Z',end:'2027-01-22T07:00:00Z'}];
  const data = {...span,calendars:{primary:{busy}}};
  assert.deepEqual(googleBusy(data,span), [{start:'14:00',end:'16:00'}]);
  assert.deepEqual(googleBusy({...span,calendars:{primary:{busy:[]}}},span), []);
  for(const bad of [null, {}, {...data,timeMax:span.timeMin}, {...span,calendars:{primary:{errors:[{}],busy:[]}}},
    {...span,calendars:{primary:{busy:[{}]}}}]) assert.equal(googleBusy(bad,span), null);
});
test('출강을 온라인으로 바꾸면 출발 시각이 사라진다', () => {
  assert.equal(trip('13:00',40,20,false),'12:00');
  assert.equal(trip('13:00',40,20,true),null);
});
test('미팅 결과와 허용이 모두 있어야 후속 초안이 열린다', () => {
  const yes = {outcome:'requested', consent:true, replied:false, cancelled:false, fresh:true};
  assert.match(followUp(yes,project),/다온상점/);
  for (const patch of [{outcome:null},{outcome:'declined'},{consent:false},{replied:true},
    {cancelled:true},{fresh:false},{replied:undefined}]) assert.equal(followUp({...yes,...patch},project),null);
});
test('같은 아침 요약을 중복하지 않고 일시정지, 취소와 지난 알림을 보류한다', () => {
  const seen = new Set();
  const item = {key:'morning:2027-01-22',from:540,until:720,active:true};
  assert.equal(notify(seen, item,530),false);
  assert.equal(notify(seen, item,540,560),false);
  assert.equal(notify(seen, {...item,active:false},550),false);
  assert.equal(notify(seen, item,560),true);
  assert.equal(notify(seen, item,561),false);
  assert.equal(notify(new Set(),item,720),false);
});
test('두 대안 모두 요일과 출발이 맞고 개인 제목과 장소는 시안에서 제외된다', () => {
  const week = preview();
  assert.equal(week.options.length,2);
  assert.deepEqual(week.options.map(o=>o.leave), ['09:30','16:00']);
  for(const option of week.options){
    assert.deepEqual(option.days.map(d=>d.weekday),['월','수','목','금','월']);
    assert.match(JSON.stringify(option.days[1]), /360,000원/);
    assert.ok(option.days[3].summary.includes(option.leave));
    assert.ok(option.days[3].summary.includes(option.time));
  }
  for(const value of [meeting.busy[0].title,meeting.busy[0].place]) assert.ok(!JSON.stringify(week).includes(value));
});

const owner={member:'sample',epoch:1,compartment:'work'};
const booking={source:meeting,time:'10:00',fresh:true,approved:true};
test('개인 일정의 귀가 시간과 회의 이동이 겹치면 오후 후보에서 뺀다',()=>{
  const input={...meeting,busy:[{...meeting.busy[0],after:30}]};
  assert.ok(!options(input).includes('16:30'));
  assert.ok(!options(input).includes('15:00'));
});
test('기기에서 신뢰도와 소음 단서가 빠지면 말로 등록하지 않는다',()=>{
  assert.equal(transcript({...meeting,confidence:null}),null);
  assert.equal(transcript({...meeting,backgroundNoise:undefined}),null);
});
test('가상 달력에서 하루 전체가 바쁘면 자정까지 차단한다',()=>{
  const span={timeMin:'2027-01-21T15:00:00Z', timeMax:'2027-01-22T15:00:00Z'};
  const busy=googleBusy({...span,calendars:{primary:{busy:[{start:span.timeMin,end:span.timeMax}]}}},span);
  assert.deepEqual(busy,[{start:'00:00',end:'24:00'}]);
  assert.deepEqual(options({...meeting,busy}),[]);
});
test('재전송은 한 번만 저장하고 예약을 바꾸는 데 쓸 수 없다',()=>{
  const {read,apply}=lab();
  assert.equal(apply(owner,'a',0,'confirm',booking).result,'saved');
  assert.equal(apply(owner,'a',0,'confirm',booking).result,'replay');
  assert.equal(apply(owner,'a',0,'confirm',{...booking,time:'16:30'}).result,'key-conflict');
  for (const patch of [{epoch:2},{member:'another'},{compartment:'private'}]){
    const other={...owner,...patch};
    assert.equal(read(other).status,'empty');
    assert.equal(apply(other,'a',0,'confirm',booking).result,'saved');
  }
  assert.equal(read(owner).rev,1);
  assert.equal(read(owner).tasks.length,5);
  assert.ok(!JSON.stringify(read(owner)).includes(meeting.busy[0].title));
});
test('확정 직전에 바뀐 점유와 동의 없는 변경을 반영하지 않는다',()=>{
  const {apply,read}=lab();
  const changed={...meeting,busy:[...meeting.busy,{start:'09:40',end:'10:10'}]};
  for(const patch of [{source:changed},{approved:false},{fresh:false}]){
    assert.equal(apply(owner,'a',0,'confirm',{...booking,...patch}).result,'check');
  }
  assert.equal(read(owner).status,'empty');
});
test('준비 순서와 변경 후 작성물 보존, 뒤늦게 온 결과와 취소를 검사한다',()=>{
  const {apply,read}=lab();
  apply(owner,'a',0,'confirm',booking);
  const quote={kind:'견적',draft:'가상 견적',fresh:true};
  assert.equal(apply(owner,'b',1,'draft',quote).result,'check');
  apply(owner,'c',1,'draft',{kind:'상담',draft:'상담 내용',fresh:true});
  apply(owner,'d',2,'review',{kind:'상담',approved:true});
  assert.equal(apply(owner,'e',3,'draft',quote).result,'saved');
  const source={...meeting,spokenAt:'2027-01-20T09:00:00+09:00'};
  apply(owner,'f',4,'move',{...booking,source,time:'16:30'});
  assert.equal(read(owner).date,'2027-01-29');
  const [,estimate,,departure]=read(owner).tasks;
  assert.equal(estimate.status,'다시 검토');
  assert.equal(estimate.draft,'가상 견적');
  assert.equal(departure.when,'16:00');
  assert.equal(departure.date,'2027-01-29');
  assert.equal(apply(owner,'g',4,'draft',quote).result,'stale');
  assert.equal(apply(owner,'h',5,'cancel',{approved:false}).result,'invalid');
  apply(owner,'i',5,'cancel',{approved:true});
  assert.ok(read(owner).tasks.every(t=>t.status==='중지'));
  assert.equal(apply(owner,'j',6,'draft',quote).result,'invalid');
});
test('가상 달력 연결 해제 직전의 응답은 같은 계정 재연결 뒤에도 폐기한다',()=>{
  const m=calendarMirror();
  const old=m.connect('write');
  const pages=[{items:[1],more:'cursor'},{request:'cursor',items:[2],token:'end'}];
  assert.equal(m.commit(old,'secondary',[pages[0]]),false);
  assert.equal(m.commit(old,'secondary',pages),true);
  assert.deepEqual(m.read(),{items:[1,2],token:'end'});
  m.connect('off');
  const next=m.connect('read');
  assert.equal(m.commit(old,'secondary',pages),false);
  assert.equal(m.commit(next,'secondary',pages),false);
  assert.equal(m.read(),null);
  const restored=m.connect('write');
  m.commit(restored,'secondary',pages);
  assert.equal(m.commit(restored,'secondary',[{error:410}]),false);
  assert.equal(m.read(),null);
});

test('두 거래가 동시에 같은 자리를 원해도 만료 전에는 한 건만 잡아 둔다',()=>{
  const reserve=holds();
  assert.equal(reserve('a',meeting,'10:00',0,30),true);
  assert.equal(reserve('b',meeting,'10:00',1,31),false);
  assert.equal(reserve('c',meeting,'16:30',2,32),true);
  assert.equal(reserve('b',meeting,'10:00',30,60),true);
});
test('복원할 때 원격 달력에 있는 일정을 복제하지 않는다',()=>{
  const check={approved:true,ownerMatches:true,epochMatches:true,knownId:'saved',remoteState:'same'};
  assert.equal(restoreExport(check),'update-existing');
  for(const patch of [{epochMatches:false},{ownerMatches:false},{approved:false},
    {knownId:null},{remoteState:'unknown'},{remoteState:'offline'}]){
    assert.equal(restoreExport({...check,...patch}),'hold');
  }
  assert.equal(restoreExport({...check,remoteState:'confirmed-deleted'}),'new-id');
});
