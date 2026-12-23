import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {Store} from './store.mjs';
import {createWorkflowBoardService,normalizeWorkflowBoardSnapshot,workflowBoardMask,workflowBoardLink,compareIsoInstant,workflowBoardInstant,WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID,WORKFLOW_BOARD_LIMITS} from './workflow-board.mjs';
import {createWorkflowBoardRoutes} from './workflow-board-routes.mjs';
import {workspaceClientContext} from './workspace-access-test-context.mjs';

const ORIGIN='https://workspace.example.test';
const NOW=Date.parse('2026-12-02T05:00:00.000Z');

// PC 스캐너가 만드는 꼴을 줄인 표본(tools/워크플로우계기판.js buildUploadSnapshot과 같은 칸 이름)
function snapshotInput(over={}){
  return {version:1,generatedAt:'2026-12-02T04:00:00.000Z',
    summary:{totalWorkflows:2,activeWorkflows:1,attentionWorkflows:1,pausedWorkflows:0,oneOffWorkflows:0,hfTotalBytes:4096,hfTotalSizeLabel:'4.0 KB'},
    workflows:[
      {id:'w1',name:'백업 예약',actor:'windows',actorLabel:'Windows 예약',stage:'backup',stageLabel:'백업과 저장공간 관리',status:'active',statusLabel:'가동 중',schedule:'매일 03:00',model:'AI 없음',codePath:'~\\tools\\backup.js',shortRole:'코드를 매일 백업해요',description:'코드를 매일 백업해요',whyNeeded:'PC를 잃어도 되살려요',founderTip:'보험 같은 단계예요',sourceTag:'Windows 예약'},
      {id:'w2',name:'수집 감시',actor:'hermes',actorLabel:'헤르메스',stage:'ops',stageLabel:'원격 지시와 실시간 감시',status:'attention',statusLabel:'확인 필요',schedule:'5분마다',model:'AI 없음',codePath:'',shortRole:'5분마다 이상을 살펴요',whyNeeded:'멈춘 일을 빨리 알아요',founderTip:'알림은 아침에 묶어요'},
    ],
    github:[
      {id:'g1',kind:'external-tool',kindLabel:'외부 오픈소스 도구',name:'demucs',category:'음원 분리',sourceUrl:'https://github.com/facebookresearch/demucs',sourceDisplay:'facebookresearch/demucs',localPathDisplay:'D:\\SYNK-LoRA\\tools\\demucs',sizeBytes:2048,sizeLabel:'2.0 KB',updatedAt:'2026-12-01 10:00',usedInWorkflow:true,usageLabel:'워크플로우 연결됨',shortRole:'노래에서 목소리를 떼어 내요',beginnerTip:'GPU로 돌리면 무료예요'},
      {id:'g2',kind:'comfy-node',kindLabel:'ComfyUI 커스텀 노드',name:'ComfyUI-SeedVR2',category:'영상 업스케일',sourceUrl:'https://github.com/numz/ComfyUI-SeedVR2_VideoUpscaler',localPathDisplay:'D:\\SYNK-LoRA\\tools\\ComfyUI\\custom_nodes\\seedvr2',sizeBytes:9000,usedInWorkflow:true,usageLabel:'워크플로우 연결됨',shortRole:'영상을 선명하게 키워요'},
      {id:'g3',kind:'own-repo',kindLabel:'내 프로젝트 저장소',name:'SYNK-appsscript',sourceUrl:'https://github.com/example/synk',localPathDisplay:'~\\Documents\\SYNK-appsscript',sizeBytes:0,usedInWorkflow:true,usageLabel:'워크플로우 연결됨',shortRole:'회사 코드 저장소예요'},
    ],
    // 작은 모델을 일부러 앞에 둔다. 화면이 용량 큰 순서로 실제로 다시 늘어놓는지 보려는 것이다(GB5)
    huggingface:[
      {id:'h2',kind:'ollama',kindLabel:'Ollama 로컬 LLM',task:'글 쓰기',name:'qwen3.8',sourceUrl:'https://ollama.com/library/qwen3.8',localPathDisplay:'D:\\data\\.ollama\\models',sizeBytes:2048,usedInWorkflow:false,usageLabel:'보관 / 실험용',shortRole:'PC에서 도는 작은 언어 모델이에요'},
      {id:'h1',kind:'hf-model',kindLabel:'허깅페이스 모델',task:'음원 분리',name:'adefossez/HTDemucs',sourceUrl:'https://huggingface.co/adefossez/HTDemucs',localPathDisplay:'~\\.cache\\huggingface\\hub\\models--adefossez--HTDemucs',sizeBytes:4096,sizeLabel:'4.0 KB',usedInWorkflow:true,usageLabel:'워크플로우 연결됨',shortRole:'음원을 나눠요',beginnerTip:'자막 전에 목소리만 떼요'},
    ],
    rsi:{connected:true,snapshotDate:'2026-12-01',summaryText:'기준일 2026-12-01 지표를 연동해 표시 중입니다.',metrics:{bloatedDocs:['AGENTS.md'],staleOldCount:1,expiredClauses:0,firstPassRate:92,tasteHitRate:85,collectionIssues:0,repeatedReviews:1,autoFixCandidates:2,redesignCandidates:['검수 사슬 줄이기']}},
    stages:[{id:'ops',order:5,name:'원격 지시와 실시간 감시',count:1,activeCount:0},{id:'backup',order:6,name:'백업과 저장공간 관리',count:1,activeCount:1}],
    actors:[{id:'windows',name:'Windows 예약',count:1,activeCount:1},{id:'hermes',name:'헤르메스',count:1,activeCount:0}],
    guide:{title:'혼자서도 팀처럼 일하는 AI 자동화 순서',intro:'4단계 구축 순서입니다.',
      steps:[{label:'1단계 수집 자동화',title:'시장 데이터를 먼저 모으세요',body:'검증된 소재로 작업합니다.'},{label:'2단계 AI 비용 분리',title:'단순 반복은 AI 없이',body:'비용을 0원으로 묶어요.'}],
      stages:[{order:1,name:'바깥 정보 수집',role:'검증된 소재를 모아요',tip:'맨땅에서 시작하지 않아요'}],
      roles:[{name:'헤르메스',mission:'텔레그램 원격 지휘',why:'외출 중에도 확인해요'}]},
    scanMs:120,sources:{repo:'~\\Documents\\SYNK-appsscript',windowsTasks:true,rsi:true},...over};
}

