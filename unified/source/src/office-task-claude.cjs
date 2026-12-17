'use strict';
const fs=require('./write-guard.cjs').fsp;
const path=require('node:path');
const {randomUUID,createHmac,createHash}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {hashPrompt}=require('./office-task-claude-hook.cjs');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const {existsSync}=require('node:fs');
const {acquireAuthLock,acquireActiveSession,readClaudeCredentials}=require('./claude-auth-lock.cjs');
// 회원이 고른 실행 권한(12-04). 「실행 전 확인」이거나 고르지 않았으면 기본값으로 묻는다
const PERMISSION_FLAG=Object.freeze({readonly:'plan',auto_scoped:'acceptEdits'});
const fail = code=>Object.assign(new Error(code),{code});

async function runClaude(spec,hooks,tools) {
  const {file,nodeExe,base}=tools;
  if(!await hooks.checkpoint()) throw fail('CANCELLED');
  const sessionId=spec.sessionId || randomUUID();
  const dir=await fs.mkdtemp(path.join(base,'claude-'+(tools.mark||'')));
  let terminal=null,closed=false,sessionLock=null;
  // 이 실행이 쓰는 Claude 계정 폴더. 시험(node --test)은 명시한 폴더가 없으면 실제 사용자 홈의 ~/.claude를 건드리지 않는다.
  // 기본 폴더(~/.claude)는 폴더가 있으면 잠근다. macOS Keychain처럼 .credentials.json 없이 폴더만 있어도 배타 세션 보호가 빠지지 않게 한다.
  const defaultAuthDir=!process.env.NODE_TEST_CONTEXT?path.join(os.homedir(),'.claude'):null;
  const authDir=tools.authLock===false?null
    :tools.authLockDir||tools.env?.CLAUDE_CONFIG_DIR||(defaultAuthDir&&existsSync(defaultAuthDir)?defaultAuthDir:null);
  const lockOptions=tools.authLockOptions||{};
  try {
    const dest=path.join(dir,'settings.json');
    const profileDir=path.join(dir,'console-profiles');
    await fs.mkdir(profileDir,{mode:0o700});
    if(tools.env)tools.env.ANTHROPIC_CONFIG_DIR=profileDir;
    const names=['SessionStart','UserPromptSubmit','Notification','Stop','SubagentStop','StopFailure','SessionEnd'];
    const nativeHooks={};
    for(const name of names){
      const command={type:'command',command:nodeExe,args:[require.resolve('./office-task-claude-hook.cjs'),dir,sessionId,name],timeout:20};
      if(name==='UserPromptSubmit')command.onFailure='block';
      nativeHooks[name]=[{hooks:[command]}];
    }
    await fs.writeFile(dest,JSON.stringify({env:{ANTHROPIC_CONFIG_DIR:profileDir},hooks:nativeHooks}),{flag:'wx',mode:0o600});
    // 12-12 설계: accessToken이 5분 안에 끝나면 실행 전에 공용 갱신 락 안에서 한 번만 갱신해 둔다(다른 읽기 · 워커와 refreshToken을 동시에 보내지 않게).
    // 락을 못 잡으면(다른 갱신 · 활성 세션) 잠그지 않은 채 갱신으로 넘어가지 않고 멈춘다.
    let preSubscriber;
    if(authDir){
      const creds=readClaudeCredentials(authDir);
      if(creds.hasFile&&(!creds.accessToken||!Number.isFinite(creds.expiresAt)||creds.expiresAt<=Date.now()+5*60_000)){
        const lock=await acquireAuthLock(authDir,{purpose:'office-pre-refresh',waitForSessions:false,signal:hooks.signal,...lockOptions});
        if(!lock.ok){
          if(lock.reason==='aborted')throw fail('CANCELLED');
          throw fail('PROVIDER');
        }
        try{
          if(tools.preRefresh)await tools.preRefresh(file,hooks.signal,dest);
          else preSubscriber=await tools.auth(file,hooks.signal,dest);
        }finally{await lock.release();}
      }
      // 원본 계정 폴더를 쓰는 구간(로그인 확인 · init 확인부터 창이 닫힐 때까지)은 배타 활성 세션으로 올려,
      // 그동안 솔리오 읽기 · 카나리 · 다른 워커가 같은 폴더의 refreshToken을 건드리지 않게 한다(12-12 설계 공통 B).
      sessionLock=await acquireActiveSession(authDir,{purpose:'office-task',exclusive:true,signal:hooks.signal,...lockOptions});
      if(!sessionLock.ok){
        const reason=sessionLock.reason;sessionLock=null;
        throw fail(reason==='aborted'||hooks.signal?.aborted?'CANCELLED':'PROVIDER');
      }
    }
    const subscriber=preSubscriber!==undefined?preSubscriber:await tools.auth(file,hooks.signal,dest);
    if(!subscriber)throw fail('LOGIN');
    const providerTag=createHmac('sha256',spec.providerSalt || spec.id).update(String(subscriber)).digest('hex');
    if(spec.sessionId){
      if(!spec.providerTag)throw fail('SESSION');
      if(spec.providerTag!==providerTag)throw fail('LOGIN');
    }
    // If managed policy changes after the probe, the actual console can receive
    // only this random dispatch marker. Its verified submit hook supplies the work.
    const prompt='솔리오 사무실 업무 '+randomUUID()+'. 이 차례에 전달된 업무 설명을 수행하세요. 설명이 없으면 작업하지 말고 기다리세요.';
    const expected=hashPrompt(prompt);
    const probeId=randomUUID(),nonce=randomUUID();
    const body=(spec.role?'부서의 역할\n'+spec.role+'\n\n':'')+'회원이 맡긴 업무\n'+spec.prompt;
    await fs.writeFile(path.join(dir,'request.txt'),body,{flag:'wx',mode:0o600});
    await fs.writeFile(path.join(dir,'subscriber.json'),JSON.stringify({file,cwd:spec.cwd,subscriber,prompt:expected,bodyHash:hashPrompt(body),probeId,nonce}),{flag:'wx',mode:0o600});
    if(!await hooks.checkpoint())throw fail('CANCELLED');
    // Managed settings can suppress every per-session hook. Test the actual CLI
    // in this folder without a user message before starting a conversation.
    const checkArgs=['--init-only','--session-id',probeId,'--setting-sources','user','--settings',dest];
    try{
      const check=tools.initOnly||exec;
      await check(file,checkArgs,{cwd:spec.cwd,env:tools.env,signal:hooks.signal,timeout:30000,maxBuffer:262144,windowsHide:true,shell:false});
    }catch{throw fail(hooks.signal.aborted?'CANCELLED':'HOOKS_OFF');}
    const proof=await fs.readFile(path.join(dir,'probe-ready.json'),'utf8').then(JSON.parse).catch(()=>null);
    if(proof?.id!==probeId || proof?.nonce!==nonce)throw fail('HOOKS_OFF');
    if(proof.privateProfile!==true)throw fail('LOGIN');
    const args=[spec.sessionId?'--resume':'--session-id',sessionId,'--setting-sources','user','--settings',dest,'--permission-mode',PERMISSION_FLAG[spec.permissionMode]||'default'];
    args.push('--',prompt);
    if(!await hooks.session(sessionId,providerTag) || !await hooks.checkpoint()) throw fail('CANCELLED');
    if(spec.sessionId && await tools.auth(file,hooks.signal,dest)!==subscriber)throw fail('LOGIN');
    const startedAt=Date.now();
    terminal=await tools.open(file,args,spec.cwd);
    void terminal.closed.then(()=>{closed=true;});
    if(!await hooks.terminal(terminal.focus,null)) throw fail('CANCELLED');
    let matched=false, candidate=null, published=null, savedPreview=null, eligible=false, idle=false, lastActivity=Date.now(), nextAccessCheck=0, nextProof=0, waiting=true;
    const verifyTurn=tools.confirmTurn||createClaudeTurnVerifier();
    async function resultIfReady(ending=false,refreshProof=ending){
      if(!candidate)return null;
      const confirmed=eligible && await verifyTurn({transcript:candidate.transcript,sessionId,cwd:spec.cwd,prompt,answer:candidate.answer,startedAt,idle,refreshProof});
      if(!confirmed && !ending && (savedPreview===candidate || !hooks.provisional))return null;
      let account;
      try{account=await tools.auth(file,hooks.signal,dest);}
      catch(error){
        if(error.code==='PROVIDER'){
          if(!ending)return null;
          if(savedPreview)return {answer:savedPreview.answer,sessionId,unconfirmed:true};
        }
        throw error;
      }
      if(account!==subscriber)throw fail('LOGIN');
      if(!confirmed && !ending){
        published=candidate;
        try{
          if(!await hooks.provisional(candidate.answer))throw fail('CANCELLED');
          savedPreview=candidate;
        }
        catch(error){
          // A transient disk failure must not end a turn that can still complete.
          if(error.code!=='WRITE')throw error;
        }
        return null;
      }
      return {answer:candidate.answer,sessionId,...(confirmed?{}:{unconfirmed:true})};
    }
    for(;;) {
      if(hooks.signal.aborted)throw fail('CANCELLED');
      if(Date.now()>=nextAccessCheck){
        if(!await hooks.checkpoint())throw fail('CANCELLED');
        nextAccessCheck=Date.now()+3000;
      }
      const files=(await fs.readdir(dir)).filter(f=>/^\d+-[a-f0-9-]{36}\.event$/.test(f)).sort();
      for(const name of files) {
        const where=path.join(dir,name), event=JSON.parse(await fs.readFile(where,'utf8'));
        await fs.unlink(where); lastActivity=Date.now();
        if(event.type==='prompt'){
          if(matched || event.hash!==expected){eligible=false;if(candidate)return await resultIfReady(true);throw fail('SESSION');}
          matched=true;waiting=false;await hooks.running();
        } else if(event.type==='terminal' || event.type==='unknown'){
          candidate=published;eligible=false;waiting=true;await hooks.terminal(terminal.focus);
        } else if((event.type==='working' || event.type==='wake') && matched){
          candidate=published;eligible=false;waiting=false;await hooks.running();
        } else if(event.type==='fail'){
          if(event.code==='SESSION' && candidate){eligible=false;return await resultIfReady(true);}
          throw fail(event.code);
        } else if(event.type==='answer' && matched){candidate=event;eligible=true;nextProof=0;idle=false;}
        else if(event.type==='idle' || event.type==='idleEnd' || event.type==='end'){
          idle=event.type==='idle';
          const result=await resultIfReady(!idle,true);if(result)return result;
          if(!idle)throw fail('TERMINAL_CLOSED');
        }
      }
      if(closed && !files.length){const result=await resultIfReady(true);if(result)return result;throw fail('TERMINAL_CLOSED');}
      if(!matched && Date.now()-startedAt>60000 && !await fs.stat(path.join(dir,'console-ready.json')).catch(()=>null))throw fail('HOOKS_OFF');
      if(candidate && (eligible || candidate===published && savedPreview!==candidate) && Date.now()>=nextProof){
        const result=await resultIfReady();if(result)return result;
        nextProof=Date.now()+1500;
      }
      if(!waiting && !candidate && Date.now()-lastActivity>90000){waiting=true;await hooks.terminal(terminal.focus,null);}
      await delay(250,undefined,{signal:hooks.signal}).catch(()=>{throw fail('CANCELLED');});
    }
  } finally {
    try{if(terminal) {terminal.stop();await terminal.closed;}}
    finally{if(sessionLock)await sessionLock.release();}
    // This randomly created, immediate child of base only contains our private hook settings and receipts.
    if(path.dirname(path.resolve(dir))===path.resolve(base)) await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});
  }
}
const {goodId}=require('./office-task-store.cjs');
const {constants:fsFlags}=require('node:fs');
const os=require('node:os');
const MAX_TRANSCRIPT_TAIL=16*1024*1024;
const MAX_TRANSCRIPT_LINES=50000;
const normalText=text=>typeof text==='string'?text.replace(/\r\n/g,'\n'):null;
const samePath=(left,right)=>typeof left==='string'&&path.isAbsolute(left)&&path.relative(left,right)==='';

