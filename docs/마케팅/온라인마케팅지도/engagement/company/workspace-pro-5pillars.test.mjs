// SYNK Workspace 5대 자동화 · 생산성 통합 시험(2026-12-07, docs/설계_워크스페이스_5대생산성_20261207.md).
// 기능 1 운영 승인함 시안 미리보기, 기능 2 오늘 1분 결재판, 기능 3 오리진 직통 지시, 기능 4 상위 25% 후속 3편, 기능 5 AI 연료통과 서버 조종석을
// 서비스 · 실제 회사 서버 HTTP · PC 동기화 판 정합 · 화면 단축키까지 결정적으로 본다. 네트워크는 127.0.0.1 시험 서버만 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Store} from './store.mjs';
import {createOpsApprovalsService,normalizeOpsApprovalSnapshot,OPS_APPROVAL_KINDS,OPS_APPROVAL_ITEM_KINDS,OPS_APPROVAL_LIMITS,opsApprovalMediaDirectory} from './ops-approvals.mjs';
import {createOpsApprovalRoutes} from './ops-approval-routes.mjs';
import {serveStudioMedia,commitStudioMedia,discardStudioMedia} from './studio-media.mjs';
import {workspaceMediaNames} from './workspace-media.mjs';
import {createHitFollowupService,HIT_FOLLOWUP_KIND,hitFollowupFingerprint} from './hit-followup.mjs';
import {createQuickDecisionsService} from './quick-decisions.mjs';
import {createOriginBoardService,normalizeOriginBoardSync} from './origin-board.mjs';
import {createOpsCockpitService,normalizeOpsCockpitSync,OPS_COCKPIT_ACTIONS,assertNoSecrets} from './ops-cockpit.mjs';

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
  // 시안 캐시는 전용 폴더(ops-approval-cache)에 두고 백업 목록에 넣지 않는다(GB2, workspace-media.mjs는 바꾸지 않는다)
  assert.deepEqual(workspaceMediaNames(f.store.db),[]);
  // 시안 1만 계속 가리킨다
  const keep=previewItem({meta:{media:[media(1)]}});
  f.ops.sync(f.robot,snap(f,[keep]));
  f.advance(13*DAY);f.ops.sync(f.robot,snap(f,[keep]));
  assert.equal(f.store.get('opsApprovalMedia',uuid(2)).deletedAt,undefined,'13일째는 아직 표식하지 않는다');
  f.advance(DAY+1000);f.ops.sync(f.robot,snap(f,[keep]));
  const marked=f.store.get('opsApprovalMedia',uuid(2));
  assert.ok(marked.deletedAt,'14일이 지나면 표식');
  assert.ok(!f.store.get('opsApprovalMedia',uuid(1)).deletedAt,'계속 가리키는 시안은 남는다');
  assert.deepEqual(workspaceMediaNames(f.store.db),[]);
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
      // 실패한 올리기는 파일도 .upload 임시 파일도 남기지 않는다(받은 두 파일만, GB4 · B2). 시안은 전용 캐시 폴더에만 놓인다(GB2).
      const files=await readdir(join(root,'ops-approval-cache','studio-media'));
      assert.deepEqual(files.sort(),[`${image.body.media.id}.png`,`${video.body.media.id}.mp4`].sort());
      const shared=await readdir(join(root,'studio-media')).catch(error=>{if(error.code==='ENOENT')return [];throw error;});
      assert.deepEqual(shared,[],'백업 대상 studio-media에는 시안 캐시가 섞이지 않는다');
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
      for(const query of ['?all=1','?source=unknown','?source=','?source=opsApprovals']){
        const bad=await call(boss,'/api/ops-quick-decisions'+query);
        assert.equal(bad.status,400,query);assert.equal(bad.body.code,'SYNK_QUICK_INVALID',query);
      }
      assert.equal((await call(boss,'/api/ops-quick-decisions?source=collected&x=1')).status,400);
      assert.equal((await call(boss,'/api/ops-quick-decisions?source=collected&source=tip-shares')).status,400);
      assert.equal((await call(boss,'/api/ops-quick-decisions','POST',{})).status,405);
      const anonymous=await fetch(base+'/api/ops-quick-decisions');assert.equal(anonymous.status,401);await anonymous.arrayBuffer();
      const deck=await call(boss,'/api/ops-quick-decisions');
      assert.equal(deck.status,200);assert.equal(deck.cache,'no-store');assert.ok(deck.version,'X-SYNK-Data-Version');
      assert.deepEqual(deck.body.bySource,{opsApprovals:3,tipShares:1,collected:2,rsiHealth:2});
      assert.equal(deck.body.totalRemaining,8);assert.equal(deck.body.hasMore,false);assert.equal(deck.body.partial,false);
      // ?source=는 그 출처 카드만 주고 남은 수는 네 출처 전체 기준이다(GA10 · B2)
      const onlyCollected=await call(boss,'/api/ops-quick-decisions?source=collected');
      assert.equal(onlyCollected.status,200);assert.deepEqual([...new Set(onlyCollected.body.items.map(card=>card.source))],['collected']);
      assert.equal(onlyCollected.body.items.length,2);assert.equal(onlyCollected.body.totalRemaining,8);assert.deepEqual(onlyCollected.body.bySource,deck.body.bySource);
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
    'quick-decisions.js':['오늘 1분 결재판','결재가 필요한 안건만 모았어요. 키보드 Y로 승인하거나 실행하고, N으로 반려하거나 다시 요청하며, S로 나중에 볼 수 있어요.','오늘 결재할 안건을 모두 마쳤어요.','나중에 (S)','원본 화면 열기'],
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
  // 화면 문구에는 가운뎃점과 줄표가 없다(서버 글은 화면이 쉼표로 바꾼다). 작은따옴표 · 큰따옴표 · 템플릿 리터럴 문자열과
  // 단독 구분자(' · ', '—')까지 본다. 주석과 정규식 리터럴은 뺀다(B3).
  for(const name of ['quick-decisions.js','origin-command.js','ops-cockpit.js']){
    for(const literal of uiStringLiterals(code[name]))assert.doesNotMatch(literal,/[·—]/,`${name}: ${literal}`);
  }
  // 검사기 자체도 세 꼴과 단독 구분자를 잡는다
  const probe=uiStringLiterals("const a = ' · '; const b = \"가·나\"; const c = `${x}—끝`; // 주석 · 제외\nconst r = /[·—]/g; const d = '보통 글';");
  assert.deepEqual(probe,[' · ','가·나','${}—끝','보통 글']);
  // 템플릿 안 식의 문자열(중첩 템플릿 포함)도 본다
  assert.deepEqual(uiStringLiterals("const h = `<b>${on ? `켜짐 · ${n}` : \"꺼짐—\"}</b>`;"),['켜짐 · ${}','꺼짐—','<b>${}</b>']);
});

// ── 도우미 ──

