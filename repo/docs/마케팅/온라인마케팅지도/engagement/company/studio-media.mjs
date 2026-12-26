import {randomUUID,createHash} from 'node:crypto';
import {mkdir,open,rename,unlink,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {ensureLocalMedia} from './studio-media-cloud.mjs';

export const STUDIO_MEDIA_LIMIT=100*1024*1024;
const types={'video/mp4':'mp4','video/webm':'webm','image/png':'png','image/jpeg':'jpg'};
const audioTypes={'audio/mpeg':'mp3','audio/wav':'wav'};
const allTypes={...types,...audioTypes};
// 이름과 속이 달라도 고쳐 받는 그림 짝(판 4 B13). 영상 · 소리는 고치지 않고 막는다.
const IMAGE_PAIR=['image/png','image/jpeg'];
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const directory=storeDirectory=>resolve(storeDirectory,'studio-media');
function located(storeDirectory,name){const root=directory(storeDirectory);if(!/^[a-f0-9-]{36}\.(?:mp4|webm|png|jpg|mp3|wav|upload)$/.test(name))throw fail('저장된 미디어 경로를 확인해 주세요.',404);const path=resolve(root,name);if(dirname(path)!==root)throw fail('파일을 찾지 못했어요. 새로고침해 주세요.',404);return path;}
function header(req,key,max,fallback){const raw=req.headers[key];if(raw==null)return fallback;let decoded;try{decoded=decodeURIComponent(raw);}catch{throw fail('파일 이름과 버전 이름의 인코딩을 확인해 주세요.');}if(typeof decoded!=='string'||!decoded.trim()||decoded.length>max||/[\u0000-\u001f\u007f]/.test(decoded))throw fail('파일 이름과 버전 이름을 확인해 주세요.');return decoded.trim().replace(/[\\/]/g,'_');}
export function validMediaSignature(mime,head){
  if(mime==='audio/wav')return head.length>=12&&head.subarray(0,4).toString('ascii')==='RIFF'&&head.subarray(8,12).toString('ascii')==='WAVE';
  if(mime==='audio/mpeg')return head.length>=10&&(head.subarray(0,3).toString('ascii')==='ID3'||(head[0]===255&&(head[1]&224)===224&&(head[1]&6)!==0&&(head[2]&240)!==240&&(head[2]&12)!==12));
  if(mime==='image/png')return head.length>=8&&head.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if(mime==='image/jpeg')return head.length>=3&&head[0]===255&&head[1]===216&&head[2]===255;
  if(mime==='video/mp4')return head.length>=12&&head.subarray(4,8).toString('ascii')==='ftyp'&&head.readUInt32BE(0)>=12&&head.readUInt32BE(0)<=head.length;
  if(mime==='video/webm')return head.length>=8&&head.subarray(0,4).equals(Buffer.from([26,69,223,163]))&&head.includes(Buffer.from('webm'));
  return false;
}
// maxBytes · tooLarge: 이 길만의 더 작은 상한과 그 문장(작업 소식 클립 20MB, 12-18). 없으면 100MB.
// hash: 참이면 받은 내용의 sha256을 metadata.sha256에 둔다(12-18 PULSE 직원 자료 — 드라이브 가져오기가 같은 파일을 다시 올리지 않게 견준다). 다른 길은 그대로다.
export async function receiveStudioMedia(req,storeDirectory,{maxLabelLength=100,allowAudio=false,hash=false,maxBytes=STUDIO_MEDIA_LIMIT,tooLarge='파일은 100MB 이하만 올릴 수 있어요.'}={}){
  const limit=Math.min(STUDIO_MEDIA_LIMIT,Number.isSafeInteger(maxBytes)&&maxBytes>0?maxBytes:STUDIO_MEDIA_LIMIT);
  const suppliedType=String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase(),mimeType=suppliedType==='audio/x-wav'?'audio/wav':suppliedType,extension=(allowAudio?allTypes:types)[mimeType];
  if(!extension)throw fail(allowAudio?'MP4·WebM 영상, PNG·JPEG 이미지, MP3·WAV 소리를 올릴 수 있어요.':'MP4·WebM 영상, PNG·JPEG 이미지만 올릴 수 있어요.',415);
  if(Number(req.headers['content-length'])>limit)throw fail(tooLarge,413);
  const id=randomUUID(),fileName=header(req,'x-file-name',200,`upload.${extension}`),label=header(req,'x-version-label',maxLabelLength,'업로드한 완성본');
  const suppliedExtension=fileName.split('.').pop().toLowerCase();if(![extension,...(extension==='jpg'?['jpeg']:[])].includes(suppliedExtension))throw fail('파일 확장자와 실제 형식이 달라요. 파일을 다시 확인해 주세요.',415);
  await mkdir(directory(storeDirectory),{recursive:true,mode:0o700});const temporary=located(storeDirectory,id+'.upload'),handle=await open(temporary,'wx',0o600);let size=0,head=Buffer.alloc(0);const digest=hash?createHash('sha256'):null;
  try{
    for await(const chunk of req.iterator({destroyOnReturn:false})){
      size+=chunk.length;if(size>limit){req.resume();throw fail(tooLarge,413);}
      if(head.length<4096)head=Buffer.concat([head,chunk.subarray(0,4096-head.length)]);
      digest?.update(chunk);
      let offset=0;while(offset<chunk.length){const {bytesWritten}=await handle.write(chunk,offset,chunk.length-offset);offset+=bytesWritten;}
    }
    // 이름은 .png인데 속이 JPEG(또는 그 반대)인 그림은 실제 형식으로 고쳐 받는다 — 응답이 nosniff로 mimeType을 내므로 형식 · 저장 이름 · 파일 이름을 함께 고친다.
    const actual=size&&!validMediaSignature(mimeType,head)&&IMAGE_PAIR.includes(mimeType)?IMAGE_PAIR.find(type=>type!==mimeType&&validMediaSignature(type,head))||mimeType:mimeType;
    if(!size||!validMediaSignature(actual,head))throw fail('파일 내용이 고른 영상·이미지 형식과 달라요. 다른 파일을 골라 주세요.',415);
    const kept=actual===mimeType?{diskName:id+'.'+extension,fileName}:{diskName:id+'.'+types[actual],fileName:fileName.replace(/\.[^.]*$/,'')+'.'+types[actual]};
    await handle.close();return {temporary,metadata:{id,...kept,mimeType:actual,byteSize:size,...(digest?{sha256:digest.digest('hex')}:{})},label};
  }catch(error){await handle.close().catch(()=>{});await unlink(temporary).catch(()=>{});throw error;}
}
export async function commitStudioMedia(upload,storeDirectory){const final=located(storeDirectory,upload.metadata.diskName);await rename(upload.temporary,final);upload.committed=true;return upload.metadata;}
export async function discardStudioMedia(upload,storeDirectory){if(!upload)return;const path=upload.committed?located(storeDirectory,upload.metadata.diskName):located(storeDirectory,upload.metadata.id+'.upload');await unlink(path).catch(error=>{if(error.code!=='ENOENT')throw error;});}
export function mediaRange(headerValue,size){
  if(!headerValue)return null;const m=/^bytes=(\d*)-(\d*)$/.exec(headerValue);if(!m||(!m[1]&&!m[2]))throw fail('요청한 미디어 범위를 제공할 수 없습니다.',416);
  let start,end;if(!m[1]){const suffix=Number(m[2]);if(!Number.isSafeInteger(suffix)||suffix<=0)throw fail('미디어 범위를 확인해 주세요.',416);start=Math.max(0,size-suffix);end=size-1;}else{start=Number(m[1]);end=m[2]?Number(m[2]):size-1;}
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start)throw fail('미디어 범위를 확인해 주세요.',416);return {start,end:Math.min(end,size-1)};
}
// 앱 안 브라우저에서 「파일 받기」를 누른 요청(?download=1, 화면 api.mjs saveUrl)에만 첨부로 내린다(12-23). 카카오톡은 링크의 download 표시를 따르지 않아(아이폰은 그 주소로 넘어가 영상이 재생된다) 응답 머리글이 저장하라고 말해야 한다.
// 파일 이름은 부르는 쪽이 손님에게 보이는 이름으로 넘긴 것만 싣는다. filename*을 못 읽는 브라우저에는 형식만 맞춘 짧은 이름이 간다(파일마다 다르게).
export const attachment=(media,type=allTypes[media.mimeType])=>`attachment; filename="synk-pulse-${String(media.id||'').replace(/[^a-f0-9]/gi,'').slice(0,8)||'file'}.${type}"; filename*=UTF-8''${encodeURIComponent(String(media.fileName||`synk-pulse.${type}`).replace(/\p{Surrogate}/gu,'')).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase())}`;
export async function serveStudioMedia(req,res,storeDirectory,media,authorize=()=>{},{download=false}={}){
  // 권한을 먼저 본 뒤에 버킷에서 받아 놓는다(작업실 영상 클라우드 설계 3판 5.5) — 권한 없는 요청이 받기를 일으키지 않게.
  const path=located(storeDirectory,media.diskName);if(!allTypes[media.mimeType])throw fail('파일을 찾지 못했어요. 새로고침해 주세요.',404);authorize();
  await ensureLocalMedia(storeDirectory,media.diskName);
  let info;try{info=await stat(path);}catch{throw fail('저장된 파일을 찾지 못했어요. 파일을 다시 올려 주세요.',404);}if(!info.isFile())throw fail('파일을 찾지 못했어요. 새로고침해 주세요.',404);
  let range;try{range=mediaRange(req.headers.range,info.size);}catch(error){if(error.status===416){res.writeHead(416,{'Content-Range':`bytes */${info.size}`,'Cache-Control':'private, no-store'});res.end();return;}throw error;}
  const headers={'Content-Type':media.mimeType,'Content-Length':range?range.end-range.start+1:info.size,'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin','Content-Disposition':download?attachment(media):'inline' /* 판 4 B10: 화면에 띄우는 요청에는 파일 이름을 싣지 않는다 — 직원 원본 이름이 새지 않게 */,'Content-Security-Policy':"default-src 'none'; sandbox"};
  if(range)headers['Content-Range']=`bytes ${range.start}-${range.end}/${info.size}`;
  res.writeHead(range?206:200,headers);if(req.method==='HEAD'){res.end();return;}
  try{await pipeline(createReadStream(path,range||{}),res);}catch{res.destroy();}
}
