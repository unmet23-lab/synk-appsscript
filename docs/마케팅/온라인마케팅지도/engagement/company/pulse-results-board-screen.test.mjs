// 담당자 「결과」 받은편지함 화면(11-30, 시안 바 「회차 받은편지함」 · results-board-view.mjs)과 앱 잇기.
// 받은편지함 자료(서버 staffBoard의 꼴)로 그린 화면 · 칸 값 · 올릴 리포트를 본다. 견본은 모두 이 파일에서 지은 합성 자료다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeReport,normalizeSalesLinks} from './pulse-marketing.mjs';
globalThis.location??=new URL('http://localhost/pulse-app/');
const board=await import('./public/pulse-app/results-board-view.mjs');
const {resultsBoardView,boardItems,boardDraft,boardPeriod,boardReport,boardLiveHtml,boardStatusLine,boardKey,nowStamp,boardRefStale,BOARD_STATUS}=board;
const read=name=>readFileSync(new URL('./public/pulse-app/'+name,import.meta.url),'utf8');

const place=(name,medium)=>({name,medium});
const links=films=>({...normalizeSalesLinks({store:{name:'합성상점',url:'https://shop.example.test/a'},films}),revision:3});
function data(month='2026-11'){
  const p1=links([{title:'첫 영상',source:'first-film',postedAt:'2026-10-20',places:[place('프로필 링크','profile'),place('스토리 링크','story')]},{title:'둘째 영상',source:'second-film',postedAt:null,places:[place('프로필 링크','profile')]}]);
  const p2=links([{title:'남의 영상',source:'other-film',postedAt:'2026-10-02',places:[place('프로필 링크','profile')]}]);
  const sent={kind:'sales',version:1,runId:'2026-11-first-film',title:'11월 결과',measuredAt:{from:'2026-10-31T15:00:00Z',to:'2026-11-29T14:59:59Z'},notes:[],store:{platform:'smartstore',name:'합성상점',path:'데이터분석 › 방문 분석 › 방문 리포트 › 사용자 정의',hours:24},film:{title:'첫 영상',source:'first-film',postedAt:'2026-10-20'},total:{buyers:3,items:3,amount:30000},channels:[{name:'프로필 링크',buyers:2,items:2,amount:20000},{name:'스토리 링크',buyers:1,items:1,amount:10000}],brandSearch:null,checkedAt:'2026-11-30T00:30:00Z'};
  const items=month==='2026-11'?[
    {projectId:'p1',filmIndex:1,source:'second-film',status:'links',bound:false,report:null,uploadedAt:null},
    {projectId:'p2',filmIndex:0,source:'other-film',status:'waiting',bound:false,report:null,uploadedAt:null},
    {projectId:'p1',filmIndex:0,source:'first-film',status:'sent',bound:true,report:sent,uploadedAt:'2026-11-30T00:40:00.000Z'}]
    :[{projectId:'p1',filmIndex:0,source:'first-film',status:'numbers',bound:true,report:null,uploadedAt:null},{projectId:'p2',filmIndex:0,source:'other-film',status:'numbers',bound:false,report:null,uploadedAt:null}];
  return {today:'2026-11-30',current:'2026-11',month,months:[['2026-07',0,0],['2026-08',0,0],['2026-09',0,0],['2026-10',1,2],['2026-11',1,3]].map(([m,todo,total])=>({month:m,todo,total})),items,
    projects:{p1:{title:'가 프로젝트',customer:'가 상점',canEdit:true,links:p1,filmSrc:'/api/client-media/m1'},p2:{title:'나 프로젝트',customer:'나 상점',canEdit:false,links:p2,filmSrc:''}},broken:[]};
}
const state=(month='2026-11',extra={})=>{const b={status:'ready',data:data(month),filter:'mine',sel:'',drafts:{},edited:{},posted:{},draft:null,copied:'',sending:false,saving:false,sendError:'',actError:'',sentKey:'',sentText:'',...extra};
  if(!b.sel)b.sel=boardKey(boardItems(b)[0]||b.data.items[0]);const item=b.data.items.find(entry=>boardKey(entry)===b.sel);b.draft=boardDraft(b.data,item);return b;};