// 소스에서 문자열 리터럴(작은따옴표 · 큰따옴표 · 템플릿)을 뽑는다. 템플릿 안 ${...} 식은 따로 훑어 그 안의 문자열도 뽑는다.
// 주석과 정규식 리터럴은 건너뛴다.
function uiStringLiterals(source){
  const out=[];let prev='';
  const regexAllowed=()=>!prev||/[(,=:[!&|?{};+\-*%<>~^]$/.test(prev)||/\b(?:return|typeof|case|in|of|void|delete|new)$/.test(prev);
  function quoted(i,quote){
    let j=i+1,text='';
    while(j<source.length&&source[j]!==quote&&source[j]!=='\n'){if(source[j]==='\\'){text+=source.slice(j,j+2);j+=2;continue;}text+=source[j];j++;}
    out.push(text);prev='"str"';return j+1;
  }
  function template(i){
    let j=i+1,text='';
    while(j<source.length&&source[j]!=='`'){
      if(source[j]==='\\'){text+=source.slice(j,j+2);j+=2;continue;}
      if(source[j]==='$'&&source[j+1]==='{'){text+='${}';prev='{';j=code(j+2,true);continue;}
      text+=source[j];j++;
    }
    out.push(text);prev='"str"';return j+1;
  }
  function code(i,inside){
    let depth=0;
    while(i<source.length){
      const ch=source[i],next=source[i+1];
      if(inside&&ch==='}'&&depth===0)return i+1;
      if(ch==='/'&&next==='/'){const end=source.indexOf('\n',i);i=end<0?source.length:end;continue;}
      if(ch==='/'&&next==='*'){const end=source.indexOf('*/',i+2);i=end<0?source.length:end+2;continue;}
      if(ch==='/'&&regexAllowed()){
        let j=i+1,inClass=false;
        while(j<source.length){const c=source[j];if(c==='\\'){j+=2;continue;}if(c==='\n')break;if(c==='[')inClass=true;else if(c===']')inClass=false;else if(c==='/'&&!inClass)break;j++;}
        i=j+1;while(/[a-z]/i.test(source[i]||''))i++;prev='/re/';continue;
      }
      if(ch==="'"||ch==='"'){i=quoted(i,ch);continue;}
      if(ch==='`'){i=template(i);continue;}
      if(ch==='{')depth++;else if(ch==='}')depth--;
      if(!/\s/.test(ch))prev=(prev+ch).slice(-12);
      i++;
    }
    return i;
  }
  code(0,false);
  return out;
}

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
  const posts=[],gets=[];
  const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const ctx={document,state:{tab:'home',user:{id:'u1',role:'admin'}},isAdmin:()=>true,isDemoMode:()=>false,escape:escapeHtml,
    api:async(path,body)=>{if(body!==undefined){posts.push([path,body]);return {ok:true};}gets.push(path);return typeof ctx.__getResponse==='function'?ctx.__getResponse(path):{ok:true};},notify:()=>{},refreshWorkspaceSummary:async()=>{},
    sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)},
    location:{href:''},window:{scrollTo(){}},workspaceInbox:{open:false},queueMicrotask,setTimeout,clearTimeout,Intl,Date,JSON,Math,Number,String,Array,Object,Map,Set,Promise,console};
  vm.createContext(ctx);
  vm.runInContext(`${source}\n;globalThis.__qd={state:qdState,current:()=>qdCurrent(),reset:quickDecisionsReset,inner:()=>qdInner()};`,ctx,{filename:'quick-decisions.js'});
  ctx.__posts=posts;ctx.__gets=gets;ctx.__storage=storage;ctx.__overlay=overlay;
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

// ── 교차 검수 ws-5pillars-backend-20261207 회귀(GPT GA1~GA12 · GB1~GB5, 카본 A1~A5 · B1~B3) ──

test('GA1: 비밀값으로 판정한 열쇠 이름은 안전한 꼴이어도 오류 글에 원문 대신 [가림]만 싣는다',t=>{
  const f=fixture(t);
  for(const key of ['ghp_abcdefghijklmnop1234','AKIAABCDEFGHIJKLMNOP','sk-live_1234']){
    let caught=null;try{assertNoSecrets({fuel:{[key]:1}});}catch(error){caught=error;}
    assert.ok(caught,key);assert.equal(caught.code,'SYNK_COCKPIT_SECRET_BLOCKED');
    assert.ok(!caught.message.includes(key),caught.message);assert.match(caught.message,/body\.fuel\.\[가림\] 열쇠/);
  }
  // 안전한 열쇠 이름은 위치 안내에 그대로 남는다(값 쪽 검사)
  assert.throws(()=>assertNoSecrets({fuel:{note:'ghp_x'}}),error=>error.message.includes('body.fuel.note')&&!error.message.includes('ghp_x'));
  f.advance(1000);
  assert.throws(()=>cockpitSync(f,{fuel:{providers:[],expiringCredits:[],ghp_abcdefghijklmnop:1}}),error=>error.status===400&&!error.message.includes('ghp_abcdefghijklmnop'));
});

test('GA8: 크레딧 남은 날은 expiresAt이 있으면 늘 지금 시각 기준으로 계산하고(지난 크레딧은 경보에서 빠짐), 없을 때만 daysLeft를 쓴다',t=>{
  const f=fixture(t);
  cockpitSync(f,{fuel:{providers:[],expiringCredits:[
    {alias:'이미 지난 크레딧',expiresAt:new Date(f.now()-DAY).toISOString(),daysLeft:2,status:'danger'},
    {alias:'이틀 남음',expiresAt:new Date(f.now()+2*DAY+60000).toISOString(),daysLeft:9,status:'warn'},
    {alias:'날짜 없음',daysLeft:1,status:'danger'}]}});
  assert.equal(f.cockpit.workspace(f.admin).alerts.credits,2,'지난 크레딧은 PC daysLeft가 2여도 빠진다');
  f.advance(3*DAY);
  assert.equal(f.cockpit.workspace(f.admin).alerts.credits,1,'시간이 지나 만료된 크레딧은 빠지고 날짜 없는 크레딧만 남는다');
  assert.equal(f.cockpit.badgeCount(f.admin).alerts,1);
});

test('GA11: 받아 간 queued 명령은 PC 회신 전까지(10분 안) 같은 dispatchedAt으로 다시 실리고, 관리자 취소 잠금은 유지된다',t=>{
  const f=fixture(t);
  const a=f.cockpit.requestCommand(f.admin,{action:'worker-wake'}).command;
  f.advance(1000);
  const first=cockpitSync(f);
  assert.deepEqual(first.pendingCommands.map(c=>c.id),[a.id]);
  const dispatchedAt=first.pendingCommands[0].dispatchedAt;
  // 응답이 사라졌다. 다음 sync에서 같은 명령을 다시 받는다(dispatchedAt은 덮지 않는다)
  f.advance(60000);
  const again=cockpitSync(f);
  assert.deepEqual(again.pendingCommands.map(c=>[c.id,c.dispatchedAt]),[[a.id,dispatchedAt]]);
  assert.equal(f.store.get('opsCockpitCommands',a.id).dispatchedAt,dispatchedAt);
  assert.throws(()=>f.cockpit.cancelCommand(f.admin,{id:a.id}),{status:409,code:'SYNK_COCKPIT_RECEIVED'});
  // ACK 확인 전용 요청에는 싣지 않는다
  f.advance(1000);assert.deepEqual(cockpitSync(f,{pullCommands:false}).pendingCommands,[]);
  // running 회신 뒤에는 다시 싣지 않는다
  f.advance(1000);
  assert.deepEqual(cockpitSync(f,{commandUpdates:[{id:a.id,status:'running'}]}).pendingCommands,[]);
  // 회신 없이 10분이 지나면 timed_out으로 닫혀 더 싣지 않는다
  const b=f.cockpit.requestCommand(f.admin,{action:'refresh-fuel'}).command;
  f.advance(1000);assert.deepEqual(cockpitSync(f).pendingCommands.map(c=>c.id),[b.id]);
  f.advance(10*60000);
  assert.deepEqual(cockpitSync(f).pendingCommands,[]);
  assert.equal(f.store.get('opsCockpitCommands',b.id).status,'timed_out');
});

