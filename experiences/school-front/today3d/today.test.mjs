// 오늘의 하루 입체판 시험: 문장 찾기, 들린 말 맞추기, 자막 글, 마이크 다루기, 목소리 시각, 구운 팩.
// node --test experiences/school-front/today3d/today.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {sylOf, keyOf, packOf, acceptOf, matchHeard, bestHeard, sayUpTo, wordSpans, changeOf, T3, caption} from './core.mjs';
import {endReason, textOf, createHearing, canHear} from './hearing.mjs';
import {frameCovered} from './today.mjs';
import {SAY} from '../../world-front/says.mjs';
import {soundSpots} from '../../synk-world-app/world-pronunciation.mjs';
import {callLabel} from '../school-flow.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = p => readFileSync(path.join(HERE, p));
const json = p => JSON.parse(read(p).toString('utf8'));

test('문장 열쇠와 음절', () => {
  assert.deepEqual(sylOf('다음 정류장에서 내려요.'), [...'다음정류장에서내려요']);
  assert.equal(keyOf('  이거  얼마예요? '), '이거 얼마예요');
  assert.equal(keyOf('다음 정류장에서 내려요.'), keyOf('다음 정류장에서 내려요'));
});

test('구운 문장 찾기: 문장부호와 빈칸이 달라도 같은 문장, 이상한 줄은 버린다', () => {
  const index = {packs: {'다음 정류장에서 내려요.': {id: 'get-off-next-stop', syl: [...'다음정류장에서내려요'], groups: [{rule: 'rn', written: '정류장에서', sound: '정뉴장에서', cells: [{i: 3, to: '뉴'}, {i: 99, to: '뉴'}]}]}}};
  const p = packOf(index, '다음 정류장에서  내려요');
  assert.equal(p.id, 'get-off-next-stop');
  assert.deepEqual(p.groups[0].cells, [{i: 3, to: '뉴'}]);            // 글자 밖 칸은 거른다
  assert.equal(packOf(index, '도서관이 어디에 있는지 아세요?'), null);
  assert.equal(packOf({packs: {'안녕하세요.': {id: '../x', syl: [...'안녕하세요']}}}, '안녕하세요.'), null);   // 경로가 될 수 없는 id
  assert.equal(packOf({packs: {'안녕하세요.': {id: 'hello', syl: [...'안녕하세']}}}, '안녕하세요.'), null);    // 글자 수가 다르면 그리지 않는다
  assert.equal(packOf(null, '안녕하세요.'), null);
});

