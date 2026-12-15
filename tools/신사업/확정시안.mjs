// 회사가 확인한 사내용 입력만 처리한다. 메일이나 수락만으로 확정자료를 생성하지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {견적폴더} from '../문의답장/견적.mjs';
import {prepare,makeProof,inspect} from './제작.mjs';
import {digest} from './실습자료.mjs';

const root=path.join(path.dirname(견적폴더),'제작검토');
const ensure=b=>{if(!b)throw Error('RECHECK')};
const json=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
function ordinary(p,dir=false){
  const stat=fs.lstatSync(p);
  ensure(!stat.isSymbolicLink()&&(dir?stat.isDirectory():stat.isFile()&&stat.size<65536&&stat.nlink===1));
}
function read(file){
  ordinary(file);
  const x=json(file);
  ensure(x?.reviewOnly===true&&x.confirmed===true&&Object.keys(x).sort().join(',')==='confirmed,request,reviewOnly');
  ensure(Object.keys(x.request).length===1);
  return {req:x.request,key:digest(prepare(x.request))};
}
export function processQueue(dir=root,build=makeProof,verify=inspect){
  const input=path.join(dir,'확정자료');
  fs.mkdirSync(dir,{recursive:true});
  ordinary(dir,true);
  fs.mkdirSync(input,{recursive:true});
  ordinary(input,true);
  const result={created:[],existing:0,check:0,reviewOnly:true};
  for(const name of fs.readdirSync(input).filter(n=>/\.json$/i.test(n))){
    try{
      ensure(/^[a-f0-9]{32}\.json$/.test(name));
      const file=path.join(input,name), {req,key}=read(file);
      const token=digest([name,key]);
      const receipt=path.join(dir,'proof-'+token+'.json');
      if(fs.existsSync(receipt)){
        ordinary(receipt);
        const {folder,seal}=json(receipt);
        ensure(/^REVIEW-[A-Za-z0-9_-]{6}$/.test(folder));
        const target=path.join(dir,folder);
        ordinary(target,true);
        ensure(verify(target,seal).source===key);
        result.existing++;
        continue;
      }
      const target=fs.mkdtempSync(path.join(dir,'REVIEW-'));
      const folder=path.basename(target),seal=build(req,target);
      ensure(read(file).key===key&&verify(target,seal).source===key);
      fs.writeFileSync(receipt,JSON.stringify({folder,seal})+'\n',{flag:'wx'});
      result.created.push({folder,videoNeedsReview:!!req.training});
    }catch{result.check++}
  }
  return result;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{ensure(process.argv.length===2);console.log(JSON.stringify(processQueue()))}
  catch{console.error('확정자료 폴더를 확인해 주세요.');process.exitCode=1}
}
