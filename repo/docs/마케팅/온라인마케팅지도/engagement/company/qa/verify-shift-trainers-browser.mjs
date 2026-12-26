// ACADEMY 강사(강사 명부와 모집 공고, 12-18) 실제 브라우저 확인. 시험 서버(시험 계정, 합성 강사)에 관리자로 들어가
// 1440과 390에서 두 탭을 열고 J와 K, Ctrl K, 오른쪽 클릭, 되돌리기, 고치던 글 지키기, 메모 칸 글쇠, 판 충돌, 긴 자세히 끝까지 밀기,
// 휴대폰 자세히 아래 맥락과 목록 자리 되살리기, 판단을 바꿔도 메모 지키기, 「상시 모집」과 「정정 공지」, 직원과 체험 화면 막기를 눌러 본다.
// 12-19부터 그 자리에서 한 칸 고치기(Enter 저장, 되돌리기), 단계 고르는 메뉴, 다음 할 일 마침, 소개 글 복사, 공고를 할 일로 잡기, 여러 낱말 찾기, 할 일 보기, 붙여 넣어 채우기도 눌러 본다. 모집 공고는 가짜 판(합성 공고)이고 아무 데도 보내지 않는다.
// 설계 docs/SHIFT/강사관리와_모집공고_설계_20261218.md 8절. 결과: SHIFT_TRAINERS_QA_OUT(기본 .tmp/shift-trainers-browser)에 장면별 그림과 report.json.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createAdminBrowserFixture} from './admin-workspace-fixture.mjs';
import {createDemoDataset} from '../demo-service.mjs';
import {launchOwnedBrowser,closeOwnedBrowser} from './owned-browser.mjs';
import {크롬환경} from '../../../../../../tools/lib/크롬조종.js';
const require=createRequire(import.meta.url),{chromium}=require('playwright'),{화면시험}=require('../../../../../../tools/lib/화면시험.cjs');
const kst=(d=0)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+d*86400000));

