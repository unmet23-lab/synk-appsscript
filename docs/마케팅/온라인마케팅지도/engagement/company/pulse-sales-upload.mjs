// PULSE 고객 판매 통계 파일(CSV · TSV · 캡처 이미지) 업로드와 엄격한 Fail-Closed 스마트스토어 파싱(2026-12-07).
// 고객이 스마트스토어 기간 합계 리포트 CSV/TSV나 캡처 이미지를 올리면,
// 100% 검증 가능한 단일 기간 리포트일 때만 ok:true로 자동 채우기 초안을 제공하고,
// 조금이라도 모호하거나 불일치·변형된 형식이면 항상 fail-closed(ok:false)로 멈춰 원본 내려받기로 안내한다.
// 선택 기능(pulse-marketing.mjs) 파일이 빠진 배포에서도 서버가 정상 기동하도록 저장소 kind 상수만 로컬에 둔다.
import {randomUUID} from 'node:crypto';
import {statSync} from 'node:fs';
import {mkdir,open,rename,unlink} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {validMediaSignature} from './studio-media.mjs';
import {trashMedia} from './studio-media-trash.mjs';

const PULSE_SALES_LINKS='pulseSalesLinks';
export const PULSE_SALES_UPLOADS_KIND='pulseSalesUploads';
export const PULSE_SALES_UPLOAD_RAW_KIND='pulseSalesUploadRaw';
export const SALES_UPLOAD_LIMITS=Object.freeze({items:20,imageBytes:10*1024*1024,textBytes:512*1024,previewLines:30});

const MAX_PARSED_ROWS=20000;
const MAX_GENERAL_CHANNELS=12;
const AMBIGUOUS=-2;

// 단일 요약어 사전 및 헤더 거부·차원 패턴(설계 검토 2026-12-07)
const SUMMARY_RE=/^(전체|합계|총계|소계|total|all|summary)$/i;
const SUMMARY_LIKE=/(전체|합계|총계|소계|total|summary)/i;
const DENY_COL=/(유입당|결제당|1인당|인당|평균|비율|율|전환|취소|환불|반품|단가|\+\d+일|이전|비교|증감|전일|전월|대비|per|avg|rate|ratio|cancel|refund|return)/;
const DIMENSION_COL=/(일자|날짜|date|기기|device|^pc$|모바일|mobile|ntdetail|ntkeyword|세부|키워드|keyword|detail|시간대|요일)/;
const STRICT_NUM_RE=/^₩?(?:\d{1,3}(?:,\d{3})+|\d{1,12})(?:원|명|개|건)?$/;
const NBSP_NUM_RE=/^₩?(\d{1,3}(?:[\u00A0\u202F]\d{3})+)(?:원|명|개|건)?$/;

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

// 0단계: 엄격한 RFC-4180 CSV/TSV 토크나이저(T-2: 셀 중간 따옴표·닫히지 않은 따옴표·닫는 따옴표 뒤 잔여 문자 거부)
function splitDelimited(text,delimiter){
  const rows=[];
  let row=[],cell='',quoted=false,cellStart=true,justClosed=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(quoted){
      if(ch==='"'){
        if(text[i+1]==='"'){cell+='"';i++;}
        else{quoted=false;justClosed=true;}
      }else{
        cell+=ch;
      }
      continue;
    }
    if(justClosed){
      if(ch===delimiter){row.push(cell.trim());cell='';cellStart=true;justClosed=false;continue;}
      if(ch==='\r'){if(text[i+1]==='\n')i++;row.push(cell.trim());rows.push(row);row=[];cell='';cellStart=true;justClosed=false;continue;}
      if(ch==='\n'){row.push(cell.trim());rows.push(row);row=[];cell='';cellStart=true;justClosed=false;continue;}
      return {ok:false,reason:'따옴표 형식이 올바르지 않은 CSV 파일이에요. 원본 파일을 확인해 입력해 주세요.',rows:[]};
    }
    if(ch==='"'){
      if(!cellStart)return {ok:false,reason:'따옴표 형식이 올바르지 않은 CSV 파일이에요. 원본 파일을 확인해 입력해 주세요.',rows:[]};
      quoted=true;cellStart=false;continue;
    }
    if(ch===delimiter){row.push(cell.trim());cell='';cellStart=true;continue;}
    if(ch==='\r'){if(text[i+1]==='\n')i++;row.push(cell.trim());rows.push(row);row=[];cell='';cellStart=true;continue;}
    if(ch==='\n'){row.push(cell.trim());rows.push(row);row=[];cell='';cellStart=true;continue;}
    cell+=ch;
    cellStart=false;
  }
  if(quoted)return {ok:false,reason:'따옴표가 닫히지 않은 CSV 파일이에요. 원본 파일을 확인해 입력해 주세요.',rows:[]};
  if(cell.length||row.length||justClosed){row.push(cell.trim());rows.push(row);}
  return {ok:true,rows:rows.filter(cols=>cols.some(Boolean))};
}

