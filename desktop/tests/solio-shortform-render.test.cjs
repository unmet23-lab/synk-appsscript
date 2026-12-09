'use strict';
/* 가게 숏폼 합성기(solio-shortform-render.cjs) 단위 회귀: C2PA JUMBF 구조 판정 · loudnorm 해석 · 프로세스 트리 종료 · 핸들 닫기 재진입 · 판본 파일 복구 ·
   컷별 정수 프레임 합성 · 투명 마스코트 합성 · 엔드카드 글자 대비. FFmpeg가 있으면 실제 합성까지 본다 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {spawn, execFileSync, spawnSync} = require('node:child_process');
const R = require('../src/solio-shortform-render.cjs');
const P = require('../src/solio-shortform-planner.cjs');

const WIN = process.platform === 'win32';
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const which = name => { try { return execFileSync(WIN ? 'where' : 'which', [name], {encoding: 'utf8'}).split(/\r?\n/)[0].trim() || null; } catch { return null; } };
/* 번들 자리를 먼저, 없으면 PATH */
const bundled = name => { const p = path.join(__dirname, '..', 'build', 'shortform-ffmpeg', name + (WIN ? '.exe' : '')); return fs.existsSync(p) ? p : null; };
const FFMPEG = bundled('ffmpeg') || which('ffmpeg'), FFPROBE = bundled('ffprobe') || which('ffprobe');
const NEED = {skip: FFMPEG && FFPROBE ? false : 'FFmpeg가 없는 PC'};
const tmp = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-render-')); t.after(() => fs.rmSync(d, {recursive: true, force: true})); return d; };

/* ── C2PA 픽스처: ISO/IEC 19566-5 JUMBF 상자 계층 + CBOR ── */
const box = (type, ...bodies) => { const body = Buffer.concat(bodies); const h = Buffer.alloc(8); h.writeUInt32BE(8 + body.length); h.write(type, 4, 'latin1'); return Buffer.concat([h, body]); };
const TAIL = Buffer.from('00110010800000aa00389b71', 'hex');
const jumd = (t4, label) => box('jumd', Buffer.from(t4, 'latin1'), TAIL, Buffer.from([0x03]), Buffer.from(label + '\0', 'utf8'));
const jumb = (t4, label, ...kids) => box('jumb', jumd(t4, label), ...kids);
function cbor(v) {
  const head = (mt, n) => {
    if (n < 24) return Buffer.from([(mt << 5) | n]);
    if (n < 256) return Buffer.from([(mt << 5) | 24, n]);
    if (n < 65536) { const b = Buffer.alloc(3); b[0] = (mt << 5) | 25; b.writeUInt16BE(n, 1); return b; }
    const b = Buffer.alloc(5); b[0] = (mt << 5) | 26; b.writeUInt32BE(n, 1); return b;
  };
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') { const b = Buffer.from(v, 'utf8'); return Buffer.concat([head(3, b.length), b]); }
  if (Array.isArray(v)) return Buffer.concat([head(4, v.length), ...v.map(cbor)]);
  if (Number.isInteger(v) && v >= 0) return head(0, v);
  const keys = Object.keys(v);
  return Buffer.concat([head(5, keys.length), ...keys.flatMap(k => [cbor(k), cbor(v[k])])]);
}
const mp4Like = () => Buffer.concat([box('ftyp', Buffer.from('isom0000')), box('moov', Buffer.alloc(16)), box('mdat', Buffer.alloc(64, 7))]);
/* MP4 꼴 버퍼 끝에 C2PA uuid 상자를 붙인다. hashOk면 uuid 상자를 뺀 바이트의 32바이트 SHA-256을 c2pa.hash.bmff CBOR byte string(0x58 0x20)으로 넣는다 */
function withC2pa(mp4, {hashOk = true, aiClaim = true, hashField = 'hash', actionsLabel = 'c2pa.actions', truncate = false} = {}) {
  const digest = hashOk ? crypto.createHash('sha256').update(mp4).digest() : Buffer.alloc(32, 0xff);
  const source = 'http://cv.iptc.org/newscodes/digitalsourcetype/' + (aiClaim ? 'trainedAlgorithmicMedia' : 'digitalCapture');
  const assertions = jumb('c2as', 'c2pa.assertions',
    jumb('cbor', 'c2pa.hash.bmff.v2', box('cbor', cbor({exclusions: [{xpath: '/uuid'}], alg: 'sha256', [hashField]: digest, name: 'jumbf manifest'}))),
    jumb('cbor', actionsLabel, box('cbor', cbor({actions: [{action: 'c2pa.created', digitalSourceType: source}]}))));
  let store = jumb('c2pa', 'c2pa', jumb('c2ma', 'urn:uuid:00000000-0000-4000-8000-000000000000', assertions));
  if (truncate) store = store.subarray(0, store.length - 3);
  const body = Buffer.concat([Buffer.from(R.C2PA_UUID, 'hex'), Buffer.from([0, 0, 0, 0]), Buffer.from('manifest\0', 'latin1'), Buffer.alloc(8), store]);
  return Buffer.concat([mp4, box('uuid', body)]);
}
const rawUuid = (mp4, text) => Buffer.concat([mp4, box('uuid', Buffer.from(R.C2PA_UUID, 'hex'), Buffer.from(text, 'latin1'))]);

