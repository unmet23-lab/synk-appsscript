// 서버가 오전까지 가져오지 못한 홍보 조사만 PC에서 한 번 보충한다. 외부 발송과 제안서 작성은 하지 않는다.
import path from 'node:path';
import fs from 'node:fs';
import grok from '../lib/그록호출.js';
import {publicUrl,key,verify} from './선별.mjs';
import {safety} from './역할.mjs';
import {radar} from './인계자료.mjs';

const topics={해외영상:'발주사 원문으로 유료 납품물과 예산 및 접수 기한을 확인한 영상 외주. 직원 구인과 개인 전용, 생성형 AI 금지 제외',
  해외기업:'영상 또는 업무 자동화 협력 수요가 명시된 해외 기업의 공식 모집',엔진소식:'영상 및 업무 엔진의 공식 제품 출시와 변경 소식'};
async function search(day,names){
  const prompt=[safety,day+' 기준 최근 7일의 공개 원문만 검색한다. 주제마다 검증할 URL 최대 두 개. 없으면 빈 배열.',
    ...names.map(n=>n+' = '+topics[n]),'각 주제를 키로, 각 값을 [{"url":"https 원문","evidence":"원문 연속 15~90자 인용"}] 꼴로 쓰는 JSON 객체 하나만 답한다.'].join('\n');
  const r=await grok.부르기({프롬프트:prompt,웹:true,턴:14,노력:'low',시간초:185});
  return r.구조답??grok.마지막JSON(r.글);
}

export async function supplement({repo,dir,day,save,find=search,read}){
  const feeds=radar(repo,day,dir);
  const missing=Object.keys(topics).filter(n=>feeds.result[n].오늘새출처===null);
  if(!missing.length)return feeds;
  const file=path.join(dir,'해외보충',day+'.json');
  try{
    const answer=await find(day,missing);
    const rows=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{};
    for(const name of missing){
      const list=answer?.[name];
      if(!Array.isArray(list))continue;
      const links=[];
      for(const row of list.slice(0,2)){
        const url=publicUrl(row?.url),evidence=row?.evidence;
        if(!url||typeof evidence!=='string'||evidence.length<15||evidence.length>90)continue;
        if(feeds.seen.has(key(url)))continue;
        try{
          if(await verify({url,evidence},read)==='근거 일치')links.push(url);
        }catch{}
      }
      if(links.length||!list.length)rows[name]=links;
    }
    fs.mkdirSync(path.dirname(file),{recursive:true});
    save(file,JSON.stringify(rows)+'\n');
    return radar(repo,day,dir);
  }catch{return feeds;}
}