// 2단계 셀 파서: EMPTY | {kind:'num', value} | {kind:'invalid'} (R-1, R-2)
function parseCellNumber(raw){
  const str=String(raw??'');
  if(/[\t\r\n]/.test(str))return {kind:'invalid'};
  const trimmed=str.trim();
  if(!trimmed)return {kind:'empty'};
  let digits='';
  const nbspMatch=NBSP_NUM_RE.exec(trimmed);
  if(nbspMatch){
    digits=nbspMatch[1].replace(/[\u00A0\u202F]/g,'');
  }else if(STRICT_NUM_RE.test(trimmed)){
    digits=trimmed.replace(/[₩,원명개건]/g,'');
  }else{
    return {kind:'invalid'};
  }
  if(!/^\d{1,12}$/.test(digits))return {kind:'invalid'};
  const value=Number(digits);
  if(!Number.isSafeInteger(value)||value<0)return {kind:'invalid'};
  return {kind:'num',value};
}

function normalizeHeader(cell){
  return String(cell||'').toLowerCase().replace(/[\s()[\]_-]+/g,'');
}

// 1단계: 정확 일치 우선 + 단가·취소·비율 열 배제 + 복수 후보(기간 비교 등) 거부(H-1~H-4)
function pickColumn(norm,used,exactTiers,aliasTiers,{denyCheck=true,strictUnique=false}={}){
  const allAliases=aliasTiers.flat();
  for(const tier of exactTiers){
    const hits=norm.flatMap((h,i)=>!used.has(i)&&tier.includes(h)?[i]:[]);
    if(hits.length===1){
      if(strictUnique){
        const otherAlias=norm.some((h,i)=>i!==hits[0]&&!used.has(i)&&(!denyCheck||!DENY_COL.test(h))&&allAliases.some(p=>h.includes(p)));
        if(otherAlias)return AMBIGUOUS;
      }
      used.add(hits[0]);return hits[0];
    }
    if(hits.length>1)return AMBIGUOUS;
  }
  for(const tier of aliasTiers){
    const hits=norm.flatMap((h,i)=>!used.has(i)&&(!denyCheck||!DENY_COL.test(h))&&tier.some(p=>h.includes(p))?[i]:[]);
    if(hits.length===1){used.add(hits[0]);return hits[0];}
    if(hits.length>1)return AMBIGUOUS;
  }
  return -1;
}

function findColumns(rows){
  for(let i=0;i<Math.min(rows.length,12);i++){
    if(rows[i].length<2)continue;
    const norm=rows[i].map(normalizeHeader);
    const used=new Set();
    const buyers=pickColumn(norm,used,
      [['결제고객수','결제자수','구매고객수','구매자수','buyers']],
      [['결제고객수','결제자수','구매고객수','구매자수']],
      {strictUnique:true},
    );
    const items=pickColumn(norm,used,
      [['상품결제건수','결제상품수','결제건수','구매건수','주문건수','items']],
      [['상품결제건수','결제상품수','결제건수','구매건수','주문건수']],
      {strictUnique:true},
    );
    const amount=pickColumn(norm,used,
      [['판매금액','결제금액','매출액','주문금액','amount']],
      [['판매금액','결제금액','매출액','주문금액']],
      {strictUnique:true},
    );
    if(buyers===AMBIGUOUS||items===AMBIGUOUS||amount===AMBIGUOUS){
      return {error:'같은 의미의 실적 열(예: 기간 비교 리포트)이 여러 개라 자동 채우기를 멈췄어요. 단일 기간 리포트로 내보내거나 원본 파일을 확인해 주세요.'};
    }
    if(buyers<0||items<0||amount<0)continue;
    // 차원 열(일자·기기·nt_detail·nt_keyword 등)이 있는 리포트는 중복 계산을 막기 위해 자동 채우기 거부(H-3)
    if(norm.some(h=>DIMENSION_COL.test(h))){
      return {error:'일자·기기·세부(nt_detail) 등으로 나뉜 리포트는 중복 계산을 막기 위해 자동으로 채우지 않아요. 기간 합계 리포트로 내보내거나 원본 파일을 확인해 입력해 주세요.'};
    }
    const source=pickColumn(norm,used,
      [['ntsource','사용자정의소스'],['유입소스','소스','source'],['유입경로','채널']],
      [['ntsource','사용자정의소스'],['유입소스','소스'],['유입경로','채널']],
      {denyCheck:false},
    );
    const medium=pickColumn(norm,used,
      [['ntmedium','사용자정의매체'],['유입매체','매체','자리','medium']],
      [['ntmedium','사용자정의매체'],['유입매체','매체','자리']],
      {denyCheck:false},
    );
    if(source===AMBIGUOUS||medium===AMBIGUOUS){
      return {error:'소스·매체 구분 열이 여러 개라 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.'};
    }
    return {headerIndex:i,headerLength:rows[i].length,source,medium,buyers,items,amount};
  }
  return null;
}

