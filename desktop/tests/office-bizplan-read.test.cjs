'use strict';
/* 읽기 기준과 읽기 검수(사업계획서_설계.md 14.8). 기준마다 걸리는 글과 걸리지 않는 글, 손님 계획서 재기와 「읽기 쉬움」 상한,
   검수 되풀이, 그리고 엉망인 가짜 계획서(fixtures/bizplan-messy)로 읽기 → 심사 → 짓기 → 읽기 검수 → Word 저장까지 */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const ox=require('../src/office-ooxml.cjs');
const ck=require('../src/office-bizplan-check.cjs');
const sc=require('../src/office-bizplan-score.cjs');
const cp=require('../src/office-bizplan-compose.cjs');
const rd=require('../src/office-bizplan-read.cjs');
const docx=require('../src/office-bizplan-docx.cjs');
const bp=require('../src/office-feature-bizplan.cjs');
const {createOfficeFeatures}=require('../src/office-features.cjs');

const NOW=new Date(2026,10,30).getTime();
const FIX=path.join(__dirname,'fixtures','bizplan-messy');
const page=(part,over={})=>({part,name:'',title:'',head:'',lead:'',body:[],nums:[],tables:[],gaps:[],end:'',why:[],cites:[],empty:false,...over});
const ids=(pages,opts={})=>rd.measure(pages,{now:NOW,...opts}).map(f=>`${f.no}:${f.unit}:${f.id}`);

test('서술어와 주장: 큰 줄은 서술어로 끝나는 한 문장이다. 이름표, 물음, 「수요 · 개요」는 주장이 아니다', () => {
  for(const ok of ['혼자 사는 사람에게는 한 끼를, 동네 가게에는 단골을 팝니다.','반찬을 매주 새로 만들어 집 앞에 둔다','제휴가 꼭 필요하다.','경쟁사보다 값이 훨씬 싸다.','재구매율이 다른 가게보다 높다.','성북구에서 먼저 확인했다(2025년 자체 조사).','동네 수리 기사를 30분 안에 보내요'])assert.equal(rd.isClaim(ok),true,ok);
  for(const bad of ['수익 구조','지금까지 한 일','돈 버는 세 가지 길','우리 동네 반찬 시장 수요','달빛찬방 사업 개요와 추진 배경','마트 반찬은 왜 늘 남고, 결국 버리게 될까?','첫 수출 나라는 캐나다','짧다'])assert.equal(rd.isClaim(bad),false,bad);
});

test('기준마다 걸리는 글: 주장 아닌 큰 줄, 긴 문장, 숫자 몰림, 조각 글, 가리키는 말, 앞날의 끝난 일, 겹친 글', () => {
  const long='구독자는 매주 화요일 새벽에 반찬을 받고, 못 먹는 재료는 주문 앱에서 미리 빼 달라고 할 수 있으며, 받은 반찬은 한 끼 분량이라 남지 않고, 다음 주 반찬도 주문 앱에서 미리 고를 수 있습니다.';
  assert.ok(long.length>100);
  const flaws=ids([
    page('기',{head:'문제 인식',lead:long,end:'자세한 내용은 표 3 참조'}),
    page('승',{head:'구독자 214명이 반찬을 받고 있습니다.',lead:'구독자 214명, 재구독률 81%, 값 39,000원, 재료비 17,500원, 배송비 8,200원을 기록했습니다.',end:'2027년 3월 위생 인증을 완료했습니다.'}),
    page('결',{head:'구독자 214명이 반찬을 받고 있습니다.',lead:'주방 → 배송 → 문 앞'}),
  ]);
  assert.deepEqual(flaws,['0:head:claim','0:lead:long','0:end:fragment','0:end:pointer','1:lead:dense','1:end:done','2:lead:fragment','2:head:dup']);
  // 걸리지 않는 글: 「목표 3억」, 「순위표」, 「사진 2장」은 가리키는 말이 아니고, 앞날의 해를 다루는 지금의 일은 끝난 일이 아니다(설계 검토 8 · 11)
  assert.deepEqual(ids([page('기',{head:'올해 매출 목표 3억 원을 넘겼습니다.',lead:'순위표에서 첫째입니다. 사진 2장을 올렸습니다. 2027년 3월 입주 계약을 맺었습니다. 2029년부터 흑자로 잡았습니다.'})]),[]);
  assert.equal(rd.futureDone('2027년 3월 조리 시설 위생 인증을 완료했습니다.',NOW),true);
  assert.equal(rd.futureDone('2027년 3월에 위생 인증을 받을 예정입니다.',NOW),false);
  assert.equal(rd.futureDone('2026년 5월에 주문 앱을 열었습니다.',NOW),false);
});

test('같은 숫자: 요약 쪽 밖에서는 네 번째부터, 요약 쪽 안에서는 두 번째부터 걸린다. 날짜와 단위 없는 숫자는 세지 않는다', () => {
  const p=(part,lead,over={})=>page(part,{head:'달빛찬방은 남지 않는 반찬을 보냅니다.'.replace('달빛찬방',part+'쪽 달빛찬방'),lead,...over});
  const three=[p('기','구독자는 214명입니다.'),p('승','지금은 214명이 받습니다.',{nums:[{value:'214명',label:'구독자',calc:null}]})];
  assert.deepEqual(ids(three).filter(x=>x.endsWith('repeat')),[],'문장 · 큰 숫자에 세 번까지');
  const four=[...three,p('전','본전까지는 214명에서 더 모아야 합니다.')];
  assert.deepEqual(ids(four).filter(x=>x.endsWith('repeat')),['2:lead:repeat']);
  assert.match(rd.measure(four,{now:NOW}).find(f=>f.id==='repeat').text,/「214명」/);
  const brief=page('요',{brief:true,head:'달빛찬방은 구독자 214명에게 반찬을 보냅니다.',lead:'구독자 214명이 매주 받습니다.',body:['구독료를 받습니다.'],end:'대표가 직접 만듭니다.',nums:[{value:'81%',label:'재구독률',calc:null}]});
  assert.deepEqual(ids([brief]).filter(x=>x.endsWith('repeat')),['0:lead:repeat']);
  assert.deepEqual(ids([p('기','2026년 3월에 열었습니다.'),p('승','2026년 3월부터 4급 수업을 합니다.'),p('전','2026년 3월 4급 반을 열었습니다.'),p('결','2026년 3월 4급 반이 찼습니다.')]).filter(x=>x.endsWith('repeat')),[]);
});

test('짜임: 요약 쪽의 네 물음, 문제 옆에 해법, 상태 칸, 한 명당 남는 돈, 자금 표, 바깥 숫자의 출처', () => {
  const brief=page('요',{brief:true,head:'달빛찬방은 혼자 사는 사람에게 남지 않는 반찬을 보냅니다.',lead:'한 끼 분량으로 나눠 담습니다.'});
  assert.deepEqual(ids([brief]),['0:body:brief','0:end:brief','0:nums:brief']);
  assert.match(rd.measure([brief],{now:NOW})[0].text,/「어떻게 돈을 버는가」에 답이 없습니다/);
  // 빈자리로 남긴 물음은 걸지 않는다
  assert.deepEqual(ids([{...brief,gaps:[{label:'돈 버는 길',hint:''},{label:'팀의 경력',hint:''},{label:'검증한 숫자',hint:''}]}]),[]);
  assert.deepEqual(ids([page('요',{brief:true,empty:true})]),['0:head:brief']);
  const t=(cols,rows)=>({caption:'표',cols,rows});
  const base={head:'혼자 사는 사람은 산 반찬을 버립니다.',lead:'한 팩이 혼자 먹기에 많습니다.'};
  assert.deepEqual(ids([page('기',{...base,tables:[t(['단계','지금의 문제'],[['사기','한 팩이 많음']])]})]),['0:tables:pair']);
  assert.deepEqual(ids([page('기',{...base,tables:[t(['단계','지금의 문제','해법','지금 상태'],[['사기','한 팩이 많음','한 끼씩 담음','운영 중'],['받기','배송비','구독료에 포함','○'],['넓히기','한 구만','두 구 더','○ 2027년 4월'],['알리기','—','—','—']])]})]),['0:tables:status']);
  assert.deepEqual(ids([page('기',{...base,tables:[t(['단계','지금의 문제','해법','지금 상태'],[['사기','한 팩이 많음','한 끼씩 담음','● 운영 중'],['넓히기','한 구만','두 구 더','○ 2027년 4월']])]})]),[]);
  // 돈을 다루는 쪽(요약본의 「전」, 제출본의 수익 장)은 한 명당 남는 돈이나 본전이 되는 수가 있어야 한다. 빈자리로 남기면 걸지 않는다
  const money={head:'2029년 매출은 140억 원을 봅니다.',lead:'구독료로 법니다.'};
  assert.deepEqual(ids([page('전',money)]),['0:lead:unit']);
  assert.deepEqual(ids([page('전',{...money,lead:'구독자 한 명당 13,300원이 남습니다.'})]),[]);
  assert.deepEqual(ids([page('전',{...money,gaps:[{label:'한 명당 남는 돈',hint:''}]})]),[]);
  assert.deepEqual(ids([page(3,{...money,title:'7. 수익 구조 및 손익 전망'})],{use:'submit'}),['0:lead:unit']);
  assert.deepEqual(ids([page('결',{...base,tables:[t(['우선순위','금액','할 일'],[['첫째','2,000만 원','위생 인증']])]})]),['0:tables:fund']);
  assert.deepEqual(ids([page('결',{...base,tables:[t(['우선순위','금액','할 일','남길 숫자'],[['첫째','2,000만 원','위생 인증','납품 자격']])]})]),[]);
  // 바깥 숫자: 그 칸 인용에 출처(src)가 있거나 「출처」 빈자리가 있으면 걸지 않는다. 우리 숫자와 「전통시장 5곳」은 바깥 숫자가 아니다(설계 검토 12)
  const out={head:'반찬 시장 규모는 5조 원입니다.',lead:'전통시장 5곳과 제휴했습니다. 자체 조사에서 회원 200명 가운데 45%가 다시 샀습니다.'};
  assert.deepEqual(ids([page('기',out)]),['0:head:source']);
  assert.deepEqual(ids([page('기',{...out,cites:[{field:'head',kind:'plan',n:1,quote:'반찬 시장 규모는 5조 원',src:'가람통계원 「2025 가구 조사」'}]})]),[]);
  assert.deepEqual(ids([page('기',{...out,gaps:[{label:'시장 규모의 출처',hint:''}]})]),[]);
});

test('분량: 제출본 쪽은 1,100자 안이고 본문 한 문단은 300자 안이며 원래 장보다 길지 않다', () => {
  const s='달빛찬방은 반찬을 한 끼 분량으로 나눠 담아 보냅니다. ';
  const p=page(1,{title:'2. 문제 인식',head:'혼자 사는 사람은 산 반찬을 버립니다.',body:[s.repeat(5)]});
  assert.deepEqual(ids([p],{use:'submit'}),[]);
  assert.deepEqual(ids([{...p,body:[s.repeat(11)]}],{use:'submit'}),['0:body:bulk']);
  assert.deepEqual(ids([p],{use:'submit',charsOf:()=>400}),[]);
  assert.deepEqual(ids([{...p,body:[s.repeat(9),'혼자 사는 사람은 마트 반찬을 다 먹지 못하고 버립니다. '.repeat(5)]}],{use:'submit',charsOf:()=>400}),['0:body:bulk'],'원래 장보다 길다');
});

/* ── 손님 계획서 재기와 「읽기 쉬움」 상한 ── */
async function readFixture(name){
  const plan=await bp.readPlan(fs,path.join(FIX,name));
  const paragraphs=plan.paragraphs.map(p=>({text:p.text,level:ck.isHeading(p)?1:null,toc:!!p.toc,inTable:!!p.inTable}));
  return {paragraphs,secs:ck.sections(plan.paragraphs)};
}
test('엉망인 가짜 계획서 네 편은 읽기 흠이 세 갈래 넘게 걸려 「읽기 쉬움」이 ○가 될 수 없다. 깨끗한 글은 걸리지 않는다', async () => {
  for(const [name,kinds] of [['반찬구독.md',['repeat','pointer','done']],['농기계나눔.md',['repeat','pointer','done']],['동네수리.md',['repeat','pointer','done']],
    // 실제 분량에 가까운 긴 글(7천 자쯤): 같은 문장의 되풀이까지 네 갈래가 걸린다
    ['방문돌봄_긴글.md',['repeat','dup','pointer','done']]]){
    const {paragraphs,secs}=await readFixture(name);
    const r=rd.measurePlan(paragraphs,secs,{now:NOW});
    assert.deepEqual([r.cap,r.kinds],[2,kinds],name);
    assert.ok(r.capWhy.length<=sc.LIMIT.why&&r.capWhy.startsWith(`본체가 잰 읽기 흠이 ${kinds.length}가지입니다.`),name);
    assert.ok(ck.within(r.capWhy,r.numbers),'잰 값의 숫자는 한마디의 숫자 확인을 넘는다');
  }
  // 「표 3 참조」는 가리키는 말 한 번이다
  const once=t=>rd.measurePlan([{text:(t+' ').repeat(5),level:null}],[],{now:NOW}).facts.join(' ');
  assert.match(once('자세한 값은 표 3 참조.'),/가리키는 말이 5번/);
  assert.match(once('표 5를 참고하시기 바랍니다.'),/가리키는 말이 5번/);
  const clean=['## 1. 문제','혼자 사는 사람은 산 반찬의 30%를 버립니다. 한 팩이 혼자 먹기에 많기 때문입니다.','## 2. 해법','달빛찬방은 한 끼 분량으로 나눠 담아 매주 보냅니다. 구독자는 214명입니다.','## 3. 돈','구독자 한 명당 13,300원이 남습니다. 880명이면 본전입니다. 올해 매출 목표 3억 원은 순위표에 적었습니다.'].map(t=>({text:t,level:t.startsWith('#')?1:null}));
  assert.deepEqual([rd.measurePlan(clean,[{chars:300}],{now:NOW}).cap,rd.measurePlan(clean,[{chars:300}],{now:NOW}).kinds],[3,[]]);
  // 한 갈래나 두 갈래로는 상한이 걸리지 않는다(설계 검토 8)
  const two=[...clean,{text:'2027년 3월 위생 인증을 완료했습니다.',level:null}];
  assert.deepEqual([rd.measurePlan(two,[{chars:3500}],{now:NOW}).cap,rd.measurePlan(two,[{chars:3500}],{now:NOW}).kinds],[3,['done','bulk']]);
});

