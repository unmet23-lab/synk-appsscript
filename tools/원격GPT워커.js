'use strict';
// SSH의 세 단계 응답은 감독자만 쓴다. 첫 작업 바이트부터 로컬 대체를 금지한다.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { createInterface } = require('node:readline');
const 서버 = require('./일꾼서버.js');
const 공통 = require('./원격오푸스워커.js');
const 장부 = require('./lib/오푸스라우팅장부.js');
const 해시 = b => crypto.createHash('sha256').update(b).digest('hex');
const 오류 = detail => Object.assign(new Error(detail), { detail });
const 점검명령 = 서버.GPT점검명령;
const 로그인자리 = /(^|\/)(auth\.json|\.codex|\.claude|\.ssh)(\/|$)/i;

function 원격대상(옵션, env, 시험 = false) {
  return !(옵션.로컬 || 시험 || env.CODEX_BIN || env.NODE_TEST_CONTEXT || 장부.가드꺼짐(env)
    || (!옵션.원격 && require('./lib/일꾼PC우선.cjs').PC우선(env)));
}

async function 점검() {
  const 주소 = await 서버.주소얻기({ 켜기: false, signal: AbortSignal.timeout(20000) });
  if (!주소) throw 오류('ssh_error');
  const r = spawnSync('ssh', [...서버.ssh인자(주소), 점검명령], { encoding: 'utf8', timeout: 20000, windowsHide: true });
  if (r.status !== 0) throw 오류('precheck_fail');
  const j = JSON.parse(r.stdout);
  if (j.slots !== 4 || j.cli !== '/usr/local/bin/codex' || !/^codex-cli [0-9.]+$/.test(j.version)) throw 오류('precheck_fail');
  return j;
}

function 스냅샷(폴더, 옵션, api, 원래글 = '') {
  const repo = 공통.저장소자리(폴더);
  if (!repo || !/^[0-9a-f]{40}$/.test(repo.머리)) throw 오류('precheck_fail');
  const snap = 공통.로컬스냅샷(repo.뿌리, { 동기화경로: 옵션.허용경로, 원래글,
    경로선택: p => !api.경로검사([p], 옵션.허용경로).length });
  for (const f of snap.제외) {
    if (['동기화경로 밖', '스마트 가드', '다른 작업의 미추적 미디어'].includes(f.까닭)) continue;
    throw 오류(f.까닭.includes('10 MiB') ? 'file_over_10mb' : 'precheck_fail');
  }
  for (const rel of [...snap.지울, ...snap.보낼.map(f => f.path)]) {
    공통.받을경로검사(rel);
    if (로그인자리.test(rel)) throw 오류('precheck_fail');
  }
  const payload = { sub: repo.앞길, deletes: snap.지울,
    writes: snap.보낼.map(f => ({ path: f.path, mode: f.mode, data: f.buf.toString('base64'), sha256: 해시(f.buf) })) };
  return { repo, snap, payload };
}

/**
 * 서버가 돌려준 파일을 하나씩 이 PC의 같은 파일과 견줘 들인다. 맡긴 뒤로 달라진 파일과 허용 밖 파일, 맡길 때의 커밋 안 된 내용이 없어진 파일은
 * 건드리지 않고 남긴다.
 * 보낸 로그인 값이 섞였거나 묶음이 온전하지 않으면 아무것도 쓰지 않는다.
 */
