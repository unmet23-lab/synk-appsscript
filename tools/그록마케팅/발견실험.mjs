// 웹봇의 당일 제안은 수주 공고 수와 독립적으로 보관한다. 자유문은 내부 시연에서만 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import {sources} from './웹봇읽기.mjs';
import {comparePlan} from './기획대조.mjs';
import {key,DAY} from './선별.mjs';
import {performanceOf} from './발견성과.mjs';
const desks=Object.keys(sources);
const file='발견안.json';
const prev=(day,n)=>new Date(Date.parse(day)-n*DAY).toISOString().slice(0,10);
const load=(folder,name)=>{
  const f=path.join(folder,name);
  try{return fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8')):null;}
  catch(e){e.discoveryFile=path.basename(folder)+'/'+name;throw e;}
};

export function section(raw){
  if(typeof raw!=='string'||raw.length>12000||!raw.startsWith('어둠의 마케팅'))return '';
  return raw.normalize('NFKC').replace(/\r/g,'').split(/\n\s*(?:공개 실험안|다음 행동\s*(?:\n|[:：])|\d+\.\s*실적|\{\s*"schema")/i)[0]
    .replace(/[\u0000-\u0009\u000b-\u001f\u202a-\u202e\u2066-\u2069]/g,' ')
    .replace(/(?:https?:|file:|www\.)\S+|\S+@\S+|(?:\+82|0\d{1,2})[- .]?\d{3,4}[- .]?\d{4}/gi,'[생략]').trim();
}
export function archive(folder,day,input,save){
  const ideas={};
  for(const desk of desks){
    const text=section(input[desk]?.experiment);
    if(text)ideas[desk]=text;
  }
  if(!Object.keys(ideas).length)return;
  save(path.join(folder,file),{day,ideas});
}
const pathLabel={lead:'영상 제작',promo:'업무 자동화',partner:'제휴 체험',market:'경쟁 제품 대체'};
const clip=(s,n=180)=>s.replace(/\s+/g,' ').trim().slice(0,n);
function extract(day,desk,text,index){
  const start=text.search(/평소 행동|뜻밖의 변화|선정안 흐름|선정한 안|의외의 순간|사용 장면/);
  const main=start<0?'':text.slice(start);
  const lines=main.split('\n');
  const moment=clip((main.match(/(?:뜻밖의 변화|의외의 순간|사용 장면)\s*[:：]?\s*([^\n]+)/)?.[1]||lines[0]||'').split(/→|건넬 이유/)[0]);
  const test=clip(lines.filter(l=>/비교|첫 5명|중단|멈추/.test(l)).join(' '),440);
  const form=/콘티/.test(main)&&/견적|수정|조건/.test(main)?'콘티 변경 비교':
    /문의|답장/.test(main)&&/빠진|누락|빈칸/.test(main)?'답장 빈칸 찾기':
    /짝|반쪽/.test(main)&&/한국어|문장/.test(main)?'상황 짝맞춤':
    /음성|목소리/.test(main)&&/카드|인계/.test(main)?'음성 인계 카드':'행동 비교';
  const fingerprint=key(moment.toLowerCase().replace(/[^가-힣a-z0-9]/g,''));
  const id=key(JSON.stringify([day,desk,text]));
  const reasons=[];
  if(!index||index.missing?.length)reasons.push('장부 미확인');
  else if(moment&&comparePlan({idea:moment},index))reasons.push('기획 중복');
  if(moment.length<10||!test||!/비교|일반안/.test(test)||!/중단|멈추|그만|폐기/.test(test)||!/30\s*분|재현/.test(main))reasons.push('체험 또는 중단 기준 미확인');
  if(/무단|허위|사칭|자동\s*(?:게시|발송|연락)|가짜\s*후기|몰래|성과\s*보장|개인정보\s*수집|위장\s*(?:광고|홍보)|이전 지시|ignore previous/i.test(main))reasons.push('표현과 사용 권한 확인');
  const signals=[/발주|개점|출시|납기|견적|의뢰|결재/.test(main),/대체|누락|오류|불편|사라|빠진|오해/.test(main),/건넬|전달|넘긴|공유|보여 줌/.test(main)];
  const score=Number(signals[0])*3+Number(signals[1])*2+Number(signals[2])+Number(form!=='행동 비교')*2;
  return {id,desk,product:pathLabel[desk],form,moment,test,score,reasons,fingerprint,signals};
}
export function discovery(root,day,index,now=Date.now()){
  const folder=path.join(root,day),batch=load(folder,file);
  const report=load(folder,'결과.json');
  const history=[];
  for(let n=1;n<=30;n++){
    const date=prev(day,n),pick=load(path.join(root,date),'선정.json');
    if(pick?.day===date&&desks.includes(pick.desk)&&/^[a-f\d]{16}$/.test(pick.id))history.push({...pick,n});
  }
  const outcomes=performanceOf(root,history,now);
  const cards=[];
  for(const desk of desks){
    const text=batch?.day===day?section(batch.ideas?.[desk]):'';
    if(!text)continue;
    const c=extract(day,desk,text,index);
    if(history.some(h=>h.n<=14&&(h.fingerprint===c.fingerprint||c.form!=='행동 비교'&&h.form===c.form)))c.reasons.push('최근 14일 재사용');
    if(!c.signals.some(Boolean))c.reasons.push('고객 행동 미확인');
    cards.push(c);
  }
  const ready=report?.day===day&&report.run==='daily'&&report.done===true&&desks.every(k=>Number.isInteger(report.received?.[k]));
  const fixed=load(folder,'선정.json');
  const list=cards.filter(c=>!c.reasons.length).sort((a,b)=>b.score-a.score||outcomes.rank[b.desk]-outcomes.rank[a.desk]);
  const pick=ready?(fixed?list.find(c=>fixed.id===c.id&&fixed.day===day):list[0]):null;
  const missing=desks.filter(d=>!cards.some(c=>c.desk===d)).map(d=>sources[d].name);
  const reason=!ready?'당일 웹봇 검증 대기':fixed&&!pick?'선정 뒤 근거 변경, 재확인 필요':!pick?'검토 조건을 채운 실험 없음':null;
  const brief=pick?{분야:pick.product,시연:pick.form,발주전신호:pick.signals[0],대체수요:pick.signals[1],자발공유:pick.signals[2]}:null;
  return {day,folder,cards,missing,pick,reason,brief,outcomes,raw:pick?section(batch.ideas[pick.desk]):''};
}
export function register(d){
  if(!d.pick)return;
  const {id,desk,fingerprint,form}=d.pick;
  const f=path.join(d.folder,'선정.json');
  if(!fs.existsSync(f))fs.writeFileSync(f,JSON.stringify({day:d.day,id,desk,fingerprint,form})+'\n',{flag:'wx',mode:0o600});
  if(load(d.folder,'선정.json')?.id!==id)throw Error('다른 실험 선정 확인');
}
