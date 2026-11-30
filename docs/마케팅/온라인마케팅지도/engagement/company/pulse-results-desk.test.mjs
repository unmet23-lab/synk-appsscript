// PULSE 담당자 「결과」 칸(2026-11-30, 시안 가 「영상 한 편 한 장」). 설계: docs/디자인/PULSE결과화면_20261128/설계.md 6절.
// 화면이 지은 판매 결과 리포트가 서버 검사(normalizeReport)를 그대로 통과하는지, 맞춰 보기가 서버와 같은 규칙인지, 칸이 맞게 그려지는지 본다.
// 견본은 모두 이 파일에서 지은 합성 자료다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeReport,normalizeSalesLinks,salesRunId} from './pulse-marketing.mjs';
import {salesLinkUrl,defaultPeriod,newSalesDraft,salesDraftOf,beforePeriod,salesChecks,salesReportOf,resultsDeskView,rdPreviewHtml,SALES_MENU_PATH} from './public/pulse-app/desk-view.mjs';

const read=name=>readFileSync(new URL('./public/pulse-app/'+name,import.meta.url),'utf8');
const links=()=>normalizeSalesLinks({store:{name:'합성상점',url:'https://shop.example.test/synthetic'},films:[
  {title:'합성 영상',source:'synthetic-film',postedAt:'2026-10-20',places:[{name:'프로필 링크',medium:'profile'},{name:'스토리 링크',medium:'story'},{name:'채널 링크',medium:'channel'}]},
  {title:'둘째 영상',source:'second-film',postedAt:'2026-11-18',places:[{name:'프로필 링크',medium:'profile'}]}]});
const filled=()=>({from:'2026-11-01',to:'2026-11-27',names:['프로필 링크','스토리 링크','채널 링크'],total:['37','41','1,230,000'],rows:[['26','29','870000'],['9','10','300000'],['2','2','60000']],withRef:true,before:'12',after:'29',checked:'2026-11-28 09:30'});
const view=(extra={})=>{const l=links();return resultsDeskView({status:'ready',links:l,film:0,run:'',runs:[],draft:filled(),runKey:'synthetic-film|new',hasRun:false,editing:false,copied:'',project:{title:'합성 프로젝트',customer:'합성상점'},steps:[{key:'review',label:'영상 확인',current:false},{key:'results',label:'결과',current:true}],canEdit:true,...extra});};

test('결과 칸: 자리마다 주소는 가게 주소 뒤에 영상 이름표와 자리 이름표를 붙이고, 가게 주소의 다른 질의는 그대로 둔다',()=>{
  assert.equal(salesLinkUrl('https://shop.example.test/synthetic','synthetic-film','profile'),'https://shop.example.test/synthetic?nt_source=synthetic-film&nt_medium=profile');
  assert.equal(salesLinkUrl('https://shop.example.test/a?item=3','synthetic-film','story'),'https://shop.example.test/a?item=3&nt_source=synthetic-film&nt_medium=story');
  assert.equal(salesLinkUrl('주소 아님','a','b'),'');
});

test('결과 칸: 새 회차의 기본 기간은 한국 날짜로 이번 달 1일부터 어제까지, 1일이면 지난달 전체다',()=>{
  assert.deepEqual(defaultPeriod(Date.parse('2026-11-30T01:00:00Z')),{from:'2026-11-01',to:'2026-11-29'});
  // 한국 시각 12월 1일 오전 8시(UTC 11월 30일 23시)
  assert.deepEqual(defaultPeriod(Date.parse('2026-11-30T23:00:00Z')),{from:'2026-11-01',to:'2026-11-30'});
  const draft=newSalesDraft(links().films[0],Date.parse('2026-11-30T01:00:00Z'));
  assert.deepEqual(draft.names,['프로필 링크','스토리 링크','채널 링크']);
  assert.equal(draft.rows.length,3);assert.equal(draft.checked,'2026-11-30 10:00');assert.equal(draft.withRef,false);
});

