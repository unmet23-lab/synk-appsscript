import test from 'node:test';
import assert from 'node:assert/strict';
import {createMiniWindow, MiniEvent} from './fixtures/mini-dom.mjs';
import {createIdeaView} from '../renderer/office-idea-view.mjs';

const officeRoom = {visible:true, tasking:{}, chat:{sel:'all'}};
const idle = {ok:true, phase:'idle', active:false, topic:'', total:0, answered:0, team:[]};
const employee = {name:'기획 직원', model:'qwen3.8:27b', role:'employee'};
const running = {...idle, phase:'collecting', active:true, topic:'직원 아이디어', team:[employee], total:2, answered:1};
const completed = {...running, phase:'completed', active:false, answered:2, result:{
  firstChoice:{label:'B',reason:'시작 비용이 낮습니다.'}, consensus:['소규모로 시작한다.'], conflicts:[], risks:['인원 부족'],
  rejected:[{label:'A',reason:'준비 시간이 더 듭니다.'}],
  candidates:[{label:'A',text:'주말 모임',count:1,sources:[employee]},
    {label:'B',text:'점심 독서반',count:1,sources:[{...employee,name:'실행 직원'}]}],
}};
const settle = () => new Promise(resolve => setImmediate(resolve));
function setup(t, api = {}) {
  const {window, document} = createMiniWindow();
  const host = document.createElement('div');
  document.body.append(host);
  const callbacks = new Set(), timers = new Map(), calls = [];
  let reply = idle;
  window.setTimeout = fn => { const id = Symbol(); timers.set(id,fn); return id; };
  window.clearTimeout = id => timers.delete(id);
  window.synkDesktop = {onAuthChanged(fn){callbacks.add(fn); return ()=>callbacks.delete(fn);},office:{
    ideaSnapshot(){calls.push('snapshot');return reply;},
    ideaStart(topic){calls.push(['start',topic]);return reply={...running,topic};},
    ideaCancel(){calls.push('cancel');return reply={...running,phase:'cancelled',active:false};},
    ideaResume(){calls.push('resume');return reply={...running,phase:'synthesizing'};},
    ...api,
  }};
  const view = createIdeaView(host,window);
  t.after(()=>view.dispose());
  const role = name => document.querySelector('[data-idea-role="'+name+'"]');
  async function show(room = officeRoom) { view.render(room,true); await settle(); }
  async function poll(){const [id,fn]=[...timers][0];timers.delete(id);fn();await settle();}
  function auth(state){for(const fn of callbacks)fn(state);}
  return {window,document,view,role,show,poll,auth,calls,timers,callbacks,
    set:next=>{reply=next;},submit:()=>role('composer').dispatchEvent(new MiniEvent('submit',{cancelable:true}))};
}

test('개인판의 사무실 업무가 열릴 때만 패널과 상태 읽기를 시작한다', async t => {
  const s=setup(t);
  await s.show({visible:true});
  await s.show({...officeRoom,chat:{sel:'lobby'}});
  assert.deepEqual(s.calls,[]);
  assert.equal(s.role('panel'),null);
  await s.show(); await s.show();
  assert.deepEqual(s.calls,['snapshot']);
  assert.equal(s.role('panel').hidden,false);
  assert.match(s.role('panel').textContent,/아이디어 띵킹/);
  assert.doesNotMatch(s.role('panel').textContent, /qwen/, 'the first empty panel does not show the raw model id (GPT 검수 GA6)');
  assert.match(s.role('panel').textContent,/로컬 AI/);
});

test('주제 입력부터 취소, 이어가기, 팀장 추천과 출처 복원까지 연결된다', async t => {
  const s=setup(t);
  await s.show();s.role('topic').value='  우리 동네 책모임  ';s.submit();await settle();
  assert.deepEqual(s.calls.at(-1),['start','우리 동네 책모임']);
  assert.match(s.role('status').textContent,/기획 직원/);
  assert.equal(s.role('cancel').hidden,false);
  s.role('cancel').click();await settle();
  assert.equal(s.role('resume').hidden,false);
  s.role('resume').click();await settle();
  s.set(completed);await s.poll();
  assert.match(s.role('first-choice').textContent,/점심 독서반/);
  assert.match(s.role('first-choice').textContent,/실행 직원/);
  assert.match(s.role('candidate').textContent,/준비 시간이 더 듭니다/);
  assert.match(s.role('result').textContent,/인원 부족/);
  assert.equal(s.timers.size,0);
});

