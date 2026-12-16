'use strict';
// Antigravity CLI(agy) 파일 로그인 폴더의 공용 규칙(2026-12-01). 솔리오 구독 방(subscription-adapters/gemini.cjs)과
// 저장소 검수 도구(tools/lib/agy계정.js)가 같은 계약을 따로 짜서 어긋났다(Fable 설계 검토 agy-unmet23-설계검토-20261201).
// 여기 한 곳에만 둔다. 부수 효과는 이름표 한 번 쓰기(writeTagOnce)뿐이다.
//
// agy는 Windows 자격 증명에 로그인 하나만 둔다. AGY_CLI_FORCE_FILE_TOKEN_STORAGE=1과 USERPROFILE · HOME을 계정 폴더로 주면
// 그 폴더의 .gemini/antigravity-cli/antigravity-oauth-token만 보고, 기록은 같은 곳의 log/cli-*.log에 남긴다(12-01 실측).
// 로그인되지 않은 폴더로 print 모드를 띄우면 브라우저 로그인 창이 열리고 60초를 기다린다 — 로그인 파일이 없는 폴더로는 띄우지 않는다.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');

const FOLDER=/^gemini-[a-z0-9]{8}$/;
const CREDENTIAL_FILES=Object.freeze(['antigravity-oauth-token']);
const TAG_FILE='synk-account.json';
const MAIL=/^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const cliDir=dir=>path.join(dir,'.gemini','antigravity-cli');

