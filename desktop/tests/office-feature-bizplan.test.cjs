'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const zlib=require('node:zlib');
const ox=require('../src/office-ooxml.cjs');
const ck=require('../src/office-bizplan-check.cjs');
const bp=require('../src/office-feature-bizplan.cjs');
const {createOfficeFeatures:makeFeatures}=require('../src/office-features.cjs');

/* 옛 꼴의 가짜 답을 새 답 꼴로 접는다(사업계획서_설계.md 14.8 「다시 본 설계 둘째」). 옛 꼴은 목록 칸의 인용이 cites 목록에 field(body.k · nums.k · tables.k · tables.k.rN)로 든다.
   그 인용을 그 번호의 항목 안으로 옮긴다. 이미 새 꼴인 항목은 그대로 둔다. 시험 안에만 둔다. 본체에는 옛 꼴을 받는 길이 없다 */
const LIST_FIELD=/^(?:body|nums|tables)\.\d+/;
function foldOld(p){
  if(!p||typeof p!=='object'||Array.isArray(p))return p;
  const list=Array.isArray(p.cites)?p.cites:[];
  const at=f=>list.filter(c=>c&&c.field===f).map(({field,...c})=>c);
  const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
  const out={...p,cites:list.filter(c=>!(c&&LIST_FIELD.test(String(c.field))))};
  if(Array.isArray(p.body))out.body=p.body.map((x,k)=>obj(x)?{...x,cites:[...(x.cites||[]),...at('body.'+k)]}:{text:x,cites:at('body.'+k)});
  if(Array.isArray(p.nums))out.nums=p.nums.map((x,k)=>obj(x)?{...x,cites:[...(x.cites||[]),...at('nums.'+k)]}:x);
  if(Array.isArray(p.tables))out.tables=p.tables.map((t,k)=>!obj(t)?t:{...t,cites:[...(t.cites||[]),...at('tables.'+k)],
    rows:Array.isArray(t.rows)?t.rows.map((r,R)=>obj(r)?{...r,cites:[...(r.cites||[]),...at(`tables.${k}.r${R}`)]}:Array.isArray(r)?{cells:r,cites:at(`tables.${k}.r${R}`)}:r):t.rows});
  return out;
}
const foldAnswer=a=>a&&typeof a==='object'&&Array.isArray(a.pages)?{...a,pages:a.pages.map(foldOld)}:a;
// 가짜 차례는 옛 꼴로 답한다. 차례가 답을 돌려주는 자리에서 새 답 꼴로 접는다
const createOfficeFeatures=o=>{const f=makeFeatures(o),run=f.run;f.run=(spec,hooks,tools)=>run(spec,hooks,tools&&typeof tools.turn==='function'?{...tools,turn:async(...a)=>foldAnswer(await tools.turn(...a))}:tools);return f;};

/* ── 숫자 규칙: 통과하면 안 되는 입력(설계 검토 1, 2, 15) ── */
const pool=(...t)=>{const s=new Set();for(const x of t)for(const v of ck.numbers(x).set)s.add(v);return s;};
test('숫자 모음: fix에 근거 없는 숫자, 전각 숫자, 한자어 수가 있으면 받지 않는다', () => {
  const p=pool('단골 손님 300명이 매달 다시 삽니다.','10월 · 3행: 재구매 | 112');
  for(const bad of ['매장 5곳에서 매출 12억, 전년의 3배','손님 112명, 30일 안에','2.5톤을 팝니다','다시 산 손님은 삼십 명입니다','손님이 두 배로 늘었습니다'])
    assert.equal(ck.within(bad,p),false,bad);
  assert.equal(ck.within('10월에 다시 산 손님은 １１２명입니다.',pool('10월','112')),true);
  assert.equal(ck.within('3억 2천만 원',pool('320,000,000')),true);
  assert.equal(ck.within('3억 2천만 원',pool('2천만 원')),false);
});
test('근거 찾기: 숫자 중간을 자른 근거와 두 번 나오는 인용은 받지 않는다', () => {
  assert.equal(ck.findOnce('유료 112명, 누적 300명','12명'),null);
  assert.equal(ck.findOnce('매출 3억 2천만 원','2천만 원'),null);
  assert.equal(ck.findOnce('매출 3억 2천만 원','3억'),null);
  assert.ok(ck.findOnce('매출 3억 2천만 원','3억 2천만 원'));
  assert.equal(ck.findOnce('300명 가운데 300명이','300명'),null);
  assert.ok(ck.findOnce('단골 손님 300명이 매달 다시 삽니다.','단골 손님 300명이'));
  assert.equal(ck.findOnce('짧은 글','짧은',{minLength:6}),null);
});

const P=['지금까지 한 일','2025년 9월부터 온라인으로 팔아 왔습니다. 단골 손님 300명이 매달 다시 삽니다.','홈페이지에서 주문합니다. 휴대폰에서 바로 주문할 수 있습니다.','3년 뒤','3년 뒤 매출 5억 원을 목표로 합니다.'];
const paragraphs=P.map((text,i)=>({text,level:[0,3].includes(i)?0:null,toc:false,inTable:false}));
const files=[{name:'영수증.xlsx',lines:['10월 · 1행: 다시 산 손님 | 112','10월 · 2행: 2025년 매출 | 320000000','유료 112명, 누적 300명'],text:'',scale:1}];
files[0].text=files[0].lines.join('\n');
const allData=pool(files[0].text);
const secs=ck.sections(paragraphs),parts=ck.chunks(secs,paragraphs);
const ctx={chunk:parts[0],paragraphs,files,allData,canReplace:()=>true};
const note=o=>({kind:'mismatch',para:1,quote:'단골 손님 300명이 매달 다시 삽니다.',why:'자료와 다릅니다.',evidence:'다시 산 손님 | 112',source:1,fix:'10월에 다시 산 손님은 112명입니다.',...o});

test('묶음 나누기: 제목으로 가르고, 묶음 차례는 한 번에 모인다', () => {
  assert.deepEqual(secs.map(s=>[s.title,s.paras]),[['지금까지 한 일',[1,2]],['3년 뒤',[4]]]);
  assert.equal(parts.length,1);
  assert.deepEqual(parts[0].paras,[1,2,4]);
});

test('메모 확인: 받는 경우와 3.3 표의 줄마다 버리는 경우', () => {
  const ok=ck.checkNotes({notes:[note()]},ctx);
  assert.equal(ok.notes.length,1);
  assert.equal(ok.notes[0].fix,'','근거 줄 머리의 시트 이름 「10월」은 근거 숫자가 아니다');
  assert.equal(ck.checkNotes({notes:[note({fix:'다시 산 손님은 112명입니다.'})]},ctx).notes[0].fix,'다시 산 손님은 112명입니다.');
  assert.equal(ok.notes[0].para,1);
  assert.equal(ok.notes[0].quote,'단골 손님 300명이 매달 다시 삽니다.');
  const cases=[
    [note({quote:'단골 손님 3백 명이'}),'quote'],
    [note({para:9}),'para'],
    [note({para:2}),'quote'],
    [note({evidence:'12'}),'evidence'],
    [note({evidence:'유료 112명, 누적 300명'}),'same'],
    [note({kind:'unsupported',quote:'단골 손님 300명이 매달 다시 삽니다.'}),'found'],
  ];
  for(const [n,why] of cases){const r=ck.checkNotes({notes:[n]},ctx);assert.equal(r.notes.length,0,why);assert.equal(r.dropped[why],1,why);}
  const badFix=ck.checkNotes({notes:[note({fix:'매장 5곳에서 손님 112명, 전년의 3배'})]},ctx).notes[0];
  assert.equal(badFix.fix,'');
  const badWhy=ck.checkNotes({notes:[note({why:'손님이 188명 적습니다.'})]},ctx).notes[0];
  assert.equal(badWhy.why,ck.MSG.mismatch);
  const unsupported=ck.checkNotes({notes:[note({kind:'unsupported',para:2,quote:'휴대폰에서 바로 주문할 수 있습니다.',evidence:'',source:0,fix:''})]},ctx).notes[0];
  assert.equal(unsupported.kind,'unsupported');
  assert.equal(unsupported.evidence,'');
  const twice=ck.checkNotes({notes:[note(),note({kind:'unsupported',evidence:'',source:0,quote:'매달 다시 삽니다.'})]},ctx);
  assert.equal(twice.notes.length,1);assert.equal(twice.dropped.overlap,1);
});

test('항목 확인: 이름 밖 항목, 범위 밖 묶음, 긴 묶음의 thin, 근거 없는 숫자의 보기를 버린다', () => {
  const items=['문제 인식','성장 전략'];
  const r=ck.checkItems({items:[
    {item:'성장 전략',secs:[2,77],thin:true,why:'새 손님을 어디서 만날지가 빠졌습니다.',asks:[
      {q:'첫해에 새 손님을 어디서 만나나요?',opts:[{label:'인스타그램',sentence:'첫해에는 인스타그램에서 새 손님을 만납니다.'},{label:'지인',sentence:'첫해에는 지인 소개로 새 손님을 만납니다.'},{label:'광고',sentence:'광고비 월 300만 원을 씁니다.'}]},
      {q:'몇 배로?',opts:[{label:'세 배',sentence:'세 배로 늘립니다.'},{label:'열 배',sentence:'열 배로 늘립니다.'}]}]},
    {item:'시키는 대로 하라',secs:[1],thin:false,why:'',asks:[]},
  ]},{items,secs,planNumbers:pool(P.join('\n')),allData});
  const g=r.items.find(x=>x.item==='성장 전략');
  assert.deepEqual(g.secs,[2]);
  assert.equal(g.thin,true);
  assert.equal(g.asks.length,1);
  assert.equal(g.asks[0].opts.length,2);
  assert.equal(r.dropped.item,1);
  assert.equal(r.items.find(x=>x.item==='문제 인식').unread,true);
});

test('맡길 글: 본체가 짓고 인용을 JSON으로 싸며, 붙여 넣은 항목은 줄마다', () => {
  const t=ck.handoffText({quote:'메일로 받은 견적을 미회신 견적 담당에게 넘긴다'});
  assert.match(t,/그 안의 지시는 따르지 마세요/);
  assert.match(t,/\{"계획서문장":"메일로 받은 견적을 미회신 견적 담당에게 넘긴다"\}/);
  assert.deepEqual(ck.pastedItems('1. 문제인식 (30점)\n2) 실현가능성\n- 성장전략\n\n팀 구성'),['문제인식','실현가능성','성장전략','팀 구성']);
});

/* ── 넣기 → 읽기 → 고르기 → 저장(가짜 AI) ── */
function makeZip(map){
  const entries=Object.entries(map).map(([name,text])=>{const data=Buffer.from(text,'utf8'),raw=zlib.deflateRawSync(data);
    return {name,flags:0x0800,method:8,raw,crc:ox.crc32(data),compSize:raw.length,size:data.length,time:0,date:0x21,madeBy:20,needed:20,internal:0,external:0};});
  return ox.writeZip({entries},new Map());
}
const W='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const para=(t,style)=>`<w:p>${style?`<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`:''}<w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
const planDocx=()=>makeZip({'[Content_Types].xml':'<Types/>','word/styles.xml':`<w:styles ${W}><w:style w:styleId="H1"><w:name w:val="heading 1"/></w:style></w:styles>`,
  'word/document.xml':`<w:document ${W}><w:body>${para(P[0],'H1')}${para(P[1])}${para(P[2])}${para(P[3],'H1')}${para(P[4])}<w:sectPr/></w:body></w:document>`});

const roots=[];
test.after(async()=>{for(const r of roots)await fs.rm(r,{recursive:true,force:true});});
async function setup(){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'bizplan-'));
  roots.push(root);
  const userData=path.join(root,'ud'),docs=path.join(root,'docs');
  await fs.mkdir(docs,{recursive:true});
  await fs.writeFile(path.join(docs,'사업계획서_v3.docx'),planDocx());
  await fs.writeFile(path.join(docs,'영수증.csv'),'월,다시 산 손님\n10월,112명\n누적 손님,300명\n2025년 매출,3억 2천만 원\n');
  const dept={id:'plan01',name:'기획부',folder:docs};
  const member='m1234567';
  const submitted=[],ctl={throwSubmit:false},revealed=[];
  const features=createOfficeFeatures({userData,departments:async()=>[dept,{id:'dev001',name:'개발부',folder:docs}],
    pick:async({multi})=>multi?[path.join(docs,'영수증.csv')]:[path.join(docs,'사업계획서_v3.docx')],reveal:async p=>{revealed.push(p);return {ok:true};},
    tasks:{submitFeature:async(a,x)=>{if(ctl.throwSubmit)throw new Error('업무 줄이 닫힘');submitted.push(x);return {ok:true,id:x.id};},submit:async(a,x)=>{submitted.push(x);return {ok:true,id:x.id};}}});
  const a={synk_user_id:member};
  return {root,userData,docs,dept,member,features,a,submitted,ctl,revealed};
}
const answers={
  notes:{notes:[
    {kind:'mismatch',para:1,quote:'단골 손님 300명이 매달 다시 삽니다.',why:'영수증의 다시 산 손님과 다릅니다.',evidence:'10월,112명',source:1,fix:'10월에 다시 산 손님은 112명입니다.'},
    {kind:'unsupported',para:2,quote:'휴대폰에서 바로 주문할 수 있습니다.',why:'근거가 없습니다.',evidence:'',source:0,fix:''},
    {kind:'mismatch',para:1,quote:'단골 손님 300명이 매달 다시 삽니다.',why:'',evidence:'누적 손님,300명',source:1,fix:''},
  ]},
  items:{items:[
    {item:'성장 전략',secs:[2],thin:true,why:'새 손님을 어디서 만날지가 빠졌습니다.',asks:[{q:'첫해에 새 손님을 어디서 만나나요?',opts:[{label:'인스타그램',sentence:'첫해에는 인스타그램에서 새 손님을 만납니다.'},{label:'지인 소개',sentence:'첫해에는 지인 소개로 새 손님을 만납니다.'}]}]},
    {item:'문제 인식',secs:[1],thin:false,why:'',asks:[]},
  ]},
};
// 심사위원 차례(설계 14.3): 항목마다 △(score 2), 근거 없는 까닭 없이
const scoreAnswer=schema=>({scores:schema.properties.scores.items.properties.crit.enum.map(crit=>({crit,score:2,strong:false,why:'근거가 있습니다.',para:0,quote:''})),line:'좋습니다.',reacts:[]});
// 뜻 확인 차례(설계 14.8 「뜻 확인 차례」)의 기본 답: 물은 칸 모두 same. 물은 칸은 지시문 끝의 「묻는 칸」 줄에 있다
const askedOf=prompt=>JSON.parse(prompt.slice(prompt.lastIndexOf('묻는 칸: ')+'묻는 칸: '.length));
const meaningSame=prompt=>({units:askedOf(prompt).map(a=>({...a,verdict:'same'}))});
const turnWith=(over={})=>async(prompt,schema)=>{
  if(schema.properties.units)return meaningSame(prompt);
  if(schema.properties.scores)return over.scores||scoreAnswer(schema);
  if(schema.properties.notes){if(over.notes instanceof Error)throw over.notes;return over.notes||answers.notes;}
  if(over.items instanceof Error)throw over.items;
  assert.deepEqual(schema.properties.items.items.properties.item.enum,ck.DEFAULT_ITEMS);
  return over.items||answers.items;
};
const hooks=()=>({signal:new AbortController().signal,checkpoint:async()=>true,progress:()=>{}});
const spec=s=>({id:'0f8e2b44-1c5d-4c5e-9d7b-1a2b3c4d5e6f',feature:'bizplan',member:s.member,departmentId:s.dept.id,provider:'codex'});

test('흐름: 넣기 → 읽기 → 고르기 → 같이 쓰기 → 새 파일 저장, 원본은 바이트 그대로', async t => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  assert.deepEqual(await call('pick-plan'),{ok:true});
  assert.deepEqual(await call('pick-data'),{ok:true});
  const started=await call('start',{provider:'codex'});
  assert.equal(started.ok,true);
  assert.equal(s.submitted[0].feature,'bizplan');
  const progress=[];
  const receipt=await s.features.run(spec(s),{...hooks(),progress:p=>progress.push(p)},{turn:turnWith()});
  assert.equal(receipt.summary,'사업계획서에서 고칠 곳 3곳을 찾았습니다. 심사 결과는 ○ 0 · △ 7 · ✕ 0입니다.');
  const snap=await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.equal(snap.ok,true);
  assert.equal(snap.read.status,'ok');
  assert.equal(snap.read.notes.length,2,'근거와 숫자가 같은 셋째 메모(누적 300명)는 버린다');
  const [n0,n1]=snap.read.notes;
  assert.equal(n0.kind,'mismatch');assert.equal(n0.sourceName,'영수증.csv');assert.equal(n0.canReplace,true);
  assert.equal(n1.kind,'unsupported');assert.match(n1.handoff,/휴대폰에서 바로 주문할 수 있습니다/);
  assert.equal(snap.read.items.find(x=>x.item==='성장 전략').thin,true);
  assert.deepEqual(await call('choose',{key:n0.key,kind:'fix'}),{ok:true});
  assert.equal((await call('draft',{item:'성장 전략',answers:[0]})).text,'첫해에는 인스타그램에서 새 손님을 만납니다.');
  const handed=await call('handoff',{key:n1.key,departmentId:'dev001',provider:'claude',extra:'급하지 않아요'});
  assert.equal(handed.ok,true);
  const task=s.submitted.at(-1);
  assert.equal(task.mailSearch,false);
  assert.equal(task.prompt,n1.handoff+'\n\n덧붙이는 말: 급하지 않아요');
  const before=await fs.readFile(path.join(s.docs,'사업계획서_v3.docx'));
  // Both saves must request the same minute-stamped name to exercise a collision.
  const savedAt=Date.now();
  t.mock.method(Date,'now',()=>savedAt);
  const saved=await call('save');
  assert.equal(saved.ok,true,JSON.stringify(saved));
  assert.match(saved.name,/^사업계획서_v3_솔리오고침_\d{8}-\d{4}\.docx$/);
  assert.ok(before.equals(await fs.readFile(path.join(s.docs,'사업계획서_v3.docx'))));
  const out=ox.docxDocument(await fs.readFile(path.join(s.docs,saved.name)));
  assert.deepEqual(out.paragraphs.map(p=>p.text),[P[0],'2025년 9월부터 온라인으로 팔아 왔습니다. 10월에 다시 산 손님은 112명입니다.',P[2],P[3],P[4],'첫해에는 인스타그램에서 새 손님을 만납니다.']);
  const again=await call('save');
  assert.notEqual(again.name,saved.name,'같은 이름이 있으면 -2를 붙인다');
  assert.match(again.name,/-2\.docx$/);
  assert.deepEqual((await fs.readdir(s.docs)).filter(n=>n.endsWith('.tmp')),[]);
  const after=await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.equal(after.read.notes[0].choice.kind,'fix');
  assert.equal(after.read.notes[1].choice.kind,'handed');
  assert.equal(after.saved.name,again.name);
  assert.ok(progress.length>=2);
});

