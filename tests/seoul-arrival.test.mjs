// 서울행(새 학생 첫 실행) 시험: 판별 표 · 학생 칸 읽기 · 시범판 끝 읽기 · 화면 글 · 공개 빌드 규칙. 브라우저 흐름은 experiences/seoul-arrival/qa/흐름.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const read=rel=>fs.readFileSync(path.join(ROOT,rel),'utf8');
const stub=(name,value)=>{if(!(name in globalThis))Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});};
stub('location',{search:'',hostname:'synk.im'});
const {readArrival,PROGRESS_FIELDS}=await import('../experiences/synk-world-app/seoul-record.mjs');
const {createLifeProgress}=await import('../experiences/synk-world-app/life-progress.mjs');
const {spokenOf,stepsDone,STEP_TAGS,EPISODE}=await import('../experiences/synk-world-app/seoul-watch.mjs');
const {L,sub,TEXT_TABLES}=await import('../experiences/seoul-arrival/strings.mjs');
const entrySource=read('experiences/synk-world-app/seoul-entry.mjs').replace(/\r\n/g,'\n'),app0=read('experiences/seoul-arrival/app.mjs').replace(/\r\n/g,'\n');

test('스위치 상수는 값 하나로 남아 있다', () => {
 assert.match(entrySource,/export const SEOUL_AUTO=(true|false);/);
});

// seoul-entry.mjs는 world-lang(브라우저 전역)을 불러서, 순수 함수만 글에서 꺼내 시험한다.
const pure=(()=>{
 const body=entrySource.slice(entrySource.indexOf('export function seoulMode'),entrySource.indexOf('export function createSeoulEntry')).replace(/export function /g,'function ');
 return new Function(`${body};return {seoulMode,seoulDecision,photoView,moveAsk};`)();
})();

test('주소의 바로가기는 서울행을 띄우지 않는다', () => {
 const {seoulMode}=pure;
 assert.equal(seoulMode({search:'',feature:true}),'auto');
 assert.equal(seoulMode({search:'',feature:false}),null);
 assert.equal(seoulMode({search:'?seoul=1',feature:false}),'force');
 for(const search of ['?drama=1','?me2=1','?cafe=1','?wardrobe=1','?exam=topik1','?tutor=choose','?opening=off'])assert.equal(seoulMode({search,feature:false}),'bypass',search);
 assert.equal(seoulMode({search:'',feature:true,dramaPending:true}),'bypass','로그인을 거쳐 돌아오는 드라마 바로가기');
});

test('판별 표', () => {
 const {seoulDecision:d}=pure;
 // 처음 온 학생
 assert.deepEqual(d({mode:'auto'}),{run:true,at:'title',fresh:true});
 assert.deepEqual(d({mode:null}),{run:false});
 // 주소로 그냥 다시 들어온 학생도 매번 첫 장면부터다(12-08 유호님 「매번 링크 들어갈때마다 처음 하는 장면으로 바뀌어야」).
 // 손님: 이번 판의 첫 저장이 이 기기 사본을 새로 쓴다(reset)
 assert.deepEqual(d({mode:'auto',guest:{stage:'dream'}}),{run:true,at:'title',fresh:true,reset:true});
 assert.deepEqual(d({mode:'auto',guest:{stage:'card'}}),{run:true,at:'title',fresh:true,reset:true});
 assert.deepEqual(d({mode:'auto',guest:{stage:'left'}}),{run:true,at:'title',fresh:true,reset:true});
 assert.deepEqual(d({mode:'auto',tutor:true}),{run:true,at:'title',fresh:true});
 // 계정: 서울행을 끝냈거나 학생증을 받고 튜터를 고른 학생의 기록은 그대로 두고 이번 판은 저장하지 않는다(keep). 끝내지 않은 기록은 이번 판이 새로 쓴다(reset)
 assert.deepEqual(d({mode:'auto',owner:'a',arrival:{stage:'left'}}),{run:true,at:'title',fresh:true,keep:true});
 // 튜터만 고르고 학생증이 없는 계정은 지킬 학생증이 없으니 저장한다(장 261215-LIFE-seoul-drama-ep2-play 「1화를 마친 사실」). 기록이 없으면 처음처럼,
 // 꿈만 고르고 멈췄으면 새 학생증부터다. 저장하지 않으면 1화를 마쳐도 2화를 열 학생증이 남지 않는다.
 assert.deepEqual(d({mode:'auto',owner:'a',tutor:true}),{run:true,at:'title',fresh:true});
 for(const stage of ['prologue','dream'])assert.deepEqual(d({mode:'auto',owner:'a',arrival:{stage},tutor:true}),{run:true,at:'title',fresh:true,reset:true},stage);
 assert.deepEqual(d({mode:'auto',owner:'a',arrival:{stage:'left'},tutor:true}),{run:true,at:'title',fresh:true,keep:true});
 assert.deepEqual(d({mode:'auto',owner:'a',arrival:{stage:'card'},tutor:true}),{run:true,at:'title',fresh:true,keep:true});
 assert.deepEqual(d({mode:'auto',owner:'a',arrival:{stage:'card'}}),{run:true,at:'title',fresh:true,reset:true});
 assert.deepEqual(d({mode:'auto',owner:'a'}),{run:true,at:'title',fresh:true});
 // 계정에 없고 손님 사본이 있으면 주소로 들어와도 먼저 묻는다 — 손님으로 하다 로그인하고 돌아온 판(쿼리 없이 돌아와 auto)이 학생증을 잃지 않게. 튜터를 골랐어도 묻는다.
 // 계정에 끝낸 기록이 있으면 그것을 지킨다
 assert.deepEqual(d({mode:'auto',owner:'a',guest:{stage:'card'}}),{run:true,ask:true});
 assert.deepEqual(d({mode:'auto',owner:'a',guest:{stage:'left'},tutor:true}),{run:true,ask:true});
 assert.deepEqual(d({mode:'auto',owner:'a',arrival:{stage:'left'},guest:{stage:'card'}}),{run:true,at:'title',fresh:true,keep:true});
 // 막힘 · PC 앱
 assert.deepEqual(d({mode:'force',blocked:true}),{run:false});
 assert.deepEqual(d({mode:'force',native:true}),{run:false});
 assert.deepEqual(d({mode:'auto',blocked:true}),{run:false});
 assert.deepEqual(d({mode:'auto',owner:'a',arrival:{stage:'left'},native:true}),{run:false});
 // 이어 오기: 스위치를 끈 판(mode null)과 ?seoul=1(아래)만 이어 간다
 assert.deepEqual(d({mode:null,guest:{stage:'card'}}),{run:true,at:'road'});
 assert.deepEqual(d({mode:null,guest:{stage:'dream'}}),{run:true,at:'title'});
 assert.deepEqual(d({mode:null,owner:'a',arrival:{stage:'card'}}),{run:true,at:'road'});
 assert.deepEqual(d({mode:null,guest:{stage:'left'}}),{run:false});
 // 바로가기는 그 길 그대로: 손님 사본 · 계정 기록이 있어도 서울행 · 저장 묻기로 가로채지 않는다
 assert.deepEqual(d({mode:'bypass',guest:{stage:'card'}}),{run:false});
 assert.deepEqual(d({mode:'bypass',owner:'a',guest:{stage:'card'}}),{run:false});
 assert.deepEqual(d({mode:'bypass',owner:'a',arrival:{stage:'card'}}),{run:false});
 // 다시 보기: ?seoul=1이 처음부터 보여 주는 것은 끝낸 기록뿐이고, 기록을 덮지 않는다
 assert.deepEqual(d({mode:'force',owner:'a',arrival:{stage:'left'}}),{run:true,at:'title',replay:true});
 assert.deepEqual(d({mode:'force',guest:{stage:'left'}}),{run:true,at:'title',replay:true});
 assert.deepEqual(d({mode:'force'}),{run:true,at:'title',fresh:true});
 // ?seoul=1이어도 가는 중이면 이어 간다 — 1화 앞 로그인으로 다시 불리거나 손님 사본을 옮긴 뒤 내 길로
 assert.deepEqual(d({mode:'force',owner:'a',arrival:{stage:'card'}}),{run:true,at:'road'});
 assert.deepEqual(d({mode:'force',guest:{stage:'card'}}),{run:true,at:'road'});
 assert.deepEqual(d({mode:'force',guest:{stage:'dream'}}),{run:true,at:'title'});
 // 손님 사본 + 계정에 없음 = 묻는다(저절로 안 옮긴다). 계정에 있으면 안 묻는다
 assert.deepEqual(d({mode:null,owner:'a',guest:{stage:'card'}}),{run:true,ask:true});
 assert.deepEqual(d({mode:null,owner:'a',arrival:{stage:'left'},guest:{stage:'card'}}),{run:false});
 // 묻기에 답한 뒤의 다시 판별(resume)은 이어 간다: 옮긴 학생증이 끝낸 판이면 관문으로, 학생증까지면 내 길로, 그 앞이면 틀의 시작 화면으로.
 // 옮기지 않았으면 처음부터이고, 튜터를 고른 학생은 서울행 없이 관문으로 간다
 assert.deepEqual(d({mode:'resume',owner:'a',arrival:{stage:'left'}}),{run:false});
 assert.deepEqual(d({mode:'resume',owner:'a',arrival:{stage:'card'}}),{run:true,at:'road'});
 assert.deepEqual(d({mode:'resume',owner:'a',arrival:{stage:'dream'}}),{run:true,at:'title'});
 assert.deepEqual(d({mode:'resume',owner:'a'}),{run:true,at:'title',fresh:true});
 assert.deepEqual(d({mode:'resume',owner:'a',tutor:true}),{run:false});
});