function fixture(t){
  const directory=mkdtempSync(join(tmpdir(),'synk-workflow-board-')),store=new Store(directory);
  let now=NOW;
  const service=createWorkflowBoardService({store,clock:()=>new Date(now).toISOString()});
  const admin=store.createUser({email:'admin@example.test',name:'Admin',role:'admin'}),member=store.createUser({email:'member@example.test',name:'Member',role:'member'});
  t.after(()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  return {store,service,admin,member,advance:ms=>{now+=ms;},iso:()=>new Date(now).toISOString()};
}

// ── 서비스 ──
test('only admins read or save, and the board starts empty',t=>{
  const f=fixture(t);
  assert.deepEqual(f.service.getSnapshot(f.admin),{hasSnapshot:false,snapshot:null,syncedAt:null,syncedBy:null,revision:null});
  assert.throws(()=>f.service.getSnapshot(null),{status:401,code:'SYNK_WORKFLOW_BOARD_LOGIN'});
  assert.throws(()=>f.service.getSnapshot(f.member),{status:403,code:'SYNK_WORKFLOW_BOARD_ADMIN'});
  assert.throws(()=>f.service.saveSnapshot(f.member,snapshotInput()),{status:403});
  assert.equal(f.store.get(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID),null,'a refused save stores nothing');
});

test('a valid snapshot is stored in the documents table and read back with its sync time',t=>{
  const f=fixture(t);
  const saved=f.service.saveSnapshot(f.admin,snapshotInput());
  assert.deepEqual(saved,{stored:true,syncedAt:f.iso(),revision:1,counts:{workflows:2,github:3,huggingface:2}});
  const read=f.service.getSnapshot(f.admin);
  assert.equal(read.hasSnapshot,true);assert.equal(read.syncedAt,f.iso());assert.equal(read.syncedBy,f.admin.id);assert.equal(read.revision,1);
  assert.equal(read.snapshot.generatedAt,'2026-12-02T04:00:00.000Z');
  assert.equal(read.snapshot.workflows[1].name,'수집 감시');
  assert.equal(read.snapshot.github[0].sourceUrl,'https://github.com/facebookresearch/demucs');
  assert.equal(read.snapshot.guide.steps.length,2);assert.equal(read.snapshot.scanMs,120);
  assert.equal(f.store.get(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID).snapshot.huggingface.length,2);
  // 더 오래된 판은 받지 않고 새 판을 지킨다. 같은 시각이나 더 새 판은 갈아 끼운다
  f.advance(60000);
  const older=f.service.saveSnapshot(f.admin,snapshotInput({generatedAt:'2026-12-02T03:00:00.000Z',workflows:[]}));
  assert.equal(older.stored,false);
  assert.equal(f.service.getSnapshot(f.admin).snapshot.workflows.length,2);
  const newer=f.service.saveSnapshot(f.admin,snapshotInput({generatedAt:'2026-12-02T04:30:00+09:00',workflows:[]}));
  assert.equal(newer.stored,false,'+09:00 is earlier than the stored UTC time');
  const later=f.service.saveSnapshot(f.admin,snapshotInput({generatedAt:'2026-12-02T04:59:00Z',workflows:[]}));
  assert.equal(later.stored,true);assert.equal(f.service.getSnapshot(f.admin).snapshot.workflows.length,0);
});

test('raw paths, secrets and home folders are removed or masked, and only safe links survive',t=>{
  const f=fixture(t);
  const polluted=JSON.parse('{"__proto__":{"polluted":true},"constructor":"x","name":"오염 시험"}');
  const input=snapshotInput({
    allowedPaths:{g1:'C:\\Users\\tester\\tools\\demucs'},
    workflows:[{id:'w1',name:'예약\u0007 이름\u202e',codePath:'C:\\Users\\tester\\repo\\tools\\a.js',rawPath:'C:\\Users\\tester\\repo\\tools\\a.js',localPath:'D:\\x',
      description:'로그 /Users/tester/logs/a.txt, /home/tester/x, sk-ant-abcdefghijklmnop 와 tester@example.com',
      detail:{fullPath:'C:\\Users\\tester\\x',note:'C:\\Users\\tester\\secret\\b.txt',apiToken:'abc',sessionCookie:'c'},extra:polluted}],
    github:[{id:'g1',name:'tool',sourceUrl:'javascript:alert(1)',repoUrl:'https://user:pw@github.com/a/b',homepage:'ftp://example.test/',url:'https://github.com/a/b',
      sourceDisplay:'https://user:pw@github.com/a/b',localPathDisplay:'C:\\Users\\tester\\tools\\demucs',sizeBytes:Infinity}],
  });
  const result=f.service.saveSnapshot(f.admin,input);
  assert.equal(result.stored,true);
  const snap=f.service.getSnapshot(f.admin).snapshot,w=snap.workflows[0],g=snap.github[0];
  assert.equal(Object.hasOwn(snap,'allowedPaths'),false);
  for(const key of ['rawPath','localPath'])assert.equal(Object.hasOwn(w,key),false,key);
  assert.equal(w.name,'예약 이름','control and bidi characters are removed');
  assert.equal(w.codePath,'~\\repo\\tools\\a.js');
  assert.equal(w.description,'로그 ~/logs/a.txt, ~/x, [비공개키] 와 [계정]');
  assert.deepEqual(w.detail,{note:'~\\secret\\b.txt'});
  assert.equal(w.extra.name,'오염 시험');assert.equal(Object.hasOwn(w.extra,'constructor'),false);
  assert.equal(({}).polluted,undefined);assert.equal(Object.getPrototypeOf(w.extra),Object.prototype);
  assert.deepEqual([g.sourceUrl,g.repoUrl,g.homepage,g.url],['','','','https://github.com/a/b']);
  assert.equal(g.sourceDisplay,'https://github.com/a/b');
  assert.equal(g.localPathDisplay,'~\\tools\\demucs');
  assert.equal(g.sizeBytes,null);
  const stored=JSON.stringify(f.store.get(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID));
  assert.equal(/Users[\\/]+tester|\/home\/tester|rawPath|allowedPaths|pw@/.test(stored),false);
  assert.equal(workflowBoardMask('D:\\SYNK-LoRA\\models'),'D:\\SYNK-LoRA\\models','paths outside a home folder stay readable');
  assert.equal(workflowBoardMask('https://github.com/Users/x'),'https://github.com/Users/x','a site path named Users is not a home folder');
  assert.equal(workflowBoardLink('https://huggingface.co/spaces/a/b'),'https://huggingface.co/spaces/a/b');
});

test('GB1·CB2: links drop secret query fields and the fragment, and are refused when the path or query still carries a home folder, a key or a mail address',t=>{
  assert.equal(workflowBoardLink('https://github.com/a/b?token=abc&x=1#readme'),'https://github.com/a/b?x=1');
  assert.equal(workflowBoardLink('https://example.test/cb?access_token=a&apiKey=b&api_key=c&auth=d&key=e&secret=f&password=g&passwd=h&pwd=i&sig=j&signature=k&credential=l&session=m&keep=1'),'https://example.test/cb?keep=1');
  assert.equal(workflowBoardLink('https://example.test/a?X-Amz-Signature=1&X-Amz-Credential=2&keyword=3&design=4&author=5'),'https://example.test/a?keyword=3&design=4&author=5','only secret words are dropped, not lookalikes');
  assert.equal(workflowBoardLink('https://example.test/page#access_token=abc'),'https://example.test/page');
  for(const bad of ['https://example.test/?file=C:%5CUsers%5Ctester%5Ca.txt','https://example.test/view?f=C:/Users/tester/a','https://example.test/c/Users/tester/a','https://example.test/mnt/c/Users/tester/a',
    'https://example.test/Users/tester/a','https://example.test/home/tester/a','https://example.test/?p=%2Fhome%2Ftester%2Fx','https://example.test/?k=hf_AbCdEfGhIjKlMnOpQrStUvWx',
    'https://example.test/sk-ant-abcdefghijklmnop','https://example.test/?mail=someone@example.com'])assert.equal(workflowBoardLink(bad),'',bad);
  for(const good of ['https://github.com/scikit-learn/sk-learn-extra','https://github.com/users/octocat','https://huggingface.co/docs/hub/hf_transfer'])assert.equal(workflowBoardLink(good),good,good);
  // 서비스가 저장하는 판에도 그대로 적용된다
  const f=fixture(t);
  f.service.saveSnapshot(f.admin,snapshotInput({github:[{id:'g1',name:'tool',sourceUrl:'https://github.com/a/b?token=abc#x',homepage:'https://example.test/home/tester/a'}]}));
  const g=f.service.getSnapshot(f.admin).snapshot.github[0];
  assert.deepEqual([g.sourceUrl,g.homepage],['https://github.com/a/b','']);
});

test('GB2·CB1·CB3·GC2: masking hides spaced Windows accounts, Git Bash, WSL and Unix homes, flag and env secrets, and userinfo before mail, while keeping Hugging Face package names',()=>{
  const cases=[
    ['C:\\Users\\Jane Doe\\Documents\\board.json','~\\Documents\\board.json'],
    ['C:/Users/Jane Doe/Documents/board.json','~/Documents/board.json'],
    ['"C:\\Users\\Jane Doe"','"~"'],
    ['C:\\Users\\Jane Doe','~'],
    ['C:\\Users\\tester, D:\\x','~, D:\\x'],
    ['/c/Users/Jane Doe/repo/a.js','~/repo/a.js'],
    ['/mnt/c/Users/tester/repo','~/repo'],
    ['/Users/tester/.cache/m','~/.cache/m'],
    ['/home/tester/x','~/x'],
    ['https://github.com/Users/x','https://github.com/Users/x'],
    ['hf_transfer, hf_hub_download, tools/hf_model_scan.py','hf_transfer, hf_hub_download, tools/hf_model_scan.py'],
    ['hf_AbCdEfGhIjKlMnOpQrStUvWx','[비공개키]'],
    ['node run.js --api-key synthetic123 --token=plainvalue --secret "two words" --password p@ss --passwd q1 --auth z9','node run.js --api-key [비공개키] --token=[비공개키] --secret [비공개키] --password [비공개키] --passwd [비공개키] --auth [비공개키]'],
    ['API_KEY=abc TOKEN=def SECRET=ghi PASSWORD=jkl OPENAI_API_KEY=mno','API_KEY=[비공개키] TOKEN=[비공개키] SECRET=[비공개키] PASSWORD=[비공개키] OPENAI_API_KEY=[비공개키]'],
    ['curl -H "Authorization: Bearer synthetic-bearer-value"','curl -H "Authorization: [비공개키]"'],
    ['Bearer synthetic-bearer-value','Bearer [비공개키]'],
    ['https://user:pass!word@host.example.com/x 와 tester@example.com','https://host.example.com/x 와 [계정]'],
    ['https://u:p@ss@host.example.com/a?token=abc&q=1#frag','https://host.example.com/a?token=[비공개키]&q=1'],
    ['--max-tokens 100 --token-limit 5','--max-tokens 100 --token-limit 5'],
  ];
  for(const [input,expected] of cases)assert.equal(workflowBoardMask(input),expected,input);
  for(const leak of ['pass','word'])assert.equal(workflowBoardMask('https://user:pass!word@host.example.com/x').includes(leak),false,leak);
});

test('GB3: generatedAt is compared to the nanosecond, so a board a fraction of a millisecond older never replaces a newer one',t=>{
  assert.equal(compareIsoInstant('2026-12-02T01:00:00.0019Z','2026-12-02T01:00:00.0011Z'),1);
  assert.equal(compareIsoInstant('2026-12-02T10:00:00.5+09:00','2026-12-02T01:00:00.500000000Z'),0);
  assert.equal(compareIsoInstant('2026-12-02T01:00:00Z','not a time'),null);
  assert.equal(workflowBoardInstant('2026-12-02T01:00:00.0019Z').exact,'2026-12-02T01:00:00.001900000Z');
  assert.equal(workflowBoardInstant('2026-12-02T25:00:00Z'),null);
  const f=fixture(t);
  assert.equal(f.service.saveSnapshot(f.admin,snapshotInput({generatedAt:'2026-12-02T04:00:00.0019Z'})).stored,true);
  const doc=f.store.get(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID);
  assert.equal(doc.generatedAtExact,'2026-12-02T04:00:00.001900000Z','the original fraction is kept beside the millisecond time');
  assert.equal(doc.snapshot.generatedAt,'2026-12-02T04:00:00.001Z');
  const older=f.service.saveSnapshot(f.admin,snapshotInput({generatedAt:'2026-12-02T04:00:00.0011Z',workflows:[]}));
  assert.equal(older.stored,false,'same millisecond but earlier fraction');
  assert.equal(f.service.getSnapshot(f.admin).snapshot.workflows.length,2);
  assert.equal(f.service.saveSnapshot(f.admin,snapshotInput({generatedAt:'2026-12-02T13:00:00.0011+09:00',workflows:[]})).stored,false,'the same instant written in another zone is still earlier');
  assert.equal(f.service.saveSnapshot(f.admin,snapshotInput({generatedAt:'2026-12-02T04:00:00.001900000Z',workflows:[{id:'same'}]})).stored,true,'the same instant replaces');
  assert.equal(f.service.saveSnapshot(f.admin,snapshotInput({generatedAt:'2026-12-02T04:00:00.0020Z',workflows:[]})).stored,true);
  assert.equal(f.store.get(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID).generatedAtExact,'2026-12-02T04:00:00.002000000Z');
  // 예전 판(정확한 시각 없이 밀리초만 있는 판)과도 비교한다
  f.store.put(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID,{version:1,generatedAt:'2026-12-02T04:30:00.000Z',syncedAt:f.iso(),syncedBy:f.admin.id,snapshot:normalizeWorkflowBoardSnapshot(snapshotInput(),{now:NOW})});
  assert.equal(f.service.saveSnapshot(f.admin,snapshotInput({generatedAt:'2026-12-02T04:29:59.9999Z'})).stored,false);
});

test('GA1: Windows home folders in capitals (C:\\USERS, /c/USERS) are masked in text and refused in links',t=>{
  for(const [input,expected] of [
    ['C:\\USERS\\Demo User\\work\\report.ps1','~\\work\\report.ps1'],
    ['"C:\\USERS\\Demo User\\work\\report.ps1"','"~\\work\\report.ps1"'],
    ['c:/users/tester/a.txt','~/a.txt'],
    ['C:\\uSeRs\\tester','~'],
    ['/c/USERS/Demo User/repo/a.js','~/repo/a.js'],
    ['/mnt/c/USERS/tester/repo','~/repo'],
  ])assert.equal(workflowBoardMask(input),expected,input);
  for(const bad of ['https://example.test/?file=C:%5CUSERS%5CDemo%20User%5Cwork%5Creport.ps1','https://example.test/view?f=C:/USERS/tester/a',
    'https://example.test/c/USERS/tester/a','https://example.test/mnt/c/USERS/tester/a','https://example.test/?p=%2Fc%2FUSERS%2Ftester'])assert.equal(workflowBoardLink(bad),'',bad);
  // 주소 경로의 users는 그대로 연다(GitHub 사용자 쪽)
  assert.equal(workflowBoardLink('https://github.com/users/octocat'),'https://github.com/users/octocat');
  const f=fixture(t);
  f.service.saveSnapshot(f.admin,snapshotInput({workflows:[{id:'w1',name:'보고',codePath:'C:\\USERS\\Demo User\\work\\report.ps1',description:'C:\\USERS\\Demo User\\work\\report.ps1 실행'}],
    github:[{id:'g1',name:'tool',sourceUrl:'https://example.test/?file=C:%5CUSERS%5CDemo%20User%5Ca.txt'}]}));
  const snap=f.service.getSnapshot(f.admin).snapshot;
  assert.deepEqual([snap.workflows[0].codePath,snap.workflows[0].description,snap.github[0].sourceUrl],['~\\work\\report.ps1','~\\work\\report.ps1 실행','']);
  assert.equal(/Demo User|USERS/i.test(JSON.stringify(f.store.get(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID))),false,'nothing of the account name is stored');
});

test('GA2·GA3: cookie headers and percent-encoded secret query names are hidden before saving',t=>{
  for(const [input,expected] of [
    ['Cookie: sid=abc; theme=dark','Cookie: [비공개키]'],
    ['Set-Cookie: session=abc; Path=/; HttpOnly','Set-Cookie: [비공개키]'],
    ['curl -H "Cookie: sid=abc; csrf=def" https://example.test/','curl -H "Cookie: [비공개키]" https://example.test/'],
    ['set-cookie:sid=1\n다음 줄','set-cookie:[비공개키]\n다음 줄'],
    ['sessionCookie 칸 이름','sessionCookie 칸 이름'],
    ['https://example.test/cb?%73ession=abc&q=1','https://example.test/cb?%73ession=[비공개키]&q=1'],
    ['https://example.test/cb?%2573ession=abc&q=1','https://example.test/cb?%2573ession=[비공개키]&q=1'],
    ['https://example.test/cb?api%5Fkey=abc&q=1','https://example.test/cb?api%5Fkey=[비공개키]&q=1'],
    ['https://example.test/cb?%74oken%ZZ=abc&q=1','https://example.test/cb?%74oken%ZZ=[비공개키]&q=1'],
    ['https://example.test/cb?%E2%9C%93=ok&keyword=1&%ZZ=2','https://example.test/cb?%E2%9C%93=ok&keyword=1&%ZZ=2'],
  ])assert.equal(workflowBoardMask(input),expected,input);
  // 링크에서는 두 번 싼 이름(%2573ession)도 비밀 칸으로 보고 뗀다
  assert.equal(workflowBoardLink('https://example.test/cb?%2573ession=abc&keep=1'),'https://example.test/cb?keep=1');
  assert.equal(workflowBoardLink('https://example.test/cb?%73ession=abc&keep=1'),'https://example.test/cb?keep=1');
  const f=fixture(t);
  f.service.saveSnapshot(f.admin,snapshotInput({workflows:[{id:'w1',name:'쿠키',description:'Cookie: sid=synthetic-cookie-value; theme=dark',
    detail:{note:'https://example.test/cb?%73ession=synthetic-session-value&q=1'}}]}));
  const stored=JSON.stringify(f.store.get(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID));
  for(const leak of ['synthetic-cookie-value','synthetic-session-value','theme=dark'])assert.equal(stored.includes(leak),false,leak);
});

test('GA4·GA5: the same board sent again keeps its sync time and revision, a changed board gets the next revision, and reads carry it',t=>{
  const f=fixture(t);
  const first=f.service.saveSnapshot(f.admin,snapshotInput());
  assert.equal(first.stored,true);assert.equal(first.revision,1);
  f.advance(3600000);
  const again=f.service.saveSnapshot(f.admin,snapshotInput());
  assert.deepEqual(again,{stored:false,reason:'same',syncedAt:first.syncedAt,revision:1,counts:{workflows:2,github:3,huggingface:2}});
  const read=f.service.getSnapshot(f.admin);
  assert.equal(read.syncedAt,first.syncedAt,'an old board sent again does not look freshly synced');assert.equal(read.revision,1);
  // 같은 시각을 다른 시간대로 적어 보내도 같은 판이다
  assert.equal(f.service.saveSnapshot(f.admin,snapshotInput({generatedAt:'2026-12-02T13:00:00+09:00'})).stored,false);
  // 같은 시각이라도 내용이 바뀌면 갈아 끼우고 판 번호가 오른다
  const changed=f.service.saveSnapshot(f.admin,snapshotInput({workflows:[snapshotInput().workflows[0]]}));
  assert.deepEqual(changed,{stored:true,syncedAt:f.iso(),revision:2,counts:{workflows:1,github:3,huggingface:2}});
  const older=f.service.saveSnapshot(f.admin,snapshotInput({generatedAt:'2026-12-02T03:00:00.000Z',workflows:[]}));
  assert.deepEqual(older,{stored:false,reason:'older',syncedAt:changed.syncedAt,revision:2,counts:{workflows:1,github:3,huggingface:2}},'counts describe the board that stays');
  assert.equal(f.service.saveSnapshot(f.admin,snapshotInput({generatedAt:'2026-12-02T04:10:00.000Z'})).revision,3);
  assert.equal(f.store.get(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID).revision,3);assert.equal(f.service.getSnapshot(f.admin).revision,3);
  // 판 번호가 없던 예전 판을 읽으면 번호는 비어 있고, 그다음 판은 1부터 센다
  f.store.put(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID,{version:1,generatedAt:'2026-12-02T04:20:00.000Z',syncedAt:f.iso(),syncedBy:f.admin.id,snapshot:normalizeWorkflowBoardSnapshot(snapshotInput(),{now:NOW})});
  assert.equal(f.service.getSnapshot(f.admin).revision,null);
  assert.equal(f.service.saveSnapshot(f.admin,snapshotInput({generatedAt:'2026-12-02T04:25:00.000Z'})).revision,1);
});

test('malformed or oversized snapshots are refused with 400, and a body over two million bytes with 413',t=>{
  const f=fixture(t);
  const bad=over=>()=>f.service.saveSnapshot(f.admin,snapshotInput(over));
  const invalid={status:400,code:'SYNK_WORKFLOW_BOARD_INVALID'};
  assert.throws(()=>f.service.saveSnapshot(f.admin,[]),invalid);
  assert.throws(()=>f.service.saveSnapshot(f.admin,'x'),invalid);
  assert.throws(bad({version:2}),invalid);
  for(const generatedAt of ['','2026-12-02','2026-02-30T00:00:00Z','not a time',12345])assert.throws(bad({generatedAt}),invalid,String(generatedAt));
  assert.throws(bad({generatedAt:new Date(NOW+WORKFLOW_BOARD_LIMITS.futureSkewMs+60000).toISOString()}),invalid,'a board from the future');
  assert.throws(bad({summary:null}),invalid);assert.throws(bad({summary:[1]}),invalid);
  assert.throws(bad({workflows:{}}),invalid);assert.throws(bad({workflows:['x']}),invalid);assert.throws(bad({github:null}),invalid);
  assert.throws(bad({workflows:Array.from({length:WORKFLOW_BOARD_LIMITS.workflows+1},(_,i)=>({id:'w'+i}))}),invalid);
  assert.throws(bad({github:Array.from({length:WORKFLOW_BOARD_LIMITS.github+1},(_,i)=>({id:'g'+i}))}),invalid);
  assert.throws(bad({huggingface:Array.from({length:WORKFLOW_BOARD_LIMITS.huggingface+1},(_,i)=>({id:'h'+i}))}),invalid);
  assert.throws(bad({scanMs:-1}),invalid);assert.throws(bad({rsi:'yes'}),invalid);
  let deep={};const root=deep;for(let i=0;i<12;i++){deep.next={};deep=deep.next;}
  assert.throws(bad({workflows:[{id:'w',nest:root}]}),invalid);
  assert.throws(bad({workflows:[{id:'w',description:'가'.repeat(700000)}]}),{status:413,code:'SYNK_WORKFLOW_BOARD_TOO_LARGE'});
  assert.equal(f.service.getSnapshot(f.admin).hasSnapshot,false);
  // 선택 칸이 없어도 받는다
  const minimal=normalizeWorkflowBoardSnapshot({version:1,generatedAt:'2026-12-02T00:00:00Z',summary:{},workflows:[],github:[],huggingface:[]},{now:NOW});
  assert.deepEqual(Object.keys(minimal).sort(),['generatedAt','github','huggingface','summary','version','workflows']);
});

// ── 라우트 ──
function routeHarness(t,{stopped=false}={}){
  const f=fixture(t);
  const sessions=new Map([['admin',{hash:'h-admin',user:f.admin,body:{csrfToken:'csrf-admin'}}],['member',{hash:'h-member',user:f.member,body:{csrfToken:'csrf-member'}}]]);
  let duringBody=null;
  const session=req=>sessions.get(req.who)||null;
  const body=async(req,limits)=>{req.limits=limits;duringBody?.(req);return req.payload;};
  const sent=[];const send=(res,status,payload)=>{sent.push({status,payload});};
  const routes=createWorkflowBoardRoutes({service:f.service,body,send,session,origin:ORIGIN,isStopped:()=>stopped});
  const call=async({who='admin',method='GET',path='/api/workflow-board',search='',headers={},payload,demo=false}={})=>{
    const res={headers:{},setHeader(k,v){this.headers[k]=v;}};
    const req={who,method,headers:{origin:ORIGIN,'x-csrf-token':sessions.get(who)?.body.csrfToken,...headers},payload};
    try{const handled=await routes(req,res,{url:new URL(path+search,ORIGIN),demoRequest:demo});return {handled,...(handled?sent.at(-1):{}),cache:res.headers['Cache-Control'],limits:req.limits};}
    catch(error){return {error,cache:res.headers['Cache-Control'],limits:req.limits};}
  };
  return {f,call,sessions,during:fn=>{duringBody=fn;}};
}

test('routes ask for an admin session and refuse demo views, queries, bodies on reads, wrong methods and unknown paths',async t=>{
  const {call}=routeHarness(t);
  assert.equal((await call({path:'/api/workflow-boards'})).handled,false);
  assert.equal((await call({path:'/api/other'})).handled,false);
  const nobody=await call({who:'nobody'});assert.equal(nobody.error.status,401);assert.equal(nobody.cache,'no-store');
  assert.equal((await call({who:'member'})).error.status,403);
  assert.equal((await call({headers:{'x-synk-demo':'1'}})).error.code,'SYNK_WORKFLOW_BOARD_DEMO');
  assert.equal((await call({demo:true})).error.status,403);
  assert.equal((await call({search:'?tab=all'})).error.status,400);
  assert.equal((await call({headers:{'content-length':'5'}})).error.status,400);
  assert.equal((await call({headers:{'transfer-encoding':'chunked'}})).error.status,400);
  assert.equal((await call({method:'POST'})).error.status,405);
  assert.equal((await call({path:'/api/workflow-board/snapshot'})).error.status,405);
  assert.equal((await call({path:'/api/workflow-board/delete',method:'POST'})).error.status,404);
  const ok=await call();assert.equal(ok.status,200);assert.equal(ok.cache,'no-store');assert.equal(ok.payload.hasSnapshot,false);
  const stopped=routeHarness(t,{stopped:true});
  assert.equal((await stopped.call()).error.status,503);
});

test('a snapshot post needs the same origin and the session CSRF token, is capped at two million bytes, and rechecks the session after the body',async t=>{
  const {f,call,sessions,during}=routeHarness(t);
  const post=extra=>call({method:'POST',path:'/api/workflow-board/snapshot',payload:snapshotInput(),...extra});
  assert.equal((await post({headers:{origin:'https://evil.example'}})).error.code,'SYNK_WORKFLOW_BOARD_CSRF');
  assert.equal((await post({headers:{'x-csrf-token':'wrong'}})).error.code,'SYNK_WORKFLOW_BOARD_CSRF');
  assert.equal((await post({headers:{origin:undefined}})).error.status,403);
  const refused=await post({headers:{'x-csrf-token':undefined}});assert.equal(refused.error.status,403);assert.equal(refused.limits,undefined,'refused before reading the body');
  assert.equal((await post({who:'member'})).error.status,403);
  const stored=await post();
  assert.equal(stored.status,200);assert.equal(stored.payload.stored,true);assert.deepEqual(stored.payload.counts,{workflows:2,github:3,huggingface:2});
  assert.deepEqual(stored.limits,{maxBytes:WORKFLOW_BOARD_LIMITS.bytes,maxChars:WORKFLOW_BOARD_LIMITS.bytes});
  const read=await call();assert.equal(read.payload.hasSnapshot,true);assert.equal(read.payload.snapshot.workflows.length,2);
  const malformed=await post({payload:{version:1}});assert.equal(malformed.error.status,400);
  // 본문을 읽는 사이 로그아웃하면 401, 관리자 권한을 거두면 403, CSRF 토큰이 바뀌면 403이다.
  // 거절된 요청은 저장본과 다른 시각과 제목을 보내도 아무것도 바꾸지 못한다(CC2)
  const savedDoc=JSON.stringify(f.store.get(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID));
  const intruder=()=>post({payload:snapshotInput({generatedAt:'2026-12-02T04:45:00.000Z',workflows:[{id:'x',name:'거절돼야 할 제목'}]})});
  const unchanged=label=>{
    const doc=f.store.get(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID);
    assert.equal(JSON.stringify(doc),savedDoc,label);
    assert.equal(doc.snapshot.generatedAt,'2026-12-02T04:00:00.000Z',label);assert.equal(doc.snapshot.workflows[0].name,'백업 예약',label);
  };
  during(req=>{sessions.delete(req.who);});
  assert.equal((await intruder()).error.status,401);unchanged('logged out while the body was read');
  sessions.set('admin',{hash:'h-admin',user:f.admin,body:{csrfToken:'csrf-admin'}});
  during(()=>{sessions.set('admin',{hash:'h-admin',user:{...f.admin,role:'member'},body:{csrfToken:'csrf-admin'}});});
  assert.equal((await intruder()).error.status,403);unchanged('admin role taken away while the body was read');
  sessions.set('admin',{hash:'h-admin',user:f.admin,body:{csrfToken:'csrf-admin'}});
  during(()=>{sessions.set('admin',{hash:'h-other',user:f.admin,body:{csrfToken:'csrf-admin'}});});
  assert.equal((await intruder()).error.status,401);unchanged('a different session took over');
  sessions.set('admin',{hash:'h-admin',user:f.admin,body:{csrfToken:'csrf-admin'}});
  during(()=>{sessions.set('admin',{hash:'h-admin',user:f.admin,body:{csrfToken:'rotated'}});});
  assert.equal((await intruder()).error.code,'SYNK_WORKFLOW_BOARD_CSRF');unchanged('csrf token rotated while the body was read');
  assert.equal(f.service.getSnapshot(f.admin).snapshot.workflows.some(w=>w.name==='거절돼야 할 제목'),false);
  const noOrigin=createWorkflowBoardRoutes({service:f.service,body:async req=>req.payload,send:()=>{},session:()=>({hash:'h',user:f.admin,body:{csrfToken:'c'}}),origin:undefined});
  await assert.rejects(noOrigin({method:'POST',headers:{'x-csrf-token':'c'},payload:snapshotInput()},{setHeader(){}},{url:new URL('/api/workflow-board/snapshot',ORIGIN)}),{code:'SYNK_WORKFLOW_BOARD_CSRF'});
});

// 실제 서버 시험의 자식 프로세스 환경. 호스트에 깔린 회사 서버 배포 설정(SYNK_COMPANY_*)과 메신저 경로(MESSENGER_DATA_DIR)는
// 모두 빼서 호스트 설정이 시험 서버에 스며들지 않게 한다(GB1). Windows 환경 변수 이름은 대소문자를 가리지 않으므로 이름도 그렇게 비교한다.
function isolatedServerEnv(base=process.env){
  return Object.fromEntries(Object.entries(base).filter(([name])=>!/^SYNK_COMPANY_/i.test(name)&&!/^MESSENGER_DATA_DIR$/i.test(name)));
}

test('GB1: the real server child never inherits company deployment settings or the host messenger folder',()=>{
  const env=isolatedServerEnv({PATH:'p',SYNK_COMPANY_REQUIRE_EXISTING_DATA:'1',SYNK_COMPANY_ORIGIN:'https://host.example',SYNK_COMPANY_DATA:'D:\\live',
    synk_company_port:'80',MESSENGER_DATA_DIR:'D:\\m',Messenger_Data_Dir:'x',SYNK_OTHER:'kept',MESSENGER_DATA_DIR_OLD:'kept'});
  assert.deepEqual(env,{PATH:'p',SYNK_OTHER:'kept',MESSENGER_DATA_DIR_OLD:'kept'});
});

test('the real company server serves the board API and screen files to an admin login with its CSRF token',{timeout:65000},async()=>{
  const run=async function(){
    const {default:assert}=await import('node:assert/strict');
    const {mkdtemp,mkdir,rm}=await import('node:fs/promises'),{existsSync}=await import('node:fs'),{tmpdir}=await import('node:os'),{join,dirname,resolve}=await import('node:path');
    const {createServer}=await import('node:net');
    const {createCompanyApp}=await import(process.argv[1]);
    // 부모가 호스트 배포 설정을 일부러 얹어 보냈어도 자식에는 하나도 남지 않는다(GB1)
    assert.deepEqual(Object.keys(process.env).filter(name=>/^SYNK_COMPANY_|^MESSENGER_DATA_DIR$/i.test(name)),[]);
    const directory=await mkdtemp(join(tmpdir(),'synk-workflow-board-server-'));
    // 메신저 자료는 시험 폴더 안에만 둔다(GC1). 호스트에 MESSENGER_DATA_DIR이 있어도 그 DB를 열지 않는지 가짜 호스트 경로로 확인한다.
    const hostMessenger=join(directory,'host-messenger-must-stay-untouched');
    process.env.MESSENGER_DATA_DIR=hostMessenger;
    const listenAt=async server=>{await new Promise(done=>server.listen(0,'127.0.0.1',done));return server.address().port;};
    const freePort=async()=>{const probe=createServer(),port=await listenAt(probe);await new Promise(done=>probe.close(done));return port;};
    // 빈 포트를 골라 닫은 뒤 다시 여는 사이에 다른 프로그램이 그 포트를 잡을 수 있다(GB4). 포트 0은 서버의 기본 출처 주소가 :0으로 굳어
    // 로그인 검사가 어긋나므로 쓰지 않고, 겹치면(EADDRINUSE) 새 자료 폴더와 새 포트로 다시 띄운다. 첫 포트는 일부러 막아 두어 다시 띄우는 길을 매번 지난다.
    const blocker=createServer(),busyPort=await listenAt(blocker);
    const password='synthetic-workflow-board-password';
    let app,admin,member,messengerDataDir,base,attempts=0;
    try{
      try{
        for(const pick=[busyPort];;){
          attempts++;
          const port=pick.shift()??await freePort(),root=join(directory,`attempt-${attempts}`);
          await mkdir(root,{recursive:true});messengerDataDir=join(root,'messenger');
          const candidate=createCompanyApp({dataDir:root,messengerDataDir,port,allowTestHost:true,schedule:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null});
          admin=candidate.store.createUser({name:'Synthetic operator',email:'board-admin@example.test',role:'admin',password});
          member=candidate.store.createUser({name:'Synthetic member',email:'board-member@example.test',role:'member',password});
          try{await candidate.start();app=candidate;base='http://127.0.0.1:'+port;break;}
          catch(error){await candidate.stop().catch(()=>{});if(error?.code!=='EADDRINUSE'||attempts>=5)throw error;}
        }
      }finally{await new Promise(done=>blocker.close(done));}
      assert.ok(attempts>=2,'a port taken between the probe and the listen is retried on a new port');
      const login=async user=>{const r=await fetch(base+'/api/login',{method:'POST',headers:{Origin:base,'content-type':'application/json'},body:JSON.stringify({email:user.email,password})});
        assert.equal(r.status,200);return {details:await r.json(),cookie:r.headers.get('set-cookie').split(';')[0]};};
      const call=async(who,path,method='GET',body,raw)=>{
        const r=await fetch(base+path,{method,headers:{Origin:base,Cookie:who.cookie,'content-type':'application/json','x-csrf-token':who.details.csrfToken},...(raw!==undefined?{body:raw}:body?{body:JSON.stringify(body)}:{})});
        return {status:r.status,type:r.headers.get('content-type'),cache:r.headers.get('cache-control'),body:await r.json().catch(()=>null)};
      };
      const tool=await login(admin),person=await login(member);
      const empty=await call(tool,'/api/workflow-board');
      assert.equal(empty.status,200);assert.equal(empty.cache,'no-store');assert.equal(empty.body.hasSnapshot,false);
      assert.equal((await call(person,'/api/workflow-board')).status,403);
      const board={version:1,generatedAt:new Date().toISOString(),summary:{totalWorkflows:1},workflows:[{id:'w1',name:'백업 예약',rawPath:'C:\\Users\\tester\\a.js',codePath:'C:\\Users\\tester\\a.js'}],github:[],huggingface:[]};
      const pushed=await call(tool,'/api/workflow-board/snapshot','POST',board);
      assert.equal(pushed.status,200);assert.equal(pushed.body.stored,true);assert.equal(pushed.body.revision,1);
      const read=await call(tool,'/api/workflow-board');
      assert.equal(read.body.hasSnapshot,true);assert.equal(read.body.snapshot.workflows[0].codePath,'~\\a.js');assert.equal(read.body.snapshot.workflows[0].rawPath,undefined);
      assert.equal(read.body.revision,1);
      // 같은 판을 다시 보내면 저장하지 않고 동기화 시각과 판 번호를 그대로 둔다(GA4)
      const resent=await call(tool,'/api/workflow-board/snapshot','POST',board);
      assert.equal(resent.status,200);assert.deepEqual([resent.body.stored,resent.body.reason,resent.body.syncedAt,resent.body.revision],[false,'same',pushed.body.syncedAt,1]);
      assert.equal((await call(tool,'/api/workflow-board?x=1')).status,400);
      assert.equal((await call(tool,'/api/workflow-board/snapshot','POST',{version:1})).status,400);
      // 본문 한도는 HTTP에서 바이트로 잰다(GB2). 작은 정상 판 앞뒤를 JSON 공백으로 채워 크기만 다르게 한다.
      // 2,000,001바이트는 413이고, 한도와 꼭 같은 2,000,000바이트는 받아서 저장한다.
      const padded=(value,total)=>{
        const json=JSON.stringify(value),free=total-Buffer.byteLength(json,'utf8'),front=Math.floor(free/2);
        const text=' '.repeat(front)+json+' '.repeat(free-front);assert.equal(Buffer.byteLength(text,'utf8'),total);return text;
      };
      const paddedBoard=name=>({...board,generatedAt:new Date().toISOString(),workflows:[{id:'w1',name}]});
      assert.equal((await call(tool,'/api/workflow-board/snapshot','POST',undefined,padded(paddedBoard('한도를 넘은 판'),2000001))).status,413);
      assert.equal((await call(tool,'/api/workflow-board')).body.revision,1,'the refused body changed nothing');
      const atLimit=await call(tool,'/api/workflow-board/snapshot','POST',undefined,padded(paddedBoard('한도에 꼭 맞춘 판'),2000000));
      assert.equal(atLimit.status,200);assert.equal(atLimit.body.stored,true);assert.equal(atLimit.body.revision,2);
      assert.equal((await call(tool,'/api/workflow-board')).body.snapshot.workflows[0].name,'한도에 꼭 맞춘 판');
      const demo=await fetch(base+'/api/workflow-board',{headers:{Origin:base,Cookie:tool.cookie,'X-Synk-Demo':'1'}});
      assert.equal(demo.status,403);await demo.arrayBuffer();
      for(const [path,type] of [['/workflow-board.js','text/javascript'],['/workflow-board.css','text/css']]){
        const r=await fetch(base+path,{headers:{Cookie:tool.cookie}});assert.equal(r.status,200,path);assert.match(r.headers.get('content-type'),new RegExp(type));await r.arrayBuffer();
      }
      const page=await (await fetch(base+'/',{headers:{Cookie:tool.cookie}})).text();
      // 첫 화면은 스타일 · 스크립트를 /ws-bundle.css · /ws-bundle.js 두 묶음으로 싣는다. 작업 흐름판 파일이 그 안에 그대로 들어 있어야 한다.
      const bundle=async kind=>{const link=new RegExp(`(?:src|href)="(/ws-bundle\\.${kind}\\?v=[A-Za-z0-9_-]{43})"`).exec(page);assert.ok(link,'ws-bundle.'+kind);const r=await fetch(base+link[1],{headers:{Cookie:tool.cookie}});assert.equal(r.status,200);return r.text();};
      // 이 본문은 따로 띄운 node -e에서 돌므로 파일은 넘겨받은 server.mjs 주소를 기준으로 읽는다
      const {readFileSync:readSource}=await import('node:fs'),source=file=>readSource(new URL('./public/'+file,process.argv[1]),'utf8');
      const [pageCss,pageJs]=await Promise.all([bundle('css'),bundle('js')]);
      assert.ok(pageCss.includes('/* /workflow-board.css */\n'+source('workflow-board.css')),'board styles are in the CSS bundle');
      assert.ok(pageJs.includes('/* /workflow-board.js */\n'+source('workflow-board.js')),'board script is in the JS bundle');
      assert.doesNotMatch(page,/<link rel="stylesheet" href="\/workflow-board\.css|<script src="\/workflow-board\.js/,'no separate tags once bundled');
      assert.equal(existsSync(hostMessenger),false,'the host messenger folder is never opened');
      assert.ok(existsSync(messengerDataDir),'the messenger keeps its data inside the test folder');
      console.log('workflow board api verified');
    }finally{
      await app?.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));assert.ok(directory.includes('synk-workflow-board-server-'));
      await rm(directory,{recursive:true,force:true});
    }
  };
  const {execFile}=await import('node:child_process'),{promisify}=await import('node:util');
  // 자식 프로세스는 호스트의 회사 서버 설정과 메신저 경로를 하나도 물려받지 않는다(GC1, GB1).
  // 호스트가 배포 설정을 깔아 둔 상황을 일부러 얹어서 보낸다. 하나라도 새어 들어가면 빈 자료 거절이나 출처 불일치로 서버가 뜨지 않는다.
  const env=isolatedServerEnv({...process.env,SYNK_COMPANY_REQUIRE_EXISTING_DATA:'1',SYNK_COMPANY_ORIGIN:'https://host-deploy.example.invalid',
    SYNK_COMPANY_DATA:join(tmpdir(),'host-company-data-must-stay-untouched'),MESSENGER_DATA_DIR:join(tmpdir(),'host-messenger-must-stay-untouched')});
  const result=await promisify(execFile)(process.execPath,['--input-type=module','-e','('+run.toString()+')()',new URL('./server.mjs',import.meta.url).href],{encoding:'utf8',timeout:60000,maxBuffer:1024*1024,env});
  assert.match(result.stdout,/workflow board api verified/);
});