test('심사: 본체가 잰 흠이 세 갈래 넘으면 「읽기 쉬움」은 ○가 될 수 없고, 잰 숫자는 그 항목의 한마디에만 쓸 수 있다', async () => {
  const {paragraphs,secs}=await readFixture('반찬구독.md');
  const reading=rd.measurePlan(paragraphs,secs,{now:NOW});
  const criteria=sc.CRITERIA,planNumbers=ck.numbers(paragraphs.map(p=>p.text).join('\n')).set;
  assert.equal(criteria.at(-1),'읽기 쉬움');
  const prompt=sc.scorePrompt({judge:sc.JUDGES[0],paragraphs,secs,criteria,reading});
  assert.match(prompt,/읽기 규칙: 잣대는 정보량이 아니라 읽기 쉬움이다/);
  assert.match(prompt,/본체가 잰 읽기 흠\(사실이다/);
  assert.match(prompt,/「읽기 쉬움」에는 ○를 주지 않는다/);
  const answer=over=>({scores:criteria.map(crit=>({crit,score:3,strong:false,why:'좋습니다.',para:0,quote:'',...(over[crit]||{})})),line:'좋습니다.',reacts:[]});
  // 잰 값에만 있는 숫자(계획서에 없는 9,999)로 본다
  const withNum={...reading,numbers:new Set([...reading.numbers,'9999'])};
  const r=sc.checkScore(answer({'읽기 쉬움':{why:'가리키는 말이 7번 나와 찾아 읽어야 합니다.'},'시장성':{why:'되풀이가 9,999번 나옵니다.'}}),{criteria,paragraphs,secs,planNumbers,reading:withNum});
  const by=Object.fromEntries(r.scores.map(s=>[s.crit,s]));
  assert.deepEqual([by['읽기 쉬움'].score,by['읽기 쉬움'].capped,by['읽기 쉬움'].raw,by['읽기 쉬움'].why],[2,true,3,reading.capWhy],'○를 줘도 본체가 △로 내리고 한마디를 잰 값으로 바꾼다');
  assert.equal(by['시장성'].why,'「시장성」 표시의 까닭을 확인하지 못했습니다.','잰 값의 숫자는 다른 항목의 한마디에 쓸 수 없다(설계 검토 9)');
  assert.equal(by['문제 인식'].score,3,'다른 항목은 그대로다');
  // △를 준 한마디는 잰 숫자를 쓸 수 있다
  const t=sc.checkScore(answer({'읽기 쉬움':{score:2,why:'되풀이가 9,999번 나와 찾아 읽어야 합니다. 그 값을 그 자리에 쓰세요.'}}),{criteria,paragraphs,secs,planNumbers,reading:withNum});
  assert.deepEqual([t.scores.at(-1).score,t.scores.at(-1).why,t.scores.at(-1).capped],[2,'되풀이가 9,999번 나와 찾아 읽어야 합니다. 그 값을 그 자리에 쓰세요.',undefined]);
  // 다시 심사: 상한이 풀린 뒤 심사위원이 그때의 표시(○)를 다시 주면 인용 없이도 돌린다. 상한이 그대로면 △다(설계 검토 18)
  const prev=r.scores.map(s=>({crit:s.crit,score:s.score,strong:s.strong,capped:s.capped,raw:s.raw}));
  const lifted=sc.checkScore(answer({}),{criteria,paragraphs,secs,planNumbers,previous:prev,changed:new Map(),reading:{...reading,cap:3,capWhy:''}});
  assert.deepEqual([lifted.scores.at(-1).score,lifted.scores.at(-1).held],[3,undefined]);
  const still=sc.checkScore(answer({}),{criteria,paragraphs,secs,planNumbers,previous:prev,changed:new Map(),reading});
  assert.deepEqual([still.scores.at(-1).score,still.scores.at(-1).capped],[2,true]);
  // 상한이 이어진 회차에 심사위원이 지시대로 △를 줘도 원래 표시(○)를 이어 적는다. 그 뒤 상한이 풀리면 인용 없이 ○로 돌아간다(GPT 검수 GA5)
  const obey=sc.checkScore(answer({'읽기 쉬움':{score:2,why:'찾아 읽어야 합니다. 되풀이를 줄이세요.'}}),{criteria,paragraphs,secs,planNumbers,previous:prev,changed:new Map(),reading});
  assert.deepEqual([obey.scores.at(-1).score,obey.scores.at(-1).capped,obey.scores.at(-1).raw,obey.scores.at(-1).why],[2,true,3,'찾아 읽어야 합니다. 되풀이를 줄이세요.']);
  const prev2=obey.scores.map(s=>({crit:s.crit,score:s.score,strong:s.strong,capped:s.capped,raw:s.raw}));
  const back=sc.checkScore(answer({}),{criteria,paragraphs,secs,planNumbers,previous:prev2,changed:new Map(),reading:{...reading,cap:3,capWhy:''}});
  assert.deepEqual([back.scores.at(-1).score,back.scores.at(-1).held],[3,undefined]);
  // 심사위원이 상한보다 낮게 준 ✕에는 잇지 않는다
  const low=sc.checkScore(answer({'읽기 쉬움':{score:1,why:'첫 쪽을 읽어도 무슨 사업인지 알 수 없습니다.'}}),{criteria,paragraphs,secs,planNumbers,previous:prev,changed:new Map(),removed:true,reading});
  assert.deepEqual([low.scores.at(-1).score,low.scores.at(-1).capped],[1,undefined]);
  // 붙여 넣은 공고 기준에도 끝에 하나 더한다. 같은 이름이 있으면 더하지 않는다
  assert.deepEqual(sc.withRead(['사업성','기술성']),{criteria:['사업성','기술성','읽기 쉬움'],added:true});
  assert.deepEqual(sc.withRead(['사업성','읽기 쉬움']),{criteria:['사업성','읽기 쉬움'],added:false});
  assert.deepEqual(sc.rubricFor(['사업성','읽기 쉬움'],true,true).map(x=>x.o),['이 항목은 됐다','제목만 훑어도 줄거리가 이어지고 같은 숫자가 되풀이되지 않는다']);
  assert.equal(sc.rubricFor(['사업성','읽기 쉬움'],true,false)[1].o,'이 항목은 됐다','손님이 붙여 넣은 같은 이름은 공통 뜻');
  assert.equal(sc.schemaFor(sc.withRead(Array.from({length:10},(_,i)=>'항목'+i)).criteria).properties.scores.maxItems,11);
});

/* ── 짓기의 확인: 요약 쪽, 출처, 상태 칸, 빈자리 ── */
const PP=[
  {text:'달빛찬방은 남기지 않는 반찬을 만듭니다. 구독자는 214명입니다.',level:null},
  {text:'국내 반찬 시장은 3~5조 원으로 봅니다(가람통계원 「2025 가구 조사」). 영업손실은 -50만 원이었습니다.',level:null},
  {text:'주문 앱은 2026년 5월에 열었습니다. 강북구 새벽 배송은 2027년 4월에 시작할 예정입니다. 배송 지연이 문제였고 직배송으로 바꿉니다.',level:null},
  {text:'구독료 20,000원에서 재료비 8,000원이 듭니다.',level:null},
];
const cite=(field,n,quote,src='')=>({field,kind:'plan',n,quote,src});
const brief=(over,drops={})=>cp.checkPage({part:'요',title:'',head:'',lead:'',body:[],nums:[],tables:[],gaps:[],end:'',why:[],cites:[],...over},{paragraphs:PP,files:[],name:cp.BRIEF_NAME,part:'요',brief:true},w=>{drops[w]=(drops[w]||0)+1;});
const pg=(over,drops={})=>cp.checkPage({part:'기',title:'',head:'',lead:'',body:[],nums:[],tables:[],gaps:[],end:'',why:[],cites:[],...over},{paragraphs:PP,files:[],name:'왜 필요한가',part:'기'},w=>{drops[w]=(drops[w]||0)+1;});

test('요약 쪽: 쪽 꼴을 그대로 쓰되 본문을 받고, 끝 줄(왜 우리가 해내는가)은 숫자가 없어도 인용이 있어야 한다', () => {
  const b=brief({head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',body:['구독료를 받습니다.','근거 없는 둘째 길입니다.'],end:'대표가 삼성전자 출신 의사입니다.',title:'지어낸 제목',
    cites:[cite('head',1,'달빛찬방은 남기지 않는 반찬을 만듭니다'),cite('body.0',4,'구독료 20,000원에서')]});
  assert.deepEqual([b.brief,b.title,b.head,b.body,b.end],[true,'한눈에 보기','달빛찬방은 남기지 않는 반찬을 만듭니다.',['구독료를 받습니다.'],''],'인용 없는 끝 줄과 본문은 버린다(설계 검토 3)');
  const ok=brief({end:'달빛찬방은 남기지 않는 반찬을 만듭니다.',cites:[cite('end',1,'달빛찬방은 남기지 않는 반찬을 만듭니다')]});
  assert.equal(ok.end,'달빛찬방은 남기지 않는 반찬을 만듭니다.');
  // 요약 쪽이 아닌 요약본 쪽은 본문을 받지 않는다. 요약 쪽은 표를 받지 않는다
  const d={};
  assert.deepEqual([pg({body:['본문입니다.'],cites:[cite('body.0',1,'달빛찬방은 남기지 않는 반찬을 만듭니다')]},d).body,d.body],[[],1]);
  const d2={};
  assert.deepEqual([brief({tables:[{caption:'표',cols:['가'],rows:[['나']]}],cites:[cite('tables.0.r0',1,'달빛찬방은 남기지 않는 반찬을 만듭니다')]},d2).tables,d2.table],[[],1]);
});

test('출처: 인용의 src는 그 인용과 같은 문단에 글자 그대로 한 번만 있고 숫자를 자르지 않아야 한다', () => {
  const head='국내 반찬 시장은 3~5조 원으로 봅니다.';
  const at=(src,n=2)=>{const d={};const r=pg({head,cites:[cite('head',n,'국내 반찬 시장은 3~5조 원으로 봅니다',src)]},d);return [r.head,r.cites[0]?.src,d.src||0];};
  assert.deepEqual(at('가람통계원 「2025 가구 조사」'),[head,'가람통계원 「2025 가구 조사」',0]);
  assert.deepEqual(at('한빛연구소 「2025 조사」'),[head,undefined,1],'계획서에 없는 출처는 버리고 칸은 남긴다');
  assert.deepEqual(at('국내 반찬 시장은 3'),[head,undefined,1],'범위를 자른 글(설계 검토 1)');
  assert.deepEqual(at('영업손실은 -50만'),[head,undefined,1],'단위를 자른 글');
  assert.deepEqual(at('가구 조사'),[head,undefined,1],'여섯 글자 넘는 글만');
  // 출처는 이름이다. 같은 문단의 다른 문장을 출처로 받지 않는다(GPT 검수 GA7)
  assert.deepEqual(at('영업손실은 -50만 원이었습니다.'),[head,undefined,1],'문장은 출처가 아니다');
  // 자료를 낸 곳이나 자료를 가리키는 낱말이 없는 글도 출처가 아니다(r2 GA12). 가운데 마침표가 있는 이름은 받는다(r2 GA3)
  assert.deepEqual([cp.checkPage({part:'기',title:'',head:'전국 시장 규모는 400억 원입니다.',lead:'',body:[],nums:[],tables:[],gaps:[],end:'',why:[],
    cites:[cite('head',1,'전국 시장 규모는 400억 원입니다','이 수치는 단순 참고용')]},{paragraphs:[{text:'전국 시장 규모는 400억 원입니다. 이 수치는 단순 참고용입니다.',level:null}],files:[],name:'왜 필요한가',part:'기'},()=>{}).cites[0].src,
    cp.checkPage({part:'기',title:'',head:'전국 시장 규모는 400억 원입니다.',lead:'',body:[],nums:[],tables:[],gaps:[],end:'',why:[],
    cites:[cite('head',1,'전국 시장 규모는 400억 원입니다','통계청. 가구동향조사')]},{paragraphs:[{text:'전국 시장 규모는 400억 원입니다(통계청. 가구동향조사).',level:null}],files:[],name:'왜 필요한가',part:'기'},()=>{}).cites[0].src],[undefined,'통계청. 가구동향조사']);
  // 쪽 제목에 실린 숫자의 출처는 제목 끝에 번호를 단다(GPT 검수 GA13 · r2 GA4). 제목을 따로 싣지 않는 쪽의 제목 출처는 세지 않는다
  const tt=pg({title:'3~5조 원 시장',head,cites:[cite('title',2,'국내 반찬 시장은 3~5조 원으로 봅니다','가람통계원 「2025 가구 조사」'),cite('head',2,'국내 반찬 시장은 3~5조 원으로 봅니다')]});
  assert.deepEqual([tt.title,tt.cites.map(c=>[c.field,c.src])],['3~5조 원 시장',[['title','가람통계원 「2025 가구 조사」'],['head',undefined]]]);
  assert.deepEqual(docx.sourceList([tt]),{list:['가람통계원 「2025 가구 조사」'],marks:[{title:' [출처 1]'}]});
  assert.ok(docx.buildDocx([tt],{use:'summary'}).texts.includes('3~5조 원 시장 [출처 1]'));
  assert.deepEqual(docx.sourceList([{head:'가',title:'다',name:'다',cites:[{field:'title',src:'싣지 않는 제목의 출처'},{field:'head',src:'가 출처'}]}]),{list:['가 출처'],marks:[{head:' [출처 1]'}]});
  // 다른 문단에 적힌 글은 그 인용의 출처가 아니다(설계 검토 2)
  const d={};
  const other=pg({head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',cites:[cite('head',1,'달빛찬방은 남기지 않는 반찬을 만듭니다','가람통계원 「2025 가구 조사」')]},d);
  assert.deepEqual([other.head,other.cites[0].src,d.src],['달빛찬방은 남기지 않는 반찬을 만듭니다.',undefined,1]);
  // 번호는 본체가 판 전체에서 매긴다. 같은 글은 같은 번호다.
  // 표의 줄 인용은 그 줄 이름 그대로 두고 그 줄 첫 칸 끝에 단다. 표 제목에 달면 출처 없는 줄의 숫자까지 그 출처로 읽힌다(화면 최종 검수 P1)
  // 표에 없는 줄처럼 보이지 않는 칸의 인용은 세지 않는다. 목록에만 서고 칸에는 번호가 없는 출처가 생기지 않는다
  const pages=[{head:'가',cites:[{field:'head',src:'가 출처'},{field:'nums.1',src:'나 출처'}],nums:[{value:'1명'},{value:'2명'}]},
    {head:'다',cites:[{field:'tables.0.r1',src:'나 출처'},{field:'tables.0.r5',src:'없는 줄 출처'},{field:'body.0',src:''}],tables:[{caption:'',cols:['가'],rows:[['나'],['라']]}]},
    {head:'라',failed:true,cites:[{field:'head',src:'빠진 쪽 출처'}]}];
  assert.deepEqual(docx.sourceList(pages),{list:['가 출처','나 출처'],marks:[{head:' [출처 1]','nums.1':' [출처 2]'},{'tables.0.r1':' [출처 2]'},{}]});
  // 표 인용의 출처만 표 이름(tables.0)에 둔다
  assert.deepEqual(docx.sourceList([{head:'가',tables:[{caption:'',cols:['가'],rows:[['나'],['라']]}],cites:[{field:'tables.0',src:'표 출처'},{field:'tables.0.r0',src:'줄 출처'}]}]),
    {list:['표 출처','줄 출처'],marks:[{'tables.0':' [출처 1]','tables.0.r0':' [출처 2]'}]});
});

test('출처 번호는 인용이 온 차례가 아니라 판에서 나온 차례다(화면 최종 검수 P3)', () => {
  // 제목, 큰 줄, 첫 줄, 본문(번호순), 큰 숫자(번호순), 표(표 인용 다음에 그 표의 줄 번호순), 끝 줄
  const page={title:'작은 제목',name:'왜 필요한가',head:'가',lead:'나',body:['다','라'],nums:[{value:'1명'},{value:'2명'}],tables:[{caption:'표',cols:['가'],rows:[['나'],['다']]}],end:'끝',
    cites:[{field:'nums.1',src:'큰 숫자 둘 출처'},{field:'head',src:'큰 줄 출처'},{field:'end',src:'끝 줄 출처'},{field:'tables.0.r1',src:'둘째 줄 출처'},{field:'tables.0.r0',src:'첫 줄 칸 출처'},
      {field:'tables.0',src:'표 출처'},{field:'body.1',src:'본문 둘 출처'},{field:'nums.0',src:'큰 숫자 하나 출처'},{field:'lead',src:'첫 줄 출처'},{field:'body.0',src:'본문 하나 출처'},{field:'title',src:'제목 출처'}]};
  const got=docx.sourceList([page]);
  assert.deepEqual(got.list,['제목 출처','큰 줄 출처','첫 줄 출처','본문 하나 출처','본문 둘 출처','큰 숫자 하나 출처','큰 숫자 둘 출처','표 출처','첫 줄 칸 출처','둘째 줄 출처','끝 줄 출처']);
  assert.deepEqual([got.marks[0].head,got.marks[0]['nums.1'],got.marks[0]['tables.0.r1'],got.marks[0].end],[' [출처 2]',' [출처 7]',' [출처 10]',' [출처 11]']);
  // 큰 숫자 인용이 큰 줄 인용보다 먼저 와도 큰 줄이 1번이다
  assert.deepEqual(docx.sourceList([{head:'가',nums:[{value:'1명'}],cites:[{field:'nums.0',src:'나 출처'},{field:'head',src:'가 출처'}]}]),
    {list:['가 출처','나 출처'],marks:[{head:' [출처 1]','nums.0':' [출처 2]'}]});
  // 요약 쪽의 끝 줄은 본문 다음, 큰 숫자 앞이다. 한 칸 안의 출처는 인용 차례다
  assert.deepEqual(docx.sourceList([{brief:true,head:'가',body:['나'],end:'다',nums:[{value:'1명'}],
    cites:[{field:'nums.0',src:'큰 숫자 출처'},{field:'end',src:'끝 줄 출처'},{field:'body.0',src:'본문 첫 인용 출처'},{field:'body.0',src:'본문 둘째 인용 출처'}]}]).list,
    ['본문 첫 인용 출처','본문 둘째 인용 출처','끝 줄 출처','큰 숫자 출처']);
});

test('상태 칸과 빈자리: 근거 없는 ●는 「—」로 바꾸고, 「한 명당 남는 돈」 빈자리는 받는다', () => {
  const t={caption:'문제와 해법',cols:['단계','지금의 문제','해법','지금 상태'],rows:[['주문','앱이 없음','주문 앱','● 운영 중'],['배송','배송 지연','직배송','● 완료'],['넓히기','성북구만','강북구 새벽 배송','○ 2027년 4월']]};
  const d={};
  const r=pg({tables:[t],cites:[cite('tables.0.r0',3,'주문 앱은 2026년 5월에 열었습니다'),cite('tables.0.r1',3,'배송 지연이 문제였고 직배송으로 바꿉니다'),cite('tables.0.r2',3,'강북구 새벽 배송은 2027년 4월에 시작할 예정입니다')]},d);
  assert.deepEqual([r.tables[0].rows.map(x=>x[3]),d.status],[['● 운영 중','—','○ 2027년 4월'],1],'했다는 근거가 없는 ●는 「—」(설계 검토 4)');
  assert.equal(r.tables[0].cols.length,4,'표는 네 열까지');
  // 「미완료」, 「못했습니다」는 끝난 일이 아니다(GPT 검수 GA9)
  for(const [q,want] of [['시제품 검증은 미완료입니다',false],['아직 출시하지 못했습니다',false],['인증을 받지 않았습니다',false],['2027년 4월에 완료할 예정입니다',false],['완료 전입니다',false],
    ['시제품 검증을 완료했습니다',true],['주문 앱은 2026년 5월에 열었습니다',true],['성북구에서 운영 중입니다',true],
    // 「동안 운영」의 「안 운영」은 부정이 아니다. 「완료하지는 못했습니다」는 부정이다(r2 GA1 · GA14)
    ['시제품은 6개월 동안 운영했습니다',true],['시제품 검증을 아직 완료하지는 못했습니다',false],['아직 안 열었습니다',false]])assert.equal(cp.doneIn(q),want,q);
  // 상태 칸은 열 이름 「지금 상태」나 ● · ○로 시작하는 칸으로 알아본다. 「진행 단계」, 「진행 현황」 같은 낱말로는 찾지 않는다(GPT 검수 GA10, 다시 본 설계 「상태 칸」)
  assert.deepEqual([cp.statusCols(['진행 단계','지금의 문제','해법','지금 상태']),cp.statusCols(['단계','지금의 문제','해법','진행 현황'],[['주문','앱이 없음','주문 앱','운영함']]),
    cp.statusCols(['단계','지금의 문제','해법','진행 현황'],[['주문','앱이 없음','주문 앱','● 운영 중']]),cp.statusCols(['단계','문제','해법']),
    cp.statusCols(['단계','해법','지금 상태','진행 일정'],[['넓히기','새벽 배송','—','4월']]),cp.statusCols(['단계','해법','지금상태','진행 일정'],[['넓히기','새벽 배송','—','○ 2027년 4월']])],
    [[3],[],[3],[],[2],[2,3]]);
  // ●는 어느 칸에 있든 그 줄 인용에 끝난 일이 있어야 한다(r2 GA2)
  const t3={caption:'',cols:['단계','해법','지금 상태','진행 일정'],rows:[['넓히기','강북구 새벽 배송','● 출시 완료','○ 출시 예정']]};
  assert.deepEqual(pg({tables:[t3],cites:[cite('tables.0.r0',3,'강북구 새벽 배송은 2027년 4월에 시작할 예정입니다')]}).tables[0].rows[0],['넓히기','강북구 새벽 배송','—','○ 출시 예정']);
  const t2={caption:'문제와 해법',cols:['진행 단계','지금의 문제','해법','지금 상태'],rows:[['넓히기','성북구만','강북구 새벽 배송','● 출시 완료']]};
  const d2={};
  const r2=pg({tables:[t2],cites:[cite('tables.0.r0',3,'강북구 새벽 배송은 2027년 4월에 시작할 예정입니다')]},d2);
  assert.deepEqual([r2.tables[0].rows[0],d2.status],[['넓히기','성북구만','강북구 새벽 배송','—'],1]);
  assert.deepEqual(ids([page('기',{head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',tables:[{caption:'',cols:['진행 단계','지금의 문제','해법','지금 상태'],rows:[['넓히기','성북구만','강북구 새벽 배송','출시함']]}]})]),['0:tables:status']);
  const g={};
  const gaps=pg({gaps:[{label:'한 명당 남는 돈',hint:'구독자 한 명당 얼마가 남는지 넣어 주세요.'},{label:'본전이 되는 수',hint:''},{label:'출처',hint:''},{label:'멈출 기준',hint:''},{label:'다섯째',hint:''},{label:'구독자 300명',hint:''}]},g).gaps;
  assert.deepEqual([gaps.map(x=>x.label),g.gap],[['한 명당 남는 돈','본전이 되는 수','출처','멈출 기준'],undefined],'빈자리는 넷까지(설계 검토 5)');
  assert.deepEqual(pg({gaps:[{label:'구독자 300명',hint:''}]},g).gaps,[],'숫자가 든 빈자리는 버린다');
  // 공식의 빼기를 줄표로 쓰면 범위로 읽혀 표를 버린다. 말로 쓰면 받는다(설계 검토 6). 지시문이 말로 쓰라고 한다
  const f=cell=>pg({tables:[{caption:'셈',cols:['항목','산출 공식'],rows:[['남는 돈',cell]]}],cites:[cite('tables.0.r0',4,'구독료 20,000원에서 재료비 8,000원이 듭니다')]}).tables.length;
  assert.deepEqual([f('20,000원 − 8,000원'),f('20,000원에서 8,000원을 뺀 값')],[0,1]);
  assert.match(cp.fieldRules().join('\n'),/공식의 빼기는 줄표로 쓰지 않고/);
});

/* ── 검수 차례의 답 얹기 ── */
test('읽기 검수: 고친 쪽만 얹고, 지우기만 한 답 · 흠이 늘어난 답은 그 쪽만 앞 글로 되돌린다', () => {
  const C=(f,n,q)=>({field:f,kind:'plan',n,quote:q});
  const P=[{text:'달빛찬방은 남기지 않는 반찬을 만듭니다. 구독자는 214명이고 재구독률은 81%입니다.',level:null},{text:'구독자 한 명당 한 달에 13,300원이 남습니다. 구독자가 880명이면 본전입니다.',level:null}];
  const check=(p,part,name)=>cp.checkPage(p,{paragraphs:P,files:[],name,part},()=>{});
  const prev=[
    check({part:'기',title:'',head:'문제 인식',lead:'구독자는 214명이고 재구독률은 81%입니다.',nums:[{value:'214명',label:'구독자',calc:{a:'',op:'',b:''}}],
      cites:[C('head',1,'달빛찬방은 남기지 않는 반찬을 만듭니다'),C('lead',1,'구독자는 214명이고 재구독률은 81%입니다'),C('nums.0',1,'구독자는 214명이고')]},'기','왜 필요한가'),
    check({part:'전',title:'',head:'구독자 한 명당 한 달에 13,300원이 남습니다.',lead:'구독자가 880명이면 본전입니다.',
      cites:[C('head',2,'구독자 한 명당 한 달에 13,300원이 남습니다'),C('lead',2,'구독자가 880명이면 본전입니다')]},'전','무엇이 다르고 돈은 어떻게 남나'),
  ];
  const opts={use:'summary',now:NOW},ctx={submit:false,calc:false,paragraphs:P,files:[],parts:new Set(['기','전'])};
  assert.deepEqual(rd.measure(prev,opts).map(f=>f.id),['claim']);
  const full=(p,over)=>({...cp.pageJson(false)(p),...over});
  // 고친 답: 큰 줄을 주장 한 문장으로
  const fixed=rd.applyRound(prev,{pages:[full(prev[0],{head:'달빛찬방은 남기지 않는 반찬을 만듭니다.'})],left:[]},ctx,opts);
  assert.deepEqual([fixed.flaws.length,fixed.reverted,fixed.cut,fixed.pages[0].head,fixed.pages[1]===prev[1]],[0,0,0,'달빛찬방은 남기지 않는 반찬을 만듭니다.',true]);
  // 지우기만 한 답: 큰 줄 · 첫 줄 · 큰 숫자를 비워 흠을 없앤다 → 되돌린다(설계 검토 7)
  const wiped=rd.applyRound(prev,{pages:[full(prev[0],{head:'',lead:'',nums:[]})],left:[]},ctx,opts);
  assert.deepEqual([wiped.reverted,wiped.pages[0]===prev[0],wiped.flaws.map(f=>f.id)],[1,true,['claim']]);
  // 숫자를 지우기만 한 답도 남기지 않는다. 첫 줄의 숫자와 큰 숫자가 앞 글 그대로다(되돌림이 쪽에서 칸으로 바뀌어 내용으로 견준다)
  const lost=rd.applyRound(prev,{pages:[full(prev[0],{head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',lead:'달빛찬방은 남기지 않는 반찬을 만듭니다.',nums:[],cites:[C('head',1,'달빛찬방은 남기지 않는 반찬을 만듭니다'),C('lead',1,'달빛찬방은 남기지 않는 반찬을 만듭니다')]})],left:[]},ctx,opts);
  assert.deepEqual([lost.pages[0].lead,lost.pages[0].nums,lost.cut],[prev[0].lead,prev[0].nums,0]);
  // 흠이 늘어난 답(큰 줄을 고쳤지만 첫 줄을 조각 글로)도 되돌린다
  const worse=rd.applyRound(prev,{pages:[full(prev[0],{lead:'구독자 214명, 재구독률 81%'}),full(prev[1],{head:'수익 구조'})],left:[]},ctx,opts);
  assert.deepEqual([worse.reverted,worse.pages[0]===prev[0],worse.pages[1]===prev[1]],[2,true,true]);
  // 근거 없는 숫자를 넣은 답은 확인을 못 넘어 앞 글 그대로다(검수가 새 숫자를 넣을 수 없다)
  const fake=rd.applyRound(prev,{pages:[full(prev[0],{head:'구독자 5,000명이 기다립니다.'})],left:[]},ctx,opts);
  assert.equal(fake.pages[0].head,'문제 인식');
  // 까닭만 달라진 답은 바뀌지 않은 쪽이다. 검수 전 판을 따로 남기지 않게 앞 판의 쪽을 그대로 돌려준다
  const whyOnly=rd.applyRound(prev,{pages:[full(prev[1],{why:['돈 이야기를 한 명당부터 다시 적었어요.']})],left:[]},ctx,opts);
  assert.deepEqual([whyOnly.pages[1]===prev[1],whyOnly.reverted,whyOnly.held,whyOnly.cut],[true,0,0,0]);
  // 못 고쳤다고 한 흠: 쪽과 기준 이름만 받고 글은 본체가 쓴다(설계 검토 15)
  // 본체가 재는 기준(unit · fund · source)은 받지 않는다. 그 흠이 남았는지는 본체가 다시 재서 안다
  assert.deepEqual(rd.cleanLeft([{part:'전',rule:'gate',say:'지어낸 글 300명'},{part:'전',rule:'gate'},{part:'결',rule:'gate'},{part:'전',rule:'없는 기준'},{part:'전',rule:'unit'},{part:'전',rule:'source'}],ctx.parts),
    [{part:'전',rule:'gate',text:'넓히는 계획에 가고 멈출 기준이 없습니다. 계획서에 적어 주세요.'}]);
  const rep=rd.report({before:rd.measure(prev,opts),flaws:[],rounds:1,said:[{part:'전',rule:'gate',text:'가'}],cut:2,stop:null,now:NOW});
  assert.deepEqual([rep.before,rep.fixed,rep.left,rep.said.length,rep.cut,rep.now],[1,1,[],1,2,NOW]);
  const schema=rd.qaSchema(cp.schemaFor({use:'summary'}).properties.pages.items,5);
  assert.deepEqual([schema.required,schema.properties.pages.maxItems,schema.properties.left.items.required],[['pages','left'],5,['part','rule']]);
  const prompt=rd.qaPrompt({flaws:rd.measure(prev,opts),pages:prev,body:[{n:1,text:P[0].text}],use:'summary'});
  assert.match(prompt,/흠을 없애려고 칸을 비우지 않는다/);
  assert.match(prompt,/"rule":"claim"/);
});

/* ── 엉망인 가짜 계획서 한 편으로 읽기 → 심사 → 짓기 → 읽기 검수 → Word 저장 ── */
const roots=[];
test.after(async()=>{for(const r of roots)await fs.rm(r,{recursive:true,force:true});});
async function setup(){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'bizplan-read-'));
  roots.push(root);
  const userData=path.join(root,'ud'),docs=path.join(root,'docs');
  await fs.mkdir(docs,{recursive:true});
  await fs.copyFile(path.join(FIX,'반찬구독.md'),path.join(docs,'반찬구독.md'));
  const dept={id:'plan01',name:'기획부',folder:docs},member='m1234567',submitted=[];
  const features=createOfficeFeatures({userData,departments:async()=>[dept],pick:async({multi})=>multi?[]:[path.join(docs,'반찬구독.md')],reveal:async()=>({ok:true}),
    tasks:{submitFeature:async(a,x)=>{submitted.push(x);return {ok:true,id:x.id};},submit:async(a,x)=>{submitted.push(x);return {ok:true,id:x.id};}}});
  return {root,userData,docs,dept,member,features,a:{synk_user_id:member},submitted};
}
const hooks=()=>({signal:new AbortController().signal,checkpoint:async()=>true,progress:()=>{}});
const ID=n=>String(n).repeat(8)+'-1c5d-4c5e-9d7b-1a2b3c4d5e6f';
// 지시문에 실린 계획서 문단에서 그 글이 든 문단 번호를 찾는다
const bodyOf=prompt=>JSON.parse(prompt.slice(prompt.lastIndexOf('계획서 문단: ')+'계획서 문단: '.length));
const blankPage=part=>({part,title:'',head:'',lead:'',body:[],nums:[],tables:[],gaps:[],end:'',why:[],cites:[]});
const num=(value,label)=>({value,label,calc:{a:'',op:'',b:''}});
/* 읽기 좋게 고친 판: 첫 쪽이 네 물음에 답하고, 큰 줄이 주장이고, 문제 옆에 해법이 있고, 돈은 한 명당부터, 자금 표는 네 칸, 바깥 숫자에는 출처 */
function goodPages(prompt){
  const body=bodyOf(prompt);
  const N=(needle,first='')=>{const hit=body.filter(x=>x.text.includes(needle)&&x.text.startsWith(first));assert.ok(hit.length>=1,needle);return hit[0].n;};
  const C=(field,quote,src='',first='')=>({field,kind:'plan',n:N(quote,first),quote,src});
  return [
    {...blankPage('요'),head:'달빛찬방은 혼자 사는 사람에게 남지 않는 반찬을 매주 보냅니다.',lead:'반찬을 한 끼 분량으로 나눠 담아 새벽에 문 앞에 둡니다.',
      body:['구독자에게 월 39,000원을 받습니다.'],end:'대표가 한식 조리 12년, 영양사 6년 경력으로 직접 만듭니다.',nums:[num('214명','8개월 만에 모은 구독자')],
      cites:[C('head','달빛찬방은 남기지 않는 반찬을 만듭니다','','달빛찬방은 남기지 않는 반찬을 만듭니다. 구독자는 214명이고 재구독률은 81%입니다. 월'),C('lead','반찬 6종을 한 끼 분량으로 나눠 담아 문 앞에 둡니다'),
        C('body.0','월 구독료는 39,000원이고 배송비는 따로 받지 않습니다'),C('end','대표 오서진은 한식 조리 경력 12년이고 구내식당에서 영양사로 6년 일했습니다'),C('nums.0','8개월 만에 구독자 214명을 모았으며')]},
    {...blankPage('기'),head:'혼자 사는 사람은 산 반찬의 30%를 버립니다.',lead:'수도권에서 혼자 사는 가구는 300만 가구이고, 그 가운데 62%가 끼니를 배달이나 편의점으로 때웁니다.',
      tables:[{caption:'문제와 달빛찬방의 해법',cols:['단계','지금의 문제','해법','지금 상태'],rows:[
        ['사기','한 팩이 혼자 먹기에 많음','한 끼 분량으로 나눠 담음','● 성북구에서 운영 중'],
        ['받기','주문마다 배송비 3,000원','구독료에 배송 포함','● 주문 앱 운영 중'],
        ['넓히기','성북구에서만 받음','강북구와 도봉구 새벽 배송','○ 2027년 4월 예정']]}],
      end:'그래서 남지 않게 한 끼씩 보내는 반찬이 필요합니다.',
      cites:[C('head','산 반찬의 30%를 버린다고 답했으며'),
        C('lead','수도권 혼자 사는 가구는 300만 가구입니다','가람통계원 「2025 가구 조사」'),C('lead','그 가운데 62%가 일주일에 세 번 넘게 끼니를 배달이나 편의점으로 때웁니다','한빛생활연구소 「2025 혼밥 실태 조사」','수도권 혼자 사는'),
        // 「…하고 있습니다」는 끝난 일로 받지 않는다(다시 본 설계 「끝난 일」). ●의 근거는 계획서의 끝난 일 문장이다
        C('tables.0.r0','2026년 3월 성북구에서 시범 운영을 시작했고'),C('tables.0.r1','배송비 3,000원이 붙습니다'),C('tables.0.r1','주문 앱은 2026년 5월에 열었습니다'),
        C('tables.0.r2','강북구와 도봉구 새벽 배송은 2027년 4월에 시작할 예정입니다')]},
    // 첫 줄은 첫 판의 숫자 차례(214명 · 81%)를 지키고 끼워 넣기만 한다(다시 본 설계 「검수 답의 숫자」 3)
    {...blankPage('승'),head:'8개월 만에 광고 없이 구독자 214명을 모았습니다.',lead:'구독자 214명의 재구독률은 81%이고 후기 평점은 4.7점입니다.',end:'구독자의 절반 넘게가 이웃 소개로 들어왔습니다.'.replace('절반 넘게가','많은 수가'),
      cites:[C('head','8개월 만에 구독자 214명을 모았으며'),C('lead','구독자 214명을 모았으며 재구독률은 81%이고 후기 평점은 4.7점이고')]},
    {...blankPage('전'),head:'구독자 한 명당 한 달에 13,300원이 남습니다.',lead:'구독자가 880명이면 본전입니다. 지금 구독자는 214명입니다.',
      tables:[{caption:'구독료에서 남는 돈',cols:['항목','금액','산출 공식'],rows:[
        ['받는 돈','39,000원','월 구독료'],['드는 돈','17,500원과 8,200원','재료비와 포장 · 배송비'],
        ['남는 돈','13,300원','39,000원에서 17,500원과 8,200원을 뺀 값'],['본전','880명','고정비 1,170만 원을 13,300원으로 나눈 수']]}],
      end:'지금 구독자로는 아직 본전에 못 미칩니다.',
      cites:[C('head','구독자 한 명당 한 달에 13,300원이 남습니다'),C('lead','구독자가 880명이면 본전입니다. 지금 구독자는 214명입니다'),
        C('tables.0.r0','39,000원을 받습니다'),C('tables.0.r1','재료비 17,500원과 포장 · 배송비 8,200원이 듭니다'),
        C('tables.0.r2','39,000원을 받습니다'),C('tables.0.r2','재료비 17,500원과 포장 · 배송비 8,200원이 듭니다'),C('tables.0.r2','13,300원이 남습니다'),
        C('tables.0.r3','1,170만 원입니다'),C('tables.0.r3','13,300원이 남습니다'),C('tables.0.r3','구독자가 880명이면 본전입니다')]},
    {...blankPage('결'),head:'지원금 5,000만 원으로 본전 구독자를 채웁니다.',lead:'대표가 직접 만들고 조리장과 배송 기사가 함께 일합니다.',
      tables:[{caption:'지원금을 쓸 곳',cols:['우선순위','금액','할 일','남길 숫자'],rows:[
        ['첫째','2,000만 원','조리 시설 위생 인증','급식 납품 자격'],['둘째','1,800만 원','새벽 배송 권역 넓히기','구독자 880명'],['셋째','1,200만 원','주문 앱 고치기','재구독률 85%']]}],
      end:'구독자가 본전 수를 넘으면 강북구에 둘째 주방을 열고, 못 넘으면 열지 않습니다.',
      cites:[C('head','지원금 5,000만 원을 신청합니다'),C('lead','조리장 1명과 배송 기사 2명이 함께 일합니다'),
        C('tables.0.r0','조리 시설 위생 인증에 2,000만 원'),C('tables.0.r1','새벽 배송 권역을 넓히는 데 1,800만 원'),C('tables.0.r1','배송 권역을 넓혀 구독자 880명을 채웁니다'),
        C('tables.0.r2','주문 앱을 고치는 데 1,200만 원을 쓰며'),C('tables.0.r2','주문 앱을 고쳐 재구독률을 85%로 올립니다')]},
  ];
}
/* 읽기 어려운 첫 판: 같은 계획서, 같은 숫자인데 요약이 비고, 큰 줄이 이름표이고, 조각 글과 가리키는 말이 있고, 문제 표에 해법 칸이 없고, 돈은 총액만, 자금 표는 세 칸.
   기 쪽의 두 열 표는 해법 칸이 없어 걸린다. 그래서 네 열 표로 고친 답이 걸린 칸의 고침이 된다(다시 본 설계 「검수 답의 숫자」 5).
   기 쪽 첫 줄의 가리키는 말에는 숫자가 없다. 「표 3」의 3을 지우면 빠진 숫자로 걸린다(규칙 4) */
function messyPages(prompt){
  const good=goodPages(prompt),body=bodyOf(prompt);
  const N=needle=>body.find(x=>x.text.includes(needle)).n;
  const C=(field,quote)=>({field,kind:'plan',n:N(quote),quote,src:''});
  const [b,gi,seung,jeon,gyeol]=good;
  return [
    {...b,end:'',nums:[],cites:b.cites.filter(c=>!['end','nums.0'].includes(c.field))},
    {...gi,head:'문제 인식',lead:'수도권에서 혼자 사는 가구는 300만 가구이고 자세한 내용은 표 3을 참조하시기 바랍니다.',end:'',
      tables:[{caption:gi.tables[0].caption,cols:['단계','지금의 문제'],rows:gi.tables[0].rows.slice(0,2).map(r=>r.slice(0,2))}],
      cites:[C('head','산 반찬의 30%를 버린다고 답했으며'),C('lead','수도권에서 혼자 사는 가구는 300만 가구이고'),C('lead','표 3을 참조하시기 바랍니다'),
        ...gi.cites.filter(c=>/^tables\.0\.r[01]$/.test(c.field))]},
    {...seung,lead:'구독자 214명, 재구독률 81%',cites:[seung.cites[0],C('lead','구독자 214명을 모았으며 재구독률은 81%이고')]},
    {...jeon,head:'수익 구조',lead:'2029년 매출 목표는 140억 원입니다.',tables:[],end:'',cites:[C('head','13,300원이 남습니다'),C('lead','2029년 매출 목표는 140억 원입니다')]},
    {...gyeol,head:'향후 계획',tables:[{caption:'지원금을 쓸 곳',cols:['우선순위','금액','할 일'],rows:gyeol.tables[0].rows.map(r=>r.slice(0,3))}],
      cites:gyeol.cites.filter(c=>!/880명|85%/.test(c.quote))},
  ];
}

test('엉망인 가짜 계획서 한 편: 심사는 「읽기 쉬움」을 △로 내리고, 짓기는 읽기 검수를 거쳐 본보기 꼴의 판을 남기며, Word에 네 물음과 출처가 실린다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  const snapOf=()=>s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  const spec=(n,kind)=>({id:ID(n),feature:'bizplan',member:s.member,departmentId:s.dept.id,provider:'codex',...(kind?{kind}:{})});
  assert.deepEqual(await call('pick-plan'),{ok:true});
  // 읽기와 심사: 심사위원이 일곱 항목 모두 ○를 줘도 「읽기 쉬움」은 △다
  const readTurn=async(prompt,schema)=>{
    if(schema.properties.scores)return {scores:schema.properties.scores.items.properties.crit.enum.map(crit=>({crit,score:3,strong:false,why:'좋습니다.',para:0,quote:''})),line:'좋습니다.',reacts:[]};
    return schema.properties.notes?{notes:[]}:{items:[]};
  };
  const read=await s.features.run(spec(1),hooks(),{providers:['codex'],turn:readTurn});
  assert.match(read.summary,/심사 결과는 ○ 6 · △ 1 · ✕ 0입니다/);
  const judged=(await snapOf()).scores.judges[0].scores.at(-1);
  assert.deepEqual([judged.crit,judged.score,judged.capped],['읽기 쉬움',2,true]);
  assert.match(judged.why,/^본체가 잰 읽기 흠이 3가지입니다\. 같은 숫자가 여러 번 되풀이됩니다/);
  // 짓기: 첫 답은 읽기 어려운 판, 읽기 검수 차례가 읽기 좋은 판으로 고친다
  const turns=[];
  const composeTurn=async(prompt,schema)=>{
    if(schema.properties.left){turns.push('qa');assert.match(prompt,/본체가 잰 흠: \[\{"part":"요"/);return {pages:goodPages(prompt),left:[{part:'결',rule:'gate'}]};}
    turns.push('compose');assert.match(prompt,/읽기 좋게 쓴다\. 정보를 많이 싣는 것이 아니라/);
    return {intro:'요약과 네 쪽으로 나눴습니다.',pages:messyPages(prompt)};
  };
  const r=await s.features.run(spec(2,'compose'),hooks(),{providers:['codex'],turn:composeTurn});
  const c=(await snapOf()).compose;
  assert.deepEqual([turns,c.reading.left],[['compose','qa'],[]],'잰 흠이 남지 않으면 둘째 검수 차례는 돌지 않는다');
  assert.equal(r.summary,`계획서를 요약과 네 쪽으로 만들었습니다. 읽기 검수에서 흠 ${c.reading.before}곳 가운데 ${c.reading.before}곳을 고쳤습니다.`);
  assert.ok(c.reading.before>=8,'첫 판에서 잰 흠: '+c.reading.before);
  assert.deepEqual([c.reading.fixed,c.reading.left,c.reading.rounds,c.reading.stop,c.reading.polished],[c.reading.before,[],1,null,true]);
  assert.deepEqual(c.reading.said,[{part:'결',text:'넓히는 계획에 가고 멈출 기준이 없습니다. 계획서에 적어 주세요.'}],'검수 차례가 못 고쳤다고 한 흠은 본체의 글로 보인다');
  assert.deepEqual(rd.measure(c.pages,{use:'summary',now:NOW}),[],'지은 판은 잰 흠이 없다');
  // 본보기 꼴: 첫 쪽이 네 물음에 답하고, 큰 줄이 모두 주장이고, 문제 옆에 해법, 한 명당 남는 돈과 본전, 자금 표 네 칸, 출처
  const [b,gi,,jeon,gyeol]=c.pages;
  assert.deepEqual([b.brief,!!b.head,b.body.length,!!b.end,b.nums.length],[true,true,1,true,1]);
  assert.ok(c.pages.every(p=>rd.isClaim(p.head)),'큰 줄은 모두 주장 한 문장');
  assert.deepEqual(gi.tables[0].cols,['단계','지금의 문제','해법','지금 상태']);
  assert.deepEqual(gi.tables[0].rows.map(x=>x[3][0]),['●','●','○']);
  assert.match(jeon.head,/한 명당/);assert.match(jeon.lead,/본전/);
  assert.deepEqual([jeon.tables[0].cols.at(-1),gyeol.tables[0].cols],['산출 공식',['우선순위','금액','할 일','남길 숫자']]);
  assert.deepEqual(c.refs,{list:['가람통계원 「2025 가구 조사」','한빛생활연구소 「2025 혼밥 실태 조사」'],marks:[{},{lead:' [출처 1] [출처 2]'},{},{},{}]});
  // 검수 전 판이 남아 되돌리기로 볼 수 있다(설계 검토 7)
  assert.deepEqual([c.canUndo,c.seq],[true,2]);
  // Word: 네 물음의 이름표, 칸 끝의 「[출처 n]」, 끝의 「출처」 쪽
  const saved=await call('export',{id:c.id});
  assert.equal(saved.ok,true);
  const out=(await fs.readdir(s.docs)).find(n=>/_솔리오완성_.*\.docx$/.test(n));
  const texts=ox.docxDocument(await fs.readFile(path.join(s.docs,out))).paragraphs.map(p=>p.text);
  for(const label of ['무엇을 하는 사업인가','어떻게 돈을 버는가','왜 우리가 해내는가','지금까지 검증한 것'])assert.ok(texts.includes(label),label);
  assert.ok(texts.includes('1. 구독자에게 월 39,000원을 받습니다.'));
  assert.ok(texts.some(t=>t.endsWith('끼니를 배달이나 편의점으로 때웁니다. [출처 1] [출처 2]')));
  assert.deepEqual(texts.slice(-3),['출처','1. 가람통계원 「2025 가구 조사」','2. 한빛생활연구소 「2025 혼밥 실태 조사」']);
  // 되돌리면 읽기 검수 전 판이고, 그때 잰 흠이 남은 흠으로 보인다
  assert.equal((await call('undo',{id:c.id})).ok,true);
  const raw=(await snapOf()).compose;
  assert.deepEqual([raw.kind,raw.pages[1].head,raw.reading.left.length,raw.reading.polished],['undo','문제 인식',c.reading.before,false]);
});

test('읽기 검수가 막혀도 지은 판은 남는다: 한도면 그 까닭을 적고, 답이 틀리면 건너뛴다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  const snapOf=()=>s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  const spec=(n,kind)=>({id:ID(n),feature:'bizplan',member:s.member,departmentId:s.dept.id,provider:'codex',...(kind?{kind}:{})});
  await call('pick-plan');
  await s.features.run(spec(1),hooks(),{providers:['codex'],turn:async(p,schema)=>schema.properties.scores?null:schema.properties.notes?{notes:[]}:{items:[]}});
  let qa=0;
  const limit=async(prompt,schema)=>{if(schema.properties.left){qa++;throw Object.assign(new Error('한도'),{code:'LIMIT'});}return {intro:'',pages:messyPages(prompt)};};
  const r=await s.features.run(spec(2,'compose'),hooks(),{providers:['codex'],turn:limit});
  const c=(await snapOf()).compose;
  assert.deepEqual([qa,r.summary,c.reading.stop,c.reading.fixed,c.canUndo],[1,'계획서를 요약과 네 쪽으로 만들었습니다. 읽기 검수는 끝까지 하지 못했습니다.','LIMIT',0,false]);
  assert.equal(c.reading.left.length,c.reading.before,'잰 흠은 남은 흠으로 보인다');
  assert.equal(c.pages[1].head,'문제 인식');
  // 답이 틀리면(빈 답) 그 차례만 건너뛰고 둘째 차례까지 묻는다. 취소는 판을 남기지 않는다
  qa=0;
  const empty=async(prompt,schema)=>{if(schema.properties.left){qa++;return null;}return {intro:'',pages:messyPages(prompt)};};
  await s.features.run(spec(3,'compose'),hooks(),{providers:['codex'],turn:empty});
  const c2=(await snapOf()).compose;
  // 답을 받지 못한 차례는 검수한 회차로 세지 않고 따로 적는다(GPT 검수 GA17)
  assert.deepEqual([qa,c2.seq,c2.reading.stop,c2.reading.rounds,c2.reading.missed,c2.reading.polished],[2,2,null,0,2,false]);
  const cancel=async(prompt,schema)=>{if(schema.properties.left)throw Object.assign(new Error('취소'),{code:'CANCELLED'});return {intro:'',pages:messyPages(prompt)};};
  await assert.rejects(s.features.run(spec(4,'compose'),hooks(),{providers:['codex'],turn:cancel}),{code:'CANCELLED'});
  assert.equal((await snapOf()).compose.seq,2,'취소하면 새 판을 남기지 않는다');
});

/* ── GPT 검수 bizplan-read-be-20261130의 지적 ── */
test('검수 답 얹기: 숫자를 바꿔 쓴 답, 걸린 표를 지운 답, 옮긴 숫자가 되돌림으로 사라지는 답은 앞 글로 되돌린다(GA2 · GA3 · GA4)', () => {
  const C=(f,n,q,src='')=>({field:f,kind:'plan',n,quote:q,src});
  const P=[{text:'아래 표를 보면 월 매출은 300만 원이고 월 비용은 500만 원입니다.',level:null},
    {text:'주문 단계에서는 앱이 없는 것이 문제입니다. 배송 단계에서는 배송이 늦는 것이 문제입니다.',level:null},
    {text:'달빛찬방은 남기지 않는 반찬을 만듭니다.',level:null}];
  const check=(p,part,name)=>cp.checkPage({title:'',head:'',lead:'',body:[],nums:[],tables:[],gaps:[],end:'',why:[],cites:[],...p,part},{paragraphs:P,files:[],name,part},()=>{});
  const opts={use:'summary',now:NOW},full=(p,over)=>({...cp.pageJson(false)(p),...over});
  const A=check({head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',lead:'아래 표를 보면 월 매출은 300만 원입니다.',
    cites:[C('head',3,'달빛찬방은 남기지 않는 반찬을 만듭니다'),C('lead',1,'아래 표를 보면 월 매출은 300만 원이고 월 비용은 500만 원입니다')]},'승','무엇을 하고 지금까지 얼마나 했나');
  const B=check({head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',cites:[C('head',3,'달빛찬방은 남기지 않는 반찬을 만듭니다')]},'결','누가 하고 어디까지 가나');
  const G=check({head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',tables:[{caption:'',cols:['단계','지금의 문제'],rows:[['주문','앱이 없음'],['배송','배송이 늦음']]}],
    cites:[C('head',3,'달빛찬방은 남기지 않는 반찬을 만듭니다'),C('tables.0.r0',2,'주문 단계에서는 앱이 없는 것이 문제입니다'),C('tables.0.r1',2,'배송 단계에서는 배송이 늦는 것이 문제입니다')]},'기','왜 필요한가');
  const ctx=parts=>({submit:false,calc:false,paragraphs:P,files:[],parts:new Set(parts)});
  // GA2: 가리키는 말을 지우면서 매출 300만 원을 비용 500만 원으로 바꿔 썼다. 두 숫자 모두 같은 인용에 있어 숫자 확인은 넘는다
  assert.deepEqual(rd.measure([A],opts).map(f=>f.id),['pointer']);
  const swap=rd.applyRound([A],{pages:[full(A,{lead:'월 매출은 500만 원입니다.'})],left:[]},ctx(['승']),opts);
  // 되돌림이 쪽에서 칸으로 바뀌었다. 그 칸(첫 줄)이 앞 글 그대로이고 흠도 그대로다(다시 본 설계 「검수 답의 숫자」 3)
  assert.deepEqual([swap.held,swap.pages[0].lead,swap.flaws.map(f=>f.id)],[1,A.lead,['pointer']],'숫자를 바꿔 쓴 답');
  const good=rd.applyRound([A],{pages:[full(A,{lead:'월 매출은 300만 원입니다.'})],left:[]},ctx(['승']),opts);
  assert.deepEqual([good.reverted,good.pages[0].lead,good.flaws.length,good.cut],[0,'월 매출은 300만 원입니다.',0,0]);
  // GA3: 해법 칸이 없어 걸린 표를 통째로 지워 흠을 없앴다
  assert.deepEqual(rd.measure([G],opts).map(f=>f.id),['pair']);
  const gone=rd.applyRound([G],{pages:[full(G,{tables:[]})],left:[]},ctx(['기']),opts);
  assert.deepEqual([gone.reverted,gone.pages[0]===G,gone.flaws.map(f=>f.id)],[1,true,['pair']],'걸린 표를 지운 답');
  // GA4: 앞쪽의 300만 원을 뒤쪽으로 옮겼는데 뒤쪽이 큰 줄을 비워 쪽째 되돌려진다. 앞쪽의 첫 줄도 되돌려야 300만 원이 판에 남는다.
  // 앞쪽은 그 칸만 되돌린다(다시 본 설계 「검수 답의 숫자」 4)
  const moved=rd.applyRound([A,B],{pages:[full(A,{lead:'달빛찬방은 남기지 않는 반찬을 만듭니다.',cites:[C('head',3,'달빛찬방은 남기지 않는 반찬을 만듭니다'),C('lead',3,'달빛찬방은 남기지 않는 반찬을 만듭니다')]}),
    full(B,{head:'',lead:'월 매출은 300만 원입니다.',cites:[C('lead',1,'아래 표를 보면 월 매출은 300만 원이고 월 비용은 500만 원입니다')]})],left:[]},ctx(['승','결']),opts);
  assert.deepEqual([moved.reverted,moved.held,moved.pages[0].lead,moved.pages[1]===B,moved.cut],[1,1,A.lead,true,0],'옮긴 숫자가 되돌림으로 사라지는 답');
});

test('출처 흠은 칸마다 보고, 출처만 더한 답은 글이 그대로여도 받는다(GA6 · GA8)', () => {
  const C=(f,n,q,src='')=>({field:f,kind:'plan',n,quote:q,src});
  const P=[{text:'전국 반찬 시장 규모는 100억 원입니다(가람통계원 「2025 가구 조사」).',level:null},{text:'전국 배달 시장 규모는 200억 원입니다.',level:null},{text:'달빛찬방은 남기지 않는 반찬을 만듭니다.',level:null}];
  const opts={use:'submit',now:NOW};
  const check=p=>cp.checkPage({part:1,title:'1. 시장',head:'',lead:'',body:[],nums:[],tables:[],gaps:[],end:'',why:[],cites:[],...p},{submit:true,paragraphs:P,files:[],name:'1. 시장',part:1},()=>{});
  // GA8: 첫 문단의 출처가 둘째 문단의 출처 누락을 덮지 않는다
  const two=check({head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',body:['전국 반찬 시장 규모는 100억 원입니다.','전국 배달 시장 규모는 200억 원입니다.'],
    cites:[C('head',3,'달빛찬방은 남기지 않는 반찬을 만듭니다'),C('body.0',1,'전국 반찬 시장 규모는 100억 원입니다','가람통계원 「2025 가구 조사」'),C('body.1',2,'전국 배달 시장 규모는 200억 원입니다')]});
  assert.deepEqual(rd.measure([two],opts).map(f=>[f.id,f.unit,f.hint]),[['source','body','전국 배달 시장 규모는 200억 원입니다.']]);
  // GA6: 글은 그대로 두고 같은 인용에 출처만 단 답
  const bare=check({head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',lead:'전국 반찬 시장 규모는 100억 원입니다.',
    cites:[C('head',3,'달빛찬방은 남기지 않는 반찬을 만듭니다'),C('lead',1,'전국 반찬 시장 규모는 100억 원입니다')]});
  assert.deepEqual(rd.measure([bare],opts).map(f=>f.id),['source']);
  const ctx={submit:true,calc:false,paragraphs:P,files:[],parts:new Set([1]),allowedOf:()=>null};
  const ans=src=>({pages:[{...cp.pageJson(true)(bare),cites:[C('head',3,'달빛찬방은 남기지 않는 반찬을 만듭니다'),C('lead',1,'전국 반찬 시장 규모는 100억 원입니다',src)]}],left:[]});
  const fixed=rd.applyRound([bare],ans('가람통계원 「2025 가구 조사」'),ctx,opts);
  assert.deepEqual([fixed.flaws.length,fixed.reverted,fixed.pages[0].lead,fixed.pages[0].cites.find(c=>c.field==='lead').src],[0,0,'전국 반찬 시장 규모는 100억 원입니다.','가람통계원 「2025 가구 조사」']);
  // 계획서에 없는 출처는 얹지 않는다. 앞 인용 그대로다
  const made=rd.applyRound([bare],ans('한빛연구소 「2025 조사」'),ctx,opts);
  assert.deepEqual([made.flaws.map(f=>f.id),made.pages[0].cites.find(c=>c.field==='lead').src],[['source'],undefined]);
  // 출처만 얹은 칸은 고친 칸으로 세지 않는다. 남긴 수도 음수가 되지 않는다(r2 GA6)
  const rv=src=>cp.checkRevise(ans(src),{prev:[bare],submit:true,paragraphs:P,files:[],said:null,parts:new Set([1])});
  assert.deepEqual([rv('가람통계원 「2025 가구 조사」').changed,rv('가람통계원 「2025 가구 조사」').kept,rv('한빛연구소 「2025 조사」').changed,rv('한빛연구소 「2025 조사」').kept],[[],0,[],0]);
  // 표는 줄마다 본다. 한 줄의 출처가 다른 줄의 시장 숫자를 덮지 않는다(r2 GA13)
  const tb=(src1)=>check({head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',tables:[{caption:'',cols:['시장','크기'],rows:[['전국 반찬 시장 규모','100억 원'],['전국 배달 시장 규모','200억 원']]}],
    cites:[C('head',3,'달빛찬방은 남기지 않는 반찬을 만듭니다'),C('tables.0.r0',1,'전국 반찬 시장 규모는 100억 원입니다','가람통계원 「2025 가구 조사」'),C('tables.0.r1',2,'전국 배달 시장 규모는 200억 원입니다',src1)]});
  assert.deepEqual([rd.measure([tb('')],opts).map(f=>[f.id,f.unit]),rd.measure([{...tb(''),gaps:[{label:'출처',hint:''}]}],opts).length],[[['source','tables']],0]);
  // 번호도 줄마다 단다. 출처가 있는 줄의 첫 칸 끝에만 붙고, 출처 없는 줄과 표 제목에는 붙지 않는다(화면 최종 검수 P1)
  const half=tb('');
  assert.deepEqual(docx.sourceList([half]),{list:['가람통계원 「2025 가구 조사」'],marks:[{'tables.0.r0':' [출처 1]'}]});
  assert.deepEqual(docx.buildDocx([half],{use:'submit'}).texts,['01 · 1. 시장','달빛찬방은 남기지 않는 반찬을 만듭니다.',
    '시장','크기','전국 반찬 시장 규모 [출처 1]','100억 원','전국 배달 시장 규모','200억 원','','출처','1. 가람통계원 「2025 가구 조사」'],'표 제목 줄이 생기지 않는다');
});

test('짜임과 날짜: 해법 칸은 열 수가 아니라 있는지로 보고, 같은 달의 뒤 날짜도 앞날이다(GA14 · GA15)', () => {
  const t=cols=>ids([page('기',{head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',tables:[{caption:'',cols,rows:[cols.map(()=>'가')]}]})]);
  assert.deepEqual([t(['지금의 문제','해법']),t(['단계','지금의 문제','지금 상태']),t(['단계','지금의 문제','해결 방법','지금 상태'])],[[],['0:tables:status','0:tables:pair'],['0:tables:status']]);
  // 「해결할 문제」의 「해결」은 해법 칸이 아니다(r2 GA5)
  assert.deepEqual(t(['해결할 문제','지금 상태']),['0:tables:status','0:tables:pair']);
  const at=new Date(2026,10,1).getTime();
  assert.deepEqual([rd.futureDone('2026년 11월 20일 시제품을 출시했습니다.',at),rd.futureDone('2026.11.20 시제품을 출시했습니다.',at),rd.futureDone('2026년 11월 1일 시제품을 출시했습니다.',at),
    rd.futureDone('2026년 10월 20일 시제품을 출시했습니다.',at),rd.futureDone('2026년 11월 시제품을 출시했습니다.',at)],[true,true,false,false,false]);
});

test('옛 판과 요약 쪽: 긴 본문을 가진 앞 판은 잘라 고친 글로 받지 않고, 끝 줄만 있는 요약 쪽도 Word에 실린다(GA11 · GA12)', () => {
  const C=(f,n,q)=>({field:f,kind:'plan',n,quote:q,src:''});
  const long='달빛찬방은 반찬을 한 끼 분량으로 나눠 담아 보냅니다. '.repeat(12).trim();
  assert.ok(long.length>300&&long.length<=400);
  const P=[{text:long,level:null},{text:'달빛찬방은 남기지 않는 반찬을 만듭니다.',level:null}];
  // 본문 한 문단이 400자까지이던 때 지은 판
  const old={part:1,name:'1. 문제',title:'1. 문제',head:'문제 인식',lead:'',body:[long],nums:[],tables:[],gaps:[],end:'',why:[],empty:false,
    cites:[C('head',2,'달빛찬방은 남기지 않는 반찬을 만듭니다'),C('body.0',1,'달빛찬방은 반찬을 한 끼 분량으로 나눠 담아 보냅니다')]};
  const r=cp.checkRevise({pages:[{...cp.pageJson(true)(old),head:'달빛찬방은 남기지 않는 반찬을 만듭니다.'}]},{prev:[old],submit:true,paragraphs:P,files:[],said:null,parts:new Set([1])});
  assert.deepEqual([r.pages[0].head,r.pages[0].body[0]===long,r.changed.map(x=>x.field)],['달빛찬방은 남기지 않는 반찬을 만듭니다.',true,['head']],'본문은 건드리지 않았다');
  // 새로 쓴 문단은 지금의 길이(300자)다. 앞 판에 긴 문단이 있다고 새 글까지 길게 받지 않는다(r2 GA16)
  const longer='달빛찬방은 반찬을 한 끼 분량으로 나눠 담아 보냅니다. '.repeat(11).trim();
  assert.ok(longer.length>300&&longer!==long);
  const r3=cp.checkRevise({pages:[{...cp.pageJson(true)(old),body:[long,longer],cites:[...old.cites,C('body.1',1,'달빛찬방은 반찬을 한 끼 분량으로 나눠 담아 보냅니다')]}]},{prev:[old],submit:true,paragraphs:P,files:[],said:null,parts:new Set([1])});
  assert.deepEqual([r3.pages[0].body.length,r3.pages[0].body[0]===long],[1,true],'300자를 넘는 새 문단은 받지 않는다');
  // 끝 줄(왜 우리가 해내는가)만 채운 요약 쪽
  const b=cp.checkPage({part:'요',title:'',head:'',lead:'',body:[],nums:[],tables:[],gaps:[{label:'무엇을 하는 사업인가',hint:''}],end:'달빛찬방은 남기지 않는 반찬을 만듭니다.',why:[],
    cites:[C('end',2,'달빛찬방은 남기지 않는 반찬을 만듭니다')]},{paragraphs:P,files:[],name:cp.BRIEF_NAME,part:'요',brief:true},()=>{});
  assert.deepEqual([b.empty,b.end],[false,'달빛찬방은 남기지 않는 반찬을 만듭니다.']);
  const out=docx.buildDocx([b,{...old,part:'기',name:'왜 필요한가',title:'왜 필요한가',body:[]}],{use:'summary'});
  assert.deepEqual([out.shown,out.skipped],[2,0]);
  assert.ok(out.texts.includes('왜 우리가 해내는가')&&out.texts.includes('달빛찬방은 남기지 않는 반찬을 만듭니다.'));
});

test('검수 전 판을 쓴 뒤 고친 판을 못 쓰면 검수 전 판도 남기지 않는다(GA1)', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  const snapOf=()=>s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  const spec=(n,kind)=>({id:ID(n),feature:'bizplan',member:s.member,departmentId:s.dept.id,provider:'codex',...(kind?{kind}:{})});
  await call('pick-plan');
  await s.features.run(spec(1),hooks(),{providers:['codex'],turn:async(p,schema)=>schema.properties.scores?null:schema.properties.notes?{notes:[]}:{items:[]}});
  // 두 판을 임시 파일 둘로 먼저 쓰고 취소를 한 번 본 뒤에 이름을 바꾼다(다시 본 설계 「검수 전 판 쓰기」).
  // 지은 판 폴더에 임시 파일 둘이 생기면 그때부터 취소된 것으로 읽히는 신호. 한 번 켜지면 꺼지지 않는다
  const fsSync=require('node:fs');
  const inCompose=re=>fsSync.readdirSync(s.userData,{recursive:true}).map(String).filter(n=>re.test(n));
  const JSONS=/(?:^|[\\/])compose[\\/][^\\/]+\.json$/,TEMPS=/(?:^|[\\/])compose[\\/]\.[^\\/]+\.tmp$/;
  let cancelled=false;
  const signal={get aborted(){return cancelled||(cancelled=inCompose(TEMPS).length>=2);},addEventListener(){},removeEventListener(){}};
  const turn=async(prompt,schema)=>schema.properties.left?{pages:goodPages(prompt),left:[]}:{intro:'',pages:messyPages(prompt)};
  await assert.rejects(s.features.run(spec(2,'compose'),{signal,checkpoint:async()=>true,progress:()=>{}},{providers:['codex'],turn}),{code:'CANCELLED'});
  assert.ok(cancelled,'임시 파일 둘을 쓴 뒤에 취소가 왔다');
  assert.deepEqual([inCompose(JSONS),inCompose(TEMPS)],[[],[]],'판도 임시 파일도 남지 않는다');
  assert.equal((await snapOf()).compose,null);
  // 둘째 이름 바꾸기(고친 판)가 디스크 오류로 실패하면 먼저 이은 검수 전 판을 지운다
  const real=require('node:fs');
  let renames=0;
  const io={...require('node:fs/promises'),renameSync:(a,b)=>{if(JSONS.test(b)&&++renames===2)throw Object.assign(new Error('디스크'),{code:'EIO'});return real.renameSync(a,b);}};
  const f2=createOfficeFeatures({userData:s.userData,io,departments:async()=>[s.dept]});
  await assert.rejects(f2.run(spec(3,'compose'),hooks(),{providers:['codex'],turn}),{code:'EIO'});
  assert.deepEqual([renames,inCompose(JSONS),inCompose(TEMPS)],[2,[],[]],'검수 전 판만 남지 않는다');
  assert.equal((await snapOf()).compose,null);
});

test('검수 답 얹기 r2: 숫자의 차례만 바꾼 답, 되풀이를 핑계로 걸린 표를 지운 답, 옮긴 숫자 하나가 되돌림으로 사라지는 답(r2 GA9 · GA10 · GA11)', () => {
  const C=(f,n,q)=>({field:f,kind:'plan',n,quote:q,src:''});
  const P=[{text:'아래 표를 보면 월 매출은 300만 원이고 월 비용은 500만 원입니다.',level:null},
    {text:'주문 단계에서는 앱이 없는 것이 문제입니다. 배송 단계에서는 배송이 늦는 것이 문제입니다.',level:null},
    {text:'달빛찬방은 남기지 않는 반찬을 만듭니다.',level:null},
    {text:'구독자는 214명입니다. 구독자 214명이 매주 받습니다. 구독자 214명이 다시 삽니다. 구독자 214명이 이웃에게 알립니다.',level:null}];
  const check=(p,part,name)=>cp.checkPage({title:'',head:'',lead:'',body:[],nums:[],tables:[],gaps:[],end:'',why:[],cites:[],...p,part},{paragraphs:P,files:[],name,part},()=>{});
  const opts={use:'summary',now:NOW},full=(p,over)=>({...cp.pageJson(false)(p),...over});
  const ctx=parts=>({submit:false,calc:false,paragraphs:P,files:[],parts:new Set(parts)});
  const H=C('head',3,'달빛찬방은 남기지 않는 반찬을 만듭니다'),Q1='아래 표를 보면 월 매출은 300만 원이고 월 비용은 500만 원입니다';
  // GA9: 가리키는 말을 지우면서 두 숫자의 자리를 맞바꿨다. 잃은 숫자가 없어도 되돌린다
  const A=check({head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',lead:'아래 표를 보면 월 매출은 300만 원이고 월 비용은 500만 원입니다.',cites:[H,C('lead',1,Q1)]},'승','무엇을 하고 지금까지 얼마나 했나');
  const flip=rd.applyRound([A],{pages:[full(A,{lead:'월 매출은 500만 원이고 월 비용은 300만 원입니다.'})],left:[]},ctx(['승']),opts);
  // 되돌림이 칸으로 바뀌었다. 첫 줄이 앞 글 그대로이고 가리키는 말의 흠도 그대로다
  assert.deepEqual([flip.held,flip.pages[0].lead,flip.flaws.map(f=>f.id)],[1,A.lead,['pointer']]);
  const keep=rd.applyRound([A],{pages:[full(A,{lead:'월 매출은 300만 원이고 월 비용은 500만 원입니다.'})],left:[]},ctx(['승']),opts);
  assert.deepEqual([keep.reverted,keep.flaws.length],[0,0]);
  // GA10: 표가 둘이고 한 표의 숫자가 되풀이로 걸렸다. 해법 칸이 없어 걸린 다른 표를 지워도 받지 않는다
  const G=check({head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',lead:'구독자는 214명입니다.',nums:[{value:'214명',label:'구독자',calc:{a:'',op:'',b:''}}],
    tables:[{caption:'구독자 214명',cols:['때','구독자'],rows:[['지금','214명']]},{caption:'',cols:['단계','지금의 문제'],rows:[['주문','앱이 없음']]}],
    end:'구독자 214명이 다시 삽니다.',
    cites:[H,C('lead',4,'구독자는 214명입니다'),C('nums.0',4,'구독자는 214명입니다'),C('tables.0',4,'구독자는 214명입니다'),C('tables.0.r0',4,'구독자는 214명입니다'),
      C('tables.1.r0',2,'주문 단계에서는 앱이 없는 것이 문제입니다'),C('end',4,'구독자 214명이 다시 삽니다')]},'기','왜 필요한가');
  assert.deepEqual([...new Set(rd.measure([G],opts).filter(f=>f.unit==='tables').map(f=>f.id))].sort(),['pair','repeat']);
  const del=rd.applyRound([G],{pages:[full(G,{tables:[G.tables[0]],cites:G.cites.filter(c=>!c.field.startsWith('tables.1'))})],left:[]},ctx(['기']),opts);
  assert.deepEqual([del.reverted,del.pages[0]===G],[1,true]);
  // GA11: 앞쪽의 두 숫자 가운데 하나를 뒤쪽으로 옮겼고 뒤쪽이 되돌려진다. 앞쪽도 되돌려 그 숫자를 판에 남긴다
  const B=check({head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',cites:[H]},'결','누가 하고 어디까지 가나');
  const part=rd.applyRound([A,B],{pages:[full(A,{lead:'월 매출은 300만 원입니다.'}),
    full(B,{head:'',lead:'월 비용은 500만 원입니다.',cites:[C('lead',1,Q1)]})],left:[]},ctx(['승','결']),opts);
  // 뒤쪽은 쪽째, 앞쪽은 첫 줄만 앞 글로 되돌린다. 500만 원이 판에 남는다
  assert.deepEqual([part.reverted,part.held,part.pages[0].lead,part.pages[1]===B,part.cut],[1,1,A.lead,true,0]);
});

/* ── 다시 본 설계 · 본체가 낱말로 뜻을 가르는 자리(11-30) ── */
test('끝난 일: 막는 꼴(부정 · 예정 · 가정 · 반대 뜻)이 하나라도 있으면 아니고, 과거 서술 · 서술어 자리의 「운영 중」 · 「완료」만 받는다', () => {
  for(const q of ['개발이 끝났습니다','특허를 받았습니다','계약을 맺었다','배송 시간을 30분으로 줄였습니다','재구독률을 81%로 높였습니다','주문 앱을 출시했음','1차 목표 100명을 달성했습니다',
    '주문 앱을 출시했고','이미 했어요','그 일은 끝났어','위생 인증 완료(2026.5)','성북구에서 운영 중'])assert.equal(cp.doneIn(q),true,q);
  for(const q of ['오프라인 매장은 운영 중단 상태입니다','서비스 중지를 결정했습니다','위생 인증 완료 후 급식 납품을 시작합니다','인증이 완료되면 납품합니다','완료된 인증은 아직 없습니다',
    '특허 출원을 준비하고 있습니다','출시했다면 달라졌을 것입니다','위생 인증 심사에서 탈락했습니다','개발을 중단했습니다','강북구로 넓히겠습니다','납품할 곳이 3곳 있습니다',
    '출시를 2027년으로 미뤘습니다','출시하기로 했습니다','앱을 개발하고 있습니다','조리는 공유 주방에서 하고 있습니다','해법을 강북구 새벽 배송으로 바꿔줘','문제였습니다','고객이 있었습니다',
    '앱을 출시했고 내년에 해외로 넓힐 예정입니다','운영 중 발생한 문제를 고칩니다'])assert.equal(cp.doneIn(q),false,q);
});

test('근거 글: 인용 앞의 두 어절과 뒤의 서술어 끝까지 이어 읽고, 그 줄의 근거 글에 예정이 있으면 ●를 받지 않는다. 손님 말은 그 말만 읽는다', () => {
  const E=[{text:'주문 앱은 아직 안 열었습니다.',level:null},{text:'출시를 완료하지 못했습니다.',level:null},{text:'주문 앱을 출시했고 내년에 강북구로 넓힐 예정입니다.',level:null},
    {text:'배송이 자주 늦었습니다. 직배송은 2027년 4월에 시작할 예정입니다.',level:null},
    // 잘라 건넨 문단(limit): 인용은 건넨 앞부분에서 찾고, 근거 글은 조각 전체에서 읽는다(설계 검토 13)
    {text:'출시를 완료하지 못했습니다.',level:null,limit:6}];
  const table={caption:'',cols:['단계','해법','지금 상태'],rows:[['출시','주문 앱','● 출시 완료']]};
  const status=(cites,said=null)=>cp.checkPage({part:'기',title:'',head:'',lead:'',body:[],nums:[],tables:[table],gaps:[],end:'',why:[],cites},
    {paragraphs:E,files:[],name:'왜 필요한가',part:'기',said},()=>{}).tables[0]?.rows[0][2];
  const plan=list=>status(list.map(([n,q])=>({field:'tables.0.r0',kind:'plan',n,quote:q,src:''})));
  // 인용만 보면 끝난 일이지만 앞뒤를 이어 읽으면 아니다
  assert.deepEqual([cp.doneIn('열었습니다'),cp.doneIn('출시를 완료')],[true,true]);
  assert.equal(plan([[1,'열었습니다']]),'—','「아직 안 열었습니다」의 앞쪽(설계 검토 7)');
  assert.equal(plan([[2,'출시를 완료']]),'—','「출시를 완료하지 못했습니다」의 뒤쪽');
  assert.equal(plan([[5,'출시를 완료']]),'—','건넨 앞부분 밖의 「하지 못했습니다」도 읽는다');
  // 어미로 끝난 인용은 더 읽지 않는다. 같은 문장을 통째로 인용하면 예정이 섞인다(설계 검토 11)
  assert.equal(plan([[3,'주문 앱을 출시했고']]),'● 출시 완료');
  assert.equal(plan([[3,'주문 앱을 출시했고 내년에 강북구로 넓힐 예정입니다']]),'—');
  // 줄 규칙: 문제를 적은 과거형 인용 하나가 예정인 해법의 ●를 받치지 못한다(설계 검토 9)
  assert.equal(plan([[4,'배송이 자주 늦었습니다']]),'● 출시 완료');
  assert.equal(plan([[4,'배송이 자주 늦었습니다'],[4,'직배송은 2027년 4월에 시작할 예정입니다']]),'—');
  // 손님 말 인용도 같은 꼴을 본다(설계 검토 10)
  const said=text=>status([{field:'tables.0.r0',kind:'said',n:0,quote:text,src:''}],new Map([[0,text]]));
  assert.equal(said('넓히기 줄의 해법을 강북구와 도봉구 새벽 배송으로 바꿔줘'),'—');
  assert.equal(said('주문 앱은 이미 끝났어'),'● 출시 완료');
  // 지시문이 ●를 단 줄의 인용을 끝난 일만 말하는 대목에서 자르게 한다
  assert.match(cp.fieldRules().join('\n'),/●를 단 줄의 인용은 그 일이 끝났다고 말하는 대목에서 끝나게 자르고, 예정을 말하는 글을 그 줄의 인용에 섞지 않는다/);
});

test('고친 답의 표: 본체가 ●를 「—」로 바꾼 칸은 같은 것으로 보아 네 열 표 고침이 남는다(설계 검토 11)', () => {
  const P=[{text:'주문 단계에서는 앱이 없는 것이 문제입니다. 배송 단계에서는 배송이 늦는 것이 문제입니다.',level:null},{text:'달빛찬방은 남기지 않는 반찬을 만듭니다.',level:null}];
  const C=(f,n,q)=>({field:f,kind:'plan',n,quote:q,src:''});
  const cites=[C('head',2,'달빛찬방은 남기지 않는 반찬을 만듭니다'),C('tables.0.r0',1,'주문 단계에서는 앱이 없는 것이 문제입니다'),C('tables.0.r1',1,'배송 단계에서는 배송이 늦는 것이 문제입니다')];
  const O=cp.checkPage({part:'기',title:'',head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',lead:'',body:[],nums:[],tables:[{caption:'',cols:['단계','지금의 문제'],rows:[['주문','앱이 없음'],['배송','배송이 늦음']]}],
    gaps:[],end:'',why:[],cites},{paragraphs:P,files:[],name:'왜 필요한가',part:'기'},()=>{});
  // 「지금 상태」의 ●는 인용이 문제만 말해 「—」가 된다. 그래도 네 열 표 고침은 받는다
  const four={caption:'',cols:['단계','지금의 문제','해법','지금 상태'],rows:[['주문','앱이 없음','주문 앱','● 운영 중'],['배송','배송이 늦음','직배송','○ 내년 예정']]};
  const r=cp.checkRevise({pages:[{...cp.pageJson(false)(O),tables:[four]}]},{prev:[O],paragraphs:P,files:[],said:null,parts:new Set(['기'])});
  assert.deepEqual([r.pages[0].tables[0].cols.length,r.pages[0].tables[0].rows.map(x=>x[3]),r.changed.map(x=>x.field)],[4,['—','○ 내년 예정'],['tables','tables.0']]);
});

test('검수 답의 숫자: 제목은 받지 않고, 걸리지 않은 표와 큰 숫자는 글자 그대로이며, 흠에 표 번호를 적는다(규칙 1 · 2)', () => {
  const Q=[{text:'아래 표를 보면 월 매출은 300만 원이고 월 비용은 500만 원입니다.',level:null},{text:'달빛찬방은 남기지 않는 반찬을 만듭니다.',level:null},
    {text:'주문 단계에서는 앱이 없는 것이 문제입니다. 배송 단계에서는 배송이 늦는 것이 문제입니다.',level:null}];
  const C=(f,n,q)=>({field:f,kind:'plan',n,quote:q,src:''}),Q1='아래 표를 보면 월 매출은 300만 원이고 월 비용은 500만 원입니다',H=C('head',2,'달빛찬방은 남기지 않는 반찬을 만듭니다');
  const check=(p,part,name)=>cp.checkPage({title:'',head:'',lead:'',body:[],nums:[],tables:[],gaps:[],end:'',why:[],cites:[],...p,part},{paragraphs:Q,files:[],name,part},()=>{});
  const opts={use:'summary',now:NOW},full=(p,over)=>({...cp.pageJson(false)(p),...over}),ctx=parts=>({submit:false,calc:false,paragraphs:Q,files:[],parts:new Set(parts)});
  // 규칙 1: 제목의 숫자를 같은 인용의 다른 숫자로 바꾼 답. 확인(checkRevise)만으로는 막지 못한다
  const T=check({title:'월 매출 300만 원',head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',cites:[H,C('title',1,Q1)]},'승','무엇을 하고 지금까지 얼마나 했나');
  assert.equal(cp.checkRevise({pages:[full(T,{title:'월 매출 500만 원'})]},{prev:[T],paragraphs:Q,files:[],said:null,parts:new Set(['승'])}).pages[0].title,'월 매출 500만 원');
  assert.equal(rd.applyRound([T],{pages:[full(T,{title:'월 매출 500만 원'})],left:[]},ctx(['승']),opts).pages[0].title,'월 매출 300만 원');
  // 규칙 2: 표가 둘이고 둘째 표만 해법 칸이 없어 걸렸다. 흠에 그 표의 번호가 있다
  const money={caption:'월 매출과 비용',cols:['항목','금액'],rows:[['월 매출','300만 원'],['월 비용','500만 원']]};
  const prob={caption:'',cols:['단계','지금의 문제'],rows:[['주문','앱이 없음'],['배송','배송이 늦음']]};
  const G=check({head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',tables:[money,prob],
    cites:[H,C('tables.0.r0',1,Q1),C('tables.0.r1',1,Q1),C('tables.1.r0',3,'주문 단계에서는 앱이 없는 것이 문제입니다'),C('tables.1.r1',3,'배송 단계에서는 배송이 늦는 것이 문제입니다')]},'기','왜 필요한가');
  assert.deepEqual(rd.measure([G],opts).map(f=>[f.id,f.unit,f.at]),[['pair','tables',[1]]]);
  // 번호를 알 수 없는 흠(요약 쪽의 빈 nums)은 at이 비고, 글 칸의 흠에는 at이 없다
  assert.deepEqual(rd.measure([page('요',{brief:true,head:'달빛찬방은 남기지 않는 반찬을 만듭니다.',lead:'한 끼씩 담습니다.'})],opts).map(f=>[f.unit,f.at]),[['body',undefined],['end',undefined],['nums',[]]]);
  const fixed={caption:'',cols:['단계','지금의 문제','해법','지금 상태'],rows:[['주문','앱이 없음','주문 앱','—'],['배송','배송이 늦음','직배송','—']]};
  const swapped={...money,rows:[['월 매출','500만 원'],['월 비용','300만 원']]};
  // 걸리지 않은 표의 칸 값을 맞바꾼 답: 확인은 넘지만(두 숫자 모두 그 줄 인용에 있다) 표가 앞 판 그대로다
  const a=rd.applyRound([G],{pages:[full(G,{tables:[swapped,prob]})],left:[]},ctx(['기']),opts);
  assert.deepEqual([a.pages[0].tables,a.held],[G.tables,1]);
  // 걸린 표만 고친 답은 받는다. 걸리지 않은 표는 글자 그대로다
  const b=rd.applyRound([G],{pages:[full(G,{tables:[money,fixed]})],left:[]},ctx(['기']),opts);
  assert.deepEqual([b.pages[0].tables[0],b.pages[0].tables[1].cols.length,b.flaws.length,b.held],[G.tables[0],4,0,0]);
  // 걸린 표를 고치면서 다른 표를 맞바꾼 답: 그 칸(표)을 통째로 앞 판으로 둔다. 다른 표는 그대로다
  const c=rd.applyRound([G],{pages:[full(G,{tables:[swapped,fixed]})],left:[]},ctx(['기']),opts);
  assert.deepEqual([c.pages[0].tables[0],c.pages[0].tables,c.held],[G.tables[0],G.tables,1]);
});

test('검수 답의 숫자: 글 칸의 숫자는 차례를 지켜 빼거나 끼우기만 하고, 빠진 숫자는 갈 곳이 있어야 한다(규칙 3 · 4)', () => {
  const Q=[{text:'아래 표를 보면 월 매출은 300만 원이고 월 비용은 500만 원입니다.',level:null},{text:'달빛찬방은 남기지 않는 반찬을 만듭니다.',level:null},
    {text:'업계 1위는 가람식품이고 달빛찬방은 3위입니다.',level:null},{text:'주문 앱은 2026년 5월에 열었고 시범 운영은 2026년 3월에 시작했습니다.',level:null}];
  const C=(f,n,q)=>({field:f,kind:'plan',n,quote:q,src:''}),Q1='아래 표를 보면 월 매출은 300만 원이고 월 비용은 500만 원입니다';
  const HEAD='달빛찬방은 남기지 않는 반찬을 만듭니다.',H=C('head',2,'달빛찬방은 남기지 않는 반찬을 만듭니다');
  const check=p=>cp.checkPage({title:'',head:'',lead:'',body:[],nums:[],tables:[],gaps:[],end:'',why:[],cites:[],...p,part:'승'},{paragraphs:Q,files:[],name:'무엇을 하고 지금까지 얼마나 했나',part:'승'},()=>{});
  const opts={use:'summary',now:NOW},full=(p,over)=>({...cp.pageJson(false)(p),...over}),ctx={submit:false,calc:false,paragraphs:Q,files:[],parts:new Set(['승'])};
  // 큰 줄은 이름표라 걸렸다. 검수가 큰 줄을 고치면서 첫 줄의 숫자를 건드린다
  const page3=(lead,n,q)=>check({head:'문제 인식',lead,cites:[H,C('lead',n,q)]});
  const run=(O,lead,{tables=O.tables,cites=[]}={})=>rd.applyRound([O],{pages:[full(O,{head:HEAD,lead,tables,cites:[H,...O.cites.filter(c=>c.field==='lead'),...cites]})],left:[]},ctx,opts);
  // 규칙 3: 맞바꾼 답은 첫 줄만 앞 글로 둔다. 큰 줄 고침은 남는다
  const money=page3('월 매출은 300만 원이고 월 비용은 500만 원입니다.',1,Q1);
  const flip=run(money,'월 매출은 500만 원이고 월 비용은 300만 원입니다.');
  assert.deepEqual([flip.pages[0].head,flip.pages[0].lead,flip.held,flip.reverted],[HEAD,money.lead,1,0]);
  // 가리키는 말이 걸린 첫 줄도 본다(설계 검토 1)
  const pointed=check({head:HEAD,lead:'아래 표를 보면 월 매출은 300만 원입니다.',cites:[H,C('lead',1,Q1)]});
  assert.deepEqual(rd.measure([pointed],opts).map(f=>f.id),['pointer']);
  const pr=rd.applyRound([pointed],{pages:[full(pointed,{lead:'월 매출은 500만 원입니다.'})],left:[]},ctx,opts);
  assert.deepEqual([pr.pages[0].lead,pr.flaws.map(f=>f.id)],[pointed.lead,['pointer']]);
  // 순위와 날짜도 숫자다(설계 검토 3). 셀 만한 숫자만 보던 어림은 이 맞바꿈을 놓쳤다
  const rank=page3('업계 1위는 가람식품이고 달빛찬방은 3위입니다.',3,'업계 1위는 가람식품이고 달빛찬방은 3위입니다');
  assert.equal(run(rank,'업계 3위는 가람식품이고 달빛찬방은 1위입니다.').pages[0].lead,rank.lead);
  const dates=page3('주문 앱은 2026년 5월에 열었고 시범 운영은 2026년 3월에 시작했습니다.',4,'주문 앱은 2026년 5월에 열었고 시범 운영은 2026년 3월에 시작했습니다');
  assert.equal(run(dates,'주문 앱은 2026년 3월에 열었고 시범 운영은 2026년 5월에 시작했습니다.').pages[0].lead,dates.lead);
  // 규칙 4: 300만 원을 지우고 남은 숫자에 다른 이름표를 단 답. 차례는 부분열이지만 300만 원이 판 어디에도 없다
  const cut=run(money,'월 매출은 500만 원입니다.');
  assert.deepEqual([cut.pages[0].head,cut.pages[0].lead,cut.held],[HEAD,money.lead,1]);
  // 뺀 숫자를 그 쪽의 표로 옮긴 답은 받는다. 새 표의 숫자는 이번 답이 글 칸에서 뺀 숫자다(규칙 5)
  const movedTable={caption:'월 매출',cols:['항목','금액'],rows:[['월 매출','300만 원']]};
  const kept=run(money,'월 비용은 500만 원입니다.',{tables:[movedTable],cites:[C('tables.0.r0',1,Q1)]});
  assert.deepEqual([kept.pages[0].lead,kept.pages[0].tables,kept.held,kept.reverted,kept.flaws.length,kept.cut],['월 비용은 500만 원입니다.',[movedTable],0,0,0,0]);
});

test('검수 답의 숫자: 새 숫자는 흠이 걸린 칸에만 오고, 다시 짠 표는 줄마다 숫자 차례를 지킨다(규칙 5 · 6)', () => {
  const Q=[{text:'아래 표를 보면 월 매출은 300만 원이고 월 비용은 500만 원입니다.',level:null},{text:'달빛찬방은 남기지 않는 반찬을 만듭니다.',level:null},
    {text:'조리 시설 위생 인증에 2,000만 원, 새벽 배송 권역을 넓히는 데 1,800만 원을 씁니다. 배송 권역을 넓혀 구독자 880명을 채웁니다.',level:null}];
  const C=(f,n,q)=>({field:f,kind:'plan',n,quote:q,src:''}),Q1='아래 표를 보면 월 매출은 300만 원이고 월 비용은 500만 원입니다';
  const HEAD='달빛찬방은 남기지 않는 반찬을 만듭니다.',H=C('head',2,'달빛찬방은 남기지 않는 반찬을 만듭니다');
  const check=(p,part,name)=>cp.checkPage({title:'',head:'',lead:'',body:[],nums:[],tables:[],gaps:[],end:'',why:[],cites:[],...p,part},{paragraphs:Q,files:[],name,part},()=>{});
  const opts={use:'summary',now:NOW},full=(p,over)=>({...cp.pageJson(false)(p),...over}),ctx=parts=>({submit:false,calc:false,paragraphs:Q,files:[],parts:new Set(parts)});
  // 걸리지 않은 첫 줄에 계획서의 새 숫자(500만 원)를 넣은 답: 확인은 넘지만 앞 판 어디에도 없던 숫자라 첫 줄은 앞 글이다
  const S=check({head:HEAD,lead:'월 매출은 300만 원입니다.',cites:[H,C('lead',1,Q1)]},'승','무엇을 하고 지금까지 얼마나 했나');
  assert.deepEqual(rd.measure([S],opts),[]);
  const add=rd.applyRound([S],{pages:[full(S,{lead:'월 매출은 300만 원이고 월 비용은 500만 원입니다.'})],left:[]},ctx(['승']),opts);
  assert.deepEqual([add.pages[0].lead,add.held],[S.lead,1]);
  // 흠이 걸린 큰 줄(주장이 아닌 이름표)은 계획서의 새 숫자로 고칠 수 있다(설계 검토 2)
  const L=check({head:'문제 인식',lead:'월 매출은 300만 원입니다.',cites:[H,C('lead',1,Q1)]},'승','무엇을 하고 지금까지 얼마나 했나');
  const claim=rd.applyRound([L],{pages:[full(L,{head:'달빛찬방은 월 비용 500만 원을 구독료로 채웁니다.',cites:[C('head',1,Q1),C('lead',1,Q1)]})],left:[]},ctx(['승']),opts);
  assert.deepEqual([claim.pages[0].head,claim.flaws.length,claim.held],['달빛찬방은 월 비용 500만 원을 구독료로 채웁니다.',0,0]);
  // 자금 표에 남길 숫자 칸이 없어 걸렸다. 남길 숫자(구독자 880명)는 계획서의 새 숫자지만 걸린 칸의 고침이라 받는다
  const r0=C('tables.0.r0',3,'조리 시설 위생 인증에 2,000만 원'),r1=C('tables.0.r1',3,'새벽 배송 권역을 넓히는 데 1,800만 원을 씁니다'),goal=C('tables.0.r1',3,'배송 권역을 넓혀 구독자 880명을 채웁니다');
  const F=check({head:HEAD,tables:[{caption:'지원금을 쓸 곳',cols:['우선순위','금액','할 일'],rows:[['첫째','2,000만 원','위생 인증'],['둘째','1,800만 원','배송 권역 넓히기']]}],cites:[H,r0,r1]},'결','누가 하고 어디까지 가나');
  assert.deepEqual(rd.measure([F],opts).map(f=>[f.id,f.at]),[['fund',[0]]]);
  const four={caption:'지원금을 쓸 곳',cols:['우선순위','금액','할 일','남길 숫자'],rows:[['첫째','2,000만 원','위생 인증','급식 납품 자격'],['둘째','1,800만 원','배송 권역 넓히기','구독자 880명']]};
  const ok=rd.applyRound([F],{pages:[full(F,{tables:[four],cites:[H,r0,r1,goal]})],left:[]},ctx(['결']),opts);
  assert.deepEqual([ok.pages[0].tables,ok.flaws.length,ok.held],[[four],0,0]);
  // 규칙 6: 표를 다시 짜면서 두 줄의 금액을 맞바꾼 답. 줄마다 인용이 바뀐 금액을 받쳐 확인은 넘지만 같은 자리의 줄끼리 숫자 차례가 다르다
  const moved={...four,rows:[['첫째','1,800만 원','위생 인증','급식 납품 자격'],['둘째','2,000만 원','배송 권역 넓히기','구독자 880명']]};
  const sw=rd.applyRound([F],{pages:[full(F,{tables:[moved],cites:[H,{...r1,field:'tables.0.r0'},{...r0,field:'tables.0.r1'},goal]})],left:[]},ctx(['결']),opts);
  assert.deepEqual(cp.checkRevise({pages:[full(F,{tables:[moved],cites:[H,{...r1,field:'tables.0.r0'},{...r0,field:'tables.0.r1'},goal]})]},{prev:[F],paragraphs:Q,files:[],said:null,parts:new Set(['결'])}).pages[0].tables,[moved],'확인만으로는 막지 못한다');
  assert.deepEqual([sw.pages[0].tables,sw.flaws.map(f=>f.id),sw.held],[F.tables,['fund'],1]);
  // 지시문도 같은 말을 한다
  const prompt=rd.qaPrompt({flaws:rd.measure([F],opts),pages:[F],body:[],use:'summary'});
  assert.match(prompt,/숫자는 빼거나 끼워 넣기만 한다\. 한 칸 안에서 숫자의 차례를 바꾸거나 다른 숫자로 갈아 끼우지 않는다/);
  assert.match(prompt,/흠이 걸리지 않은 표와 nums, 제목\(title\)은 글자 그대로 둔다/);
  assert.match(prompt,/"rule":"fund"[^}]*"at":\[0\]/);
});
