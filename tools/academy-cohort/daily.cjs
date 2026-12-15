'use strict';
// 조회만 하는 예약. 작업실에는 GET 한 번, 보고서와 초안은 비공개 PC에만 쓴다.
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const A=require('../../experiences/academy-cohort/core.js');
const {intake,kst,hash,assert}=require('./intake.cjs');
const {plan,blank}=require('./matching.cjs');
const recruit=require('./recruit.cjs');
const reach=require('./reach.cjs');
const read=file=>fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'');
const json=file=>JSON.parse(read(file));
const random=()=>crypto.randomBytes(32).toString('hex');
function replace(file,value){
  const tmp=file+'.'+random()+'.tmp';
  fs.writeFileSync(tmp,typeof value==='string'?value:JSON.stringify(value,null,2),{flag:'wx',mode:0o600});
  fs.renameSync(tmp,file);
}
function input(base){
  const dir=path.join(base,'알림');
  const rows=A.load(read(path.join(dir,'수업.json')));
  const controls=json(path.join(dir,'연결.json'));
  const profiles=json(path.join(base,'자동운영','강사프로필.json'));
  const file=path.join(base,'자동운영','시연일정.json');
  const panel=fs.existsSync(file)?json(file):{a:[],b:[],held:[]};
  return {rows,controls,profiles,panel,source:hash([rows,controls,profiles,panel])};
}
const exportsList=['통합수업.json','연결초안.json'];
function verify(base,exported,now=Date.now()){
  const dir=path.join(base,'자동운영'), meta=json(path.join(dir,'상태.json'));
  const {rows,source}=input(base);
  assert(!fs.existsSync(path.join(dir,'실행중'))&&source===meta.source&&meta.status==='완료'&&
    meta.at>=meta.collected&&meta.at-meta.collected<900000&&now>=meta.at&&now-meta.at<1800000&&hash(A.load(read(exported)))===hash(rows));
  for(const file of exportsList)assert(hash(read(path.join(dir,file)))===meta[file]);
  return true;
}
// 프로세스가 강제로 종료된 경우에만 남은 잠금을 복구한다.
function acquire(lock){
  const pid=path.join(lock,'pid');
  try{fs.mkdirSync(lock);}
  catch(e){
    if(e.code!=='EEXIST'||Date.now()-fs.statSync(lock).mtimeMs<600000)throw e;
    if(fs.existsSync(pid)){
      const owner=Number(read(pid));
      assert(Number.isInteger(owner)&&owner>0);
      try{process.kill(owner,0);throw e;}catch(status){if(status.code!=='ESRCH')throw status;}
      fs.unlinkSync(pid);
    }
    // 다른 실행이 먼저 잠금을 잡으면 pid가 들어 있는 디렉터리를 지울 수 없다.
    fs.rmdirSync(lock);
    fs.mkdirSync(lock);
  }
  fs.writeFileSync(pid,String(process.pid),{flag:'wx',mode:0o600});
  return ()=>{fs.unlinkSync(pid);fs.rmdirSync(lock);};
}
async function daily(base,fetchInbox,clock=Date.now,fetchVisits){
  const dir=path.join(base,'자동운영'),local=n=>path.join(dir,n),lock=local('실행중');
  fs.mkdirSync(dir,{recursive:true});
  const unlock=acquire(lock);
  let stage='장부';
  try{
    const state=local('등록.json'),prev=local('이전등록.json');
    const first=!fs.existsSync(state);
    if(first)assert(!fs.existsSync(prev)&&!fs.existsSync(local('통합수업.json')));
    replace(local('상태.json'),{status:'대조 중'});
    replace(local('오늘.txt'),'새 대조를 진행 중입니다. 이전 자료는 사용하지 마세요.');
    for(const name of exportsList)replace(local(name),{status:'미확인'});
    if(first)replace(state,{salt:random(),ledger:[]});
    if(!fs.existsSync(local('강사프로필.json'))) replace(local('강사프로필.json'),blank());
    const prior=json(state);
    stage='알림의 수업.json, 연결.json과 강사프로필.json 파일 형식';
    const data=input(base);
    stage='문의 수집';
    const inbox=await fetchInbox();
    const now=clock(),latest=Date.parse(inbox.run?.lastSuccessAt);
    assert(inbox.schedulerEnabled===true&&inbox.settings?.enabled===true&&inbox.run?.status==='ready'&&
      inbox.run.lastCollectionStatus==='ready'&&now>=latest&&now-latest<900000&&Array.isArray(inbox.items));
    stage='연결.json 익명 번호, 문의 연결과 등록.json 중복';
    const batch=intake({...data,items:inbox.items,now,salt:prior.salt,ledger:prior.ledger});
    stage='강사프로필.json 순번, 날짜와 자격';
    const report=plan(batch,data.profiles,data.controls.feb,now);
    stage='시연일정.json의 평가자 두 명과 기존 약속';
    const recruitment=recruit.report(batch,data.panel,now);
    report.text+='\n'+recruitment.text;
    report.text+='\n'+await reach.report(recruitment.summary,now,fetchVisits);
    report.text+=require('./campaign.cjs').report(base,batch,recruitment.summary,data.controls.feb,now);
    const merged=A.dump(batch.merged);
    const files={'통합수업.json':merged,'연결초안.json':JSON.stringify({open:false,feb:'',people:batch.proposals},null,2)};
    const summary=report.text+'\n\n신규 비활성 연결 초안 '+batch.proposals.length+'건\n바탕 '+data.source.slice(0,16)+
      '\n대조 완료 후 30분간만 유효합니다.\n수정 중인 화면에는 복원하지 마세요. 최신 수업 자료 대조 후 새 빈 창에서만 사용하세요.';
    stage='저장';
    assert(input(base).source===data.source&&hash(json(state))===hash(prior));
    if(hash(prior.ledger)!==hash(batch.next)){
      replace(prev,prior);
      replace(state,{salt:prior.salt,ledger:batch.next});
    }
    const meta={source:data.source,status:'완료',at:now,collected:latest};
    for(const [name,text] of Object.entries(files)){ replace(local(name),text);meta[name]=hash(text); }
    replace(local(kst(now)+'.txt'),summary);
    replace(local('오늘.txt'),summary);
    replace(local('상태.json'),meta);
    return {registered:batch.next.length,merged:batch.merged.length,pending:report.review.length,questions:batch.coaching.length,latest:kst(latest)};
  }catch{
    const msg=stage+' 미확인. 인원과 배정은 새 수집 완료 뒤 확인하세요. 이전 자료를 사용하지 마세요.';
    replace(local('오늘.txt'),msg);
    replace(local('상태.json'),{status:'미확인'});
    for(const name of exportsList)replace(local(name),{status:'미확인'});
    throw Error(msg);
  }finally{unlock();}
}
module.exports={daily,verify};
if(require.main===module){
  const base=path.join(require('node:os').homedir(),'Documents','SYNK-보관함','SHIFT','교육자양성_20261214');
  const args=process.argv.slice(2);
  (async()=>{
    if(args.length){
      assert(args.length===2&&args[0]==='--대조');
      verify(base,args[1]); console.log('현재 바탕과 최신 내보내기, 통합 파일이 일치합니다.');return;
    }
    console.log(await daily(base,async()=>{
      const ws=await require('../작업실예약.js').connect();
      return ws.get('/api/website-inquiries');
    },Date.now,reach.read));
  })().catch(()=>{console.error('대조 미확인. 실행 잠금과 오늘 보고서를 확인하세요.');process.exitCode=1;});
}
