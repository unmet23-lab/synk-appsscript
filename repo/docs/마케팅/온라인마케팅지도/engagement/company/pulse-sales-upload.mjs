// PULSE 고객 판매 통계 파일(CSV · TSV · 캡처 이미지) 업로드와 엄격한 Fail-Closed 스마트스토어 파싱(2026-12-07).
// 고객이 스마트스토어 기간 합계 리포트 CSV/TSV나 캡처 이미지를 올리면,
// 100% 검증 가능한 단일 기간 리포트일 때만 ok:true로 자동 채우기 초안을 제공하고,
// 조금이라도 모호하거나 불일치·변형된 형식이면 항상 fail-closed(ok:false)로 멈춰 원본 내려받기로 안내한다.
// 선택 기능(pulse-marketing.mjs) 파일이 빠진 배포에서도 서버가 정상 기동하도록 저장소 kind 상수만 로컬에 둔다.
import {createHash,randomUUID} from 'node:crypto';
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
const VALID_STATUS=new Set(['pending','applied','dismissed']);

// 단일 요약어 사전 및 헤더 거부·차원 패턴(설계 검토 2026-12-07)
const SUMMARY_RE=/^(전체|합계|총계|소계|total|all|summary)$/i;
const NT_SUMMARY_RE=/^(전체|합계|총계|소계|total|summary)$/i;
const SUMMARY_LIKE=/(전체|합계|총계|소계|total|summary)/i;
const PARSER_VERSION='v8';
// 모든 '...당'(방문당·클릭당·구매자당·상담당·1인당 등), '1개 기준'/'1명 기준' 단가·비율·취소·비교·부분집단(신규·재구매·기존·회원·모바일·기기 등) 열 배제(이중 안전망)
const DENY_COL=/(?:[가-힣a-z0-9]당|\d+[가-힣a-z]*기준|평균|비율|율|전환|취소|환불|반품|단가|\+\d+일|이전|비교|증감|전일|전월|대비|신규|재구매|기존|첫구매|첫결제|재방문|이탈|비회원|회원|모바일|기기|pc전용|앱전용|웹전용|per|avg|rate|ratio|cancel|refund|return|new|returning|repeat|first|member|mobile|device)/;
const SAFE_DANG_PREFIX=/(?:^|[\s()[\]_-])(?:해당(?=기간|분기|반기|연도|년도|연|년|월|주|일|[\s()[\]_-]|$)|담당자?(?=[\s()[\]_-]|$))/gi;
// 기기·세부·비지표 차원 열(보조 지표 열에도 허용하지 않음) 및 닫힌 세계 허용 보조 열 규칙(r5 GA4/GA8/GA11/GA12)
const HARD_DIM_COL=/(?:기기|device|^pc$|pc전용|모바일|mobile|ntdetail|ntkeyword|세부|키워드|keyword|detail|일자|날짜|일시|시간|사유|유형|종류|코드|번호|등급|지역|연령|성별|카테고리|옵션|상태|date|time|reason|code|category|status)/;
const EXTRA_SOURCE_LABEL_COLS=new Set(['채널','유입경로','유입소스','소스','매체','유입매체','source','medium']);
const AUX_METRIC_RE=/(?:금액|매출|건수|고객수|구매자수|결제자수|단가|비율|전환율|클릭률|방문자수|클릭수|노출수|유입수|조회수|장바구니수|평균|amount|price|revenue|rate|ratio|avg|count)/;
// 실적 열 화이트리스트 허용 수식어(지표별 단위 분리 — r5 GA6: 건수 열에 원화 기호(₩) 차단)
const METRIC_PREFIX=/^(?:총|전체|합계|해당(?:기간|분기|반기|연도|년도|연|년|월|주|일))/;
const BUYER_SUFFIX=/(?:해당(?:기간|분기|반기|연도|년도|연|년|월|주|일)|합계|명|인)$/;
const ITEM_SUFFIX=/(?:해당(?:기간|분기|반기|연도|년도|연|년|월|주|일)|합계|건|개|회)$/;
const AMOUNT_SUFFIX=/(?:해당(?:기간|분기|반기|연도|년도|연|년|월|주|일)|합계|원|₩|krw)$/;
const BUYER_EXACT=new Set(['결제고객수','결제자수','구매고객수','구매자수','buyers']);
const ITEM_EXACT=new Set(['상품결제건수','결제상품수','결제건수','구매건수','주문건수','items']);
const AMOUNT_EXACT=new Set(['판매금액','결제금액','매출액','주문금액','amount']);
const METRIC_STEMS=[...BUYER_EXACT,...ITEM_EXACT,...AMOUNT_EXACT].filter(w=>!/^[a-z]+$/.test(w));
const BRIDGE_REDIRECT_HOSTS=new Set(['l.instagram.com','lm.instagram.com','l.facebook.com','lm.facebook.com','m.facebook.com','t.co','out.reddit.com']);
const BRIDGE_PARAM_KEYS=new Set(['u','q','url']);
const STRICT_NUM_RE=/^₩?(?:\d{1,3}(?:,\d{3})+|\d{1,12})(?:원|명|개|건)?$/;
const NBSP_NUM_RE=/^₩?(\d{1,3}(?:[\u00A0\u202F]\d{3})+)(?:원|명|개|건)?$/;

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const statusOf=item=>VALID_STATUS.has(item?.status)?item.status:'pending';
const linksFingerprint=links=>createHash('sha256').update(`${PARSER_VERSION}:${JSON.stringify(links||null)}`,'utf8').digest('hex').slice(0,16);
const normTitle=value=>String(value||'').trim().normalize('NFC');
const normPostedAt=value=>typeof value==='string'&&value.trim()?value.trim():null;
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
  return String(cell||'').normalize('NFKC').toLowerCase().replace(/[\s()[\]_-]+/g,'');
}
function isDeniedHeader(rawCell){
  const stripped=String(rawCell||'').normalize('NFKC').replace(SAFE_DANG_PREFIX,' ');
  return DENY_COL.test(normalizeHeader(stripped));
}
// 화이트리스트 수식어 제거 후 정확 일치 판정(설계 검토 필수 #1 + r5 GA6: 지표별 단위 접미어 분리)
function matchesMetricExact(h,exactSet,suffixRe){
  let cur=h;
  for(let step=0;step<4;step++){
    if(exactSet.has(cur))return true;
    const next=cur.replace(METRIC_PREFIX,'').replace(suffixRe,'');
    if(next===cur||!next)break;
    cur=next;
  }
  return exactSet.has(cur);
}
// 실적 열 선택 규칙(설계 검토 필수 #1): 화이트리스트 정확 일치 후보 1개면 채택, 2개 이상이면 AMBIGUOUS, 0개면 미발견(친척 열 무시).
function pickMetricColumn(norm,rawRow,used,exactSet,suffixRe){
  const hits=norm.flatMap((h,i)=>!used.has(i)&&!isDeniedHeader(rawRow[i])&&matchesMetricExact(h,exactSet,suffixRe)?[i]:[]);
  if(hits.length===1){used.add(hits[0]);return hits[0];}
  if(hits.length>1)return AMBIGUOUS;
  return -1;
}

// 1단계: 우선순위 티어별(정확 일치 → 부분 일치) 열 선택 + 단가·취소·비율 열 배제 + 복수 후보 거부(H-1~H-4, GA2, GA3, GA6)
function pickColumn(norm,rawRow,used,tiers,{denyCheck=true,strictUnique=false}={}){
  const allAliases=tiers.flatMap(t=>t.alias||[]);
  for(let t=0;t<tiers.length;t++){
    const tier=tiers[t];
    const exact=tier.exact||[];
    if(exact.length){
      const hits=norm.flatMap((h,i)=>!used.has(i)&&exact.includes(h)?[i]:[]);
      if(hits.length===1){
        if(strictUnique){
          const otherAlias=norm.some((h,i)=>i!==hits[0]&&!used.has(i)&&(!denyCheck||!isDeniedHeader(rawRow[i]))&&allAliases.some(p=>h.includes(p)));
          if(otherAlias)return {index:AMBIGUOUS,tier:t};
        }
        used.add(hits[0]);return {index:hits[0],tier:t};
      }
      if(hits.length>1)return {index:AMBIGUOUS,tier:t};
    }
    const alias=tier.alias||[];
    if(alias.length){
      const hits=norm.flatMap((h,i)=>!used.has(i)&&(!denyCheck||!isDeniedHeader(rawRow[i]))&&alias.some(p=>h.includes(p))?[i]:[]);
      if(hits.length===1){used.add(hits[0]);return {index:hits[0],tier:t};}
      if(hits.length>1)return {index:AMBIGUOUS,tier:t};
    }
  }
  return {index:-1,tier:-1};
}