// ── 화면(public/workflow-board.js) ──
const screenSource=readFileSync(new URL('./public/workflow-board.js',import.meta.url),'utf8');
const screenCss=readFileSync(new URL('./public/workflow-board.css',import.meta.url),'utf8');
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tick=()=>new Promise(done=>setImmediate(done));
// 화면 시험의 판은 PC가 방금 만들어 방금 올린 판이다(generatedAt을 syncedAt에 맞춘다).
// 화면은 두 시각 중 이른 쪽으로 24시간 경고를 판단하므로, 이렇게 해야 시험을 돌리는 날짜와 상관없이 결과가 같다.
const served=(snapshot=normalizeWorkflowBoardSnapshot(snapshotInput(),{now:NOW}),syncedAt=new Date().toISOString())=>({hasSnapshot:true,snapshot:{...snapshot,generatedAt:syncedAt},syncedAt,syncedBy:'u1'});

// 가짜 DOM 요소. matches와 closest는 선택자의 조건([data-*]는 dataset, [role] 같은 속성은 attrs, .이름은 class)을 실제로 맞춰 본다.
// 선택자가 맞지 않으면 null이라, 화면 코드가 엉뚱한 선택자를 써도 시험이 우연히 통과하지 않는다(GB3).
const SELECTOR_PART=/\[([a-z-]+)(?:="([^"]*)")?\]|\.([A-Za-z0-9_-]+)/g;
function fakeMatches(node,selector){
  return selector.split(',').map(part=>part.trim()).some(part=>{
    if(!part||part.replace(SELECTOR_PART,'')!=='')throw new Error(`가짜 DOM이 모르는 선택자: ${selector}`);
    return [...part.matchAll(SELECTOR_PART)].every(([,attr,value,cls])=>{
      if(cls)return Boolean(node?.classList?.contains(cls));
      const actual=attr.startsWith('data-')?node?.dataset?.[attr.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]:node?.attrs?.[attr];
      return actual!==undefined&&actual!==null&&(value===undefined||String(actual)===value);
    });
  });
}
function fakeElement(dataset={},{attrs={},classes=[],parent=null}={}){
  const node={disabled:false,dataset,attrs,parentElement:parent,classList:{contains:name=>classes.includes(name)},
    matches:selector=>fakeMatches(node,selector),
    closest(selector){for(let at=node;at;at=at.parentElement)if(fakeMatches(at,selector))return at;return null;}};
  return node;
}