function messageText(message,assistant=false){
  const content=message?.content;
  if(typeof content==='string')return normalText(content);
  if(!Array.isArray(content))return null;
  const parts=[];
  for(const block of content){
    if(block?.type==='text' && typeof block.text==='string')parts.push(block.text);
    else if(!assistant || !['thinking','redacted_thinking'].includes(block?.type))return null;
  }
  return parts.length?normalText(parts.join('\n')):null;
}

// Only the single session reported by this job may provide evidence. Bound the
// read even when a long resumed conversation has a large local history.
const sameSnapshot=(left,right)=>left.dev===right.dev&&left.ino===right.ino&&left.size===right.size&&
  left.mtimeNs===right.mtimeNs&&left.ctimeNs===right.ctimeNs;

async function withTranscript(transcript,root,sessionId,read){
  if(!path.isAbsolute(transcript)||!path.isAbsolute(root))return null;
  const relative=path.relative(root,transcript);
  const parts=relative.split(path.sep);
  if(path.isAbsolute(relative)||parts.length!==2||!parts[0]||parts[0]==='..'||
    parts[1]!==sessionId+'.jsonl')return null;
  const project=path.dirname(transcript);
  const [rootStat,folderStat,fileStat,realRoot,realFile]=await Promise.all([
    fs.lstat(root),fs.lstat(project),fs.lstat(transcript,{bigint:true}),fs.realpath(root),fs.realpath(transcript)
  ]);
  if(!rootStat.isDirectory()||!folderStat.isDirectory()||!fileStat.isFile()||fileStat.nlink>1||
    !samePath(realRoot,root)||!samePath(realFile,transcript))return null;
  const handle=await fs.open(transcript,fsFlags.O_RDONLY|(fsFlags.O_NOFOLLOW||0));
  try {
    const opened=await handle.stat({bigint:true});
    // Writers may append before open. Bind to the same file, then use the
    // opened snapshot for both the read limit and the stability check below.
    if(!opened.isFile()||opened.nlink>1n||opened.dev!==fileStat.dev||opened.ino!==fileStat.ino||
      !opened.size||opened.size>Number.MAX_SAFE_INTEGER)return null;
    const result=await read(handle,opened);
    const [after,realAfter]=await Promise.all([fs.lstat(transcript,{bigint:true}),fs.realpath(transcript)]);
    return sameSnapshot(after,opened)&&samePath(realAfter,transcript)?result:null;
  } finally {await handle.close();}
}

