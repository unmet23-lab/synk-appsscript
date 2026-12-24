import {spawnSync} from 'node:child_process';
import id from '../argon-schedules/scan-read.cjs';
import {mergeSnapshots,slot,localCoverage} from './서버목록.mjs';

export async function receive(items,now){
  const host=await id.currentAddress();
  const r=spawnSync('ssh',['-i',id.KEY,'-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','UserKnownHostsFile='+id.KNOWN.replaceAll('\\','/'),'-o','HostKeyAlias='+id.ALIAS,'-o','CheckHostIP=no','-o','ConnectTimeout=8','synk@'+host,'cat /var/lib/synk-public-leads/snapshots.json'],{encoding:'utf8',timeout:15000,maxBuffer:8388608,windowsHide:true});
  if(r.status!==0)throw Error('서버 목록 미수신');
  const data=JSON.parse(r.stdout);
  const local=localCoverage(data?.frames?.[slot(now)],items,now);
  const result=mergeSnapshots(data,items,now);
  result.local=local;
  if(!result.hours.length&&!result.partial.length)throw Error('최근 서버 목록 없음');
  return result;
}

