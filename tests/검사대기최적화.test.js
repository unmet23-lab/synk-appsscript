'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { 순서대로, 남은폭 } = require('../tools/lib/관련시험줄.cjs');
const { 작업본패치수집, 희소무늬맞나 } = require('../tools/일꾼시험.js');
const { ego슬롯잡기 } = require('../tools/lib/ego차례.js');

function 임시(t, 이름='synk-관련시험-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 이름));
  t.after(() => fs.rmSync(dir, { force:true, recursive:true, maxRetries:5 }));
  return dir;
}
const 줄 = (...rows) => rows.map(r=>JSON.stringify(r)+'\n').join('');
const 머리 = { 몰이판:1, 수:4 };
const 넷 = [0,1,2,3].map(번호=>({번호, 시작:true}));
const 셋완료 = [2,1,0].map(번호=>({번호, 종료:0, 신호:null}));
const 기록 = (d, ...rows) => fs.writeFileSync(path.join(d,'장부.jsonl'),줄(...rows));

function 조건(t) {
  const 폴더 = 임시(t, 'slot-spec-');
  const 설정 = { 수:2, 공유:true, 작업폴더:임시(t), 파일수:4, 기다림ms:30, 간격ms:10 };
  let 시각 = 0;
  const 방법 = { 잠그기:()=>()=>{}, 살아있나:n=>n!==99, 잠깐:n=>{시각+=n;}, 단조ms:()=>시각,
    표식:/^\d{15}-(\d+)-[0-9a-z]+\.lock$/, 자리낡음ms:1800000 };
  const 신청 = (옵션={}, 주입={}) => 순서대로(폴더,{...설정,...옵션},{...방법,...주입});
  return { 폴더, 신청, 파일:()=>fs.readdirSync(폴더) };
}

test('완료한 파일만큼만 자리를 돌려주고 중간에 끊긴 줄과 중복 기록은 믿지 않는다', t=>{
  const 작업폴더 = 임시(t), {폴더, 신청, 파일} = 조건(t);
  const a = 신청({작업폴더});
  const 표 = path.join(폴더, 파일()[0]);
  assert.equal(남은폭(표),4);
  기록(작업폴더,머리,...넷,...셋완료);
  assert.equal(남은폭(표),1);
  fs.appendFileSync(path.join(작업폴더,'장부.jsonl'),'{"번호":');
  assert.equal(남은폭(표),4);
  기록(작업폴더,머리,...넷,...셋완료,셋완료[1]);
  assert.equal(남은폭(표),4);
  기록(작업폴더,{몰이판:1,수:8},...넷,...셋완료);
  assert.equal(남은폭(표),4);
  기록(작업폴더,머리,...넷.slice(0,1),{번호:0,종료:0});
  assert.equal(남은폭(표),3);
  a.놓기();
  assert.deepEqual(파일(),[]);
});

test('두 묶음의 마지막 파일이 남아도 합계 8개 범위 안에서만 다음 묶음을 허용한다', t=>{
  const {신청, 파일} = 조건(t), x=임시(t), y=임시(t);
  const a=신청({작업폴더:x}), b=신청({작업폴더:y});
  기록(x,머리,...넷,...셋완료);
  assert.throws(()=>신청(), /대기 한도/);
  assert.equal(파일().length,2);
  기록(y,머리,...넷,...셋완료);
  const c=신청();
  assert.throws(()=>신청({파일수:3}),/대기 한도/);
  const d=신청({파일수:2});
  assert.equal(파일().length,4);
  assert.throws(()=>신청({파일수:1}),/대기 한도/);
  for(const 자리 of [a,b,c,d]) 자리.놓기();
  assert.deepEqual(파일(),[]);
});