test('GA3 · A5: 늦게 온(older) 판의 지시 갱신은 done을 되돌리지 않고, 바뀐 값이 없는 갱신은 쓰지 않아 updatedAt을 지킨다(ack는 계속 처리)',t=>{
  const f=fixture(t);
  const d=f.origin.createDirective(f.admin,{dept:'SHIFT',title:'견적 계산기'}).directive;
  const e=f.origin.createDirective(f.admin,{dept:'LAB',title:'관용구 화면'}).directive;
  f.advance(1000);originSync(f,[]);
  const lateGeneratedAt=f.iso();
  f.advance(1000);
  originSync(f,[],{ackDirectiveIds:[d.id],directiveUpdates:[{id:d.id,status:'done',resultNote:'반영했어요.'}]});
  const done=f.store.get('originDirectives',d.id);
  assert.equal(done.status,'done');
  f.advance(1000);
  const late=f.origin.sync(f.robot,{version:1,generatedAt:lateGeneratedAt,cards:[],ackDirectiveIds:[e.id],directiveUpdates:[{id:d.id,status:'building',resultNote:'만드는 중'}]});
  assert.equal(late.reason,'older');assert.deepEqual(late.updated,[]);assert.deepEqual(late.acked,[e.id],'older 판의 ack는 처리한다');
  assert.equal(f.store.get('originDirectives',d.id).status,'done','done이 building으로 돌아가지 않는다');
  assert.equal(f.store.get('originDirectives',d.id).resultNote,'반영했어요.');
  f.advance(1000);
  const same=originSync(f,[],{directiveUpdates:[{id:d.id,status:'done',resultNote:'반영했어요.'}]});
  assert.deepEqual(same.updated,[]);
  assert.equal(f.store.get('originDirectives',d.id).updatedAt,done.updatedAt,'무변경 갱신은 실제 바뀐 시각을 덮지 않는다');
  f.advance(1000);
  const changed=originSync(f,[],{directiveUpdates:[{id:d.id,resultNote:'검수까지 마쳤어요.'}]});
  assert.deepEqual(changed.updated,[d.id]);
  assert.notEqual(f.store.get('originDirectives',d.id).updatedAt,done.updatedAt);
});

test('GA4: 한 요청의 actionResults에 같은 actionId가 두 번 오면 400, 결과는 한 번만 확정된다',t=>{
  const f=fixture(t);
  const body=results=>({version:1,generatedAt:f.iso(),cards:[],actionResults:results});
  assert.throws(()=>normalizeOriginBoardSync(body([{actionId:uuid(1),status:'applied'},{actionId:uuid(1),status:'failed'}]),{now:f.now()}),{status:400,code:'SYNK_ORIGIN_INVALID'});
  // 대소문자만 다른 같은 id도 같은 결정이다
  const mixed='abcdef00-0000-4000-8000-00000000000a';
  assert.throws(()=>normalizeOriginBoardSync(body([{actionId:mixed,status:'applied'},{actionId:mixed.toUpperCase(),status:'failed'}]),{now:f.now()}),{status:400});
  originSync(f,[originCard()]);
  const action=f.origin.decideCard(f.admin,{cardId:originCard().id,designFingerprint:'abcdef123456',decision:'approve'}).action;
  f.advance(1000);originSync(f,[originCard()]);
  f.advance(1000);
  assert.throws(()=>originSync(f,[originCard()],{actionResults:[{actionId:action.actionId,status:'applied'},{actionId:action.actionId,status:'failed'}]}),{status:400});
  assert.equal(f.store.get('originCardActions',originCard().id).appliedStatus,null,'거절된 요청은 아무것도 확정하지 않는다');
  const ok=originSync(f,[originCard()],{actionResults:[{actionId:action.actionId,status:'applied'}]});
  assert.deepEqual(ok.results,[{actionId:action.actionId,accepted:true}]);
  f.advance(1000);
  assert.deepEqual(originSync(f,[originCard()],{actionResults:[{actionId:action.actionId,status:'failed'}]}).results,[{actionId:action.actionId,accepted:false}]);
  assert.equal(f.store.get('originCardActions',originCard().id).appliedStatus,'applied');
});

test('GA9: 진행 중 지시는 종료 기록 200건에 밀리지 않고 먼저 모두 보인다',t=>{
  const f=fixture(t);
  const row=(n,status,createdAt)=>({id:uuid(n),dept:'SHIFT',title:`지시 ${n}`,body:'',priority:'보통',status,linkedCardId:'',createdAt,createdBy:f.admin.id,updatedAt:createdAt,dispatchedAt:createdAt,syncedAt:createdAt,resultNote:''});
  f.store.put('originDirectives',uuid(900),row(900,'building','2026-01-01T00:00:00.000Z'));
  f.store.put('originDirectives',uuid(901),row(901,'synced','2026-01-02T00:00:00.000Z'));
  for(let i=0;i<250;i++)f.store.put('originDirectives',uuid(i+1),row(i+1,i%2?'done':'cancelled',new Date(NOW-i*1000).toISOString()));
  const list=f.origin.workspace(f.admin).directives;
  assert.equal(list.length,200);
  assert.deepEqual(list.slice(0,2).map(d=>d.id),[uuid(901),uuid(900)],'진행 중 지시 먼저(최신순)');
  assert.deepEqual(list.slice(2,4).map(d=>d.id),[uuid(1),uuid(2)],'남은 자리는 최신 종료 기록');
  assert.equal(f.origin.workspace(f.admin).counts.mine,2);
});

