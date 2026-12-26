'use strict';
// 통화 받아쓰기 파일 받기와 실행기(solio-call-stt.cjs, 2026-12-19 4판). 인터넷도 실제 실행기도 쓰지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const https = require('node:https');
const {Readable} = require('node:stream');
const {EventEmitter} = require('node:events');
const {createHash} = require('node:crypto');
const {createKit, createTranscriber, KIT} = require('../src/solio-call-stt.cjs');
const {askedTopics} = require('../src/solio-phone-calls.cjs');

const sha = b => createHash('sha256').update(b).digest('hex');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'solio-call-stt-'));
const BODY = {'run.exe': Buffer.from('실행기'.repeat(50)), 'vad.bin': Buffer.from('구간'.repeat(40)), 'model.bin': Buffer.from('모델'.repeat(900))};
const kitOf = (more = {}) => ({release: 'https://example.test/kit/', files: Object.entries(BODY).map(([name, b]) => ({name, bytes: b.length, sha256: sha(b)})), ...more});
/* 서버 흉내. answer(name, headers, 몇 번째)가 응답을 돌려준다. 기본은 이어 받기를 아는 서버 */
function server(answer = null) {
  const asked = [];
  const good = (name, headers = {}) => {
    const all = BODY[name], from = Number(/^bytes=(\d+)-$/.exec(headers.Range || '')?.[1] || 0);
    const body = (async function* () { for (let i = from; i < all.length; i += 1000) yield all.subarray(i, i + 1000); })();
    return headers.Range ? {status: 206, headers: {'content-range': `bytes ${from}-${all.length - 1}/${all.length}`}, body} : {status: 200, headers: {}, body};
  };
  const request = async (url, {headers = {}, signal}) => {
    const name = path.posix.basename(new URL(url).pathname);
    asked.push({url, name, range: headers.Range || '', signal});
    return (answer && await answer({name, headers, n: asked.length, url, good, signal})) || good(name, headers);
  };
  return {request, asked};
}
async function* cut(bytes, at) { yield bytes.subarray(0, at); throw Object.assign(new Error('끊김'), {code: 'ECONNRESET'}); }

test('받는 파일의 표에는 크기와 SHA-256이 모두 있고, 받는 곳은 공개 저장소의 릴리스 하나다', () => {
  assert.deepEqual(KIT.files.map(f => f.name), ['whisper-cli.exe', 'ggml-silero-v6.2.0.bin', 'ggml-small-q5_1.bin']);
  for (const f of KIT.files) { assert.ok(Number.isSafeInteger(f.bytes) && f.bytes > 100000, f.name); assert.match(f.sha256, /^[a-f0-9]{64}$/, f.name); }
  assert.match(KIT.release, /^https:\/\/github\.com\/unmet23-lab\/synk-policy\/releases\/download\/[\w.-]+\/$/);
  // 켜기 안내에 적은 크기와 실제로 받는 크기가 같은 말이어야 한다
  const mb = KIT.files.reduce((n, f) => n + f.bytes, 0) / 1e6;
  assert.ok(mb > 185 && mb < 205, String(mb));
});

test('처음 한 번 셋을 받아 대조한 뒤 제 이름으로 놓고, 다음부터는 받지 않는다. 받는 만큼 수가 오른다', async () => {
  const dir = path.join(temp(), 'kit'), s = server(), seen = [];
  const kit = createKit({dir, kit: kitOf(), tries: 1, request: s.request});
  assert.equal(await kit.prepare({onGet: p => seen.push(p)}), 'ready');
  assert.deepEqual(fs.readdirSync(dir).sort(), Object.keys(BODY).sort());
  for (const [name, b] of Object.entries(BODY)) assert.ok(fs.readFileSync(path.join(dir, name)).equals(b), name);
  assert.deepEqual(seen, [...seen].sort((a, b) => a - b));
  assert.ok(seen[0] === 0 && seen.at(-1) <= 99);
  assert.equal(await kit.prepare(), 'ready');
  assert.equal(s.asked.length, 3);
  assert.equal(await createKit({dir, kit: kitOf(), tries: 1, request: s.request}).prepare(), 'ready'); // 앱을 다시 열어도
  assert.equal(s.asked.length, 3);
});

