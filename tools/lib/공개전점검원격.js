'use strict';
/**
 * 공개 전 점검의 크롬을 32코어 일꾼 서버(synk-worker-1)에서 띄운다(PC 부하 분산 후속, 2026-12-09).
 *
 * ■ 어떻게
 *   로컬 PC의 정적 서버 두 개(후보 · 공개본)는 그대로 두고, ssh 한 줄로
 *   (1) 리버스 터널 `-R 0:127.0.0.1:<로컬포트>` 두 개를 열어 원격 Chromium이 원격 루프백 포트로 로컬 정적 서버를 읽게 하고,
 *   (2) 원격에서 짧은 브리지(원격브리지소스)를 `node -e`로 돌려 Chromium을 `--remote-debugging-pipe`(fd 3/4, TCP 포트 0개)로 띄운 뒤
 *       파이프(NUL 구분)와 ssh stdin/stdout 사이를 한 줄 JSON(NDJSON)으로 잇는다. 로컬은 cdp연결과 같은 꼴의 통로를 받는다.
 *   (3) 로컬 정적 서버는 256비트 `X-Synk-Precheck-Token` 헤더를 강제하고, 원격 Chromium의 Fetch 인터셉트가 리버스 포트 원점 2곳에만
 *       토큰을 붙여 공유 호스트의 다른 슬롯이 후보 정적 서버나 DevTools에 닿지 못하게 막는다.
 *   서버는 켜지 않는다(켜기: false) — 이미 켜져 있을 때만 쓰고, 꺼짐 · ssh 실패 · 준비 시간 넘김이면 던져 부른 쪽이 로컬 크롬으로 돌아간다.
 *
 * ■ 끄기: SYNK_LOAD_GUARD=off(가드 전체) · SYNK_PRECHECK_REMOTE=off(이 이관만) · SYNK_CHROME 지정(로컬 크롬을 쓰겠다는 뜻).
 *   node --test 안에서는 SYNK_PRECHECK_REMOTE=on일 때만 켠다(기존 시험이 서버에 닿지 않게).
 * ■ 한계: 원격 호스트 키는 일꾼서버.js의 고정 지문(known_hosts)을 믿는다. 원격 루프백 포트 고갈은 다루지 않는다.
 * 시험: node --test tests/공개전점검.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const ego차례 = require('./ego차례.js');

const 끔값 = /^(?:0|false|off|끔)$/i;
const 명령기본ms = 30000;

/** 지금 원격으로 재도 되나 — 꺼짐 스위치 · 명시적 로컬 크롬 · 시험 맥락 · 열쇠 없음이면 false. */
function 원격가능인가({ env = process.env, 열쇠경로 } = {}) {
  if (ego차례.가드꺼짐(env)) return false;
  const 스위치 = String(env.SYNK_PRECHECK_REMOTE ?? '').trim();
  if (끔값.test(스위치)) return false;
  if (String(env.SYNK_CHROME ?? '').trim()) return false;
  const 시험중 = Object.prototype.hasOwnProperty.call(env, 'NODE_TEST_CONTEXT')
    ? Boolean(env.NODE_TEST_CONTEXT)
    : Boolean(process.env.NODE_TEST_CONTEXT);
  if (시험중 && 스위치.toLowerCase() !== 'on') return false;
  const 열쇠 = 열쇠경로 || path.join(os.homedir(), '.ssh', 'synk_worker');
  try { if (!fs.existsSync(열쇠)) return false; } catch { return false; }
  return true;
}

const 포트맞나 = (n) => Number.isInteger(n) && n >= 1 && n <= 65535;

/** OpenSSH stderr의 「Allocated port N for remote forward to 127.0.0.1:M」 → [{ remote: N, local: M }] */
function 포트할당파싱(텍스트) {
  const 결과 = [];
  const 꼴 = /Allocated port (\d+) for remote forward to (?:127\.0\.0\.1|localhost|\[::1\]):(\d+)/g;
  for (const m of String(텍스트 ?? '').matchAll(꼴)) {
    const remote = Number(m[1]), local = Number(m[2]);
    if (포트맞나(remote) && 포트맞나(local)) 결과.push({ remote, local });
  }
  return 결과;
}

