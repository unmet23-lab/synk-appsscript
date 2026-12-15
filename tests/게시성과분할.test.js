'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const book = require('../tools/서버자동화/lib/게시장부.cjs');
const perf = require('../tools/게시성과.js');
const pull = require('../tools/서버자동화/받기.cjs');
const { 글병합 } = require('../tools/서버자동화/lib/장부병합.cjs');
function fixture(t) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-split-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const file = path.join(repo, perf.LEDGER);
  const c = { 작업본:repo, 자리:{ 게시장부:file, 게시잠금:path.join(repo,'lock'), 게시대기:path.join(repo,'pending.json') } };
  return { repo, file, c };
}
const line = i => JSON.stringify({kind:'판정', post:'p', account:'lab', point:'24h', at:new Date(1700000000000+i*1000).toISOString(), i, data:'한글'.repeat(12)});
const make = n => Array.from({length:n},(_,i)=>line(i*2)).join('\n')+'\n';
const write = (file,s,limit=1500) => book.write(file, s, book.raw(file), {limit});
test('옛 장부, CRLF, 뒤늦은 수신, 재전송과 반복 분할에서 행과 판정을 유지한다',async t=>{
  const {repo,file,c}=fixture(t);
  write(file,make(3));
  assert.equal(book.raw(file),make(3));
  write(file,make(28).replace(/\n/g,'\r\n'));
  const before=book.paths(repo);
  assert.ok(before.length>2);
  for(const p of before) assert.ok(fs.statSync(path.join(repo,p)).size<=1500);
  const part=path.join(repo,before[1]);
  fs.writeFileSync(part,book.raw(part).replace(/\n/g,'\r\n'));
  const delta=Buffer.from(line(1)+'\n'+line(0)+'\n');
  const expected=글병합(make(28),delta.toString()).글;
  assert.equal(pull.장부쓰기(c,delta).더함,1);
  assert.deepEqual(book.paths(repo),before);
  assert.equal(pull.장부쓰기(c,delta).더함,0);
  assert.equal(book.text(file),expected.replace(/\n/g,'\r\n'));
  assert.deepEqual(perf.readLedger(file),book.rows(expected).map(JSON.parse));
  assert.equal(pull.대기읽기(c.자리.게시대기).pushPending,true);
  const {장부합치기}=await import('../tools/서버자동화/lib/작업.mjs');
  const extra=path.join(repo,'extra');
  fs.writeFileSync(extra,delta);
  assert.equal(장부합치기(file,extra,{synced:true}).pruned,2);
  const more=expected+line(100)+'\n'+line(101)+'\n';
  write(file,more);
  const stable=book.raw(file);
  write(file,more);
  assert.equal(book.raw(file),stable);
  assert.equal(book.text(file),more);
  assert.equal(perf.readLedger(file).at(-1).i,101);
});
test('참조만으로 본체가 넘치면 순서를 보존한 채 다시 묶는다',t=>{
  const {file}=fixture(t);
  write(file,make(32),2000);
  const mixed=Array.from({length:64},(_,i)=>line(i)).join('\n')+'\n';
  write(file,mixed,2000);
  assert.equal(book.text(file),mixed);
  assert.ok(fs.statSync(file).size<2000);
});
test('참조 위조, 중복, 누락, 동시 수정, 한 행 초과, 조각 훼손과 유실은 원본을 교체하지 않는다',t=>{
  const {repo,file,c}=fixture(t);
  write(file,make(18));
  const raw=book.raw(file), first=JSON.parse(book.rows(raw)[0]);
  assert.throws(()=>pull.장부쓰기(c,Buffer.from(JSON.stringify(first))),/외부/);
  assert.throws(()=>book.text(file,JSON.stringify({...first,sha256:'../bad'})+'\n'+raw),/이름/);
  assert.throws(()=>book.text(file,JSON.stringify(first)+'\n'+raw),/순서/);
  assert.throws(()=>book.text(file,JSON.stringify({...first,to:1})+'\n'),/누락/);
  assert.throws(()=>book.write(file,make(30),''),/동시/);
  assert.throws(()=>write(file,make(17)),/누락/);
  assert.throws(()=>write(file,make(18)+JSON.stringify('큰'.repeat(600))),/한 행/);
  const p=path.join(repo,book.paths(repo)[1]);
  fs.appendFileSync(p,'{}\n');
  assert.throws(()=>perf.readLedger(file),/해시/);
  fs.unlinkSync(p);
  assert.throws(()=>pull.장부쓰기(c,Buffer.from(line(1))),/ENOENT/);
  assert.equal(book.raw(file),raw);
});
test('교체 실패 뒤 같은 조각을 재사용하고 대기 중에는 모든 경로를 함께 올린다',async t=>{
  const {repo,file,c}=fixture(t);
  write(file,make(5));
  const real=fs.renameSync;
  try {
    fs.renameSync=(a,b)=>{if(b===file) throw Error('stop'); real(a,b);};
    assert.throws(()=>write(file,make(24)),/stop/);
    assert.equal(book.text(file),make(5));
  } finally { fs.renameSync=real; }
  write(file,make(24));
  pull.장부쓰기(c,Buffer.from(line(99)));
  const calls=[];
  c.올리기=async (_,files)=>{ assert.equal(pull.게시잠금(c.자리.게시잠금),null); calls.push(files); return {결과:'실패'}; };
  for(let i=0;i<2;i++) assert.equal(await pull.남은일(c,{},[],0),false);
  assert.deepEqual(calls,[book.paths(repo),book.paths(repo)]);
  assert.equal(pull.대기읽기(c.자리.게시대기).pushPending,true);
});
test('제작, 계정 건강, 편 요약과 코랩은 같은 과거 기록을 본다',t=>{
  const {repo,file}=fixture(t);
  const 폴더=path.join(repo,'docs','마케팅'), 사례파일=path.join(repo,'사례.md'), 흠파일=path.join(repo,'흠.json');
  fs.mkdirSync(폴더,{recursive:true});
  fs.writeFileSync(path.join(폴더,'sns-계정.json'),JSON.stringify({accounts:{lab:{brand:'LAB',platform:'youtube',handle:'@synktest'}}}));
  fs.writeFileSync(사례파일,'## 사례\n\n### S01 실사 연기\n');
  fs.writeFileSync(흠파일,JSON.stringify({묶음:{G04:'움직임'},줄:[{번호:26,묶음:'G04'}]}));
  const read=()=>[
    require('../tools/계정건강.js').계정들(repo),
    require('../tools/원본후보.js').장부읽기(file),
    require('../tools/오리지널5종게시.js').성과읽기(repo),
    require('../tools/lib/편요약.js').build({repo,now:1700001000000}),
    require('../tools/실사학습환류.js').모으기({폴더,성과파일:file,사례파일,흠파일})
  ];
  write(file,make(18),10000);
  const plain=read();
  write(file,make(18));
  assert.deepEqual(read(),plain);
  assert.equal(plain[2].length,18);
  const python=require('node:child_process').spawnSync(process.platform==='win32'?'python':'python3',
    ['-X','utf8','-B','-c',[
      'from tools.colab import job_specs as j',
      'import sys, pathlib, json',
      'r=j._read_jsonl(pathlib.Path(sys.argv[1]), dict(skipped_lines=0,missing_sources=[]))',
      'print(json.dumps(r))'
    ].join('\n'),file],{cwd:path.resolve(__dirname,'..'),encoding:'utf8',windowsHide:true});
  if(python.error?.code==='ENOENT') t.diagnostic('코랩은 Python 설치 환경에서 확인');
  else { assert.equal(python.status,0,python.stderr); assert.deepEqual(JSON.parse(python.stdout),plain[2]); }
});
test('서버 임시 사본의 교체가 끊겨도 반쪽 행이 생기지 않고 재시도하면 한 번만 들어간다',t=>{
  const {file}=fixture(t);
  write(file,make(15));
  const raw=book.raw(file);
  const real=fs.renameSync;
  const keys=['SYNK_POST_PERF_NO_PUSH','SYNK_POST_PERF_SCRATCH'], prev=keys.map(k=>process.env[k]);
  try {
    for(const k of keys) process.env[k]='1';
    const value={kind:'화면',post:'next'};
    fs.renameSync=()=>{throw Error('stop');};
    assert.throws(()=>perf.appendLines(file,[value]),/stop/);
    assert.equal(book.raw(file),raw);
    fs.renameSync=real;
    perf.appendLines(file,[value]);
    assert.equal(book.raw(file),make(15)+JSON.stringify(value)+'\n');
  } finally {
    fs.renameSync=real;
    keys.forEach((k,i)=>{if(prev[i]===undefined) delete process.env[k];else process.env[k]=prev[i];});
  }
});