test('받다가 끊기면 조각을 남기고 다음에 그 자리부터 이어 받는다. 이어 받지 못하는 서버면 처음부터 받는다', async () => {
  for (const resumes of [true, false]) {
    const dir = path.join(temp(), 'kit');
    const s = server(({name, headers, n}) => (name !== 'model.bin' ? null : n === 3 ? {status: 200, headers: {}, body: cut(BODY[name], 1700)}
      : headers.Range && !resumes ? {status: 200, headers: {}, body: [BODY[name]]} : null));
    const kit = createKit({dir, kit: kitOf(), tries: 1, request: s.request});
    assert.equal(await kit.prepare(), 'offline');
    assert.equal(fs.statSync(path.join(dir, 'model.bin.part')).size, 1700);
    assert.equal(await kit.prepare(), 'ready');
    assert.equal(s.asked.at(-1).range, 'bytes=1700-');
    assert.ok(fs.readFileSync(path.join(dir, 'model.bin')).equals(BODY['model.bin']), '이어 받기 ' + resumes);
    assert.deepEqual(fs.readdirSync(dir).filter(n => n.endsWith('.part')), []);
  }
});

test('한 번 부르는 동안에도 끊기면 그 자리부터 다시 받고, 나아가지 못하면 세 번에서 그만둔다. 서버가 잠깐 탈 나도 받은 조각은 남는다', async () => {
  const dir = path.join(temp(), 'kit');
  const s = server(({name, n, good, headers}) => (name !== 'model.bin' ? null : n === 3 ? {status: 200, headers: {}, body: cut(BODY[name], 900)} : n === 4 ? {status: 503, headers: {}, body: []} : good(name, headers)));
  assert.equal(await createKit({dir, kit: kitOf(), againMs: 1, request: s.request}).prepare(), 'ready');
  assert.deepEqual(s.asked.slice(2).map(a => a.range), ['', 'bytes=900-', 'bytes=900-']);
  const down = server(() => ({status: 503, headers: {}, body: []}));
  assert.equal(await createKit({dir: path.join(temp(), 'kit'), kit: kitOf(), againMs: 1, request: down.request}).prepare(), 'offline');
  assert.equal(down.asked.length, 3);
  // 쉬는 사이에 꺼지면 바로 놓는다
  let alive = true;
  const t = Date.now();
  const off = server(() => { setTimeout(() => { alive = false; }, 20); return {status: 503, headers: {}, body: []}; });
  assert.equal(await createKit({dir: path.join(temp(), 'kit'), kit: kitOf(), againMs: 60e3, request: off.request}).prepare({alive: () => alive}), 'cancelled');
  assert.ok(Date.now() - t < 10e3);
  assert.equal(off.asked.length, 1);
});

test('크기나 내용이 다른 파일은 제 이름으로 놓지 않고, 놓인 뒤에 바뀐 파일은 다시 받는다', async () => {
  for (const bad of [Buffer.alloc(BODY['run.exe'].length, 1), Buffer.concat([BODY['run.exe'], Buffer.from('더')])]) {
    const dir = path.join(temp(), 'kit');
    let once = true;
    const s = server(({name}) => { if (name === 'run.exe' && once) { once = false; return {status: 200, headers: {}, body: [bad]}; } return null; });
    const kit = createKit({dir, kit: kitOf(), tries: 1, request: s.request});
    assert.equal(await kit.prepare(), 'offline');
    assert.deepEqual(fs.readdirSync(dir), []);
    assert.equal(await kit.prepare(), 'ready');
    fs.writeFileSync(path.join(dir, 'run.exe'), Buffer.alloc(BODY['run.exe'].length, 2));
    assert.equal(await createKit({dir, kit: kitOf(), tries: 1, request: s.request}).prepare(), 'ready');
    assert.ok(fs.readFileSync(path.join(dir, 'run.exe')).equals(BODY['run.exe']));
  }
});