test('앞선 대기자를 추월하지 않고 멈춘 표와 종료한 주인은 구별한다', t=>{
  const {폴더,신청,파일}=조건(t);
  const 먼저=path.join(폴더,'000000000000001-42-bacd.wait');
  fs.writeFileSync(먼저,'');
  assert.throws(()=>신청({파일수:1}),/대기 한도/);
  fs.utimesSync(먼저,new Date(0),new Date(0));
  fs.writeFileSync(path.join(폴더,'000000000000002-99-abc.lock'),'');
  const a=신청();
  a.놓기();
  assert.deepEqual(파일(),[path.basename(먼저)]);
  fs.utimesSync(먼저,new Date(),new Date());
  let 쉼=0;
  const b=신청({}, {잠깐:()=>{쉼++;fs.unlinkSync(먼저);}});
  assert.equal(쉼,1);
  b.놓기();
  assert.deepEqual(파일(),[]);
});

test('앞사람이 있는 동안 전체 잠금을 반복하지 않고, 앞표가 사라져도 실행 중이면 기다린다', t=>{
  const {폴더,신청,파일}=조건(t);
  const 먼저=path.join(폴더,'000000000000001-42-bacd.wait');
  const 실행=path.join(폴더,'000000000000002-42-abcd.lock');
  fs.writeFileSync(먼저,'');
  const 전=new Date(Date.now()-1000);
  fs.utimesSync(먼저,전,전);
  let 잠금=0, 쉼=0, 안=false;
  const 자리=신청({수:1},{
    잠그기:()=>{ 잠금++; 안=true; return ()=>{안=false;}; },
    잠깐:()=>{
      assert.equal(안,false);
      assert.ok(++쉼<=6);
      if(쉼===1) {
        const 내표=파일().find(f=>f!==path.basename(먼저));
        fs.utimesSync(path.join(폴더,내표),전,전);
      }
      if(쉼===5) {
        assert.equal(잠금,1);
        fs.writeFileSync(실행,'');
        fs.unlinkSync(먼저);
      }
      if(쉼===6) fs.unlinkSync(실행);
    },
  });
  assert.equal(쉼,6);
  assert.equal(잠금,3);
  자리.놓기();
  assert.deepEqual(파일(),[]);
});

test('뒤에서 기다려도 대기표를 갱신하고 앞사람이 종료되면 다음 주기에 다시 확인한다', t=>{
  const {폴더,신청,파일}=조건(t);
  const 먼저=path.join(폴더,'000000000000001-42-acde.wait');
  fs.writeFileSync(먼저,'');
  let 내표, 쉼=0;
  const 자리=신청({},{
    살아있나:pid=>pid!==42 || 쉼<2,
    잠깐:()=>{
      assert.ok(++쉼<=2);
      if(쉼===1){
        내표=path.join(폴더,파일().find(f=>f!==path.basename(먼저)));
        const 전=new Date(Date.now()-15000);
        fs.utimesSync(내표,전,전);
      } else assert.ok(Date.now()-fs.statSync(내표).mtimeMs<10000);
    },
  });
  assert.equal(쉼,2);
  자리.놓기();
  assert.deepEqual(파일(),[]);
});

test('앞표가 정체되면 확인을 재개하고 내 표가 사라지면 뒤로 재등록한다', t=>{
  const {폴더,신청,파일}=조건(t);
  const 먼저=path.join(폴더,'000000000000001-42-acde.wait');
  const 다음=path.join(폴더,'999999999999900-43-acde.wait');
  fs.writeFileSync(먼저,'');
  let 쉼=0;
  const 자리=신청({},{
    잠깐:()=>{
      assert.ok(++쉼<=2);
      if(쉼===1){
        fs.unlinkSync(path.join(폴더,파일().find(f=>f!==path.basename(먼저))));
        fs.writeFileSync(다음,'');
        fs.utimesSync(먼저,new Date(0),new Date(0));
      } else {
        assert.ok(파일().some(f=>f>path.basename(다음)));
        fs.utimesSync(다음,new Date(0),new Date(0));
      }
    },
  });
  assert.equal(쉼,2);
  자리.놓기();
  assert.equal(파일().length,2);
});

test('빈 구형 자리도 4개를 잡고 별도 자리 설정은 작은 묶음도 한 자리씩 잡는다', t=>{
  const {폴더,신청,파일}=조건(t);
  fs.writeFileSync(path.join(폴더,'000000000000002-42-abc.lock'),'');
  const a=신청({공유:false,파일수:1});
  assert.throws(()=>신청({파일수:1}),/대기 한도/);
  assert.throws(()=>신청({공유:false,파일수:1}),/대기 한도/);
  a.놓기();
  assert.equal(파일().length,1);
});