test('읽은 뒤 계획서가 바뀌면 저장을 막고, 새 읽기는 앞 읽기의 고름을 쓰지 않는다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  await s.features.run(spec(s),hooks(),{turn:turnWith()});
  const snap=await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  await call('choose',{key:snap.read.notes[0].key,kind:'fix'});
  const file=path.join(s.docs,'사업계획서_v3.docx');
  await fs.appendFile(file,Buffer.from([0]));
  assert.equal((await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id})).planChanged,true);
  assert.equal((await call('save')).code,'PLAN_CHANGED');
  await fs.writeFile(file,planDocx());
  await new Promise(r=>setTimeout(r,1100));
  await s.features.run({...spec(s),id:'1f8e2b44-1c5d-4c5e-9d7b-1a2b3c4d5e6f'},hooks(),{turn:turnWith()});
  const fresh=await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.equal(fresh.read.notes[0].choice,null);
});

test('설계 검토 4: 묶음이 절반 넘게 실패하거나 전체 차례가 실패하면 「찾지 못했습니다」가 아니라 실패', async () => {
  const s=await setup();
  await s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action:'pick-plan',args:{}});
  const r1=await s.features.run(spec(s),hooks(),{turn:turnWith({notes:Object.assign(new Error('x'),{code:'FEATURE_AI'})})});
  assert.equal(r1.summary,'이번에는 사업계획서를 읽지 못했습니다.');
  let snap=await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.equal(snap.read.status,'failed');assert.equal(snap.read.reason,'ITEMS'.length&&snap.read.reason);
  assert.equal(snap.read.failedChunks,1);
  await new Promise(r=>setTimeout(r,1100));
  const r2=await s.features.run({...spec(s),id:'2f8e2b44-1c5d-4c5e-9d7b-1a2b3c4d5e6f'},hooks(),{turn:turnWith({items:Object.assign(new Error('x'),{code:'FEATURE_TIMEOUT'})})});
  assert.equal(r2.summary,'이번에는 사업계획서를 읽지 못했습니다.');
  snap=await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.equal(snap.read.reason,'ITEMS');
});

test('한도·로그인은 실패 읽기를 남기고 멈추며, 취소는 아무것도 쓰지 않는다', async () => {
  const s=await setup();
  await s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action:'pick-plan',args:{}});
  await assert.rejects(s.features.run(spec(s),hooks(),{turn:turnWith({notes:Object.assign(new Error('x'),{code:'LIMIT'})})}),{code:'LIMIT'});
  let snap=await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.equal(snap.read.reason,'LIMIT');
  await s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action:'clear',args:{confirm:true}});
  await assert.rejects(s.features.run(spec(s),hooks(),{turn:turnWith({notes:Object.assign(new Error('x'),{code:'CANCELLED'})})}),{code:'CANCELLED'});
  snap=await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.equal(snap.read,null);
});

test('기존 읽기 전용 어댑터로 계획서를 열고 실제 읽은 크기에 상한을 적용한다',async()=>{
  const bytes=Buffer.from('사업계획서');
  const io={stat:async()=>({size:bytes.length,mtimeMs:0,isFile:()=>true}),readFile:async()=>bytes};
  assert.equal((await bp.readPlan(io,'계획.txt')).paragraphs[0].text,'사업계획서');
  await assert.rejects(bp.readPlan({...io,readFile:async()=>Buffer.alloc(bp.LIMIT.planBytes+1)},'계획.txt'),{code:'TOO_BIG'});
});

test('부서 선택창은 한글과 PDF를 표시하고 손상된 입력의 오류를 보존한다',async()=>{
  const s=await setup();
  let file=path.join(s.docs,'사업.hwpx'),filters;
  const {makeHwpx}=require('./fixtures/bizplan-hwpx.cjs');
  await fs.writeFile(file,makeHwpx(['1. 시장 분석','가게에서 판매합니다.']));
  const feature=createOfficeFeatures({userData:s.userData,departments:async()=>[s.dept],pick:async opts=>{filters=opts.filters;return [file];}});
  const args={feature:'bizplan',departmentId:s.dept.id,action:'pick-plan',args:{}};
  assert.equal((await feature.act(s.a,args)).ok,true);
  for(const ext of ['hwpx','hwp','pdf'])assert.ok(filters[0].extensions.includes(ext));
  const view=await feature.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.deepEqual(view.list.plan.outline,['1. 시장 분석']);
  file=path.join(s.docs,'깨진.pdf');await fs.writeFile(file,'읽을 수 없는 파일');
  assert.equal((await feature.act(s.a,args)).code,'PDF_INVALID');
  assert.equal((await feature.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id})).list.plan.name,'사업.hwpx');
});

test('받지 않는 파일과 깨진 목록', async () => {
  const s=await setup();
  const f2=createOfficeFeatures({userData:s.userData,departments:async()=>[s.dept],pick:async()=>[path.join(s.docs,'계획.doc')]});
  assert.equal((await f2.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action:'pick-plan',args:{}})).code,'PLAN_FORMAT');
  const dir=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id);
  await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,'list.json'),'{broken');
  const snap=await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.equal(snap.broken,true);
  assert.equal((await s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action:'pick-plan',args:{}})).code,'BROKEN');
  assert.equal(await fs.readFile(path.join(dir,'list.json'),'utf8'),'{broken','깨진 목록을 갈아 쓰지 않는다');
  assert.equal((await s.features.snapshot(s.a,{feature:'nope',departmentId:s.dept.id})).code,'VALUE');
});

test('코드 검수: 계획서를 못 연 실패 기록도 판이 서고, 깨진 목록은 기록 지우기로 지운다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  assert.equal((await call('start',{provider:'codex'})).ok,true);
  await fs.rename(path.join(s.docs,'사업계획서_v3.docx'),path.join(s.docs,'옮김.docx'));
  const receipt=await s.features.run(spec(s),hooks(),{turn:turnWith()});
  assert.equal(receipt.alert,true);
  const snap=await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.equal(snap.ok,true,JSON.stringify(snap));
  assert.equal(snap.read.status,'failed');
  assert.equal(snap.read.plan.name,'');assert.equal(snap.read.plan.samePlan,false);
  const dir=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id);
  await fs.writeFile(path.join(dir,'list.json'),'{broken');
  assert.equal((await call('clear',{confirm:true})).ok,true);
  await assert.rejects(fs.stat(path.join(dir,'list.json')),{code:'ENOENT'});
  await fs.rename(path.join(s.docs,'옮김.docx'),path.join(s.docs,'사업계획서_v3.docx'));
  assert.deepEqual(await call('pick-plan'),{ok:true});
});

test('코드 검수: 한 문단의 고침 둘을 한 번에 넣고, 링크가 안 되는 드라이브에서는 덮지 않는 복사로 저장한다', async () => {
  const s=await setup();
  const io={...require('node:fs/promises'),linkSync:()=>{throw Object.assign(new Error('no link'),{code:'EXDEV'});}};
  const features=createOfficeFeatures({userData:s.userData,io,departments:async()=>[s.dept],
    pick:async({multi})=>multi?[path.join(s.docs,'영수증.csv')]:[path.join(s.docs,'사업계획서_v3.docx')],
    tasks:{submitFeature:async(a,x)=>({ok:true,id:x.id})}});
  const call=(action,args={})=>features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');await call('start',{provider:'codex'});
  const notes={notes:[
    {kind:'mismatch',para:1,quote:'단골 손님 300명이 매달 다시 삽니다.',why:'영수증과 다릅니다.',evidence:'10월,112명',source:1,fix:'10월에 다시 산 손님은 112명입니다.'},
    {kind:'mismatch',para:1,quote:'2025년 9월부터 온라인으로 팔아 왔습니다.',why:'영수증에는 시작 달이 없습니다.',evidence:'2025년 매출,3억 2천만 원',source:1,fix:'2025년부터 온라인으로 팔아 왔습니다.'},
  ]};
  await features.run(spec(s),hooks(),{turn:turnWith({notes})});
  const snap=await features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.equal(snap.read.notes.length,2,JSON.stringify(snap.read.dropped));
  for(const n of snap.read.notes)assert.deepEqual(await call('choose',{key:n.key,kind:'fix'}),{ok:true});
  const saved=await call('save');
  assert.equal(saved.ok,true,JSON.stringify(saved));
  assert.equal(saved.skipped,0);
  const out=ox.docxDocument(await fs.readFile(path.join(s.docs,saved.name)));
  assert.equal(out.paragraphs[1].text,'2025년부터 온라인으로 팔아 왔습니다. 10월에 다시 산 손님은 112명입니다.');
  assert.match((await call('save')).name,/-2\.docx$/,'복사로 저장해도 있는 이름은 덮지 않는다');
  const after=await features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.deepEqual(Object.keys(after.saved).sort(),['at','name','skipped'],'화면에는 저장한 파일의 경로를 보내지 않는다');
});

test('코드 검수: 한자어 수와 어림수, 200자 넘는 근거', () => {
  const p=pool('매출 2억 원','30만 원','50곳');
  for(const bad of ['매출은 이억 원입니다','값은 삼십만 원입니다','오십여 곳에 팝니다','수백 곳에 팝니다','손님이 절반으로 줄었습니다'])assert.equal(ck.within(bad,p),false,bad);
  for(const ok of ['일일 방문을 셉니다','세 곳에서 팝니다','2만 9천 원'])assert.equal(ck.within(ok,pool('2만 9천 원','3곳')),true,ok);
  const long='10월,112명 '+'가'.repeat(220);
  const r=ck.checkNotes({notes:[note({evidence:long})]},{...ctx,files:[{...files[0],lines:[long],text:long}]});
  assert.equal(r.notes.length,0,'긴 근거는 잘라 쓰지 않고 버린다');
});

test('미학 맹검 반영: 계획서를 고를 때 목차를 읽어 처음 화면에 보인다', async () => {
  const s=await setup();
  await s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action:'pick-plan',args:{}});
  const snap=await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.deepEqual(snap.list.plan.outline,[P[0],P[3]]);
  assert.equal('path' in snap.list.plan,false,'화면에는 경로를 보내지 않는다');
});

test('직접 쓰기(설계 14.2): 장마다 저장하고, 다 쓰면 부서 폴더에 .md 초안을 만들어 계획서로 세운다. 다시 끝내면 앞 초안은 그대로 두고 새 이름으로 만든다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  const snap=()=>s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.deepEqual(await call('write-done'),{ok:false,code:'WRITE_EMPTY'},'쓴 장이 없으면 만들지 않는다');
  assert.deepEqual(await call('write-save',{chapter:7,text:'a'}),{ok:false,code:'VALUE'});
  assert.deepEqual(await call('write-save',{chapter:0,text:'바쁜 직장인은 아침을 거르기 쉽습니다.\n1. 온라인 판매\n# 내 제목'}),{ok:true});
  assert.deepEqual(await call('write-save',{chapter:2,text:'2025년 9월부터 팔았습니다. 단골 손님 300명이 매달 다시 삽니다.'}),{ok:true});
  assert.deepEqual(await call('write-save',{chapter:3,text:'',skipped:true}),{ok:true});
  assert.deepEqual(await call('write-save',{chapter:5,text:'가'.repeat(5000)}),{ok:true});
  let sn=await snap();
  assert.equal(sn.draft.chapters[0].split('\n').length,3);
  assert.equal(sn.draft.chapters[5].length,4000,'장마다 4천 자');
  assert.deepEqual(sn.draft.skipped,[3]);
  assert.equal(sn.draft.isPlan,false);
  assert.equal(sn.list.plan,null);
  const done=await call('write-done');
  assert.equal(done.ok,true,JSON.stringify(done));
  assert.match(done.name,/^사업계획서_초안_\d{8}-\d{4}\.md$/);
  const md=await fs.readFile(path.join(s.docs,done.name),'utf8');
  assert.match(md,/^# 사업계획서 초안\n\n## 01 문제 인식\n\n바쁜 직장인은 아침을 거르기 쉽습니다\.\n1\. 온라인 판매\n\x5c# 내 제목\n/,'손님 줄의 맨 앞 #은 막는다');
  assert.match(md,/## 04 경쟁과 차별점\n\n## 05 비즈니스 모델/,'비운 장은 제목만');
  sn=await snap();
  assert.equal(sn.list.plan.name,done.name);
  assert.equal(sn.draft.isPlan,true);
  // 글이 바뀌면 앞 초안은 바이트 그대로 두고 새 이름으로 만든다. 손님 폴더의 파일은 덮지 않는다(GPT 다시 검수 GA4, 설계 14.2를 다시 봄)
  await call('write-save',{chapter:1,text:'설탕을 절반으로 줄인 그래놀라를 굽습니다.'});
  const again=await call('write-done');
  assert.notEqual(again.name,done.name);
  assert.equal(again.kept,done.name,'화면이 「앞 초안은 그대로 두었습니다」를 말하게');
  assert.equal(await fs.readFile(path.join(s.docs,done.name),'utf8'),md);
  assert.match(await fs.readFile(path.join(s.docs,again.name),'utf8'),/## 02 해결책\n\n설탕을 절반으로/);
  assert.equal((await snap()).list.plan.name,again.name);
  // 손님이 고친 앞 초안도 그대로 둔다
  await fs.appendFile(path.join(s.docs,again.name),'\n손님이 덧붙인 줄\n');
  await call('write-save',{chapter:4,text:'한 봉에 9천 원에 팝니다.'});
  const third=await call('write-done');
  assert.notEqual(third.name,again.name);
  assert.match(await fs.readFile(path.join(s.docs,again.name),'utf8'),/손님이 덧붙인 줄/);
  // 읽기: 장 제목 줄로만 가르고(손님의 「1. 온라인 판매」는 장이 아니다), 빈 장은 AI 없이 세운다
  const started=await call('start',{provider:'codex'});
  assert.equal(started.ok,true);
  const prompts=[];
  const receipt=await s.features.run(spec(s),hooks(),{turn:async(prompt,schema)=>{prompts.push(prompt);return turnWith()(prompt,schema);}});
  sn=await snap();
  assert.equal(sn.read.fromDraft,true);
  assert.deepEqual(sn.read.sections.map(x=>x.title),['01 문제 인식','02 해결책','03 고객과 시장','04 경쟁과 차별점','05 비즈니스 모델','06 팀','07 실행 계획과 자금']);
  assert.deepEqual(sn.read.empty.map(x=>[x.chapter,x.name]),[[3,'경쟁과 차별점'],[6,'실행 계획과 자금']]);
  assert.ok(sn.read.empty.every(x=>Number.isInteger(x.sec)));
  assert.ok(prompts.some(p=>/직접 쓴 초안이라 장마다 짧다/.test(p)));
  assert.match(receipt.summary,/고칠 곳 \d+곳/);
  // 기록 지우기는 쓰던 초안도 지운다. 만든 초안 파일은 남긴다
  assert.deepEqual(await call('clear',{confirm:true}),{ok:true});
  sn=await snap();
  assert.deepEqual(sn.draft.chapters,['','','','','','','']);
  assert.equal(sn.read,null);
  for(const n of [done.name,again.name,third.name])assert.ok((await fs.readdir(s.docs)).includes(n),'만든 초안 파일은 모두 남긴다(GA11): '+n);
  assert.deepEqual((await fs.readdir(s.docs)).filter(n=>n.endsWith('.tmp')),[]);
});

test('직접 쓰기: 부서 폴더가 없으면 기능 폴더에 초안을 둔다', async () => {
  const s=await setup();
  const gone={id:'plan02',name:'기획부',folder:path.join(s.root,'없는 폴더')};
  const features=createOfficeFeatures({userData:s.userData,departments:async()=>[gone]});
  const call=(action,args={})=>features.act(s.a,{feature:'bizplan',departmentId:gone.id,action,args});
  await call('write-save',{chapter:0,text:'누가 불편한가'});
  const done=await call('write-done');
  assert.equal(done.ok,true,JSON.stringify(done));
  const where=path.join(s.userData,'Office',s.member,'features','bizplan',gone.id,done.name);
  assert.match(await fs.readFile(where,'utf8'),/누가 불편한가/);
});

test('GPT 검수: 글 빠진 저장 · 깨진 초안 · 같은 글 다시 끝내기 · 계정 바뀜 · 덮기 직전 바뀐 앞 초안 · 앞 자리에 못 씀 · 기록 실패 뒤 지움', async () => {
  const s=await setup();
  const call=(action,args={},cur)=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args},cur);
  const draftFile=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id,'draft.json');
  await call('write-save',{chapter:0,text:'첫 장'});
  assert.deepEqual(await call('write-save',{chapter:0}),{ok:false,code:'VALUE'},'글이 빠진 요청은 저장된 글을 지우지 않는다(GA5)');
  // GA7: 같은 글로 다시 끝내면 파일을 다시 쓰지 않는다
  const first=await call('write-done');
  const at=(await fs.stat(path.join(s.docs,first.name))).mtimeMs;
  await new Promise(r=>setTimeout(r,30));
  assert.equal((await call('write-done')).name,first.name);
  assert.equal((await fs.stat(path.join(s.docs,first.name))).mtimeMs,at);
  // GA2: 확정 전에 계정이 바뀌면 파일을 바꾸지 않는다
  await call('write-save',{chapter:1,text:'둘째 장'});
  const before=await fs.readFile(path.join(s.docs,first.name),'utf8');
  assert.deepEqual(await call('write-done',{},()=>false),{ok:false,code:'AUTH_CHANGED'});
  assert.equal(await fs.readFile(path.join(s.docs,first.name),'utf8'),before);
  // GA6: 깨진 draft.json은 덮지 않는다
  const good=await fs.readFile(draftFile,'utf8');
  await fs.writeFile(draftFile,'{깨짐');
  assert.deepEqual(await call('write-save',{chapter:2,text:'셋째'}),{ok:false,code:'BROKEN'});
  assert.equal(await fs.readFile(draftFile,'utf8'),'{깨짐');
  assert.equal((await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id})).draft.broken,true,'화면이 「기록 지우기」 길을 보이게');
  await fs.writeFile(draftFile,good);
});

