'use strict';
// 솔리오 「피드백 · 문의」의 회사 서버 길(workspace.synk.im /api/native/solio/feedback). main만 부른다.
// - 고정 주소 하나에 POST한다. Authorization은 auth의 지금 access token이다. 쿠키를 보내지 않고(credentials omit), 이동을 따르지 않는다(redirect error).
// - 나가는 것은 손님이 적은 글 · 종류 · 앱 판 번호 · 보낼 때 만든 번호, 그리고 손님이 고른 화면 사진(세 장까지)뿐이다. 계정은 서버가 토큰에서 읽는다.
//   로그 · 다른 파일 · 이 PC의 값은 붙이지 않는다.
// - 화면 사진(12-18 유호님 「피드백창에 사진 (스크린샷) 첨부할수있으면 … 특히 기능적인문제는 더 좋을것같아」): 창을 열 때 본체가 이 앱 화면을 한 장 찍고(capture),
//   손님이 붙인 사진은 본체가 다시 그려(shot) 긴 변 1,600px JPG로 만든다. 다시 그리므로 사진 안의 촬영 정보(위치, 기기)는 남지 않는다.
//   보낼 때는 그렇게 만든 JPG만 받는다(꼴 · 크기 · 장수를 여기서 다시 본다).
// - 화면이 보여 준 계정 번호가 지금 로그인과 다르면 보내지 않는다(토큰을 받는 앞뒤로 같은 로그인인지 본다).
// - 실패해도 같은 번호로 다시 보내면 서버가 한 번만 저장한다. 토큰과 원본 오류는 돌려주지도 기록하지도 않는다.
const FEEDBACK_URL='https://workspace.synk.im/api/native/solio/feedback';
const KINDS=Object.freeze(['idea','bug','question']);
const MAX_TEXT=2000,MAX_BYTES=65536,MAX_TOKEN=16384,TIMEOUT_MS=20000,SHOT_TIMEOUT_MS=40000;
// 사진: 장수, 긴 변, 한 장의 바이트(서버는 900,000까지 받는다), 손님이 붙인 원본의 바이트
// 긴 변 1,920px는 업무 화면의 작은 한글과 오류 문구가 읽히는 크기다(오리진 태스크 8b074c01 사례 비교). 크면 1,600px, 1,280px로 줄인다
const SHOT_MAX=3,SHOT_SIDES=Object.freeze([[1920,82],[1600,78],[1280,72]]),SHOT_BYTES=900000,SHOT_RAW_BYTES=25*1024*1024;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const BASE64=/^[A-Za-z0-9+/]+={0,2}$/;
// HTTP 상태와 서버 code → 앱 code. 표에 없는 조합은 잠시 보낼 수 없음(NETWORK)이다
const SERVER_ERRORS=new Map([
  ['401 AUTH_REQUIRED','LOGIN'],['403 CLIENT_FORBIDDEN','LOGIN'],['403 ACCOUNT_UNAVAILABLE','LOGIN'],
  ['429 DAILY_LIMIT','DAILY_LIMIT'],['413 TEXT_TOO_LONG','TOO_LONG'],['409 CONFLICT','CONFLICT'],['503 FULL','FULL'],['400 INVALID_INPUT','VALUE'],
  ['400 INVALID_SHOT','SHOT'],['507 SHOT_FULL','SHOT'],['429 RATE_LIMITED','NETWORK'],['503 TEMPORARY_UNAVAILABLE','NETWORK'],
]);
/* 보낼 사진 한 장(본체가 만든 JPG의 base64)을 검사한다. 맞으면 그 글 그대로, 아니면 null */
function shotData(value){
  if(typeof value!=='string'||!value||value.length>Math.ceil(SHOT_BYTES/3)*4||value.length%4!==0||!BASE64.test(value))return null;
  const bytes=Buffer.from(value,'base64');
  if(bytes.length<4||bytes.length>SHOT_BYTES||bytes[0]!==0xff||bytes[1]!==0xd8||bytes[2]!==0xff||bytes[bytes.length-2]!==0xff||bytes[bytes.length-1]!==0xd9)return null;
  return value;
}
/* 화면이 건넨 값을 정해진 꼴로 다시 만든다. 다른 칸은 버린다. 서버가 받지 않는 제어 문자는 여기서 뺀다 */
function feedbackInput(input){
  if(!input||typeof input!=='object')return null;
  const {requestId,kind,text,account,shots=[]}=input;
  if(typeof requestId!=='string'||!UUID.test(requestId)||!KINDS.includes(kind)||typeof account!=='string'||!UUID.test(account)||typeof text!=='string'||text.length>MAX_TEXT)return null;
  if(!Array.isArray(shots)||shots.length>SHOT_MAX)return null;
  const pics=shots.map(shotData);
  if(pics.some(p=>p===null))return null;
  const clean=text.replace(/\r\n?/g,'\n').replace(CONTROL,'').trim();
  return clean?{requestId:requestId.toLowerCase(),kind,text:clean,account:account.toLowerCase(),shots:pics}:null;
}
/* 그림 하나를 보낼 꼴로 다시 그린다: 긴 변 1,920px, JPG. 크면 1,600px, 1,280px로 줄인다.
   image는 Electron nativeImage와 같은 꼴(isEmpty · getSize · resize · toJPEG)이고 배율이 1인 그림이다. 못 만들면 code를 돌려준다 */