test('희소 목록은 폴더 전체 경로를 구분하고 같은 폴더 안의 파일별 예외를 재검사한다', ()=>{
  const 포함=희소무늬맞나('/*\n!/a/tmp/\n/a/tmp/x.md\n!*.log\n/b/tmp/y.log\n!/a/tmp/x/\n');
  const 표=[['a/tmp/a.md',false],['b/tmp/a.md',true],['a/tmp/x.md',true],['b/tmp/y.log',true],
    ['a/tmp/y.log',false],['b/tmp/x.log',false],['a/tmp',true],['a/tmp/x/a.md',false],['a.md',true]];
  for(const [p,v] of [...표,...표.reverse()]) assert.equal(포함(p),v,p);
});

test('Windows 패치는 공백과 대괄호가 든 리터럴 경로, 색인과 HEAD의 실행 비트를 보존한다', t=>{
  const root=임시(t,'mode-spec-');
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_/i.test(k)));
  const g=(...args)=>execFileSync('git',args,{cwd:root,env,windowsHide:true,encoding:'utf8'});
  const old='작업 [a].sh', 추가='작업 [b].sh';
  const 쓰기=(p,v)=>fs.writeFileSync(path.join(root,p),v);
  g('init','-q','-b','master');
  g('config','core.autocrlf','false');
  g('config','core.filemode','false');
  쓰기(old,'old\n');
  g('--literal-pathspecs','add',old);
  g('update-index','--chmod=+x',old);
  g('-c','user.name=fixture','-c','user.email=fixture','-c','commit.gpgsign=false','commit','-qm','base');
  g('update-ref','refs/remotes/origin/master','HEAD');
  g('--literal-pathspecs','rm','--cached','-q',old);
  쓰기(old,'changed\n');
  쓰기(추가,'added\n');
  g('--literal-pathspecs','add',추가);
  g('update-index','--chmod=+x',추가);
  const 점검=()=>{
    const r=작업본패치수집({root,env,platform:'win32'});
    assert.equal(r.폴백,undefined,r.폴백);
    for(const p of [old,추가]) assert.equal(r.보낼.find(f=>f.path===p)?.mode,'100755',p);
    return r.보낼.length;
  };
  assert.equal(점검(),2);
  for(let n=0;n<128;n++) 쓰기('extra'+n+'.txt','ok\n');
  assert.equal(점검(),130);
});

test('Ego 상태 변경은 잠금을 다시 확인한 뒤에만 통과하고 감시 오류도 기존 주기로 돌아간다', async t=>{
  const { EventEmitter }=require('node:events');
  let 트리거, 해제=0;
  t.mock.method(fs,'watch',(_dir,_opt,cb)=>{
    const w=new EventEmitter();
    w.close=()=>{해제++;};
    트리거=()=>cb('rename','state.json');
    return w;
  });
  const stateDir=임시(t,'ego-event-');
  const o={stateDir,env:{SYNK_EGO_MAX_SLOTS:'1'},log:()=>{}, pollMs:30000,maxWaitMs:35000};
  const a=await ego슬롯잡기(o);
  assert.ok(a.acquired);
  const 대기=ego슬롯잡기(o);
  트리거();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(해제,1);
  a.release();
  트리거();
  const b=await 대기;
  assert.ok(b.acquired);
  assert.equal(해제,2);
  t.mock.method(fs,'watch',()=>{throw new Error('unsupported');});
  const 완료=ego슬롯잡기({...o,pollMs:120});
  b.release();
  const c=await 완료;
  assert.ok(c.acquired);
  c.release();
});

test('PID가 재사용돼도 기한을 넘긴 표만 회수하고 긴 작업과 무제한 작업은 보호한다', t=>{
  for(const 한도ms of [900000,3600000,0]) {
    const {폴더,신청,파일}=조건(t);
    const a=신청({수:1,한도ms});
    const 옛날=new Date(Date.now()-1900000);
    fs.utimesSync(path.join(폴더,파일()[0]),옛날,옛날);
    if (한도ms===900000) {
      const b=신청({수:1});
      assert.equal(파일().length,1);
      a.놓기();
      assert.equal(파일().length,1);
      b.놓기();
    } else {
      assert.throws(()=>신청({수:1}),/대기 한도/);
      a.놓기();
    }
    assert.deepEqual(파일(),[]);
  }
});