test('결과 칸: 참고 숫자의 앞 기간은 같은 날수이고, 영상을 올린 날과 기간 첫날 가운데 이른 날의 전날에 끝난다',()=>{
  assert.deepEqual(beforePeriod('2026-11-01','2026-11-27','2026-10-20'),{from:'2026-09-23',to:'2026-10-19'});
  assert.deepEqual(beforePeriod('2026-11-01','2026-11-27','2026-11-18'),{from:'2026-10-05',to:'2026-10-31'});
  assert.deepEqual(beforePeriod('2026-11-01','2026-11-27',null),{from:'2026-10-05',to:'2026-10-31'});
  assert.equal(beforePeriod('2026-11-27','2026-11-01',null),null);
});

test('결과 칸: 화면이 지은 리포트는 서버 검사를 그대로 통과하고, 회차 이름은 서버 규칙과 같다',()=>{
  const l=links(),report=salesReportOf(l,l.films[0],filled());
  const out=normalizeReport(report);
  assert.equal(out.runId,'2026-11-synthetic-film');assert.equal(salesRunId(out),out.runId);
  assert.equal(out.store.path,SALES_MENU_PATH);assert.equal(out.store.hours,24);
  assert.deepEqual(out.total,{buyers:37,items:41,amount:1230000},'쉼표를 적어도 숫자로 읽는다');
  assert.deepEqual(out.brandSearch,{before:{from:'2026-09-23',to:'2026-10-19',buyers:12},after:{buyers:29}});
  assert.equal(out.measuredAt.from,'2026-10-31T15:00:00.000Z');assert.equal(out.measuredAt.to,'2026-11-27T14:59:59.000Z');
  assert.equal(out.checkedAt,'2026-11-28T00:30:00.000Z');
  // 참고 숫자를 싣지 않으면 null, 올린 날이 기간 안이어도 받는다.
  const second=salesReportOf(l,l.films[1],{...filled(),names:['프로필 링크'],total:['3','3','90000'],rows:[['3','3','90000']],withRef:false});
  assert.equal(normalizeReport(second).brandSearch,null);
  // 올린 리포트로 칸을 다시 채우면 같은 리포트가 나온다(지난 회차 고치기).
  assert.deepEqual(normalizeReport(salesReportOf(l,l.films[0],salesDraftOf(out))),out);
});

test('결과 칸: 맞춰 보기는 서버와 같은 규칙으로 줄을 짚고, 하나라도 맞지 않으면 올리지 않는다',()=>{
  const film=links().films[0],good=salesChecks(filled(),film);
  assert.equal(good.ok,true);assert.ok(good.lines.every(line=>line.ok));
  const bad=change=>{const draft=filled();change(draft);return salesChecks(draft,film);};
  assert.match(bad(d=>{d.total[0]='40';}).lines.find(line=>!line.ok).text,/가장 큰 자리 26명보다 적거나 자리 합 37명보다 많을 수 없어요/);
  assert.match(bad(d=>{d.total[1]='40';}).lines.find(line=>!line.ok).text,/자리 합 41개와 달라요/);
  assert.match(bad(d=>{d.rows[1]=['9','8','300000'];d.total[1]='39';}).lines.find(line=>!line.ok).text,/「스토리 링크」 줄의 상품이 산 분보다 적거나/);
  assert.match(bad(d=>{d.rows[0][2]='';}).lines[0].text,/빈 칸이 있어요/);
  assert.match(bad(d=>{d.checked='2026-11-27 23:00';}).lines.find(line=>!line.ok).text,/잰 기간이 끝난 뒤여야/);
  assert.match(bad(d=>{d.checked='어제';}).lines.find(line=>!line.ok).text,/꼴로 적어 주세요/);
  assert.match(bad(d=>{d.after='';}).lines.find(line=>!line.ok).text,/참고 숫자를 올린다면/);
  assert.match(salesChecks({...filled(),to:'2026-11-10',from:'2026-11-01'},{...film,postedAt:'2026-11-18'}).lines.find(line=>!line.ok).text,/올린 날이 잰 기간보다 뒤/);
  for(const draft of [filled()].map(d=>{d.total[0]='40';return d;})){
    const l=links();assert.throws(()=>normalizeReport(salesReportOf(l,l.films[0],draft)),error=>error.status===400,'맞춰 보기가 막은 숫자는 서버도 막는다');
  }
});

