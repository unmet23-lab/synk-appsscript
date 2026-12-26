'use strict';
/* 솔리오 영업 봇의 통화 받아쓰기(2026-12-19 4판). 파이썬이 없는 PC에서도 이 PC 안에서만 받아쓴다.
   - 쓰는 파일은 셋이다: 공식 whisper.cpp 실행기(우리가 공식 소스로 지은 것), 말 모델, 말소리 구간 모델. 휴대폰의 녹음 폴더를 처음 찾았을 때 한 번 받는다.
   - 받은 바이트는 아래 표(서명된 app.asar 안)의 크기와 SHA-256이 같을 때만 제 이름으로 놓고, 앱을 켤 때마다 처음 쓰기 전에 다시 대조한다.
   - 받다가 끊기면 .part에 이어서 몇 번 더 받아 보고, 그래도 안 되면 남겨 두었다가 다음에 잇는다.
   - 녹음은 앱에 동봉한 FFmpeg가 16kHz 소리로 풀고, 실행기에는 표준 입력으로 넘긴다. 녹음 파일의 자리(이름에 번호가 있다)는 어느 명령줄에도 적지 않고,
     푼 소리와 받아쓴 글은 디스크에 쓰지 않는다.
   - 실행기는 모델의 자리에 한글이 있으면 죽는다(사용자 이름이 한글인 PC). 그래서 받은 폴더를 작업 폴더로 열고 파일 이름만 넘긴다.
   - 이 폴더에는 회원 자료가 없다. 휴대폰 녹음을 읽던 계정이 끄면 clear()로 함께 지운다.
   설계는 개발 PC의 git 무시 폴더 docs/_ops/NEXT/솔리오_전화문의_20261218/ 14절에 있다 */
const fs = require('node:fs'), fsp = fs.promises, path = require('node:path'), https = require('node:https'), os = require('node:os');
const {createHash} = require('node:crypto');
const {spawn} = require('node:child_process');

