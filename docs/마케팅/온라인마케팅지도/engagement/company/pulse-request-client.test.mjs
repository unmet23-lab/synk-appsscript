import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {normalizeRequestAnswers,REQUEST_SLOTS,REQUEST_KINDS,REQUEST_CHANNELS,REQUEST_PACKAGES} from './pulse-requests.mjs';
import {emptyAnswers,answersFromServer,answersForServer,briefRows,price,SLOTS,KINDS,CHANNELS,PACKAGES,MODEL_LINES,DRAFT_FILES_GONE,WIN,BOLD,VOICES,NOTICES,NOTICE_KINDS,noticeLabel} from './public/pulse-app/request-data.mjs';
import {publicBackend,projectBackend} from './public/pulse-app/request-backend.mjs';
import {roomRail} from './public/pulse-app/film-views.mjs';
import {roomState,roomStage,roomModel,draftModel,deskChecks,deskModel,usesRoom,ROOM_COPY,ROOM_STAGES} from './public/pulse-app/room-view.mjs';
import {CASTING_MODELS,ACTIVE_ROSTER_MODELS} from './public/pulse-app/casting-catalog.mjs';
import {projectView,welcome,dialogContent,picker,headerCrumb,header} from './public/pulse-app/views.mjs';
import {deskView} from './public/pulse-app/desk-view.mjs';
import {deskQueue} from './public/pulse-app/room-view.mjs';

// 화면과 서버가 같은 말을 쓰는지. 어긋나면 자동 저장이 조용히 끊기거나 이어 쓰기에서 답이 사라진다(Fable 설계 검토 P1-3 · P1-4).
const full=()=>({...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],paid:true,package:'s15',slots:{logo:{none:true,files:[]},front:{files:[{id:'a',slot:'front',fileName:'a.png'}]}},size:'355ml',useNote:'뚜껑을 돌려요',pageUrl:'https://example.com/a',driveUrl:'https://example.com/d',audience:'20대',oneThing:'맛이 바뀐다',action:'buy',screenText:'톡',avoid:['갈증 해소'],avoidNote:'경쟁사',facts:'12만 개',notice:'alcohol',noticeText:'경고 문구',win:'impact',bold:'twist',voice:'narration',refs:[{url:'https://youtu.be/x',points:['색감 · 빛'],why:'끝 장면'}],avoidFeel:'홈쇼핑',models:['M07','F12'],modelChoice:'',date:'2026-11-21',dateFree:false,approver:'many',approverName:'대표님',contactName:'김합성',company:'합성 음료',email:'a@pulse-synthetic.test',phone:'010-0000-0000',consent:true,rights:true});

