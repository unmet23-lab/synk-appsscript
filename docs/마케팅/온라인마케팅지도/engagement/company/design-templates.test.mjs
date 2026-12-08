// 솔리오 디자인부 공동 템플릿 1단계 회사 서버 시험(docs/설계_솔리오_디자인부_공동템플릿_20261208.md 12.1절 1항).
// 자료는 모두 지어낸 것이다. 바깥 사이트 · 실제 로그인 서버는 부르지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join,dirname,resolve,basename} from 'node:path';
import {Store} from './store.mjs';
import {createCollectedService,COLLECTED_KINDS,DESIGN_TEMPLATE_KINDS as KINDS,designMetaOf,designSourceKey,designTemplateIdOf} from './collected.mjs';
import {createCollectedRoutes} from './collected-routes.mjs';
import {createDesignTemplatesService,designTemplateDto,designSafeUrl,designSensitiveName,designRealDay,designRowSnapshot,DESIGN_CONTROL,DESIGN_SECRET,DESIGN_TEMPLATE_LIMITS} from './design-templates.mjs';
import {createDesignTemplatesRoutes,ifNoneMatchHits,DESIGN_TEMPLATES_NATIVE_PATH} from './design-templates-routes.mjs';
import {createNativeBearerIdentity,NATIVE_ENTRY_IDENTITY} from './entry-destinations.mjs';
import {createCompanyApp} from './server.mjs';

const ORIGIN='https://workspace.example.test';
const ALICE='11111111-1111-4111-8111-111111111111',BOB='22222222-2222-4222-8222-222222222222';
const REQ=n=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;
const DAY_MS=86400000;

function fixture(t){
  const directory=mkdtempSync(join(tmpdir(),'synk-design-tpl-')),store=new Store(directory);
  let now=Date.parse('2026-12-08T05:00:00.000Z');
  const clock=()=>new Date(now).toISOString();
  const collected=createCollectedService({store,clock,sessionAlive:()=>true});
  const design=createDesignTemplatesService({store,collected,clock});
  const admin=store.createUser({email:'admin@example.test',name:'Admin',role:'admin'}),member=store.createUser({email:'member@example.test',name:'Member',role:'member'});
  const ctx=(session='browser')=>({session,expiresAt:new Date(now+7*DAY_MS).toISOString()});
  const tool=()=>ctx('pc-tool');
  t.after(()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  const f={store,collected,design,admin,member,ctx,tool,clock,advance:ms=>{now+=ms;},
    meta:()=>designMetaOf(store),
    // 수집 도구 세션(pc-tool)으로 디자인 참고 판을 올린다(지금 제외 목록 번호를 실어서)
    upload:rows=>{now+=1000;return collected.snapshot(admin,'design',{version:1,generatedAt:clock(),rows,expectedExclusionsSeq:designMetaOf(store).exclusionsSeq},tool());},
    save:(input,c=ctx())=>design.save(admin,input,c),
    toggle:(input,c=ctx())=>design.toggle(admin,input,c),
    remove:(input,c=ctx())=>design.remove(admin,input,c),
    restore:(input,c=ctx())=>design.restore(admin,input,c),
    purge:(input,c=ctx())=>design.purge(admin,input,c),
    purgeEx:(input,c=ctx())=>design.purgeExclusions(admin,input,c),
    reorder:(input,c=ctx())=>design.reorder(admin,input,c),
    item:id=>store.get(KINDS.items,id),
    source:id=>store.get(KINDS.deleted,designSourceKey(id))};
  return f;
}
const row=(id,over={})=>({id,title:'Garcy Studio',url:`https://www.awwwards.com/sites/${id.split(':')[1]||'x'}`,source:'Awwwards 오늘의 사이트',collectedAt:'2026-12-05',firstSeenAt:'2026-12-05',
  facts:[{label:'제목 글꼴',value:'Inter 72px · 굵기 700'}],readme:null,take:{where:'랜딩 첫 화면',how:'큰 제목',gain:'',cost:'',risk:''},reviewers:['SOL'],localPath:'',...over});
const blueprint=(over={})=>({layoutArchetype:'editorial-showcase',sectionFlow:['단일 대형 제목과 행동 단추 하나','대표 작업 2열 비대칭 격자','하단 문의 및 예약 영역'],
  visualSystem:{surfaceTone:'light',density:'airy',radiusStyle:'sharp',paletteHint:{surface:'#FAF9F6',ink:'#141413',accent:'#C85A32'}},
  typography:{heroScale:'큰 제목 강조',bodyReadability:'본문 16px 이상',hierarchyNote:''},designRules:{adopt:['첫 화면에 제목 하나만'],avoid:['긴 등장 애니메이션']},...over});
const fields=(over={})=>({title:'에디토리얼 스튜디오 쇼케이스',summary:'큰 제목과 넉넉한 여백으로 대표 작업을 보여 주는 구성',siteTypes:['brand','portfolio'],moodTags:['에디토리얼'],blueprint:blueprint(),...over});
const fill=(n,c='가')=>c.repeat(n);
// 글자 칸을 한글로 가득 채운 설계도(정상 입력 한도 안). 최악 모양 1건이 6KB를 넘는다.
const hugeFields=i=>({title:fill(56)+String(i).padStart(4,'0'),summary:fill(140),siteTypes:['brand','product','service','portfolio'],moodTags:Array.from({length:6},()=>fill(20)),
  blueprint:{layoutArchetype:fill(60),sectionFlow:Array.from({length:8},()=>fill(60)),visualSystem:{surfaceTone:'mixed',density:'compact',radiusStyle:'pill',paletteHint:{surface:'#FFFFFF',ink:'#000000',accent:'#123456'}},
    typography:{heroScale:fill(100),bodyReadability:fill(100),hierarchyNote:fill(100)},designRules:{adopt:Array.from({length:4},()=>fill(140)),avoid:Array.from({length:4},()=>fill(140))}}});
const worstBytes=(input,id='tpl_cur_000000000000')=>Buffer.byteLength(JSON.stringify(designTemplateDto({id,...input,targets:['homepage'],provenance:{origin:'SYNK 큐레이션',collectedAt:'2026-12-08'},publishedAt:'2026-12-08T05:00:00.000Z'},{worst:true})));
// 6KB 바로 아래(target 바이트 이하)로 맞춘 한글 설계도
function nearCap(i,target=6000){
  const out=hugeFields(i);
  // 선택 칸부터 비우고, 그래도 크면 가져올 점 · 피할 점의 뒤쪽 줄을 줄인다(필수 1줄씩은 남긴다).
  // 한 칸을 다 비워도 목표에 못 미치면 다음 칸으로 넘어가므로 끝없이 돌지 않는다.
  const rules=out.blueprint.designRules;
  const slots=[[out.blueprint.typography,'hierarchyNote'],[out.blueprint.typography,'bodyReadability'],
    [rules.avoid,3],[rules.adopt,3],[rules.avoid,2],[rules.adopt,2]];
  for(const [holder,key] of slots){
    if(worstBytes(out)<=target)break;
    // 반씩 잘라 빠르게 맞춘다
    let lo=0,hi=holder[key].length;const full=holder[key];
    while(lo<hi){const mid=(lo+hi+1)>>1;holder[key]=full.slice(0,mid);if(worstBytes(out)<=target)lo=mid;else hi=mid-1;}
    holder[key]=full.slice(0,lo);
  }
  // 빈 줄은 규격(각 1~140자) 밖이므로 뺀다(빼면 더 작아질 뿐이다)
  rules.adopt=rules.adopt.filter(Boolean);rules.avoid=rules.avoid.filter(Boolean);
  assert.ok(worstBytes(out)<=target,'nearCap reaches its target');
  return out;
}
const manual=(f,n,over={},c)=>f.save({sourceId:null,requestId:REQ(n),...fields(over)},c).item;
const many=(f,n)=>f.store.transaction(()=>{for(let i=0;i<n;i++)f.store.put(KINDS.deleted,designSourceKey('filler:'+i),{version:1,sourceId:'filler:'+i,templateId:null,active:true,revision:1,deletedAt:'2026-01-01T00:00:00.000Z',deletedBy:'x',restoredAt:null,reason:'',rowSnapshot:{title:'x',source:'',url:'',collectedAt:'2026-01-01',summary:'',facts:[],take:{where:'',how:'',gain:'',cost:'',risk:''}}});});

test('제어 문자 · 비밀값 꼴은 솔리오 PC 앱(solio-member-file.cjs의 CONTROL · SECRET)과 한 글자도 다르지 않다',()=>{
  // 모노레포 · 격리 배포 컨테이너(/candidate/) 양쪽에서 항상 확정 패턴(source · flags · 65,536자 · 대표 표본)을 먼저 검증한다
  const EXPECTED_CONTROL=/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/;
  const EXPECTED_SECRET=/(?:^|[^A-Za-z0-9])(?:sk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10,})|-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/;
  assert.equal(DESIGN_CONTROL.source,EXPECTED_CONTROL.source);assert.equal(DESIGN_CONTROL.flags,'');
  assert.equal(DESIGN_SECRET.source,EXPECTED_SECRET.source);assert.equal(DESIGN_SECRET.flags,'');
  for(let code=0;code<=0xffff;code++){const ch=String.fromCharCode(code);if(DESIGN_CONTROL.test(ch)!==EXPECTED_CONTROL.test(ch))assert.fail('CONTROL snapshot differs at U+'+code.toString(16));}
  for(const ch of ['\u0000','\u007f','\u200b','\u202e','\ufeff'])assert.equal(DESIGN_CONTROL.test(ch),true);
  assert.equal(DESIGN_CONTROL.test('안전한 디자인 설명 123'),false);
  for(const sample of ['sk-ant-api03-'+'a'.repeat(24),'AIza'+'0'.repeat(32),'ghp_'+'a'.repeat(24),'AKIA'+'A'.repeat(16),'xoxb-'+'a'.repeat(12),'-----BEGIN PRIVATE KEY-----'])assert.equal(DESIGN_SECRET.test(sample),true);
  assert.equal(DESIGN_SECRET.test('안전한 디자인 설명'),false);

  // 회사 서버 격리 배포 컨테이너(/candidate/)만 release-manifest.json이 있고 desktop/src/solio-member-file.cjs가 빠진다.
  // 일반 저장소 · CI에서는 solio-member-file.cjs가 옮겨지거나 지워지면 조용히 우회하지 않고 즉시 실패한다.
  const repoRoot=new URL('../../../../../',import.meta.url);
  const memberFile=new URL('desktop/src/solio-member-file.cjs',repoRoot);
  if(existsSync(new URL('release-manifest.json',repoRoot))&&!existsSync(memberFile))return;

  const app=createRequire(import.meta.url)('../../../../../desktop/src/solio-member-file.cjs');
  assert.equal(DESIGN_SECRET.source,app.SECRET.source);assert.equal(DESIGN_SECRET.flags,app.SECRET.flags);
  for(let code=0;code<=0xffff;code++){const ch=String.fromCharCode(code);if(DESIGN_CONTROL.test(ch)!==app.CONTROL.test(ch))assert.fail('CONTROL differs at U+'+code.toString(16));}
  // 줄 번호에 기대지 않는다(GPT 6.2 SOL MAX GF6): 원문에서 선언 줄을 찾아 꼴 글자를 그대로 견준다
  const source=readFileSync(memberFile,'utf8').split(/\r?\n/);
  const declared=name=>{const lines=source.filter(line=>line.startsWith(`const ${name} = `));assert.equal(lines.length,1,name);return lines[0];};
  assert.equal(declared('CONTROL'),`const CONTROL = /${DESIGN_CONTROL.source}/;`);
  assert.equal(declared('SECRET'),`const SECRET = /${DESIGN_SECRET.source}/;`);
});

test('글 칸은 UTF-16 길이 · 제어 문자 · 짝 없는 대리 문자 · 비밀값을 막고, targets · paletteHint · sourceUrl · provenance는 정해진 꼴만 받는다',t=>{
  const f=fixture(t);
  const bad=[{title:''},{title:fill(61)},{title:'두\n줄'},{title:'x​'},{title:'x\uD800'},{summary:fill(141)},{summary:'키 sk-ant-'+'a'.repeat(30)},{siteTypes:['brand','brand']},{siteTypes:['shop']},
    {moodTags:Array.from({length:7},()=>'a')},{moodTags:[fill(21)]},{targets:['branding']},{targets:['homepage','branding']},{targets:[]},
    {blueprint:blueprint({sectionFlow:Array.from({length:9},()=>'a')})},{blueprint:blueprint({visualSystem:{surfaceTone:'neon',density:'airy',radiusStyle:'soft'}})},
    {blueprint:blueprint({visualSystem:{surfaceTone:'light',density:'airy',radiusStyle:'soft',paletteHint:{surface:'#FFF'}}})},
    {blueprint:blueprint({visualSystem:{surfaceTone:'light',density:'airy',radiusStyle:'soft',paletteHint:{brand:'#FFFFFF'}}})},
    {blueprint:{...blueprint(),extra:1}},{blueprint:blueprint({designRules:{adopt:Array.from({length:5},()=>'a'),avoid:[]}})},
    {sourceUrl:'https://evil.example/'},{provenance:{origin:'x',collectedAt:'2026-12-08'}},{adminNote:'-----BEGIN PRIVATE KEY-----'}];
  bad.forEach((over,i)=>assert.throws(()=>f.save({sourceId:null,requestId:REQ(900+i),...fields(),...over}),{status:400,code:'SYNK_DESIGN_TPL_INVALID'},JSON.stringify(over).slice(0,60)));
  assert.equal(f.store.count(KINDS.items),0,'refused saves leave nothing behind');
  // targets를 빼면 homepage, 명시는 homepage 하나만. 서버가 sourceUrl · provenance를 채운다.
  const made=manual(f,1);
  assert.deepEqual(made.targets,['homepage']);assert.equal(made.sourceUrl,null);assert.deepEqual(made.provenance,{origin:'SYNK 큐레이션',collectedAt:'2026-12-08'});
  assert.match(made.id,/^tpl_cur_[0-9a-f]{12}$/);
  assert.deepEqual(manual(f,2,{targets:['homepage']}).targets,['homepage']);
  assert.throws(()=>f.save({sourceId:null,...fields()}),{status:400,code:'SYNK_DESIGN_TPL_INVALID'},'requestId is required for manual saves');
});

