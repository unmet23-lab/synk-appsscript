'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

function missing(c, now, exists = fs.existsSync) {
  const result = [];
  for (const job of require('./목록.json').jobs) {
    if (job.lane !== 'docs' || job.who !== 'gemini' || !['content','info'].includes(job.section)) continue;
    const root = job.section === 'info' ? c.path뿌리 : c.수요뿌리;
    for (const ago of [0,1]) {
      const date = new Date(now+32400000-ago*86400000).toISOString().slice(0,10);
      for (const time of job.schedule.times) {
        const age = now - Date.parse(date+'T'+time+':00+09:00');
        if (age < 45*60000 || age > 6*3600000) continue;
        if (exists(path.join(root,date,'서버_'+job.id+'-'+time.replace(':','')+'.md'))) continue;
        const key = job.id+'@'+date+'T'+time;
        const label = job.section==='content' ? job.id : job.id.replace(/-(jobs|news)$/,'-jobs+news')+' · '+time;
        result.push({ key, label, section:job.section, age });
      }
    }
  }
  return result.sort((a,b)=>b.age-a.age);
}

// 로그인한 사용자의 기존 예약 답변 중 정확히 일치하는 블록만 읽는다. 새 채팅과 요청은 만들지 않는다.
async function collect(taskSpace, items, file) {
  const fs = await import('node:fs/promises');
  const task = await taskSpace('SYNK 수집 누락 확인');
  const data = [];
  try {
    const p = task.page('p1');
    const failed = [];
    for (const label of [...new Set(items.map(x=>x.label))]) {
      const group = items.filter(x=>x.label===label);
      try {
      await p.goto('https://gemini.google.com/u/'+group[0].slot+'/scheduled?hl=en',{timeout:40000,waitUntil:'domcontentloaded'});
      await p.waitForSelector('text=SYNK 수집 · '+label,{timeout:18000});
      await p.click('text=SYNK 수집 · '+label);
      await p.waitForSelector('text=Go to chat',{timeout:15000});
      await p.click('text=Go to chat');
      await p.waitForFunction(()=>[...document.querySelectorAll('model-response')].some(r=>r.innerText.includes('SYNK-COLLECT-END')),undefined,{timeout:25000});
      const blocks=await p.evaluate(()=>Array.from(document.querySelectorAll('model-response'),r=>r.innerText).slice(-4).flatMap(s=>Array.from(s.matchAll(/SYNK-COLLECT-BEGIN\s+([\w@:-]+)\s+(?:JSON\s+)?(?:\x60\x60\x60(?:json)?\s+)?(\{[\s\S]*?\})\s*(?:\x60\x60\x60\s*)?SYNK-COLLECT-END\s+\1(?![\w@:-])/gi),m=>[m[1],m[2]])));
      blocks.reverse();
      for (const x of group) {
        const block = blocks.find(b=>b[0]===x.key);
        if (!block || block[1].length>250000) continue;
        try {
          const payload=JSON.parse(block[1]);
          if (Array.isArray(payload.cards) && typeof payload.report==='string') data.push([x.key.replace(':','-')+'.json',payload]);
        } catch { /* 잘린 응답은 넣지 않는다 */ }
      }
      } catch { failed.push(label); }
    }
    await fs.writeFile(file,JSON.stringify({data,failed:failed.length}),{flag:'wx',mode:0o600});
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
  const waiting=missing(c,now).filter(x=>받기계정(slots,x)!==null);
  if (!waiting.length) return;
  const queue=[...new Set(waiting.map(x=>x.label))];
  const index=queue.length<=2 ? 0 : Math.floor(now/3600000)%queue.length;
  const labels=queue.concat(queue).slice(index,index+2);
  const items=waiting.filter(x=>labels.includes(x.label)).map(x=>({...x,slot:받기계정(slots,x)}));
  const folder=fs.mkdtempSync(path.join(os.homedir(),'ego','synk-receive-'));
  const script=path.join(folder,'read.mjs'), file=path.join(folder,'result.json');
  try {
    fs.writeFileSync(script,'await ('+collect.toString()+')(taskSpace,'+JSON.stringify(items)+','+JSON.stringify(file)+');',{flag:'wx'});
    const r=spawnSync('ego-browser',['nodejs','-e','await import('+JSON.stringify(pathToFileURL(script).href)+')'],{windowsHide:true,timeout:240000});
    if (r.status!==0 || !fs.existsSync(file)) throw Error('browser');
    const {data,failed}=JSON.parse(fs.readFileSync(file,'utf8'));
    if (!data.length) return {missing:items.length,accepted:0,failed};
    const {currentAddress,sshArgs}=await import('../자동화서버/노드.mjs');
    const address=await currentAddress();
    const input='const apply=true,data=JSON.parse('+JSON.stringify(JSON.stringify(data))+');\n'+fs.readFileSync(path.join(__dirname,'lib','대화복구.mjs'),'utf8');
    const cmd='cd /opt/synk-collect/app/tools/수집서버 && sudo -n -u synk-argon-ultra -g synk-collect-lanes /opt/synk-collect/bin/node --input-type=module -';
    const send=spawnSync('ssh',[...sshArgs(address),cmd],{input,encoding:'utf8',timeout:60000,windowsHide:true});
    if (send.status!==0) throw Error('send');
    const counts=JSON.parse(send.stdout);
    return {missing:items.length,accepted:counts.accepted,duplicate:counts.duplicate,empty:counts.empty,failed};
  } finally {
    for (const f of [script,file]) { try { fs.unlinkSync(f); } catch {} }
    try { fs.rmdirSync(folder); } catch {}
  }
}
module.exports={missing,recover,collect,받기계정};
