// 미리 서울 새 한글 주의 하루 자료 (2026-12-15)
// 낱자를 가르치는 차례, 읽을 수 있는 낱말만 나오는지, 그림과 목소리와 뜻이 다 있는지, 고르기가 첫 글자만으로 풀리지 않는지를 본다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as D from '../experiences/mongle-app/week-days.mjs';
import { COPY, OWN } from '../experiences/mongle-app/week-copy.mjs';
import { assemble, isSyllable, join, split, strokesOf, typedAt, unshift } from '../experiences/mongle-app/lib/compose.mjs';
import { KEYS } from '../experiences/mongle-app/keys.mjs';
import { cardOf, fromCyrillic, fromLatin, searchNames, TABLES } from '../experiences/mongle-app/lib/names.mjs';

const APP = new URL('../experiences/mongle-app/', import.meta.url);
const LANGS = ['mn', 'en'], DAYS = [1, 2, 3, 4, 5, 6, 7];
const each = (f) => { for (const day of DAYS) for (const lang of LANGS) f(day, lang, D.stepsOf(day, lang)); };
const words = (text) => text.split(' ').map((w) => [...w].filter(isSyllable).join('')).filter(Boolean);
const fileOf = (w) => [...w].map((c) => c.codePointAt(0).toString(36)).join('');

// 날마다 새로 배우는 낱자(설계 문서의 표와 같다). _는 받침. 받침 ㅁ은 첫소리와 같은 소리라 따로 세지 않는다
const ORDER = {
  1: { mn: 'ㅁ ㅗ _ㅇ ㄱ _ㄹ ㅡ ㅏ ㄴ', en: 'ㅁ ㅏ _ㅇ ㄱ ㅗ ㅡ _ㄹ ㄴ' }, // 몽골 화면은 몽골, 영어 화면은 망고부터 읽는다
  2: 'ㅅ ㅓ ㅇ ㅜ ㅂ _ㄴ ㅋ ㅣ ㄹ',
  3: 'ㅎ ㅌ ㅔ ㅐ _ㄱ ㅍ ㅊ',
  4: '_ㅂ ㅈ ㄷ ㅑ ㅕ ㅛ ㅠ _ㅅ',
  5: 'ㅉ ㅃ ㄲ ㄸ ㅆ _ㅊ _ㅈ _ㄷ',
  6: 'ㅝ ㅘ ㅟ ㅢ ㅚ ㅙ ㅞ',
  7: 'ㅖ ㅒ _ㄲ',
};

