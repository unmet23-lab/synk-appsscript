// SYNK Workspace 5대 자동화 · 생산성 통합 시험(2026-12-07, docs/설계_워크스페이스_5대생산성_20261207.md).
// 기능 1 운영 승인함 시안 미리보기, 기능 2 오늘 1분 결재판, 기능 3 오리진 직통 지시, 기능 4 상위 25% 후속 3편, 기능 5 AI 연료통과 서버 조종석을
// 서비스 · 실제 회사 서버 HTTP · PC 동기화 판 정합 · 화면 단축키까지 결정적으로 본다. 네트워크는 127.0.0.1 시험 서버만 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Store} from './store.mjs';
import {createOpsApprovalsService,normalizeOpsApprovalSnapshot,OPS_APPROVAL_KINDS,OPS_APPROVAL_ITEM_KINDS} from './ops-approvals.mjs';
import {workspaceMediaNames} from './workspace-media.mjs';
import {createHitFollowupService,HIT_FOLLOWUP_KIND} from './hit-followup.mjs';
import {createQuickDecisionsService} from './quick-decisions.mjs';
import {createOriginBoardService,normalizeOriginBoardSync} from './origin-board.mjs';
import {createOpsCockpitService,normalizeOpsCockpitSync,OPS_COCKPIT_ACTIONS} from './ops-cockpit.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const repoRoot=resolve(here,'../../../../..');
const require=createRequire(import.meta.url);
const NOW=Date.parse('2026-12-07T03:00:00.000Z');
const DAY=86400000;
const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;