test('A4: 새 설계 지문 · 단계 변경 · 카드 사라짐이면 미전달 카드 결정을 정리하고, 지문이 다른 대기 결정은 결재 단추를 잠그지 않는다',t=>{
  const f=fixture(t);
  const draft=originCard({id:'261207-LAB-draft',status:'설계중',designFingerprint:'0123456789ab'});
  const gone=originCard({id:'261207-LAB-gone',status:'유호님께',designFingerprint:'aaaa11112222'});
  originSync(f,[originCard(),draft,gone]);
  f.origin.decideCard(f.admin,{cardId:originCard().id,designFingerprint:'abcdef123456',decision:'approve'});
  f.origin.decideCard(f.admin,{cardId:draft.id,designFingerprint:'0123456789ab',decision:'hold',note:'다음 주'});
  f.origin.decideCard(f.admin,{cardId:gone.id,designFingerprint:'aaaa11112222',decision:'approve'});
  assert.equal(f.origin.badgeCount(f.admin).pending,0);
  f.advance(1000);
  const out=originSync(f,[originCard({designFingerprint:'ffff00001111'}),{...draft,status:'기획됨'}],{pullPending:false});
  assert.equal(out.stored,true);
  assert.deepEqual(f.store.all('originCardActions'),[],'세 결정 모두 정리(지문 바뀜 · 단계 벗어남 · 카드 사라짐)');
  const board=f.origin.workspace(f.admin);
  assert.deepEqual(board.cards.find(c=>c.id===originCard().id).decisions,['approve','hold','revise']);
  assert.equal(f.origin.badgeCount(f.admin).pending,1);
  // PC가 이미 받아 간 결정은 정리하지 않지만, 지문이 다르면 새 설계의 결재를 막지 않는다
  const sent=f.origin.decideCard(f.admin,{cardId:originCard().id,designFingerprint:'ffff00001111',decision:'approve'}).action;
  f.advance(1000);assert.deepEqual(originSync(f,[originCard({designFingerprint:'ffff00001111'})]).pendingCardActions.map(a=>a.actionId),[sent.actionId]);
  f.advance(1000);originSync(f,[originCard({designFingerprint:'9999aaaabbbb'})],{pullPending:false});
  assert.equal(f.store.get('originCardActions',originCard().id).actionId,sent.actionId,'받아 간 결정은 결과가 올 때까지 남는다');
  const view=f.origin.workspace(f.admin);
  const card=view.cards.find(c=>c.id===originCard().id);
  assert.equal(card.action,null);assert.deepEqual(card.decisions,['approve','hold','revise']);
  assert.equal(view.counts.waitingUndecided,1);assert.equal(f.origin.badgeCount(f.admin).pending,1);
  const fresh=f.origin.decideCard(f.admin,{cardId:originCard().id,designFingerprint:'9999aaaabbbb',decision:'approve'}).action;
  assert.notEqual(fresh.actionId,sent.actionId);
  assert.throws(()=>f.origin.decideCard(f.admin,{cardId:originCard().id,designFingerprint:'9999aaaabbbb',decision:'hold'}),{status:409,code:'SYNK_ORIGIN_ALREADY_DECIDED'});
});

test('B1: pullPending:false 요청은 지시 · 카드 결정을 내려보내지 않고 dispatchedAt도 찍지 않는다',t=>{
  const f=fixture(t);
  originSync(f,[originCard()]);
  const d=f.origin.createDirective(f.admin,{dept:'SHIFT',title:'견적 계산기'}).directive;
  const action=f.origin.decideCard(f.admin,{cardId:originCard().id,designFingerprint:'abcdef123456',decision:'approve'}).action;
  f.advance(1000);
  const out=originSync(f,[originCard()],{pullPending:false});
  assert.deepEqual([out.pendingDirectives,out.pendingCardActions],[[],[]]);
  assert.equal(f.store.get('originDirectives',d.id).dispatchedAt,null);
  assert.equal(f.store.get('originCardActions',originCard().id).dispatchedAt,null);
  assert.equal(f.origin.cancelCardAction(f.admin,{cardId:originCard().id,actionId:action.actionId}).cancelled,true,'받아 가지 않았으니 되돌릴 수 있다');
  f.advance(1000);
  assert.deepEqual(originSync(f,[originCard()]).pendingDirectives.map(x=>x.id),[d.id]);
});

test('A1: 상위 25% 결정 사유의 하이픈(날짜 · 범위)은 받고, 글 방향 뒤집기 문자는 400이다(CONTROL은 ASCII 이스케이프)',t=>{
  const source=readFileSync(join(here,'hit-followup.mjs'),'utf8');
  const line=source.split('\n').find(row=>row.startsWith('const CONTROL='));
  assert.equal(line,String.raw`const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/;`);
  assert.doesNotMatch(source,/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/,'보이지 않는 원시 제어 문자가 없다');
  const f=fixture(t,{cards:[hitCard('e3'),hitCard('e4')]});
  const items=f.ops.workspace(f.admin).items;
  const e3=items.find(i=>i.id==='hit:e3'),e4=items.find(i=>i.id==='hit:e4');
  assert.equal(f.ops.decide(f.admin,{id:e3.id,fingerprint:e3.fingerprint,decision:'reject',feedback:'2026-12-07 기준 1-2편만 먼저 보고 결정'}).ok,true);
  assert.equal(f.hitFollowup.recordDecision(f.admin,{id:e4.id,fingerprint:e4.fingerprint},{decision:'approve',feedback:'A-B 비교 2026-12-08'}).ok,true);
  f.ops.cancel(f.admin,{id:e4.id,decisionId:f.ops.workspace(f.admin).items.find(i=>i.id===e4.id).pendingDecision.decisionId});
  assert.throws(()=>f.hitFollowup.recordDecision(f.admin,{id:e4.id,fingerprint:e4.fingerprint},{decision:'approve',feedback:'abc\u202edef'}),{status:400});
  assert.throws(()=>f.hitFollowup.recordDecision(f.admin,{id:e4.id,fingerprint:e4.fingerprint},{decision:'approve',feedback:'abc\u2066def'}),{status:400});
});

test('GA6: 승인 지문은 링크 · 제목 · 형식 · 비교 지표 · 후속 기획안 중 하나만 바뀌어도 바뀐다',t=>{
  const f=fixture(t,{cards:[hitCard('e5')]});
  const fpOf=card=>{f.learning.cards=[card];f.hitFollowup.clearCache();return f.ops.workspace(f.admin).items.find(i=>i.id==='hit:e5').fingerprint;};
  const base=fpOf(hitCard('e5'));
  assert.equal(fpOf(hitCard('e5')),base,'같은 내용이면 같은 지문');
  const variants={
    url:hitCard('e5',{url:'https://www.instagram.com/reel/Other2/'}),
    title:hitCard('e5',{title:'다른 제목'}),
    format:hitCard('e5',{format:{id:'reels-talk',label:'말하기'}}),
    channel:hitCard('e5',{channelName:'다른 채널'}),
    baseline:hitCard('e5',{facts:[{id:'views',label:'조회수',value:1200,unit:'count',comparison:{status:'ready',median:300,deltaPercent:300,sampleCount:4,standing:{label:'top25',sampleCount:4}}}]}),
    delta:hitCard('e5',{facts:[{id:'views',label:'조회수',value:1200,unit:'count',comparison:{status:'ready',median:400,deltaPercent:201,sampleCount:4,standing:{label:'top25',sampleCount:4}}}]}),
  };
  const seen=new Set([base]);
  for(const [name,card] of Object.entries(variants)){const fp=fpOf(card);assert.ok(!seen.has(fp),name);seen.add(fp);}
  // 함수 자체도 후속 기획안(followup)을 지문에 담는다
  const metrics=[{id:'views',value:1,median:1,deltaPercent:0}];
  assert.notEqual(hitFollowupFingerprint('e',null,metrics,{followup:{slots:[1]}}),hitFollowupFingerprint('e',null,metrics,{followup:{slots:[2]}}));
});

