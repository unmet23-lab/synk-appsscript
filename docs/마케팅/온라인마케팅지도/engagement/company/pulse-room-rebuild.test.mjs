import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PACKAGES,termsOf,dueDay,revisionNote,briefRows,emptyAnswers,KINDS} from './public/pulse-app/request-data.mjs';
import {roomModel,deskChecks} from './public/pulse-app/room-view.mjs';
import {roomRail,roomView,briefView} from './public/pulse-app/film-views.mjs';

// 고객 앱 안쪽 재개발 판 1a(2026-11-07, docs/마케팅/PULSE_의뢰흐름_20261104/판1_설계.md): 기간 · 수정 한 줄, 뒷문, 작은 조각.
globalThis.location??=new URL('http://localhost/pulse-app/');
const appDir=new URL('./public/pulse-app/',import.meta.url);
const read=name=>readFileSync(new URL(name,appDir),'utf8');

test('every package shows the same days and revisions as the price table and the shop listing (decision 11-07)',()=>{
  const of=id=>PACKAGES.find(item=>item.id===id);
  assert.deepEqual(['s15','s30','s60','photo'].map(id=>[of(id).days,of(id).revisions]),[[10,2],[14,3],[21,3],[3,2]]);
  assert.equal(of('corp').days,undefined,'company campaigns are agreed case by case');
  assert.equal(termsOf(of('s15')),'10일 · 수정 2회','the count never breaks from its word');
  assert.equal(termsOf(of('corp')),'기간 · 수정 협의');assert.equal(termsOf(null),'');
  assert.match(revisionNote(of('s15')),/^영상이 나온 뒤 2번\. 글 콘티 · 장면 이미지 의견은 세지 않고, 합의와 다르게 만든 제작상 오류는 횟수와 상관없이 바로잡아요$/);
  assert.equal(revisionNote(of('photo')),'사진이 나온 뒤 2번. 첫 장으로 방향을 맞춘 뒤 나머지를 만들어요','photo orders have no script or scene stage (fable F2)');
  for(const item of PACKAGES)assert.ok(item.gets,`${item.id} says what the customer receives`);
});
test('the receiving day counts calendar days and rolls over months and years',()=>{
  const s15=PACKAGES.find(item=>item.id==='s15'),s60=PACKAGES.find(item=>item.id==='s60');
  assert.equal(dueDay(s15,new Date(2026,10,7)),'11월 17일');
  assert.equal(dueDay(s15,new Date(2026,10,25)),'12월 5일');
  assert.equal(dueDay(s60,new Date(2026,11,20)),'1월 10일');
  assert.equal(dueDay(PACKAGES.find(item=>item.id==='corp'),new Date(2026,10,7)),'');
  assert.equal(dueDay(s15,'not a date'),'');
});
test('the request form shows days and revisions next to the price and before sending, without promising a date it cannot keep',()=>{
  const flow=read('request-flow.mjs');
  // 다국어 판 2: 글은 번역 틀을 지나고(한국어 화면은 글자 그대로) 자리 · 조건은 그대로다.
  assert.ok(flow.includes("meta:`${locked?'':`<span class=\"sx-small\">${esc(t('{price}부터',{price:price(item.price)}))}</span>`}<span class=\"sx-small sx-row-terms\">${esc(termsOf(item))}</span>`"),'값 옆에 일수와 수정 횟수 · 결제가 확인된 구성(12-18)은 값 없이 일수와 수정 횟수만');
  assert.ok(flow.includes("t('결제는 방향과 글 콘티를 보신 뒤에 해서, 오늘 보내시면 {day}쯤 받으실 수 있어요.',{day:MARK}),dueDay({days:pkg.days+PAY_LEAD}))"),'only the check before sending names a day, and only as an estimate counted from payment');
  assert.ok(flow.includes(":pkg?.days?t('결제한 날부터 {days}일',{days:pkg.days}):pkg?t('구성에 맞춰 함께 정해요'):'']"),'the receipt carries the rule, not a date (a paid order shows the date fixed at payment — GA16 v4-r2)');
  assert.doesNotMatch(flow,/data-cuts-line/,'세 막(11-26): 길이는 그림 칸의 막대로 보여 「컷 0」 줄이 없다');
  assert.ok(flow.includes("[k('수정'),pkg&&!pkg.days?t('구성에 맞춰 함께 정해요'):revisionNote(pkg)]"),'a company campaign receipt still says how revisions are agreed (argon A4)');
  const a={...emptyAnswers(),name:'오미톡',kind:'food',package:'s15'};
  assert.equal(briefRows(a).find(row=>row.key==='길이 · 구성').value,'15초 · 한 편 · 29만원부터 · 10일 · 수정 2회');
});
test('example model shots under a kind are labelled as examples, not as a chosen model',()=>{
  for(const kind of KINDS.filter(item=>/model-scene/.test(item.shot)))assert.match(kind.who,/^예시 장면 · /,kind.id);
});
const roomProject=(extra={})=>({id:'p1',title:'오미톡',ownerName:'김하늘',stage:'received',versions:[],messages:[],requestFlow:true,studio:{assets:[],scenes:[],strategy:{revision:1,data:{},request:null,confirmation:null},request:{status:'submitted',number:'P-2026-ABCD',submittedAt:'2026-11-07T03:00:00.000Z',answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'s15'},files:[],asks:[],notes:[],rounds:[],...extra}}});
test('the room lists the receiving rule under length and price, and says the date comes with the direction',()=>{
  const brief=roomModel(roomProject()).brief,at=brief.findIndex(([key])=>key==='길이 · 구성');
  assert.deepEqual(brief[at+1],['받으실 날','결제한 날부터 10일 · 날짜는 방향을 보내 드릴 때 알려 드려요']);
  assert.equal(roomModel(roomProject({submittedAt:''})).brief.some(([key])=>key==='받으실 날'),false,'a draft has no receiving line');
});
test('the room never sends its customer to the old strategy form, and the desk warns when one was requested',()=>{
  const views=read('views.mjs');
  assert.doesNotMatch(views,/title:'제작 설계를 확인해 주세요'/);
  assert.match(views,/const body=room&&s\.tab==='strategy'\?'':/);
  assert.match(views,/const body=overview\|\|films\|\|room&&s\.tab==='strategy'\?'':/);
  const p=roomProject();p.studio.strategy={revision:2,data:{},request:{strategyRevision:2},confirmation:null};
  assert.ok(deskChecks(p).some(item=>item.label==='고객 방에는 제작 설계 확인이 보이지 않아요'));
  assert.equal(deskChecks(roomProject()).some(item=>/제작 설계/.test(item.label)),false);
});
test('asking is the journal: the head opens it where you are and the stage stays the page',()=>{
  // 판 3b: 묻기는 머리 오른쪽 「나눈 말」 하나와 그 화면의 일지 하나. 옛 contact 탭은 방이라 단계가 그대로 「여기」다.
  const model=roomModel(roomProject()),rail=roomRail(model,{tab:'contact'});
  assert.match(rail,/class="sx-step is-now" aria-current="page" [^>]*data-room-go="check"/);
  assert.doesNotMatch(rail,/data-room-do="(contact|journal)"/,'the way to ask is once, in the head actions');
  const views=read('views.mjs');
  // 다국어 판 2: 「나눈 말」은 번역 틀을 지난다(한국어 화면은 글자 그대로).
  // 2판 ①: 머리 오른쪽은 아이콘 셋 — 「나눈 말」은 그림 아래 이름이다.
  assert.ok(views.includes(`<button type="button" class="sx-head-ask sx-head-icon" data-room-do="journal" aria-controls="room-journal" data-journal-count>\${HEAD_ICON.talk}<span>\${esc(t('나눈 말'))}</span>`));
  assert.doesNotMatch(views,/function contactRoom\(/,'the old ask screen is gone');
  const journal=read('film-views.mjs');assert.ok(journal.includes('<form class="sx-j-say" data-form="support">'));
  assert.doesNotMatch(journal.slice(journal.indexOf('export function journalView('),journal.indexOf('export const journalAsk')),/data-action="refresh"/,'the journal has no standing refresh link (live updates bring answers)');
  // 2판 ①: 의뢰서 · 받은 자료는 방 아래 인화지가 아니라 의뢰서 서랍(briefView)에 있다.
  assert.doesNotMatch(roomView(model),/data-room-brief|sx-room-paper/);assert.match(briefView(model),/<aside class="sx-brief" id="room-brief-box" data-brief role="dialog" aria-modal="true"/);
});
test('pictures carry their words on a shade, not in a black box',()=>{
  const css=read('film.css');
  for(const rule of [/\.sx-q-cap\{[^}]*\}/,/\.sx-room-cap\{position:absolute[^}]*\}/,/\.sx-q-top-right\{[^}]*\}/])assert.doesNotMatch(css.match(rule)[0],/background:#000/);
  assert.match(css,/\.sx-q-screen::before\{content:'';[^}]*linear-gradient/);
  assert.match(css,/\.sx-room-screen\.sx-ask-thread::after\{display:none\}/,'the question thread is text, not a picture (argon A2)');
  assert.match(css,/\.sx-row\.is-on \.sx-row-meta \.sx-row-terms\{color:var\(--sx-dim\)\}/,'wins over the generic on-row colour (argon A3)');
  assert.match(css,/\.sx-room-screen::after\{content:'';[^}]*linear-gradient/);
  assert.match(css,/\.sx-q-progress,\.sx-q-parts\{display:none!important\}/,'one progress mark per screen');
  assert.match(css,/\.sx-rows\.is-tight\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\);column-gap:18px\}/,'all six lengths sit above the next button on a low laptop (fable F1)');
  assert.match(css,/@media \(max-width:860px\)\{\.sx-q-screen::after\{content:'';[^}]*linear-gradient\(0deg/,'the phone credit under the picture gets its own shade (fable F3)');
  assert.match(css,/@media \(min-width:861px\) and \(max-height:760px\)\{\.sx-rows\.is-kinds\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});
