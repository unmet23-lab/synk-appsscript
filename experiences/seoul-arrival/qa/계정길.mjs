// 서울행 계정 길 시험: 링크마다 첫 장면(12-08) · 손님 사본 묻고 옮기기 · 주인 바뀜. 운영 계정 없이 seoul-entry.mjs에 가짜 계정을 물려 실제 브라우저에서 돌린다.
// 주소에 쿼리가 없으면(auto) 누구나 매번 첫 장면부터이고, 이어 가는 판(내 길 · 저장이 바로 쓰이는 판)을 보는 경우는 ?seoul=1로 연다(seoul-entry.mjs seoulDecision).
//   node experiences/seoul-arrival/qa/계정길.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const ROOT=fileURLToPath(new URL('../../../',import.meta.url));
const MAIN=path.join(os.homedir(),'Documents','SYNK-appsscript');
const require=createRequire(path.join(fs.existsSync(path.join(ROOT,'node_modules'))?ROOT:MAIN,'x.js'));
const {chromium}=require('playwright');
const PORT=4800+Math.floor(Math.random()*150),base=`http://127.0.0.1:${PORT}`;
const server=spawn(process.execPath,[path.join(ROOT,'experiences/seoul-arrival/qa/서버.mjs'),String(PORT)],{env:{...process.env,SYNK_WORLD_DATA_DIR:path.join(ROOT,'.tmp','seoul-qa',`db-${PORT}`)},stdio:'ignore'});
process.on('exit',()=>{try{server.kill();}catch{}});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(let i=0;i<120;i++){try{if((await fetch(base+'/health')).ok)break;}catch{}await sleep(500);}
const browser=await chromium.launch({channel:'msedge'});
const fail=[];const check=(ok,what,detail='')=>{console.log(`${ok?'통과':'실패'} ${what}${detail?` — ${detail}`:''}`);if(!ok)fail.push(what);};
const fresh=async()=>{const context=await browser.newContext({viewport:{width:390,height:844}});const page=await context.newPage();page.on('pageerror',e=>check(false,'페이지 오류',String(e).slice(0,200)));await page.goto(base+'/seoul-arrival/index.html?qa=road');return page;};

