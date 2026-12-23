import {key} from './선별.mjs';
import {plain,boardLinks} from './영상게시판.mjs';
import {specialist,hints,stable} from './전문게시판.mjs';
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
