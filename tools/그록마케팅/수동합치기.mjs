// 운영 원문과 별도로 확인한 속보를 지정한 주소만 합친다. 외부 발송, 검수 승인과 일일 조회 수는 건드리지 않는다.
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL,fileURLToPath} from 'node:url';
import locks from '../lib/backup-primitives.cjs';
import shared from '../lib/공용작업본.js';
import {seoul,key,DAY} from './선별.mjs';
import {loadBook,budget} from './속보장부.mjs';
import {save,summaryText} from './외주속보.mjs';
import {board} from './수주목록.mjs';
import {feedback} from './성과.mjs';
import {week} from './속보성과.mjs';

export function mergeReview(paths,source,id,now=Date.now()){
  const {dir,root}=paths,day=seoul(now);
  const lock=locks.acquireLock(path.join(dir,'.brief.lock'));
  if(!lock)throw Error('조사 진행 중');
  try{
    if(!/^[a-f0-9]{16}$/.test(id)||!/^\d{4}-\d\d-\d\d\.외주속보\.json$/.test(path.basename(source))||
      path.resolve(path.dirname(source))===path.resolve(dir))throw Error('별도 검토 장부 확인');
    const input=loadBook(path.dirname(source),path.basename(source).slice(0,10));
    const x=input?.changes[id],r=x?.record,item=input?.list[id];
    if(!r||!item||item.closed||x.at!==item.checked||!Number.isSafeInteger(x.at)||x.at>now||now-x.at>DAY||
      seoul(x.at)!==input.day||r.url!==x.url||key(r.url)!==id||!item.stamp||item.stamp!==r.stamp||
      !['선별','협업 후보','손익 보류','제외','마감','원문 조건 미충족'].includes(r.status)||
      (r.status==='선별')!==!!x.row||x.row&&(!x.row.sourceVersion||x.row.date!==r.date||x.row.deadline!==r.deadline||
      !Array.isArray(x.row.flags)||JSON.stringify(x.row.estimate)!==JSON.stringify(r.rate))||
      (r.deadline&&r.deadline<day&&r.status!=='마감'))throw Error('원문 대조와 기한 확인');
    const events=[root,path.dirname(root),dir].flatMap(p=>feedback(p,day));
    const {book,flush,spent}=budget(dir,day,save);
    const yesterday=loadBook(dir,seoul(now-DAY));
    const old=book.list[id]||yesterday?.list[id];
    const last=book.changes[id]||yesterday?.changes[id],previous=book.scans.at(-1);
    if(!old||!Number.isSafeInteger(old.first)||!Number.isSafeInteger(item.first)||item.first>x.at||old.closed||old.stamp!==item.stamp||old.checked>x.at||last?.at>x.at||
      events.some(e=>e.id===id))throw Error('최신 조건 또는 진행 기록 확인');
    const duplicate=last?.manual&&last.at===x.at;
    if(duplicate&&(last.record?.status!==r.status||last.row?.sourceVersion!==x.row?.sourceVersion))throw Error('같은 시각의 판정 충돌');
    if(!duplicate){
      book.list[id]={...old,first:Math.min(old.first,item.first),checked:x.at};
      book.changes[id]={...x,manual:true,reason:r.status};
      flush();
    }
    const result=board(paths,[],now);
    const metrics=week(dir,now,events);
    book.week=metrics.count;
    flush();
    if(previous)save(path.join(dir,'외주속보.md'),summaryText(book)+'\n'+metrics.lines.join('\n'));
    return {id,stage:r.status,merged:!duplicate,spent:spent(),urgent:result.summary.urgent};
  }finally{lock();}
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const [source,id,flag]=process.argv.slice(2);
  if(!source||flag!=='--실행')throw Error('수동합치기.mjs <검토 장부 경로> <공고 ID> --실행');
  const base=path.join(os.homedir(),'Documents','SYNK-보관함','홍보마케팅');
  const repo=shared.공용작업본(fileURLToPath(new URL('../../',import.meta.url)));
  console.log(mergeReview({repo,dir:path.join(base,'뮤즈'),root:path.join(base,'웹봇')},source,id));
}