function fixture(t,{cards=[]}={}){
  const directory=mkdtempSync(join(tmpdir(),'synk-5pillars-')),store=new Store(directory);
  let now=NOW;
  const clock=()=>new Date(now).toISOString();
  const learning={calls:0,cards,workspace(){this.calls++;return {cards:this.cards};}};
  const hitFollowup=createHitFollowupService({store,publicationLearning:learning,clock});
  const ops=createOpsApprovalsService({store,clock,hitFollowup});
  const origin=createOriginBoardService({store,clock});
  const cockpit=createOpsCockpitService({store,clock});
  const admin=store.createUser({email:'p5-admin@example.test',name:'Admin',role:'admin'});
  const robot=store.createUser({email:'p5-robot@example.test',name:'Automation',role:'admin'});
  const member=store.createUser({email:'p5-member@example.test',name:'Member',role:'member'});
  t.after(()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  return {store,ops,hitFollowup,origin,cockpit,learning,admin,robot,member,advance:ms=>{now+=ms;},iso:(offset=0)=>new Date(now+offset).toISOString(),now:()=>now};
}
const media=(n,kind='image',over={})=>({id:uuid(n),kind,mimeType:kind==='image'?'image/png':'video/mp4',byteSize:1024,label:`시안 ${n}`,...over});
const previewItem=(over={})=>({id:'preview-approval:poster:9',kind:'preview-approval',title:'12월 포스터 시안',status:'pending',fingerprint:'fp-preview',
  okLabel:'좋아',noLabel:'다시 요청',meta:{media:[media(1),media(2,'video')],choices:[{index:1,name:'A안',mediaId:uuid(1)},{index:2,name:'B안',mediaId:uuid(2)}]},...over});
const snap=(f,items,over={})=>({version:1,generatedAt:f.iso(),channel:'workspace',items,...over});
const saveMedia=(f,n,mimeType='image/png')=>f.ops.saveMedia(f.admin,{id:uuid(n),diskName:`${uuid(n)}.${mimeType==='image/png'?'png':'mp4'}`,mimeType,byteSize:2048,sha256:'a'.repeat(64)});
// 성과 학습(publication-learning.mjs)이 v2 §6 상위 25%로 판정한 카드 꼴.
const hitCard=(entryId,over={})=>({entryId,title:`터진 릴스 ${entryId}`,channelName:'SYNK 랩',platform:'instagram',url:'https://www.instagram.com/reel/Hit1/',
  format:{id:'reels-3cut',label:'3컷 전후 비교'},status:'ready',observedAt:new Date(NOW-2*DAY).toISOString(),dueAt:new Date(NOW-2*DAY).toISOString(),
  facts:[{id:'views',label:'조회수',value:1200,unit:'count',comparison:{status:'ready',median:400,deltaPercent:200,sampleCount:4,standing:{label:'top25',sampleCount:4}}},
    {id:'saves',label:'저장',value:30,unit:'count',comparison:{status:'ready',median:28,deltaPercent:7,sampleCount:4,standing:{label:'middle',sampleCount:4}}}],
  experiments:[{id:'repeat-format',title:'같은 형식으로 세 편 더',change:'형식과 길이, 도입은 그대로',measure:'72시간 숫자를 같은 방식으로 남겨요'}],...over});

// ── 기능 1: 운영 승인함 시안 미리보기 ──

test('기능 1: meta.media는 4건까지, 형식과 종류가 맞고 원본 파일 이름 없는 중립 라벨만, 후보 mediaId는 같은 줄 미리보기만 가리킨다',()=>{
  const ok=normalizeOpsApprovalSnapshot({version:1,generatedAt:new Date(NOW).toISOString(),channel:'workspace',items:[previewItem()]},{now:NOW});
  assert.deepEqual(ok.items[0].meta.media.map(m=>m.id),[uuid(1),uuid(2)]);
  assert.equal(ok.items[0].meta.choices[1].mediaId,uuid(2));
  assert.ok(OPS_APPROVAL_ITEM_KINDS.includes('hit-followup'));
  assert.equal(OPS_APPROVAL_KINDS.media,'opsApprovalMedia');
  const bad=meta=>assert.throws(()=>normalizeOpsApprovalSnapshot({version:1,generatedAt:new Date(NOW).toISOString(),channel:'workspace',items:[previewItem({meta})]},{now:NOW}),{status:400,code:'SYNK_OPS_INVALID'});
  bad({media:[1,2,3,4,5].map(n=>media(n))});
  bad({media:[media(1,'image',{mimeType:'video/mp4'})]});
  bad({media:[media(1,'image',{mimeType:'image/gif'})]});
  bad({media:[media(1,'image',{label:'최종_포스터_v3.png'})]});
  bad({media:[media(1,'image',{label:'C:\\Users\\yuho\\시안'})]});
  bad({media:[media(1,'image',{id:'../../etc/passwd'})]});
  bad({media:[media(1),media(1)]});
  bad({media:[media(1,'image',{byteSize:25*1024*1024+1})]});
  bad({media:[media(1,'image',{fileName:'a.png'})]});
  bad({media:[media(1)],choices:[{index:1,name:'A안',mediaId:uuid(9)}]});
});

test('기능 1: 저장한 시안 문서는 관리자만 읽고, sync는 없거나 표식된 미디어 id를 missingMediaIds로 돌려준다(GA4 · CA6)',t=>{
  const f=fixture(t);
  const saved=saveMedia(f,1);
  assert.deepEqual(saved,{ok:true,media:{id:uuid(1),kind:'image',mimeType:'image/png',byteSize:2048,url:`/api/ops-approvals/media/${uuid(1)}`}});
  assert.throws(()=>saveMedia({...f,admin:f.member},3),{status:403});
  assert.throws(()=>f.ops.saveMedia(f.admin,{id:uuid(4),diskName:`${uuid(4)}.png`,mimeType:'image/png',byteSize:25*1024*1024+1}),{status:413});
  assert.equal(f.ops.getMedia(f.admin,uuid(1)).diskName,`${uuid(1)}.png`);
  assert.equal(f.ops.getMedia(f.admin,'not-a-uuid'),null);
  assert.throws(()=>f.ops.getMedia(f.member,uuid(1)),{status:403});
  const result=f.ops.sync(f.robot,snap(f,[previewItem()]));
  assert.deepEqual(result.missingMediaIds,[uuid(2)]);
  // 원본 파일 이름은 어디에도 남지 않는다
  assert.doesNotMatch(JSON.stringify(f.store.all('opsApprovalMedia')),/fileName|label/);
});

test('기능 1: 14일 동안 판이 가리키지 않은 시안은 deletedAt 표식만 찍혀 백업 목록에서 빠지고, 24시간 뒤 문서가 정리된다(GA5)',t=>{
  const f=fixture(t);
  saveMedia(f,1);saveMedia(f,2,'video/mp4');
  assert.deepEqual(workspaceMediaNames(f.store.db).sort(),[`${uuid(1)}.png`,`${uuid(2)}.mp4`]);
  // 시안 1만 계속 가리킨다
  const keep=previewItem({meta:{media:[media(1)]}});
  f.ops.sync(f.robot,snap(f,[keep]));
  f.advance(13*DAY);f.ops.sync(f.robot,snap(f,[keep]));
  assert.equal(f.store.get('opsApprovalMedia',uuid(2)).deletedAt,undefined,'13일째는 아직 표식하지 않는다');
  f.advance(DAY+1000);f.ops.sync(f.robot,snap(f,[keep]));
  const marked=f.store.get('opsApprovalMedia',uuid(2));
  assert.ok(marked.deletedAt,'14일이 지나면 표식');
  assert.ok(!f.store.get('opsApprovalMedia',uuid(1)).deletedAt,'계속 가리키는 시안은 남는다');
  assert.deepEqual(workspaceMediaNames(f.store.db),[`${uuid(1)}.png`]);
  assert.equal(f.ops.getMedia(f.admin,uuid(2)),null);
  // 표식된 시안을 다시 가리키면 PC가 새로 올리도록 missingMediaIds에 싣는다(되살리지 않는다)
  const back=f.ops.sync(f.robot,snap(f,[previewItem({meta:{media:[media(1),media(2,'video')]}})]));
  assert.deepEqual(back.missingMediaIds,[uuid(2)]);
  f.advance(DAY);f.ops.sync(f.robot,snap(f,[keep]));
  assert.equal(f.store.get('opsApprovalMedia',uuid(2)),null,'표식 24시간 뒤 문서 정리');
  assert.ok(f.store.get('opsApprovalMedia',uuid(1)));
});

test('기능 1 · 4 · 2 실제 회사 서버 HTTP: 시안 PNG · MP4 올리기와 Range 조회, 25MB 413, 권한 · 데모 · CSRF 차단, 상위 25% 스캔, 오늘 1분 결재판 4개 출처 결정 200',{timeout:120000},async()=>{
  const run=async function(){
    const {default:assert}=await import('node:assert/strict');
    const {mkdtemp,mkdir,rm,readdir}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join,dirname,resolve}=await import('node:path');
    const {createServer}=await import('node:net');
    const {createCompanyApp}=await import(process.argv[1]);
    const directory=await mkdtemp(join(tmpdir(),'synk-5pillars-server-'));
    process.env.MESSENGER_DATA_DIR=join(directory,'host-messenger-must-stay-untouched');
    const freePort=async()=>{const probe=createServer();await new Promise(done=>probe.listen(0,'127.0.0.1',done));const port=probe.address().port;await new Promise(done=>probe.close(done));return port;};
    const password='synthetic-5pillars-password';
    let app,base,users,root;
    try{
      for(let attempt=1;;attempt++){
        const port=await freePort();root=join(directory,`attempt-${attempt}`);
        await mkdir(root,{recursive:true});
        const candidate=createCompanyApp({dataDir:root,messengerDataDir:join(root,'messenger'),port,allowTestHost:true,schedule:false,webPushEnabled:false,aiMarketEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null});
        users={robot:candidate.store.createUser({name:'Synthetic automation',email:'p5-robot@example.test',role:'admin',password}),
          boss:candidate.store.createUser({name:'Synthetic boss',email:'p5-boss@example.test',role:'admin',password}),
          member:candidate.store.createUser({name:'Synthetic member',email:'p5-member@example.test',role:'member',password})};
        try{await candidate.start();app=candidate;base='http://127.0.0.1:'+port;break;}
        catch(error){await candidate.stop().catch(()=>{});if(error?.code!=='EADDRINUSE'||attempt>=5)throw error;}
      }
      const login=async user=>{const r=await fetch(base+'/api/login',{method:'POST',headers:{Origin:base,'content-type':'application/json'},body:JSON.stringify({email:user.email,password})});
        assert.equal(r.status,200);return {details:await r.json(),cookie:r.headers.get('set-cookie').split(';')[0]};};
      const call=async(who,path,method='GET',body,{headers={},csrf=true}={})=>{
        const r=await fetch(base+path,{method,headers:{Origin:base,Cookie:who.cookie,'content-type':'application/json','sec-fetch-site':'same-origin',...(csrf?{'x-csrf-token':who.details.csrfToken}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})});
        return {status:r.status,cache:r.headers.get('cache-control'),version:r.headers.get('x-synk-data-version'),body:await r.json().catch(()=>null)};
      };
      const upload=async(who,bytes,type,{csrf=true,headers={}}={})=>{
        const r=await fetch(base+'/api/ops-approvals/media',{method:'POST',headers:{Origin:base,Cookie:who.cookie,'content-type':type,...(csrf?{'x-csrf-token':who.details.csrfToken}:{}),'x-file-name':encodeURIComponent(`유호_원본_최종.${type==='image/png'?'png':'mp4'}`),...headers},body:bytes});
        return {status:r.status,body:await r.json().catch(()=>null)};
      };
      const robot=await login(users.robot),boss=await login(users.boss),member=await login(users.member);
      const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(120,7)]);
      const mp4=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypisom'),Buffer.alloc(12,0),Buffer.alloc(4000,9)]);

      // ── 기능 1: 올리기 ──
      const image=await upload(robot,png,'image/png');
      assert.equal(image.status,200,JSON.stringify(image.body));
      assert.deepEqual(Object.keys(image.body.media).sort(),['byteSize','id','kind','mimeType','url']);
      assert.equal(image.body.media.kind,'image');assert.equal(image.body.media.byteSize,png.length);
      assert.doesNotMatch(JSON.stringify(image.body),/유호|원본|최종/);
      const video=await upload(robot,mp4,'video/mp4');
      assert.equal(video.status,200);assert.equal(video.body.media.kind,'video');
      assert.equal((await upload(member,png,'image/png')).status,403);
      assert.equal((await upload(robot,png,'image/png',{csrf:false})).status,403);
      assert.equal((await upload(robot,png,'image/png',{headers:{'X-Synk-Demo':'1'}})).status,403);
      assert.equal((await upload(robot,png,'image/png',{headers:{Origin:'https://evil.example'}})).status,403);
      assert.equal((await upload(robot,Buffer.from('GIF89a-----'),'image/gif')).status,415);
      assert.equal((await upload(robot,Buffer.from('not a png at all'),'image/png')).status,415);
      const huge=await upload(robot,Buffer.alloc(25*1024*1024+1,1),'video/mp4');
      assert.equal(huge.status,413);
      // 실패한 올리기는 파일을 남기지 않는다(받은 두 파일만)
      const files=(await readdir(join(root,'studio-media'))).filter(name=>!name.endsWith('.upload'));
      assert.deepEqual(files.sort(),[`${image.body.media.id}.png`,`${video.body.media.id}.mp4`].sort());
      // ── 기능 1: 조회 ──
      const get=await fetch(base+image.body.media.url,{headers:{Cookie:boss.cookie}});
      assert.equal(get.status,200);assert.equal(get.headers.get('content-type'),'image/png');
      assert.equal(get.headers.get('x-content-type-options'),'nosniff');assert.match(get.headers.get('content-security-policy'),/sandbox/);
      assert.equal(get.headers.get('cache-control'),'private, no-store');
      assert.deepEqual(Buffer.from(await get.arrayBuffer()),png);
      const ranged=await fetch(base+video.body.media.url,{headers:{Cookie:boss.cookie,Range:'bytes=4-11'}});
      assert.equal(ranged.status,206);assert.equal(ranged.headers.get('content-range'),`bytes 4-11/${mp4.length}`);
      assert.equal(Buffer.from(await ranged.arrayBuffer()).toString('ascii'),'ftypisom');
      const head=await fetch(base+video.body.media.url,{method:'HEAD',headers:{Cookie:boss.cookie}});
      assert.equal(head.status,200);assert.equal(head.headers.get('content-length'),String(mp4.length));
      const deny=async(headers,status)=>{const r=await fetch(base+image.body.media.url,{headers});assert.equal(r.status,status);await r.arrayBuffer();};
      await deny({},401);await deny({Cookie:member.cookie},403);await deny({Cookie:boss.cookie,'X-Synk-Demo':'1'},403);
      const unknown=await fetch(base+'/api/ops-approvals/media/00000000-0000-4000-8000-00000000abcd',{headers:{Cookie:boss.cookie}});
      assert.equal(unknown.status,404);await unknown.arrayBuffer();

      // ── 판 올리기: 시안 미리보기와 다중 후보 ──
      const items=[{id:'preview-approval:poster:1',kind:'preview-approval',title:'포스터 시안',status:'pending',fingerprint:'fp-p1',okLabel:'좋아',noLabel:'다시 요청',
        meta:{media:[{id:image.body.media.id,kind:'image',mimeType:'image/png',label:'시안 1'},{id:video.body.media.id,kind:'video',mimeType:'video/mp4',label:'시안 2'}],
          choices:[{index:1,name:'A안',mediaId:image.body.media.id},{index:2,name:'B안',mediaId:video.body.media.id}]}},
        {id:'preview-approval:reels:2',kind:'preview-approval',title:'릴스 한 편',status:'pending',fingerprint:'fp-p2',meta:{media:[{id:'00000000-0000-4000-8000-0000000000ff',kind:'video',mimeType:'video/mp4'}]}},
        {id:'auto-patch:origin-plan:1',kind:'auto-patch',title:'대기 패치',status:'pending',fingerprint:'fp-patch',okLabel:'반영',noLabel:'건너뛰기'}];
      const synced=await call(robot,'/api/ops-approvals/sync','POST',{version:1,generatedAt:new Date().toISOString(),channel:'workspace',items});
      assert.equal(synced.status,200);assert.deepEqual(synced.body.missingMediaIds,['00000000-0000-4000-8000-0000000000ff']);
      // ── 기능 4: 상위 25% 지금 찾기(성과 기록이 없으면 0건, 쓰기 경로라 CSRF 필요) ──
      const scan=await call(boss,'/api/ops-approvals/scan-hits','POST',{});
      assert.equal(scan.status,200);assert.deepEqual(scan.body,{ok:true,created:0,pending:0});
      assert.equal((await call(boss,'/api/ops-approvals/scan-hits','POST',{},{csrf:false})).status,403);
      assert.equal((await call(boss,'/api/ops-approvals/scan-hits','POST',{x:1})).status,400);

      // ── 기능 2: 네 출처 채우기(각 화면의 정본 올리기 경로) ──
      const tipRow={row:52,postId:'DfoqrQ7yf3k',sharedAt:'2026-11-16 10:12',url:'https://www.instagram.com/reel/DfoqrQ7yf3k/',summary:'포인트 색 하나로 사이트가 살아나는 전후',kind:'디자인 참고',target:'홈페이지',verdict:'시안',note:'채운 단추 하나에만 포인트 색',status:'새로',stage:'시안 나옴',stageNote:'',draft:{url:'https://claude.ai/artifact/abc'}};
      assert.equal((await call(robot,'/api/tip-shares/snapshot','POST',{version:1,generatedAt:new Date().toISOString(),rows:[tipRow],results:[]})).status,200);
      const collectedRow=(id,title)=>({id,title,url:`https://github.com/synthetic/${title}`,source:'GitHub 인기',collectedAt:'2026-12-02',firstSeenAt:'2026-11-26',facts:[{label:'라이선스',value:'MIT'}],
        readme:{quote:'npm i x',url:`https://github.com/synthetic/${title}#readme`,matched:true},take:{where:'검수 도구',how:'작게 시험',gain:'',cost:'반나절',risk:''},reviewers:['카본'],localPath:''});
      assert.equal((await call(robot,'/api/collected/opensource/snapshot','POST',{version:1,generatedAt:new Date().toISOString(),rows:[collectedRow('github:synthetic/alpha','alpha'),collectedRow('github:synthetic/beta','beta')]})).status,200);
      const token=await call(boss,'/api/rsi-health/upload-token','POST',{});
      assert.equal(token.status,200);
      const proposal=(id,title)=>({id,area:'지침',title,gain:'핵심 문서가 짧아져요.',evidence:'41,000자',question:'진행할까요?',source:'계기판',seenAt:'2026-12-02'});
      const rsiBoard={version:1,generatedAt:new Date().toISOString(),status:'정상',pauseReason:'',latestDate:'2026-12-02',
        metrics:{finish:{bloatedDocs:2,staleSpots:120},quality:{firstPassRate:72,slipAfterBlock:1},picks:{hitRate:64,collectIssues:0},speed:{gateMisses:3,reviewChains:null}},
        trend:[{date:'2026-12-02',staleSpots:120,bloatedDocs:2,firstPassRate:72,hitRate:64}],candidates:[],
        proposals:[proposal('a1b2c3d4e5f60718','문서 분할'),proposal('a1b2c3d4e5f60719','검수 사슬 점검')],runs:[],lessons:[]};
      const rsiPush=await fetch(base+'/api/rsi-health/snapshot',{method:'POST',headers:{Origin:base,'content-type':'application/json',Authorization:`Bearer ${token.body.token}`},body:JSON.stringify(rsiBoard)});
      assert.equal(rsiPush.status,200,await rsiPush.text());

      // ── 기능 2: 오늘 1분 결재판 ──
      assert.equal((await call(member,'/api/ops-quick-decisions')).status,403);
      assert.equal((await call(boss,'/api/ops-quick-decisions',undefined,undefined,{headers:{'X-Synk-Demo':'1'}})).status,403);
      assert.equal((await call(boss,'/api/ops-quick-decisions?all=1')).status,400);
      assert.equal((await call(boss,'/api/ops-quick-decisions','POST',{})).status,405);
      const anonymous=await fetch(base+'/api/ops-quick-decisions');assert.equal(anonymous.status,401);await anonymous.arrayBuffer();
      const deck=await call(boss,'/api/ops-quick-decisions');
      assert.equal(deck.status,200);assert.equal(deck.cache,'no-store');assert.ok(deck.version,'X-SYNK-Data-Version');
      assert.deepEqual(deck.body.bySource,{opsApprovals:3,tipShares:1,collected:2,rsiHealth:2});
      assert.equal(deck.body.totalRemaining,8);assert.equal(deck.body.hasMore,false);assert.equal(deck.body.partial,false);
      const poster=deck.body.items.find(card=>card.id==='preview-approval:poster:1');
      assert.equal(poster.multiChoice,true);assert.equal(poster.decide.ok,null,'다중 후보는 Y 승인이 없다');
      assert.deepEqual(poster.choices.map(choice=>choice.mediaId),[image.body.media.id,video.body.media.id]);
      assert.equal(poster.media[0].url,`/api/ops-approvals/media/${image.body.media.id}`);
      assert.equal(deck.body.items.find(card=>card.id==='auto-patch:origin-plan:1').noLabel,'반려','모호한 건너뛰기 대신 실제 결과');
      assert.ok(deck.body.items.every(card=>card.okLabel&&card.noLabel&&card.noLabel!=='건너뛰기'));
      // 순수 읽기: 두 번 읽어도 같은 data version 앞자리(쓰기 순번)가 그대로다
      const again=await call(boss,'/api/ops-quick-decisions');
      assert.equal(again.version.split(':').slice(0,2).join(':'),deck.version.split(':').slice(0,2).join(':'));
      // 카드에 실린 decide · choices[].body를 그대로 정본 POST로 보내면 모두 200
      for(const card of deck.body.items){
        const decision=card.multiChoice?card.choices[0].body:(card.source==='rsiHealth'||card.source==='collected')&&card.id.endsWith('beta')||card.id==='a1b2c3d4e5f60719'?card.decide.no:card.decide.ok;
        const r=await call(boss,card.decide.url,card.decide.method,decision);
        assert.equal(r.status,200,`${card.source} ${card.id}: ${JSON.stringify(r.body)}`);
      }
      const after=await call(boss,'/api/ops-quick-decisions');
      assert.equal(after.body.totalRemaining,0);assert.deepEqual(after.body.items,[]);
      // 결정은 각 정본 저장소에 남았다
      const approvals=await call(boss,'/api/ops-approvals');
      assert.deepEqual(approvals.body.items.filter(item=>item.pendingDecision).map(item=>[item.id,item.pendingDecision.decision,item.pendingDecision.choiceIndex]).sort(),
        [['auto-patch:origin-plan:1','approve',null],['preview-approval:poster:1','choose',1],['preview-approval:reels:2','approve',null]]);
      // 화면 파일
      for(const path of ['/quick-decisions.js','/quick-decisions.css']){const r=await fetch(base+path,{headers:{Cookie:boss.cookie}});assert.equal(r.status,200,path);await r.arrayBuffer();}
      console.log('5pillars media and quick decisions verified');
    }finally{
      await app?.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));
      await rm(directory,{recursive:true,force:true});
    }
  };
  const result=await runServerScript(run);
  assert.match(result.stdout,/5pillars media and quick decisions verified/);
});

