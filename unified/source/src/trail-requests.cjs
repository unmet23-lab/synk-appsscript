'use strict';
// The Atlas record path for WORLD (the web client's `trail`, account-client.cjs). The page names an operation and sends plain
// values; the URL, method and credentials stay in main. The server checks the sharing revision and every event itself.
const TRAIL_OPERATIONS=Object.freeze(['trailGet','trailPost','trailClear','trailLastClear','trailLookback','trailFirstAnswers','trailResponses']);
// Clearing runs in one server transaction; the web client waits as long (world-account.mjs TRAIL_CLEAR_WAIT_MS).
const TRAIL_CLEAR_WAIT_MS=160000;
// The server refuses a body over 256KB with 413 and the device halves its batch, so this bound only keeps a runaway value out of main.
const MAX_BODY=1048576,MAX_EVENTS=256;
function invalid(){throw Object.assign(new Error('요청을 처리하지 못했어요. 다시 해 주세요.'),{code:'INVALID_REQUEST'});}
const integer=(value,min,max=Number.MAX_SAFE_INTEGER)=>{if(!Number.isSafeInteger(value)||value<min||value>max)invalid();return value;};
// No control character and no lone surrogate (encodeURIComponent throws on one).
const word=value=>{if(typeof value!=='string'||!value||value.length>200||/[\x00-\x1f\x7f]|\p{Cs}/u.test(value))invalid();return value;};
function keys(value,allowed){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!allowed.includes(key)))invalid();}
// since = { edition, seq, gen? } of the summary the device holds. Without it the server sends the whole summary.
function sinceOf(value){
  if(value===undefined||value===null)return null;
  keys(value,['edition','seq','gen']);
  return {edition:word(value.edition),seq:integer(value.seq,0),...(value.gen===undefined||value.gen===null?{}:{gen:word(value.gen)})};
}
function trailRequestSpec(operation,params={},product,clientKey){
  if(product!=='world'||clientKey!=='world')invalid();
  const path='synk-learning?view=',revision=()=>integer(params.revision,0);
  switch(operation){
    case 'trailGet':{
      keys(params,['revision','since']);const since=sinceOf(params.since);
      return {path:`${path}trail&revision=${revision()}`+(since?`&edition=${encodeURIComponent(since.edition)}&since=${since.seq}${since.gen?`&gen=${encodeURIComponent(since.gen)}`:''}`:'')};
    }
    case 'trailPost':{
      keys(params,['revision','events','since']);const since=sinceOf(params.since),at=revision();
      if(!Array.isArray(params.events)||params.events.length>MAX_EVENTS)invalid();
      let serialized;try{serialized=JSON.stringify({revision:at,events:params.events,...(since?{since}:{})});}catch{invalid();}
      if(Buffer.byteLength(serialized,'utf8')>MAX_BODY)invalid();
      return {path:`${path}trail`,body:JSON.parse(serialized)};
    }
    case 'trailClear':keys(params,['revision']);return {path:`${path}trail-clear`,body:{revision:revision()},timeoutMs:TRAIL_CLEAR_WAIT_MS};
    // The last clear is read without a revision: a device that does not know how its clear ended still holds the old one.
    case 'trailLastClear':keys(params,[]);return {path:`${path}trail-clear`};
    case 'trailLookback':keys(params,['revision','offset']);return {path:`${path}trail-lookback&revision=${revision()}&offset=${integer(params.offset,-720,840)}`};
    case 'trailFirstAnswers':keys(params,['revision','game','days']);return {path:`${path}trail-first-answers&revision=${revision()}&game=${encodeURIComponent(word(params.game))}&days=${integer(params.days,1,365)}`};
    case 'trailResponses':keys(params,['revision']);return {path:`${path}trail-responses&revision=${revision()}`};
    default:invalid();
  }
}
// What the WORLD page ends its sign-in for on this path (world-account.mjs trailAuthFailed): these codes, or any 401.
const SIGN_IN_LOST=Object.freeze(['AUTH_REQUIRED','AUTH_SESSION_MISSING','SESSION_REVOKED','UNAUTHORIZED']);
const trailSignInLost=error=>SIGN_IN_LOST.includes(error?.code)||error?.status===401;
// The event ids the server named in a 409 — the device drops only those.
const trailIds=value=>Array.isArray(value)?value.filter(id=>typeof id==='string'&&/^[A-Za-z0-9_.:-]{1,120}$/.test(id)).slice(0,MAX_EVENTS):[];
module.exports={TRAIL_OPERATIONS,TRAIL_CLEAR_WAIT_MS,SIGN_IN_LOST,trailRequestSpec,trailSignInLost,trailIds};
