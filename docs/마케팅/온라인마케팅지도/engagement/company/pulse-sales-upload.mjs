// PULSE 고객 판매 통계 파일(CSV · TSV · 캡처 이미지) 업로드와 결정론적 스마트스토어 파싱(2026-12-07).
// 고객이 스마트스토어 방문 리포트 CSV/TSV나 캡처 이미지를 10초 만에 올리면
// 서버가 안전하게 검증 · 파싱해 직원 결과 화면에서 한 번에 칸을 채울 수 있도록 초안을 만들어 둔다.
import {randomUUID} from 'node:crypto';
import {mkdir,open,rename,unlink} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {validMediaSignature} from './studio-media.mjs';
import {PULSE_SALES_LINKS} from './pulse-marketing.mjs';

export const PULSE_SALES_UPLOADS_KIND='pulseSalesUploads';
export const SALES_UPLOAD_LIMITS=Object.freeze({items:20,imageBytes:10*1024*1024,textBytes:512*1024,previewLines:30});

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const IMAGE_TYPES={'image/png':'png','image/jpeg':'jpg'};
const TEXT_TYPES=new Set(['text/csv','text/tab-separated-values','text/plain','application/vnd.ms-excel','application/csv']);

function mediaDir(storeDirectory){return resolve(storeDirectory,'studio-media');}
function located(storeDirectory,name){
  const root=mediaDir(storeDirectory);
  if(!/^[a-f0-9-]{36}\.(?:png|jpg|upload)$/.test(name))throw fail('저장 경로를 확인해 주세요.',404);
  const full=resolve(root,name);
  if(dirname(full)!==root)throw fail('파일을 찾지 못했어요.',404);
  return full;
}
function decodeFileName(req,fallback){
  const raw=req.headers['x-file-name'];
  if(raw==null)return fallback;
  let decoded;
  try{decoded=decodeURIComponent(String(raw));}catch{throw fail('파일 이름을 확인해 주세요.');}
  const clean=decoded.trim().replace(/[\\/]/g,'_');
  if(!clean||clean.length>180||/[\u0000-\u001f\u007f]/.test(clean))throw fail('파일 이름을 확인해 주세요.');
  return clean;
}

// RFC-4180 따옴표 지원 CSV / TSV 줄 분해
function splitDelimited(text,delimiter){
  const rows=[];
  let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(quoted){
      if(ch==='"'){
        if(text[i+1]==='"'){cell+='"';i++;}
        else quoted=false;
      }else cell+=ch;
      continue;
    }
    if(ch==='"'){quoted=true;continue;}
    if(ch===delimiter){row.push(cell.trim());cell='';continue;}
    if(ch==='\r'){if(text[i+1]==='\n')i++;row.push(cell.trim());rows.push(row);row=[];cell='';continue;}
    if(ch==='\n'){row.push(cell.trim());rows.push(row);row=[];cell='';continue;}
    cell+=ch;
  }
  if(cell.length||row.length){row.push(cell.trim());rows.push(row);}
  return rows.filter(cols=>cols.some(Boolean));
}

function parseNumber(raw){
  const text=String(raw??'').replace(/[,\s₩원명개건]/g,'').trim();
  if(!/^\d{1,12}$/.test(text))return null;
  const n=Number(text);
  return Number.isSafeInteger(n)&&n>=0?n:null;
}

function normalizeHeader(cell){
  return String(cell||'').toLowerCase().replace(/[\s()[\]_-]+/g,'');
}

function findColumns(rows){
  for(let i=0;i<Math.min(rows.length,12);i++){
    const norm=rows[i].map(normalizeHeader);
    const colOf=patterns=>norm.findIndex(h=>patterns.some(p=>h.includes(p)));
    const buyers=colOf(['결제고객수','결제자수','구매고객수','구매자수','buyers']);
    const items=colOf(['상품결제건수','결제상품수','결제건수','구매건수','주문건수','items']);
    const amount=colOf(['판매금액','결제금액','매출액','주문금액','amount']);
    if(buyers<0&&items<0&&amount<0)continue;
    const source=colOf(['ntsource','사용자정의소스','소스','유입소스','source','사용자정의','유입경로','채널']);
    const medium=colOf(['ntmedium','사용자정의매체','매체','세부','자리','medium']);
    return {headerIndex:i,source,medium,buyers,items,amount};
  }
  return null;
}

function parseSourceMedium(raw){
  const text=String(raw||'').trim();
  const sMatch=/nt_source=([a-z0-9-]{1,30})/i.exec(text);
  const mMatch=/nt_medium=([a-z0-9-]{1,30})/i.exec(text);
  if(sMatch||mMatch)return {source:(sMatch?.[1]||'').toLowerCase(),medium:(mMatch?.[1]||'').toLowerCase()};
  const parts=text.split(/[/>|·,:]+/).map(part=>part.trim()).filter(Boolean);
  if(parts.length>=2)return {source:parts[0].toLowerCase(),medium:parts[1].toLowerCase()};
  return {source:text.toLowerCase(),medium:''};
}

