'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
// 2단계 무료 API 크레딧 메커니즘은 비아스트라 모델(gpt-6-luna)로 시험한다 — 기본 GPT검수(아스트라)는 Pro 구독 전용이라 2단계를 타지 않는다(GA1).
// examine은 검수설정을 받지 않으므로, 나라판본뜻복구가 읽기 전에 gpt시험관부르기를 감싸 시험 판마다 검수설정을 넣는다(null이면 기본 GPT검수).
const 뜻검사GPT = require('../tools/lib/뜻검사GPT.js');
const 원래시험관부르기 = 뜻검사GPT.gpt시험관부르기;
let 시험검수설정 = null;
뜻검사GPT.gpt시험관부르기 = (옵션 = {}) => 원래시험관부르기(시험검수설정 && !옵션.검수설정 ? { ...옵션, 검수설정: 시험검수설정 } : 옵션);
const 루나 = Object.freeze({ 모델: 'gpt-6-luna', 추론: 'high' });
const { publishGrade, earlierExamBusy, recoverItem, copyPreviousExam, judgeQuota, eligible, inWindow, readyVersions, validAnswer, verifyInput } = require('../tools/나라판본뜻복구');
const { sha256 } = require('../tools/lib/판본글');
const { 보내기 } = require('../tools/lib/클로드키');

const slot = Date.parse('2026-11-22T22:10:00+09:00');
const cfg = { enabledAt: '2026-11-22T18:00:00+09:00' };
const run = { 작업: 'synk-daily-lab-versions', 예정: slot, 실행: { 켜짐: true, 바쁨: false },
  판정: { 종류: '멈춤', 확실: true, 한도: true, 까닭: "You've hit your 5-hour limit · resets 3am" } };