const fillOk=draft=>{draft.total=['12','13','390,000원'];draft.rows=[['9','10','300000'],['3','3','90000']];return draft;};

test('받은편지함 화면: 머리는 그 달 이름과 달 다섯 칸(할 일 점 · 다 끝난 점 · 빈 달), 거르기는 내 차례 · 전체 수다',()=>{
  const html=resultsBoardView(state());
  assert.match(html,/<h1 id="rb-h" tabindex="-1">11월 결과<\/h1>/);
  assert.match(html,/class="rb-jelly is-months" role="group" aria-label="달 고르기" data-n="5" data-i="4"/);
  assert.deepEqual([...html.matchAll(/data-dot="(\w+)"/g)].map(m=>m[1]),['none','none','none','todo','todo']);
  assert.match(html,/<span class="rb-sr">남은 차례 1<\/span>/);
  // 내 차례는 고칠 수 있는 프로젝트의 숫자 · 주소 차례다(나 프로젝트는 보기만 한다).
  assert.match(html,/>내 차례 1<\/button>/);assert.match(html,/>전체 3<\/button>/);
  assert.equal((html.match(/class="rb-row"/g)||[]).length,1);
  assert.doesNotMatch(html,/\sstyle=/,'인라인 style 없이 그린다(CSP style-src self)');
});

test('받은편지함 화면: 줄마다 포스터 · 이름 · 손님과 자리 수 · 차례 낱말, 고른 줄은 aria-current다',()=>{
  const html=resultsBoardView(state('2026-11',{filter:'all',sel:'p1:first-film'}));
  const rows=[...html.matchAll(/<button type="button" class="rb-row"[^>]*>([\s\S]*?)<\/button><\/li>/g)].map(m=>m[0]);
  assert.equal(rows.length,3);
  assert.match(rows[0],/<video class="rb-thumb" src="http:\/\/localhost\/api\/client-media\/m1#t=0\.5" preload="metadata" muted playsinline aria-hidden="true">/);
  assert.match(rows[0],/둘째 영상<\/span><span class="rb-row-sub">가 상점 · 자리 1곳<\/span>/);
  assert.match(rows[0],/data-st="links"><i class="rb-dot" aria-hidden="true"><\/i>주소 보낼 차례/);
  assert.match(rows[1],/<span class="rb-thumb is-empty" aria-hidden="true"><\/span>/);
  assert.match(rows[2],/aria-current="true"/);assert.match(rows[2],/올림 · 11월 30일/);
  assert.deepEqual(Object.values(BOARD_STATUS),['숫자 옮길 차례','주소 보낼 차례','기다리는 중','올림']);
});

test('받은편지함 화면: 주소 보낼 차례는 자리마다 완성 주소와 복사 단추, 「손님에게 보냈어요」를 보인다',()=>{
  const html=resultsBoardView(state());
  assert.match(html,/<span class="rb-url">https:\/\/shop\.example\.test\/a\?nt_source=second-film&amp;nt_medium=profile<\/span><button type="button" class="rb-copy" data-rb-do="copy" data-url="https:\/\/shop\.example\.test\/a\?nt_source=second-film&amp;nt_medium=profile" data-key="p1:second-film:profile" aria-label="프로필 링크 주소 복사">/);
  assert.match(html,/손님에게 주소 1개를 보냈으면 표시해 두세요\./);
  assert.match(html,/data-rb-do="mark-sent">손님에게 보냈어요<\/button>/);
  assert.match(html,/data-rb-do="open-project" data-id="p1" data-key="links">주소 고치기<\/button>/);
  assert.doesNotMatch(html,/class="rb-num"/,'손님이 영상을 올리기 전에는 숫자 칸이 없다');
  // 복사한 단추는 초록 「복사했어요」다.
  assert.match(resultsBoardView(state('2026-11',{copied:'p1:second-film:profile'})),/class="rb-copy is-done"[^>]*>[\s\S]*?복사했어요<\/button>/);
});

