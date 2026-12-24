// 사내 검토용. 알림 여부와 무관하게 보관한 원문 판정과 증빙을 매번 다시 연결한다.
import fs from 'node:fs';
import os from 'node:os';
import {directRows,directMemo,readDirect} from './직접광고주.mjs';
import {combine,loadBook,liveFile} from './속보장부.mjs';
import {salesRank,monthlyNote} from './월간손익.mjs';
import {buyerReport} from './발주처이력.mjs';
import {checks} from './영업후속.mjs';
import {partners,plan,realized,balanceOf} from './대행사거래.mjs';
import {opportunity} from './맞춤준비.mjs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import locks from '../lib/backup-primitives.cjs';
import radar from '../레이더후속처리.js';
import {key,publicUrl,seoul,DAY} from './선별.mjs';
import {fit,review} from './협업.mjs';
import {readJson,eventTime,feedback,rejection} from './성과.mjs';

const {join}=path;
const dated=d=>typeof d==='string'&&/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().startsWith(d);
const list=d=>fs.existsSync(d)?fs.readdirSync(d).sort():[];
const stamp=ms=>new Date(ms+9*3600000).toISOString().slice(0,19).replace('T',' ');
const clean=x=>String(x??'').replace(/[\r\n<>#*|\[\]`]/g,' ').replace(/https?:\S+|\S+@\S+/gi,'').slice(0,160);
const digest=s=>createHash('sha256').update(s).digest('hex');
const current=(file,otherwise)=>fs.existsSync(file)?readJson(file):otherwise;
function write(file,body){
  const tmp=file+'.'+randomUUID()+'.tmp';
  fs.writeFileSync(tmp,body,{flag:'wx',mode:0o600});
  fs.renameSync(tmp,file);
}
function fileHash(file){
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||!stat.size||stat.size>32*1024*1024)throw Error('파일 크기와 형식 확인');
  return digest(fs.readFileSync(file));
}
// 확장자만 바꾼 초안은 받지 않는다. 접수 번호와 제출처 일치는 등록자가 원본에서 대조한다.
function proofFile(file){
  const hash=fileHash(file),bytes=fs.readFileSync(file);
  const ext=path.extname(file).toLowerCase();
  const magic={'.png':'89504e470d0a1a0a','.pdf':'255044462d','.jpg':'ffd8ff','.jpeg':'ffd8ff','.webp':'52494646'};
  if(!magic[ext]||!bytes.subarray(0,8).toString('hex').startsWith(magic[ext])||
     ext==='.webp'&&bytes.toString('ascii',8,12)!=='WEBP')throw Error('접수증 파일 확인');
  return hash;
}
const groups={brief:'발주 조건 확인',rolling:'수시 모집',signal:'출시와 홍보',staff:'채용',other:'조사와 제휴',hold:'조건 보류'};
const unpaid=/무급|무료\s*(?:테스트|제작|시안)|수익\s*배분만|성과급만|\bunpaid\b|revenue share only|commission only/i;
function classify(c,type,day){
  const overseas=type==='해외영상';
  const f=fit(type==='영상의뢰'?{...c,product:'PULSE',signal:c.evidence}:c,day,overseas);
  const text=[c.title,c.evidence,c.summary,c.eligibility,c.signal,...(c.facts||[]).flatMap(v=>[v.value,v.quote])].join(' ');
  const flags=Array.isArray(c.flags)?c.flags:[];
  const issue=[...f.issues];
  let kind='other';
  if(type==='해외기업'||c.desk==='promo'||c.lane==='관찰')kind='signal';
  else if(issue.includes('인력 채용 조건')||/풀타임|정규직|직원\s*채용|상근직|\bfull[ -]?time\b/i.test(text))kind='staff';
  else if(unpaid.test(text)){kind='hold';issue.push('고정 대가 확인 필요');}
  else if(type==='영상의뢰'&&c.signal==='수시 접수 확인 필요'&&c.deadline===''&&Array.isArray(c.flags))kind='rolling';
  else if(overseas){
    const verified=['마감','조건','예산'].every(name=>{
      const facts=(c.facts||[]).filter(v=>v.name===name),v=facts[0];
      return facts.length===1&&v.value?.trim()&&v.quote?.trim()&&publicUrl(v.sourceUrl)&&(name!=='마감'||c.deadline===v.value);
    });
    if(!verified||!f.project||!radar.브리프유효(c,{오늘:day}))issue.push('외주 조건과 원문 대조 필요');
    kind=issue.length?'hold':'brief';
  }else if((type==='영상의뢰'&&dated(c.deadline))||(c.desk==='lead'&&c.watch===false&&!c.plan)){
    kind=issue.length?'hold':'brief';
  }
  if(kind==='brief'&&!dated(c.deadline)){kind='hold';issue.push('마감 확인 필요');}
  return {kind,f,issue,flags};
}

// 최초 발견일은 보존하고 최신 판정이 이전 조건과 달라지면 검수와 승인을 승계하지 않는다.
function negotiation(r,id,d,first){
  const a=r.rate;
  if(!Number.isSafeInteger(a.cost)||a.cost<=0||!Number.isFinite(a.low)||a.low<=0||a.low>a.cost||
     !Number.isFinite(a.hours)||!Number.isInteger(a.changes)||a.ask!==Math.ceil(a.cost/7000)*10000)return;
  const guide='하한 '+a.low.toLocaleString('ko-KR')+'원, 예상 원가 '+a.cost.toLocaleString('ko-KR')+
    '원. '+a.hours+'시간과 수정 '+a.changes+'회 기준 잔액 30%를 남기려면 '+a.ask/10000+'만 원 이상. 원본 분량, 수정 범위와 접수 가능 시간부터 확인';
  return {id,url:r.url,type:'영상의뢰',kind:'hold',date:d,first:first||d,deadline:r.deadline,
    priority:0,flags:[],tags:[],issue:[guide],negotiable:true,f:{stamp:r.stamp}};
}
function collect({repo,root,dir},day,events,newId){
  const applied=new Set(events.filter(e=>e.stage==='협업지원').map(e=>e.id));
  if(newId)applied.add(newId);
  const folder=join(repo,'.tmp','레이더'),byId=new Map();
  const put=(c,type,date,draft)=>{
    const url=publicUrl(c.url)||publicUrl(c.officialUrl);
    if(!url||c.id&&c.id!==key(url))return;
    const id=key(url),prev=byId.get(id);
    if(type==='해외기업'&&prev&&prev.type!=='해외기업')return;
    if(prev?.type==='영상의뢰'&&type!=='영상의뢰')return;
    const {kind,f,issue,flags}=classify(c,type,day);
    const row={id,url,type,kind,date,agency:c.lane==='대행사',estimate:c.estimate,sample:c.sample,priority:c.priority||0,first:prev?.first||date,deadline:dated(c.deadline)?c.deadline:'',
      f,issue,flags,edge:clean(c.edge||c.idea||c.title),question:clean(c.question),tags:(c.tags||[]).map(clean),
      draft:draft||prev?.draft,product:clean(c.product||'PULSE')};
    byId.set(id,row);
  };
  const dates=[...new Set([...list(root),...list(folder),...list(dir).filter(x=>/^\d{4}-\d\d-\d\d\.(영상의뢰|발주탐색|외주속보|발주관찰)\.json$/.test(x)).map(x=>x.slice(0,10))])].filter(x=>dated(x)&&x<=day).sort();
  for(const d of dates){
    for(const file of list(join(folder,d)).filter(x=>/^서버_(pulse-briefs|shift-b2b-leads)-grok-.*\.json$/.test(x))){
      const r=readJson(join(folder,d,file));
      if(r.schema!=='synk-collect-radar/v1'||!['grok','muse'].includes(r.finder)||!Array.isArray(r.answer?.cards))continue;
      const video=r.job==='pulse-briefs-grok';
      if(!video&&r.job!=='shift-b2b-leads-grok')continue;
      const pathDir=join(folder,video?'제안초안':'해외리드초안',d),files=list(pathDir);
      for(const c of r.answer.cards){
        const h=(video?radar.브리프키:radar.리드키)(c);
        const match=files.filter(x=>h&&x.endsWith('-'+h.slice(0,6)+'.md'));
        put(c,video?'해외영상':'해외기업',d,match.length===1?join(pathDir,match[0]):null);
      }
    }
    const web=current(join(root,d,'결과.json'),null);
    if(web?.day===d&&web.run==='daily')for(const c of web.cards){
      if(c.status==='근거 일치'&&!c.older&&c.desk!=='market'&&c.id===key(publicUrl(c.url)))put(c,'웹봇',d);
    }
    const live=loadBook(dir,d);
    // 발송 이력은 모집 기한이 지난 뒤에도 회신 확인을 위해 유지한다.
    for(const [id,item] of byId){
      if(!item.negotiable)continue;
      const listing=live?.list?.[id];
      if(listing&&(listing.closed||listing.stamp!==item.f.stamp||listing.due&&listing.due!==item.deadline)){
        byId.set(id,{...item,negotiable:false,issue:['목록 변경 또는 마감. 원문 재확인']});
      }
    }
    {
      const daily=current(join(dir,d+'.발주관찰.json'),null);
      if(daily?.day===d)for(const r of daily.records||[]){
        if(r?.status!=='손익 보류'||!r.rate?.ask||!r.stamp||!r.url||publicUrl(r.url)!==r.url||!dated(r.deadline)||r.deadline<d)continue;
        const id=key(r.url);
        if(live?.changes?.[id]||live?.list[id]?.closed||(live?.list[id]&&live.list[id].stamp!==r.stamp))continue;
        const item=negotiation(r,id,d,byId.get(id)?.first);
        if(item)byId.set(id,item);
      }
    }
    const v=combine(current(join(dir,d+'.영상의뢰.json'),null)??current(join(dir,d+'.발주탐색.json'),null),live);
    if(applied.size){
      const daily=current(join(dir,d+'.발주관찰.json'),null);
      const records=[...Object.values(live?.changes||{}).map(x=>x.record),...(daily?.day===d?daily.records||[]:[])];
      for(const r of records){
        if(!r?.url||!(r.status==='협업 후보'||r.status==='마감'&&r.rate?.grade==='예정 단가 확인')||r.url!==publicUrl(r.url))continue;
        const id=key(r.url);
        if(byId.has(id)||!applied.has(id))continue;
        byId.set(id,{id,url:r.url,type:'편집 협업',date:d,first:d,deadline:r.deadline,kind:'hold',priority:0,
          flags:[],tags:[],issue:['협업 후보'],f:{stamp:r.stamp}});
      }
    }
    for(const [id,value] of Object.entries(live?.changes||{})){
      const r=value.record;
      if(value.row)continue;
      // 보류 건은 마감 안내만 제공한다. 기존 제출, 보류와 회신 상태가 더 우선이다.
      const a=r?.rate;
      if(r?.status==='손익 보류'&&r.url===value.url&&dated(r.deadline)&&r.deadline>=d&&
         a?.ask&&Number.isSafeInteger(a.cost)&&a.cost>0&&a.low>0&&a.low<=a.cost&&a.ask===Math.ceil(a.cost/7000)*10000&&
         !live.list[id]?.closed&&r.stamp&&r.stamp===live.list[id]?.stamp&&(!live.list[id].due||live.list[id].due===r.deadline)){
        const item=negotiation(r,id,d,byId.get(id)?.first);
        if(item)byId.set(id,item);
        continue;
      }
      if(!byId.has(id))continue;
      const old=byId.get(id);
      byId.set(id,{...old,kind:'hold',negotiable:false,issue:[r?.status==='손익 보류'?'손익 보류. 편당 하한 '+r.rate.low+'원, 예상 원가 '+r.rate.cost+'원':'모집 조건 변경 또는 마감. 새 원문 재확인']});
    }
    if(v?.day===d)for(const c of v.rows)if(c.id===key(publicUrl(c.url)))put(c,'영상의뢰',d);
  }
  for(const p of partners(current(join(dir,'발주경로.json'),null),day))if(!byId.has(p.id))byId.set(p.id,p);
  let candidates;
  try{candidates=directRows(readDirect(dir),day,events);}catch{
    if(newId)throw Error('직접 광고주 장부 확인');
    console.error('직접 광고주 장부 확인 필요. 기존 외주 목록만 갱신');
  }
  if(candidates){
    const filtered=candidates.filter(x=>!byId.has(x.id));
    if(filtered.length||fs.existsSync(join(dir,'직접광고주.json')))write(join(dir,'직접광고주.md'),directMemo(filtered,day));
    for(const x of filtered)byId.set(x.id,{id:x.id,url:x.url,type:'직접 광고주',kind:'direct',date:x.date,first:x.first,
      deadline:'',priority:0,flags:[],tags:[],issue:[],edge:x.org,live:x.live,f:{stamp:key(x.title)},product:'PULSE'});
  }
  return [...byId.values()];
}
const end=['거절','제외','계약','정기계약','입금'];
const evidenceStages=['협업지원','회신점검','모집종료','인재풀접수','추가발주','문의발송','견적요청','유료테스트','정기계약','입금'];
const advice={
  견적요청:'우선 대응. 원본 분량, 초안 희망일과 수정 횟수 확인 후 유료 한 편과 월 최소 물량을 나누어 견적 준비',
  회신:'담당자의 단가와 일정 문의부터 확인. 유료 첫 편의 범위와 납기 검토',
  유료테스트:'한 편의 유료 범위와 정산일을 확인하고 납품 후 월 물량 협의',
  계약:'납품 일정과 정산 조건 인계. 입금 별도 확인',
  정기계약:'매월 최소 편수와 단가, 갱신일 인계. 입금 별도 확인',
  입금:'입금과 납품 내역 대조'
};
const answered=['문의','회신','상담','관심','가격부담','견적요청','유료테스트'];
const sent=['제출','견적'];
function verifiedReceipt(dir,e){
  if(!e?.time||!/^[a-f0-9]{64}$/.test(e.receipt))return false;
  const folder=box(dir,e.id);
  try{return list(folder).some(name=>{
    if(!name.startsWith(e.receipt+'.'))return false;
    try{return fileHash(join(folder,name))===e.receipt;}catch{return false;}
  });}
  catch{return false;}
}
function status(item,events,state,proof,day,now,dir){
  const {id,kind,deadline,f}=item;
  const history=events.filter(e=>e.id===id&&dated(e.at)&&e.at>=item.first&&e.at<=day)
    .map(e=>({...e,ms:Date.parse(e.time??e.at+'T00:00:00+09:00')}))
    .filter(e=>Number.isFinite(e.ms)&&e.ms<=now&&seoul(e.ms)===e.at).sort((a,b)=>a.ms-b.ms);
  const closed=history.findLast(e=>end.includes(e.stage));
  const send=history.filter(e=>sent.includes(e.stage)||e.stage==='문의발송').sort((a,b)=>a.ms-b.ms||Number(!!a.receipt)-Number(!!b.receipt)).at(-1);
  const reply=history.findLast(e=>answered.includes(e.stage)&&(!send||e.ms>=send.ms));
  const receipt=verifiedReceipt(dir,send);
  const out={...item,verified:!!receipt,version:key(JSON.stringify([f.stamp,item.flags,item.tags,proof[id]??null,...(item.sample?[item.sample]:[])]))};
  const done=(step,action,n)=>({...out,step,action,n});
  if(history.some(e=>e.receipt&&(kind==='direct'||evidenceStages.includes(e.stage))&&!verifiedReceipt(dir,e)))return done('후속 증빙 확인','기록과 증빙 파일 대조. 중복 연락 금지',1);
  const repeat=history.findLast(e=>e.stage==='추가발주');
  if(repeat&&!history.some(e=>e.stage==='보류')&&(!closed||repeat.ms>closed.ms&&['입금','계약','정기계약'].includes(closed.stage)))return done('추가발주','첫 납품의 실제 손익을 반영해 월 최소 편수와 지급일 협의',1);
  if(closed)return done(closed.stage,advice[closed.stage]||'연락 종료',10);
  if(history.some(e=>e.stage==='보류'))return done('보류','사유 해소 전 연락 중지',7);
  const resume=reply&&state?.resume===reply.ms&&state?.day===day;
  if(reply&&!resume)return done(reply.stage,advice[reply.stage]||'회신 내용과 지원 가능 여부 확인',['견적요청','회신'].includes(reply.stage)?0:1);
  const application=history.findLast(e=>e.stage==='협업지원');
  const update=history.findLast(e=>e.stage==='회신점검'&&e.ms>=(send||application)?.ms);
  const schedule=(when,partner)=>{
    Object.assign(out,checks(when,update?.ms,now));
    const label=partner?'협업지원':'반응 대기',block=' 회신과 접수 상태만 확인. 중복 연락 금지';
    if(!out.week)return done('점검 완료','7일 이후 회신 없음. 거절로 집계하지 않고 새 답변을 기다립니다.',8);
    if(now>=out.week)return done('7일 경과','지원 후 7일.'+block,0);
    if(now>=out.until)return done('48시간 경과','지원 후 48시간.'+block+' 다음 점검 '+stamp(out.week),0);
    return done(label,(out.until?'48시간 '+stamp(out.until)+', ':'')+'7일 '+stamp(out.week)+'.'+block,partner?6:4);
  };
  if(!reply&&(receipt||application)&&history.some(e=>e.stage==='모집종료'&&e.ms>=(send||application).ms))
    return done('모집종료','채택 여부 미확인. 새 회신이 오면 검토',8);
  if(application&&!send&&!reply)return schedule(application.ms,true);
  if(send&&!resume){
    if(send.stage==='문의발송'){
      if(!receipt)return done('후속 증빙 확인','발송 증빙 재확인. 중복 문의 금지',1);
      out.checkAt=Math.min(send.ms+DAY,deadline?Date.parse(deadline+'T08:00:00+09:00'):Infinity);
      out.checkAt=Math.max(send.ms,out.checkAt);
      if(update?.stage==='회신점검'){
        if(deadline&&deadline<day)return done('문의 마감',stamp(update.ms)+' 회신 없음. 새 답변이 오면 검토',8);
        out.checkAt=Math.max(out.checkAt,update.ms+DAY);
      }
      return done('문의발송',(now>=out.checkAt?'지금':stamp(out.checkAt))+' 회신과 접수 상태 확인. 자동 재발송 없음',now>=out.checkAt?0:4);
    }
    if(!receipt)return done('증빙 확인','기존 제출 시각과 접수증 대조. 중복 제출 금지',1);
    return schedule(send.ms,false);
  }
  if(deadline&&deadline<day&&!(kind==='partner'&&history.some(e=>e.stage==='인재풀접수'&&e.at<=deadline)))return done('마감','기한 경과',10);
  if(kind==='direct'){
    const approved=history.some(e=>e.stage==='문의승인');
    return done(approved?'문의 승인 기록':'제품 발표',item.edge+' / '+(approved?'발송 여부 대조. 승인만으로 접수 처리하지 않음':
      item.live?'발주 미확인. 광고 제안 접수처와 기존 연락 대조':'최신 발표와 접수처 재확인'),8);
  }
  if(item.negotiable&&!history.length){
    if(Date.parse(day)-Date.parse(item.date)>=3*DAY)return done('조건 보류','협상 조건 원문 재확인',8);
    return done('가격 협상 검토',item.issue[0],4);
  }
  if(kind==='partner'){
    if(history.some(e=>e.stage==='인재풀접수'))return done('인재풀접수','프로젝트 연락 대기. 등록은 수주와 구분하고 중복 접수하지 않습니다.',6);
    if(!item.open)return done('원문 재확인','이전 모집 정보만으로 지원하지 않습니다.',8);
    return item.pool?done('인재풀 검토','개인 지원 자격과 포트폴리오 확인. 단가와 물량 미확정',5):
      done('외주 조건 확인','프로젝트별 예산, 실제 접수 상태, 보장 편수와 수정 범위 확인',3);
  }
  if(!['brief','rolling'].includes(kind))return done(groups[kind],item.issue.join(', ')||'발주 확인 전 연락 보류',8);
  const rolling=kind==='rolling';
  const f2=rolling?{...f,issues:f.issues.filter(v=>v!=='상시 등록')}:f;
  const check=review({id,fit:f2,videoRequest:item.type==='영상의뢰',row:{상태:'조건 확인'}},proof,day);
  const notes=[...check.notes];
  if(item.type==='해외영상'&&proof[id]?.original!==true)notes.push('발주처 원문 확인');
  if(rolling&&(proof[id]?.open!==true||proof[id]?.day!==day||proof[id]?.stamp!==f.stamp))notes.unshift('오늘도 접수 가능한지 확인');
  if(deadline===day&&proof[id]?.open!==true)notes.unshift('당일 접수 시각 확인');
  if(!resume&&history.some(e=>e.stage!=='문의승인'))notes.push('기존 연락 이력 확인');
  out.notes=notes;
  out.amount=check.model&&proof[id]?.revenue;
  out.currency=check.model?.currency;
  const doc=state?.file;
  if(doc){
    try{if(fileHash(doc)===state.hash)out.document=doc;}catch{/* 이동한 제안서는 다시 확인한다. */}
    if(!out.document)notes.push('제안서 변경 또는 누락');
  }
  if(notes.length)return done(rolling?'수시 모집 확인':'근거 보완',notes.join(', '),deadline&&deadline<=seoul(now+DAY)?1:3);
  if(!out.document)return done('제안 작성','제안 준비 자료로 대외 문안 작성',2);
  if(state.version!==out.version||state.day!==day||!state.checked)return done('검수 대기','최신 조건과 최종본 독립 검수',2);
  if(!state.approved)return done('승인 대기','해당 제안서와 제출처에 대한 개별 승인 확인',2);
  out.approved=join(box(dir,id),day+'-승인-'+state.hash.slice(0,12)+path.extname(doc));
  if(!fs.existsSync(out.approved))fs.copyFileSync(doc,out.approved,fs.constants.COPYFILE_EXCL);
  if(fileHash(out.approved)!==state.hash)throw Error('제출용 사본 변경 확인');
  return done('제출 대기','모집 원문의 지정 경로에서 승인본을 제출한 뒤 접수증 등록',1);
}
const box=(dir,id)=>join(dir,'수주자료',id);
function prepare(x,dir,day){
  const target=box(dir,x.id);
  fs.mkdirSync(target,{recursive:true});
  const questions=[...new Set(x.notes.length?[...x.flags,...x.notes]:[])].map(clean);
  const pack=['# '+x.product+' 제안 준비 자료', '', '내부 검토용입니다. 고객에게 전달하지 않습니다.', '',
    '기준일 '+day+'  |  '+x.id+'  |  '+x.f.stamp,'','[모집 원문](<'+x.url+'>)  '+(x.deadline||'충원 시 마감'), '',
    '## 제안에 반영할 내용','',x.edge||x.f.sample,'',x.tags.join(', '),'',
    x.question?'첫 질문  '+x.question:'첫 질문  납품 범위와 일정, 수정 횟수를 확인하세요.',
    '',x.amount?'견적 검토액  '+x.amount+' '+x.currency:'금액은 원가와 범위 확인 후 기입합니다.',
    '', ...opportunity(x),...(x.tags.includes('대행사 발주 근거')&&x.tags.includes('정기 협업 언급')&&!x.estimate?.projectMin&&!x.estimate?.editFloor?plan(x):[]),'## 확인할 조건','',...questions.map(v=>'- '+v),'',
    '원문과 작업 범위, 실제 담당 실적, 일정, 견적과 수정 범위를 대조합니다. Gemini가 대외 문안을 작성하고 Claude가 독립 검수한 뒤 개별 승인을 확인합니다.',''];
  write(join(target,'준비.md'),pack.join('\n'));
  const draft=join(target,x.f.stamp+'-작성안.md');
  if(!fs.existsSync(draft)){
    write(draft,['# '+x.product+' 제작 제안서 작성안','','내부 초안입니다. 빈 항목은 확인 후 채우고 외부 전달 전 검수합니다.','',
      '## 요청과 납품 방식','',x.edge||x.f.sample,'',x.tags.join(', '),'',
      '## 일정과 견적','','착수일과 1차본, 최종본 일정  [작업 가능 시간 확인]',
      '','총액과 부가세, 포함 수정 횟수  [준비 자료의 최신 견적과 대조]','',
      ...(x.estimate?opportunity(x):['## 관련 실적','','[공개할 수 있는 유사 작업 링크와 실제 담당 범위]','']),
      '## 착수 전 확인','',''+(x.question||'원본 분량, 사용 권한과 납품 규격을 확인해 주세요.'),''].join('\n'));
  }
  const form={day,stamp:x.f.stamp,eligible:null,capacity:null,budget:null,application:null,original:null,
    ...(x.type==='영상의뢰'?{permission:null,remote:null,credentials:null}:{}),open:null,
    currency:null,revenue:null,minutes:null,hourly:null,other:null};
  const template=join(target,day+'-'+x.f.stamp+'.양식.json');
  if(!fs.existsSync(template))write(template,JSON.stringify({[x.id]:form},null,2)+'\n');
}
const link=file=>pathToFileURL(file).href.replaceAll('(','%28').replaceAll(')','%29');
// 다음 조사에는 고정된 검색 조건 한 개만 넘긴다. 회신 없는 건은 거절로 세지 않는다.
export function research(items,events,dir,day,now){
  const counts={};
  for(const x of items){
    if(!x.agency&&!x.tags?.some(t=>/대행사 발주 근거|대행사 반복 협업 단서/.test(t)))continue;
    const past=events.filter(e=>e.id===x.id&&e.at>=x.first&&e.at<=day&&dated(e.at)&&Date.parse(day)-Date.parse(e.at)<90*DAY&&
      (!e.time||Date.parse(e.time)<=now&&seoul(Date.parse(e.time))===e.at)&&(!e.receipt||verifiedReceipt(dir,e)));
    const has=stage=>past.some(e=>e.stage===stage&&(![...sent,...evidenceStages].includes(stage)||!!e.receipt));
    const add=k=>counts[k]=(counts[k]||0)+1;
    for(const k of ['회신','견적','유료테스트','추가발주','정기계약','입금'])if(has(k))add(k);
    let actual;
    try{actual=current(join(box(dir,x.id),'실제작업.json'),null);}catch{continue;}
    const result=balanceOf(x,past,()=>true,actual);
    if(result)add(result.balance>=result.paid*0.3?'목표충족':'원가주의');
    if(!has('계약')&&!has('입금')&&!has('정기계약')){
      for(const k of ['가격','일정','자격'])if(past.some(e=>e.stage==='거절'&&e.reason===k)||k==='가격'&&has('가격부담'))add(k);
    }
  }
  const focus=counts.원가주의||counts.가격?'수정 상한과 편당 예산 명시':counts.일정?'원본 제공과 납기 여유':counts.자격?'국내 법인 외주 허용':
    counts.목표충족||counts.추가발주||counts.정기계약?'월 최소 편수와 정산일 명시':counts.유료테스트||counts.견적||counts.회신?'유료 첫 편 후 정기 전환':'편당 단가와 반복 물량 명시';
  return {focus,counts};
}
function publish(dir,items,day,now,events){
  const ids=new Map(items.map(x=>[x.id,x]));
  const funnel={};
  for(const stage of ['협업지원','인재풀접수','추가발주','문의발송','제출','회신','견적요청','견적','유료테스트','계약','정기계약','입금']){
    const matches=events.filter(e=>e.stage===stage&&ids.has(e.id)&&e.at>=ids.get(e.id).first&&e.at<=day&&
      (!e.time||Date.parse(e.time)<=now&&seoul(Date.parse(e.time))===e.at));
    funnel[stage]=new Set(matches.filter(e=>{
      if(ids.get(e.id).kind==='direct'&&!e.receipt)return false;
      if(!e.receipt)return ![...sent,'협업지원','인재풀접수','추가발주','문의발송','정기계약'].includes(stage);
      return verifiedReceipt(dir,e);
    }).map(e=>e.id)).size;
  }
  const active=items.filter(x=>x.n<8);
  const summary={day,open:active.length,rolling:active.filter(x=>x.step==='수시 모집 확인').length,
    submit:active.filter(x=>x.step==='제출 대기').length,proof:active.filter(x=>x.step.endsWith('증빙 확인')).length,
    week:active.filter(x=>x.week).map(x=>x.week),
    follow:active.filter(x=>x.until).map(x=>x.until),response:active.filter(x=>answered.includes(x.step)).length,
    funnel,inquiries:active.filter(x=>x.checkAt).map(x=>x.checkAt),
    urgent:active.filter(x=>x.deadline&&x.deadline>=day&&x.deadline<=seoul(now+DAY)&&(x.step==='가격 협상 검토'||x.notes||x.checkAt||answered.includes(x.step))).length};
  summary.negotiations=active.filter(x=>x.step==='가격 협상 검토').length;
  summary.strategy=research(items,events,dir,day,now);
  const md=['# 수주 진행 목록','',stamp(now)+' 한국 시각 기준. 알림을 확인해도 이 목록에는 남습니다.',
    '','오늘과 내일 마감 '+summary.urgent+'건, 수시 모집 확인 '+summary.rolling+'건, 승인 후 제출 대기 '+summary.submit+'건, 48시간 경과 '+summary.follow.filter(t=>t<=now).length+'건, 7일 경과 '+summary.week.filter(t=>t<=now).length+'건.',
    '','내부 초안과 접수증은 구분합니다. 제출 대기 건은 해당 원문에서 직접 접수합니다.',''];
  if(summary.negotiations)md.push('가격 협상 검토 '+summary.negotiations+'건은 단가와 작업 범위가 미확정입니다. 제출 대기와 매출에서 제외합니다.','');
  if(items.some(x=>x.kind==='direct'))md.push('[직접 광고주 발표와 제안 준비](./직접광고주.md)  발표는 발주나 지원으로 세지 않습니다.','');
  md.push('## 수주 전환','',Object.entries(funnel).map(([k,v])=>k+' '+v+'건').join(', ')+'.',
    '현재 목록의 공고별로 기록된 단계만 셉니다. 문의는 지원과 구분하며 한 공고가 여러 단계에 포함될 수 있습니다.','');
  md.push('다음 대행사 조사 우선 기준  '+summary.strategy.focus+'.',
    '최근 90일 대행사 기록  '+(Object.entries(summary.strategy.counts).map(([k,v])=>k+' '+v+'건').join(', ')||'확인한 거래 단계 없음')+'.',
    '실제 투입 시간과 비용이 입금 증빙에 연결된 경우에만 추정 잔액이 지급액의 30% 이상인지 비교합니다.','');
  if(fs.existsSync(join(dir,'대행사추적.md')))md.push('[광고대행사 확인 현황](./대행사추적.md)','');
  if(fs.existsSync(join(dir,'발주경로.md')))md.push('[외주 파트너 모집과 발주처별 단서](./발주경로.md)','');
  md.push('[발주처별 의뢰 이력과 다음 확인일](./발주처이력.md)','');
  if(fs.existsSync(liveFile(dir,day)))md.push('[오늘 새로 발견한 외주와 변경 사항](./외주속보.md)','');
  for(const [heading,rows] of [['진행 중',active],['조사와 조건 보류',items.filter(x=>x.n===8)],['마감과 종료',items.filter(x=>x.n===10)]]){
    md.push('## '+heading+' '+rows.length+'건','');
    for(const x of rows){
      if(x.notes)prepare(x,dir,day);
      const hasPlan=x.kind==='partner'||['회신','견적요청','유료테스트'].includes(x.step)&&['편집 협업','영상의뢰'].includes(x.type);
      if(hasPlan){
        const target=box(dir,x.id);
        fs.mkdirSync(target,{recursive:true});
        write(join(target,'파트너.md'),['# 대행사 외주 검토','','[모집 원문](<'+x.url+'>)',x.action,x.scope||'',...plan(x)].join('\n'));
      }
      if(x.notes&&x.estimate?.monthly)md.push(monthlyNote(x.estimate));
      md.push('- **'+x.step+'**  '+(x.deadline?'마감 '+x.deadline+'  ':'')+x.type+'  ['+x.id+'](<'+x.url+'>)  '+clean(x.action),
        '  '+[x.notes?'[제안 준비 자료](./수주자료/'+x.id+'/준비.md)':'',x.draft?'[조사 초안]('+link(x.draft)+')':'',
          hasPlan?'[협업 조건과 내부 계산](./수주자료/'+x.id+'/파트너.md)':'',
          x.notes?'[작성안](./수주자료/'+x.id+'/'+x.f.stamp+'-작성안.md)':'',
          x.approved?'[제출용 승인본]('+link(x.approved)+')':x.document?'[등록한 제안서]('+link(x.document)+')':''].filter(Boolean).join('  '));
      let actual;
      try{actual=current(join(box(dir,x.id),'실제작업.json'),null);}catch{md.push('  실제 작업 기록 형식 확인 필요');}
      const result=realized(x,events,e=>e.at<=day&&verifiedReceipt(dir,e),actual);
      if(result)md.push('  '+result);
    }
  }
  write(join(dir,'수주목록.md'),md.join('\n')+'\n');
  write(join(dir,'수주요약.json'),JSON.stringify(summary)+'\n');
  return summary;
}
// 외부 발송 기능은 없다. 검수와 승인은 실제로 받은 최종본에만, 접수증은 실제 제출 시각에 연결한다.
export function board(paths,args=[],now=Date.now()){
  const {dir,root}=paths,day=seoul(now);
  // 시험에서 호출부의 조건이 바뀌어도 과거 시각으로 실제 수주 목록을 덮지 않는다.
  const live=join(os.homedir(),'Documents','SYNK-보관함','홍보마케팅','뮤즈');
  if(!path.relative(live,dir)&&day!==seoul())throw Error('운영 수주 목록은 오늘 시각으로만 갱신');
  fs.mkdirSync(dir,{recursive:true});
  const release=locks.acquireLock(join(dir,'.수주목록.lock'));
  if(!release)throw Error('수주 목록 갱신 중');
  try{
    const proof=current(join(dir,'검토근거.json'),{});
    const events=[root,path.dirname(root),dir].flatMap(p=>feedback(p,day));
    const items=collect(paths,day,events,args[0]==='후속'&&args[2]==='협업지원'?args[1]:null);
    const build=()=>items.map(x=>status(x,events,current(join(box(dir,x.id),'문서.json'),null),proof,day,now,dir))
      .sort((a,b)=>a.n-b.n||Number(!!b.deadline&&b.deadline<=seoul(now+DAY))-Number(!!a.deadline&&a.deadline<=seoul(now+DAY))||salesRank(b)-salesRank(a)||Number(b.estimate?.grade==='우선 검토')-Number(a.estimate?.grade==='우선 검토')||(a.deadline||'9999').localeCompare(b.deadline||'9999')||b.priority-a.priority||a.id.localeCompare(b.id));
    let rows=build();
    if(args.length){
      const [action,id,arg,extra,receipt]=args;
      const x=rows.find(v=>v.id===id);
      const settlement=action==='후속'&&((['정기계약','입금'].includes(arg)&&['계약','정기계약'].includes(x?.step)&&arg!==x.step)||(arg==='추가발주'&&['계약','정기계약','입금'].includes(x?.step)));
      if(!x||x.step==='후속 증빙 확인'&&action!=='증빙복구'||x.n===10&&action!=='접수증'&&!(x.step==='마감'&&action==='후속'&&arg==='협업지원')&&!settlement)throw Error('대상 확인');
      const direct=x.kind==='direct';
      const directProof=direct&&['문의승인','회신','상담','관심','견적','계약'].includes(arg);
      if(direct&&action!=='증빙복구'&&(action!=='후속'||!['보류','제외','거절','문의발송','문의승인','회신점검','회신','견적요청','관심','상담','견적','유료테스트','계약','입금','추가발주','정기계약'].includes(arg)||
        !['보류','제외','거절'].includes(arg)&&args.length!==5))throw Error('직접 광고주 단계와 증빙 확인');
      const target=box(dir,id);
      fs.mkdirSync(target,{recursive:true});
      const file=join(target,'문서.json'),prev=current(file,null);
      if(action==='증빙복구'&&args.length===3&&x.step==='후속 증빙 확인'){
        const hash=proofFile(arg);
        if(!events.some(e=>e.id===id&&(direct||evidenceStages.includes(e.stage))&&e.receipt===hash&&!verifiedReceipt(dir,e)))throw Error('기존 원본과 다른 증빙');
        const dest=join(target,hash+'.복구-'+randomUUID()+path.extname(arg).toLowerCase());
        fs.copyFileSync(arg,dest,fs.constants.COPYFILE_EXCL);
        if(fileHash(dest)!==hash)throw Error('복구 파일 대조');
      }else if(action==='제안재개'&&args.length===2&&answered.includes(x.step)&&x.step!=='유료테스트'&&(!x.deadline||x.deadline>=day)){
        const resume=Math.max(...events.filter(e=>e.id===id&&e.stage===x.step&&e.at<=day)
          .map(e=>Date.parse(e.time??e.at+'T00:00:00+09:00')).filter(t=>t<=now));
        if(prev?.file){
          const archive=join(target,'문서-'+randomUUID()+'.json');
          fs.copyFileSync(file,archive,fs.constants.COPYFILE_EXCL);
        }
        const priorDoc=prev?.resume===resume&&prev.file?{file:prev.file,hash:prev.hash}:{};
        write(file,JSON.stringify({day,resume,...priorDoc}));
      }else if(action==='후속'&&(evidenceStages.includes(arg)||directProof)&&args.length===5){
        const ms=eventTime(extra,now),at=seoul(ms);
        const past=events.filter(e=>e.id===id);
        if(direct){
          const has=s=>past.some(e=>e.stage===s&&verifiedReceipt(dir,e));
          if(arg==='문의승인'&&(!x.live||at!==day||past.length)||
            arg==='문의발송'&&!has('문의승인')||
            !['문의승인','문의발송'].includes(arg)&&!has('문의발송')||
            arg==='입금'&&!['계약','유료테스트','추가발주'].some(has)||
            arg==='정기계약'&&!has('추가발주'))throw Error('직접 광고주 선행 증빙 확인');
        }
        const project=x.kind==='partner'&&x.first<=at&&at<=day&&
          (x.project&&x.date===at||Array.isArray(x.projectDays)&&x.projectDays.includes(at));
        if(arg==='협업지원'&&((x.type!=='편집 협업'&&!project)||past.length||x.deadline&&at>x.deadline))throw Error('협업 지원 원문과 기한 확인');
        if(['회신점검','모집종료'].includes(arg)&&!past.some(e=>['문의발송','협업지원',...sent].includes(e.stage)&&verifiedReceipt(dir,e)))throw Error('지원 또는 문의 증빙 확인');
        if(arg==='인재풀접수'&&(x.step!=='인재풀 검토'||!x.open||at!==day))throw Error('인재풀 원문 확인');
        if(arg==='추가발주'&&!past.some(e=>e.at>=x.first&&e.at<=at&&['유료테스트','입금','정기계약'].includes(e.stage)&&verifiedReceipt(dir,e)))throw Error('첫 거래 증빙 확인');
        // 같은 의뢰의 이중 정산은 막고, 추가 발주와 정산은 증빙별로 번갈아 기록한다.
        const cycle=['입금','추가발주'].includes(arg);
        const when=e=>Date.parse(e.time??e.at+'T00:00:00+09:00');
        const last=cycle&&past.filter(e=>['입금','추가발주'].includes(e.stage)&&e.at>=x.first).sort((a,b)=>when(a)-when(b)).at(-1);
        if(last&&(last.stage===arg||when(last)>=ms||!verifiedReceipt(dir,last)))throw Error('정산 순서와 증빙 확인');
        if(at<x.first||past.some(e=>e.stage==='보류'&&!settlement||!cycle&&arg!=='회신점검'&&!(direct&&['회신','상담','관심','견적','견적요청'].includes(arg))&&e.stage===arg||Date.parse(e.time??e.at+'T00:00:00+09:00')>ms)||
          arg==='문의발송'&&(!direct&&!x.notes||!past.some(e=>e.stage==='문의승인'&&e.at>=x.first&&e.at<=at)||past.some(e=>e.stage!=='문의승인')||x.deadline&&at>x.deadline))throw Error('진행 이력 확인');
        const hash=proofFile(receipt);
        if(hash===prev?.hash||events.some(e=>e.receipt===hash))throw Error('중복 증빙 확인');
        const dest=join(target,hash+path.extname(receipt).toLowerCase());
        if(!fs.existsSync(dest))fs.copyFileSync(receipt,dest,fs.constants.COPYFILE_EXCL);
        if(fileHash(dest)!==hash)throw Error('증빙 다시 확인');
        const event={at,time:new Date(ms).toISOString(),id,stage:arg,receipt:hash};
        fs.appendFileSync(join(dir,'확인기록.jsonl'),JSON.stringify(event)+'\n',{mode:0o600});
        events.push(event);
      }else if(action==='후속'&&['문의승인','문의','회신','상담','관심','가격부담','보류','제외','계약','거절'].includes(arg)&&args.length<=5){
        const ms=eventTime(extra,now),at=seoul(ms);
        if(at<x.first||arg==='문의승인'&&(!x.notes||events.some(e=>e.id===id&&e.stage!=='문의승인')))throw Error('기록 시각 확인');
        const event={id,stage:arg,at,time:new Date(ms).toISOString(),...rejection(arg,receipt)};
        if(!events.some(e=>e.id===id&&e.stage===arg&&e.time===event.time)){
          fs.appendFileSync(join(dir,'확인기록.jsonl'),JSON.stringify(event)+'\n',{mode:0o600});
          events.push(event);
        }
      }else if(action==='제안서'&&args.length===3&&x.notes&&/\.(?:pdf|docx|md)$/i.test(arg)){
        const doc=path.resolve(arg);
        write(file,JSON.stringify({file:doc,hash:fileHash(doc),day,version:x.version,resume:prev?.resume}));
      }else if(['검수완료','제출승인'].includes(action)&&args.length===3&&
          x.step===(action==='검수완료'?'검수 대기':'승인 대기')&&x.document&&path.resolve(arg)===x.document){
        if(action==='제출승인'&&prev.version!==x.version)throw Error('조건 재검수');
        write(file,JSON.stringify({...prev,day,version:x.version,checked:action==='검수완료'?now:prev.checked,
          approved:action==='제출승인'?now:null}));
      }else if(action==='접수증'&&args.length===5&&sent.includes(arg)){
        const ms=eventTime(extra,now),at=seoul(ms);
        const approved=prev?.approved&&prev.day===at&&ms>=Math.floor(prev.approved/1000)*1000;
        if(at<x.first||(!approved&&x.step!=='증빙 확인'))throw Error('제출 단계 확인');
        if(approved&&fileHash(join(target,prev.day+'-승인-'+prev.hash.slice(0,12)+path.extname(prev.file)))!==prev.hash)throw Error('승인한 제안서와 다름');
        if(approved&&at===day&&x.step!=='제출 대기'&&x.step!=='증빙 확인')throw Error('현재 조건 재검수');
        if(approved&&events.some(e=>e.id===id&&e.document===prev.hash&&e.stage===arg))throw Error('이미 접수됨');
        if(!/\.(?:pdf|jpe?g|png|webp)$/i.test(receipt))throw Error('접수증 형식 확인');
        const hash=proofFile(receipt);
        if(hash===prev?.hash||events.some(e=>e.receipt===hash))throw Error('중복 증빙 확인');
        if(x.step==='증빙 확인'&&!events.some(e=>e.id===id&&e.stage===arg&&!e.receipt&&e.at===at&&(!e.time||Math.abs(Date.parse(e.time)-ms)<1000)))throw Error('기존 제출 시각 대조');
        const dest=join(target,hash+path.extname(receipt).toLowerCase());
        if(!fs.existsSync(dest))fs.copyFileSync(receipt,dest,fs.constants.COPYFILE_EXCL);
        if(fileHash(dest)!==hash)throw Error('접수증 다시 확인');
        const event={at,time:new Date(ms).toISOString(),id,stage:arg,receipt:hash};
        if(approved)event.document=prev.hash;
        fs.appendFileSync(join(dir,'확인기록.jsonl'),JSON.stringify(event)+'\n',{mode:0o600});
        events.push(event);
      }else throw Error('단계와 입력 확인');
      rows=build();
    }
    write(join(dir,'발주처이력.md'),buyerReport(dir,day,events.filter(e=>!e.receipt||verifiedReceipt(dir,e))));
    const summary=publish(dir,rows,day,now,events);
    return {summary,rows};
  }finally{release();}
}