test('날마다 정한 낱자를 정한 차례로 한 번씩 새로 만난다', () => {
  each((day, lang) => {
    const before = D.knownBefore(day, 0, lang), after = D.knownBefore(day + 1, 0, lang);
    const fresh = [...after].filter((u) => !before.has(u));
    assert.deepEqual(fresh, (ORDER[day][lang] ?? ORDER[day]).split(' '), `Day ${day} ${lang}`);
    assert.ok(fresh.length <= 9, `Day ${day}에 새 낱자가 너무 많다`);
  });
  // 첫소리 열아홉, 가운뎃소리 스물하나가 다 나온다
  const all = D.knownBefore(8, 0, 'mn');
  for (const j of 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ') assert.ok(all.has(j), `${j}를 가르치지 않는다`);
});

test('한글 지도의 49글자가 한 주 안에 저마다 한 번 이상 나온다', () => {
  const map = JSON.parse(fs.readFileSync(new URL('../strata/hangul.json', import.meta.url), 'utf8')).letters;
  assert.equal(map.length, 49);
  for (const lang of LANGS) {
    const seen = new Set();
    for (const day of DAYS) for (const s of D.stepsOf(day, lang)) for (const w of [...D.wordsIn(s), ...(s[0] === 'turn' ? s[1].cells.map(([, to]) => to) : [])]) {
      D.atlasUnits(w).forEach((u) => seen.add(u));
      for (const [id, letter, kind] of map) if (kind !== 'final' && letter === w) seen.add(`ko.hangul.${id}`);
    }
    assert.deepEqual(map.filter(([id]) => !seen.has(`ko.hangul.${id}`)).map(([, letter, kind]) => `${letter} ${kind}`), [], lang);
  }
});

test('스스로 읽거나 치라는 낱말에는 배운 낱자만 있다', () => {
  each((day, lang, steps) => steps.forEach((step, k) => {
    const [kind, d] = step, known = new Set([...D.knownBefore(day, k, lang), ...D.teaches(step)]);
    const texts = [...D.wordsIn(step), ...(kind === 'hear' ? d.options : []), ...(kind === 'morning' ? Object.keys({ ...d.fresh, ...d.again }) : []), ...(kind === 'puff' ? d.pair : []), ...(d.friend ? words(d.friend) : [])];
    for (const w of texts) for (const u of D.unitsOfWord(w)) assert.ok(known.has(u), `Day ${day} ${lang} ${kind} 「${w}」의 ${u}를 아직 배우지 않았다`);
    if (kind === 'ladder') d.pieces.flat().forEach((j) => assert.ok(known.has(j) || known.has(`_${j}`), `Day ${day} 글쇠 ${j}`));
  }));
});

test('맨 위 줄의 칸 수가 걸음 수와 맞고, 걸음은 앱이 아는 꼴이다', () => {
  const KINDS = ['morning', 'decode', 'write', 'swap', 'turn', 'puff', 'link', 'stops', 'rows', 'what', 'hear', 'ladder', 'read', 'reply', 'called', 'street', 'rest', 'name', 'close'];
  each((day, lang, steps) => {
    assert.equal(D.partsOf(day, lang).reduce((a, b) => a + b, 0), steps.length, `Day ${day} ${lang}`);
    steps.forEach(([kind]) => assert.ok(KINDS.includes(kind), kind));
    assert.equal(steps.at(-1)[0], 'close');
    assert.ok(steps.some(([kind, d]) => kind === 'rest' || d.rest), `Day ${day}에 쉬는 자리가 없다`);
  });
});

test('「절반 끝」이라고 말하는 쉼 자리에서 맨 위 줄도 딱 절반의 칸이 찬다', () => {
  each((day, lang, steps) => {
    const parts = D.partsOf(day, lang), at = steps.findIndex(([kind, d]) => kind === 'rest' || d.rest);
    let sum = 0;
    const ends = parts.map((p) => (sum += p));
    assert.equal(ends.indexOf(at + 1) + 1, parts.length / 2, `Day ${day} ${lang}: 쉼 자리가 ${parts.length}칸 가운데 ${ends.indexOf(at + 1) + 1}칸째 끝`);
  });
});

test('친구가 나오는 걸음은 다섯 친구 가운데 하나이고, 얼굴 그림과 이름 소리가 있다', () => {
  assert.deepEqual(Object.keys(D.FRIENDS).sort(), ['bito', 'mongle', 'noya', 'solio', 'yuzu']);
  each((day, lang, steps) => steps.forEach(([kind, d]) => {
    const who = [d?.who, ...(d?.asks ?? []).map((a) => a[2])].filter(Boolean);
    who.forEach((id) => assert.ok(D.FRIENDS[id], `Day ${day} ${lang} ${kind}: ${id}`));
  }));
  for (const [id, name] of Object.entries(D.FRIENDS)) {
    assert.ok(fs.existsSync(new URL(`assets/img/f-${id}.webp`, APP)), `얼굴 ${id}`);
    assert.ok(fs.existsSync(new URL(`assets/voice/${fileOf(name)}.mp3`, APP)), `이름 소리 ${name}`);
    for (const l of LANGS) assert.ok(COPY[l].friends[id], `${l} 이름 ${id}`);
  }
  assert.ok(fs.existsSync(new URL('assets/img/f-both.webp', APP)), '두 튜터 얼굴');
  // 마린과 까몽은 12월 15일에 퇴역했다
  const src = ['week.mjs', 'week-steps.mjs', 'week-days.mjs', 'week-copy.mjs', 'lib/course.mjs'].map((f) => fs.readFileSync(new URL(f, APP), 'utf8')).join('\n');
  assert.doesNotMatch(src, /kkamong|marin|까몽|마린|Камон|Марин/i);
});

test('첫 4분 안에 낱말 하나를 통째로 읽고 스스로 짓는다', () => {
  for (const lang of LANGS) {
    const [a, b] = D.stepsOf(1, lang);
    assert.equal(a[0], 'decode'); assert.equal(b[0], 'write');
    assert.equal(a[1].word, D.signOf(1, lang)); assert.equal(b[1].word, a[1].word);
  }
});

test('낱말마다 두 언어의 뜻이 있고, 그림과 목소리 파일이 있다', () => {
  const heard = new Set(Object.values(D.SOUND));
  each((day, lang, steps) => steps.forEach(([kind, d]) => {
    const seen = [...D.wordsIn([kind, d]), ...(d.options ?? []), ...(d.words ?? []), ...(d.pair ?? []), ...(kind === 'morning' ? Object.keys({ ...d.fresh, ...d.again }) : [])].flatMap(words);
    for (const w of seen) { assert.ok(D.WORDS[w], `「${w}」의 뜻이 없다`); for (const l of LANGS) D.WORDS[w][l].forEach((x) => assert.ok(x, `「${w}」 ${l}`)); heard.add(w); }
    if (d.friend) words(d.friend).forEach((w) => heard.add(w));
    if (kind === 'turn') d.cells.forEach(([, to]) => { if (isSyllable(to)) heard.add(to); });
    const pics = kind === 'morning' ? Object.values({ ...d.fresh, ...d.again }) : kind === 'ladder' && d.pic !== 'gallery' ? [d.from, ...d.to] : d.pic ? [d.pic] : [];
    pics.forEach((p) => assert.ok(D.PICS[p], `그림 ${p}가 표에 없다`));
    if (d.pic === 'gallery') [d.from, ...d.to].forEach((w) => assert.ok(fs.existsSync(new URL(`assets/img/art-${D.ART[w]}.webp`, APP)), `액자 그림 ${w}`));
    // 한 글자씩 바꿔 가다 다른 글쇠를 눌러도 소리가 난다
    if (kind === 'ladder') { let cur = d.from; d.to.forEach((to, i) => { const a = split(cur), slot = split(to).findIndex((j, x) => j !== a[x]); assert.equal(split(to).filter((j, x) => j !== a[x]).length, 1, `${cur} → ${to}`); d.pieces[i].forEach((j) => { const ps = [...a]; ps[slot] = j; heard.add(join(...ps)); }); assert.ok(d.pieces[i].includes(split(to)[slot])); cur = to; }); }
  }));
  for (const [name, p] of Object.entries(D.PICS)) assert.ok(fs.existsSync(new URL(`assets/img/${p.src}.webp`, APP)), `그림 파일 ${name}`);
  for (const w of heard) assert.ok(fs.existsSync(new URL(`assets/voice/${fileOf(w)}.mp3`, APP)), `목소리 ${w}`);
});

test('네 개 가운데 고르기는 첫 글자만 보고 풀 수 없고, 네 소리가 다 다르다', () => {
  const check = (right, list, lang, where) => {
    const said = [right, ...list].map((w) => D.soundOf(w, lang));
    assert.equal(list.length, 3, `${where} 보기 수`);
    assert.equal(new Set(said).size, 4, `${where} 같은 소리 ${said.join(' ')}`);
    assert.ok(list.some((w) => D.unitsOfWord(w)[0] === D.unitsOfWord(right)[0]), `${where} 첫 글자만으로 풀린다 ${said.join(' ')}`);
  };
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  each((day, lang, steps) => steps.forEach(([kind, d]) => {
    if (kind === 'what' || kind === 'hear') check(d.word, d.options.filter((w) => w !== d.word), lang, `Day ${day} ${kind} ${d.word}`);
    if (kind !== 'morning') return;
    const known = D.knownBefore(day, 0, lang), near = [...new Set([...Object.keys({ ...d.fresh, ...d.again }), ...D.wordsUpTo(day - 1, lang)])];
    for (const w of Object.keys({ ...d.fresh, ...d.again })) for (let n = 0; n < 20; n += 1) {
      const list = D.nearSounds(w, near, lang, known, rand);
      check(w, list, lang, `Day ${day} 아침 ${w}`);
      list.forEach((x) => D.unitsOfWord(x).forEach((u) => assert.ok(known.has(u), `${x}의 ${u}`)));
    }
  }));
});

test('아침 길은 어제 화면을 되풀이하지 않는다: 같은 낱말은 다른 그림에서 만나고, 그날 쓸 그림과도 겹치지 않는다', () => {
  each((day, lang, steps) => {
    const [kind, d] = steps[0];
    if (day === 1) { assert.notEqual(kind, 'morning'); return; }
    assert.equal(kind, 'morning');
    const place = Object.entries({ ...d.fresh, ...d.again }), today = new Set(steps.slice(1).map(([, x]) => x.pic));
    assert.ok(Object.keys(d.fresh).length >= 3 && Object.keys(d.again).length >= 2);
    assert.equal(new Set(place.map(([, p]) => p)).size, place.length, `Day ${day} 같은 그림이 두 번`);
    const past = new Map(); for (let n = 1; n < day; n += 1) D.stepsOf(n, lang).forEach(([, x]) => { if (x.word) past.set(x.word, x.pic); });
    for (const [w, p] of place) { assert.notEqual(past.get(w), p, `Day ${day} 「${w}」를 배운 그림에서 또 만난다`); assert.ok(!today.has(p), `Day ${day} 그림 ${p}를 하루에 두 번 쓴다`); }
    // 처음 보는 낱말은 앞 Day의 걸음에 나온 적이 없다
    for (const w of Object.keys(d.fresh)) for (let n = 1; n < day; n += 1) assert.ok(!D.wordsOf(n, lang).includes(w), `Day ${day} 「${w}」는 Day ${n}에 이미 읽었다`);
  });
});

test('읽는 소리가 표준 발음의 큰 변화를 따른다', () => {
  assert.equal(D.soundOf('콜라', 'en'), 'kol-la');
  assert.equal(D.soundOf('콜라', 'mn'), 'кул-ла');
  assert.equal(D.soundOf('코리아', 'en'), 'ko-ri-a');
  assert.equal(D.soundOf('샴푸', 'en'), 'sham-pu');
  assert.equal(D.soundOf('시카고', 'mn'), 'ши-ка-гу');
  assert.equal(D.soundOf('한국어', 'en'), 'han-gu-geo');
  assert.equal(D.soundOf('꽃', 'en'), 'kkot');
  // 받침이 다음 글자로 넘어가거나 콧소리로 바뀌는 낱말은 SAID에 들리는 대로 적어 둔다
  for (const w of Object.keys(D.WORDS)) {
    const ch = [...w].filter(isSyllable).map(split);
    ch.forEach((ps, i) => {
      const t = ps[2], n = ch[i + 1]?.[0];
      if (!t || !n) return;
      const moves = (n === 'ㅇ' && t !== 'ㅇ') || ('ㄴㅁ'.includes(n) && 'ㄱㄲㅋㄷㅅㅆㅈㅊㅌㅂㅍ'.includes(t)) || (n === 'ㄹ' && 'ㄴㅁㅇㄱㅂ'.includes(t)) || (n === 'ㄴ' && t === 'ㄹ') || (n === 'ㅎ' && 'ㄱㄷㅂㅈ'.includes(t));
      if (moves) assert.ok(D.SAID[w], `「${w}」는 적힌 대로 소리 나지 않는다`);
    });
  }
});

test('몽골어와 영어 화면 글이 빠짐없이 짝이 맞고, 한 자리에 한 언어만 있다', () => {
  const walk = (a, b, at) => {
    assert.equal(typeof a, typeof b, at);
    if (a && typeof a === 'object') { assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), at); for (const k of Object.keys(a)) walk(a[k], b[k], `${at}.${k}`); return; }
    if (typeof a !== 'string') return;
    assert.equal(Boolean(a), Boolean(b), `${at} 한쪽이 비었다`);
    assert.ok(!/[а-яёөү]/i.test(b), `${at} 영어 화면에 몽골 글자`);
    // 기기 화면에 라틴 글자 그대로 보이는 이름(Wi-Fi, 언어 이름 English, 브라우저 앱 이름 Chrome과 Safari)만 몽골어 화면에 그대로 둔다
    assert.ok(!/[a-z]/i.test(a.replace(/Wi-Fi|English|Chrome|Safari/g, '')), `${at} 몽골어 화면에 라틴 글자: ${a}`);
    assert.ok(!/[—–·]/.test(a + b), `${at} 줄표나 가운뎃점`);
  };
  walk(COPY.mn, COPY.en, 'COPY');
  walk(OWN.mn, OWN.en, 'OWN');
  for (const [w, x] of Object.entries(D.WORDS)) { assert.ok(!/[a-z]/i.test(x.mn[1].replace('Wi-Fi', '')), w); assert.ok(!/[а-яёөү]/i.test(x.en.join('')), w); }
});