test('inspectC2pa: 구조화된 JUMBF(c2pa → c2ma → c2as) + CBOR 32바이트 해시 + c2pa.actions trainedAlgorithmicMedia일 때만 validAiClaim (GC9 · CC10 · C12)', () => {
  const mp4 = mp4Like();
  assert.deepEqual(R.inspectC2pa(mp4), {c2paPresent: false, validAiClaim: false});
  assert.deepEqual(R.inspectC2pa(withC2pa(mp4)), {c2paPresent: true, validAiClaim: true}, '양성');
  assert.deepEqual(R.inspectC2pa(withC2pa(mp4, {aiClaim: false})), {c2paPresent: true, validAiClaim: false}, 'AI 주장 없음');
  assert.deepEqual(R.inspectC2pa(withC2pa(mp4, {hashOk: false})), {c2paPresent: true, validAiClaim: false}, '해시 결합 불일치');
  assert.deepEqual(R.inspectC2pa(withC2pa(mp4, {truncate: true})), {c2paPresent: true, validAiClaim: false}, '상자 길이 헤더 불일치');
  assert.deepEqual(R.inspectC2pa(withC2pa(mp4, {actionsLabel: 'c2pa.ingredient'})), {c2paPresent: true, validAiClaim: false}, 'actions 상자 없음');
  // 평문 스푸핑: 상자 헤더 없이 낱말만 늘어놓은 몸
  const hex = sha(mp4);
  const spoof = rawUuid(mp4, `jumbjumdc2pa manifest c2pa.hash.bmff hash ${hex} digitalSourceType trainedAlgorithmicMedia`);
  assert.deepEqual(R.inspectC2pa(spoof), {c2paPresent: true, validAiClaim: false}, '평문 스푸핑 거절');
  // 해시 자리에 32바이트 대신 64자 hex 글자만 적고, 상자 경계 밖에 같은 hex를 덧붙인 가짜
  const fakeHash = withC2pa(mp4, {hashField: 'hashHex'});
  const withTail = Buffer.concat([fakeHash.subarray(0, fakeHash.length), Buffer.from(hex, 'latin1')]);
  assert.equal(R.inspectC2pa(fakeHash).validAiClaim, false, 'hash 필드 없음');
  assert.equal(R.inspectC2pa(withTail).validAiClaim, false, '상자 밖 hex');
  // jumd 이름표에만 trainedAlgorithmicMedia를 적은 경우
  const labelOnly = withC2pa(mp4, {aiClaim: false, actionsLabel: 'c2pa.actions.trainedAlgorithmicMedia'});
  assert.equal(R.inspectC2pa(labelOnly).validAiClaim, false, '구조 밖 문자열은 주장이 아니다');
  // 판정은 disclosureOf까지 이어진다
  const ai = [{kind: 'store_photo', declaration: {aiGenerated: 'yes', realistic: 'no', assetStyle: 'stylized_character', containsHumanFace: false}}];
  const buf = withC2pa(mp4);
  const d = R.disclosureOf({usedAssets: ai, aiCopyAdopted: false, c2pa: R.inspectC2pa(buf), ack: null, mp4Sha256: sha(buf)});
  assert.deepEqual([d.tiktok.validAiClaim, d.tiktok.manualToggleState, d.c2paAiLabelCompliant], [true, 'not_needed', true]);
});

test('cborDecode: 길이 미정 · 잘린 입력 · 남는 바이트는 거절한다', () => {
  assert.deepEqual(R.cborDecode(cbor([1, 'a'])), [1, 'a']);
  assert.throws(() => R.cborDecode(Buffer.from([0x5f, 0x41, 0x00, 0xff])));
  assert.throws(() => R.cborDecode(Buffer.from([0x58, 0x20, 1, 2])));
  assert.throws(() => R.cborDecode(Buffer.concat([cbor(1), Buffer.from([0])])));
});

test('parseLoudnorm: 마지막 input_i 블록 · ID3 중괄호 · ±inf · 범위 밖은 1패스 폴백 (GC10 · CC7 · C13)', () => {
  const block = o => JSON.stringify(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])), null, 1);
  const first = block({input_i: -30, input_tp: -5, input_lra: 3, input_thresh: -40, target_offset: 0.2});
  const last = block({input_i: -20.5, input_tp: -2.1, input_lra: 4.4, input_thresh: -31, target_offset: 0.4});
  const stderr = `title : {weird} id3 {"input_i": "junk"\n[Parsed_loudnorm_0] ${first}\nmore\n[Parsed_loudnorm_0] ${last}\n`;
  assert.deepEqual(R.parseLoudnorm(stderr), {input_i: -20.5, input_tp: -2.1, input_lra: 4.4, input_thresh: -31, target_offset: 0.4});
  const inf = R.parseLoudnorm(block({input_i: '-inf', input_tp: 'inf', input_lra: '+inf', input_thresh: '-inf', target_offset: 'inf'}));
  assert.deepEqual(inf, {input_i: -Infinity, input_tp: Infinity, input_lra: Infinity, input_thresh: -Infinity, target_offset: Infinity});
  assert.equal(R.parseLoudnorm('no json'), null);
  const good = R.parseLoudnorm(last);
  assert.equal(R.loudnormTwoPassOk(good), true);
  assert.match(R.loudnormFilter(good), /measured_I=-20\.5:.*linear=true$/);
  for (const bad of [{...good, input_i: 3}, {...good, input_i: -120}, {...good, input_tp: Infinity}, {...good, input_lra: NaN}, null]) {
    assert.equal(R.loudnormTwoPassOk(bad), false);
    assert.equal(R.loudnormFilter(bad), 'loudnorm=I=-14.5:TP=-1.5:LRA=11', '안전한 1패스');
  }
});

test('killProcessTree: 트리를 끝내고 실제 close까지 기다리며, taskkill이 안 되면 SIGKILL로 물러선다 (GC23)', async () => {
  const start = () => spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {stdio: ['ignore', 'pipe', 'pipe']});
  const a = start();
  await new Promise(r => a.once('spawn', r));
  let closed = false;
  a.once('close', () => { closed = true; });
  await R.killProcessTree(a, {killTimeoutMs: 10000});
  assert.equal(closed, true, 'close 뒤에 돌아온다');
  const b = start();
  await new Promise(r => b.once('spawn', r));
  const t0 = Date.now();
  await R.killProcessTree(b, {systemRoot: path.join(os.tmpdir(), 'no-such-windows-root'), killTimeoutMs: 10000});
  assert.ok(b.exitCode !== null || b.signalCode !== null, 'SIGKILL 폴백으로 끝났다');
  assert.ok(Date.now() - t0 < 9000, '타임아웃까지 기다리지 않는다');
  await R.killProcessTree(b); // 이미 끝난 자식은 바로 돌아온다
});

test('handleCloser: 두 번째 closeAll은 진행 중인 닫기가 모두 끝난 뒤에야 돌아온다 (C9 · GC21)', async () => {
  const closed = [];
  const lock = {close: h => new Promise(r => setTimeout(() => { closed.push(h); r(); }, 30))};
  const {handles, closeAll} = R.handleCloser(lock);
  handles.push(1, 2, 3);
  const first = closeAll();
  await closeAll();
  assert.deepEqual(closed, [3, 2, 1], '두 번째 호출이 돌아올 때 모든 핸들이 닫혀 있다');
  await first;
  handles.push(4);
  await closeAll();
  assert.deepEqual(closed, [3, 2, 1, 4]);
});