test('게시 게이트: 7대 완성도(422 + missingFields), 이미 게시한 항목의 저장도 다시 보고, publish:false는 400, 삭제된 항목의 저장 · 전환은 409',t=>{
  const f=fixture(t);
  const draft=manual(f,1,{summary:'',siteTypes:[],blueprint:blueprint({layoutArchetype:'',sectionFlow:['하나'],typography:{heroScale:'',bodyReadability:'',hierarchyNote:''},designRules:{adopt:[],avoid:[]}})});
  assert.equal(draft.status,'draft','a draft needs no completeness');
  const incomplete=(()=>{try{f.toggle({id:draft.id,expectedRevision:draft.revision,action:'publish'});}catch(error){return error;}})();
  assert.equal(incomplete.status,422);assert.equal(incomplete.code,'SYNK_DESIGN_TPL_INCOMPLETE');
  assert.deepEqual(incomplete.missingFields,['summary','siteTypes','blueprint.layoutArchetype','blueprint.sectionFlow','blueprint.typography.heroScale','blueprint.designRules.adopt','blueprint.designRules.avoid']);
  assert.throws(()=>f.save({id:draft.id,expectedRevision:draft.revision,publish:true,title:draft.title}),{status:422,code:'SYNK_DESIGN_TPL_INCOMPLETE'});
  assert.throws(()=>f.save({sourceId:null,requestId:REQ(2),...fields({summary:''}),publish:true}),{status:422,code:'SYNK_DESIGN_TPL_INCOMPLETE'});
  const live=f.save({id:draft.id,expectedRevision:draft.revision,...fields(),publish:true}).item;
  assert.equal(live.status,'published');assert.equal(live.publishedAt,f.clock());
  // 게시 중인 항목의 저장도 완성도를 다시 본다
  assert.throws(()=>f.save({id:live.id,expectedRevision:live.revision,blueprint:blueprint({designRules:{adopt:['a'],avoid:[]}})}),e=>e.status===422&&e.missingFields.join()==='blueprint.designRules.avoid');
  assert.throws(()=>f.save({id:live.id,expectedRevision:live.revision,publish:false}),{status:400});
  assert.equal(f.item(live.id).revision,live.revision,'refused saves do not move the revision');
  const gone=f.remove({id:live.id,expectedRevision:live.revision}).item;
  assert.equal(gone.status,'deleted');
  assert.throws(()=>f.save({id:gone.id,expectedRevision:gone.revision,title:'다시'}),{status:409,code:'SYNK_DESIGN_TPL_DELETED'});
  for(const action of ['publish','unpublish','pin','unpin'])assert.throws(()=>f.toggle({id:gone.id,expectedRevision:gone.revision,action}),{status:409,code:'SYNK_DESIGN_TPL_DELETED'});
  assert.throws(()=>f.save({id:draft.id,expectedRevision:999,title:'x'}),{status:409,code:'SYNK_DESIGN_TPL_DELETED'});
});

test('catalogRevision · etag는 고객 DTO가 실제로 바뀔 때만 바뀌고(초안 수정 · 게시 항목 관리자 메모만 수정은 그대로), 판 번호 v1을 담는다',t=>{
  const f=fixture(t);
  const start=f.meta();
  const draft=manual(f,1);
  const m1=f.meta();
  assert.equal(m1.catalogRevision,start.catalogRevision);assert.match(m1.etag,/^"dtpl-v1-0-[0-9a-f]{16}"$/);
  const edited=f.save({id:draft.id,expectedRevision:draft.revision,title:'초안 이름 바꿈'}).item;
  assert.ok(edited.revision>draft.revision);assert.equal(f.meta().etag,m1.etag,'draft edits do not touch the catalog');
  const live=f.toggle({id:draft.id,expectedRevision:edited.revision,action:'publish'}).item;
  const m2=f.meta();
  assert.equal(m2.catalogRevision,1);assert.notEqual(m2.etag,m1.etag);assert.match(m2.etag,/^"dtpl-v1-1-[0-9a-f]{16}"$/);
  const noted=f.save({id:live.id,expectedRevision:live.revision,adminNote:'스튜디오 기본 추천용'}).item;
  const m3=f.meta();
  assert.equal(noted.adminNote,'스튜디오 기본 추천용');assert.ok(m3.nextSeq>m2.nextSeq);assert.ok(noted.revision>live.revision);
  assert.deepEqual([m3.catalogRevision,m3.etag,m3.updatedAt],[m2.catalogRevision,m2.etag,m2.updatedAt],'an admin note alone never changes the customer catalog');
  f.advance(1000);
  const renamed=f.save({id:live.id,expectedRevision:noted.revision,title:'새 이름'}).item;
  assert.equal(f.meta().catalogRevision,2);assert.notEqual(f.meta().etag,m3.etag);
  f.toggle({id:live.id,expectedRevision:renamed.revision,action:'unpublish'});
  assert.equal(f.meta().catalogRevision,3);assert.equal(f.meta().publishedCount,0);
});

test('최악 모양 1건 6KB(한글 정상 입력으로 422)와 전체 300KB(6KB 가까운 51~52건에서 409)에 실제로 닿는다',t=>{
  const f=fixture(t);
  assert.ok(worstBytes(hugeFields(0))>DESIGN_TEMPLATE_LIMITS.itemBytes,'a full Korean blueprint is over 6KB in its worst shape');
  const big=(()=>{try{f.save({sourceId:null,requestId:REQ(1),...hugeFields(0),publish:true});}catch(error){return error;}})();
  assert.equal(big.status,422);assert.equal(big.code,'SYNK_DESIGN_TPL_ITEM_TOO_BIG');assert.ok(big.itemBytes>6144);
  // 같은 크기도 초안으로는 둘 수 있다(게시할 때만 잰다)
  const kept=f.save({sourceId:null,requestId:REQ(2),...hugeFields(0)}).item;
  assert.throws(()=>f.toggle({id:kept.id,expectedRevision:kept.revision,action:'publish'}),{status:422,code:'SYNK_DESIGN_TPL_ITEM_TOO_BIG'});
  let published=0,refused=null;
  for(let i=1;i<=60&&!refused;i++){
    try{f.save({sourceId:null,requestId:REQ(100+i),...nearCap(i),publish:true});published++;}
    catch(error){refused=error;}
  }
  assert.ok(refused,'the 300KB gate is reached before 60 items');
  assert.equal(refused.status,409);assert.equal(refused.code,'SYNK_DESIGN_TPL_CATALOG_TOO_BIG');
  assert.ok(published>=50&&published<=52,`stopped after ${published} items of ~6KB`);
  assert.ok(f.meta().catalogBytes<=DESIGN_TEMPLATE_LIMITS.catalogBytes);assert.equal(f.meta().publishedCount,published);
  // 고정(pinned:true · 짧은 pinOrder)은 최악 모양보다 짧아 300KB를 넘지 않는다
  const first=f.design.curation(f.admin,f.ctx()).items.find(item=>item.status==='published');
  f.toggle({id:first.id,expectedRevision:first.revision,action:'pin'});
  assert.ok(f.meta().catalogBytes<=DESIGN_TEMPLATE_LIMITS.catalogBytes);
});

test('상한: 게시 60 · 고정 12 · 템플릿 원장 300(삭제 포함, 꽉 차면 409)',t=>{
  const f=fixture(t);
  const ids=[];
  for(let i=0;i<60;i++)ids.push(f.save({sourceId:null,requestId:REQ(i),...fields({title:'템플릿 '+i}),publish:true}).item);
  assert.throws(()=>f.save({sourceId:null,requestId:REQ(60),...fields(),publish:true}),{status:409,code:'SYNK_DESIGN_TPL_PUBLISHED_FULL'});
  const spare=f.save({sourceId:null,requestId:REQ(61),...fields()}).item;
  assert.throws(()=>f.toggle({id:spare.id,expectedRevision:spare.revision,action:'publish'}),{status:409,code:'SYNK_DESIGN_TPL_PUBLISHED_FULL'});
  for(let i=0;i<12;i++)f.toggle({id:ids[i].id,expectedRevision:f.item(ids[i].id).revision,action:'pin'});
  assert.throws(()=>f.toggle({id:ids[12].id,expectedRevision:f.item(ids[12].id).revision,action:'pin'}),{status:409,code:'SYNK_DESIGN_TPL_PINNED_FULL'});
  assert.equal(f.meta().pinnedCount,12);
  // 원장 300: 지운 템플릿도 자리를 차지한다
  f.store.transaction(()=>{for(let i=f.store.count(KINDS.items);i<300;i++)f.store.put(KINDS.items,'tpl_fill_'+i,{version:1,id:'tpl_fill_'+i,sourceId:null,status:'deleted',revision:1,pinned:false,pinOrder:null});});
  const before=f.meta().nextSeq;
  assert.throws(()=>f.save({sourceId:null,requestId:REQ(999),...fields()}),{status:409,code:'SYNK_DESIGN_TPL_STORAGE_FULL'});
  assert.equal(f.meta().nextSeq,before,'a refused save is rolled back whole');
});

test('수동 등록은 requestId로 멱등이다: 같은 본문 재전송은 200 · 중복 0, 다른 본문 · purge 뒤 재전송은 409',t=>{
  const f=fixture(t);
  const first=f.save({sourceId:null,requestId:REQ(1),...fields()});
  assert.equal(first.duplicate,false);
  const again=f.save({sourceId:null,requestId:REQ(1).toUpperCase(),...fields()});
  assert.equal(again.duplicate,true);assert.equal(again.item.id,first.item.id);assert.equal(f.store.count(KINDS.items),1);
  assert.throws(()=>f.save({sourceId:null,requestId:REQ(1),...fields({title:'다른 이름'})}),{status:409,code:'SYNK_DESIGN_TPL_CONFLICT'});
  assert.deepEqual(f.store.get(KINDS.idempotency,REQ(1)).templateId,first.item.id);
  const gone=f.remove({id:first.item.id,expectedRevision:first.item.revision}).item;
  f.purge({id:gone.id,expectedRevision:gone.revision});
  assert.throws(()=>f.save({sourceId:null,requestId:REQ(1),...fields()}),{status:409,code:'SYNK_DESIGN_TPL_CONFLICT'});
  assert.equal(f.store.count(KINDS.items),0);
});

test('수집 줄 승격은 지금 판에 있는 줄만, 출처 주소 · 출처 이름은 서버가 채우고, 같은 출처는 결정론적 id 하나다',t=>{
  const f=fixture(t);
  f.upload([row('awwwards:garcy-studio'),row('awwwards:other',{source:'',collectedAt:'2026-12-01'})]);
  assert.throws(()=>f.save({sourceId:'awwwards:not-on-board',...fields()}),{status:409,code:'SYNK_COLLECTED_ROW_CHANGED'});
  assert.throws(()=>f.remove({sourceId:'awwwards:not-on-board',baseSeq:f.meta().nextSeq}),{status:409,code:'SYNK_COLLECTED_ROW_CHANGED'});
  const promoted=f.save({sourceId:'awwwards:garcy-studio',...fields(),publish:true}).item;
  assert.equal(promoted.id,designTemplateIdOf('awwwards:garcy-studio'));assert.match(promoted.id,/^tpl_[0-9a-f]{16}$/);
  assert.equal(promoted.sourceUrl,'https://www.awwwards.com/sites/garcy-studio');
  assert.deepEqual(promoted.provenance,{origin:'Awwwards 오늘의 사이트',collectedAt:'2026-12-05'});
  assert.equal(f.save({sourceId:'awwwards:other',...fields()}).item.provenance.origin,'SYNK 수집');
  // 이미 있는 결정론적 템플릿에 sourceId만으로 저장하면 충돌(구 화면 새로고침 유도)
  assert.throws(()=>f.save({sourceId:'awwwards:garcy-studio',...fields()}),{status:409,code:'SYNK_DESIGN_TPL_CONFLICT'});
  // 수정 저장은 출처 · 출처 주소 · 출처 이름을 바꾸지 않는다
  f.upload([row('awwwards:garcy-studio',{source:'바뀐 곳',url:'https://changed.example/'})]);
  const edited=f.save({id:promoted.id,sourceId:'awwwards:garcy-studio',expectedRevision:promoted.revision,title:'새 이름'}).item;
  assert.deepEqual([edited.sourceId,edited.sourceUrl,edited.provenance],[promoted.sourceId,promoted.sourceUrl,promoted.provenance]);
  assert.throws(()=>f.save({id:promoted.id,sourceId:'awwwards:other',expectedRevision:edited.revision,title:'x'}),{status:400});
});

test('삭제된 템플릿에 sourceId만으로 저장하면 CONFLICT가 먼저, 미등록 삭제 출처에 게시 저장은 DELETED',t=>{
  const f=fixture(t);
  f.upload([row('awwwards:a'),row('awwwards:b')]);
  const a=f.save({sourceId:'awwwards:a',...fields()}).item;
  f.remove({sourceId:'awwwards:a',expectedRevision:a.revision});
  assert.throws(()=>f.save({sourceId:'awwwards:a',...fields(),publish:true}),{status:409,code:'SYNK_DESIGN_TPL_CONFLICT'});
  f.remove({sourceId:'awwwards:b',baseSeq:f.meta().nextSeq});
  assert.throws(()=>f.save({sourceId:'awwwards:b',...fields(),publish:true}),{status:409,code:'SYNK_DESIGN_TPL_DELETED'});
  assert.throws(()=>f.save({sourceId:'awwwards:b',...fields()}),{status:409,code:'SYNK_DESIGN_TPL_DELETED'});
});

