'use strict';
// AI 구독 계정판의 요금표(10-19 3차). 앱 안 기본 사본과 synk.im 갱신본 가운데 서비스마다 더 최근에 확인한 쪽을 쓴다.
// 화면(subscriptions.mjs)은 확인한 지 60일이 지난 서비스의 금액과 결제 주기를 말하지 않는다.
// 갱신본은 고정 주소에서 받기만 한다(사용 기록·계정은 보내지 않는다). 출처는 앱 안 공식 안내 열쇠(HELP_LINKS)로만 가리켜
// 받은 파일이 새 주소를 열게 하지 못하고, 문장은 앱이 만든다(받은 파일에는 숫자·날짜·정해진 낱말만 있다).
const PRICES_URL='https://synk.im/desktop/ai-prices.json';
const MAX_BYTES=32*1024,DAY=864e5,FLOOR=new Date(2026,0,1).getTime(),DEAL_DAYS=62;
// 서비스마다 받을 요금제 열쇠(계정판이 읽는 요금제 이름을 소문자·기호 없이)와 출처로 쓸 수 있는 공식 안내 열쇠.
const PLAN_KEYS=Object.freeze({claude:['pro','max5x','max20x'],gpt:['prolite','pro','promax'],higgsfield:['starter','plus','ultra'],typecast:['free','lite','plus'],gemini:['plus','pro','ultra5x','ultra20x','family']});
const SOURCES=Object.freeze({claude:['claude-plans'],gpt:['gpt-api-credits'],higgsfield:['higgsfield-pricing','higgsfield-annual'],typecast:['typecast-api-pricing'],gemini:['gemini-plans']});
// synk.im 공개본은 서비스·출처를 짧은 부호로 적는다. synk.im 배포 점검(.github/site-check/check.mjs)이 공개 파일의 제작 도구 이름을,
// 공개 도구(tools/공개.js)가 더한 줄의 AI 이름을 막기 때문이다(10-19 첫 게시 미리 보기에서 걸림). 부호는 이 표로만 풀고, 앱 안 기본 사본은 이름 그대로다.
const WIRE_SERVICES=Object.freeze({s1:'claude',s2:'higgsfield',s3:'typecast',s4:'gpt',s5:'gemini'});
const WIRE_SOURCES=Object.freeze({'s1-plans':'claude-plans','s2-pricing':'higgsfield-pricing','s2-annual':'higgsfield-annual','s3-api':'typecast-api-pricing','s4-credits':'gpt-api-credits','s5-plans':'gemini-plans'});
const swap=o=>Object.freeze(Object.fromEntries(Object.entries(o).map(([k,v])=>[v,k])));
const SERVICE_WIRE=swap(WIRE_SERVICES),SOURCE_WIRE=swap(WIRE_SOURCES);
// 앱 안 기본 사본(10-19 공식 요금표를 앱 안 브라우저로 직접 확인, 12-17 공식 안내를 다시 읽어 금액이 그대로인 서비스는 확인한 날만 고쳤다). month: 월 결제 한 달, year: 연간 결제 1년 치(없으면 연간 결제가 없다), credits: 한 달 크레딧.
// 금액은 공식 기본값(세전)이고, krVat는 한국 결제에 붙는 부가세율이다 — 화면은 한국 결제 값(기본값 × (1 + krVat))을 「한국 결제 · 부가세 포함」으로 보인다(3차 시안 검수 P2-4).
const DEFAULT_PRICES=Object.freeze({
  schemaVersion:1,kind:'synk-ai-prices',
  services:{
    // claude.com 요금표: 기본값 Pro 월 $20 · 연간 1년 치 $200(한 달 $17꼴), Max 5x $100(「$100부터」), 결제 주기는 Pro 월간·연간, Max 둘은 월간만.
    // Max 20x $200은 Anthropic 도움말 11049741(「Max 20x: $200 per month」, 같은 날 2차 검수 확인). 한국에서 열면 페이지가 「Prices include 10% VAT」와 함께 $22 · $220 · $110부터로 덧씌워 보인다(카드 원래 값 `data-original-text` $20 · $200 · $100부터).
    // apiCredit(10-28): Max 요금제에 매달 딸려 Console 조직에 들어오는 API 크레딧(달러) — 공식 안내 「API credits for Max and Team plans」(HELP_LINKS claude-api-credits)를
    // 10-28에 확인했다(Max 5x $100 · Max 20x $200, 결제 주기마다 들어와 그 끝에 사라짐, Pro는 없음). 요금과 같은 요금제 사실이라 같은 60일 문을 따른다.
    // 12-17 다시 확인: claude.com/pricing은 Free · Pro · Max · Ultra 네 카드로 Pro 월 $20 · 연간 $200(한 달 $17), Max 월 $100, Ultra 월 $200(가입 주소 plan=max_20x)이고
    // Max · Ultra는 월간만, 「Prices shown don't include applicable tax」다. API 크레딧 안내도 Max $100 · Ultra $200 · Pro 없음 그대로다.
    claude:{checked:'2026-12-17',source:'claude-plans',currency:'USD',tax:'excluded',krVat:0.1,plans:{pro:{month:20,year:200},max5x:{month:100,apiCredit:100},max20x:{month:200,apiCredit:200}}},
    // GPT(10-29): Pro 요금제에 결제 주기마다 딸려 API 조직에 들어오는 API 크레딧(달러)만 둔다 — 공식 안내 「API credits benefit for eligible ChatGPT subscriptions」
    // (HELP_LINKS gpt-api-credits, 10-29 확인: Pro 100 · 200 · 500이 $100 · $200 · $500, 결제 주기 끝에 사라짐, Plus는 없음). ChatGPT 구독은 한국에서 원화 현지 가격으로
    // 결제돼(공식 「다중 통화 요금 청구」) 달러 월 요금(month)은 두지 않는다 — 그래서 GPT 줄은 지금처럼 공식 요금으로 셈하지 않는다.
    // 요금제 열쇠는 Codex가 주는 이름이다: pro = Pro 200(이 PC의 Pro 200 두 계정이 pro로 읽힘), prolite · promax = 그 아래 · 위 등급(Codex 0.165 요금제 목록, Codex 화면 이름 Pro Standard · Pro Max).
    // 12-17 다시 확인: 같은 안내가 Pro 100 · 200 · 500에 결제 주기마다 $100 · $200 · $500, 주기 끝에 사라짐, Plus 없음 그대로다.
    gpt:{checked:'2026-12-17',source:'gpt-api-credits',currency:'USD',tax:null,plans:{prolite:{apiCredit:100},pro:{apiCredit:200},promax:{apiCredit:500}}},
    // higgsfield.ai 요금표(세금 별도): 월 결제 Starter $19 · Plus $59 · Ultra $129, 연간 결제는 한 달 $19 · $47 · $99(Starter는 차이 없음), 한 달 크레딧 270 · 1,200 · 3,000(Ultra는 6,000 · 9,000 등급도 있다).
    // 도움말 「Can I switch between monthly and annual billing?」: 연간 결제에서 월 결제로는 못 돌아온다(annualLock).
    // 12-17 다시 볼 때 공식 pricing.md(12-16 갱신)는 월 결제 $19 · $59 · $129와 크레딧은 같지만 Plus · Ultra에 첫 달 할인가와 연간 할인가(1년 치 $360 · $540)를 붙였다.
    // 할인이 언제 끝나는지 안내가 없어 확인한 날을 그대로 둔다(12-15부터 Higgsfield는 결제하지 않는다) — 60일 문이 지나면 금액을 말하지 않는다.
    higgsfield:{checked:'2026-10-19',source:'higgsfield-pricing',currency:'USD',tax:'excluded',annualLock:true,plans:{starter:{month:19,year:228,credits:270},plus:{month:59,year:564,credits:1200},ultra:{month:129,year:1188,credits:3000}}},
    // typecast.ai API 요금표(계정판은 API 키로 읽는다): 무료 $0 · 라이트 $15 · 플러스 $280, 한 달 크레딧 15,000 · 200,000 · 4,000,000. API 요금제에는 연간 결제가 없다(연간 10% 할인은 스튜디오 요금제).
    // 12-17 다시 확인: 같은 쪽이 무료 $0 · 라이트 $15 · 플러스 $280, 한 달 15,000 · 200,000 · 4,000,000 크레딧 그대로이고 API 요금제의 연간 결제 안내는 없다.
    typecast:{checked:'2026-12-17',source:'typecast-api-pricing',currency:'USD',tax:null,plans:{free:{month:0,credits:15000},lite:{month:15,credits:200000},plus:{month:280,credits:4000000}}},
    // Gemini(11-02): 한국 요금표(gemini.google/kr/subscriptions, 앱 안 브라우저로 한국에서 확인) — Plus ₩7,500 · Ultra 5x ₩119,000 · Ultra 20x ₩300,000(월, 부가세 포함 원화).
    // Pro는 로그인 계정이 이미 Pro라 그 쪽에 금액이 보이지 않아 월 요금을 두지 않는다(크레딧만). 열쇠는 계정판 요금제 이름(회원이 고른다 — agy는 등급을 알려 주지 않는다).
    // flowCredits: 매달 딸려 오는 Google Flow 크레딧(같은 쪽 · Flow 도움말 16526234 — 결제 주기 시작에 다시 차고 이월 없음, 날마다 주는 50개는 빼고 센다).
    // apiCredit: 매달 쌓이는 Google Cloud 크레딧 — 요금이 원화여도 apiCredit은 늘 달러다. AI Studio 안내 「Use Your Google AI Plan Credits in AI Studio」(10-13 갱신, HELP_LINKS gemini-api-credits):
    // Pro $10 · Ultra 5x $40 · Ultra 20x $100, 받은 날부터 12개월(쌓인다), Plus는 없다. 쓰려면 AI Studio 선불 결제와 개발자 프로그램 혜택에서 붙여야 한다.
    // family: 가족 공유로 받는 계정(관리자가 내서 따로 내지 않는다 — 한 달 구독료에 두 번 세지 않게, 설계 검토 P1-2). Cloud 크레딧은 가족과 나누지 않고(Ultra 혜택 안내),
    // Flow 크레딧을 가족이 어떻게 나누는지는 확인하지 못해 두지 않는다.
    // 12-17 다시 확인: 한국 쪽 Plus ₩7,500 · Ultra ₩119,000 · ₩300,000과 Flow 200 · 1,000 · 10,000 · 25,000, AI Studio 안내의 Pro $10 · Ultra 5x $40 · Ultra 20x $100(12개월),
    // Flow 도움말의 결제 주기 시작에 다시 차고 이월 없음이 그대로다. Pro 금액은 이번에도 쪽에 없었다.
    gemini:{checked:'2026-12-17',source:'gemini-plans',currency:'KRW',tax:'included',plans:{plus:{month:7500,flowCredits:200},pro:{apiCredit:10,flowCredits:1000},ultra5x:{month:119000,apiCredit:40,flowCredits:10000},ultra20x:{month:300000,apiCredit:100,flowCredits:25000},family:{month:0}}},
  },
  // 할인 시기: 공식 공지로 날짜를 확인한 할인만 synk.im 갱신본에 넣는다(앱 기본 사본에는 없다).
  deals:[],
});

