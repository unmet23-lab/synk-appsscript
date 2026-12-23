import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import id from '../argon-schedules/scan-read.cjs';

const local=f=>fileURLToPath(new URL(f,import.meta.url));
const bundle=await build({entryPoints:[local('./서버수집.mjs')],bundle:true,platform:'node',format:'cjs',minify:true,write:false,
  plugins:[{name:'public-only',setup(b){b.onResolve({filter:/^\.\/선별\.mjs$/},()=>({path:local('./서버목록주소.mjs')}));}}]});
const bytes=bundle.outputFiles[0].contents;
const hash=createHash('sha256').update(bytes).digest('hex');
console.log('공개 목록 수집 파일',hash);
if(process.argv[2]==='--시험파일'&&process.argv[3])fs.writeFileSync(process.argv[3],bytes);
else if(process.argv[2]==='--실행'){
 const host=await id.currentAddress();
 const script=fs.readFileSync(local('./서버목록설치.sh'),'utf8').replaceAll('\r','').replace('__HASH__',hash).replace('__PAYLOAD__',Buffer.from(bytes).toString('base64'));
 const r=spawnSync('ssh',['-i',id.KEY,'-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','UserKnownHostsFile='+id.KNOWN.replaceAll('\\','/'),'-o','HostKeyAlias='+id.ALIAS,'-o','CheckHostIP=no','-o','ConnectTimeout=10','synk@'+host,'sudo -n bash -s'],{input:script,encoding:'utf8',timeout:150000});
 if(r.stdout)console.log(r.stdout);
 if(r.status!==0)throw Error('서버 반영 확인 필요 '+(r.stderr||'').slice(-320));
}