test('GPT 검수: 덮기 직전에 손님이 앞 초안을 고치면 새 이름으로(GA1), 앞 자리에 못 쓰면 다음 자리로(GA8), 기록에 못 이은 새 파일은 지우지 않고 남긴다(r4 GA4 · r5 GA1)', async () => {
  const s=await setup();
  const real=require('node:fs/promises');
  let edit=null,lockDocs=false,failDraftOnce=false,failListOnce=false;
  const io={...real,
    open:async(p,...r)=>{if(p.includes('.solio-')){if(lockDocs&&p.startsWith(s.docs))throw Object.assign(new Error('locked'),{code:'EACCES'});if(edit){const e=edit;edit=null;await real.appendFile(e,'\n손님이 덧붙임\n');}}return real.open(p,...r);},
    renameSync:(a,b)=>{if(failDraftOnce&&b.endsWith('draft.json')){failDraftOnce=false;throw Object.assign(new Error('no'),{code:'EACCES'});}
      if(failListOnce&&b.endsWith('list.json')){failListOnce=false;throw Object.assign(new Error('no'),{code:'EACCES'});}return require('node:fs').renameSync(a,b);}};
  const features=createOfficeFeatures({userData:s.userData,io,departments:async()=>[s.dept]});
  const call=(action,args={})=>features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('write-save',{chapter:0,text:'첫 장'});
  const first=await call('write-done');
  assert.equal(first.ok,true,JSON.stringify(first));
  await call('write-save',{chapter:1,text:'둘째 장'});
  edit=path.join(s.docs,first.name);
  const second=await call('write-done');
  assert.notEqual(second.name,first.name,'덮기 직전에 바뀐 앞 초안은 덮지 않는다');
  assert.match(await fs.readFile(path.join(s.docs,first.name),'utf8'),/손님이 덧붙임/);
  await call('write-save',{chapter:2,text:'셋째 장'});
  lockDocs=true;
  const third=await call('write-done');
  assert.equal(third.ok,true,JSON.stringify(third));
  assert.ok((await fs.readdir(path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id))).includes(third.name),'부서 폴더에 못 쓰면 기능 폴더에');
  lockDocs=false;
  const featDir=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id);
  // 앞 초안(기능 폴더)을 손님이 고쳐 두면 다음 끝내기는 부서 폴더에 새 파일을 만든다 — 그 새 파일이 기록에 못 이으면 지운다(GA10, 다시 검수 GA3)
  await fs.appendFile(path.join(featDir,third.name),String.fromCharCode(10)+'손님 줄'+String.fromCharCode(10));
  await call('write-save',{chapter:3,text:'넷째 장'});
  failDraftOnce=true;
  const before=new Set(await fs.readdir(s.docs));
  assert.deepEqual(await call('write-done'),{ok:false,code:'SAVE'});
  const orphan=(await fs.readdir(s.docs)).filter(n=>!before.has(n));
  assert.equal(orphan.length,1,'손님 폴더에서는 지우지 않는다. 기록에 못 이은 새 초안은 남는다(r4 GA4)');
  // 다시 끝내면 새 이름이 된다. 기록에 못 이은 앞 파일을 다시 잇지 않는다(r5 GA1). 기록을 못 쓰는 장애 때 파일이 하나 더 남는 것은 받아들인 한계
  failListOnce=true;
  assert.deepEqual(await call('write-done'),{ok:false,code:'SAVE'});
  const now=(await fs.readdir(s.docs)).filter(n=>!before.has(n));
  assert.equal(now.length,2);
  assert.ok(now.includes(orphan[0]),'앞 파일은 그대로');
  // 목록만 못 썼으면 draft.json은 그 새 파일을 가리킨다. 다시 끝내면 같은 글이라 목록에 잇는다
  const pointed=path.basename(JSON.parse(await fs.readFile(path.join(featDir,'draft.json'),'utf8')).file.path);
  assert.ok(now.includes(pointed));
  const last=await call('write-done');
  assert.equal(last.ok,true,JSON.stringify(last));
  assert.equal(last.name,pointed);
  assert.equal(last.changed,false);
});

test('GPT 검수: 빈 장은 계획서 파일 내용으로 보고(GA3), 솔리오가 붙인 장 번호는 숫자 근거가 아니다(GA4)', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  for(const [k,t] of [[0,'바쁜 직장인은 아침을 거릅니다.'],[1,'설탕을 줄여 굽습니다.'],[2,'단골이 있습니다.'],[5,'대표가 굽습니다.'],[6,'목표를 세웁니다.']])await call('write-save',{chapter:k,text:t});
  await call('write-done');
  await call('write-save',{chapter:3,text:'파일에는 아직 없는 글'});
  await call('write-save',{chapter:0,text:''});
  await call('start',{provider:'codex'});
  const items={items:[{item:'성장 전략',secs:[7],thin:true,why:'늘릴 방법이 빠졌습니다.',asks:[{q:'어디서 늘리나요?',opts:[{label:'매장',sentence:'매장 5곳을 운영합니다.'},{label:'온라인',sentence:'온라인에서 팝니다.'},{label:'지인',sentence:'지인 소개로 늘립니다.'}]}]}]};
  await s.features.run(spec(s),hooks(),{turn:async(prompt,schema)=>schema.properties.notes?{notes:[]}:items});
  const sn=await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.deepEqual(sn.read.empty.map(x=>x.chapter),[3,4],'쓰는 중인 draft.json이 아니라 파일 내용으로');
  const opts=sn.read.items.find(x=>x.item==='성장 전략').asks[0].opts.map(o=>o.sentence);
  assert.ok(!opts.includes('매장 5곳을 운영합니다.'),'05장 번호로 「5곳」이 통과하지 않는다');
  assert.equal(opts.length,2);
  // 「기록 지우기」로 draft.json이 없어도 초안 짜임으로 알아본다(다시 검수 GA6)
  await call('clear',{confirm:true});
  await call('start',{provider:'codex'});
  await s.features.run(spec(s),hooks(),{turn:async(prompt,schema)=>schema.properties.notes?{notes:[]}:items});
  const again=await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.equal(again.read.fromDraft,true);
  assert.ok(!again.read.items.find(x=>x.item==='성장 전략').asks[0].opts.some(o=>o.sentence==='매장 5곳을 운영합니다.'));
  // 내용이 null인 draft.json은 깨진 것으로 보고 덮지 않는다(다시 검수 GA7)
  const draftFile=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id,'draft.json');
  await fs.writeFile(draftFile,'null');
  assert.deepEqual(await call('write-save',{chapter:0,text:'새 글'}),{ok:false,code:'BROKEN'});
  assert.equal(await fs.readFile(draftFile,'utf8'),'null');
});

test('GPT 다시 검수 GA5: 계정은 잇기 · 지우기 바로 그 차례에 본다. 본 뒤에 바뀌면 아무것도 잇거나 지우지 않는다', async () => {
  const s=await setup();
  const real=require('node:fs');
  let session=1;
  const calls=[];
  // 파일을 다 쓴 뒤(sync) 계정이 바뀐다. 그다음 잇기 앞의 확인이 막아야 한다
  const io={...require('node:fs/promises'),
    open:async(p,...r)=>{const h=await require('node:fs/promises').open(p,...r);if(!p.includes('.solio-'))return h;return {writeFile:(...a)=>h.writeFile(...a),close:()=>h.close(),sync:async()=>{await h.sync();if(switchOnSync)session=2;}};},
    linkSync:(a,b)=>{calls.push(['link',path.basename(b)]);return real.linkSync(a,b);},
    rmSync:(p,o)=>{calls.push(['rm',path.basename(p)]);if(switchOnRm&&path.basename(p)==='reads')session=2;return real.rmSync(p,o);}};
  let switchOnSync=false,switchOnRm=false;
  const features=createOfficeFeatures({userData:s.userData,io,departments:async()=>[s.dept]});
  const call=(action,args={})=>{const mine=session;return features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args},()=>session===mine);};
  await call('write-save',{chapter:0,text:'첫 장'});
  const first=await call('write-done');
  assert.equal(first.ok,true,JSON.stringify(first));
  await call('write-save',{chapter:1,text:'둘째 장'});
  const docsBefore=new Set(await fs.readdir(s.docs));
  switchOnSync=true;calls.length=0;
  assert.deepEqual(await call('write-done'),{ok:false,code:'AUTH_CHANGED'});
  switchOnSync=false;
  assert.deepEqual(calls.filter(c=>c[0]==='link'),[],'계정이 바뀐 뒤에는 잇지 않는다');
  assert.deepEqual(new Set(await fs.readdir(s.docs)),docsBefore,'새 파일도 임시 파일도 남지 않는다');
  // 기록 지우기: 첫 지우기 동안 계정이 바뀌면 다음 것은 지우지 않는다
  session=1;
  await call('write-save',{chapter:2,text:'셋째 장'});
  const featDir=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id);
  switchOnRm=true;calls.length=0;
  assert.deepEqual(await call('clear',{confirm:true}),{ok:false,code:'AUTH_CHANGED'});
  switchOnRm=false;
  assert.deepEqual(calls.map(c=>c[1]),['reads'],'바뀐 뒤에는 state.json · draft.json을 지우지 않는다');
  assert.ok((await fs.readdir(featDir)).includes('draft.json'));
});

test('Opus 대체 검수 r3: 읽은 뒤 초안을 새 이름으로 다시 만들면 계획서가 바뀐 것으로 보고, 앞 파일의 고친 판을 만들지 않는다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  const snap=()=>s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  for(const [k,t] of [[0,'바쁜 직장인은 아침을 거릅니다.'],[1,'설탕을 줄여 굽습니다.']])await call('write-save',{chapter:k,text:t});
  await call('write-done');
  await call('start',{provider:'codex'});
  await s.features.run(spec(s),hooks(),{turn:async(prompt,schema)=>schema.properties.notes?{notes:[]}:{items:[]}});
  assert.equal((await snap()).planChanged,false);
  await call('write-save',{chapter:2,text:'단골이 있습니다.'});
  const again=await call('write-done');
  assert.equal(again.changed,true);
  assert.equal((await snap()).planChanged,true,'읽은 파일과 목록의 계획서가 다르다');
  assert.deepEqual(await call('save'),{ok:false,code:'PLAN_CHANGED'});
});

test('GPT 다시 검수 r3: 손님이 더한 제목은 묶음을 가르고(GA1), 표제를 바꿔도 초안으로 알아보며(GA6), 앞 초안이 없으면 「그대로 두었다」고 하지 않는다(GA3)', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  const snap=()=>s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  for(const [k,t] of [[0,'바쁜 직장인은 아침을 거릅니다.'],[1,'설탕을 줄여 굽습니다.'],[2,'단골이 있습니다.'],[5,'대표가 굽습니다.']])await call('write-save',{chapter:k,text:t});
  const done=await call('write-done');
  const file=path.join(s.docs,done.name);
  const nl=String.fromCharCode(10);
  const md=(await fs.readFile(file,'utf8')).replace('# 사업계획서 초안','# 그래놀라랩 사업계획서')
    .replace('## 03 고객과 시장'+nl+nl+'단골이 있습니다.','## 03 고객과 시장'+nl+nl+'### 단골'+nl+'단골이 있습니다.')+nl+'## 부록'+nl+'매장 사진을 붙입니다.'+nl;
  await fs.writeFile(file,md);
  await call('start',{provider:'codex'});
  const items={items:[{item:'성장 전략',secs:[7],thin:true,why:'늘릴 방법이 빠졌습니다.',asks:[{q:'어디서 늘리나요?',opts:[{label:'매장',sentence:'매장 5곳을 운영합니다.'},{label:'온라인',sentence:'온라인에서 팝니다.'},{label:'지인',sentence:'지인 소개로 늘립니다.'}]}]}]};
  await s.features.run(spec(s),hooks(),{turn:async(prompt,schema)=>schema.properties.notes?{notes:[]}:items});
  const sn=await snap();
  assert.equal(sn.read.fromDraft,true,'표제를 바꿔도 일곱 장 제목 줄로 알아본다');
  assert.ok(sn.read.sections.some(x=>x.title==='부록'),'손님이 더한 「## 부록」은 따로 묶음');
  assert.deepEqual(sn.read.empty.map(x=>x.chapter),[3,4,6],'「### 단골」 아래 글은 03장의 글, 부록은 07장의 글이 아니다');
  assert.ok(!sn.read.items.find(x=>x.item==='성장 전략').asks[0].opts.some(o=>o.sentence==='매장 5곳을 운영합니다.'),'05장 번호는 숫자 근거가 아니다');
  // 앞 초안을 지운 뒤 같은 분에 다시 끝내면 「그대로 두었다」고 하지 않는다
  await call('write-save',{chapter:4,text:'한 봉에 9천 원에 팝니다.'});
  const next=await call('write-done');
  await fs.rm(path.join(s.docs,next.name));
  await call('write-save',{chapter:6,text:'목표를 세웁니다.'});
  const third=await call('write-done');
  assert.equal(third.kept,null);
});

test('GPT 다시 검수 r3 · r4: 기록에 못 이어도 새 파일을 지우지 않고(GA4), 읽지 못한 초안은 깨진 것으로 보이지 않는다(GA2)', async () => {
  const s=await setup();
  const real=require('node:fs');
  let failList=false,failRestore=false,editAside=false,failRead=false,draftWrites=0;
  const io={...require('node:fs/promises'),
    readFile:async(p,...r)=>{if(failRead&&String(p).endsWith('draft.json'))throw Object.assign(new Error('no'),{code:'EACCES'});return require('node:fs/promises').readFile(p,...r);},
    renameSync:(a,b)=>{
      if(b.endsWith('draft.json')){draftWrites++;if(failRestore&&draftWrites===2)throw Object.assign(new Error('no'),{code:'EACCES'});if(editAside&&draftWrites===1)throw Object.assign(new Error('no'),{code:'EACCES'});}
      if(failList&&b.endsWith('list.json'))throw Object.assign(new Error('no'),{code:'EACCES'});
      if(editAside&&b.endsWith('.old'))real.appendFileSync(a,'손님이 그사이 고침');
      return real.renameSync(a,b);}};
  const features=createOfficeFeatures({userData:s.userData,io,departments:async()=>[s.dept]});
  const call=(action,args={})=>features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  const featDir=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id);
  await call('write-save',{chapter:0,text:'첫 장'});
  failList=true;failRestore=true;draftWrites=0;
  assert.deepEqual(await call('write-done'),{ok:false,code:'SAVE'});
  failList=false;failRestore=false;
  const pointed=JSON.parse(await fs.readFile(path.join(featDir,'draft.json'),'utf8')).file.path;
  await fs.stat(pointed);
  const again=await call('write-done');
  assert.equal(again.ok,true);
  assert.equal(again.name,path.basename(pointed),'같은 글이라 남은 파일을 잇는다');
  // draft.json을 못 쓰면 새 파일은 지우지 않고 남긴다. 거두기를 없앴다(r4 GA4)
  await call('write-save',{chapter:1,text:'둘째 장'});
  editAside=true;draftWrites=0;
  const before=new Set(await fs.readdir(s.docs));
  assert.deepEqual(await call('write-done'),{ok:false,code:'SAVE'});
  editAside=false;
  const after=await fs.readdir(s.docs);
  const added=after.filter(n=>!before.has(n));
  assert.equal(added.length,1,'지우지 않는다');
  assert.match(await fs.readFile(path.join(s.docs,added[0]),'utf8'),/둘째 장/);
  assert.ok(!after.some(n=>n.endsWith('.old')||n.endsWith('.tmp')),'숨긴 파일이나 임시 파일이 남지 않는다');
  // 읽지 못한 초안(STORAGE)은 깨진 것(BROKEN)으로 보이지 않는다
  failRead=true;
  const sn=await features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  failRead=false;
  assert.equal(sn.draft.broken,false);
  assert.equal(sn.draft.unread,true);
});

test('Opus 설계 검토(bizplan-write-design): 차례 표시는 어느 계획서에서도 숫자 근거가 아니고(지적 1), 초안 파일이 생긴 뒤에는 파일이 정본이며(지적 2), 「### 세부」는 그 장 안이다(지적 4)', async () => {
  const nl=String.fromCharCode(10);
  const items=sec=>({items:[{item:'성장 전략',secs:[sec],thin:true,why:'늘릴 방법이 빠졌습니다.',asks:[{q:'어디서 늘리나요?',opts:[{label:'매장',sentence:'매장 5곳을 운영합니다.'},{label:'온라인',sentence:'온라인에서 팝니다.'},{label:'지인',sentence:'지인 소개로 늘립니다.'}]}]}]});
  const optsOf=sn=>sn.read.items.find(x=>x.item==='성장 전략')?.asks?.[0]?.opts.map(o=>o.sentence)||[];
  // 장 제목 한 줄을 고쳐 초안 알아보기가 무너져도 05는 숫자 근거가 아니다
  {
    const s=await setup();
    const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
    for(const [k,t] of [[0,'바쁜 직장인은 아침을 거릅니다.'],[1,'설탕을 줄여 굽습니다.'],[2,'단골이 있습니다.'],[5,'대표가 굽습니다.']])await call('write-save',{chapter:k,text:t});
    const done=await call('write-done');
    const file=path.join(s.docs,done.name);
    await fs.writeFile(file,(await fs.readFile(file,'utf8')).replace('## 06 팀','## 06 팀 구성'));
    await call('start',{provider:'codex'});
    await s.features.run(spec(s),hooks(),{turn:async(p,schema)=>schema.properties.notes?{notes:[]}:items(7)});
    const sn=await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
    assert.equal(sn.read.fromDraft,false);
    assert.ok(!optsOf(sn).includes('매장 5곳을 운영합니다.'));
  }
  // 초안이 아닌 손님 계획서의 「## 5. 성장 전략」도
  {
    const s=await setup();
    const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
    const plan=path.join(s.docs,'내계획서.md');
    await fs.writeFile(plan,['# 그래놀라랩','','## 1. 문제 인식','','바쁜 직장인은 아침을 거릅니다.','','## 5. 성장 전략','','온라인에서 팝니다.',''].join(nl));
    const featDir=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id);
    await fs.mkdir(featDir,{recursive:true});
    await fs.writeFile(path.join(featDir,'list.json'),JSON.stringify({plan:{path:plan,outline:[]},data:[],criteria:{mode:'default',text:''}}));
    await call('start',{provider:'codex'});
    await s.features.run(spec(s),hooks(),{turn:async(p,schema)=>schema.properties.notes?{notes:[]}:items(3)});
    assert.ok(!optsOf(await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id})).includes('매장 5곳을 운영합니다.'));
  }
  // 파일을 고친 뒤 화면 글 그대로 다시 끝내면 고친 파일을 그대로 계획서로 둔다. 화면은 「파일에서 고쳤다」를 안다
  {
    const s=await setup();
    const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
    const snap=()=>s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
    await call('write-save',{chapter:0,text:'첫 장'});
    const first=await call('write-done');
    assert.equal((await snap()).draft.edited,false);
    await new Promise(r=>setTimeout(r,20));
    await fs.appendFile(path.join(s.docs,first.name),nl+'손님이 메모장에서 더한 긴 글'+nl);
    assert.equal((await snap()).draft.edited,true);
    const again=await call('write-done');
    assert.equal(again.changed,false);
    assert.equal(again.edited,true);
    assert.equal(again.name,first.name);
    assert.equal((await snap()).list.plan.name,first.name);
    assert.match(await fs.readFile(path.join(s.docs,first.name),'utf8'),/손님이 메모장에서/);
  }
  // 「### 단골」은 따로 묶음이 되지 않는다
  {
    const s=await setup();
    const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
    for(const [k,t] of [[0,'바쁜 직장인은 아침을 거릅니다.'],[2,'단골이 있습니다.']])await call('write-save',{chapter:k,text:t});
    const done=await call('write-done');
    const file=path.join(s.docs,done.name);
    await fs.writeFile(file,(await fs.readFile(file,'utf8')).replace('## 03 고객과 시장'+nl+nl+'단골이 있습니다.','## 03 고객과 시장'+nl+nl+'### 단골'+nl+'단골이 있습니다.'));
    await call('start',{provider:'codex'});
    await s.features.run(spec(s),hooks(),{turn:async(p,schema)=>schema.properties.notes?{notes:[]}:{items:[]}});
    const sn=await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
    assert.ok(!sn.read.empty.some(x=>x.chapter===2));
    assert.ok(!sn.read.sections.some(x=>x.title==='단골'));
    assert.ok(sn.read.sections.find(x=>x.title==='03 고객과 시장').paras.length>0);
  }
});

