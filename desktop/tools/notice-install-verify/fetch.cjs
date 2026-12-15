'use strict';
if(process.env.RUNNER_ENVIRONMENT!=='github-hosted')throw Error('Only disposable hosts');
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const updater=require('../../src/platform-update.cjs');
async function main(){
 const dst=process.env.RUNNER_TEMP, qa=path.join(dst,'notice-qa');
 fs.mkdirSync(qa);
 const d=await (await fetch(updater.MANIFEST_URL,{signal:AbortSignal.timeout(30000)})).json();
 updater.verifyManifestSignature(d);
 const r=updater.validateManifest(d,{arch:process.arch,platform:process.platform,currentVersion:d.version,currentBuildId:d.buildId});
 console.log(r);
 const file=path.join(dst,process.platform==='darwin'?'notice.dmg':'notice.exe');
 const page=await fetch('https://synk.im/shift/solio/',{signal:AbortSignal.timeout(30000)});
 if(!page.ok)throw Error('Download page unavailable '+page.status);
 const html=await page.text();
 const links=[...html.matchAll(/<a\b[^>]*?\shref="([^"]+)"/gi)].map(m=>m[1]);
 const download=links.find(url=>url===r.artifact.url);
 if(!download)throw Error('Public download link did not match the signed release');
 console.log('Verified download from the public page',download);
 const response=await fetch(download,{signal:AbortSignal.timeout(180000)});
 if(!response.ok)throw Error('HTTP '+response.status);
 const bytes=Buffer.from(await response.arrayBuffer());
 if(bytes.length!==r.artifact.bytes||crypto.createHash('sha256').update(bytes).digest('hex')!==r.artifact.sha256)throw Error('Artifact verification failed');
 fs.writeFileSync(path.join(qa,'artifact.json'),JSON.stringify(r));
 fs.writeFileSync(file,bytes,{flag:'wx'});
}
main().catch(e=>{console.error(e);process.exitCode=1});
