'use strict';
// 솔리오 사업계획서 무료 심사의 회사 서버 길(workspace.synk.im /api/native/solio/bizplan-review). main만 부른다.
// - 고정 주소 하나에 POST한다. Authorization은 auth의 지금 access token이다. 쿠키를 보내지 않고(credentials omit), 이동을 따르지 않는다(redirect error).
// - 서버의 정해진 실패({error:{code,retryable}})를 이 앱의 code로 바꾼다. 토큰과 원본 오류는 돌려주지도 기록하지도 않는다.
// - 차례(turn)는 지시문과 답 꼴을 보내고 답 JSON을 받는다. 서버가 Structured outputs에 맞춰 뺀 제약(글 길이, 배열 개수)은 여기서 답에 다시 건다.
const REVIEW_URL='https://workspace.synk.im/api/native/solio/bizplan-review';
const MAX_BYTES=2*1024*1024,MAX_TOKEN=16384;
const fail=(code,extra={})=>Object.assign(new Error(code),{code,...extra});
// HTTP 상태와 서버 code → 앱 code. 표에 없는 조합은 잠시 쓸 수 없음(NETWORK)이다
const SERVER_ERRORS=new Map([
  ['401 AUTH_REQUIRED','LOGIN'],['403 CLIENT_FORBIDDEN','LOGIN'],['403 ACCOUNT_UNAVAILABLE','LOGIN'],
  ['403 FREE_USED_UP','FREE_USED_UP'],['413 PLAN_TOO_LONG','FREE_TOO_LONG'],['413 TURN_TOO_LONG','TURN_TOO_LONG'],['429 DAILY_LIMIT','DAILY_LIMIT'],
  ['409 TICKET_GONE','TICKET'],['409 TICKET_USED_UP','TICKET'],['502 PROVIDER','PROVIDER'],['502 PROVIDER_BUSY','PROVIDER'],
  ['503 NOT_CONFIGURED','NOT_CONFIGURED'],['429 RATE_LIMITED','NETWORK'],['503 TEMPORARY_UNAVAILABLE','NETWORK'],
]);
async function readLimited(response){
  const body=response&&response.body;
  if(!body)return typeof response?.text==='function'?String(await response.text()).slice(0,MAX_BYTES):'';
  const chunks=[];let size=0;
  for await(const chunk of body){const b=Buffer.from(chunk);size+=b.length;if(size>MAX_BYTES)throw fail('NETWORK');chunks.push(b);}
  return Buffer.concat(chunks).toString('utf8');
}
/* 서버가 뺀 제약을 답에 다시 건다: 글은 maxLength로 자르고 배열은 maxItems까지 둔다. 꼴에 없는 칸은 버린다. 숫자 범위는 본체의 확인(checkNotes 등)이 본다 */
function fit(value,schema){
  if(!schema||typeof schema!=='object')return value;
  if(schema.type==='string'){if(typeof value!=='string')return value;return Number.isInteger(schema.maxLength)?value.slice(0,schema.maxLength):value;}
  if(schema.type==='array'){if(!Array.isArray(value))return value;const list=Number.isInteger(schema.maxItems)?value.slice(0,schema.maxItems):value;return list.map(x=>fit(x,schema.items));}
  if(schema.type==='object'){
    if(!value||typeof value!=='object'||Array.isArray(value))return value;
    const props=schema.properties||{},out={};
    for(const k of Object.keys(value))if(Object.hasOwn(props,k))out[k]=fit(value[k],props[k]);
    return out;
  }
  return value;
}
function createBizplanServer({getAccessToken,fetcher,url=REVIEW_URL}={}){
  async function call(body,{signal=null,timeoutMs=20000}={}){
    if(typeof fetcher!=='function'||typeof getAccessToken!=='function')throw fail('NETWORK');
    let token;
    try{token=await getAccessToken();}catch{throw fail('LOGIN');}
    if(typeof token!=='string'||!token||token.length>MAX_TOKEN||/\s/.test(token))throw fail('LOGIN');
    if(signal?.aborted)throw fail('CANCELLED');
    const signals=[AbortSignal.timeout(timeoutMs)];if(signal)signals.push(signal);
    let response,text;
    try{
      response=await fetcher(url,{method:'POST',redirect:'error',credentials:'omit',signal:AbortSignal.any(signals),
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
      text=await readLimited(response);
    }catch(e){if(signal?.aborted)throw fail('CANCELLED');throw fail(e?.code==='NETWORK'?'NETWORK':'NETWORK');}
    let data=null;try{data=text?JSON.parse(text):null;}catch{data=null;}
    if(response.ok&&data&&data.version===1)return data;
    const code=data?.error&&typeof data.error.code==='string'?data.error.code:'';
    throw fail(SERVER_ERRORS.get(response.status+' '+code)||'NETWORK',{status:response.status});
  }
  const free=v=>v&&Number.isInteger(v.limit)&&Number.isInteger(v.used)&&Number.isInteger(v.left)?{limit:v.limit,used:v.used,left:v.left}:null;
  return {
    async status(){const d=await call({op:'status'});return {free:free(d.free),maxChars:Number.isInteger(d.maxChars)?d.maxChars:50000,ready:d.ready===true};},
    async start(chars,{signal}={}){const d=await call({op:'start',chars},{signal});if(typeof d.ticket!=='string')throw fail('NETWORK');return {ticket:d.ticket,free:free(d.free)};},
    async turn(ticket,prompt,schema,{signal,timeoutMs=280000,effort='low'}={}){
      const d=await call({op:'turn',ticket,prompt,schema,effort},{signal,timeoutMs});
      if(!d.value||typeof d.value!=='object')throw fail('PROVIDER');
      return {value:fit(d.value,schema),model:typeof d.model==='string'?d.model:''};
    },
    async finish(ticket,ok){const d=await call({op:'finish',ticket,ok:ok===true});return {counted:d.counted===true,free:free(d.free)};},
  };
}
module.exports={createBizplanServer,fit,REVIEW_URL,SERVER_ERRORS};
