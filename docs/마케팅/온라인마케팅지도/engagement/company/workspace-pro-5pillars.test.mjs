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
import {createHitFollowupService,HIT_FOLLOWUP_KIND,hitFollowupFingerprint,hitFollowupId} from './hit-followup.mjs';
import {createQuickDecisionsService} from './quick-decisions.mjs';
import {createOriginBoardService,normalizeOriginBoardSync} from './origin-board.mjs';
import {createOpsCockpitService,normalizeOpsCockpitSync,OPS_COCKPIT_ACTIONS,assertNoSecrets,opsCockpitSecretLike} from './ops-cockpit.mjs';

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
  // 이름표는 꼴만 본다(r4). 파일 이름 · 경로가 와도 판을 거절하지 않고 서버가 만든 중립 이름표로 바꾼다.
  for(const label of ['최종_포스터_v3.png','C:\\Users\\yuho\\시안']){
    const row=normalizeOpsApprovalSnapshot({version:1,generatedAt:new Date(NOW).toISOString(),channel:'workspace',items:[previewItem({meta:{media:[media(1,'image',{label})]}})]},{now:NOW});
    assert.equal(row.items[0].meta.media[0].label,'시안 1');
    assert.doesNotMatch(JSON.stringify(row),/최종_포스터|yuho/);
  }
  bad({media:[media(1,'image',{label:'시안\n1'})]});
  bad({media:[media(1,'image',{label:'가'.repeat(81)})]});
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

test('기능 1: 14일 동안 판이 가리키지 않은 시안은 deletedAt 표식만 찍혀 백업 목록에서 빠지고, 24시간 뒤 파일을 지운 다음 문서가 정리된다(GA5 · GA11)',async t=>{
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
  f.advance(DAY);
  const due=f.ops.sync(f.robot,snap(f,[keep]));
  assert.deepEqual(due.purgeMedia.map(e=>e.id),[uuid(2)],'표식 24시간 뒤 지울 대상으로 고른다');
  assert.ok(f.store.get('opsApprovalMedia',uuid(2)),'파일을 지우기 전에는 문서를 남긴다(GA11)');
  assert.deepEqual((await f.ops.purgeMedia(due.purgeMedia)).purged,[uuid(2)],'파일이 없으면(ENOENT) 지운 것으로 본다');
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
      assert.equal(onlyCollected.body.hasMore,false,'고른 출처를 다 받았으면 hasMore는 false(GB2)');
      // 오픈소스 적용 판단(take 객체)이 읽을 수 있는 요약으로 실린다(GB3)
      assert.deepEqual(onlyCollected.body.items.map(card=>card.summary),['검수 도구, 작게 시험, 반나절','검수 도구, 작게 시험, 반나절']);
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
      // 시안 한 장 카드는 「다시 요청」(decide.no)에 고칠 점(feedback)을 붙여 보낸다(GB5)
      for(const card of deck.body.items){
        const decision=card.id==='preview-approval:reels:2'?{...card.decide.no,feedback:'3초 자막이 너무 빨라요'}
          :card.multiChoice?card.choices[0].body:(card.source==='rsiHealth'||card.source==='collected')&&card.id.endsWith('beta')||card.id==='a1b2c3d4e5f60719'?card.decide.no:card.decide.ok;
        const r=await call(boss,card.decide.url,card.decide.method,decision);
        assert.equal(r.status,200,`${card.source} ${card.id}: ${JSON.stringify(r.body)}`);
      }
      const after=await call(boss,'/api/ops-quick-decisions');
      assert.equal(after.body.totalRemaining,0);assert.deepEqual(after.body.items,[]);
      // 결정은 각 정본 저장소에 남았다
      const approvals=await call(boss,'/api/ops-approvals');
      assert.deepEqual(approvals.body.items.filter(item=>item.pendingDecision).map(item=>[item.id,item.pendingDecision.decision,item.pendingDecision.choiceIndex]).sort(),
        [['auto-patch:origin-plan:1','approve',null],['preview-approval:poster:1','choose',1],['preview-approval:reels:2','reject',null]]);
      assert.equal(approvals.body.items.find(item=>item.id==='preview-approval:reels:2').pendingDecision.feedback,'3초 자막이 너무 빨라요');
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
    // 실제 수집 자료 서비스처럼 사람 세션(ctx.session)이 있어야 결정을 받는다(GB4, ctx 전달 회귀를 잡는다)
    collected:{view:(user,section,ctx)=>({section,canDecide:Boolean(ctx?.session),rows:section==='contest'?[{id:'c1',title:'공모',deadline:'2026-12-20'},{id:'c2',title:'지난',screen:{status:'expired'}}]:[]})},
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
  const anonymous=service.workspace({id:'a',role:'admin'});
  assert.equal(anonymous.bySource.tipShares,0);assert.equal(anonymous.bySource.collected,0,'수집 자료도 세션 없이는 결정 카드가 없다(GB4)');
  assert.ok(!anonymous.items.some(card=>card.source==='collected'||card.source==='tipShares'));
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
  assert.deepEqual([...ctx.__labels()],['승인','반려','나중에']);
  assert.deepEqual([...ctx.__qd.inner().matchAll(/data-qd-action="(?:approve|reject|snooze)"[^>]*data-v6key="([YNS])"/g)].map(m=>m[1]),['Y','N','S'],'글쇠는 단추 끝 칩으로 보인다(여섯째 판)');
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
  assert.throws(()=>f.origin.cancelCardAction(f.admin,{cardId:'261207-SHIFT-quote-calc',actionId:approved.actionId}),{status:409,code:'SYNK_ORIGIN_RECEIVED'});
  f.advance(1000);
  const done=originSync(f,[originCard({status:'기획됨'})],{actionResults:[{actionId:approved.actionId,status:'applied',resultNote:'설계를 승인해 기획됨으로 옮겼어요.'}]});
  assert.deepEqual(done.results,[{actionId:approved.actionId,accepted:true}]);
  assert.deepEqual(done.pendingCardActions,[]);
  const action=f.origin.workspace(f.admin).cardActions.find(a=>a.actionId===approved.actionId);
  assert.equal(action.appliedStatus,'applied');assert.equal(action.pending,false);
  assert.throws(()=>f.origin.workspace(f.member),{status:403});
});