test('받은편지함 화면: 보냈지만 올린 날이 없으면 올린 날 칸(오늘까지), 보기만 하는 프로젝트는 단추를 잠근다',()=>{
  const b=state('2026-11',{filter:'all'});b.data.projects.p1.links.films[1].sentOn='2026-11-28';b.data.items[0].status='waiting';b.sel='p1:second-film';
  const html=resultsBoardView(b);
  assert.match(html,/11월 28일에 주소를 보냈어요\. 손님이 영상을 올리면 그날을 적어 주세요\./);
  assert.match(html,/<input type="date" data-rb-posted max="2026-11-30" value="">/);
  assert.match(html,/data-rb-do="save-posted">올린 날 저장<\/button>/);
  const view=resultsBoardView(state('2026-11',{filter:'all',sel:'p2:other-film'}));
  assert.match(view,/aria-label="영상 전체 결제고객수" disabled>/);
  assert.match(view,/class="rb-send" data-rb-do="send" disabled>/);assert.match(view,/이 프로젝트는 보기만 할 수 있어요\./);
});

test('받은편지함 칸 값: 지난 달은 1일부터 끝날까지, 이번 달은 어제까지, 이번 달 1일이면 아직 옮길 날이 없다',()=>{
  assert.deepEqual(boardPeriod(data('2026-10')),{from:'2026-10-01',to:'2026-10-31'});
  assert.deepEqual(boardPeriod(data('2026-11')),{from:'2026-11-01',to:'2026-11-29'});
  assert.equal(boardPeriod({...data('2026-12'),current:'2026-12',today:'2026-12-01'}),null);
  const b=state('2026-10');
  assert.deepEqual([b.draft.from,b.draft.to,b.draft.names.join('/')],['2026-10-01','2026-10-31','프로필 링크/스토리 링크']);
  assert.deepEqual(b.draft.total,['','','']);
  // 올린 회차는 올린 숫자로 채운다.
  const sent=state('2026-11',{filter:'all',sel:'p1:first-film'});
  assert.deepEqual(sent.draft.total,['3','3','30000']);
  // 이번 달 1일: 숫자 칸 대신 「내일부터」 한 줄.
  const first={...state('2026-11',{filter:'all',sel:'p2:other-film'})};first.data={...first.data,month:'2026-12',current:'2026-12',today:'2026-12-01'};first.draft=null;
  assert.match(resultsBoardView(first),/내일부터 이 달 숫자를 옮길 수 있어요\./);
});

test('받은편지함 올리기: 맞춰 본 리포트는 서버 검사를 그대로 지나고, 회차 이름은 그 달-영상 이름표, 확인한 때는 올리는 순간이다',()=>{
  const b=state('2026-10');
  assert.equal(boardReport(b.data,b.data.items[0],b.draft),null,'빈 칸이면 올리지 않는다');
  assert.deepEqual(boardStatusLine(b.draft,b.data.projects.p1.links.films[0]),{ok:false,text:'빈 칸이 있어요. 줄마다 세 숫자를 모두 옮겨 주세요.'});
  fillOk(b.draft);
  const line=boardStatusLine(b.draft,b.data.projects.p1.links.films[0]);
  assert.equal(line.ok,true);assert.match(line.text,/^다 맞아요\. 산 분 12명이 가장 큰 자리 9명과 자리 합 12명 사이예요\./);
  const now=Date.parse('2026-11-30T01:05:00Z'),report=boardReport(b.data,b.data.items[0],b.draft,now);
  assert.equal(report.runId,'2026-10-first-film');assert.equal(report.title,'10월 결과');assert.equal(report.checkedAt,'2026-11-30T01:05:00.000Z');
  assert.deepEqual(report.total,{buyers:12,items:13,amount:390000});
  assert.deepEqual(normalizeReport(report),report);
  assert.equal(nowStamp(now),'2026-11-30 10:05');
});

