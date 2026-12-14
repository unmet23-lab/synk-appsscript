// 새 의뢰서(12-14 B판)의 「주소 먼저 읽기」 시험 — 쪽에서 사실만 뽑고, AI 답은 허용 목록으로 다시 보고, AI · 쪽이 막혀도 같은 꼴로 초안을 낸다.
// 설계: docs/디자인/PULSE_의뢰서_퀀텀점프_20261214/라이브_설계.md 3절. 네트워크는 쓰지 않는다(쪽 · 사진 · AI 모두 바꿔 끼운다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createPulseRequestReader,cleanAi,pageFacts,noteFacts,plainRec,priceText,READ_MODEL,ROSTER_IDS,READ_SCENES} from './pulse-request-read.mjs';

const LD=JSON.stringify({'@context':'https://schema.org','@type':'Product',name:'우드 오 드 퍼퓸 50ml',brand:{'@type':'Brand',name:'ONDO'},
  description:'6시간 넘게 은은하게 남는 우드 향. 가까이 올수록 따뜻한 향',image:['https://shop.example.com/p/1.jpg','/p/2.jpg'],
  offers:{'@type':'Offer',price:'89000',priceCurrency:'KRW'}});
const ORG=JSON.stringify({'@type':'Organization',name:'ONDO',logo:'https://shop.example.com/logo.png'});
const PAGE={ok:true,url:'https://shop.example.com/p/ondo',title:'우드 오 드 퍼퓸 50ml | ONDO',description:'',text:'향수 우드 오 드 퍼퓸 니치 향수',
  metas:{'og:site_name':'ONDO','og:image':'https://shop.example.com/og.jpg','theme-color':'#1F2a3b','og:type':'product'},ld:[LD,ORG]};
const JPEG=(n=1)=>({bytes:Buffer.from([0xff,0xd8,0xff,n,1,2,3,4]),mimeType:'image/jpeg',url:'https://shop.example.com/p/'+n+'.jpg',width:1200,height:1600});
const KEY='test-only-key-'+'x'.repeat(24);

test('pageFacts: JSON-LD 상품에서 이름, 브랜드, 값, 사진, 로고, 색, 종류, 특징을 뽑는다',()=>{
  const facts=pageFacts(PAGE,PAGE.url);
  assert.equal(facts.name,'우드 오 드 퍼퓸 50ml');
  assert.equal(facts.brand,'ONDO');
  assert.equal(facts.price,'89,000원');
  assert.deepEqual(facts.images.slice(0,3),['https://shop.example.com/p/1.jpg','https://shop.example.com/p/2.jpg','https://shop.example.com/og.jpg']);
  assert.equal(facts.logo,'https://shop.example.com/logo.png');
  assert.equal(facts.color,'#1f2a3b');
  assert.equal(facts.kind,'beauty');
  assert.ok(facts.feats.includes('6시간 넘게 은은하게 남는 우드 향'),facts.feats.join('|'));
  assert.ok(facts.lines.includes('가까이 올수록 따뜻한 향'),facts.lines.join('|'));
});

test('noteFacts · plainRec: 주소 없이 이름과 한 줄만으로도 종류와 기본 추천이 선다',()=>{
  const facts=noteFacts('데일리 선크림 50ml','끈적임 없이 가볍게 발리는 무기자차 선크림입니다.');
  assert.equal(facts.kind,'beauty');
  const rec=plainRec(facts.kind);
  assert.ok(ROSTER_IDS.includes(rec.model));
  assert.ok(READ_SCENES.includes(rec.scene));
  assert.equal(rec.end,'product');
  assert.equal(rec.action,'buy');
  assert.equal(rec.modelWhy,'');
});

