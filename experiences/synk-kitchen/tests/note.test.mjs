// 벽의 편지와 글꼴, 그리고 화면 크기가 바뀔 때의 약속. 화면 없이 도는 것만 본다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { GIVEN, byHand, printOf, letterOf, nameOf, rare } from '../core/note.mjs';
import { penned } from '../core/pen.mjs';
import { ALL, LINES } from '../core/orders.mjs';
import { Wall } from '../view/wall.mjs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), code = (f) => read(f).replace(/\/\*[\s\S]*?\*\/|(?:^|(?<=\s))\/\/.*$/gm, '');          // 주석은 화면에 나오지 않는다
const gone = (chars, font) => [...new Set(chars)].filter((c) => !font.has(c)).join('');

test('앱이 건넨 이름은 글 하나로 다듬고, 이름이 아니면 적지 않는다', () => {
  for (const [name, ok] of [['바트', '바트'], ['  바트\n에르데네 ', '바트 에르데네'], ['바트'.normalize('NFD'), '바트'], ['Мөнх-Эрдэнэ', 'Мөнх-Эрдэнэ'], ['Nguyễn Văn An'.normalize('NFD'), 'Nguyễn Văn An'], ['바\u0000트\u200b', '바트'], ['바트 \u200b 에르데네', '바트 에르데네'], ['\u202e바트', '바트'], ['가'.repeat(40), '가'.repeat(40)]]) assert.equal(nameOf({ name }), ok);
  // 이음표가 있어야 제 모양이 되는 이름은 건넨 그대로다
  for (const name of ['\u0DC1\u0DCA\u200D\u0DBB\u0DD3', '\u0639\u0644\u06CC\u200C\u0631\u0636\u0627', '\u{1F469}\u200D\u{1F373} Сараа']) assert.equal(nameOf({ name }), name);
  for (const me of [null, undefined, '바트', {}, { name: '' }, { name: ' \n ' }, { name: 7 }, { name: { ko: '바트' } }, { name: '0101 2345' }, { name: '!?' }, { name: '\u3164' }, { name: '\u200d' }, { name: '가'.repeat(41) }]) assert.equal(nameOf(me), '', JSON.stringify(me));
});
test('편지는 다녀간 손님이 밤마다 돌아가며 쓰고, 처음부터 맞게 받은 손님이 먼저 쓴다', () => {
  const six = ['yuzu', 'solio', 'moru', 'mongle', 'bito', 'noya'], bowls = (ok) => six.map((who) => ({ who, ok: ok.includes(who) })), by = (night, ok = six) => letterOf('바트', { night, bowls: bowls(ok) }).who;
  assert.deepEqual([...new Set([1, 2, 3, 4, 5, 6].map((n) => by(n)))].sort(), [...six].sort()); assert.equal(by(7), by(1)); for (const n of [1, 2, 3, 4, 5, 6]) assert.equal(by(n, ['noya']), 'noya'); assert.equal(by(2, []), by(2));
  assert.equal(letterOf('', { night: 1, bowls: bowls(six) }), null); assert.equal(letterOf('바트', { night: 1, bowls: [] }), null); assert.equal(letterOf('바트', undefined), null);
  const three = ['assist', 'harin', 'minjae'], far = (n) => letterOf('바트', { night: n, bowls: three.map((who) => ({ who, ok: true })) }, true); assert.deepEqual([1, 2, 3].map((n) => far(n).who).sort(), three); assert.equal(far(1).tail, ' 씨께');
});
test('편지를 누르면 녹음해 둔 헤어지는 말만 들려주고, 이름은 그 말에 들어 있지 않다', () => {
  const vo = JSON.parse(read('assets/vo.json'));
  for (const who of ['yuzu', 'solio', 'moru', 'mongle', 'bito', 'noya']) { const n = letterOf('바트', { bowls: [{ who, ok: true }] }); assert.equal(n.key, 'bye'); assert.equal(n.text.join(' '), LINES[who].bye); assert.ok(n.text.length <= 2, who); assert.ok(!LINES[who][n.key].includes('바트')); if (who !== 'moru') assert.ok(vo[`${who}.${n.key}`], who); }
  for (const who of ['assist', 'harin', 'minjae']) assert.equal(letterOf('바트', { bowls: [{ who, ok: true }] }, true).key, null);
});