function chooseDelimiterAndGrid(cleaned){
  const stripForCount=line=>line.replace(/"[^"]*"/g,'').replace(/\d{1,3}(?:,\d{3})+(?!\d)/g,'0');
  const firstLines=cleaned.split(/\r?\n/).slice(0,8).map(stripForCount);
  const tabs=firstLines.reduce((sum,line)=>sum+(line.match(/\t/g)||[]).length,0);
  const commas=firstLines.reduce((sum,line)=>sum+(line.match(/,/g)||[]).length,0);
  const order=tabs>0&&tabs>=commas?['\t',',']:[',','\t'];
  let firstQuoteError=null;
  let firstColError=null;
  for(const delimiter of order){
    const tokenized=splitDelimited(cleaned,delimiter);
    if(!tokenized.ok){
      if(!firstQuoteError)firstQuoteError=tokenized.reason;
      continue;
    }
    const cols=findColumns(tokenized.rows);
    if(cols?.error){
      if(!firstColError)firstColError=cols.error;
      continue;
    }
    if(cols)return {ok:true,delimiter,grid:tokenized.rows,cols};
  }
  if(firstColError)return {ok:false,reason:firstColError};
  if(firstQuoteError)return {ok:false,reason:firstQuoteError};
  return {ok:false,reason:'결제고객수·상품결제건수·판매금액 헤더를 모두 찾지 못했어요. 원본 파일을 내려받아 직접 확인해 채울 수 있어요.'};
}