test('걸음이 부르는 화면 글이 모두 있다', () => {
  each((day, lang, steps) => steps.forEach(([kind, d]) => {
    const T = COPY[lang], where = `Day ${day} ${kind}`;
    if (d.done && kind !== 'decode') assert.ok(T.done[d.done], `${where} done.${d.done}`);
    if (kind === 'decode' && d.say) assert.ok(T.ask[d.say], `${where} ask.${d.say}`);
    if (kind === 'decode' && !d.say) assert.equal(d.word, D.signOf(day, lang), `${where} 물음이 없는 간판은 그날의 간판뿐이다`);
    if (kind === 'turn') assert.ok(T.turn[d.say], `${where} turn.${d.say}`);
    if (kind === 'link') assert.ok(d.rule ? T.link[d.rule] : T.ask[d.say], `${where} ${d.rule ?? d.say}`);
    if (kind === 'rows') d.asks.forEach(([a, want]) => { assert.ok(T.rows[a], `${where} rows.${a}`); want.forEach((w) => assert.ok(d.rows.some(([x]) => x === w))); });
    if (['write', 'reply', 'read', 'stops'].includes(kind) && d.say) assert.ok(T[d.say], `${where} ${d.say}`);
  }));
});

test('두벌식 자판: 글쇠 서른셋이 두 겹으로 다 있고, 친 만큼만 글자가 지어진다', () => {
  assert.equal(KEYS.length, 26);
  assert.deepEqual(strokesOf('타워'), ['ㅌ', 'ㅏ', 'ㅇ', 'ㅜ', 'ㅓ']);
  assert.deepEqual(strokesOf('떡'), ['⇧', 'ㄸ', 'ㅓ', 'ㄱ']);
  assert.deepEqual(strokesOf('네, 알아요'), ['ㄴ', 'ㅔ', 'ㅇ', 'ㅏ', 'ㄹ', 'ㅇ', 'ㅏ', 'ㅇ', 'ㅛ']);
  assert.equal(unshift('ㄲ'), 'ㄱ'); assert.equal(unshift('ㄱ'), null);
  assert.deepEqual(typedAt('나 남산타워', 2), ['나', ' ', '', '', '', '']);
  assert.deepEqual(typedAt('타워', 4), ['타', '우']);
  assert.deepEqual(typedAt('타워', 5), ['타', '워']);
  assert.deepEqual(typedAt('떡', 1), ['']);
  // 배운 글쇠만으로 그날 쳐야 할 낱말을 모두 칠 수 있다
  each((day, lang, steps) => steps.forEach((step, k) => {
    if (!['write', 'reply'].includes(step[0])) return;
    const known = D.knownBefore(day, k, lang), keys = new Set([...known].map((u) => u.replace('_', '')));
    for (const w of step[1].words ?? [step[1].word]) {
      for (const s of strokesOf(w)) assert.ok(s === '⇧' || keys.has(s) || [...keys].some((x) => strokesOf(x).includes(s)), `Day ${day} 「${w}」의 ${s}`);
      assert.equal(assemble(strokesOf(w).filter((x) => x !== '⇧')).replace(/\s/g, ''), [...w].filter(isSyllable).join(''), w);
    }
  }));
});