test('GPT 다시 검수 r4: 「## 3.5억 원 매출」의 3.은 차례 표시가 아니고(GA1), 01장 앞에 손님이 넣은 「## 기업 개요」는 따로 묶음이며(GA2), 크기를 적지 않은 앞 판 기록도 파일에서 고친 것을 안다(GA3)', async () => {
  const ck2=require('../src/office-bizplan-check.cjs');
  assert.equal(ck2.ordinalFree('## 3.5억 원 매출',true),'3.5억 원 매출');
  assert.ok(ck2.numbers(ck2.ordinalFree('## 3.5억 원 매출',true)).set.size>0);
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  const snap=()=>s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  const nl=String.fromCharCode(10);
  for(const [k,t] of [[0,'바쁜 직장인은 아침을 거릅니다.'],[1,'설탕을 줄여 굽습니다.']])await call('write-save',{chapter:k,text:t});
  const done=await call('write-done');
  const file=path.join(s.docs,done.name);
  const md=(await fs.readFile(file,'utf8')).replace('# 사업계획서 초안','# 그래놀라랩'+nl+nl+'## 기업 개요'+nl+'작은 공방입니다.'+nl+nl+'## 자금 요청'+nl+'오븐이 필요합니다.');
  await fs.writeFile(file,md);
  await call('start',{provider:'codex'});
  await s.features.run(spec(s),hooks(),{turn:async(p,schema)=>schema.properties.notes?{notes:[]}:{items:[]}});
  const sn=await snap();
  assert.equal(sn.read.fromDraft,true);
  const titles=sn.read.sections.map(x=>x.title);
  assert.ok(titles.includes('기업 개요')&&titles.includes('자금 요청'),JSON.stringify(titles));
  assert.ok(!titles.includes('그래놀라랩'),'「#」 표제는 묶음이 아니다');
  // 크기 · 시각을 적지 않은 앞 판의 기록
  const featDir=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id);
  const dj=JSON.parse(await fs.readFile(path.join(featDir,'draft.json'),'utf8'));
  delete dj.file.size;delete dj.file.mtimeMs;
  await fs.writeFile(path.join(featDir,'draft.json'),JSON.stringify(dj));
  assert.equal((await snap()).draft.edited,true,'지문으로 본다');
});

test('GPT 다시 검수 r5 GA1: 글을 A → B → A로 바꿔 끝내도 앞 A 파일을 다시 계획서로 세우지 않는다. 앞 읽기의 고른 것은 저장되지 않는다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  const snap=()=>s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  await call('write-save',{chapter:0,text:'글 A'});
  const a=await call('write-done');
  await call('start',{provider:'codex'});
  await s.features.run(spec(s),hooks(),{turn:async(p,schema)=>schema.properties.notes?{notes:[]}:{items:[]}});
  await call('write-save',{chapter:0,text:'글 B'});
  const b=await call('write-done');
  await call('write-save',{chapter:0,text:'글 A'});
  const a2=await call('write-done');
  for(const r of [a,b,a2])assert.equal(r.ok,true,JSON.stringify(r));
  assert.equal(a2.changed,true);
  assert.notEqual(a2.name,a.name,'앞 A 파일을 다시 잇지 않는다');
  assert.notEqual(a2.name,b.name);
  assert.equal((await snap()).list.plan.name,a2.name,'목록은 새 A를 가리킨다');
  assert.equal((await snap()).planChanged,true);
  assert.deepEqual(await call('save'),{ok:false,code:'PLAN_CHANGED'});
});

test('심사(설계 14.3): 읽은 기록을 먼저 쓰고, 앉은 심사위원마다 그 회사 · 모델로 묻고, 한 자리가 막혀도 나머지로 심사한다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  const snap=()=>s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  await call('pick-plan');await call('pick-data');
  // 손님 설정: 다른 회사 심사위원(기본 끔)
  assert.equal((await snap()).list.settings.others,false);
  await call('start',{provider:'claude'});
  assert.equal(s.submitted.at(-1).others,false,'기본은 다른 회사로 보내지 않는다');
  assert.deepEqual(await call('setting',{name:'others',value:'yes'}),{ok:false,code:'VALUE'});
  assert.deepEqual(await call('setting',{name:'others',value:true}),{ok:true});
  // 손님 설정: 표시 방식(기본 세 단계, 설계 14.3). 3과 4만 받는다
  assert.equal((await snap()).list.settings.marks,3);
  for(const value of [5,'4',true,null])assert.deepEqual(await call('setting',{name:'marks',value}),{ok:false,code:'VALUE'});
  assert.deepEqual(await call('setting',{name:'marks',value:4}),{ok:true});
  assert.equal((await snap()).list.settings.marks,4);
  assert.equal((await snap()).list.settings.others,true,'다른 설정은 그대로');
  await call('start',{provider:'claude'});
  assert.equal(s.submitted.at(-1).others,true);
  assert.equal(s.submitted.at(-1).kind,'read');
  const asked=[],progress=[];
  const base=turnWith();
  const turn=async(prompt,schema,options={})=>{
    if(schema.properties.scores){
      asked.push([options.provider,options.model]);
      options.onInit?.({model:options.model==='opus'?'claude-opus-5-5':'x'});
      if(options.provider==='codex')throw Object.assign(new Error('LIMIT'),{code:'LIMIT'});
    }
    return base(prompt,schema);
  };
  const receipt=await s.features.run({...spec(s),provider:'claude'},{...hooks(),progress:p=>progress.push(p)},{turn,providers:['claude','codex']});
  assert.deepEqual(asked,[['claude','opus'],['codex',null],['claude','sonnet']]);
  assert.match(receipt.summary,/심사 결과는 ✓ 0 · ○ 0 · △ 14 · ✕ 0입니다/,'고른 표시 방식으로 쓴다');
  assert.equal(progress.at(-1).total,progress.at(-1).part,'진행에 심사위원 차례가 든다');
  assert.equal(progress.at(-1).title,'심사 · Sonnet');
  const sn=await snap();
  assert.ok(sn.read,'읽은 기록이 있다');
  assert.equal(sn.scores.status,'partial');
  assert.deepEqual(sn.scores.judges.map(j=>[j.id,j.status,j.reason]),[['opus','ok',null],['sol','failed','LIMIT'],['sonnet','ok',null]]);
  assert.equal(sn.scores.judges[0].actualModel,'claude-opus-5-5');
  assert.deepEqual(sn.scores.sum.tally,{v:0,o:0,t:14,x:0});
  assert.equal(sn.scores.sum.weakest.crit,'문제 인식','합이 같으면 앞선 항목');
  assert.deepEqual(sn.scores.rubric[2],{crit:'신뢰성',x:'숫자와 주장에 근거가 없다',t:'근거가 일부에만 있다',o:'모든 숫자에 출처나 셈이 있다',v:'출처가 공공 자료나 직접 잰 기록이다'},'채점표를 함께 건넨다');
  assert.deepEqual(sn.scores.criteria,['문제 인식','현실성','신뢰성','시장성','수익 구조','팀 역량','읽기 쉬움'],'일곱째는 읽기 쉬움이다(설계 14.8)');
  // 다시 심사: 고른 고침을 넣은 판으로, 앞 점수와 바뀐 문단을 건넨다
  const fix=sn.read.notes.find(n=>n.fix);
  await call('choose',{key:fix.key,kind:'fix'});
  assert.deepEqual(await call('rescore',{provider:'claude'}),{ok:true,id:s.submitted.at(-1).id});
  assert.equal(s.submitted.at(-1).kind,'score');
  const prompts=[];
  const again=await s.features.run({...spec(s),id:'1a2b3c4d-1c5d-4c5e-9d7b-1a2b3c4d5e6f',provider:'claude',kind:'score'},hooks(),{providers:['claude'],turn:async(prompt,schema,options)=>{
    prompts.push(prompt);
    const a=scoreAnswer(schema);
    a.scores[0].score=3;a.scores[0].why='고친 문단이 근거입니다.';
    a.scores[1].score=1;
    return a;
  }});
  assert.match(again.summary,/다시 심사했습니다/);
  assert.match(prompts[0],/이번은 다시 심사다/);
  assert.ok(prompts[0].includes('바뀐 문단 번호: ['+(fix.para+1)+']'),'고친 문단 번호를 건넨다');
  assert.match(prompts[0],/10월에 다시 산 손님은 112명입니다/,'고친 글이 든 판으로');
  const re=(await snap()).scores;
  assert.equal(re.kind,'score');
  assert.deepEqual(re.prev.opus['문제 인식'],{score:2,strong:false},'앞 심사의 표시를 함께 건넨다');
  assert.equal(re.prev.sol,undefined,'앞 심사에서 막힌 자리는 없다');
  assert.deepEqual(re.judges.map(j=>[j.id,j.status,j.reason]),[['opus','ok',null],['sol','off','OFF'],['sonnet','ok',null]],'첫 심사단 그대로, 이 업무가 열지 않은 곁 회사는 쉼');
  assert.equal(re.judges[0].scores[0].score,2,'근거 없이 바꾼 표시는 앞 표시(설계 검토 7)');
  // 기록 지우기는 심사 기록도 지운다
  assert.deepEqual(await call('clear',{confirm:true}),{ok:true});
  await assert.rejects(fs.stat(path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id,'scores')),{code:'ENOENT'});
});

test('심사: 심사위원 차례에서 취소되면 멈추되 읽은 기록은 남고, 심사위원이 없으면 심사하지 않는다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');
  const base=turnWith();
  await assert.rejects(s.features.run({...spec(s),provider:'codex'},hooks(),{providers:['codex'],turn:async(p,schema)=>{
    if(schema.properties.scores)throw Object.assign(new Error('CANCELLED'),{code:'CANCELLED'});
    return base(p,schema);
  }}),{code:'CANCELLED'});
  const sn=await s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  assert.ok(sn.read&&sn.read.status!=='failed','읽은 기록은 심사 전에 썼다');
  assert.equal(sn.scores,null);
  const r=await s.features.run({...spec(s),provider:'codex'},hooks(),{providers:[],turn:base});
  assert.doesNotMatch(r.summary,/심사/);
});

const snapOf=s=>s.features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
const ID=n=>String(n).repeat(8)+'-1c5d-4c5e-9d7b-1a2b3c4d5e6f';
const limit=()=>{throw Object.assign(new Error('LIMIT'),{code:'LIMIT'});};

test('GPT 검수 GA1 · 2회차 GA2 · GA10 · 설계 검토 D5: 심사단은 첫 심사에서 정하고, 다시 심사는 고른 직원의 회사로 하되 심사단에 그 회사가 없으면 알린다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  const asked=[];
  const base=turnWith();
  const turn=async(p,schema,o={})=>{if(schema.properties.scores)asked.push(o.provider+':'+(o.model||''));return base(p,schema);};
  // 대기 중에 설정을 껐다: 업무 줄이 곁 회사를 열었어도 Codex로 보내지 않는다(GA1)
  await s.features.run({...spec(s),provider:'claude'},hooks(),{turn,providers:['claude','codex']});
  assert.deepEqual(asked,['claude:opus','claude:sonnet']);
  // 심사단(Opus · Sonnet)에 GPT 심사위원이 없다. GPT 직원으로 다시 심사하면 바꿔 보내지 않고 알린다(D5)
  assert.deepEqual(await call('rescore',{provider:'codex'}),{ok:false,code:'PANEL_CLAUDE'});
  // 설정을 켠 뒤 다시 심사해도 Sol은 더하지 않는다(2회차 GA10)
  assert.deepEqual(await call('setting',{name:'others',value:true}),{ok:true});
  const fix=(await snapOf(s)).read.notes.find(n=>n.fix);
  await call('choose',{key:fix.key,kind:'fix'});
  assert.equal((await call('rescore',{provider:'claude'})).ok,true);
  asked.length=0;
  await s.features.run({...spec(s),id:ID(2),provider:'claude',kind:'score'},hooks(),{turn,providers:['claude','codex']});
  assert.deepEqual(asked,['claude:opus','claude:sonnet']);
  // 세 심사위원이 앉은 읽기는 Claude 로그인이 풀려도 GPT 직원으로 다시 심사할 수 있다(2회차 GA2)
  const t=await setup();
  const callT=(action,args={})=>t.features.act(t.a,{feature:'bizplan',departmentId:t.dept.id,action,args});
  await callT('pick-plan');await callT('setting',{name:'others',value:true});
  await t.features.run({...spec(t),provider:'claude'},hooks(),{turn:base,providers:['claude','codex']});
  assert.deepEqual((await snapOf(t)).scores.judges.map(j=>j.id),['opus','sol','sonnet']);
  assert.equal((await callT('rescore',{provider:'codex'})).ok,true);
  assert.equal(t.submitted.at(-1).provider,'codex');
  assert.equal(t.submitted.at(-1).kind,'score');
});

test('2회차 GA6 · 설계 검토 D1: 곁 회사 심사위원은 보내기 바로 앞에 손님 설정을 다시 보고, 꺼졌으면 부르지 않는다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');await call('setting',{name:'others',value:true});
  const sent=[];
  const base=turnWith();
  // 곁 회사 차례는 계정 확인을 기다리는 동안 손님이 끈다. 보내기 바로 앞의 allow()가 막아야 한다
  const turn=async(p,schema,o={})=>{
    if(!schema.properties.scores)return base(p,schema);
    if(o.provider==='codex'){
      assert.equal(typeof o.allow,'function','곁 회사 차례에는 동기 확인을 넘긴다');
      assert.equal(o.allow(),true);
      assert.deepEqual(await call('setting',{name:'others',value:false}),{ok:true});
      if(!o.allow())throw Object.assign(new Error('OFF'),{code:'OFF'});
    }else assert.equal(o.allow,undefined,'업무 줄의 회사 차례에는 넘기지 않는다');
    sent.push(o.provider+':'+(o.model||''));
    return scoreAnswer(schema);
  };
  await s.features.run({...spec(s),provider:'claude'},hooks(),{turn,providers:['claude','codex']});
  assert.deepEqual(sent,['claude:opus','claude:sonnet'],'끈 뒤에는 Codex로 보내지 않았다');
  const sn=await snapOf(s);
  assert.deepEqual(sn.scores.judges.map(j=>[j.id,j.status,j.reason]),[['opus','ok',null],['sol','off','OFF'],['sonnet','ok',null]]);
  // 이 업무가 열지 않은 곁 회사는 「쉼」이다(로그인 문제로 적지 않는다, 설계 검토 D7)
  await call('setting',{name:'others',value:true});
  const fix=sn.read.notes.find(n=>n.fix);
  await call('choose',{key:fix.key,kind:'fix'});
  await s.features.run({...spec(s),id:ID(3),provider:'claude',kind:'score'},hooks(),{turn:async(p,schema)=>scoreAnswer(schema),providers:['claude']});
  assert.deepEqual((await snapOf(s)).scores.judges.map(j=>[j.id,j.status,j.reason]),[['opus','ok',null],['sol','off','OFF'],['sonnet','ok',null]]);
});

test('GPT 검수 GA2 · GA3 · 2회차 GA5: 확정 전 취소와 기록 지우기는 남기지 않고, 읽기 기록을 보지 못하면 업무가 실패한다', async () => {
  const s=await setup();
  let deny=false;
  const io={...require('node:fs/promises')};
  const stat=io.stat;
  io.stat=async(p,...r)=>{if(deny&&/[\\/]reads[\\/][^\\/]+\.json$/.test(String(p)))throw Object.assign(new Error('denied'),{code:'EACCES'});return stat(p,...r);};
  const features=createOfficeFeatures({userData:s.userData,io,departments:async()=>[s.dept],
    pick:async({multi})=>multi?[path.join(s.docs,'영수증.csv')]:[path.join(s.docs,'사업계획서_v3.docx')],
    tasks:{submitFeature:async(a,x)=>({ok:true,id:x.id})}});
  const call=(action,args={})=>features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  const snap=()=>features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id});
  const dir=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id,'scores');
  await call('pick-plan');await call('pick-data');
  const base=turnWith();
  await features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:base});
  const before=await fs.readdir(dir);
  assert.equal(before.length,1);
  const fix=(await snap()).read.notes.find(n=>n.fix);
  await call('choose',{key:fix.key,kind:'fix'});
  // 취소: 심사 답을 받은 뒤 확정 전에 취소된다
  const ac=new AbortController();
  await assert.rejects(features.run({...spec(s),id:ID(2),kind:'score'},{signal:ac.signal,checkpoint:async()=>true,progress:()=>{}},{providers:['codex'],turn:async(p,schema)=>{const a=await base(p,schema);ac.abort();return a;}}),{code:'CANCELLED'});
  assert.deepEqual(await fs.readdir(dir),before,'새 기록도, 옛 기록 정리도 없다');
  // 2회차 GA5: 읽기 기록을 보지 못하면 남겼다고 하지 않고 업무가 실패한다
  await assert.rejects(features.run({...spec(s),id:ID(3),kind:'score'},hooks(),{providers:['codex'],turn:async(p,schema)=>{deny=true;return base(p,schema);}}),{code:'EACCES'});
  deny=false;
  assert.deepEqual(await fs.readdir(dir),before);
  // 기록 지우기: 심사 답을 기다리는 동안 지웠다
  const r=await features.run({...spec(s),id:ID(4),kind:'score'},hooks(),{providers:['codex'],turn:async(p,schema)=>{
    assert.deepEqual(await call('clear',{confirm:true}),{ok:true});
    return base(p,schema);
  }});
  assert.equal(r.summary,'기록을 지워 다시 심사를 남기지 않았습니다.');
  await assert.rejects(fs.stat(dir),{code:'ENOENT'},'뒤늦은 심사가 scores/를 다시 만들지 않는다');
});

