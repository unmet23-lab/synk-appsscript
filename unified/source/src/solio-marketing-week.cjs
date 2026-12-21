'use strict';

// Only local data. A tracking key identifies a placement, never a person.
const {hash}=require('./solio-ops-sources.cjs');
const {validDay}=require('./solio-order-shop.cjs');
const {currency,payments}=require('./solio-ops-sales-balance.cjs');
const keyFor=(date,channel,item)=>'m-'+hash(JSON.stringify([date,channel,item.상품,item.질문])).slice(0,20).match(/.{4}/g).join('-');
const split=(rows,field)=>{
  const out=new Map();
  for(const row of rows){
    if(!out.has(row[field]))out.set(row[field],[]);
    out.get(row[field]).push(row);
  }
  return out;
};

// One public URL per key and vice versa. Multiple observation days are expected.
function impressions(notes,posts,{today,address,number}){
  const urlByKey=new Map(),keyByUrl=new Map(),bad=new Set(),samples=new Map();
  for(const r of notes){
    if(r.구분!=='조회')continue;
    const key=r.주제,p=posts.get(key),url=address(r.주소);
    if(!p||p.채널!==r.채널||!url||r.방식!=='누적'||!validDay(r.확인일)||r.확인일<p.게시일||r.확인일>today)continue;
    if(urlByKey.has(key)&&urlByKey.get(key)!==url)bad.add(key);
    if(keyByUrl.has(url)&&keyByUrl.get(url)!==key){bad.add(key);bad.add(keyByUrl.get(url));}
    keyByUrl.set(url,key);urlByKey.set(key,url);
    if(!samples.has(key))samples.set(key,new Map());
    const s=samples.get(key);
    if(s.has(r.확인일)||number(r.반응)===null)bad.add(key);
    s.set(r.확인일,number(r.반응));
  }
  const out=new Map();
  for(const [key,series] of samples){
    const days=[...series].sort(([a],[b])=>a.localeCompare(b));
    if(bad.has(key)||days.some(([,v],i)=>i&&v<days[i-1][1]))continue;
    const [date,count]=days.at(-1);
    out.set(key,date+' 누적 조회 '+count+'회'+(days.length>1?' (직전 측정 이후 '+(count-days.at(-2)[1])+'회)':''));
  }
  return out;
}

function receipts(rows,deals,posts,today){
  const transactions=split(rows,'거래번호'),byDeal=split(rows,'건번호'),out=new Map();
  const disputed=new Set();
  for(const r of rows){
    if(!r.거래번호?.trim()||transactions.get(r.거래번호).length!==1)disputed.add(r.건번호);
    if(r.원거래번호)for(const parent of transactions.get(r.원거래번호)||[]){
      if(parent.건번호!==r.건번호){disputed.add(parent.건번호);disputed.add(r.건번호);}
    }
  }
  for(const d of deals){
    if(!d.key||d.stage!=='매출확인')continue;
    const group=byDeal.get(d.id)||[],code=group[0]?.통화,money=code&&currency(code);
    if(!out.has(d.key))out.set(d.key,[]);
    let text='대조 필요';
    if(money&&!disputed.has(d.id)&&group.every(r=>r.날짜>=posts.get(d.key).게시일)){
      const result=payments(group,code,money,{today},{date:validDay});
      if(!result.error)text=money.show(result.paid);
    }
    out.get(d.key).push(d.id+' '+text);
  }
  return out;
}

// Evaluate only the seven complete days following publication. Never compare
// a fresh post against an older one or infer conversion rates from click counts.
function schedule({today,materials,channel,posts,events,plus,excluded=new Set(),eligible=()=>true}){
  const first=plus(today,-((new Date(today).getUTCDay()+6)%7));
  const byKey=split(events,'게시키'),scores=[],slots=[];
  for(const item of materials){
    let visits=0,trials=0,n=0;
    for(let i=8;i<=35;i++){
      const day=plus(first,-i),key=keyFor(day,channel,item),post=posts.get(key);
      if(!post||post.게시일!==day||post.상품!==item.상품||post.채널!==channel)continue;
      const dates=split(byKey.get(key)||[],'날짜');
      const rows=Array.from({length:7},(_,j)=>dates.get(plus(day,j+1)));
      if(rows.some(a=>a?.length!==1||![a[0].방문,a[0].체험].every(s=>typeof s==='string'&&/^(0|[1-9]\d{0,11})$/.test(s))))continue;
      n++;
      for(const [r] of rows){visits+=Number(r.방문);trials+=Number(r.체험);}
    }
    scores.push({item,n,visits,trials});
  }
  const ranked=scores.filter(s=>s.n>=2&&s.visits>=20).sort((a,b)=>b.trials/b.n-a.trials/a.n);
  const best=ranked[0],last=ranked.at(-1);
  const takenOn=date=>excluded.has(date)||[...posts.values()].some(p=>p.게시일===date&&p.채널===channel);
  const learn=best&&best.item.상품===last.item.상품&&best.trials/best.n>last.trials/last.n;
  const replaceDay=learn&&Array.from({length:7},(_,i)=>plus(first,i)).find(d=>
    eligible(d)&&materials[Math.floor(Date.parse(d)/86400000)%materials.length]===last.item);
  const planned=replaceDay&&replaceDay>=today&&!takenOn(replaceDay);
  const result=planned?'글당 체험 열기가 많았던 질문을 한 번 더 시험합니다. '+best.item.질문+
    ' ('+best.n+'편에서 '+best.trials+'회)':learn?'이번 주 남은 교체 자리가 없어 기존 편성을 유지합니다.':'비교 자료가 부족하거나 차이가 없어 소재를 골고루 시험합니다.';
  const lines=[channel+'  '+result,'월요일마다 게시 다음 날부터 7일이 온전히 기록된 글을 비교합니다. 소재별 최소 두 편, 방문 20회가 필요합니다.'];
  for(const s of scores)lines.push(s.item.질문+'  비교 가능 '+s.n+'편  '+(s.n?'방문 '+s.visits+'회  체험 '+s.trials+'회':'측정 대기'));
  if(materials.length)for(let i=0;i<8;i++){
    const date=plus(today,i),index=Math.floor(Date.parse(date)/86400000)%materials.length;
    const item=materials[index],chosen=planned&&date===replaceDay?best.item:item;
    const key=keyFor(date,channel,chosen);
    const taken=takenOn(date);
    slots.push({date,channel,key,taken,item:chosen,link:chosen.주소+'?from='+key,
      angle:chosen!==item?'결과 예시부터 보여 주세요.':'고객이 남긴 질문부터 보여 주세요.'});
  }
  return {result,lines,slots};
}
module.exports={impressions,receipts,schedule,keyFor};