test('앱 재시작 뒤 저장된 미완료 회차는 직원 호출 없이 이어가기 단추부터 보인다',async t=>{
  const s=setup(t);s.set({...running,active:false});await s.show();
  assert.deepEqual(s.calls,['snapshot']);
  assert.equal(s.role('resume').hidden,false);
  assert.equal(s.role('cancel').hidden,false);
  assert.equal(s.role('new-topic').hidden,true);
  assert.equal(s.timers.size,0);
  s.role('resume').click();await settle();
  s.set(completed);await s.poll();
  assert.match(s.role('first-choice').textContent,/실행 직원/);
});

for (const phase of ['collecting','synthesizing']) {
  test('중단된 '+phase+'의 모델이 바뀌면 기존 주제를 보존하고 취소 뒤 새 주제를 연다',async t=>{
    const s=setup(t,{ideaResume:()=>({ok:false,code:'LOCAL_MODEL_CHANGED'})});
    s.set({...running,phase,active:false});await s.show();
    s.role('resume').click();await settle();
    assert.match(s.role('error').textContent,/모델.*바뀌|모델.*변경/);
    assert.match(s.role('status').textContent,/직원 아이디어/);
    assert.equal(s.role('cancel').hidden,false);
    assert.equal(s.role('resume').hidden,false);
    assert.equal(s.role('new-topic').hidden,true);
    s.role('cancel').click();await settle();
    assert.equal(s.role('cancel').hidden,true);
    s.role('new-topic').click();
    assert.equal(s.role('composer').hidden,false);
  });
}

test('접근 권한이 회수되면 앞서 표시한 회원과 주제, 초안을 즉시 제거한다',async t=>{
  const s=setup(t);s.set(running);await s.show();
  s.set({ok:false,code:'NOT_ALLOWED'});await s.poll();
  assert.equal(s.role('status').textContent,'');
  assert.equal(s.role('result').textContent,'');
  assert.ok(s.role('panel').hidden || s.role('composer').hidden);
  assert.equal(s.timers.size,0);
});

test('처음 저장 상태를 읽기 전에는 이미 진행 중일 수 있는 새 회의를 시작하지 않는다',async t=>{
  let finish;
  const s=setup(t,{ideaSnapshot:()=>new Promise(resolve=>{finish=resolve;})});
  await s.show();
  assert.equal(s.role('composer').hidden,true);
  finish(running);await settle();
  assert.equal(s.role('cancel').hidden,false);
  assert.equal(s.role('composer').hidden,true);
});

test('잠시 끊긴 진행 조회를 다시 시도해 저장된 추천을 표시한다',async t=>{
  let n=0;
  const s=setup(t,{ideaSnapshot:()=>{
    n++;
    if(n===2)throw Error('일시적 읽기 오류');
    return n===1 ? running : completed;
  }});
  await s.show();await s.poll();
  assert.equal(s.timers.size,1);
  await s.poll();
  assert.match(s.role('first-choice').textContent,/점심 독서반/);
  assert.equal(s.timers.size,0);
});

test('동일 로그인 상태를 다시 발행해도 입력 중인 주제를 보존한다',async t=>{
  const s=setup(t);
  const auth={status:'signed-in',signedIn:true,account:{synk_user_id:'member-a'},sessionGeneration:1};
  s.auth(auth);await s.show();
  s.role('topic').value='작성 중인 초안';
  s.auth({...auth});await settle();
  assert.equal(s.role('topic').value,'작성 중인 초안');
  s.auth({...auth,account:{synk_user_id:'member-b'},sessionGeneration:2});await settle();
  assert.equal(s.role('topic').value,'');
});

test('키보드로 취소하면 나타난 이어가기 단추로 포커스가 이동한다',async t=>{
  const s=setup(t);s.set(running);await s.show();s.role('panel').open=true;
  s.role('cancel').focus();s.role('cancel').click();await settle();
  assert.ok(s.document.activeElement === s.role('resume'), '이어가기 단추에 포커스가 있어야 합니다');
});