/**
 * 원격(리눅스)에서 돌릴 자립형 브리지 글. 깃발은 공개전점검.js 크롬열기와 같고 --disable-dev-shm-usage를 더하며,
 * TCP 포트를 전혀 열지 않는 --remote-debugging-pipe(fd 3 입력 · fd 4 출력, NUL 구분)로 DevTools에 붙는다(GA2).
 * GPU 렌더링 경로는 끄지 않는다(SwiftShader 유지). 끝낼 때(stdin 끝 · 신호 · 크롬 끝 · 파이프 닫힘) 크롬을 끄고 임시 프로필을 지운다.
 * 크롬의 TMPDIR도 프로필 안으로 돌려 싱글턴 소켓 폴더(org.chromium.Chromium.*)가 /tmp에 쌓이지 않게 한다.
 * 한 줄 알림: {"__bridge":"ready"} · {"__bridge":"error","message":…} · {"__bridge":"closed"}
 */
function 원격브리지소스() {
  const 깃발 = ['headless=new', 'no-sandbox', 'no-first-run', 'no-default-browser-check', 'disable-extensions',
    'disable-background-networking', 'disable-component-update', 'disable-sync', 'disable-default-apps',
    'disable-features=OptimizationHints,OptimizationGuideModelDownloading,OptimizationTargetPrediction,SegmentationPlatform,Translate,MediaRouter',
    'disable-gpu-shader-disk-cache', 'disable-breakpad', 'metrics-recording-only', 'no-pings',
    'disable-background-timer-throttling', 'disable-renderer-backgrounding', 'disable-backgrounding-occluded-windows',
    'use-angle=swiftshader', 'enable-unsafe-swiftshader', 'autoplay-policy=no-user-gesture-required', 'mute-audio',
    'disable-dev-shm-usage', 'remote-debugging-pipe'].join(' ');
  return [
    "const F=require('fs'),O=require('os'),P=require('path'),{spawn}=require('child_process'),Z=process,S=Z.stdout,I=Z.stdin;",
    "S.on('error',()=>{});const o=x=>{try{S.write(JSON.stringify(x)+'\\n')}catch{}},E=(m,k)=>{o({__bridge:'error',message:m});q(k)};",
    "const e=['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].find(p=>F.existsSync(p));",
    "if(!e){o({__bridge:'error',message:'no chromium'});Z.exit(3)}",
    "const d=F.mkdtempSync(P.join(O.tmpdir(),'synk-precheck-'));",
    `const c=spawn(e,[...'${깃발}'.split(' ').map(f=>'--'+f),'--user-data-dir='+d,'about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe'],env:{...Z.env,TMPDIR:d}});`,
    "const w=c.stdio[3],v=c.stdio[4];let z=0,y=0,b='',p=Buffer.alloc(0);w.on('error',()=>{});v.on('error',()=>q(5));",
    "const q=k=>{if(z)return;z=1;o({__bridge:'closed'});try{w.end()}catch{}",
    "const f=()=>{try{F.rmSync(d,{recursive:true,force:true,maxRetries:5,retryDelay:100})}catch{}Z.exit(k||0)};",
    "if(c.exitCode!==null||c.signalCode)return f();try{c.kill('SIGTERM')}catch{}",
    "const t=setTimeout(()=>{try{c.kill('SIGKILL')}catch{}setTimeout(f,100)},400);c.once('exit',()=>{clearTimeout(t);f()})};",
    "const T=setTimeout(()=>E('devtools timeout',4),2e4);",
    "v.on('data',x=>{p=Buffer.concat([p,x]);let i;while((i=p.indexOf(0))>=0){const m=p.subarray(0,i).toString();p=p.subarray(i+1);",
    "if(!y){let j;try{j=JSON.parse(m)}catch{}if(j&&j.id===0){y=1;clearTimeout(T);o({__bridge:'ready'});continue}}",
    "try{S.write(m+'\\n')}catch{}}});",
    "v.on('end',()=>q(0));c.on('exit',()=>q(0));c.on('error',x=>E(x.message+'',6));",
    `try{w.write('{"id":0,"method":"Browser.getVersion"}\\0')}catch(x){E(x.message+'',6)}`,
    "I.setEncoding('utf8');I.on('data',x=>{b+=x;let i;while((i=b.indexOf('\\n'))>=0){const l=b.slice(0,i);b=b.slice(i+1);",
    "if(l.trim()&&y&&!w.writableEnded)try{w.write(l+'\\0')}catch{}}});",
    "['end','close'].map(k=>I.on(k,()=>q(0)));['SIGTERM','SIGINT','SIGHUP'].map(s=>Z.on(s,()=>q(0)));",
  ].join('\n');
}