test('꺼지거나 계정이 바뀌면 받기를 멈추고 조각은 남긴다. 저장 공간과 없는 주소는 까닭을 나눠 알린다', async () => {
  const dir = path.join(temp(), 'kit');
  let alive = true;
  const s = server(({name}) => (name !== 'model.bin' ? null : {status: 200, headers: {}, body: (async function* () { yield BODY[name].subarray(0, 900); alive = false; yield BODY[name].subarray(900, 1800); })()}));
  assert.equal(await createKit({dir, kit: kitOf(), tries: 1, request: s.request}).prepare({alive: () => alive}), 'cancelled');
  assert.equal(fs.statSync(path.join(dir, 'model.bin.part')).size, 900);
  const full = server(() => ({status: 200, headers: {}, body: (async function* () { yield Buffer.from('a'); throw Object.assign(new Error('가득'), {code: 'ENOSPC'}); })()}));
  assert.equal(await createKit({dir: path.join(temp(), 'kit'), kit: kitOf(), tries: 1, request: full.request}).prepare(), 'space');
  const gone = server(() => ({status: 404, headers: {}, body: []}));
  assert.equal(await createKit({dir: path.join(temp(), 'kit'), kit: kitOf(), tries: 1, request: gone.request}).prepare(), 'offline');
  const file = path.join(temp(), 'kit');
  fs.writeFileSync(file, '폴더가 아니다');
  assert.equal(await createKit({dir: file, kit: kitOf(), tries: 1, request: s.request}).prepare(), 'setup');
});

test('읽기만 하는 폴더는 다른 판이 들어 있어도 지우거나 새로 받지 않는다', async () => {
  const dir = temp(), s = server(), ask = () => createKit({dir, kit: kitOf(), request: s.request, keep: true});
  fs.writeFileSync(path.join(dir, 'run.exe'), '다른 판');
  assert.equal(await ask().prepare(), 'setup');
  await ask().clear();
  assert.equal(fs.readFileSync(path.join(dir, 'run.exe'), 'utf8'), '다른 판');
  assert.deepEqual(fs.readdirSync(dir), ['run.exe']);
  for (const [name, b] of Object.entries(BODY)) fs.writeFileSync(path.join(dir, name), b);
  assert.equal(await ask().prepare(), 'ready');
  const none = path.join(dir, '없는 곳');
  assert.equal(await createKit({dir: none, kit: kitOf(), request: s.request, keep: true}).prepare(), 'setup');
  assert.equal(fs.existsSync(none), false);
  assert.equal(s.asked.length, 0);
});

test('받기 직전에 꺼지면 요청을 하나도 보내지 않고, 다른 주소로 넘어가기 전에 꺼지면 그 주소에 닿지 않는다', async () => {
  let alive = true;
  const s = server();
  // 있는 파일을 대조하는 사이에 꺼진다
  assert.equal(await createKit({dir: path.join(temp(), 'kit'), kit: kitOf(), request: s.request, check: async () => { alive = false; return false; }}).prepare({alive: () => alive}), 'cancelled');
  assert.equal(s.asked.length, 0);
  alive = true;
  const hop = server(() => { alive = false; return {status: 302, headers: {location: 'https://cdn.test/x'}, body: null}; });
  assert.equal(await createKit({dir: path.join(temp(), 'kit'), kit: kitOf(), request: hop.request}).prepare({alive: () => alive}), 'cancelled');
  assert.equal(hop.asked.length, 1);
});

test('응답 머리만 받고 몸통을 읽기 전에 끊겨도 앱을 흔들지 않고 받지 못함으로 끝낸다', async t => {
  let asked = 0;
  t.mock.method(https, 'get', (_url, _o, got) => {
    asked++;
    const res = Object.assign(new Readable({read() {}}), {statusCode: 200, headers: {}});
    setImmediate(() => { got(res); process.nextTick(() => res.destroy(Object.assign(new Error('끊김'), {code: 'ECONNRESET'}))); });
    return Object.assign(new EventEmitter(), {setTimeout() {}, destroy() {}});
  });
  assert.equal(await createKit({dir: path.join(temp(), 'kit'), kit: kitOf(), tries: 1}).prepare(), 'offline');
  assert.equal(asked, 1);
});

