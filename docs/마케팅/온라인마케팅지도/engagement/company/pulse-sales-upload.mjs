// PULSE 고객 판매 통계 파일(CSV · TSV · 캡처 이미지) 업로드와 결정론적 스마트스토어 파싱(2026-12-07).
// 고객이 스마트스토어 방문 리포트 CSV/TSV나 캡처 이미지를 10초 만에 올리면
// 서버가 안전하게 검증 · 파싱해 직원 결과 화면에서 한 번에 칸을 채울 수 있도록 초안을 만들어 둔다.
// 선택 기능(pulse-marketing.mjs) 파일이 빠진 배포에서도 서버가 정상 기동하도록 저장소 kind 상수만 로컬에 둔다.
import {randomUUID} from 'node:crypto';
import {mkdir,open,rename,unlink} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {validMediaSignature} from './studio-media.mjs';
import {trashMedia} from './studio-media-trash.mjs';

const PULSE_SALES_LINKS='pulseSalesLinks';
export const PULSE_SALES_UPLOADS_KIND='pulseSalesUploads';
export const PULSE_SALES_UPLOAD_RAW_KIND='pulseSalesUploadRaw';
export const SALES_UPLOAD_LIMITS=Object.freeze({items:20,imageBytes:10*1024*1024,textBytes:512*1024,previewLines:30});

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const IMAGE_TYPES={'image/png':'png','image/jpeg':'jpg'};
const TEXT_TYPES=new Set(['text/csv','text/tab-separated-values','text/plain','application/vnd.ms-excel','application/csv']);
const escapeRe=value=>String(value||'').replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const hasToken=(haystack,needle)=>{
  const n=String(needle||'').trim().toLowerCase();
  if(!n)return false;
  const h=String(haystack||'').toLowerCase();
  if(h===n)return true;
  return new RegExp(`(?:^|[^a-z0-9가-힣-])${escapeRe(n)}(?:$|[^a-z0-9가-힣-])`,'i').test(h);
};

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
  const str=String(raw??'');
  if(/[\t\r\n]/.test(str))return null;
  const text=str.replace(/[, \u00A0\u202F\u3000₩원명개건]/g,'').trim();
  if(!/^\d{1,12}$/.test(text))return null;
  const n=Number(text);
  return Number.isSafeInteger(n)&&n>=0?n:null;
}

function normalizeHeader(cell){
  return String(cell||'').toLowerCase().replace(/[\s()[\]_-]+/g,'');
}

function findColumns(rows){
  for(let i=0;i<Math.min(rows.length,12);i++){
    if(rows[i].length<2)continue;
    const norm=rows[i].map(normalizeHeader);
    const used=new Set();
    const pick=patterns=>{
      for(const p of patterns){
        const idx=norm.findIndex((h,index)=>!used.has(index)&&h.includes(p));
        if(idx>=0){used.add(idx);return idx;}
      }
      return -1;
    };
    const buyers=pick(['결제고객수','결제자수','구매고객수','구매자수','buyers']);
    const items=pick(['상품결제건수','결제상품수','결제건수','구매건수','주문건수','items']);
    const amount=pick(['판매금액','결제금액','매출액','주문금액','amount']);
    if(buyers<0||items<0||amount<0)continue;
    const source=pick(['ntsource','사용자정의소스','소스','유입소스','source','사용자정의','유입경로','채널']);
    const medium=pick(['ntmedium','사용자정의매체','매체','세부','자리','medium']);
    return {headerIndex:i,source,medium,buyers,items,amount};
  }
  return null;
}