// ── 기능 2: 오늘 1분 결재판 서비스 ──

test('기능 2: 결재판은 네 출처를 합쳐 상한 전 실제 남은 수(totalRemaining)와 hasMore를 주고, 다중 후보는 multiChoice로 Y 승인을 막는다(GA6 · GA7)',()=>{
  const opsItems=Array.from({length:45},(_,i)=>({id:`auto-patch:p:${i}`,kind:'auto-patch',title:`패치 ${i}`,status:'pending',fingerprint:`fp-${i}`,createdAt:new Date(NOW+i*1000).toISOString(),okLabel:'반영',noLabel:'건너뛰기',meta:{},pendingDecision:null,pcReceived:false}));
  opsItems.push({id:'preview-approval:x',kind:'preview-approval',title:'다중 후보',status:'pending',fingerprint:'fp-x',createdAt:'2026-01-01T00:00:00.000Z',okLabel:'좋아',noLabel:'다시 요청',
    meta:{choices:[{index:1,name:'A',mediaId:uuid(1)},{index:2,name:'B'}],media:[media(1)]},pendingDecision:null,pcReceived:false});
  opsItems.push({id:'hit:e1',kind:'hit-followup',title:'상위 25%',status:'pending',fingerprint:'fp-h',createdAt:'2026-01-02T00:00:00.000Z',okLabel:'3편 기획 대기열에 올리기',noLabel:'이번엔 제외',meta:{},pendingDecision:null,pcReceived:false});
  opsItems.push({id:'decided',kind:'auto-patch',title:'이미 결정',status:'pending',fingerprint:'fp-d',meta:{},pendingDecision:{decisionId:uuid(1)},pcReceived:false});
  const service=createQuickDecisionsService({opsApprovals:{workspace:()=>({items:opsItems})},
    tipShares:{workspace:(user,ctx)=>({canDecide:!!ctx.session,rows:[{row:3,postId:'p',stage:'시안 나옴',summary:'팁'},{row:4,postId:'q',stage:'적용 중'}]})},
    collected:{view:(user,section)=>({section,canDecide:true,rows:section==='contest'?[{id:'c1',title:'공모',deadline:'2026-12-20'},{id:'c2',title:'지난',screen:{status:'expired'}}]:[]})},
    rsiHealth:{view:()=>({canDecide:true,proposals:[{id:'r1',title:'제안'},{id:'r2',title:'끝난 제안',decision:{status:'승인'}}]})},clock:()=>NOW});
  assert.throws(()=>service.workspace({id:'m',role:'member'}),{status:403});
  const out=service.workspace({id:'a',role:'admin'},{session:'s',expiresAt:new Date(NOW+DAY).toISOString()});
  assert.deepEqual(out.bySource,{opsApprovals:47,tipShares:1,collected:1,rsiHealth:1});
  assert.equal(out.totalRemaining,50);assert.equal(out.items.length,40);assert.equal(out.hasMore,true);
  const multi=out.items.find(card=>card.id==='preview-approval:x');
  assert.equal(multi.multiChoice,true);assert.equal(multi.decide.ok,null);
  assert.deepEqual(multi.choices.map(c=>c.body),[{id:'preview-approval:x',fingerprint:'fp-x',decision:'choose',choiceIndex:1},{id:'preview-approval:x',fingerprint:'fp-x',decision:'choose',choiceIndex:2}]);
  const hit=out.items.find(card=>card.id==='hit:e1');
  assert.deepEqual([hit.okLabel,hit.noLabel,hit.badge],['3편 기획 대기열에 올리기','이번엔 제외','상위 25% 후속']);
  assert.equal(out.items.find(card=>card.id==='auto-patch:p:0').noLabel,'반려');
  assert.ok(!out.items.some(card=>card.id==='decided'));
  // 사람 세션(ctx)이 없으면 공유 팁 · 수집 자료는 결정을 받지 않는다
  assert.equal(service.workspace({id:'a',role:'admin'}).bySource.tipShares,0);
  // 한 출처가 실패해도 나머지는 보이고 partial로 알린다
  const partial=createQuickDecisionsService({opsApprovals:{workspace:()=>{throw Object.assign(new Error('x'),{status:500});}},rsiHealth:{view:()=>({canDecide:true,proposals:[{id:'r1',title:'제안'}]})}}).workspace({id:'a',role:'admin'});
  assert.equal(partial.partial,true);assert.equal(partial.totalRemaining,1);
});