test('cleanAi: 허용 목록 밖의 값과 주소 같은 한마디는 버리고 길이를 자른다',()=>{
  const got=cleanAi({kind:'weapon',name:'x'.repeat(300),brand:'ONDO',short:'니치 향수',feats:['우드 향','https://evil.example.com'],
    lines:[{t:'「가까이 올수록 따뜻한 향」',why:'페이지 문장입니다.'},{t:'www.evil.com 방문',why:''}],
    model:{id:'Z99',why:'없는 모델'},scene:{id:'linen',why:'겨울 아침 결입니다.'},music:{id:'loud',why:''},end:{id:'line',line:'12월 24일까지 각인 무료'},action:'steal'});
  assert.equal(got.kind,'');
  assert.equal(got.name.length,120);
  assert.deepEqual(got.feats,['우드 향']);
  assert.deepEqual(got.lines,[{t:'가까이 올수록 따뜻한 향',why:'페이지 문장입니다.'}]);
  assert.equal(got.model,'');
  assert.equal(got.scene,'linen');
  assert.equal(got.music,'');
  assert.equal(got.end,'line');
  assert.equal(got.endLine,'12월 24일까지 각인 무료');
  assert.equal(got.action,'');
  assert.equal(cleanAi(null),null);
  assert.equal(cleanAi([1]),null);
});

test('read: 키가 있으면 Claude(서버 쪽 대체 모델 켬)가 고르고, 쪽 사진과 로고는 바이트로 돌려준다',async()=>{
  const calls=[];let shots=0;
  const answer={kind:'beauty',name:'우드 오 드 퍼퓸',brand:'ONDO',short:'니치 향수',feats:['우드 향','6시간 지속'],
    lines:[{t:'가까이 올수록 따뜻한 향',why:'페이지 문장 그대로입니다.'},{t:'하루 끝까지 남는 우드',why:'지속 시간을 살렸습니다.'}],
    model:{id:'F12',why:'차분한 눈빛이 우드 향의 결과 맞습니다.'},scene:{id:'gallery',why:'차가운 빛이 향을 돋웁니다.'},music:{id:'warm',why:'따뜻한 결입니다.'},
    end:{id:'product',line:''},action:'buy'};
  const fetchImpl=async(url,init)=>{calls.push({url,init,body:JSON.parse(init.body)});return {ok:true,status:200,json:async()=>({stop_reason:'end_turn',content:[{type:'text',text:JSON.stringify(answer)}]})};};
  const reader=createPulseRequestReader({env:{PULSE_READ_ANTHROPIC_API_KEY:KEY},fetchImpl,fetchPage:async()=>PAGE,fetchImage:async url=>url.endsWith('logo.png')?{...JPEG(99),mimeType:'image/png'}:JPEG(++shots)});
  const {read,photos,logo}=await reader.read({url:PAGE.url,locale:'ko'});
  assert.equal(calls.length,1);
  const {url,init,body}=calls[0];
  assert.equal(url,'https://api.anthropic.com/v1/messages');
  assert.equal(init.headers['anthropic-beta'],'server-side-fallback-2026-07-01');
  assert.equal(body.model,READ_MODEL);
  assert.equal(body.model,'claude-opus-5-5');
  assert.equal(body.fallbacks,'default');
  assert.equal(body.output_config.effort,'low');
  assert.equal(body.output_config.format.type,'json_schema');
  assert.equal('temperature' in body,false);
  assert.equal(read.ok,true);
  assert.equal(read.ai,true);
  assert.equal(read.name,'우드 오 드 퍼퓸');
  assert.equal(read.brand,'ONDO');
  assert.equal(read.price,'89,000원');
  assert.equal(read.lines[0].t,'가까이 올수록 따뜻한 향');
  assert.deepEqual([read.rec.model,read.rec.scene,read.rec.music,read.rec.end,read.rec.action],['F12','gallery','warm','product','buy']);
  assert.equal(read.rec.modelWhy,'차분한 눈빛이 우드 향의 결과 맞습니다.');
  assert.equal(photos.length,3);
  assert.equal(logo.mimeType,'image/png');
});

