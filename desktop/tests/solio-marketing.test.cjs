'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createOps}=require('../src/solio-ops-host.cjs');
const {build,schemas,guide,sources,regulars,results}=require('../src/solio-marketing.cjs');
const {createBook,readBook}=require('../src/solio-ops-book.cjs');
const {jpeg,render}=require('../src/solio-marketing-content.cjs');
const today='2026-12-19';
const canon={brandName:'연습 공방',products:'딸기 케이크',channels:'블로그',targetCustomers:'동네 주민',conversionGoal:'예약'};
const row={확인일:today,구분:'수요',채널:'지역 게시판',주제:'딸기 케이크',방식:'예약 가능한 곳',반응:'',주소:'https://example.org/post'};
const copy={상품:'딸기 케이크',질문:'크기를 어떻게 고를까요?',설명:'인원에 맞는 크기를 안내해 드려요.',행동:'예약 날짜를 알려 주세요.',주소:'https://example.org/order',사진:''};
const metric={실험:'첫 줄',안:'A',채널:'블로그',상품:'딸기 케이크',시작일:'2026-12-01',종료일:'2026-12-18',노출:'200',방문:'100',문의:'15',구매:'5',매출:'200000',비교확인:'예'};
const member={가명:'P0012',상품:'딸기 케이크',날짜:'2026-11-19',동의:'예',주기:'30'};
const ctx={today,canon,state:{},tables:{},files:[]};
const daily=(tables,day=today)=>build({...ctx,today:day,canon:{...canon,channels:'지역 게시판,블로그'},tables})
  .find(x=>x.id==='order-promo-daily');