// 가짜 앱: 실제 판(dialog)과 실제 틀을 쓰고, 계정 · 생활 기록 · 게임만 흉내 낸다.
const harness=`
window.__h=async function({owner=null,arrival=null,tutor=false,operating=true,blocked=false,native=false,failSave=false,restoreFailed=false,unscoped=false}={}){
 document.body.innerHTML='<div class="world-topbar"><button id="settings-open"></button></div><dialog id="world-panel"><div id="panel-content"></div></dialog>';
 const panel=document.querySelector('#world-panel'),content=panel.querySelector('#panel-content');
 const {createSeoulEntry}=await import('/seoul-entry.mjs');
 const st={owner,arrival,failSave,signIns:[],shown:[],games:[],saved:[],toasts:[]};
 const client=()=>({snapshot:st.owner?{accountId:st.owner}:null,generation:1});
 const progress={status:()=>({scoped:!unscoped}),arrival:()=>st.arrival,setArrival:p=>{if(st.failSave)throw Object.assign(Error('막힘'),{code:'PLAY_DATA_TOO_LARGE'});st.saved.push(p);st.arrival={...(st.arrival||{version:1}),...p};return {arrival:st.arrival};},selectedTutor:()=>tutor?'mongle':null};
 const life={ensure:async()=>{},get progress(){return st.noProgress?null:progress;}};
 const show=(title,html,type)=>{st.shown.push(type);content.innerHTML=html;if(!panel.open)panel.showModal();};
 const close=()=>{if(panel.open)panel.close();content.innerHTML='';};
 const seoul=createSeoulEntry({dramaPending:()=>false,restored:Promise.resolve(restoreFailed?{failed:true}:{failed:false}),operating,client,life,home:{tutor:()=>({tutor:tutor?'mongle':null}),state:{reduced:true},toast(m){st.toasts.push(m);}},
  worldUrl:p=>new URL('/'+p,location.origin).href,launchGame:async(id,o)=>{st.games.push([id,o]);},signIn:(a,lead,guestLabel)=>{st.signIns.push(lead);st.guestLabel=guestLabel;},show,close,selectLanguage(){},tutorStatus:()=>({blocked}),native:()=>native});
 window.__seoul=seoul;window.__st=st;window.__panel=panel;
 return true;
};`;
const setup=async(page,opts)=>{await page.evaluate(harness+';0');return page.evaluate(o=>window.__h(o),opts);};
const GUEST={version:1,stage:'card',dream:'idol',name:'볼로르',nameEn:'Bolor',from:'몽골',call:'선배',look:'mn_m'};
const guestKey='synk.world.arrival.v1:guest';
// 서울행 틀이 떠서 시작 화면을 그릴 때까지 기다리고 그 틀을 돌려준다
const seoulFrame=async page=>{
 await page.waitForFunction(()=>document.querySelector('#seoul-layer')?.matches(':modal'),null,{timeout:20000});
 await page.waitForFunction(()=>[...document.querySelectorAll('iframe')].some(i=>i.contentWindow?.__seoulFrame));
 await sleep(800);
 return page.frames().find(x=>x!==page.mainFrame()&&x.url().includes('/seoul-arrival/'));
};
// 첫 장면: 틀의 시작 화면이고, 앞 기록(이름 · 꿈 고름 · 다시 보기 · 「정문부터」 건너뛰기 단추)이 틀에 실리지 않았다. 다르면 그 값을 함께 찍는다
const firstScene=async(f,what)=>{
 const v=await f.evaluate(()=>{const s=window.__seoulQA?.state,$=q=>document.querySelector(q);
  return {title:$('#s-title').classList.contains('on'),path:$('#s-path').classList.contains('on'),skip:!$('#titleSkip').hidden,name:s?s.name:'틀 상태 없음',dreamPicked:!!s?.dreamPicked,replay:!!s?.replayOf};});
 const ok=v.title&&!v.path&&!v.skip&&v.name===null&&!v.dreamPicked&&!v.replay;
 check(ok,what,ok?'':JSON.stringify(v));
};

// 1. 학생증까지 간 손님도 링크로 들어오면 첫 장면부터이고, 1화는 로그인 없이 연다(11-23 「1화까지는 열어두는거」).
//    앞 학생증은 이번 판이 새 학생증을 받을 때까지 그대로이고, 받으면 앞 기록과 섞지 않고 새로 쓴다
{const page=await fresh();
 await page.evaluate(([k,g])=>{localStorage.setItem(k,JSON.stringify(g));},[guestKey,GUEST]);
 await setup(page,{owner:null,operating:true});
 await page.evaluate(()=>{window.__done=window.__seoul.run();});
 const f=await seoulFrame(page);
 await firstScene(f,'손님 · 링크로 들어오면 첫 장면(내 길이 아님 · 앞 기록을 틀에 싣지 않음)');
 const out=await page.evaluate(()=>window.SYNKSeoulHost.prepareEpisode());
 check(out.status==='ok'&&await page.evaluate(()=>window.__st.signIns.length===0),'손님 · 1화는 로그인 판 없이',JSON.stringify(out));
 await page.evaluate(()=>window.SYNKSeoulHost.save({stage:'dream',dream:'actor',name:'가'}));
 check(await page.evaluate(k=>{const g=JSON.parse(localStorage.getItem(k));return g?.name==='볼로르'&&g.stage==='card';},guestKey),'손님 · 새 학생증 전에는 앞 학생증 그대로');
 await page.evaluate(()=>window.SYNKSeoulHost.save({stage:'card'}));
 const after=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),guestKey);
 check(after?.name==='가'&&after.dream==='actor'&&after.stage==='card'&&!after.nameEn&&!after.from&&!after.look,'손님 · 새 학생증은 앞 기록과 섞지 않고 새로 씀',JSON.stringify(after));
 await page.close();}