export function parseSalesStatsText(rawText,{links=null}={}){
  const cleaned=String(rawText||'').replace(/^\uFEFF/,'').trim();
  if(!cleaned)return {ok:false,reason:'빈 파일이에요.',rows:[],preview:[]};
  const firstLines=cleaned.split(/\r?\n/).slice(0,5);
  const tabs=firstLines.reduce((sum,line)=>sum+(line.match(/\t/g)||[]).length,0);
  const commas=firstLines.reduce((sum,line)=>sum+(line.match(/,/g)||[]).length,0);
  const delimiter=tabs>commas?'\t':',';
  const grid=splitDelimited(cleaned,delimiter);
  const preview=cleaned.split(/\r?\n/).slice(0,SALES_UPLOAD_LIMITS.previewLines).map(line=>line.slice(0,240));
  const cols=findColumns(grid);
  if(!cols)return {ok:false,reason:'결제고객수·상품결제건수·판매금액 헤더를 찾지 못했어요. 직원이 직접 확인해 채울 수 있어요.',rows:[],preview};

  const parsedRows=[];
  for(const line of grid.slice(cols.headerIndex+1)){
    if(parsedRows.length>=200)break;
    const buyers=cols.buyers>=0?parseNumber(line[cols.buyers]):null;
    const items=cols.items>=0?parseNumber(line[cols.items]):null;
    const amount=cols.amount>=0?parseNumber(line[cols.amount]):null;
    if(buyers===null&&items===null&&amount===null)continue;
    const rawSource=cols.source>=0?String(line[cols.source]||'').trim():'';
    const rawMedium=cols.medium>=0&&cols.medium!==cols.source?String(line[cols.medium]||'').trim():'';
    const split=rawMedium?{source:rawSource.toLowerCase(),medium:rawMedium.toLowerCase()}:parseSourceMedium(rawSource);
    parsedRows.push({
      label:[rawSource,rawMedium].filter(Boolean).join(' / ')||'항목',
      source:split.source,
      medium:split.medium,
      buyers:buyers??0,
      items:items??(buyers??0),
      amount:amount??0,
    });
  }
  if(!parsedRows.length)return {ok:false,reason:'숫자 행을 찾지 못했어요.',rows:[],preview};

  const films=Array.isArray(links?.films)?links.films:[];
  let matchedFilm=null;
  let channels=[];
  let explicitTotal=null;
  const warnings=[];

  for(const film of films){
    const src=String(film.source||'').toLowerCase();
    const hits=parsedRows.filter(row=>row.source===src||row.label.toLowerCase().includes(src));
    if(!hits.length)continue;
    matchedFilm=film;
    const placeRows=film.places.map(place=>{
      const med=String(place.medium||'').toLowerCase();
      const nameLow=String(place.name||'').toLowerCase();
      const hit=hits.find(row=>row.medium===med||(row.label.toLowerCase().includes(med))||(nameLow&&row.label.toLowerCase().includes(nameLow)));
      return {
        name:place.name,
        medium:place.medium,
        buyers:hit?hit.buyers:0,
        items:hit?hit.items:0,
        amount:hit?hit.amount:0,
        matched:!!hit,
      };
    });
    const totalHit=hits.find(row=>!row.medium||/^(전체|합계|total|all)$/i.test(row.medium));
    if(totalHit)explicitTotal={buyers:totalHit.buyers,items:totalHit.items,amount:totalHit.amount};
    channels=placeRows;
    break;
  }

  if(!matchedFilm){
    const sumBuyers=parsedRows.reduce((s,r)=>s+r.buyers,0);
    const sumItems=parsedRows.reduce((s,r)=>s+r.items,0);
    const sumAmount=parsedRows.reduce((s,r)=>s+r.amount,0);
    return {
      ok:true,
      matchedFilm:false,
      filmSource:'',
      filmTitle:'',
      total:{buyers:sumBuyers,items:sumItems,amount:sumAmount},
      channels:parsedRows.slice(0,12).map(row=>({name:row.label.slice(0,40),medium:row.medium,buyers:row.buyers,items:row.items,amount:row.amount,matched:false})),
      matchedRows:parsedRows.length,
      warnings:['전용 주소(nt_source)와 일치하는 줄이 없어 전체 숫자만 정리했어요.'],
      rows:parsedRows.slice(0,30),
      preview,
    };
  }

  const sumItems=channels.reduce((s,c)=>s+c.items,0);
  const sumAmount=channels.reduce((s,c)=>s+c.amount,0);
  const maxBuyers=Math.max(0,...channels.map(c=>c.buyers));
  const sumBuyers=channels.reduce((s,c)=>s+c.buyers,0);
  let totalBuyers=explicitTotal?explicitTotal.buyers:sumBuyers;
  if(totalBuyers<maxBuyers||totalBuyers>sumBuyers){
    warnings.push('영상 전체 결제고객수를 자리 숫자와 맞춰 자동 보정했어요. 실제 통계와 한 번 더 비교해 주세요.');
    totalBuyers=Math.max(maxBuyers,Math.min(sumBuyers,totalBuyers));
  }
  const total={buyers:totalBuyers,items:sumItems,amount:sumAmount};
  if(channels.some(c=>!c.matched))warnings.push('일부 자리(nt_medium)는 파일에 없어 0으로 두었어요.');

  return {
    ok:true,
    matchedFilm:true,
    filmSource:matchedFilm.source,
    filmTitle:matchedFilm.title,
    total,
    channels,
    matchedRows:channels.filter(c=>c.matched).length,
    warnings,
    rows:parsedRows.slice(0,30),
    preview,
  };
}