function client({user={id:'u1',role:'admin'},tab='workflow-board',demo=false,reply}={}){
  const listeners={},calls=[],notices=[],copies=[],timers=new Map();let timerId=0;
  const context=vm.createContext({
    state:{user,tab},escape:escapeHtml,icon:name=>`<svg data-icon="${name}"></svg>`,notify:message=>notices.push(message),
    isAdmin:()=>user?.role==='admin',isDemoMode:()=>demo,
    api:async(...args)=>{calls.push(args);return (reply||(()=>served()))(...args);},
    queueMicrotask,setTimeout,clearTimeout,URL,Intl,CSS:{escape:s=>s},
    // 1분 시계는 가짜 시계로 받는다. 시험이 직접 한 번씩 돌린다
    setInterval:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id;},clearInterval:id=>{timers.delete(id);},
    navigator:{clipboard:{writeText:async text=>{copies.push(text);}}},
    document:{hidden:false,activeElement:null,addEventListener(type,fn){(listeners[type]||=[]).push(fn);},querySelector:()=>null,querySelectorAll:()=>[]},
  });
  vm.runInContext(screenSource,context);
  const fire=(type,target,extra={})=>{for(const fn of listeners[type]||[])fn({target,preventDefault(){},...extra});};
  const click=(dataset,options)=>{const target=fakeElement(dataset,options);fire('click',target);return target;};
  const run=code=>vm.runInContext(code,context);
  const allTabs=()=>['overview','workflows','github','models','guide'].map(id=>{run(`workflowBoard.tab=${JSON.stringify(id)}`);return [id,run('workflowBoardBody()')];});
  const clock=()=>{for(const {fn} of [...timers.values()])fn();};
  return {context,calls,notices,copies,timers,clock,fire,click,run,allTabs,load:()=>run('workflowBoardLoad()')};
}

test('GB3: the fake DOM only finds an element when the selector really matches it',()=>{
  const button=fakeElement({wfbAction:'open',wfbKind:'workflow'}),inner=fakeElement({},{parent:button});
  assert.equal(inner.closest('[data-wfb-action]'),button,'a click inside a button finds the button');
  assert.equal(inner.closest('[data-wfb-copy]'),null);
  assert.equal(button.closest('[data-wfb-action="open"]'),button);assert.equal(button.closest('[data-wfb-action="copy"]'),null);
  const tab=fakeElement({wfbTab:'overview'},{attrs:{role:'tab'}});
  assert.equal(tab.closest('[role="tab"][data-wfb-tab]'),tab);
  assert.equal(fakeElement({wfbTab:'overview'}).closest('[role="tab"][data-wfb-tab]'),null,'a tab id without the tab role is not a tab');
  const row=fakeElement({tab:'workflow-board'},{classes:['ws-side-link']});
  assert.equal(row.matches('.ws-side-link[data-tab="workflow-board"],.ws-tools-link[data-tab="workflow-board"]'),true);
  assert.equal(row.matches('.ws-tools-link[data-tab="workflow-board"]'),false);
  assert.throws(()=>row.matches('div > a'),/모르는 선택자/);
});

test('the screen is only for admins outside the demo, and opening it reads the board once',async()=>{
  for(const f of [client({user:{id:'m',role:'member'}}),client({user:{id:'v',role:'viewer'}}),client({demo:true}),client({user:null})]){
    assert.equal(f.run('workflowBoardPage()'),'');assert.equal(f.run('workflowBoardBadge()'),'');
    f.run('ensureWorkflowBoard()');await tick();assert.equal(f.calls.length,0);
  }
  const f=client();
  assert.match(f.run('workflowBoardPage()'),/<h1 id="wfb-title">워크플로우 계기판<\/h1>/);
  f.run('workflowBoardPage();ensureWorkflowBoard()');await tick();await tick();
  assert.deepEqual(f.calls.map(c=>c[0]),['/api/workflow-board']);
  // 5분 안에는 다시 읽지 않는다
  f.run('ensureWorkflowBoard()');await tick();assert.equal(f.calls.length,1);
});