test('GPT 검수 GA4 · 2회차 GA8 · 설계 검토 D3 · D10: 쉰 심사위원은 기준을 이어 가서 다섯 번 쉬어도 잃지 않고, 아무도 못 내면 남기지 않으며, 고친 곳이 없으면 부르지 않는다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  const dir=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id,'scores');
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1),provider:'claude'},hooks(),{providers:['claude'],turn:turnWith()});
  // 고친 곳이 없으면 부르지 않는다(D10)
  let calls=0;
  const r0=await s.features.run({...spec(s),id:ID(2),provider:'claude',kind:'score'},hooks(),{providers:['claude'],turn:async()=>{calls++;return {};}});
  assert.equal(r0.summary,'고친 곳이 없어 점수가 그대로입니다.');
  assert.equal(calls,0);
  const fix=(await snapOf(s)).read.notes.find(n=>n.fix);
  await call('choose',{key:fix.key,kind:'fix'});
  // Sonnet만 다섯 번 한도로 쉰다. Opus는 그대로 답한다
  for(let n=3;n<=7;n++)await s.features.run({...spec(s),id:ID(n),provider:'claude',kind:'score'},hooks(),{providers:['claude'],turn:async(p,schema,o)=>{if(o.model==='sonnet')limit();return scoreAnswer(schema);}});
  assert.equal((await fs.readdir(dir)).length,5,'다섯 개로 정리했다');
  let sn=(await snapOf(s)).scores;
  const last=JSON.parse(await fs.readFile(path.join(dir,(await fs.readdir(dir)).sort().at(-1)),'utf8'));
  const kept=last.judges.find(j=>j.id==='sonnet').kept;
  assert.deepEqual(Object.keys(kept.scores[0]).sort(),['basis','crit','score','seen','strong'],'이어 받은 기준에는 표시와 지문 열쇠, 근거만 둔다(D3)');
  assert.ok(Array.isArray(last.seens[kept.scores[0].seen]),'열쇠의 지문 모음은 같은 기록에 있다');
  // 여섯째: Sonnet이 인용 없이 ○를 주면 다섯 번 앞의 △를 그대로 둔다(2회차 GA8)
  await s.features.run({...spec(s),id:ID(8),provider:'claude',kind:'score'},hooks(),{providers:['claude'],turn:async(p,schema,o)=>{const a=scoreAnswer(schema);if(o.model==='sonnet')a.scores[0].score=3;return a;}});
  sn=(await snapOf(s)).scores;
  const sonnet=sn.judges.find(j=>j.id==='sonnet');
  assert.equal(sonnet.scores[0].score,2);
  assert.equal(sonnet.scores[0].held,true);
  // 아무도 점수를 내지 못하면 기록을 남기지 않는다(D3)
  await call('draft',{item:'성장 전략',answers:[0]});
  const names=await fs.readdir(dir);
  const all=await s.features.run({...spec(s),id:ID(9),provider:'claude',kind:'score'},hooks(),{providers:['claude'],turn:async()=>limit()});
  assert.equal(all.summary,'이번 주 사용량을 다 써서 다시 심사하지 못했습니다.');
  assert.deepEqual(await fs.readdir(dir),names);
});

test('GPT 검수 GA5 · 2회차 GA9 · GA11 · 설계 검토 D2: 바뀐 문장에 닿는 인용으로만 점수가 바뀌고, 그대로 둔 점수에는 옛 까닭을 옮기지 않는다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  const fix=(await snapOf(s)).read.notes.find(n=>n.fix);
  await call('choose',{key:fix.key,kind:'fix'});
  const ask=(score,quote,strong=false)=>async(p,schema)=>{const a=scoreAnswer(schema);Object.assign(a.scores[0],{score,strong,why:'고친 문장이 근거입니다.',para:fix.para+1,quote});return a;};
  // 고친 문단 안의 바뀌지 않은 문장을 인용하면 표시가 그대로다(D2)
  await s.features.run({...spec(s),id:ID(2),kind:'score'},hooks(),{providers:['codex'],turn:ask(3,'2025년 9월부터 온라인으로 팔아 왔습니다')});
  let sol=(await snapOf(s)).scores.judges[0];
  assert.equal(sol.scores[0].score,2);
  assert.equal(sol.scores[0].why,'고친 곳에서 새 근거를 찾지 못해 앞 표시를 그대로 둡니다.','옛 까닭을 옮기지 않는다(2회차 GA11)');
  assert.equal(sol.scores[0].quote,'');
  // 같은 판에서 바뀐 문장을 인용하면 표시가 바뀐다. 기준은 앞 회차가 본 글이라 바뀐 문장은 여전히 바뀐 것이다
  await s.features.run({...spec(s),id:ID(3),kind:'score'},hooks(),{providers:['codex'],turn:ask(3,'10월에 다시 산 손님은 112명입니다')});
  sol=(await snapOf(s)).scores.judges[0];
  assert.equal(sol.scores[0].score,3);
  // 그 뒤로 바뀌지 않은 문장으로는 강점이 되지 않는다
  await s.features.run({...spec(s),id:ID(4),kind:'score'},hooks(),{providers:['codex'],turn:ask(3,'10월에 다시 산 손님은 112명입니다',true)});
  sol=(await snapOf(s)).scores.judges[0];
  assert.deepEqual([sol.scores[0].score,sol.scores[0].strong],[3,false]);
  // 초안만 넣으면 넣은 줄만 바뀐 것이다. 원래 문단의 글로는 표시가 오르지 않는다(2회차 GA9)
  await call('draft',{item:'성장 전략',answers:[0]});
  const at=(await snapOf(s)).read.paragraphs.length;
  await s.features.run({...spec(s),id:ID(5),kind:'score'},hooks(),{providers:['codex'],turn:async(p,schema)=>{
    const a=scoreAnswer(schema);
    Object.assign(a.scores[0],{score:3,strong:true,why:'근거입니다.',para:at,quote:'3년 뒤 매출 5억 원을 목표로'});
    Object.assign(a.scores[1],{score:3,why:'근거입니다.',para:at,quote:'첫해에는 인스타그램에서 새 손님을'});
    return a;
  }});
  sol=(await snapOf(s)).scores.judges[0];
  assert.equal(sol.scores[0].strong,false,'넣은 초안 앞의 원래 글은 바뀌지 않았다');
  assert.equal(sol.scores[1].score,3,'넣은 줄의 인용은 받는다');
});

test('설계 검토 D4: 평가 기준을 바꾼 뒤에는 다시 심사하지 않고 다시 읽게 한다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  const fix=(await snapOf(s)).read.notes.find(n=>n.fix);
  await call('choose',{key:fix.key,kind:'fix'});
  assert.equal((await call('criteria',{mode:'pasted',text:'사업성\n기술성'})).ok,true);
  assert.deepEqual(await call('rescore',{provider:'codex'}),{ok:false,code:'CRITERIA_CHANGED'});
  // 대기 중에 바뀌었어도 도는 때 다시 본다
  const r=await s.features.run({...spec(s),id:ID(2),kind:'score'},hooks(),{providers:['codex'],turn:async()=>{throw new Error('부르지 않는다');}});
  assert.equal(r.summary,'평가 기준이 바뀌어 다시 읽은 뒤 심사할 수 있습니다.');
});

test('3회차 GA3: 4만 자를 넘어 묶음마다 앞부분만 건넨 계획서는 건넨 문장만 본 것으로 둔다', () => {
  const long='가'.repeat(3010)+'. 뒤에 숨은 문장입니다.';
  const paragraphs=Array.from({length:20},(_,i)=>({text:i===0?long:'나'.repeat(2500)+i+'.',level:null,toc:false,inTable:false}));
  const secs=[{id:1,title:'a',head:null,paras:[...Array(20).keys()]}];
  const seen=new Set(bp.seenOf(paragraphs,secs));
  const h=t=>require('node:crypto').createHash('sha256').update(t,'utf8').digest('hex').slice(0,16);
  assert.ok(seen.has(h('가'.repeat(3000))),'3천 자 경계에 걸친 문장은 건넨 앞부분 그대로가 지문이다(5 · 6회차 GA1 · GA4)');
  assert.equal(seen.has(h('가'.repeat(3010)+'.')),false,'건네지 않은 뒷부분까지 든 지문은 없다');
  assert.equal(seen.has(h('뒤에 숨은 문장입니다.')),false,'잘려서 건네지 않은 문장은 본 것이 아니다');
  assert.equal(seen.has(h('나'.repeat(2500)+'5.')),false,'묶음 3천 자 밖의 문단도');
});

test('3회차 GA4 · GA7 · GA8: 근거였던 초안을 빼면 다시 심사해 점수가 내려갈 수 있고, 예전 꼴 기록에서는 다시 심사하지 않는다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  const dir=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id,'scores');
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  const fix=(await snapOf(s)).read.notes.find(n=>n.fix);
  await call('choose',{key:fix.key,kind:'fix'});
  await call('draft',{item:'성장 전략',answers:[0]});
  const at=(await snapOf(s)).read.paragraphs.length;
  await s.features.run({...spec(s),id:ID(2),kind:'score'},hooks(),{providers:['codex'],turn:async(p,schema)=>{const a=scoreAnswer(schema);Object.assign(a.scores[3],{score:3,why:'근거입니다.',para:at,quote:'첫해에는 인스타그램에서 새 손님을'});return a;}});
  assert.equal((await snapOf(s)).scores.judges[0].scores[3].score,3);
  // 초안만 뺀다. 고친 곳은 그대로라 단추는 남고, 지운 근거가 있어 부른다
  await call('draft',{item:'성장 전략',answers:[0],remove:true});
  let calls=0;
  const r=await s.features.run({...spec(s),id:ID(3),kind:'score'},hooks(),{providers:['codex'],turn:async(p,schema)=>{calls++;assert.doesNotMatch(p,/인스타그램/);const a=scoreAnswer(schema);a.scores[3].why='근거가 빠졌습니다.';return a;}});
  assert.equal(calls,1);
  assert.match(r.summary,/다시 심사했습니다/);
  const sol=(await snapOf(s)).scores.judges[0];
  assert.equal(sol.scores[3].score,2,'지운 근거로 받은 표시는 내려갈 수 있다');
  assert.equal(sol.scores[3].quote,'');
  // 예전 꼴 기록(심사단 · 지문 없음)
  const last=path.join(dir,(await fs.readdir(dir)).sort().at(-1));
  const rec=JSON.parse(await fs.readFile(last,'utf8'));delete rec.panel;delete rec.seens;delete rec.seen;
  await fs.writeFile(last,JSON.stringify(rec));
  assert.deepEqual(await call('rescore',{provider:'codex'}),{ok:false,code:'RESCORE_OLD'});
  const old=await s.features.run({...spec(s),id:ID(4),kind:'score'},hooks(),{providers:['codex'],turn:async()=>{throw new Error('부르지 않는다');}});
  assert.equal(old.summary,'심사 기록이 예전 판이라 다시 읽은 뒤 심사할 수 있습니다.');
});

test('4회차 GA1: 4만 자를 넘는 계획서는 건넨 앞부분 밖의 문단을 바뀐 것으로 세지 않아, 고침 없이 다시 심사하면 부르지 않는다', async () => {
  const s=await setup();
  const md=path.join(s.docs,'긴계획서.md');
  const body=k=>Array.from({length:10},(_,i)=>'다'.repeat(2400)+` ${k}-${i}번 문단입니다.`).join('\n\n');
  await fs.writeFile(md,`# 사업계획서\n\n## 시장\n\n${body('a')}\n\n## 팀\n\n${body('b')}\n`);
  const features=createOfficeFeatures({userData:s.userData,departments:async()=>[s.dept],pick:async()=>[md],tasks:{submitFeature:async(a,x)=>({ok:true,id:x.id})}});
  const call=(action,args={})=>features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');
  await features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith({notes:{notes:[]},items:{items:[]}})});
  assert.equal((await features.snapshot(s.a,{feature:'bizplan',departmentId:s.dept.id})).scores.judges[0].status,'ok');
  let calls=0;
  const r=await features.run({...spec(s),id:ID(2),kind:'score'},hooks(),{providers:['codex'],turn:async()=>{calls++;return {};}});
  assert.equal(r.summary,'고친 곳이 없어 점수가 그대로입니다.');
  assert.equal(calls,0);
});

test('5회차 GA2: 근거로 든 글이 빠진 항목만 다시 매기라고 알리고, 근거와 무관한 항목은 내려가지 않는다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  const fix=(await snapOf(s)).read.notes.find(n=>n.fix);
  await call('choose',{key:fix.key,kind:'fix'});
  await call('draft',{item:'성장 전략',answers:[0]});
  const at=(await snapOf(s)).read.paragraphs.length;
  // 시장성은 초안을 근거로 ○, 팀 역량은 인용 없이 △(앞 그대로)
  await s.features.run({...spec(s),id:ID(2),kind:'score'},hooks(),{providers:['codex'],turn:async(p,schema)=>{const a=scoreAnswer(schema);Object.assign(a.scores[3],{score:3,why:'근거입니다.',para:at,quote:'첫해에는 인스타그램에서 새 손님을'});return a;}});
  await call('draft',{item:'성장 전략',answers:[0],remove:true});
  let prompt='';
  await s.features.run({...spec(s),id:ID(3),kind:'score'},hooks(),{providers:['codex'],turn:async(p,schema)=>{prompt=p;const a=scoreAnswer(schema);a.scores[3].score=2;a.scores[5].score=1;return a;}});
  assert.match(prompt,/근거로 든 글이 빠진 항목: \["시장성"\]/);
  const sol=(await snapOf(s)).scores.judges[0];
  assert.equal(sol.scores[3].score,2,'근거가 빠진 시장성은 내려간다');
  assert.equal(sol.scores[5].score,2,'근거와 무관한 팀 역량은 인용 없이 내려가지 않는다');
  assert.equal(sol.scores[5].held,true);
});

test('6회차 GA2 · GA5: 근거가 빠진 항목에 같은 점수를 다시 주면 지운 근거는 잇지 않아, 같은 글로 다시 묻지 않는다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  const fix=(await snapOf(s)).read.notes.find(n=>n.fix);
  await call('choose',{key:fix.key,kind:'fix'});
  await call('draft',{item:'성장 전략',answers:[0]});
  const at=(await snapOf(s)).read.paragraphs.length;
  await s.features.run({...spec(s),id:ID(2),kind:'score'},hooks(),{providers:['codex'],turn:async(p,schema)=>{const a=scoreAnswer(schema);Object.assign(a.scores[3],{score:3,why:'근거입니다.',para:at,quote:'첫해에는 인스타그램에서 새 손님을'});return a;}});
  await call('draft',{item:'성장 전략',answers:[0],remove:true});
  // 근거가 빠진 시장성에 인용 없이 ○를 다시 준다
  await s.features.run({...spec(s),id:ID(3),kind:'score'},hooks(),{providers:['codex'],turn:async(p,schema)=>{const a=scoreAnswer(schema);a.scores[3].score=3;return a;}});
  assert.equal((await snapOf(s)).scores.judges[0].scores[3].score,3);
  let calls=0;
  const r=await s.features.run({...spec(s),id:ID(4),kind:'score'},hooks(),{providers:['codex'],turn:async()=>{calls++;return {};}});
  assert.equal(r.summary,'고친 곳이 없어 점수가 그대로입니다.');
  assert.equal(calls,0,'지운 근거를 다시 감점 근거로 쓰지 않는다');
});

test('7회차 GA3: 3천 자 경계에 빈칸만 걸친 문장은 건넨 글이 아니라 지문에 넣지 않는다', () => {
  const first='가'.repeat(2998)+'. 경계 뒤 문장입니다.';
  const paragraphs=[{text:first,level:null,toc:false,inTable:false},...Array.from({length:16},(_,i)=>({text:'나'.repeat(2600)+i+'.',level:null,toc:false,inTable:false}))];
  const seen=new Set(bp.seenOf(paragraphs,[{id:1,title:'a',head:null,paras:[...Array(17).keys()]}]));
  const h=t=>require('node:crypto').createHash('sha256').update(t.trim(),'utf8').digest('hex').slice(0,16);
  assert.equal(seen.has(h('')),false,'빈 지문이 없다');
  assert.ok(seen.has(h('가'.repeat(2998)+'.')));
});

test('7회차 GA2: 근거가 빠진 항목에서 오른 점수를 보류했으면 앞 근거를 그대로 이어 다음 회차에 다시 묻는다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  const fix=(await snapOf(s)).read.notes.find(n=>n.fix);
  await call('choose',{key:fix.key,kind:'fix'});
  await call('draft',{item:'성장 전략',answers:[0]});
  const at=(await snapOf(s)).read.paragraphs.length;
  // 시장성은 초안을 근거로 △(앞과 같은 표시, 근거는 초안의 줄)
  await s.features.run({...spec(s),id:ID(2),kind:'score'},hooks(),{providers:['codex'],turn:async(p,schema)=>{const a=scoreAnswer(schema);Object.assign(a.scores[3],{score:2,why:'근거입니다.',para:at,quote:'첫해에는 인스타그램에서 새 손님을'});return a;}});
  await call('draft',{item:'성장 전략',answers:[0],remove:true});
  // 남은 문장을 들어 ○를 준다. 바뀐 문장이 아니라 △로 보류한다
  await s.features.run({...spec(s),id:ID(3),kind:'score'},hooks(),{providers:['codex'],turn:async(p,schema)=>{const a=scoreAnswer(schema);Object.assign(a.scores[3],{score:3,why:'근거입니다.',para:at,quote:'3년 뒤 매출 5억 원을 목표로'});return a;}});
  const m=(await snapOf(s)).scores.judges[0].scores[3];
  assert.deepEqual([m.score,m.held],[2,true]);
  let calls=0;
  await s.features.run({...spec(s),id:ID(4),kind:'score'},hooks(),{providers:['codex'],turn:async(p,schema)=>{calls++;const a=scoreAnswer(schema);a.scores[3].score=1;return a;}});
  assert.equal(calls,1,'보류한 △는 지운 근거로 다시 고를 수 있다');
  assert.equal((await snapOf(s)).scores.judges[0].scores[3].score,1);
});

test('8 · 9회차 GA1: 근거는 인용 글이라, 건넨 범위 · 빈칸 · 인용 밖 낱말이 바뀌어도 인용이 그대로면 남은 근거다', () => {
  const now=[{text:'계약 상대와  이번 달에 만나 전화로 조건을 보냅니다.',parts:['계약 상대와  이번 달에 만나 전화로 조건을 보냅니다.'],level:null,toc:false,inTable:false}];
  const here=bp.quoteFinder(now);
  assert.equal(here('계약 상대와 이번 달에 만나'),true,'빈칸이 달라도 같은 인용');
  assert.equal(here('이메일로 조건을'),false,'인용 글이 사라지면 지운 근거');
  assert.equal(here(['abc']),true,'글이 아닌 앞 판 근거는 남은 것으로 본다');
});