test('{ sourceId, expectedRevision } 삭제는 템플릿과 차단 원장을 함께 바꾸고, 복원은 템플릿 판 번호로 초안이 된다',t=>{
  const f=fixture(t);
  f.upload([row('awwwards:a')]);
  const a=f.save({sourceId:'awwwards:a',...fields(),publish:true}).item;
  assert.throws(()=>f.remove({sourceId:'awwwards:a'}),{status:409,code:'SYNK_DESIGN_TPL_CONFLICT'},'expectedRevision is required once a template exists');
  assert.throws(()=>f.remove({sourceId:'awwwards:a',expectedRevision:a.revision-1}),{status:409,code:'SYNK_DESIGN_TPL_CONFLICT'});
  const catalogBefore=f.meta().catalogRevision,exclusionsBefore=f.meta().exclusionsSeq;
  const done=f.remove({sourceId:'awwwards:a',expectedRevision:a.revision,reason:'톤이 맞지 않음'});
  const tpl=f.item(a.id),src=f.source('awwwards:a');
  assert.deepEqual([tpl.status,tpl.pinned,tpl.pinOrder,tpl.deletedReason],['deleted',false,null,'톤이 맞지 않음']);
  assert.deepEqual([src.active,src.templateId,src.reason],[true,a.id,'톤이 맞지 않음']);
  assert.ok(src.revision>tpl.revision);assert.equal(f.meta().exclusionsSeq,src.revision);assert.ok(f.meta().exclusionsSeq>exclusionsBefore);
  assert.equal(f.meta().catalogRevision,catalogBefore+1,'a published template leaves the catalog at once');
  assert.equal(done.deletedSource.preview.title,'Garcy Studio');
  // 복원은 템플릿이 있으면 템플릿 판 번호로만 맞춘다(차단 원장 번호로는 안 된다)
  assert.throws(()=>f.restore({sourceId:'awwwards:a',expectedRevision:src.revision}),{status:409,code:'SYNK_DESIGN_TPL_CONFLICT'});
  const back=f.restore({sourceId:'awwwards:a',expectedRevision:tpl.revision}).item;
  assert.deepEqual([back.status,back.id,back.title],['draft',a.id,a.title]);
  const after=f.source('awwwards:a');
  assert.deepEqual([after.active,after.templateId],[false,a.id]);assert.equal(f.meta().exclusionsSeq,after.revision);
  assert.equal(f.meta().publishedCount,0,'restore never publishes by itself');
});

test('purge: 비연결 3,000 상한을 보고, 통과하면 차단의 templateId만 비우며, 복원은 8KB 한 줄 그림으로 초안을 다시 만든다(원장 300이면 전체 롤백)',t=>{
  const f=fixture(t);
  const secretTitle='ghp_'+'A'.repeat(30);
  f.upload([row('awwwards:a',{title:'가'.repeat(70)}),row('awwwards:s',{title:secretTitle,facts:Array.from({length:16},(_,i)=>({label:'칸'+i,value:'값'.repeat(300)})),take:{where:'w'.repeat(600),how:'h'.repeat(600),gain:'g'.repeat(600),cost:'c'.repeat(600),risk:'r'.repeat(600)}})]);
  const a=f.save({sourceId:'awwwards:a',title:'승격 템플릿'}).item;
  const gone=f.remove({id:a.id,expectedRevision:a.revision}).item;
  assert.throws(()=>f.purge({id:a.id,expectedRevision:a.revision}),{status:409,code:'SYNK_DESIGN_TPL_CONFLICT'});
  many(f,3000);
  assert.throws(()=>f.purge({id:gone.id,expectedRevision:gone.revision}),{status:409,code:'SYNK_DESIGN_TPL_EXCLUSIONS_FULL'});
  assert.ok(f.item(gone.id),'the refused purge kept the template');
  f.purgeEx({items:Array.from({length:100},(_,i)=>({sourceId:'filler:'+i,expectedRevision:1}))});
  const srcBefore=f.source('awwwards:a');
  f.purge({id:gone.id,expectedRevision:gone.revision});
  const src=f.source('awwwards:a');
  assert.equal(f.item(gone.id),null);assert.deepEqual([src.active,src.templateId],[true,null]);assert.ok(src.revision>srcBefore.revision);
  assert.deepEqual(src.rowSnapshot,srcBefore.rowSnapshot,'the blocking record and its picture stay');
  // 미등록 줄 삭제의 그림: 제목 60자 절단, 비밀값 제목은 「제목 확인 필요」, 전체 8KB 안
  f.remove({sourceId:'awwwards:s',baseSeq:f.meta().nextSeq});
  const s=f.source('awwwards:s');
  assert.equal(s.rowSnapshot.title,'제목 확인 필요');
  assert.ok(Buffer.byteLength(JSON.stringify(s.rowSnapshot))<=8192);assert.ok(s.rowSnapshot.facts.length<16);
  assert.equal(src.rowSnapshot.title,'가'.repeat(60));
  // 원장이 꽉 차 있으면 복원은 409로 통째 되돌린다
  const seqBefore=f.meta().nextSeq;
  f.store.transaction(()=>{for(let i=f.store.count(KINDS.items);i<300;i++)f.store.put(KINDS.items,'tpl_fill_'+i,{version:1,id:'tpl_fill_'+i,sourceId:null,status:'deleted',revision:1});});
  assert.throws(()=>f.restore({sourceId:'awwwards:a',expectedRevision:src.revision}),{status:409,code:'SYNK_DESIGN_TPL_STORAGE_FULL'});
  assert.equal(f.source('awwwards:a').active,true);assert.equal(f.meta().nextSeq,seqBefore);
  f.store.transaction(()=>{for(let i=0;i<300;i++)f.store.remove(KINDS.items,'tpl_fill_'+i);});
  const reborn=f.restore({sourceId:'awwwards:a',expectedRevision:src.revision}).item;
  assert.deepEqual([reborn.id,reborn.status,reborn.title,reborn.sourceUrl,reborn.provenance.origin],[designTemplateIdOf('awwwards:a'),'draft','가'.repeat(60),'https://www.awwwards.com/sites/a','Awwwards 오늘의 사이트']);
  assert.deepEqual(reborn.siteTypes,[],'a draft from the picture needs no completeness');
  const secret=f.restore({sourceId:'awwwards:s',expectedRevision:s.revision}).item;
  assert.equal(secret.title,'제목 확인 필요');
});

test('purge-exclusions는 전수 일치일 때만 지우고(하나라도 틀리면 통째 409), 다시 지우면 이전 판 번호를 다시 쓰지 않는다',t=>{
  const f=fixture(t);
  f.upload([row('awwwards:a'),row('awwwards:b'),row('awwwards:c')]);
  f.remove({sourceId:'awwwards:a',baseSeq:f.meta().nextSeq});f.remove({sourceId:'awwwards:b',baseSeq:f.meta().nextSeq});
  const c=f.save({sourceId:'awwwards:c',...fields()}).item;f.remove({id:c.id,expectedRevision:c.revision});
  const a=f.source('awwwards:a'),b=f.source('awwwards:b');
  assert.throws(()=>f.purgeEx({items:[{sourceId:'awwwards:a',expectedRevision:a.revision},{sourceId:'awwwards:b',expectedRevision:b.revision+1}]}),{status:409,code:'SYNK_DESIGN_TPL_CONFLICT'});
  assert.ok(f.source('awwwards:a'),'one mismatch rolls everything back');
  assert.throws(()=>f.purgeEx({items:[{sourceId:'awwwards:c',expectedRevision:f.source('awwwards:c').revision}]}),{status:409,code:'SYNK_DESIGN_TPL_CONFLICT'},'a record still linked to a template cannot be cleared');
  assert.throws(()=>f.purgeEx({items:Array.from({length:101},(_,i)=>({sourceId:'x'+i,expectedRevision:1}))}),{status:400});
  const before=f.meta().exclusionsSeq;
  f.purgeEx({items:[{sourceId:'awwwards:a',expectedRevision:a.revision},{sourceId:'awwwards:b',expectedRevision:b.revision}]});
  assert.equal(f.source('awwwards:a'),null);assert.ok(f.meta().exclusionsSeq>before);
  assert.deepEqual(f.meta().recentPurged.map(item=>item.sourceId),['awwwards:a','awwwards:b']);
  f.remove({sourceId:'awwwards:a',baseSeq:f.meta().nextSeq});
  assert.ok(f.source('awwwards:a').revision>a.revision,'a new delete never reuses the old revision');
});

test('두 탭 경합: 탭 1이 삭제 뒤 차단 정리를 하면, 오래된 baseSeq를 든 탭 2의 미등록 삭제는 409다(500건 링을 넘으면 바닥 번호로 막는다)',t=>{
  const f=fixture(t);
  f.upload([row('awwwards:a'),row('awwwards:b')]);
  const tab2Base=f.meta().nextSeq;
  f.remove({sourceId:'awwwards:a',baseSeq:f.meta().nextSeq});
  f.purgeEx({items:[{sourceId:'awwwards:a',expectedRevision:f.source('awwwards:a').revision}]});
  assert.throws(()=>f.remove({sourceId:'awwwards:a',baseSeq:tab2Base}),{status:409,code:'SYNK_DESIGN_TPL_CONFLICT'});
  assert.equal(f.source('awwwards:a'),null,'the cleared block does not come back');
  assert.throws(()=>f.remove({sourceId:'awwwards:a'}),{status:400},'baseSeq is required for an unregistered row');
  // 다른 줄은 오래된 baseSeq여도 지울 수 있다
  f.remove({sourceId:'awwwards:b',baseSeq:tab2Base});
  assert.equal(f.source('awwwards:b').active,true);
  // 링 버퍼 500건을 넘으면 밀려난 번호가 바닥이 된다
  many(f,600);
  for(let i=0;i<6;i++)f.purgeEx({items:Array.from({length:100},(_,j)=>({sourceId:'filler:'+(i*100+j),expectedRevision:1}))});
  const meta=f.meta();
  assert.equal(meta.recentPurged.length,500);assert.ok(meta.recentPurgedFloorSeq>tab2Base);
  f.upload([row('awwwards:z')]);
  assert.throws(()=>f.remove({sourceId:'awwwards:z',baseSeq:tab2Base}),{status:409,code:'SYNK_DESIGN_TPL_CONFLICT'});
  f.remove({sourceId:'awwwards:z',baseSeq:f.meta().nextSeq});
});

test('비연결 활성 차단 3,000이면 미등록 삭제는 409, 게시 · 초안 템플릿 삭제는 템플릿 연결이라 그대로 통과한다(물리 최대 3,300)',t=>{
  const f=fixture(t);
  f.upload([row('awwwards:a'),row('awwwards:b')]);
  const a=f.save({sourceId:'awwwards:a',...fields(),publish:true}).item;
  many(f,3000);
  assert.throws(()=>f.remove({sourceId:'awwwards:b',baseSeq:f.meta().nextSeq}),{status:409,code:'SYNK_DESIGN_TPL_EXCLUSIONS_FULL'});
  f.remove({sourceId:'awwwards:a',expectedRevision:a.revision});
  assert.equal(f.source('awwwards:a').templateId,a.id);
  const curation=f.design.curation(f.admin,f.ctx());
  assert.equal(curation.meta.unlinkedExclusionCount,3000);assert.equal(curation.meta.maxUnlinkedExclusions,3000);
  assert.equal(f.design.exclusions(f.admin).deletedSourceIds.length,3001);
});

test('고정은 게시 중에만, 비공개로 내리면 고정이 풀리고, 순서 저장은 카탈로그 판 번호와 고정 집합이 맞을 때만',t=>{
  const f=fixture(t);
  const draft=manual(f,1);
  assert.throws(()=>f.toggle({id:draft.id,expectedRevision:draft.revision,action:'pin'}),{status:409,code:'SYNK_DESIGN_TPL_NOT_PUBLISHED'});
  const items=[1,2,3].map(n=>f.save({sourceId:null,requestId:REQ(10+n),...fields({title:'템플릿 '+n}),publish:true}).item);
  for(const item of items)f.toggle({id:item.id,expectedRevision:f.item(item.id).revision,action:'pin'});
  assert.deepEqual(items.map(item=>f.item(item.id).pinOrder),[1,2,3]);
  const rev=f.meta().catalogRevision;
  assert.throws(()=>f.reorder({expectedCatalogRevision:rev,pinnedIds:[items[0].id,items[1].id]}),{status:409,code:'SYNK_DESIGN_TPL_CONFLICT'});
  assert.throws(()=>f.reorder({expectedCatalogRevision:rev-1,pinnedIds:items.map(item=>item.id).reverse()}),{status:409,code:'SYNK_DESIGN_TPL_CONFLICT'});
  assert.throws(()=>f.reorder({expectedCatalogRevision:rev,pinnedIds:[items[0].id,items[0].id,items[1].id]}),{status:400});
  f.reorder({expectedCatalogRevision:rev,pinnedIds:items.map(item=>item.id).reverse()});
  assert.deepEqual(items.map(item=>f.item(item.id).pinOrder),[3,2,1]);assert.equal(f.meta().catalogRevision,rev+1);
  const down=f.toggle({id:items[0].id,expectedRevision:f.item(items[0].id).revision,action:'unpublish'}).item;
  assert.deepEqual([down.status,down.pinned,down.pinOrder],['draft',false,null]);
  assert.equal(f.meta().pinnedCount,2);
  const order=f.design.customerCatalog().templates.map(item=>item.id);
  assert.deepEqual(order,[items[2].id,items[1].id]);
});

test('사람 판단 보호: 삭제는 판단 문서를 바이트 그대로 두고, 삭제 줄은 판단 전 수에서 빠지며, 판단 저장 · 수정 · 지우기는 409, 복원 뒤 판단이 그대로다',t=>{
  const f=fixture(t);
  f.upload([row('awwwards:tried'),row('awwwards:skip'),row('awwwards:fresh')]);
  const browser=f.ctx('browser-2');
  f.collected.decide(f.admin,'design',{id:'awwwards:tried',status:'써 봄',note:'홈 첫 화면에 써 봄'},browser);
  f.collected.decide(f.admin,'design',{id:'awwwards:skip',status:'안 씀',note:'톤이 무거움'},browser);
  const decisionsBefore=JSON.stringify(f.store.all(COLLECTED_KINDS.decision));
  assert.equal(f.collected.sections(f.admin).sections.find(s=>s.section==='design').undecided,1);
  for(const id of ['awwwards:tried','awwwards:skip','awwwards:fresh'])f.remove({sourceId:id,baseSeq:f.meta().nextSeq});
  assert.equal(JSON.stringify(f.store.all(COLLECTED_KINDS.decision)),decisionsBefore,'human decisions are untouched byte for byte');
  const view=f.collected.view(f.admin,'design',f.ctx());
  assert.deepEqual(view.rows.map(r=>[r.id,r.deleted,r.curation]),[['awwwards:tried',true,null],['awwwards:skip',true,null],['awwwards:fresh',true,null]]);
  assert.equal(f.collected.sections(f.admin).sections.find(s=>s.section==='design').undecided,0);
  assert.equal(f.collected.badgeCount(f.admin).undecided,0);
  for(const status of ['써 볼 것','','안 씀'])assert.throws(()=>f.collected.decide(f.admin,'design',{id:'awwwards:tried',status},browser),{status:409,code:'SYNK_DESIGN_TPL_DELETED'});
  assert.equal(JSON.stringify(f.store.all(COLLECTED_KINDS.decision)),decisionsBefore);
  // 다음 회차는 삭제 출처를 빼고 올린다
  f.upload([]);
  const src=f.source('awwwards:tried');
  const draft=f.restore({sourceId:'awwwards:tried',expectedRevision:src.revision}).item;
  assert.equal(draft.status,'draft');
  assert.equal(JSON.stringify(f.store.all(COLLECTED_KINDS.decision)),decisionsBefore,'restore keeps the decision and its note');
  // 복원한 출처의 판단은 다시 고칠 수 있다(판 밖 줄이라 지우기만)
  f.collected.decide(f.admin,'design',{id:'awwwards:tried',status:''},browser);
  // 다른 칸은 삭제 원장을 보지 않는다
  assert.equal(f.collected.view(f.admin,'opensource',f.ctx()).rows.length,0);
});