// 그 폴더에 로그인 파일이 있는가(내용은 읽지 않는다)
function signedIn(dir){
  return CREDENTIAL_FILES.some(name=>{try{return fs.statSync(path.join(cliDir(dir),name)).isFile();}catch{return false;}});
}
// 로그인 파일의 지금 모습(바뀐 때 · 크기). 확인한 뒤 부르기 직전에 견줘 그 사이 다시 로그인했는지 본다(GPT agy-unmet23-e GA3). 없으면 null
function tokenStamp(dir){
  for(const name of CREDENTIAL_FILES){try{const s=fs.statSync(path.join(cliDir(dir),name));if(s.isFile())return `${name}:${s.mtimeMs}:${s.size}`;}catch{}}
  return null;
}
// 기본 로그인을 두는 키링 항목(서비스 gemini · 계정 이름). Windows 자격 증명의 대상 이름은 「서비스:계정」 꼴이다.
// agy 1.5.30(12-16 실측)은 「gemini:antigravity-unified」(사용자 antigravity-unified)에 두고 기록에 「keyringAuth: loaded unified token」을 남긴다.
// 12-01 실측 판은 「gemini:antigravity」였다. 이 PC에는 새 이름만 남아 옛 이름만 찾던 판정이 살아 있는 로그인을 「없다」로 읽었다(현장 노트 AI_CLI 12-16).
// agy가 이름을 또 바꾸면 이 목록만 고친다. 앞의 것부터 찾는다.
const KEYRING_SERVICE='gemini';
const KEYRING_ACCOUNTS=Object.freeze(['antigravity-unified','antigravity']);
const KEYRING_TARGETS=Object.freeze(KEYRING_ACCOUNTS.map(account=>`${KEYRING_SERVICE}:${account}`));
const escapeRe=text=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
// cmdkey 출력에 그 대상 이름의 항목 줄(「대상: …」 · 「Target: LegacyGeneric:target=…」, 언어마다 앞 낱말만 다르다)이 있는가.
// 머리줄에도 이름이 나오지만 뒤에 글이 붙어 걸리지 않고, 옛 이름은 새 이름 줄(「…-unified」)에 걸리지 않는다. 없으면 「* NONE *」뿐이다.
const hasTargetLine=(text,target)=>new RegExp(`:\\s+(?:LegacyGeneric:target=)?${escapeRe(target)}\\s*$`,'im').test(String(text||''));
// 이 PC의 agy 기본 로그인(폴더가 아닌 공유 로그인)이 있는가. 값은 읽지 않고 항목만 본다.
// Windows는 자격 증명 항목(대상 이름마다 정확히 찾는다 — cmdkey의 와일드카드 목록은 문서에 없는 동작이다), Linux는 홈의 파일 로그인,
// macOS는 키체인 항목(서비스 gemini · 계정 위 목록)이다. 그 밖은 없다고 본다.
// 묻는 명령이 시간 초과나 실행 실패(r.error)로 끝나면 다음 이름도 같은 까닭으로 멈추니 더 묻지 않는다. PC 앱은 그동안 창이 멈춰서,
// 이름이 늘어도 기다림은 한 번(10초)에서 끝나야 한다(0.6.2 검수 pc062-로그인확인-1216b).
function defaultSignedIn({run=spawnSync,platform=process.platform,home=os.homedir()}={}){
  if(platform==='win32'){
    for(const target of KEYRING_TARGETS){
      const r=run('cmdkey',[`/list:${target}`],{encoding:'latin1',timeout:10000,windowsHide:true,stdio:['ignore','pipe','pipe']});
      if(r.error)return false;
      if(r.status===0&&hasTargetLine(r.stdout,target))return true;
    }
    return false;
  }
  if(platform==='linux')return signedIn(home);
  if(platform==='darwin'){
    for(const account of KEYRING_ACCOUNTS){
      const r=run('security',['find-generic-password','-s',KEYRING_SERVICE,'-a',account],{encoding:'utf8',timeout:10000,stdio:['ignore','ignore','ignore']});
      if(r.error)return false;
      if(r.status===0)return true;
    }
    return false;
  }
  return false;
}
// 그 폴더로 agy를 띄울 때 더할 환경
function fileEnv(dir){return {AGY_CLI_FORCE_FILE_TOKEN_STORAGE:'1',USERPROFILE:dir,HOME:dir};}
// agy 기록 글에서 마지막 로그인 메일(소문자). 없으면 null
function mailFromLog(text){
  const all=[...String(text||'').matchAll(/authenticated successfully as\s+(\S+@\S+)/g)];
  if(!all.length)return null;
  const value=all[all.length-1][1].replace(/[.,;:)\]}'"]+$/,'').toLowerCase();
  return MAIL.test(value)?value:null;
}
function mailFromFile(file,limit=4*1024*1024){
  try{if(fs.statSync(file).size>limit)return null;return mailFromLog(fs.readFileSync(file,'utf8'));}catch{return null;}
}
// 이름표: {state:'none'}(파일 없음) · {state:'ok',email} · {state:'broken'}(파일은 있는데 못 읽거나 메일 꼴이 아님)
function readTag(dir){
  let text;
  try{text=fs.readFileSync(path.join(dir,TAG_FILE),'utf8');}catch(e){return e&&e.code==='ENOENT'?{state:'none'}:{state:'broken'};}
  try{const email=String(JSON.parse(text)?.email||'').trim().toLowerCase();return MAIL.test(email)?{state:'ok',email}:{state:'broken'};}
  catch{return {state:'broken'};}
}
// 이름표가 없을 때만 처음 읽힌 로그인 메일을 적는다. 이미 있으면 덮지 않는다. 적었으면 true
function writeTagOnce(dir,email){
  if(!MAIL.test(String(email||'')))return false;
  try{fs.writeFileSync(path.join(dir,TAG_FILE),`${JSON.stringify({email:String(email).toLowerCase()})}\n`,{flag:'wx'});return true;}catch{return false;}
}
// 폴더 로그인의 실제 메일이 이름표 메일과 같은가. 둘 다 있어야 같다고 본다
function sameMail(tagMail,actual){return Boolean(tagMail&&actual&&String(tagMail).toLowerCase()===String(actual).toLowerCase());}
// agy가 --log-file을 모르는 옛 판이라 거절했나
function oldCli(text){const t=String(text||'');return /log-file/i.test(t)&&/unknown (flag|option|argument)|flag provided but not defined/i.test(t);}

module.exports={FOLDER,CREDENTIAL_FILES,TAG_FILE,KEYRING_SERVICE,KEYRING_ACCOUNTS,KEYRING_TARGETS,signedIn,tokenStamp,defaultSignedIn,fileEnv,mailFromLog,mailFromFile,readTag,writeTagOnce,sameMail,oldCli};
