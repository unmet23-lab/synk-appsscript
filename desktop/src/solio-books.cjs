'use strict';
// 솔리오 「SYNK 서재」의 회사 서버 길(workspace.synk.im). main만 부른다. 서버 쪽 계약은 회사 서버 book-store.mjs · book-store-routes.mjs다.
// - 서재 읽기 GET /api/native/solio/library, 주문 만들기 POST /api/store/orders, 홈페이지 주문 연결 POST /api/native/solio/library/claim.
// - Authorization은 auth의 지금 access token이다. 쿠키를 보내지 않고(credentials omit), 이동을 따르지 않는다(redirect error). 20초면 그만둔다.
// - 화면이 보여 준 계정 번호가 지금 로그인과 다르면 보내지 않는다(토큰을 받는 앞뒤로 같은 로그인인지 본다, solio-feedback.cjs와 같다).
// - 서버 답은 정해진 칸만 다시 만들어 화면에 건넨다. 주소는 synk.im · workspace.synk.im의 https만 연다. 토큰과 원본 오류는 돌려주지도 기록하지도 않는다.
const BASE_URL='https://workspace.synk.im';
const BOOK_ID='ai-manual-v1';
const PRODUCTS=Object.freeze(['ai-manual-12w','ai-manual-24w']);
const PAYMENT_METHODS=Object.freeze(['card','tosspay','kakaopay','naverpay','transfer']);
const RECEIPT_TYPES=Object.freeze(['cash','biz','none']);
const LINK_KINDS=Object.freeze(['webbook','pdf','kit','checkout','book']);
const LINK_HOSTS=Object.freeze(['synk.im','workspace.synk.im']);
const WEBBOOK_URL='https://synk.im/ai/manual/';
const CHECKOUT_URL='https://synk.im/ai/book/';
const MAX_BYTES=262144,MAX_TOKEN=16384,TIMEOUT_MS=20000;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL=/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const ORDER_ID=/^SYNK-\d{6}-[A-Z0-9]{6}$/;
const RECEIPT_TOKEN=/^[A-Za-z0-9._~-]{8,512}$/;
const DOWNLOAD_TOKEN=/^[A-Za-z0-9_-]{8,400}\.[0-9a-f]{32,128}$/;
const ISO=v=>typeof v==='string'&&v.length<=40&&Number.isFinite(Date.parse(v))?v:null;
const int=v=>Number.isSafeInteger(v)&&v>=0&&v<=10000000?v:null;
const str=(v,max)=>typeof v==='string'&&v.length<=max?v:null;
/* 서버가 닿지 않을 때도 보이는 정가표(회사 서버 BOOK_CATALOG와 같은 값) */
const DEFAULT_CATALOG=Object.freeze([Object.freeze({bookId:BOOK_ID,title:'실전 AI & 바이브 코딩 매뉴얼',edition:'개정 1.3판',pages:84,kitCount:11,webbookUrl:WEBBOOK_URL,currency:'KRW',plans:Object.freeze([
  Object.freeze({productId:'ai-manual-12w',name:'12주 주간 업데이트 포함',subtitle:'매주 월요일 AI 도구 추천 웹북 12주간 열람',weeks:12,price:39000,supplyPrice:35455,vat:3545}),
  Object.freeze({productId:'ai-manual-24w',name:'24주 주간 업데이트 포함',subtitle:'매주 월요일 AI 도구 추천 웹북 24주간 열람 (12주 추가, 19,000원 절약)',weeks:24,price:59000,supplyPrice:53636,vat:5364}),
])})]);
// HTTP 상태와 서버 code → 앱 code. 표에 없는 조합은 잠시 닿지 못함(NETWORK)이다
const SERVER_ERRORS=new Map([
  ['401 AUTH_REQUIRED','LOGIN'],['403 CLIENT_FORBIDDEN','LOGIN'],['403 ACCOUNT_UNAVAILABLE','LOGIN'],
  ['400 INVALID_INPUT','VALUE'],['400 INVALID_EMAIL','EMAIL'],['400 CONSENT_REQUIRED','CONSENT'],['400 INVALID_CODE','CODE'],
  ['409 ALREADY_CLAIMED','ALREADY_CLAIMED'],['409 REQUEST_CONFLICT','CONFLICT'],['429 RATE_LIMITED','RATE_LIMITED'],['503 TEMPORARY_UNAVAILABLE','NETWORK'],
]);

