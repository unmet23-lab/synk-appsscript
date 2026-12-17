'use strict';
const fs=require('node:fs'),path=require('node:path');
// 파일 로그인 폴더의 규칙(로그인 파일 · 환경 · 기록 메일 · 옛 CLI)은 검수 도구와 함께 쓰는 한 장이다(Fable 설계 검토 12-01)
const fileLogin=require('../agy-file-login.cjs');
// profileHome: 계정 폴더가 있는 줄(12-01)만 그 폴더를 집으로 삼는다. 폴더가 없는 줄은 지금처럼 이 PC의 agy 로그인 하나를 같이 쓴다.
const spec=Object.freeze({label:'Gemini',kind:'weekly',bin:'agy',home:null,profileHome:true,folders:false,ownFolders:true,consoleLogin:true});
// 계정 폴더 Gemini 줄(2026-12-01 유호님 「구독관리 제미나이 화면에 unmet23 한도 남은게 체크가 안된다」): agy는 Windows 자격 증명에 로그인 하나만 둔다.
// 파일 로그인(AGY_CLI_FORCE_FILE_TOKEN_STORAGE)을 켜고 USERPROFILE·HOME을 계정 폴더로 바꾸면 agy는 그 폴더 안의 로그인만 본다(12-01 실측).
// 그 줄은 공유 로그인과 따로 읽는다. 로그인 파일이 없는 폴더는 agy를 띄우지 않는다 — 로그인되지 않은 agy를 print 모드로 띄우면 브라우저에 로그인 창이 열린다.
const FOLDER=fileLogin.FOLDER;
// 요금제 · 포함된 크레딧(11-02): agy는 Google AI 요금제 등급을 알려 주지 않아 회원이 고르고(planChoices — family는 가족 공유로 받는 계정, ultra는 등급을 모르는 옛 값),
// 요금제에 딸려 오는 Flow 크레딧 · Google Cloud(API) 크레딧의 남은 양은 읽는 공식 경로가 없어 회원이 넣는다(Claude · GPT의 API 크레딧과 같은 칸).
// Cloud 크레딧은 받은 달마다 12개월씩 차례로 사라져 한 날짜로 말할 수 없어 만료 날짜는 받지 않는다(apiCreditUntil 없음 — 설계 검토 P1-1).
// ownFolderReady: 앱 밖에서 만든 계정 폴더에 로그인 파일이 있는가(줄에 붙이기 전에 본다 — GPT GA7).
const ownFolderReady=dir=>fileLogin.signedIn(dir);
// ownFolderEmail: 그 폴더 이름표의 메일(공용 모듈이 다듬은 값 — 검수 도구와 같은 규칙, GPT agy-unmet23-e GA14). 없거나 깨졌으면 null
const ownFolderEmail=dir=>{const tag=fileLogin.readTag(dir);return tag.state==='ok'?tag.email:null;};
// sharedLoginReady: 이 PC에 agy 공유 로그인이 있는가. 폴더 줄만 있는 PC의 전체 확인이 로그인 없이 agy를 띄워 브라우저 로그인 창을 열지 않게 본다(GPT agy-unmet23-e GA7)
const sharedLoginReady=()=>fileLogin.defaultSignedIn();
const policy=Object.freeze({ownFolderReady,ownFolderEmail,sharedLoginReady,editable:['plan','apiCredit','flowCredit','flowCreditUntil'],planChoices:['plus','pro','ultra','ultra_5x','ultra_20x','family'],windowsDirectories:({env,home})=>{const local=env.LOCALAPPDATA||path.join(home,'AppData','Local');return [path.join(local,'agy','bin'),path.join(local,'Microsoft','WinGet','Links')];},installer:"irm https://antigravity.google/cli/install.ps1 | iex",macInstaller:"curl -fsSL https://antigravity.google/cli/install.sh | bash",reachable:"https://oauth2.googleapis.com/",login:{args:()=>[],trackPrevious:true,acceptAtTimeout:true,dataCwd:true,consoleMessage:'로그인 창이 열렸습니다. Enter로 「Google OAuth」를 고르고, 브라우저에서 계정을 고른 뒤 「로그인」을 눌러 주세요. 브라우저에 나온 코드를 「클립보드에 복사」해 그 창에 붙여 넣고 Enter를 누르면 됩니다. Windows의 검은 창에서는 오른쪽 클릭, Mac의 Terminal에서는 ⌘V가 붙여넣기입니다.'},sharedAccount:{hiddenKey:'geminiHidden',hiddenMax:20,awayMessage:'지금 이 PC의 Antigravity에는 다른 계정이 로그인되어 있습니다.',nobodyMessage:'지금 이 PC의 Antigravity에 로그인된 계정이 없습니다.',unknownMessage:'Antigravity CLI에 어느 계정이 로그인되어 있는지 확인하지 못해 이번 값은 넣지 않았습니다. 잠시 뒤 다시 확인해 주세요.'}});
// 공급자 명령·출력·로그인 방식은 이 어댑터가 함께 소유한다.
function create({runtime,accounts,system,now,helpers}){
 const {root,agyCwd,accountsDir,homeEnv}=accounts;
 const folderOf=row=>row&&typeof row.folder==='string'&&FOLDER.test(row.folder)?row.folder:null;
 const signedIn=folder=>ownFolderReady(path.join(accountsDir,folder));
 const folderEnv=folder=>fileLogin.fileEnv(path.join(accountsDir,folder));

 const {runTool}=runtime;
 const {AGY_LOG_LIMIT,AGY_AUTH,EMAIL,AGY_LOG,AGY_LOG_STALE,randomId,parseAgyUsage,agyNeedsLogin}=helpers;
function takeAgyAccount(file){
    let text='';
    try{if(fs.statSync(file).size<=AGY_LOG_LIMIT)text=fs.readFileSync(file,'utf8');}catch{}
    try{fs.unlinkSync(file);}catch{}
    const all=[...text.matchAll(AGY_AUTH)],value=all.length?all[all.length-1][1].replace(/[.,;:)\]}'"]+$/,''):'';
    return EMAIL.test(value)?value:null;
  }