test('read: 키가 없거나 AI가 붐비면(429) 정해진 추천으로 같은 꼴을 낸다',async()=>{
  let called=0;
  const noKey=createPulseRequestReader({env:{},fetchImpl:async()=>{called++;throw new Error('AI를 부르면 안 된다');},fetchPage:async()=>PAGE,fetchImage:async()=>JPEG()});
  const a=(await noKey.read({url:PAGE.url})).read;
  assert.equal(called,0,'키가 없으면 AI를 부르지 않는다');
  assert.equal(a.ok,true);
  assert.equal(a.ai,false);
  assert.equal(a.rec.kind,'beauty');
  assert.ok(ROSTER_IDS.includes(a.rec.model));
  assert.ok(a.lines.length>=1);
  let asked=0;
  const busy=createPulseRequestReader({env:{PULSE_READ_ANTHROPIC_API_KEY:KEY,SOLIO_BIZPLAN_ANTHROPIC_API_KEY:'other-test-key-'+'y'.repeat(24)},fetchImpl:async()=>{asked++;return {ok:false,status:429,json:async()=>({error:{type:'rate_limit_error'}})};},fetchPage:async()=>PAGE,fetchImage:async()=>null});
  const b=(await busy.read({url:PAGE.url})).read;
  assert.equal(asked,1,'붐빔은 다른 키로 돌지 않고 정해진 추천으로 간다');
  assert.equal(b.ai,false);
  assert.equal(b.ok,true);
});

test('read: 쪽을 못 읽으면 ok:false와 까닭, 이름을 함께 주면 이름으로 초안을 짓는다',async()=>{
  const reader=createPulseRequestReader({env:{},fetchPage:async()=>({ok:false,reason:'http_403'}),fetchImage:async()=>{throw new Error('사진을 받으면 안 된다');}});
  const failed=await reader.read({url:'https://blocked.example.com/p'});
  assert.equal(failed.read.ok,false);
  assert.equal(failed.read.reason,'http_403');
  assert.equal(failed.read.name,'');
  assert.deepEqual(failed.photos,[]);
  const named=await reader.read({url:'https://blocked.example.com/p',name:'데일리 선크림 50ml',note:'끈적임 없이 가볍게 발리는 선크림입니다.'});
  assert.equal(named.read.ok,false);
  assert.equal(named.read.name,'데일리 선크림 50ml');
  assert.equal(named.read.rec.kind,'beauty');
  assert.ok(named.read.lines.length>=1);
  const bare=await reader.read({name:'동네 빵집 소금빵'});
  assert.equal(bare.read.ok,false);
  assert.equal('reason' in bare.read,false,'주소 없이 이름만 주면 실패가 아니다');
  assert.equal(bare.read.lines[0].t,'동네 빵집 소금빵');
});

test('값: 표준 꼴의 숫자와 통화 코드가 함께 있을 때만 적고, 읽는 법이 갈리는 값은 비운다',()=>{
  assert.equal(priceText('89000','KRW'),'89,000원');
  assert.equal(priceText(89000,'krw'),'89,000원');
  assert.equal(priceText('19.99','USD'),'USD 19.99');
  assert.equal(priceText(19.99,'USD'),'USD 19.99');
  assert.equal(priceText('19.990','USD'),'USD 19.99','점은 늘 소수점이다');
  for(const [amount,currency] of [['89,000','KRW'],['19,99','EUR'],['1.999,50','EUR'],['$19.99',''],['19.99',''],['89000',''],['USD 129',''],['C$25','CAD'],['0','KRW'],['-5','KRW']])
    assert.equal(priceText(amount,currency),'',`${amount} ${currency}`);
  assert.equal(pageFacts({ok:true,url:'https://shop.example.com/p',title:'Linen shirt',metas:{'product:price:amount':'19.99','product:price:currency':'EUR'},ld:[]},'https://shop.example.com/p').price,'EUR 19.99');
  assert.equal(pageFacts({ok:true,url:'https://shop.example.com/p',title:'Linen shirt',metas:{'product:price:amount':'19,99','product:price:currency':'EUR'},ld:[]},'https://shop.example.com/p').price,'');
});

