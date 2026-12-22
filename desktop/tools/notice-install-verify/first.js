const beganAt = Date.now();
// Elapsed time to observed state, including IPC and polling. Keep screenshots,
// scripted pauses and time typing outside the individual action intervals.
const actions = {};
let actionStart;
const begin = () => { actionStart = performance.now(); };
const observed = key => { actions[key] = Math.round(performance.now() - actionStart); };
w.setBackgroundThrottling(false);
const until=async(expr,n=200)=>{for(let i=0;i<n;i++){if(await run(expr))return;await wait(130)}throw Error('Timeout '+expr)};
const clickText=async t=>{const find="Array.from(document.querySelectorAll('button')).find(b=>b.getClientRects().length&&b.innerText.trim().startsWith("+JSON.stringify(t)+")&&!b.disabled)";await until('!!'+find);await run(find+'.click()')};
// Observe the installed renderer without changing its navigation or motion.
function observeEntry() {
  const root = document.querySelector('#portal-entry');
  if (!root) return false;
  const samples = [], start = performance.now();
  let previous, frames = 0, last = start, longest = 0, ended = false, stoppedAtMs = null;
  const read = () => {
    const setup = root.querySelector('[data-places-nav] [data-orb-arg="setup"]');
    const stage = root.querySelector('[data-ui][data-space]');
    const row = {
      auth: root.dataset.portalAuthStatus === 'signed-in',
      entered: root.dataset.portalState === 'entered',
      app: root.dataset.orbClient === 'app',
      layer: stage?.dataset.ui === 'app',
      shutter: stage?.dataset.shutter === 'open',
      noHiddenAttribute: !!setup && !setup.closest('[hidden]'),
      inert: !!setup?.closest('[inert]'),
      enabled: !!setup && !setup.disabled
    };
    const key = JSON.stringify(row);
    if (previous !== key && samples.length < 64) {
      samples.push({ ms: Math.round(performance.now() - start), ...row });
      previous = key;
    }
  };
  const observer = new MutationObserver(read);
  observer.observe(root, { subtree: true, childList: true, attributes: true,
    attributeFilter: ['data-portal-auth-status','data-portal-state','data-orb-client','data-ui','data-shutter','inert','hidden','disabled'] });
  const tick = () => {
    if (ended) return;
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
    frames++;
    if (now - start > 30000) { stoppedAtMs = Math.round(now - start); observer.disconnect(); return; }
    requestAnimationFrame(tick);
  };
  read();
  requestAnimationFrame(tick);
  window.__solioReadEntry = () => {
    if (stoppedAtMs === null) longest = Math.max(longest, performance.now() - last);
    ended = true;
    observer.disconnect();
    read();
    return { samples, frames, stoppedAtMs, longestFrameMs: Math.round(longest), elapsedMs: Math.round(performance.now() - start),
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, hidden: document.hidden };
  };
  return true;
}
const observingEntry = await (async () => {
  try { return await run('(' + observeEntry.toString() + ')()') ? null : 'portal-absent'; }
  catch { return 'observe-failed'; }
})();
async function readEntry() {
  if (observingEntry) return { missing: observingEntry };
  try { return await run("window.__solioReadEntry?.() ?? null") ?? { missing: "document-changed" }; }
  catch { return { missing: 'read-failed' }; }
}
if(step==='1'){
 const button="Array.from(document.querySelectorAll('[data-orb-act=signin]')).find(b=>b.getClientRects().length&&!b.disabled&&!b.closest('[inert]'))";
 await until("!!"+button);
 await wait(2600);
 await shot('login');
  begin();
 await run(button+'.click()');
}
await until("document.querySelector('#portal-entry')?.dataset.portalState==='entered'");
if(step==='1') observed('signInToHomeMs');
await wait(850);
const navigation = [];
const ready = async (selector) => {
  const start = performance.now();
  const node = 'document.querySelector(' + JSON.stringify(selector) + ')';
  await until(node + '?.getClientRects().length && !' + node + '.disabled && !' + node + '.closest("[inert]")');
  const readyAt = performance.now();
  if (navigation.length === 0) times.entry = await readEntry();
  const clickAt = performance.now();
  await run(node + ".scrollIntoView({block:'center'}); " + node + '.click()');
  navigation.push({ waitMs: Math.round(readyAt - start), clickMs: Math.round(performance.now() - clickAt) });
};
// In order: shop, field, then save for a new account. No user input is collected.
const times = { homeMs: Date.now() - beganAt, actions, navigation };
// Read immediately before the first click, so it cannot include work from opening the room.
begin();
await ready('[data-places-nav] [data-orb-act="place"][data-orb-arg="setup"]');
await ready('[data-room="solio-shop"] [data-sec="work"] button[data-sh^="field:"]');
await until("document.querySelector('[data-room=solio-design] [data-act=canon-save]')?.getClientRects().length");
observed("openFieldsMs");
times.fieldsMs = Date.now() - beganAt;
await shot('shop-info');
await wait(850);
const snap=()=>run("synkDesktop.solioCanon.snapshot().then(r=>[r.ok,r.canon?.version,r.canon?.identity.industry,r.canon?.essence.products])");
const input=async(sel,value)=>run("(()=>{const e=document.querySelector("+JSON.stringify(sel)+"); e.scrollIntoView({block:'center'}); e.focus();e.value="+JSON.stringify(value)+"; e.dispatchEvent(new Event('input',{bubbles:true}));})()");
begin();
const initial=await snap();
observed("readCanonMs");
if(step==='1'){
  check('빈 정본에서 시작',initial[0]&&initial[1]===0);
  const field=label=>run("Array.from(document.querySelectorAll('label[for]')).find(l=>l.innerText.trim()==="+JSON.stringify(label)+")?.htmlFor");
  await input('#'+await field('업종'),'교육 창업 제조 수출');await wait(300);
  await input('#'+await field('상품과 서비스'),'수업 자료');await wait(500);
  begin();
  await ready('[data-room=solio-design] [data-act=canon-save]');
  await until('synkDesktop.solioCanon.snapshot().then(x=>x.canon?.version===1)');
  observed("saveCanonMs");
  await wait(400);
} else check('다른 프로세스에 같은 정본이 남음',initial[1]===1&&initial[2]==='교육 창업 제조 수출'&&initial[3]==='수업 자료');
const after=await snap();
times.canonMs=Date.now()-beganAt;
check('두 칸 저장과 다시 읽기',after[1]===1&&after[2]==='교육 창업 제조 수출'&&after[3]==='수업 자료');
const text=step==='1'?'○ 업종: 교육 창업 제조 수출\n□ 제품: 동화책\n\n- 제출서류: 사업자등록증\n소재지: 공고 원문 확인':'① 상품: 수업 자료\n1. 구비서류: 신청서\n마감일은 첨부 참고';
begin();
const verify=await run('synkDesktop.solioCanon.snapshot().then(({sessionStamp,expectedVersion})=>synkDesktop.solioCanon.compareNotice({sessionStamp,expectedVersion,text:'+JSON.stringify(text)+'})).then(({ok,code,comparisons,preparation})=>({ok,code,comparisons,preparation}))');
observed('compareNoticeMs');
check('본체의 창 통신',verify.ok&&verify.comparisons[0].status==='sameText'&&verify.preparation.some(x=>x.kind==='documents'));

