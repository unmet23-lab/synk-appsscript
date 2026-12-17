import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { spawnSync } from 'node:child_process';
import retro from '../tools/회고뽑기.js';
import schedule from '../tools/예약멈춤.js';
import morning from '../tools/아침점검.js';
import { native } from './_cortex-native.cjs';
import { loadWatch } from './_부하판정.cjs';

function mode(value, work) {
  const old = process.env.SYNK_CORTEX_NATIVE;
  process.env.SYNK_CORTEX_NATIVE = value;
  try { return work(); } finally {
    if (old == null) delete process.env.SYNK_CORTEX_NATIVE;
    else process.env.SYNK_CORTEX_NATIVE = old;
  }
}

function excerpt(file, r) {
  return retro.발췌짓기(path.basename(file, '.jsonl'), file, r, 'session')
    .map((part) => Buffer.from(retro.문지난글(part.줄들)));
}

// Explicit opt-in only. Never log session paths, transcript data or diffs.
const corpus = process.env.SYNK_TRANSCRIPT_CORPUS;
if (corpus) test('로컬 세션 원문과 발췌 바이트 전수 대조', () => {
  const files = [];
  for (const root of corpus.split(path.delimiter)) {
    const paths = new Set(fs.globSync('**/*.jsonl', { cwd: root }).map(f => path.join(root, f)));
    // glob does not descend through the historical worktree junctions.
    if (!root.includes('.codex')) {
      const errors = [];
      for (const entry of retro.기록목록(root, { 꼴: [/.*/] }, errors)) paths.add(entry.경로);
      assert.equal(errors.length, 0);
    }
    for (const file of paths) {
      files.push({ file, 형식: root.includes('.codex') ? 'Codex' : undefined, 끝바이트: fs.statSync(file).size });
    }
  }
  const [index, count] = (process.env.SYNK_TRANSCRIPT_SHARD || '0/1').split('/').map(Number);
  const stats = { files: 0, bytes: 0, turns: 0, parts: 0, differences: 0, residuals: 0, offMs: 0, requireMs: 0 };
  for (const job of files.filter((_, i) => i % count === index)) {
    const { file } = job;
    const scan = () => retro.세션훑기(file, 0, job);
    const t0 = performance.now();
    const a = mode('off', scan);
    const t1 = performance.now();
    const b = mode('require', scan);
    stats.offMs += t1 - t0;
    stats.requireMs += performance.now() - t1;
    // The file may still be growing. Compare only the initial window.
    a.크기 = b.크기 = job.끝바이트;
    const left = mode('off', () => excerpt(file, a));
    const right = mode('require', () => excerpt(file, b));
    // Recheck the published body with the independent JS rules. Session
    // IDs, source paths and byte offsets are intentionally literal headers.
    for (const part of right) {
      const lines = part.toString().split('\n').filter(s => !/^(?:# 회고 발췌 |- 기록: |- 읽은 범위: |- 시각\(KST\): )/.test(s));
      const again = mode('off', () => retro.비밀목록지우기(lines));
      stats.residuals += lines.filter((s, i) => again[i] !== s).length;
    }
    if (!isDeepStrictEqual(a,b) || !isDeepStrictEqual(left,right)) {
      stats.differences++;
      console.log('불일치', stats.files, Object.keys(a).filter(k => !isDeepStrictEqual(a[k],b[k])), !isDeepStrictEqual(left,right));
    }
    stats.bytes += a.끝바이트;
    stats.turns += a.토막들.length;
    stats.parts += left.length;
    stats.files++;
  }
  console.log(JSON.stringify(stats));
  assert.ok(stats.files > 0);
  assert.equal(stats.differences, 0);
  assert.equal(stats.residuals, 0);
});


function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wave5-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const row = obj => JSON.stringify(obj) + '\n';

test('7계정의 최신 사본, 손상된 미러, 역방향 끝판정과 전송 결과를 500ms 안에 확인', native, t => {
  const root = fixture(t);
  const now = Date.now();
  const createdAt = now - 4 * 3600_000;
  const timestamp = new Date(createdAt).toISOString();
  const filePath = path.join(root,'instruction.txt');
  fs.writeFileSync(filePath,'hermes send --json');
  const event = (type, content, extra = {}) => row({ type, timestamp, message:{content}, ...extra });
  const answer = event('assistant','끝');
  const command = event('assistant',[{type:'tool_use', id:'post', input:{command:'& "hermes.exe" send --json'}}]);
  const result = (content, is_error=false, tool_use_id='post') => event('user',[{type:'tool_result',tool_use_id,content,is_error}]);
  const limit = event('assistant','usage limit',{isApiErrorMessage:true});
  const padding = row({type:'system',data:'a'.repeat(4096)}).repeat(4096);
  const cases = [
    ['middle', padding + command + result('sent\r\n') + padding + answer.repeat(10), '끝남'],
    ['last', command + result([{type:'text',text:'Sent to channel'}]) + answer, '끝남'],
    ['json', command + result('{"success": true}') + answer, '끝남'],
    ['reverse', result('sent') + command + answer, '끝남'],
    ['error', command + result('sent',true) + answer, '보고 없음'],
    ['wrong', command + result('sent',false,'other') + answer, '보고 없음'],
    ['missing',answer,'보고 없음'],
    ['limit',limit + event('user','<task-notification>').repeat(9),'멈춤'],
    ['synk-auto-resume', limit, '끝남'],
    ['failure',event('assistant','bad',{isApiErrorMessage:true}), '멈춤'],
    ['quit',command,'멈춤'],
    ['no-reply',event('user','돌려줘'), '멈춤'],
    ['manual',event('user','[Request interrupted by user]'),'직접 멈춤',{lastTurnCutShort:true}],
    ['correction',command + event('assistant','No response requested.'),'멈춤'],
    ['archive',null,'보관됨',{isArchived:true}],
    ['unknown',null,'모름'],
    ['active',event('user','돌려줘'),'도는 중',{lastActivityAt:now}],
    ['rest',answer,'쉬는 중',{lastActivityAt:now}],
    ['partial',limit + row({type:'system',data:'a'.repeat(1200000)}) + '{"type":"user"', '멈춤'],
  ];
  const sessions = path.join(root,'accounts');
  const projects = path.join(root,'projects','repo');
  fs.mkdirSync(projects,{recursive:true});
  const defs = cases.map(([id])=>({id, filePath}));
  defs.push({id:'absent',enabled:true,fireAt:createdAt-1,filePath});
  for (let acct=0; acct<7; acct++) {
    const org = path.join(sessions,String(acct),'org');
    fs.mkdirSync(org,{recursive:true});
    fs.writeFileSync(path.join(org,'scheduled-tasks.json'),acct===6 ? '{' : JSON.stringify({scheduledTasks:defs}));
    for (let n=0;n<120;n++) fs.writeFileSync(path.join(org,'local_f'+n+'.json'), '{}');
    cases.forEach(([id,log,,extra],i)=>{
      const sessionId = 'local_'+i;
      const cliSessionId = String(i).padStart(36,'0');
      const local = path.join(org,sessionId+'.json');
      fs.writeFileSync(local,acct===6 ? '{"scheduledTaskId":' : JSON.stringify({
        sessionId,cliSessionId,scheduledTaskId:id,createdAt:createdAt+i,cwd:'repo',lastActivityAt:createdAt,isArchived:acct<5,...extra,
      }));
      const date = new Date(createdAt+acct*1000);
      fs.utimesSync(local,date,date);
      if (!acct && log) fs.writeFileSync(path.join(projects,cliSessionId+'.jsonl'),log);
    });
  }
  const run = () => schedule.지금읽기({
    환경:{SYNK_CLAUDE_SESSIONS:sessions, CLAUDE_CONFIG_DIR:root, SYNK_APPROVAL_DIR:root},
    지금ms:now, 로그파일들:[], 오프셋분:540,
  });
  const expected = mode('off',run);
  // The 500 ms target is judged only when the machine was quiet before, during and after, as S390 (tests/_부하판정.cjs).
  // On 12-17 a PC at 100% CPU missed it four times in a row (927 to 1,329 ms) and blocked other sessions' pushes.
  // A miss only records the load here; the checks below still run, and the target is judged at the end.
  const watch = loadWatch();
  const before = performance.now();
  const actual = mode('require',run);
  const elapsed = performance.now()-before;
  t.diagnostic('require '+elapsed.toFixed(1)+'ms');
  const slow = !(elapsed<500);
  if (slow) watch.missed();
  assert.equal(JSON.stringify(actual),JSON.stringify(expected));
  assert.deepEqual(actual.회차들.map(x=>x.판정.종류),['시작 안 함',...cases.map(x=>x[2])]);
  const smoke = morning.앱예약읽기({
    띄우기: (bin, args, options) => spawnSync(bin, args, {
      ...options, env: {
        ...process.env, SYNK_CORTEX_NATIVE: 'require', CLAUDE_CONFIG_DIR: root,
        SYNK_CLAUDE_SESSIONS: sessions, SYNK_APPROVAL_DIR: root,
      },
    }),
  });
  assert.equal(smoke.상태, '읽음');
  assert.deepEqual(smoke.회차들.map(x => x.판정.종류), actual.회차들.map(x => x.판정.종류));
  if (slow && watch.skipIfLoaded(t, 'require latency (< 500 ms)')) return;
  assert.ok(elapsed<500,'require '+elapsed+'ms');
});

test('마스킹 골든 코퍼스의 출력과 비밀값 제거를 각각 확인', native, () => {
  const secret = 'ZxQ777AaBbCcDdEeFfGgHh';
  const rows = [];
  for (const prefix of ['sk-','pk-','rk-','ghp_','gho_','ghu_','ghs_','ghr_','github_pat_','xoxa-','xoxb-','xoxp-','xoxr-','xoxs-','AIza','ya29.','glpat-','hf_','LAB_sk-','한글sk-']) {
    rows.push([prefix+secret,secret]);
  }
  for (const key of ['api_key','apikey','API-KEY','my_access_token','refresh-token','client_secret','secret','PASSWORD','passwd','token','pwd','비밀번호','비번','암호','토큰','api키','한글my_token']) {
    rows.push([key+' = "a \\" '+secret+'" 끝',secret]);
  }
  for (const key of ['key','token','api_key','apikey','access_token','auth','sig','signature','code','secret','password','pw']) {
    rows.push(['https://host/?'+key+'='+encodeURIComponent(encodeURIComponent('a@'+secret)), secret]);
  }
  rows.push(
    ['AKIA1234ABCD1234ABCD','1234ABCD'],['eyJ'+secret+'.abcdefgh.abcde',secret],
    ['postgres://user:'+secret+'@db.example.org:5432/base',secret],['basic '+secret,secret],
    ['Bearer\ufeff'+secret,secret],['비밀번호는 '+secret,secret],
    ['-----BEGIN RSA PRIVATE KEY-----\n'+secret+'\n-----END RSA PRIVATE KEY-----',secret],
    ['-----BEGIN KEY-----\\n'+secret,secret],['유호 '+secret+'@example.test',secret],
    ['010-1234-5678','1234'],['02-123-4567','4567'],['900101-1234567','900101'],
    ['+82 10 1234 5678'.repeat(25),'5678'],['ghp_'+secret+'토큰: '+secret,secret],
    ['token=x/비밀번호 '+secret,secret],['abcdefghijABCDEFGHIJ1234567890ab','ABCDEFGHIJ'],
  );
  const texts = rows.map(x=>x[0]).concat([
    '정상 문장','한글token=짧은값','ask-abcdefghijklm','token=\n보존','a@b','😀','한글_Pwd=정상',
    '-----BEGIN KEY-----'+'A'.repeat(32)+'pwdAA==x.com',
    '-----BEGIN KEY-----'+'A'.repeat(32)+'\\nAA==key=',
  ]);
  const left = mode('off',()=>retro.비밀목록지우기(texts));
  const right = mode('require',()=>retro.비밀목록지우기(texts));
  assert.deepEqual(right,left);
  assert.ok(rows.length>=50);
  rows.forEach(([,marker],i)=>assert.ok(!right[i].includes(marker),'누출 '+i));
});

test('바이트 범위 안의 완결 줄만 해시하고 발췌한다', native, t => {
  const file = path.join(fixture(t),'events.jsonl');
  const prefix = row({type:'assistant',message:{content:[{type:'text',text:'직전'}]}});
  const start = Buffer.byteLength(prefix);
  const body = Buffer.from(row({type:'user',origin:{kind:'human'},message:{content:'password=hide_this'}}).trim()+'\r\n'
    +row({type:'assistant',message:{content:[{type:'tool_use',name:'Bash',input:{command:'echo token=hide_this'}}]}})
    +row({type:'assistant',message:{content:[{type:'text',text:'다음'}]}})
    +row({type:'system',data:'한'.repeat(50000)})+'\0\r\n');
  fs.writeFileSync(file,Buffer.concat([Buffer.from(prefix),body,Buffer.from('{"tail":true}\n')]));
  const run = () => {
    const r=retro.세션훑기(file,start,{끝바이트:start+body.length+5,조각바이트:31});
    return {r,output:excerpt(file,r)};
  };
  const left=mode('off',run), right=mode('require',run);
  assert.deepEqual(right,left);
  assert.equal(right.r.범위sha256,sha(body));
  assert.equal(right.r.끝바이트,start+body.length);
  assert.equal(right.r.토막들[0].직전,'직전');
  assert.ok(!Buffer.concat(right.output).includes('hide_this'));
});



test('여러 응답 묶음, 청크보다 긴 줄, 잘못된 UTF-8과 덜 쓴 줄을 구분한다', native, t => {
  const file = path.join(fixture(t), 'pages.jsonl');
  const human = message => row({ type:'user', origin:{kind:'human'}, message:{content:message} });
  const bytes = Buffer.concat([
    Buffer.from(human('앞'.repeat(400000)) + human('뒤'.repeat(400000))),
    Buffer.from([0xff,10]),
    Buffer.from(row({type:'system', data:'x'.repeat(2200000)}) + human('다시 시작')),
  ]);
  fs.writeFileSync(file, bytes);
  fs.appendFileSync(file, 'x'.repeat(1300000));
  const run = () => retro.세션훑기(file, 0, { 줄최대: 1300000 });
  const a = mode('off', run), b = mode('require', run);
  assert.ok(isDeepStrictEqual(a,b));
  assert.equal(b.끝바이트, bytes.length);
  assert.equal(b.범위sha256, sha(bytes));
  assert.equal(b.토막들.length, 3);
  assert.deepEqual(b.모름까닭, { 깨짐:1, 큼:1 });
});

test('자동 모드는 미설치 때 JS를 쓰고 필수 모드는 오류를 낸다', t => {
  const root = fixture(t);
  const name = process.platform === 'win32' ? 'LOCALAPPDATA' : 'SYNK_CORTEX_BIN_DIR';
  const old = process.env[name];
  try {
    process.env[name] = root;
    const mask = () => retro.비밀만지우기('비번=ABCD');
    assert.equal(mode('auto',mask),'비번=[지움]');
    assert.throws(() => mode('require',mask), /CORTEX_NATIVE_REQUIRED_UNAVAILABLE/);
  } finally {
    if (old === undefined) delete process.env[name];
    else process.env[name] = old;
  }
});

