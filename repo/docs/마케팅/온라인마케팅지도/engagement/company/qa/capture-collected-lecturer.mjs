// 수집 자료(/?tab=collected)의 일곱째 칸 「강사 모집」 캡처(12-18). 시험 서버(시험 계정)에 관리자로 들어가 1440과 390에서
// 칸을 열고, 다가오는 마감 · 상시 모집 · 정정 공지 · 지난 마감 차례, 「상시 모집」 · 「정정 공지」 표시, 「제출 서류」 이름을 찍는다. 판은 가짜(합성 공고)이고 아무 데도 보내지 않는다.
// 설계 docs/SHIFT/강사관리와_모집공고_설계_20261218.md 4절 「워크스페이스에서」. 결과: COLLECTED_LECTURER_QA_OUT(기본 .tmp/collected-lecturer-browser)에 그림과 report.json.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createAdminBrowserFixture} from './admin-workspace-fixture.mjs';
import {launchOwnedBrowser,closeOwnedBrowser} from './owned-browser.mjs';
import {크롬환경} from '../../../../../../tools/lib/크롬조종.js';
const require=createRequire(import.meta.url),{chromium}=require('playwright'),{화면시험}=require('../../../../../../tools/lib/화면시험.cjs');
const kst=(d=0)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+d*86400000));

