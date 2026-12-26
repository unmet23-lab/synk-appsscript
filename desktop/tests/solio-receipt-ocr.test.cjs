'use strict';
// 종이 영수증 사진에서 낱말 읽기(src/solio-receipt-ocr.cjs). 앞의 것들은 가짜 프로그램을 세워 주고받는 글과 고르는 차례를 보고, 맨 끝 하나만 이 PC의 Windows 글자 인식으로 실제로 읽는다. 영수증은 지어낸 것이다
const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {PassThrough} = require('node:stream');
const {execFileSync} = require('node:child_process');
const {win32} = require('node:path');
const {createEyes, kindOf, clean, turn, MAX_BYTES} = require('../src/solio-receipt-ocr.cjs');
const {readReceipt} = require('../src/solio-receipt-read.cjs');

const headed = (...head) => Buffer.concat([Buffer.from(head), Buffer.alloc(64)]);
const JPG = headed(0xff, 0xd8, 0xff, 0xe0), HEIC = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(64)]);
/* 읽은 낱말의 답 한 줄. 낱말마다 다른 줄이다 */
const words = (...list) => 'w 1200 1600 ' + Buffer.from(list.map((t, i) => `40 ${60 + i * 40} 200 30 ${i} ${t}`).join('\n')).toString('base64');
const GOOD = words('만든상회', '합계', '11,000', '부가세', '1,000', '2026-12-03'), NOISE = words('0묘', '「으', 'IIII', '읖十目');
/* 부탁 한 줄마다 answer(부탁, 몇 번째 부탁, 몇 번째 프로그램)가 준 답을 돌려주는 가짜 프로그램. 답이 {exit}면 그 번호로 끝난다 */
function stage(answer, {start = 'ready'} = {}) {
  const x = {asks: [], kids: []};
  x.launch = (exe, args, opts) => {
    const child = Object.assign(new EventEmitter(), {stdin: new PassThrough(), stdout: new PassThrough(), killed: 0}), n = x.kids.push({exe, args, opts, child}); let buf = '', over = false;
    const end = code => { if (!over) { over = true; setImmediate(() => child.emit('close', code)); } }; child.kill = () => { child.killed++; end(null); };
    child.stdin.setEncoding('latin1'); child.stdin.on('data', s => { buf += s; for (let i; (i = buf.indexOf('\n')) >= 0;) { const ask = buf.slice(0, i); buf = buf.slice(i + 1); x.asks.push(ask); const a = answer(ask, x.asks.length, n); if (a?.exit !== undefined) end(a.exit); else if (typeof a === 'string') child.stdout.write(a + '\r\n'); } });
    setImmediate(() => { if (start?.exit !== undefined) end(start.exit); else if (start) child.stdout.write(start + '\r\n'); }); return child;
  };
  x.eyes = more => createEyes({platform: 'win32', root: 'C:\\Windows', launch: x.launch, ...more}); return x;
}
/* 바로 선 또렷한 사진의 답 */
const plain = ask => ({O: 'o 3000 4000 2026-12-02', L: GOOD, V: 'v 825 1100 ' + Buffer.from('작은 사진').toString('base64'), G: 'g 4 6 ' + Buffer.alloc(24, 200).toString('base64'), R: GOOD})[ask[0]];
const fails = (work, code) => assert.rejects(work, e => (assert.equal(e.code, code), assert.equal(e.message, code), true));

