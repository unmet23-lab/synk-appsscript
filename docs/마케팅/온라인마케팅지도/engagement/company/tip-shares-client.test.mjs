import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('./public/tip-shares.js',import.meta.url),'utf8');
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const row=(over={})=>({row:52,postId:'AbC',sharedAt:'2026-11-16 10:12',url:'https://www.instagram.com/reel/AbC/',summary:'포인트 색 전후',kind:'디자인 참고',target:'홈페이지',verdict:'시안',note:'채운 단추 하나에만',status:'새로',stage:'시안 나옴',stageNote:'',draft:{url:'https://claude.ai/artifact/abc'},decidable:true,pending:null,decision:null,...over});
const data=(rows=[row()],over={})=>({ready:true,generatedAt:'2026-11-16T05:00:00.000Z',receivedAt:new Date().toISOString(),canDecide:true,waiting:rows.filter(r=>r.decidable&&!r.pending).length,rows,...over});

function fixture({api=async()=>data(),user={id:'u1',role:'admin'},tab='tips'}={}){
  const listeners={},calls=[],notices=[],timers=[];
  const root={innerHTML:'',dataset:{},querySelector:()=>null,querySelectorAll:()=>[],contains:()=>false};
  const context=vm.createContext({
    state:{user,tab},escape,icon:name=>`<svg data-icon="${name}"></svg>`,notify:m=>notices.push(m),isAdmin:()=>user?.role==='admin',isDemoMode:()=>false,
    api:async(...args)=>{calls.push(args);return api(...args);},
    queueMicrotask,requestAnimationFrame:fn=>setImmediate(fn),cancelAnimationFrame:()=>{},setTimeout,clearTimeout,setInterval:fn=>{timers.push(fn);return timers.length;},CSS:{escape:s=>s},Intl,URL,Date,
    window:{addEventListener(){}},
    document:{activeElement:null,visibilityState:'visible',fonts:{ready:Promise.resolve()},addEventListener(type,fn){(listeners[type]||=[]).push(fn);},querySelector:()=>null},
  });
  vm.runInContext(source,context);
  const click=attrs=>{const target={disabled:false,dataset:attrs,closest:()=>target};for(const fn of listeners.click||[])fn({target});};
  return {context,calls,notices,click,timers,run:code=>vm.runInContext(code,context),root};
}

test('only admins outside the demo get the page and its single read',async()=>{
  const member=fixture({user:{id:'m',role:'member'}});
  assert.equal(member.run('tipSharesPage()'),'');assert.equal(member.run('tipSharesBadge()'),'');
  await tick();assert.equal(member.calls.length,0);
  const f=fixture();
  const html=f.run('tipSharesPage()');
  assert.match(html,/<h1 id="tip-shares-title">공유한 게시물<\/h1>/);
  f.run('tipSharesPage()');await tick();await tick();
  assert.deepEqual(f.calls.map(c=>c[0]),['/api/tip-shares'],'repeated renders do not repeat the read');
});

test('a decidable draft becomes a card with the two buttons and links that open safely',async()=>{
  const f=fixture();await f.run('tipSharesLoad()');
  const body=f.run('tipSharesBody()');
  assert.match(body,/<h2 id="ts-pick-title">고르실 시안<\/h2><span class="ts-section-count"><span aria-hidden="true">1<\/span><span class="ts-sr">아직 고르지 않은 시안 1개<\/span><\/span>/);
  assert.equal(body.includes('aria-label="아직'),false,'counts carry their meaning as hidden text, not aria-label on a span');
  assert.match(body,/data-tip-action="decide" data-tip-to="적용 중" data-tip-row="52"[^>]*>적용해</);
  assert.match(body,/data-tip-action="decide" data-tip-to="버림" data-tip-row="52"[^>]*>버림</);
  assert.match(body,/<a class="ts-link ts-draft-link" href="https:\/\/claude.ai\/artifact\/abc" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">시안 보기/);
  assert.match(f.run('tipSharesBadge()'),/<b class="nav-badge"><span aria-hidden="true">1<\/span><span class="ts-sr">고르실 시안 1개<\/span><\/b>/);
});

test('text is escaped, and links that are not http(s) are never drawn',async()=>{
  const evil=row({summary:'<img src=x onerror=alert(1)>',note:'"><script>x</script>',target:'<b>',url:'javascript:alert(1)',draft:{url:'javascript:alert(2)'}});
  const f=fixture({api:async()=>data([evil])});await f.run('tipSharesLoad()');
  const body=f.run('tipSharesBody()');
  assert.equal(body.includes('<img src=x'),false);assert.equal(body.includes('<script>'),false);assert.equal(body.includes('<b>'),false);
  assert.equal(body.includes('javascript:'),false);
  assert.match(body,/&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('pressing 적용해 posts the row and post id, then shows the undo until the PC claims it',async()=>{
  let current=data();
  const f=fixture({api:async(path,body)=>{
    if(path==='/api/tip-shares/decision'){current=data([row({decidable:true,pending:{to:body.to,requestedAt:'2026-11-16T05:01:00.000Z',claimed:false}})],{waiting:0});return current;}
    if(path==='/api/tip-shares/decision/cancel'){current=data();return current;}
    return current;
  }});
  await f.run('tipSharesLoad()');
  f.click({tipAction:'decide',tipTo:'적용 중',tipRow:'52'});await tick();await tick();
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls.at(-1))),['/api/tip-shares/decision',{row:52,postId:'AbC',to:'적용 중'}]);
  let body=f.run('tipSharesBody()');
  assert.match(body,/<b>적용하기로<\/b> 정했어요\. 곧 장부에 옮겨요\./);
  // 목록 줄은 「고르실 차례」 대신 고른 것을 보인다.
  assert.match(body,/<span class="ts-row-pending">적용하기로 정했어요<\/span><span class="ts-row-when">곧 장부에 옮겨요<\/span>/);
  assert.equal(body.includes('고르실 차례'),false);
  assert.match(body,/data-tip-action="undo"/);
  assert.equal(f.run('tipShares.focus'),'undo:52','after 적용해 the focus goes to 되돌리기 on the next paint');
  f.click({tipAction:'undo',tipRow:'52'});await tick();await tick();
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls.at(-1))),['/api/tip-shares/decision/cancel',{row:52,postId:'AbC'}]);
  body=f.run('tipSharesBody()');assert.match(body,/>적용해</);
});

test('a claimed request has no undo, and the automation account sees no buttons',async()=>{
  const claimed=fixture({api:async()=>data([row({pending:{to:'버림',requestedAt:'2026-11-16T05:01:00.000Z',claimed:true}})])});
  await claimed.run('tipSharesLoad()');
  const body=claimed.run('tipSharesBody()');
  assert.match(body,/<b>버리기로<\/b> 정했어요\. 장부에 옮기는 중이에요\./);assert.equal(body.includes('data-tip-action="undo"'),false);
  const robot=fixture({api:async()=>data([row()],{canDecide:false})});await robot.run('tipSharesLoad()');
  const robotBody=robot.run('tipSharesBody()');
  assert.equal(robotBody.includes('data-tip-action="decide"'),false);assert.match(robotBody,/자동화 계정이라 고를 수 없어요/);
});