test('GA7: 판정에서 빠진 결정 전 후보는 결재 대기로 남지 않고 새 승인은 409, 이미 결정한 후보와 끝난 기록은 남는다',t=>{
  const f=fixture(t,{cards:[hitCard('e6'),hitCard('e7'),hitCard('e8')]});
  assert.equal(f.ops.scanHits(f.admin,{}).created,3);
  const items=f.ops.workspace(f.admin).items,byId=id=>items.find(i=>i.id===id);
  const decided=f.ops.decide(f.admin,{id:'hit:e7',fingerprint:byId('hit:e7').fingerprint,decision:'approve'}).decision;
  const rejected=f.ops.decide(f.admin,{id:'hit:e8',fingerprint:byId('hit:e8').fingerprint,decision:'reject'}).decision;
  f.advance(1000);f.ops.sync(f.robot,snap(f,[]));
  f.advance(1000);f.ops.sync(f.robot,snap(f,[],{ackIds:[rejected.decisionId]}));
  // 성과 학습이 더는 상위 25%로 보지 않는다
  f.learning.cards=[];f.hitFollowup.clearCache();
  const view=f.ops.workspace(f.admin);
  assert.deepEqual(view.items.map(i=>[i.id,i.status,!!i.pendingDecision]).sort(),[['hit:e7','pending',true],['hit:e8','done_rejected',false]]);
  assert.equal(view.counts.pending,0);assert.equal(f.ops.badgeCount(f.admin).pending,0);
  assert.equal(createQuickDecisionsService({opsApprovals:f.ops}).workspace(f.admin,{}).totalRemaining,0);
  assert.throws(()=>f.ops.decide(f.admin,{id:'hit:e6',fingerprint:byId('hit:e6').fingerprint,decision:'approve'}),{status:409,code:'SYNK_OPS_CHANGED'});
  // 다시 후보가 되었지만 내용(지문)이 바뀌었으면 옛 지문 결정도 409
  f.learning.cards=[hitCard('e6',{title:'제목이 바뀐 릴스'})];f.hitFollowup.clearCache();
  assert.throws(()=>f.ops.decide(f.admin,{id:'hit:e6',fingerprint:byId('hit:e6').fingerprint,decision:'approve'}),{status:409,code:'SYNK_OPS_CHANGED'});
  const fresh=f.ops.workspace(f.admin).items.find(i=>i.id==='hit:e6');
  assert.equal(f.ops.decide(f.admin,{id:'hit:e6',fingerprint:fresh.fingerprint,decision:'approve'}).ok,true);
  assert.ok(decided.decisionId);
});

test('GA12 · A2: 성과 학습 계산이 실패해 저장본으로 보이면 hitFollowup.error와 결재판 partial로 알리고, 401 · 403은 그대로 던진다',t=>{
  const f=fixture(t,{cards:[hitCard('e9')]});
  const item=f.ops.workspace(f.admin).items[0];
  f.ops.scanHits(f.admin,{});
  f.ops.decide(f.admin,{id:item.id,fingerprint:item.fingerprint,decision:'approve'});
  assert.equal(f.ops.workspace(f.admin).hitFollowup.error,false);
  f.learning.workspace=()=>{throw Object.assign(new Error('성과 계산 실패'),{status:500});};f.hitFollowup.clearCache();
  const view=f.ops.workspace(f.admin);
  assert.equal(view.hitFollowup.error,true);
  assert.deepEqual(view.items.map(i=>i.id),['hit:e9'],'결정이 걸린 저장본은 계속 보인다');
  assert.deepEqual(f.hitFollowup.workspaceResult(f.admin).error,true);
  assert.ok(Array.isArray(f.hitFollowup.workspaceItems(f.admin)),'예전 호출 호환');
  const qd=createQuickDecisionsService({opsApprovals:f.ops}).workspace(f.admin,{});
  assert.equal(qd.partial,true);assert.ok(qd.errors.some(e=>e.source==='opsApprovals'&&e.section==='hitFollowup'));
  for(const status of [401,403]){
    f.learning.workspace=()=>{throw Object.assign(new Error('권한'),{status});};f.hitFollowup.clearCache();
    assert.throws(()=>f.ops.workspace(f.admin),{status});
    assert.throws(()=>f.hitFollowup.workspaceResult(f.admin),{status});
  }
});

test('A3: PC 판은 hit-followup 종류나 hit: 항목을 실을 수 없다(소유권은 회사 서버 후속 제안 서비스)',t=>{
  const at=new Date(NOW).toISOString();
  const bad=item=>assert.throws(()=>normalizeOpsApprovalSnapshot({version:1,generatedAt:at,channel:'workspace',items:[item]},{now:NOW}),{status:400,code:'SYNK_OPS_INVALID'});
  bad({id:'hit:e1',kind:'auto-patch',title:'패치',status:'pending',fingerprint:'fp'});
  bad({id:'x-1',kind:'hit-followup',title:'후속',status:'pending',fingerprint:'fp'});
  const f=fixture(t,{cards:[hitCard('e1')]});
  assert.throws(()=>f.ops.sync(f.robot,snap(f,[{id:'hit:e1',kind:'auto-patch',title:'가로채기',status:'pending',fingerprint:'fp'}])),{status:400});
  assert.equal(f.ops.workspace(f.admin).items.find(i=>i.id==='hit:e1').kind,'hit-followup');
});

test('GA5: 시안 고아 기간은 판이 가리키지 않게 된 때(orphanedAt)부터 14일이다. 올린 지 오래된 파일도 바로 지우지 않는다',t=>{
  const f=fixture(t);
  saveMedia(f,1);saveMedia(f,2);
  f.advance(20*DAY);
  f.ops.sync(f.robot,snap(f,[previewItem({meta:{media:[media(2)]}})]));
  const first=f.store.get('opsApprovalMedia',uuid(1));
  assert.equal(first.orphanedAt,f.iso());assert.equal(first.deletedAt,undefined,'올린 지 20일이어도 처음 고아가 된 회차에는 표식만');
  assert.equal(f.store.get('opsApprovalMedia',uuid(2)).orphanedAt,null);
  f.advance(13*DAY);f.ops.sync(f.robot,snap(f,[]));
  assert.equal(f.store.get('opsApprovalMedia',uuid(1)).deletedAt,undefined);
  assert.ok(f.store.get('opsApprovalMedia',uuid(2)).orphanedAt,'시안 2는 이제 고아');
  // 시안 2를 다시 가리키면 고아 시각이 지워진다
  f.advance(DAY);f.ops.sync(f.robot,snap(f,[previewItem({meta:{media:[media(2)]}})]));
  assert.ok(f.store.get('opsApprovalMedia',uuid(1)).deletedAt,'고아 14일이 지나 표식');
  assert.equal(f.store.get('opsApprovalMedia',uuid(2)).orphanedAt,null);
  assert.equal(f.store.get('opsApprovalMedia',uuid(2)).deletedAt,undefined);
  assert.equal(OPS_APPROVAL_LIMITS.mediaOrphanMs,14*DAY);
});