function drawShot(image){
  if(!image||typeof image.isEmpty!=='function'||image.isEmpty())return {ok:false,code:'SHOT_TYPE'};
  const size=image.getSize(),w=Math.round(Number(size?.width)),h=Math.round(Number(size?.height));
  if(!(w>0&&h>0))return {ok:false,code:'SHOT_TYPE'};
  const fit=side=>{const k=Math.min(1,side/Math.max(w,h));return k<1?image.resize({width:Math.max(1,Math.round(w*k)),height:Math.max(1,Math.round(h*k)),quality:'best'}):image;};
  for(const [side,quality] of SHOT_SIDES){
    const pic=fit(side),jpeg=pic.toJPEG(quality);
    if(!Buffer.isBuffer(jpeg)||!jpeg.length)return {ok:false,code:'SHOT_FAIL'};
    if(jpeg.length<=SHOT_BYTES){const s=pic.getSize();return {ok:true,shot:{data:jpeg.toString('base64'),width:Math.round(s.width),height:Math.round(s.height),bytes:jpeg.length}};}
  }
  return {ok:false,code:'SHOT_BIG'};
}
/* 손님이 붙인 원본(Uint8Array · ArrayBuffer)을 Buffer로. 꼴이 아니거나 너무 크면 null */
function rawBytes(value){
  const bytes=value instanceof ArrayBuffer?Buffer.from(value):ArrayBuffer.isView(value)?Buffer.from(value.buffer,value.byteOffset,value.byteLength):null;
  return bytes&&bytes.length>0&&bytes.length<=SHOT_RAW_BYTES?bytes:null;
}
async function readLimited(response){
  const body=response&&response.body;
  if(!body)return typeof response?.text==='function'?String(await response.text()).slice(0,MAX_BYTES):'';
  const chunks=[];let size=0;
  for await(const chunk of body){const b=Buffer.from(chunk);size+=b.length;if(size>MAX_BYTES)throw new Error('SIZE');chunks.push(b);}
  return Buffer.concat(chunks).toString('utf8');
}
/* current(): 지금 로그인 {id, generation} 또는 null. images: { fromBuffer(buffer) → nativeImage }(main이 Electron nativeImage로 건넨다) */
function createSolioFeedback({current,getAccessToken,fetcher,version,images=null,url=FEEDBACK_URL,timeoutMs=TIMEOUT_MS,shotTimeoutMs=SHOT_TIMEOUT_MS,captureTimeoutMs=5000}={}){
  let sending=false;
  const decode=bytes=>{try{return typeof images?.fromBuffer==='function'?images.fromBuffer(bytes):null;}catch{return null;}};
  /* 창을 열 때 이 앱 화면 한 장. take()는 main이 건네는 그 창의 capturePage다. 배율을 1로 맞추려고 JPG로 한 번 옮긴 뒤 다시 그린다 */
  async function capture(take){
    if(typeof take!=='function'||typeof images?.fromBuffer!=='function')return {ok:false,code:'CAPTURE'};
    let timer;
    try{
      const raw=await Promise.race([Promise.resolve().then(take),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),captureTimeoutMs);})]);
      if(!raw||typeof raw.isEmpty!=='function'||raw.isEmpty())return {ok:false,code:'CAPTURE'};
      const out=drawShot(decode(raw.toJPEG(92)));
      return out.ok?out:{ok:false,code:'CAPTURE'};
    }catch{return {ok:false,code:'CAPTURE'};}
    finally{clearTimeout(timer);}
  }
  /* 손님이 붙여 넣거나 끌어다 놓거나 고른 그림 한 장({bytes}). PNG · JPG만 읽는다 */
  async function shot(input){
    const value=input&&typeof input==='object'?input.bytes:null;
    if(!(value instanceof ArrayBuffer||ArrayBuffer.isView(value)))return {ok:false,code:'SHOT_TYPE'};
    const bytes=rawBytes(value);
    if(!bytes)return {ok:false,code:value.byteLength>SHOT_RAW_BYTES?'SHOT_BIG':'SHOT_TYPE'};
    try{return drawShot(decode(bytes));}catch{return {ok:false,code:'SHOT_FAIL'};}
  }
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
    // 사진이 없으면 예전과 같은 네 칸만 보낸다. 사진이 있으면 올리는 데 걸리는 시간을 더 준다
    const shots=value.shots.length?{shots:value.shots}:{};
    try{
      response=await fetcher(url,{method:'POST',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(value.shots.length?shotTimeoutMs:timeoutMs),
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
        body:JSON.stringify({requestId:value.requestId,kind:value.kind,text:value.text,appVersion:version,...shots})});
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
  return {snapshot,send,capture,shot};
}
module.exports={createSolioFeedback,feedbackInput,drawShot,FEEDBACK_URL,SERVER_ERRORS,MAX_TEXT,KINDS,SHOT_MAX,SHOT_BYTES,SHOT_RAW_BYTES};