// 1b. ?seoul=1은 이어 간다: 학생증까지 간 손님은 내 길에서 시작한다
{const page=await fresh();
 await page.evaluate(([k,g])=>{localStorage.setItem(k,JSON.stringify(g));history.replaceState(null,'','?seoul=1');},[guestKey,GUEST]);
 await setup(page,{owner:null,operating:true});
 await page.evaluate(()=>{window.__done=window.__seoul.run();});
 const f=await seoulFrame(page);
 check(await f.evaluate(()=>document.querySelector('#s-path').classList.contains('on')),'손님 · ?seoul=1은 내 길에서 이어 감');
 await page.close();}

// 2. 로그인한 계정에 기록이 없고 손님 사본이 있으면 묻는다 → 저장
{const page=await fresh();
 await page.evaluate(([k,g])=>{localStorage.setItem(k,JSON.stringify(g));},[guestKey,GUEST]);
 await setup(page,{owner:'acc-1',operating:true});
 await page.evaluate(()=>{window.__seoul.run();});
 await page.waitForFunction(()=>window.__panel.open&&document.querySelector('[data-world="seoul-move"]'),null,{timeout:15000});
 check((await page.evaluate(()=>document.querySelector('#panel-content').innerText)).includes('볼로르'),'물음에 학생증 이름이 보임');
 check(await page.evaluate(()=>window.__st.saved.length===0),'묻기 전에는 계정에 안 씀');
 await page.evaluate(()=>window.__seoul.moveChoice('yes'));
 await page.waitForFunction(()=>document.querySelector('#seoul-layer')?.matches(':modal'),null,{timeout:20000});
 check(await page.evaluate(()=>window.__st.arrival?.name==='볼로르'),'저장: 계정에 옮겨짐');
 check(await page.evaluate(k=>localStorage.getItem(k)===null,guestKey),'저장: 손님 사본 지움');
 await page.close();}

// 3. 아니요 → 사본 지우고 처음부터(스위치 켜진 자리에서)
{const page=await fresh();
 await page.evaluate(([k,g])=>{localStorage.setItem(k,JSON.stringify(g));history.replaceState(null,'','?seoul=1');},[guestKey,GUEST]);
 await setup(page,{owner:'acc-2',operating:true});
 await page.evaluate(()=>{window.__seoul.run();});
 await page.waitForFunction(()=>window.__panel.open&&document.querySelector('[data-world="seoul-move"]'),null,{timeout:15000});
 await page.evaluate(()=>window.__seoul.moveChoice('no'));
 await page.waitForFunction(()=>document.querySelector('#seoul-layer')?.matches(':modal'),null,{timeout:20000});
 check(await page.evaluate(()=>window.__st.saved.length===0&&window.__st.arrival===null),'아니요: 계정에 안 씀');
 check(await page.evaluate(k=>localStorage.getItem(k)===null,guestKey),'아니요: 손님 사본 지움');
 await page.close();}

// 4. 판을 그냥 닫으면 이번엔 넘어간다(사본은 남고 관문으로)
{const page=await fresh();
 await page.evaluate(([k,g])=>{localStorage.setItem(k,JSON.stringify(g));},[guestKey,GUEST]);
 await setup(page,{owner:'acc-3',operating:true});
 const res=page.evaluate(()=>window.__seoul.run());
 await page.waitForFunction(()=>window.__panel.open&&document.querySelector('[data-world="seoul-move"]'),null,{timeout:15000});
 await page.evaluate(()=>window.__panel.close());
 check(await res==='later','판을 닫으면 관문으로');
 check(await page.evaluate(k=>localStorage.getItem(k)!==null,guestKey),'판을 닫으면 사본은 그대로');
 await page.close();}