// 로그인하고 돌아온 학생의 물음 표 네 줄(장 261215-LIFE-seoul-drama-ep2-play). 서울행 기록이 있는지가 아니라 학생증이 있는지로 가른다.
const WRAP={id:'s1e01.wrap',at:2000};
test('물음 표: 손님으로 하다 로그인한 학생에게 무엇을 물을까',()=>{
 const {moveAsk:ask,seoulDecision:d}=pure,asks=(arrival,guest)=>ask({owner:'a',arrival,guest});
 // 첫째 줄: 계정에 서울행 기록이 없다. 손님이 무엇을 했든 지금 물음 그대로다
 for(const guest of [{stage:'dream'},{stage:'card'},{stage:'card',scenes:[WRAP]},{stage:'left',scenes:[WRAP]}])assert.deepEqual(asks(null,guest),{ep1:false});
 // 둘째 줄: 계정은 학생증 전에 멈췄고 손님에게 학생증이 있다. 꿈만 고른 계정 기록이 손님의 학생증과 1화를 묻지 않고 지우면 안 된다
 for(const stage of [undefined,'prologue','dream'])assert.deepEqual(asks({stage},{stage:'card',scenes:[WRAP]}),{ep1:false},stage);
 assert.deepEqual(asks({stage:'dream',scenes:[WRAP]},{stage:'left'}),{ep1:false});
 // 셋째 줄: 계정에 학생증이 있고 1화 전이며, 손님이 1화를 마쳤다. 1화를 마친 사실만 묻는다. 장면 줄이 글자뿐인 옛 기록도 같다
 for(const stage of ['card','left'])for(const scenes of [[WRAP],['s1e01.wrap']])assert.deepEqual(asks({stage,scenes:[{id:'booth',at:1}]},{stage:'card',scenes}),{ep1:true},stage);
 // 넷째 줄: 그 밖에는 묻지 않는다
 assert.equal(asks({stage:'card',scenes:[WRAP]},{stage:'card',scenes:[WRAP]}),null,'계정도 1화를 마쳤다');
 assert.equal(asks({stage:'card'},{stage:'card'}),null,'손님이 1화를 마치지 않았다');
 assert.equal(asks({stage:'dream'},{stage:'dream'}),null,'둘 다 학생증 전이다');
 assert.equal(asks({stage:'card'},null),null,'이 기기에 손님 사본이 없다');
 assert.equal(ask({owner:'guest',guest:{stage:'card',scenes:[WRAP]}}),null,'손님에게는 묻지 않는다');
 // 판별도 같은 표로 묻는다: 주소로 들어와도, 스위치를 끈 판이어도, 2화 칸에서 로그인했어도, 튜터를 골랐어도. 바로가기와 막힌 계정은 가로채지 않는다
 const second={owner:'a',arrival:{stage:'dream'},guest:{stage:'card'}},third={owner:'a',arrival:{stage:'left'},guest:{stage:'card',scenes:[WRAP]}};
 for(const more of [{mode:'auto'},{mode:null},{mode:'force'},{mode:'auto',toEp2:true},{mode:'auto',tutor:true}]){
  assert.deepEqual(d({...second,...more}),{run:true,ask:true});
  assert.deepEqual(d({...third,...more}),{run:true,ask:true,ep1:true});
 }
 for(const more of [{mode:'bypass'},{mode:'auto',blocked:true},{mode:'auto',native:true}])assert.deepEqual(d({...third,...more}),{run:false});
});

test('2화 칸에서 로그인하고 돌아온 탭은 첫 장면 대신 저장된 내 길로 간다: 계정에 1화 마침이 있을 때만',()=>{
 const {seoulDecision:d}=pure,done={stage:'left',scenes:[WRAP]};
 // 묻지 않은 때(지금의 auto)도, 물음에 답한 뒤(resume)도, 스위치를 끈 판도 같다. 서울행을 끝낸 학생증(left)이어도 관문이 아니라 내 길이다
 for(const mode of ['auto','resume',null,'force'])for(const stage of ['card','left'])assert.deepEqual(d({mode,owner:'a',arrival:{...done,stage},toEp2:true}),{run:true,at:'road'},`${mode} ${stage}`);
 assert.deepEqual(d({mode:'auto',owner:'a',arrival:done,tutor:true,toEp2:true}),{run:true,at:'road'},'튜터를 고른 계정도 같다');
 assert.deepEqual(d({mode:'auto',owner:'a',arrival:{...done,team:'rivet',epOpen:{s1e02:1}},toEp2:true}),{run:true,at:'road'},'지원서를 낸 계정도 같다');
 // 1화 마침이 없거나 손님이거나 표시가 없으면 지금 길 그대로다
 assert.deepEqual(d({mode:'auto',owner:'a',arrival:{stage:'left'},toEp2:true}),{run:true,at:'title',fresh:true,keep:true});
 assert.deepEqual(d({mode:'auto',owner:'a',toEp2:true}),{run:true,at:'title',fresh:true});
 assert.deepEqual(d({mode:'auto',guest:done,toEp2:true}),{run:true,at:'title',fresh:true,reset:true});
 assert.deepEqual(d({mode:'auto',owner:'a',arrival:done}),{run:true,at:'title',fresh:true,keep:true});
 assert.deepEqual(d({mode:'resume',owner:'a',arrival:done}),{run:false});
 for(const more of [{mode:'bypass'},{mode:'auto',blocked:true},{mode:'auto',native:true}])assert.deepEqual(d({...more,owner:'a',arrival:done,toEp2:true}),{run:false});
});

test('링크로 들어오면 오프닝을 처음처럼 다시 보인다: 지우는 글자가 오프닝의 SEEN과 같다', () => {
 const seen=read('experiences/brand-opening/opening.mjs').match(/const SEEN='([^']+)'/)?.[1];
 assert.ok(seen,'opening.mjs의 SEEN');
 assert.ok(entrySource.includes(`const OPENING_SEEN='${seen}';`),'seoul-entry.mjs의 OPENING_SEEN');
 assert.match(entrySource,/if\(m==='auto'\)\{try\{rearmed=sessionStorage\.getItem\(OPENING_SEEN\)==='1';sessionStorage\.removeItem\(OPENING_SEEN\);\}catch\{\}\}/);
});

test('다시 보이게 한 타이틀에는 출시 안내 띠를 다시 붙인다: 띠가 먼저 물러났을 때만, 같은 스크립트로', () => {
 // 띠(/assets/launch-notice.js overlay)는 문서가 서자마자 같은 「오프닝 봄」 표시로 이번 로드에 타이틀이 없다고 보고 물러난다
 const notice=read('experiences/launch-notice/launch-notice.js');
 const tag=notice.match(/const TAG = '([^']+)'/)?.[1];
 assert.ok(tag,'launch-notice.js의 TAG');
 assert.match(notice,/SEEN_KEYS = \{ '\.synk-opening': 'synk\.brand-opening\.v1\.seen' \}/,'띠도 같은 표시를 읽는다');
 const shell=read('experiences/synk-world-app/app-shell.mjs').replace(/\r\n/g,'\n');
 assert.match(shell,/if\(withSeoul&&seoul\.beforeTitle\(\)\)reviveLaunchNotice\(\);/,'beforeTitle이 표시를 지웠을 때만');
 const revive=/function reviveLaunchNotice\(\)\{\n[\s\S]*?\n\}\n/.exec(shell)?.[0]??'';
 assert.ok(revive.includes(`if(document.querySelector('${tag}'))return;`),'띠가 이미 있으면 붙이지 않는다');
 assert.ok(revive.includes(`document.querySelector('script[src*="launch-notice.js"][data-mode="overlay"]')`),'쪽에 붙은 overlay 띠 스크립트를 그대로 다시 붙인다');
});

