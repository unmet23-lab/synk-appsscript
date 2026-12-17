'use strict';
// 솔리오 「SYNK 서재」의 회사 서버 길(workspace.synk.im). main만 부른다. 서버 쪽 계약은 회사 서버 book-store.mjs · book-store-routes.mjs다.
// - 서재 읽기 GET /api/native/solio/library, 주문 만들기 POST /api/store/orders, 홈페이지 주문 연결 POST /api/native/solio/library/claim.
// - Authorization은 auth의 지금 access token이다. 쿠키를 보내지 않고(credentials omit), 이동을 따르지 않는다(redirect error). 20초면 그만둔다.
// - 화면이 보여 준 계정 번호가 지금 로그인과 다르면 보내지 않는다(토큰을 받는 앞뒤로 같은 로그인인지 본다, solio-feedback.cjs와 같다).
// - 서버 답은 정해진 칸만 다시 만들어 화면에 건넨다. 주소는 synk.im · workspace.synk.im의 https만 연다. 토큰과 원본 오류는 돌려주지도 기록하지도 않는다.
// 12-09 고도화: 외부 서점 독자 코드 연결 POST /api/native/solio/library/claim-reader, 주간 업데이트 읽기 GET /api/native/solio/library/updates,
//   작업 폴더 11종 설치(assets/books/starter-kit → 사용자가 고른 폴더), 이 서비스가 설치한 폴더만 열기.
// - 보유를 서버에서 확인한 같은 로그인(id · 세대)에만 설치와 내장 업데이트(네트워크 장애 · 503일 때만)를 연다. 서버가 403 · 401로 거절하면 내장 사본을 쓰지 않는다.
// - 설치는 정해진 11개 이름만, 심볼릭 링크 없이, 고른 폴더 안에만, 새 파일로만(wx) 쓴다. 하나라도 겹치면 한 파일도 쓰지 않는다.
const fs=require('node:fs');
const path=require('node:path');
const BASE_URL='https://workspace.synk.im';
const BOOK_ID='ai-manual-v1';
const PRODUCTS=Object.freeze(['ai-manual-12w','ai-manual-24w']);
// 12-09 영어판: 같은 책의 영어판(ai-manual-en-v1). 보유 · 업데이트 · 작업 폴더를 판본마다 따로 다룬다
const EN_BOOK_ID='ai-manual-en-v1';
const BOOK_IDS=Object.freeze([BOOK_ID,EN_BOOK_ID]);
const EN_PRODUCTS=Object.freeze(['ai-manual-en-12w','ai-manual-en-24w']);
const productsOf=bookId=>bookId===EN_BOOK_ID?EN_PRODUCTS:PRODUCTS;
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
const READER_ID=/^reader:(?:ai-manual-v1|ai-manual-en-v1|single|edition):[A-Za-z0-9:_-]{1,100}$/;
const READER_CHANNELS=Object.freeze(['kmong','taling','kdp','gumroad','whop','mbook','polar','ridi','direct','external']);
const LIGHTS=Object.freeze(['change','watch','keep']);
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const KIT_DIR='SYNK_AI_작업실';
const KIT_DIR_EN='SYNK_AI_Workspace';
const KIT_MAX_BYTES=1048576,NOTES_MAX_BYTES=1048576;
/* 작업 폴더 11종. name: 사용자 폴더에 생기는 이름, source: 웹북 원본(experiences/synk-ai-manual/src/kit/하네스_스타터킷)의 이름, asset: 앱 안 사본(assets/books/starter-kit)의 이름.
   규칙 파일 셋과 .gitignore는 저장소와 앱 꾸러미 안에서 .tmpl을 붙여 두고, 설치할 때만 뗀다 */
