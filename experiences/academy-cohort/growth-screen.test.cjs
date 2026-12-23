'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const test=require('node:test'),eq=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),A=require('./core.js'),G=require('./growth.js');
const {dated,page}=require('./dated.cjs');
dated();
test('오프라인 기록부의 시연 일정, 강사 기록, 담당자 연결과 복원',async t=>{
 let b;
 const missing=e=>/not found|doesn.t exist|not installed/i.test(e.message);
 try{b=await chromium.launch({channel:'chrome'});}catch(e){
  if(!missing(e))throw e;
  try{b=await chromium.launch();}catch(f){if(!process.env.GROW_CAPTURE&&missing(f))return t.skip('브라우저가 필요합니다.');throw f;}
 }
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'academy-growth-'));
 t.after(async()=>{await b.close();fs.rmSync(dir,{recursive:true,force:true});});
 const site=pathToFileURL(require('./build-growth.cjs')(dir)).href;
 const date='2027-02-23';
 const r={...A.empty(),id:'T001',state:'확정',verified:true,accepted:true,f9:'가능',f10:'가능'};
 const x={...A.empty(A.kinds[2]),id:'B001',state:'확정',verified:true,accepted:true,staff:'후보 A',dates:[date],date};
 const file=txt=>({name:'test.json',mimeType:'application/json',buffer:Buffer.from(txt)});
 const errors=[];
 const p=await b.newPage({viewport:{width:390,height:830}});p.setDefaultTimeout(5500);
 await page(p);
 p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 await p.route(/^https?:/,route=>{errors.push('외부 요청');return route.abort();});
 await p.addInitScript(()=>{Date.now=()=>Date.parse('2027-03-05T12:00+09:00');});
 await p.goto(site);
 const download=async selector=>{
  const [f]=await Promise.all([p.waitForEvent('download'),p.click(selector)]);
  return fs.readFileSync(await f.path(),'utf8');
 };
 const shot=async name=>{
  eq.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name);
  if(process.env.GROW_CAPTURE){fs.mkdirSync(process.env.GROW_CAPTURE,{recursive:true});await p.screenshot({path:path.join(process.env.GROW_CAPTURE,name+'.png'),fullPage:true});}
 };
 eq.deepEqual(errors,[]);
 await p.check('#sa22-1900');await p.check('#sb22-1900');await p.fill('#sh22-1900','W045');
 eq.deepEqual(JSON.parse(await download('#panel-download')),{a:['22-1900'],b:['22-1900'],held:[{id:'W045',code:'22-1900'}]});
 await shot('panel');
 await p.setInputFiles('#roster',file(A.dump([r,x])));
 await p.waitForSelector('#instructor option[value="T001"]',{state:'attached'});
 await p.click('#t2');await p.selectOption('#instructor','T001');
 for(const [k,v]of Object.entries({att:'출석',task:'제출',topic:'1',result:'도움 필요'}))await p.selectOption('#'+k,v);
 await p.fill('#explain','0');await p.check('#incident-none');await p.click('#save-week');
 eq.match(await p.innerText('#summary'),/1주 0점/);
 await shot('week');
 await p.click('#t3');await p.selectOption('#lesson','0');await p.selectOption('#fres','혼자 성공');await p.check('#fok');await p.click('#save-field');
 const raw=await download('#backup'),book=G.load(raw);
 eq.equal(book.fields.length,1);eq.equal(book.weeks.length,1);eq.equal(book.weeks[0].incident,null);
 await shot('field');
 await p.reload();await p.setInputFiles('#restore',file(raw));await p.waitForFunction(()=>document.getElementById('sa22-1900').checked);
 await p.setInputFiles('#roster',file(A.dump([r,x])));await p.waitForSelector('#instructor option[value="T001"]',{state:'attached'});
 await p.click('#t2');await p.selectOption('#instructor','T001');eq.equal(await p.inputValue('#explain'),'0');
 eq.match(await p.innerText('#summary'),/혼자 성공한 비율 1\/1/);
 await p.click('#remove-week');eq.ok(await p.isDisabled('#remove-week'));
 const restored=G.load(await download('#backup'));eq.equal(restored.weeks.length,0);eq.equal(restored.fields.length,1);
 for(const width of [320,1440]){await p.setViewportSize({width,height:850});for(const id of ['t1','t2','t3']){await p.click('#'+id);await shot(id+width);}}
 eq.deepEqual(errors,[]);
});
