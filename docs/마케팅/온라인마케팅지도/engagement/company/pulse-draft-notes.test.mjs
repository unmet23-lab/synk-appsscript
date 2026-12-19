// 12-19 리허설: 보내기 전 1차안 의견이 브라우저를 닫으면 사라지던 것(이 기기에 보관)과, 따로 보내지 않은 글 콘티가 「확인함」으로 보이던 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {saveDraftNotes,readDraftNotes,forgetDraftNotes}=await import('./public/pulse-app/production-ui.mjs');
const {roomModel,draftModel}=await import('./public/pulse-app/room-view.mjs');
const {roomView,draftView}=await import('./public/pulse-app/film-views.mjs');
const {setLocale}=await import('./public/pulse-app/i18n.mjs');
const {emptyAnswers}=await import('./public/pulse-app/request-data.mjs');

const KEY='synk-pulse-draft-notes:p1:',NOW=Date.parse('2026-12-19T05:00:00Z');
function shelf(t,{broken=false}={}){
  const map=new Map(),stop=()=>{throw new Error('저장소를 쓸 수 없어요');};
  const before=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const store=broken?{get length(){return stop();},key:stop,getItem:stop,setItem:stop,removeItem:stop}:{get length(){return map.size;},key:i=>[...map.keys()][i]??null,getItem:key=>map.get(key)??null,setItem:(key,value)=>{map.set(key,String(value));},removeItem:key=>{map.delete(key);}};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:store});
  t.after(()=>{if(before)Object.defineProperty(globalThis,'localStorage',before);else delete globalThis.localStorage;});
  return map;
}
const model=(extra={})=>({round:1,cuts:[{id:'s1'},{id:'s2'},{id:'s3'}],approved:false,feedbackAt:'',...extra});
const cells=map=>[...map.keys()].filter(key=>/:(?:cut|part):/.test(key)).length;
const NOTES={state:[{react:'ok',note:''},{react:'fix',note:'병을 더 크게'},{react:'',note:''}],parts:{look:{react:'fix',note:'조금 더 밝게'},sound:{react:'',note:''}},at:1};

test('보내기 전 의견은 같은 프로젝트의 같은 판을 다시 열 때 컷과 칸, 보던 자리까지 되살아난다',t=>{
  const map=shelf(t);
  assert.equal(readDraftNotes('p1',()=>assert.fail('보관한 것이 없으면 판을 짜지 않는다')),null);
  assert.equal(saveDraftNotes('p1',model(),NOTES,NOW),true);
  assert.deepEqual(readDraftNotes('p1',()=>model(),NOW+60000),{state:NOTES.state,parts:{look:NOTES.parts.look},at:1});
  assert.equal(readDraftNotes('p2',()=>model(),NOW),null,'다른 프로젝트에는 없다');assert.equal(readDraftNotes('p',()=>assert.fail('이름 앞부분만 같은 프로젝트'),NOW),null);
  // 되살린 값을 화면이 그 자리에서 고쳐도 고친 글이 남는다
  const kept=readDraftNotes('p1',()=>model(),NOW);kept.state[1].note='병을 조금만 크게';kept.parts.look.note='그대로';assert.equal(saveDraftNotes('p1',model(),kept,NOW+1),true);
  const again=readDraftNotes('p1',()=>model(),NOW+2);assert.equal(again.state[1].note,'병을 조금만 크게');assert.equal(again.parts.look.note,'그대로');
  // 컷은 자리가 아니라 id로 찾는다
  assert.deepEqual(readDraftNotes('p1',()=>model({cuts:[{id:'s2'},{id:'s9'}]}),NOW+2).state,[{react:'fix',note:'병을 조금만 크게'},{react:'',note:''}]);
  // 마지막에 쓴 칸을 거둬도 보던 자리는 남는다
  const seat=(notes,at)=>({state:['가','나',''].map((note,i)=>notes.includes(i)?{react:'fix',note}:{react:'',note:''}),parts:{},at});
  for(const [notes,at] of [[[0],0],[[0,1],1],[[0],1]])saveDraftNotes('p9',model(),seat(notes,at),NOW);assert.equal(readDraftNotes('p9',()=>model(),NOW).at,1);forgetDraftNotes('p9');
  // 남긴 의견을 모두 거두면 보관한 것도 지운다
  readDraftNotes('p1',()=>model(),NOW+2);assert.equal(saveDraftNotes('p1',model(),{state:[{react:'',note:' '},{react:'',note:''},{react:'',note:''}],parts:{},at:0},NOW),true);
  assert.equal(map.size,0);
});