test('기능 2 · 4: 결재판과 운영 승인함 읽기는 상위 25% 후보를 계산만 하고 DB에 아무것도 쓰지 않는다(readScope 안전, CA7)',t=>{
  const f=fixture(t,{cards:[hitCard('e1'),hitCard('e2')]});
  f.ops.sync(f.robot,snap(f,[previewItem({meta:{}})]));
  const before=f.store.dataVersion();
  const qd=createQuickDecisionsService({opsApprovals:f.ops,clock:f.now});
  const out=f.store.readScope(()=>qd.workspace(f.admin,{}));
  assert.deepEqual(out.items.filter(card=>card.kind==='hit-followup').map(card=>card.id).sort(),['hit:e1','hit:e2']);
  const view=f.store.readScope(()=>f.ops.workspace(f.admin));
  assert.equal(view.counts.byKind['hit-followup'],2);assert.equal(view.counts.pending,3);
  assert.equal(f.ops.badgeCount(f.admin).pending,3);
  assert.equal(f.store.dataVersion(),before,'읽기는 쓰기 순번을 바꾸지 않는다');
  assert.equal(f.store.all(HIT_FOLLOWUP_KIND).length,0);
});

test('기능 2 화면: Y · N · S 단축키는 카드의 decide 본문을 그대로 보내고, 길게 누르기 · 요청 중 · 입력칸 · 모달 · 다중 후보에서는 움직이지 않는다(GA3 · CA1)',async()=>{
  const ctx=quickDecisionsClient();
  const posts=ctx.__posts;
  const key=(k,over={})=>ctx.__keydown({key:k,repeat:false,isComposing:false,keyCode:k.toUpperCase().charCodeAt(0),ctrlKey:false,metaKey:false,altKey:false,target:{matches:()=>false},preventDefault(){},...over});
  ctx.__load([qdCard('ops:a','opsApprovals'),qdCard('rsi:r1','rsiHealth'),qdCard('ops:m','opsApprovals',{multiChoice:true})]);
  // 서버 출처 이름(opsApprovals)을 화면이 알아듣고, 명시 라벨과 비파괴 나중에를 단축키와 함께 보여 준다(GA2 · CA2)
  assert.deepEqual([...ctx.__labels()],['승인 (Y)','반려 (N)','나중에 (S)']);
  key('y',{repeat:true});await tick();assert.equal(posts.length,0,'길게 누르기 반복 차단');
  key('y',{ctrlKey:true});await tick();assert.equal(posts.length,0);
  key('y',{isComposing:true});await tick();assert.equal(posts.length,0,'한글 조합 중 차단');
  ctx.document.activeElement={tagName:'INPUT'};key('y');await tick();assert.equal(posts.length,0,'입력칸 포커스 차단');
  ctx.document.activeElement=null;
  ctx.__overlay.children=[{}];key('y');await tick();assert.equal(posts.length,0,'모달 열림 차단');
  ctx.__overlay.children=[];
  ctx.state.tab='settings';key('y');await tick();assert.equal(posts.length,0,'첫 화면 밖 차단');
  ctx.state.tab='home';
  ctx.__qd.state.busy=true;key('y');await tick();assert.equal(posts.length,0,'요청 중 잠금');
  ctx.__qd.state.busy=false;
  key('y');await tick();
  assert.deepEqual(JSON.parse(JSON.stringify(posts.shift())),['/api/ops-approvals/decide',{id:'a',fingerprint:'fp',decision:'approve'}]);
  // 다음 카드(rsi)는 N으로 명시 반려
  key('n');await tick();
  assert.deepEqual(JSON.parse(JSON.stringify(posts.shift())),['/api/rsi-health/decision',{id:'r1',status:'안 함',expectedDecidedAt:null}]);
  // 다중 후보 카드는 Y가 아무것도 보내지 않는다
  assert.equal(ctx.__qd.current().key,'ops:m');
  key('y');await tick();assert.equal(posts.length,0,'다중 후보는 Y 차단');
  // S(나중에)는 보내지 않고 세션 저장소에 미룬다
  key('s');await tick();assert.equal(posts.length,0);
  assert.match([...ctx.__storage.values()].join(''),/ops:m/);
});

// ── 기능 3: 오리진 직통 지시 ──

const originCard=(over={})=>({id:'261207-SHIFT-quote-calc',title:'SHIFT 1분 견적 계산기',status:'유호님께',dept:'SHIFT',size:'중간',priority:3,summary:'견적 계산기',ownerNote:'',designFingerprint:'abcdef123456',updatedAt:'2026-12-07T01:00:00.000Z',...over});
const originSync=(f,cards,over={})=>f.origin.sync(f.robot,{version:1,generatedAt:f.iso(),cards,...over});

test('기능 3: 지시는 PC가 받아 가기 전까지만 취소되고(CA3), 관리자 · 비데모만 쓴다',t=>{
  const f=fixture(t);
  assert.throws(()=>f.origin.createDirective(f.member,{dept:'SHIFT',title:'x'}),{status:403});
  assert.throws(()=>f.origin.createDirective(f.admin,{dept:'없는부서',title:'x'}),{status:400});
  assert.throws(()=>f.origin.createDirective(f.admin,{dept:'SHIFT',title:'가'.repeat(141)}),{status:400});
  const first=f.origin.createDirective(f.admin,{dept:'SHIFT',title:'SHIFT 강의 페이지에 1분 견적 계산기 추가 검토해 줘',priority:'높음'}).directive;
  const second=f.origin.createDirective(f.admin,{dept:'LAB',title:'관용구 화면 다듬기'}).directive;
  assert.equal(first.canCancel,true);
  assert.equal(f.origin.cancelDirective(f.admin,{id:second.id}).directive.status,'cancelled');
  f.advance(1000);
  const synced=originSync(f,[]);
  assert.deepEqual(synced.pendingDirectives.map(d=>d.id),[first.id]);
  assert.throws(()=>f.origin.cancelDirective(f.admin,{id:first.id}),{status:409,code:'SYNK_ORIGIN_RECEIVED'});
  f.advance(1000);
  const acked=originSync(f,[],{ackDirectiveIds:[first.id],directiveUpdates:[{id:first.id,status:'building',linkedCardId:'261207-SHIFT-quote-calc'}]});
  assert.deepEqual(acked.acked,[first.id]);assert.deepEqual(acked.pendingDirectives,[]);
  const view=f.origin.workspace(f.admin).directives.find(d=>d.id===first.id);
  assert.equal(view.status,'building');assert.equal(view.linkedCardId,'261207-SHIFT-quote-calc');
});

