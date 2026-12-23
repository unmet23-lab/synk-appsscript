'use strict';
const test=require('node:test'),a=require('node:assert/strict'),Z=require('./studio.js'),G=require('./growth.js'),A=require('./core.js');
require('./dated.cjs').dated();
const budget={cohort:'1',mode:'plan',paid:'4',unit:'1320000',refund:'0',prep:'12.5',teach:'36',follow:'10',hourly:'20000',ad:'400000',tools:'50000',other:'0'};
const impact={topic:'1',days:'7',minutes0:'18',minutes1:'8',cost0:'5000',cost1:'3000',n0:'10',n1:'5',err0:'4',err1:'1',uses:'4',startCost:'3000'};
test('교육비 예상과 실제 수납을 분리하고 지급비와 담당자 노동비를 한 번씩 반영',()=>{
 const x=Z.budget(budget);a.match(x,/예상치/);a.match(x,/5,280,000원/);a.match(x,/3,660,000원/);
 const y=Z.budget({...budget,mode:'actual',received:'2300000',paid:'2',refund:'100000'});
 a.match(y,/실제 수납/);a.match(y,/580,000원/);a.doesNotMatch(y,/5,280,000원/);
 a.match(Z.budget({...budget,paid:'0'}),/-1,620,000원/);
 for(const p of [{paid:'5'},{unit:'132'},{mode:'actual'},{mode:'actual',paid:'0',received:'300'},{mode:'actual',received:'123',refund:'124'},{received:'0'},{ad:'-1'},{tools:'1e5'},{other:''}])
   a.throws(()=>Z.budget({...budget,...p}));
});
test('전후 건수 분모를 구별하고 도입비, 악화와 실제 0 반영',()=>{
 let s=Z.impact(impact);a.match(s,/40분 감소/);a.match(s,/5,000원 감소/);a.match(s,/20%포인트 감소/);
 s=Z.impact({...impact,minutes1:'20.5',uses:'2',err1:'4'});a.match(s,/5분 증가/);a.match(s,/40%포인트 증가/);
 a.match(Z.impact({...impact,uses:'0'}),/3,000원 증가/);
 for(const p of [{err1:'6'},{uses:'6'},{n0:'0'},{days:''},{topic:'10'},{n1:'2.3'},{cost0:'1.5'}])a.throws(()=>Z.impact({...impact,...p}));
});
test('다른 종류나 원문을 섞은 자료, 변조한 숫자 거부',()=>{
 for(const [kind,data] of [['impact',impact],['budget',budget]]){
  const saved=Z.save(kind,data);a.deepEqual(Z.restore(kind,saved),data);
  a.throws(()=>Z.save(kind,{...data,원문:'x'}));a.throws(()=>Z.restore(kind,JSON.stringify({...JSON.parse(saved),x:1})));
  a.throws(()=>Z.restore(kind==='budget'?'impact':'budget',saved));
 }
});

test('강사 두 명 중 한 명의 연습과 시연만 출력하고 출석과 자료 연결을 대조',()=>{
 const teacher={...A.empty(),id:'W001',f9:'가능',f10:'가능',state:'확정',accepted:true,verified:true};
 const rows=[teacher,{...teacher,id:'W002'}];
 const w={id:teacher.id,week:1,attendance:'출석',task:'미제출',topic:1,result:'도움 필요',explain:30,incident:null};
 const b=G.blank();b.weeks=[w,{...w,id:'W002',explain:49},{...w,week:12,explain:90,incident:98,result:'혼자 지도',task:'제출'}];
 const s=Z.portfolio(rows,b,'W001',[12],1);
 for(const re of [/설명 연습/,/다시 제출/,/관찰/,/90점/,/다른 업종/,/12주차 지원사업/])a.match(s,re);
 a.doesNotMatch(s,/W002|49점/);
 a.throws(()=>Z.portfolio(rows,b,'W001',[8],1));
 a.throws(()=>Z.portfolio(rows,b,'W001',[1],3));
 a.throws(()=>Z.portfolio(rows.slice(0,1),b,'W001',[],0));
 a.throws(()=>Z.portfolio(rows,b,'W003',[],0));
});

test('배부 도구는 경로 대소문자와 상관없이 홈페이지 아래를 거부한다',()=>{
 const build=require('./build-studio.cjs'),path=require('node:path');
 a.throws(()=>build(path.resolve(__dirname,'../synk-home-v2/Public/ai/owners')),/비공개/);
 a.throws(()=>build(path.resolve(__dirname,'../synk-home-v2/public')),/비공개/);
});

test('공백으로 합친 요청 키를 거부하고 실제 미사용이면 음수 0을 출력하지 않는다',()=>{
 const {mode,other,...rest}=budget;
 a.throws(()=>Z.budget({...rest,'mode other':'0'}));
 a.doesNotMatch(Z.impact({...impact,cost0:'1',uses:'0',startCost:'0'}),/-0원/);
});

test('출력 파일이 끊어진 연결이면 연결 대상 파일을 생성하지 않는다',t=>{
 const build=require('./build-studio.cjs'),path=require('node:path'),fs=require('node:fs');
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'academy-build-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const name=path.join(dir,'교육성과와_수익관리.html'),missing=path.join(dir,'missing.html');
 try{fs.symlinkSync(missing,name,'file');}catch(e){
  if(e.code!=='EPERM')throw e;
  const original=fs.lstatSync;
  t.mock.method(fs,'lstatSync',function(f,opts){
   return f===name?{isFile:()=>false,isSymbolicLink:()=>true,nlink:1}:original(f,opts);
  });
 }
 a.throws(()=>build(dir),/연결된 파일/);
 a.ok(!fs.existsSync(missing)&&!fs.existsSync(name));
});
