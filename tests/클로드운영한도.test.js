'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const crypto = require('node:crypto');
function 대조시작(dir,file) {
  const b=fs.readFileSync(file);
  fs.writeFileSync(path.join(dir,'ledger.checkpoints'),b.length+' '+crypto.createHash('sha256').update(b).digest('hex')+'\r\n');
}
const api = require('../tools/lib/클로드키.js');
const 본문 = {model: 'claude-opus-5-5', max_tokens: 32, messages: [{role: 'user', content: 'hello'}]};

function 준비(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-auto-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const write = (f,x) => fs.writeFileSync(path.join(dir,f), JSON.stringify(x));
  const 확인시각 = '2026-12-18T05:00:00Z';
  const manifest = { 단위: 'sns-comment', 자동충전꺼짐: true, 구매잔액0: true, 확인시각,
    종료시각: '2026-12-22T00:00:00Z', 키: [], 한도키: [
      { 이름:'promo-a', 키파일:'promo-a.txt', 한도시작:확인시각, 한도USD:1 },
    ] };
  const save = (patch={}) => write('automation-promo.json', {...manifest,...patch});
  save();
  const 등록 = 키 => write('list.json', {허용용도:['sns-comment-reply'],키});
  등록([]);
  for(const name of ['promo-a','other']) fs.writeFileSync(path.join(dir,name+'.txt'), 'sk-'+'ant-'+name);
  const calls = [];
  fs.writeFileSync(path.join(dir,'events'), '{"시각":"2026-12-17T01:00:00Z","키이름":"이전","추정USD":0}\n');
  const options = {목록경로:path.join(dir,'list.json'), 기록경로:path.join(dir,'events'), 상태경로:path.join(dir,'state'),
    지금:new Date('2026-12-18T06:00:00Z'), 시험운영폴더:dir, 용도:'sns-comment-reply', 운영전용:true, 한도키제외:true,
    fetch:async(_url,init)=>{calls.push(init.headers['x-api-key'].slice(7));return Response.json({usage:{input_tokens:5,output_tokens:3}})}};
  return {등록,save,manifest,options,calls,send:patch=>api.보내기(본문,{...options,...patch})};
}
test('PC 댓글은 고정된 목록과 장부만 허용한다',()=>{
  const d=path.join(os.homedir(),'SYNK_보안');
  const 위치={목록경로:path.join(d,'클로드_키목록.json'),기록경로:path.join(d,'클로드_사용기록.jsonl'),상태경로:path.join(d,'클로드_키상태.json')};
  const 찾기=(단위='sns-comment',자리={},옵션={})=>api.댓글전용경로(단위,{...위치,...자리},{한도키제외:true,...옵션});
  assert.equal(찾기(),path.join(d,'sns-comment-promo'));
  for(const k of Object.keys(위치))assert.equal(찾기(undefined,{[k]:'other'}),null);
  assert.equal(찾기('mail-sweep'),null);
  for(const o of [{fetch:()=>{}},{지금:new Date()},{검수전용키:[]},{한도키제외:false}])assert.equal(찾기(undefined,{},o),null);
});
test('PC 댓글 전용 한도는 번역·생성·역번역이 합산하고, 만료·잘린 장부·초과 설정은 무료 예비로 넘어간다',async t=>{
  const {등록,manifest,save,options,calls,send}=준비(t);
  등록([{이름:'other',키파일:'other.txt'}]);
  const 허용용도=['sns-comment-reply','sns-comment-translate','sns-reply-backtranslate'];
  const 한도키=[{...manifest.한도키[0],이름:'promo-pc',키파일:'promo-pc.txt',한도USD:25}];
  const 정책={허용용도,한도키};
  const 처음=fs.readFileSync(options.기록경로);
  대조시작(options.시험운영폴더,options.기록경로);
  fs.writeFileSync(path.join(options.시험운영폴더,'promo-pc.txt'),'sk-'+'ant-promo-pc');
  save(정책);
  const 호출=(o={})=>send({시험PC댓글:true,...o});
  const mkdir=fs.mkdirSync, 대기=['EACCES','EPERM','EBUSY'];
  t.mock.method(fs,'mkdirSync',(f,...a)=>{
    if (f===path.join(options.시험운영폴더,'ledger.checkpoints.lock') && 대기.length)
      throw Object.assign(Error('pending'),{code:대기.shift()});
    return mkdir(f,...a);
  });
  for(const 용도 of 허용용도) assert.equal((await 호출({용도})).키이름,'promo-pc');
  assert.equal(대기.length,0);
  assert.equal((await 호출({지금:new Date(manifest.종료시각)})).키이름,'other');
  for(const patch of [{자동충전꺼짐:false},{구매잔액0:false},{허용용도:[]},
    {한도키:[...한도키,...한도키]},{한도키:[{...한도키[0],한도USD:25.01}]}]){
    save({...정책,...patch});assert.equal((await 호출()).키이름,'other');
  }
  save(정책);
  const rows=fs.readFileSync(options.기록경로,'utf8').trim().split('\n').map(s=>JSON.parse(s));
  const 성공=rows.filter(r=>r.키이름==='promo-pc'&&r.http===200);
  assert.deepEqual(성공.map(r=>r.용도),허용용도);
  assert.ok(성공.every(r=>r.추정USD>0));
  const 합=성공.reduce((n,r)=>n+r.추정USD,0);
  const 어림=rows.find(r=>r.단계==='예약').어림USD;
  assert.ok(합>0&&어림>0);
  const 직전=fs.readFileSync(options.기록경로);
  fs.appendFileSync(options.기록경로,JSON.stringify({시각:options.지금.toISOString(),키이름:'promo-pc',추정USD:25-어림-합*0.8})+'\n');
  assert.equal((await 호출()).키이름,'other');
  fs.writeFileSync(options.기록경로,직전);
  assert.equal((await 호출()).키이름,'other');
  fs.writeFileSync(options.기록경로,처음);
  assert.equal((await 호출()).키이름,'other');
  assert.equal(calls.filter(x=>x==='promo-pc').length,3);
});
for (const 상황 of ['정산 직후 잘림','예약 대조 도중 교체','정산 저장 실패','정산 원장 실패','차단 기록 실패','예약 잠금 해제 실패','정산 잠금 해제 실패','예약 앞 변경','깨진 줄 추가','잠금과 차단 실패','뒤늦은 정산']) test('PC 댓글 장부 손상 때 추가 사용 차단 '+상황,async t=>{
  const {등록,manifest,save,options,calls,send}=준비(t);
  등록([{이름:'other',키파일:'other.txt'}]);
  const dir=options.시험운영폴더, file=options.기록경로, cp=path.join(dir,'ledger.checkpoints');
  const 이전={시각:options.지금.toISOString(),키이름:'promo-pc',예약:'previous',어림USD:0.01};
  if (상황==='뒤늦은 정산') fs.appendFileSync(file,JSON.stringify({...이전,단계:'예약'})+'\n');
  대조시작(dir,file);
  fs.writeFileSync(path.join(dir,'promo-pc.txt'),'sk-'+'ant-promo-pc');
  save({허용용도:[options.용도],한도키:[{...manifest.한도키[0],이름:'promo-pc',키파일:'promo-pc.txt'}]});
  const 호출=()=>send({시험PC댓글:true});
  const append=fs.appendFileSync;
  let count=0,unlock=0,reads=0;
  const rmdir=fs.rmdirSync,write=fs.writeFileSync,read=fs.readFileSync;
  const mkdir=fs.mkdirSync;
  t.mock.method(fs,'mkdirSync',(f,...a)=>{
    if(f===cp+'.lock' && 상황==='잠금과 차단 실패' && unlock===2)throw Object.assign(Error('disk'),{code:'ENOSPC'});
    return mkdir(f,...a);
  });
  t.mock.method(fs,'rmdirSync',(f,...a)=>{
    if(f===cp+'.lock' && ++unlock===(상황==='예약 잠금 해제 실패'?2:상황==='정산 잠금 해제 실패'?3:0))throw Error('busy');
    return rmdir(f,...a);
  });
  t.mock.method(fs,'writeFileSync',(f,...a)=>{
    if(f===cp+'.blocked' && ['잠금과 차단 실패','차단 기록 실패'].includes(상황))throw Error('disk');
    return write(f,...a);
  });
  t.mock.method(fs,'readFileSync',(f,...a)=>{
    if(f===cp && ++reads===2) {
      if(상황==='예약 앞 변경'){
        const [first,res]=read(file,'utf8').split('\n');
        write(file,[first,JSON.stringify({시각:options.지금.toISOString(),키이름:'promo-pc',추정USD:1}),res,''].join('\n'));
      }
      if(상황==='깨진 줄 추가')append(file,'{\n');
      if(상황==='뒤늦은 정산')append(file,JSON.stringify({...이전,추정USD:1})+'\n');
    }
    return read(f,...a);
  });
  t.mock.method(fs,'appendFileSync',(f,...args)=>{
    if(f===file && args[0].includes('"http":200') && args[0].includes('promo-pc') && ['정산 원장 실패','차단 기록 실패'].includes(상황))throw Error('disk');
    if (f===cp) {
      count++;
      if (count===1 && 상황==='예약 대조 도중 교체')
        fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('promo-pc','promo-xx'));
      if (count===2 && 상황==='정산 저장 실패') throw new Error('disk');
    }
    return append(f,...args);
  });
  if (['예약 대조 도중 교체','예약 잠금 해제 실패','예약 앞 변경','깨진 줄 추가','뒤늦은 정산'].includes(상황)) {
    assert.equal((await 호출()).키이름,'other');
    assert.deepEqual(calls,['other']);
  } else {
    const result=await 호출();
    assert.equal(result.키이름,'promo-pc');
    assert.deepEqual(result.응답,{usage:{input_tokens:5,output_tokens:3}});
    assert.deepEqual(calls,['promo-pc']);
    if (상황==='잠금과 차단 실패') {
      assert.ok(fs.existsSync(cp+'.hold'));
      assert.equal(read(file,'utf8').split('\n').filter(s=>s.includes('"http":200')).length,1);
      unlock++;
    }
    if (상황==='정산 저장 실패'||상황==='정산 원장 실패') assert.ok(fs.existsSync(cp+'.blocked'));
    if (상황==='정산 직후 잘림') {
      const rows=fs.readFileSync(file,'utf8').trimEnd().split('\n');
      fs.writeFileSync(file,rows.slice(0,-1).join('\n')+'\n');
    }
    assert.equal((await 호출()).키이름,'other');
  }
});
for (const 모드 of ['차단 동시 발생','마지막 잔액 경합','후행 승인과 추가 사용']) test('PC 댓글 예약 순서와 정산 차단 '+모드,async t=>{
  const {등록,manifest,save,options,calls,send}=준비(t);
  등록([{이름:'other',키파일:'other.txt'}]);
  const dir=options.시험운영폴더, file=options.기록경로, cp=path.join(dir,'ledger.checkpoints');
  대조시작(dir,file);
  const 처음=fs.readFileSync(cp);
  fs.writeFileSync(path.join(dir,'promo-pc.txt'),'sk-'+'ant-promo-pc');
  save({허용용도:[options.용도],한도키:[{...manifest.한도키[0],이름:'promo-pc',키파일:'promo-pc.txt'}]});
  const append=fs.appendFileSync;
  let 재현=false;
  t.mock.method(fs,'appendFileSync',(f,row,...args)=>{
    if (!재현 && 모드==='차단 동시 발생' && f===cp) {
      재현=true;
      fs.renameSync(cp,cp+'.hold');
    }
    if (!재현 && 모드!=='차단 동시 발생' && f===file && row.includes('"단계":"예약"')) {
      재현=true;
      assert.ok(fs.existsSync(cp+'.lock'));
      const 앞=JSON.parse(row);
      const 사용={시각:앞.시각,키이름:앞.키이름,추정USD:1-1.5*앞.어림USD};
      if (모드==='후행 승인과 추가 사용') {
        const 이전={...사용,추정USD:1-2*앞.어림USD};
        const 추가={...사용,추정USD:앞.어림USD/2};
        append(f,JSON.stringify(이전)+'\n'+row+JSON.stringify({...앞,예약:'later'})+'\n'+JSON.stringify(추가)+'\n');
      } else append(f,JSON.stringify(사용)+'\n'+row);
      return;
    }
    return append(f,row,...args);
  });
  const 호출=()=>send({시험PC댓글:true});
  const first=호출();
  const second=모드==='마지막 잔액 경합' ? 호출() : null;
  const r=await first;
  assert.ok(재현);
  if (모드==='차단 동시 발생') {
    assert.equal(r.키이름,'other');
    assert.equal(fs.existsSync(cp),false);
    fs.writeFileSync(cp,처음);
    assert.equal((await 호출()).키이름,'other');
    assert.deepEqual(calls,['other','other']);
  } else if (second) {
    assert.equal(r.키이름,'promo-pc');
    assert.equal((await second).키이름,'other');
    assert.deepEqual(calls,['promo-pc','other']);
  } else {
    assert.equal(r.키이름,'other');
    assert.deepEqual(calls,['other']);
  }
});
test('격리한 Windows 기본 경로에서 실제 분기로 보내며 대조 장부가 없으면 멈춘다',async t=>{
  const {options,manifest}=준비(t), home=options.시험운영폴더;
  const d=path.join(home,'SYNK_보안'), sub=path.join(d,'sns-comment-promo');
  fs.mkdirSync(sub,{recursive:true});
  const file=path.join(d,'클로드_사용기록.jsonl');
  fs.copyFileSync(options.기록경로,file);
  fs.writeFileSync(path.join(d,'클로드_키목록.json'),JSON.stringify({키:[],허용용도:[options.용도]}));
  fs.writeFileSync(path.join(sub,'promo-pc.txt'),'sk-'+'ant-test');
  const ts=new Date().toISOString();
  fs.writeFileSync(path.join(sub,'automation-promo.json'),JSON.stringify({...manifest,확인시각:ts,
    종료시각:new Date(Date.now()+60000).toISOString(),허용용도:[options.용도],
    한도키:[{이름:'promo-pc',키파일:'promo-pc.txt',한도USD:1,한도시작:ts}]}));
  const vm=require('node:vm'), box={module:{exports:{}},process:{env:{},platform:'win32',pid:1},
    require:k=>k==='os'?{homedir:()=>home}:require(k),Buffer,AbortSignal,fetch:options.fetch,console};
  vm.runInNewContext(fs.readFileSync(require.resolve('../tools/lib/클로드키.js'),'utf8'),box);
  const call=()=>box.module.exports.보내기(본문,{운영전용:true,한도키제외:true,용도:options.용도});
  await assert.rejects(call(),{code:'클로드키_모두소진'});
  대조시작(sub,file);
  assert.equal((await call()).키이름,'promo-pc');
});
test('운영 목록은 검수, 워커, 일반 키 전달과 일괄 생성을 거절한다',async t=>{
  const {등록,options,calls,send}=준비(t);
  등록([{이름:'other',키파일:'other.txt',워커제외:true}]);
  for(const 용도 of ['topik-review:test','opus-worker','검수','중계',undefined]) {
    await assert.rejects(send({용도}),{code:'클로드키_모두소진'});
    assert.ok(!(await api.키고르기({...options,용도})).이름);
  }
  await assert.rejects(send({검수전용키:['other']}),{code:'클로드키_모두소진'});
  await assert.rejects(api.배치보내기([{custom_id:'check',params:본문}],{...options,용도:'검수'}));
  assert.deepEqual(calls,[]);
});
test('허용한 직접 요청만 기록하고 상한에 도달하면 일반 무료 키로 넘긴다',async t=>{
  const {등록,send,calls,options}=준비(t);
  등록([{이름:'other',키파일:'other.txt',워커제외:true}]);
  assert.equal((await send()).키이름,'promo-a');
  const rows=fs.readFileSync(options.기록경로,'utf8').trim().split('\n').map(s=>JSON.parse(s)).slice(1);
  assert.equal(rows[0].단계,'예약');
  assert.equal(rows[0].예약,rows[1].예약);
  fs.appendFileSync(options.기록경로, JSON.stringify({시각:options.지금.toISOString(),키이름:'promo-a',추정USD:1})+'\n');
  assert.equal((await send()).키이름,'other');
  assert.deepEqual(calls,['promo-a','other']);
});
test('기한, 업무, 자동충전과 구매 잔액 확인이 어긋나면 프로모션 호출 0건',async t=>{
  const {send,save,calls,manifest}=준비(t);
  for(const patch of [{지금:new Date('2026-12-22T00:00:00Z')},{용도:'mail-sweep'},{운영전용:false}])
    await assert.rejects(send(patch),{code:'클로드키_모두소진'});
  for(const patch of [{자동충전꺼짐:false},{구매잔액0:false},{종료시각:'2027-12-01'},{한도키:[{...manifest.한도키[0],키파일:'other.txt'}]}]){
    save(patch);await assert.rejects(send(),{code:'클로드키_모두소진'});
  }
  assert.deepEqual(calls,[]);
  save({단위:'mail-sweep'});
  assert.equal((await send({용도:'mail-draft'})).키이름,'promo-a');
});
test('허용한 댓글 작업도 키 전달과 배치에는 프로모션을 받을 수 없다',async t=>{
  const {calls,options}=준비(t);
  assert.equal((await api.키고르기(options)).이름,null);
  await assert.rejects(api.배치보내기([{custom_id:'check',params:본문}],options));
  assert.deepEqual(calls,[]);
});
test('운영 장부와 서비스가 정확히 일치할 때만 읽는다',()=>{
  for(const [단위,끝] of [['mail-sweep','/mail'],['sns-comment','']]){
    const root='/srv/synk-auto/state'+끝;
    const 경로={기록경로:root+'/claude-key-ledger.jsonl',상태경로:root+'/claude-key-state.json'};
    assert.equal(api.운영자격경로(단위,경로),'/run/credentials/synk-auto-'+단위+'.service');
    for(const patch of [{지금:new Date()},{상태경로:'/tmp/state'},{기록경로:'/tmp/ledger'}])
      assert.equal(api.운영자격경로(단위,{...경로,...patch}),null);
    assert.equal(api.운영자격경로('origin-build',경로),null);
  }
});
test('처리 전 403과 429만 넘기고 청구가 불명확한 5xx에는 중복 요청하지 않는다',async t=>{
  for(const status of [403,429,503]){
    const {send,등록,options,calls}=준비(t);
    등록([{이름:'other',키파일:'other.txt'}]);
    const fetch=(url,init)=>init.headers['x-api-key'].endsWith('promo-a')?Response.json({error:{}},{status}):options.fetch(url,init);
    if(status===503) {await assert.rejects(send({fetch}),{http:503});assert.deepEqual(calls,[]);}
    else assert.equal((await send({fetch})).키이름,'other');
  }
});
test('장부가 없거나 훼손되면 한도를 초기화하지 않는다',async t=>{
  const {options,send,calls}=준비(t);
  for(const s of ['', '{', 'bad\n', '{"추정USD":-1}\n']){
    fs.writeFileSync(options.기록경로,s);
    await assert.rejects(send(),{code:'클로드키_모두소진'});
  }
  fs.unlinkSync(options.기록경로);
  await assert.rejects(send(),{code:'클로드키_모두소진'});
  assert.deepEqual(calls,[]);
});