test('기능 3: 「유호님께」 카드만 설계 승인되고 「설계중」 카드의 approve는 409(GA9), sync actionResults가 결과를 반영한다(CA5)',t=>{
  const f=fixture(t);
  originSync(f,[originCard(),originCard({id:'261207-LAB-draft',status:'설계중',designFingerprint:'0123456789ab'}),originCard({id:'261207-LAB-built',status:'만드는중'})]);
  const board=f.origin.workspace(f.admin);
  assert.deepEqual(board.cards.map(c=>[c.id,c.decisions]),[['261207-SHIFT-quote-calc',['approve','hold','revise']],['261207-LAB-draft',['hold','revise']],['261207-LAB-built',[]]]);
  assert.equal(board.cards[0].order,3,'PC priority(차례)는 order로');
  assert.throws(()=>f.origin.decideCard(f.admin,{cardId:'261207-LAB-draft',designFingerprint:'0123456789ab',decision:'approve'}),{status:409,code:'SYNK_ORIGIN_STAGE'});
  assert.throws(()=>f.origin.decideCard(f.admin,{cardId:'261207-LAB-built',designFingerprint:'abcdef123456',decision:'hold'}),{status:409});
  assert.throws(()=>f.origin.decideCard(f.admin,{cardId:'261207-SHIFT-quote-calc',designFingerprint:'stale0000000',decision:'approve'}),{status:409,code:'SYNK_ORIGIN_CARD_CHANGED'});
  assert.throws(()=>f.origin.decideCard(f.admin,{cardId:'261207-LAB-draft',designFingerprint:'0123456789ab',decision:'revise'}),{status:400},'수정 의견은 글이 있어야');
  const held=f.origin.decideCard(f.admin,{cardId:'261207-LAB-draft',designFingerprint:'0123456789ab',decision:'hold',note:'다음 주'}).action;
  const approved=f.origin.decideCard(f.admin,{cardId:'261207-SHIFT-quote-calc',designFingerprint:'abcdef123456',decision:'approve'}).action;
  assert.equal(f.origin.badgeCount(f.admin).pending,0);
  // 다른 결정 id로는 되돌리지 않는다. 화면이 본 결정이면 되돌린다
  assert.throws(()=>f.origin.cancelCardAction(f.admin,{cardId:'261207-LAB-draft',actionId:uuid(77)}),{status:404});
  assert.equal(f.origin.cancelCardAction(f.admin,{cardId:'261207-LAB-draft',actionId:held.actionId}).cancelled,true);
  f.advance(1000);
  const out=originSync(f,[originCard()]);
  assert.deepEqual(out.pendingCardActions.map(a=>[a.actionId,a.decision]),[[approved.actionId,'approve']]);
  assert.throws(()=>f.origin.cancelCardAction(f.admin,{cardId:'261207-SHIFT-quote-calc'}),{status:409,code:'SYNK_ORIGIN_RECEIVED'});
  f.advance(1000);
  const done=originSync(f,[originCard({status:'기획됨'})],{actionResults:[{actionId:approved.actionId,status:'applied',resultNote:'설계를 승인해 기획됨으로 옮겼어요.'}]});
  assert.deepEqual(done.results,[{actionId:approved.actionId,accepted:true}]);
  assert.deepEqual(done.pendingCardActions,[]);
  const action=f.origin.workspace(f.admin).cardActions.find(a=>a.actionId===approved.actionId);
  assert.equal(action.appliedStatus,'applied');assert.equal(action.pending,false);
  assert.throws(()=>f.origin.workspace(f.member),{status:403});
});

test('기능 3 · 5 PC 정합: tools/lib의 실제 PC 판(오리진 카드 · 조종석 연료통과 서버)을 회사 서버가 그대로 받는다',async t=>{
  const orig=require(join(repoRoot,'tools/lib/오리진워크스페이스동기.js'));
  const cock=require(join(repoRoot,'tools/lib/워크스페이스조종석동기.js'));
  const env={NODE_TEST_CONTEXT:'child'};
  const dir=mkdtempSync(join(tmpdir(),'synk-5pillars-pc-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const {snapshot:pcBoard}=orig.스냅샷짓기({env,boardDir:join(repoRoot,'docs/오리진/판'),directivesFile:join(dir,'d.jsonl'),
    directiveUpdates:[{id:uuid(5),status:'planned',linkedCardId:null},{id:uuid(6),status:'cancelled'}],actionResults:[{actionId:uuid(7),status:'failed',resultNote:'x'}]});
  assert.ok(pcBoard.cards.length>0);
  const board=normalizeOriginBoardSync(pcBoard,{now:Date.now()+1000});
  assert.equal(board.cards.length,pcBoard.cards.filter(c=>c.status).length);
  assert.ok(board.cards.every(c=>'ownerNote' in c&&(c.order===null||Number.isSafeInteger(c.order))));
  assert.deepEqual(board.directiveUpdates.map(u=>u.status),['planned']);
  // 서버 자체도 PC가 cancelled를 직접 보내면 진행 상태만 반영하고 status를 무시한다
  const directCancel=normalizeOriginBoardSync({version:1,generatedAt:new Date(NOW).toISOString(),cards:[],directiveUpdates:[{id:uuid(6),status:'cancelled'}]},{now:NOW});
  assert.deepEqual(directCancel.directiveUpdates.map(u=>u.status),[undefined]);
  // null 상태 카드는 빼고, null 시각 · 크기도 받는다
  const loose=normalizeOriginBoardSync({version:1,generatedAt:new Date(NOW).toISOString(),cards:[originCard({status:null,id:'x-1'}),originCard({size:null,updatedAt:null,priority:null})]},{now:NOW});
  assert.deepEqual(loose.cards.map(c=>[c.id,c.size,c.updatedAt,c.order]),[['261207-SHIFT-quote-calc','','',null]]);

  const boardFile=join(dir,'board.json');
  require('node:fs').writeFileSync(boardFile,JSON.stringify({rows:[{service:'claude',live:{weekly:{usedPercent:30}}},{service:'gpt',state:'needs-login'}]}));
  const fuel=cock.연료통수집({env,boardFile,creditFn:()=>({임박:[{남은일:2}],나머지:[{남은일:9}],임박일수:10})});
  const servers=await cock.서버상태수집({env,probeAuto:async()=>({status:'running',summary:'켜져 있어요'}),probeWorker:async()=>({status:'idle',summary:'쉬는 중',busySlots:1,totalSlots:8})});
  const {snapshot:pcCockpit}=cock.스냅샷짓기({fuel,servers,commandUpdates:[{id:uuid(8),status:'done',resultSummary:'마쳤어요'}]});
  const parsed=normalizeOpsCockpitSync(pcCockpit,{now:Date.now()+1000});
  assert.deepEqual(parsed.fuel.providers.map(p=>[p.id,p.alias,p.status,p.totalAccounts,p.activeAccounts]),[['claude','Claude','ok',1,1],['gpt','GPT','empty',1,0],['gemini','Gemini','unknown',0,0]]);
  assert.deepEqual(parsed.fuel.expiringCredits.map(c=>[c.alias,c.daysLeft,c.status]),[['무료 크레딧 #1',2,'danger'],['무료 크레딧 #2',9,'warn']]);
  assert.ok(parsed.fuel.collectedAt);
  assert.deepEqual(parsed.servers.map(s=>[s.id,s.state,s.message,s.slotsBusy,s.slotsTotal]),[['synk-auto-1','online','켜져 있어요',null,null],['synk-worker-1','idle','쉬는 중',1,8]]);
  const withError=cock.연료통수집({env,boardFile,creditFn:()=>{throw new Error('크레딧 파일을 읽지 못했어요');}});
  assert.ok(normalizeOpsCockpitSync({...pcCockpit,fuel:withError},{now:Date.now()+1000}).fuel.creditError);
});

// ── 기능 4: 72시간 상위 25% 후속 3편 ──

