// 기획 원문은 PC에서만 대조한다. 확인된 중복은 작성 전에 빼고, 비슷한 기획은 사람이 구별할 수 있게 남긴다.
import fs from 'node:fs';
import path from 'node:path';
import {publicUrl,key} from './선별.mjs';

const ledgers=['LAB','synkbrief','yuhobuilds','수요장부'];
const plain=s=>String(s??'').normalize('NFKC').toLowerCase()
  .replace(/\[([^\]]+)\]\([^)]+\)|https?:\/\/\S+/gu,(_,title)=>title||' ')
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const words=s=>new Set(plain(s).split(' ').filter(x=>x.length>=2));
const compact=s=>plain(s).replaceAll(' ','');
const canonical=s=>{
  const url=publicUrl(s);
  return url?key(url.replace(/\/$/,'')):'';
};
export function plans(repo){
  const entries=[],missing=[];
  for(const name of ledgers){
    let raw;
    try{raw=fs.readFileSync(path.join(repo,'docs','마케팅','기획장부',name+'.md'),'utf8');}
    catch{missing.push(name);continue;}
    for(const [index,line] of raw.split(/\r?\n/).entries()){
      if(!/^\s*(?:\||[-*] |\d+[.)] |#{2,4} )/.test(line)||line.length<10)continue;
      const status=/버림|폐기|취소됨|채택 안 함/.test(line)?'버림':/게시 완료|발행 완료|\|\s*게시\s*\||게시결과\.json/.test(line)?'게시':
        /완성|제작중|고름|예약 완료/.test(line)?'기획됨':'기록';
      const urls=[...line.matchAll(/https?:\/\/[^\s)<>|\]]+/g)].map(x=>canonical(x[0])).filter(Boolean);
      const text=compact(line);
      if(text.length>=7||urls.length)entries.push({name,line:index+1,status,urls,text,tokens:words(line)});
    }
  }
  return {entries,missing};
}
export function comparePlan(card,index){
  if(!index)return null;
  const url=canonical(card.url),idea=compact(card.idea),tokens=words(card.idea);
  let best=null;
  for(const e of index.entries){
    const exact=!!url&&e.urls.includes(url);
    const matches=idea.length>=9&&e.text.includes(idea);
    let hit=0;
    if(!matches&&!exact&&tokens.size>=4)for(const w of tokens)if(e.tokens.has(w))hit++;
    const similar=hit>=4&&hit/tokens.size>=0.75;
    if(!matches&&!exact&&!similar)continue;
    const level=matches?'같은 기획':exact?'같은 출처':'유사 기획';
    const score=(matches?6:exact?4:1)+(e.status==='버림'?1:0);
    if(!best||score>best.score)best={score,level,name:e.name,line:e.line,status:e.status};
  }
  if(best)return best;
  return index.missing.length?{level:'원문 미확인',name:index.missing.join(', ')}:null;
}
export function screen(cards,index){
  return cards.map(c=>{
    const plan=comparePlan(c,index);
    return plan?{...c,watch:true,plan}:c;
  });
}
export function planText(plan){
  return plan?plan.level+' ('+plan.name+(plan.line?' '+plan.line+'행, '+plan.status:'')+')':'';
}