// 5. 서울행을 끝낸 계정과 튜터를 고른 계정도 링크로 오면 첫 장면부터 보고, 이번 판은 계정에 쓰지 않는다(keep — 학생증 · 내 팬 · 학교 기록을 지킨다).
//    계정에 기록이 있으면 묻지 않고 이 기기의 손님 사본(앞사람 것)을 지운다
for(const [what,opts,withGuest] of [['끝낸 계정',{owner:'acc-4',arrival:{version:1,stage:'left',dream:'actor',name:'안나'}},true],['튜터를 고른 계정',{owner:'acc-5',tutor:true},false]]){
 const page=await fresh();
 if(withGuest)await page.evaluate(([k,g])=>{localStorage.setItem(k,JSON.stringify(g));},[guestKey,GUEST]);
 await setup(page,{...opts,operating:true});
 await page.evaluate(()=>{window.__done=window.__seoul.run();});
 const f=await seoulFrame(page);
 await firstScene(f,`${what}: 링크로 오면 첫 장면(앞 기록을 틀에 싣지 않음)`);
 if(withGuest)check(await page.evaluate(k=>localStorage.getItem(k)===null,guestKey),`${what}: 앞사람 손님 사본을 지움`);
 await page.evaluate(()=>{window.SYNKSeoulHost.save({stage:'card',dream:'idol',name:'가'});window.SYNKSeoulHost.leave();});
 check(await page.evaluate(()=>window.__done)==='done',`${what}: 판이 끝나면 앱으로`);
 check(await page.evaluate(()=>window.__st.saved.length===0),`${what}: 이번 판은 계정에 안 씀`);
 if(opts.arrival)check(await page.evaluate(()=>window.__st.arrival?.name==='안나'&&window.__st.arrival.stage==='left'),`${what}: 계정 기록 그대로`);
 await page.close();
}

// 5b. 서울행을 끝내지 않은 계정이 링크로 오면 첫 장면이고(reset), 새 학생증 전 저장은 계정에 쓰지 않는다.
//     새 학생증이 나오면 앞 기록을 비우고 이번 판으로 한 번에 쓰고, 학생증 전에 떠나면 앞 기록이 그대로다
for(const card of [true,false]){
 const what=card?'끝내지 않은 계정 · 새 학생증까지':'끝내지 않은 계정 · 학생증 전에 떠남';
 const page=await fresh();
 await setup(page,{owner:card?'acc-22':'acc-23',arrival:{version:1,stage:'card',dream:'actor',name:'안나',look:'mn_f'},operating:true});
 await page.evaluate(()=>{window.__done=window.__seoul.run();});
 const f=await seoulFrame(page);
 await firstScene(f,`${what}: 링크로 오면 첫 장면(앞 기록을 틀에 싣지 않음)`);
 await page.evaluate(()=>window.SYNKSeoulHost.save({stage:'dream',dream:'idol',name:'가'}));
 check(await page.evaluate(()=>window.__st.saved.length===0&&window.__st.arrival.name==='안나'),`${what}: 새 학생증 전 저장은 계정에 안 씀`);
 await page.evaluate(c=>{if(c)window.SYNKSeoulHost.save({stage:'card'});window.SYNKSeoulHost.leave();},card);
 check(await page.evaluate(()=>window.__done)==='done',`${what}: 판이 끝나면 앱으로`);
 const a=await page.evaluate(()=>({saved:window.__st.saved.length,first:window.__st.saved[0]||null,arrival:window.__st.arrival}));
 if(card)check(a.saved===1&&a.first.stage==='card'&&a.first.dream==='idol'&&a.first.name==='가'&&a.first.look===null,`${what}: 앞 기록을 비우고 이번 판으로 한 번에 씀`,JSON.stringify(a.first));
 else check(a.saved===0&&a.arrival.name==='안나'&&a.arrival.stage==='card'&&a.arrival.look==='mn_f',`${what}: 앞 기록 그대로`,JSON.stringify(a.arrival));
 await page.close();
}

// 6. PC 앱 · 기록 충돌 · 로그인을 못 되살림 · 계정 진도를 못 엶: 서울행 없음(스위치가 켜져 있어도)
for(const [what,opts] of [['PC 앱',{owner:'acc-6',native:true}],['기록 충돌',{owner:'acc-7',blocked:true}],['로그인을 못 되살림',{owner:null,restoreFailed:true}],['계정 진도를 못 엶',{owner:'acc-8',unscoped:true}]]){
 const page=await fresh();
 await page.evaluate(()=>history.replaceState(null,'','?seoulAuto=1'));
 await setup(page,{...opts,operating:true});
 check(await page.evaluate(()=>window.__seoul.run())==='skipped',what+': 서울행 없음');
 await page.close();
}

