// PC에서 수집 서버로 넘긴 apply, data만 사용한다. 답검사와 가리기를 거쳐 기존 수신함에 넣는다.
import fs from 'node:fs';import path from 'node:path';
import { 답검사 } from './lib/카드검사.mjs';
import { 모두가리기 } from './lib/가리기.mjs';
import { 서울날, 서울때, 서울에서, 회차표, 원자쓰기 } from './lib/바탕.mjs';
const jobs=JSON.parse(fs.readFileSync('./목록.json','utf8')).jobs;
const now=Date.now(),root='/srv/synk-collect';
const counts={accepted:0,empty:0,duplicate:0,invalid:0,stale:0,cards:0};
for(const [file,payload] of data){
 const m=/^((?:content-gemini-(?:0600|1200|1700)|info-gemini-(?:univ|visa|jobs|news)))@(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})\.json$/.exec(file);
 if(!m){counts.invalid++;continue}
 const [,id,date,h,min]=m,job=jobs.find(j=>j.id===id&&j.lane==='docs'&&j.who==='gemini'),ts=서울에서(date,h+':'+min);
 if(!job||!job.schedule.times.includes(h+':'+min)||서울날(ts)!==date||서울때(ts)!==h+':'+min){counts.invalid++;continue}
 if(ts>now||date<서울날(now-3*86400000)){counts.stale++;continue}
 const r=답검사(payload,job.section);
 if(!r.됨||(!r.cards.length&&r.버린수)){counts.invalid++;continue}
 const src=path.join(root,'inbox/docs'),name=id+'-'+회차표(ts)+'-recovery.json';
 const exportPath=path.join(root,'exports',job.section,date,'서버_'+job.id+'-'+h+min+'.md');
 if(fs.existsSync(exportPath)||fs.readdirSync(src).some(f=>f.startsWith(id+'-'+회차표(ts)+'-'))){counts.duplicate++;continue}
 const {값,수}=모두가리기({text:(r.report||'')+(r.unavailable.length?'\n\n열지 못한 곳:\n'+r.unavailable.join('\n'):''),cards:r.cards});
 const body={schema:'synk-collect-raw/v1',job:id,section:job.section,who:'gemini',model:'gemini-app-task',slot:new Date(ts).toISOString(),startedAt:null,finishedAt:new Date().toISOString(),promptSha:null,status:r.cards.length?'ok':'empty',code:null,text:값.text,cards:값.cards,redacted:수,usage:{source:'scheduled-chat-recovery',block:id+'@'+date+'T'+h+':'+min}};
 if(apply)원자쓰기(path.join(src,name),body,{표:'docs'});
 counts.accepted++;counts.cards+=r.cards.length;if(!r.cards.length)counts.empty++;
}
console.log(JSON.stringify(counts))
