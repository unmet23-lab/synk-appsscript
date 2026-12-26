import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createAccountTownHost} from './town-host.mjs';
import {publicWorldConfig} from './operating-mode.mjs';
import {renderWorldDocument} from './document.mjs';
const require=createRequire(import.meta.url);
const root=fileURLToPath(new URL('./',import.meta.url));
const home=path.resolve(root,'../synk-world-home');
const town=path.resolve(root,'../synk-town');
const brandOpening=path.resolve(root,'../brand-opening');
// 형제 저장소. Claude 앱 워크트리(.claude/worktrees/<이름>)처럼 깊은 사본에서는 SYNK_TALK_ROOT로 가리킨다(tools/sync-atlas.js와 같은 이름).
const talk=process.env.SYNK_TALK_ROOT?path.resolve(process.env.SYNK_TALK_ROOT):path.resolve(root,'../../../SYNK-talk');
const port=Number(process.env.SYNK_WORLD_PORT||4296);
const {createWorldV1Service}=require(path.join(talk,'lib/world-v1-server.js'));
const {createWorldV1Store}=require(path.join(talk,'lib/world-v1-store.js'));
const {createWorldV1LocalDb}=require(path.join(talk,'tools/world-v1-local-db.js'));
const mode=process.env.SYNK_WORLD_MODE||'rehearsal';
if(!['rehearsal','account'].includes(mode))throw Error('SYNK_WORLD_MODE must be rehearsal or account');
// 미리 보기에서 켤 설정값(features): SYNK_WORLD_FEATURES=worldPush,worldFeedback(쉼표). publicWorldConfig가 아는 이름만 남는다 — 없으면 공개본처럼 칸이 없다.
const features=Object.fromEntries((process.env.SYNK_WORLD_FEATURES||'').split(',').map(name=>name.trim()).filter(Boolean).map(name=>[name,true]));
const publicConfig=publicWorldConfig({...(mode==='account'?{mode,basePath:process.env.SYNK_WORLD_BASE_PATH||'/',account:JSON.parse(fs.readFileSync(process.env.SYNK_WORLD_ACCOUNT_CONFIG,'utf8'))}:{mode,basePath:'/'}),features},`http://127.0.0.1:${port}/`);
if(mode==='rehearsal')fs.mkdirSync(path.join(root,'.local'),{recursive:true});
const dataDir=process.env.SYNK_WORLD_DATA_DIR||path.join(root,'.local/db-v1');
const database=mode==='rehearsal'?await createWorldV1LocalDb({dataDir}):null;
const playRuntime=mode==='rehearsal'?require(path.join(talk,'supabase/functions/_shared/synk-play-runtime.js')):null;
if(database)await database.db.exec(fs.readFileSync(path.join(talk,'supabase/migrations/20261009170000_synk_play_c16.sql'),'utf8'));
const townHost=mode==='rehearsal'?createAccountTownHost({directory:`${dataDir}-town`}):null;
const sessions=new Map();
let speakingHost=null;
// Atlas 엔진의 입구와 판 묶음(/atlas/ — 공개 사이트와 같은 자리). 다른 판을 열어 볼 때만 SYNK_ATLAS_DEV_OUT에 그 묶음 폴더를 준다.
const atlasOut=process.env.SYNK_ATLAS_DEV_OUT||await import('./local-atlas.mjs').then(m=>m.localAtlas()).catch(error=>{console.error(`Atlas 엔진을 짓지 못했다: ${error?.stack||error}`);return null;});
// Atlas 새 기록 길 리허설(재설계 단계 4 ④ — 단계4_계획 §18-2 11): 합성 계정마다 메모리에서 talk와 같은 검사 · 같은 서버 접기로 답한다(rehearsal-trail.mjs).
// 엔진은 브라우저가 받는 그 묶음(atlasOut). 스위치는 SYNK_WORLD_ATLAS_TRAIL(기본 on · off · player-a 같은 쉼표 목록).
// 처음 판 파일은 자료 폴더에 묶는다(town과 같은 꼴) — 저장소 폴더에 하나면 다른 자료 폴더로 함께 켠 리허설 서버가 서로의 판을 덮었다(Fable 5.2 합친 끝 판 넘친 #25).
let trailHost=null;
const trailRoutes=new Set(['rehearsal/trail','rehearsal/trail-clear','rehearsal/trail-lookback','rehearsal/trail-first-answers','rehearsal/trail-responses','rehearsal/trail-account','rehearsal/trail-control','rehearsal/trail-legacy']);
const ids={'player-a':'11111111-1111-4111-8111-111111111111','player-b':'22222222-2222-4222-8222-222222222222'};
const allowedGames=new Set(['korean-runner','korean-rhythm','hangul-stage','order-rush','entry-check','blank-slice','snap-words','board-decode','korean-racing','talk-rally','subway-rush','seoul-arrival','world-front','campus-cafe']);
const mime={'.bin':'application/octet-stream','.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.ttf':'font/ttf','.mp4':'video/mp4','.mp3':'audio/mpeg','.wav':'audio/wav','.glb':'model/gltf-binary','.wasm':'application/wasm'};
function sessionCookieName(request){const tab=request.headers.get('x-synk-rehearsal-tab');return tab?`synk_world_rehearsal_${tab.toLowerCase()}`:'synk_world_rehearsal';}
function cookieToken(request){const name=sessionCookieName(request);return request.headers.get('cookie')?.match(new RegExp(`(?:^|;\\s*)${name}=([A-Za-z0-9_-]+)(?:;|$)`))?.[1];}
function requestToken(request){return request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]+)$/)?.[1]||cookieToken(request);}
function identity(request){const token=requestToken(request);const entry=sessions.get(token);if(!entry||entry.expires<Date.now()){sessions.delete(token);throw Object.assign(Error('AUTH_REQUIRED'),{status:401,code:'AUTH_REQUIRED'});}return entry.identity;}
const service=database?createWorldV1Service({store:createWorldV1Store(database.sql),verify:async request=>identity(request),enabled:()=>true}):null;
const lifeService=database?playRuntime.createPlayService({store:playRuntime.createPlayStore(database.sql,{model:playRuntime.model,economy:playRuntime.economy}),verify:async request=>identity(request),model:playRuntime.model,economy:playRuntime.economy,enabled:()=>true}):null;
const json=(res,status,data,headers={})=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});res.end(JSON.stringify(data));};
async function body(req,limit=16384){let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>limit)throw Object.assign(Error('PAYLOAD_TOO_LARGE'),{status:413});chunks.push(chunk);}return Buffer.concat(chunks);}
let shared; // SYNK 앱들이 함께 쓰는 상자(play-common/me). 처음 불릴 때 원본에서 한 번 짓는다
const server=http.createServer(async(req,res)=>{
 try{
  const expectedHost=new Set([`127.0.0.1:${port}`,`localhost:${port}`,`10.0.2.2:${port}`]);if(!expectedHost.has(req.headers.host))return json(res,403,{ok:false,error:{code:'HOST_FORBIDDEN'}});
  const origin=req.headers.origin;if(origin&&!new Set([`http://127.0.0.1:${port}`,`http://localhost:${port}`]).has(origin))return json(res,403,{ok:false,error:{code:'ORIGIN_FORBIDDEN'}});
  const url=new URL(req.url,`http://127.0.0.1:${port}`);
  if(publicConfig.basePath!=='/'&&url.pathname.startsWith(publicConfig.basePath))url.pathname='/'+url.pathname.slice(publicConfig.basePath.length);
  if(url.pathname==='/world-config.json'){if(req.method!=='GET')return json(res,405,{error:'METHOD_NOT_ALLOWED'});return json(res,200,publicConfig);}
  if(url.pathname==='/health')return json(res,200,{ok:true,mode,rehearsal:mode==='rehearsal',database:database?'local-postgresql':null,production:false});
  if(url.pathname.startsWith('/api/world/')){
   if(mode!=='rehearsal')return json(res,404,{ok:false,error:{code:'REHEARSAL_DISABLED'}});
   const tab=req.headers['x-synk-rehearsal-tab'];if(tab!==undefined&&(typeof tab!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tab)))return json(res,400,{ok:false,error:{code:'REHEARSAL_TAB_INVALID'}});
   if(!['GET','POST','PUT'].includes(req.method))return json(res,405,{ok:false,error:{code:'METHOD_NOT_ALLOWED'}});
   if(req.method!=='GET'&&!req.headers['content-type']?.startsWith('application/json'))return json(res,415,{ok:false,error:{code:'JSON_REQUIRED'}});
   const raw=req.method==='GET'?undefined:await body(req,url.pathname==='/api/world/life-progress'?600000:url.pathname==='/api/world/cafe-record'?1200000:url.pathname==='/api/world/full-mock-record'?200000:url.pathname==='/api/world/speaking'?2000000:['/api/world/rehearsal/trail','/api/world/rehearsal/trail-legacy'].includes(url.pathname)?262144:16384);const headers=new Headers(req.headers);
   const suffix=url.pathname.slice('/api/world/'.length);
   const request=new Request(`http://local/synk-world-v1/${suffix}${url.search}`,{method:req.method,headers,...(raw?{body:raw}:{})});
   if(suffix==='rehearsal/status'&&req.method==='GET'){let authenticated=false;try{identity(request);authenticated=true;}catch{}return json(res,200,{ok:true,authenticated,rehearsal:true,...(authenticated?{accessToken:requestToken(request)}:{})});}
   if(suffix==='rehearsal/session'&&req.method==='POST'){
    const data=JSON.parse(raw.toString('utf8'));if(Object.keys(data).length!==1||!Object.hasOwn(ids,data.accountKey))return json(res,400,{ok:false,error:{code:'REHEARSAL_PROFILE_INVALID'}});
    // Only fixed, synthetic identities exist here. This endpoint is never part of production Auth.
    const token=randomBytes(32).toString('base64url');const id=ids[data.accountKey];const issuedAt=Math.floor(Date.now()/1000);const session={id,sessionId:randomUUID(),issuedAt,product:'world'};
    for(const [key,value]of sessions)if(value.expires<Date.now())sessions.delete(key);
    if(sessions.size>=64)return json(res,429,{ok:false,error:{code:'REHEARSAL_SESSION_LIMIT'}});
    sessions.set(token,{identity:session,expires:Date.now()+3600000});
    return json(res,200,{ok:true,accessToken:token,accountId:id,rehearsal:true},{'Set-Cookie':`${sessionCookieName(request)}=${token}; HttpOnly; SameSite=Strict; Path=/api/world; Max-Age=3600`});
   }
   if(suffix==='rehearsal/logout'&&req.method==='POST'){const token=requestToken(request),cookie=cookieToken(request);sessions.delete(token);return json(res,200,{ok:true},token===cookie?{'Set-Cookie':`${sessionCookieName(request)}=; HttpOnly; SameSite=Strict; Path=/api/world; Max-Age=0`}:{});}
   if(trailRoutes.has(suffix)){
    const account=identity(request);
    trailHost??=import('./rehearsal-trail.mjs').then(m=>m.openRehearsalTrail({root,devOut:atlasOut,trailSwitch:process.env.SYNK_WORLD_ATLAS_TRAIL,keys:ids,stateFile:`${dataDir}-trail-revision.json`})).catch(error=>{trailHost=null;throw error;});
    const reply=await(await trailHost).handle({account,path:suffix.slice('rehearsal/'.length),method:req.method,query:url.searchParams,body:raw,headers});
    return json(res,reply.status,reply.body);
   }
   if(suffix==='life-progress'){
    if(!['GET','POST'].includes(req.method))return json(res,405,{ok:false,error:{code:'METHOD_NOT_ALLOWED'}});
    if(req.method==='POST'){let command;try{command=JSON.parse(raw.toString('utf8'));}catch{return json(res,400,{ok:false,error:{code:'INVALID_JSON'}});}if(command.action!=='progress'||!Array.isArray(command.changes)||command.changes.some(change=>change.key!=='synk.life-korean.progress.v1'))return json(res,400,{ok:false,error:{code:'INVALID_PLAY_REQUEST'}});}
    const reply=await lifeService(new Request('http://local/synk-play',{method:req.method,headers,...(raw?{body:raw}:{})}));res.writeHead(reply.status,Object.fromEntries([...reply.headers].filter(([name])=>!name.startsWith('access-control'))));res.end(await reply.text());return;
   }
   // 캠퍼스 카페 기록(12-05): 운영의 계정 통로(account.prepareCafeRecord)와 같은 synk-play 서비스로, 카페 열쇠 하나만 오간다(world-campus-cafe.mjs createCafeSync).
   if(suffix==='cafe-record'){
    if(!['GET','POST'].includes(req.method))return json(res,405,{ok:false,error:{code:'METHOD_NOT_ALLOWED'}});
    if(!lifeService)return json(res,503,{ok:false,error:{code:'PLAY_UNAVAILABLE'}});
    if(req.method==='POST'){let command;try{command=JSON.parse(raw.toString('utf8'));}catch{return json(res,400,{ok:false,error:{code:'INVALID_JSON'}});}if(command.action!=='progress'||!Array.isArray(command.changes)||command.changes.some(change=>change.key!=='synk.campusCafe.v1'))return json(res,400,{ok:false,error:{code:'INVALID_PLAY_REQUEST'}});}
    const reply=await lifeService(new Request('http://local/synk-play',{method:req.method,headers,...(raw?{body:raw}:{})}));res.writeHead(reply.status,Object.fromEntries([...reply.headers].filter(([name])=>!name.startsWith('access-control'))));res.end(await reply.text());return;
   }
   // 앱 안 실전 모의의 계정 기록(world-full-mock.mjs): 카페 길과 같이 같은 synk-play 서비스로 가되 이 열쇠 한 칸만 받는다.
   if(suffix==='full-mock-record'){
    if(!['GET','POST'].includes(req.method))return json(res,405,{ok:false,error:{code:'METHOD_NOT_ALLOWED'}});
    if(!lifeService)return json(res,503,{ok:false,error:{code:'PLAY_UNAVAILABLE'}});
    if(req.method==='POST'){let command;try{command=JSON.parse(raw.toString('utf8'));}catch{return json(res,400,{ok:false,error:{code:'INVALID_JSON'}});}if(command.action!=='progress'||!Array.isArray(command.changes)||command.changes.some(change=>change.key!=='synk.level.full-mock.v1'))return json(res,400,{ok:false,error:{code:'INVALID_PLAY_REQUEST'}});}
    const reply=await lifeService(new Request('http://local/synk-play',{method:req.method,headers,...(raw?{body:raw}:{})}));res.writeHead(reply.status,Object.fromEntries([...reply.headers].filter(([name])=>!name.startsWith('access-control'))));res.end(await reply.text());return;
   }
   // 말하기 연습 시범(10-21): 리허설에서만. 기본은 꺼짐이고, 실제 모델은 SYNK_WORLD_SPEAKING_DEV=1일 때만 부른다(speaking-dev-host.mjs).
   if(suffix==='speaking'){const account=identity(request);if(req.method!=='POST')return json(res,405,{ok:false,error:{code:'METHOD_NOT_ALLOWED'}});speakingHost??=(await import('./speaking-dev-host.mjs')).createSpeakingDevHost();const reply=await speakingHost.handle(account.id,raw);return json(res,reply.status,reply.body);}
   if(suffix.startsWith('town/')){
    const account=identity(request);let input;
    try{input=raw?JSON.parse(raw.toString('utf8')):undefined;}catch{return json(res,400,{error:'INVALID_JSON'});}
    const reply=townHost.handle(account.id,suffix.slice(5),req.method,input);return json(res,reply.status,reply.body);
   }
   const reply=await service(request);res.writeHead(reply.status,Object.fromEntries([...reply.headers].filter(([name])=>!name.startsWith('access-control'))));res.end(await reply.text());return;
  }
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
  let pathname=decodeURIComponent(url.pathname),base=home;
  if(pathname==='/topik4-homework-key.json'){res.writeHead(404).end();return;}
  // Reject alternate Windows separators before any prefix allowlist or path resolution.
  if(/[\\\0]/.test(pathname)||pathname.split('/').some(segment=>segment==='.'||segment==='..')){res.writeHead(403).end();return;}
  const first=pathname.split('/')[1];
  if(first==='brand-opening'){base=brandOpening;pathname=pathname.slice(first.length+1);}
  // 새솔대학교 학교 화면(12-04): 주소는 /school/, 원천 폴더는 experiences/school-front다.
  // 시험 · 약속 문서는 내주지 않는다(공개 빌드 build-world-app-public.mjs의 school 제외 규칙과 같다).
  else if(first==='school'){if(/^\/school\/(?:qa\/|.*\.test\.mjs$|.*\.md$)/i.test(pathname)){res.writeHead(404).end();return;}base=path.resolve(root,'../school-front');pathname=pathname.slice(first.length+1);}
  // 앱 안 실전 모의(world-full-mock.mjs): 공개본처럼 같은 출처의 /korean/topik-mock/에서 웹 시험장 빌드(experiences/topik-mock/dist)만 낸다. 원천 · 검수 · 시안은 내지 않는다.
  else if(pathname.startsWith('/korean/topik-mock/')){base=path.resolve(root,'../topik-mock/dist');pathname=pathname.slice('/korean/topik-mock'.length);}
  else if(pathname==='/assets/launch-notice.js'){base=path.resolve(root,'../launch-notice');pathname='/launch-notice.js';}
  else if(pathname.startsWith('/assets/me/')){
   shared??=(await import('../play-common/me/build.mjs')).files();const name=pathname.slice('/assets/me/'.length);
   if(!Object.hasOwn(shared,name)){res.writeHead(404).end();return;}
   res.writeHead(200,{'Content-Type':mime[path.extname(name)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:shared[name]);return;
  }
  else if(allowedGames.has(first)){base=path.resolve(root,'..',first);pathname=pathname.slice(first.length+1);}
  // 내 위치 짧은 진단의 낱말 듣기(world-diagnostic-items.mjs): 레이싱은 게임 폴더를 열지 않고 낱말 녹음만 내준다.
  else if(/^\/korean-racing\/assets\/narration\/w\d{4}\.mp3$/.test(pathname)){base=path.resolve(root,'../korean-racing');pathname=pathname.slice('/korean-racing'.length);}
  // 공개 듣기 소리와 학습 클라이언트의 평가 문항 제외 목록만 제공한다.
  else if(/^\/topik-items\/audio\/[a-z0-9-]+\.mp3$/.test(pathname)){base=path.resolve(root,'../topik-items');pathname=pathname.slice('/topik-items'.length);}
  else if(['/topik-items/holdout.mjs','/topik-items/review/holdout-20261028.json'].includes(pathname)){base=path.resolve(root,'../topik-items');pathname=pathname.slice('/topik-items'.length);}
  else if(pathname.startsWith('/topik-items/')){res.writeHead(404).end();return;}
  else if(pathname.startsWith('/synk-world-home/')){pathname=pathname.slice('/synk-world-home'.length);base=home;}
  else if(pathname==='/enrollment.mjs'){base=path.resolve(root,'../synk-account/src');}
  // 말하기 연습 시범(10-21, 플래그 꺼짐 · 공개 빌드 목록에는 아직 없다): 모듈·글·문항과 3번 문항 그림 칸.
  else if(['/world-speaking-practice.mjs','/world-pronunciation.mjs','/world-speaking-items.json','/world-speaking.css'].includes(pathname)||/^\/speaking-assets\/[a-z0-9-]+\.webp$/.test(pathname))base=root;
  // 「제2의 나」 내 사진으로 만들기(11-04): 모듈 · 글 · 동의 글 · 이 기기 얼굴 찾기 도구.
  // 옷 가게(11-05): 가게 모듈 · 글 · 소리 · 손글씨 서체 조각, 봉 끌기 공용 부품.
  else if(['/me2-shop.mjs','/me2-shop.css','/me2-shop-items.mjs','/me2-shop-sound.mjs','/me2-assets/shop-pencil.woff2'].includes(pathname))base=root;
  else if(pathname==='/play-common/drag-rail.js'){base=path.resolve(root,'..');}
  // 내 4급(261214-LIFE-keep4-home): 칸과 호스트 함수, 시험 달력. 호스트가 원천 경로로 부르는 학교의 날짜 셈 모듈도 이것만 낸다.
  else if(['/keep4/keep4-core.mjs','/keep4/keep4-host.mjs'].includes(pathname))base=root;
  else if(['/play-common/topik-calendar.mjs','/play-common/topik-calendar.json','/play-common/level-full-mock.mjs','/school-front/keep4-plan.mjs','/school-front/school-topik4.mjs','/school-front/school-people-lines.mjs','/school-front/josa.mjs'].includes(pathname))base=path.resolve(root,'..');
  // 시즌 1 진도 기록 모듈(그룹 합류 설계 4절): 서울행과 서울행 입구가 ../drama/s1/로 부른다. 공개 빌드처럼 모듈 셋만 내고 대본과 명세는 내지 않는다.
  else if(['/drama/s1/진도기록.mjs','/drama/s1/인물표.mjs','/drama/s1/팀정하기.mjs'].includes(pathname)){base=path.resolve(root,'../drama/s1');pathname=pathname.slice('/drama/s1'.length);}
  // 「나의 서울 드라마」 재생기(1화부터 5화까지, 261215-LIFE-seoul-drama-ep2-play, 261217-LIFE-seoul-drama-ep3-play, 261219-LIFE-seoul-drama-ep4-5-play): 공개 빌드와 같은 자리 /drama/에서 내고 문서에는 공개본처럼 WORLD 표시를 단다.
  // 강의 원천(content*.mjs, recordings-*.mjs)과 시험, 시험 준비물, 문서는 내지 않는다. 원천 모듈이 서로를 부르는 ../s1/과 ../../synk-world-app/ 주소도 푼다(공개 빌드는 주소를 고쳐 싣는다).
  else if(pathname==='/drama/'||pathname==='/drama/index.html'){
   const html=fs.readFileSync(path.resolve(root,'../drama/pilot/index.html'),'utf8').replace('<html lang="ko">','<html lang="ko" data-drama="world">');
   res.writeHead(200,{'Content-Type':mime['.html'],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:html);return;
  }
  else if(/^\/drama\/(?:(?:pilot|strings|takes|orbloom|atlas-next-play|kit\/atlas-next)\.mjs|pilot\.css|world-lesson(?:-s1e0[2-8])?\.json|story\/(?!(?:recordings-|fake-host|stage))[a-z0-9-]+\.(?:mjs|css)|media\/[A-Za-z0-9_-]+\.(?:mp3|mp4|webp|woff2))$/.test(pathname)){base=path.resolve(root,'../drama/pilot');pathname=pathname.slice('/drama'.length);}
  else if(/^(?:\/drama)?\/s1\/(?:(?:진도기록|인물표|팀정하기)\.mjs|화면조각\/(?:(?:지원서|일정|공통)\.mjs|조각\.css|(?:얼굴|틀)\/[A-Za-z0-9]+\.webp|객석\/(?:객석|빛|심)\.webp))$/.test(pathname)){base=path.resolve(root,'../drama/s1');pathname=pathname.slice(pathname.indexOf('/s1/')+3);}
  else if(pathname==='/synk-world-app/drama-lines.mjs'){base=root;pathname='/drama-lines.mjs';}
  // 재생기 모양표(story.css)가 부르는 글꼴. 공개 빌드는 모양표의 주소를 따라가 싣는다.
  else if(/^\/drama\/story\/[a-z0-9-]+\.woff2$/.test(pathname)){base=path.resolve(root,'../drama/pilot');pathname=pathname.slice('/drama'.length);}
  else if(['/me2-photo.mjs','/me2-photo.css','/me2-photo-consent.json','/vendor/face-api/face-api.esm.js','/vendor/face-api/tiny_face_detector_model.bin','/vendor/face-api/tiny_face_detector_model-weights_manifest.json'].includes(pathname)||/^\/me2-assets\/[a-z0-9-]+\.webp$/.test(pathname))base=root;
  // Preview-only route (10-14 redesign worktree): the games import ../social-conversion.mjs (shared trial tracking, in progress elsewhere).
  else if(pathname==='/social-conversion.mjs'){base=path.resolve(root,'..');}
  else if(['/world-learning-followups.mjs','/world-followup-items.json','/world-missed-spot.mjs','/world-position-page.mjs'].includes(pathname))base=root;
  else if(pathname.startsWith('/atlas/')&&atlasOut)base=path.resolve(atlasOut);
  // 홈 세 줄(world-today.mjs, 4-3)과 내 위치 새 판(world-position-next · world-diagnostic-next · world-position-next-view, 4-4a), 이번 주 계획 새 판(world-plan-next, 4-4b), 시험 형식 새 판(world-mock-next, 4-4d)은 입구가 정적으로 받는다.
  else if(['/world-practice-next.mjs','/world-atlas-next.mjs','/world-today.mjs','/world-position-next.mjs','/world-diagnostic-next.mjs','/world-mock-next.mjs','/world-position-next-view.mjs','/world-plan-next.mjs','/world-lookback-next.mjs','/world-me-next.mjs','/world-atlas-game.mjs','/world-home-games.mjs'].includes(pathname))base=root;
  else if(['/town/day-language.mjs','/town/dialogue.mjs','/town/new-tea.mjs'].includes(pathname)){pathname=pathname.slice(5);base=town;}
  // 앱 셸 목록 — 30일째 문장의 학습일 답(world-month-answer.mjs, Atlas 4-4c 둘째 묶음)은 app-shell.mjs와 world-learning-ui.mjs가 정적으로 부른다.
  else if(['/world-bootstrap.js','/world-me.js','/drama-invite-route.mjs','/world-month-answer.mjs','/world-front-entry.mjs','/world-school-entry.mjs','/world-front-club.mjs','/world-front-why.mjs','/world-learn-soon.mjs','/world-campus-cafe.mjs','/world-full-mock.mjs','/app-shell.mjs','/world-session.mjs','/app-shell.css','/world-client.mjs','/world-town-client.mjs','/world-account.bundle.mjs','/life-ui.mjs','/life-followups.mjs','/life-story.mjs','/life-ui.css','/life-content.mjs','/life-progress.mjs','/season1-store.mjs','/season1-host.mjs','/world-core-action.mjs','/world-learning-ui.mjs','/world-learning-profile.mjs','/world-learning-profile-core.mjs','/tutor-selection-sync.mjs','/display-language-sync.mjs','/life-content-lang.mjs','/cafe-activity.mjs','/cafe-ui.mjs','/classroom-lessons.mjs','/classroom-homework.mjs','/topik4-homework.json','/world-writing-practice.mjs','/world-writing-check.mjs','/world-writing-focus.mjs','/world-writing-items.json','/world-writing.css','/world-topik-items.json','/world-reminders.mjs','/world-reminder-device.mjs','/world-push.mjs','/world-push-sw.js','/world-icon-192.png','/seoul-entry.mjs','/seoul-watch.mjs','/seoul-record.mjs','/drama-lines.mjs'].includes(pathname))base=root;
  else if(['/engine/loom-motion.js','/engine/loom-life.js'].includes(pathname)){base=path.resolve(root,'../../tools/lib');pathname='/'+path.basename(pathname);}
  else if(pathname.startsWith('/town/')){
   pathname=pathname.slice(5);base=town;
   if(pathname==='/day.html'){
    const html=fs.readFileSync(path.join(town,'day.html'),'utf8').replace('<head>',`<head><script>window.__SYNK_WORLD_TOWN__=${JSON.stringify({mode,rehearsal:mode==='rehearsal',accountScoped:true,basePath:publicConfig.basePath})};</script>`);
    res.writeHead(200,{'Content-Type':mime['.html'],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:html);return;
   }
   if(pathname.startsWith('/day-assets/')){
    const file=path.basename(pathname);
    if(['three.module.js','three.core.js'].includes(file)){res.writeHead(307,{Location:'/scene-assets/'+file}).end();return;}
    else if(file==='THREE-LICENSE.txt'){base=home;pathname='/scene-assets/'+file;}
    else if(file==='felt-coral.webp'){base=home;pathname='/assets/'+file;}
    else if(['azure-sky-v3.jpg','azure-sky-v3-mobile.jpg','terrain-normal.jpg','cliff-normal.jpg'].includes(file)){base=home;pathname='/scene-assets/graphics-v2/'+file;}
    else {res.writeHead(404).end();return;}
   // day-district.mjs, its loaders and the Basis transcoder: the baked town is WORLD's default since 10-19.
   }else if(!/^\/(?:(?:day-app\.mjs|day-style\.css|day-scene\.mjs|day-character\.mjs|day-residents\.mjs|day-environment\.mjs|day-materials\.mjs|day-rendering\.mjs|day-district\.mjs|day-light\.mjs|day-mood\.mjs|day-cards\.mjs|day-notebook\.mjs|day-stay\.mjs|day-stay\.css|day-ask\.mjs|day-ask\.css|day-meanwhile\.mjs|day-meanwhile\.css|day-sound\.mjs|day-tea\.mjs|day-tea\.css|day-gather\.mjs|day-gather\.css|day-sfx\.mjs|day-observation\.mjs|walk\.mjs|walk-controls\.mjs|walk-packets\.mjs|town-layout\.mjs|town\/(?:activities\/)?[a-z0-9-]+(?:\.gen)?\.mjs)$|rendering\/(?:Pass|RenderPass|EffectComposer|ShaderPass|MaskPass|OutputPass|CopyShader|OutputShader|SSAOPass|SSAOShader|SimplexNoise|GLTFLoader|KTX2Loader|WorkerPool|ColorSpaces|BufferGeometryUtils)\.js$|rendering\/(?:meshopt_decoder|ktx-parse|zstddec)\.module\.js$|rendering\/basis\/basis_transcoder\.(?:js|wasm)$|assets\/)/.test(pathname)){res.writeHead(404).end();return;}
  }
  else if(['/','/mobile.html','/desktop.html'].includes(pathname)){
   // 배우기 · 놀이 「준비 중」 안내(world-learn-soon.mjs)는 공개본에서 켜져 있다. 이 로컬 서버는 레슨 · 게임 · 싱크타운을 여는 기존 시험이 돌도록
   // 기본으로 끄고(<html data-learn-soon="off">), SYNK_WORLD_LEARN_SOON=1이면 공개본처럼 켠다(qa/world-learn-soon-browser.test.mjs).
   const html=renderWorldDocument(fs.readFileSync(path.join(brandOpening,'home.html'),'utf8'),publicConfig).replace(/<html(?=[\s>])/,process.env.SYNK_WORLD_LEARN_SOON==='1'?'<html':'<html data-learn-soon="off"');
   res.writeHead(200,{'Content-Type':mime['.html'],'Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:html);return;
  }
  if(pathname.endsWith('/'))pathname+='index.html';const target=path.resolve(base,'.'+pathname);const rel=path.relative(base,target);
  if(rel.startsWith('..')||path.isAbsolute(rel)||rel.split(path.sep).some(p=>p.startsWith('.'))||!mime[path.extname(target)]||/^(qa(?:[\\/]|$)|server|prepare-assets|asset-sources|README)/i.test(rel)){res.writeHead(403).end();return;}
  const stat=fs.statSync(target);if(!stat.isFile()){res.writeHead(404).end();return;}
  let start=0,end=stat.size-1,status=200;const headers={'Content-Type':mime[path.extname(target)],'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes'};
  if(req.headers.range){const range=req.headers.range.match(/^bytes=(\d+)-(\d*)$/);if(!range){res.writeHead(416).end();return;}start=+range[1];end=range[2]?Math.min(+range[2],end):end;if(start>end){res.writeHead(416,{'Content-Range':`bytes */${stat.size}`}).end();return;}status=206;headers['Content-Range']=`bytes ${start}-${end}/${stat.size}`;}
  headers['Content-Length']=end-start+1;res.writeHead(status,headers);if(req.method==='HEAD')res.end();else{const stream=fs.createReadStream(target,{start,end});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);}
 }catch(error){if(res.headersSent){res.destroy();return;}json(res,error.status||500,{ok:false,error:{code:error.code==='AUTH_REQUIRED'?'AUTH_REQUIRED':error.status===413?'PAYLOAD_TOO_LARGE':'REHEARSAL_UNAVAILABLE'}});}
});
server.listen(port,'127.0.0.1',()=>console.log(`WORLD local app: http://127.0.0.1:${port}/mobile.html (synthetic accounts, no production access)`));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close(async()=>{await database?.close();process.exit(0);}));