test('five jelly tabs render their own content from the snapshot',async()=>{
  const f=client();await f.load();
  const tabs=f.run('workflowBoardTabs()');
  assert.equal((tabs.match(/role="tab"/g)||[]).length,5);
  for(const label of ['한눈에 보기','전체 워크플로우','GitHub 자산','허깅페이스와 로컬 모델','초보자와 1인 기업가 가이드'])assert.ok(tabs.includes(`>${label}</button>`),label);
  assert.match(tabs,/data-wfb-tab="overview" data-wfb-key="tab:overview"/);assert.match(tabs,/id="wfb-tab-overview" aria-selected="true"/);
  const body=Object.fromEntries(f.allTabs());
  for(const label of ['전체 워크플로우','주의 필요','GitHub 외부와 자체','허깅페이스 총 용량'])assert.match(body.overview,new RegExp(`<span class="wfb-kpi-label">${label}</span>`));
  assert.match(body.overview,/<span class="wfb-kpi-value">2 \/ 1<\/span>/,'two external tools and one own repository');
  for(const label of ['기준일','첫 통과율','취향 적중률','비만 지침 문서','개선 후보'])assert.ok(body.overview.includes(`<dt>${label}</dt>`),label);
  assert.match(body.overview,/<dd>92%<\/dd>/);assert.match(body.overview,/<dd>3건<\/dd>/);
  assert.match(body.overview,/<rect class="wfb-bar-fill" x="0" y="0" width="100" height="10"\/>/);
  assert.match(body.overview,/data-wfb-action="jump" data-wfb-field="stage" data-wfb-value="backup"/);
  assert.equal(body.overview.includes('style='),false,'bars use SVG attributes, not inline styles (CSP style-src self)');
  assert.match(body.workflows,/data-wfb-filter="stage"/);assert.match(body.workflows,/data-wfb-filter="actor"/);assert.match(body.workflows,/data-wfb-filter="status"/);
  assert.match(body.workflows,/<input type="search" data-wfb-search/);assert.match(body.workflows,/aria-pressed="true" data-wfb-action="beginner"/);
  assert.match(body.workflows,/2건 보는 중 \(전체 2건\)/);
  assert.match(body.github,/외부 오픈소스 도구<span class="wfb-tab-count">1<\/span>/);
  assert.match(body.github,/<a class="wfb-btn" href="https:\/\/github.com\/facebookresearch\/demucs" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"/);
  assert.match(body.github,/data-wfb-action="copy" data-wfb-copy="D:\\SYNK-LoRA\\tools\\demucs"/);
  assert.equal(body.github.includes('폴더 열기'),false,'the web shows a copy button instead of opening a folder');
  assert.match(body.models,/blobs 기준 실용량/);assert.match(body.models,/모델 캐시<span class="wfb-tab-count">1<\/span>/);assert.match(body.models,/Ollama<span class="wfb-tab-count">1<\/span>/);
  // 표본에서는 작은 qwen3.8(2048B)이 앞이다. 화면은 큰 HTDemucs(4096B)를 앞으로 옮겨야 한다(GB5)
  assert.deepEqual(Array.from(f.run('wfbSnap().huggingface.map(item=>item.name)')),['qwen3.8','adefossez/HTDemucs']);
  assert.ok(body.models.indexOf('adefossez/HTDemucs')>0&&body.models.indexOf('adefossez/HTDemucs')<body.models.indexOf('qwen3.8'),'models are sorted by size, largest first');
  assert.match(body.guide,/시장 데이터를 먼저 모으세요/);assert.match(body.guide,/텔레그램 원격 지휘/);assert.match(body.guide,/1단계 바깥 정보 수집/);
  // GitHub 하위 구분
  f.run("workflowBoard.tab='github'");f.click({wfbAction:'gh-sub',wfbValue:'own'});
  assert.match(f.run('workflowBoardBody()'),/SYNK-appsscript/);
  assert.equal(f.run('workflowBoardBody()').includes('>demucs<'),false);
});

test('search, filters and the beginner switch narrow the workflow list',async()=>{
  const f=client();await f.load();
  f.click({wfbAction:'tab',wfbTab:'workflows'});
  assert.equal(f.run('workflowBoard.tab'),'workflows');
  f.fire('input',{dataset:{wfbSearch:''},value:'감시'});
  let list=f.run('wfbWorkflowResults()');
  assert.match(list,/1건 보는 중 \(전체 2건\)/);assert.ok(list.includes('수집 감시'));assert.equal(list.includes('백업 예약'),false);
  assert.ok(list.includes('5분마다 이상을 살펴요'),'beginner text shows by default');
  f.click({wfbAction:'beginner'});
  assert.equal(f.run('workflowBoard.beginner'),false);
  list=f.run('wfbWorkflowResults()');assert.equal(list.includes('5분마다 이상을 살펴요'),false);
  f.fire('input',{dataset:{wfbSearch:''},value:''});
  f.fire('change',{dataset:{wfbFilter:'status'},value:'attention'});
  assert.match(f.run('wfbWorkflowResults()'),/1건 보는 중/);
  f.fire('change',{dataset:{wfbFilter:'status'},value:'nonsense'});assert.equal(f.run('workflowBoard.status'),'all');
  f.fire('change',{dataset:{wfbFilter:'actor'},value:'windows'});
  assert.ok(f.run('wfbWorkflowResults()').includes('백업 예약'));
  f.fire('input',{dataset:{wfbSearch:''},value:'없는 이름'});
  assert.match(f.run('wfbWorkflowResults()'),/조건에 맞는 워크플로우가 없어요/);
  // 단계 막대를 누르면 그 단계로 거른 목록으로 간다
  f.click({wfbAction:'jump',wfbField:'stage',wfbValue:'ops'});
  assert.deepEqual([f.run('workflowBoard.tab'),f.run('workflowBoard.stage'),f.run('workflowBoard.actor'),f.run('workflowBoard.search')],['workflows','ops','all','']);
  assert.ok(f.run('wfbWorkflowResults()').includes('수집 감시'));
});

test('a row opens a detail sheet that Escape closes, and the copy button copies the masked path',async()=>{
  const f=client();await f.load();
  f.click({wfbAction:'open',wfbKind:'workflow',wfbIndex:'0',wfbKey:'open:workflow:0'});
  let sheet=f.run('workflowBoardDetail()');
  assert.match(sheet,/role="dialog" aria-modal="true" aria-labelledby="wfb-detail-title"/);
  assert.ok(sheet.includes('PC를 잃어도 되살려요'));assert.ok(sheet.includes('보험 같은 단계예요'));
  // 위치는 고정폭 글꼴이라 --config 같은 글이 붙어 줄표처럼 보이지 않는다
  assert.ok(sheet.includes('<dt>위치</dt><dd class="is-mono">~\\tools\\backup.js</dd>'));
  // 서랍이 열려 있으면 Tab 초점이 서랍 안에서 돈다
  const focused=[],first={focus:()=>focused.push('first')},last={focus:()=>focused.push('last')};
  const fakeSheet={querySelectorAll:()=>[first,last],contains:node=>node===first||node===last};
  f.context.document.querySelector=selector=>selector==='[data-wfb-root] .wfb-sheet'?fakeSheet:null;
  f.context.document.activeElement=last;f.fire('keydown',fakeElement(),{key:'Tab'});
  f.context.document.activeElement=first;f.fire('keydown',fakeElement(),{key:'Tab',shiftKey:true});
  f.context.document.activeElement=null;f.fire('keydown',fakeElement(),{key:'Tab'});
  assert.deepEqual(focused,['first','last','first']);
  f.context.document.querySelector=()=>null;f.context.document.activeElement=null;
  f.fire('keydown',fakeElement(),{key:'Escape'});
  assert.equal(f.run('workflowBoard.detail'),null);assert.equal(f.run('workflowBoardDetail()'),'');
  // 단추가 아닌 곳을 누르면 아무것도 열리지 않고, 단추 안의 글자나 그림을 눌러도 그 단추가 열린다
  f.click({wfbKind:'workflow',wfbIndex:'0'});assert.equal(f.run('workflowBoard.detail'),null);
  f.fire('click',fakeElement({},{parent:fakeElement({wfbAction:'open',wfbKind:'workflow',wfbIndex:'1',wfbKey:'open:workflow:1'})}));
  assert.equal(JSON.stringify(f.run('workflowBoard.detail')),'{"kind":"workflow","index":1}');
  f.click({wfbAction:'close'});
  // 표본에서 허깅페이스 모델은 두 번째 줄이다(작은 Ollama 모델이 앞)
  f.click({wfbAction:'open',wfbKind:'model',wfbIndex:'1',wfbKey:'open:model:1'});
  sheet=f.run('workflowBoardDetail()');
  assert.match(sheet,/4.0 KB \(blobs 기준 실용량\)/);assert.match(sheet,/href="https:\/\/huggingface.co\/adefossez\/HTDemucs" target="_blank" rel="noopener noreferrer"/);
  f.click({wfbAction:'close'});assert.equal(f.run('workflowBoard.detail'),null);
  f.click({wfbAction:'open',wfbKind:'workflow',wfbIndex:'99'});assert.equal(f.run('workflowBoard.detail'),null,'a missing row opens nothing');
  f.click({wfbAction:'open',wfbKind:'other',wfbIndex:'0'});assert.equal(f.run('workflowBoard.detail'),null);
  f.click({wfbAction:'copy',wfbCopy:'~\\Documents\\SYNK-appsscript'});await tick();
  assert.deepEqual(f.copies,['~\\Documents\\SYNK-appsscript']);assert.deepEqual(f.notices,['경로를 복사했어요.']);
  // 더보기 서랍에는 확인이 필요한 수가 보인다
  assert.match(f.run('workflowBoardBadge()'),/<b class="nav-badge"><span aria-hidden="true">1<\/span><span class="wfb-sr">확인 필요 1건<\/span><\/b>/);
});

test('every snapshot string is escaped, and only http(s) links open in a new tab',async()=>{
  const evil='<img src=x onerror=alert(1)>';
  const raw=snapshotInput();
  raw.workflows[0]={...raw.workflows[0],name:evil,shortRole:'<script>alert(1)</script>',schedule:'"><svg onload=alert(1)>',codePath:'"><script>x</script>',whyNeeded:evil,actorLabel:evil,stageLabel:evil};
  raw.github[0]={...raw.github[0],name:evil,sourceUrl:'javascript:alert(1)',localPathDisplay:'"><script>alert(1)</script>',category:evil,usageLabel:evil};
  raw.huggingface[0]={...raw.huggingface[0],name:evil,sourceUrl:'https://user:pw@huggingface.co/x',task:evil};
  raw.rsi.summaryText=evil;raw.rsi.metrics.redesignCandidates=[evil];raw.stages[0].name=evil;raw.actors[0].name=evil;
  raw.guide={title:evil,intro:evil,steps:[{label:evil,title:evil,body:evil}],stages:[{order:1,name:evil,role:evil,tip:evil}],roles:[{name:evil,mission:evil,why:evil}]};
  // 서버를 거치지 않은 자료가 와도 화면이 막는다
  const f=client({reply:()=>({hasSnapshot:true,snapshot:raw,syncedAt:new Date().toISOString(),syncedBy:'u1'})});await f.load();
  const html=f.allTabs().map(([,body])=>body).join('\n');
  f.click({wfbAction:'open',wfbKind:'workflow',wfbIndex:'0'});const sheet=f.run('workflowBoardDetail()');
  f.click({wfbAction:'open',wfbKind:'github',wfbIndex:'0'});const sheet2=f.run('workflowBoardDetail()');
  for(const out of [html,sheet,sheet2,f.run('workflowBoardPage()')]){
    for(const bad of ['<img src=x','<script>','<svg onload','javascript:','user:pw@'])assert.equal(out.includes(bad),false,bad);
    for(const link of out.match(/<a [^>]*>/g)||[])assert.match(link,/href="https?:\/\/[^"]*" target="_blank" rel="noopener noreferrer"/);
  }
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
});

test('no middle dots or long dashes appear in the screen code, its styles, or anything it draws',async()=>{
  for(const [name,text] of [['workflow-board.js',screenSource],['workflow-board.css',screenCss]])assert.doesNotMatch(text,/[\u00b7\u2014]/,name);
  const raw=snapshotInput();raw.workflows[0].name='백업 \u00b7 매일';raw.workflows[0].shortRole='코드 \u2014 매일';raw.rsi.metrics.redesignCandidates=['가\u00b7나'];
  const f=client({reply:()=>served(normalizeWorkflowBoardSnapshot(raw,{now:NOW}))});await f.load();
  const drawn=[...f.allTabs().map(([,body])=>body),f.run('workflowBoardPage()'),f.run('workflowBoardTabs()'),f.run('workflowBoardStatus()')];
  f.click({wfbAction:'open',wfbKind:'workflow',wfbIndex:'0'});drawn.push(f.run('workflowBoardDetail()'));
  for(const html of drawn)assert.doesNotMatch(html,/[\u00b7\u2014]/);
  assert.ok(drawn.join('').includes('백업, 매일'));
});

test('an empty board, a stale board and a failed read each say what is going on',async()=>{
  const empty=client({reply:()=>({hasSnapshot:false,snapshot:null,syncedAt:null,syncedBy:null})});await empty.load();
  assert.match(empty.run('workflowBoardBody()'),/아직 PC에서 올린 계기판이 없어요/);
  assert.match(empty.run('workflowBoardStatus()'),/아직 PC 동기화 전이에요/);
  const stale=client({reply:()=>served(undefined,new Date(Date.now()-30*3600000).toISOString())});await stale.load();
  assert.match(stale.run('workflowBoardBody()'),/PC 동기화가 24시간 넘게 멈춰 있어요/);
  assert.match(stale.run('workflowBoardStatus()'),/class="wfb-fresh is-stale">마지막 PC 동기화 /);
  const fresh=client();await fresh.load();
  assert.equal(fresh.run('workflowBoardBody()').includes('24시간 넘게'),false);
  assert.match(fresh.run('workflowBoardStatus()'),/마지막 PC 동기화 \d+월 \d+일 \d\d:\d\d \(0분 전\)/);
  const failed=client({reply:()=>{throw Object.assign(new Error('서버가 답하지 않아요'),{status:500});}});await failed.load();
  assert.match(failed.run('workflowBoardBody()'),/role="alert"><p>서버가 답하지 않아요<\/p><button type="button" class="wfb-btn" data-wfb-action="refresh"/);
  // 실패한 뒤에는 들어올 때마다 다시 두드리지 않고 다시 불러오기 단추를 기다린다
  failed.run('ensureWorkflowBoard()');await tick();assert.equal(failed.calls.length,1);
  failed.click({wfbAction:'refresh',wfbKey:'retry'});await tick();assert.equal(failed.calls.length,2);
});

test('GB4: a stage or actor chosen on an older board falls back to all when the new board no longer has it',async()=>{
  let board=snapshotInput();
  const f=client({reply:()=>served(normalizeWorkflowBoardSnapshot(board,{now:NOW}))});await f.load();
  f.click({wfbAction:'tab',wfbTab:'workflows'});
  f.fire('change',{dataset:{wfbFilter:'actor'},value:'hermes'});
  f.fire('change',{dataset:{wfbFilter:'stage'},value:'ops'});
  assert.match(f.run('wfbWorkflowResults()'),/1건 보는 중 \(전체 2건\)/);
  // 새 판에는 헤르메스도 ops 단계도 없다
  board=snapshotInput({generatedAt:'2026-12-02T04:30:00.000Z',workflows:[board.workflows[0]],stages:[board.stages[1]],actors:[board.actors[0]]});
  f.run('workflowBoard.loadedAt=0');await f.load();
  assert.deepEqual([f.run('workflowBoard.actor'),f.run('workflowBoard.stage')],['all','all']);
  assert.match(f.run('wfbWorkflowResults()'),/1건 보는 중 \(전체 1건\)/);
  // 그릴 때도 맞춘다: 거름 칸이 「모든 단계」로 보이면 목록도 전체다
  f.run("workflowBoard.stage='gone';workflowBoard.actor='gone';workflowBoard.status='weird'");
  const tab=f.run('workflowBoardBody()');
  assert.match(tab,/<option value="all" selected>모든 단계<\/option>/);assert.match(tab,/<option value="all" selected>모든 주체<\/option>/);
  assert.deepEqual([f.run('workflowBoard.stage'),f.run('workflowBoard.actor'),f.run('workflowBoard.status')],['all','all','all']);
  assert.match(tab,/1건 보는 중 \(전체 1건\)/);
});

test('GB5: the copy button copies the masked path as it is, middle dot included, while the screen shows a comma',async()=>{
  const dotted='~\\보관함\\기획·제작';
  const raw=snapshotInput();
  raw.github[0]={...raw.github[0],localPathDisplay:dotted};raw.workflows[0]={...raw.workflows[0],codePath:dotted+'\\run.js'};
  const f=client({reply:()=>served(normalizeWorkflowBoardSnapshot(raw,{now:NOW}))});await f.load();
  f.run("workflowBoard.tab='github'");
  const html=f.run('workflowBoardBody()');
  const copy=/data-wfb-copy="([^"]*)"/.exec(html)[1];
  assert.equal(copy,dotted);
  assert.ok(html.includes('<span class="wfb-path-v" title="~\\보관함\\기획, 제작">~\\보관함\\기획, 제작</span>'),'the visible path still reads with a comma');
  f.click({wfbAction:'open',wfbKind:'workflow',wfbIndex:'0'});
  assert.ok(f.run('workflowBoardDetail()').includes(`data-wfb-copy="${dotted}\\run.js"`));
  f.click({wfbAction:'copy',wfbCopy:copy});await tick();
  assert.deepEqual(f.copies,[dotted]);
  assert.equal(f.run("wfbRawPath('~\\\\a\u0007\u202eb ')"),'~\\ab','only control and direction characters are removed');
});

test('GB6: search finds a workflow by its original text and by the comma text the screen shows',async()=>{
  const raw=snapshotInput();raw.workflows[0]={...raw.workflows[0],name:'월간 기획·제작'};
  const f=client({reply:()=>served(normalizeWorkflowBoardSnapshot(raw,{now:NOW}))});await f.load();
  f.click({wfbAction:'tab',wfbTab:'workflows'});
  for(const query of ['월간 기획, 제작','월간 기획·제작','기획, 제']){
    f.fire('input',{dataset:{wfbSearch:''},value:query});
    const list=f.run('wfbWorkflowResults()');
    assert.match(list,/1건 보는 중/,query);assert.ok(list.includes('월간 기획, 제작'),query);
  }
});

test('CB5: an unknown workflow status counts as needing a look, not as running',async()=>{
  const raw=snapshotInput();raw.workflows[0]={...raw.workflows[0],status:'mystery',statusLabel:'가동 중'};
  const f=client({reply:()=>served(normalizeWorkflowBoardSnapshot(raw,{now:NOW}))});await f.load();
  assert.equal(f.run('wfbStatusOf(wfbSnap().workflows[0])'),'attention');
  assert.equal(f.run('wfbStatusOf({})'),'attention');
  assert.equal(f.run("wfbStatusOf({status:'paused'})"),'paused');
  assert.equal(f.run('wfbStatusBadge(wfbSnap().workflows[0])'),'<span class="wfb-badge is-warn">확인 필요</span>','an unknown status does not borrow a calm label');
  assert.match(f.run('workflowBoardBadge()'),/확인 필요 2건/);
  assert.match(f.run("workflowBoard.tab='overview';workflowBoardBody()"),/<span class="wfb-kpi-label">주의 필요<\/span><span class="wfb-kpi-value">2건<\/span>/);
  f.fire('change',{dataset:{wfbFilter:'status'},value:'attention'});
  assert.match(f.run('wfbWorkflowResults()'),/2건 보는 중/);
});

// 메뉴 줄 하나를 흉내 낸다. 서랍 줄은 이름 칸과 끝 화살표로 시작하고, 왼쪽 메뉴 줄은 끝에 아무것도 없다.
// 줄은 실제 클래스와 data-tab을 갖고, 줄 안 조회도 선택자를 실제로 맞춰 본다(GB3).
function fakeMenuRow(kind,tab='workflow-board'){
  const row={kind,children:[],dataset:{tab},attrs:{},classList:{contains:name=>name===kind},
    querySelector(selector){return row.children.find(node=>fakeMatches(node,selector))||null;},
    insertAdjacentHTML(where,html){
      assert.equal(where,'beforeend');
      const node={html,dataset:html.includes('data-wfb-badge')?{wfbBadge:''}:{},attrs:{},classList:{contains:()=>false},remove(){row.children=row.children.filter(item=>item!==node);}};
      Object.defineProperty(node,'innerHTML',{get:()=>node.html,set:value=>{node.html=value;}});
      row.children.push(node);
    },
    text(){return row.children.map(node=>node.html||'[main]').join('');}};
  if(kind==='ws-tools-link'){row.children.push({dataset:{},attrs:{},classList:{contains:name=>name==='ws-tools-link-main'},remove(){throw new Error('the label stays');}});row.insertAdjacentHTML('beforeend','<svg data-icon="right"></svg>');}
  return row;
}
const fakeMenu=rows=>selector=>rows.filter(row=>fakeMatches(row,selector));