test('실제 나라 판본 회차의 구독 한도만 복구한다', () => {
  assert.equal(eligible(run, cfg, slot + 300000), true);
  for (const change of [{ 작업: 'synk-daily-lab' }, { 실행: {켜짐:false} }, { 실행:{켜짐:true,바쁨:true} },
    {판정:{...run.판정, 까닭:'429 rate_limit_error'}}, {판정:{...run.판정, 종류:'끝남'}}]) {
    assert.ok(!eligible({...run,...change},cfg,slot+300000));
  }
  assert.ok(!eligible(run,{enabledAt:new Date(slot+1).toISOString()},slot+300000));
  assert.ok(!inWindow(slot,Date.parse('2026-11-23T06:30:00+09:00')));
  const day = Date.parse('2026-11-23T09:10:00+09:00');
  assert.ok(inWindow(day,day+60)); assert.ok(!inWindow(day,Date.parse('2026-11-23T13:30:00+09:00')));
});
test('영상·현지어·글자의 통과 지문이 같은 대기 판본만 고른다', t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'lab-ready-')); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const ep=path.join(root,'docs','마케팅','LAB_한편'), pub=path.join(ep,'게시');
  fs.mkdirSync(pub,{recursive:true}); const source=path.join(pub,'글.json'), video=path.join(pub,'video.mp4');
  fs.writeFileSync(source,'{}');fs.writeFileSync(video,'data');
  const row={편:'LAB_한편',키:'UZ',상태:'뜻 검수 전'};
  const m={글:'게시/글.json',파일:'게시/video.mp4',검수:{글자:{결과:'통과',지문:sha256(video),글지문:sha256(source)},현지어:{결과:'통과',지문:sha256(source)}}};
  fs.writeFileSync(path.join(pub,'준비.json'),JSON.stringify({돌림:{판본:{UZ:m}}}));
  assert.deepEqual(readyVersions(root,root,[row,{...row,상태:'뜻 검수 고칠 것'}]),[row]);
  fs.writeFileSync(video,'new');assert.deepEqual(readyVersions(root,root,[row]),[]);
});
test('시험지 지문을 확인하고 잘린 답과 빈 요약을 거절한다 — 11-23 전 회차의 뮤즈1차 칸도 읽는다',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'lab-paper-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const ep=path.join(root,'docs','마케팅','LAB_편'), out=path.join(root,'exam');
  for (const p of [ep,out])fs.mkdirSync(p,{recursive:true});
  const src=path.join(ep,'글.json'), q=path.join(out,'질문.md');
  fs.writeFileSync(src,'{}');fs.writeFileSync(q,'question');
  const m={편:'LAB_편',판본:'UZ',만든곳:root,편폴더:ep,글:src,지문:sha256(src),시험관:['sonnet','haiku'],시험지:{질문지문:sha256(q)}};
  fs.writeFileSync(path.join(out,'재료.json'),JSON.stringify(m));assert.equal(verifyInput(root,out).지문,m.지문);
  const {시험지,...옛}=m;
  fs.writeFileSync(path.join(out,'재료.json'),JSON.stringify({...옛,뮤즈1차:{상태:'미완료',질문지문:시험지.질문지문}}));assert.equal(verifyInput(root,out).지문,m.지문);
  fs.writeFileSync(path.join(out,'재료.json'),JSON.stringify(옛));assert.throws(()=>verifyInput(root,out),/현재 시험지/);
  fs.writeFileSync(path.join(out,'재료.json'),JSON.stringify(m));
  fs.appendFileSync(q,'replacement');assert.throws(()=>verifyInput(root,out),/현재 시험지/);
  assert.throws(()=>validAnswer('{}',m));assert.throws(()=>validAnswer('{"요약":',m));
});
test('등록한 검수 크레딧만 쓰고 거절된 계정 다음의 허용된 계정으로 이어간다',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lab-credit-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const rows=['outside','empty','allowed'].map(n=>({이름:n,키파일:n}));for(const r of rows)fs.writeFileSync(path.join(dir,r.키파일),'sk-'+'ant-fixture-'+r.이름);
  const opts={목록경로:path.join(dir,'list.json'),상태경로:path.join(dir,'state.json'),기록경로:path.join(dir,'usage.jsonl'),검수전용키:['empty','allowed'],지금:new Date()};
  fs.writeFileSync(opts.목록경로,JSON.stringify({키:rows}));
  let before = 0, sent = 0;
  const expire = {...opts, 상태경로:path.join(dir,'expired-state.json'),기록경로:path.join(dir,'expired-usage.jsonl'),
    보내기전:()=>{ if (++before === 2) throw Error('예약 시간 종료'); },
    fetch:async()=>{ sent++; return new Response(JSON.stringify({error:{message:'credit balance is too low'}}),{status:400}); }};
  await assert.rejects(보내기({model:'claude-sonnet-5-5',max_tokens:100,messages:[]},expire),/예약 시간 종료/);
  assert.equal(sent,1);
  const seen=[];opts.fetch=async (_url,req)=>{const k=req.headers['x-api-key'].split('-').pop();seen.push(k);return new Response(JSON.stringify(k==='empty'?{error:{message:'credit balance is too low'}}:{model:'claude-sonnet-5-5',content:[],usage:{input_tokens:5,output_tokens:1}}),{status:k==='empty'?400:200})};
  const res=await 보내기({model:'claude-sonnet-5-5',max_tokens:100,messages:[{role:'user',content:'test'}]},opts);
  assert.equal(res.키이름,'allowed');assert.deepEqual(seen,['empty','allowed']);
  seen.length=0;opts.fetch=async(_url,req)=>{seen.push(req.headers['x-api-key'].split('-').pop());return new Response('{"error":{"type":"rate_limit_error"}}',{status:429})};
  await assert.rejects(보내기({model:'claude-sonnet-5-5',max_tokens:100,messages:[]},opts),/429/);assert.deepEqual(seen,['allowed']);
});


test('현재 시험지에 배정된 시험관의 실제 구독 한도 응답만 인정한다', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'lab-agent-quota-'));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const stamp = new Date(slot + 2000).toISOString();
  const m = { 시각: new Date(slot).toISOString(), 시험지:{질문지문:'1'.repeat(64)} };
  const log = path.join(dir,'agent-001.jsonl');
  fs.writeFileSync(path.join(dir,'agent-001.meta.json'),JSON.stringify({model:'sonnet',description:'뜻검사 '+'1'.repeat(16)}));
  const row={type:'assistant',timestamp:stamp,isApiErrorMessage:true,apiError:'usage_limit_reached',message:{role:'assistant',content:'error'}};
  fs.writeFileSync(log,JSON.stringify(row)+'\n');
  assert.ok(judgeQuota(dir,m,'sonnet'));
  assert.ok(!judgeQuota(dir,m,'haiku'));
  assert.ok(!judgeQuota(dir,{...m,시험지:{질문지문:'2'.repeat(64)}},'sonnet'));
  assert.ok(judgeQuota(dir,{시각:m.시각,뮤즈1차:{질문지문:'1'.repeat(64)}},'sonnet'), '11-23 전 회차의 뮤즈1차 칸도 읽는다');
  fs.appendFileSync(log,JSON.stringify({...row,isApiErrorMessage:false})+'\n');
  assert.ok(!judgeQuota(dir,m,'sonnet'));
});

