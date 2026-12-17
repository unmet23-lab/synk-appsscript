import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import 판 from '../tools/오리진판.js';
import {현재표시} from '../tools/오리진성과보고.mjs';
import 장부 from '../tools/서버자동화/lib/게시장부.cjs';
import {게시학습,게시분류,게시질의,형식분석} from '../tools/lib/오리진게시학습.mjs';
import {관련점검} from '../tools/lib/오리진엔진대조.mjs';
import {작업제안} from '../tools/lib/개선기획.mjs';
import {작업판단} from '../tools/lib/오리진판단기록.mjs';
import {엔진현황,미완료} from '../tools/lib/오리진엔진기록.mjs';
import {추천연결,근거안내,효과집계,판단효과,작업범위} from '../tools/lib/오리진판단효과.mjs';

const t=Date.parse('2026-12-17T15:05:00+09:00'), m=60_000, day=86400000;
const row=(format,post='youtube:private')=>({kind:'판정',point:'72h',post,format,platform:post.split(':')[0],at:new Date(t).toISOString()});
const group=(tag,labels)=>({tag,n:12,posts:10,poor:5,samples:labels.map((y,i)=>[i+1,y])});
test('현재와 옛 장부를 같은 게시물로 대조하고 충돌과 시점 밖, 임의 키는 보류한다',()=>{
  const rows=[row('youtube-shorts'),row('youtube-shorts'),row('youtube-video','youtube:b'),
    row('instagram-post','instagram:x'),row("x');drop table","youtube:noise"),
    row('instagram-post','youtube:other'),{...row('youtube-video','youtube:future'),at:new Date(t+1).toISOString()},
    {...row('youtube-video','youtube:7day'),point:'7d'}];
  const ids=게시분류(rows,t);
  assert.equal(ids.size,5);
  assert.deepEqual([...ids.values()],['youtube-shorts','youtube-video','instagram-post',null,null]);
  const sql=게시질의(ids);
  assert.doesNotMatch(sql,/private|noise|other|future|7day|insert|drop table|update |delete /i);
  for(const key of ['SCRUBBED_VERIFIED','training_eligible_after<=now()','SYSTEM_INTERNAL','count(synk_user_id)=0',
      'count(*)=1','ties=1','rn=1','frontier_assimilation_id is null','t.sovereign_model_id is null','internal-post-perf','interval \'90 days\'']) assert.ok(sql.includes(key));
  assert.throws(()=>게시질의(new Map([["x'::text",'youtube-shorts']])));
  const clash=[row('youtube-video'),row('youtube-shorts'),row('youtube-video')];
  assert.deepEqual([...게시분류(clash,t).values()],[null]);
  assert.match(게시질의(게시분류(clash,t)),/select null::text,null::int where false/);
  assert.equal(게시분류([{...clash[0],at:new Date(t-91*day).toISOString()},clash[1]],t).get([...게시분류(clash,t).keys()][0]),'youtube-shorts');
  const many=Array.from({length:10001},(_,i)=>({...row('youtube-video','youtube:'+i),at:new Date(t-10001+i).toISOString()}));
  const bounded=게시분류(many,t);
  assert.equal(bounded.size,10000);
  assert.ok(bounded.has([...게시분류(many.slice(-1),t).keys()][0]));
  assert.doesNotThrow(()=>게시질의(bounded));
});

