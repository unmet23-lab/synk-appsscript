// 기존 시장 조사 결과와 해외 보고서를 재사용한다. 사용자 원문이 빠진 날에만 공개 검색을 한 번 보완한다.
import fs from 'node:fs';
import path from 'node:path';
import grok from '../lib/그록호출.js';
import {yesterday,direction} from './전환.mjs';
import {safety} from './역할.mjs';
import {verify,publicUrl,key} from './선별.mjs';
import {offset} from './인계자료.mjs';
import {readJson} from './성과.mjs';

const forums=new Map(Object.entries({
  'community.make.com':'Make','community.n8n.io':'n8n','community.zapier.com':'Zapier',
  'community.airtable.com':'Airtable','community.monday.com':'monday','community.atlassian.com':'Atlassian',
  'community.hubspot.com':'HubSpot','community.powerplatform.com':'Power Automate',
  'community.adobe.com':'Adobe','community.asana.com':'Asana','forum.bubble.io':'Bubble',
  'community.smartsheet.com':'Smartsheet','community.intuit.com':'QuickBooks','quickbooks.intuit.com':'QuickBooks'
}));
const categories={
  '전환 의향':/looking for (?:an? )?alternative|switch(?:ing)? (?:away )?from|migrat(?:e|ing) (?:away )?from|대체할|옮기고 싶|갈아타/i,
  '내보내기':/export|download|extract|내보내|다운로드/i,
  '대량 처리':/bulk|batch|one at a time|one by one|일괄|한 번에/i,
  '중복 처리':/duplica|twice|중복/i,'과금과 한도':/pricing|credits|quota|billing|요금|한도/i,
  '자료 연결':/sync|integrat|import|연동|동기화/i,'오류 복구':/retry|recover|restart|rollback|복구|재시도/i,
  '권한 관리':/permission|access|sharing|권한|공유/i,'반복 작업':/manually|every time|repetitive|수작업|반복/i
};
const examples={
  '전환 의향':'같은 업무를 옮길 때 누락되는 자료와 다시 설정해야 하는 단계 수',
  '내보내기':'가상 견적 세 건을 한 번에 내려받을 때 걸리는 단계',
  '대량 처리':'가상 문의 열 건에 똑같은 조작을 반복하는 횟수',
  '중복 처리':'같은 가상 의뢰를 다시 읽었을 때 생기는 중복 건수',
  '과금과 한도':'가상 업무 한 건을 끝낼 때 필요한 호출과 비용 표시',
  '자료 연결':'가상 표를 옮길 때 다시 입력해야 하는 칸 수',
  '오류 복구':'중간에 멈춘 작업에서 다시 처리할 행 수',
  '권한 관리':'한 항목만 공유했을 때 다른 문서가 가려지는지',
  '반복 작업':'매일 같은 자료를 만들 때 사람이 직접 하는 단계 수'
};
export function complaint(c){
  const url=publicUrl(c?.url),e=c?.evidence;
  if(!url||typeof e!=='string'||e.length<12||e.length>90||/[@<>]|https?:|[\r\n]|\d{7,}/.test(e))return null;
  const u=new URL(url),product=forums.get(u.hostname);
  if(!product||u.pathname.length<9||!/\d/.test(u.pathname)||/\/(?:profile|users?|search|author|people)\//i.test(u.pathname))return null;
  const switching=categories['전환 의향'].test(e);
  if(switching){
    const lower=e.toLowerCase(),brand=product.toLowerCase();
    const from=lower.match(/(?:(?:switch(?:ing)?|migrat(?:e|ing))\s+(?:away\s+)?from|alternative to)\s+(?:using\s+)?([a-z0-9.-]+(?: automate)?)/)?.[1]?.replace(/\.$/,'');
    const known=[...forums.values()].map(x=>x.toLowerCase());
    if(from&&known.includes(from.replace(/\.com$/,''))&&from.replace(/\.com$/,'')!==brand)return null;
  }
  const negative=switching||/can['’]?t|cannot|not able|unable|doesn['’]?t|not work|no (?:option|way)|only|issue|problem|fail|error|manually|every time|difficult|frustrat|wish|have to|need to|불편|오류|실패|안 됩|수 없/i.test(e);
  if(!negative&&!/(?:check(?:ing)? for|remove|prevent|avoid|creates?|created) duplicate|duplicate (?:rows|data|records)|export all|bulk update/i.test(e))return null;
  const topic=switching?'전환 의향':Object.keys(categories).find(k=>categories[k].test(e));
  if(!topic)return null;
  u.search='';
  const canonical=u.hostname+u.pathname.replace(/(\/t\/[^/]+\/\d+)\/\d+\/?$/,'$1').replace(/\/$/,'');
  return {id:key(canonical),url,product,topic,negative,quoteHash:key(e.toLowerCase().replace(/\s+/g,''))};
}
export async function seek(focus){
  const prompt=[safety,'Keep the same research scope. Prioritize the following hypothesis only if relevant: '+focus,'Prefer first-person requests for an alternative, migration or switching after a price increase, discontinued feature or quota change. A vendor announcement alone is not churn. Find public user complaints about manual work, duplicate records, bulk processing or export in Make or n8n. Use only public threads under community.make.com/t/ or community.n8n.io/t/. Search for two independent threads on one problem. Choose a quote that explicitly mentions switching, difficulty OR an unwanted duplicate in a user post. Only use visible text. Do not infer dates or invent URLs.',
    'Return one JSON object {"items":[{"url":"https URL","evidence":"verbatim substring from user post, 20-85 chars"}]}. Up to 4 threads. Include the problem and the operation in the quote. No names or contact details. Return an empty array if unavailable.'].join('\n');
  const r=await grok.부르기({프롬프트:prompt,웹:true,노력:'low',턴:12,시간초:175});
  const v=r.구조답??grok.마지막JSON(r.글);
  if(!Array.isArray(v?.items))throw Error('시장 조사 형식');
  return v.items.slice(0,4);
}
export async function verifiedComplaints(rows,read){
  const out=[];
  for(const x of rows.slice(0,4)){
    const row=complaint(x);
    if(!row||out.some(v=>v.id===row.id||v.quoteHash===row.quoteHash))continue;
    try{
      const get=read??(await import('../lib/공개쪽읽기.js')).default.읽기;
      if(await verify({...x,url:row.url},async url=>{
        const page=await get(url,{전체시한:10500,시한:8000,최대넘김:1});
        return publicUrl(page?.끝주소)===url?page:null;
      })==='근거 일치')out.push(row);
    }catch{}
  }
  return out;
}

const load=(file,def)=>{try{return readJson(file);}catch{return def;}};
const webFile=(root,day)=>path.join(root,day,'결과.json');
const daily=(dir,day)=>path.join(dir,'경쟁제품',day+'.json');
export async function market({root,dir,day,save,find=seek,read,readOnly=false}){
  const file=daily(dir,day),web=load(webFile(root,day),null);
  const prior=load(file,null);
  if(prior?.day===day&&Array.isArray(prior.rows)&&prior.complete)return prior;
  if(readOnly)return {day,rows:[],complete:false,extra:false};
  const source=web?.run==='daily'&&web.day===day?web.cards.filter(c=>c.desk==='market'&&c.status==='근거 일치'):[];
  let rows=source.map(complaint).filter(Boolean),complete=true,extra=false;
  if(!rows.length){
    if(!web||web.run!=='daily'||web.day!==day||!Number.isInteger(web.received?.market))return {day,rows:[],complete:false,extra:false};
    extra=true;
    try{rows=await verifiedComplaints(await find(direction(yesterday(dir,offset(day,1)))),read);}catch{complete=false;}
  }
  const data={day,rows,complete,extra};
  fs.mkdirSync(path.dirname(file),{recursive:true});
  save(file,JSON.stringify(data)+'\n');
  return data;
}

export function trends({dir,day}){
  const by=new Map(),seen=new Set(),records=[];
  let days=0,recentDays=0;
  for(let i=29;i>=0;i--){
    const d=offset(day,i),x=load(daily(dir,d),null);
    if(!x?.complete||x.day!==d||!Array.isArray(x.rows))continue;
    days++;if(i<14)recentDays++;
    for(const r of x.rows){
      if(!Object.hasOwn(categories,r.topic)||!publicUrl(r.url)||forums.get(new URL(r.url).hostname)!==r.product||!r.id||!r.quoteHash||
          seen.has(r.id)||seen.has(r.quoteHash))continue;
      seen.add(r.id);seen.add(r.quoteHash);
      const k=r.product+' '+r.topic,entry=by.get(k)??{제품:r.product,불편:r.topic,최근7일:0,직전7일:0,출처30일:0,불편명시:0};
      if(i<7)entry.최근7일++;else if(i<14)entry.직전7일++;
      entry.출처30일++;if(r.negative)entry.불편명시++;by.set(k,entry);records.push({...r,observed:d});
    }
  }
  const themes=[...by.values()].sort((a,b)=>b.출처30일-a.출처30일||b.최근7일-a.최근7일).slice(0,6);
  return {summary:{조사일수:days,비교가능:recentDays===14,불편별:themes},lines:[
    '## 경쟁 제품의 사용 질문과 불편','',
    '최근 30일 중 조사 기록 '+days+'일. 처음 발견한 날을 기준으로 같은 글과 인용은 한 번만 셉니다.',
    ...(!themes.length?['현재 원문과 대조한 이용자 불편이 없습니다. 공식 안내만으로 불만을 추정하지 않습니다.']:[]),
    ...themes.flatMap(t=>['','**'+t.제품+' '+t.불편+'**  '+t.출처30일+'개 글에서 관련 표현을 확인했습니다. 문제나 제약으로 보이는 표현은 '+t.불편명시+'건입니다. 최근 7일 첫 발견 '+t.최근7일+'개, 직전 7일 '+t.직전7일+'개.',
      '솔리오에서 확인할 가설  '+examples[t.불편]+'.',
      ...records.filter(r=>r.topic===t.불편&&r.product===t.제품).slice(-3).map(r=>'- '+r.observed+' <'+r.url+'>')]),'']};
}