test('내 이름: 표에 있는 이름과 없는 이름이 모두 한글로 옮겨지고, 배운 만큼만 불이 켜진다', () => {
  assert.equal(searchNames('Номин', 'mn')[0].ko, '노민');
  assert.equal(searchNames('bolormaa', 'mn')[0].ko, '볼로르마');
  assert.equal(searchNames('Emma', 'en')[0].ko, '엠마');
  assert.equal(fromCyrillic('Тэмүүлэн'), '테물렌');
  for (const n of ['Zed', 'Priyanka', 'Blake', 'Xavier', 'Бадрал', 'Очир']) { const ko = /[a-z]/i.test(n) ? fromLatin(n) : fromCyrillic(n); assert.match(ko, /^[가-힣]+$/, `${n} → ${ko}`); }
  for (const T of Object.values(TABLES)) for (const [own, ko] of T) assert.match(ko, /^[가-힣 ]+$/, own);
  // 두 낱말 이름과 붙임표 이름은 낱말마다 따로 옮기고, 대문자로 시작해도 소리가 같다
  const all3 = (q, lang) => searchNames(q, lang, 9).map((x) => x.ko);
  assert.deepEqual(all3('Emma Grace', 'en'), ['엠마 그레이스']);
  assert.ok(all3('John Kwame', 'en').includes('존 콰메'));
  assert.equal(all3('Mary-Jane', 'en')[0], '메리제인');
  for (const q of ['Бат-Очир', 'Bat-Ochir']) assert.equal(all3(q, 'mn')[0], '바트오치르');
  for (const q of ['Üjin', 'üjin']) assert.equal(all3(q, 'mn')[0], '우진');
  const day1 = D.knownBefore(2, 0, 'mn');
  assert.deepEqual(cardOf('노민', day1), [[true, true], [true, false, false]]);
  const all = D.knownBefore(8, 0, 'mn');
  for (const ko of ['볼로르마', '테물렌', '바트바야르', '사르도르', '엠마']) assert.ok(cardOf(ko, all).flat().every(Boolean), `${ko}를 첫 주 뒤에도 다 읽지 못한다`);
});