test('같은 플랫폼의 다른 형식은 합치지 않고 시간순 80%와 20%를 별도로 확인한다',()=>{
  const g=형식분석([group(0,Array(25).fill('good')),group(1,[...Array(24).fill('good'),'poor']),
    group(2,[]),group(null,[])]);
  assert.deepEqual([g.전체,g.미분류,g.플랫폼수,g.형식수],[48,12,2,3]);
  assert.deepEqual(g.구간.map(r=>[r.학습,r.검증,r.판정]),[[20,5,'CANDIDATE'],[20,5,'DISAGREEMENT'],[0,0,'적격 없음']]);
  assert.ok(!JSON.stringify(g).includes('promotable'));
  assert.throws(()=>형식분석([group(-1,[])]));
  assert.throws(()=>형식분석([group(0,['내용'])]));
  assert.throws(()=>형식분석([{...group(1,[]),poor:11}]));
  const 같은때=group(2,Array(25).fill('good'));같은때.samples.forEach(x=>x[0]=1);
  assert.equal(형식분석([같은때]).구간[0].학습,0);
});
const id='261217-ALL-sample-task';
const plan={id,확인:[{유형:'파일 경로'}],사례:[{id:'261201-LIFE-origin'}]};
const card=(제목='오리진 자율 기획의 승인 조건과 회귀 시험',한문장='',부수='')=>({id,제목,머리:{상태:'기획됨'},
  절:new Map([['한 문장',{시작:0,끝:1}],['만들 것',{시작:1,끝:2}]]),줄들:[{글:한문장},{글:부수}],전체기록:[]});
const e={날:'2026-12-17',시각:new Date(t).toISOString(),목록:['taste','fluency','motif','guard'].map(종류=>
  ({종류,판단:'추천',업무:종류,우선점검:종류+' 점검',재현조건:[]}))};