/* 정해진 집(synk.im · workspace.synk.im)의 https 주소만 다시 만들어 돌려준다. 그 밖은 null */
function safeLink(url){
  if(typeof url!=='string'||url.length>2048||/[\s\\]/.test(url))return null;
  let u;try{u=new URL(url);}catch{return null;}
  if(u.protocol!=='https:'||u.username||u.password||u.port||!LINK_HOSTS.includes(u.hostname))return null;
  return u.href;
}
function normalizeAccessCode(value){
  if(typeof value!=='string'||value.length>40)return null;
  const compact=value.toUpperCase().replace(/[\s-]/g,'');
  if(!/^[A-Z0-9]{12}$/.test(compact)||!compact.startsWith('SYNK'))return null;
  return `SYNK-${compact.slice(4,8)}-${compact.slice(8)}`;
}
/* 주문 입력: 정해진 칸만 다시 만든다. 금액은 받지 않는다(서버 가격표로만 정한다) */
function orderInput(input){
  if(!input||typeof input!=='object'||Array.isArray(input))return null;
  const {productId,paymentMethod,email,receiptType='cash',receiptNumber='',consentAccepted,requestId,account}=input;
  if(!PRODUCTS.includes(productId)||!PAYMENT_METHODS.includes(paymentMethod)||consentAccepted!==true)return null;
  if(typeof requestId!=='string'||!UUID.test(requestId)||typeof account!=='string'||!UUID.test(account))return null;
  const mail=typeof email==='string'?email.trim():'';
  if(!mail||mail.length>254||/[\u0000-\u001f\u007f]/.test(mail)||!EMAIL.test(mail)||mail.split('@')[0].length>64)return null;
  if(!RECEIPT_TYPES.includes(receiptType)||typeof receiptNumber!=='string'||receiptNumber.length>32||!/^[0-9-]*$/.test(receiptNumber)||(receiptType==='none'&&receiptNumber))return null;
  return {productId,paymentMethod,email:mail.toLowerCase(),receiptType,receiptNumber,consentAccepted:true,requestId:requestId.toLowerCase(),account:account.toLowerCase()};
}
function claimInput(input){
  if(!input||typeof input!=='object'||Array.isArray(input))return null;
  const {orderId,accessCode,account}=input;
  const id=typeof orderId==='string'&&orderId.length<=40?orderId.trim().toUpperCase():'';
  const code=normalizeAccessCode(accessCode);
  if(!ORDER_ID.test(id)||!code||typeof account!=='string'||!UUID.test(account))return null;
  return {orderId:id,accessCode:code,account:account.toLowerCase()};
}

