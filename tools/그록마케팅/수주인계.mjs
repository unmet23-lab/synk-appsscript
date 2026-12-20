import fs from 'node:fs';
import path from 'node:path';
import {key,publicUrl} from './선별.mjs';
import {fit,collaboration} from './협업.mjs';
import {followSales,searchFocus,agencyPreference,remember,margins} from './영업후속.mjs';
import {isBoard} from './영상게시판.mjs';
import {budget,loadBook,combine,hourOf,focusCount} from './속보장부.mjs';
import {scout,huntFile} from './발주탐색.mjs';
import {verifyOne,fileOf,citations} from './발주대조.mjs';
import {pipeline} from './기회분석.mjs';
import {salesPage,pricing} from './제안시연.mjs';

function matched(rows,day,ranked){
  return rows.filter(x=>x.deadline>day&&!ranked.some(r=>r.id===x.id)).map(c=>({
    id:c.id,day,videoRequest:!!c.lane,priority:c.priority,fit:fit({...c,signal:c.evidence,product:'PULSE'},day),
    row:{구분:'lead',제품:'PULSE',상태:'조건 확인',마감까지:(Date.parse(c.deadline)-Date.parse(day))/86400000}
  }));
}
export function readBatch(dir,day,original=false){
  const current=huntFile(dir,day);
  const f=fs.existsSync(current)?current:path.join(dir,day+'.발주탐색.json');
  const live=original?null:loadBook(dir,day);
  if(!fs.existsSync(f))return combine(null,live);
  const batch=JSON.parse(fs.readFileSync(f,'utf8'));
  if(batch.day!==day||!Array.isArray(batch.rows)||batch.rows.some(x=>!publicUrl(x.url)||key(x.url)!==x.id))throw Error('탐색 일자 확인');
  return combine(batch,live);
}
export function addOffers(dir,day,ranked){
  const batch=readBatch(dir,day);
  return batch?[...ranked,...matched(batch.rows,day,ranked)]:ranked;
}

export async function salesDesk({repo,dir,root,day,ranked,index,trials,missing,save,readOnly,now,find,read,check}){
  const events=trials.events;
  let flow=pipeline({repo,dir,root,day,events});
  const errors=[];
  let book={},fault=false;
  try{book=remember(dir,flow,events,day);}catch{fault=true;errors.push('진행 중인 영업 장부 확인 필요');}
  const history=margins(followSales(flow,events,day,now),book);
  let focus=searchFocus(flow,history);
  const yesterday=new Date(Date.parse(day)-86400000).toISOString().slice(0,10);
  try{
    const prev=readBatch(dir,yesterday)?.excluded;
    if(prev?.['원문 주소와 인용']||prev?.['연속 인용']||prev?.['접속 또는 판독 실패'])focus+=' 전날 원문 대조가 어려웠으므로 로그인 없이 열리는 발주처 본문에서 연속 문장을 고른다.';
    if(prev?.['발주나 변화 근거']||prev?.['기존 원문 중복'])focus+=' 전날과 다른 업종에서 실제 변화가 발표된 새 원문을 우선한다.';
    if(prev?.['접수 제한과 채용'])focus+=' 기업 채용은 제외하되 대행사의 외주와 제작 공지, 협력사 의뢰를 함께 찾는다.';
  }catch{errors.push('전날 조사 제외 사유 확인 필요');}
  let batch=null;
  try{
    batch=readBatch(dir,day,true);
    if((!batch||!batch.stats&&!batch.rows.length)&&!readOnly&&!missing){
      const account=budget(dir,day,save);
      const remaining=Math.max(0,(hourOf(now??Date.now())<18?7:10)-account.spent()+focusCount(account.book));
      batch=await scout({day,dir,index,save,focus,remaining,debit:account.debit,prefer:agencyPreference(history).channel,find,read,seen:new Set([...account.book.charges.map(x=>x.id),...Object.keys(account.book.changes),...flow.sources.keys(),...flow.references.keys(),...flow.references.values(),...ranked.map(x=>x.id)])});
      if(batch.rows.length)flow=pipeline({repo,dir,root,day,events});
    }
    batch=combine(batch,loadBook(dir,day));
  }catch{batch=null;errors.push('그록의 추가 원문 조사 미완료');}
  if(batch?.errors)errors.push(...batch.errors);
  const rows=batch?.rows||[];
  const list=[...ranked,...matched(rows,day,ranked)];
  const review=()=>collaboration({day,ranked:list,flow,trials,dir,missing});
  let joint=review();
  // 게시판의 어떤 부분도 GPT 원문 인용 경로에 넘기지 않는다. 같은 주소가 기존 경로로 들어와도 적용한다.
  const job=joint.order.need.find(x=>!isBoard(x.url));
  if(!readOnly&&!joint.order.held&&!joint.order.shortlist.length&&job){
    try{
      await verifyOne({dir,day,job,stamp:joint.form[job.id].stamp,save,read,check});
      joint=review();
      if(!fs.existsSync(fileOf(dir,day)))errors.push('공개 원문 자동 대조 미완료');
    }catch{errors.push('GPT 원문과 자격 대조 미완료');}
  }
  if(!fault)remember(dir,flow,events,day);
  const follow=margins(followSales(flow,events,day,now),book);
  const top=joint.order.shortlist[0],need=joint.order.need[0];
  const waiting=rows.find(x=>!x.deadline&&!x.flags&&!events.some(e=>e.id===x.id));
  const chosen=joint.order.held?null:top||need||waiting;
  const source=rows.find(x=>x.id===chosen?.id);
  const record=joint.reviews?.find(x=>x.id===chosen?.id);
  const product=list.find(x=>x.id===chosen?.id)?.row.제품||'PULSE';
  const status=top?'제안 준비 검토':need?'근거 보완':'발주 전 관찰';
  const pick=chosen?{id:chosen.id,url:chosen.url,status,product,days:chosen.days,
    signal:source?.signal||record?.signal||'기존 경로',notes:chosen.notes||[],sample:source?.flags?source.edge:record?.sample,
    source,model:record?.model,stamp:record?.stamp}:null;
  if(!fault&&!readOnly){
    try{remember(dir,flow,events,day,save,pick);}catch{errors.push('진행 중인 영업 기록 저장 미완료');}
  }
  let quotes={};
  try{if(!isBoard(pick?.url))quotes=citations(dir,day,pick);}catch{errors.push('당일 인용 확인 필요');}
  const stages={};
  for(const r of follow.rows)stages[r.stage]=(stages[r.stage]||0)+1;
  const brief={조사방향:focus,후속:stages,성과:follow.metrics,영상경로14일:follow.video,조사수신:batch?.received??null,원문일치:rows.length,
    대상:pick?{단계:status,제품:product,신호:pick.signal,마감일수:pick.days??null,보완:pick.notes,시연:source?.flags?source.tags.join(', '):pick.sample}:null};
  return {flow,joint,desk:{day,pick,follow,brief,errors,quotes,excluded:batch?.excluded,stats:batch?.stats,observed:batch?.observed,checked:batch?.checked,
    inquiries:rows.filter(c=>c.flags&&!events.some(e=>e.id===c.id)),ready:joint.order.shortlist.length},list};
}