test('옛 도구도 새 표의 유효 시간을 지키고 한 시간이 지나면 새 도구가 치운다', t=>{
  const {폴더,신청,파일}=조건(t);
  const 새판={자리낡음ms:3600000};
  const a=신청({수:1},새판);
  const [이름]=파일(), 표=path.join(폴더,이름);
  assert.equal(JSON.parse(fs.readFileSync(표)).유효ms,3600000);
  const 전=분=>new Date(Date.now()-분*60000);
  fs.utimesSync(표,전(40),전(40));
  assert.throws(()=>신청({수:1},{자리낡음ms:1800000}),/대기 한도/);
  assert.deepEqual(파일(),[이름]);
  fs.utimesSync(표,전(61),전(61));
  const b=신청({수:1},새판);
  assert.equal(fs.existsSync(표),false);
  a.놓기();
  b.놓기();
  assert.deepEqual(파일(),[]);
});

test('Windows 실제 관련시험 입구에서 대기표와 몰이 장부를 연결하고 마지막에 정리한다',
  {skip:process.platform!=='win32' && 'Windows 기본 배분 전용'},t=>{
    const root=임시(t,'queue-real-'), 폴더=임시(t,'queue-slots-');
    const 관련=require('../tools/관련시험.js');
    const 줄모듈=require('../tools/lib/관련시험줄.cjs');
    const env=process.env.SYNK_관련시험_자리;
    delete process.env.SYNK_관련시험_자리;
    t.after(()=>{ if(env!==undefined) process.env.SYNK_관련시험_자리=env; });
    fs.mkdirSync(path.join(root,'tests'));
    const 시험=['tests/실행.test.js'];
    fs.writeFileSync(path.join(root,시험[0]),"require('node:test')('정상',()=>{});\n");
    let 입장=0, 끝=0;
    t.mock.method(줄모듈,'순서대로',(dir,opt,impl)=>{
      assert.equal(opt.한도ms,1800000);
      assert.equal(opt.기다림ms,3600000);
      assert.equal(impl.자리낡음ms,3600000);
      const 자리=순서대로(dir,opt,impl);
      const 표=fs.readdirSync(dir).find(f=>impl.표식.test(f));
      if(표 && dir===폴더 && opt.파일수===1) 입장++;
      return {...자리,놓기:()=>{
        try {
          const 장부=fs.readFileSync(path.join(opt.작업폴더,'장부.jsonl'),'utf8').trim().split('\n').map(x=>JSON.parse(x));
          if(장부[0].수===1 && 장부.some(x=>x.번호===0 && x.종료===0) && 장부.at(-1).끝) 끝++;
        } finally { 자리.놓기(); }
      }};
    });
    const r=관련.돌리기({root,시험,자리:{폴더},추가환경:{SYNK_LOAD_GUARD:'on',SYNK_LOCAL_TEST_CONCURRENCY:'4'}});
    assert.equal(r.통과함,true,r.이유);
    assert.equal(r.통과,1);
    assert.deepEqual([입장,끝],[1,1]);
    assert.deepEqual(fs.readdirSync(폴더),[]);
    개발시험반납확인(t);
  });

test('작은 묶음에서 장부가 없거나 손상돼도 최초 예약한 파일 수를 유지한다', t=>{
  const {폴더,신청,파일}=조건(t), 작업폴더=임시(t);
  const a=신청({작업폴더,파일수:2});
  const 표=path.join(폴더,파일()[0]);
  assert.equal(남은폭(표),2);
  for(const 글 of ['',줄({몰이판:1,수:2})+'{\n']) {
    fs.writeFileSync(path.join(작업폴더,'장부.jsonl'),글);
    assert.equal(남은폭(표),2);
  }
  a.놓기();
});

