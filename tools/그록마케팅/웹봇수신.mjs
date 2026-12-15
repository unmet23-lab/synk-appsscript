// Ego CLI 안에서만 실행한다. 봇 ID는 공용 저장소와 프로세스 인자에 남기지 않는다.
import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {collect,targets} from './웹봇읽기.mjs';

const args=new URL(import.meta.url).searchParams;
const day=args.get('day'),run=args.get('run'),needed=args.getAll('desk');
const file=join(homedir(),'Documents','SYNK-보관함','홍보마케팅','웹봇','설정.json');
const {bots}=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
targets(bots);
const name='그록 홍보팀 보고서 PC 연결';
const prior=(await listTaskSpaces()).find(s=>s.name===name);
// 수동 연동 시험만 같은 작업 공간을 지정해 이어 간다. 사용자가 쓰는 창에는 접근하지 않는다.
if(prior&&(run!=='pilot'||String(prior.id)!==args.get('space')||prior.ownership!=='agent'||prior.profileId!=='Profile 7'))throw Error('공간 사용 중');
const space=prior?await taskSpace(prior.id):await taskSpace(name,{profileId:'Profile 7'});
try{
  const tabs=await space.tabs();
  if(tabs.length!==1)throw Error('탭 확인');
  const tab=tabs[0];
  const p=tab.label?space.page(tab.label):await space.adopt(tab.page);
  const reports=await collect(p,{bots,day,run,needed});
  console.log('SYNK_BRIEFS='+JSON.stringify(reports));
}finally{
  if(!prior)await space.finish({keep:[]});
}
