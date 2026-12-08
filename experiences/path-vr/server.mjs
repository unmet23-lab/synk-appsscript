import { sharedAccountServer } from '../synk-account/server-shared.mjs';
import http from 'node:http';
import https from 'node:https';
import {readFile,stat,readdir,realpath} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {jobFiles,validateJob} from './workday/engine/job-schema.mjs';
import {PACK_LANGUAGES,PACK_SCHEMA} from './workday/engine/i18n.mjs';
import {validateSimJob} from './workday/sim/sim-schema.mjs';
import {validateReality} from '../../tools/path일터현장/schema.mjs';
const ROOT=fileURLToPath(new URL('.',import.meta.url));
const PUBLIC=['index.html','style.css','app.mjs','model.mjs','scene.mjs','xr.mjs','vendor/three.module.js','vendor/three.core.js','vendor/engine.js','vendor/trail.js','vendor/personalization.js',...['SUIT.woff2','InterTight.woff2','DMMono.woff2','logo-path.webp','logo-path-320.webp','brand/synk-master-dark.svg','brand/synk-master-white.svg','brand/favicon.svg','path-vr-felt.webp','path-vr-felt-480.webp','PathSans-ui.woff2','PathSans-rest.woff2','slab-cream-long.webp','slab-blush-long.webp','slab-coral-long.webp','badge-check.webp','wide-cream.webp','wide-lapis.webp','wide-butter.webp','path-scene-home-1280.webp'].map(n=>'assets/'+n)];
const INTERVIEW_PUBLIC=['index.html','style.css','room.mjs','app.mjs','dialogue.mjs','content.mjs','actors.mjs','audio.mjs','voice.mjs','audio-worklet.js','credits.json','film-manifest.json','film-player.mjs','film/index.html','film/style.css','film/preview.mjs','film/compare.html','film/compare.css','film/compare.mjs','film/nanobanana.html','film/rehearsal.html','film/rehearsal.css','film/rehearsal.mjs','film/rehearsal-companion.mjs','film/rehearsal-session.mjs','film/answer-followup.mjs','film/listening-sequence.mjs','film/strict-vr.mjs','film/room-space.mjs','film/speech-turn.mjs','film/strict-manifest.json'].map(n=>'interview/'+n);
// 일터 체험(workday): code files are named one by one. A job's data is found by following the
// catalogue: jobs/index.json -> job.json and manifest.json -> the photographs, name audio and films they
// name. Folders are never listed, so a job's production/ working folder cannot become public.
// The learner's language comes in packs: i18n/ui/<lang>.json for the pages, i18n/<job>/<lang>.json for a job,
// listed like the job's own files (only for an open job that passes its check). i18n/build.mjs and terms.json stay private.
export const WORKDAY_PUBLIC=Object.freeze(['index.html','hub.mjs','play.html','play.mjs','closing-steps.mjs','workday.css','jobs/index.json',...['job-schema.mjs','session.mjs','record.mjs','record-words.mjs','record-sheet.mjs','pdf.mjs','place-stage.mjs','hud.mjs','comfort.mjs','i18n.mjs'].map(n=>'engine/'+n),...PACK_LANGUAGES.map(code=>`i18n/ui/${code}.json`)].map(n=>'workday/'+n));
export async function workdayJobFiles(root=ROOT){
  const out=[],jobs=path.join(root,'workday','jobs'),json=async file=>JSON.parse(await readFile(file,'utf8'));
  let index;try{index=await json(path.join(jobs,'index.json'));}catch{return out;}
  for(const entry of Array.isArray(index?.jobs)?index.jobs:[]){
    // Only an open job is public, and only when its scene table passes the same check the page runs.
    // A job still being made keeps its files off the list even when they sit in the folder.
    if(entry?.status!=='open'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry?.id||''))continue;
    let job,manifest=null;try{job=await json(path.join(jobs,entry.id,'job.json'));}catch{continue;}
    try{manifest=await json(path.join(jobs,entry.id,'manifest.json'));}catch{}
    if(!validateJob(job,manifest).ok)continue;
    out.push(`workday/jobs/${entry.id}/job.json`);
    if(manifest)out.push(`workday/jobs/${entry.id}/manifest.json`);
    for(const name of jobFiles(job,manifest))try{if((await stat(path.join(jobs,entry.id,name))).isFile())out.push(`workday/jobs/${entry.id}/${name}`);}catch{}
    for(const code of PACK_LANGUAGES){const name=`i18n/${entry.id}/${code}.json`;try{const pack=await json(path.join(root,'workday',name));if(pack?.schema===PACK_SCHEMA&&pack.job===entry.id&&pack.lang===code)out.push(`workday/${name}`);}catch{}}
  }
  return out.sort();
}
// The job picker shows one place photograph per job, also for a job still being made. Only that one
// photograph is listed: it must sit in the job's own places/ folder, so nothing else of the job leaks.
export async function workdayCardPhotos(root=ROOT){
  const out=[],jobs=path.join(root,'workday','jobs');
  let index;try{index=JSON.parse(await readFile(path.join(jobs,'index.json'),'utf8'));}catch{return out;}
  for(const entry of Array.isArray(index?.jobs)?index.jobs:[]){
    const id=entry?.id,poster=entry?.poster;
    if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id||'')||typeof poster!=='string'||!poster.startsWith(`${id}/`)||!/^[a-z0-9-]+\/places\/[a-z0-9-]+\.(?:jpg|webp)$/.test(poster))continue;
    try{if((await stat(path.join(jobs,poster))).isFile())out.push(`workday/jobs/${poster}`);}catch{}
  }
  return [...new Set(out)].sort();
}
// The job picker's big stage: one baked miniature room per open job (workday/stage/manifest.json, made by
// stage/build.py). Only the files the manifest names for an open job are listed, and only plain names inside stage/.
export const STAGE_NAME=/^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:webp|mp4)$/;
export const stageNames=(room)=>[...Object.values(room?.end||{}),...Object.values(room?.clip||{}),room?.pick,room?.lit].filter(name=>typeof name==='string'&&STAGE_NAME.test(name));
export async function workdayStageFiles(root=ROOT){
  const out=[],folder=path.join(root,'workday','stage');
  let manifest,index;try{manifest=JSON.parse(await readFile(path.join(folder,'manifest.json'),'utf8'));index=JSON.parse(await readFile(path.join(root,'workday','jobs','index.json'),'utf8'));}catch{return out;}
  const open=new Set((Array.isArray(index?.jobs)?index.jobs:[]).filter(entry=>entry?.status==='open').map(entry=>entry.id));
  out.push('workday/stage/manifest.json');
  for(const [id,room] of Object.entries(manifest?.rooms||{})){
    if(!open.has(id))continue;
    for(const name of stageNames(room))try{if((await stat(path.join(folder,name))).isFile())out.push(`workday/stage/${name}`);}catch{}
  }
  return [...new Set(out)].sort();
}
// 가치 경영 체험(workday/sim): code files are named one by one. A job's scenario (sim/data/<id>.json) and its
// field data (reality/<id>.json) are listed only for an open job whose file exists and passes its own check,
// so README.md, a job still being made, or a file that fails the check never becomes public.
export const SIM_PUBLIC=Object.freeze(['index.html','sim.css','sim-schema.mjs','sim-engine.mjs','sim-stage3d.mjs','sim-audio.mjs','sim-app.mjs'].map((n)=>'workday/sim/'+n));
const openJobIds=async(root)=>{let index;try{index=JSON.parse(await readFile(path.join(root,'workday','jobs','index.json'),'utf8'));}catch{return [];}return (Array.isArray(index?.jobs)?index.jobs:[]).filter(entry=>entry?.status==='open'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry?.id||'')).map(entry=>entry.id);};
// A broken file whose check throws is left off the list on its own; it never stops publicFiles() for the rest.
export const checkedFiles=async(root,folder,check)=>{const out=[];for(const id of await openJobIds(root)){let data;try{data=JSON.parse(await readFile(path.join(root,'workday',folder,id+'.json'),'utf8'));}catch{continue;}try{if(data?.jobId===id&&check(data).ok)out.push(`workday/${folder}/${id}.json`);}catch{}}return out.sort();};
export const workdaySimDataFiles=(root=ROOT)=>checkedFiles(root,'sim/data',validateSimJob);
export const workdayRealityFiles=(root=ROOT)=>checkedFiles(root,'reality',validateReality);
// Explicit model assets only: a benchmark file placed beside a model must never
// become public merely because its extension matches a runtime asset.
export const WHISPER_PUBLIC_FILES=Object.freeze([
  'interview/whisper-model.mjs','interview/whisper-worker.mjs','interview/media-hosting.json','interview/film/voice-assessment.mjs',
  ...['transformers.min.js','ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm','LICENSE-TRANSFORMERS.txt','LICENSE-ONNXRUNTIME.txt','README.md','PROVENANCE.json'].map(n=>'vendor/transformers/'+n),
  ...['config.json','generation_config.json','preprocessor_config.json','tokenizer.json','tokenizer_config.json','revision.txt','onnx/encoder_model_quantized.onnx','onnx/decoder_model_merged_quantized.onnx','LICENSE-WHISPER.txt','UPSTREAM-MODEL-CARD.txt','README.md','PROVENANCE.json'].map(n=>'models/whisper-base/'+n),
]);
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2','.glb':'model/gltf-binary','.json':'application/json; charset=utf-8','.mp3':'audio/mpeg','.mp4':'video/mp4','.webm':'video/webm','.wav':'audio/wav','.gz':'application/gzip','.wasm':'application/wasm','.onnx':'application/octet-stream','.png':'image/png','.jpg':'image/jpeg','.txt':'text/plain; charset=utf-8','.md':'text/plain; charset=utf-8'};
export async function publicFiles(){
  const list=[...PUBLIC,...INTERVIEW_PUBLIC,...WHISPER_PUBLIC_FILES,...WORKDAY_PUBLIC,...await workdayJobFiles(),...await workdayCardPhotos(),...await workdayStageFiles(),...SIM_PUBLIC,...await workdaySimDataFiles(),...await workdayRealityFiles(),'assets/licenses/SUIT-OFL.txt','assets/licenses/InterTight-OFL.txt','assets/licenses/DMMono-OFL.txt','vendor/GLTFLoader.js','vendor/BufferGeometryUtils.js','vendor/HDRLoader.js','vendor/THREE-LICENSE.txt','vendor/vosk/vosk.mjs','vendor/vosk/vosk-worker.js','vendor/vosk/LICENSE.txt','vendor/vosk/NOTICE.txt','models/vosk-model-small-ko-0.22.tar.gz'];
  for(const directory of ['assets/interview/actors','assets/interview/audio','assets/interview/room'])try{for(const f of await readdir(path.join(ROOT,directory),{withFileTypes:true}))if(f.isFile()&&!f.name.startsWith('.')&&/\.(glb|mp3|json|txt|jpg|hdr)$/.test(f.name))list.push(directory+'/'+f.name);}catch{}
  list.push('assets/interview/film/room-reference.png','assets/interview/film/room-reference-nanobanana.jpg','assets/interview/film/room-reference-4k.jpg','assets/interview/film/room-poster-4k.jpg','assets/interview/film/room-poster-1920.jpg','assets/interview/film/room-poster-1280.jpg','assets/interview/room/back-wall-photo.png','assets/interview/room/back-wall-elevation.png','assets/interview/room/front-room-extension.png','assets/interview/room/front-room-wide.png','assets/interview/room/left-wall-photo.png','assets/interview/room/right-wall-photo.png');
  try{for(const f of await readdir(path.join(ROOT,'assets/interview/film'),{withFileTypes:true}))if(f.isFile()&&/^[a-z0-9-]+\.(mp4|webm)$/.test(f.name))list.push('assets/interview/film/'+f.name);}catch{}
  return list;
}
export function parseRange(header,size){if(!header)return null;const m=/^bytes=(\d*)-(\d*)$/.exec(header);if(!m||(!m[1]&&!m[2]))return false;let start,end;if(!m[1]){const suffix=Number(m[2]);if(!Number.isSafeInteger(suffix)||suffix<=0)return false;start=Math.max(0,size-suffix);end=size-1;}else{start=Number(m[1]);end=m[2]?Number(m[2]):size-1;}if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||start>end)return false;return {start,end:Math.min(end,size-1)};}
export function createServer({port=4292,accountConfigPath,accountConfig,host='127.0.0.1',tls,allowedHosts=[]}={}){
  if(host!=='127.0.0.1'&&(!tls?.key||!tls?.cert||!allowedHosts.length))throw Error('LAN serving requires TLS and explicit allowedHosts');
  const shared=sharedAccountServer({configPath:accountConfigPath,config:accountConfig});
  const approvedPromise=publicFiles().then(files=>new Set(files));
  const handler=async(req,res)=>{
    await shared.ready;
    const headers={'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",'Permissions-Policy':'xr-spatial-tracking=(self), microphone=(self)'};
    headers['Content-Security-Policy']=headers['Content-Security-Policy'].replace("connect-src 'self'",`connect-src ${shared.connections()} blob:`);
    const send=(status,body,type='text/plain; charset=utf-8')=>{res.writeHead(status,{...headers,'Content-Type':type});res.end(req.method==='HEAD'?undefined:body);};
    if(!['GET','HEAD'].includes(req.method))return send(405,'Method not allowed');
    const requestHost=(req.headers.host||'').split(':')[0];if(!['127.0.0.1','localhost',...allowedHosts].includes(requestHost))return send(403,'Local host only');
    let pathname;try{pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);}catch{return send(400,'Bad URL');}
    const common=await shared.read(pathname);if(common)return send(200,common.body,common.type);
    if(pathname==='/api/health')return send(200,JSON.stringify({ok:true,product:'path',mode:'local-mvp',data:'browser-only'}),'application/json');
    const file=pathname==='/'?'index.html':pathname==='/interview/'?'interview/index.html':pathname==='/interview/film/'?'interview/film/index.html':pathname==='/workday/'?'workday/index.html':pathname==='/workday/sim/'?'workday/sim/index.html':pathname.slice(1);if(!(await approvedPromise).has(file))return send(404,'Not found');
    if(file==='vendor/vosk/vosk-worker.js')headers['Content-Security-Policy']=headers['Content-Security-Policy'].replace("script-src 'self' 'wasm-unsafe-eval'","script-src 'self' 'unsafe-eval'");
    try{const absolute=await realpath(path.join(ROOT,file));if(!absolute.startsWith(ROOT))return send(404,'Not found');const info=await stat(absolute),range=parseRange(req.headers.range,info.size);if(range===false){res.writeHead(416,{...headers,'Content-Range':`bytes */${info.size}`});return res.end();}const start=range?.start||0,end=range?.end??info.size-1;res.writeHead(range?206:200,{...headers,'Content-Type':MIME[path.extname(file)]||'application/octet-stream','Accept-Ranges':'bytes','Content-Length':Math.max(0,end-start+1),...(range?{'Content-Range':`bytes ${start}-${end}/${info.size}`}:{})});if(req.method==='HEAD')return res.end();const stream=createReadStream(absolute,range?{start,end}:{});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);}catch{return send(404,'Not found');}
  };
  const server=tls?https.createServer(tls,handler):http.createServer(handler);
  server.start=()=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,()=>{server.removeListener('error',reject);resolve(server);});});return server;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const i=process.argv.indexOf('--port'),port=i<0?4292:Number(process.argv[i+1]);
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid port');
  const arg=name=>{const i=process.argv.indexOf(name);return i<0?undefined:process.argv[i+1];};const host=arg('--host')||'127.0.0.1',key=arg('--tls-key'),cert=arg('--tls-cert'),allowedHosts=(arg('--allowed-hosts')||'').split(',').filter(Boolean);const tls=key&&cert?{key:await readFile(key),cert:await readFile(cert)}:undefined;
  const server=createServer({port,host,tls,allowedHosts});await server.start();console.log(`SYNK PATH: ${tls?'https':'http'}://${host}:${server.address().port}/interview/film/rehearsal.html`);
}
