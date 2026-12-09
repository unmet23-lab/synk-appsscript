// 「내 제품 광고 진단서 1장」(12-07 Track 1 아이디어 ①): 순수 진단 · 공개 주소 안전 읽기(SSRF) · 공개 무료 진단 서비스 · 서버 경로(CORS · 문턱).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {Readable} from 'node:stream';
import {Store} from './store.mjs';
import {createCompanyApp} from './server.mjs';
import http from 'node:http';
import {auditCoreHash,AUDIT_CORE_FIELDS,AUDIT_PARTIAL_NOTE,buildProductAudit,normalizeAuditCard,auditFromAnswers,isPublicAddress,checkPublicUrl,fetchPublicPageText,extractPageText,createPulseAuditService,charsetOf,pinnedGet,pinnedLookup,AUDIT_DISCLAIMER,AUDIT_FETCH_NOTE,AUDIT_UNREAD_NOTE,AUDIT_LEADS,AUDIT_LIMITS} from './pulse-audit.mjs';

const lookupOf=table=>async host=>{if(!Object.hasOwn(table,host))throw Object.assign(new Error('ENOTFOUND'),{code:'ENOTFOUND'});return table[host].map(address=>({address,family:address.includes(':')?6:4}));};
const page=(status,body='',headers={})=>({status,headers:{'content-type':'text/html; charset=utf-8',...headers},body:Readable.from([Buffer.from(body)])});

test('진단서: 외부 키 없이 0.1초 안에 강점 셋 · 업종별 조심할 표현 · 첫 3초 세 갈래 · 면책 고지',()=>{
  const started=performance.now();
  const card=buildProductAudit({productName:'바삭칩',industry:'food',productText:'국내산 감자로 만든 저당 칩이에요. 다이어트에 최고! 한 봉지 30g이라 가볍게 먹기 좋아요. 에어프라이어로 3분이면 더 바삭해요.'});
  assert.ok(performance.now()-started<100,'0.1초 안');
  assert.equal(card.strengths.length,3);assert.ok(card.strengths.every(line=>!/다이어트|최고/.test(line)),'조심할 표현이 든 문장은 강점으로 고르지 않는다');
  assert.deepEqual(card.risks.map(item=>item.word),['다이어트 효과','최고 · 1위']);
  assert.deepEqual(card.hooks.map(item=>item.type),['empathy','visual','twist']);assert.ok(card.hooks.every(item=>item.line.length>10));
  assert.equal(card.disclaimer,AUDIT_DISCLAIMER);assert.equal(card.disclaimer,'이 진단서는 광고 기획을 돕기 위한 사전 참고용이며 법률 자문이 아닙니다.');
  assert.deepEqual(buildProductAudit({productName:'바삭칩',industry:'food',productText:'국내산 감자'}),buildProductAudit({productName:'바삭칩',industry:'food',productText:'국내산 감자'}),'같은 입력이면 같은 결과');
  // 업종마다 다른 표현을 본다.
  assert.ok(buildProductAudit({industry:'beauty',productText:'피부 재생과 아토피 치료에 좋아요'}).risks.some(item=>item.word==='치료 · 처방'));
  assert.ok(buildProductAudit({industry:'건기식',productText:'의사가 추천하는 면역 특효'}).risks.some(item=>item.word==='전문가 추천'));
  assert.ok(buildProductAudit({industry:'app',productText:'원금 보장, 무조건 수익'}).risks.some(item=>item.word==='수익 보장'));
  assert.ok(buildProductAudit({industry:'living',productText:'세균 99.9% 제거'}).risks.length>=1);
  assert.equal(buildProductAudit({industry:'모르는 업종',productText:'튼튼한 가방'}).industry,'brand');
  assert.ok(buildProductAudit({industry:'food',productText:'최고 최초 100% 보장 부작용 없음 다이어트 면역 디톡스 치료'}).risks.length<=5,'주의 표현은 다섯까지');
  // 점검할 글이 하나도 없으면 업종 기본 문장을 찾은 강점처럼 내지 않고, 「조심할 표현이 없었다」고도 하지 않는다(GB2).
  const blank=buildProductAudit({productName:'',industry:'place'});
  assert.equal(blank.strengths.length,0);assert.equal(blank.unchecked,true);assert.doesNotMatch(blank.summary,/발견되지 않았습니다|없었어요/);assert.equal(blank.hooks.length,3);
  // 글이 조금이라도 있으면 찾은 강점이 모자란 만큼 업종 기본 강점으로 세 줄을 채운다.
  assert.equal(buildProductAudit({industry:'place',productText:'역 앞 2분 거리'}).strengths.length,3);
  assert.equal(buildProductAudit({pageUrl:'javascript:alert(1)'}).pageUrl,undefined,'http(s) 주소만 남긴다');
});

test('진단서 정밀판(request_audit 몸통): 강점 셋 · 주의 다섯 · 첫 3초 셋으로 자르고 면책 고지는 늘 서버 문장',()=>{
  const card=normalizeAuditCard({strengths:['가','나','다','라'],risks:[...Array(7)].map((_,i)=>({word:'말'+i,why:'왜',suggest:'대신'})),hooks:['하나',{type:'twist',line:'둘'},{type:'weird',line:'셋'},'넷'],disclaimer:'바꾼 고지',summary:'요약'},{source:'ai',at:'2026-12-07T00:00:00.000Z',by:'Claude'});
  assert.deepEqual(card.strengths,['가','나','다']);assert.equal(card.risks.length,5);assert.deepEqual(card.hooks.map(item=>item.type),['empathy','twist','twist']);
  assert.equal(card.disclaimer,AUDIT_DISCLAIMER);assert.equal(card.source,'ai');assert.equal(card.by,'Claude');
  assert.throws(()=>normalizeAuditCard({}),/하나는 있어야/);assert.throws(()=>normalizeAuditCard([]),/진단서 항목/);
  assert.throws(()=>normalizeAuditCard({strengths:Array(9).fill('a')}),/진단서 항목/);
  const auto=auditFromAnswers({name:'봄 세럼',kind:'beauty',oneThing:'바르는 순간 촉촉해요',facts:'피부 재생 효과'},'2026-12-07T00:00:00.000Z');
  assert.equal(auto.source,'auto');assert.equal(auto.at,'2026-12-07T00:00:00.000Z');assert.ok(auto.risks.some(item=>item.word==='재생 · 세포'));
});