// 7. 저장은 그때의 주인에게만: 주인이 바뀐 뒤 들어온 저장은 버린다(?seoul=1 — 이어 가는 판이라 저장이 바로 쓰인다)
{const page=await fresh();
 await page.evaluate(()=>history.replaceState(null,'','?seoul=1'));
 await setup(page,{owner:'acc-8',arrival:{version:1,stage:'card',dream:'idol'},operating:true});
 await page.evaluate(()=>{window.__seoul.run();});
 await page.waitForFunction(()=>document.querySelector('#seoul-layer')?.matches(':modal'),null,{timeout:20000});
 await page.evaluate(()=>window.SYNKSeoulHost.save({name:'가'}));
 check(await page.evaluate(()=>window.__st.arrival.name==='가'),'같은 주인: 저장됨');
 await page.evaluate(()=>{window.__st.owner='acc-9';window.SYNKSeoulHost.save({name:'나'});});
 check(await page.evaluate(()=>window.__st.arrival.name==='가'),'주인이 바뀐 뒤: 안 씀');
 await page.close();}

// 8. 틀에서 온 값(다른 창의 객체)도 검사를 지난다(?seoul=1 — 이어 가는 판이라 저장이 바로 쓰인다)
{const page=await fresh();
 await page.evaluate(([k,g])=>{localStorage.setItem(k,JSON.stringify(g));history.replaceState(null,'','?seoul=1');},[guestKey,GUEST]);
 await setup(page,{owner:null,operating:false});
 await page.evaluate(()=>{window.__seoul.run();});
 await page.waitForFunction(()=>document.querySelector('#seoul-layer')?.matches(':modal'),null,{timeout:20000});
 await page.waitForFunction(()=>[...document.querySelectorAll('iframe')].some(i=>i.contentWindow?.__seoulFrame));
 const f=page.frames().find(x=>x!==page.mainFrame()&&x.url().includes('/seoul-arrival/'));
 await f.evaluate(()=>window.parent.SYNKSeoulHost.save({scenes:[{id:'s1e01.wrap',at:Date.now(),lines:3}],best:{s1e01:{n:3,t2:true,tr:false}}}));
 const saved=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),guestKey);
 check(saved.scenes.length===1&&saved.best.s1e01.n===3,'틀에서 온 값 저장',JSON.stringify(saved.best));
 await page.close();}

// 9. ?seoul=1로 온 손님이 1화 앞에서 로그인해 다시 불린 뒤 저장하면 내 길로 이어진다(타이틀로 돌아가지 않는다)
{const page=await fresh();
 await page.evaluate(([k,g])=>{localStorage.setItem(k,JSON.stringify(g));history.replaceState(null,'','?seoul=1');},[guestKey,GUEST]);
 await setup(page,{owner:'acc-10',operating:true});
 await page.evaluate(()=>{window.__seoul.run();});
 await page.waitForFunction(()=>window.__panel.open&&document.querySelector('[data-world="seoul-move"]'),null,{timeout:15000});
 await page.evaluate(()=>window.__seoul.moveChoice('yes'));
 await page.waitForFunction(()=>document.querySelector('#seoul-layer')?.matches(':modal'),null,{timeout:20000});
 await page.waitForFunction(()=>[...document.querySelectorAll('iframe')].some(i=>i.contentWindow?.__seoulFrame));
 await sleep(800);
 const f=page.frames().find(x=>x!==page.mainFrame()&&x.url().includes('/seoul-arrival/'));
 check(await f.evaluate(()=>document.querySelector('#s-path').classList.contains('on')),'?seoul=1 · 저장 뒤 내 길로');
 check(await f.evaluate(()=>!document.querySelector('#s-title').classList.contains('on')),'?seoul=1 · 저장 뒤 타이틀이 아님');
 await page.close();}

