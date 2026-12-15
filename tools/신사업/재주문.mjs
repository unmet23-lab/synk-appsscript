// 후속 제안은 수신인이 없는 내부 초안이다. 전송 수단이나 외부용 계약 조건은 없다.
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
const copy=JSON.parse(readFileSync(new URL('./후속문안.json',import.meta.url),'utf8'));
const day=86400000;
function eligible(c,event,now){
  if(!event||!['name','hotel'].includes(event.kind)||!['ko','en'].includes(event.lang))return false;
  if(event.number!==c.number||!c.kinds.includes(event.kind)||event.proof!==c.proof||
     event.delivered!==true||event.paymentVerified!==true||event.repeatOptIn!==true||event.revoked!==false||
     event.refunded!==false||event.unresolved!==false||event.alreadyProposed!==false||c.state!=='accepted')return false;
  const a=c.acceptedAt,b=Date.parse(event.paymentAt),d=Date.parse(event.deliveredAt),o=Date.parse(event.optInAt);
  return Number.isSafeInteger(a)&&a>0&&a<=b&&b<=d&&d<=now&&o>=a&&o<=now&&
    now-d>=(event.kind==='hotel'?7:0)*day;
}
// 실제 결제와 납품 대조가 연결되기 전 운영 경로는 공급자를 갖지 않는다.
export async function proposals(candidates,now,loadVerified=null){
  if(!loadVerified)return [];
  const out=[],seen=new Set();
  for(const c of candidates){
    if(c.state!=='accepted'||!c.proof||!Array.isArray(c.kinds))continue;
    for(const kind of c.kinds){
      const key=c.number+'/'+kind;
      if(seen.has(key))continue;
      seen.add(key);
      const earlier=await loadVerified(c.number,kind);
      if(earlier?.kind!==kind||!eligible(c,earlier,now))continue;
      const current=await loadVerified(c.number,kind);
      if(!isDeepStrictEqual(earlier,current)||!eligible(c,current,now))continue;
      out.push({kind,lang:current.lang,text:copy[kind][current.lang],reviewOnly:true,send:false});
    }
  }
  return out;
}
export async function illustration(){
  const at=Date.UTC(2026,0,1),list=[];
  for(const lang of ['ko','en']){
    const order={state:'accepted',number:'DEMO',acceptedAt:at,proof:'DEMO',kinds:['name','hotel']};
    list.push(...await proposals([order],at+10*day,async(number,kind)=>({
      number,kind,lang,proof:'DEMO',delivered:true,paymentVerified:true,repeatOptIn:true,
      revoked:false,refunded:false,unresolved:false,alreadyProposed:false,
      paymentAt:new Date(at+1000).toISOString(),deliveredAt:new Date(at+day).toISOString(),optInAt:new Date(at+day).toISOString()
    })));
  }
  return list;
}