test('기능 3 · 5 PC 정합: tools/lib의 실제 PC 판(오리진 카드 · 조종석 연료통과 서버)을 회사 서버가 그대로 받는다',async t=>{
  const origPath=join(repoRoot,'tools/lib/오리진워크스페이스동기.js');
  const cockPath=join(repoRoot,'tools/lib/워크스페이스조종석동기.js');
  const boardDir=join(repoRoot,'docs/오리진/판');
  const hasPcRepo=existsSync(origPath)&&existsSync(cockPath)&&existsSync(boardDir);
  const env={NODE_TEST_CONTEXT:'child'};
  const dir=mkdtempSync(join(tmpdir(),'synk-5pillars-pc-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const nowIso=new Date().toISOString();
  let pcBoard;
  if(hasPcRepo){
    const orig=require(origPath);
    pcBoard=orig.스냅샷짓기({env,boardDir,directivesFile:join(dir,'d.jsonl'),
      directiveUpdates:[{id:uuid(5),status:'planned',linkedCardId:null},{id:uuid(6),status:'cancelled'}],actionResults:[{actionId:uuid(7),status:'failed',resultNote:'x'}]}).snapshot;
  }else{
    // 격리 배포 후보 컨테이너에는 저장소 루트 tools/lib · docs/오리진/판이 없으므로 PC 동기화기와 동일한 계약 스냅샷으로 정합을 검증한다(실제 PC 모듈 종단 시험은 tests/워크스페이스5대동기.test.js).
    pcBoard={version:1,generatedAt:nowIso,
      cards:[originCard({id:'261207-SHIFT-quote-calc',status:'유호님께',ownerNote:'보일 것: 확인',priority:1}),originCard({id:'261207-SHIFT-null-state',status:null,priority:null})],
      directiveUpdates:[{id:uuid(5),status:'planned',linkedCardId:null}],actionResults:[{actionId:uuid(7),status:'failed',resultNote:'x'}]};
  }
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

  let pcCockpit,withError;
  if(hasPcRepo){
    const cock=require(cockPath);
    const boardFile=join(dir,'board.json');
    writeFileSync(boardFile,JSON.stringify({rows:[{service:'claude',live:{weekly:{usedPercent:30}}},{service:'gpt',state:'needs-login'}]}));
    const fuel=cock.연료통수집({env,boardFile,creditFn:()=>({임박:[{남은일:2}],나머지:[{남은일:9}],임박일수:10})});
    const servers=await cock.서버상태수집({env,probeAuto:async()=>({status:'running',summary:'켜져 있어요'}),probeWorker:async()=>({status:'idle',summary:'쉬는 중',busySlots:1,totalSlots:8})});
    pcCockpit=cock.스냅샷짓기({fuel,servers,commandUpdates:[{id:uuid(8),status:'done',resultSummary:'마쳤어요'}]}).snapshot;
    withError=cock.연료통수집({env,boardFile,creditFn:()=>{throw new Error('크레딧 파일을 읽지 못했어요');}});
  }else{
    const fuel={collectedAt:nowIso,providers:[
      {id:'claude',alias:'Claude',status:'ok',totalAccounts:1,activeAccounts:1,remainingPct:70,usedPct:30,note:''},
      {id:'gpt',alias:'GPT',status:'empty',totalAccounts:1,activeAccounts:0,remainingPct:0,usedPct:100,note:''},
      {id:'gemini',alias:'Gemini',status:'unknown',totalAccounts:0,activeAccounts:0,remainingPct:null,usedPct:null,note:''}],
      expiringCredits:[{alias:'무료 크레딧 #1',daysLeft:2,status:'danger'},{alias:'무료 크레딧 #2',daysLeft:9,status:'warn'}]};
    const servers=[
      {id:'synk-auto-1',label:'24시간 자동화 서버',status:'online',summary:'켜져 있어요',checkedAt:nowIso},
      {id:'synk-worker-1',label:'32코어 작업 서버',status:'idle',summary:'쉬는 중',busySlots:1,totalSlots:8,checkedAt:nowIso}];
    pcCockpit={version:1,generatedAt:nowIso,fuel,servers,commandUpdates:[{id:uuid(8),status:'done',resultSummary:'마쳤어요'}]};
    withError={...fuel,creditError:'크레딧 파일을 읽지 못했어요'};
  }
  const parsed=normalizeOpsCockpitSync(pcCockpit,{now:Date.now()+1000});
  assert.deepEqual(parsed.fuel.providers.map(p=>[p.id,p.alias,p.status,p.totalAccounts,p.activeAccounts]),[['claude','Claude','ok',1,1],['gpt','GPT','empty',1,0],['gemini','Gemini','unknown',0,0]]);
  assert.deepEqual(parsed.fuel.expiringCredits.map(c=>[c.alias,c.daysLeft,c.status]),[['무료 크레딧 #1',2,'danger'],['무료 크레딧 #2',9,'warn']]);
  assert.ok(parsed.fuel.collectedAt);
  assert.deepEqual(parsed.servers.map(s=>[s.id,s.state,s.message,s.slotsBusy,s.slotsTotal]),[['synk-auto-1','online','켜져 있어요',null,null],['synk-worker-1','idle','쉬는 중',1,8]]);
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
  // a는 받아 간 뒤 10분 회신이 없어 시간 초과, b는 실행 중이라 시계만으로는 닫지 않는다(r5)
  assert.equal(read.find(x=>x.id===a.id).status,'timed_out');assert.equal(read.find(x=>x.id===b.id).status,'running');
  assert.equal(f.cockpit.requestCommand(f.admin,{action:'worker-wake'}).command.status,'queued','시간 초과 뒤 새 복구 명령');
  f.advance(2*3600000);
  assert.equal(f.cockpit.workspace(f.admin).commands.find(x=>x.id===d.id).status,'expired');
  assert.equal(f.cockpit.requestCommand(f.admin,{action:'auto-check-health'}).command.status,'queued');
  assert.equal(f.store.get('opsCockpitCommands',d.id).status,'expired','쓰기 경로가 만료를 확정');
  assert.equal(f.store.get('opsCockpitCommands',b.id).status,'running','PC의 종료 확인이나 유휴 동기화 없이는 running을 닫지 않는다(r5)');
  // 시간 초과로 닫힌 뒤 늦게 온 회신은 덮어쓰지 않는다(GA5, 그 사이 같은 복구 명령이 새로 나갔다)
  f.advance(1000);
  const late=cockpitSync(f,{pullCommands:false,commandUpdates:[{id:a.id,status:'done',resultSummary:'켰어요'}]});
  assert.deepEqual(late.updated,[{id:a.id,accepted:false}]);
  assert.equal(f.cockpit.workspace(f.admin).commands.find(x=>x.id===a.id).status,'timed_out');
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
      const cssUrl=page.match(/<link rel="stylesheet" href="(\/ws-bundle\.css\?v=[A-Za-z0-9_-]{43})">/)?.[1];
      const jsUrl=page.match(/<script src="(\/ws-bundle\.js\?v=[A-Za-z0-9_-]{43})"><\/script>/)?.[1];
      assert.ok(cssUrl&&jsUrl,'GET / serves both workspace bundles');
      const [cssBundle,jsBundle]=await Promise.all([fetch(base+cssUrl).then(r=>r.text()),fetch(base+jsUrl).then(r=>r.text())]);
      for(const name of ['quick-decisions','origin-command','ops-cockpit']){
        assert.ok(cssBundle.includes(`/* /${name}.css */`),name+' css bundled');
        assert.ok(jsBundle.includes(`/* /${name}.js */`),name+' js bundled');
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
    'quick-decisions.js':['오늘 1분 결재판','결재가 필요한 안건만 모았습니다.','오늘 결재할 안건을 모두 마쳤습니다.','data-v6key="S" aria-keyshortcuts="S" data-kbd="S"','원본 화면 열기'],
    // 명령창 줄 그림은 제목 글자가 아니라 탭, 종류, 할 일 이름으로 고른다(카본 C1): 메뉴는 사이드바와 같은 그림
    'workspace-command.js':['wscmdGlyph(WSCMD_TAB_GLYPHS[m.id])','wscmdGlyph(WSCMD_KIND_GLYPHS[k])','wscmdGlyph(a.glyph || WSCMD_ACTION_GLYPHS[a.id])',"'ops-health': 'health'","lectures: 'lecture'"],
    'origin-command.js':['오리진에 바로 지시하기','예: ACADEMY 강의 페이지에 1분 견적 계산기 추가 검토해 줘','오리진에 등록','모바일과 웹에서 보낸 지시와 오리진 기획, 구현, 검수 진행 상황을 한눈에 봐요.','설계 승인, 구현 진행','수정 의견 남기기'],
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
  // 유니코드 · 16진 이스케이프로 쓴 가운뎃점 · 줄표도 풀어서 본다(GB7). 이스케이프한 역빗금(\\u00B7)은 글자로 풀지 않는다.
  assert.deepEqual(uiStringLiterals("const a = '\\u00B7'; const b = \"\\u2014\"; const c = `\\xB7`; const d = '\\u{B7}'; const e = '\\\\u00B7';"),['·','—','·','·','\\\\u00B7']);
  for(const literal of uiStringLiterals("const x = '\\u00b7 \\u{2014}';"))assert.match(literal,/[·—]/);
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
  // JS 이스케이프(\u00B7, \u{B7}, \xB7)는 실제 글자로 풀어 돌려준다(GB7). 그래야 이스케이프로 쓴 가운뎃점 · 줄표도 검사에 걸린다.
  return out.map(decodeJsEscapes);
}
function decodeJsEscapes(text){
  return text.replace(/\\(?:u\{([0-9a-fA-F]{1,6})\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|([\s\S]))/g,(all,brace,four,two,other)=>{
    const hex=brace||four||two;
    if(hex){const code=parseInt(hex,16);return code<=0x10ffff?String.fromCodePoint(code):all;}
    return all;
  });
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
  ctx.__keydown=event=>{for(const fn of listeners.keydown||[])fn(event);};ctx.__listeners=listeners;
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
  // 승인을 반영한 PC는 카드를 「기획됨」으로 옮긴 판과 함께 결과를 보낸다
  const ok=originSync(f,[originCard({status:'기획됨'})],{actionResults:[{actionId:action.actionId,status:'applied'}]});
  assert.deepEqual(ok.results,[{actionId:action.actionId,accepted:true}]);
  f.advance(1000);
  assert.deepEqual(originSync(f,[originCard({status:'기획됨'})],{actionResults:[{actionId:action.actionId,status:'failed'}]}).results,[{actionId:action.actionId,accepted:false}]);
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
  // PC가 이미 받아 간 결정은 지우지 않고 서버가 stale_fingerprint로 닫아(r4) 새 설계의 결재를 막지 않는다
  const sent=f.origin.decideCard(f.admin,{cardId:originCard().id,designFingerprint:'ffff00001111',decision:'approve'}).action;
  f.advance(1000);assert.deepEqual(originSync(f,[originCard({designFingerprint:'ffff00001111'})]).pendingCardActions.map(a=>a.actionId),[sent.actionId]);
  f.advance(1000);originSync(f,[originCard({designFingerprint:'9999aaaabbbb'})],{pullPending:false});
  const closed=f.store.get('originCardActions',originCard().id);
  assert.equal(closed.actionId,sent.actionId,'받아 간 결정은 지우지 않는다');
  assert.equal(closed.appliedStatus,'stale_fingerprint','서버가 낡은 결정으로 닫는다');assert.equal(closed.closedBy,'server');
  const view=f.origin.workspace(f.admin);
  const card=view.cards.find(c=>c.id===originCard().id);
  assert.equal(card.action.appliedStatus,'stale_fingerprint');assert.equal(card.action.pending,false);assert.equal('closedBy' in card.action,false);
  assert.deepEqual(card.decisions,['approve','hold','revise']);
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
  const line=source.split(/\r?\n/).find(row=>row.startsWith('const CONTROL='));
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
    // 중앙값만 바뀌고 변화율 · 저장 지표 · 나머지는 그대로(GB6)
    medianOnly:hitCard('e5',{facts:hitCard('e5').facts.map(fact=>fact.id==='views'?{...fact,comparison:{...fact.comparison,median:401}}:fact)}),
  };
  const seen=new Set([base]);
  for(const [name,card] of Object.entries(variants)){const fp=fpOf(card);assert.ok(!seen.has(fp),name);seen.add(fp);}
  // 함수 자체도 후속 기획안(followup)을 지문에 담는다
  const metrics=[{id:'views',value:1,median:1,deltaPercent:0}];
  assert.notEqual(hitFollowupFingerprint('e',null,metrics),hitFollowupFingerprint('e',null,[{...metrics[0],median:2}]),'중앙값 하나만 달라도 지문이 바뀐다(GB6)');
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
  assert.ok(!Object.keys(purged).includes('purgedDiskNames')&&!Object.keys(purged).includes('purgeMedia'),'응답 JSON에는 싣지 않는다');
  assert.doesNotMatch(JSON.stringify(purged),/\.png/);
  assert.ok(f.store.get('opsApprovalMedia',uuid(1)),'파일을 지우기 전에는 문서를 남긴다(GA11)');
  assert.ok(existsSync(join(mediaDir,`${uuid(1)}.png`)),'파일은 거래 뒤에 지운다');
  assert.deepEqual(await ops.purgeMedia(purged.purgeMedia),{removed:2,failed:0,purged:[uuid(1),uuid(2)].sort()});
  assert.equal(f.store.get('opsApprovalMedia',uuid(1)),null);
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
  assert.deepEqual(count(all.items),{opsApprovals:23,tipShares:3,collected:12,rsiHealth:2},'운영 승인 45건이 있어도 다른 출처가 모두 함께 실린다(수집 자료 9~12번째 카드도, B1)');
  assert.deepEqual(all.items.slice(0,4).map(card=>card.source),['opsApprovals','tipShares','collected','rsiHealth'],'차례로 한 장씩');
  assert.equal(all.items[0].id,'auto-patch:p:0','출처 안의 순서는 그대로');
  for(const [param,name,length,more] of [['ops-approvals','opsApprovals',40,true],['tip-shares','tipShares',3,false],['collected','collected',12,false],['rsi-health','rsiHealth',2,false]]){
    const only=service.workspace(user,ctx,{source:param});
    assert.equal(only.items.length,length,param);assert.ok(only.items.every(card=>card.source===name),param);
    assert.equal(only.hasMore,more,`${param}: hasMore는 고른 출처 기준(GB2)`);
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

// ── 2차 교차 검수 ws-5pillars-server-r2-20261207 회귀(GPT GA1~GA12 · GB1~GB7, 카본 A1~A3 · B1~B2) ──

test('r2 GA1: 이미 내려보낸 결정도 지금 카드의 단계 · 지문에 맞을 때만 다시 내려보낸다',t=>{
  const f=fixture(t);
  const other=originCard({id:'261207-LAB-hold',status:'설계중',designFingerprint:'0123456789ab'});
  originSync(f,[originCard(),other]);
  const approve=f.origin.decideCard(f.admin,{cardId:originCard().id,designFingerprint:'abcdef123456',decision:'approve'}).action;
  const hold=f.origin.decideCard(f.admin,{cardId:other.id,designFingerprint:'0123456789ab',decision:'hold',note:'다음 주'}).action;
  f.advance(1000);
  const first=originSync(f,[originCard(),other]);
  assert.deepEqual(first.pendingCardActions.map(a=>a.actionId).sort(),[approve.actionId,hold.actionId].sort());
  // 응답이 사라진 사이 카드가 「설계중」으로 돌아오고, 다른 카드는 설계가 바뀌었다
  f.advance(1000);
  const second=originSync(f,[originCard({status:'설계중'}),{...other,designFingerprint:'fedcba987654'}]);
  assert.deepEqual(second.pendingCardActions,[],'설계중 카드에 approve를, 지문이 바뀐 카드에 hold를 다시 싣지 않는다');
  // 살아 있지 않게 된 기전달 결정은 서버가 곧바로 stale_fingerprint로 닫아 교착이 없다(r4)
  for(const id of [originCard().id,other.id]){const doc=f.store.get('originCardActions',id);assert.equal(doc.appliedStatus,'stale_fingerprint');assert.equal(doc.closedBy,'server');}
  assert.deepEqual(f.origin.workspace(f.admin).cards.find(c=>c.id===originCard().id).decisions,['hold','revise']);
  // 같은 단계 · 같은 지문으로 돌아와도 옛 결정은 되살아나지 않고 새 결정을 남길 수 있다(r4)
  f.advance(1000);
  assert.deepEqual(originSync(f,[originCard(),other]).pendingCardActions,[]);
  const again=f.origin.decideCard(f.admin,{cardId:originCard().id,designFingerprint:'abcdef123456',decision:'approve'}).action;
  assert.notEqual(again.actionId,approve.actionId);
  f.advance(1000);
  assert.deepEqual(originSync(f,[originCard(),other]).pendingCardActions.map(a=>a.actionId),[again.actionId]);
});

test('r2 GA2: 한 번도 내려보내지 않은 지시의 ACK와 결정의 결과는 받지 않는다',t=>{
  const f=fixture(t);
  originSync(f,[originCard()]);
  const d=f.origin.createDirective(f.admin,{dept:'LAB',title:'미전달 지시'}).directive;
  const action=f.origin.decideCard(f.admin,{cardId:originCard().id,designFingerprint:'abcdef123456',decision:'approve'}).action;
  f.advance(1000);
  const early=originSync(f,[originCard()],{pullPending:false,ackDirectiveIds:[d.id],actionResults:[{actionId:action.actionId,status:'applied'}]});
  assert.deepEqual(early.acked,[]);assert.deepEqual(early.results,[{actionId:action.actionId,accepted:false}]);
  const doc=f.store.get('originDirectives',d.id);
  assert.equal(doc.status,'queued');assert.equal(doc.syncedAt,null);assert.equal(doc.dispatchedAt,null);
  assert.equal(f.store.get('originCardActions',originCard().id).appliedStatus,null);
  assert.equal(f.origin.workspace(f.admin).directives.find(x=>x.id===d.id).canCancel,true,'아직 PC가 받지 않아 취소할 수 있다');
  // 내려보낸 뒤에는 정상으로 받는다
  f.advance(1000);
  const pulled=originSync(f,[originCard()]);
  assert.deepEqual(pulled.pendingDirectives.map(x=>x.id),[d.id]);assert.deepEqual(pulled.pendingCardActions.map(x=>x.actionId),[action.actionId]);
  f.advance(1000);
  const acked=originSync(f,[originCard()],{ackDirectiveIds:[d.id],actionResults:[{actionId:action.actionId,status:'applied'}]});
  assert.deepEqual(acked.acked,[d.id]);assert.deepEqual(acked.results,[{actionId:action.actionId,accepted:true}]);
  assert.equal(f.store.get('originDirectives',d.id).status,'synced');
});

test('r2 GA3: ACK 없이 온 진행 갱신은 syncedAt을 채우거나 queued 밖으로 옮기지 않아 지시를 계속 내려보낸다',t=>{
  const f=fixture(t);
  const d=f.origin.createDirective(f.admin,{dept:'SHIFT',title:'견적 계산기'}).directive;
  f.advance(1000);
  assert.deepEqual(originSync(f,[]).pendingDirectives.map(x=>x.id),[d.id]);
  f.advance(1000);
  const noAck=originSync(f,[],{directiveUpdates:[{id:d.id,status:'building',linkedCardId:'261207-SHIFT-quote-calc'}]});
  assert.deepEqual(noAck.updated,[]);
  assert.deepEqual(noAck.pendingDirectives.map(x=>x.id),[d.id],'ACK 전이라 다시 내려보낸다');
  const still=f.store.get('originDirectives',d.id);
  assert.equal(still.status,'queued');assert.equal(still.syncedAt,null);assert.equal(still.linkedCardId,'');
  // 같은 요청에서 ACK가 먼저 처리되면 진행 갱신도 반영된다
  f.advance(1000);
  const both=originSync(f,[],{ackDirectiveIds:[d.id],directiveUpdates:[{id:d.id,status:'building',linkedCardId:'261207-SHIFT-quote-calc'}]});
  assert.deepEqual(both.acked,[d.id]);assert.deepEqual(both.updated,[d.id]);assert.deepEqual(both.pendingDirectives,[]);
  const doc=f.store.get('originDirectives',d.id);
  assert.equal(doc.status,'building');assert.ok(doc.syncedAt);assert.equal(doc.linkedCardId,'261207-SHIFT-quote-calc');
});

test('r2 GA4: 카드 결정 되돌리기는 actionId가 꼭 있어야 하고, 다른 관리자가 새로 남긴 결정은 지우지 않는다',t=>{
  const f=fixture(t);
  originSync(f,[originCard()]);
  const first=f.origin.decideCard(f.admin,{cardId:originCard().id,designFingerprint:'abcdef123456',decision:'hold',note:'잠깐'}).action;
  assert.throws(()=>f.origin.cancelCardAction(f.admin,{cardId:originCard().id}),{status:400,code:'SYNK_ORIGIN_INVALID'});
  assert.throws(()=>f.origin.cancelCardAction(f.admin,{cardId:originCard().id,actionId:'not-a-uuid'}),{status:400});
  assert.equal(f.origin.cancelCardAction(f.admin,{cardId:originCard().id,actionId:first.actionId}).cancelled,true);
  const second=f.origin.decideCard(f.robot,{cardId:originCard().id,designFingerprint:'abcdef123456',decision:'approve'}).action;
  // 첫 결정을 본 낡은 화면이 다시 되돌리기를 눌러도 새 결정은 남는다
  assert.throws(()=>f.origin.cancelCardAction(f.admin,{cardId:originCard().id,actionId:first.actionId}),{status:404});
  assert.equal(f.store.get('originCardActions',originCard().id).actionId,second.actionId);
});

test('r2 GA10: 설계 지문이 비어 있는 카드는 결재 단추도, 결재 대기 집계도 주지 않는다',t=>{
  const f=fixture(t);
  originSync(f,[originCard({designFingerprint:null}),originCard({id:'261207-LAB-draft',status:'설계중',designFingerprint:''}),originCard({id:'261207-LAB-ok'})]);
  const board=f.origin.workspace(f.admin);
  assert.deepEqual(board.cards.map(c=>[c.id,c.decisions]),[['261207-SHIFT-quote-calc',[]],['261207-LAB-draft',[]],['261207-LAB-ok',['approve','hold','revise']]]);
  assert.equal(board.counts.waitingUndecided,1);assert.equal(board.counts.waiting,2,'단계 집계는 그대로');
  assert.equal(f.origin.badgeCount(f.admin).pending,1);
  assert.throws(()=>f.origin.decideCard(f.admin,{cardId:'261207-SHIFT-quote-calc',designFingerprint:'abcdef123456',decision:'approve'}),{status:409});
});

test('r2 GA5: 시간 초과 · 취소 · 완료로 닫힌 명령에 늦게 온 running · done · failed는 덮어쓰지 않는다(DB 확정 전이어도)',t=>{
  const f=fixture(t);
  const a=f.cockpit.requestCommand(f.admin,{action:'worker-wake'}).command;
  const b=f.cockpit.requestCommand(f.admin,{action:'refresh-fuel'}).command;
  f.advance(1000);cockpitSync(f);
  // b는 끝났다고 알렸다
  f.advance(1000);
  assert.deepEqual(cockpitSync(f,{pullCommands:false,commandUpdates:[{id:b.id,status:'done',resultSummary:'새로 읽었어요.'}]}).updated,[{id:b.id,accepted:true}]);
  // a는 10분이 지나 읽기에서는 timed_out인데 DB는 아직 queued다
  f.advance(10*60000);
  assert.equal(f.store.get('opsCockpitCommands',a.id).status,'queued');
  assert.equal(f.cockpit.workspace(f.admin).commands.find(x=>x.id===a.id).status,'timed_out');
  const late=cockpitSync(f,{pullCommands:false,commandUpdates:[{id:a.id,status:'running'},{id:b.id,status:'failed',errorSummary:'뒤늦은 실패'}]});
  assert.deepEqual(late.updated,[{id:a.id,accepted:false},{id:b.id,accepted:false}]);
  assert.equal(f.store.get('opsCockpitCommands',a.id).status,'timed_out','늦은 running이 되살리지 않는다');
  assert.equal(f.store.get('opsCockpitCommands',b.id).status,'done');assert.equal(f.store.get('opsCockpitCommands',b.id).errorSummary,'');
  // 같은 복구 명령을 새로 보낸 뒤 옛 명령의 늦은 완료가 와도 둘 다 엉키지 않는다
  const again=f.cockpit.requestCommand(f.admin,{action:'worker-wake'}).command;
  f.advance(1000);cockpitSync(f);
  f.advance(1000);
  assert.deepEqual(cockpitSync(f,{pullCommands:false,commandUpdates:[{id:a.id,status:'done',resultSummary:'켰어요'}]}).updated,[{id:a.id,accepted:false}]);
  assert.equal(f.store.get('opsCockpitCommands',a.id).status,'timed_out');
  assert.equal(f.store.get('opsCockpitCommands',again.id).status,'queued');
  assert.throws(()=>f.cockpit.requestCommand(f.admin,{action:'worker-wake'}),{status:409,code:'SYNK_COCKPIT_DUPLICATE'},'새 명령이 살아 있는 동안 같은 명령은 막힌다');
  // 실행 중 보고가 반복돼도 상태는 running 하나로 남는다
  f.advance(1000);
  assert.deepEqual(cockpitSync(f,{pullCommands:false,commandUpdates:[{id:again.id,status:'running'}]}).updated,[{id:again.id,accepted:true}]);
  const started=f.store.get('opsCockpitCommands',again.id).startedAt;
  f.advance(1000);
  assert.deepEqual(cockpitSync(f,{pullCommands:false,commandUpdates:[{id:again.id,status:'running'}]}).updated,[{id:again.id,accepted:true}]);
  assert.equal(f.store.get('opsCockpitCommands',again.id).startedAt,started);
  // 취소된 명령은 받지 않는다(받아 간 적도 없다)
  const c=f.cockpit.requestCommand(f.admin,{action:'auto-check-health'}).command;
  f.cockpit.cancelCommand(f.admin,{id:c.id});
  f.advance(1000);
  assert.deepEqual(cockpitSync(f,{pullCommands:false,commandUpdates:[{id:c.id,status:'done'}]}).updated,[{id:c.id,accepted:false}]);
  assert.equal(f.store.get('opsCockpitCommands',c.id).status,'cancelled');
});

test('r2 GA8: 유닉스 절대 경로(/mnt · /opt · /var · /tmp · /etc 등)는 400으로 막고, 주소 · 화면 경로 · 나눗셈 · 한글 문장은 받는다',t=>{
  const f=fixture(t);
  const blocked=['/mnt/shared/홍길동/계약서.pdf','/opt/synk/keys.json 못 읽음','경로 /var/log/syslog 확인','cfg=/etc/passwd','(/tmp/a.txt)','"/srv/data/x"','/Users/yuho/Desktop','/home/runner/work','/root/.ssh/id_rsa','/media/usb/백업','경로:/run/user/1000/x','저장 위치 /Volumes/백업/a'];
  for(const value of blocked)assert.throws(()=>assertNoSecrets({note:value}),{status:400,code:'SYNK_COCKPIT_SECRET_BLOCKED'},value);
  const allowed=['https://example.com/opt/x/y','http://host.test/var/tmp/z','/api/ops-cockpit','2 / 8','슬롯 2/8 사용 중','정상 동작 중이에요.','a/var/b','타이머 3개 중 1개 멈춤 (collect.timer)'];
  for(const value of allowed)assert.doesNotThrow(()=>assertNoSecrets({note:value}),value);
  f.advance(1000);
  assert.throws(()=>cockpitSync(f,{servers:[{id:'synk-auto-1',status:'running',summary:'/mnt/shared/홍길동/계약서.pdf 백업 중'}]}),{status:400,code:'SYNK_COCKPIT_SECRET_BLOCKED'});
  assert.equal(f.cockpit.workspace(f.admin).hasSnapshot,false,'막힌 판은 저장하지 않는다');
});

test('r2 GA9 · A2: 화면의 크레딧 남은 날(fuel.expiringCredits[].daysLeft)은 경보와 같은 조회 시각 기준으로 다시 계산한다',t=>{
  const f=fixture(t);
  cockpitSync(f,{fuel:{providers:[],expiringCredits:[
    {alias:'닷새 남음',expiresAt:new Date(f.now()+5*DAY+60000).toISOString(),daysLeft:9,status:'warn'},
    {alias:'날짜 없음',daysLeft:7,status:'ok'}]}});
  const days=()=>f.cockpit.workspace(f.admin).fuel.expiringCredits.map(c=>[c.alias,c.daysLeft]);
  assert.deepEqual(days(),[['닷새 남음',5],['날짜 없음',7]]);
  assert.equal(f.cockpit.workspace(f.admin).alerts.credits,0);
  f.advance(3*DAY);
  assert.deepEqual(days(),[['닷새 남음',2],['날짜 없음',7]],'올린 뒤 시간이 지나도 화면 숫자가 경보와 맞는다');
  assert.equal(f.cockpit.workspace(f.admin).alerts.credits,1);
  assert.equal(f.store.get('opsCockpitSnapshot','latest').fuel.expiringCredits[0].daysLeft,9,'저장본은 바꾸지 않는다(읽기 전용)');
});

test('r2 A3: 아직 확정 전인 시간 초과 · 만료 명령도 화면에는 종료 시각과 사유를 채워 보이고, 확정 뒤에도 같은 값이다',t=>{
  const f=fixture(t);
  const a=f.cockpit.requestCommand(f.admin,{action:'worker-wake'}).command;
  f.advance(1000);
  const dispatchedAt=cockpitSync(f).pendingCommands[0].dispatchedAt;
  const d=f.cockpit.requestCommand(f.admin,{action:'auto-check-health'}).command;
  f.cockpit.cancelCommand(f.admin,{id:d.id});
  const e=f.store.get('opsCockpitCommands',d.id);assert.equal(e.status,'cancelled');
  f.advance(10*60000+5000);
  const view=f.cockpit.workspace(f.admin).commands.find(x=>x.id===a.id);
  assert.equal(view.status,'timed_out');
  assert.equal(view.finishedAt,new Date(Date.parse(dispatchedAt)+10*60000).toISOString());
  assert.match(view.errorSummary,/10분 안에 결과를 알리지 않아/);
  assert.equal(f.store.get('opsCockpitCommands',a.id).finishedAt,null,'읽기는 쓰지 않는다');
  // 받아 가지 않은 명령의 만료
  const q=f.cockpit.requestCommand(f.admin,{action:'refresh-fuel'}).command;
  f.advance(2*3600000);
  const expired=f.cockpit.workspace(f.admin).commands.find(x=>x.id===q.id);
  assert.equal(expired.status,'expired');assert.match(expired.errorSummary,/2시간 안에 명령을 받아 가지 않아/);
  assert.equal(expired.finishedAt,new Date(Date.parse(q.requestedAt)+2*3600000).toISOString());
  // 쓰기 경로가 확정해도 화면 값은 같다
  f.cockpit.requestCommand(f.admin,{action:'auto-run-collect'});
  const stored=f.store.get('opsCockpitCommands',a.id);
  assert.equal(stored.status,'timed_out');assert.equal(stored.finishedAt,view.finishedAt);assert.equal(stored.errorSummary,view.errorSummary);
  assert.equal(f.store.get('opsCockpitCommands',q.id).finishedAt,expired.finishedAt);
});

test('r2 GA6 · A1: PC에 한 번도 내려보내지 않은 상위 25% 결정은 ackIds · invalidAckIds로 닫지 않고, 빈 목록 인자도 오류 없이 넘긴다',t=>{
  const f=fixture(t,{cards:[hitCard('g1'),hitCard('g2')]});
  const items=f.ops.workspace(f.admin).items,byId=id=>items.find(i=>i.id===id);
  const one=f.ops.decide(f.admin,{id:'hit:g1',fingerprint:byId('hit:g1').fingerprint,decision:'approve'}).decision;
  const two=f.ops.decide(f.admin,{id:'hit:g2',fingerprint:byId('hit:g2').fingerprint,decision:'reject'}).decision;
  // ACK 확인 전용 요청(받아 가지 않음)에 미리 ACK · 무효가 와도 닫지 않는다
  f.advance(1000);f.ops.sync(f.robot,snap(f,[],{pullDecisions:false,ackIds:[one.decisionId],invalidAckIds:[two.decisionId]}));
  const doc1=f.store.get(HIT_FOLLOWUP_KIND,'hit:g1'),doc2=f.store.get(HIT_FOLLOWUP_KIND,'hit:g2');
  assert.equal(doc1.status,'pending');assert.equal(doc1.decision.decisionId,one.decisionId);assert.equal(doc1.decision.dispatchedAt,null);
  assert.equal(doc2.decision.decisionId,two.decisionId,'무효 회신도 미전달 결정을 지우지 않는다');
  // 직접 불러도 같다(null · undefined 목록은 빈 목록)
  assert.deepEqual(f.hitFollowup.applyAck(f.admin,null,[two.decisionId]),{ok:true,acked:[],invalidated:[]});
  assert.deepEqual(f.hitFollowup.applyAck(f.admin,[one.decisionId],undefined),{ok:true,acked:[],invalidated:[]});
  // 내려보낸 뒤에는 닫는다
  f.advance(1000);
  assert.deepEqual(f.ops.sync(f.robot,snap(f,[])).pendingDecisions.filter(d=>d.kind==='hit-followup').map(d=>d.decisionId).sort(),[one.decisionId,two.decisionId].sort());
  const invalid=f.hitFollowup.applyAck(f.admin,null,[two.decisionId]);
  assert.deepEqual(invalid.invalidated.map(x=>x.decisionId),[two.decisionId],'null ackIds여도 TypeError 없이 무효를 처리한다');
  f.advance(1000);f.ops.sync(f.robot,snap(f,[],{ackIds:[one.decisionId]}));
  assert.equal(f.store.get(HIT_FOLLOWUP_KIND,'hit:g1').status,'done');
});

test('r2 GA12: 원문 entryId가 해시 꼴(h-…)이면 해시 경로로 보내 원문 ID와 해시 ID가 겹치지 않는다',()=>{
  const hashLike='h-'+'a'.repeat(40);
  assert.equal(hitFollowupId('e1'),'hit:e1');
  const id=hitFollowupId(hashLike);
  assert.notEqual(id,`hit:${hashLike}`);assert.match(id,/^hit:h-[0-9a-f]{40}$/);
  assert.equal(hitFollowupId(hashLike),id,'결정적');
  // 해시로 간 다른 원문이 우연히 같은 꼴의 원문 ID를 빼앗지 않는다
  const viaHash=hitFollowupId('긴 한글 ID 원문');
  assert.match(viaHash,/^hit:h-/);
  assert.notEqual(hitFollowupId(viaHash.slice(4)),viaHash);
  assert.notEqual(hitFollowupId('H-'+'b'.repeat(40)),'hit:H-'+'b'.repeat(40));
});

test('r2 GA7 · r4 GA2 · GA8: 미디어 이름표는 꼴만 보고 늘 서버가 만든 「시안 N」으로 저장 · 응답한다(파일 이름 · 인명 원문은 어디에도 없다)',t=>{
  const check=label=>normalizeOpsApprovalSnapshot({version:1,generatedAt:new Date(NOW).toISOString(),channel:'workspace',items:[previewItem({meta:{media:[media(1,'image',{label})]}})]},{now:NOW});
  const labels=['홍길동-시안.png (원본)','홍길동-시안.png(원본)','홍길동-시안.png_원본','홍길동-시안','C:\\Users\\홍길동\\a.png','시안 v1.20 (B안)','12.07 시안','컷 3.50'];
  for(const label of labels)assert.equal(check(label).items[0].meta.media[0].label,'시안 1',label);
  // 꼴이 틀린 값(문자열 아님 · 80자 초과 · 줄바꿈 · 탭 · 제어 문자)만 400이다
  for(const label of [12,'가'.repeat(81),'시안\n1','시안\t1','시안\u202e1'])
    assert.throws(()=>check(label),{status:400,code:'SYNK_OPS_INVALID'},String(label));
  // 이름표가 없어도 서버가 중립 이름표를 붙인다
  assert.equal(check(undefined).items[0].meta.media[0].label,'시안 1');
  // 서비스 저장 · 화면 응답에도 원문 없이 「시안 1」 「시안 2」만 남고 판 전체가 200으로 저장된다
  const f=fixture(t);
  for(let k=0;k<labels.length;k+=2){
    f.advance(1000);
    const item=previewItem({meta:{media:[media(1,'image',{label:labels[k]}),media(2,'video',{label:labels[k+1]})],choices:[{index:1,name:'A안',mediaId:uuid(1)},{index:2,name:'B안',mediaId:uuid(2)}]}});
    assert.equal(f.ops.sync(f.robot,snap(f,[item])).ok,true,labels[k]);
    const stored=JSON.stringify(f.store.all('opsApprovals'));
    const shown=f.ops.workspace(f.admin).items.find(row=>row.id===item.id);
    assert.deepEqual(shown.meta.media.map(m=>m.label),['시안 1','시안 2']);
    for(const raw of [labels[k],labels[k+1]]){
      assert.ok(!stored.includes(raw)&&!stored.includes(JSON.stringify(raw).slice(1,-1)),raw);
      assert.ok(!JSON.stringify(shown).includes(JSON.stringify(raw).slice(1,-1)),raw);
    }
    assert.doesNotMatch(stored+JSON.stringify(shown),/홍길동/);
  }
});

test('r2 GA11: 캐시 파일 삭제가 잠깐 실패하면 시안 문서를 남겨 다음 sync에서 다시 지운다(서비스 직접 · 라우트 모두)',async t=>{
  const r=routeFixture(t);
  const id=uuid(90),file=join(r.mediaDir,`${id}.png`);
  writeFileSync(file,'png');
  r.f.store.put('opsApprovalMedia',id,{id,diskName:`${id}.png`,mimeType:'image/png',byteSize:3,uploadedAt:r.f.iso(-20*DAY),uploadedBy:r.f.admin.id,referencedAt:null,orphanedAt:r.f.iso(-16*DAY),deletedAt:r.f.iso(-2*DAY)});
  const failing=async()=>{throw Object.assign(new Error('busy'),{code:'EBUSY'});};
  // 서비스 직접: 실패하면 문서와 파일이 남는다
  const first=r.service.sync(r.f.robot,snap(r.f,[]));
  assert.deepEqual(first.purgeMedia,[{id,diskName:`${id}.png`}]);
  assert.deepEqual(await r.service.purgeMedia(first.purgeMedia,{unlink:failing}),{removed:0,failed:1,purged:[]});
  assert.ok(r.f.store.get('opsApprovalMedia',id).deletedAt,'문서가 남아 다시 시도할 수 있다');
  assert.ok(existsSync(file));
  assert.equal(r.service.getMedia(r.f.admin,id),null,'남은 문서도 표식이라 내려주지 않는다');
  // 라우트: 다음 sync에서도 실패하면 200으로 답하되 문서를 남긴다
  r.state.plan=()=>({hash:'h1',user:r.f.admin,body:{csrfToken:'tok'}});
  const original=r.service.purgeMedia;
  r.service.purgeMedia=(entries)=>original(entries,{unlink:failing});
  const post=async()=>{r.f.advance(1000);r.state.input=snap(r.f,[]);r.state.calls=0;
    await r.routes({method:'POST',headers:{origin:r.origin,'x-csrf-token':'tok'}},r.res(),{url:new URL(r.origin+'/api/ops-approvals/sync')});return r.state.sent.at(-1);};
  const [failedStatus,failedBody]=await post();
  assert.equal(failedStatus,200);assert.ok(!('purgeMedia' in failedBody));
  assert.ok(r.f.store.get('opsApprovalMedia',id));assert.ok(existsSync(file));
  // 다시 정상이 되면 다음 sync에서 지운다
  r.service.purgeMedia=original;
  const [okStatus]=await post();
  assert.equal(okStatus,200);
  assert.equal(r.f.store.get('opsApprovalMedia',id),null);assert.ok(!existsSync(file));
  // 문서 정리 확인은 표식 24시간이 지난 문서만 지운다
  const fresh=uuid(91);
  r.f.store.put('opsApprovalMedia',fresh,{id:fresh,diskName:`${fresh}.png`,mimeType:'image/png',byteSize:3,uploadedAt:r.f.iso(-20*DAY),uploadedBy:r.f.admin.id,referencedAt:null,orphanedAt:r.f.iso(-15*DAY),deletedAt:r.f.iso(-3600000)});
  assert.deepEqual(r.service.confirmMediaPurged([fresh,'../x']),{removed:[]});
  assert.ok(r.f.store.get('opsApprovalMedia',fresh));
});

test('r2 B1 · GB1 · GB2 · B2: 실제 결재판 서비스는 ?source=collected · rsi-health에서 8장을 넘겨 40장까지 주고, hasMore는 고른 출처 기준이다',()=>{
  const ops=Array.from({length:45},(_,i)=>({id:`auto-patch:p:${i}`,kind:'auto-patch',title:`패치 ${i}`,status:'pending',fingerprint:`fp-${i}`,createdAt:new Date(NOW+i*1000).toISOString(),meta:{},pendingDecision:null,pcReceived:false}));
  const make=(collectedCount,rsiCount)=>createQuickDecisionsService({opsApprovals:{workspace:()=>({items:ops})},
    collected:{view:(user,section,ctx)=>({section,canDecide:Boolean(ctx?.session),rows:section==='opensource'?Array.from({length:collectedCount},(_,i)=>({id:`gh:${i}`,title:`도구 ${i}`,firstSeenAt:new Date(NOW-i*60000).toISOString()})):[]})},
    rsiHealth:{view:()=>({canDecide:true,proposals:Array.from({length:rsiCount},(_,i)=>({id:`r${i}`,title:`제안 ${i}`,seenAt:`2026-12-${String(30-i).padStart(2,'0')}`}))})},clock:()=>NOW});
  const user={id:'a',role:'admin'},ctx={session:'s'};
  const service=make(12,12);
  const collected=service.workspace(user,ctx,{source:'collected'});
  assert.equal(collected.items.length,12);assert.deepEqual(collected.items.map(c=>c.id),Array.from({length:12},(_,i)=>`gh:${i}`));
  assert.equal(collected.hasMore,false);assert.equal(collected.bySource.collected,12);assert.equal(collected.totalRemaining,69);
  const rsi=service.workspace(user,ctx,{source:'rsi-health'});
  assert.equal(rsi.items.length,12);assert.equal(rsi.hasMore,false);
  const opsOnly=service.workspace(user,ctx,{source:'ops-approvals'});
  assert.equal(opsOnly.items.length,40);assert.equal(opsOnly.hasMore,true);
  // 기본 조회: 40장 안에서 돌려 뽑아 수집 자료 9~12번째 카드도 들어온다
  const all=service.workspace(user,ctx);
  assert.equal(all.items.length,40);assert.equal(all.hasMore,true);
  for(const id of ['gh:8','gh:9','gh:10','gh:11'])assert.ok(all.items.some(c=>c.id===id),id);
  assert.equal(all.items.filter(c=>c.source==='rsiHealth').length,12);
  // 40장을 넘는 출처는 40장까지 주고 그 출처에 더 있다고 알린다
  const big=make(55,3);
  const bigOnly=big.workspace(user,ctx,{source:'collected'});
  assert.equal(bigOnly.items.length,40);assert.equal(bigOnly.hasMore,true);assert.equal(bigOnly.bySource.collected,55);
  // 세션이 없으면 수집 자료는 결정을 받지 않는다(ctx 전달, GB4)
  assert.equal(big.workspace(user,{} ,{source:'collected'}).items.length,0);
});

test('r2 B2 화면: 실제 서비스 응답 모양 그대로 ?source=rsi-health를 받아 합쳐 기본 덱에서 잘린 시스템 제안을 모두 보여 준다',async()=>{
  const ops=Array.from({length:30},(_,i)=>({id:`auto-patch:p:${i}`,kind:'auto-patch',title:`패치 ${i}`,status:'pending',fingerprint:`fp-${i}`,createdAt:new Date(NOW+i*1000).toISOString(),meta:{},pendingDecision:null,pcReceived:false}));
  const service=createQuickDecisionsService({opsApprovals:{workspace:()=>({items:ops})},
    rsiHealth:{view:()=>({canDecide:true,proposals:Array.from({length:30},(_,i)=>({id:`r${i}`,title:`제안 ${i}`,seenAt:`2026-12-${String(30-i).padStart(2,'0')}`}))})},clock:()=>NOW});
  const user={id:'a',role:'admin'};
  const first=JSON.parse(JSON.stringify(service.workspace(user,{session:'s'})));
  assert.equal(first.items.filter(c=>c.source==='rsiHealth').length,20);assert.equal(first.hasMore,true);
  const ctx=quickDecisionsClient();
  ctx.__load(first.items);
  Object.assign(ctx.__qd.state.data,{totalRemaining:first.totalRemaining,hasMore:first.hasMore,bySource:first.bySource});
  ctx.__getResponse=path=>{
    assert.equal(path,'/api/ops-quick-decisions?source=rsi-health');
    return JSON.parse(JSON.stringify(service.workspace(user,{session:'s'},{source:'rsi-health'})));
  };
  await ctx.qdFetchSource('rsi-health');
  assert.deepEqual([...ctx.__gets],['/api/ops-quick-decisions?source=rsi-health']);
  const keys=ctx.__qd.state.data.items.map(card=>card.key);
  assert.equal(keys.filter(key=>key.startsWith('rsi:')).length,30,'잘렸던 10장이 합쳐진다');
  assert.equal(new Set(keys).size,keys.length,'겹친 카드가 없다');
  assert.equal(ctx.__qd.state.data.hasMore,true,'운영 승인은 아직 더 있다(전체 기준)');
  await ctx.qdFetchSource('rsi-health');assert.equal(ctx.__gets.length,1);
});

test('r2 GB3: 수집 자료 적용 판단(take)이 객체면 글 값을 쉼표로 이어 요약에 싣고, 요약 · 글 take는 그대로 쓴다',()=>{
  const rows=[
    {id:'o1',title:'도구 1',take:{where:'검수 도구',how:'작게 시험',gain:'',cost:'반나절',risk:''},firstSeenAt:new Date(NOW).toISOString()},
    {id:'o2',title:'도구 2',take:{target:'홈 첫 화면',method:'포인트 색 · 하나만',cost:'적음 — 1시간'},firstSeenAt:new Date(NOW-1000).toISOString()},
    {id:'o3',title:'도구 3',summary:'직접 쓴 요약',take:{where:'무시'},firstSeenAt:new Date(NOW-2000).toISOString()},
    {id:'o4',title:'도구 4',take:'글로 쓴 판단',firstSeenAt:new Date(NOW-3000).toISOString()},
    {id:'o5',title:'도구 5',take:{where:'',how:''},firstSeenAt:new Date(NOW-4000).toISOString()},
  ];
  const service=createQuickDecisionsService({collected:{view:(user,section,ctx)=>({section,canDecide:Boolean(ctx?.session),rows:section==='opensource'?rows:[]})},clock:()=>NOW});
  const out=service.workspace({id:'a',role:'admin'},{session:'s'},{source:'collected'});
  assert.deepEqual(out.items.map(c=>c.summary),['검수 도구, 작게 시험, 반나절','홈 첫 화면, 포인트 색 하나만, 적음 - 1시간','직접 쓴 요약','글로 쓴 판단','']);
  for(const card of out.items)assert.doesNotMatch(card.summary,/[·—]/);
});

test('r2 GB5 화면: 시안 한 장 카드는 N으로 다시 요청 칸을 열고, 적은 고칠 점을 decide.no 본문에 붙여 보내며 운영 승인함이 그대로 받는다',async t=>{
  const f=fixture(t);
  f.ops.sync(f.robot,snap(f,[previewItem({id:'preview-approval:reels:7',fingerprint:'fp-r7',meta:{}})]));
  const card=createQuickDecisionsService({opsApprovals:f.ops,clock:f.now}).workspace(f.admin,{}).items.find(c=>c.id==='preview-approval:reels:7');
  assert.equal(card.multiChoice,false);assert.deepEqual(card.decide.no,{id:'preview-approval:reels:7',fingerprint:'fp-r7',decision:'reject'});
  const ctx=quickDecisionsClient();
  ctx.__load([JSON.parse(JSON.stringify(card))]);
  const key=(k,over={})=>ctx.__keydown({key:k,repeat:false,isComposing:false,keyCode:k.toUpperCase().charCodeAt(0),ctrlKey:false,metaKey:false,altKey:false,target:{matches:()=>false},preventDefault(){},...over});
  key('n');await tick();
  assert.equal(ctx.__posts.length,0,'N은 먼저 고칠 점 칸을 연다');
  assert.equal(ctx.__qd.state.feedbackOpen,card.key);
  const field={matches:selector=>selector==='[data-qd-feedback-input]',value:'3초 자막이 너무 빨라요'};
  for(const fn of ctx.__listeners.input||[])fn({target:field});
  ctx.__keydown({key:'Enter',repeat:false,isComposing:false,keyCode:13,ctrlKey:false,metaKey:false,altKey:false,target:field,preventDefault(){}});
  await tick();
  const [url,body]=JSON.parse(JSON.stringify(ctx.__posts.shift()));
  assert.equal(url,'/api/ops-approvals/decide');
  assert.deepEqual(body,{...card.decide.no,feedback:'3초 자막이 너무 빨라요'});
  // 화면이 보낸 본문을 운영 승인함이 그대로 받아 사유까지 남긴다
  const saved=f.ops.decide(f.admin,body).decision;
  assert.equal(saved.decision,'reject');assert.equal(saved.feedback,'3초 자막이 너무 빨라요');
});

// ── 4차 설계 검토 ws-5pillars-server-r3-20261207 확정안(Fable 5.2) 회귀(GPT GA1~GA9, 카본 A1~A6) ──

test('r4 GA1: hitFollowupId는 예전 h-series-1을 그대로 두고, 해시 ID와 똑같은 꼴(h-와 16진수 40자)만 해시 경로로 보낸다',()=>{
  assert.equal(hitFollowupId('h-series-1'),'hit:h-series-1');
  assert.equal(hitFollowupId('H-Series-2'),'hit:H-Series-2');
  assert.equal(hitFollowupId('e3'),'hit:e3');
  const hashed=hitFollowupId('긴 원문 ID 공백 포함');
  assert.match(hashed,/^hit:h-[0-9a-f]{40}$/);
  // 원문이 해시 ID 꼴 그대로면 해시를 다시 걸어 다른 원문의 해시 ID와 겹치지 않는다
  const raw=hashed.slice('hit:'.length);
  assert.notEqual(hitFollowupId(raw),hashed);
  assert.match(hitFollowupId(raw),/^hit:h-[0-9a-f]{40}$/);
  assert.notEqual(hitFollowupId(raw.toUpperCase()),`hit:${raw.toUpperCase()}`,'대문자 해시 꼴도 해시 경로');
  assert.equal(hitFollowupId(`h-${'a'.repeat(39)}`),`hit:h-${'a'.repeat(39)}`,'39자리는 해시 꼴이 아니다');
});

test('r4 GA3 · GA9 · A6: 유닉스 절대 경로는 두 단 파서로 우회 없이 막고(전각 · 홈 축약 · $HOME · 점 없는 주소), 일반 웹 주소 · 내부 API · 상대 표기는 받는다',t=>{
  const f=fixture(t);
  const blocked=['//home/홍길동/계약서.pdf','/data/shared/홍길동/계약서.pdf','/données/x/y','실패./mnt/shared/홍길동/계약서.pdf','오류/home/홍길동/계약서.pdf',
    'https:///home/홍길동/x','https://home/홍길동/x','~/secret','~\\secret','$HOME/x','${HOME}/x','\uff0fhome\uff0f홍길동\uff0fa','오류-/data/a/b',
    '//api/ops-cockpit','/api/../etc/passwd','/api/홍길동/a.pdf','값=/etc/passwd','(/opt/x/y)','http://localhost/opt/x'];
  for(const value of blocked)assert.throws(()=>assertNoSecrets({note:value}),{status:400,code:'SYNK_COCKPIT_SECRET_BLOCKED'},value);
  const allowed=['https://example.com/opt/x/y','https://example.com:8443/home/a/b.','/api/ops-cockpit','/api/ops-cockpit.','/api/ops-cockpit/sync','a/var/b','수집/분석/게시','2 / 8',
    '슬롯 2/8 사용 중','2026/12/07 점검','정상 동작 중이에요.','타이머 3개 중 1개 멈춤 (collect.timer)','task-runner ~ 대기','물결~표시'];
  for(const value of allowed)assert.doesNotThrow(()=>assertNoSecrets({note:value}),value);
  // 정규식 상태(lastIndex)가 남지 않아 같은 값을 거듭 검사해도 결과가 같다
  for(let k=0;k<3;k++){
    assert.throws(()=>assertNoSecrets({note:'/data/shared/홍길동/계약서.pdf'}),{status:400});
    assert.doesNotThrow(()=>assertNoSecrets({note:'/api/ops-cockpit'}));
  }
  f.advance(1000);
  assert.throws(()=>cockpitSync(f,{servers:[{id:'synk-auto-1',status:'running',summary:'\uff0fhome\uff0f홍길동\uff0fa 백업'}]}),{status:400,code:'SYNK_COCKPIT_SECRET_BLOCKED'});
  assert.equal(f.cockpit.workspace(f.admin).hasSnapshot,false);
});

test('r4 GA4 · GA7 · A4: 받아 간 뒤 10분을 넘겨 온 실제 완료는 후속 명령이 없으면 받고, 끝난 시각은 범위 안일 때만 믿는다',t=>{
  const f=fixture(t);
  const a=f.cockpit.requestCommand(f.admin,{action:'worker-wake'}).command;
  f.advance(1000);
  const dispatchedAt=cockpitSync(f).pendingCommands[0].dispatchedAt;
  // 9분 50초에 PC에서 끝났지만 회신은 10분 1초에 도착했다
  const finishedAt=new Date(Date.parse(dispatchedAt)+9*60000+50000).toISOString();
  f.advance(10*60000+1000);
  assert.equal(f.cockpit.workspace(f.admin).commands.find(x=>x.id===a.id).status,'timed_out');
  const late=cockpitSync(f,{pullCommands:false,commandUpdates:[{id:a.id,status:'done',finishedAt,resultSummary:'켰어요'}]});
  assert.deepEqual(late.updated,[{id:a.id,accepted:true}]);
  const doc=f.store.get('opsCockpitCommands',a.id);
  assert.equal(doc.status,'done');assert.equal(doc.finishedAt,finishedAt);assert.equal(doc.errorSummary,'');assert.equal(doc.resultSummary,'켰어요');
  // 이미 끝난 명령에 다시 온 회신은 받지 않는다
  f.advance(1000);
  assert.deepEqual(cockpitSync(f,{pullCommands:false,commandUpdates:[{id:a.id,status:'failed',errorSummary:'x'}]}).updated,[{id:a.id,accepted:false}]);
  // DB에 timed_out으로 확정된 뒤 온 실패도 실제 결과로 받는다. 범위 밖 끝난 시각(미래 10분, 받아 간 때 이전)은 서버 시각으로 바꾼다
  for(const [action,offset] of [['refresh-fuel',10*60000],['auto-check-health',-60000]]){
    const c=f.cockpit.requestCommand(f.admin,{action}).command;
    f.advance(1000);
    const sent=cockpitSync(f).pendingCommands.find(x=>x.id===c.id).dispatchedAt;
    f.advance(11*60000);cockpitSync(f,{pullCommands:false});
    assert.equal(f.store.get('opsCockpitCommands',c.id).status,'timed_out');
    f.advance(1000);
    const bogus=new Date((offset>0?f.now():Date.parse(sent))+offset).toISOString();
    assert.deepEqual(cockpitSync(f,{pullCommands:false,commandUpdates:[{id:c.id,status:'failed',finishedAt:bogus,errorSummary:'연결 실패'}]}).updated,[{id:c.id,accepted:true}]);
    const row=f.store.get('opsCockpitCommands',c.id);
    assert.equal(row.status,'failed');assert.equal(row.finishedAt,f.iso());assert.equal(row.errorSummary,'연결 실패');
  }
});

test('r5 GA5 · GA8: running은 시계만으로 닫지 않는다. 생존 신호가 오면 몇 시간이든 running이고, 소식이 없어도 종료 확인 없이는 중복 발행을 막으며, 생존 시각은 화면에 싣지 않는다',t=>{
  const f=fixture(t);
  const a=f.cockpit.requestCommand(f.admin,{action:'auto-run-collect'}).command;
  f.advance(1000);
  const dispatchedAt=cockpitSync(f).pendingCommands[0].dispatchedAt;
  f.advance(1000);
  // PC가 미래 startedAt을 보내도 저장하는 생존 시각은 서버 시각이다
  assert.deepEqual(cockpitSync(f,{pullCommands:false,commandUpdates:[{id:a.id,status:'running',startedAt:f.iso(4*60000)}]}).updated,[{id:a.id,accepted:true}]);
  const first=f.store.get('opsCockpitCommands',a.id);
  assert.equal(first.lastHeartbeatAt,f.iso());
  const view=()=>f.cockpit.workspace(f.admin).commands.find(x=>x.id===a.id);
  assert.equal('lastHeartbeatAt' in view(),false,'생존 시각은 화면 응답에 없다');
  // GA5: 생존 신호를 25분마다 보내면 받아 간 때부터 2시간 · 3시간이 지나도 running이고 같은 명령은 409다
  let last=first.lastHeartbeatAt;
  while(f.now()<Date.parse(dispatchedAt)+3*3600000+60000){
    f.advance(25*60000);
    assert.equal(view().status,'running');
    assert.throws(()=>f.cockpit.requestCommand(f.admin,{action:'auto-run-collect'}),{status:409,code:'SYNK_COCKPIT_DUPLICATE'});
    // 유휴 회차(새 판 + pullCommands)여도 이번 회차에 실행 중 보고가 있으면 닫지 않는다
    assert.deepEqual(cockpitSync(f,{commandUpdates:[{id:a.id,status:'running'}]}).updated,[{id:a.id,accepted:true}]);
    const doc=f.store.get('opsCockpitCommands',a.id);
    assert.equal(doc.status,'running');assert.ok(doc.lastHeartbeatAt>last);last=doc.lastHeartbeatAt;
    assert.equal(doc.startedAt,first.startedAt);
  }
  assert.ok(f.now()-Date.parse(dispatchedAt)>3*3600000);
  // GA8: 마지막 running 보고 뒤 sync가 없으면 31분 · 2시간이 지나도 running이고 종료 확인 없는 중복 발행은 409다
  const b=f.cockpit.requestCommand(f.admin,{action:'worker-check-health'}).command;
  f.advance(1000);cockpitSync(f);
  f.advance(1000);cockpitSync(f,{pullCommands:false,commandUpdates:[{id:b.id,status:'running'}]});
  for(const wait of [31*60000,2*3600000-31*60000]){
    f.advance(wait);
    assert.equal(f.cockpit.workspace(f.admin).commands.find(x=>x.id===b.id).status,'running');
    assert.throws(()=>f.cockpit.requestCommand(f.admin,{action:'worker-check-health'}),{status:409,code:'SYNK_COCKPIT_DUPLICATE'});
    assert.equal(f.store.get('opsCockpitCommands',b.id).status,'running');
  }
  // 받아 간 뒤 회신이 없는 queued는 여전히 10분 문구다
  const c=f.cockpit.requestCommand(f.admin,{action:'worker-stop'}).command;
  f.advance(1000);cockpitSync(f,{commandUpdates:[{id:a.id,status:'running'},{id:b.id,status:'running'}]});
  f.advance(10*60000);
  assert.equal(f.cockpit.workspace(f.admin).commands.find(x=>x.id===c.id).errorSummary,'PC가 10분 안에 결과를 알리지 않아 시간 초과로 닫았어요.');
});

test('r6 GA8 · GA11: running은 시간이 지나도, pullCommands 새 판이 와도 종료 확인 없이는 running이고 409로 중복을 막으며, done · failed 회신으로만 닫힌 뒤 새 명령을 받는다',t=>{
  const f=fixture(t);
  for(const [action,final] of [['worker-wake','done'],['auto-run-collect','failed']]){
    const a=f.cockpit.requestCommand(f.admin,{action}).command;
    f.advance(1000);cockpitSync(f);
    f.advance(1000);cockpitSync(f,{pullCommands:false,commandUpdates:[{id:a.id,status:'running'}]});
    // 실행 중 보고 없는 새 판(pullCommands)이 10분 · 1시간 · 3시간 뒤에 와도 닫지 않는다
    for(const wait of [10*60000+1000,3600000,2*3600000]){
      f.advance(wait);
      const out=cockpitSync(f);
      assert.equal(out.stored,true);assert.deepEqual(out.pendingCommands,[]);
      assert.equal(f.store.get('opsCockpitCommands',a.id).status,'running',action);
      assert.equal(f.cockpit.workspace(f.admin).commands.find(x=>x.id===a.id).status,'running',action);
      assert.throws(()=>f.cockpit.requestCommand(f.admin,{action}),{status:409,code:'SYNK_COCKPIT_DUPLICATE'},action);
    }
    // PC의 명시적 종료 회신으로만 닫힌다
    f.advance(1000);
    assert.deepEqual(cockpitSync(f,{pullCommands:false,commandUpdates:[{id:a.id,status:final,resultSummary:'끝났어요',errorSummary:final==='failed'?'실패했어요':undefined}]}).updated,[{id:a.id,accepted:true}]);
    const doc=f.store.get('opsCockpitCommands',a.id);
    assert.equal(doc.status,final);assert.equal(doc.errorSummary,final==='failed'?'실패했어요':'');
    assert.equal(f.cockpit.requestCommand(f.admin,{action}).command.status,'queued',action);
  }
});

test('r4 GA4 · GA7: 시간 초과 뒤 같은 명령을 새로 보냈으면 옛 명령의 늦은 완료는 받지 않는다',t=>{
  const f=fixture(t);
  const a=f.cockpit.requestCommand(f.admin,{action:'worker-wake'}).command;
  f.advance(1000);cockpitSync(f);
  // 받아 간 뒤 회신 없는 queued는 10분 뒤 timed_out으로 풀린다(running은 이렇게 닫히지 않는다, r6)
  f.advance(10*60000+1000);
  const again=f.cockpit.requestCommand(f.admin,{action:'worker-wake'}).command;
  assert.equal(f.store.get('opsCockpitCommands',a.id).status,'timed_out');
  f.advance(1000);
  assert.deepEqual(cockpitSync(f,{pullCommands:false,commandUpdates:[{id:a.id,status:'done',resultSummary:'켰어요'}]}).updated,[{id:a.id,accepted:false}]);
  assert.equal(f.store.get('opsCockpitCommands',a.id).status,'timed_out');
  assert.equal(f.store.get('opsCockpitCommands',again.id).status,'queued');
  // 다른 종류의 명령이 새로 나간 것은 막지 않는다
  const b=f.cockpit.requestCommand(f.admin,{action:'refresh-fuel'}).command;
  f.advance(1000);cockpitSync(f);
  f.advance(11*60000);
  f.cockpit.requestCommand(f.admin,{action:'auto-check-health'});
  f.advance(1000);
  assert.deepEqual(cockpitSync(f,{pullCommands:false,commandUpdates:[{id:b.id,status:'done'}]}).updated,[{id:b.id,accepted:true}]);
});

test('r4 GA5: ACK 전에 온 진행 갱신은 무시하고, 같은 generatedAt으로 ACK와 함께 다시 오면 반영하며, 검수 반려(reviewing에서 building)도 받는다',t=>{
  const f=fixture(t);
  originSync(f,[]);
  const d=f.origin.createDirective(f.admin,{dept:'LAB',title:'반려 흐름'}).directive;
  f.advance(1000);
  assert.deepEqual(originSync(f,[]).pendingDirectives.map(x=>x.id),[d.id]);
  f.advance(1000);
  const generatedAt=f.iso();
  const early=f.origin.sync(f.robot,{version:1,generatedAt,cards:[],directiveUpdates:[{id:d.id,status:'building'}]});
  assert.deepEqual(early.updated,[]);assert.equal(f.store.get('originDirectives',d.id).status,'queued');
  // 응답이 사라져 PC가 같은 판(같은 generatedAt)을 ACK와 함께 다시 보낸다
  f.advance(1000);
  const retry=f.origin.sync(f.robot,{version:1,generatedAt,cards:[],ackDirectiveIds:[d.id],directiveUpdates:[{id:d.id,status:'building'}]});
  assert.equal(retry.stored,false);assert.equal(retry.reason,'older');
  assert.deepEqual(retry.acked,[d.id]);assert.deepEqual(retry.updated,[d.id]);
  assert.equal(f.store.get('originDirectives',d.id).status,'building');
  // 같은 시각 판이 또 와도 중복 반영하지 않는다
  f.advance(1000);
  assert.deepEqual(f.origin.sync(f.robot,{version:1,generatedAt,cards:[],directiveUpdates:[{id:d.id,status:'reviewing'}]}).updated,[]);
  // 검수에 올렸다가 반려되어 다시 만드는 흐름
  f.advance(1000);originSync(f,[],{directiveUpdates:[{id:d.id,status:'reviewing'}]});
  assert.equal(f.store.get('originDirectives',d.id).status,'reviewing');
  f.advance(1000);
  assert.deepEqual(originSync(f,[],{directiveUpdates:[{id:d.id,status:'building',resultNote:'검수 반려로 다시 만드는 중'}]}).updated,[d.id]);
  assert.equal(f.store.get('originDirectives',d.id).status,'building');
  // 엄격히 과거 판의 진행 갱신은 통째로 무시한다
  const past=new Date(f.now()-60000).toISOString();
  assert.deepEqual(f.origin.sync(f.robot,{version:1,generatedAt:past,cards:[],directiveUpdates:[{id:d.id,status:'done'}]}).updated,[]);
  assert.equal(f.store.get('originDirectives',d.id).status,'building');
});

test('r4 GA6 · A2 · A3: 응답이 사라진 approve는 설계중 복귀 때 서버가 닫고, 늦은 PC 결과는 한 번만 덮으며, 결재 단계 재진입 때 지난 applied가 단추를 잠그지 않는다',t=>{
  const f=fixture(t);
  const id=originCard().id;
  originSync(f,[originCard()]);
  const approve=f.origin.decideCard(f.admin,{cardId:id,designFingerprint:'abcdef123456',decision:'approve'}).action;
  f.advance(1000);
  assert.deepEqual(originSync(f,[originCard()]).pendingCardActions.map(a=>a.actionId),[approve.actionId]);
  // 응답 유실 뒤 카드가 「설계중」으로 돌아왔다(교착 없음)
  f.advance(1000);
  assert.deepEqual(originSync(f,[originCard({status:'설계중'})]).pendingCardActions,[]);
  let doc=f.store.get('originCardActions',id);
  assert.equal(doc.appliedStatus,'stale_fingerprint');assert.equal(doc.closedBy,'server');
  let card=f.origin.workspace(f.admin).cards.find(c=>c.id===id);
  assert.deepEqual(card.decisions,['hold','revise']);assert.equal('closedBy' in card.action,false);
  // 같은 지문으로 「유호님께」에 돌아와도 옛 approve는 되살아나지 않고 새 approve를 남길 수 있다
  f.advance(1000);
  assert.deepEqual(originSync(f,[originCard()]).pendingCardActions,[]);
  assert.equal(f.origin.badgeCount(f.admin).pending,1);
  // 늦게 온 PC 실제 결과는 서버가 닫은 건을 한 번 덮어쓴다(카드가 결재 단계 밖으로 나간 판과 함께 왔다)
  f.advance(1000);
  const late=originSync(f,[originCard({status:'기획됨'})],{pullPending:false,actionResults:[{actionId:approve.actionId,status:'applied',resultNote:'기획됨으로 옮겼어요.'}]});
  assert.deepEqual(late.results,[{actionId:approve.actionId,accepted:true}]);
  doc=f.store.get('originCardActions',id);
  assert.equal(doc.appliedStatus,'applied');assert.equal(doc.closedBy,'pc');
  assert.ok(f.origin.workspace(f.admin).cardActions.every(a=>!('closedBy' in a)));
  f.advance(1000);
  assert.deepEqual(originSync(f,[originCard({status:'기획됨'})],{pullPending:false,actionResults:[{actionId:approve.actionId,status:'failed'}]}).results,[{actionId:approve.actionId,accepted:false}],'두 번째 덮어쓰기는 거절');
  // 카드가 「기획됨」에 있다가 같은 지문으로 「유호님께」에 다시 들어오면 지난 applied를 정리해 화면과 배지가 맞는다
  assert.equal(f.store.get('originCardActions',id).appliedStatus,'applied','결재 단계 밖에서는 그대로 둔다');
  f.advance(1000);originSync(f,[originCard()]);
  assert.equal(f.store.get('originCardActions',id),null,'재진입 때 지난 applied를 정리');
  card=f.origin.workspace(f.admin).cards.find(c=>c.id===id);
  assert.equal(card.action,null);assert.deepEqual(card.decisions,['approve','hold','revise']);
  assert.equal(f.origin.badgeCount(f.admin).pending,1);assert.equal(f.origin.workspace(f.admin).counts.waitingUndecided,1);
  const fresh=f.origin.decideCard(f.admin,{cardId:id,designFingerprint:'abcdef123456',decision:'approve'}).action;
  assert.notEqual(fresh.actionId,approve.actionId);
  // 「설계중」에 머무르는 revise 결과는 건드리지 않는다
  const draft=originCard({id:'261207-LAB-draft',status:'설계중',designFingerprint:'0123456789ab'});
  f.advance(1000);originSync(f,[originCard(),draft]);
  const revise=f.origin.decideCard(f.admin,{cardId:draft.id,designFingerprint:'0123456789ab',decision:'revise',note:'색을 바꿔 주세요'}).action;
  f.advance(1000);originSync(f,[originCard(),draft]);
  f.advance(1000);originSync(f,[originCard(),draft],{actionResults:[{actionId:revise.actionId,status:'applied'}]});
  f.advance(1000);originSync(f,[originCard(),draft]);
  assert.equal(f.store.get('originCardActions',draft.id).appliedStatus,'applied');
});

test('응답 유실 뒤 PC가 같은 done을 다시 보내면 DB는 건드리지 않고(updated: [] · updatedAt 그대로) confirmedDone으로 알려 재전송을 멈추게 한다',t=>{
  const f=fixture(t);
  const d=f.origin.createDirective(f.admin,{dept:'SHIFT',title:'견적 계산기'}).directive;
  const e=f.origin.createDirective(f.admin,{dept:'LAB',title:'관용구 화면'}).directive;
  f.advance(1000);originSync(f,[]);
  // ACK 전(syncedAt 없음) done은 받지도, 확인해 주지도 않는다
  f.advance(1000);
  const early=originSync(f,[],{directiveUpdates:[{id:e.id,status:'done'}]});
  assert.deepEqual(early.updated,[]);assert.deepEqual(early.confirmedDone,[]);
  assert.equal(f.store.get('originDirectives',e.id).status,'queued');
  // done 첫 반영
  f.advance(1000);
  const firstAt=f.iso();
  const first=originSync(f,[],{ackDirectiveIds:[d.id],directiveUpdates:[{id:d.id,status:'done',resultNote:'반영했어요.'}]});
  assert.deepEqual(first.updated,[d.id]);
  const done=f.store.get('originDirectives',d.id);
  assert.equal(done.status,'done');
  // 응답이 사라져 PC가 같은 판(같은 generatedAt)을 그대로 다시 보낸다(statusUpdatedMs 가드에 걸린다)
  f.advance(1000);
  const sameAt=f.origin.sync(f.robot,{version:1,generatedAt:firstAt,cards:[],directiveUpdates:[{id:d.id,status:'done',resultNote:'반영했어요.'}]});
  assert.deepEqual(sameAt.updated,[]);assert.deepEqual(sameAt.confirmedDone,[d.id]);
  assert.equal(f.store.get('originDirectives',d.id).updatedAt,done.updatedAt);
  // 새 판으로 같은 done을 다시 보낸다(무변경)
  f.advance(1000);
  const again=originSync(f,[],{directiveUpdates:[{id:d.id,status:'done',resultNote:'반영했어요.'}]});
  assert.deepEqual(again.updated,[]);assert.deepEqual(again.confirmedDone,[d.id]);
  assert.equal(f.store.get('originDirectives',d.id).updatedAt,done.updatedAt,'updatedAt은 바뀌지 않는다');
  // ACK 전 지시는 여전히 확인해 주지 않는다
  f.advance(1000);
  assert.deepEqual(originSync(f,[],{directiveUpdates:[{id:e.id,status:'done'}]}).confirmedDone,[]);
});

// ── r5 회귀 시험 ──

test('r5 GA1 · GA6 · GA9: 웹 주소의 쿼리 · 조각 안 로컬 경로와 첫 디렉터리에 공백이 든 절대 경로는 400, 일반 웹 주소와 나눗셈 · 상대 표기는 받는다',t=>{
  const f=fixture(t);
  const blocked=['https://example.com/view?file=/home/홍길동/계약서.pdf','https://example.com/a#/data/홍길동/x','/공유 자료/홍길동/계약서.pdf','/data 공유/홍길동/계약서.pdf',
    '//My Drive/유호/계약서.pdf','실패: /공유 자료/홍길동/계약서.pdf 확인','(/공유 자료/홍길동/계약서.pdf).'];
  for(const value of blocked)assert.throws(()=>assertNoSecrets({note:value}),{status:400,code:'SYNK_COCKPIT_SECRET_BLOCKED'},value);
  const allowed=['https://example.com/opt/x/y','https://example.com/search?q=a','2 / 8','슬롯 2/8 사용 중','타이머 3개 중 1개 멈춤 (collect.timer)','a/var/b','수집/분석/게시',
    '/api/ops-cockpit','/api/ops-cockpit.','A / B 비교 / 결과','수집 /분석 결과'];
  for(const value of allowed)assert.doesNotThrow(()=>assertNoSecrets({note:value}),value);
  f.advance(1000);
  assert.throws(()=>cockpitSync(f,{servers:[{id:'synk-auto-1',status:'running',summary:'백업 https://example.com/view?file=/home/홍길동/계약서.pdf'}]}),{status:400,code:'SYNK_COCKPIT_SECRET_BLOCKED'});
  assert.throws(()=>cockpitSync(f,{servers:[{id:'synk-auto-1',status:'running',summary:'/data 공유/홍길동/계약서.pdf 백업 중'}]}),{status:400,code:'SYNK_COCKPIT_SECRET_BLOCKED'});
  assert.equal(f.cockpit.workspace(f.admin).hasSnapshot,false);
});

test('r5 GA7: ACK 전에 버려진 진행 갱신은 그사이 더 새 판이 저장돼도 ACK와 함께 다시 오면 반영하고, 이미 진행 갱신을 받은 지시의 과거 판은 막는다',t=>{
  const f=fixture(t);
  originSync(f,[]);
  const d=f.origin.createDirective(f.admin,{dept:'LAB',title:'첫 진행'}).directive;
  const e=f.origin.createDirective(f.admin,{dept:'LAB',title:'이미 진행 중'}).directive;
  f.advance(1000);originSync(f,[]);
  // e는 먼저 ACK와 진행 갱신을 받는다
  f.advance(1000);originSync(f,[],{ackDirectiveIds:[e.id],directiveUpdates:[{id:e.id,status:'building'}]});
  assert.ok(Number.isFinite(f.store.get('originDirectives',e.id).statusUpdatedMs));
  // T1: ACK 없이 온 d의 진행 갱신은 버려진다
  f.advance(1000);
  const t1=f.iso();
  assert.deepEqual(f.origin.sync(f.robot,{version:1,generatedAt:t1,cards:[],directiveUpdates:[{id:d.id,status:'building',linkedCardId:'261207-LAB-first'}]}).updated,[]);
  // 그사이 더 새 판 T2가 저장된다
  f.advance(1000);assert.equal(originSync(f,[]).stored,true);
  // T1 판이 ACK와 함께 다시 온다
  f.advance(1000);
  const retry=f.origin.sync(f.robot,{version:1,generatedAt:t1,cards:[],ackDirectiveIds:[d.id],
    directiveUpdates:[{id:d.id,status:'building',linkedCardId:'261207-LAB-first'},{id:e.id,status:'reviewing'}]});
  assert.equal(retry.reason,'older');assert.deepEqual(retry.acked,[d.id]);assert.deepEqual(retry.updated,[d.id]);
  const doc=f.store.get('originDirectives',d.id);
  assert.equal(doc.status,'building');assert.equal(doc.linkedCardId,'261207-LAB-first');assert.equal(doc.statusUpdatedMs,Date.parse(t1));
  assert.equal(f.store.get('originDirectives',e.id).status,'building','이미 진행 갱신을 받은 지시의 과거 판은 막는다');
  // 반영 뒤에도 더 새 판의 갱신은 막히지 않는다
  f.advance(1000);
  assert.deepEqual(originSync(f,[],{directiveUpdates:[{id:d.id,status:'reviewing'}]}).updated,[d.id]);
  // 같은 T1 판이 또 와도(ACK는 이미 끝남) 되돌리지 않는다
  f.advance(1000);
  assert.deepEqual(f.origin.sync(f.robot,{version:1,generatedAt:t1,cards:[],ackDirectiveIds:[d.id],directiveUpdates:[{id:d.id,status:'building'}]}).updated,[]);
  assert.equal(f.store.get('originDirectives',d.id).status,'reviewing');
});

test('r5 GA3 · GA4: 과거 판이어도 서버와 똑같은 done이면 confirmedDone으로 알리고, 연결 카드나 결과 글이 달라진 done은 확인해 주지 않는다',t=>{
  const f=fixture(t);
  originSync(f,[]);
  const d=f.origin.createDirective(f.admin,{dept:'SHIFT',title:'끝난 지시'}).directive;
  f.advance(1000);originSync(f,[]);
  f.advance(1000);
  const first=originSync(f,[],{ackDirectiveIds:[d.id],directiveUpdates:[{id:d.id,status:'done',resultNote:'반영했어요.'}]});
  assert.deepEqual(first.updated,[d.id]);
  const saved=f.store.get('originDirectives',d.id);
  f.advance(1000);originSync(f,[]);
  // 엄격히 과거인 판에 같은 done(GA3)
  const past=new Date(f.now()-60000).toISOString();
  const same=f.origin.sync(f.robot,{version:1,generatedAt:past,cards:[],directiveUpdates:[{id:d.id,status:'done',resultNote:'반영했어요.'}]});
  assert.deepEqual(same.updated,[]);assert.deepEqual(same.confirmedDone,[d.id]);
  assert.equal(f.store.get('originDirectives',d.id).updatedAt,saved.updatedAt);
  // 연결 카드나 결과 글이 새로 다른 done은 확인해 주지 않는다(GA4), 과거 판이라 저장도 하지 않는다
  for(const extra of [{linkedCardId:'261207-SHIFT-new'},{resultNote:'다른 결과'}]){
    f.advance(1000);
    const diff=f.origin.sync(f.robot,{version:1,generatedAt:past,cards:[],directiveUpdates:[{id:d.id,status:'done',resultNote:'반영했어요.',...extra}]});
    assert.deepEqual(diff.confirmedDone,[]);assert.deepEqual(diff.updated,[]);
  }
  // 새 판이면 달라진 연결 카드를 반영하고, 그다음 같은 값은 확인해 준다
  f.advance(1000);
  const fresh=originSync(f,[],{directiveUpdates:[{id:d.id,status:'done',linkedCardId:'261207-SHIFT-new'}]});
  assert.deepEqual(fresh.updated,[d.id]);assert.deepEqual(fresh.confirmedDone,[]);
  f.advance(1000);
  assert.deepEqual(originSync(f,[],{directiveUpdates:[{id:d.id,status:'done',linkedCardId:'261207-SHIFT-new'}]}).confirmedDone,[d.id]);
});

test('r5 카본 A2 · r6: 유호님께 카드의 활성 슬롯에 남은 옛 applied는 판에서 빠졌다 돌아오거나, 지문이 바뀌거나, older 판 결과 뒤 새 판이 오거나, 같은 sync에 approve 결과와 같은 지문으로 돌아오면 비우고 이력은 남긴다',t=>{
  const applied=(f,status='기획됨')=>{
    const id=originCard().id;
    originSync(f,[originCard()]);
    const act=f.origin.decideCard(f.admin,{cardId:id,designFingerprint:'abcdef123456',decision:'approve'}).action;
    f.advance(1000);originSync(f,[originCard()]);
    f.advance(1000);originSync(f,[originCard({status})],{actionResults:[{actionId:act.actionId,status:'applied'}]});
    return act;
  };
  const unlocked=(f,label)=>{
    assert.equal(f.store.get('originCardActions',originCard().id),null,label);
    const card=f.origin.workspace(f.admin).cards.find(c=>c.id===originCard().id);
    assert.equal(card.action,null,label);assert.deepEqual(card.decisions,['approve','hold','revise'],label);
  };
  // ① 판에서 빠졌다가 유호님께로 돌아옴
  {
    const f=fixture(t);applied(f);
    assert.equal(f.store.get('originCardActions',originCard().id).appliedStatus,'applied');
    f.advance(1000);originSync(f,[]);
    assert.equal(f.store.get('originCardActions',originCard().id).appliedStatus,'applied');
    f.advance(1000);originSync(f,[originCard()]);
    unlocked(f,'빠졌다 돌아옴');
  }
  // ② 유호님께 상태에서 지문이 바뀜(같은 sync에 결과가 오지 않은 옛 applied)
  {
    const f=fixture(t);
    const id=originCard().id;
    originSync(f,[originCard()]);
    const act=f.origin.decideCard(f.admin,{cardId:id,designFingerprint:'abcdef123456',decision:'approve'}).action;
    f.advance(1000);originSync(f,[originCard()]);
    // older 판으로 결과만 오면 이력에는 applied를 남기되, 새 판에서 재상정이 확인될 때까지 슬롯을 유지한다(r7 GA2)
    f.advance(1000);
    f.origin.sync(f.robot,{version:1,generatedAt:new Date(f.now()-60000).toISOString(),cards:[originCard()],actionResults:[{actionId:act.actionId,status:'applied'}]});
    assert.equal(f.store.get('originCardActions',id).appliedStatus,'applied','older 판 결과는 슬롯 유지');
    assert.equal(f.store.get('originCardActionHistory',act.actionId).appliedStatus,'applied');
    f.advance(1000);originSync(f,[originCard()]);
    assert.equal(f.store.get('originCardActions',id),null,'새 판 재상정 확인 뒤 열림');
    f.advance(1000);originSync(f,[originCard({designFingerprint:'fedcba654321'})]);
    assert.equal(f.store.get('originCardActions',id),null,'지문이 바뀌어도 열린 채');
    assert.equal(f.store.get('originCardActionHistory',act.actionId).appliedStatus,'applied','이력은 그대로');
    const card=f.origin.workspace(f.admin).cards.find(c=>c.id===id);
    assert.equal(card.action,null);assert.deepEqual(card.decisions,['approve','hold','revise']);
  }
  // ③ 한 sync 안에 approve applied 결과와 같은 지문의 유호님께 판이 함께 옴
  {
    const f=fixture(t);const act=applied(f,'유호님께');
    unlocked(f,'같은 sync 재상정');
    assert.equal(f.store.get('originCardActionHistory',act.actionId).appliedStatus,'applied');
  }
  // ① · ③ 모두 이력은 actionId로 남는다
  {
    const f=fixture(t);const act=applied(f);
    f.advance(1000);originSync(f,[]);
    f.advance(1000);originSync(f,[originCard()]);
    assert.equal(f.store.get('originCardActionHistory',act.actionId).appliedStatus,'applied');
  }
});

// r6: 결정 이력(originCardActionHistory, actionId)과 지금 결재 슬롯(originCardActions, cardId)을 나눈다.
const originHistory=(f,actionId)=>f.store.get('originCardActionHistory',actionId);
const originOpen=(f,label,id=originCard().id)=>{
  assert.equal(f.store.get('originCardActions',id),null,label);
  const card=f.origin.workspace(f.admin).cards.find(c=>c.id===id);
  assert.equal(card.action,null,label);assert.deepEqual(card.decisions,['approve','hold','revise'],label);
  assert.equal(f.origin.badgeCount(f.admin).pending,1,label);
};

test('r6 GA1 · A1 · A4: 설계중 revise applied와 같은 지문 유호님께 승격이 한 sync로 오면 이력에 applied를 영구 보존하고 활성 슬롯은 비워 결재 단추를 연다',t=>{
  const f=fixture(t);
  const draft=originCard({id:'261207-LAB-draft',status:'설계중',designFingerprint:'0123456789ab'});
  originSync(f,[draft]);
  const revise=f.origin.decideCard(f.admin,{cardId:draft.id,designFingerprint:'0123456789ab',decision:'revise',note:'색을 바꿔 주세요'}).action;
  assert.equal(originHistory(f,revise.actionId).dispatchedAt,null);
  f.advance(1000);originSync(f,[draft]);
  assert.ok(originHistory(f,revise.actionId).dispatchedAt,'처음 내려보낼 때 이력에도 dispatchedAt을 적는다');
  assert.equal(originHistory(f,revise.actionId).dispatchedAt,f.store.get('originCardActions',draft.id).dispatchedAt);
  f.advance(1000);
  const out=originSync(f,[{...draft,status:'유호님께'}],{actionResults:[{actionId:revise.actionId,status:'applied',resultNote:'색을 바꿨어요.'}]});
  assert.deepEqual(out.results,[{actionId:revise.actionId,accepted:true}]);
  const history=originHistory(f,revise.actionId);
  assert.equal(history.appliedStatus,'applied');assert.equal(history.decision,'revise');assert.equal(history.closedBy,'pc');assert.equal(history.resultNote,'색을 바꿨어요.');
  originOpen(f,'승격 한 sync',draft.id);
  const ws=f.origin.workspace(f.admin);
  const row=ws.actionHistory.find(a=>a.actionId===revise.actionId);
  assert.equal(row.appliedStatus,'applied');assert.equal('closedBy' in row,false);
  assert.ok(ws.cardActions.every(a=>a.actionId!==revise.actionId));
  // 다음 판이 와도 이력은 남는다
  f.advance(1000);originSync(f,[{...draft,status:'유호님께'}]);
  assert.equal(originHistory(f,revise.actionId).appliedStatus,'applied');
});

test('r6 GA2 · GA5 · A1 · A2: 서버가 닫은 결정의 늦은 applied는 같은 지문 · 새 지문 재상정 모두(older 판 · 최신 판) 이력에 실제 applied로 남고 활성 슬롯은 잠그지 않는다',t=>{
  for(const fingerprint of ['abcdef123456','fedcba654321'])for(const mode of ['current','older']){
    const label=`${fingerprint} ${mode}`;
    const f=fixture(t);
    const id=originCard().id;
    originSync(f,[originCard()]);
    const approve=f.origin.decideCard(f.admin,{cardId:id,designFingerprint:'abcdef123456',decision:'approve'}).action;
    f.advance(1000);originSync(f,[originCard()]);
    f.advance(1000);originSync(f,[originCard({status:'설계중'})]);
    assert.equal(f.store.get('originCardActions',id).closedBy,'server',label);
    assert.equal(originHistory(f,approve.actionId).appliedStatus,'stale_fingerprint',label);
    assert.equal(originHistory(f,approve.actionId).closedBy,'server',label);
    f.advance(1000);originSync(f,[originCard({designFingerprint:fingerprint})]);
    f.advance(1000);
    const body={version:1,generatedAt:mode==='older'?new Date(f.now()-60000).toISOString():f.iso(),cards:[originCard({designFingerprint:fingerprint})],pullPending:false,
      actionResults:[{actionId:approve.actionId,status:'applied',resultNote:'기획됨으로 옮겼어요.'}]};
    const late=f.origin.sync(f.robot,body);
    assert.equal(late.stored,mode==='current',label);
    assert.deepEqual(late.results,[{actionId:approve.actionId,accepted:true}],label);
    const history=originHistory(f,approve.actionId);
    assert.equal(history.appliedStatus,'applied',label);assert.equal(history.closedBy,'pc',label);assert.equal(history.resultNote,'기획됨으로 옮겼어요.',label);
    assert.equal(f.store.get('originCardActions',id),null,label);
    const card=f.origin.workspace(f.admin).cards.find(c=>c.id===id);
    assert.equal(card.action,null,label);assert.deepEqual(card.decisions,['approve','hold','revise'],label);
    assert.equal(f.origin.badgeCount(f.admin).pending,1,label);
    // 같은 actionId 재덮어쓰기는 막힌다
    f.advance(1000);
    assert.deepEqual(originSync(f,[originCard({designFingerprint:fingerprint})],{pullPending:false,actionResults:[{actionId:approve.actionId,status:'failed'}]}).results,[{actionId:approve.actionId,accepted:false}],label);
    assert.equal(originHistory(f,approve.actionId).appliedStatus,'applied',label);
    assert.notEqual(f.origin.decideCard(f.admin,{cardId:id,designFingerprint:fingerprint,decision:'approve'}).action.actionId,approve.actionId);
  }
  // 그사이 새 결정이 슬롯에 들어왔으면 슬롯은 그대로 두고 이력에만 옛 결정의 실제 결과를 적는다
  const f=fixture(t);
  const id=originCard().id;
  originSync(f,[originCard()]);
  const old=f.origin.decideCard(f.admin,{cardId:id,designFingerprint:'abcdef123456',decision:'approve'}).action;
  f.advance(1000);originSync(f,[originCard()]);
  f.advance(1000);originSync(f,[originCard({status:'설계중'})]);
  f.advance(1000);originSync(f,[originCard()]);
  const fresh=f.origin.decideCard(f.admin,{cardId:id,designFingerprint:'abcdef123456',decision:'hold'}).action;
  f.advance(1000);
  assert.deepEqual(originSync(f,[originCard()],{pullPending:false,actionResults:[{actionId:old.actionId,status:'applied'}]}).results,[{actionId:old.actionId,accepted:true}]);
  assert.equal(originHistory(f,old.actionId).appliedStatus,'applied');
  const slot=f.store.get('originCardActions',id);
  assert.equal(slot.actionId,fresh.actionId);assert.equal(slot.appliedStatus,null);
  assert.equal(f.origin.workspace(f.admin).cards.find(c=>c.id===id).action.actionId,fresh.actionId);
  assert.deepEqual(new Set(f.origin.workspace(f.admin).actionHistory.map(a=>a.actionId)),new Set([old.actionId,fresh.actionId]));
});

test('r6 GA3 · A3 · GA6: 유호님께에서 유호님께로 같은 지문인 approve · hold applied는 이력에 보존하고 활성 슬롯을 비워 결재 단추를 연다',t=>{
  for(const decision of ['approve','hold','revise']){
    const f=fixture(t);
    const id=originCard().id;
    originSync(f,[originCard()]);
    const act=f.origin.decideCard(f.admin,{cardId:id,designFingerprint:'abcdef123456',decision,note:decision==='revise'?'고쳐 주세요':undefined}).action;
    f.advance(1000);originSync(f,[originCard()]);
    f.advance(1000);
    assert.deepEqual(originSync(f,[originCard()],{actionResults:[{actionId:act.actionId,status:'applied'}]}).results,[{actionId:act.actionId,accepted:true}]);
    assert.equal(originHistory(f,act.actionId).appliedStatus,'applied',decision);
    assert.equal(originHistory(f,act.actionId).decision,decision);
    originOpen(f,decision);
    assert.equal(f.origin.workspace(f.admin).actionHistory[0].actionId,act.actionId);
  }
});

test('r6 GA7 · A4: 이전 지문 revise applied 뒤 새 지문으로 재상정되고 다음 판이 와도 이력은 actionId로 영구 보존된다',t=>{
  const f=fixture(t);
  const draft=originCard({id:'261207-LAB-draft',status:'설계중',designFingerprint:'0123456789ab'});
  originSync(f,[draft]);
  const revise=f.origin.decideCard(f.admin,{cardId:draft.id,designFingerprint:'0123456789ab',decision:'revise',note:'색을 바꿔 주세요'}).action;
  f.advance(1000);originSync(f,[draft]);
  f.advance(1000);originSync(f,[draft],{actionResults:[{actionId:revise.actionId,status:'applied'}]});
  assert.equal(f.store.get('originCardActions',draft.id).appliedStatus,'applied','설계중에서는 슬롯에 결과를 보여 준다');
  f.advance(1000);originSync(f,[{...draft,status:'유호님께',designFingerprint:'aaaabbbbcccc'}]);
  originOpen(f,'새 지문 재상정',draft.id);
  for(let k=0;k<3;k++){f.advance(1000);originSync(f,[{...draft,status:'유호님께',designFingerprint:'aaaabbbbcccc'}]);}
  const history=originHistory(f,revise.actionId);
  assert.equal(history.appliedStatus,'applied');assert.equal(history.designFingerprint,'0123456789ab');
  assert.equal(f.origin.workspace(f.admin).actionHistory.find(a=>a.actionId===revise.actionId).appliedStatus,'applied');
  // 새 결정을 남기고 되돌리면(미전달) 슬롯과 이력에서 함께 지운다
  const fresh=f.origin.decideCard(f.admin,{cardId:draft.id,designFingerprint:'aaaabbbbcccc',decision:'approve'}).action;
  assert.ok(originHistory(f,fresh.actionId));
  f.origin.cancelCardAction(f.admin,{cardId:draft.id,actionId:fresh.actionId});
  assert.equal(originHistory(f,fresh.actionId),null);assert.equal(f.store.get('originCardActions',draft.id),null);
  assert.equal(originHistory(f,revise.actionId).appliedStatus,'applied');
  // 미전달 결정이 카드 변경으로 정리되면 이력에서도 지운다
  const gone=f.origin.decideCard(f.admin,{cardId:draft.id,designFingerprint:'aaaabbbbcccc',decision:'hold'}).action;
  f.advance(1000);originSync(f,[{...draft,status:'기획됨',designFingerprint:'aaaabbbbcccc'}],{pullPending:false});
  assert.equal(originHistory(f,gone.actionId),null);
});

test('r6 GA10 · A6: ACK 전 진행 갱신은 보류해 두었다가 다음 sync에 ACK만 와도 반영하고, 새 판이 ACK만 먼저 확정한 뒤 과거 판 재시도가 와도 첫 진행 갱신을 반영한다',t=>{
  const f=fixture(t);
  originSync(f,[]);
  const d=f.origin.createDirective(f.admin,{dept:'SHIFT',title:'보류 갱신'}).directive;
  f.advance(1000);
  assert.deepEqual(originSync(f,[]).pendingDirectives.map(x=>x.id),[d.id]);
  // ACK 전 building + linkedCardId: queued 유지 · 재전달(r2 GA3), updated에는 싣지 않는다
  f.advance(1000);
  const t1=f.iso();
  const early=originSync(f,[],{directiveUpdates:[{id:d.id,status:'building',linkedCardId:'261207-SHIFT-quote-calc'}]});
  assert.deepEqual(early.updated,[]);assert.deepEqual(early.pendingDirectives.map(x=>x.id),[d.id]);
  let doc=f.store.get('originDirectives',d.id);
  assert.equal(doc.status,'queued');assert.equal(doc.syncedAt,null);assert.equal(doc.linkedCardId,'');
  const view=f.origin.workspace(f.admin).directives.find(x=>x.id===d.id);
  assert.equal(view.status,'queued');assert.equal('stagedUpdate' in view,false);
  // 다음 sync에 ackDirectiveIds만 와도 보류한 갱신이 반영된다
  f.advance(1000);
  const ack=originSync(f,[],{ackDirectiveIds:[d.id]});
  assert.deepEqual(ack.acked,[d.id]);assert.deepEqual(ack.updated,[d.id]);assert.deepEqual(ack.pendingDirectives,[]);
  doc=f.store.get('originDirectives',d.id);
  assert.equal(doc.status,'building');assert.equal(doc.linkedCardId,'261207-SHIFT-quote-calc');assert.ok(doc.syncedAt);
  assert.equal(doc.statusUpdatedMs,Date.parse(t1));assert.equal('stagedUpdate' in doc,false);
  // 보류된 판보다 과거 판이 다시 와도 되돌리지 않는다
  f.advance(1000);
  assert.deepEqual(f.origin.sync(f.robot,{version:1,generatedAt:new Date(Date.parse(t1)-1000).toISOString(),cards:[],directiveUpdates:[{id:d.id,status:'planned'}]}).updated,[]);
  assert.equal(f.store.get('originDirectives',d.id).status,'building');

  // 새 판 T2가 ACK만 먼저 확정한 뒤 과거 판 T1의 ACK + 진행 갱신 재시도가 온다
  const e=f.origin.createDirective(f.admin,{dept:'LAB',title:'재시도 갱신'}).directive;
  f.advance(1000);originSync(f,[]);
  f.advance(1000);
  const p1=f.iso();
  f.advance(1000);
  const t2=originSync(f,[],{ackDirectiveIds:[e.id]});
  assert.deepEqual(t2.acked,[e.id]);assert.deepEqual(t2.updated,[]);
  assert.equal(f.store.get('originDirectives',e.id).status,'synced');
  f.advance(1000);
  const retry=f.origin.sync(f.robot,{version:1,generatedAt:p1,cards:[],ackDirectiveIds:[e.id],directiveUpdates:[{id:e.id,status:'building',linkedCardId:'261207-LAB-retry'}]});
  assert.equal(retry.reason,'older');assert.deepEqual(retry.acked,[]);assert.deepEqual(retry.updated,[e.id]);
  doc=f.store.get('originDirectives',e.id);
  assert.equal(doc.status,'building');assert.equal(doc.linkedCardId,'261207-LAB-retry');assert.equal(doc.statusUpdatedMs,Date.parse(p1));
  // 한 번 반영된 뒤의 과거 판은 다시 막힌다
  f.advance(1000);
  assert.deepEqual(f.origin.sync(f.robot,{version:1,generatedAt:p1,cards:[],directiveUpdates:[{id:e.id,status:'planned'}]}).updated,[]);
  assert.equal(f.store.get('originDirectives',e.id).status,'building');
});

test('r6 GA4 · GA9 · GA12 · A5 · A7: 쿼리의 &에서 끝나는 내부 API 주소는 받고, 디렉터리 이름에 공백이 든 절대 경로는 몇 단이든 400이다',t=>{
  const f=fixture(t);
  const allowed=['https://example.com/view?next=/api/ops-cockpit&mode=summary','http://host.test/var/tmp/z','/api/ops-cockpit','/api/ops-cockpit.','2 / 8','슬롯 2/8 사용 중',
    '정상 동작 중이에요.','a/var/b','수집/분석/게시','타이머 3개 중 1개 멈춤 (collect.timer)','https://example.com/opt/x/y'];
  for(const value of allowed)assert.doesNotThrow(()=>assertNoSecrets({note:value}),value);
  const blocked=['/공유 자료/홍길동 계약서.pdf','/공유 자료/홍길동_계약서.pdf','/공유 자료/홍길동 폴더/계약서.pdf','/data 공유/홍길동_계약서.pdf',
    '/data 공유/팀 자료/홍길동/계약서.pdf','/data 공유/고객 자료/홍길동 계약서.pdf','//My Drive/Shared Drives/유호/계약서.pdf',
    'https://example.com/view?file=/home/홍길동/계약서.pdf','https://example.com/a#/data/홍길동/x','https://example.com/view?next=/api/ops-cockpit&file=/data 공유/홍길동_계약서.pdf'];
  for(const value of blocked)assert.throws(()=>assertNoSecrets({note:value}),{status:400,code:'SYNK_COCKPIT_SECRET_BLOCKED'},value);
  f.advance(1000);
  assert.equal(cockpitSync(f,{servers:[{id:'synk-auto-1',status:'running',summary:'요약 https://example.com/view?next=/api/ops-cockpit&mode=summary'}]}).stored,true);
  f.advance(1000);
  for(const value of blocked.slice(0,7))assert.throws(()=>cockpitSync(f,{servers:[{id:'synk-auto-1',status:'running',summary:value}]}),{status:400,code:'SYNK_COCKPIT_SECRET_BLOCKED'},value);
});

test('r7 A1 · GA4: 내부 API 주소 뒤에 문장부호와 경로가 이어지면 앞부분만 가리지 않고 400, 끝맺는 문장부호 · 괄호 · 쿼리의 &는 받는다',t=>{
  const f=fixture(t);
  const allowed=['/api/ops-cockpit','/api/ops-cockpit.','(/api/ops-cockpit)','https://example.com/view?next=/api/ops-cockpit&mode=summary',
    '확인: /api/ops-cockpit, 그리고 /api/ops-cockpit/status!'];
  for(const value of allowed)assert.doesNotThrow(()=>assertNoSecrets({note:value}),value);
  const blocked=['/api/v1.0/홍길동/계약서.pdf','/api/reports.backup/홍길동/계약서.pdf','/api/ops-cockpit.bak/홍길동/계약서.pdf','/api/v1)/홍길동_계약서.pdf'];
  for(const value of blocked)assert.throws(()=>assertNoSecrets({note:value}),{status:400,code:'SYNK_COCKPIT_SECRET_BLOCKED'},value);
  f.advance(1000);
  for(const value of blocked)assert.throws(()=>cockpitSync(f,{servers:[{id:'synk-auto-1',status:'running',summary:value}]}),{status:400,code:'SYNK_COCKPIT_SECRET_BLOCKED'},value);
  assert.equal(cockpitSync(f,{servers:[{id:'synk-auto-1',status:'running',summary:'(/api/ops-cockpit)'}]}).stored,true);
});

test('r7 GA1 · GA7 · GA11: 이력 없이 구판 슬롯에만 남은 applied는 유호님께 새 판이 오면 비우기 전에 이력으로 옮겨 보존한다',t=>{
  for(const fingerprint of ['0123456789ab','aaaabbbbcccc']){
    const f=fixture(t);
    const draft=originCard({id:'261207-LAB-legacy',status:'설계중',designFingerprint:'0123456789ab'});
    originSync(f,[draft]);
    const actionId='11111111-2222-4333-8444-555555555555';
    // r5 이전 판: originCardActions 슬롯에만 결과가 있고 originCardActionHistory에는 없다
    const legacy={actionId,cardId:draft.id,cardTitle:draft.title,cardStatus:'설계중',designFingerprint:'0123456789ab',decision:'revise',note:'색을 바꿔 주세요',
      decidedAt:f.iso(),decidedBy:f.admin.id,dispatchedAt:f.iso(),appliedStatus:'applied',appliedAt:f.iso(),resultNote:'색을 바꿨어요.'};
    f.store.put('originCardActions',draft.id,legacy);
    assert.equal(originHistory(f,actionId),null,fingerprint);
    f.advance(1000);originSync(f,[{...draft,status:'유호님께',designFingerprint:fingerprint}]);
    const history=originHistory(f,actionId);
    assert.ok(history,fingerprint);
    assert.equal(history.appliedStatus,'applied',fingerprint);assert.equal(history.decision,'revise',fingerprint);
    assert.equal(history.resultNote,'색을 바꿨어요.',fingerprint);assert.equal(history.designFingerprint,'0123456789ab',fingerprint);
    originOpen(f,fingerprint,draft.id);
    assert.equal(f.origin.workspace(f.admin).actionHistory.find(a=>a.actionId===actionId).appliedStatus,'applied',fingerprint);
    // 다음 판이 와도 이력은 남는다
    f.advance(1000);originSync(f,[{...draft,status:'유호님께',designFingerprint:fingerprint}]);
    assert.equal(originHistory(f,actionId).appliedStatus,'applied',fingerprint);
  }
  // 이미 이력이 있으면 덮어쓰지 않는다
  const f=fixture(t);
  const id=originCard().id;
  originSync(f,[originCard()]);
  const act=f.origin.decideCard(f.admin,{cardId:id,designFingerprint:'abcdef123456',decision:'approve'}).action;
  f.advance(1000);originSync(f,[originCard()]);
  f.advance(1000);originSync(f,[originCard({status:'기획됨'})],{actionResults:[{actionId:act.actionId,status:'applied',resultNote:'PC 결과'}]});
  f.store.put('originCardActions',id,{...f.store.get('originCardActions',id),resultNote:'슬롯 사본'});
  f.advance(1000);originSync(f,[originCard()]);
  assert.equal(f.store.get('originCardActions',id),null);
  assert.equal(originHistory(f,act.actionId).resultNote,'PC 결과');
});

test('r7 GA2: 현재 회차 결정의 applied가 older 판으로만 오면 이력에 남기고 슬롯도 지켜 같은 회차 중복 결재를 막고, 새 판 재상정 확인 뒤에 연다',t=>{
  for(const decision of ['approve','hold']){
    const f=fixture(t);
    const id=originCard().id;
    originSync(f,[originCard()]);
    const act=f.origin.decideCard(f.admin,{cardId:id,designFingerprint:'abcdef123456',decision}).action;
    f.advance(1000);
    assert.deepEqual(originSync(f,[originCard()]).pendingCardActions.map(a=>a.actionId),[act.actionId],decision);
    f.advance(1000);
    const late=f.origin.sync(f.robot,{version:1,generatedAt:new Date(f.now()-60000).toISOString(),cards:[originCard()],pullPending:false,
      actionResults:[{actionId:act.actionId,status:'applied',resultNote:'반영했어요.'}]});
    assert.equal(late.stored,false,decision);assert.equal(late.reason,'older',decision);
    assert.deepEqual(late.results,[{actionId:act.actionId,accepted:true}],decision);
    const history=originHistory(f,act.actionId);
    assert.equal(history.appliedStatus,'applied',decision);assert.equal(history.closedBy,'pc',decision);assert.equal(history.resultNote,'반영했어요.',decision);
    const slot=f.store.get('originCardActions',id);
    assert.equal(slot.actionId,act.actionId,decision);assert.equal(slot.appliedStatus,'applied',decision);
    const card=f.origin.workspace(f.admin).cards.find(c=>c.id===id);
    assert.equal(card.action.actionId,act.actionId,decision);assert.equal(card.action.appliedStatus,'applied',decision);
    // 같은 결과를 다시 보내도 받지 않는다
    f.advance(1000);
    assert.deepEqual(f.origin.sync(f.robot,{version:1,generatedAt:new Date(f.now()-60000).toISOString(),cards:[originCard()],pullPending:false,
      actionResults:[{actionId:act.actionId,status:'applied'}]}).results,[{actionId:act.actionId,accepted:false}],decision);
    assert.equal(f.store.get('originCardActions',id).appliedStatus,'applied',decision);
    // 새 판에서 유호님께 재상정이 확인되면 이력을 지킨 채 슬롯을 비운다
    f.advance(1000);originSync(f,[originCard()]);
    originOpen(f,decision);
    assert.equal(originHistory(f,act.actionId).appliedStatus,'applied',decision);
  }
  // 서버가 닫은 결정의 늦은 applied는 older 판이어도 슬롯을 비운다
  const f=fixture(t);
  const id=originCard().id;
  originSync(f,[originCard()]);
  const act=f.origin.decideCard(f.admin,{cardId:id,designFingerprint:'abcdef123456',decision:'approve'}).action;
  f.advance(1000);originSync(f,[originCard()]);
  f.advance(1000);originSync(f,[originCard({status:'설계중'})]);
  assert.equal(f.store.get('originCardActions',id).closedBy,'server');
  f.advance(1000);originSync(f,[originCard()]);
  f.advance(1000);
  const late=f.origin.sync(f.robot,{version:1,generatedAt:new Date(f.now()-60000).toISOString(),cards:[originCard()],pullPending:false,
    actionResults:[{actionId:act.actionId,status:'applied'}]});
  assert.equal(late.reason,'older');assert.deepEqual(late.results,[{actionId:act.actionId,accepted:true}]);
  assert.equal(originHistory(f,act.actionId).appliedStatus,'applied');
  originOpen(f,'서버가 닫은 결정');
});

test('r7 GA3 · GA9 · GA13: ACK 때 보류 갱신과 같은 요청의 진행 갱신을 시각 순으로 합치고, 보류 시각보다 새 과거 판 재시도는 반영하되 정식 갱신 뒤 과거 판은 막는다',t=>{
  // ① T 판 ACK 없이 building → 같은 T 판에 ACK + linkedCardId 재시도
  {
    const f=fixture(t);
    originSync(f,[]);
    const d=f.origin.createDirective(f.admin,{dept:'SHIFT',title:'같은 판 재시도'}).directive;
    f.advance(1000);originSync(f,[]);
    f.advance(1000);
    const T=f.iso();
    assert.deepEqual(f.origin.sync(f.robot,{version:1,generatedAt:T,cards:[],directiveUpdates:[{id:d.id,status:'building'}]}).updated,[]);
    assert.equal(f.store.get('originDirectives',d.id).stagedUpdate.status,'building');
    f.advance(1000);
    const retry=f.origin.sync(f.robot,{version:1,generatedAt:T,cards:[],ackDirectiveIds:[d.id],directiveUpdates:[{id:d.id,linkedCardId:'261207-SHIFT-quote-calc'}]});
    assert.deepEqual(retry.acked,[d.id]);assert.deepEqual(retry.updated,[d.id]);
    const doc=f.store.get('originDirectives',d.id);
    assert.equal(doc.status,'building');assert.equal(doc.linkedCardId,'261207-SHIFT-quote-calc');assert.ok(doc.syncedAt);
    assert.equal(doc.statusUpdatedMs,Date.parse(T));assert.equal('stagedUpdate' in doc,false);
    const view=f.origin.workspace(f.admin).directives.find(x=>x.id===d.id);
    assert.equal(view.status,'building');assert.equal(view.linkedCardId,'261207-SHIFT-quote-calc');
    assert.equal('statusUpdatedFromStaged' in view,false);assert.equal('stagedUpdate' in view,false);
  }
  // ② 같은 요청의 진행 갱신이 보류값보다 과거면 보류값이 위에 남는다
  {
    const f=fixture(t);
    originSync(f,[]);
    const d=f.origin.createDirective(f.admin,{dept:'SHIFT',title:'시각 순 병합'}).directive;
    f.advance(1000);originSync(f,[]);
    f.advance(1000);const T0=f.iso();
    f.advance(1000);const T1=f.iso();
    f.origin.sync(f.robot,{version:1,generatedAt:T1,cards:[],directiveUpdates:[{id:d.id,status:'reviewing'}]});
    f.advance(1000);
    const out=f.origin.sync(f.robot,{version:1,generatedAt:T0,cards:[],ackDirectiveIds:[d.id],directiveUpdates:[{id:d.id,status:'building',linkedCardId:'261207-SHIFT-old'}]});
    assert.deepEqual(out.updated,[d.id]);
    const doc=f.store.get('originDirectives',d.id);
    assert.equal(doc.status,'reviewing');assert.equal(doc.linkedCardId,'261207-SHIFT-old');assert.equal(doc.statusUpdatedMs,Date.parse(T1));
  }
  // ③ T0 보류 → T2 ACK만 확정 → T1 재시도 반영 → T2 정식 done 뒤 T1 과거 판 차단
  {
    const f=fixture(t);
    originSync(f,[]);
    const d=f.origin.createDirective(f.admin,{dept:'LAB',title:'보류 출처 재시도'}).directive;
    f.advance(1000);originSync(f,[]);
    f.advance(1000);const T0=f.iso();
    f.origin.sync(f.robot,{version:1,generatedAt:T0,cards:[],directiveUpdates:[{id:d.id,status:'building'}]});
    f.advance(1000);const T1=f.iso();
    f.advance(1000);const T2=f.iso();
    const ack=f.origin.sync(f.robot,{version:1,generatedAt:T2,cards:[],ackDirectiveIds:[d.id]});
    assert.deepEqual(ack.acked,[d.id]);assert.deepEqual(ack.updated,[d.id]);
    let doc=f.store.get('originDirectives',d.id);
    assert.equal(doc.status,'building');assert.equal(doc.statusUpdatedMs,Date.parse(T0));assert.equal(doc.statusUpdatedFromStaged,true);
    f.advance(1000);
    const retry=f.origin.sync(f.robot,{version:1,generatedAt:T1,cards:[],ackDirectiveIds:[d.id],directiveUpdates:[{id:d.id,status:'building',linkedCardId:'261207-LAB-retry'}]});
    assert.equal(retry.reason,'older');assert.deepEqual(retry.updated,[d.id]);
    doc=f.store.get('originDirectives',d.id);
    assert.equal(doc.status,'building');assert.equal(doc.linkedCardId,'261207-LAB-retry');assert.equal(doc.statusUpdatedMs,Date.parse(T1));
    // 보류값보다 과거인 판은 여전히 막힌다
    f.advance(1000);
    assert.deepEqual(f.origin.sync(f.robot,{version:1,generatedAt:T0,cards:[],directiveUpdates:[{id:d.id,status:'planned'}]}).updated,[]);
    // T2 정식 done
    f.advance(1000);
    const done=f.origin.sync(f.robot,{version:1,generatedAt:T2,cards:[],directiveUpdates:[{id:d.id,status:'done',resultNote:'끝냈어요.'}]});
    assert.deepEqual(done.updated,[d.id]);
    doc=f.store.get('originDirectives',d.id);
    assert.equal(doc.status,'done');assert.equal(doc.statusUpdatedMs,Date.parse(T2));assert.equal(doc.statusUpdatedFromStaged,false);
    // 정식 갱신 뒤 T1 과거 판은 되돌리지 못한다
    f.advance(1000);
    assert.deepEqual(f.origin.sync(f.robot,{version:1,generatedAt:T1,cards:[],directiveUpdates:[{id:d.id,status:'building',linkedCardId:'261207-LAB-retry'}]}).updated,[]);
    doc=f.store.get('originDirectives',d.id);
    assert.equal(doc.status,'done');assert.equal(doc.resultNote,'끝냈어요.');
  }
});

// ── r8: 회사 서버 6건 ──

// 지시 하나를 만들고 PC가 받아 간(dispatchedAt) 상태까지 만든다.
const r8Directive=(f,title)=>{
  originSync(f,[]);
  const d=f.origin.createDirective(f.admin,{dept:'LAB',title}).directive;
  f.advance(1000);originSync(f,[]);
  return d;
};
// 앞으로 쓸 판 시각을 미리 정하고 그 뒤로 시계를 옮겨 모두 과거 시각이 되게 한다.
const r8Times=(f,n)=>{const out=[];for(let i=0;i<n;i++){f.advance(1000);out.push(f.iso());}f.advance(1000);return out;};

test('r8 GA1: 반영할 진행 필드가 없는 갱신 행(status:synced만)은 최초 ACK에 거짓 진행 시각을 찍지 않고, 보류값도 만들지 않는다',t=>{
  const f=fixture(t);
  const d=r8Directive(f,'빈 갱신 행');
  const [T0,T1,T2]=r8Times(f,3);
  // ACK 전 빈 갱신은 보류하지 않는다
  assert.deepEqual(f.origin.sync(f.robot,{version:1,generatedAt:T0,cards:[],directiveUpdates:[{id:d.id,status:'synced'}]}).updated,[]);
  assert.equal('stagedUpdate' in f.store.get('originDirectives',d.id),false);
  const ack=f.origin.sync(f.robot,{version:1,generatedAt:T2,cards:[],ackDirectiveIds:[d.id],directiveUpdates:[{id:d.id,status:'synced'}]});
  assert.deepEqual(ack.acked,[d.id]);assert.deepEqual(ack.updated,[]);
  let doc=f.store.get('originDirectives',d.id);
  assert.equal(doc.status,'synced');assert.ok(doc.syncedAt);
  assert.equal(Number.isFinite(doc.statusUpdatedMs),false);assert.equal('statusUpdatedAt' in doc,false);
  // 거짓 시각이 없으니 더 새 판이 ACK만 먼저 확정한 뒤 온 과거 판 첫 진행 갱신이 반영된다
  f.advance(1000);
  const late=f.origin.sync(f.robot,{version:1,generatedAt:T1,cards:[],directiveUpdates:[{id:d.id,status:'building'}]});
  assert.equal(late.reason,'older');assert.deepEqual(late.updated,[d.id]);
  doc=f.store.get('originDirectives',d.id);
  assert.equal(doc.status,'building');assert.equal(doc.statusUpdatedMs,Date.parse(T1));
});

test('r8 GA2: syncedAt 없는 구판 문서가 이미 진행 시각을 가졌으면 그보다 과거인 요청 갱신 · 보류값으로 덮지 않고 syncedAt만 확정한다',t=>{
  // ① 과거 요청 갱신과 과거 보류값은 무시한다
  {
    const f=fixture(t);
    const d=r8Directive(f,'구판 진행 시각');
    const [T0,T1,T2]=r8Times(f,3);
    const legacy={...f.store.get('originDirectives',d.id),status:'reviewing',linkedCardId:'261207-LAB-keep',resultNote:'',
      statusUpdatedAt:T2,statusUpdatedMs:Date.parse(T2),stagedUpdate:{status:'planned',generatedAt:T0,generatedMs:Date.parse(T0)}};
    delete legacy.syncedAt;
    f.store.put('originDirectives',d.id,legacy);
    const out=f.origin.sync(f.robot,{version:1,generatedAt:T1,cards:[],ackDirectiveIds:[d.id],directiveUpdates:[{id:d.id,status:'building',linkedCardId:'261207-LAB-old'}]});
    assert.deepEqual(out.acked,[d.id]);assert.deepEqual(out.updated,[]);
    const doc=f.store.get('originDirectives',d.id);
    assert.ok(doc.syncedAt);assert.equal(doc.status,'reviewing');assert.equal(doc.linkedCardId,'261207-LAB-keep');
    assert.equal(doc.statusUpdatedMs,Date.parse(T2));assert.equal(doc.statusUpdatedAt,T2);assert.equal('stagedUpdate' in doc,false);
  }
  // ② 같은 시각 요청도 기존 연결을 지키고, 더 새 요청은 반영한다
  for(const [label,offset,expectStatus,expectLink] of [['같은 시각',0,'reviewing','261207-LAB-keep'],['더 새 판',1000,'done','261207-LAB-new']]){
    const f=fixture(t);
    const d=r8Directive(f,'구판 진행 시각 '+label);
    const [T0]=r8Times(f,1);
    const legacy={...f.store.get('originDirectives',d.id),status:'reviewing',linkedCardId:'261207-LAB-keep',statusUpdatedAt:T0,statusUpdatedMs:Date.parse(T0)};
    delete legacy.syncedAt;
    f.store.put('originDirectives',d.id,legacy);
    const at=new Date(Date.parse(T0)+offset).toISOString();
    f.origin.sync(f.robot,{version:1,generatedAt:at,cards:[],ackDirectiveIds:[d.id],directiveUpdates:[{id:d.id,status:'done',linkedCardId:'261207-LAB-new'}]});
    const doc=f.store.get('originDirectives',d.id);
    assert.ok(doc.syncedAt,label);assert.equal(doc.status,expectStatus,label);assert.equal(doc.linkedCardId,expectLink,label);
    assert.equal(doc.statusUpdatedMs,Date.parse(at),label);
  }
});

test('r8 GA3 · 카본 A1: 보류 시각에 머문 지시를 최신 판이 같은 값으로 확인하면(sameDone · 바뀐 값 없음) 시각만 확정해 그 사이 늦은 과거 판의 역행을 막는다',t=>{
  for(const [label,stagedStatus,lateStatus] of [['sameDone','done','building'],['바뀐 값 없음','building','reviewing']]){
    const f=fixture(t);
    const d=r8Directive(f,'최신 판 확인 '+label);
    const [T0,T1,T2,T3]=r8Times(f,4);
    const stagedUpd={id:d.id,status:stagedStatus,...(stagedStatus==='done'?{resultNote:'끝냈어요.'}:{})};
    f.origin.sync(f.robot,{version:1,generatedAt:T0,cards:[],directiveUpdates:[stagedUpd]});
    f.origin.sync(f.robot,{version:1,generatedAt:T2,cards:[],ackDirectiveIds:[d.id]});
    let doc=f.store.get('originDirectives',d.id);
    assert.equal(doc.status,stagedStatus,label);assert.equal(doc.statusUpdatedMs,Date.parse(T0),label);assert.equal(doc.statusUpdatedFromStaged,true,label);
    const updatedAt=doc.updatedAt;
    f.advance(1000);
    const confirm=f.origin.sync(f.robot,{version:1,generatedAt:T3,cards:[],directiveUpdates:[stagedUpd]});
    assert.deepEqual(confirm.updated,[],label);
    assert.deepEqual(confirm.confirmedDone,stagedStatus==='done'?[d.id]:[],label);
    doc=f.store.get('originDirectives',d.id);
    assert.equal(doc.updatedAt,updatedAt,label);
    assert.equal(doc.statusUpdatedMs,Date.parse(T3),label);assert.equal(doc.statusUpdatedAt,T3,label);assert.equal(doc.statusUpdatedFromStaged,false,label);
    // T0 < T1 < T3 늦은 과거 판은 되돌리지 못한다
    f.advance(1000);
    const late=f.origin.sync(f.robot,{version:1,generatedAt:T1,cards:[],directiveUpdates:[{id:d.id,status:lateStatus}]});
    assert.equal(late.reason,'older',label);assert.deepEqual(late.updated,[],label);
    assert.equal(f.store.get('originDirectives',d.id).status,stagedStatus,label);
  }
  // 보류 출처가 아닌(정식) 진행 시각은 같은 값 확인으로 다시 쓰지 않는다
  const f=fixture(t);
  const d=r8Directive(f,'정식 시각');
  const [T0,T1]=r8Times(f,2);
  f.origin.sync(f.robot,{version:1,generatedAt:T0,cards:[],ackDirectiveIds:[d.id],directiveUpdates:[{id:d.id,status:'building'}]});
  const before=f.store.get('originDirectives',d.id);
  assert.equal(before.statusUpdatedFromStaged,false);
  f.advance(1000);
  f.origin.sync(f.robot,{version:1,generatedAt:T1,cards:[],directiveUpdates:[{id:d.id,status:'building'}]});
  assert.deepEqual(f.store.get('originDirectives',d.id),before);
});

test('r8 GA4: 정상 내부 API 주소 뒤 ?쿼리 시작은 경계로 받아 200이고, 쿼리 안의 로컬 경로는 그대로 400이다',t=>{
  const f=fixture(t);
  const allowed=['/api/creative-research?includeArchived=1','/api/ops-cockpit','/api/ops-cockpit.','(/api/ops-cockpit)',
    'https://example.com/view?next=/api/ops-cockpit&mode=summary','확인: /api/creative-research?includeArchived=1&limit=20 끝'];
  for(const value of allowed)assert.doesNotThrow(()=>assertNoSecrets({note:value}),value);
  const blocked=['/api/creative-research?file=/home/홍길동/계약서.pdf','/api/creative-research?file=/data 공유/홍길동_계약서.pdf',
    '/api/v1.0/홍길동/계약서.pdf','/api/reports.backup/홍길동/계약서.pdf','/api/v1)/홍길동_계약서.pdf','/api/ops-cockpit?/home/홍길동/계약서.pdf'];
  for(const value of blocked)assert.throws(()=>assertNoSecrets({note:value}),{status:400,code:'SYNK_COCKPIT_SECRET_BLOCKED'},value);
  f.advance(1000);
  assert.equal(cockpitSync(f,{servers:[{id:'synk-auto-1',status:'running',summary:'조회 /api/creative-research?includeArchived=1'}]}).stored,true);
  for(const value of blocked){f.advance(1000);assert.throws(()=>cockpitSync(f,{servers:[{id:'synk-auto-1',status:'running',summary:value}]}),{status:400,code:'SYNK_COCKPIT_SECRET_BLOCKED'},value);}
});

test('r8 GA5: older 판 applied로 슬롯에 남은 같은 설계 카드는 API로 다시 결재하면 409, 새 판 재상정 뒤에는 열리고 설계중 revise 뒤 hold는 그대로 된다',t=>{
  for(const decision of ['approve','hold']){
    const f=fixture(t);
    const id=originCard().id;
    originSync(f,[originCard()]);
    const act=f.origin.decideCard(f.admin,{cardId:id,designFingerprint:'abcdef123456',decision}).action;
    f.advance(1000);originSync(f,[originCard()]);
    f.advance(1000);
    const late=f.origin.sync(f.robot,{version:1,generatedAt:new Date(f.now()-60000).toISOString(),cards:[originCard()],pullPending:false,
      actionResults:[{actionId:act.actionId,status:'applied'}]});
    assert.equal(late.reason,'older',decision);
    for(const again of ['approve','hold','revise'])
      assert.throws(()=>f.origin.decideCard(f.admin,{cardId:id,designFingerprint:'abcdef123456',decision:again,note:'다시'}),
        {status:409,code:'SYNK_ORIGIN_ALREADY_DECIDED',message:'이미 결정을 남긴 카드예요. 새 현황이 올라온 뒤 다시 확인해 주세요.'},`${decision}:${again}`);
    assert.equal(f.store.get('originCardActions',id).actionId,act.actionId,decision);
    f.advance(1000);originSync(f,[originCard()]);
    originOpen(f,decision);
    const next=f.origin.decideCard(f.admin,{cardId:id,designFingerprint:'abcdef123456',decision:'approve'}).action;
    assert.notEqual(next.actionId,act.actionId,decision);
  }
  // 설계중 카드: revise applied 뒤 hold는 막지 않는다
  const f=fixture(t);
  const draft=originCard({status:'설계중'});
  originSync(f,[draft]);
  const rev=f.origin.decideCard(f.admin,{cardId:draft.id,designFingerprint:'abcdef123456',decision:'revise',note:'색을 바꿔 주세요'}).action;
  f.advance(1000);originSync(f,[draft]);
  f.advance(1000);originSync(f,[draft],{actionResults:[{actionId:rev.actionId,status:'applied'}]});
  assert.equal(f.store.get('originCardActions',draft.id).appliedStatus,'applied');
  assert.equal(f.origin.decideCard(f.admin,{cardId:draft.id,designFingerprint:'abcdef123456',decision:'hold'}).action.decision,'hold');
});

test('r8 GA6 · 카본 A2: T1 보류 뒤 T2 ACK만 먼저 확정되면, 같은 T1 판 재시도는 비어 있던 연결 카드 · 결과 글만 보충하고 채워진 값은 덮지 않는다',t=>{
  const f=fixture(t);
  const d=r8Directive(f,'같은 시각 보충');
  const [T1,T2]=r8Times(f,2);
  f.origin.sync(f.robot,{version:1,generatedAt:T1,cards:[],directiveUpdates:[{id:d.id,status:'building'}]});
  const ack=f.origin.sync(f.robot,{version:1,generatedAt:T2,cards:[],ackDirectiveIds:[d.id]});
  assert.deepEqual(ack.acked,[d.id]);
  let doc=f.store.get('originDirectives',d.id);
  assert.equal(doc.status,'building');assert.equal(doc.statusUpdatedMs,Date.parse(T1));assert.equal(doc.statusUpdatedFromStaged,true);
  assert.equal(doc.linkedCardId??'','');
  f.advance(1000);
  const fill=f.origin.sync(f.robot,{version:1,generatedAt:T1,cards:[],directiveUpdates:[{id:d.id,status:'planned',linkedCardId:'261207-LAB-fill',resultNote:'초안 링크'}]});
  assert.equal(fill.reason,'older');assert.deepEqual(fill.updated,[d.id]);
  doc=f.store.get('originDirectives',d.id);
  assert.equal(doc.status,'building');assert.equal(doc.linkedCardId,'261207-LAB-fill');assert.equal(doc.resultNote,'초안 링크');
  assert.equal(doc.statusUpdatedMs,Date.parse(T1));
  // 이미 채워진 값은 같은 시각 판이 다시 와도 바꾸지 않는다
  f.advance(1000);
  assert.deepEqual(f.origin.sync(f.robot,{version:1,generatedAt:T1,cards:[],directiveUpdates:[{id:d.id,linkedCardId:'261207-LAB-other',resultNote:'다른 글'}]}).updated,[]);
  doc=f.store.get('originDirectives',d.id);
  assert.equal(doc.linkedCardId,'261207-LAB-fill');assert.equal(doc.resultNote,'초안 링크');
});

test('r9 GA1: T0 보류 뒤 T2 ACK로 확정된 지시에 T3 한 요청이 같은 id 두 행(status · 연결 카드)을 보내면 병합해 연결 카드까지 저장한다',t=>{
  const f=fixture(t);
  const d=r8Directive(f,'같은 id 다중 행');
  const [T0,T2,T3]=r8Times(f,3);
  f.origin.sync(f.robot,{version:1,generatedAt:T0,cards:[],directiveUpdates:[{id:d.id,status:'building'}]});
  assert.deepEqual(f.origin.sync(f.robot,{version:1,generatedAt:T2,cards:[],ackDirectiveIds:[d.id]}).acked,[d.id]);
  let doc=f.store.get('originDirectives',d.id);
  assert.equal(doc.status,'building');assert.equal(doc.statusUpdatedMs,Date.parse(T0));assert.equal(doc.statusUpdatedFromStaged,true);
  const out=f.origin.sync(f.robot,{version:1,generatedAt:T3,cards:[],directiveUpdates:[{id:d.id,status:'building'},{id:d.id,linkedCardId:'261207-LAB-multi'}]});
  assert.ok(out.updated.includes(d.id));
  doc=f.store.get('originDirectives',d.id);
  assert.equal(doc.status,'building');assert.equal(doc.linkedCardId,'261207-LAB-multi');
  assert.equal(doc.statusUpdatedMs,Date.parse(T3));assert.equal(doc.statusUpdatedFromStaged,false);
});

test('r9 GA4: 같은 시각 재시도의 같은 id 두 행(결과 글 · 연결 카드)은 둘 다 보충하고, 보류값에 상태가 없었으면 같은 시각 재시도가 상태도 채운다',t=>{
  // ① T1 보류 → T1 ACK 단독 확정 → 같은 T1 재시도
  {
    const f=fixture(t);
    const d=r8Directive(f,'같은 시각 두 행');
    const [T1]=r8Times(f,1);
    f.origin.sync(f.robot,{version:1,generatedAt:T1,cards:[],directiveUpdates:[{id:d.id,status:'building'}]});
    assert.deepEqual(f.origin.sync(f.robot,{version:1,generatedAt:T1,cards:[],ackDirectiveIds:[d.id]}).acked,[d.id]);
    let doc=f.store.get('originDirectives',d.id);
    assert.equal(doc.status,'building');assert.equal(doc.statusUpdatedMs,Date.parse(T1));assert.equal(doc.statusUpdatedFromStaged,true);
    f.advance(1000);
    const out=f.origin.sync(f.robot,{version:1,generatedAt:T1,cards:[],directiveUpdates:[{id:d.id,resultNote:'결과 메모'},{id:d.id,linkedCardId:'261207-LAB-pair'}]});
    assert.deepEqual(out.updated,[d.id]);
    doc=f.store.get('originDirectives',d.id);
    assert.equal(doc.status,'building');assert.equal(doc.resultNote,'결과 메모');assert.equal(doc.linkedCardId,'261207-LAB-pair');
    assert.equal(doc.statusUpdatedMs,Date.parse(T1));
  }
  // ② T1 보류가 연결 카드만 → T2 ACK → 같은 T1 재시도의 status 보충
  {
    const f=fixture(t);
    const d=r8Directive(f,'상태 보충');
    const [T1,T2]=r8Times(f,2);
    f.origin.sync(f.robot,{version:1,generatedAt:T1,cards:[],directiveUpdates:[{id:d.id,linkedCardId:'261207-LAB-only'}]});
    f.origin.sync(f.robot,{version:1,generatedAt:T2,cards:[],ackDirectiveIds:[d.id]});
    let doc=f.store.get('originDirectives',d.id);
    assert.equal(doc.status,'synced');assert.equal(doc.linkedCardId,'261207-LAB-only');assert.equal(doc.statusUpdatedFromStaged,true);
    f.advance(1000);
    const out=f.origin.sync(f.robot,{version:1,generatedAt:T1,cards:[],directiveUpdates:[{id:d.id,status:'building'}]});
    assert.deepEqual(out.updated,[d.id]);
    doc=f.store.get('originDirectives',d.id);
    assert.equal(doc.status,'building');assert.equal(doc.linkedCardId,'261207-LAB-only');assert.equal(doc.statusUpdatedMs,Date.parse(T1));
    // 이미 진행 상태가 있으면 같은 시각 재시도가 덮지 않는다
    f.advance(1000);
    assert.deepEqual(f.origin.sync(f.robot,{version:1,generatedAt:T1,cards:[],directiveUpdates:[{id:d.id,status:'planned'}]}).updated,[]);
    assert.equal(f.store.get('originDirectives',d.id).status,'building');
  }
});

test('r9 GA2: syncedAt 없는 구판 문서와 같은 시각의 첫 ACK는 빈 칸(synced 상태)만 보충하고, 이미 같은 done이면 confirmedDone으로 알린다',t=>{
  {
    const f=fixture(t);
    const d=r8Directive(f,'구판 같은 시각 보충');
    const [T]=r8Times(f,1);
    const legacy={...f.store.get('originDirectives',d.id),status:'queued',linkedCardId:'261207-LAB-legacy',statusUpdatedAt:T,statusUpdatedMs:Date.parse(T)};
    delete legacy.syncedAt;
    f.store.put('originDirectives',d.id,legacy);
    const out=f.origin.sync(f.robot,{version:1,generatedAt:T,cards:[],ackDirectiveIds:[d.id],directiveUpdates:[{id:d.id,status:'building'}]});
    assert.deepEqual(out.acked,[d.id]);assert.deepEqual(out.updated,[d.id]);
    const doc=f.store.get('originDirectives',d.id);
    assert.ok(doc.syncedAt);assert.equal(doc.status,'building');assert.equal(doc.linkedCardId,'261207-LAB-legacy');
    assert.equal(doc.statusUpdatedMs,Date.parse(T));
  }
  {
    const f=fixture(t);
    const d=r8Directive(f,'구판 같은 done');
    const [T]=r8Times(f,1);
    const legacy={...f.store.get('originDirectives',d.id),status:'done',statusUpdatedAt:T,statusUpdatedMs:Date.parse(T)};
    delete legacy.syncedAt;
    f.store.put('originDirectives',d.id,legacy);
    const out=f.origin.sync(f.robot,{version:1,generatedAt:T,cards:[],ackDirectiveIds:[d.id],directiveUpdates:[{id:d.id,status:'done'}]});
    assert.deepEqual(out.acked,[d.id]);assert.deepEqual(out.updated,[]);assert.deepEqual(out.confirmedDone,[d.id]);
    const doc=f.store.get('originDirectives',d.id);
    assert.ok(doc.syncedAt);assert.equal(doc.status,'done');
  }
});

test('r9 GA3 · GA1: 내부 API 주소 뒤 ? · & · # 다음에 경로가 이어지면 가리지 않아 400이고, 깨끗한 쿼리 · 조각 · 끝맺는 ?는 받는다',t=>{
  const f=fixture(t);
  const blocked=['/api/reports?draft/홍길동/계약서.pdf','/api/reports?draft foo/홍길동/계약서.pdf','/api/reports?a=1/홍길동/계약서.pdf',
    '/api/reports#draft/홍길동/계약서.pdf','/api/reports&draft/홍길동/계약서.pdf',
    '/api/reports?path=C:/Users/홍길동/a.pdf','/api/reports?url=https:///home/홍길동/a.pdf',
    '/api/ops-cockpit#section:/home/홍길동/계약서.pdf','/api/ops-cockpit#section:draft/홍길동/계약서.pdf',
    '/api/ops-cockpit?a=1):draft/홍길동/계약서.pdf','/api/ops-cockpit#sec.draft/홍길동/계약서.pdf'];
  for(const value of blocked)assert.throws(()=>assertNoSecrets({note:value}),{status:400,code:'SYNK_COCKPIT_SECRET_BLOCKED'},value);
  const allowed=['/api/creative-research?includeArchived=1#top','(/api/creative-research?includeArchived=1)','혹시 /api/ops-cockpit?',
    '/api/ops-cockpit#section','확인: /api/creative-research?includeArchived=1&limit=20 끝','https://example.com/view?next=/api/ops-cockpit&mode=summary','/api/ops-cockpit.',
    '/api/creative-research?includeArchived=1&since=2026-12-07T09:00:00Z','/api/creative-research?includeArchived=1&since=2026-12-07T09:00:00+09:00',
    '/api/ops-cockpit#section: 서버 상태','/api/creative-research?includeArchived=1#top: 정상','(/api/creative-research?includeArchived=1): 정상',
    '/api/ops-cockpit?host=::1 정상','/api/ops-cockpit?prefix=job:&limit=20 정상','(/api/ops-cockpit?a=1). 정상','/api/ops-cockpit#section. 정상'];
  for(const value of allowed)assert.doesNotThrow(()=>assertNoSecrets({note:value}),value);
  for(const value of allowed){f.advance(1000);assert.equal(cockpitSync(f,{servers:[{id:'synk-auto-1',status:'running',summary:value}]}).stored,true,value);}
  for(const value of blocked){f.advance(1000);assert.throws(()=>cockpitSync(f,{servers:[{id:'synk-auto-1',status:'running',summary:value}]}),{status:400,code:'SYNK_COCKPIT_SECRET_BLOCKED'},value);}
  // r11 GA1 · GA2 · A1 · A2: 쿼리 값과 꼬리 문장부호가 콜론을 나눠 먹지 않아 연속 콜론도 선형 시간에 끝난다.
  const started=performance.now();
  assert.equal(opsCockpitSecretLike('/api/ops-cockpit?x='+':'.repeat(20000)+'/a'),true);
  const elapsed=performance.now()-started;
  assert.ok(elapsed<200,`연속 콜론 2만 개 검사가 ${elapsed.toFixed(1)}ms 걸렸다`);
});
