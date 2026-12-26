// 로컬 WORLD 서버가 공개 사이트와 같은 자리에서 내주는 묶음 둘: Atlas 엔진(/atlas/, packages/atlas/tools/build.mjs)과
// SYNK 앱들이 함께 쓰는 상자(/assets/me/, experiences/play-common/me/build.mjs).
// 짓는 데 몇 초가 걸려, 원천이 그대로면 지어 둔 것을 다시 쓴다.
import {createHash,randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const REPO=path.resolve(import.meta.dirname,'../..');

async function kept(root,parts,cache,make){
 const hash=createHash('sha256');
 for(const part of parts){
  const full=path.join(root,part);
  for(const name of fs.statSync(full).isDirectory()?fs.readdirSync(full,{recursive:true}).sort():['']){
   const file=path.join(full,name);
   if(fs.statSync(file).isFile())hash.update(`${part}/${name.replaceAll('\\','/')}\n`).update(fs.readFileSync(file));
  }
 }
 const commit=hash.digest('hex').slice(0,40),out=path.join(cache,commit);
 if(!fs.existsSync(out)){
  // 여러 서버가 함께 지어도 먼저 옮긴 하나만 남는다.
  const made=`${out}-${randomUUID()}`;
  await make(made,commit);
  try{fs.renameSync(made,out);}
  catch(error){fs.rmSync(made,{recursive:true,force:true});if(!fs.existsSync(out))throw error;}
 }
 return out;
}
export async function localAtlas(cache=path.join(REPO,'.tmp/atlas-local')){
 const {build,PACKAGE_ROOT}=await import('../../packages/atlas/tools/build.mjs');
 return kept(PACKAGE_ROOT,['package.json','src','loader','map','tools'],cache,(out,commit)=>build({out,state:{commit,dirty:true}}));
}
export async function localMe(cache=path.join(REPO,'.tmp/me-local')){
 const {build}=await import('../play-common/me/build.mjs'),root=path.join(REPO,'experiences/play-common/me');
 return kept(root,fs.readdirSync(root).filter(name=>name!=='dist'),cache,out=>build(out));
}