/* 받는 것. 파일을 바꾸면 release의 이름도 바꾼다(있는 릴리스를 덮으면 앞 판 앱의 대조가 깨진다). 실행기를 짓는 법은 .github/workflows/build-whisper-cli-windows.yml */
const KIT = Object.freeze({
  release: 'https://github.com/unmet23-lab/synk-policy/releases/download/whisper-cli-windows-1.9.6/',
  files: Object.freeze([
    Object.freeze({name: 'whisper-cli.exe', bytes: 2595840, sha256: '25439988e802e1b482fcda5c86c7ebf7fcf94c7e756da7cd8ddd1733263da7eb'}),
    Object.freeze({name: 'ggml-silero-v6.2.0.bin', bytes: 885098, sha256: '2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987'}),
    Object.freeze({name: 'ggml-small-q5_1.bin', bytes: 190085487, sha256: 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb'}),
  ]),
});
const MIN_SEC = 15, MAX_SEC = 10 * 60, RATE = 16000, ONE_MS = 15 * 60e3, OPEN_MS = 2 * 60e3, SPEAK_MS = 3 * 60e3;
const STALL_MS = 30e3, HOPS = 5, TRIES = 3, AGAIN_MS = 3000, MOVED = 256 * 1024, WATCH_MS = 1000, BROKEN_MS = 10 * 60e3, MAX_TEXT = 256 * 1024;
const LOCAL = new Set(['ENOSPC', 'EDQUOT', 'EACCES', 'EPERM', 'EROFS', 'EBUSY', 'EIO', 'ENOTDIR', 'EEXIST']); // 이 PC의 디스크 탓. 다시 받아도 같다
const failed = (code, why) => Object.assign(new Error(code), {code, ...(why ? {why} : {})});
const wait = ms => new Promise(r => setTimeout(r, ms));
const regular = async file => { const st = await fsp.lstat(file).catch(e => { if (e.code === 'ENOENT') return null; throw e; }); return st && st.isFile() && !st.isSymbolicLink() ? st : null; };
async function shaOf(file, alive) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file, {highWaterMark: 1 << 20})) { if (!alive()) throw failed('CANCELLED'); hash.update(chunk); }
  return hash.digest('hex');
}
/* 한 번 대조한 파일은 크기, 시각, 번호가 그대로인 동안 다시 읽지 않는다(앱을 켤 때마다 처음 한 번은 읽는다) */
function createChecker() {
  const seen = new Map();
  return async (file, want, alive = () => true) => {
    const st = await regular(file);
    if (!st || (want.bytes && st.size !== want.bytes)) return false;
    const mark = [st.size, st.mtimeMs, st.ino, want.sha256].join('|');
    if (seen.get(file) === mark) return true;
    if (await shaOf(file, alive) !== want.sha256) return false;
    seen.set(file, mark);
    return true;
  };
}
function requestHttps(url, {signal, headers}) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {signal, headers: {'User-Agent': 'SYNK-Desktop', 'Accept-Encoding': 'identity', ...headers}}, res => {
      res.on('error', () => {}); // 몸통을 읽기 시작하기 전에 끊겨도 앱을 흔들지 않는다. 읽는 쪽(for await)에는 그대로 실패로 닿는다
      resolve({status: res.statusCode, headers: res.headers, body: res});
    });
    req.setTimeout(STALL_MS, () => req.destroy(failed('OFFLINE')));
    req.on('error', reject);
  });
}
/* 백신이 방금 받은 파일을 훑는 동안 Windows는 이름 바꾸기를 거절한다. 3초까지 다시 해 본다 */
async function place(from, to) {
  for (let i = 0; ; i++) {
    try { return await fsp.rename(from, to); } catch (e) { if (i >= 6 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; }
    await wait(500);
  }
}
async function open(url, {request, signal, headers, alive}) {
  for (let hop = 0; hop <= HOPS; hop++) {
    if (!alive()) throw failed('CANCELLED'); // 끈 뒤에는 어떤 요청도 새로 보내지 않는다
    if (new URL(url).protocol !== 'https:') throw failed('OFFLINE');
    const res = await request(url, {signal, headers});
    if (![301, 302, 303, 307, 308].includes(res.status)) return res;
    res.body?.destroy?.();
    if (typeof res.headers?.location !== 'string') break;
    url = new URL(res.headers.location, url).href;
  }
  throw failed('OFFLINE');
}

/* 받아쓰기 파일 셋. prepare()는 'ready' | 'offline'(받지 못함) | 'space'(저장 공간) | 'setup'(이 PC에 놓지 못함) | 'cancelled'.
   keep이면 남의 폴더를 읽기만 한다. 지문만 맞춰 보고, 다르면 지우거나 받지 않고 'setup'이다 */
function createKit({dir, kit = KIT, request = requestHttps, check = createChecker(), tries = TRIES, againMs = AGAIN_MS, keep = false}) {
  const total = kit.files.reduce((n, f) => n + f.bytes, 0);
  let gate = Promise.resolve(); // 받기와 지우기는 하나씩 한다
  const serial = fn => { const p = gate.then(fn, fn); gate = p.then(() => {}, () => {}); return p; };
  /* 끊기면 잠시 쉬었다가 그 자리부터 다시 받는다. 거의 나아가지 못한 시도가 이어서 tries번이면 그만둔다 */
  async function get(file, before, how) {
    const part = path.join(dir, file.name + '.part'), sizeOf = async () => (await regular(part))?.size || 0;
    for (let idle = 0; ;) {
      const from = await sizeOf();
      try { return await getOnce(file, before, how); } catch (e) {
        if (e.code === 'CANCELLED' || e.code === 'WRONG' || LOCAL.has(e.code) || !how.alive()) throw e;
        idle = await sizeOf() - from >= MOVED ? 1 : idle + 1;
        if (idle >= tries) throw e;
      }
      for (const until = Date.now() + againMs; Date.now() < until && how.alive();) await wait(Math.min(250, againMs));
      if (!how.alive()) throw failed('CANCELLED');
    }
  }
  async function getOnce(file, before, {alive, onGet}) {
    const target = path.join(dir, file.name), part = target + '.part';
    const st = await regular(part);
    let have = st && st.size <= file.bytes ? st.size : 0;
    if (!have) await fsp.rm(part, {force: true, recursive: true});
    const tell = () => onGet(Math.min(99, Math.floor((before + have) / total * 100)));
    tell();
    if (have < file.bytes) {
      const stop = new AbortController(), watch = setInterval(() => { if (!alive()) stop.abort(); }, WATCH_MS);
      let res = null, handle = null;
      try {
        res = await open(kit.release + file.name, {request, signal: stop.signal, alive, headers: have ? {Range: `bytes=${have}-`} : {}});
        const resumed = res.status === 206 && new RegExp(`^bytes ${have}-\\d+/${file.bytes}$`).test(String(res.headers?.['content-range'] || ''));
        if (res.status !== 200 && !resumed) {
          if (res.status === 206 || res.status === 416) await fsp.rm(part, {force: true}); // 자리가 맞지 않는 조각은 버리고 처음부터 받는다. 서버가 잠깐 탈 난 것(5xx)이면 조각을 남긴다
          throw failed('OFFLINE');
        }
        if (!resumed) have = 0;
        handle = await fsp.open(part, resumed ? 'a' : 'w', 0o600);
        for await (const chunk of res.body) {
          if (!alive()) throw failed('CANCELLED');
          if (have + chunk.length > file.bytes) { have = file.bytes + 1; break; }
          await handle.writeFile(chunk);
          have += chunk.length;
          tell();
        }
        await handle.sync();
      } catch (e) { throw alive() ? e : failed('CANCELLED'); }
      finally { clearInterval(watch); res?.body?.destroy?.(); await handle?.close().catch(() => {}); }
    }
    if (have < file.bytes) throw failed('OFFLINE'); // 끊겼다. 조각은 남겨 두고 다음에 이어서 받는다
    if (have > file.bytes || await shaOf(part, alive) !== file.sha256) { await fsp.rm(part, {force: true}); throw failed('WRONG'); } // 다른 것이 왔다. 다음 회차에 처음부터 받는다
    await place(part, target);
  }
  async function fill({alive, onGet}) {
    try {
      if (!keep) await fsp.mkdir(dir, {recursive: true, mode: 0o700});
      const st = await fsp.lstat(dir);
      if (!st.isDirectory() || st.isSymbolicLink()) return 'setup';
      let before = 0;
      for (const file of kit.files) {
        if (!alive()) return 'cancelled';
        const target = path.join(dir, file.name);
        if (!(await check(target, file, alive))) { if (keep) return alive() ? 'setup' : 'cancelled'; await fsp.rm(target, {force: true, recursive: true}); await get(file, before, {alive, onGet}); }
        before += file.bytes;
      }
      return alive() ? 'ready' : 'cancelled';
    } catch (e) {
      if (e?.code === 'CANCELLED' || !alive()) return 'cancelled';
      if (e?.code === 'ENOSPC' || e?.code === 'EDQUOT') return 'space';
      return keep || LOCAL.has(e?.code) ? 'setup' : 'offline';
    }
  }
  /* 막 끈 실행기가 아직 닫히는 중이면 Windows가 지우기를 거절한다. 몇 번 다시 해 보고, 그래도 남으면 다음에 켤 때 그대로 다시 쓴다 */
  const clear = () => serial(async () => keep ? undefined : fsp.rm(dir, {recursive: true, force: true, maxRetries: 8, retryDelay: 500}).catch(() => {}));
  return {dir, files: kit.files.map(f => f.name), prepare: ({alive = () => true, onGet = () => {}} = {}) => serial(() => fill({alive, onGet})), clear};
}

/* 자식 프로그램 하나를 띄워 끝까지 기다린다. alive()가 거짓이면 띄우지 않고, 도는 중이면 1초 안에 끄고 STT_CANCELLED(그보다 먼저 끝났어도 같다). 시간을 넘기면 끄고 {late:true} */
const childEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(SYSTEMROOT|WINDIR|TEMP|TMP)$/i.test(k)));
function runChild(launch, bin, args, {cwd, input, alive, timeoutMs, maxBytes, low = true}) {
  return new Promise((resolve, reject) => {
    if (!alive()) { reject(failed('STT_CANCELLED')); return; }
    let proc, done = false, size = 0;
    const out = [];
    const finish = (err, value) => {
      if (done) return;
      if (!err && !alive()) err = failed('STT_CANCELLED');
      done = true; clearTimeout(timer); clearInterval(watch);
      if (err || value.late) { try { proc?.kill(); } catch { /* 이미 끝났다 */ } }
      if (err) reject(err); else resolve(value);
    };
    const timer = setTimeout(() => finish(null, {late: true}), timeoutMs);
    const watch = setInterval(() => { if (!alive()) finish(failed('STT_CANCELLED')); }, WATCH_MS);
    try { proc = launch(bin, args, {shell: false, windowsHide: true, cwd, stdio: ['pipe', 'pipe', 'ignore'], env: childEnv()}); } catch { finish(null, {code: 0xC0000135}); return; }
    try { if (low && proc.pid) os.setPriority(proc.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* 낮추지 못해도 그대로 돈다 */ }
    proc.once('error', () => finish(null, {code: 0xC0000135})); // 파일이 없거나 백신이 막음: 뜨지 못한 것으로 본다
    proc.stdin.on('error', () => {});
    proc.stdout.on('data', d => { size += d.length; if (size > maxBytes) finish(failed('STT_FAILED')); else out.push(d); });
    proc.once('close', code => finish(null, {code, out: Buffer.concat(out)}));
    proc.stdin.end(input);
  });
}
/* 실행기가 이 PC에서 뜨지 못한 종료 꼴: 필요한 시스템 파일이 없음, 시작 실패, 64비트가 아님, CPU가 모르는 명령. 녹음 탓으로 적지 않는다 */
const CANNOT_START = new Set([0xC0000135, 0xC0000142, 0xC000007B, 0xC000001D]);

/* ffmpeg: {path, sha256}. topics(lines)는 받아쓴 글에서 주제만 뽑는 함수다(글은 이 함수 밖으로 나가지 않는다) */
function createTranscriber({kit, ffmpeg, topics, launch = spawn, timeoutMs = ONE_MS, check = createChecker(), supported = process.platform === 'win32' && process.arch === 'x64',
  threads = Math.min(os.availableParallelism(), Math.max(2, Math.min(4, Math.floor(os.availableParallelism() / 2))))}) {
  let brokenAt = 0; // 실행기가 뜨지 못한 때. 10분 동안은 다시 받거나 띄우지 않는다(백신이 지우면 점검마다 다시 받게 된다)
  const broken = () => { brokenAt = Date.now(); return failed('STT_SETUP'); };
  /* 받아쓸 수 있으면 true, 아니면 {why:'offline'|'space'|'setup'|'cancelled'} */
  async function ready({alive = () => true, onGet = () => {}} = {}) {
    if (!supported || Date.now() - brokenAt < BROKEN_MS) return {why: 'setup'};
    try {
      if (typeof ffmpeg?.path !== 'string' || !path.isAbsolute(ffmpeg.path) || !/^[a-f0-9]{64}$/.test(ffmpeg.sha256 || '') || !(await check(ffmpeg.path, {sha256: ffmpeg.sha256}, alive))) return {why: alive() ? 'setup' : 'cancelled'};
    } catch { return {why: alive() ? 'setup' : 'cancelled'}; }
    const why = await kit.prepare({alive, onGet});
    return why === 'ready' ? true : {why};
  }
  /* 저녁달은 사람이 달 앞에서 기다린다. 통화보다 갈래를 늘려 기다리는 시간을 줄인다(글은 같다) */
  const quick = Math.max(threads, Math.min(8, Math.floor(os.availableParallelism() / 2)));
  const recognize = (wav, {lanes = threads, ...how}) => {
    const [exe, vad, model] = kit.files;
    return runChild(launch, path.join(kit.dir, exe), ['-m', model, '-l', 'ko', '-t', String(lanes), '-bs', '3', '-bo', '3', '-mc', '0', '-ng', '-sns',
      '--vad', '-vm', vad, '-vsd', '2000', '-vp', '400', '-np', '-nt', '-otxt', '-f', '-'], {cwd: kit.dir, input: wav, maxBytes: MAX_TEXT, ...how});
  };
  const linesOf = got => got.out.toString('utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  /* 저녁달(solio-moon.cjs)에 대고 한 짧은 말. 본인이 방금 한 말이라 글을 그대로 돌려주고, 사람이 기다리므로 차례를 낮추지 않는다 */
  async function dictate(wav, {alive = () => true} = {}) {
    const got = await recognize(wav, {alive, timeoutMs: SPEAK_MS, low: false, lanes: quick});
    if (CANNOT_START.has(got.code)) throw broken();
    if (got.late || got.code !== 0) throw failed('STT_FAILED');
    return linesOf(got).join(' ');
  }
  async function transcribe(file, {alive = () => true} = {}) {
    // 녹음의 자리는 표준 입력의 목록으로 넘긴다. 작은따옴표는 닫고 다시 여는 꼴로 적는다
    const list = `ffconcat version 1.0\nfile '${('file:' + file.replace(/\\/g, '/')).replace(/'/g, "'\\''")}'\n`;
    const pcm = await runChild(launch, ffmpeg.path, ['-nostdin', '-hide_banner', '-v', 'quiet', '-f', 'concat', '-safe', '0', '-protocol_whitelist', 'file,pipe', '-i', 'pipe:0',
      '-vn', '-map_metadata', '-1', '-ac', '1', '-ar', String(RATE), '-t', String(MAX_SEC + 1), '-c:a', 'pcm_s16le', '-f', 'wav', 'pipe:1'],
    {cwd: path.dirname(ffmpeg.path), input: Buffer.from(list, 'utf8'), alive, timeoutMs: OPEN_MS, maxBytes: (MAX_SEC + 5) * RATE * 2});
    if (CANNOT_START.has(pcm.code)) throw broken();
    if (pcm.late || pcm.code !== 0 || pcm.out.length < 1000) throw failed('STT_OPEN');
    const at = pcm.out.subarray(0, 512).indexOf('data', 12); // 소리는 머리말의 data 칸 뒤부터다. 머리말까지 세면 딱 10분인 통화가 길이 밖이 된다
    if (at < 0) throw failed('STT_OPEN');
    const sec = (pcm.out.length - at - 8) / (RATE * 2);
    if (sec < MIN_SEC || sec > MAX_SEC) return {state: 'long'};
    const got = await recognize(pcm.out, {alive, timeoutMs});
    if (got.late) return {state: 'long'}; // 끝나지 않는 받아쓰기는 같은 파일로 다시 해도 같다. 길이 밖으로 적고 다시 하지 않는다
    if (CANNOT_START.has(got.code)) throw broken();
    if (got.code !== 0) throw failed('STT_FAILED');
    const asked = topics(linesOf(got));
    return asked ? {state: 'done', ...asked} : {state: 'empty'};
  }
  return {ready, transcribe, dictate, clear: kit.clear};
}

module.exports = {createKit, createTranscriber, KIT};