// F-4: nt_source/nt_medium 추출 시 잘림 금지(전체 토큰 디코드 후 길이 초과 시 거부)
function parseSourceMedium(raw){
  const text=String(raw||'').trim();
  if(!text)return {ok:true,source:'',medium:''};
  const sMatch=/(?:^|[?&#\s/])nt_source=([^&#\s,]+)/i.exec(text);
  const mMatch=/(?:^|[?&#\s/])nt_medium=([^&#\s,]+)/i.exec(text);
  if(sMatch||mMatch){
    let source='',medium='';
    try{
      source=sMatch?decodeURIComponent(sMatch[1]).trim().toLowerCase():'';
      medium=mMatch?decodeURIComponent(mMatch[1]).trim().toLowerCase():'';
    }catch{
      return {ok:false,reason:'전용 주소 파라미터(nt_source·nt_medium) 형식을 읽지 못했어요.'};
    }
    if(source.length>80||medium.length>80){
      return {ok:false,reason:'전용 주소 파라미터(nt_source·nt_medium)가 너무 길어 자동 채우기를 멈췄어요.'};
    }
    return {ok:true,source,medium};
  }
  const parts=text.split(/[/>|·,:]+/).map(part=>part.trim()).filter(Boolean);
  if(parts.length>2){
    return {ok:false,reason:'세부 항목이 3단계 이상으로 나뉘어 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.'};
  }
  if(parts.length===2)return {ok:true,source:parts[0].toLowerCase(),medium:parts[1].toLowerCase()};
  return {ok:true,source:text.toLowerCase(),medium:''};
}

function rejectDraft(reason,{matchedFilm=false,filmSource='',filmTitle='',warnings=null,extra={}}={}){
  return {
    ok:false,
    matchedFilm,
    filmSource,
    filmTitle,
    reason,
    warnings:warnings||[reason],
    ...extra,
  };
}

// ok:true의 유일한 출구 관문(설계 검토 3-7)
function certifyDraft(draft){
  if(!draft||!draft.ok||!draft.total||!Array.isArray(draft.channels)){
    return rejectDraft('내부 검증 불일치로 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.');
  }
  const nums=[draft.total.buyers,draft.total.items,draft.total.amount];
  for(const ch of draft.channels)nums.push(ch.buyers,ch.items,ch.amount);
  if(nums.some(n=>!Number.isSafeInteger(n)||n<0)){
    return rejectDraft('내부 검증 불일치로 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.');
  }
  const sumBuyers=draft.channels.reduce((a,c)=>a+c.buyers,0);
  const sumItems=draft.channels.reduce((a,c)=>a+c.items,0);
  const sumAmount=draft.channels.reduce((a,c)=>a+c.amount,0);
  const maxBuyers=Math.max(0,...draft.channels.map(c=>c.buyers));
  if(
    draft.total.items!==sumItems
    ||draft.total.amount!==sumAmount
    ||draft.total.buyers<maxBuyers
    ||draft.total.buyers>sumBuyers
    ||(!draft.matchedFilm&&draft.channels.length!==draft.matchedRows)
  ){
    return rejectDraft('내부 검증 불일치로 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',{
      matchedFilm:!!draft.matchedFilm,
      filmSource:draft.filmSource||'',
      filmTitle:draft.filmTitle||'',
    });
  }
  return draft;
}

// 3단계: 영상·매체 엄격 1:1 매칭(F-1~F-7)
function matchFilmRows(film,parsedRows){
  const src=String(film?.source||'').trim().toLowerCase();
  if(!src)return null;
  const strictHits=parsedRows.filter(row=>row.source===src);
  if(!strictHits.length)return null;

  const places=Array.isArray(film.places)?film.places:[];
  const seenMedia=new Set();
  for(const place of places){
    const med=String(place?.medium||'').trim().toLowerCase();
    if(!med||seenMedia.has(med)){
      return rejectDraft(`「${film.title||film.source}」 전용 주소 설정의 자리(nt_medium)가 비어 있거나 중복되어 있어 자동 채우기를 멈췄어요. 전용 주소 설정을 먼저 정리해 주세요.`,{
        matchedFilm:true,filmSource:film.source,filmTitle:film.title,
      });
    }
    seenMedia.add(med);
  }

  const isTotalRow=row=>!row.medium||SUMMARY_RE.test(row.medium);
  const totalRows=strictHits.filter(isTotalRow);
  if(totalRows.length>1){
    return rejectDraft(`「${film.title||film.source}」 영상의 전체 합계 줄이 여러 개(날짜별 등)로 나뉘어 있어 자동 채우기를 멈췄어요. 기간 합계 리포트로 다시 내보내 주세요.`,{
      matchedFilm:true,filmSource:film.source,filmTitle:film.title,
      warnings:['전체 합계 줄이 여러 개라 자동 채우기를 적용하지 않았어요.'],
    });
  }
  const totalHit=totalRows[0]||null;
  const channelRows=strictHits.filter(row=>!isTotalRow(row));
  const usedRows=new Set();

  let duplicateMedium='';
  const channels=places.map(place=>{
    const med=String(place.medium).trim().toLowerCase();
    const matches=channelRows.map((row,idx)=>({row,idx})).filter(({row,idx})=>!usedRows.has(idx)&&row.medium===med);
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
    return rejectDraft(`「${duplicateMedium}」 자리가 여러 줄(날짜별 등)로 나뉘어 있어 자동 채우기를 멈췄어요. 기간 합계 리포트로 내보내거나 원본 파일을 보고 입력해 주세요.`,{
      matchedFilm:true,filmSource:film.source,filmTitle:film.title,
      warnings:['같은 매체가 여러 줄로 나뉘어 자동 채우기를 적용하지 않았어요.'],
    });
  }

  const explicitTotal=totalHit?{buyers:totalHit.buyers,items:totalHit.items,amount:totalHit.amount}:null;
  const matchedChannels=channels.filter(c=>c.matched).length;
  const unmatchedExtra=channelRows.some((row,idx)=>!usedRows.has(idx)&&(row.buyers>0||row.items>0||row.amount>0));

  const sumBuyers=channels.reduce((s,c)=>s+c.buyers,0);
  const sumItems=channels.reduce((s,c)=>s+c.items,0);
  const sumAmount=channels.reduce((s,c)=>s+c.amount,0);
  const maxBuyers=Math.max(0,...channels.map(c=>c.buyers));

  if(unmatchedExtra){
    return rejectDraft(`「${film.title||film.source}」 파일에 등록되지 않은 매체의 판매 숫자가 들어 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.`,{
      matchedFilm:true,filmSource:film.source,filmTitle:film.title,
      warnings:['등록되지 않은 매체 실적이 있어 자동 채우기를 적용하지 않았어요.'],
      extra:{needsChannelSplit:true,total:explicitTotal||{buyers:maxBuyers,items:sumItems,amount:sumAmount},channels,matchedRows:matchedChannels},
    });
  }

  if(explicitTotal&&(
    matchedChannels===0&&(explicitTotal.buyers>0||explicitTotal.items>0||explicitTotal.amount>0)
    ||explicitTotal.items!==sumItems
    ||explicitTotal.amount!==sumAmount
    ||explicitTotal.buyers>sumBuyers
    ||explicitTotal.buyers<maxBuyers
  )){
    return rejectDraft(`「${film.title||film.source}」 영상 전체 실적(결제고객 ${explicitTotal.buyers}명 · 판매금액 ${explicitTotal.amount.toLocaleString('ko-KR')}원)과 자리별(nt_medium) 합계가 맞지 않아 자동 채우기를 멈췄어요. 원본 파일을 확인해 직접 입력해 주세요.`,{
      matchedFilm:true,filmSource:film.source,filmTitle:film.title,
      warnings:['영상 전체 합계와 자리별(nt_medium) 합계가 일치하지 않아 자동 채우기를 적용하지 않았어요.'],
      extra:{needsChannelSplit:true,total:explicitTotal,channels,matchedRows:matchedChannels},
    });
  }

  if(!explicitTotal&&matchedChannels===0){
    return rejectDraft(`「${film.title||film.source}」 영상의 등록된 자리(nt_medium)와 맞는 줄을 찾지 못했어요. 원본 파일을 확인해 직접 입력해 주세요.`,{
      matchedFilm:true,filmSource:film.source,filmTitle:film.title,
      warnings:['등록된 자리(nt_medium)와 맞는 줄이 없어 자동 채우기를 적용하지 않았어요.'],
      extra:{needsChannelSplit:true,total:{buyers:0,items:0,amount:0},channels,matchedRows:0},
    });
  }

  // F-6: 구매자가 있는 자리가 2곳 이상인데 영상 전체 줄이 없으면 중복 구매자 수를 확정할 수 없어 자동 채우기 중단
  if(!explicitTotal&&channels.filter(c=>c.buyers>0).length>1){
    return rejectDraft(`「${film.title||film.source}」 영상의 전체 합계 줄이 없어 여러 자리의 중복 결제 고객 수를 확정할 수 없어요. 전체 줄이 포함된 리포트로 내보내거나 원본 파일을 확인해 입력해 주세요.`,{
      matchedFilm:true,filmSource:film.source,filmTitle:film.title,
      warnings:['전체 합계 줄이 없어 중복 결제 고객 수를 확정하지 못했어요.'],
      extra:{needsChannelSplit:true,total:{buyers:maxBuyers,items:sumItems,amount:sumAmount},channels,matchedRows:matchedChannels},
    });
  }

  const warnings=[];
  if(channels.some(c=>!c.matched))warnings.push('일부 자리(nt_medium)는 파일에 없어 0으로 두었어요.');
  const totalBuyers=explicitTotal?explicitTotal.buyers:maxBuyers;

  return certifyDraft({
    ok:true,
    matchedFilm:true,
    filmSource:film.source,
    filmTitle:film.title,
    total:{buyers:totalBuyers,items:sumItems,amount:sumAmount},
    channels,
    matchedRows:matchedChannels,
    warnings,
  });
}

function summarizeDraft(parsedDraft){
  if(!parsedDraft?.ok)return null;
  return {
    matchedFilm:!!parsedDraft.matchedFilm,
    filmSource:parsedDraft.filmSource||'',
    buyers:parsedDraft.total?.buyers??0,
    items:parsedDraft.total?.items??0,
    amount:parsedDraft.total?.amount??0,
  };
}

export function parseSalesStatsText(rawText,{links=null}={}){
  const cleaned=String(rawText||'').replace(/^\uFEFF/,'').trim();
  if(!cleaned)return {ok:false,reason:'빈 파일이에요.',rows:[],preview:[]};
  const preview=cleaned.split(/\r?\n/).slice(0,SALES_UPLOAD_LIMITS.previewLines).map(line=>line.slice(0,240));
  const parsedGrid=chooseDelimiterAndGrid(cleaned);
  if(!parsedGrid.ok)return {ok:false,reason:parsedGrid.reason,rows:[],preview};
  const {grid,cols}=parsedGrid;

  const films=Array.isArray(links?.films)?links.films:[];
  const knownFilmSources=new Set(films.map(f=>String(f?.source||'').trim().toLowerCase()).filter(Boolean));
  const knownMedia=new Set(films.flatMap(f=>(Array.isArray(f?.places)?f.places:[]).map(p=>String(p?.medium||'').trim().toLowerCase())).filter(Boolean));

  const parsedRows=[];
  for(const line of grid.slice(cols.headerIndex+1)){
    // T-1: 헤더 칸 수를 초과하는 행(따옴표 없는 천 단위 쉼표 등) 즉시 거부
    if(line.length>cols.headerLength){
      return {ok:false,reason:'칸 수가 헤더와 맞지 않아(예: 따옴표 없는 쉼표 포함) 자동으로 읽지 못했어요. 원본 파일을 확인해 입력해 주세요.',rows:[],preview};
    }
    const bCell=parseCellNumber(line[cols.buyers]);
    const iCell=parseCellNumber(line[cols.items]);
    const aCell=parseCellNumber(line[cols.amount]);
    // 3개 숫자 칸이 모두 빈 안내·꼬리말 행만 건너뛴다.
    if(bCell.kind==='empty'&&iCell.kind==='empty'&&aCell.kind==='empty')continue;
    // R-1: 일부 칸 누락·음수·소수점·형식 오류 행은 침묵 무시하지 않고 즉시 fail-closed
    if(bCell.kind!=='num'||iCell.kind!=='num'||aCell.kind!=='num'){
      return {ok:false,reason:'숫자 형식이 맞지 않거나 비어 있는 칸(음수·환불·소수점·누락 등)이 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',rows:[],preview};
    }
    if(parsedRows.length>=MAX_PARSED_ROWS){
      return {ok:false,reason:'통계 행이 너무 많아 자동으로 읽지 못했어요. 원본 파일을 내려받아 확인해 주세요.',rows:[],preview};
    }
    const rawSource=cols.source>=0?String(line[cols.source]||'').trim():'';
    const rawMedium=cols.medium>=0&&cols.medium!==cols.source?String(line[cols.medium]||'').trim():'';
    let source='',medium='';
    if(rawMedium){
      source=rawSource.toLowerCase();
      medium=rawMedium.toLowerCase();
    }else{
      const split=parseSourceMedium(rawSource);
      if(!split.ok)return {ok:false,reason:split.reason,rows:[],preview};
      source=split.source;
      medium=split.medium;
    }
    const label=[rawSource,rawMedium].filter(Boolean).join(' / ')||'항목';
    // 근사 요약어(예: '총 합계', 'Grand Total', '합계(전체)')가 세부 행에 섞이면 즉시 거부(M-1)
    const tokens=[rawSource,rawMedium,source,medium,label].filter(Boolean);
    const exactSummary=tokens.some(tok=>SUMMARY_RE.test(tok));
    const nearTokens=[rawSource,rawMedium,source,medium].filter(tok=>tok&&!knownFilmSources.has(tok.toLowerCase())&&!knownMedia.has(tok.toLowerCase()));
    const nearSummary=!exactSummary&&nearTokens.some(tok=>SUMMARY_LIKE.test(tok));
    if(nearSummary){
      return {ok:false,reason:'변형된 요약·합계 행이 포함되어 있어 이중 계산을 막기 위해 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',rows:[],preview};
    }
    // F-2: source 열이 있는데 source가 비어 있고 요약 행이 아닌 실적 행(병합 셀 등) 거부
    if(cols.source>=0&&!source&&!exactSummary&&(bCell.value>0||iCell.value>0||aCell.value>0)){
      return {ok:false,reason:'영상 구분(nt_source) 칸이 비어 있는 실적 줄(병합 셀 등)이 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',rows:[],preview};
    }
    parsedRows.push({
      label,
      source,
      medium,
      isSummary:exactSummary,
      buyers:bCell.value,
      items:iCell.value,
      amount:aCell.value,
    });
  }
  if(!parsedRows.length)return {ok:false,reason:'결제고객수·상품결제건수·판매금액이 모두 든 숫자 행을 찾지 못했어요.',rows:[],preview};

  // R-3: 구분(source·medium) 열이 전혀 없는데 데이터 행이 2줄 이상이면 요약 행 판별 불가 → 거부
  if(cols.source<0&&cols.medium<0&&parsedRows.length>1){
    return {ok:false,reason:'구분 열(nt_source·매체)이 없는 여러 줄 파일은 요약 행이 섞일 수 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',rows:parsedRows.slice(0,30),preview};
  }

  const byFilm={};
  for(const film of films){
    const matched=matchFilmRows(film,parsedRows);
    if(!matched)continue;
    byFilm[String(film.source||'').toLowerCase()]=matched;
  }
  const matchedKeys=Object.keys(byFilm);

  // F-3: 매칭된 영상이 정확히 1개일 때만 최상위 결과를 그 영상에 위임; 2개 이상이면 최상위는 ok:false로 두고 byFilm으로 영상별 적용
  if(matchedKeys.length===1){
    const single=byFilm[matchedKeys[0]];
    return {
      ...single,
      byFilm,
      rows:parsedRows.slice(0,30),
      preview,
    };
  }
  if(matchedKeys.length>1){
    return {
      ok:false,
      matchedFilm:true,
      multiFilm:true,
      filmSource:'',
      filmTitle:'',
      reason:'여러 영상의 실적이 함께 들어 있어요. 각 영상 화면에서 「표에 채우기」를 눌러 주세요.',
      warnings:['여러 영상의 실적이 함께 들어 있어 각 영상 화면에서 개별 적용해 주세요.'],
      byFilm,
      rows:parsedRows.slice(0,30),
      preview,
    };
  }

  // M-5 & GA8: 등록된 영상이 있는 프로젝트에서 매칭된 영상이 하나도 없으면 매장 전체·다른 영상 혼입을 막기 위해 무조건 거부
  if(films.length>0){
    return {
      ok:false,
      matchedFilm:false,
      filmSource:'',
      filmTitle:'',
      reason:'이 프로젝트에 등록된 영상(nt_source)과 일치하는 실적을 찾지 못했어요. 전용 주소가 포함된 리포트를 올리거나 원본 파일을 확인해 입력해 주세요.',
      warnings:['등록된 영상(nt_source)과 일치하는 줄이 없어 자동 채우기를 적용하지 않았어요.'],
      rows:parsedRows.slice(0,30),
      preview,
    };
  }

  // 4단계: 등록 영상이 없는 일반 통계 파일 경로(M-1~M-6)
  const summaryRows=parsedRows.filter(r=>r.isSummary);
  const detailRows=parsedRows.filter(r=>!r.isSummary);
  // M-2: 요약 행이 2줄 이상이면 검증 불가 → 거부
  if(summaryRows.length>1){
    return {
      ok:false,
      matchedFilm:false,
      filmSource:'',
      filmTitle:'',
      reason:'요약(합계) 줄이 여러 개 있어 이중 계산을 막기 위해 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',
      warnings:['요약(합계) 줄이 여러 개라 자동 채우기를 적용하지 않았어요.'],
      rows:parsedRows.slice(0,30),
      preview,
    };
  }
  // M-3: 같은 source에 대해 소계(medium 빈칸)와 세부 매체 행이 공존하면 계층 이중 합산 → 거부
  const sourcesWithTotal=new Set(detailRows.filter(r=>r.source&&!r.medium).map(r=>r.source));
  if(detailRows.some(r=>r.source&&r.medium&&sourcesWithTotal.has(r.source))){
    return {
      ok:false,
      matchedFilm:false,
      filmSource:'',
      filmTitle:'',
      reason:'소스 소계 줄과 세부 매체 줄이 섞여 있어 이중 계산을 막기 위해 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',
      warnings:['소계 줄과 세부 매체 줄이 공존해 자동 채우기를 적용하지 않았어요.'],
      rows:parsedRows.slice(0,30),
      preview,
    };
  }
  // M-4: 같은 키(source, medium, label)가 2줄 이상이면 일자·기기 분할 행 → 거부
  const seenKeys=new Set();
  for(const row of detailRows){
    const key=`${row.source}\0${row.medium}\0${row.label.toLowerCase()}`;
    if(seenKeys.has(key)){
      return {
        ok:false,
        matchedFilm:false,
        filmSource:'',
        filmTitle:'',
        reason:'같은 매체·항목이 여러 줄(날짜별 등)로 나뉘어 있어 자동 채우기를 멈췄어요. 기간 합계 리포트로 내보내거나 원본 파일을 확인해 입력해 주세요.',
        warnings:['중복된 항목 줄이 있어 자동 채우기를 적용하지 않았어요.'],
        rows:parsedRows.slice(0,30),
        preview,
      };
    }
    seenKeys.add(key);
  }

  const activeRows=detailRows.length?detailRows:summaryRows;
  // M-6: 12건을 넘겨 잘린 channels를 반환하지 않고 fail-closed
  if(activeRows.length>MAX_GENERAL_CHANNELS){
    return {
      ok:false,
      matchedFilm:false,
      filmSource:'',
      filmTitle:'',
      reason:`항목이 ${MAX_GENERAL_CHANNELS}개를 넘어 자동으로 요약하지 않았어요. 원본 파일을 확인해 입력해 주세요.`,
      warnings:['항목 수가 많아 자동 채우기를 적용하지 않았어요.'],
      rows:parsedRows.slice(0,30),
      preview,
    };
  }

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
  // F-6: 요약 줄 없이 구매자가 있는 세부 행이 2줄 이상이면 중복 구매자 총계를 확정할 수 없어 거부
  if(!explicitSum&&detailRows.filter(r=>r.buyers>0).length>1){
    return {
      ok:false,
      matchedFilm:false,
      filmSource:'',
      filmTitle:'',
      reason:'전체 합계 줄이 없어 여러 매체의 중복 결제 고객 수를 확정할 수 없어요. 전체 줄이 포함된 리포트로 내보내거나 원본 파일을 확인해 입력해 주세요.',
      warnings:['전체 합계 줄이 없어 중복 결제 고객 수를 확정하지 못했어요.'],
      rows:parsedRows.slice(0,30),
      preview,
    };
  }

  const finalBuyers=explicitSum?explicitSum.buyers:maxBuyers;
  const certified=certifyDraft({
    ok:true,
    matchedFilm:false,
    filmSource:'',
    filmTitle:'',
    total:{buyers:finalBuyers,items:sumItems,amount:sumAmount},
    channels:activeRows.map(row=>({name:row.label.slice(0,40),medium:row.medium,buyers:row.buyers,items:row.items,amount:row.amount,matched:false})),
    matchedRows:activeRows.length,
    warnings:['전용 주소(nt_source)가 없는 통계 파일이라 전체 숫자만 정리했어요.'],
  });
  return {
    ...certified,
    rows:parsedRows.slice(0,30),
    preview,
  };
}

export function createPulseSalesUploads({store,storeDirectory,clientProjects,clock=()=>new Date().toISOString()}){
  if(!store||!clientProjects)throw new TypeError('판매 통계 업로드 저장소가 필요해요.');

  // S-4: 직원 경로는 strict:true로 손상 문서를 409로 드러내고, 고객·목록 요약은 null·비객체 항목을 안전하게 거른다.
  function docOf(projectId,{strict=false}={}){
    const raw=store.get(PULSE_SALES_UPLOADS_KIND,projectId);
    if(raw==null)return [];
    if(!object(raw)||!Array.isArray(raw.items)){
      if(strict)throw fail('판매 통계 업로드 기록을 읽지 못했어요. 관리자에게 확인을 부탁해 주세요.',409);
      return [];
    }
    if(strict&&raw.items.some(item=>!object(item))){
      throw fail('판매 통계 업로드 기록에 손상된 항목이 있어요. 관리자에게 확인을 부탁해 주세요.',409);
    }
    return raw.items.filter(object);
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
      // S-7: 파일 확장자·MIME과 실제 매직 바이트가 정확히 일치할 때만 허용(교차 MIME 쓰기 방지)
      if(!size||!validMediaSignature(mime,head))throw fail('이미지 확장자와 실제 파일 형식이 다르거나 읽을 수 없어요. 올바른 PNG · JPEG 캡처를 올려 주세요.',415);
      await handle.close();
      const diskName=`${id}.${IMAGE_TYPES[mime]}`;
      return {kind:'image',id,temporary,diskName,fileName,mimeType:mime,byteSize:size};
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
  // 업로드 실패 롤백 전용(커밋된 기존 이미지 정리는 반드시 addUpload의 24시간 trashMedia 지연 삭제만 사용)
  async function discardUpload(upload){
    if(upload?.kind!=='image')return;
    const path=upload.committed?located(storeDirectory,upload.diskName):upload.temporary;
    if(path)await unlink(path).catch(error=>{if(error.code!=='ENOENT')throw error;});
  }

  function addUpload(projectId,upload,{by='customer',verify=null}={}){
    return store.transaction(()=>{
      if(typeof verify==='function')verify();
      const items=docOf(projectId,{strict:true});
      const pendingItems=items.filter(item=>item.status==='pending');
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
        parsedSummary:summarizeDraft(parsedDraft),
      };
      const combined=[entry,...items];
      const removed=[];
      // 상한(20건)을 넘기면 확인 대기(pending) 자료는 절대 버리지 않고, 가장 오래된 처리 완료(applied/dismissed) 자료부터 정리한다.
      while(combined.length>SALES_UPLOAD_LIMITS.items){
        let dropAt=-1;
        for(let i=combined.length-1;i>=1;i--){
          if(combined[i].status!=='pending'){dropAt=i;break;}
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
      // S-2: 호출부가 diskName으로 즉시 unlink하지 않도록 removedIds만 반환
      return {entry,removedIds:removed.map(r=>r.id)};
    });
  }

  function presentStaffItem(projectId,item,liveLinks){
    let parsedDraft=item.parsedDraft||null;
    let parsedSummary=item.parsedSummary||null;
    // 대기 중인 CSV는 직원이 전용 주소·매체를 추가·수정한 뒤에도 최신 링크 기준으로 즉시 다시 맞춰 준다.
    if(item.kind==='csv'&&(item.status||'pending')==='pending'){
      const rawDoc=store.get(PULSE_SALES_UPLOAD_RAW_KIND,`${projectId}:${item.id}`);
      if(typeof rawDoc?.text==='string'){
        parsedDraft=parseSalesStatsText(rawDoc.text,{links:liveLinks});
        parsedSummary=summarizeDraft(parsedDraft);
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
    return docOf(projectId,{strict:true}).map(item=>presentStaffItem(projectId,item,liveLinks));
  }

  function pendingCount(projectId){
    return docOf(projectId).filter(item=>item.status==='pending').length;
  }

  function staffMedia(user,projectId,uploadId){
    clientProjects.project(user,projectId);
    const found=docOf(projectId,{strict:true}).find(item=>item.id===uploadId);
    if(!found)throw fail('업로드한 통계 파일을 찾지 못했어요.',404);
    if(found.kind==='image'&&found.diskName){
      // S-3: 디스크 원본이 사라졌으면 스트리밍 500 대신 명시적 404 반환
      const full=located(storeDirectory,found.diskName);
      let st=null;
      try{st=statSync(full);}catch{st=null;}
      if(!st||!st.isFile())throw fail('업로드한 통계 파일을 찾지 못했어요.',404);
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
    // S-1: 낙관적 동시성 우회를 막기 위해 expectedStatus 필수
    if(!['pending','applied','dismissed'].includes(input.expectedStatus))throw fail('이전 처리 상태를 확인해 주세요.');
    return store.transaction(()=>{
      const items=docOf(projectId,{strict:true});
      const at=items.findIndex(item=>item.id===input.uploadId);
      if(at<0)throw fail('통계 파일을 찾지 못했어요.',404);
      const currentStatus=items[at].status||'pending';
      if(currentStatus!==input.expectedStatus){
        throw fail('그사이 다른 직원이 이 통계 파일의 처리 상태를 바꿨어요. 새로 불러온 뒤 다시 확인해 주세요.',409);
      }
      const now=clock();
      const liveLinks=store.get(PULSE_SALES_LINKS,projectId)||null;
      const copy=[...items];
      let nextItem={...copy[at],status:input.status,statusAt:now,statusBy:user.id};
      // S-5: applied로 확정할 때 최신 링크 기준 파싱 초안을 스냅샷해 이후 화면과 적용 값 불일치 방지
      if(input.status==='applied'&&nextItem.kind==='csv'){
        const rawDoc=store.get(PULSE_SALES_UPLOAD_RAW_KIND,`${projectId}:${nextItem.id}`);
        if(typeof rawDoc?.text==='string'){
          const snapDraft=parseSalesStatsText(rawDoc.text,{links:liveLinks});
          nextItem={...nextItem,parsedDraft:snapDraft,parsedSummary:summarizeDraft(snapDraft),appliedLinksAt:liveLinks?.updatedAt||null};
        }
      }
      copy[at]=nextItem;
      store.put(PULSE_SALES_UPLOADS_KIND,projectId,{projectId,items:copy,updatedAt:now});
      // S-6: 해당 항목 1건만 직렬화해 반환(트랜잭션 내 전체 CSV 재파싱 방지)
      return {upload:presentStaffItem(projectId,nextItem,liveLinks)};
    });
  }

  return {receiveUpload,commitUpload,discardUpload,addUpload,customerList,staffList,pendingCount,staffMedia,setStatus};
}