test('알림을 눌러 들어온 탭은 바로가기라 서울행을 띄우지 않는다', () => {
 const shell=read('experiences/synk-world-app/app-shell.mjs');
 assert.match(shell,/dramaPending:\(\)=>dramaRequested\|\|me2Requested\|\|reminderWaiting\(\)/);
 assert.match(shell,/function reminderWaiting\(\)\{try\{const link=JSON\.parse\(sessionStorage\.getItem\(REMINDER_LINK\)/);
});

test('학생 칸: 이상한 값은 그 칸만 없는 것으로 읽는다', () => {
 assert.equal(readArrival(null),null);
 assert.equal(readArrival({version:2}),null);
 const a=readArrival({version:1,stage:'x',dream:'model',name:'  볼로르  ',nameEn:'B'.repeat(99),from:7,call:'형',look:'../x',lights:-1,best:{s1e01:{n:3,t2:true,tr:'y'},'../':{n:1},s2:{n:999}},scenes:[{id:'s1e01.wrap',at:5,lines:3},{id:'<x>',at:5},{id:'a',at:-1}],momAnswer:'z',momAt:'y',extra:1});
 assert.equal(a.stage,'prologue');assert.equal(a.dream,null);assert.equal(a.name,'볼로르');assert.equal(a.nameEn.length,40);assert.equal(a.from,null);assert.equal(a.call,null);assert.equal(a.look,null);assert.equal(a.lights,0);
 assert.deepEqual(a.best,{s1e01:{n:3,t2:true,tr:false}});
 assert.deepEqual(a.scenes,[{id:'s1e01.wrap',at:5,lines:3}]);
 assert.equal(a.momAnswer,null);assert.equal(a.extra,undefined);
 assert.equal(readArrival({version:1,scenes:Array.from({length:300},(_,i)=>({id:'a'+i,at:i}))}).scenes.length,200);
 // 학생증 발급일(11-23): 시각 숫자만 남고, 이상한 값은 없는 것으로 읽는다
 assert.equal(readArrival({version:1,issuedAt:1795400000000}).issuedAt,1795400000000);
 assert.equal(readArrival({version:1,issuedAt:'2026-11-23'}).issuedAt,null);
 assert.equal(readArrival({version:1}).issuedAt,null);
});

test('내 사진 칸: 초대받은 학생에게만 켜고, 주소는 고른 기준 사진만 받는다', () => {
 const {photoView}=pure,url='https://abc.supabase.co/storage/v1/object/sign/me2-media/u/base.jpg?token=t.k-n_1';
 assert.equal(photoView(null),null);   // 답을 못 받음 = 모름(틀은 보이던 사진을 둔다)
 assert.equal(photoView({status:'error'}),null);
 assert.deepEqual(photoView({status:'not_invited'}),{on:false});
 assert.deepEqual(photoView({status:'ok',consent:{given:false},me:{state:'none'}}),{on:true,state:'none',url:null,paused:false});
 assert.deepEqual(photoView({status:'ok',consent:{given:true},me:{state:'developing'}}),{on:true,state:'developing',url:null,paused:false});
 assert.deepEqual(photoView({status:'ok',consent:{given:true},me:{state:'ready',chosen_url:url}}),{on:true,state:'ready',url,paused:false});
 assert.equal(photoView({status:'ok',me:{state:'ready',chosen_url:'javascript:alert(1)'}}).url,null);
 // 새 사진을 고를 차례여도 앞서 고른 사진은 계속 보인다
 assert.deepEqual(photoView({status:'ok',consent:{given:true},me:{state:'choose',chosen_url:url}}),{on:true,state:'choose',url,paused:false});
 assert.deepEqual(photoView({status:'ok',consent:{given:true},me:{state:'choose'}}),{on:true,state:'choose',url:null,paused:false});
 assert.equal(photoView({status:'ok',me:{state:'이상한 값'}}).state,'none');
 // 사진관이 쉬면 동의했고 만든(만드는) 사진이 있을 때만 칸을 둔다 — 새로 맡길 수 없어서다
 assert.deepEqual(photoView({status:'off',consent:{given:false},me:{state:'ready',chosen_url:url}}),{on:false});
 assert.deepEqual(photoView({status:'off',consent:{given:true},me:{state:'none'}}),{on:false});
 assert.deepEqual(photoView({status:'off',consent:{given:true},me:{state:'ready',chosen_url:url}}),{on:true,state:'ready',url,paused:true});
 // 기록에는 「내 사진」 표시만 남는다(사진 · 주소는 넣지 않는다)
 assert.equal(readArrival({version:1,photo:'me',look:'mn_f'}).photo,'me');
 assert.equal(readArrival({version:1,photo:url}).photo,null);
 assert.equal(readArrival({version:1,look:'me'}).look,null);
});

test('내 사진 칸: 손님 · 다른 주인은 서버에 묻지 않고, 사진 판은 서울행 틀 위 맨 윗겹에 연다', () => {
 assert.match(entrySource,/const photoOwner=\(\)=>\{const s=session,who=owner\(\);return s&&who!=='guest'&&who===s\.owner&&me2\?who:null;\};/);
 assert.match(entrySource,/if\(panel\?\.open\)\{close\(\);if\(panel\.open\)panel\.close\(\);\}\r?\n  try\{await me2\.open\(\);\}catch\{\}/);
 assert.match(entrySource,/photo,openPhoto,\r?\n  leave\(\)\{finish\(\);\},/);
 const shell=read('experiences/synk-world-app/app-shell.mjs');
 assert.match(shell,/async function me2Status\(\)\{if\(!me2Allowed\(\)\)return \{status:'not_invited'\};const owner=client\.snapshot\?\.accountId,out=await account\.me2Request\(\{action:'status'\}\);/);
 assert.match(shell,/me2:\{status:\(\)=>me2Status\(\),open:\(\)=>openMe2\(\)\}/);
 const app=read('experiences/seoul-arrival/app.mjs').replace(/\r\n/g,'\n');
 assert.match(app,/function meTile\(\)\{\n  if\(!PHOTO\.on\)return '';/);
 assert.match(app,/rail\.innerHTML=meTile\(\)\+order\.map/);
 assert.match(app,/function saveLook\(lk\)\{save\(lk\?\.mine\?\{look:null,photo:'me'\}:\{look:lk\?lk\.id:null,photo:null\}\);schedulePhoto\(\);\}/);
 assert.match(app,/const lookOf=a=>a\?\.photo==='me'\?ME:a\?\.look\?lookById\(a\.look\):null;/);
 // 틀의 CSP는 사진 저장소 한 곳만 더 연다(와일드카드 · https: 전체를 열지 않는다)
 const csp=read('experiences/seoul-arrival/index.html').match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
 assert.match(csp,/img-src 'self' data: blob: https:\/\/qiwxeddwwnzkwalpsuty\.supabase\.co;/);
 assert.doesNotMatch(csp,/\*|https:(?!\/\/)/);
 assert.match(csp,/connect-src 'self';/);
});

test('누른 뒤 첫 장면: 첫 화면의 필름이 화면 가득 이어지고 옛 무대 사진은 남지 않는다', () => {
 const html=read('experiences/seoul-arrival/index.html').replace(/\r\n/g,'\n'),app=read('experiences/seoul-arrival/app.mjs').replace(/\r\n/g,'\n'),css=read('experiences/seoul-arrival/style.css').replace(/\r\n/g,'\n');
 const csp=html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
 assert.match(csp,/media-src 'self' blob: https:\/\/cdn\.synk\.im;/);
 // 틀은 첫 화면과 같은 첫 장을 쓴다. 입구 그림 · 방 휴대폰 어디에도 옛 무대 사진이 없다
 assert.doesNotMatch(html,/world-title-concert/);
 assert.match(html,/<img src="\.\.\/brand-opening\/assets\/world-title-rivet-poster\.webp" alt="" id="titleImg">/);
 assert.match(html,/<video id="roomFilm"[^>]*\bmuted\b[^>]*\bplaysinline\b/);
 for(const f of ['world-title-rivet-poster.webp','world-title-rivet-still.webp'])assert.ok(fs.existsSync(new URL('../experiences/brand-opening/assets/'+f,import.meta.url)),f);
 for(const f of ['room','room-lit','drama'])assert.match(html,new RegExp(`src="assets/img/${f}\\.webp"`));
 // 필름은 첫 화면이 쓰는 그 파일이다(주소의 앞 열여섯 자가 같다)
 const opening=read('experiences/brand-opening/opening.mjs');
 for(const [,id] of app.matchAll(/'([0-9a-f]{16})\/world-title-rivet/g))assert.ok(opening.includes(id),id);
 assert.equal([...app.matchAll(/'([0-9a-f]{16})\/world-title-rivet/g)].length,2);
 // 움직임 줄이기 · 데이터 절약에는 영상을 틀지 않는다
 assert.match(app,/calm=reduce\|\|net\?\.saveData===true/);
 assert.match(app,/if\(calm\)return;\n    live=true/);
 // 방이 드러나면 다리에 넷이 서는 컷의 첫 장(70번째)부터 달리는 컷이 끝나기 전까지만 되돌려 본다
 const [from,to]=app.match(/const AGAIN=\[([\d.]+),([\d.]+)\]/).slice(1).map(Number);
 assert.ok(from>=70/24&&from<71/24&&to>4.21&&to<5,`${from} ~ ${to}`);
 assert.match(app,/classList\.remove\('film'\);film\.again\(\);/);
 assert.match(html,/<i class="seek" aria-hidden="true"><b id="roomSeek"><\/b><\/i>/);
 // 영상이 막혀 사진으로 물러날 때도 주소를 놓아준다
 assert.match(app,/function fail\(\)\{release\(\);four\(\);\}/);
 // 방을 떠나는 길은 모두 영상을 놓아준다
 assert.equal((app.match(/\$\('#roomStage'\)\.classList\.remove\('on'/g)||[]).length,1);
 assert.match(css,/\.screen-in\.rolling video\{opacity:1\}/);
 assert.doesNotMatch(css,/tflash|\.pulse\{/);
});

function memoryStorage(){const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]??null,get length(){return m.size;}};}
test('생활 기록의 칸: 쓰고 읽고, 옛 칸은 지키고, 옛 판 기록을 거절하지 않는다', () => {
 const storage=memoryStorage();
 const life=createLifeProgress({storage,owner:'guest',now:()=>1000});
 assert.equal(life.arrival(),null);
 life.setArrival({stage:'dream',dream:'idol',name:'민'});
 life.setArrival({from:'베트남'});
 const a=life.arrival();
 assert.equal(a.dream,'idol');assert.equal(a.name,'민');assert.equal(a.from,'베트남');assert.equal(a.updatedAt,1000);
 life.selectTutor('mongle');
 assert.equal(life.selectedTutor(),'mongle');
 assert.equal(life.arrival().dream,'idol');
 const again=createLifeProgress({storage,owner:'guest',now:()=>2000});
 assert.equal(again.arrival().from,'베트남');
 assert.equal(again.selectedTutor(),'mongle');
 // 모양이 망가진 칸이 있어도 기록 전체는 살아 있다
 const key=[...Array(storage.length).keys()].map(i=>storage.key(i)).find(k=>k.startsWith('synk.life-korean.progress.v1'));
 const raw=JSON.parse(storage.getItem(key));raw.arrival={version:9};storage.setItem(key,JSON.stringify(raw));
 const third=createLifeProgress({storage,owner:'guest',now:()=>3000});
 assert.equal(third.arrival(),null);
 assert.equal(third.selectedTutor(),'mongle');
});

// 시즌 1 진도 칸(그룹 합류 설계 4절): 서울행이 무엇을 저장하든 진도 기록 모듈이 적은 칸이 하나도 빠지지 않는다
async function progressed(){
 const m=await import('../experiences/drama/s1/진도기록.mjs');
 let r=readArrival({version:1,stage:'left',dream:'actor',name:'민',call:'언니',scenes:[{id:'s1e01.wrap',at:1}]});
 let n=0;const store={판:()=>n,읽기:()=>r,쓰기:(patch,{판})=>{if(판!==n)return false;r=readArrival({...r,...patch});n++;return true;}};
 for(const [write,...args] of [[m.화열기,'s1e02',{때:10}],[m.지원서내기,{call:'언니'}],[m.화마침,'s1e02',{때:20}]]){const x=m.적기(store,write,...args);assert.equal(x.ok,true,JSON.stringify(x));}
 return {m,rec:{...r,auditionDoor:'actor',door:'idol',memberColor:'lemon',preShoot:0,roomInvite:30,roomScenes:{'s1e05.room':31},
  room:[{쪽:'합류',id:'s1e05-r1',때:31,값:null},{쪽:'매일방',id:'d1',때:40,값:{a:[1,'가']}}],auditions:[{자리:'1급',깨짐:true}]}};
}

test('진도 칸: 칸 이름이 모듈과 같고, 모듈이 적은 값은 읽기와 저장을 거듭해도 그대로다', async () => {
 const {m,rec}=await progressed();
 assert.deepEqual([...PROGRESS_FIELDS].sort(),Object.keys(m.진도칸읽기({})).sort(),'모듈이 칸을 더하면 seoul-record.mjs도 더한다');
 assert.equal(rec.team,'rivet');assert.equal(rec.epOpen.s1e02,10);assert.equal(rec.epDone.s1e02,20);assert.equal(rec.보낼사건.length,1);
 const again=readArrival(JSON.parse(JSON.stringify(readArrival(rec))));
 for(const k of PROGRESS_FIELDS)assert.deepEqual(again[k],rec[k],k);
 assert.deepEqual(m.진도칸읽기(again),m.진도칸읽기(rec));
 // 칸은 사본이라 읽은 값을 고쳐도 원본이 바뀌지 않는다
 again.room.push(1);again.epOpen.x=1;assert.equal(rec.room.length,2);assert.equal(rec.epOpen.x,undefined);
});

test('진도 칸: 꼴이 틀린 칸만 없는 것으로 읽고, 기록이 없던 학생은 빈 칸이다', async () => {
 const {rec}=await progressed();
 const bad={team:7,addr:{},auditionDoor:[],door:'x'.repeat(41),memberColor:null,epOpen:[],epDone:'x',preShoot:'3',roomInvite:-1,roomScenes:null,room:{},ownLine:{},auditions:'[]',보낼사건:{}};
 const empty=readArrival({version:1});
 assert.deepEqual(Object.keys(bad).sort(),[...PROGRESS_FIELDS].sort());
 for(const [k,v] of Object.entries(bad)){
  const a=readArrival({...rec,[k]:v});assert.deepEqual(a[k],empty[k],k);
  for(const other of PROGRESS_FIELDS)if(other!==k)assert.deepEqual(a[other],rec[other],`${k}가 망가져도 ${other}는 남는다`);
 }
});

test('진도 칸: 생활 기록에 서울행 값을 저장하고 다시 열어도 남는다', async () => {
 const {rec}=await progressed(),storage=memoryStorage();
 const life=createLifeProgress({storage,owner:'guest',now:()=>1000});
 life.setArrival(rec);life.setArrival({lights:7});life.setArrival({momAnswer:'ok',momAt:5});life.selectTutor('mongle');
 const a=createLifeProgress({storage,owner:'guest',now:()=>2000}).arrival();
 assert.equal(a.lights,7);for(const k of PROGRESS_FIELDS)assert.deepEqual(a[k],rec[k],k);
});

test('부르는 말 값은 서울행 부스, 진도 기록, 팀 정하기가 같다', async () => {
 const {부르는말}=await import('../experiences/drama/s1/팀정하기.mjs');
 for(const call of 부르는말)assert.equal(readArrival({version:1,call}).call,call);
 const shown=[...app0.matchAll(/'(누나|언니|선배)\|(?:남자가|여자가|누구나)'/g)].map(m=>m[1]);
 assert.deepEqual(shown.sort(),[...부르는말].sort());
});

// 눌러 본 동작은 tests/seoul-arrival-locks-smoke.mjs(브라우저). 여기서는 화면이 잠금을 스스로 셈하지 않고 모듈의 답을 쓰는지 본다
test('잠금: 꿈 바꾸기와 부스는 앞 기록을 진도 모듈에 물어 정한다', async () => {
 const m=await import('../experiences/drama/s1/진도기록.mjs'),{rec}=await progressed();
 const before={...rec,door:null};
 assert.equal(m.꿈바꾸기닫힘(readArrival(before)),false);assert.equal(m.꿈바꾸기닫힘(readArrival(rec)),true);assert.equal(m.꿈바꾸기(readArrival(rec),'actor').ok,false);
 assert.equal(m.부스고정(readArrival(rec)),'언니');assert.equal(m.부스고정(readArrival({version:1,call:'언니'})),null);
 assert.match(app0,/\$\('#changeDream'\)\.onclick=\(\)=>\{if\(꿈바꾸기닫힘\(held\(\)\)\)\{dreamLocked\(\);return;\}/);
 assert.match(app0,/const fixed=부스고정\(held\(\)\);/);assert.match(app0,/if\(!fixed&&부스부르는말\(held\(\),k\)\.ok\)\{save\(\{call:k\}\)/);
 assert.match(app0,/const w=꿈바꾸기\(held\(\),state\.dream\);\n\s*if\(!w\.ok\)/);
 assert.match(fs.readFileSync(new URL('../experiences/seoul-arrival/style.css',import.meta.url),'utf8'),/\.who \.dream-lock\[hidden\]\{display:none\}/);
 // 이야기를 다시 볼 때 거울 앞에서도 붙은 문과 다른 물건은 집히지 않고 같은 안내가 보인다
 assert.match(app0,/if\(꿈바꾸기닫힘\(held\(\)\)&&k!==held\(\)\.door\)\{hint\.textContent=L\(꿈잠김글\);continue;\}\n\s*picks\.forEach\(b=>b\.onclick=null\);\n\s*const D=DREAM\[k\]/);
});

test('그룹 합류 글: 두 꿈의 장면 이름과 안내가 설계와 같고, 내린 낱말이 화면 글에 없다', () => {
 const design=read('docs/WORLD_그룹합류_설계_20261207.md');
 const lines=[...app0.matchAll(/^    line:'([^']+)'/gm)].map(m=>m[1]);assert.equal(lines.length,2);
 for(const line of lines)assert.ok(design.includes(`「${line}」`),line);
 const scenes=[...app0.matchAll(/^    scenes:\[([^\]]+)\]/gm)].map(m=>[...m[1].matchAll(/'([^']+)'/g)].map(x=>x[1]));
 const six=['신인 공개 오디션','2차 오디션','최종 심사','위원장 저녁 자리','일정이 바뀐 날','방송국 인터뷰'];
 assert.deepEqual(scenes,[[...six,'축제 첫 무대 인사'],[...six,'1화 상영 무대 인사']]);
 const code=app0.replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\s*\/\/.*$/gm,'').replace(/\s\/\/ .*$/gm,'');
 for(const [name,text] of [['app.mjs',code],['index.html',read('experiences/seoul-arrival/index.html')],['strings.mjs',read('experiences/seoul-arrival/strings.mjs')]])
  for(const word of ['쇼케이스','영화제','시사회','티저','수민','언제든 바꿀'])assert.ok(!text.includes(word),`${name}: ${word}`);
 const keys=[...scenes.flat(),...lines,'첫 주연 드라마 상영','엔딩 크레딧 맨 위에 내 이름이 오르는 날','촬영하는 날','시즌 2에서 다시 고를 수 있어요','부르는 말 고정','5화 최종 심사에 붙기 전까지 바꿀 수 있어요.',
  ...['그룹 활동 일정','촬영 일정','내 일정'].flatMap(n=>[n,`${n} 보기`,`${n}으로`])];
 for(const lang of ['en','mn'])for(const key of keys)assert.ok(TEXT_TABLES.UI[lang][key],`${lang}: ${key}`);
 for(const lang of ['ko','en','mn'])assert.ok(L('부르는 말 고정',{call:'언니'},lang).includes('<b>언니</b>'),lang);
});

test('시범판 끝 읽기: 실제 글(한 · 영 · 몽)에서 말한 줄을 고른다', async () => {
 const strings=read('experiences/drama/pilot/strings.mjs');
 const forms=[...strings.matchAll(/wrapLines: \(n, m\) => `([^`]+)`/g)].map(m=>m[1]);
 assert.equal(forms.length,3,'한 · 영 · 몽 세 줄');
 for(const form of forms){
  const text=(n,m)=>form.replace('${n}',n).replace('${m}',m);
  assert.equal(spokenOf(text(2,3)),2,form);
  assert.equal(spokenOf(text(3,3)),3,form);
  assert.equal(spokenOf(text(0,3)),0,form);
 }
 assert.equal(spokenOf(''),0);
});

test('시범판 꼬리표 · 표시가 그대로다(바뀌면 끝 읽기를 함께 고친다)', () => {
 const pilot=read('experiences/drama/pilot/pilot.mjs');
 for(const tag of Object.values(STEP_TAGS))assert.ok(pilot.includes(`'${tag}'`),`시범판에 없는 꼬리표: ${tag}`);
 assert.match(read('experiences/drama/pilot/index.html'),/id="epTag"/);
 assert.match(pilot,/h\('ul', \{ class: 'log' \}/);
 assert.match(pilot,/h\('div', \{ class: 'wrap' \}/);
 assert.match(pilot,/class: `tick \$\{on \? 'on' : ''\}`/);
 assert.match(pilot,/class: 'intro'/);
});

test('단계 꼬리표 차례 → 장면 끝 기록', () => {
 const run=(tags)=>{const seen=new Set(['started']);const out=[];let prev=STEP_TAGS.scene;for(const t of tags){out.push(...stepsDone(prev,t,seen));prev=t;}return out;};
 assert.deepEqual(run([STEP_TAGS.take2,STEP_TAGS.transfer,STEP_TAGS.wrap]),[`${EPISODE}.scene`,`${EPISODE}.take2`,`${EPISODE}.transfer`]);
 assert.deepEqual(run([STEP_TAGS.transfer,STEP_TAGS.wrap]),[`${EPISODE}.scene`,`${EPISODE}.transfer`]);
 assert.deepEqual(run([STEP_TAGS.wrap]),[`${EPISODE}.scene`]);
 // 첫 화면 카드에서 바로 새 상황으로 간 길은 장면 끝이 아니다
 const seen=new Set();assert.deepEqual(stepsDone(STEP_TAGS.scene,STEP_TAGS.transfer,seen),[]);
});

test('손님 1화(11-23): 로그인 판 없이 열고, 끝 띠에 체험 끝 안내와 사전예약 단추를 둔다', () => {
 // 1화 앞에서 로그인을 부르지 않는다
 assert.match(entrySource,/function prepareEpisode\(\)\{return \{status:'ok'\};\}/);
 assert.doesNotMatch(entrySource,/signIn\(/);
 // 사전예약 주소: from과 화면 언어(ko · en · mn 밖이면 en)
 const reserveUrl=new Function(`${entrySource.match(/export (function reserveUrl\(lang\)\{[^\n]+\})/)[1]};return reserveUrl;`)();
 for(const lang of ['ko','en','mn'])assert.equal(reserveUrl(lang),`https://synk.im/reserve/?from=world-ep1&lang=${lang}`);
 assert.equal(reserveUrl('vi'),'https://synk.im/reserve/?from=world-ep1&lang=en');
 // 세 언어 글이 다 있다
 for(const key of ['trialEnd','trialMore','reserve','toCrowd'])for(const lang of ['ko','en','mn'])assert.match(entrySource,new RegExp(`\\n ${key}:\\{ko:'[^']+',en:'[^']+',mn:'[^']+'\\}`),`${key} ${lang}`);
 // 손님 띠만 사전예약을 싣고, 새 탭으로 연다(이야기는 이 탭에서 이어진다). 계정 띠는 예전 그대로 단추 하나다.
 const band=entrySource.slice(entrySource.indexOf(' function showBand('),entrySource.indexOf(' let finish='));
 assert.match(band,/guest=!client\(\)\.snapshot/);
 assert.match(band,/<a class="felt-button" href="\$\{escape\(reserveUrl\(lang\)\)\}" target="_blank" rel="noopener">/);
 assert.match(band,/:`<button type="button" class="felt-button">\$\{say\('toCrowd'\)\}<\/button>`/);
 assert.match(read('experiences/synk-world-app/app-shell.css'),/#panel-content:has\(>\.seoul-cta\.is-trial\)>\.game-frame\{flex:1 1 auto;height:auto;min-height:0\}/);
});

test('화면 글: 쓰는 글이 모두 영어 · 몽골어 표에 있다', () => {
 const app=['app.mjs','name-trace.mjs','name-coach.mjs'].map(f=>read('experiences/seoul-arrival/'+f)).join(String.fromCharCode(10)),html=read('experiences/seoul-arrival/index.html');
 const code=app.replace(/\/\*[\s\S]*?\*\//g,'').split('\n').filter(l=>!/^\s*\/\//.test(l)).join('\n');
 const keys=new Set();
 for(const m of code.matchAll(/\bL\('((?:[^'\\]|\\.)+)'/g))keys.add(m[1]);
 for(const m of html.matchAll(/data-l(?:-aria|-html)?="([^"]+)"/g))keys.add(m[1]);
 // 표로 쓰는 글(ROAD · DREAM · 박자 · 힌트)
 for(const m of code.matchAll(/\b(?:t|b|goal|chip|title|goalSub|story|line|goal):'([^']*[가-힣][^']*)'/g))keys.add(m[1]);
 const dropStoryOnly=new Set(['']);
 const missing={en:[],mn:[]};
 for(const lang of ['en','mn'])for(const k of keys){if(dropStoryOnly.has(k))continue;if(!(k in TEXT_TABLES.UI[lang])&&!(k in TEXT_TABLES.STORY[lang]))missing[lang].push(k);}
 assert.deepEqual(missing,{en:[],mn:[]});
 for(const lang of ['en','mn'])assert.deepEqual(Object.keys(TEXT_TABLES.UI.en).filter(k=>!(k in TEXT_TABLES.UI[lang])),[],lang);
 assert.deepEqual(Object.keys(TEXT_TABLES.STORY.en).filter(k=>!(k in TEXT_TABLES.STORY.mn)),[]);
});

test('이야기 줄: 해설 · 대사마다 번역이 있고 이름 든 줄도 맞는다', () => {
 const app=read('experiences/seoul-arrival/app.mjs');
 const lines=new Set();
 for(const m of app.matchAll(/(?:narrate\(r,|say\(r,'[a-z]+',|me\(r,|beatLine\()'([^']+)'/g))lines.add(m[1]);
 assert.ok(lines.size>30,String(lines.size));
 for(const lang of ['en','mn'])for(const line of lines)assert.ok(sub(line,lang),`${lang}: ${line}`);
 for(const lang of ['en','mn']){
  for(const line of ['볼로르 씨! 반가워요.','제 이름은 볼로르예요.','제 이름은 민이에요.','볼로르 씨는 어디서 왔어요?','그럼 어디서 왔어요?','몽골에서 왔어요.','케냐에서 왔어요.','케냐! 멀리서 왔네요.','서하 선배! 잘 부탁해요.','Bolor… 한글로는 어떻게 써요?','Bolor 씨! 반가워요. 한글로 쓰는 건 다음에 같이 해 봐요.','와, 몽골! 여기 봄은 몽골보다 따뜻하죠? 나중에 몽골 이야기 많이 들려줘요.'])assert.ok(sub(line,lang),`${lang}: ${line}`);
 }
 assert.equal(sub('몽골에서 왔어요.','ko'),'');
 assert.equal(L('받침있음',{ch:'민'},'ko'),'‘민’에 받침이 있어서 ‘이에요’를 붙여요.');
});

test('공개 파일에 도구 · 검수자 이름이 없다', () => {
 const dir=path.join(ROOT,'experiences/seoul-arrival');
 const texts=['app.mjs','data.mjs','strings.mjs','style.css','index.html','hangul-strokes.mjs','name-hand.mjs','name-hangul.mjs','name-trace.mjs','name-ink.mjs','name-coach.mjs','fans.mjs','fan-lines.mjs'].map(f=>[f,fs.readFileSync(path.join(dir,f),'utf8')]);
 texts.push(['seoul-entry.mjs',entrySource],['seoul-watch.mjs',read('experiences/synk-world-app/seoul-watch.mjs')]);
 const NAMES=/suno|higgsfield|힉스필드|nano banana|나노바나나|midjourney|gpt[- ]?image|gpt[- ]?이미지|elevenlabs|일레븐|typecast|타입캐스트|mmaudio|seedance|시댄스|kling|gemini|아르곤|fable|페이블|\bsam\b/i;
 for(const [name,text] of texts)assert.equal(NAMES.exec(text)?.[0],undefined,name);
});

test('앱이 부르는 소리 · 그림 파일이 모두 폴더에 있고, 소리마다 출처가 적혀 있다', () => {
 const app=read('experiences/seoul-arrival/app.mjs');
 const names=JSON.parse(app.match(/const AUD=Object\.fromEntries\((\[[^\]]+\])/)[1].replace(/'/g,'"'));
 const dir=path.join(ROOT,'experiences/seoul-arrival/assets/snd');
 for(const name of names)assert.ok(fs.existsSync(path.join(dir,`${name}.mp3`)),name);
 const made=JSON.parse(read('experiences/seoul-arrival/qa/소리출처.json'));
 for(const name of names.filter(n=>/^(amb|sfx)_/.test(n)&&n!=='sfx_imo'))assert.ok(made[name]?.출처,`출처: ${name}`);
});

test('배경 고리 파일의 앞뒤 덧댐을 앱이 같은 값으로 건너 돈다', () => {
 const app=read('experiences/seoul-arrival/app.mjs');
 const pad=Number(app.match(/const AMB_PAD=([\d.]+);/)?.[1]);
 assert.ok(pad>0,'AMB_PAD');
 assert.match(app,/s\.loopStart=AMB_PAD;s\.loopEnd=s\.buffer\.duration-AMB_PAD;/);
 assert.match(app,/s\.start\(0,AMB_PAD\)/);
 const trim=read('experiences/seoul-arrival/qa/소리다듬기.py');
 assert.equal(Number(trim.match(/^PAD = ([\d.]+)$/m)?.[1]),pad,'소리다듬기 PAD');
 const made=JSON.parse(read('experiences/seoul-arrival/qa/소리출처.json'));
 for(const [name,row] of Object.entries(made))if(name.startsWith('amb_'))assert.equal(row.덧댐,pad,name);
});

test('비상업 조건 소리가 앱 폴더에 없다', () => {
 const list=path.join(ROOT,'experiences/seoul-arrival/qa/비상업소리지문.json');
 const banned=new Set(JSON.parse(fs.readFileSync(list,'utf8')).sha256);
 const dir=path.join(ROOT,'experiences/seoul-arrival/assets/snd');
 for(const name of fs.readdirSync(dir)){
  const sha=crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,name))).digest('hex');
  assert.ok(!banned.has(sha),name);
 }
});

test('공개 빌드가 서울행을 싣고 시험 · 설계는 뺀다', () => {
 const build=read('tools/build-world-app-public.mjs');
 assert.match(build,/copyTree\(path\.join\(root,'experiences','seoul-arrival'\),'seoul-arrival',/);
 assert.match(build,/qa\\\/\|/);
 assert.match(build,/'seoul-entry\.mjs','seoul-watch\.mjs','seoul-record\.mjs'/);
 // 진도 기록 모듈: 입구와 서울행이 부르는 주소가 공개 묶음에서 한 자리(drama/s1/)로 모이고, 모듈이 부르는 파일까지 모두 실린다
 const listed=[...build.matchAll(/for\(const name of \[([^\]]+)\]\)copyFile\(path\.join\(root,'experiences\/drama\/s1',name\)/g)].map(m=>[...m[1].matchAll(/'([^']+)'/g)].map(x=>x[1]))[0];
 const need=new Set(),walk=name=>{if(need.has(name))return;need.add(name);for(const m of read('experiences/drama/s1/'+name).matchAll(/^import [^;]*from '\.\/([^']+)'/gm))walk(m[1]);};walk('진도기록.mjs');
 assert.deepEqual([...need].sort(),[...listed].sort());
 assert.ok(build.includes("text=text.replace(from,\"from './drama/s1/\")"));
 assert.equal(entrySource.split("from '../drama/s1/").length,2);
 assert.ok(app0.includes("from '../drama/s1/진도기록.mjs'"));
 const server=read('experiences/synk-world-app/server.mjs');for(const name of listed)assert.ok(server.includes(`'/drama/s1/${name}'`),name);
});

test('재생기는 서울행을 모른다: 서울행이 부모 쪽에서 읽고, 재생기에는 2화 저장 통로를 못 찾았을 때의 내 길 링크 하나만 있다', () => {
 // 줄 주석(장 이름)과 그 링크(../?seoul=road — 셸이 2화 칸에서 로그인한 표시와 같게 읽는다) 하나를 빼면 서울행 낱말이 없다
 const pilot=read('experiences/drama/pilot/pilot.mjs').replace(/^\s*\/\/.*$/gm,'').replace("'../?seoul=road'",'');
 assert.ok(!/seoul|서울행/i.test(pilot));
 assert.ok(!/SYNKSeoulHost/.test(read('experiences/drama/pilot/index.html')));
});

// 내 팬 한마디(팬설계.md §12-3): 문장 원천은 Vellum이고, 공개 묶음에는 도구가 구운 fan-lines.mjs만 실린다. 원천을 고치고 다시 굽지 않으면 여기서 걸린다.
test('내 팬 한마디: 생성 파일이 Vellum 원천에서 다시 구운 것과 같고, 칸 밖이면 null이다', async () => {
 const {buildFanLines,serialize,fanRows,DESTINATION,MAX_LINES,HOLD}=await import('../tools/build-seoul-fan-lines.mjs');
 assert.equal(fs.readFileSync(DESTINATION,'utf8').replace(/\r\n/g,'\n'),serialize(buildFanLines()),'낡음 — node tools/build-seoul-fan-lines.mjs');
 const {spawnSync}=await import('node:child_process');
 const check=spawnSync(process.execPath,['tools/build-seoul-fan-lines.mjs','--check'],{cwd:ROOT,encoding:'utf8'});
 assert.equal(check.status,0,check.stdout+check.stderr);
 const text=read('experiences/seoul-arrival/fan-lines.mjs');
 assert.ok(text.startsWith('// Generated from packages/atlas/src/vellum (scene.lines · scene.step, 말하는 사람 fan). Change the source; run node tools/build-seoul-fan-lines.mjs.'));
 assert.ok(!/^\s*import\b|\bimport\(/m.test(text),'import가 없는 파일');
 const {FAN_LINES,fanLine}=await import('../experiences/seoul-arrival/fan-lines.mjs');
 const {render}=await import('../packages/atlas/src/vellum/index.mjs');
 assert.deepEqual(Object.keys(FAN_LINES),['ko','en','mn']);
 assert.equal(MAX_LINES,10);
 for(const [lang,table] of Object.entries(FAN_LINES)){
  assert.ok(Object.isFrozen(table),lang);
  assert.deepEqual(Object.keys(table),fanRows().map(([key])=>key),lang);
  for(const [key,why] of fanRows()){
   assert.equal(fanLine(lang,why),table[key],`${lang} ${key}`);
   assert.equal(fanLine(lang,why),HOLD[lang]?.[why.code]??render(why,{lang,speaker:'fan'}),`${lang} ${key}: Vellum과 같다`);
  }
 }
 assert.equal(fanLine('ko',{code:'scene.step',slots:{step:'take2',state:'wait'}}),'「한 번 더」는 기다릴게요. 하면 자리 하나가 켜져요.');
 // n은 소리가 들린 대사 줄의 수다(같은 줄을 다시 녹음해도 늘지 않는다). 몽골어가 횟수(удаа) · 낱말(үг N) · 문장(өгүүлбэр)으로 세면 사실과 다르다
 assert.deepEqual(Object.keys(HOLD),[],'따로 두는 글이 없다 — Vellum 원천이 같은 글이다');
 for(let n=1;n<=MAX_LINES;n+=1)assert.doesNotMatch(fanLine('mn',{code:'scene.lines',slots:{n}}),/\d|удаа|өгүүлбэр/,`mn scene.lines ${n}`);
 const mnUi=TEXT_TABLES.UI.mn;
 for(const k of ['말한 줄마다 내 팬이 한 사람씩 자리에 앉아요.','말한 줄마다 내 팬의 불빛이 하나씩 켜져요.','대사 한 줄마다 한 명, 「한 번 더」와 「처음 보는 말」에 한 명씩 와요.'])
  assert.match(mnUi[k],/шинэ хэсгийг хэлэх бүрд/,`${k}: 다시 말한 줄은 세지 않는다`);
 // 객석의 수는 켜진 자리(사람 + 친구) 수라 팬 수로 부른다
 const crowd=/async function crowdScene[\s\S]*?\n\}\n/.exec(read('experiences/seoul-arrival/app.mjs').replace(/\r\n/g,'\n'))?.[0]??'';
 assert.equal((crowd.match(/count\.textContent=[^;]*L\('팬 \{n\}명'/g)||[]).length,2);assert.doesNotMatch(crowd,/말한 줄 \{n\}개/);
 const bad=[
  {code:'scene.lines',slots:{n:0}},{code:'scene.lines',slots:{n:11}},{code:'scene.lines',slots:{n:-1}},{code:'scene.lines',slots:{n:1.5}},
  {code:'scene.lines',slots:{n:'2'}},{code:'scene.lines',slots:{n:[2]}},{code:'scene.lines',slots:{n:2,extra:1}},{code:'scene.lines',slots:{}},{code:'scene.lines'},
  {code:'scene.step',slots:{step:'take3',state:'done'}},{code:'scene.step',slots:{step:'take2',state:'skipped'}},{code:'scene.step',slots:{step:['take2'],state:['done']}},
  {code:'scene.step',slots:{step:'take2',state:'done',extra:1}},{code:'scene.step',slots:{step:'take2'}},{code:'scene.step',slots:{step:'toString',state:'done'}},
  {code:'scene.nope',slots:{n:1}},{code:'toString',slots:{n:1}},{code:'scene.step',slots:Object.assign(Object.create(null),{step:'take2',state:'done'})},null,undefined,
 ];
 for(const lang of ['ko','en','mn'])for(const why of bad){
  assert.equal(fanLine(lang,why),null,`${lang} ${JSON.stringify(why)}`);
  // 1~10 안에서는 Vellum의 칸 검사와 같은 뜻이다(n 11 이상만 생성 범위 밖이라 Vellum은 짓는다)
  if(!(why?.code==='scene.lines'&&why.slots?.n===11))assert.equal(render(why,{lang,speaker:'fan'}),null,`Vellum ${lang} ${JSON.stringify(why)}`);
 }
 const ok={code:'scene.lines',slots:{n:3}};
 for(const lang of ['fr','',null,undefined,'constructor','__proto__','toString'])assert.equal(fanLine(lang,ok),null,`언어 ${lang}`);
 // 공개 파일이다 — 도구 · 검수자 이름이 없다(위 「공개 파일에 도구 · 검수자 이름이 없다」와 같은 잣대)
 assert.equal(/suno|higgsfield|힉스필드|nano banana|나노바나나|midjourney|gpt[- ]?image|gpt[- ]?이미지|elevenlabs|일레븐|typecast|타입캐스트|mmaudio|seedance|시댄스|kling|gemini|아르곤|fable|페이블|opus|카본|\bsam\b/i.exec(text)?.[0],undefined);
});
// 「내 팬」 1차: 누가 무엇을 말하나(팬설계.md 12-2). 모든 조합을 표로 본다 — 첫 판, 다시 한 판, 내 팬 화면(best).
test('내 팬: 말하는 팬과 이유가 설계 12-2 표와 같다',async()=>{
 const {curtainSay,bestSay,faceCount,FANS}=await import('../experiences/seoul-arrival/fans.mjs');
 const {fanLine}=await import('../experiences/seoul-arrival/fan-lines.mjs');
 const tag=list=>list.map(x=>`${x.fan}:${x.why.code==='scene.lines'?'L'+x.why.slots.n:(x.why.slots.step==='take2'?'T':'R')+(x.why.slots.state==='done'?'+':'-')}`).join(' ');
 const B=[false,true];
 // 첫 판: 이번 판 줄 수(1~3)만큼 사람 자리가 말한다. 줄 수 → 단계(한 것 먼저, 같으면 한 번 더 → 처음 보는 말). 0줄이면 아무도
 for(let n=0;n<=3;n++)for(const t2 of B)for(const tr of B){
  const run={n,t2,tr},got=tag(curtainSay({was:null,run,next:run}));
  const steps=[['T',t2],['R',tr]],order=[...steps.filter(s=>s[1]),...steps.filter(s=>!s[1])].map(([k,d])=>k+(d?'+':'-'));
  const want=n?['L'+n,...order].slice(0,n).map((x,i)=>`${i}:${x}`).join(' '):'';
  assert.equal(got,want,`첫 판 ${JSON.stringify(run)}`);
 }
 // 다시 한 판
 const R=(was,run)=>{const next={n:Math.max(was.n,run.n),t2:was.t2||run.t2,tr:was.tr||run.tr};return tag(curtainSay({was,run,next}));};
 assert.equal(R({n:3,t2:true,tr:true},{n:3,t2:true,tr:true}),'','늘어난 것 없음');
 assert.equal(R({n:0,t2:false,tr:false},{n:3,t2:true,tr:true}),'0:L3 1:T+ 2:R+','첫 판이 0줄이면 다음 판도 다시 한 판 — 새 자리 셋');
 assert.equal(R({n:2,t2:false,tr:false},{n:2,t2:true,tr:false}),'0:T+','한 번 더만 새로');
 assert.equal(R({n:1,t2:false,tr:false},{n:2,t2:false,tr:true}),'0:R+ 1:L2','새 자리(1번)가 줄 수, 나머지 자리(0번)가 새 단계');
 assert.equal(R({n:1,t2:false,tr:false},{n:1,t2:true,tr:true}),'0:T+','자리가 모자라면 남은 사실은 말하지 않는다');
 assert.equal(R({n:2,t2:true,tr:true},{n:0,t2:false,tr:false}),'','이번 판 0줄');
 assert.equal(R({n:3,t2:false,tr:false},{n:1,t2:false,tr:false}),'','줄 수가 줄면 말하지 않는다');
 // 내 팬 화면(best)은 첫 판과 같은 차례
 assert.equal(tag(bestSay({n:2,t2:false,tr:true})),'0:L2 1:R+');
 assert.equal(tag(bestSay({n:0,t2:true,tr:true})),'');
 assert.equal(tag(bestSay(null)),'');
 for(const n of [0,1,2,3,5])assert.equal(faceCount({n}),Math.min(3,n));
 // 꿈마다 팬 셋, 이름과 얼굴 네모가 있고 모든 이유에 세 언어 문장이 있다
 for(const d of ['idol','actor']){assert.equal(FANS[d].length,3);for(const f of FANS[d]){assert.ok(f.name&&f.role);assert.equal(f.face.length,3);}}
 for(let n=1;n<=3;n++)for(const t2 of B)for(const tr of B)for(const x of [...curtainSay({was:null,run:{n,t2,tr},next:{n,t2,tr}}),...bestSay({n,t2,tr})])
  for(const lang of ['ko','en','mn'])assert.equal(typeof fanLine(lang,x.why),'string',`${lang} ${JSON.stringify(x.why)}`);
});

test('내 팬: 커튼콜에서 팬이 한 명이면 넘기지 않고 안내 단추를 숨기며, 자판 초점은 「내 길로」로 넘긴다',()=>{
 const app=read('experiences/seoul-arrival/app.mjs').replace(/\r\n/g,'\n');
 const go=/function ccGo\(i,quiet\)\{\n[\s\S]*?\n\}\n/.exec(app)?.[0],next=/function ccNext\(\)\{.*\}\n/.exec(app)?.[0];
 assert.ok(go&&next,'ccGo · ccNext를 앱에서 찾는다');
 const run=(says,{focus=false}={})=>{
  const doc={activeElement:null},els={},el=id=>els[id]??={id,hidden:false,textContent:'',children:[],classList:{add(){},remove(){}},focus(){doc.activeElement=this;}};
  const CC={on:true,says:says.map(x=>({fan:x})),i:-1,run:0,tick:0};
  const api=new Function('$','CC','crowdRun','L','ccSpot','sayLine','SND','crowdLater','reduce','state','document',go+next+'return {ccGo,ccNext};')(el,CC,0,x=>x,()=>{},()=>{},{sfx(){}},()=>{},true,{dream:'idol'},doc);
  if(focus)doc.activeElement=el('#ccHint');
  return {CC,doc,hint:el('#ccHint'),...api};
 };
 const one=run([0],{focus:true});one.ccNext();   // 표지에서 누르면 첫 팬
 assert.equal(one.CC.i,0);assert.equal(one.hint.hidden,true);assert.equal(one.doc.activeElement.id,'#backPath','사라지는 단추의 초점을 넘긴다');
 const tick=one.CC.tick;one.ccNext();assert.equal(one.CC.tick,tick,'한 명이면 다시 그리지 않는다');
 const many=run([0,1,2],{focus:true});
 for(const [i,text] of [[0,'화면을 누르면 다음 팬'],[1,'화면을 누르면 다음 팬'],[2,'화면을 누르면 처음부터'],[0,'화면을 누르면 다음 팬']]){many.ccNext();assert.equal(many.CC.i,i);assert.equal(many.hint.textContent,text);assert.equal(many.hint.hidden,false);}
 assert.equal(many.doc.activeElement.id,'#ccHint','여럿이면 초점을 그대로 둔다');
 const pointer=run([0]);pointer.ccNext();assert.equal(pointer.doc.activeElement,null,'단추에 초점이 없었으면 옮기지 않는다');
});

test('내 팬 화면: 1화를 끝내기 전에는 「1화 시작」, 끝낸 뒤에는 「1화 다시 하기」이고 머리줄이 본문보다 먼저 온다',()=>{
 const app=read('experiences/seoul-arrival/app.mjs').replace(/\r\n/g,'\n');
 const body=/function renderFans\([^)]*\)\{\n[\s\S]*?\n\}\n/.exec(app)?.[0],label=/\{const r=\$\('#fansReplay'\).*?\}\n/.exec(body??'')?.[0];
 assert.ok(label,'단추 글을 정하는 줄을 앱에서 찾는다');
 const set=done=>{const r={dataset:{},textContent:''};new Function('$','episodeDone','L',label)(()=>r,()=>done,x=>x);return r;};
 for(const [done,text] of [[false,'1화 시작'],[true,'1화 다시 하기']]){const r=set(done);assert.equal(r.textContent,text);assert.equal(r.dataset.l,text,'언어를 바꿔도 같은 열쇠로 다시 그린다');}
 const html=read('experiences/seoul-arrival/index.html'),fans=html.slice(html.indexOf('id="s-fans"'));
 assert.ok(fans.indexOf('class="fans-top"')>0&&fans.indexOf('class="fans-top"')<fans.indexOf('id="fansScroll"'),'Tab은 뒤로 단추에서 본문으로 간다');
});

// ── 내 4급 장(docs/오리진/판/261214-LIFE-keep4-home.md) 만들 것 6 · 8: 내 길의 급 이름 · 급 잠금 걷기, 차례로 정하는 「지금 여기」, 「내 4급」 줄, ?keep4=1 ──
const roadOf=src=>{
 const road=/const ROAD=(\[[\s\S]*?\n\]);/.exec(src)?.[1],marks=/function roadMarks\(road\)\{\n[\s\S]*?\n\}\n/.exec(src)?.[0];
 assert.ok(road&&marks,'ROAD와 roadMarks를 앱에서 찾는다');
 return {ROAD:new Function(`return ${road};`)(),roadMarks:new Function(`${marks}return roadMarks;`)()};
};

test('내 길: 급 구분 줄 · 「n급 과정」 · 「n급 승급 오디션」 · 급 잠금 글 · roadGrade가 없다(내 4급 장 만들 것 6)',()=>{
 const {ROAD}=roadOf(app0);
 assert.deepEqual(ROAD.filter(r=>'lv' in r),[],'급 구분 줄이 없다');
 const code=app0.replace(/\/\*[\s\S]*?\*\//g,'').split('\n').filter(l=>!/^\s*\/\//.test(l)).join('\n');
 for(const gone of ['roadGrade','GRADE_DOORS','{n}급 과정','{n}급 승급 오디션','{n}급 오디션에 붙으면 열려요','4급에서 열려요','lv-lock','class="lv"','TOPIK 1','TOPIK 4'])assert.ok(!code.includes(gone),gone);
 assert.ok(!/class="gr"|\.className='gr'/.test(code),'이름 옆 급 표시가 없다');
 for(const lang of ['en','mn'])for(const gone of ['{n}급 과정','{n}급 승급 오디션','{n}급 오디션에 붙으면 열려요','4급에서 열려요'])assert.ok(!(gone in TEXT_TABLES.UI[lang]),`${lang}: ${gone}`);
 const css=read('experiences/seoul-arrival/style.css');
 assert.ok(!/\.lv\b|\.lv-lock|\.gr\b/.test(css),'급 구분 줄 · 급 표시 모양이 없다');
 // 화면 글 표: 새 글 셋은 영어 · 몽골어가 있다
 for(const lang of ['en','mn'])for(const key of ['오디션','8화를 마치면 열려요','내 4급'])assert.ok(TEXT_TABLES.UI[lang][key],`${lang}: ${key}`);
});

test('내 길: 「지금 여기」와 잠김은 배열 위치가 아니라 칸의 차례(1화 칸)로 정한다 — 1화가 지금이고 그 뒤는 오디션까지 모두 잠긴다',()=>{
 const {ROAD,roadMarks}=roadOf(app0);
 const marks=roadMarks(ROAD),now=marks.flatMap((m,i)=>m.now?[i]:[]);
 assert.equal(now.length,1,'지금 칸은 하나');
 assert.match(ROAD[now[0]].t,/^1화 /,'1화가 지금 여기');
 assert.equal(now[0],0,'급 줄을 걷어 1화가 0번이다');
 assert.equal(marks[now[0]].lock,false,'1화는 열려 있다');
 ROAD.forEach((r,i)=>{if(i>now[0])assert.equal(marks[i].lock,true,`${i}번(${r.t||r.goal}) 잠김`);});
 assert.ok(ROAD.filter(r=>r.exam).every((r,i,all)=>marks[ROAD.indexOf(r)].lock),'오디션도 모두 잠김');
 const two=ROAD.findIndex(r=>r.t?.startsWith('2화'));assert.equal(marks[two].now,false,'2화가 지금 여기로 열리지 않는다');assert.equal(marks[two].lock,true);
 // 이웃 입력: 앞에 다른 칸이 끼어도(옛 급 줄 · 꿈 칸) 차례로 센다 · 1화 칸이 없으면 모두 잠그고 지금 칸이 없다 · 빈 길 · 이름이 「11화」인 칸은 1화가 아니다
 const shifted=roadMarks([{lv:'TOPIK 1'},{dream:0,goal:'x'},...ROAD]);
 assert.equal(shifted.findIndex(m=>m.now),2);assert.equal(shifted[0].lock,false);assert.equal(shifted[1].lock,false,'1화 앞 칸은 잠그지 않는다');
 assert.deepEqual(roadMarks([{t:'2화 · x'},{exam:1}]),[{now:false,lock:true},{now:false,lock:true}]);
 assert.deepEqual(roadMarks([]),[]);
 assert.deepEqual(roadMarks([{t:'11화 · 🎤 긴 이름'.repeat(50)},{t:'1화 · 개강 첫날'}]).map(m=>m.now),[false,true]);
 assert.deepEqual(roadMarks([null,{t:''},{t:'1화 · 개강 첫날'}]).map(m=>m.now),[false,false,true]);
});

test('내 길: buildRoad가 roadMarks의 값으로 칸과 오디션을 그리고, 첫 오디션은 잠긴 채 「곧 열려요」다',()=>{
 const build=/function buildRoad\(\)\{\n[\s\S]*?\n\}\n/.exec(app0)?.[0],exam=/function examCard\(r,D,locked\)\{\n[\s\S]*?\n\}\n/.exec(app0)?.[0];
 assert.ok(build&&exam);
 assert.match(build,/marks=roadMarks\(ROAD\)/);assert.match(build,/const \{now,lock\}=marks\[i\];/);
 assert.match(build,/if\(r\.exam\)\{rows\.push\(examCard\(r,D,lock\)\);return;\}/,'오디션 카드는 같은 잠김을 받는다');
 assert.ok(!/i===1|i>1/.test(build),'배열 위치로 정하지 않는다');
 // examCard를 그대로 돌려 본다
 const art=/const DOT_CROP=\{\n[\s\S]*?\n\};\nconst dotArt=.*\n/.exec(app0)?.[0];assert.ok(art);
 const make=dream=>new Function('L','IMG','state','SHOOT_TITLE',`${art}${exam}return {examCard,dotArt};`)(x=>x,{idol:'무대 뒤',idolGoal:'데뷔 무대',actor:'촬영장'},{dream},'촬영하는 날');
 const card=make('idol').examCard;
 const D={scenes:['a','b','c','d','e','f','g']};
 const first=card({dream:0,goal:'자기소개 하기',exam:1},D,true);
 assert.match(first,/class="exam locked"/);assert.match(first,/곧 열려요/,'잠긴 채 곧 열려요');assert.match(first,/<small>오디션<\/small>/,'이야기 장면 이름');
 assert.doesNotMatch(first,/급/,'급 이름이 없다');
 const later=card({dream:1,goal:'일정 맞추기',exam:2},D,true);assert.doesNotMatch(later,/곧 열려요/);assert.doesNotMatch(later,/급/);
 assert.doesNotMatch(card({shoot:true,goal:'경험 말하고 되묻기',exam:3},D,true),/급/);
 // 작은 사진: 꿈 장면 일곱과 촬영하는 날이 저마다 다른 자리를 보이고, 있는 사진을 쓰며, 칸을 다 덮는다
 for(const [dream,from] of [['idol',['데뷔 무대','무대 뒤']],['actor',['촬영장']]]){
  const art=make(dream).dotArt,all=[...Array.from({length:7},(_,i)=>art({dream:i})),art({shoot:true})];
  assert.equal(new Set(all).size,8,dream);
  for(const one of all){const [,url,size]=/^background-image:url\(([^)]+)\);background-size:(\d+)%;background-position:\d+% \d+%$/.exec(one);assert.ok(from.includes(url),one);assert.ok(size>=100,one);}
 }
});

test('내 길: 아이돌의 목표 칸은 새 데뷔 무대 사진이고, 은퇴한 팀의 첫 화면 사진은 어디에도 남지 않는다',()=>{
 assert.match(app0,/idolGoal:A\('debut-stage'\)/);assert.doesNotMatch(app0,/world-title-concert/);
 // 객석 그림을 못 받은 판: 아이돌의 바닥은 파일을 부르지 않고 CSS의 옅은 빛만 둔다(못 받은 그 파일을 다시 부르면 함께 빈다)
 const draw=/function drawCrowd\(before,gain,keep,gap=650\)\{\n[\s\S]*?\n  const c=/.exec(app0)?.[0];
 assert.match(draw,/if\(state\.dream==='idol'\)floor\.removeAttribute\('src'\);else floor\.src=IMG\.actorGoal;/);
 assert.doesNotMatch(draw,/arenaBase|arenaSeats/);
 assert.match(read('experiences/seoul-arrival/style.css'),/body\.no-cine\[data-dream="idol"\] #s-crowd\{background:/);
});

test('1화 끝 객석: 그림 이름은 자리표가 정하고, 사람 사이의 세 친구는 지금 활동하는 노야 · 몽글 · 유주다',async()=>{
 const {THEATER,ARENA}=await import('../experiences/seoul-arrival/data.mjs'),{FANS}=await import('../experiences/seoul-arrival/fans.mjs');
 // 좌표만, 또는 그림만 새 판을 받은 창에서 조각이 엉뚱하게 잘리지 않게 그림 이름을 자리표에 함께 적는다. 그림을 바꾸면 이름도 바꾼다
 assert.match(app0,/theaterBase:A\(THEATER\.base\),theaterSeats:A\(THEATER\.atlas\),arenaBase:A\(ARENA\.base\),arenaSeats:A\(ARENA\.atlas\)/);
 // 자리표가 가리키는 그림이 폴더에 있다. CI의 희소 체크아웃은 객석 그림을 받지 않으므로(폴더에 theater-base가 없으면) 이 PC와 올리기 전 시험에서만 본다. 폴더 나열은 파일을 열지 않는다
 let imgs=new Set();try{imgs=new Set(fs.readdirSync(path.join(ROOT,'experiences/seoul-arrival/assets/img')));}catch{}
 for(const [dream,S,friends,seats] of [['actor',THEATER,[2,4,8],108],['idol',ARENA,[3,5,9],71]]){
  // 이름 끝의 해시는 원고(객석친구바꾸기.py)가 그림 내용에서 낸다. 그림이 바뀌면 이름도 바뀐다
  for(const name of [S.base,S.atlas]){
   assert.match(name,/^(theater|arena)-(base|seats)(-[0-9a-f]{8})?$/,`${dream} 그림 이름`);
   if(imgs.has('theater-base.webp'))assert.ok(imgs.has(`${name}.webp`),`${dream} 자리표의 그림 ${name}.webp가 폴더에 없다`);
  }
  // 자리 차례가 바뀌면 팬의 얼굴과 이름, 예약석까지 함께 어긋난다
  assert.deepEqual(S.friends,friends,`${dream} 친구 자리`);assert.equal(S.seats.length,seats,`${dream} 자리 수`);
  const all=[...S.seats,S.rest];
  for(const q of all){assert.ok(q.length===6&&q.every(Number.isInteger),`${dream} ${q}`);const [x,y,w,h,ax,ay]=q;assert.ok(w>0&&h>0&&x>=0&&y>=0&&x+w<=S.w&&y+h<=S.h,`${dream} 화면 밖 ${q}`);assert.ok(ax>=0&&ay>=0&&ax+w<=1024,`${dream} 조각판 밖 ${q}`);}
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++){const a=all[i],b=all[j];assert.ok(a[4]+a[2]<=b[4]||b[4]+b[2]<=a[4]||a[5]+a[3]<=b[5]||b[5]+b[3]<=a[5],`${dream} 조각 ${i}와 ${j}가 조각판에서 겹친다`);}
  // 말하는 팬 셋의 얼굴은 제 자리 조각 안에 있다
  const people=all.filter((_,i)=>!friends.includes(i));
  FANS[dream].forEach((f,i)=>{const [fx,fy,fs0]=f.face,[x,y,w,h]=people[i],cx=fx+fs0/2,cy=fy+fs0/2;assert.ok(cx>x&&cx<x+w&&cy>y&&cy<y+h,`${f.name} 얼굴이 제 자리 밖이다`);});
 }
 // 퇴역한 두 친구의 이름은 이 앱과 8화 원고에 남지 않는다
 for(const rel of ['experiences/seoul-arrival/app.mjs','experiences/seoul-arrival/fans.mjs','experiences/drama/s1/ep08.mjs'])assert.doesNotMatch(read(rel),/마린|까몽/,rel);
});

test('내 길 목표 칸: 「8화를 마치면 열려요」 아래 「내 4급」 줄은 다리가 keep4를 줄 때만 있고, 눌러도 서울행을 마친 것으로 적지 않는다',()=>{
 const build=/function buildRoad\(\)\{\n[\s\S]*?\n\}\n/.exec(app0)?.[0];
 assert.match(build,/<span class="lock">\$\{LOCK_SVG\}\$\{L\('8화를 마치면 열려요'\)\}<\/span>\$\{keep4Line\(\)\}/);
 const line=/function keep4Line\(\)\{.*\}\n/.exec(app0)?.[0],open=/function openKeep4\(\)\{.*\}\n/.exec(app0)?.[0];
 assert.ok(line&&open);
 assert.ok(!/save\(|stage/.test(open),'stage:left를 쓰지 않는다');
 const make=HOST=>{const calls={save:[],stop:0};const SND={stopAll(){calls.stop++;}};let leaving2=false;
  const api=new Function('HOST','L','SND','save',`let leaving2=false;${line}${open}return {keep4Line,openKeep4,get leaving(){return leaving2;}};`)(HOST,x=>x,SND,p=>calls.save.push(p));return {api,calls};};
 assert.equal(make(null).api.keep4Line(),'','다리가 없는 창');
 assert.equal(make({}).api.keep4Line(),'','막힌 계정(다리가 keep4를 주지 않음)');
 assert.equal(make({keep4:'yes'}).api.keep4Line(),'','함수가 아니면 숨긴다');
 let opened=0;const ok=make({keep4(){opened++;return true;}});
 assert.match(ok.api.keep4Line(),/<button class="keep4-line" id="keep4Line" type="button"><span>내 4급<\/span>/);
 ok.api.openKeep4();ok.api.openKeep4();
 assert.equal(opened,1,'두 번 눌러도 한 번 연다');assert.deepEqual(ok.calls.save,[],'저장하지 않는다');assert.equal(ok.calls.stop,1);
 const refused=make({keep4(){return false;}});refused.api.openKeep4();assert.equal(refused.api.leaving,false,'다리가 거절하면 다시 누를 수 있다');assert.equal(refused.calls.stop,0);
 const thrown=make({keep4(){throw new Error('x');}});thrown.api.openKeep4();assert.equal(thrown.api.leaving,false);
 // 다리(seoul-entry)의 keep4: openKeep4가 있고 막히지 않은 계정에서만 함수다. 열면 finish로 틀을 닫는다(leave와 같은 끝, stage를 쓰지 않음).
 const host=/ function keep4Ready\(\)\{\n[\s\S]*?\n \}\n function openKeep4Now\(\)\{\n[\s\S]*?\n \}\n/.exec(entrySource)?.[0];
 assert.ok(host,'다리의 keep4Ready · openKeep4Now');
 assert.match(entrySource,/get keep4\(\)\{return keep4Ready\(\)\?openKeep4Now:undefined;\}/);
 assert.ok(!/stage/.test(host));
 const bridge=({openKeep4,tutor=()=>({blocked:false})})=>{const seen={finish:0};const f=new Function('openKeep4','tutorStatus','owner','finish',`${host}return {keep4Ready,openKeep4Now};`)(openKeep4,tutor,()=>'acct',()=>seen.finish++);return {...f,seen};};
 assert.equal(bridge({openKeep4:null}).keep4Ready(),false,'셸이 주지 않음');
 assert.equal(bridge({openKeep4:()=>true,tutor:()=>({blocked:true})}).keep4Ready(),false,'튜터 막힘');
 assert.equal(bridge({openKeep4:()=>true,tutor:()=>{throw new Error('x');}}).keep4Ready(),false,'막힘을 못 읽으면 숨긴다');
 assert.equal(bridge({openKeep4:()=>true,tutor:()=>null}).keep4Ready(),true,'상태가 없으면 막히지 않음');
 const b=bridge({openKeep4:()=>undefined});assert.equal(b.openKeep4Now(),true);assert.equal(b.seen.finish,1,'열면 틀을 닫는다');
 const no=bridge({openKeep4:()=>false});assert.equal(no.openKeep4Now(),false);assert.equal(no.seen.finish,0,'셸이 거절하면 틀을 그대로 둔다');
});

test('바로가기 ?keep4=1과 그 탭 표시는 서울행을 건너뛴다(bypass) — ?seoul=1은 그대로 앞선다(내 4급 장 만들 것 8)',()=>{
 const {seoulMode}=pure;
 for(const feature of [true,false]){
  assert.equal(seoulMode({search:'?keep4=1',feature}),'bypass');
  assert.equal(seoulMode({search:'?keep4=1&utm=lab',feature}),'bypass');
  assert.equal(seoulMode({search:'',feature,keep4Pending:true}),'bypass','로그인을 거쳐 쿼리 없이 돌아온 판');
 }
 assert.equal(seoulMode({search:'?seoul=1&keep4=1',feature:true}),'force');
 for(const search of ['?keep4=0','?keep4=','?keep4=1x','?keep4=%EB%82%B4','?keep4=🙂'])assert.equal(seoulMode({search,feature:true}),'auto',search);
 for(const keep4Pending of ['1',1,{},null,undefined])assert.equal(seoulMode({search:'',feature:true,keep4Pending}),'auto',String(keep4Pending));
 assert.equal(seoulMode({search:'?keep4=1&'+'x=가'.repeat(2000),feature:true}),'bypass','아주 긴 주소');
});

test('계정 화면이 옮겨 쓰는 장면 사진 셋은 이 앱의 사진과 같은 파일이다 — 사진을 바꾸면 node tools/check-account-bundles.js --build로 사본도 다시 만든다',()=>{
 const bytes=rel=>fs.readFileSync(path.join(ROOT,rel)),sum=b=>crypto.createHash('sha256').update(b).digest('hex');
 const manifest=read('experiences/synk-account/build-manifest.json');
 for(const id of ['train','gate','idol']){
  const here=sum(bytes(`experiences/seoul-arrival/assets/img/${id}.webp`));
  assert.equal(sum(bytes(`experiences/synk-account/assets/scene-${id}.webp`)),here,id);
  assert.ok(manifest.includes(`"assets/scene-${id}.webp": "${here}"`),`${id} 목록`);
 }
});