test('「안 씀」 소속이 바뀌면(더하기 · 바꾸기 · 지우기) exclusionsSeq가 오르고, 판 올리기는 번호를 빠뜨리거나 낡으면 커밋 없이 409와 날짜 절단 없는 목록을 돌려준다',t=>{
  const f=fixture(t);
  f.upload([row('awwwards:a'),row('awwwards:b')]);
  const browser=f.ctx('browser-3');
  const seq=()=>f.meta().exclusionsSeq;
  let last=seq();
  f.collected.decide(f.admin,'design',{id:'awwwards:a',status:'써 볼 것'},browser);assert.equal(seq(),last,'other statuses do not move it');
  f.collected.decide(f.admin,'design',{id:'awwwards:a',status:'안 씀'},browser);assert.ok(seq()>last);last=seq();
  f.collected.decide(f.admin,'design',{id:'awwwards:a',status:'안 씀',note:'메모만'},browser);assert.equal(seq(),last);
  f.collected.decide(f.admin,'design',{id:'awwwards:a',status:'보류'},browser);assert.ok(seq()>last);last=seq();
  f.collected.decide(f.admin,'design',{id:'awwwards:a',status:'안 씀'},browser);assert.ok(seq()>last);last=seq();
  f.collected.decide(f.admin,'design',{id:'awwwards:a',status:''},browser);assert.ok(seq()>last);last=seq();
  f.collected.decide(f.admin,'design',{id:'awwwards:b',status:'안 씀'},browser);
  f.collected.decide(f.admin,'opensource',{id:'x',status:''},browser);
  // 181일 전 삭제 · 오래된 안 씀도 빠짐없이
  f.advance(181*DAY_MS);
  f.upload([row('awwwards:b'),row('awwwards:c')]);
  f.remove({sourceId:'awwwards:c',baseSeq:f.meta().nextSeq});
  f.advance(181*DAY_MS);
  const current=f.meta().exclusionsSeq,board=f.store.get(COLLECTED_KINDS.snapshot,'design');
  const stale=(input)=>{try{f.collected.snapshot(f.admin,'design',input,f.tool());}catch(error){return error;}};
  for(const extra of [{},{expectedExclusionsSeq:current-1}]){
    f.advance(1000);
    const refused=stale({version:1,generatedAt:f.clock(),rows:[row('awwwards:new')],...extra});
    assert.equal(refused.status,409);assert.equal(refused.code,'SYNK_COLLECTED_EXCLUSIONS_STALE');
    assert.deepEqual(refused.exclusions,{deletedSourceIds:['awwwards:c'],skippedSourceIds:['awwwards:b'],exclusionsSeq:current});
    assert.deepEqual(f.store.get(COLLECTED_KINDS.snapshot,'design'),board,'the stale board was not stored');
  }
  assert.deepEqual(f.design.exclusions(f.admin),{deletedSourceIds:['awwwards:c'],skippedSourceIds:['awwwards:b'],exclusionsSeq:current});
  assert.throws(()=>f.collected.snapshot(f.admin,'design',{version:1,generatedAt:f.clock(),rows:[],expectedExclusionsSeq:-1},f.tool()),{status:400});
  assert.throws(()=>f.collected.snapshot(f.admin,'opensource',{version:1,generatedAt:f.clock(),rows:[],expectedExclusionsSeq:0},f.tool()),{status:400,code:'SYNK_COLLECTED_INVALID'});
  f.advance(1000);
  const ok=f.collected.snapshot(f.admin,'design',{version:1,generatedAt:f.clock(),rows:[row('awwwards:new')],expectedExclusionsSeq:current},f.tool());
  assert.deepEqual([ok.stored,ok.deletedSourceIds,ok.skippedSourceIds,ok.exclusionsSeq],[true,['awwwards:c'],['awwwards:b'],current]);
});

test('큐레이션 읽기는 삭제 출처를 가벼운 미리보기로만 싣고(무거운 rowSnapshot 없음), 판을 올린 세션은 읽기 · 쓰기 모두 403, 선조회는 허용',t=>{
  const f=fixture(t);
  f.upload([row('awwwards:a',{facts:Array.from({length:10},(_,i)=>({label:'칸'+i,value:'값'}))})]);
  f.remove({sourceId:'awwwards:a',baseSeq:f.meta().nextSeq,reason:'중복'});
  const curation=f.design.curation(f.admin,f.ctx());
  assert.equal(curation.deletedSources.length,1);
  const entry=curation.deletedSources[0];
  assert.deepEqual(Object.keys(entry).sort(),['active','deletedAt','preview','reason','revision','sourceId','templateId']);
  assert.deepEqual(entry.preview,{title:'Garcy Studio',source:'Awwwards 오늘의 사이트',url:'https://www.awwwards.com/sites/a',collectedAt:'2026-12-05'});
  assert.equal(JSON.stringify(curation).includes('rowSnapshot'),false);
  assert.deepEqual(Object.keys(curation.meta).sort(),['catalogBytes','catalogRevision','deletedCount','draftCount','etag','exclusionsSeq','itemCount','maxCatalogBytes','maxItems','maxUnlinkedExclusions','nextSeq','pinnedCount','publishedCount','unlinkedExclusionCount']);
  assert.equal(curation.canManage,true);
  assert.throws(()=>f.design.curation(f.admin,f.tool()),{status:403,code:'SYNK_COLLECTED_PUSHER'});
  assert.throws(()=>f.save({sourceId:null,requestId:REQ(1),...fields()},f.tool()),{status:403,code:'SYNK_COLLECTED_PUSHER'});
  assert.deepEqual(f.design.exclusions(f.admin).deletedSourceIds,['awwwards:a']);
  assert.throws(()=>f.design.curation(f.member,f.ctx()),{status:403});
  assert.throws(()=>f.design.exclusions(null),{status:401});
  // 큐레이션을 쓴 세션은 판단한 세션이라 판을 올리지 못한다
  const writer=f.ctx('writer');
  f.save({sourceId:null,requestId:REQ(2),...fields()},writer);
  assert.throws(()=>f.collected.snapshot(f.admin,'design',{version:1,generatedAt:f.clock(),rows:[],expectedExclusionsSeq:f.meta().exclusionsSeq},writer),{code:'SYNK_COLLECTED_DECIDER'});
});

test('고객 카탈로그 DTO는 게시 · homepage 항목만, 비공개 칸 없이, 고정 → 순서 → 게시 시각 내림차순 → id 순',t=>{
  const f=fixture(t);
  f.upload([row('awwwards:a')]);
  const a=f.save({sourceId:'awwwards:a',...fields({adminNote:'비밀 메모'}),publish:true}).item;f.advance(1000);
  const b=f.save({sourceId:null,requestId:REQ(1),...fields({title:'B'}),publish:true}).item;f.advance(1000);
  const c=f.save({sourceId:null,requestId:REQ(2),...fields({title:'C'}),publish:true}).item;
  manual(f,3,{title:'초안'});
  const d=f.save({sourceId:null,requestId:REQ(4),...fields({title:'D'}),publish:true}).item;
  f.remove({id:d.id,expectedRevision:d.revision});
  f.toggle({id:b.id,expectedRevision:f.item(b.id).revision,action:'pin'});
  const catalog=f.design.customerCatalog();
  assert.deepEqual(catalog.templates.map(item=>item.title),['B','C',a.title]);
  for(const item of catalog.templates)assert.deepEqual(Object.keys(item).sort(),['blueprint','id','moodTags','pinOrder','pinned','provenance','publishedAt','siteTypes','summary','targets','title']);
  const text=JSON.stringify(catalog);
  for(const secret of ['비밀 메모','adminNote','updatedBy','sourceUrl','localPath','deletedAt','deletedReason','awwwards.com','초안','"D"'])assert.equal(text.includes(secret),false,secret);
});

// ───── HTTP 길 ─────

function routeHarness(t,{env={},canAccessCatalog=null,limits,accessTimeoutMs,clientAddress=()=>'127.0.0.1'}={}){
  const f=fixture(t);
  const sessions=new Map([['admin',{hash:'h-admin',user:f.admin,body:{csrfToken:'csrf-admin'},expiresAt:new Date(Date.now()+DAY_MS).toISOString()}],
    ['robot',{hash:'h-robot',user:f.admin,body:{csrfToken:'csrf-robot'},expiresAt:new Date(Date.now()+DAY_MS).toISOString()}],
    ['member',{hash:'h-member',user:f.member,body:{csrfToken:'csrf-member'}}]]);
  const session=req=>sessions.get(req.who)||null;
  let revoke=false;
  const body=async(req,limit)=>{req.limit=limit;if(revoke)sessions.delete(req.who);return req.payload;};
  const send=(res,status,payload)=>{res.sent={status,payload};};
  const real=createNativeBearerIdentity({customerConfig:null});
  const identity=async req=>{const value=req.headers.authorization;if(value==='Bearer alice')return ALICE;if(value==='Bearer bob')return BOB;return real(req);};
  const routes=createDesignTemplatesRoutes({service:f.design,body,send,session,origin:ORIGIN,identity,clientAddress,env,canAccessCatalog,...(limits?{limits}:{}),...(accessTimeoutMs!==undefined?{accessTimeoutMs}:{})});
  const collectedRoutes=createCollectedRoutes({service:{...f.collected,view:(u,s,c)=>f.collected.view(u,s,c),snapshot:(u,s,i,c)=>f.collected.snapshot(u,s,i,c)},body,send,session,origin:ORIGIN});
  const call=async({who='admin',method='GET',path,search='',headers={},payload}={})=>{
    const res={headers:{},setHeader(k,v){this.headers[k]=v;}};
    const req={who,method,headers:{origin:ORIGIN,'x-csrf-token':sessions.get(who)?.body.csrfToken,'sec-fetch-site':'same-origin',...headers},payload};
    for(const key of Object.keys(req.headers))if(req.headers[key]===undefined)delete req.headers[key];
    // 이 길은 우리 오류(SYNK_ 4xx)를 스스로 답하고, 그 밖은 서버 공통 처리로 던진다. 시험은 둘을 같은 꼴(status · error)로 본다.
    try{
      const handled=await routes(req,res,{url:new URL(path+search,ORIGIN),demoRequest:headers['x-synk-demo']==='1'});
      const sent=res.sent||{};
      return {handled,...sent,limit:req.limit,...(sent.status>=400?{error:{status:sent.status,code:sent.payload?.code}}:{})};
    }
    catch(error){return {error,status:error.status,limit:req.limit};}
  };
  const native=async({headers={authorization:'Bearer alice'},method='GET',search='',ip}={})=>{
    const res={headersSent:false,writableEnded:false,req:{method},writeHead(status,h){this.status=status;this.head=h;this.headersSent=true;},end(raw){this.writableEnded=true;this.raw=raw;}};
    const req={method,headers,ip};
    const handled=await routes(req,res,{url:new URL(DESIGN_TEMPLATES_NATIVE_PATH+search,ORIGIN)});
    return {handled,status:res.status,headers:res.head,body:res.raw?JSON.parse(res.raw.toString()):null};
  };
  return {f,call,native,collectedRoutes,revoke:()=>{revoke=true;}};
}