test('recoverRunFiles: 교체 도중 멈춘 .next · .prev를 원장 해시로 되살리고 남은 대기 파일을 치운다 (GC6 · GC7 · CC5)', async t => {
  const dir = tmp(t);
  const w = (n, s) => fs.writeFileSync(path.join(dir, n), s);
  const run = {status: 'completed', mp4Sha256: sha('NEW-MP4'), manifestSha256: sha('NEW-MAN')};
  // ① 교체 뒤 원장 확정 전 멈춤(원장은 옛 판본): 본 이름은 새 것, .prev가 옛 것
  w('output.mp4', 'NEW-MP4'); w('output.mp4.prev', 'OLD-MP4'); w('shortform-manifest.json', 'NEW-MAN'); w('shortform-manifest.json.prev', 'OLD-MAN');
  w('preview-strip.jpg', 'NEW-PV'); w('preview-strip.jpg.prev', 'OLD-PV');
  const old = {status: 'completed', mp4Sha256: sha('OLD-MP4'), manifestSha256: sha('OLD-MAN')};
  assert.equal(await R.recoverRunFiles(dir, old), true);
  assert.deepEqual(['output.mp4', 'shortform-manifest.json', 'preview-strip.jpg'].map(n => fs.readFileSync(path.join(dir, n), 'utf8')), ['OLD-MP4', 'OLD-MAN', 'OLD-PV']);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['output.mp4', 'preview-strip.jpg', 'shortform-manifest.json']);
  // ② 원장 확정 뒤 승격 전 멈춤: .next가 원장 해시와 같다
  fs.unlinkSync(path.join(dir, 'output.mp4'));
  w('output.next.mp4', 'NEW-MP4'); w('shortform-manifest.next.json', 'NEW-MAN'); w('preview-strip.next.jpg', 'NEW-PV');
  assert.equal(await R.recoverRunFiles(dir, run), true);
  assert.deepEqual(['output.mp4', 'shortform-manifest.json', 'preview-strip.jpg'].map(n => fs.readFileSync(path.join(dir, n), 'utf8')), ['NEW-MP4', 'NEW-MAN', 'NEW-PV']);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['output.mp4', 'preview-strip.jpg', 'shortform-manifest.json']);
  // ③ 이미 맞으면 바꾸지 않는다 · 완료 아닌 실행은 건드리지 않는다
  assert.equal(await R.recoverRunFiles(dir, run), false);
  assert.equal(await R.recoverRunFiles(dir, {...run, status: 'rendering'}), false);
  // ④ 맞는 후보가 없으면 대기 파일을 지우지 않는다
  w('shortform-manifest.next.json', 'OTHER');
  assert.equal(await R.recoverRunFiles(dir, {...run, manifestSha256: sha('MISSING')}), false);
  assert.ok(fs.existsSync(path.join(dir, 'shortform-manifest.next.json')));
});

test('cutConcatArgs: 컷마다 1회 디코드 + loop=loop=<frames-1>:size=1:start=0 정수 프레임, 모든 -i 바로 앞 -protocol_whitelist file (GC11 · CC6)', () => {
  const cuts = [87, 87, 90, 90, 96].map((frames, index) => ({index, frames}));
  const {args, graph, audioIndex} = R.cutConcatArgs(cuts);
  assert.equal(audioIndex, 5);
  assert.deepEqual([...graph.matchAll(/loop=loop=(\d+):size=1:start=0/g)].map(m => Number(m[1]) + 1), [87, 87, 90, 90, 96]);
  assert.match(graph, /concat=n=5:v=1:a=0,settb=1\/30,setpts=N\[cat\]$/);
  const iAt = args.flatMap((a, i) => (a === '-i' ? [i] : []));
  assert.equal(iAt.length, 5);
  for (const i of iAt) assert.deepEqual(args.slice(i - 2, i), ['-protocol_whitelist', 'file']);
  assert.throws(() => R.cutConcatArgs([{index: 0, frames: 1.5}]), e => e.code === 'SHORTFORM_PLAN_INVALID');
});

test('엔드카드 글자 대비는 primary 명도로 정한다: 밝은 바탕은 어두운 글자, 어두운 바탕은 흰 글자 (GC18 · CC2 · C2)', () => {
  assert.equal(R.inkOn('#FFFFFF'), '0x111111');
  assert.equal(R.inkOn('#F5E663'), '0x111111');
  assert.equal(R.inkOn('#101820'), '0xFFFFFF');
  assert.equal(R.inkOn('#3A2BD9'), '0xFFFFFF');
});