export function createPulseSalesUploads({store,storeDirectory,clientProjects,clock=()=>new Date().toISOString()}){
  if(!store||!clientProjects)throw new TypeError('판매 통계 업로드 저장소가 필요해요.');

  function docOf(projectId){
    const raw=store.get(PULSE_SALES_UPLOADS_KIND,projectId);
    return object(raw)&&Array.isArray(raw.items)?raw.items:[];
  }

  async function receiveUpload(req){
    const mime=String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase();
    const isImage=Object.hasOwn(IMAGE_TYPES,mime);
    const isText=TEXT_TYPES.has(mime);
    if(!isImage&&!isText)throw fail('스마트스토어 CSV · TSV 파일이나 PNG · JPEG 캡처 이미지만 올릴 수 있어요.',415);

    const fileName=decodeFileName(req,isImage?`sales.${IMAGE_TYPES[mime]}`:'sales.csv');
    const ext=fileName.split('.').pop().toLowerCase();
    if(isImage&&![IMAGE_TYPES[mime],...(IMAGE_TYPES[mime]==='jpg'?['jpeg']:[])].includes(ext))throw fail('이미지 확장자와 형식이 달라요. 파일을 다시 확인해 주세요.',415);
    if(isText&&!['csv','tsv','txt'].includes(ext))throw fail('CSV · TSV · TXT 파일만 올릴 수 있어요.',415);

    const limit=isImage?SALES_UPLOAD_LIMITS.imageBytes:SALES_UPLOAD_LIMITS.textBytes;
    if(Number(req.headers['content-length'])>limit)throw fail(isImage?'캡처 이미지는 10MB 이하만 올릴 수 있어요.':'통계 파일은 512KB 이하만 올릴 수 있어요.',413);

    const id=randomUUID();
    if(isText){
      const chunks=[];
      let size=0;
      for await(const chunk of req.iterator({destroyOnReturn:false})){
        size+=chunk.length;
        if(size>limit){req.resume();throw fail('통계 파일은 512KB 이하만 올릴 수 있어요.',413);}
        chunks.push(chunk);
      }
      if(!size)throw fail('빈 파일은 올릴 수 없어요.');
      const text=Buffer.concat(chunks).toString('utf8');
      if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text.slice(0,2048)))throw fail('읽을 수 없는 파일 형식이에요. CSV로 내보낸 파일을 올려 주세요.',415);
      return {kind:'csv',id,fileName,mimeType:mime,byteSize:size,text};
    }

    await mkdir(mediaDir(storeDirectory),{recursive:true,mode:0o700});
    const temporary=located(storeDirectory,id+'.upload');
    const handle=await open(temporary,'wx',0o600);
    let size=0,head=Buffer.alloc(0);
    try{
      for await(const chunk of req.iterator({destroyOnReturn:false})){
        size+=chunk.length;
        if(size>limit){req.resume();throw fail('캡처 이미지는 10MB 이하만 올릴 수 있어요.',413);}
        if(head.length<4096)head=Buffer.concat([head,chunk.subarray(0,4096-head.length)]);
        let offset=0;
        while(offset<chunk.length){
          const {bytesWritten}=await handle.write(chunk,offset,chunk.length-offset);
          offset+=bytesWritten;
        }
      }
      const pair=['image/png','image/jpeg'];
      const actual=size&&!validMediaSignature(mime,head)?pair.find(type=>type!==mime&&validMediaSignature(type,head))||mime:mime;
      if(!size||!validMediaSignature(actual,head))throw fail('이미지 내용을 읽을 수 없어요. PNG · JPEG 캡처를 올려 주세요.',415);
      await handle.close();
      const diskName=`${id}.${IMAGE_TYPES[actual]}`;
      return {kind:'image',id,temporary,diskName,fileName,mimeType:actual,byteSize:size};
    }catch(error){
      await handle.close().catch(()=>{});
      await unlink(temporary).catch(()=>{});
      throw error;
    }
  }

  async function commitUpload(upload){
    if(upload?.kind!=='image'||!upload.temporary)return;
    await rename(upload.temporary,located(storeDirectory,upload.diskName));
    upload.committed=true;
  }
  async function discardUpload(upload){
    if(upload?.kind!=='image')return;
    const path=upload.committed?located(storeDirectory,upload.diskName):upload.temporary;
    if(path)await unlink(path).catch(error=>{if(error.code!=='ENOENT')throw error;});
  }

  function addUpload(projectId,upload,{by='customer'}={}){
    return store.transaction(()=>{
      const items=docOf(projectId);
      const links=store.get(PULSE_SALES_LINKS,projectId)||null;
      const parsedDraft=upload.kind==='csv'?parseSalesStatsText(upload.text,{links}):null;
      const entry={
        id:upload.id,
        kind:upload.kind,
        fileName:upload.fileName,
        mimeType:upload.mimeType,
        byteSize:upload.byteSize,
        diskName:upload.kind==='image'?upload.diskName:null,
        at:clock(),
        by,
        status:'pending',
        parsedDraft,
        parsedSummary:parsedDraft?.ok?{
          matchedFilm:!!parsedDraft.matchedFilm,
          filmSource:parsedDraft.filmSource||'',
          buyers:parsedDraft.total?.buyers??0,
          items:parsedDraft.total?.items??0,
          amount:parsedDraft.total?.amount??0,
        }:null,
      };
      const next=[entry,...items].slice(0,SALES_UPLOAD_LIMITS.items);
      store.put(PULSE_SALES_UPLOADS_KIND,projectId,{projectId,items:next,updatedAt:entry.at});
      return entry;
    });
  }

  function customerList(projectId){
    return docOf(projectId).map(item=>({
      id:item.id,
      kind:item.kind,
      fileName:item.fileName,
      at:item.at,
      status:item.status||'pending',
      parsedSummary:item.parsedSummary||null,
    }));
  }

  function staffList(projectId){
    return docOf(projectId).map(item=>({
      id:item.id,
      kind:item.kind,
      fileName:item.fileName,
      mimeType:item.mimeType,
      byteSize:item.byteSize,
      at:item.at,
      status:item.status||'pending',
      parsedDraft:item.parsedDraft||null,
      parsedSummary:item.parsedSummary||null,
      mediaUrl:item.kind==='image'&&item.diskName?`/api/client-projects/${encodeURIComponent(projectId)}/marketing/upload-media/${encodeURIComponent(item.id)}`:'',
    }));
  }

  function pendingCount(projectId){
    return docOf(projectId).filter(item=>item?.status==='pending').length;
  }

  function staffMedia(user,projectId,uploadId){
    clientProjects.project(user,projectId);
    const found=docOf(projectId).find(item=>item?.id===uploadId&&item.kind==='image'&&item.diskName);
    if(!found)throw fail('업로드한 통계 이미지를 찾지 못했어요.',404);
    return {id:found.id,diskName:found.diskName,mimeType:found.mimeType,fileName:found.fileName};
  }

  function setStatus(user,projectId,input){
    clientProjects.project(user,projectId,true);
    if(!object(input)||Object.keys(input).some(key=>!['uploadId','status'].includes(key)))throw fail('통계 파일 상태를 확인해 주세요.');
    if(typeof input.uploadId!=='string'||!/^[a-f0-9-]{36}$/i.test(input.uploadId))throw fail('통계 파일을 찾지 못했어요.',404);
    if(!['pending','applied','dismissed'].includes(input.status))throw fail('통계 파일 상태를 확인해 주세요.');
    return store.transaction(()=>{
      const items=docOf(projectId);
      const at=items.findIndex(item=>item?.id===input.uploadId);
      if(at<0)throw fail('통계 파일을 찾지 못했어요.',404);
      const copy=[...items];
      copy[at]={...copy[at],status:input.status,statusAt:clock(),statusBy:user.id};
      store.put(PULSE_SALES_UPLOADS_KIND,projectId,{projectId,items:copy,updatedAt:clock()});
      return {upload:staffList(projectId).find(item=>item.id===input.uploadId)};
    });
  }

  return {receiveUpload,commitUpload,discardUpload,addUpload,customerList,staffList,pendingCount,staffMedia,setStatus};
}