test('멈춘 서버도 꺼지면 1초 안에 놓는다', async () => {
  let alive = true;
  const s = server(({signal}) => new Promise((_r, reject) => { signal.addEventListener('abort', () => reject(Object.assign(new Error('abort'), {name: 'AbortError'}))); setTimeout(() => { alive = false; }, 30); }));
  const t = Date.now();
  assert.equal(await createKit({dir: path.join(temp(), 'kit'), kit: kitOf(), tries: 1, request: s.request}).prepare({alive: () => alive}), 'cancelled');
  assert.ok(Date.now() - t < 5000);
});

test('다른 주소로 넘기면 https일 때만 따라가고, 이어 받기 자리도 함께 넘긴다', async () => {
  const dir = path.join(temp(), 'kit');
  const s = server(({url, name}) => (url.startsWith('https://example.test/') ? {status: 302, headers: {location: 'https://cdn.test/x/' + name}, body: null} : null));
  fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'run.exe.part'), BODY['run.exe'].subarray(0, 10));
  assert.equal(await createKit({dir, kit: kitOf(), tries: 1, request: s.request}).prepare(), 'ready');
  assert.deepEqual(s.asked.slice(0, 2).map(a => [a.url.startsWith('https://cdn.test/'), a.range]), [[false, 'bytes=10-'], [true, 'bytes=10-']]);
  const plain = server(() => ({status: 302, headers: {location: 'http://cdn.test/x'}, body: null}));
  assert.equal(await createKit({dir: path.join(temp(), 'kit'), kit: kitOf(), tries: 1, request: plain.request}).prepare(), 'offline');
  assert.equal(plain.asked.length, 1);
  const loop = server(({url}) => ({status: 302, headers: {location: url}, body: null}));
  assert.equal(await createKit({dir: path.join(temp(), 'kit'), kit: kitOf(), tries: 1, request: loop.request}).prepare(), 'offline');
});

test('지우기는 이 폴더만 지우고, 바로 다시 켜면 처음부터 받는다', async () => {
  const root = temp(), dir = path.join(root, 'kit'), s = server();
  fs.writeFileSync(path.join(root, '남의것.txt'), 'x');
  const kit = createKit({dir, kit: kitOf(), tries: 1, request: s.request});
  await kit.prepare();
  const [, again] = await Promise.all([kit.clear(), kit.prepare()]);
  assert.equal(again, 'ready');
  assert.equal(s.asked.length, 6);
  await kit.clear();
  assert.deepEqual(fs.readdirSync(root), ['남의것.txt']);
});

/* ── 실행기 ── */
const FF = path.join(temp(), 'ffmpeg.exe');
fs.writeFileSync(FF, 'ffmpeg');
/* 동봉한 FFmpeg가 파이프로 내는 꼴: 만든 프로그램 이름 칸(LIST)이 든 머리말 78바이트 뒤에 소리 */
const HEAD = Buffer.alloc(78); HEAD.write('RIFF', 0); HEAD.write('WAVEfmt ', 8); HEAD.write('LIST', 36); HEAD.write('data', 70);
const wav = sec => Buffer.concat([HEAD, Buffer.alloc(Math.round(sec * 16000) * 2)]);
function child({code = 0, out = null, hang = false, refuse = false}) {
  const proc = new EventEmitter();
  proc.stdout = new EventEmitter(); proc.killed = false;
  proc.kill = () => { proc.killed = true; setImmediate(() => proc.emit('close', null)); };
  proc.stdin = {on() {}, end(b) {
    proc.input = b;
    setImmediate(() => { if (refuse) return proc.emit('error', new Error('ENOENT')); if (out) proc.stdout.emit('data', Buffer.from(out)); if (!hang) proc.emit('close', code); });
  }};
  return proc;
}
function maker({ff = {out: wav(20)}, run = {out: '네, 여보세요.\n주차는 어디에\n하나요?\n'}, prepare = async () => 'ready', ...more} = {}) {
  const seen = [], cleared = [];
  const launch = (bin, args, opts) => { const proc = child(bin === FF ? ff : run); seen.push({bin, args, opts, proc}); return proc; };
  const kit = {dir: 'C:\\앱\\받은 폴더', files: ['whisper-cli.exe', 'vad.bin', 'model.bin'], prepare, clear: async () => cleared.push(1)};
  return {seen, t: createTranscriber({kit, ffmpeg: {path: FF, sha256: sha('ffmpeg')}, topics: askedTopics, launch, supported: true, ...more})};
}
const FILE = "C:\\Users\\유호\\CrossDevice\\유호's 폰\\Recordings\\Call\\통화 녹음 010-1234-5678_261218_100000.m4a";