const DATE=/^(\d{4})-(\d{2})-(\d{2})$/;
// 'YYYY-MM-DD' → 이 PC 시간대의 그날 0시. 없는 날짜(2월 30일 등)는 받지 않는다.
function dayStamp(value){
  const m=DATE.exec(typeof value==='string'?value:'');if(!m)return null;
  const d=new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));
  return d.getFullYear()===Number(m[1])&&d.getMonth()===Number(m[2])-1&&d.getDate()===Number(m[3])?d.getTime():null;
}
// 금액 상한: 달러 100,000 · 원화 1억(Gemini Ultra 20x가 월 ₩300,000이라 달러 상한으로는 버려진다, 11-02).
const price=(v,max=100000)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max?Math.round(v*100)/100:null;
const amount=v=>Number.isSafeInteger(v)&&v>0&&v<=1e9?v:null;
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
// 확인한 날은 2026년부터 오늘(하루 여유)까지만 받는다 — 앞날짜로 60일 문을 피하지 못하게.
// 앱 기본 사본(trusted)은 상한을 보지 않는다 — PC 시계가 늦어도 기본 사본까지 버려 금액·크레딧이 모두 사라지지 않게(3차 시안 검수 P3-9).
const checkedAt=(value,now,trusted=false)=>{const at=dayStamp(value);return at!==null&&at>=FLOOR&&(trusted||at<=now+DAY)?at:null;};

