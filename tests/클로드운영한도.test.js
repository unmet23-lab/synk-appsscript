'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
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
