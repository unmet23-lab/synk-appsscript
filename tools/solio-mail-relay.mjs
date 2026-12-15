// Private Windows operation. The customer application has no SSH or deployment credentials.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {currentAddress,sshArgs} from './자동화서버/노드.mjs';
const valid=x=>{if(!x)throw Error('INVALID_QUEUE');};
const token=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export function canonical(s){
  const {account,enabled,done,high,low,tag,seq,at,signature}=s;
  valid(token(account)&&token(tag)&&token(signature)&&typeof enabled==='boolean');
  valid([seq,at].every(x=>Number.isSafeInteger(x)&&x>0));
  for(const ids of [done,high,low])valid(Array.isArray(ids)&&ids.length<=5000&&ids.every(token));
  const body={account,enabled,done,high,low};
  if(s.v===2||s.v===3){
    const {v,epoch,jobs,rules}=s;
    valid(token(epoch)&&Array.isArray(jobs)&&jobs.length<=5000&&Array.isArray(rules)&&rules.length<=2000);
    for(const t of jobs)valid(Array.isArray(t)&&(t.length===5||
      v===3&&t.length===6&&!t[4]&&typeof t[5]==='string'&&/^20\d\d-\d\d-\d\d$/.test(t[5])&&
      Number.isFinite(Date.parse(t[5]))&&new Date(t[5]).toISOString().slice(0,10)===t[5])&&token(t[0])&&token(t[1])&&
      [0,1,2,3].includes(t[2])&&typeof t[3]==='string'&&(!t[3]||/^20\d\d-\d\d-\d\d$/.test(t[3]))&&typeof t[4]==='boolean');
    for(const r of rules)valid(Array.isArray(r)&&r.length===2&&token(r[0])&&[0,1,2,3].includes(r[1]));
    Object.assign(body,{v,epoch,jobs,rules});
  }
  valid(Object.keys(s).length===Object.keys(body).length+4);
  return JSON.stringify({...body,tag,seq,at,signature});
}
export async function relay(file,receipt,send){
  const stat=fs.lstatSync(file);
  valid(stat.isFile()&&stat.size<=2400000);
  const data=canonical(JSON.parse(fs.readFileSync(file,'utf8')));
  const key=createHash('sha256').update(data).digest('hex');
  if(fs.existsSync(receipt)&&fs.readFileSync(receipt,'utf8')===key)return 'CURRENT';
  valid(['UPDATED','KNOWN'].includes(await send(data)));
  fs.writeFileSync(receipt,key,{mode:0o600});
  return 'SYNCED';
}
async function send(input){
  const command='sudo -n -u solio-brief /usr/bin/flock -w 12 /var/lib/solio-brief/sync.lock /opt/synk-auto/bin/node /opt/solio-brief/current/tools/solio-mail-state.mjs --receive';
  const ssh=path.join(process.env.SystemRoot,'System32','OpenSSH','ssh.exe');
  const res=spawnSync(ssh,['-F','none',...sshArgs(await currentAddress()),command],{input,encoding:'utf8',windowsHide:true,timeout:45000,maxBuffer:8192});
  valid(res.status===0);
  return res.stdout.trim();
}
if(process.argv[1]&&import.meta.url===pathToFileURL(fs.realpathSync(process.argv[1])).href){
  try{
    const folder=path.join(process.env.LOCALAPPDATA,'synk','mail-relay');
    const file=fs.readFileSync(path.join(folder,'source.txt'),'utf8').trim();
    valid(path.isAbsolute(file)&&path.basename(file)==='mail-state.json');
    console.log(await relay(file,path.join(folder,'receipt'),send));
  }catch{console.error('SYNC_NOT_CONFIRMED');process.exitCode=1;}
}
