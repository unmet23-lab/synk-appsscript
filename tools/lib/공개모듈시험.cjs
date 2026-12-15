'use strict';

// 다른 제작 작업의 파일은 수집하지 않는다. 의존성을 확정한 공개 원문만 서버의 Git에서 꺼내 쓴다.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const hash = (v, alg='sha256') => createHash(alg).update(v).digest('hex');
const 안전 = p => /^(?:experiences|desktop|tools|tests|packages|atlas|strata)\/[\p{L}\p{N}._\/-]+\.[cm]?js$/u.test(p) &&
  p.split('/').every(x=>x && !x.startsWith('.') && x !== 'node_modules');
// 기존 시험경로 API는 ESM 판별 전용이다. CommonJS는 추가로 패키지 해석을 검사한다.
const 시험경로 = p => 안전(p) && /\.test\.mjs$/.test(p);
const 후보 = p => 시험경로(p) || (안전(p) && /\.test\.c?js$/.test(p));
const 허용 = new Set(['node:test','node:assert','node:assert/strict','node:util','node:path','node:buffer','node:querystring','node:string_decoder','node:crypto','node:url','node:events','node:util/types']);
const 외부 = new Set(['require','module','__dirname','__filename','process','importScripts','fetch','WebSocket','localStorage',
  'globalThis','global','eval','Function','XMLHttpRequest','navigator','indexedDB','Worker','Deno','Bun']);