const clean=x=>String(x).replace(/[\r\n<>\[\]#_*|`]/g,' ').replace(/https?:\S+|www\.\S+/gi,'').slice(0,230);
export function deskLines(d){
  if(!d)return [];
  const {pick:p,follow,brief}=d;
  return ['## 그록의 수주 전략','',...d.errors,
    brief.조사수신==null?'추가 조사 미확인':'추가 조사 '+brief.조사수신+'건 중 원문과 대조한 신호 '+brief.원문일치+'건',
    p?p.status+'  '+p.id+'  '+p.signal:'오늘 새로 준비할 대상은 없습니다.',
    brief.조사방향,'[수주 검토와 후속 확인](./'+d.day+'.수주전략.md)',
    '회신 기록을 다시 볼 대상 '+follow.rows.filter(x=>x.due).length+'건',''];
}
export function saveDesk(dir,d,result,save){
  if(!d)return;
  const {pick:p,day,follow}=d;
  const out=['# '+day+' 수주 준비와 후속 검토','',d.brief.조사방향,...d.errors,''];
  if(d.observed)out.push('[반복 의뢰 기록과 예상 작업비](./'+day+'.발주관찰.md)','');
  if(d.brief.조사수신!=null){
    out.push('추가 조사 '+d.brief.조사수신+'건, 원문 확인 '+d.brief.원문일치+'건.');
    if(d.stats){
      out.push('상세 원문 대조 '+d.checked+'곳, 기한이 있는 영상 의뢰 '+d.inquiries.filter(x=>x.deadline).length+'건, 전체 경로에서 제안 검토 조건을 충족한 의뢰 '+d.ready+'건.');
      for(const [k,v] of Object.entries(d.stats))out.push('- '+k+' 탐색 '+v.received+'건 중 원문 대조 '+v.checked+'건, 일치 '+v.matched+'건');
      for(const c of d.inquiries){
        out.push('',c.id+'  <'+c.url+'>',clean(c.evidence),
          (c.deadline?'지원 마감 '+c.deadline:'수시 접수 여부 확인 필요')+(isBoard(c.url)?'':' / '+c.tags.join(', ')),
          '원문 검토 항목  '+(c.flags.join(', ')||'예산과 원가 대조')+' / 최종 판단은 검토 근거를 따릅니다.');
        if(c.edge&&c.question)out.push('납품 방법 가설  '+clean(c.edge),'첫 확인 질문  '+clean(c.question));
      }
      out.push('','### 이번 탐색에서 제외한 이유','');
    }
    for(const [k,n] of Object.entries(d.excluded||{}))out.push('- '+clean(k)+' '+Number(n)+'건');
  }
  if(p){
    out.push('## '+p.status+' / '+p.product,'',p.id+'  <'+p.url+'>',p.signal+(p.days?' / 접수 마감까지 '+p.days+'일':''),'');
    if(p.source)out.push((isBoard(p.url)?'PC가 확인한 작업 분류  ':'원문에서 확인한 표현  ')+clean(p.source.evidence),'');
    if(p.source?.flags)out.push('검토 근거 식별값  '+p.stamp+'  기준일 '+day,'');
    if(p.notes.length)out.push('확인이 필요한 항목  '+p.notes.join(', '),'');
    const labels={original:'발주처',eligible:'참여 조건',application:'제출 기한',budget:'예산',delivery:'납품물',permission:'AI 허용'};
    if(Object.keys(d.quotes||{}).length)out.push('GPT가 본문과 대조한 인용입니다. 자격과 승인 여부는 따로 확인합니다.',
      ...Object.entries(d.quotes).map(([k,v])=>'- '+labels[k]+'  '+clean(v)),'');
    const strategy=p.source?.flags?{구매이유:p.source.reason,차별점:p.source.edge,첫질문:p.source.question,...(result?.sales?.후속전략?{후속전략:result.sales.후속전략}:{})}:result?.sales??(p.source?{구매이유:p.source.reason,차별점:p.source.edge,첫질문:p.source.question}:null);
    out.push('### 그록의 가설','');
    if(strategy)for(const [k,x] of Object.entries(strategy))out.push('- '+k+'  '+clean(x));
    else out.push('그록의 답변이 없어 구매 이유는 미확인입니다.');
    out.push('','### 납품과 견적 검토','',p.sample||'구체적인 납품 범위부터 확인합니다.');
    const v=p.model;
    out.push(v?'예상 매출 '+(v.cost+v.contribution)+' '+v.currency+', 작업 '+v.minutes+'분, 직접 원가 '+v.cost+', 예상 잔액 '+v.contribution+'. 실제 수익은 미확인입니다.':'작업 시간이나 원가 자료가 부족해 이익 산정을 보류했습니다.');
    if(p.product==='PULSE'&&(!p.source?.flags||p.source.tags.includes('숏폼'))){
      const prices=pricing();
      if(prices.length){
        out.push('기준 상품  '+prices.map(x=>x.seconds+'초 '+x.값.toLocaleString('ko-KR')+'원').join(', ')+'. 실제 의뢰의 견적은 범위를 확인한 뒤 정합니다.');
        save(path.join(dir,day+'.제안시연.html'),salesPage(p,prices,strategy));
        out.push('[15초 구성과 납품 조건 비교](./'+day+'.제안시연.html)');
      }else out.push('기준 가격표 미확인. 견적과 시연 보류.');
    }
    out.push('','GPT가 자격과 납품 근거를 확인하고 Gemini가 대외 문안을 작성한 뒤 Claude가 독립 검수합니다. 이 자료는 내부용이며 발송과 제출은 별도 승인이 필요합니다.');
  }else out.push('새로 제안을 준비할 후보가 없습니다. 기존 건의 후속 상태만 확인합니다.');
  out.push('','## 최근 14일에 처음 확인한 영상 의뢰','');
  const channels=Object.entries(follow.video||{});
  if(!channels.length)out.push('해당 기간에 확인한 영상 의뢰가 없습니다.');
  for(const [name,v] of channels){
    out.push('- '+name+'  '+Object.entries(v).map(([stage,n])=>stage+' '+n+'건').join(', '));
  }
  out.push('일반에는 발주자 유형이 미확인인 의뢰도 포함합니다. 견적은 실제 전달한 건이며 계약과 입금은 별도 확인 기록만 셉니다.');
  out.push('','## 확인된 영업 기록','');
  if(!follow.rows.length)out.push('연결된 영업 기록이 없습니다.');
  for(const x of follow.rows)out.push('- '+x.id+'  '+x.at+' '+x.stage+(x.reason?' ('+x.reason+')':'')+'  '+x.action);
  for(const [lane,v] of Object.entries(follow.metrics))if(v.견적||v.계약)out.push('- '+lane+'  견적 '+v.견적+'건, 계약 '+v.계약+'건, 견적 후 계약률 '+(v.견적후계약률==null?'미확인':v.견적후계약률+'%'));
  out.push('','회신 기록이 없을 때는 수신함 대조가 먼저입니다. 자동 연락은 하지 않습니다.','');
  save(path.join(dir,day+'.수주전략.md'),out.join('\n'));
}