async function transcriptTail(transcript,root,sessionId){
  return withTranscript(transcript,root,sessionId,async(handle,opened)=>{
    const size=Number(opened.size),offset=Math.max(0,size-MAX_TRANSCRIPT_TAIL),count=size-offset;
    const buffer=Buffer.alloc(count);
    let read=0;
    while(read<count){
      const part=await handle.read(buffer,read,count-read,offset+read);
      if(!part.bytesRead)return null;
      read+=part.bytesRead;
    }
    // A writer may not have finished the final JSONL record yet.
    if(buffer[count-1]!==10)return null;
    const first=offset?buffer.indexOf(10)+1:0;
    if(offset&&!first)return null;
    return buffer.subarray(first).toString('utf8');
  });
}

function trackBackgroundLaunch(row,promptId,calls,agents){
  if(!goodId(promptId))return;
  const content=row.message?.content;
  if(!Array.isArray(content))return;
  if(row.type==='assistant'){
    for(const block of content){
      // Ctrl+B can move an already-running foreground Agent into the background.
      // Its native async_launched result below is the authority on how it ran.
      if(block?.type==='tool_use'&&['Agent','Task'].includes(block.name)&&typeof block.id==='string')
        calls.set(block.id,{source:row.uuid,parent:promptId});
    }
  }else if(row.type==='user'){
    const result=row.toolUseResult;
    if(result?.isAsync!==true||result.status!=='async_launched'||typeof result.agentId!=='string'||typeof result.description!=='string')return;
    for(const block of content){
      const call=calls.get(block?.tool_use_id);
      if(block?.type==='tool_result'&&call&&call.source===row.sourceToolAssistantUUID){
        agents.set(result.agentId,{id:result.agentId,tool:block.tool_use_id,parent:call.parent,description:result.description});
      }
    }
  }
}