function 반입({ api, repo, snap, 옵션, result, 금지키들 = [], 경로 = {} }) {
  if (result?.clean !== true) { 경로.end = 'error'; return 1; }
  const 허용밖 = (result.skipped || []).map(p => ({ 경로: p, 사유: '링크이거나 너무 커서 서버가 돌려주지 못했다' }));
  let files;
  try {
    if (금지키들.some(k => k && [result.message, ...(result.files || []).map(f => f?.path)].some(x => String(x || '').includes(k)))) {
      throw new Error('보낸 로그인 값이 섞여 있다');
    }
    // 이름이 위험한 파일은 어디에도 쓰지 않고 이름만 알린다. 나머지가 온전한지는 묶음째로 본다.
    const 받을것 = (result.files || []).filter(f => {
      try { return 공통.받을경로검사(f?.path); } catch (e) { 허용밖.push({ 경로: String(f?.path), 사유: e.message }); return false; }
    });
    files = 공통.묶음검사({ files: 받을것 }, { 금지키들 });
  } catch (e) {
    경로.end = 'rejected';
    console.error('[GPT워커] 서버가 돌려준 묶음을 믿을 수 없어 아무것도 들이지 않았다: %s', e.message);
    return 4;
  }
  if (result.message) console.log(result.message);
  if (result.code === 4) console.error('[GPT워커] 서버의 옛 감독자가 만든 파일을 돌려주지 않았다. node tools/일꾼서버.js --GPT준비로 새 감독자를 깐다');

  // 커밋되지 않은 채로 보낸 파일의 내용. 지워 둔 파일은 null이다.
  const 보낸 = new Map([...snap.보낼.map(f => [f.path, f.buf]), ...snap.지울.map(p => [p, null])]);
  const 세내용 = f => {
    const 커밋본 = api.커밋내용(repo.뿌리, repo.머리, f.path);
    return [커밋본, 보낸.has(f.path) ? 보낸.get(f.path) : 커밋본, f.buf];
  };
  const 남길것 = (f, 사유) => api.남길꼴(f.path, 사유, 세내용(f));
  if (result.code !== 0) {
    경로.end = { 3: 'limit', 4: 'old-supervisor' }[result.code] || (result.error === 'timeout' ? 'timeout' : 'exec');
    api.남기기(repo.뿌리, { 미완성: files.map(f => 남길것(f)) }, 경로);
    return [3, 4].includes(result.code) ? result.code : 1;
  }

  let 들일것 = [];
  const 되돌림 = [];
  for (const f of files) {
    const 까닭 = api.경로검사([f.path], 옵션.허용경로)[0]?.사유 || (로그인자리.test(f.path) && '로그인 파일이 놓이는 자리다');
    if (까닭) 허용밖.push(남길것(f, 까닭));
    else if (보낸.has(f.path) && api.줄이사라졌나(...세내용(f))) 되돌림.push(남길것(f));
    else 들일것.push(f);
  }
  const 겹침 = [];
  const 빼기 = 까닭들 => {
    겹침.push(...들일것.filter(f => 까닭들.has(f.path)).map(f => 남길것(f, 까닭들.get(f.path))));
    들일것 = 들일것.filter(f => !까닭들.has(f.path));
  };
  for (let 실패 = 0; 들일것.length;) {
    try {
      const { 충돌, 지금 } = 공통.충돌찾기(repo.뿌리, repo.머리, snap, 들일것);
      // '(HEAD)'는 그사이 누가 커밋했다는 뜻일 뿐이다. 파일마다 따로 견주므로 결과를 버릴 까닭이 아니다.
      const 까닭들 = new Map(충돌.filter(c => c.path !== '(HEAD)').map(c => [c.path, c.까닭]));
      // 하나를 빼면 이름 바꾸기처럼 짝을 이룬 파일의 판정이 달라지므로, 겹친 것이 없을 때까지 다시 견준다.
      if (까닭들.size) { 빼기(까닭들); continue; }
      공통.반영하기(repo.뿌리, 'gpt-' + crypto.randomUUID(), 들일것, 지금);
      break;
    } catch (e) {
      // 쓰는 사이 누가 고치면 이번에 쓴 것을 모두 되돌린 채 멈춘다. 다시 견주면 그 파일만 빠진다.
      if (++실패 === 3 || e.되돌림실패) 빼기(new Map(들일것.map(f => [f.path, e.message])));
    }
  }
  if (result.committed) {
    경로.committed = true;
    console.error('[GPT워커] 일꾼이 서버 사본의 git을 건드렸다. 커밋은 가져오지 않고 파일만 들였다');
  }
  return api.마무리(repo.뿌리, 들일것.map(f => f.path), { 겹침, 되돌림, 허용밖 }, 경로);
}

function 자격읽기(home) {
  const file = path.join(home, 'auth.json');
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.nlink !== 1 || st.size > 1024 * 1024 || fs.realpathSync.native(file) !== file) throw 오류('account_invalid');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const now = fs.fstatSync(fd);
    if (now.dev !== st.dev || now.ino !== st.ino) throw 오류('account_invalid');
    const bytes = fs.readFileSync(fd);
    const j = JSON.parse(bytes);
    if (j.auth_mode !== 'chatgpt' || j.OPENAI_API_KEY || !j.tokens?.access_token) throw 오류('account_invalid');
    return { bytes, 금지키들: Object.values(j.tokens).filter(x => typeof x === 'string' && x.length > 12) };
  } finally { fs.closeSync(fd); }
}

function 전송전판정(e, 시작함, 강제) {
  const detail = ['account_invalid', 'slot_busy_timeout', 'account_lease_timeout', 'file_over_10mb',
    'dirty_over_100mb', 'head_unavailable', 'ssh_error', 'precheck_fail'].includes(e?.detail) ? e.detail
    : /100 MiB/.test(e?.message) ? 'dirty_over_100mb' : 'precheck_fail';
  return { detail, 대체: !시작함 && !강제 && detail !== 'account_invalid' };
}

