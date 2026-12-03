'use strict';
const fs=require('node:fs'),path=require('node:path');
const spec=Object.freeze({label:'Claude',kind:'weekly',bin:'claude',home:'CLAUDE_CONFIG_DIR',folders:true});
const policy=Object.freeze({installer:"irm https://claude.ai/install.ps1 | iex",macInstaller:"curl -fsSL https://claude.ai/install.sh | bash",reachable:"https://api.anthropic.com/",login:{domains:["claude.com","claude.ai","anthropic.com"],args:email=>['auth','login',...(email?['--email',String(email)]:[])],acceptsEmail:true,needsCode:true,browserMessage:'브라우저에서 승인하면 대부분 바로 연결됩니다. 브라우저에 긴 코드가 보일 때만 아래 칸에 붙여 넣어 주세요.'},editable:['passCount','passUntil','apiCredit','apiCreditUntil'],preservePlan:(old,next)=>/^max$/i.test(next)&&/^max_\d{1,2}x$/i.test(String(old||''))});
// 로그인 기한(11-16): Claude Code 로그인은 정해진 기한(이 PC의 10계정에서 4주쯤)이 지나면 서버가 「Refresh token expired」로 끝내고,
// 토큰을 갱신해도 기한은 늘지 않는다(새로 로그인해야 새 기한을 받는다). 공식 `claude auth status --json`의 `loginExpiresAt`으로 기한을 읽고,
// 기한이 끝난 로그인은 `-p /usage`가 「this login reached its time limit」이라고 답한다(Claude Code 2.1.323 실측).
const LOGIN_TIME_LIMIT=/reached its time limit/i;
// 기한이 지난 로그인은 Claude Code 2.1.323이 오류 대신 「this sign-in may have ended between …」 경고만 앞에 붙이고 사용량 숫자를 비운다
// (12-02 이 PC unmet22, auth status는 loggedIn:true인데 loginExpiresAt이 지났다). 숫자가 없을 때 이 경고가 있으면 기한이 끝난 로그인으로 본다.
const LOGIN_MAY_HAVE_ENDED=/sign-in may have ended/i;
const LOGIN_ENDED_MESSAGE='Claude 로그인 기한이 끝났습니다. Claude는 한 번 로그인하면 4주쯤 쓸 수 있습니다. 다시 로그인해 주세요.';
const loginUntilOf=value=>{const t=typeof value==='string'?Date.parse(value):NaN;return Number.isFinite(t)&&t>0?t:null;};
// 공급자 명령·출력·로그인 방식은 이 어댑터가 함께 소유한다.
function create({runtime,accounts,system,now,helpers}){
 const {accountsDir,home,homeEnv,rows,claudeRunCwd}=accounts;

 const {runTool}=runtime;
 const {parseJson,claudeNeedsLogin,parseClaudeUsage,stripAnsi,cleanText}=helpers;
function claudeTier(folder){
    try{
      const account=JSON.parse(fs.readFileSync(folder?path.join(accountsDir,folder,'.claude.json'):path.join(home,'.claude.json'),'utf8'))?.oauthAccount||{};
      const match=/max_(\d{1,2})x\b/i.exec(String(account.userRateLimitTier||account.organizationRateLimitTier||''));
      return match?`${match[1]}x`:null;
    }catch{return null;}
  }

async function claudeAccount(folder){
    const r=await runTool(runtime.tools.claude.path,['auth','status','--json'],{extraEnv:homeEnv('claude',folder),timeout:30000});
    const data=parseJson(r.out);
    const plan=typeof data?.subscriptionType==='string'?data.subscriptionType:null,tier=plan&&/^max$/i.test(plan)?claudeTier(folder):null;
    // known: 공식 출력이 로그인 여부를 분명히 알려 줬는지. 못 읽었을 때를 「로그인 풀림」으로 착각하지 않게 나눈다.
    return data&&typeof data==='object'&&typeof data.loggedIn==='boolean'?{known:true,loggedIn:data.loggedIn,email:typeof data.email==='string'?data.email:null,plan:tier?`${plan}_${tier}`:plan,loginUntil:data.loggedIn?loginUntilOf(data.loginExpiresAt):null,
      subscriptionVerified:r.code===0&&require('../office-task-claude-hook.cjs').claudeSubscriber(data),
      processTag:require('../office-schema-turn.cjs').processAccountTag(data.email,data.orgName)}:{known:false,loggedIn:false};
  }

async function readClaude(row){
    const before=row.byokRead===true?await claudeAccount(row.folder):null;
    if(row.byokRead===true&&!before?.subscriptionVerified)return {state:before?.known&&!before.loggedIn?'needs-login':'error',message:'구독 로그인 여부를 확인하지 못했습니다.'};
    const flags=row.byokRead===true?['--safe-mode','--tools','','--setting-sources','project','--no-session-persistence']:[];
    const r=await runTool(runtime.tools.claude.path,[...flags,'-p','/usage'],{extraEnv:homeEnv('claude',row.folder),cwd:claudeRunCwd?.()});
    const text=r.out+'\n'+r.err;
    if(LOGIN_TIME_LIMIT.test(stripAnsi(text)))return {state:'needs-login',message:LOGIN_ENDED_MESSAGE};
    if(claudeNeedsLogin(text))return {state:'needs-login',message:'Claude 로그인이 풀렸습니다. 다시 연결해 주세요.'};
    const usage=parseClaudeUsage(r.out,new Date(now()));
    if(!usage.session&&!usage.weekly){
      if(LOGIN_MAY_HAVE_ENDED.test(stripAnsi(text)))return {state:'needs-login',message:LOGIN_ENDED_MESSAGE};
      // 파이프로 부르면 로그인이 없어도 「Not logged in」 대신 비용 요약(Total cost …)이 나온다(10-18 실측, Claude Code 2.1.302).
      // 그래서 로그인 여부는 auth status로 본다. 로그인돼 있는데 숫자가 없으면 구독 한도가 없는 로그인(API 키 등)이다.
      const account=r.code===-2?{known:false}:await claudeAccount(row.folder);
      if(account.known&&!account.loggedIn)return {state:'needs-login',message:'Claude 로그인이 풀렸습니다. 다시 연결해 주세요.'};
      const first=stripAnsi(text).split(/\r?\n/).map(l=>l.trim()).find(Boolean)||'';
      // 「구독 한도가 없어요」는 auth status가 요금제 없음이라고 할 때만 — 구독 계정의 사용량 첫 줄 「You are currently using your subscription …」의
      // 낱말에 걸려, 숫자만 못 읽은 구독 계정(연결이 잠깐 끊긴 때 등)을 구독이 없다고 잘못 말했다(10-29 이 PC의 Max 계정 셋). 첫 줄 낱말은 auth status를 못 읽었을 때만 본다.
      const noPlan=account.known?!account.plan:/subscription|plan/i.test(first)&&!/using your subscription/i.test(first);
      return {state:'error',message:r.code===-2?'Claude Code가 제때 답하지 않았습니다. 잠시 뒤 다시 확인해 주세요.':noPlan?'이 계정은 Claude Pro·Max 구독 한도가 없습니다.':'Claude Code의 사용량 화면을 읽지 못했습니다.',detail:cleanText(first,160)};
    }
    const account=await claudeAccount(row.folder);
    const email=account.loggedIn?account.email:null,lower=email?email.toLowerCase():null;
    // 바뀐 계정이 이미 다른 줄로 연결돼 있으면 같은 숫자를 두 줄에 세지 않고 알린다.
    if(lower&&String(row.email||'').toLowerCase()!==lower&&rows().some(other=>other!==row&&other.source==='auto'&&other.service==='claude'&&String(other.email||'').toLowerCase()===lower))
      return {state:'error',message:`이 줄의 로그인이 ${email} 계정으로 바뀌었는데, 그 계정은 이미 다른 줄에 있습니다. 이 줄을 지우거나 원래 계정으로 다시 연결해 주세요.`};
    // 로그인 기한은 auth status를 읽었을 때만 넣는다(못 읽었으면 알던 기한을 지운다고 단정하지 않는다). 읽었는데 비어 있으면 기한을 모르는 것이라 비운다.
    return {state:'ok',email,plan:account.loggedIn?account.plan:null,...(account.known?{loginUntil:account.loggedIn?account.loginUntil:null}:{}),
      byok:{transportOk:r.code===0&&account.subscriptionVerified===true&&before?.subscriptionVerified===true&&
        !!account.processTag&&before.processTag===account.processTag,processTag:account.processTag},
      live:{readAt:now(),session:usage.session,weekly:usage.weekly,models:usage.models}};
  }
 return {read:readClaude,verify:async folder=>{const a=await claudeAccount(folder);return a.loggedIn?{ok:true,email:a.email,plan:a.plan,loginUntil:a.loginUntil}:{ok:false};}};
}
module.exports={spec,policy,create};