test('오래된 표를 확인하던 사이에 주인이 자리를 돌려주면 계속 진행한다', t=>{
  const {폴더,신청,파일}=조건(t);
  const a=신청({수:1}), 경로=path.join(폴더,파일()[0]);
  fs.utimesSync(경로,new Date(0),new Date(0));
  const 원래=fs.readFileSync;
  t.mock.method(fs,'readFileSync',(p,...args)=>{
    if(p===경로) a.놓기();
    return 원래(p,...args);
  });
  const b=신청({수:1});
  assert.equal(파일().length,1);
  b.놓기();
  assert.deepEqual(파일(),[]);
});

test('개발 시험과 관련 시험이 동시에 8파일을 넘지 않고 한 파일만큼 남은 자리도 쓴다', t=>{
  const {폴더,신청,파일}=조건(t);
  const 개발 = 파일수 => 신청({작업폴더:undefined,파일수,한도ms:0});
  const a=신청(), b=개발(228);
  assert.throws(()=>개발(1), /대기 한도/);
  assert.throws(()=>신청({파일수:1}), /대기 한도/);
  a.놓기();
  const 큰표=path.join(폴더,파일()[0]);
  assert.equal(남은폭(큰표),4);
  assert.equal(JSON.parse(fs.readFileSync(큰표)).유효ms,null);
  const c=신청({파일수:3}), d=개발(1);
  assert.throws(()=>개발(1), /대기 한도/);
  b.놓기(); c.놓기();
  assert.equal(남은폭(path.join(폴더,파일()[0])),1);
  d.놓기();
  assert.deepEqual(파일(),[]);
});

// 같은 Windows 전용 시험에서 공용 Git 자리 등록과 실패·예외 시 반납도 확인한다.
function 개발시험반납확인(t) {
    const root=임시(t,'dev-slot-'), 폴더=path.join(root,'.git','synk-관련시험','자리');
    const env={...process.env,SYNK_LOAD_GUARD:'on',SYNK_LOCAL_TEST_CONCURRENCY:'4'};
    for (const k of Object.keys(env)) if (/^GIT_|^(NODE_TEST_CONTEXT|SYNK_관련시험_자리)$/.test(k)) delete env[k];
    const run=(cmd,args)=>execFileSync(cmd,args,{cwd:root,env,encoding:'utf8',windowsHide:true,timeout:15000});
    run('git',['init','-q']);
    const 관련=require.resolve('../tools/관련시험.js');
    run(process.execPath,['-e',`
      const {개발시험자리}=require(process.argv[1]);
      const fs=require('node:fs'), assert=require('node:assert/strict');
      const dir=process.argv[2], root=process.cwd(), 시험=['one.test.js'];
      const 줄=require(process.argv[3]), 원래=줄.순서대로, 기다림=[];
      줄.순서대로=(d,opt,impl)=>{기다림.push(opt.기다림ms);return 원래(d,opt,impl);};
      const 표=()=>fs.readdirSync(dir).filter(f=>f.endsWith('.lock'));
      assert.equal(개발시험자리({root,시험},()=>{
        assert.equal(표().length,1);
        const [파일]=표();
        assert.equal(JSON.parse(fs.readFileSync(dir+'/'+파일)).폭,1);
        for (const extra of [{NODE_TEST_CONTEXT:'child-v8'},{SYNK_LOAD_GUARD:'off'},{SYNK_관련시험_자리:'끔'}])
          개발시험자리({root,시험,env:{...process.env,...extra}},()=>assert.deepEqual(표(),[파일]));
        return 1;
      }),1);
      assert.deepEqual(표(),[]);
      assert.throws(()=>개발시험자리({root,시험:['*.test.js'],한도ms:4200000},()=>{
        const data=JSON.parse(fs.readFileSync(dir+'/'+표()[0]));
        assert.equal(data.폭,4);
        assert.equal(data.유효ms,4260000);
        throw Error('실행 오류');
      }), /실행 오류/);
      assert.deepEqual(fs.readdirSync(dir),[]);
      assert.deepEqual(기다림,[3600000,3600000]);
    `,관련,폴더,require.resolve('../tools/lib/관련시험줄.cjs')]);
}