const 권고=(구분,선택)=>({구분,대상:구분==='원인'?'파일 경로':id,결과:'제안',선택,내용:선택});
const 판단={상태:'성공',문항수:3,목록:[권고('원인','경로 오해'),권고('개선','파일 경로'),권고('사례',plan.사례[0].id)]};
const 개선={판단,분석:{예정:[plan]}};
const 목록=추천연결([card()],개선,e);
const 일={...e,연결:목록};
test('실제 목적과 관련된 업무에만 근거를 표시하고 링크, 곁가지 절차와 제외 조건은 무시한다',()=>{
  const tags=(...x)=>관련점검(card(...x),e).map(x=>x.종류);
  assert.deepEqual(tags('TOPIK 시험 달력으로 게시 주제를 정한다','달력으로 주제를 예약한다','기획 회차가 오리진 자율 기획 후보를 읽는다'),['taste']);
  assert.deepEqual(tags('수집 동기화가 바로잡은 글을 다시 덮지 않게 한다','기획 회차가 수집 자료를 확인한다'),['guard']);
  assert.deepEqual(tags('자료 수집 자동화'),[]);
  assert.deepEqual(tags('댓글 안내','몽골어 릴스에 답한다'),['taste','fluency']);
  assert.deepEqual(tags('오리진 자율 기획은 제외'),[]);
  assert.deepEqual(tags('오리진 자율 기획 후보 선택 개선, 자동 발의는 제외'),['motif']);
  assert.deepEqual(tags('후보 개선','','오리진 자율 기획 후보 선택 개선'),['motif']);
  assert.deepEqual(tags('자동 발의 승인 조건'),['motif']);
  assert.deepEqual(tags('자료 안내','`docs/오리진 자율 기획`'),[]);
  assert.equal(관련점검(card(),e).every(x=>!!x.근거),true);
});
test('4개 업무와 기존 세 가지를 연결하고 보류, 바뀐 후보와 미기록 항목은 적용 문구에서 뺀다',()=>{
  const 장=card('몽골어 쇼츠, 오리진 자율 기획의 승인 조건과 회귀 시험');
  assert.equal(추천연결([장],개선,e).length,7);
  assert.equal(추천연결([장],null,e),null);
  for (const p of [undefined,{상태:'판단 확인 필요',목록:[],문항수:3}])
    assert.equal(추천연결([장],{...개선,판단:p},e),null);
  assert.equal(추천연결([장],{...개선,판단:{상태:'조회 전',목록:[],문항수:0}},e).length,4);
  const now=근거안내(장,plan,[판단.목록[1],판단.목록[2]],일,판단);
  assert.equal(now.length,5);
  assert.ok(now.every(x=>x.커밋표식==='[판단 '+x.코드+']'));
  assert.deepEqual(근거안내(장,plan,판단.목록,일,판단).map(x=>x.코드).sort(),now.map(x=>x.코드).sort());
  assert.ok(now.find(x=>x.구분==='사례').적용문구.startsWith('사례적용 '));
  assert.deepEqual(근거안내(장,plan,[],{...일,연결:[]},판단),[]);
  assert.deepEqual(근거안내(장,plan,[{...판단.목록[1],결과:'보류'}],{...일,목록:[]},null),[]);
  assert.deepEqual(근거안내(장,plan,[{...판단.목록[1],내용:'바뀜'}],{...일,목록:[]},null),[]);
});
test('작업 명령이 반환한 형식 그대로 근거를 표시하고 응답 모양이 바뀌면 건너뛴다',async()=>{
  const 장=card(),p=작업제안(장,[]);
  const a=await 작업판단(장,p,{변화:{유형별:[]}},t);
  assert.ok(Array.isArray(a));
  assert.deepEqual(근거안내(장,p,a,일,null).map(x=>x.구분),['motif','guard']);
  assert.deepEqual(근거안내(장,p,null,일,null),[]);
  assert.deepEqual(근거안내(장,{id},a,일,null),[]);
});
const code=k=>목록.find(x=>x.구분===k).코드;
const 적용=(k,분=2)=>({ms:t+분*m,종류:'적음',글:'판단적용 '+code(k)+' abcdef0'});
const review={ms:t+6*m,날:'2026-12-17',이전:'검수중',상태:'반영됨',덧말:{검수:'고쳐서 통과(2회)'}};
const 확인=sha=>({sha,ms:t+m});
const count=(기록,options={},daily=[일])=>효과집계(daily,[{...card(),전체기록:기록}],t+day+9*m,{확인,...options});
test('당일 자료가 사라지거나 질문을 만들지 못하면 변경으로 확정하지 않는다',async()=>{
  const v={개선:{분석:{변화:{유형별:[]}},판단},반복:{첫시험:[]},화면:[]};
  const read=()=>현재표시([{...card(),기록:[]}],일,v,t,[]);
  const 정상=await read();
  assert.equal(정상.표시.get(id)?.size,2);
  assert.equal(정상.유효성조회.상태,'정상');
  const 실패=await 현재표시([null],일,v,t,[]);
  assert.equal(실패.유효성조회.상태,'사례 조회 실패');
  v.개선.판단={상태:'조회 전',문항수:3,목록:[]};
  const 없음=await read();
  assert.equal(없음.표시.size,0);
  assert.equal(없음.유효성조회.상태,'당일 판단 확인 필요');
  v.개선.판단=판단;
  v.개선.분석.변화=null;
  const 오류=await read();
  assert.equal(오류.표시.size,0);
  assert.deepEqual(오류.유효성조회,{상태:'작업 대조 실패',확인작업:0,작업오류:1});
});
test('당일 표시와 누적 추천을 구분하고 보류한 작업의 과거 적용도 보존한다',()=>{
  const 표시=new Map([[id,new Set([code('guard'),code('개선')])]]);
  const daily=[{...일,연결:목록.filter(x=>x.구분!=='사례')}];
  const q=(장,일별,현재)=>효과집계(일별,[장],t+10*m,{확인,표시:현재});
  const a=q(card(),[일],표시);
  assert.equal(a.전체.추천,5);
  assert.equal(a.현재.추천,2);
  assert.equal(a.유효성['후보 변경'],3);
  assert.equal(q(card(),[일],undefined).유효성['확인 필요'],5);
  assert.equal(q(card(),[일],new Map([[id,new Set()]])).현재.추천,0);
  const yesterday={...일,날:'2026-12-16',시각:new Date(t-day).toISOString()};
  const b=q(card(),[yesterday,...daily],표시);
  assert.equal(b.유효성['지난 추천'],1);
  assert.equal(b.현재.추천,2);
  assert.equal(q(card(),[yesterday],표시).유효성['확인 필요'],5);
  const c=q({...card(),머리:{상태:'보류'},전체기록:[적용('개선'),review]},[일],표시);
  assert.equal(c.유효성['작업 보류'],5);
  assert.equal(c.현재.추천,0);
  assert.equal(c.전체.적용,1);
  assert.equal(c.검수.수정횟수,2);
  assert.equal(q({...card(),머리:{상태:'반영됨'}},[일],표시).유효성['단계 종료'],5);
});
test('적용 전과 같은 분, 미래 지적을 가르고 같은 작업과 유형의 재지적은 한 번만 센다',()=>{
  const 이력=new Map([[id,{유형:new Map([['파일 경로',t-m]]),
    유형시각:new Map([['파일 경로',[t-m,t+2*m+2000,t+3*m,t+4*m,t+day*2]]])}]]);
  const v=count([적용('원인'),적용('개선'),review],{이력});
  assert.equal(v.전체.같은유형재지적확인,2);
  assert.deepEqual(v.지적대조,{작업유형수:1,적용전:1,같은분:1,적용후:2,재지적작업:1});
  assert.equal(count([적용('개선')],{이력}).지적대조.작업유형수,0);
});
test('재추천과 같은 작업에 겹친 시험은 중복을 빼고 이후의 검수 및 재지적을 따로 센다',()=>{
  const 이력=new Map([[id,{유형:new Map([['파일 경로',t+5*m]])}]]);
  const v=count([적용('개선'),적용('guard'),review],{이력},[일,{...일,시각:new Date(t+day).toISOString(),날:'2026-12-18'},e]);
  assert.equal(v.전체.추천,5);
  assert.equal(v.전체.적용,2);
  assert.equal(v.적용작업,1);
  assert.equal(v.검수.횟수,1);
  assert.equal(v.검수.수정횟수,2);
  assert.equal(v.전체.같은유형재지적확인,1);
  assert.equal(v.이전형식,1);
  assert.equal(count([적용('개선'),review],{이력:new Map([[id,{유형:new Map([['파일 경로',t-m]])}]])}).전체.같은유형재지적확인,0);
});
test('추천 전과 미래의 기록, 다른 작업, 미확인 커밋, 사전 검수와 철회를 적용 실적으로 세지 않는다',()=>{
  assert.equal(count([적용('개선',-1),적용('개선',2000)]).전체.적용,0);
  assert.equal(count([적용('개선')],{확인:()=>null}).전체.적용,0);
  assert.equal(count([적용('개선')],{확인:()=>({ms:t-10})}).전체.적용,0);
  assert.equal(count([적용('개선')],{확인:()=>({ms:t+4*m})}).전체.적용,0);
  assert.equal(count([review,적용('개선',7)]).검수,null);
  const v=count([적용('개선'),review,{ms:t+8*m,종류:'적음',글:'판단철회 '+code('개선')}]);
  assert.equal(v.전체.철회,1);assert.equal(v.검수,null);
  assert.equal(count([적용('개선')],{},[{...일,연결:목록.map(x=>({...x,id:'다른-작업'}))}]).전체.적용,0);
  assert.equal(count([]).전체.미확인,5);
});
test('추천과 같은 분의 커밋을 초 단위로 대조하고 같은 분의 검수를 판에 적힌 차례로 센다',()=>{
  const days=[{...일,시각:new Date(t+30123).toISOString()}];
  const first=적용('guard',0),second=적용('개선',0),검수={...review,ms:t};
  const options={확인:sha=>({sha,ms:t+32000})};
  assert.equal(count([first],{확인:sha=>({sha,ms:t+30000})},days).전체.적용,0);
  const a=count([first,검수,second],options,days);
  assert.equal(a.전체.적용,2);
  assert.equal(a.검수.수정횟수,2);
  const 철회={ms:t,종류:'적음',글:'판단철회 '+code('guard')};
  assert.equal(count([first,철회],options,days).전체.철회,1);
  assert.equal(count([철회],options,days).전체.철회,0);
  assert.equal(count([first,철회],{확인:sha=>({sha,ms:t+30000})},days).전체.철회,0);
});
test('타 부서 적용 기록은 사례 장부와 일치해야 한다',()=>{
  const 원본=plan.사례[0].id, rec={ms:t+2*m,종류:'적음',글:'사례적용 '+원본+' abcdef0'};
  assert.equal(count([rec]).전체.적용,0);
  const v=count([rec,review],{사례표:[{적용:id,원본,근거커밋:'abcdef0'}]});
  assert.equal(v.전체.적용,1);assert.equal(v.구분별.사례.검수확인,1);
});
test('형식별 숫자와 원문은 모델에 전달하지 않고 최초 연결은 재조회해도 바뀌지 않는다',async t0=>{
  const dir=mkdtempSync(join(tmpdir(),'origin-impact-test-'));
  t0.after(()=>rmSync(dir,{recursive:true,force:true}));
  t0.mock.method(장부,'snapshot',()=>({text:[row('youtube-shorts'),row('youtube-video','youtube:another-private')].map(x=>JSON.stringify(x)).join('\n')}));
  let sql;
  const 게시=await 게시학습({query:async q=>{
    sql=q;
    return [{...group(0,[]),n:137,posts:137,poor:85,extra:'private'},group(1,[])];
  }},t);
  assert.equal(게시.상태,'성공');
  assert.doesNotMatch(sql,/private/);
  assert.equal(sql.match(/[a-f0-9]{64}/g).length,2);
  const rows=[{family:'taste',features:{horizon:'AD_WATCH_72H'},outcome:'poor',variant:0,n:149,total:149}];
  let n=0;
  const f={dir,read:async()=>({rows,게시}),local:async()=>({ok:false}),choose:async q=>{
    n++;assert.match(q.taste.instructions,/플랫폼과 게시 형식/);
    assert.doesNotMatch(JSON.stringify(q),/137|149|youtube|private/);
    return {ok:true,model:'gemini-decision-2',answers:{taste:{type:'choice',choice:'focus',confidence:.9}}};
  }};
  const record=await 엔진현황(t,true,f,v=>추천연결([card('쇼츠')],개선,v));
  assert.equal(record.목록[0].게시학습.형식수,2);
  assert.equal(record.연결.filter(r=>r.구분==='taste').length,1);
  assert.deepEqual(await 엔진현황(t,true,f,()=>[]),JSON.parse(JSON.stringify(record)));
  assert.equal(n,1);
  assert.ok(!readFileSync(join(dir,record.날+'.json'),'utf8').includes('private'));
  const partial=await 엔진현황(t+day,true,{...f,choose:async()=>({ok:false})},()=>{throw new Error('판 오류')});
  assert.equal(partial.연결상태,'기획 대조 확인 필요');
});
test('장부와 조회, 형식 검증 실패는 원문을 버리고 원인이 된 단계만 기록한다',async t0=>{
  let text=JSON.stringify(row('youtube-video'));
  t0.mock.method(장부,'snapshot',()=>({text}));
  for (const [query,사유] of [[async()=>{throw Error('private')},'원장 조회'],[async()=>[group(99,[])],'형식별 검증']]) {
    assert.deepEqual(await 게시학습({query},t),{상태:'분류 확인 필요',사유});
  }
  text='private';
  assert.deepEqual(await 게시학습({},t),{상태:'분류 확인 필요',사유:'게시 장부'});
});
test('설계의 변경 목록에서 파일, 하위 폴더와 같은 곳에 나열한 파일만 더한다',()=>{
  const 장=판.장풀기([
    '## 설계','- 새로: `tools/목록밖.js`','### 바꿀 파일',
    '- 새로: `./tools/새로.js`, `experiences/앱/public/`, `tools/`, `tests/비교.js`처럼',
    '- 고침: `experiences/앱/app.js`(`#mn` 우선)와 `i18n.mjs`, 그 시험, `tools/한국어/목록.json`',
    '- 고침(입구): `tools/입구.js`','- 고침, 재생기: `lib/p.js`, `strings.mjs`, `style.css`',
    '- 고침, 말하기 서버(SYNK-talk 저장소): `lib/다른.js`','- 이 저장소: `docs/기획.md`',
    '- 참고: `lib/예시.js`','- 새로: `/tmp/x.js`, `tools/../x.js`, `주소.im/page/`, `node tools/check.js`',
    '```md','- 새로: `tools/예제.js`','```','### 시험 계획','- 새로: `tools/검사.js`',
    '## 하지 않을 것','### 바꿀 파일','- 고침: `tools/제외.js`','## 완료 조건','- `tests/기존.js`'
  ].join('\n'));
  for (const f of ['tools/새로.js','experiences/앱/public/x/y.js','experiences/앱/app.js','experiences/앱/i18n.mjs',
    'tools/한국어/목록.json','tools/입구.js','lib/p.js','lib/strings.mjs','lib/style.css','docs/기획.md','tests/기존.js']) {
    assert.equal(작업범위(장,[f]),true,f);
  }
  for (const f of ['tools/목록밖.js','experiences/앱/public2/y.js','i18n.mjs','lib/i18n.mjs','tools/예제.js',
    'tools/제외.js','tools/검사.js','lib/다른.js','lib/예시.js','tests/비교.js','tmp/x.js','x.js','주소.im/page/x',
    'tools/check.js','tools/기타.js']) assert.equal(작업범위(장,[f]),false,f);
});
test('고치지 않음은 다른 절의 명시와 넓은 폴더보다 우선하며 다른 변경의 근거는 유지한다',()=>{
  const 장=판.장풀기([
    '## 설계','### 바꿀 파일','- 고침: `app/자산/`, `tools/금지.js`',
    '- 고치지 않음: `app/자산/보존/` 전부, `tools/금지.js`, 셈(`core.mjs`), `tests/` 전부',
    '## 만들 것','- `tools/금지.js`와 비교, `tests/시험.js`','## 완료 조건','- `app/자산/보존/a.js`, `app/자산/core.mjs`'
  ].join('\n'));
  const 제외=['tests/시험.js','app/자산/보존/a.js','app/자산/보존/b.js','tools/금지.js','app/자산/core.mjs'];
  assert.equal(작업범위(장,제외),false);
  assert.equal(작업범위(장,[...제외,'app/자산/보존본/a.js']),true);
});
test('변경과 제외의 설명, 점 폴더와 같은 이름인 다른 앱의 파일을 구별한다',()=>{
  const 장=판.장풀기([
    '## 설계','### 바꿀 파일','- 고침(이 저장소): `tools/a.js`, `.github/workflows/a.yml`',
    '- 고침: `experiences/새앱/core.mjs`, `tools/b.js`',
    '- 고치지 않음: `tools/b.js`의 출력 형식, 60초 확인의 셈(`core.mjs`)',
    '- 고치지 않음(이번 범위 제외): `tools/금지.js`, `.github/workflows/b.yml`, `c.yml`',
    '<!--','- 새로: `tools/주석.js`','-->',
    '## 완료 조건','- `tools/금지.js`, `.github/workflows/b.yml`, `.github/workflows/c.yml`, `experiences/기존앱/core.mjs`'
  ].join('\n'));
  for (const f of ['tools/a.js','tools/b.js','.github/workflows/a.yml','experiences/새앱/core.mjs']) {
    assert.equal(작업범위(장,[f]),true,f);
  }
  assert.equal(작업범위(장,['tools/금지.js','.github/workflows/b.yml','.github/workflows/c.yml',
    'experiences/기존앱/core.mjs','tools/주석.js']),false);
});
test('실제 판 형식과 임시 저장소, 검수묶음에서 채택과 수정 및 같은 유형의 재지적을 읽는다',t0=>{
  const cwd=mkdtempSync(join(tmpdir(),'origin-evidence-'));
  t0.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const env={...process.env,GIT_AUTHOR_DATE:new Date(t+m).toISOString(),GIT_COMMITTER_DATE:new Date(t+m).toISOString()};
  for (const key of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_COMMON_DIR','GIT_OBJECT_DIRECTORY']) delete env[key];
  const git=(...a)=>execFileSync('git',['-c','user.name=Sample','-c','user.email=test@example.invalid',
    '-c','commit.gpgSign=false','-c','core.hooksPath=.git/no-hooks',...a],{cwd,env,encoding:'utf8',windowsHide:true}).trim();
  git('init','-q');
  const board=join(cwd,'docs','오리진','판');
  mkdirSync(board,{recursive:true});
  mkdirSync(join(cwd,'tools'));
  const planFile=join(board,id+'.md');
  const planText=['# 작업','## 설계','### 바꿀 파일','- 새로: `tools/설계.js`','- 고치지 않음: `tools/금지.js`',
    '## 만들 것','- 위치 `tools/대상.js`, 비교할 `tools/금지.js`','## 하지 않을 것','- `tools/다른.js`','## 기록',''].join('\n');
  writeFileSync(planFile,planText);
  const 저장=(file,msg)=>{
    if (file) writeFileSync(join(cwd,file),msg+'\\n'+git('status','--porcelain').length);
    git('add','--','.');
    git('commit','--allow-empty','-qm',msg);
    return git('rev-parse','HEAD');
  };
  const 표식='작업 [판단 '+code('개선')+']';
  const design=저장('tools/설계.js',표식);
  const denied=저장('tools/금지.js',표식);
  const unrelated=저장('tools/다른.js',표식);
  const noTag=저장('tools/대상.js','sample');
  const empty=저장(null,표식);
  const sha=저장('tools/대상.js',표식);
  writeFileSync(planFile,planText.replace('대상.js','다른.js').replace('설계.js','뒤늦게.js'));
  const logOnly=저장(null,표식);
  git('update-ref','refs/remotes/origin/master',logOnly);
  const 이름='origin-'+id,dir=join(cwd,'.tmp','검수',이름);
  mkdirSync(dir,{recursive:true});
  writeFileSync(join(dir,'묶음.json'),JSON.stringify({이름,만든때:new Date(t+4*m).toISOString(),도구:'tools/검수묶음.mjs'}));
  writeFileSync(join(dir,'지적표.json'),JSON.stringify({이름,지적:[{문제:'경로 구분자 오류',등급:'P2',처리:'반영'}]}));
  for (const [key,offset] of [['before',1],['after',5]]) {
    const 이름2=이름+'-'+key,d=join(cwd,'.tmp','검수',이름2);
    mkdirSync(d);
    writeFileSync(join(d,'묶음.json'),JSON.stringify({이름:이름2,만든때:new Date(t+offset*m).toISOString(),도구:'tools/검수묶음.mjs'}));
    writeFileSync(join(d,'지적표.json'),JSON.stringify({이름:이름2,지적:Array(2).fill({문제:'경로 구분자 오류',등급:'P2',처리:'반영'})}));
  }
  const 장=판.장풀기(['# 작업','- 상태: 반영됨','## 기록',
    '- 2026-12-17 15:07 시험: 적음 — 판단적용 '+code('개선')+' '+sha,
    '- 2026-12-17 15:08 시험: 검수중',
    '- 2026-12-17 15:11 시험: 반영됨 — 검수 「고쳐서 통과(2회)」',''].join('\n'),id+'.md');
  const v=판단효과([일],[장],t+10*m,cwd,[]);
  assert.equal(v.전체.적용,1);
  assert.equal(v.검수.수정횟수,2);
  assert.equal(v.전체.같은유형재지적확인,1);
  assert.deepEqual(v.지적대조,{작업유형수:1,적용전:1,같은분:0,적용후:2,재지적작업:1});
  assert.doesNotMatch(JSON.stringify(v),/대상\.js|다른\.js|경로 구분자 오류/);
  const 재판정=h=>판단효과([일],[{...장,전체기록:장.전체기록.map(x=>({...x,글:x.글?.replace(sha,h)}))}],t+10*m,cwd,[]);
  assert.equal(재판정(design).전체.적용,1,'해당 커밋의 설계에만 있는 대상');
  for (const h of [denied,unrelated,noTag,empty,logOnly]) {
    const z=재판정(h);
    assert.equal(z.전체.적용,0);
    assert.equal(z.근거확인필요,1);
    assert.equal(z.검수,null);
  }
  git('update-ref','-d','refs/remotes/origin/master');
  assert.equal(판단효과([일],[장],t+10*m,cwd,[]).전체.적용,0);
});
test('같은 날 실패한 분류와 추천만 다시 읽고 복구 전의 사용을 성과로 세지 않는다',async t0=>{
  const dir=mkdtempSync(join(tmpdir(),'origin-retry-'));
  t0.after(()=>rmSync(dir,{recursive:true,force:true}));
  let call=0,reads=0;
  const rows=[{family:'taste',features:{horizon:'AD_WATCH_72H'},outcome:'poor',variant:0,n:13,total:13}];
  const f={dir,read:async()=>({rows,게시:++reads===1?{상태:'분류 확인 필요'}:형식분석([group(1,[])])}),
    local:async()=>({ok:false}),choose:async()=>{call++;return {ok:false}}};
  const v=await 엔진현황(t,true,f,()=>null);
  const file=join(dir,v.날+'.json'),raw=readFileSync(file,'utf8');
  assert.ok(미완료(v));
  const a=count([],{},[v]);
  assert.deepEqual([a.이전형식,a.연결실패일,a.분류실패일],[0,1,1]);
  assert.ok(미완료(await 엔진현황(t+m,false,f)));
  const b=await 엔진현황(t+2*m,true,f,()=>null);
  assert.equal(b.목록[0].게시학습.대조차이,-1);
  assert.ok(미완료(b));
  const c=await 엔진현황(t+3*m,true,f,()=>목록);
  assert.equal(미완료(c),false);
  assert.equal(c.시각,v.시각);
  assert.equal(c.연결시각,new Date(t+3*m).toISOString());
  assert.equal(count([적용('개선')],{},[c]).전체.적용,0);
  assert.deepEqual(await 엔진현황(t+4*m,true,f,()=>[]),c);
  assert.equal(readFileSync(file,'utf8'),raw);
  assert.deepEqual([reads,call],[2,1]);
});
test('별도 작업판에서 운영 판단효과를 노출하지 않는다',t0=>{
  const dir=mkdtempSync(join(tmpdir(),'origin-cli-'));
  t0.after(()=>rmSync(dir,{recursive:true,force:true}));
  const env={...process.env,HOME:dir,USERPROFILE:dir,SYNK_ORIGIN_BOARD_DIR:'mock'};
  for (const k of ['NODE_TEST_CONTEXT','CI','SYNK_ORIGIN_SHARED_ROOT','SYNK_SITE_VISITS_LEDGER',
      'SYNK_SITE_VISITS_SUMMARY','SYNK_REVIEW_DIR','SYNK_ORIGIN_INBOX_DIR']) delete env[k];
  const r=spawnSync(process.execPath,[fileURLToPath(new URL('../tools/오리진성과보고.mjs',import.meta.url)),'--판단효과'],
    {encoding:'utf8',env});
  assert.equal(r.status,1);
  assert.deepEqual(JSON.parse(r.stdout),{상태:'기준 자료 확인 필요'});
});