/** woff2 글꼴에 든 글자. 글자표(cmap, 0번)는 꼴을 바꾸지 않고 담겨 있어 풀기만 하면 읽힌다 */
const charsOf = (f) => {
  const b = readFileSync(new URL('../assets/font/' + f, import.meta.url)); assert.equal(b.toString('latin1', 0, 4), 'wOF2'); assert.equal(b.readUInt32BE(8), b.length); let p = 48, at = 0, t = null; const num = () => { let v = 0, c; do { c = b[p++]; v = v * 128 + (c & 127); } while (c & 128); return v; };
  const body = []; for (let i = 0, n = b.readUInt16BE(12); i < n; i++) { const flag = b[p++], kind = flag & 63, ver = flag >> 6; if (kind === 63) p += 4; const size = num(), len = (kind === 10 || kind === 11 ? ver !== 3 : ver !== 0) ? num() : size; if (!kind) body.push(at, at + len); at += len; }
  t = brotliDecompressSync(b.subarray(p, p + b.readUInt32BE(20))).subarray(...body); const out = new Set(), add = (a, z) => { for (let c = a; c <= z && c !== 0xFFFF; c++) out.add(String.fromCodePoint(c)); };
  for (let i = 0; i < t.readUInt16BE(2); i++) { const o = t.readUInt32BE(8 + i * 8), kind = t.readUInt16BE(o); if (kind === 4) { const n = t.readUInt16BE(o + 6) / 2; for (let k = 0; k < n; k++) add(t.readUInt16BE(o + 16 + (n + k) * 2), t.readUInt16BE(o + 14 + k * 2)); } if (kind === 12) for (let k = 0; k < t.readUInt32BE(o + 12); k++) add(t.readUInt32BE(o + 16 + k * 12), t.readUInt32BE(o + 20 + k * 12)); }
  return out;
};
const hangul = (s) => s.match(/[가-힣]/g) ?? [], ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)), MN = [...'АБВГДЕЁЖЗИЙКЛМНОӨПРСТУҮФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмноөпрстуүфхцчшщъыьэюя'];
test('화면에 나오는 글자가 화면 글꼴에 모두 들어 있다', () => {
  const suit = charsOf('suit.woff2'), inter = charsOf('inter.woff2'), text = ['core/calls.mjs', 'core/judge.mjs', 'core/night.mjs', 'core/note.mjs', 'core/orders.mjs', 'core/words.mjs', 'view/hud.mjs', 'game.mjs', 'index.html'].map(code).join('\n');
  assert.equal(gone([...hangul(text), ...ASCII, ...'…·'], suit), ''); assert.equal(gone([...ASCII, ...MN], inter), '');
  // 앱이 끝 화면에 건네는 말도 두 옷에서 제 글꼴로 적힌다
  const pen = charsOf('pen.woff2'), given = [...GIVEN.join('')]; assert.ok(GIVEN.includes('계속')); assert.equal(gone(hangul(GIVEN.join('')), suit), ''); assert.equal(gone(given.filter((c) => !/[가-힣]/.test(c)), inter), ''); assert.equal(gone(given, pen), '');
});
test('벽과 팻말에 적을 글자가 손글씨 글꼴에 모두 있다', () => {
  const pen = charsOf('pen.woff2'), notes = ['yuzu', 'solio', 'moru', 'mongle', 'bito', 'noya'].flatMap((who) => { const n = letterOf('바트', { bowls: [{ who, ok: true }] }); return [n.tail, n.from, ...n.text]; });
  assert.equal(gone([...notes, ...ALL.filter((o) => !o.pic).map((o) => o.dish), ...Object.keys(LINES).filter((w) => !['assist', 'harin', 'minjae'].includes(w)).flatMap((w) => Object.values(LINES[w]))].join(''), pen), ''); assert.equal(gone([...ASCII.filter((c) => /[A-Za-z0-9 ,.!?'-]/.test(c)), ...MN], pen), '');
});
test('손글씨로 적을 수 있다고 한 글자는 두 글꼴에 정말로 있고, 드문 글자만 이름 글꼴을 부른다', () => {
  const pen = charsOf('pen.woff2'), name = charsOf('name.woff2'), all = []; for (const [a, z] of [[0x20, 0x24F], [0x400, 0x52F], [0x1E00, 0x1EFF], [0x2010, 0x2030], [0xAC00, 0xD7A3]]) for (let c = a; c <= z; c++) all.push(String.fromCodePoint(c)); const can = all.filter(penned);
  assert.ok(can.length > 1400); assert.equal(can.filter((c) => !pen.has(c) && !name.has(c)).join(''), ''); assert.equal(can.filter((c) => rare(c) === pen.has(c)).join(''), ''); assert.equal([...pen, ...name].filter((c) => !penned(c)).join(''), ''); assert.equal(gone(hangul(code('bake/names.txt')), new Set(can)), '');
  for (const n of ['바트', '뭉흐바트에르데네', 'Бат', 'Мөнх-Эрдэнэ', 'Bat-Erdene', 'Nguyễn Văn An', 'José', 'Müller', 'Łukasz', 'Әлия', 'O’Brien']) assert.ok(byHand(n), n); for (const n of ['王伟', 'अनिल', 'محمد', '바트王']) assert.ok(!byHand(n), n); assert.deepEqual(['Bat', 'Бат', '민재', '유주', '바트', 'José', '王伟'].map(rare), [false, false, false, false, true, true, false]);
});
test('흰 부엌은 이름의 글자가 다 있는 글꼴을 고르고, 한 글자라도 없으면 통째로 기기의 글꼴로 적는다', () => {
  // 글자마다 그려지는 자리. 두 글꼴 어디에도 없으면 기기가 대신 그려 글꼴을 비운 것과 같아진다. 「우연」은 기기의 글꼴과 너비만 같다
  const has = { suit: /[가-힣]/, inter: /[A-Za-zА-яӨөҮүé]/, full: /[가-힣쟝뷁]/, 우연: /[가-힣]/ }, small = /[쟝뷁]/, box = (c, f) => (f && has[f].test(c) && !(small.test(c) && f !== 'full') ? [f === '우연' ? 92 : 80, f] : [92, '기기']).join(), pick = (name, fonts = ['suit', 'inter', 'full']) => printOf(name, fonts, box);
  assert.equal(pick('바트'), '"suit","suit"'); assert.equal(pick('쟝뷁'), '"suit","full"'); assert.equal(pick('José'), '"inter","suit"'); assert.equal(pick('바트 Bat-2'), '"inter","suit"'); assert.equal(pick('Мөнх-Эрдэнэ'), '"inter","suit"'); assert.equal(pick('바트', ['우연']), '"우연","우연"');
  for (const n of ['王伟', 'Nguyễn', '바트王', 'अनिल']) assert.equal(pick(n), 'plain', n); assert.equal(pick('쟝뷁', ['suit', 'inter']), 'plain'); assert.equal(pick('바트', []), 'plain');
});
test('긴 이름은 빈칸에서 두 줄로 나누고, 글자를 빠뜨리거나 깨뜨리지 않으며, 같은 크기로 종이 안에 적는다', () => {
  for (const type of [false, true]) for (const name of ['바트', 'Nguyễn Văn An', 'Ari🌸 Munkherdene', '🌻Sofia Rodriguez', '𠮷田 美咲子', 'Мөнхбаярсайхан Батбаяр', 'José Bartholomew Featherstonehaugh', 'Энхболдбаатарсүрэн', '가'.repeat(40)]) {
    const put = [], px = () => Number(/([\d.]+)px/.exec(g.font)[1]), g = { font: '', measureText: (t) => ({ width: [...t].length * px() * 0.6 }), fillText: (t, x, y) => put.push({ t, x, y, s: px(), end: x + [...t].length * px() * 0.6 }) }, it = letterOf(name, { bowls: [{ who: type ? 'harin' : 'mongle', ok: true }] }, type);
    Wall.prototype.letter.call({}, g, { ...it, hand: type ? '"Inter"' : 'pen', type }, 200, (x) => 100 + 200 * x, (z) => -200 * z); const at = put.findIndex((q) => q.t === it.tail), head = put.slice(0, at);
    assert.equal(head.map((q) => q.t).join(' '), name); assert.ok(head.length <= 2); assert.equal(new Set(put.slice(0, at + 1).map((q) => q.s)).size, 1, name); for (const q of put) assert.ok(q.x >= 18.9 && q.end <= 181.1, name + ' ' + q.t); assert.deepEqual(put.slice(at + 1).map((q) => q.t), [...it.text, it.from]);
  }
});

const game = code('game.mjs');
test('그림판의 크기를 바꾼 자리에서 곧바로 다시 그린다. 걸음 안에서 바꿨으면 그 걸음이 이어서 그린다', () => {
  const fits = [...game.matchAll(/\bfit\([^()]*\);(.{0,11})/g)].map((m) => m[1]); assert.ok(fits.length >= 2); for (const f of fits) assert.equal(f, ' repaint();');
  assert.match(game, /const repaint = \(\) => \{ if \(!stood \|\| walking\) return; scene\.st\.zoom\(scene\.near\.x, scene\.nearAt\); draw\(0\); \};/); assert.match(game, /walking = true; sized\(\); walking = false;/); const walk = /const frame = .*/.exec(game)[0]; assert.ok(walk.indexOf('ease(dt)') > 0 && walk.indexOf('ease(dt)') < walk.indexOf('draw(dt)'));
});
test('손님은 팻말의 글꼴만 기다리고, 벽에만 쓰는 큰 글꼴은 기다리지 않는다', () => {
  assert.match(game, /pen = \(\) => \(hand \?\?= level \? Promise\.resolve\(\) : face\('KT Pen', 'pen', \{\}\)\)/); assert.equal(game.match(/'moru' \? pen\(\) : null/g).length, 2); assert.match(game, /Promise\.race\(\[naming\(\), late\]\), Promise\.race\(\[inks\(\), late\]\)/);
});
test('그림판을 잃고 다시 열 때도 앱이 건넨 것을 하나도 빠뜨리지 않는다', () => {
  const given = /async function sit\(el, undo, \{ (.*) \} = \{\}\)/.exec(game)[1].split(/, (?=\w+ = )/).map((s) => /^\w+/.exec(s)[0]), again = /async function revive\(\)[\s\S]*?await mount\(el, \{ (.*?) \}\); return;/.exec(game)[1]; assert.ok(given.includes('me') && given.length > 12, given.join(' '));
  for (const k of given) assert.match(again, new RegExp(`(?:^|, )${k}(?:,|:|$)`), k);
});
