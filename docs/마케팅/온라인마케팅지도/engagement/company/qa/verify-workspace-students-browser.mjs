// 학생 관리 실제 화면 확인: 실제 Chromium + 버리는 회사 SQLite + 메모리 PostgreSQL(PGlite)의 정본 교실.
// verify-workspace-records-browser.mjs(출결 · TOPIK)와 같은 가짜 SYNK ID 로그인을 쓰고, 교실 함수는 index.ts처럼 운영 묶음을 출결 · TOPIK과 학생 관리 두 겹으로 감싸 띄운다.
// 학생 · 교사 · 대학은 모두 지어낸 이름이다. 운영 계정 · 외부 로그인 · 배포 · 공개 없음.
// 쓰기: SYNK_TALK_ROOT=<학생 관리가 든 SYNK-talk 작업본> node docs/마케팅/온라인마케팅지도/engagement/company/qa/verify-workspace-students-browser.mjs
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir,homedir} from 'node:os';
import {join,resolve,sep,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {createCompanyApp} from '../server.mjs';
const require=createRequire(import.meta.url),here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'../../../../../..'),talk=resolve(process.env.SYNK_TALK_ROOT||resolve(root,'../SYNK-talk'));
const {createFixture}=require(join(talk,'tools/qa-synk-classroom-fixture.cjs'));
const {createPgStore}=require(join(talk,'lib/synk-store.js'));
const {createClassroomRecords,withClassRecords,rememberIdentity}=require(join(talk,'lib/synk-classroom-records.js'));
const {createStudentRecords,withStudentRecords,topikBest}=require(join(talk,'lib/synk-classroom-students.js'));
const {createStudentCare,withStudentCare}=require(join(talk,'lib/synk-classroom-care.js'));
const runtime=require(join(talk,'supabase/functions/_shared/synk-classroom-runtime.js')),{model}=runtime;
const {chromium}=require(process.env.MESSENGER_PLAYWRIGHT||join(homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const out=resolve(process.env.SYNK_WORKSPACE_STUDENTS_QA_OUT||join(root,'docs/_ops/qa/workspace-students-20261127'));
const dataDir=await mkdtemp(join(tmpdir(),'synk-workspace-students-ui-')),previousJobs=process.env.SYNK_COMPANY_BACKGROUND_JOBS_ENABLED;
process.env.SYNK_COMPANY_BACKGROUND_JOBS_ENABLED='0';
const issuer='https://identity.example.test',clientId='teacher-browser',password='workspace-students-browser-only';
const report={checkedAt:new Date().toISOString(),synthetic:true,production:false,talk,scope:'real Chromium + disposable company SQLite + memory-only canonical PostgreSQL; operating classroom runtime wrapped by class records and student records with the switch on; invented learners only',checks:[],errors:[],consoleErrors:[],assetErrors:[],httpErrors:[],unexpectedRequests:[],screenshots:[]};
const check=(name,value=true,detail)=>{report.checks.push({name,ok:!!value,...(detail===undefined?{}:{detail})});assert.ok(value,name+(detail===undefined?'':' '+JSON.stringify(detail)));};
let fx,company,browser,page,base,handler,studentsOn=true,careOn=false;
const jwt=()=>['synthetic',Buffer.from(JSON.stringify({iss:issuer+'/auth/v1',client_id:clientId,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url'),'fixture'].join('.');
const seoulToday=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
// 울란바토르 지점은 서울보다 한 시간 늦다. 서울 00~01시에는 서울 「오늘」 수업이 그 지점에서 아직 내일이라 연속 결석이 하나 덜 센다.
// 그래서 중앙 기록 시계를 서울 같은 날 정오 앞으로는 돌리지 않는다(실제 시각이 정오 뒤면 그대로 쓴다).
const clock=()=>Math.max(Date.now(),Date.parse(seoulToday()+'T03:00:00Z'));
const addDays=(value,days)=>{const [y,m,d]=value.split('-').map(Number);return new Date(Date.UTC(y,m-1,d)+days*86400000).toISOString().slice(0,10);};
async function teachingFetch(value,options={}){
  const url=new URL(value);assert.equal(url.origin,issuer);
  if(url.pathname==='/auth/v1/oauth/token')return Response.json({token_type:'bearer',access_token:jwt(),refresh_token:'synthetic-refresh-'+randomUUID(),expires_in:3600});
  if(url.pathname==='/auth/v1/logout')return new Response(null,{status:204});
  if(url.pathname==='/functions/v1/synk-account')return Response.json(options.method==='POST'?{ok:true}:{ok:true,account:{status:'active',synk_user_id:fx.users.teacher.identity.id},sessions:[{id:fx.users.teacher.identity.sessionId,current:true,revoked:false,product:'world'}]});
  if(url.pathname.startsWith('/functions/v1/synk-classroom/'))return handler(new Request('http://127.0.0.1'+url.pathname+url.search,{method:options.method||'GET',headers:{...options.headers,Authorization:'Bearer synthetic-teacher'},...(options.body?{body:options.body}:{})}));
  throw Error('Unexpected synthetic upstream route');
}
async function api(role,classId,route,body){
  const url=new URL('http://127.0.0.1/functions/v1/synk-classroom'+route);if(classId)url.searchParams.set('classId',classId);
  const response=await handler(new Request(url,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer synthetic-'+role,'X-SYNK-Product':'world','X-SYNK-Contract':'1','X-SYNK-App-Version':'1.0.0',...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})}));
  const result=await response.json();if(!response.ok)throw Object.assign(Error(route+' '+JSON.stringify(result)),{status:response.status});return result;
}
async function seedStudent(classId,name,{share=true}={}){
  const key='learner-'+randomUUID(),identity={id:randomUUID(),sessionId:randomUUID(),issuedAt:Math.floor(Date.now()/1000)-1,providers:['synthetic']};
  await fx.sql`insert into auth.users values(${identity.id}::uuid)`;
  const [row]=await fx.sql`insert into engine.learners(auth_user_id,student_code,class_id) values(${identity.id}::uuid,${name},${classId}::uuid) returning learner_id`;
  await createPgStore(fx.sql).withAccount(identity,'world',tx=>tx.setLearning(true));fx.users[key]={identity,id:row.learner_id};
  if(share){const before=await api(key,classId,'/api/world/account');await api(key,classId,'/api/world/sharing',{enabled:true,revision:before.sharing.revision});}
  return {id:row.learner_id,classId,name,key};
}
async function capture(name,{full=false}={}){const path=join(out,name);await page.screenshot({path,fullPage:full});report.screenshots.push(path);}
// 넘치면 오른쪽 끝을 넘은 요소(스크롤 칸 안에서 잘린 것 빼고)를 함께 적어 원인을 바로 본다.
async function fits(width){const result=await page.evaluate(()=>{const w=document.documentElement.clientWidth,clipped=el=>{for(let p=el.parentElement;p;p=p.parentElement){const o=getComputedStyle(p).overflowX;if(o==='auto'||o==='hidden'||o==='scroll')return true;}return false;};
  const wide=[...document.querySelectorAll('body *')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.right>w+1&&!clipped(el);}).slice(0,6).map(el=>el.tagName.toLowerCase()+'.'+[...el.classList].join('.')+' '+Math.round(el.getBoundingClientRect().right));
  return {width:w,scroll:document.documentElement.scrollWidth,wide};});check('no horizontal overflow at '+width,result.width===result.scroll,result);}
try{
  await mkdir(out,{recursive:true});fx=await createFixture();
  for(const file of ['20261009230000_synk_teaching_care_towns_c16.sql','20261020150000_synk_classroom_homework_c18.sql','20261127100000_synk_class_attendance_topik_c18.sql','20261127200000_synk_branches_stay_c18.sql','20261130200000_synk_care_checkins_c18.sql'])await fx.db.exec(await readFile(join(talk,'supabase/migrations',file),'utf8'));
  const verify=rememberIdentity(async request=>{const role=request.headers.get('authorization')?.replace('Bearer synthetic-','');if(!fx.users[role])throw Object.assign(Error('AUTH_REQUIRED'),{status:401,code:'AUTH_REQUIRED'});return fx.users[role].identity;});
  const inner=withClassRecords({handler:runtime.createClassroomService({store:runtime.createClassroomStore(fx.sql,model),model,enabled:()=>true,verify}),records:createClassroomRecords({sql:fx.sql,enabled:()=>true,now:clock}),verify,classroomEnabled:()=>true});
  // index.ts처럼 학생 관리 위에 주간 안부를 한 겹 더 감싼다. 안부 스위치는 처음에 꺼 두고 「주간 안부」 절에서만 켠다.
  const withStudents=withStudentRecords({handler:inner,students:createStudentRecords({sql:fx.sql,enabled:()=>studentsOn,now:clock}),verify,classroomEnabled:()=>true});
  handler=withStudentCare({handler:withStudents,care:createStudentCare({sql:fx.sql,enabled:()=>careOn,topikBest,now:clock}),verify,classroomEnabled:()=>true});
  await fx.sql`update engine.classes set display_name='합성 평일 TOPIK 4급' where class_id=${fx.cls.class_id}::uuid`;
  const [korea]=await fx.sql`insert into engine.classes(class_key,display_name) values('STUDENTS-KR','합성 한국 기수 2028 봄') returning class_id`;
  const [weekend]=await fx.sql`insert into engine.classes(class_key,display_name) values('STUDENTS-WE','합성 주말 K-드라마 회화') returning class_id`;
  for(const id of [korea.class_id,weekend.class_id])await fx.sql`insert into engine.staff_classes values(${fx.users.teacher.id}::uuid,${id}::uuid)`;
  await fx.sql`update engine.learners set student_code='사랑 · 합성' where learner_id=${fx.users.learner.id}::uuid`;
  const A={};for(const name of ['볼드','나랑','토야','오기'])A[name]=await seedStudent(fx.cls.class_id,name+' · 합성');
  const K={};for(const name of ['간바','오유나','바트','엥흐'])K[name]=await seedStudent(korea.class_id,name+' · 합성');
  const W={};for(const name of ['솔롱고','아리나'])W[name]=await seedStudent(weekend.class_id,name+' · 합성');
  const d=seoulToday(),branches=new Map((await fx.sql`select branch_key,branch_id from engine.synk_branches`).map(r=>[r.branch_key,r.branch_id]));
  await api('teacher',fx.cls.class_id,'/api/teacher/class-branch',{action:'set',branchId:branches.get('ulaanbaatar'),revision:0});
  await api('teacher',korea.class_id,'/api/teacher/class-branch',{action:'set',branchId:branches.get('korea'),revision:0});
  const saveDay=(classId,date,rows)=>api('teacher',classId,'/api/teacher/attendance',{action:'save',sessionDate:date,idempotencyKey:randomUUID(),rows});
  const everyone=Object.values(A);
  for(const [offset,absent] of [[-4,['오기']],[-3,['오기']],[-2,['오기']],[-1,['오기']],[0,['오기','토야']]])await saveDay(fx.cls.class_id,addDays(d,offset),everyone.map(s=>({learnerId:s.id,status:absent.includes(s.name.split(' ')[0])?'absent':'present',revision:0})));
  await saveDay(korea.class_id,d,[{learnerId:K.간바.id,status:'present',revision:0},{learnerId:K.오유나.id,status:'late',note:'수업 겹침',revision:0},{learnerId:K.바트.id,status:'present',revision:0}]);
  const topik=(classId,learnerId,level,ago,round)=>api('teacher',classId,'/api/teacher/topik',{action:'save',learnerId,kind:'II',round,level,announcedOn:addDays(d,-ago),idempotencyKey:randomUUID()});
  await topik(korea.class_id,K.간바.id,4,690,95);await topik(korea.class_id,K.바트.id,4,400,99);await topik(fx.cls.class_id,A.볼드.id,3,60,103);
  // 첫 저장은 화면이 읽은 공유 판을 함께 보낸다(중앙 GPT 2회차 GA2).
  const stay=async(classId,learnerId,body)=>{const [share]=await fx.sql`select revision from engine.synk_classroom_sharing where class_id=${classId}::uuid and learner_id=${learnerId}::uuid`;
    return api('teacher',classId,'/api/teacher/stay',{action:'save',learnerId,idempotencyKey:randomUUID(),sharingRevision:share.revision,...body});};
  await stay(korea.class_id,K.간바.id,{stage:'enrolled',university:'합성대학교',program:'학부 1학년',visaKind:'D-2-2',stayExpiresOn:addDays(d,212),enteredOn:addDays(d,-300),mentorStaffId:fx.users.teacher.id});
  await stay(korea.class_id,K.오유나.id,{stage:'enrolled',university:'합성대학교 어학당',program:'어학당 2학기',visaKind:'D-4-1',stayExpiresOn:addDays(d,58),universityAttendance:64,universityAttendanceOn:addDays(d,-3)});
  await stay(korea.class_id,K.바트.id,{stage:'arrived',university:'합성대학교',visaKind:'D-2-2',stayExpiresOn:addDays(d,-2)});
  const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
  company=createCompanyApp({dataDir,port,schedule:false,webPushEnabled:false,teachingConfig:{issuer,accountApiUrl:issuer+'/functions/v1/synk-account',publishableKey:'sb_publishable_fixture_2026',clientId},teachingFetch,synkIdentityConfig:null,synkCustomerIdentityConfig:null,messengerDriveStorage:{active:async()=>null,status:async()=>({provider:'local'})}});await company.start();base=`http://127.0.0.1:${port}`;
  const admin=company.store.createUser({email:'students-admin@example.test',name:'합성 관리자',role:'admin',password});
  browser=await chromium.launch({headless:true,executablePath:process.env.MESSENGER_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const context=await browser.newContext({viewport:{width:1440,height:900},locale:'ko-KR',timezoneId:'Asia/Seoul'});page=await context.newPage();page.setDefaultTimeout(20000);
  page.on('pageerror',error=>report.errors.push(error.message));page.on('console',message=>{if(message.type()==='error')report.consoleErrors.push(message.text());});page.on('response',response=>{if(response.status()>=400){const row={url:response.url(),status:response.status(),type:response.request().resourceType(),body:(response.request().postData()||'').slice(0,160)};(['script','stylesheet','image','font'].includes(row.type)?report.assetErrors:report.httpErrors).push(row);}});
  await context.route('**/*',async route=>{const url=new URL(route.request().url());if(url.origin===base||['blob:','data:'].includes(url.protocol))return route.continue();if(url.origin===issuer&&url.pathname==='/auth/v1/oauth/authorize'){const callback=new URL(url.searchParams.get('redirect_uri'));callback.search=new URLSearchParams({state:url.searchParams.get('state'),code:'synthetic-students-code'}).toString();return route.fulfill({status:302,headers:{Location:callback.href},body:''});}report.unexpectedRequests.push(url.href);return route.abort();});
  // ── 회사 로그인 → 왼쪽 메뉴 「학생 관리」 → SYNK ID 로그인 → 이 화면으로 돌아옴 ──
  await page.goto(base+'/');await page.locator('#auth-form [name="email"]').fill(admin.email);await page.locator('#auth-form [name="password"]').fill(password);
  await page.locator('#auth-form [type="submit"]').click();await page.locator('#ws-office').waitFor();
  const navRow=page.locator('.ws-side [data-tab="students"]');check('company menu shows 학생 관리 under 회사',await navRow.count()===1&&(await navRow.textContent()).includes('학생 관리'));
  await navRow.click();await page.locator('.st-signin').waitFor();await capture('signin-1440.png');
  await page.locator('[data-st-action="sign-in"]').click();await page.waitForURL(/tab=students/);await page.locator('.st-care').waitFor();
  check('after SYNK ID sign-in the page returns to 학생 관리, not LAB 수업',new URL(page.url()).searchParams.get('tab')==='students'&&!new URL(page.url()).searchParams.has('teachingConnected'));
  const root=page.locator('#students-root'),chip=root.locator('[data-st-jelly="branch"]>button'),pressedChip=root.locator('[data-st-jelly="branch"]>button[aria-pressed="true"]');
  // ── 밀착 관리(첫 판): 줄에 걸린 카드, 급함 · 살핌 · 순조 · 입국 전 알약, 다섯 신호, 고른 학생 판 ──
  const flat=async locator=>(await locator.innerText()).replace(/\s+/g,' ').trim();
  const hc=root.locator('.st-rail .st-hc'),hcName=async()=>(await root.locator('.st-rail .st-hc-name').allTextContents()).map(t=>t.split(' ')[0]);
  const tonePill=async label=>(await root.locator('[data-st-jelly="tone"]>button',{hasText:label}).locator('em').textContent()).trim();
  check('밀착 관리 is the first view and its pill is chosen',await root.locator('[data-st-jelly="view"]>button[aria-pressed="true"]').textContent()==='밀착 관리');
  check('the headline counts four students to look after today',(await root.locator('.st-care-count').textContent())==='오늘은 네 명.');
  check('tone pills: 전체 10 · 급함 3 · 살핌 1 · 순조 1 · 입국 전 5',await tonePill('전체')==='10'&&await tonePill('급함')==='3'&&await tonePill('살핌')==='1'&&await tonePill('순조')==='1'&&await tonePill('입국 전')==='5');
  check('the first rail row hangs 오기, 오유나, 바트 (급함) then 간바 (살핌), with 6 more folded',JSON.stringify(await hcName())===JSON.stringify(['오기','오유나','바트','간바'])&&(await root.locator('.st-more').textContent())==='6명 더',await hcName());
  const titles=await root.locator('.st-rail .st-hc-title').allTextContents(),tones=await hc.evaluateAll(list=>list.map(b=>[...b.classList].find(c=>c.startsWith('st-t-'))));
  check('each card shows its most urgent signal and is coloured by that level',JSON.stringify(titles)===JSON.stringify(['결석 5회 연속','대학 출석 64%','체류 2일 지남','TOPIK 4급 D-40'])&&JSON.stringify(tones)===JSON.stringify(['st-t-bad','st-t-bad','st-t-bad','st-t-warn']),{titles,tones});
  check('a day count like D-40 is kept on one line',await root.locator('.st-rail .st-hc-title .st-nw',{hasText:'D-40'}).count()===1&&await root.locator('.st-rail .st-hc-title .st-nw',{hasText:'D-40'}).evaluate(el=>getComputedStyle(el).whiteSpace)==='nowrap');
  check('the card dots follow the five signal tiles in order',await root.locator('.st-rail .st-hang').first().locator('.st-dot').count()===5);
  check('the rail draws straps and clips but no hole or ring element',await root.locator('.st-rail .st-strap').count()===4&&await root.locator('.st-rail .st-clip').count()===4);
  const tagContrast=await page.evaluate(()=>{const lum=c=>{const [r,g,b]=c.match(/\d+(\.\d+)?/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;};
    return [...document.querySelectorAll('.st-hc-tag')].map(el=>{const st=getComputedStyle(el),a=lum(st.color),b=lum(st.backgroundColor);return Math.round((Math.max(a,b)+.05)/(Math.min(a,b)+.05)*100)/100;});});
  check('the 급함 · 살핌 badges read at 4.5:1 or more (카본 A3)',tagContrast.length===4&&tagContrast.every(r=>r>=4.5),tagContrast);
  check('the steady panel counts 1 of 4 arrived students',(await flat(root.locator('.st-stat-v'))).startsWith('1명 / 4명'),await flat(root.locator('.st-stat-v')));
  check('the first card is picked and the board reads 오기 streak with its signal name',await hc.first().getAttribute('aria-pressed')==='true'&&(await flat(root.locator('.st-read'))).includes('반 출석 수업 결석이 5회 이어졌어요.')&&(await flat(root.locator('.st-todo'))).includes('멘토 면담'),await flat(root.locator('.st-board')));
  check('the board says the reading is rule-based, not a diagnosis',(await root.locator('.st-board-note').textContent()).includes('진단이 아니에요'));
  check('weekly check-in and part-time work tiles wait for the student app',(await flat(root.locator('.st-tile').nth(1))).includes('학생 앱에서 준비 중')&&(await flat(root.locator('.st-tile').nth(4))).includes('학생 앱에서 준비 중'));
  await capture('care-1440.png');await fits(1440);
  await writeFile(join(out,'text-care-1440.txt'),await root.innerText());report.screenshots.push(join(out,'text-care-1440.txt'));
  const careTiny=await page.evaluate(()=>[...document.querySelectorAll('#students-root *')].filter(el=>el.getClientRects().length&&el.childElementCount===0&&el.textContent.trim()&&parseFloat(getComputedStyle(el).fontSize)<12).map(el=>el.textContent.trim()));
  check('no 밀착 관리 text is drawn below 12px',careTiny.length===0,careTiny);
  await hc.nth(1).click();
  const yuna=await flat(root.locator('.st-board'));
  check('picking 오유나 reads the university attendance and the stay window with their signal names',await hc.nth(1).getAttribute('aria-pressed')==='true'&&yuna.includes('대학 출석 대학이 알려 준 출석률이 64%예요.')&&yuna.includes('체류 기간 체류 만료가 58일 남아 연장 신청을 할 수 있어요.'),yuna);
  const yunaTiles=await root.locator('.st-tile').evaluateAll(list=>list.map(li=>[...li.classList].find(c=>c.startsWith('st-l-'))));
  check('오유나 five tiles: attendance 급함, check-in none, TOPIK none, stay 살핌, work none',JSON.stringify(yunaTiles)===JSON.stringify(['st-l-bad','st-l-none','st-l-none','st-l-warn','st-l-none']),yunaTiles);
  await hc.nth(2).click();
  check('바트 has no mentor, so the board says so and suggests choosing one',(await flat(root.locator('.st-read'))).includes('담당 멘토가 아직 정해지지 않았어요.')&&(await flat(root.locator('.st-todo'))).includes('담당 멘토를 정해'));
  // 판정 경계는 지어낸 학생 둘로 모형을 직접 부른다(화면 상태는 되돌린다).
  // 가: 23회 가운데 16회(69.57%) — 중앙 below가 참이면 반올림한 70%여도 급함(Fable F2).
  // 나: 대학 출석 85%(학위 과정)인데 반 수업 연속 결석 3회 — 타일과 근거는 「반 출석」이고 대학 문장은 없다(Fable F1).
  const synth=await page.evaluate(()=>{
    const keep={tone:students.tone,pick:students.pick,railAll:students.railAll,view:students.view,card:students.card};students.card=null;students.tone='';
    const s={rules:students.data.students.rules,basisDate:students.data.students.basisDate};
    const L=(id,extra)=>({id,classId:'c-synth',className:'합성 반',name:id,shared:true,stage:'enrolled',stay:null,topikBest:null,attendanceRate:null,...extra});
    const m=studentsCareModel([L('가',{attendanceRate:{percent:70,below:true,recorded:23,sessions:23}}),
      L('나',{attendanceRate:{percent:90,below:false,recorded:10,sessions:10},stay:{universityAttendance:85,universityAttendanceOn:'2026-11-20',visaKind:'D-2-2',mentorStaffId:'m'}})],
      [{classId:'c-synth',learnerId:'나',kinds:[{kind:'streak',count:3}]}],s);
    Object.assign(students,keep);
    const all=m.rows.flat(),who=id=>all.find(p=>p.learnerId===id),na=who('나');
    return {ga:who('가')?.tone,naTile:{label:na.tiles[0].label,sub:na.tiles[0].sub,level:na.tiles[0].level},naReading:stReading(na.tiles,{stay:{mentorStaffId:'m'},stage:'enrolled'}).map(x=>x.tag+' '+x.text)};
  });
  check('16 of 23 sessions (69.57%) is 급함 like the central alert, not 살핌 (Fable F2)',synth.ga==='bad',synth);
  check('a class streak shows under 반 출석 even when the university rate is good (Fable F1)',synth.naTile.label==='반 출석'&&synth.naTile.sub==='3회 연속 결석'&&synth.naTile.level==='bad'&&JSON.stringify(synth.naReading)===JSON.stringify(['반 출석 수업 결석이 3회 이어졌어요.']),synth);
  // 카드를 연 학생의 반이 그사이 다른 지점으로 옮겨 가면 「전체 지점」으로 돌아가 그 학생 판이 그대로 선다(Fable F4).
  const f4=await page.evaluate(()=>{
    const keep={data:students.data,branch:students.branch,card:students.card,view:students.view,pick:students.pick,tone:students.tone};
    const k=students.data.classes.find(c=>c.learners?.some(l=>l.name?.startsWith('간바'))),l=k.learners.find(x=>x.name.startsWith('간바'));
    const other=students.data.branches.find(b=>b.id!==k.branch.id&&b.active);
    students.view='care';students.tone='';students.branch=k.branch.id;students.card={classId:k.id,learnerId:l.id,anchor:'care',from:'care-edit',error:'',done:'',key:null,draft:null};
    students.data={...students.data,classes:students.data.classes.map(c=>c.id===k.id?{...c,branch:{...c.branch,id:other.id,name:other.name}}:c)};
    const vm=studentsModel(),out={branch:students.branch,board:vm.care.board?.learnerId===l.id,card:Boolean(vm.ready.card)};
    Object.assign(students,keep);return out;
  });
  check('a card whose class moved out of the chosen branch keeps its own board (Fable F4)',f4.branch==='all'&&f4.board&&f4.card,f4);
  // ── 주간 안부(2조각): 안부 스위치를 켜고 지어낸 학생 여섯이 학생 경로로 동의 · 답한 뒤 다시 읽는다. 끝나면 끄고 다시 읽어 뒤의 확인을 그대로 둔다 ──
  careOn=true;
  // 약속 v1.4: 모든 쓰기는 학생 화면이 읽은 동의 판(consentRevision)을, 안부는 이번 주 답의 판(baseRevision)도 함께 보낸다.
  const careApi=(s,body)=>api(s.key,s.classId,'/api/learner/care',body);
  const withRevision=async(s,body)=>{const now=await careApi(s);return careApi(s,{...body,consentRevision:now.consentRevision,...(body.action==='checkin'?{baseRevision:now.answer?.revision??0}:{})});};
  const agree=(s,scopes=['checkin'])=>withRevision(s,{action:'consent',scopes,textVersion:'care-v1',under18:false,guardianAck:false});
  const thisWeek=(await careApi(K.간바)).week;
  const answer=(s,study,money,mind=null)=>withRevision(s,{action:'checkin',week:thisWeek,study,money,mind,lang:'mn'});
  await agree(K.간바);await answer(K.간바,'mid','hard');
  await agree(K.오유나,['checkin','mind']);await answer(K.오유나,'good','mid','hard');
  await agree(K.바트);await answer(K.바트,'good','good');
  await agree(A.나랑);await answer(A.나랑,'mid','mid');
  // 나랑은 3주 전 주에 한 번 답하고 그 뒤로 답이 없다. 답한 시각은 공유를 켠 뒤 그대로 둔다.
  await fx.sql`update engine.synk_care_checkins set week=week-21 where learner_id=${A.나랑.id}::uuid`;
  await agree(W.솔롱고);
  const reloadCare=async()=>{await root.locator('.st-care-foot [data-st-action="reload"]').click();await page.waitForFunction(()=>!students.loading);};
  const tileText=i=>flat(root.locator('.st-tile').nth(i)),tileLevel=i=>root.locator('.st-tile').nth(i).evaluate(li=>[...li.classList].find(c=>c.startsWith('st-l-')));
  const pickCard=async name=>{await root.locator('.st-rail .st-hc',{hasText:name}).click();await root.locator('.st-rail .st-hc[aria-pressed="true"]',{hasText:name}).waitFor();};
  await reloadCare();
  check('with check-ins on, tone pills: 전체 10 · 급함 4 · 살핌 1 · 순조 1 · 입국 전 4',await tonePill('전체')==='10'&&await tonePill('급함')==='4'&&await tonePill('살핌')==='1'&&await tonePill('순조')==='1'&&await tonePill('입국 전')==='4',[await tonePill('급함'),await tonePill('살핌'),await tonePill('순조'),await tonePill('입국 전')]);
  check('나랑, quiet for two weeks, leaves 입국 전 and hangs first as 급함 with 「안부 2주째 없음」',JSON.stringify(await hcName())===JSON.stringify(['나랑','오기','오유나','바트'])&&(await root.locator('.st-rail .st-hc-title').first().textContent())==='안부 2주째 없음'&&await hc.first().evaluate(b=>b.classList.contains('st-t-bad')),await hcName());
  await pickCard('나랑');
  const narang=await flat(root.locator('.st-board'));
  check('나랑: check-in tile 급함 with the weeks and the last week, the reading names 주간 안부, the todo asks to reach out first',await tileLevel(1)==='st-l-bad'&&(await tileText(1)).startsWith('주간 안부 2주 답 없음 · 마지막')&&narang.includes('주간 안부 안부 답이 2주째 없어요.')&&(await flat(root.locator('.st-todo'))).includes('먼저 연락해'),{tile:await tileText(1),narang});
  await root.locator('.st-more').click();
  await pickCard('간바');
  check('간바: card title and tile say 생활비 힘들어요 and the reading quotes the answer without guessing why',(await root.locator('.st-rail .st-hc[aria-pressed="true"] .st-hc-title').textContent())==='생활비 힘들어요'&&await tileLevel(1)==='st-l-warn'&&(await flat(root.locator('.st-read'))).includes('주간 안부 이번 주 안부에서 생활비를 「힘들어요」라고 답했어요.')&&(await flat(root.locator('.st-todo'))).includes('생활비 사정'),await flat(root.locator('.st-board')));
  // 타일의 큰 글이 좁은 칸에서 두 줄로 꺾이지 않는다(첫 판 「힘들어요」가 「힘들어 / 요」로 꺾였다).
  // 글자 줄의 윗선을 모아 하나인지 본다(칸 높이는 여백 때문에 잣대가 되지 않는다).
  const oneLine=()=>root.locator('.st-tile-v').evaluateAll(list=>list.map(el=>{const r=document.createRange();r.selectNodeContents(el);const tops=[...r.getClientRects()].filter(x=>x.width>0).map(x=>x.top);
    return !tops.length||Math.max(...tops)-Math.min(...tops)<parseFloat(getComputedStyle(el).fontSize)*0.5;}));
  const ganbaLine=await oneLine();await pickCard('나랑');const narangLine=await oneLine();await pickCard('간바');
  check('every tile value stays on one line for 간바 and 나랑',ganbaLine.every(Boolean)&&narangLine.every(Boolean),{ganbaLine,narangLine});
  await capture('care-checkin-1440.png');await writeFile(join(out,'text-care-checkin-1440.txt'),await root.innerText());report.screenshots.push(join(out,'text-care-checkin-1440.txt'));
  await pickCard('오유나');
  const yunaCare=await flat(root.locator('.st-board'));
  check('오유나 (몸과 마음 동의): the reading quotes 몸과 마음 and the todo asks the mentor to listen this week',await tileLevel(1)==='st-l-warn'&&yunaCare.includes('이번 주 안부에서 몸과 마음을 「힘들어요」라고 답했어요.')&&(await flat(root.locator('.st-todo'))).includes('멘토가 따로 만나'),yunaCare);
  await pickCard('바트');
  check('바트 answered this week with no 「힘들어요」: tile 괜찮음 「답함 · 이번 주」 and no check-in reading',await tileLevel(1)==='st-l-ok'&&(await tileText(1)).includes('답함')&&(await tileText(1)).includes('이번 주')&&!(await flat(root.locator('.st-read'))).includes('주간 안부'),await tileText(1));
  await pickCard('솔롱고');const solongo=await tileText(1);await pickCard('볼드');const bold=await tileText(1);
  check('a consent with no answer yet and no consent stay uncoloured, each in its own words',solongo.includes('최근 26주 답 없음')&&bold.includes('안부 동의 없음'),{solongo,bold});
  check('the steady panel names the 2-week rule and the foot no longer says check-ins wait',(await root.locator('.st-stat-s').textContent()).includes('안부 2주')&&(await root.locator('.st-care-foot').textContent()).includes('시간제 취업 신호는 아직 준비 중이에요'));
  await pickCard('나랑');await page.setViewportSize({width:390,height:844});await page.waitForTimeout(200);await fits(390);
  const narang390=await oneLine();check('at 390 the check-in tile values still stay on one line',narang390.every(Boolean),narang390);
  await root.locator('.st-tiles-wrap').scrollIntoViewIfNeeded();await capture('care-checkin-390.png');
  await page.setViewportSize({width:1440,height:900});await page.waitForTimeout(200);
  // 몸과 마음 동의를 거두면 그 답이 직원 화면에서 바로 사라진다(중앙이 답을 지운다).
  await withRevision(K.오유나,{action:'withdraw',scopes:['mind']});await reloadCare();await pickCard('오유나');
  check('after 오유나 withdraws 몸과 마음 the board no longer shows that answer',await tileLevel(1)==='st-l-ok'&&!(await flat(root.locator('.st-board'))).includes('몸과 마음'),await flat(root.locator('.st-board')));
  // ── 시간제 취업(3조각): 시간제 취업 이전을 붓고, 지어낸 학생 셋이 근무 시간을 적고, 직원이 허가 시간을 적는다(설계 7절) ──
  await fx.db.exec(await readFile(join(talk,'supabase/migrations','20261201100000_synk_care_work_c18.sql'),'utf8'));
  const lastWeek=new Date(Date.parse(thisWeek+'T00:00:00Z')-7*86400000).toISOString().slice(0,10);
  const workAgree=s=>withRevision(s,{action:'consent',scopes:['work'],textVersion:'care-v2',under18:false,guardianAck:false});
  const workSay=async(s,week,weekday,weekend,vacation=false)=>{const now=await careApi(s);return careApi(s,{action:'work',week,weekday,weekend,vacation,consentRevision:now.consentRevision,baseRevision:now.work.weeks.find(w=>w.week===week)?.revision??0});};
  const permitApi=async(s,weeklyHours,offtimeFree=false)=>{const view=await api('teacher',null,'/api/teacher/overview');const row=view.classes.flatMap(c=>c.learners||[]).find(l=>l.id===s.id);
    return api('teacher',s.classId,'/api/teacher/work-permit',{learnerId:s.id,weeklyHours,offtimeFree,revision:row.work?.permit?.revision||0,sharingRevision:row.work.sharingRevision});};
  await permitApi(K.바트,20);await workAgree(K.바트);await workSay(K.바트,lastWeek,24,0);
  await workAgree(K.간바);await workSay(K.간바,lastWeek,10,4);
  await permitApi(K.오유나,25,true);await workAgree(K.오유나);await workSay(K.오유나,thisWeek,15,20);
  await reloadCare();
  if(await root.locator('.st-more[aria-expanded="false"]').count())await root.locator('.st-more').click();
  await pickCard('바트');
  const batWork=await flat(root.locator('.st-board'));
  // 바트는 체류도 지나 있어 카드 큰 글과 첫 할 일은 체류다(Fable F2). 근무 시간 할 일은 체류 바로 다음이다(설계 7-2).
  const todos=await root.locator('.st-todo li').allTextContents();
  check('바트 worked 24 hours last week on a 20-hour permit: tile 급함, the reading quotes both numbers, the work todo comes right after the stay one',
    await tileLevel(4)==='st-l-bad'&&(await tileText(4)).startsWith('시간제 취업 24시간 허가 20시간 · 지난주')
    &&batWork.includes('시간제 취업 지난주 24시간 일했다고 적었어요. 허가는 주당 20시간이에요.')&&todos[0].startsWith('체류 기간이 지났어요')&&todos[1].startsWith('지난주 근무 시간을 학생과 함께 확인')
    &&(await root.locator('.st-rail .st-hc[aria-pressed="true"] .st-hc-title').textContent())==='체류 2일 지남',{tile:await tileText(4),todos,title:await root.locator('.st-rail .st-hc[aria-pressed="true"] .st-hc-title').textContent()});
  const leadTitles=await page.evaluate(()=>[stLeadTitle({key:'work',level:'bad',hours:20,counted:24}),stLeadTitle({key:'work',level:'bad',hours:0,counted:6}),stLeadTitle({key:'work',level:'warn',hours:null,total:14})]);
  check('work card titles: 「근무 24시간 · 허가 20」, 「허가 없이 6시간」, 「근무 14시간 · 허가 기록 전」',JSON.stringify(leadTitles)===JSON.stringify(['근무 24시간 · 허가 20','허가 없이 6시간','근무 14시간 · 허가 기록 전']),leadTitles);
  // 카본 ws-care-work-20261201 A1~A3: 제한 없는 허가의 방학 주, 허가 기록 전인데 이번 주에만 일함, 허가 없음에 「제한 없음」이 남은 경우.
  const edge=await page.evaluate(([wk,lw])=>{const t=work=>{const x=stWorkTile({work:{consent:true,...work}},wk);return [x.level,x.value,x.sub];};
    return {vacation:t({permit:{hours:25,offtimeFree:true},current:null,last:{week:lw,weekday:20,weekend:10,vacation:true}}),
      thisWeek:t({permit:null,current:{week:wk,weekday:10,weekend:4,vacation:false},last:{week:lw,weekday:0,weekend:0,vacation:false}}),
      zeroFree:t({permit:{hours:0,offtimeFree:true},current:null,last:{week:lw,weekday:0,weekend:6,vacation:false}})};},[thisWeek,lastWeek]);
  check('a weekends-free permit in a vacation week shows all 30 hours as 「방학 주 · 제한 없음」, not 0 (카본 A1)',JSON.stringify(edge.vacation)===JSON.stringify(['ok','30','방학 주 · 제한 없음 · 지난주']),edge.vacation);
  check('no permit on record, 0 hours last week and 14 this week: 살핌 on this week (카본 A2)',JSON.stringify(edge.thisWeek)===JSON.stringify(['warn','14','허가 시간 기록 전 · 이번 주']),edge.thisWeek);
  check('「제한 없음」 left on a 0-hour permit does not hide weekend work: 급함 (카본 A3)',JSON.stringify(edge.zeroFree)===JSON.stringify(['bad','6','허가 없음 · 지난주']),edge.zeroFree);
  await pickCard('오유나');
  check('오유나 has a 25-hour permit with weekends free: only the 15 weekday hours count and the tile stays 순조',await tileLevel(4)==='st-l-ok'&&(await tileText(4)).startsWith('시간제 취업 15시간 평일 · 허가 25시간 · 이번 주'),await tileText(4));
  await pickCard('간바');
  check('간바 wrote 14 hours with no permit on record: tile 살핌 「허가 시간 기록 전」 and the todo asks for the permit',await tileLevel(4)==='st-l-warn'&&(await tileText(4)).startsWith('시간제 취업 14시간 허가 시간 기록 전 · 지난주')&&(await flat(root.locator('.st-todo'))).includes('주당 허가 시간을 적어'),await tileText(4));
  // 판 안의 허가 칸으로 직원이 허가 시간을 적으면 다시 읽고 타일이 순조로 바뀐다(회사 서버 → 중앙 /api/teacher/work-permit).
  await root.locator('[data-st-permit] input[name="weeklyHours"]').fill('20');await root.locator('[data-st-permit] button[type="submit"]').click();
  await page.waitForFunction(()=>!students.permitSaving&&!students.loading);
  check('saving 20 hours in the board permit form turns 간바 to 순조 and says it saved',await tileLevel(4)==='st-l-ok'&&(await tileText(4)).includes('허가 20시간')&&(await flat(root.locator('.st-permit-note'))).includes('허가 시간을 저장했어요.'),{tile:await tileText(4),note:await flat(root.locator('.st-permit'))});
  check('with work hours on, the foot says the check-in and work hours come from the student app',(await root.locator('.st-care-foot').textContent()).includes('주간 안부와 근무 시간은 학생이 앱에서 적은 값이에요'));
  const workLine=await oneLine();check('every tile value stays on one line with the work tile filled',workLine.every(Boolean),workLine);
  await capture('care-work-1440.png');await writeFile(join(out,'text-care-work-1440.txt'),await root.innerText());report.screenshots.push(join(out,'text-care-work-1440.txt'));
  // ── 리포트 미리 보기(4조각, 설계 8절): 두 칸, 보내기 없음. 대학은 같은 대학 학생을 모으고, 부모는 몽골어 줄 아래 한국어를 단다 ──
  const reportBtn=kind=>root.locator(`[data-st-action="report"][data-kind="${kind}"]`),ymd=v=>v.replace(/-/g,'.');
  // 메모가 새는지 재려고 간바의 재학 기록에 고유한 메모를 넣는다. 낱말표는 이름표만이 아니라 그 메모 글과 근무 · 허가 숫자를 직접 본다(Fable ws-care-report F3).
  const secretNote='리포트에 나가면 안 되는 메모';
  await fx.sql`update engine.synk_learner_stay set revision=revision+1,note=${secretNote} where learner_id=${K.간바.id}::uuid`;
  await reloadCare();if(await root.locator('.st-more[aria-expanded="false"]').count())await root.locator('.st-more').click();await pickCard('간바');
  const leaks=t=>[secretNote,'근무','허가','힘들','안부','메모','14시간','20시간','24시간','64'].filter(w=>t.includes(w));
  const cells=(await root.locator('.st-report').allTextContents()).map(t=>t.replace(/\s+/g,' '));
  check('간바 board has two report cells marked 「보내기 꺼짐 · 받는 곳 동의 전」, the university one addressed to 합성대학교, and no send button',
    cells.length===2&&cells.every(t=>t.includes('보내기 꺼짐 · 받는 곳 동의 전'))&&cells[0].includes('합성대학교 · 출석 · TOPIK · 체류')&&cells[1].includes('부모 안심 리포트 (몽골어)')
    &&await root.locator('.st-board button',{hasText:/보내기|발송/}).count()===0,cells);
  await reportBtn('university').click();await root.locator('#st-rp').waitFor();
  const uniNames=await root.locator('#st-rp .st-rp-row b').allTextContents(),uniRows=await flat(root.locator('#st-rp .st-rp-rows'));
  check('the university sheet gathers 간바 and 바트 at 합성대학교, leaves out 오유나 at 합성대학교 어학당, and marks the picked student',
    (await root.locator('#st-rp h4').textContent())==='합성대학교 국제처 귀하'&&uniNames.length===2&&uniNames.some(t=>t.startsWith('간바')&&t.includes('고른 학생'))&&uniNames.some(t=>t.startsWith('바트'))&&!uniRows.includes('오유나')
    &&await reportBtn('university').getAttribute('aria-expanded')==='true',{uniNames,uniRows});
  check('the university sheet states class attendance, TOPIK and stay, with 바트\'s past stay as 만료',uniRows.includes('반 출석 100% · 최근 1회')&&uniRows.includes('TOPIK II 4급')&&uniRows.includes(`체류 ${ymd(addDays(d,-2))} 만료`)&&uniRows.includes(`체류 ${ymd(addDays(d,212))}까지`),uniRows);
  await reportBtn('parent').click();await root.locator('#st-rp .st-rp-lines').waitFor();
  const mn=await root.locator('#st-rp .st-rp-lines [lang="mn"]').allTextContents(),parentText=await flat(root.locator('#st-rp .st-rp-lines'));
  check('opening the parent report closes the university one and shows Mongolian lines, each with Korean under it',
    await reportBtn('university').getAttribute('aria-expanded')==='false'&&await reportBtn('parent').getAttribute('aria-expanded')==='true'&&mn.length===await root.locator('#st-rp .st-rp-lines li').count()&&mn.length===7
    &&mn[0].startsWith('Сайн байна уу. 간바')&&parentText.includes('반 수업 출석: 최근 1회 가운데 100%')&&parentText.includes('담당 멘토:')&&(await flat(root.locator('#st-rp'))).includes('몽골어 검수 전'),{mn,parentText});
  check('neither sheet carries check-in answers, work hours, permits, record notes or the university\'s own rate',leaks(uniRows).length===0&&leaks(parentText).length===0,{uni:leaks(uniRows),parent:leaks(parentText)});
  await reportBtn('parent').click();check('pressing the open report again closes it',await root.locator('#st-rp').count()===0&&await reportBtn('parent').getAttribute('aria-expanded')==='false');
  // 허가 칸에 적던 값은 「미리 보기」로 다시 그려도 남는다(Fable ws-care-report F2). 저장하지 않고 다른 학생으로 가면 남기지 않는다.
  const permitHours=root.locator('[data-st-permit] input[name="weeklyHours"]');
  await permitHours.fill('30');await reportBtn('university').click();await root.locator('#st-rp').waitFor();
  check('typing a permit and then opening a report keeps the typed hours (Fable ws-care-report F2)',await permitHours.inputValue()==='30',await permitHours.inputValue());
  await reportBtn('university').click();
  const scoped=await page.evaluate(()=>{const base={stay:{university:'합성대학교'},attendanceRate:null,topikBest:null};
    const me={...base,id:'a',classId:'c1',className:'가반',name:'같은 이름',stage:'enrolled'},twin={...base,id:'b',classId:'c2',className:'나반',name:'같은 이름',stage:'arrived'};
    const before={...base,id:'p',classId:'c1',className:'가반',name:'수속 학생',stage:'path'},all=[me,twin,before];
    return {rows:stUniversityReport(me,all,'2026-12-01').rows.map(x=>x.name+'/'+x.classShown),before:stUniversityReport(before,all,'2026-12-01')};});
  check('the university sheet keeps pre-entry students out and names the class when one name shows twice (Fable ws-care-report F1 · F4)',
    JSON.stringify(scoped.rows)===JSON.stringify(['같은 이름/가반','같은 이름/나반'])&&scoped.before?.before===true,scoped);
  await reportBtn('parent').click();await pickCard('오유나');
  check('picking another student closes the open sheet',await root.locator('#st-rp').count()===0);
  await reportBtn('university').click();const ounaRows=await flat(root.locator('#st-rp .st-rp-rows'));
  check('오유나 gets her own 합성대학교 어학당 sheet without the rate that university gave',(await root.locator('#st-rp h4').textContent())==='합성대학교 어학당 국제처 귀하'&&ounaRows.startsWith('오유나')&&!ounaRows.includes('64'),ounaRows);
  await reportBtn('parent').click();const ounaParent=await flat(root.locator('#st-rp .st-rp-lines'));
  check('오유나\'s parent report uses the attendance tile\'s pick (the university rate with its date) and, with no mentor, points to SYNK',
    ounaParent.includes(`대학 출석: 64% (${ymd(addDays(d,-3))}, 대학이 알려 준 값)`)&&ounaParent.includes('Их сургуулийн ирц: 64%')&&ounaParent.includes('궁금한 점은 SYNK로 연락해 주세요.')&&!ounaParent.includes('담당 멘토:'),ounaParent);
  await capture('care-report-1440.png');
  await pickCard('간바');check('back on 간바 the unsaved 30 is gone and the saved 20 shows',await permitHours.inputValue()==='20',await permitHours.inputValue());
  // 옛 PC 앱이 허가 저장을 거절한 뒤에는 어느 학생 판에서든 까닭 글이 선다(Fable ws-care-work FA1). 중앙이 안부를 이번에 못 붙였다고 하면 「준비 중」과 다르게 적는다(Fable ws-care-checkin F1).
  const shown=await page.evaluate(()=>{const draw=()=>{const div=document.createElement('div');div.innerHTML=StudentsView.inner(studentsModel());return div;};
    students.permitOld=true;const old=draw().querySelector('[data-st-permit] .st-permit-err')?.textContent||'';students.permitOld=false;
    const keep=students.data;students.data={...keep,checkinWeek:undefined,workWeek:undefined,careUnavailable:true};const missed=draw();students.data=keep;
    return {old,tile:missed.querySelectorAll('.st-tile')[1]?.textContent||'',foot:missed.querySelector('.st-care-foot')?.textContent||''};});
  check('an old PC app note shows on any student board once permits were refused there (Fable ws-care-work FA1)',shown.old.includes('이 PC 앱은 아직 허가 시간 저장을 몰라요'),shown.old);
  check('when the center could not attach the check-in this time, the tile and foot say so instead of 「준비 중」 (Fable ws-care-checkin F1)',shown.tile.includes('이번에는 읽지 못했어요')&&shown.foot.includes('이번에는 읽지 못했어요')&&!shown.tile.includes('준비 중'),shown);
  await pickCard('엥흐');
  check('엥흐 has no university on record: the university cell says so and offers no preview',(await root.locator('.st-report').first().textContent()).includes('재학 기록에 대학이 없어요')&&await reportBtn('university').count()===0&&await reportBtn('parent').count()===1);
  await pickCard('바트');await page.setViewportSize({width:390,height:844});await page.waitForTimeout(200);await fits(390);
  const bat390=await oneLine();check('at 390 the work tile value stays on one line',bat390.every(Boolean),bat390);
  await root.locator('.st-tiles-wrap').scrollIntoViewIfNeeded();await capture('care-work-390.png');
  await root.locator('[data-st-permit]').scrollIntoViewIfNeeded();await capture('care-work-permit-390.png');
  await reportBtn('university').click();await root.locator('#st-rp').scrollIntoViewIfNeeded();await page.waitForTimeout(100);await fits(390);await capture('care-report-390.png');
  await reportBtn('parent').click();await root.locator('#st-rp').scrollIntoViewIfNeeded();await page.waitForTimeout(100);await fits(390);await capture('care-report-parent-390.png');
  const reportTiny=await page.evaluate(()=>[...document.querySelectorAll('#students-root .st-reports-wrap *')].filter(el=>el.getClientRects().length&&el.childElementCount===0&&el.textContent.trim()&&parseFloat(getComputedStyle(el).fontSize)<12).map(el=>el.textContent.trim().slice(0,20)));
  check('no report text is drawn below 12px at 390',reportTiny.length===0,reportTiny);
  await reportBtn('parent').click();
  await page.setViewportSize({width:1440,height:900});await page.waitForTimeout(200);
  careOn=false;await reloadCare();
  if(await root.locator('.st-more[aria-expanded="true"]').count())await root.locator('.st-more').click();
  check('with the switch off again the check-in tile goes back to waiting for the student app',(await tileText(1)).includes('학생 앱에서 준비 중')&&await tonePill('입국 전')==='5',await tileText(1));
  await root.locator('[data-st-jelly="tone"]>button',{hasText:'입국 전'}).click();
  check('the 입국 전 pill keeps the five pre-entry cards, all white',await root.locator('[data-st-jelly="tone"]>.st-jelly').count()===1&&JSON.stringify(await hcName())===JSON.stringify(['나랑','볼드','솔롱고','아리나'])&&(await root.locator('.st-more').textContent())==='1명 더'&&await root.locator('.st-rail .st-hc:not(.st-t-before)').count()===0,await hcName());
  // 「전체」로 돌아와도 고른 학생(나랑)은 그대로이고, 그 카드가 접힌 줄 밖이면 줄이 펼쳐져 보인다.
  await root.locator('[data-st-jelly="tone"]>button',{hasText:'전체'}).click();
  check('back on 전체 the picked 나랑 stays picked and the rails open to show it on three rails',await root.locator('.st-rail').count()===3&&await hc.count()===10&&await root.locator('.st-rail .st-hc[aria-pressed="true"]',{hasText:'나랑'}).count()===1&&(await root.locator('.st-more').textContent())==='줄 접기');
  await root.locator('.st-more').click();check('folding returns to one rail with the first card picked and 「6명 더」',await root.locator('.st-rail').count()===1&&await hc.first().getAttribute('aria-pressed')==='true'&&(await root.locator('.st-more').textContent())==='6명 더');
  await root.locator('.st-more').click();check('「6명 더」 opens every card on three rails',await root.locator('.st-rail').count()===3&&await hc.count()===10);
  await root.locator('.st-more').click();
  await root.locator('[data-st-jelly="view"]>button',{hasText:'출결 · 만료'}).click();await page.locator('.st-wrap').waitFor();
  check('branch pills show 전체 지점, the two open branches and 지점 미정 only',JSON.stringify(await chip.allTextContents())===JSON.stringify(['전체 지점','울란바토르 직영','한국 · 정착','지점 미정']),await chip.allTextContents());
  check('basis line names the three assigned classes',(await root.locator('.st-basis').textContent()).includes('배정된 반 3개 기준'));
  // 문장 요약: 찍은 반의 출석, 챙길 학생 수, 가장 급한 한 명만(시안 3).
  const say=(await root.locator('.st-say').textContent()).replace(/\s+/g,' ');
  check('the sentence counts 5 present of 7 recorded (71%), 4 students to look after, and names 오기 first',say.includes('찍은 반에서 5명이 왔어요')&&say.includes('71%예요')&&say.includes('챙길 학생은 4명이에요')&&say.includes('가장 급한 일은 오기 · 합성의 5회 연속 결석이에요'),say);
  const row=(name,anchor)=>root.locator(`.st-ag[data-anchor="${anchor}"]`,{hasText:name});
  const text=async locator=>(await locator.textContent()).replace(/\s+/g,' ');
  check('agenda counts: two stay rows (58 days, expired), one TOPIK row (40 days), one streak row',await root.locator('.st-agenda .st-ag[data-anchor="stay"]').count()===2&&await root.locator('.st-agenda .st-ag[data-anchor="topik"]').count()===1&&await root.locator('.st-agenda .st-ag[data-anchor="streak"]').count()===1);
  check('오유나 has a D-4-1 stay row at D-58 and a university attendance row under 70%',(await text(row('오유나','stay'))).includes('비자 D-4-1')&&(await text(row('오유나','stay'))).includes('D-58')&&(await text(row('오유나','attendance-university'))).includes('대학 출석 64%'));
  check('간바 has the TOPIK II 4급 row at D-40 with the mentor',/TOPIK 만료.*TOPIK II 4급.*멘토.*D-40/.test(await text(row('간바','topik'))),await text(row('간바','topik')));
  check('the agenda starts with 지금: 오기 streak first, 바트 expired stay inside 지금',(await root.locator('.st-ag-h').first().textContent())==='지금'&&(await text(root.locator('.st-agenda .st-ag').first())).includes('오기')&&(await root.locator('.st-agenda .st-ag').first().getAttribute('data-anchor'))==='streak'&&(await text(row('바트','stay'))).includes('2일 지남')&&(await text(row('바트','stay'))).includes('만료'));
  check('오기 shows the five-session streak and low class attendance',(await text(row('오기','streak'))).includes('5회 이어서 결석')&&(await text(row('오기','attendance'))).includes('출석 0%'));
  check('unshared learner is named as not recorded',(await root.locator('.st-off').textContent()).includes('사랑')&&(await root.locator('.st-off').textContent()).includes('기록하지 않아요'));
  const stage=async label=>(await root.locator('[data-st-jelly="stage"]>button',{hasText:label}).locator('em').textContent()).trim();
  check('journey pills: 모두 10 · 어학원 6 · 유학 수속 0 · 입국 · 정착 2 · 한국 재학 2',await stage('모두')==='10'&&await stage('어학원 재원')==='6'&&await stage('유학 수속')==='0'&&await stage('입국 · 정착')==='2'&&await stage('한국 재학')==='2',[await stage('모두'),await stage('어학원 재원'),await stage('입국 · 정착'),await stage('한국 재학')]);
  check('only the first class still to mark gets the dark button',await root.locator('.st-go').count()===1&&(await root.locator('.st-cl').filter({has:page.locator('.st-go')}).locator('.st-cl-name').textContent())==='합성 한국 기수 2028 봄');
  await capture('overview-1440.png');await fits(1440);
  // 검수자가 그림 밖에서도 화면 글을 읽게 보이는 글을 남긴다(카본 B1).
  const saveText=async(name,locator=root)=>{const path=join(out,name);await writeFile(path,await locator.innerText());report.screenshots.push(path);};
  await saveText('text-overview-1440.txt');
  // ── 지점 거르기 · 지점 정하기 ──
  await chip.filter({hasText:'한국 · 정착'}).click();
  check('choosing a branch pill slides a jelly pill to it',await root.locator('[data-st-jelly="branch"]>.st-jelly').count()===1&&(await pressedChip.textContent())==='한국 · 정착');
  check('Korea filter keeps only the Korea cohort class',JSON.stringify(await root.locator('.st-cl-name').allTextContents())===JSON.stringify(['합성 한국 기수 2028 봄']));
  const settled=await page.waitForFunction(()=>!document.querySelector('.st-jelly'),null,{timeout:3000}).then(()=>true,()=>false);check('the moving pill is removed when it arrives',settled,await page.evaluate(()=>[...document.querySelectorAll('.st-jelly')].map(el=>[el.getAnimations().map(a=>a.playState+':'+a.currentTime),el.isConnected])));
  await chip.filter({hasText:'지점 미정'}).click();
  await root.locator(`[data-st-branch-for="${weekend.class_id}"]`).selectOption(String(branches.get('ulaanbaatar')));
  await root.locator('.st-notice',{hasText:'반의 지점을 정했어요'}).waitFor();
  const [mapped]=await fx.sql`select b.branch_key from engine.synk_class_branches c join engine.synk_branches b using(branch_id) where c.class_id=${weekend.class_id}::uuid`;
  check('choosing a branch stores it and 지점 미정 disappears',mapped?.branch_key==='ulaanbaatar'&&!(await chip.allTextContents()).includes('지점 미정'),mapped);
  // 정해진 반에도 지점 고르기가 남고, 바꿀 때는 한 번 묻는다. 물음을 거절하면 그대로다(Fable 최종 F7).
  const weekendPick=root.locator(`[data-st-branch-for="${weekend.class_id}"]`);
  check('an assigned class keeps a branch picker showing its branch',await weekendPick.inputValue()===String(branches.get('ulaanbaatar')));
  let asked='';page.once('dialog',dialog=>{asked=dialog.message();dialog.dismiss();});await weekendPick.selectOption(String(branches.get('korea')));await page.waitForTimeout(300);
  const [kept]=await fx.sql`select b.branch_key from engine.synk_class_branches c join engine.synk_branches b using(branch_id) where c.class_id=${weekend.class_id}::uuid`;
  check('changing a set branch asks first; declining keeps it',asked.includes('바꿀까요')&&kept?.branch_key==='ulaanbaatar'&&await root.locator(`[data-st-branch-for="${weekend.class_id}"]`).inputValue()===String(branches.get('ulaanbaatar')),{asked,kept});
  // 반이 닫힌 지점에 매달려 있으면 그 지점이 「닫힌 지점」으로 골라진 채 보인다(Fable 다시 검수 FA1).
  await fx.sql`update engine.synk_branches set active=false where branch_key='ulaanbaatar'`;
  await root.locator('.st-basis [data-st-action="reload"]').click();await page.waitForFunction(()=>!students.loading);
  check('a class on a closed branch shows that branch as closed, not another branch',(await root.locator(`[data-st-branch-for="${fx.cls.class_id}"] option:checked`).textContent()).includes('울란바토르 직영 (닫힌 지점)'));
  await fx.sql`update engine.synk_branches set active=true where branch_key='ulaanbaatar'`;
  await root.locator('.st-basis [data-st-action="reload"]').click();await page.waitForFunction(()=>!students.loading);
  check('with 지점 미정 gone the filter falls back to 전체 지점 and shows every class (카본 A4)',await pressedChip.textContent()==='전체 지점'&&await root.locator('.st-cl').count()===3,await pressedChip.allTextContents());
  // ── 학생 카드: 엥흐(기록 없음)는 「알림 없는 학생」에서 연다. 카드는 그 줄 아래에 펼쳐진다 ──
  await root.locator('[data-st-action="others"]').click();
  await row('엥흐','other').click();const card=root.locator('#st-card');await card.waitFor();
  check('the card opens under the row that opened it',await row('엥흐','other').getAttribute('aria-expanded')==='true'&&await page.evaluate(()=>document.querySelector('.st-ag[aria-expanded="true"]').nextElementSibling?.id)==='st-card');
  await card.locator('[name=stage]').selectOption('enrolled');await card.locator('[name=visaKind]').selectOption('D-2-2');await card.locator('[name=university]').fill('합성대학교');
  await card.locator('[name=program]').fill('학부 1학년');await card.locator('[name=stayExpiresOn]').fill(addDays(d,100));await card.locator('[name=mentorStaffId]').selectOption(String(fx.users.teacher.id));
  await card.scrollIntoViewIfNeeded();await capture('card-1440.png');await saveText('text-card-1440.txt',root.locator('.st-side'));
  // 출석률 칸이 0~100을 넘으면 브라우저 칸 검사가 저장을 막는다(카본 A1).
  await card.locator('[name=universityAttendance]').fill('150');await card.locator('[data-st-action="stay-save"]').click();await page.waitForTimeout(300);
  check('an out-of-range university attendance is stopped before saving',(await fx.sql`select 1 from engine.synk_learner_stay where learner_id=${K.엥흐.id}::uuid`).length===0&&await card.locator('[name=universityAttendance]').evaluate(el=>!el.validity.valid)&&await card.locator('[name=university]').inputValue()==='합성대학교');
  await card.locator('[name=universityAttendance]').fill('');
  // 칸에서 Enter를 누르면 닫히지 않고 저장된다(카본 A2).
  await card.locator('[name=program]').press('Enter');await root.locator('.st-notice',{hasText:'재학 기록을 저장했어요'}).waitFor();
  const [saved]=await fx.sql`select stage,visa_kind,university,stay_expires_on::text as e,mentor_staff_id,revision from engine.synk_learner_stay where learner_id=${K.엥흐.id}::uuid`;
  check('card save stores the stay record with the class teacher as mentor',saved?.stage==='enrolled'&&saved.visa_kind==='D-2-2'&&saved.e===addDays(d,100)&&saved.mentor_staff_id===fx.users.teacher.id&&saved.revision===1,saved);
  check('pressing Enter saved the record and kept the card open',await card.count()===1&&await card.isVisible());
  check('the open card itself says the record was saved (Fable 최종 F4)',(await card.locator('.st-done').textContent()).includes('재학 기록을 저장했어요'));
  check('the new 100-day stay row appears without reload and the card follows 엥흐 there',(await text(row('엥흐','stay'))).includes('D-100')&&(await text(row('엥흐','stay'))).includes('비자 D-2-2')&&await root.locator('.st-agenda .st-ag[data-anchor="stay"]').count()===3&&await row('엥흐','stay').getAttribute('aria-expanded')==='true');
  check('focus stays in the field that was being typed in',await page.evaluate(()=>document.activeElement?.name)==='program');
  // 다른 곳에서 먼저 고쳤으면(판 충돌) 안내가 뜨고 쓰던 칸은 그대로 남는다(카본 A1). 다시 저장하면 새 판 위에 저장된다.
  await fx.sql`update engine.synk_learner_stay set revision=revision+1,note='다른 화면' where learner_id=${K.엥흐.id}::uuid`;
  await card.locator('[name=program]').fill('학부 2학년');await card.locator('[data-st-action="stay-save"]').click();
  await card.locator('.st-error').waitFor();
  // 이 409 하나는 일부러 낸 판 충돌이다. 오류 목록에서 덜고 꼭 하나였는지 본다.
  const conflictHttp=report.httpErrors.filter(r=>r.status===409),conflictConsole=report.consoleErrors.filter(t=>t.includes('409 (Conflict)'));
  check('the deliberate conflict made exactly one 409 response',conflictHttp.length===1&&conflictConsole.length===1,{conflictHttp,conflictConsole});
  report.httpErrors=report.httpErrors.filter(r=>r.status!==409);report.consoleErrors=report.consoleErrors.filter(t=>!t.includes('409 (Conflict)'));
  check('a revision conflict keeps what was typed and says so',await card.locator('[name=program]').inputValue()==='학부 2학년'&&(await card.locator('.st-error').textContent()).includes('쓰신 칸은 그대로'),await card.locator('.st-error').textContent());
  await card.locator('[data-st-action="stay-save"]:not([disabled])').click();
  let again;for(let i=0;i<50;i++){[again]=await fx.sql`select program,revision from engine.synk_learner_stay where learner_id=${K.엥흐.id}::uuid`;if(again?.revision===3)break;await page.waitForTimeout(100);}
  await card.locator('[data-st-action="stay-save"]:not([disabled])').waitFor();check('saving again after the conflict lands on the newer revision',again.program==='학부 2학년'&&again.revision===3,again);
  // 카드가 다른 줄로 옮겨 간 뒤에도 펼친 그 줄을 다시 누르면 접힌다(카본 A1).
  await row('엥흐','stay').click();
  check('after the card followed 엥흐 to the stay row, pressing that row folds it',await card.count()===0&&await row('엥흐','stay').getAttribute('aria-expanded')==='false');
  await row('엥흐','stay').click();await card.waitFor();
  await card.locator('.st-close').click();
  check('closing the card returns focus to that student row',await page.evaluate(()=>[document.activeElement?.dataset?.learner,document.activeElement?.getAttribute('aria-expanded')])+''===[K.엥흐.id,'false']+'');
  // 카드를 연 채 다른 곳에서 고치고 「새로 고침」하면 손대지 않은 칸은 새 값으로 바뀌고, 저장해도 남의 고침이 되돌아가지 않는다(Fable 최종 F1).
  await row('간바','topik').click();await card.waitFor();
  await fx.sql`update engine.synk_learner_stay set revision=revision+1,note='다른 담당 메모',stay_expires_on=${addDays(d,230)}::date where learner_id=${K.간바.id}::uuid`;
  await root.locator('.st-basis [data-st-action="reload"]').click();await page.waitForFunction(()=>!students.loading);
  check('after a reload the untouched card fields show the newer record',await card.locator('[name=note]').inputValue()==='다른 담당 메모'&&await card.locator('[name=stayExpiresOn]').inputValue()===addDays(d,230));
  const [ganbaBefore]=await fx.sql`select revision from engine.synk_learner_stay where learner_id=${K.간바.id}::uuid`;
  await card.locator('[name=program]').fill('학부 2학년');await card.locator('[data-st-action="stay-save"]').click();
  await card.locator('.st-done',{hasText:'재학 기록을 저장했어요'}).waitFor();
  const [ganba]=await fx.sql`select program,note,stay_expires_on::text as e,revision from engine.synk_learner_stay where learner_id=${K.간바.id}::uuid`;
  check('saving only the changed field keeps the other person\'s newer note and date',ganba.program==='학부 2학년'&&ganba.note==='다른 담당 메모'&&ganba.e===addDays(d,230)&&ganba.revision===ganbaBefore.revision+1,ganba);
  await card.locator('.st-close').click();await page.waitForFunction(()=>!students.card);
  // 카드는 목록 안에 있으므로 다른 줄을 누르면 닫힌다. 쓰던 칸이 있으면 먼저 묻고, 거절하면 쓰던 그대로 남는다.
  await row('간바','topik').click();await card.waitFor();await card.locator('[name=note]').fill('비자 연장 서류 확인');
  asked='';page.once('dialog',dialog=>{asked=dialog.message();dialog.dismiss();});await row('바트','stay').click();await page.waitForTimeout(200);
  check('opening another row with typed fields asks first; declining keeps the card and the typing',asked.includes('저장하지 않고')&&await row('간바','topik').getAttribute('aria-expanded')==='true'&&await card.locator('[name=note]').inputValue()==='비자 연장 서류 확인',asked);
  // 쓰던 칸을 두고 「반에서 찍기」로 떠나려 해도 먼저 묻고, 거절하면 이 화면과 쓰던 칸이 남는다(Fable 최종 F2).
  asked='';page.once('dialog',dialog=>{asked=dialog.message();dialog.dismiss();});await root.locator('.st-go, .st-go-quiet').first().click();await page.waitForTimeout(200);
  check('leaving for a class with typed fields asks first; declining stays here',asked.includes('떠날까요')&&await page.evaluate(()=>state.tab)==='students'&&await card.locator('[name=note]').inputValue()==='비자 연장 서류 확인',asked);
  asked='';page.once('dialog',dialog=>{asked=dialog.message();dialog.accept();});await card.locator('[name=note]').press('Escape');await page.waitForTimeout(200);
  check('Esc asks the same, then folds the card and returns focus to its row',asked.includes('저장하지 않고')&&await card.count()===0&&await page.evaluate(()=>document.activeElement?.dataset?.anchor)==='topik');
  // 문장 속 이름을 누르면 「챙길 차례」의 그 줄이 펼쳐지고 초점이 그리로 간다.
  await root.locator('.st-say .st-name').click();await card.waitFor();
  check('the name in the sentence opens that row and moves focus there',await row('오기','streak').getAttribute('aria-expanded')==='true'&&await page.evaluate(()=>document.activeElement?.dataset?.anchor)==='streak');
  await page.keyboard.press('Escape');
  check('Esc with focus on the open row folds the card (카본 A3)',await card.count()===0&&await page.evaluate(()=>document.activeElement?.dataset?.anchor)==='streak');
  await row('오기','streak').click();await card.waitFor();await row('오기','streak').click();check('pressing the open row again folds it',await card.count()===0);
  // 카드를 연 채 다른 탭으로 가면 카드가 닫히고, 돌아오면 화면이 다시 선다(카본 A5).
  await row('간바','topik').click();await card.waitFor();
  await page.evaluate(()=>{state.tab='home';render();});await page.waitForTimeout(200);
  check('leaving the tab closes the open student card',await page.evaluate(()=>students.card===null&&!document.querySelector('[data-st-form]')));
  await page.evaluate(()=>{state.tab='students';render();});await page.locator('#students-root .st-wrap').waitFor();
  await page.reload();await page.locator('.st-care').waitFor();
  check('after a page reload the page opens on 밀착 관리 again',await root.locator('[data-st-jelly="view"]>button[aria-pressed="true"]').textContent()==='밀착 관리');
  await root.locator('[data-st-jelly="view"]>button',{hasText:'출결 · 만료'}).click();await page.locator('.st-wrap').waitFor();
  check('after reload the saved record and alerts are still there',(await text(page.locator('#students-root .st-ag[data-anchor="stay"]',{hasText:'엥흐'}))).includes('학부 2학년'));
  // 단계를 거르면 문장의 챙길 학생 수도 그 단계 기준이라고 말한다(카본 A2).
  await root.locator('[data-st-jelly="stage"]>button',{hasText:'입국 · 정착'}).click();
  const sayStage=(await root.locator('.st-say').textContent()).replace(/\s+/g,' ');
  check('with a stage pill the sentence says the count is for that stage',sayStage.includes('입국 · 정착 학생 가운데 챙길 학생은 1명이에요')&&sayStage.includes('가장 급한 일은 바트 · 합성의'),sayStage);
  await root.locator('[data-st-jelly="stage"]>button',{hasText:'모두'}).click();
  // 공결만 찍힌 날은 「아직 찍은 반이 없어요」가 아니라 모두 공결이라고 말한다(카본 A5).
  const excusedOnly=await page.evaluate(()=>{const keep=students.data;students.data={...keep,classes:keep.classes.map(c=>({...c,branchToday:c.branchToday&&{...c.branchToday,counts:{present:0,late:0,absent:0,excused:1,unrecorded:0}}}))};const vm=studentsModel();students.data=keep;const div=document.createElement('div');div.innerHTML=StudentsView.inner(vm);return div.querySelector('.st-say').textContent;});
  check('a day with only excused marks says so, not that nothing was marked',excusedOnly.includes('모두 공결')&&!excusedOnly.includes('아직'),excusedOnly);
  const tinyWide=await page.evaluate(()=>[...document.querySelectorAll('#students-root *')].filter(el=>el.getClientRects().length&&el.childElementCount===0&&el.textContent.trim()&&parseFloat(getComputedStyle(el).fontSize)<12).map(el=>el.textContent.trim().slice(0,20)));check('text stays 12px or larger at 1440',tinyWide.length===0,tinyWide);
  // ── 밀착 관리에서 재학 기록 고치기: 카드가 고른 학생 판 안에 열리고, 저장 뒤에도 그 학생 판에 남는다 ──
  await root.locator('[data-st-jelly="view"]>button',{hasText:'밀착 관리'}).click();await page.locator('.st-care').waitFor();
  if(await root.locator('.st-more[aria-expanded="false"]').count())await root.locator('.st-more').click();
  await root.locator('.st-rail .st-hc',{hasText:'바트'}).click();await root.locator('[data-st-action="care-edit"]').click();
  const boardCard=root.locator('.st-board #st-card');await boardCard.waitFor();
  check('재학 기록 고치기 opens the record card inside the picked student board with focus in the form',await page.evaluate(()=>Boolean(document.activeElement?.closest?.('.st-board [data-st-form]'))));
  await boardCard.locator('[name=mentorStaffId]').selectOption(String(fx.users.teacher.id));await boardCard.locator('[data-st-action="stay-save"]').click();
  await boardCard.locator('.st-done',{hasText:'재학 기록을 저장했어요'}).waitFor();
  const [bat]=await fx.sql`select mentor_staff_id from engine.synk_learner_stay where learner_id=${K.바트.id}::uuid`;
  check('saving from the board stores the mentor and the board stops asking for one',bat?.mentor_staff_id===fx.users.teacher.id&&!(await flat(root.locator('.st-read'))).includes('담당 멘토가 아직')&&await root.locator('.st-rail .st-hc[aria-pressed="true"]',{hasText:'바트'}).count()===1,bat);
  await capture('care-edit-1440.png');
  await boardCard.locator('[name=note]').fill('면담 메모');
  asked='';page.once('dialog',dialog=>{asked=dialog.message();dialog.dismiss();});await root.locator('.st-rail .st-hc').first().click();await page.waitForTimeout(200);
  check('picking another card with typed fields asks first; declining keeps the board card and the typing',asked.includes('저장하지 않고')&&await boardCard.locator('[name=note]').inputValue()==='면담 메모');
  page.once('dialog',dialog=>dialog.accept());await boardCard.locator('.st-close').click();
  check('closing the board card returns focus to 재학 기록 고치기',await page.evaluate(()=>document.activeElement?.dataset?.stAction)==='care-edit');
  await root.locator('[data-st-jelly="view"]>button',{hasText:'출결 · 만료'}).click();await page.locator('.st-wrap').waitFor();
  // ── 밤 바탕 · 390 폭 ──
  await page.evaluate(()=>document.documentElement.setAttribute('data-lobby-theme','night'));await page.waitForTimeout(150);await capture('overview-night-1440.png');
  await page.evaluate(()=>document.documentElement.removeAttribute('data-lobby-theme'));
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(200);await fits(390);await capture('overview-390.png');
  // 첫 화면만이 아니라 쪽 전체도 찍는다(카본 B3).
  await capture('overview-390-full.png',{full:true});await saveText('text-overview-390.txt');
  await root.locator('[data-st-jelly="view"]>button',{hasText:'밀착 관리'}).click();await page.locator('.st-care').waitFor();await page.waitForTimeout(150);
  await fits(390);await capture('care-390.png');await capture('care-390-full.png',{full:true});await saveText('text-care-390.txt');
  const careTiny390=await page.evaluate(()=>[...document.querySelectorAll('#students-root *')].filter(el=>el.getClientRects().length&&el.childElementCount===0&&el.textContent.trim()&&parseFloat(getComputedStyle(el).fontSize)<12).map(el=>el.textContent.trim()));
  check('no 밀착 관리 text is drawn below 12px at 390',careTiny390.length===0,careTiny390);
  const pillsFit=await page.evaluate(()=>{const g=document.querySelector('[data-st-jelly="tone"]'),r=g.getBoundingClientRect();return [...g.querySelectorAll(':scope>button')].map(b=>{const q=b.getBoundingClientRect();return q.left>=r.left-1&&q.right<=r.right+1;});});
  check('all five signal pills fit inside their track at 390 (Fable F3)',pillsFit.length===5&&pillsFit.every(Boolean),pillsFit);
  const zero=await page.evaluate(()=>[...document.querySelectorAll('[data-st-jelly="tone"]>button')].filter(b=>b.querySelector('em')?.textContent.trim()==='0').map(b=>b.disabled));
  check('a signal pill with no students is disabled (카본 A2)',zero.length>0&&zero.every(Boolean),zero);
  await root.locator('[data-st-jelly="view"]>button',{hasText:'출결 · 만료'}).click();await page.locator('.st-wrap').waitFor();
  await page.locator('#students-root .st-side').evaluate(element=>element.scrollIntoView({block:'start',behavior:'instant'}));await page.waitForTimeout(100);await capture('alerts-390.png');
  const tiny=await page.evaluate(()=>[...document.querySelectorAll('#students-root *')].filter(el=>el.getClientRects().length&&el.childElementCount===0&&el.textContent.trim()&&parseFloat(getComputedStyle(el).fontSize)<12).map(el=>el.textContent.trim().slice(0,20)));check('text stays 12px or larger at 390',tiny.length===0,tiny);
  await page.locator('#students-root .st-ag[data-anchor="stay"]',{hasText:'오유나'}).click();await page.locator('#st-card').waitFor();await page.locator('#st-card').scrollIntoViewIfNeeded();await fits(390);await capture('card-390.png');
  // 재학 기록을 지우면 지우기 단추가 사라져도 초점은 열린 카드에 남는다(카본 A4).
  page.once('dialog',dialog=>dialog.accept());await page.locator('#st-card [data-st-action="stay-delete"]').click();
  await page.locator('#st-card .st-done',{hasText:'재학 기록을 지웠어요'}).waitFor();
  check('deleting a record keeps focus inside the open card',(await fx.sql`select 1 from engine.synk_learner_stay where learner_id=${K.오유나.id}::uuid`).length===0&&await page.evaluate(()=>Boolean(document.activeElement?.closest?.('#st-card'))));
  // 멘토가 반 담당에서 빠져도 카드는 그 멘토를 고른 채 보이고 다시 고르라고 알린다. 「정하지 않음」으로 보여 저장 때 멘토가 지워지지 않는다(릴리스 카본 A1).
  const goneCard=await page.evaluate(()=>{const k=students.data.classes.find(c=>c.learners?.some(l=>l.name?.startsWith('간바')));const l=k.learners.find(x=>x.name.startsWith('간바'));const c={...k,staff:(k.staff||[]).filter(s=>s.id!==l.stay.mentorStaffId)};
    const prev=students.card;students.card={classId:c.id,learnerId:l.id,anchor:'topik'};const vm=studentsCardModel(c,l);students.card=prev;const div=document.createElement('div');div.innerHTML=StudentsView.card(vm);const select=div.querySelector('[name=mentorStaffId]');
    return {id:l.stay.mentorStaffId,value:select.value,label:select.selectedOptions[0]?.textContent||'',text:div.textContent};});
  check('a mentor who left the class stays chosen and the card asks to pick again',Boolean(goneCard.id)&&goneCard.value===goneCard.id&&goneCard.label.includes('이 반 담당 아님')&&goneCard.text.includes('멘토를 다시 골라 주세요'),goneCard);
  // 쓰는 사이 중앙 스위치가 꺼지면 저장은 404 RECORDS_UNAVAILABLE이고, 카드는 오류 없이 닫혀 「아직 열리지 않았어요」 화면으로 바뀐다(릴리스 카본 A3).
  studentsOn=false;
  await page.locator('#st-card [name=note]').fill('스위치 시험');await page.locator('#st-card [data-st-action="stay-save"]').click();
  await page.waitForFunction(()=>!students.card&&!students.loading&&(document.querySelector('#students-root h1')?.textContent||'').includes('아직 열리지 않았어요'));
  const offHttp=report.httpErrors.filter(r=>r.status===404),offConsole=report.consoleErrors.filter(t=>t.includes('404'));
  check('a save after the switch went off closes the card quietly and shows the not-open page',await page.evaluate(()=>!document.querySelector('[data-st-form]')&&!document.querySelector('#students-root .st-error'))&&offHttp.length===1&&offConsole.length===1,{offHttp,offConsole});
  report.httpErrors=report.httpErrors.filter(r=>r.status!==404);report.consoleErrors=report.consoleErrors.filter(t=>!t.includes('404'));
  studentsOn=true;
  // 수업 서버가 학생 기록을 붙이지 못한 응답은 「아직 열리지 않았어요」가 아니라 「불러오지 못했어요」와 다시 불러오기다(Fable 최종 F3).
  const skipped=await page.evaluate(()=>{const keep=students.data;students.data={...keep,students:undefined,studentsUnavailable:true};const vm=studentsModel();students.data=keep;return vm;});
  check('a response without student records is shown as not loaded, not as closed',skipped.phase==='closed'&&skipped.closed.unavailable===true&&(await page.evaluate(vm=>{const div=document.createElement('div');div.innerHTML=StudentsView.inner(vm);return div.textContent;},skipped)).includes('불러오지 못했어요'),skipped);
  const busy=await page.evaluate(()=>{const div=document.createElement('div');div.innerHTML=StudentsView.inner({phase:'closed',notice:null,closed:{classCount:3,unavailable:true,loading:true}});return div.querySelector('[data-st-action="reload"]').outerHTML;});
  check('the reload button in that state shows it is working (Fable 다시 검수 FA3)',busy.includes('다시 확인하는 중이에요')&&busy.includes('disabled'),busy);
  // 회사 세션이 끝나면(401 → 로그인 화면) 열린 학생 카드와 학생 자료가 바로 지워진다(Fable 최종 F1).
  await page.evaluate(()=>{state.user=null;state.csrf='';state.data=null;renderAuth();});await page.waitForTimeout(200);
  check('a company session ending closes and empties the student card and drops student data',await page.evaluate(()=>!document.querySelector('[data-st-form]')&&students.card===null&&students.data===null));
  check('browser has no page errors',report.errors.length===0,report.errors);check('browser has no console errors',report.consoleErrors.length===0,report.consoleErrors);check('all assets load',report.assetErrors.length===0,report.assetErrors);check('no failed API or document responses',report.httpErrors.length===0,report.httpErrors);check('no unexpected external requests',report.unexpectedRequests.length===0,report.unexpectedRequests);
  report.ok=true;
}catch(error){report.ok=false;report.failure=error.stack;process.exitCode=1;if(page)try{await capture('failure-viewport.png');report.failureText=(await page.locator('body').innerText()).slice(0,8000);}catch{}}
finally{if(browser)await browser.close();if(company)await company.stop();if(fx)await fx.close();const safe=resolve(dataDir);assert.ok(safe.startsWith(resolve(tmpdir())+sep)&&safe.split(sep).at(-1).startsWith('synk-workspace-students-ui-'));await rm(safe,{recursive:true,force:true});if(previousJobs===undefined)delete process.env.SYNK_COMPANY_BACKGROUND_JOBS_ENABLED;else process.env.SYNK_COMPANY_BACKGROUND_JOBS_ENABLED=previousJobs;await mkdir(out,{recursive:true});await writeFile(join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({ok:report.ok,passed:report.checks.filter(c=>c.ok).length,total:report.checks.length,failure:report.failure?.split('\n').slice(0,4).join(' | '),out}));}
