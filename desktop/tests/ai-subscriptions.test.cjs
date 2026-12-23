'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {EventEmitter}=require('node:events');
const _rmSync=fs.rmSync.bind(fs),_tmpDirs=new Set();
const makeTmp=(prefix)=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),prefix));_tmpDirs.add(d);return d;};
test.after(()=>{for(const d of _tmpDirs){try{_rmSync(d,{recursive:true,force:true});}catch{}}});
const {createSubscriptionLogin}=require('../src/subscription-login.cjs');
const {createAiSubscriptions,parseClaudeUsage,parseResetText,codexWindows,codexResets,parseAgyUsage,loginUrl,claudeNeedsLogin,commandFor,candidatePaths,HELP_LINKS}=require('../src/ai-subscriptions.cjs');

const USAGE=`You are currently using your subscription to power your Claude Code usage

Current session: 51% used · resets Oct 17, 11:19am (Asia/Seoul)
Current week (all models): 31% used · resets Oct 22, 10:59am (Asia/Seoul)
Current week (Fable): 17% used · resets Oct 22, 10:59am (Asia/Seoul)`;
const NOW=new Date(2026,9,17,10,0).getTime();
// Antigravity CLI 1.4.0 `agy -p /usage --output-format json`의 실제 모양(값만 바꿈).
const AGY_USAGE=JSON.stringify({conversation_id:'',status:'SUCCESS',response:'Gemini Models\tWeekly Limit Remaining\t64%\t…',duration_seconds:0,num_turns:0,usage:{total_tokens:0},command:{name:'usage',data:{description:'Within each group, models share a weekly limit and a 5-hour limit.',groups:[
  {name:'Gemini Models',description:'Models within this group: Gemini Flash, Gemini Pro',buckets:[{id:'gemini-weekly',name:'Weekly Limit Remaining',window:'weekly',remaining_fraction:0.64,reset_time:'2026-10-24T02:25:55Z'},{id:'gemini-5h',name:'Five Hour Limit Remaining',window:'5h',remaining_fraction:0.1,reset_time:'2026-10-17T07:25:55Z'}]},
  {name:'Claude and GPT models',description:'Models within this group: Claude Opus, Claude Sonnet, GPT-OSS',buckets:[{id:'3p-weekly',name:'Weekly Limit Remaining',window:'weekly',remaining_fraction:1,reset_time:'2026-10-24T02:25:55Z'},{id:'3p-5h',name:'Five Hour Limit Remaining',window:'5h',remaining_fraction:1,reset_time:'2026-10-17T07:25:55Z'}]}]}}});

test('reads the official Claude Code usage text without touching credentials',()=>{
  const usage=parseClaudeUsage(USAGE,new Date(NOW));
  assert.equal(usage.session.usedPercent,51);
  assert.equal(usage.weekly.usedPercent,31);
  assert.equal(new Date(usage.weekly.resetsAt).getDate(),22);
  assert.equal(new Date(usage.weekly.resetsAt).getHours(),10);
  assert.equal(new Date(usage.weekly.resetsAt).getMinutes(),59);
  // 모델별 주간 줄(Fable 17%)은 읽지 않는다 — 계정판에는 전체 주간 31%만 남는다(10-22).
  assert.deepEqual(usage.models,[]);
  assert.equal(new Date(parseResetText('Jan 3, 9am',new Date(2026,11,30))).getFullYear(),2027);
  assert.equal(parseClaudeUsage('Not logged in · Please run /login').weekly,null);
  assert.equal(claudeNeedsLogin('Not logged in · Please run /login'),true);
  assert.equal(claudeNeedsLogin(USAGE),false);
  // 한도를 다 쓴 계정이 가끔 내는 한 줄(10-28 이 PC 실측)은 그 창을 100% 쓴 것으로 읽는다. 표가 같이 오면 표 값을 쓴다.
  const hit=parseClaudeUsage("You've hit your weekly limit · resets Nov 2, 12pm (Asia/Seoul)",new Date(NOW));
  assert.deepEqual([hit.weekly.usedPercent,new Date(hit.weekly.resetsAt).getMonth(),new Date(hit.weekly.resetsAt).getDate(),new Date(hit.weekly.resetsAt).getHours(),hit.session],[100,10,2,12,null]);
  assert.equal(parseClaudeUsage("You’ve hit your session limit · resets 3pm (Asia/Seoul)",new Date(NOW)).session.usedPercent,100);
  // 날짜 없이 시각만 오면 다가오는 그 시각(오늘 그 시각이 지났으면 내일) — 5시간 한 줄은 늘 이 꼴이다(Fable P2). NOW는 10/17 10:00.
  const at=(s,now=NOW)=>{const t=parseClaudeUsage(s,new Date(now)),w=t.session||t.weekly;return w&&w.resetsAt?new Date(w.resetsAt).toString().slice(4,21):null;};
  assert.equal(at("You've hit your session limit · resets 8:20pm (Asia/Seoul)"),'Oct 17 2026 20:20');
  assert.equal(at("You've hit your weekly limit · resets 9am (Asia/Seoul)"),'Oct 18 2026 09:00');
  assert.equal(at("You've hit your weekly limit · resets 12pm (Asia/Seoul)"),'Oct 17 2026 12:00');
  assert.equal(parseResetText('soon'),null);
  assert.equal(parseClaudeUsage(`You've hit your weekly limit · resets Nov 2, 12pm (Asia/Seoul)\n${USAGE}`,new Date(NOW)).weekly.usedPercent,31);
  // 창 이름이 없으면 풀리는 때로: 5시간 안이면 5시간 창, 멀면 주간(아르곤 A1). NOW는 10/17 10:00.
  const soon=parseClaudeUsage("You've hit your limit · resets Oct 17, 1pm (Asia/Seoul)",new Date(NOW)),far=parseClaudeUsage("You've hit your limit · resets Oct 20, 9am (Asia/Seoul)",new Date(NOW));
  assert.deepEqual([soon.session?.usedPercent,soon.weekly,far.session,far.weekly?.usedPercent],[100,null,null,100]);
});

test('reads the Claude Code 2.1.346 weekly usage output',()=>{
  const output=[
    'You are currently using your subscription to power your Claude Code usage',
    '',
    'Current week (all models): 10% used · day 3 of 7 · resets Dec 17, 11am (Asia/Seoul)',
    'Current week (Fable): 7% used · resets Dec 17, 11am (Asia/Seoul)',
    '',
    "What's contributing to your usage?",
    'Approximate · sessions on this machine only · shares overlap',
  ].join('\n');
  assert.deepEqual(parseClaudeUsage(output,new Date(2026,11,12)),{
    session:null,
    weekly:{usedPercent:10,resetsAt:new Date(2026,11,17,11).getTime()},
    models:[],
  });
});

test('reads reset segments in Claude usage rows and limit messages',()=>{
  const now=new Date(2026,11,12,10);
  const session='Current session: 12.5% used - day 1 of 7 • sample | resets 1pm (America/Port-au-Prince) - another item';
  const hit="You've hit your weekly limit · day 5 of 7 · resets Dec 14, 7pm (Asia/Seoul)";
  assert.deepEqual(parseClaudeUsage(session+'\n'+hit,now),{
    session:{usedPercent:12.5,resetsAt:new Date(2026,11,12,13).getTime()},
    weekly:{usedPercent:100,resetsAt:new Date(2026,11,14,19).getTime()},
    models:[],
  });
  const week='Current week (all models): 10% used · day 3 of 7';
  for(const output of [hit+'\n'+week,week+'\n'+hit]){
    assert.deepEqual(parseClaudeUsage(output,now).weekly,{usedPercent:10,resetsAt:null});
  }
  assert.deepEqual(parseClaudeUsage('Current session: 5% used-resets 2pm (UTC-5)',now).session,
    {usedPercent:5,resetsAt:new Date(2026,11,12,14).getTime()});
  // 1차 정밀 파서는 꼬리가 낯선 줄을 받지 않는다. 그 뒤 2차 안전망(12-12 설계 A3)이 전체 주간 사용률만 건지고, 모르는 꼬리에서 시각은 짓지 않는다.
  assert.deepEqual(parseClaudeUsage("You've reached your weekly limit bogus\nCurrent week (all models): 10% used bogus",now),
    {session:null,weekly:{usedPercent:10,resetsAt:null},models:[]});
});

test('sorts Codex windows by length, not by primary or secondary order',()=>{
  const w=codexWindows({primary:{usedPercent:100,windowDurationMins:10080,resetsAt:1792742616},secondary:null});
  assert.equal(w.weekly.usedPercent,100);assert.equal(w.session,null);assert.equal(w.weekly.resetsAt,1792742616000);
  const both=codexWindows({primary:{usedPercent:12,windowDurationMins:300,resetsAt:1},secondary:{usedPercent:40,windowDurationMins:10080,resetsAt:2}});
  assert.equal(both.session.usedPercent,12);assert.equal(both.weekly.usedPercent,40);
  // 하나도 안 쓴 창은 초기화 시각이 「읽은 시각+기간」으로 밀려 오므로 비운다(10-18 실제 계정: 0%, 정확히 168시간 뒤).
  const at=Date.UTC(2026,9,18,2,7,22),sec=Math.floor(at/1000);
  const idle=codexWindows({primary:{usedPercent:0,windowDurationMins:10080,resetsAt:sec+10080*60}},at);
  assert.equal(idle.weekly.usedPercent,0);assert.equal(idle.weekly.resetsAt,null);
  // 0%여도 이미 시작한 창, 쓰기 시작한 창의 시각은 그대로 둔다.
  assert.equal(codexWindows({primary:{usedPercent:0,windowDurationMins:10080,resetsAt:sec+3*86400}},at).weekly.resetsAt,(sec+3*86400)*1000);
  assert.equal(codexWindows({primary:{usedPercent:3,windowDurationMins:10080,resetsAt:sec+10080*60}},at).weekly.resetsAt,(sec+10080*60)*1000);
});

test('reads the Antigravity quota groups: Gemini as the main limit, Claude·GPT as a model line',()=>{
  const usage=parseAgyUsage(AGY_USAGE);
  assert.equal(usage.weekly.usedPercent,36);assert.equal(usage.weekly.resetsAt,Date.parse('2026-10-24T02:25:55Z'));
  assert.equal(usage.session.usedPercent,90);
  assert.deepEqual(usage.models.map(m=>[m.name,m.usedPercent]),[['Claude와 GPT 모델',0]]);
  // 하나도 안 쓴 묶음은 기간이 시작되지 않아 초기화 시각을 비운다.
  assert.equal(usage.models[0].resetsAt,null);
  // 실패 응답이나 남은 비율이 없는 버킷은 숫자를 지어내지 않는다.
  assert.equal(parseAgyUsage(JSON.stringify({status:'ERROR',command:{data:{groups:[]}}})),null);
  assert.equal(parseAgyUsage('Not signed in'),null);
  const noFraction=parseAgyUsage(JSON.stringify({status:'SUCCESS',command:{data:{groups:[{name:'Gemini Models',buckets:[{window:'weekly',reset_time:'2026-10-24T02:25:55Z'}]}]}}}));
  assert.equal(noFraction.weekly,null);
  // 공식 설치 위치와 winget 링크 폴더에서도 agy를 찾는다.
  const found=candidatePaths('agy',{platform:'win32',env:{LOCALAPPDATA:'C:\\L'},home:'C:\\H'});
  assert.ok(found.includes(path.join('C:\\L','agy','bin','agy.exe')));assert.ok(found.includes(path.join('C:\\L','Microsoft','WinGet','Links','agy.exe')));
});

test('accepts login pages only from the official sign-in domains',()=>{
  assert.match(loginUrl('Opening browser… visit: https://claude.com/cai/oauth/authorize?code=true&x=1'),/^https:\/\/claude\.com\/cai\/oauth\/authorize/);
  assert.match(loginUrl('navigate to https://auth.openai.com/oauth/authorize?response_type=code'),/^https:\/\/auth\.openai\.com/);
  assert.equal(loginUrl('visit https://evil-claude.com.example/oauth/authorize'),null);
  assert.equal(loginUrl('visit http://claude.com/oauth'),null);
});

test('npm shims run through cmd with fixed quoted arguments and executables run directly',()=>{
  const direct=commandFor('C:\\Users\\a b\\.local\\bin\\claude.exe',['-p','/usage'],{platform:'win32',env:{}});
  assert.equal(direct.command,'C:\\Users\\a b\\.local\\bin\\claude.exe');assert.deepEqual(direct.argv,['-p','/usage']);
  const shim=commandFor('C:\\Users\\a b\\AppData\\Roaming\\npm\\codex.cmd',['app-server'],{platform:'win32',env:{ComSpec:'C:\\Windows\\cmd.exe'}});
  assert.equal(shim.command,'C:\\Windows\\cmd.exe');assert.equal(shim.verbatim,true);
  assert.equal(shim.argv.at(-1),'""C:\\Users\\a b\\AppData\\Roaming\\npm\\codex.cmd" app-server"');
});

/* ---------- 가짜 공식 프로그램 ---------- */
function fakeSystem({claudeLoggedIn=true,geminiLoggedIn=true,fetch=null,secrets=null,withNpm=true,authLockOptions=null}={}){
  const root=makeTmp('synk-subs-');
  const home=path.join(root,'home'),bin=path.join(home,'.local','bin'),npm=path.join(root,'npm'),agyBin=path.join(root,'local','agy','bin');
  fs.mkdirSync(bin,{recursive:true});fs.mkdirSync(npm,{recursive:true});fs.mkdirSync(agyBin,{recursive:true});
  for(const file of [path.join(bin,'claude.exe'),path.join(npm,'codex.cmd'),path.join(npm,'higgsfield.exe'),...(withNpm?[path.join(npm,'npm.cmd')]:[]),path.join(agyBin,'agy.exe')])fs.writeFileSync(file,'');
  // higgsHomes: 홈 폴더(USERPROFILE)마다 Higgsfield 로그인. 기본 홈은 77@example.com.
  // consoles: 숨긴 PowerShell 런처가 Start-Process로 띄운 검은 창(스크립트·환경). freshPath: 다시 읽는 사용자·시스템 PATH.
  const calls=[],stdinWrites=[];let loginChild=null,pidSeq=4000;
  // geminiEmail: agy에 지금 로그인된 계정(기록의 인증 줄, null이면 그 줄이 없다). geminiUsage: /usage 답(비우면 AGY_USAGE).
  // geminiNoLogFlag: `--log-file`을 모르는 옛 agy. agyUsageCalls: /usage를 부른 인자.
  const state={claudeLoggedIn,geminiLoggedIn,geminiEmail:'ultra@example.com',geminiUsage:null,geminiNoLogFlag:false,agyUsageCalls:[],higgsHomes:{},nextHiggsEmail:'second@example.com',claudeEmail:'member@example.com',freshPath:'',codexEmptyLimits:false,defaultHiggsNoWorkspace:false,consoles:[],killed:[],online:true,reachCalls:[],codexNoAccountTimes:0,claudeExpiredTimes:0,claudeUsageOverride:null,claudeAuthOverride:null};
  function spawn(command,argv,options){
    const child=new EventEmitter();child.stdout=new EventEmitter();child.stderr=new EventEmitter();
    // 실제 ChildProcess처럼 끝나기 전에는 exitCode가 null이다(본체는 살아 있는 프로세스만 PID로 끈다).
    child.exitCode=null;child.signalCode=null;child.on('close',code=>{child.exitCode=code??1;});
    const call={command,argv,options,child};calls.push(call);
    const joined=[command,...argv].join(' ');
    const reply=(out,code=0,delay=0)=>(delay?fn=>setTimeout(fn,delay):setImmediate)(()=>{if(out)child.stdout.emit('data',out);child.emit('close',code);});
    child.kill=()=>setImmediate(()=>child.emit('close',null));child.unref=()=>{};
    child.stdin={write(text){stdinWrites.push(text);if(child.onInput)child.onInput(text);return true;},end(text){if(text!=null)stdinWrites.push(text);child.stdinEnded=true;}};
    // onSpawn: 시험이 부른 순간의 환경을 보거나(격리 폴더 내용 등) 답을 바꿔 넣는다. {out,code}를 돌려주면 그 답으로 끝낸다.
    const hooked=state.onSpawn?.({command,argv,options,joined});
    if(hooked){
      const finish=()=>reply(hooked.out,hooked.code??0);
      if(hooked.ready)hooked.ready.then(finish);else finish();
      return child;
    }
    if(command==='powershell.exe'&&argv.includes('-EncodedCommand')){
      // 런처: 창의 PID를 한 줄 찍고, WaitForExit면 창이 닫힐 때까지(시험이 닫을 때까지) 살아 있다.
      const script=Buffer.from(argv[argv.indexOf('-EncodedCommand')+1],'base64').toString('utf16le');
      const windowPid=++pidSeq;child.pid=++pidSeq;state.consoles.push({script,env:options.env,windowPid,launcher:child,close:()=>child.emit('close',0)});
      // failConsole: 창을 띄우지 못한 런처(번호 없이 끝남). holdConsole: 다음 창 하나의 번호를 시험이 releaseConsole()을 부를 때까지 붙든다
      if(state.failConsole){setImmediate(()=>child.emit('close',1));return child;}
      const show=()=>{child.stdout.emit('data',windowPid+'\r\n');if(!/WaitForExit/.test(script))child.emit('close',0);};
      if(state.holdConsole){state.holdConsole=false;state.releaseConsole=show;return child;}
      setImmediate(show);
    }
    else if(command==='powershell.exe')reply(argv.some(a=>/GetEnvironmentVariable/.test(a))?state.freshPath:'');
    else if(command==='taskkill'){state.killed.push(argv.join(' '));reply('');}
    // holdVersion: 다음 --version 하나의 답을 시험이 releaseVersion()을 부를 때까지 붙든다(프로그램을 찾는 사이를 시험한다)
    else if(joined.includes('--version')&&state.holdVersion){state.holdVersion=false;state.releaseVersion=()=>{child.stdout.emit('data','1.0.0\n');child.emit('close',0);};}
    else if(joined.includes('--version'))reply(command.endsWith('claude.exe')?'2.1.301 (Claude Code)\n':'1.0.0\n');
    else if(command.endsWith('agy.exe')){
      // 실제 agy 1.4.4·1.4.5처럼 `--log-file` 자리에 CLI 기록을 남긴다 — 로그인돼 있으면 인증 줄(10-22 실측 모양)이 들어간다.
      if(!argv.includes('/usage'))return child;
      state.agyUsageCalls.push(argv.slice());
      const log=argv.includes('--log-file')?argv[argv.indexOf('--log-file')+1]:null;
      if(log&&state.geminiNoLogFlag){setImmediate(()=>{child.stderr.emit('data','Error: unknown flag: --log-file\n');child.emit('close',1);});return child;}
      // geminiFolders: 파일 로그인 계정 폴더(USERPROFILE)마다 따로 로그인된 계정과 /usage 답(12-01). 파일 로그인 표시가 없으면 공유 로그인을 읽는다.
      // 실제 agy처럼 파일 로그인 모드에서 그 홈에 계정이 없으면 공유 로그인으로 넘어가지 않고 미로그인이다(GPT GA12).
      const fileMode=options.env?.AGY_CLI_FORCE_FILE_TOKEN_STORAGE==='1',own=fileMode?state.geminiFolders?.[options.env.USERPROFILE]||null:null;
      const signed=fileMode?Boolean(own):state.geminiLoggedIn,mail=fileMode?own?.email:state.geminiEmail;
      if(log)fs.writeFileSync(log,'I1022 14:20:08.610133      31 server.go:1790] Language server version: 1.4.5\n'+(signed&&mail?`I1022 14:20:09.140210       1 server_oauth.go:224] applyAuthResult: email=${mail}, authMethod=consumer, quotaProject=\nI1022 14:20:09.141833       1 server_oauth.go:229] OAuth: authenticated successfully as ${mail}\n`:''));
      const out=own?own.usage:signed?state.geminiUsage||AGY_USAGE:'Error: not signed in. Run agy to sign in.\n',code=signed?0:1;
      // holdNextAgy: 다음 /usage 하나의 답을 시험이 releaseAgy()를 부를 때까지 붙든다(부른 때의 계정과 숫자로 답한다)
      if(state.holdNextAgy){state.holdNextAgy=false;state.releaseAgy=()=>{child.stdout.emit('data',out);child.emit('close',code);};return child;}
      reply(out,code);
    }
    // claudeUsageByDir: 계정 폴더마다 다른 /usage 답(종료 코드 1, usageDelay만큼 늦게).
    else if(joined.includes('/usage')&&state.claudeUsageByDir?.[options.env.CLAUDE_CONFIG_DIR]!=null)reply(state.claudeUsageByDir[options.env.CLAUDE_CONFIG_DIR],1,state.usageDelay||0);
    else if(joined.includes('/usage')&&state.claudeExpiredTimes>0){state.claudeExpiredTimes--;reply('OAuth token has expired. Please obtain a new token or refresh your existing token.\n',1);}
    else if(joined.includes('/usage')&&state.claudeUsageOverride!=null)reply(state.claudeUsageOverride);
    else if(joined.includes('/usage'))reply(state.claudeLoggedIn?USAGE:'Not logged in · Please run /login\n',state.claudeLoggedIn?0:1,state.usageDelay||0);
    // claudeAuthByDir: 계정 폴더(CLAUDE_CONFIG_DIR)마다 다른 auth status 답(없으면 아래 공통 답).
    else if(joined.includes('auth status'))reply(state.claudeAuthByDir?.[options.env.CLAUDE_CONFIG_DIR]??(state.claudeAuthOverride!=null?state.claudeAuthOverride:JSON.stringify({loggedIn:state.claudeLoggedIn,email:state.claudeEmail,subscriptionType:'max'})));
    else if(joined.includes('auth login')&&command.endsWith('claude.exe')){loginChild=child;child.pid=++pidSeq;setImmediate(()=>child.stdout.emit('data','Opening browser to sign in…\nIf the browser didn\'t open, visit: https://claude.com/cai/oauth/authorize?code=true&state=abc\nPaste code here if prompted > '));child.onInput=()=>{state.claudeLoggedIn=true;setImmediate(()=>child.emit('close',0));};}
    else if(joined.includes('app-server')){
      child.onInput=text=>{for(const line of text.split('\n').filter(Boolean)){const m=JSON.parse(line);
        const send=v=>setImmediate(()=>child.stdout.emit('data',JSON.stringify(v)+'\n'));
        if(m.method==='initialize')send({id:m.id,result:{}});
        else if(m.method==='account/read')send({id:m.id,result:state.codexNoAccountTimes>0?(state.codexNoAccountTimes--,{account:null,requiresOpenaiAuth:true}):{account:{type:'chatgpt',email:state.codexEmail||'synk@example.com',planType:'pro'},...(state.codexWorkspace?{workspaceRouting:{chatgptAccountId:state.codexWorkspace}}:{})}});
        else if(m.method==='account/rateLimits/read'&&state.codexLimitsError)send({id:m.id,error:{code:-32000,message:'rate limits unavailable'}});
        else if(m.method==='account/rateLimits/read')send({id:m.id,result:{rateLimits:state.codexEmptyLimits?{planType:'pro',primary:null,secondary:null}:{planType:'pro',primary:{usedPercent:100,windowDurationMins:10080,resetsAt:Math.floor(NOW/1000)+86400},secondary:null},...(state.codexResetCredits!==undefined?{rateLimitResetCredits:state.codexResetCredits}:{})}});}};
    }
    else if(joined.includes('auth login')&&command.endsWith('higgsfield.exe')){
      // 실제 CLI처럼 주소를 찍고, 브라우저 승인이 끝나면 그 홈에 로그인을 두고 끝난다(작업공간은 비어 있음).
      const homeDir=options.env.USERPROFILE;
      setImmediate(()=>child.stdout.emit('data','Opening browser for authentication...\nIf browser does not open, visit: https://clerk.higgsfield.ai/oauth/authorize?client_id=x&state=abc\nWaiting for approval...\n'));
      setTimeout(()=>{state.higgsHomes[homeDir]={email:state.nextHiggsEmail,workspace:null};child.emit('close',0);},10);
    }
    else if(joined.includes('workspace list'))reply(JSON.stringify([{id:'ws-member-0001',name:null,plan_type:'ultra',credits:1373.34,is_selected:false,user_role:'owner'}]));
    else if(joined.includes('workspace set')){const h=state.higgsHomes[options.env.USERPROFILE];if(h)h.workspace=argv.at(-1);reply('Selected workspace: '+argv.at(-1)+'\n',h?0:1);}
    else if(joined.includes('account status')){
      const h=state.higgsHomes[options.env.USERPROFILE];
      if(!h)reply(...(state.defaultHiggsNoWorkspace?['Error: No workspace selected.\nHint: Run: higgsfield workspace set <workspace_id>\n',1]:[JSON.stringify({credits:0.22,email:'77@example.com',subscription_plan_type:'ultra'})]));
      else if(!h.workspace)reply('Error: No workspace selected.\nHint: Run: higgsfield workspace set <workspace_id>\n',1);
      else reply(JSON.stringify({credits:1373.34,email:h.email,subscription_plan_type:'ultra'}));
    }
    else reply('',1);
    return child;
  }
  const changes=[],opened=[];
  // 「로그인 필요」 뒤 인터넷이 닿는지 보는 고정 주소는 여기서 답한다(시험은 실제 망에 나가지 않는다). 나머지는 넘겨받은 가짜로.
  const reach=new Set(['https://api.anthropic.com/','https://auth.openai.com/','https://higgsfield.ai/','https://oauth2.googleapis.com/']);
  const fakeFetch=async(url,options)=>{if(reach.has(url)){state.reachCalls.push(url);if(!state.online)throw new TypeError('fetch failed');return {ok:true,status:200};}return fetch?fetch(url,options):{ok:false,status:404,json:async()=>({})};};
  const service=createAiSubscriptions({root:path.join(root,'data'),platform:'win32',env:{PATH:npm,APPDATA:path.join(root,'appdata'),LOCALAPPDATA:path.join(root,'local'),ComSpec:'cmd.exe',CLAUDECODE:'1',CLAUDE_CONFIG_DIR:'X'},home,spawn,fetch:fakeFetch,retryDelay:0,...(secrets?{secrets}:{}),now:()=>state.clock??NOW,openExternal:async url=>opened.push(url),onChange:s=>changes.push(s),...(authLockOptions?{authLockOptions}:{})});
  return {root,service,calls,stdinWrites,changes,opened,state,get loginChild(){return loginChild;}};
}

test('선택한 Claude 계정을 조회한 단발 요청만 안전한 전송 계약에 전달하고 계정 변경 시 원문을 거절한다', async () => {
  const f=fakeSystem(), account=await f.service.useExisting('claude');
  const ask={provider:'claude',accountId:account.id,requestId:'fixture-request',text:'--help를 설명해 주세요'};
  f.state.claudeAuthOverride=JSON.stringify({loggedIn:true,apiProvider:'firstParty',authMethod:'oauth',
    email:f.state.claudeEmail,orgName:'fixture org',subscriptionType:'max'});
  let sample,dispatches=0;
  const ctx={memberId:'fixture-member',isCurrent:()=>true,
    recordObservation:(_scope,observation)=>{sample=observation;return true;},
    runFallback:()=>({route:'subscription'}),
    runSubscription:({text,proof})=>{dispatches++;assert.equal(proof.email,f.state.claudeEmail);return text;}};
  const returned=await f.service.askText(ask,ctx);
  assert.equal(returned.value,ask.text);
  assert.equal(sample.transportOk,true);
  const reads=f.calls.filter(c=>c.argv.includes('/usage')&&c.argv.includes('--safe-mode'));
  assert.ok(reads.length>0);
  assert.ok(f.calls.every(c=>!c.argv.includes(ask.text)));
  f.state.claudeAuthOverride=JSON.stringify({loggedIn:true,email:'other@example.invalid',orgName:'other',subscriptionType:'max'});
  delete ctx.runSubscription;
  const refused=await f.service.askText({...ask,requestId:'after-change'},ctx);
  assert.equal(refused.code,'SUBSCRIPTION_UNVERIFIED');
  assert.equal(sample.state,'elsewhere');
  assert.equal(dispatches,1);
});

test('선택한 Codex 작업공간을 양쪽에서 검증해 원본 창을 넘기고 Gemini는 해당 로그인 원본 그룹만 넘긴다', async () => {
  const f=fakeSystem();
  f.state.codexWorkspace='workspace-fixture';
  const scopes=[];
  for(const [service,provider] of [['gpt','openai'],['gemini','gemini']]){
    const account=await f.service.useExisting(service);
    assert.equal(account.ok,true);
    const input={provider,accountId:account.id,requestId:'read-'+provider,text:'시험용 단발 요청'};
    const result=await f.service.askText(input,{memberId:'fixture-member',isCurrent:()=>true,
      recordObservation:(_scope,observed)=>{scopes.push(observed);return true;},
      runFallback:()=>({route:'blocked',reason:'daily_budget'})});
    assert.deepEqual(result,{ok:false,code:'daily_budget'});
  }
  assert.equal(scopes[0].transportOk,true);
  assert.equal(scopes[0].codexSnapshot.primary.usedPercent,100);
  assert.equal(scopes[1].transportOk,true);
  assert.deepEqual(scopes[1].geminiGroups.map(g=>g.name),['Gemini Models']);
  assert.equal(scopes[1].geminiGroups[0].buckets[0].remaining_fraction,0.64);
});