/* 서버 답 → 화면에 건넬 칸. 모르는 칸은 버린다 */
function cleanDownloads(d){
  if(!d||typeof d!=='object')return null;
  const pdf=typeof d.pdf==='string'&&DOWNLOAD_TOKEN.test(d.pdf)?d.pdf:null,kit=typeof d.kit==='string'&&DOWNLOAD_TOKEN.test(d.kit)?d.kit:null;
  return pdf||kit?{pdf,kit,expiresAt:ISO(d.expiresAt)}:null;
}
function cleanPlan(p){
  if(!p||!PRODUCTS.includes(p.productId))return null;
  const fallback=DEFAULT_CATALOG[0].plans.find(x=>x.productId===p.productId);
  const price=int(p.price),supply=int(p.supplyPrice),vat=int(p.vat);
  return {productId:p.productId,name:fallback.name,subtitle:fallback.subtitle,weeks:fallback.weeks,
    price:price??fallback.price,supplyPrice:supply!==null&&vat!==null&&price!==null&&supply+vat===price?supply:fallback.supplyPrice,vat:supply!==null&&vat!==null&&price!==null&&supply+vat===price?vat:fallback.vat};
}
function cleanCatalog(list){
  const book=Array.isArray(list)?list.find(b=>b&&b.bookId===BOOK_ID):null;
  if(!book||!Array.isArray(book.plans))return DEFAULT_CATALOG.map(b=>({...b,plans:b.plans.map(p=>({...p}))}));
  const plans=PRODUCTS.map(id=>cleanPlan(book.plans.find(p=>p&&p.productId===id))||{...DEFAULT_CATALOG[0].plans.find(p=>p.productId===id)});
  return [{...DEFAULT_CATALOG[0],plans}];
}
function cleanOwned(row){
  if(!row||row.bookId!==BOOK_ID||typeof row.orderId!=='string'||!ORDER_ID.test(row.orderId)||!PRODUCTS.includes(row.productId))return null;
  const weeks=row.productId==='ai-manual-24w'?24:12;
  return {orderId:row.orderId,bookId:BOOK_ID,productId:row.productId,weeks,grantedAt:ISO(row.grantedAt),paidAt:ISO(row.paidAt),updatesUntil:ISO(row.updatesUntil),
    updatesActive:row.updatesActive===true,webbookUrl:safeLink(row.webbookUrl)||WEBBOOK_URL,downloads:cleanDownloads(row.downloads),
    ...(normalizeAccessCode(row.accessCode)?{accessCode:normalizeAccessCode(row.accessCode)}:{})};
}
const ORDER_STATUS=['RESERVED','PENDING_PAYMENT','PAID','REFUNDED'];
function cleanOrder(o){
  if(!o||typeof o.orderId!=='string'||!ORDER_ID.test(o.orderId)||!PRODUCTS.includes(o.productId)||!ORDER_STATUS.includes(o.status))return null;
  const plan=DEFAULT_CATALOG[0].plans.find(p=>p.productId===o.productId);
  const out={orderId:o.orderId,status:o.status,productId:o.productId,planName:plan.name,weeks:plan.weeks,amount:int(o.amount)??plan.price,supplyPrice:int(o.supplyPrice)??plan.supplyPrice,vat:int(o.vat)??plan.vat,
    paymentMethod:PAYMENT_METHODS.includes(o.paymentMethod)?o.paymentMethod:null,mode:o.mode==='pg_live'?'pg_live':'preorder_ready',createdAt:ISO(o.createdAt),paidAt:ISO(o.paidAt),
    updatesUntil:ISO(o.updatesUntil),webbookUrl:safeLink(o.webbookUrl)||WEBBOOK_URL,linkedToAccount:o.linkedToAccount===true};
  const code=normalizeAccessCode(o.accessCode);if(o.status==='PAID'&&code)out.accessCode=code;
  const downloads=o.status==='PAID'?cleanDownloads(o.downloads):null;if(downloads)out.downloads=downloads;
  // 결제 대기 주문은 홈페이지 결제창을 다시 열 수 있게 영수증 확인값을 함께 건넨다(같은 계정의 서재 읽기 답에만 실린다)
  if(o.status==='PENDING_PAYMENT'&&typeof o.receiptToken==='string'&&RECEIPT_TOKEN.test(o.receiptToken))out.receiptToken=o.receiptToken;
  return out;
}
const modeOf=v=>v==='pg_live'?'pg_live':'preorder_ready';
const fallbackShelf=extra=>({catalog:cleanCatalog(null),owned:[],pendingOrders:[],mode:'preorder_ready',pg:{mode:'preorder_ready'},...extra});

