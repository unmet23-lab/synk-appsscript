'use strict';
const {fail}=require('./solio-member-file.cjs');
const MIN=60000,DAY=86400000;
const formats=new Map();
const pad=n=>String(n).padStart(2,'0');
const dates=new Map();
function local(ms,zone){
  if(!formats.has(zone))formats.set(zone,new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}));
  return formats.get(zone).format(ms);
}
const dayKey=(ms,zone)=>local(ms,zone).slice(0,10);
const add=(date,days)=>new Date(Date.parse(date+'T00:00:00Z')+days*DAY).toISOString().slice(0,10);
const weekday=date=>(new Date(date+'T00:00:00Z').getUTCDay()+6)%7;
function wallTime(date,time,zone){
  if(!/^\d{4}-\d\d-\d\d$/.test(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw fail('VALUE');
  const naive=Date.parse(date+'T'+time+'Z'),key=zone+date;
  if(!Number.isFinite(naive))throw fail('VALUE');
  if(!dates.has(key)){
    const offsets=new Set();
    for(const hr of [-24,0,12,24,48]){
      const t=Date.parse(date+'T00:00Z')+hr*60*MIN;
      offsets.add(Date.parse(local(t,zone).replace(' ','T')+'Z')-t);
    }
    if(dates.size>1024)dates.clear();
    dates.set(key,[...offsets]);
  }
  const exact=dates.get(key).map(off=>naive-off).filter(t=>local(t,zone)===date+' '+time);
  if(exact.length!==1)throw fail('VALUE');
  return exact[0];
}
const counts={한:1,하나:1,두:2,둘:2,세:3,셋:3,네:4,넷:4,다섯:5,여섯:6,일곱:7,여덟:8,아홉:9,열:10,열한:11,열두:12};
function parse(text,{now,zone}){
  let s=text.normalize('NFKC').replace(/\s+/g,' ').trim().replace(/(?<![가-힣])(?:((?:오전|오후|낮|밤|아침|새벽|저녁))\s*)?(열\s*한|열\s*두|하나|둘|셋|넷|일곱|여덟|아홉|여섯|다섯|한|두|세|네|열)\s*시(?=$|[\s\d:.,!?]|에|반|간|부터|까지)/g,(_,part,word)=>(part||'')+String(counts[word.replace(' ','')])+'시');
  let date=dayKey(now,zone),explicit=false,minutes=60,start=null;
  const duration=s.match(/(?:(\d+)\s*시간(?:\s*(반|\d+\s*분))?|(\d+)\s*분)\s*(뒤|후|동안|간|짜리)(?=$|[\s.,!?]|에)/);
  if(duration){
    const n=Number(duration[1]||0)*60+(duration[2]==='반'?30:parseInt(duration[2]||duration[3]||'0',10));
    if(/뒤|후/.test(duration[4]))start=Math.ceil(now/MIN)*MIN+n*MIN;
    else if(n>0&&n<=1440)minutes=n;
    s=s.replace(duration[0],' ');
  }
  const absolute=s.match(/(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일|(\d{4})[-.](\d{1,2})[-.](\d{1,2})/);
  const rel=s.match(/오늘|내일|모레|글피/);
  const dow=s.match(/(?:(다다음|다음|이번)\s*주\s*)?([월화수목금토일])요일/);
  if(absolute){
    const suffix='-'+pad(absolute[2]||absolute[5])+'-'+pad(absolute[3]||absolute[6]);
    let y=Number(absolute[1]||absolute[4]||date.slice(0,4));
    if(!absolute[1]&&!absolute[4]&&y+suffix<date)y++;
    date=y+suffix;explicit=true;s=s.replace(absolute[0],' ');
  }else if(rel){
    date=add(date,['오늘','내일','모레','글피'].indexOf(rel[0]));explicit=true;s=s.replace(rel[0],' ');
  }else if(dow){
    const diff='월화수목금토일'.indexOf(dow[2])-weekday(date);
    date=add(date,diff+(dow[1]?['이번','다음','다다음'].indexOf(dow[1])*7:diff<0?7:0));explicit=true;
    s=s.replace(dow[0],' ');
  }
  const clock=s.match(/(오전|오후|아침|낮|저녁|밤|새벽)?\s*(\d{1,2})\s*(?:시(?!간)(?:\s*(반|\d{1,2}\s*분))?|:\s*(\d{2}))(?:\s*에)?/);
  if(clock&&!start){
    const part=clock[1],m=clock[3]==='반'?30:parseInt(clock[3]||clock[4]||'0',10);
    let h=Number(clock[2]);
    const clear=part?h>=1&&h<=12:clock[4]!=null||h===0||h>12;
    if(part)h=h%12+(/오후|낮|저녁/.test(part)||part==='밤'&&h>=6&&h<12?12:0);
    if(clear&&m<60&&h<24){
      try{start=wallTime(date,pad(h)+':'+pad(m),zone);if(!explicit&&start<=now)start=null;}catch{start=null;}
    }
    s=s.replace(clock[0],' ');
  }
  const tail=s.match(/(?:^|\s)(\d{1,4})\s*분\s*$/);
  if(tail&&Number(tail[1])>0&&Number(tail[1])<=1440){minutes=Number(tail[1]);s=s.slice(0,tail.index);}
  const title=s.replace(/^(?:솔리오(?:야)?|치프|에)\s*/,'').replace(/\s*(?:일정(?:으로)?\s*)?(?:잡아|등록해|예약해|추가해|넣어|기록해|알려|저장해|정해)\s*(?:줘|주세요|줄래)?[.!?]*$/,'').replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim();
  return {title,start,minutes};
}
const overlap=(busy,a,b)=>busy.some(p=>a<p.end&&p.start<b);
const workday=(date,off)=>weekday(date)<5&&!off.includes(date);
function point(date,n,zone){
  try{return wallTime(date,pad(Math.floor(n/60))+':'+pad(n%60),zone);}catch{return null;}
}
function options({start,minutes,before,after,zone,now,busy,preference,daysOff=[]}){
  const fits=t=>t>now&&(t===start||t-before*MIN>=now)&&!overlap(busy,t-before*MIN,t+(minutes+after)*MIN);
  const conflict=!fits(start),slots=conflict?[]:[start],day=dayKey(start,zone);
  for(let i=0;i<=7&&slots.length<2;i++){
    const date=add(day,i);if(!workday(date,daysOff))continue;
    const halves=[[],[]];
    for(let m=540;m<1080;m+=30){
      const a=m-before,b=m+minutes+after;
      if(a<540||b>1080||a<780&&b>720)continue;
      const t=point(date,m,zone);
      if(t===null||!fits(t)||t===start)continue;
      const half=m<720?0:1;
      halves[half].push({t,rank:Math.abs(m-(half?990:600))});
    }
    halves.forEach(list=>list.sort((a,b)=>a.rank-b.rank||a.t-b.t));
    if(preference==='pm')halves.reverse();
    for(const v of [halves[0][0],halves[1][0],halves[0][1],halves[1][1]])if(v&&slots.length<2)slots.push(v.t);
  }
  return {conflict,slots};
}
function prepare({start,before,zone,now,busy,daysOff=[]}){
  const target=dayKey(start,zone),limit=start-before*MIN;
  const back=n=>{let d=target;for(let i=0;i<90&&n>0;i++){d=add(d,-1);if(workday(d,daysOff))n--;}return d;};
  let cursor=now;
  const first=dayKey(now,zone),out=[];
  for(const [key,offset,duration] of [['brief',4,20],['quote',2,30],['review',1,15]]){
    const ideal=back(offset),from=ideal<first?first:ideal;
    let found=null;
    for(let date=from;date<=target&&cursor<limit&&!found;date=add(date,1)){
      if(!workday(date,daysOff))continue;
      for(let m=540;m+duration<=1080;m+=5){
        if(m<780&&m+duration>720)continue;
        const t=point(date,m,zone);
        if(t&&t>=cursor&&t+duration*MIN<=limit&&!overlap(busy,t,t+duration*MIN)){found=t;break;}
      }
    }
    cursor=found?found+duration*MIN:limit;
    out.push({key,start:found,end:found?cursor:null});
  }
  return out;
}
module.exports={dayKey,wallTime,options,parse,prepare};