// The official 2.1.323 submission hook runs before the queue item acquires its
// system-origin transcript row. Bind the whole queue body to the observed child
// completion, including the parts outside its answer, before allowing it through.
function agentNotice(body,launch,answerHash){
  const text=normalText(body);
  if(!text||!launch)return false;
  const note='A task-notification fires each time this agent stops with no live background children of its own. The user can send it another message and resume it, so the same task-id may notify more than once.';
  const prefix='<task-notification>\n<task-id>'+launch.id+'</task-id>\n<tool-use-id>'+launch.tool+'</tool-use-id>\n<status>completed</status>\n<summary>Agent "'+launch.description+'" finished</summary>\n<note>'+note+'</note>\n<result>';
  if(!text.startsWith(prefix))return false;
  const end=/<\/result>\n<usage><subagent_tokens>\d{1,12}<\/subagent_tokens><tool_uses>\d{1,12}<\/tool_uses><duration_ms>\d{1,15}<\/duration_ms><\/usage>\n<\/task-notification>$/.exec(text);
  if(!end||end.index<prefix.length)return false;
  return answerHash===undefined||hashPrompt(text.slice(prefix.length,end.index))===answerHash;
}

function nativeWakeRow(row,agents){
  if(row.origin?.kind!=='task-notification'||row.origin.producer!=='session-task'||
    typeof row.origin.runId!=='string'||!row.origin.runId||row.turnOrigin!=='task_notification'||
    row.promptSource!=='system'||!goodId(row.promptId)||row.message?.role!=='user')return false;
  const body=messageText(row.message);
  const id=body&&/^<task-notification>\n<task-id>([a-zA-Z0-9_-]{1,80})<\/task-id>\n/.exec(body)?.[1];
  return id&&agentNotice(body,agents.get(id))?id:null;
}