test('결과 칸: 주소가 없으면 주소 고치기부터, 있으면 영상 · 주소 · 숫자 칸과 미리 보기가 서고 맞지 않으면 올리기가 잠긴다',()=>{
  const empty=resultsDeskView({status:'ready',links:null,linksDraft:{store:{name:'합성상점',url:''},films:[{title:'',source:'',postedAt:null,places:[{name:'',medium:''}]}]},project:{title:'합성 프로젝트'},steps:[],canEdit:true});
  assert.match(empty,/<h2 id="rd-lf-h">전용 주소 고치기<\/h2>/);
  assert.match(empty,/data-rd-do="save-links"/);assert.doesNotMatch(empty,/data-rd-do="cancel-links"/,'처음에는 그만두기가 없다');
  // 저장된 묶음에 영상이 없어도 돌아갈 화면이 없으니 그만두기가 없다(카본 검수 11-30).
  const noFilms=resultsDeskView({status:'ready',links:{store:{name:'합성상점',url:'https://shop.example.test/'},films:[]},linksDraft:{store:{name:'합성상점',url:'https://shop.example.test/'},films:[{title:'',source:'',postedAt:null,places:[{name:'',medium:''}]}]},project:{title:'합성 프로젝트'},steps:[],canEdit:true});
  assert.doesNotMatch(noFilms,/data-rd-do="cancel-links"/);
  assert.match(resultsDeskView({status:'ready',links:links(),editing:true,linksDraft:links(),project:{title:'합성 프로젝트'},steps:[],canEdit:true}),/data-rd-do="cancel-links"/);
  // 영상 0편으로 저장한 뒤 고칠 묶음이 없어도 던지지 않고 빈 영상 한 칸을 그린다. 영상이 하나면 빼기가 잠긴다(Fable 검수 11-30 F1).
  const zero=resultsDeskView({status:'ready',links:{store:{name:'합성상점',url:'https://shop.example.test/'},films:[]},linksDraft:null,project:{title:'합성 프로젝트'},steps:[],canEdit:true});
  assert.match(zero,/data-rd-l="films\.0\.title"/);assert.match(zero,/data-rd-do="drop-film" data-i="0" disabled/);
  const two=links();assert.doesNotMatch(resultsDeskView({status:'ready',links:two,editing:true,linksDraft:two,project:{},steps:[],canEdit:true}),/data-rd-do="drop-film" data-i="0" disabled/);
  const html=view();
  assert.match(html,/<h1>결과<\/h1>/);
  assert.match(html,/<button type="button" data-action="tab" data-tab="results" aria-current="step">결과<\/button>/);
  assert.match(html,/class="rd-jelly" role="group" aria-label="영상 고르기" data-n="2" data-i="0"/);
  assert.match(html,/data-url="https:\/\/shop\.example\.test\/synthetic\?nt_source=synthetic-film&amp;nt_medium=story"/);
  assert.match(html,/<p class="rd-tag">synthetic-film<\/p>/);
  assert.match(html,/<h2 id="rd-num-h">11월 숫자 옮기기<\/h2>/);
  assert.match(html,/data-rd-n="total\.0" value="37"/);
  assert.match(html,/<b>37<\/b>/);
  assert.match(html,/<button type="button" class="rd-send" data-rd-do="send">손님에게 보이기<\/button>/);
  assert.match(html,/영상 전 · 9월 23일 ~ 10월 19일/);
  const blocked=view({draft:{...filled(),total:['40','41','1230000']}});
  assert.match(blocked,/<button type="button" class="rd-send" data-rd-do="send" disabled>/);
  assert.match(blocked,/위에서 맞지 않는 줄을 고치면 올릴 수 있어요/);
  // 보기만 하는 직원에게는 올리기와 주소 고치기가 잠긴다.
  assert.match(view({canEdit:false}),/data-rd-do="edit-links" disabled/);
  assert.match(view({canEdit:false}),/data-rd-do="send" disabled/);
  // 단추 글은 올릴 회차(잰 기간 끝달)가 이미 있는지로 정한다. 0명이면 상품 · 금액 대신 아직 없다고 쓴다(카본 검수 11-30).
  const nov={runId:'2026-11-synthetic-film',report:{film:{source:'synthetic-film'}}},oct={runId:'2026-10-synthetic-film',report:{film:{source:'synthetic-film'}}};
  assert.match(view({run:nov.runId,sales:[nov]}),/>고친 숫자로 올리기</);
  assert.doesNotMatch(view({run:nov.runId,sales:[nov]}),/결과가 이미 있어요/);
  // 지난 회차(10월)를 고른 채 끝날을 11월로 옮기면 새 결과다.
  assert.match(view({run:oct.runId,sales:[oct]}),/>손님에게 보이기</);
  // 새 회차인데 그 달 결과가 이미 있으면 덮는다고 미리 알린다.
  const over=view({run:'',sales:[nov]});
  assert.match(over,/이 영상의 11월 결과가 이미 있어요\. 올리면 고친 숫자로 덮여요/);assert.match(over,/>고친 숫자로 올리기</);
  // 그 영상의 첫 결과면 이름과 올린 날이 묶인다고 먼저 알린다. 결과가 있거나, 맞지 않는 줄이 있거나, 보기만 하면 알리지 않는다(Fable 설계 검토 기록-2 지적 2).
  const firstNote=/처음 올리면 이 영상의 이름과 올린 날은 더 고칠 수 없어요/;
  assert.match(view(),firstNote);
  assert.doesNotMatch(over,firstNote);
  assert.doesNotMatch(view({draft:{...filled(),total:['40','41','1230000']}}),firstNote);
  assert.doesNotMatch(view({canEdit:false}),firstNote);
  assert.match(rdPreviewHtml({total:['0','0','0']}),/아직 이 주소로 결제한 분이 없어요/);
  // 받은 글은 평문으로만 들어간다.
  const l=links();l.films[0].title='<b>합성</b>';
  assert.ok(view({links:l}).includes('&lt;b&gt;합성&lt;/b&gt;'));
});

