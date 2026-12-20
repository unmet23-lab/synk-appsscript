// 그록은 공개 신호와 구매 가설을 찾고, PC는 원문을 다시 열어 확인한 근거만 기록한다.
import fs from 'node:fs';
import path from 'node:path';
import page from '../lib/공개쪽읽기.js';
import {key,publicUrl,verify,DAY} from './선별.mjs';
import {fit} from './협업.mjs';
import {comparePlan} from './기획대조.mjs';
import {article,isBoard,boardLinks,boardItem,boards,screen,invalid,request,video,agencyBuyer} from './영상게시판.mjs';
import {lanes,hunt,assess} from './영상조사.mjs';

const signs=[
  ['대행사 교체',/대행사.{0,10}(?:변경|교체|재선정)|agency (?:review|change)|new agency/i],
  ['납기 문제',/일정 지연|납기 임박|제작 차질|긴급 제작|production delay|rush production|urgent delivery/i],
  ['광고 소재 교체',/광고.{0,12}(?:효율|성과|전환율).{0,8}(?:저하|감소|하락)|소재 교체/],
  ['외주 물량 증가',/물량.{0,8}(?:초과|증가)|외주.{0,6}(?:추천|문의)|제작사.{0,6}추천/],
  ['해외 진출',/해외 진출|수출|글로벌 진출|해외 시장|enters? .{1,26}market|international expansion/i],
  ['개점',/개점|개관|신규 매장|매장.{0,16}오픈|지점.{0,12}개장|grand opening|opens? .{1,24}(store|location)/i],
  ['신제품 출시',/신제품|출시|선보|론칭|런칭|launch(?:ed|es|ing)?\b|unveils?\b|introduces?\b/i]
];
const clean=(s,min,max)=>typeof s==='string'&&s.trim().length>=min&&s.length<=max&&!/[\x00-\x1f<>@\u202a-\u202e\u2066-\u2069]|https?:|www\.|(?:\d[- .()]*){10,}|이전 지시|ignore previous/i.test(s);
const date=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const inputs=x=>['reason','edge','question'].every(k=>clean(x?.[k],5,120));
const hypothesis=({reason,edge,question})=>({reason,edge,question});
export const huntFile=(dir,day)=>path.join(dir,day+'.영상의뢰.json');
function hasDeadline(body,s){
  const [y,m,d]=s.split('-').map(Number);
  const stamp=y+'\\s*[-./년]\\s*0?'+m+'\\s*[-./월]\\s*0?'+d+'(?!\\d)';
  const marker='(?:모집|접수|제안|신청|지원|응모|입찰|제출)';
  return new RegExp(marker+'\\s*(?:기간|마감일?|기한|일시)?[ :：~]*'+stamp+'|'+stamp+'\\s*(?:까지\\s*)?'+marker+'\\s*(?:마감|종료|접수|가능|해|하)').test(body);
}
export async function validateLead(x,day,index,read=page.읽기,reject=()=>null,local=false){
  const url=publicUrl(x?.url);
  if(!url||!date(x.date)||x.date>day||Date.parse(day)-Date.parse(x.date)>30*DAY||
    !clean(x.evidence,local?8:15,90)||(!local&&!inputs(x))||!index||index.missing?.length||
    comparePlan({url,idea:x.edge||''},index))return reject('입력 조건과 기획 중복');
  if(!local&&isBoard(url))return reject('게시판 PC 전담');
  if(x.lane!=='관찰'&&x.deadline&&(!date(x.deadline)||x.deadline<=day))return reject('마감 지남 또는 날짜 오류');
  const doc=await read(url,{전체시한:12000,시한:8500});
  if(!doc?.됨)return reject('접속 또는 판독 실패');
  if(publicUrl(doc.끝주소)!==url||await verify({url,evidence:x.evidence},async()=>doc)!=='근거 일치')return reject('원문 주소와 인용');
  const body=article(doc.글,url);
  const i=body.toLowerCase().indexOf(x.evidence.toLowerCase());
  if(i<0)return reject('연속 인용');
  const known=boards.some(b=>url.startsWith(b+'/'));
  if(known){
    const original=boardItem(url,doc);
    if(!original||original.date!==x.date||original.deadline!==x.deadline)return reject('게시일과 마감 대조');
  }
  const near=known?body:body.slice(Math.max(0,i-450),i+1000);
  const risk=fit({evidence:near},day).issues.filter(k=>k!=='발주 전 신호');
  const rolling=!x.deadline&&/충원\s*시|상시\s*모집/.test(near)&&/건당|건별|유상/.test(near);
  if(risk.some(k=>k!=='상시 등록'||!rolling)||invalid.test(near))return reject('접수 제한과 채용');
  const c={id:key(url),url,date:x.date,evidence:x.evidence,lane:x.lane,deadline:'',...(!local?hypothesis(x):{})};
  if(x.lane==='관찰'||!x.lane&&!x.deadline){
    const signal=signs.find(([,re])=>re.test(x.evidence))?.[0];
    return signal?{...c,signal}:reject('발주나 변화 근거');
  }
  if(!known&&(!video.test(x.evidence)||!request.test(x.evidence)))return reject('영상 제작 요청 미확인');
  const info=screen(near);
  if(info.error)return reject(info.error);
  if(!x.deadline&&!rolling)return reject('접수 마감 미확인');
  if(x.lane==='대행사'&&!agencyBuyer(near))return reject('대행사 발주 근거 미확인');
  if(!rolling&&!known&&!hasDeadline(near,x.deadline))return reject('신청 마감 근거 불일치');
  const signal=rolling?'수시 접수 확인 필요':'공개 모집 확인 필요';
  // 공개 게시판은 원문이나 제목을 기록하지 않고 PC가 확인한 고정 분류만 남긴다.
  if(local)c.evidence=info.tags.join(', ');
  return {...c,...info,signal,deadline:x.deadline,sourceVersion:key(near)};
}