test('GB2 · GB3: 문서가 있어도 캐시 파일이 없으면 missingMediaIds로 알리고, 표식 24시간 뒤 정리한 문서의 파일 이름을 돌려줘 커밋 뒤 지운다',async t=>{
  const f=fixture(t);
  const mediaDir=opsApprovalMediaDirectory(f.store.directory);
  assert.equal(mediaDir,join(f.store.directory,'ops-approval-cache','studio-media'));
  const ops=createOpsApprovalsService({store:f.store,clock:()=>new Date(f.now()).toISOString(),mediaDirectory:mediaDir});
  const put=n=>ops.saveMedia(f.admin,{id:uuid(n),diskName:`${uuid(n)}.png`,mimeType:'image/png',byteSize:10});
  put(1);put(2);
  // 폴더가 아직 없으면 기본 서비스(파일 없이 saveMedia만 부르는 시험)는 파일을 보지 않는다
  assert.deepEqual(f.ops.sync(f.robot,snap(f,[previewItem({meta:{media:[media(1),media(2)]}})])).missingMediaIds,[]);
  // 명시한 서비스는 폴더가 없어도 파일을 본다(복원 뒤 캐시 유실)
  f.advance(1000);
  assert.deepEqual(ops.sync(f.robot,snap(f,[previewItem({meta:{media:[media(1),media(2)]}})])).missingMediaIds,[uuid(1),uuid(2)]);
  mkdirSync(mediaDir,{recursive:true});writeFileSync(join(mediaDir,`${uuid(1)}.png`),'png');
  f.advance(1000);
  const partial=ops.sync(f.robot,snap(f,[previewItem({meta:{media:[media(1),media(2)]}})]));
  assert.deepEqual(partial.missingMediaIds,[uuid(2)]);
  f.advance(1000);
  assert.deepEqual(f.ops.sync(f.robot,snap(f,[previewItem({meta:{media:[media(1),media(2)]}})])).missingMediaIds,[uuid(2)],'폴더가 생기면 기본 서비스도 본다');
  writeFileSync(join(mediaDir,`${uuid(2)}.png`),'png');
  // 두 파일 모두 고아 → 14일 → 표식 → 24시간 → 문서 정리
  f.advance(1000);ops.sync(f.robot,snap(f,[]));
  f.advance(14*DAY);ops.sync(f.robot,snap(f,[]));
  assert.ok(f.store.get('opsApprovalMedia',uuid(1)).deletedAt);
  f.advance(OPS_APPROVAL_LIMITS.mediaPurgeMs);
  const purged=ops.sync(f.robot,snap(f,[]));
  assert.deepEqual([...purged.purgedDiskNames].sort(),[`${uuid(1)}.png`,`${uuid(2)}.png`]);
  assert.ok(!Object.keys(purged).includes('purgedDiskNames'),'응답 JSON에는 싣지 않는다');
  assert.doesNotMatch(JSON.stringify(purged),/\.png/);
  assert.equal(f.store.get('opsApprovalMedia',uuid(1)),null);
  assert.ok(existsSync(join(mediaDir,`${uuid(1)}.png`)),'파일은 거래 뒤에 지운다');
  assert.deepEqual(await ops.purgeMediaFiles(purged.purgedDiskNames),{removed:2,failed:0});
  assert.ok(!existsSync(join(mediaDir,`${uuid(1)}.png`))&&!existsSync(join(mediaDir,`${uuid(2)}.png`)));
  assert.deepEqual(await ops.purgeMediaFiles(purged.purgedDiskNames),{removed:0,failed:0},'ENOENT는 넘긴다');
  assert.deepEqual(await ops.purgeMediaFiles(['../../etc/passwd','x.png']),{removed:0,failed:0},'꼴이 틀린 이름은 건드리지 않는다');
  assert.deepEqual(workspaceMediaNames(f.store.db),[]);
});

// 운영 승인함 라우트를 가짜 요청 · 응답으로 돌린다(실제 studio-media 파일 함수 사용).
function routeFixture(t){
  const f=fixture(t);
  const root=join(f.store.directory,'ops-approval-cache'),mediaDir=join(root,'studio-media');
  mkdirSync(mediaDir,{recursive:true});
  const service=createOpsApprovalsService({store:f.store,clock:()=>new Date(f.now()).toISOString(),mediaDirectory:mediaDir});
  const origin='https://synk.test',png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(64,7)]);
  const state={calls:0,plan:()=>({hash:'h1',user:f.admin,body:{csrfToken:'tok'}}),afterCommit:null,discarded:[],sent:[],input:null};
  const routes=createOpsApprovalRoutes({service,origin,body:async()=>state.input,send:(res,status,data)=>state.sent.push([status,JSON.parse(JSON.stringify(data))]),
    session:()=>state.plan(++state.calls),storeDirectory:root,
    receiveStudioMedia:async(req,dir)=>{const id=state.nextId;const temporary=join(dir,'studio-media',`${id}.upload`);writeFileSync(temporary,png);return {temporary,metadata:{id,diskName:`${id}.png`,mimeType:'image/png',byteSize:png.length,fileName:'a.png'},label:'x'};},
    commitStudioMedia:async(upload,dir)=>{const out=await commitStudioMedia(upload,dir);state.afterCommit?.();return out;},
    discardStudioMedia:async(upload,dir)=>{state.discarded.push(!!upload?.committed);await discardStudioMedia(upload,dir);},serveStudioMedia});
  const res=()=>({headers:{},written:[],ended:false,setHeader(k,v){this.headers[k]=v;},writeHead(...args){this.written.push(args);return this;},end(){this.ended=true;},destroy(){},on(){return this;},once(){return this;},emit(){return false;}});
  const upload=async id=>{state.nextId=id;state.calls=0;const r=res();
    const req={method:'POST',headers:{origin,'x-csrf-token':'tok','content-type':'image/png','content-length':String(png.length)}};
    await routes(req,r,{url:new URL(origin+'/api/ops-approvals/media')});return r;};
  const read=async(id,method='HEAD')=>{state.calls=0;const r=res();await routes({method,headers:{origin}},r,{url:new URL(`${origin}/api/ops-approvals/media/${id}`)});return r;};
  return {f,root,mediaDir,service,routes,state,upload,read,res,origin,png};
}

test('GA2: 시안 올리기는 commit · 해시 계산이 끝난 뒤 saveMedia 바로 전에 세션 · 관리자 · 비데모 · CSRF를 다시 보고, 틀리면 커밋한 파일을 지운다',async t=>{
  const r=routeFixture(t);
  const admin={hash:'h1',user:r.f.admin,body:{csrfToken:'tok'}};
  const cases=[
    ['로그아웃',()=>null,401],
    ['다른 세션',()=>({...admin,hash:'h2'}),401],
    ['권한 회수',()=>({...admin,user:{...r.f.admin,role:'member'}}),403],
    ['CSRF 교체',()=>({...admin,body:{csrfToken:'other'}}),403],
  ];
  let n=40;
  for(const [name,after,status] of cases){
    const id=uuid(++n);let revoked=false;
    r.state.plan=()=>revoked?after():admin;r.state.afterCommit=()=>{revoked=true;};r.state.discarded=[];
    await assert.rejects(r.upload(id),{status},name);
    assert.deepEqual(r.state.discarded,[true],`${name}: 커밋한 파일을 지운다`);
    assert.ok(!existsSync(join(r.mediaDir,`${id}.png`)),name);assert.ok(!existsSync(join(r.mediaDir,`${id}.upload`)),name);
    assert.equal(r.f.store.get('opsApprovalMedia',id),null,`${name}: 문서를 남기지 않는다`);
  }
  // 데모 요청은 다시 볼 때도 막는다
  r.state.plan=()=>admin;r.state.afterCommit=null;
  const demoId=uuid(60);r.state.nextId=demoId;
  await assert.rejects(r.routes({method:'POST',headers:{origin:r.origin,'x-csrf-token':'tok','content-type':'image/png','content-length':String(r.png.length),'x-synk-demo':'1'}},r.res(),{url:new URL(r.origin+'/api/ops-approvals/media')}),{status:403});
  // 그대로면 저장된다(전용 캐시 폴더)
  const ok=await r.upload(uuid(61));
  assert.equal(r.state.sent.at(-1)[0],200);assert.ok(existsSync(join(r.mediaDir,`${uuid(61)}.png`)));
  assert.equal(r.f.store.get('opsApprovalMedia',uuid(61)).diskName,`${uuid(61)}.png`);
  assert.ok(ok);
});

