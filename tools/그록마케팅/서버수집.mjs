import fs from 'node:fs';
import page from '../lib/공개쪽읽기.js';
import {discover} from './공개외주목록.mjs';
import {record,slot,serialReader} from './서버목록.mjs';

async function run(){
  const file='snapshots.json',now=Date.now(),errors=[];
  const previous=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;
  const cooldown=previous?.cooldown||{};
  const read=serialReader(page.읽기,cooldown);
  const items=await discover(read,slot(now).slice(0,10),[],errors);
  const state=record(previous,items,errors,now);
  state.cooldown=cooldown;
  const tmp=file+'.'+process.pid+'.tmp';
  fs.writeFileSync(tmp,JSON.stringify(state),{mode:0o600});
  fs.renameSync(tmp,file);
  console.log(JSON.stringify({slot:slot(now),count:items.length,errors:state.frames[slot(now)].errors}));
  if(!items.length)process.exitCode=1;
}
run().catch(()=>{console.error('공개 외주 목록 수집 실패');process.exitCode=1;});
