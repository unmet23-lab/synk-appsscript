import {spawnSync} from 'node:child_process';
import { prepareEgoSync } from '../lib/브라우저시작.cjs';
import ego from '../lib/ego차례.js';

export async function readWeb({day,run,needed,space}){
  const script=new URL('./웹봇수신.mjs',import.meta.url);
  script.searchParams.set('run',run);
  script.searchParams.set('day',day);
  if(run==='pilot'&&Number.isInteger(space))script.searchParams.set('space',String(space));
  for(const desk of needed)script.searchParams.append('desk',desk);
  return ego.ego실행감싸기({tag:'그록 보고서 검증',maxWaitMs:180000,log:()=>{}},slot=>{
    const command=process.platform==='win32'?'ego-browser.exe':'ego-browser';
    prepareEgoSync();
    const r=spawnSync(command,['nodejs','-e','await import('+JSON.stringify(script.href)+')'],
      {env:slot.env||process.env,encoding:'utf8',windowsHide:true,maxBuffer:2**21,timeout:420000});
    // 오류 시에도 브라우저 로그와 대화 내용을 수집 예약의 공용 기록으로 보내지 않는다.
    const row=[r.stdout,r.stderr].join('\n').split(/\r?\n/).find(s=>s.startsWith('SYNK_BRIEFS='));
    if(r.status!==0||!row)throw Error('웹봇 연결 확인');
    return JSON.parse(row.slice('SYNK_BRIEFS='.length));
  });
}