await 화면시험({분:5},async()=>{
 const output=resolve(process.env.COLLECTED_LECTURER_QA_OUT||'.tmp/collected-lecturer-browser');await mkdir(output,{recursive:true});
 let fixture,browser,failure;const report={synthetic:true,production:false,checks:[],failed:[],errors:[]};
 const check=(name,ok,detail='')=>{(ok?report.checks:report.failed).push(ok?name:`${name}: ${typeof detail==='string'?detail:JSON.stringify(detail)}`);};
 try{
  fixture=await createAdminBrowserFixture();
  const {base}=fixture;
  const fact=(label,value)=>({label,value});
  const at=new Date().toISOString();
  const post=(id,title,facts,{deadline=kst(5),summary=''}={})=>({id,title,url:`https://example.test/notice/${id}`,source:'합성 공고 게시판',collectedAt:kst(0),firstSeenAt:kst(0),
   facts:[fact('기관','합성 '+id+' 기관'),...facts],summary,take:{where:'강의 영업',how:'',gain:'',cost:'',risk:''},reviewers:['gpt','grok'],foundBy:['gpt'],deadline,
   screen:{status:'pass',reason:'',by:'gpt',at},decision:null});
  const rows=[
   post('past','소상공인 SNS 홍보 강사 모집',[fact('모집 분야','SNS 홍보'),fact('지역','부산'),fact('강의 방식','대면')],{deadline:kst(-3)}),
   post('open','어르신 스마트폰 교육 강사 모집',[fact('모집 분야','디지털 기초'),fact('지역','경기 광주시'),fact('강의 방식','대면')],{deadline:''}),
   post('cancel','AI 문서 작성 강사 모집 취소 공고',[fact('바뀐 점','모집 취소(처음 공고: AI 문서 작성 특강 강사 모집)'),fact('모집 분야','AI 문서와 보고서'),fact('지역','서울 마포구'),fact('강의 방식','대면')],{deadline:''}),
   post('later','AI 영상 제작 교육 강사 모집',[fact('모집 분야','AI 영상'),fact('지역','서울'),fact('강의 방식','혼합')],{deadline:kst(6)}),
   post('soon','AI 문서 작성 특강 강사 모집',[fact('모집 분야','AI 문서와 보고서'),fact('지역','서울 마포구'),fact('강의 방식','대면'),fact('강사료','시간당 20만 원'),fact('지원 자격','관련 강의 1년 이상'),fact('제출물','강의 계획서')],{deadline:kst(2),summary:'구청 직원 대상 AI 문서 작성 특강입니다.'}),
  ];
  const board={section:'lecturer',label:'강사 모집',ready:true,generatedAt:at,receivedAt:at,canDecide:true,rows};
  browser=await launchOwnedBrowser(chromium,{headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',env:크롬환경()});
  for(const [width,height,label] of [[1440,900,'1440'],[390,844,'390']]){
   const context=await browser.newContext({viewport:{width,height},...(width<768?{isMobile:true,hasTouch:true,deviceScaleFactor:2}:{})});
   await context.addCookies([{name:'synk_company_session',value:fixture.cookieFor(fixture.admin),url:base}]);
   // 요약은 실제 서버 답에서 강사 모집 칸의 수만 채운다(판은 아래 가짜 판)
   await context.route(/\/api\/collected(\?.*)?$/,async route=>{
    const real=await route.fetch();const body=await real.json();
    body.sections=(body.sections||[]).map(row=>row.section==='lecturer'?{...row,ready:true,total:rows.length,undecided:rows.length,generatedAt:at,receivedAt:at}:row);
    return route.fulfill({status:200,contentType:'application/json; charset=utf-8',body:JSON.stringify(body)});
   });
   await context.route(/\/api\/collected\/lecturer(\?.*)?$/,route=>route.fulfill({status:200,contentType:'application/json; charset=utf-8',body:JSON.stringify(board)}));
   const page=await context.newPage();page.setDefaultTimeout(8000);
   page.on('pageerror',e=>report.errors.push(`${label}: ${e.message}`));page.on('console',m=>{if(m.type()==='error')report.errors.push(`${label} console: ${m.text()}`);});
   await page.goto(base+'/?tab=collected',{waitUntil:'domcontentloaded'});
   await page.waitForSelector('[data-cl-section="lecturer"]');
   await page.click('[data-cl-section="lecturer"]');
   // 탭 이름에도 「강사 모집」이 있으니 글로 기다리지 않고 다섯 카드가 다 그려질 때까지 기다린다(12-18 화면 검수 B11)
   await page.waitForFunction(ids=>ids.every(id=>document.getElementById('cl-card-'+id)),rows.map(row=>row.id));
   await page.waitForTimeout(500);
   const titles=await page.evaluate(()=>[...document.querySelectorAll('h3, .cl-title, .cl-card-title')].map(el=>el.innerText.trim()).filter(t=>/모집/.test(t)));
   const order=['AI 문서 작성 특강 강사 모집','AI 영상 제작 교육 강사 모집','어르신 스마트폰 교육 강사 모집','AI 문서 작성 강사 모집 취소 공고','소상공인 SNS 홍보 강사 모집'];
   const seen=order.map(t=>titles.findIndex(x=>x.includes(t)));
   check(`${label}: 다가오는 마감 · 상시 모집 · 정정 공지 · 지난 마감 차례`,seen.every(i=>i>=0)&&seen.every((i,n)=>n===0||i>seen[n-1]),{titles});
   const text=await page.evaluate(()=>document.body.innerText);
   // 카드 머리의 마감 표시: 상시 모집 카드는 「상시 모집」, 취소 공지 카드는 「정정 공지」
   const dueOf=id=>page.evaluate(id=>document.getElementById('cl-card-'+id)?.closest('.cl-card')?.querySelector('.cl-due')?.innerText.trim()||'',id);
   check(`${label}: 취소 공지 카드는 「정정 공지」, 상시 모집 카드는 「상시 모집」`,(await dueOf('cancel'))==='정정 공지'&&(await dueOf('open'))==='상시 모집',{cancel:await dueOf('cancel'),open:await dueOf('open')});
   check(`${label}: 「제출 서류」 이름`,/제출 서류/.test(text)&&!/제출물/.test(text));
   check(`${label}: 가로 넘침 없음`,!(await page.evaluate(()=>document.documentElement.scrollWidth>Math.ceil(window.visualViewport?.width||window.innerWidth)+1)));
   await page.screenshot({path:join(output,`collected-lecturer-${label}.png`)});
   await context.close();
  }
 }catch(error){failure=error;report.failed.push('실행: '+(error?.stack||error));}
 finally{
  await writeFile(join(output,'report.json'),JSON.stringify(report,null,1));
  if(browser)await closeOwnedBrowser(browser).catch(()=>{});
  if(fixture)await fixture.close().catch(()=>{});
 }
 console.log(JSON.stringify({checks:report.checks.length,failed:report.failed,errors:report.errors},null,1));
 if(failure||report.failed.length||report.errors.length)process.exitCode=1;
});