// 10. 계정 저장이 막히면 손님 사본(유일한 원본)을 지우지 않고 관문으로 — 다음에 다시 묻는다
{const page=await fresh();
 await page.evaluate(([k,g])=>{localStorage.setItem(k,JSON.stringify(g));},[guestKey,GUEST]);
 await setup(page,{owner:'acc-11',operating:true,failSave:true});
 const res=page.evaluate(()=>window.__seoul.run());
 await page.waitForFunction(()=>window.__panel.open&&document.querySelector('[data-world="seoul-move"]'),null,{timeout:15000});
 await page.evaluate(()=>window.__seoul.moveChoice('yes'));
 check(await res==='later','저장 막힘: 관문으로');
 check(await page.evaluate(k=>JSON.parse(localStorage.getItem(k))?.name==='볼로르',guestKey),'저장 막힘: 손님 사본이 남음');
 check(await page.evaluate(()=>window.__st.toasts.length===1),'저장 막힘: 다시 열어 달라는 안내',await page.evaluate(()=>window.__st.toasts[0]));
 await page.close();}

// 11. 묻는 사이 계정이 바뀌면 새 계정에 쓰지 않고 손님 사본을 남긴다
{const page=await fresh();
 await page.evaluate(([k,g])=>{localStorage.setItem(k,JSON.stringify(g));},[guestKey,GUEST]);
 await setup(page,{owner:'acc-12',operating:true});
 const res=page.evaluate(()=>window.__seoul.run());
 await page.waitForFunction(()=>window.__panel.open&&document.querySelector('[data-world="seoul-move"]'),null,{timeout:15000});
 await page.evaluate(()=>{window.__st.owner='acc-13';window.__seoul.moveChoice('yes');});
 check(await res==='later','묻는 사이 계정 바뀜: 관문으로');
 check(await page.evaluate(()=>window.__st.saved.length===0),'묻는 사이 계정 바뀜: 새 계정에 안 씀');
 check(await page.evaluate(k=>localStorage.getItem(k)!==null,guestKey),'묻는 사이 계정 바뀜: 손님 사본이 남음');
 await page.close();}

// 12. 바로가기는 그 길 그대로: 손님 사본이 있어도 서울행을 살펴보지 않는다
for(const search of ['?drama=1','?wardrobe=1','?cafe=1']){
 const page=await fresh();
 await page.evaluate(([k,g,s])=>{localStorage.setItem(k,JSON.stringify(g));history.replaceState(null,'',s);},[guestKey,GUEST,search]);
 await setup(page,{owner:null,operating:true});
 check(await page.evaluate(()=>window.__seoul.active()===false),`바로가기 ${search}: 서울행을 살펴보지 않음`);
 await page.close();
}

// 13. 끝낸 손님도 링크로 오면 첫 장면부터: 틀을 미리 받고, 새 학생증 전에 떠나면 앞 기록이 그대로다.
//     로그인했으면 저장을 묻고, 옮긴 기록이 끝난 기록이면 이어 가는 판이라 서울행 없이 앱으로 간다
{const page=await fresh();
 await page.evaluate(([k,g])=>{localStorage.setItem(k,JSON.stringify({...g,stage:'left'}));},[guestKey,GUEST]);
 await setup(page,{owner:null,operating:true});
 await page.evaluate(()=>window.__seoul.beforeTitle());
 check(await page.evaluate(()=>!!document.querySelector('#seoul-layer')),'끝낸 손님: 틀을 미리 받음');
 await page.evaluate(()=>{window.__done=window.__seoul.run();});
 const f=await seoulFrame(page);
 await firstScene(f,'끝낸 손님: 링크로 오면 첫 장면(다시 보기가 아님 · 앞 기록을 틀에 싣지 않음)');
 await page.evaluate(()=>{window.SYNKSeoulHost.save({stage:'dream',name:'가'});window.SYNKSeoulHost.leave();});
 check(await page.evaluate(()=>window.__done)==='done','끝낸 손님: 판이 끝나면 앱으로');
 check(await page.evaluate(k=>{const g=JSON.parse(localStorage.getItem(k));return g?.stage==='left'&&g.name==='볼로르';},guestKey),'끝낸 손님: 새 학생증 전에 떠나면 앞 기록 그대로');
 await page.close();}
{const page=await fresh();
 await page.evaluate(([k,g])=>{localStorage.setItem(k,JSON.stringify({...g,stage:'left'}));},[guestKey,GUEST]);
 await setup(page,{owner:'acc-14',operating:true});
 await page.evaluate(()=>window.__seoul.beforeTitle());
 const res=page.evaluate(()=>window.__seoul.run());
 await page.waitForFunction(()=>window.__panel.open&&document.querySelector('[data-world="seoul-move"]'),null,{timeout:15000});
 await page.evaluate(()=>window.__seoul.moveChoice('yes'));
 check(await res==='skipped','끝낸 손님이 로그인: 묻고 저장한 뒤 서울행 없음');
 check(await page.evaluate(()=>window.__st.arrival?.stage==='left'),'끝낸 손님이 로그인: 계정에 옮겨짐');
 await page.close();}