test('새 판, 답을 보낸 판, 확인한 판, 30일이 지난 것, 깨진 값은 되살리지 않고 지운다',t=>{
  const map=shelf(t);
  for(const [why,now,next] of [['새 판',NOW,model({round:2})],['의견을 보낸 판',NOW,model({feedbackAt:'2026-12-19T05:01:00Z'})],['확인한 판',NOW,model({approved:true})],['30일이 지남',NOW+31*86400000,model()]]){
    saveDraftNotes('p1',model(),NOTES,NOW);assert.equal(cells(map),3,why);assert.equal(readDraftNotes('p1',()=>next,now),null,why);assert.equal(map.size,0,why);forgetDraftNotes('p1');
  }
  for(const raw of ['{','null','[]','"글"','{"react":"x","note":7,"savedAt":'+NOW+'}',JSON.stringify({react:'ok',note:'',savedAt:'어제'}),JSON.stringify({react:'ok',note:''})]){
    map.set(KEY+'1:cut:s1',raw);assert.equal(readDraftNotes('p1',()=>model(),NOW),null,raw);assert.equal(map.size,0,raw);
  }
  // 깨진 칸 하나가 다른 칸을 버리지 않는다
  saveDraftNotes('p1',model(),NOTES,NOW);map.set(KEY+'1:cut:s1','{');assert.deepEqual(readDraftNotes('p1',()=>model(),NOW).state.map(item=>item.note),['','병을 더 크게','']);forgetDraftNotes('p1');
  // 판을 아직 못 읽었으면 지우지 않고 기다린다
  saveDraftNotes('p1',model(),NOTES,NOW);assert.equal(readDraftNotes('p1',()=>null,NOW),null);assert.equal(cells(map),3);
  // 연결 닫기: 그 주문의 의견만 지운다 — 같은 브라우저에서 쓰던 다른 주문의 글과 다른 기억은 둔다
  saveDraftNotes('p2',model(),NOTES,NOW);map.set('pulse-journal-seen:customer:customer:p1','1');forgetDraftNotes('p1');forgetDraftNotes('');
  assert.deepEqual([...map.keys()].filter(key=>key.startsWith(KEY)),[]);assert.equal(cells(map),3);assert.equal(map.has('pulse-journal-seen:customer:customer:p1'),true);assert.equal(readDraftNotes('p2',()=>model(),NOW).state[1].note,'병을 더 크게');
});