test('공개 주소 검사(SSRF): 사설 · 예약 · IPv6 지역 · IPv4 대응 주소를 모두 막는다',async()=>{
  for(const ip of ['10.0.0.1','127.0.0.1','169.254.169.254','172.16.0.1','172.31.255.255','192.168.1.1','100.64.0.1','100.127.0.1','0.0.0.0','224.0.0.1','255.255.255.255','::1','::','fc00::1','fd12:3456::1','fe80::1','::ffff:127.0.0.1','::ffff:8.8.8.8','64:ff9b::a00:1','2001:db8::1'])assert.equal(isPublicAddress(ip),false,ip);
  for(const ip of ['8.8.8.8','1.1.1.1','172.32.0.1','100.128.0.1','2606:4700:4700::1111','2404:6800:4004::200e'])assert.equal(isPublicAddress(ip),true,ip);
  const lookup=lookupOf({'shop.example':['93.184.216.34'],'mixed.example':['93.184.216.34','10.0.0.5'],'v6.example':['fe80::1']});
  assert.deepEqual((await checkPublicUrl('ftp://shop.example/',{lookup})).reason,'protocol');
  assert.equal((await checkPublicUrl('https://user:pw@shop.example/',{lookup})).reason,'credentials');
  assert.equal((await checkPublicUrl('https://shop.example:22/',{lookup})).reason,'port');
  assert.equal((await checkPublicUrl('http://localhost/',{lookup})).reason,'private');
  assert.equal((await checkPublicUrl('http://[::1]/',{lookup})).reason,'private');
  assert.equal((await checkPublicUrl('http://169.254.169.254/latest/meta-data',{lookup})).reason,'private');
  assert.equal((await checkPublicUrl('https://mixed.example/',{lookup})).reason,'private','해석된 IP 하나라도 사설이면 막는다');
  assert.equal((await checkPublicUrl('https://v6.example/',{lookup})).reason,'private');
  assert.equal((await checkPublicUrl('https://none.example/',{lookup})).reason,'dns');
  const ok=await checkPublicUrl('https://shop.example/item?id=1',{lookup});assert.equal(ok.ok,true);assert.equal(ok.address,'93.184.216.34');
});

test('공개 페이지 읽기: 검사한 IP로만 연결, 리다이렉트 매 홉 검사 · 세 홉까지, 차단 · 시간 초과는 던지지 않고 note, 1MB 상한, 스크립트 · 스타일 제거',async()=>{
  const lookup=lookupOf({'shop.example':['93.184.216.34'],'cdn.example':['93.184.216.35'],'inner.example':['192.168.0.10']});
  const html='<html><head><title>바삭칩 &amp; 친구</title><meta name="description" content="국내산 감자 저당 칩"><script>alert("x")</script><style>.a{}</style></head><body><h1>한 봉지 30g</h1><p>에어프라이어 3분</p></body></html>';
  const pinned=[];
  const good=await fetchPublicPageText('https://shop.example/a',{lookup,get:async(url,{address})=>{pinned.push([url.hostname,address]);return page(200,html);}});
  assert.equal(good.ok,true);assert.equal(good.title,'바삭칩 & 친구');assert.equal(good.description,'국내산 감자 저당 칩');assert.match(good.text,/한 봉지 30g/);assert.doesNotMatch(good.text,/alert|\.a\{/);
  assert.deepEqual(pinned,[['shop.example','93.184.216.34']],'연결은 검사한 IP로');
  // 리다이렉트가 사설 주소로 가면 그 홉에서 막는다.
  const hops=[];
  const toPrivate=await fetchPublicPageText('https://shop.example/a',{lookup,get:async url=>{hops.push(url.href);return url.hostname==='shop.example'?page(302,'',{location:'https://inner.example/admin'}):page(200,'secret');}});
  assert.deepEqual([toPrivate.ok,toPrivate.reason,toPrivate.note],[false,'private',AUDIT_FETCH_NOTE]);assert.deepEqual(hops,['https://shop.example/a'],'사설 홉에는 요청을 보내지 않는다');
  const viaCdn=await fetchPublicPageText('https://shop.example/a',{lookup,get:async url=>url.hostname==='shop.example'?page(301,'',{location:'//cdn.example/b'}):page(200,html)});
  assert.equal(viaCdn.ok,true);assert.equal(viaCdn.url,'https://cdn.example/b');
  let count=0;const loop=await fetchPublicPageText('https://shop.example/a',{lookup,get:async()=>{count++;return page(302,'',{location:'/again'});}});
  assert.equal(loop.reason,'redirects');assert.equal(count,AUDIT_LIMITS.redirects+1,'세 홉까지만 따라간다');
  for(const status of [403,429,503])assert.deepEqual(await fetchPublicPageText('https://shop.example/a',{lookup,get:async()=>page(status,'blocked')}),{ok:false,reason:`http_${status}`,note:AUDIT_FETCH_NOTE});
  const slow=await fetchPublicPageText('https://shop.example/a',{lookup,timeoutMs:30,get:(url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new Error('aborted'))))});
  assert.deepEqual([slow.ok,slow.reason],[false,'timeout']);
  const big=await fetchPublicPageText('https://shop.example/a',{lookup,maxBytes:64,get:async()=>page(200,'<p>'+'가'.repeat(5000)+'</p>')});
  assert.ok(big.ok&&big.text.length<64,'상한까지만 읽는다');
  assert.equal((await fetchPublicPageText('https://shop.example/a',{lookup,get:async()=>page(200,'x',{'content-type':'application/pdf'})})).reason,'type');
  assert.equal(extractPageText('<meta property="og:description" content="오지 설명">').description,'오지 설명');
});