async function queuedClaudeWakeParent({transcript,sessionId,cwd,firstPromptId,firstHash,agent,body,answerHash,projectsRoot}){
  if(typeof transcript!=='string'||!goodId(sessionId)||!goodId(firstPromptId)||typeof cwd!=='string'||!path.isAbsolute(cwd))return false;
  try{
    const root=projectsRoot??path.join(os.homedir(),'.claude','projects');
    const text=await transcriptTail(transcript,root,sessionId);
    if(text===null)return false;
    const lines=text.split('\n');
    if(lines.length>MAX_TRANSCRIPT_LINES)return false;
    const calls=new Map(),agents=new Map();
    const queue=[];
    let nextQueued=0,tail=null,turn=null,released=false;
    for(const line of lines){
      if(!line.trim())continue;
      const row=JSON.parse(line);
      if(row.isSidechain===true)continue;
      if(tail&&row.type==='queue-operation'){
        if(row.sessionId!==sessionId)return false;
        if(row.operation==='enqueue')queue.push(normalText(row.content)===normalText(body));
        else if(row.operation==='dequeue' && nextQueued<queue.length){
          if(queue[nextQueued++])released=true;
        }else return false;
        continue;
      }
      if(!['user','assistant','attachment','system'].includes(row.type))continue;
      if(!tail){
        if(row.type!=='user'||row.promptId!==firstPromptId)continue;
        const first=messageText(row.message);
        if(row.message?.role!=='user'||row.origin?.kind!=='human'||row.promptSource!=='typed'||
          row.turnOrigin!=='human'||first===null||hashPrompt(first)!==firstHash)return false;
        turn=firstPromptId;
      }else{
        if(row.parentUuid!==tail)return false;
        if(row.type==='user' && !Array.isArray(row.message?.content)){
          if(!nativeWakeRow(row,agents))return false;
          if(messageText(row.message)===normalText(body))released=false;
          turn=row.promptId;
        }else if(row.type==='user'&&row.message.content.some(block=>block?.type!=='tool_result'))return false;
      }
      if(row.isSidechain!==false||row.sessionId!==sessionId||!samePath(row.cwd,cwd)||!goodId(row.uuid))return false;
      tail=row.uuid;trackBackgroundLaunch(row,turn,calls,agents);
    }
    const launch=agents.get(agent);
    return released&&agentNotice(body,launch,answerHash)?launch.parent:null;
  }catch{return false;}
}