test('탭 둘: 앞 판을 열어 둔 탭은 뒤 판의 글에 닿지 않고, 같은 판의 다른 컷 의견은 함께 남는다',async t=>{
  const map=shelf(t),other=await import('./public/pulse-app/production-ui.mjs?tab=other'),say=(i,note)=>({state:[0,1,2].map(n=>n===i?{react:'fix',note}:{react:'',note:''}),parts:{},at:i});
  const second=()=>[...map].filter(([key])=>key.startsWith(KEY+'2:'));
  // 새 탭(2판)이 쓴 글은 1판을 보던 탭이 읽고, 쓰고, 보내거나 버려도 그대로다
  other.saveDraftNotes('p1',model({round:2}),NOTES,NOW);const kept=second();assert.equal(cells(map),3);
  assert.equal(readDraftNotes('p1',()=>model(),NOW),null);saveDraftNotes('p1',model(),say(0,'앞 판 글'),NOW);forgetDraftNotes('p1',1);readDraftNotes('p1',()=>model({feedbackAt:'2026-12-19T05:01:00Z'}),NOW);
  assert.deepEqual(second(),kept);assert.equal(map.size,kept.length,'앞 판 글은 앞 판의 자리에서 지워진다');
  forgetDraftNotes('p1');other.forgetDraftNotes('p1');assert.equal(map.size,0);
  // 두 탭이 빈 판을 함께 열고 서로 다른 컷과 칸에 쓴다
  const notes=()=>{const value=readDraftNotes('p1',()=>model(),NOW);return value&&[...value.state.map(item=>item.note),value.parts.look?.note||''];};
  saveDraftNotes('p1',model(),say(0,'가'),NOW);other.saveDraftNotes('p1',model(),{...say(1,'나'),parts:{look:{react:'fix',note:'밝게'}}},NOW);
  saveDraftNotes('p1',model(),say(0,'가 고침'),NOW);
  // 제 글을 모두 거두면 제 칸만 지워진다
  other.saveDraftNotes('p1',model(),say(-1,''),NOW);assert.equal(cells(map),1);
  other.saveDraftNotes('p1',model(),say(1,'나'),NOW);assert.deepEqual(notes(),['가 고침','나','','']);
  // 다른 탭이 거둔 칸에 같은 반응을 다시 남겨도 남는다
  map.clear();forgetDraftNotes('p1');other.forgetDraftNotes('p1');const ok=on=>({state:[{react:on?'ok':'',note:''},{react:'',note:''},{react:'',note:''}],parts:{},at:0}),read=side=>side.readDraftNotes('p1',()=>model(),NOW)?.state[0].react??'';
  const here={readDraftNotes,saveDraftNotes};other.saveDraftNotes('p1',model(),ok(true),NOW);assert.equal(read(here),'ok');other.saveDraftNotes('p1',model(),ok(false),NOW);assert.equal(map.size,0);assert.equal(read(here),'');
  assert.equal(here.saveDraftNotes('p1',model(),ok(true),NOW),true);assert.equal(read(other),'ok');
  // 이 화면에 아직 남아 있는 글은 다른 탭이 거뒀어도 다음 저장에 함께 남는다
  other.saveDraftNotes('p1',model(),ok(false),NOW);const still=ok(true);still.state[1]={react:'fix',note:'라벨'};here.saveDraftNotes('p1',model(),still,NOW);assert.deepEqual(other.readDraftNotes('p1',()=>model(),NOW).state.map(item=>item.react),['ok','fix','']);
  // 한계: 한 탭에서 그 판을 보내면(forgetDraftNotes) 다른 탭에만 있던 칸도 함께 지워진다 — 보낸 판은 닫혀 더 보낼 곳이 없다
  map.clear();forgetDraftNotes('p1');other.forgetDraftNotes('p1');here.saveDraftNotes('p1',model(),say(0,'가'),NOW);other.saveDraftNotes('p1',model(),say(1,'나'),NOW);assert.equal(cells(map),2);forgetDraftNotes('p1',1);assert.equal(map.size,0);
  // 만료로 사라진 칸도 다시 남길 수 있다
  saveDraftNotes('p1',model(),ok(true),NOW);
  assert.equal(readDraftNotes('p1',()=>model(),NOW+31*86400000),null);assert.equal(map.size,0);saveDraftNotes('p1',model(),ok(true),NOW+31*86400000);assert.equal(cells(map),1);
});

test('저장소를 쓸 수 없는 브라우저에서는 조용히 화면 기억만으로 움직인다',t=>{
  shelf(t,{broken:true});
  assert.equal(saveDraftNotes('p1',model(),NOTES,NOW),false);assert.equal(readDraftNotes('p1',()=>model(),NOW),null);assert.doesNotThrow(()=>{forgetDraftNotes('p1');forgetDraftNotes('p1',1);});
});