test('녹음의 자리는 두 프로그램의 명령줄 어디에도 없고, 푼 소리는 표준 입력으로, 모델은 파일 이름만 넘긴다', async () => {
  const {t, seen} = maker();
  assert.deepEqual(await t.transcribe(FILE), {state: 'done', topics: ['주차'], refused: false});
  assert.equal(seen.length, 2);
  for (const c of seen) { assert.ok(!c.args.some(a => /5678|CrossDevice/.test(a))); assert.equal(c.opts.shell, false); assert.ok(Object.keys(c.opts.env).every(k => /^(SYSTEMROOT|WINDIR|TEMP|TMP)$/i.test(k))); }
  assert.equal(seen[0].proc.input.toString('utf8'), "ffconcat version 1.0\nfile 'file:C:/Users/유호/CrossDevice/유호'\\''s 폰/Recordings/Call/통화 녹음 010-1234-5678_261218_100000.m4a'\n");
  assert.equal(seen[1].proc.input.length, wav(20).length);
  assert.equal(seen[1].opts.cwd, 'C:\\앱\\받은 폴더');
  assert.equal(seen[1].args[seen[1].args.indexOf('-m') + 1], 'model.bin');
  assert.equal(seen[1].args[seen[1].args.indexOf('-vm') + 1], 'vad.bin');
  assert.ok(seen[1].args.every(a => !/[^\x20-\x7e]/.test(a)), '실행기 인자에 한글이 없다');
});

test('길이 밖은 실행기를 띄우지 않고, 묻지 않은 통화는 빈 통화로, 실패는 까닭을 나눠 알린다', async () => {
  const go = async o => { const m = maker(o); return {got: await m.t.transcribe(FILE).catch(e => e.code), seen: m.seen}; };
  for (const sec of [10, 14.999, 600.5, 601]) { const r = await go({ff: {out: wav(sec)}}); assert.deepEqual(r.got, {state: 'long'}); assert.equal(r.seen.length, 1); }
  for (const sec of [15, 600]) assert.equal((await go({ff: {out: wav(sec)}})).got.state, 'done', String(sec)); // 딱 15초와 딱 10분은 받아쓴다
  assert.equal((await go({ff: {out: Buffer.alloc(800000)}})).got, 'STT_OPEN'); // 소리 칸이 없는 것
  assert.deepEqual((await go({run: {out: '네, 알겠습니다.\r\n감사합니다.\r\n'}})).got, {state: 'empty'});
  assert.deepEqual((await go({run: {out: ''}})).got, {state: 'empty'});
  assert.equal((await go({ff: {code: 1}})).got, 'STT_OPEN');
  assert.equal((await go({ff: {out: 'x'}})).got, 'STT_OPEN');
  assert.equal((await go({run: {code: 3}})).got, 'STT_FAILED');
  assert.equal((await go({run: {code: 0xC0000409}})).got, 'STT_FAILED'); // 이 녹음에서만 죽은 것일 수 있다
  const slow = await go({run: {hang: true}, timeoutMs: 30});
  assert.deepEqual(slow.got, {state: 'long'});
  assert.ok(slow.seen[1].proc.killed);
});