/* ── FFmpeg 실합성 ── */
function ffOf() {
  const spawned = [];
  const real = R.createFfmpeg({ffmpegPath: FFMPEG, ffprobePath: FFPROBE, pins: {ffmpeg: sha(fs.readFileSync(FFMPEG)), ffprobe: sha(fs.readFileSync(FFPROBE))}, licenses: ['GPL', 'LGPL'],
    onRun: (file, args) => spawned.push({file, args})});
  const calls = [];
  return {calls, spawned, ff: {...real, ffmpeg: async (args, o) => { const t0 = Date.now(); calls.push(args); try { return await real.ffmpeg(args, o); } finally { if (process.env.SF_TIME) console.log(Date.now() - t0, args.slice(-1)[0]); } }}};
}
const lavfi = (out, src) => execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', src, '-frames:v', '1', '-y', out]);
test('composeVideo 실합성: 컷별 정확한 정수 프레임 [87,87,90,90,96] · 투명 마스코트는 secondary 바탕(검정 아님) · 컷별 스티커 · 모든 -i 앞 화이트리스트 (GC11 · GC17 · C1 · C6 · CC6)', NEED, async t => {
  const dir = tmp(t);
  const work = path.join(dir, 'work'); fs.mkdirSync(work);
  const mk = (name, src) => { const p = path.join(dir, name); lavfi(p, src); return {path: p, sha256: sha(fs.readFileSync(p)), ext: path.extname(name).slice(1)}; };
  const assets = {
    red: mk('red.png', 'color=c=red:s=1080x1920'), green: mk('green.png', 'color=c=0x00FF00:s=1080x1920'), blue: mk('blue.png', 'color=c=blue:s=1080x1920'),
    mascot: mk('mascot.png', 'color=c=black@0.0:s=600x600,format=rgba,drawbox=x=200:y=200:w=200:h=200:color=0xFF00FF@1:t=fill:replace=1'),
    st1: mk('st1.png', 'color=c=cyan:s=100x100'), st2: mk('st2.png', 'color=c=orange:s=100x100'),
  };
  const cap = {lines: ['한 줄 자막'], fontSize: 54, box: {y: 1500}};
  const plan = {brand: {primary: '#FFFFFF', secondary: '#FFFF00'}, accent: '#FF8800', cuts: [
    {index: 0, kind: 'hook', primaryVisualId: 'red', visualKind: 'store_photo', sticker: 'st1', frames: 87, caption: cap},
    {index: 1, kind: 'body', primaryVisualId: 'green', visualKind: 'store_photo', sticker: 'st2', frames: 87, caption: cap},
    {index: 2, kind: 'body', primaryVisualId: 'mascot', visualKind: 'mascot', sticker: null, frames: 90, caption: cap},
    {index: 3, kind: 'body', primaryVisualId: 'blue', visualKind: 'store_photo', sticker: null, frames: 90, caption: cap},
    {index: 4, kind: 'endcard', primaryVisualId: null, sticker: null, frames: 96, caption: cap, title: {lines: ['가게'], fontSize: 76, box: {y: 700}}},
  ]};
  const {ff, calls, spawned} = ffOf();
  const out = await R.composeVideo(ff, {workDir: work, plan, assetFile: id => assets[id], bgm: null, deadline: Date.now() + 300000});
  assert.equal(out.audioMode, 'silent');
  assert.ok(Math.abs(out.probe.duration - 15) < 0.1);
  const real = spawned.filter(x => x.file === FFMPEG && x.args.includes('-i'));
  assert.ok(real.length > 10, '실제 실행 인자를 봤다');
  for (const {args} of real) {
    assert.equal(args[0], '-nostdin', args.join(' '));
    args.forEach((a, i) => { if (a === '-i') assert.deepEqual(args.slice(i - 2, i), ['-protocol_whitelist', 'file'], args.join(' ')); });
  }
  for (const args of calls) args.forEach((a, i) => { if (a === '-i') assert.deepEqual(args.slice(i - 2, i), ['-protocol_whitelist', 'file'], args.join(' ')); });
  assert.ok(fs.existsSync(path.join(work, 'sticker_0.png')) && fs.existsSync(path.join(work, 'sticker_1.png')), '고유 스티커마다 파일');
  const frameGraphs = calls.filter(a => a.includes('frame_0.png') || a.includes('frame_1.png')).map(a => a.join(' '));
  assert.ok(frameGraphs.some(s => s.includes('sticker_0.png') && s.includes('frame_0.png')) && frameGraphs.some(s => s.includes('sticker_1.png') && s.includes('frame_1.png')), '컷마다 자기 스티커');
  // 컷 경계: 왼쪽 위 화소 색이 바뀌는 프레임 수
  const raw = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', path.join(work, 'output.mp4'), '-vf', 'crop=8:8:20:20,scale=1:1,format=rgb24', '-f', 'rawvideo', '-'], {maxBuffer: 1 << 24}).stdout;
  assert.equal(raw.length, 450 * 3);
  const names = {red: [255, 0, 0], green: [0, 255, 0], yellow: [255, 255, 0], blue: [0, 0, 255], white: [255, 255, 255]};
  const near = (r, g, b) => Object.entries(names).sort(([, x], [, y]) => ((x[0] - r) ** 2 + (x[1] - g) ** 2 + (x[2] - b) ** 2) - ((y[0] - r) ** 2 + (y[1] - g) ** 2 + (y[2] - b) ** 2))[0][0];
  const runs = [];
  for (let i = 0; i < 450; i++) { const c = near(raw[i * 3], raw[i * 3 + 1], raw[i * 3 + 2]); if (runs.length && runs[runs.length - 1][0] === c) runs[runs.length - 1][1] += 1; else runs.push([c, 1]); }
  assert.deepEqual(runs, [['red', 87], ['green', 87], ['yellow', 90], ['blue', 90], ['white', 96]]);
  // 투명 마스코트: 투명한 자리는 secondary(노랑), 불투명한 가운데는 자홍
  const px = (x, y) => spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', path.join(work, 'frame_2.png'), '-vf', `crop=4:4:${x}:${y},scale=1:1,format=rgb24`, '-f', 'rawvideo', '-'], {maxBuffer: 1 << 20}).stdout;
  const transparentSpot = [...px(150, 450)], opaqueSpot = [...px(540, 840)];
  assert.ok(transparentSpot[0] > 200 && transparentSpot[1] > 200 && transparentSpot[2] < 60, '투명 자리 노랑 ' + transparentSpot);
  assert.ok(opaqueSpot[0] > 200 && opaqueSpot[1] < 60 && opaqueSpot[2] > 200, '마스코트 자홍 ' + opaqueSpot);
});