async function readLimited(response){
  const body=response&&response.body;
  if(!body)return typeof response?.text==='function'?String(await response.text()).slice(0,MAX_BYTES):'';
  const chunks=[];let size=0;
  for await(const chunk of body){const b=Buffer.from(chunk);size+=b.length;if(size>MAX_BYTES)throw new Error('SIZE');chunks.push(b);}
  return Buffer.concat(chunks).toString('utf8');
}
/* 홈페이지 결제창 주소. 주문 번호만 주소에 싣고, 영수증 확인값은 서버로 가지 않는 # 뒤에 둔다 */
function checkoutLink(orderId,receiptToken){
  if(!ORDER_ID.test(orderId||''))return null;
  const u=new URL(CHECKOUT_URL);u.searchParams.set('orderId',orderId);
  if(typeof receiptToken==='string'&&RECEIPT_TOKEN.test(receiptToken))u.hash='receipt='+encodeURIComponent(receiptToken);
  return safeLink(u.href);
}

/* current(): 지금 로그인 {id, generation} 또는 null */
function createSolioBooks({current,getAccessToken,fetcher,openExternal,baseUrl=BASE_URL,timeoutMs=TIMEOUT_MS}={}){
  const base=String(baseUrl||BASE_URL).replace(/\/+$/,'');
  const inFlight=new Set();
  const failed=(error,code)=>({ok:false,code:error?.retryable===true?'NETWORK':code});
  /* 토큰을 받는 앞뒤로 같은 로그인인지 본다. account를 주면 그 계정과도 같아야 한다 */
  async function token(account){
    if(typeof fetcher!=='function'||typeof getAccessToken!=='function'||typeof current!=='function')return {ok:false,code:'NETWORK'};
    if(!current()){try{await getAccessToken();}catch(error){return failed(error,'SIGN_IN_REQUIRED');}}
    const before=current();
    if(!before)return {ok:false,code:'SIGN_IN_REQUIRED'};
    if(account&&String(before.id).toLowerCase()!==account)return {ok:false,code:'ACCOUNT_CHANGED'};
    let value;
    try{value=await getAccessToken();}catch(error){return failed(error,'LOGIN');}
    if(typeof value!=='string'||!value||value.length>MAX_TOKEN||/\s/.test(value))return {ok:false,code:'LOGIN'};
    const after=current();
    if(!after||after.id!==before.id||after.generation!==before.generation)return {ok:false,code:'ACCOUNT_CHANGED'};
    return {ok:true,token:value,who:before};
  }
  /* 끝난 뒤에도 같은 로그인인지 본다. 다른 계정의 답을 화면에 건네지 않는다 */
  const same=who=>{const now=current();return !!now&&now.id===who.id&&now.generation===who.generation;};
  async function call(path,{method='GET',body,auth}){
    let response,text;
    try{
      response=await fetcher(base+path,{method,redirect:'error',credentials:'omit',signal:AbortSignal.timeout(timeoutMs),
        headers:{Accept:'application/json',Authorization:'Bearer '+auth,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
      text=await readLimited(response);
    }catch{return {network:true};}
    let data=null;try{data=text?JSON.parse(text):null;}catch{data=null;}
    if(response.ok&&data&&typeof data==='object'&&data.version===1)return {data};
    const code=data?.error&&typeof data.error.code==='string'?data.error.code:'';
    return {code:SERVER_ERRORS.get(response.status+' '+code)||'NETWORK'};
  }
  async function once(key,work){
    if(inFlight.has(key))return {ok:false,code:'BUSY'};
    inFlight.add(key);
    try{return await work();}finally{inFlight.delete(key);}
  }

  async function snapshot(){
    const t=await token(null);
    if(!t.ok)return {...fallbackShelf({offline:t.code==='NETWORK'}),ok:false,code:t.code};
    const account=String(t.who.id).toLowerCase();
    const res=await call('/api/native/solio/library',{auth:t.token});
    if(!same(t.who))return {ok:false,code:'ACCOUNT_CHANGED',...fallbackShelf()};
    if(res.network||res.code==='NETWORK'||res.code==='RATE_LIMITED')return {ok:true,offline:true,code:'NETWORK',account,...fallbackShelf()};
    if(res.code)return {...fallbackShelf(),ok:false,code:res.code,account};
    const d=res.data;
    return {ok:true,account,mode:modeOf(d.mode),pg:{mode:modeOf(d.pg?.mode)},catalog:cleanCatalog(d.catalog),
      owned:(Array.isArray(d.owned)?d.owned:[]).slice(0,20).map(cleanOwned).filter(Boolean),
      pendingOrders:(Array.isArray(d.pendingOrders)?d.pendingOrders:[]).slice(0,20).map(cleanOrder).filter(Boolean)};
  }
  async function createOrder(input){
    const value=orderInput(input);
    if(!value)return {ok:false,code:'VALUE'};
    return once('order',async()=>{
      const t=await token(value.account);
      if(!t.ok)return t.code==='SIGN_IN_REQUIRED'?{ok:false,code:'LOGIN'}:t;
      const res=await call('/api/store/orders',{method:'POST',auth:t.token,body:{bookId:BOOK_ID,productId:value.productId,paymentMethod:value.paymentMethod,email:value.email,
        receiptType:value.receiptType,receiptNumber:value.receiptNumber,consentAccepted:true,source:'solio-app',requestId:value.requestId}});
      // 답을 기다리는 사이 계정이 바뀌었으면 이전 계정의 주문 · 영수증 확인값 · 결제창 주소를 건네지 않는다
      if(!same(t.who))return {ok:false,code:'ACCOUNT_CHANGED'};
      if(res.network)return {ok:false,code:'NETWORK'};
      if(res.code)return {ok:false,code:res.code};
      const order=cleanOrder(res.data.order);
      if(!order)return {ok:false,code:'NETWORK'};
      const receiptToken=typeof res.data.receiptToken==='string'&&RECEIPT_TOKEN.test(res.data.receiptToken)?res.data.receiptToken:null;
      const live=order.mode==='pg_live'&&order.status==='PENDING_PAYMENT';
      const checkoutUrl=live?checkoutLink(order.orderId,receiptToken):null;
      let opened=false;
      // 실결제가 열려 있으면 홈페이지 결제창을 기본 브라우저로 연다. 카드 정보는 PG 결제창에서만 다룬다
      if(checkoutUrl&&typeof openExternal==='function'&&same(t.who)){try{await openExternal(checkoutUrl);opened=true;}catch{opened=false;}}
      return {ok:true,mode:order.mode,order,receiptToken,checkoutUrl,opened};
    });
  }
  async function claimOrder(input){
    const value=claimInput(input);
    if(!value)return {ok:false,code:'CODE'};
    return once('claim',async()=>{
      const t=await token(value.account);
      if(!t.ok)return t.code==='SIGN_IN_REQUIRED'?{ok:false,code:'LOGIN'}:t;
      const res=await call('/api/native/solio/library/claim',{method:'POST',auth:t.token,body:{orderId:value.orderId,accessCode:value.accessCode}});
      if(res.network)return {ok:false,code:'NETWORK'};
      if(res.code)return {ok:false,code:res.code};
      if(!same(t.who))return {ok:false,code:'ACCOUNT_CHANGED'};
      const owned=cleanOwned(res.data.owned);
      return owned?{ok:true,orderId:owned.orderId,owned}:{ok:false,code:'NETWORK'};
    });
  }
  async function openLink(kind,url){
    if(!LINK_KINDS.includes(kind))return {ok:false,code:'VALUE'};
    const href=safeLink(url);
    if(!href||typeof openExternal!=='function')return {ok:false,code:'VALUE'};
    try{await openExternal(href);return {ok:true};}catch{return {ok:false,code:'OPEN_FAILED'};}
  }
  return {snapshot,createOrder,claimOrder,openLink};
}
module.exports={createSolioBooks,orderInput,claimInput,safeLink,normalizeAccessCode,checkoutLink,cleanOrder,cleanOwned,cleanCatalog,
  BASE_URL,BOOK_ID,PRODUCTS,PAYMENT_METHODS,LINK_KINDS,DEFAULT_CATALOG,SERVER_ERRORS,WEBBOOK_URL,CHECKOUT_URL};