test('받은편지함 올리기 단추: 처음은 「손님에게 보이기」와 묶임 안내, 올린 회차는 고치기 전까지 「올렸어요」, 방금 올리면 다음 차례 단추',()=>{
  const b=state('2026-10');b.sel='p2:other-film';b.data.projects.p2.canEdit=true;b.draft=boardDraft(b.data,b.data.items[1]);b.draft.total=['1','1','10000'];b.draft.rows=[['1','1','10000']];
  const item=b.data.items[1],film=b.data.projects.p2.links.films[0];
  let html=boardLiveHtml(b,item,b.draft,film);
  assert.match(html,/class="rb-send" data-rb-do="send">손님에게 보이기<\/button>/);
  assert.match(html,/처음 올리면 이 영상의 이름과 「손님이 올린 날」은 더 고칠 수 없어요\./);
  assert.match(html,/<span>최소<\/span><b>1<\/b><span>명<\/span>/);
  b.sentKey='2026-10|p2:other-film';b.sentText='11월 30일 10:05에 손님 화면에 올렸어요.';
  html=boardLiveHtml(b,item,b.draft,film);
  assert.match(html,/data-rb-do="send" disabled>올렸어요<\/button>/);
  assert.match(html,/role="status" tabindex="-1" data-rb-sent>11월 30일 10:05에 손님 화면에 올렸어요\. <button type="button" class="rb-text" data-rb-do="pick" data-key="p1:first-film">다음 차례 열기<\/button>/);
  const sent=state('2026-11',{filter:'all',sel:'p1:first-film'}),sentItem=sent.data.items[2],sentFilm=sent.data.projects.p1.links.films[0];
  html=boardLiveHtml(sent,sentItem,sent.draft,sentFilm);
  assert.match(html,/data-rb-do="send" disabled>올렸어요<\/button>/);assert.match(html,/11월 30일에 올렸어요\. 숫자를 고치면 다시 올릴 수 있어요\./);
  sent.edited['2026-11|p1:first-film']=true;
  html=boardLiveHtml(sent,sentItem,sent.draft,sentFilm);
  assert.match(html,/data-rb-do="send">고친 숫자로 올리기<\/button>/);assert.match(html,/이 영상의 11월 결과가 이미 있어요\. 올리면 고친 숫자로 덮여요\./);
});

test('받은편지함 칸 값: 달 중간에 올린 결과는 올린 숫자로 채우되 기간은 그 달로 맞추고, 올린 끝날을 알려 고쳐 올리게 한다(카본 검수 11-30 A1)',()=>{
  const b=state('2026-11',{filter:'all',sel:'p1:first-film'}),item=b.data.items[2],film=b.data.projects.p1.links.films[0];
  // 기간이 같은 결과는 그대로다(올린 끝날 없음).
  assert.equal(boardDraft(b.data,item).sentTo,undefined);
  item.report=structuredClone(item.report);item.report.measuredAt.to='2026-11-14T14:59:59Z';
  const draft=boardDraft(b.data,item);
  assert.deepEqual([draft.from,draft.to,draft.sentTo,draft.total[0]],['2026-11-01','2026-11-29','2026-11-14','3']);
  const html=boardLiveHtml(b,item,draft,film);
  assert.match(html,/data-rb-do="send">고친 숫자로 올리기<\/button>/,'기간이 달라 잠그지 않는다');
  assert.match(html,/올린 숫자는 11월 14일까지예요\. 11월 1일 ~ 11월 29일의 숫자로 고쳐 다시 올려 주세요\./);
  assert.equal(boardReport(b.data,item,draft,Date.parse('2026-11-30T01:00:00Z')).measuredAt.to,'2026-11-29T14:59:59.000Z');
});

test('앱 잇기: 고친 적 없는 칸은 다시 불러온 자료로 다시 짓고, 고치던 숫자가 있으면 다른 화면으로 갈 때 묻는다(카본 검수 11-30 A2 · A4)',()=>{
  const app=read('app.mjs');
  assert.match(app,/if\(!b\.edited\[key\]\|\|!Object\.hasOwn\(b\.drafts,key\)\)b\.drafts\[key\]=m\.boardDraft\(data,item\);/);
  assert.match(app,/const boardDirty=\(\)=>!!s\.board&&Object\.values\(s\.board\.edited\|\|\{\}\)\.some\(Boolean\);/);
  assert.match(app,/if\(drafts\.size\|\|boardDirty\(\)\)\{leaveAction=action;openDialog\('leave'\);\}/);
  assert.match(app,/b\.sentKey=key;b\.edited\[key\]=false;/,'올린 뒤에는 묻지 않는다');
});

