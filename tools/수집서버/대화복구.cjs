'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
// 잠금과 받는 창은 서버 코드와 함께 쓴다(lib/바탕.mjs, Node 22.12 뒤의 require).
const { 잠그기, 잠금풀기, 대화받기창, 대화받기일 } = require('./lib/바탕.mjs');
const { 쉬는회차 } = require('./lib/목록.mjs');

// 칸마다 받는 창(대화받기창, 회차 뒤 ms). 콘텐츠 · 정보는 PC 내보내기 파일로 이미 받은 회차를 가르고 6시간까지 연다.
// 강사 모집(12-18)은 내보내기 파일이 없어, 서버가 받았다고 답한(accepted · duplicate) 회차를 PC 상태 파일에 적어 다시 열지 않고
// 70시간까지 연다(서버는 사흘 넘은 회차를 받지 않는다). 주말에 PC가 꺼져 있다가 켜져도 지난 회차를 받는다.

function 받음파일() { return path.join(process.env.LOCALAPPDATA || os.homedir(), 'synk', 'gemini-receive-done.json'); }
/**
 * 대화 받기는 한 번에 하나만 돈다(받기.cjs가 받기 잠금을 푼 뒤에 부르므로, 예약 받기와 손으로 돌린 받기가 겹치면 받음 파일 · 서버 기록을
 * 함께 고친다, 12-18 GB5). 잡았으면 풀 함수, 다른 받기가 잡고 있으면 null(기다리지 않는다). 잡은 받기가 죽었거나 10분 넘은 잠금(브라우저 4분 +
 * 보내기 1분의 두 배)은 멈춘 받기가 남긴 것이라 치운다. 풀 때는 제 표가 적힌 잠금만 지운다(바탕.mjs 잠그기, 12-18 수집 서버 검수 b GB8).
 */
function 받기잠금(file = 받음파일() + '.lock', now = Date.now()) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const 차이 = now - Date.now();
  const 표 = 잠그기(file, { 낡음ms: 10 * 60000, 지금: () => Date.now() + 차이 });
  return 표 ? () => { 잠금풀기(file, 표); } : null;
}
/**
 * 받은 회차 표 → { 열쇠: 받은 때 }. 파일이 없으면 빈 표다. 깨진 파일은 빈 표로 읽고, 비켜두기면 옆 이름으로 옮겨 남긴다(받음적기가 잠금 안에서).
 * 그 밖의 읽기 오류는 던진다 — 있는 표를 빈 표로 덮어 받은 회차를 다시 열지 않게(12-18 수집 서버 검수 b GB13).
 */