test('read: 앞 사진 후보가 막히면 다음 후보로 채우고, 같은 사진은 바이트 전체로 가린다',async()=>{
  const ld=JSON.stringify({'@type':'Product',name:'Linen shirt',image:['https://shop.example.com/a.webp','https://shop.example.com/b.webp','https://shop.example.com/c.jpg']});
  const page={ok:true,url:'https://shop.example.com/p',title:'Linen shirt',text:'shirt',metas:{'og:image':'https://shop.example.com/og.jpg','twitter:image':'https://shop.example.com/tw.jpg'},ld:[ld]};
  const same=(tail)=>({bytes:Buffer.concat([Buffer.alloc(80,1),Buffer.from([tail])]),mimeType:'image/jpeg',width:900,height:900});
  const asked=[];
  const reader=createPulseRequestReader({env:{},fetchPage:async()=>page,fetchImage:async url=>{asked.push(url);return url.endsWith('.webp')?null:url.endsWith('c.jpg')?same(1):url.endsWith('og.jpg')?same(1):same(2);}});
  const {read,photos}=await reader.read({url:page.url});
  assert.equal(read.ok,true);
  assert.equal(photos.length,2,'WebP 두 장은 건너뛰고, 같은 사진은 한 장만 둔다');
  assert.ok(asked.includes('https://shop.example.com/tw.jpg'),'넷째 · 다섯째 후보까지 본다');
  assert.notDeepEqual(photos[0].bytes,photos[1].bytes);
});

test('read: 열렸지만 이름도 사진도 없는 쪽은 못 읽은 것으로 낸다',async()=>{
  const reader=createPulseRequestReader({env:{},fetchPage:async()=>({ok:true,url:'https://spa.example.com/',title:'',description:'',text:'',metas:{},ld:[]}),fetchImage:async()=>{throw new Error('사진을 받으면 안 된다');}});
  const got=await reader.read({url:'https://spa.example.com/'});
  assert.equal(got.read.ok,false);
  assert.equal(got.read.reason,'empty');
  assert.deepEqual(got.photos,[]);
});

test('AI 답: 한마디는 같은 길이 법으로 고르고, 브랜드의 나라 표시는 떼며, 주소의 물음표 뒤는 보내지 않는다',async()=>{
  const ko30='가'.repeat(30),en50='Light on skin, gone by noon, still there at night.';
  const got=cleanAi({kind:'beauty',name:'AirPods Pro',brand:'Apple (KR)',short:'',feats:[],lines:[{t:ko30,why:''},{t:en50,why:''},{t:'가볍게 발리는 선크림',why:''}],
    model:{id:ROSTER_IDS[0],why:''},scene:{id:'gallery',why:''},music:{id:'warm',why:''},end:{id:'product',line:''},action:'buy'});
  assert.deepEqual(got.lines.map(item=>item.t),[en50,'가볍게 발리는 선크림'],'한글 30자는 빼고 영어 50자는 자르지 않고 둔다');
  assert.equal(got.brand,'Apple');
  let prompt='';
  const reader=createPulseRequestReader({env:{PULSE_READ_ANTHROPIC_API_KEY:KEY},fetchImpl:async(url,init)=>{prompt=JSON.parse(init.body).messages[0].content;return {ok:false,status:500,json:async()=>({})};},fetchPage:async()=>PAGE,fetchImage:async()=>JPEG()});
  await reader.read({url:'https://shop.example.com/p/ondo?email=buyer@example.com&ref=share#top'});
  assert.match(prompt,/주소: https:\/\/shop\.example\.com\/p\/ondo\n/);
  assert.doesNotMatch(prompt,/buyer@example\.com|ref=share/);
});

