// 일일 보고서 원본은 그대로 둔다. 시간별 확인 내역과 일일 조사가 같은 .brief.lock 안에서 이 장부를 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import {key,publicUrl} from './선별.mjs';
import {isBoard} from './영상게시판.mjs';
export const liveFile=(dir,day)=>path.join(dir,day+'.외주속보.json');
export const readFile=file=>fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;
export function loadBook(dir,day){
  const data=readFile(liveFile(dir,day));
  if(!data)return null;
  if(data.day!==day||!Number.isSafeInteger(data.base)||data.base<0||!Array.isArray(data.charges)||!data.changes||!Array.isArray(data.scans)||!data.list)throw Error('외주 속보 장부 형식 확인');
  for(const [id,x] of Object.entries(data.changes)){
    if(!x||!isBoard(x.url)||publicUrl(x.url)!==x.url||key(x.url)!==id||
      x.row&&(x.row.id!==id||x.row.url!==x.url||!Array.isArray(x.row.tags)))throw Error('외주 속보 원문 확인');
  }
  return data;
}
export const focused=['대행사','긴급','탐색'];
export const focusCount=b=>b.charges.filter(x=>focused.includes(x.kind)).length;
export const hourOf=now=>new Date(now+9*3600000).getUTCHours();
export function budget(dir,day,save){
  const file=liveFile(dir,day);
  const main=readFile(path.join(dir,day+'.영상의뢰.json'));
  const prior=readFile(path.join(dir,day+'.발주관찰.json'))?.records||[];
  // 도입 전 별도 수동 검증이 있었던 날의 원문도 합산한다.
  const used=Number(main?.checked||0)+(main?.observed==null?prior.length:0);
  if(!Number.isSafeInteger(used)||used<0)throw Error('상세 대조 횟수 확인');
  const book=loadBook(dir,day)??{day,base:used,charges:[],changes:{},list:{},scans:[]};
  const flush=()=>save(file,JSON.stringify(book)+'\n');
  const spent=()=>Math.max(used,book.base+book.charges.length);
  const debit=(url,kind='기본')=>{
    const special=focusCount(book);
    if(spent()>=30||(focused.includes(kind)?special>=20:spent()-special>=10))throw Error('일일 상세 한도');
    book.charges.push({id:key(url),kind});
    flush(); // 읽기 전에 기록한다. 중단이나 재시작으로 같은 몫을 두 번 쓰지 않는다.
  };
  return {book,flush,spent,debit,main,prior};
}
export function combine(batch,live){
  if(!live)return batch;
  const changes=Object.entries(live.changes);
  if(!changes.length)return batch;
  const map=new Map((batch?.rows||[]).map(x=>[x.id,x]));
  for(const [id,v] of changes){
    if(v.row)map.set(id,v.row);
    else map.delete(id);
  }
  const rows=[...map.values()].sort((a,b)=>(b.priority??-10)-(a.priority??-10));
  const stats=structuredClone(batch?.stats||{});
  const checked=live.charges.filter(c=>c.kind==='속보'||focused.includes(c.kind)).length;
  stats.속보={received:checked,checked,matched:changes.filter(([,v])=>v.row&&!v.manual).length};
  const manual=changes.filter(([,v])=>v.manual);
  if(manual.length)stats.별도대조={received:manual.length,checked:manual.length,matched:manual.filter(([,v])=>v.row).length};
  return {...batch,day:live.day,rows,stats,checked:(batch?.checked||0)+checked,received:(batch?.received||0)+checked};
}