await 화면시험({분:8},async()=>{
 const output=resolve(process.env.SHIFT_TRAINERS_QA_OUT||'.tmp/shift-trainers-browser');await mkdir(output,{recursive:true});
 let fixture,browser,failure,allow409=false;const report={synthetic:true,production:false,checks:[],failed:[],errors:[],posted:[]};
 const check=(name,ok,detail='')=>{(ok?report.checks:report.failed).push(ok?name:`${name}: ${typeof detail==='string'?detail:JSON.stringify(detail)}`);};
 try{
  fixture=await createAdminBrowserFixture();
  const {base,app,csrf}=fixture;
  const write=async(user,path,body,method='POST')=>{const r=await fetch(base+path,{method,headers:{Cookie:'synk_company_session='+fixture.cookieFor(user),Origin:app.origin,'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
  const subject=(key,level='can',certifiedAt='',expiresAt='')=>({key,level,certifiedAt,expiresAt});
  const seed=async trainer=>{const r=await write(fixture.admin,'/api/shift-trainers',{requestId:randomUUID(),trainer});if(r.status!==201)throw new Error('seed '+r.status+' '+JSON.stringify(r.data));return r.data.item;};
  const lead=await seed({name:'합성 대표 강사',stage:'lead',kind:'staff',regions:['seoul','gyeonggi'],subjects:[subject('ai-basics'),subject('docs','certified',kst(-30),kst(150))],audiences:['office','public'],feeWish:200000,phone:'010-0000-0101',email:'lead@trainers-synthetic.test',
   nextAction:{date:kst(0),text:'1월 출강 일정 묻기'},history:[{date:kst(-20),org:'합성 구청',subject:'AI 문서',hours:3,learners:25,note:''},{date:kst(-50),org:'합성 공단',subject:'AI 특강',hours:2,learners:60,note:''}],consent:'agreed',consentAt:kst(-60)});
  const video=await seed({name:'합성 영상 강사',stage:'active',regions:['online'],subjects:[subject('video')],feeWish:150000,email:'video@trainers-synthetic.test'});
  await seed({name:'합성 서울 영상 강사',stage:'active',regions:['seoul'],subjects:[subject('video')]});
  await seed({name:'합성 홍보 강사',stage:'assignable',homeRegion:'서울 마포구',regions:['gyeonggi'],subjects:[subject('marketing'),subject('digital','assignable')]});
  await seed({name:'합성 양성 강사',stage:'training',kind:'trainee',cohort:'1기',regions:['seoul'],subjects:[subject('docs')]});
  const resting=await seed({name:'합성 쉬는 강사',stage:'resting',regions:['busan'],subjects:[subject('marketing')]});
  await seed({name:'합성 만료 강사',stage:'active',regions:['seoul'],subjects:[subject('docs','certified','2026-01-01','2026-07-01')]});
  const long=await seed({name:'합성 긴 기록 강사',stage:'active',regions:['seoul','incheon'],subjects:[subject('docs'),subject('automation')],career:Array.from({length:30},(_,i)=>`${2000+i}년 합성 경력 줄 ${i+1}`).join('\n'),
   history:Array.from({length:60},(_,i)=>({date:kst(-3*i-1),org:`합성 기관 ${i+1}`,subject:'AI 업무 자동화',hours:2,learners:20,note:'합성 메모'})),note:'긴 자세히 끝까지 밀기 확인용'});
  // 가짜 모집 공고 판(수집 서버가 올린 꼴). 판단은 이 브라우저 안에서만 바뀐다
  const fact=(label,value)=>({label,value});
  const post=(id,title,facts,{deadline=kst(5),screen={status:'pass',reason:'',by:'gpt',at:new Date().toISOString()},decision=null,summary=''}={})=>({id,title,url:`https://example.test/notice/${id}`,source:'합성 공고 게시판',collectedAt:kst(0),firstSeenAt:kst(0),
   facts:[fact('기관','합성 '+id+' 기관'),...facts],summary,take:{where:'강의 영업',how:'',gain:'',cost:'',risk:''},reviewers:['gpt','grok'],foundBy:['gpt'],deadline,screen,decision});
  let rows=[
   post('soon','AI 문서 작성 특강 강사 모집',[fact('모집 분야','AI 문서와 보고서'),fact('지역','서울 마포구'),fact('강의 방식','대면'),fact('강사료','시간당 20만 원'),fact('지원 자격','관련 강의 1년 이상'),fact('제출물','강의 계획서')],{deadline:kst(2),summary:'구청 직원 대상 AI 문서 작성 특강입니다.'}),
   post('mixed','AI 영상 제작 교육 강사 모집',[fact('모집 분야','AI 영상'),fact('지역','서울'),fact('강의 방식','혼합')],{deadline:kst(6)}),
   post('open','어르신 스마트폰 교육 강사 모집',[fact('모집 분야','디지털 기초'),fact('지역','경기 광주시'),fact('강의 방식','대면')],{deadline:''}),
   post('cancel','AI 문서 작성 강사 모집 취소 공고',[fact('바뀐 점','모집 취소(처음 공고: AI 문서 작성 특강 강사 모집)'),fact('모집 분야','AI 문서와 보고서'),fact('지역','서울 마포구'),fact('강의 방식','대면')],{deadline:''}),
   post('past','소상공인 SNS 홍보 강사 모집',[fact('모집 분야','SNS 홍보'),fact('지역','부산'),fact('강의 방식','대면')],{deadline:kst(-3)}),
   post('filtered','코딩 교사 채용',[fact('모집 분야','정보 교과'),fact('지역','대구')],{screen:{status:'filtered',reason:'정규직 채용이라 출강이 아니에요',by:'gpt',at:new Date().toISOString()}}),
   post('expired','지난 AI 특강',[fact('지역','전국')],{deadline:kst(-10),screen:{status:'expired',reason:'마감이 지났어요',by:'gpt',at:new Date().toISOString()}}),
   post('held','AI 업무 자동화 교육 강사',[fact('모집 분야','업무 자동화'),fact('지역','인천')],{decision:{status:'보류',note:'담당자와 통화 뒤 결정',decidedAt:new Date(Date.now()-86400000).toISOString()}}),
  ];
  const board=()=>({section:'lecturer',label:'강사 모집',ready:true,generatedAt:new Date().toISOString(),receivedAt:new Date().toISOString(),canDecide:true,rows});
  browser=await launchOwnedBrowser(chromium,{headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',env:크롬환경()});
  const open=async(user,viewport,label,extra={})=>{
   const context=await browser.newContext({viewport,...extra});
   await context.addCookies([{name:'synk_company_session',value:fixture.cookieFor(user),url:base}]);
   await context.route(/\/api\/collected\/lecturer\/decision$/,async route=>{
    const body=JSON.parse(route.request().postData()||'{}');report.posted.push({label,...body});
    // 실제 서버처럼 note를 보내지 않으면 빈 메모로 저장한다(12-18 화면 Fable P1: 메모를 옮기지 않으면 지워지는 일을 잡는다)
    rows=rows.map(row=>row.id===body.id?{...row,decision:body.status?{status:body.status,note:typeof body.note==='string'?body.note.trim():'',decidedAt:new Date().toISOString()}:null}:row);
    return route.fulfill({status:200,contentType:'application/json; charset=utf-8',body:JSON.stringify(board())});
   });
   await context.route(/\/api\/collected\/lecturer(\?|$)/,route=>route.fulfill({status:200,contentType:'application/json; charset=utf-8',body:JSON.stringify(board())}));
   await context.route(/^https:\/\/example\.test\//,route=>route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:'<!doctype html><title>합성 공고</title><p>합성 공고 원문</p>'}));
   const page=await context.newPage();page.setDefaultTimeout(6000);
   page.on('pageerror',e=>report.errors.push(`${label}: ${e.message}`));page.on('console',m=>{if(m.type()!=='error')return;if(allow409&&/status of 409/.test(m.text()))return;report.errors.push(`${label} console: ${m.text()}`);});
   return {context,page};
  };
  const shot=async(page,name,wait=350)=>{await page.waitForTimeout(wait);await page.screenshot({path:join(output,name+'.png')});};
  const overflow=page=>page.evaluate(()=>document.documentElement.scrollWidth>Math.ceil(window.visualViewport?.width||window.innerWidth)+1);
  const sel=page=>page.evaluate(()=>({sel:trainers.sel,psel:trainers.psel,tab:trainers.tab,edit:trainers.edit?.id||null,current:document.querySelector('#tr-list-body .tr-row[aria-current="true"]')?.dataset.trId||''}));
  const toast=page=>page.evaluate(()=>{const t=document.querySelector('.ws-toast');return t&&!t.hidden?t.innerText.replace(/\s+/g,' ').trim():'';});
  const overlayText=page=>page.evaluate(()=>(document.getElementById('overlay')?.innerText||'').replace(/\s+/g,' ').trim());
  // 가림 확인(현장 노트 OPS-TST-03): 요소 한가운데를 눌렀을 때 그 요소나 그 안의 것이 맞는지
  const hit=(page,selector)=>page.evaluate(sel=>{const el=document.querySelector(sel);if(!el)return false;const r=el.getBoundingClientRect();if(!r.width||!r.height)return false;const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!top&&(top===el||el.contains(top));},selector);

  // ── 1440: 강사 명부 ──
  {
   const {context,page}=await open(fixture.admin,{width:1440,height:900},'1440');
   await page.goto(base+'/?tab=trainers');await page.waitForSelector('#tr-list-body .tr-row');
   const rowNames=await page.$$eval('#tr-list-body .tr-row .ws-rt',xs=>xs.map(x=>x.childNodes[0].textContent));
   check('명부 여덟 줄(보관 없음)',rowNames.length===8,rowNames);
   check('묶음은 활동, 양성, 멈춤',JSON.stringify(await page.$$eval('#tr-list-body .ws-grp',xs=>xs.map(x=>x.childNodes[0].textContent)))==='["활동","양성","멈춤"]');
   check('1440 가로 넘침 없음',!(await overflow(page)));
   check('넓은 화면은 오른쪽 맥락 칸에 어울리는 공고',await page.locator('#tr-props').isVisible()&&/어울리는 모집 공고/.test(await page.locator('#tr-props').innerText()));
   check('넓은 화면에서는 자세히 아래 맥락을 숨긴다',!(await page.locator('#tr-detail .tr-ctx-inline').isVisible()));
   check('인정 만료 표시가 줄에 붙는다',/인정 만료/.test(await page.locator('#tr-list-body').innerText()));
   check('1440 새 강사 단추, 첫 줄, 찾기 칸이 가리지 않는다',await hit(page,'#tr-new')&&await hit(page,'#tr-list-body .tr-row')&&await hit(page,'#tr-q'));
   await shot(page,'01-roster-1440');
   const first=await sel(page);
   await page.keyboard.press('j');let now=await sel(page);
   check('J는 다음 줄',now.sel!==first.sel&&now.current===now.sel,now);
   await page.keyboard.press('k');now=await sel(page);
   check('K는 앞 줄',now.sel===first.sel,now);
   // 오른쪽 클릭 메뉴
   await page.locator(`#tr-row-${resting.id}`).click({button:'right'});
   const menu=await page.locator('#tr-menu').innerText();
   check('오른쪽 클릭 메뉴: 전체 편집, 단계, 연락처 복사, 소개 글 복사, 보관',/전체 편집/.test(menu)&&/쉬는 중/.test(menu)&&/연락처 복사/.test(menu)&&/소개 글 복사/.test(menu)&&/보관/.test(menu),menu);
   await shot(page,'02-menu-1440');
   await page.keyboard.press('Escape');
   check('Esc로 메뉴를 닫고 그 줄로 초점이 돌아온다',await page.locator('#tr-menu').isHidden()&&await page.evaluate(id=>document.activeElement?.id==='tr-row-'+id,resting.id));
   // 보관과 되돌리기
   await page.locator(`#tr-row-${resting.id}`).click({button:'right'});
   await page.locator('#tr-menu .ws-mi',{hasText:'보관'}).click();
   await page.waitForFunction(id=>!document.getElementById('tr-row-'+id),resting.id);
   check('보관하면 줄이 빠지고 되돌리기 알림',/보관했어요/.test(await toast(page))&&/되돌리기/.test(await toast(page)),await toast(page));
   await page.locator('.ws-toast button').click();
   await page.waitForSelector(`#tr-row-${resting.id}`);
   check('되돌리기로 다시 명부에',(await page.$$('#tr-list-body .tr-row')).length===8);
   // 보관 거르기에서 되살리기와 아주 지우기(이름을 보이며 되돌릴 수 없다고 한 번 묻는다)
   await page.locator(`#tr-row-${resting.id}`).click({button:'right'});
   await page.locator('#tr-menu .ws-mi',{hasText:'보관'}).click();
   await page.waitForFunction(id=>!document.getElementById('tr-row-'+id),resting.id);
   await page.locator('#tr-seg-archived').click();
   await page.waitForSelector(`#tr-row-${resting.id}`);
   await page.locator(`#tr-row-${resting.id}`).click();
   check('보관한 강사는 자세히에 되살리기와 아주 지우기',await page.locator('#tr-btn-restore').isVisible()&&await page.locator('#tr-btn-delete').isVisible()&&/보관한 강사예요/.test(await page.locator('#tr-detail').innerText()));
   await page.locator('#tr-btn-delete').click();
   await page.waitForSelector('#tr-del-confirm');
   check('아주 지우기는 이름을 보이며 되돌릴 수 없다고 묻는다',/합성 쉬는 강사/.test(await overlayText(page))&&/되돌릴 수 없어요/.test(await overlayText(page)),await overlayText(page));
   await shot(page,'02b-delete-ask-1440');
   await page.locator('#tr-del-confirm').click();
   await page.waitForFunction(id=>!document.getElementById('tr-row-'+id)&&!document.getElementById('tr-del-confirm'),resting.id);
   const gone=await (await fetch(base+'/api/shift-trainers?archived=1',{headers:{Cookie:'synk_company_session='+fixture.cookieFor(fixture.admin)}})).json();
   check('아주 지운 강사는 서버의 보관 목록에서도 사라진다',gone.items.length===0&&gone.total===7,{items:gone.items.length,total:gone.total});
   await page.locator('#tr-seg-all').click();
   await page.waitForSelector(`#tr-row-${lead.id}`);
   // 편집: E, 메모 칸 글쇠, 다른 줄 누르면 묻기, Ctrl Enter 저장
   await page.locator(`#tr-row-${lead.id}`).click();
   await page.keyboard.press('e');await page.waitForSelector('#tr-form');
   check('E는 그 자리에서 편집 칸',await page.locator('#tr-form').isVisible()&&!(await page.locator('#overlay').innerText()).trim());
   await page.locator('#tr-f-note').click();await page.keyboard.type('jknE/1 합성 메모');
   now=await sel(page);
   check('메모 칸에서 친 J, K, N, E, /는 아무 일도 하지 않는다',now.sel===lead.id&&now.edit===lead.id&&(await page.locator('#tr-f-note').inputValue()).includes('jknE/1 합성 메모'),now);
   await shot(page,'03-edit-1440');
   await page.locator(`#tr-row-${video.id}`).click();
   await page.waitForFunction(()=>/고치던 글이 있어요/.test(document.getElementById('overlay')?.innerText||''));
   check('고치는 중 다른 줄을 누르면 저장, 버리기, 계속 쓰기를 묻는다',/저장/.test(await overlayText(page))&&/버리기/.test(await overlayText(page))&&/계속 쓰기/.test(await overlayText(page)));
   await shot(page,'04-leave-ask-1440');
   await page.locator('#overlay [data-tr-action="leave-keep"]').click();
   now=await sel(page);
   check('계속 쓰기는 그 자리에 남고 쓴 글을 지킨다',now.sel===lead.id&&now.edit===lead.id&&(await page.locator('#tr-f-note').inputValue()).includes('합성 메모'),now);
   await page.locator('#tr-f-note').click();await page.keyboard.press('Control+Enter');
   await page.waitForFunction(()=>!document.getElementById('tr-form'));
   check('Ctrl Enter로 저장하면 자세히에 메모가 보인다',/jknE\/1 합성 메모/.test(await page.locator('#tr-detail').innerText()));
   // 판 충돌: 화면에서 고치는 사이 다른 관리자가 먼저 고친다
   await page.locator(`#tr-row-${video.id}`).click();await page.keyboard.press('e');await page.waitForSelector('#tr-form');
   await page.locator('#tr-f-feeNote').fill('화면에서 쓴 강사료 메모');
   const current=(await (await fetch(base+'/api/shift-trainers',{headers:{Cookie:'synk_company_session='+fixture.cookieFor(fixture.otherAdmin)}})).json()).items.find(item=>item.id===video.id);
   const changed=await write(fixture.otherAdmin,'/api/shift-trainers/'+video.id,{revision:current.revision,trainer:{...current,stage:'assignable',feeWish:180000}},'PUT');
   check('다른 관리자의 고치기(시험 준비)',changed.status===200,changed);
   // 이 판 충돌 장면의 409는 일부러 낸 것이라 콘솔 오류에서 뺀다
   allow409=true;await page.keyboard.press('Control+Enter');
   await page.waitForSelector('.tr-conflict');
   const conflict=await page.locator('.tr-conflict').innerText();
   check('409면 쓴 글을 지키고 바뀐 칸과 지금 저장된 내용을 옆에 보인다',/단계/.test(conflict)&&/배정 후보/.test(conflict)&&/희망 강사료/.test(conflict)&&(await page.locator('#tr-f-feeNote').inputValue())==='화면에서 쓴 강사료 메모'&&/지금 저장된 내용/.test(await page.locator('#tr-props').innerText()),conflict);
   await shot(page,'05-conflict-1440');
   const mineNote=await page.locator('#tr-mine-note').innerText();
   await page.locator('[data-tr-action="conflict-mine"]').click();
   await page.waitForFunction(()=>!document.getElementById('tr-form'));
   allow409=false;
   check('내 글로 저장',/화면에서 쓴 강사료 메모/.test(await page.locator('#tr-detail').innerText()));
   const kept=(await (await fetch(base+'/api/shift-trainers',{headers:{Cookie:'synk_company_session='+fixture.cookieFor(fixture.otherAdmin)}})).json()).items.find(item=>item.id===video.id);
   check('내 글로 저장해도 다른 관리자가 바꾼 단계와 강사료는 남는다',kept.stage==='assignable'&&kept.feeWish===180000&&/위에 보이는 값은 그대로 남아요/.test(mineNote),{stage:kept.stage,feeWish:kept.feeWish,mineNote});
   // ── 12-19 쓰는 사람 쪽 다듬기: 그 자리에서 한 칸 고치기, 바로 바꾸기와 되돌리기, 소개 글, 공고를 할 일로, 여러 낱말 찾기, 할 일 보기, 붙여 넣어 채우기 ──
   await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:base});
   const clip=()=>page.evaluate(()=>navigator.clipboard.readText());
   const focusId=()=>page.evaluate(()=>document.activeElement?.id||'');
   const prText=id=>page.locator('#tr-pr-'+id).innerText();
   const waitToast=re=>page.waitForFunction(source=>{const t=document.querySelector('.ws-toast');return !!t&&!t.hidden&&new RegExp(source).test(t.innerText);},re.source);
   await page.locator(`#tr-row-${lead.id}`).click();
   await page.waitForSelector('#tr-pr-regions');
   const qa=await page.$$eval('#tr-detail .tr-qa > *',xs=>xs.map(x=>x.innerText.trim()));
   check('자세히 머리 아래 바로 하기: 전화 걸기, 메일 쓰기, 연락처 복사, 소개 글 복사',JSON.stringify(qa)==='["전화 걸기","메일 쓰기","연락처 복사","소개 글 복사"]',qa);
   check('오늘 할 일은 노란 점의 다음 할 일 줄',await page.locator('#tr-detail .tr-nextbar.is-due').isVisible()&&/1월 출강 일정 묻기/.test(await page.locator('#tr-detail .tr-nextbar').innerText()));
   check('빈 덩이는 머리 줄만, 같은 안내 글을 되풀이하지 않는다',await page.locator('#tr-blk-evaluations.is-empty').count()===1&&!/아직 (없어요|적은)/.test(await page.locator('#tr-detail').innerText()));
   check('넓은 화면 오른쪽 칸은 숫자 셋과 어울리는 공고, 가운데와 같은 글은 되풀이하지 않는다',/강의/.test(await page.locator('#tr-props .v6-nums').innerText())&&!/최근 강의/.test(await page.locator('#tr-props').innerText()));
   check('1440 자세히 가로 넘침 없음',!(await overflow(page)));
   await shot(page,'03a-detail-1440');
   // 출강 지역 줄을 누르면 그 자리에서 고르고 저장, 되돌리기
   await page.locator('#tr-pr-regions').click();
   await page.waitForSelector('#tr-form[data-tr-sec="regions"]');
   check('속성 줄을 누르면 그 칸만 속성 표 안에서 연다',await page.locator('.tr-pg-edit #tr-form').isVisible()&&!(await page.locator('#tr-f-name').count()));
   await page.locator('label[for="tr-f-regions-busan"],#tr-f-regions-busan').first().click();
   await shot(page,'03b-section-regions-1440');
   await page.locator('#tr-btn-save').click();
   await page.waitForFunction(()=>!document.getElementById('tr-form'));
   await waitToast(/출강 지역을 저장했어요/);
   check('출강 지역을 그 자리에서 저장하고 초점은 그 줄로',/부산/.test(await prText('regions'))&&(await focusId())==='tr-pr-regions',{text:await prText('regions'),focus:await focusId()});
   await page.locator('.ws-toast button').first().click();
   await page.waitForFunction(()=>!/부산/.test(document.getElementById('tr-pr-regions')?.innerText||''));
   check('되돌리기는 출강 지역만 앞 값으로',/서울/.test(await prText('regions'))&&/jknE\/1 합성 메모/.test(await page.locator('#tr-detail').innerText()));
   // 한 줄 칸은 Enter로 저장
   await page.locator('#tr-em-home').click();
   await page.waitForFunction(()=>document.activeElement?.id==='tr-f-homeRegion');
   await page.keyboard.type('합성시 합성구');await page.keyboard.press('Enter');
   await page.waitForFunction(()=>!document.getElementById('tr-form'));
   check('한 줄 칸은 Enter로 저장',/합성시 합성구/.test(await prText('homeRegion')),await prText('homeRegion'));
   // 체크박스에서도 Enter로 저장
   await page.locator('#tr-pr-audiences').click();await page.waitForSelector('#tr-f-audiences-office');
   const wasOffice=await page.locator('#tr-f-audiences-office').isChecked();
   await page.locator('#tr-f-audiences-office').focus();await page.keyboard.press('Space');await page.keyboard.press('Enter');
   await page.waitForFunction(()=>!document.getElementById('tr-form'));
   await waitToast(/가르쳐 본 대상을 저장했어요/);
   check('체크박스에서도 Enter로 저장',/직장인/.test(await prText('audiences'))!==wasOffice,{wasOffice,text:await prText('audiences')});
   await page.locator('.ws-toast button').first().click();
   await page.waitForFunction(was=>/직장인/.test(document.getElementById('tr-pr-audiences')?.innerText||'')===was,wasOffice);
   // 긴 값은 자르지 않고 줄을 바꿔 다 보인다
   await page.locator('#tr-em-availability').click();await page.waitForSelector('#tr-f-availability');
   const longTime='평일은 화요일과 목요일 오후 두 시부터 여섯 시까지, 토요일은 오전만 됩니다. 1월 셋째 주는 다른 기관 출강이 잡혀 있어 어렵고, 지방은 하루 전에 내려갈 수 있을 때만 받습니다.';
   await page.locator('#tr-f-availability').fill(longTime);await page.keyboard.press('Control+Enter');
   await page.waitForFunction(()=>!document.getElementById('tr-form'));
   const cut=await page.evaluate(()=>{const el=document.querySelector('#tr-pr-availability .tr-pv-t'),r=el.getBoundingClientRect(),row=document.getElementById('tr-pr-availability').getBoundingClientRect();return {text:el.textContent,wide:el.scrollWidth-el.clientWidth,tall:Math.round(r.height),inRow:r.bottom<=row.bottom+1};});
   check('긴 값은 자르지 않고 줄을 바꿔 다 보인다',cut.text===longTime&&cut.wide<=1&&cut.tall>30&&cut.inRow,cut);
   await shot(page,'03b2-long-value-1440');
   // 한 칸을 쓰다가 E 단추로 넓히면 쓴 글과 그사이 바꾼 단계가 함께 남는다
   await page.locator('#tr-b-note').click();
   await page.waitForSelector('#tr-f-note');
   const keepNote=await page.locator('#tr-f-note').inputValue();
   await page.locator('#tr-f-note').fill(keepNote+' 넓히기 확인');
   await page.locator('#tr-pr-stage').click();await page.waitForSelector('#tr-menu:not([hidden])');
   await page.locator('#tr-menu .ws-mi',{hasText:'활동 중'}).click();
   await waitToast(/「활동 중」 단계로 옮겼어요/);
   check('다른 칸을 쓰는 중에 단계를 바꿔도 쓰던 상자는 그대로',(await page.locator('#tr-f-note').inputValue())===keepNote+' 넓히기 확인');
   await page.locator('#tr-btn-edit').click();
   await page.waitForSelector('#tr-f-name');
   check('전체 편집으로 넓히면 쓰던 글과 바꾼 단계가 함께 있다',(await page.locator('#tr-f-note').inputValue())===keepNote+' 넓히기 확인'&&(await page.locator('#tr-f-stage').inputValue())==='active'&&!(await page.locator('#tr-conflict').count()));
   await page.locator('#tr-f-note').fill(keepNote);await page.locator('#tr-f-stage').selectOption('lead');
   await page.keyboard.press('Control+Enter');
   await page.waitForFunction(()=>!document.getElementById('tr-form'));
   await waitToast(/강사 정보를 저장했어요/);
   check('저장하면 단계와 메모가 원래 값으로',/대표 강사/.test(await prText('stage'))&&!/넓히기 확인/.test(await page.locator('#tr-detail').innerText()));
   // 강의 이력 더하기: 빈 줄 하나만 열고 Enter로 저장
   await page.locator('#tr-add-history-v').click();
   await page.waitForSelector('#tr-f-history-2-org');
   check('강의 이력 더하기는 새 줄 하나만 열고 초점은 날짜 칸',(await focusId())==='tr-f-history-2-date'&&!(await page.locator('#tr-f-history-0-org').count()),await focusId());
   await page.locator('#tr-f-history-2-org').fill('합성 도서관');await page.locator('#tr-f-history-2-subject').fill('AI 특강');await page.locator('#tr-f-history-2-hours').fill('1.5');
   await shot(page,'03c-history-add-1440');
   await page.locator('#tr-f-history-2-hours').press('Enter');
   await page.waitForFunction(()=>!document.getElementById('tr-form'));
   check('강의 이력을 더해 덩이 개수와 줄이 바로 바뀐다',/합성 도서관/.test(await page.locator('#tr-blk-history').innerText())&&(await page.locator('#tr-blk-history .ws-n').innerText()).trim()==='3');
   // 저장된 줄 하나를 열면 아래 줄 왼쪽에 「이 줄 지우기」, 누르면 바로 지우고 되돌리기로 되살린다
   await page.locator('#tr-blk-history .tr-hrow',{hasText:'합성 도서관'}).click();
   await page.waitForSelector('#tr-row-delete');
   check('저장된 줄을 열면 「이 줄 지우기」만 있고 줄 안의 지우기는 없다',!(await page.locator('#tr-form [data-tr-action="del-row"]').count())&&(await page.locator('#tr-row-delete').innerText()).trim()==='이 줄 지우기');
   await shot(page,'03c2-history-row-1440');
   await page.locator('#tr-row-delete').click();
   await waitToast(/강의 이력 한 줄을 지웠어요/);
   check('이 줄 지우기는 바로 지우고 고치기 상자를 닫는다',!(await page.locator('#tr-form').count())&&!/합성 도서관/.test(await page.locator('#tr-blk-history').innerText())&&(await page.locator('#tr-blk-history .ws-n').innerText()).trim()==='2');
   await page.locator('.ws-toast button').first().click();
   await page.waitForFunction(()=>/합성 도서관/.test(document.getElementById('tr-blk-history')?.innerText||''));
   check('되돌리기로 지운 줄을 되살린다',(await page.locator('#tr-blk-history .ws-n').innerText()).trim()==='3');
   // 단계 줄: 고르는 메뉴, 화살표와 Enter, 되돌리기
   await page.locator('#tr-pr-stage').click();
   await page.waitForSelector('#tr-menu:not([hidden])');
   check('단계 줄은 지금 값에 표시한 고르는 메뉴를 연다',(await page.locator('#tr-menu .ws-mi[aria-checked="true"]').innerText()).trim()==='대표 강사'&&await page.evaluate(()=>document.activeElement?.getAttribute('aria-checked')==='true'));
   await shot(page,'03d-pick-stage-1440');
   await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
   await waitToast(/「활동 중」 단계로 옮겼어요/);
   check('고르면 바로 저장하고 초점은 단계 줄로',/활동 중/.test(await prText('stage'))&&(await focusId())==='tr-pr-stage',{text:await prText('stage'),focus:await focusId()});
   await page.locator('.ws-toast button').first().click();
   await page.waitForFunction(()=>/대표 강사/.test(document.getElementById('tr-pr-stage')?.innerText||''));
   check('단계 되돌리기',true);
   // 열린 메뉴의 줄을 다시 누르면 닫히고, 오른쪽을 누르거나 누른 채 밀어 낸 뒤에도 다음 한 번에 열린다
   const menuOpen=()=>page.evaluate(()=>Boolean(document.querySelector('#tr-menu:not([hidden])')));
   const menuSteps=[];
   await page.locator('#tr-pr-stage').click();menuSteps.push(await menuOpen());
   await page.locator('#tr-pr-stage').click();menuSteps.push(await menuOpen());
   await page.locator('#tr-pr-stage').click();menuSteps.push(await menuOpen());
   await page.locator('#tr-pr-stage').click({button:'right'});menuSteps.push(await menuOpen());
   await page.locator('#tr-pr-stage').click();menuSteps.push(await menuOpen());
   const stageBox=await page.locator('#tr-pr-stage').boundingBox();
   await page.mouse.move(stageBox.x+40,stageBox.y+stageBox.height/2);await page.mouse.down();await page.mouse.move(stageBox.x+40,stageBox.y+stageBox.height+160);await page.mouse.up();menuSteps.push(await menuOpen());
   await page.locator('#tr-pr-stage').focus();await page.keyboard.press('Enter');menuSteps.push(await menuOpen());
   check('고르는 메뉴는 같은 줄을 다시 누르면 닫히고, 끝나지 않은 누름 뒤에도 한 번에 열린다',JSON.stringify(menuSteps)===JSON.stringify([true,false,true,false,true,false,true]),menuSteps);
   await page.keyboard.press('Escape');
   // 다음 할 일 마침과 되돌리기
   await page.locator('#tr-next-done').click();
   await waitToast(/다음 할 일을 마쳤어요/);
   check('마치면 다음 할 일 줄이 빠지고 「할 일 정하기」가 선다',!(await page.locator('#tr-detail .tr-nextbar').count())&&await page.locator('#tr-qa-next').isVisible());
   await page.locator('.ws-toast button').first().click();
   await page.waitForSelector('#tr-detail .tr-nextbar');
   check('되돌리기로 다음 할 일을 되살린다',/1월 출강 일정 묻기/.test(await page.locator('#tr-detail .tr-nextbar').innerText()));
   // 소개 글 복사: 연락처, 강사료, 메모는 빼고
   await page.locator('#tr-qa-intro').click();
   await waitToast(/소개 글을 복사했어요/);
   const intro=await clip();
   check('소개 글은 과목, 지역, 강의 이력을 담고 전화, 이메일, 강사료, 메모는 넣지 않는다',intro.split('\n')[0].trim()==='합성 대표 강사'&&/강의 과목: /.test(intro)&&/출강 지역: 서울, 경기/.test(intro)&&/합성 구청/.test(intro)&&!/010-0000-0101|lead@|200,000|jknE/.test(intro),intro);
   // 오른쪽 칸의 어울리는 공고를 할 일로 잡기
   await page.locator(`#tr-row-${video.id}`).click();
   await page.waitForSelector('#tr-props .tr-ctx-act');
   await page.locator('#tr-props .tr-ctx-act').first().click();
   await page.waitForSelector('#tr-detail .tr-nextbar');
   const prep=await page.locator('#tr-detail .tr-nextbar').innerText();
   check('공고를 할 일로 잡으면 다음 할 일에 공고 이름과 마감 날짜',/AI 영상 제작 교육 강사 모집 지원 준비, (?:\d+년 )?\d+월 \d+일 마감/.test(prep)&&/할 일로 잡음/.test(await page.locator('#tr-props').innerText()),prep);
   await shot(page,'03e-prep-1440');
   // 이미 할 일이 있는 강사는 무엇이 바뀌는지 보이고 묻는다. 그대로 두면 바뀌지 않고, 바꾸면 되돌릴 수 있다
   await page.locator(`#tr-row-${lead.id}`).click();
   await page.waitForFunction(()=>/1월 출강 일정 묻기/.test(document.querySelector('#tr-detail .tr-nextbar')?.innerText||''));
   await page.locator('#tr-props .tr-ctx-act').first().click();
   await page.waitForSelector('#tr-prep-confirm');
   const askText=await page.locator('#overlay .modal').innerText();
   check('이미 있는 할 일은 지금 할 일과 바꿀 할 일을 보이고 묻는다',/1월 출강 일정 묻기/.test(askText)&&/지원 준비/.test(askText)&&/그대로 두기/.test(askText)&&(await focusId())==='tr-prep-confirm',{askText,focus:await focusId()});
   await shot(page,'03e2-prep-ask-1440');
   await page.locator('#overlay [data-action="close-modal"]',{hasText:'그대로 두기'}).click();
   check('그대로 두면 할 일이 바뀌지 않는다',/1월 출강 일정 묻기/.test(await page.locator('#tr-detail .tr-nextbar').innerText())&&!(await page.locator('#overlay .modal').count()));
   await page.locator('#tr-props .tr-ctx-act').first().click();
   await page.locator('#tr-prep-confirm').click();
   await waitToast(/다음 할 일을 이 공고 지원 준비로 바꿨어요/);
   check('바꾸면 이 공고가 다음 할 일이 된다',/지원 준비/.test(await page.locator('#tr-detail .tr-nextbar').innerText()));
   await page.locator('.ws-toast button').first().click();
   await page.waitForFunction(()=>/1월 출강 일정 묻기/.test(document.querySelector('#tr-detail .tr-nextbar')?.innerText||''));
   check('되돌리면 앞 할 일로 돌아간다',true);
   // 길게 쓴 글은 Esc로 닫을 때 묻는다
   await page.locator('#tr-b-note').click();
   await page.waitForSelector('#tr-f-note');
   const noteBefore=await page.locator('#tr-f-note').inputValue();
   await page.locator('#tr-f-note').fill(noteBefore+' 다음 달 공공기관 과정에 들어가기 전에 교안과 실습 자료를 한 번 더 맞춰 보기로 했다.');
   await page.keyboard.press('Escape');
   await page.waitForSelector('#tr-leave-save');
   check('길게 쓴 글은 닫기 전에 묻는다',/고치던 글이 있어요/.test(await page.locator('#overlay .modal').innerText()));
   await page.locator('#overlay [data-tr-action="leave-drop"]').click();
   check('버리면 칸이 닫히고 저장된 글이 남는다',!(await page.locator('#tr-form').count())&&!/교안과 실습 자료/.test(await page.locator('#tr-detail').innerText()));
   // 전체 편집에서도 Esc로 묻고, 계속 쓰기를 누르면 쓰던 글이 남는다
   await page.keyboard.press('e');await page.waitForSelector('#tr-f-name');
   await page.locator('#tr-f-cohort').fill('9기');await page.keyboard.press('Escape');
   await page.waitForSelector('#tr-leave-save');
   await page.locator('#overlay [data-tr-action="leave-keep"]').click();
   check('전체 편집도 Esc로 묻고, 계속 쓰면 쓰던 글이 남는다',(await page.locator('#tr-f-cohort').inputValue())==='9기');
   await page.keyboard.press('Escape');await page.waitForSelector('#tr-leave-save');await page.locator('#overlay [data-tr-action="leave-drop"]').click();
   await page.waitForFunction(()=>!document.getElementById('tr-form'));
   // 이력이 예순 줄인 강사: 같은 줄을 다른 관리자가 먼저 고치고 다른 줄도 함께 고쳤다. 바뀐 줄이 먼저 보이고, 내 글로 저장해도 남의 줄이 남는다
   await page.locator(`#tr-row-${long.id}`).click();await page.waitForSelector('#tr-hrow-history-1');
   await page.locator('#tr-hrow-history-1').click();await page.waitForSelector('#tr-f-history-1-note');
   await page.locator('#tr-f-history-1-note').fill('화면에서 쓴 메모');
   const longNow=(await (await fetch(base+'/api/shift-trainers',{headers:{Cookie:'synk_company_session='+fixture.cookieFor(fixture.otherAdmin)}})).json()).items.find(item=>item.id===long.id);
   const others=longNow.history.map((row,i)=>i<2?{...row,learners:35+i}:row).concat({date:kst(0),org:'합성 새 기관',subject:'AI 업무 자동화',hours:3,learners:15,note:''});
   check('다른 관리자의 이력 고치기(시험 준비)',(await write(fixture.otherAdmin,'/api/shift-trainers/'+long.id,{revision:longNow.revision,trainer:{...longNow,history:others}},'PUT')).status===200);
   allow409=true;await page.keyboard.press('Control+Enter');await page.waitForSelector('#tr-conflict');allow409=false;
   const rowsBox=(await page.locator('#tr-conflict').innerText());
   check('이력 충돌 상자는 바뀐 줄과 새 줄을 먼저 보인다',/합성 기관 1,[^\n]*35명/.test(rowsBox)&&/합성 기관 2,[^\n]*36명/.test(rowsBox)&&/합성 새 기관/.test(rowsBox)&&/그대로인 줄 58건/.test(rowsBox)&&/「[^」]*합성 기관 2」 줄이 내 글로 바뀌어요/.test(rowsBox),rowsBox);
   await shot(page,'05b-history-conflict-1440');
   await page.locator('#tr-conflict [data-tr-action="conflict-mine"]').click();
   await page.waitForFunction(()=>!document.getElementById('tr-form'));
   const longAfter=(await (await fetch(base+'/api/shift-trainers',{headers:{Cookie:'synk_company_session='+fixture.cookieFor(fixture.otherAdmin)}})).json()).items.find(item=>item.id===long.id).history;
   check('내 글로 저장해도 다른 관리자가 고친 줄과 더한 줄이 남는다',longAfter.length===61&&longAfter[0].org==='합성 기관 1'&&longAfter[0].learners===35&&longAfter[1].org==='합성 기관 2'&&longAfter[1].note==='화면에서 쓴 메모'&&longAfter.at(-1).org==='합성 새 기관',longAfter.slice(0,2));
   await page.locator(`#tr-row-${video.id}`).click();
   // 소개 글에 연락처나 금액으로 보이는 글이 남으면 복사하기 전에 보인다. 창에서 고쳐 복사해도 명부는 그대로다
   await page.locator(`#tr-row-${lead.id}`).click();await page.waitForFunction(()=>/1월 출강 일정 묻기/.test(document.querySelector('#tr-detail .tr-nextbar')?.innerText||''));
   await page.evaluate(()=>navigator.clipboard.writeText('앞서 복사해 둔 글'));
   const careerWas=await page.evaluate(()=>trCurrentTrainer().career);
   await page.evaluate(()=>{const t=trCurrentTrainer();t.career=(t.career?t.career+'\n':'')+'인스타그램 hapseong.ai\n보통 2시간에 40 받습니다';});
   await page.locator('#tr-qa-intro').click();await page.waitForSelector('#tr-intro-text');
   const introAsk=await page.locator('#overlay .modal').innerText(),picked=await page.evaluate(()=>{const box=document.getElementById('tr-intro-text'),r=box.getBoundingClientRect();return {text:box.value.slice(box.selectionStart,box.selectionEnd),focus:document.activeElement===box,top:box.scrollTop,inside:r.bottom<=innerHeight};});
   check('연락처나 금액으로 보이는 글이 남으면 복사하기 전에 보이고 첫 줄을 골라 둔다',/2줄 있어요/.test(introAsk)&&picked.text==='인스타그램 hapseong.ai'&&picked.focus&&picked.inside&&(await clip())==='앞서 복사해 둔 글',{introAsk,picked});
   await shot(page,'03j-intro-ask-1440');
   await page.keyboard.press('Delete');await page.locator('#tr-intro-go').click();await waitToast(/확인한 소개 글을 복사했어요/);
   const introFixed=await clip();
   check('창에서 고친 글이 복사되고 명부의 글은 그대로다',!/hapseong/.test(introFixed)&&/40 받습니다/.test(introFixed)&&!(await page.locator('#overlay .modal').count())&&(await page.evaluate(()=>trCurrentTrainer().career)).includes('hapseong'),introFixed.slice(0,200));
   await page.evaluate(was=>{trCurrentTrainer().career=was;},careerWas);
   await page.locator(`#tr-row-${video.id}`).click();
   // 여러 낱말 찾기
   const allRows=(await page.$$('#tr-list-body .tr-row')).length;
   await page.locator('#tr-q').fill('영상 서울');
   await page.waitForFunction(()=>document.querySelectorAll('#tr-list-body .tr-row').length===1);
   const found=await page.$$eval('#tr-list-body .tr-row .ws-rt',xs=>xs.map(x=>x.childNodes[0].textContent));
   check('「영상 서울」은 두 조건이 모두 맞는 강사만',JSON.stringify(found)==='["합성 서울 영상 강사"]'&&(await page.locator('#tr-list-body .tr-qhint').innerText()).trim()==='「AI 영상」 과목, 「서울」 출강으로 찾았어요.',found);
   await shot(page,'03f-search-1440');
   // 「서울」: 서울 출강 강사를 먼저, 서울에 살기만 하는 강사는 다른 묶음에
   await page.locator('#tr-q').fill('서울');
   await page.waitForFunction(()=>/다른 칸에 적힌 강사/.test(document.getElementById('tr-list-body')?.innerText||''));
   const splitGroups=await page.$$eval('#tr-list-body .ws-grp',xs=>xs.map(x=>x.childNodes[0].textContent)),splitLast=await page.$$eval('#tr-list-body .tr-row .ws-rt',xs=>xs.at(-1).childNodes[0].textContent);
   check('찾기는 조건에 맞는 강사와 다른 칸에 적힌 강사를 나눠 보인다',JSON.stringify(splitGroups)==='["찾은 조건에 맞는 강사","다른 칸에 적힌 강사"]'&&splitLast==='합성 홍보 강사'&&/아래에 따로 모았어요/.test(await page.locator('#tr-list-body .tr-qhint').innerText()),{splitGroups,splitLast});
   await shot(page,'03f2-search-split-1440');
   await page.locator('#tr-q').fill('');
   await page.waitForFunction(n=>document.querySelectorAll('#tr-list-body .tr-row').length===n,allRows);
   // 할 일 보기
   await page.locator('#tr-seg-todo').click();
   await page.waitForFunction(()=>document.querySelectorAll('#tr-list-body .tr-row').length===2);
   const todo=await page.$$eval('#tr-list-body .ws-grp',xs=>xs.map(x=>x.childNodes[0].textContent));
   check('할 일 보기는 다음 할 일이 있는 강사만 날짜 묶음으로',JSON.stringify(todo)==='["오늘","앞으로"]'&&/1월 출강 일정 묻기/.test(await page.locator('#tr-list-body').innerText()),todo);
   await shot(page,'03g-todo-1440');
   await page.locator('#tr-seg-all').click();
   await page.waitForFunction(n=>document.querySelectorAll('#tr-list-body .tr-row').length===n,allRows);
   // 새 강사: 소개 글을 붙여 넣으면 빈칸을 채우고 저장까지
   await page.locator('#tr-new').click();
   await page.waitForSelector('#tr-paste');
   const pasted=['합성붙임 강사','연락처: 010-0000-0909 / paste@trainers-synthetic.test','인스타그램 instagram.com/synthetic_trainer','출강 가능 지역: 서울, 인천','강의 대상: 직장인, 소상공인','블로그 주소: https://blog.naver.com/synthetic','2025년 공공기관 AI 교육 (1시간 특강)','희망 강사료: 시간당 12만 원','생성형 AI 업무 활용 강의 3년'].join('\n');
   await page.evaluate(text=>navigator.clipboard.writeText(text),pasted);
   await page.locator('#tr-paste').focus();await page.keyboard.press('Control+V');
   await page.waitForFunction(()=>document.getElementById('tr-f-name')?.value==='합성붙임');
   const filled=await page.evaluate(()=>({phone:document.getElementById('tr-f-phone').value,email:document.getElementById('tr-f-email').value,fee:document.getElementById('tr-f-feeWish').value,seoul:document.getElementById('tr-f-regions-seoul').checked,incheon:document.getElementById('tr-f-regions-incheon').checked,office:document.getElementById('tr-f-audiences-office').checked,link:document.getElementById('tr-f-links-0-url')?.value,label:document.getElementById('tr-f-links-0-label')?.value,ai:document.getElementById('tr-f-subject-on-ai-basics').checked}));
   check('붙여 넣으면 이름, 연락처, 지역, 대상, 강사료, 링크, 과목을 채운다',filled.phone==='010-0000-0909'&&filled.email==='paste@trainers-synthetic.test'&&filled.fee==='120000'&&filled.seoul&&filled.incheon&&filled.office&&filled.link==='https://instagram.com/synthetic_trainer'&&filled.label==='인스타그램'&&filled.ai,filled);
   await waitToast(/채웠어요\. 맞는지 보고 저장해 주세요/);
   check('채운 칸을 알림으로 알리고, 알림은 한 자리에 하나만 뜨며 글이 잘리지 않는다',await page.evaluate(()=>{const t=document.querySelector('.ws-toast'),s=t.querySelector('span');return !document.getElementById('toast').matches('.show,.visible')&&s.scrollWidth<=s.clientWidth+1&&s.scrollHeight<=s.clientHeight+1;}),await toast(page));
   await shot(page,'03h-paste-new-1440');
   await page.locator('#tr-f-name').click();await page.keyboard.press('Control+Enter');
   await page.waitForFunction(()=>!document.getElementById('tr-form'));
   check('붙여 넣어 채운 새 강사를 그대로 저장한다',/합성붙임/.test(await page.locator('#tr-detail').innerText())&&/인스타그램/.test(await page.locator('#tr-detail').innerText()));
   // 긴 자세히를 끝까지 밀어도 제목줄, 사이드바, 상태줄, 목록 자리가 그대로
   await page.locator(`#tr-row-${long.id}`).click();
   const before=await page.evaluate(()=>({list:document.getElementById('tr-list-body').scrollTop,title:document.querySelector('.ws-titlebar')?.getBoundingClientRect().top,side:document.getElementById('ws-side')?.getBoundingClientRect().top,top:document.getElementById('tr-top').getBoundingClientRect().top}));
   const after=await page.evaluate(()=>{const d=document.getElementById('tr-dscroll');d.scrollTop=d.scrollHeight;return new Promise(done=>requestAnimationFrame(()=>done({scrolled:d.scrollTop>400,list:document.getElementById('tr-list-body').scrollTop,title:document.querySelector('.ws-titlebar')?.getBoundingClientRect().top,side:document.getElementById('ws-side')?.getBoundingClientRect().top,top:document.getElementById('tr-top').getBoundingClientRect().top,
    status:(()=>{const s=document.querySelector('.ws-statusbar');if(!s)return null;const r=s.getBoundingClientRect();return r.bottom<=innerHeight+1&&r.height>0;})(),doc:document.scrollingElement.scrollTop})));});
   check('긴 자세히 끝까지 밀어도 틀과 목록 자리가 그대로',after.scrolled&&after.list===before.list&&after.title===before.title&&after.side===before.side&&after.top===before.top&&after.status!==false&&after.doc===0,{before,after});
   await shot(page,'06-long-detail-bottom-1440');
   // Ctrl K
   await page.locator('#tr-d-title').click();
   await page.keyboard.press('Control+k');await page.waitForSelector('#overlay [data-wscmd-results]');
   await page.keyboard.type('강사');await page.waitForTimeout(250);
   const actions=await page.$$eval('#overlay [data-wscmd-exec]',xs=>xs.map(x=>x.dataset.wscmdExec));
   check('Ctrl K에 강사 명부 열기, 강사 모집 공고 열기, 새 강사 추가',['trainers-roster','trainers-postings','trainers-new'].every(id=>actions.includes(id)),actions);
   await shot(page,'07-command-1440');
   await page.locator('#overlay [data-wscmd-exec="trainers-postings"]').click();
   await page.waitForSelector('#tr-app[data-tr-tab="postings"] #tr-list-body .tr-prow');
   check('Ctrl K로 모집 공고 탭을 열고 주소에 칸이 남는다',new URL(page.url()).searchParams.get('section')==='postings',page.url());
   // ── 1440: 모집 공고 ──
   const groups=await page.$$eval('#tr-list-body .ws-grp',xs=>xs.map(x=>x.childNodes[0].textContent));
   check('공고 묶음은 다가오는 마감, 상시 모집, 정정 공지, 지난 마감',JSON.stringify(groups)==='["다가오는 마감","상시 모집","정정 공지","지난 마감"]',groups);
   check('상시 모집 공고의 마감 자리에 「상시 모집」',(await page.locator('#tr-prow-open .ws-rtime').innerText()).trim()==='상시 모집');
   check('취소 공지 줄은 「정정 공지」이고 강사 수를 세지 않는다',(await page.locator('#tr-prow-cancel .ws-rtime').innerText()).trim()==='정정 공지'&&(await page.locator('#tr-prow-cancel .tr-rn').count())===0);
   await page.locator('#tr-prow-cancel').click();
   const cancelDetail=await page.locator('#tr-detail').innerText(),cancelProps=await page.locator('#tr-props').innerText();
   check('정정 공지 자세히는 바뀐 점을 보라고 알리고, 맥락 칸은 강사를 견주지 않는다',/마감 날짜가 없는 정정 공지예요/.test(cancelDetail)&&/바뀐 점/.test(cancelDetail)&&/정정 공지라 강사를 견주지 않아요/.test(cancelProps)&&!/합성 대표 강사/.test(cancelProps),{cancelProps});
   await shot(page,'08b-notice-1440');
   const views=await page.$$eval('#tr-seg button',xs=>xs.map(x=>x.innerText.replace(/\s+/g,'')));
   check('보기 넷과 수',JSON.stringify(views)==='["새로들어옴5","판단함1","걸러짐1","지남1"]',views);
   await page.locator('#tr-prow-mixed').click();
   const mixedProps=await page.locator('#tr-props').innerText();
   check('혼합 공고는 지역이 맞는 강사와 온라인 강사를 함께 센다',/합성 서울 영상 강사/.test(mixedProps)&&/합성 영상 강사/.test(mixedProps)&&/온라인 강사도 함께/.test(mixedProps),mixedProps);
   await page.locator('#tr-prow-soon').click();
   const soonProps=await page.locator('#tr-props').innerText();
   check('서울 문서 공고: 대표 강사는 세고, 만료 강사는 「인정 만료」, 양성 강사는 「양성 중」',/합성 대표 강사/.test(soonProps)&&/인정 만료/.test(soonProps)&&/합성 만료 강사/.test(soonProps)&&/양성 중/.test(soonProps)&&!/합성 영상 강사/.test(soonProps),soonProps);
   check('사실 칸: 제출물은 「제출 서류」로',/제출 서류/.test(await page.locator('#tr-detail').innerText()));
   check('1440 공고 가로 넘침 없음',!(await overflow(page)));
   await shot(page,'08-postings-1440');
   const decTop=await page.evaluate(()=>{const top=id=>document.querySelector(id)?.getBoundingClientRect().top??-1;return {title:top('#tr-d-title'),dec:top('#tr-detail .tr-dec'),facts:top('#tr-detail .tr-facts')};});
   const rowFit=await page.$$eval('#tr-list-body .tr-prow',xs=>xs.map(x=>{const r=x.getBoundingClientRect(),t=x.querySelector('.ws-rtime').getBoundingClientRect(),n=x.querySelector('.tr-rn')?.getBoundingClientRect();return [Math.round(r.right-t.right),n?Math.round(r.right-n.right):null];}));
   check('공고 줄의 마감과 맞는 강사 수가 같은 오른쪽 끝에 맞고 줄 안에 있다',rowFit.every(([a,b])=>a>=0&&(b===null||Math.abs(a-b)<=1))&&new Set(rowFit.map(([a])=>a)).size===1,rowFit);
   check('판단 단추는 제목과 사실 사이에 있고 가리지 않는다',decTop.title>0&&decTop.title<decTop.dec&&decTop.dec<decTop.facts&&await hit(page,'#tr-dec-1')&&await hit(page,'#tr-dec-4'),decTop);
   await page.locator('#tr-prow-soon').focus();
   await page.keyboard.press('1');
   await page.waitForFunction(()=>!document.getElementById('tr-prow-soon'));
   check('1은 「지원할 것」, 되돌리기 알림',/「지원할 것」으로 골랐어요/.test(await toast(page)),await toast(page));
   await page.locator('.ws-toast button').click();
   await page.waitForSelector('#tr-prow-soon');
   const sent=report.posted.filter(row=>row.label==='1440'&&row.id==='soon');
   check('되돌리기는 앞 판단(없음)으로 돌리고 지금 판단 때를 함께 보낸다',sent.length===2&&sent[0].status==='써 볼 것'&&sent[0].expectedDecidedAt===null&&sent[1].status===''&&typeof sent[1].expectedDecidedAt==='string',sent);
   await page.locator('#tr-prow-soon').click({button:'right'});
   const pmenu=await page.locator('#tr-menu').innerText();
   check('공고 오른쪽 클릭: 원문 열기, 판단 넷, 주소 복사',['원문 열기','지원할 것','지원함','보류','넘김','주소 복사'].every(word=>pmenu.includes(word)),pmenu);
   await page.keyboard.press('Escape');
   const [popup]=await Promise.all([page.waitForEvent('popup'),page.locator('#tr-prow-soon').press('Enter')]);
   check('Enter는 원문을 새 창으로',/example\.test\/notice\/soon/.test(popup.url()),popup.url());await popup.close();
   // 판단을 바꿔도 수집 자료 화면에서 적은 메모는 남고, 되돌리기는 메모까지 되돌리며, 같은 판단은 다시 보내지 않는다(12-18 화면 Fable P1)
   await page.locator('#tr-pseg-decided').click();
   await page.waitForSelector('#tr-prow-held');
   await page.locator('#tr-prow-held').click();
   check('판단한 공고 자세히에 수집 자료 화면에서 적은 메모',/담당자와 통화 뒤 결정/.test(await page.locator('#tr-detail').innerText()));
   await page.locator('#tr-prow-held').focus();await page.keyboard.press('1');
   await page.waitForFunction(()=>/「지원할 것」으로 골랐어요/.test(document.getElementById('tr-detail')?.innerText||''));
   let heldSent=report.posted.filter(row=>row.label==='1440'&&row.id==='held');
   const heldDetail=await page.locator('#tr-detail').innerText();
   check('판단을 바꿔도 메모를 함께 보내 지우지 않는다',heldSent.length===1&&heldSent[0].status==='써 볼 것'&&heldSent[0].note==='담당자와 통화 뒤 결정'&&/담당자와 통화 뒤 결정/.test(heldDetail),{heldSent,heldDetail});
   await page.locator('.ws-toast button').click();
   await page.waitForFunction(()=>/「보류」로 골랐어요/.test(document.getElementById('tr-detail')?.innerText||''));
   heldSent=report.posted.filter(row=>row.label==='1440'&&row.id==='held');
   check('되돌리기는 앞 판단과 메모를 함께 되돌린다',heldSent.length===2&&heldSent[1].status==='보류'&&heldSent[1].note==='담당자와 통화 뒤 결정'&&/담당자와 통화 뒤 결정/.test(await page.locator('#tr-detail').innerText()),heldSent);
   await shot(page,'08c-held-note-1440');
   await page.locator('#tr-prow-held').focus();await page.keyboard.press('3');await page.waitForTimeout(300);
   check('이미 고른 판단을 다시 누르면 보내지 않는다',report.posted.filter(row=>row.label==='1440'&&row.id==='held').length===2);
   await context.close();
  }
  // 휴대폰 목록이 창보다 길어야 「민 뒤 열고 돌아오기」를 잴 수 있다. 끝남 단계라 공고 견주기에는 세지 않고, 경력이 길어 자세히도 창보다 길다(12-18 화면 Fable P2)
  // 서울 AI 문서 강사라 자세히 아래에 어울리는 공고가 붙어, 거기서 다른 탭으로 건너가는 길도 잴 수 있다(12-18 화면 Fable r2 FA1)
  for(let i=1;i<=12;i++)await seed({name:`합성 끝난 강사 ${i}`,stage:'ended',regions:['seoul'],subjects:[subject('docs')],career:Array.from({length:30},(_,j)=>`${1990+j}년 합성 지난 경력 ${j+1}`).join('\n')});
  // ── 390: 휴대폰 ──
  {
   const {context,page}=await open(fixture.admin,{width:390,height:844},'390',{deviceScaleFactor:2,isMobile:true,hasTouch:true});
   await page.goto(base+'/?tab=trainers');await page.waitForSelector('#tr-list-body .tr-row');
   check('390 목록 먼저, 자세히는 닫힘',await page.locator('#tr-list').isVisible()&&!(await page.locator('#tr-detail').isVisible()));
   check('390 가로 넘침 없음',!(await overflow(page)));
   await shot(page,'09-roster-390');
   await page.locator(`#tr-row-${lead.id}`).tap();
   await page.waitForSelector('#tr-inbox[data-detail="open"]');
   const leadInline=await page.locator('#tr-detail .tr-ctx-inline').innerText();
   check('390 자세히 아래에 어울리는 모집 공고가 붙는다',await page.locator('#tr-detail .tr-ctx-inline').isVisible()&&/어울리는 모집 공고/.test(leadInline));
   check('390 어울리는 공고에 마감 없는 정정 공지는 없다',/AI 문서 작성 특강 강사 모집/.test(leadInline)&&!/취소 공고/.test(leadInline),leadInline);
   check('390 자세히를 열면 아래 탭 줄을 숨긴다',!(await page.locator('.ws-tabbar').isVisible().catch(()=>false)));
   check('390 자세히 가로 넘침 없음',!(await overflow(page)));
   check('390 목록으로, 편집 단추가 가리지 않는다',await hit(page,'#tr-detail .ws-mback button')&&await hit(page,'#tr-detail [data-tr-action="edit"]'));
   await shot(page,'10-roster-390-detail');
   await page.locator('#tr-pr-regions').tap();
   await page.waitForSelector('#tr-form[data-tr-sec="regions"]');
   check('390 속성 줄을 누르면 그 자리에서 고치고 가로 넘침이 없다',!(await overflow(page))&&await hit(page,'#tr-btn-save')&&await hit(page,'#tr-btn-cancel'));
   await page.locator('#tr-form').scrollIntoViewIfNeeded();
   await shot(page,'10a-section-390');
   await page.locator('#tr-btn-cancel').tap();
   await page.waitForFunction(()=>!document.getElementById('tr-form'));
   await page.evaluate(()=>window.scrollTo(0,0));
   await page.locator('#tr-detail .ws-mback button').tap();
   await page.waitForSelector('#tr-inbox[data-detail="closed"]');
   check('390 목록으로 돌아온다',await page.locator('#tr-list').isVisible());
   // 쓰던 글을 닫고 목록이나 다른 탭으로 간 뒤에도 알림의 되돌리기가 그 강사의 쓰던 칸을 연다(12-19 검수 B1)
   await page.locator(`#tr-row-${lead.id}`).tap();await page.waitForSelector('#tr-inbox[data-detail="open"]');
   const reopened=()=>page.waitForFunction(()=>document.getElementById('tr-inbox')?.dataset.detail==='open'&&document.getElementById('tr-f-homeRegion')?.value==='합성 되살릴 글').then(()=>true,()=>false);
   const dropText=async()=>{await page.locator('#tr-btn-cancel').tap();await page.waitForFunction(()=>!document.getElementById('tr-form'));await page.evaluate(()=>window.scrollTo(0,0));await page.locator('#tr-detail .ws-mback button').tap();await page.waitForSelector('#tr-inbox[data-detail="closed"]');};
   await page.locator('#tr-pr-homeRegion').tap();await page.waitForSelector('#tr-f-homeRegion');await page.locator('#tr-f-homeRegion').fill('합성 되살릴 글');
   await dropText();await page.locator('.ws-toast button').tap();
   check('390 목록으로 나간 뒤 누른 되돌리기가 쓰던 칸을 다시 연다',await reopened()&&await hit(page,'#tr-btn-save'));
   await shot(page,'10a-reopen-390');
   await dropText();await page.locator('#tr-tab-postings').tap();await page.waitForSelector('#tr-app[data-tr-tab="postings"]');await page.locator('.ws-toast button').tap();
   check('390 모집 공고로 옮긴 뒤 누른 되돌리기도 강사의 쓰던 칸을 다시 연다',await reopened()&&await page.locator('#tr-app[data-tr-tab="roster"]').count()===1&&await hit(page,'#tr-btn-save'));
   await dropText();await page.waitForFunction(()=>document.querySelector('.ws-toast')?.hidden!==false);
   check('390 되살리지 않은 글은 저장되지 않는다',!/되살릴/.test(await page.locator('#tr-list').innerText()));
   // 휴대폰은 #main이 아니라 창이 스크롤한다. 목록을 끝까지 민 뒤 맨 아래 줄을 열면 자세히는 맨 위에서 열리고, 돌아오면 읽던 자리로 간다(12-18 화면 Fable P2)
   const listY=await page.evaluate(async()=>{window.scrollTo(0,document.scrollingElement.scrollHeight);await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));return Math.round(window.scrollY);});
   const farId=await page.$$eval('#tr-list-body .tr-row',xs=>xs.at(-1)?.dataset.trId||'');
   await page.locator(`#tr-row-${farId}`).tap();
   await page.waitForSelector('#tr-inbox[data-detail="open"]');
   await page.waitForFunction(id=>trainers.sel===id&&/합성 지난 경력 30/.test(document.getElementById('tr-detail')?.innerText||''),farId);
   await page.waitForTimeout(150);
   const opened=await page.evaluate(()=>({win:Math.round(window.scrollY),main:Math.round(document.querySelector('.synk-workspace .workspace-main.main')?.scrollTop||0),room:Math.round(document.scrollingElement.scrollHeight-innerHeight)}));
   check('390 목록을 민 뒤 연 자세히는 맨 위에서 열린다',listY>150&&opened.room>150&&opened.win===0&&opened.main===0&&await hit(page,'#tr-detail .ws-mback button'),{listY,opened});
   await page.locator('#tr-detail .ws-mback button').tap();
   await page.waitForSelector('#tr-inbox[data-detail="closed"]');
   await page.waitForTimeout(150);
   const backY=await page.evaluate(()=>Math.round(window.scrollY));
   check('390 목록으로 돌아오면 읽던 자리로',Math.abs(backY-listY)<=2&&await hit(page,`#tr-row-${farId}`),{listY,backY});
   await shot(page,'10b-roster-390-back-to-place');
   // 목록을 민 자리에서 연 강사의 어울리는 공고로 건너가고, 그 공고의 어울리는 강사로 다시 건너간 뒤 「목록」을 누르면 앞 탭에서 적어 둔 자리가 아니라 강사 명부 맨 위가 열린다(12-18 화면 Fable r2 FA1)
   await page.locator(`#tr-row-${farId}`).tap();
   await page.waitForSelector('#tr-inbox[data-detail="open"]');
   await page.waitForFunction(id=>trainers.sel===id&&/합성 지난 경력 30/.test(document.getElementById('tr-detail')?.innerText||''),farId);
   const toPost=page.locator('#tr-detail .tr-ctx-inline [data-tr-action="go-posting"]').first();
   await toPost.scrollIntoViewIfNeeded();
   const deepY=await page.evaluate(()=>Math.round(window.scrollY));
   await toPost.tap();
   await page.waitForFunction(()=>trainers.tab==='postings'&&document.querySelector('#tr-inbox[data-detail="open"]'));
   await page.waitForTimeout(150);
   const postY=await page.evaluate(()=>Math.round(window.scrollY));
   check('390 강사 자세히 아래에서 공고로 건너가면 공고 자세히가 맨 위에서 열린다',deepY>150&&postY===0&&await hit(page,'#tr-detail .ws-mback button'),{deepY,postY});
   const toTrainer=page.locator('#tr-detail .tr-ctx-inline [data-tr-action="go-trainer"]').first();
   await toTrainer.scrollIntoViewIfNeeded();
   await toTrainer.tap();
   await page.waitForFunction(()=>trainers.tab==='roster'&&document.querySelector('#tr-inbox[data-detail="open"]'));
   await page.waitForTimeout(150);
   const crossY=await page.evaluate(()=>Math.round(window.scrollY));
   await page.locator('#tr-detail .ws-mback button').tap();
   await page.waitForSelector('#tr-inbox[data-detail="closed"]');
   await page.waitForTimeout(150);
   const homeY=await page.evaluate(()=>Math.round(window.scrollY));
   check('390 두 번 건너간 뒤 「목록」은 강사 명부 맨 위를 연다',crossY===0&&homeY===0&&await hit(page,'#tr-q'),{listY,crossY,homeY});
   await shot(page,'10c-roster-390-cross-back');
   await page.evaluate(()=>window.scrollTo(0,0));
   // 긴 기록 강사(경력 30줄, 강의 이력 60건)를 열고 실제로 밀리는 칸을 찾아 끝까지 민다(12-18 화면 검수 C2)
   await page.locator(`#tr-row-${long.id}`).tap();
   await page.waitForSelector('#tr-inbox[data-detail="open"]');
   await page.waitForFunction(()=>/합성 기관 60/.test(document.getElementById('tr-detail')?.innerText||''));
   const bottom=await page.evaluate(async()=>{
    let scroller=null;
    for(let el=document.getElementById('tr-dscroll');el;el=el.parentElement){if(/(auto|scroll)/.test(getComputedStyle(el).overflowY)&&el.scrollHeight>el.clientHeight+1){scroller=el;break;}}
    scroller=scroller||document.scrollingElement;
    const before=scroller.scrollTop;scroller.scrollTop=scroller.scrollHeight;
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    const ctx=document.querySelector('#tr-detail .tr-ctx-inline')?.getBoundingClientRect();
    return {scroller:scroller.id||String(scroller.className).slice(0,60)||scroller.tagName,moved:Math.round(scroller.scrollTop-before),atEnd:scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-2,
     ctxSeen:!!ctx&&ctx.height>0&&ctx.top<innerHeight&&ctx.bottom<=innerHeight+1,ctxBottom:ctx?Math.round(ctx.bottom):null,vh:innerHeight};
   });
   check('390 긴 자세히를 끝까지 밀면 아래 맥락까지 다 보인다',bottom.moved>400&&bottom.atEnd&&bottom.ctxSeen,bottom);
   check('390 끝까지 민 뒤에도 목록으로, 편집 단추가 가리지 않는다',await hit(page,'#tr-detail .ws-mback button')&&await hit(page,'#tr-detail [data-tr-action="edit"]'));
   await shot(page,'11-roster-390-detail-bottom');
   const oldest=await page.evaluate(()=>{const li=[...document.querySelectorAll('#tr-detail .tr-hl li')].find(x=>/합성 기관 60(?!\d)/.test(x.innerText));if(!li)return {found:false};li.scrollIntoView({block:'center'});const r=li.getBoundingClientRect(),top=document.elementFromPoint(r.left+Math.min(40,r.width/2),r.top+r.height/2);return {found:true,last:li===li.parentElement.lastElementChild,hit:!!top&&(top===li||li.contains(top))};});
   check('390 맨 아래 강의 이력(가장 오래된 기록)까지 가리지 않고 닿는다',oldest.found&&oldest.last&&oldest.hit,oldest);
   await page.locator('#tr-detail .ws-mback button').tap();
   await page.waitForSelector('#tr-inbox[data-detail="closed"]');
   await page.locator('#tr-tab-postings').tap();
   await page.waitForSelector('#tr-app[data-tr-tab="postings"] #tr-prow-open');
   check('390 상시 모집 공고의 마감 자리에 「상시 모집」',(await page.locator('#tr-prow-open .ws-rtime').innerText()).trim()==='상시 모집');
   check('390 긴 자세히를 끝까지 민 뒤 돌아와 연 모집 공고도 찾기 칸이 가리지 않는다',await hit(page,'#tr-pq'),await page.evaluate(()=>Math.round(window.scrollY)));
   await shot(page,'12-postings-390');
   await page.locator('#tr-prow-mixed').tap();
   await page.waitForSelector('#tr-inbox[data-detail="open"]');
   const inline=await page.locator('#tr-detail .tr-ctx-inline').innerText();
   await page.waitForTimeout(150);
   check('390 공고 자세히는 맨 위에서 열려 목록으로 단추가 가리지 않는다',await page.evaluate(()=>Math.round(window.scrollY))===0&&await hit(page,'#tr-detail .ws-mback button'));
   check('390 공고 자세히 아래에 어울리는 강사',/어울리는 강사/.test(inline)&&/합성 영상 강사/.test(inline),inline);
   check('390 공고 자세히 가로 넘침 없음',!(await overflow(page)));
   await shot(page,'13-postings-390-detail');
   await context.close();
  }
  // ── 빈칸 많은 강사(12-19): 키보드만으로 이어 채우기, 공고에서 「지역 적기」, 휴대폰에서 손가락으로 ──
  const bare=await seed({name:'합성 빈칸 강사',stage:'active',subjects:[subject('docs'),subject('video')]});
  const bare2=await seed({name:'합성 빈칸 둘째',stage:'active',subjects:[subject('digital')]});
  {
   const {context,page}=await open(fixture.admin,{width:1440,height:900},'빈칸 1440');
   await page.goto(base+'/?tab=trainers');await page.waitForSelector('#tr-row-'+bare.id);
   await page.locator('#tr-row-'+bare.id).click();await page.waitForSelector('#tr-em-contact');
   const focusId=()=>page.evaluate(()=>document.activeElement?.id||'');
   const closed=()=>page.waitForFunction(()=>!document.getElementById('tr-form'));
   const labels=await page.$$eval('#tr-detail .tr-em-x',xs=>xs.map(x=>x.innerText.trim()));
   check('빈 칸은 적는 단추 여섯으로 모이고 「비어 있음」 줄이 없다',JSON.stringify(labels)==='["연락처","출강 지역","가르쳐 본 대상","강사료","가능한 시간","사는 지역"]'&&!/비어 있음/.test(await page.locator('#tr-detail').innerText()),labels);
   check('빈 칸 단추가 가리지 않고 가로 넘침이 없다',await hit(page,'#tr-em-contact')&&await hit(page,'#tr-em-home')&&!(await overflow(page)));
   check('오른쪽 칸: 지역을 적으면 더 볼 공고 수와 단추',/출강 지역을 적으면 지역이 정해진 공고 \d건도/.test(await page.locator('#tr-props').innerText())&&await hit(page,'#tr-props .tr-gain button'),await page.locator('#tr-props').innerText());
   await shot(page,'15-sparse-1440');
   // 손을 떼지 않고 채우기: Enter, 쓰기, Enter. 저장하면 다음 빈 칸 단추로 간다
   await page.locator('#tr-em-contact').focus();await page.keyboard.press('Enter');
   await page.waitForFunction(()=>document.activeElement?.id==='tr-f-phone');
   await shot(page,'15a-sparse-contact-1440');
   await page.keyboard.type('010-0000-0202');await page.keyboard.press('Enter');await closed();
   check('전화를 적고 Enter하면 줄로 올라오고 초점은 다음 빈 칸 단추로',/010-0000-0202/.test(await page.locator('#tr-pr-phone').innerText())&&(await focusId())==='tr-em-regions',await focusId());
   check('전화만 적으면 남은 단추는 「이메일」',(await page.locator('#tr-em-contact').innerText()).trim()==='이메일');
   await page.keyboard.press('Enter');await page.waitForSelector('#tr-form[data-tr-sec="regions"]');
   check('입력 상자는 단추 줄 바로 아래에 열린다',await page.evaluate(()=>{const a=document.querySelector('.tr-em').getBoundingClientRect(),b=document.querySelector('.tr-pg-edit').getBoundingClientRect();return Math.abs(b.top-a.bottom)<=2;}));
   await shot(page,'15b-sparse-regions-1440');
   await page.keyboard.press('Escape');await closed();
   check('Esc는 연 단추로 돌아온다',(await focusId())==='tr-em-regions',await focusId());
   // 공고에서 「지역 적기」
   await page.locator('#tr-tab-postings').click();await page.waitForSelector('#tr-prow-open');
   check('맞는 강사가 있으면 「맞는 강사 n명」',/^맞는 강사 \d+명$/.test((await page.locator('#tr-prow-soon .tr-rn').innerText()).trim()),await page.locator('#tr-prow-soon .tr-rn').innerText());
   await page.locator('#tr-prow-soon').click();
   const props=await page.locator('#tr-props').innerText();
   check('출강 지역이 빈 강사는 「출강 지역을 적으면 맞는 강사」로 따로 보인다',/출강 지역을 적으면 맞는 강사/.test(props)&&/합성 빈칸 강사/.test(props)&&!/합성 빈칸 둘째/.test(props),props);
   await shot(page,'16-posting-unplaced-1440');
   await page.locator('#tr-props [data-tr-action="go-regions"][data-tr-id="'+bare.id+'"]').click();
   await page.waitForSelector('#tr-app[data-tr-tab="roster"] #tr-form[data-tr-sec="regions"]');
   check('「지역 적기」는 그 강사의 출강 지역 칸을 바로 연다',(await sel(page)).sel===bare.id&&await hit(page,'#tr-btn-save'));
   await page.locator('label[for="tr-f-regions-seoul"],#tr-f-regions-seoul').first().click();
   await page.locator('#tr-btn-save').click();await closed();
   check('지역을 적으면 줄로 올라오고 오른쪽 칸의 안내가 사라진다',/서울/.test(await page.locator('#tr-pr-regions').innerText())&&(await page.locator('#tr-props .tr-gain').count())===0);
   await context.close();
  }
  {
   const {context,page}=await open(fixture.admin,{width:390,height:844},'빈칸 390',{deviceScaleFactor:2,isMobile:true,hasTouch:true});
   await page.goto(base+'/?tab=trainers');await page.waitForSelector('#tr-row-'+bare2.id);
   const seg=await page.evaluate(()=>{const box=document.getElementById('tr-seg'),last=box.lastElementChild.getBoundingClientRect();return {right:Math.round(last.right),width:innerWidth,wide:box.scrollWidth-box.clientWidth};});
   check('390 거르기 줄이 잘리지 않는다',seg.right<=seg.width,seg);
   await page.locator('#tr-row-'+bare2.id).tap();await page.waitForSelector('#tr-inbox[data-detail="open"] #tr-em-home');
   const small=await page.$$eval('#tr-detail .tr-em-x',xs=>xs.map(x=>Math.round(x.getBoundingClientRect().height)).filter(h=>h<36));
   check('390 빈 칸 단추는 손가락으로 누를 만큼 크고 넘치지 않는다',!small.length&&!(await overflow(page))&&await hit(page,'#tr-em-contact'),small);
   await shot(page,'17-sparse-390');
   await page.locator('#tr-em-fee').tap();await page.waitForSelector('#tr-form[data-tr-sec="fee"]');
   await page.locator('#tr-f-feeWish').fill('15만 원');
   check('390 강사료 칸을 열어도 저장 단추가 가리지 않는다',await hit(page,'#tr-btn-save')&&!(await overflow(page)));
   await shot(page,'17a-sparse-390-fee');
   await page.locator('#tr-btn-save').tap();await page.waitForFunction(()=>!document.getElementById('tr-form'));
   check('390 적은 강사료가 줄로 올라온다',/150,000/.test(await page.locator('#tr-pr-fee').innerText())&&!(await page.locator('#tr-em-fee').count()),await page.locator('#tr-pr-fee').innerText());
   await page.locator('#tr-detail .ws-mback button').tap();await page.waitForSelector('#tr-inbox[data-detail="closed"]');
   await page.locator('#tr-tab-postings').tap();await page.waitForSelector('#tr-prow-soon');
   await page.locator('#tr-prow-soon').tap();await page.waitForSelector('#tr-inbox[data-detail="open"] #tr-dec-1');
   const tops=await page.$$eval('#tr-detail .tr-decide [id^="tr-dec-"]',xs=>xs.map(x=>{const r=x.getBoundingClientRect();return [Math.round(r.top),Math.round(r.right),x.scrollWidth-x.clientWidth];}));
   check('390 판단 단추 넷이 한 줄에 서고 글이 잘리지 않는다',tops.length===4&&new Set(tops.map(t=>t[0])).size===1&&tops.every(t=>t[1]<=390&&t[2]<=0),tops);
   await shot(page,'18-posting-390-decide');
   // 휴대폰에서 할 일을 바꿀지 묻는 창(긴 공고 이름)
   await page.evaluate(()=>{const row=trCurrentPosting(),t={...trainers.roster.items[0],nextAction:{date:trToday(),text:'계약서 회신 받고 1월 공공기관 과정 교안 일정 맞추기'}};trAskPrep(t,row,trPrepNext(row));});
   await page.waitForSelector('#tr-prep-confirm');
   check('390 할 일을 바꿀지 묻는 창이 넘치지 않고 단추 둘이 눌린다',!(await overflow(page))&&await hit(page,'#tr-prep-confirm')&&await hit(page,'#overlay .modal-actions [data-action="close-modal"]'));
   await shot(page,'19-prep-ask-390');
   await page.locator('#overlay .modal-actions [data-action="close-modal"]').tap();
   await page.evaluate(()=>trCopyIntro({...trainers.roster.items[0],career:'공공기관 생성형 AI 강의 5년\n인스타그램 hapseong.ai\n보통 2시간에 40 받습니다'}));
   await page.waitForSelector('#tr-intro-go');
   check('390 소개 글 확인 창이 넘치지 않고 복사 단추가 눌린다',!(await overflow(page))&&await hit(page,'#tr-intro-go'));
   await shot(page,'19a-intro-ask-390');
   await page.locator('#overlay .modal-actions [data-action="close-modal"]').tap();
   await context.close();
  }
  // ── 직원과 체험 화면: 메뉴 줄, 바로 가는 주소, Ctrl K 모두 막힘 ──
  // 체험 화면은 합성 체험 자료가 있어야 그려진다(server-demo.test.mjs와 같은 자료)
  await createDemoDataset({directory:join(app.store.directory,'demo')});
  for(const [label,user,path] of [['직원',fixture.shift,'/?tab=trainers'],['체험',fixture.admin,'/?demo=1&tab=trainers']]){
   const {context,page}=await open(user,{width:1440,height:900},label);
   await page.goto(base+path);await page.waitForFunction(()=>typeof state!=='undefined'&&state.user&&document.querySelector('.synk-workspace'),null,{timeout:15000});
   await page.waitForTimeout(400);
   check(`${label}: 바로 가는 주소로도 강사 화면이 열리지 않는다`,!(await page.$('#tr-app'))&&await page.evaluate(()=>state.tab!=='trainers'));
   check(`${label}: 메뉴에 강사 줄이 없다`,!(await page.$('[data-tab="trainers"]')));
   await page.keyboard.press('Control+k');await page.waitForSelector('#overlay [data-wscmd-results]');
   await page.keyboard.type('강사 명부');await page.waitForTimeout(250);
   const items=await page.$$eval('#overlay [data-wscmd-exec],#overlay [data-wscmd-tab]',xs=>xs.map(x=>x.dataset.wscmdExec||x.dataset.wscmdTab));
   check(`${label}: Ctrl K에 강사 항목이 없다`,!items.some(id=>/^trainers/.test(id)),items);
   await shot(page,`14-blocked-${label==='직원'?'member':'demo'}`);
   await context.close();
  }
  const api=await fetch(base+'/api/shift-trainers',{headers:{Cookie:'synk_company_session='+fixture.cookieFor(fixture.shift)}});
  check('직원은 서버에서도 403',api.status===403);
 }catch(error){failure=error;report.failed.push('중단: '+(error?.stack||error));}
 finally{
  await writeFile(join(output,'report.json'),JSON.stringify(report,null,2)+'\n');
  if(browser)await closeOwnedBrowser(browser).catch(()=>{});
  if(fixture)await fixture.close().catch(()=>{});
 }
 console.log(JSON.stringify({checks:report.checks.length,failed:report.failed,errors:report.errors},null,1));
 if(failure||report.failed.length||report.errors.length)process.exitCode=1;
});
