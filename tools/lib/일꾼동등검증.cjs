'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { sourceDigest } = require('./시험동등기록.cjs');
const { 로컬인자 } = require('./관련시험몰이.cjs');
const sha = data => createHash('sha256').update(data).digest('hex');
const 지문 = obj => sha(JSON.stringify(obj));
const 기록기 = './tools/lib/시험동등기록.cjs';
const 기한 = 24 * 3600e3;

function 입력지문(p) {
  if (!p || p.폴백 || p.건너뜀?.length || !p.기준 || !p.머리) return null;
  return 지문([p.기준, p.머리, p.보낼.map(f => [f.path, f.mode, sha(f.buf)]), p.지울]);
}
function 판독(r) {
  const text = (r.stdout || '').replace(/\r\n/g, '\n');
  const m = text.match(/^# SYNK_EQ1 (v\d+\.\d+\.\d+) (\d+) ([a-f0-9]{64}) ([a-f0-9]{64})\n(?![\s\S])/m);
  const tap = m ? text.slice(0, m.index) : text;
  const report = require('../관련시험.js').보고서판정(tap);
  const t = report.요약;
  const roots = [...tap.matchAll(/^(?:not )?ok (\d+)(?: |$)/gm)];
  const complete = !r.error && report.상태 === '완료' && t && roots.length === report.계획 &&
    roots.every((m,i) => Number(m[1]) === i+1) && /^TAP version 13\n/.test(tap) &&
    (tap.match(/^1\.\.\d+$/gm) || []).length === 1 && !tap.includes('\n# SYNK_EQ1 ');
  const failed = (!tap.endsWith('\n') && require('../관련시험.js').보고서판정(tap+'\n').본실패 > 0) || report.본실패 > 0 || report.실패취소단서 || t?.실패수 > 0;
  const ok = complete && r.status === 0 && !failed && !t.취소 && t.시험 > 0 &&
    t.시험 === t.통과 + t.건너뜀 + t.할일;
  const proof = ok && m && !t.건너뜀 && !t.할일 && t.시험 === Number(m[2])
    ? { version: m[1], count: t.시험, source: m[3], results: m[4] } : null;
  return { ok, failed, proof, tap, roots: roots.length, t };
}
function 합치기(a,b) {
  const body = p => p.tap.slice('TAP version 13\n'.length, p.tap.lastIndexOf('\n1..') + 1);
  const tail = p => p.tap.slice(p.tap.lastIndexOf('\n1..'));
  const num = (p,k) => Number(tail(p).match(new RegExp('\\n# '+k+' ([\\d.]+)\\n'))?.[1] ?? 0);
  const keys = ['tests','suites','pass','fail','cancelled','skipped','todo','duration_ms'];
  const extra = body(b).replace(/^((?:not )?ok) (\d+)(?= |$)/gm, (_, result, n) => result + ' ' + (a.roots + Number(n)));
  return 'TAP version 13\n' + body(a) + extra + '1..' + (a.roots + b.roots) + '\n' +
    keys.map(k => '# ' + k + ' ' + (num(a,k) + num(b,k))).join('\n') + '\n';
}
function 차단(code) {
  console.error('[일꾼시험] 동등성 검증 중단', code);
  return { status: 1, stdout: 'TAP version 13\nnot ok 1 - worker parity ' + code +
    '\n1..1\n# tests 1\n# suites 0\n# pass 0\n# fail 1\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 0\n' };
}
function 기준읽기(file, key) {
  try {
    const { time, results, check } = JSON.parse(fs.readFileSync(file,'utf8'));
    if (Number.isSafeInteger(time) && time <= Date.now() && Date.now()-time < 기한 &&
        /^[a-f0-9]{64}$/.test(results) && 지문([key,time,results]) === check) return results;
  } catch {}
  return null;
}
function 기준쓰기(file, key, results) {
  const time = Date.now(), temp = file + '.' + randomUUID();
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(temp,JSON.stringify({ time, results, check: 지문([key,time,results]) }), { flag:'wx',mode:0o600 });
    fs.renameSync(temp,file);
    // 이 도구가 쓴 형식의 오래된 지문만 한 번에 최대 16개 정리한다.
    const dir = path.dirname(file);
    let left = 16;
    for (const name of fs.readdirSync(dir)) {
      if (!/^[a-f0-9]{64}[.]json$/.test(name)) continue;
      const old = path.join(dir,name);
      try {
        const stat = fs.lstatSync(old);
        if (stat.isFile() && stat.mtimeMs < time - 기한 && stat.size < 512) {
          const data = JSON.parse(fs.readFileSync(old,'utf8'));
          if (data.time < time - 기한 && data.check === 지문([name.slice(0,64),data.time,data.results])) {
            fs.unlinkSync(old);
            if (!--left) break;
          }
        }
      } catch {}
    }
  } catch { try { fs.unlinkSync(temp); } catch {} }
}