test('GB7·CB6·CB7: the menu mark reads the board quietly once before the tab is opened, shows nothing extra when all is well, and swaps the drawer arrow in place',async()=>{
  let board=snapshotInput();
  const f=client({tab:'home',reply:()=>served(normalizeWorkflowBoardSnapshot(board,{now:NOW}))});
  const side=fakeMenuRow('ws-side-link'),drawer=fakeMenuRow('ws-tools-link');
  // 다른 메뉴 줄(수집 자료)과, 계기판 data-tab을 가졌지만 메뉴 줄 클래스가 아닌 요소는 건드리지 않아야 한다
  const otherRow=fakeMenuRow('ws-side-link','collected'),notMenu=fakeMenuRow('ws-other-link');
  f.context.document.querySelectorAll=fakeMenu([side,drawer,otherRow,notMenu]);
  // 아직 읽은 판이 없으면 표시는 빈 글이다(서랍 줄은 drawerButton이 화살표를 단다). 그리는 김에 조용히 한 번 읽는다
  assert.equal(f.run('workflowBoardBadge()'),'');
  assert.equal(f.run('workflowBoardBadge()'),'','a second paint does not queue a second read');
  await tick();await tick();
  assert.deepEqual(f.calls.map(c=>c[0]),['/api/workflow-board']);
  assert.match(side.text(),/data-wfb-badge><b class="nav-badge"><span aria-hidden="true">1<\/span><span class="wfb-sr">확인 필요 1건<\/span><\/b><\/span>$/);
  assert.equal(drawer.text().includes('data-icon="right"'),false,'the drawer arrow gives way to the mark');
  assert.match(drawer.text(),/^\[main\]<span class="wfb-drawer-badge" data-wfb-badge>/);
  assert.match(f.run('workflowBoardBadge()'),/확인 필요 1건/);
  assert.deepEqual([otherRow.text(),notMenu.text()],['',''],'only the board rows of the menu are touched');
  f.run('workflowBoardBadge()');await tick();assert.equal(f.calls.length,1,'read again only after ten minutes');
  // 확인할 것이 없어지면 표시를 빼고, 서랍 줄에는 다른 줄처럼 화살표를 돌려 둔다. 왼쪽 메뉴 줄에는 화살표가 붙지 않는다
  board=snapshotInput({generatedAt:'2026-12-02T04:30:00.000Z',workflows:[snapshotInput().workflows[0]]});
  await f.load();
  assert.equal(side.text(),'');
  assert.equal(drawer.text(),'[main]<svg data-icon="right"></svg>');
  assert.equal(f.run('workflowBoardBadge()'),'');
  // 하루 넘게 멈춘 동기화는 ! 표시다
  f.run(`workflowBoard.data.syncedAt=${JSON.stringify(new Date(Date.now()-30*3600000).toISOString())};workflowBoardPaint()`);
  assert.match(side.text(),/wfb-nav-stale/);assert.match(f.run('workflowBoardBadge()'),/PC 동기화가 하루 넘게 멈춰 있어요/);
  assert.deepEqual([otherRow.text(),notMenu.text()],['','']);
  // 서랍을 열 때 부르는 확인은 10분이 지나야 다시 읽는다
  f.run('workflowBoardBadgeEnsure()');await tick();assert.equal(f.calls.length,2);
  f.run('workflowBoard.loadedAt=Date.now()-11*60000;workflowBoard.triedAt=0;workflowBoardBadgeEnsure()');await tick();await tick();assert.equal(f.calls.length,3);
});

test('GB7: a quiet menu read that fails stays quiet off the board, and opening the board then reads it again',async()=>{
  let fail=true;
  const f=client({tab:'home',reply:()=>{if(fail)throw Object.assign(new Error('서버가 답하지 않아요'),{status:500});return served();}});
  assert.equal(f.run('workflowBoardBadge()'),'');await tick();await tick();
  assert.equal(f.calls.length,1);assert.equal(f.run('workflowBoard.error'),'','no error is pinned while another screen is open');
  fail=false;f.run("state.tab='workflow-board';workflowBoardPage()");await tick();await tick();
  assert.equal(f.calls.length,2);assert.equal(f.run('workflowBoard.data.hasSnapshot'),true);
});

test('GB8: switching tabs keeps the sideways scroll of the tab row and pulls only the new tab into view',async()=>{
  const f=client();await f.load();
  const reveals=[];
  const newTrack=(label,left=0)=>({scrollLeft:left,classList:{contains:name=>name==='wfb-track'},getAttribute:name=>name==='aria-label'?label:null});
  let track=newTrack('계기판 화면',240);
  const nav={scrollLeft:0,classList:{contains:name=>name==='wfb-nav'},getAttribute:()=>null,set innerHTML(html){track=newTrack('계기판 화면');}};
  const sink=()=>({innerHTML:''}),status=sink(),body=sink(),detail=sink();
  const target={tagName:'BUTTON',disabled:false,focus(){},scrollIntoView:options=>reveals.push(options)};
  const root={contains:()=>false,
    querySelector(selector){return {'[data-wfb-status]':status,'[data-wfb-tabs]':nav,'[data-wfb-body]':body,'[data-wfb-detail]':detail,'[data-wfb-key="tab:github"]':target}[selector]||null;},
    querySelectorAll(selector){return selector==='.wfb-nav,.wfb-track'?[nav,track]:[];}};
  f.context.document.querySelector=selector=>selector==='[data-wfb-root]'?root:null;
  f.click({wfbAction:'tab',wfbTab:'github'});
  assert.equal(f.run('workflowBoard.tab'),'github');
  assert.equal(track.scrollLeft,240,'the rebuilt tab row keeps its sideways scroll');
  assert.deepEqual(JSON.parse(JSON.stringify(reveals)),[{inline:'nearest',block:'nearest'}]);
  // 판을 새로 그리기만 할 때는 아무것도 끌어오지 않는다(세로로 화면이 튀지 않게)
  track.scrollLeft=180;f.run('workflowBoardPaint()');
  assert.equal(reveals.length,1);assert.equal(track.scrollLeft,180);
});

test('GB3: arrow keys move between tabs only from a real tab element',async()=>{
  const f=client();await f.load();
  f.fire('keydown',fakeElement({wfbTab:'overview'}),{key:'ArrowRight'});
  assert.equal(f.run('workflowBoard.tab'),'overview','an element without the tab role is ignored');
  f.fire('keydown',fakeElement({},{parent:fakeElement({wfbTab:'overview'},{attrs:{role:'tab'}})}),{key:'ArrowRight'});
  assert.equal(f.run('workflowBoard.tab'),'workflows','a key from inside a tab moves to the next tab');
  f.fire('keydown',fakeElement({wfbTab:'workflows'},{attrs:{role:'tab'}}),{key:'End'});
  assert.equal(f.run('workflowBoard.tab'),'guide');
  f.fire('keydown',fakeElement({wfbTab:'overview'},{attrs:{role:'tab'}}),{key:'ArrowLeft'});
  assert.equal(f.run('workflowBoard.tab'),'guide','left from the first tab wraps to the last');
});

test('GA4: an old board sent again still looks old, because the time and the 24-hour warning follow when the PC made it',async()=>{
  const made=new Date(Date.now()-30*3600000).toISOString(),arrived=new Date().toISOString();
  const calm=normalizeWorkflowBoardSnapshot(snapshotInput({workflows:[snapshotInput().workflows[0]]}),{now:NOW});
  const f=client({reply:()=>({hasSnapshot:true,snapshot:{...calm,generatedAt:made},syncedAt:arrived,syncedBy:'u1',revision:4})});await f.load();
  assert.equal(f.run('wfbStale()'),true,'a fresh arrival time does not hide a board made 30 hours ago');
  assert.match(f.run('workflowBoardBody()'),/PC 동기화가 24시간 넘게 멈춰 있어요.<\/b> 아래 내용은 30시간 전 기준이라/);
  assert.match(f.run('workflowBoardStatus()'),/^<span class="wfb-fresh is-stale">마지막 PC 동기화 \d+월 \d+일 \d\d:\d\d, 자료는 \d+월 \d+일 \d\d:\d\d 기준 \(30시간 전\)<\/span>$/);
  assert.match(f.run('workflowBoardBadge()'),/PC 동기화가 하루 넘게 멈춰 있어요/);
  // 평소처럼 만들자마자 올린 판은 동기화 시각 하나만 적는다
  const usual=client({reply:()=>({hasSnapshot:true,snapshot:{...calm,generatedAt:new Date(Date.now()-60000).toISOString()},syncedAt:arrived,syncedBy:'u1'})});await usual.load();
  assert.match(usual.run('workflowBoardStatus()'),/^<span class="wfb-fresh">마지막 PC 동기화 \d+월 \d+일 \d\d:\d\d \(1분 전\)<\/span>$/);
  // 판 시각을 읽지 못하면 올라온 시각을 따른다
  const odd=client({reply:()=>({hasSnapshot:true,snapshot:{...calm,generatedAt:'not a time'},syncedAt:made,syncedBy:'u1'})});await odd.load();
  assert.equal(odd.run('wfbStale()'),true);assert.match(odd.run('workflowBoardStatus()'),/\(30시간 전\)/);
});

test('GA5: a new revision closes the open detail even when the board time is the same, and the same revision keeps it open',async()=>{
  let at=new Date().toISOString(),revision=1,name='백업 예약';
  const board=()=>{const snap=normalizeWorkflowBoardSnapshot(snapshotInput(),{now:NOW});snap.workflows[0].name=name;return {...snap,generatedAt:at};};
  const f=client({reply:()=>({hasSnapshot:true,snapshot:board(),syncedAt:at,syncedBy:'u1',...(revision===undefined?{}:{revision})})});await f.load();
  const open=()=>f.click({wfbAction:'open',wfbKind:'workflow',wfbIndex:'0',wfbKey:'open:workflow:0'});
  open();assert.equal(JSON.stringify(f.run('workflowBoard.detail')),'{"kind":"workflow","index":0}');
  await f.load();assert.notEqual(f.run('workflowBoard.detail'),null,'the same revision keeps the detail open');
  revision=2;name='같은 시각에 바뀐 이름';await f.load();
  assert.equal(f.run('workflowBoard.detail'),null,'a new revision at the same board time closes it');
  // 판 번호를 주지 않는 예전 서버에서는 판 시각으로 본다
  revision=undefined;await f.load();open();
  await f.load();assert.notEqual(f.run('workflowBoard.detail'),null);
  at=new Date(Date.parse(at)+1000).toISOString();await f.load();
  assert.equal(f.run('workflowBoard.detail'),null);
});

// 계기판 뿌리 하나를 흉내 낸다. 본문에 경고 문단이 그려져 있을 때만 .wfb-stale을 돌려준다. 칸마다 다시 그린 횟수를 센다.
function fakeBoardRoot(){
  const writes={};
  const sink=name=>{let html='';return {get innerHTML(){return html;},set innerHTML(value){html=value;writes[name]=(writes[name]||0)+1;}};};
  const parts={'[data-wfb-status]':sink('status'),'[data-wfb-tabs]':sink('tabs'),'[data-wfb-body]':sink('body'),'[data-wfb-detail]':sink('detail')},note=sink('note');
  const root={contains:()=>false,querySelectorAll:()=>[],
    querySelector:selector=>selector==='.wfb-stale'?(parts['[data-wfb-body]'].innerHTML.includes('class="wfb-stale"')?note:null):parts[selector]||null};
  return {root,status:parts['[data-wfb-status]'],body:parts['[data-wfb-body]'],note,writes};
}

test('GA6: while the board is on screen a one-minute clock redraws the time and the 24-hour warning without calling the server, and stops off the board, when hidden or after logout',async()=>{
  const f=client();await f.load();
  const board=fakeBoardRoot();
  f.context.document.querySelector=selector=>selector==='[data-wfb-root]'?board.root:null;
  f.run('workflowBoardPage()');
  assert.equal(f.timers.size,1);assert.equal([...f.timers.values()][0].ms,60000);
  f.run('workflowBoardPage();workflowBoardPaint();workflowBoardBadge()');assert.equal(f.timers.size,1,'one clock at a time');
  const age=hours=>f.run(`{const at=new Date(Date.now()-${hours}*3600000).toISOString();workflowBoard.data.syncedAt=at;workflowBoard.data.snapshot.generatedAt=at;}`);
  const bodyWrites=board.writes.body;
  age(0.1);f.clock();
  assert.match(board.status.innerHTML,/\(6분 전\)/);assert.equal(board.writes.body,bodyWrites,'only the time is redrawn, the list keeps its place');
  age(25);f.clock();
  assert.match(board.body.innerHTML,/PC 동기화가 24시간 넘게 멈춰 있어요/,'crossing 24 hours draws the warning');
  assert.match(board.status.innerHTML,/class="wfb-fresh is-stale"/);
  const staleWrites=board.writes.body;
  age(26);f.clock();
  assert.equal(board.writes.body,staleWrites);assert.match(board.note.innerHTML,/26시간 전 기준/);assert.match(board.status.innerHTML,/\(26시간 전\)/);
  age(0.05);f.clock();
  assert.equal(board.body.innerHTML.includes('24시간 넘게'),false,'a new board takes the warning away');
  // 창이 숨으면 멈추고, 다시 보이면 흐른 시간을 바로 그린 뒤 다시 건다
  f.context.document.hidden=true;f.fire('visibilitychange',null);
  assert.equal(f.timers.size,0,'a hidden window stops the clock');
  age(27);f.context.document.hidden=false;f.fire('visibilitychange',null);
  assert.equal(f.timers.size,1);assert.match(board.status.innerHTML,/\(27시간 전\)/,'coming back redraws at once');
  // 다른 탭으로 옮기면 메뉴가 다시 그려지며 곧바로 멈춘다
  f.run("state.tab='home';workflowBoardBadge()");assert.equal(f.timers.size,0);
  f.run("state.tab='workflow-board';workflowBoardPage()");assert.equal(f.timers.size,1);
  // 메뉴를 다시 그리지 않고 옮겨도 다음 째깍에 스스로 멈추고 아무것도 그리지 않는다
  const before=board.status.innerHTML;age(28);
  f.run("state.tab='home'");f.clock();assert.equal(f.timers.size,0);assert.equal(board.status.innerHTML,before);
  // 로그아웃하면 멈춘다
  f.run("state.tab='workflow-board';workflowBoardPage()");assert.equal(f.timers.size,1);
  f.run('state.user=null');f.clock();assert.equal(f.timers.size,0);
  assert.equal(f.calls.length,1,'the clock never calls the server');
});

// ── 메뉴(workspace.js, app.js, index.html, server.mjs) ──
const workspaceSource=readFileSync(new URL('./public/workspace.js',import.meta.url),'utf8');
const demoSource=readFileSync(new URL('./public/demo-ui.js',import.meta.url),'utf8');
function navFixture(role='admin',{demo=false,loaded=true}={}){
  const state={user:{id:'tester',role},tab:'home',marketingView:'summary',scope:'mine',teamId:'',reportRequest:0},cp={view:'library'},location=new URL('http://localhost:4191/'+(demo?'?demo=1':''));
  const context=workspaceClientContext({state,cp,location,URL,URLSearchParams,
    canManageTeam:()=>['admin','manager'].includes(state.user?.role),isAdmin:()=>state.user?.role==='admin',isViewer:()=>state.user?.role==='viewer',
    window:{addEventListener(){},scrollTo(){}},document:{hidden:false,addEventListener(){},getElementById(){return null;},querySelector(){return null;},querySelectorAll(){return [];}},
    MutationObserver:class{observe(){}},history:{replaceState(){}},crypto:{randomUUID:()=>'test'},render(){},icon:name=>`<svg data-icon="${name}"></svg>`,
  });
  vm.runInContext(workspaceSource+'\n'+demoSource,context);
  if(loaded)vm.runInContext("var ensuredBoards=0;function workflowBoardPage(){return '';}function workflowBoardBadge(){return '<span data-wfb-badge></span>';}function ensureWorkflowBoard(){ensuredBoards++;}",context);
  return {state,run:code=>vm.runInContext(code,context)};
}

test('admins find ops-health once in the admin group of the more drawer and side menu, and entering workflow-board still reads the board',()=>{
  const admin=navFixture('admin');
  assert.ok(Array.from(admin.run('workspaceUtilityTabs().map(row=>row[0])')).includes('ops-health'));
  const drawer=admin.run('workspaceToolsDrawer(false)');
  assert.equal((drawer.match(/data-tab="ops-health"/g)||[]).length,1,'not repeated in the utility group');
  assert.match(drawer,/data-tools-group="admin"(?:(?!<\/section>)[\s\S])*data-tab="ops-health"/);
  assert.doesNotMatch(drawer,/data-tools-group="utility"(?:(?!<\/section>)[\s\S])*data-tab="ops-health"/);
  const side=admin.run('workspaceSideNav(false)');
  assert.equal((side.match(/data-tab="ops-health"/g)||[]).length,1);
  assert.match(side,/<button type="button" class="ws-side-head v5-fold" data-action="ws-side-fold" aria-expanded="(?:true|false)" aria-controls="ws-side-admin"><span>관리<\/span>[\s\S]*data-tab="ops-health"/);
  admin.run("selectWorkspaceView('workflow-board')");
  assert.equal(admin.state.tab,'workflow-board');assert.equal(admin.run('ensuredBoards'),1);
});

