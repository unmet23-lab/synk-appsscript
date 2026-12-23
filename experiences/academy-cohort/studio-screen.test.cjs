'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {pathToFileURL}=require('node:url'),A=require('./core.js'),G=require('./growth.js'),Z=require('./studio.js'),build=require('./build-studio.cjs');
const {dated,page}=require('./dated.cjs');
dated();
test('배부용 성과표에서 후보별 출력, 원본 보존, 보관 파일과 기수별 계산을 확인한다',async t=>{
 let browser;const {chromium}=require('playwright');
 try{browser=await chromium.launch({channel:'chrome'});}catch(e){
   if(!/doesn.t exist|not installed|not found/i.test(e.message))throw e;
   try{browser=await chromium.launch();}catch(error){if(process.env.STUDIO_SHOT||!/doesn.t exist|not installed|not found/i.test(error.message))throw error;return t.skip('Chromium 필요');}
 }
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'academy-studio-')),file=process.env.STUDIO_FILE||build(root);
 t.after(async()=>{await browser.close();fs.rmSync(root,{recursive:true,force:true});});
 const teacher={...A.empty(),id:'W001',f9:'가능',f10:'가능',state:'확정',accepted:true,verified:true};
 const rows=[teacher,{...teacher,id:'W002'}];
 const w={id:'W001',week:1,attendance:'출석',task:'보완',topic:1,result:'도움 필요',explain:52,incident:72};
 const book=G.blank();book.weeks=[w,{...w,id:'W002',explain:90}];
 for(const width of [390,1440,320])await t.test(String(width),async()=>{
   const p=await browser.newPage({viewport:{width,height:width===1440?930:844}});
   await page(p);
   p.setDefaultTimeout(3200);const errors=[];
   p.on('pageerror',e=>errors.push(e.message));p.on('request',q=>{if(/^https?:/.test(q.url()))errors.push('외부 요청')});
   const snap=async id=>{
     a.deepEqual(errors,[]);a.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'화면 너비 '+id);
     if(process.env.STUDIO_SHOT){const dest=path.join(process.env.STUDIO_SHOT,String(width));fs.mkdirSync(dest,{recursive:true});
       await p.screenshot({path:path.join(dest,id+'.png'),fullPage:true});}
   };
   await p.goto(pathToFileURL(file).href);a.deepEqual(errors,[]);
   const load=(id,text)=>p.setInputFiles('#'+id,{name:id+'.json',mimeType:'application/json',buffer:Buffer.from(text)});
   await load('roster',A.dump(rows));await load('growth',G.dump(book));
   await p.selectOption('#person','W001');await p.check('[name=revision][value="1"]');await p.selectOption('#demoWeek','1');await p.click('#portfolio');
   a.match(await p.innerText('#record'),/52점/);a.doesNotMatch(await p.innerText('#record'),/W002|90점/);
   await snap('포트폴리오');await p.selectOption('#person','W002');a.ok(await p.isDisabled('#saveText'));
   a.equal(await p.inputValue('#demoWeek'),'');a.ok(!(await p.isChecked('[name=revision][value="1"]')));
   const fill=async(data)=>{for(const [k,v] of Object.entries(data))await p.fill('[name='+k+']',v)};
   await p.click('#tab-impact');await p.selectOption('#impact-topic','1');
   await fill({days:'7',minutes0:'18',minutes1:'8',cost0:'5000',cost1:'3000',n0:'10',n1:'5',err0:'4',err1:'1',uses:'4',startCost:'3000'});
   await p.click('#calculateImpact');a.match(await p.innerText('#benefit'),/40분 감소/);await snap('효과');
   const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#impactSave')]);
   const saved=fs.readFileSync(await dl.path(),'utf8');a.equal(Z.restore('impact',saved).uses,'4');
   await p.fill('[name=uses]','7');a.ok(await p.isDisabled('#saveText'));
   await load('impactRestore',saved);await p.waitForFunction(()=>document.querySelector('#benefit').textContent.includes('40분 감소'));
   await p.click('#tab-budget');await p.selectOption('#budget-mode','plan');
   const data={cohort:'1',paid:'4',unit:'1320000',refund:'0',prep:'12.5',teach:'36',follow:'10',hourly:'20000',ad:'400000',tools:'50000',other:'0'};
   await fill(data);await p.click('#calculateBudget');a.match(await p.innerText('#margin'),/3,660,000원/);
   await p.selectOption('#budget-mode','actual');a.equal(await p.inputValue('[name=paid]'),'');a.ok(await p.isDisabled('#saveText'));
   await fill({...data,paid:'2',received:'2000000'});await p.click('#calculateBudget');a.match(await p.innerText('#margin'),/380,000원/);
   await snap('수익성');await p.emulateMedia({media:'print'});a.doesNotMatch(await p.innerText('body'),/W001|52점|40분 감소/);
   a.deepEqual(errors,[]);await p.close();
 });
});
