import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { 산정, 견적대상, 견적안내, 견적준비, 견적붙이기, 견적보관 } from '../tools/문의답장/견적.mjs';
import { 기본원장폴더, 운영원장인가 } from '../tools/문의답장/원장.mjs';
import { 묶기, 카드준비, 카드머리 } from '../tools/문의답장/핵심.mjs';
import { 원장읽기 } from '../tools/문의답장/원장.mjs';
import 액션 from '../tools/lib/텔레그램액션.js';
import 동기 from '../tools/lib/워크스페이스승인동기.js';
import { opsApprovalItem } from '../docs/마케팅/온라인마케팅지도/engagement/company/ops-approvals.mjs';
import { 결정회차, 초안회차, 보낸행덧씌우기 } from '../tools/문의답장/실행.mjs';
import { 초안지시문 } from '../tools/문의답장/초안.mjs';
import { main } from '../tools/문의답장/cli.mjs';
import { classifyWebsiteInquiry } from '../docs/마케팅/온라인마케팅지도/engagement/company/website-inquiry-service.mjs';
import { offers } from '../tools/신사업/구매문의.mjs';

const now = Date.parse('2026-12-14T14:58:00Z');
const base = { id:'a', email:'nobody@mock.demo', revision:1, status:'new', consent:true,
  createdAt:new Date(now).toISOString(), classification:{category:'product'} };
const row = (message, changes={})=>({...base,message,...changes});
const name = row('[한글 이름 선물 견적]\n예산(통화 포함): 2만 7천 원\n희망 구매 시기: 다음 주');
const training = row('[Hotel front desk training quote]\nBudget (with currency): MNT 500,000\nPurchase timing: next month\nParticipants: 8\nDuration: 90 min',{ id:'b' });
const rates = {name:43200, hotel:67890}; // 시험용 임의 단가
const conf = {version:1, hourlyKRW:rates};
const draft = {language:'ko', subject:'[SYNK] 문의하신 내용 확인',body:'안녕하세요.\n\n원하시는 일정을 알려 주세요.\n\nSYNK', context:'문의 응대', korean:'', check:[]};
function setup(t) {
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'synk-quote-test-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  fs.writeFileSync(path.join(folder,'산정기준.json'),JSON.stringify(conf));
  return {folder,render:()=>Buffer.from('fixture')};
}
test('실제 승인 버스는 견적 지문과 결정 번호만 보내며 승인 전, 변경 후, 중복 실행에서 발송하지 않는다',async t=>{
  for (const change of ['valid','tamper','edited','unknown','partial','rate']){
    const opt=setup(t),dir=path.join(opt.folder,'ledger'),calls=[];
    const env={SYNK_OPS_APPROVAL_CHANNEL:'workspace'};
    const 액션옵션={env,상태파일:path.join(opt.folder,'actions.json')};
    const rows=[structuredClone(name)];
    if(change==='partial')rows.push({...training,consent:false});
    if(change==='rate')fs.writeFileSync(path.join(opt.folder,'산정기준.json'),'{}');
    const ws={async get(route){
      if(route==='/api/website-inquiries')return {items:structuredClone(rows)};
      if(route==='/api/crm/inquiry-meta')return {byId:{}};
      throw Error('unexpected read');
    },async post(route,data){
      calls.push({route,data});
      if(change==='unknown')throw Error('connection lost');
      return {ok:true,relayOff:false,sentAt:new Date(now).toISOString()};
    }};
    const args={ws,dir,now,액션,액션옵션,견적설정:opt,실행:true,초안쓰기:async()=>({ok:true,draft})};
    const run=await 초안회차(args);
    const entries=()=>액션.목록({...액션옵션,지금:now});
    if(change==='partial'||change==='rate'){
      assert.equal(entries().length,0,change);
      assert.equal(run.failed.length,1,change);
      continue;
    }
    assert.equal(run.drafted.length,1,JSON.stringify(run));
    const it=entries()[0],card=opsApprovalItem(동기.액션항목(it));
    assert.equal(card.meta.quote.lines[0].kind,'name');
    assert.equal(card.meta.quote.lang,'ko');
    assert.equal(card.fingerprint,it.fingerprint);
    await 결정회차(args);
    assert.equal(calls.length,0);
    const decisionId='00000000-1111-4444-bbbb-222222222222';
    const result=액션.외부결정적용({token:it.token,decision:'approve',fingerprint:it.fingerprint,decisionId,decidedAt:new Date(now).toISOString()},액션옵션);
    assert.equal(result.ok,true);
    if(change==='tamper'){
      const state=JSON.parse(fs.readFileSync(액션옵션.상태파일,'utf8'));
      state.items[it.token].meta.quote.lines[0].amount++;
      fs.writeFileSync(액션옵션.상태파일,JSON.stringify(state));
    }
    if(change==='edited'){rows[0].message+='\n수량: 2';rows[0].revision++;}
    const send=await 결정회차(args);
    await 결정회차({...args,now:now+3600000});
    if(change==='tamper'||change==='edited'){assert.equal(calls.length,0);continue;}
    assert.equal(calls.length,1,JSON.stringify(send));
    assert.equal(calls[0].route,'/api/website-inquiries/a/send-quote-reply');
    assert.deepEqual(calls[0].data.quoteApproval,{decisionId,fingerprint:it.fingerprint,rowIds:['a']});
    assert.doesNotMatch(JSON.stringify(calls[0].data),/quoteAmounts|quotePdf|hourly|@mock/);
    assert.equal(send.sent.length,change==='valid'?1:0);
    if(change==='unknown'){
      assert.equal(원장읽기(dir).cards[it.fingerprint].state,'uncertain');
      rows.push(structuredClone(training));
      await 초안회차({...args,now:now+7200000});
      assert.equal(entries().length,1);
    }
  }
});