test('finds the official tools, reads existing logins and keeps tokens out of the snapshot',async()=>{
  const f=fakeSystem();
  const snap=await f.service.snapshot();
  assert.deepEqual(Object.fromEntries(Object.entries(snap.tools).map(([k,v])=>[k,v.installed])),{claude:true,gpt:true,higgsfield:true,gemini:true,typecast:true});
  assert.equal(snap.tools.typecast.api,true);
  const claude=await f.service.useExisting('claude');assert.equal(claude.ok,true);
  const gpt=await f.service.useExisting('gpt');assert.equal(gpt.ok,true);
  const higgs=await f.service.useExisting('higgsfield');assert.equal(higgs.ok,true);
  // Max 등급은 공식 출력에 없어 Claude Code 설정 파일(.claude.json, 토큰 없음)의 등급 칸에서 읽는다.
  fs.writeFileSync(path.join(f.root,'home','.claude.json'),JSON.stringify({oauthAccount:{emailAddress:'member@example.com',organizationRateLimitTier:'default_claude_max_20x',userRateLimitTier:null}}));
  const firstChange=f.changes.length;
  const after=await f.service.check();
  // 확인을 시작하는 첫 알림부터 「확인 중」이어야 화면이 잠깐 끝난 것처럼 보이지 않는다.
  assert.equal(f.changes[firstChange].checking,true);
  // 돌려받는 결과는 확인이 끝난 상태이고 마지막 알림보다 번호가 크다. 늦게 도착해도 화면이 「확인 중」으로 돌아가지 않는다.
  assert.equal(after.checking,false);assert.equal(f.changes.at(-1).checking,false);assert.ok(after.seq>f.changes.at(-1).seq);
  assert.ok(f.changes.every((s,i)=>i===0||s.seq>f.changes[i-1].seq));
  // 확인 중 알림은 읽은 줄 수를 함께 보낸다(화면의 「읽는 중이에요… 2/3」). 끝나면 비운다.
  const during=f.changes.slice(firstChange).filter(s=>s.checking).map(s=>`${s.progress?.done}/${s.progress?.total}`);
  assert.deepEqual([during[0],during.at(-1)],['0/3','3/3']);assert.equal(after.progress,null);
  const by=Object.fromEntries(after.rows.map(r=>[r.service,r]));
  assert.equal(by.claude.plan,'max_20x');
  assert.equal(by.claude.email,'member@example.com');assert.equal(by.claude.live.weekly.usedPercent,31);assert.equal(by.claude.resetDay,4);assert.equal(by.claude.resetHour,10);
  assert.equal(by.gpt.email,'synk@example.com');assert.equal(by.gpt.live.weekly.usedPercent,100);assert.equal(by.gpt.usedUpAt,NOW);
  assert.equal(by.higgsfield.credits,0.22);assert.equal(by.higgsfield.plan,'ultra');
  assert.equal(after.check.total,3);assert.equal(after.check.ok,3);
  // 자식 프로세스에는 개발 세션의 Claude 변수가 새지 않고, 기본 로그인은 기본 폴더를 쓴다.
  const usageCall=f.calls.find(c=>c.argv.includes('/usage'));
  assert.equal(usageCall.options.env.CLAUDECODE,undefined);assert.equal(usageCall.options.env.CLAUDE_CONFIG_DIR,undefined);assert.equal(usageCall.options.shell,false);
  // 남은 양 읽기는 전용 폴더(AiSubscriptions 자리의 run)에서 돈다. 솔리오 사무실이 이 세션을 직원으로 세우지 않는다.
  assert.equal(usageCall.options.cwd,path.join(f.root,'data','run'));assert.ok(fs.statSync(usageCall.options.cwd).isDirectory());
  assert.ok(!JSON.stringify(after).includes('Token'));
  // 저장 파일도 다시 읽힌다.
  const reread=createAiSubscriptions({root:path.join(f.root,'data'),platform:'win32',env:{},home:path.join(f.root,'home'),spawn:()=>{throw new Error('no spawn');},now:()=>NOW});
  assert.equal((await reread.save({settings:{usdKrw:1380}})).rows.length,3);
});

test('a missing or odd Claude config keeps the Max plan without a tier',async()=>{
  const f=fakeSystem();
  await f.service.useExisting('claude');
  const plan=async()=>(await f.service.check()).rows.find(r=>r.service==='claude').plan;
  assert.equal(await plan(),'max');
  fs.writeFileSync(path.join(f.root,'home','.claude.json'),'{not json');assert.equal(await plan(),'max');
  fs.writeFileSync(path.join(f.root,'home','.claude.json'),JSON.stringify({oauthAccount:{organizationRateLimitTier:'default_claude_max_5x'}}));assert.equal(await plan(),'max_5x');
  // 알던 등급은 한 번 못 읽었다고 지우지 않는다(사용 기록의 무게가 흔들리지 않게). 다른 요금제로 바뀌면 따른다.
  fs.writeFileSync(path.join(f.root,'home','.claude.json'),'{not json');assert.equal(await plan(),'max_5x');
  f.state.claudeAuthOverride=JSON.stringify({loggedIn:true,email:f.state.claudeEmail,subscriptionType:'pro'});assert.equal(await plan(),'pro');
});

test('a second check while one runs shares it and also gets the finished board',async()=>{
  const f=fakeSystem();
  await f.service.useExisting('claude');
  const usage=()=>f.calls.filter(c=>c.argv.includes('/usage')).length,before=usage();
  const [a,b]=await Promise.all([f.service.check(),f.service.check()]);
  assert.equal(usage(),before+1);
  assert.equal(a.checking,false);assert.equal(b.checking,false);assert.equal(b.check.total,1);
});

test('signs in a new Claude account in its own folder with the code typed into the app',async()=>{
  const f=fakeSystem({claudeLoggedIn:false});
  assert.deepEqual(await f.service.startLogin('claude',{email:'bad email'}),{ok:false,code:'INVALID_EMAIL'});
  const started=await f.service.startLogin('claude',{email:'member@example.com'});assert.equal(started.ok,true);
  const loginCall=f.calls.find(c=>c.argv.includes('login'));
  assert.deepEqual(loginCall.argv,['auth','login','--email','member@example.com']);
  const folder=loginCall.options.env.CLAUDE_CONFIG_DIR;assert.match(path.basename(folder),/^claude-[a-z0-9]{8}$/);assert.ok(fs.existsSync(folder));
  await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));
  const waiting=f.changes.at(-1).login;assert.equal(waiting.stage,'browser');assert.equal(waiting.needsCode,true);assert.match(waiting.url,/^https:\/\/claude\.com\//);
  assert.deepEqual(f.service.submitCode(started.id,'has space'),{ok:false,code:'INVALID_CODE'});
  assert.deepEqual(f.service.submitCode(started.id,'abcDEF123456#state'),{ok:true});
  assert.equal(f.stdinWrites.at(-1),'abcDEF123456#state\n');
  for(let i=0;i<40&&f.changes.at(-1)?.login?.stage!=='done';i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(f.changes.at(-1).login.stage,'done');
  const snap=await f.service.snapshot();const row=snap.rows.find(r=>r.service==='claude');
  assert.equal(row.email,'member@example.com');assert.equal(row.folder,true);
});

test('cancelled logins leave no empty account folder behind',async()=>{
  const f=fakeSystem({claudeLoggedIn:false});
  const started=await f.service.startLogin('claude');
  const folder=f.calls.find(c=>c.argv.includes('login')).options.env.CLAUDE_CONFIG_DIR;
  assert.deepEqual(f.service.cancelLogin(started.id),{ok:true});
  assert.equal(fs.existsSync(folder),false);
  assert.equal(f.changes.at(-1).login.stage,'cancelled');
  // npm 설치본(cmd → node)이어도 실제 CLI가 남지 않게 프로세스 묶음째 끈다.
  for(let i=0;i<20&&!f.state.killed.length;i++)await new Promise(r=>setImmediate(r));
  assert.deepEqual(f.state.killed,[`/PID ${f.loginChild.pid} /T /F`]);
});

// 코드를 기다리는 Claude 로그인까지 간다.
async function codeWaiting(email='member@example.com'){
  const f=fakeSystem({claudeLoggedIn:false});
  const started=await f.service.startLogin('claude',{email});
  for(let i=0;i<20&&!f.changes.at(-1)?.login?.needsCode;i++)await new Promise(r=>setImmediate(r));
  assert.equal(f.changes.at(-1).login.needsCode,true);
  return {f,started,child:f.loginChild,folder:f.calls.find(c=>c.argv.includes('login')).options.env.CLAUDE_CONFIG_DIR};
}
const stillWaiting=async({f,started,folder})=>{
  const {login}=await f.service.snapshot();
  assert.deepEqual([login.id,login.stage,login.needsCode,login.console],[started.id,'browser',true,false]);
  assert.equal(fs.existsSync(folder),true);assert.deepEqual(f.state.killed,[]);assert.equal(f.state.consoles.length,0);
};

test('the black window replaces a Claude login waiting for its code, without a cancelled step in between',async()=>{
  const w=await codeWaiting(),{f}=w,before=f.changes.length;
  const next=await f.service.startLogin('claude',{email:'Member@Example.com',console:true});
  assert.equal(next.ok,true);assert.notEqual(next.id,w.started.id);
  for(let i=0;i<20&&!f.state.killed.length;i++)await new Promise(r=>setImmediate(r));
  assert.deepEqual(f.state.killed,[`/PID ${w.child.pid} /T /F`]);
  assert.equal(fs.existsSync(w.folder),false);assert.equal(f.state.consoles.length,1);
  // 바뀐 프로그램이 늦게 낸 출력 · 오류 · 종료는 새 로그인을 건드리지 않는다.
  w.child.stdout.emit('data','EADDRINUSE https://claude.com/cai/oauth/authorize?code=late');w.child.emit('error',new Error('late'));w.child.emit('close',1);
  await new Promise(r=>setImmediate(r));
  const after=f.changes.slice(before).map(s=>s.login);
  assert.ok(after.length>0);assert.ok(after.every(l=>l.id===next.id&&l.stage==='console'),JSON.stringify(after));
  const {login}=await f.service.snapshot();assert.deepEqual([login.id,login.stage,login.console,login.url],[next.id,'console',true,null]);
  // 이미 검은 창이면 다시 바꾸지 않는다.
  assert.deepEqual(await f.service.startLogin('claude',{email:'member@example.com',console:true}),{ok:false,code:'LOGIN_BUSY'});
  assert.deepEqual(f.service.cancelLogin(next.id),{ok:true});
});

test('a login waiting for its code stays busy for another e-mail, another service, and a second browser login',async()=>{
  const w=await codeWaiting(),{f}=w,busy={ok:false,code:'LOGIN_BUSY'};
  assert.deepEqual(await f.service.startLogin('claude',{email:'other@example.com',console:true}),busy);
  assert.deepEqual(await f.service.startLogin('claude',{console:true}),busy);
  assert.deepEqual(await f.service.startLogin('gpt',{console:true}),busy);
  assert.deepEqual(await f.service.startLogin('gemini'),busy);
  assert.deepEqual(await f.service.startLogin('claude',{email:'member@example.com'}),busy);
  await stillWaiting(w);
  assert.deepEqual(f.service.cancelLogin(w.started.id),{ok:true});
});

test('a code sent before or during the request keeps its login',async()=>{
  const sent=await codeWaiting();sent.child.onInput=null;
  const again=()=>sent.f.service.startLogin('claude',{email:'member@example.com',console:true});
  // 검은 창을 누른 뒤 프로그램을 찾는 사이에 코드가 들어갔다.
  const racing=again();
  assert.deepEqual(sent.f.service.submitCode(sent.started.id,'abcDEF123456#state'),{ok:true});
  assert.deepEqual(await racing,{ok:false,code:'LOGIN_BUSY'});
  assert.deepEqual(await again(),{ok:false,code:'LOGIN_BUSY'});
  const {login}=await sent.f.service.snapshot();assert.deepEqual([login.id,login.stage],[sent.started.id,'verifying']);
  assert.deepEqual(sent.f.state.killed,[]);assert.equal(sent.f.state.consoles.length,0);
  sent.f.service.cancelLogin(sent.started.id);
});

test('a black window request that fails its checks leaves the waiting login alive',async()=>{
  // 같은 메일이라야 바꿀 수 있으므로, 메일 확인만 떨어지는 요청은 앞뒤 공백이 붙은 같은 메일이다.
  const bad=await codeWaiting();
  assert.deepEqual(await bad.f.service.startLogin('claude',{email:' member@example.com',console:true}),{ok:false,code:'INVALID_EMAIL'});
  await stillWaiting(bad);bad.f.service.cancelLogin(bad.started.id);
  const gone=await codeWaiting();
  fs.rmSync(path.join(gone.f.root,'home','.local','bin','claude.exe'));
  await gone.f.service.snapshot({refreshTools:true});
  assert.deepEqual(await gone.f.service.startLogin('claude',{email:'member@example.com',console:true}),{ok:false,code:'TOOL_MISSING'});
  await stillWaiting(gone);gone.f.service.cancelLogin(gone.started.id);
});

test('cancelling while the sign-in is being verified adds no row',async()=>{
  const f=fakeSystem({claudeLoggedIn:false});
  const started=await f.service.startLogin('claude');
  const folder=f.calls.find(c=>c.argv.includes('login')).options.env.CLAUDE_CONFIG_DIR;
  await new Promise(r=>setImmediate(r));
  f.service.submitCode(started.id,'abcDEF123456#state');
  await new Promise(r=>setImmediate(r));
  // 로그인 프로그램은 끝났고, 본체가 계정을 확인하는 중이다.
  assert.equal(f.changes.at(-1).login.message,'연결을 확인하고 있습니다.');
  assert.deepEqual(f.service.cancelLogin(started.id),{ok:true});
  for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));
  const snap=await f.service.snapshot();
  assert.equal(snap.login.stage,'cancelled');assert.equal(snap.rows.length,0);assert.equal(fs.existsSync(folder),false);
});

test('manual subscriptions keep only validated fields',async()=>{
  const f=fakeSystem();
  let snap=await f.service.save({add:{label:'Suno',kind:'credit',price:30,currency:'USD',billDay:40,credits:2350,note:'x'.repeat(300)}});
  const row=snap.rows.find(r=>r.label==='Suno');
  assert.equal(row.source,'manual');assert.equal(row.kind,'credit');assert.equal(row.price,30);assert.equal(row.currency,'USD');assert.equal(row.billDay,null);assert.equal(row.note.length,120);
  snap=await f.service.save({row:{id:row.id,billDay:3,credits:100,folder:'../../etc',source:'auto'}});
  const updated=snap.rows.find(r=>r.id===row.id);assert.equal(updated.billDay,3);assert.equal(updated.credits,100);assert.equal(updated.source,'manual');assert.equal(updated.folder,false);
  snap=await f.service.save({remove:row.id});assert.equal(snap.rows.some(r=>r.id===row.id),false);
  assert.deepEqual(await f.service.save(null),{ok:false,code:'INVALID_REQUEST'});
});

test('help links and installers are fixed lists',async()=>{
  const f=fakeSystem();
  assert.deepEqual(await f.service.openHelp('https://evil.example'),{ok:false,code:'UNKNOWN_LINK'});
  assert.deepEqual(await f.service.openHelp('node'),{ok:true});assert.equal(f.opened.at(-1),'https://nodejs.org/ko/download');
  assert.deepEqual(await f.service.openInstaller('calc'),{ok:false,code:'UNKNOWN_SERVICE'});
  assert.deepEqual(await f.service.openInstaller('constructor'),{ok:false,code:'UNKNOWN_SERVICE'});
  assert.deepEqual(await f.service.openInstaller('claude'),{ok:true});
  // 설치 창은 숨긴 런처가 Start-Process로 새로 띄운다. detached로 띄우면 콘솔이 없어 설치 스크립트가 한 줄도 돌지 않는다.
  const launcher=f.state.consoles.at(-1);
  assert.match(launcher.script,/^\$p=Start-Process -FilePath 'powershell\.exe' -ArgumentList '-NoExit','-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','[A-Za-z0-9+/=]+' -PassThru;/);
  const inner=Buffer.from(/'-EncodedCommand','([A-Za-z0-9+/=]+)'/.exec(launcher.script)[1],'base64').toString('utf16le');
  assert.match(inner,/^irm https:\/\/claude\.ai\/install\.ps1 \| iex;/);assert.match(inner,/「다시 확인」/);
  assert.ok(!f.calls.some(c=>c.options?.detached));assert.ok(f.calls.every(c=>c.options?.shell!==true));
});

test('tools installed while the app stays open are found on the next re-check',async()=>{
  const f=fakeSystem({withNpm:false});
  assert.deepEqual(await f.service.openInstaller('higgsfield'),{ok:false,code:'NODE_REQUIRED'});
  // 앱을 켠 채 Node.js를 설치해 시스템 PATH에 새 폴더가 생겼다.
  const nodeDir=path.join(f.root,'nodejs');fs.mkdirSync(nodeDir);fs.writeFileSync(path.join(nodeDir,'npm.cmd'),'');
  f.state.freshPath=nodeDir;
  assert.deepEqual(await f.service.openInstaller('higgsfield'),{ok:true});
  assert.equal(f.state.consoles.at(-1).env.PATH.split(';')[0],nodeDir);
});

test('a sign-in approved in the browser with a different account is reported, not hidden',async()=>{
  const f=fakeSystem({claudeLoggedIn:false});
  const started=await f.service.startLogin('claude',{email:'other@example.com'});
  await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));
  f.service.submitCode(started.id,'abcDEF123456#state');
  for(let i=0;i<40&&!['done','error'].includes(f.changes.at(-1)?.login?.stage);i++)await new Promise(r=>setTimeout(r,5));
  const last=f.changes.at(-1).login;
  assert.equal(last.stage,'error');assert.match(last.message,/other@example.com 대신 브라우저에 로그인되어 있던 member@example.com/);
  // 메일 주소 뒤에는 받침에 따라 갈리는 조사를 바로 붙이지 않고 「계정」을 붙인다(검수 D1)
  assert.match(last.message,/other@example\.com 계정을 연결하려면/);
  const snap=await f.service.snapshot();assert.equal(snap.rows.filter(r=>r.email==='member@example.com').length,1);
});

test('a Claude login keeps its official time limit, says plainly when it ends, and can be renewed before it ends',async()=>{
  // 11-16 이 PC: Claude Code 로그인은 4주쯤 뒤 서버가 끝내고(loginEnded time_limit), 공식 auth status가 loginExpiresAt으로 기한을 알려 준다.
  const f=fakeSystem({claudeLoggedIn:false});
  const first='2026-11-29T15:56:43.000Z',second='2026-12-27T03:00:00.000Z';
  const auth=until=>JSON.stringify({loggedIn:true,email:f.state.claudeEmail,subscriptionType:'max',loginExpiresAt:until});
  const login=async(email,replace)=>{
    const started=await f.service.startLogin('claude',{email,replace});assert.equal(started.ok,true);
    const folder=f.calls.filter(c=>c.argv.includes('login')).at(-1).options.env.CLAUDE_CONFIG_DIR;
    await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));
    f.service.submitCode(started.id,'abcDEF123456#state');
    for(let i=0;i<40&&!['done','error'].includes(f.changes.at(-1)?.login?.stage);i++)await new Promise(r=>setTimeout(r,5));
    return {folder,last:f.changes.at(-1).login};
  };
  f.state.claudeAuthOverride=auth(first);
  const one=await login('member@example.com');assert.equal(one.last.stage,'done');
  let row=(await f.service.check()).rows.find(r=>r.service==='claude');
  assert.equal(row.state,'ok');assert.equal(row.loginUntil,Date.parse(first));
  // auth status를 못 읽은 회차는 알던 기한을 지우지 않는다.
  f.state.claudeAuthOverride='garbled';
  row=(await f.service.check()).rows.find(r=>r.service==='claude');
  assert.equal(row.state,'ok');assert.equal(row.loginUntil,Date.parse(first));
  // 기한 전에 그 줄의 「다시 로그인」으로 같은 계정에 로그인하면 「이미 연결된 계정」으로 막지 않고 그 줄을 새 폴더로 옮겨 새 기한을 받는다.
  f.state.claudeAuthOverride=auth(second);
  const two=await login('member@example.com',row.id);
  assert.equal(two.last.stage,'done');assert.notEqual(two.folder,one.folder);
  let rows=(await f.service.check()).rows.filter(r=>r.service==='claude');
  assert.equal(rows.length,1);assert.equal(rows[0].loginUntil,Date.parse(second));
  assert.equal(fs.existsSync(one.folder),false);assert.ok(fs.existsSync(two.folder));
  // 메일 없이 「새 계정 연결」로 들어왔다가 같은 계정이 붙으면 예전처럼 겹쳐 넣지 않고 알린다.
  const three=await login(undefined);
  assert.equal(three.last.stage,'error');assert.match(three.last.message,/이미 연결된 member@example.com/);
  assert.equal(fs.existsSync(three.folder),false);
  // 기한이 끝나면 /usage가 그렇게 말하고(Claude Code 2.1.323 실제 글), 줄은 「로그인 기한이 끝났어요」로 다시 로그인을 부른다.
  f.state.claudeUsageOverride='Failed to authenticate: this login reached its time limit and cannot be renewed. Run `claude auth login` to sign in again, or use `claude setup-token` and set CLAUDE_CODE_OAUTH_TOKEN for unattended jobs\n';
  f.state.claudeAuthOverride=JSON.stringify({loggedIn:false,authMethod:'none',loginExpiresAt:null});
  rows=(await f.service.check()).rows.filter(r=>r.service==='claude');
  assert.equal(rows[0].state,'needs-login');assert.match(rows[0].stateMessage,/^Claude 로그인 기한이 끝났습니다\./);
  assert.equal(rows[0].loginUntil,Date.parse(second));
  // 기한이 지났는데 auth status는 아직 loggedIn이고 /usage가 경고만 붙이고 숫자를 비우면(12-02 실제 글) 「읽지 못했다」가 아니라 다시 로그인을 부른다.
  f.state.claudeUsageOverride='Warning: this sign-in may have ended between 2026-11-28 and 2026-12-01. If requests are refused, run claude auth login, or use claude setup-token for unattended jobs.\nYou are currently using your subscription to power your Claude Code usage\n\nWhat\'s contributing to your usage?\n';
  f.state.claudeAuthOverride=auth(second);
  rows=(await f.service.check()).rows.filter(r=>r.service==='claude');
  assert.equal(rows[0].state,'needs-login');assert.match(rows[0].stateMessage,/^Claude 로그인 기한이 끝났습니다\./);
});

test('a renewal that lands while a full check is reading the old folder keeps the new login, and the default login never stamps its limit on a foldered row',async()=>{
  // Fable F3 · F4(claude-login-limit-20261116).
  const f=fakeSystem({claudeLoggedIn:false});
  const first='2026-11-29T15:56:43.000Z',second='2026-12-27T03:00:00.000Z',third='2027-01-05T00:00:00.000Z';
  const auth=until=>JSON.stringify({loggedIn:true,email:f.state.claudeEmail,subscriptionType:'max',loginExpiresAt:until});
  const login=async(email,replace)=>{
    const started=await f.service.startLogin('claude',{email,replace});assert.equal(started.ok,true);
    const folder=f.calls.filter(c=>c.argv.includes('login')).at(-1).options.env.CLAUDE_CONFIG_DIR;
    await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));
    assert.equal(f.service.submitCode(started.id,'abcDEF123456#state').ok,true);
    if(replace){
      assert.equal(f.changes.at(-1).login.stage,'verifying');
      oldRead.resolve();
    }
    await waitFor(()=>f.changes.at(-1)?.login?.id===started.id&&['done','error'].includes(f.changes.at(-1).login.stage),2500);
    assert.equal(f.changes.at(-1).login.id,started.id);
    return {folder,last:f.changes.at(-1).login};
  };
  f.state.claudeAuthOverride=auth(first);
  const one=await login('member@example.com');assert.equal(one.last.stage,'done');
  const renewId=(await f.service.check()).rows.find(r=>r.service==='claude').id;
  // 이전 폴더를 읽기 시작한 뒤 갱신을 요청한다. 새 인증이 진행 중일 때만 이전 읽기를 끝낸다.
  const oldRead=Promise.withResolvers();
  let reading=false;
  f.state.onSpawn=({argv,options})=>{
    if(argv.includes('/usage')&&options.env.CLAUDE_CONFIG_DIR===one.folder){
      reading=true;
      return {ready:oldRead.promise,out:'Error: ENOENT: no such file or directory\n',code:1};
    }
  };
  f.state.claudeAuthByDir={[one.folder]:JSON.stringify({loggedIn:false,authMethod:'none'})};
  f.state.claudeAuthOverride=auth(second);
  const running=f.service.check();
  let two;
  try{
    await waitFor(()=>reading,2500);
    assert.ok(reading);
    two=await login('member@example.com',renewId);
    assert.equal(two.last.stage,'done');
  }finally{
    oldRead.resolve();
    await running;
    f.state.onSpawn=null;
  }
  let row;
  for(let i=0;i<80;i++){const snap=await f.service.snapshot();row=snap.rows.find(r=>r.service==='claude');if(!snap.checking&&row.loginUntil===Date.parse(second))break;await new Promise(r=>setTimeout(r,10));}
  assert.equal(row.loginUntil,Date.parse(second));assert.equal(row.state,'ok');
  // 「이 PC의 기존 로그인 쓰기」가 같은 계정을 찾으면 자기 폴더로 읽는 줄에 기본 로그인의 기한을 적지 않는다(그 회차에 폴더의 auth status를 못 읽어도).
  f.state.claudeAuthByDir={[two.folder]:'garbled'};f.state.claudeAuthOverride=auth(third);
  assert.equal((await f.service.useExisting('claude')).ok,true);
  row=(await f.service.snapshot()).rows.find(r=>r.service==='claude');
  assert.equal(row.loginUntil,Date.parse(second));assert.equal(row.folder,true);
});

test('Gemini reads the Antigravity quota from the app data folder and signs in through a console window',async t=>{
  const f=fakeSystem({geminiLoggedIn:false});
  t.mock.timers.enable({apis:['setTimeout']});
  assert.deepEqual(await f.service.useExisting('gemini'),{ok:false,code:'NOT_LOGGED_IN'});
  assert.deepEqual(await f.service.startLogin('gemini',{email:'member@example.com'}),{ok:false,code:'INVALID_EMAIL'});
  const started=await f.service.startLogin('gemini');assert.equal(started.ok,true);
  // agy는 로그인 명령이 없어 인자 없이 검은 창으로 켠다. 창은 숨긴 런처가 Start-Process로 띄우고(창이 닫힐 때까지 기다림),
  // 실행 폴더는 이 혜택의 데이터 폴더다.
  const win=f.state.consoles.at(-1),re=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  assert.match(win.script,new RegExp(`^\\$p=Start-Process -FilePath '${re(path.join(f.root,'local','agy','bin','agy.exe'))}' -WorkingDirectory '${re(path.join(f.root,'data'))}' -PassThru;`));
  assert.match(win.script,/\$p\.WaitForExit\(\)$/);assert.ok(!f.calls.some(c=>c.options?.detached));
  assert.equal(f.changes.at(-1).login.stage,'console');assert.equal(f.changes.at(-1).login.console,true);
  f.state.geminiLoggedIn=true;
  t.mock.timers.tick(6000);
  for(let i=0;i<60&&f.changes.at(-1)?.login?.stage!=='done';i++)await new Promise(r=>setImmediate(r));
  assert.equal(f.changes.at(-1).login.stage,'done');
  const snap=await f.service.check();
  const row=snap.rows.find(r=>r.service==='gemini');
  // 계정 메일은 agy가 그 실행의 CLI 기록에 남긴 인증 줄에서 읽는다(10-22).
  assert.equal(row.state,'ok');assert.equal(row.email,'ultra@example.com');assert.equal(row.folder,false);
  assert.equal(row.live.weekly.usedPercent,36);assert.equal(row.live.session.usedPercent,90);assert.equal(row.live.models[0].name,'Claude와 GPT 모델');
  const usageCall=f.calls.find(c=>c.command.endsWith('agy.exe')&&c.argv.includes('/usage'));
  assert.deepEqual(usageCall.argv.slice(0,5),['-p','/usage','--output-format','json','--log-file']);assert.equal(usageCall.options.cwd,path.join(f.root,'data'));assert.equal(usageCall.options.shell,false);
  // 기록은 이 혜택 데이터 폴더 안에 읽기마다 새 이름으로 만들고, 읽은 뒤 바로 지운다.
  assert.equal(path.dirname(usageCall.argv[5]),path.join(f.root,'data'));assert.match(path.basename(usageCall.argv[5]),/^agy-[a-z0-9]{8}\.log$/);
  assert.deepEqual(fs.readdirSync(path.join(f.root,'data')).filter(n=>n.endsWith('.log')),[]);
});

/* ---------- Gemini 계정별 줄(10-22): agy는 한 번에 한 계정, 읽은 값은 그 메일의 줄에만 ---------- */
// remaining: Gemini 묶음 주간 남은 비율.
const agyUsage=remaining=>JSON.stringify({status:'SUCCESS',usage:{total_tokens:0},command:{name:'usage',data:{groups:[{name:'Gemini Models',buckets:[{window:'weekly',remaining_fraction:remaining,reset_time:'2026-10-24T03:06:00Z'},{window:'5h',remaining_fraction:1,reset_time:'2026-10-17T08:41:00Z'}]}]}}});
const geminiRows=snap=>snap.rows.filter(r=>r.service==='gemini');
// 연결 뒤 저절로 도는 확인이 끝날 때까지 기다린다. 끝나기 전에 시험을 마치면 그 확인이 다음 시험의 가짜 시계에서
// 자기 타이머 번호로 clearTimeout을 불러, 번호가 겹친 다음 시험의 타이머를 지운다(10-22 실측: 기다리기 첫 확인이 울리지 않음).
const settleChecks=async service=>{for(let i=0;i<400&&(await service.snapshot()).checking;i++)await new Promise(r=>setImmediate(r));};