test('read: 바깥 셈(spend)이 하루 상한을 넘었다고 하면 AI를 부르지 않는다',async()=>{
  let called=0,max=0;
  const reader=createPulseRequestReader({env:{PULSE_READ_ANTHROPIC_API_KEY:KEY},fetchImpl:async()=>{called++;return {ok:false,status:500,json:async()=>({})};},fetchPage:async()=>PAGE,fetchImage:async()=>JPEG()});
  const got=await reader.read({url:PAGE.url,spend:limit=>{max=limit;return false;}});
  assert.equal(called,0);
  assert.equal(max,400);
  assert.equal(got.read.ai,false);
  assert.equal(got.read.ok,true);
});

test('read: 제목이 사이트 이름뿐이면 제품 이름을 모르는 것으로 보고, 손님이 이름을 적어 다시 읽으면 열린 쪽 사진을 쓴다',async()=>{
  const page={ok:true,url:'https://spa.example.com/p/1',title:'Shop',description:'',text:'',metas:{'og:site_name':'Shop','og:image':'https://spa.example.com/banner.jpg'},ld:[]};
  const reader=createPulseRequestReader({env:{},fetchPage:async()=>page,fetchImage:async()=>JPEG(7)});
  const bare=await reader.read({url:page.url});
  assert.equal(bare.read.ok,false);
  assert.equal(bare.read.reason,'empty');
  assert.deepEqual(bare.photos,[],'못 읽은 읽기는 사진을 돌려주지 않는다');
  const named=await reader.read({url:page.url,name:'린넨 셔츠',note:'여름에 입는 얇은 셔츠'});
  assert.equal(named.read.name,'린넨 셔츠','손님이 적은 이름이 먼저다');
  assert.equal(named.photos.length,1);
  const priced=await createPulseRequestReader({env:{},fetchPage:async()=>({ok:true,url:'https://spa.example.com/p/2',title:'',description:'',text:'',metas:{'og:description':'여름에 입는 얇은 린넨 셔츠','product:price:amount':'89000','product:price:currency':'KRW'},ld:[]}),fetchImage:async()=>null}).read({url:'https://spa.example.com/p/2'});
  assert.equal(priced.read.ok,false,'이름이 없으면 주소만으로는 못 읽은 것이다');
  assert.equal(priced.read.price,'89,000원','설명과 값은 버리지 않는다');
  assert.equal(priced.read.description,'여름에 입는 얇은 린넨 셔츠');
});