// 의존성 확정이 안 되는 시험은 PC에 둔다. 정적 분석을 실행 권한이나 격리 수단으로 쓰지 않는다.
function 가져오기(p, text, 확인 = null) {
  const cjs = !p.endsWith('.mjs');
  const deps = new Set();
  const todo = [require('acorn').parse(text,{sourceType:cjs?'script':'module',ecmaVersion:'latest'})];
  function 추가(name) {
    if (허용.has(name)) return;
    if (typeof name!=='string' || !/^\.{1,2}\//.test(name) || name.includes('\\') || name.endsWith('/'))
      throw Error('외부 모듈');
    let rel=path.posix.join(path.posix.dirname(p),name);
    if (cjs && !path.posix.extname(rel)) {
      if (!확인 || !안전(rel+'.js')) throw Error('해석 불가');
      확인(rel);
      rel+='.js';
    }
    if (!안전(rel)) throw Error('수집 범위 밖');
    deps.add(rel);
  }
  const 지역모듈 = new WeakSet();
  while (todo.length) {
    const a = todo.pop();
    // 함수 본문에 const module이 있는 경우 그 블록 안의 이름은 Node 내장 module이 아니다.
    const 가림 = 지역모듈.has(a) || (a.type==='BlockStatement' && a.body.some(stmt=>
      stmt.type==='VariableDeclaration' && stmt.kind==='const' && stmt.declarations.some(d=>d.id.name==='module')));
    if (가림 && a.type==='Identifier' && a.name==='module') continue;
    if (a.type === 'ImportExpression' || a.type === 'MetaProperty' ||
        (a.type === 'Identifier' && 외부.has(a.name))) throw Error('환경 의존');
    if (cjs && a.type==='CallExpression' && a.callee.type==='Identifier' && a.callee.name==='require') {
      if (a.optional || a.arguments.length!==1 || a.arguments[0].type!=='Literal') throw Error('동적 참조');
      추가(a.arguments[0].value);
      continue;
    }
    if (cjs && a.type==='MemberExpression' && !a.computed && a.object.name==='module' && a.property.name==='exports') continue;
    if (cjs && a.type==='UnaryExpression' && a.operator==='typeof' && a.argument.name==='module') continue;
    // UMD가 전역과 this 중 하나를 받는 고정 구문만 예외로 둔다. 임의 전역 접근은 계속 PC 몫이다.
    if (cjs && a.type==='ConditionalExpression' && text.slice(a.start,a.end)==="typeof globalThis !== 'undefined' ? globalThis : this") continue;
    if (['ImportDeclaration','ExportNamedDeclaration','ExportAllDeclaration'].includes(a.type) && a.source) 추가(a.source.value);
    for (const [key,v] of Object.entries(a)) {
      // 비계산 속성명은 전역 참조가 아니다. 축약 값과 계산식, 실제 객체는 계속 방문한다.
      if (!a.computed && ((key==='property' && a.type==='MemberExpression') ||
          (key==='key' && a.type==='Property'))) continue;
      for (const child of Array.isArray(v)?v:[v]) {
        if (!child?.type) continue;
        if (가림) 지역모듈.add(child);
        todo.push(child);
      }
    }
  }
  return [...deps];
}

// 서버에는 package.json을 보내지 않는다. .js 해석이 달라지는 경로와 확장자 없는 같은 이름의 파일을 거른다.
function 모듈환경(root,p,빈경로,범위) {
  for (const f of 빈경로) {
    if (fs.lstatSync(path.join(root,f),{throwIfNoEntry:false})) throw Error('해석 충돌');
  }
  if (!p.endsWith('.js')) return;
  let dir=path.dirname(path.join(root,p));
  while (!범위.has(dir)) {
    const file=path.join(dir,'package.json');
    const st=fs.lstatSync(file,{throwIfNoEntry:false});
    if (st) {
      if (!st.isFile() || st.size>2**20) throw Error('패키지 확인 불가');
      const type=JSON.parse(fs.readFileSync(file,'utf8')).type;
      if (type!==undefined && type!=='commonjs') throw Error('모듈 형식 다름');
      break;
    }
    if (dir===root || path.dirname(dir)===dir) break;
    dir=path.dirname(dir);
  }
  범위.add(path.dirname(path.join(root,p)));
}

function 공개목록(root) {
  const r = spawnSync('git',['--no-optional-locks','ls-tree','-rz','origin/master','--','tests','experiences','desktop','tools','packages','atlas','strata'],
    {cwd:root,encoding:'utf8',maxBuffer:32<<20,timeout:15000,windowsHide:true});
  if (r.error || r.status) return null;
  const map=new Map();
  for (const line of r.stdout.split('\0')) {
    const m=/^100(?:644|755) blob ([0-9a-f]{40})\t(.+\.[cm]?js)$/.exec(line);
    if (m) map.set(m[2],m[1]);
  }
  return map;
}

function 본문(root,p,oid) {
  if (!oid || !안전(p)) throw Error('미공개 경로');
  let file=root;
  for (const part of p.split('/')) {
    file=path.join(file,part);
    const st=fs.lstatSync(file);
    if (st.isSymbolicLink() || (st.isFile() && st.size>2**20)) throw Error('입력 범위 밖');
  }
  const raw=fs.readFileSync(file);
  const text=raw.toString('utf8').replace(/\r\n/g,'\n');
  if (!Buffer.from(raw.toString('utf8')).equals(raw) ||
      hash('blob '+Buffer.byteLength(text)+'\0'+text,'sha1')!==oid) throw Error('작업본 차이');
  return {p,oid,sha:hash(text),raw:hash(raw),text};
}

function 계획(root,대상,목록=공개목록) {
  if (!대상.some(후보)) return null;
  const blobs=목록(root);
  if (!blobs) return null;
  const cache=new Map(),files=new Map(),tests=[],범위=new Set();
  for (const t of 대상) {
    if (!후보(t)) continue;
    const seen=new Set(),todo=[t];
    try {
      while(todo.length) {
        const p=todo.pop();
        if (seen.has(p)) continue;
        seen.add(p);
        if (!cache.has(p)) {
          cache.set(p,null);
          const {text,...entry}=본문(root,p,blobs.get(p));
          const 빈경로=[];
          const deps=가져오기(p,text,rel=>빈경로.push(rel));
          모듈환경(root,p,빈경로,범위);
          cache.set(p,{entry,deps,빈경로});
        }
        const item=cache.get(p);
        if (!item) throw Error('확인 불가');
        todo.push(...item.deps);
      }
    } catch { continue; }
    tests.push(t);
    for(const p of seen) files.set(p,cache.get(p).entry);
  }
  if (!tests.length) return null;
  const list=[...files.values()];
  const stamp=hash(JSON.stringify([tests,list]));
  function 현재() {
    try {
      const 검사=new Set();
      for (const f of list) {
        모듈환경(root,f.p,cache.get(f.p).빈경로,검사);
        if (본문(root,f.p,f.oid).raw!==f.raw) return null;
      }
      return stamp;
    }
    catch { return null; }
  }
  return {tests,list,stamp,현재,실행:()=>실행(root,{tests,list,stamp,현재})};
}

// 아래 함수는 임시 폴더에서만 실행한다. 바이너리 원문은 서버 밖으로 꺼내지 않는다.
function 서버시험(list,tests,reporter) {
  const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
  const git=spawnSync('git',['-C',path.join(require('node:os').homedir(),'repo'),'cat-file','--batch'],
    {input:list.map(f=>f.oid+'\n').join(''),maxBuffer:48<<20,timeout:20000});
  if (git.status!==0) process.exit(78);
  let at=0;
  for (const {p,oid,sha} of list) {
    const end=git.stdout.indexOf(10,at);
    if (end<at) process.exit(78);
    const [id,kind,size]=git.stdout.subarray(at,end).toString().split(' ');
    if (id!==oid || kind!=='blob' || !/^\d+$/.test(size)) process.exit(78);
    const buf=git.stdout.subarray(end+1,end+1+Number(size));
    at=end+2+Number(size);
    if (buf.length!==Number(size) || require('node:crypto').createHash('sha256').update(buf).digest('hex')!==sha)
      process.exit(78);
    fs.mkdirSync(path.dirname(p),{recursive:true});
    fs.writeFileSync(p,buf,{flag:'wx'});
  }
  if (at!==git.stdout.length) process.exit(78);
  fs.writeFileSync('reporter.cjs',Buffer.from(reporter,'base64'),{flag:'wx'});
  console.error('SYNK_PUBLIC_STARTED');
  const r=spawnSync(process.execPath,['--test','--test-concurrency=10','--test-reporter=./reporter.cjs',...tests],
    {stdio:['ignore','inherit','inherit']});
  process.exitCode=r.status===0?0:1;
}

function 명령(plan,reporter) {
  const list=plan.list.map(({p,oid,sha})=>({p,oid,sha}));
  return [
    'set -eu','umask 077','for n in 0 1; do',
    '  exec 9>> ~/dev-test/slots/dev-$n.lock || exit 78',
    '  if flock -n 9; then break; fi','  exec 9>&-',
    '  [ "$n" != 1 ] || exit 78','done',
    'd=$(mktemp -d ~/dev-test/jobs/modules-XXXXXXXX) || exit 78',
    'trap \'rm -rf -- "$d"\' EXIT','cd "$d"',
    "CI=1 timeout 900s node - <<'SYNK_PUBLIC_END'",
    '('+서버시험.toString()+')('+[list,plan.tests,reporter.toString('base64')].map(x=>JSON.stringify(x)).join(',')+');',
    'SYNK_PUBLIC_END',''
  ].join('\n');
}

// 짧은 주소 캐시는 이 공개 시험에만 쓴다. 고정 호스트 키 확인은 매 접속에서 그대로 실행한다.
function 주소(root) {
  const cache=path.join(process.env.LOCALAPPDATA,'synk','worker-parity-v1','modules-host.json');
  const ipv4=v=>require('node:net').isIPv4(v);
  try {
    const {ip,ts}=JSON.parse(fs.readFileSync(cache,'utf8'));
    const age=Date.now()-ts;
    if (Number.isSafeInteger(ts) && age>=0 && age<300000 && ipv4(ip)) return {ip,cache};
  } catch {}
  const r=spawnSync(process.execPath,[__filename,'--주소'],{cwd:root,windowsHide:true,encoding:'utf8',timeout:10000});
  const ip=r.stdout?.trim();
  if (r.error || r.status!==0 || !ipv4(ip)) return null;
  try {
    fs.mkdirSync(path.dirname(cache),{recursive:true,mode:0o700});
    const tmp=cache+'.'+require('node:crypto').randomUUID();
    fs.writeFileSync(tmp,JSON.stringify({ip,ts:Date.now()}),{flag:'wx',mode:0o600});
    try { fs.renameSync(tmp,cache); } finally { try { fs.unlinkSync(tmp); } catch {} }
  } catch {}
  return {ip,cache};
}

function 실행(root,plan) {
  const 도구=require('../일꾼시험.js'),서버=require('../일꾼서버.js');
  const pc={status:2,stdout:''};
  if (도구.못쓰는까닭(root) || require('./ego차례.js').가드꺼짐(process.env) || !process.env.LOCALAPPDATA) return pc;
  const host=주소(root);
  if (!host) return pc;
  const reporter=fs.readFileSync(path.join(__dirname,'시험동등기록.cjs'));
  if (도구.본문비밀있나(reporter) || !plan.현재()) return pc;
  const r=spawnSync('ssh',[...서버.ssh인자(host.ip),'bash -s'],{input:명령(plan,reporter),
    encoding:'utf8',windowsHide:true,timeout:930000,maxBuffer:64<<20});
  if (!/^SYNK_PUBLIC_STARTED\r?$/m.test(r.stderr||'')) {
    if (r.error || r.status===255) { try { fs.unlinkSync(host.cache); } catch {} }
    return pc;
  }
  return {status:r.error || r.status!==0 ? 1 : 0, stdout:r.stdout||'',stderr:'SYNK_INPUT1 '+plan.stamp+'\n'};
}
if (require.main===module && process.argv[2]==='--주소') {
  require('../일꾼서버.js').주소얻기({켜기:false,최대기다림초:5,signal:AbortSignal.timeout(7500)})
    .then(host=>{if (host) process.stdout.write(host);},()=>{process.exitCode=2;});
}
module.exports={계획,시험경로,가져오기,명령};