function chooseDelimiterAndGrid(cleaned){
  const stripForCount=line=>line.replace(/"[^"]*"/g,'').replace(/\d{1,3}(?:,\d{3})+(?!\d)/g,'0');
  const firstLines=cleaned.split(/\r?\n/).slice(0,8).map(stripForCount);
  const tabs=firstLines.reduce((sum,line)=>sum+(line.match(/\t/g)||[]).length,0);
  const commas=firstLines.reduce((sum,line)=>sum+(line.match(/,/g)||[]).length,0);
  const order=tabs>0&&tabs>=commas?['\t',',']:[',','\t'];
  for(const delimiter of order){
    const grid=splitDelimited(cleaned,delimiter);
    const cols=findColumns(grid);
    if(cols)return {delimiter,grid,cols};
  }
  const fallback=order[0];
  return {delimiter:fallback,grid:splitDelimited(cleaned,fallback),cols:null};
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

function matchFilmRows(film,parsedRows){
  const src=String(film?.source||'').trim().toLowerCase();
  if(!src)return null;
  // source 열이 비어 있지 않은 행은 오직 row.source === src일 때만 매칭한다(다른 영상의 medium 이름이 src와 우연히 겹쳐도 혼입 방지).
  const strictHits=parsedRows.filter(row=>row.source?row.source===src:hasToken(row.label,src));
  if(!strictHits.length)return null;

  const isTotalRow=row=>!row.medium||/^(전체|합계|total|all)$/i.test(row.medium);
  const totalRows=strictHits.filter(isTotalRow);
  if(totalRows.length>1){
    return {
      ok:false,
      matchedFilm:true,
      filmSource:film.source,
      filmTitle:film.title,
      reason:`「${film.title||film.source}」 영상의 전체 합계 줄이 여러 개(날짜별 등)로 나뉘어 있어 자동 채우기를 멈췄어요. 기간 합계 리포트로 다시 내보내 주세요.`,
      warnings:['전체 합계 줄이 여러 개라 자동 채우기를 적용하지 않았어요.'],
    };
  }
  const totalHit=totalRows[0]||null;
  const channelRows=strictHits.filter(row=>!isTotalRow(row));
  const usedRows=new Set();

  const places=Array.isArray(film.places)?film.places:[];
  let duplicateMedium='';
  const channels=places.map(place=>{
    const med=String(place?.medium||'').trim().toLowerCase();
    const nameLow=String(place?.name||'').trim().toLowerCase();
    let matches=[];
    if(med){
      matches=channelRows.map((row,idx)=>({row,idx})).filter(({row,idx})=>!usedRows.has(idx)&&row.medium===med);
      if(!matches.length)matches=channelRows.map((row,idx)=>({row,idx})).filter(({row,idx})=>!usedRows.has(idx)&&!row.medium&&hasToken(row.label,med));
    }
    if(!matches.length&&nameLow){
      matches=channelRows.map((row,idx)=>({row,idx})).filter(({row,idx})=>!usedRows.has(idx)&&hasToken(row.label,nameLow));
    }
    if(matches.length>1)duplicateMedium=place.name||place.medium||'매체';
    const picked=matches.length===1?matches[0]:null;
    if(picked)usedRows.add(picked.idx);
    const hit=picked?.row||null;
    return {
      name:place.name,
      medium:place.medium,
      buyers:hit?hit.buyers:0,
      items:hit?hit.items:0,
      amount:hit?hit.amount:0,
      matched:!!hit,
    };
  });
  if(duplicateMedium){
    return {
      ok:false,
      matchedFilm:true,
      filmSource:film.source,
      filmTitle:film.title,
      reason:`「${duplicateMedium}」 자리가 여러 줄(날짜별 등)로 나뉘어 있어 자동 채우기를 멈췄어요. 기간 합계 리포트로 내보내거나 원본 파일을 보고 입력해 주세요.`,
      warnings:['같은 매체가 여러 줄로 나뉘어 자동 채우기를 적용하지 않았어요.'],
    };
  }

  const explicitTotal=totalHit?{buyers:totalHit.buyers,items:totalHit.items,amount:totalHit.amount}:null;
  const matchedChannels=channels.filter(c=>c.matched).length;
  const unmatchedExtra=channelRows.some((row,idx)=>!usedRows.has(idx)&&(row.buyers>0||row.items>0||row.amount>0));

  const sumBuyers=channels.reduce((s,c)=>s+c.buyers,0);
  const sumItems=channels.reduce((s,c)=>s+c.items,0);
  const sumAmount=channels.reduce((s,c)=>s+c.amount,0);
  const maxBuyers=Math.max(0,...channels.map(c=>c.buyers));

  if(unmatchedExtra){
    return {
      ok:false,
      matchedFilm:true,
      needsChannelSplit:true,
      filmSource:film.source,
      filmTitle:film.title,
      total:explicitTotal||{buyers:maxBuyers,items:sumItems,amount:sumAmount},
      channels,
      matchedRows:matchedChannels,
      reason:`「${film.title||film.source}」 파일에 등록되지 않은 매체의 판매 숫자가 들어 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.`,
      warnings:['등록되지 않은 매체 실적이 있어 자동 채우기를 적용하지 않았어요.'],
    };
  }

  // 영상 전체 줄이 있으면 자리별 합계(상품수 · 판매금액 · 구매자 범위)와 일치할 때만 자동 채우기를 허용한다.
  if(explicitTotal&&(
    matchedChannels===0&&(explicitTotal.buyers>0||explicitTotal.items>0||explicitTotal.amount>0)
    ||explicitTotal.items!==sumItems
    ||explicitTotal.amount!==sumAmount
    ||explicitTotal.buyers>sumBuyers
    ||explicitTotal.buyers<maxBuyers
  )){
    return {
      ok:false,
      matchedFilm:true,
      needsChannelSplit:true,
      filmSource:film.source,
      filmTitle:film.title,
      total:explicitTotal,
      channels,
      matchedRows:matchedChannels,
      reason:`「${film.title||film.source}」 영상 전체 실적(결제고객 ${explicitTotal.buyers}명 · 판매금액 ${explicitTotal.amount.toLocaleString('ko-KR')}원)과 자리별(nt_medium) 합계가 맞지 않아 자동 채우기를 멈췄어요. 원본 파일을 확인해 직접 입력해 주세요.`,
      warnings:['영상 전체 합계와 자리별(nt_medium) 합계가 일치하지 않아 자동 채우기를 적용하지 않았어요.'],
    };
  }

  if(!explicitTotal&&matchedChannels===0){
    return {
      ok:false,
      matchedFilm:true,
      needsChannelSplit:true,
      filmSource:film.source,
      filmTitle:film.title,
      total:{buyers:0,items:0,amount:0},
      channels,
      matchedRows:0,
      reason:`「${film.title||film.source}」 영상의 등록된 자리(nt_medium)와 맞는 줄을 찾지 못했어요. 원본 파일을 확인해 직접 입력해 주세요.`,
      warnings:['등록된 자리(nt_medium)와 맞는 줄이 없어 자동 채우기를 적용하지 않았어요.'],
    };
  }

  const warnings=[];
  // 영상 전체 줄이 없으면 중복 구매자 과대 계상을 막기 위해 자리별 최댓값(최소 구매자 하한)으로 채운다.
  let totalBuyers=explicitTotal?explicitTotal.buyers:maxBuyers;
  if(!explicitTotal&&channels.filter(c=>c.buyers>0).length>1){
    warnings.push('영상 전체 줄이 없어 자리별 최댓값(최소 구매자 하한)으로 채웠어요. 실제 전체 결제고객수를 확인해 주세요.');
  }
  if(channels.some(c=>!c.matched))warnings.push('일부 자리(nt_medium)는 파일에 없어 0으로 두었어요.');

  return {
    ok:true,
    matchedFilm:true,
    filmSource:film.source,
    filmTitle:film.title,
    total:{buyers:totalBuyers,items:sumItems,amount:sumAmount},
    channels,
    matchedRows:matchedChannels,
    warnings,
  };
}

const MAX_PARSED_ROWS=20000;
export function parseSalesStatsText(rawText,{links=null}={}){
  const cleaned=String(rawText||'').replace(/^\uFEFF/,'').trim();
  if(!cleaned)return {ok:false,reason:'빈 파일이에요.',rows:[],preview:[]};
  const preview=cleaned.split(/\r?\n/).slice(0,SALES_UPLOAD_LIMITS.previewLines).map(line=>line.slice(0,240));
  const {grid,cols}=chooseDelimiterAndGrid(cleaned);
  if(!cols)return {ok:false,reason:'결제고객수·상품결제건수·판매금액 헤더를 모두 찾지 못했어요. 원본 파일을 내려받아 직접 확인해 채울 수 있어요.',rows:[],preview};

  const parsedRows=[];
  for(const line of grid.slice(cols.headerIndex+1)){
    const buyers=parseNumber(line[cols.buyers]);
    const items=parseNumber(line[cols.items]);
    const amount=parseNumber(line[cols.amount]);
    if(buyers===null||items===null||amount===null)continue;
    if(parsedRows.length>=MAX_PARSED_ROWS){
      return {ok:false,reason:'통계 행이 너무 많아 자동으로 읽지 못했어요. 원본 파일을 내려받아 확인해 주세요.',rows:[],preview};
    }
    const rawSource=cols.source>=0?String(line[cols.source]||'').trim():'';
    const rawMedium=cols.medium>=0&&cols.medium!==cols.source?String(line[cols.medium]||'').trim():'';
    const split=rawMedium?{source:rawSource.toLowerCase(),medium:rawMedium.toLowerCase()}:parseSourceMedium(rawSource);
    parsedRows.push({
      label:[rawSource,rawMedium].filter(Boolean).join(' / ')||'항목',
      source:split.source,
      medium:split.medium,
      buyers,
      items,
      amount,
    });
  }
  if(!parsedRows.length)return {ok:false,reason:'결제고객수·상품결제건수·판매금액이 모두 든 숫자 행을 찾지 못했어요.',rows:[],preview};

  const films=Array.isArray(links?.films)?links.films:[];
  const byFilm={};
  let primary=null;
  for(const film of films){
    const matched=matchFilmRows(film,parsedRows);
    if(!matched)continue;
    byFilm[String(film.source||'').toLowerCase()]=matched;
    if(!primary||(matched.ok&&!primary.ok))primary=matched;
  }

  if(primary){
    return {
      ...primary,
      byFilm,
      rows:parsedRows.slice(0,30),
      preview,
    };
  }

  // 등록된 영상이 있는데 파일에 다른 nt_source 값이 명시되어 일치하는 영상이 하나도 없으면, 엉뚱한 영상에 적용되지 않도록 자동 채우기를 막는다.
  const hasExplicitSource=parsedRows.some(r=>r.source&&!/^(전체|합계|total|all)$/i.test(r.source));
  if(films.length&&hasExplicitSource){
    return {
      ok:false,
      matchedFilm:false,
      filmSource:'',
      filmTitle:'',
      reason:'파일의 영상 구분값(nt_source)이 이 프로젝트에 등록된 영상과 맞지 않아 자동 채우기를 멈췄어요. 원본 파일을 확인해 주세요.',
      warnings:['다른 영상의 nt_source가 들어 있어 자동 채우기를 적용하지 않았어요.'],
      rows:parsedRows.slice(0,30),
      preview,
    };
  }

  // 전용 주소(nt_source)가 없는 일반 통계 CSV에서도 상·하단 요약 행(전체 · 합계 · 총계 · total)을 분리해 이중 합산을 막는다.
  const isSummaryRow=r=>/^(전체|합계|총계|소계|total|all|summary)$/i.test(r.source||r.medium||r.label);
  const summaryRows=parsedRows.filter(isSummaryRow);
  const detailRows=parsedRows.filter(r=>!isSummaryRow(r));
  const activeRows=detailRows.length?detailRows:summaryRows;
  const maxBuyers=Math.max(0,...activeRows.map(r=>r.buyers));
  const sumBuyers=activeRows.reduce((s,r)=>s+r.buyers,0);
  const sumItems=activeRows.reduce((s,r)=>s+r.items,0);
  const sumAmount=activeRows.reduce((s,r)=>s+r.amount,0);
  const explicitSum=summaryRows.length===1?summaryRows[0]:null;
  if(explicitSum&&detailRows.length&&(explicitSum.items!==sumItems||explicitSum.amount!==sumAmount||explicitSum.buyers>sumBuyers||explicitSum.buyers<maxBuyers)){
    return {
      ok:false,
      matchedFilm:false,
      filmSource:'',
      filmTitle:'',
      reason:'요약(합계) 줄과 세부 채널 합계가 일치하지 않아 자동 채우기를 멈췄어요. 원본 파일을 확인해 직접 입력해 주세요.',
      warnings:['요약 줄과 세부 채널 합계가 일치하지 않아 자동 채우기를 적용하지 않았어요.'],
      rows:parsedRows.slice(0,30),
      preview,
    };
  }
  const finalBuyers=explicitSum?explicitSum.buyers:maxBuyers;
  return {
    ok:true,
    matchedFilm:false,
    filmSource:'',
    filmTitle:'',
    total:{buyers:finalBuyers,items:sumItems,amount:sumAmount},
    channels:activeRows.slice(0,12).map(row=>({name:row.label.slice(0,40),medium:row.medium,buyers:row.buyers,items:row.items,amount:row.amount,matched:false})),
    matchedRows:activeRows.length,
    warnings:['전용 주소(nt_source)가 없는 통계 파일이라 전체 숫자만 정리했어요.'],
    rows:parsedRows.slice(0,30),
    preview,
  };
}

export function createPulseSalesUploads({store,storeDirectory,clientProjects,deferMedia=null,clock=()=>new Date().toISOString()}){
  if(!store||!clientProjects)throw new TypeError('판매 통계 업로드 저장소가 필요해요.');

  function docOf(projectId,{strict=false}={}){
    const raw=store.get(PULSE_SALES_UPLOADS_KIND,projectId);
    if(raw==null)return [];
    if(!object(raw)||!Array.isArray(raw.items)){
      if(strict)throw fail('판매 통계 업로드 기록을 읽지 못했어요. 관리자에게 확인을 부탁해 주세요.',409);
      return [];
    }
    return raw.items;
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
      const raw=Buffer.concat(chunks);
      let text='',encoding='utf-8';
      try{
        text=new TextDecoder('utf-8',{fatal:true}).decode(raw);
      }catch{
        encoding='euc-kr';
        text=new TextDecoder('euc-kr').decode(raw);
      }
      if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text.slice(0,2048)))throw fail('읽을 수 없는 파일 형식이에요. CSV로 내보낸 파일을 올려 주세요.',415);
      return {kind:'csv',id,fileName,mimeType:mime,byteSize:size,text,rawBase64:raw.toString('base64'),encoding};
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

  function addUpload(projectId,upload,{by='customer',verify=null}={}){
    return store.transaction(()=>{
      if(typeof verify==='function')verify();
      const items=docOf(projectId,{strict:true});
      const pendingItems=items.filter(item=>item?.status==='pending');
      if(pendingItems.length>=SALES_UPLOAD_LIMITS.items){
        throw fail('확인 대기 중인 판매 통계 파일이 20건이에요. 담당자가 확인한 뒤 다시 올려 주세요.',409);
      }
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
      const combined=[entry,...items];
      const removed=[];
      // 상한(20건)을 넘기면 확인 대기(pending) 자료는 절대 버리지 않고, 가장 오래된 처리 완료(applied/dismissed) 자료부터 정리한다.
      while(combined.length>SALES_UPLOAD_LIMITS.items){
        let dropAt=-1;
        for(let i=combined.length-1;i>=1;i--){
          if(combined[i]?.status!=='pending'){dropAt=i;break;}
        }
        if(dropAt<0)throw fail('확인 대기 중인 판매 통계 파일이 20건이에요. 담당자가 확인한 뒤 다시 올려 주세요.',409);
        const [dropped]=combined.splice(dropAt,1);
        if(dropped)removed.push(dropped);
      }
      const evictedImages=[];
      for(const dropped of removed){
        if(dropped.kind==='csv')store.remove(PULSE_SALES_UPLOAD_RAW_KIND,`${projectId}:${dropped.id}`);
        if(dropped.kind==='image'&&dropped.diskName)evictedImages.push(dropped.diskName);
      }
      // 상한 정리로 빠진 캡처 이미지는 진행 중인 백업이 스냅샷을 읽는 동안 사라지지 않도록 항상 studioMediaTrash로 24시간 지연 삭제한다.
      if(evictedImages.length){
        trashMedia(store,evictedImages,{from:'sales_upload_evict',at:entry.at,owner:'project:'+projectId});
      }
      if(upload.kind==='csv'&&typeof upload.text==='string'){
        const rawBase64=typeof upload.rawBase64==='string'&&upload.rawBase64?upload.rawBase64:Buffer.from(upload.text,'utf8').toString('base64');
        store.put(PULSE_SALES_UPLOAD_RAW_KIND,`${projectId}:${entry.id}`,{projectId,id:entry.id,fileName:entry.fileName,mimeType:entry.mimeType,encoding:upload.encoding||'utf-8',rawBase64,text:upload.text,at:entry.at});
      }
      store.put(PULSE_SALES_UPLOADS_KIND,projectId,{projectId,items:combined,updatedAt:entry.at});
      return {entry,removed};
    });
  }

  async function removeDiskNames(names){
    for(const name of names||[]){
      try{await unlink(located(storeDirectory,name));}catch(error){if(error?.code!=='ENOENT')throw error;}
    }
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
    const liveLinks=store.get(PULSE_SALES_LINKS,projectId)||null;
    return docOf(projectId).map(item=>{
      let parsedDraft=item.parsedDraft||null;
      let parsedSummary=item.parsedSummary||null;
      // 대기 중인 CSV는 직원이 전용 주소·매체를 추가·수정한 뒤에도 최신 링크 기준으로 즉시 다시 맞춰 준다.
      if(item.kind==='csv'&&(item.status||'pending')==='pending'){
        const rawDoc=store.get(PULSE_SALES_UPLOAD_RAW_KIND,`${projectId}:${item.id}`);
        if(typeof rawDoc?.text==='string'){
          parsedDraft=parseSalesStatsText(rawDoc.text,{links:liveLinks});
          parsedSummary=parsedDraft?.ok?{
            matchedFilm:!!parsedDraft.matchedFilm,
            filmSource:parsedDraft.filmSource||'',
            buyers:parsedDraft.total?.buyers??0,
            items:parsedDraft.total?.items??0,
            amount:parsedDraft.total?.amount??0,
          }:null;
        }
      }
      return {
        id:item.id,
        kind:item.kind,
        fileName:item.fileName,
        mimeType:item.mimeType,
        byteSize:item.byteSize,
        at:item.at,
        status:item.status||'pending',
        parsedDraft,
        parsedSummary,
        mediaUrl:(item.kind==='image'&&item.diskName)||item.kind==='csv'?`/api/client-projects/${encodeURIComponent(projectId)}/marketing/upload-media/${encodeURIComponent(item.id)}`:'',
      };
    });
  }

  function pendingCount(projectId){
    return docOf(projectId).filter(item=>item?.status==='pending').length;
  }

  function staffMedia(user,projectId,uploadId){
    clientProjects.project(user,projectId);
    const found=docOf(projectId).find(item=>item?.id===uploadId);
    if(!found)throw fail('업로드한 통계 파일을 찾지 못했어요.',404);
    if(found.kind==='image'&&found.diskName){
      return {kind:'image',id:found.id,diskName:found.diskName,mimeType:found.mimeType,fileName:found.fileName};
    }
    if(found.kind==='csv'){
      const rawDoc=store.get(PULSE_SALES_UPLOAD_RAW_KIND,`${projectId}:${found.id}`);
      if(!object(rawDoc))throw fail('원본 통계 파일을 찾지 못했어요.',404);
      const encoding=rawDoc.encoding||'utf-8';
      const text=typeof rawDoc.text==='string'?rawDoc.text:'';
      const buffer=typeof rawDoc.rawBase64==='string'&&rawDoc.rawBase64?Buffer.from(rawDoc.rawBase64,'base64'):(text?Buffer.from(text,'utf8'):null);
      if(!buffer||!buffer.length)throw fail('원본 통계 파일을 찾지 못했어요.',404);
      return {kind:'csv',id:found.id,buffer,text,encoding,mimeType:encoding==='utf-8'?'text/plain; charset=utf-8':'application/octet-stream',fileName:found.fileName};
    }
    throw fail('업로드한 통계 파일을 찾지 못했어요.',404);
  }

  function setStatus(user,projectId,input){
    clientProjects.project(user,projectId,true);
    if(!object(input)||Object.keys(input).some(key=>!['uploadId','status','expectedStatus'].includes(key)))throw fail('통계 파일 상태를 확인해 주세요.');
    if(typeof input.uploadId!=='string'||!/^[a-f0-9-]{36}$/i.test(input.uploadId))throw fail('통계 파일을 찾지 못했어요.',404);
    if(!['pending','applied','dismissed'].includes(input.status))throw fail('통계 파일 상태를 확인해 주세요.');
    if(input.expectedStatus!==undefined&&!['pending','applied','dismissed'].includes(input.expectedStatus))throw fail('이전 처리 상태를 확인해 주세요.');
    return store.transaction(()=>{
      const items=docOf(projectId,{strict:true});
      const at=items.findIndex(item=>item?.id===input.uploadId);
      if(at<0)throw fail('통계 파일을 찾지 못했어요.',404);
      const currentStatus=items[at]?.status||'pending';
      if(input.expectedStatus!==undefined&&currentStatus!==input.expectedStatus){
        throw fail('그사이 다른 직원이 이 통계 파일의 처리 상태를 바꿨어요. 새로 불러온 뒤 다시 확인해 주세요.',409);
      }
      const copy=[...items];
      copy[at]={...copy[at],status:input.status,statusAt:clock(),statusBy:user.id};
      store.put(PULSE_SALES_UPLOADS_KIND,projectId,{projectId,items:copy,updatedAt:clock()});
      return {upload:staffList(projectId).find(item=>item.id===input.uploadId)};
    });
  }

  return {receiveUpload,commitUpload,discardUpload,addUpload,removeDiskNames,customerList,staffList,pendingCount,staffMedia,setStatus};
}