test('GB1: 시안 조회는 받아 놓기(비동기) 뒤 응답 머리를 쓰기 바로 전에 권한을 다시 봐, 그 사이 로그아웃 · 권한 회수면 200을 내보내지 않는다',async t=>{
  const r=routeFixture(t);
  const admin={hash:'h1',user:r.f.admin,body:{csrfToken:'tok'}};
  r.state.plan=()=>admin;
  await r.upload(uuid(70));
  const head=await r.read(uuid(70));
  assert.equal(head.written[0][0],200);assert.equal(head.written[0][1]['Content-Type'],'image/png');
  // 호출 1: 라우트 입구, 2: serveStudioMedia의 받아 놓기 전 확인, 3: 머리 쓰기 직전 확인
  for(const [name,late,status] of [['로그아웃',()=>null,401],['권한 회수',()=>({...admin,user:{...r.f.admin,role:'member'}}),403],['세션 교체',()=>({...admin,hash:'h9'}),401]]){
    r.state.plan=call=>call<=2?admin:late();
    const out=r.res();
    r.state.calls=0;
    await assert.rejects(r.routes({method:'GET',headers:{origin:r.origin}},out,{url:new URL(`${r.origin}/api/ops-approvals/media/${uuid(70)}`)}),{status},name);
    assert.deepEqual(out.written,[],`${name}: 200 머리를 쓰지 않는다`);
    assert.equal(r.state.calls,3,name);
    // 오류 응답이 나갈 수 있게 writeHead는 원래대로 돌아와 있다
    out.writeHead(status,{});assert.deepEqual(out.written,[[status,{}]]);
  }
});

test('GB3: 라우트 sync는 거래 커밋 뒤 정리한 시안 문서의 캐시 파일을 지우고, 응답에는 파일 이름을 싣지 않는다',async t=>{
  const r=routeFixture(t);
  r.state.plan=()=>({hash:'h1',user:r.f.admin,body:{csrfToken:'tok'}});
  const id=uuid(80),file=join(r.mediaDir,`${id}.png`);
  writeFileSync(file,'png');
  r.f.store.put('opsApprovalMedia',id,{id,diskName:`${id}.png`,mimeType:'image/png',byteSize:3,uploadedAt:r.f.iso(-20*DAY),uploadedBy:r.f.admin.id,referencedAt:null,orphanedAt:r.f.iso(-16*DAY),deletedAt:r.f.iso(-2*DAY)});
  r.state.input=snap(r.f,[]);r.state.calls=0;
  await r.routes({method:'POST',headers:{origin:r.origin,'x-csrf-token':'tok'}},r.res(),{url:new URL(r.origin+'/api/ops-approvals/sync')});
  const [status,data]=r.state.sent.at(-1);
  assert.equal(status,200);assert.equal(data.stored,true);
  assert.ok(!('purgedDiskNames' in data));
  assert.equal(r.f.store.get('opsApprovalMedia',id),null);
  assert.ok(!existsSync(file),'mediaCloud가 없어도 디스크에 남지 않는다');
});

test('GA10 · B2: 결재판은 40장 안에서 네 출처를 차례로 섞어 굶는 출처가 없고, source를 주면 그 출처만 40장까지 준다',()=>{
  const ops=Array.from({length:45},(_,i)=>({id:`auto-patch:p:${i}`,kind:'auto-patch',title:`패치 ${i}`,status:'pending',fingerprint:`fp-${i}`,createdAt:new Date(NOW+i*1000).toISOString(),meta:{},pendingDecision:null,pcReceived:false}));
  const tips=Array.from({length:3},(_,i)=>({row:10+i,postId:`p${i}`,stage:'시안 나옴',summary:`팁 ${i}`,sharedAt:`2026-11-1${i} 10:00`}));
  const service=createQuickDecisionsService({opsApprovals:{workspace:()=>({items:ops})},
    tipShares:{workspace:()=>({canDecide:true,rows:tips})},
    collected:{view:(user,section)=>({section,canDecide:true,rows:section==='opensource'?Array.from({length:12},(_,i)=>({id:`gh:${i}`,title:`도구 ${i}`})):[]})},
    rsiHealth:{view:()=>({canDecide:true,proposals:Array.from({length:2},(_,i)=>({id:`r${i}`,title:`제안 ${i}`}))})},clock:()=>NOW});
  const user={id:'a',role:'admin'},ctx={session:'s'};
  const all=service.workspace(user,ctx);
  assert.equal(all.items.length,40);
  assert.deepEqual(all.bySource,{opsApprovals:45,tipShares:3,collected:12,rsiHealth:2});
  assert.equal(all.totalRemaining,62);assert.equal(all.hasMore,true);
  const count=list=>list.reduce((out,card)=>({...out,[card.source]:(out[card.source]||0)+1}),{});
  assert.deepEqual(count(all.items),{opsApprovals:27,tipShares:3,collected:8,rsiHealth:2},'운영 승인 45건이 있어도 다른 출처가 모두 함께 실린다');
  assert.deepEqual(all.items.slice(0,4).map(card=>card.source),['opsApprovals','tipShares','collected','rsiHealth'],'차례로 한 장씩');
  assert.equal(all.items[0].id,'auto-patch:p:0','출처 안의 순서는 그대로');
  for(const [param,name,length] of [['ops-approvals','opsApprovals',40],['tip-shares','tipShares',3],['collected','collected',8],['rsi-health','rsiHealth',2]]){
    const only=service.workspace(user,ctx,{source:param});
    assert.equal(only.items.length,length,param);assert.ok(only.items.every(card=>card.source===name),param);
    assert.equal(only.totalRemaining,62);assert.deepEqual(only.bySource,all.bySource);
  }
  assert.equal(service.workspace(user,ctx,{source:''}).items.length,40);
  assert.throws(()=>service.workspace(user,ctx,{source:'everything'}),{status:400,code:'SYNK_QUICK_INVALID'});
});