test('처음 상태 요청이 실패해도 새 회의 시작을 막고 상태를 다시 읽는다',async t=>{
  let calls=0;
  const s=setup(t,{ideaSnapshot:()=>++calls===1?{ok:false,code:'IDEA_ERROR'}:completed});
  await s.show();assert.equal(s.role('composer').hidden,true);
  assert.equal(s.timers.size,1);await s.poll();
  assert.match(s.role('first-choice').textContent,/점심 독서반/);
});

test('형식이 깨진 진행 조회는 마지막으로 확인한 상태를 보존하고 다시 읽는다',async t=>{
  const s=setup(t);s.set(running);await s.show();
  s.set({ok:true});await s.poll();
  assert.equal(s.role('cancel').hidden,false);
  assert.equal(s.timers.size,1);
  s.set(completed);await s.poll();
  assert.match(s.role('first-choice').textContent,/점심 독서반/);
});

test('다른 창이 시작한 경우 조회한 회차의 취소 단추로 포커스를 돌린다',async t=>{
  const s=setup(t,{ideaStart:()=>({ok:false,code:'SESSION_BUSY'})});await s.show();
  s.role('panel').open=true;s.role('topic').value='검토할 주제';
  s.role('start').focus();s.set(running);s.submit();await settle();
  assert.ok(s.document.activeElement === s.role('cancel'), '진행 중인 회차의 취소 단추로 이동해야 합니다');
});

test('main에서 세대 변경을 알려오면 다른 회원의 진행 내용과 단추를 숨긴다',async t=>{
  const s=setup(t);s.set(running);await s.show();
  s.set({ok:false,code:'AUTH_CHANGED'});await s.poll();
  assert.equal(s.role('status').textContent,'');
  assert.equal(s.role('panel').hidden,true);
  assert.equal(s.timers.size,0);
});

test('실제 직원 역할과 실패 원인에 맞는 한국어를 사용한다',async t=>{
  const s=setup(t);s.set({...running,phase:'failed',active:false,failure:'NO_QUORUM',warnings:[{code:'TIMEOUT',count:1}]});
  await s.show();
  assert.doesNotMatch(s.role('status').textContent,/employee/);
  assert.match(s.role('warnings').textContent,/시간/);
  assert.match(s.role('failure').textContent,/부족|충분|이상|최소|모이지|모을|정족수/);
});

test('빈 주제와 한글 UTF-8 크기 상한 초과는 IPC 호출 전에 멈춘다',async t=>{
  const s=setup(t);await s.show();s.role('topic').value='  ';s.submit();await settle();
  assert.equal(s.role('error').hidden,false);
  s.role('topic').value='가'.repeat(2731);s.submit();await settle();
  assert.deepEqual(s.calls,['snapshot']);
  assert.equal(s.role('error').hidden,false);
});

test('회원이 바뀌면 입력과 결과를 지우고 이전 회원의 늦은 시작 응답을 버린다',async t=>{
  let finish;
  const s=setup(t,{ideaStart:()=>new Promise(resolve=>{finish=resolve;})});
  await s.show();s.role('topic').value='전 회원의 비공개 주제';s.submit();await settle();
  s.auth({status:'signed-out'});s.view.render(null,false);
  finish(completed);await settle();
  assert.equal(s.role('topic').value,'');
  assert.equal(s.role('panel').hidden,true);
  assert.equal(s.role('result').textContent,'');
  assert.equal(s.timers.size,0);
});

test('팀장 출력은 마크업으로 해석되지 않으며 방을 떠나면 화면에서 제거된다',async t=>{
  const s=setup(t),reply=structuredClone(completed);
  reply.result.firstChoice.reason='<img src=x onerror=alert(1)>';
  s.set(reply);await s.show();
  assert.ok(s.role('first-choice').textContent.includes(reply.result.firstChoice.reason));
  assert.equal(s.role('result').querySelector('img'),null);
  s.view.render(officeRoom,false);
  assert.equal(s.role('result').textContent,'');
  s.view.dispose();
  assert.equal(s.callbacks.size,0);
});

