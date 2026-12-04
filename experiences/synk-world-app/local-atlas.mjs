// 로컬 WORLD 서버가 내주는 Atlas 엔진 묶음 — 공개 사이트의 /atlas/와 같은 나무다(packages/atlas/tools/build.mjs).
// 짓는 데 몇 초가 걸려, 엔진 원천이 그대로면 지어 둔 것을 다시 쓴다.
import {createHash,randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {build,PACKAGE_ROOT} from '../../packages/atlas/tools/build.mjs';

export async function localAtlas(cache=path.resolve(PACKAGE_ROOT,'../../.tmp/atlas-local')){
 const hash=createHash('sha256');
 for(const part of ['package.json','src','loader','map','tools']){
  const full=path.join(PACKAGE_ROOT,part);
  for(const name of fs.statSync(full).isDirectory()?fs.readdirSync(full,{recursive:true}).sort():['']){
   const file=path.join(full,name);
   if(fs.statSync(file).isFile())hash.update(`${part}/${name.replaceAll('\\','/')}\n`).update(fs.readFileSync(file));
  }
 }
 const commit=hash.digest('hex').slice(0,40),out=path.join(cache,commit);
 if(!fs.existsSync(out)){
  // 여러 서버가 함께 지어도 먼저 옮긴 하나만 남는다.
  const made=`${out}-${randomUUID()}`;
  await build({out:made,state:{commit,dirty:true}});
  try{fs.renameSync(made,out);}
  catch(error){fs.rmSync(made,{recursive:true,force:true});if(!fs.existsSync(out))throw error;}
 }
 return out;
}