test('승인함에서 답장 글을 고쳐 보낸 견적은 처음 초안을 그대로 두고 나간 글을 곁에 적으며, 다음 초안은 나간 글을 읽는다',async t=>{
  const 고친='안녕하세요.\n\n일정은 다음 주로 잡아 두었어요.\n\nSYNK',명세='견적 명세';
  for(const 나간글 of [고친,undefined,'']){
    const opt=setup(t),dir=path.join(opt.folder,'ledger'),rows=[structuredClone(name)];
    const 액션옵션={env:{SYNK_OPS_APPROVAL_CHANNEL:'workspace'},상태파일:path.join(opt.folder,'actions.json')};
    const 몸=(나간글||draft.body)+'\n\n'+명세,부름=[];
    const ws={async get(route){return route==='/api/website-inquiries'?{items:structuredClone(rows)}:{byId:{}};},
      async post(route,data){부름.push(data);Object.assign(rows[0],{status:'replied',replyDraft:몸,revision:rows[0].revision+1});
        return {ok:true,relayOff:false,sentAt:new Date(now).toISOString(),quoteMoved:[],quoteReplyBody:몸,...(나간글===undefined?{}:{quoteReplyText:나간글})};}};
    const args={ws,dir,now,액션,액션옵션,견적설정:opt,실행:true,초안쓰기:async()=>({ok:true,draft})};
    await 초안회차(args);
    const [it]=액션.목록({...액션옵션,지금:now});
    액션.외부결정적용({token:it.token,decision:'approve',fingerprint:it.fingerprint,decisionId:'00000000-1111-4444-bbbb-222222222222',decidedAt:new Date(now).toISOString()},액션옵션);
    assert.equal((await 결정회차(args)).sent.length,1);
    assert.equal(부름[0].body,draft.body,'PC는 처음 초안으로 보내기를 부른다');
    const 원장=원장읽기(dir),c=원장.cards[it.fingerprint];
    assert.deepEqual([c.state,c.draft.body,c.sentBody,c.sentQuoteBody],['sent',draft.body,나간글||undefined,몸],String(나간글));
    // 서버의 문의가 아직 「새 문의」로 보여도(목록이 늦음) 나간 글로 답한 문의로 읽는다
    const [끝난]=보낸행덧씌우기(rows,원장),[늦은]=보낸행덧씌우기([{...rows[0],status:'new',replyDraft:'옛 초안'}],원장);
    assert.deepEqual([끝난.sentByUs.body,늦은.sentByUs.body,늦은.status,늦은.replyDraft],[나간글||draft.body,나간글||draft.body,'replied',나간글||draft.body]);
  }
});