test('기능 4: 상위 25% 카드는 hit-followup 항목으로 한 번만 생기고, 결정 · PC ACK 뒤에는 다시 알리지 않는다',t=>{
  const f=fixture(t,{cards:[hitCard('e1'),hitCard('old',{observedAt:new Date(NOW-40*DAY).toISOString()}),hitCard('nope',{experiments:[{id:'new-example'}]})]});
  f.ops.sync(f.robot,snap(f,[]));
  const view=f.ops.workspace(f.admin);
  assert.deepEqual(view.items.map(i=>i.id),['hit:e1'],'30일 안 · repeat-format만');
  const item=view.items[0];
  assert.equal(item.kind,'hit-followup');assert.equal(item.okLabel,'3편 기획 대기열에 올리기');
  assert.match(item.detail,/조회수: 실측 1200회, 이전 4편 중앙값 400회, 변화율 \+200%/);
  assert.match(item.detail,/1편 인접 상황 변주/);assert.match(item.detail,/3편 대비 상황 변주/);
  assert.equal(f.ops.scanHits(f.admin,{}).created,1);
  assert.equal(f.ops.scanHits(f.admin,{}).created,0,'중복 생성 없음');
  assert.throws(()=>f.ops.scanHits(f.member,{}),{status:403});
  assert.throws(()=>f.ops.decide(f.admin,{id:item.id,fingerprint:item.fingerprint,decision:'choose',choiceIndex:1}),{status:400});
  const decided=f.ops.decide(f.admin,{id:item.id,fingerprint:item.fingerprint,decision:'approve'}).decision;
  assert.throws(()=>f.ops.decide(f.admin,{id:item.id,fingerprint:item.fingerprint,decision:'reject'}),{status:409});
  f.advance(1000);
  const pulled=f.ops.sync(f.robot,snap(f,[]));
  const sent=pulled.pendingDecisions.find(d=>d.id==='hit:e1');
  assert.equal(sent.kind,'hit-followup');assert.equal(sent.decisionId,decided.decisionId);assert.equal(sent.entryId,'e1');
  assert.equal(sent.followup.slots.length,3);
  assert.throws(()=>f.ops.cancel(f.admin,{id:'hit:e1',decisionId:decided.decisionId}),{status:409,code:'SYNK_OPS_RECEIVED'});
  f.advance(1000);
  const acked=f.ops.sync(f.robot,snap(f,[],{ackIds:[decided.decisionId]}));
  assert.ok(!acked.pendingDecisions.some(d=>d.id==='hit:e1'));
  assert.equal(f.store.get(HIT_FOLLOWUP_KIND,'hit:e1').status,'done');
  // 다시 읽고 다시 찾아도 결재 대기로 돌아오지 않는다
  f.hitFollowup.clearCache();
  assert.equal(f.ops.scanHits(f.admin,{}).created,0);
  const later=f.ops.workspace(f.admin);
  assert.equal(later.items.find(i=>i.id==='hit:e1').status,'done');assert.equal(later.counts.pending,0);
  const qd=createQuickDecisionsService({opsApprovals:f.ops}).workspace(f.admin,{});
  assert.equal(qd.totalRemaining,0);
});

test('기능 4: 반려는 done_rejected로 확정되고, PC가 받기 전 되돌리기와 무효 회신 뒤 다시 고르기가 된다',t=>{
  const f=fixture(t,{cards:[hitCard('e2')]});
  const item=f.ops.workspace(f.admin).items[0];
  const first=f.ops.decide(f.admin,{id:item.id,fingerprint:item.fingerprint,decision:'reject',feedback:'이번 달은 다른 형식'}).decision;
  assert.equal(f.ops.workspace(f.admin).items[0].pendingDecision.canCancel,true);
  assert.equal(f.ops.cancel(f.admin,{id:item.id,decisionId:first.decisionId}).cancelled,true);
  const second=f.ops.decide(f.admin,{id:item.id,fingerprint:item.fingerprint,decision:'reject'}).decision;
  f.advance(1000);f.ops.sync(f.robot,snap(f,[]));
  f.advance(1000);f.ops.sync(f.robot,snap(f,[],{invalidAckIds:[second.decisionId]}));
  assert.equal(f.ops.workspace(f.admin).items[0].pendingDecision,null,'무효 회신은 다시 고를 수 있게');
  const third=f.ops.decide(f.admin,{id:item.id,fingerprint:item.fingerprint,decision:'reject'}).decision;
  f.advance(1000);f.ops.sync(f.robot,snap(f,[]));
  f.advance(1000);f.ops.sync(f.robot,snap(f,[],{ackIds:[third.decisionId]}));
  assert.equal(f.store.get(HIT_FOLLOWUP_KIND,item.id).status,'done_rejected');
  assert.equal(f.ops.badgeCount(f.admin).pending,0);
});

// ── 기능 5: AI 연료통과 서버 조종석 ──

const cockpitSync=(f,over={})=>f.cockpit.sync(f.robot,{version:1,generatedAt:f.iso(),fuel:{providers:[],expiringCredits:[]},servers:[],...over});

test('기능 5: 닫힌 7종만 실행하고 같은 명령은 409, 임의 명령 · 셸 글은 400',t=>{
  const f=fixture(t);
  assert.equal(Object.keys(OPS_COCKPIT_ACTIONS).length,7);
  for(const action of Object.keys(OPS_COCKPIT_ACTIONS))assert.equal(f.cockpit.requestCommand(f.admin,{action}).command.status,'queued');
  assert.throws(()=>f.cockpit.requestCommand(f.admin,{action:'worker-stop'}),{status:409,code:'SYNK_COCKPIT_DUPLICATE'});
  for(const action of ['rm -rf /','auto-check-health; ls','toString','__proto__','',null])assert.throws(()=>f.cockpit.requestCommand(f.admin,{action}),{status:400});
  assert.throws(()=>f.cockpit.requestCommand(f.admin,{action:'auto-check-health',args:'--force'}),{status:400});
  assert.throws(()=>f.cockpit.requestCommand(f.member,{action:'refresh-fuel'}),{status:403});
  assert.equal(f.cockpit.workspace(f.admin).pendingCommands,7);
});

test('기능 5: PC가 받아 간 명령은 취소 409(GA10), 미수령 2시간은 expired, 받아 간 뒤 10분은 timed_out으로 풀려 새 명령을 보낼 수 있다(CA4)',t=>{
  const f=fixture(t);
  const a=f.cockpit.requestCommand(f.admin,{action:'worker-wake'}).command;
  const b=f.cockpit.requestCommand(f.admin,{action:'auto-run-collect'}).command;
  f.advance(1000);
  // pullCommands:false면 받아 가지 않는다
  assert.deepEqual(cockpitSync(f,{pullCommands:false}).pendingCommands,[]);
  f.advance(1000);
  const out=cockpitSync(f);
  assert.deepEqual(out.pendingCommands.map(c=>c.id).sort(),[a.id,b.id].sort());
  assert.throws(()=>f.cockpit.cancelCommand(f.admin,{id:a.id}),{status:409,code:'SYNK_COCKPIT_RECEIVED'});
  const c=f.cockpit.requestCommand(f.admin,{action:'refresh-fuel'}).command;
  assert.equal(f.cockpit.cancelCommand(f.admin,{id:c.id}).command.status,'cancelled');
  const d=f.cockpit.requestCommand(f.admin,{action:'auto-check-health'}).command;
  // b는 시작 보고만 오고, a는 소식이 없다
  f.advance(1000);cockpitSync(f,{pullCommands:false,commandUpdates:[{id:b.id,status:'running'}]});
  f.advance(10*60000);
  const read=f.cockpit.workspace(f.admin).commands;
  assert.equal(read.find(x=>x.id===a.id).status,'timed_out');assert.equal(read.find(x=>x.id===b.id).status,'timed_out');
  assert.equal(f.cockpit.requestCommand(f.admin,{action:'worker-wake'}).command.status,'queued','시간 초과 뒤 새 복구 명령');
  f.advance(2*3600000);
  assert.equal(f.cockpit.workspace(f.admin).commands.find(x=>x.id===d.id).status,'expired');
  assert.equal(f.cockpit.requestCommand(f.admin,{action:'auto-check-health'}).command.status,'queued');
  assert.equal(f.store.get('opsCockpitCommands',d.id).status,'expired','쓰기 경로가 만료를 확정');
  // 시간 초과로 닫힌 뒤 늦게 온 실제 결과는 받아 적는다
  f.advance(1000);
  const late=cockpitSync(f,{pullCommands:false,commandUpdates:[{id:a.id,status:'done',resultSummary:'켰어요'}]});
  assert.deepEqual(late.updated,[{id:a.id,accepted:true}]);
  assert.equal(f.cockpit.workspace(f.admin).commands.find(x=>x.id===a.id).status,'done');
});