test('공개 무료 진단 서비스: 허니팟은 빈 성공, 둘 다 비면 400, 동의한 연락처만 저장(90일 · 2000건), 주소별 시간당 10회, 공개 경로는 mailed:false만 반환하고 메일을 보내지 않는다(GB1)',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-audit-'));const store=new Store(directory);
  t.after(async()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  let now='2026-12-07T01:00:00.000Z';
  // 공개 경로는 메일 몸통(pulseMail)을 받지 않는다 — 결과는 응답(mailed:false)으로만 돌려준다(GB1).
  const service=createPulseAuditService({store,clock:()=>now,fetchPage:async url=>url.includes('blank.example')?{ok:true,title:'',description:'',text:'   '}:{ok:false,reason:'http_403',note:AUDIT_FETCH_NOTE}});
  assert.deepEqual(await service.run({website:'http://spam',productText:'x'},{client:'1.1.1.1'}),{ok:true,audit:null});
  await assert.rejects(service.run({productName:'칩'},{client:'1.1.1.1'}),error=>error.status===400&&error.code==='SYNK_PULSE_AUDIT_EMPTY');
  await assert.rejects(service.run({productText:'x',evil:1},{client:'1.1.1.1'}),error=>error.status===400);
  const blocked=await service.run({productName:'바삭칩',industry:'food',pageUrl:'smartstore.naver.com/abc',productText:'국내산 감자 칩'},{client:'1.1.1.1'});
  assert.equal(blocked.ok,true);assert.equal(blocked.audit.fetchNote,AUDIT_FETCH_NOTE,'차단돼도 설명으로 진단');assert.equal('saved' in blocked,false);assert.equal(store.all(AUDIT_LEADS).length,0,'동의 없으면 저장하지 않는다');
  const noConsent=await service.run({productText:'칩',email:'buyer@pulse-synthetic.test',marketingConsent:false},{client:'1.1.1.1'});assert.equal('saved' in noConsent,false);assert.equal(store.all(AUDIT_LEADS).length,0);
  const saved=await service.run({productName:'바삭칩',industry:'food',productText:'국내산 감자 칩',email:'Buyer@Pulse-Synthetic.test',marketingConsent:true},{client:'1.1.1.1'});
  assert.deepEqual(Object.keys(saved).sort(),['audit','mailed','ok'],'GC1(v3): 저장 여부는 응답에 싣지 않는다');assert.deepEqual([saved.ok,saved.mailed],[true,false],'결과는 응답으로만 — 메일은 보내지 않는다');assert.equal(store.all(AUDIT_LEADS).length,1,'저장은 서버 안에서');
  const [lead]=store.all(AUDIT_LEADS);assert.equal(lead.email,'buyer@pulse-synthetic.test');assert.match(lead.hash,/^[a-f0-9]{64}$/);assert.equal(lead.industry,'food');assert.equal(lead.productName,'바삭칩');
  // 같은 주소가 다시 오면 처음 기록(동의 시각 · 제품 정보)을 덮어쓰지 않는다.
  now='2026-12-07T01:30:00.000Z';
  await service.run({productName:'남의 제품',industry:'beauty',productText:'칩 둘',email:'buyer@pulse-synthetic.test',marketingConsent:true},{client:'1.1.1.1'});
  assert.equal(store.all(AUDIT_LEADS).length,1);assert.deepEqual([store.all(AUDIT_LEADS)[0].productName,store.all(AUDIT_LEADS)[0].industry,store.all(AUDIT_LEADS)[0].consentAt],['바삭칩','food','2026-12-07T01:00:00.000Z']);
  for(let i=0;i<5;i++)await service.run({productText:'칩',email:`lead${i}@pulse-synthetic.test`,marketingConsent:true},{client:`9.9.${i}.1`});
  // 페이지가 열렸어도 읽은 글이 없고 설명도 없으면 점검을 못 했다고 알린다(GB2).
  const unread=await service.run({productName:'바삭칩',industry:'food',pageUrl:'https://blank.example/a'},{client:'4.4.4.4'});
  assert.equal(unread.audit.fetchNote,AUDIT_UNREAD_NOTE);assert.equal(unread.audit.unchecked,true);assert.equal(unread.audit.strengths.length,0);assert.doesNotMatch(unread.audit.summary,/발견되지 않았습니다|없었어요/);
  // 시간당 10회는 주소(IP)마다 센다 — 새 주소로 열 번까지 받고 열한 번째는 429, 다른 주소는 그대로 받는다.
  for(let i=0;i<AUDIT_LIMITS.perHour;i++)await service.run({productText:'칩'},{client:'2.2.2.2'});
  await assert.rejects(service.run({productText:'칩'},{client:'2.2.2.2'}),error=>error.status===429&&error.code==='SYNK_PULSE_AUDIT_BUSY');
  await service.run({productText:'칩'},{client:'3.3.3.3'});
  // 90일이 지나면 정리한다.
  now='2026-03-01T00:00:00.000Z';store.put(AUDIT_LEADS,'old',{id:'old',email:'old@pulse-synthetic.test',createdAt:now,updatedAt:now});now='2026-12-07T02:00:00.000Z';
  assert.equal(service.pruneLeads(),1);assert.equal(store.get(AUDIT_LEADS,'old'),null);
  // 정기 정리(prune)는 요청 없이도 90일 지난 리드를 지운다.
  now='2026-03-01T00:00:00.000Z';store.put(AUDIT_LEADS,'old2',{id:'old2',email:'old2@pulse-synthetic.test',createdAt:now,updatedAt:now});now='2026-12-07T03:00:00.000Z';
  assert.equal(service.prune(),1);assert.equal(store.get(AUDIT_LEADS,'old2'),null);
});