test('큐레이션 길 보안: 관리자만, 체험 · 쿼리 · CSRF 누락 · 출처 불일치 · Sec-Fetch-Site 누락 · pusher 세션은 막고, 오류 답에 부족한 칸을 싣는다',async t=>{
  const h=routeHarness(t);
  h.f.upload([row('awwwards:a')]);
  const save={sourceId:null,requestId:REQ(1),...fields()};
  assert.equal((await h.call({path:'/api/collected/design/other'})).handled,false,'other design paths stay with the collected routes');
  assert.equal((await h.call({path:'/api/other'})).handled,false);
  assert.equal((await h.call({who:'nobody',path:'/api/collected/design/curation'})).error.status,401);
  assert.equal((await h.call({who:'member',path:'/api/collected/design/curation'})).error.status,403);
  assert.equal((await h.call({path:'/api/collected/design/curation',headers:{'x-synk-demo':'1'}})).error.code,'SYNK_COLLECTED_DEMO');
  assert.equal((await h.call({path:'/api/collected/design/curation',search:'?a=1'})).error.status,400);
  assert.equal((await h.call({path:'/api/collected/design/curation',headers:{'content-length':'4'}})).error.status,400);
  assert.equal((await h.call({path:'/api/collected/design/curation/nope',method:'POST',payload:save})).status,404);
  assert.equal((await h.call({path:'/api/collected/design/curation/save'})).status,405);
  for(const headers of [{'x-csrf-token':undefined},{'x-csrf-token':'wrong'},{origin:'https://evil.example'},{'sec-fetch-site':undefined},{'sec-fetch-site':'cross-site'}]){
    const refused=await h.call({path:'/api/collected/design/curation/save',method:'POST',headers,payload:save});
    assert.equal(refused.status,403,JSON.stringify(headers));assert.equal(refused.limit,undefined,'refused before reading the body');
  }
  const ok=await h.call({path:'/api/collected/design/curation/save',method:'POST',payload:save});
  assert.equal(ok.status,200);assert.equal(ok.payload.item.title,save.title);assert.equal(ok.limit.maxBytes,65536);
  const incomplete=await h.call({path:'/api/collected/design/curation/toggle',method:'POST',payload:{id:ok.payload.item.id,expectedRevision:ok.payload.item.revision+5,action:'publish'}});
  assert.deepEqual([incomplete.status,incomplete.payload.code],[409,'SYNK_DESIGN_TPL_CONFLICT']);
  const draft=(await h.call({path:'/api/collected/design/curation/save',method:'POST',payload:{sourceId:null,requestId:REQ(2),title:'빈 초안'}})).payload.item;
  const gate=await h.call({path:'/api/collected/design/curation/toggle',method:'POST',payload:{id:draft.id,expectedRevision:draft.revision,action:'publish'}});
  assert.equal(gate.status,422);assert.equal(gate.payload.code,'SYNK_DESIGN_TPL_INCOMPLETE');assert.ok(gate.payload.missingFields.includes('blueprint.sectionFlow'));
  // 화면 api()는 details만 넘기므로 missingFields · field는 details에도 실린다(Fable r2 FA2)
  assert.deepEqual(gate.payload.details,{missingFields:gate.payload.missingFields});
  const wrong=await h.call({path:'/api/collected/design/curation/save',method:'POST',payload:{sourceId:null,requestId:REQ(40),title:'가'.repeat(500)}});
  assert.deepEqual([wrong.status,wrong.payload.code,wrong.payload.field],[400,'SYNK_DESIGN_TPL_INVALID','title']);
  assert.deepEqual(wrong.payload.details,{field:'title'});
  assert.equal(ok.payload.details,undefined,'no details on success');
  // 판을 올린 세션은 큐레이션을 읽지도 쓰지도 못하지만, 선조회는 읽는다
  h.f.collected.snapshot(h.f.admin,'design',{version:1,generatedAt:new Date(Date.parse(h.f.clock())+5000).toISOString(),rows:[row('awwwards:a')],expectedExclusionsSeq:h.f.meta().exclusionsSeq},{session:'h-robot',expiresAt:new Date(Date.now()+DAY_MS).toISOString()});
  assert.equal((await h.call({who:'robot',path:'/api/collected/design/curation'})).status,403);
  assert.equal((await h.call({who:'robot',path:'/api/collected/design/curation/save',method:'POST',payload:{...save,requestId:REQ(3)}})).status,403);
  const ex=await h.call({who:'robot',path:'/api/collected/design/exclusions'});
  assert.equal(ex.status,200);assert.deepEqual(Object.keys(ex.payload).sort(),['deletedSourceIds','exclusionsSeq','skippedSourceIds']);
  assert.equal((await h.call({who:'robot',path:'/api/collected/design/exclusions',method:'POST'})).error.status,405);
  // 본문을 읽는 사이 로그아웃되면 쓰지 않는다
  h.revoke();
  assert.equal((await h.call({path:'/api/collected/design/curation/save',method:'POST',payload:{...save,requestId:REQ(4)}})).status,401);
  assert.equal(h.f.store.get(KINDS.idempotency,REQ(4)),null);
});

test('수집 자료 길은 큐레이션 · 선조회 접두사를 넘기고(404로 막지 않는다), 디자인 참고 판의 409 답에 최신 제외 목록을 싣는다',async t=>{
  const h=routeHarness(t);
  for(const path of ['/api/collected/design/curation','/api/collected/design/curation/save','/api/collected/design/exclusions'])
    assert.equal(await h.collectedRoutes({method:'GET',headers:{}},{setHeader(){}},{url:new URL(path,ORIGIN)}),false,path);
  const res={headers:{},setHeader(){} };
  const req={who:'robot',method:'POST',headers:{origin:ORIGIN,'x-csrf-token':'csrf-robot'},payload:{version:1,generatedAt:h.f.clock(),rows:[]}};
  const sent={};
  const routes=createCollectedRoutes({service:h.f.collected,body:async r=>r.payload,send:(r,status,payload)=>{sent.status=status;sent.payload=payload;},
    session:r=>({hash:'h-robot',user:h.f.admin,body:{csrfToken:'csrf-robot'},expiresAt:new Date(Date.now()+DAY_MS).toISOString()}),origin:ORIGIN});
  await routes(req,res,{url:new URL('/api/collected/design/snapshot',ORIGIN)});
  assert.equal(sent.status,409);assert.equal(sent.payload.code,'SYNK_COLLECTED_EXCLUSIONS_STALE');
  assert.deepEqual([sent.payload.deletedSourceIds,sent.payload.skippedSourceIds,sent.payload.exclusionsSeq],[[],[],0]);
  req.payload={...req.payload,expectedExclusionsSeq:0};
  await routes(req,res,{url:new URL('/api/collected/design/snapshot',ORIGIN)});
  assert.equal(sent.status,200);assert.equal(sent.payload.stored,true);assert.equal(sent.payload.exclusionsSeq,0);
});

test('솔리오 카탈로그 길: 쿠키 403 · 미인증 401 · 쿼리 · 본문 400 · 주소마다 분당 60회, 비공개 칸 0건',async t=>{
  const h=routeHarness(t,{limits:{perMinute:5}});
  h.f.upload([row('awwwards:a')]);
  h.f.save({sourceId:'awwwards:a',...fields({adminNote:'비밀 메모'}),publish:true});
  manual(h.f,1,{title:'공개 안 된 초안'});
  const cookie=await h.native({headers:{authorization:'Bearer alice',cookie:'synk_company_session=x'}});
  assert.deepEqual([cookie.handled,cookie.status,cookie.body.error.code],[true,403,'COOKIE_REJECTED']);
  const none=await h.native({headers:{}});
  assert.deepEqual([none.status,none.body.error.code],[401,'AUTH_REQUIRED']);
  assert.equal((await h.native({search:'?all=1'})).status,400);
  assert.equal((await h.native({headers:{authorization:'Bearer alice','content-length':'2'}})).status,400);
  assert.equal((await h.native({method:'POST'})).status,405);
  const ok=await h.native();
  assert.equal(ok.status,200);assert.equal(ok.headers['Cache-Control'],'private, no-cache');assert.match(ok.headers.ETag,/^"dtpl-v1-o-1-[0-9a-f]{16}"$/);
  assert.deepEqual([ok.body.version,ok.body.accessMode,ok.body.catalogRevision,ok.body.templates.length],[1,'open',1,1]);
  const raw=JSON.stringify(ok.body);
  for(const secret of ['비밀 메모','adminNote','updatedBy','sourceUrl','localPath','deletedAt','deletedReason','awwwards.com/sites','공개 안 된 초안','"status"'])assert.equal(raw.includes(secret),false,secret);
  // 한도 5회: 쿠키 · 쿼리 · 본문 · 방법 거절은 세지 않고, 미인증 1 + 성공 1 + 3회 = 5회까지 받는다
  for(let i=0;i<3;i++)assert.equal((await h.native()).status,200);
  const limited=await h.native();
  assert.deepEqual([limited.status,limited.body.error.code,limited.headers['Retry-After']],[429,'RATE_LIMITED','60']);
});

