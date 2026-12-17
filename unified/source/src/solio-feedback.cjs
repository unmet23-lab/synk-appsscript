'use strict';
// 솔리오 「피드백 · 문의」의 회사 서버 길(workspace.synk.im /api/native/solio/feedback). main만 부른다.
// - 고정 주소 하나에 POST한다. Authorization은 auth의 지금 access token이다. 쿠키를 보내지 않고(credentials omit), 이동을 따르지 않는다(redirect error).
// - 나가는 것은 손님이 적은 글 · 종류 · 앱 판 번호 · 보낼 때 만든 번호뿐이다. 계정은 서버가 토큰에서 읽는다. 화면 사진 · 로그 · 파일 · 이 PC의 값은 붙이지 않는다.
// - 화면이 보여 준 계정 번호가 지금 로그인과 다르면 보내지 않는다(토큰을 받는 앞뒤로 같은 로그인인지 본다).
// - 실패해도 같은 번호로 다시 보내면 서버가 한 번만 저장한다. 토큰과 원본 오류는 돌려주지도 기록하지도 않는다.
const FEEDBACK_URL='https://workspace.synk.im/api/native/solio/feedback';
const KINDS=Object.freeze(['idea','bug','question']);
const MAX_TEXT=2000,MAX_BYTES=65536,MAX_TOKEN=16384,TIMEOUT_MS=20000;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
// HTTP 상태와 서버 code → 앱 code. 표에 없는 조합은 잠시 보낼 수 없음(NETWORK)이다
const SERVER_ERRORS=new Map([
  ['401 AUTH_REQUIRED','LOGIN'],['403 CLIENT_FORBIDDEN','LOGIN'],['403 ACCOUNT_UNAVAILABLE','LOGIN'],
  ['429 DAILY_LIMIT','DAILY_LIMIT'],['413 TEXT_TOO_LONG','TOO_LONG'],['409 CONFLICT','CONFLICT'],['503 FULL','FULL'],['400 INVALID_INPUT','VALUE'],
  ['429 RATE_LIMITED','NETWORK'],['503 TEMPORARY_UNAVAILABLE','NETWORK'],
]);
/* 화면이 건넨 값을 정해진 꼴로 다시 만든다. 다른 칸은 버린다. 서버가 받지 않는 제어 문자는 여기서 뺀다 */
function feedbackInput(input){
  if(!input||typeof input!=='object')return null;
  const {requestId,kind,text,account}=input;
  if(typeof requestId!=='string'||!UUID.test(requestId)||!KINDS.includes(kind)||typeof account!=='string'||!UUID.test(account)||typeof text!=='string'||text.length>MAX_TEXT)return null;
  const clean=text.replace(/\r\n?/g,'\n').replace(CONTROL,'').trim();
  return clean?{requestId:requestId.toLowerCase(),kind,text:clean,account:account.toLowerCase()}:null;
}
async function readLimited(response){
  const body=response&&response.body;
  if(!body)return typeof response?.text==='function'?String(await response.text()).slice(0,MAX_BYTES):'';
  const chunks=[];let size=0;
  for await(const chunk of body){const b=Buffer.from(chunk);size+=b.length;if(size>MAX_BYTES)throw new Error('SIZE');chunks.push(b);}
  return Buffer.concat(chunks).toString('utf8');
}
/* current(): 지금 로그인 {id, generation} 또는 null */
function createSolioFeedback({current,getAccessToken,fetcher,version,url=FEEDBACK_URL,timeoutMs=TIMEOUT_MS}={}){
  let sending=false;
  // 인터넷이 끊겨 로그인 확인이 잠깐 멈춘 때(retryable)는 다시 로그인하라고 하지 않는다
  const failed=(error,code)=>({ok:false,code:error?.retryable===true?'NETWORK':code});
  // 멈춘 로그인은 창을 열 때도, 보낼 때도 한 번 다시 받아 본다
  async function snapshot(){
    if(!current()&&typeof getAccessToken==='function'){try{await getAccessToken();}catch(error){return failed(error,'SIGN_IN_REQUIRED');}}
    const now=current();
    return now?{ok:true,account:now.id,version}:{ok:false,code:'SIGN_IN_REQUIRED'};
  }
  async function post(value){
    if(typeof fetcher!=='function'||typeof getAccessToken!=='function')return {ok:false,code:'NETWORK'};
    // 되찾기는 멈춘 로그인을 푸는 데만 쓴다. 보낼 토큰은 계정을 확인한 뒤에 받고 받은 뒤 다시 확인한다. 되찾는 사이 계정이 바뀌면 남의 토큰이 실릴 수 있어서다(GPT GA1)
    if(!current()){try{await getAccessToken();}catch(error){return failed(error,'LOGIN');}}
    const before=current();
    if(!before)return {ok:false,code:'LOGIN'};
    if(before.id.toLowerCase()!==value.account)return {ok:false,code:'ACCOUNT_CHANGED'};
    let token;
    try{token=await getAccessToken();}catch(error){return failed(error,'LOGIN');}
    if(typeof token!=='string'||!token||token.length>MAX_TOKEN||/\s/.test(token))return {ok:false,code:'LOGIN'};
    const after=current();
    if(!after||after.id!==before.id||after.generation!==before.generation)return {ok:false,code:'ACCOUNT_CHANGED'};
    let response,text;
    try{
      response=await fetcher(url,{method:'POST',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(timeoutMs),
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
        body:JSON.stringify({requestId:value.requestId,kind:value.kind,text:value.text,appVersion:version})});
      text=await readLimited(response);
    }catch{return {ok:false,code:'NETWORK'};}
    let data=null;try{data=text?JSON.parse(text):null;}catch{data=null;}
    const no=data?.receipt?.no,at=data?.receipt?.at;
    if(response.ok&&data?.version===1&&typeof no==='string'&&/^[0-9A-F]{8}$/.test(no))
      return {ok:true,no,at:typeof at==='string'&&Number.isFinite(Date.parse(at))?at:null};
    const code=data?.error&&typeof data.error.code==='string'?data.error.code:'';
    return {ok:false,code:SERVER_ERRORS.get(response.status+' '+code)||'NETWORK'};
  }
  async function send(input){
    const value=feedbackInput(input);
    if(!value)return {ok:false,code:'VALUE'};
    if(sending)return {ok:false,code:'BUSY'};
    sending=true;
    try{return await post(value);}finally{sending=false;}
  }
  return {snapshot,send};
}
module.exports={createSolioFeedback,feedbackInput,FEEDBACK_URL,SERVER_ERRORS,MAX_TEXT,KINDS};