/**
 * 일꾼 서버에서 크롬을 띄우고 ssh로 잇는다. 반환 { cdp, 원격: true, 주소맵: {후보, 공개본}, 토큰?, 인증원점들?, 끊김(), 닫기() }.
 * cdp는 공개전점검.js cdp연결과 같은 꼴 { 열림, 보냄(method, params, sessionId, 기다림ms), 듣기(method, fn), 닫기() }.
 * 준비(브리지 ready + 두 리버스 포트 할당)가 기다림ms 안에 끝나지 않거나, 브리지 오류 · ssh 조기 종료면 ssh를 죽이고 던진다.
 * 준비 뒤 ssh가 끊기거나 브리지가 닫히면 기다리던 명령을 모두 곧바로 거절하고 끊김()이 참이 된다(닫기()로 끝낸 것은 끊김이 아니다).
 */
async function 원격크롬열기({ 후보포트, 공개포트, 토큰 = null, 기다림ms = 20000, 프로브상한ms = 5000, env = process.env, 일꾼서버, spawnImpl = spawn } = {}) {
  if (!포트맞나(후보포트)) throw new Error(`후보 포트가 올바르지 않다: ${후보포트}`);
  if (!포트맞나(공개포트)) throw new Error(`공개본 포트가 올바르지 않다: ${공개포트}`);
  if (후보포트 === 공개포트) throw new Error(`후보 · 공개본 포트가 같다: ${후보포트}`);
  void env; // 꺼짐 스위치는 원격가능인가가 본다 — 자리는 부른 쪽과 같은 꼴로 받는다
  const 서버 = 일꾼서버 || require('../일꾼서버.js');

  const 멈춤 = new AbortController();
  const 프로브 = Promise.resolve().then(() => 서버.주소얻기({ 켜기: false, 최대기다림초: Math.max(1, Math.ceil(프로브상한ms / 1000)), signal: 멈춤.signal }));
  프로브.catch(() => {}); // 시간 초과 뒤 늦게 오는 거절(중단 포함)이 미처리 거절로 튀지 않게 흡수한다
  let 조회시계;
  let 주소 = null;
  try {
    주소 = await Promise.race([
      프로브,
      new Promise((_, j) => { 조회시계 = setTimeout(() => { 멈춤.abort(); j(new Error(`일꾼 서버 주소를 ${Math.round(프로브상한ms / 1000)}초 안에 얻지 못했다`)); }, 프로브상한ms); }),
    ]);
  } finally { clearTimeout(조회시계); }
  if (!주소) throw new Error('일꾼 서버가 꺼져 있거나 닿지 않는다');

  const b64 = Buffer.from(원격브리지소스(), 'utf8').toString('base64');
  // OpenSSH 첫-일치 규칙(GA6): ssh인자() 안의 ServerAliveInterval=30보다 앞에 15초 설정을 두어야 실제로 적용된다.
  const 기본인자 = [...서버.ssh인자(주소)];
  const 대상 = 기본인자.length ? 기본인자.pop() : `runner@${주소}`;
  const sshArgs = [
    '-o', 'ExitOnForwardFailure=yes',
    '-o', 'ServerAliveInterval=15',
    '-o', 'ServerAliveCountMax=3',
    ...기본인자,
    '-R', `0:127.0.0.1:${후보포트}`,
    '-R', `0:127.0.0.1:${공개포트}`,
    대상,
    `node -e 'eval(Buffer.from("${b64}","base64").toString("utf8"))'`,
  ];
  const proc = spawnImpl('ssh', sshArgs, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });

  const 포트맵 = new Map(); // 로컬 포트 → 원격 루프백 포트
  const 기다림 = new Map();
  const 듣기들 = new Map();
  let 번호 = 0;
  let 받은준비 = false, 준비됨 = false, 끊김오류 = null, 의도종료 = false, 끝남 = false;
  let 오류글 = '', 줄버퍼 = '';
  let 준비맞다, 준비아니다;
  const 준비 = new Promise((r, j) => { 준비맞다 = r; 준비아니다 = j; });
  let 끝풀기;
  const 끝 = new Promise((r) => { 끝풀기 = r; });
  const 꼬리 = () => { const t = 오류글.replace(/Allocated port[^\n]*\n?/g, '').trim(); return t ? ` ${t.slice(-200)}` : ''; };

  const 확인 = () => {
    if (준비됨 || 끊김오류) return;
    if (받은준비 && 포트맵.has(후보포트) && 포트맵.has(공개포트)) { 준비됨 = true; 준비맞다(); }
  };
  const 끊기 = (이유) => {
    if (끊김오류) return;
    끊김오류 = new Error(이유);
    for (const w of 기다림.values()) { clearTimeout(w.시계); w.아니다(끊김오류); }
    기다림.clear();
    if (!준비됨) 준비아니다(끊김오류);
  };
  const 받기 = (줄) => {
    let m;
    try { m = JSON.parse(줄); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.__bridge) {
      if (m.__bridge === 'ready') { 받은준비 = true; 확인(); }
      else if (m.__bridge === 'error') 끊기(`원격 브리지 오류: ${String(m.message || '알 수 없음').slice(0, 200)}`);
      else if (m.__bridge === 'closed') 끊기('원격 브리지가 닫혔다');
      return;
    }
    if (m.id && 기다림.has(m.id)) {
      const w = 기다림.get(m.id);
      기다림.delete(m.id);
      clearTimeout(w.시계);
      if (m.error) w.아니다(new Error(`${w.method}: ${m.error.message}`)); else w.맞다(m.result || {});
      return;
    }
    if (m.method && 듣기들.has(m.method)) {
      for (const fn of [...듣기들.get(m.method)]) { try { fn(m.params || {}, m.sessionId); } catch { /* 듣는 쪽 오류가 통로를 멈추지 않게 */ } }
    }
  };

  try { proc.stdout.setEncoding('utf8'); } catch { /* 시험 흐름 */ }
  try { proc.stderr.setEncoding('utf8'); } catch { /* 시험 흐름 */ }
  proc.stdout.on('data', (d) => {
    줄버퍼 += String(d);
    let i;
    while ((i = 줄버퍼.indexOf('\n')) >= 0) {
      const 줄 = 줄버퍼.slice(0, i).trim();
      줄버퍼 = 줄버퍼.slice(i + 1);
      if (줄) 받기(줄);
    }
  });
  proc.stderr.on('data', (d) => {
    오류글 = (오류글 + String(d)).slice(-16384);
    for (const { remote, local } of 포트할당파싱(오류글)) if (local === 후보포트 || local === 공개포트) 포트맵.set(local, remote);
    확인();
  });
  proc.stdin.on?.('error', () => { /* EPIPE — 끝남은 exit/close가 알린다 */ });
  const 끝남알림 = (까닭) => {
    if (!끝남) { 끝남 = true; 끝풀기(); }
    끊기(까닭);
  };
  proc.once('exit', (c, s) => 끝남알림(`원격 연결(ssh)이 끝났다(rc=${c ?? s})${꼬리()}`));
  proc.once('close', (c, s) => 끝남알림(`원격 연결(ssh)이 닫혔다(rc=${c ?? s})${꼬리()}`));
  proc.once('error', (e) => 끝남알림(`ssh를 못 띄웠다: ${(e && e.message) || e}`));

  const 죽이기 = () => {
    if (끝남) return;
    try { proc.kill('SIGKILL'); } catch { try { proc.kill(); } catch { /* 이미 끝남 */ } }
  };
  const 종료기다림 = async (최대ms = 2000) => {
    if (끝남) return;
    let 시계;
    await Promise.race([끝, new Promise((r) => { 시계 = setTimeout(r, 최대ms); })]);
    clearTimeout(시계);
  };
  const 끝붙이기 = (e) => {
    if (끝남) return e;
    const err = e && typeof e === 'object' ? e : new Error(String(e));
    err.ssh끝 = 끝;
    return err;
  };
  let 준비시계;
  try {
    await Promise.race([준비, new Promise((_, j) => { 준비시계 = setTimeout(() => j(new Error(`원격 크롬이 ${Math.round(기다림ms / 1000)}초 안에 준비되지 않았다${꼬리()}`)), 기다림ms); })]);
  } catch (e) {
    clearTimeout(준비시계);
    의도종료 = true;
    끊기(e.message);
    죽이기();
    await 종료기다림(2000);
    // r5 GA6 · r6 GA5: 대기 뒤에도 ssh 종료가 확인되지 않았으면 호출부가 옛 포트를 닫지 않고 ssh 종료까지 점유하도록 끝 Promise를 넘긴다.
    throw 끝붙이기(e);
  }
  clearTimeout(준비시계);

  const 쓰기 = (msg) => { proc.stdin.write(`${JSON.stringify(msg)}\n`); };
  const cdp = {
    열림: Promise.resolve(),
    보냄(method, params = {}, sessionId, 기다림ms2 = 명령기본ms) {
      if (끊김오류) return Promise.reject(끊김오류);
      return new Promise((맞다, 아니다) => {
        const id = ++번호;
        const 시계 = setTimeout(() => { 기다림.delete(id); 아니다(new Error(`${method}가 ${Math.round(기다림ms2 / 1000)}초 안에 답하지 않았다`)); }, 기다림ms2);
        기다림.set(id, { 맞다, 아니다, 시계, method });
        try { 쓰기({ id, method, params, ...(sessionId ? { sessionId } : {}) }); }
        catch (e) { clearTimeout(시계); 기다림.delete(id); 아니다(e); }
      });
    },
    듣기(method, fn) {
      if (!듣기들.has(method)) 듣기들.set(method, new Set());
      듣기들.get(method).add(fn);
      return () => 듣기들.get(method).delete(fn);
    },
    닫기() { 의도종료 = true; try { proc.stdin.end(); } catch { /* 이미 닫힘 */ } },
  };

  let 닫는중 = null;
  const 닫기 = () => {
    if (닫는중) return 닫는중;
    닫는중 = (async () => {
      의도종료 = true;
      if (!끊김오류) await cdp.보냄('Browser.close', {}, undefined, 5000).catch(() => {});
      try { proc.stdin.end(); } catch { /* 이미 닫힘 */ }
      if (!끝남) {
        let 시계;
        await Promise.race([끝, new Promise((r) => { 시계 = setTimeout(r, 3000); })]);
        clearTimeout(시계);
      }
      죽이기();
      await 종료기다림(1000);
    })();
    return 닫는중;
  };

  const 주소맵 = {
    후보: `http://127.0.0.1:${포트맵.get(후보포트)}`,
    공개본: `http://127.0.0.1:${포트맵.get(공개포트)}`,
  };
  const 인증원점들 = [주소맵.후보, 주소맵.공개본];
  if (토큰) {
    // 브라우저 레벨 Fetch.enable은 Page · Worker · Service Worker(/sw.js) 요청 전체에 1회용 토큰을 붙인다(GA1).
    try {
      cdp.듣기('Fetch.requestPaused', (p, sid) => {
        if (sid || !p.requestId) return;
        const 헤더 = Object.entries((p.request && p.request.headers) || {})
          .filter(([k]) => k.toLowerCase() !== 'x-synk-precheck-token')
          .map(([name, value]) => ({ name, value: String(value) }));
        헤더.push({ name: 'X-Synk-Precheck-Token', value: 토큰 });
        cdp.보냄('Fetch.continueRequest', { requestId: p.requestId, headers: 헤더 }, undefined, 명령기본ms).catch(() => {});
      });
      await cdp.보냄('Fetch.enable', { patterns: 인증원점들.map((원점) => ({ urlPattern: `${원점}/*` })) }, undefined, Math.min(기다림ms, 10000));
    } catch (e) {
      await 닫기();
      throw 끝붙이기(e);
    }
  }
  return {
    cdp,
    원격: true,
    주소맵,
    ...(토큰 ? { 토큰, 인증원점들 } : {}),
    끊김: () => Boolean(끊김오류 && !의도종료),
    ssh끝: () => (끝남 ? null : 끝),
    닫기,
  };
}

module.exports = { 원격가능인가, 포트할당파싱, 원격브리지소스, 원격크롬열기 };