function turnEvidence({sessionId,cwd,prompt,startedAt}){
  let tail=null,stage='waiting',summary=null;
  let turn=null,endAnswer=null;
  const calls=new Map(),agents=new Map(),reported=new Set();
  const expectedPrompt=normalText(prompt);
  function add(row){
    if(!row||typeof row!=='object')return false;
    if(row.isSidechain===true)return true;
    if(!['user','assistant','attachment','system'].includes(row.type))return true;
    const human=row.type==='user' && (row.origin?.kind==='human'||row.promptSource==='typed'||row.turnOrigin==='human');
    if(!tail){
      if(!human||row.sessionId!==sessionId||!samePath(row.cwd,cwd))return true;
      const at=Date.parse(row.timestamp);
      if(!Number.isFinite(at))return false;
      if(at<startedAt)return true;
      if(row.isSidechain!==false||!goodId(row.uuid)||row.origin?.kind!=='human'||row.promptSource!=='typed'||
        row.turnOrigin!=='human'||row.message?.role!=='user'||messageText(row.message)!==expectedPrompt)return false;
      tail=row.uuid;turn=row.promptId;stage='working';return true;
    }
    if(row.isSidechain!==false||row.sessionId!==sessionId||!samePath(row.cwd,cwd)||!goodId(row.uuid)||
      row.parentUuid!==tail||human)return false;
    tail=row.uuid;
    trackBackgroundLaunch(row,turn,calls,agents);
    if(row.type==='user'){
      // Tool results can occur between the job's typed request and its answer.
      // A second text prompt or an interruption belongs to a different input.
      const wake=nativeWakeRow(row,agents);
      if(wake){reported.add(agents.get(wake));turn=row.promptId;}
      else if(row.message?.role!=='user'||!Array.isArray(row.message.content)||!row.message.content.length||
        !row.message.content.every(block=>block?.type==='tool_result'))return false;
      stage='working';summary=null;
    }else if(row.type==='assistant'){
      if(row.message?.role!=='assistant')return false;
      endAnswer=row.message.stop_reason==='end_turn'?messageText(row.message,true):null;
      stage=endAnswer===null?'working':'answer';
      summary=null;
    }else if(row.type==='attachment'){
      if(/interrupt|cancel|abort|queued_command/i.test(row.attachment?.type||''))return false;
    }else if(row.subtype==='stop_hook_summary'){
      const clean=row.preventedContinuation===false&&Array.isArray(row.hookErrors)&&!row.hookErrors.length&&
        !row.stopReason&&Array.isArray(row.hookAdditionalContext)&&!row.hookAdditionalContext.length;
      stage=stage==='answer'&&clean?'summary':'working';summary=stage==='summary'?row.uuid:null;
    }else if(row.subtype==='turn_duration'){
      stage=stage==='summary'&&row.parentUuid===summary?'confirmed':'working';summary=null;
    }else{
      // A future lifecycle event cannot certify the preceding answer.
      return false;
    }
    return true;
  }
  return {add,confirms:answer=>stage==='confirmed'&&endAnswer===normalText(answer)&&
    Array.from(agents.values()).every(launch=>reported.has(launch))};
}

// Each read gives the main loop a turn. Bytes of an unfinished UTF-8 line stay
// together until the CLI writes its newline.
async function readChunks(handle,from,to,consume){
  if(from===to)return;
  const buffer=Buffer.allocUnsafe(Math.min(to-from,128*1024));
  while(from<to){
    const {bytesRead}=await handle.read(buffer,0,Math.min(to-from,buffer.length),from);
    if(!bytesRead)throw fail('SESSION');
    consume(buffer.subarray(0,bytesRead),from);
    from+=bytesRead;
  }
}

function transcriptCursor(start,spec){
  const evidence=turnEvidence(spec),digest=createHash('sha256');
  let skipFirst=start!==0,lineStart=start;
  let fragments=[];
  let valid=true,endsAtNewline=false,guard=null;
  function consume(bytes,position){
    digest.update(bytes);
    endsAtNewline=bytes.at(-1)===10;
    let offset=0;
    let lastMessage;
    while(offset<bytes.length){
      const end=bytes.indexOf(10,offset);
      if(end<0){
        if(!skipFirst)fragments.push(Buffer.from(bytes.subarray(offset)));
        break;
      }
      if(skipFirst)skipFirst=false;
      else{
        const part=bytes.subarray(offset,end);
        const line=fragments.length?Buffer.concat([...fragments,part]):part;
        fragments=[];
        const text=line.toString('utf8');
        if(text.trim()){
          try{
            const row=JSON.parse(text);
            if(row?.isSidechain!==true&&['user','assistant','system'].includes(row?.type))
              lastMessage=row.type==='system'&&row.subtype==='turn_duration'?null:{line,end};
            if(valid)valid=evidence.add(row);
          }catch{valid=false;}
        }
      }
      offset=end+1;
      lineStart=position+offset;
    }
    // This non-ending message invalidates every earlier ending. Its bytes
    // and those after it suffice to reject a poll that only appended progress.
    let guardFrom=0;
    if(lastMessage===null)guard=null;
    else if(lastMessage){
      const {line,end}=lastMessage;
      const guardLineStart=position+end-line.length;
      guard={start:Math.max(0,guardLineStart-1),digest:createHash('sha256')};
      if(guardLineStart>0)guard.digest.update('\n');
      guard.digest.update(line);
      guardFrom=end;
    }
    if(guard)guard.digest.update(bytes.subarray(guardFrom));
  }
  return {start,digest,consume,get guard(){return guard;},get completeLine(){return endsAtNewline;},
    keepsPartial:floor=>!fragments.length||floor===0||lineStart>floor,
    confirms:answer=>valid&&endsAtNewline&&evidence.confirms(answer)};
}