test('솔리오의 AI 직원 방(Ctrl K 「안쪽 방」)을 통해 실제 연결된 아이디어 패널이 열린다',async t=>{
  const {window,document}=createMiniWindow();
  const office={
    snapshot:async()=>({ok:true,available:true,settings:{},departments:[],assignments:{},roots:{},
      state:{sessions:[]},readAt:Date.now(),tasking:{tasks:[],providers:['codex','claude']}}),
    watch:async()=>({ok:true}),onChanged:()=>()=>{},
    ideaSnapshot:async()=>completed,ideaStart(){},ideaResume(){},ideaCancel(){},
  };
  window.synkDesktop={office,onAuthChanged:()=>()=>{}};
  globalThis.window=window;globalThis.document=document;
  const {mountOrbFace}=await import('../renderer/orb-face.mjs');
  const root=document.createElement('main');root.id='portal-entry';document.body.append(root);
  const face=mountOrbFace(root,{office,initialState:{status:'restoring'},getReducedMotion:()=>true,
    onEnter:()=>({ok:true,action:'purpose',purposeMode:'existing'}),
    onContinuePersonal:()=>({ok:true,action:'purpose',purposeMode:'existing'}),onOpenSpace:destination=>({ok:true,destination})});
  t.after(()=>{face.dispose();delete globalThis.window;delete globalThis.document;});
  async function until(f){
    const untilTime=Date.now()+10000;
    while(!f()&&Date.now()<untilTime)await new Promise(done=>setTimeout(done,10));
    assert.ok(f(),'expected office state before timeout');
  }
  await settle();
  face.setState({status:'signed-in',accountKey:'20000000-0000-4000-8000-000000000002',generation:1});
  // 2026-12-13 메뉴 정리 1단계부터 머리에 「사무실」 탭이 없다. 아이디어 패널이 있는 AI 직원 방은 찾기(Ctrl K)의 「안쪽 방」에서 연다
  // (docs/SHIFT/솔리오_메뉴정리_구현설계_20261213.md 3-6절). 처음 뜨는 목록은 자주 여는 곳만 보이므로(12-22), 사람처럼 찾기를 열고 이름을 친 뒤 목록의 「AI 직원」을 누른다
  const pk=root.querySelector('[data-palette-btn]');
  await until(()=>face.clientMode()==='app' && !pk.closest('[hidden]') && !pk.closest('[inert]'));
  const staff=()=>[...root.querySelectorAll('[data-command-palette] [role=option]')].find(o=>o.querySelector('.cmdk-l')?.textContent==='AI 직원');
  pk.click();
  const ask=root.querySelector('[data-cmdk-input]');
  ask.value='AI 직원';ask.dispatchEvent(new window.Event('input',{bubbles:true}));
  await until(()=>!!staff());
  staff().click();
  await until(()=>root.querySelector('[data-idea-role="first-choice"]')?.textContent.includes('점심 독서반'));
  assert.equal(root.querySelector('.idea-panel').closest('[hidden]'),null);
  assert.deepEqual(window.__errors,[]);
});

test('상태 조회가 계속 실패하면 다시 읽는 간격을 30초까지 늘리고 성공하면 원래 간격으로 돌아온다',async t=>{
  let fail=true;
  const s=setup(t,{ideaSnapshot:()=>fail?{ok:false,code:'IDEA_ERROR'}:running});
  const delays=[];
  s.window.setTimeout=(fn,ms)=>{const id=Symbol();delays.push(ms);s.timers.set(id,fn);return id;};
  await s.show();
  for(let i=0;i<6;i++)await s.poll();
  assert.deepEqual(delays,[2400,4800,9600,19200,30000,30000,30000]);
  assert.match(s.role('error').textContent,/문제가 생겼습니다/);
  fail=false;await s.poll();
  assert.equal(delays.at(-1),1200);
});

test('모델 설정, 로컬 응답, 취소 오류는 사용자가 할 일을 안내한다',async t=>{
  for(const [code,pattern] of [['LOCAL_MODEL_REQUIRED',/기본 설정으로 다시 설치/],['LOCAL_MODEL_RESPONSE',/이어가기/],['CANCELLED',/멈췄습니다/]]){
    const s=setup(t,{ideaSnapshot:()=>({ok:false,code})});
    await s.show();
    assert.match(s.role('error').textContent,pattern,code);
    s.view.dispose();
  }
});