test('members, managers, viewers, the demo and a release without the screen never see the board',()=>{
  for(const role of ['manager','member','viewer']){
    const f=navFixture(role);
    assert.equal(Array.from(f.run('workspaceUtilityTabs().map(row=>row[0])')).includes('workflow-board'),false,role);
    assert.equal(f.run('workspaceToolsDrawer(false)').includes('workflow-board'),false,role);
    assert.equal(f.run('workspaceSideNav(false)').includes('workflow-board'),false,role);
    f.run("selectWorkspaceView('workflow-board')");assert.notEqual(f.state.tab,'workflow-board',role);assert.equal(f.run('ensuredBoards'),0);
  }
  const demo=navFixture('admin',{demo:true});
  assert.equal(Array.from(demo.run('workspaceUtilityTabs().map(row=>row[0])')).includes('workflow-board'),false);
  const absent=navFixture('admin',{loaded:false});
  assert.equal(Array.from(absent.run('workspaceUtilityTabs().map(row=>row[0])')).includes('workflow-board'),false);
  assert.equal(absent.run('workspaceToolsDrawer(false)').includes('workflow-board'),false);
  absent.run("selectWorkspaceView('workflow-board')");
  assert.notEqual(absent.state.tab,'workflow-board','unloaded release cannot navigate to legacy workflow-board');
});

test('CB6·CB7: with nothing to flag, ops-health keeps the arrow in the drawer and none in the side menu; with alerts opsrBadgeSummary renders in both; opening the drawer checks the mark',()=>{
  const admin=navFixture('admin');
  admin.run("var ensuredMarks=0;var opsrBadgeText='';function opsrBadgeSummary(){return opsrBadgeText;}function workflowBoardBadge(){return '';}function workflowBoardBadgeEnsure(){ensuredMarks++;}");
  const drawerRow=/<button[^>]*data-tab="ops-health"[^>]*>[\s\S]*?<\/button>/.exec(admin.run('workspaceToolsDrawer(false)'))[0];
  assert.match(drawerRow,/<span class="ws-tools-link-main"><svg data-icon="chart"><\/svg><span>[^<]*<\/span><\/span><svg data-icon="right"><\/svg><\/button>$/);
  const sideRow=/<a class="ws-side-link"[^>]*data-tab="ops-health"[^>]*>[\s\S]*?<\/a>/.exec(admin.run('workspaceSideNav(false)'))[0];
  assert.equal(sideRow.includes('data-icon="right"'),false);
  assert.match(sideRow,/<span class="ws-side-label">[^<]*<\/span><\/a>$/);
  admin.run("opsrBadgeText='<b class=\"ws-turn-count\">3</b>';");
  const drawerAlertRow=/<button[^>]*data-tab="ops-health"[^>]*>[\s\S]*?<\/button>/.exec(admin.run('workspaceToolsDrawer(false)'))[0];
  assert.match(drawerAlertRow,/<b class="ws-turn-count">3<\/b><\/button>$/);
  const sideAlertRow=/<a class="ws-side-link"[^>]*data-tab="ops-health"[^>]*>[\s\S]*?<\/a>/.exec(admin.run('workspaceSideNav(false)'))[0];
  assert.match(sideAlertRow,/<b class="ws-turn-count">3<\/b><\/a>$/);
  admin.run('var requestAnimationFrame=()=>0;var syncWorkspaceToolsDrawer=()=>{};setWorkspaceToolsOpen(true)');
  assert.equal(admin.run('ensuredMarks'),1);
  admin.run('setWorkspaceToolsOpen(false,{restoreFocus:false})');assert.equal(admin.run('ensuredMarks'),1,'closing does not read');
});

test('the app shell, page and server wire the board as an admin view with its own files',()=>{
  const app=readFileSync(new URL('./public/app.js',import.meta.url),'utf8');
  assert.match(app,/function selectRequestedView\(\) \{[^\n]*'workflow-board'/);
  assert.match(app,/if \(!isAdmin\(\) && \[[^\]]*'workflow-board'[^\]]*\]\.includes\(state\.tab\)\) state\.tab = 'home';/);
  assert.match(app,/'workflow-board': typeof workflowBoardPage==='function'\?workflowBoardPage:\(\)=>''/);
  const access=readFileSync(new URL('./public/workspace-access.js',import.meta.url),'utf8');
  assert.match(access,/view==='collected'\|\|view==='workflow-board'\)return isAdmin\(\)&&!/);
  const server=readFileSync(new URL('./server.mjs',import.meta.url),'utf8');
  assert.match(server,/loadOptionalFeature\('workflowBoardModules',\[\{file:'\.\/workflow-board\.mjs'[^\n]*'\.\/public\/workflow-board\.js',kind:'asset'\},\{file:'\.\/public\/workflow-board\.css',kind:'asset'\}\]\)/);
  const routes=readFileSync(new URL('./server-workspace-routes.mjs',import.meta.url),'utf8');
  assert.match(routes,/if\(workflowBoardRoutes&&\(path==='\/api\/workflow-board'\|\|path\.startsWith\('\/api\/workflow-board\/'\)\)&&await workflowBoardRoutes\(req,res,\{url,demoRequest\}\)\)return;/);
});

test('r1 GA1·GA4·GA5: Cookie masking respects line breaks and quoted values, and duplicate detection ignores key order',(t)=>{
  const emptyCookie=workflowBoardMask('Cookie:\nAccept: application/json');
  assert.match(emptyCookie,/Accept: application\/json/,'empty Cookie header never swallows the next line');
  const quotedCookie=workflowBoardMask('Cookie: sessionid="fixture-value"');
  assert.equal(quotedCookie.includes('fixture-value'),false,'quoted Cookie value is fully masked');
  const curlCookie=workflowBoardMask('curl -H "Cookie: sessionid=\\"abc\\"" https://example.test/api');
  assert.equal(curlCookie.includes('abc'),false);
  assert.match(curlCookie,/https:\/\/example\.test\/api/,'quoted curl Cookie header keeps the trailing URL');

  const f=fixture(t);
  const first=snapshotInput({generatedAt:'2026-12-02T00:59:00.000Z',workflows:[{id:'wf-a',name:'작업 A',status:'active',stage:'ops',actor:'windows'}]});
  const saved=f.service.saveSnapshot(f.admin,first);
  assert.equal(saved.stored,true);
  f.advance(25*3600000);
  // 키 순서(id와 name)만 뒤집은 동일 판 재전송
  const reordered=snapshotInput({generatedAt:'2026-12-02T00:59:00.000Z',workflows:[{name:'작업 A',actor:'windows',stage:'ops',status:'active',id:'wf-a'}]});
  const dup=f.service.saveSnapshot(f.admin,reordered);
  assert.equal(dup.stored,false,'reordered keys with same timestamp and content do not refresh syncedAt');
  assert.equal(dup.syncedAt,saved.syncedAt);
  assert.equal(dup.revision,saved.revision);
});

// r1 GA3(상세 스크롤 보존)은 실제 상세 시트(.wfb-sheet, .wfb-sheet-body)로 그리는 흐름 시험(r2 GA3)으로 옮겼다
test('r1 GA2: status shows data basis when synced over 2m after generation',async()=>{
  const syncedAt=new Date(Date.now()-60000).toISOString();
  const generatedAt=new Date(Date.now()-6*60000).toISOString();
  const calm=normalizeWorkflowBoardSnapshot(snapshotInput(),{now:NOW});
  const f=client({reply:()=>({hasSnapshot:true,syncedAt,revision:1,snapshot:{...calm,generatedAt}})});await f.load();
  const status=f.run('workflowBoardStatus()');
  assert.match(status,/자료는 .* 기준 \(6분 전\)/,'shows basis timestamp whenever gap is at least 2 minutes');
});

// ── r2 설계 검토(.tmp/검수/ws-workflow-board-20261202-설계검토.md)의 고칠 것 네 건 ──
test('r2 1: a secret name behind a ; in a link query drops the whole link, & secrets are still cut out, and harmless ; queries stay as they are',t=>{
  for(const bad of [
    'https://example.com/cb?next=1;token=abcd1234',
    'https://example.com/cb?next=1;%74oken=abcd1234&apiKey=secret',
    // & 비밀 칸을 지우면 남은 값의 ;가 %3B로 바뀌므로, 지우기 전에 본 ; 조각으로 막는다
    'https://example.com/cb?apiKey=secret&next=1;session=abc',
    'https://example.com/cb?a=1&b=2;x=3;access_token=zzz#frag',
    'https://example.com/cb?next=1;%2573ession=abc',
  ])assert.equal(workflowBoardLink(bad),'',bad);
  assert.equal(workflowBoardLink('https://example.com/cb?token=secret&page=2'),'https://example.com/cb?page=2');
  assert.equal(workflowBoardLink('https://example.com/cb?next=1;page=2'),'https://example.com/cb?next=1;page=2');
  assert.equal(workflowBoardLink('https://example.com/cb?next=1;keyword=x;design=y'),'https://example.com/cb?next=1;keyword=x;design=y','lookalike names behind ; stay');
  // & 비밀 칸만 지우면 남은 ;는 값 속 글자(%3B)로 남는다
  assert.equal(workflowBoardLink('https://example.com/cb?token=secret&next=1;page=2'),'https://example.com/cb?next=1%3Bpage%3D2');
  // 글 속 주소 가림과 같은 결이다. 글에서는 값을 가리고, 링크 칸에서는 링크째 버린다
  assert.equal(workflowBoardMask('https://example.com/cb?next=1;token=abcd1234'),'https://example.com/cb?next=1;token=[비공개키]');
  // 2000자 한도는 제어 문자를 지운 글로 재고, 짝 없는 대리 문자가 있어도 링크를 안전하게 만든다
  const long='https://example.com/'+'a'.repeat(1980);
  assert.equal(workflowBoardLink(long+'\u0007'.repeat(50)),long,'control characters do not count toward the limit');
  assert.equal(workflowBoardLink(long+'b'),'');
  assert.equal(workflowBoardLink('https://example.com/a\ud800'),'https://example.com/a%EF%BF%BD');
  const f=fixture(t);
  f.service.saveSnapshot(f.admin,snapshotInput({github:[{id:'g1',name:'tool',sourceUrl:'https://example.com/cb?next=1;token=abcd1234',homepage:'https://example.com/cb?next=1;page=2'}]}));
  const g=f.service.getSnapshot(f.admin).snapshot.github[0];
  assert.deepEqual([g.sourceUrl,g.homepage],['','https://example.com/cb?next=1;page=2']);
  assert.equal(JSON.stringify(f.store.get(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID)).includes('abcd1234'),false);
});

test('r2 2: values after quoted names in JSON dumps and JS objects are hidden, the fields around them stay, and curl and empty headers keep their old shape',t=>{
  assert.equal(workflowBoardMask('{"password": "hunter2", "Cookie": "sid=abc", "Authorization": "Basic dXNlcjpwYXNz", "ok": 1}'),
    '{"password": [비공개키], "Cookie": [비공개키], "Authorization": [비공개키], "ok": 1}');
  for(const [input,expected] of [
    ["{'password': 'hunter2', 'Set-Cookie': 'sid=abc; Path=/', 'Authorization': 'Bearer abc.def', ok: 1}","{'password': [비공개키], 'Set-Cookie': [비공개키], 'Authorization': [비공개키], ok: 1}"],
    // 따옴표 값 안의 이스케이프 따옴표는 값의 일부다
    ['{"api_key":"a\\"b","next":2}','{"api_key":[비공개키],"next":2}'],
    ['{"Cookie": "a=\\"b\\"; c=d", "ok": 1}','{"Cookie": [비공개키], "ok": 1}'],
    // 따옴표 없는 값은 } , ] 앞에서 멈춘다
    ['{password: hunter2}','{password: [비공개키]}'],
    ['{"set-cookie":sid,"next":[1]}','{"set-cookie":[비공개키],"next":[1]}'],
    ['{\n  "accessToken": "synthetic-token",\n  "Authorization": "Token abc",\n  "page": 2\n}','{\n  "accessToken": [비공개키],\n  "Authorization": [비공개키],\n  "page": 2\n}'],
    // curl 머리말과 줄 단위 머리말은 예전 꼴 그대로다. Authorization은 닫는 " 앞에서 멈춘다
    ['curl -H "Authorization: Basic dXNlcjpwYXNz" https://example.com','curl -H "Authorization: [비공개키]" https://example.com'],
    ['curl -H "Cookie: sid=abc; csrf=def" https://example.com','curl -H "Cookie: [비공개키]" https://example.com'],
    ["curl -H 'Cookie: sid=abc; csrf=def' https://example.com","curl -H 'Cookie: [비공개키]' https://example.com"],
    ['Set-Cookie: session=abc; Path=/; HttpOnly','Set-Cookie: [비공개키]'],
    ['Authorization: Bearer synthetic-bearer-value','Authorization: [비공개키]'],
    // 빈 머리말은 다음 줄을 먹지 않는다
    ['Cookie:\nAccept: application/json','Cookie:\nAccept: application/json'],
    ['Authorization:\nAccept: application/json','Authorization:\nAccept: application/json'],
    ['{"Cookie":\n"Accept": "application/json"}','{"Cookie":\n"Accept": "application/json"}'],
    ['{"Authorization":\n"Accept": "application/json"}','{"Authorization":\n"Accept": "application/json"}'],
    // 이름 끝이 비밀 낱말이 아니면 그대로다
    ['{"max_tokens": 100, "tokenizer": "bert", "cookieConsent": true}','{"max_tokens": 100, "tokenizer": "bert", "cookieConsent": true}'],
  ])assert.equal(workflowBoardMask(input),expected,input);
  const f=fixture(t);
  f.service.saveSnapshot(f.admin,snapshotInput({workflows:[{id:'w1',name:'로그',description:'요청 실패 {"password": "synthetic-pass", "Cookie": "sid=synthetic-cookie", "Authorization": "Basic c3ludGhldGlj", "ok": 1}'}]}));
  const stored=JSON.stringify(f.store.get(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID));
  for(const leak of ['synthetic-pass','synthetic-cookie','c3ludGhldGlj'])assert.equal(stored.includes(leak),false,leak);
  assert.equal(f.service.getSnapshot(f.admin).snapshot.workflows[0].description,'요청 실패 {"password": [비공개키], "Cookie": [비공개키], "Authorization": [비공개키], "ok": 1}');
});