test('B2 화면: 고른 출처 카드가 덜 들어왔고 서버에 더 있으면 ?source=로 한 번만 받아 합친다',async()=>{
  const ctx=quickDecisionsClient();
  const opsCards=Array.from({length:3},(_,i)=>qdCard(`ops:o${i}`,'opsApprovals'));
  ctx.__load(opsCards);
  Object.assign(ctx.__qd.state.data,{totalRemaining:45,hasMore:true,bySource:{opsApprovals:3,tipShares:0,collected:0,rsiHealth:42}});
  ctx.__getResponse=path=>({totalRemaining:45,hasMore:true,bySource:{opsApprovals:3,tipShares:0,collected:0,rsiHealth:42},
    items:[qdCard('rsi:r1','rsiHealth'),qdCard('rsi:r2','rsiHealth'),qdCard('ops:o0','opsApprovals')]});
  await ctx.qdFetchSource('rsi-health');
  assert.deepEqual([...ctx.__gets],['/api/ops-quick-decisions?source=rsi-health']);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.__qd.state.data.items.map(card=>card.key))),['ops:o0','ops:o1','ops:o2','rsi:r1','rsi:r2'],'겹친 카드 없이 합친다');
  await ctx.qdFetchSource('rsi-health');
  assert.equal(ctx.__gets.length,1,'출처마다 한 번만(무한 요청 방지)');
  // 이미 다 받은 출처나 서버에 더 없는 경우는 부르지 않는다
  await ctx.qdFetchSource('ops-approvals');await ctx.qdFetchSource('tip-shares');await ctx.qdFetchSource('all');
  assert.equal(ctx.__gets.length,1);
  const source=readFileSync(join(here,'public','quick-decisions.js'),'utf8');
  assert.match(source,/\/api\/ops-quick-decisions\?source=\$\{encodeURIComponent\(source\)\}/);
});

test('GB5 실제 회사 서버 HTTP: 실제 게시 성과와 링크를 넣으면 상위 25% 스캔이 publicationLearning을 거쳐 후보를 만든다',{timeout:120000},async()=>{
  const run=async function(){
    const {default:assert}=await import('node:assert/strict');
    const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join,dirname,resolve}=await import('node:path');
    const {createCompanyApp}=await import(process.argv[1]);
    const directory=await mkdtemp(join(tmpdir(),'synk-5pillars-hits-'));
    process.env.MESSENGER_DATA_DIR=join(directory,'host-messenger-must-stay-untouched');
    const HOUR=3600000,started=Date.now(),before=hours=>new Date(started-hours*HOUR).toISOString();
    const lookupPosts=new Map();let externalCalls=0;
    const deny=async()=>{externalCalls++;throw new Error('No external calls in this test');};
    const postPerformanceFetch=async input=>{
      const url=new URL(input);
      if(url.origin!=='https://www.googleapis.com'||url.pathname!=='/youtube/v3/videos'){externalCalls++;throw new Error('unexpected lookup');}
      const item=lookupPosts.get(url.searchParams.get('id'));
      return new Response(JSON.stringify({items:item?[item]:[]}),{status:200,headers:{'Content-Type':'application/json'}});
    };
    let app;
    try{
      app=createCompanyApp({dataDir:directory,messengerDataDir:join(directory,'messenger'),port:0,allowTestHost:true,schedule:false,webPushEnabled:false,aiMarketEnabled:false,
        synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null,collector:deny,contentFetch:deny,postPerformanceFetch});
      const address=await app.start(),base=`http://127.0.0.1:${address.port}`;
      const boss=app.store.createUser({name:'Synthetic boss',email:'p5h-boss@example.test',role:'admin'});
      const token=app.store.mint('session',boss.id,{csrfToken:'hits-test'},20);
      const channel={id:'hits-youtube',platform:'youtube',externalId:'UC'+'h'.repeat(22),displayName:'Synthetic hits channel',active:true,ownerIds:[boss.id]};
      app.store.put('channels',channel.id,channel);app.store.setSecret('channel:'+channel.id,{apiKey:'synthetic-hits-api-key'});
      const request=async(path,input)=>{
        const r=await fetch(base+path,{method:input===undefined?'GET':'POST',headers:{Cookie:'synk_company_session='+token,...(input===undefined?{}:{Origin:app.origin,'Content-Type':'application/json','X-CSRF-Token':'hits-test'})},...(input===undefined?{}:{body:JSON.stringify(input)})});
        const type=r.headers.get('content-type')||'';return {status:r.status,data:type.includes('json')?await r.json():await r.text()};
      };
      const post=async(id,hours,metrics)=>{
        const publishedAt=before(hours);
        lookupPosts.set(id,{id,snippet:{channelId:channel.externalId,publishedAt,title:'Synthetic '+id},contentDetails:{duration:'PT30S'}});
        const created=await request('/api/post-performance',{channelId:channel.id,url:'https://www.youtube.com/shorts/'+id,title:'Synthetic '+id,publishedAt,publicationFormat:'youtube-shorts'});
        assert.equal(created.status,201,JSON.stringify(created.data));
        const recorded=await request('/api/post-performance/'+created.data.entry.id+'/checkpoints/72',{metrics,measuredAt:new Date(Date.parse(publishedAt)+72*HOUR).toISOString(),note:'Synthetic historical observation; not real SNS data.'});
        assert.equal(recorded.status,200,JSON.stringify(recorded.data));
        return created.data.entry;
      };
      // 성과가 없으면 0건
      assert.deepEqual((await request('/api/ops-approvals/scan-hits',{})).data,{ok:true,created:0,pending:0});
      for(const [i,rate] of [40,50,60,70].entries())await post('hitsAAAA00'+i,240-i*24,{views:100+i*10,completionRatePct:rate});
      const target=await post('hitsAAAA009',96,{views:300,completionRatePct:95});
      const learning=await request('/api/publication-learning');
      const card=learning.data.cards.find(row=>row.entryId===target.id);
      assert.equal(card?.status,'ready',JSON.stringify(card));
      assert.ok(card.experiments.some(row=>row.id==='repeat-format'),JSON.stringify(card.experiments));
      const scan=await request('/api/ops-approvals/scan-hits',{});
      assert.equal(scan.status,200,JSON.stringify(scan.data));
      assert.ok(scan.data.created>=1,JSON.stringify(scan.data));
      const approvals=await request('/api/ops-approvals');
      const hit=approvals.data.items.find(item=>item.kind==='hit-followup'&&item.id===`hit:${target.id}`);
      assert.ok(hit,JSON.stringify(approvals.data.items.map(item=>item.id)));
      // 성과 기록은 YouTube 주소를 watch?v=로 맞추고, 운영 승인함 링크는 쿼리를 받지 않으므로 youtu.be 짧은 주소로 싣는다
      assert.equal(card.url,'https://www.youtube.com/watch?v=hitsAAAA009');
      assert.equal(hit.url,'https://youtu.be/hitsAAAA009');assert.equal(hit.status,'pending');
      assert.equal(approvals.data.hitFollowup.error,false);
      assert.equal((await request('/api/ops-approvals/scan-hits',{})).data.created,0,'두 번째 스캔은 새로 만들지 않는다');
      const deck=await request('/api/ops-quick-decisions?source=ops-approvals');
      assert.ok(deck.data.items.some(item=>item.id===hit.id),JSON.stringify(deck.data));
      const decided=await request('/api/ops-approvals/decide',{id:hit.id,fingerprint:hit.fingerprint,decision:'approve'});
      assert.equal(decided.status,200,JSON.stringify(decided.data));
      assert.equal(externalCalls,0);
      console.log('5pillars real hit scan verified');
    }finally{
      await app?.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));
      await rm(directory,{recursive:true,force:true});
    }
  };
  const result=await runServerScript(run);
  assert.match(result.stdout,/5pillars real hit scan verified/);
});