test('새 예약은 다른 사본의 답을 이동하지 않고 끝난 회차의 지적만 보존한다', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'meaning-history-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const old = path.join(root,'shared');
  const fresh = path.join(root,'slot','exam');
  fs.mkdirSync(old);
  const material = {시각:new Date().toISOString()};
  fs.writeFileSync(path.join(old,'재료.json'),JSON.stringify(material));
  fs.writeFileSync(path.join(old,'답_sonnet.md'),'prior answer');
  assert.throws(() => copyPreviousExam(old,fresh,()=>true),/채점 중/);
  assert.ok(!fs.existsSync(fresh));
  copyPreviousExam(old,fresh,()=>false);
  assert.ok(!fs.existsSync(fresh));
  fs.writeFileSync(path.join(old,'채점.json'),JSON.stringify({시각:material.시각,결과:'고칠 것'}));
  copyPreviousExam(old,fresh);
  fs.writeFileSync(path.join(fresh,'답_sonnet.md'),'new answer');
  assert.equal(fs.readFileSync(path.join(old,'답_sonnet.md'),'utf8'),'prior answer');
  assert.equal(JSON.parse(fs.readFileSync(path.join(fresh,'채점.json'))).결과,'고칠 것');
});

test('고정한 시험 폴더가 사라지면 다시 결제하지 않고 이미 확인한 결과를 재사용한다',async t=>{
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'meaning-binding-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const state=path.join(root,'slot'), episode='LAB_한편', key='UZ', hash='d'.repeat(64);
  const folder=path.join(state,'시험',episode,key);
  const item={episode,key,hash,folder};
  const run={예정:slot,시작:slot,세션:'test-session'};
  const id=require('node:crypto').createHash('sha256').update(JSON.stringify([slot,episode,key,hash,path.resolve(folder),null])).digest('hex');
  fs.mkdirSync(path.join(state,'고정'),{recursive:true});
  fs.writeFileSync(path.join(state,'고정',id+'.json'),JSON.stringify({재료시각:new Date(slot).toISOString(),세션:run.세션}));
  const never=()=>assert.fail('새 호출을 해서는 안 된다');
  await assert.rejects(recoverItem(root,state,run,{},item,never),/고정한 시험 재료/);
  const proof={편:episode,판본:key,지문:hash,세션:run.세션,결과:'고칠 것',운영:'공용 파일과 Git 기록 확인'};
  const proofDir=path.join(state,'결과',episode,key);
  fs.mkdirSync(proofDir,{recursive:true});
  fs.writeFileSync(path.join(proofDir,id+'.json'),JSON.stringify(proof));
  assert.deepEqual(await recoverItem(root,state,run,{},item,never),proof);
});

test('같은 작업본의 다른 바쁜 세션이 있어도 실제로 재료를 만든 종료 회차를 구분한다',()=>{
  const home=path.resolve('example');
  const original={작업:'synk-daily-lab-versions',시작:slot,세션:'owner',실행:{사본:home,켜짐:true,바쁨:false},판정:{종류:'멈춤'}};
  const another={...original,세션:'unrelated',시작:slot+120000,실행:{...original.실행,바쁨:true},판정:{종류:'도는 중'}};
  const material={만든곳:home,예약세션:'owner',시각:new Date(slot+60000).toISOString()};
  assert.equal(earlierExamBusy(material,[original,another]),false);
  assert.equal(earlierExamBusy(material,[{...another,세션:'owner',시작:slot}]),true);
  assert.equal(earlierExamBusy(material,[another]),false);
});