// null은 호출처가 원래의 PC 전체 시험을 수행해야 한다. 실제 실패는 이 길로 돌려보내지 않는다.
function 위임(root, 시험, { env, platform, 돌림, 환경찾기, 수집, 실행기, 저장소, 공개계획, 시각 = () => performance.now() }) {
  try { return 위임실행(root,시험,{ env,platform,돌림,환경찾기,수집,실행기,저장소,공개계획,시각 }); }
  catch { return 차단('input_unavailable'); }
}
function 위임실행(root,시험,{ env,platform,돌림,환경찾기,수집,실행기,저장소,공개계획,시각 }) {
  const planStart = 공개계획 ? 시각() : null;
  const pcSet = new Set(환경찾기(root, 시험));
  let plan;
  if (공개계획) {
    plan = 공개계획(root,시험.filter(f=>!pcSet.has(f)));
    if (!plan) return null;
    const selected = new Set(plan.tests);
    for (const f of 시험) if (!selected.has(f)) pcSet.add(f);
  }
  const remote = 시험.filter(f => !pcSet.has(f)), pc = 시험.filter(f => pcSet.has(f));
  if (remote.length < 8 || new Set(시험).size !== 시험.length) return null;
  const run = args => 돌림(process.execPath, args, { env, cwd: root, encoding: 'utf8', windowsHide: true,
    maxBuffer: 1 << 26, timeout: args[0] === '--test' ? 40 * 60e3 : 21 * 60e3 });
  const local = (files, reporter) => run(['--test', ...로컬인자(env,platform), '--test-reporter='+reporter,...files]);
  const 자리에서 = (files, fn) => require('../관련시험.js').개발시험자리({ root, 시험:files, env, 한도ms:40 * 60e3 }, fn);
  // 작은 혼합 묶음의 실측(24+1)은 원격 준비가 PC 실행보다 길었다.
  if (!plan && pc.length && remote.length <= 24 &&
      remote.reduce((n,p)=>n+fs.statSync(path.join(root,p)).size,0) < 512*1024) return null;
  const dir = 저장소 || (env.LOCALAPPDATA && path.join(env.LOCALAPPDATA,'synk','worker-parity-v1'));
  // 공개 시험의 지문에는 전체 의존성과 순서가 있다. PC 전용 파일은 항상 다시 실행한다.
  const 대상키 = plan ? plan.stamp : 시험;
  const costKey = 지문([plan ? 'modules-v2' : 'cost',root,대상키,remote,sourceDigest(root,remote),process.version,env.CI]);
  const slowFile = dir && path.join(dir,costKey+'.json');
  if (slowFile && 기준읽기(slowFile,costKey)) return null;
  const start = plan ? planStart : 시각();
  const r = plan ? plan.실행() : run([실행기,'--작업본','--원격전용','--동등기록',...remote]);
  const remoteMs = 시각() - start;
  if (plan && (r.error || r.status!==0 && r.status!==2)) {
    if (r.stdout && 판독(r).failed) return { status:1, stdout:판독(r).tap };
    return 차단('server_execution');
  }
  const a = 판독(r);
  if (a.failed) return { ...r, status:1, stdout:a.tap };
  if (plan && r.status===0 && !a.ok) return 차단('server_incomplete');
  if (!a.proof || a.t.시험 < remote.length) {
    if (slowFile && a.ok && (a.t.건너뜀 || a.t.할일)) 기준쓰기(slowFile,costKey,지문(['skip']));
    return null;
  }
  const input = (r.stderr || '').match(/^SYNK_INPUT1 ([a-f0-9]{64})\r?$/m)?.[1];
  if (plan && input!==plan.stamp) return 차단('module_input');
  if (!input) return null;
  const { source, results, version, count } = a.proof;
  if (sourceDigest(root, remote) !== source) return 차단('source');
  const key = 지문([root, input, 대상키, remote, source, version, process.version, platform, process.arch,
    env.CI, env.NODE_OPTIONS, env.NODE_ENV, env.TZ, env.LANG, 로컬인자(env,platform), sha(fs.readFileSync(path.join(root,기록기)))]);
  const file = dir && path.join(dir,key+'.json');
  const prior = file && 기준읽기(file,key);
  let localMs = null;
  if (prior) {
    if (prior !== 지문([count,results])) return 차단('baseline');
  } else {
    // 대기를 빼고 이전과 똑같이 PC에서 실행하고 판독한 시간만 비교한다.
    const { ref, b } = 자리에서(remote, () => {
      const localStart = 시각();
      const ref = local(remote,기록기), b = 판독(ref);
      localMs = 시각() - localStart;
      return { ref, b };
    });
    if (b.failed) return { ...ref, status:1, stdout:b.tap };
    if (!b.proof || b.proof.count !== count || b.proof.results !== results || b.proof.source !== source)
      return 차단('pc_mismatch');
  }
  let stdout = a.tap;
  if (pc.length) {
    const check = 자리에서(pc, () => local(pc,'tap')), b = 판독(check);
    if (b.failed) return { ...check, status:1, stdout:b.tap };
    if (!b.ok || b.t.시험 < pc.length) return 차단('pc_incomplete');
    stdout = 합치기(a,b);
    if (!판독({ status:0, stdout }).ok) return 차단('merge');
  }
  if ((plan ? plan.현재() : 입력지문(수집({root,env}))) !== input || sourceDigest(root,remote) !== source ||
      환경찾기(root, remote).length) return 차단('input_changed');
  if (!prior && file) {
    기준쓰기(file,key,지문([count,results]));
    // 공개 시험은 CPU 절감이 우선이다. 첫 연결이 느려도 8초 이내거나 PC의 세 배 이내면 유지한다.
    // 패치 전송 경로의 기준은 기존대로 둔다.
    if (plan ? remoteMs > Math.max(8000, localMs*3) : (remoteMs >= 1000 && remoteMs >= localMs)) 기준쓰기(slowFile,costKey,지문(['slow']));
  }
  console.error('[일꾼시험] 원격 %d파일, PC 전용 확인 %d파일, 동등성 %s',remote.length,pc.length,prior?'재확인':'양쪽 대조');
  return { status:0, stdout, 원격:remote.length, PC:pc.length, 기준재사용:!!prior };
}
module.exports = { 입력지문, 위임, 판독, 합치기 };