test('앱 잇기: 손님 방에서만 보관하고, 버리기는 보던 판까지, 연결 닫기는 그 주문의 것을 지우며, 보관된 의견만 있으면 창을 닫을 때 묻지 않는다',()=>{
  const app=readFileSync(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8');
  assert.match(app,/keepsDraftNotes=\(\)=>s\.mode==='customer'&&!demo&&!!s\.project\?\.id;/);
  assert.match(app,/syncJournalSeen\(\);syncDraftNotes\(\);/);
  assert.match(app,/drafts\.clear\(\);if\(keepsDraftNotes\(\)\)forgetDraftNotes\(s\.project\.id,draftModel\(s\.project\)\?\.round\?\?0\);closeDialog\(\);next\(\);/);
  assert.match(app,/if\(keepsDraftNotes\(\)\)forgetDraftNotes\(s\.project\.id\);resetContext\(\);/);
  assert.match(app,/\[\.\.\.drafts\.values\(\)\]\.some\(entry=>!entry\.saved\)/);
});

// app.mjs의 두 함수를 그대로 잘라 돌린다: 화면(mountDraft)과 서버(mutate)만 바꿔 끼운다.
function draftScreen({project,round}){
  const app=readFileSync(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8').replace(/\r\n/g,'\n'),from=app.indexOf('const draftNotesKey='),to=app.indexOf('\n}\n',app.indexOf('function mountDraftScreen('))+3;
  const closer=app.match(/^function closeDialog\(\).*$/m)[0],cancel=app.match(/if\(\['close-dialog','leave-cancel'\]\.includes\(action\)\)\{.*?return;\}/)[0];
  assert.ok(from>0&&to>from);
  const env={s:{mode:'customer',project,tab:'draft'},demo:null,drafts:new Map(),main:{},identity:()=>'customer:customer:p1',now:round,hooks:null,sent:[],fail:false,t:text=>text,saveDraftNotes:(id,now,value)=>saveDraftNotes(id,now,value),readDraftNotes,forgetDraftNotes,
    goRoom(){},dialogs:[],dialog:{open:false,close(){this.open=false;}},scheduleApply(){env.syncDraftNotes();},openDialog(kind){env.dialogs.push(kind);env.dialog.open=true;},studioAction:(...call)=>{env.sent.push(call);},confirmAction:null,draftHandle:null};
  env.draftModel=()=>env.now;env.mountDraft=(_host,_model,hooks)=>{env.hooks=hooks;return {stop(){}};};
  env.mutate=async(run,{after})=>{run();if(!env.fail)after?.();};
  return Object.assign(env,new Function('env',`with(env){${app.slice(from,to)}${closer}\nconst press=action=>{${cancel}};return {syncDraftNotes,mountDraftScreen,closeDialog,press};}`)(env));
}
const blank=()=>[0,1,2].map(()=>({react:'',note:''}));

test('앱: 의견을 보내거나 승인하면 이 기기의 것도 지우고, 보내지 못했으면 남기며, 다시 열면 되살린다',async t=>{
  const map=shelf(t),round=model({kind:'script'}),state=blank();state[1]={react:'fix',note:'병을 더 크게'};
  for(const [why,act] of [['의견 보내기',hooks=>hooks.onSend(state,{})],['승인',hooks=>hooks.onApprove([{react:'ok',note:''},...blank().slice(1)],{})]]){
    const screen=draftScreen({project:{id:'p1'},round});screen.mountDraftScreen(round,false);screen.hooks.onChange(state,1,{});
    assert.equal(cells(map),1,why);assert.equal(screen.drafts.size,1,why);assert.equal([...screen.drafts.values()][0].saved,true,why);
    screen.fail=true;await act(screen.hooks);assert.equal(cells(map),1,why+' 실패');assert.equal(screen.drafts.size,1,why+' 실패');
    // 새로 연 브라우저: 화면 기억 없이 보관한 것에서 되살아난다
    const again=draftScreen({project:{id:'p1'},round});again.syncDraftNotes();assert.deepEqual([...again.drafts.values()][0].state[1],{react:'fix',note:'병을 더 크게'},why);
    screen.fail=false;await act(screen.hooks);assert.equal(screen.sent.length,2,why);assert.equal(map.size,0,why);assert.equal(screen.drafts.size,0,why);
  }
});

test('앱: 장면 이미지 판의 승인은 확인 창에서 누른 뒤에만 가고, 그만두거나 서버가 받지 않으면 쓰던 글이 그대로 남는다',async t=>{
  const map=shelf(t),round=model({kind:'images'}),state=blank();state[0]={react:'ok',note:''};
  const screen=draftScreen({project:{id:'p1',studio:{request:{paymentFlow:true,answers:{package:'s15'}}}},round});screen.mountDraftScreen(round,false);screen.hooks.onChange(state,0,{});
  const there=why=>{assert.equal(cells(map),1,why);assert.equal(screen.drafts.size,1,why);};
  screen.hooks.onApprove(state,{});assert.deepEqual(screen.dialogs,['confirm']);assert.equal(screen.sent.length,0,'누르기 전에는 보내지 않는다');
  assert.equal(screen.dialog.open,true);screen.press('close-dialog');assert.equal(screen.dialog.open,false);assert.equal(screen.sent.length,0);there('확인 창에서 그만둠');screen.hooks.onApprove(state,{});
  screen.fail=true;await screen.confirmAction();assert.deepEqual(screen.sent,[['approve_draft',{round:1,terms:true}]]);there('서버가 받지 않음');
  screen.fail=false;await screen.confirmAction();assert.equal(map.size,0);assert.equal(screen.drafts.size,0);
  // 보내는 사이 다른 탭이 새 판에 쓴 글은 지우지 않는다
  screen.hooks.onChange(state,0,{});map.set(KEY+'2:cut:s1',JSON.stringify({react:'fix',note:'새 판 글',savedAt:NOW}));await screen.confirmAction();assert.deepEqual([...map.keys()],[KEY+'2:cut:s1']);
});

test('앱: 다른 탭에서 답을 보냈거나 새 판이 오면 쓰던 글을 화면 기억에서도 내려 창을 닫을 때 묻지 않는다',t=>{
  const map=shelf(t),round=model({kind:'script'}),state=blank();state[0]={react:'ok',note:''};
  for(const next of [model({round:2}),model({approved:true}),model({feedbackAt:'2026-12-19T05:01:00Z'})]){
    const screen=draftScreen({project:{id:'p1'},round});screen.mountDraftScreen(round,false);screen.hooks.onChange(state,0,{});
    screen.syncDraftNotes();assert.equal(screen.drafts.size,1,'같은 판이면 그대로');
    screen.now=null;screen.syncDraftNotes();assert.equal(screen.drafts.size,1,'판을 못 읽었으면 기다린다');
    screen.now=next;screen.syncDraftNotes();assert.equal(screen.drafts.size,0);assert.equal(map.size,0);
  }
  // 모두 거두면 화면 기억과 보관한 것이 함께 빈다
  const screen=draftScreen({project:{id:'p1'},round});screen.mountDraftScreen(round,false);screen.hooks.onChange(state,0,{});screen.hooks.onChange(blank(),0,{});assert.equal(screen.drafts.size,0);assert.equal(map.size,0);
});

// ── 글 콘티 칸 ──
const at='2026-12-18T01:00:00.000Z',snap=(id,extra={})=>({id,revision:1,title:'컷',description:'병을 딴다',duration:3,...extra});
const project=rounds=>({id:'p1',title:'봄볕 탄산수',stage:'planning',revision:3,versions:[],messages:[],requestFlow:true,
  studio:{assets:[{id:'a1',mimeType:'image/png',url:'/pulse/api/studio/media/a1'}],scenes:[],comments:[],sceneReviews:[],strategy:{revision:1,data:{},request:null,confirmation:null},
    request:{status:'confirmed',number:'P-1219-AB12',submittedAt:at,answers:{...emptyAnswers(),name:'봄볕 탄산수',kind:'food',channels:['shorts'],package:'s15',modelChoice:'none'},files:[],asks:[],paymentFlow:true,payment:{status:'confirmed'},rounds,
      directionProposal:{round:1,status:'chosen',options:[{id:'o1',name:'두 번',sentence:'',flow:[],why:''}],chosenId:'o1'}}}});
const script=(extra={})=>({round:1,kind:'script',sentAt:at,oneLine:'첫 모금',note:'',scenes:[snap('s1')],...extra});
const images=(round,extra={})=>({round,kind:'images',sentAt:at,oneLine:'첫 모금',note:'',scenes:[snap('s1',{assetId:'a1'})],...extra});
const chip=html=>/<span class="sx-fold is-status([^"]*)"><span class="sx-fold-ico">(?:(?!<\/svg>).)*<\/svg><\/span><span class="sx-fold-t"><small>(?:글 콘티|Written storyboard|Script)[^<]*<\/small><span>([^<]*)<\/span>/.exec(html);

