// 별도 Node 프로세스에서 숫자만 비교한다. 모델이 쓴 코드는 실행하지 않는다.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

export const choices=['댓글 변화','조회 변화','후보 중복'];
export function measure(choice,data){
  if(!choices.includes(choice))throw Error('실험 선택 확인');
  if(choice==='후보 중복'){
    const n=data.후보.filter(x=>x.서버와중복).length;
    return '검토 대상 '+data.후보.length+'건 중 해외 조사와 같은 출처는 '+n+'건입니다.';
  }
  const field=choice==='댓글 변화'?'댓글':'조회';
  const groups=data.계정별성과?.map(x=>[x.브랜드+' '+x.계정,x.기간])??['instagram','facebook','threads'].map(k=>[k,data.채널별24시간성과?.[k]]);
  if(!groups.length)return '계정별 비교 자료 부족';
  return groups.map(([k,rows])=>{
    if(!rows||rows.some(x=>!x||!x.게시물||x[field+'집계수']!==x.게시물))return k+' 비교 자료 부족';
    const [a,b]=rows.map(x=>(x[field]/x.게시물).toFixed(1));
    return k+' 게시물당 '+field+' '+b+' → '+a;
  }).join('\n');
}

export const pilots=['의뢰 정리표','견적 준비표','작업량 계산기'];
// 바깥 요청·파일 쓰기 없이 가상 자료로 한 번 실행해 볼 수 있는 업무 세 가지.
export function prototype(tool,input){
  if(!pilots.includes(tool))throw Error('허용되지 않은 도구');
  const value=(n,max=999)=>{if(!Number.isSafeInteger(n)||n<0||n>max)throw Error('가상 자료 범위');return n;};
  const numbers=input.map(n=>value(n));
  if(tool==='작업량 계산기'){
    if(numbers.length!==3)throw Error('작업 수, 한 건의 분, 묶음 처리 분');
    const [n,m,b]=numbers;
    return {건수:n,건별처리분:n*m,묶음처리분:b,가정한차이분:n*m-b};
  }
  if(tool==='견적 준비표'){
    if(numbers.length!==4)throw Error('범위, 기한, 수량, 사용처');
    const required=['범위','희망일','수량','사용처'];
    return {추가확인:required.filter((_,i)=>!value(numbers[i],1)),입력완료:numbers.every(Boolean)};
  }
  if(!numbers.length||numbers.length>100)throw Error('가상 의뢰 수');
  const unique=[...new Set(numbers)];
  return {가상의뢰:numbers.length,중복제외:numbers.length-unique.length,처리순서:unique};
}

function sandbox(args){
  const file=fileURLToPath(import.meta.url);
  const r=spawnSync(process.execPath,['--permission','--allow-fs-read='+file,file],{
    windowsHide:true,timeout:12000,cwd:tmpdir(),encoding:'utf8',env:{},input:JSON.stringify(args)
  });
  if(r.status!==0||!r.stdout.trim())throw Error('실험 실행 확인');
  return r.stdout.trim();
}
export function runExperiment(choice,data){
  if(!choices.includes(choice))throw Error('허용되지 않은 실험');
  return sandbox({choice,data});
}
export function runPrototype(tool,input){
  if(!pilots.includes(tool))throw Error('허용되지 않은 도구');
  const sample=input??[[1,2,1,3,3,4],[1,0,1,0],[12,4,15]][pilots.indexOf(tool)];
  return {도구:tool,가상입력:sample,실행결과:JSON.parse(sandbox({tool,input:sample}))};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const {choice,data,tool,input}=JSON.parse(readFileSync(0,'utf8'));
  console.log(tool?JSON.stringify(prototype(tool,input)):measure(choice,data));
}