// 14. 「내 길」 문: 언어를 바꾸면 글이 바뀌고, 주인이 바뀌면 그 주인 기록으로 맞춘다
{const page=await fresh();
 await setup(page,{owner:'acc-15',arrival:{version:1,stage:'left',dream:'idol'},operating:true});
 await page.evaluate(()=>window.__seoul.syncDoor());
 const door=()=>page.evaluate(()=>{const d=document.querySelector('#my-road-button');return d?{text:d.textContent,hidden:d.hidden}:null;});
 check((await door())?.hidden===false,'문: 기록이 있는 계정에 보임');
 await page.evaluate(async()=>{const {setLang}=await import('/brand-opening/world-lang.mjs');setLang('en');});
 check((await door())?.text==='My road','문: 언어를 바꾸면 글이 바뀜',(await door())?.text);
 await page.evaluate(()=>{window.__st.owner='acc-16';window.__st.arrival=null;window.__seoul.onIdentity();});
 check((await door())?.hidden===true,'문: 기록 없는 계정으로 바뀌면 숨음');
 await page.close();}

// 14b. 학생증 전에 멈춘 학생이 문으로 돌아오면 내 길이 아니라 틀의 시작 화면으로
for(const [stage,screen] of [['dream','#s-title'],['card','#s-path']]){
 const page=await fresh();
 await setup(page,{owner:'acc-18',arrival:{version:1,stage,dream:'idol'},operating:true});
 await page.evaluate(()=>{window.__seoul.openRoad();});
 await page.waitForFunction(()=>document.querySelector('#seoul-layer')?.matches(':modal'),null,{timeout:20000});
 await page.waitForFunction(()=>[...document.querySelectorAll('iframe')].some(i=>i.contentWindow?.__seoulFrame));
 await sleep(800);
 const f=page.frames().find(x=>x!==page.mainFrame()&&x.url().includes('/seoul-arrival/'));
 check(await f.evaluate(s=>document.querySelector(s).classList.contains('on'),screen),`문으로 돌아옴 · ${stage} → ${screen}`);
 await page.close();
}

// 14c. 생활 기록을 다시 세우는 사이의 저장은 잃지 않고 다음 저장이 함께 쓴다(?seoul=1 — 이어 가는 판이라 저장이 바로 쓰인다)
{const page=await fresh();
 await page.evaluate(()=>history.replaceState(null,'','?seoul=1'));
 await setup(page,{owner:'acc-19',arrival:{version:1,stage:'card',dream:'idol'},operating:true});
 await page.evaluate(()=>{window.__seoul.run();});
 await page.waitForFunction(()=>document.querySelector('#seoul-layer')?.matches(':modal'),null,{timeout:20000});
 await page.evaluate(()=>{window.__st.noProgress=true;window.SYNKSeoulHost.save({name:'가'});window.__st.noProgress=false;window.SYNKSeoulHost.save({from:'몽골'});});
 check(await page.evaluate(()=>window.__st.arrival.name==='가'&&window.__st.arrival.from==='몽골'),'기록을 다시 세우는 사이의 저장도 남음');
 await page.close();}