/* ── 2차 검수 회귀(GC1~GC14) ── */
const {EventEmitter} = require('node:events');
const S = require('../src/solio-shortform-store.cjs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const failOf = code => Object.assign(new Error(code), {code});
const HASH0 = 'a1b2c3d4e5f60718', STORE0 = '0123456789abcdef';
const BRAND0 = {brandName: '콩카페', primary: '#FF6600', secondary: '#222222'};
const FACTS0 = {menuName: '딸기 라떼', price: '5,500원', feature: '창가 자리'};
const DECL = {aiGenerated: 'yes', realistic: 'no', assetStyle: 'stylized_character', containsHumanFace: false};
const FAKE_PROBE = () => JSON.stringify({streams: [{codec_type: 'video', codec_name: 'h264', width: 1080, height: 1920, pix_fmt: 'yuv420p', r_frame_rate: '30/1', nb_read_frames: P.TOTAL_FRAMES,
  color_primaries: 'bt709', color_transfer: 'bt709', color_space: 'bt709'}, {codec_type: 'audio', codec_name: 'aac'}], format: {duration: '15.000000'}});
/* 실제 FFmpeg 없이 composeVideo · renderInto 흐름을 돌리는 가짜. onCall이 값을 돌려주면 그 값을 결과로 쓴다 */
function fakeFf({onCall = async () => null} = {}) {
  const calls = [];
  let n = 0;
  return {calls, encoder: async () => 'libx264', killScope: async () => {},
    ffprobe: async (args, o) => { calls.push({tool: 'ffprobe', args, o}); return {stdout: FAKE_PROBE(), stderr: ''}; },
    ffmpeg: async (args, o = {}) => {
      if (o.signal?.aborted) throw failOf(o.signal.reason?.code || 'SHORTFORM_CANCELLED');
      const out = args[args.length - 1];
      calls.push({tool: 'ffmpeg', args, o, out});
      const r = await onCall({args, o, out});
      if (r) return r;
      if (out !== '-') fs.writeFileSync(path.join(o.cwd, out), out === 'output.mp4' ? mp4Like() : Buffer.from('img:' + out + ':' + (++n)));
      return {stdout: '', stderr: ''};
    }};
}
/* 실제 파일 시스템으로 흉내 낸 winlock(FILE_CREATE = 'wx') */
function fsLock({onCreate = null, onClose = null, writeFail = null} = {}) {
  const created = [], fds = new Set();
  return {supported: true, created,
    openParent: async dir => ({ok: true, handle: {dir}, finalPath: fs.realpathSync(dir), reparse: false}),
    createRelative: async (p, leaf) => {
      let fd;
      try { fd = fs.openSync(path.join(p.dir, leaf), 'wx'); } catch (e) { return {ok: false, code: e.code === 'EEXIST' ? 'EEXIST' : 'EIO'}; }
      fds.add(fd); created.push(leaf);
      if (onCreate) await onCreate(leaf);
      return {ok: true, handle: {fd, file: path.join(p.dir, leaf)}};
    },
    fstat: async hd => { const st = fs.fstatSync(hd.fd, {bigint: true}); return {ok: true, dev: String(st.dev), ino: String(st.ino), size: Number(st.size)}; },
    writeFromFileAndSync: async (hd, src) => { if (writeFail) return {ok: false, code: writeFail}; fs.writeSync(hd.fd, fs.readFileSync(src)); fs.fsyncSync(hd.fd); return {ok: true}; },
    writeBytesAndSync: async (hd, b) => { fs.writeSync(hd.fd, b); fs.fsyncSync(hd.fd); return {ok: true}; },
    readSha256AndSize: async hd => { const b = fs.readFileSync(hd.file); return {ok: true, sha256: sha(b), size: b.length}; },
    close: async hd => { if (hd && typeof hd.fd === 'number' && fds.has(hd.fd)) { fds.delete(hd.fd); fs.closeSync(hd.fd); } if (onClose) await onClose(hd); return {ok: true}; }};
}
/* 실제 저장소(임시 userData) + 가짜 FFmpeg로 createRenderOps 한 벌 */
async function opsHarness(t, {ff = fakeFf(), winlock = null, dialog = null, hooks = {}, renderMs = null, onProgress = () => {}, wrapStore = null} = {}) {
  const userData = tmp(t);
  const real = S.createShortformStore({userData});
  const store = wrapStore ? wrapStore(real) : real;
  const assets = [];
  for (const [kind, ext, body] of [['mascot', 'png', 'M'], ['store_photo', 'jpg', 'P']]) {
    const assetId = S.newId();
    const dir = await real.ensureDir(real.storeSegs(HASH0, STORE0, S.KIND_DIR[kind]));
    const bytes = Buffer.from(body + assetId);
    fs.writeFileSync(path.join(dir, assetId + '.' + ext), bytes);
    assets.push({assetId, kind, ext, sha256: sha(bytes), declaration: {...DECL}});
  }
  const plan = P.buildPlan({preset: 'sf-cafe-15s', brief: '겨울 신메뉴 소식', facts: FACTS0, brand: P.brandFromManual(BRAND0), assets});
  const runId = S.newId();
  const idx = real.emptyIndex();
  idx.assets = assets;
  idx.runs.push({runId, status: 'planned', version: 0, preset: 'sf-cafe-15s', plan, storyboardKey: plan.storyboardKey, createdAt: Date.now(), planStartedAt: Date.now(),
    totalCents: P.addCost(0, P.ADAPTERS['local-ffmpeg'].cents), adapter: 'local-ffmpeg', bgmAssetId: null, zeroEdit: true, editCount: 0, humanEditSec: 0});
  await real.writeIndex(HASH0, STORE0, idx);
  const ops = R.createRenderOps({store, ff, winlock, dialog, hooks, onProgress, ...(renderMs ? {renderMs} : {})});
  const ctx = {hash: HASH0, storeId: STORE0, tok: real.startWipeEpoch(HASH0, STORE0), alive: () => true};
  const runDir = () => path.join(userData, ...real.runSegs(HASH0, STORE0, runId));
  const row = async () => (await real.readIndex(HASH0, STORE0)).runs.find(r => r.runId === runId);
  return {real, store, ops, ctx, runId, runDir, row, userData};
}

test('cancel: FFmpeg 종료 · 임시 폴더 삭제 · busy 해제까지 기다린 뒤 답하고, 합성 중인 실행은 lockedRunsOf에 든다 (GC1 · CC4 · C1 · GC7)', async t => {
  let reached, killed = false;
  const atEncode = new Promise(r => { reached = r; });
  const ff = fakeFf({onCall: async ({out, o}) => {
    if (out !== 'output.mp4') return null;
    reached();
    await new Promise(r => o.signal.addEventListener('abort', r, {once: true}));
    await sleep(150); // 프로세스 트리를 끝내는 데 걸리는 시간
    killed = true;
    throw failOf(o.signal.reason?.code || 'SHORTFORM_CANCELLED');
  }});
  const h = await opsHarness(t, {ff});
  const rendering = h.ops.render(h.ctx, {runId: h.runId});
  rendering.catch(() => {});
  await atEncode;
  assert.ok(h.ops.lockedRunsOf(h.ctx).has(h.runId), '합성 중인 실행은 정리 대상에서 빠진다');
  const works = () => fs.readdirSync(h.runDir()).filter(n => n.startsWith('work-'));
  assert.equal(works().length, 1);
  const r = await h.ops.cancel(h.ctx, {runId: h.runId});
  assert.equal(killed, true, 'FFmpeg가 끝난 뒤에야 답한다');
  assert.deepEqual(works(), [], '임시 폴더를 지운 뒤에야 답한다');
  assert.equal(h.ops.isBusy(), false);
  assert.equal(h.ops.controllers.size, 0);
  assert.equal(h.ops.lockedRunsOf(h.ctx).has(h.runId), false);
  assert.deepEqual(r, {ok: true, runId: h.runId, status: 'cancelled', cancelled: true});
  await assert.rejects(rendering, e => e.code === 'SHORTFORM_CANCELLED');
  assert.equal((await h.row()).status, 'cancelled');
});

test('cancel: 중단 신호보다 먼저 새 판본이 원장에 확정됐으면 정리를 기다린 뒤 SHORTFORM_NOT_CANCELLABLE (GC1 · C1)', async t => {
  let h = null, late = null;
  h = await opsHarness(t, {onProgress: p => { if (p.status === 'completed' && !late) { late = h.ops.cancel(h.ctx, {runId: h.runId}); late.catch(() => {}); } }});
  const r = await h.ops.render(h.ctx, {runId: h.runId});
  assert.equal(r.ok, true);
  await assert.rejects(late, e => e.code === 'SHORTFORM_NOT_CANCELLABLE');
  const row = await h.row();
  assert.deepEqual([row.status, row.version], ['completed', 1]);
  assert.equal(h.ops.isBusy(), false);
  assert.deepEqual(fs.readdirSync(h.runDir()).filter(n => n.startsWith('work-')), []);
});

test('confirmPlatformAiDisclosure: 같은 MP4로 다시 확인하면(같은 판본 · 응답을 놓친 옛 판본) 판본 · 매니페스트를 그대로 둔다 + 미리보기 해시 기록 (GC9 · CC3 · GC8)', async t => {
  const h = await opsHarness(t);
  const r = await h.ops.render(h.ctx, {runId: h.runId});
  assert.equal(r.manifest.tiktok.manualToggleState, 'required');
  const row0 = await h.row();
  assert.equal(row0.previewSha256, sha(fs.readFileSync(path.join(h.runDir(), 'preview-strip.jpg'))), '확정 때 미리보기 해시를 원장에 남긴다');
  const mp4Sha256 = r.manifest.mp4Sha256;
  const c1 = await h.ops.confirmPlatformAiDisclosure(h.ctx, {runId: h.runId, version: 1, mp4Sha256});
  assert.equal(c1.version, 2);
  assert.equal(c1.manifest.tiktok.manualToggleState, 'confirmed');
  const row1 = await h.row();
  const man1 = fs.readFileSync(path.join(h.runDir(), 'shortform-manifest.json'));
  for (const version of [2, 1]) {
    const again = await h.ops.confirmPlatformAiDisclosure(h.ctx, {runId: h.runId, version, mp4Sha256});
    assert.equal(again.ok, true);
    assert.equal(again.unchanged, true);
    assert.equal(again.version, 2, '판본을 올리지 않는다');
    assert.deepEqual(again.manifest, c1.manifest);
  }
  const row2 = await h.row();
  assert.deepEqual([row2.version, row2.manifestSha256, row2.ack.at], [row1.version, row1.manifestSha256, row1.ack.at]);
  assert.ok(fs.readFileSync(path.join(h.runDir(), 'shortform-manifest.json')).equals(man1), '매니페스트 바이트 그대로');
  await assert.rejects(h.ops.confirmPlatformAiDisclosure(h.ctx, {runId: h.runId, version: 2, mp4Sha256: 'f'.repeat(64)}), e => e.code === 'SHORTFORM_MANIFEST_STALE');
  await assert.rejects(h.ops.confirmPlatformAiDisclosure(h.ctx, {runId: h.runId, version: 5, mp4Sha256: 'f'.repeat(64)}), e => e.code === 'STALE_VERSION');
});

test('exportBenchmarkDraft: 대화상자 뒤 해싱 중 통째 삭제가 시작되면 고객 폴더에 0바이트도 만들지 않고 SHORTFORM_WIPED (GC2 · CC2)', async t => {
  let armed = false, endWipe = null;
  const wrapStore = real => ({...real, existingDir: async segs => {
    const d = await real.existingDir(segs);
    if (armed && segs.includes('runs')) { armed = false; endWipe = real.bumpEpoch(HASH0, 'store', STORE0); }
    return d;
  }});
  const outDir = tmp(t);
  const lock = fsLock();
  const h = await opsHarness(t, {wrapStore, winlock: lock, dialog: {save: async () => { armed = true; return path.join(outDir, 'draft.json'); }}});
  await h.ops.render(h.ctx, {runId: h.runId});
  await assert.rejects(h.ops.exportBenchmarkDraft(h.ctx, {runId: h.runId}), e => e.code === 'SHORTFORM_WIPED');
  assert.ok(endWipe, '해싱 중에 지우기가 시작됐다');
  assert.deepEqual(lock.created, []);
  assert.deepEqual(fs.readdirSync(outDir), []);
  endWipe();
});

/* 저장 흐름 공통: 합성한 뒤 exportVideo */
async function exportHarness(t, lockOpts = {}) {
  const outDir = tmp(t);
  const box2 = {};
  const lock = fsLock({...lockOpts, onCreate: lockOpts.onCreate && (leaf => lockOpts.onCreate(leaf, box2)), onClose: lockOpts.onClose && (hd => lockOpts.onClose(hd, box2))});
  const h = await opsHarness(t, {winlock: lock, dialog: {save: async () => path.join(outDir, 'clip.mp4')}});
  box2.h = h;
  await h.ops.render(h.ctx, {runId: h.runId});
  const journal = () => { try { return JSON.parse(fs.readFileSync(path.join(h.runDir(), 'export-journal.json'), 'utf8')); } catch { return null; } };
  return {h, lock, outDir, journal, box: box2};
}

test('exportWrite: 고객 파일을 만든 뒤 세대가 올라가도 (dev, ino)를 저널에 남겨 통째 삭제가 넘겨받게 한다 (GC3 · CC1 · C2)', async t => {
  const {h, journal, box} = await exportHarness(t, {onCreate: (leaf, b) => { if (leaf.endsWith('.mp4')) b.endWipe = b.h.real.bumpEpoch(HASH0, 'store', STORE0); }});
  const r = await h.ops.exportVideo(h.ctx, {runId: h.runId, version: 1});
  assert.equal(r.code, 'EXPORT_INCOMPLETE');
  assert.equal(r.reason, 'SHORTFORM_WIPED', '저널 쓰기가 막히지 않았다(JOURNAL 아님)');
  const j = journal();
  assert.ok(j, '저널을 남긴다');
  assert.equal(j.mp4Created, true);
  assert.ok(j.mp4Stat && j.mp4Stat.dev && j.mp4Stat.ino, '디스크 저널에 식별값');
  assert.equal(j.phase, 'staging');
  assert.deepEqual(r.preserved.map(p => p.classification), ['confirmed_incomplete_artifact']);
  box.endWipe();
});

test('exportWrite incomplete: 핸들을 닫는 동안 통째 삭제가 시작되면 저널을 지우지 않는다 (GC4)', async t => {
  const {h, journal, box} = await exportHarness(t, {writeFail: 'ENOSPC', onClose: (hd, b) => { if (!b.endWipe) b.endWipe = b.h.real.bumpEpoch(HASH0, 'store', STORE0); }});
  const r = await h.ops.exportVideo(h.ctx, {runId: h.runId, version: 1});
  assert.equal(r.code, 'EXPORT_INCOMPLETE');
  assert.equal(r.reason, 'ENOSPC');
  assert.ok(box.endWipe);
  const j = journal();
  assert.ok(j && j.mp4Created === true && j.mp4Stat, '닫기 뒤 세대를 다시 보고 저널을 남긴다');
  box.endWipe();
});

test('exportVideo: 실행 잠금을 선검사 해싱(verifiedRun) 전에 잡고, 어떤 실패에서도 푼다 (GC5)', async t => {
  let armed = false, seen = null;
  let h = null;
  const wrapStore = real => ({...real, existingDir: async segs => {
    if (armed && segs.includes('runs')) {
      armed = false;
      seen = {locked: h.ops.lockedRunsOf(h.ctx).has(h.runId), second: await h.ops.exportVideo(h.ctx, {runId: h.runId, version: 1})};
    }
    return real.existingDir(segs);
  }});
  h = await opsHarness(t, {wrapStore, winlock: fsLock(), dialog: {save: async () => null}});
  await h.ops.render(h.ctx, {runId: h.runId});
  armed = true;
  const r = await h.ops.exportVideo(h.ctx, {runId: h.runId, version: 1});
  assert.equal(r.code, 'SHORTFORM_EXPORT_CANCELLED');
  assert.equal(seen.locked, true, '해싱 중에 잠금이 잡혀 있다');
  assert.equal(seen.second.code, 'SHORTFORM_EXPORT_BUSY');
  assert.equal(h.ops.exportLocks.size, 0);
  await assert.rejects(h.ops.exportVideo(h.ctx, {runId: h.runId, version: 9}), e => e.code === 'STALE_VERSION');
  assert.equal(h.ops.exportLocks.size, 0, '선검사 실패에서도 잠금을 푼다');
});

test('renderInto 시간 한도: 자산 해시 검사 전부터 재고, 합성 뒤 판본 확정 전에도 다시 본다 (GC14)', async t => {
  const a = await opsHarness(t, {renderMs: 300, hooks: {beforeCompose: () => sleep(450)}});
  await assert.rejects(a.ops.render(a.ctx, {runId: a.runId}), e => e.code === 'RENDER_TIMEOUT');
  assert.deepEqual([(await a.row()).status, (await a.row()).error], ['failed', 'RENDER_TIMEOUT']);
  // 마지막 FFmpeg 단계(미리보기)가 한도를 넘겨 끝나면, composeVideo는 돌아와도 확정 전에 걸린다
  const ff = fakeFf({onCall: async ({out}) => { if (out === 'preview-strip.jpg') await sleep(1700); return null; }});
  const b = await opsHarness(t, {ff, renderMs: 1500});
  await assert.rejects(b.ops.render(b.ctx, {runId: b.runId}), e => e.code === 'RENDER_TIMEOUT');
  assert.equal((await b.row()).status, 'failed');
  assert.equal(fs.existsSync(path.join(b.runDir(), 'output.mp4')), false, '시간을 넘긴 결과는 확정하지 않는다');
});

test('recoverRunFiles: previewSha256이 있으면 세 파일 모두 원장 해시로 맞춘 뒤에만 .prev · .next를 치운다 (GC8)', async t => {
  const dir = tmp(t);
  const w = (n, s) => fs.writeFileSync(path.join(dir, n), s);
  const run = {status: 'completed', mp4Sha256: sha('OLD-MP4'), manifestSha256: sha('OLD-MAN'), previewSha256: sha('OLD-PV')};
  // MP4 · 매니페스트는 이미 맞지만 미리보기만 새 것으로 바뀐 채 멈춤
  w('output.mp4', 'OLD-MP4'); w('shortform-manifest.json', 'OLD-MAN'); w('preview-strip.jpg', 'NEW-PV'); w('preview-strip.jpg.prev', 'OLD-PV'); w('output.next.mp4', 'NEW-MP4');
  assert.equal(await R.recoverRunFiles(dir, run), true);
  assert.equal(fs.readFileSync(path.join(dir, 'preview-strip.jpg'), 'utf8'), 'OLD-PV');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['output.mp4', 'preview-strip.jpg', 'shortform-manifest.json']);
  // 미리보기 후보가 어디에도 없으면 대기 파일을 지우지 않는다
  w('preview-strip.jpg', 'BROKEN'); w('output.mp4.prev', 'KEEP');
  assert.equal(await R.recoverRunFiles(dir, run), false);
  assert.ok(fs.existsSync(path.join(dir, 'output.mp4.prev')), '세 파일이 다 맞기 전에는 정리하지 않는다');
});