test('꺼지면 돌던 프로그램을 끄고 취소로 끝낸다. 먼저 끝난 프로그램이 있어도 다음 것을 띄우지 않는다', async () => {
  for (const where of [{ff: {hang: true}}, {run: {hang: true}}]) {
    let alive = true;
    const m = maker(where);
    setTimeout(() => { alive = false; }, 50);
    assert.equal(await m.t.transcribe(FILE, {alive: () => alive}).catch(e => e.code), 'STT_CANCELLED');
    assert.ok(m.seen.at(-1).proc.killed);
  }
  // 1초마다 보는 감시보다 먼저 끝난 경우: 잘 끝났든 실패로 끝났든 취소다
  for (const ff of [{out: wav(20)}, {code: 1}, {refuse: true}]) {
    const m = maker({ff});
    assert.equal(await m.t.transcribe(FILE, {alive: () => !m.seen.length}).catch(e => e.code), 'STT_CANCELLED');
    assert.equal(m.seen.length, 1);
  }
  const off = maker();
  assert.equal(await off.t.transcribe(FILE, {alive: () => false}).catch(e => e.code), 'STT_CANCELLED');
  assert.equal(off.seen.length, 0);
});

test('실행기가 이 PC에서 뜨지 못하면 설치 문제로 알리고, 한동안 다시 받거나 띄우지 않는다', async () => {
  for (const run of [{code: 0xC0000135}, {code: 0xC000001D}, {refuse: true}]) {
    let prepared = 0;
    const m = maker({run, prepare: async () => { prepared++; return 'ready'; }});
    assert.equal(await m.t.ready(), true);
    assert.equal(await m.t.transcribe(FILE).catch(e => e.code), 'STT_SETUP', JSON.stringify(run));
    assert.deepEqual(await m.t.ready(), {why: 'setup'});
    assert.equal(prepared, 1);
  }
});

test('준비 확인: 지원하지 않는 PC와 동봉한 FFmpeg가 다르면 받지 않고, 받기의 까닭은 그대로 넘긴다', async () => {
  let asked = 0;
  const prepare = async () => { asked++; return 'offline'; };
  assert.deepEqual(await maker({prepare, supported: false}).t.ready(), {why: 'setup'});
  for (const ffmpeg of [undefined, {path: FF, sha256: sha('다른 것')}, {path: FF}, {path: 'ffmpeg.exe', sha256: sha('ffmpeg')}, {path: FF + '.없음', sha256: sha('ffmpeg')}])
    assert.deepEqual(await maker({prepare, ffmpeg}).t.ready(), {why: 'setup'});
  assert.equal(asked, 0);
  assert.deepEqual(await maker({prepare}).t.ready(), {why: 'offline'});
});
test('저녁달에 대고 한 말: 통화의 길이와 물음 가리기를 거치지 않고 글을 그대로 주며, 소리는 표준 입력으로만 넘긴다', async () => {
  const {seen, t} = maker({run: {out: '오늘 딸기가 달았다.\n내일 세 시에 병원 가야 해.\n'}});
  assert.equal(await t.dictate(wav(3)), '오늘 딸기가 달았다. 내일 세 시에 병원 가야 해.');
  assert.equal(seen.length, 1, 'FFmpeg를 거치지 않는다');
  assert.ok(seen[0].bin.endsWith('whisper-cli.exe'));
  assert.equal(seen[0].args[seen[0].args.indexOf('-t') + 1], String(Math.max(Math.min(os.availableParallelism(), Math.max(2, Math.min(4, Math.floor(os.availableParallelism() / 2)))), Math.min(8, Math.floor(os.availableParallelism() / 2)))), '기다리는 사람을 위해 갈래를 늘린다');
  assert.equal(seen[0].args.at(-1), '-');
  assert.equal(seen[0].proc.input.length, wav(3).length);
  await assert.rejects(maker({run: {code: 1}}).t.dictate(wav(3)), {code: 'STT_FAILED'});
  await assert.rejects(maker({run: {hang: true}}).t.dictate(wav(3), {alive: () => false}), {code: 'STT_CANCELLED'});
});