function sweepAgyLogs(){
    try{for(const name of fs.readdirSync(root)){if(!AGY_LOG.test(name))continue;const file=path.join(root,name);try{if(Date.now()-fs.statSync(file).mtimeMs>AGY_LOG_STALE)fs.unlinkSync(file);}catch{}}}catch{}
  }

async function readGemini(row){
    const folder=folderOf(row);
    // 파일 로그인 폴더 줄의 로그인 문제는 「다시 로그인」(앱의 공유 로그인)으로 풀리지 않는다 — 공유 로그인만 바뀐다(Fable 2).
    // 그래서 그 줄은 「로그인 필요」가 아니라 그 폴더에 다시 로그인하라는 오류로 알린다.
    const relogFolder='이 계정은 이 PC의 파일 로그인 폴더로 읽습니다. SYNK 도구로 그 폴더에 다시 로그인해 주세요.';
    if(folder&&!signedIn(folder))return {state:'error',email:null,message:'이 Gemini 계정 폴더에 Antigravity 로그인이 없습니다. '+relogFolder};
    const extraEnv=folder?folderEnv(folder):{};
    const cwd=agyCwd(),log=cwd?path.join(cwd,`agy-${randomId()}.log`):null,args=['-p','/usage','--output-format','json'];
    sweepAgyLogs();
    let r=await runTool(runtime.tools.gemini.path,log?[...args,'--log-file',log]:args,{timeout:45000,cwd,extraEnv});
    let email=log?takeAgyAccount(log):null;
    // `--log-file`을 모르는 옛 판이면 공유 로그인만 그 인자 없이 한 번 더 읽는다(메일은 모른 채). 계정 폴더는 이 읽기의 로그인을
    // 가를 기록이 없어 읽지 않는다 — 폴더의 공용 기록은 다른 agy 프로세스의 것일 수 있다(GPT agy-unmet23-f GA7).
    if(log&&fileLogin.oldCli(r.err+'\n'+r.out)){
      if(folder)return {state:'error',email:null,message:'이 PC의 Antigravity CLI가 옛 판이라 계정 폴더의 로그인을 확인하지 못했습니다. Antigravity CLI를 업데이트한 뒤 다시 확인해 주세요.'};
      r=await runTool(runtime.tools.gemini.path,args,{timeout:45000,cwd,extraEnv});
      email=null;
    }
    // 다른 계정이 그 폴더에 로그인돼 있으면 읽기 결과(시간 초과 포함)보다 먼저 그렇게 알린다(GPT 다시 GA3)
    const otherMail=folder&&email&&row.email&&String(row.email).toLowerCase()!==email.toLowerCase();
    if(otherMail)return {state:'error',email:null,message:'이 계정 폴더에 다른 Google 계정이 로그인되어 있습니다. '+relogFolder};
    const usage=parseAgyUsage(r.out);
    if(!usage||!usage.weekly&&!usage.session){
      if(agyNeedsLogin(r.out+'\n'+r.err))return folder?{state:'error',email,message:'이 계정 폴더의 Antigravity 로그인이 풀렸습니다. '+relogFolder}:{state:'needs-login',email,message:'Gemini(Antigravity) 로그인이 필요합니다. 다시 연결해 주세요.'};
      return {state:'error',email,message:r.code===-2?'Antigravity CLI가 제때 답하지 않았습니다. 잠시 뒤 다시 확인해 주세요.':'Antigravity CLI의 사용량을 읽지 못했습니다.'};
    }
    // 계정 폴더 줄은 그 폴더에 로그인한 계정이 그 줄의 메일일 때만 값을 넣는다. 메일을 못 읽었으면(옛 CLI 등) 넣지 않는다(GPT GA4).
    if(folder&&!email)return {state:'error',email:null,message:'이 계정 폴더에 어느 Google 계정이 로그인되어 있는지 확인하지 못해 이번 값은 넣지 않았습니다.'};
    const raw=helpers.parseJson(r.out),groups=raw?.command?.data?.groups;
    const geminiGroups=Array.isArray(groups)?groups.filter(g=>typeof g?.name==='string'&&/^gemini(?: models?)?$/i.test(g.name))
      .map(g=>({name:g.name,buckets:Array.isArray(g.buckets)?g.buckets.map(b=>({window:b?.window,remaining_fraction:b?.remaining_fraction,reset_time:b?.reset_time})):null})):null;
    return {state:'ok',email,byok:{transportOk:r.code===0&&!!email,geminiGroups},
      live:{readAt:now(),session:usage.session,weekly:usage.weekly,models:usage.models}};
  }
 return {read:readGemini,verify:async()=>{const g=await readGemini(null);return g.state==='ok'?{ok:true,email:g.email||null,plan:null}:{ok:false,state:g.state};}};
}
module.exports={spec,policy,create};
