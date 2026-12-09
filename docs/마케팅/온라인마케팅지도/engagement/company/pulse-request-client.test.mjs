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
  assert.ok(flow.includes("const group=slotsFor(a.kind),slots=group.filter(slot=>slot.id!=='sound'||!pkgOf(a)?.photo||filesOf(a,slot.id).length);"),'no sound slot for photos, unless a sound file is already there to see and remove');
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
  assert.match(html,/data-form="ask" data-id="a"/);assert.match(html,/끝 화면에 얹어요/);assert.match(html,/「받은 것」에 답했어요/,'an answered ask is a line in the journal');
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
  // 12-08 3축 개편 · 12-09 2팀 + 솔로 3인: 고객의 「다른 모델로 바꾸기」는 아이돌 8명 · 전속 솔로 모델 3명 + 오리지널 캐릭터 5종(16)만 — 예전 일반 모델과 퇴역한 다섯 명은 내놓지 않는다.
  assert.match(dialogContent('recast'),/data-form="recast"/);assert.equal(dialogContent('recast').split('name="modelId"').length-1,ACTIVE_ROSTER_MODELS.length);assert.equal(ACTIVE_ROSTER_MODELS.length,16);
  for(const id of ['F09','F10','F11','M09','M10',...['M01','M02','M04','M05','M06','F01','F02','F03','F04','F05','F06','F07']])assert.doesNotMatch(dialogContent('recast'),new RegExp(`value="${id}"`),id);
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
    // 12-09 음료 · 식품 추천 넷의 첫 사람은 전속 솔로 모델 윤슬이다 — 솔로 모델도 아이돌 탭의 큰 칸에 선다.
    assert.equal(caption(),'윤슬 · 시크하고 맑은 칼단발 솔로 모델');assert.doesNotMatch(mon.innerHTML,/data-portrait-name aria-hidden="true">맞춤 인물/);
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