test('공용 Git·작업본의 원고와 점수가 모두 같을 때만 반영을 확인한다', t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'meaning-publish-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const ep=path.join(root,'docs','마케팅','LAB_편');
  const publish=path.join(ep,'게시');
  fs.mkdirSync(publish,{recursive:true});
  const text=path.join(ep,'글.json'), prep=path.join(publish,'준비.json');
  const relative=path.relative(root,prep).split(path.sep).join('/');
  fs.writeFileSync(text,'original');
  const git=(...args)=>require('node:child_process').execFileSync('git',args,{cwd:root,windowsHide:true,stdio:'pipe'});
  git('init','-q','-b','master');
  const write=value=>fs.writeFileSync(prep,JSON.stringify({돌림:{판본:{UZ:{글:'글.json',검수:{뜻:value}}}}},null,2)+'\n');
  const grade={결과:'고칠 것',지문:sha256(text),시각:'fixture',시험관:['sonnet','haiku']};
  const proof={편:'LAB_편',판본:'UZ',지문:grade.지문,검수기록:grade,시험관:grade.시험관,채점시각:grade.시각,결과:grade.결과,글:text};
  write(grade);
  git('add','.');
  git('-c','user.name=fixture','-c','user.email=fixture@invalid.example','-c','commit.gpgsign=false','commit','-qm','fixture');
  git('update-ref','refs/remotes/origin/master','HEAD');
  const never=()=>assert.fail('이미 온전한 검수 결과를 다시 올리면 안 된다');
  assert.throws(()=>publishGrade(root,relative,{...proof,검수기록:undefined},never),/온전하지/);
  assert.match(publishGrade(root,relative,proof,never),/^[0-9a-f]{40,64}$/);
  fs.writeFileSync(text,'changed');
  assert.throws(()=>publishGrade(root,relative,proof,never),/원고/);
  git('add','.');
  git('-c','user.name=fixture','-c','user.email=fixture@invalid.example','-c','commit.gpgsign=false','commit','-qm','other source');
  git('update-ref','refs/remotes/origin/master','HEAD');
  fs.writeFileSync(text,'original');
  assert.throws(()=>publishGrade(root,relative,proof,never),/원고/);
});

/* ── gpt 시험관: 구독 3계정이 모두 한도(종료 3)면 허용된 무료 API 크레딧으로 잇는다(12-03, tools/lib/뜻검사GPT.js) ──────────
 * 가짜 계정 돌림(SYNK_CODEX_ROTATE, 늘 종료 3) · 이 프로세스 안의 가짜 Responses 서버 · 임시 키 목록 · 허용 목록 · 장부만 쓴다.
 * 답넣기는 임시 사본의 tools/뜻검사.js 대역이 답을 옮기기만 한다. 실제 API · ~/SYNK_보안 · ~/.codex-bake는 건드리지 않는다. */
const http = require('node:http');
const { examine } = require('../tools/나라판본뜻복구');
const { GPT검수 } = require('../tools/lib/GPT검수모델');
const 해시 = text => require('node:crypto').createHash('sha256').update(text).digest('hex');
const 한도돌림 = "process.stdin.resume(); process.stdin.on('end', () => { console.error('[codex계정] 쓸 수 있는 굽기 계정이 없다(모두 한도). 본 계정 폴더(~/.codex)로는 넘어가지 않는다.\\n  bake1 ba***@example.com — 12-10 09:00에 풀림'); process.exit(3); });";
const 로그인돌림 = "process.stdin.resume(); process.stdin.on('end', () => { console.error('[codex계정] 쓸 수 있는 굽기 계정이 없다(로그인 필요·실패 포함). 본 계정 폴더(~/.codex)로는 넘어가지 않는다.\\n  bake1 ba***@example.com — 로그인 필요'); process.exit(3); });";
const 답넣기대역 = "const fs=require('fs'),path=require('path');const [명령,밖,누구,답]=process.argv.slice(2);if(명령!=='답넣기')process.exit(2);fs.copyFileSync(답,path.join(밖,'답_'+누구+'.md'));";
const API답 = JSON.stringify({ 요약: '이 영상은 늦게 온 친구를 반기는 이야기다', 풀기: [], 유일: [], 웃음: { 웃김: true, 줄: [], 까닭: '반전' }, 모름줄: [], 불편: [], 결함: [] });
const 완료응답 = { id: 'resp_recover1', object: 'response', status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: API답 }] }],
  usage: { input_tokens: 700, input_tokens_details: { cached_tokens: 0 }, output_tokens: 1200, output_tokens_details: { reasoning_tokens: 900 } } };
const 잘받음 = r => (r.방법 === 'POST' ? { json: 완료응답 } : { json: { id: 'resp_recover1', deleted: true } });

