// 사내 검토용. 알림 여부와 무관하게 보관한 원문 판정과 증빙을 매번 다시 연결한다.
import fs from 'node:fs';
import {combine,loadBook,liveFile} from './속보장부.mjs';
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
function collect({repo,root,dir},day){
  const folder=join(repo,'.tmp','레이더'),byId=new Map();
  const put=(c,type,date,draft)=>{
    const url=publicUrl(c.url)||publicUrl(c.officialUrl);
    if(!url||c.id&&c.id!==key(url))return;
    const id=key(url),prev=byId.get(id);
    if(type==='해외기업'&&prev&&prev.type!=='해외기업')return;
    if(prev?.type==='영상의뢰'&&type!=='영상의뢰')return;
    const {kind,f,issue,flags}=classify(c,type,day);
    const row={id,url,type,kind,date,estimate:c.estimate,sample:c.sample,priority:c.priority||0,first:prev?.first||date,deadline:dated(c.deadline)?c.deadline:'',
      f,issue,flags,edge:clean(c.edge||c.idea||c.title),question:clean(c.question),tags:(c.tags||[]).map(clean),
      draft:draft||prev?.draft,product:clean(c.product||'PULSE')};
    byId.set(id,row);
  };
  const dates=[...new Set([...list(root),...list(folder),...list(dir).filter(x=>/^\d{4}-\d\d-\d\d\.(영상의뢰|발주탐색|외주속보)\.json$/.test(x)).map(x=>x.slice(0,10))])].filter(x=>dated(x)&&x<=day).sort();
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
    const v=combine(current(join(dir,d+'.영상의뢰.json'),null)??current(join(dir,d+'.발주탐색.json'),null),live);
    for(const [id,value] of Object.entries(live?.changes||{})){
      if(value.row||!byId.has(id))continue;
      const old=byId.get(id);
      byId.set(id,{...old,kind:'hold',issue:['모집 조건 변경 또는 마감. 새 원문 재확인']});
    }
    if(v?.day===d)for(const c of v.rows)if(c.id===key(publicUrl(c.url)))put(c,'영상의뢰',d);
  }
  return [...byId.values()];
}
const end=['거절','제외','계약','입금'];
const answered=['문의','회신','상담','관심','가격부담','견적요청','유료테스트'];
const sent=['제출','견적'];
function status(item,events,state,proof,day,now,dir){
  const {id,kind,deadline,f}=item;
  const history=events.filter(e=>e.id===id&&dated(e.at)&&e.at>=item.first&&e.at<=day)
    .map(e=>({...e,ms:Date.parse(e.time??e.at+'T00:00:00+09:00')}))
    .filter(e=>Number.isFinite(e.ms)&&e.ms<=now&&seoul(e.ms)===e.at).sort((a,b)=>a.ms-b.ms);
  const closed=history.findLast(e=>end.includes(e.stage));
  const send=history.filter(e=>sent.includes(e.stage)).sort((a,b)=>a.ms-b.ms||Number(!!a.receipt)-Number(!!b.receipt)).at(-1);
  const reply=history.findLast(e=>answered.includes(e.stage)&&(!send||e.ms>=send.ms));
  let receipt=false;
  if(send?.time&&/^[a-f0-9]{64}$/.test(send.receipt)){
    const folder=box(dir,id);
    try{receipt=list(folder).some(name=>name.startsWith(send.receipt+'.')&&fileHash(join(folder,name))===send.receipt);}catch{/* 증빙 재확인 */}
  }
  const out={...item,verified:!!receipt,version:key(JSON.stringify([f.stamp,item.flags,item.tags,proof[id]??null,...(item.sample?[item.sample]:[])]))};
  const done=(step,action,n)=>({...out,step,action,n});
  if(closed)return done(closed.stage,'연락 종료',10);
  if(history.some(e=>e.stage==='보류'))return done('보류','사유 해소 전 연락 중지',7);
  if(reply)return done(reply.stage,'응답 내용과 다음 일정 확인',1);
  if(send){
    if(!receipt)return done('증빙 확인','기존 제출 시각과 접수증 대조. 중복 제출 금지',1);
    out.until=send.ms+2*DAY;
    return now>=out.until?done('48시간 경과','접수 상태와 회신 확인. 자동 재연락 없음',0):
      done('반응 대기',stamp(out.until)+'까지 회신 확인',4);
  }
  if(deadline&&deadline<day)return done('마감','기한 경과',10);
  if(!['brief','rolling'].includes(kind))return done(groups[kind],item.issue.join(', ')||'발주 확인 전 연락 보류',8);
  const rolling=kind==='rolling';
  const f2=rolling?{...f,issues:f.issues.filter(v=>v!=='상시 등록')}:f;
  const check=review({id,fit:f2,videoRequest:item.type==='영상의뢰',row:{상태:'조건 확인'}},proof,day);
  const notes=[...check.notes];
  if(item.type==='해외영상'&&proof[id]?.original!==true)notes.push('발주처 원문 확인');
  if(rolling&&(proof[id]?.open!==true||proof[id]?.day!==day||proof[id]?.stamp!==f.stamp))notes.unshift('오늘도 접수 가능한지 확인');
  if(deadline===day&&proof[id]?.open!==true)notes.unshift('당일 접수 시각 확인');
  if(history.some(e=>e.stage!=='문의승인'))notes.push('기존 연락 이력 확인');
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
    '', ...opportunity(x),'## 확인할 조건','',...questions.map(v=>'- '+v),'',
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
function publish(dir,items,day,now){
  const active=items.filter(x=>x.n<8);
  const summary={day,open:active.length,rolling:active.filter(x=>x.step==='수시 모집 확인').length,
    submit:active.filter(x=>x.step==='제출 대기').length,proof:active.filter(x=>x.step==='증빙 확인').length,
    follow:active.filter(x=>x.until).map(x=>x.until),response:active.filter(x=>answered.includes(x.step)).length,
    urgent:active.filter(x=>x.deadline&&x.deadline<=seoul(now+DAY)&&x.notes).length};
  const md=['# 수주 진행 목록','',stamp(now)+' 한국 시각 기준. 알림을 확인해도 이 목록에는 남습니다.',
    '','오늘과 내일 마감 '+summary.urgent+'건, 수시 모집 확인 '+summary.rolling+'건, 승인 후 제출 대기 '+summary.submit+'건, 48시간 경과 '+summary.follow.filter(t=>t<=now).length+'건.',
    '','내부 초안과 접수증은 구분합니다. 제출 대기 건은 해당 원문에서 직접 접수합니다.',''];
  if(fs.existsSync(liveFile(dir,day)))md.push('[오늘 새로 발견한 외주와 변경 사항](./외주속보.md)','');
  for(const [heading,rows] of [['진행 중',active],['조사와 조건 보류',items.filter(x=>x.n===8)],['마감과 종료',items.filter(x=>x.n===10)]]){
    md.push('## '+heading+' '+rows.length+'건','');
    for(const x of rows){
      if(x.notes)prepare(x,dir,day);
      md.push('- **'+x.step+'**  '+(x.deadline?'마감 '+x.deadline+'  ':'')+x.type+'  ['+x.id+'](<'+x.url+'>)  '+clean(x.action),
        '  '+[x.notes?'[제안 준비 자료](./수주자료/'+x.id+'/준비.md)':'',x.draft?'[조사 초안]('+link(x.draft)+')':'',
          x.notes?'[작성안](./수주자료/'+x.id+'/'+x.f.stamp+'-작성안.md)':'',
          x.approved?'[제출용 승인본]('+link(x.approved)+')':x.document?'[등록한 제안서]('+link(x.document)+')':''].filter(Boolean).join('  '));
    }
  }
  write(join(dir,'수주목록.md'),md.join('\n')+'\n');
  write(join(dir,'수주요약.json'),JSON.stringify(summary)+'\n');
  return summary;
}
// 외부 발송 기능은 없다. 검수와 승인은 실제로 받은 최종본에만, 접수증은 실제 제출 시각에 연결한다.
export function board(paths,args=[],now=Date.now()){
  const {dir,root}=paths,day=seoul(now);
  fs.mkdirSync(dir,{recursive:true});
  const release=locks.acquireLock(join(dir,'.수주목록.lock'));
  if(!release)throw Error('수주 목록 갱신 중');
  try{
    const proof=current(join(dir,'검토근거.json'),{});
    const events=[root,path.dirname(root),dir].flatMap(p=>feedback(p,day));
    const items=collect(paths,day);
    const build=()=>items.map(x=>status(x,events,current(join(box(dir,x.id),'문서.json'),null),proof,day,now,dir))
      .sort((a,b)=>a.n-b.n||Number(b.estimate?.grade==='우선 검토')-Number(a.estimate?.grade==='우선 검토')||(a.deadline||'9999').localeCompare(b.deadline||'9999')||b.priority-a.priority||a.id.localeCompare(b.id));
    let rows=build();
    if(args.length){
      const [action,id,arg,extra,receipt]=args;
      const x=rows.find(v=>v.id===id);
      if(!x||x.n===10&&action!=='접수증')throw Error('대상 확인');
      const target=box(dir,id);
      fs.mkdirSync(target,{recursive:true});
      const file=join(target,'문서.json'),prev=current(file,null);
      if(action==='후속'&&['문의','회신','상담','관심','가격부담','보류','제외','계약','거절'].includes(arg)&&args.length<=5){
        const ms=eventTime(extra,now),at=seoul(ms);
        if(at<x.first)throw Error('기록 시각 확인');
        const event={id,stage:arg,at,time:new Date(ms).toISOString(),...rejection(arg,receipt)};
        if(!events.some(e=>e.id===id&&e.stage===arg&&e.time===event.time)){
          fs.appendFileSync(join(dir,'확인기록.jsonl'),JSON.stringify(event)+'\n',{mode:0o600});
          events.push(event);
        }
      }else if(action==='제안서'&&args.length===3&&x.notes&&/\.(?:pdf|docx|md)$/i.test(arg)){
        const doc=path.resolve(arg);
        write(file,JSON.stringify({file:doc,hash:fileHash(doc),day,version:x.version}));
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
    const summary=publish(dir,rows,day,now);
    return {summary,rows};
  }finally{release();}
}