test('기능 5: fuel · servers · resultSummary · errorSummary 어디든(열쇠 이름까지 재귀) 이메일 · API 키 · 로컬 경로가 있으면 400 SYNK_COCKPIT_SECRET_BLOCKED(GA1)',t=>{
  const f=fixture(t);
  const a=f.cockpit.requestCommand(f.admin,{action:'refresh-fuel'}).command;
  f.advance(1000);cockpitSync(f);
  const blocked=over=>{f.advance(1000);assert.throws(()=>cockpitSync(f,over),{status:400,code:'SYNK_COCKPIT_SECRET_BLOCKED'});};
  blocked({fuel:{providers:[{id:'claude',label:'Claude',note:'yuho@example.com 계정'}],expiringCredits:[]}});
  blocked({fuel:{providers:[],expiringCredits:[{alias:'sk-ant-api03-xyz'}]}});
  blocked({fuel:{providers:[],expiringCredits:[],creditError:'C:\\Users\\yuho\\AppData\\keys.json 못 읽음'}});
  blocked({servers:[{id:'synk-auto-1',status:'running',summary:'/home/yuho/.ssh/id_rsa 확인'}]});
  blocked({servers:[{id:'synk-worker-1',state:'idle',timers:[{name:'collect',state:'ya29.a0AfH6SM'}]}]});
  blocked({commandUpdates:[{id:a.id,status:'done',resultSummary:'토큰 ghp_abcdefghijklmnop'}]});
  blocked({commandUpdates:[{id:a.id,status:'failed',errorSummary:'AIzaSyA-secret 로 실패'}]});
  blocked({fuel:{providers:[],expiringCredits:[],'me@corp.example':1}});
  // 막힌 판은 저장되지 않고, 명령도 바뀌지 않는다
  assert.equal(f.cockpit.workspace(f.admin).commands.find(x=>x.id===a.id).status,'queued');
  f.advance(1000);
  const ok=cockpitSync(f,{fuel:{providers:[{id:'claude',label:'Claude',remainingPct:62,status:'ok',totalAccounts:3,activeAccounts:2}],expiringCredits:[{alias:'무료 크레딧 #1',daysLeft:2,status:'danger'}]},
    servers:[{id:'synk-worker-1',status:'busy',summary:'작업 2개',busySlots:2,totalSlots:8}],commandUpdates:[{id:a.id,status:'done',resultSummary:'연료통을 새로 읽었어요.'}]});
  assert.equal(ok.stored,true);
  const view=f.cockpit.workspace(f.admin);
  assert.equal(view.fuel.providers[0].alias,'Claude');assert.equal(view.servers[0].slotsBusy,2);
  assert.equal(view.alerts.credits,1);assert.equal(f.cockpit.badgeCount(f.admin).alerts,1);
});

test('기능 3 · 5 실제 회사 서버 HTTP: 오리진 현황판과 조종석은 관리자 · 비데모 · CSRF 관문을 지나고, 사이드바 배지와 data version, 화면 파일이 붙는다',{timeout:90000},async()=>{
  const run=async function(){
    const {default:assert}=await import('node:assert/strict');
    const {mkdtemp,mkdir,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join,dirname,resolve}=await import('node:path');
    const {createServer}=await import('node:net');
    const {createCompanyApp}=await import(process.argv[1]);
    const directory=await mkdtemp(join(tmpdir(),'synk-5pillars-origin-'));
    process.env.MESSENGER_DATA_DIR=join(directory,'host-messenger-must-stay-untouched');
    const freePort=async()=>{const probe=createServer();await new Promise(done=>probe.listen(0,'127.0.0.1',done));const port=probe.address().port;await new Promise(done=>probe.close(done));return port;};
    const password='synthetic-5pillars-origin-password';
    let app,base,users;
    try{
      for(let attempt=1;;attempt++){
        const port=await freePort(),root=join(directory,`attempt-${attempt}`);
        await mkdir(root,{recursive:true});
        const candidate=createCompanyApp({dataDir:root,messengerDataDir:join(root,'messenger'),port,allowTestHost:true,schedule:false,webPushEnabled:false,aiMarketEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null});
        users={admin:candidate.store.createUser({name:'Synthetic admin',email:'p5o-admin@example.test',role:'admin',password}),
          member:candidate.store.createUser({name:'Synthetic member',email:'p5o-member@example.test',role:'member',password})};
        try{await candidate.start();app=candidate;base='http://127.0.0.1:'+port;break;}
        catch(error){await candidate.stop().catch(()=>{});if(error?.code!=='EADDRINUSE'||attempt>=5)throw error;}
      }
      const login=async user=>{const r=await fetch(base+'/api/login',{method:'POST',headers:{Origin:base,'content-type':'application/json'},body:JSON.stringify({email:user.email,password})});
        assert.equal(r.status,200);return {details:await r.json(),cookie:r.headers.get('set-cookie').split(';')[0]};};
      const call=async(who,path,method='GET',body,{headers={},csrf=true}={})=>{
        const r=await fetch(base+path,{method,headers:{Origin:base,Cookie:who.cookie,'content-type':'application/json',...(csrf?{'x-csrf-token':who.details.csrfToken}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})});
        return {status:r.status,cache:r.headers.get('cache-control'),version:r.headers.get('x-synk-data-version'),body:await r.json().catch(()=>null)};
      };
      const admin=await login(users.admin),member=await login(users.member);
      for(const root of ['/api/origin-board','/api/ops-cockpit']){
        const read=await call(admin,root);
        assert.equal(read.status,200,root);assert.equal(read.cache,'no-store');assert.ok(read.version,root+' X-SYNK-Data-Version');
        assert.equal((await call(member,root)).status,403);
        assert.equal((await call(admin,root,undefined,undefined,{headers:{'X-Synk-Demo':'1'}})).status,403);
        assert.equal((await call(admin,root+'?x=1')).status,400);
        const anonymous=await fetch(base+root);assert.equal(anonymous.status,401);await anonymous.arrayBuffer();
      }
      // 오리진 지시
      const created=await call(admin,'/api/origin-board/directives','POST',{dept:'SHIFT',title:'SHIFT 강의 페이지에 1분 견적 계산기 추가 검토해 줘'});
      assert.equal(created.status,200);assert.equal(created.body.directive.status,'queued');
      assert.equal((await call(admin,'/api/origin-board/directives','POST',{dept:'SHIFT',title:'x'},{csrf:false})).status,403);
      assert.equal((await call(admin,'/api/origin-board/directives','POST',{dept:'SHIFT',title:'x'},{headers:{Origin:'https://evil.example'}})).status,403);
      assert.equal((await call(member,'/api/origin-board/directives','POST',{dept:'SHIFT',title:'x'})).status,403);
      const card={id:'261207-SHIFT-quote-calc',title:'견적 계산기',status:'유호님께',dept:'SHIFT',size:'중간',priority:2,summary:'',ownerNote:'',designFingerprint:'abcdef123456',updatedAt:null};
      const synced=await call(admin,'/api/origin-board/sync','POST',{version:1,generatedAt:new Date().toISOString(),cards:[card,{...card,id:'261207-LAB-x',status:'설계중'}],directiveUpdates:[],ackDirectiveIds:[],actionResults:[]});
      assert.equal(synced.status,200,JSON.stringify(synced.body));assert.deepEqual(synced.body.pendingDirectives.map(d=>d.id),[created.body.directive.id]);
      assert.equal((await call(admin,'/api/origin-board/directives/cancel','POST',{id:created.body.directive.id})).status,409);
      assert.equal((await call(admin,'/api/origin-board/cards/decide','POST',{cardId:'261207-LAB-x',designFingerprint:'abcdef123456',decision:'approve'})).status,409);
      const decided=await call(admin,'/api/origin-board/cards/decide','POST',{cardId:card.id,designFingerprint:'abcdef123456',decision:'approve'});
      assert.equal(decided.status,200);
      // 화면이 되돌리기에 actionId를 함께 보내도 받는다
      assert.equal((await call(admin,'/api/origin-board/cards/cancel','POST',{cardId:card.id,actionId:decided.body.action.actionId})).status,200);
      // 조종석
      const command=await call(admin,'/api/ops-cockpit/command','POST',{action:'worker-check-health'});
      assert.equal(command.status,200);
      assert.equal((await call(admin,'/api/ops-cockpit/command','POST',{action:'worker-check-health'})).status,409);
      assert.equal((await call(admin,'/api/ops-cockpit/command','POST',{action:'bash -c id'})).status,400);
      assert.equal((await call(admin,'/api/ops-cockpit/command','POST',{action:'refresh-fuel'},{csrf:false})).status,403);
      const secret=await call(admin,'/api/ops-cockpit/sync','POST',{version:1,generatedAt:new Date().toISOString(),fuel:{providers:[],expiringCredits:[]},servers:[{id:'synk-auto-1',status:'running',summary:'yuho@example.com'}]});
      assert.equal(secret.status,400);assert.equal(secret.body.code,'SYNK_COCKPIT_SECRET_BLOCKED');
      const cockpitSync=await call(admin,'/api/ops-cockpit/sync','POST',{version:1,generatedAt:new Date().toISOString(),fuel:{providers:[],expiringCredits:[{alias:'무료 크레딧 #1',daysLeft:1,status:'danger'}]},servers:[{id:'synk-auto-1',status:'running',summary:'정상'}]});
      assert.equal(cockpitSync.status,200);assert.deepEqual(cockpitSync.body.pendingCommands.map(c=>c.id),[command.body.command.id]);
      assert.equal((await call(admin,'/api/ops-cockpit/command/cancel','POST',{id:command.body.command.id})).status,409);
      // 사이드바 배지
      const summary=await call(admin,'/api/workspace-summary');
      assert.equal(summary.status,200);
      assert.deepEqual(summary.body.adminBadges.originBoard,{pending:1,activeDirectives:1});
      assert.deepEqual(summary.body.adminBadges.opsCockpit,{alerts:1,pendingCommands:1});
      assert.equal((await call(member,'/api/workspace-summary')).body.adminBadges,undefined);
      // 화면 파일과 첫 화면 연결
      for(const path of ['/origin-command.js','/origin-command.css','/ops-cockpit.js','/ops-cockpit.css']){const r=await fetch(base+path,{headers:{Cookie:admin.cookie}});assert.equal(r.status,200,path);await r.arrayBuffer();}
      const page=await (await fetch(base+'/',{headers:{Cookie:admin.cookie}})).text();
      for(const name of ['quick-decisions','origin-command','ops-cockpit']){
        assert.match(page,new RegExp(`<link rel="stylesheet" href="/${name}\\.css(?:\\?v=[^"]+)?">`),name);
        assert.match(page,new RegExp(`<script src="/${name}\\.js(?:\\?v=[^"]+)?"></script>`),name);
      }
      console.log('5pillars origin and cockpit verified');
    }finally{
      await app?.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));
      await rm(directory,{recursive:true,force:true});
    }
  };
  const result=await runServerScript(run);
  assert.match(result.stdout,/5pillars origin and cockpit verified/);
});

