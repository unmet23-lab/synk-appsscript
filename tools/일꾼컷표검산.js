#!/usr/bin/env node
'use strict';

// 컷표읽기 시험의 전수 계산만 위임한다. PC의 파일, 미커밋 패치나 작품을 보내지 않는다.
// --등록 때만 양쪽을 번갈아 세 번 실행한다. 평소에는 등록한 입력과 일치할 때만 새로 계산한다.
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname,'..');
const 계산 = 'tools/lib/컷표전수.py';
const 측정기 = 'tools/lib/작업트리CPU.py';
const 양식 = 'docs/마케팅/제작양식/영상양식/';
const 컨셉 = 'B급 감동 멜로 뮤직 비주얼 스릴러 스펙터클 코믹 홍보'.split(' ');
const 파일 = [계산,'tools/컷연속성검사.py','tools/lib/컷표읽기.py',
  ...['컷표_틀','글자CG','빛이름','색감이름','카메라기법','컨셉주전',
    ...컨셉.map(x=>'컨셉팩/'+x)].map(x=>양식+x+'.json')];
const python = ['python','-I','-B','-X','utf8'];
const sha = x => createHash('sha256').update(x).digest('hex');
const hex = /^[a-f0-9]{64}$/;
const commit = /^[a-f0-9]{40}$/;
const 기한 = 24 * 3600e3;
function 지문(files) {
  return sha(files.map(f=>{
    const p = path.join(root,f);
    if (!fs.lstatSync(p).isFile()) throw new Error('전수 검사 입력을 읽을 수 없음');
    return sha(fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n'));
  }).join(''));
}
function 사전일치(names) {
  return JSON.stringify(names.filter(n=>/\.json$/i.test(n)).sort())===
    JSON.stringify(컨셉.map(n=>n+'.json').sort());
}
function 조건() {
  // 잘못된 예시 값도 사전을 찾는다. 새 사전(예를 들어 글.json)이 생겼으면 PC에서 확인한다.
  if (!사전일치(fs.readdirSync(path.join(root,양식,'컨셉팩')))) throw new Error('컨셉팩 목록 변경');
  return 지문([...파일,'tests/컷표읽기.test.js','tools/일꾼컷표검산.js',측정기]);
}
function 허용(env, platform) {
  return platform==='win32' && env.LOCALAPPDATA && !env.CI && !env.SYNK_READ_TRACE_DIR &&
    !env.SYNK_CONCEPT_PACK_DIR && !env.SYNK_TEXT_CG_FILE && env.SYNK_일꾼!=='끔' &&
    !/^(?:0|false|off|끔)$/i.test(String(env.SYNK_LOAD_GUARD??'').trim());
}
function 돌림([cmd,...args], timeout = 120000) {
  return spawnSync(cmd,args,{cwd:root,encoding:'utf8',windowsHide:true,timeout,maxBuffer:1<<20});
}
function 읽기(r) {
  if (r.error || r.status !== 0 || r.stderr.trim()) throw new Error('컷표 전수 실행 실패 '+(r.error?.code || r.status)+' '+r.stderr?.slice(-800));
  return JSON.parse(r.stdout);
}
function 셈정상(x) {
  return Number.isSafeInteger(x?.돌림) && x.돌림>2000 && hex.test(x.지문) &&
    x.죽음수===0 && Array.isArray(x.죽음) && !x.죽음.length;
}
function 같은가(a,b) {
  return 셈정상(a) && 셈정상(b) && a.돌림===b.돌림 && a.지문===b.지문;
}
function 이득(쌍) {
  return Array.isArray(쌍) && 쌍.length===3 && 쌍.every(p=>p?.pc && p?.vm) && 쌍.every(({pc,vm})=>
    같은가(pc?.result,쌍[0].pc.result) && 같은가(pc.result,vm?.result) &&
    ['ms','cpu'].every(k=>Number.isFinite(pc[k]) && Number.isFinite(vm[k]) && vm[k]>0 && vm[k]<pc[k]*0.85));
}

// 기존 개발 시험 두 자리 중 빈 자리 하나만 쓴다. Git 미러의 공개된 원문만 추출하고 실행 전에 대조한다.
function 명령(판, 입력) {
  if (!commit.test(판) || !hex.test(입력)) throw new Error('검산 원천 지문 오류');
  const 목록 = 파일.join(' ');
  return `set -eo pipefail
umask 077
for n in 0 1; do
  exec 9>> ~/dev-test/slots/dev-$n.lock || exit 78
  if flock -n 9; then break; fi
  exec 9>&-
  if [ "$n" = 1 ]; then exit 78; fi
done
d=$(mktemp -d ~/dev-test/jobs/cut-XXXXXXXX) || exit 78
trap 'rm -rf -- "$d"' EXIT
cd "$d"
git -C ~/repo archive ${판} -- ${목록} | tar xf - || exit 78
test "$(sha256sum ${목록} | cut -c1-64 | tr -d '\\n' | sha256sum | cut -c1-64)" = ${입력} || exit 79
echo SYNK_CUT_STARTED >&2
timeout 30s python3 -I -B -X utf8 ${계산} --나눔`;
}
function 응답판정(r) {
  const 시작 = /^SYNK_CUT_STARTED\r?$/m;
  if (!시작.test(r.stderr)) {
    if (r.status===79) throw new Error('서버의 컷표 원문 지문 불일치');
    if (r.error || [78,255].includes(r.status)) return null;
    throw new Error('컷표 검산 시작 확인 실패');
  }
  // 시작 뒤의 124(시간 초과)나 255(연결 끊김)를 자리 부족으로 처리하지 않는다.
  return 읽기({...r,stderr:r.stderr.replace(시작,'')});
}
async function 원격(판, 입력) {
  const 서버 = require('./일꾼서버.js');
  const 주소 = await 서버.주소얻기({켜기:false,최대기다림초:4,signal:AbortSignal.timeout(5000)}).catch(()=>null);
  if (!주소) return 78;
  const r = spawnSync('ssh',[...서버.ssh인자(주소),'bash -s'],{
    input:명령(판,입력)+'\n',encoding:'utf8',timeout:40000,windowsHide:true});
  const values = 응답판정(r);
  if (!values) return 78;
  console.log(JSON.stringify(values));
  return 0;
}
const 로컬 = [...python,계산];
const 서버실행 = (판, 입력) => [process.execPath,__filename,'--원격',판,입력];
const 장부 = () => path.join(process.env.LOCALAPPDATA,'synk','worker-parity-v1','cut-v1.json');
function 측정(args) {
  const start = performance.now();
  const r = 돌림([...python,측정기,...args]);
  if (r.status===78) return null;
  const row = 읽기(r);
  row.ms = performance.now()-start;
  return row;
}
function 저장(data) {
  const file = 장부(), tmp=file+'.'+randomUUID();
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const text=JSON.stringify(data);
  fs.writeFileSync(tmp,JSON.stringify({text,check:sha(text)}),{flag:'wx',mode:0o600});
  fs.renameSync(tmp,file);
}
function 등록() {
  if (!허용(process.env,process.platform)) throw new Error('로컬 개발 사본에서만 비교할 수 있음');
  const 판 = 돌림(['git','rev-parse','origin/master']).stdout.trim();
  if (!commit.test(판)) throw new Error('기준 커밋 미확인');
  const key=조건(), 입력=지문(파일), 쌍=[];
  저장(null);
  for (let i=0;i<3;i++) {
    const pair={};
    for (const side of i===1?['vm','pc']:['pc','vm']) {
      pair[side]=측정(side==='pc'?로컬:서버실행(판,입력));
      if (!셈정상(pair[side]?.result)) throw new Error('컷표 검사 실패 또는 서버에 같은 원문 없음');
      console.log(JSON.stringify({side,...pair[side]}));
    }
    쌍.push(pair);
  }
  if (!이득(쌍) || key!==조건()) throw new Error('입력과 판정 일치 또는 시간과 부하 절감 미확인');
  저장({time:Date.now(),판,key,입력,쌍});
}
function 유효(data, key, now=Date.now()) {
  return data?.key===key && commit.test(data.판) && hex.test(data.입력) &&
    Number.isSafeInteger(data.time) && now>=data.time && now-data.time<기한 && 이득(data.쌍);
}
function 기준() {
  try {
    if (!허용(process.env,process.platform)) return null;
    const {text,check}=JSON.parse(fs.readFileSync(장부(),'utf8'));
    if (sha(text)!==check) return null;
    const data=JSON.parse(text);
    if (data && 유효(data,조건()) && data.입력===지문(파일)) return data;
  } catch {}
  return null;
}
function 전수() {
  return 재검산(기준(), { pc:()=>읽기(돌림(로컬)), vm:측정, 중지:()=>저장(null), 현재:조건 });
}
function 재검산(data, { pc, vm, 중지, 현재 }) {
  if (!data) return pc();
  const {판,key,입력,쌍}=data;
  let row;
  try {
    const start=performance.now();
    row=vm(서버실행(판,입력));
    if (!row) {
      if (쌍.some(({pc})=>performance.now()-start>=pc.ms)) 중지();
      console.error('[일꾼] 서버 준비 불가, 컷표 전수를 이 PC에서 실행');
      return pc();
    }
    if (key!==현재() || !같은가(row.result,쌍[0].pc.result)) throw new Error('컷표 전수 판정 또는 입력 불일치');
  } catch(e) {
    중지();
    throw e;
  }
  if (!쌍.every(({pc})=>row.ms>0 && row.cpu>0 && row.ms<pc.ms && row.cpu<pc.cpu)) 중지();
  console.error('[일꾼] 컷표 전수 %d건 대조 완료 (%dms, PC CPU %dms)',row.result.돌림,Math.round(row.ms),Math.round(row.cpu));
  return row.result;
}
if (require.main===module) {
  (async()=>{
    const [arg,...rest]=process.argv.slice(2);
    if (arg==='--원격' && rest.length===2) process.exitCode=await 원격(...rest);
    else if (arg==='--등록' && !rest.length) 등록();
    else throw new Error('사용법 node tools/일꾼컷표검산.js --등록');
  })().catch(e=>{ console.error(e.message); process.exitCode=1; });
}
module.exports={ 전수, 같은가, 이득, 허용, 유효, 명령, 재검산, 사전일치, 응답판정 };