test('r2 3: masking finishes on the whole text before the 4000-character cut, so a key or mail address across the edge leaves no piece and an emoji across the edge leaves no broken half',()=>{
  const max=WORKFLOW_BOARD_LIMITS.text;
  // 열쇠가 3984자에서 시작한다. 먼저 자르면 sk- 뒤 13자만 남아 모양 문턱(20자) 밑이라 그대로 새던 자리다
  const head='a '.repeat((max-16)/2),key='sk-'+'Z'.repeat(40);
  assert.equal(head.length,max-16);
  const cut=workflowBoardMask(head+key+' '+'b'.repeat(100));
  assert.equal(cut,head+'[비공개키] '+'b'.repeat(max-head.length-7));
  assert.equal(cut.length,max);assert.equal(/sk-|ZZZ/.test(cut),false);
  // 경계에 걸친 메일 주소도 통째로 가린다(먼저 자르면 someone@ex만 남아 메일 모양이 아니게 된다)
  const mailHead='a '.repeat((max-10)/2);
  assert.equal(workflowBoardMask(mailHead+'someone@example.com 뒤 글'),mailHead+'[계정] 뒤 글');
  // 이모지가 경계에 걸치면 앞 반쪽도 떼고, 경계 안에 다 들어오면 그대로 둔다
  const emoji='\u{1F600}';
  const split=workflowBoardMask('a'.repeat(max-1)+emoji+'b');
  assert.equal(split,'a'.repeat(max-1));assert.equal(split.isWellFormed(),true);
  const whole=workflowBoardMask('a'.repeat(max-2)+emoji+'b'.repeat(10));
  assert.equal(whole,'a'.repeat(max-2)+emoji);assert.equal(whole.length,max);
  // 원래 글의 짝 없는 대리 문자는 바꿔 두고, 제어 문자는 자르기 전에 지워 한도를 차지하지 않는다
  assert.equal(workflowBoardMask('x\ud800y'),'x�y');
  assert.equal(workflowBoardMask('\u0007'.repeat(10)+'a'.repeat(max)),'a'.repeat(max));
  // 붙어 이어진 메일 주소도 빠짐없이 가린다
  assert.equal(workflowBoardMask('a@b.co-c@d.com, x@y.org'),'[계정], [계정]');
});

test('r2 3: masking the whole text stays linear, so long runs without a mail address, long scheme-like runs and long backslash runs in quotes finish at once',()=>{
  const B='\\',n=400000;
  const inputs=['a'.repeat(n)+'@','x@'+'a.'.repeat(n/2),'a.'.repeat(n/2)+'@x','a-'.repeat(n/2)+'://',
    '"Cookie: '+B.repeat(n),"'Cookie: "+B.repeat(n),'{"Cookie": "'+B.repeat(n),'{"password": "'+B.repeat(n),"{'api_key': '"+B.repeat(n),'{"Authorization": "'+B.repeat(n),
    // r2 GA4: 닫는 따옴표 없는 쿠키 머리말 뒤에 공백만 길게 이어지는 글
    '"Cookie:'+' '.repeat(n),"'Cookie:"+' '.repeat(n),'Cookie:'+' '.repeat(n),'"Cookie:'+' \t'.repeat(n/2),'"Cookie: x'+'""'.repeat(n/2),' PASSWORD="'+B.repeat(n),
    // r2 GA2: 맨 이름 뒤 값의 괄호 무리
    'TOKEN='+'}'.repeat(n),'TOKEN='+'}a'.repeat(n/2),'Authorization: '+'}'.repeat(n)];
  for(const text of inputs){
    // 되짚기가 폭증하면 시험이 멈춰 버리지 않고 vm 시간 제한에 걸려 실패로 알린다
    const out=vm.runInNewContext('mask(text)',{mask:workflowBoardMask,text},{timeout:5000});
    assert.ok(out.length<=WORKFLOW_BOARD_LIMITS.text,text.slice(0,20));
  }
  // 본문 한도에 가까운 글 하나도 저장 정규화를 바로 지난다
  const big=snapshotInput({workflows:[{id:'w1',name:'긴 글',description:'a.'.repeat(900000)+'@x'}]});
  const snap=vm.runInNewContext('normalize(big,{now})',{normalize:normalizeWorkflowBoardSnapshot,big,now:NOW},{timeout:5000});
  assert.equal(snap.workflows[0].description.length,WORKFLOW_BOARD_LIMITS.text);
});

test('r2 4: a refused save says why, older for an earlier board and same for the same board sent again, while a stored save keeps its shape',async t=>{
  const f=fixture(t),counts={workflows:2,github:3,huggingface:2};
  const first=f.service.saveSnapshot(f.admin,snapshotInput());
  assert.deepEqual(first,{stored:true,syncedAt:f.iso(),revision:1,counts});
  f.advance(60000);
  assert.deepEqual(f.service.saveSnapshot(f.admin,snapshotInput()),{stored:false,reason:'same',syncedAt:first.syncedAt,revision:1,counts});
  assert.equal(f.service.saveSnapshot(f.admin,snapshotInput({generatedAt:'2026-12-02T13:00:00+09:00'})).reason,'same','the same instant written in another zone');
  assert.deepEqual(f.service.saveSnapshot(f.admin,snapshotInput({generatedAt:'2026-12-02T03:59:59.999999999Z',workflows:[]})),{stored:false,reason:'older',syncedAt:first.syncedAt,revision:1,counts});
  assert.equal(f.service.saveSnapshot(f.admin,snapshotInput({generatedAt:'2026-12-02T03:00:00Z'})).reason,'older','an earlier board is older even with the same content');
  assert.deepEqual(f.service.saveSnapshot(f.admin,snapshotInput({workflows:[]})),{stored:true,syncedAt:f.iso(),revision:2,counts:{workflows:0,github:3,huggingface:2}},
    'the same time with new content is stored, without a reason');
  // 라우트도 까닭을 그대로 전한다
  const {call}=routeHarness(t);
  const post=payload=>call({method:'POST',path:'/api/workflow-board/snapshot',payload});
  assert.equal((await post(snapshotInput())).payload.stored,true);
  const again=await post(snapshotInput()),older=await post(snapshotInput({generatedAt:'2026-12-02T03:00:00Z'}));
  assert.deepEqual([again.status,again.payload.stored,again.payload.reason],[200,false,'same']);
  assert.deepEqual([older.status,older.payload.stored,older.payload.reason],[200,false,'older']);
});

// ── r2 검수(.tmp/검수/ws-workflow-board-20261202-r2/지적표.md)의 GA1~GA5 ──
test('r2 GA1: an empty quoted Cookie header keeps its closing quote and the address after it, and filled headers are still hidden',()=>{
  for(const input of [
    'curl -H "Cookie:" https://example.test/api',
    'curl -H "Cookie: " https://example.test/api',
    "curl -H 'Cookie:' https://example.test/api",
    "curl -H 'Cookie: ' https://example.test/api",
    'curl -H "Set-Cookie:" https://example.test/api',
    // 공백만 있는 줄 단위 머리말도 다음 줄을 건드리지 않는다
    'Cookie:   \nAccept: application/json',
  ])assert.equal(workflowBoardMask(input),input,input);
  for(const [input,expected] of [
    ['curl -H "Cookie: a=1; b=\\"2\\"" https://example.test/api','curl -H "Cookie: [비공개키]" https://example.test/api'],
    ['curl -H "Cookie: sid=abc" -H "Accept: */*" https://example.test/api','curl -H "Cookie: [비공개키]" -H "Accept: */*" https://example.test/api'],
    ['["Cookie: sid=abc","Accept: */*"]','["Cookie: [비공개키]","Accept: */*"]'],
    ['{"Cookie": "sid=abc", "ok": 1}','{"Cookie": [비공개키], "ok": 1}'],
    ['Cookie: sid=abc\nAccept: application/json','Cookie: [비공개키]\nAccept: application/json'],
  ])assert.equal(workflowBoardMask(input),expected,input);
});

test('r2 GA2: a bare secret name hides a value that starts with } or runs across lines, while a quoted JSON name keeps the braces around it',()=>{
  for(const [input,expected] of [
    ['PASSWORD=}fixture','PASSWORD=[비공개키]'],
    ["PASSWORD='fixture-first\nfixture-second'",'PASSWORD=[비공개키]'],
    ['PASSWORD="line1\nline2" next','PASSWORD=[비공개키] next'],
    ['Authorization: }fixture','Authorization: [비공개키]'],
    ['{"password": 12345, "ok": 1}','{"password": [비공개키], "ok": 1}'],
    ['{"Authorization": "Basic xxx", "ok": 1}','{"Authorization": [비공개키], "ok": 1}'],
    ['{"Authorization": 12345}','{"Authorization": [비공개키]}'],
    ["{'api_key': 'a\\'b', 'next': 2}","{'api_key': [비공개키], 'next': 2}"],
    // 맨 이름 뒤 값의 가운데 }도 값이고, 값 끝에 붙은 }만 JS 객체의 닫는 괄호로 남긴다
    ['PASSWORD=abc}def next','PASSWORD=[비공개키] next'],
    ['{password: hunter2}','{password: [비공개키]}'],
    ['{Authorization: Bearer abc.def}','{Authorization: [비공개키]}'],
    ['TOKEN=]}x, ok','TOKEN=[비공개키], ok'],
    // 앞 규칙(--token)이 남긴 가림 표시를 다시 덮어도 괄호가 겹치지 않는다
    ['node a.js --token=abc}def HF_TOKEN=x','node a.js --token=[비공개키] HF_TOKEN=[비공개키]'],
  ])assert.equal(workflowBoardMask(input),expected,JSON.stringify(input));
  for(const leak of ['fixture','fixture-first','fixture-second','line1','line2'])
    for(const input of ['PASSWORD=}fixture',"PASSWORD='fixture-first\nfixture-second'",'PASSWORD="line1\nline2"','Authorization: }fixture'])
      if(input.includes(leak))assert.equal(workflowBoardMask(input).includes(leak),false,`${leak} in ${JSON.stringify(input)}`);
});

test('r2 GA4: a Cookie header without its closing quote and followed only by spaces finishes in linear time',()=>{
  // 앞 판은 콜론 뒤 공백을 앞머리와 값이 나눠 다시 훑어 공백 6만 자에서 2초 가까이 걸렸다
  for(const text of ['"Cookie:'+' '.repeat(60000),"'Cookie:"+' '.repeat(60000),'"Set-Cookie:'+' \t'.repeat(30000)]){
    let best=Infinity,out='';
    for(let round=0;round<3;round++){const started=performance.now();out=workflowBoardMask(text);best=Math.min(best,performance.now()-started);}
    assert.ok(best<50,`${JSON.stringify(text.slice(0,12))} took ${best.toFixed(1)}ms`);
    assert.ok(out.length<=WORKFLOW_BOARD_LIMITS.text);
  }
});

// 상세 칸까지 흉내 내는 계기판 뿌리. 상세 칸에 상세 시트를 그리면 실제 화면처럼 data-wfb-sheet가 붙은 .wfb-sheet와 그 안의 .wfb-sheet-body를
// 새로 만든다(다시 그린 요소의 스크롤은 0부터 시작한다). querySelectorAll은 가짜 DOM의 선택자 맞춤으로 걸러, 화면 코드가 엉뚱한 선택자를 쓰면 아무것도 찾지 못한다.
function fakeSheetBoardRoot(){
  const html={},sheets=[];
  const sink=name=>({get innerHTML(){return html[name]||'';},set innerHTML(value){html[name]=value;}});
  const status=sink('status'),tabs=sink('tabs'),body=sink('body'),note=sink('note');
  const detail={get innerHTML(){return html.detail||'';},set innerHTML(value){
    html.detail=value;sheets.length=0;
    const id=/<aside class="wfb-sheet"[^>]*data-wfb-sheet="([^"]*)"/.exec(value)?.[1];
    if(id===undefined)return;
    const sheet=fakeElement({wfbSheet:id},{classes:['wfb-sheet']});
    sheet.getAttribute=name=>name==='data-wfb-sheet'?id:null;sheet.scrollTop=0;
    const sheetBody=fakeElement({},{classes:['wfb-sheet-body'],parent:sheet});sheetBody.scrollTop=0;
    sheets.push(sheet,sheetBody);
  }};
  const parts={'[data-wfb-status]':status,'[data-wfb-tabs]':tabs,'[data-wfb-body]':body,'[data-wfb-detail]':detail};
  const root={contains:()=>false,
    querySelector:selector=>selector==='.wfb-stale'?(body.innerHTML.includes('class="wfb-stale"')?note:null):parts[selector]||null,
    querySelectorAll:selector=>sheets.filter(node=>node.matches(selector))};
  return {root,body,sheet:()=>sheets[0]||null,sheetBody:()=>sheets[1]||null};
}

test('r2 GA3: a long detail keeps its place when the 24-hour warning redraws it, and another item\'s detail starts at the top',async()=>{
  const f=client();await f.load();
  const board=fakeSheetBoardRoot();
  f.context.document.querySelector=selector=>selector==='[data-wfb-root]'?board.root:null;
  f.run('workflowBoardPage()');
  f.click({wfbAction:'open',wfbKind:'workflow',wfbIndex:'0',wfbKey:'open:workflow:0'});
  const before=board.sheetBody();
  assert.equal(before.closest('.wfb-sheet').getAttribute('data-wfb-sheet'),'workflow:0');
  assert.equal(board.body.innerHTML.includes('24시간 넘게'),false);
  // 긴 상세를 내려 읽는 중에 24시간 경고가 켜진다
  before.scrollTop=320;board.sheet().scrollTop=40;
  const age=hours=>f.run(`{const at=new Date(Date.now()-${hours}*3600000).toISOString();workflowBoard.data.syncedAt=at;workflowBoard.data.snapshot.generatedAt=at;}`);
  age(25);f.clock();
  assert.match(board.body.innerHTML,/PC 동기화가 24시간 넘게 멈춰 있어요/,'the warning redraws the board');
  assert.notEqual(board.sheetBody(),before,'the detail itself was drawn again');
  assert.equal(board.sheetBody().scrollTop,320,'the detail body keeps its place');
  assert.equal(board.sheet().scrollTop,40,'the sheet keeps its place');
  // 같은 상세를 그냥 다시 그려도 자리를 지킨다
  f.run('workflowBoardPaint()');assert.equal(board.sheetBody().scrollTop,320);
  // 다른 항목의 상세로 바로 바뀌면 맨 위에서 시작한다
  f.click({wfbAction:'open',wfbKind:'workflow',wfbIndex:'1',wfbKey:'open:workflow:1'});
  assert.equal(board.sheet().getAttribute('data-wfb-sheet'),'workflow:1');
  assert.deepEqual([board.sheet().scrollTop,board.sheetBody().scrollTop],[0,0]);
  // 닫았다가 처음 항목을 다시 열어도 맨 위에서 시작한다
  board.sheetBody().scrollTop=90;
  f.click({wfbAction:'close'});assert.equal(board.sheet(),null);
  f.click({wfbAction:'open',wfbKind:'workflow',wfbIndex:'0',wfbKey:'open:workflow:0'});
  assert.deepEqual([board.sheet().scrollTop,board.sheetBody().scrollTop],[0,0]);
});

test('r2 GA5: PowerShell doubled quotes inside a quoted Cookie header stay part of the value, and the address after it is kept',t=>{
  for(const [input,expected] of [
    ['curl.exe -H "Cookie: sessionid=""fixture-value""" https://example.test/api','curl.exe -H "Cookie: [비공개키]" https://example.test/api'],
    ["curl.exe -H 'Cookie: sessionid=''fixture-value''' https://example.test/api","curl.exe -H 'Cookie: [비공개키]' https://example.test/api"],
    // 값이 겹따옴표 하나뿐인 머리말도 값으로 보고 가린다
    ['curl.exe -H "Cookie: """ https://example.test/api','curl.exe -H "Cookie: [비공개키]" https://example.test/api'],
  ])assert.equal(workflowBoardMask(input),expected,input);
  const f=fixture(t);
  f.service.saveSnapshot(f.admin,snapshotInput({workflows:[{id:'w1',name:'PowerShell',description:'curl.exe -H "Cookie: sessionid=""fixture-value""" https://example.test/api'}]}));
  const stored=JSON.stringify(f.store.get(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID));
  assert.equal(stored.includes('fixture-value'),false);
  assert.equal(f.service.getSnapshot(f.admin).snapshot.workflows[0].description,'curl.exe -H "Cookie: [비공개키]" https://example.test/api');
});