// 14d. 저장이 끝까지 막히면 닫을 때 조용히 버리지 않고 알린다
{const page=await fresh();
 await setup(page,{owner:'acc-20',arrival:{version:1,stage:'card',dream:'idol'},operating:true,failSave:true});
 const res=page.evaluate(()=>window.__seoul.run());
 await page.waitForFunction(()=>document.querySelector('#seoul-layer')?.matches(':modal'),null,{timeout:20000});
 await page.evaluate(()=>{window.SYNKSeoulHost.save({stage:'left'});window.SYNKSeoulHost.leave();});
 check(await res==='done','저장 막힘: 그래도 앱은 이어짐');
 check(await page.evaluate(()=>window.__st.toasts.length===1),'저장 막힘: 못 저장했다고 알림',await page.evaluate(()=>window.__st.toasts[0]));
 await page.close();}

// 14f. 미리 받은 틀은 올리기 전까지 숨기고 누를 수 없다 — 판별이 늦어도 서울행 첫 화면이 비치거나 먼저 눌리지 않는다
{const page=await fresh();
 await setup(page,{owner:null,operating:true});
 await page.addStyleTag({url:base+'/app-shell.css'});   // 실제 앱의 층 규칙(.seoul-layer.is-waiting)
 await page.evaluate(()=>window.__seoul.beforeTitle());
 await page.waitForFunction(()=>!!document.querySelector('#seoul-layer'),null,{timeout:10000});
 check(await page.evaluate(()=>{const d=document.querySelector('#seoul-layer');return d.inert&&getComputedStyle(d).visibility==='hidden';}),'올리기 전 틀은 숨김 · 누를 수 없음');
 check(await page.evaluate(()=>{const r=document.querySelector('#seoul-layer').getBoundingClientRect();return r.right<=0&&r.width>0;}),'올리기 전 틀은 화면 밖(배포 점검 캡처가 덮지 않게), 크기는 그대로');
 await page.evaluate(()=>{window.__done=window.__seoul.run();});
 await page.waitForFunction(()=>document.querySelector('#seoul-layer')?.matches(':modal'),null,{timeout:20000});
 check(await page.evaluate(()=>{const d=document.querySelector('#seoul-layer'),r=d.getBoundingClientRect();return !d.inert&&getComputedStyle(d).visibility==='visible'&&Math.abs(r.left)<1;}),'올리면 보이고 누를 수 있음');
 await page.close();}

// 14g. 앱 밖에서 바로 연 판(배포 점검이 /world/seoul-arrival/을 그렇게 연다): 안내만 보이고, 크기가 바뀌어도 오류가 없다
{const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const page=await context.newPage();const errs=[];
 page.on('pageerror',e=>errs.push(String(e).slice(0,160)));
 await page.goto(base+'/seoul-arrival/index.html',{waitUntil:'load'});await sleep(1500);
 check(await page.evaluate(()=>!!document.querySelector('.outside .go-btn')&&getComputedStyle(document.querySelector('#s-title')).display==='none'),'앱 밖: WORLD 열기 안내만 보임');
 await page.setViewportSize({width:380,height:800});await sleep(800);await page.setViewportSize({width:1440,height:900});await sleep(800);
 check(!errs.length,'앱 밖: 크기가 바뀌어도 오류 없음',errs[0]||'');
 await context.close();}

// 15. 통로는 이상한 값을 조용히 버린다
{const page=await fresh();
 await setup(page,{owner:'acc-17',arrival:{version:1,stage:'card',dream:'idol'},operating:true});
 await page.evaluate(()=>{window.__seoul.run();});
 await page.waitForFunction(()=>document.querySelector('#seoul-layer')?.matches(':modal'),null,{timeout:20000});
 const threw=await page.evaluate(()=>{try{window.SYNKSeoulHost.save();window.SYNKSeoulHost.save(null);window.SYNKSeoulHost.save('x');window.SYNKSeoulHost.save([1]);return false;}catch(e){return String(e);}});
 check(threw===false,'통로: 이상한 값에 던지지 않음',String(threw));
 check(await page.evaluate(()=>window.__st.saved.length===0),'통로: 이상한 값은 안 씀');
 await page.close();}

await browser.close();server.kill();
console.log(fail.length?`실패 ${fail.length}건: ${fail.join(' / ')}`:'모두 통과');
process.exit(fail.length?1:0);