async function unchangedRange(handle,range,end){
  const actual=createHash('sha256');
  await readChunks(handle,range.start,end,bytes=>actual.update(bytes));
  return actual.digest('hex')===range.digest.copy().digest('hex');
}

// A cursor belongs to one running dispatch. Before certifying an appended
// ending, verify that earlier bytes still belong to the same evidence.
function createClaudeTurnVerifier(){
  let cursor=null;
  return async function verify(spec={}){
    const {transcript,sessionId,cwd,prompt,answer,startedAt,projectsRoot}=spec;
    if(typeof transcript!=='string'||!goodId(sessionId)||typeof cwd!=='string'||!path.isAbsolute(cwd)||
      typeof prompt!=='string'||!prompt||typeof answer!=='string'||!answer||!Number.isSafeInteger(startedAt)||startedAt<=0)return false;
    const root=projectsRoot===undefined?path.join(os.homedir(),'.claude','projects'):projectsRoot;
    if(typeof root!=='string')return false;
    try{
      const result=await withTranscript(transcript,root,sessionId,async(handle,stat)=>{
        const size=Number(stat.size),floor=Math.max(0,size-MAX_TRANSCRIPT_TAIL);
        const previous=cursor?.stat;
        const sameCandidate=cursor&&cursor.root===root&&cursor.transcript===transcript&&cursor.cwd===cwd&&
          cursor.sessionId===sessionId&&cursor.prompt===prompt&&cursor.startedAt===startedAt&&cursor.answer===answer;
        const sameFile=sameCandidate&&previous.dev===stat.dev&&previous.ino===stat.ino&&previous.birthtimeNs===stat.birthtimeNs;
        // Only a pending verdict is retained, and it belongs to this exact
        // candidate. A different Stop hook answer must get its own evidence.
        if(sameFile&&sameSnapshot(previous,stat)&&!spec.refreshProof)return false;
        const growth=sameFile?size-Number(previous.size):0;
        if(growth>0&&growth<MAX_TRANSCRIPT_TAIL&&size-cursor.start<=2*MAX_TRANSCRIPT_TAIL&&cursor.keepsPartial(floor)){
          await readChunks(handle,Number(previous.size),size,cursor.consume);
          cursor.stat=stat;
          if(!cursor.completeLine)return false;
          if(cursor.guard){
            if(cursor.guard.start>=floor&&await unchangedRange(handle,cursor.guard,size))return false;
          }else if(cursor.start===floor&&await unchangedRange(handle,cursor,size))return cursor.confirms(answer);
        }
        // Fresh candidate, rewrite, or moving tail: establish proof from the
        // current bytes before this call can confirm the answer.
        cursor=Object.assign(transcriptCursor(floor,spec),{root,transcript,cwd,sessionId,prompt,answer,startedAt,stat});
        await readChunks(handle,floor,size,cursor.consume);
        return cursor.confirms(answer);
      });
      // Successful proof ends this dispatch. A subsequent check must establish
      // its own evidence even on filesystems with coarser timestamp updates.
      if(result!==false)cursor=null;
      return result===true;
    }catch{cursor=null;return false;}
  };
}

function confirmClaudeTurn(spec){return createClaudeTurnVerifier()(spec);}

module.exports={runClaude,confirmClaudeTurn,createClaudeTurnVerifier,queuedClaudeWakeParent};