const post={게시키:'m-blog-test',상품:canon.products,채널:'블로그',게시일:'2026-12-11'};
const event={게시키:post.게시키,날짜:'2026-12-18',방문:'12',체험:'0'};
const lead={건번호:'D0001',게시키:post.게시키,단계:'상담',변경일:'2026-12-17',다음확인일:today};
test('draft schedule is stable on a second run, includes three formats and crosses New Year',()=>{
  const tables={홍보소재:[copy]};
  const agenda=day=>daily(tables,day).outputs[1].bytes;
  const first=agenda('2026-12-30');
  assert.equal(first,agenda('2026-12-30'));
  assert.match(first,/2026-12-30  숏폼/);
  assert.match(first,/2027-01-01  SNS/);
  assert.match(first,/2027-01-04  블로그/);
  const tags=s=>[...s.matchAll(/\?from=(m-[a-z0-9-]+)/g)].map(m=>m[1]);
  assert.equal(new Set(tags(first)).size,3);
  assert.equal(tags(first)[1],tags(agenda('2026-12-31'))[0]);
  assert.match(daily(tables).detail,/실제 문의 기록이 없습니다/);
});
test('confirmed cases rank channels, counters alone never create a sale',()=>{
  const tables={게시기록:[post],게시반응:[event],영업진행:[lead],마케팅근거:[row]};
  const report=daily(tables).detail;
  assert.match(report,/추천 채널  블로그/);
  assert.match(report,/D0001  상담/);
  assert.match(report,/매출확인 0건/);
  assert.match(report,/방문 12회  체험 0회  연결 문의 1건/);
  const paid={...lead,단계:'매출확인',다음확인일:''};
  assert.match(daily({...tables,영업진행:[paid]}).detail,/연결 문의 1건  매출확인 1건/);
  assert.match(daily({...tables,게시기록:[post,post]}).detail,/D0001  상담  .*경로 미확인/);
  for(const suffix of ['?item=3','#x'])assert.doesNotMatch(daily({홍보소재:[{...copy,주소:copy.주소+suffix}]}).detail,/from=m-/);
  const sites=[{label:'수요 게시판',status:'ok',url:'https://example.org/post',text:'딸기 케이크 추천해 주세요'}];
  assert.match(build({...ctx,canon:{...canon,channels:'블로그,example.org'},sites}).find(x=>x.id==='order-promo-plan').detail,/우선 채널  블로그/);
  const weak=daily({...tables,영업진행:[],마케팅근거:[],게시기록:[{...post,채널:'지역 게시판'}]}).detail;
  assert.match(weak,/링크 앞에 결과 예시/);
  assert.match(weak,/실제 문의 기록이 없습니다/);
});
test('ambiguous rows, future days, duplicate keys, bad dates and private values are excluded',()=>{
  const tables={게시기록:[post],게시반응:[event,event,{...event,날짜:today},{...event,날짜:'2026-12-10'}],
    영업진행:[lead,lead,{...lead,건번호:'D0003',다음확인일:'2026-12-14'},{...lead,건번호:'010-1234-5678'}]};
  const report=daily(tables).detail;
  assert.match(report,/방문 미측정  체험 미측정  연결 문의 0건/);
  assert.doesNotMatch(report,/010-|D0001|D0003/);
  assert.match(report,/8행/);
  assert.match(daily({...tables,게시기록:[post,post]}).detail,/등록되기 전/);
  const partial=daily({게시기록:[post],게시반응:[{...event,체험:''}]}).detail;
  assert.match(partial,/방문 12회  체험 미측정/);
});
test('channel selection uses the same fallback and priority in the card and saved plan',()=>{
  const check=(channels,expected)=>{
    const plan=build({...ctx,canon:{...canon,channels},tables:{마케팅근거:[row]}})
      .find(card=>card.id==='order-promo-plan');
    for(const text of [plan.detail,plan.outputs.find(file=>file.name==='홍보 계획.txt').bytes]){
      assert.equal(text.split('\n').find(line=>line.startsWith('우선 채널  ')),'우선 채널  '+expected);
      assert.doesNotMatch(text,/undefined/);
    }
  };
  for(const value of [undefined,'','  ',',','，','/',' \r\n, / ， ','/, '.repeat(80)]){
    check(value,'고객이 질문하는 공개 채널 하나를 고르세요');
  }
  check(' , 블로그 / 사진 ， ','블로그');
  check('/, '.repeat(80)+'블로그,블로그','블로그');
  check('블로그, /\n지역 게시판，사진','지역 게시판');
  check('블로그, https://example.org','사업계획서에서 직접 확인하세요');
});
test('only recent relevant observations, no contact text or page body copied',()=>{
  const tables={마케팅근거:[row,row,...[{확인일:'2026-11-19'},{확인일:'2026-12-20'},{주제:'도서'},{주소:'https://127.0.0.1/'},{주소:'https://example.org/?a=1'}].map((r,i)=>({...row,주소:row.주소+i,...r})),
    {...row,확인일:'2026-11-20',구분:'경쟁',주소:'https://example.com/shop',반응:'0'}]};
  const sites=[{label:'수요 지역',url:'https://example.org/question',status:'ok',text:'딸기 케이크 추천해 주세요 private body'}];
  const data=sources({...ctx,tables,sites});
  assert.deepEqual([data.needs.length,data.rivals.length,data.skipped],[2,1,6]);
  assert.equal(data.needs[0].reaction,null);
  assert.equal(data.rivals[0].reaction,0);
  assert.doesNotMatch(JSON.stringify(data),/private body/);
  assert.equal(sources({...ctx,sites:[{...sites[0],label:'내 사이트'}]}).needs.length,0);
  assert.equal(sources({...ctx,canon:{products:'꽃'},sites:[{...sites[0],url:'https://www.example.org/post',text:'꽃 추천해 주세요'}]}).needs.length,1);
});
test('consent veto and last purchase apply across the entire alias',()=>{
  assert.equal(regulars([member],today).count,1);
  assert.doesNotMatch(regulars([member],today).detail,/케이크을/);
  for(const override of [{동의:'아니오'},{동의:'철회'},{동의:''},{날짜:'2026-12-18'},{날짜:'2026-11-19'},{날짜:'2026-12-32'},{가명:'실제 이름'}]){
    const result=regulars([member,{...member,날짜:'2026-09-01',...override}],today);
    assert.equal(result.count,0);
    assert.doesNotMatch(result.detail,/P0012|실제 이름/);
  }
});
test('closed, unique, aligned A and B with verified denominators only',()=>{
  const b={...metric,안:'B',구매:'8'};
  assert.match(results([b,metric],today),/B안의 방문 대비 구매율이 3.00%p/);
  for(const change of [{안:'A'},{실험:'별도'},{시작일:'2026-12-02'},{종료일:today},{채널:'다른 곳'},{비교확인:''},{노출:'2'},{방문:'99'},{방문:''},{문의:'x'},{구매:'4'},{매출:''},{구매:'16'}])
    assert.doesNotMatch(results([metric,{...b,...change}],today),/%p/);
  assert.match(results([{...metric,방문:'0',문의:'0',구매:'0',매출:'0'}],today),/계산 보류/);
});
test('old workbook opens, new workbook carries the four optional sheets',()=>{
  for(const shape of [{기존:['이름']},{기존:['이름'],...schemas}]){
    const names=new Set();
    readBook(createBook(shape,guide),{기존:['이름'],...schemas},names);
    assert.deepEqual([...names],Object.keys(shape));
  }
});
function home(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'solio-promo-test-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:3}));
  return root;
}
function put(root,k,rows){
  const cols=schemas[k];
  fs.writeFileSync(path.join(root,k+'.csv'),[cols.join(','),...rows.map(r=>cols.map(c=>r[c]).join(','))].join('\n'));
}
test('live ops host, today routing, preview, consent, local export, stale input and account switch',async t=>{
  const root=home(t),folder=path.join(root,'work');
  fs.mkdirSync(folder);
  for(const [k,v] of Object.entries({마케팅근거:[row],홍보소재:[copy],홍보성과:[metric],단골기록:[member]}))put(folder,k,v);
  let owner='sample-user',out,pick=folder;
  const api=createOps({userData:root,getAuthState:()=>({signedIn:true,account:{synk_user_id:owner},sessionGeneration:1}),
    pick:async()=>({path:pick,online:true}),open:async p=>{out=p;return '';},now:()=>new Date(2026,11,19,12),
    checkSites:async links=>links.map(s=>({...s,status:'ok',text:'딸기 케이크 추천해 주세요'})),
    readApp:async()=>({plan:{ok:true,canon:{identity:{...canon,channels:'지역 게시판\n블로그',conversionGoal:'월 매출 3000000원'}}},
      sites:{items:[{label:'수요 공방',url:'https://www.example.com/post'}]}})});
  let d=await api.snapshot();
  async function run(action,id,choice){
    d=await api.run({action,revision:d.data.revision,id,choice});
    assert.ok(d.ok,JSON.stringify(d));
  }
  await run('connect');
  const {opsBot}=await import('../renderer/solio-office-model.mjs');
  const cards=d.data.cards.filter(c=>c.id.startsWith('order-promo-'));
  assert.equal(cards.length,5);
  const plan=cards.find(c=>c.id.endsWith('-plan'));
  assert.match(plan.detail,/후보 2건/);
  assert.match(plan.detail,/월 매출 3000000원/);
  assert.match(plan.detail,/우선 채널  지역 게시판/);
  for(const c of cards)assert.equal(opsBot(c.kind,c.id),'mkt');
  const id='order-promo-copy';
  const card=()=>d.data.cards.find(c=>c.id===id);
  assert.equal(card().canExport,false);
  assert.equal(cards.find(c=>c.id.endsWith('regular')).canExport,false);
  await run('choose','order-promo-plan','start');
  await run('choose',id,'approve');
  assert.ok(card().canExport);
  const {fromOps}=await import('../renderer/solio-today-list.mjs');
  const todayRows=fromOps(d.data).items.filter(item=>item.id.startsWith('ops:order-promo-'));
  assert.equal(todayRows.length,5);
  for(const kind of ['plan','copy','results','daily']){
    const item=todayRows.find(item=>item.id.endsWith('-'+kind));
    assert.ok(item.detail.acts.some(a=>a.run?.ops?.make),kind);
  }
  await run('export',id);
  assert.equal(fs.readdirSync(out).length,3);
  assert.match(fs.readFileSync(path.join(out,'SNS.txt'),'utf8'),/크기를/);
  put(folder,'홍보소재',[{...copy,행동:'변경된 안내'}]);
  const old={action:'export',revision:d.data.revision,id};
  assert.equal((await api.run(old)).code,'STALE');
  d=await api.snapshot();assert.equal(card().canExport,false);
  await run('choose',id,'approve');
  const prior={action:'export',revision:d.data.revision,id};
  assert.equal(card().canExport,true);
  pick=path.join(root,'another');fs.mkdirSync(pick);
  put(pick,'홍보소재',[copy]);
  await run('connect');
  assert.equal(card().canExport,false);
  assert.equal((await api.run(prior)).code,'STALE');
  const image=path.join(pick,'원본','홍보');
  fs.mkdirSync(image,{recursive:true});
  fs.writeFileSync(path.join(image,'대표.JPG'),Buffer.from('ffd8ffc00011080200020003012200021101031101ffd9','hex'));
  put(pick,'홍보소재',[{...copy,사진:'대표.jpg'}]);
  d=await api.snapshot();
  assert.match(card().detail,/대표.jpg/);
  await run('choose',id,'approve');
  assert.ok(card().canExport);
  const ready={action:'export',revision:d.data.revision,id};
  assert.equal((await api.snapshot()).data.revision,ready.revision);
  owner='other-user';api.accountChanged();
  assert.equal((await api.run(ready)).code,'STALE');
  assert.doesNotMatch(JSON.stringify(await api.snapshot()),/변경된 안내|P0012/);
});
test('photo content must be explicitly identified and reconfirmed on replacement',()=>{
  const b=Buffer.from('ffd8ffc00011080200020003012200021101031101ffd9','hex');
  assert.equal(jpeg(b),true);assert.equal(jpeg(Buffer.from('not a jpeg')),false);
  assert.ok(jpeg(Buffer.from('ffd8ffffc10011080200020003012200021101031101ffd9','hex')));
  assert.equal(jpeg(Buffer.from('ffd8ffffda0011080200020003012200021101031101ffd9','hex')),false);
  const input={...ctx,tables:{홍보소재:[{...copy,사진:'대표.jpg'}]},files:[{name:'원본/홍보/대표.jpg',bytes:b}]};
  const stamp=build(input).at(-1).choices[0].value;
  const approved={...input,state:{marketingCopy:stamp}};
  assert.ok(build(approved).at(-1).make);
  b[8]=3;
  assert.equal(build(approved).at(-1).make,undefined);
});
// 배포본 시험을 요청하면 고정한 실행 파일이 없거나 다른 경우에도 설치판으로 대체하지 않는다.
function testEncoder(){
  const {createFfmpeg}=require('../src/solio-shortform-render.cjs');
  const win=process.platform==='win32',dir=path.resolve(__dirname,'../build/shortform-ffmpeg');
  if(process.env.SOLIO_TEST_MEDIA){
    const ext=win?'.exe':'',pins=JSON.parse(fs.readFileSync(path.join(dir,'pin.json'),'utf8'));
    return createFfmpeg({pins,licenses:pins.licenses,ffmpegPath:path.join(dir,'ffmpeg'+ext),ffprobePath:path.join(dir,'ffprobe'+ext)});
  }
  // wide-tests가 설치한 FFmpeg로 합성한다. 경로와 해시 확인은 숏폼 합성 시험과 같다.
  const find=name=>fs.realpathSync(require('node:child_process').execFileSync(win?'where.exe':'which',[name],{encoding:'utf8',windowsHide:true}).split(/\r?\n/)[0].trim());
  const hash=file=>require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const ffmpegPath=find('ffmpeg'),ffprobePath=find('ffprobe');
  return createFfmpeg({ffmpegPath,ffprobePath,pins:{ffmpeg:hash(ffmpegPath),ffprobe:hash(ffprobePath)},licenses:['GPL','LGPL']});
}
test('encoder renders three cards and a silent 15s MP4 from a generated solid test swatch',async t=>{
  const root=home(t),ff=testEncoder();
  await ff.ffmpeg(['-f','lavfi','-i','color=c=navy:s=900x1200','-frames:v','1','-update','1','test.jpg'],{cwd:root});
  const files=await render(ff,fs.readFileSync(path.join(root,'test.jpg')),[copy.질문,copy.설명,copy.행동],new AbortController().signal);
  assert.equal(files.length,4);assert.ok(files.slice(0,3).every(f=>jpeg(f.bytes)));
  fs.writeFileSync(path.join(root,'out.mp4'),files.at(-1).bytes);
  const r=await ff.ffprobe(['-show_entries','stream=width,height,nb_frames,duration','-of','json','out.mp4'],{cwd:root});
  const {streams}=JSON.parse(r.stdout);
  assert.deepEqual(streams.map(s=>[s.width,s.height,+s.nb_frames,+s.duration]),[[1080,1920,450,15]]);
});