test('Gemini rows split by the signed-in account: an old row takes the first mail, a new mail gets its own row, the other keeps its last value',async()=>{
  const f=fakeSystem();
  // 새 판 전의 Gemini 줄: 메일이 비어 있고 지난 값이 있다.
  writeBoard(f,[{id:'r-gem00001',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',stateAt:NOW-3600e3,live:{readAt:NOW-3600e3,weekly:{usedPercent:20,resetsAt:Date.parse('2026-10-24T03:06:00Z')},session:null,models:[]}},
    {id:'r-cla00001',service:'claude',source:'auto',label:'Claude',kind:'weekly',state:'ok'}]);
  f.state.geminiEmail='77yuhbs@example.com';f.state.geminiUsage=agyUsage(0.18);
  let snap=await f.service.check();
  // 옛 줄이 그 메일을 받고 값이 들어간다. 「지금 확인」 한 번에 agy /usage는 한 번이다.
  assert.equal(geminiRows(snap).length,1);
  let main=snap.rows.find(r=>r.id==='r-gem00001');
  assert.equal(main.email,'77yuhbs@example.com');assert.equal(main.state,'ok');assert.equal(main.live.weekly.usedPercent,82);
  assert.equal(f.state.agyUsageCalls.length,1);
  // 유호님이 agy를 둘째 계정으로 바꿨다: 처음 보는 메일이라 자동 줄이 새로 생기고, 앞 계정 줄은 마지막 값을 지킨 채 「다른 계정 로그인」이다.
  f.state.geminiEmail='unmet25@example.com';f.state.geminiUsage=agyUsage(0.95);
  snap=await f.service.check();
  assert.equal(f.state.agyUsageCalls.length,2);
  assert.equal(geminiRows(snap).length,2);
  const family=geminiRows(snap).find(r=>r.email==='unmet25@example.com');
  assert.equal(family.source,'auto');assert.equal(family.state,'ok');assert.equal(family.live.weekly.usedPercent,5);assert.match(family.id,/^r-[a-z0-9]{8}$/);
  main=snap.rows.find(r=>r.id==='r-gem00001');
  assert.equal(main.state,'elsewhere');assert.equal(main.stateMessage,'지금 이 PC의 Antigravity에는 다른 계정이 로그인되어 있습니다.');
  assert.equal(main.live.weekly.usedPercent,82);assert.equal(main.email,'77yuhbs@example.com');
  // 읽을 수 없는 게 맞는 줄은 「못 읽음」으로 세지 않는다(제목 아래 「n개 못 읽음」이 늘 뜨지 않게).
  assert.deepEqual([snap.check.total,snap.check.ok],[2,2]);
  // 다시 본 계정으로 돌아오면 그 줄에 이어서 넣고, 둘째 계정 줄이 마지막 값(5%)을 지킨다.
  f.state.geminiEmail='77yuhbs@example.com';f.state.geminiUsage=agyUsage(0.4);
  snap=await f.service.check();
  assert.equal(geminiRows(snap).length,2);
  assert.deepEqual(geminiRows(snap).map(r=>[r.email,r.state,r.live.weekly.usedPercent]),[['77yuhbs@example.com','ok',60],['unmet25@example.com','elsewhere',5]]);
  // 기록에는 읽은 계정의 줄만 남는다(앞 계정의 마지막 값이 다른 계정 숫자로 섞이지 않는다).
  const samples=fs.readFileSync(path.join(f.root,'data','history.jsonl'),'utf8').trim().split('\n').map(l=>JSON.parse(l)).filter(s=>s.s==='gemini');
  assert.deepEqual(samples.map(s=>[s.id===family.id?'family':s.id,s.w]),[['r-gem00001',82],['family',5],['r-gem00001',60]]);
  // 한 계정만 다시 읽어도(다른 계정 줄의 「다시 읽기」 등) agy는 한 번 불러 Gemini 줄 전부에 나눈다.
  const claudeBefore=f.calls.length;
  snap=await f.service.check({ids:[family.id]});
  assert.equal(f.state.agyUsageCalls.length,4);
  // 한 줄만 읽을 때 다른 공급자는 부르지 않는다(GPT solio-subs-agy-be-20261126 A11 — 앞 시험은 배열을 넘겨 전체 확인이 돌았다)
  assert.equal(f.calls.slice(claudeBefore).filter(c=>c.argv.includes('/usage')&&!/agy/i.test(c.command)).length,0);
  assert.deepEqual(geminiRows(snap).map(r=>r.state),['ok','elsewhere']);
  assert.deepEqual(fs.readdirSync(path.join(f.root,'data')).filter(n=>n.endsWith('.log')),[]);
});

test('a Gemini row with its own account folder is read through that folder\'s file login, apart from the shared login (12-01 unmet23)',async()=>{
  const f=fakeSystem();
  const dir=path.join(f.root,'data','accounts','gemini-ab12cd34'),cred=path.join(dir,'.gemini','antigravity-cli','antigravity-oauth-token');
  fs.mkdirSync(path.dirname(cred),{recursive:true});fs.writeFileSync(cred,'x');
  writeBoard(f,[{id:'r-gem00001',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',email:'77yuhbs@example.com'},
    {id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'elsewhere',folder:'gemini-ab12cd34',email:'unmet23@example.com'}]);
  f.state.geminiEmail='77yuhbs@example.com';f.state.geminiUsage=agyUsage(0.18);
  f.state.geminiFolders={[dir]:{email:'unmet23@example.com',usage:agyUsage(0.9)}};
  let snap=await f.service.check();
  // 두 계정을 따로 읽는다: 공유 로그인 한 번, 계정 폴더 한 번. 폴더 줄은 「다른 계정 로그인 중」이 아니라 제 값을 받는다.
  assert.equal(f.state.agyUsageCalls.length,2);
  const byId=id=>snap.rows.find(r=>r.id===id);
  assert.equal(byId('r-gem00001').state,'ok');assert.equal(byId('r-gem00001').live.weekly.usedPercent,82);
  assert.equal(byId('r-gem00002').state,'ok');assert.equal(byId('r-gem00002').live.weekly.usedPercent,10);
  assert.equal(geminiRows(snap).length,2);
  const folderCall=f.calls.find(c=>/agy/i.test(c.command)&&c.argv.includes('/usage')&&c.options.env?.USERPROFILE===dir);
  assert.ok(folderCall);assert.equal(folderCall.options.env.AGY_CLI_FORCE_FILE_TOKEN_STORAGE,'1');assert.equal(folderCall.options.env.HOME,dir);
  // 공유 로그인 쪽 읽기는 파일 로그인 표시를 달지 않는다(77yuhbs의 Windows 자격 증명 로그인을 그대로 쓴다).
  assert.ok(f.calls.some(c=>/agy/i.test(c.command)&&c.argv.includes('/usage')&&c.options.env?.AGY_CLI_FORCE_FILE_TOKEN_STORAGE===undefined));
  // 공유 로그인이 그 폴더 계정으로 바뀌어도 같은 계정의 줄을 하나 더 만들지 않는다.
  f.state.geminiEmail='unmet23@example.com';
  snap=await f.service.check();
  assert.equal(geminiRows(snap).length,2);
  // 로그인 파일이 사라진 폴더는 agy를 띄우지 않는다(로그인되지 않은 agy는 print 모드에서도 브라우저 로그인 창을 연다).
  fs.rmSync(cred);f.state.geminiEmail='77yuhbs@example.com';
  const before=f.state.agyUsageCalls.length;
  snap=await f.service.check();
  assert.equal(f.state.agyUsageCalls.length,before+1);
  assert.notEqual(byId('r-gem00002').state,'ok');assert.notEqual(snap.rows.find(r=>r.id==='r-gem00002').state,'ok');
});

test('an account folder made outside the app joins the Gemini row with the same mail, never a new row (12-01)',async()=>{
  const f=fakeSystem();
  const dir=path.join(f.root,'data','accounts','gemini-ef56gh78'),cred=path.join(dir,'.gemini','antigravity-cli','antigravity-oauth-token');
  fs.mkdirSync(path.dirname(cred),{recursive:true});fs.writeFileSync(cred,'x');fs.writeFileSync(path.join(dir,'synk-account.json'),JSON.stringify({email:'Unmet23@example.com'}));
  // 메일이 다른 폴더는 어느 줄에도 붙지 않는다.
  const other=path.join(f.root,'data','accounts','gemini-zz99yy88');fs.mkdirSync(other,{recursive:true});fs.writeFileSync(path.join(other,'synk-account.json'),JSON.stringify({email:'nobody@example.com'}));
  writeBoard(f,[{id:'r-gem00001',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',email:'77yuhbs@example.com'},
    {id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'elsewhere',email:'unmet23@example.com',flowCredit:25050}]);
  f.state.geminiEmail='77yuhbs@example.com';f.state.geminiUsage=agyUsage(0.18);
  f.state.geminiFolders={[dir]:{email:'unmet23@example.com',usage:agyUsage(0.9)}};
  const snap=await f.service.check();
  const row=snap.rows.find(r=>r.id==='r-gem00002');
  assert.equal(row.folder,true);assert.equal(row.state,'ok');assert.equal(row.live.weekly.usedPercent,10);assert.equal(row.flowCredit,25050);
  assert.equal(geminiRows(snap).length,2);
});

test('removing a Gemini row only detaches its outside-made login folder; the folder (shared with review tools) stays (Fable 1)',async()=>{
  const f=fakeSystem();
  const dir=path.join(f.root,'data','accounts','gemini-kk11ll22'),cred=path.join(dir,'.gemini','antigravity-cli','antigravity-oauth-token');
  fs.mkdirSync(path.dirname(cred),{recursive:true});fs.writeFileSync(cred,'x');
  writeBoard(f,[{id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',folder:'gemini-kk11ll22',email:'unmet23@example.com'}]);
  const r=await f.service.save({remove:'r-gem00002'});
  assert.notEqual(r?.ok,false);
  assert.ok(fs.existsSync(cred));
  // 줄을 지운 뒤 그 폴더의 로그인이 없는 줄에서도 앱은 공유 로그인으로 보내지 않는다
});

test('a folder row whose login file is gone reports a folder re-login error, not a shared-login prompt (Fable 2)',async()=>{
  const f=fakeSystem();
  writeBoard(f,[{id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',folder:'gemini-mm33nn44',email:'unmet23@example.com'}]);
  const snap=await f.service.check({ids:['r-gem00002']});
  const row=snap.rows.find(r=>r.id==='r-gem00002');
  assert.equal(row.state,'error');assert.match(row.stateMessage,/파일 로그인 폴더/);
  assert.equal(f.state.agyUsageCalls.length,0);
});

test('re-reading just the tagged row also joins its verified account folder (GPT round 3 GA1)',async()=>{
  const f=fakeSystem();
  const dir=path.join(f.root,'data','accounts','gemini-ii99jj00'),cred=path.join(dir,'.gemini','antigravity-cli','antigravity-oauth-token');
  fs.mkdirSync(path.dirname(cred),{recursive:true});fs.writeFileSync(cred,'x');fs.writeFileSync(path.join(dir,'synk-account.json'),JSON.stringify({email:'unmet23@example.com'}));
  writeBoard(f,[{id:'r-gem00001',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',email:'77yuhbs@example.com'},
    {id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'elsewhere',email:'unmet23@example.com'}]);
  f.state.geminiEmail='77yuhbs@example.com';f.state.geminiUsage=agyUsage(0.18);
  f.state.geminiFolders={[dir]:{email:'unmet23@example.com',usage:agyUsage(0.7)}};
  const snap=await f.service.check({ids:['r-gem00002']});
  const row=snap.rows.find(r=>r.id==='r-gem00002');
  assert.equal(row.folder,true);assert.equal(row.state,'ok');assert.equal(row.live.weekly.usedPercent,30);
});

test('an account folder whose real login is another account is not joined to the row named on its tag (GPT re-review GA6)',async()=>{
  const f=fakeSystem();
  const dir=path.join(f.root,'data','accounts','gemini-gg77hh88'),cred=path.join(dir,'.gemini','antigravity-cli','antigravity-oauth-token');
  fs.mkdirSync(path.dirname(cred),{recursive:true});fs.writeFileSync(cred,'x');fs.writeFileSync(path.join(dir,'synk-account.json'),JSON.stringify({email:'unmet23@example.com'}));
  writeBoard(f,[{id:'r-gem00001',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',email:'77yuhbs@example.com'},
    {id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'elsewhere',email:'unmet23@example.com'}]);
  f.state.geminiEmail='77yuhbs@example.com';f.state.geminiUsage=agyUsage(0.18);
  f.state.geminiFolders={[dir]:{email:'someone@example.com',usage:agyUsage(0.9)}};
  const snap=await f.service.check();
  const row=snap.rows.find(r=>r.id==='r-gem00002');
  assert.equal(row.folder,false);assert.equal(row.state,'elsewhere');
  assert.equal(snap.rows.find(r=>r.id==='r-gem00001').state,'ok');
});

test('an account folder without a login file is not joined to its row, so a working shared row stays readable (GPT GA7)',async()=>{
  const f=fakeSystem();
  const dir=path.join(f.root,'data','accounts','gemini-aa11bb22');fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'synk-account.json'),JSON.stringify({email:'77yuhbs@example.com'}));
  writeBoard(f,[{id:'r-gem00001',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',email:'77yuhbs@example.com'}]);
  f.state.geminiEmail='77yuhbs@example.com';f.state.geminiUsage=agyUsage(0.4);
  const snap=await f.service.check();
  const row=snap.rows.find(r=>r.id==='r-gem00001');
  assert.equal(row.folder,false);assert.equal(row.state,'ok');assert.equal(row.live.weekly.usedPercent,60);
});

test('a folder row whose read does not show the signed-in mail gets no values (GPT GA4)',async()=>{
  const f=fakeSystem();
  const dir=path.join(f.root,'data','accounts','gemini-cc33dd44'),cred=path.join(dir,'.gemini','antigravity-cli','antigravity-oauth-token');
  fs.mkdirSync(path.dirname(cred),{recursive:true});fs.writeFileSync(cred,'x');
  writeBoard(f,[{id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'unknown',folder:'gemini-cc33dd44',email:'unmet23@example.com'}]);
  // 메일 줄이 없는 기록(로그인 메일을 모름) — 값이 그 줄에 들어가면 안 된다
  f.state.geminiFolders={[dir]:{email:null,usage:agyUsage(0.9)}};
  let snap=await f.service.check({ids:['r-gem00002']});
  assert.notEqual(snap.rows.find(r=>r.id==='r-gem00002').state,'ok');
  // 다른 계정이 그 폴더에 로그인돼 있어도 값을 넣지 않는다
  f.state.geminiFolders={[dir]:{email:'someone@example.com',usage:agyUsage(0.9)}};
  snap=await f.service.check({ids:['r-gem00002']});
  assert.notEqual(snap.rows.find(r=>r.id==='r-gem00002').state,'ok');
});

test('a full check still reads the shared login when every Gemini row has its own folder, so a new shared account gets a row (GPT GA8)',async t=>{
  // 이 PC에 공유 로그인이 있는 경우(시험 PC의 실제 자격 증명과 무관하게)
  const fileLogin=require('../src/agy-file-login.cjs'),real=fileLogin.defaultSignedIn;fileLogin.defaultSignedIn=()=>true;t.after(()=>{fileLogin.defaultSignedIn=real;});
  const f=fakeSystem();
  const dir=path.join(f.root,'data','accounts','gemini-ee55ff66'),cred=path.join(dir,'.gemini','antigravity-cli','antigravity-oauth-token');
  fs.mkdirSync(path.dirname(cred),{recursive:true});fs.writeFileSync(cred,'x');
  writeBoard(f,[{id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',folder:'gemini-ee55ff66',email:'unmet23@example.com'}]);
  f.state.geminiFolders={[dir]:{email:'unmet23@example.com',usage:agyUsage(0.9)}};
  f.state.geminiEmail='newone@example.com';f.state.geminiUsage=agyUsage(0.5);
  let snap=await f.service.check();
  assert.equal(f.state.agyUsageCalls.length,2);
  const fresh=geminiRows(snap).find(r=>r.email==='newone@example.com');
  assert.ok(fresh);assert.equal(fresh.state,'ok');assert.equal(fresh.folder,false);
  assert.equal(snap.rows.find(r=>r.id==='r-gem00002').state,'ok');
  // 한 줄만 다시 읽을 때는 공유 로그인을 따로 읽지 않는다
  snap=await f.service.check({ids:['r-gem00002']});
  assert.equal(f.state.agyUsageCalls.length,3);
});

test('the shared agy login is found under the keyring name agy 1.5.30 uses (gemini:antigravity-unified) as well as the old one (12-16)',()=>{
  // 12-16 이 PC: agy 1.5.30은 기본 로그인을 「gemini:antigravity-unified」에 둔다. 옛 이름만 찾던 판정은 살아 있는 공유 로그인을 「없다」로 읽었다
  const fileLogin=require('../src/agy-file-login.cjs');
  const asked=[];
  const run=have=>(cmd,args)=>{asked.push(`${cmd} ${args[0]}`);const target=String(args[0]).replace(/^\/list:/,'');const head=`\r\nCurrently stored credentials for ${target}:\r\n\r\n`;return {status:0,stdout:have.includes(target)?`${head}    Target: ${target}\r\n    Type: Generic \r\n`:`${head}* NONE *\r\n`};};
  assert.deepEqual([...fileLogin.KEYRING_TARGETS],['gemini:antigravity-unified','gemini:antigravity']);
  assert.equal(fileLogin.defaultSignedIn({platform:'win32',run:run(['gemini:antigravity-unified'])}),true);
  assert.deepEqual(asked.splice(0),['cmdkey /list:gemini:antigravity-unified']);
  assert.equal(fileLogin.defaultSignedIn({platform:'win32',run:run(['gemini:antigravity'])}),true);
  assert.deepEqual(asked.splice(0),['cmdkey /list:gemini:antigravity-unified','cmdkey /list:gemini:antigravity']);
  assert.equal(fileLogin.defaultSignedIn({platform:'win32',run:run([])}),false);
});

test('a full check with only folder rows does not start agy for the shared login when this PC has none (GPT agy-unmet23-e GA7)',async t=>{
  const fileLogin=require('../src/agy-file-login.cjs'),real=fileLogin.defaultSignedIn;fileLogin.defaultSignedIn=()=>false;t.after(()=>{fileLogin.defaultSignedIn=real;});
  const f=fakeSystem();
  const dir=path.join(f.root,'data','accounts','gemini-gg77hh88'),cred=path.join(dir,'.gemini','antigravity-cli','antigravity-oauth-token');
  fs.mkdirSync(path.dirname(cred),{recursive:true});fs.writeFileSync(cred,'x');
  writeBoard(f,[{id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',folder:'gemini-gg77hh88',email:'unmet23@example.com'}]);
  f.state.geminiFolders={[dir]:{email:'unmet23@example.com',usage:agyUsage(0.9)}};
  const snap=await f.service.check();
  assert.equal(f.state.agyUsageCalls.length,1);
  assert.equal(snap.rows.find(r=>r.id==='r-gem00002').state,'ok');
});

test('a full check that joins the only Gemini row to its folder still reads the shared login and adds the new account (GPT agy-unmet23-f GA1)',async t=>{
  const fileLogin=require('../src/agy-file-login.cjs'),real=fileLogin.defaultSignedIn;fileLogin.defaultSignedIn=()=>true;t.after(()=>{fileLogin.defaultSignedIn=real;});
  const f=fakeSystem();
  const dir=path.join(f.root,'data','accounts','gemini-ss11tt22'),cred=path.join(dir,'.gemini','antigravity-cli','antigravity-oauth-token');
  fs.mkdirSync(path.dirname(cred),{recursive:true});fs.writeFileSync(cred,'x');fs.writeFileSync(path.join(dir,'synk-account.json'),JSON.stringify({email:'unmet23@example.com'}));
  writeBoard(f,[{id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'elsewhere',email:'unmet23@example.com'}]);
  f.state.geminiEmail='newone@example.com';f.state.geminiUsage=agyUsage(0.5);
  f.state.geminiFolders={[dir]:{email:'unmet23@example.com',usage:agyUsage(0.9)}};
  const snap=await f.service.check();
  assert.equal(snap.rows.find(r=>r.id==='r-gem00002').state,'ok');
  assert.equal(f.state.agyUsageCalls.length,2);
  assert.ok(geminiRows(snap).some(r=>r.email==='newone@example.com'&&r.state==='ok'));
});

test('an old agy without --log-file never reads a folder row (its shared log cannot prove whose login it was), and never retries it (GPT agy-unmet23-f GA7)',async()=>{
  const f=fakeSystem();
  const dir=path.join(f.root,'data','accounts','gemini-uu11vv22'),cred=path.join(dir,'.gemini','antigravity-cli','antigravity-oauth-token');
  fs.mkdirSync(path.dirname(cred),{recursive:true});fs.writeFileSync(cred,'x');
  writeBoard(f,[{id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',folder:'gemini-uu11vv22',email:'unmet23@example.com'}]);
  f.state.geminiFolders={[dir]:{email:'unmet23@example.com',usage:agyUsage(0.9)}};f.state.geminiNoLogFlag=true;
  const snap=await f.service.check({ids:['r-gem00002']});
  const row=snap.rows.find(r=>r.id==='r-gem00002');
  assert.equal(row.state,'error');assert.match(row.stateMessage,/옛 판/);
  assert.equal(f.state.agyUsageCalls.length,1);
});

test('joining a folder on a one-row check does not also read the shared login into another account row (GPT agy-unmet23-e GA6)',async()=>{
  const f=fakeSystem();
  const dir=path.join(f.root,'data','accounts','gemini-pp11qq22'),cred=path.join(dir,'.gemini','antigravity-cli','antigravity-oauth-token');
  fs.mkdirSync(path.dirname(cred),{recursive:true});fs.writeFileSync(cred,'x');fs.writeFileSync(path.join(dir,'synk-account.json'),JSON.stringify({email:'unmet23@example.com'}));
  writeBoard(f,[{id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'elsewhere',email:'unmet23@example.com'}]);
  // 공유 로그인은 판에 없는 다른 계정이다
  f.state.geminiEmail='stranger@example.com';f.state.geminiUsage=agyUsage(0.5);
  f.state.geminiFolders={[dir]:{email:'unmet23@example.com',usage:agyUsage(0.9)}};
  const snap=await f.service.check({ids:['r-gem00002']});
  assert.equal(snap.rows.find(r=>r.id==='r-gem00002').state,'ok');
  assert.equal(f.state.agyUsageCalls.length,1);
  assert.equal(geminiRows(snap).some(r=>r.email==='stranger@example.com'),false);
});

test('when two outside folders carry the same mail, a wrong login in the first does not stop the second from joining (GPT agy-unmet23-e GA9), and a padded tag mail still matches (GA14)',async()=>{
  const f=fakeSystem();
  const mk=(name,tag)=>{const dir=path.join(f.root,'data','accounts',name),cred=path.join(dir,'.gemini','antigravity-cli','antigravity-oauth-token');
    fs.mkdirSync(path.dirname(cred),{recursive:true});fs.writeFileSync(cred,'x');fs.writeFileSync(path.join(dir,'synk-account.json'),JSON.stringify({email:tag}));return dir;};
  const old=mk('gemini-aa00bb11','unmet23@example.com'),neu=mk('gemini-aa00bb22',' unmet23@example.com ');
  writeBoard(f,[{id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'elsewhere',email:'unmet23@example.com'}]);
  f.state.geminiEmail='77yuhbs@example.com';f.state.geminiUsage=agyUsage(0.5);
  f.state.geminiFolders={[old]:{email:'someone@example.com',usage:agyUsage(0.9)},[neu]:{email:'unmet23@example.com',usage:agyUsage(0.8)}};
  const snap=await f.service.check({ids:['r-gem00002']});
  const row=snap.rows.find(r=>r.id==='r-gem00002');
  assert.equal(row.state,'ok');assert.equal(row.live.weekly.usedPercent,20);
});

test('an old Gemini row without a mail keeps the plan and credits typed into it when a different account is read first (GPT solio-subs-agy-be-20261126 A3)',async()=>{
  const f=fakeSystem();
  writeBoard(f,[{id:'r-gem00001',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',plan:'ultra_20x',apiCredit:55,apiCreditAt:NOW-864e5,flowCredit:900,flowCreditUntil:NOW+5*864e5,flowCreditAt:NOW-864e5,live:{readAt:NOW-3600e3,weekly:{usedPercent:20,resetsAt:null}}}]);
  f.state.geminiEmail='other@example.com';f.state.geminiUsage=agyUsage(0.7);
  const snap=await f.service.check();
  const rows=geminiRows(snap);
  assert.equal(rows.length,2);
  const old=rows.find(r=>r.id==='r-gem00001'),fresh=rows.find(r=>r.id!=='r-gem00001');
  // 넣은 값은 옛 줄에 남고 그 줄은 「다른 계정」이다. 읽힌 계정은 새 줄로 서고 넣은 값을 물려받지 않는다
  assert.deepEqual([old.email,old.state,old.plan,old.apiCredit,old.flowCredit],[null,'elsewhere','ultra_20x',55,900]);
  assert.deepEqual([fresh.email,fresh.state,fresh.plan,fresh.apiCredit,fresh.flowCredit,fresh.live.weekly.usedPercent],['other@example.com','ok',null,null,null,30]);
  await settleChecks(f.service);f.service.dispose();
});

test('connecting a Gemini account while a check still waits on the previous account reads the new account afterwards (GPT solio-subs-agy-be-20261126 A4)',async()=>{
  const f=fakeSystem();
  writeBoard(f,[{id:'r-gem00001',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',email:'77yuhbs@example.com',live:{readAt:NOW-60e3,weekly:{usedPercent:82,resetsAt:null}}},
    {id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'elsewhere',email:'unmet25@example.com',live:{readAt:NOW-864e5,weekly:{usedPercent:5,resetsAt:null}}}]);
  // 앞 계정(77yuhbs)으로 도는 확인의 agy 답이 늦는다
  f.state.geminiEmail='77yuhbs@example.com';f.state.geminiUsage=agyUsage(0.4);f.state.holdNextAgy=true;
  const running=f.service.check();
  for(let i=0;i<200&&!f.state.releaseAgy;i++)await new Promise(r=>setImmediate(r));
  assert.equal(typeof f.state.releaseAgy,'function');
  // 그 사이 회원이 agy를 unmet25로 바꾸고 「이 PC의 기존 로그인 쓰기」를 누른다
  f.state.geminiEmail='unmet25@example.com';f.state.geminiUsage=agyUsage(0.9);
  const connecting=f.service.useExisting('gemini');
  for(let i=0;i<200&&f.state.agyUsageCalls.length<2;i++)await new Promise(r=>setImmediate(r));
  assert.equal(f.state.agyUsageCalls.length,2);
  // 연결 쪽 읽기가 끝나 도는 확인을 기다리기 시작한 뒤에 앞 계정의 답을 놓는다
  for(let i=0;i<50;i++)await new Promise(r=>setImmediate(r));
  f.state.releaseAgy();
  await running;
  const done=await connecting;
  assert.equal(done.ok,true);
  // 늦게 온 앞 계정의 답이 unmet25를 「다른 계정」으로 돌려놓아도, 연결 뒤 다시 읽어 unmet25가 지금 값이다
  const snap=await f.service.snapshot();
  assert.deepEqual(geminiRows(snap).map(r=>[r.email,r.state,r.live.weekly.usedPercent]),[['77yuhbs@example.com','elsewhere',60],['unmet25@example.com','ok',10]]);
  await settleChecks(f.service);f.service.dispose();
});

test('when the account mail cannot be read, Gemini numbers go nowhere they might not belong',async()=>{
  // 메일 없는 옛 줄 하나뿐이면 지금처럼 그 줄에 넣는다.
  const one=fakeSystem();
  writeBoard(one,[{id:'r-gem00001',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok'}]);
  one.state.geminiEmail=null;
  let snap=await one.service.check();
  assert.deepEqual(geminiRows(snap).map(r=>[r.email,r.state,r.live?.weekly?.usedPercent]),[[null,'ok',36]]);
  // 메일을 아는 줄이 하나뿐이어도 메일을 못 읽은 숫자는 넣지 않는다. agy를 다른 계정으로 바꾼 뒤의 숫자가 그 줄의 값과 기록에 남는다(GPT solio-subs-agy-be-20261126 A2 · B1, Fable 10-22 P3-1을 바꿈).
  // 줄의 앞 값과 기록은 그대로 두고 알린다
  const solo=fakeSystem();
  writeBoard(solo,[{id:'r-gem00001',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',email:'77yuhbs@example.com',live:{readAt:NOW-60e3,weekly:{usedPercent:12,resetsAt:null}}}]);
  solo.state.geminiEmail=null;
  snap=await solo.service.check();
  assert.deepEqual(geminiRows(snap).map(r=>[r.email,r.state,r.live?.weekly?.usedPercent]),[['77yuhbs@example.com','error',12]]);
  assert.match(geminiRows(snap)[0].stateMessage,/어느 계정이 로그인되어 있는지 확인하지 못해 이번 값은 넣지 않았습니다/);
  const soloHistory=path.join(solo.root,'data','history.jsonl');
  assert.ok(!fs.existsSync(soloHistory)||!fs.readFileSync(soloHistory,'utf8').includes('"w":36'));
  // 계정 메일을 아는 줄이 있으면 어느 계정의 숫자인지 모르니 넣지 않고 알린다. 「다른 계정」 줄은 그대로 둔다.
  const two=fakeSystem();
  writeBoard(two,[{id:'r-gem00001',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',email:'77yuhbs@example.com',live:{readAt:NOW-60e3,weekly:{usedPercent:82,resetsAt:null}}},
    {id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'elsewhere',stateMessage:'x',email:'unmet25@example.com',live:{readAt:NOW-864e5,weekly:{usedPercent:5,resetsAt:null}}}]);
  two.state.geminiEmail=null;
  snap=await two.service.check();
  assert.deepEqual(geminiRows(snap).map(r=>[r.email,r.state,r.live.weekly.usedPercent]),[['77yuhbs@example.com','error',82],['unmet25@example.com','elsewhere',5]]);
  assert.match(snap.rows[0].stateMessage,/어느 계정이 로그인되어 있는지 확인하지 못해 이번 값은 넣지 않았습니다/);
  // agy 로그인이 풀리면 지금 계정 줄만 「다시 로그인」이고(다시 확인한 뒤), 다른 계정 줄은 마지막 값 그대로 두되
  // 「다른 계정이 로그인돼 있어요」가 아니라 「로그인된 계정이 없어요」로 알린다(Fable 10-22 P2-1).
  two.state.geminiLoggedIn=false;
  snap=await two.service.check();
  assert.deepEqual(geminiRows(snap).map(r=>[r.state,r.live.weekly.usedPercent,r.awayReason]),[['needs-login',82,null],['elsewhere',5,'none']]);
  assert.equal(snap.rows[1].stateMessage,'지금 이 PC의 Antigravity에 로그인된 계정이 없습니다.');
  assert.deepEqual(two.state.reachCalls,['https://oauth2.googleapis.com/','https://oauth2.googleapis.com/']);
  // 둘째 계정으로 로그인하면 그 줄이 지금 계정이 되고, 앞 계정 줄은 「다른 계정이 로그인돼 있음」이다.
  two.state.geminiLoggedIn=true;two.state.geminiEmail='unmet25@example.com';two.state.geminiUsage=agyUsage(0.9);
  snap=await two.service.check();
  assert.deepEqual(geminiRows(snap).map(r=>[r.email,r.state,r.awayReason,r.live.weekly.usedPercent]),[['77yuhbs@example.com','elsewhere',null,82],['unmet25@example.com','ok',null,10]]);
  assert.equal(snap.rows[0].stateMessage,'지금 이 PC의 Antigravity에는 다른 계정이 로그인되어 있습니다.');
  // `--log-file`을 모르는 옛 agy는 그 인자 없이 한 번 더 읽는다(메일은 모른 채, 줄이 메일 없는 하나뿐이라 넣는다).
  const old=fakeSystem();
  writeBoard(old,[{id:'r-gem00001',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok'}]);
  old.state.geminiNoLogFlag=true;
  snap=await old.service.check();
  assert.deepEqual(old.state.agyUsageCalls.map(a=>a.includes('--log-file')),[true,false]);
  assert.deepEqual(geminiRows(snap).map(r=>[r.email,r.state,r.live.weekly.usedPercent]),[[null,'ok',36]]);
  // 앱이 읽는 사이에 꺼져 남은 기록은 10분이 지나면 다음 읽기가 지운다(막 생긴 것은 둔다).
  const data=path.join(one.root,'data'),stale=path.join(data,'agy-oldoldol.log'),fresh=path.join(data,'agy-newnewne.log');
  fs.writeFileSync(stale,'x');fs.writeFileSync(fresh,'x');const past=(Date.now()-20*60e3)/1000;fs.utimesSync(stale,past,past);
  await one.service.check();
  assert.equal(fs.existsSync(stale),false);assert.equal(fs.existsSync(fresh),true);
});

test('connecting Gemini reports the account mail, and switching accounts waits until another account signs in',async t=>{
  const f=fakeSystem();
  t.mock.timers.enable({apis:['setTimeout']});
  f.state.geminiEmail='77yuhbs@example.com';
  assert.equal((await f.service.useExisting('gemini')).ok,true);
  let snap=await f.service.snapshot();
  assert.deepEqual(geminiRows(snap).map(r=>[r.email,r.state]),[['77yuhbs@example.com','ok']]);
  // 「계정 바꾸기」: 창이 뜰 때 이미 로그인된 계정은 연결로 치지 않고 기다린다.
  const started=await f.service.startLogin('gemini');assert.equal(started.ok,true);
  const pump=async()=>{for(let i=0;i<40;i++)await new Promise(r=>setImmediate(r));};
  await pump();t.mock.timers.tick(6000);await pump();t.mock.timers.tick(4000);await pump();
  assert.equal(f.changes.at(-1).login.stage,'console');
  // 창에서 /logout → /login으로 둘째 계정이 로그인되면 그때 연결하고, 앞 계정 줄은 마지막 값으로 남는다.
  f.state.geminiEmail='unmet25@example.com';f.state.geminiUsage=agyUsage(0.95);
  t.mock.timers.tick(4000);
  for(let i=0;i<80&&f.changes.at(-1)?.login?.stage!=='done';i++)await new Promise(r=>setImmediate(r));
  assert.equal(f.changes.at(-1).login.stage,'done');assert.match(f.changes.at(-1).login.message,/unmet25@example\.com 계정을 연결했습니다/);
  for(let i=0;i<80&&(await f.service.snapshot()).checking;i++)await new Promise(r=>setImmediate(r));
  snap=await f.service.snapshot();
  assert.deepEqual(geminiRows(snap).map(r=>[r.email,r.state,r.live.weekly.usedPercent]),[['77yuhbs@example.com','elsewhere',36],['unmet25@example.com','ok',5]]);
  // 같은 계정 그대로 창을 닫으면 그 계정으로 마친다.
  const again=await f.service.startLogin('gemini');assert.equal(again.ok,true);
  await pump();f.state.consoles.at(-1).close();
  for(let i=0;i<80&&f.changes.at(-1)?.login?.stage==='console';i++)await new Promise(r=>setImmediate(r));
  assert.equal(f.changes.at(-1).login.stage,'done');assert.match(f.changes.at(-1).login.message,/unmet25@example\.com 계정을 연결했습니다/);
  await settleChecks(f.service);f.service.dispose();
});

test('switching Gemini also finishes after /logout → /login without a mail, and a window left open ends connected at ten minutes',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const pump=async()=>{for(let i=0;i<40;i++)await new Promise(r=>setImmediate(r));};
  // 기록에서 메일을 못 읽는 agy(옛 판 흉내)라도 기다리는 사이 「로그인 필요」를 본 뒤 다시 읽히면 바꾼 것으로 본다(Fable 10-22 P3-2).
  const f=fakeSystem();
  f.state.geminiEmail=null;
  assert.equal((await f.service.useExisting('gemini')).ok,true);
  assert.equal((await f.service.startLogin('gemini')).ok,true);
  await pump();t.mock.timers.tick(6000);await pump();
  assert.equal(f.changes.at(-1).login.stage,'console');
  f.state.geminiLoggedIn=false;t.mock.timers.tick(4000);await pump();
  assert.equal(f.changes.at(-1).login.stage,'console');
  f.state.geminiLoggedIn=true;t.mock.timers.tick(4000);
  for(let i=0;i<400&&f.changes.at(-1)?.login?.stage!=='done';i++)await new Promise(r=>setImmediate(r));
  assert.equal(f.changes.at(-1).login.stage,'done');
  await settleChecks(f.service);f.service.dispose();
  // 같은 계정 그대로 창을 연 채 두면 10분째에 로그인이 살아 있는지 보고 그 계정으로 마친다 — 회원이 쓰는 중일 수 있어 창은 끄지 않는다.
  const g=fakeSystem();
  g.state.geminiEmail='77yuhbs@example.com';
  assert.equal((await g.service.useExisting('gemini')).ok,true);
  assert.equal((await g.service.startLogin('gemini')).ok,true);
  await pump();t.mock.timers.tick(10*60*1000);
  for(let i=0;i<400&&g.changes.at(-1)?.login?.stage!=='done';i++)await new Promise(r=>setImmediate(r));
  assert.equal(g.changes.at(-1).login.stage,'done');assert.match(g.changes.at(-1).login.message,/77yuhbs@example\.com 계정을 연결했습니다/);
  assert.deepEqual(g.state.killed,[]);
  await settleChecks(g.service);g.service.dispose();
});

test('a Gemini account the member removed is not brought back by the next check, only by connecting it again',async()=>{
  const f=fakeSystem();
  writeBoard(f,[{id:'r-gem00001',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',email:'77yuhbs@example.com',live:{readAt:NOW-60e3,weekly:{usedPercent:82,resetsAt:null}}},
    {id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'elsewhere',email:'unmet25@example.com',live:{readAt:NOW-864e5,weekly:{usedPercent:5,resetsAt:null}}}]);
  f.state.geminiEmail='77yuhbs@example.com';
  // 지금 agy에 로그인된 계정의 줄을 지워도 다음 「지금 확인」이 그 줄을 다시 만들지 않는다(Fable 10-22 P2-2) — 남은 줄은 「다른 계정 로그인」.
  let snap=await f.service.save({remove:'r-gem00001'});
  assert.deepEqual(snap.settings.geminiHidden,['77yuhbs@example.com']);
  snap=await f.service.check();
  assert.deepEqual(geminiRows(snap).map(r=>[r.email,r.state]),[['unmet25@example.com','elsewhere']]);
  // 회원이 다시 연결하면(「이 PC의 기존 로그인 쓰기」) 줄이 돌아오고, 지운 계정 목록에서 빠져 그다음부터는 자동 확인이 그 줄에 넣는다.
  assert.equal((await f.service.useExisting('gemini')).ok,true);
  snap=await f.service.snapshot();
  assert.deepEqual(snap.settings.geminiHidden,[]);
  assert.deepEqual(geminiRows(snap).map(r=>[r.email,r.state]).sort(),[['77yuhbs@example.com','ok'],['unmet25@example.com','elsewhere']]);
});

/* ---------- Higgsfield 여러 계정 ---------- */
// 로그인이 끝나고, 연결 직후 저절로 도는 확인까지 끝날 때를 기다린다(진행 중인 확인은 본체에 직접 묻는다).
const settle=async(f,stages=['done'])=>{
  for(let i=0;i<400&&(!stages.includes(f.changes.at(-1)?.login?.stage)||f.changes.at(-1)?.checking);i++)await new Promise(r=>setTimeout(r,5));
  for(let i=0;i<400&&(await f.service.snapshot()).checking;i++)await new Promise(r=>setTimeout(r,5));
};

test('connects several Higgsfield accounts, each in its own home folder, and picks the new workspace',async()=>{
  const f=fakeSystem();
  assert.equal((await f.service.useExisting('higgsfield')).ok,true);
  f.state.nextHiggsEmail='founder@example.com';
  const started=await f.service.startLogin('higgsfield');assert.equal(started.ok,true);
  const loginCall=f.calls.find(c=>c.command.endsWith('higgsfield.exe')&&c.argv.join(' ')==='auth login');
  const home=loginCall.options.env.USERPROFILE;
  assert.match(path.basename(home),/^higgsfield-[a-z0-9]{8}$/);assert.equal(loginCall.options.env.HOME,home);assert.ok(fs.existsSync(home));
  await new Promise(r=>setImmediate(r));
  const browser=f.changes.map(c=>c.login).find(l=>l?.stage==='browser');
  // 화면이 이 주소로 「주소 복사」(시크릿 창) 단추를 띄운다.
  assert.match(browser.url,/^https:\/\/clerk\.higgsfield\.ai\//);
  await settle(f);
  assert.equal(f.changes.at(-1).login.stage,'done');
  // 새 홈은 작업공간이 비어 있어 내가 주인인 작업공간을 먼저 고른다.
  const set=f.calls.find(c=>c.argv.join(' ')==='workspace set ws-member-0001');
  assert.ok(set);assert.equal(set.options.env.USERPROFILE,home);
  const snap=await f.service.check();
  const rows=snap.rows.filter(r=>r.service==='higgsfield');
  assert.deepEqual(rows.map(r=>[r.email,r.credits,r.folder]).sort(),[['77@example.com',0.22,false],['founder@example.com',1373.34,true]]);
  assert.equal(snap.check.total,2);assert.equal(snap.check.ok,2);
  // 기본 로그인은 홈을 바꾸지 않고 읽는다.
  const defaultRead=f.calls.find(c=>c.argv.join(' ')==='account status --json'&&!c.options.env.USERPROFILE);
  assert.ok(defaultRead);
});

test('a new sign-in that lands on an already connected account is reported and leaves no extra folder',async()=>{
  const f=fakeSystem();
  await f.service.useExisting('higgsfield');
  f.state.nextHiggsEmail='77@example.com';
  await f.service.startLogin('higgsfield');
  const home=f.calls.find(c=>c.command.endsWith('higgsfield.exe')&&c.argv.join(' ')==='auth login').options.env.USERPROFILE;
  await settle(f,['done','error']);
  const last=f.changes.at(-1).login;
  assert.equal(last.stage,'error');assert.match(last.message,/이미 연결된 77@example.com/);assert.match(last.message,/시크릿 창/);
  assert.equal(fs.existsSync(home),false);
  const snap=await f.service.snapshot();assert.equal(snap.rows.filter(r=>r.service==='higgsfield').length,1);
});

/* ---------- Typecast API 키 ---------- */
function fakeTypecast(){
  const good='tc-good-key-1234567890',state={valid:new Set([good]),calls:[]};
  const fetch=async(url,options)=>{
    state.calls.push({url,options});
    if(url!=='https://api.typecast.ai/v1/users/me/subscription')return {ok:false,status:404};
    if(!state.valid.has(options.headers['X-API-KEY']))return {ok:false,status:401,json:async()=>({})};
    return {ok:true,status:200,json:async()=>({plan:'lite',credits:{plan_credits:200000,used_credits:73584}})};
  };
  // 가짜 암호화: 거꾸로 뒤집어 base64로 둔다(평문 키가 파일에 남지 않는지만 본다).
  const secrets={available:()=>true,encrypt:text=>Buffer.from('enc:'+Buffer.from(text).reverse().toString('base64')),decrypt:data=>Buffer.from(String(data).slice(4),'base64').reverse().toString()};
  return {good,state,fetch,secrets};
}

test('Typecast connects with an API key kept encrypted on this PC and reads the credits left',async()=>{
  const tc=fakeTypecast(),f=fakeSystem({fetch:tc.fetch,secrets:tc.secrets});
  const accounts=path.join(f.root,'data','accounts');
  const typecastFolders=()=>fs.existsSync(accounts)?fs.readdirSync(accounts).filter(n=>n.startsWith('typecast-')):[];
  assert.deepEqual(await f.service.connectKey('typecast','has space key 123'),{ok:false,code:'INVALID_KEY_FORMAT'});
  assert.deepEqual(await f.service.connectKey('typecast','tc-wrong-key-000000'),{ok:false,code:'INVALID_KEY'});
  assert.deepEqual(typecastFolders(),[]);
  const done=await f.service.connectKey('typecast','  '+tc.good+'\n');assert.equal(done.ok,true);
  const row=done.snapshot.rows.find(r=>r.service==='typecast');
  assert.equal(row.credits,126416);assert.equal(row.plan,'lite');assert.equal(row.keyHint,'…7890');assert.equal(row.folder,true);assert.equal(row.state,'ok');assert.equal(row.kind,'credit');
  assert.equal(row.keyId,undefined);assert.ok(!JSON.stringify(done.snapshot).includes(tc.good));
  const [folder]=typecastFolders();
  assert.ok(!fs.readFileSync(path.join(accounts,folder,'key.bin')).toString().includes(tc.good));
  assert.ok(!fs.readFileSync(path.join(f.root,'data','board.json'),'utf8').includes(tc.good));
  // 같은 키를 또 넣어도 한 줄이다.
  assert.equal((await f.service.connectKey('typecast',tc.good)).snapshot.rows.filter(r=>r.service==='typecast').length,1);
  // 「지금 확인」이 저장한 키로 다시 읽고, 키가 폐기되면 다시 연결을 알린다.
  let snap=await f.service.check();assert.equal(snap.rows.find(r=>r.service==='typecast').state,'ok');
  const call=tc.state.calls.at(-1);assert.equal(call.options.headers['X-API-KEY'],tc.good);assert.equal(call.options.redirect,'error');
  tc.state.valid.clear();
  snap=await f.service.check();
  const revoked=snap.rows.find(r=>r.service==='typecast');assert.equal(revoked.state,'needs-login');assert.match(revoked.stateMessage,/새 키로 다시 연결/);
  // 지우면 키 파일도 사라진다.
  await f.service.save({remove:revoked.id});assert.equal(fs.existsSync(path.join(accounts,folder)),false);
  // 로그인·설치 길로는 들어오지 않는다.
  assert.deepEqual(await f.service.useExisting('typecast'),{ok:false,code:'UNKNOWN_SERVICE'});
  assert.deepEqual(await f.service.startLogin('typecast'),{ok:false,code:'UNKNOWN_SERVICE'});
  assert.deepEqual(await f.service.openInstaller('typecast'),{ok:false,code:'UNKNOWN_SERVICE'});
  assert.deepEqual(await f.service.connectKey('claude',tc.good),{ok:false,code:'UNKNOWN_SERVICE'});
});

test('without secure storage the API key is refused instead of being saved in plain text',async()=>{
  const tc=fakeTypecast();
  const locked=fakeSystem({fetch:tc.fetch,secrets:{...tc.secrets,available:()=>false}});
  assert.deepEqual(await locked.service.connectKey('typecast',tc.good),{ok:false,code:'SECURE_STORAGE_UNAVAILABLE'});
  const none=fakeSystem({fetch:tc.fetch});
  assert.deepEqual(await none.service.connectKey('typecast',tc.good),{ok:false,code:'SECURE_STORAGE_UNAVAILABLE'});
  assert.equal(tc.state.calls.length,0);
});

test('removing a connected Higgsfield account deletes its home folder, sign-in and Windows cache junction included',async()=>{
  const f=fakeSystem();
  f.state.nextHiggsEmail='founder@example.com';
  await f.service.startLogin('higgsfield');
  const home=f.calls.find(c=>c.command.endsWith('higgsfield.exe')&&c.argv.join(' ')==='auth login').options.env.USERPROFILE;
  await settle(f);
  // 실제 CLI가 남기는 로그인 파일과, 브라우저를 열 때 Windows가 만드는 캐시 폴더(숨김·시스템, Content.IE5 junction)
  fs.mkdirSync(path.join(home,'.config','higgsfield'),{recursive:true});
  fs.writeFileSync(path.join(home,'.config','higgsfield','credentials.json'),'{"access_token":"x"}');
  const cache=path.join(home,'AppData','Local','Microsoft','Windows','INetCache');
  fs.mkdirSync(path.join(cache,'IE'),{recursive:true});
  if(process.platform==='win32'){
    fs.symlinkSync(path.join(cache,'IE'),path.join(cache,'Content.IE5'),'junction');
    require('node:child_process').execFileSync('attrib',['+s','+h',path.join(cache,'IE')],{windowsHide:true});
  }
  const row=(await f.service.snapshot()).rows.find(r=>r.email==='founder@example.com');
  await f.service.save({remove:row.id});
  assert.equal(fs.existsSync(home),false);
});

/* ---------- 10-18 본체 검토에서 찾은 것 ---------- */
const writeBoard=(f,rows)=>{fs.mkdirSync(path.join(f.root,'data'),{recursive:true});fs.writeFileSync(path.join(f.root,'data','board.json'),JSON.stringify({version:1,rows,settings:{usdKrw:1400},check:null}));};

test('credit observations require the same provider account and plan and never follow a login or stored balance', async t => {
  const f = fakeSystem();
  t.after(() => { f.service.dispose(); fs.rmSync(f.root, { recursive:true, force:true }); });
  const common = { source:'auto', plan:'pro', email:'first@example.com', apiCredit:0, apiCreditAt:NOW - 100 };
  writeBoard(f, [
    { ...common, id:'first', service:'gpt' },
    { ...common, id:'second', service:'gpt', email:'second@example.com', apiCredit:50 },
    { ...common, id:'google', service:'gemini' },
  ]);
  const initial = await f.service.snapshot();
  assert.ok(initial.rows.every(row => row.apiBenefit === null && row.flowUsage === null));
  const input = { kind:'api', id:'first', email:'FIRST@example.com', plan:'pro', status:'linked', checkedAt:NOW + 1 };
  const result = await f.service.save({ creditCheck:input });
  const expected = { account:common.email, plan:'pro', status:'linked', checkedAt:NOW };
  assert.deepEqual(result.rows[0].apiBenefit, expected);
  assert.equal(result.rows[1].apiBenefit, null);
  assert.equal(result.rows[0].apiCreditAt, NOW - 100);
  assert.equal((await f.service.save({ creditCheck:{ ...input, id:'second' } })).code, 'CREDIT_ACCOUNT_CHANGED');
  assert.equal((await f.service.save({ creditCheck:{ ...input, plan:'other' } })).code, 'CREDIT_ACCOUNT_CHANGED');
  assert.equal((await f.service.save({ creditCheck:{ ...input, status:'yes' } })).code, 'INVALID_CREDIT_CHECK');
  assert.equal((await f.service.save({ creditCheck:input, remove:'first' })).code, 'INVALID_CREDIT_CHECK');
  const ordinary = await f.service.save({ row:{ id:'first', apiCredit:17, apiBenefit:{ status:'unlinked' } } });
  assert.deepEqual(ordinary.rows[0].apiBenefit, expected);
  const usage = { kind:'flow', id:'google', email:common.email, plan:'pro', from:'2026-10-01', to:'2026-10-17', used:0 };
  const read = await f.service.save({ creditCheck:usage });
  assert.deepEqual(read.rows[2].flowUsage, { account:common.email, from:usage.from, to:usage.to, used:0, checkedAt:NOW });
  assert.equal(read.rows[2].flowCredit, null);
  const afterPlanChange = await f.service.save({ row:{ id:'google', plan:'family' } });
  assert.equal(afterPlanChange.rows[2].flowUsage.used, 0);
  assert.equal((await f.service.save({ creditCheck:usage })).rows[2].flowUsage.used, 0);
  for (const invalid of [{used:-1}, {used:'0'}, {used:0.5}, {from:'2026-02-30'}, {from:'2026-10-18'}, {to:'2026-10-18'}, {id:'first'}]) {
    assert.equal((await f.service.save({ creditCheck:{ ...usage, ...invalid } })).code, 'INVALID_CREDIT_CHECK');
  }
  const data = path.join(f.root,'data');
  const offline = {platform:'linux',home:f.root,env:{},spawn:()=>{throw Error('offline test');}};
  const reopened = createAiSubscriptions({root:data,now:()=>NOW,...offline});
  t.after(() => reopened.dispose());
  assert.deepEqual((await reopened.snapshot()).rows[0].apiBenefit, expected);
  const rows = JSON.parse(fs.readFileSync(path.join(data,'board.json'),'utf8')).rows;
  rows[0].email = 'new@example.com';
  rows[2].email = 'new@example.com';
  writeBoard(f, rows);
  const switched = createAiSubscriptions({root:data,now:()=>NOW,...offline});
  t.after(() => switched.dispose());
  const changed = await switched.snapshot();
  assert.equal(changed.rows[0].apiBenefit, null);
  assert.equal(changed.rows[2].flowUsage, null);
});

test('official credit reads only save a verified account, and the monthly Flow statement read stays off (GPT solio-subs-agy-be-20261126 A5)', async t => {
  const f = fakeSystem();
  t.after(() => { f.service.dispose(); fs.rmSync(f.root, { recursive:true, force:true }); });
  const row = {id:'google', source:'auto', service:'gemini', email:'lab@example.com', plan:'pro'};
  writeBoard(f, [row]);
  let respond, entered, portalCalls = 0;
  const started = () => new Promise(resolve => { entered=resolve; });
  const bridge = createAiSubscriptions({root:path.join(f.root,'data'),platform:'linux',home:f.root,env:{},spawn:()=>{throw Error('offline test');},now:()=>NOW,creditPortal:(_system,_row,query) => new Promise(resolve=>{portalCalls++;respond=resolve; entered(query);})});
  t.after(()=>bridge.dispose());
  const req={id:row.id,email:row.email,plan:row.plan,kind:'api'};
  // 「이번 달 Flow 사용량」 읽기는 환급을 빼지 않는 흠을 고칠 때까지 공식 화면을 부르지 않고 거절한다. 저장된 Flow 값은 그대로다
  assert.equal((await bridge.save({creditRead:{...req,kind:'flow'}})).code,'INVALID_CREDIT_CHECK');
  assert.equal(portalCalls,0);
  assert.equal((await bridge.snapshot()).rows[0].flowUsage,null);
  // 혜택 연결 확인: 도는 동안 둘째 요청은 바쁨, 같은 계정이면 저장한다
  let called=started();
  const pending=bridge.save({creditRead:req});
  const query=await called;
  assert.equal(query.kind,'api');
  assert.equal((await bridge.save({creditRead:req})).code,'CREDIT_CHECK_BUSY');
  respond({ok:true,account:row.email,status:'linked'});
  assert.deepEqual((await pending).rows[0].apiBenefit,{account:row.email,plan:row.plan,checkedAt:NOW,status:'linked',source:'official'});
  // 다른 계정의 답이나, 기다리는 사이 회원이 바꾼 값은 덮지 않는다
  called=started();
  const cross=bridge.save({creditRead:req});
  await called; respond({ok:true,account:'elsewhere@example.com',status:'unlinked'});
  assert.equal((await cross).code,'CREDIT_ACCOUNT_CHANGED');
  called=started();
  const late=bridge.save({creditRead:req});
  await called;
  await bridge.save({creditCheck:{...req,status:'unlinked',source:'official'}});
  respond({ok:true,account:row.email,status:'linked'});
  assert.equal((await late).code,'CREDIT_ACCOUNT_CHANGED');
  assert.deepEqual((await bridge.snapshot()).rows[0].apiBenefit,{account:row.email,plan:row.plan,status:'unlinked',checkedAt:NOW});
  assert.equal(portalCalls,3);
});

test('inherited service names in a damaged board cannot stop checking or removing accounts',async t=>{
  const f=fakeSystem();t.after(()=>{f.service.dispose();fs.rmSync(f.root,{recursive:true,force:true});});
  const services=['__proto__','constructor','toString'];
  writeBoard(f,[...services.map((service,i)=>({id:'damaged-'+i,service,source:'auto'})),{id:'valid',service:'claude',source:'auto'}]);
  const checked=await f.service.check();
  assert.equal(checked.rows.find(row=>row.id==='valid').state,'ok');
  for(let i=0;i<services.length;i++){
    const result=await f.service.save({remove:'damaged-'+i});
    assert.ok(!result.rows.some(row=>row.id==='damaged-'+i));
  }
  assert.equal((await f.service.snapshot()).rows.length,1);
});

test('removing an account never follows a link out of its folder',async t=>{
  const f=fakeSystem();
  const accounts=path.join(f.root,'data','accounts'),outside=path.join(f.root,'outside');
  fs.mkdirSync(path.join(outside,'sub'),{recursive:true});fs.writeFileSync(path.join(outside,'keep.txt'),'k');fs.writeFileSync(path.join(outside,'sub','keep2.txt'),'k');
  // 계정 폴더 안의 링크가 바깥을 가리키는 경우와, 계정 폴더 자체가 링크인 경우.
  const inner=path.join(accounts,'claude-aaaaaaaa'),linked=path.join(accounts,'claude-bbbbbbbb');
  fs.mkdirSync(path.join(inner,'deep'),{recursive:true});fs.writeFileSync(path.join(inner,'deep','token.json'),'x');
  fs.symlinkSync(outside,path.join(inner,'deep','link-out'),'junction');fs.symlinkSync(outside,linked,'junction');
  writeBoard(f,[{id:'r-aaaaaaaa',service:'claude',source:'auto',folder:'claude-aaaaaaaa',email:'a@example.com'},{id:'r-bbbbbbbb',service:'claude',source:'auto',folder:'claude-bbbbbbbb',email:'b@example.com'}]);
  // 앱이 쓰는 Electron 44.5(Node 24.21)의 fs.rmSync는 junction을 따라가 바깥을 지운다(10-18 실측). 계정 폴더 지우기에 쓰지 않는지 본다.
  t.mock.method(fs,'rmSync',()=>{throw new Error('fs.rmSync must not delete account folders');});
  await f.service.save({remove:'r-aaaaaaaa'});await f.service.save({remove:'r-bbbbbbbb'});
  assert.equal(fs.existsSync(inner),false);assert.equal(fs.existsSync(linked),false);
  assert.equal(fs.readFileSync(path.join(outside,'keep.txt'),'utf8'),'k');assert.equal(fs.readFileSync(path.join(outside,'sub','keep2.txt'),'utf8'),'k');
});

test('a Claude row follows the account its login now belongs to and never doubles another row',async()=>{
  const f=fakeSystem();
  await f.service.useExisting('claude');
  // 회원이 터미널에서 /login으로 기본 로그인을 다른 계정으로 바꿨다.
  f.state.claudeEmail='b@example.com';
  let rows=(await f.service.check()).rows.filter(r=>r.service==='claude');
  assert.deepEqual(rows.map(r=>[r.email,r.state]),[['b@example.com','ok']]);
  // 바뀐 계정이 이미 다른 줄에 있으면 같은 숫자를 두 줄에 세지 않고 알린다.
  const g=fakeSystem();
  writeBoard(g,[{id:'r-default1',service:'claude',source:'auto',folder:null,email:'a@example.com',plan:'max'},{id:'r-folder01',service:'claude',source:'auto',folder:'claude-cccccccc',email:'c@example.com',plan:'max'}]);
  g.state.claudeEmail='c@example.com';
  const by=Object.fromEntries((await g.service.check()).rows.map(r=>[r.id,r]));
  assert.equal(by['r-default1'].state,'error');assert.match(by['r-default1'].stateMessage,/c@example\.com 계정으로 바뀌었는데/);assert.equal(by['r-default1'].email,'a@example.com');
  assert.equal(by['r-folder01'].state,'ok');
});

test('an account connected while a full check runs is read right after it',async()=>{
  const f=fakeSystem();
  await f.service.useExisting('claude');
  // Claude 읽기를 늦추고 그 읽기가 시작된 뒤에 GPT를 연결해, 연결이 반드시 전체 확인 도중(대상이 정해진 뒤)에 끝나게 한다.
  f.state.usageDelay=80;
  const usage=()=>f.calls.filter(c=>c.argv.includes('/usage')).length,before=usage();
  const running=f.service.check();
  for(let i=0;i<400&&usage()===before;i++)await new Promise(r=>setImmediate(r));
  assert.equal((await f.service.useExisting('gpt')).ok,true);
  await running;
  assert.ok(f.calls.filter(c=>c.argv.join(' ').includes('app-server')).length>=2);
  const snap=await f.service.snapshot(),row=snap.rows.find(r=>r.service==='gpt');
  assert.equal(row.state,'ok');assert.equal(row.live.weekly.usedPercent,100);
  // 요약은 판 전체로 센다(한 줄만 다시 읽어도 「1/1」로 줄지 않는다).
  assert.deepEqual([snap.check.total,snap.check.ok],[2,2]);
});

test('Codex without any limit window is a read failure, not a silent ok',async()=>{
  const f=fakeSystem();f.state.codexEmptyLimits=true;
  assert.equal((await f.service.useExisting('gpt')).ok,true);
  const snap=await f.service.snapshot(),row=snap.rows.find(r=>r.service==='gpt');
  assert.equal(row.state,'error');assert.match(row.stateMessage,/사용 한도를 알려 주지 않았습니다/);
  assert.deepEqual([snap.check.total,snap.check.ok],[1,0]);
});

test('the default Higgsfield login is read as is and its selected workspace is never changed',async()=>{
  const f=fakeSystem();f.state.defaultHiggsNoWorkspace=true;
  assert.deepEqual(await f.service.useExisting('higgsfield'),{ok:false,code:'NO_WORKSPACE'});
  assert.ok(!f.calls.some(c=>c.argv[0]==='workspace'));
});

test('importing the default login of an account already connected in its own folder keeps that folder',async()=>{
  const f=fakeSystem({claudeLoggedIn:false});
  const started=await f.service.startLogin('claude',{email:'member@example.com'});
  const folder=f.calls.find(c=>c.argv.includes('login')).options.env.CLAUDE_CONFIG_DIR;
  await new Promise(r=>setImmediate(r));
  f.service.submitCode(started.id,'abcDEF123456#state');
  await settle(f);
  assert.equal((await f.service.useExisting('claude')).ok,true);
  const rows=(await f.service.snapshot()).rows.filter(r=>r.service==='claude');
  assert.deepEqual(rows.map(r=>[r.email,r.folder]),[['member@example.com',true]]);assert.ok(fs.existsSync(folder));
});

test('a new Typecast key entered from the row it replaces updates that row instead of adding one',async()=>{
  const tc=fakeTypecast(),f=fakeSystem({fetch:tc.fetch,secrets:tc.secrets});
  const first=await f.service.connectKey('typecast',tc.good);const id=first.id;
  tc.state.valid.clear();
  assert.equal((await f.service.check()).rows.find(r=>r.id===id).state,'needs-login');
  const fresh='tc-new-key-0987654321';tc.state.valid.add(fresh);
  const replaced=await f.service.connectKey('typecast',fresh,{replace:id});
  assert.deepEqual(replaced.snapshot.rows.filter(r=>r.service==='typecast').map(r=>[r.id,r.keyHint,r.state]),[[id,'…4321','ok']]);
  const accounts=path.join(f.root,'data','accounts');
  assert.equal(fs.readdirSync(accounts).filter(n=>n.startsWith('typecast-')).length,1);
  assert.equal((await f.service.check()).rows.find(r=>r.id===id).state,'ok');
  assert.equal(tc.state.calls.at(-1).options.headers['X-API-KEY'],fresh);
});

test('a board file that cannot be read is never replaced by an empty board',async()=>{
  const f=fakeSystem();
  const boardFile=path.join(f.root,'data','board.json');
  // 다른 프로그램이 잡고 있는 것처럼 ENOENT가 아닌 오류로 읽기가 실패한다.
  fs.mkdirSync(boardFile,{recursive:true});
  assert.deepEqual(await f.service.snapshot(),{ok:false,code:'BOARD_BUSY'});
  assert.deepEqual(await f.service.save({settings:{usdKrw:1380}}),{ok:false,code:'BOARD_BUSY'});
  // 사무실의 매주 읽기는 판을 못 읽을 때 던지지 않고 「모름」으로 받는다(검수 P2-5).
  assert.deepEqual(f.service.officeQuota('claude',Date.now()),{});
  assert.ok(fs.statSync(boardFile).isDirectory());
  fs.rmdirSync(boardFile);
  writeBoard(f,[{id:'m-suno0001',service:'suno',source:'manual',label:'Suno',kind:'credit'}]);
  assert.equal((await f.service.snapshot()).rows.length,1);
  // 깨진 파일은 옆에 남긴 뒤에만 새로 시작한다.
  const g=fakeSystem(),dir=path.join(g.root,'data');
  fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'board.json'),'{"rows":[{"id":"m-');
  assert.equal((await g.service.snapshot()).rows.length,0);
  const kept=fs.readdirSync(dir).filter(n=>n.startsWith('board.json.broken-'));
  assert.equal(kept.length,1);assert.equal(fs.readFileSync(path.join(dir,kept[0]),'utf8'),'{"rows":[{"id":"m-');
});

test('closing the console window without signing in ends the login, and cancel closes a live window',async()=>{
  const f=fakeSystem({geminiLoggedIn:false});
  assert.equal((await f.service.startLogin('gemini')).ok,true);
  f.state.consoles.at(-1).close();
  for(let i=0;i<60&&f.changes.at(-1)?.login?.stage==='console';i++)await new Promise(r=>setImmediate(r));
  const last=f.changes.at(-1).login;assert.equal(last.stage,'error');assert.match(last.message,/검은 창이 닫혔/);
  // 취소는 런처가 살아 있을 때(창 프로세스를 쥐고 있어 PID가 재사용되지 않을 때)만 창 PID를 묶음째 끈다.
  const again=await f.service.startLogin('gemini'),win=f.state.consoles.at(-1);
  assert.deepEqual(f.service.cancelLogin(again.id),{ok:true});
  for(let i=0;i<20&&!f.state.killed.length;i++)await new Promise(r=>setImmediate(r));
  assert.deepEqual(f.state.killed,[`/PID ${win.windowPid} /T /F`]);
  f.service.dispose();
});

/* ---------- 잠깐 연결이 끊겼을 때 「다시 로그인」을 잘못 띄우지 않기(10-18) ---------- */
test('a sign-in that only looks lost for a moment is read again instead of asking to log in',async()=>{
  const f=fakeSystem();
  assert.equal((await f.service.useExisting('gpt')).ok,true);
  // 연결이 잠깐 흔들려 Codex가 계정을 한 번 못 줬다: 인터넷이 닿는지 보고, 한 번 더 읽어 그대로 읽힌다.
  f.state.codexNoAccountTimes=1;
  let row=(await f.service.check()).rows.find(r=>r.service==='gpt');
  assert.equal(row.state,'ok');assert.deepEqual(f.state.reachCalls,['https://auth.openai.com/']);
  // 인터넷이 안 닿으면 「다시 로그인」 대신 연결 문제로 알리고, 마지막으로 읽은 숫자는 그대로 둔다.
  f.state.codexNoAccountTimes=2;f.state.online=false;
  row=(await f.service.check()).rows.find(r=>r.service==='gpt');
  assert.equal(row.state,'error');assert.match(row.stateMessage,/인터넷에 연결되지 않아/);assert.equal(row.live.weekly.usedPercent,100);
  // 인터넷이 닿는데 다시 읽어도 계정이 없을 때만 「다시 로그인」이다.
  f.state.codexNoAccountTimes=2;f.state.online=true;
  row=(await f.service.check()).rows.find(r=>r.service==='gpt');
  assert.equal(row.state,'needs-login');
});

test('Claude saying its token expired while the internet is down is a connection problem, not a lost login',async()=>{
  const f=fakeSystem();
  await f.service.useExisting('claude');
  f.state.claudeExpiredTimes=1;f.state.online=false;
  let row=(await f.service.check()).rows.find(r=>r.service==='claude');
  assert.equal(row.state,'error');assert.match(row.stateMessage,/로그인이 풀린 것은 아닐 수 있습니다/);
  assert.deepEqual(f.state.reachCalls,['https://api.anthropic.com/']);
  f.state.online=true;
  row=(await f.service.check()).rows.find(r=>r.service==='claude');
  assert.equal(row.state,'ok');
});

test('a Typecast key the server rejects asks to reconnect right away without probing',async()=>{
  const tc=fakeTypecast(),f=fakeSystem({fetch:tc.fetch,secrets:tc.secrets});
  const {id}=await f.service.connectKey('typecast',tc.good);
  tc.state.valid.clear();
  assert.equal((await f.service.check()).rows.find(r=>r.id===id).state,'needs-login');
  assert.deepEqual(f.state.reachCalls,[]);
});

test('a Claude login that is really gone is told apart from a usage screen that only failed to read',async()=>{
  const f=fakeSystem();
  await f.service.useExisting('claude');
  const usageCalls=()=>f.calls.filter(c=>c.argv.includes('/usage'));
  // 파이프로 부르면 로그인이 없어도 비용 요약만 나온다(실제 Claude Code 2.1.302). auth status가 로그인 없음이라고 하면
  // 인터넷이 닿는지 보고 한 번 더 읽은 뒤 「다시 로그인」이다.
  f.state.claudeUsageOverride='Total cost:            $0.0000\nTotal duration (API):  0s\n';
  f.state.claudeAuthOverride=JSON.stringify({loggedIn:false,authMethod:'none'});
  let row=(await f.service.check()).rows.find(r=>r.service==='claude');
  assert.equal(row.state,'needs-login');assert.equal(usageCalls().length,3);
  // auth status를 못 읽었으면 로그인이 풀렸다고 단정하지 않는다.
  f.state.claudeAuthOverride='garbled';
  row=(await f.service.check()).rows.find(r=>r.service==='claude');
  assert.equal(row.state,'error');assert.match(row.stateMessage,/사용량 화면을 읽지 못했습니다/);
  // 로그인돼 있는데 구독이 없으면(API 키 로그인) 그렇게 알린다.
  f.state.claudeAuthOverride=JSON.stringify({loggedIn:true,authMethod:'apiKey',subscriptionType:null});
  row=(await f.service.check()).rows.find(r=>r.service==='claude');
  assert.equal(row.state,'error');assert.match(row.stateMessage,/구독 한도가 없습니다/);
  // 구독 계정이 숫자만 못 읽혔으면(첫 줄 「You are currently using your subscription …」만 옴) 구독이 없다고 하지 않는다(10-29 Max 계정 셋).
  f.state.claudeUsageOverride='You are currently using your subscription to power your Claude Code usage\n\nCould not load usage data.\n';
  f.state.claudeAuthOverride=JSON.stringify({loggedIn:true,email:f.state.claudeEmail,subscriptionType:'max'});
  row=(await f.service.check()).rows.find(r=>r.service==='claude');
  // 「Could not load usage data.」는 조회가 실패했다는 명시적 안내라 형식 변경이 아니라 일시 실패(transient)다(아스트라 GA6).
  assert.equal(row.state,'error');assert.equal(row.errorKind,'transient');assert.match(row.stateMessage,/사용량 화면을 읽지 못했습니다/);
  // 12-12 설계 A3: 정상 종료 · 사용량 줄 머리 · 로그인 유지 · 요금제가 모두 맞는데 숫자가 없으면 형식 변경(parse-format)으로 나눈다.
  f.state.claudeUsageOverride='You are currently using your subscription to power your Claude Code usage\n\nCurrent week (all models): ten percent\n';
  row=(await f.service.check()).rows.find(r=>r.service==='claude');
  assert.equal(row.state,'error');assert.equal(row.errorKind,'parse-format');
  assert.equal(row.stateMessage,'로그인은 유지되어 있으나 Claude Code 사용량 형식을 읽지 못했습니다. 앱 업데이트 후 다시 확인해 주세요.');
  f.state.claudeUsageOverride='You are currently using your subscription to power your Claude Code usage\n\nCould not load usage data.\n';
  // auth status를 못 읽었어도 그 첫 줄이면 구독이 있는 것이다. 다른 글이 구독·요금제를 말하면 예전처럼 구독 없음으로 본다.
  f.state.claudeAuthOverride='garbled';
  row=(await f.service.check()).rows.find(r=>r.service==='claude');
  assert.match(row.stateMessage,/사용량 화면을 읽지 못했습니다/);
  f.state.claudeUsageOverride='/usage is only available for subscription plans\n';
  row=(await f.service.check()).rows.find(r=>r.service==='claude');
  assert.match(row.stateMessage,/구독 한도가 없습니다/);
  // 못 읽었을 때 인터넷이 닿지 않으면 까닭을 짐작하지 않고 연결을 말한다.
  f.state.online=false;f.state.reachCalls.length=0;
  row=(await f.service.check()).rows.find(r=>r.service==='claude');
  assert.equal(row.state,'error');assert.match(row.stateMessage,/인터넷에 연결되지 않아/);assert.deepEqual(f.state.reachCalls,['https://api.anthropic.com/']);
  f.state.online=true;
  // 공식 프로그램의 표준입력은 바로 닫는다(열어 두면 Claude Code가 입력을 3초 기다린다).
  assert.ok(usageCalls().every(c=>c.child.stdinEnded));
});

/* ---------- 사용 기록 · 팁 반응 · 자동 읽기 ---------- */
test('keeps a numbers-only usage record on this PC and shows the 7-day bars',async()=>{
  const f=fakeSystem();
  await f.service.useExisting('claude');await f.service.useExisting('higgsfield');
  const after=await f.service.check();
  const file=path.join(f.root,'data','history.jsonl');
  const lines=fs.readFileSync(file,'utf8').trim().split('\n').map(line=>JSON.parse(line));
  // 한 줄은 읽은 숫자뿐이다(이메일·토큰·폴더 없음).
  assert.ok(lines.length>=2);
  assert.ok(lines.every(line=>Object.keys(line).every(key=>['t','id','s','p','w','wr','c','h'].includes(key))));
  assert.ok(!fs.readFileSync(file,'utf8').includes('@'));
  // h: 한도형의 5시간 %(2차, 요금제 맞추기가 5시간 막힘을 센다). 크레딧형 줄에는 없다.
  assert.ok(lines.some(line=>line.s==='claude'&&line.w===31&&line.h===51)&&lines.some(line=>line.s==='higgsfield'&&line.c===0.22&&!('h' in line)));
  // 지금 창(10/15 10:59 시작)의 31%가 지난 7일 막대에 들어가고, 기록이 막 시작돼 「일부」·비교 없음이다.
  assert.deepEqual(after.usage.services.claude.bars[4],{v:31,partial:true});
  assert.equal(after.usage.services.claude.base,null);
  assert.equal(after.usage.services.higgsfield.bars[4].v,0);
  // 다시 띄운 본체도 같은 기록을 읽는다.
  const reread=createAiSubscriptions({root:path.join(f.root,'data'),platform:'win32',env:{},home:path.join(f.root,'home'),spawn:()=>{throw new Error('no spawn');},now:()=>NOW});
  assert.equal((await reread.snapshot()).usage.services.claude.bars[4].v,31);
});

test('remembers tip answers without making tips come back more often',async()=>{
  const f=fakeSystem(),DAY=864e5;
  let snap=await f.service.save({tip:{key:'spike:higgsfield',action:'helpful'}});
  assert.equal(snap.settings.tips['spike:higgsfield'].until,NOW+7*DAY);
  snap=await f.service.save({tip:{key:'spike:higgsfield',action:'stop'}});
  assert.equal(snap.settings.tips['spike:higgsfield'].until,NOW+28*DAY);assert.equal(snap.settings.tips['spike:higgsfield'].stops,1);
  snap=await f.service.save({tip:{key:'spike:higgsfield',action:'stop'}});
  assert.equal(snap.settings.tips['spike:higgsfield'].until,NOW+84*DAY);
  assert.equal((await f.service.save({tip:{key:'__proto__',action:'stop'}})).code,'INVALID_REQUEST');
  assert.equal((await f.service.save({tip:{key:'spike:higgsfield',action:'more'}})).code,'INVALID_REQUEST');
});

test('forgets the usage record of a removed account',async()=>{
  const f=fakeSystem();
  await f.service.useExisting('claude');await f.service.useExisting('higgsfield');
  const higgs=(await f.service.check()).rows.find(row=>row.service==='higgsfield');
  await f.service.save({remove:higgs.id});
  const lines=fs.readFileSync(path.join(f.root,'data','history.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line));
  assert.ok(lines.length>0&&lines.every(line=>line.id!==higgs.id));
});

test('reads by itself every 6 hours, 10 minutes before a weekly reset and on a billing morning',async()=>{
  const HOUR=3600e3,start=new Date(2026,9,19,8,0).getTime(),reset=start+3*HOUR;
  const make=({check,clock})=>{
    const root=makeTmp('synk-subs-auto-');fs.mkdirSync(path.join(root,'data'));
    fs.writeFileSync(path.join(root,'data','board.json'),JSON.stringify({version:1,settings:{usdKrw:1400},check:{at:check,total:2,ok:2},rows:[
      {id:'r-a',service:'claude',source:'auto',label:'Claude',kind:'weekly',state:'ok',stateAt:check,live:{readAt:check,weekly:{usedPercent:14,resetsAt:reset}}},
      {id:'r-t',service:'typecast',source:'auto',label:'Typecast',kind:'credit',state:'ok',stateAt:check,billDay:20,keyHint:'FjrE',live:{readAt:check,credits:5}},
      // 지금 로그인되지 않은 Gemini 계정은 초기화 10분 전 읽기를 하지 않는다(읽어도 다른 계정이 읽힌다).
      {id:'r-g',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'elsewhere',stateAt:check,email:'family@example.com',live:{readAt:check,weekly:{usedPercent:5,resetsAt:reset}}}]}));
    return createAiSubscriptions({root:path.join(root,'data'),platform:'win32',env:{},home:path.join(root,'home'),spawn:()=>{throw new Error('no spawn');},now:()=>clock});
  };
  const s=make({check:start-HOUR,clock:start});
  assert.equal(await s.autoDue(start),null);                       // 한 시간 전에 읽음
  assert.equal(await s.autoTick(),null);
  assert.deepEqual(await s.autoDue(reset-5*60e3),{ids:['r-a']});   // 초기화 10분 전 안, 그 뒤로 안 읽음
  assert.equal(await s.autoDue(reset+60e3),null);                  // 초기화가 지나면 다음 때(6시간)를 기다린다
  assert.deepEqual(await s.autoDue(start-HOUR+6*HOUR),{});          // 마지막 확인에서 6시간
  // 확인 때가 지금보다 1분 넘게 뒤면(PC 시계를 뒤로 돌림) 따라잡기를 기다리지 않고 바로 전체를 읽는다. 1분 안의 어긋남은 그대로 기다린다(0.6.5 검수 후속)
  assert.deepEqual(await make({check:start+HOUR,clock:start}).autoDue(start),{});
  assert.equal(await make({check:start+30e3,clock:start}).autoDue(start),null);
  // 결제일(20일) 아침: 그날 9시 전에 읽었으면 9시 뒤 첫 때에 전체를 읽는다. 9시 뒤에 읽었으면 다시 안 읽는다.
  const bill=new Date(2026,9,20,9,30).getTime();
  assert.deepEqual(await make({check:new Date(2026,9,20,8,0).getTime(),clock:bill}).autoDue(bill),{});
  assert.equal(await make({check:new Date(2026,9,20,9,10).getTime(),clock:bill}).autoDue(bill),null);
  // 하루 막대(11-02 Fable F1): 자정 10분 전 안이면 그 뒤로 안 읽었을 때 전체를, 날짜가 바뀐 뒤 첫 때에 또 전체를 읽는다(그날 이미 읽었으면 6시간을 기다린다).
  const evening=new Date(2026,9,20,20,0).getTime(),late=new Date(2026,9,20,23,55).getTime(),after=new Date(2026,9,21,0,2).getTime();
  assert.equal(await make({check:evening,clock:evening+HOUR}).autoDue(evening+HOUR),null);
  assert.deepEqual(await make({check:evening,clock:late}).autoDue(late),{});
  assert.equal(await make({check:new Date(2026,9,20,23,51).getTime(),clock:late}).autoDue(late),null);
  assert.deepEqual(await make({check:new Date(2026,9,20,23,51).getTime(),clock:after}).autoDue(after),{});
  assert.equal(await make({check:new Date(2026,9,21,0,1).getTime(),clock:after}).autoDue(after),null);
  // 계정을 하나도 연결하지 않았으면 읽지 않는다.
  const empty=fakeSystem();assert.equal(await empty.service.autoDue(NOW),null);
});

test('an automatic read stays quiet on screen and gives way to a member\'s check',async()=>{
  const f=fakeSystem();
  await f.service.useExisting('claude');await f.service.useExisting('higgsfield');
  const first=f.changes.length;
  await f.service.check({quiet:true});
  const during=f.changes.slice(first);
  // 화면에는 「확인 중」·진행 수가 안 보이고, 마지막 알림까지 quiet가 달려 숫자를 굴리지 않는다.
  assert.ok(during.length>0&&during.every(s=>s.checking===false&&s.progress===null&&s.quiet===true));
  assert.equal((await f.service.snapshot()).quiet,false);
  // 자동 읽기 중에 회원이 「지금 확인」을 누르면 그때부터 진행이 보인다.
  f.state.usageDelay=30;const mark=f.changes.length;
  const auto=f.service.check({quiet:true});await new Promise(r=>setTimeout(r,5));
  const member=await f.service.check();await auto;
  assert.ok(f.changes.slice(mark).some(s=>s.checking===true&&s.quiet===false));
  assert.equal(member.checking,false);
});

test('rested tips come back with one press',async()=>{
  const f=fakeSystem();
  await f.service.save({tip:{key:'spike:higgsfield',action:'stop'}});await f.service.save({tip:{key:'pace:claude',action:'helpful'}});
  const snap=await f.service.save({tip:{action:'reset'}});
  assert.deepEqual(snap.settings.tips,{});
});

test('reads Codex reset passes with their expiry and never asks Codex to use one',async()=>{
  const sec=t=>Math.floor(t/1000),D=864e5;
  // codex-cli 0.163.0 app-server 규격: 개수(availableCount)는 늘, 만료일은 백엔드가 줄 때만. 쓸 수 있는 것의 만료 시각만 남긴다.
  assert.equal(codexResets(null),null);
  assert.equal(codexResets({credits:[]}),null);
  assert.deepEqual(codexResets({availableCount:0,credits:[]},NOW),{count:0,until:[]});
  assert.deepEqual(codexResets({availableCount:1,credits:null},NOW),{count:1,until:null});
  const mixed=codexResets({availableCount:3,credits:[
    {id:'a',status:'available',resetType:'codexRateLimits',grantedAt:sec(NOW-D),expiresAt:sec(NOW+5*D),title:'Full reset',description:'x'},
    {id:'b',status:'redeemed',resetType:'codexRateLimits',grantedAt:sec(NOW-D),expiresAt:sec(NOW+D)},
    {id:'c',status:'available',resetType:'codexRateLimits',grantedAt:sec(NOW-D),expiresAt:sec(NOW+2*D)},
    {id:'d',status:'available',resetType:'codexRateLimits',grantedAt:sec(NOW-D),expiresAt:null},
    {id:'e',status:'available',resetType:'codexRateLimits',grantedAt:sec(NOW-9*D),expiresAt:sec(NOW-60)}]},NOW);
  assert.deepEqual(mixed,{count:3,until:[sec(NOW+2*D)*1000,sec(NOW+5*D)*1000]});
  // 계정판 읽기: 같은 rateLimits 응답에서 읽어 숫자만 남긴다(ID·제목·설명은 화면으로 보내지 않는다).
  const f=fakeSystem();
  f.state.codexResetCredits={availableCount:1,credits:[{id:'credit-1',status:'available',resetType:'codexRateLimits',grantedAt:sec(NOW-D),expiresAt:sec(NOW+3*D),title:'Full reset',description:'Promo grant'}]};
  assert.equal((await f.service.useExisting('gpt')).ok,true);
  const snap=await f.service.snapshot(),row=snap.rows.find(r=>r.service==='gpt');
  assert.deepEqual(row.live.resets,{count:1,until:[sec(NOW+3*D)*1000]});
  assert.ok(!JSON.stringify(snap).includes('credit-1')&&!JSON.stringify(snap).includes('Promo grant'));
  // 초기화권을 쓰는 요청(account/rateLimitResetCredit/consume)은 보내지 않는다.
  assert.ok(f.stdinWrites.some(t=>/account\/rateLimits\/read/.test(t)));
  assert.ok(!f.stdinWrites.some(t=>/rateLimitResetCredit/.test(t)));
  // 초기화권 칸이 없는 옛 응답은 0장이 아니라 「모름」(null)이다.
  const old=fakeSystem();
  assert.equal((await old.service.useExisting('gpt')).ok,true);
  assert.equal((await old.service.snapshot()).rows.find(r=>r.service==='gpt').live.resets,null);
});

test('Claude reset passes are typed in by the member and kept only on Claude rows',async()=>{
  const f=fakeSystem(),D=864e5;
  assert.equal((await f.service.useExisting('claude')).ok,true);assert.equal((await f.service.useExisting('gpt')).ok,true);
  let snap=await f.service.snapshot();
  const claude=snap.rows.find(r=>r.service==='claude').id,gpt=snap.rows.find(r=>r.service==='gpt').id;
  const get=id=>snap.rows.find(r=>r.id===id);
  snap=await f.service.save({row:{id:claude,passCount:2.4,passUntil:NOW+3*D}});
  assert.deepEqual([get(claude).passCount,get(claude).passUntil],[2,NOW+3*D]);
  // 다 쓰면 개수 0 · 만료 때 비움. 범위를 벗어난 값은 받지 않는다.
  snap=await f.service.save({row:{id:claude,passCount:0,passUntil:null}});
  assert.deepEqual([get(claude).passCount,get(claude).passUntil],[0,null]);
  snap=await f.service.save({row:{id:claude,passCount:99}});assert.equal(get(claude).passCount,null);
  // GPT 줄은 Codex가 알려 주는 값만 쓰므로 직접 넣은 개수를 받지 않는다.
  snap=await f.service.save({row:{id:gpt,passCount:3,passUntil:NOW+D}});
  assert.deepEqual([get(gpt).passCount,get(gpt).passUntil],[null,null]);
  // 팁 반응은 초기화권 팁(pass:서비스)도 받는다.
  snap=await f.service.save({tip:{key:'pass:claude',action:'stop'}});assert.equal(snap.settings.tips['pass:claude'].stops,1);
  // 쓰는 곳·공식 안내는 고정 주소로만 열고, 화면 쪽 허용 목록(preload)과 본체 목록이 같다.
  assert.deepEqual(await f.service.openHelp('claude-usage'),{ok:true});assert.equal(f.opened.at(-1),'https://claude.ai/settings/usage');
  assert.deepEqual(await f.service.openHelp('codex-resets'),{ok:true});assert.match(f.opened.at(-1),/^https:\/\/help\.openai\.com\/en\/articles\/20001498-/);
  assert.deepEqual(await f.service.openHelp('claude-resets'),{ok:true});assert.match(f.opened.at(-1),/^https:\/\/support\.claude\.com\/en\/articles\/17007452-/);
  const preload=fs.readFileSync(path.join(__dirname,'..','src','preload.cjs'),'utf8');
  const allowed=JSON.parse(/SUBSCRIPTION_HELP=(\[[^\]]*\])/.exec(preload)[1].replace(/'/g,'"'));
  assert.deepEqual([...allowed].sort(),Object.keys(HELP_LINKS).sort());
});

test('API credits are typed in by the member on Claude and GPT rows, rounded to the cent and stamped when saved',async()=>{
  const f=fakeSystem(),D=864e5;
  assert.equal((await f.service.useExisting('claude')).ok,true);assert.equal((await f.service.useExisting('gpt')).ok,true);
  let snap=await f.service.snapshot();
  const claude=snap.rows.find(r=>r.service==='claude').id,gpt=snap.rows.find(r=>r.service==='gpt').id;
  const get=id=>snap.rows.find(r=>r.id===id),api=id=>[get(id).apiCredit,get(id).apiCreditUntil,get(id).apiCreditAt];
  snap=await f.service.save({row:{id:claude,apiCredit:199.004,apiCreditUntil:NOW+7*D}});
  assert.deepEqual(api(claude),[199,NOW+7*D,NOW]);
  // 날짜만 고치면 넣은 때는 그대로, 금액을 비우면 넣은 때도 비운다. 범위를 벗어난 금액은 받지 않는다.
  snap=await f.service.save({row:{id:claude,apiCreditUntil:NOW+8*D}});assert.deepEqual(api(claude),[199,NOW+8*D,NOW]);
  snap=await f.service.save({row:{id:claude,apiCredit:null,apiCreditUntil:null}});assert.deepEqual(api(claude),[null,null,null]);
  snap=await f.service.save({row:{id:claude,apiCredit:-5}});assert.deepEqual(api(claude),[null,null,null]);
  snap=await f.service.save({row:{id:claude,apiCredit:1e6,apiCreditUntil:NOW+7*D}});assert.deepEqual(api(claude),[null,null,null]);
  // 같은 줄에 다른 계정이 로그인되면 앞 계정을 보고 넣은 초기화권·API 크레딧을 비운다. 같은 계정(대소문자만 다름)이면 그대로 둔다.
  snap=await f.service.save({row:{id:claude,apiCredit:150,apiCreditUntil:NOW+7*D,passCount:1,passUntil:NOW+2*D}});
  f.state.claudeEmail='MEMBER@example.com';snap=await f.service.check([claude]);
  assert.deepEqual([...api(claude),get(claude).passCount],[150,NOW+7*D,NOW,1]);
  f.state.claudeEmail='other@example.com';snap=await f.service.check([claude]);
  assert.deepEqual([get(claude).email,...api(claude),get(claude).passCount,get(claude).passUntil],['other@example.com',null,null,null,null,null]);
  // GPT 줄도 같은 칸을 받는다(10-29 — Pro 요금제의 OpenAI API 조직 크레딧). 금액을 비우면 같이 비운다.
  snap=await f.service.save({row:{id:gpt,apiCredit:59.404,apiCreditUntil:NOW+10*D}});
  assert.deepEqual(api(gpt),[59.4,NOW+10*D,NOW]);
  snap=await f.service.save({row:{id:gpt,apiCredit:null}});assert.deepEqual(api(gpt),[null,null,null]);
  // 받지 않는 서비스(Higgsfield 크레딧형)는 칸을 받지 않는다(넣은 때도 찍지 않는다).
  assert.equal((await f.service.useExisting('higgsfield')).ok,true);snap=await f.service.snapshot();
  const higgs=snap.rows.find(r=>r.service==='higgsfield').id;
  snap=await f.service.save({row:{id:higgs,apiCredit:50,apiCreditUntil:NOW+D}});
  assert.deepEqual(api(higgs),[null,null,null]);
  // 결제 화면과 공식 안내는 고정 주소로만 연다.
  assert.deepEqual(await f.service.openHelp('claude-console-billing'),{ok:true});assert.equal(f.opened.at(-1),'https://platform.claude.com/settings/billing');
  assert.deepEqual(await f.service.openHelp('claude-api-credits'),{ok:true});assert.equal(f.opened.at(-1),'https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers');
  assert.deepEqual(await f.service.openHelp('gpt-credit-grants'),{ok:true});assert.equal(f.opened.at(-1),'https://platform.openai.com/settings/organization/billing/credit-grants');
  assert.deepEqual(await f.service.openHelp('gpt-api-credits'),{ok:true});assert.equal(f.opened.at(-1),'https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions');
});

test('Gemini rows take a member-picked plan, Flow credits with a refill time and Cloud credits without an expiry',async()=>{
  const f=fakeSystem(),D=864e5;
  assert.equal((await f.service.useExisting('gemini')).ok,true);
  let snap=await f.service.snapshot();
  const id=snap.rows.find(r=>r.service==='gemini').id,get=()=>snap.rows.find(r=>r.id===id);
  // 요금제(11-02 — agy는 등급을 알려 주지 않는다): 정해진 이름만(가족 공유 포함), 모르는 값이면 아무것도 바꾸지 않고 거절한다. 비우면(null) 고르지 않음.
  snap=await f.service.save({row:{id,plan:'ultra_20x'}});assert.equal(get().plan,'ultra_20x');
  assert.deepEqual(await f.service.save({row:{id,plan:'ultra_99x',price:1}}),{ok:false,code:'INVALID_REQUEST'});
  snap=await f.service.snapshot();assert.deepEqual([get().plan,get().price],['ultra_20x',null]);
  snap=await f.service.save({row:{id,plan:'family'}});assert.equal(get().plan,'family');
  snap=await f.service.save({row:{id,plan:null}});assert.equal(get().plan,null);
  // 읽기는 Gemini 요금제를 주지 않아 고른 값이 남는다.
  snap=await f.service.save({row:{id,plan:'ultra_20x'}});snap=await f.service.check([id]);assert.deepEqual([get().state,get().plan],['ok','ultra_20x']);
  // Flow 크레딧: 정수 개수와 다시 차는 때, 넣은 때는 본체가 찍는다. 비우면 다시 차는 때도 비우고, 범위를 벗어난 개수는 받지 않는다.
  const flow=()=>[get().flowCredit,get().flowCreditUntil,get().flowCreditAt];
  snap=await f.service.save({row:{id,flowCredit:25038.4,flowCreditUntil:NOW+29*D}});assert.deepEqual(flow(),[25038,NOW+29*D,NOW]);
  snap=await f.service.save({row:{id,flowCredit:null}});assert.deepEqual(flow(),[null,null,null]);
  snap=await f.service.save({row:{id,flowCredit:2e7,flowCreditUntil:NOW+D}});assert.deepEqual(flow(),[null,null,null]);
  // Cloud(API) 크레딧: 금액만 — 받은 달마다 12개월씩 차례로 사라져 만료 날짜는 Gemini 줄에 저장하지 않는다(Fable 설계 검토 P1-1).
  const api=()=>[get().apiCredit,get().apiCreditUntil,get().apiCreditAt];
  snap=await f.service.save({row:{id,apiCredit:55.5,apiCreditUntil:NOW+7*D}});assert.deepEqual(api(),[55.5,null,NOW]);
  // 다른 Google 계정으로 agy를 바꾸면 그 계정 줄이 새로 생기고, 앞 계정 줄은 고른 요금제 · 넣은 크레딧을 그대로 둔 채 「지금 로그인 안 됨」이 된다.
  snap=await f.service.save({row:{id,flowCredit:900,flowCreditUntil:NOW+9*D}});
  f.state.geminiEmail='family@example.com';snap=await f.service.check();
  const other=snap.rows.find(r=>r.service==='gemini'&&r.email==='family@example.com');
  assert.deepEqual([other.plan,other.flowCredit,other.apiCredit],[null,null,null]);
  assert.deepEqual([get().state,get().plan,get().flowCredit,get().apiCredit],['elsewhere','ultra_20x',900,55.5]);
  // 다른 서비스 줄은 요금제를 손으로 바꾸지 못한다(Claude · GPT는 공식 프로그램이 알려 준다).
  assert.equal((await f.service.useExisting('claude')).ok,true);snap=await f.service.snapshot();
  const claude=snap.rows.find(r=>r.service==='claude');
  snap=await f.service.save({row:{id:claude.id,plan:'pro',flowCredit:5}});
  assert.deepEqual([snap.rows.find(r=>r.id===claude.id).plan,snap.rows.find(r=>r.id===claude.id).flowCredit],[claude.plan,null]);
  // 새 안내는 고정 주소로만 연다.
  assert.deepEqual(await f.service.openHelp('gemini-api-credits'),{ok:true});assert.equal(f.opened.at(-1),'https://aistudio.google.com/learn/use-google-ai-plan-credits-in-ai-studio');
  assert.deepEqual(await f.service.openHelp('gemini-ai-studio-billing'),{ok:true});assert.equal(f.opened.at(-1),'https://aistudio.google.com/billing');
  assert.deepEqual(await f.service.openHelp('gemini-dev-benefits'),{ok:true});assert.equal(f.opened.at(-1),'https://me.developers.google.com/benefits');
  assert.deepEqual(await f.service.openHelp('flow-app'),{ok:true});assert.equal(f.opened.at(-1),'https://flow.google.com/');
  assert.deepEqual(await f.service.openHelp('flow-credits'),{ok:true});assert.equal(f.opened.at(-1),'https://support.google.com/flow/answer/16526234');
});

test('keeps the chosen tip goal and the tips-off switch, and refuses anything else',async()=>{
  const f=fakeSystem();
  let snap=await f.service.save({settings:{goal:'save'}});assert.equal(snap.settings.goal,'save');
  snap=await f.service.save({settings:{tipsOff:true}});assert.equal(snap.settings.tipsOff,true);assert.equal(snap.settings.goal,'save');
  snap=await f.service.save({settings:{goal:null,tipsOff:false}});assert.equal(snap.settings.goal,null);assert.equal(snap.settings.tipsOff,false);
  // 모르는 목표·참거짓이 아닌 스위치는 아무것도 바꾸지 않고 거절한다(같이 온 환율도 그대로).
  assert.equal((await f.service.save({settings:{goal:'upsell',usdKrw:2000}})).code,'INVALID_REQUEST');
  assert.equal((await f.service.save({settings:{tipsOff:'yes'}})).code,'INVALID_REQUEST');
  snap=await f.service.snapshot();assert.equal(snap.settings.usdKrw,1400);
  // 요금제 맞추기(size)·안 쓰는 구독(idle) 팁도 반응을 받는다.
  assert.equal((await f.service.save({tip:{key:'size:claude',action:'stop'}})).settings.tips['size:claude'].stops,1);
  assert.equal((await f.service.save({tip:{key:'idle:typecast',action:'helpful'}})).settings.tips['idle:typecast'].helpful,1);
});

/* ---------- 3차(10-19): 요금표 · 결제 주기 · 한 달 요약 끄기 ---------- */
const {PRICES_URL,DEFAULT_PRICES,validatePrices,mergePrices,toWire,dayStamp}=require('../src/ai-prices.cjs');
// 날짜 차례를 보는 시험은 기본 사본을 처음 확인한 날(10-19 · 10-29 · 11-02)에 묶는다. 공식 요금을 다시 확인해 기본 사본의 날짜만 바뀌어도(12-17) 같은 차례를 본다. 금액과 크레딧은 기본 사본 그대로다.
const FIRST_CHECKED={claude:'2026-10-19',gpt:'2026-10-29',higgsfield:'2026-10-19',typecast:'2026-10-19',gemini:'2026-11-02'};
const FIRST_PRICES={...DEFAULT_PRICES,services:Object.fromEntries(Object.entries(DEFAULT_PRICES.services).map(([k,v])=>[k,{...v,checked:FIRST_CHECKED[k]}]))};
const priceDoc=(services,deals=[])=>({schemaVersion:1,kind:'synk-ai-prices',services,deals});
const claudeEntry=(checked,pro=22)=>({checked,source:'claude-plans',currency:'USD',tax:'included',plans:{pro:{month:pro,year:220},max5x:{month:110},max20x:{month:220}}});

test('the price table keeps only checked, known values and the newer check wins per service',()=>{
  const at=new Date(2026,9,19,12,0).getTime();
  const base=validatePrices(FIRST_PRICES,at);
  // 앱 기본 사본: Claude는 공식 기본값(세전)과 한국 부가세율 10%(화면이 한국 결제 값으로 보인다), Higgsfield(세금 별도, 연간에서 월간으로 못 돌아옴), Typecast API(연간 없음).
  // Max에는 매달 딸려 오는 API 크레딧(달러, 10-28 공식 안내)도 같은 요금제 칸에 둔다. 모양이 틀린 API 크레딧이면 그 요금제를 통째로 버린다.
  assert.deepEqual(base.services.claude.plans,{pro:{month:20,year:200},max5x:{month:100,apiCredit:100},max20x:{month:200,apiCredit:200}});
  assert.deepEqual(validatePrices(priceDoc({claude:{...claudeEntry('2026-10-19'),plans:{max5x:{month:110,apiCredit:-100},max20x:{month:220,apiCredit:200.5}}}}),at),null);
  // GPT(10-29): 한국은 원화 현지 가격이라 월 요금 없이 Pro 세 등급의 API 크레딧만(공식 Pro 100 · 200 · 500). 월 요금도 API 크레딧도 없는 요금제, 모양이 틀린 크레딧, 틀린 월 요금은 버린다.
  const gptAt=new Date(2026,9,29,12,0).getTime(),gptBase=validatePrices(FIRST_PRICES,gptAt);
  assert.deepEqual(gptBase.services.gpt,{checked:'2026-10-29',source:'gpt-api-credits',currency:'USD',tax:null,plans:{prolite:{apiCredit:100},pro:{apiCredit:200},promax:{apiCredit:500}}});
  const gptEntry=plans=>({checked:'2026-10-29',source:'gpt-api-credits',currency:'USD',tax:null,plans});
  assert.deepEqual(validatePrices(priceDoc({gpt:gptEntry({prolite:{},pro:{apiCredit:'200'},promax:{month:-1,apiCredit:500},plus:{apiCredit:20}})}),gptAt),null);
  assert.deepEqual(validatePrices(priceDoc({gpt:gptEntry({pro:{apiCredit:0},promax:{month:500,apiCredit:500}})}),gptAt).services.gpt.plans,{pro:{apiCredit:0},promax:{month:500,apiCredit:500}});
  // GPT 출처는 그 공식 안내 열쇠만(요금표 출처 열쇠를 빌려 쓰지 못한다).
  assert.equal(validatePrices(priceDoc({gpt:{...gptEntry({pro:{apiCredit:200}}),source:'claude-plans'}}),gptAt),null);
  // Gemini(11-02): 한국 원화 요금(부가세 포함) — Ultra 20x ₩300,000은 달러 상한(100,000)에 걸리지 않고 받는다. 요금제마다 매달 딸려 오는
  // Flow 크레딧(개수)과 Google Cloud 크레딧(apiCredit, 달러). Pro는 금액을 확인하지 못해 크레딧만, 모양이 틀린 Flow 크레딧이면 그 요금제를 버린다.
  const gemAt=new Date(2026,10,2,12,0).getTime(),gemBase=validatePrices(FIRST_PRICES,gemAt);
  // 가족 공유로 받는 계정(family)은 따로 내지 않아 ₩0 — 한 달 구독료에 두 번 세지 않는다(Fable 설계 검토 P1-2).
  assert.deepEqual(gemBase.services.gemini,{checked:'2026-11-02',source:'gemini-plans',currency:'KRW',tax:'included',plans:{plus:{month:7500,flowCredits:200},pro:{apiCredit:10,flowCredits:1000},ultra5x:{month:119000,apiCredit:40,flowCredits:10000},ultra20x:{month:300000,apiCredit:100,flowCredits:25000},family:{month:0}}});
  const gemEntry=plans=>({checked:'2026-11-02',source:'gemini-plans',currency:'KRW',tax:'included',plans});
  assert.deepEqual(validatePrices(priceDoc({gemini:gemEntry({ultra20x:{month:300000,flowCredits:2.5},ultra5x:{month:119000,flowCredits:-1},pro:{},plus:{month:200000000}})}),gemAt),null);
  assert.deepEqual(validatePrices(priceDoc({gemini:gemEntry({pro:{flowCredits:1000},ultra20x:{month:300000,flowCredits:0}})}),gemAt).services.gemini.plans,{pro:{flowCredits:1000},ultra20x:{month:300000,flowCredits:0}});
  // 달러 서비스의 상한은 그대로다(Claude 월 $150,000은 버린다).
  assert.equal(validatePrices(priceDoc({claude:{...claudeEntry('2026-10-19'),plans:{max20x:{month:150000}}}}),at),null);
  assert.equal(base.services.claude.tax,'excluded');assert.equal(base.services.claude.krVat,0.1);assert.equal(base.services.higgsfield.annualLock,true);assert.equal(base.services.higgsfield.tax,'excluded');
  // 부가세율 모양이 틀리면 그 서비스를 받지 않는다.
  for(const krVat of [0.5,-0.1,'0.1'])assert.equal(validatePrices(priceDoc({claude:{...claudeEntry('2026-10-19'),krVat}}),at),null);
  // 앱 기본 사본은 PC 시계가 늦어도(확인한 날이 「앞날」로 보여도) 버리지 않는다. 받은 파일은 하루 여유까지만.
  const early=new Date(2026,9,10).getTime();
  assert.equal(validatePrices(DEFAULT_PRICES,early),null);assert.equal(validatePrices(DEFAULT_PRICES,early,{trusted:true}).services.claude.plans.pro.month,20);
  assert.deepEqual(base.services.higgsfield.plans.ultra,{month:129,year:1188,credits:3000});
  assert.equal(base.services.typecast.plans.lite.year,undefined);assert.deepEqual(base.deals,[]);
  // 모양이 다르면 통째로 받지 않는다.
  for(const bad of [null,[],{...priceDoc({claude:claudeEntry('2026-10-19')}),schemaVersion:2},{...priceDoc({claude:claudeEntry('2026-10-19')}),kind:'other'}])assert.equal(validatePrices(bad,at),null);
  // 서비스 한 줄이 틀리면 그 서비스만 버린다: 앞날짜·2026년 전·없는 날짜·모르는 출처(받은 파일이 새 주소를 못 열게)·모르는 통화.
  for(const entry of [claudeEntry('2026-10-25'),claudeEntry('2025-12-31'),claudeEntry('2026-02-30'),{...claudeEntry('2026-10-19'),source:'https://evil.example/'},{...claudeEntry('2026-10-19'),currency:'EUR'}])
    assert.equal(validatePrices(priceDoc({claude:entry,typecast:FIRST_PRICES.services.typecast}),at).services.claude,undefined);
  // 요금제 하나가 틀리면 그 요금제만 버리고, 모르는 서비스·요금제·칸은 버린다.
  const odd=validatePrices(priceDoc({claude:{...claudeEntry('2026-10-19'),plans:{pro:{month:-1},max5x:{month:110,year:'x'},max20x:{month:220,note:'<b>'},team:{month:30}}},openai:claudeEntry('2026-10-19')}),at);
  assert.deepEqual(odd.services,{claude:{checked:'2026-10-19',source:'claude-plans',currency:'USD',tax:'included',plans:{max20x:{month:220}}}});
  // 할인: 날짜·출처·주기가 맞는 것만(62일 넘는 할인, 끝이 시작보다 앞, 모르는 주기·출처·요금제, 범위 밖 %는 버린다).
  const deal={service:'higgsfield',plans:['plus','ultra'],cycle:'year',from:'2026-11-27',until:'2026-12-01',checked:'2026-10-19',source:'higgsfield-pricing',off:30};
  const deals=validatePrices(priceDoc({},[deal,{...deal,until:'2027-02-01'},{...deal,until:'2026-11-26'},{...deal,cycle:'month'},{...deal,source:'claude-plans'},{...deal,plans:['team']},{...deal,off:95},{...deal,service:'gpt'}]),at).deals;
  assert.deepEqual(deals,[deal]);
  // synk.im 공개본은 서비스·출처를 부호로 적는다(배포 점검이 공개 파일의 도구 이름을 막는다). 풀면 앱 기본 사본과 같고, 모르는 부호는 버린다.
  const wireText=JSON.stringify(toWire(DEFAULT_PRICES)),firstWire=JSON.parse(JSON.stringify(toWire(FIRST_PRICES)));
  assert.doesNotMatch(wireText,/claude|higgsfield|typecast|gpt|openai|chatgpt/i);
  assert.deepEqual(validatePrices(firstWire,at),base);
  // GPT 줄은 s4 · s4-credits로 오고 풀면 같은 값이다(10-29 확인한 줄이라 그날 뒤에 받는다). Gemini 줄은 s5 · s5-plans(11-02 확인).
  assert.deepEqual(Object.keys(JSON.parse(wireText).services).sort(),['s1','s2','s3','s4','s5']);
  assert.deepEqual(validatePrices(firstWire,gptAt).services.gpt,gptBase.services.gpt);
  assert.doesNotMatch(wireText,/gemini/i);
  assert.deepEqual(validatePrices(firstWire,gemAt).services.gemini,gemBase.services.gemini);
  // 지금 기본 사본의 공개본도 가장 늦게 확인한 날 뒤에 받으면 풀어서 기본 사본과 같다(공개 도구 ai-prices-public.cjs가 올리기 전에 하는 대조와 같다).
  const wireAt=Math.max(...Object.values(DEFAULT_PRICES.services).map(s=>dayStamp(s.checked)))+12*3600e3;
  assert.deepEqual(validatePrices(JSON.parse(wireText),wireAt),validatePrices(DEFAULT_PRICES,wireAt,{trusted:true}));
  const wireDeal={...deal,service:'s2',source:'s2-pricing'};
  assert.deepEqual(toWire(priceDoc({},[deal])).deals,[wireDeal]);
  assert.deepEqual(validatePrices(priceDoc({s9:claudeEntry('2026-10-19')},[wireDeal,{...wireDeal,service:'s9'},{...wireDeal,source:'s1-plans'}]),at),{services:{},deals:[deal]});
  // 부호와 이름이 한 파일에 같이 있으면 부호 쪽을 쓴다.
  assert.equal(validatePrices(priceDoc({claude:claudeEntry('2026-10-19',30),s1:{...claudeEntry('2026-10-19',25),source:'s1-plans'}}),at).services.claude.plans.pro.month,25);
  // 합치기: 서비스마다 더 최근에 확인한 쪽, 같은 날이면 앞(기본 사본). 같은 할인은 하나만.
  const same=mergePrices(base,validatePrices(priceDoc({claude:claudeEntry('2026-10-19',25),higgsfield:{...DEFAULT_PRICES.services.higgsfield,checked:'2026-10-18'}},[deal]),at));
  assert.equal(same.services.claude.plans.pro.month,20);assert.equal(same.services.higgsfield.checked,'2026-10-19');
  const later=mergePrices(base,validatePrices(priceDoc({claude:claudeEntry('2026-10-20',25)},[deal]),at+864e5));
  assert.equal(later.services.claude.plans.pro.month,25);assert.equal(mergePrices(later,{services:{},deals:[deal]}).deals.length,1);
  // 더 최근 판에 krVat이 빠졌으면 앞 판의 10%를 잇고, 0을 적었으면 0을 따른다(구현 검수 P3-B).
  assert.equal(later.services.claude.krVat,0.1);
  assert.equal(mergePrices(base,validatePrices(priceDoc({claude:{...claudeEntry('2026-10-20',25),krVat:0}}),at+864e5)).services.claude.krVat,0);
  // API 크레딧도: 더 새 판에 그 칸이 빠졌으면 앞 판 값을 잇고(금액은 새 판), 0을 적었으면 0을 따른다(갱신본으로 거두는 길).
  assert.deepEqual(later.services.claude.plans.max20x,{month:220,apiCredit:200});
  const zero=mergePrices(base,validatePrices(priceDoc({claude:{...claudeEntry('2026-10-20',25),plans:{max5x:{month:110},max20x:{month:220,apiCredit:0}}}}),at+864e5));
  assert.deepEqual([zero.services.claude.plans.max5x,zero.services.claude.plans.max20x],[{month:110,apiCredit:100},{month:220,apiCredit:0}]);
  // Flow 크레딧(Gemini 11-02)도 같다 — 금액만 고친 갱신본이 Flow 칸을 빠뜨려도 매달 25,000개를 잇고, 0을 적었으면 0.
  const gemNext=mergePrices(gemBase,validatePrices(priceDoc({gemini:{...gemEntry({ultra20x:{month:310000},ultra5x:{month:119000,apiCredit:40,flowCredits:0}}),checked:'2026-11-03'}}),gemAt+864e5));
  assert.deepEqual([gemNext.services.gemini.plans.ultra20x,gemNext.services.gemini.plans.ultra5x],[{month:310000,apiCredit:100,flowCredits:25000},{month:119000,apiCredit:40,flowCredits:0}]);
});

test('the price table comes from synk.im at most once a day, is checked before it is kept and asks for nothing else',async()=>{
  const root=makeTmp('synk-prices-'),data=path.join(root,'data');
  // 시계는 기본 사본의 Claude 줄을 확인한 다음 날 아침이다. 그날 확인한 갱신본이 기본 사본을 덮는 차례를 본다(기본 사본 날짜가 바뀌어도 같은 차례).
  const [cy,cm,cd]=DEFAULT_PRICES.services.claude.checked.split('-').map(Number),nextDay=new Date(cy,cm-1,cd+1);
  const nextText=`${nextDay.getFullYear()}-${String(nextDay.getMonth()+1).padStart(2,'0')}-${String(nextDay.getDate()).padStart(2,'0')}`;
  let clock=new Date(cy,cm-1,cd+1,9,0).getTime(),reply=null;const asked=[],changes=[];
  const body=text=>({status:200,headers:{get:name=>(name==='content-length'?String(Buffer.byteLength(text)):null)},text:async()=>text});
  const priceFetch=async(url,options)=>{asked.push({url,options});return reply();};
  const make=()=>createAiSubscriptions({root:data,platform:'win32',env:{},home:path.join(root,'home'),spawn:()=>{throw new Error('no spawn');},now:()=>clock,priceFetch,onChange:s=>changes.push(s)});
  let service=make();
  // 처음 열면 앱 기본 사본을 바로 보이고, 뒤에서 고정 주소에 한 번 묻는다(로그인 정보·기록 없이 Accept 하나, 넘겨주기 없이).
  // synk.im이 내는 판은 부호로 적힌 공개본이다.
  reply=()=>body(JSON.stringify(toWire(priceDoc({claude:claudeEntry(nextText,25)}))));
  let snap=await service.snapshot();assert.equal(snap.prices.services.claude.plans.pro.month,20);
  await service.refreshPrices();
  assert.equal(asked.length,1);assert.equal(asked[0].url,PRICES_URL);assert.equal(asked[0].url,'https://synk.im/desktop/ai-prices.json');
  assert.deepEqual(Object.keys(asked[0].options.headers),['Accept']);assert.equal(asked[0].options.redirect,'error');
  snap=await service.snapshot();assert.equal(snap.prices.services.claude.plans.pro.month,25);assert.equal(snap.prices.services.higgsfield.checked,'2026-10-19');
  assert.ok(changes.some(s=>s.prices?.services?.claude?.plans?.pro?.month===25));
  // 받은 것은 검사한 판만 이 PC에 두고, 다시 띄운 본체가 그 판을 쓴다.
  const kept=JSON.parse(fs.readFileSync(path.join(data,'prices.json'),'utf8'));assert.equal(kept.services.claude.plans.pro.month,25);assert.equal(kept.fetchedAt,clock);
  // 하루 안에는 다시 묻지 않는다.
  await service.refreshPrices();await service.snapshot();assert.equal(asked.length,1);
  // 하루 뒤: 404·깨진 글·32KB 넘는 응답·모양이 틀린 판·연결 실패는 받지 않고 가진 것을 그대로 쓴다.
  const fails=[()=>({status:404,headers:{get:()=>null},text:async()=>''}),()=>body('{broken'),()=>({status:200,headers:{get:name=>(name==='content-length'?'40000':null)},text:async()=>'{}'}),()=>body(JSON.stringify({...priceDoc({claude:claudeEntry('2026-10-21',99)}),kind:'x'})),()=>{throw new TypeError('fetch failed');}];
  for(const bad of fails){clock+=864e5+1;reply=bad;assert.equal(await service.refreshPrices(),false);}
  assert.equal((await service.snapshot()).prices.services.claude.plans.pro.month,25);
  // 길이를 밝히지 않은 큰 응답도 32KB에서 끊는다.
  clock+=864e5+1;
  reply=()=>{const big=Buffer.alloc(40000,32);let sent=false;return {status:200,headers:{get:()=>null},body:{getReader:()=>({read:async()=>(sent?{done:true}:(sent=true,{done:false,value:big})),cancel:async()=>{}})}};};
  assert.equal(await service.refreshPrices(),false);
  service=make();assert.equal((await service.snapshot()).prices.services.claude.plans.pro.month,25);
  // 앱 기본 사본보다 오래 확인한 갱신본은 그 서비스를 덮지 않는다.
  clock+=864e5+1;reply=()=>body(JSON.stringify(priceDoc({higgsfield:{...DEFAULT_PRICES.services.higgsfield,checked:'2026-10-01',plans:{ultra:{month:1,year:1,credits:1}}}})));
  await service.refreshPrices();assert.equal((await service.snapshot()).prices.services.higgsfield.plans.ultra.month,129);
  // 요금표를 받는 길이 없는 본체(시험·다른 PC 앱)는 밖으로 아무것도 묻지 않는다.
  const quiet=createAiSubscriptions({root:path.join(root,'other'),platform:'win32',env:{},home:path.join(root,'home'),spawn:()=>{throw new Error('no spawn');},now:()=>clock});
  assert.equal(await quiet.refreshPrices({force:true}),false);assert.equal((await quiet.snapshot()).prices.services.claude.plans.pro.month,20);
});

test('a row can be marked as billed yearly and back, and the monthly summary can be turned off without touching the record',async()=>{
  const f=fakeSystem();
  assert.equal((await f.service.useExisting('claude')).ok,true);
  await f.service.check();
  const file=path.join(f.root,'data','history.jsonl'),before=fs.readFileSync(file,'utf8');
  let snap=await f.service.snapshot();const id=snap.rows.find(r=>r.service==='claude').id,get=()=>snap.rows.find(r=>r.id===id);
  assert.equal(get().cycle,null);
  snap=await f.service.save({row:{id,cycle:'annual'}});assert.equal(get().cycle,'annual');
  // 연간만 표시로 남는다 — 다른 값은 「모름」으로 돌린다(월 결제로 단정하지 않는다).
  snap=await f.service.save({row:{id,cycle:'monthly'}});assert.equal(get().cycle,null);
  snap=await f.service.save({row:{id,cycle:'annual'}});snap=await f.service.save({row:{id,cycle:null}});assert.equal(get().cycle,null);
  // 한 달 요약 끄기는 설정만 바꾸고 기록은 그대로다. 참거짓이 아니면 아무것도 바꾸지 않는다.
  snap=await f.service.save({settings:{summaryOff:true}});assert.equal(snap.settings.summaryOff,true);
  assert.equal(fs.readFileSync(file,'utf8'),before);
  assert.equal((await f.service.save({settings:{summaryOff:'yes',usdKrw:2000}})).code,'INVALID_REQUEST');
  snap=await f.service.snapshot();assert.equal(snap.settings.summaryOff,true);assert.equal(snap.settings.usdKrw,1400);
  snap=await f.service.save({settings:{summaryOff:false}});assert.equal(snap.settings.summaryOff,false);
  // 연간 결제 팁(annual:서비스)도 반응을 받는다.
  assert.equal((await f.service.save({tip:{key:'annual:claude',action:'stop'}})).settings.tips['annual:claude'].stops,1);
  // 요금표·연간 결제의 근거는 고정 공식 주소로만 연다.
  assert.deepEqual(await f.service.openHelp('higgsfield-annual'),{ok:true});assert.equal(f.opened.at(-1),'https://higgsfield.ai/creator-hub/help-center/plans/can-i-switch-between-monthly-and-annual-billing');
  assert.deepEqual(await f.service.openHelp('typecast-api-pricing'),{ok:true});assert.equal(f.opened.at(-1),'https://typecast.ai/kr/pricing/api/');
  assert.deepEqual(await f.service.openHelp('higgsfield-pricing'),{ok:true});assert.equal(f.opened.at(-1),'https://higgsfield.ai/pricing');
});

test('Typecast keeps the monthly credits of its plan for the monthly summary',async()=>{
  const tc=fakeTypecast(),f=fakeSystem({fetch:tc.fetch,secrets:tc.secrets});
  const done=await f.service.connectKey('typecast',tc.good);
  assert.equal(done.snapshot.rows.find(r=>r.service==='typecast').live.planCredits,200000);
  const snap=await f.service.check();
  const row=snap.rows.find(r=>r.service==='typecast');assert.equal(row.live.planCredits,200000);assert.equal(row.live.credits,126416);
  // 기록 한 줄에는 여전히 숫자 칸만(한 달 크레딧은 판에만 둔다).
  const lines=fs.readFileSync(path.join(f.root,'data','history.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line));
  assert.ok(lines.every(line=>Object.keys(line).every(key=>['t','id','s','p','w','wr','c','h'].includes(key))));
});

test('a leftover agy log that appears after a check found none, with the folder empty or not yet there, is still removed ten minutes after it expires (GPT solio-subs-agy-be-20261126-b GA3 · -c GA7 · -j GA1)',async()=>{
  for(const folderAtFirst of [true,false]){
    // 첫 확인 때 폴더가 비어 있었거나(있음) 아직 없었다(ENOENT)
    const base=fs.mkdtempSync(path.join(os.tmpdir(),'synk-subs-log-')),root=path.join(base,'AiSubscriptions');let clock=Date.now();
    if(folderAtFirst)fs.mkdirSync(root);
    const service=createAiSubscriptions({root,platform:'win32',env:{},home:path.join(root,'home'),spawn:()=>{throw new Error('no spawn');},now:()=>clock});
    try{
      await service.snapshot();
      // 그 뒤 읽는 사이 agy가 죽어 기록이 남았다
      fs.mkdirSync(root,{recursive:true});const log=path.join(root,'agy-leftover.log');fs.writeFileSync(log,'OAuth: authenticated successfully as a@example.com');
      const old=(clock-20*60e3)/1000;fs.utimesSync(log,old,old);
      clock+=11*60e3;await service.snapshot();
      assert.equal(fs.existsSync(log),false,folderAtFirst?'empty folder':'missing folder');
    }finally{service.dispose();fs.rmSync(base,{recursive:true,force:true});}
  }
});

test('a check with no connected account returns at once without writing a board file (카본 pc-0513-publish-20261126 B2)',async()=>{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'synk-subs-empty-')),root=path.join(base,'AiSubscriptions');
  const service=createAiSubscriptions({root,platform:'win32',env:{},home:path.join(base,'home'),spawn:()=>{throw new Error('no spawn');},now:()=>Date.now()});
  try{
    const snap=await service.check();
    assert.equal(snap.checking,false);assert.equal(fs.existsSync(path.join(root,'board.json')),false);
  }finally{service.dispose();fs.rmSync(base,{recursive:true,force:true});}
});

/* ---------- 코드 대기 로그인을 검은 창으로 바꾸는 사이의 경합(교차 검수 r1 BE GA1 · A1 · GA2 · GA3 · GA4) ---------- */
const waitFor=async(until,n=60)=>{for(let i=0;i<n&&!until();i++)await new Promise(r=>setTimeout(r,2));};
const newFolders=(f,known)=>fs.readdirSync(path.join(f.root,'data','accounts')).filter(n=>!known.includes(n));
const accountFolders=f=>{try{return fs.readdirSync(path.join(f.root,'data','accounts'));}catch{return [];}};

test('a code login cancelled or finished while the black window request looks for the program opens no window (BE GA1 · A1)',async()=>{
  for(const how of ['cancel','done']){
    const w=await codeWaiting(),{f}=w,known=accountFolders(f);
    // 프로그램 목록을 새로 찾게 하고, 그 답을 붙들어 그 사이에 앞 로그인을 끝낸다.
    f.state.clock=NOW+6*60*1000;f.state.holdVersion=true;
    const racing=f.service.startLogin('claude',{email:'member@example.com',console:true});
    await waitFor(()=>f.state.releaseVersion);assert.ok(f.state.releaseVersion,how);
    if(how==='cancel')assert.deepEqual(f.service.cancelLogin(w.started.id),{ok:true});
    else{assert.deepEqual(f.service.submitCode(w.started.id,'abcDEF123456#state'),{ok:true});await waitFor(()=>f.changes.at(-1)?.login?.stage==='done');}
    const ended=f.changes.at(-1).login;assert.equal(ended.id,w.started.id);assert.equal(ended.stage,how==='cancel'?'cancelled':'done');
    f.state.releaseVersion();
    assert.deepEqual(await racing,{ok:false,code:'CANCELLED'},how);
    assert.equal(f.state.consoles.length,0,how);assert.deepEqual(newFolders(f,known),[],how);
    const {login}=await f.service.snapshot();assert.deepEqual([login.id,login.stage],[w.started.id,ended.stage],how);
  }
});

test('a black window that opens after its code login was cancelled or moved on is closed with its new folder (BE GA1 · A1)',async()=>{
  for(const how of ['cancel','verifying','done']){
    const w=await codeWaiting(),{f}=w,known=accountFolders(f);
    f.state.holdConsole=true;
    const racing=f.service.startLogin('claude',{email:'member@example.com',console:true});
    await waitFor(()=>f.state.releaseConsole);assert.ok(f.state.releaseConsole,how);
    const win=f.state.consoles.at(-1),fresh=newFolders(f,known);assert.equal(fresh.length,1,how);
    // 창이 뜨는 사이에는 앞 로그인이 그대로 코드를 기다린다.
    assert.deepEqual(f.changes.at(-1).login.id,w.started.id);
    if(how==='cancel')assert.deepEqual(f.service.cancelLogin(w.started.id),{ok:true});
    else{
      if(how==='verifying')w.child.onInput=null;
      assert.deepEqual(f.service.submitCode(w.started.id,'abcDEF123456#state'),{ok:true});
      if(how==='done')await waitFor(()=>f.changes.at(-1)?.login?.stage==='done');
    }
    const stage=f.changes.at(-1).login.stage;
    assert.equal(stage,{cancel:'cancelled',verifying:'verifying',done:'done'}[how],how);
    const killedBefore=f.state.killed.length;
    f.state.releaseConsole();
    assert.deepEqual(await racing,{ok:false,code:how==='verifying'?'LOGIN_BUSY':'CANCELLED'},how);
    await waitFor(()=>f.state.killed.length>killedBefore);
    assert.ok(f.state.killed.slice(killedBefore).includes(`/PID ${win.windowPid} /T /F`),how+' '+JSON.stringify(f.state.killed));
    assert.equal(fs.existsSync(path.join(f.root,'data','accounts',fresh[0])),false,how);
    const {login}=await f.service.snapshot();assert.deepEqual([login.id,login.stage],[w.started.id,stage],how);
    if(how==='verifying')f.service.cancelLogin(w.started.id);
  }
});

test('a black window that fails to open leaves the code login and its folder alive, and the code still finishes it (BE GA3)',async()=>{
  const w=await codeWaiting(),{f}=w,known=accountFolders(f);
  f.state.failConsole=true;
  assert.deepEqual(await f.service.startLogin('claude',{email:'member@example.com',console:true}),{ok:false,code:'SPAWN_FAILED'});
  f.state.failConsole=false;
  const {login}=await f.service.snapshot();
  assert.deepEqual([login.id,login.stage,login.needsCode,login.console],[w.started.id,'browser',true,false]);
  assert.equal(fs.existsSync(w.folder),true);assert.deepEqual(newFolders(f,known),[]);assert.deepEqual(f.state.killed,[]);
  assert.deepEqual(f.service.submitCode(w.started.id,'abcDEF123456#state'),{ok:true});
  await waitFor(()=>f.changes.at(-1)?.login?.stage==='done');
  assert.equal(f.changes.at(-1).login.stage,'done');assert.equal(f.changes.at(-1).login.id,w.started.id);
  const rows=(await f.service.snapshot()).rows.filter(r=>r.service==='claude');
  assert.deepEqual(rows.map(r=>r.email),['member@example.com']);
});

test('a Claude code login started without a mail keeps GPT and Gemini black window requests busy (BE GA4)',async()=>{
  const f=fakeSystem({claudeLoggedIn:false});
  const started=await f.service.startLogin('claude');assert.equal(started.ok,true);
  await waitFor(()=>f.changes.at(-1)?.login?.needsCode);
  const folder=f.calls.find(c=>c.argv.includes('login')).options.env.CLAUDE_CONFIG_DIR;
  assert.deepEqual(await f.service.startLogin('gpt',{console:true}),{ok:false,code:'LOGIN_BUSY'});
  assert.deepEqual(await f.service.startLogin('gemini',{console:true}),{ok:false,code:'LOGIN_BUSY'});
  await stillWaiting({f,started,folder});
  f.service.cancelLogin(started.id);
});

test('re-logging an account row that the browser approves as another account saves nothing and keeps both rows (BE GA2 · r2 GA1)',async()=>{
  const other='a@example.com 대신 브라우저에 로그인되어 있던 b@example.com 계정으로 로그인돼 연결하지 않았습니다. a@example.com 계정을 연결하려면 브라우저에서 그 계정으로 바꾼 뒤 다시 시도해 주세요.';
  const unknown='a@example.com 계정으로 로그인됐는지 확인하지 못해 연결하지 않았습니다. 브라우저에서 a@example.com 계정으로 로그인한 뒤 다시 시도해 주세요.';
  for(const how of ['b-new','b-board','no-email']){
    const f=fakeSystem({claudeLoggedIn:false});
    const board=[{id:'r-aaaaaaaa',service:'claude',source:'auto',folder:'claude-aaaaaaaa',email:'a@example.com',plan:'max',state:'needs-login'}];
    if(how==='b-board')board.push({id:'r-bbbbbbbb',service:'claude',source:'auto',folder:'claude-bbbbbbbb',email:'b@example.com',plan:'max',state:'needs-login'});
    writeBoard(f,board);
    const before=JSON.parse(fs.readFileSync(path.join(f.root,'data','board.json'),'utf8')).rows;
    f.state.claudeEmail=how==='no-email'?'':'b@example.com';
    const started=await f.service.startLogin('claude',{email:'a@example.com',replace:'r-aaaaaaaa'});assert.equal(started.ok,true,how);
    const folder=f.calls.find(c=>c.argv.includes('login')).options.env.CLAUDE_CONFIG_DIR;
    await waitFor(()=>f.changes.at(-1)?.login?.needsCode);
    assert.deepEqual(f.service.submitCode(started.id,'abcDEF123456#state'),{ok:true});
    await waitFor(()=>['done','error'].includes(f.changes.at(-1)?.login?.stage));
    const last=f.changes.at(-1).login;
    assert.equal(last.stage,'error',how);
    assert.equal(last.message,how==='no-email'?unknown:other,how);
    await waitFor(()=>!fs.existsSync(folder));assert.equal(fs.existsSync(folder),false,how);
    const after=JSON.parse(fs.readFileSync(path.join(f.root,'data','board.json'),'utf8')).rows;
    assert.deepEqual(after.map(r=>[r.id,r.email,r.folder,r.state]),before.map(r=>[r.id,r.email,r.folder,r.state]),how);
  }
});

test('「계정 더하기」 with a mail already on the board still adds the other account the browser approved (BE r2 GA1)',async()=>{
  const f=fakeSystem({claudeLoggedIn:false});
  writeBoard(f,[{id:'r-aaaaaaaa',service:'claude',source:'auto',folder:'claude-aaaaaaaa',email:'a@example.com',plan:'max',state:'ok'}]);
  f.state.claudeEmail='b@example.com';
  const started=await f.service.startLogin('claude',{email:'a@example.com'});assert.equal(started.ok,true);
  await waitFor(()=>f.changes.at(-1)?.login?.needsCode);
  assert.deepEqual(f.service.submitCode(started.id,'abcDEF123456#state'),{ok:true});
  await waitFor(()=>['done','error'].includes(f.changes.at(-1)?.login?.stage));
  const last=f.changes.at(-1).login;
  assert.equal(last.stage,'error');
  assert.equal(last.message,'a@example.com 대신 브라우저에 로그인되어 있던 b@example.com 계정으로 연결됐습니다. a@example.com 계정을 연결하려면 브라우저에서 그 계정으로 바꾼 뒤 다시 시도해 주세요.');
  const rows=JSON.parse(fs.readFileSync(path.join(f.root,'data','board.json'),'utf8')).rows.filter(r=>r.service==='claude');
  assert.deepEqual(rows.map(r=>r.email).sort(),['a@example.com','b@example.com']);
  assert.ok(rows.some(r=>r.id==='r-aaaaaaaa'&&r.folder==='claude-aaaaaaaa'),'the A row stays as it was');
});

test('a code-waiting re-login of a row is replaced by the black window only for the same row (BE r2 GA1)',async()=>{
  const f=fakeSystem({claudeLoggedIn:false});
  writeBoard(f,[{id:'r-aaaaaaaa',service:'claude',source:'auto',folder:'claude-aaaaaaaa',email:'a@example.com',plan:'max',state:'needs-login'}]);
  f.state.claudeEmail='a@example.com';
  const started=await f.service.startLogin('claude',{email:'a@example.com',replace:'r-aaaaaaaa'});assert.equal(started.ok,true);
  await waitFor(()=>f.changes.at(-1)?.login?.needsCode);
  assert.deepEqual(await f.service.startLogin('claude',{email:'a@example.com',console:true}),{ok:false,code:'LOGIN_BUSY'});
  assert.deepEqual(await f.service.startLogin('claude',{email:'a@example.com',console:true,replace:'r-bbbbbbbb'}),{ok:false,code:'LOGIN_BUSY'});
  const next=await f.service.startLogin('claude',{email:'a@example.com',console:true,replace:'r-aaaaaaaa'});
  assert.equal(next.ok,true);assert.notEqual(next.id,started.id);
  const {login}=await f.service.snapshot();assert.deepEqual([login.id,login.stage,login.console],[next.id,'console',true]);
  assert.deepEqual(f.service.cancelLogin(next.id),{ok:true});
});

/* ---------- 백엔드 최종 교차 검수(6.2 아스트라 GA1~GA6 · 카본 A1) ---------- */
const boardRows=f=>JSON.parse(fs.readFileSync(path.join(f.root,'data','board.json'),'utf8')).rows;
const rowShape=rows=>rows.map(r=>[r.id,r.email,r.folder,r.state]);
// 코드 대기까지 간 Claude 로그인에 코드를 넣고 끝날 때까지 기다린다
async function finishClaude(f,options){
  const started=await f.service.startLogin('claude',options);assert.equal(started.ok,true);
  const folder=f.calls.filter(c=>c.argv.includes('login')).at(-1).options.env.CLAUDE_CONFIG_DIR;
  await waitFor(()=>f.changes.at(-1)?.login?.needsCode);
  assert.deepEqual(f.service.submitCode(started.id,'abcDEF123456#state'),{ok:true});
  await waitFor(()=>['done','error'].includes(f.changes.at(-1)?.login?.stage));
  return {started,folder,last:f.changes.at(-1).login};
}
const mismatch=(want,got)=>`${want} 대신 브라우저에 로그인되어 있던 ${got} 계정으로 로그인돼 연결하지 않았습니다. ${want} 계정을 연결하려면 브라우저에서 그 계정으로 바꾼 뒤 다시 시도해 주세요.`;

// macOS 로그인 조정자만 떼어 시험한다(osascript의 끝남 코드와 Terminal 안 CLI의 모습을 시험이 정한다).
// osascriptCode: 'hold'면 Terminal 제어 허용 창이 떠 있는 것처럼 끝나지 않는다.
// cli: 'alive'(stamp · pid를 쓰고 살아 있음) · 'dead'(pid를 썼지만 이미 끝남) · 'none'(아무것도 쓰지 않고 30초가 지남)
const MAC_CLI_PID=424242,MAC_CLI_STAMP='Thu Dec 10 10:00:00 2026';
function macCoordinator({osascriptCode,cli='alive'}){
  const root=makeTmp('synk-maclogin-'),accountsDir=path.join(root,'accounts');fs.mkdirSync(accountsDir);
  const board=[],spawned=[],stopped=[],signals=[],clock={t:NOW};let loginChild=null;
  const child=()=>{const c=new EventEmitter();c.stdout=new EventEmitter();c.stderr=new EventEmitter();c.exitCode=null;c.unref=()=>{};c.stdin={write(){c.onInput?.();return true;}};return c;};
  const policy={domains:['claude.com'],args:e=>['auth','login',...(e?['--email',String(e)]:[])],acceptsEmail:true,needsCode:true};
  const gptPolicy={domains:['openai.com'],args:()=>['login'],acceptsEmail:false,needsCode:false};
  const providers={get:s=>s==='claude'?{spec:{folders:true,label:'Claude'},policy:{login:policy}}:s==='gpt'?{spec:{folders:true,label:'GPT'},policy:{login:gptPolicy}}:null,verifyLogin:async()=>({ok:true,email:'member@example.com'})};
  const runtime={tools:{claude:{path:'/usr/local/bin/claude'},gpt:{path:'/usr/local/bin/codex'}},detectTools:async()=>{},childEnv:e=>({...e}),
    stopProcess:c=>{stopped.push(c);},openWindowsConsole:async()=>({ok:false}),
    spawnMacTerminal:(file,args,env,cwd,runDir)=>{const c=child();spawned.push({c,runDir,env});
      if(osascriptCode!=='hold')setImmediate(()=>{
        c.exitCode=osascriptCode;
        if(osascriptCode===0&&cli!=='none'){fs.writeFileSync(path.join(runDir,'stamp'),MAC_CLI_STAMP+'\n');fs.writeFileSync(path.join(runDir,'pid'),String(MAC_CLI_PID)+'\n');}
        c.emit('close',osascriptCode);
        if(osascriptCode===0&&cli==='none')setTimeout(()=>{clock.t+=31000;},10);
      });
      return c;}};
  const alivePid=pid=>cli==='alive'&&Math.abs(pid)===MAC_CLI_PID;
  const system={platform:'darwin',env:{},processStamp:pid=>alivePid(pid)?MAC_CLI_STAMP:null,
    kill:(pid,signal)=>{if(!alivePid(pid))throw Object.assign(new Error('gone'),{code:'ESRCH'});if(signal)signals.push([pid,signal]);},
    spawn:()=>{const c=child();loginChild=c;setImmediate(()=>c.stdout.emit('data','If the browser didn\'t open, visit: https://claude.com/cai/oauth/authorize?code=true&state=abc\n'));c.onInput=()=>setImmediate(()=>c.emit('close',0));return c;}};
  const accounts={accountsDir,agyCwd:()=>undefined,homeEnv:(s,folder)=>folder?{CLAUDE_CONFIG_DIR:path.join(accountsDir,folder)}:{},rows:()=>board,
    add:(service,folder,v)=>{const row={id:'r-'+String(board.length).padStart(8,'0'),service,folder,email:v.email,source:'auto',state:'ok'};board.push(row);return row;},
    refresh:async()=>{},removeFolder:folder=>fs.rmSync(path.join(accountsDir,folder),{recursive:true,force:true})};
  const coord=createSubscriptionLogin({runtime,providers,accounts,system,now:()=>clock.t,onChange:()=>{},openExternal:async()=>{}});
  return {coord,accountsDir,board,spawned,stopped,signals,clock,get loginChild(){return loginChild;}};
}
// 끝나지 않는 약속을 시험이 멈추지 않고 실패로 보게 한다
const within=(promise,ms=1000)=>Promise.race([promise,new Promise(resolve=>{const t=setTimeout(()=>resolve('TIMED_OUT'),ms);t.unref?.();})]);
// 코드 대기까지 간 macOS 조정자
async function macWaiting(options){
  const m=macCoordinator(options);
  const started=await m.coord.startLogin('claude',{email:'member@example.com'});assert.equal(started.ok,true);
  await waitFor(()=>m.coord.state?.needsCode);
  const folder=m.coord.state.folder;assert.ok(fs.existsSync(path.join(m.accountsDir,folder)));
  return {m,started,folder};
}
// 바꾸기가 실패한 뒤에도 코드 대기 로그인과 그 폴더가 그대로이고 코드로 마칠 수 있다
async function codeLoginSurvives({m,started,folder},label){
  assert.deepEqual(fs.readdirSync(m.accountsDir),[folder],label);
  assert.deepEqual([m.coord.state.id,m.coord.state.stage,m.coord.state.needsCode,m.coord.state.console],[started.id,'browser',true,false],label);
  assert.ok(!m.stopped.includes(m.loginChild),label+': the code login process is left running');
  assert.deepEqual(m.coord.submitCode(started.id,'abcDEF123456#state'),{ok:true},label);
  await waitFor(()=>m.coord.state.stage==='done');
  assert.equal(m.coord.state.stage,'done',label);assert.deepEqual(m.board.map(r=>[r.email,r.folder]),[['member@example.com',folder]],label);
}

test('a macOS black window that Terminal refuses keeps the code login and its folder, and only an opened window ends it (아스트라 GA1)',async()=>{
  // (a) 권한 거부: osascript가 1로 끝나면 새 회차 폴더와 계정 폴더만 치우고 코드 대기 로그인은 그대로 둔다.
  const w=await macWaiting({osascriptCode:1});
  assert.deepEqual(await w.m.coord.startLogin('claude',{email:'member@example.com',console:true}),{ok:false,code:'SPAWN_FAILED'});
  assert.equal(w.m.spawned.length,1);assert.equal(fs.existsSync(w.m.spawned[0].runDir),false);
  await codeLoginSurvives(w,'refused');
  // (d) 열린 창: osascript가 0으로 끝나고 창 안의 CLI가 번호를 쓰고 살아 있을 때에야 앞 로그인을 조용히 끝내고 검은 창으로 넘어간다.
  const o=macCoordinator({osascriptCode:0,cli:'alive'});
  const first=await o.coord.startLogin('claude',{email:'member@example.com'});
  await waitFor(()=>o.coord.state?.needsCode);
  const stale=o.coord.state,staleFolder=stale.folder;
  const next=await o.coord.startLogin('claude',{email:'member@example.com',console:true});
  assert.equal(next.ok,true);assert.notEqual(next.id,first.id);
  assert.deepEqual([o.coord.state.id,o.coord.state.stage,o.coord.state.console,o.coord.state.openedAt,o.coord.state.macPid],[next.id,'console',true,NOW,MAC_CLI_PID]);
  assert.equal(stale.stage,'cancelled');assert.ok(o.stopped.includes(o.loginChild));
  assert.equal(fs.existsSync(path.join(o.accountsDir,staleFolder)),false);
  assert.ok(fs.existsSync(path.join(o.accountsDir,o.coord.state.folder)));
  o.coord.dispose();
});

test('a macOS black window whose Terminal never starts the login program keeps the code login and its folder (아스트라 r2 GA2)',async()=>{
  // (c) osascript는 0으로 끝났지만 창 안의 CLI가 번호를 쓰지 않고 30초가 지났거나, 번호를 썼지만 이미 끝났다
  for(const cli of ['none','dead']){
    const w=await macWaiting({osascriptCode:0,cli});
    assert.deepEqual(await within(w.m.coord.startLogin('claude',{email:'member@example.com',console:true})),{ok:false,code:'SPAWN_FAILED'},cli);
    assert.equal(w.m.spawned.length,1,cli);assert.equal(fs.existsSync(w.m.spawned[0].runDir),false,cli);
    assert.deepEqual(w.m.signals,[],cli+': no signal goes to a pid that is not ours');
    await codeLoginSurvives(w,cli);
  }
});

test('ending the code login while Terminal asks for permission frees the lock at once (아스트라 r2 GA1)',async()=>{
  // (b) 제어 허용 창이 떠 있어 osascript가 끝나지 않는 동안 앞 로그인을 취소 · 코드 제출하거나 앱을 닫는다
  for(const how of ['cancel','code','dispose']){
    const {m,started,folder}=await macWaiting({osascriptCode:'hold'});
    const racing=m.coord.startLogin('claude',{email:'member@example.com',console:true});
    await waitFor(()=>m.spawned.length===1);
    const {c:osascript,runDir}=m.spawned[0];
    const fresh=fs.readdirSync(m.accountsDir).filter(n=>n!==folder);assert.equal(fresh.length,1,how);
    if(how==='cancel')assert.deepEqual(m.coord.cancelLogin(started.id),{ok:true});
    if(how==='code')assert.deepEqual(m.coord.submitCode(started.id,'abcDEF123456#state'),{ok:true});
    if(how==='dispose')m.coord.dispose();
    assert.deepEqual(await within(racing),{ok:false,code:how==='code'?'LOGIN_BUSY':'CANCELLED'},how);
    assert.ok(m.stopped.includes(osascript),how+': the waiting osascript is stopped');
    assert.equal(fs.existsSync(runDir),false,how);
    assert.equal(fs.existsSync(path.join(m.accountsDir,fresh[0])),false,how);
    assert.equal(osascript.listenerCount('error')>=1,true,how+': a late osascript error is caught');
    osascript.emit('error',new Error('late'));
    if(how==='cancel'){
      const gpt=await m.coord.startLogin('gpt');
      assert.equal(gpt.ok,true,JSON.stringify(gpt));assert.equal(m.coord.state.service,'gpt');
      m.coord.cancelLogin(gpt.id);
    }
    if(how==='code'){
      await waitFor(()=>m.coord.state.stage==='done');
      assert.deepEqual([m.coord.state.id,m.coord.state.stage],[started.id,'done']);
      assert.deepEqual(m.board.map(r=>[r.email,r.folder]),[['member@example.com',folder]]);
    }
  }
});

test('a re-login whose row was removed meanwhile, or whose row has no mail, saves nothing (아스트라 GA2)',async()=>{
  const f=fakeSystem({claudeLoggedIn:false});
  writeBoard(f,[{id:'r-aaaaaaaa',service:'claude',source:'auto',folder:'claude-aaaaaaaa',email:'a@example.com',plan:'max',state:'needs-login'}]);
  f.state.claudeEmail='a@example.com';
  const started=await f.service.startLogin('claude',{email:'a@example.com',replace:'r-aaaaaaaa'});assert.equal(started.ok,true);
  const folder=f.calls.filter(c=>c.argv.includes('login')).at(-1).options.env.CLAUDE_CONFIG_DIR;
  await waitFor(()=>f.changes.at(-1)?.login?.needsCode);
  await f.service.save({remove:'r-aaaaaaaa'});
  assert.deepEqual(f.service.submitCode(started.id,'abcDEF123456#state'),{ok:true});
  await waitFor(()=>['done','error'].includes(f.changes.at(-1)?.login?.stage));
  const last=f.changes.at(-1).login;
  assert.deepEqual([last.stage,last.message],['error','다시 로그인하던 계정이 목록에서 지워져 연결하지 않았습니다.']);
  await waitFor(()=>!fs.existsSync(folder));assert.equal(fs.existsSync(folder),false);
  assert.deepEqual(boardRows(f).filter(r=>r.service==='claude'),[]);
  // 메일이 없는 줄은 비교할 수 없으니 저장하지 않는다.
  const g=fakeSystem({claudeLoggedIn:false});
  writeBoard(g,[{id:'r-aaaaaaaa',service:'claude',source:'auto',folder:'claude-aaaaaaaa',plan:'max',state:'needs-login'}]);
  const before=rowShape(boardRows(g));
  g.state.claudeEmail='a@example.com';
  const two=await finishClaude(g,{replace:'r-aaaaaaaa'});
  assert.deepEqual([two.last.stage,two.last.message],['error','다시 로그인할 계정의 이메일을 확인하지 못해 연결하지 않았습니다.']);
  await waitFor(()=>!fs.existsSync(two.folder));assert.equal(fs.existsSync(two.folder),false);
  assert.deepEqual(rowShape(boardRows(g)),before);
});

test('a Gemini shared-login re-login approved as another account saves nothing (아스트라 GA3)',async()=>{
  const f=fakeSystem();
  writeBoard(f,[{id:'r-gem0000a',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'needs-login',email:'a@example.com'}]);
  const before=rowShape(boardRows(f));
  f.state.geminiEmail='b@example.com';
  const started=await f.service.startLogin('gemini',{replace:'r-gem0000a'});assert.equal(started.ok,true);
  await waitFor(()=>f.state.consoles.length>0&&f.changes.at(-1)?.login?.stage==='console');
  assert.equal(f.changes.at(-1).login.folder??null,null);
  f.state.consoles.at(-1).close();
  await waitFor(()=>['done','error'].includes(f.changes.at(-1)?.login?.stage));
  const last=f.changes.at(-1).login;
  assert.deepEqual([last.stage,last.message],['error',mismatch('a@example.com','b@example.com')]);
  await settleChecks(f.service);
  assert.deepEqual(rowShape(boardRows(f)),before);
  f.service.dispose();
});

test('「계정 더하기」 that lands on an account already connected keeps that account\'s folder (아스트라 GA4)',async()=>{
  const f=fakeSystem({claudeLoggedIn:false});
  writeBoard(f,[{id:'r-aaaaaaaa',service:'claude',source:'auto',folder:'claude-aaaaaaaa',email:'a@example.com',plan:'max',state:'ok'}]);
  const kept=path.join(f.root,'data','accounts','claude-aaaaaaaa');fs.mkdirSync(kept,{recursive:true});fs.writeFileSync(path.join(kept,'.credentials.json'),'{}');
  const before=rowShape(boardRows(f));
  f.state.claudeEmail='a@example.com';
  const {folder,last}=await finishClaude(f,{email:'a@example.com'});
  assert.equal(last.stage,'error');assert.match(last.message,/^이미 연결된 a@example\.com 계정으로 다시 로그인됐습니다\./);
  await waitFor(()=>!fs.existsSync(folder));assert.equal(fs.existsSync(folder),false);
  assert.ok(fs.existsSync(path.join(kept,'.credentials.json')));
  assert.deepEqual(rowShape(boardRows(f)),before);
});

test('「계정 더하기」 that lands on an account listed as needing login keeps that row and its folder (아스트라 r2 GA3)',async()=>{
  const f=fakeSystem({claudeLoggedIn:false});
  writeBoard(f,[{id:'r-aaaaaaaa',service:'claude',source:'auto',folder:'claude-aaaaaaaa',email:'a@example.com',plan:'max',state:'needs-login'}]);
  const kept=path.join(f.root,'data','accounts','claude-aaaaaaaa');fs.mkdirSync(kept,{recursive:true});fs.writeFileSync(path.join(kept,'.credentials.json'),'{}');
  const before=rowShape(boardRows(f));
  f.state.claudeEmail='a@example.com';
  const {folder,last}=await finishClaude(f,{email:'a@example.com'});
  assert.deepEqual([last.stage,last.message],['error','이미 목록에 있는 a@example.com 계정으로 로그인됐습니다. 이 계정을 다시 연결하려면 목록에서 a@example.com 줄의 「다시 로그인」을 눌러 주세요.']);
  await waitFor(()=>!fs.existsSync(folder));assert.equal(fs.existsSync(folder),false);
  assert.ok(fs.existsSync(path.join(kept,'.credentials.json')));
  assert.deepEqual(rowShape(boardRows(f)),before);
  // 그 줄의 「다시 로그인」(replace)은 새 폴더로 옮긴다
  const again=await finishClaude(f,{email:'a@example.com',replace:'r-aaaaaaaa'});
  assert.equal(again.last.stage,'done',again.last.message);
  assert.deepEqual(boardRows(f).filter(r=>r.service==='claude').map(r=>[r.id,r.email,r.folder]),[['r-aaaaaaaa','a@example.com',path.basename(again.folder)]]);
  assert.ok(fs.existsSync(again.folder));
  await settleChecks(f.service);
});

test('closing the app while a black window is opening closes that window and its new folder (아스트라 GA5)',async()=>{
  // 코드 대기 로그인을 검은 창으로 바꾸는 중
  const w=await codeWaiting(),{f}=w,known=accountFolders(f);
  f.state.holdConsole=true;
  const racing=f.service.startLogin('claude',{email:'member@example.com',console:true});
  await waitFor(()=>f.state.releaseConsole);
  const win=f.state.consoles.at(-1),fresh=newFolders(f,known);assert.equal(fresh.length,1);
  f.service.dispose();
  const killedBefore=f.state.killed.length;
  f.state.releaseConsole();
  assert.deepEqual(await racing,{ok:false,code:'CANCELLED'});
  await waitFor(()=>f.state.killed.slice(killedBefore).includes(`/PID ${win.windowPid} /T /F`));
  assert.ok(f.state.killed.slice(killedBefore).includes(`/PID ${win.windowPid} /T /F`),JSON.stringify(f.state.killed));
  assert.equal(fs.existsSync(path.join(f.root,'data','accounts',fresh[0])),false);
  assert.equal(f.service.state?.id??(await f.service.snapshot()).login.id,w.started.id);
  assert.deepEqual(await f.service.startLogin('claude',{email:'member@example.com'}),{ok:false,code:'CANCELLED'});
  // 처음 여는 검은 창
  const g=fakeSystem({claudeLoggedIn:false}),gKnown=accountFolders(g);
  g.state.holdConsole=true;
  const opening=g.service.startLogin('gpt',{console:true});
  await waitFor(()=>g.state.releaseConsole);
  const gWin=g.state.consoles.at(-1),gFresh=newFolders(g,gKnown);assert.equal(gFresh.length,1);
  g.service.dispose();
  const gBefore=g.state.killed.length;
  g.state.releaseConsole();
  assert.deepEqual(await opening,{ok:false,code:'CANCELLED'});
  await waitFor(()=>g.state.killed.slice(gBefore).includes(`/PID ${gWin.windowPid} /T /F`));
  assert.ok(g.state.killed.slice(gBefore).includes(`/PID ${gWin.windowPid} /T /F`),JSON.stringify(g.state.killed));
  assert.equal(fs.existsSync(path.join(g.root,'data','accounts',gFresh[0])),false);
  assert.notEqual((await g.service.snapshot()).login?.stage,'console');
});

test('a re-login of an expired row approved as another connected account is refused as a re-login, and a mail-less re-login of a connected row renews only its own account (카본 A1 · 아스트라 GA6)',async()=>{
  // (1) 만료된 A를 다시 로그인하다 이미 연결된 B로 승인됐다
  const f=fakeSystem({claudeLoggedIn:false});
  writeBoard(f,[{id:'r-aaaaaaaa',service:'claude',source:'auto',folder:'claude-aaaaaaaa',email:'a@example.com',plan:'max',state:'needs-login'},
    {id:'r-bbbbbbbb',service:'claude',source:'auto',folder:'claude-bbbbbbbb',email:'b@example.com',plan:'max',state:'ok'}]);
  const before=rowShape(boardRows(f));
  f.state.claudeEmail='b@example.com';
  const one=await finishClaude(f,{email:'a@example.com',replace:'r-aaaaaaaa'});
  assert.deepEqual([one.last.stage,one.last.message],['error',mismatch('a@example.com','b@example.com')]);
  assert.deepEqual(rowShape(boardRows(f)),before);
  // (2) 메일 없이 줄 ID만 넘긴 연결된 줄의 다시 로그인
  for(const how of ['same','other']){
    const g=fakeSystem({claudeLoggedIn:false});
    writeBoard(g,[{id:'r-aaaaaaaa',service:'claude',source:'auto',folder:'claude-aaaaaaaa',email:'a@example.com',plan:'max',state:'ok'}]);
    const old=path.join(g.root,'data','accounts','claude-aaaaaaaa');fs.mkdirSync(old,{recursive:true});fs.writeFileSync(path.join(old,'.credentials.json'),'{}');
    const prior=rowShape(boardRows(g));
    g.state.claudeEmail=how==='same'?'a@example.com':'b@example.com';
    const {folder,last}=await finishClaude(g,{replace:'r-aaaaaaaa'});
    if(how==='same'){
      assert.equal(last.stage,'done',last.message);
      const rows=boardRows(g).filter(r=>r.service==='claude');
      assert.deepEqual(rows.map(r=>[r.id,r.email,r.folder]),[['r-aaaaaaaa','a@example.com',path.basename(folder)]]);
      assert.ok(fs.existsSync(folder));
    }
    else{
      assert.deepEqual([last.stage,last.message],['error',mismatch('a@example.com','b@example.com')]);
      await waitFor(()=>!fs.existsSync(folder));assert.equal(fs.existsSync(folder),false);
      assert.deepEqual(rowShape(boardRows(g)),prior);assert.ok(fs.existsSync(path.join(old,'.credentials.json')));
    }
    await settleChecks(g.service);
  }
});

/* ---------- 12-12 설계 A1 · A3: 격리 읽기 · 공용 락 · 오류 갈래 ---------- */
const {acquireActiveSession}=require('../src/claude-auth-lock.cjs');
const {DatabaseSync}=require('node:sqlite');
const HOUR=3600e3;
const BUSY_SAY='다른 작업이 이 계정을 사용 중이라 잠시 뒤 다시 확인합니다.';
const PARSE_SAY='로그인은 유지되어 있으나 Claude Code 사용량 형식을 읽지 못했습니다. 앱 업데이트 후 다시 확인해 주세요.';
const EXPIRED_SAY='OAuth token has expired. Please obtain a new token or refresh your existing token.\n';
const isEph=options=>String(options.env?.CLAUDE_CONFIG_DIR||'').includes('.ephemeral-read');
function writeCreds(dir,{accessToken='AT-1',expiresAt=NOW+2*HOUR,refreshTokenExpiresAt=NOW+20*24*HOUR,accountUuid='uuid-1'}={}){
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'.credentials.json'),JSON.stringify({claudeAiOauth:{accessToken,refreshToken:'RT-original',expiresAt,refreshTokenExpiresAt,accountUuid,scopes:['user:inference','user:profile']}}));
}
// 기본 로그인(~/.claude)을 가진 Claude 줄 하나. 계정 메일은 ~/.claude.json의 oauthAccount와 같다.
async function claudeHome(opts={}){
  const f=fakeSystem(opts);
  await f.service.useExisting('claude');
  // 연결 직후 도는 확인을 끝낸 뒤부터 센다(그 확인은 로그인 파일을 쓰기 전의 기본 로그인을 읽는다).
  await f.service.check();
  const base=f.calls.length;
  const home=path.join(f.root,'home'),dir=path.join(home,'.claude');
  fs.writeFileSync(path.join(home,'.claude.json'),JSON.stringify({oauthAccount:{emailAddress:f.state.claudeEmail,accountUuid:'uuid-1'}}));
  const claudeRow=async()=>(await f.service.check()).rows.find(r=>r.service==='claude');
  const usageCalls=()=>f.calls.slice(base).filter(c=>c.argv.includes('/usage'));
  const locksHeld=()=>{
    const db=new DatabaseSync(path.join(dir,'.synk-auth-locks','claude-auth-state.sqlite'),{readOnly:true});
    try{return db.prepare('SELECT COUNT(*) AS n FROM auth_locks').get().n;}finally{db.close();}
  };
  return {f,home,dir,claudeRow,usageCalls,locksHeld,ephRoot:path.join(f.root,'data','.ephemeral-read')};
}

test('A1: a live access token is read in a throwaway folder without the refresh token, the original stays byte for byte, and old leftovers are swept',async()=>{
  const {f,dir,claudeRow,ephRoot}=await claudeHome();
  writeCreds(dir);
  const credsFile=path.join(dir,'.credentials.json'),original=fs.readFileSync(credsFile);
  // 10분 넘게 남은 고아 격리 폴더는 지우고, 막 만든 것은 둔다.
  const old=path.join(ephRoot,'claude-read-old'),young=path.join(ephRoot,'claude-read-young');
  fs.mkdirSync(old,{recursive:true});fs.mkdirSync(young);
  fs.utimesSync(old,new Date(NOW-11*60e3),new Date(NOW-11*60e3));fs.utimesSync(young,new Date(NOW-60e3),new Date(NOW-60e3));
  const seen=[];
  f.state.onSpawn=({options,joined})=>{
    if(!joined.includes('/usage')&&!joined.includes('auth status'))return;
    const d=options.env.CLAUDE_CONFIG_DIR;
    seen.push({dir:d,usage:joined.includes('/usage'),creds:d?JSON.parse(fs.readFileSync(path.join(d,'.credentials.json'),'utf8')).claudeAiOauth:null});
  };
  const row=await claudeRow();
  assert.equal(row.state,'ok');assert.equal(row.errorKind,null);assert.equal(row.live.weekly.usedPercent,31);
  // 격리 폴더의 auth status는 loginExpiresAt이 비어, 원본의 refreshTokenExpiresAt으로 로그인 기한을 채운다.
  assert.equal(row.loginUntil,NOW+20*24*HOUR);
  assert.ok(seen.some(s=>s.usage)&&seen.some(s=>!s.usage));
  for(const s of seen){
    assert.ok(s.dir&&path.resolve(s.dir).startsWith(path.resolve(ephRoot)),'every call runs in the throwaway folder');
    assert.equal(s.creds.refreshToken,'');assert.equal(s.creds.accessToken,'AT-1');
    assert.equal(fs.existsSync(s.dir),false,'the throwaway folder is removed after the read');
  }
  assert.ok(fs.readFileSync(credsFile).equals(original));
  assert.equal(fs.existsSync(old),false);assert.equal(fs.existsSync(young),true);
  // 원본 자료끼리 계정이 어긋나면 기한을 채우지 않고 알던 기한을 지킨다.
  writeCreds(dir,{accountUuid:'uuid-other',refreshTokenExpiresAt:NOW+27*24*HOUR});
  const again=await claudeRow();
  assert.equal(again.state,'ok');assert.equal(again.loginUntil,NOW+20*24*HOUR);
});

test('A1: an isolated read that finds the token revoked falls back to one refresh in the original folder under the shared lock',async()=>{
  const {f,dir,claudeRow,usageCalls,locksHeld}=await claudeHome();
  writeCreds(dir);
  const held=[];
  f.state.onSpawn=({options,joined})=>{
    if(!joined.includes('/usage'))return;
    if(isEph(options))return {out:EXPIRED_SAY,code:1};
    held.push(locksHeld());
  };
  const row=await claudeRow();
  assert.equal(row.state,'ok');assert.equal(row.live.weekly.usedPercent,31);
  // 같은 지문이면 락을 쥔 채 원본 폴더로 꼭 한 번 갱신 읽기를 한다.
  assert.deepEqual(held,[1]);
  assert.equal(usageCalls().filter(c=>!isEph(c.options)).length,1);
  assert.equal(usageCalls().find(c=>!isEph(c.options)).options.env.CLAUDE_CONFIG_DIR,undefined);
  assert.equal(locksHeld(),0);
});

test('A1: when another program already renewed the token while the lock was awaited, the read retries in a fresh throwaway folder instead of refreshing again',async()=>{
  const {f,dir,claudeRow,usageCalls}=await claudeHome();
  writeCreds(dir);
  const ephCreds=[];let first=true;
  f.state.onSpawn=({options,joined})=>{
    if(!joined.includes('/usage'))return;
    if(!isEph(options))throw new Error('the original folder must not be used');
    ephCreds.push(JSON.parse(fs.readFileSync(path.join(options.env.CLAUDE_CONFIG_DIR,'.credentials.json'),'utf8')).claudeAiOauth);
    if(first){first=false;writeCreds(dir,{accessToken:'AT-2',expiresAt:NOW+8*HOUR});return {out:EXPIRED_SAY,code:1};}
  };
  const row=await claudeRow();
  assert.equal(row.state,'ok');assert.equal(row.live.weekly.usedPercent,31);
  assert.deepEqual(ephCreds.map(c=>[c.accessToken,c.refreshToken]),[['AT-1',''],['AT-2','']]);
  assert.equal(usageCalls().filter(c=>!isEph(c.options)).length,0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'.credentials.json'),'utf8')).claudeAiOauth.refreshToken,'RT-original');
});

test('A2: a token about to expire is refreshed only under the lock, and a live session on the account makes the read step aside as busy',async()=>{
  const {f,dir,claudeRow,usageCalls}=await claudeHome();
  writeCreds(dir,{expiresAt:NOW+60e3});
  let row=await claudeRow();
  assert.equal(row.state,'ok');assert.equal(usageCalls().at(-1).options.env.CLAUDE_CONFIG_DIR,undefined);
  const session=await acquireActiveSession(dir,{purpose:'test-session'});
  assert.equal(session.ok,true);
  const before=usageCalls().length;
  try{
    row=await claudeRow();
    assert.equal(row.state,'error');assert.equal(row.errorKind,'busy');assert.equal(row.stateMessage,BUSY_SAY);
    // 원본은 부르지 않고, 마지막 정상값은 그대로 남는다.
    assert.equal(usageCalls().length,before);assert.equal(row.live.weekly.usedPercent,31);
  }finally{await session.release();}
  row=await claudeRow();
  assert.equal(row.state,'ok');assert.equal(row.errorKind,null);
  void f;
});

test('A2: without a credentials file (macOS Keychain) the read yields to a live session and reads the original only under the lock',async()=>{
  const {dir,claudeRow,usageCalls,f,locksHeld}=await claudeHome();
  fs.mkdirSync(dir,{recursive:true});
  // 락 DB를 먼저 만든다(첫 읽기).
  await claudeRow();
  const session=await acquireActiveSession(dir,{purpose:'test-session'});
  const before=usageCalls().length;
  try{
    const row=await claudeRow();
    assert.deepEqual([row.state,row.errorKind,row.stateMessage],['error','busy',BUSY_SAY]);
    assert.equal(usageCalls().length,before);
  }finally{await session.release();}
  const held=[];
  f.state.onSpawn=({joined})=>{if(joined.includes('/usage'))held.push(locksHeld());};
  const row=await claudeRow();
  assert.equal(row.state,'ok');assert.deepEqual(held,[1]);
  assert.equal(usageCalls().at(-1).options.env.CLAUDE_CONFIG_DIR,undefined);
});

test('A3: only a normal subscription answer that cannot be parsed is a format change; offline, 5xx, 429 and empty output are transient, and every read overwrites the kind',async()=>{
  const f=fakeSystem();
  await f.service.useExisting('claude');
  const read=async()=>(await f.service.check()).rows.find(r=>r.service==='claude');
  const answer=(out,code)=>{f.state.onSpawn=({joined})=>joined.includes('/usage')?{out,code}:undefined;};
  answer('API Error: 500 {"type":"error","error":{"type":"api_error","message":"Internal server error"}}\n',1);
  let row=await read();
  assert.deepEqual([row.state,row.errorKind,row.stateMessage],['error','transient','Claude Code의 사용량 화면을 읽지 못했습니다.']);
  answer('API Error: 429 {"type":"error","error":{"type":"rate_limit_error"}}\n',1);
  assert.equal((await read()).errorKind,'transient');
  answer('',0);
  assert.equal((await read()).errorKind,'transient');
  // 정상 종료 · 구독 응답 표지 · 로그인 · 요금제가 모두 맞는데 숫자가 없을 때만 형식 변경이다.
  answer('You are currently using your subscription to power your Claude Code usage\n\nCurrent week (all models) — 일주일 · 알 수 없는 꼴\n',0);
  row=await read();
  assert.deepEqual([row.state,row.errorKind,row.stateMessage],['error','parse-format',PARSE_SAY]);
  // 저장했다가 다시 읽어도 갈래가 남는다.
  const reread=createAiSubscriptions({root:path.join(f.root,'data'),platform:'win32',env:{},home:path.join(f.root,'home'),spawn:()=>{throw new Error('no spawn');},now:()=>NOW});
  assert.equal((await reread.save({settings:{usdKrw:1380}})).rows.find(r=>r.service==='claude').errorKind,'parse-format');
  // 같은 꼴이어도 비정상 종료면 형식 변경이 아니다.
  answer('You are currently using your subscription to power your Claude Code usage\n\nCurrent week (all models) — 알 수 없는 꼴\n',1);
  assert.equal((await read()).errorKind,'transient');
  // 형식 변경 다음 회차가 인터넷 끊김(갈래 없는 오류)이면 일시 오류로 덮어쓴다.
  answer('You are currently using your subscription to power your Claude Code usage\n\nCurrent week (all models) — 알 수 없는 꼴\n',0);
  assert.equal((await read()).errorKind,'parse-format');
  f.state.online=false;
  row=await read();
  assert.equal(row.errorKind,'transient');assert.match(row.stateMessage,/인터넷에 연결되지 않아/);
  f.state.online=true;f.state.onSpawn=null;
  row=await read();
  assert.equal(row.state,'ok');assert.equal(row.errorKind,null);
});

test('A3: the adapter itself reports a timeout as timeout and a missing plan as transient',async()=>{
  const adapter=require('../src/subscription-adapters/claude.cjs');
  const helpers=require('../src/subscription-common.cjs');
  const root=makeTmp('synk-claude-kind-');
  const make=reply=>adapter.create({runtime:{runTool:async(_file,args)=>reply(args),tools:{claude:{path:'claude'}}},
    accounts:{accountsDir:path.join(root,'accounts'),home:path.join(root,'home'),homeEnv:()=>({}),rows:()=>[],claudeRunCwd:()=>undefined},system:{},now:()=>NOW,helpers});
  const timeout=await make(()=>({code:-2,out:'',err:''})).read({service:'claude',folder:null});
  assert.deepEqual([timeout.state,timeout.errorKind,timeout.message],['error','timeout','Claude Code가 제때 답하지 않았습니다. 잠시 뒤 다시 확인해 주세요.']);
  const noPlan=await make(args=>args.includes('auth')?{code:0,out:JSON.stringify({loggedIn:true,email:'a@example.com',subscriptionType:null}),err:''}:{code:0,out:'Total cost: $0\n',err:''}).read({service:'claude',folder:null});
  assert.deepEqual([noPlan.errorKind,noPlan.message],['transient','이 계정은 Claude Pro·Max 구독 한도가 없습니다.']);
  assert.equal(adapter.PARSE_FORMAT_MESSAGE,PARSE_SAY);assert.equal(adapter.BUSY_MESSAGE,BUSY_SAY);
});

test('A2: moving a Claude row to a new login folder waits for work on the old folder and leaves everything as it was when the lock never frees',async()=>{
  const authLockOptions={timeoutMs:300};
  const f=fakeSystem({claudeLoggedIn:false,authLockOptions});
  const login=async(email,replace,during)=>{
    const started=await f.service.startLogin('claude',{email,replace});assert.equal(started.ok,true);
    const folder=f.calls.filter(c=>c.argv.includes('login')).at(-1).options.env.CLAUDE_CONFIG_DIR;
    await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));
    f.service.submitCode(started.id,'abcDEF123456#state');
    if(during)await during();
    for(let i=0;i<300&&!['done','error'].includes(f.changes.at(-1)?.login?.stage);i++)await new Promise(r=>setTimeout(r,10));
    return {folder,last:f.changes.at(-1).login};
  };
  const one=await login('member@example.com');assert.equal(one.last.stage,'done');
  const rowId=(await f.service.snapshot()).rows.find(r=>r.service==='claude').id;
  // 옛 폴더를 쓰는 작업이 끝나지 않으면 교체하지 않는다. 줄과 옛 폴더는 그대로, 새 폴더는 치운다.
  const session=await acquireActiveSession(one.folder,{purpose:'test-session'});
  const two=await login('member@example.com',rowId);
  assert.equal(two.last.stage,'error');
  assert.equal(two.last.message,'다른 작업이 이 계정을 사용 중이라 로그인 교체를 마치지 못했습니다. 작업이 끝난 뒤 다시 시도해 주세요.');
  assert.ok(fs.existsSync(one.folder));assert.equal(fs.existsSync(two.folder),false);
  // 성공 경로는 실제로 기존 세션을 확인한 뒤 잠금을 푼다. 한 번의 재시도 간격이 최대 300ms다.
  let sawSession=false;
  authLockOptions.timeoutMs=5000;
  authLockOptions.isPidAlive=pid=>{
    if(pid===process.pid)sawSession=true;
    return true;
  };
  const three=await login('member@example.com',rowId,async()=>{
    try{
      await waitFor(()=>sawSession,1000);
      assert.ok(sawSession,'교체하기 전에 진행 중인 세션을 확인한다');
      assert.equal(f.changes.at(-1).login.stage,'verifying');
      assert.ok(fs.existsSync(one.folder));
    }finally{await session.release();}
  });
  assert.equal(three.last.stage,'done');
  assert.ok(fs.existsSync(three.folder));
  for(let i=0;i<50&&fs.existsSync(one.folder);i++)await new Promise(r=>setTimeout(r,10));
  assert.equal(fs.existsSync(one.folder),false);
});

/* ---------- 트랙 A r2: 아스트라 GA6 · GA7 · GA8 · GA10 · 카본 A2 · A6 ---------- */
const USAGE_OK='You are currently using your subscription to power your Claude Code usage\n\nCurrent session: 12% used · resets 1pm (Asia/Seoul)\nCurrent week (all models): 10% used · resets Dec 17, 11am (Asia/Seoul)\n';
// 어댑터를 바로 만든다. reply(args,env)가 runTool의 답을 정한다.
function claudeAdapter(reply,{adapter=require('../src/subscription-adapters/claude.cjs')}={}){
  const root=makeTmp('synk-claude-r2-'),accountsDir=path.join(root,'accounts');
  const homeEnv=(_svc,folder)=>folder?{CLAUDE_CONFIG_DIR:path.join(accountsDir,folder)}:{};
  const made=adapter.create({runtime:{runTool:async(_file,args,{extraEnv}={})=>reply(args,extraEnv||{}),tools:{claude:{path:'claude'}}},
    accounts:{accountsDir,home:path.join(root,'home'),homeEnv,rows:()=>[],claudeRunCwd:()=>undefined},system:{},now:()=>NOW,helpers:require('../src/subscription-common.cjs')});
  return {...made,root,accountsDir};
}
const authOk=(extra={})=>({code:0,out:JSON.stringify({loggedIn:true,email:'a@example.com',subscriptionType:'max',...extra}),err:''});

test('GA7: a /usage read that timed out after printing part of the numbers is a timeout, not a fresh value',async()=>{
  const a=claudeAdapter(args=>args.includes('/usage')?{code:-2,out:USAGE_OK,err:''}:authOk());
  const r=await a.read({service:'claude',folder:null});
  assert.deepEqual([r.state,r.errorKind,r.message],['error','timeout','Claude Code가 제때 답하지 않았습니다. 잠시 뒤 다시 확인해 주세요.']);
  assert.equal(r.live,undefined);
  assert.match(r.detail,/using your subscription/);
});

test('GA6: an explicit "could not load usage" answer stays transient even when a usage header is printed',async()=>{
  const a=claudeAdapter(args=>args.includes('/usage')?{code:0,out:'You are currently using your subscription\n\nCurrent week (all models)\nCould not load usage data.\n',err:''}:authOk());
  const r=await a.read({service:'claude',folder:null});
  assert.deepEqual([r.state,r.errorKind,r.message],['error','transient','Claude Code의 사용량 화면을 읽지 못했습니다.']);
  const b=claudeAdapter(args=>args.includes('/usage')?{code:0,out:'You are currently using your subscription\n\nCurrent week (all models): ten percent\n',err:''}:authOk());
  assert.equal((await b.read({service:'claude',folder:null})).errorKind,'parse-format');
});

test('GA8: a per-model weekly header whose model name wraps onto the next line is never taken as the all-models week',()=>{
  const now=new Date(NOW);
  const boxed='│ Current session: 12% used · resets 1pm (Asia/Seoul) │\n│ Current week │\n│ (Fable): 7% used │\n';
  const u=parseClaudeUsage(boxed,now);
  assert.equal(u.session.usedPercent,12);
  assert.equal(u.weekly,null);
  // all models가 다음 줄에 오면 전체 주간으로 받는다.
  const all=parseClaudeUsage('│ Current session: 12% used │\n│ Current week │\n│ (all models): 9% used │\n',now);
  assert.equal(all.weekly.usedPercent,9);
});

test('A6: verify falls back to the original folder under the lock when the throwaway check says signed out',async()=>{
  const seen=[];
  const a=claudeAdapter((args,env)=>{
    const eph=String(env.CLAUDE_CONFIG_DIR||'').includes('.ephemeral-read');
    seen.push(eph?'eph':'orig');
    return eph?{code:0,out:JSON.stringify({loggedIn:false}),err:''}:authOk({loginExpiresAt:new Date(NOW+9*24*HOUR).toISOString()});
  });
  const folder='claude-abcdefgh';
  writeCreds(path.join(a.accountsDir,folder));
  const v=await a.verify(folder);
  assert.deepEqual(seen,['eph','orig']);
  // 원본으로 다시 봤으니 원본 응답의 기한을 쓴다(격리 기한 채우기 아님).
  assert.deepEqual([v.ok,v.email,v.plan,v.loginUntil],[true,'a@example.com','max',NOW+9*24*HOUR]);
});

test('GA10: when another program renewed the token during the lock wait, the lock is released exactly once and the retry runs outside it',async()=>{
  const lockModule=require('../src/claude-auth-lock.cjs');
  const adapterPath=require.resolve('../src/subscription-adapters/claude.cjs');
  const realAcquire=lockModule.acquireAuthLock;
  const releases=[];let holding=0;const heldDuringRetry=[];
  lockModule.acquireAuthLock=async(...args)=>{
    const lock=await realAcquire(...args);
    if(!lock.ok)return lock;
    holding++;const i=releases.push(0)-1;
    return {...lock,release:async()=>{releases[i]++;if(releases[i]===1)holding--;return lock.release();}};
  };
  delete require.cache[adapterPath];
  try{
    const adapter=require(adapterPath);
    const folder='claude-dclretry';
    let usage=0,dir=null;
    const a=claudeAdapter((args,env)=>{
      if(!args.includes('/usage'))return authOk();
      usage++;
      if(usage===1){writeCreds(dir,{accessToken:'AT-2',expiresAt:NOW+8*HOUR});return {code:1,out:EXPIRED_SAY,err:''};}
      heldDuringRetry.push(holding);
      assert.ok(String(env.CLAUDE_CONFIG_DIR||'').includes('.ephemeral-read'),'the retry reads in a throwaway folder');
      return {code:0,out:USAGE_OK,err:''};
    },{adapter});
    dir=path.join(a.accountsDir,folder);
    writeCreds(dir);
    const r=await a.read({service:'claude',folder});
    assert.equal(r.state,'ok');assert.equal(r.live.weekly.usedPercent,10);
    assert.deepEqual(releases,[1]);
    assert.deepEqual(heldDuringRetry,[0]);
  }finally{
    lockModule.acquireAuthLock=realAcquire;
    delete require.cache[adapterPath];
  }
});

// ── 트랙 A r3: 아스트라 GA1 · GA2 · GA3 · GA7 · GA8 ──
test('GA1 r3: a timed-out read whose partial output says the token expired is a timeout and never falls back to the original folder',async()=>{
  const seen=[];
  const a=claudeAdapter((args,env)=>{
    if(!args.includes('/usage'))return authOk();
    seen.push(String(env.CLAUDE_CONFIG_DIR||'').includes('.ephemeral-read')?'eph':'orig');
    return {code:-2,out:'OAuth token has expired.\n',err:''};
  });
  const folder='claude-timeoutx';
  writeCreds(path.join(a.accountsDir,folder));
  const r=await a.read({service:'claude',folder});
  assert.deepEqual([r.state,r.errorKind,r.message],['error','timeout','Claude Code가 제때 답하지 않았습니다. 잠시 뒤 다시 확인해 주세요.']);
  assert.deepEqual(seen,['eph']);
  // 원본 폴더 읽기도 같다(로그인 필요가 아니다).
  const b=claudeAdapter(args=>args.includes('/usage')?{code:-2,out:'OAuth token has expired.\n',err:''}:authOk());
  const o=await b.read({service:'claude',folder:null});
  assert.deepEqual([o.state,o.errorKind],['error','timeout']);
});

test('GA2 r3: verify does not accept a timed-out or failed auth status that still printed loggedIn true',async()=>{
  const seen=[];
  const a=claudeAdapter((args,env)=>{
    const eph=String(env.CLAUDE_CONFIG_DIR||'').includes('.ephemeral-read');
    seen.push(eph?'eph':'orig');
    return eph?{code:-2,out:JSON.stringify({loggedIn:true,email:'a@example.com',subscriptionType:'max'}),err:''}:authOk({loginExpiresAt:new Date(NOW+9*24*HOUR).toISOString()});
  });
  const folder='claude-verifyto';
  writeCreds(path.join(a.accountsDir,folder));
  const v=await a.verify(folder);
  // 격리 확인이 시간 초과면 원본 폴더로 다시 본다.
  assert.deepEqual(seen,['eph','orig']);
  assert.deepEqual([v.ok,v.loginUntil],[true,NOW+9*24*HOUR]);
  // 원본도 비정상 종료면 성공으로 인정하지 않는다.
  const b=claudeAdapter(()=>({code:1,out:JSON.stringify({loggedIn:true,email:'a@example.com',subscriptionType:'max'}),err:''}));
  const folder2='claude-verifyfl';
  writeCreds(path.join(b.accountsDir,folder2));
  assert.deepEqual(await b.verify(folder2),{ok:false});
  const c=claudeAdapter(()=>({code:-2,out:JSON.stringify({loggedIn:true}),err:''}));
  assert.deepEqual(await c.verify(null),{ok:false});
});

test('GA3 r3: a partial session number next to an explicit load failure is transient, not a fresh value',async()=>{
  const a=claudeAdapter(args=>args.includes('/usage')?{code:0,out:'Current session: 12% used\nCurrent week (all models)\nCould not load usage data.\n',err:''}:authOk());
  const r=await a.read({service:'claude',folder:null});
  assert.deepEqual([r.state,r.errorKind,r.message],['error','transient','Claude Code의 사용량 화면을 읽지 못했습니다.']);
  assert.equal(r.live,undefined);
});

test('GA7 · GA8 r3: the fallback parser takes only an exact all-models week and stops at a load failure or another usage item',()=>{
  const now=new Date(NOW);
  const small=parseClaudeUsage('│ Current week │\n│ (small models): 7% used │\n',now);
  assert.equal(small.weekly,null);
  const sameLine=parseClaudeUsage('│ Current week (small models) │\n│ 7% used │\n',now);
  assert.equal(sameLine.weekly,null);
  const failed=parseClaudeUsage('│ Current week (all models) │\n│ Could not load usage data. │\n│ Extra usage: 80% used │\n',now);
  assert.equal(failed.weekly,null);
  const extra=parseClaudeUsage('│ Current week (all models) │\n│ Extra usage: 80% used │\n',now);
  assert.equal(extra.weekly,null);
  // 초기화 줄은 블록에 남는다.
  const ok=parseClaudeUsage('│ Current week (all  Models) │\n│ 40% used │\n│ Resets 9:30pm │\n',now);
  assert.equal(ok.weekly.usedPercent,40);
});

/* ---------- 트랙 A v2-r3: 아스트라 v2-r2 GA2 ---------- */
test('GA2: a byok pre-check auth status that timed out with loggedIn:false is a timeout, never needs-login',async()=>{
  const usage=[];
  const a=claudeAdapter(args=>{
    if(args.includes('/usage')){usage.push(args);return {code:0,out:USAGE_OK,err:''};}
    return {code:-2,out:'{"loggedIn":false}',err:''};
  });
  const r=await a.read({service:'claude',folder:null,byokRead:true});
  assert.deepEqual([r.state,r.errorKind,r.message],['error','timeout','Claude Code가 제때 답하지 않았습니다. 잠시 뒤 다시 확인해 주세요.']);
  assert.equal(usage.length,0,'사전 확인이 끝나지 않았으면 /usage를 부르지 않는다');
  // 실제 CLI는 로그인이 없으면 loggedIn:false와 함께 종료 코드 1을 낸다(12-13 실측). 이 답은 제때 온 분명한 답이라 로그인 필요다.
  const out=claudeAdapter(args=>args.includes('/usage')?{code:0,out:USAGE_OK,err:''}:{code:1,out:'{"loggedIn":false,"authMethod":"none"}',err:''});
  assert.equal((await out.read({service:'claude',folder:null,byokRead:true})).state,'needs-login');
  // 읽지 못한 답(빈 출력 · 비정상 종료)은 일시 실패다.
  const garbled=claudeAdapter(args=>args.includes('/usage')?{code:0,out:USAGE_OK,err:''}:{code:-1,out:'',err:'spawn ENOENT'});
  const g=await garbled.read({service:'claude',folder:null,byokRead:true});
  assert.deepEqual([g.state,g.errorKind],['error','transient']);
  // 숫자를 못 읽은 /usage 뒤의 auth status가 시간 초과로 loggedIn:false를 섞어 내도 로그인 필요로 단정하지 않는다.
  const late=claudeAdapter(args=>args.includes('/usage')?{code:0,out:'Total cost: $0\n',err:''}:{code:-2,out:'{"loggedIn":false}',err:''});
  const l=await late.read({service:'claude',folder:null});
  assert.deepEqual([l.state,l.errorKind],['error','timeout']);
});

/* 12-16 GPT 6.3 검수 P1-1: 줄의 로그인이 다른 계정으로 바뀐 채 한도 조회가 실패하면, 앞 계정의 사용량(live · usedUpAt · 초기화 일정)이
   새 계정의 「읽지 못함 · 마지막 값」으로 보이지 않게 비운다. 같은 계정의 실패는 마지막 값을 지킨다 */
test('a failed read after the row switched to another account drops the previous account usage',async()=>{
  const f=fakeSystem();
  assert.equal((await f.service.useExisting('gpt')).ok,true);
  let snap=await f.service.check();
  const id=snap.rows.find(r=>r.service==='gpt').id,get=()=>snap.rows.find(r=>r.id===id);
  assert.deepEqual([get().state,get().email,get().live.weekly.usedPercent,get().usedUpAt],['ok','synk@example.com',100,NOW]);
  // 같은 계정의 실패: 마지막 값은 그대로 둔다
  f.state.codexLimitsError=true;snap=await f.service.check([id]);
  assert.deepEqual([get().state,get().email,get().live?.weekly?.usedPercent,get().usedUpAt],['error','synk@example.com',100,NOW]);
  // 다른 계정으로 바뀐 채 실패: 앞 계정의 값은 남지 않는다
  f.state.codexEmail='other@example.com';snap=await f.service.check([id]);
  assert.deepEqual([get().state,get().email,get().live,get().usedUpAt,get().resetDay,get().resetHour],['error','other@example.com',null,null,null,null]);
  // 그 계정을 다시 읽으면 새 값이 선다
  f.state.codexLimitsError=false;snap=await f.service.check([id]);
  assert.deepEqual([get().state,get().email,get().live.weekly.usedPercent],['ok','other@example.com',100]);
});

/* 12-16 GPT 6.3 재검수 P1-1: 「읽지 못함 · 마지막 값」은 그 값을 읽은 계정(live.email)이 지금 줄의 계정과 같을 때만 보인다.
   (1) 메일 없이 주간 값을 읽은 줄을 다른 계정이 이어받은 뒤 조회가 실패하거나 (2) 옛 판이 앞 계정의 live를 남긴 채 메일만 바꿔 저장한 줄은
   새 계정 줄에 앞 값을 보이지 않는다. 같은 계정의 정상 읽기 뒤 실패는 마지막 값을 그대로 보인다 */
test('the last weekly value shows only for the account it was read from',async()=>{
  const {briefBoard,briefGroups}=await import('../renderer/solio-brief.mjs');
  const shown=(snap,email)=>{const cols=briefBoard(snap,briefGroups(snap,NOW),NOW).cols,r=cols.flatMap(c=>c.rows).find(x=>x.id===snap.rows.find(y=>String(y.email).toLowerCase()===email.toLowerCase()).id);return [r.tone,r.pct,r.note];};
  const unread=['fix','','읽지 못했습니다'];
  // 주간 초기화가 사흘 뒤인 답(기본 답은 일주일 넘게 남아 「읽지 못함 · 값」 자체가 서지 않는다)
  const usage=left=>agyUsage(left).replace('2026-10-24T03:06:00Z','2026-10-20T03:06:00Z');
  // (1) 메일 없이 읽힌 주간 42%(남은 0.58) → 다른 계정이 로그인한 채 사용량 조회 실패
  const one=fakeSystem();
  writeBoard(one,[{id:'r-gem00001',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok'}]);
  one.state.geminiEmail=null;one.state.geminiUsage=usage(0.58);
  let snap=await one.service.check();
  assert.deepEqual(geminiRows(snap).map(r=>[r.email,r.state,r.live?.weekly?.usedPercent,r.live?.email]),[[null,'ok',42,undefined]]);
  one.state.geminiEmail='b@example.com';one.state.geminiUsage='{"status":"ERROR"}';
  snap=await one.service.check();
  assert.deepEqual(geminiRows(snap).map(r=>[r.email,r.state]),[['b@example.com','error']]);
  assert.deepEqual(shown(snap,'b@example.com'),unread);
  await settleChecks(one.service);one.service.dispose();
  // (2) 옛 판이 A의 live를 남긴 채 B로 바꿔 저장한 줄(live에 메일이 없다)
  const old=fakeSystem();
  writeBoard(old,[{id:'r-gem00002',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'error',email:'b@example.com',
    live:{readAt:NOW-60e3,weekly:{usedPercent:58,resetsAt:NOW+3*864e5}}}]);
  snap=await old.service.snapshot();
  assert.deepEqual(shown(snap,'b@example.com'),unread);
  old.service.dispose();
  // 같은 계정의 정상 읽기 뒤 실패: 마지막 값이 보인다(메일은 대소문자를 가리지 않는다)
  const same=fakeSystem();
  writeBoard(same,[{id:'r-gem00003',service:'gemini',source:'auto',label:'Gemini',kind:'weekly',state:'ok',email:'C@Example.com'}]);
  same.state.geminiEmail='c@example.com';same.state.geminiUsage=usage(0.58);
  snap=await same.service.check();
  assert.deepEqual(geminiRows(snap).map(r=>[r.state,r.live.weekly.usedPercent,r.live.email]),[['ok',42,'c@example.com']]);
  same.state.geminiUsage='{"status":"ERROR"}';
  snap=await same.service.check();
  const [tone,pct,note]=shown(snap,'C@Example.com');
  assert.deepEqual([tone,pct],['away','주간 42%']);
  assert.match(note,/^읽지 못함, .+ 값$/);
  await settleChecks(same.service);same.service.dispose();
});