test('들린 말 맞추기: 소리 글자, 건너뛴 글자, 숫자', () => {
  const syl = sylOf('다음 정류장에서 내려요.'), acc = acceptOf(syl, [{cells: [{i: 3, to: '뉴'}]}]);
  assert.deepEqual(matchHeard(acc, '다음 정뉴장에서 내려요'), [...Array(10).keys()]);
  assert.deepEqual(matchHeard(acc, '다음 정류장에서'), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(matchHeard(acc, '다음 정거장에서 내려요'), [0, 1, 2, 4, 5, 6, 7, 8, 9]);   // 못 들은 「류」만 비고 뒤는 켜진다
  assert.deepEqual(matchHeard(acc, ''), []);
  const t = sylOf('내일 오후 세 시에 만나요.');
  assert.equal(matchHeard(acceptOf(t), '내일 오후 3시에 만나요').length, t.length);
  const one = sylOf('한 잔 더 주세요.');
  assert.equal(matchHeard(acceptOf(one), '1잔 더 주세요').length, one.length);
  const bag = sylOf('봉투 하나 주세요.');   // 두 글자 고유어 수를 숫자 하나로 받아 적어도 두 글자가 다 켜진다
  assert.deepEqual(matchHeard(acceptOf(bag), '봉투 1 주세요'), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(matchHeard(acceptOf(bag), '봉투 하나 주세요'), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(bestHeard(acc, ['다음', '다음 정류장']), [0, 1, 2, 3, 4]);
});

test('들린 데까지 띄어 적기와 소리 바뀐 글자', () => {
  assert.equal(sayUpTo('다음 정류장에서 내려요.', 4), '다음 정류장');
  assert.equal(sayUpTo('다음 정류장에서 내려요.', 9), '다음 정류장에서 내려요');
  assert.deepEqual(wordSpans('저는 수진이에요.'), [[0, 2], [2, 7]]);
  const syl = sylOf('저는 수진이에요.');
  assert.deepEqual(changeOf(syl, {cells: [{i: 4, to: '니'}, {i: 3, to: '지'}]}), {from: '진이', to: '지니'});
});

test('자막 글: 세 언어가 다 있고, 조사가 맞고, 내부 기호를 쓰지 않는다', () => {
  const name = callLabel('언니'), bare = callLabel('');
  const all = [];
  for (const [k, v] of Object.entries(T3)) {
    const vals = typeof v === 'function' ? [v(name), v(bare), v('다음 정류장에서 내려요')].filter(x => typeof x === 'object') : [v];
    for (const o of vals) { assert.ok(o.ko && o.en && o.mn, `${k} 세 언어`); all.push(o.ko, o.en, o.mn); }
  }
  for (const s of all) assert.doesNotMatch(s, /[·—]/, s);
  assert.equal(T3.changes('류', '뉴'), '「류」가 「뉴」로 바뀌어요');
  assert.equal(T3.changes('합', '함'), '「합」이 「함」으로 바뀌어요');
  assert.equal(T3.follow(name).ko, '서하 언니를 따라 말해요');
  assert.equal(T3.first(bare).ko, '서하가 먼저 말해요');
  assert.equal(T3.soundsLike('정류장에서', '정뉴장에서').ko, '「정류장에서」는 「정뉴장에서」로 소리 나요');
  assert.equal(T3.left(3).ko, '세 글자 남았어요');
  assert.deepEqual(caption(T3.speak, T3.cloud, 'mn'), {big: '이제 말해 보세요', small: T3.cloud.mn, smallLang: 'mn'});
});

test('마이크: 끝난 까닭과 받은 글', () => {
  assert.equal(endReason('not-allowed'), 'not_granted');
  assert.equal(endReason('network'), 'unavailable');
  assert.equal(endReason('no-speech'), 'quiet');
  assert.equal(endReason('aborted'), 'stopped');
  const r = (final, ...alts) => Object.assign(alts.map(t => ({transcript: t})), {isFinal: final});
  // 조각을 이은 글이 먼저, 그다음 조각마다 2 · 3순위를 이은 글, 마지막 조각, 가장 긴 조각
  assert.deepEqual(textOf([r(true, '다음 정류장에서'), r(false, ' 내려', ' 내러')]), {text: '다음 정류장에서 내려', alternatives: ['다음 정류장에서 내러', '내려', '다음 정류장에서']});
  assert.deepEqual(textOf([r(true, '봉투 하나', '봉투 1'), r(false, ' 주세요')]), {text: '봉투 하나 주세요', alternatives: ['봉투 1 주세요', '주세요', '봉투 하나']});   // 확정된 조각의 2순위도 넘긴다
  assert.deepEqual(textOf([r(false, '다음 정류')]), {text: '다음 정류', alternatives: []});
  assert.deepEqual(textOf([]), {text: '', alternatives: []});
  // 안드로이드 크롬처럼 조각마다 지금까지 한 말을 다시 담아 와도 마지막 조각으로 문장 끝까지 켜진다
  const stop = acceptOf(sylOf('다음 정류장에서 내려요.'), [{cells: [{i: 3, to: '뉴'}]}]);
  const dup = textOf([r(true, '다음'), r(true, '다음 정류장'), r(false, '다음 정류장에서 내려요')]);
  assert.equal(dup.text, '다음 다음 정류장 다음 정류장에서 내려요');
  assert.ok(dup.alternatives.includes('다음 정류장에서 내려요'));
  assert.deepEqual(bestHeard(stop, [dup.text, ...dup.alternatives]), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(canHear({}), false);
});

test('마이크: 열기, 거절, 멈추기', async () => {
  class Rec {
    constructor() { Rec.last = this; }
    start() { setTimeout(() => (Rec.fail ? this.onerror?.({error: Rec.fail}) : this.onstart?.()), 1); }
    stop() { setTimeout(() => this.onend?.(), 1); }
    abort() { this.onend?.(); }
  }
  const ends = [], texts = [];
  let h = createHearing({win: {SpeechRecognition: Rec}, onText: t => texts.push(t.text), onEnd: why => ends.push(why)});
  assert.equal(await h.start(), 'cloud');
  assert.equal(Rec.last.lang, 'ko-KR'); assert.equal(Rec.last.interimResults, true);
  Rec.last.onresult({results: [Object.assign([{transcript: '안녕하세요'}], {isFinal: true})]});
  assert.deepEqual(texts, ['안녕하세요']);
  await h.stop(); assert.deepEqual(ends, ['stopped']); assert.equal(h.active(), false);
  Rec.fail = 'not-allowed';
  await assert.rejects(h.start(), e => e.code === 'not_granted');
  assert.equal(h.blocked, true);
  await assert.rejects(h.start(), e => e.code === 'not_granted');     // 막은 뒤에는 다시 묻지 않는다
  Rec.fail = null;
  h = createHearing({win: {webkitSpeechRecognition: Rec}, onEnd: why => ends.push(why)});
  await h.start(); h.abort(); assert.equal(ends.at(-1), 'stopped');
});

test('목소리: 학교 사본은 앞면 녹음과 같고, 글자마다 시각이 있다', () => {
  const times = json('say/times.json');
  const front = path.join(HERE, '../../world-front/assets/say');
  for (const [text, id] of Object.entries(SAY)) {
    assert.ok(read(`say/${id}.mp3`).equals(readFileSync(path.join(front, `${id}.mp3`))), `${id}.mp3 사본`);
    const tm = times[id], n = sylOf(text).length;
    assert.ok(tm, `${id} 시각`); assert.equal(tm.at.length, n, `${id} 글자 수`);
    tm.at.forEach((v, i) => { assert.ok(Number.isFinite(v) && v >= 0, `${id} ${i}`); if (i) assert.ok(v > tm.at[i - 1], `${id} 차례 ${i}`); });
    assert.ok(tm.len > tm.at.at(-1), `${id} 끝`);
  }
  assert.equal(readdirSync(path.join(HERE, 'say')).filter(f => f.endsWith('.mp3')).length, Object.keys(SAY).length);
});

// 드라마 시범판 사본의 esbuild 원천 경로 주석(이 PC 임시 폴더 경로)은 공개 빌드가 빼는 것과 같이 빼 둔다(tools/build-world-app-public.mjs).
test('덮임: 학교 틀 한가운데를 학교 창이 아닌 다른 창이 덮을 때만 덮였다고 본다', () => {
  const school = {name: 'school-layer'}, other = {name: 'learn-soon'};
  const frame = hit => {
    const fe = {getBoundingClientRect: () => ({left: 10, top: 20, width: 100, height: 200}), closest: s => (s === 'dialog' ? school : null)};
    fe.ownerDocument = {elementFromPoint: (x, y) => { assert.deepEqual([x, y], [60, 120]); return typeof hit === 'function' ? hit(fe) : hit; }};
    return fe;
  };
  const inside = box => ({closest: s => (s === 'dialog' ? box : null)});
  assert.equal(frameCovered(frame(fe => fe)), false, '틀 자신이 맞으면 덮이지 않았다');
  assert.equal(frameCovered(frame(inside(school))), false, '학교 창 안의 다른 요소(닫기 단추 등)는 덮임이 아니다');
  assert.equal(frameCovered(frame(inside(other))), true, '맨 위에 뜬 다른 창(안내, 앱 판)이 맞으면 덮였다');
  assert.equal(frameCovered(frame({closest: () => null})), false, '창 밖의 요소는 덮임으로 보지 않는다');
  assert.equal(frameCovered(frame(null)), false, '맞은 것이 없으면 덮이지 않았다');
  assert.equal(frameCovered(null), false, '틀이 없으면(맨 위 문서, 다른 출처) 덮이지 않았다');
});

test('덮이면 쉬고 걷히면 다시 그린다: 쉼은 실제 덮임으로만 정하고, 앱 화면을 열 때는 목소리와 마이크만 거둔다', () => {
  const src = read('today.mjs').toString('utf8');
  const fn = name => { const i = src.indexOf(`function ${name}(`); assert.ok(i >= 0, name); let d = 0, j = src.indexOf('{', i); for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); } return ''; };
  const tick = fn('tick'), rest = fn('rest'), wake = fn('wake');
  assert.match(tick, /if \(!visible\(\) \|\| document\.hidden\) return rest\(false\);/);
  assert.match(tick, /if \(covered\(now\)\) return rest\(true\);/, '덮이면 쉬고 다시 볼 차례를 건다');
  assert.ok(tick.indexOf('covered(now)') < tick.indexOf('raf = requestAnimationFrame(tick)'), '덮였으면 다음 그리기를 걸지 않는다');
  assert.match(tick, /if \(S\.orbRest\) \{ S\.orbRest = false; try \{ orb\?\.resume\(\); \} catch \{\} \}/, '다시 그릴 때 구도 깨운다');
  assert.match(rest, /if \(peek\) S\.peek = setTimeout\(wake, 500\);/, '덮인 동안 0.5초마다 걷혔는지 다시 본다');
  assert.match(rest, /orb\?\.pause\(\)/, '쉬는 동안 구도 쉰다');
  assert.match(wake, /clearTimeout\(S\.peek\); if \(S\.sleeping\) seenAt = -1e9;/, '쉬던 판을 깨우면 덮임을 새로 잰다');
  assert.match(src, /try \{ hid = frameCovered\(window\.frameElement\); \} catch \{ hid = false; \}/);
  const pause = src.slice(src.indexOf('pause() {'), src.indexOf('}', src.indexOf('pause() {')) + 1);
  assert.equal(pause, 'pause() { halt(); draw(); }', 'pause는 목소리와 마이크만 거두고 그리기를 끊지 않는다');
  assert.doesNotMatch(src, /parked|rouse\(/, '옛 쉼표로 되돌아가지 않는다');
  assert.match(fn('settle'), /if \(lost\) words\(T3\.cut\.ko, T3\.cutFollow\);/, '마이크를 잃으면 다시 누르면 목소리에 맞춰 켜진다고 알린다');
});

test('켜진 얼굴의 획 결은 쓰인 글자에만 둔다: 빛 그림의 마지막 장에는 소리 글자의 자리가 없다', () => {
  const src = read('scene.mjs').toString('utf8');
  assert.match(src, /float side = vI >= \$\{N\} \? 1\.0 : 0\.0;/);
  assert.match(src, /float tone = mix\(mix\(0\.92, 1\.05, smoothstep\(2\.8, 8\.0, core\)\), 1\.0, side\)/, '소리 글자는 밑 글자의 획 자국 대신 고른 1.0배');
});

test('구 사본은 드라마 시범판의 Orbloom에서 이 PC 경로 주석만 뺀 파일이다', () => {
  const drama = readFileSync(path.join(HERE, '../../drama/pilot/orbloom.mjs'), 'utf8').replace(/^\/\/ (?:\.\.\/)+[^\r\n]*(?:\r?\n)/gm, '');
  const mine = read('orbloom.mjs').toString('utf8');
  assert.equal(mine, drama);
  assert.doesNotMatch(mine, /AppData|scratchpad|q1212/);
});

test('인라인 스타일 속성과 바깥 주소를 쓰지 않는다(CSP)', () => {
  for (const f of ['today.mjs', 'core.mjs', 'hearing.mjs']) {
    const src = read(f).toString('utf8');
    assert.doesNotMatch(src, /setAttribute\(\s*['"]style['"]/, f);
    assert.doesNotMatch(src, /\sstyle=["'`$]/, f);
    assert.doesNotMatch(src, /https?:\/\//, f);
  }
});

test('파일 이름에 Windows 장치 이름(aux, con, nul, prn, com1, lpt1 따위)을 쓰지 않는다: git이 그 파일을 올리지 못한다', () => {
  const bad = [], walk = d => { for (const e of readdirSync(d, {withFileTypes: true})) { if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i.test(e.name)) bad.push(path.relative(HERE, path.join(d, e.name))); if (e.isDirectory()) walk(path.join(d, e.name)); } };
  walk(HERE);
  assert.deepEqual(bad, []);
  assert.match(read('scene.mjs').toString('utf8'), /strip\('shade\.webp', T\.aux\)/, '장면은 비친 자리와 그림자를 shade.webp에서 읽는다');
});

test('synk.im에 나가는 입체판 파일(시험과 문서 밖)의 글과 주석에 AI 이름을 쓰지 않는다: 공개 점검이 막는다', () => {
  const bad = [], walk = d => { for (const e of readdirSync(d, {withFileTypes: true})) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(mjs|js|css|json|html)$/.test(e.name) && !/\.test\.mjs$/.test(e.name) && /fable|claude|gpt|gemini|opus|sonnet|openai|anthropic|카본|제미나이|페이블|클로드/i.test(readFileSync(p, 'utf8'))) bad.push(path.relative(HERE, p)); } };
  walk(HERE);
  assert.deepEqual(bad, []);
});

test('오늘의 문장이 없고 오늘 추천이 첫 레슨인 학생에게는 그 레슨의 첫 인사를 세운다: 구운 팩이 있고, 뜻은 WORLD 생활 한국어의 것과 같다', () => {
  const app = readFileSync(path.join(HERE, '../school-app.mjs'), 'utf8');
  const m = /const T3_FIRST=Object\.freeze\(\{before:'',mark:'([^']+)',after:'',en:'([^']+)',mn:'([^']+)'\}\),T3_FIRST_LESSON='([^']+)';/.exec(app);
  assert.ok(m, '첫 인사 줄(T3_FIRST)과 그 레슨(T3_FIRST_LESSON)이 있다');
  assert.match(app, /const t3Line=d=>d\?\.line\?\.mark\?d\.line:S\.plan\?\.selected\?\.lessonId===T3_FIRST_LESSON\?T3_FIRST:null;/, '오늘의 문장이 있으면 그 문장, 없으면 오늘 추천이 첫 레슨일 때만 첫 인사, 그 밖에는 없음(종이 책상)');
  assert.match(app, /const l=t3Line\(d\);if\(t3Off\|\|!T3\?\.loaded\|\|!l\|\|[^;]*;return T3\.m\.todayPack\(T3\.loaded,l\.mark\)/, '입체판은 t3Line으로 팩을 고르고, 줄이 없으면 세우지 않는다');
  assert.match(app, /gloss=other\?String\(t3Line\(d\)\?\.\[S\.lang\]\|\|''\):''/, '쉬는 자막의 뜻도 같은 줄에서 읽는다');
  const life = readFileSync(path.join(HERE, '../../synk-world-app/life-content.mjs'), 'utf8');
  assert.ok(life.includes(`lesson('${m[4]}', 'expressions', '첫 인사 세 마디'`), '그 레슨이 첫 레슨 「첫 인사 세 마디」다');
  assert.ok(life.includes(`expression('greet-hello', '${m[1]}'`), '첫 인사는 그 레슨의 첫 표현이다');
  const lang = readFileSync(path.join(HERE, '../../synk-world-app/life-content-lang.mjs'), 'utf8');
  assert.ok(lang.includes(`'${m[1]}':{en:'${m[2]}',mn:'${m[3]}'}`), 'WORLD 생활 한국어의 영어 · 몽골어 뜻과 같다');
  const idx = JSON.parse(read('packs/index.json').toString('utf8')), id = (idx.packs || idx)[m[1]]?.id;
  assert.ok(id, '구운 문장 목록에 있다');
  for (const kind of ['phone', 'pc']) assert.ok(existsSync(path.join(HERE, 'packs', kind, id, 'scene.json')), `${kind} 팩이 있다`);
});

const PACKS = path.join(HERE, 'packs');
test('구운 팩: 모든 녹음 문장이 휴대폰과 PC로 있고, 소리 칸이 발음 규칙과 맞고, 크기가 정해진 안이다', {skip: !existsSync(path.join(PACKS, 'index.json'))}, () => {
  const index = json('packs/index.json');
  let total = 0;
  for (const kind of ['phone', 'pc']) { const p = path.join(PACKS, kind, 'plate.webp'); assert.ok(existsSync(p), `${kind} 거리 사진`); total += statSync(p).size; }
  for (const [text, id] of Object.entries(SAY)) {
    const p = packOf(index, text); assert.ok(p, `${text} 팩`); assert.equal(p.id, id);
    const spots = soundSpots(text);
    assert.equal(p.groups.length, spots.length, `${text} 소리 묶음 수`);
    p.groups.forEach((g, k) => { assert.equal(g.written, spots[k].written); assert.equal(g.sound, spots[k].sound); assert.ok(g.cells.length >= 1); });
    for (const kind of ['phone', 'pc']) {
      const dir = path.join(PACKS, kind, id); assert.ok(existsSync(path.join(dir, 'scene.json')), `${id} ${kind}`);
      const scene = JSON.parse(readFileSync(path.join(dir, 'scene.json'), 'utf8'));
      assert.equal(scene.n, p.syl.length, `${id} ${kind} 글자 수`);
      for (const f of ['mesh.bin', 'amb.webp', 'light.webp', 'wet.webp', 'shade.webp', 'refl.webp']) assert.ok(existsSync(path.join(dir, f)), `${id} ${kind} ${f}(장면이 읽는 파일)`);
      for (const f of readdirSync(dir)) { const size = statSync(path.join(dir, f)).size; assert.ok(size < 10 * 1024 * 1024, `${id}/${f} 크기`); total += size; }
    }
  }
  assert.ok(total < 32 * 1024 * 1024, `팩 전체 ${(total / 1048576).toFixed(1)}MB`);
});