test('a 409 reloads the list and tells why, without keeping the row busy',async()=>{
  let first=true;
  const f=fixture({api:async path=>{if(path==='/api/tip-shares/decision'){const e=new Error('장부가 바뀌었어요. 새로 고침한 뒤 다시 골라 주세요.');e.status=409;throw e;}if(first){first=false;return data();}return data([row({status:'버림',stage:'버림',decidable:false})]);}});
  await f.run('tipSharesLoad()');
  f.click({tipAction:'decide',tipTo:'버림',tipRow:'52'});for(let i=0;i<6;i++)await tick();
  assert.deepEqual(f.notices,['장부가 바뀌었어요. 새로 고침한 뒤 다시 골라 주세요.']);
  assert.equal(f.calls.filter(c=>c[0]==='/api/tip-shares').length,2);
  assert.equal(f.run('tipShares.busy.size'),0);
  assert.equal(f.run('tipSharesBody()').includes('ts-pick-title'),false);
});

test('the list shows verdict, stage, the 보류 reason, the 기각 reason and the decision date in Korea time',async()=>{
  const rows=[
    row({row:60,verdict:'기각',stage:'기각',draft:null,decidable:false,note:'우리와 맞지 않음'}),
    row({row:59,stage:'보류',stageNote:'유호님 차례: 채널 이름 정하기',decidable:false}),
    row({row:58,status:'적용 중',stage:'적용 중',decidable:false,decision:{to:'적용 중',requestedAt:'2026-11-15T18:30:00.000Z',outcome:'applied'}}),
    row({row:57,verdict:'',stage:'판단 전',draft:null,decidable:false,note:''}),
  ];
  const f=fixture({api:async()=>data(rows)});await f.run('tipSharesLoad()');
  const body=f.run('tipSharesBody()');
  assert.match(body,/<span>사유<\/span> 우리와 맞지 않음/);
  assert.match(body,/<span>멈춘 이유<\/span> 유호님 차례: 채널 이름 정하기/);
  // 보류 까닭이 비어 있는 줄은 가져올 것을 「멈춘 까닭」으로 보이지 않는다.
  const bare=fixture({api:async()=>data([row({row:61,stage:'보류',stageNote:'',note:'채운 단추 하나에만',decidable:false})])});await bare.run('tipSharesLoad()');
  const bareBody=bare.run('tipSharesBody()');
  assert.match(bareBody,/<span>가져올 것<\/span> 채운 단추 하나에만/);assert.equal(bareBody.includes('멈춘 이유'),false);
  assert.match(body,/11월 16일에 적용하기로 정했어요/,'18:30 UTC on the 15th is the 16th in Korea');
  assert.match(body,/<span class="ts-verdict is-wait">판단 중<\/span>/);
  assert.match(body,/data-tip-filter="기각"[^>]*>기각<span class="ts-filter-count">1<\/span>/);
  const noId=fixture({api:async()=>data([row({postId:'',decidable:false})])});await noId.run('tipSharesLoad()');
  const noIdBody=noId.run('tipSharesBody()');
  assert.match(noIdBody,/게시물 번호가 없어 여기서는 고를 수 없어요/);assert.equal(noIdBody.includes('data-tip-action="decide"'),false);
  // 아직 판단 전인 줄이 있으면 「판단 중」 걸러 보기가 생겨 판단별 수를 더하면 전체와 같다.
  assert.match(body,/data-tip-filter="판단 중"[^>]*>판단 중<span class="ts-filter-count">1<\/span>/);
  f.click({tipAction:'filter',tipFilter:'기각'});
  const filtered=f.run('tipSharesBody()');
  assert.equal((filtered.match(/<li class="ts-row/g)||[]).length,1);
  f.click({tipAction:'filter',tipFilter:'판단 중'});
  assert.match(f.run('tipSharesBody()'),/<li class="ts-row is-wait/);
  const quiet=fixture({api:async()=>data([row()])});await quiet.run('tipSharesLoad()');
  assert.equal(quiet.run('tipSharesBody()').includes('data-tip-filter="판단 중"'),false,'no 판단 중 filter when every row is judged');
});

test('a draft written as a place shows in full on the card and in the list, and rows show 시안 보기',async()=>{
  const place='docs/마케팅/PULSE_유호감독_고양이누아르_20261115 · 남은 일: S2 다시 굽기';
  const f=fixture({api:async()=>data([row({draft:{text:place}}),row({row:51})])});await f.run('tipSharesLoad()');
  const body=f.run('tipSharesBody()');
  assert.equal((body.match(/<span>시안이 있는 곳<\/span> docs\/마케팅/g)||[]).length,2,'once on the card, once in the list');
  assert.match(body,/<p class="ts-row-note ts-row-place"><span>시안이 있는 곳<\/span> docs\/마케팅/);
  assert.match(body,/열어 볼 링크가 없는 시안이에요\. 아래 적힌 곳에서 확인해 주세요\./);
  assert.match(body,/<a class="ts-link " href="https:\/\/claude.ai\/artifact\/abc"[^>]*>시안 보기/);
  assert.match(body,/<span class="ts-stage is-pick">고르실 차례<\/span>/);
  const later=fixture({api:async()=>data([row({stage:'시안 차례',draft:null,decidable:false})])});await later.run('tipSharesLoad()');
  assert.match(later.run('tipSharesBody()'),/<span class="ts-stage ">시안 만들 예정<\/span>/);
});

test('a decision that lands during a background read still ends the loading state',async()=>{
  let release;const slow=new Promise(resolve=>{release=resolve;});
  const f=fixture({api:async path=>{if(path==='/api/tip-shares/decision')return data([row({pending:{to:'적용 중',requestedAt:'2026-11-16T05:01:00.000Z',claimed:false}})],{waiting:0});if(f&&f.slowNext){f.slowNext=false;await slow;}return data();}});
  await f.run('tipSharesLoad()');
  f.slowNext=true;const background=f.run('tipSharesLoad({quiet:true})');await tick();
  assert.equal(f.run('tipShares.loading'),true);
  f.click({tipAction:'decide',tipTo:'적용 중',tipRow:'52'});for(let i=0;i<4;i++)await tick();
  assert.equal(f.run('tipShares.loading'),false,'the answer to the click replaces the read and clears loading');
  release();await background;
  assert.equal(f.run('tipShares.loading'),false);assert.equal(f.run('tipShares.data.rows[0].pending.to'),'적용 중','the late read does not undo the decision');
});

test('cards fold long text behind 자세히 of their own, and a conflict shows whatever the stage',async()=>{
  // 어긋남 안내는 사흘 동안만 보이므로(TIP_CONFLICT_SHOW_MS), 고정 날짜가 아니라 지금보다 한 시간 앞을 쓴다(11-19: 고정 날짜가 사흘을 넘겨 깨졌다).
  const f=fixture({api:async()=>data([row(),row({row:60,status:'버림',stage:'버림',decidable:false,decision:{to:'적용 중',requestedAt:new Date(Date.now()-3600000).toISOString(),outcome:'conflict'}})])});
  await f.run('tipSharesLoad()');
  let body=f.run('tipSharesBody()');
  assert.match(body,/data-tip-action="toggle-card" data-tip-row="52" data-tip-key="card:52" aria-expanded="false" hidden>자세히/);
  f.click({tipAction:'toggle-card',tipRow:'52'});
  body=f.run('tipSharesBody()');
  assert.match(body,/<article class="ts-card is-open"/);assert.match(body,/data-tip-key="card:52" aria-expanded="true" >접기/);
  assert.equal(body.includes('class="ts-row is-draft is-open"'),false,'opening the card does not open the list row');
  // 장부가 먼저 「버림」이 되어 「적용해」가 옮겨지지 않았으면, 지난 선택 대신 어긋남을 알린다.
  assert.match(body,/장부가 먼저 바뀌어 옮기지 않았어요/);
  assert.equal(body.includes('적용하기로 정했어요</span>'),false);
});

test('the open page and the drawer count read again when they get old',async()=>{
  const f=fixture();await f.run('tipSharesLoad()');
  assert.equal(f.timers.length,1,'one timer for the open page');
  f.run('tipShares.loadedAt=tipShares.triedAt=Date.now()-61000');f.timers[0]();await tick();await tick();
  assert.equal(f.calls.filter(c=>c[0]==='/api/tip-shares').length,2,'the open page reads again after a minute');
  f.run("state.tab='home'");f.run('tipShares.loadedAt=tipShares.triedAt=Date.now()-61000');f.timers[0]();await tick();
  assert.equal(f.calls.filter(c=>c[0]==='/api/tip-shares').length,2,'not while another screen is open');
  f.run('tipSharesBadge()');await tick();await tick();
  assert.equal(f.calls.filter(c=>c[0]==='/api/tip-shares').length,2,'a one-minute-old count is still fine for the drawer');
  f.run('tipShares.loadedAt=tipShares.triedAt=Date.now()-130000');f.run('tipSharesBadge()');await tick();await tick();
  assert.equal(f.calls.filter(c=>c[0]==='/api/tip-shares').length,3,'an old drawer count reads again');
});

test('a conflict that ended the chosen way shows the choice, and old conflicts fade',async()=>{
  const old=new Date(Date.now()-4*24*3600000).toISOString(),recent=new Date(Date.now()-3600000).toISOString();
  const rows=[
    row({row:70,status:'적용함',stage:'적용함',decidable:false,decision:{to:'적용 중',requestedAt:recent,outcome:'conflict'}}),
    row({row:71,status:'버림',stage:'버림',decidable:false,decision:{to:'적용 중',requestedAt:old,outcome:'conflict'}}),
    row({row:72,status:'버림',stage:'버림',decidable:false,decision:{to:'적용 중',requestedAt:recent,outcome:'conflict'}}),
    row({row:73,status:'적용함',stage:'적용함',decidable:false,decision:{to:'버림',requestedAt:recent,outcome:'applied'}}),
  ];
  const f=fixture({api:async()=>data(rows)});await f.run('tipSharesLoad()');
  const items=f.run('tipSharesBody()').split('<li ').slice(1);
  assert.match(items[0],/적용하기로 정했어요/);assert.equal(items[0].includes('장부가 먼저 바뀌어'),false);
  assert.equal(items[1].includes('장부가 먼저 바뀌어'),false,'a conflict older than three days is no longer shown');
  assert.match(items[2],/장부가 먼저 바뀌어 옮기지 않았어요/);
  assert.equal(items[3].includes('버리기로 정했어요'),false,'a choice the ledger later reversed by hand is not shown next to the new stage');
});

test('a failing quiet read is marked, keeps the minute between tries and does not blame the PC',async()=>{
  let fail=false;
  const f=fixture({api:async()=>{if(fail)throw new Error('서버 오류');return data([row()],{receivedAt:new Date(Date.now()-40*60000).toISOString()});}});
  await f.run('tipSharesLoad()');
  fail=true;f.run('tipShares.loadedAt=tipShares.triedAt=Date.now()-61000');f.timers[0]();await tick();await tick();
  assert.equal(f.run('tipShares.readFailed'),true);
  assert.match(f.run('tipSharesFresh()'),/다시 읽지 못했어요/);
  const body=f.run('tipSharesBody()');
  assert.match(body,/화면이 장부를 다시 읽지 못하고 있어요/);assert.equal(body.includes('PC가 꺼져 있는 것 같아요'),false);
  const reads=f.calls.filter(c=>c[0]==='/api/tip-shares').length;
  f.timers[0]();await tick();
  assert.equal(f.calls.filter(c=>c[0]==='/api/tip-shares').length,reads,'a failed try still waits a minute before the next');
  // 장부를 아직 한 번도 받지 못했어도 다시 읽지 못한 것은 보인다.
  let first=true;
  const empty=fixture({api:async()=>{if(first){first=false;return {ready:false,generatedAt:null,receivedAt:null,canDecide:false,waiting:0,rows:[]};}throw new Error('서버 오류');}});
  await empty.run('tipSharesLoad()');await empty.run('tipSharesLoad({quiet:true})');
  assert.match(empty.run('tipSharesFresh()'),/다시 읽지 못했어요/);
});

test('a failed first drawer read is not an error: the drawer tries again later and the page still loads on its own',async()=>{
  let n=0;
  const failOnce=async()=>{n++;if(n===1)throw new Error('서버 오류');return data();};
  const f=fixture({api:failOnce,tab:'home'});
  f.run('tipSharesBadge()');await tick();await tick();
  assert.equal(f.run('tipShares.error'),'','a quiet read from the drawer does not leave an error behind');
  assert.equal(f.run('tipShares.readFailed'),true);
  assert.equal(f.run('tipSharesFresh()'),'','nothing was ever received, so the head does not say it could not read again');
  f.run('tipSharesBadge()');await tick();await tick();
  assert.equal(f.calls.filter(c=>c[0]==='/api/tip-shares').length,1,'the drawer waits before the next try');
  f.run('tipShares.triedAt=Date.now()-130000');f.run('tipSharesBadge()');await tick();await tick();
  assert.equal(f.calls.filter(c=>c[0]==='/api/tip-shares').length,2,'the drawer tries again later');
  assert.match(f.run('tipSharesBadge()'),/nav-badge/);
  n=0;
  const g=fixture({api:failOnce,tab:'home'});
  g.run('tipSharesBadge()');await tick();await tick();
  g.run("state.tab='tips'");g.run('tipSharesPage()');await tick();await tick();
  assert.equal(g.calls.filter(c=>c[0]==='/api/tip-shares').length,2,'opening the page reads again instead of showing the drawer failure');
  assert.equal(g.run('tipSharesBody()').includes('role="alert"'),false);
  // 받은 것이 없는 채로 이 화면에서 조용한 읽기가 실패하면 다시 불러오기 단추를 보인다.
  const h=fixture({api:async()=>{throw new Error('서버 오류');}});
  await h.run('tipSharesLoad({quiet:true})');
  assert.match(h.run('tipSharesBody()'),/role="alert"><p>서버 오류<\/p><button[^>]*data-tip-action="refresh"/);
});

test('no snapshot yet, a stale snapshot and a failed read each say so',async()=>{
  const empty=fixture({api:async()=>({ready:false,generatedAt:null,receivedAt:null,canDecide:false,waiting:0,rows:[]})});await empty.run('tipSharesLoad()');
  assert.match(empty.run('tipSharesBody()'),/아직 장부를 받지 못했어요/);
  const stale=fixture({api:async()=>data([row()],{receivedAt:new Date(Date.now()-3*3600000).toISOString()})});await stale.run('tipSharesLoad()');
  assert.match(stale.run('tipSharesBody()'),/PC가 꺼져 있는 것 같아요/);assert.match(stale.run('tipSharesFresh()'),/3시간 전에 받은 장부예요/);
  const broken=fixture({api:async()=>{throw new Error('관리자만 볼 수 있어요.');}});await broken.run('tipSharesLoad()');
  assert.match(broken.run('tipSharesBody()'),/role="alert"><p>관리자만 볼 수 있어요\.<\/p>/);
});

test('switching accounts drops the previous account data',async()=>{
  const f=fixture();await f.run('tipSharesLoad()');
  f.run("state.user={id:'u2',role:'admin'}");f.run('tipSharesIdentity()');
  assert.equal(f.run('tipShares.data'),null);
});

// 11-24 받은편지함(시안 F · 설계 12절): 고르고 나면 「내 차례」 받은편지함과 사무실을 같은 자료로 다시 그리고, 메뉴 · 「더보기」 시트 두 곳의 수를 함께 바꾼다.
test('a decision repaints the inbox through the paint hook and updates both count badges',async()=>{
  let current=data([row(),row({row:53,postId:'XyZ'})]);
  const f=fixture({tab:'home',api:async(path,body)=>{
    if(path==='/api/tip-shares/decision'){current=data([row({pending:{to:body.to,requestedAt:'2026-11-16T05:01:00.000Z',claimed:false}}),row({row:53,postId:'XyZ'})]);return current;}
    return current;
  }});
  const badges=[{innerHTML:''},{innerHTML:''}],paints=[];
  f.context.document.querySelectorAll=selector=>selector==='[data-tip-badge]'?badges:[];
  f.context.workspaceTurnPaint=()=>paints.push({busy:f.run('tipShares.busy.size'),waiting:f.run('tipShares.data?.waiting??null')});
  await f.run('tipSharesLoad()');f.run('tipSharesPaint()');
  for(const badge of badges)assert.match(badge.innerHTML,/<span aria-hidden="true">2<\/span>/,'the side menu and the more sheet both show 2');
  paints.length=0;
  f.click({tipAction:'decide',tipTo:'적용 중',tipRow:'52'});await tick();await tick();
  assert.deepEqual(paints.map(p=>p.busy),[1,0],'the inbox is painted while sending (button off) and again after the answer');
  assert.equal(paints.at(-1).waiting,1);
  for(const badge of badges)assert.match(badge.innerHTML,/<span aria-hidden="true">1<\/span>/,'both counts drop to 1');
  assert.equal(f.run('tipShares.focus'),'undo:52','the inbox detail moves focus to 되돌리기 from this mark');
});

test('11-30 PC 앱 창 밖에서 다시 확인을 기다리는 동안 조용한 읽기(메뉴 배지 · 주기)는 묻지 않고 시도 시각도 그대로 둔다 — 돌아오면 바로 읽는다',async()=>{
  const f=fixture();let held=true;f.context.synkCompanyReadsWaitForFocus=()=>held;
  f.run('tipSharesBadge()');await tick();await tick();
  await f.run('tipSharesLoad({quiet:true})');
  assert.equal(f.calls.length,0,'메뉴 배지와 조용한 읽기는 서버에 묻지 않는다');
  assert.equal(f.run('tipShares.triedAt'),0,'시도 시각이 그대로라 창에 돌아오면 오래된 것으로 읽힌다');
  assert.equal(f.run('tipShares.readFailed'),false,'못 불러옴으로 굳지 않는다');
  held=false;
  await f.run('tipSharesLoad({quiet:true})');
  assert.deepEqual(f.calls.map(c=>c[0]),['/api/tip-shares'],'기다림이 풀리면 읽는다');
  assert.ok(f.run('tipShares.data'),'받은 장부가 들어온다');
  // 사람이 누른 읽기(조용하지 않은 읽기)는 기다리는 중이어도 그대로 묻는다(누르는 때는 창에 초점이 있다).
  const g=fixture();g.context.synkCompanyReadsWaitForFocus=()=>true;
  await g.run('tipSharesLoad()');assert.equal(g.calls.length,1);
});

// ── 링크 직접 공유 화면 시험 (2026-12-01 · Fable 설계 검토 반영) ──

function domFixture({api=async()=>data(),user={id:'u1',role:'admin'},tab='tips',clipboard=null}={}){
  const listeners={},calls=[],notices=[],timers=[];
  const makeEl=(tag,attrs={})=>{
    const el={
      tagName:tag,dataset:{...attrs},value:'',hidden:false,disabled:false,textContent:'',innerHTML:'',
      selectionStart:0,selectionEnd:0,isConnected:true,focusCalls:0,
      attributes:{},
      setAttribute(k,v){this.attributes[k]=String(v);},
      removeAttribute(k){delete this.attributes[k];},
      matches(sel){return sel==='[data-tip-intake-form]'&&tag==='FORM';},
      closest(sel){return sel==='[hidden]'?(this.hidden?this:null):null;},
      focus(){this.focusCalls++;context.document.activeElement=this;},
      setSelectionRange(s,e){this.selectionStart=s;this.selectionEnd=e;},
      contains(node){return node===this;},
      querySelector:()=>null,querySelectorAll:()=>[],
    };
    return el;
  };
  const urlInput=makeEl('INPUT',{tipInput:'url',tipKey:'intake:url'});
  const memoInput=makeEl('INPUT',{tipInput:'memo',tipKey:'intake:memo'});
  const pasteBtn=makeEl('BUTTON',{tipAction:'paste-url',tipKey:'intake:paste'});
  const submitBtn=makeEl('BUTTON',{tipKey:'intake:submit'});
  const memoToggle=makeEl('BUTTON',{tipAction:'toggle-memo',tipKey:'intake:memo-toggle'});
  const memoWrap=makeEl('DIV',{});memoWrap.hidden=true;
  const errEl=makeEl('P',{});errEl.hidden=true;
  const noteEl=makeEl('P',{});noteEl.hidden=true;
  const lockedEl=makeEl('P',{});lockedEl.hidden=true;
  const formEl=makeEl('FORM',{});
  formEl.querySelector=sel=>({'[data-tip-input="url"]':urlInput,'[data-tip-input="memo"]':memoInput}[sel]||null);
  const formBox=makeEl('DIV',{});
  const formNodes=new Set([formBox,formEl,urlInput,memoInput,pasteBtn,submitBtn,memoToggle,memoWrap,errEl,noteEl,lockedEl]);
  formBox.contains=node=>formNodes.has(node);
  const queueBox=makeEl('DIV',{});
  const bodyBox=makeEl('DIV',{});
  const freshBox=makeEl('SPAN',{});
  const refreshBtn=makeEl('BUTTON',{tipAction:'refresh',tipKey:'refresh'});
  const headActions={contains:node=>node===refreshBtn};
  const byKey={'intake:url':urlInput,'intake:memo':memoInput,'intake:paste':pasteBtn,'intake:submit':submitBtn,'intake:memo-toggle':memoToggle,refresh:refreshBtn};
  const root={
    contains:node=>formNodes.has(node)||node===refreshBtn||Object.values(byKey).includes(node),
    querySelector(sel){
      if(sel==='[data-tip-form]')return formBox;
      if(sel==='[data-tip-intake-form]')return formEl;
      if(sel==='[data-tip-share-locked]')return lockedEl;
      if(sel==='[data-tip-input="url"]')return urlInput;
      if(sel==='[data-tip-input="memo"]')return memoInput;
      if(sel==='[data-tip-action="paste-url"]')return pasteBtn;
      if(sel==='[data-tip-key="intake:submit"]')return submitBtn;
      if(sel==='[data-tip-action="toggle-memo"]')return memoToggle;
      if(sel==='[data-tip-memo-wrap]')return memoWrap;
      if(sel==='[data-tip-form-error]')return errEl;
      if(sel==='[data-tip-form-note]')return noteEl;
      if(sel==='[data-tip-queue]')return queueBox;
      if(sel==='[data-tip-body]')return bodyBox;
      if(sel==='[data-tip-fresh]')return freshBox;
      if(sel==='[data-tip-action="refresh"]')return refreshBtn;
      if(sel==='.ts-head-actions')return headActions;
      const m=/^\[data-tip-key="([^"]+)"\]$/.exec(sel);
      if(m)return byKey[m[1]]||null;
      return null;
    },
    querySelectorAll:()=>[],
  };
  const context=vm.createContext({
    state:{user,tab},escape,icon:name=>`<svg data-icon="${name}"></svg>`,notify:m=>notices.push(m),isAdmin:()=>user?.role==='admin',isDemoMode:()=>false,
    api:async(...args)=>{calls.push(args);return api(...args);},
    navigator:clipboard?{clipboard}:{},
    queueMicrotask,requestAnimationFrame:fn=>setImmediate(fn),cancelAnimationFrame:()=>{},setTimeout,clearTimeout,setInterval:fn=>{timers.push(fn);return timers.length;},CSS:{escape:s=>s},Intl,URL,Date,
    window:{addEventListener(){}},
    document:{
      activeElement:null,visibilityState:'visible',fonts:{ready:Promise.resolve()},
      addEventListener(type,fn){(listeners[type]||=[]).push(fn);},
      querySelector:sel=>sel==='[data-tip-root]'?root:null,
      querySelectorAll:()=>[],
    },
  });
  vm.runInContext(source,context);
  const emit=(type,event)=>{for(const fn of listeners[type]||[])fn(event);};
  const click=attrs=>{const target={disabled:false,dataset:attrs,closest:()=>target};emit('click',{target});};
  return {context,calls,notices,timers,emit,click,makeEl,byKey,run:code=>vm.runInContext(code,context),els:{urlInput,memoInput,pasteBtn,submitBtn,memoToggle,memoWrap,errEl,noteEl,lockedEl,formEl,formBox,queueBox,bodyBox}};
}

test('background refresh never replaces the form node or drops typing, cursor, selection, or IME composition',async()=>{
  let tickCount=0;
  const f=domFixture({api:async()=>data([row({summary:`새 요약 ${++tickCount}`})],{canShare:true,intakes:[],intakeHistory:[]})});
  await f.run('tipSharesLoad()');
  const {urlInput,bodyBox}=f.els;
  urlInput.focus();
  urlInput.value='https://www.instagram.com/reel/Typing';
  urlInput.selectionStart=12;urlInput.selectionEnd=18;
  f.emit('compositionstart',{target:urlInput});
  f.emit('input',{target:urlInput});
  const focusCallsBefore=urlInput.focusCalls;
  // 주기 읽기로 본문이 바뀌어 tipSharesPaint()가 돌더라도 폼 DOM 노드 · 값 · 선택 · 초점이 그대로다.
  await f.run('tipSharesLoad({quiet:true})');
  assert.strictEqual(f.context.document.querySelector('[data-tip-root]').querySelector('[data-tip-input="url"]'),urlInput);
  assert.equal(urlInput.value,'https://www.instagram.com/reel/Typing');
  assert.equal(urlInput.selectionStart,12);assert.equal(urlInput.selectionEnd,18);
  assert.strictEqual(f.context.document.activeElement,urlInput);
  assert.equal(urlInput.focusCalls,focusCallsBefore,'already-focused form input is not re-focused mid-composition');
  assert.match(bodyBox.innerHTML,/새 요약 2/);
  f.emit('compositionend',{target:urlInput});
  assert.equal(f.run('tipShares.composing'),false);
});

test('tipSharesPage restores draft on shell rerender, and account switch clears draft',async()=>{
  const f=domFixture();
  f.els.urlInput.value='https://youtu.be/dQw4w9WgXcQ';
  f.emit('input',{target:f.els.urlInput});
  f.click({tipAction:'toggle-memo'});
  f.els.memoInput.value='레이아웃 참고';
  f.emit('input',{target:f.els.memoInput});
  const pageHtml=f.run('tipSharesPage()');
  assert.match(pageHtml,/value="https:\/\/youtu\.be\/dQw4w9WgXcQ"/);
  assert.match(pageHtml,/value="레이아웃 참고"/);
  assert.equal(pageHtml.includes('data-tip-memo-wrap hidden'),false);
  f.run("state.user={id:'u2',role:'admin'}");
  f.run('tipSharesIdentity()');
  assert.deepEqual(JSON.parse(JSON.stringify(f.run('tipShares.draft'))),{url:'',memo:'',memoOpen:false});
});

test('form submit handles Enter, double-submit guard, success clear/focus, and retains draft on 409/403/404/network errors',async()=>{
  let release,nextError=null;
  const f=domFixture({api:async(path,body)=>{
    if(path==='/api/tip-shares/intake'){
      if(release){await new Promise(r=>{const done=release;release=null;done(r);});}
      if(nextError)throw nextError;
      return data([row()],{canShare:true,intakes:[{id:'11111111-1111-4111-8111-111111111111',url:body.url,memo:body.memo||'',createdAt:new Date().toISOString(),claimed:false}],intakeHistory:[]});
    }
    return data([row()],{canShare:true,intakes:[],intakeHistory:[]});
  }});
  await f.run('tipSharesLoad()');
  // 중복 제출 막기 + 성공 시 입력 비움 및 초점 복귀.
  f.els.urlInput.value='https://www.instagram.com/reel/Good123/';
  f.emit('input',{target:f.els.urlInput});
  let unlock;release=r=>{unlock=r;};
  let prevented=0;
  f.emit('submit',{target:f.els.formEl,preventDefault(){prevented++;}});
  f.emit('submit',{target:f.els.formEl,preventDefault(){prevented++;}});
  await tick();
  assert.equal(prevented,2);
  assert.equal(f.calls.filter(c=>c[0]==='/api/tip-shares/intake').length,1,'double submit is blocked while in flight');
  assert.equal(f.els.submitBtn.disabled,true);
  unlock();for(let i=0;i<4;i++)await tick();
  assert.equal(f.els.urlInput.value,'','cleared on success');
  assert.strictEqual(f.context.document.activeElement,f.els.urlInput);
  assert.equal(f.els.noteEl.hidden,false);
  // 409 DUPLICATE: 입력 유지 + 칸 아래 오류 + 조용한 목록 다시 읽기.
  f.els.urlInput.value='https://www.instagram.com/reel/Dup123/';
  f.emit('input',{target:f.els.urlInput});
  const readsBefore=f.calls.filter(c=>c[0]==='/api/tip-shares').length;
  nextError=Object.assign(new Error('이미 공유 대기 중인 게시물이에요.'),{status:409,code:'SYNK_TIP_INTAKE_DUPLICATE'});
  f.emit('submit',{target:f.els.formEl,preventDefault(){}});
  for(let i=0;i<4;i++)await tick();
  assert.equal(f.els.urlInput.value,'https://www.instagram.com/reel/Dup123/');
  assert.equal(f.els.errEl.hidden,false);assert.match(f.els.errEl.textContent,/이미 공유 대기/);
  assert.equal(f.calls.filter(c=>c[0]==='/api/tip-shares').length,readsBefore+1,'DUPLICATE triggers quiet reload');
  // 409 FULL, 403, 404, 네트워크 오류 모두 입력을 지우지 않고 칸 아래에 알린다.
  for(const err of [
    Object.assign(new Error('대기 중인 링크가 가득 찼어요.'),{status:409,code:'SYNK_TIP_INTAKES_FULL'}),
    Object.assign(new Error('권한이 없어요.'),{status:403,code:'SYNK_TIP_ADMIN'}),
    Object.assign(new Error('Not found'),{status:404}),
    new Error('Failed to fetch'),
  ]){
    nextError=err;
    f.emit('submit',{target:f.els.formEl,preventDefault(){}});
    for(let i=0;i<4;i++)await tick();
    assert.equal(f.els.urlInput.value,'https://www.instagram.com/reel/Dup123/');
    assert.equal(f.els.errEl.hidden,false);
    if(err.status===404)assert.match(f.els.errEl.textContent,/직접 공유를 받지 못하고/);
  }
});

test('intake cancel, 409 claimed cancel, retry prefill, XSS escaping, canShare false, ready false, and 20s polling',async()=>{
  let current=data([],{
    ready:false,receivedAt:new Date(Date.now()-45*60000).toISOString(),canDecide:false,canShare:true,
    intakes:[{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',url:'https://www.instagram.com/reel/Wait1/',memo:'<b>메모</b>',createdAt:new Date().toISOString(),claimed:false}],
    intakeHistory:[{id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',url:'https://youtu.be/dQw4w9WgXcQ',memo:'재시도 메모',outcome:'failed',row:null,note:'<script>alert(1)</script>',createdAt:new Date().toISOString(),settledAt:new Date().toISOString()}],
  });
  let cancel409=false;
  const f=domFixture({api:async(path,body)=>{
    if(path==='/api/tip-shares/intake/cancel'){
      if(cancel409){
        current={...current,intakes:[{...current.intakes[0],claimed:true}]};
        throw Object.assign(new Error('PC가 이미 내려받는 중이라 취소할 수 없어요.'),{status:409,code:'SYNK_TIP_INTAKE_CLAIMED'});
      }
      current={...current,intakes:[]};return current;
    }
    return current;
  }});
  await f.run('tipSharesLoad()');
  // ready:false여도 폼은 열려 있고, 접수 목록과 PC 꺼짐 안내가 보이고, memo · PC note가 이스케이프된다.
  assert.equal(f.els.formEl.hidden,false);
  assert.match(f.els.queueBox.innerHTML,/&lt;b&gt;메모&lt;\/b&gt;/);
  assert.equal(f.els.queueBox.innerHTML.includes('<script>'),false);
  assert.match(f.els.queueBox.innerHTML,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(f.els.queueBox.innerHTML,/PC가 꺼져 있는 것 같아요/);
  assert.match(f.els.bodyBox.innerHTML,/아직 장부를 받지 못했어요/);
  // 열린 접수가 있으면 20초 간격으로 다시 읽는다.
  const readsBefore=f.calls.filter(c=>c[0]==='/api/tip-shares').length;
  f.run('tipShares.loadedAt=tipShares.triedAt=Date.now()-21000');f.timers[0]();await tick();await tick();
  assert.equal(f.calls.filter(c=>c[0]==='/api/tip-shares').length,readsBefore+1,'20s polling while intakes exist');
  // 취소 409 뒤 목록을 다시 읽어 낡은 장부에서는 「PC 응답을 기다리고 있어요」로, 새 장부에서는 「PC가 내려받는 중이에요」로 갱신한다(도는 고리 없음).
  cancel409=true;
  f.click({tipAction:'intake-cancel',tipIntakeId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'});
  for(let i=0;i<6;i++)await tick();
  assert.match(f.notices.at(-1),/내려받는 중이라 취소/);
  assert.match(f.els.queueBox.innerHTML,/PC 응답을 기다리고 있어요/);
  assert.equal(f.els.queueBox.innerHTML.includes('data-tip-action="intake-cancel"'),false);
  current={...current,receivedAt:new Date().toISOString()};
  await f.run('tipSharesLoad()');
  assert.match(f.els.queueBox.innerHTML,/PC가 내려받는 중이에요/);
  // 실패 이력의 「다시 보내기」는 입력 칸과 메모를 채운다.
  f.click({tipAction:'intake-retry',tipIntakeId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'});
  assert.equal(f.els.urlInput.value,'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(f.els.memoInput.value,'재시도 메모');
  assert.equal(f.els.memoWrap.hidden,false);
  // canShare:false(자동화 연결)는 폼 대신 잠금 글을 보이고 취소 · 다시 보내기 단추도 숨긴다.
  current={...current,canShare:false,intakes:[{id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',url:'https://www.instagram.com/reel/Open1/',memo:'',createdAt:new Date().toISOString(),claimed:false}]};
  await f.run('tipSharesLoad()');
  assert.equal(f.els.formEl.hidden,true);
  assert.equal(f.els.lockedEl.hidden,false);
  assert.equal(f.els.queueBox.innerHTML.includes('data-tip-action="intake-cancel"'),false);
  assert.equal(f.els.queueBox.innerHTML.includes('data-tip-action="intake-retry"'),false);
});

test('cancel serialization prevents out-of-order resurrection, preserves active memo focus, blocks retry during submit, and gives queue/history links focus keys (GPT TIP-09..12)',async()=>{
  const a={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',url:'https://www.instagram.com/reel/ItemA1/',memo:'',createdAt:new Date().toISOString(),claimed:false};
  const b={id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',url:'https://www.instagram.com/reel/ItemB2/',memo:'',createdAt:new Date().toISOString(),claimed:false};
  const failed={id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',url:'https://youtu.be/RetryVid123',memo:'재시도',outcome:'failed',row:null,note:'비공개',createdAt:new Date().toISOString(),settledAt:new Date().toISOString()};
  let open=[a,b];
  let releaseA=null,releaseSubmit=null;
  const order=[];
  const f=domFixture({api:async(path,body)=>{
    if(path==='/api/tip-shares/intake/cancel'){
      order.push(`start:${body.id.slice(0,4)}`);
      if(body.id===a.id&&releaseA){await new Promise(r=>{const done=releaseA;releaseA=null;done(r);});}
      open=open.filter(i=>i.id!==body.id);
      order.push(`end:${body.id.slice(0,4)}`);
      return data([],{canShare:true,intakes:[...open],intakeHistory:[failed]});
    }
    if(path==='/api/tip-shares/intake'){
      if(releaseSubmit){await new Promise(r=>{const done=releaseSubmit;releaseSubmit=null;done(r);});}
      return data([],{canShare:true,intakes:[...open],intakeHistory:[failed]});
    }
    return data([],{canShare:true,intakes:[...open],intakeHistory:[failed]});
  }});
  await f.run('tipSharesLoad()');
  // TIP-12: 큐 · 이력 원본 링크에 공통 data-tip-key가 붙고, 펼친 이력 상태(historyOpen)도 갱신 뒤 유지된다.
  assert.match(f.els.queueBox.innerHTML,/data-tip-key="intake-link:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"/);
  assert.match(f.els.queueBox.innerHTML,/data-tip-key="intake-link:cccccccc-cccc-4ccc-8ccc-cccccccccccc"/);
  f.emit('toggle',{target:{classList:{contains:c=>c==='ts-history-details'},open:true}});
  assert.equal(f.run('tipShares.historyOpen'),true);
  // TIP-09 + TIP-10 + GA7: 취소 단추에 실제 초점이 있는 상태에서 클릭해 cancelFocusId가 설정된 뒤, 메모로 옮기면 focusin이 이를 비워 메모 초점이 보존된다.
  const cancelBtnA=f.makeEl('BUTTON',{tipAction:'intake-cancel',tipIntakeId:a.id,tipKey:`intake-cancel:${a.id}`});
  f.byKey[`intake-cancel:${a.id}`]=cancelBtnA;
  cancelBtnA.focus();
  let unlockA;releaseA=r=>{unlockA=r;};
  f.click({tipAction:'intake-cancel',tipIntakeId:a.id});
  assert.equal(f.run('tipShares.cancelFocusId'),a.id,'cancel button focus arms cancelFocusId (GPT GA7)');
  f.click({tipAction:'intake-cancel',tipIntakeId:b.id});
  await tick();
  f.emit('focusin',{target:f.els.memoInput});
  assert.equal(f.run('tipShares.cancelFocusId'),'','moving focus to memo clears cancelFocusId via focusin');
  f.els.memoInput.focus();
  f.els.memoInput.value='입력 중인 메모';
  f.emit('input',{target:f.els.memoInput});
  unlockA();
  for(let i=0;i<8;i++)await tick();
  assert.deepEqual(order,['start:aaaa','end:aaaa','start:bbbb','end:bbbb'],'cancels serialize strictly in order');
  assert.equal(f.run('tipShares.data.intakes.length'),0,'B is never resurrected');
  assert.strictEqual(f.context.document.activeElement,f.els.memoInput,'memo focus is preserved across cancel completion');
  // TIP-11: 전송 중에는 「다시 보내기」가 무시되고, 초안이 바뀌지 않았을 때만 성공 뒤 비워진다.
  f.els.urlInput.value='https://www.instagram.com/reel/Sending1/';
  f.emit('input',{target:f.els.urlInput});
  let unlockSubmit;releaseSubmit=r=>{unlockSubmit=r;};
  f.emit('submit',{target:f.els.formEl,preventDefault(){}});
  await tick();
  f.click({tipAction:'intake-retry',tipIntakeId:failed.id});
  assert.equal(f.els.urlInput.value,'https://www.instagram.com/reel/Sending1/','retry is ignored while submit is in flight');
  unlockSubmit();
  for(let i=0;i<6;i++)await tick();
  assert.equal(f.els.urlInput.value,'','cleared after submit completes cleanly');
});

test('screen R2 regression (GPT GA1..GA6): retry preserves active draft, summary focus key, stale pending-decision copy, friendly network error without aria-invalid, paste race guard, and account-switch submitting guard',async()=>{
  // 1) GA1 + GA2 + GA3:
  const failedItem={id:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',url:'https://youtu.be/FailOld1234',memo:'옛 메모',outcome:'failed',row:null,note:'비공개',createdAt:new Date(Date.now()-60000).toISOString(),settledAt:new Date(Date.now()-30000).toISOString()};
  const pendingRow=row({decidable:true,pending:{to:'적용 중',requestedAt:new Date(Date.now()-120000).toISOString(),claimed:false}});
  let current=data([pendingRow],{
    waiting:0,
    receivedAt:new Date(Date.now()-45*60000).toISOString(),
    canShare:true,
    intakes:[{id:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',url:'https://www.instagram.com/reel/WaitStale1/',memo:'',createdAt:new Date().toISOString(),claimed:false}],
    intakeHistory:[failedItem],
  });
  const posted=[];
  const f=domFixture({api:async(path,body)=>{
    if(path==='/api/tip-shares/intake'){posted.push(body);return current;}
    return current;
  }});
  await f.run('tipSharesLoad()');
  // GA3: 미결정 시안 0건 + 시안 선택 pending 1건 + 대기 링크 + 45분 지난 장부 → 링크와 고르신 것 모두 PC 꺼짐 안내, 시안 카드도 일관 문구.
  assert.match(f.els.queueBox.innerHTML,/보내신 링크와 고르신 것은 PC가 켜지면 차례대로 처리해요/);
  assert.match(f.els.bodyBox.innerHTML,/PC가 켜지면 장부에 옮겨요\./);
  // GA1: 입력 칸에 새 링크와 메모를 적고 「다시 보내기」를 누르면 기존 입력 두 칸을 덮지 않고 실패 항목을 바로 접수 요청한다.
  f.els.urlInput.value='https://www.instagram.com/reel/MyNewDraft/';
  f.emit('input',{target:f.els.urlInput});
  f.els.memoInput.value='새로 적는 메모';
  f.emit('input',{target:f.els.memoInput});
  f.click({tipAction:'intake-retry',tipIntakeId:failedItem.id});
  for(let i=0;i<6;i++)await tick();
  assert.equal(f.els.urlInput.value,'https://www.instagram.com/reel/MyNewDraft/','draft url preserved (GPT GA1)');
  assert.equal(f.els.memoInput.value,'새로 적는 메모','draft memo preserved (GPT GA1)');
  assert.deepEqual(JSON.parse(JSON.stringify(posted)),[{url:'https://youtu.be/FailOld1234',memo:'옛 메모'}],'failed item resent directly');

  // GA2: 고를 시안과 이력이 함께 있을 때 <summary>에 data-tip-key="intake-history-summary"가 붙고, 주기 갱신 시 초점이 복원된다.
  current=data([row()],{waiting:1,canShare:true,intakes:[],intakeHistory:[failedItem]});
  await f.run('tipSharesLoad()');
  assert.match(f.els.queueBox.innerHTML,/class="ts-history-summary" data-tip-key="intake-history-summary"/);
  const summaryEl=f.makeEl('SUMMARY',{tipKey:'intake-history-summary'});
  f.byKey['intake-history-summary']=summaryEl;
  summaryEl.focus();
  const prevFocusCalls=summaryEl.focusCalls;
  current=data([row()],{waiting:1,canShare:true,intakes:[],intakeHistory:[{...failedItem,settledAt:new Date(Date.now()-180000).toISOString()}]});
  await f.run('tipSharesLoad({quiet:true})');
  assert.ok(summaryEl.focusCalls>prevFocusCalls,'summary focus restored across periodic queue refresh (GPT GA2)');

  // 2) GA4: 네트워크 오류(Failed to fetch)는 한국어 문구로 보여 주고 aria-invalid를 달지 않는다.
  let failMode='network';
  const f4=domFixture({api:async(path)=>{
    if(path==='/api/tip-shares/intake'){
      if(failMode==='network')throw new TypeError('Failed to fetch');
      throw Object.assign(new Error('인스타그램이나 유튜브 주소만 공유할 수 있어요.'),{status:400,code:'SYNK_TIP_INVALID'});
    }
    return data([],{canShare:true,intakes:[],intakeHistory:[]});
  }});
  await f4.run('tipSharesLoad()');
  f4.els.urlInput.value='https://youtu.be/dQw4w9WgXcQ';
  f4.emit('input',{target:f4.els.urlInput});
  f4.emit('submit',{target:f4.els.formEl,preventDefault(){}});
  for(let i=0;i<6;i++)await tick();
  assert.equal(f4.els.errEl.textContent.includes('Failed to fetch'),false,'never leaks raw Failed to fetch');
  assert.match(f4.els.errEl.textContent,/연결이 잠시 불안해요/);
  assert.equal(f4.els.urlInput.attributes['aria-invalid'],undefined,'network error does not set aria-invalid (GPT GA4)');
  failMode='invalid';
  f4.emit('submit',{target:f4.els.formEl,preventDefault(){}});
  for(let i=0;i<6;i++)await tick();
  assert.equal(f4.els.urlInput.attributes['aria-invalid'],'true','validation error sets aria-invalid');

  // 3) GA5: 클립보드 readText() 대기 중 사용자가 새 주소를 입력하면 뒤늦은 붙여넣기가 덮어쓰지 않는다.
  let resolveClip;
  const f5=domFixture({clipboard:{readText:()=>new Promise(r=>{resolveClip=r;})}});
  await f5.run('tipSharesLoad()');
  f5.click({tipAction:'paste-url'});
  f5.els.urlInput.value='https://www.instagram.com/reel/TypedFirst/';
  f5.emit('input',{target:f5.els.urlInput});
  resolveClip('https://youtu.be/StaleClipboard');
  for(let i=0;i<4;i++)await tick();
  assert.equal(f5.els.urlInput.value,'https://www.instagram.com/reel/TypedFirst/','delayed paste never overwrites newer user typing (GPT GA5)');

  // 4) GA6: 계정 A의 접수 응답이 계정 B 전환 뒤 끝나도 B의 submitting 상태를 풀지 않는다.
  let resolveA,resolveB;
  const f6=domFixture({api:async(path,body)=>{
    if(path==='/api/tip-shares/intake'){
      if(body.url.includes('UserA'))return new Promise(r=>{resolveA=()=>r(data([],{canShare:true,intakes:[],intakeHistory:[]}));});
      return new Promise(r=>{resolveB=()=>r(data([],{canShare:true,intakes:[],intakeHistory:[]}));});
    }
    return data([],{canShare:true,intakes:[],intakeHistory:[]});
  }});
  await f6.run('tipSharesLoad()');
  f6.els.urlInput.value='https://www.instagram.com/reel/UserA1/';
  f6.emit('input',{target:f6.els.urlInput});
  f6.emit('submit',{target:f6.els.formEl,preventDefault(){}});
  await tick();
  // 계정 B로 전환하고 B가 새 접수를 시작한다.
  f6.context.state.user={id:'u2',role:'admin'};
  f6.run('tipSharesIdentity()');
  f6.els.urlInput.value='https://www.instagram.com/reel/UserB2/';
  f6.emit('input',{target:f6.els.urlInput});
  f6.emit('submit',{target:f6.els.formEl,preventDefault(){}});
  await tick();
  assert.equal(f6.run('tipShares.submitting'),true);
  // A의 앞선 요청이 먼저 끝나도 B의 submitting은 true로 유지돼야 한다.
  resolveA();
  for(let i=0;i<4;i++)await tick();
  assert.equal(f6.run('tipShares.submitting'),true,'account A finally does not unlock account B submit (GPT GA6)');
  assert.equal(f6.els.submitBtn.disabled,true);
  resolveB();
  for(let i=0;i<4;i++)await tick();
  assert.equal(f6.run('tipShares.submitting'),false);
});