test('받은편지함: 기간이 바뀐 결과에 참고 숫자가 있으면 올리지 않고 결과 칸으로 보낸다. 같은 기간이면 참고 숫자가 그대로 함께 올라간다고 알린다(Fable 검수 11-30 F1)',()=>{
  const b=state('2026-11',{filter:'all',sel:'p1:first-film'}),item=b.data.items[2],film=b.data.projects.p1.links.films[0];
  item.report=structuredClone(item.report);item.report.brandSearch={before:{from:'2026-09-27',to:'2026-10-19',buyers:2},after:{buyers:4}};
  // 같은 기간: 숫자를 고치면 덮어 올리고, 참고 숫자도 그대로 간다고 알린다.
  let draft=boardDraft(b.data,item);b.edited['2026-11|p1:first-film']=true;
  assert.equal(boardRefStale(draft),false);
  assert.match(boardLiveHtml(b,item,draft,film),/올리면 고친 숫자로 덮여요\. 참고 숫자는 올린 값 그대로 함께 올라가요\./);
  // 달 중간까지 잰 결과(참고 숫자 있음): 올리기를 막고 결과 칸을 연다.
  item.report.measuredAt.to='2026-11-14T14:59:59Z';draft=boardDraft(b.data,item);
  assert.equal(boardRefStale(draft),true);
  assert.equal(boardReport(b.data,item,draft,Date.parse('2026-11-30T01:00:00Z')),null,'옛 기간의 참고 숫자를 새 기간으로 올리지 않는다');
  const html=boardLiveHtml(b,item,draft,film);
  assert.match(html,/class="rb-send" data-rb-do="send" disabled>/);
  assert.match(html,/참고 숫자가 있는 회차라 프로젝트의 「결과」 칸에서 올려요\./);
  // 숫자 칸은 잠그고, 까닭과 「결과 칸 열기」는 표 위에 둔다(검수 후속 11-30 — 표부터 적다가 헛일하지 않게).
  b.draft=draft;const view=resultsBoardView(b);
  assert.ok(view.indexOf('data-key="ref">결과 칸 열기</button>')<view.indexOf('<table class="rb-table">'));
  assert.match(view,/이 회차에는 참고 숫자가 있어요\. 기간이 11월 14일까지에서 바뀌어 참고 숫자도 새로 적어야 해요\. 프로젝트의 「결과」 칸에서 고쳐 올려 주세요\.<\/p><button type="button" class="rb-dark" data-rb-do="open-project" data-id="p1" data-key="ref">결과 칸 열기<\/button>/);
  assert.match(view,/aria-label="영상 전체 결제고객수" disabled>/);
  // 보기만 하는 프로젝트: 고쳐 올리라는 상자는 없고, 칸은 잠기고, 「보기만 할 수 있어요」만 말한다(카본 검수 11-30 A2).
  b.data.projects.p1.canEdit=false;const looking=resultsBoardView(b);
  assert.equal(looking.includes('data-key="ref">결과 칸 열기</button>'),false);
  assert.equal(looking.includes('고쳐 올려 주세요'),false);
  assert.match(looking,/이 프로젝트는 보기만 할 수 있어요\./);
  assert.match(looking,/aria-label="영상 전체 결제고객수" disabled>/);
});

