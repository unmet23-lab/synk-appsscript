'use strict';
// 채널별 전환을 한 번에 새로 센다. 대화창이나 AI가 없어도 같은 차례로 돈다.
//   node tools/SNS전환/매일.cjs [개인 보관함의 실험 폴더] [--보고]
// 공개본에 유입 표시가 남았는지와 게시글 링크를 본 뒤 전환을 세고, 같은 시각까지의 경로를 나눈다.
// 실패하면 거기서 멈추고 앞의 편성 자료를 그대로 둔다. 폴더를 적지 않으면 보관함에서 찾는다.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
function findDir(home=os.homedir()){
 const base=path.join(home,'Documents','SYNK-보관함','홍보마케팅','outputs');
 const found=fs.readdirSync(base).map(d=>path.join(base,d,'실험','SNS')).filter(d=>fs.existsSync(path.join(d,'전환공개.json')));
 if(found.length!==1)throw Error('전환 실험 폴더가 '+found.length+'곳입니다');
 return found[0];
}
function reason(r){
 try{
  const gone=JSON.parse(r.stdout).filter(x=>!['exact','updated'].includes(x[2])).map(x=>x[0]);
  if(gone.length)return '유입 표시가 없는 파일: '+gone.join(', ');
 }catch{}
 return String(r.stderr||r.error?.message||'까닭 모름').trim().split('\n').at(-1).slice(0,160);
}
function daily({dir,report=false,run=spawnSync}={}){
 try{
  dir??=findDir();
  const extra=report?['--보고']:[];
  // 전환 집계는 PC가 바쁠 때 75초까지 걸렸다. 그 단계만 넉넉히 기다린다.
  const call=(...args)=>run(process.execPath,args,{cwd:root,encoding:'utf8',timeout:args[0].endsWith('갱신.cjs')?240000:120000,windowsHide:true});
  const must=(name,...args)=>{
   const r=call(...args);
   if(r.status!==0)throw Error(name+' 단계에서 멈췄습니다. '+reason(r));
   return r.stdout;
  };
  must('공개본 확인',path.join(dir,'측정검사.cjs'));
  // 예약 글 하나만 어긋나도 실패로 끝난다. 그 글은 게시 회차가 고치고 집계는 이어 간다.
  call(path.join(dir,'게시대조.cjs'));
  const {healthy,total,excluded}=JSON.parse(must('전환 집계',path.join(__dirname,'갱신.cjs'),dir,...extra));
  must('경로 분석',path.join(dir,'경로분석.cjs'),...extra);
  // 다 세었어도 측정에 문제가 있으면 편성은 그대로 멈춰 있다. 아무도 모르게 멈추지 않도록 까닭을 알린다.
  if(!healthy)throw Error('집계는 했지만 측정에 문제가 있어 편성을 바꾸지 않습니다. '+
   (excluded.conflicts?'출처가 둘 이상인 기록 '+excluded.conflicts+'건':
    excluded.unmatchedOrders?'주문 장부와 맞지 않는 주문 '+excluded.unmatchedOrders+'건':'방문 기록이나 조회수 자료가 하루 넘게 새로 들어오지 않았습니다'));
  return {상태:'정상',도착:total.visits,광고문의:excluded.ads};
 }catch(e){return {상태:'오류',오류:e.message}}
}
if(require.main===module){
 const args=process.argv.slice(2),result=daily({dir:args.find(a=>!a.startsWith('--')),report:args.includes('--보고')});
 console.log(JSON.stringify(result));
 if(result.상태!=='정상')process.exitCode=1;
}
module.exports={daily,findDir};