test('앱을 열 때 받는 글자 모양에 한 주의 글자가 낱자마다 나뉘어 모두 들어 있다', () => {
  const paths = JSON.parse(fs.readFileSync(new URL('assets/glyph/paths.json', APP), 'utf8'));
  const missing = new Set();
  const see = (x) => {
    if (typeof x === 'string') { for (const ch of x) if (isSyllable(ch) && paths[ch]?.length !== split(ch).length) missing.add(ch); } else if (x && typeof x === 'object') Object.entries(x).forEach(([k, v]) => { see(k); see(v); });
  };
  each((_day, _lang, steps) => see(steps));
  assert.deepEqual([...missing], []);
  assert.ok(JSON.stringify(paths).length < 160_000, '첫 화면에 받는 글자 모양이 너무 크다. build/glyph_paths.py를 본다');
});

// 기록 약속 개정안 5-4 차례 표: 하루 걷기는 걸음의 차례가 바뀌는 자리에서 판을 닫고 연다. 차례는 아침 길 → 장면 → 숙제 → 밤 정리 순으로만 바뀌고
// (한 차례가 둘로 갈라져 판이 다시 열리지 않는다), 확인하는 날은 모두 확인이며, 화면 말에 따라 달라지지 않는다
test('걸음의 차례는 아침 길, 장면, 숙제, 밤 정리 순으로만 바뀌고 확인하는 날은 모두 확인이다', () => {
  const RANK = { morning: 0, scene: 1, homework: 2, night: 3 };
  for (let day = 1; day <= 21; day += 1) {
    const orders = D.stepsOf(day, 'mn').map((_, k) => D.orderOf(day, k, 'mn'));
    assert.deepEqual(D.stepsOf(day, 'en').map((_, k) => D.orderOf(day, k, 'en')), orders, `Day ${day}: 화면 말에 따라 차례가 다르다`);
    assert.equal(D.orderOf(day, orders.length, 'mn'), null);
    if (D.DAYS[day].set) { assert.ok(orders.every((o) => o === D.DAYS[day].set), `Day ${day}`); continue; }
    orders.forEach((o, k) => {
      assert.ok(o in RANK, `Day ${day} 걸음 ${k}: ${o}`);
      if (k) assert.ok(RANK[o] >= RANK[orders[k - 1]], `Day ${day} 걸음 ${k}: ${orders[k - 1]} 뒤에 ${o}`);
    });
    const kinds = D.stepsOf(day, 'mn').map(([kind]) => kind);
    // 아침 걸음만 아침 길이고, 그날의 첫 걸음이다(Day 1은 아침 길이 없다)
    kinds.forEach((kind, k) => assert.equal(orders[k] === 'morning', kind === 'morning' || kind === 'recall', `Day ${day} 걸음 ${k}`));
    assert.equal(orders[0] === 'morning', day > 1);
    if (!D.DAYS[day].street) { assert.ok(orders.every((o) => o === 'morning' || o === 'scene'), `Day ${day}`); continue; }
    // 거리 날은 숙제와 밤 정리가 있고, 밤 정리는 밤 걸음부터다(street-days.mjs 머리의 하루 차례)
    assert.equal(D.partsOf(day, 'mn').length, 5, `Day ${day}: 거리 날의 걸음 묶음은 다섯이다`);
    assert.ok(orders.includes('homework'), `Day ${day}: 숙제가 없다`);
    assert.ok(orders.includes('night') && kinds.includes('night'), `Day ${day}: 밤 정리가 없다`);
    assert.equal(orders.indexOf('night'), kinds.indexOf('night'), `Day ${day}: 밤 정리가 밤 걸음에서 시작하지 않는다`);
    assert.ok(kinds.filter((_, k) => orders[k] === 'homework').every((kind) => ['write', 'reading', 'listen', 'chat', 'serve', 'talk'].includes(kind)), `Day ${day}: 숙제에 낯선 걸음`);
  }
});