test('AI에 보내는 상품 정보에서 링크와 메일 주소는 뺀다',async()=>{
  const ld=JSON.stringify({'@type':'Product',name:'린넨 셔츠',offers:[{'@type':'Offer',price:'89000',priceCurrency:'KRW',url:'https://shop.example.com/p?email=buyer@example.com'},{'@type':'Offer',price:'99000',priceCurrency:'KRW',url:'/p?token=abc123#share',description:'쿠폰 받기 https://shop.example.com/p#token=zzz999 또는 문의 help@lino.example.com',seller:{name:'LINO',identifier:'./s?ref=share-777'},
      category:"https://shop.example.com/men's-shirts#share-888",slogan:'/p#share-999 쿠폰 받기',areaServed:'서울'}],
    brand:{'@type':'Brand',name:'LINO',url:'//lino.example.com',email:'cs@lino.example.com',sameAs:['lino.example.com/about?x=1']}});
  let prompt='';
  const reader=createPulseRequestReader({env:{PULSE_READ_ANTHROPIC_API_KEY:KEY},fetchImpl:async(url,init)=>{prompt=JSON.parse(init.body).messages[0].content;return {ok:false,status:500,json:async()=>({})};},fetchPage:async()=>({ok:true,url:'https://shop.example.com/p',title:'린넨 셔츠',text:'셔츠',metas:{},ld:[ld]}),fetchImage:async()=>null});
  await reader.read({url:'https://shop.example.com/p'});
  assert.match(prompt,/상품 정보: .*린넨 셔츠/);
  assert.doesNotMatch(prompt,/buyer@example\.com|cs@lino|help@lino|lino\.example\.com|token=abc123|token=zzz999|share-777|share-888|share-999|#share/);
  assert.match(prompt,/99000/,'링크가 아닌 값은 남는다');
  assert.match(prompt,/서울/);
  assert.match(prompt,/99000/,'링크가 아닌 값은 남는다');
});

test('이름을 한마디로 쓸 때 글자 짝(이모지)을 반으로 자르지 않는다',async()=>{
  const reader=createPulseRequestReader({env:{}});
  const {read}=await reader.read({name:'가'.repeat(27)+'🌿'});
  assert.equal(read.lines[0].t,'가'.repeat(27));
  assert.doesNotMatch(read.lines[0].t,/[\uD800-\uDBFF]$/);
});

test('손님이 넣은 주소의 물음표 뒤 값이 쪽 글에 되비쳐 있으면 AI에 보내는 글에서 지운다',async()=>{
  let prompt='';
  const page={ok:true,url:'https://shop.example.com/p',title:'린넨 셔츠',text:'린넨 셔츠 buyer@example.com 님을 위한 추천 · 공유 코드 Zx81kq',metas:{},ld:[]};
  const reader=createPulseRequestReader({env:{PULSE_READ_ANTHROPIC_API_KEY:KEY},fetchImpl:async(url,init)=>{prompt=JSON.parse(init.body).messages[0].content;return {ok:false,status:500,json:async()=>({})};},fetchPage:async()=>page,fetchImage:async()=>null});
  await reader.read({url:'https://shop.example.com/p?email=buyer%40example.com#Zx81kq'});
  assert.match(prompt,/린넨 셔츠/);
  assert.doesNotMatch(prompt,/buyer@example\.com|Zx81kq/);
});

test('상품 번호 같은 짧은 숫자 값은 지우지 않고, 지울 때도 다른 값 안의 일부는 건드리지 않는다',async()=>{
  let prompt='';
  const ld=JSON.stringify({'@type':'Product',name:'린넨 셔츠',offers:{'@type':'Offer',price:'99000',priceCurrency:'KRW'}});
  const page={ok:true,url:'https://shop.example.com/p',title:'린넨 셔츠',text:'린넨 셔츠 900원 할인 쿠폰 · 받는 분 buyer@example.com',metas:{},ld:[ld]};
  const reader=createPulseRequestReader({env:{PULSE_READ_ANTHROPIC_API_KEY:KEY},fetchImpl:async(url,init)=>{prompt=JSON.parse(init.body).messages[0].content;return {ok:false,status:500,json:async()=>({})};},fetchPage:async()=>page,fetchImage:async()=>null});
  await reader.read({url:'https://shop.example.com/p?product_no=900&email=buyer%40example.com'});
  assert.match(prompt,/99000/);
  assert.match(prompt,/900원 할인/);
  assert.doesNotMatch(prompt,/buyer@example\.com/);
});

test('한글 조사가 붙은 메일 주소와 글자만으로 된 초대 코드도 AI에 보내는 글에서 지운다',async()=>{
  let prompt='';
  const page={ok:true,url:'https://shop.example.com/p',title:'린넨 셔츠',text:'buyer@example.com님 환영합니다 · 초대 코드: ABCDEFGH · 색상 black · 900원 할인',metas:{},ld:[]};
  const reader=createPulseRequestReader({env:{PULSE_READ_ANTHROPIC_API_KEY:KEY},fetchImpl:async(url,init)=>{prompt=JSON.parse(init.body).messages[0].content;return {ok:false,status:500,json:async()=>({})};},fetchPage:async()=>page,fetchImage:async()=>null});
  await reader.read({url:'https://shop.example.com/p?email=buyer%40example.com&invite=ABCDEFGH&color=black&product_no=900'});
  assert.doesNotMatch(prompt,/buyer@example\.com|ABCDEFGH/);
  assert.match(prompt,/님 환영합니다/);
  assert.match(prompt,/색상 black/,'다섯 자 이하 고르기 값은 남긴다');
  assert.match(prompt,/900원 할인/);
});