async function 이어가기판(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'meaning-gpt-api-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ep = path.join(root, 'docs', '마케팅', 'LAB_편'), out = path.join(root, 'exam');
  for (const p of [ep, out, path.join(root, 'tools')]) fs.mkdirSync(p, { recursive: true });
  const src = path.join(ep, '글.json'), q = path.join(out, '질문.md');
  fs.writeFileSync(src, '{}'); fs.writeFileSync(q, '시험지 — 이 영상의 뜻을 한 문장으로 말해 줘');
  fs.writeFileSync(path.join(out, '재료.json'), JSON.stringify({ 편: 'LAB_편', 판본: 'UZ', 만든곳: root, 편폴더: ep, 글: src, 지문: sha256(src),
    시험관: ['gpt'], 시험지: { 질문지문: sha256(q) }, 시각: new Date(Date.now() - 60000).toISOString() }));
  fs.writeFileSync(path.join(root, 'tools', '뜻검사.js'), 답넣기대역);
  fs.writeFileSync(path.join(root, 'fake-rotate.js'), 한도돌림);
  const 키 = 'sk-test-recover-alpha-0123456789abcdef';
  fs.writeFileSync(path.join(root, 'synk.yuh.txt'), 키 + '\n');
  fs.writeFileSync(path.join(root, '키목록.json'), JSON.stringify([{ 이름: 'synk.yuh', 파일: 'synk.yuh.txt' }]));
  const 몫 = path.join(root, '몫.json');
  // 허용 목록은 문의 넷째 판 꼴이다(문판 2 · 검수조직, 12-03). 문은 청구 조직 표를 아는(등록한) 키로만 보내므로 장부에 조직표 줄을 미리 적어 둔다
  fs.writeFileSync(몫, JSON.stringify({ 문판: 2, 검수조직: [{ 이름: 'synk.yuh', 키지문: 해시(키).slice(0, 16), '31일상한USD': 50, 하루상한USD: 10,
    결제수단없음확인: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) }], 단가: { [GPT검수.모델]: { 입력: 2, 캐시입력: 0.5, 캐시쓰기: 2.5, 출력: 10 }, [루나.모델]: { 입력: 2, 캐시입력: 0.5, 캐시쓰기: 2.5, 출력: 10 } } }));
  fs.writeFileSync(path.join(root, '장부.jsonl'), JSON.stringify({ 때: new Date().toISOString(), 조직: 'synk.yuh', 단계: '조직표', 키지문: 해시(키).slice(0, 16), 조직표: 'testorg00001' }) + '\n');
  const 서버 = { 처리: 잘받음, 받은: [] };
  const s = http.createServer((req, res) => {
    let 글 = '';
    req.on('data', d => { 글 += d; });
    req.on('end', () => {
      const r = { 방법: req.method, url: req.url, 몸: (() => { try { return 글 ? JSON.parse(글) : null; } catch { return null; } })() };
      서버.받은.push(r);
      const 답 = 서버.처리(r);
      // 글: JSON이 아닌 몸(앞단 프록시의 HTML 오류 쪽 같은 것)을 그대로 보낸다
      if (typeof 답.글 === 'string') { res.writeHead(답.상태 ?? 200, { 'Content-Type': 'text/html' }); res.end(답.글); return; }
      res.writeHead(답.상태 ?? 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(답.json ?? {}));
    });
  });
  t.after(() => { s.closeAllConnections?.(); s.close(); });
  await new Promise(resolve => s.listen(0, '127.0.0.1', resolve));
  const env = { SYNK_CODEX_ROTATE: path.join(root, 'fake-rotate.js'), SYNK_OPENAI_BASE: `http://127.0.0.1:${s.address().port}/v1`,
    SYNK_OPENAI_KEYLIST: path.join(root, '키목록.json'), SYNK_OPENAI_REVIEW_BUDGET: 몫, SYNK_OPENAI_REVIEW_LEDGER: path.join(root, '장부.jsonl') };
  const 돌리기 = async (c = {}, 옵션 = {}, { 검수설정 = 루나 } = {}) => {
    const 옛 = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]));
    Object.assign(process.env, env);
    const 원래 = console.error;
    console.error = () => {};
    시험검수설정 = 검수설정;
    try { return await examine(root, out, c, 'gpt', () => {}, out, 옵션); } finally {
      시험검수설정 = null;
      console.error = 원래;
      for (const [k, v] of Object.entries(옛)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  };
  const 호출기록 = () => {
    const dir = path.join(out, '.검수크레딧');
    const [회차] = fs.readdirSync(dir);
    return JSON.parse(fs.readFileSync(path.join(dir, 회차, 'gpt.json'), 'utf8'));
  };
  const 보낸수 = () => 서버.받은.filter(r => r.방법 === 'POST').length;
  const 돌림바꾸기 = 글 => fs.writeFileSync(path.join(root, 'fake-rotate.js'), 글);
  return { root, env, out, q, 몫, 서버, 돌리기, 호출기록, 보낸수, 돌림바꾸기, 답: path.join(out, '답_gpt.md'), 영수증: path.join(out, '호출_gpt.json') };
}