// ── 화면 정적 규칙 ──

test('화면: 새 화면 코드는 인라인 style과 onclick을 쓰지 않고, 확정 문구표 문구를 그대로 쓰며, 첫 화면 · 운영 현황 · 승인함에 연결된다',()=>{
  const read=name=>readFileSync(join(here,'public',name),'utf8');
  const code=Object.fromEntries(['quick-decisions.js','origin-command.js','ops-cockpit.js','ops-approvals.js','marin-home.js','ops-research.js','workspace.js','workspace-command.js','app.js'].map(name=>[name,read(name)]));
  for(const [name,source] of Object.entries(code)){
    assert.doesNotMatch(source,/\sstyle="/,name);
    assert.doesNotMatch(source,/\sonclick=/i,name);
  }
  const phrases={
    'ops-approvals.js':['시안 미리보기','크게 보기','고칠 점을 한 줄로 적어 주세요. 예: 3초 자막이 너무 빨라요','상위 25% 후속 제안','상위 25% 지금 찾기','72시간 상위 25% 근거와 후속 3편 기획','/api/ops-approvals/scan-hits','oa-preview-img','oa-preview-video','playsinline','preload="metadata"'],
    'quick-decisions.js':['오늘 1분 결재판','결재가 필요한 안건만 모았어요. 키보드 Y 실행, N 반려 또는 버림, S 나중에로 빠르게 넘겨 보세요.','오늘 결재할 안건을 모두 마쳤어요.','나중에 (S)','원본 화면 열기'],
    'origin-command.js':['오리진에 바로 지시하기','예: SHIFT 강의 페이지에 1분 견적 계산기 추가 검토해 줘','오리진에 등록','모바일과 웹에서 보낸 지시와 오리진 기획, 구현, 검수 진행 상황을 한눈에 봐요.','설계 승인, 구현 진행','수정 의견 남기기'],
    'ops-cockpit.js':['AI 연료통과 서버 조종석','구독 한도와 만료 임박 크레딧, 24시간 자동화 서버와 32코어 작업 서버를 한곳에서 제어해요.','만료 임박 무료 크레딧','24시간 자동화 서버 (synk-auto-1)','32코어 작업 서버 (synk-worker-1)','최근 원격 제어 기록','연료통 새로고침','유휴 서버 끄기'],
  };
  for(const [name,list] of Object.entries(phrases))for(const phrase of list)assert.ok(code[name].includes(phrase),`${name}: ${phrase}`);
  assert.match(code['marin-home.js'],/\$\{typeof quickDecisionsHomeHtml==='function'\?quickDecisionsHomeHtml\(\):''\}/);
  assert.match(code['marin-home.js'],/typeof ensureQuickDecisions==='function'/);
  assert.match(code['ops-research.js'],/typeof opsCockpitPanelHtml\s*===\s*'function'\s*\?\s*opsCockpitPanelHtml\(\)\s*:\s*''/);
  assert.match(code['ops-research.js'],/function opsrOpsOverviewHtml\(\)[\s\S]{0,400}opsCockpitPanelHtml/);
  assert.match(code['ops-research.js'],/ensureOpsCockpit/);
  assert.match(code['workspace.js'],/오리진 지시/);assert.match(code['workspace.js'],/오리진 현황판/);
  assert.match(code['workspace-command.js'],/오리진에 바로 지시하기/);assert.match(code['workspace-command.js'],/오리진 현황판 열기/);
  assert.match(code['app.js'],/quickDecisionsReset/);assert.match(code['app.js'],/originBoardReset/);assert.match(code['app.js'],/opsCockpitReset/);
  assert.match(read('workspace-access.js'),/origin-board/);
  // 화면 문구 상수에는 가운뎃점과 줄표가 없다(서버 글은 화면이 쉼표로 바꾼다)
  const uiStrings=source=>[...source.replace(/^\s*\/\/.*$/gm,'').matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)].map(m=>m[1]);
  for(const name of ['quick-decisions.js','origin-command.js','ops-cockpit.js'])for(const str of uiStrings(code[name]))assert.doesNotMatch(str,/[·—]/,`${name}: ${str}`);
});

// ── 도우미 ──

const tick=()=>new Promise(done=>setImmediate(done));
function qdCard(key,source,over={}){
  const id=key.split(':').slice(1).join(':');
  const decide=source==='rsiHealth'?{method:'POST',url:'/api/rsi-health/decision',ok:{id,status:'승인',expectedDecidedAt:null},no:{id,status:'안 함',expectedDecidedAt:null}}
    :{method:'POST',url:'/api/ops-approvals/decide',ok:over.multiChoice?null:{id,fingerprint:'fp',decision:'approve'},no:{id,fingerprint:'fp',decision:'reject'}};
  return {key,source,kind:source==='rsiHealth'?'rsi-proposal':'auto-patch',id,title:`카드 ${id}`,summary:'',badge:'',href:'/?tab=ops-approvals',okLabel:'승인',noLabel:source==='rsiHealth'?'안 함':'반려',multiChoice:false,
    payload:{id},decide,...(over.multiChoice?{choices:[{index:1,name:'A',body:{id,fingerprint:'fp',decision:'choose',choiceIndex:1}},{index:2,name:'B',body:{id,fingerprint:'fp',decision:'choose',choiceIndex:2}}]}:{}),...over};
}
// public/quick-decisions.js를 최소한의 가짜 문서(DOM) 위에서 돌린다. api는 보낸 요청을 적기만 하고 성공한다.
function quickDecisionsClient(){
  const source=readFileSync(join(here,'public','quick-decisions.js'),'utf8');
  const listeners={};
  const storage=new Map();
  const overlay={children:[]};
  let html='';
  const root={get innerHTML(){return html;},set innerHTML(value){html=value;},querySelector:selector=>selector==='.qd-card'&&html.includes('qd-card')?{}:null,contains:()=>false};
  const document={activeElement:null,hidden:false,addEventListener:(type,fn)=>{(listeners[type]||=[]).push(fn);},
    querySelector:selector=>selector==='[data-qd-root]'?root:null,querySelectorAll:()=>[],getElementById:id=>id==='overlay'?overlay:null};
  const posts=[];
  const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const ctx={document,state:{tab:'home',user:{id:'u1',role:'admin'}},isAdmin:()=>true,isDemoMode:()=>false,escape:escapeHtml,
    api:async(path,body)=>{if(body!==undefined)posts.push([path,body]);return {ok:true};},notify:()=>{},refreshWorkspaceSummary:async()=>{},
    sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)},
    location:{href:''},window:{scrollTo(){}},workspaceInbox:{open:false},queueMicrotask,setTimeout,clearTimeout,Intl,Date,JSON,Math,Number,String,Array,Object,Map,Set,Promise,console};
  vm.createContext(ctx);
  vm.runInContext(`${source}\n;globalThis.__qd={state:qdState,current:()=>qdCurrent(),reset:quickDecisionsReset,inner:()=>qdInner()};`,ctx,{filename:'quick-decisions.js'});
  ctx.__posts=posts;ctx.__storage=storage;ctx.__overlay=overlay;
  ctx.__keydown=event=>{for(const fn of listeners.keydown||[])fn(event);};
  ctx.__load=items=>{ctx.__qd.reset();Object.assign(ctx.__qd.state,{data:{totalRemaining:items.length,hasMore:false,bySource:{},items},loading:false,loadedAt:Date.now(),collapsed:false});root.innerHTML=ctx.__qd.inner();};
  ctx.__labels=()=>[...ctx.__qd.inner().matchAll(/data-qd-action="(?:approve|reject|snooze)"[^>]*>([^<]+)</g)].map(m=>m[1]);
  return ctx;
}
function isolatedServerEnv(source){
  const env={};
  for(const [name,value] of Object.entries(source))if(!/^SYNK_COMPANY_|^MESSENGER_DATA_DIR$/i.test(name))env[name]=value;
  return env;
}
async function runServerScript(run){
  const {execFile}=await import('node:child_process'),{promisify}=await import('node:util');
  return promisify(execFile)(process.execPath,['--input-type=module','-e','('+run.toString()+')()',new URL('./server.mjs',import.meta.url).href],
    {encoding:'utf8',timeout:110000,maxBuffer:4*1024*1024,env:isolatedServerEnv(process.env)});
}