test('HTML 글 뽑기(CB1): 악성 HTML도 선형 시간에 끝나고, 날글 칸 · 주석 · 「a < b」를 바르게 다룬다',()=>{
  for(const evil of ['<'.repeat(200_000),'<a'.repeat(100_000),'<!--'.repeat(50_000),'<script>'.repeat(25_000),'<meta '.repeat(40_000)+'>','<title>'+'<'.repeat(100_000),'&#'.repeat(100_000),'<p '+'a="'.repeat(60_000)]){
    const started=performance.now();extractPageText(evil);assert.ok(performance.now()-started<1000,`1000ms 안: ${evil.slice(0,12)}…`);
  }
  const page=extractPageText('<!doctype html><TITLE>바삭칩 &amp; 친구</TITLE><Meta Content=\'설명 &lt;짧게&gt;\' NAME=description><SCRIPT type="x">alert("</div>")</SCRIPT><!-- 숨김 --><p>a < b</p><br/>둘째 줄');
  assert.equal(page.title,'바삭칩 & 친구');assert.equal(page.description,'설명 <짧게>');assert.equal(page.text,'a < b\n둘째 줄');
});

test('업종 주의 표현(GB3 · CB4 · CB5): 의뢰서 피할 말 칩이 모두 걸리고, 조사는 받침에 맞고, 자막 인용은 손님 글에서만',()=>{
  const words=(industry,text)=>buildProductAudit({industry,productText:text}).risks.map(item=>item.word);
  assert.ok(words('food','피로 회복에 좋은 차').includes('피로 회복 · 갈증 해소'));assert.ok(words('food','갈증 해소 음료').includes('피로 회복 · 갈증 해소'));
  const tired=buildProductAudit({industry:'food',productText:'피로 회복에 좋은 차예요. 하루 한 잔 가볍게 마셔요.'});
  assert.ok(tired.strengths.every(line=>!/피로/.test(line)),'피로 회복이 든 문장은 강점으로 고르지 않는다');assert.ok(tired.hooks.every(item=>!/피로 회복/.test(item.line)));
  assert.ok(words('beauty','여드름 개선 크림').includes('피부 질환 이름'));assert.ok(words('beauty','피부과 추천 세럼').includes('피부과 추천'));assert.ok(words('beauty','주름 제거 앰플').includes('기능성 표현'));
  assert.ok(words('place','예약 1위 미용실').length>=1);assert.ok(words('living','살균 100% 세제').length>=1);assert.ok(words('fashion','세계 최초 원단').includes('최초 · 유일'));assert.ok(words('app','업계 1위 앱').includes('최고 · 1위'));
  assert.equal(buildProductAudit({industry:'의류',productText:'면 100%'}).industry,'fashion');
  const twist=name=>buildProductAudit({productName:name,industry:'food',productText:'한 병 500ml'}).hooks.find(item=>item.type==='twist').line;
  assert.match(twist('올리브 오일'),/올리브 오일로 답합니다/);assert.match(twist('바삭칩'),/바삭칩으로 답합니다/);assert.match(twist('세트 1'),/세트 1로 답합니다/);assert.match(twist('Oil'),/Oil로 답합니다/);assert.match(twist('주스'),/주스로 답합니다/);
  // 찾은 강점이 없으면 시각 임팩트형 자막에 업종 기본 문장을 인용하지 않는다.
  const none=buildProductAudit({industry:'food',productText:'좋아요?'});
  assert.doesNotMatch(none.hooks.find(item=>item.type==='visual').line,/「먹는 순간의 소리/);assert.match(none.hooks.find(item=>item.type==='visual').line,/제품 이름은 마지막에/);
  assert.match(buildProductAudit({industry:'food',productText:'한 봉지 30g이라 가벼워요'}).hooks.find(item=>item.type==='visual').line,/「한 봉지 30g이라 가벼워요」/);
});

test('글자 인코딩(GB4) · DNS 시간 상한(GB6) · 검사한 IP로만 잇는 lookup(CB7)',async t=>{
  assert.equal(charsetOf('text/html; charset="euc-kr"'),'euc-kr');assert.equal(charsetOf("text/html; charset='EUC-KR'"),'euc-kr');assert.equal(charsetOf('text/html;charset=utf-8'),'utf-8');
  assert.equal(charsetOf('text/html',Buffer.from('<html><head><meta charset="euc-kr"></head>')),'euc-kr');
  assert.equal(charsetOf('text/html',Buffer.from('<meta http-equiv="Content-Type" content="text/html; charset=EUC-KR">')),'euc-kr');assert.equal(charsetOf('',Buffer.from('<p>x</p>')),'utf-8');
  const euc=Buffer.from([0xb9,0xd9,0xbb,0xe8,0xc4,0xa8]);// 「바삭칩」(EUC-KR)
  const lookup=async()=>[{address:'93.184.216.34',family:4}];
  const quoted=await fetchPublicPageText('https://shop.example/a',{lookup,get:async()=>({status:200,headers:{'content-type':'text/html; charset="euc-kr"'},body:Readable.from([Buffer.concat([Buffer.from('<p>'),euc,Buffer.from('</p>')])])})});
  assert.equal(quoted.text,'바삭칩');
  const metaOnly=await fetchPublicPageText('https://shop.example/a',{lookup,get:async()=>({status:200,headers:{'content-type':'text/html'},body:Readable.from([Buffer.concat([Buffer.from('<meta charset=euc-kr><p>'),euc,Buffer.from('</p>')])])})});
  assert.equal(metaOnly.text,'바삭칩');
  // 끝나지 않는 DNS도 남은 시간 안에 dns로 끝난다.
  const started=performance.now();const hung=await checkPublicUrl('https://slow.example/',{lookup:()=>new Promise(()=>{}),timeoutMs:40});
  assert.equal(hung.reason,'dns');assert.ok(performance.now()-started<1000);
  const slowFetch=await fetchPublicPageText('https://slow.example/',{lookup:()=>new Promise(()=>{}),timeoutMs:40,get:async()=>{throw new Error('연결하면 안 된다');}});
  assert.equal(slowFetch.ok,false);assert.ok(['dns','timeout'].includes(slowFetch.reason));
  // lookup 콜백 두 꼴.
  const lookupFn=pinnedLookup('93.184.216.34',4);
  lookupFn('shop.example',{all:true},(error,list)=>{assert.equal(error,null);assert.deepEqual(list,[{address:'93.184.216.34',family:4}]);});
  lookupFn('shop.example',{},(error,address,family)=>{assert.equal(error,null);assert.equal(address,'93.184.216.34');assert.equal(family,4);});
  lookupFn('shop.example',(error,address,family)=>{assert.equal(address,'93.184.216.34');assert.equal(family,4);});
  // 실제 Node 연결도 이름 대신 검사한 IP로 간다(.invalid 이름은 DNS로 풀리지 않는다).
  const server=http.createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end('<p>고정한 주소로 왔어요 '+req.headers.host+'</p>');});
  await new Promise(done=>server.listen(0,'127.0.0.1',done));t.after(()=>new Promise(done=>server.close(done)));
  const response=await pinnedGet(new URL(`http://pinned.invalid:${server.address().port}/`),{address:'127.0.0.1',family:4});
  const chunks=[];for await(const chunk of response.body)chunks.push(chunk);
  assert.equal(response.status,200);assert.match(Buffer.concat(chunks).toString(),/고정한 주소로 왔어요 pinned\.invalid/);
});