/* C2PA 픽스처 확장: 썸네일(내장 파일 상자, 다른 형 UUID) · claim(c2cl) */
const FOREIGN_UUID = Buffer.from('40cb0c32bb8a489da70b2ad6f47f4369', 'hex'); // 내장 파일 설명 상자 형
const jumbForeign = (label, ...kids) => box('jumb', box('jumd', FOREIGN_UUID, Buffer.from([0x03]), Buffer.from(label + '\0', 'utf8')), ...kids);
const thumbnail = () => jumbForeign('c2pa.thumbnail.claim.jpeg', box('bfdb', Buffer.from([0x00]), Buffer.from('image/jpeg\0')), box('bidb', Buffer.from([0xff, 0xd8, 0xff, 0xd9])));
function withC2paClaim(mp4, {claim = 'ok', thumb = true, claimHashOf = 'whole', foreignC2as = false} = {}) {
  const digest = crypto.createHash('sha256').update(mp4).digest();
  const acts = src => jumb('cbor', 'c2pa.actions', box('cbor', cbor({actions: [{action: 'c2pa.created', digitalSourceType: 'http://cv.iptc.org/newscodes/digitalsourcetype/' + src}]})));
  const hashA = jumb('cbor', 'c2pa.hash.bmff.v2', box('cbor', cbor({exclusions: [{xpath: '/uuid'}], alg: 'sha256', hash: digest, name: 'jumbf manifest'})));
  const actsA = acts('trainedAlgorithmicMedia');
  const h = b => crypto.createHash('sha256').update(claimHashOf === 'body' ? b.subarray(8) : b).digest();
  const signedActs = claim === 'tampered' ? acts('digitalCapture') : actsA; // 서명 뒤 actions를 바꾼 경우
  const refs = [{url: 'self#jumbf=c2pa.assertions/c2pa.hash.bmff.v2', hash: h(hashA)}];
  if (claim !== 'no-actions-ref') refs.push({url: 'self#jumbf=c2pa.assertions/c2pa.actions', hash: h(signedActs)});
  if (thumb) refs.push({url: 'self#jumbf=c2pa.assertions/c2pa.thumbnail.claim.jpeg', hash: Buffer.alloc(32, 1)});
  const kids = [hashA, actsA, ...(thumb ? [thumbnail()] : [])];
  const c2as = foreignC2as ? jumbForeign('c2pa.assertions', ...kids) : jumb('c2as', 'c2pa.assertions', ...kids);
  const manifestKids = [c2as];
  if (claim) manifestKids.push(jumb('c2cl', 'c2pa.claim', box('cbor', cbor({claim_generator: 'test/1', alg: 'sha256', assertions: refs}))));
  if (thumb) manifestKids.push(thumbnail());
  const store = jumb('c2pa', 'c2pa', jumb('c2ma', 'urn:uuid:00000000-0000-4000-8000-000000000001', ...manifestKids));
  const body = Buffer.concat([Buffer.from(R.C2PA_UUID, 'hex'), Buffer.from([0, 0, 0, 0]), Buffer.from('manifest\0', 'latin1'), Buffer.alloc(8), store]);
  return Buffer.concat([mp4, box('uuid', body)]);
}