test('사진의 꼴은 이름이 아니라 파일의 머리로 가린다', () => {
  assert.equal(kindOf(JPG), 'jpg'); assert.equal(kindOf(HEIC), 'heic'); assert.equal(kindOf(headed(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), 'png'); assert.equal(kindOf(Buffer.concat([Buffer.from('RIFF1234WEBP'), Buffer.alloc(40)])), 'webp');
  for (const b of [Buffer.from('%PDF-1.7' + ' '.repeat(40)), Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(0), Buffer.from('ftypheic'.padEnd(60))]) assert.equal(kindOf(b), '');
});
test('화소를 시계 방향으로 돌린다', () => {
  const px = Uint8Array.from([1, 2, 3, 4, 5, 6]), at = n => { const r = turn(px, 3, 2, n); return [r.w, r.h, [...r.px]]; };
  assert.deepEqual(at(0), [3, 2, [1, 2, 3, 4, 5, 6]]); assert.deepEqual(at(1), [2, 3, [4, 1, 5, 2, 6, 3]]); assert.deepEqual(at(2), [3, 2, [6, 5, 4, 3, 2, 1]]); assert.deepEqual(at(3), [2, 3, [3, 6, 2, 5, 1, 4]]); assert.deepEqual(at(-1), at(3));
});
test('그늘진 종이를 고르게 희게 하고 글자는 어둡게 남긴다', async () => {
  const w = 240, h = 180, src = new Uint8Array(w * h), ink = (x, y) => y % 30 > 12 && y % 30 < 17 && x % 24 < 14, paper = x => 90 + x * .6; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) src[y * w + x] = paper(x) * (ink(x, y) ? .45 : 1);
  for (const [sigma, amount] of [[1.5, 0], [1.5, 1.6], [2.4, 3.4]]) {
    const out = await clean(src, w, h, sigma, amount); assert.equal(out.length, src.length); let dark = 0, light = 255; for (let y = 10; y < h - 10; y++) for (let x = 10; x < w - 10; x++) { const v = out[y * w + x], near = [-3, 3].some(d => ink(x + d, y) || ink(x, y + d)); if (ink(x, y) && x % 24 > 2 && x % 24 < 11) dark = Math.max(dark, v); else if (!ink(x, y) && !near) light = Math.min(light, v); }
    assert.ok(dark < 150 && light > 215, `${sigma} ${amount}: 글자 ${dark}, 종이 ${light}`);
  }
});
test('큰 사진을 손질하는 동안에도 앱의 다른 일에 차례가 온다', async () => {
  const w = 1800, h = 2400; let turns = 0, on = true; const beat = () => { turns++; if (on) setImmediate(beat); }; setImmediate(beat);
  const out = await clean(new Uint8Array(w * h).fill(180), w, h, 2.2, 3); on = false; assert.equal(out.length, w * h); assert.ok(turns > 2, `차례가 온 수 ${turns}`);
});
test('또렷한 사진은 두 번만 읽는다. 사진은 표준 입력으로만 넘기고 명령줄에는 남기지 않는다', async () => {
  const x = stage(plain), eyes = x.eyes(), secret = Buffer.concat([JPG, Buffer.from('사장님의 영수증')]), r = await eyes.look(secret, {enough: looks => looks.length >= 2});
  assert.deepEqual(x.asks.map(a => a[0] + (a[0] === 'O' ? '' : a.slice(1))), ['O', 'L1600', 'V1100 0', 'L2200']); assert.equal(x.asks[0].slice(1), secret.toString('base64'));
  assert.deepEqual([r.w, r.h, r.taken, r.turned, r.looks.length, r.view.toString()], [3000, 4000, '2026-12-02', 0, 2, '작은 사진']); assert.deepEqual(r.looks[0].words[2], ['11,000', 40, 140, 200, 30, 2]);
  const {exe, args, opts} = x.kids[0]; assert.equal(exe, 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'); assert.deepEqual(args.slice(0, 4), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command']); assert.equal(args.length, 5); assert.ok(!args.join(' ').includes(secret.toString('base64').slice(0, 24))); assert.deepEqual([opts.shell, opts.windowsHide], [false, true]);
  // 명령 글에 한글이 들면 Windows PowerShell 5.1이 글자판에 따라 다르게 읽는다
  assert.doesNotMatch(args[4], /[^\x00-\x7f]/); eyes.close(); assert.equal(x.kids[0].child.killed, 1);
});
test('확실하지 않으면 손질해 세 번까지 더 읽고, 확실해지면 거기서 멈춘다', async () => {
  const x = stage(plain), eyes = x.eyes(); assert.equal((await eyes.look(JPG, {enough: () => false})).looks.length, 5); assert.deepEqual(x.asks.map(a => a[0]).join(''), 'OLVLGRGRGR');
  assert.equal((await eyes.look(JPG, {enough: l => l.length >= 3})).looks.length, 3); assert.equal(x.kids.length, 1, '여러 장을 프로그램 하나로 읽는다'); eyes.close();
});
test('누운 사진은 영수증다운 말이 가장 많이 나오는 쪽으로 세워 읽고, 보일 사진도 그쪽으로 세운다', async () => {
  // 흑백 화소는 가로 6 세로 4다. 한 번 돌리면 4와 6이 된다. 세 번 돌린 것만 영수증으로 읽힌다
  let turned = 0; const x = stage(ask => (ask[0] === 'L' ? NOISE : ask[0] === 'G' ? 'g 6 4 ' + Buffer.from(Array.from({length: 24}, (_, i) => i)).toString('base64') : ask[0] === 'R' ? (++turned >= 2 ? GOOD : NOISE) : plain(ask))), eyes = x.eyes(), r = await eyes.look(JPG);
  assert.equal(r.turned, 3); assert.equal(r.looks.length, 2); assert.ok(r.looks.every(l => l.words[1][0] === '합계')); assert.ok(x.asks.includes('V1100 3'));
  const [first, second] = x.asks.filter(a => a[0] === 'R').map(a => a.slice(1).split(' ')); assert.deepEqual([first.slice(0, 2), second.slice(0, 2)], [['4', '6'], ['4', '6']]); assert.deepEqual([...Buffer.from(first[2], 'base64').subarray(0, 4)], [18, 12, 6, 0]); assert.deepEqual([...Buffer.from(second[2], 'base64').subarray(0, 4)], [5, 11, 17, 23]); eyes.close();
  // 영수증다운 말이 있으면 글자가 적어도 돌려 보지 않는다. 어느 쪽으로도 읽히지 않으면 그대로 둔다
  const y = stage(ask => (ask[0] === 'L' ? words('합계', '부가세', '3,000') : plain(ask))), few = y.eyes(); assert.equal((await few.look(JPG)).turned, 0); assert.ok(!y.asks.some(a => a[0] === 'R')); few.close();
  const z = stage(ask => (ask[0] === 'L' || ask[0] === 'R' ? NOISE : plain(ask))), none = z.eyes(); assert.equal((await none.look(JPG)).turned, 0); none.close();
});
test('글자가 작게 찍힌 긴 영수증은 더 크게 읽는다', async () => {
  const tiny = 'w 1200 1600 ' + Buffer.from(['합계', '부가세', '3,000', '승인'].map((t, i) => `40 ${60 + i * 20} 60 10 ${i} ${t}`).join('\n')).toString('base64'), x = stage(ask => (ask === 'L1600' ? tiny : plain(ask))), eyes = x.eyes();
  await eyes.look(JPG); assert.deepEqual(x.asks.filter(a => a[0] === 'L'), ['L1600', 'L5120']); eyes.close();
});
test('작은 사진도 늘 다른 크기로 두 번 읽는다. 같은 크기로 읽으면 같은 데를 똑같이 틀린다', async () => {
  const sizes = async (w, h, tall) => { const x = stage(ask => (ask[0] === 'O' ? `o ${w} ${h} ` : ask[0] === 'L' ? 'w 1200 1600 ' + Buffer.from(['합계', '부가세', '3,000', '승인'].map((t, i) => `40 ${60 + i * 90} 60 ${tall} ${i} ${t}`).join('\n')).toString('base64') : plain(ask))), eyes = x.eyes(); await eyes.look(JPG, {enough: () => false}); eyes.close(); return x.asks.filter(a => /^[LG]/.test(a)).map(a => Number(a.slice(1))); };
  assert.deepEqual(await sizes(3000, 4000, 30), [1600, 2200, 1600, 1184, 1600]); assert.deepEqual(await sizes(600, 800, 24), [1600, 2200, 1600, 1184, 1600]); assert.deepEqual(await sizes(500, 375, 24), [1000, 1375, 1000, 740, 1000]);
  for (const [w, h, tall] of [[600, 800, 10], [500, 375, 10], [500, 375, 80], [100, 90, 24], [810, 700, 18], [1080, 1440, 61]]) { const [one, two] = await sizes(w, h, tall); assert.ok(Math.abs(two / one - 1) > .3 && two <= Math.max(w, h) * 3, `${w} ${h} ${tall}: ${one} ${two}`); }
});
test('부탁과 맞지 않는 답이 오면 그 프로그램을 버린다. 앞 사진의 늦은 답을 다음 사진의 것으로 받지 않는다', async () => {
  // 켜지기 전에 나온 글은 건너뛴다. 켜진 뒤에 부탁과 다른 줄이 끼면 다음 사진은 새 프로그램으로 읽는다
  const x = stage((ask, n, kid) => (ask[0] !== 'O' ? plain(ask) : kid === 1 ? 'WARNING: one\r\no 10 20 2020-01-01' : 'o 3000 4000 2026-12-20'), {start: 'WARNING: zero\r\nready'}), eyes = x.eyes(); await fails(eyes.look(JPG), 'UNREAD'); assert.equal(x.kids[0].child.killed, 1);
  const {w, h, taken} = await eyes.look(JPG); assert.deepEqual([w, h, taken], [3000, 4000, '2026-12-20']); assert.equal(x.kids.length, 2);
  // 아무것도 부탁하지 않았는데 나온 줄도 같다
  x.kids[1].child.stdout.write('o 10 20 2020-01-01\r\n'); await new Promise(r => setTimeout(r, 20)); assert.equal(x.kids[1].child.killed, 1); assert.equal((await eyes.look(JPG)).taken, '2026-12-20'); assert.equal(x.kids.length, 3); eyes.close();
  // 다른 부탁의 답과 끊긴 답
  for (const [what, wrong] of [['L', 'v 10 20 abcd'], ['V', GOOD], ['G', 'g 4'], ['G', 'g 1600 900 AA=='], ['G', 'g 0 0 '], ['G', 'g 4 6 ' + Buffer.alloc(23).toString('base64')], ['G', 'g 4 6 ' + Buffer.alloc(25).toString('base64')], ['R', 'o 10 20'], ['O', 'ready']]) { const y = stage(ask => (ask[0] === what ? wrong : plain(ask))), one = y.eyes(); await fails(one.look(JPG, {enough: () => false}), 'UNREAD'); assert.equal(y.kids[0].child.killed, 1, what); one.close(); }
});
test('읽을 수 없는 까닭을 가려 말한다', async () => {
  await fails(createEyes({platform: 'darwin', root: ''}).look(JPG), 'UNSUPPORTED'); assert.equal(createEyes({platform: 'darwin', root: ''}).able, false); assert.equal(createEyes({platform: 'win32', root: 'C:\\Windows'}).able, true);
  await fails(stage(plain).eyes({launch() { throw Error('비밀'); }}).look(JPG), 'UNSUPPORTED'); await fails(stage(plain, {start: {exit: 3}}).eyes().look(JPG), 'UNSUPPORTED');
  const broken = stage(ask => (ask[0] === 'O' ? 'e' : plain(ask))); await fails(broken.eyes().look(JPG), 'IMAGE'); await fails(broken.eyes().look(HEIC), 'HEIC'); await fails(stage(plain).eyes().look(Buffer.from('%PDF-1.7'.padEnd(64))), 'IMAGE'); await fails(stage(plain).eyes().look(Buffer.concat([JPG, Buffer.alloc(MAX_BYTES)])), 'IMAGE');
  await fails(stage(ask => (ask[0] === 'L' ? {exit: 1} : plain(ask))).eyes().look(JPG), 'UNREAD'); await fails(stage(ask => (ask[0] === 'L' ? 'e' : plain(ask))).eyes().look(JPG), 'UNREAD');
});
test('답이 늦으면 그 프로그램을 끄고, 다음 사진은 새로 켜서 읽는다', async () => {
  const x = stage((ask, n, kid) => (kid === 1 && ask[0] === 'L' ? undefined : plain(ask))), eyes = x.eyes({wait: 40}); await fails(eyes.look(JPG), 'TIMEOUT'); assert.equal(x.kids[0].child.killed, 1); assert.equal((await eyes.look(JPG)).looks.length, 2); assert.equal(x.kids.length, 2); eyes.close();
  // 켜지기를 기다리는 시간은 따로다. 바쁜 PC에서는 켜는 데만 오래 걸린다
  await fails(stage(plain, {start: ''}).eyes({wait: 5, start: 30}).look(JPG), 'TIMEOUT');
});
test('부탁을 넣던 길이나 답이 오던 길이 끊기면 정한 시간까지 기다리지 않고 그 프로그램을 버린다', async () => {
  const cut = (where, {deaf = false} = {}) => { const x = stage((ask, n, kid) => { if (kid > 1 || ask[0] !== 'L') return plain(ask); const {child} = x.kids[0]; if (deaf) child.kill = () => { child.killed++; }; setImmediate(() => child[where].emit('error', new Error('EPIPE'))); }); return x; };
  for (const [where, opts] of [['stdin'], ['stdout'], ['stdin', {deaf: true}], ['stdout', {deaf: true}]]) { const x = cut(where, opts), eyes = x.eyes({wait: 60000, soon: 20}), at = Date.now(); await fails(eyes.look(JPG), 'UNREAD'); assert.ok(Date.now() - at < 5000); assert.ok(x.kids[0].child.killed >= 1); assert.equal((await eyes.look(JPG)).looks.length, 2); assert.equal(x.kids.length, 2); eyes.close(); }
  // 한국어 글자 인식이 없어 스스로 끝난 것은 길이 먼저 끊겨도 그 까닭으로 말한다
  const none = stage(plain, {start: ''}), eyes = none.eyes({soon: 50}), look = eyes.look(JPG); await new Promise(r => setImmediate(r)); const {child} = none.kids[0]; child.kill = () => { child.killed++; }; child.stdin.emit('error', new Error('EPIPE')); setImmediate(() => child.emit('close', 3)); await fails(look, 'UNSUPPORTED'); eyes.close();
});
test('여러 장을 함께 부탁해도 차례로 읽고, 한동안 놀면 프로그램을 끄고, 닫으면 더 받지 않는다', async () => {
  const x = stage(plain), eyes = x.eyes({idle: 15}), all = await Promise.all([eyes.look(JPG), eyes.look(HEIC), eyes.look(JPG)]); assert.equal(all.length, 3); assert.equal(x.asks.map(a => a[0]).join(''), 'OLVL'.repeat(3)); assert.equal(x.kids.length, 1);
  await new Promise(r => setTimeout(r, 60)); assert.equal(x.kids[0].child.killed, 1); await eyes.look(JPG); assert.equal(x.kids.length, 2);
  const late = eyes.look(JPG); eyes.close(); await fails(late, 'CLOSED'); await fails(eyes.look(JPG), 'CLOSED');
});