test('gpt 시험관 — 구독이 모두 한도(종료 3)면 허용된 무료 API 크레딧으로 이어가 답과 호출 기록(OpenAI API 크레딧)을 남기고 「받음」으로 적는다', async t => {
  const 판 = await 이어가기판(t);
  await 판.돌리기();
  assert.equal(fs.readFileSync(판.답, 'utf8'), API답);
  const 영수증 = JSON.parse(fs.readFileSync(판.영수증, 'utf8'));
  assert.deepEqual([영수증.경로, 영수증.조직, 영수증.모델, 영수증.정산], ['OpenAI API 크레딧', 'synk.yuh', 루나.모델, true]);
  assert.equal(영수증.질문지문, sha256(판.q));
  assert.equal(영수증.답지문, sha256(판.답));
  const 기록 = 판.호출기록();
  assert.equal(기록.상태, '받음');
  assert.equal(기록.응답.경로, 'OpenAI API 크레딧');
  assert.equal(기록.답, API답);
  assert.equal(판.보낸수(), 1);
});

test('GA1 gpt 시험관 — 기본 GPT검수(아스트라)는 구독이 모두 한도여도 무료 API 크레딧을 부르지 않고 보내기 전 막힘(코드 3)으로 「거절」을 적는다', async t => {
  const 판 = await 이어가기판(t);
  assert.equal(GPT검수.모델, 'gpt-6.3-astra');
  await assert.rejects(판.돌리기({}, {}, { 검수설정: null }), /Pro 구독 전용/);
  assert.equal(판.호출기록().상태, '거절', '값이 나가지 않았으니 「거절」이다');
  assert.ok(!fs.existsSync(판.답));
  assert.equal(판.보낸수(), 0, 'API 서버에 아무것도 보내지 않는다');

  /* 직접 부를 때도 기본값(GPT검수) · 옛 아스트라 모두 보내기 전에 막힌다 */
  const 옛 = Object.fromEntries(Object.keys(판.env).map(k => [k, process.env[k]]));
  Object.assign(process.env, 판.env);
  try {
    const 보내기전 = [];
    // GA3 · A1: 거절 글에 구독 한도 소진(모두 한도 · 종료 3) 사실을 함께 적는다
    await assert.rejects(원래시험관부르기({ 질문: '뜻을 말해 줘', tree: 판.root, 제한ms: 60000, 보내기전: (단계) => { 보내기전.push(단계); } }),
      e => e.코드 === 3 && e.보내기전 === true && e.종료코드 === 3 && e.한도소진 === true && /Pro 구독 전용/.test(e.message) && /모두 한도/.test(e.message) && /종료 3/.test(e.message));
    assert.deepEqual(보내기전, ['구독'], 'API 단계의 보내기전에도 닿지 않는다');
  } finally {
    for (const [k, v] of Object.entries(옛)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  assert.equal(판.보낸수(), 0);
});

test('GA1 gpt 시험관 — 옛·비정본 아스트라(gpt-6.2-astra)는 구독도 API도 부르지 않고 실행 전에 코드 2로 거절한다', async t => {
  const 판 = await 이어가기판(t);
  const 표시 = path.join(판.root, '구독불림.txt');
  판.돌림바꾸기(`require('fs').writeFileSync(${JSON.stringify(표시)}, '불림'); process.exit(3);`);
  const 옛 = Object.fromEntries(Object.keys(판.env).map(k => [k, process.env[k]]));
  Object.assign(process.env, 판.env);
  try {
    const 보내기전 = [];
    await assert.rejects(원래시험관부르기({ 질문: '뜻을 말해 줘', tree: 판.root, 제한ms: 60000, 검수설정: { 모델: 'gpt-6.2-astra', 추론: 'xhigh' }, 보내기전: (단계) => { 보내기전.push(단계); } }),
      e => e.코드 === 2 && e.보내기전 === true && /옛·비정본 아스트라 모델\(gpt-6\.2-astra\)/.test(e.message) && /gpt-6\.3-astra/.test(e.message));
    assert.deepEqual(보내기전, [], '구독 단계의 보내기전에도 닿지 않는다');
  } finally {
    for (const [k, v] of Object.entries(옛)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  assert.equal(fs.existsSync(표시), false, '구독 돌림을 띄우지 않는다');
  assert.equal(판.보낸수(), 0, 'API 서버에 아무것도 보내지 않는다');
});

test('GA2 gpt 시험관 — 실행 중 호출자가 검수설정을 바꿔도 입구에서 고정한 모델 · 추론으로 끝까지 부른다', async t => {
  const 판 = await 이어가기판(t);
  const 옛 = Object.fromEntries(Object.keys(판.env).map(k => [k, process.env[k]]));
  Object.assign(process.env, 판.env);
  let 결과;
  try {
    const 설정 = { 모델: 'gpt-6-luna', 추론: 'high' };
    const 약속 = 원래시험관부르기({ 질문: '뜻을 말해 줘', tree: 판.root, 제한ms: 60000, 검수설정: 설정 });
    설정.모델 = 'gpt-6.3-astra'; 설정.추론 = 'low';   // 바뀐 값을 따랐다면 아스트라 차단으로 던졌을 것이다
    결과 = await 약속;
  } finally {
    for (const [k, v] of Object.entries(옛)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  assert.equal(결과.경로, 'OpenAI API 크레딧');
  assert.deepEqual([결과.메타.모델, 결과.메타.추론], ['gpt-6-luna', 'high']);
  const 보낸 = 판.서버.받은.filter(r => r.방법 === 'POST');
  assert.equal(보낸.length, 1);
  assert.deepEqual([보낸[0].몸.model, 보낸[0].몸.reasoning.effort], ['gpt-6-luna', 'high']);
});

test('gpt 시험관 — API에 보낸 뒤 실패(500)는 「요청중」으로 남겨 같은 회차를 두 번 결제하지 않는다', async t => {
  const 판 = await 이어가기판(t);
  판.서버.처리 = r => (r.방법 === 'POST' ? { 상태: 500, json: { error: { message: 'server exploded' } } } : { json: {} });
  await assert.rejects(판.돌리기(), /OpenAI API 크레딧: .*500/);
  assert.equal(판.호출기록().상태, '요청중');
  assert.ok(!fs.existsSync(판.답));
  assert.equal(판.보낸수(), 1);
  판.서버.처리 = 잘받음;
  await assert.rejects(판.돌리기(), /중복 호출을 보류/);
  assert.equal(판.보낸수(), 1, '불명확한 요청은 다시 보내지 않는다');
  assert.equal(판.호출기록().상태, '요청중', '보류는 호출 기록을 바꾸지 않는다(12-03 CA3)');
});

test('gpt 시험관 — 보내기 전에 닫힘(허용 목록 없음)은 「거절」로 적어 다시 부를 수 있고, 보낸 뒤 실패(400 포함)는 「요청중」으로 남긴다', async t => {
  const 닫힘 = await 이어가기판(t);
  const 원본몫 = fs.readFileSync(닫힘.몫, 'utf8');
  fs.rmSync(닫힘.몫);
  await assert.rejects(닫힘.돌리기(), /허용 목록\(몫\.json\)이 없다/);
  assert.equal(닫힘.호출기록().상태, '거절');
  assert.equal(닫힘.보낸수(), 0, '보내기 전에 닫혔다');
  fs.writeFileSync(닫힘.몫, 원본몫);
  await 닫힘.돌리기();
  assert.equal(닫힘.호출기록().상태, '받음', '보내기 전 거절 뒤에는 다시 불러 받을 수 있다');
  assert.equal(fs.readFileSync(닫힘.답, 'utf8'), API답);
  assert.equal(닫힘.보낸수(), 1);

  const 사백 = await 이어가기판(t);
  사백.서버.처리 = r => (r.방법 === 'POST' ? { 상태: 400, json: { error: { code: 'invalid_request', message: 'bad input' } } } : { json: {} });
  await assert.rejects(사백.돌리기(), /OpenAI API 크레딧: .*400/);
  assert.equal(사백.호출기록().상태, '요청중', 'API에 보낸 뒤의 실패는 무인 복구에서 자동 재전송하지 않는다');
  assert.ok(!fs.existsSync(사백.답));
  assert.equal(사백.보낸수(), 1);
});

const 늦은바닥응답 = usage => ({ id: 'resp_late1', object: 'response', status: 'failed', output: [],
  error: { code: 'credit_balance_exhausted', message: 'credit balance exhausted' }, ...(usage ? { usage } : {}) });

test('gpt 시험관 — 200으로 열린 뒤 크레딧 바닥(늦은 바닥, 코드 3)은 「요청중」으로 남겨 다시 보내지 않는다(12-03 GA2)', async t => {
  const 판 = await 이어가기판(t);
  판.서버.처리 = r => (r.방법 === 'POST' ? { json: 늦은바닥응답(완료응답.usage) } : { json: { id: 'resp_late1', deleted: true } });
  await assert.rejects(판.돌리기(), /OpenAI API 크레딧: .*쓸 조직이 남지 않았다/);
  assert.equal(판.호출기록().상태, '요청중', '보낸 뒤 실패(늦은 바닥)는 「거절」로 적지 않는다');
  assert.equal(판.보낸수(), 1);
  판.서버.처리 = 잘받음;
  await assert.rejects(판.돌리기(), /중복 호출을 보류/);
  assert.equal(판.보낸수(), 1, '같은 회차를 두 번 결제하지 않는다');
});

test('gpt 시험관 — JSON이 아닌 4xx 답(앞단의 HTML 오류 쪽)은 값이 나갔는지 몰라 「요청중」으로 남긴다(12-03 CA4)', async t => {
  const 판 = await 이어가기판(t);
  판.서버.처리 = r => (r.방법 === 'POST' ? { 상태: 400, 글: '<html><body>400 Bad Request</body></html>' } : { json: {} });
  await assert.rejects(판.돌리기(), /OpenAI API 크레딧: .*답을 읽지 못했다.*400/);
  const 기록 = 판.호출기록();
  assert.equal(기록.상태, '요청중');
  assert.ok(!fs.existsSync(판.답));
  assert.equal(판.보낸수(), 1);
});

test('gpt 시험관 — API 답을 받은 뒤 답 파일 쓰기가 실패해도(EACCES) 「거절」로 덮지 않고 「요청중」을 남긴다(12-03 GA3)', async t => {
  const 판 = await 이어가기판(t);
  const 원래 = fs.writeFileSync;
  const 막기 = function (file, ...rest) {
    if (typeof file === 'string' && path.basename(file) === '답.md' && path.basename(path.dirname(file)).startsWith('lab-meaning-')) {
      throw Object.assign(new Error('EACCES: permission denied, open ' + file), { code: 'EACCES' });
    }
    return 원래.call(this, file, ...rest);
  };
  fs.writeFileSync = 막기;
  t.after(() => { if (fs.writeFileSync === 막기) fs.writeFileSync = 원래; });
  try {
    await assert.rejects(판.돌리기(), /EACCES/);
  } finally { fs.writeFileSync = 원래; }
  assert.equal(판.보낸수(), 1, 'API에는 한 번 보내 값이 정산됐다');
  assert.equal(판.호출기록().상태, '요청중');
  assert.ok(!fs.existsSync(판.답));
  await assert.rejects(판.돌리기(), /중복 호출을 보류/);
  assert.equal(판.보낸수(), 1);
});

test('gpt 시험관 — --API크레딧안씀(API크레딧허용: false)이나 설정 allowOpenAiApiCredit: false면 구독이 모두 한도여도 API를 부르지 않는다(12-03 CA2)', async t => {
  const 끔 = await 이어가기판(t);
  await assert.rejects(끔.돌리기({}, { API크레딧허용: false }), /API 크레딧 연결이 꺼져 있다/);
  assert.equal(끔.호출기록().상태, '거절', '값이 나가지 않았으니 다시 부를 수 있다');
  assert.equal(끔.보낸수(), 0);

  const 설정끔 = await 이어가기판(t);
  await assert.rejects(설정끔.돌리기({ allowOpenAiApiCredit: false }), /API 크레딧 연결이 꺼져 있다/);
  assert.equal(설정끔.호출기록().상태, '거절');
  assert.equal(설정끔.보낸수(), 0);

  /* 다시 켜면 이어서 받는다 */
  await 끔.돌리기();
  assert.equal(끔.호출기록().상태, '받음');
  assert.equal(끔.보낸수(), 1);
});

test('gpt 시험관 — 로그인 필요가 섞인 종료 3은 API 크레딧으로 잇지 않고 「거절」로 적는다(12-03 GA1)', async t => {
  const 판 = await 이어가기판(t);
  판.돌림바꾸기(로그인돌림);
  await assert.rejects(판.돌리기(), /한도 소진이 아닌 까닭\(로그인 필요 등\)/);
  assert.equal(판.호출기록().상태, '거절');
  assert.equal(판.보낸수(), 0);
});