test('inspectC2pa: c2pa.thumbnail.* 내장 파일 상자가 섞인 실제 꼴은 받고, claim이 있으면 assertion 참조 · 해시까지 본다 (GC6 · C4)', () => {
  const mp4 = mp4Like();
  assert.equal(R.inspectC2pa(withC2paClaim(mp4)).validAiClaim, true, '썸네일 상자 + 올바른 claim');
  assert.equal(R.inspectC2pa(withC2paClaim(mp4, {claimHashOf: 'body'})).validAiClaim, true, 'superbox 머리를 뺀 해시도 받는다');
  assert.equal(R.inspectC2pa(withC2paClaim(mp4, {claim: null})).validAiClaim, true, 'claim이 없으면 이전 판정 유지');
  assert.equal(R.inspectC2pa(withC2paClaim(mp4, {claim: null, thumb: true})).validAiClaim, true);
  assert.deepEqual(R.inspectC2pa(withC2paClaim(mp4, {claim: 'tampered'})), {c2paPresent: true, validAiClaim: false}, '서명 뒤 바꾼 actions assertion 차단');
  assert.equal(R.inspectC2pa(withC2paClaim(mp4, {claim: 'no-actions-ref'})).validAiClaim, false, 'claim이 actions를 참조하지 않음');
  assert.equal(R.inspectC2pa(withC2paClaim(mp4, {foreignC2as: true})).validAiClaim, false, '검증하는 상자(c2as)는 공통 UUID 꼬리를 요구');
});