test('한 행 초과와 교체 실패는 원래의 대기 표시를 그대로 보존한다',t=>{
  const {file,c}=fixture(t);
  write(file,make(5));
  const pending=c.자리.게시대기, old=book.raw(file);
  assert.throws(()=>pull.장부쓰기(c,Buffer.from(JSON.stringify({x:'x'.repeat(book.LIMIT)}))),/한 행/);
  assert.equal(fs.existsSync(pending),false);
  const saved='{"ledgerPushed":true,"pushPending":false,"lines":2}';
  fs.writeFileSync(pending,saved);
  const real=fs.renameSync;
  try {
    fs.renameSync=(a,b)=>{if(b===file) throw Error('stop');real(a,b);};
    assert.throws(()=>pull.장부쓰기(c,Buffer.from(line(99))),/stop/);
    assert.equal(book.raw(file),old);
    assert.equal(book.raw(pending),saved);
  } finally { fs.renameSync=real; }
});

test('대기 기록 직후 동시 수정이 끼면 다른 쪽 장부와 기존 대기를 모두 유지한다',t=>{
  const {file,c}=fixture(t);
  write(file,make(5));
  const saved='{"lines":7,"ledgerPushed":true}';
  fs.writeFileSync(c.자리.게시대기,saved);
  const real=fs.renameSync;
  try {
    fs.renameSync=(a,b)=>{
      real(a,b);
      if(b===c.자리.게시대기 && book.raw(b)!==saved) fs.writeFileSync(file,make(6));
    };
    assert.throws(()=>pull.장부쓰기(c,Buffer.from(line(19))),{code:'PERF_CONFLICT'});
    assert.equal(book.text(file),make(6));
    assert.equal(book.raw(c.자리.게시대기),saved);
  } finally { fs.renameSync=real; }
});

test('처음 읽은 뒤 같은 크기의 파일로 교체돼도 예약 판정이 새 판을 덮지 않는다',t=>{
  const {file}=fixture(t);
  write(file,make(3));
  const seen=book.snapshot(file), changed=make(3).replace('lab','new');
  fs.writeFileSync(file+'.new',changed);
  fs.renameSync(file+'.new',file);
  assert.throws(()=>perf.appendLines(file,[{kind:'화면'}],undefined,seen),{code:'PERF_CONFLICT'});
  assert.equal(book.raw(file),changed);
});