function 받음읽기(file = 받음파일(), { 비켜두기 = false } = {}) {
  let 글;
  try { 글 = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
  try {
    const j = JSON.parse(글);
    if (j && j.done && typeof j.done === 'object' && !Array.isArray(j.done)) return j.done;
  } catch { /* 아래에서 비켜 둔다 */ }
  if (비켜두기) fs.renameSync(file, `${file}.깨짐-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  return {};
}
/** 받음 표의 값이 받은 때(ISO 시각 글)인가. 비었거나 깨진 값은 받지 않은 회차로 친다(수집 서버 d 검수 GD3). */
const 받은때인가 = (v) => typeof v === 'string' && Number.isFinite(Date.parse(v));
/** 받은 회차 열쇠를 적는다(7일 지난 것과 받은 때가 깨진 것은 지운다). 임시 파일을 쓴 뒤 바꿔 끼워 반쯤 쓴 파일이 남지 않게 한다. */
function 받음적기(keys, now, file = 받음파일()) {
  if (!keys.length) return;
  const done = 받음읽기(file, { 비켜두기: true });
  for (const k of keys) done[k] = new Date(now).toISOString();
  for (const [k, t] of Object.entries(done)) if (!받은때인가(t) || !(Date.parse(t) >= now - 7 * 86400000)) delete done[k];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, done }, null, 1));
  fs.renameSync(tmp, file);
}

function missing(c, now, exists = fs.existsSync, done = null) {
  const result = [];
  let 받음 = done;
  for (const job of require('./목록.json').jobs) {
    if (!대화받기일(job)) continue;
    const [처음, 끝] = 대화받기창[job.section];
    const 넣은때 = job.addedAt ? Date.parse(job.addedAt) : -Infinity;
    for (let ago = 0; ago <= Math.ceil(끝 / 86400000); ago++) {
      const date = new Date(now + 32400000 - ago * 86400000).toISOString().slice(0, 10);
      for (const time of job.schedule.times) {
        const slot = Date.parse(date + 'T' + time + ':00+09:00');
        const age = now - slot;
        if (age < 처음 || age > 끝 || slot < 넣은때 || 쉬는회차(job, slot)) continue;
        const key = job.id + '@' + date + 'T' + time;
        if (job.section === 'lecturer') {
          if (받음 === null) 받음 = 받음읽기();
          // 받은 때가 제대로 적힌 회차만 받은 회차다 — 값이 비거나 깨진 열쇠(null 따위)는 다시 받는다(수집 서버 d 검수 GD3).
          if (Object.hasOwn(받음, key) && 받은때인가(받음[key])) continue;
        } else if (exists(path.join(job.section === 'info' ? c.path뿌리 : c.수요뿌리, date, '서버_' + job.id + '-' + time.replace(':', '') + '.md'))) continue;
        const label = job.section === 'info' ? job.id.replace(/-(jobs|news)$/, '-jobs+news') + ' · ' + time : job.id;
        result.push({ key, label, section: job.section, age });
      }
    }
  }
  return result.sort((a, b) => b.age - a.age);
}

// 로그인한 사용자의 기존 예약 답변 중 정확히 일치하는 블록만 읽는다. 새 채팅과 요청은 만들지 않는다.
// 이 함수는 글로 옮겨 ego 브라우저에서 돌리므로 밖의 이름을 쓰지 않는다. 꼴은 카드 스키마(카드스키마.json)다 — 답은 스키마에 있는 칸만 옮겨
// 연락처 같은 모르는 칸을 PC 임시 파일에도 서버에도 넘기지 않는다(12-18 GB1). 옮긴 칸의 글도 서버와 같은 가리기(lib/가리기.mjs, 주소로 받는다)를
// 거친 뒤에 임시 파일에 쓴다 — 보고서에 섞인 메일 · 전화번호가 PC에 가리기 전 글로 남지 않게(12-18 수집 서버 검수 b GB1).
async function collect(createTaskSpace, items, file, 꼴, 가리기주소) {
  const 맞춤=(v,s)=>{if(v==null||!s)return v;if(Array.isArray(v))return s.items?v.map(x=>맞춤(x,s.items)):v.filter(x=>x===null||typeof x!=='object');if(typeof v==='object'){const o={};for(const k of Object.keys(s.properties||{}))if(Object.hasOwn(v,k))o[k]=맞춤(v[k],s.properties[k]);return o}return v};
  const {모두가리기} = await import(가리기주소);
  const fs = await import('node:fs/promises');
  // 예약 계정 번호는 로그인한 프로필 안에서만 유효하다. 이전 실행이 남긴 공간은 재사용하지 않는다.
  const task = await createTaskSpace('SYNK 수집 누락 확인 '+Date.now(), {profileId:'Profile 7'});
  const data = [];
  try {
    const p = task.page('p1');
    const failed = [];
    let unreadable = 0, unseen = 0;
    for (const label of [...new Set(items.map(x=>x.label))]) {
      const group = items.filter(x=>x.label===label);
      try {
      const 예약 = new URL('https://gemini.google.com/u/'+group[0].slot+'/scheduled?hl=en');
      const 단추 = 'loc=role:button[name*="SYNK 수집 · '+label+'"]';
      await p.goto(예약.href,{timeout:40000,waitUntil:'domcontentloaded'});
      await p.waitForSelector(단추,{timeout:18000});
      const 현재 = new URL(await p.url());
      if (현재.origin!==예약.origin || 현재.pathname!==예약.pathname) throw Error('예약 계정 이동');
      await p.click(단추);
      await p.waitForSelector('loc=role:button[name="Go to chat"]',{timeout:15000});
      await p.click('loc=role:button[name="Go to chat"]');
      // 끝 표식을 기다리다 시간이 다 돼도 읽는다 — 시작 표식만 보이는 잘린 회차를 「읽지 못함」으로 세려고(12-18 GB3). 아무 회차도 보이지 않으면 실패로 센다.
      // 끝 표식은 이번에 받을 회차의 것만 센다 — 앞 회차 답의 끝 표식으로 기다림이 바로 끝나 오늘 답을 놓치지 않게(12-18 수집 서버 검수 b GB11).
      // 받을 회차가 여럿이면(70시간 창) 모든 회차의 끝 표식이 보일 때까지 기다린다 — 어제 답이 먼저 보였다고 늦게 그려지는 오늘 답을 놓치지 않게
      // (수집 서버 c 검수 GC5). 답이 없는 회차가 끼어 있으면 시간이 다 된 뒤에 읽는다.
      // 기다리는 글도 아래 블록 읽기와 같다: 화면 글과, 코드 칸을 풀고 블록 · 줄바꿈 뒤에 줄을 넣은 사본의 글을 대소문자 없이 본다 —
      // <br>로 줄이 바뀌거나 영문 낱말 칸이 바로 붙은 끝 표식에서 기다림만 25초를 다 쓰지 않게(12-18 수집 서버 d 검수 카본 D2).
      const 끝봄=await Promise.resolve().then(()=>p.waitForFunction((keys)=>{const 끝들=keys.map(k=>new RegExp('SYNK-COLLECT-END\\s+'+k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\w@:-])','i'));const 글들=[...(document.querySelectorAll('model-response').length ? document.querySelectorAll('model-response') : document.querySelectorAll('[data-test-id="model-response"][data-turn-status="settled"]'))].flatMap(r=>{const c=r.cloneNode(true);for(const b of c.querySelectorAll('code-block')){const code=b.querySelector('code');b.replaceWith(document.createTextNode('\n'+(code?code.textContent:b.textContent)+'\n'));}for(const e of c.querySelectorAll('p,div,li,pre,br,h1,h2,h3,h4,h5,h6,tr'))e.after(document.createTextNode('\n'));return [r.innerText||'',c.textContent||''];});return 끝들.every(re=>글들.some(t=>re.test(t)))},group.map(x=>x.key),{timeout:25000})).then(()=>true,()=>false);
      // 새 화면(12-17부터 계정마다)은 답 속 JSON을 접힌 코드 칸에 담아 innerText에 「JSON」 한 낱말만 남긴다. 그래서 답마다 화면 글과,
      // 코드 칸을 안쪽 code의 글로 바꾼 사본의 글을 함께 읽는다(옛 화면도 그대로 읽힌다). 태스크 대화는 회차마다 답이 쌓여 마지막 여섯 개를 본다.
      const texts=await p.evaluate(()=>Array.from((document.querySelectorAll('model-response').length ? document.querySelectorAll('model-response') : document.querySelectorAll('[data-test-id="model-response"][data-turn-status="settled"]')),r=>{
        const c=r.cloneNode(true);
        for(const b of c.querySelectorAll('code-block')){const code=b.querySelector('code');b.replaceWith(document.createTextNode('\n'+(code?code.textContent:b.textContent)+'\n'));}
        for(const e of c.querySelectorAll('p,div,li,pre,br,h1,h2,h3,h4,h5,h6,tr'))e.after(document.createTextNode('\n'));
        return [r.innerText||'',c.textContent||''];
      }).slice(-6));
      const RE=/SYNK-COLLECT-BEGIN\s+([\w@:-]+)\s+(?:JSON\s+)?(?:\x60\x60\x60(?:json)?\s+)?(\{[\s\S]*?\})\s*(?:\x60\x60\x60\s*)?SYNK-COLLECT-END\s+\1(?![\w@:-])/gi;
      const blocks=texts.flatMap(pair=>pair.flatMap(s=>Array.from(s.matchAll(RE),m=>[m[1],m[2]]))).reverse();
      let 봄=false;
      for (const x of group) {
        // 시작 표식도 블록 읽기와 같은 공백 · 회차 경계로 찾는다(표식 다음 줄에 회차 열쇠가 와도 「읽지 못함」으로 센다, 수집 서버 c 검수 GC8).
        const 시작=new RegExp('SYNK-COLLECT-BEGIN\\s+'+x.key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\w@:-])');
        let got=null;
        for (const block of blocks) {
          if (block[0]!==x.key || block[1].length>250000) continue;
          try {
            const payload=맞춤(JSON.parse(block[1]),꼴);
            if (Array.isArray(payload.cards) && typeof payload.report==='string') { got=모두가리기(payload).값; break; }
          } catch { /* 잘린 응답은 넣지 않는다 */ }
        }
        if (got) { data.push([x.key.replace(':','-')+'.json',got]); 봄=true; }
        else if (texts.some(pair=>pair.some(s=>시작.test(s)))) { unreadable++; 봄=true; } // 블록은 보이나 읽지 못함
        else unseen++; // 이 회차의 답이 보이지 않음(같은 태스크의 다른 회차가 보였어도 회차마다 센다, GC5)
      }
      if (!끝봄 && !봄) failed.push(label);
      } catch { failed.push(label); }
    }
    await fs.writeFile(file,JSON.stringify({data,failed:failed.length,unreadable,unseen}),{flag:'wx',mode:0o600});
  } finally { await task.finish({keep:[]}); }
}

// 같은 분야라도 시각별로 다른 계정이 예약을 소유할 수 있다. 일치하는 예외가 깨졌으면 다른 계정으로 가지 않는다.
function 받기계정(slots, item) {
  const 예외 = slots.byLabel;
  const slot = 예외 && Object.hasOwn(예외, item.label) ? 예외[item.label] : slots[item.section];
  return Number.isInteger(slot) && slot >= 0 && slot <= 99 ? slot : null;
}

async function recover(c, now=Date.now()) {
  const config = path.join(process.env.LOCALAPPDATA || os.homedir(),'synk','gemini-receive.json');
  if (!fs.existsSync(config)) return;
  const slots=JSON.parse(fs.readFileSync(config,'utf8'));
  const 기다림=()=>missing(c,now).filter(x=>받기계정(slots,x)!==null);
  if (!기다림().length) return;
  const 풀기=받기잠금(undefined, now);
  if (!풀기) return {busy:true};
  // 잠금을 잡은 뒤 받을 회차를 다시 센다 — 잠금 밖에서 센 표는 그사이 다른 받기가 받아 적은 회차를 품을 수 있다(12-18 수집 서버 d 검수 카본 D1).
  try { const waiting=기다림(); return waiting.length ? await 받아넘기기(waiting, slots, now) : undefined; } finally { 풀기(); }
}

async function 받아넘기기(waiting, slots, now) {
  const queue=[...new Set(waiting.map(x=>x.label))];
  const index=queue.length<=2 ? 0 : Math.floor(now/3600000)%queue.length;
  const labels=queue.concat(queue).slice(index,index+2);
  const items=waiting.filter(x=>labels.includes(x.label)).map(x=>({...x,slot:받기계정(slots,x)}));
  const folder=fs.mkdtempSync(path.join(os.homedir(),'ego','synk-receive-'));
  const script=path.join(folder,'read.mjs'), file=path.join(folder,'result.json');
  try {
    const 꼴=JSON.parse(fs.readFileSync(path.join(__dirname,'카드스키마.json'),'utf8'));
    const 가리기주소=pathToFileURL(path.join(__dirname,'lib','가리기.mjs')).href;
    fs.writeFileSync(script,'await ('+collect.toString()+')(createTaskSpace,'+JSON.stringify(items)+','+JSON.stringify(file)+','+JSON.stringify(꼴)+','+JSON.stringify(가리기주소)+');',{flag:'wx'});
    if (!process.env.NODE_TEST_CONTEXT) await require('../lib/브라우저시작.cjs').prepareEgo().catch(() => {});
    const r=spawnSync('ego-browser',['nodejs','-e','await import('+JSON.stringify(pathToFileURL(script).href)+')'],{windowsHide:true,timeout:240000});
    if (r.status!==0 || !fs.existsSync(file)) throw Error('browser');
    const {data,failed,unreadable=0,unseen=0}=JSON.parse(fs.readFileSync(file,'utf8'));
    if (!data.length) return {missing:items.length,accepted:0,failed,unreadable,unseen};
    const {currentAddress,sshArgs}=await import('../자동화서버/노드.mjs');
    const address=await currentAddress();
    const input='const apply=true,data=JSON.parse('+JSON.stringify(JSON.stringify(data))+');\n'+fs.readFileSync(path.join(__dirname,'lib','대화복구.mjs'),'utf8');
    const cmd='cd /opt/synk-collect/app/tools/수집서버 && sudo -n -u synk-argon-ultra -g synk-collect-lanes /opt/synk-collect/bin/node --input-type=module -';
    const send=spawnSync('ssh',[...sshArgs(address),cmd],{input,encoding:'utf8',timeout:60000,windowsHide:true});
    if (send.status!==0) throw Error('send');
    const counts=JSON.parse(send.stdout);
    받음적기(받은강사회차(counts.results), now);
    return {missing:items.length,accepted:counts.accepted,duplicate:counts.duplicate,empty:counts.empty,failed,unreadable,unseen};
  } finally {
    for (const f of [script,file]) { try { fs.unlinkSync(f); } catch {} }
    try { fs.rmdirSync(folder); } catch {}
  }
}

/** 서버 답의 회차별 결과 → PC가 다시 열지 않을 강사 모집 회차 열쇠(받음 · 이미 받음만). 블록이 없거나 깨진 회차는 적지 않아 다음 받기가 다시 연다. */
function 받은강사회차(results) {
  if (!results || typeof results !== 'object') return [];
  return Object.entries(results).filter(([k, v]) => /^lecturer-gemini@\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(k) && (v === 'accepted' || v === 'duplicate')).map(([k]) => k);
}

module.exports={missing,recover,collect,받음읽기,받음적기,받은강사회차,받기잠금,받기계정};