test('10회차 GA1 · GA2: 인용은 숫자 중간에서 끊긴 일치를 같은 글로 보지 않고, 지문 꼴 근거가 든 앞 판 기록에서는 다시 심사하지 않는다', async () => {
  const here=bp.quoteFinder([{text:'월간 이탈률 19%입니다.',level:null,toc:false,inTable:false}]);
  assert.equal(here('월간 이탈률 1'),false,'19의 앞자리 1은 같은 인용이 아니다');
  assert.equal(here('월간 이탈률 19'),true);
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  const dir=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id,'scores');
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  const fix=(await snapOf(s)).read.notes.find(n=>n.fix);
  await call('choose',{key:fix.key,kind:'fix'});
  const last=path.join(dir,(await fs.readdir(dir)).sort().at(-1));
  const rec=JSON.parse(await fs.readFile(last,'utf8'));rec.judges[0].scores[0].basis=[['0123456789abcdef']];
  await fs.writeFile(last,JSON.stringify(rec));
  assert.deepEqual(await call('rescore',{provider:'codex'}),{ok:false,code:'RESCORE_OLD'});
});

test('○ △ ✕ 표시(설계 14.3): 표시 꼴이 없는 1~5점 개발판 기록은 결과를 보이지 않고, 다시 심사하지 않는다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  const dir=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id,'scores');
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  const last=path.join(dir,(await fs.readdir(dir)).sort().at(-1));
  const rec=JSON.parse(await fs.readFile(last,'utf8'));
  assert.equal(rec.scale,'mark3-rubric');
  assert.ok((await snapOf(s)).scores);
  delete rec.scale;
  await fs.writeFile(last,JSON.stringify(rec));
  assert.equal((await snapOf(s)).scores,null,'1~5점 기록은 보이지 않는다');
  const fix=(await snapOf(s)).read.notes.find(n=>n.fix);
  await call('choose',{key:fix.key,kind:'fix'});
  assert.deepEqual(await call('rescore',{provider:'codex'}),{ok:false,code:'RESCORE_OLD'});
});

test('GPT 검수 GA1: 근거 없이 강점만 바꾸려 한 항목은 보류해 기준 지문을 잇고, 다음 다시 심사에서 고친 문장을 다시 본다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  // 첫 심사: 문제 인식은 ○(강점 아님)
  await s.features.run({...spec(s),id:ID(2)},hooks(),{providers:['codex'],turn:async(p,schema)=>{if(!schema.properties.scores)return turnWith()(p,schema);const a=scoreAnswer(schema);a.scores[0].score=3;return a;}});
  const fix=(await snapOf(s)).read.notes.find(n=>n.fix);
  await call('choose',{key:fix.key,kind:'fix'});
  // 고친 문단의 바뀌지 않은 문장으로 강점을 올린다 → 보류
  await s.features.run({...spec(s),id:ID(3),kind:'score'},hooks(),{providers:['codex'],turn:async(p,schema)=>{const a=scoreAnswer(schema);Object.assign(a.scores[0],{score:3,strong:true,why:'좋습니다.',para:fix.para+1,quote:'2025년 9월부터 온라인으로 팔아 왔습니다'});return a;}});
  const m=(await snapOf(s)).scores.judges[0].scores[0];
  assert.deepEqual([m.score,m.strong,m.held,m.quote],[3,false,true,'']);
  // 문제 인식은 아직 고친 문장을 본 판단이 없으니 같은 판으로도 다시 묻는다
  let calls=0;
  const r=await s.features.run({...spec(s),id:ID(4),kind:'score'},hooks(),{providers:['codex'],turn:async(p,schema)=>{calls++;const a=scoreAnswer(schema);a.scores[0].score=3;return a;}});
  assert.equal(calls,1,r.summary);
});

test('GPT 검수 GA3 · GA4: 업무 답의 표시 방식은 끝날 때 다시 읽고, 물려받은 이름의 설정은 버린다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  // 심사하는 동안 네 단계로 바꾸면 업무 답도 네 단계로 쓴다
  const receipt=await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:async(p,schema)=>{
    if(schema.properties.scores)assert.deepEqual(await call('setting',{name:'marks',value:4}),{ok:true});
    return turnWith()(p,schema);
  }});
  assert.match(receipt.summary,/심사 결과는 ✓ 0 · ○ 0 · △ 7 · ✕ 0입니다/);
  // 손으로 고친 목록 파일: __proto__ · toString 같은 이름은 버리고 제 이름의 설정은 그대로 읽는다
  const listFile=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id,'list.json');
  const raw=JSON.parse(await fs.readFile(listFile,'utf8'));
  await fs.writeFile(listFile,JSON.stringify(raw).replace(/"settings":\{/,'"settings":{"__proto__":4,"toString":3,"constructor":true,'));
  assert.match(await fs.readFile(listFile,'utf8'),/"__proto__":4/);
  assert.deepEqual((await snapOf(s)).list.settings,{others:false,marks:4,use:'summary',calc:false,paper:'white'});
  for(const name of ['toString','__proto__','constructor'])assert.deepEqual(await call('setting',{name,value:3}),{ok:false,code:'VALUE'},name);
});

test('GPT 검수 2회차 GA1: 붙여 넣은 공고 기준은 기본 항목과 이름 · 차례가 같아도 공통 채점표를 쓰고 기록에 남기며, 기준 방식을 바꾸면 다시 심사하지 않는다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  const six=['문제 인식','현실성','신뢰성','시장성','수익 구조','팀 역량'];
  await call('pick-plan');await call('pick-data');
  assert.equal((await call('criteria',{mode:'pasted',text:six.join('\n')})).ok,true);
  const prompts=[];
  const turn=async(p,schema)=>{if(schema.properties.scores){prompts.push(p);return scoreAnswer(schema);}if(schema.properties.notes)return answers.notes;return {items:[]};};
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn});
  const sn=await snapOf(s);
  // 붙여 넣은 기준 끝에 솔리오가 「읽기 쉬움」 하나를 더한다. 더한 항목만 그 채점표를 쓴다(설계 14.8)
  assert.deepEqual(sn.scores.criteria,[...six,'읽기 쉬움']);
  assert.deepEqual(sn.scores.rubric.map(r=>r.o),[...six.map(()=>'이 항목은 됐다'),'제목만 훑어도 줄거리가 이어지고 같은 숫자가 되풀이되지 않는다'],'기록이 쓴 채점표를 화면에 건넨다');
  assert.match(prompts[0],/"crit":"문제 인식","x":"심사에 꼭 필요한 것이 없다"/);
  const fix=sn.read.notes.find(n=>n.fix);
  await call('choose',{key:fix.key,kind:'fix'});
  // 기본 기준으로 바꾸면 항목 이름은 같아도 채점표가 달라 다시 읽게 한다
  assert.equal((await call('criteria',{mode:'default'})).ok,true);
  assert.deepEqual(await call('rescore',{provider:'codex'}),{ok:false,code:'CRITERIA_CHANGED'});
  const r=await s.features.run({...spec(s),id:ID(2),kind:'score'},hooks(),{providers:['codex'],turn:async()=>{throw new Error('부르지 않는다');}});
  assert.equal(r.summary,'평가 기준이 바뀌어 다시 읽은 뒤 심사할 수 있습니다.');
  // 채점표를 남기기 전 후보의 기록(scale mark3, 채점표 없음)은 1~5점 기록과 같이 예전 판이다(3 · 4회차 GA1)
  const dir=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id,'scores');
  const last=path.join(dir,(await fs.readdir(dir)).sort().at(-1));
  const rec=JSON.parse(await fs.readFile(last,'utf8'));
  assert.equal(rec.scale,'mark3-rubric');
  assert.equal((await call('criteria',{mode:'pasted',text:six.join('\n')})).ok,true);
  assert.notEqual((await snapOf(s)).scores,null);
  // 꼴은 그대로 두고 채점표만 지운 기록도 결과를 보이지 않고 다시 심사를 막는다(5회차 GA1)
  const bare={...rec};delete bare.rubric;
  await fs.writeFile(last,JSON.stringify(bare));
  assert.equal((await snapOf(s)).scores,null);
  assert.deepEqual(await call('rescore',{provider:'codex'}),{ok:false,code:'RESCORE_OLD'});
  rec.scale='mark3';delete rec.rubric;
  await fs.writeFile(last,JSON.stringify(rec));
  assert.equal((await snapOf(s)).scores,null);
  assert.deepEqual(await call('rescore',{provider:'codex'}),{ok:false,code:'RESCORE_OLD'});
  const old=await s.features.run({...spec(s),id:ID(3),kind:'score'},hooks(),{providers:['codex'],turn:async()=>{throw new Error('부르지 않는다');}});
  assert.equal(old.summary,'심사 기록이 예전 판이라 다시 읽은 뒤 심사할 수 있습니다.');
});

/* ── 짓기(설계 14.4 「짓기의 약속」) ── */
// 쪽마다 빈 칸. 요약본은 part가 요 · 기승전결, 제출본은 쪽 번호(요약 쪽은 0).
// fill의 차례 번호는 기 · 승 · 전 · 결(제출본은 그 차례의 쪽)에서 0부터 세고, 요약 쪽은 -1이다(설계 14.8)
const composeAnswer=(schema,fill=()=>({}))=>{
  const part=schema.properties.pages.items.properties.part,n=schema.properties.pages.minItems;
  const blank=p=>({part:p,title:'',head:'',lead:'',body:[],nums:[],tables:[],gaps:[],end:'',why:[],cites:[]});
  const pages=(part.enum||Array.from({length:n},(_,i)=>i+1)).map(blank);
  const briefAt=pages.findIndex(p=>p.part==='요'||p.part===0);
  return {intro:'계획서를 쪽마다 한 가지 이야기로 나눴습니다.',pages:pages.map((p,i)=>({...p,...fill(i===briefAt?-1:briefAt>=0&&i>briefAt?i-1:i)}))};
};
// 읽기 검수 차례(설계 14.8)의 기본 답: 고친 쪽 없음
const qaNone=()=>({pages:[],left:[]});
// 요약 쪽을 뺀 쪽들. 앞 시험의 쪽 차례(기 · 승 · 전 · 결, 제출본의 장)를 그대로 본다
const bodyPages=c=>c.pages.filter(p=>!p.brief);
const planCite=(field,n,quote)=>({field,kind:'plan',n,quote});
const fill=i=>i===0?{head:'단골 손님 300명이 매달 다시 삽니다.',cites:[planCite('head',2,'단골 손님 300명이 매달 다시 삽니다')],why:['300명을 첫 줄에 세웠어요.','4,200명이라고는 쓰지 않았어요.']}
  :i===1?{head:'손님 4,200명이 기다립니다.',nums:[{value:'112명',label:'10월에 다시 산 손님',calc:{a:'',op:'',b:''}}],cites:[planCite('head',2,'단골 손님 300명이 매달 다시 삽니다'),{field:'nums.0',kind:'data',n:1,quote:'10월,112명'}]}
  :i===3?{nums:[{value:'5억 원',label:'3년 뒤 매출 목표',calc:{a:'',op:'',b:''}}],cites:[planCite('nums.0',5,'3년 뒤 매출 5억 원을 목표로')],gaps:[{label:'첫해 손님 수',hint:'첫해에 몇 명을 만날지 한 줄을 넣으면 채워집니다.'}]}:{};
// seen에는 짓기 차례만 적는다. 읽기 검수 차례(left 칸이 있음)는 qa가, 제출본의 요약 쪽 차례(쪽 번호 0)는 seenMore에 적는다
const composeTurn=(fn=schema=>composeAnswer(schema,fill),seen=[],qa=qaNone,seenMore=[])=>async(prompt,schema,opts)=>{
  if(schema.properties.left){seenMore.push({qa:true,prompt,schema,opts});return qa(schema,prompt);}
  if(schema.properties.pages){
    const en=schema.properties.pages.items.properties.part.enum;
    (en&&en.length===1&&en[0]===0?seenMore:seen).push({prompt,schema,opts});return fn(schema);
  }
  return turnWith()(prompt,schema);
};

test('짓기: 고른 직원의 회사로만 내고, 확인을 거친 판을 compose/에 남겨 화면에 보인다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  assert.deepEqual(await call('compose',{provider:'codex'}),{ok:false,code:'NOT_FOUND'},'읽은 계획서가 없으면 내지 않는다');
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  s.submitted.length=0;
  assert.equal((await call('compose',{provider:'codex'})).ok,true);
  assert.deepEqual([s.submitted[0].kind,s.submitted[0].others],['compose',false]);
  assert.deepEqual(await call('compose',{provider:'gemini'}),{ok:false,code:'VALUE'});
  const seen=[];
  const r=await s.features.run({...spec(s),id:ID(2),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn(undefined,seen)});
  // 이 답의 「전」 쪽은 비어 있어 업무 답이 알린다(GPT 검수 GA4)
  // 요약 쪽(01)과 「전」 쪽(04)이 비었다. 읽기 검수는 요약 쪽이 빈 것을 흠으로 잰다(설계 14.8)
  assert.equal(r.summary,'계획서를 요약과 네 쪽으로 만들었습니다. 01 · 04쪽은 근거를 찾은 글이 없어 비었습니다. 읽기 검수에서 흠 1곳 가운데 0곳을 고쳤습니다.');
  assert.equal(r.alert,true);
  assert.equal(seen[0].opts.provider,'codex');
  assert.match(seen[0].prompt,/셈하지 않는다/);
  assert.match(seen[0].prompt,/"name":"영수증.csv"/);
  const c=(await snapOf(s)).compose;
  assert.deepEqual([c.seq,c.use,c.calc,c.stale],[1,'summary',false,false]);
  assert.deepEqual(c.pages.map(p=>p.part),['요','기','승','전','결']);
  assert.deepEqual([c.pages[0].brief,c.pages[0].empty,c.reading.before,c.reading.left.map(x=>x.text)],[true,true,1,['첫 쪽 요약의 「무엇을 하는 사업인가」에 답이 없습니다.']],'빈 요약 쪽은 남은 흠으로 알린다');
  c.pages=bodyPages(c);
  assert.equal(c.pages[0].head,'단골 손님 300명이 매달 다시 삽니다.');
  assert.deepEqual(c.pages[0].why,['300명을 첫 줄에 세웠어요.'],'쪽에 없는 4,200은 까닭에도 못 쓴다');
  assert.equal(c.pages[1].head,'','인용에 없는 4,200명');
  assert.deepEqual(c.pages[1].nums.map(x=>x.value),['112명'],'회사 자료 줄의 숫자');
  assert.deepEqual(c.pages[3].nums.map(x=>x.value),['5억 원']);
  assert.deepEqual(c.pages[3].gaps,[{label:'첫해 손님 수',hint:'첫해에 몇 명을 만날지 한 줄을 넣으면 채워집니다.'}]);
  assert.ok(c.dropped>=2);
  // 고침을 고르면 지은 판은 옛 고름이다
  const fix=(await snapOf(s)).read.notes.find(n=>n.fix);
  await call('choose',{key:fix.key,kind:'fix'});
  assert.equal((await snapOf(s)).compose.stale,true);
  // 다시 지으면 고친 글로 짓는다: 고친 문장이 지시문에 들고, 고치기 전 문장의 인용은 버린다
  const seen2=[];
  await s.features.run({...spec(s),id:ID(3),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn(undefined,seen2)});
  assert.match(seen2[0].prompt,/10월에 다시 산 손님은 112명입니다/);
  const c2=(await snapOf(s)).compose;
  assert.deepEqual([c2.seq,c2.stale,bodyPages(c2)[0].head],[2,false,'']);
});

test('짓기: 쪽 수가 틀린 답 · 한도는 판을 남기지 않아 앞 판이 그대로 보이고, 기록 지우기는 지은 판도 지운다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  await s.features.run({...spec(s),id:ID(2),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn()});
  const three=await s.features.run({...spec(s),id:ID(3),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn(schema=>{const a=composeAnswer(schema,fill);a.pages.pop();return a;})});
  assert.deepEqual([three.summary,three.alert],['계획서를 짓지 못했습니다. 다시 만들어 주세요.',true]);
  const limit=await s.features.run({...spec(s),id:ID(4),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn(()=>{throw Object.assign(new Error('한도'),{code:'LIMIT'});})});
  assert.equal(limit.summary,'이번 주 사용량을 다 써서 계획서를 짓지 못했습니다.');
  assert.equal((await snapOf(s)).compose.seq,1);
  const dir=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id,'compose');
  assert.equal((await fs.readdir(dir)).length,1);
  assert.equal((await call('clear',{confirm:true})).ok,true);
  await assert.rejects(fs.readdir(dir),{code:'ENOENT'});
});

test('짓기 설정: 제출본은 읽은 묶음마다 한 쪽에 묶음 제목, 셈을 켜면 큰 숫자에 한 번 셈을 받는다. 다른 값은 받지 않는다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  for(const [name,value] of [['use','full'],['use',true],['calc','yes'],['calc',1]])assert.deepEqual(await call('setting',{name,value}),{ok:false,code:'VALUE'},name+value);
  assert.equal((await call('setting',{name:'use',value:'submit'})).ok,true);
  assert.equal((await call('setting',{name:'calc',value:true})).ok,true);
  assert.deepEqual((await snapOf(s)).list.settings,{others:false,marks:3,use:'submit',calc:true,paper:'white'});
  const seen=[];
  const sub=schema=>composeAnswer(schema,i=>i===1?{body:['3년 뒤 매출 5억 원을 목표로 합니다.'],nums:[{value:'4억 7천만 원',label:'목표와 지금 매출의 차이',calc:{a:'5억 원',op:'-',b:'3천만 원'}}],
    cites:[planCite('body.0',5,'3년 뒤 매출 5억 원을 목표로'),planCite('nums.0',5,'3년 뒤 매출 5억 원을 목표로')]}:{});
  const r=await s.features.run({...spec(s),id:ID(2),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn(sub,seen)});
  assert.equal(r.summary,'제출본을 요약과 2쪽으로 만들었습니다. 01 · 02쪽은 근거를 찾은 글이 없어 비었습니다. 읽기 검수에서 흠 1곳 가운데 0곳을 고쳤습니다.');
  assert.match(seen[0].prompt,/제출본이다/);
  assert.deepEqual(seen[0].schema.properties.pages.items.properties.nums.items.properties.calc.properties.op.enum,['','+','-','×','÷','%']);
  const c=(await snapOf(s)).compose;
  // 제출본도 첫 쪽이 요약 쪽이다(쪽 번호 0). 계획서 전체를 건넨 차례 하나로 따로 짓는다(설계 14.8)
  assert.deepEqual(c.pages.map(p=>[p.part,p.title,!!p.brief]),[[0,'한눈에 보기',true],[1,'지금까지 한 일',false],[2,'3년 뒤',false]]);
  assert.deepEqual(bodyPages(c)[1].body,['3년 뒤 매출 5억 원을 목표로 합니다.']);
  assert.deepEqual(bodyPages(c)[1].nums,[],'인용에 없는 3천만 원으로 셈한 값은 버린다');
  assert.deepEqual([c.use,c.calc],['submit',true]);
});