test('이용권 스위치: 켜면 훅이 없거나 실패할 때 503, 이용권이 없으면 403 ENTITLEMENT_REQUIRED(fail-closed), ETag는 정책마다 다르다',async t=>{
  const env={};
  let answer=true;
  const open=routeHarness(t,{env});
  const o=await open.native();
  assert.equal(o.body.accessMode,'open');assert.match(o.headers.ETag,/^"dtpl-v1-o-/);
  env.SYNK_SOLIO_CATALOG_REQUIRE_ENTITLEMENT='1';
  const noHook=await open.native({headers:{authorization:'Bearer alice','if-none-match':o.headers.ETag}});
  assert.deepEqual([noHook.status,noHook.body.error.code],[503,'TEMPORARY_UNAVAILABLE']);
  const hooked=routeHarness(t,{env,canAccessCatalog:async account=>{if(answer==='throw')throw new Error('down');return account===ALICE&&answer;}});
  const e=await hooked.native();
  assert.equal(e.status,200);assert.equal(e.body.accessMode,'entitlement');assert.match(e.headers.ETag,/^"dtpl-v1-e-0-[0-9a-f]{16}"$/);
  assert.notEqual(e.headers.ETag.replace('-e-','-o-'),e.headers.ETag);
  // 예전 'open' ETag로는 304를 받지 못한다
  assert.equal((await hooked.native({headers:{authorization:'Bearer alice','if-none-match':e.headers.ETag.replace('-e-','-o-')}})).status,200);
  assert.equal((await hooked.native({headers:{authorization:'Bearer alice','if-none-match':e.headers.ETag}})).status,304);
  const bob=await hooked.native({headers:{authorization:'Bearer bob','if-none-match':e.headers.ETag}});
  assert.deepEqual([bob.status,bob.body.error.code],[403,'ENTITLEMENT_REQUIRED'],'no entitlement means no 304 either');
  answer='throw';
  assert.deepEqual((await hooked.native()).status,503);
  // 스위치가 꺼져 있어도 훅이 있으면 그 답을 따른다
  delete env.SYNK_SOLIO_CATALOG_REQUIRE_ENTITLEMENT;answer=false;
  assert.equal((await hooked.native()).body.error.code,'ENTITLEMENT_REQUIRED');
});

test('If-None-Match는 RFC 9110 따옴표 인식 약한 비교다: W/ · 목록 · 전체 * 는 304, 따옴표 안 쉼표 · * 는 태그 본문이다',async t=>{
  const tag='"dtpl-v1-o-3-0123456789abcdef"';
  for(const header of [tag,'W/'+tag,` ${tag} `,`"x", W/${tag}`,`W/"a",${tag}`,'*',' * ',`"a,b", ${tag}`])assert.equal(ifNoneMatchHits(header,tag),true,header);
  for(const header of ['"old,*,tag"','"*"',`${tag.slice(0,-1)}`,'dtpl-v1-o-3-0123456789abcdef',`"x" ${tag}`,`*, ${tag}`,'w/'+tag,'',undefined,`"a",,"b"`,tag.replace('-o-','-e-')])
    assert.equal(ifNoneMatchHits(header,tag),false,String(header));
  assert.equal(ifNoneMatchHits(`"a",,${tag}`,tag),true,'empty list elements are skipped');
  const h=routeHarness(t);
  const first=await h.native();
  for(const header of ['W/'+first.headers.ETag,'*',`"other", ${first.headers.ETag}`]){
    const again=await h.native({headers:{authorization:'Bearer alice','if-none-match':header}});
    assert.equal(again.status,304,header);assert.equal(again.body,null);assert.equal(again.headers.ETag,first.headers.ETag);
  }
  assert.equal((await h.native({headers:{authorization:'Bearer alice','if-none-match':'"old,*,tag"'}})).status,200);
});

test('server.mjs 전체 스택: 큐레이션 · 선조회 · 판 올리기 · 솔리오 카탈로그가 수집 자료 길에 가로채이지 않고 실제 로그인 · CSRF · Bearer로 돈다',{timeout:60000},async t=>{
  const origin='https://company.example.test',issuer=NATIVE_ENTRY_IDENTITY.issuer,sessionId='33333333-3333-4333-8333-333333333333';
  const config={issuer,accountApiUrl:issuer+'/functions/v1/synk-account',publishableKey:'sb_publishable_synthetic_fixture',clientId:'customer-browser-fixture',redirectUri:origin+'/api/customer/synk-id/callback'};
  const directory=await mkdtemp(join(tmpdir(),'synk-design-tpl-http-')),stamp=Date.now();
  const token=owner=>'synthetic.'+Buffer.from(JSON.stringify({iss:issuer+'/auth/v1',client_id:NATIVE_ENTRY_IDENTITY.clientId,sub:owner,session_id:sessionId,iat:Math.floor(stamp/1000)-1,exp:Math.floor(stamp/1000)+3600,fixtureOwner:owner})).toString('base64url')+'.fixture';
  const identityFetch=async(url,init)=>{
    const access=init.headers.Authorization.slice(7);
    if(!access.endsWith('.fixture'))return new Response(null,{status:401});
    const claims=JSON.parse(Buffer.from(access.split('.')[1],'base64url'));
    return Response.json({ok:true,account:{synk_user_id:claims.fixtureOwner,status:'active'},sessions:[{id:sessionId,current:true,revoked:false,product:'platform'}]});
  };
  const catalogEnv={};
  const app=createCompanyApp({dataDir:directory,messengerDataDir:join(directory,'messenger'),port:0,host:'127.0.0.1',origin,allowTestHost:true,platformUrl:origin+'/platform/',schedule:false,
    workNotificationsEnabled:false,deviceNotificationsEnabled:false,webPushEnabled:false,aiMarketEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:config,synkCustomerIdentityFetch:identityFetch,synkEntryIdentityFetch:identityFetch,
    teachingConfig:null,messengerIdentityLinks:[],messengerDriveStorage:{active:async()=>null,status:async()=>({provider:'local'})},solioCatalogEnv:catalogEnv,solioCatalogAccess:async account=>account===ALICE});
  t.after(async()=>{await app.stop();assert.ok(basename(directory).startsWith('synk-design-tpl-http-'));await rm(directory,{recursive:true,force:true});});
  const password='synthetic-design-template-password',user=app.store.createUser({name:'Synthetic operator',email:'design@example.test',role:'admin',password});
  const address=await app.start(),base='http://127.0.0.1:'+address.port;
  const login=async()=>{const r=await fetch(base+'/api/login',{method:'POST',headers:{Origin:origin,'content-type':'application/json'},body:JSON.stringify({email:user.email,password})});
    assert.equal(r.status,200);return {details:await r.json(),cookie:r.headers.get('set-cookie').split(';')[0]};};
  const call=async(who,path,method='GET',body,extra={})=>{
    const r=await fetch(base+path,{method,headers:{Origin:origin,Cookie:who.cookie,'content-type':'application/json','x-csrf-token':who.details.csrfToken,...(who.browser?{'Sec-Fetch-Site':'same-origin'}:{}),...extra},...(body?{body:JSON.stringify(body)}:{})});
    return {status:r.status,body:await r.json().catch(()=>null),headers:r.headers};
  };
  const tool=await login(),person={...await login(),browser:true};
  // 1) 선조회 → 판 올리기(번호 없이 409, 번호와 함께 200)
  const ex=await call(tool,'/api/collected/design/exclusions');
  assert.equal(ex.status,200);assert.deepEqual(ex.body,{deletedSourceIds:[],skippedSourceIds:[],exclusionsSeq:0});
  const board={version:1,generatedAt:new Date().toISOString(),rows:[row('awwwards:a'),row('awwwards:b')]};
  const stale=await call(tool,'/api/collected/design/snapshot','POST',board);
  assert.equal(stale.status,409);assert.equal(stale.body.code,'SYNK_COLLECTED_EXCLUSIONS_STALE');assert.equal(stale.body.exclusionsSeq,0);
  const stored=await call(tool,'/api/collected/design/snapshot','POST',{...board,expectedExclusionsSeq:0});
  assert.equal(stored.status,200);assert.equal(stored.body.stored,true);assert.deepEqual(stored.body.deletedSourceIds,[]);
  // 2) 큐레이션: 판을 올린 세션은 403, 브라우저 세션은 승격 · 게시 · 삭제
  assert.equal((await call(tool,'/api/collected/design/curation')).status,403);
  const listed=await call(person,'/api/collected/design/curation');
  assert.equal(listed.status,200);assert.deepEqual(listed.body.items,[]);assert.equal(listed.body.meta.maxCatalogBytes,307200);
  assert.equal((await call(person,'/api/collected/design/curation/save','POST',{sourceId:'awwwards:a',...fields(),publish:true},{'Sec-Fetch-Site':'cross-site'})).status,403);
  const saved=await call(person,'/api/collected/design/curation/save','POST',{sourceId:'awwwards:a',...fields(),publish:true});
  assert.equal(saved.status,200);assert.equal(saved.body.item.status,'published');
  const incomplete=await call(person,'/api/collected/design/curation/save','POST',{sourceId:null,requestId:REQ(1),title:'빈 칸',publish:true});
  assert.equal(incomplete.status,422);assert.equal(incomplete.body.code,'SYNK_DESIGN_TPL_INCOMPLETE');assert.ok(incomplete.body.missingFields.length>=7);
  const removed=await call(person,'/api/collected/design/curation/delete','POST',{sourceId:'awwwards:b',baseSeq:saved.body.meta.nextSeq});
  assert.equal(removed.status,200);
  const view=await call(person,'/api/collected/design');
  assert.deepEqual(view.body.rows.map(r=>[r.id,r.deleted,r.curation?.status??null]),[['awwwards:a',false,'published'],['awwwards:b',true,null]]);
  assert.equal((await call(person,'/api/collected/design/decision','POST',{id:'awwwards:b',status:'보류'})).body.code,'SYNK_DESIGN_TPL_DELETED');
  const ex2=await call(tool,'/api/collected/design/exclusions');
  assert.deepEqual(ex2.body.deletedSourceIds,['awwwards:b']);assert.ok(ex2.body.exclusionsSeq>0);
  assert.equal((await call(person,'/api/collected/design/unknown')).status,404,'other unknown collected paths keep their 404');
  // 3) 솔리오 카탈로그(PC 앱 Bearer)
  const native=(bearer,headers={})=>fetch(base+DESIGN_TEMPLATES_NATIVE_PATH,{headers:{...(bearer?{Authorization:'Bearer '+bearer}:{}),...headers}});
  assert.equal((await native(null)).status,401);
  assert.equal((await native(token(ALICE),{Cookie:'synk_company_session=x'})).status,403);
  const got=await native(token(ALICE));
  assert.equal(got.status,200);assert.equal(got.headers.get('cache-control'),'private, no-cache');
  const etag=got.headers.get('etag'),data=await got.json();
  assert.match(etag,/^"dtpl-v1-o-\d+-[0-9a-f]{16}"$/);assert.deepEqual([data.accessMode,data.templates.length,data.templates[0].id],['open',1,saved.body.item.id]);
  assert.equal(JSON.stringify(data).includes('sourceUrl'),false);
  assert.equal((await native(token(ALICE),{'If-None-Match':'W/'+etag})).status,304);
  catalogEnv.SYNK_SOLIO_CATALOG_REQUIRE_ENTITLEMENT='1';
  const switched=await native(token(ALICE),{'If-None-Match':etag});
  assert.equal(switched.status,200,'the old open ETag no longer passes');assert.match(switched.headers.get('etag'),/^"dtpl-v1-e-/);
  const denied=await native(token(BOB));
  assert.equal(denied.status,403);assert.equal((await denied.json()).error.code,'ENTITLEMENT_REQUIRED');
});

// ───── GPT 6.2 SOL MAX 교차 검수(GB · GC · GD · GE · GF · GG · GH) 회귀 시험 ─────

// 원장 넷 + 수집 판 · 판단 문서를 그대로 떠 둔다(409가 아무것도 커밋하지 않았는지 저장소를 직접 본다)
const ledger=f=>JSON.stringify([KINDS.meta,KINDS.items,KINDS.idempotency,KINDS.deleted,COLLECTED_KINDS.snapshot,COLLECTED_KINDS.decision].map(kind=>f.store.all(kind)));
// 차단 원장(designDeletedSources)을 몇 번 읽었는지 센다
function countDeletedReads(f){
  const original=f.store.all.bind(f.store);let reads=0;
  f.store.all=(kind,...rest)=>{if(kind===KINDS.deleted)reads++;return original(kind,...rest);};
  return {reads:()=>reads,reset:()=>{reads=0;}};
}
// 글자 칸을 1자까지 줄여 가며 최악 모양을 target 바이트 이하 · 가장 가깝게 맞춘다(nearCap보다 훨씬 작게도 닿는다)
function sized(i,target){
  const out=hugeFields(i),bp=out.blueprint,rules=bp.designRules;
  const slots=[[bp.typography,'hierarchyNote',0],[bp.typography,'bodyReadability',0],[bp.typography,'heroScale',1],
    ...[3,2,1,0].flatMap(k=>[[rules.avoid,k,1],[rules.adopt,k,1]]),...[7,6,5,4,3,2,1,0].map(k=>[bp.sectionFlow,k,1]),
    ...[5,4,3,2,1,0].map(k=>[out.moodTags,k,1]),[out,'summary',1],[bp,'layoutArchetype',1]];
  for(const [holder,key,min] of slots){
    if(worstBytes(out)<=target)break;
    const full=holder[key];let lo=min,hi=full.length;
    while(lo<hi){const mid=(lo+hi+1)>>1;holder[key]=full.slice(0,mid);if(worstBytes(out)<=target)lo=mid;else hi=mid-1;}
    holder[key]=full.slice(0,lo);
  }
  assert.ok(worstBytes(out)<=target&&worstBytes(out)>target-12,`sized reaches ${target} (got ${worstBytes(out)})`);
  return out;
}

test('GB1 GET /api/collected/design: 판을 올린 자동화 세션(pusher)에는 미공개 초안 id · 상태 · 판 번호가 실리지 않고 curation이 null이다',async t=>{
  const f=fixture(t);
  f.upload([row('awwwards:a'),row('awwwards:b')]);
  const draft=f.save({sourceId:'awwwards:a',...fields({title:'아직 비공개 초안'})}).item;
  const browser=f.collected.view(f.admin,'design',f.ctx());
  assert.equal(browser.canDecide,true);
  assert.deepEqual(browser.rows.map(r=>r.curation&&[r.curation.id,r.curation.status,r.curation.revision]),[[draft.id,'draft',draft.revision],null]);
  const robot=f.collected.view(f.admin,'design',f.tool());
  assert.equal(robot.canDecide,false);
  assert.deepEqual(robot.rows.map(r=>[r.id,r.curation,r.deleted]),[['awwwards:a',null,false],['awwwards:b',null,false]]);
  assert.equal(JSON.stringify(robot).includes(draft.id),false,'no draft id leaks to the pusher');
  // HTTP 길도 같다(수집 자료 길 GET /api/collected/design, h-robot은 판을 올린 세션)
  const h=routeHarness(t);
  h.f.collected.snapshot(h.f.admin,'design',{version:1,generatedAt:h.f.clock(),rows:[row('awwwards:a')],expectedExclusionsSeq:0},{session:'h-robot',expiresAt:new Date(Date.now()+DAY_MS).toISOString()});
  const hidden=h.f.save({sourceId:'awwwards:a',...fields()}).item;
  const read=async who=>{const res={headers:{},setHeader(k,v){this.headers[k]=v;}};
    await h.collectedRoutes({who,method:'GET',headers:{origin:ORIGIN}},res,{url:new URL('/api/collected/design',ORIGIN)});return res.sent;};
  const robotHttp=await read('robot'),adminHttp=await read('admin');
  assert.equal(robotHttp.status,200);assert.equal(robotHttp.payload.rows[0].curation,null);assert.equal(JSON.stringify(robotHttp.payload).includes(hidden.id),false);
  assert.equal(adminHttp.payload.rows[0].curation.id,hidden.id);
});

test('GB3 판단 전 수: design 판이 비었거나 모두 판단한 줄이면 3,000건 차단 원장을 읽지 않고, 기다리는 줄이 있을 때만 한 번 읽는다',t=>{
  const f=fixture(t);
  many(f,2990);
  const spy=countDeletedReads(f);
  assert.equal(f.collected.sections(f.admin).sections.find(s=>s.section==='design').undecided,0);
  assert.equal(f.collected.badgeCount(f.admin).undecided,0);
  assert.equal(spy.reads(),0,'empty design board never parses the block list');
  f.upload([row('awwwards:a'),row('awwwards:b')]);
  const browser=f.ctx('browser-gb3');
  f.collected.decide(f.admin,'design',{id:'awwwards:a',status:'써 볼 것'},browser);
  f.collected.decide(f.admin,'design',{id:'awwwards:b',status:'보류'},browser);
  spy.reset();
  assert.equal(f.collected.sections(f.admin).sections.find(s=>s.section==='design').undecided,0);
  assert.equal(f.collected.badgeCount(f.admin).undecided,0);
  assert.equal(spy.reads(),0,'all rows decided: no read');
  f.upload([row('awwwards:a'),row('awwwards:b'),row('awwwards:c')]);
  spy.reset();
  assert.equal(f.collected.sections(f.admin).sections.find(s=>s.section==='design').undecided,1);
  assert.equal(spy.reads(),1,'one waiting row: one read');
  f.remove({sourceId:'awwwards:c',baseSeq:f.meta().nextSeq});
  spy.reset();
  assert.equal(f.collected.badgeCount(f.admin).undecided,0,'a deleted waiting row is still excluded');
  assert.equal(spy.reads(),1);
});

test('GD1 · GE1 sourceId:null은 생략이 아니다: { id, sourceId:null }이 출처 있는 템플릿이면(또는 그 반대면) save · delete · restore 모두 400이고 아무것도 바뀌지 않는다',t=>{
  const f=fixture(t);
  f.upload([row('awwwards:a')]);
  const sourced=f.save({sourceId:'awwwards:a',...fields()}).item,hand=manual(f,1);
  const before=ledger(f);
  const bad=[
    ()=>f.save({id:sourced.id,sourceId:null,expectedRevision:sourced.revision,title:'바꿈'}),
    ()=>f.save({id:hand.id,sourceId:'awwwards:a',expectedRevision:hand.revision,title:'바꿈'}),
    ()=>f.remove({id:sourced.id,sourceId:null,expectedRevision:sourced.revision}),
    ()=>f.remove({id:hand.id,sourceId:'awwwards:a',expectedRevision:hand.revision}),
    ()=>f.remove({sourceId:null,expectedRevision:sourced.revision}),
    ()=>f.restore({sourceId:null,expectedRevision:1}),
  ];
  bad.forEach((call,i)=>assert.throws(call,e=>e.status===400&&e.code==='SYNK_DESIGN_TPL_INVALID'&&['sourceId','id'].includes(e.field),String(i)));
  assert.equal(ledger(f),before,'refused requests commit nothing');
  // 맞는 주장은 통과한다
  const renamed=f.save({id:hand.id,sourceId:null,expectedRevision:hand.revision,title:'수동 이름'}).item;
  assert.equal(renamed.title,'수동 이름');
  const gone=f.remove({id:sourced.id,expectedRevision:sourced.revision}).item;
  const goneHand=f.remove({id:hand.id,sourceId:null,expectedRevision:renamed.revision}).item;
  const mid=ledger(f);
  assert.throws(()=>f.restore({id:gone.id,sourceId:null,expectedRevision:gone.revision}),{status:400,code:'SYNK_DESIGN_TPL_INVALID'});
  assert.throws(()=>f.restore({id:goneHand.id,sourceId:'awwwards:a',expectedRevision:goneHand.revision}),{status:400,code:'SYNK_DESIGN_TPL_INVALID'});
  assert.equal(ledger(f),mid);
  assert.equal(f.restore({id:gone.id,sourceId:'awwwards:a',expectedRevision:gone.revision}).item.status,'draft');
  assert.equal(f.restore({id:goneHand.id,sourceId:null,expectedRevision:goneHand.revision}).item.status,'draft');
});

test('GD2 출처 주소 쿼리 · 해시의 비밀값은 sourceUrl · 차단 그림에 남지 않는다',t=>{
  const cases=[
    ['https://ex.example/p?utm_source=x&token=abc#top','https://ex.example/p'],
    ['https://ex.example/p?ref=home#section','https://ex.example/p?ref=home#section'],
    ['https://ex.example/p?q=sk-ant-'+'a'.repeat(24),'https://ex.example/p'],
    ['https://ex.example/p?q=sk-ant%2D'+'a'.repeat(24),'https://ex.example/p'],
    ['https://ex.example/p#access_token=abc&state=1','https://ex.example/p'],
    ['https://ex.example/p?X-Amz-Signature=abc&X-Amz-Credential=k','https://ex.example/p'],
    ['https://ex.example/p?api_key=1','https://ex.example/p'],['https://ex.example/p?apikey=1','https://ex.example/p'],
    ['https://ex.example/p?session=1','https://ex.example/p'],['https://ex.example/p?code=1','https://ex.example/p'],
    ['https://ex.example/p?jwt=1#x','https://ex.example/p'],['https://ex.example/p?password=1','https://ex.example/p'],
    ['https://ex.example/p?ok=1#auth=1','https://ex.example/p'],['https://ex.example/p?ref=1#token=sk-ant-'+'b'.repeat(24),'https://ex.example/p'],
    ['https://ex.example/p?a=%ZZ','https://ex.example/p'],
    ['https://ex.example/ghp_'+'a'.repeat(30)+'/x',''],
    ['javascript:alert(1)',''],['https://user:pw@ex.example/',''],['','' ],
  ];
  for(const [input,expected] of cases)assert.equal(designSafeUrl(input),expected,input);
  const f=fixture(t);
  f.upload([row('awwwards:a',{url:'https://ex.example/a?ref=x&access_token=SECRET1#k'}),row('awwwards:b',{url:'https://ex.example/b?sig=SECRET2'})]);
  const promoted=f.save({sourceId:'awwwards:a',...fields()}).item;
  assert.equal(promoted.sourceUrl,'https://ex.example/a');
  f.remove({sourceId:'awwwards:b',baseSeq:f.meta().nextSeq});
  f.remove({id:promoted.id,expectedRevision:promoted.revision});
  assert.equal(f.source('awwwards:b').rowSnapshot.url,'https://ex.example/b');
  assert.equal(f.source('awwwards:a').rowSnapshot.url,'https://ex.example/a');
  const text=JSON.stringify(f.store.all(KINDS.items))+JSON.stringify(f.store.all(KINDS.deleted))+JSON.stringify(f.design.curation(f.admin,f.ctx()));
  for(const secret of ['SECRET1','SECRET2','access_token'])assert.equal(text.includes(secret),false,secret);
});

test('GA5 pwd · pass · passwd · cookie · bearer · otp · pin 파라미터도 sourceUrl · 차단 그림에서 쿼리 · 해시를 벗긴다',t=>{
  const cases=[
    ['https://ex.example/p?pwd=example-pass','https://ex.example/p'],['https://ex.example/p?pass=secret','https://ex.example/p'],
    ['https://ex.example/p?pass=1234','https://ex.example/p'],['https://ex.example/p?user_pwd=1234','https://ex.example/p'],
    ['https://ex.example/p?user_pwd=abc','https://ex.example/p'],['https://ex.example/p?passwd=abc','https://ex.example/p'],
    ['https://ex.example/p#pwd=secret','https://ex.example/p'],['https://ex.example/p?ref=1#pwd=secret','https://ex.example/p'],
    ['https://ex.example/p?cookie=1','https://ex.example/p'],['https://ex.example/p?bearer=1','https://ex.example/p'],
    ['https://ex.example/p?otp=1','https://ex.example/p'],['https://ex.example/p?pin=1','https://ex.example/p'],['https://ex.example/p?user_pin=1','https://ex.example/p'],
    ['https://ex.example/p?ref=home#section','https://ex.example/p?ref=home#section'],['https://ex.example/p?spinner=1','https://ex.example/p?spinner=1'],
  ];
  for(const [input,expected] of cases)assert.equal(designSafeUrl(input),expected,input);
  const f=fixture(t);
  f.upload([row('awwwards:a',{url:'https://ex.example/a?pwd=example-pass'}),row('awwwards:b',{url:'https://ex.example/b?pass=1234'}),
    row('awwwards:c',{url:'https://ex.example/c?user_pwd=abc'}),row('awwwards:d',{url:'https://ex.example/d#pwd=secret'})]);
  const promoted=['a','c'].map(k=>f.save({sourceId:'awwwards:'+k,...fields()}).item);
  assert.deepEqual(promoted.map(p=>p.sourceUrl),['https://ex.example/a','https://ex.example/c']);
  f.remove({sourceId:'awwwards:b',baseSeq:f.meta().nextSeq});
  f.remove({sourceId:'awwwards:d',baseSeq:f.meta().nextSeq});
  for(const p of promoted)f.remove({id:p.id,expectedRevision:p.revision});
  for(const k of ['a','b','c','d'])assert.equal(f.source('awwwards:'+k).rowSnapshot.url,'https://ex.example/'+k,k);
  const text=JSON.stringify(f.store.all(KINDS.items))+JSON.stringify(f.store.all(KINDS.deleted))+JSON.stringify(f.design.curation(f.admin,f.ctx()));
  for(const secret of ['example-pass','pass=1234','pwd=abc','pwd=secret'])assert.equal(text.includes(secret),false,secret);
});

test('GD3 없는 달 · 날(2026-13-01 · 2026-02-30)은 RangeError 없이 false이고, 차단 그림은 오늘 날짜로 채운다',()=>{
  for(const day of ['2026-13-01','2026-00-10','2026-02-30','2026-12-32'])assert.doesNotThrow(()=>assert.equal(designRealDay(day),false,day));
  for(const day of ['2026-12-05','2024-02-29'])assert.equal(designRealDay(day),true,day);
  for(const value of [null,undefined,20261205,'2026-1-05'])assert.equal(designRealDay(value),false);
  const snap=designRowSnapshot({title:'x',collectedAt:'2026-13-01'},'2026-12-08');
  assert.equal(snap.collectedAt,'2026-12-08');
});

test('GD4 고정 · 해제를 거듭해도 pinOrder는 1..N(최대 12)으로 정규화되고, 잰 최악 바이트는 실제 응답 크기 이상이다',async t=>{
  const h=routeHarness(t);const f=h.f;
  const items=Array.from({length:12},(_,i)=>f.save({sourceId:null,requestId:REQ(i+1),...fields({title:'고정 '+i}),publish:true}).item);
  for(const item of items)f.toggle({id:item.id,expectedRevision:f.item(item.id).revision,action:'pin'});
  for(let round=0;round<40;round++){
    const target=items[round%12];
    f.toggle({id:target.id,expectedRevision:f.item(target.id).revision,action:'unpin'});
    f.toggle({id:target.id,expectedRevision:f.item(target.id).revision,action:'pin'});
  }
  const orders=items.map(item=>f.item(item.id).pinOrder);
  assert.ok(orders.every(order=>order>=1&&order<=12),orders.join());
  assert.deepEqual([...orders].sort((a,b)=>a-b),Array.from({length:12},(_,i)=>i+1));
  // 해제 뒤 고정하면 남은 고정 항목 1..11 다음 12에 선다
  const last=items[3];
  f.toggle({id:last.id,expectedRevision:f.item(last.id).revision,action:'unpin'});
  assert.equal(f.toggle({id:last.id,expectedRevision:f.item(last.id).revision,action:'pin'}).item.pinOrder,12);
  // 최악 모양은 두 고정 모양 가운데 더 큰 쪽이고, 실제 고객 응답 바이트가 잰 catalogBytes를 넘지 않는다
  for(const item of items){
    const doc=f.item(item.id),worst=Buffer.byteLength(JSON.stringify(designTemplateDto(doc,{worst:true})));
    for(const shape of [{pinned:true,pinOrder:12},{pinned:false,pinOrder:null},{pinned:true,pinOrder:1}])
      assert.ok(worst>=Buffer.byteLength(JSON.stringify(designTemplateDto({...doc,...shape}))));
  }
  const answer=await h.native();
  assert.equal(answer.status,200);
  assert.ok(Buffer.byteLength(JSON.stringify(answer.body))<=f.meta().catalogBytes,'actual response fits the measured worst size');
});

test('GE2 출처 없는 수동 템플릿을 purge해도 nextSeq가 하나 오른다(모든 원장 변경에 전역 단조 번호)',t=>{
  const f=fixture(t);
  const hand=manual(f,1);
  const gone=f.remove({id:hand.id,expectedRevision:hand.revision}).item;
  const before=f.meta().nextSeq;
  const out=f.purge({id:gone.id,expectedRevision:gone.revision});
  assert.equal(out.purgedId,hand.id);assert.equal(out.deletedSource,null);
  assert.equal(f.meta().nextSeq,before+1);assert.equal(out.meta.nextSeq,before+1);
  // 출처 있는 템플릿 purge도 여전히 한 번(차단 원장의 새 판 번호)
  f.upload([row('awwwards:a')]);
  const s=f.save({sourceId:'awwwards:a',...fields()}).item;
  const sGone=f.remove({id:s.id,expectedRevision:s.revision}).item;
  const b2=f.meta().nextSeq;
  f.purge({id:sGone.id,expectedRevision:sGone.revision});
  assert.equal(f.meta().nextSeq,b2+1);assert.equal(f.source('awwwards:a').revision,b2+1);
});

test('GC1 If-None-Match 태그 안의 빈칸 · 탭 · 제어 문자는 문법 오류다: "old tag", <지금 태그>는 304가 아니라 200',async t=>{
  const tag='"dtpl-v1-o-3-0123456789abcdef"';
  for(const header of [`"old tag", ${tag}`,`"a\tb", ${tag}`,`"a\u0001b", ${tag}`,`W/"x y",${tag}`,`"a\u007fb", ${tag}`])assert.equal(ifNoneMatchHits(header,tag),false,JSON.stringify(header));
  assert.equal(ifNoneMatchHits(`"old-tag", ${tag}`,tag),true);
  assert.equal(ifNoneMatchHits(`"é", ${tag}`.replace('é','\x80'),tag),true,'obs-text is allowed');
  const h=routeHarness(t);
  const first=await h.native();
  const again=await h.native({headers:{authorization:'Bearer alice','if-none-match':`"old tag", ${first.headers.ETag}`}});
  assert.equal(again.status,200);assert.equal(again.body.version,1);
});

test('GC2 이용권 훅이 답하지 않으면 accessTimeoutMs 뒤 503 TEMPORARY_UNAVAILABLE로 끝낸다(기본 10초)',async t=>{
  const h=routeHarness(t,{env:{SYNK_SOLIO_CATALOG_REQUIRE_ENTITLEMENT:'1'},canAccessCatalog:()=>new Promise(()=>{}),accessTimeoutMs:30});
  const started=Date.now();
  const stuck=await h.native();
  assert.deepEqual([stuck.status,stuck.body.error.code,stuck.body.error.retryable],[503,'TEMPORARY_UNAVAILABLE',true]);
  assert.ok(Date.now()-started<5000);
  // 스위치가 꺼져 있어도 훅이 멈추면 같은 503이다
  const open=routeHarness(t,{canAccessCatalog:()=>new Promise(()=>{}),accessTimeoutMs:20});
  assert.equal((await open.native()).status,503);
  // 제때 답하면 그대로 따른다(동기 값 · 던짐도)
  assert.equal((await routeHarness(t,{canAccessCatalog:()=>true,accessTimeoutMs:20}).native()).status,200);
  assert.equal((await routeHarness(t,{canAccessCatalog:()=>{throw new Error('x');},accessTimeoutMs:20}).native()).status,503);
});

test('GC3 고객 카탈로그 길의 GET 밖 방법은 405와 Allow: GET이다',async t=>{
  const h=routeHarness(t);
  for(const method of ['POST','PUT','DELETE','HEAD','OPTIONS']){
    const out=await h.native({method});
    assert.equal(out.status,405,method);assert.equal(out.headers.Allow,'GET',method);
  }
  assert.equal((await h.native()).headers.Allow,undefined,'200 carries no Allow header');
});

test('GF1 purge-exclusions: 두 건은 둘 다 지우고, 하나라도 충돌하면 두 건과 메타를 그대로 둔다',t=>{
  const f=fixture(t);
  f.upload([row('awwwards:a'),row('awwwards:b')]);
  f.remove({sourceId:'awwwards:a',baseSeq:f.meta().nextSeq});f.remove({sourceId:'awwwards:b',baseSeq:f.meta().nextSeq});
  const a=f.source('awwwards:a'),b=f.source('awwwards:b');
  const before=ledger(f),meta=f.meta();
  assert.throws(()=>f.purgeEx({items:[{sourceId:'awwwards:a',expectedRevision:a.revision},{sourceId:'awwwards:b',expectedRevision:b.revision-1}]}),{status:409,code:'SYNK_DESIGN_TPL_CONFLICT'});
  assert.equal(ledger(f),before);assert.deepEqual(f.meta(),meta);
  assert.deepEqual([f.source('awwwards:a'),f.source('awwwards:b')],[a,b]);
  const out=f.purgeEx({items:[{sourceId:'awwwards:a',expectedRevision:a.revision},{sourceId:'awwwards:b',expectedRevision:b.revision}]});
  assert.deepEqual(out.purgedSourceIds,['awwwards:a','awwwards:b']);
  assert.deepEqual([f.source('awwwards:a'),f.source('awwwards:b')],[null,null]);
  assert.deepEqual(f.design.exclusions(f.admin).deletedSourceIds,[]);
  assert.equal(f.meta().exclusionsSeq,meta.nextSeq+1);assert.equal(f.meta().nextSeq,meta.nextSeq+1);
});

test('GF2 이미 게시한 항목의 수정 저장도 최악 1건 6KB와 전체 300KB를 다시 잰다(422 · 409, 판 번호 그대로)',{timeout:60000},t=>{
  const f=fixture(t);
  const small=f.save({sourceId:null,requestId:REQ(1),...fields({title:'작은 항목'}),publish:true}).item;
  const big=(()=>{try{f.save({id:small.id,expectedRevision:small.revision,...hugeFields(0)});}catch(error){return error;}})();
  assert.equal(big.status,422);assert.equal(big.code,'SYNK_DESIGN_TPL_ITEM_TOO_BIG');
  assert.equal(f.item(small.id).revision,small.revision);
  for(let i=2;i<=60;i++){
    try{f.save({sourceId:null,requestId:REQ(100+i),...nearCap(i),publish:true});}
    catch(error){assert.equal(error.code,'SYNK_DESIGN_TPL_CATALOG_TOO_BIG');break;}
  }
  const smallBytes=Buffer.byteLength(JSON.stringify(designTemplateDto(f.item(small.id),{worst:true})));
  let room=DESIGN_TEMPLATE_LIMITS.catalogBytes-f.meta().catalogBytes;
  if(smallBytes+room+40>DESIGN_TEMPLATE_LIMITS.itemBytes-100){
    f.save({sourceId:null,requestId:REQ(500),...sized(500,room-3000),publish:true});
    room=DESIGN_TEMPLATE_LIMITS.catalogBytes-f.meta().catalogBytes;
  }
  assert.ok(room>0&&smallBytes+room+40<DESIGN_TEMPLATE_LIMITS.itemBytes);
  const grown=sized(1,smallBytes+room+40);
  const refused=(()=>{try{f.save({id:small.id,expectedRevision:small.revision,...grown});}catch(error){return error;}})();
  assert.equal(refused.status,409);assert.equal(refused.code,'SYNK_DESIGN_TPL_CATALOG_TOO_BIG');assert.ok(refused.catalogBytes>DESIGN_TEMPLATE_LIMITS.catalogBytes);
  assert.equal(f.item(small.id).revision,small.revision,'refused edit keeps the old revision');
  // 남은 자리 안의 수정은 통과한다
  const fits=sized(1,smallBytes+room-40);
  assert.equal(f.save({id:small.id,expectedRevision:small.revision,...fits}).item.status,'published');
});

test('GF3 시계가 흐른 뒤 게시 항목의 adminNote만 고쳐도 고객 updatedAt · catalogRevision · etag는 그대로다',t=>{
  const f=fixture(t);
  const live=f.save({sourceId:null,requestId:REQ(1),...fields(),publish:true}).item;
  const m=f.meta(),catalog=f.design.customerCatalog();
  f.advance(3*DAY_MS);
  const noted=f.save({id:live.id,expectedRevision:live.revision,adminNote:'사흘 뒤 남긴 메모'}).item;
  assert.notEqual(noted.updatedAt,live.updatedAt,'the item itself records the edit');
  assert.deepEqual([f.meta().updatedAt,f.meta().catalogRevision,f.meta().etag],[m.updatedAt,m.catalogRevision,m.etag]);
  assert.equal(f.design.customerCatalog().updatedAt,catalog.updatedAt);
});

test('GF4 결정론적 id와 차단 열쇠는 SHA-256 고정 값과 같다(구현과 독립된 기대값)',()=>{
  assert.equal(designTemplateIdOf('awwwards:garcy-studio'),'tpl_354dc99d7716dd3a');
  assert.equal(designSourceKey('awwwards:garcy-studio'),'354dc99d7716dd3a1b574bdda5d7ad6121c9e08c');
  assert.equal(designTemplateIdOf('recent:abc'),'tpl_3344316b4ccdec27');
  assert.equal(designSourceKey('recent:abc'),'3344316b4ccdec27523e7a20ab80912583f918f9');
});

test('GF5 글 칸 길이는 UTF-16 .length다: 서로게이트 쌍 30개(60)는 받고 61부터 400',t=>{
  const f=fixture(t);
  const smile='\u{1F600}';
  assert.equal(smile.repeat(30).length,60);
  assert.equal(manual(f,1,{title:smile.repeat(30)}).title,smile.repeat(30));
  for(const title of [smile.repeat(30)+'a',fill(59)+smile,smile.repeat(31)])assert.throws(()=>manual(f,2,{title}),{status:400,code:'SYNK_DESIGN_TPL_INVALID',field:'title'});
  assert.equal(manual(f,3,{summary:smile.repeat(70)}).summary.length,140);
  assert.throws(()=>manual(f,4,{summary:smile.repeat(70)+'a'}),{status:400,field:'summary'});
  assert.throws(()=>manual(f,5,{moodTags:[smile.repeat(10)+'a']}),{status:400});
});

test('GG1 판 올리기 길: 비어 있지 않은 제외 목록이 409와 200 답에 그대로 실린다',async t=>{
  const h=routeHarness(t);const f=h.f;
  f.upload([row('awwwards:a'),row('awwwards:b'),row('awwwards:c')]);
  f.collected.decide(f.admin,'design',{id:'awwwards:b',status:'안 씀'},f.ctx('browser-gg1'));
  f.remove({sourceId:'awwwards:c',baseSeq:f.meta().nextSeq});
  const seq=f.meta().exclusionsSeq;
  const sent={};
  const routes=createCollectedRoutes({service:f.collected,body:async r=>r.payload,send:(r,status,payload)=>{sent.status=status;sent.payload=payload;},
    session:()=>({hash:'h-robot',user:f.admin,body:{csrfToken:'csrf-robot'},expiresAt:new Date(Date.now()+DAY_MS).toISOString()}),origin:ORIGIN});
  const post=async payload=>routes({method:'POST',headers:{origin:ORIGIN,'x-csrf-token':'csrf-robot'},payload},{headers:{},setHeader(){}},{url:new URL('/api/collected/design/snapshot',ORIGIN)});
  f.advance(1000);
  await post({version:1,generatedAt:f.clock(),rows:[row('awwwards:a')],expectedExclusionsSeq:seq-1});
  assert.equal(sent.status,409);
  assert.deepEqual([sent.payload.code,sent.payload.deletedSourceIds,sent.payload.skippedSourceIds,sent.payload.exclusionsSeq],['SYNK_COLLECTED_EXCLUSIONS_STALE',['awwwards:c'],['awwwards:b'],seq]);
  await post({version:1,generatedAt:f.clock(),rows:[row('awwwards:a')],expectedExclusionsSeq:seq});
  assert.equal(sent.status,200);
  assert.deepEqual([sent.payload.stored,sent.payload.deletedSourceIds,sent.payload.skippedSourceIds,sent.payload.exclusionsSeq],[true,['awwwards:c'],['awwwards:b'],seq]);
});

test('GG2 한 길에서 이용권 스위치를 켜고 끄면 open ↔ entitlement가 바로 바뀌고 ETag도 정책마다 다르다',async t=>{
  const env={};
  const h=routeHarness(t,{env,canAccessCatalog:async account=>account===ALICE});
  const open=await h.native();
  assert.deepEqual([open.status,open.body.accessMode],[200,'open']);assert.match(open.headers.ETag,/^"dtpl-v1-o-/);
  env.SYNK_SOLIO_CATALOG_REQUIRE_ENTITLEMENT='1';
  const ent=await h.native({headers:{authorization:'Bearer alice','if-none-match':open.headers.ETag}});
  assert.deepEqual([ent.status,ent.body.accessMode],[200,'entitlement'],'the old open tag never yields 304');
  assert.match(ent.headers.ETag,/^"dtpl-v1-e-/);
  assert.equal((await h.native({headers:{authorization:'Bearer bob'}})).body.error.code,'ENTITLEMENT_REQUIRED');
  env.SYNK_SOLIO_CATALOG_REQUIRE_ENTITLEMENT=' 0 ';
  const back=await h.native({headers:{authorization:'Bearer alice','if-none-match':ent.headers.ETag}});
  assert.deepEqual([back.status,back.body.accessMode,back.headers.ETag],[200,'open',open.headers.ETag]);
});

test('GG3 분당 한도는 기본 60이고 주소마다 따로 센다(계정 한도도 따로)',async t=>{
  const h=routeHarness(t,{clientAddress:req=>req.ip||'127.0.0.1'});
  for(let i=0;i<60;i++)assert.equal((await h.native({ip:'10.0.0.1'})).status,200,String(i));
  const limited=await h.native({ip:'10.0.0.1'});
  assert.deepEqual([limited.status,limited.body.error.code],[429,'RATE_LIMITED']);
  assert.equal((await h.native({ip:'10.0.0.2',headers:{authorization:'Bearer bob'}})).status,200,'another address and account is untouched');
  assert.equal((await h.native({ip:'10.0.0.1',headers:{authorization:'Bearer bob'}})).status,429,'the exhausted address stays limited for any account');
  assert.equal((await h.native({ip:'10.0.0.3'})).status,429,'the exhausted account stays limited from any address');
});

test('GG4 고객 카탈로그: homepage가 아닌 게시 항목은 빼고, 같은 publishedAt이면 id 사전순이다',t=>{
  const f=fixture(t);
  const made=[1,2,3,4].map(n=>f.save({sourceId:null,requestId:REQ(n),...fields({title:'같은 시각 '+n}),publish:true}).item);
  assert.equal(new Set(made.map(item=>item.publishedAt)).size,1);
  const odd={...made[0],id:'tpl_branding_only',targets:['branding'],title:'브랜딩 전용'};
  f.store.put(KINDS.items,odd.id,odd);
  const ids=f.design.customerCatalog().templates.map(item=>item.id);
  assert.deepEqual(ids,made.map(item=>item.id).sort());
  assert.equal(ids.includes('tpl_branding_only'),false);
  f.toggle({id:made[3].id,expectedRevision:f.item(made[3].id).revision,action:'pin'});
  assert.equal(f.design.customerCatalog().templates[0].id,made[3].id,'pinned first');
});

test('GG5 디자인이 아닌 칸(opensource)은 줄이 있어도 차단 원장을 읽지 않고 curation · deleted 칸도 없다',t=>{
  const f=fixture(t);
  many(f,10);
  f.collected.snapshot(f.admin,'opensource',{version:1,generatedAt:f.clock(),rows:[row('gh:x/y',{url:'https://github.com/x/y'})]},f.tool());
  const spy=countDeletedReads(f);
  const view=f.collected.view(f.admin,'opensource',f.ctx());
  assert.equal(view.rows.length,1);
  assert.equal(Object.hasOwn(view.rows[0],'curation'),false);assert.equal(Object.hasOwn(view.rows[0],'deleted'),false);
  assert.equal(spy.reads(),0);
});

test('GG6 비연결 차단 3,000건이 꽉 찬 상태에서도 출처 연결 초안 · 수동 초안 삭제는 통과한다',t=>{
  const f=fixture(t);
  f.upload([row('awwwards:a'),row('awwwards:b')]);
  const draft=f.save({sourceId:'awwwards:a',...fields()}).item,hand=manual(f,1);
  many(f,3000);
  assert.throws(()=>f.remove({sourceId:'awwwards:b',baseSeq:f.meta().nextSeq}),{status:409,code:'SYNK_DESIGN_TPL_EXCLUSIONS_FULL'});
  const gone=f.remove({id:draft.id,expectedRevision:draft.revision});
  assert.deepEqual([gone.item.status,gone.deletedSource.templateId,gone.deletedSource.active],['deleted',draft.id,true]);
  assert.equal(f.remove({id:hand.id,expectedRevision:hand.revision}).item.status,'deleted');
  assert.equal(f.design.curation(f.admin,f.ctx()).meta.unlinkedExclusionCount,3000);
});

test('GH1 409로 끝난 쓰기는 원장 · 메타 · 판단 세션 등록 어느 것도 커밋하지 않는다(저장소를 직접 본다)',t=>{
  const f=fixture(t);
  f.upload([row('awwwards:a'),row('awwwards:b')]);
  const live=f.save({sourceId:'awwwards:a',...fields()}).item;
  f.remove({sourceId:'awwwards:b',baseSeq:f.meta().nextSeq});
  const gone=f.remove({id:live.id,expectedRevision:live.revision}).item;
  many(f,3000);
  const tab=f.ctx('fresh-tab');
  const before=ledger(f);
  const conflicts=[
    ()=>f.save({id:gone.id,expectedRevision:gone.revision+1,title:'x'},tab),
    ()=>f.remove({sourceId:'awwwards:b',baseSeq:f.meta().nextSeq},tab),
    ()=>f.purge({id:gone.id,expectedRevision:gone.revision},tab),
    ()=>f.restore({id:gone.id,expectedRevision:gone.revision+5},tab),
    ()=>f.purgeEx({items:[{sourceId:'awwwards:b',expectedRevision:f.source('awwwards:b').revision+1}]},tab),
  ];
  for(const [i,call] of conflicts.entries()){
    assert.throws(call,e=>e.status===409,String(i));
    assert.equal(ledger(f),before,`409 #${i} committed nothing`);
  }
  // 거절만 당한 탭은 판단 세션으로 등록되지 않았다 — 그 세션으로 판을 올릴 수 있다
  f.advance(1000);
  assert.equal(f.collected.snapshot(f.admin,'design',{version:1,generatedAt:f.clock(),rows:[row('awwwards:a')],expectedExclusionsSeq:f.meta().exclusionsSeq},tab).stored,true);
});

test('GA6 민감 파라미터는 낱말 단위로 본다: view · design · keyword · author와 #compass · #keyboard-shortcuts는 남기고, pwd · pass · apiKey · access_token · id_token · #/route?token · X-Amz-Signature는 벗긴다',()=>{
  const keep=['https://ex.example/p?view=project#compass','https://ex.example/p?design=dark','https://ex.example/p?keyword=ui&author=kim#keyboard-shortcuts'];
  for(const url of keep)assert.equal(designSafeUrl(url),url,url);
  const strip=['https://ex.example/p?pwd=example-pass','https://ex.example/p?pass=1234','https://ex.example/p?apiKey=x','https://ex.example/p?access_token=x',
    'https://ex.example/p#id_token=x','https://ex.example/p#/route?token=x','https://ex.example/p?X-Amz-Signature=x'];
  for(const url of strip)assert.equal(designSafeUrl(url),'https://ex.example/p',url);
  for(const name of ['keyword','author','design','keyboard','view','compass','spinner','passage'])assert.equal(designSensitiveName(name),false,name);
  for(const name of ['apiKey','api_key','X-Amz-Signature','id_token','sessionId','user-pin','oauthState','clientSecret','sid'])assert.equal(designSensitiveName(name),true,name);
});

test('r4 GA3 authorization · accesskey 같은 이름은 다시 벗기고, view · design · author는 그대로 남긴다',()=>{
  for(const url of ['https://ex.example/p?authorization=demo-value','https://ex.example/p?accesskey=demo-value','https://ex.example/p?Authorization=demo-value',
    'https://ex.example/p?accessKey=demo-value','https://ex.example/p?secretkey=demo-value','https://ex.example/p?privateKey=demo-value',
    'https://ex.example/p?authkey=demo-value','https://ex.example/p?signingkey=demo-value','https://ex.example/p?sessionid=demo-value',
    'https://ex.example/p?csrf=demo-value','https://ex.example/p?_xsrf=demo-value','https://ex.example/p#authorization=demo-value'])
    assert.equal(designSafeUrl(url),'https://ex.example/p',url);
  for(const url of ['https://ex.example/p?view=project#compass','https://ex.example/p?design=dark','https://ex.example/p?author=kim'])
    assert.equal(designSafeUrl(url),url,url);
  for(const name of ['authorization','accesskey','secretkey','privatekey','authkey','signingkey','sessionid','csrf','xsrf'])assert.equal(designSensitiveName(name),true,name);
  for(const name of ['author','authors','view','design'])assert.equal(designSensitiveName(name),false,name);
});