const localRead=()=>run("document.querySelector('[data-room=solio-design]').innerText");
const view=async(expr)=>run("(()=>{const h=document.querySelector('[data-room=solio-design]');return ("+expr+")})()");
const fill=async text=>{await run("(()=>{const a=document.querySelector('[data-room=solio-design] .sdz-notice-textarea');if(!a)throw Error('no textarea');a.scrollIntoView({block:'center'}); a.focus();a.value="+JSON.stringify(text)+";a.dispatchEvent(new Event('input',{bubbles:true}));})()")};
const visible=async(t)=>until("document.querySelector('[data-room=solio-design]').innerText.includes("+JSON.stringify(t)+")");
await run("Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.__noticeTestCopy=text}},configurable:true}); true");
await run("document.querySelector('.sdz-notice-toggle').focus()");await clickText('공고 대조 열기');
await wait(150);
check('이전 공고는 남지 않음',await view("h.querySelector('.sdz-notice-textarea').value===''"));

const act=k=>"[data-board-action="+k+"]";
const btn=(k)=>"document.querySelector("+JSON.stringify(act(k))+")";
const hit=async(k)=>{
 const ref=btn(k);
 await until(ref+"?.getClientRects().length&&!"+ref+".disabled");
 await run(ref+".scrollIntoView({block:'center'})");
 await wait(300);
 if(k==="save-item") begin();
 await run(ref+".click()");
};
const board=()=>run("synkDesktop.solioCanon.snapshot().then(({sessionStamp,expectedVersion})=>synkDesktop.solioCanon.noticeBoard({sessionStamp,expectedVersion,op:'list'}))");
const savedBefore=await board();
check('read member board',savedBefore.ok);
const within=async(name,predicate,n=170)=>{for(let i=0;i<n;i++){if(await predicate())return;await wait(125)}throw Error('Timeout '+name+' '+(await localRead()).slice(-575))};
const capture=async(k,name)=>{
 await run(btn(k)+".scrollIntoView({block:'center'})");await wait(280);await shot(name);
};
const ck="document.querySelector('.sdz-notice-checklist input[type=checkbox]')";
const title='재시작 사업 공고';
const notice='업종: 교육 창업 제조 수출\n제품: 수업 자료\n제출서류: 신청서\n조건: 원문 확인';
const beforeList=()=>view("h.querySelector('[data-board=saved-section]')?.innerText||h.innerText.slice(0,860)");
let rec;
try{
 await within('retrieval',async()=>await view("h.querySelector('[data-board-action=pick-candidate],[data-board=rec-source-error],[data-board=rec-empty],[data-board=rec-format-error]')!==null"),240);
} catch {}
rec=await view("h.querySelector('[data-board=recommend-section]')?.innerText.slice(0,360)||'missing'");
await capture('recommend-refresh','suggestions');
check('automatic source has a rendered outcome',rec!=='missing'&&/기업마당/.test(rec));
if(step==='1'){
 check('no saved board',savedBefore.items.length===0);
 if(await run('!!'+btn('pick-candidate'))){
  await hit('pick-candidate');
  await until("document.querySelector('.sdz-notice-textarea').value.includes('기업마당')");
  check('selected notice inserted',true);
  await clickText('공고 대조 닫기');await clickText('공고 대조 열기');
  await wait(500);
 }
 await fill(notice);await clickText('공고 대조하기');
 await until(ck+'?.getClientRects().length');
 await input('#sdz-nboard-title',title);
 await input('#sdz-nboard-deadline',savedBefore.today);
 await wait(350);
 await run("document.querySelector('#sdz-nboard-remind').click()");
 await capture('save-item','settings');
 await hit('save-item');
 await within('save',async()=>(await board()).items?.length===1);
 observed('saveBoardMs');
 await wait(450);
 begin();
 await run(ck+'.click()');
 await within('check',async()=>(await board()).items[0]?.checked?.length===1);
 observed("saveProgressMs");
 times.firstWorkMs=Date.now()-beganAt;
 check('automatic progress save',true);
}else{
 const item=savedBefore.items.find(v=>v.title===title);
 check('second saved notice is independent',savedBefore.items.length===2&&savedBefore.items.some(v=>v.title==='두 번째 지원사업'&&!v.checked.length&&!v.remind));
 check('restored reminder and progress',item?.title===title&&item.remind&&item.checked.length===1&&item.text===notice);
 const entry="Array.from(document.querySelectorAll('[data-board-action=open-item]')).find(el=>el.dataset.itemId==="+JSON.stringify(item.id)+")";
 await until(entry+'?.getClientRects().length&&!'+entry+'.disabled');
 await run(entry+".scrollIntoView({block:'center'})");
 begin();
 await run(entry+".click()");
 await until(ck+'?.checked');
 observed('restoreItemMs');
 check('reopened text',await view("h.querySelector('.sdz-notice-textarea').value==="+JSON.stringify(notice)));
 check('recompared saved plan',(await localRead()).includes('글자 일치'));
 check('checkbox restored',await run(ck+'.checked'));
 await clickText('준비 목록 복사');
 await visible('준비 목록을 텍스트로 복사했습니다');
 check('copy includes saved progress',!!(await run('window.__noticeTestCopy')).match(/[☑✓✔]|\[x\]|\[X\]|완료/));
}
const afterBoard=await board();
const item=afterBoard.items.find(v=>v.title===title);
check('saved checklist and notice',item?.text===notice&&item.title===title&&item.checked.length===1&&item.remind&&item.deadline);
await wait(450);
const list=await beforeList();
check('deadline displayed',/오늘|당일|지남|마감이 가까운/.test(list));
for(const width of [1440,390]){
 win.setMinimumSize(280,420);win.setContentSize(width,width===1440?900:844);
 await wait(470);
 await capture('open-item','saved'+width);
 await capture('save-item','checklist'+width);
 await capture('recommend-refresh','suggestions'+width);
 const dim=await view("({width:innerWidth,doc:document.documentElement.scrollWidth})");
 check('page within viewport '+width,dim.doc<=dim.width);
}
if(step==='1'){
 const secondText='업종: 교육 창업 제조 수출\n제출서류: 결과보고서';
 await fill(secondText);
 await hit('open-item');
 await wait(450);
 await shot('overwrite390');
 check('cancel focused and visible',await run("(()=>{const n=document.activeElement,b=n.getBoundingClientRect();return n.dataset.boardAction==='cancel-overwrite'&&b.top>=0&&b.bottom<=innerHeight&&n.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))})()"));
 await hit('cancel-overwrite');
 check('cancel keeps the new text',await view("h.querySelector('.sdz-notice-textarea').value==="+JSON.stringify(secondText)));
 await until("document.querySelector('[data-notice-action=compare]')?.getClientRects().length&&!document.querySelector('[data-notice-action=compare]').disabled");
 await run("document.querySelector('[data-notice-action=compare]').click()");
 await until(ck+'?.getClientRects().length');
 await input('#sdz-nboard-title','두 번째 지원사업');
 await hit('save-item');
 await within('second saved',async()=>(await board()).items?.length===2);
 check('second notice does not inherit reminders',!!(await board()).items.find(v=>v.text===secondText&&!v.remind&&!v.checked.length));
 await capture('open-item','both390');
}
return {times,initial,after,rec,list,afterBoard:await board()};