test('두 양식과 두 언어를 모두 인식하고 지난 문의와 섞지 않는다',()=>{
  for(const [kind,o] of Object.entries(offers)) for(const label of o.labels) {
    const g=묶기([row(label.normalize('NFD'),{consent:'위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.'})])[0];
    assert.equal(견적대상(g)[0].kind,kind);
    assert.match(카드머리({group:g, draft, now}).제목,/견적/);
  }
  for(const edit of [{consent:false},{consent:''},{consent:undefined},{email:'x@example.org'},{email:'x@synk.im'},
    {status:'replied'},{status:'closed'},{classification:{isTest:true}},{classification:{category:'solio-app'}},
    {registration:{waitlistOnly:true}},{salesPurpose:{decision:'other'}},{salesPurpose:{suspected:true}},
    {message:name.message+'\n실제 문의 아님'},{message:name.message+'\n[호텔 프런트 교육 견적]'},
    {message:'호텔 견적 좀 주세요'},{message:'[SYNK 사전예약]'}]) {
    assert.deepEqual(견적대상({rows:[{...name,...edit}]}),[]);
  }
  assert.deepEqual(견적대상({rows:[name],test:true}),[]);
  assert.deepEqual(견적대상({rows:[name],history:[row('개인정보를 지워 주세요')]}),[]);
  assert.deepEqual(견적대상({rows:[row('다른 문의')],history:[training]}),[]);
  for (const br of ['\u0085','\u000b','\u000c','\u2028','\n']) for (const tag of ['[TEST]','실제 문의 아님','[SYNK 기능 점검']) {
    assert.deepEqual(견적대상({rows:[row((name.message+br+tag).normalize('NFD'))]}),[]);
  }
});
test('공개 양식 네 곳의 기본 문구와 고객이 더 적은 권리 요청을 구분한다',()=>{
  const forms = {
    "ko-name": "[한글 이름 선물 견적]\n유료 상품인 한글 이름 포스터와 따라 쓰기 두 쪽 PDF의 무료 견적을 요청합니다. 개인 이름과 연락처는 본문에 적지 않고 아래에 예산과 희망 구매 시기만 남깁니다.\n\n예산(통화 포함):\n희망 구매 시기:",
    "en-name": "[Hangul name gift quote]\nI would like a free quote for the paid Hangul name poster and tracing PDF (2 pages). I am leaving out personal names and contact details and sharing only my budget and purchase timing below.\n\nBudget (with currency):\nPurchase timing:",
    "ko-hotel": "[호텔 프런트 교육 견적]\n호텔 한 지점 프런트팀의 미니바 요금 정정과 공항버스 안내 두 실습 유료 교육에 대한 무료 견적을 요청합니다. 교육 진행은 2027년 2월부터 희망하며, 직원과 고객 정보는 본문에 적지 않고 아래에 예산과 희망 구매 시기만 남깁니다.\n\n예산(통화 포함):\n희망 구매 시기:",
    "en-hotel": "[Hotel front desk training quote]\nI would like a free quote for paid front desk training for one hotel branch covering two practice exercises in minibar billing corrections and airport bus guidance from February 2027 onward. I am leaving out staff and guest details and sharing only our budget and purchase timing below.\n\nBudget (with currency):\nPurchase timing:"
  };
  for (const [k, message] of Object.entries(forms)) {
    const input = row(message,{type:k.includes('hotel')?'SHIFT · AI 교육':'LAB · 한국어 교육'});
    input.classification = classifyWebsiteInquiry(input);
    const g = 묶기([input])[0];
    assert.equal(견적대상(g)[0].kind,k.split('-')[1]);
    assert.equal(묶기([{...input,classification:{reviewNeeded:true}}]).length,0);
    for (const tail of ['정보를 정정해 주세요','제 정보를 삭제해 주세요','correct my email','delete my data','Stop emailing me']) {
      assert.equal(묶기([{...input,message:message+'\n'+tail}]).length,0);
    }
    if (k.includes('hotel')) {
      assert.equal(묶기([{...input,message:message+'\n'+(k==='ko-hotel'?'삭제해 주세요':'Please delete')}]).length,0);
    }
  }
});
test('희망 예산과 산정 금액 분리, 수량과 시간, 올림, 범위 초과',()=>{
  const [a,b]=견적대상({rows:[name,training]});
  assert.equal(a.budget,'27,000원'); assert.equal(b.budget,'500,000 MNT');
  const x=산정(a,rates), y=산정(b,rates);
  assert.equal(x.minutes,20); assert.equal(x.amount,15000); assert.match(x.scope,/가정/);
  assert.equal(산정({...a,budget:'임의 변경'},rates).amount,x.amount);
  assert.equal(y.minutes,210); assert.equal(y.amount,238000); assert.match(y.scope,/8명/);
  const [many,team]=견적대상({rows:[row(name.message+'\n수량: 3건'),row(training.message+'\n인원: 42명')]});
  assert.equal(산정(many,rates).minutes,60); assert.equal(산정(many,rates).amount,44000);
  assert.match(산정(team,rates).flags.join(' '),/재산정/);
  assert.match(산정({...b,people:12},rates).flags.join(' '),/12명/);
  for (const rate of [0, -1, '42000', 1.5, Infinity, NaN, 1000001]) assert.throws(()=>산정(a,{name:rate}),/RATE/);
});
test('개수를 적지 않은 이름 선물은 아래에 붙는 견적이 이름 하나를 기준으로 한 것이라고 알리게 한다',()=>{
  const 안내=(...rows)=>견적안내(견적대상({rows}));
  for(const rows of [[name],[training,name],[row(name.message+'\n수량: 여러 개')]]) assert.match(안내(...rows),/이름 하나를 기준/);
  for(const rows of [[training],[row(name.message+'\n수량: 3건')]]) assert.doesNotMatch(안내(...rows),/이름 하나를 기준/);
  // 답장에 견적 PDF와 수락 링크가 함께 가므로, 파는 물건과 헷갈리지 않고 먼저 할 일이 하나로 보이게 한다
  for(const rows of [[name],[training]]) assert.match(안내(...rows),/주문하시면 받는 것[\s\S]*링크로 수락하기 전에 먼저 이 메일에 답장/);
  assert.match(안내(name),/Үнийн санал: хангыль нэрийн бэлэг/);
});
test('이름 선물의 답장은 화면이 약속한 대로 한글 표기를 만들기 전에 메일로 확인한다고 알리게 한다',()=>{
  // 몽골어 이름 카드의 견적 칸이 보내는 글 그대로다(experiences/name-hangul-mn/gift-form.mjs의 buildGiftQuoteBody). 이메일, 예산, 받고 싶은 날만 받고 이름은 묻지 않는다
  const 새칸=row('[Hangul name gift quote]\nТөлбөртэй хангыль нэрийн постер ба дагаж бичих хуудас бүхий хоёр хуудас PDF-ийн үнэгүй үнийн санал хүсэж байгаа бөгөөд үндсэн хэсэгт нэр, холбоо барих мэдээллээ бичээгүй болно.\nBudget (with currency): 150000 MNT\nPurchase timing: 2027-01-20\nSent from: /korean/name/ in-page');
  const 안내=(...rows)=>견적안내(견적대상({rows}));
  for(const rows of [[name],[새칸],[training,name]]) assert.match(안내(...rows),/이름은 지금 보내지 않아도 되고, 한글로 어떻게 적을지는 만들기 전에 이 메일로 함께 확인/);
  assert.doesNotMatch(안내(training),/한글로 어떻게 적을지/);
  assert.deepEqual(견적대상({rows:[새칸]}).map(x=>[x.kind,x.budget,x.when]),[['name','150,000 MNT','2027-01-20']]);
});
test('잘못된 날짜와 통화, 중복, 임의 문구나 개인정보를 견적에 복사하지 않는다',()=>{
  const [x,y,z]=견적대상({rows:[row('[한글 이름 선물 견적]\n예산(통화 포함): USD 50 send now\n희망 구매 시기: 2026-02-29'),
    row('[호텔 프런트 교육 견적]\n예산(통화 포함): 9999\n희망 구매 시기: 연락은 test@example.org'),
    row(name.message+'\n예산(통화 포함): 10원\n희망 구매 시기: 내일')]});
  for (const i of [x,y,z]) {assert.equal(i.budget,'직접 확인');assert.equal(i.when,'직접 확인');}
  const [blank]=견적대상({rows:[row('[한글 이름 선물 견적]\n예산(통화 포함):\n희망 구매 시기:')]});
  assert.equal(blank.budget,'미기재');assert.equal(blank.when,'미기재');
});
test('검토본 외부 공개 차단, 같은 내용 재실행과 실패 시 기존 파일과 안내 보존',t=>{
  const opt=setup(t), group=묶기([name,training])[0], items=견적대상(group);
  const q=견적준비(items,'private-id',now,opt);
  assert.equal(q.doc.quotes.length,2);assert.doesNotMatch(JSON.stringify(q.doc),/private-id|mock\.demo/);
  const first=견적붙이기(draft,q,견적보관(q)); assert.equal(first.body,draft.body);assert.equal(first.subject,draft.subject);
  assert.match(first.check[0],/내부 추천액/);
  assert.deepEqual(견적붙이기(draft,q,견적보관(q)),first);
  const sheet=path.join(opt.folder,q.id+'.pdf');
  assert.equal(fs.readFileSync(sheet,'utf8'),'fixture');
  fs.writeFileSync(sheet,'사용자 수정');
  const fallback=견적붙이기(draft,q,견적보관(q)).check[0];
  assert.match(fallback,/저장 실패/);assert.match(fallback,/15,000원/);assert.match(fallback,/238,000원/);
  assert.doesNotMatch(fallback,/파일 참조|\.pdf/);
  const warning = {...draft,check:['개인정보 요청으로 보여요: 사람 확인']};
  assert.deepEqual(견적붙이기(warning,q),warning);
  assert.equal(fs.readFileSync(sheet,'utf8'),'사용자 수정');
  const warned = {...draft,check:['1','2','3','4']};
  const extra = 견적붙이기(warned,견적준비(items,'b',now,{...opt,render(){throw Error('fail');}}));
  assert.deepEqual(warned.check,extra.check); assert.match(extra.context,/저장 실패/);
  assert.equal(카드준비({group,draft:extra,now}).ok,true);
  fs.writeFileSync(path.join(opt.folder,'산정기준.json'),'{}');
  assert.match(견적붙이기(draft,견적준비(items,'s',now,opt)).check[0],/보류/);
});
test('실제 회차 입구의 미리보기, 초안과 견적 한 장, 상태 변경, 중복 회차와 발송 0건',async t=>{
  const opt=setup(t), dir=path.join(opt.folder,'ledger');
  let rows=[name], writes=0, cards=[], prompts=[], reads=0;
  const ws={async get(key){
    if (key==='/api/website-inquiries') return {items:structuredClone(rows)};
    if (key==='/api/crm/inquiry-meta') return {byId:{}};
    throw Error('unexpected');
  },async post(){writes++;throw Error('외부 쓰기 금지');}};
  const 액션={목록:()=>cards,보내기:async it=>{assert.equal(it.env.SYNK_OPS_APPROVAL_CHANNEL,'workspace');
    cards.push({...it,status:'pending',channel:'workspace'});return {ok:true,channel:'workspace'};}};
  const args={ws,dir,now,액션,견적설정:opt,초안쓰기:async c=>{prompts.push(초안지시문(c));return {ok:true,draft};}};
  const pdf=()=>fs.readdirSync(opt.folder).filter(f=>f.endsWith('.pdf'));
  await 초안회차(args);assert.equal(prompts.length,0);assert.equal(cards.length,0);assert.equal(pdf().length,0);
  const run=()=>초안회차({...args,실행:true});
  const result=await run(); assert.equal(result.drafted.length,1,JSON.stringify(result));
  assert.equal(cards.length,1); assert.equal(pdf().length,1);
  assert.match(prompts[0],/수량/);assert.doesNotMatch(prompts[0],/43200|15,000원|산정기준|nobody/);
  assert.match(cards[0].text,/내부 추천액/);assert.match(cards[0].text,/15,000원/);
  assert.doesNotMatch(cards[0].text.split('보낼 본문\n').at(-1),/추천액|15,000|\.pdf/);
  await run();assert.equal(cards.length,1);assert.equal(pdf().length,1);
  rows=[{...training,email:'mock@team.demo'}];
  await 초안회차({...args,실행:true,초안쓰기:async()=>{reads++;rows[0].status='replied';return {ok:true,draft};}});
  assert.equal(reads,1);assert.equal(pdf().length,1);assert.equal(cards.length,1);assert.equal(writes,0);
  rows=[{...training,email:'other@local.demo'}];
  const bad=await 초안회차({...args,실행:true,초안쓰기:async()=>({ok:true,draft:{...draft,subject:'형식 오류'}})});
  assert.equal(bad.failed.length,1);assert.equal(pdf().length,1);
  rows=[{...training,id:'c',email:'second@mock.demo'}];
  await 초안회차({...args,실행:true,초안쓰기:async()=>({ok:true,draft:{...draft,check:['개인정보 요청으로 보여요: 직접 확인']}})});
  assert.equal(cards.length,1);assert.equal(pdf().length,1);
  assert.match(cards[0].fingerprint,/^iq4:/);
  assert.equal(cards[0].meta.quote.lines[0].amount,15000);
  assert.doesNotMatch(JSON.stringify(cards[0].meta.quote),/43200|nobody|hourly|budget|when|"Q-/);
  assert.equal(writes,0);
});

test('사람이 고친 초안도 견적과 함께 올라가 앞 카드를 밀어내고, 승인하면 견적 답장으로 나간다',async t=>{
  const opt=setup(t),dir=path.join(opt.folder,'ledger'),calls=[],waits=[],lines=[];
  const 액션환경={SYNK_OPS_APPROVAL_CHANNEL:'workspace',LOCALAPPDATA:path.join(opt.folder,'local')};
  const 액션상태파일=path.join(opt.folder,'actions.json'),액션옵션={env:액션환경,상태파일:액션상태파일};
  const rows=[structuredClone(name)];
  const ws={async get(route){
    if(route==='/api/website-inquiries')return {items:structuredClone(rows)};
    if(route==='/api/crm/inquiry-meta')return {byId:{}};
    throw Error('unexpected read');
  },async post(route,data){calls.push({route,data});return {ok:true,relayOff:false,sentAt:new Date(now).toISOString()};}};
  const 견적설정={folder:opt.folder,render:(doc,ms)=>{waits.push(ms);return Buffer.from('fixture');}};
  const auto=await 초안회차({ws,dir,now,액션,액션옵션,견적설정,실행:true,초안쓰기:async()=>({ok:true,draft})});
  assert.equal(auto.drafted.length,1,JSON.stringify(auto));
  const body=path.join(opt.folder,'body.txt');
  fs.writeFileSync(body,'안녕하세요.\n\n이름을 몇 개 만들지 알려 주세요.\n\nSYNK');
  const run=extra=>main(['초안올리기','--문의','a','--말','ko','--제목','[SYNK] 이름 선물 안내','--본문파일',body,'--원장폴더',dir,...extra],
    {출력:x=>lines.push(String(x)),경고:()=>{},env:{...process.env,LOCALAPPDATA:path.join(opt.folder,'local')},now,ws,액션상태파일,액션환경,견적설정});
  assert.equal(await run([]),0);assert.match(lines.at(-1),/견적 1건도 함께 싣는다/);
  assert.equal(await run(['--실행']),0,lines.at(-1));
  const items=Object.values(액션.상태읽기(액션상태파일).items).sort((a,b)=>a.seq-b.seq);
  assert.deepEqual(items.map(x=>x.status),['superseded','pending']);
  const it=items[1],card=원장읽기(dir).cards[it.fingerprint];
  assert.match(it.fingerprint,/^iq4:/);assert.equal(card.manual,true);
  assert.equal(it.meta.quote.lines[0].amount,items[0].meta.quote.lines[0].amount);
  assert.match(card.draft.check[0],/견적검토 폴더의 Q-[0-9A-F]{12}\.pdf/);assert.doesNotMatch(card.draft.body,/추천액|\.pdf/);
  // 바쁜 PC에서도 그릴 시간을 준다. 마감이 없는 회차와 손으로 올릴 때는 2분이다
  assert.deepEqual(waits,[120000,120000]);
  const decisionId='00000000-1111-4444-bbbb-333333333333';
  assert.equal(액션.외부결정적용({token:it.token,decision:'approve',fingerprint:it.fingerprint,decisionId,decidedAt:new Date(now).toISOString()},액션옵션).ok,true);
  const sent=await 결정회차({ws,dir,now,액션,액션옵션});
  assert.equal(sent.sent.length,1,JSON.stringify(sent));
  assert.equal(calls[0].route,'/api/website-inquiries/a/send-quote-reply');
  assert.equal(calls[0].data.quoteApproval.fingerprint,it.fingerprint);
});

test('운영 경로 판정은 CLI 기본 위치와 일치하고 임시 폴더를 제외한다',t=>{
  const env={...process.env};delete env.SYNK_INQUIRY_REPLY_DIR;
  assert.equal(운영원장인가(기본원장폴더(env),env),true);
  assert.equal(운영원장인가(setup(t).folder,env),false);
});

// 전체 PC 시험에서는 실제 글꼴과 로고를 읽는다. 설치 환경이 다른 CI에서는 이 검사를 명시적으로 요청할 때만 한다.
if(process.env.SYNK_QUOTE_PDF_TEST==='1') test('운영 렌더러가 한국어 두 쪽 PDF를 만들고 다시 만들어도 바이트가 같다',t=>{
  const {folder}=setup(t);
  const items=견적대상({rows:[name,training]});
  const build=()=>견적준비(items,'paper',now,{folder,sample:true});
  const first=build(), next=build();
  assert.ok(first.pdf && first.pdf.length>10000);
  assert.equal(first.pdf.subarray(0,5).toString(),'%PDF-');
  assert.match(first.pdf.toString('latin1'),/\/Count 2\b/);
  assert.equal(first.pdf.equals(next.pdf),true);
  assert.equal(견적보관(first),true);assert.equal(견적보관(next),true);
});