const KIT_FILES=Object.freeze([
  ['작업실안내.md','작업실안내.md','작업실안내.md'],['CLAUDE.md','CLAUDE.md.tmpl','CLAUDE.md.tmpl'],['AGENTS.md','AGENTS.md.tmpl','AGENTS.md.tmpl'],['GEMINI.md','GEMINI.md.tmpl','GEMINI.md.tmpl'],
  ['점검표.md','점검표.md','점검표.md'],['.gitignore','.gitignore','.gitignore.tmpl'],['01_brand/brand_voice.md','01_brand/brand_voice.md','01_brand/brand_voice.md'],
  ['02_rules/anti_patterns.md','02_rules/anti_patterns.md','02_rules/anti_patterns.md'],['02_rules/workflow_rules.md','02_rules/workflow_rules.md','02_rules/workflow_rules.md'],
  ['03_references/reference_guide.md','03_references/reference_guide.md','03_references/reference_guide.md'],['04_memory/current_status.md','04_memory/current_status.md','04_memory/current_status.md'],
].map(([name,source,asset])=>Object.freeze({name,source,asset})));
/* 영어판 작업 폴더 11종. 원본은 experiences/synk-ai-manual/src/kit/AI_Workspace_Kit_EN, 앱 안 사본은 assets/books/starter-kit-en */
const KIT_FILES_EN=Object.freeze([
  ['WORKSPACE_GUIDE.md','WORKSPACE_GUIDE.md','WORKSPACE_GUIDE.md'],['CLAUDE.md','CLAUDE.md.tmpl','CLAUDE.md.tmpl'],['AGENTS.md','AGENTS.md.tmpl','AGENTS.md.tmpl'],['GEMINI.md','GEMINI.md.tmpl','GEMINI.md.tmpl'],
  ['CHECKLIST.md','CHECKLIST.md','CHECKLIST.md'],['.gitignore','.gitignore.tmpl','.gitignore.tmpl'],['01_brand/brand_voice.md','01_brand/brand_voice.md','01_brand/brand_voice.md'],
  ['02_rules/anti_patterns.md','02_rules/anti_patterns.md','02_rules/anti_patterns.md'],['02_rules/workflow_rules.md','02_rules/workflow_rules.md','02_rules/workflow_rules.md'],
  ['03_references/reference_guide.md','03_references/reference_guide.md','03_references/reference_guide.md'],['04_memory/current_status.md','04_memory/current_status.md','04_memory/current_status.md'],
].map(([name,source,asset])=>Object.freeze({name,source,asset})));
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
  ['409 ALREADY_CLAIMED','ALREADY_CLAIMED'],['400 INVALID_READER_CODE','READER_CODE'],['404 READER_CODE_NOT_FOUND','READER_CODE'],['409 READER_CODE_USED','READER_USED'],
  ['403 BOOK_REQUIRED','BOOK_REQUIRED'],['403 UPDATES_EXPIRED','UPDATES_EXPIRED'],['409 REFUND_IN_PROGRESS','REFUND_IN_PROGRESS'],['409 REQUEST_CONFLICT','CONFLICT'],['429 RATE_LIMITED','RATE_LIMITED'],['503 TEMPORARY_UNAVAILABLE','NETWORK'],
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
/* 외부 서점 독자 코드(책 부록 2): NFKC로 펴고 대문자 영숫자 12자만 받는다. 띄어쓰기와 줄표는 뗀다 */
function normalizeReaderCode(value){
  if(typeof value!=='string'||value.length>40)return null;
  const compact=value.normalize('NFKC').toUpperCase().replace(/[\s-]/g,'');
  return /^[A-Z0-9]{12}$/.test(compact)?compact:null;
}
const accountOf=v=>typeof v==='string'&&UUID.test(v)?v.toLowerCase():null;
function readerInput(input){
  if(!input||typeof input!=='object'||Array.isArray(input))return {code:'READER_CODE'};
  const {accessCode,channel,bookId=BOOK_ID,account}=input;
  const code=normalizeReaderCode(accessCode);
  if(!code)return {code:'READER_CODE'};
  if(!READER_CHANNELS.includes(channel)||!BOOK_IDS.includes(bookId))return {code:'VALUE'};
  const who=accountOf(account);
  if(!who)return {code:'VALUE'};
  return {value:{accessCode:code,channel,bookId,account:who}};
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
/* 독자 특전(독자 코드로 연 30일 체험 따위) */
function cleanPerk(p){
  if(!p||typeof p!=='object'||Array.isArray(p))return null;
  const kind=typeof p.kind==='string'&&/^[a-z0-9_-]{1,40}$/.test(p.kind)?p.kind:null;
  const days=Number.isSafeInteger(p.days)&&p.days>0&&p.days<=3650?p.days:null;
  const grantedAt=ISO(p.grantedAt),expiresAt=ISO(p.expiresAt);
  if(!kind&&!days&&!expiresAt)return null;
  return {kind,days,grantedAt,expiresAt,active:p.active===true};
}
/* 보유 줄: 홈페이지 주문(SYNK-YYYYMM-XXXXXX)과 외부 서점 독자 코드 권한(reader:ai-manual-v1:… · reader:ai-manual-en-v1:…) 둘을 받는다. 판본(bookId)은 그대로 둔다 */
function cleanOwned(row){
  if(!row||!BOOK_IDS.includes(row.bookId)||typeof row.orderId!=='string'||row.orderId.length>120)return null;
  const products=productsOf(row.bookId);
  const reader=READER_ID.test(row.orderId);
  if(!reader&&(!ORDER_ID.test(row.orderId)||!products.includes(row.productId)))return null;
  const productId=products.includes(row.productId)?row.productId:products[0];
  const weeks=productId.endsWith('-24w')?24:12;
  const perk=cleanPerk(row.perk);
  return {orderId:row.orderId,bookId:row.bookId,productId,weeks,source:reader?'reader_code':'direct',channel:READER_CHANNELS.includes(row.channel)?row.channel:(reader?'external':'direct'),
    grantedAt:ISO(row.grantedAt),paidAt:ISO(row.paidAt),updatesUntil:ISO(row.updatesUntil),
    updatesActive:row.updatesActive===true,updatesActivated:reader?true:row.updatesActivated===true,webbookUrl:safeLink(row.webbookUrl)||WEBBOOK_URL,downloads:cleanDownloads(row.downloads),
    ...(perk?{perk}:{}),
    ...(normalizeAccessCode(row.accessCode)?{accessCode:normalizeAccessCode(row.accessCode)}:{})};
}
/* 주간 업데이트 한 주. 신호등 · 머리글이 없으면 버린다. 글은 길이만 자르고 손대지 않는다 */
const text=(v,max)=>typeof v==='string'&&v.trim()?v.slice(0,max):null;
function cleanWeek(w){
  if(!w||typeof w!=='object'||typeof w.week!=='string'||!DAY.test(w.week)||!Number.isFinite(Date.parse(w.week)))return null;
  const v=w.verdict;
  if(!v||!LIGHTS.includes(v.light)||!text(v.headline,300))return null;
  const out={week:w.week,published:typeof w.published==='string'&&DAY.test(w.published)?w.published:w.week,
    verdict:{light:v.light,headline:text(v.headline,300),body:text(v.body,4000)||''}};
  if(w.waste&&typeof w.waste==='object'&&text(w.waste.name,200))out.waste={name:text(w.waste.name,200),why:text(w.waste.why,2000)||'',instead:text(w.waste.instead,2000)||''};
  if(w.recipe&&typeof w.recipe==='object'&&text(w.recipe.prompt,8000))out.recipe={title:text(w.recipe.title,200)||'',when:text(w.recipe.when,500)||'',prompt:text(w.recipe.prompt,8000)};
  if(Array.isArray(w.summary))out.summary=w.summary.slice(0,6).map(x=>text(x,400)).filter(Boolean);
  return out;
}
function cleanUpdates(d){
  const s=d&&typeof d.season==='object'&&d.season?d.season:null;
  const season=s?{name:text(s.name,80)||'',start:typeof s.start==='string'&&DAY.test(s.start)?s.start:null,promised:Number.isSafeInteger(s.promised)&&s.promised>0&&s.promised<=520?s.promised:null}:null;
  const seen=new Set();
  const weeks=(Array.isArray(d?.weeks)?d.weeks:[]).slice(0,120).map(cleanWeek).filter(w=>w&&!seen.has(w.week)&&seen.add(w.week))
    .sort((a,b)=>(a.week<b.week?1:a.week>b.week?-1:0)).slice(0,60);
  return {season,weeks};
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

/* 고른 폴더 안에 있는가(같은 자리도 안으로 본다) */
function inside(root,target){const rel=path.relative(root,target);return rel===''||(!!rel&&!rel.startsWith('..')&&!path.isAbsolute(rel));}
const OS_JUNK=new Set(['.DS_Store','Thumbs.db','desktop.ini']);
function lstatOrNull(p){try{return fs.lstatSync(p);}catch(error){if(error&&error.code==='ENOENT')return null;throw error;}}
/* 앱 안 작업 폴더 사본을 읽는다. 정한 11개 이름만, 심볼릭 링크 없이, 크기를 넘지 않게. 하나라도 어긋나면 null */
function readKit(assetsDir,kitAssets='starter-kit',kitFiles=KIT_FILES){
  if(typeof assetsDir!=='string'||!assetsDir)return null;
  try{
    const base=path.join(assetsDir,kitAssets),st=fs.lstatSync(base);
    if(st.isSymbolicLink()||!st.isDirectory())return null;
    const out=[];
    for(const f of kitFiles){
      const parts=f.asset.split('/');
      let dir=base,ok=true;
      for(const part of parts.slice(0,-1)){dir=path.join(dir,part);const d=lstatOrNull(dir);if(!d||d.isSymbolicLink()||!d.isDirectory()){ok=false;break;}}
      if(!ok)return null;
      const leaf=parts[parts.length-1];
      const file=[leaf,leaf.normalize('NFC'),leaf.normalize('NFD')].map(n=>path.join(dir,n)).find(p=>lstatOrNull(p));
      const fst=file?fs.lstatSync(file):null;
      if(!fst||fst.isSymbolicLink()||!fst.isFile()||fst.size>KIT_MAX_BYTES)return null;
      out.push({name:f.name,bytes:fs.readFileSync(file)});
    }
    return out;
  }catch{return null;}
}
/* 고른 폴더에 쓴다. 빈 폴더면 그 안에 바로, 아니면 kitDir(한국어판 SYNK_AI_작업실 · 영어판 SYNK_AI_Workspace) 아래에. 겹치는 이름이 하나라도 있으면 쓰지 않고 CONFLICT */
function writeKit(chosen,files,createSubfolder,kitDir=KIT_DIR){
  let root;
  try{root=fs.realpathSync(chosen);const st=fs.lstatSync(root);if(!st.isDirectory())return {ok:false,code:'WRITE'};}catch{return {ok:false,code:'WRITE'};}
  let entries;
  try{entries=fs.readdirSync(root).filter(n=>!OS_JUNK.has(n));}catch{return {ok:false,code:'WRITE'};}
  const target=entries.length===0||!createSubfolder?root:path.join(root,kitDir);
  const conflicts=[];
  if(target!==root){const st=lstatOrNullSafe(target);if(st&&(st.isSymbolicLink()||!st.isDirectory()))return {ok:false,code:'CONFLICT',conflicts:[kitDir]};}
  const plan=[];
  for(const f of files){
    const dest=path.join(target,...f.name.split('/'));
    if(!inside(target,dest)||dest===target)return {ok:false,code:'WRITE'};
    // 중간 폴더(01_brand 따위)가 파일이거나 링크면 겹침이다
    let dir=target,blocked=false;
    for(const part of f.name.split('/').slice(0,-1)){dir=path.join(dir,part);const st=lstatOrNullSafe(dir);if(st===false||(st&&(st.isSymbolicLink()||!st.isDirectory()))){blocked=true;break;}}
    const prefix=target===root?'':kitDir+'/';
    if(blocked){const at=path.relative(target,dir).split(path.sep).join('/');if(!conflicts.includes(prefix+at))conflicts.push(prefix+at);continue;}
    const st=lstatOrNullSafe(dest);
    if(st!==null){conflicts.push(prefix+f.name);continue;}
    plan.push({dest,bytes:f.bytes,name:f.name});
  }
  if(conflicts.length)return {ok:false,code:'CONFLICT',conflicts};
  // 쓰는 중 실패하면 이번에 만든 것만 거둔다(원래 있던 파일과 폴더는 건드리지 않는다)
  const madeFiles=[],madeDirs=[];
  const mkdir=dir=>{const st=lstatOrNull(dir);if(st){if(st.isSymbolicLink()||!st.isDirectory())throw Object.assign(new Error('NOT_DIR'),{code:'EEXIST'});return;}fs.mkdirSync(dir);madeDirs.push(dir);};
  try{
    mkdir(target);
    const real=fs.realpathSync(target);
    if(!inside(root,real))throw Object.assign(new Error('OUTSIDE'),{code:'EACCES'});
    for(const item of plan){
      let dir=target;
      for(const part of path.relative(target,path.dirname(item.dest)).split(path.sep).filter(Boolean)){dir=path.join(dir,part);mkdir(dir);}
      if(!inside(real,fs.realpathSync(path.dirname(item.dest))))throw Object.assign(new Error('OUTSIDE'),{code:'EACCES'});
      fs.writeFileSync(item.dest,item.bytes,{flag:'wx'});
      madeFiles.push(item.dest);
    }
  }catch(error){
    for(const f of madeFiles.reverse()){try{fs.unlinkSync(f);}catch{/* 지우지 못한 파일은 그대로 둔다 */}}
    for(const d of madeDirs.reverse()){try{fs.rmdirSync(d);}catch{/* 비지 않은 폴더는 남긴다 */}}
    return error&&error.code==='EEXIST'?{ok:false,code:'CONFLICT',conflicts:[]}:{ok:false,code:'WRITE'};
  }
  return {ok:true,targetDir:target,files:plan.map(x=>x.name),count:plan.length};
}
/* 알 수 없는 상태 오류(권한 따위)는 false로 돌려 겹침으로 다룬다 */
function lstatOrNullSafe(p){try{return lstatOrNull(p);}catch{return false;}}

/* current(): 지금 로그인 {id, generation} 또는 null
   chooseFolder(): 설치할 폴더 고르기(절대 경로 또는 null), openFolder(dir): 폴더 열기(참이면 열림), assetsDir: 앱 안 assets/books */
function createSolioBooks({current,getAccessToken,fetcher,openExternal,chooseFolder,openFolder,assetsDir=null,baseUrl=BASE_URL,timeoutMs=TIMEOUT_MS}={}){
  const base=String(baseUrl||BASE_URL).replace(/\/+$/,'');
  const inFlight=new Set();
  // 서버가 보유를 확인한 로그인과 판본(id|세대|bookId) → { updates: 서버가 주간 업데이트를 거절하지 않았는가 }. 계정 · 세대 · 판본이 바뀌면 다른 열쇠다
  // (한국어판만 가진 계정이 영어판 내장 업데이트나 영어판 작업 폴더를 열지 못하게 판본마다 따로 둔다)
  const entitled=new Map();
  // 이 서비스가 설치한 폴더 → 설치한 계정 id. 여기 있는 폴더만 연다
  const installed=new Map();
  const whoKey=who=>String(who.id).toLowerCase()+'|'+String(who.generation);
  const bookKey=(who,bookId)=>whoKey(who)+'|'+bookId;
  const grant=(who,bookId,updates=true)=>{const k=bookKey(who,bookId),prev=entitled.get(k);entitled.set(k,{updates:updates===true||(prev?.updates===true&&updates===undefined)});};
  /* 이 로그인의 판본 기억을 모두 지운다 */
  const forget=who=>{const prefix=whoKey(who)+'|';for(const k of [...entitled.keys()])if(k.startsWith(prefix))entitled.delete(k);};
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
    return {code:SERVER_ERRORS.get(response.status+' '+code)||(response.status===401?'LOGIN':'NETWORK'),status:response.status};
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
    if(res.code){if(res.code==='LOGIN')forget(t.who);return {...fallbackShelf(),ok:false,code:res.code,account};}
    const d=res.data;
    const owned=(Array.isArray(d.owned)?d.owned:[]).slice(0,20).map(cleanOwned).filter(Boolean);
    // 서버가 답한 보유만 기억한다(환불 · 회수로 비면 지운다). 오프라인 업데이트 폴백은 updatesActive가 하나라도 참일 때만 연다
    // 판본마다 따로 기억한다. 먼저 이 로그인의 판본 기억을 비우고, 서버가 답한 판본만 다시 적는다
    forget(t.who);
    for(const bid of BOOK_IDS)if(owned.some(o=>o.bookId===bid))entitled.set(bookKey(t.who,bid),{updates:owned.some(o=>o.bookId===bid&&o.updatesActive)});
    const readerPerk=cleanPerk(d.readerPerk);
    return {ok:true,account,mode:modeOf(d.mode),pg:{mode:modeOf(d.pg?.mode)},catalog:cleanCatalog(d.catalog),owned,
      pendingOrders:(Array.isArray(d.pendingOrders)?d.pendingOrders:[]).slice(0,20).map(cleanOrder).filter(Boolean),...(readerPerk?{readerPerk}:{})};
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
      if(owned)grant(t.who,owned.bookId,owned.updatesActive===true);
      return owned?{ok:true,orderId:owned.orderId,owned}:{ok:false,code:'NETWORK'};
    });
  }
  /* 외부 서점(크몽 · 탈잉 · 아마존 KDP 따위) 독자 코드로 서재를 연다 */
  async function claimReaderCode(input){
    const {value,code}=readerInput(input);
    if(!value)return {ok:false,code};
    return once('claim-reader',async()=>{
      const t=await token(value.account);
      if(!t.ok)return t.code==='SIGN_IN_REQUIRED'?{ok:false,code:'LOGIN'}:t;
      const res=await call('/api/native/solio/library/claim-reader',{method:'POST',auth:t.token,body:{bookId:value.bookId,channel:value.channel,accessCode:value.accessCode}});
      if(!same(t.who))return {ok:false,code:'ACCOUNT_CHANGED'};
      if(res.network)return {ok:false,code:'NETWORK'};
      if(res.code)return {ok:false,code:res.code==='CODE'||res.code==='VALUE'?'READER_CODE':res.code==='ALREADY_CLAIMED'?'READER_USED':res.code};
      const owned=cleanOwned(res.data.owned);
      if(!owned)return {ok:false,code:'NETWORK'};
      grant(t.who,owned.bookId,owned.updatesActive===true);
      const perk=cleanPerk(res.data.perk)||owned.perk||null;
      return {ok:true,orderId:owned.orderId,owned,perk,duplicate:res.data.duplicate===true};
    });
  }
  /* 이번 주 업데이트. 서버가 거절(401 · 403)하면 그 까닭만 돌려준다. 닿지 못할 때(네트워크 · 503)만, 이 로그인의 보유를 서버에서 확인했으면 앱 안 사본을 읽는다 */
  async function readUpdates(input){
    const account=accountOf(input?.account);
    if(!account)return {ok:false,code:'VALUE'};
    // 판본을 주지 않으면 예전처럼 한국어판을 같은 주소로 읽는다. 주면 정한 판본이어야 한다
    const explicitBookId=input?.bookId===undefined?null:input.bookId;
    if(explicitBookId!==null&&!BOOK_IDS.includes(explicitBookId))return {ok:false,code:'VALUE'};
    const targetBook=explicitBookId||BOOK_ID;
    const t=await token(account);
    if(!t.ok)return t.code==='SIGN_IN_REQUIRED'?{ok:false,code:'LOGIN'}:t;
    const res=await call(explicitBookId?`/api/native/solio/library/updates?bookId=${encodeURIComponent(explicitBookId)}`:'/api/native/solio/library/updates',{auth:t.token});
    if(!same(t.who))return {ok:false,code:'ACCOUNT_CHANGED'};
    const k=bookKey(t.who,targetBook);
    if(res.data){
      const resolvedBook=BOOK_IDS.includes(res.data.bookId)?res.data.bookId:targetBook;
      grant(t.who,resolvedBook);entitled.get(bookKey(t.who,resolvedBook)).updates=true;
      const u=cleanUpdates(res.data);
      return u.weeks.length?{ok:true,source:'server',account,bookId:resolvedBook,...u}:{ok:false,code:'NETWORK'};
    }
    if(!res.network&&res.status!==503){
      if(res.status===401||res.code==='LOGIN')forget(t.who);
      else if(res.code==='BOOK_REQUIRED')entitled.delete(k);
      else if((res.status===403||res.status===409)&&entitled.has(k))entitled.get(k).updates=false;
      return {ok:false,code:res.code||'NETWORK'};
    }
    const ent=entitled.get(k);
    if(!ent||ent.updates!==true)return {ok:false,code:'NETWORK'};
    const local=readLocalNotes(targetBook===EN_BOOK_ID?'patchnotes.en.json':'patchnotes.json');
    return local&&local.weeks.length?{ok:true,source:'local',account,bookId:targetBook,...local}:{ok:false,code:'NETWORK'};
  }
  function readLocalNotes(name='patchnotes.json'){
    if(typeof assetsDir!=='string'||!assetsDir)return null;
    try{
      const file=path.join(assetsDir,name),st=fs.lstatSync(file);
      if(st.isSymbolicLink()||!st.isFile()||st.size>NOTES_MAX_BYTES)return null;
      const data=JSON.parse(fs.readFileSync(file,'utf8'));
      return data&&data.version===1?cleanUpdates(data):null;
    }catch{return null;}
  }
  /* 작업 폴더 11종을 사용자가 고른 폴더에 설치한다 */
  async function installKit(input){
    const account=accountOf(input?.account);
    if(!account)return {ok:false,code:'VALUE'};
    const bookId=input?.bookId===undefined?BOOK_ID:input.bookId;
    if(!BOOK_IDS.includes(bookId))return {ok:false,code:'VALUE'};
    const en=bookId===EN_BOOK_ID;
    const createSubfolder=input?.createSubfolder!==false;
    return once('install',async()=>{
      const t=await token(account);
      if(!t.ok)return t.code==='SIGN_IN_REQUIRED'?{ok:false,code:'LOGIN'}:t;
      // 이 로그인이 이 판본을 가졌는지 서버에서 아직 보지 못했으면 서재를 먼저 읽는다
      if(!entitled.has(bookKey(t.who,bookId))){
        const snap=await snapshot();
        if(!same(t.who)||snap.code==='ACCOUNT_CHANGED')return {ok:false,code:'ACCOUNT_CHANGED'};
        if(snap.offline)return {ok:false,code:'NETWORK'};
        if(!snap.ok)return {ok:false,code:snap.code==='SIGN_IN_REQUIRED'?'LOGIN':snap.code||'NETWORK'};
        if(!entitled.has(bookKey(t.who,bookId)))return {ok:false,code:'BOOK_REQUIRED'};
      }
      if(typeof chooseFolder!=='function')return {ok:false,code:'CLOSED'};
      const files=en?readKit(assetsDir,'starter-kit-en',KIT_FILES_EN):readKit(assetsDir);
      if(!files)return {ok:false,code:'KIT_MISSING'};
      let chosen=null;
      try{chosen=await chooseFolder({bookId,en});}catch{chosen=null;}
      // 폴더를 고르는 사이 계정이 바뀌었으면 쓰지 않는다
      if(!same(t.who))return {ok:false,code:'ACCOUNT_CHANGED'};
      if(typeof chosen!=='string'||!chosen)return {ok:false,code:'CANCELLED'};
      if(!path.isAbsolute(chosen)||chosen.length>4096)return {ok:false,code:'WRITE'};
      const res=writeKit(chosen,files,createSubfolder,en?KIT_DIR_EN:KIT_DIR);
      if(res.ok)installed.set(res.targetDir,String(t.who.id).toLowerCase());
      return res;
    });
  }
  /* 이 서비스가 지금 로그인한 계정으로 설치한 폴더만 연다 */
  async function openInstalledFolder(targetDir,input){
    const account=accountOf(input?.account);
    if(!account||typeof targetDir!=='string'||!targetDir||targetDir.length>4096)return {ok:false,code:'VALUE'};
    const now=typeof current==='function'?current():null;
    if(!now)return {ok:false,code:'LOGIN'};
    if(String(now.id).toLowerCase()!==account)return {ok:false,code:'ACCOUNT_CHANGED'};
    if(installed.get(targetDir)!==account)return {ok:false,code:'VALUE'};
    const st=lstatOrNullSafe(targetDir);
    if(!st||st.isSymbolicLink()||!st.isDirectory())return {ok:false,code:'OPEN_FAILED'};
    if(typeof openFolder!=='function')return {ok:false,code:'OPEN_FAILED'};
    try{return (await openFolder(targetDir))===true?{ok:true}:{ok:false,code:'OPEN_FAILED'};}catch{return {ok:false,code:'OPEN_FAILED'};}
  }
  async function openLink(kind,url){
    if(!LINK_KINDS.includes(kind))return {ok:false,code:'VALUE'};
    const href=safeLink(url);
    if(!href||typeof openExternal!=='function')return {ok:false,code:'VALUE'};
    try{await openExternal(href);return {ok:true};}catch{return {ok:false,code:'OPEN_FAILED'};}
  }
  return {snapshot,createOrder,claimOrder,openLink,claimReaderCode,readUpdates,installKit,openInstalledFolder};
}
module.exports={createSolioBooks,orderInput,claimInput,readerInput,safeLink,normalizeAccessCode,normalizeReaderCode,checkoutLink,cleanOrder,cleanOwned,cleanPerk,cleanCatalog,cleanUpdates,
  KIT_FILES,KIT_DIR,KIT_FILES_EN,KIT_DIR_EN,EN_BOOK_ID,BOOK_IDS,EN_PRODUCTS,READER_CHANNELS,BASE_URL,BOOK_ID,PRODUCTS,PAYMENT_METHODS,LINK_KINDS,DEFAULT_CATALOG,SERVER_ERRORS,WEBBOOK_URL,CHECKOUT_URL};