async function serverFixture(t,extra={}){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-audit-server-'));
  const app=createCompanyApp({dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,pulseAuditFetch:async()=>({ok:true,title:'바삭칩',description:'국내산 감자 저당 칩',text:'한 봉지 30g이라 가볍게 먹기 좋아요.\n국내산 감자를 얇게 썰어 바삭하게 구웠어요.\n아이 간식으로도 든든하고 하루 한 봉지로 딱 맞아요.'}),...extra});
  const address=await app.start(),base='http://127.0.0.1:'+address.port;
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const call=async(method,{origin='https://synk.im',body,raw,forward}={})=>{const response=await fetch(base+'/pulse/api/free-audit',{method,headers:{...(origin?{Origin:origin}:{}),...(body!==undefined||raw!==undefined?{'Content-Type':'application/json'}:{}),...(forward?{'X-Forwarded-For':forward}:{})},body:raw??(body===undefined?undefined:JSON.stringify(body))});const text=await response.text();let data=null;try{data=JSON.parse(text);}catch{}return {status:response.status,headers:response.headers,data};};
  return {app,call};
}

test('HTTP POST /pulse/api/free-audit: synk.im에만 CORS(오류 답 포함), 다른 출처는 403, 쿠키 없이 진단 한 장',async t=>{
  const f=await serverFixture(t);
  const pre=await f.call('OPTIONS');assert.equal(pre.status,204);assert.equal(pre.headers.get('access-control-allow-origin'),'https://synk.im');assert.match(pre.headers.get('access-control-allow-methods'),/POST/);
  const evilPre=await f.call('OPTIONS',{origin:'https://evil.test'});assert.equal(evilPre.status,204);assert.equal(evilPre.headers.get('access-control-allow-origin'),null);
  const ok=await f.call('POST',{body:{productName:'바삭칩',industry:'food',pageUrl:'https://shop.example/a',productText:''}});
  assert.equal(ok.status,200);assert.equal(ok.headers.get('access-control-allow-origin'),'https://synk.im');assert.equal(ok.headers.get('set-cookie'),null);
  assert.equal(ok.data.audit.productName,'바삭칩');assert.equal(ok.data.audit.disclaimer,AUDIT_DISCLAIMER);assert.ok(ok.data.audit.strengths.includes('한 봉지 30g이라 가볍게 먹기 좋아요.'));
  const empty=await f.call('POST',{body:{productName:'칩'}});assert.equal(empty.status,400);assert.equal(empty.data.code,'SYNK_PULSE_AUDIT_EMPTY');assert.equal(empty.headers.get('access-control-allow-origin'),'https://synk.im','오류 답에도 CORS');
  const evil=await f.call('POST',{origin:'https://evil.test',body:{productText:'칩'}});assert.equal(evil.status,403);assert.equal(evil.headers.get('access-control-allow-origin'),null);
  assert.equal((await f.call('GET')).status,405);
  assert.equal((await f.call('POST',{raw:'not json'})).status,400);
  const honey=await f.call('POST',{body:{productText:'칩',website:'x'}});assert.deepEqual(honey.data,{ok:true,audit:null});
});

test('HTTP POST /pulse/api/free-audit: 같은 주소(IP)는 시간당 10회 뒤 429(CORS · 코드 포함, CB6)',async t=>{
  const f=await serverFixture(t);
  const send=forward=>f.call('POST',{forward,body:{productText:'한 봉지 30g 감자칩'}});
  const results=[];for(let i=0;i<AUDIT_LIMITS.perHour+1;i++)results.push(await send(`203.0.113.${i+1}`));
  // CC4(v4): 요청마다 X-Forwarded-For를 바꿔 보내도 시험 서버는 연결 주소(127.0.0.1)로 센다 — 열 번까지 받고 열한 번째는 429, 오류 답에도 CORS와 코드를 싣는다. 주소마다 따로 세는 것은 서비스 시험이 본다.
  assert.deepEqual(results.map(item=>item.status),[...Array(AUDIT_LIMITS.perHour).fill(200),429]);
  assert.equal(results.at(-1).data.code,'SYNK_PULSE_AUDIT_BUSY');assert.equal(results.at(-1).headers.get('access-control-allow-origin'),'https://synk.im');
});