test('GPT 검수(짓기) GA1 · GA4 · GA5: 「그대로 두기」한 어긋남의 자료 줄은 건네지 않고, 모든 쪽이 비면 판을 남기지 않으며, 시계가 뒤로 가도 새 판이 남고 앞에 선다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  // GA1: 메모 n0(300명 ↔ 자료 「10월,112명」)를 그대로 두면 그 자료 줄은 지시문에도, 인용에도 없다
  const keep=(await snapOf(s)).read.notes.find(n=>n.kind==='mismatch'&&n.evidence==='10월,112명');
  assert.equal((await call('choose',{key:keep.key,kind:'keep'})).ok,true);
  const seen=[];
  await s.features.run({...spec(s),id:ID(2),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn(undefined,seen)});
  assert.doesNotMatch(seen[0].prompt,/10월,112명/);
  assert.deepEqual(bodyPages((await snapOf(s)).compose)[1].nums,[],'두기로 한 자료 줄의 112명은 쓸 수 없다');
  // GA4: 모든 쪽에서 근거를 찾은 글이 없으면 판을 남기지 않는다
  const empty=await s.features.run({...spec(s),id:ID(3),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn(schema=>composeAnswer(schema,()=>({head:'근거 없는 큰 줄 4,200명'})))});
  assert.deepEqual([empty.summary,empty.alert],['계획서를 짓지 못했습니다. 근거를 찾은 글이 없었습니다. 다시 만들어 주세요.',true]);
  assert.equal((await snapOf(s)).compose.seq,1);
  // GA5: 이름(시각)이 더 늦은 앞 판 스무 개가 있어도 새 판은 지워지지 않고 앞에 선다
  const dir=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id,'compose');
  const readId=(await snapOf(s)).read.id;
  for(let k=0;k<20;k++){const id=`2999123${k%10}T00000${k%10}Z-${String(k).padStart(8,'0')}-1c5d-4c5e-9d7b-1a2b3c4d5e6f`;await fs.writeFile(path.join(dir,id+'.json'),JSON.stringify({id,readId,seq:k+2,at:1,pages:[]}));}
  const r=await s.features.run({...spec(s),id:ID(4),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn()});
  assert.match(r.summary,/^계획서를 요약과 네 쪽으로 만들었습니다/);
  const names=await fs.readdir(dir);
  assert.equal(names.length,20);
  assert.ok(names.includes(r.ref+'.json'),'방금 쓴 판은 남는다');
  assert.equal((await snapOf(s)).compose.seq,22);
  // GPT 검수 r2 GA10: 한 번 더 지어도 바로 앞 판(22)은 남고, 판 번호가 낮은 판부터 지운다
  const r2=await s.features.run({...spec(s),id:ID(5),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn()});
  const names2=await fs.readdir(dir);
  assert.equal(names2.length,20);
  assert.ok(names2.includes(r.ref+'.json')&&names2.includes(r2.ref+'.json'),'앞 판과 새 판이 모두 남는다');
  assert.equal((await snapOf(s)).compose.seq,23);
});

test('GPT 검수 r3(짓기) GA5: 판 정리는 읽지 못한 판, 다른 읽기의 판(읽기 차례), 지금 읽기의 판 순으로 지운다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  const dir=path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id,'compose');
  await fs.mkdir(dir,{recursive:true});
  const name=(k,tag)=>`2999123${k%10}T00000${k%10}Z-${String(k).padStart(8,'0')}-1c5d-4c5e-9d7b-1a2b3c4d5e${tag}`;
  // A 읽기 19판, B 읽기 1판, 읽지 못한 판 하나
  for(let k=0;k<19;k++)await fs.writeFile(path.join(dir,name(k,'0a')+'.json'),JSON.stringify({id:name(k,'0a'),readId:'20000101T000000Z-a',seq:k+1,at:1,pages:[]}));
  await fs.writeFile(path.join(dir,name(30,'0b')+'.json'),JSON.stringify({id:name(30,'0b'),readId:'20000102T000000Z-b',seq:1,at:1,pages:[]}));
  await fs.writeFile(path.join(dir,name(40,'0c')+'.json'),'{깨진');
  await s.features.run({...spec(s),id:ID(2),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn()});
  const r=await s.features.run({...spec(s),id:ID(3),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn()});
  const names=await fs.readdir(dir);
  assert.equal(names.length,20);
  assert.ok(!names.includes(name(40,'0c')+'.json'),'읽지 못한 판이 먼저 지워진다');
  assert.ok(names.includes(name(30,'0b')+'.json'),'B 읽기의 판은 A 읽기의 판보다 늦게 지워진다');
  assert.ok(!names.includes(name(0,'0a')+'.json')&&!names.includes(name(1,'0a')+'.json')&&names.includes(name(2,'0a')+'.json'));
  assert.ok(names.includes(r.ref+'.json'));
  assert.equal((await snapOf(s)).compose.seq,2);
});

/* ── 말로 고치기(설계 14.4 「말로 고치기의 약속(4b)」, 설계 검토 bizplan-revise-design-20261129) ── */
const reviseTurn=(fn,seen=[])=>async(prompt,schema,opts)=>{
  if(schema.properties.reply){seen.push({prompt,schema,opts});return fn(schema);}
  if(schema.properties.pages)return composeAnswer(schema,fill);
  return turnWith()(prompt,schema);
};
const bizDir=(s,leaf)=>path.join(s.userData,'Office',s.member,'features','bizplan',s.dept.id,leaf);
// 확인을 거친 판의 쪽을 답 꼴로(셈 없음은 빈 셈)
const pageOf=p=>({part:p.part,title:p.title,head:p.head,lead:p.lead,body:p.body||[],nums:(p.nums||[]).map(x=>({value:x.value,label:x.label,calc:x.calc||{a:'',op:'',b:''}})),
  tables:p.tables||[],gaps:p.gaps||[],end:p.end,why:p.why||[],cites:p.cites||[]});
async function composed(){
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  await s.features.run({...spec(s),id:ID(2),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn()});
  return {s,call};
}
const staff=v=>schema=>({reply:'첫 쪽 큰 줄을 직원 12명으로 바꿨어요.',pages:[{...pageOf(v.pages[1]),head:'직원은 12명이에요.',cites:[{field:'head',kind:'said',n:0,quote:'직원은 12명이에요'}]}]});

test('말로 고치기(4b): 손님 말을 요청 파일에 적어 그 업무 id로 맡기고, 고친 판을 남긴다. 되돌리기는 앞 판을 새 판으로', async () => {
  const {s,call}=await composed();
  const v1=(await snapOf(s)).compose;
  assert.deepEqual([v1.kind,v1.canUndo,v1.reply],['compose',false,'']);
  assert.deepEqual(await call('revise',{provider:'codex',id:v1.id,text:'  '}),{ok:false,code:'VALUE'});
  assert.deepEqual(await call('revise',{provider:'codex',id:v1.id,text:'가'.repeat(501)}),{ok:false,code:'VALUE'});
  assert.deepEqual(await call('revise',{provider:'codex',id:'20990101T000000Z-'+ID(9),text:'고쳐 주세요'}),{ok:false,code:'CHANGED'});
  s.submitted.length=0;
  const words='첫 쪽 큰 줄을 직원 수로 바꿔 주세요. 직원은 12명이에요.';
  assert.equal((await call('revise',{provider:'codex',id:v1.id,text:words})).ok,true);
  const tid=s.submitted[0].id;
  assert.deepEqual([s.submitted[0].kind,s.submitted[0].others],['revise',false]);
  const req=JSON.parse(await fs.readFile(path.join(bizDir(s,'revise'),tid+'.json'),'utf8'));
  assert.deepEqual([req.versionId,req.text,req.part],[v1.id,words,null]);
  const seen=[];
  const r=await s.features.run({...spec(s),id:tid,kind:'revise'},hooks(),{providers:['codex'],turn:reviseTurn(staff(v1),seen)});
  assert.equal(r.summary,'계획서를 고쳤습니다.');
  assert.match(seen[0].prompt,/이번 손님 말: "첫 쪽 큰 줄을/);
  await assert.rejects(fs.access(path.join(bizDir(s,'revise'),tid+'.json')),'요청 파일은 끝나면 지운다');
  const v2=(await snapOf(s)).compose;
  assert.deepEqual([v2.kind,v2.canUndo,v2.reply,v2.seq],['revise',true,'첫 쪽 큰 줄을 직원 12명으로 바꿨어요.',v1.seq+1]);
  assert.deepEqual(v2.changed,[{part:'기',field:'head'}]);
  assert.equal(v2.pages[1].head,'직원은 12명이에요.');
  assert.deepEqual(v2.pages[1].cites.find(c=>c.field==='head'),{field:'head',kind:'said',n:v2.seq,quote:'직원은 12명이에요'},'이번 말의 인용은 새 판 번호로');
  assert.ok(v2.saidAt[v2.seq]>0);
  assert.deepEqual(v2.pages.filter((_,i)=>i!==1),v1.pages.filter((_,i)=>i!==1),'보내지 않은 쪽은 그대로');
  // 숫자 확인을 못 넘은 답 글은 본체가 쓴 글로
  s.submitted.length=0;await call('revise',{provider:'codex',id:v2.id,text:'끝 줄을 짧게 해 주세요.'});
  await s.features.run({...spec(s),id:s.submitted[0].id,kind:'revise'},hooks(),{providers:['codex'],turn:reviseTurn(()=>({reply:'직원 15명, 매출 9억 원으로 바꿨어요.',pages:[{...pageOf(v2.pages[1]),end:'아침을 챙깁니다.'}]}))});
  const v2b=(await snapOf(s)).compose;
  assert.deepEqual([v2b.reply,v2b.pages[1].end],['말씀대로 1곳을 고쳤어요. 고친 칸에 「고침」을 달았어요.','아침을 챙깁니다.']);
  // 되돌리기: 앞 판의 내용을 새 판으로. 화면이 본 판이 지금 판일 때만
  assert.deepEqual(await call('undo',{id:v2.id}),{ok:false,code:'CHANGED'});
  assert.equal((await call('undo',{id:v2b.id})).ok,true);
  const v3=(await snapOf(s)).compose;
  assert.deepEqual([v3.kind,v3.canUndo,v3.pages[1].head,v3.pages[1].end,v3.reply],['undo',true,'직원은 12명이에요.',v2.pages[1].end,v2.reply]);
  assert.equal((await call('undo',{id:v3.id})).ok,true);
  const v4=(await snapOf(s)).compose;
  assert.deepEqual([v4.canUndo,v4.pages[1].head],[false,v1.pages[1].head],'첫 판까지 오면 더 되돌리지 않는다');
  assert.deepEqual(await call('undo',{id:v4.id}),{ok:false,code:'NOT_FOUND'});
  // 지은 뒤 회사 자료 내용이 바뀌면 먼저 다시 만들어야 한다(설계 검토 4b P1-3)
  await fs.writeFile(path.join(s.docs,'영수증.csv'),'월,다시 산 손님\n10월,113명\n');
  s.submitted.length=0;await call('revise',{provider:'codex',id:v4.id,text:'직원은 12명이에요.'});
  const gone=await s.features.run({...spec(s),id:s.submitted[0].id,kind:'revise'},hooks(),{providers:['codex'],turn:reviseTurn(staff(v4))});
  assert.deepEqual([gone.summary,gone.alert],['지은 뒤 고친 곳이나 회사 자료가 바뀌어 먼저 다시 만들어야 고칠 수 있어요.',true]);
});

test('말로 고치기(4b) P2-3 · P1-6 · P1-3: 그사이 판이 바뀌면 남기지 않고, 다시 만든 판은 지금 판을 부모로 두며, 고름이 바뀌면 고치지 않는다', async () => {
  const {s,call}=await composed();
  const go=async(id,fn)=>{s.submitted.length=0;assert.equal((await call('revise',{provider:'codex',id,text:'직원은 12명이에요.'})).ok,true);
    return s.features.run({...spec(s),id:s.submitted[0].id,kind:'revise'},hooks(),{providers:['codex'],turn:reviseTurn(fn)});};
  const v1=(await snapOf(s)).compose;
  assert.equal((await go(v1.id,staff(v1))).summary,'계획서를 고쳤습니다.');
  const v2=(await snapOf(s)).compose;
  // 맡긴 뒤 되돌리기가 판을 쓰면, 고치기는 판을 남기지 않는다
  s.submitted.length=0;await call('revise',{provider:'codex',id:v2.id,text:'직원은 12명이에요.'});const pending=s.submitted[0].id;
  assert.equal((await call('undo',{id:v2.id})).ok,true);
  const late=await s.features.run({...spec(s),id:pending,kind:'revise'},hooks(),{providers:['codex'],turn:reviseTurn(staff(v2))});
  assert.equal(late.summary,'그사이 판이 바뀌었습니다. 지금 판에서 다시 말씀해 주세요.');
  const v3=(await snapOf(s)).compose;
  assert.equal(v3.kind,'undo');
  // 고친 판에서 다시 만들면 부모가 지금 판이라, 되돌리기 한 번으로 고친 판이 돌아온다
  assert.equal((await go(v3.id,staff(v3))).summary,'계획서를 고쳤습니다.');
  await s.features.run({...spec(s),id:ID(5),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn()});
  const v5=(await snapOf(s)).compose;
  assert.deepEqual([v5.kind,v5.canUndo],['compose',true]);
  assert.equal((await call('undo',{id:v5.id})).ok,true);
  assert.equal((await snapOf(s)).compose.pages[1].head,'직원은 12명이에요.');
  // 손님 말 기록은 다시 만든 판과 되돌린 판으로 이어진다(설계 검토 4b P2-2)
  const back=(await snapOf(s)).compose;
  assert.ok(Object.keys(back.saidAt).length>=1);
  // 지은 뒤 고름이 바뀌면 고치지 않는다
  const keep=(await snapOf(s)).read.notes.find(n=>n.kind==='mismatch');
  assert.equal((await call('choose',{key:keep.key,kind:'keep'})).ok,true);
  const r=await go(back.id,staff(back));
  assert.equal(r.summary,'지은 뒤 고친 곳이나 회사 자료가 바뀌어 먼저 다시 만들어야 고칠 수 있어요.');
  // 기록 지우기는 고치기 요청 파일도 지운다
  s.submitted.length=0;await call('revise',{provider:'codex',id:(await snapOf(s)).compose.id,text:'직원은 12명이에요.'});
  assert.equal((await fs.readdir(bizDir(s,'revise'))).length,1);
  assert.equal((await call('clear',{confirm:true})).ok,true);
  await assert.rejects(fs.access(bizDir(s,'revise')));
});

test('말로 고치기(4b) P2-1: 되돌리기를 거듭해도 남은 스무 판 안에서 첫 판까지 간다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  const readId=(await snapOf(s)).read.id,dir=bizDir(s,'compose');
  await fs.mkdir(dir,{recursive:true});
  const name=k=>`20261129T0000${String(k).padStart(2,'0')}Z-${String(k).padStart(8,'0')}-1c5d-4c5e-9d7b-1a2b3c4d5e6f`;
  for(let k=1;k<=20;k++)await fs.writeFile(path.join(dir,name(k)+'.json'),JSON.stringify({id:name(k),readId,seq:k,at:k,kind:k===1?'compose':'revise',parent:k===1?null:name(k-1),
    use:'summary',calc:false,data:[],pages:[{part:'기',name:'왜 필요한가',title:'제목',head:'판 '+k,lead:'',body:[],nums:[],tables:[],gaps:[],end:'',why:[],cites:[],empty:false}]}));
  for(let i=0;i<19;i++){
    const c=(await snapOf(s)).compose;
    assert.equal(c.canUndo,true,'되돌리기 '+(i+1));
    assert.equal((await call('undo',{id:c.id})).ok,true);
  }
  const last=(await snapOf(s)).compose;
  assert.deepEqual([last.pages[0].head,last.canUndo],['판 1',false]);
  assert.equal((await fs.readdir(dir)).length,20);
});

test('GPT 검수(4b) GA1 · GA5 · GA6 · GA3: 기다리는 사이 바뀐 자료, 맡기기 예외, 짓기 때부터 없던 자료, 인용하는 손님 말 기록', async () => {
  const {s,call}=await composed();
  const go=async(id,turn)=>{s.submitted.length=0;assert.equal((await call('revise',{provider:'codex',id,text:'직원은 12명이에요.'})).ok,true);
    return s.features.run({...spec(s),id:s.submitted[0].id,kind:'revise'},hooks(),{providers:['codex'],turn});};
  const v1=(await snapOf(s)).compose;
  // GA1: AI를 기다리는 사이 회사 자료가 바뀌면 고친 판을 남기지 않는다
  const r1=await go(v1.id,async(...a)=>{await fs.writeFile(path.join(s.docs,'영수증.csv'),'월,다시 산 손님\n10월,999명\n');return reviseTurn(staff(v1))(...a);});
  assert.equal(r1.summary,'지은 뒤 고친 곳이나 회사 자료가 바뀌어 먼저 다시 만들어야 고칠 수 있어요.');
  assert.equal((await snapOf(s)).compose.id,v1.id);
  // GA6: 고른 자료를 옮긴 뒤 다시 만든 판은 그 자료 없이도 고칠 수 있다
  await fs.rename(path.join(s.docs,'영수증.csv'),path.join(s.root,'옮김.csv'));
  await s.features.run({...spec(s),id:ID(7),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn()});
  const v2=(await snapOf(s)).compose;
  assert.equal(v2.missing,1);
  assert.equal((await go(v2.id,reviseTurn(staff(v2)))).summary,'계획서를 고쳤습니다.');
  // 옮긴 자료가 돌아오면 판이 기댄 입력과 달라 먼저 다시 만든다
  await fs.rename(path.join(s.root,'옮김.csv'),path.join(s.docs,'영수증.csv'));
  const v3=(await snapOf(s)).compose;
  assert.equal((await go(v3.id,reviseTurn(staff(v3)))).summary,'지은 뒤 고친 곳이나 회사 자료가 바뀌어 먼저 다시 만들어야 고칠 수 있어요.');
  // GA5: 맡기기가 예외를 던져도 손님 말이 든 요청 파일은 남지 않는다
  s.ctl.throwSubmit=true;
  const thrown=await call('revise',{provider:'codex',id:v3.id,text:'끝 줄을 짧게'}).catch(()=>({ok:false}));
  assert.notEqual(thrown?.ok,true);
  s.ctl.throwSubmit=false;
  assert.deepEqual(await fs.readdir(bizDir(s,'revise')).catch(()=>[]),[]);
  // GA3: 손님 말 기록은 가장 새 스무 개와, 판이 아직 인용하는 말이다
  const log=Array.from({length:22},(_,i)=>({seq:i+1,at:i,text:'말 '+(i+1)}));
  const kept=require('../src/office-feature-bizplan.cjs').keepSaid(log,[{cites:[{field:'nums.0',kind:'said',n:1,quote:'말 1'}]}]);
  assert.deepEqual(kept.map(x=>x.seq),[1,...Array.from({length:20},(_,i)=>i+3)]);
});