function findColumns(rows){
  for(let i=0;i<Math.min(rows.length,12);i++){
    if(rows[i].length<2)continue;
    const rawRow=rows[i];
    const norm=rawRow.map(normalizeHeader);
    const used=new Set();
    const buyers=pickMetricColumn(norm,rawRow,used,BUYER_EXACT,BUYER_SUFFIX);
    const items=pickMetricColumn(norm,rawRow,used,ITEM_EXACT,ITEM_SUFFIX);
    const amount=pickMetricColumn(norm,rawRow,used,AMOUNT_EXACT,AMOUNT_SUFFIX);
    if(buyers===AMBIGUOUS||items===AMBIGUOUS||amount===AMBIGUOUS){
      return {error:'같은 의미의 실적 열(예: 기간 비교 리포트)이 여러 개라 자동 채우기를 멈췄어요. 단일 기간 리포트로 내보내거나 원본 파일을 확인해 주세요.'};
    }
    if(buyers<0||items<0||amount<0)continue;
    // 선택된 실적 3열의 구체 달력 기간 표기(해당일·해당주·해당월·해당분기·해당반기·해당연/연도/년도)는 3열 모두 동일해야 한다.
    // '해당기간'은 리포트 전체 기간을 뜻하므로 무표기 열과 호환되고, 연도/년도/연/년은 같은 연간 표기로 통일한다(r5 GA5/GA10).
    const concretePeriodOf=h=>{
      const m=h.match(/해당(기간|분기|반기|연도|년도|연|년|월|주|일)/);
      if(!m||m[1]==='기간')return '';
      return /^(?:연도|년도|연|년)$/.test(m[1])?'년':m[1];
    };
    const metricTags=[buyers,items,amount].map(idx=>concretePeriodOf(norm[idx]));
    if(metricTags.some(Boolean)&&new Set(metricTags).size>1){
      return {error:'결제고객수·상품결제건수·판매금액의 집계 기간 표기가 서로 달라 자동 채우기를 멈췄어요. 같은 기간 리포트로 내보내거나 원본 파일을 확인해 주세요.'};
    }
    // 친척 실적 열('채널별 판매금액' 등)은 소스·매체 열로 오인되지 않게 used에 먼저 등록한다(설계 검토 필수 #2).
    norm.forEach((h,i)=>{
      if(!used.has(i)&&METRIC_STEMS.some(w=>h.includes(w)))used.add(i);
    });
    // 티어별 우선순위: 전용 소스(tier 0~1: nt) → 일반 유입경로/채널(tier 2: generic)(GA2/GA13/GA18/GA19)
    const srcPick=pickColumn(norm,rawRow,used,[
      {exact:['ntsource','사용자정의소스'],alias:['ntsource','사용자정의소스']},
      {exact:['유입소스','소스','source'],alias:['유입소스','소스']},
      {exact:['유입경로','채널'],alias:['유입경로','채널']},
    ],{denyCheck:false});
    const medPick=pickColumn(norm,rawRow,used,[
      {exact:['ntmedium','사용자정의매체'],alias:['ntmedium','사용자정의매체']},
      {exact:['유입매체','매체','자리','medium'],alias:['유입매체','매체','자리']},
    ],{denyCheck:false});
    if(srcPick.index===AMBIGUOUS||medPick.index===AMBIGUOUS){
      return {error:'소스·매체 구분 열이 여러 개라 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.'};
    }
    // 닫힌 세계 나머지 열 검사(r5 GA4/GA8/GA11/GA12): 선택된 핵심 열(실적 3열·소스·매체) 외의 모든 열은
    // (1) 보조 채널/유입경로 열 또는 (2) 기기·세부 차원이 없는 보조 지표 열(평균·취소·VIP 등)일 때만 허용하고,
    // 그 밖의 모든 차원 열(일·주·월·분기·반기·연·일자·일별·집계기간·해당기간·기기·세부·지역 등)은 일괄 차단한다.
    const coreCols=new Set([buyers,items,amount,srcPick.index,medPick.index].filter(idx=>idx>=0));
    const isAllowedExtraCol=h=>{
      if(!h)return false;
      if(HARD_DIM_COL.test(h))return false;
      if(EXTRA_SOURCE_LABEL_COLS.has(h))return true;
      return METRIC_STEMS.some(w=>h.includes(w))||AUX_METRIC_RE.test(h);
    };
    if(norm.some((h,idx)=>!coreCols.has(idx)&&!isAllowedExtraCol(h))){
      return {error:'일자·기간·기기·세부(nt_detail) 등으로 나뉜 리포트는 중복 계산을 막기 위해 자동으로 채우지 않아요. 기간 합계 리포트로 내보내거나 원본 파일을 확인해 입력해 주세요.'};
    }
    const sourceKind=srcPick.index<0?null:(srcPick.tier<=1?'nt':'generic');
    return {headerIndex:i,headerLength:rows[i].length,source:srcPick.index,sourceKind,medium:medPick.index,buyers,items,amount};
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

// F-4 & A1: nt_source/nt_medium 파라미터는 잘림 없이 엄격 디코드하고,
// 별도 매체 열이 있거나 무관한 일반 URL/경로 행(예: '네이버 > 쇼핑 > 통합검색')은 파일 전체를 망가뜨리지 않게 안전하게 처리한다.
function parseSourceMedium(raw,{hasSeparateMedium=false,knownFilmSources=null,hasFilms=false}={}){
  const text=String(raw||'').trim();
  if(!text)return {ok:true,source:'',medium:'',explicitParam:false};
  // 최상위 쿼리·해시 파라미터 추출(r5 GA1/GA2/GA3/GA9):
  // - URL(https://... · 스킴 없는 domain/path?... · 해시 라우트 #/item?...)의 경로 앞부분은 첫 '?'에서 정확히 분리한다.
  // - 알려진 SNS 리다이렉트 브릿지 호스트(l.instagram.com 등)의 리다이렉트 파라미터(u/q/url)만 항상 1단계 풀어
  //   정상 추출과 충돌 감지를 모두 수행하고, 일반 쇼핑몰의 return_to 등은 절대 추적값으로 오인하지 않는다.
  const isBridgeRedirectUrl=tok=>{
    try{
      const u=new URL(tok);
      const host=u.hostname.toLowerCase();
      if(BRIDGE_REDIRECT_HOSTS.has(host))return true;
      return (host==='www.youtube.com'||host==='youtube.com')&&u.pathname==='/redirect';
    }catch{return false;}
  };
  const stripRoutePrefix=frag=>{
    if(!frag)return '';
    if(/^https?:\/\//i.test(frag)||frag.startsWith('/')||/^[a-z0-9.-]+\.[a-z]{2,}(?::\d+)?\//i.test(frag)){
      const q=frag.indexOf('?');
      return q>=0?frag.slice(q+1):'';
    }
    if(frag.startsWith('?'))return frag.slice(1);
    const q=frag.indexOf('?'),eq=frag.indexOf('=');
    if(q>=0&&(eq<0||q<eq))return frag.slice(q+1);
    return frag;
  };
  const extractTopParams=str=>{
    const pairs=[];
    const bridgeValues=[];
    let sawErr=false;
    for(const tok of str.split(/\s+/).filter(Boolean)){
      const isBridge=/^https?:\/\//i.test(tok)&&isBridgeRedirectUrl(tok);
      const fragments=tok.split('#');
      for(let fi=0;fi<fragments.length;fi++){
        const frag=fragments[fi];
        if(!frag)continue;
        const query=stripRoutePrefix(frag);
        if(!query)continue;
        for(const part of query.split('&')){
          if(!part)continue;
          const eq=part.indexOf('=');
          if(eq<=0)continue;
          const rawKey=part.slice(0,eq),rawVal=part.slice(eq+1);
          let dk='';
          try{dk=decodeURIComponent(rawKey).trim().toLowerCase();}
          catch{if(/^nt(?:_|%5f)(?:source|medium)$/i.test(rawKey))sawErr=true;continue;}
          if(dk==='nt_source'||dk==='nt_medium'){
            if(rawVal.includes('?')){sawErr=true;continue;}
            try{pairs.push([dk,decodeURIComponent(rawVal).trim().toLowerCase()]);}
            catch{sawErr=true;}
          }else if(isBridge&&BRIDGE_PARAM_KEYS.has(dk)){
            bridgeValues.push(rawVal);
          }
        }
      }
    }
    return {pairs,bridgeValues,sawErr};
  };
  const top=extractTopParams(text);
  const sVals=[],mVals=[];
  let sawParamError=top.sawErr;
  for(const [k,v] of top.pairs){
    if(k==='nt_source')sVals.push(v);
    else if(k==='nt_medium')mVals.push(v);
  }
  for(const rawTarget of top.bridgeValues){
    let candidate=rawTarget;
    if(!/^https?:\/\//i.test(candidate)){
      try{const dec=decodeURIComponent(candidate);if(/^https?:\/\//i.test(dec))candidate=dec;}catch{}
    }
    if(/^https?:\/\//i.test(candidate)){
      const inner=extractTopParams(candidate);
      if(inner.sawErr)sawParamError=true;
      for(const [ik,iv] of inner.pairs){
        if(ik==='nt_source')sVals.push(iv);
        else if(ik==='nt_medium')mVals.push(iv);
      }
    }
  }
  if(sawParamError){
    return {ok:false,reason:'전용 주소 파라미터(nt_source·nt_medium) 형식을 읽지 못했어요.'};
  }
  if(sVals.length||mVals.length){
    if(sVals.some(v=>!v||v.includes(','))||mVals.some(v=>!v||v.includes(','))){
      return {ok:false,reason:'전용 주소 파라미터(nt_source·nt_medium)에 빈 값이나 여러 값이 섞여 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.'};
    }
    const uniqS=[...new Set(sVals)],uniqM=[...new Set(mVals)];
    if(uniqS.length>1||uniqM.length>1){
      return {ok:false,reason:'한 줄에 서로 다른 전용 주소 파라미터(nt_source·nt_medium)가 여러 개 들어 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.'};
    }
    const source=uniqS[0]||'',medium=uniqM[0]||'';
    if(source.length>80||medium.length>80){
      return {ok:false,reason:'전용 주소 파라미터(nt_source·nt_medium)가 너무 길어 자동 채우기를 멈췄어요.'};
    }
    return {ok:true,source,medium,explicitParam:true};
  }
  if(hasSeparateMedium||/^https?:\/\//i.test(text)){
    return {ok:true,source:text.toLowerCase(),medium:'',explicitParam:false};
  }
  const parts=text.split(/[/>|·,:]+/).map(part=>part.trim()).filter(Boolean);
  if(parts.length>2){
    const head=parts[0].toLowerCase();
    if(!hasFilms||knownFilmSources?.has(head)){
      return {ok:false,reason:'세부 항목이 3단계 이상으로 나뉘어 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.'};
    }
    return {ok:true,source:text.toLowerCase(),medium:'',explicitParam:false};
  }
  if(parts.length===2)return {ok:true,source:parts[0].toLowerCase(),medium:parts[1].toLowerCase(),explicitParam:false};
  return {ok:true,source:text.toLowerCase(),medium:'',explicitParam:false};
}

function rejectDraft(reason,{matchedFilm=false,filmSource='',filmTitle='',filmPostedAt=null,warnings=null,extra={}}={}){
  return {
    ok:false,
    matchedFilm,
    filmSource,
    filmTitle,
    ...(filmPostedAt?{filmPostedAt}:{}),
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
      filmPostedAt:draft.filmPostedAt||null,
    });
  }
  return draft;
}

// 3단계: 영상·매체 엄격 1:1 매칭(F-1~F-7, GA5, GA12, GA14, GA18, A6, GB3)
function matchFilmRows(film,parsedRows,isExplicitSourceRow=null){
  const src=String(film?.source||'').trim().toLowerCase();
  if(!src)return null;
  const strictHits=parsedRows.filter(row=>(!isExplicitSourceRow||isExplicitSourceRow(row))&&row.source===src);
  if(!strictHits.length)return null;
  const filmPostedAt=normPostedAt(film?.postedAt);

  // GA14: 이 영상에 속한 행에 변형 요약어('총 합계' 등)가 섞인 경우에만 이 영상 매칭을 거부한다.
  if(strictHits.some(row=>row.nearSummary)){
    return rejectDraft(`「${film.title||film.source}」 영상에 변형된 요약·합계 행이 포함되어 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.`,{
      matchedFilm:true,filmSource:film.source,filmTitle:film.title,filmPostedAt,
    });
  }

  const places=Array.isArray(film.places)?film.places:[];
  const seenMedia=new Set();
  for(const place of places){
    const med=String(place?.medium||'').trim().toLowerCase();
    if(!med||seenMedia.has(med)){
      return rejectDraft(`「${film.title||film.source}」 전용 주소 설정의 자리(nt_medium)가 비어 있거나 중복되어 있어 자동 채우기를 멈췄어요. 전용 주소 설정을 먼저 정리해 주세요.`,{
        matchedFilm:true,filmSource:film.source,filmTitle:film.title,filmPostedAt,
      });
    }
    seenMedia.add(med);
  }

  // GA5 & GA18 & A6: 등록 매체명이 요약어(summary·total·전체 등)와 겹치는 경우,
  // 별도의 비충돌 영상 전체 합계 줄(예: 전체)이 함께 존재해 합계가 증명될 때만 매체로 인정하고, 단독 요약어 행은 모호하므로 fail-closed 한다.
  const collidingMedia=new Set([...seenMedia].filter(m=>SUMMARY_RE.test(m)));
  const isTotalRow=row=>!row.medium||(!seenMedia.has(row.medium)&&SUMMARY_RE.test(row.medium));
  const totalRows=strictHits.filter(isTotalRow);
  if(totalRows.length>1){
    return rejectDraft(`「${film.title||film.source}」 영상의 전체 합계 줄이 여러 개(날짜별 등)로 나뉘어 있어 자동 채우기를 멈췄어요. 기간 합계 리포트로 다시 내보내 주세요.`,{
      matchedFilm:true,filmSource:film.source,filmTitle:film.title,filmPostedAt,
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
      matchedFilm:true,filmSource:film.source,filmTitle:film.title,filmPostedAt,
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

  // GA18 & A6: 요약어와 이름이 겹치는 등록 매체가 매칭됐는데 별도 전체 합계 줄이 없으면 요약 줄과 구분 불가 → 차단
  if(!explicitTotal&&channels.some(c=>c.matched&&collidingMedia.has(String(c.medium).trim().toLowerCase()))){
    return rejectDraft(`「${film.title||film.source}」의 매체 이름이 요약어(summary·total·전체 등)와 겹쳐 별도 전체 합계 줄 없이는 구분할 수 없어요. 원본 파일을 확인해 입력해 주세요.`,{
      matchedFilm:true,filmSource:film.source,filmTitle:film.title,filmPostedAt,
      warnings:['요약어와 겹치는 매체 이름이라 전체 합계 줄 없이는 자동 채우기를 적용하지 않았어요.'],
    });
  }

  if(unmatchedExtra){
    return rejectDraft(`「${film.title||film.source}」 파일에 등록되지 않은 매체의 판매 숫자가 들어 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.`,{
      matchedFilm:true,filmSource:film.source,filmTitle:film.title,filmPostedAt,
      warnings:['등록되지 않은 매체 실적이 있어 자동 채우기를 적용하지 않았어요.'],
      extra:{needsChannelSplit:true,total:explicitTotal||{buyers:maxBuyers,items:sumItems,amount:sumAmount},channels,matchedRows:matchedChannels},
    });
  }

  // GA12: 전체 합계가 0원이더라도 등록된 자리(nt_medium)가 한 건도 매칭되지 않았으면 자동 채우기를 막는다.
  if(matchedChannels===0){
    return rejectDraft(`「${film.title||film.source}」 영상의 등록된 자리(nt_medium)와 맞는 줄을 찾지 못했어요. 원본 파일을 확인해 직접 입력해 주세요.`,{
      matchedFilm:true,filmSource:film.source,filmTitle:film.title,filmPostedAt,
      warnings:['등록된 자리(nt_medium)와 맞는 줄이 없어 자동 채우기를 적용하지 않았어요.'],
      extra:{needsChannelSplit:true,total:explicitTotal||{buyers:0,items:0,amount:0},channels,matchedRows:0},
    });
  }

  if(explicitTotal&&(
    explicitTotal.items!==sumItems
    ||explicitTotal.amount!==sumAmount
    ||explicitTotal.buyers>sumBuyers
    ||explicitTotal.buyers<maxBuyers
  )){
    return rejectDraft(`「${film.title||film.source}」 영상 전체 실적(결제고객 ${explicitTotal.buyers}명 · 판매금액 ${explicitTotal.amount.toLocaleString('ko-KR')}원)과 자리별(nt_medium) 합계가 맞지 않아 자동 채우기를 멈췄어요. 원본 파일을 확인해 직접 입력해 주세요.`,{
      matchedFilm:true,filmSource:film.source,filmTitle:film.title,filmPostedAt,
      warnings:['영상 전체 합계와 자리별(nt_medium) 합계가 일치하지 않아 자동 채우기를 적용하지 않았어요.'],
      extra:{needsChannelSplit:true,total:explicitTotal,channels,matchedRows:matchedChannels},
    });
  }

  // F-6: 구매자가 있는 자리가 2곳 이상인데 영상 전체 줄이 없으면 중복 구매자 수를 확정할 수 없어 자동 채우기 중단
  if(!explicitTotal&&channels.filter(c=>c.buyers>0).length>1){
    return rejectDraft(`「${film.title||film.source}」 영상의 전체 합계 줄이 없어 여러 자리의 중복 결제 고객 수를 확정할 수 없어요. 전체 줄이 포함된 리포트로 내보내거나 원본 파일을 확인해 입력해 주세요.`,{
      matchedFilm:true,filmSource:film.source,filmTitle:film.title,filmPostedAt,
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
    filmPostedAt,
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
  const hasSeparateMedium=cols.medium>=0&&cols.medium!==cols.source;

  const parsedRows=[];
  const skippedEmptyRows=[];
  const stripUrlAndNtParams=tok=>String(tok||'')
    .replace(/https?:\/\/\S+/gi,' ')
    .replace(/(?:^|[?&#\s/])nt(?:_|%5f)(?:source|medium)=[^?&#\s,]+/gi,' ')
    .trim();
  for(const line of grid.slice(cols.headerIndex+1)){
    // T-1: 헤더 칸 수를 초과하는 행(따옴표 없는 천 단위 쉼표 등) 즉시 거부
    if(line.length>cols.headerLength){
      return {ok:false,reason:'칸 수가 헤더와 맞지 않아(예: 따옴표 없는 쉼표 포함) 자동으로 읽지 못했어요. 원본 파일을 확인해 입력해 주세요.',rows:[],preview};
    }
    const rawSource=cols.source>=0?String(line[cols.source]||'').trim():'';
    const rawMedium=hasSeparateMedium?String(line[cols.medium]||'').trim():'';
    const bCell=parseCellNumber(line[cols.buyers]);
    const iCell=parseCellNumber(line[cols.items]);
    const aCell=parseCellNumber(line[cols.amount]);

    // 먼저 소스·매체를 분해해 결합형('f / yt,,,')과 URL 충돌(GA6)까지 정확히 검사한다(CA4/GA23/A9).
    let source='',medium='',explicitParam=false;
    if(hasSeparateMedium){
      const parsedSrc=parseSourceMedium(rawSource,{hasSeparateMedium:true,knownFilmSources,hasFilms:films.length>0});
      if(!parsedSrc.ok)return {ok:false,reason:parsedSrc.reason,rows:[],preview};
      const lowRawMed=rawMedium.toLowerCase();
      // GA6: 소스 칸 URL의 nt_medium과 별도 매체 열이 서로 다른 매체를 가리키면 즉시 거부
      if(lowRawMed&&parsedSrc.medium&&parsedSrc.medium!==lowRawMed){
        return {ok:false,reason:'소스 칸의 매체(nt_medium)와 매체 열의 값이 서로 달라 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',rows:[],preview};
      }
      source=parsedSrc.source;
      medium=lowRawMed||parsedSrc.medium;
      explicitParam=parsedSrc.explicitParam;
    }else{
      const split=parseSourceMedium(rawSource,{hasSeparateMedium:false,knownFilmSources,hasFilms:films.length>0});
      if(!split.ok){
        if(bCell.kind==='empty'&&iCell.kind==='empty'&&aCell.kind==='empty'){
          // GA8/GA14/GA24/GA27/GA3: 전용 파라미터 오류나 등록·파일 내 소스로 시작하는 3단 경로의 빈 수치 행은 거부한다.
          const headTok=rawSource.split(/[/>|·,:]+/)[0]?.trim().toLowerCase()||'';
          if(!/nt(?:_|%5f)(?:source|medium)=/i.test(rawSource)&&!knownFilmSources.has(headTok)){
            if(headTok)skippedEmptyRows.push({splitFailed:true,headTok});
            continue;
          }
        }
        return {ok:false,reason:split.reason,rows:[],preview};
      }
      source=split.source;
      medium=split.medium;
      explicitParam=split.explicitParam;
    }

    // 3개 숫자 칸이 모두 빈 행: 콜론(:)·불릿(*, ※, #, •, -) 기반 안내·꼬리말('집계일: 2026-12-07', '집계 매체: ig', '* 취소/환불 제외' 등, A5/CA4/GA5/GA7)은 건너뛰고,
    // 별도 매체 열 값·전용 파라미터·등록 영상·채널 구분자(/, >, |, ·)로 적힌 미입력 실적 행(GA2/GA3/GB7)은 fail-closed 한다.
    if(bCell.kind==='empty'&&iCell.kind==='empty'&&aCell.kind==='empty'){
      const isBulletNote=!explicitParam&&/^\s*(?:[*※#•]|-\s)/.test(rawSource);
      const isColonNote=!hasSeparateMedium&&!explicitParam&&/:/.test(rawSource)&&!/[/>|·]/.test(rawSource);
      const isNamedChannel=hasSeparateMedium
        ?Boolean(rawMedium||explicitParam||knownFilmSources.has(source)||knownMedia.has(source))
        :(isColonNote||isBulletNote)
          ?Boolean(knownFilmSources.has(source))
          :Boolean(explicitParam||knownFilmSources.has(source)||knownMedia.has(source)||medium);
      if(!isNamedChannel){
        if(source||medium)skippedEmptyRows.push({splitFailed:false,source,medium,isColonNote:isColonNote||isBulletNote});
        continue;
      }
      return {ok:false,reason:'매체·영상이 적힌 줄의 숫자 칸이 비어 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',rows:[],preview};
    }
    // R-1: 일부 칸 누락·음수·소수점·형식 오류 행은 침묵 무시하지 않고 즉시 fail-closed
    if(bCell.kind!=='num'||iCell.kind!=='num'||aCell.kind!=='num'){
      return {ok:false,reason:'숫자 형식이 맞지 않거나 비어 있는 칸(음수·환불·소수점·누락 등)이 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',rows:[],preview};
    }
    if(parsedRows.length>=MAX_PARSED_ROWS){
      return {ok:false,reason:'통계 행이 너무 많아 자동으로 읽지 못했어요. 원본 파일을 내려받아 확인해 주세요.',rows:[],preview};
    }

    const label=[rawSource,rawMedium].filter(Boolean).join(' / ')||'항목';
    // GA7/GA15/GA22: 전용 nt_source 열이나 nt_source= 파라미터의 'all'은 요약어가 아니라 명시적 영상 식별자로 취급한다.
    const srcSummaryRe=(cols.sourceKind==='nt'||explicitParam)?NT_SUMMARY_RE:SUMMARY_RE;
    const srcIsSummary=Boolean(source&&!knownFilmSources.has(source)&&srcSummaryRe.test(source));
    const medIsSummary=Boolean(medium&&!knownMedia.has(medium)&&SUMMARY_RE.test(medium));
    // GA4 & A2 & A3: 표 전체 합계(tableSummary), 특정 소스 소계(sourceSubtotal), 매체별 소계(mediumSummary)를 모두 구분한다.
    const isTableSummary=(srcIsSummary&&(!medium||medIsSummary))||(!source&&medIsSummary);
    const isSourceSubtotal=Boolean(source&&!srcIsSummary&&medIsSummary);
    const isMediumSummary=Boolean(srcIsSummary&&medium&&!medIsSummary);
    // GA4/GA6/GA7/GA10/A6/A10/GA21: URL·파라미터 셀에서 URL과 nt_source=/nt_medium=만 벗겨낸 나머지 설명어(strippedProse)는
    // 타 영상 등록 매체명(total 등) 예외 없이 항상 요약어를 검사해 'URL total'·'소계 nt_source=spring'을 모두 차단한다.
    const isParamOrUrlCell=explicitParam||/https?:\/\//i.test(rawSource);
    const strippedProse=isParamOrUrlCell?[stripUrlAndNtParams(rawSource)].filter(Boolean):[];
    const plainRawNear=hasSeparateMedium?[...(isParamOrUrlCell?[]:[rawSource]),rawMedium]:[];
    const nearTokens=[
      ...plainRawNear.map(stripUrlAndNtParams),
      ...[source,medium].filter(tok=>tok&&!/^https?:\/\//i.test(tok)),
    ].filter(tok=>tok&&!knownFilmSources.has(tok.toLowerCase())&&!knownMedia.has(tok.toLowerCase()));
    const nearSummary=!isTableSummary&&!isSourceSubtotal&&!isMediumSummary&&(
      strippedProse.some(tok=>SUMMARY_LIKE.test(tok))
      ||nearTokens.some(tok=>SUMMARY_LIKE.test(tok))
    );

    // F-2: source 열이 있는데 source가 비어 있고 표 전체 요약 행이 아닌 실적 행(병합 셀 등) 거부
    if(cols.source>=0&&!source&&!isTableSummary&&(bCell.value>0||iCell.value>0||aCell.value>0)){
      return {ok:false,reason:'영상 구분(nt_source) 칸이 비어 있는 실적 줄(병합 셀 등)이 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',rows:[],preview};
    }
    parsedRows.push({
      label,
      source,
      medium,
      explicitParam,
      isTableSummary,
      isSourceSubtotal,
      isMediumSummary,
      nearSummary,
      buyers:bCell.value,
      items:iCell.value,
      amount:aCell.value,
    });
  }
  if(!parsedRows.length)return {ok:false,reason:'결제고객수·상품결제건수·판매금액이 모두 든 숫자 행을 찾지 못했어요.',rows:[],preview};
  if(skippedEmptyRows.length){
    // GA2/GA5/GA7/GA8: 명시적 nt_source=all까지 파일 내 실제 소스로 보존하고,
    // 콜론(:) 안내 꼬리말('집계 매체: ig,,,')은 건너뛰되 채널 구분 행('winter / ig,,,', 'spring / yt,,,')은 매체·소스 일치 시 차단한다.
    const fileSources=new Set(
      parsedRows
        .filter(r=>r.source&&!((r.explicitParam||cols.sourceKind==='nt')?NT_SUMMARY_RE:SUMMARY_RE).test(r.source))
        .map(r=>r.source),
    );
    const fileMedia=new Set(parsedRows.map(r=>r.medium).filter(m=>m&&!SUMMARY_RE.test(m)));
    const badEmpty=skippedEmptyRows.some(e=>e.splitFailed
      ?fileSources.has(e.headTok)
      :e.isColonNote
        ?Boolean(e.source&&fileSources.has(e.source))
        :Boolean((e.source&&fileSources.has(e.source))||(e.medium&&fileMedia.has(e.medium))||(e.source&&fileMedia.has(e.source))));
    if(badEmpty){
      return {ok:false,reason:'매체·영상이 적힌 줄의 숫자 칸이 비어 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',rows:[],preview};
    }
  }

  // R-3: 구분(source·medium) 열이 전혀 없는데 데이터 행이 2줄 이상이면 요약 행 판별 불가 → 거부
  if(cols.source<0&&cols.medium<0&&parsedRows.length>1){
    return {ok:false,reason:'구분 열(nt_source·매체)이 없는 여러 줄 파일은 요약 행이 섞일 수 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',rows:parsedRows.slice(0,30),preview};
  }

  // GA5/A4/GA7/GA15/GA19/GA22/GB3: 전용 nt_source 열, nt_source= 파라미터, 또는 단일 결합 열의 'f / ig' 2단 소스를 명시적 영상 식별자로 취급한다.
  // 일반 '채널' + 별도 'nt_medium' 2열 조합(예: 채널=youtube, nt_medium=yt)은 일반 채널명이 영상 식별자와 우연히 겹쳐도 대상 확인 경로(matchedFilm:false)로 보낸다.
  const isExplicitSourceRow=r=>Boolean(r.source&&(
    r.explicitParam
    ||(cols.sourceKind==='nt'&&!NT_SUMMARY_RE.test(r.source))
    ||(!hasSeparateMedium&&cols.sourceKind==='generic'&&r.medium&&!SUMMARY_RE.test(r.source))
  ));

  const byFilm=Object.create(null);
  for(const film of films){
    const matched=matchFilmRows(film,parsedRows,isExplicitSourceRow);
    if(!matched)continue;
    byFilm[String(film.source||'').toLowerCase()]=matched;
  }
  const matchedKeys=Object.keys(byFilm);

  // F-3: 매칭된 영상이 정확히 1개일 때만 최상위 결과를 그 영상에 위임; 2개 이상이면 최상위는 ok:false로 두고 byFilm으로 영상별 적용
  if(matchedKeys.length===1){
    const single=byFilm[matchedKeys[0]];
    return {
      ...single,
      byFilm:{...byFilm},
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
      byFilm:{...byFilm},
      rows:parsedRows.slice(0,30),
      preview,
    };
  }

  const explicitSources=[...new Set(parsedRows.filter(isExplicitSourceRow).map(r=>r.source))];
  const hasExplicitSource=explicitSources.length>0;

  // GA8, M-5, GA6, GA19: 등록 영상이 있는 프로젝트에서는
  // ① 다른 영상의 nt_source가 명시돼 있거나(GA8/GA7) ② 매체 열조차 없는 매장 전체 합계 파일(M-5)은 차단하고,
  // ③ 전용 nt_source 없이 매체(nt_medium)만 담긴 파일(일반 '채널' 열 포함, GA6/GA19)은 직원의 「대상 확인 후 표 채우기」로 넘긴다.
  if(films.length>0&&(hasExplicitSource||cols.medium<0)){
    return {
      ok:false,
      matchedFilm:false,
      hasExplicitSource,
      explicitSources,
      filmSource:'',
      filmTitle:'',
      reason:'이 프로젝트에 등록된 영상(nt_source)과 일치하는 실적을 찾지 못했어요. 전용 주소가 포함된 리포트를 올리거나 원본 파일을 확인해 입력해 주세요.',
      warnings:['등록된 영상(nt_source)과 일치하는 줄이 없어 자동 채우기를 적용하지 않았어요.'],
      rows:parsedRows.slice(0,30),
      preview,
    };
  }

  // 4단계: 일반 통계 파일 경로(M-1~M-6, GA4, GA9, GA13, GA18, A2, A3, A14, GA14)
  if(parsedRows.some(r=>r.nearSummary)){
    return {
      ok:false,
      matchedFilm:false,
      hasExplicitSource,
      explicitSources,
      filmSource:'',
      filmTitle:'',
      reason:'변형된 요약·합계 행이 포함되어 있어 이중 계산을 막기 위해 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',
      warnings:['변형된 요약·합계 행이 있어 자동 채우기를 적용하지 않았어요.'],
      rows:parsedRows.slice(0,30),
      preview,
    };
  }
  if(parsedRows.some(r=>r.isMediumSummary)){
    return {
      ok:false,
      matchedFilm:false,
      hasExplicitSource,
      explicitSources,
      filmSource:'',
      filmTitle:'',
      reason:'요약 소스와 매체가 결합된 소계 줄(예: 전체·all + 매체)이 섞여 있어 이중 계산을 막기 위해 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',
      warnings:['매체별 소계 줄이 섞여 자동 채우기를 적용하지 않았어요.'],
      rows:parsedRows.slice(0,30),
      preview,
    };
  }

  // GA2/GA13/GA18/A14: 영상 매칭 없는 일반 경로에서 요약어(total·summary 등)가 등록 매체명과 겹치면
  // 전체 합계 줄인지 개별 매체 실적 줄인지 구분할 수 없으므로 fail-closed 한다.
  if(parsedRows.some(r=>!r.isTableSummary&&!r.isSourceSubtotal&&Boolean(r.medium)&&SUMMARY_RE.test(r.medium))){
    return {
      ok:false,
      matchedFilm:false,
      hasExplicitSource,
      explicitSources,
      filmSource:'',
      filmTitle:'',
      reason:'요약어(전체·total 등)와 같은 이름의 매체 줄이 있어 합계인지 개별 매체인지 구분할 수 없어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',
      warnings:['요약어와 겹치는 매체 줄이 있어 자동 채우기를 적용하지 않았어요.'],
      rows:parsedRows.slice(0,30),
      preview,
    };
  }
  const tableSummaryRows=parsedRows.filter(r=>r.isTableSummary);
  const sourceSubtotalRows=parsedRows.filter(r=>r.isSourceSubtotal);
  const detailRows=parsedRows.filter(r=>!r.isTableSummary&&!r.isSourceSubtotal);

  // M-2: 표 전체 요약 행이 2줄 이상이면 검증 불가 → 거부
  if(tableSummaryRows.length>1){
    return {
      ok:false,
      matchedFilm:false,
      hasExplicitSource,
      explicitSources,
      filmSource:'',
      filmTitle:'',
      reason:'요약(합계) 줄이 여러 개 있어 이중 계산을 막기 위해 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',
      warnings:['요약(합계) 줄이 여러 개라 자동 채우기를 적용하지 않았어요.'],
      rows:parsedRows.slice(0,30),
      preview,
    };
  }

  // GA4 & A2: 특정 소스의 소계(예: a,total / 네이버쇼핑 > 전체)는 모든 행이 그 단일 소스에 속할 때만 전체 요약으로 인정한다.
  let explicitSum=tableSummaryRows.length===1?tableSummaryRows[0]:null;
  if(sourceSubtotalRows.length>0){
    const distinctSources=new Set([...detailRows,...sourceSubtotalRows].map(r=>r.source).filter(Boolean));
    if(tableSummaryRows.length>0||sourceSubtotalRows.length>1||distinctSources.size!==1||detailRows.some(r=>!r.source)){
      return {
        ok:false,
        matchedFilm:false,
        hasExplicitSource,
        explicitSources,
        filmSource:'',
        filmTitle:'',
        reason:'특정 소스의 소계 줄이 다른 소스와 섞여 있어 이중 계산을 막기 위해 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',
        warnings:['특정 소스의 소계 줄이 다른 소스와 섞여 자동 채우기를 적용하지 않았어요.'],
        rows:parsedRows.slice(0,30),
        preview,
      };
    }
    explicitSum=sourceSubtotalRows[0];
  }

  // GA9: 등록 영상이 있는 프로젝트에서 세부 매체 행 없이 요약 한 줄(예: nt_medium=total)만 있으면 매체 실적으로 쓰지 않고 거부한다.
  if(films.length>0&&!detailRows.length){
    return {
      ok:false,
      matchedFilm:false,
      hasExplicitSource,
      explicitSources,
      filmSource:'',
      filmTitle:'',
      reason:'세부 매체 행 없이 전체 요약 줄만 있어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',
      warnings:['세부 매체 행이 없어 자동 채우기를 적용하지 않았어요.'],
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
      hasExplicitSource,
      explicitSources,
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
        hasExplicitSource,
        explicitSources,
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

  const activeRows=detailRows.length?detailRows:(explicitSum?[explicitSum]:[]);
  if(!activeRows.length){
    return {ok:false,matchedFilm:false,hasExplicitSource,explicitSources,filmSource:'',filmTitle:'',reason:'표에 채울 수 있는 실적 행을 찾지 못했어요.',warnings:['실적 행이 없어 자동 채우기를 적용하지 않았어요.'],rows:parsedRows.slice(0,30),preview};
  }
  // M-6: 12건을 넘겨 잘린 channels를 반환하지 않고 fail-closed
  if(activeRows.length>MAX_GENERAL_CHANNELS){
    return {
      ok:false,
      matchedFilm:false,
      hasExplicitSource,
      explicitSources,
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
  if(explicitSum&&detailRows.length&&(explicitSum.items!==sumItems||explicitSum.amount!==sumAmount||explicitSum.buyers>sumBuyers||explicitSum.buyers<maxBuyers)){
    return {
      ok:false,
      matchedFilm:false,
      hasExplicitSource,
      explicitSources,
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
      hasExplicitSource,
      explicitSources,
      filmSource:'',
      filmTitle:'',
      reason:'전체 합계 줄이 없어 여러 매체의 중복 결제 고객 수를 확정할 수 없어요. 전체 줄이 포함된 리포트로 내보내거나 원본 파일을 확인해 입력해 주세요.',
      warnings:['전체 합계 줄이 없어 중복 결제 고객 수를 확정하지 못했어요.'],
      rows:parsedRows.slice(0,30),
      preview,
    };
  }

  // GA6: 명시적 소스가 일부 행에만 있고 별도 일반 채널 행이 섞여 있으면 한 영상에 파일 전체 매출을 배정하지 않도록 mixedSources 표시
  const mixedSources=hasExplicitSource&&(explicitSources.length>1||detailRows.some(r=>!isExplicitSourceRow(r)||r.source!==explicitSources[0]));
  const finalBuyers=explicitSum?explicitSum.buyers:maxBuyers;
  const certified=certifyDraft({
    ok:true,
    matchedFilm:false,
    hasExplicitSource,
    explicitSources,
    ...(mixedSources?{mixedSources:true}:{}),
    filmSource:'',
    filmTitle:'',
    total:{buyers:finalBuyers,items:sumItems,amount:sumAmount},
    // GA9: 세부 행이 없는 요약 단독 행은 medium을 비워 요약어가 매체명으로 오매칭되지 않게 한다.
    channels:activeRows.map(row=>({name:row.label.slice(0,40),medium:detailRows.length?row.medium:'',buyers:row.buyers,items:row.items,amount:row.amount,matched:false})),
    matchedRows:activeRows.length,
    warnings:['전용 주소(nt_source)가 없는 통계 파일이라 전체 숫자만 정리했어요.'],
  });
  return {
    ...certified,
    rows:parsedRows.slice(0,30),
    preview,
  };
}

function filmMetaMap(links){
  const map=Object.create(null);
  for(const film of Array.isArray(links?.films)?links.films:[]){
    const src=String(film?.source||'').trim().toLowerCase();
    if(src){
      const places=(Array.isArray(film?.places)?film.places:[])
        .map(p=>({name:normTitle(p?.name),medium:String(p?.medium||'').trim().toLowerCase()}))
        .filter(p=>p.medium);
      map[src]={title:normTitle(film?.title),postedAt:normPostedAt(film?.postedAt),places};
    }
  }
  return {...map};
}

// GA10/GA16/GA20/GA24/GA25/GA26: Object.create(null)로 constructor 등 프로토타입 키 충돌을 원천 차단하고,
// 구형 복수 영상 업로드(parsedDraft.byFilm)와 신형 업로드(uploadFilms) 모두에서 원래 영상 정체성(제목·게시일)을 복원한다.
function extractOriginalFilms(item){
  if(object(item?.uploadFilms)){
    const out=Object.create(null);
    for(const [k,v] of Object.entries(item.uploadFilms))out[k]=v;
    return out;
  }
  const map=Object.create(null);
  if(object(item?.uploadFilmTitles)){
    for(const [src,title] of Object.entries(item.uploadFilmTitles)){
      map[String(src).toLowerCase()]={title:normTitle(title),postedAt:undefined};
    }
  }
  const extractPlaces=ch=>Array.isArray(ch)
    ?ch.map(p=>({name:normTitle(p?.name),medium:String(p?.medium||'').trim().toLowerCase()})).filter(p=>p.medium)
    :undefined;
  const byFilm=object(item?.parsedDraft?.byFilm)?item.parsedDraft.byFilm:null;
  const mergeLegacy=(low,entry)=>{
    const places=extractPlaces(entry?.channels);
    const posted=Object.hasOwn(entry||{},'filmPostedAt')?normPostedAt(entry.filmPostedAt):undefined;
    if(!Object.hasOwn(map,low)){
      map[low]={title:normTitle(entry?.filmTitle),postedAt:posted,places};
    }else{
      if(map[low].postedAt===undefined&&posted!==undefined)map[low].postedAt=posted;
      if((!Array.isArray(map[low].places)||!map[low].places.length)&&Array.isArray(places)&&places.length)map[low].places=places;
    }
  };
  if(byFilm){
    for(const [src,entry] of Object.entries(byFilm))mergeLegacy(String(src).toLowerCase(),entry);
  }
  if(item?.parsedDraft?.filmSource){
    mergeLegacy(String(item.parsedDraft.filmSource).toLowerCase(),item.parsedDraft);
  }
  return Object.keys(map).length?map:null;
}

function extractMatchedSources(draft){
  if(!object(draft)||!draft.matchedFilm)return [];
  const out=new Set();
  if(object(draft.byFilm)){
    for(const key of Object.keys(draft.byFilm)){
      const low=String(key||'').trim().toLowerCase();
      if(low)out.add(low);
    }
  }
  if(draft.filmSource){
    const low=String(draft.filmSource).trim().toLowerCase();
    if(low)out.add(low);
  }
  return [...out];
}

function extractOriginalMatchedSources(item){
  if(Array.isArray(item?.uploadMatchedSources)){
    return item.uploadMatchedSources.map(s=>String(s||'').trim().toLowerCase()).filter(Boolean);
  }
  const matched=extractMatchedSources(item?.parsedDraft);
  if(matched.length)return matched;
  // GA8: 이미 1회 차단 스냅샷으로 교체된 구형 항목은 hasExplicitSource·explicitSources에서 원래 매칭 소스를 복원한다.
  if(item?.parsedDraft?.ok===false&&item?.parsedDraft?.hasExplicitSource&&Array.isArray(item?.parsedDraft?.explicitSources)){
    return [...new Set(item.parsedDraft.explicitSources.map(s=>String(s||'').trim().toLowerCase()).filter(Boolean))];
  }
  return [];
}

// A2/A5/A7/GA4/GA16/GA20/GA24/GA25/CA7: 업로드 이후 새로 추가된 영상은 동적으로 맞춰 주되,
// 업로드 당시에 이미 있던 source가 삭제되거나 다른 영상(제목 또는 게시일 변경)으로 재할당된 경우에는 기존 CSV가 새 영상에 흘러들지 않도록 차단한다.
function reparseWithTitleGuard(rawText,liveLinks,origFilms,origMatchedSources=[]){
  const parsed=parseSalesStatsText(rawText,{links:liveLinks});
  if(!parsed)return parsed;
  const byFilm=parsed.byFilm&&typeof parsed.byFilm==='object'?Object.assign(Object.create(null),parsed.byFilm):null;
  if(!byFilm){
    // GA4: 업로드 당시 특정 영상에 연결됐던 파일이 그 영상 삭제 후 일반 초안으로 강등돼 다른 영상에 채워지는 것을 차단한다.
    if(Array.isArray(origMatchedSources)&&origMatchedSources.length>0){
      return rejectDraft('업로드 당시 연결됐던 영상이 현재 전용 주소 목록에서 빠져 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.',{
        matchedFilm:false,
        extra:{
          hasExplicitSource:true,
          explicitSources:[...origMatchedSources],
          rows:parsed.rows,
          preview:parsed.preview,
        },
      });
    }
    return parsed;
  }
  if(!origFilms||typeof origFilms!=='object')return parsed;
  const livePlacesBySrc=Object.create(null);
  for(const film of Array.isArray(liveLinks?.films)?liveLinks.films:[]){
    const s=String(film?.source||'').trim().toLowerCase();
    if(s){
      livePlacesBySrc[s]=(Array.isArray(film?.places)?film.places:[])
        .map(p=>({name:normTitle(p?.name),medium:String(p?.medium||'').trim().toLowerCase()}))
        .filter(p=>p.medium);
    }
  }
  let mutated=false;
  for(const [src,entry] of Object.entries(byFilm)){
    if(!Object.hasOwn(origFilms,src))continue;
    const orig=origFilms[src];
    const origTitle=typeof orig==='string'?normTitle(orig):normTitle(orig?.title);
    const origPostedAt=typeof orig==='object'&&orig!==null&&orig.postedAt!==undefined?normPostedAt(orig.postedAt):undefined;
    const curTitle=normTitle(entry?.filmTitle);
    const curPostedAt=normPostedAt(entry?.filmPostedAt);
    const titleMismatch=Boolean(origTitle&&curTitle&&origTitle!==curTitle);
    const postedMismatch=origPostedAt!==undefined&&origPostedAt!==curPostedAt;
    // GB1: 업로드 당시 등록돼 있던 자리 이름↔매체(nt_medium) 매핑이 바뀌거나 교차 스왑(예: 인스타그램 ig↔유튜브 yt)된 경우 차단한다.
    let placeMedMismatch=false;
    const origPlaces=Array.isArray(orig?.places)?orig.places:null;
    const livePlaces=Array.isArray(livePlacesBySrc[src])?livePlacesBySrc[src]:null;
    if(origPlaces&&origPlaces.length&&livePlaces){
      const origMedByName=new Map(origPlaces.filter(p=>p.name).map(p=>[p.name,p.medium]));
      const origNameByMed=new Map(origPlaces.filter(p=>p.name&&p.medium).map(p=>[p.medium,p.name]));
      placeMedMismatch=livePlaces.some(lp=>(
        (lp.name&&origMedByName.has(lp.name)&&origMedByName.get(lp.name)!==lp.medium)
        ||(lp.name&&lp.medium&&origNameByMed.has(lp.medium)&&origNameByMed.get(lp.medium)!==lp.name)
      ));
    }
    if(titleMismatch||postedMismatch||placeMedMismatch){
      byFilm[src]=rejectDraft(placeMedMismatch
        ?`업로드 당시 「${origTitle||src}」 영상의 자리 매체(nt_medium) 구성이 바뀌어 자동 채우기를 멈췄어요. 원본 파일을 확인해 입력해 주세요.`
        :`업로드 당시 「${origTitle||src}」 영상에 쓰이던 구분값(${src})이 다른 영상(「${curTitle||src}」)으로 바뀌어 자동 채우기를 멈췄어요.`,{
        matchedFilm:true,filmSource:entry.filmSource||src,filmTitle:origTitle||curTitle,filmPostedAt:origPostedAt??null,
      });
      mutated=true;
    }
  }
  if(!mutated)return parsed;
  const plainByFilm={...byFilm};
  const keys=Object.keys(plainByFilm);
  if(keys.length===1){
    return {...plainByFilm[keys[0]],byFilm:plainByFilm,rows:parsed.rows,preview:parsed.preview};
  }
  // A2 & A7: 복수 영상 파일에서는 차단 시 stale total/channels를 남기지 않고 명확한 사유·경고와 함께 ok:false를 반환한다.
  return {
    ok:false,
    matchedFilm:true,
    multiFilm:true,
    filmSource:'',
    filmTitle:'',
    reason:'여러 영상의 실적이 함께 들어 있고 일부 영상 구분값이 변경되어 자동 채우기를 확인해 주세요.',
    warnings:['일부 영상 구분값의 제목·게시일이 바뀌어 영상별로 확인이 필요해요.'],
    byFilm:plainByFilm,
    rows:parsed.rows,
    preview:parsed.preview,
  };
}

export function createPulseSalesUploads({store,storeDirectory,clientProjects,clock=()=>new Date().toISOString()}){
  if(!store||!clientProjects)throw new TypeError('판매 통계 업로드 저장소가 필요해요.');

  // S-4 & GA22: 직원 쓰기·목록 경로는 strict:true로 손상 문서·비정상 상태 항목을 409로 드러내고, 고객·요약 조회는 안전하게 거른다.
  function docOf(projectId,{strict=false}={}){
    const raw=store.get(PULSE_SALES_UPLOADS_KIND,projectId);
    if(raw==null)return [];
    if(!object(raw)||!Array.isArray(raw.items)){
      if(strict)throw fail('판매 통계 업로드 기록을 읽지 못했어요. 관리자에게 확인을 부탁해 주세요.',409);
      return [];
    }
    if(strict&&raw.items.some(item=>!object(item)||!VALID_STATUS.has(item.status))){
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
      const pendingItems=items.filter(item=>statusOf(item)==='pending');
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
        linksTag:linksFingerprint(links),
        uploadFilms:filmMetaMap(links),
        uploadMatchedSources:extractMatchedSources(parsedDraft),
        parsedDraft,
        parsedSummary:summarizeDraft(parsedDraft),
      };
      const combined=[entry,...items];
      const removed=[];
      // 상한(20건)을 넘기면 확인 대기(pending) 자료는 절대 버리지 않고, 가장 오래된 처리 완료(applied/dismissed) 자료부터 정리한다.
      while(combined.length>SALES_UPLOAD_LIMITS.items){
        let dropAt=-1;
        for(let i=combined.length-1;i>=1;i--){
          if(statusOf(combined[i])!=='pending'){dropAt=i;break;}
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

  function presentStaffItem(projectId,item,liveLinks,liveTag){
    const st=statusOf(item);
    let parsedDraft=item.parsedDraft||null;
    let parsedSummary=item.parsedSummary||null;
    // GA5 & GA10: 미확정(pending·dismissed) CSV는 링크가 바뀌었을 때 최신 링크로 다시 맞춰 화면 표시와 linksTag를 100% 일치시킨다.
    // 이미 applied된 항목은 확정 시점 스냅샷을 그대로 유지한다.
    let itemTag=item.linksTag||'';
    if(item.kind==='csv'&&st!=='applied'){
      if(item.linksTag!==liveTag){
        const rawDoc=store.get(PULSE_SALES_UPLOAD_RAW_KIND,`${projectId}:${item.id}`);
        if(typeof rawDoc?.text==='string'){
          parsedDraft=reparseWithTitleGuard(rawDoc.text,liveLinks,extractOriginalFilms(item),extractOriginalMatchedSources(item));
          parsedSummary=summarizeDraft(parsedDraft);
        }else{
          // GB8/CB2: 전용 주소가 바뀌었는데 원본 CSV 텍스트가 없으면 옛 초안을 liveTag와 묶어 통과시키지 않고 fail-closed 한다.
          parsedDraft=rejectDraft('원본 CSV 파일을 찾지 못해 변경된 전용 주소 기준으로 다시 확인할 수 없어요. 원본 파일을 직접 확인해 주세요.');
          parsedSummary=null;
        }
      }
      itemTag=liveTag;
    }else if(item.kind!=='csv'){
      itemTag=liveTag;
    }
    return {
      id:item.id,
      kind:item.kind,
      fileName:item.fileName,
      mimeType:item.mimeType,
      byteSize:item.byteSize,
      at:item.at,
      status:st,
      linksTag:itemTag,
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
      status:statusOf(item),
      parsedSummary:item.parsedSummary||null,
    }));
  }

  function staffList(projectId){
    const liveLinks=store.get(PULSE_SALES_LINKS,projectId)||null;
    const liveTag=linksFingerprint(liveLinks);
    return docOf(projectId,{strict:true}).map(item=>presentStaffItem(projectId,item,liveLinks,liveTag));
  }

  function pendingCount(projectId){
    return docOf(projectId).filter(item=>statusOf(item)==='pending').length;
  }

  // GA12 & GA13: 요청한 프로젝트 ID 목록만 단일 SQLite json_each 질의로 집계(타 프로젝트·CSV 본문 디코드 없음, 문서 키 d.id 기준)
  function pendingCounts(projectIds){
    const map=new Map();
    const ids=[...new Set((Array.isArray(projectIds)?projectIds:[]).filter(id=>typeof id==='string'&&id))];
    if(!ids.length)return map;
    if(store.db){
      // GA11/A8/CA1: CASE WHEN으로 type='object' 평가 순서를 명시 보장해 비객체 문자열 원소가 섞여도 malformed JSON 없이 집계한다.
      const rows=store.db.prepare(
        `SELECT d.id, (
          SELECT COUNT(*) FROM json_each(d.body, '$.items')
          WHERE CASE WHEN type = 'object'
            THEN (json_extract(value, '$.status') IS NULL OR json_extract(value, '$.status') NOT IN ('applied', 'dismissed'))
            ELSE 0
          END = 1
        ) AS cnt
        FROM documents d
        WHERE d.kind = ?
          AND d.id IN (SELECT value FROM json_each(?))
          AND json_valid(d.body)
          AND json_type(d.body, '$.items') = 'array'`
      ).all(PULSE_SALES_UPLOADS_KIND,JSON.stringify(ids));
      for(const r of rows)if(r.cnt>0)map.set(r.id,Number(r.cnt));
      return map;
    }
    for(const pid of ids){
      const n=pendingCount(pid);
      if(n)map.set(pid,n);
    }
    return map;
  }

  // GA11: 수동 확인용 원본 다운로드는 무관한 형제 항목의 상태 누락 때문에 막히지 않도록 대상 항목만 검증해 서빙한다.
  function staffMedia(user,projectId,uploadId){
    clientProjects.project(user,projectId);
    const raw=store.get(PULSE_SALES_UPLOADS_KIND,projectId);
    if(raw==null)throw fail('업로드한 통계 파일을 찾지 못했어요.',404);
    if(!object(raw)||!Array.isArray(raw.items))throw fail('판매 통계 업로드 기록을 읽지 못했어요. 관리자에게 확인을 부탁해 주세요.',409);
    const found=raw.items.find(item=>object(item)&&item.id===uploadId);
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
    if(!object(input)||Object.keys(input).some(key=>!['uploadId','status','expectedStatus','expectedLinksTag'].includes(key)))throw fail('통계 파일 상태를 확인해 주세요.');
    if(typeof input.uploadId!=='string'||!/^[a-f0-9-]{36}$/i.test(input.uploadId))throw fail('통계 파일을 찾지 못했어요.',404);
    if(!VALID_STATUS.has(input.status))throw fail('통계 파일 상태를 확인해 주세요.');
    // S-1: 낙관적 동시성 우회를 막기 위해 expectedStatus 필수
    if(!VALID_STATUS.has(input.expectedStatus))throw fail('이전 처리 상태를 확인해 주세요.');
    if(input.expectedLinksTag!==undefined&&(typeof input.expectedLinksTag!=='string'||!/^[a-f0-9]{16}$/i.test(input.expectedLinksTag)))throw fail('전용 주소 확인 값을 확인해 주세요.');
    return store.transaction(()=>{
      const items=docOf(projectId,{strict:true});
      const at=items.findIndex(item=>item.id===input.uploadId);
      if(at<0)throw fail('통계 파일을 찾지 못했어요.',404);
      const currentStatus=statusOf(items[at]);
      if(currentStatus!==input.expectedStatus){
        throw fail('그사이 다른 직원이 이 통계 파일의 처리 상태를 바꿨어요. 새로 불러온 뒤 다시 확인해 주세요.',409);
      }
      const now=clock();
      const liveLinks=store.get(PULSE_SALES_LINKS,projectId)||null;
      const liveTag=linksFingerprint(liveLinks);
      // GA7/GA20/A7/CA3: CSV 반영 완료(applied)는 직원이 화면에서 확인한 전용 주소 확인 값(expectedLinksTag)이 필수이며,
      // 현재 링크(liveTag)와 일치할 때만 확정한다(업로드 당시 태그로 우회·ABA 되돌림 모두 차단).
      if(input.status==='applied'&&items[at].kind==='csv'){
        if(typeof input.expectedLinksTag!=='string'){
          throw fail('전용 주소 확인 값(expectedLinksTag)을 함께 보내 주세요.',400);
        }
        if(input.expectedLinksTag!==liveTag){
          throw fail('그사이 전용 주소 설정이 바뀌었어요. 최신 목록을 새로 불러온 뒤 다시 반영 완료해 주세요.',409);
        }
      }
      const copy=[...items];
      let nextItem={...copy[at],status:input.status,statusAt:now,statusBy:user.id};
      // GA4/GA8/GA9: uploadMatchedSources가 없던 구형 항목은 첫 상태 변경 시 빈 배열([])까지 포함해 원래 매칭 여부를 불변 고정한다.
      if(nextItem.kind==='csv'){
        const origMatched=extractOriginalMatchedSources(nextItem);
        const origFilms=extractOriginalFilms(nextItem);
        if(!Array.isArray(nextItem.uploadMatchedSources))nextItem={...nextItem,uploadMatchedSources:origMatched};
        if(origFilms&&!object(nextItem.uploadFilms))nextItem={...nextItem,uploadFilms:{...origFilms}};
      }
      // S-5/GB8/CB2: applied로 확정할 때 최신 링크(및 업로드 당시 영상 정체성 가드) 기준 파싱 초안을 스냅샷한다.
      // 전용 주소가 바뀐 상태에서 원본 CSV 텍스트가 누락됐다면 옛 초안을 그대로 확정하지 않고 fail-closed 스냅샷을 저장한다.
      if(input.status==='applied'&&nextItem.kind==='csv'){
        const rawDoc=store.get(PULSE_SALES_UPLOAD_RAW_KIND,`${projectId}:${nextItem.id}`);
        if(typeof rawDoc?.text==='string'){
          const snapDraft=reparseWithTitleGuard(rawDoc.text,liveLinks,extractOriginalFilms(nextItem),extractOriginalMatchedSources(nextItem));
          nextItem={...nextItem,linksTag:liveTag,parsedDraft:snapDraft,parsedSummary:summarizeDraft(snapDraft),appliedLinksAt:liveLinks?.updatedAt||null};
        }else if(nextItem.linksTag!==liveTag){
          const snapDraft=rejectDraft('원본 CSV 파일을 찾지 못해 변경된 전용 주소 기준으로 다시 확인할 수 없어요. 원본 파일을 직접 확인해 주세요.');
          nextItem={...nextItem,linksTag:liveTag,parsedDraft:snapDraft,parsedSummary:null,appliedLinksAt:liveLinks?.updatedAt||null};
        }
      }
      copy[at]=nextItem;
      store.put(PULSE_SALES_UPLOADS_KIND,projectId,{projectId,items:copy,updatedAt:now});
      // S-6: 해당 항목 1건만 직렬화해 반환(트랜잭션 내 전체 CSV 재파싱 방지)
      return {upload:presentStaffItem(projectId,nextItem,liveLinks,liveTag)};
    });
  }

  return {receiveUpload,commitUpload,discardUpload,addUpload,customerList,staffList,pendingCount,pendingCounts,staffMedia,setStatus};
}