async function 원격실행({ api, 옵션, 선택, 점검목록, 확인, 프롬프트, 원지시문, 경로 }) {
  let 전송 = false, child, timer, lines;
  try {
    const { repo, snap, payload } = 스냅샷(옵션.작업폴더, 옵션, api, 원지시문);
    const until = Date.now() + 20000;
    const 주소 = await 서버.주소얻기({ 켜기: false, signal: AbortSignal.timeout(20000) });
    if (!주소) throw 오류('ssh_error');
    const 후보 = [선택, ...점검목록.filter(a => a.가능 && a.이름 !== 선택.이름)];
    const 키 = 후보.map(a => 해시(a.메일.toLowerCase()));
    const command = 'sudo -n /usr/bin/python3 -I /opt/synk-worker/gpt-slot.py ' + repo.머리 + ' ' + 키.join(',');
    child = require('node:child_process').spawn('ssh', ['-o', 'ServerAliveCountMax=2', ...서버.ssh인자(주소), command],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    child.stdin.on('error', () => {});
    const closed = once(child, 'close').catch(() => [1]);
    let timedOut = false, waitReason = 'ssh_error';
    timer = setTimeout(() => { timedOut = true; child.kill(); }, Math.max(1, until - Date.now()));
    lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    const iter = lines[Symbol.asyncIterator]();
    const receive = async () => {
      const row = await iter.next();
      if (row.done) throw 오류(timedOut ? waitReason : 'ssh_error');
      const obj = JSON.parse(row.value);
      if (obj.error && !obj.clean) throw 오류(obj.error);
      return obj;
    };
    let start = await receive();
    while (start.wait === 'account' || start.wait === 'slot') {
      waitReason = start.wait === 'account' ? 'account_lease_timeout' : 'slot_busy_timeout';
      start = await receive();
    }
    clearTimeout(timer);
    if (!start.ready || !Number.isInteger(start.slot) || start.slot < 1 || start.slot > 4 || !키.includes(start.account)) throw 오류('precheck_fail');
    const run = 후보[키.indexOf(start.account)];
    const prompt = await 프롬프트();
    if (require('./일꾼시험.js').본문비밀있나(Buffer.from(prompt)) ||
        snap.보낼.some(f => require('./일꾼시험.js').본문비밀있나(f.buf))) throw 오류('precheck_fail');
    전송 = true;
    경로.reasonCode = 'remote-prepare';
    console.error('[GPT워커] 원격 슬롯 %d, %s (%s)', start.slot, 옵션.모델, 옵션.수준);
    child.stdin.write(JSON.stringify(payload) + '\n');
    if (!(await receive()).prepared) throw 오류('precheck_fail');
    const first = 자격읽기(run.home);
    if (!(await 확인(run)).통과) return 3;
    const auth = 자격읽기(run.home);
    if (!first.bytes.equals(auth.bytes)) return 3;
    경로.resolvedTarget = 'remote';
    경로.reasonCode = 'remote';
    child.stdin.write(JSON.stringify({ prompt, auth: auth.bytes.toString('base64'), effort: 옵션.수준,
      wall: 옵션.제한분 * 60, idle: 옵션.무응답분 * 60 }) + '\n');
    const result = await receive();
    // 결과가 온전한지는 반입이 파일마다 SHA-256으로 본다. 다 받은 뒤 ssh가 오류로 닫혀도 버리지 않는다.
    await closed;
    if (result.error) {
      const reason = /^[a-z0-9 ]{1,24}$/.test(result.error) ? result.error : 'exec';
      console.error('[GPT워커] 원격 실행 실패, 코드 %d (%s, cli %d)', result.code, reason, result.rc);
    }
    return 반입({ api, repo, snap, 옵션, result, 금지키들: auth.금지키들, 경로 });
  } catch (e) {
    const { detail, 대체 } = 전송전판정(e, 전송, 옵션.원격);
    경로.fallbackDetail = detail;
    console.error('[GPT워커] %s (%s)', 대체 ? '전송 전 로컬 대체' : '중단, 재실행 없음', e.detail || `${detail}: ${e.message}`);
    if (!대체) {
      경로.end = 'error';
      return detail === 'account_invalid' ? 3 : 1;
    }
    경로.resolvedTarget = 'local';
    경로.reasonCode = 'fallback';
    return null;
  } finally {
    clearTimeout(timer);
    lines?.close();
    child?.stdin.end();
  }
}

function 기록(경로, 시작, code, 모델) {
  const dest = process.env.SYNK_GPT_ROUTING_LEDGER || path.join(path.dirname(장부.기본장부파일경로({ ...process.env,
    SYNK_OPUS_ROUTING_LEDGER: '' })), 'gpt-routing.jsonl');
  장부.장부기록(dest, { ts: new Date().toISOString(), runId: crypto.randomUUID(), ...경로,
    durationMs: Date.now() - 시작, exitCode: code, model: 모델 });
}

module.exports = { 원격대상, 원격실행, 점검, 기록, 스냅샷, 전송전판정, 반입 };
if (require.main === module) require('./GPT워커.js').실행하기(
  process.argv.some(a => ['--로컬대체', '--로컬', '--원격'].includes(a)) ? process.argv.slice(2) : ['--원격', ...process.argv.slice(2)])
  .then(code => { process.exitCode = code; }, () => { process.exitCode = 1; });
