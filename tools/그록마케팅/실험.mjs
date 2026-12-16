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

export function runExperiment(choice,data){
  if(!choices.includes(choice))throw Error('허용되지 않은 실험');
  const file=fileURLToPath(import.meta.url);
  const r=spawnSync(process.execPath,['--permission','--allow-fs-read='+file,file],{
    windowsHide:true,timeout:12000,cwd:tmpdir(),encoding:'utf8',env:{},input:JSON.stringify({choice,data})
  });
  if(r.status!==0||!r.stdout.trim())throw Error('실험 실행 확인');
  return r.stdout.trim();
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const {choice,data}=JSON.parse(readFileSync(0,'utf8'));
  console.log(measure(choice,data));
}