test('결과 칸: 화면 규칙 — 글자 안 스타일 없이(보안 정책), 서비스 이름은 코드에 없고, 젤리 알약은 CSS 규칙으로 옮긴다',()=>{
  const app=read('app.mjs');
  const src=read('desk-view.mjs'),part=src.slice(src.indexOf('// ── 결과 칸(2026-11-30'));
  const body=part.split('\n').filter(line=>!line.trim().startsWith('//')).join('\n');
  assert.doesNotMatch(body,/\bstyle=["'\\]|\son[a-z]+=["']|javascript:/);
  assert.doesNotMatch(body,/네이버|인스타그램|유튜브|카카오|구글/,'가게 · 자리 이름은 담당자가 적는다');
  const css=read('staff.css');
  for(const rule of ['.rd-jelly[data-n="2"] .rd-pill{width:calc((100% - 6px)/2)}','.rd-jelly[data-i="1"] .rd-pill{transform:translateX(100%)}','@media (prefers-reduced-motion:reduce){html.is-staff .rd-pill{transition:none}}'])assert.ok(css.includes(rule),rule);
  // 영상이 셋 이상이면 세로로 쌓고, 알약은 아래로 옮긴다(12편까지)(카본 검수 11-30).
  for(const rule of ['.rd-jelly:not([data-n="2"]){grid-auto-flow:row;','.rd-jelly:not([data-n="2"])[data-i="11"] .rd-pill{transform:translateY(1100%)}','#main .rd-jelly:not([data-n="2"]){border-radius:25px!important}'])assert.ok(css.includes(rule),rule);
  assert.doesNotMatch(css,/\.rd-jelly\[data-n="(?:[3-9]|1[0-2])"\]/);
  // 다시 그린 뒤 초점을 그 칸의 단추 · 칸에 돌려놓는다.
  assert.match(app,/renderResults\(`\.rd \[data-rd-do="copy"\]\[data-key="\$\{CSS\.escape\(key\)\}"\]`,\{remote:true\}\)/);
  assert.match(app,/if\(act==='cancel-links'\)\{if\(!d\.links\?\.films\?\.length\)return;/);
  // 영상이 없는 묶음은 어느 길로 와도 고칠 묶음을 갖고, 연결이 끝나면 결과 칸 상태를 비운다(Fable 검수 11-30 F1 · F3).
  assert.match(app,/if\(s\.salesDesk\?\.projectId===s\.project\.id\)\{ensureLinksDraft\(s\.salesDesk\);return;\}/);
  assert.match(app,/d\.linksDraft=null;ensureLinksDraft\(d\);/);
  assert.match(app,/drafts\.clear\(\);s\.salesDesk=null;pendingRemote=null;/);
  // 올리기가 막히면 쓰던 숫자를 지킨 채 새로 읽는 단추가 오류 줄에 선다.
  assert.match(view({sendError:'그사이 전용 주소 묶음이 바뀌었어요. 새로 불러온 뒤 올려 주세요.'}),/새로 불러온 뒤 올려 주세요\. <button type="button" class="rd-text" data-rd-do="reload">다시 불러오기<\/button><\/p>/);
  assert.match(app,/if\(act==='reload'\)\{d\.sendError='';void fetchResults\(d\);render\(\);return;\}/);
  // 클립보드가 없으면 실패 안내로 간다(Fable 검수 11-30 F5).
  assert.match(app,/Promise\.resolve\(\)\.then\(\(\)=>\{if\(!navigator\.clipboard\?\.writeText\)throw new Error\('no clipboard'\);return navigator\.clipboard\.writeText\(url\);\}\)\.then\(/);
  // 영상 그림은 마지막 완성본의 올린 파일(media.url)이고 영상일 때만 그린다(Fable 검수 11-30 F2).
  const views=read('views.mjs');
  assert.match(views,/filter\(v=>v\.kind==='final'&&v\.media\?\.mimeType\?\.startsWith\('video\/'\)\)\.at\(-1\)/);
  assert.match(views,/filmSrc:final\?safeUrl\(final\.media\.url,\{media:true\}\):''/);
  assert.match(app,/followLocale\(\);loadDesk\(\);checkMarketing\(\);loadMarketingView\(\);checkPeople\(\);loadPeople\(\);loadResults\(\);/);
  assert.match(app,/request\(staffPath\('\/marketing\/links'\),\{\.\.\.options\(\),body\}\)/);
  assert.match(app,/request\(staffPath\('\/marketing\/report'\),\{\.\.\.options\(\),body:\{report\}\}\)/);
});

test('결과 칸: 영상을 올린 날이 비어 있으면 올리지 않는다(올린 날은 첫 결과와 함께 그 이름표에 묶인다, GPT 검수 11-30)',()=>{
  const l=links(),film={...l.films[0],postedAt:null},check=salesChecks(filled(),film);
  assert.equal(check.ok,false);
  assert.deepEqual(check.lines.filter(item=>!item.ok).map(item=>item.text),['영상을 올린 날을 「주소 고치기」에서 먼저 적어 주세요.']);
  assert.equal(salesChecks(filled(),l.films[0]).ok,true);
});

test('결과 칸: 통계에서 단위까지 옮겨도 숫자로 읽고, 빈 칸과 읽지 못한 칸을 따로 알린다(카본 검수 11-30)',()=>{
  const l=links(),unit={...filled(),total:['37명','41개','1,230,000원'],rows:[['26명','29건','870,000원'],['9','10','300000'],['2','2','60000']]};
  assert.equal(salesChecks(unit,l.films[0]).ok,true);
  assert.equal(salesReportOf(l,l.films[0],unit).total.amount,1230000);
  const odd=salesChecks({...filled(),total:['37.5','41','1230000']},l.films[0]).lines.filter(item=>!item.ok).map(item=>item.text);
  assert.deepEqual(odd,['숫자로 읽지 못한 칸이 있어요. 숫자만 옮겨 주세요.']);
  const blank=salesChecks({...filled(),total:['','41','1230000']},l.films[0]).lines.filter(item=>!item.ok).map(item=>item.text);
  assert.deepEqual(blank,['빈 칸이 있어요. 줄마다 세 숫자를 모두 옮겨 주세요.']);
});

test('결과 칸: 달력에 없는 날짜(13월 · 11월 31일)를 적어도 맞춰 보기가 멈추지 않고 그 칸을 짚는다(검수 11-30 판정 사슬 A1)',()=>{
  const film=links().films[0];
  for(const checked of ['2026-13-01 09:30','2026-11-31 09:30','2026-02-30 09:30']){
    const check=salesChecks({...filled(),checked},film);
    assert.equal(check.ok,false,checked);assert.ok(check.lines.some(line=>!line.ok&&line.text.startsWith('통계에서 확인한 때를')),checked);
  }
  for(const to of ['2026-13-01','2026-11-31']){const check=salesChecks({...filled(),to},film);assert.equal(check.ok,false,to);assert.ok(check.lines.some(line=>!line.ok&&line.text==='잰 기간의 시작과 끝 날짜를 확인해 주세요.'),to);}
});