test('Windows 한국어 글자 인식이 그려 낸 영수증의 날짜와 번호, 합계와 부가세를 읽는다', {skip: process.platform !== 'win32', timeout: 240000}, async t => {
  const rows = ['만든상회', '사업자번호 994-27-30619', '2026-12-03 14:22', '공급가액 128,000', '부가세 12,800', '합계 140,800', '신용승인 신한카드', '승인번호 30581247'], draw = `
    $ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.Drawing; $rows = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(rows.join('\n')).toString('base64')}')).Split([char]10)
    $b = [Drawing.Bitmap]::new(900, 1000); $g = [Drawing.Graphics]::FromImage($b); $g.Clear([Drawing.Color]::White); $g.TextRenderingHint = [Drawing.Text.TextRenderingHint]::AntiAliasGridFit; $font = [Drawing.Font]::new('Malgun Gothic', 30); $y = 60
    foreach ($r in $rows) { $two = $r.Split([char[]]@(' '), 2); $g.DrawString($two[0], $font, [Drawing.Brushes]::Black, 50, $y); if ($two.Length -gt 1) { $g.DrawString($two[1], $font, [Drawing.Brushes]::Black, 400, $y) }; $y += 105 }
    foreach ($turn in 0, 1) { if ($turn) { $b.RotateFlip([Drawing.RotateFlipType]::Rotate90FlipNone) }; $m = [IO.MemoryStream]::new(); $b.Save($m, [Drawing.Imaging.ImageFormat]::Png); [Console]::Out.WriteLine([Convert]::ToBase64String($m.ToArray())) }`;
  const shots = execFileSync(win32.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', draw], {windowsHide: true, timeout: 90000, encoding: 'ascii', maxBuffer: 1 << 26}).trim().split(/\r?\n/); assert.equal(shots.length, 2);
  const eyes = createEyes(); t.after(() => eyes.close());
  for (const [i, data] of shots.entries()) {
    let got; try { got = await eyes.look(Buffer.from(data, 'base64')); } catch (e) { if (e.code === 'UNSUPPORTED') return t.skip('Windows에 한국어 글자 인식이 없습니다.'); throw e; }
    const {date, time, no, g, vat, pay, ap} = readReceipt(got.looks, {today: '2026-12-24'}); assert.deepEqual({date, time, no, g, vat, pay, ap}, {date: '2026-12-03', time: '14:22', no: '9942730619', g: 140800, vat: 12800, pay: 'card', ap: '30581247'}, i ? '눕힌 것' : '바로 선 것'); assert.equal(got.turned, i ? 3 : 0); assert.equal(kindOf(got.view), 'jpg');
  }
});