test('the server accepts every field and every choice the page can send',()=>{
  assert.doesNotThrow(()=>normalizeRequestAnswers(answersForServer(emptyAnswers())));
  assert.doesNotThrow(()=>normalizeRequestAnswers(answersForServer(full()),{strict:true}));
  assert.deepEqual(KINDS.map(item=>item.id).sort(),[...REQUEST_KINDS].sort());
  assert.deepEqual(CHANNELS.map(item=>item.id).sort(),[...REQUEST_CHANNELS].sort());
  for(const item of PACKAGES)assert.ok(REQUEST_PACKAGES.includes(item.id),item.id);
  for(const slot of Object.values(SLOTS).flat())assert.ok(REQUEST_SLOTS.includes(slot.id),slot.id);
  for(const model of CASTING_MODELS)assert.ok(MODEL_LINES[model.id],model.id);
});
// 의뢰서 탭(11-13): 화면이 고르게 하는 값은 서버가 받는 ID와 같고, 고른 것은 의뢰서 한 장에 줄로 보인다.
test('request tabs: every new choice the page offers is one the server keeps, and the brief shows what was picked',()=>{
  const sent=answersForServer(emptyAnswers());
  for(const key of ['bold','notice','noticeText','voice'])assert.equal(key in sent,false,key+' is not sent while empty, so a server that does not know it still saves');
  for(const item of WIN)assert.equal(normalizeRequestAnswers({...sent,win:item.id}).win,item.id);
  for(const item of BOLD)assert.equal(normalizeRequestAnswers({...sent,bold:item.id}).bold,item.id);
  for(const item of VOICES)assert.equal(normalizeRequestAnswers({...sent,voice:item.id}).voice,item.id);
  for(const id of [...NOTICES.map(item=>item.id),'none','unsure'])assert.equal(normalizeRequestAnswers({...sent,notice:id}).notice,id);
  for(const kind of KINDS)assert.ok(NOTICE_KINDS[kind.id]?.length,kind.id+' has its own notice chips');
  for(const id of Object.values(NOTICE_KINDS).flat())assert.ok(noticeLabel(id),id);
  for(const [group,slots]of Object.entries(SLOTS))assert.ok(slots.some(slot=>slot.id==='sound'),group+' offers the sound slot');
  const picked={...emptyAnswers(),kind:'beauty',win:'laugh',bold:'twist',notice:'functional-cosmetic',noticeText:'심의필 제2026-0000호',voice:'narration'};
  assert.deepEqual(['win','bold','notice','noticeText','voice'].map(key=>answersForServer(picked)[key]),['laugh','twist','functional-cosmetic','심의필 제2026-0000호','narration']);
  const row=(a,key)=>briefRows(a).find(item=>item.key===key);
  assert.equal(row(picked,'무엇으로').value,'웃음으로 퍼지게');
  assert.equal(row(picked,'얼마나 과감하게').value,'조금 다르게');
  assert.equal(row(picked,'꼭 붙일 표시').value,'기능성 화장품 · 심의필 제2026-0000호');
  assert.equal(row(picked,'목소리').value,'내레이션이 이끌어요');
  assert.equal(row({...picked,notice:'none'},'꼭 붙일 표시').value,'해당 없음','the wording a customer typed earlier is not shown once they say it does not apply');
  assert.equal(row({...picked,notice:'unsure'},'꼭 붙일 표시').value,'잘 모르겠어요 · 저희가 확인해요');
  for(const key of ['얼마나 과감하게','꼭 붙일 표시','목소리']){const empty=row(emptyAnswers(),key);assert.ok(empty.missing&&!empty.value,key+' says what happens when left empty');}
});
// 사진 상품(photo)에는 소리가 없다: 목소리 줄을 만들지 않고, 영상 구성에서 골라 둔 목소리는 보내지 않는다(11-14 화면 최종 검수 2).
test('request tabs: a photo order has no voice — no brief line, nothing sent, and the boldness note drops the two-directions promise',async()=>{
  const film={...emptyAnswers(),package:'s15',voice:'narration',bold:'twist'},photo={...film,package:'photo'};
  assert.ok(briefRows(film).some(row=>row.key==='목소리'));
  assert.equal(briefRows(photo).some(row=>row.key==='목소리'),false);
  assert.equal(answersForServer(film).voice,'narration');
  assert.equal('voice' in answersForServer(photo),false);
  assert.doesNotThrow(()=>normalizeRequestAnswers(answersForServer(photo)));
  assert.ok(BOLD.find(item=>item.id==='twist').photoNote&&!/두 안/.test(BOLD.find(item=>item.id==='twist').photoNote));
  const flow=await readFile(new URL('./public/pulse-app/request-flow.mjs',import.meta.url),'utf8');
  // 3판(12-05, 진단 12-03 「흐름 줄이기」): 의뢰서는 목소리를 아예 묻지 않는다. 방향 두 안을 보신 뒤에 정한다. 옛 초안의 목소리 값만 위 줄처럼 요약과 서버로 간다.
  assert.equal(/voiceBlock|data-do="voice"/.test(flow),false,'no voice question in the form, for photos or films');
  assert.ok(flow.includes("const slots=slotsShown(a).filter(slot=>slot.id!=='sound'||!pkgOf(a)?.photo||filesOf(a,slot.id).length);"),'no sound slot for photos, unless a sound file is already there to see and remove');
  // 걸러 낸 배열은 늘 새 배열이라, 제품 묶음의 크기 칸은 거르기 전 묶음으로 정한다(11-14 다시 검수 P1: 크기 칸이 모든 구성에서 사라졌다).
  // 11-21: 음료 · 화장품은 slotsFor가 칸 이름을 바꾼 새 배열을 돌려준다 — 크기 칸은 배열이 아니라 업종 묶음 이름으로 정한다.
  assert.ok(flow.includes("((KINDS.find(item=>item.id===a.kind)?.group||'product')==='product'?field({bind:'size',"),'the size field still shows for product kinds');
  assert.equal(flow.includes("slots===slotsFor("),false,'never compare a filtered list by identity');
  const css=await readFile(new URL('./public/pulse-app/film.css',import.meta.url),'utf8');
  assert.ok(css.includes('.sx-q[data-step=words] .sx-q-view:has([data-notice-line]:not([hidden]))>.sx-q-cap{display:none}'),'the caption gives way to the notice line on narrow screens');
});
// 11-13 화면 검수 A1의 「목소리 칩 다시 그리기」는 3판(12-05)에서 목소리 질문이 의뢰서에서 빠져 다시 그릴 칩이 없다.
// 「사람 없이」가 사람만 낼 수 있는 목소리를 지우는 것은 옛 초안 값이 남아 있을 수 있어 그대로 지킨다.
test('request tabs: no voice chips are left to redraw, and 「사람 없이」 still clears a voice only a person can give',async()=>{
  const flow=await readFile(new URL('./public/pulse-app/request-flow.mjs',import.meta.url),'utf8');
  const handler=name=>flow.split('\n').find(line=>line.trimStart().startsWith(name+'(el){'))||'';
  assert.equal(flow.includes('redrawVoice'),false);
  assert.match(handler('model'),/a\.modelChoice='';dropPick\(\);swapDetail\(\);/,'picking a model card clears the who-appears chips');
  assert.match(handler('modelchoice'),/if\(a\.modelChoice==='none'&&a\.voice==='model'\)a\.voice='';/,'「사람 없이」 clears a voice only a person can give');
});
test('answers survive leaving and coming back: page, server, page, server',()=>{
  const once=normalizeRequestAnswers(answersForServer(full()));
  const files=[{id:'a',slot:'front',fileName:'a.png',inline:true}];
  const page=answersFromServer(once,files,file=>`/m/${file.id}`);
  assert.equal(page.slots.front.files[0].preview,'/m/a','files come back to their slot');
  assert.equal(page.slots.logo.none,true,'「지금 없어요」 stays');
  assert.equal(page.refs[0].points[0],'색감 · 빛');
  assert.deepEqual(normalizeRequestAnswers(answersForServer(page)),once);
});
test('a fresh draft from the server always has a reference row to write into',()=>{
  const page=answersFromServer(normalizeRequestAnswers({}),[]);
  assert.equal(page.refs.length,1);
  assert.deepEqual(page.refs[0],{url:'',points:[],why:''});
  assert.deepEqual(normalizeRequestAnswers(answersForServer(page)).refs,[]);
});
test('an empty brief still reads, and says what happens to each empty line',()=>{
  const rows=briefRows(emptyAnswers());
  assert.ok(rows.every(row=>row.key&&row.step));
  assert.ok(rows.find(row=>row.key==='연락처').missing);
  const named=briefRows({...emptyAnswers(),email:'a@pulse-synthetic.test'}).find(row=>row.key==='연락처');
  assert.ok(named.missing,'a name is needed too');
});
test('the brief shows what was written instead of files, and every reference that was kept',()=>{
  const row=(answers,key)=>briefRows({...emptyAnswers(),...answers}).find(item=>item.key===key);
  assert.ok(row({},'받은 자료').missing,'nothing yet says so');
  const written=row({kind:'food',pageUrl:'https://example.com/a',driveUrl:'https://example.com/d',useNote:'뚜껑을 돌려요'},'받은 자료');
  assert.equal(written.missing,'','a link or a line is not 「nothing yet」');
  assert.match(written.value,/제품 페이지 · 드라이브 링크 · 쓰는 모습 설명 · 아직 없음: 로고 파일$/,'주소에서 볼 수 있는 사진 칸은 「아직 없음」에서 빠진다');
  assert.match(row({kind:'food',driveUrl:'https://example.com/d'},'받은 자료').value,/아직 없음: 제품 정면 사진/,'주소가 없으면 사진 칸이 남는다');
  assert.match(row({kind:'food',slots:{front:{files:[{id:'a'},{id:'b'}]}}},'받은 자료').value,/^파일 2개 · 아직 없음: /);
  const reference=row({refs:[{url:'',points:['색감 · 빛'],why:''},{url:'https://youtu.be/x',points:[],why:'끝 장면'}]},'참고 광고');
  assert.equal(reference.missing,'');assert.equal(reference.value,'색감 · 빛 / https://youtu.be/x · 끝 장면');
  assert.equal(row({},'참고 광고').missing,'없음');
  assert.equal(price(9.929100000000002),'9.9만원');assert.equal(price(39),'39만원');
  const whys=new Set(['product','wear','app'].map(group=>SLOTS[group].find(slot=>slot.id==='use').why));assert.equal(whys.size,3,'each kind gets its own reason');
});
// 공개 초안이 기한으로 사라졌을 때: 서버는 401을 준다. 글은 새 초안으로 잇고, 파일이 사라진 채 조용히 접수되면 안 된다.
function fakeServer(t,{alive=false}={}){
  const calls=[];let live=alive,serial=0;
  const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
  t.mock.method(globalThis,'fetch',async(path,options={})=>{
    const method=options.method||'GET',body=options.body?JSON.parse(options.body):null;calls.push({path,method,body,csrf:options.headers?.['X-Pulse-CSRF']});
    if(path==='/pulse/api/request')return json(200,{draft:{id:'old',status:'draft',step:'files',csrf:'old',answers:{name:'오미톡'},files:[{id:'f1',slot:'front',fileName:'a.png',inline:true,mimeType:'image/png'}]}});
    if(path==='/pulse/api/request/start'){live=true;serial+=1;return json(201,{draft:{id:'new'+serial,status:'draft',csrf:'new'+serial,answers:{},files:[]}});}
    if(!live)return json(401,{error:'이어 쓸 의뢰서를 찾지 못했어요. 처음부터 시작해 주세요.'});
    if(path==='/pulse/api/request/save')return json(200,{draft:{id:'new'+serial,status:'draft',answers:body.answers,files:[]}});
    if(path==='/pulse/api/request/submit')return json(200,{number:'P-1',at:'t'});
    return json(200,{draft:{}});
  });
  return {calls,expire(){live=false;}};
}
const dropFiles=backend=>{const seen=[];backend.onExpired=()=>{const gone=backend.answers.slots.front?.files?.length||0;if(backend.answers.slots.front)backend.answers.slots.front.files=[];seen.push(gone);return gone;};return seen;};
test('an expired draft moves the words to a new draft and takes the lost files off the page',async t=>{
  const server=fakeServer(t),backend=await publicBackend(),seen=dropFiles(backend);
  await backend.save(backend.answers,'files');
  assert.deepEqual(seen,[1],'the page hears about the lost file');
  assert.deepEqual(backend.answers.slots.front.files,[]);
  assert.deepEqual(server.calls.map(call=>call.path),['/pulse/api/request','/pulse/api/request/save','/pulse/api/request/start','/pulse/api/request/save']);
  assert.equal(server.calls.at(-1).body.answers.name,'오미톡','the words survive');
  assert.equal(server.calls.at(-1).csrf,'new1','the new draft signs the retry');
});
test('sending an expired draft does not quietly drop its files: the words are kept and the customer is told',async t=>{
  const server=fakeServer(t),backend=await publicBackend();dropFiles(backend);
  await assert.rejects(backend.submit(backend.answers),error=>error.message===DRAFT_FILES_GONE&&error.status===401);
  assert.equal(server.calls.filter(call=>call.path==='/pulse/api/request/submit').length,1,'not sent again by itself');
  assert.equal(server.calls.at(-1).path,'/pulse/api/request/save');
  const receipt=await backend.submit(backend.answers);
  assert.equal(receipt.number,'P-1','the second press, knowing, goes through on the new draft');
  assert.equal(server.calls.at(-1).csrf,'new1');
});
test('an expired draft with nothing to lose sends straight through, and removing a file that is already gone is not an error',async t=>{
  const server=fakeServer(t),backend=await publicBackend();backend.onExpired=()=>0;
  assert.equal((await backend.submit(backend.answers)).number,'P-1');
  assert.equal(server.calls.filter(call=>call.path==='/pulse/api/request/submit').length,2);
  server.expire();
  const seen=dropFiles(backend);
  await backend.remove('f1');
  assert.equal(seen.length,1);
});
test('the rail keeps the first draft closed until a round exists and marks only the page that is open',()=>{
  const open=html=>Array.from(html.matchAll(/class="sx-step ([^"]*)" ([^>]*)data-room-go="([^"]+)"/g),match=>({id:match[3],now:match[1].includes('is-now'),disabled:match[2].includes('disabled'),current:match[2].includes('aria-current')}));
  const waiting=open(roomRail({stage:'draft',hasRound:false})).find(item=>item.id==='draft');
  assert.equal(waiting.now,true);assert.equal(waiting.disabled,true,'choosing a model comes first');
  assert.equal(open(roomRail({stage:'draft',hasRound:true})).find(item=>item.id==='draft').disabled,false);
  const films=roomRail({stage:'check',hasRound:false,films:true},{tab:'films'});
  assert.equal(open(films).filter(item=>item.now||item.current).length,0,'no stage claims the page');
  // 2판 ①: 줄 끝 입구(SYNK 작품 · 마케팅 성과 · 인플루언서 광고)는 머리의 「더 보기」 차림으로 옮겼다 — 단계 막대에는 다섯 칸만.
  assert.doesNotMatch(films,/data-room-go="films"|sx-steps-foot/);
});
const request=extra=>({number:'P-1',status:'submitted',answers:{...normalizeRequestAnswers(answersForServer(full())),models:[]},files:[],asks:[],notes:[],rounds:[],...extra});
const project=(r,extra={})=>({id:'p',title:'오미톡',stage:'received',versions:[],studio:{assets:[],scenes:[{id:'s',revision:1,duration:2,description:'벤치 위 캔',narration:'',screenText:'',assetId:null,imageUrl:'https://example.com/c.png'}],request:r,strategy:{data:{}}},...extra});
test('the room says whose turn it is at every step of the promised three checks',()=>{
  const round=(kind,extra={})=>({round:1,kind,oneLine:'한 문장',scenes:[{id:'s',revision:1}],...extra});
  const cases=[
    [request(),'check'],
    [request({asks:[{id:'a',label:'로고',status:'open'}]}),'ask'],
    [request({status:'confirmed'}),'prepare'],
    [request({status:'confirmed',modelProposal:{modelId:'M07',status:'open'}}),'model'],
    [request({status:'confirmed',rounds:[round('script')]}),'script'],
    [request({status:'confirmed',rounds:[round('script',{feedbackAt:'t',changes:1})]}),'revise'],
    [request({status:'confirmed',rounds:[round('script',{approvedAt:'t'})]}),'prepare-images'],
    [request({status:'confirmed',rounds:[round('images')]}),'images'],
    [request({status:'confirmed',approvedAt:'t',rounds:[round('images',{approvedAt:'t'})]}),'make'],
  ];
  for(const [r,want] of cases){
    const state=roomState(project(r));
    assert.equal(state,want);
    assert.ok(ROOM_COPY[state],state);
    assert.ok(ROOM_STAGES.some(stage=>stage.id===roomStage(state)),state);
  }
  assert.equal(usesRoom(project(request())),true);
  assert.equal(usesRoom({studio:{}}),false);
  assert.equal(roomState({stage:'delivered',versions:[]}),'deliver');
  assert.ok(ROOM_STAGES.some(stage=>stage.id===roomStage('deliver')));
});
test('room and draft models read real project data',()=>{
  const r=request({status:'confirmed',modelProposal:{modelId:'M07',status:'open',note:'잘 어울려요'}});
  const room=roomModel(project(r));
  assert.equal(room.state,'model');
  assert.equal(room.proposal.name,'노아');
  assert.equal(room.proposal.note,'잘 어울려요');
  const draft=draftModel(project(request({status:'confirmed',answers:{...r.answers,channels:['youtube']},rounds:[{round:1,kind:'images',oneLine:'한 문장',scenes:[{id:'s',revision:1}]}]})));
  assert.equal(draft.ratio,'16:9');
  assert.equal(draft.cuts[0].src,'https://example.com/c.png');
  const script=draftModel(project(request({status:'confirmed',rounds:[{round:1,kind:'script',oneLine:'한 문장',scenes:[{id:'s',revision:1}]}]})));
  assert.equal(script.cuts[0].src,'','a words-only round shows no picture even when one exists');
});
test('the room lists only what the customer sent, and the draft shows the decided model, never a declined one',()=>{
  const r=request({files:[{id:'mine',slot:'front',fileName:'내 사진.png',inline:true,mimeType:'image/png'},{id:'doc',slot:'etc',fileName:'소개서.pdf',inline:false}]});
  const room=roomModel({...project(r),studio:{...project(r).studio,assets:[{id:'mine',fileName:'내 사진.png',mimeType:'image/png',url:'https://example.com/mine.png'},{id:'scene',fileName:'내부 장면.png',mimeType:'image/png',url:'https://example.com/scene.png'}]}});
  assert.deepEqual(room.files.map(file=>file.src),['https://example.com/mine.png'],'a scene picture staff uploaded stays out');
  assert.deepEqual(room.others,['소개서.pdf']);
  // 12-10: 카탈로그 밖 모델 제안은 빈 카드 대신 「다른 모델을 골라 주세요」 대체 카드다(이름 · 그림 없이).
  assert.deepEqual(roomModel(project(request({status:'confirmed',modelProposal:{modelId:'없는 모델',status:'open'}}))).proposal,{id:'',unavailable:true,name:'',line:'',image:'',note:'',key:'unavailable:',looks:false},'no empty proposal card, an unavailable one');
  const round=[{round:1,kind:'script',oneLine:'한 문장',scenes:[{id:'s',revision:1}]}],answers={...request().answers,models:[]};
  const draft=(extra,strategy={})=>{const p=project(request({status:'confirmed',answers,rounds:round,...extra}));return draftModel({...p,studio:{...p.studio,strategy:{data:strategy}}}).model?.id||null;};
  assert.equal(draft({modelProposal:{modelId:'M07',status:'declined'}}),null,'a declined model is not shown');
  assert.equal(draft({modelProposal:{modelId:'M07',status:'accepted'}}),'M07');
  assert.equal(draft({modelProposal:{modelId:'M07',status:'accepted'}},{castingSelection:{modelId:'F13'}}),'F13','what the production plan says wins');
  assert.equal(draft({answers:{...answers,models:['M11']}}),'M11');
});
test('the desk flags what staff must look at, and retired requests still open',()=>{
  const checks=deskChecks(project(request({answers:{...request().answers,kind:'food',screenText:'11월 출시',oneThing:'갈증 해소 최고',avoid:['갈증 해소']}})));
  assert.ok(checks.some(item=>item.label.includes('제품 정면')&&!item.ok));
  assert.ok(checks.some(item=>item.label.includes('모델을 제안')));
  assert.ok(checks.some(item=>item.label.includes('사실 확인')));
  const two=request({answers:{...request().answers,kind:'food',screenText:'다섯 가지 맛, 톡.\n11월 편의점 출시'}});
  assert.match(deskChecks(project(two)).find(item=>item.label.includes('사실 확인')).note,/11월 편의점 출시/,'the line that needs checking, not the first line');
  const asked=deskChecks(project({...two,asks:[{id:'a',label:'11월 편의점 출시가 확정인가요?',status:'answered',answer:'네, 확정이에요'}]})).find(item=>item.label.includes('사실'));
  assert.equal(asked.ok,true);assert.match(asked.note,/네, 확정이에요/);
  assert.equal(deskModel(project(request())).brief.find(([key])=>key==='믿게 할 사실')[1],'12만 개');
  assert.equal(deskModel(project(request({answers:{...request().answers,facts:''}}))).brief.find(([key])=>key==='믿게 할 사실')[1],'없음');
  assert.ok(checks.some(item=>item.label.includes('피할 말')));
  assert.ok(checks.some(item=>item.label.includes('여러 명')));
  const retired=deskModel(project({schemaVersion:1,number:'P-1',status:'retired',answers:{},files:[],asks:[],notes:[],rounds:[]}));
  assert.equal(retired.status,'retired');
});
test('customer screens never name a tool, and the internal desk stays out of their bundle',async()=>{
  for(const name of ['request-flow.mjs','request-data.mjs','request-backend.mjs','film-views.mjs','film-home.mjs','film-review.mjs','room-view.mjs','demo-film.mjs','motion.mjs']){
    const source=await readFile(new URL('./public/pulse-app/'+name,import.meta.url),'utf8');
    assert.doesNotMatch(source,/Claude|Fable|Seedance|Higgsfield|Gemini|GPT|Kling|Sora/,name);
    assert.doesNotMatch(source,/desk-view/,name);
  }
  // 고객 입구 파일: 도구 이름이 없고, 내부 확인 화면은 직원이 열 때 부르는 길만 있다.
  for(const name of ['index.html','app.mjs','views.mjs']){
    const source=await readFile(new URL('./public/pulse-app/'+name,import.meta.url),'utf8');
    assert.doesNotMatch(source,/Claude|Fable|Seedance|Higgsfield|Gemini|GPT|Kling|Sora/,name);
    assert.doesNotMatch(source,/^\s*import\s[^(]*desk-view/m,name);assert.doesNotMatch(source,/<script[^>]*desk-view/,name);
  }
  assert.match(await readFile(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8'),/if\(s\.mode!=='staff'\|\|s\.tab!=='desk'[^\n]*import\('\.\/desk-view\.mjs'\)/,'the desk loads only for staff, only when opened');
  assert.doesNotMatch(await readFile(new URL('./public/pulse-app/sw.js',import.meta.url),'utf8'),/desk-view/,'customer devices do not cache the desk');
  assert.doesNotMatch(await readFile(new URL('./public/pulse-app/desk-view.mjs',import.meta.url),'utf8'),/Claude|Fable|Seedance|Higgsfield|Gemini|GPT|Kling|Sora/,'public file');
});
globalThis.location??={origin:'https://workspace.synk.im'};
const roomState2=(r,extra={})=>({mode:'customer',tab:'overview',live:{},project:project(r,extra)});
test('a customer with a request gets the new room; the review and delivery tabs keep working inside its rail',()=>{
  const r=request({status:'submitted'});
  const room=projectView(roomState2(r));
  assert.match(room,/^<div class="sx-room" data-state="check" data-room-a>/);
  assert.doesNotMatch(room,/sx-room-bar/,'the app header is already on top');
  assert.match(room,/의뢰서를 잘 받았어요/);
  const script=request({status:'confirmed',rounds:[{round:1,kind:'script',oneLine:'한 문장',scenes:[{id:'s',revision:1}]}]});
  const draft=projectView({...roomState2(script),tab:'draft'});
  assert.match(draft,/^<div class="sx-room sx-draft is-script" data-room-a data-draft data-state="script"/,'2판 ③: the first draft is the room too');
  assert.doesNotMatch(draft,/ONE LINE|ROUND|CUTS|CUT \d/,'the words a customer reads are Korean');assert.match(draft.match(/<p class="sx-small sx-cut-facts">([\s\S]*?)<\/p>/)[1].replace(/<[^>]+>/g,''),/^1컷 · [\d.]+초 · 1판$/);assert.match(draft,/광고가 남길 한 문장/);
  assert.match(draft,/id="room-journal" data-journal data-place="drawer"/,'what was said with the manager is the drawer the head opens');
  assert.match(projectView({...roomState2(script),tab:'draft',error:'그사이 새 소식이 생겼어요',conflict:true}),/role="alert"[\s\S]*data-action="refresh"/,'a conflict on the draft can be refreshed from the draft');
  // 판 3: 영상이 오기 전 review 탭(옛 링크 · 알림)은 고객 방으로. 판 3b: 묻기는 화면이 아니라 일지 — 옛 contact 탭은 방(일지가 있는 곳). 단계 줄은 앱 머리에 한 번.
  const legacy=projectView({...roomState2(script),tab:'review'});
  assert.match(legacy,/^<div class="sx-room" data-state="script" data-room-a>/,'before any video the review tab is the room');
  assert.doesNotMatch(legacy,/class="sx-steps/,'no step line inside the screen');
  const asking=projectView({...roomState2(request({status:'submitted'})),tab:'contact'});
  assert.match(asking,/^<div class="sx-room" data-state="check" data-room-a>/);assert.equal(asking.split('data-form="support"').length-1,1);assert.match(asking,/담당자와 나눈 말/);
  assert.doesNotMatch(asking,/의견은 모아서 한 번에 보내요/,'before any preview there is no such box');assert.match(asking,/담당자에게 물어보세요/);assert.equal(asking.split('후속 문의').length,1);
  const head=headerCrumb(roomState2(r)),actions=header({...roomState2(r),desktopApp:false});
  assert.match(head,/<nav class="sx-steps sx-head-steps" aria-label="단계"><div class="sx-steps-run">/,'on a phone the steps scroll in the head');
  assert.match(head,/data-room-go="room"/,'the project name leads back to the room');
  assert.equal(head.split('class="sx-step ').length-1,5,'five steps, drawn once');assert.doesNotMatch(room,/class="sx-step |class="leader"/);
  assert.equal(actions.split('data-room-do="journal"').length-1,1,'the way to ask stays outside the steps, once');
  assert.doesNotMatch(asking,/class="sx-steps/);
  assert.doesNotMatch(legacy,/class="rail"/);
  assert.doesNotMatch(legacy,/next-decision/,'the room says what to do, not the old next-step card');
  assert.doesNotMatch(legacy,/production-scope/);
  assert.doesNotMatch(projectView({...roomState2(script),tab:'strategy'}),/data-form="strategy"/,'the long form stays closed unless staff asked for a check');
  assert.doesNotMatch(projectView({mode:'customer',tab:'overview',live:{},project:{id:'old',title:'옛',stage:'review',versions:[{id:'v',kind:'preview'}],messages:[],studio:{scenes:[],concepts:[],references:[],assets:[],comments:[],sceneReviews:[]}}}),/^<div class="sx-room" data-state=/,'old projects keep their own overview');
});
test('the room asks only what is open and offers the extra work staff requested',()=>{
  const r=request({asks:[{id:'a',label:'로고 파일',why:'끝 화면에 얹어요',status:'open'},{id:'b',label:'받은 것',status:'answered',answer:'네'}]});
  const html=projectView(roomState2(r));
  assert.match(html,/data-form="ask" data-id="a"/);assert.match(html,/끝 화면에 얹어요/);assert.match(html,/<span class="sx-nw">「받은<\/span> <span class="sx-nw">것」에<\/span> 답했어요/,'an answered ask is a line in the journal');
  const model=projectView(roomState2(request({modelProposal:{modelId:'M07',status:'open',note:'잘 어울려요'}})));
  assert.match(model,/이 모델로 갈까요/);assert.match(model,/data-room-do="model-accept"/);assert.match(model,/data-hall-key="models:M07:[^"]*"/);assert.match(model,/data-hall-id="F08"/);assert.match(model,/data-hall-id="IP01"/);assert.doesNotMatch(model,/data-hall-id="(?:F0[1-7]|M0[12456])"/,'the twelve old stock models removed on 12-09');assert.match(model,/영상 전 확인/);
  const kickoff=projectView(roomState2(request(),{kickoff:{enabled:true,status:'waiting'}}));
  // 판 3: 준비 자료 · 바뀐 내용 · 납품 규격은 탭을 옮기지 않고 방 아래 준비 칸으로.
  assert.match(kickoff,/제작 전에 준비할 자료가 있어요/);assert.match(kickoff,/data-room-do="paper" data-paper="kickoff"/);assert.doesNotMatch(kickoff,/data-tab="strategy"/);
  const written=projectView(roomState2(null,{requestFlow:true}));
  assert.match(written,/의뢰서를 써 주세요/);assert.match(written,/data-room-go="write"/);
});
test('the desk shows staff what to do at each stage and never reaches the customer bundle',()=>{
  const model=base=>({id:'p',number:'P-1',at:'오늘',title:'오미톡',contact:'',brief:[],files:[],attachments:[],checks:[],note:null,asks:[],rounds:[],modelProposal:null,queue:[],canEdit:true,...base});
  assert.match(deskView(model({confirmed:false}),{bar:false}),/data-action="desk-confirm"/);
  const confirmed=deskView(model({confirmed:true,needsModel:true}),{bar:false});
  assert.match(confirmed,/data-action="desk-send"/);assert.match(confirmed,/data-action="desk-propose"/);assert.match(confirmed,/data-tab="storyboard"/);
  assert.doesNotMatch(deskView(model({confirmed:true,rounds:[{round:1,kind:'images',approvedAt:'t'}]}),{bar:false}),/data-action="desk-send"/,'nothing to send after the pictures are approved');
  assert.match(deskView(model({canEdit:false,confirmed:false}),{bar:false}),/보기만 할 수 있어요/);
  // 판 4: 결제 줄은 결제 상태를 아는 서버(paymentFlow)에서만 — 화면 묶음이 서버보다 먼저 나가도 옛 서버에 없는 동작 단추를 띄우지 않는다.
  assert.doesNotMatch(deskView(model({confirmed:true}),{bar:false}),/desk-pay|<h2>결제<\/h2>/,'no payment row on a server without the payment flow');
  const paying=deskView(model({confirmed:true,paymentFlow:true,payWaiting:true}),{bar:false});
  assert.match(paying,/<h2>결제<\/h2>/);assert.match(paying,/data-action="desk-pay-request"/);assert.match(paying,/손님 화면에 결제 차례가 떠 있어요/);
  assert.match(deskView(model({confirmed:true,paymentFlow:true}),{bar:false}),/결제 안내 전 · 손님이 글 콘티\(사진은 첫 장\)를 승인하면 결제 안내가 떠요/);
  const staff={mode:'staff',tab:'desk',live:{},canEdit:true,workspace:{projects:[]},project:project(request())};
  assert.match(projectView(staff),/의뢰서를 불러오고 있어요/,'the module loads only when opened');
  assert.match(projectView({...staff,deskView}),/^<div class="desk">/);
  const queue=deskQueue([project(request({submittedAt:'2026-11-04T00:00:00.000Z'})),project(request({status:'retired'})),{...project(request()),stage:'delivered'}]);
  assert.equal(queue.length,1);assert.equal(queue[0].state,'새 의뢰');assert.equal(queue[0].tone,'is-new');
  assert.match(picker({workspace:{canWrite:true,projects:[project(request())]}}),/새 의뢰/);
  assert.match(headerCrumb({project:project(request())}),/crumb-no/);
});
test('staff and customer dialogs for the request flow are complete',()=>{
  // 12-08 3축 개편 · 12-15 2팀 + 솔로 2인: 고객의 「다른 모델로 바꾸기」는 아이돌 8명 · 전속 솔로 모델 2명 + 오리지널 캐릭터 6종(16)만 — 예전 일반 모델과 퇴역한 여섯 명은 내놓지 않는다.
  assert.match(dialogContent('recast'),/data-form="recast"/);assert.equal(dialogContent('recast').split('name="modelId"').length-1,ACTIVE_ROSTER_MODELS.length);assert.equal(ACTIVE_ROSTER_MODELS.length,16);
  for(const id of ['F09','F10','F11','F15','M09','M10',...['M01','M02','M04','M05','M06','F01','F02','F03','F04','F05','F06','F07']])assert.doesNotMatch(dialogContent('recast'),new RegExp(`value="${id}"`),id);
  assert.match(dialogContent('desk-ask',{suggested:'로고 파일'}),/로고 파일/);
  const propose=dialogContent('desk-propose',{kind:'food',modelId:'M07'});assert.match(propose,/value="M07" selected/);assert.match(propose,/이 업종에 맞음/);
  assert.match(dialogContent('desk-send',{count:2,kind:'images',oneLine:'한 문장'}),/data-form="desk-send"/);
  // 판 4: 「그림은 두고 글 콘티 판으로」는 결제 흐름 서버에서만(옛 서버는 kind 칸을 거절한다). 결제 전에는 글 콘티 판으로만, 결제 뒤에는 고를 수 있다.
  const oldServer=dialogContent('desk-send',{count:2,kind:'images',oneLine:'한 문장',paid:true});
  assert.doesNotMatch(oldServer,/name="asScript"/);assert.match(oldServer,/고객이 확인하면 제작 단계로 넘어가요/);
  const unpaid=dialogContent('desk-send',{count:2,kind:'images',oneLine:'한 문장',flow:true,paid:false});
  assert.match(unpaid,/<label class="desk-check"><input type="checkbox" name="asScript" value="1" checked disabled><span>그림은 두고 글 콘티 판으로 보내기 · 결제 확인 전<\/span><\/label><input type="hidden" name="asScript" value="1">/);
  const paid=dialogContent('desk-send',{count:2,kind:'images',oneLine:'한 문장',flow:true,paid:true});
  assert.match(paid,/<input type="checkbox" name="asScript" value="1" ><span>그림은 두고 글 콘티 판으로 보내기<\/span>/);assert.doesNotMatch(paid,/type="hidden" name="asScript"/);
  const empty=dialogContent('desk-send',{count:0,kind:'script'});
  assert.doesNotMatch(empty,/data-form="desk-send"/,'no form until scenes are visible to the customer');
  assert.doesNotMatch(empty,/보낼까요|0컷/,'no question about sending nothing');assert.match(empty,/아직 보낼 장면이 없어요/);
});
// 의뢰서 탭 후속 셋(11-14): 고객 방 요약 · 방향 제안 · 1차안 보내기가 새 세 답을 제자리에서 읽는다.
test('the room summary keeps its eight lines for date and approver, the three new answers stay on the full sheet',()=>{
  // 앞쪽 칸을 비운 손님: 새 세 줄이 요약에 들면 「받고 싶은 날」 · 「최종 확인」이 여덟 줄 밖으로 밀린다
  const sparse={...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'s15',win:'laugh',bold:'twist',notice:'alcohol',noticeText:'지나친 음주는 건강에 해롭습니다',voice:'narration',modelChoice:'ask',date:'2026-12-01',approver:'one',contactName:'김담당',email:'a@example.com'};
  const sheet=briefRows(sparse).filter(row=>!row.missing).map(row=>row.key);
  for(const key of ['꼭 붙일 표시','얼마나 과감하게','목소리'])assert.ok(sheet.includes(key),`${key} stays on the full request sheet`);
  const keys=roomModel(project(request({answers:{...sparse,models:[]},submittedAt:'2026-11-14T00:00:00.000Z'}))).brief.map(([key])=>key);
  for(const key of ['꼭 붙일 표시','얼마나 과감하게','목소리'])assert.ok(!keys.includes(key),`${key} is not in the room summary`);
  for(const key of ['받고 싶은 날','최종 확인'])assert.ok(keys.includes(key),`${key} is back in the room summary: ${keys.join(' / ')}`);
  assert.ok(keys.length<=9,'eight request lines plus the delivery day');
});
test('staff dialogs show what the customer picked where it is used: boldness on the direction proposal, required notice on the first draft',()=>{
  const direction=bold=>dialogContent('desk-direction',{options:[],round:1,modelId:'',price:390000,dueDate:'2026-11-20',revisions:2,noModel:true,models:[],assets:[],bold});
  assert.match(direction('safe'),/손님이 「정석대로」를 골랐어요\. 두 안 모두 이 업종 광고가 익숙하게 쓰는 장면 안에서 잡아요\./);
  assert.match(direction('twist'),/손님이 「조금 다르게」를 골랐어요\. 한 안은 정석대로, 한 안은 같은 업종 광고가 잘 하지 않는 장면을 하나 넣은 안으로 잡아요\./);
  assert.match(direction('wild'),/손님이 「확 다르게」를 골랐어요\. 두 안 모두 말이 안 되는 설정까지 가 본 쪽으로 잡아요\./);
  for(const id of ['safe','twist','wild'])assert.match(direction(id),/무엇을 고르든 제품 사실과 피할 말은 지켜요\./);
  for(const none of ['',undefined,'loud'])assert.doesNotMatch(direction(none),/desk-guide/,'no guide line when the customer left it to us');
  // 의뢰서가 손님에게 한 약속과 같은 말이다(조금 다르게 = 하나는 정석으로 함께)
  assert.match(BOLD.find(item=>item.id==='twist').note,/방향 두 안 가운데 하나는 정석으로 함께 보내 드려요/);
  const send=extra=>dialogContent('desk-send',{count:2,kind:'images',oneLine:'한 문장',...extra});
  const on=send({notice:'alcohol',noticeText:'지나친 음주는 <b>건강</b>에 해롭습니다'});
  // 손님이 적은 글은 누구의 글인지 밝힌다 — 확인이 끝난 문구로 읽히면 안 된다
  assert.match(on,/꼭 붙일 표시가 있는 의뢰예요\(주류\)\. 손님이 의뢰서에 적은 고지 문구나 심의 번호는 「지나친 음주는 &lt;b&gt;건강&lt;\/b&gt;에 해롭습니다」예요\. 손님이 적은 그대로라 맞는 문구인지 확인이 필요해요\. 의뢰서에서 들어갈 문구와 자리를 미리 넣어 보여 드리기로 했어요\. 장면에 문구가 나오는 자리와 때가 들어 있는지 보고 보내요\./);
  assert.ok(on.indexOf('desk-guide')<on.indexOf('data-form="desk-send"'),'the notice line comes before the form');
  assert.match(send({notice:'kids'}),/꼭 붙일 표시가 있는 의뢰예요\(어린이 제품\)\. 의뢰서에서 들어갈 문구와 자리를 미리 넣어 보여 드리기로 했어요\./);
  assert.doesNotMatch(send({notice:'kids'}),/손님이 의뢰서에 적은/,'no quoted line when the customer wrote nothing');
  // 사진 상품에는 문구가 나오는 「때」가 없다
  const photo=send({photo:true,notice:'alcohol'});
  assert.match(photo,/사진에 문구가 들어갈 자리가 잡혀 있는지 보고 보내요\./);assert.doesNotMatch(photo,/자리와 때/);
  // 「잘 모르겠어요」와 비운 칸은 의뢰서가 둘 다 「저희가 확인해요」라고 보인다 — 보내기 창도 둘 다 확인 줄을 띄운다
  assert.match(send({notice:'unsure'}),/손님이 꼭 붙일 표시가 있는 업종인지 모르겠다고 했어요\. 의뢰서에서 저희가 확인하기로 했어요\. 표시가 필요한 업종인지 확인한 뒤에 보내요\./);
  assert.match(send({notice:''}),/꼭 붙일 표시 칸이 비어 있는 의뢰예요\. 의뢰서에서 비운 칸은 저희가 확인하기로 했어요\. 표시가 필요한 업종인지 확인한 뒤에 보내요\./);
  // 손님 글은 무엇으로 끝날지 모른다 — 받침이 있으면 「이에요」, 없으면 「예요」
  for(const [text,tail] of [['질병의 예방 및 치료를 위한 의약품이 아님','이에요'],['2026-심의-0001','이에요'],['심의필 제2026-0002호','예요'],['지나친 음주는 건강에 해롭습니다.','예요']])assert.ok(send({notice:'health-food',noticeText:text}).includes(`심의 번호는 「${text}」${tail}. 손님이 적은 그대로라`),`${text} → ${tail}`);
  assert.equal(briefRows(emptyAnswers()).find(row=>row.key==='꼭 붙일 표시').missing,'저희가 확인해요','the request sheet makes that promise for a blank answer');
  for(const none of [{},{notice:'none'},{notice:'주류'}])assert.doesNotMatch(send(none),/desk-guide/,'no notice line for none, unknown values, or a project without a request');
  for(const id of NOTICES.map(item=>item.id))assert.ok(send({notice:id}).includes(`의뢰예요(${noticeLabel(id)})`),`${id} shows its label`);
});
test('the app hands the customer answers to the two staff dialogs (boldness to the direction proposal, required notice to the first draft)',async()=>{
  // 이 값이 빠지면 창은 안내 줄 없이 조용히 그려진다 — 창을 여는 줄에 실려 있는지 원문으로 본다
  const app=await readFile(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8');
  const line=action=>app.split(/\r?\n/).find(row=>row.includes(`if(action==='${action}')`))||'';
  assert.match(line('desk-direction'),/a=r\.answers\|\|\{\}/);
  assert.ok(line('desk-direction').includes("openDialog('desk-direction',{...trOf(),bold:a.bold||'',"),'the direction dialog gets the boldness answer');
  assert.ok(line('desk-send').includes("...(st.request?.answers?{notice:st.request.answers.notice||'',noticeText:st.request.answers.noticeText||''}:{})});return;}"),'the send dialog gets the notice answers, and nothing when the project has no request');
});

// 화면 최종 검수(pulse-roster3axis-fe-20261208) F2 · F5: mountRequestFlow를 최소 DOM 대역으로 실제로 돌린다(외부 패키지 없음).
function flowNode(extra={}){
  const listeners=new Map(),attrs=new Map(),classes=new Set();
  const node={dataset:{},style:{setProperty(){},removeProperty(){}},hidden:false,open:false,innerHTML:'',textContent:'',value:'',offsetHeight:0,clientHeight:0,scrollTop:0,children:[],
    classList:{add:(...a)=>a.forEach(c=>classes.add(c)),remove:(...a)=>a.forEach(c=>classes.delete(c)),toggle:(c,on)=>on===undefined?(classes.has(c)?classes.delete(c):classes.add(c)):on?classes.add(c):classes.delete(c),contains:c=>classes.has(c)},
    setAttribute(k,v){attrs.set(k,String(v));},getAttribute(k){return attrs.has(k)?attrs.get(k):null;},removeAttribute(k){attrs.delete(k);},hasAttribute(k){return attrs.has(k);},toggleAttribute(){},
    addEventListener(type,fn){(listeners.get(type)||listeners.set(type,[]).get(type)).push(fn);},removeEventListener(type,fn){const list=listeners.get(type);if(list&&list.includes(fn))list.splice(list.indexOf(fn),1);},
    dispatchEvent(event){if(!('target' in event))event.target=node;for(const fn of [...(listeners.get(event.type)||[])])fn(event);return true;},
    querySelector(){return null;},querySelectorAll(){return [];},closest(){return null;},matches(){return false;},focus(){},scrollIntoView(){},insertAdjacentHTML(){},remove(){},
    ...extra};
  return node;
}
async function withFlow(run){
  const keys=['document','addEventListener','removeEventListener','matchMedia','history','Image'],prev=Object.fromEntries(keys.map(key=>[key,globalThis[key]]));
  globalThis.addEventListener=()=>{};globalThis.removeEventListener=()=>{};globalThis.matchMedia=()=>({matches:false});globalThis.history={state:{},pushState(){}};
  globalThis.Image=class{decode(){return Promise.resolve();}};
  globalThis.document={documentElement:flowNode(),readyState:'complete',hidden:false,activeElement:null,querySelector:()=>null,createElement:()=>{const key=flowNode(),value=flowNode();return flowNode({querySelector:q=>q==='.v'?value:q==='.k'?key:null});}};
  const {mountRequestFlow}=await import('./public/pulse-app/request-flow.mjs');
  const mount=(answers,backend={},hostExtra={})=>{
    const named={},rows=[];
    const form=flowNode({querySelector:q=>q==='[data-title]'?flowNode():null}),mon=flowNode(),lines=flowNode({append:el=>rows.push(el),querySelectorAll:q=>q==='[data-k]'?rows:[]});
    const fixed={'[data-ask]':form,'[data-mon]':mon,'[data-lines]':lines};
    // 영상 칸은 없는 것으로 둔다(leadFilm은 칸이 없으면 그냥 돌아간다).
    const host=flowNode({querySelector:q=>q==='[data-portrait-film]'?null:fixed[q]||(named[q]??=flowNode()),querySelectorAll:()=>[],...hostExtra});
    const root=flowNode({querySelector:q=>q==='.sx-q'?host:null});
    const flow=mountRequestFlow(root,{backend:{answers,save(){return Promise.resolve();},...backend}});
    const click=(what,id)=>host.dispatchEvent({type:'click',target:{closest:q=>q==='[data-do]'?{dataset:{do:what,id}}:null}});
    const slate=()=>Object.fromEntries(rows.map(el=>[el.dataset.k,el.querySelector('.v').dataset.v]));
    return {flow,host,form,mon,named,click,slate};
  };
  try{await run(mount);}finally{for(const key of keys){if(prev[key]===undefined)delete globalThis[key];else globalThis[key]=prev[key];}}
}

// 12-15 첫 화면 출연진에서 얼굴을 눌러 여는 길: 새 의뢰서(mountDraftFlow)를 같은 대역으로 실제로 돌린다.
async function withDraft(run){
  const keys=['document','addEventListener','removeEventListener','history','requestAnimationFrame','cancelAnimationFrame'],prev=Object.fromEntries(keys.map(key=>[key,globalThis[key]])),flows=[];
  globalThis.addEventListener=()=>{};globalThis.removeEventListener=()=>{};globalThis.history={state:{},pushState(){}};
  globalThis.requestAnimationFrame=()=>0;globalThis.cancelAnimationFrame=()=>{};
  globalThis.document=flowNode({documentElement:flowNode(),body:flowNode(),hidden:false,activeElement:null,createElement:()=>flowNode()});
  const {mountDraftFlow}=await import('./public/pulse-app/request-draft.mjs');
  const mount=(answers,backend={})=>{
    const toasts=[],view=flowNode(),fields={},saved=[];
    const layer=flowNode({append:el=>toasts.push(el),querySelector:q=>q==='.toast'?toasts[0]||null:null});
    const host=flowNode({querySelector:q=>q==='[data-view]'?view:q==='[data-layer]'?layer:q==='[data-snd]'?flowNode({pause(){}}):fields[q]||null});
    const root=flowNode({querySelector:q=>q==='.pq'?host:null});
    const flow=mountDraftFlow(root,{backend:{answers,save:async value=>{saved.push(structuredClone(value.models));},...backend}});flows.push(flow);
    const submit=what=>host.dispatchEvent({type:'submit',preventDefault(){},target:{matches:q=>q===what}});
    const press=(name,extra={})=>host.dispatchEvent({type:'click',preventDefault(){},stopPropagation(){},target:{closest:q=>q.includes(`[data-${name}]`)?flowNode({dataset:{[name]:'',...extra}}):null,matches:()=>false}});
    return {flow,host,view,toasts,fields,submit,press,saved,answers};
  };
  try{await run(mount);}finally{for(const flow of flows)flow.unmount();for(const key of keys){if(prev[key]===undefined)delete globalThis[key];else globalThis[key]=prev[key];}}
}
const READ={at:'2026-12-15T00:00:00.000Z',url:'https://shop.example.com/ondo',ok:true,name:'온도 향수 50ml',short:'',brand:'ONDO',price:'',description:'',feats:[],lines:[{t:'가까이 올수록 따뜻한 향',why:''}],color:'',rec:{kind:'beauty',model:'F12',modelWhy:'',scene:'gallery',sceneWhy:'',music:'warm',musicWhy:'',end:'product',endLine:'',action:'buy'},ai:true};
const settled=async()=>{for(let i=0;i<8;i++)await new Promise(done=>setImmediate(done));};

test('얼굴을 눌러 열면 새 의뢰서가 그 모델로 시작하고, 읽기가 고른 추천도 다시 읽기의 추천도 그 칸을 덮지 않는다',async()=>{
  await withDraft(async mount=>{
    // 첫 읽기는 카린(F12)을, 같은 주소를 다시 읽으면 태혁(M11)을 추천한다.
    const reading=()=>{const reads=[READ,{...READ,rec:{...READ.rec,model:'M11'}}];return async()=>({read:structuredClone(reads.shift())});};
    const first=async one=>{one.fields['#pq-url']={value:'shop.example.com/ondo',focus(){}};one.submit('[data-ask]');await settled();};
    const again=async one=>{one.press('reread');await settled();};
    const answers=emptyAnswers(),one=mount(answers,{castPick:'F13',read:reading()});
    assert.deepEqual(answers.models,['F13']);
    assert.match(one.view.innerHTML,/<p class="ask-cast"><img[^>]*src="\.\/assets\/casting\/f13\.webp" alt=""><span><b>모델은 레아로 시작합니다\.<\/b><small>초안에서 언제든 바꾸실 수 있습니다\.<\/small>/,'고른 얼굴과 이름이 첫 칸 위에 선다');
    assert.match(one.view.innerHTML,/<span class="val is-set">레아<\/span>/,'왼쪽 목록의 모델 줄도 채워져 있다');
    await first(one);
    assert.deepEqual(answers.models,['F13'],'읽기는 카린을 추천했지만 손님이 고른 레아가 남는다');
    assert.equal(answers.name,'온도 향수 50ml');
    assert.deepEqual(one.saved.at(-1),['F13'],'저장되는 답도 레아다');
    assert.equal(one.toasts.length,0,'새 초안에는 바꿨다는 알림이 없다');
    await again(one);assert.deepEqual(answers.models,['F13']);
    // 손님이 누른 얼굴이 마침 첫 추천과 같아도, 다른 추천이 나온 다시 읽기에 덮이지 않는다.
    const same=emptyAnswers(),two=mount(same,{castPick:'F12',read:reading()});
    await first(two);await again(two);assert.deepEqual(same.models,['F12']);
    // 얼굴을 누르지 않고 들어왔으면 예전 그대로다. 손대지 않은 추천은 새 추천을 따라간다.
    const plain=emptyAnswers(),three=mount(plain,{read:reading()});
    assert.doesNotMatch(three.view.innerHTML,/ask-cast|is-set/);
    await first(three);assert.deepEqual(plain.models,['F12']);await again(three);assert.deepEqual(plain.models,['M11']);
  });
});

// 12-23 이 기기가 못 여는 사진(HEIC)과 로고 원본(SVG): 잘 받아 두고도 화면에 아무 말이 없어, 손님은 올라가지 않은 줄 알고 다시 올리거나 떠났다.
test('화면에 띄울 수 없는 사진과 로고는 파일 이름과 받았다는 말로 보이고, 제품 칸에서 뺄 수 있다',async()=>{
  await withDraft(async mount=>{
    const filled=slots=>({...emptyAnswers(),name:'온도 향수 50ml',kind:'beauty',models:['F12'],oneThing:'가까이 올수록 따뜻한 향',scene:'gallery',music:'warm',package:'s15',slots});
    const heic={id:'h1',fileName:'IMG_<1>.HEIC',mimeType:'image/heic',preview:''},svg={id:'l1',fileName:'logo.svg',mimeType:'image/svg+xml',preview:''},note='<small>잘 받았습니다. 화면에만 안 보일 뿐 제작에 그대로 씁니다.</small>';
    const one=mount(filled({front:{files:[heic]},logo:{files:[svg]}}),{step:'draft',pageRead:{...READ}}),page=one.view.innerHTML;
    assert.ok(page.includes(`<li><b>사진</b><span><span class="pfs"><span class="pf"><span class="pf-n">IMG_&lt;1&gt;.HEIC</span></span>${note}</span></span></li>`),'읽어 온 것 아래 사진 줄');
    assert.ok(page.includes(`<li><b>로고</b><span><span class="pfs"><span class="pf"><span class="pf-n">logo.svg</span></span>${note}</span></span></li>`));assert.match(page,/사진과 로고는 광고에 그대로 쓰고/);
    one.press('open',{open:'product'});const panel=one.view.innerHTML;
    assert.match(panel,/<div class="ch-empty"><span class="pfs">/);assert.doesNotMatch(panel,/읽어 온 사진이 없습니다/);
    assert.match(panel,/<button type="button" data-rm="h1" aria-label="IMG_&lt;1&gt;\.HEIC 빼기">빼기<\/button>/);assert.match(panel,/data-rm="l1" aria-label="logo\.svg 빼기"/);assert.match(panel,/로고 바꾸기/);
    // 띄울 수 있는 사진만 있으면 예전 그대로다. 이름 줄도 설명도 서지 않는다.
    const seen=mount(filled({front:{files:[{id:'p1',fileName:'cream.jpg',mimeType:'image/jpeg',preview:'/pulse/api/request/media/p1'}]}}),{step:'draft',pageRead:{...READ}});
    seen.press('open',{open:'product'});assert.doesNotMatch(seen.view.innerHTML,/class="pfs"/);assert.match(seen.view.innerHTML,/<img class="ch-big" src="\/pulse\/api\/request\/media\/p1"/);
  });
  // 사진이 셋보다 적으면 넓은 화면에서도 적어 주신 글이 남은 폭을 다 쓴다. 사진 없이 시작한 초안의 글이 176px 칸에 눌리고 파일 이름이 잘렸다.
  const css=await readFile(new URL('./public/pulse-app/request-draft.css',import.meta.url),'utf8');
  assert.match(css,/@media \(min-width:1360px\)\{\s*\.pq\.B \.shots:not\(:has\(>img\)\)\{grid-template-columns:max-content minmax\(0,1fr\);gap:24px\}\s*\.pq\.B \.shots:has\(>img:only-of-type\)\{[^}]+\}\s*\.pq\.B \.shots:has\(>img:nth-of-type\(2\):last-of-type\)\{[^}]+\}\s*\}/);
  assert.match(css,/\.pq\.B \.shots>\.up\{justify-self:start\}/,'올리기 단추는 칸 폭으로 늘어나지 않는다');
});

test('칸을 열면 앞 칸에서 뜬 「바꿨습니다」 알림이 걷혀, 새로 연 칸의 후보를 덮지 않는다',async()=>{
  await withDraft(async mount=>{
    const answers={...emptyAnswers(),name:'온도 향수 50ml',kind:'beauty',models:['F12'],oneThing:'가까이 올수록 따뜻한 향',scene:'gallery',music:'warm',package:'s15'};
    const one=mount(answers,{step:'draft',pageRead:{...READ},castPick:'M07'}),shown=()=>one.toasts[0].classList.contains('on');
    assert.ok(shown(),'모델이 바뀌었다는 알림이 떠 있다');
    one.press('open',{open:'scene'});
    assert.match(one.view.innerHTML,/<div class="ch[^"]*" role="dialog" aria-label="장면 고르기">/);
    assert.equal(shown(),false,'장면 칸을 열면 앞 알림은 걷힌다');
  });
});

test('낮은 창에서 목차를 굴려 아래 칸을 누르면 굴린 자리가 남고, 열고 닫은 칸은 목차 안으로 들어온다. 목차를 접어 두는 세로 태블릿에서도 닫으면 그 자리다',async()=>{
  await withDraft(async mount=>{
    const answers={...emptyAnswers(),name:'온도 향수 50ml',kind:'beauty',models:['F12'],oneThing:'가까이 올수록 따뜻한 향',scene:'gallery',music:'warm',package:'s15'};
    const one=mount(answers,{step:'draft',pageRead:{...READ}}),shown=[];
    // 화면을 통째로 새로 그리면 목차는 맨 위로 돌아가고, 접힌 목차(높이 0)는 굴린 자리를 갖지 못한다. 브라우저가 하는 그 일을 흉내 낸다.
    const rows=flowNode({clientHeight:300});let html=one.view.innerHTML,at=0,folds=false;
    Object.defineProperty(rows,'scrollTop',{get:()=>rows.clientHeight?at:0,set:value=>{if(rows.clientHeight)at=value;}});
    Object.defineProperty(one.view,'innerHTML',{configurable:true,get:()=>html,set:value=>{html=value;at=0;rows.clientHeight=folds&&/class="ch[ "]/.test(value)?0:300;}});
    one.fields['.rail .rows']=rows;one.fields['.rail [data-open="end"]']=flowNode({scrollIntoView:options=>shown.push(options)});
    rows.scrollTop=96;one.press('open',{open:'end'});
    assert.match(html,/<li class="row is-open" data-open="end"/);
    assert.equal(rows.scrollTop,96,'굴리던 자리 그대로다');
    assert.deepEqual(shown,[{block:'nearest'}],'가려져 있을 때만 보이는 데까지 들인다');
    one.press('pick',{pick:'black'});one.press('apply');
    assert.equal(rows.scrollTop,96);assert.equal(shown.length,2,'닫을 때도 방금 바꾼 칸이 보이게 한다');
    // 칸을 연 채 목차를 다른 데로 굴려 두었으면, 다시 그려도 그 자리를 빼앗지 않는다.
    one.press('open',{open:'end'});rows.scrollTop=12;const before=shown.length;one.press('undo');
    assert.equal(rows.scrollTop,12);assert.equal(shown.length,before,'다시 그릴 때는 목차를 움직이지 않는다');
    one.press('close');folds=true;rows.scrollTop=96;one.press('open',{open:'end'});
    assert.equal(rows.clientHeight,0,'고르는 동안 목차가 접혀 있다');
    one.press('close');assert.equal(rows.scrollTop,96,'접었다 펴도 굴리던 자리다');
  });
});

test('쓰던 초안이 있을 때 얼굴을 누르면 모델 칸만 바뀌고 되돌리기가 함께 뜬다. 같은 모델이거나 없는 이름이면 아무것도 바꾸지 않는다',async()=>{
  await withDraft(async mount=>{
    const draft=model=>({...emptyAnswers(),name:'온도 향수 50ml',kind:'beauty',models:[model],oneThing:'가까이 올수록 따뜻한 향',scene:'gallery',music:'warm',package:'s15'});
    const answers=draft('F12'),before=structuredClone(answers);
    const one=mount(answers,{step:'draft',pageRead:{...READ},castPick:'M07'});
    assert.deepEqual(answers.models,['M07']);
    for(const key of ['name','kind','oneThing','scene','music','package'])assert.deepEqual(answers[key],before[key],key);
    assert.match(one.toasts[0].innerHTML,/<span>모델을 노아로 바꿨습니다<\/span><button data-undo>되돌리기/);
    one.press('undo');assert.deepEqual(answers.models,['F12'],'되돌리면 쓰던 모델로 돌아간다');
    const same=draft('F13'),two=mount(same,{step:'draft',pageRead:{...READ},castPick:'F13'});
    assert.deepEqual(same.models,['F13']);assert.equal(two.toasts.length,0);
    const odd=draft('F13'),three=mount(odd,{step:'draft',pageRead:{...READ},castPick:'F99'});
    assert.deepEqual(odd.models,['F13']);assert.equal(three.toasts.length,0);
    const fresh=emptyAnswers();mount(fresh,{castPick:'F99'});assert.deepEqual(fresh.models,[]);
  });
});

// 12-15 상세페이지 캡처로 읽기: 고른 캡처는 먼저 보이고, 손님이 단추를 눌러야 간다. 누른 줄은 보내는 그림에서도 가려진다.
// 캔버스 대역은 그린 차례대로 점 한 줄마다 마지막에 남은 것(rows)을 적고, 보내는 순간의 모습(sent)을 따로 남긴다. 가린 뒤에 원본을 다시 그려도 여기서 드러난다.
const BLACK='#0a0a0a',dark=rows=>rows.reduce((out,value,i)=>{if(value===BLACK){if(out.length&&out.at(-1)[1]===i)out.at(-1)[1]=i+1;else out.push([i,i+1]);}return out;},[]);
async function withCapture(run){
  const keys=['createImageBitmap','FileReader','matchMedia'],prev=Object.fromEntries(keys.map(key=>[key,globalThis[key]])),stage={freed:0,made:[],coarse:false};
  stage.canvas=()=>{
    const node={width:0,height:0,rows:[],part:null,sent:null,
      getContext:()=>stage.noContext?null:({fillStyle:'',
        fillRect(x,y,w,h){assert.ok([x,y,w,h].every(Number.isInteger)&&x<=0&&x+w>=node.width,'줄은 왼쪽 끝부터 오른쪽 끝까지 덮는다');for(let i=Math.max(0,y);i<Math.min(node.height,y+h);i++)node.rows[i]=this.fillStyle;},
        drawImage(_bitmap,_x,sy,sw,sh,_dx,dy,_dw,dh){node.part={y:sy,w:sw,h:sh};for(let i=dy;i<dy+dh;i++)node.rows[i]='그림';}}),
      // 보내는 형식은 서버가 받는 둘 가운데 JPEG다. 다른 형식을 부탁하면 브라우저처럼 PNG로 돌려주니, 이름만 JPEG인 그림이 여기서 걸린다.
      toBlob(done,type,quality){node.sent=node.rows.slice(0,node.height);node.asked=(node.asked||[]).concat([[type,quality]]);const blob={size:stage.size?.(quality)??1000,type:type==='image/jpeg'?type:'image/png',id:stage.made.indexOf(node)};
        if(stage.encode==='없음')return done(null);if(stage.encode==='던짐')throw new Error('그림을 만들지 못함');stage.encode?stage.encode.then(()=>done(blob)):done(blob);}};
    return node;
  };
  globalThis.createImageBitmap=async file=>{await file.wait;if(file.broken)throw new Error('열 수 없는 그림');return {width:file.width,height:file.height,close(){stage.freed++;}};};
  globalThis.FileReader=class{readAsDataURL(blob){if(stage.noRead){this.error=new Error('읽지 못함');return this.onerror();}this.result=`data:${blob.type};base64,${blob.type==='image/jpeg'?'tile':'png'}${blob.id}`;this.onload();}};
  globalThis.matchMedia=()=>({matches:stage.coarse});
  try{await withDraft(async mount=>{
    document.createElement=tag=>{if(tag!=='canvas')return flowNode();const node=stage.canvas();stage.made.push(node);return node;};
    // high: 보이는 그림이 화면에서 차지하는 높이(px)
    const open=(read,high=600,backend={})=>{
      const one=mount(emptyAnswers(),{read,...backend}),shown=Object.assign(stage.canvas(),{dataset:{capview:''},getBoundingClientRect:()=>({top:0,height:high})});
      one.fields['[data-capview]']=shown;one.press('noaddr');
      // key: 캡처에 초점을 두고 자판을 누른다. 화면이 받아 쓴 글쇠만 true다.
      const mark=one.fields['[data-capat]']=flowNode({hidden:true}),key=(name,extra={})=>{document.activeElement=flowNode({dataset:{keep:'shot'}});let used=false;document.dispatchEvent({type:'keydown',key:name,ctrlKey:false,altKey:false,metaKey:false,preventDefault(){used=true;},...extra});document.activeElement=null;return used;};
      // 알림은 한 자리를 다시 쓴다. said()는 마지막으로 뜬 글을 읽고 비운다.
      const said=()=>{const el=one.toasts[0],text=el?.innerHTML||'';if(el)el.innerHTML='';return text;};
      // 화면 읽기로 읽어 주는 칸.
      const told=one.fields['[data-say]']=flowNode();
      return {...one,shown,mark,key,said,told,choose:file=>one.host.dispatchEvent({type:'change',target:{dataset:{capture:''},type:'file',files:[file],value:'x'}}),
        tap:clientY=>one.host.dispatchEvent({type:'click',clientY,target:{closest:q=>q.includes('[data-capview]')?shown:null}})};
    };
    await run({stage,open});
  });}finally{for(const key of keys){if(prev[key]===undefined)delete globalThis[key];else globalThis[key]=prev[key];}}
}
const never=async()=>{throw new Error('보내지 않는다');};
const later=()=>{let open;const wait=new Promise(done=>{open=done;});return {wait,open};};

test('고른 캡처는 단추를 누르기 전에는 보내지 않고, 누른 줄은 검게 덮은 그림으로 보낸다',async()=>{
  await withCapture(async({stage,open})=>{
    // 보이는 그림은 높이 600px 칸에 선다. 원본은 1000 x 6000이라 화면 1px이 원본 10px이다.
    const asked=[],one=open(async(body,options)=>{asked.push({body,capture:options.capture});return {read:structuredClone(READ)};});
    let focused='';for(const name of ['caphead','capgo'])one.fields[`[data-${name}]`]={focus(){focused=name;}};
    one.choose({broken:true});await settled();
    assert.match(one.toasts[0].innerHTML,/이 그림은 열지 못했습니다/);assert.doesNotMatch(one.view.innerHTML,/data-capgo/);
    one.choose({width:1000,height:6000});await settled();
    assert.match(one.view.innerHTML,/<span>성함이나 배송지가 찍혔으면 그 줄을 눌러 가려 주세요\.<\/span> <span>가린 부분은 보내지 않습니다\.<\/span>/);
    assert.match(one.view.innerHTML,/data-capgo>이 캡처로 읽기/);
    assert.equal(focused,'caphead','초점은 보내는 단추에 두지 않는다');
    assert.equal(asked.length,0,'고르기만 해서는 보내지 않는다');
    // 300px 자리는 원본 3000px이고, 가리는 높이는 화면 22px(원본 220px)이다. 다시 누르면 되돌아온다.
    one.tap(300);assert.deepEqual(dark(one.shown.rows),[[2312,2488]],'보이는 그림(폭 800)에서 그 줄이 검게 덮인다');
    one.tap(305);assert.deepEqual(dark(one.shown.rows),[],'가린 줄을 다시 누르면 되돌아온다');
    one.tap(300);one.tap(580);
    one.press('capgo');await settled();
    assert.equal(asked.length,1);assert.equal(asked[0].capture,true);
    assert.deepEqual(Object.keys(asked[0].body).sort(),['captures','locale']);
    assert.deepEqual(asked[0].body.captures,[0,1,2].map(id=>({type:'image/jpeg',data:`tile${id}`})),'위에서부터 석 장으로 잘라 보낸다');
    // 석 장은 원본 0, 2560, 5120px에서 시작한다. 가린 줄(원본 2890, 5690px)은 그 줄이 든 장의 같은 자리에서 검다.
    assert.deepEqual(stage.made.map(node=>node.part),[{y:0,w:1000,h:2560},{y:2560,w:1000,h:2560},{y:5120,w:1000,h:880}]);
    assert.deepEqual(stage.made.map(node=>dark(node.sent)),[[],[[330,550]],[[570,790]]]);
    assert.ok(stage.made.every(node=>node.asked.length===1&&node.asked[0][0]==='image/jpeg'),'적은 형식 그대로 만든다');
    assert.equal(stage.freed,1,'보낸 뒤 원본 그림을 놓아준다');
    // 붙여 넣은 그림도 같은 자리에서 먼저 보인다. 글이 함께 든 붙여 넣기는 건드리지 않는다.
    one.flow.unmount();
    const two=open(never),paste=types=>document.dispatchEvent({type:'paste',preventDefault(){},clipboardData:{types,files:[{type:'image/png',width:800,height:900}]}});
    paste(['text/plain','Files']);await settled();assert.doesNotMatch(two.view.innerHTML,/data-capgo/);
    paste(['Files']);await settled();assert.match(two.view.innerHTML,/data-capgo/);
    two.press('capback');assert.match(two.view.innerHTML,/data-name/);assert.equal(stage.freed,2,'이름 적기로 돌아가면 보내지 않고 놓아준다');
  });
});

test('화면에서 검게 보인 자리는 배율이 다른 보내는 그림에서도 빠짐없이 검고, 그 밖은 덮지 않는다',async()=>{
  await withCapture(async({stage,open})=>{
    for(const [width,height,high,coarse] of [[1200,6000,1500,true],[1179,5113,1517,true],[1170,2532,751,true],[1080,9000,2901,true],[3000,1700,640,false],[2559,1439,617,false]]){
      stage.made=[];stage.coarse=coarse;
      const one=open(async()=>({read:structuredClone(READ)}),high);
      one.choose({width,height});await settled();
      for(const at of [1,.2*high,.37*high,.5*high+.4,.83*high,high-1])one.tap(at);
      const bands=dark(one.shown.rows),rows=one.shown.height;
      one.press('capgo');await settled();one.flow.unmount();
      const total=stage.made.at(-1).part.y+stage.made.at(-1).part.h,k=rows/total,where=`${width} x ${height}`;
      assert.ok(bands.length>=5,where);
      let sent=0;for(const {part,sent:drawn,height:tall} of stage.made){
        const scale=tall/part.h;sent+=drawn.filter(value=>value===BLACK).length/scale;
        for(const [from,to] of bands){
          const top=Math.max(0,(from/k-part.y)*scale),bottom=Math.min(tall,(to/k-part.y)*scale);
          for(let row=Math.floor(top+1e-4);row<bottom-1e-4;row++)assert.equal(drawn[row],BLACK,`${where}: 화면에서 검던 자리가 ${part.y}부터 자른 장의 ${row}줄에서 드러난다`);
        }
      }
      const shownBlack=bands.reduce((sum,[from,to])=>sum+(to-from)/k,0);
      assert.ok(sent>=shownBlack-1&&sent-shownBlack<bands.length*6,`${where}: 가린 자리보다 크게 넓지 않다(${sent} / ${shownBlack})`);
    }
  });
});

test('늦게 열린 그림은 버린다: 이름 적기로 돌아간 뒤에는 다시 뜨지 않고, 나중에 고른 캡처를 덮지 않는다',async()=>{
  await withCapture(async({stage,open})=>{
    const asked=[],one=open(async body=>{asked.push(body);return {read:structuredClone(READ)};});
    one.choose({width:1000,height:1500});await settled();
    const slow=later();one.choose({width:900,height:1500,wait:slow.wait});await settled();
    one.press('capback');assert.match(one.view.innerHTML,/data-name/);
    slow.open();await settled();
    assert.match(one.view.innerHTML,/data-name/,'이름 적기 화면이 그대로다');assert.equal(stage.freed,2,'두 그림을 모두 놓아준다');
    // 캡처를 보는 자리에서 연달아 바꿔 고를 때, 먼저 고른 그림이 늦게 열려도 마지막에 고른 그림과 가린 줄이 남는다.
    one.choose({width:800,height:1500});await settled();
    const first=later();one.choose({width:1100,height:1500,wait:first.wait});one.choose({width:700,height:1500});await settled();
    one.tap(300);const bands=dark(one.shown.rows);assert.equal(bands.length,1);
    first.open();await settled();
    assert.deepEqual(dark(one.shown.rows),bands,'가린 줄이 그대로다');
    one.press('capgo');await settled();
    assert.equal(asked.length,1);assert.deepEqual(stage.made.map(node=>node.part.w),[700]);assert.equal(stage.freed,5);
  });
});

test('캡처를 여는 사이 손님이 한 다른 일이 이긴다: 화면을 떠났다가 같은 화면으로 돌아와도 앞서 고른 그림은 뜨지 않는다',async()=>{
  await withCapture(async({stage,open})=>{
    const one=open(never),slow=later();
    // 이름 적기에서 캡처를 고르고, 열리기 전에 다른 캡처를 보다가 이름 적기로 돌아온다.
    one.choose({width:900,height:1500,wait:slow.wait});one.choose({width:700,height:1500});await settled();
    assert.match(one.view.innerHTML,/data-capgo/);one.press('capback');
    slow.open();await settled();
    assert.match(one.view.innerHTML,/data-name/);assert.doesNotMatch(one.view.innerHTML,/data-capgo/);assert.equal(stage.freed,2);
    // 이름 적기에서 고르고 첫 화면으로 물러났다가 다시 이름 적기로 온 경우도 같다.
    const two=later();one.choose({width:900,height:1500,wait:two.wait});
    one.press('toask');one.press('noaddr');
    two.open();await settled();
    assert.doesNotMatch(one.view.innerHTML,/data-capgo/,'앞 화면에서 고른 그림이다');assert.equal(stage.freed,3);
  });
});

test('보낼 그림을 만드는 사이 다른 캡처를 고르면 앞 그림은 보내지 않고 나중 것이 선다. 나중 것을 열지 못하면 앞 그림이 보내지 않은 채 남는다',async()=>{
  await withCapture(async({stage,open})=>{
    const asked=[],one=open(async body=>{asked.push(body);return {read:structuredClone(READ)};});
    one.choose({width:700,height:1500});await settled();
    let slow=later();stage.encode=slow.wait;one.press('capgo');await settled();
    one.choose({width:900,height:1500});await settled();
    slow.open();await settled();stage.encode=null;
    assert.equal(asked.length,0,'앞 그림은 보내지 않는다');assert.match(one.view.innerHTML,/data-capgo/);
    one.press('capgo');await settled();
    assert.equal(asked.length,1);assert.equal(stage.made.at(-1).part.w,900,'나중에 고른 그림을 보낸다');
    // 나중 것이 열리지 않는 그림이면 앞 그림이 남고, 다시 누르면 간다.
    const two=open(async body=>{asked.push(body);return {read:structuredClone(READ)};});
    two.choose({width:800,height:1500});await settled();
    slow=later();stage.encode=slow.wait;two.press('capgo');await settled();
    two.choose({broken:true});await settled();slow.open();await settled();stage.encode=null;
    assert.equal(asked.length,1);assert.match(two.said(),/이 그림은 열지 못했습니다/);assert.match(two.view.innerHTML,/data-capgo/);
    two.press('capgo');await settled();assert.equal(asked.length,2);assert.equal(stage.made.at(-1).part.w,800);
  });
});

test('보낼 그림을 만들지 못하면 까닭을 알리고, 보던 캡처와 가린 줄을 그대로 둔 채 다시 누를 수 있다',async()=>{
  await withCapture(async({stage,open})=>{
    const asked=[],one=open(async body=>{asked.push(body);return {read:structuredClone(READ)};});
    one.choose({width:1000,height:1500});await settled();one.tap(300);const bands=dark(one.shown.rows);
    const ways=[['캔버스를 얻지 못함',()=>{stage.noContext=true;}],['그림이 비었음',()=>{stage.encode='없음';}],['만들다 던짐',()=>{stage.encode='던짐';}],['읽지 못함',()=>{stage.noRead=true;}],['가장 낮은 화질로도 한도를 넘음',()=>{stage.size=()=>2*1024*1024;}]];
    for(const [why,set] of ways){
      set();one.press('capgo');await settled();
      Object.assign(stage,{noContext:false,encode:null,noRead:false,size:null});
      assert.match(one.said(),/이 그림은 열지 못했습니다/,why);
      assert.equal(asked.length,0,why);assert.deepEqual(dark(one.shown.rows),bands,why);
    }
    // 처음 화질이 한도를 넘으면 낮춰 만든다.
    stage.made=[];stage.size=quality=>quality>.8?2*1024*1024:1000;one.press('capgo');await settled();
    assert.equal(one.said(),'');assert.equal(asked.length,1);assert.deepEqual(stage.made[0].asked.map(item=>item[1]),[.86,.74]);
  });
});

test('이름 한 줄만 오린 캡처도 받고, 글을 읽을 수 없을 만큼 작은 것만 까닭을 알려 돌려보낸다',async()=>{
  await withCapture(async({open})=>{
    const one=open(never);
    for(const [width,height] of [[199,900],[900,39]]){one.choose({width,height});await settled();assert.match(one.said(),/캡처가 너무 작습니다\. 제품 이름이 보이게/);assert.doesNotMatch(one.view.innerHTML,/data-capgo/);}
    assert.equal(one.toasts[0].classList.contains('on'),true);
    for(const [width,height] of [[800,150],[200,40]]){
      one.choose({width,height});await settled();assert.match(one.view.innerHTML,/data-capgo/,`${width} x ${height}`);
      assert.equal(one.said(),'');assert.equal(one.toasts[0].classList.contains('on'),false,'앞 캡처를 돌려보낸 알림이 보내는 단추를 덮지 않는다');
      one.press('capback');
    }
  });
});

test('캡처 읽기를 멈추면 이름 적기에서 멈췄다고 알린다. 앞서 막힌 주소의 까닭을 대신 적지 않는다',async()=>{
  await withCapture(async({open})=>{
    const stopping=(_body,{signal})=>new Promise((_done,failed)=>signal.addEventListener('abort',()=>failed(Object.assign(new Error('멈춤'),{name:'AbortError'}))));
    let answer=async()=>({read:{...structuredClone(READ),ok:false,reason:'http_403'}});
    const one=open((...args)=>answer(...args));
    one.press('toask');one.fields['#pq-url']={value:'ondo-shop.co.kr/ondo/products/1',focus(){}};one.submit('[data-ask]');await settled();
    assert.match(one.view.innerHTML,/이 주소는 읽지 못했습니다/);assert.match(one.view.innerHTML,/바깥에서 읽는 것을 막아 두었습니다/);
    assert.equal(one.told.textContent,'이 주소는 읽지 못했습니다. ondo-shop.co.kr: 이 페이지는 바깥에서 읽는 것을 막아 두었습니다.','읽지 못한 까닭을 화면 읽기로도 알린다');
    answer=stopping;one.choose({width:1000,height:1500});await settled();
    assert.equal(one.told.textContent,'','캡처를 보는 동안에는 앞 화면의 안내를 남기지 않는다');
    one.press('capgo');await settled();assert.equal(one.told.textContent,'캡처를 읽고 있습니다.');
    one.press('stopread');await settled();assert.equal(one.told.textContent,'캡처는 읽지 못했습니다. 읽기를 멈췄습니다.');
    assert.match(one.view.innerHTML,/캡처는 읽지 못했습니다/);assert.match(one.view.innerHTML,/<p class="ask-why">읽기를 멈췄습니다\.<\/p>/);assert.doesNotMatch(one.view.innerHTML,/막아 두었습니다/);
  });
});

test('자판으로도 줄을 가린다: 위아래 화살표로 줄을 고르고 스페이스나 Enter로 가리며, 고른 줄의 테두리는 보내는 그림에 들지 않는다',async()=>{
  await withCapture(async({stage,open})=>{
    const asked=[],one=open(async body=>{asked.push(body);return {read:structuredClone(READ)};});
    one.choose({width:1000,height:6000});await settled();
    // 화면 22px이 원본 220px이다. 줄을 고르기 전의 스페이스는 화면을 내리는 제 일을 한다.
    assert.equal(one.key(' '),false);assert.deepEqual(dark(one.shown.rows),[]);assert.equal(one.mark.hidden,true);
    const at=()=>[one.mark.style.top,one.mark.style.height].map(value=>Math.round(parseFloat(value)*60));
    assert.equal(one.key('ArrowDown'),true);assert.equal(one.mark.hidden,false);assert.deepEqual(at(),[0,220],'첫 줄부터 고른다');
    one.key('ArrowDown');one.key('ArrowDown');assert.deepEqual(at(),[440,220]);
    assert.equal(one.key(' '),true);assert.deepEqual(dark(one.shown.rows),[[352,528]],'고른 줄이 통째로 덮인다');
    assert.equal(one.key('Enter'),true);assert.deepEqual(dark(one.shown.rows),[],'다시 누르면 되돌아온다');
    one.key('Enter');
    // 글쇠를 누르고 있어도 가린 줄이 풀렸다 덮였다 하지 않는다. 화살표는 누르고 있으면 이어서 내려간다.
    for(const name of ['Enter',' ',' '])assert.equal(one.key(name,{repeat:true}),true);assert.deepEqual(dark(one.shown.rows),[[352,528]]);
    one.key('ArrowDown',{repeat:true});assert.deepEqual(at(),[660,220]);
    // 끝줄은 그림 밖으로 나가지 않고 남은 높이를 다 가진다.
    for(let i=0;i<40;i++)one.key('ArrowDown');assert.deepEqual(at(),[5720,280]);one.key(' ');
    for(let i=0;i<40;i++)one.key('ArrowUp');assert.deepEqual(at(),[0,220]);
    assert.equal(one.key(' ',{ctrlKey:true}),false,'다른 글쇠와 함께 누른 것은 건드리지 않는다');assert.equal(one.key('Tab'),false);
    one.press('capgo');await settled();
    assert.equal(asked.length,1);
    assert.deepEqual(stage.made.map(node=>dark(node.sent)),[[[440,660]],[],[[600,880]]],'가린 두 줄만 검다');
  });
});

test('가리는 누름은 앞서 가린 줄을 드러내지 않는다: 이어진 줄, 맨 아래 줄, 마우스로 가린 줄과 겹친 줄, 창 크기가 바뀐 뒤의 줄',async()=>{
  await withCapture(async({stage,open})=>{
    // 처음부터 끝까지 한 줄씩 다 가리면 빈틈없이 검다. 그림 높이와 줄 높이가 나누어떨어지지 않는 크기들이다.
    for(const [height,high] of [[6000,600],[5113,517],[2532,751],[900,600],[40,30]]){
      const one=open(never,high);one.choose({width:1000,height});await settled();
      let seen=-1,keys=0;for(;one.key('ArrowDown')&&one.mark.style.top!==seen&&keys<400;keys++){seen=one.mark.style.top;const before=dark(one.shown.rows).flat();one.key(' ');const now=dark(one.shown.rows);assert.equal(now.length,1,`${height}: 위에서부터 이어져 검다`);assert.ok(!before.length||now[0][1]>before[1],`${height}: 검은 자리가 넓어지기만 한다`);}
      assert.deepEqual(dark(one.shown.rows),[[0,one.shown.height]],`${height}: 끝까지 검다`);assert.ok(keys<400);one.flow.unmount();
    }
    // 마우스로 가린 줄과 반쯤 겹친 줄: 마저 가리고, 다시 누르면 자판으로 가린 것만 풀린다.
    const asked=[],two=open(async body=>{asked.push(body);return {read:structuredClone(READ)};});
    two.choose({width:1000,height:6000});await settled();
    two.tap(300);const mouse=dark(two.shown.rows);assert.deepEqual(mouse,[[2312,2488]]);
    for(let i=0;i<14;i++)two.key('ArrowDown');two.key(' ');
    assert.deepEqual(dark(two.shown.rows),[[2288,2488]],'겹친 줄을 마저 가린다(원본 2860~3080과 2890~3110)');
    two.key(' ');assert.deepEqual(dark(two.shown.rows),mouse,'마우스로 가린 줄은 그대로다');
    // 손가락으로 넓게 가린 줄 안에 통째로 든 줄은 이미 검다. 스페이스가 그것을 되돌린다.
    two.tap(300);assert.deepEqual(dark(two.shown.rows),[]);stage.coarse=true;two.tap(297);stage.coarse=false;
    assert.deepEqual(dark(two.shown.rows),[[2264,2488]]);two.key(' ');assert.deepEqual(dark(two.shown.rows),[]);
    // 창이 커져 줄 높이가 달라져도 이어 가린 줄이 남는다.
    two.key(' ');const first=dark(two.shown.rows)[0];two.shown.getBoundingClientRect=()=>({top:0,height:450});
    two.key('ArrowDown');two.key(' ');const both=dark(two.shown.rows);assert.equal(both.length,1);assert.equal(both[0][0],first[0]);assert.ok(both[0][1]>first[1]);
    two.key('ArrowUp');two.key(' ');assert.deepEqual([dark(two.shown.rows).length,dark(two.shown.rows)[0][1]],[1,both[0][1]],'위로 돌아와 겹친 줄을 가려도 아래 줄이 남는다');
    two.press('capgo');await settled();assert.equal(asked.length,1);
    const sent=stage.made.slice(-3).flatMap(node=>dark(node.sent).map(([from,to])=>[node.part.y+from,node.part.y+to]));
    assert.equal(sent[0][0]<=dark(two.shown.rows)[0][0]/.8&&sent.at(-1)[1]>=both[0][1]/.8,true,JSON.stringify(sent));
  });
});

test('막힌 주소를 버리고(「주소가 없어요」, 「다른 주소 넣기」, 휴대폰 뒤로 가기) 캡처로 읽으면 버린 주소를 의뢰서에 남기지 않는다. 막힌 주소에서 바로 캡처로 가면 그 주소를 함께 보낸다',async()=>{
  await withCapture(async({open})=>{
    const asked=[],read=async body=>{asked.push(body);return body.captures?{read:{...structuredClone(READ),url:body.url||''}}:{read:{at:READ.at,url:body.url,ok:false,reason:'http_403'}};};
    // 주소 칸에는 캡처 단추가 없어 컴퓨터에서 붙여 넣은 캡처로 읽는다.
    const paste=()=>document.dispatchEvent({type:'paste',preventDefault(){},clipboardData:{types:['Files'],files:[{type:'image/png',width:1000,height:1500}]}});
    for(const way of ['noaddr','toask','back','direct']){
      asked.length=0;
      // 휴대폰 뒤로 가기(popstate)를 직접 부르려고 이 화면이 거는 받기만 잡아 둔다.
      let pop=null;const keep=globalThis.addEventListener;globalThis.addEventListener=(type,fn)=>{if(type==='popstate')pop=fn;};
      let one;try{one=open(read);}finally{globalThis.addEventListener=keep;}
      one.press('toask');one.fields['#pq-url']=flowNode({value:'https://ondo-shop.co.kr/shop/products/1'});one.submit('[data-ask]');await settled();
      assert.match(one.view.innerHTML,/이 주소는 읽지 못했습니다/);
      if(way==='noaddr'){one.press('toask');one.press('noaddr');}
      if(way==='toask')one.press('toask');
      if(way==='back'){assert.equal(typeof pop,'function');pop();}
      if(way==='toask'||way==='back'){assert.match(one.view.innerHTML,/data-ask/,way);paste();}
      else one.choose({width:1000,height:1500});
      await settled();one.press('capgo');await settled();
      const sent=asked.at(-1),kept=way==='direct';
      assert.ok(sent.captures,`캡처로 읽었다(${way})`);
      assert.equal(sent.url,kept?'https://ondo-shop.co.kr/shop/products/1':undefined,kept?'막힌 주소에서 바로 캡처로 가면 그 주소를 함께 보낸다':`버린 주소는 보내지 않는다(${way})`);
      assert.equal(one.answers.pageUrl,kept?'https://ondo-shop.co.kr/shop/products/1':'',kept?'보낸 주소와 의뢰서 주소가 같다':`버린 주소를 의뢰서에 남기지 않는다(${way})`);
      one.flow.unmount();
    }
  });
});

test('이름 읽기를 멈추고 이름 적기로 돌아오면 앞서 막힌 주소의 까닭을 화면 읽기로 다시 읽어 주지 않는다',async()=>{
  await withCapture(async({open})=>{
    const stopping=(_body,{signal})=>new Promise((_done,failed)=>signal.addEventListener('abort',()=>failed(Object.assign(new Error('멈춤'),{name:'AbortError'}))));
    let answer=async()=>({read:{...structuredClone(READ),ok:false,reason:'http_403'}});
    const one=open((...args)=>answer(...args));
    one.press('toask');one.fields['#pq-url']={value:'ondo-shop.co.kr/ondo/products/1',focus(){}};one.submit('[data-ask]');await settled();
    assert.equal(one.told.textContent,'이 주소는 읽지 못했습니다. ondo-shop.co.kr: 이 페이지는 바깥에서 읽는 것을 막아 두었습니다.');
    answer=stopping;one.fields['#pq-pn']={value:'온도 립밤',focus(){}};one.submit('[data-name]');await settled();
    one.told.textContent='';
    one.press('stopread');await settled();
    assert.match(one.view.innerHTML,/data-name/,'이름 적기로 돌아왔다');
    assert.equal(one.told.textContent,'','방금 멈춘 이름 읽기와 무관한 앞 실패를 다시 읽어 주지 않는다');
    one.flow.unmount();
  });
});

test('캡처를 보는 사이 사진 올리기가 끝나 다시 그려도, 그림을 먼저 그린 뒤 스크롤을 되돌리고 캡처 칸의 초점을 되돌린다',async()=>{
  await withCapture(async({open})=>{
    const gate=later(),one=open(never,600,{upload:async()=>{await gate.wait;return {id:'f1',name:'a.jpg',size:10};}});
    one.host.dispatchEvent({type:'change',target:{dataset:{up:'front'},files:[{name:'a.jpg',type:'image/jpeg',size:10}],value:'x'}});
    one.choose({width:1000,height:6000});await settled();
    assert.match(one.view.innerHTML,/data-capgo/);
    // 다시 그리기 전에 보이는 그림을 비워 둔다. 스크롤을 되돌리는 순간에 그림이 다시 그려져 있어야 한다.
    one.shown.height=0;one.shown.rows=[];let painted=null,focused=null;
    Object.defineProperty(one.host,'scrollTop',{configurable:true,get:()=>480,set:()=>{painted=one.shown.height>0;}});
    one.fields['[data-keep="shot"]']=flowNode({focus(options){focused=options;}});
    document.activeElement=flowNode({dataset:{keep:'shot'}});
    gate.open();await settled();
    document.activeElement=null;
    assert.equal(painted,true,'그림을 그린 뒤에 스크롤을 되돌린다');
    assert.deepEqual(focused,{preventScroll:true},'캡처 칸에 있던 초점을 제자리로 되돌린다');
    assert.match(one.view.innerHTML,/data-capgo/,'보던 캡처 화면에 그대로 있다');
  });
});

test('캡처 읽기가 막히면 캡처에 맞는 까닭으로 알리고 이름 적기로 잇는다',async()=>{
  await withCapture(async({open})=>{
    for(const [error,why] of [[Object.assign(new Error('늦음'),{name:'AbortError'}),/캡처를 읽는 데 너무 오래 걸렸습니다\./],[Object.assign(new Error('화면을 새로 고친 뒤 다시 시도해 주세요.'),{status:409}),/<p class="ask-why">화면을 새로 고친 뒤 다시 시도해 주세요\.<\/p>/],[Object.assign(new Error('붐빔'),{status:429}),/잠시 많은 요청이 몰렸습니다\./]]){
      const one=open(async()=>{throw error;});
      one.choose({width:1000,height:1500});await settled();one.press('capgo');await settled();
      assert.match(one.view.innerHTML,/캡처는 읽지 못했습니다/);assert.match(one.view.innerHTML,why);
      assert.equal(one.toasts.length,0,'까닭은 사라지지 않는 자리에 적는다');
      one.flow.unmount();
    }
  });
});

test('고른 얼굴은 의뢰서 배경에 이름표로만 실린다. 글이 아닌 값은 받지 않고, 서버로 따로 보내지도 않는다',async t=>{
  const server=fakeServer(t);
  for(const [given,kept] of [['F13','F13'],[undefined,''],[null,''],[{id:'F13'},'']])assert.equal((await publicBackend(given===undefined?{}:{castPick:given})).castPick,kept);
  assert.ok(server.calls.every(call=>!JSON.stringify(call).includes('castPick')));
});

test('F2: a saved draft that picked an original character on the cast step reopens on that step and renders the model row on review',async()=>{
  await withFlow(async mount=>{
    const {flow,host,mon,slate}=mount({...emptyAnswers(),kind:'food',models:['IP03'],modelChoice:''},{step:'model',customExclusive:false});
    assert.equal(host.dataset.step,'model','the cast step stays in the flow and the draft opens on it');
    assert.match(mon.innerHTML,/<button type="button" class="sx-cast is-on" aria-pressed="true"[^>]*data-do="model" data-id="IP03">/,'IP03 stays picked on the board');
    assert.equal(slate()['모델'],'노야','the slate keeps the model line');
    flow.unmount?.();
    const rev=mount({...emptyAnswers(),kind:'food',models:['IP03'],modelChoice:''},{step:'review',customExclusive:false});
    assert.equal(rev.host.dataset.step,'review');
    assert.match(rev.form.innerHTML,/노야/,'the review screen itself renders the picked character');
    assert.match(rev.form.innerHTML,/data-do="goto" data-id="model"/,'the review screen lets the customer jump back to the cast step');
    rev.flow.unmount?.();
  });
});

test('F2 follow-up: drafts that picked only the recommend or no-person chip keep the cast step and review row, while untouched drafts still hide it',async()=>{
  await withFlow(async mount=>{
    for(const [choice,label] of [['none','사람 없이 제품만'],['ask','추천해 주세요']]){
      const more=mount({...emptyAnswers(),kind:'food',package:'s15',finish:'rec',voice:'narration',models:[],modelChoice:choice},{step:'more',customExclusive:false});
      assert.equal(more.host.dataset.step,'more',choice);
      assert.ok(more.form.innerHTML.includes('내레이션이 이끌어요'),`${choice}: finish recommendation keeps saved legacy voice`);
      more.flow.unmount?.();
      const who=mount({...emptyAnswers(),kind:'food',models:[],modelChoice:choice},{step:'who',customExclusive:false});
      assert.equal(who.host.dataset.step,'who',choice);
      who.flow.unmount?.();
      const rev=mount({...emptyAnswers(),kind:'food',models:[],modelChoice:choice},{step:'review',customExclusive:false});
      assert.equal(rev.host.dataset.step,'review',choice);
      assert.ok(rev.form.innerHTML.includes(label),`${choice}: review screen renders ${label}`);
      assert.match(rev.form.innerHTML,/data-do="goto" data-id="model"/,`${choice}: review screen links back to the cast step`);
      rev.flow.unmount?.();
    }
    const plain=mount({...emptyAnswers(),kind:'food',models:[],modelChoice:''},{step:'review',customExclusive:false});
    assert.equal(plain.host.dataset.step,'review');
    assert.doesNotMatch(plain.form.innerHTML,/data-do="goto" data-id="model"/,'an untouched default draft still hides the cast step');
    plain.flow.unmount?.();
  });
});

test('F5: with brand custom picked, the idol and character tabs show their own lead in the big picture, not the custom caption',async()=>{
  await withFlow(async mount=>{
    const {flow,host,mon,named,click}=mount({...emptyAnswers(),kind:'food',models:[],modelChoice:'custom'},{step:'model',personaFlags:()=>({request:true,real:false,models:false})});
    assert.equal(host.dataset.step,'model');
    const caption=()=>mon.innerHTML.match(/data-portrait-name aria-hidden="true">([^<]*)</)?.[1];
    click('casttab','idol');
    // 12-15 음료 · 식품 추천 넷의 첫 사람은 RIVET 윤슬이다 — 아이돌 탭의 큰 칸에 선다.
    assert.equal(caption(),'윤슬 · 검은 단발과 흰 재킷, 편안하게 웃는 얼굴');assert.doesNotMatch(mon.innerHTML,/data-portrait-name aria-hidden="true">맞춤 인물/);
    click('casttab','character');
    assert.equal(caption(),'노야 · 시크한 인디고 벨벳 고양이, 카페와 트렌디한 숏폼 무드');
    // 고름이 바뀌어 큰 사진을 다시 맞춰도(showChoice) 이 탭의 대표가 남고, 왼쪽 이름 칸만 맞춤 인물을 말한다.
    click('personakind','virtual');
    assert.equal(named['[data-portrait-name]'].textContent,'노야 · 시크한 인디고 벨벳 고양이, 카페와 트렌디한 숏폼 무드');
    assert.equal(named['[data-cast-name]'].textContent,'맞춤 인물');
    flow.unmount?.();
  });
});

test('C1 · GC5: submitted requests holding only removed models keep the cast step open, and a changed first model clears its hair and outfit',async()=>{
  await withFlow(async mount=>{
    // 방 안 의뢰서(personaPhotos:false)에 지운 모델(F02)만 있고 modelChoice도 비어 있어도 모델 단계가 사라지지 않는다.
    const onlyRemoved={...emptyAnswers(),kind:'beauty',models:['F02'],modelChoice:'',hair:'look-2',outfit:'look-1'};
    const r1=mount(onlyRemoved,{step:'review',customExclusive:false,personaPhotos:false});
    assert.deepEqual(onlyRemoved.models,[]);
    assert.equal(onlyRemoved.hair,'');assert.equal(onlyRemoved.outfit,'');
    assert.match(r1.form.innerHTML,/data-do="goto" data-id="model"/,'지운 모델만 담겼던 방 안 의뢰서도 출연진 단계로 돌아가 다시 고를 수 있다');
    r1.flow.unmount?.();
    // ['F02','F12']에서 F02가 빠져 첫 모델이 F12로 바뀌면 F02에 맞춘 헤어 · 옷을 비운다.
    const shifted={...emptyAnswers(),kind:'beauty',models:['F02','F12'],modelChoice:'',hair:'look-2',outfit:'look-1'};
    const r2=mount(shifted,{step:'review',customExclusive:false,personaPhotos:false});
    assert.deepEqual(shifted.models,['F12']);
    assert.equal(shifted.hair,'');assert.equal(shifted.outfit,'');
    r2.flow.unmount?.();
    // 첫 모델이 그대로면 고른 스타일도 그대로 둔다.
    const kept={...emptyAnswers(),kind:'beauty',models:['F12','F02'],modelChoice:'',hair:'look-2',outfit:'look-1'};
    const r3=mount(kept,{step:'review',customExclusive:false,personaPhotos:false});
    assert.deepEqual(kept.models,['F12']);
    assert.equal(kept.hair,'look-2');assert.equal(kept.outfit,'look-1');
    r3.flow.unmount?.();
    // 공개 초안도 첫 모델이 퇴역해 바뀌면 스타일을 비운다.
    const pub={...emptyAnswers(),kind:'beauty',models:['F09','F12'],modelChoice:'',hair:'look-2',outfit:'look-1'};
    const r4=mount(pub,{step:'review',customExclusive:false,personaPhotos:true});
    assert.deepEqual(pub.models,['F12']);
    assert.equal(pub.hair,'');assert.equal(pub.outfit,'');
    r4.flow.unmount?.();
  });
});

test('GA1 · F1: public drafts drop retired models on open while submitted project requests preserve legacy picks until edited',async()=>{
  await withFlow(async mount=>{
    // 공개 초안 길(personaPhotos:true): 여는 순간 퇴역 모델(F09)을 걸러 내고, 활성 모델 추가 시 기존 활성 선택을 지킨다.
    const answers={...emptyAnswers(),kind:'beauty',models:['F12','F09'],modelChoice:''};
    const {flow,host,click,slate}=mount(answers,{step:'model',customExclusive:false,personaPhotos:true});
    assert.equal(host.dataset.step,'model');
    assert.deepEqual(answers.models,['F12'],'공개 초안에서는 퇴역한 F09가 열 때 즉시 제외된다');
    click('model','F13');
    assert.deepEqual(answers.models,['F12','F13'],'레아(F13)를 눌러도 카린(F12)이 밀리지 않고 둘이 함께 남는다');
    assert.equal(slate()['모델'],'카린, 레아');
    flow.unmount?.();
    const onlyRetired={...emptyAnswers(),kind:'beauty',models:['F09'],modelChoice:''};
    const r2=mount(onlyRetired,{step:'review',customExclusive:false,personaPhotos:true});
    assert.deepEqual(onlyRetired.models,[]);
    assert.match(r2.form.innerHTML,/data-do="goto" data-id="model"/,'퇴역 모델만 담겼던 공개 초안도 출연진 단계로 돌아가 다시 고를 수 있다');
    r2.flow.unmount?.();
    // 방 안 의뢰서 길(personaPhotos:false): 열기만 해서는 예전 선택을 지우거나 save를 부르지 않는다(Fable F1).
    let projSaves=0;
    const proj={...emptyAnswers(),kind:'beauty',models:['M09','F09'],modelChoice:''};
    const p1=mount(proj,{step:'review',customExclusive:false,personaPhotos:false,save(){projSaves++;return Promise.resolve();}});
    await new Promise(r=>setTimeout(r,650));
    assert.deepEqual(proj.models,['M09','F09'],'방 안 의뢰서는 열기만 해서는 예전 선택을 지우지 않는다');
    assert.equal(projSaves,0,'방 안 의뢰서는 열기만 해서는 자동 저장하지 않는다');
    p1.flow.unmount?.();
    assert.equal(projSaves,0,'닫을 때도 변경이 없으면 저장하지 않는다');
    // 방 안 의뢰서에서도 손님이 새 모델을 직접 누르면 퇴역 ID가 걸러지고 활성 선택끼리 조합된다.
    const projEdit={...emptyAnswers(),kind:'beauty',models:['F12','F09'],modelChoice:''};
    const p2=mount(projEdit,{step:'model',customExclusive:false,personaPhotos:false});
    assert.deepEqual(projEdit.models,['F12','F09'],'고치기 전에는 그대로 유지');
    p2.click('model','F13');
    assert.deepEqual(projEdit.models,['F12','F13'],'새 모델을 누르면 퇴역 ID가 정리되고 카린과 레아가 함께 남는다');
    p2.flow.unmount?.();
  });
});

// 12-10 4차 보완(F3): 방 안 의뢰서(고치기, personaPhotos:false)에서 지운 모델이 비워질 때도 까닭 토스트를 띄운다 — 자동 저장은 하지 않는다.
// (GA4) 이미 걸러 저장해 모델 칸이 빈 의뢰서는 서버의 modelStepOpen으로 다시 열어도 모델 단계가 보이고, 표시가 없으면 숨는다.
test('F3 · GA4: a room request that drops a deleted model tells the customer without saving, and modelStepOpen keeps the cast step on reopen',async()=>{
  await withFlow(async mount=>{
    const notice='종료된 모델 선택을 비워 두었어요. 현재 출연진에서 다시 골라 주세요.';
    let saves=0;
    const removed={...emptyAnswers(),kind:'beauty',models:['F02'],modelChoice:''};
    const r1=mount(removed,{step:'review',customExclusive:false,personaPhotos:false,save(){saves++;return Promise.resolve();}},{append(){}});
    assert.deepEqual(removed.models,[]);
    assert.equal(r1.named['.sx-q-toast']?.textContent,notice,'the room request shows the notice toast too');
    await new Promise(r=>setTimeout(r,650));
    assert.equal(saves,0,'the room request still does not autosave on open');
    r1.flow.unmount?.();
    const quiet={...emptyAnswers(),kind:'beauty',models:['F12'],modelChoice:''};
    const r2=mount(quiet,{step:'review',customExclusive:false,personaPhotos:false},{append(){}});
    assert.notEqual(r2.named['.sx-q-toast']?.textContent,notice,'nothing dropped, no notice');
    r2.flow.unmount?.();
    // 서버가 이미 F02를 걸러 저장한 뒤(models:[], modelChoice:'') 다시 연 방 안 의뢰서.
    const reopened=mount({...emptyAnswers(),kind:'beauty',models:[],modelChoice:''},{step:'review',customExclusive:false,personaPhotos:false,modelStepOpen:true});
    assert.match(reopened.form.innerHTML,/data-do="goto" data-id="model"/,'modelStepOpen keeps the cast step and its review row');
    reopened.flow.unmount?.();
    const closed=mount({...emptyAnswers(),kind:'beauty',models:[],modelChoice:''},{step:'review',customExclusive:false,personaPhotos:false,modelStepOpen:false});
    assert.doesNotMatch(closed.form.innerHTML,/data-do="goto" data-id="model"/,'without the flag an untouched request still hides it');
    closed.flow.unmount?.();
    // 첫 화면에서 모델을 고르고 열었는데 쓰던 초안이 지금 의뢰서 몫이면(옛 단계로 쓰던 초안) 초안은 그대로 두고 까닭만 알린다. 이미 고른 모델이면 조용하다.
    const picked={...emptyAnswers(),kind:'beauty',models:['F12'],modelChoice:''},r3=mount(picked,{step:'model',customExclusive:false,personaPhotos:false,castPick:'F13'},{append(){}});
    assert.equal(r3.named['.sx-q-toast']?.textContent,'쓰던 의뢰서를 먼저 열었어요. 고르신 모델은 모델 단계에서 바꿀 수 있어요.');
    assert.deepEqual(picked.models,['F12'],'쓰던 초안의 모델은 그대로다');r3.flow.unmount?.();
    const kept={...emptyAnswers(),kind:'beauty',models:['F13'],modelChoice:''},r4=mount(kept,{step:'model',customExclusive:false,personaPhotos:false,castPick:'F13'},{append(){}});
    assert.notEqual(r4.named['.sx-q-toast']?.textContent,'쓰던 의뢰서를 먼저 열었어요. 고르신 모델은 모델 단계에서 바꿀 수 있어요.','고른 모델이 이미 있으면 알리지 않는다');r4.flow.unmount?.();
  });
});

// GA4: 두 의뢰서 손잡이는 서버가 준 modelStepOpen 불리언만 옮긴다(참일 때만 참 — 다른 값은 거짓).
test('GA4: both request backends carry the server modelStepOpen flag only when it is exactly true',async t=>{
  const room=flag=>projectBackend({project:()=>({revision:1,studio:{request:{answers:{models:[],modelChoice:''},files:[],...(flag===undefined?{}:{modelStepOpen:flag})}}}),csrf:()=>'c',accept(){}});
  assert.equal(room(true).modelStepOpen,true);assert.equal(room(undefined).modelStepOpen,false);assert.equal(room('yes').modelStepOpen,false);
  const json=body=>new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json'}});
  t.mock.method(globalThis,'fetch',async()=>json({draft:{id:'d1',status:'draft',step:'model',csrf:'c',answers:{name:'오미톡',models:[]},files:[],modelStepOpen:true}}));
  assert.equal((await publicBackend()).modelStepOpen,true);
});

// 12-16 바깥 읽기를 늘 막는 쇼핑몰(스마트스토어, 브랜드스토어, 쿠팡)은 주소를 읽어 보지 않고 곧장 캡처 화면을 연다.
// 주소는 의뢰서에 남기고 캡처와 함께 보낸다. 위 막힌 주소 시험들은 그래서 일반 쇼핑몰 주소로 막힘을 만든다.
test('늘 막는 쇼핑몰 주소는 읽어 보지 않고 곧장 캡처로 가며, 그 주소를 의뢰서에 남기고 캡처와 함께 보낸다',async()=>{
  const {captureFirst}=await import('./public/pulse-app/request-draft.mjs');
  for(const url of ['https://smartstore.naver.com/ondo/products/1','https://m.smartstore.naver.com/ondo','https://brand.naver.com/ondo/products/1','https://www.coupang.com/vp/products/1'])assert.equal(captureFirst(url),true,url);
  for(const url of ['https://ondo-shop.co.kr/products/1','https://smartstore.naver.com.example.com/x','https://notcoupang.com/x','not a url'])assert.equal(captureFirst(url),false,url);
  await withCapture(async({open})=>{
    const asked=[],read=async body=>{asked.push(body);return {read:{...structuredClone(READ),url:body.url||''}};};
    const one=open(read);
    // 넓은 창의 옆 띠 한 줄은 본문과 같은 일을 말한다(12-17 Fable 1차). 주소 화면과 이름 적기 화면의 안내는 예전 그대로다.
    const railHint=()=>one.view.innerHTML.match(/<aside class="rail">[\s\S]*?<p class="hint">([^<]*)<\/p>/)?.[1];
    one.press('noaddr');assert.equal(railHint(),'이름과 한 줄을 적으시면 같은 초안을 만듭니다.');
    one.press('toask');assert.equal(railHint(),'주소를 넣으면 칸을 모두 채운 초안을 보여 드립니다.');
    // 12-17(197판 최종 검수 F2): 머리 글과 큰 제목, 설명이 모두 캡처를 말하고, 초점은 캡처 올리기에 둔다(휴대폰 자판이 캡처 줄을 가리지 않는다).
    const focused=[];one.fields['.cap [data-capture]']=flowNode({focus(){focused.push('캡처');}});one.fields['#pq-pn']=flowNode({focus(){focused.push('이름');}});
    one.press('toask');one.fields['#pq-url']=flowNode({value:'smartstore.naver.com/ondo/products/1'});one.submit('[data-ask]');await settled();
    assert.equal(asked.length,0,'주소만으로는 읽으러 가지 않는다');
    assert.equal(one.told.textContent,'캡처로 시작합니다. 이 쇼핑몰은 주소만으로 내용을 불러올 수 없어 캡처 한 장으로 같은 초안을 만듭니다. 캡처가 없으면 아래에 제품 이름과 한 줄만 적어도 됩니다.');
    assert.deepEqual(focused,['캡처'],'이름 칸이 아니라 캡처 올리기에 초점');
    const first=one.view.innerHTML;
    assert.ok(first.includes('<p class="eyebrow">캡처로 시작합니다</p><h1 class="big-line"><span class="l1">캡처 한 장만</span><span class="l2">올려 주시면 됩니다.</span></h1><p class="note">이 쇼핑몰은 주소만으로 내용을 불러올 수 없어 캡처 한 장으로 같은 초안을 만듭니다. 캡처가 없으면 아래에 제품 이름과 한 줄만 적어도 됩니다.</p>'));
    assert.doesNotMatch(first,/class="ask-why"|제품 이름과 한 줄만<\/span>/,'같은 말을 두 번 하지 않고, 이름 적기 제목을 쓰지 않는다');
    assert.equal(railHint(),'캡처를 읽고 칸을 모두 채운 초안을 보여 드립니다.','옆 띠도 이름이 아니라 캡처를 말한다');
    assert.match(first,/<label class="up"><span>캡처 올리기<\/span><input type="file" accept="image\/\*" data-capture/);assert.match(first,/id="pq-pn"/,'이름 칸은 캡처가 없을 때의 길로 아래에 남는다');
    one.choose({width:1000,height:1500});await settled();one.press('capgo');await settled();
    const sent=asked.at(-1);
    assert.ok(sent?.captures,'캡처로 읽었다');
    assert.equal(sent.url,'https://smartstore.naver.com/ondo/products/1','그 주소를 캡처와 함께 보낸다');
    assert.equal(one.answers.pageUrl,'https://smartstore.naver.com/ondo/products/1','의뢰서에도 같은 주소가 남는다');
    one.flow.unmount();
  });
});

// 12-17 Fable 1차: 영어가 같은 그림을 capture와 screenshot으로 섞어 부르고, 쇼핑몰 이름도 세 가지로 적혀 있었다.
test('영어는 캡처를 screenshot 한 낱말로 부르고, 스마트스토어는 Smart Store 한 표기로 적는다',async()=>{
  const en=(await import('./public/pulse-app/i18n/en.mjs')).default,rows=Object.entries(en);
  assert.ok(rows.filter(([ko])=>ko.includes('캡처')).length>20);
  assert.deepEqual(rows.filter(([ko,text])=>(ko.includes('캡처')||ko==='초안을 만듭니다.')&&/\bcaptures?\b/i.test(text)),[]);
  assert.deepEqual(rows.filter(([,text])=>(String(text).match(/smart ?store/gi)||[]).some(name=>name!=='Smart Store')),[]);
});

// 12-16 최종 검수: 만들던 초안에서 주소를 늘 막는 쇼핑몰로 바꿔 다시 읽을 때도 기다리게 하지 않고, 초안을 지킨 채 그 자리에서 캡처를 받는다.
test('초안에서 늘 막는 쇼핑몰 주소로 바꿔 읽으면 제품 칸에 캡처 입구가 서고, 돌아가거나 막혀도 초안은 그대로다',async()=>{
  const SHOP='https://smartstore.naver.com/ondo/products/1';
  await withCapture(async({stage,open})=>{
    const asked=[];let answer=async body=>({read:{...structuredClone(READ),url:body.url||'',name:'온도 핸드크림 30ml'}});
    const one=open(async(body,options)=>{asked.push({body,capture:options.capture});return answer(body);});
    one.press('toask');one.fields['#pq-url']=flowNode({value:'shop.example.com/ondo'});answer=async()=>({read:structuredClone(READ)});one.submit('[data-ask]');await settled();
    assert.equal(one.answers.name,'온도 향수 50ml');assert.equal(one.answers.pageUrl,READ.url);asked.length=0;
    const kept=()=>{assert.equal(one.answers.name,'온도 향수 50ml');assert.equal(one.answers.pageUrl,READ.url);assert.match(one.view.innerHTML,/class="rail-b"/,'초안 화면이다');};
    const product=()=>one.press('open',{open:'product'}),retype=value=>one.host.dispatchEvent({type:'input',target:flowNode({dataset:{pf:'url'},value})});
    product();assert.doesNotMatch(one.view.innerHTML,/data-recap/,'처음 여는 제품 칸에는 캡처 줄이 없다');
    retype('smartstore.naver.com/ondo/products/1');one.press('reread');await settled();
    assert.equal(asked.length,0,'기다리게 하지 않는다');kept();
    assert.match(one.view.innerHTML,/<b>상세페이지 캡처<\/b><span class="recap" data-recap><span>이 페이지는 바깥에서 읽는 것을 막아 두었습니다\. 화면을 캡처해 올려 주시면[^<]*<span class="cap-pc"> 컴퓨터에서는 캡처한 뒤 Ctrl V로[^<]*<\/span><\/span><label class="up"><span>캡처 올리기<\/span>/);
    assert.match(one.told.textContent,/^이 페이지는 바깥에서 읽는 것을 막아 두었습니다\. 화면을 캡처해 올려 주시면/);
    // 캡처를 고르면 먼저 보이고, 돌아가면 보던 제품 칸과 캡처 줄이 그대로 있다.
    one.choose({width:1000,height:1500});await settled();assert.match(one.view.innerHTML,/data-capgo/);
    one.press('capback');kept();assert.match(one.view.innerHTML,/data-recap/);assert.doesNotMatch(one.view.innerHTML,/data-name/);assert.equal(stage.freed,1);
    // 막히면 까닭만 알리고 초안으로 돌아간다. 주소도 바뀌지 않는다.
    for(const [error,why] of [[Object.assign(new Error('늦음'),{name:'AbortError'}),/캡처를 읽는 데 너무 오래 걸렸습니다\. 초안은 그대로입니다\./],[Object.assign(new Error('화면을 새로 고친 뒤 다시 시도해 주세요.'),{status:409}),/화면을 새로 고친 뒤 다시 시도해 주세요\. 초안은 그대로입니다\./],[null,/캡처에서 제품 이름을 찾지 못했습니다\. 초안은 그대로입니다\./]]){
      answer=async()=>{if(error)throw error;return {read:{...structuredClone(READ),ok:false,name:'',reason:'empty'}};};
      product();retype('smartstore.naver.com/ondo/products/1');one.press('reread');one.choose({width:1000,height:1500});await settled();one.press('capgo');await settled();
      assert.equal(asked.at(-1).body.url,SHOP);assert.ok(asked.at(-1).capture);kept();assert.match(one.said(),why);assert.doesNotMatch(one.view.innerHTML,/data-recap/);
    }
    // 그림이 열리기 전에 제품 칸을 닫았으면 초안을 덮지 않는다.
    const slow=later();product();retype('smartstore.naver.com/ondo/products/1');one.press('reread');one.choose({width:900,height:900,wait:slow.wait});one.press('close');slow.open();await settled();kept();assert.doesNotMatch(one.view.innerHTML,/data-capgo/);
    // 읽히면 새로 읽은 이름과 주소로 바뀐다. 컴퓨터에서는 붙여 넣기로도 된다.
    answer=async body=>({read:{...structuredClone(READ),url:body.url||'',name:'온도 핸드크림 30ml'}});
    const paste=()=>document.dispatchEvent({type:'paste',preventDefault(){},clipboardData:{types:['Files'],files:[{type:'image/png',width:800,height:900}]}});
    paste();await settled();assert.doesNotMatch(one.view.innerHTML,/data-capgo/,'초안을 보는 동안의 붙여 넣기는 건드리지 않는다');
    product();retype('smartstore.naver.com/ondo/products/1');one.press('reread');paste();await settled();one.press('capgo');await settled();
    assert.equal(one.answers.name,'온도 핸드크림 30ml');assert.equal(one.answers.pageUrl,SHOP);assert.match(one.view.innerHTML,/class="rail-b"/);
    one.flow.unmount();
  });
});

test('제품 광고 선택은 업종을 고르기 전에도 저장하고 복원하며, 읽어 온 사진만 새 칸으로 옮긴다',async()=>{
  await withFlow(async mount=>{
    const a={...emptyAnswers(),kind:'app',slots:{screens:{files:[{id:'page',source:'page',slot:'screens'},{id:'mine',slot:'screens'}]},logo:{files:[{id:'logo',source:'page'}]}}};
    let saved;
    const first=mount(a,{step:'what',save:async values=>{saved=normalizeRequestAnswers(answersForServer(values));}});
    first.click('group','product');await settled();
    assert.equal(saved.pendingProduct,true);assert.equal(saved.kind,'');
    assert.deepEqual(a.slots.front.files.map(f=>f.id),['page']);
    assert.deepEqual(a.slots.screens.files.map(f=>f.id),['mine']);
    assert.equal(a.slots.logo.files[0].id,'logo');first.flow.unmount();
    const restored=answersFromServer(saved),second=mount(restored,{step:'what'});
    assert.match(second.form.innerHTML,/data-kind-more/);
    second.click('kind','digital');assert.equal(restored.kind,'digital');assert.equal(restored.pendingProduct,false);
    second.flow.unmount();
  });
});
test('B2 세부 업종 없이 제품 광고로 제출해도 페이지 사진은 정면 칸으로 옮긴다',async()=>{
  const {applyRequestAction}=await import('./pulse-requests.mjs');
  const files=['space','screens','scene','logo'].map(slot=>({id:slot,source:'page',slot}));
  files.push({id:'mine',slot:'space'});
  const studio={request:request({status:'writing',files}),assets:structuredClone(files)};
  const answers=answersForServer({...full(),kind:'',pendingProduct:true,slots:{front:{none:true}}});
  applyRequestAction({studio,staff:false,input:{action:'request_submit',answers},stamp:{at:'2026-12-21T00:00:00Z'}});
  assert.equal(studio.request.status,'submitted');
  assert.equal(studio.request.answers.pendingProduct,false);
  for(const list of [studio.request.files,studio.assets]){
    assert.deepEqual(list.map(file=>file.slot),['front','front','front','logo','space']);
  }
  assert.equal(studio.request.answers.slots.front,undefined);
});
test('추천대로 마무리와 빠른 의뢰의 보내기 창에서 보는 사람을 선택 입력한다',async()=>{
  await withFlow(async mount=>{
    const m=mount({...emptyAnswers(),kind:'digital'},{step:'more'});
    assert.match(m.form.innerHTML,/누가 보나요.*data-bind="audience"/s);m.flow.unmount();
  });
  await withDraft(async mount=>{
    const m=mount({...emptyAnswers(),kind:'digital',name:'전자책',package:'s15'},{pageRead:READ,step:'review'});
    m.press('send');assert.match(m.view.innerHTML,/id="pq-audience"/);
    m.host.dispatchEvent({type:'input',target:flowNode({id:'pq-audience',value:'첫 창업자'})});
    assert.equal(answersForServer(m.answers).audience,'첫 창업자');
  });
});

test('B1 설명이나 본문에 나온 사은품은 매장과 앱, 실물 상품의 업종을 바꾸지 않는다',async()=>{
  const {pageFacts}=await import('./pulse-request-read.mjs');
  for(const [type,title,kind] of [['LocalBusiness','오후 카페','place'],['SoftwareApplication','일정 관리','app'],['Product','진정 세럼','beauty'],['Product','수제 비누','living']]){
    const description='PDF 가이드 증정, 전자책 이벤트';
    const page={title,ld:[JSON.stringify({'@type':type,name:title,description})],metas:type==='Product'?{}:{'og:description':description},text:'회원 전용 강의 제공'};
    assert.equal(pageFacts(page,'https://example.com/item').kind,kind,title);
  }
});

test('B1 소개에만 나온 전자책은 AI 분류를 덮지 않고 제목, 주소, 구조화된 디지털 상품은 우선한다',async()=>{
  const {createPulseRequestReader}=await import('./pulse-request-read.mjs');
  const reader=page=>createPulseRequestReader({
    env:{PULSE_READ_ANTHROPIC_API_KEY:'x'.repeat(24)},fetchPage:async()=>({ok:true,...page}),
    fetchImpl:async()=>({ok:true,json:async()=>({stop_reason:'end_turn',content:[{type:'text',text:JSON.stringify({kind:'app',action:'install'})}]})}),
  });
  const app=await reader().read({name:'일정 관리 앱',note:'신규 가입 시 전자책 증정'});
  assert.equal(app.read.ai,true);
  assert.equal(app.read.rec.kind,'app');
  const weak=await reader({title:'일정 관리',metas:{'og:description':'전자책 이벤트'}}).read({url:'https://example.com/item'});
  assert.equal(weak.read.rec.kind,'app');
  for(const page of [
    {title:'습관 기록 PDF'},
    {title:'앱 다운로드',url:'https://synk.im/ai/book'},
    {title:'일정 관리',ld:[JSON.stringify({'@type':'Book'})]},
    {title:'일정 관리',metas:{'product:category':'템플릿'}},
  ]){
    const {read}=await reader(page).read({url:page.url||'https://example.com/item'});
    assert.equal(read.rec.kind,'digital',page.title);
    assert.equal(read.rec.action,'buy');
  }
});

for(const {type,note,ai,expected=ai} of [
  {type:'SoftwareApplication',ai:{name:'PDF 스캐너',kind:'app',action:'install'}},
  {type:'LocalBusiness',ai:{name:'동네 책 카페',kind:'place',action:'visit'}},
  {type:'Product',ai:{name:'원목 책 거치대',kind:'living',action:'buy'}},
  {note:'커피와 디저트',ai:{name:'동네 책 카페',kind:'place',action:'visit'}},
  {ai:{name:'실전 AI PDF 매뉴얼',kind:'app',action:'install'},expected:{kind:'digital',action:'buy'}},
]){
  test(`A1/A2 ${type||(note?'직접 입력':'페이지 제목')} ${ai.name}의 업종과 행동`,async()=>{
    const {createPulseRequestReader}=await import('./pulse-request-read.mjs');
    const reader=createPulseRequestReader({
      env:{PULSE_READ_ANTHROPIC_API_KEY:'x'.repeat(24)},
      fetchPage:async()=>({ok:true,title:ai.name,ld:type?[JSON.stringify({'@type':type,name:ai.name})]:[]}),
      fetchImpl:async()=>({ok:true,json:async()=>({stop_reason:'end_turn',content:[{type:'text',text:JSON.stringify(ai)}]})}),
    });
    const {read}=await reader.read(note?{name:ai.name,note}:{url:'https://example.com/item'});
    assert.equal(read.ai,true);
    assert.equal(read.rec.kind,expected.kind);
    assert.equal(read.rec.action,expected.action);
  });
}

test('책과 강의는 상세 주소, 메타, 직접 입력에서 디지털 상품으로 읽고 직원 요약에도 같은 이름이 나온다',async()=>{
  const {guessKind,pageFacts,plainRec}=await import('./pulse-request-read.mjs');
  const {guessGroup}=await import('./public/pulse-app/request-data.mjs');
  for(const term of ['책','전자책','온라인 강의','바이브 코딩 매뉴얼','E-book','digital course','template']){
    assert.equal(guessGroup(term+' 앱'),'product');
    assert.equal(guessKind(term+' 앱 다운로드'),'digital');
    assert.equal(pageFacts({title:'앱 다운로드',metas:{'og:description':term}},'https://example.com').kind,'digital');
    assert.equal(pageFacts({title:'앱 다운로드'},'https://example.com/'+encodeURIComponent(term)).kind,'digital');
  }
  assert.equal(guessKind('책상 조명'),'living');
  assert.equal(plainRec('digital').action,'buy');
  const answers=normalizeRequestAnswers(answersForServer({...full(),kind:'digital'}),{strict:true});
  assert.match(briefRows(answers)[0].value,/책\u00a0·\u00a0강의\u00a0·\u00a0디지털 상품/);
  const model=deskModel({id:'p',title:'강의',studio:{assets:[],request:request({answers})}});
  assert.match(model.brief[0][1],/책\u00a0·\u00a0강의\u00a0·\u00a0디지털 상품/);
});
test('SVG 로고는 파일명 또는 MIME으로 구별하며 픽셀 수와 관계없이 선명하다고 안내한다',async()=>{
  const {photoAdvice}=await import('./public/pulse-app/request-data.mjs'),{setLocale}=await import('./public/pulse-app/i18n.mjs');
  for(const file of [{type:'image/svg+xml'},{fileName:'logo.SVG'}]){
    assert.deepEqual(photoAdvice(12,12,'logo',file),{state:'good',text:'벡터 파일(SVG) · 어떤 크기에서도 선명하게 얹을 수 있어요'});
  }
  assert.equal(photoAdvice(12,12,'logo',{name:'logo.png'}).state,'note');
  try{await setLocale('en');assert.match(photoAdvice(0,0,'logo',{name:'logo.svg'}).text,/sharp at any size/);}finally{await setLocale('ko');}
});
test('업로드 순서와 무관하게 가장 작은 사진과 주의할 장수를 표시하고, 모르는 크기는 양호로 세지 않는다',async()=>{
  const {slotPhotoAdvice}=await import('./public/pulse-app/request-data.mjs');
  const files=[300,1400,2400].map(width=>({width,height:200,fileName:width+'.jpg'}));
  for(const list of [files,[...files].reverse()]){
    const status=slotPhotoAdvice(list,'photo');assert.equal(status.state,'note');
    assert.match(status.text,/3개 중 2개 확인 필요.*300.jpg.*300 × 200.*작은 사진/);
  }
  assert.match(slotPhotoAdvice([files[2],files[2]],'photo').text,/2개 모두/);
  assert.equal(slotPhotoAdvice([files[2],{}],'photo'),null);
});
test('직원에게 내려가는 자료 메모의 중복 서술어만 고치고 원본은 보존한다',async()=>{
  const {requestView}=await import('./pulse-requests.mjs');
  const note={summary:'자료를 아직 모았어요 못했어요.',risks:['아직 모았어요 못했어요','자료를 모았어요.']};
  const view=requestView({request:request({notes:[note]})},{staff:true});
  assert.equal(view.notes[0].summary,'자료를 아직 모으지 못했어요.');
  assert.deepEqual(view.notes[0].risks,['아직 모으지 못했어요','자료를 모았어요.']);
  assert.notEqual(view.notes[0].summary,note.summary);
});