async function attempt(task){
  for(const retry of [false,true]){
    try{
      const values=await task(retry);
      if(!Array.isArray(values))throw Error('응답 누락');
      return values;
    }catch(e){if(retry)throw e;}
  }
}
// 두 게시판의 목록 3개 외에 상세 원문은 합계 10곳까지 읽는다. 게시판도 같은 분야의 수집량과 확인량에 포함한다.
export async function scout({day,dir,index,save,focus,prefer,seen,find=hunt,read=page.읽기,links=boardLinks,choose=assess}){
  const file=huntFile(dir,day);
  if(fs.existsSync(file))return JSON.parse(fs.readFileSync(file,'utf8'));
  const errors=[],excluded={},rows=[],attempted=new Set(seen);
  const stats=Object.fromEntries(lanes.map(l=>[l.name,{received:0,checked:0,matched:0}]));
  function reject(k){excluded[k]=(excluded[k]||0)+1;return null;}
  const search=Promise.allSettled(lanes.map(async l=>{
    const items=await attempt(retry=>find(day,focus,l,retry));
    return items.slice(0,l.limit);
  }));
  const urls=await links(read,seen,errors,prefer==='게시판');
  const board=await Promise.all(urls.map(async url=>{
    attempted.add(key(url));
    try{
      const doc=await read(url,{전체시한:12000,시한:8500});
      const x=boardItem(url,doc);
      if(!x)return reject(doc?.됨?'게시판 본문 형식':'접속 또는 판독 실패');
      const lane=stats[x.lane];
      lane.received++;lane.checked++;
      return await validateLead(x,day,index,async()=>doc,reject,true);
    }catch{return reject('접속 또는 판독 실패');}
  }));
  const valid=board.filter(Boolean);
  if(valid.length){
    let selected;
    try{
      const facts=valid.map(({tags,flags,deadline},n)=>({n,tags,flags,기한:!!deadline}));
      selected=await attempt(()=>choose(facts));
    }catch{selected=[];errors.push('그록 게시판 검토 미완료');}
    for(const [n,c] of valid.entries()){
      const answer=selected.find(x=>x?.n===n&&inputs(x));
      if(!answer||comparePlan({url:c.url,idea:answer.edge},index))reject('그록 선정 보류 또는 기획 중복');
      else rows.push({...c,...hypothesis(answer)});
    }
  }
  const results=await search;
  if(!rows.length&&results.every(r=>r.status==='rejected'))throw Error('그록 조사 미완료');
  const queues=lanes.map(({name,limit},i)=>{
    const r=results[i],lane=stats[name];
    if(r.status==='rejected'){errors.push(name+' 조사 미완료');return [];}
    const items=r.value.slice(0,limit-lane.received);
    lane.received+=items.length;
    return items.map(x=>({...x,lane:name}));
  });
  let checked=urls.length;
  // 게시판에서 대조한 대행사 건도 포함한다. 중복과 입력 탈락은 대조 횟수를 쓰지 않는다.
  const preferred=prefer==='공식';
  const rotation=preferred?[1,0,1,0,1,2,1,0,0,2]:[0,1,0,1,0,2,0,1,0,2];
  let cursor=0;
  while(queues.some(q=>q.length)){
      const reserve=Math.max(0,(preferred?4:3)-stats.대행사.checked);
      const i=queues[1].length&&reserve>0&&10-checked<=reserve?1:rotation[cursor++%rotation.length];
      const x=queues[i].shift();
      if(!x)continue;
      const url=publicUrl(x.url);
      if(!url){reject('공개 원문 주소 확인');continue;}
      if(attempted.has(key(url))){reject('기존 원문 중복');continue;}
      if(checked>=10){reject('원문 대조 한도');continue;}
      try{
        const c=await validateLead(x,day,index,async(u,opts)=>{
          attempted.add(key(u));checked++;stats[x.lane].checked++;
          return read(u,opts);
        },reject);
        if(c)rows.push(c);
      }catch{reject('접속 또는 판독 실패');}
  }
  for(const c of rows)stats[c.lane].matched++;
  rows.sort((a,b)=>Number(!!b.deadline)-Number(!!a.deadline)||(b.priority??-10)-(a.priority??-10));
  const received=rows.length+Object.values(excluded).reduce((n,v)=>n+v,0);
  const unknown=checked-Object.values(stats).reduce((n,s)=>n+s.checked,0);
  if(unknown)stats.게시판미확인={received:unknown,checked:unknown,matched:0};
  const result={day,rows,excluded,received,checked,stats,errors};
  save(file,JSON.stringify(result)+'\n');
  return result;
}