test('runProcess: stderr가 1MB를 넘으면 앞을 버리고 마지막 1MB를 남긴다(실패 응답에도) (GC10)', async t => {
  const cwd = tmp(t);
  const script = "process.stderr.write('A'.repeat(1536 * 1024)); process.stderr.write('TAIL-END', () => { process.exitCode = Number(process.argv[1]); });";
  const ok = await R.runProcess(process.execPath, ['-e', script, '0'], {cwd, timeoutMs: 30000});
  assert.equal(ok.stderr.length, 1024 * 1024);
  assert.ok(ok.stderr.endsWith('TAIL-END') && ok.stderr.startsWith('A'));
  await assert.rejects(R.runProcess(process.execPath, ['-e', script, '3'], {cwd, timeoutMs: 30000}),
    e => e.code === 'RENDER_FAILED' && e.stderr.length === 1024 * 1024 && e.stderr.endsWith('TAIL-END'));
  const tail = R.appendTail(Buffer.from('abcdef'), Buffer.from('ghij'), 5);
  assert.equal(tail.toString(), 'fghij');
});

test('composeVideo 음원: 1차 측정은 -map_metadata -1, 측정 JSON을 못 읽으면 RENDER_LOUDNESS (GC10)', async t => {
  const dir = tmp(t);
  const work = path.join(dir, 'w'); fs.mkdirSync(work);
  const bgmPath = path.join(dir, 'b.mp3'); fs.writeFileSync(bgmPath, 'ID3-fake');
  const ff = fakeFf({onCall: async ({out}) => (out === '-' ? {stdout: '', stderr: 'title : {"input_i": oops'} : null)});
  await assert.rejects(R.composeVideo(ff, {workDir: work, plan: miniPlan(), assetFile: miniAssets(dir), bgm: {path: bgmPath, sha256: sha(fs.readFileSync(bgmPath)), ext: 'mp3'}, deadline: Date.now() + 60000}),
    e => e.code === 'RENDER_LOUDNESS');
  const measure = ff.calls.find(c => c.out === '-');
  assert.ok(measure.args.join(' ').includes('-map_metadata -1'));
  assert.equal(ff.calls.some(c => c.out === 'output.mp4'), false, '음량을 모르면 굽지 않는다');
});

/* 실제 FFmpeg 없이 composeVideo를 부를 최소 계획 · 자산 */
function miniPlan() {
  const cap = {lines: ['자막'], fontSize: 54, box: {y: 1500}};
  return {brand: {primary: '#FFFFFF', secondary: '#FFFF00'}, accent: '#FF8800', cuts: [
    {index: 0, kind: 'hook', primaryVisualId: 'p', visualKind: 'store_photo', sticker: null, frames: 354, caption: cap},
    {index: 1, kind: 'endcard', primaryVisualId: null, sticker: null, frames: 96, caption: cap, title: {lines: ['가게'], fontSize: 76, box: {y: 700}}}]};
}
function miniAssets(dir) {
  const p = path.join(dir, 'p.jpg');
  fs.writeFileSync(p, 'JPEG-fake');
  const a = {path: p, sha256: sha(fs.readFileSync(p)), ext: 'jpg'};
  return () => a;
}

test('composeVideo 인코딩: -fs는 임시 폴더에 남은 자리만큼, 남은 자리가 없으면 굽지 않고 RESOURCE_LIMIT (GC13)', async t => {
  const dir = tmp(t);
  let used = null;
  const big = 400 * 1024 * 1024;
  const ff1 = fakeFf({onCall: async ({out, args, o}) => { if (out === 'output.mp4') used = {fs: Number(args[args.indexOf('-fs') + 1]), bytes: await R.dirBytes(o.cwd)}; return null; }});
  const w1 = path.join(dir, 'w1'); fs.mkdirSync(w1);
  await R.composeVideo(ff1, {workDir: w1, plan: miniPlan(), assetFile: miniAssets(dir), bgm: null, deadline: Date.now() + 60000, tempLimit: big});
  assert.ok(used.bytes > 0);
  assert.equal(used.fs, big - used.bytes);
  const ff2 = fakeFf();
  const w2 = path.join(dir, 'w2'); fs.mkdirSync(w2);
  await assert.rejects(R.composeVideo(ff2, {workDir: w2, plan: miniPlan(), assetFile: miniAssets(dir), bgm: null, deadline: Date.now() + 60000, tempLimit: used.bytes}),
    e => e.code === 'RESOURCE_LIMIT');
  assert.equal(ff2.calls.some(c => c.out === 'output.mp4'), false);
});

test('killProcessTree: 기다림이 끝났는데 자식이 살아 있으면 SIGKILL을 한 번 더 보낸다 (GC11)', async () => {
  const kid = Object.assign(new EventEmitter(), {pid: 2 ** 30, exitCode: null, signalCode: null, kills: [], kill(sig) { this.kills.push(sig); return true; }});
  await R.killProcessTree(kid, {platform: 'linux', killTimeoutMs: 80});
  assert.deepEqual(kid.kills, ['SIGKILL', 'SIGKILL'], '첫 물러섬 + 시간 초과 뒤 한 번 더');
  const gone = Object.assign(new EventEmitter(), {pid: 2 ** 30, exitCode: null, signalCode: null, kills: [], kill(sig) { this.kills.push(sig); this.exitCode = 0; setImmediate(() => this.emit('close')); return true; }});
  await R.killProcessTree(gone, {platform: 'linux', killTimeoutMs: 80});
  assert.deepEqual(gone.kills, ['SIGKILL'], '끝난 자식에는 더 보내지 않는다');
});

test('probeDuration: scope · signal을 ffprobe로 넘긴다 (GC12 · C3)', async () => {
  const seen = [];
  const ff = {ffprobe: async (args, o) => { seen.push(o); return {stdout: JSON.stringify({format: {duration: '3.5'}})}; }};
  const ac = new AbortController();
  assert.equal(await R.probeDuration(ff, '/w', 'src.wav', 'wav', {scope: 'h/s', signal: ac.signal}), 3.5);
  assert.deepEqual([seen[0].cwd, seen[0].timeoutMs, seen[0].scope, seen[0].signal], ['/w', 30000, 'h/s', ac.signal]);
  await R.probeDuration(ff, '/w', 'src.wav', 'wav');
  assert.equal('scope' in seen[1] || 'signal' in seen[1], false, '옛 호출 꼴도 그대로');
});