test('글 콘티 칸: 따로 보낸 적이 없으면 「장면 이미지와 함께」, 의견만 받은 판은 「의견 보냄」, 손님이 실제로 확인한 판만 「확인함」',()=>{
  for(const [why,rounds,word,done] of [
    ['장면 이미지 판으로 바로 감',[images(1)],'장면 이미지와 함께',false],
    ['장면 이미지 판을 확인함',[images(1,{approvedAt:at})],'장면 이미지와 함께',false],
    ['보냈지만 답 없이 장면 이미지 판이 옴',[script(),images(2)],'장면 이미지와 함께',false],
    ['의견을 받고 장면 이미지 판이 옴',[script({feedbackAt:at,changes:1}),images(2)],'의견 보냄',false],
    ['의견을 반영한 장면 이미지 판을 확인함',[script({feedbackAt:at,changes:1}),images(2,{approvedAt:at})],'확인함',true],
    ['글 콘티를 확인함',[script({approvedAt:at}),images(2)],'확인함',true],
  ]){
    const p=project(rounds),room=roomModel(p),draft=draftView(draftModel(p),{room});
    for(const [where,html] of [['현황판',roomView(room)],['1차안',draft]]){
      const found=chip(html);assert.ok(found,`${why} · ${where}`);assert.equal(found[2],word,`${why} · ${where}`);assert.equal(found[1].includes('is-done'),done,`${why} · ${where}`);
    }
  }
});

test('글 콘티 칸의 새 말은 영어 사전에도 있다',async()=>{
  await setLocale('en');
  try{const p=project([images(1)]),html=roomView(roomModel(p));assert.match(html,/>With the still images</);assert.doesNotMatch(html,/장면 이미지와 함께/);}
  finally{await setLocale('ko');}
});