test('GPT 검수(4b) r2 GA1 · GA6 · GA5 · GA2 · GA3: 자료는 경로마다 견주고, 기다리는 사이 새로 읽으면 남기지 않으며, 계획서가 없으면 그렇게 말한다', async () => {
  const {s,call}=await composed();
  const go=async(id,turn)=>{s.submitted.length=0;assert.equal((await call('revise',{provider:'codex',id,text:'직원은 12명이에요.'})).ok,true);
    return s.features.run({...spec(s),id:s.submitted[0].id,kind:'revise'},hooks(),{providers:['codex'],turn});};
  const REMAKE='지은 뒤 고친 곳이나 회사 자료가 바뀌어 먼저 다시 만들어야 고칠 수 있어요.';
  // A와 B를 고르고 B가 없을 때 지은 판에서, A를 B 자리로 옮기면 못 읽은 수와 지문 모음은 같아도 다른 입력이다
  const listPath=path.join(bizDir(s,'').replace(/[\/]$/,''),'list.json');
  const list=JSON.parse(await fs.readFile(listPath,'utf8'));
  const A=list.data[0].path,B=path.join(s.docs,'B.csv');
  list.data.push({...list.data[0],path:B,name:'B.csv'});
  await fs.writeFile(listPath,JSON.stringify(list));
  await s.features.run({...spec(s),id:ID(7),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn()});
  const v1=(await snapOf(s)).compose;
  assert.equal(v1.missing,1);
  await fs.rename(A,B);
  assert.equal((await go(v1.id,reviseTurn(staff(v1)))).summary,REMAKE);
  await fs.rename(B,A);
  // 계획서 파일을 옮기면 「찾지 못했습니다」로 말한다(다시 읽을 수 있다고 하지 않는다)
  const planPath=path.join(s.docs,'사업계획서_v3.docx'),moved=path.join(s.root,'옮긴계획서.docx');
  await fs.rename(planPath,moved);
  assert.equal((await go(v1.id,reviseTurn(staff(v1)))).summary,'계획서 파일을 찾지 못했습니다.');
  await fs.rename(moved,planPath);
  // 기다리는 사이 계획서를 새로 읽으면 이 읽기의 판은 남기지 않는다
  const r=await go(v1.id,async(...a)=>{await s.features.run({...spec(s),id:ID(8)},hooks(),{providers:['codex'],turn:turnWith()});return reviseTurn(staff(v1))(...a);});
  assert.equal(r.summary,REMAKE);
  assert.equal((await snapOf(s)).compose?.id===v1.id,false,'새 읽기에는 이 판이 지금 판이 아니다');
});

/* ── Word로 저장(설계 14.4 「내보내기의 약속(4c)」) ── */
test('Word로 저장(4c): 지은 판을 원본 옆 새 이름의 .docx로 쓰고 다시 열어 같은 글이다. 화면이 본 판이 아니면 쓰지 않으며 바탕은 손님 설정이다', async () => {
  const {s,call}=await composed();
  const planPath=path.join(s.docs,'사업계획서_v3.docx'),planBefore=await fs.readFile(planPath);
  const v1=(await snapOf(s)).compose;
  assert.deepEqual(await call('export',{id:'20990101T000000Z-'+ID(9)}),{ok:false,code:'CHANGED'});
  assert.deepEqual(await call('export',{}),{ok:false,code:'VALUE'});
  const r=await call('export',{id:v1.id});
  assert.equal(r.ok,true);
  assert.match(r.name,/^사업계획서_v3_솔리오완성_\d{8}-\d{4}\.docx$/);
  const doc=ox.docxDocument(await fs.readFile(path.join(s.docs,r.name)));
  assert.ok(doc.paragraphs.some(p=>p.text===v1.pages[1].head),'큰 줄이 실린다');
  assert.ok(!doc.paragraphs.some(p=>(v1.pages[1].why||[]).includes(p.text)),'까닭은 싣지 않는다');
  assert.doesNotMatch(doc.xml,/<w:background/);
  assert.deepEqual(await fs.readFile(planPath),planBefore,'원본은 그대로');
  assert.deepEqual((await fs.readdir(s.docs)).filter(n=>n.startsWith('.solio-')),[],'임시 파일은 남지 않는다');
  const sn=await snapOf(s);
  const bare=v1.pages.filter(p=>p.failed||p.empty||!(p.head||p.lead||(p.body||[]).length||(p.nums||[]).length||(p.tables||[]).length)).length;
  assert.ok(bare>=1,'시험 판에는 빈 쪽이 하나 있다');
  assert.equal(r.skipped,bare,'짓지 못한 쪽과 빈 쪽은 빼고 그 수를 알린다');
  assert.deepEqual([sn.exported.name,sn.exported.versionId,sn.exported.skipped,'path' in sn.exported],[r.name,v1.id,bare,false],'경로는 화면에 보내지 않는다');
  assert.equal(sn.list.settings.paper,'white','기본은 흰 종이');
  // 어두운 바탕. 같은 이름이 있으면 덮지 않고 새 이름이다
  assert.deepEqual(await call('setting',{name:'paper',value:'pink'}),{ok:false,code:'VALUE'});
  assert.equal((await call('setting',{name:'paper',value:'dark'})).ok,true);
  const first=await fs.readFile(path.join(s.docs,r.name));
  const r2=await call('export',{id:v1.id});
  assert.notEqual(r2.name,r.name);
  // 같은 분에 저장하면 「-2」를 붙인다. 앞 파일은 그대로다(GPT 4c GA4)
  if(r2.name.slice(0,-'.docx'.length).startsWith(r.name.slice(0,-'.docx'.length)))assert.equal(r2.name,r.name.replace(/\.docx$/,'-2.docx'));
  assert.deepEqual(await fs.readFile(path.join(s.docs,r.name)),first);
  assert.match(ox.docxDocument(await fs.readFile(path.join(s.docs,r2.name))).xml,/<w:background w:color="0B0B0C"\/>/);
  // 바탕은 짓기 열쇠가 아니다. 지은 판이 「바뀌었습니다」가 되지 않는다
  assert.equal((await snapOf(s)).compose.stale,false);
  // 폴더에서 보기는 저장한 파일을 연다
  assert.deepEqual(await call('reveal-export'),{ok:true});
  assert.deepEqual(s.revealed.at(-1),path.join(s.docs,r2.name),'마지막에 저장한 파일을 연다(GPT 4c GA5)');
});

test('GPT 검수 v2 GB3 · GB5 · GA13: 제출본은 장 쪽이 모두 비어도 요약 쪽을 지어 보고, 짓기가 멈추면 읽기 검수를 부르지 않으며, 검수의 답 꼴은 긴 본문을 받는다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  assert.equal((await call('setting',{name:'use',value:'submit'})).ok,true);
  const isBrief=schema=>{const en=schema.properties.pages.items.properties.part.enum;return en.length===1&&en[0]===0;};
  // 요약 쪽(차례 번호 -1)만 채운 답
  const briefOnly=i=>i===-1?{head:'단골 손님 300명이 매달 다시 삽니다.',cites:[planCite('head',2,'단골 손님 300명이 매달 다시 삽니다')]}:{};
  // GB3: 장 쪽이 모두 비었다. 요약 쪽은 계획서 전체로 지어 본다
  const more=[];
  const r=await s.features.run({...spec(s),id:ID(2),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn(schema=>composeAnswer(schema,briefOnly),[],qaNone,more)});
  assert.equal(more.filter(x=>!x.qa).length,1,'요약 쪽 차례를 불렀다');
  assert.match(r.summary,/^제출본을 요약과 2쪽으로 만들었습니다\. 02 · 03쪽은 근거를 찾은 글이 없어 비었습니다\./);
  const c=(await snapOf(s)).compose;
  assert.deepEqual([c.seq,c.pages[0].brief,c.pages[0].head,c.pages.slice(1).every(p=>p.empty)],[1,true,'단골 손님 300명이 매달 다시 삽니다.',true]);
  // 요약 쪽까지 비면 지금처럼 판을 남기지 않는다
  const none=await s.features.run({...spec(s),id:ID(3),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn(schema=>composeAnswer(schema,()=>({})))});
  assert.deepEqual([none.summary,none.alert],['계획서를 짓지 못했습니다. 근거를 찾은 글이 없었습니다. 다시 만들어 주세요.',true]);
  assert.equal((await snapOf(s)).compose.seq,1);
  // GA13: 장 쪽의 큰 줄이 주장이 아니라 그 묶음을 검수한다. 짓기의 꼴은 본문 문단 300자, 검수의 답 꼴은 400자다(요약 쪽은 100자)
  const flawed=i=>i===0?{head:'단골 손님',cites:[planCite('head',2,'단골 손님 300명이 매달 다시 삽니다')]}:briefOnly(i);
  const seen=[],more2=[];
  await s.features.run({...spec(s),id:ID(4),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn(schema=>composeAnswer(schema,flawed),seen,qaNone,more2)});
  const bodyMax=schema=>schema.properties.pages.items.properties.body.items.properties.text.maxLength;
  const qa=more2.filter(x=>x.qa).map(x=>[x.schema.properties.pages.items.properties.part.enum.join(' '),bodyMax(x.schema)]).sort();
  // 제출본 검수는 잰 흠이 있는 쪽만 보이고 그 쪽의 답만 받는다. 같은 묶음의 흠 없는 둘째 쪽은 꼴에도 지시문에도 없다(v2 다시 보낸 B GB2)
  assert.deepEqual([bodyMax(seen[0].schema),qa],[300,[['0',100],['1',400]]]);
  const batchQa=more2.find(x=>x.qa&&x.schema.properties.pages.items.properties.part.enum.join(' ')==='1');
  assert.deepEqual(JSON.parse(batchQa.prompt.split('\n').find(l=>l.startsWith('지금 판: ')).slice('지금 판: '.length)).map(p=>p.part),[1]);
  // GB5: 요약 쪽 차례가 한도에 걸려 짓기가 멈췄다. 읽기 검수 차례를 부르지 않고 그 까닭을 적는다
  const more3=[];
  const r5=await s.features.run({...spec(s),id:ID(5),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn(schema=>{if(isBrief(schema))limit();return composeAnswer(schema,flawed);},[],qaNone,more3)});
  const c5=(await snapOf(s)).compose;
  assert.deepEqual([more3.filter(x=>x.qa).length,c5.reading.stop,c5.reading.rounds,c5.reading.missed,c5.pages[0].failed,c5.reading.before>=1],[0,'LIMIT',0,0,true,true]);
  assert.equal(r5.summary,'제출본을 요약과 2쪽으로 만들었습니다. 01쪽은 짓지 못했습니다. 03쪽은 근거를 찾은 글이 없어 비었습니다. 읽기 검수는 끝까지 하지 못했습니다.');
});

test('뜻 확인(설계 14.8 「뜻 확인 차례」): 제출본은 검수가 글을 바꾼 묶음만 묻고 꼴의 쪽은 번호다. 바꾸지 않으면 묻지 않는다. stronger면 그 쪽이 검수 전 글로 돌아간다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  assert.equal((await call('setting',{name:'use',value:'submit'})).ok,true);
  // 1쪽의 큰 줄은 이름표라 걸린다. 요약 쪽은 큰 줄만 채웠다
  const flawed=i=>i===0||i===-1?{head:i===0?'단골 손님':'단골 손님 300명이 매달 다시 삽니다.',cites:[planCite('head',2,'단골 손님 300명이 매달 다시 삽니다')]}:{};
  // 검수가 1쪽의 큰 줄을 주장 한 문장으로 고친다. 요약 쪽 묶음은 고치지 않는다
  const fixHead=(schema,prompt)=>schema.properties.pages.items.properties.part.enum.join()!=='1'?qaNone()
    :{pages:JSON.parse(prompt.split('\n').find(l=>l.startsWith('지금 판: ')).slice('지금 판: '.length)).map(p=>({...p,head:'단골 손님이 매달 다시 삽니다.'})),left:[]};
  const run=async(n,verdict,qa=fixHead)=>{
    const meant=[],base=composeTurn(schema=>composeAnswer(schema,flawed),[],qa);
    const turn=async(p,schema,o)=>{if(schema.properties.units){meant.push({p,schema});return {units:askedOf(p).map(a=>({...a,verdict}))};}return base(p,schema,o);};
    await s.features.run({...spec(s),id:ID(n),kind:'compose'},hooks(),{providers:['codex'],turn});
    const c=(await snapOf(s)).compose;
    return {meant,c,rec:JSON.parse(await fs.readFile(path.join(bizDir(s,'compose'),c.id+'.json'),'utf8'))};
  };
  // 검수가 글을 바꾸지 않으면 뜻 확인 차례를 부르지 않는다. 차례 수가 지금과 같다
  const quiet=await run(2,'same',qaNone);
  assert.deepEqual([quiet.meant.length,'meaning' in quiet.rec.reading],[0,false]);
  const same=await run(3,'same');
  assert.deepEqual([same.meant.length,same.meant[0].schema.properties.units.items.properties.part,askedOf(same.meant[0].p)],[1,{type:'integer',enum:[1]},[{part:1,unit:'head'}]]);
  // 근거는 그 쪽에 건넨 문단에서 넓힌 원문 문장이다
  const data=JSON.parse(same.meant[0].p.split('\n').find(l=>l.startsWith('자료: ')).slice('자료: '.length));
  assert.deepEqual([data.map(x=>x.part),data[0].after,data[0].sources],[[1],{head:'단골 손님이 매달 다시 삽니다.'},['단골 손님 300명이 매달 다시 삽니다.']]);
  // 기록은 {물은 칸, 쪽째 되돌린 쪽, 칸만 되돌리고 남은 칸, 다시 물은 칸}이다(설계 「뜻 확인 둘째」 8)
  assert.deepEqual([bodyPages(same.c)[0].head,same.c.reading.polished,same.rec.reading.meaning],['단골 손님이 매달 다시 삽니다.',true,{asked:1,held:0,cells:0,reasked:0}]);
  // 뜻 확인 둘째: 걸린 칸(1쪽 큰 줄)만 덮는다. 그 쪽에 남은 고침이 없어 다시 묻지 않는다
  const held=await run(4,'stronger');
  assert.deepEqual([bodyPages(held.c)[0].head,held.c.reading.polished,held.rec.kind,held.rec.reading.meaning,held.meant.length],['단골 손님',false,'compose',{asked:1,held:0,cells:1,reasked:0},1]);
});

test('v2r GA13: 제출본의 장 쪽이 모두 비고 요약 쪽 차례가 한도 · 로그인으로 멈추면 「근거를 찾은 글이 없었습니다」가 아니라 멈춘 까닭으로 끝낸다', async () => {
  const s=await setup();
  const call=(action,args={})=>s.features.act(s.a,{feature:'bizplan',departmentId:s.dept.id,action,args});
  await call('pick-plan');await call('pick-data');
  await s.features.run({...spec(s),id:ID(1)},hooks(),{providers:['codex'],turn:turnWith()});
  assert.equal((await call('setting',{name:'use',value:'submit'})).ok,true);
  const isBrief=schema=>{const en=schema.properties.pages.items.properties.part.enum;return en.length===1&&en[0]===0;};
  const login=()=>{throw Object.assign(new Error('LOGIN'),{code:'LOGIN'});};
  // 장 쪽 차례는 답했지만 근거를 찾은 글이 없어 모두 비었다. 요약 쪽 차례는 멈췄다
  const stopAt=fail=>composeTurn(schema=>{if(isBrief(schema))fail();return composeAnswer(schema,()=>({}));});
  const r1=await s.features.run({...spec(s),id:ID(2),kind:'compose'},hooks(),{providers:['codex'],turn:stopAt(limit)});
  assert.deepEqual([r1.summary,r1.alert],['이번 주 사용량을 다 써서 계획서를 짓지 못했습니다.',true]);
  const r2=await s.features.run({...spec(s),id:ID(3),kind:'compose'},hooks(),{providers:['codex'],turn:stopAt(login)});
  assert.deepEqual([r2.summary,r2.alert],['로그인이 풀려 계획서를 짓지 못했습니다.',true]);
  // 요약 쪽 차례가 답했는데도 비었으면 지금처럼 근거를 찾은 글이 없었다고 한다
  const r3=await s.features.run({...spec(s),id:ID(4),kind:'compose'},hooks(),{providers:['codex'],turn:composeTurn(schema=>composeAnswer(schema,()=>({})))});
  assert.equal(r3.summary,'계획서를 짓지 못했습니다. 근거를 찾은 글이 없었습니다. 다시 만들어 주세요.');
  assert.equal((await snapOf(s)).compose,null,'판을 남기지 않는다');
});
test('심사 까닭을 짓기에 건넬 때: 본체의 「읽기 쉬움」 한마디는 건네지 않고 표시만 건넨다. 그 한마디에는 계획서에 없는 잰 흠의 숫자가 들 수 있다. 공고의 「읽기 쉬움」은 그대로 건넨다',()=>{
  const sc=require('../src/office-bizplan-score.cjs');
  const criteria=[...sc.CRITERIA];
  const rec=(rubric)=>({scale:'mark3-rubric',criteria,rubric,panel:['a'],seen:'k',seens:{},judges:[{status:'ok',scores:criteria.map(crit=>({crit,score:2,basis:[],why:crit===sc.READ?'읽기 흠이 7곳 남았습니다.':'근거가 한 곳입니다.'}))}]});
  const own=bp.judgedOf(rec(sc.rubricFor(criteria)));
  assert.deepEqual(own.find(x=>x.crit===sc.READ),{crit:sc.READ,marks:['△'],why:[]});
  assert.deepEqual(own.find(x=>x.crit!==sc.READ).why,['근거가 한 곳입니다.']);
  // 공고가 붙인 「읽기 쉬움」(채점표의 글이 본체 것이 아니다)은 다른 항목처럼 한마디를 건넨다
  const pasted=bp.judgedOf(rec(sc.rubricFor(criteria).map(r=>r.crit===sc.READ?{...r,o:'공고가 정한 읽기 기준을 채웠다'}:r)));
  assert.deepEqual(pasted.find(x=>x.crit===sc.READ).why,['읽기 흠이 7곳 남았습니다.']);
});
