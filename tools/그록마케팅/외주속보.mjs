// 시간별 PC 수집. 그록에는 기존 선별기의 비식별 분류만 전달한다. 게시판 원문, 개인 정보와 본문 인용은 저장하지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import page from '../lib/공개쪽읽기.js';
import locks from '../lib/backup-primitives.cjs';
import shared from '../lib/공용작업본.js';
import {seoul,key,DAY} from './선별.mjs';
import {plans} from './기획대조.mjs';
import {monthlyNote,salesRank} from './월간손익.mjs';
import {watch} from './대행사추적.mjs';
import {plain,boardLinks} from './영상게시판.mjs';
import {specialist,hints,stable} from './전문게시판.mjs';
import {recent} from './반복발주.mjs';
import {scout} from './발주탐색.mjs';
import {collectDirect} from './직접광고주.mjs';
import {board} from './수주목록.mjs';
import {budget,loadBook,hourOf,focused,focusCount} from './속보장부.mjs';
import {workLink} from './맞춤준비.mjs';
import {week} from './속보성과.mjs';
import {feedback} from './성과.mjs';

export function save(file,data){
  const tmp=file+'.'+randomUUID()+'.tmp';
  fs.writeFileSync(tmp,data,{flag:'wx',mode:0o600});
  fs.renameSync(tmp,file);
}
export function closing(headline,day){
  if(/오늘 마감|D-DAY/i.test(headline))return day;
  const iso=headline.match(/(20\d\d-\d\d-\d\d)\s*(?:모집\s*)?마감/)?.[1];
  if(iso)return iso;
  const md=headline.match(/(\d{1,2})\/(\d{1,2})\s*모집 마감/);
  if(!md)return '';
  const year=Number(day.slice(0,4))+Number(day.slice(5,7)==='12'&&Number(md[1])===1);
  return year+'-'+md[1].padStart(2,'0')+'-'+md[2].padStart(2,'0');
}
async function projectList(read,errors){
  const site='https://www.wishket.com/project/';
  try{
    const r=await read(site,{전체시한:10000,시한:7500});
    if(r?.됨&&r.끝주소===site&&r.형식?.includes('html')){
      const rows=[];
      for(const m of r.글.matchAll(/project-link" href="(https:\/\/project\.wishket\.com\/project\/\d+\/)">([\s\S]*?)<\/a>/g)){
        const title=plain(m[2]);
        if(!/(영상|숏폼|쇼츠|릴스|모션그래픽)/.test(title)||/개발|솔루션|앱 구축|플랫폼 구축|시스템/.test(title))continue;
        rows.push({url:m[1],stamp:key(stable(title)),score:5,explore:true,closed:false,...hints(title,'','','')});
      }
      return rows;
    }
  }catch{}
  errors.push('위시켓 공개 목록 미확인');return [];
}
export async function discover(read,day,history,errors){
  const [specific,normal,projects]=await Promise.all([
    specialist(read,day,history,errors,true),boardLinks(read,new Set(),errors,false,true),projectList(read,errors)
  ]);
  const unique=new Map();
  for(const {url,headline,priority,closed} of normal){
    const due=closing(headline,day);
    const cue=hints(headline,'',day,due);
    unique.set(url,{url,stamp:key(stable(headline)),score:priority+cue.bonus+Number(/(?:[3-9]\d|\d{3,})만\s*~\s*\d+만원/.test(headline))*5,closed,...cue});
  }
  for(const item of [...specific,...projects])unique.set(item.url,item);
  return [...unique.values()];
}
const time=ms=>new Date(ms+9*3600000).toISOString().slice(0,16).replace('T',' ');
export function select(items,book,previous,history,handled,now,spent){
  const hour=hourOf(now);
  // 오전에는 기본 조사 몫을 남기고, 오후에는 새 공고와 긴급 건만 쓴다. 마지막 두 회차에서 남은 자리를 푼다.
  const cap=hour<12?2:hour<14?3:hour<18?8:hour<21?9:10;
  const pending=[];
  let changed=0,fresh=0;
  for(const item of items){
    const id=key(item.url),old=book.list[id]||previous?.list[id];
    const known=history.find(r=>r.url===item.url);
    const same=!!old&&old.stamp===item.stamp&&old.closed===!!item.closed;
    const update=old?!same:!!known?.stamp&&known.stamp!==item.stamp;
    const first=old?.first??now;
    const updated=update?now:old?.updated??first;
    const linked=book.changes[id]||previous?.changes[id];
    const main=!book.changes[id]&&(book.charges.some(x=>x.id===id&&x.kind==='기본')||known?.main);
    const recentMatch=!old&&known?.stamp===item.stamp&&(!item.fast||known.day===seoul(now))&&Date.parse(seoul(now))-Date.parse(known.day)<3*DAY;
    const checked=same&&old.checked||(!update&&(main||recentMatch)?now:0);
    book.list[id]={stamp:item.stamp,first,updated,checked,closed:!!item.closed,low:!!item.low,due:item.due||'',postedAt:old?.postedAt||item.postedAt||null};
    if(item.closed||item.due&&item.due<seoul(now)){
      if(linked?.row||main||known)book.changes[id]={url:item.url,at:now,reason:'목록 마감 확인',
        ...(linked?.record?{record:{...linked.record,status:'마감'}}:{})};
      continue;
    }
    const urgentRefresh=!linked?.manual&&item.fast&&!item.low&&checked&&seoul(checked)<seoul(now)&&!main;
    if(recentMatch||same&&checked&&now-checked<3*DAY&&!urgentRefresh)continue;
    const attempts=book.charges.filter(x=>x.id===id&&(x.kind==='속보'||focused.includes(x.kind))).length;
    // 재시작과 같은 회차의 중복 처리를 막고, 실제 실패만 뒤에 한 번 더 읽는다.
    if(!update&&attempts&&(attempts>=2||!linked||now-linked.at<3*3600000))continue;
    if(!update&&main)continue;
    if(handled.has(id))continue;
    if(update){
      changed++;
      book.changes[id]={url:item.url,at:now,reason:'조건 변경으로 재확인 필요'};
    }else if(!old)fresh++;
    const newPost=!old||update||now-updated<2*3600000;
    const fast=item.fast&&!item.low;
    if(hour>=14&&hour<21&&!newPost&&!fast&&!item.known&&!item.high&&!item.agency&&!item.recurring&&!item.explore)continue;
    if(item.low)continue;
    const rank=item.score+Number(!!item.agency||!!item.priorAgency)*6+Number(!!item.recurring)*4+(newPost?4:0)+(update?6:0)+(item.known?5:0);
    pending.push({...item,id,rank,first});
  }
  pending.sort((a,b)=>Number(!!b.fast&&b.high)-Number(!!a.fast&&a.high)||b.rank-a.rank||(b.date||'').localeCompare(a.date||'')||a.url.localeCompare(b.url));
  const special=focusCount(book),picked=[];
  let normal=Math.max(0,Math.min(cap-(spent-special),hour>=21?10:hour>=14?1:2));
  // 기본 10건과 별개로 최대 20건. 18시 전에는 대행사 12, 긴급 4, 제목만으로 모호한 글 4건을 보호한다.
  const count=k=>book.charges.filter(c=>c.kind===k).length+picked.filter(c=>c.pool===k).length;
  const quota={'대행사':12,'긴급':4,'탐색':4};
  const room=()=>picked.length<5&&spent+picked.length<30;
  for(const item of pending){
    if(!room()||special+picked.length>=20)break;
    const pool=item.agency||item.grok||item.known||item.priorAgency?'대행사':item.fast?'긴급':item.recurring||item.explore||item.mixed?'탐색':'';
    if(!pool||hour<18&&count(pool)>=quota[pool])continue;
    picked.push({...item,pool});
  }
  for(const item of pending){
    if(!room()||normal<=0)break;
    if(!picked.some(x=>x.id===item.id)){picked.push(item);normal--;}
  }
  const rest=pending.filter(item=>!picked.some(x=>x.id===item.id));
  const queue=rest.slice(0,5).map(({url,due,high,fast,known,recurring,priorAgency,priorCount})=>({url,due,high,fast,known,recurring,priorAgency,priorCount}));
  return {picked,changed,fresh,queue,waiting:rest.length};
}
export function summaryText(book){
  const s=book.scans.at(-1);
  const out=['# 외주 조기 발견', '',time(s.at)+' 한국 시각 기준','',
    '목록 후보 '+s.found+'건 중 처음 본 공고 '+s.fresh+'건, 변경 '+s.changed+'건. 이번 상세 대조 '+s.checked+'건, 오늘 누적 '+s.spent+'건.',
    '마감일만 있는 내일 공고는 긴급 확인용입니다. 정확한 시각과 접수 상태를 다시 확인합니다.',
    ...s.errors,'','[수주 진행 목록](./수주목록.md)',''];
  if(book.tracked!=null)out.push('[대행사 추적](./대행사추적.md)  그록 검색 대상 '+book.tracked+'곳. 개별 확인 건수와 다릅니다.','');
  const manual=Object.values(book.changes).filter(v=>v.manual);
  const queue=(s.queue||[]).filter(q=>!book.changes[key(q.url)]?.manual);
  if(manual.length)out.push('별도 원문 검토 '+manual.length+'건을 합쳤습니다. 자동 조회 횟수와 구분합니다.','');
  if(queue.length){
    out.push('## 상세 원문 확인 대기 '+(s.waiting-s.queue.length+queue.length)+'건','목록에서 확인한 단서입니다. 지원 자격과 수익성은 아직 검증하지 않았습니다.','');
    for(const q of queue)out.push('- [원문]('+q.url+')  '+(q.due||'마감 확인 필요')+(q.fast?' 접수 시각 확인':'')+
      (q.high?' 30만 원 이상 표시, 지급 단위 확인':'')+(q.recurring||q.known?' 반복 발주 단서':'')+(q.priorAgency?' 과거 대행사 또는 제작사 공고와 회사명 일치':''));
    out.push('');
  }
  const values=Object.values(book.changes).sort((a,b)=>salesRank(b.row)-salesRank(a.row)||(b.row?.priority??-100)-(a.row?.priority??-100));
  for(const x of values){
    const v=x.row,r=x.record;
    out.push('## '+(v?v.estimate?.grade||'조건 확인':r?.status||x.reason),time(x.at)+' 확인  [원문]('+x.url+')  '+(v?.deadline||r?.deadline||'마감 확인 필요'));
    if(r)out.push(r.type+(r.agency?' / 대행사 또는 제작사':'')+(r.repeat?' / 장기 협업 언급':'')+(r.previous?' / 직전 공고와 '+r.gap+'일 간격':''));
    if(v){
      if(v.estimate?.monthly)out.push(monthlyNote(v.estimate));
      if(v.estimate?.projectMin)out.push('게시 총예산 '+v.estimate.projectMin/10000+'만 원부터 '+v.estimate.projectMax/10000+'만 원까지. 작업량 확인 전 수익성 판단 보류.');
      if(v.estimate?.editFloor)out.push('편집만 맡는 경우 편당 '+v.estimate.editFloor/10000+'만 원부터 협의. 별도 계약 여부 확인.');
      if(v.estimate?.low)out.push('편당 하한 '+v.estimate.low+'원, 가정한 비용 차감 후 잔액 '+v.estimate.net+'원.');
      out.push(v.tags.join(', '),'[준비 자료](./수주자료/'+v.id+'/준비.md)  [검토 단계](./수주목록.md)');
    }
    else if(r?.preparation){
      out.push(r.preparation,workLink(r.sample),'첫 확인 질문  '+(r.question||'실제 발주 일정과 범위를 확인합니다.'));
      if(r.rate?.low)out.push('예정 단가 하한 '+r.rate.low+'원. 발주 확정 전에는 수익으로 잡지 않습니다.');
    }
    const first=book.list[key(x.url)]?.first;
    if(first)out.push('목록 첫 확인 '+time(first)+(book.list[key(x.url)].checked?'  상세 확인 '+time(book.list[key(x.url)].checked):''));
    out.push('');
  }
  if(!values.length)out.push('이번에 추가로 대조한 상세 공고가 없습니다.');
  return out.join('\n')+'\n';
}
// 두 예약이 쓰는 같은 실측 장부만 기준으로 삼는다. 누락 당시 게시 상태를 만들어 내지 않는다.
export function scheduleState(book,now){
  const day=seoul(now),hour=hourOf(now);
  if(hour<8||hour>22)return {day,hour,run:false,reason:'운영 시간 밖',missed:[]};
  const valid=(book?.day===day?book.scans:[])||[];
  const scans=valid.filter(x=>Number.isSafeInteger(x?.at)&&x.at<=now&&seoul(x.at)===day);
  const complete=x=>x.complete!==false&&(!x.errors?.length||x.found>0);
  const seen=new Set(scans.filter(complete).map(x=>hourOf(x.at)));
  const missed=[];
  for(let h=8;h<hour;h++)if(!seen.has(h))missed.push(h);
  const current=scans.filter(x=>hourOf(x.at)===hour);
  const done=current.some(complete);
  const retry=current.length<2&&current.every(x=>now-x.at>=10*60000);
  return {day,hour,missed,run:!done&&retry,reason:done?'같은 시각 조사 완료':retry?'현재 목록 대조':'재시도 대기',last:scans.at(-1)?.at||null};
}
export async function scan({dir,root,repo,scheduled=false,now=Date.now(),read=page.읽기,choose,listing=discover,index,events,refresh=true,monitor=listing===discover&&read===page.읽기}){
  const day=seoul(now),errors=[];
  if(hourOf(now)<8||hourOf(now)>22)return {결과:'운영 시간 밖'};
  fs.mkdirSync(dir,{recursive:true});
  const unlock=locks.acquireLock(path.join(dir,'.brief.lock'));
  if(!unlock)throw Error('회사 조사 진행 중');
  try{
    if(scheduled){
      const state=scheduleState(loadBook(dir,day),now);
      const status=path.join(dir,'외주예약상태.json');
      save(status,JSON.stringify({...state,at:now,via:scheduled}));
      if(!state.run)return {결과:state.reason,누락시간:state.missed};
    }
    index??=plans(repo);
    if(!index||index.missing?.length)throw Error('기획 장부 누락');
    const account=budget(dir,day,save),{book,flush,spent}=account;
    const previous=loadBook(dir,seoul(now-DAY));
    const history=[...Object.values(book.changes).map(x=>x.record).filter(Boolean).map(x=>({...x,day})),
      ...(account.main?.rows||[]).map(x=>({url:x.url,main:true,day})),...account.prior.map(x=>({...x,day})),...recent(dir,day,errors)];
    events??=[root,path.dirname(root),dir].flatMap(p=>feedback(p,day));
    const handled=new Set(events.map(e=>e.id));
    book.retry??=previous?.retry||{};
    const get=read;
    read=async(url,opts)=>{
      const host=new URL(url).hostname;
      if(book.retry[host]>now)return {됨:false,상태:429};
      const r=await get(url,opts);
      if([403,429].includes(r?.상태)){
        book.retry[host]=now+3*3600000;
        if(!errors.includes(host+' 접근 제한으로 3시간 대기'))errors.push(host+' 접근 제한으로 3시간 대기');
        flush();
      }
      return r;
    };
    const tracking=monitor?watch({dir,day,hour:hourOf(now),history,read,save,errors,...(typeof monitor==='function'?{find:monitor}:{})})
      .catch(()=>{errors.push('대행사 추적 장부 확인');return null;}):null;
    const items=await listing(read,day,history,errors);
    const data=await tracking;
    if(data){
      const map=new Map(items.map(x=>[x.url,x]));
      for(const g of data.groups)for(const h of g.found){
        if(!h.board)continue;
        const hit=map.get(h.url);
        if(hit){if(!hit.grok)hit.score+=6;hit.grok=true;}
        else{
          const id=key(h.url),old=book.list[id]||previous?.list[id];
          if(old?.closed||old?.low||old?.checked||old?.due&&old.due<day)continue;
          const item={url:h.url,agency:true,stamp:old?.stamp||history.find(r=>r.url===h.url)?.stamp||key('단서/'+h.url),score:15,closed:false,explore:true};
          map.set(h.url,item);items.push(item);
        }
      }
      book.tracked=data.groups.filter(g=>g.ok).reduce((n,g)=>n+g.aliases.length,0);
    }
    if(!items.length&&errors.length&&!Object.values(book.retry).some(t=>t>now))throw Error('외주 목록 대조 미완료');
    const {picked,changed,fresh,waiting,queue}=select(items,book,previous,history,handled,now,spent());
    for(const item of picked){
      book.changes[item.id]={url:item.url,at:now,reason:'상세 확인 중'};
    }
    flush();
    if(picked.length){
      const result=await scout({dir,day,index,save,increment:true,read,choose,remaining:picked.length,
        debit:url=>account.debit(url,picked.find(i=>i.url===url)?.pool||'속보'),past:history,seen:new Set(),links:async()=>[],extra:async()=>picked,find:async()=>[]});
      errors.push(...result.errors);
      for(const item of picked){
        const row=result.rows.find(x=>x.id===item.id),record=result.records.find(x=>x.url===item.url);
        if(record&&!(record.status==='그록 보류'&&result.errors.length))book.list[item.id].checked=now;
        if(row){
          row.priority+=item.fast&&!item.low?4:0;
          row.sourceVersion=key(row.sourceVersion+item.stamp);
        }
        book.changes[item.id]={url:item.url,at:now,row,record,reason:record?'선정 보류':'원문 확인 실패'};
      }
    }
    const scan={at:now,...(scheduled?{via:scheduled,complete:false}:{}),found:items.length,fresh,changed,checked:picked.length,waiting,queue,spent:spent(),errors};
    book.scans.push(scan);
    flush();
    const metrics=week(dir,now,events);
    book.week=metrics.count;
    flush();
    save(path.join(dir,'외주속보.md'),summaryText(book)+'\n'+metrics.lines.join('\n'));
    if(refresh)board({repo,dir,root},[],now);
    if(scheduled){
      scan.complete=true;
      flush();
      save(path.join(dir,'외주예약상태.json'),JSON.stringify({...scheduleState(book,now),at:now,via:scheduled}));
    }
    const rows=Object.values(book.changes).filter(x=>x.row);
    return {결과:errors.length?'일부 확인 필요':'받음',목록후보:items.length,처음발견:fresh,조건변경:changed,상세:scan.checked,
      오늘누적:scan.spent,대기:waiting,선별:rows.length,우선:rows.filter(x=>x.row.estimate?.grade==='우선 검토').length,경고:errors};
  }finally{unlock();}
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  if(process.argv.length!==3||!['--실행','--독립예약'].includes(process.argv[2]))throw Error('외주속보.mjs --실행 또는 --독립예약');
  const repo=shared.공용작업본(fileURLToPath(new URL('../../',import.meta.url)));
  const base=path.join(os.homedir(),'Documents','SYNK-보관함','홍보마케팅');
  try{console.log(JSON.stringify(await scan({repo,root:path.join(base,'웹봇'),dir:path.join(base,'뮤즈'),scheduled:process.argv[2]==='--독립예약'?'독립':'공용'})));}
  catch(e){console.error('외주 조사 실패',e.code||e.message);process.exitCode=1;}
  // 기존 속보를 마친 후에만 별도 집계한다. 공용 수집과 중복 호출하지 않는다.
  if(process.argv[2]==='--독립예약'){
    const dir=path.join(base,'뮤즈');
    try{
      const direct=await collectDirect({dir,save});
      if(direct.at)board({repo,dir,root:path.join(base,'웹봇')});
      console.log(JSON.stringify({직접광고주:direct}));
    }catch(e){console.error('직접 광고주 재확인',e.code||e.message);process.exitCode=1;}
  }
}