test('받은편지함: 손님이 오늘 올린 영상은 숫자 표 대신 「내일부터」를 보인다(Fable 검수 11-30 F2)',()=>{
  const b=state('2026-11',{filter:'all'});const films=b.data.projects.p1.links.films;films[1].postedAt='2026-11-30';b.data.items[0].status='waiting';b.sel='p1:second-film';
  assert.equal(boardDraft(b.data,b.data.items[0]),null);b.draft=null;
  assert.match(resultsBoardView(b),/<h3 id="rb-num-h">11월 숫자<\/h3><p class="rb-note">내일부터 이 달 숫자를 옮길 수 있어요\.<\/p>/);
  // 어제 올린 영상은 숫자 표가 열린다.
  films[1].postedAt='2026-11-29';assert.deepEqual([boardDraft(b.data,b.data.items[0]).from,boardDraft(b.data,b.data.items[0]).to],['2026-11-01','2026-11-29']);
});

test('앱 잇기: 다시 그릴 때 포스터 영상 노드를 옮겨 쓰고, 원격 다시 그리기는 받은편지함 단추의 초점을 되찾고, 창을 닫을 때도 고치던 숫자를 묻는다(Fable 검수 11-30 F3 · F4 · F5)',()=>{
  const app=read('app.mjs');
  assert.match(app,/for\(const video of main\.querySelectorAll\('\.rb video\[src\]'\)\)\{const old=kept\.get\(video\.className\+'\|'\+video\.getAttribute\('src'\)\)\?\.shift\(\);if\(!old\)continue;/);
  assert.match(app,/b\.saving=true;b\.actError='';renderBoard\(\);/);
  assert.match(app,/rb:previousFocus\.dataset\.rbDo\?\[previousFocus\.dataset\.rbDo,previousFocus\.dataset\.key\|\|'',previousFocus\.dataset\.month\|\|'',previousFocus\.dataset\.filter\|\|''\]\.join\('\|'\):''/);
  assert.match(app,/focusKey\.rb\?!!node\.dataset\.rbDo&&\[node\.dataset\.rbDo,node\.dataset\.key\|\|'',node\.dataset\.month\|\|'',node\.dataset\.filter\|\|''\]\.join\('\|'\)===focusKey\.rb:focusKey\.look\?/);
  assert.match(app,/window\.addEventListener\('beforeunload',event=>\{if\(\[\.\.\.drafts\.values\(\)\]\.some\(entry=>!entry\.saved\)\|\|busy\|\|boardDirty\(\)\)\{/);
});

test('받은편지함 화면: 불러오는 중 · 실패 · 읽지 못한 프로젝트 · 빈 달 글',()=>{
  assert.match(resultsBoardView({status:'loading',data:null,month:''}),/<p class="rb-wait" role="status">결과를 불러오고 있어요\.<\/p>/);
  assert.match(resultsBoardView({status:'error',data:null,error:'끊겼어요.'}),/role="alert">끊겼어요\. <button type="button" class="rb-text" data-rb-do="reload" data-key="first">다시 불러오기<\/button>/);
  const b=state();b.data.broken=[{projectId:'p9',title:'다 프로젝트',reason:'unreadable'},{projectId:'p8',title:'라 프로젝트',reason:'clash',source:'ra-film'}];
  assert.match(resultsBoardView(b),/다 프로젝트의 전용 주소나 결과 목록을 읽지 못했어요\. 라 프로젝트의 「ra-film」 이름표에 다른 영상의 결과가 있어요\. 그 프로젝트의 「결과」 칸에서 확인해 주세요\./);
  const empty=state();empty.data.items=[];empty.sel='';
  assert.match(resultsBoardView(empty),/이 달에 셀 영상이 없어요\./);
  const quiet=state('2026-11');quiet.data.items=quiet.data.items.filter(item=>item.status!=='links');quiet.sel='';
  assert.match(resultsBoardView(quiet),/이 달에 남은 차례가 없어요\. 「전체」에서 올린 회차를 볼 수 있어요\./);
});

test('앱 잇기: 머리 「결과」 → 받은편지함(늦게 불러오는 직원 모듈), 서버 · 초기화 · 그리기 분기, 주소 저장은 보낸 날을 지킨다',()=>{
  const app=read('app.mjs'),views=read('views.mjs'),server=readFileSync(new URL('./server.mjs',import.meta.url),'utf8'),sw=read('sw.js'),css=read('staff.css');
  assert.match(views,/performance:'성과 · 매출'/);
  assert.match(views,/\$\{btn\(STAFF_HEAD\.performance,'results-board',perf\?'aria-current="page"':'','quiet staff-tab'\)\}/);
  assert.match(views,/const home=!s\.project&&!s\.brands&&!s\.ledger&&!s\.board&&!s\.roster&&!s\.admin,/);
  assert.match(app,/if\(action==='results-board'&&s\.mode==='staff'\)\{withLeave\(async\(\)=>\{resetContext\(\);await openBoard\(\);\}\);return;\}/);
  assert.match(app,/boardLoading\|\|=import\('\.\/results-board-view\.mjs'\)/);
  assert.match(app,/\(s\.user\?\(s\.admin\?adminView\(\):s\.board\?boardView\(\):\(s\.brands\?brandsView\(\)/);
  assert.match(app,/pendingRemote=null;s\.board=null;s\.ledger=null;/);
  assert.match(app,/request\('\/api\/pulse\/results'\+\(month\?'\?month='\+encodeURIComponent\(month\):''\),options\(\)\)/);
  assert.match(app,/places:film\.places\.map\(place=>\(\{name:String\(place\.name\|\|''\)\.trim\(\),medium:String\(place\.medium\|\|''\)\.trim\(\)\}\)\),\.\.\.\(film\.sentOn\?\{sentOn:film\.sentOn\}:\{\}\)\}\)\)\};/,'결과 칸에서 주소를 고쳐도 보낸 날이 남는다');
  assert.match(app,/sentOn:b\.data\.today/);
  // 첫 불러오기가 실패해 자료가 없어도 「다시 불러오기」가 듣고, 늦게 온 앞 답은 뒤 답을 덮지 않는다.
  assert.match(app,/if\(button\.dataset\.rbDo==='reload'&&s\.mode==='staff'&&!s\.project&&s\.board\)/);
  assert.match(app,/const ticket=b\.ticket=\(b\.ticket\|\|0\)\+1,fresh=\(\)=>s\.board===b&&b\.ticket===ticket;/);
  assert.match(app,/field\.setAttribute\('aria-invalid','true'\);else field\.removeAttribute\('aria-invalid'\);/);
  assert.match(server,/'desk-view\.mjs','results-board-view\.mjs','demo-film\.mjs'/);
  const routes=readFileSync(new URL('./server-workspace-routes.mjs',import.meta.url),'utf8');
  assert.match(routes,/path==='\/api\/pulse\/results'\|\|path\.startsWith\('\/api\/client-projects\/'\)/);
  assert.equal(sw.includes('results-board-view'),false,'손님 오프라인 목록에 넣지 않는다');
  // 젤리 알약: 달 다섯 칸 · 거르기 두 칸이 같은 홈 규칙을 쓴다. 공용 모서리 0 규칙을 이 판만 되살린다.
  for(const i of [1,2,3,4])assert.ok(css.includes(`html.is-staff .rb-jelly[data-i="${i}"] .rb-pill{transform:translateX(${i*100}%)}`),i);
  assert.match(css,/html\.is-staff #main \.rb-jelly,html\.is-staff #main \.rb-pill,html\.is-staff #main \.rb-jelly button,[^{]*\{border-radius:999px!important\}/);
  assert.match(css,/@media \(prefers-reduced-motion:reduce\)\{html\.is-staff \.rb-pill,html\.is-staff \.rb-row\{transition:none\}\}/);
});

test('받은편지함: 같은 일을 하는 두 단추(주소 고치기 · 결과 칸 열기, 다시 불러오기 셋)는 초점 열쇠가 다르다(검수 후속 11-30)',()=>{
  const view=read('results-board-view.mjs');
  for(const key of ['links','ref'])assert.ok(view.includes('data-rb-do="open-project" data-id="${esc(item.projectId)}" data-key="'+key+'"'),key);
  for(const key of ['act','send','board'])assert.ok(view.includes('data-rb-do="reload" data-key="'+key+'"'),key);
  assert.equal((view.match(/data-rb-do="reload">/g)||[]).length,0,'열쇠 없는 다시 불러오기가 없다');
});
