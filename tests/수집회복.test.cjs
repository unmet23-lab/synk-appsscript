'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { pathToFileURL } = require('node:url');
const 가리기주소 = pathToFileURL(path.join(__dirname, '..', 'tools', '수집서버', 'lib', '가리기.mjs')).href;
const {missing,collect} = require('../tools/수집서버/대화복구.cjs');
const {candidates} = require('../tools/수요스캔/기획검토.cjs');

test('둘째 예약 대화가 열리지 않아도 첫째 자료를 보존한다',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-chat-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  let n=0,done=false;
  const page={goto:async url=>{if(++n===2)throw Error('timeout'); page.href=url},url:async()=>page.href,
    waitForSelector:async()=>{},click:async()=>{},waitForFunction:async()=>{},
    evaluate:async()=>[['SYNK-COLLECT-BEGIN first\n{"cards":[],"report":"ok"}\nSYNK-COLLECT-END first','']]};
  const file=path.join(dir,'data.json');
  await collect(async()=>({page:()=>page,finish:async()=>{done=true}}),['first','second'].map(key=>({slot:0,label:key,key})),file,undefined,가리기주소);
  assert.equal(done,true);
  assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),{data:[['first.json',{cards:[],report:'ok'}]],failed:1,unreadable:0,unseen:0});
});

test('대화 복구는 서울 시각 45분 지난 누락만 읽고, 정상 수신과 범위 밖은 생략한다',()=>{
  const root={path뿌리:'info',수요뿌리:'content'};
  const at=Date.parse('2026-12-16T02:45:00+09:00');
  assert.equal(missing(root,at-1,()=>false).length,2);
  assert.equal(missing(root,at,()=>false).length,4);
  assert.equal(missing(root,at,()=>true).length,0);
  assert.equal(missing(root,at,file=>file.includes('0200')).length,2);
  assert.equal(missing(root,at+6*3600000,()=>false).length,1);
});
test('쉬게 한 조사의 회차는 받으러 가지 않는다',()=>{
  const root={path뿌리:'info',수요뿌리:'content'},쉼=Date.parse(require('../tools/수집서버/목록.json').jobs.find(j=>j.id==='content-gemini-1700').pausedFrom);
  const 시간=3600000,하루=24*시간;
  assert.ok(missing(root,쉼+시간/2,()=>false,{}).some(x=>x.key.startsWith('content-gemini-1700@')),'쉬기 전 회차의 답은 마저 받는다');
  for(const 뒤 of [3,4,5])assert.deepEqual(missing(root,쉼+뒤*하루+3*시간,()=>false,{}),[]);
});
test('같은 기획 원본은 한 번만 세고 다른 날짜와 확인할 수 없는 주소는 빼 둔다',()=>{
  const date='2026-12-15', x={잡은날:date,곳:'유튜브',조회:22000,배수:3};
  const row={튄편:{aaaaabbbbbb:x,'bad id':x,zzzzzxxxxxx:{...x,잡은날:'2026-12-13'}}};
  const data={날짜:date,결과:{'lab-en':row,'lab-mn':row}};
  const a=candidates(data,date);
  assert.equal(a.length,1); assert.deepEqual(a[0].channels,['lab-en','lab-mn']);
  assert.equal(candidates(data,'2026-12-16').length,0);
});
test('아침에 같은 커밋 두 번 실패와 미완성 파일 수가 나오고 같은 사본을 중복 집계하지 않는다',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sched-health-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'state.json');
  const task={remainingWorktrees:[{dir,changes:4,commits:2}],preservedWorktrees:[dir],lastPendingPush:{dir,fails:2}};
  fs.writeFileSync(file,JSON.stringify({tasks:{lab:task}}));
  const msgs=require('../tools/아침점검.js').클로드예약건강점검({상태파일:file,목록:{tasks:[]}}).join(' ');
  assert.match(msgs,/2회 연속/);assert.match(msgs,/미완성 파일 4개/);assert.doesNotMatch(msgs,/미정리 워크트리/);
});