// 12-07 Track 1 v2 교차 검수 보완(GC1 · GC6 · GC7 · GC8 · GC9 · GC10 · CC2).
test('v2 무료 진단: 압축 응답 풀기 · 제목만 읽힌 페이지 · 불편 문장은 강점 아님 · 업종 별칭 · 기능성 안내 · 미확인 리드',async t=>{
  const {gzipSync,brotliCompressSync}=await import('node:zlib');
  const lookup=lookupOf({'shop.example':['93.184.216.34']});
  const html='<html><title>바삭칩</title><body><p>국내산 감자로 만든 칩이에요. 다이어트에 최고!</p></body></html>';
  // GC7: identity를 부탁하고, 그래도 압축해 오면 풀어서 읽는다. 풀지 못하면 읽기 실패로 둔다.
  const zipped=await fetchPublicPageText('https://shop.example/a',{lookup,get:async()=>page(200,'',{'content-encoding':'gzip'})});
  assert.equal(zipped.ok,false);assert.equal(zipped.reason,'encoding','빈 gzip은 풀지 못한다');
  const gz=await fetchPublicPageText('https://shop.example/a',{lookup,get:async()=>({status:200,headers:{'content-type':'text/html; charset=utf-8','content-encoding':'gzip'},body:Readable.from([gzipSync(Buffer.from(html))])})});
  assert.equal(gz.ok,true);assert.match(gz.text,/다이어트에 최고/);
  assert.deepEqual(buildProductAudit({industry:'food',pageText:gz.text}).risks.map(item=>item.word),['다이어트 효과','최고 · 1위'],'gzip 페이지에서도 주의 표현을 찾는다');
  const br=await fetchPublicPageText('https://shop.example/a',{lookup,get:async()=>({status:200,headers:{'content-type':'text/html','content-encoding':'br'},body:Readable.from([brotliCompressSync(Buffer.from(html))])})});
  assert.match(br.text,/국내산 감자/);
  const big=await fetchPublicPageText('https://shop.example/a',{lookup,maxBytes:1000,get:async()=>({status:200,headers:{'content-type':'text/html','content-encoding':'gzip'},body:Readable.from([gzipSync(Buffer.alloc(50000,97))])})});
  assert.equal(big.ok,false,'풀어서 상한을 넘으면 읽기 실패');
  const pinned=pinnedGet.toString();assert.match(pinned,/'accept-encoding':'identity'/);
  // GC9: 불편 · 단점 문장은 강점과 첫 3초 자막에 오르지 않는다.
  const negative=buildProductAudit({industry:'living',productText:'세척이 불편하고 사용 시간이 오래 걸려요.\n한 번에 두 장씩 빨리 말라요.'});
  assert.ok(!negative.strengths.some(line=>/불편|오래 걸려/.test(line)));assert.ok(!negative.hooks.some(item=>/불편|오래 걸려/.test(item.line)));
  assert.ok(negative.strengths.includes('한 번에 두 장씩 빨리 말라요.'));
  // GC10 · CC2.
  assert.equal(buildProductAudit({industry:'beauty',productText:'미백 크림이에요'}).risks.find(item=>item.word==='기능성 표현').why,'미백 · 주름 개선은 기능성 화장품 심사 또는 보고를 마친 제품만 쓸 수 있습니다.');
  for(const name of ['constructor','toString','__proto__','hasOwnProperty'])assert.equal(buildProductAudit({industry:name,productText:'튼튼한 가방'}).industry,'brand',name);
  // GC8: 설명 없이 주소만 냈는데 제목만 읽혔으면(자바스크립트로 그리는 페이지) 점검을 마쳤다고 단정하지 않는다.
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-audit-v2-'));const store=new Store(directory);
  t.after(async()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  let now='2026-12-07T01:00:00.000Z';
  const service=createPulseAuditService({store,clock:()=>now,fetchPage:async url=>url.includes('title-only')?{ok:true,title:'바삭칩 - 스마트스토어',description:'',text:''}:{ok:true,title:'짧음',description:'',text:'국내산 칩'}});
  for(const pageUrl of ['https://title-only.example/a','https://short.example/a']){
    const thin=await service.run({productName:'바삭칩',industry:'food',pageUrl},{client:'5.5.5.5'});
    assert.equal(thin.audit.fetchNote,AUDIT_UNREAD_NOTE,pageUrl);assert.equal(thin.audit.unchecked,true);assert.equal(thin.audit.strengths.length,0);assert.doesNotMatch(thin.audit.summary,/발견되지 않았습니다|없었어요/);
  }
  // GC1 · GC6: 리드는 미확인(verified:false)으로 신청마다 따로, 같은 주소는 하루 한 건, 90일 지난 같은 주소는 지우고 새로, 하루 상한을 넘으면 적지 않는다.
  const lead=(email,client='6.6.6.6')=>service.run({productText:'칩',email,marketingConsent:true},{client});
  const leads=email=>store.all(AUDIT_LEADS).filter(row=>row.email===email).length;
  assert.deepEqual(Object.keys(await lead('a@pulse-synthetic.test')).sort(),['audit','mailed','ok']);assert.equal(leads('a@pulse-synthetic.test'),1);
  const [first]=store.all(AUDIT_LEADS);assert.equal(first.verified,false);assert.match(first.id,/^[a-f0-9]{64}:[0-9a-f-]{36}$/);
  const again=await lead('A@pulse-synthetic.test');assert.equal('saved' in again,false,'응답으로 중복 여부가 드러나지 않는다');assert.equal(leads('a@pulse-synthetic.test'),1,'같은 주소는 24시간에 한 건');
  now='2026-12-08T02:00:00.000Z';await lead('a@pulse-synthetic.test','6.6.6.7');
  assert.equal(store.all(AUDIT_LEADS).filter(row=>row.email==='a@pulse-synthetic.test').length,2,'앞 기록을 덮지 않는다');
  now='2027-03-10T00:00:00.000Z';await lead('a@pulse-synthetic.test','6.6.6.8');
  assert.equal(store.all(AUDIT_LEADS).filter(row=>row.email==='a@pulse-synthetic.test').length,1,'90일 지난 같은 주소 기록은 지우고 새로 적는다');
  for(let i=0;i<AUDIT_LIMITS.leadsPerDay;i++)store.put(AUDIT_LEADS,'fill'+i,{id:'fill'+i,hash:'h'+i,email:`f${i}@pulse-synthetic.test`,createdAt:now,updatedAt:now});
  const before=store.all(AUDIT_LEADS).length;
  await lead('late@pulse-synthetic.test','6.6.6.9');assert.equal(leads('late@pulse-synthetic.test'),0,'하루 상한이면 적지 않는다');
  assert.equal(store.all(AUDIT_LEADS).length,before,'있던 기록을 밀어내지 않는다');
});

// v3(GC4 · GC5 · GC6 · GC7): 머리 · 메뉴 · 바닥은 본문이 아니고, 꾸밈 태그는 붙여 읽고, 일부만 읽으면 단정하지 않고, 주의 문장은 강점이 아니다.
test('v3 무료 진단: 메뉴만 있는 빈 페이지 · 꾸밈 태그 「1위」 · 잘린 페이지 · 사용상 주의 문장',async()=>{
  const page=extractPageText('<header>로그인 장바구니</header><nav>배송 조회 · 고객센터 · 마이페이지</nav><main><p>업계 <b>1</b>위 제품이에요.</p></main><footer>사업자 정보 · 이용약관</footer>');
  assert.equal(page.text,'업계 1위 제품이에요.');assert.equal(page.truncated,undefined);
  assert.ok(buildProductAudit({productName:'칩',industry:'food',productText:page.text}).risks.some(item=>/1위/.test(item.found||item.word)),'인라인 태그를 붙여 「1위」를 잡는다');
  const long=extractPageText('<p>'+'바삭한 감자칩이에요. '.repeat(3000)+'</p>');assert.equal(long.truncated,true);assert.ok(long.text.length<=AUDIT_LIMITS.textChars);
  const card=buildProductAudit({productName:'컵',industry:'living',productText:'한 번에 세척할 수 있어 간편해요.\n뜨거운 물을 부으면 용기가 휘어질 수 있어요.'});
  assert.ok(!card.strengths.includes('뜨거운 물을 부으면 용기가 휘어질 수 있어요.'),'주의 문장은 강점이 아니다');
  assert.ok(card.hooks.every(item=>!item.line.includes('휘어')),'자막에도 쓰지 않는다');
  const store={all:()=>[],transaction:fn=>fn(),put(){},remove(){}};
  const menu=createPulseAuditService({store,fetchPage:async()=>({ok:true,title:'쇼핑몰',description:'',text:'로그인 장바구니 배송'})});
  const thin=await menu.run({productName:'칩',industry:'food',pageUrl:'https://menu.example/a'},{client:'7.7.7.1'});
  assert.equal(thin.audit.unchecked,true);assert.equal(thin.audit.fetchNote,AUDIT_UNREAD_NOTE);
  const cut=createPulseAuditService({store,fetchPage:async()=>({ok:true,title:'칩',description:'',text:'국내산 감자를 얇게 썰어 바삭하게 구웠어요. 한 봉지 30g이라 가볍게 먹기 좋아요. 아이 간식으로도 든든하고 하루 한 봉지로 딱 맞는 양이라 부담 없이 즐기실 수 있어요.',truncated:true})});
  const partial=await cut.run({productName:'칩',industry:'food',pageUrl:'https://big.example/a'},{client:'7.7.7.2'});
  assert.equal(partial.audit.unchecked,true);assert.match(partial.audit.fetchNote,/페이지 일부만 읽어/);assert.doesNotMatch(partial.audit.summary,/발견되지 않았습니다|없었어요/);assert.ok(partial.audit.strengths.length>0);
});

// v4(GC3 · GC4 · GC5 · GC6 · GC7 · GC8 · GC9): 진단 지문 아홉 칸 · 긴 페이지 직접 입력 · 제목만 읽힌 페이지 안내 · 금지 · 메타 문장 · 「No. 12」 · 따옴표 속 「>」 · 본문 머리말.
test('v4 무료 진단: 지문 아홉 칸 · 긴 글 일부 점검 · 제목만 읽힘 안내 · 금지 · 메타 문장 · 순위 오탐 · 따옴표 속 > · 본문 header',async()=>{
  const {createHash}=await import('node:crypto');
  assert.deepEqual([...AUDIT_CORE_FIELDS],['name','kind','oneThing','audience','facts','screenText','useNote','size','pageUrl']);
  const base={name:'바삭칩',kind:'food',oneThing:'바삭함',audience:'직장인',facts:'30g',screenText:'바삭',useNote:'',size:'9:16',pageUrl:'https://shop.example/a'};
  assert.equal(auditCoreHash(base),createHash('sha256').update(JSON.stringify(AUDIT_CORE_FIELDS.map(key=>base[key]))).digest('hex').slice(0,16));
  for(const key of ['audience','screenText','useNote','size'])assert.notEqual(auditCoreHash({...base,[key]:base[key]+'x'}),auditCoreHash(base),key+'도 지문에 든다');
  assert.notEqual(auditCoreHash({name:'a|b',kind:''}),auditCoreHash({name:'a',kind:'b'}),'「|」가 칸 경계를 흐리지 않는다');
  // GC4: pageText를 직접 넘겨도 상한을 넘으면 일부 점검으로 표시한다.
  const big=buildProductAudit({productName:'칩',industry:'food',pageText:'바삭한 감자칩이에요. '.repeat(3000)});
  assert.equal(big.unchecked,true);assert.equal(big.fetchNote,AUDIT_PARTIAL_NOTE);assert.match(big.summary,/일부만 읽어/);
  const store={all:()=>[],transaction:fn=>fn(),put(){},remove(){}};
  /* GA12(v4-r2): 본문 하나는 상한 안이고 제목 · 설명을 합쳐야 넘는 경계 — 끝의 「다이어트에 좋아요.」가 잘려 일부 점검으로 선다. */ const longText='바삭한 감자칩이에요. '.repeat(1660)+'다이어트에 좋아요.';assert.ok(longText.length<=20000&&longText.length>19900,String(longText.length));
  const longPage=createPulseAuditService({store,fetchPage:async()=>({ok:true,title:'칩'.repeat(100),description:'설명 '.repeat(200),text:longText})});
  const cut=await longPage.run({productName:'칩',industry:'food',pageUrl:'https://big.example/a'},{client:'8.8.8.1'});
  assert.equal(cut.audit.unchecked,true);assert.equal(cut.audit.fetchNote,AUDIT_PARTIAL_NOTE,'제목 · 설명까지 합쳐 상한을 넘으면 일부 점검');
  assert.ok(!JSON.stringify(cut.audit.risks).includes('다이어트'),'상한 밖으로 밀린 끝 문장은 읽지 않는다');
  assert.ok(buildProductAudit({productName:'칩',industry:'food',pageText:longText}).risks.some(item=>/다이어트/.test(item.found||item.word)),'본문만이면 끝까지 읽는다');
  // GC5: 제목만 읽혔는데 손님 설명이 있으면 설명 기준으로 진단했다고 알린다.
  const titleOnly=createPulseAuditService({store,fetchPage:async()=>({ok:true,title:'쇼핑몰',description:'',text:''})});
  const fetched=await titleOnly.run({productName:'칩',industry:'food',pageUrl:'https://menu.example/a',productText:'국내산 감자 칩이에요. 한 봉지 30g이라 가볍게 먹기 좋아요.'},{client:'8.8.8.2'});
  assert.equal(fetched.audit.fetchNote,AUDIT_FETCH_NOTE);assert.notEqual(fetched.audit.unchecked,true);
  // GC6 · CC2: 금지 · 경고 문장과 메타 문장은 강점이 아니다.
  const warn=buildProductAudit({productName:'국',industry:'food',productText:'전자레인지로 3분 이상 가열하지 마세요.\n리뷰 1,200개 · 평점 4.9\n무이자 할부 3개월 가능해요.\n2026년 12월 7일 출고 시작해요.\n국내산 사골로 12시간 끓여 진해요.'});
  assert.ok(warn.strengths.includes('국내산 사골로 12시간 끓여 진해요.'));
  assert.ok(warn.strengths.every(line=>!/가열하지|리뷰|할부|2026년/.test(line)),warn.strengths.join(' / '));
  // GC7: 옵션 번호 · 11위는 「최고 · 1위」가 아니고, No.1 · 1위는 그대로 잡는다.
  const risk=text=>buildProductAudit({productName:'틴트',industry:'beauty',productText:text}).risks.some(item=>item.word==='최고 · 1위');
  assert.equal(risk('옵션 No. 12 라이트 베이지로 골라 보세요.'),false);assert.equal(risk('판매 순위 11위에 올랐어요.'),false);
  assert.equal(risk('판매 No.1 틴트예요.'),true);assert.equal(risk('업계 1위 틴트예요.'),true);
  // GC8: 따옴표 속 「>」에서 태그가 끝나지 않고, 닫히지 않은 따옴표는 안전하게 끝난다.
  assert.equal(extractPageText('<p title="a > b">본문 글이에요.</p>').text,'본문 글이에요.');
  assert.equal(typeof extractPageText('<p title="열림>글'+'<a title="x>'.repeat(5000)).text,'string');
  const started=performance.now();extractPageText('<a title="x>'.repeat(20000));assert.ok(performance.now()-started<1000,'깨진 따옴표가 많아도 선형');
  // GC9: 본문 밖 header는 건너뛰고, article · main 안의 header는 제목으로 읽는다.
  const doc=extractPageText('<header>로그인 장바구니</header><article><header><h1>아토피 치료 크림</h1></header><p>순한 크림이에요.</p></article><header>바닥 메뉴</header>');
  assert.match(doc.text,/아토피 치료 크림/);assert.doesNotMatch(doc.text,/로그인|바닥 메뉴/);
});

// v4-r2(GA9 · GA10 · GA18): 「불가리아산」은 금지가 아니고, 따옴표는 「=」 뒤에서만 속성값을 열며, section 안의 header는 본문 제목이다.
test('v4-r2 무료 진단: 불가리아산 강점 · O\'Reilly 속성 · 따옴표 속 > · section 안 header',()=>{
  const audit=buildProductAudit({productName:'요거트',industry:'food',productText:'불가리아산 원유를 12시간 발효해 진한 풍미를 살렸어요.\n피하지방 걱정 없이 매일 한 컵 산뜻해요.\n세탁 불가 제품이에요. 가볍게 들고 다녀요.'});
  assert.ok(audit.strengths.includes('불가리아산 원유를 12시간 발효해 진한 풍미를 살렸어요.'),audit.strengths.join(' / '));
  assert.ok(audit.strengths.every(line=>!/세탁 불가/.test(line)));
  assert.equal(extractPageText('<p data-maker=O\'Reilly>국내산 원유 100%</p><p>둘째 줄</p>').text,'국내산 원유 100%\n둘째 줄');
  assert.equal(extractPageText('<p data-track="목록 > 1위 버튼">본문</p>').text,'본문');
  assert.equal(extractPageText('<header><nav>로그인</nav><p>장바구니</p></header><section><header><h2>본문 제목</h2></header><p>본문 글</p></section>').text,'본문 제목\n본문 글');
  const started=Date.now();extractPageText('<p a="x>'.repeat(20000)+'<p a=\'y>'.repeat(20000));assert.ok(Date.now()-started<1000,'닫히지 않은 따옴표가 많아도 1초 안');
});