function cleanService(service,raw,now,trusted=false){
  if(!plain(raw)||checkedAt(raw.checked,now,trusted)===null||!SOURCES[service].includes(raw.source)||!['USD','KRW'].includes(raw.currency))return null;
  // krVat: 한국 결제에 붙는 부가세율(0~30%). 모양이 틀리면 그 서비스를 받지 않는다(금액을 반쯤 맞게 말하지 않게).
  if(raw.krVat!==undefined&&raw.krVat!==null&&!(typeof raw.krVat==='number'&&raw.krVat>=0&&raw.krVat<=0.3))return null;
  const plans={},cap=raw.currency==='KRW'?1e8:1e5;
  // 요금제에 딸려 오는 크레딧(0은 「없음」을 일부러 적은 것 — 갱신본으로 거두는 길, 합치기가 빠진 칸만 앞 판에서 잇는다).
  const grant=v=>v===undefined||v===null?null:v===0?0:amount(v);
  for(const key of PLAN_KEYS[service]){
    const p=raw.plans?.[key];if(!plain(p))continue;
    const month=price(p.month,cap),year=p.year===undefined||p.year===null?null:price(p.year,cap),credits=p.credits===undefined||p.credits===null?null:amount(p.credits);
    // apiCredit(10-28): 매달 딸려 오는 API 크레딧(달러, Claude Max · GPT Pro · Gemini Pro·Ultra의 Google Cloud 크레딧 11-02).
    // flowCredits(11-02): 매달 딸려 오는 Google Flow 크레딧(개수, Gemini).
    const apiCredit=grant(p.apiCredit),flowCredits=grant(p.flowCredits);
    // 월 요금 없이 크레딧만 적은 요금제(GPT 10-29 · Gemini Pro 11-02)도 받는다 — 그 요금제는 금액을 말하지 않고 크레딧만 센다.
    const creditOnly=(p.month===undefined||p.month===null)&&(apiCredit!==null||flowCredits!==null);
    // 숫자 하나라도 모양이 틀리면 그 요금제는 통째로 버린다(반쯤 맞는 값으로 말하지 않게).
    if((month===null&&!creditOnly)||(p.year!==undefined&&p.year!==null&&year===null)||(p.credits!==undefined&&p.credits!==null&&credits===null)||(p.apiCredit!==undefined&&p.apiCredit!==null&&apiCredit===null)||(p.flowCredits!==undefined&&p.flowCredits!==null&&flowCredits===null))continue;
    plans[key]={...(month===null?{}:{month}),...(year===null?{}:{year}),...(credits===null?{}:{credits}),...(apiCredit===null?{}:{apiCredit}),...(flowCredits===null?{}:{flowCredits})};
  }
  if(!Object.keys(plans).length)return null;
  // krVat은 적혀 있으면 0도 그대로 둔다(「한국 부가세 없음」을 일부러 적은 것) — 빠진 것과 나눠야 합치기가 기본 사본 값을 이을 수 있다.
  return {checked:raw.checked,source:raw.source,currency:raw.currency,tax:['included','excluded'].includes(raw.tax)?raw.tax:null,...(typeof raw.krVat==='number'?{krVat:raw.krVat}:{}),...(raw.annualLock===true?{annualLock:true}:{}),plans};
}
// 할인 한 줄: 서비스·요금제(없으면 전부)·결제 주기(year 연간 결제 · any 둘 다)·시작·끝(62일 안)·확인한 날·출처·할인 %(선택).
function cleanDeal(raw,now){
  if(!plain(raw)||!Object.hasOwn(PLAN_KEYS,raw.service))return null;
  const from=dayStamp(raw.from),until=dayStamp(raw.until),checked=checkedAt(raw.checked,now);
  if(from===null||until===null||checked===null||until<from||until-from>DEAL_DAYS*DAY||!['year','any'].includes(raw.cycle)||!SOURCES[raw.service].includes(raw.source))return null;
  const plans=Array.isArray(raw.plans)?[...new Set(raw.plans.filter(k=>PLAN_KEYS[raw.service].includes(k)))]:null;
  if(plans&&!plans.length)return null;
  const off=raw.off===undefined||raw.off===null?null:Number.isInteger(raw.off)&&raw.off>=1&&raw.off<=90?raw.off:undefined;
  if(off===undefined)return null;
  return {service:raw.service,...(plans?{plans}:{}),cycle:raw.cycle,from:raw.from,until:raw.until,checked:raw.checked,source:raw.source,...(off===null?{}:{off})};
}
// 공개본의 부호 → 이름. 부호로 적힌 서비스가 이름으로 적힌 같은 서비스보다 앞선다. 모르는 부호는 그대로 두어 아래 검사가 버린다.
function fromWire(raw){
  const source=entry=>plain(entry)&&Object.hasOwn(WIRE_SOURCES,entry.source)?{...entry,source:WIRE_SOURCES[entry.source]}:entry;
  const services=plain(raw.services)?{...raw.services}:raw.services;
  if(plain(services))for(const [code,name] of Object.entries(WIRE_SERVICES))if(Object.hasOwn(services,code)){services[name]=source(services[code]);delete services[code];}
  const deals=Array.isArray(raw.deals)?raw.deals.map(d=>plain(d)&&Object.hasOwn(WIRE_SERVICES,d.service)?source({...d,service:WIRE_SERVICES[d.service]}):d):raw.deals;
  return {...raw,services,deals};
}
// 이름 → 부호: synk.im에 올릴 판(desktop/ai-prices.json)을 만든다(desktop/tools/ai-prices-public.cjs). 모르는 서비스는 뺀다.
function toWire(table){
  const wire=entry=>Object.hasOwn(SOURCE_WIRE,entry.source)?{...entry,source:SOURCE_WIRE[entry.source]}:entry;
  const services={};
  for(const [name,entry] of Object.entries(table?.services||{}))if(Object.hasOwn(SERVICE_WIRE,name))services[SERVICE_WIRE[name]]=wire(entry);
  const deals=(table?.deals||[]).filter(d=>Object.hasOwn(SERVICE_WIRE,d.service)).map(d=>wire({...d,service:SERVICE_WIRE[d.service]}));
  return {schemaVersion:1,kind:'synk-ai-prices',services,deals};
}
// 받은 요금표 → 쓸 수 있는 모양(못 쓰면 null). 모르는 칸은 버린다. trusted: 앱 기본 사본(확인한 날 상한을 보지 않음).
function validatePrices(raw,now=Date.now(),{trusted=false}={}){
  if(!plain(raw)||raw.schemaVersion!==1||raw.kind!=='synk-ai-prices')return null;
  raw=fromWire(raw);
  const services={};
  for(const service of Object.keys(PLAN_KEYS)){const clean=cleanService(service,raw.services?.[service],now,trusted);if(clean)services[service]=clean;}
  const deals=(Array.isArray(raw.deals)?raw.deals.slice(0,20):[]).map(d=>cleanDeal(d,now)).filter(Boolean);
  return Object.keys(services).length||deals.length?{services,deals}:null;
}
// 서비스마다 더 최근에 확인한 쪽(같은 날이면 base). 할인은 둘을 합치고 같은 것(서비스·시작·끝)은 하나만.
// 더 최근 판에 krVat이 빠졌으면 앞 판의 값을 잇는다 — 갱신본에서 그 칸을 빠뜨려도 Claude 금액이 조용히 세전값으로 10% 줄지 않게(구현 검수 P3-B).
function mergePrices(base,extra){
  const services={...(base?.services||{})};
  for(const [service,entry] of Object.entries(extra?.services||{})){
    const prev=services[service];
    if(!prev||entry.checked>prev.checked){
      let next=entry.krVat===undefined&&prev?.krVat!==undefined?{...entry,krVat:prev.krVat}:entry;
      // 요금제에 딸린 크레딧(API 10-28 · Flow 11-02)도 같다 — 더 새 판이 금액만 고치고 그 칸을 빠뜨려도 「매달 $200」이 조용히 사라지지 않게(최종 검수 P3). 0을 적었으면 0을 따른다.
      const carry=(key,plan)=>['apiCredit','flowCredits'].reduce((out,field)=>out[field]===undefined&&prev?.plans?.[key]?.[field]!==undefined?{...out,[field]:prev.plans[key][field]}:out,plan);
      const carried=Object.fromEntries(Object.entries(next.plans||{}).map(([key,plan])=>[key,carry(key,plan)]));
      if(Object.keys(carried).some(key=>carried[key]!==next.plans[key]))next={...next,plans:carried};
      services[service]=next;
    }
  }
  const seen=new Set(),deals=[];
  for(const d of [...(base?.deals||[]),...(extra?.deals||[])]){const key=`${d.service}|${d.from}|${d.until}`;if(!seen.has(key)){seen.add(key);deals.push(d);}}
  return {services,deals};
}
// 응답 본문을 MAX_BYTES까지만 읽는다(길이를 안 밝힌 큰 응답도 다 받지 않는다).
async function readCapped(res,max=MAX_BYTES){
  const declared=Number(res.headers?.get?.('content-length'));
  if(Number.isFinite(declared)&&declared>max)return null;
  if(!res.body?.getReader){const text=await res.text();return Buffer.byteLength(text)>max?null:text;}
  const reader=res.body.getReader(),chunks=[];let size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){try{await reader.cancel();}catch{}return null;}chunks.push(Buffer.from(value));}
  return Buffer.concat(chunks).toString('utf8');
}

module.exports={PRICES_URL,MAX_BYTES,DEFAULT_PRICES,PLAN_KEYS,SOURCES,WIRE_SERVICES,WIRE_SOURCES,validatePrices,mergePrices,toWire,readCapped,dayStamp};
