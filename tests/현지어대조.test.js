'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const C = require('../tools/현지어대조.js');

const 예전꼴 = [
  '[화면 글]', '1. 화가 났을 때 하는 한국어 네 마디', '2. 정말 짜증 나!', '3. 버스가 바로 내 눈앞에서 떠나 버렸다…', '[게시글]', '4. 댓글에 적어 주세요 👇',
  '---',
  '[화면 글]', '1. စိတ်ဆိုးတဲ့အခါ ပြောတဲ့ ကိုရီးယားစကား ၄ ခွန်း', '2. စိတ်ညစ်လိုက်တာ!', '3. ဘတ်စ်ကားက မျက်စိရှေ့မှာတင် ထွက်သွားတယ်…', '[게시글]', '4. ကွန်မန့်မှာ ရေးပေးပါဦး 👇',
].join('\n');

// 가짜 호출기 — 프롬프트의 [id] 줄마다 답한다. id가 3으로 끝나면 어색, 4로 끝나면 불편, 웃음 줄은 웃음까닭. 받은 id를 기록한다.
function 가짜(옵션 = {}) {
  const 받은 = [];
  const 부름 = async (model, prompt) => {
    const 줄 = [...String(prompt).matchAll(/^\[([^\]]+)\] \(([^)]*)\) (.*)$/gm)].map((m) => ({ id: m[1], 대조: m[2], 글: m[3] }));
    받은.push({ model, ids: 줄.map((x) => x.id), prompt });
    if (/문법·맞춤법/.test(prompt)) {
      return JSON.stringify({ 줄: 줄.filter((x) => !(옵션.빠짐 || []).includes(x.id)).map((x) => ({ id: x.id, 판정: x.id.endsWith('3') ? '어색' : '정상', ...(x.id.endsWith('3') ? { 문제: '어순', 고침: `${x.글}!` } : {}), ...(x.id.endsWith('4') ? { 불편: '이 나라에서 거슬린다' } : {}) })) });
    }
    return JSON.stringify({ 줄: 줄.map((x) => ({ id: x.id, 직역: `직역:${x.글}`, ...(x.대조.startsWith('웃음') ? { 웃음까닭: '글자 그대로' } : {}) })) });
  };
  return { 부름, 받은 };
}

test('예전 꼴 — 번호로 원문과 짝짓고, [구역] 줄은 장면 맥락이 된다. 수가 다르면 경고', () => {
  const r = C.예전꼴줄(예전꼴, { 이름: 'my.txt', 웃음: ['2'] });
  assert.equal(r.줄.length, 4);
  assert.deepEqual(r.줄.map((z) => z.id), ['1', '2', '3', '4']);
  assert.equal(r.줄[2].원문, '버스가 바로 내 눈앞에서 떠나 버렸다…');
  assert.equal(r.줄[3].장면, '게시글');
  assert.equal(r.줄[1].대조, '웃음');
  assert.deepEqual(r.경고, []);
  const 번호없음 = C.예전꼴줄('가\n나\n---\nA\n', {});
  assert.equal(번호없음.줄.length, 1);
  assert.match(번호없음.경고[0], /수가 달라/);
  assert.equal(C.예전꼴줄('---\n없음'), null);
});

test('판본 글 — 한국어 · 읽기 줄은 빼고, 대조 방식은 칸이 정한다(딱지 · 개그 · 해설 = 웃음)', () => {
  const 줄 = C.판본글줄({ 편: '편', 판본: 'TH', 줄: [
    { id: 'ko', 칸: '한국어', 글: '배꼽' }, { id: 'say', 칸: '읽기', 글: 'bae' },
    { id: 'tag', 칸: '딱지', 글: 'สะดือหลุด?', 원문: '배꼽이 빠진다?', 장면: '곰' }, { id: 'o1', 칸: '보기', 글: 'ขำ' }, { id: 'x', 칸: '보기', 글: 'ข', 대조: '웃음' },
  ] }, 'th.json');
  assert.deepEqual(줄.map((z) => [z.id, z.대조]), [['tag', '웃음'], ['o1', '직역'], ['x', '웃음']]);
  assert.equal(줄[0].편, '편');
  assert.equal(줄[0].판본, 'TH');
});

test('섞기 — 같은 입력이면 늘 같은 순서, 원소는 그대로. 기본 4줄 묶음(12-03), 크기를 주면 그 크기', () => {
  const a = Array.from({ length: 30 }, (_, i) => i);
  assert.deepEqual(C.섞기(a, '씨앗'), C.섞기(a, '씨앗'));
  assert.notDeepEqual(C.섞기(a, '씨앗'), a);
  assert.deepEqual([...C.섞기(a, '씨앗')].sort((x, y) => x - y), a);
  assert.equal(C.묶음크기, 4);
  assert.deepEqual(C.묶기(a).map((b) => b.length), [4, 4, 4, 4, 4, 4, 4, 2]);
  assert.deepEqual(C.묶기(a, 12).map((b) => b.length), [12, 12, 6]);
});

test('묶음 크기 읽기 — --묶음이 먼저, 다음 SYNK_LOCALCHECK_BATCH, 없으면 4. 1 이상의 정수가 아니면 멈춘다', () => {
  assert.equal(C.묶음크기읽기([], {}), 4);
  assert.equal(C.묶음크기읽기([], { SYNK_LOCALCHECK_BATCH: '' }), 4);
  assert.equal(C.묶음크기읽기([], { SYNK_LOCALCHECK_BATCH: '6' }), 6);
  assert.equal(C.묶음크기읽기(['--묶음', '2'], { SYNK_LOCALCHECK_BATCH: '6' }), 2);
  assert.equal(C.묶음크기읽기(['--묶음', '12'], {}), 12);
  for (const 값 of ['0', '-1', '1.5', 'abc', '3줄', ' ']) {
    assert.throws(() => C.묶음크기읽기(['--묶음', 값], {}), /1 이상의 정수/, 값);
  }
  assert.throws(() => C.묶음크기읽기(['--묶음'], {}), /--묶음 뒤에/);
  assert.throws(() => C.묶음크기읽기(['--묶음', '--문법만'], {}), /--묶음 뒤에/);
  assert.throws(() => C.묶음크기읽기([], { SYNK_LOCALCHECK_BATCH: '0' }), /SYNK_LOCALCHECK_BATCH는 1 이상의 정수/);
});

test('대조 — 줄마다 판정(문법 · 불편 · 역번역), 원문은 프롬프트에 없고, 웃음 줄은 웃음까닭을 받는다', async () => {
  const { 줄 } = C.예전꼴줄(예전꼴, { 웃음: ['2'] });
  const g = 가짜();
  const r = await C.대조하기({ 줄들: 줄, 언어이름: '버마어', 부름: g.부름, 문법모델: 'argon', 역모델: 'flash', 나라말: '미얀마', 금기: '- [손짓] 머리' });
  assert.deepEqual(r.줄.map((x) => x.판정), ['거름망 통과', '거름망 통과', '검수 필요', '검수 필요']);
  assert.deepEqual(r.줄[2].까닭, ['문법 어색']);
  assert.deepEqual(r.줄[3].까닭, ['불편한 표현 · 그림']);
  assert.equal(r.줄[1].웃음까닭, '글자 그대로');
  assert.match(r.줄[0].직역, /^직역:/);
  for (const 받 of g.받은) {
    assert.ok(!받.prompt.includes('버스가 바로'), '원문이 프롬프트에 실렸다');
    assert.ok(!받.prompt.includes('[화면 글]'));
  }
  assert.match(g.받은[0].prompt, /미얀마 시청자에게 불편/);
  assert.match(g.받은[0].prompt, /- \[손짓\] 머리/);
  assert.match(g.받은[0].prompt, /\(직역 · 장면: 화면 글\)/);
});

test('대조 — 답에 빠진 줄은 판정불능, 문법만이면 역번역을 안 부른다', async () => {
  const { 줄 } = C.예전꼴줄(예전꼴);
  const g = 가짜({ 빠짐: ['1'] });
  const r = await C.대조하기({ 줄들: 줄, 언어이름: '버마어', 부름: g.부름, 문법모델: 'argon', 역모델: 'flash', 문법만: true });
  assert.deepEqual(r.줄[0].까닭, ['문법 판정불능']);
  assert.equal(r.줄[1].직역, null);
  assert.equal(r.줄[1].판정, '거름망 통과');
  assert.ok(g.받은.every((x) => x.model === 'argon'));
});

test('대조 — 이전 결과가 있으면 글이 같은 줄은 잇고 바뀐 줄만 다시 묻는다(Fable이 고친 최종 판)', async () => {
  const { 줄 } = C.예전꼴줄(예전꼴);
  const 첫 = await C.대조하기({ 줄들: 줄, 언어이름: '버마어', 부름: 가짜().부름, 문법모델: 'a', 역모델: 'f' });
  const 이전 = new Map(첫.줄.map((x) => [x.id, x]));
  const 고친 = 줄.map((z) => (z.id === '3' ? { ...z, 글: 'ဘတ်စ်ကား ထွက်သွားပြီ…' } : z));
  const g = 가짜();
  const r = await C.대조하기({ 줄들: 고친, 언어이름: '버마어', 부름: g.부름, 문법모델: 'a', 역모델: 'f', 이전결과: 이전 });
  assert.equal(r.다시본줄, 1);
  assert.equal(r.이은줄, 3);
  assert.ok(g.받은.every((x) => x.ids.length === 1 && x.ids[0] === '3'));
  assert.equal(r.줄[0].이음, true);
});

// 각본 호출기 — 처리(호출, 줄)가 답 글을 돌려주거나 오류를 던진다. 층(문법 · 역) · 스키마 유무 · 받은 id를 차례로 남긴다.
function 각본(처리 = () => undefined) {
  const 받은 = [];
  const 기본답 = (호출, 줄) => (호출.층 === '문법'
    ? JSON.stringify({ 줄: 줄.map((x) => ({ id: x.id, 판정: '정상' })) })
    : JSON.stringify({ 줄: 줄.map((x) => ({ id: x.id, 직역: `직역:${x.글}` })) }));
  const 부름 = async (model, prompt, 옵션 = {}) => {
    const 줄 = [...String(prompt).matchAll(/^\[([^\]]+)\] \(([^)]*)\) (.*)$/gm)].map((m) => ({ id: m[1], 대조: m[2], 글: m[3] }));
    const 호출 = { model, 층: /문법·맞춤법/.test(prompt) ? '문법' : '역', ids: 줄.map((x) => x.id), 스키마: !!옵션.schema, prompt };
    받은.push(호출);
    const 답 = await 처리(호출, 줄, 받은);
    return 답 === undefined ? 기본답(호출, 줄) : 답;
  };
  return { 부름, 받은, 층: (이름) => 받은.filter((x) => x.층 === 이름) };
}
const 빈답오류 = () => new Error('구독 통로 실패(종료 2) — 확인 불가: 제미나이 구독 호출 실패 — agy가 빈 답을 냈다');

test('재시도 — 역번역 스키마 호출이 빈 답이면 스키마 없이 한 번 다시 물어 되살리고, 되살린 호출은 오류로 남기지 않는다', async () => {
  const { 줄 } = C.예전꼴줄(예전꼴);
  const g = 각본((호출) => { if (호출.층 === '역' && 호출.스키마) throw 빈답오류(); });
  const r = await C.대조하기({ 줄들: 줄, 언어이름: '버마어', 부름: g.부름, 문법모델: 'carbon', 역모델: 'hydrogen' });
  assert.deepEqual(r.호출오류, []);
  assert.deepEqual(r.줄.map((x) => x.판정), ['거름망 통과', '거름망 통과', '거름망 통과', '거름망 통과']);
  assert.ok(r.줄.every((x) => /^직역:/.test(x.직역)));
  const 역 = g.층('역');
  assert.deepEqual(역.map((x) => x.스키마), [true, false], '스키마 호출 하나, 스키마 없는 다시 묻기 하나');
  assert.match(역[1].prompt, /JSON 한 덩어리만 낸다/);
  assert.match(역[1].prompt, /"직역"/);
  assert.equal(역[1].model, 'hydrogen');
  assert.equal(g.층('문법').length, 1);
});

test('재시도 — 다시 물어도 빈 답이면 거기서 멈추고(묶음당 한 번) 역번역 실패를 남긴다. 빈 답이 아닌 첫 실패는 다시 묻지 않는다', async () => {
  const { 줄 } = C.예전꼴줄(예전꼴);
  const 빈 = 각본((호출) => { if (호출.층 === '역') throw 빈답오류(); });
  const r = await C.대조하기({ 줄들: 줄, 언어이름: '버마어', 부름: 빈.부름, 문법모델: 'carbon', 역모델: 'hydrogen' });
  assert.equal(빈.층('역').length, 2, '스키마 호출 + 스키마 없이 한 번 — 그 뒤는 없다');
  assert.equal(r.호출오류.length, 1);
  assert.match(r.호출오류[0], /^역번역 실패: .*빈 답/);
  assert.ok(r.줄.every((x) => x.까닭.includes('역번역 없음')));

  const 한도 = 각본((호출) => { if (호출.층 === '문법') throw new Error('429 한도'); });
  const s = await C.대조하기({ 줄들: 줄, 언어이름: '버마어', 부름: 한도.부름, 문법모델: 'carbon', 역모델: 'hydrogen' });
  assert.equal(한도.층('문법').length, 1, '한도 · 연결 실패는 다시 묻지 않는다');
  assert.deepEqual(s.호출오류, ['문법 채점 실패: 429 한도']);
  assert.ok(s.줄.every((x) => x.까닭.includes('문법 판정불능')));
});

test('재시도 — 답에서 빠진 줄(문법 판정 없음 · 빈 직역)만 모아 스키마 없이 한 번 더 묻고 합친다(묶음마다)', async () => {
  const { 줄 } = C.예전꼴줄(예전꼴);
  const g = 각본((호출, 줄들, 받은) => {
    const 처음 = 받은.filter((x) => x.층 === 호출.층 && x.ids.join() === 호출.ids.join()).length === 1 && 호출.스키마;
    if (!처음) return undefined;
    if (호출.층 === '문법') return JSON.stringify({ 줄: 줄들.filter((x) => x.id !== '2').map((x) => ({ id: x.id, 판정: x.id === '4' ? '모름' : '정상' })) });
    return JSON.stringify({ 줄: 줄들.map((x) => ({ id: x.id, 직역: x.id === '3' ? '  ' : `직역:${x.글}` })) });
  });
  const r = await C.대조하기({ 줄들: 줄, 언어이름: '버마어', 부름: g.부름, 문법모델: 'carbon', 역모델: 'hydrogen', 묶음크기: 2 });
  assert.equal(r.묶음수, 2);
  assert.equal(r.묶음크기, 2);
  assert.deepEqual(r.호출오류, []);
  assert.deepEqual(r.줄.map((x) => x.판정), ['거름망 통과', '거름망 통과', '거름망 통과', '거름망 통과']);
  assert.equal(r.줄[2].직역, `직역:${줄[2].글}`);
  const 다시 = g.받은.filter((x) => !x.스키마);
  assert.deepEqual(다시.filter((x) => x.층 === '문법').flatMap((x) => x.ids).sort(), ['2', '4'], '문법은 빠진 줄 · 쓸 수 없는 판정 줄만 다시 묻는다');
  assert.deepEqual(다시.filter((x) => x.층 === '역').flatMap((x) => x.ids), ['3'], '역번역은 빈 직역 줄만 다시 묻는다');
  assert.ok(다시.every((x) => /JSON 한 덩어리만 낸다/.test(x.prompt)));
  // 다시 묻기는 빠진 줄이 든 묶음마다 층별로 한 번뿐이다(섞인 순서와 상관없이)
  const 문법묶음 = g.받은.filter((x) => x.층 === '문법' && x.스키마).map((x) => x.ids);
  const 역묶음 = g.받은.filter((x) => x.층 === '역' && x.스키마).map((x) => x.ids);
  assert.equal(문법묶음.length, 2);
  assert.equal(다시.filter((x) => x.층 === '문법').length, 문법묶음.filter((ids) => ids.some((id) => id === '2' || id === '4')).length);
  assert.equal(다시.filter((x) => x.층 === '역').length, 역묶음.filter((ids) => ids.includes('3')).length);
});

test('재시도 — 다시 물어도 빠지면 판정불능으로 두고(되풀이 없음), 다시 묻기가 실패하면 그 오류를 남긴다', async () => {
  const { 줄 } = C.예전꼴줄(예전꼴);
  const g = 각본((호출, 줄들) => (호출.층 === '문법' ? JSON.stringify({ 줄: 줄들.filter((x) => x.id !== '1').map((x) => ({ id: x.id, 판정: '정상' })) }) : undefined));
  const r = await C.대조하기({ 줄들: 줄, 언어이름: '버마어', 부름: g.부름, 문법모델: 'carbon', 역모델: 'hydrogen' });
  assert.equal(g.층('문법').length, 2, '묶음 하나에 스키마 호출 + 빠진 줄 한 번');
  assert.deepEqual(g.층('문법')[1].ids, ['1']);
  assert.deepEqual(r.줄[0].까닭, ['문법 판정불능']);
  assert.deepEqual(r.호출오류, []);

  const f = 각본((호출, 줄들) => {
    if (호출.층 !== '문법') return undefined;
    if (!호출.스키마) throw new Error('연결 끊김');
    return JSON.stringify({ 줄: 줄들.filter((x) => x.id !== '1').map((x) => ({ id: x.id, 판정: '정상' })) });
  });
  const s = await C.대조하기({ 줄들: 줄, 언어이름: '버마어', 부름: f.부름, 문법모델: 'carbon', 역모델: 'hydrogen' });
  assert.equal(f.층('문법').length, 2);
  assert.equal(s.호출오류.length, 1);
  assert.match(s.호출오류[0], /^문법 채점 실패\(답에서 빠진 1줄 다시 묻기\): 연결 끊김/);
  assert.deepEqual(s.줄[0].까닭, ['문법 판정불능']);
  assert.equal(s.줄[1].판정, '거름망 통과');
});

test('이을수있나 — 판정불능 · 역번역 없음 · 빈 직역(문법만이 아닐 때)은 잇지 않고, 사람 판정은 잇는다', () => {
  assert.equal(C.이을수있나(null), false);
  assert.equal(C.이을수있나({ 판정: '' }), false);
  assert.equal(C.이을수있나({ id: 's1', 번역: '가', 판정: '거름망 통과', 문법: '정상' }), true, '직역 칸이 없는 정상 결과는 잇는다');
  assert.equal(C.이을수있나({ 판정: '거름망 통과', 문법: '정상', 까닭: [], 직역: '직역' }), true);
  assert.equal(C.이을수있나({ 판정: '검수 필요', 문법: '어색', 까닭: ['문법 어색'], 직역: '직역' }), true, '어색은 판정이 났다 — 잇는다');
  assert.equal(C.이을수있나({ 판정: '검수 필요', 문법: null, 까닭: ['문법 판정불능'], 직역: '직역' }), false);
  assert.equal(C.이을수있나({ 판정: '검수 필요', 문법: '정상', 까닭: ['문법 판정불능'], 직역: '직역' }), false);
  assert.equal(C.이을수있나({ 판정: '검수 필요', 문법: '정상', 까닭: ['역번역 없음'], 직역: '' }), false);
  assert.equal(C.이을수있나({ 판정: '거름망 통과', 문법: '정상', 까닭: [], 직역: '' }), false, '빈 직역');
  assert.equal(C.이을수있나({ 판정: '거름망 통과', 문법: '정상', 까닭: [], 직역: null }), false, '앞 실행이 --문법만');
  assert.equal(C.이을수있나({ 판정: '거름망 통과', 문법: '정상', 까닭: [], 직역: null }, true), true, '이번도 --문법만이면 잇는다');
  assert.equal(C.이을수있나({ 판정: '검수 필요', 문법: null, 까닭: ['문법 판정불능', '역번역 없음'], 직역: '', 사람판정: { 까닭: '사람이 직접 본 줄' } }), true, '사람 판정은 잇는다');
});

test('앞 결과 모으기 — 판정불능 · 역번역 없음 · 빈 직역은 넘기고, 뒤 파일의 쓸 수 있는 결과를 잇는다. 사람 판정은 잇는다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '현지어앞불완전-'));
  const a = path.join(방, 'a.json'), b = path.join(방, 'b.json');
  fs.writeFileSync(a, JSON.stringify({ 줄: [
    { id: 's1', 번역: '가', 판정: '검수 필요', 문법: null, 까닭: ['문법 판정불능'], 직역: '직역 가' },
    { id: 's2', 번역: '나', 판정: '검수 필요', 문법: '정상', 까닭: ['역번역 없음'], 직역: '' },
    { id: 's3', 번역: '다', 판정: '검수 필요', 문법: null, 까닭: ['문법 판정불능'], 직역: '직역 다', 사람판정: { 까닭: '현지 표기 관례라 그대로 둔다' } },
    { id: 's4', 번역: '라', 판정: '거름망 통과', 문법: '정상', 까닭: [], 직역: null },
  ] }));
  fs.writeFileSync(b, JSON.stringify({ 줄: [
    { id: 's1', 번역: '가', 판정: '거름망 통과', 문법: '정상', 까닭: [], 직역: '옛 직역 가' },
  ] }));
  const 줄들 = ['가', '나', '다', '라'].map((글, i) => ({ id: `s${i + 1}`, 편: '편', 글 }));
  const m = C.앞결과모으기([a, b], 줄들);
  assert.deepEqual([...m.keys()].sort(), ['편#s1', '편#s3']);
  assert.equal(m.get('편#s1').직역, '옛 직역 가', '최신 파일(a)이 판정불능이면 옛 파일(b)의 결과를 잇는다');
  assert.ok(m.get('편#s3').사람판정);
  const 문법만 = C.앞결과모으기([a, b], 줄들, { 문법만: true });
  assert.deepEqual([...문법만.keys()].sort(), ['편#s1', '편#s3', '편#s4'], '문법만이면 직역 빈 줄(앞 --문법만)도 잇는다');
  fs.rmSync(방, { recursive: true, force: true });
});

test('대조 — 이전 결과의 판정불능 · 역번역 없음 · 빈 직역 줄은 저절로 다시 묻고, 사람 판정 줄은 잇는다', async () => {
  const { 줄 } = C.예전꼴줄(예전꼴);
  const 앞 = (z, 더) => ({ id: z.id, 번역: z.글, 원문: z.원문, 대조: z.대조, ...더 });
  const 이전 = new Map([
    ['1', 앞(줄[0], { 판정: '검수 필요', 문법: null, 까닭: ['문법 판정불능'], 직역: '직역 1' })],
    ['2', 앞(줄[1], { 판정: '검수 필요', 문법: '정상', 까닭: ['역번역 없음'], 직역: '' })],
    ['3', 앞(줄[2], { 판정: '검수 필요', 문법: '어색', 까닭: ['문법 어색'], 직역: '직역 3', 사람판정: { 까닭: '구어에서 흔한 어순이라 그대로' } })],
    ['4', 앞(줄[3], { 판정: '거름망 통과', 문법: '정상', 까닭: [], 직역: null })],
  ]);
  const g = 각본();
  const r = await C.대조하기({ 줄들: 줄, 언어이름: '버마어', 부름: g.부름, 문법모델: 'carbon', 역모델: 'hydrogen', 이전결과: 이전 });
  assert.equal(r.다시본줄, 3);
  assert.equal(r.이은줄, 1);
  assert.deepEqual([...new Set(g.받은.flatMap((x) => x.ids))].sort(), ['1', '2', '4']);
  assert.equal(r.줄[2].이음, true);
  assert.ok(r.줄[2].사람판정);
  assert.deepEqual(r.줄.map((x) => x.판정), ['거름망 통과', '거름망 통과', '검수 필요', '거름망 통과']);
  // 이번이 --문법만이면 앞 --문법만 줄(직역 null)은 잇는다 — 판정불능 · 역번역 없음 줄만 다시
  const h = 각본();
  const s = await C.대조하기({ 줄들: 줄, 언어이름: '버마어', 부름: h.부름, 문법모델: 'carbon', 역모델: 'hydrogen', 이전결과: 이전, 문법만: true });
  assert.equal(s.다시본줄, 2);
  assert.deepEqual([...new Set(h.받은.flatMap((x) => x.ids))].sort(), ['1', '2']);
  assert.ok(h.받은.every((x) => x.층 === '문법'));
});

test('대조 — 묶음 크기가 1 이상의 정수가 아니면 부르기 전에 멈춘다', async () => {
  const { 줄 } = C.예전꼴줄(예전꼴);
  const g = 각본();
  await assert.rejects(C.대조하기({ 줄들: 줄, 언어이름: '버마어', 부름: g.부름, 문법모델: 'a', 역모델: 'f', 묶음크기: 0 }), /묶음 크기는 1 이상의 정수/);
  assert.equal(g.받은.length, 0);
});

test('호출 준비 — 기본 역모델은 gemini-4-hydrogen이고, --역모델 · GEMINI_MODEL을 주면 그대로 따른다', async () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '현지어호출-'));
  const 가짜파일 = path.join(방, '가짜호출.js');
  fs.writeFileSync(가짜파일, "'use strict';\nmodule.exports.부르기 = async ({ model, thinking, schema }) => ({ text: JSON.stringify({ model, thinking, schema: !!schema }) });\n");
  try {
    assert.equal(C.기본역모델, 'gemini-4-hydrogen');
    const 기본 = C.호출준비([], { SYNK_LOCALCHECK_CALLER: 가짜파일 });
    assert.equal(기본.역모델, 'gemini-4-hydrogen');
    assert.equal(기본.역사고, 'high');
    assert.equal(기본.문법모델, 'gemini-4-carbon');
    assert.deepEqual(JSON.parse(await 기본.부름(기본.역모델, '질문', { thinking: 'high' })), { model: 'gemini-4-hydrogen', thinking: 'high', schema: false });
    assert.equal(C.호출준비(['--역모델', 'gemini-4-carbon'], { SYNK_LOCALCHECK_CALLER: 가짜파일, GEMINI_MODEL: 'gemini-4-neon' }).역모델, 'gemini-4-carbon', '--역모델이 먼저');
    assert.equal(C.호출준비([], { SYNK_LOCALCHECK_CALLER: 가짜파일, GEMINI_MODEL: 'gemini-4-neon' }).역모델, 'gemini-4-neon');
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

test('명령줄 --묶음 · --이전 — 묶음 크기를 바꾸고(틀린 값은 실행 오류 1), 기본 역모델은 hydrogen, 앞 실행의 역번역 빈 줄은 --다시 없이 다시 묻는다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '현지어묶음-'));
  const 파일 = path.join(방, 'my.txt');
  fs.writeFileSync(파일, 예전꼴);
  const 로그 = path.join(방, '부른.log');
  const 가짜파일 = path.join(방, '가짜호출.js');
  // FAKE_EMPTY_ID 줄은 직역을 비운다. 부른 모델 · 층 · id를 남긴다.
  fs.writeFileSync(가짜파일, `'use strict';
const fs = require('fs');
module.exports.부르기 = async ({ model, prompt }) => {
  const 줄 = [...String(prompt).matchAll(/^\\[([^\\]]+)\\] /gm)].map((m) => m[1]);
  const 문법 = /문법·맞춤법/.test(prompt);
  fs.appendFileSync(${JSON.stringify(로그)}, JSON.stringify({ model, 층: 문법 ? '문법' : '역', ids: 줄 }) + '\\n');
  if (문법) return { text: JSON.stringify({ 줄: 줄.map((id) => ({ id, 판정: '정상' })) }) };
  return { text: JSON.stringify({ 줄: 줄.map((id) => ({ id, 직역: id === process.env.FAKE_EMPTY_ID ? '' : '직역 ' + id })) }) };
};
`);
  const 도구 = path.join(__dirname, '..', 'tools', '현지어대조.js');
  const 기본env = { ...process.env, SYNK_LOCALCHECK_CALLER: 가짜파일 };
  delete 기본env.GEMINI_MODEL;
  delete 기본env.SYNK_LOCALCHECK_BATCH;
  const run = (args, env = {}) => spawnSync(process.execPath, [도구, '--언어', '버마어', '--파일', 파일, ...args], { env: { ...기본env, ...env }, encoding: 'utf8' });
  const 부른것 = () => (fs.existsSync(로그) ? fs.readFileSync(로그, 'utf8').trim().split('\n').filter(Boolean).map((s) => JSON.parse(s)) : []);
  try {
    const 기본 = run(['--밖', path.join(방, '기본.json')]);
    assert.equal(기본.status, 0, 기본.stdout + 기본.stderr);
    assert.match(기본.stdout, /묶음 1\(4줄씩 섞음\)/);
    assert.match(기본.stdout, /직역 역번역 gemini-4-hydrogen\(high\)/);
    const 기본결과 = JSON.parse(fs.readFileSync(path.join(방, '기본.json'), 'utf8'));
    assert.equal(기본결과.역모델, 'gemini-4-hydrogen');
    assert.equal(기본결과.묶음크기, 4);
    assert.deepEqual([...new Set(부른것().filter((x) => x.층 === '역').map((x) => x.model))], ['gemini-4-hydrogen']);

    const 둘 = run(['--묶음', '2', '--밖', path.join(방, '둘.json')], { SYNK_LOCALCHECK_BATCH: '1' });
    assert.equal(둘.status, 0, 둘.stdout + 둘.stderr);
    assert.match(둘.stdout, /묶음 2\(2줄씩 섞음\)/, '--묶음이 환경 변수보다 먼저');
    const 하나 = run(['--밖', path.join(방, '하나.json')], { SYNK_LOCALCHECK_BATCH: '1' });
    assert.match(하나.stdout, /묶음 4\(1줄씩 섞음\)/);
    const 역모델 = run(['--역모델', 'gemini-4-carbon', '--밖', path.join(방, '역.json')]);
    assert.equal(JSON.parse(fs.readFileSync(path.join(방, '역.json'), 'utf8')).역모델, 'gemini-4-carbon');
    assert.equal(역모델.status, 0);

    fs.writeFileSync(로그, '');
    for (const [args, env] of [[['--묶음', '0']], [['--묶음', 'abc']], [['--묶음']], [[], { SYNK_LOCALCHECK_BATCH: '-2' }]]) {
      const bad = run(args, env);
      assert.equal(bad.status, 1, `${args.join(' ')} ${JSON.stringify(env || {})}: ${bad.stdout}${bad.stderr}`);
      assert.match(bad.stderr, /실행 오류: .*(1 이상의 정수|--묶음 뒤에)/);
    }
    assert.equal(부른것().length, 0, '틀린 묶음 크기는 부르기 전에 멈춘다');

    // 앞 실행에서 3번 줄 직역이 비었다(다시 묻기도 비어) — 다음 --이전 실행은 --다시 없이 그 줄만 다시 묻는다
    fs.writeFileSync(로그, '');
    const 첫 = run([], { FAKE_EMPTY_ID: '3' });
    assert.equal(첫.status, 2, 첫.stdout + 첫.stderr);
    assert.match(첫.stdout, /\[3\] · 직역 — 검수 필요 · 역번역 없음/);
    assert.deepEqual(부른것().filter((x) => x.층 === '역').map((x) => x.ids.length), [4, 1], '빈 직역 줄만 한 번 더 물었다');
    fs.writeFileSync(로그, '');
    const 다음 = run(['--이전', 파일, '--밖', path.join(방, '다음.json')]);
    assert.equal(다음.status, 0, 다음.stdout + 다음.stderr);
    assert.match(다음.stdout, /다시 본 줄 1 · 앞 판에서 이은 줄 3/);
    assert.deepEqual(부른것().map((x) => [x.층, x.ids.join()]), [['문법', '3'], ['역', '3']]);
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

test('명령줄 — 예전 쓰임(--언어 · --파일)이 그대로 돌고 종료 코드 2(검수 필요), 결과 JSON · Opus 질문을 남기고 --대조표로 Opus 직역을 붙인다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '현지어대조-'));
  const 파일 = path.join(방, 'my.txt');
  fs.writeFileSync(파일, 예전꼴);
  const 가짜파일 = path.join(방, '가짜호출.js');
  fs.writeFileSync(가짜파일, `'use strict';
module.exports.부르기 = async ({ prompt }) => {
  const 줄 = [...String(prompt).matchAll(/^\\[([^\\]]+)\\] \\(([^)]*)\\) (.*)$/gm)].map((m) => ({ id: m[1], 글: m[3] }));
  if (/문법·맞춤법/.test(prompt)) return { text: JSON.stringify({ 줄: 줄.map((x) => ({ id: x.id, 판정: x.id === '3' ? '파손' : '정상' })) }) };
  return { text: JSON.stringify({ 줄: 줄.map((x) => ({ id: x.id, 직역: '직역 ' + x.id })) }) };
};
`);
  const env = { ...process.env, SYNK_LOCALCHECK_CALLER: 가짜파일 };
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '현지어대조.js'), '--언어', '버마어', '--파일', 파일], { env, encoding: 'utf8' });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stdout, /■ 줄마다/);
  assert.match(r.stdout, /\[3\] · 직역 — 검수 필요 · 문법 파손/);
  assert.match(r.stdout, /거름망 통과 3줄 · 검수 필요 1줄 \(3\)/);
  const 결과 = JSON.parse(fs.readFileSync(`${파일}.대조.json`, 'utf8'));
  assert.equal(결과.줄.length, 4);
  assert.deepEqual(결과.나라, ['MM']);
  const opus = fs.readFileSync(`${파일}.대조.역번역_질문.md`, 'utf8');
  assert.ok(!opus.includes('버스가 바로'));
  assert.match(opus, /\[3\] \(직역/);
  // Opus 답을 붙인다(호출 없음)
  const 답 = path.join(방, 'opus.md');
  fs.writeFileSync(답, '```json\n{"줄": [{"id": "3", "직역": "버스가 눈앞에서 가 버렸다"}]}\n```');
  const t = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '현지어대조.js'), '--대조표', `${파일}.대조.json`, '--역번역답', 답], { encoding: 'utf8' });
  assert.equal(t.status, 2, t.stderr);
  assert.match(t.stdout, /직역\(Opus\): 버스가 눈앞에서 가 버렸다/);
  assert.equal(JSON.parse(fs.readFileSync(`${파일}.대조.json`, 'utf8')).줄[2].직역Opus, '버스가 눈앞에서 가 버렸다');
  // 모든 줄이 정상이면 0
  fs.writeFileSync(가짜파일, `'use strict';
module.exports.부르기 = async ({ prompt }) => {
  const 줄 = [...String(prompt).matchAll(/^\\[([^\\]]+)\\] /gm)].map((m) => m[1]);
  return { text: JSON.stringify({ 줄: 줄.map((id) => (/문법·맞춤법/.test(prompt) ? { id, 판정: '정상' } : { id, 직역: '직역' })) }) };
};
`);
  const ok = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '현지어대조.js'), '--언어', '버마어', '--파일', 파일, '--밖', path.join(방, 'ok.json')], { env, encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  // 파일 형식이 아니면 1
  fs.writeFileSync(path.join(방, 'bad.txt'), '구분 없음');
  const bad = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '현지어대조.js'), '--언어', '버마어', '--파일', path.join(방, 'bad.txt')], { env, encoding: 'utf8' });
  assert.equal(bad.status, 1);
  fs.rmSync(방, { recursive: true, force: true });
});

// ── 판본 기록(11-11 Fable 5.2 끝 판 검수 P2-4) ──

test('앞 결과 모으기 — 줄 id와 옮긴 글이 둘 다 같은 줄만 잇고, 앞의 파일이 먼저다. 판정 없는 줄 · 깨진 파일은 넘긴다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '현지어앞-'));
  const a = path.join(방, 'a.json'), b = path.join(방, 'b.json'), bad = path.join(방, 'bad.json');
  fs.writeFileSync(a, JSON.stringify({ 줄: [{ id: 's1', 번역: '가', 판정: '거름망 통과', 문법: '정상' }, { id: 's2', 번역: '나(새 글)', 판정: '검수 필요' }, { id: 's4', 번역: '라' }] }));
  fs.writeFileSync(b, JSON.stringify({ 줄: [{ id: 's1', 번역: '가', 판정: '검수 필요' }, { id: 's2', 번역: '나', 판정: '거름망 통과' }, { id: 's3', 번역: '다(옛 글)', 판정: '거름망 통과' }] }));
  fs.writeFileSync(bad, '{깨짐');
  const 줄들 = [{ id: 's1', 편: '편', 글: '가' }, { id: 's2', 편: '편', 글: '나' }, { id: 's3', 편: '편', 글: '다' }, { id: 's4', 편: '편', 글: '라' }];
  const m = C.앞결과모으기([bad, a, path.join(방, '없음.json'), b], 줄들);
  assert.deepEqual([...m.keys()], ['편#s1', '편#s2']);
  assert.equal(m.get('편#s1').판정, '거름망 통과', '앞의 파일(a)이 먼저');
  assert.equal(m.get('편#s2').번역, '나', '글이 같은 b의 줄 — a의 줄은 글이 달라 안 잇는다');
  fs.rmSync(방, { recursive: true, force: true });
});

test('판본 판정 — 검수 필요한 줄은 사람 판정이 있어야 하고, 호출 오류가 없고, 뜻 대조 메모가 있어야 통과', () => {
  const 통과줄 = { id: 'a', 판정: '거름망 통과' };
  const 필요줄 = { id: 'b', 칸: '게시글', 판정: '검수 필요', 까닭: ['문법 어색'], 문법: '어색', 문제: '어순' };
  const 메모 = '게시글 넉 줄의 직역을 원문과 줄마다 견줌';
  assert.equal(C.판본판정([통과줄], { 뜻대조: 메모 }).결과, '통과');
  const 메모없음 = C.판본판정([통과줄], { 뜻대조: '봄' });
  assert.equal(메모없음.결과, '검수 필요');
  assert.match(메모없음.문제[0], /뜻대조/);
  const 필요 = C.판본판정([통과줄, 필요줄], { 뜻대조: 메모 });
  assert.equal(필요.결과, '검수 필요');
  assert.match(필요.문제[0], /검수 필요한 줄 1 — b\(문법 어색\)/);
  const 판정함 = C.판본판정([통과줄, { ...필요줄, 사람판정: { 까닭: '현지 구어에서 흔한 어순이라 그대로 둔다' } }], { 뜻대조: 메모 });
  assert.equal(판정함.결과, '통과');
  assert.deepEqual(판정함.판정줄, [{ 줄: 'b', 칸: '게시글', 까닭: '현지 구어에서 흔한 어순이라 그대로 둔다', 문법: '어색', 문제: '어순', 불편: '' }]);
  assert.match(C.판본판정([통과줄], { 뜻대조: 메모, 호출오류: ['문법 채점 실패: 한도'] }).문제[0], /호출 오류 1/);
});

test('명령줄 --판본 — 글.json을 통째로 대조해 검수.현지어에 글 지문과 함께 적는다. 글이 같은 줄은 앞 결과를 잇고, 메모 · 판정 없이는 통과를 적지 않는다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '현지어판본-'));
  const 편 = path.join(방, 'LAB_시험편');
  const 글 = path.join(편, '게시', '판본', 'TH', '글.json');
  fs.mkdirSync(path.dirname(글), { recursive: true });
  const 판본글 = (셋째) => JSON.stringify({
    꼴: '판본글/1', 편: 'LAB_시험편', 판본: 'TH', 언어: 'th', 나라: ['TH'], 틀: '이야기',
    줄: [
      { id: 's1', 칸: '머리', 글: 'อย่าไป', 원문: '가지 마' },
      { id: 'k1', 칸: '한국어', 글: '가지 마' },
      { id: 'p3', 칸: '게시글', 글: 셋째, 원문: '누구에게 말할래?' },
      { id: 'p4', 칸: '게시글', 글: 'พิมพ์ในคอมเมนต์', 원문: '댓글에 적어 줘' },
    ],
  }, null, 2) + '\n';
  fs.writeFileSync(글, 판본글('จะพูดกับใคร'));
  const 준비 = path.join(편, '게시', '준비.json');
  fs.writeFileSync(준비, JSON.stringify({ 브랜드: 'LAB', 돌림: { 형식: '이야기', 판본: { TH: { 언어: 'th', 파일: '게시/판본/TH/video.mp4', 글: '게시/판본/TH/글.json', 검수: { 뜻: { 결과: '통과', 지문: 'x' } } } } } }, null, 2) + '\n');
  const 부른 = path.join(방, '부른.log');
  const 가짜파일 = path.join(방, '가짜호출.js');
  // 문법 채점: id가 3으로 끝나면 어색. 부른 줄 id를 파일에 남긴다.
  fs.writeFileSync(가짜파일, [
    "'use strict';",
    "const fs = require('fs');",
    'module.exports.부르기 = async ({ prompt }) => {',
    '  const 줄 = [...String(prompt).matchAll(/^\\[([^\\]]+)\\] /gm)].map((m) => m[1]);',
    '  const 문법 = /문법·맞춤법/.test(prompt);',
    `  fs.appendFileSync(${JSON.stringify(부른)}, (문법 ? '문법 ' : '역 ') + 줄.join(',') + '\\n');`,
    "  if (문법) return { text: JSON.stringify({ 줄: 줄.map((id) => ({ id, 판정: id.endsWith('3') ? '어색' : '정상', ...(id.endsWith('3') ? { 문제: '어순' } : {}) })) }) };",
    "  return { text: JSON.stringify({ 줄: 줄.map((id) => ({ id, 직역: '직역 ' + id })) }) };",
    '};',
    '',
  ].join('\n'));
  const env = { ...process.env, SYNK_LOCALCHECK_CALLER: 가짜파일, SYNK_LOCALCHECK_DIR: path.join(방, '결과') };
  const 도구 = path.join(__dirname, '..', 'tools', '현지어대조.js');
  const run = (...args) => spawnSync(process.execPath, [도구, '--판본', 편, '--키', 'TH', ...args], { env, encoding: 'utf8' });
  const 현지어 = () => JSON.parse(fs.readFileSync(준비, 'utf8')).돌림.판본.TH.검수.현지어;
  const 지문 = () => require('node:crypto').createHash('sha256').update(fs.readFileSync(글)).digest('hex');

  // ① 기록 없이 — 한국어 줄은 안 보내고, 검수 필요한 줄이 있어 2. 준비.json은 그대로
  const 첫 = run();
  assert.equal(첫.status, 2, 첫.stdout + 첫.stderr);
  assert.match(첫.stdout, /줄 3 · 다시 본 줄 3 · 앞 결과에서 이은 줄 0/);
  assert.match(첫.stdout, /준비\.json에 적으려면/);
  assert.equal(현지어(), undefined);
  assert.ok(!/k1/.test(fs.readFileSync(부른, 'utf8')), '한국어 줄은 대조하지 않는다');
  // ② --기록인데 판정 · 메모가 없으면 「검수 필요」로 적고 2. 앞 결과를 이어 다시 부르지 않는다
  fs.writeFileSync(부른, '');
  const 둘 = run('--기록');
  assert.equal(둘.status, 2, 둘.stdout + 둘.stderr);
  assert.equal(fs.readFileSync(부른, 'utf8'), '', '글이 같은 줄은 다시 묻지 않는다');
  assert.equal(현지어().결과, '검수 필요');
  assert.equal(현지어().문제.length, 2);
  // 결과 파일 자리(「기록」)에 절대 경로를 적지 않는다 — 준비.json은 공개 저장소에 올라가고 절대 경로에는 사용자 폴더 이름이 든다(11-11 다시 검수 8-2)
  assert.ok(!path.isAbsolute(현지어().기록) && !/^[A-Za-z]:[\\/]/.test(현지어().기록), `기록 칸: ${현지어().기록}`);
  assert.equal(JSON.parse(fs.readFileSync(준비, 'utf8')).돌림.판본.TH.검수.뜻.결과, '통과', '다른 검수 칸은 그대로');
  // ③ 판정 꼴 — 없는 줄 · 짧은 까닭 · 통과한 줄에 단 판정은 실행 오류(적지 않는다)
  assert.equal(run('--기록', '--판정', '없는줄=까닭을 충분히 길게 적는다').status, 1);
  assert.equal(run('--기록', '--판정', 'p3=짧음').status, 1);
  assert.equal(run('--기록', '--판정', 's1=통과한 줄에 판정을 달아 본다').status, 1);
  assert.equal(현지어().결과, '검수 필요');
  // ④ 판정 + 뜻 대조 메모 → 통과, 지문 = 글.json
  const 셋 = run('--기록', '--판정', 'p3=태국어 구어에서 흔한 어순이라 그대로 둔다', '--뜻대조', '게시글 두 줄과 머리 줄의 직역을 원문과 견줌');
  assert.equal(셋.status, 0, 셋.stdout + 셋.stderr);
  assert.equal(현지어().결과, '통과');
  assert.equal(현지어().지문, 지문());
  assert.equal(현지어().줄, 3);
  assert.deepEqual(현지어().판정줄.map((z) => z.줄), ['p3']);
  assert.match(현지어().뜻대조, /원문과 견줌/);
  // ⑤ 사람 판정은 결과 파일에 남아 다음 실행이 잇는다(글이 그대로일 때) — 판정 인자 없이도 통과
  const 넷 = run('--기록', '--뜻대조', '바뀐 줄 없음 — 앞 판정을 이음(직역 대조는 앞에서 함)');
  assert.equal(넷.status, 0, 넷.stdout + 넷.stderr);
  assert.deepEqual(현지어().판정줄.map((z) => z.줄), ['p3']);
  // ⑥ 그 줄의 글을 고치면 그 줄만 다시 묻고(판정도 사라진다) 지문이 바뀐다
  const 옛지문 = 현지어().지문;
  fs.writeFileSync(글, 판본글('จะบอกใครดี'));
  fs.writeFileSync(부른, '');
  const 다섯 = run('--기록', '--뜻대조', '고친 게시글 줄의 직역을 원문과 견줌');
  assert.equal(다섯.status, 2, '고친 줄은 다시 어색(가짜) — 옛 판정은 잇지 않는다');
  assert.deepEqual(fs.readFileSync(부른, 'utf8').trim().split('\n'), ['문법 LAB_시험편#p3', '역 LAB_시험편#p3']);
  assert.equal(현지어().결과, '검수 필요');
  assert.notEqual(현지어().지문, 옛지문);
  // ⑦ --다시모두는 앞 결과를 안 잇는다
  fs.writeFileSync(부른, '');
  run('--다시모두');
  assert.match(fs.readFileSync(부른, 'utf8'), /문법 .*s1/);
  // 없는 판본 키 · 인자 빠짐
  assert.equal(spawnSync(process.execPath, [도구, '--판본', 편, '--키', 'XX'], { env, encoding: 'utf8' }).status, 1);
  assert.equal(spawnSync(process.execPath, [도구, '--판본', 편], { env, encoding: 'utf8' }).status, 1);
  fs.rmSync(방, { recursive: true, force: true });
});

test('메모 칸 — --뜻대조 · --판정에 절대 경로가 있으면 카본을 부르기 전에 받지 않는다(준비.json은 공개 저장소 · 11-15)', () => {
  const TOOL = path.join(__dirname, '..', 'tools', '현지어대조.js');
  const run = (...args) => spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8', env: { ...process.env, SYNK_LOCALCHECK_DIR: fs.mkdtempSync(path.join(os.tmpdir(), '현지-')) } });
  const r = run('--판본', '없는편', '--키', 'XX', '--기록', '--뜻대조', 'D:/사본/직역.md를 원문과 견줬다 — 걸린 줄 없음');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /절대 경로를 적지 않는다/);
  const p = run('--판본', '없는편', '--키', 'XX', '--판정', String.raw`hook=C:\Users\누구 그림 참고`);
  assert.equal(p.status, 1);
  assert.match(p.stderr, /절대 경로를 적지 않는다/);
});

// ── 12-03 교차 검수(lab-check-bottleneck-20261203) GA1 ~ GA7 · CA1 회귀 ──

test('GA1 — 빠진 줄만 다시 물었는데 모델이 이미 받은 줄(1번 어색)을 「정상」으로 같이 돌려줘도 덮어쓰지 않는다', async () => {
  const { 줄 } = C.예전꼴줄(예전꼴);
  const g = 각본((호출, 줄들) => {
    if (호출.층 === '문법') {
      if (호출.스키마) return JSON.stringify({ 줄: 줄들.filter((x) => x.id !== '2').map((x) => ({ id: x.id, 판정: x.id === '1' ? '어색' : '정상', ...(x.id === '1' ? { 문제: '어순', 고침: '고친 1' } : {}) })) });
      return JSON.stringify({ 줄: [{ id: '2', 판정: '정상' }, { id: '1', 판정: '정상' }] });
    }
    if (호출.스키마) return JSON.stringify({ 줄: 줄들.map((x) => ({ id: x.id, 직역: x.id === '3' ? '' : `직역:${x.글}` })) });
    return JSON.stringify({ 줄: [{ id: '3', 직역: '직역 3' }, { id: '1', 직역: '덮어쓴 직역' }] });
  });
  const r = await C.대조하기({ 줄들: 줄, 언어이름: '버마어', 부름: g.부름, 문법모델: 'carbon', 역모델: 'hydrogen' });
  assert.deepEqual(g.층('문법').filter((x) => !x.스키마).map((x) => x.ids), [['2']], '다시 묻기는 빠진 2번만');
  assert.deepEqual(g.층('역').filter((x) => !x.스키마).map((x) => x.ids), [['3']]);
  assert.equal(r.줄[0].문법, '어색', '물은 적 없는 1번 답이 「어색」을 덮지 않는다');
  assert.equal(r.줄[0].문제, '어순');
  assert.equal(r.줄[0].고침, '고친 1');
  assert.deepEqual(r.줄[0].까닭, ['문법 어색']);
  assert.equal(r.줄[0].직역, `직역:${줄[0].글}`, '물은 적 없는 1번 직역도 그대로');
  assert.equal(r.줄[1].문법, '정상');
  assert.equal(r.줄[2].직역, '직역 3');
});

test('GA2 · CA1 — 여러 파일 · 편의 같은 id(가.txt#1 · 나.txt#1 · o1)는 한 편의 맨 id 답을 다른 편으로 끌어오지 않는다', async () => {
  // ① 다른 묶음: 나.txt 줄은 맨 id로 답하고, 가.txt 줄은 두 번 다 답이 없다 — 가.txt 줄은 판정불능 · 역번역 없음으로 남아야 한다
  const 가 = C.예전꼴줄(예전꼴, { 이름: '가.txt' }).줄;
  const 나 = C.예전꼴줄(예전꼴, { 이름: '나.txt' }).줄;
  const g = 각본((호출, 줄들) => {
    const 답할 = 줄들.filter((x) => !x.id.startsWith('가.txt#'));
    const 맨 = (id) => id.replace(/^나\.txt#/, '');
    return 호출.층 === '문법'
      ? JSON.stringify({ 줄: 답할.map((x) => ({ id: 맨(x.id), 판정: '정상' })) })
      : JSON.stringify({ 줄: 답할.map((x) => ({ id: 맨(x.id), 직역: `직역:${x.글}` })) });
  });
  const r = await C.대조하기({ 줄들: [...가, ...나], 언어이름: '버마어', 부름: g.부름, 문법모델: 'carbon', 역모델: 'hydrogen', 묶음크기: 1 });
  const 가결과 = r.줄.filter((x) => x.편 === '가.txt'), 나결과 = r.줄.filter((x) => x.편 === '나.txt');
  assert.ok(가결과.every((x) => x.판정 === '검수 필요' && x.까닭.includes('문법 판정불능') && x.까닭.includes('역번역 없음')), JSON.stringify(가결과.map((x) => x.까닭)));
  assert.ok(가결과.every((x) => x.직역 === '' && x.문법 === null));
  assert.ok(나결과.every((x) => x.판정 === '거름망 통과'), '한 줄만 물은 묶음의 맨 id 답은 그 줄의 것이다');

  // ② 한 묶음에 가편#o1 · 나편#o1이 같이 물렸으면 맨 id 「o1」 답은 어느 쪽인지 몰라 받지 않는다
  const 가편 = C.판본글줄({ 편: '가편', 판본: 'TH', 줄: [{ id: 'o1', 칸: '보기', 글: 'ก' }, { id: 's1', 칸: '머리', 글: 'ข' }] }, '가.json');
  const 나편 = C.판본글줄({ 편: '나편', 판본: 'TH', 줄: [{ id: 'o1', 칸: '보기', 글: 'ค' }, { id: 's2', 칸: '머리', 글: 'ง' }] }, '나.json');
  const h = 각본((호출, 줄들) => {
    const 답 = 줄들.map((x) => (x.id.endsWith('#o1') ? 'o1' : x.id));
    return 호출.층 === '문법'
      ? JSON.stringify({ 줄: [...new Set(답)].map((id) => ({ id, 판정: '정상' })) })
      : JSON.stringify({ 줄: [...new Set(답)].map((id) => ({ id, 직역: `직역 ${id}` })) });
  });
  const s = await C.대조하기({ 줄들: [...가편, ...나편], 언어이름: '태국어', 부름: h.부름, 문법모델: 'carbon', 역모델: 'hydrogen', 묶음크기: 4 });
  const o1 = s.줄.filter((x) => x.id === 'o1');
  assert.equal(o1.length, 2);
  assert.ok(o1.every((x) => x.까닭.includes('문법 판정불능') && x.까닭.includes('역번역 없음')), JSON.stringify(o1.map((x) => x.까닭)));
  assert.deepEqual(h.층('문법').filter((x) => !x.스키마).flatMap((x) => x.ids).sort(), ['가편#o1', '나편#o1'], '모호한 두 줄을 다시 묻는다');
  assert.ok(s.줄.filter((x) => x.id !== 'o1').every((x) => x.판정 === '거름망 통과'));

  // ③ 다시 묻기에서 그 줄 하나만 물었으면 맨 id 답도 그 줄의 것이라 받는다
  const k = 각본((호출, 줄들) => {
    const 답 = 줄들.filter((x) => 호출.스키마 ? x.id !== '가편#o1' : true).map((x) => (!호출.스키마 && x.id === '가편#o1' ? 'o1' : x.id));
    return 호출.층 === '문법'
      ? JSON.stringify({ 줄: 답.map((id) => ({ id, 판정: '정상' })) })
      : JSON.stringify({ 줄: 답.map((id) => ({ id, 직역: `직역 ${id}` })) });
  });
  const t = await C.대조하기({ 줄들: [...가편, ...나편], 언어이름: '태국어', 부름: k.부름, 문법모델: 'carbon', 역모델: 'hydrogen', 묶음크기: 4 });
  assert.ok(t.줄.every((x) => x.판정 === '거름망 통과'), JSON.stringify(t.줄.map((x) => [x.편, x.id, x.까닭])));
  assert.equal(t.줄.find((x) => x.편 === '가편' && x.id === 'o1').직역, '직역 o1');
  assert.equal(t.줄.find((x) => x.편 === '나편' && x.id === 'o1').직역, '직역 나편#o1');
});

test('GA3 — 직역 · 판정 · 불편 칸에 글이 아닌 값(객체 · 배열)이 오면 「[object Object]」로 통과시키지 않는다', async () => {
  const { 줄 } = C.예전꼴줄(예전꼴);
  const g = 각본((호출, 줄들) => (호출.층 === '역'
    ? JSON.stringify({ 줄: 줄들.map((x) => ({ id: x.id, 직역: { 한국어: '안녕하세요' }, 웃음까닭: ['배열'] })) })
    : JSON.stringify({ 줄: 줄들.map((x) => ({ id: x.id, 판정: x.id === '2' ? ['정상'] : '정상', 문제: { 무엇: '객체' }, 고침: 3, ...(x.id === '4' ? { 불편: { 까닭: '손짓' } } : {}), ...(x.id === '3' ? { 불편: [] } : {}) })) })));
  const r = await C.대조하기({ 줄들: 줄, 언어이름: '버마어', 부름: g.부름, 문법모델: 'carbon', 역모델: 'hydrogen' });
  assert.equal(g.층('역').length, 2, '쓸 수 없는 직역은 다시 묻는다');
  assert.ok(r.줄.every((x) => x.직역 === '' && x.까닭.includes('역번역 없음')));
  assert.ok(r.줄.every((x) => x.웃음까닭 === '' && x.문제 === '' && x.고침 === ''));
  assert.equal(r.줄[1].문법, null);
  assert.ok(r.줄[1].까닭.includes('문법 판정불능'));
  assert.equal(r.줄[0].문법, '정상');
  assert.equal(r.줄[2].불편, '', '빈 배열 불편은 없음');
  assert.match(r.줄[3].불편, /읽지 못함/, '글이 아닌 불편 답은 버리지 않고 검수 필요로 보낸다');
  assert.ok(r.줄[3].까닭.includes('불편한 표현 · 그림'));
  assert.ok(!JSON.stringify(r.줄).includes('[object Object]'));
});

test('GA4 — 답의 「줄」이 배열이 아니어도(객체 · 글 · null) 멈추지 않고 다시 묻고, 끝내 못 받으면 판정불능 · 역번역 없음', async () => {
  const { 줄 } = C.예전꼴줄(예전꼴);
  for (const 꼴 of [{ id: '1', 판정: '정상', 직역: '직역' }, '정상', null]) {
    const g = 각본(() => JSON.stringify({ 줄: 꼴 }));
    const r = await C.대조하기({ 줄들: 줄, 언어이름: '버마어', 부름: g.부름, 문법모델: 'carbon', 역모델: 'hydrogen' });
    assert.equal(g.층('문법').length, 2, JSON.stringify(꼴));
    assert.equal(g.층('역').length, 2);
    assert.deepEqual(r.호출오류, []);
    assert.ok(r.줄.every((x) => x.까닭.includes('문법 판정불능') && x.까닭.includes('역번역 없음')));
  }
});

test('GA5 · GA6 — --판정을 단 「역번역 없음」 줄이 이번 재시도에서 통과하면 새 직역은 저장하고 종료 1(준비.json 그대로), 다시 묻지 않은 재실행은 앞 모델을 잇는다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '현지어판정재시도-'));
  const 편 = path.join(방, 'LAB_시험편');
  const 글 = path.join(편, '게시', '판본', 'TH', '글.json');
  fs.mkdirSync(path.dirname(글), { recursive: true });
  fs.writeFileSync(글, JSON.stringify({
    꼴: '판본글/1', 편: 'LAB_시험편', 판본: 'TH', 언어: 'th', 나라: ['TH'], 틀: '이야기',
    줄: [
      { id: 's1', 칸: '머리', 글: 'อย่าไป', 원문: '가지 마' },
      { id: 'p3', 칸: '게시글', 글: 'จะพูดกับใคร', 원문: '누구에게 말할래?' },
      { id: 'p4', 칸: '게시글', 글: 'พิมพ์ในคอมเมนต์', 원문: '댓글에 적어 줘' },
    ],
  }, null, 2) + '\n');
  const 준비 = path.join(편, '게시', '준비.json');
  fs.writeFileSync(준비, JSON.stringify({ 브랜드: 'LAB', 돌림: { 형식: '이야기', 판본: { TH: { 언어: 'th', 파일: '게시/판본/TH/video.mp4', 글: '게시/판본/TH/글.json' } } } }, null, 2) + '\n');
  const 부른 = path.join(방, '부른.log');
  const 가짜파일 = path.join(방, '가짜호출.js');
  fs.writeFileSync(가짜파일, [
    "'use strict';",
    "const fs = require('fs');",
    'module.exports.부르기 = async ({ model, prompt }) => {',
    '  const 줄 = [...String(prompt).matchAll(/^\\[([^\\]]+)\\] /gm)].map((m) => m[1]);',
    '  const 문법 = /문법·맞춤법/.test(prompt);',
    `  fs.appendFileSync(${JSON.stringify(부른)}, (문법 ? '문법 ' : '역 ') + model + ' ' + 줄.join(',') + '\\n');`,
    "  if (문법) return { text: JSON.stringify({ 줄: 줄.map((id) => ({ id, 판정: '정상' })) }) };",
    "  return { text: JSON.stringify({ 줄: 줄.map((id) => ({ id, 직역: id === process.env.FAKE_EMPTY_ID ? '' : '직역 ' + id })) }) };",
    '};',
    '',
  ].join('\n'));
  const 기본env = { ...process.env, SYNK_LOCALCHECK_CALLER: 가짜파일, SYNK_LOCALCHECK_DIR: path.join(방, '결과') };
  delete 기본env.GEMINI_MODEL;
  delete 기본env.GEMINI_GRAMMAR_MODEL;
  delete 기본env.SYNK_LOCALCHECK_BATCH;
  const 도구 = path.join(__dirname, '..', 'tools', '현지어대조.js');
  const run = (args, env = {}) => spawnSync(process.execPath, [도구, '--판본', 편, '--키', 'TH', ...args], { env: { ...기본env, ...env }, encoding: 'utf8' });
  const 밖 = path.join(방, '결과', 'LAB_시험편', 'TH.판본.대조.json');
  const 결과 = () => JSON.parse(fs.readFileSync(밖, 'utf8'));
  const 줄 = (id) => 결과().줄.find((x) => x.id === id);
  const 현지어 = () => JSON.parse(fs.readFileSync(준비, 'utf8')).돌림.판본.TH.검수?.현지어;
  const 부른것 = () => fs.readFileSync(부른, 'utf8').trim().split('\n').filter(Boolean);
  try {
    // ① p4 직역이 (다시 물어도) 비었다 → 역번역 없음 · 종료 2
    const 첫 = run(['--역모델', 'gemini-4-neon'], { FAKE_EMPTY_ID: 'LAB_시험편#p4' });
    assert.equal(첫.status, 2, 첫.stdout + 첫.stderr);
    assert.ok(줄('p4').까닭.includes('역번역 없음'));
    assert.equal(결과().역모델, 'gemini-4-neon');
    // ② 안내대로 p4에 --판정을 줬는데 이번 재시도가 직역을 받아 통과 → 새 직역은 결과 파일에 남기고 종료 1, 준비.json은 쓰지 않는다
    fs.writeFileSync(부른, '');
    const 둘 = run(['--역모델', 'gemini-4-neon', '--기록', '--판정', 'p4=역번역이 비어 사람이 직접 원문과 견줬다', '--뜻대조', '세 줄의 직역을 원문과 견줌']);
    assert.equal(둘.status, 1, 둘.stdout + 둘.stderr);
    assert.match(둘.stderr, /실행 오류: 줄 「p4」는 이번 재시도에서 거름망을 통과했다\(새 결과는 저장함\) — 통과한 줄에는 판정을 달지 않는다/);
    assert.deepEqual(부른것(), ['문법 gemini-4-carbon LAB_시험편#p4', '역 gemini-4-neon LAB_시험편#p4'], 'p4만 다시 물었다');
    assert.equal(줄('p4').판정, '거름망 통과');
    assert.equal(줄('p4').직역, '직역 LAB_시험편#p4', '새 직역을 버리지 않았다');
    assert.equal(줄('p4').사람판정, undefined, '실패한 실행의 --판정은 적지 않는다');
    assert.ok(fs.existsSync(밖.replace(/\.json$/, '') + '.역번역_질문.md'));
    assert.equal(현지어(), undefined, '준비.json은 그대로');
    // ③ 판정 없이 다시 — 저장된 새 결과를 이어 부르지 않고 통과. 이번 설정(기본 hydrogen)이 아니라 앞 결과를 낸 모델(neon)을 기록한다
    fs.writeFileSync(부른, '');
    const 셋 = run(['--기록', '--뜻대조', '세 줄의 직역을 원문과 견줌']);
    assert.equal(셋.status, 0, 셋.stdout + 셋.stderr);
    assert.deepEqual(부른것(), [], '한 줄도 다시 묻지 않는다');
    assert.equal(결과().다시본줄, 0);
    assert.equal(결과().역모델, 'gemini-4-neon');
    assert.equal(결과().문법모델, 'gemini-4-carbon');
    assert.equal(현지어().결과, '통과');
    assert.equal(현지어().역모델, 'gemini-4-neon');
    assert.match(셋.stdout, /직역 역번역 gemini-4-neon — 이번엔 부르지 않고 앞 결과를 이음/);
    // ④ 이미 통과해 이어 쓴 줄에 단 판정은 저장할 새 결과 없이 종료 1(앞 동작 그대로)
    const 넷 = run(['--기록', '--판정', 's1=통과한 줄에 판정을 달아 본다', '--뜻대조', '세 줄의 직역을 원문과 견줌']);
    assert.equal(넷.status, 1);
    assert.match(넷.stderr, /줄 「s1」는 거름망을 통과했다 — 통과한 줄에는 판정을 달지 않는다/);
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

test('GA6 · GA7 — --이전 재실행이 한 줄도 다시 묻지 않으면 앞 결과의 역모델을 잇고, --역모델 뒤에 이름이 없으면 부르기 전에 실행 오류 1', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '현지어역모델-'));
  const 파일 = path.join(방, 'my.txt');
  fs.writeFileSync(파일, 예전꼴);
  const 로그 = path.join(방, '부른.log');
  const 가짜파일 = path.join(방, '가짜호출.js');
  fs.writeFileSync(가짜파일, `'use strict';
const fs = require('fs');
module.exports.부르기 = async ({ model, prompt }) => {
  const 줄 = [...String(prompt).matchAll(/^\\[([^\\]]+)\\] /gm)].map((m) => m[1]);
  fs.appendFileSync(${JSON.stringify(로그)}, model + '\\n');
  if (/문법·맞춤법/.test(prompt)) return { text: JSON.stringify({ 줄: 줄.map((id) => ({ id, 판정: '정상' })) }) };
  return { text: JSON.stringify({ 줄: 줄.map((id) => ({ id, 직역: '직역 ' + id })) }) };
};
`);
  const 도구 = path.join(__dirname, '..', 'tools', '현지어대조.js');
  const 기본env = { ...process.env, SYNK_LOCALCHECK_CALLER: 가짜파일, SYNK_LOCALCHECK_DIR: path.join(방, '결과') };
  delete 기본env.GEMINI_MODEL;
  delete 기본env.GEMINI_GRAMMAR_MODEL;
  delete 기본env.SYNK_LOCALCHECK_BATCH;
  const run = (args) => spawnSync(process.execPath, [도구, '--언어', '버마어', '--파일', 파일, ...args], { env: 기본env, encoding: 'utf8' });
  const 부른것 = () => (fs.existsSync(로그) ? fs.readFileSync(로그, 'utf8').trim().split('\n').filter(Boolean) : []);
  try {
    const 첫 = run(['--역모델', 'gemini-4-neon']);
    assert.equal(첫.status, 0, 첫.stdout + 첫.stderr);
    assert.equal(JSON.parse(fs.readFileSync(`${파일}.대조.json`, 'utf8')).역모델, 'gemini-4-neon');
    fs.writeFileSync(로그, '');
    const 다음 = run(['--이전', 파일, '--밖', path.join(방, '다음.json')]);
    assert.equal(다음.status, 0, 다음.stdout + 다음.stderr);
    assert.deepEqual(부른것(), []);
    const 다음결과 = JSON.parse(fs.readFileSync(path.join(방, '다음.json'), 'utf8'));
    assert.equal(다음결과.다시본줄, 0);
    assert.equal(다음결과.역모델, 'gemini-4-neon', '이번 설정(hydrogen)으로 덮지 않는다');
    assert.equal(다음결과.문법모델, 'gemini-4-carbon');
    assert.match(다음.stdout, /이번엔 부르지 않고 앞 판 결과를 이음/);
    // 한 줄이라도 다시 물으면 이번 설정이 기록된다 — 이어 쓴 세 줄을 낸 neon도 함께 남는다(줄 단위 출처, 12-03 3회차: 예전엔 hydrogen만 적어
    // 이은 줄의 출처를 잃었다)
    fs.writeFileSync(파일, 예전꼴.replace('4. ကွန်မန့်မှာ ရေးပေးပါဦး 👇', '4. ကွန်မန့်မှာ ရေးပါ 👇'));
    const 바뀜 = run(['--이전', 파일, '--밖', path.join(방, '바뀜.json')]);
    assert.equal(바뀜.status, 0, 바뀜.stdout + 바뀜.stderr);
    const 바뀜결과 = JSON.parse(fs.readFileSync(path.join(방, '바뀜.json'), 'utf8'));
    assert.equal(바뀜결과.역모델, 'gemini-4-neon · gemini-4-hydrogen');
    assert.deepEqual(바뀜결과.줄.map((r) => [r.id, r.역모델, r.문법모델]), [['1', 'gemini-4-neon', 'gemini-4-carbon'], ['2', 'gemini-4-neon', 'gemini-4-carbon'], ['3', 'gemini-4-neon', 'gemini-4-carbon'], ['4', 'gemini-4-hydrogen', 'gemini-4-carbon']]);

    // GA7 — 값 없는 --역모델(끝 인자 · 다음 손잡이)은 기본값으로 조용히 돌지 않는다. 판본 기록도 같다
    fs.writeFileSync(로그, '');
    for (const args of [['--역모델'], ['--역모델', '--밖', path.join(방, '빈.json')], ['--역모델', '--문법만']]) {
      const bad = run(args);
      assert.equal(bad.status, 1, `${args.join(' ')}: ${bad.stdout}${bad.stderr}`);
      assert.match(bad.stderr, /실행 오류: --역모델 뒤에 모델 이름을 적는다/);
    }
    const 판본 = spawnSync(process.execPath, [도구, '--판본', path.join(방, '없는편'), '--키', 'TH', '--역모델'], { env: 기본env, encoding: 'utf8' });
    assert.equal(판본.status, 1);
    assert.match(판본.stderr, /실행 오류: --역모델 뒤에 모델 이름을 적는다/);
    assert.deepEqual(부른것(), [], '부르기 전에 멈춘다');
    assert.ok(!fs.existsSync(path.join(방, '빈.json')));
    for (const argv of [['--역모델'], ['--역모델', '--밖'], ['--역모델', ''], ['--역모델', '  ']]) {
      assert.throws(() => C.호출준비(argv, { SYNK_LOCALCHECK_CALLER: 가짜파일 }), /--역모델 뒤에 모델 이름을 적는다/, JSON.stringify(argv));
    }
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

test('--대조표 — Opus 답의 맨 id는 결과 안에서 하나뿐일 때만 붙이고, 글이 아닌 직역은 붙인 줄로 세지 않는다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '현지어대조표-'));
  const 표 = path.join(방, '결과.json');
  const 줄 = (편, id) => ({ id, 편, 대조: '직역', 원문: '원문', 번역: `번역 ${편}${id}`, 문법: '정상', 판정: '거름망 통과', 까닭: [], 직역: '직역' });
  fs.writeFileSync(표, JSON.stringify({ 언어: '버마어', 줄: [줄('가.txt', '1'), 줄('나.txt', '1'), 줄('가.txt', '2')] }));
  const 답 = path.join(방, 'opus.md');
  fs.writeFileSync(답, JSON.stringify({ 줄: [{ id: '1', 직역: '맨 id 답' }, { id: '나.txt#1', 직역: '나 답' }, { id: '2', 직역: { 한국어: '객체' } }] }));
  try {
    const t = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '현지어대조.js'), '--대조표', 표, '--역번역답', 답], { encoding: 'utf8' });
    assert.equal(t.status, 0, t.stdout + t.stderr);
    assert.match(t.stdout, /Opus 직역 1\/3줄을 붙였다/);
    const j = JSON.parse(fs.readFileSync(표, 'utf8'));
    assert.equal(j.줄[0].직역Opus, undefined, '가.txt#1에 맨 id 「1」 답을 붙이지 않는다(나.txt#1과 겹친다)');
    assert.equal(j.줄[1].직역Opus, '나 답');
    assert.equal(j.줄[2].직역Opus, '', '객체 직역은 「[object Object]」가 아니라 빈 글');
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

// ── 12-03 2회차 교차 검수(lab-check-bottleneck-20261203-r2) GA1 ~ GA4 · CA2 회귀 ──

// 판본 기록 시험판 — 편 폴더 · 글.json · 준비.json · 가짜 호출기(부른 층 · 모델 · id를 남긴다)를 만든다.
// FAKE_MODE=정식먼저 | 맨먼저 이면 s1 줄의 문법 답을 정식 열쇠(어색)와 맨 id(정상) 두 개로 돌려준다.
// FAKE_AWKWARD_ID=<맨 id>면 그 줄의 문법 답을 「어색」으로 돌려준다(검수 필요 줄 만들기).
const 판본줄 = [
  { id: 's1', 칸: '머리', 글: 'อย่าไป', 원문: '가지 마' },
  { id: 'p3', 칸: '게시글', 글: 'จะพูดกับใคร', 원문: '누구에게 말할래?' },
  { id: 'p4', 칸: '게시글', 글: 'พิมพ์ในคอมเมนต์', 원문: '댓글에 적어 줘' },
];
function 판본판(접두) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 접두));
  const 편 = path.join(방, 'LAB_시험편');
  const 글 = path.join(편, '게시', '판본', 'TH', '글.json');
  fs.mkdirSync(path.dirname(글), { recursive: true });
  fs.writeFileSync(글, JSON.stringify({ 꼴: '판본글/1', 편: 'LAB_시험편', 판본: 'TH', 언어: 'th', 나라: ['TH'], 틀: '이야기', 줄: 판본줄 }, null, 2) + '\n');
  const 준비 = path.join(편, '게시', '준비.json');
  fs.writeFileSync(준비, JSON.stringify({ 브랜드: 'LAB', 돌림: { 형식: '이야기', 판본: { TH: { 언어: 'th', 파일: '게시/판본/TH/video.mp4', 글: '게시/판본/TH/글.json' } } } }, null, 2) + '\n');
  const 부른 = path.join(방, '부른.log');
  const 가짜파일 = path.join(방, '가짜호출.js');
  fs.writeFileSync(가짜파일, [
    "'use strict';",
    "const fs = require('fs');",
    'module.exports.부르기 = async ({ model, prompt }) => {',
    '  const 줄 = [...String(prompt).matchAll(/^\\[([^\\]]+)\\] /gm)].map((m) => m[1]);',
    '  const 문법 = /문법·맞춤법/.test(prompt);',
    `  fs.appendFileSync(${JSON.stringify(부른)}, (문법 ? '문법 ' : '역 ') + model + ' ' + 줄.join(',') + '\\n');`,
    "  const 모드 = process.env.FAKE_MODE || '';",
    '  if (문법) return { text: JSON.stringify({ 줄: 줄.flatMap((id) => {',
    "    const 맨 = id.replace(/^.*#/, '');",
    "    if (맨 === process.env.FAKE_AWKWARD_ID) return [{ id, 판정: '어색', 문제: '어순' }];",
    "    if (맨 !== 's1' || !모드) return [{ id, 판정: '정상' }];",
    "    const 정식 = { id, 판정: '어색', 문제: '어순' }, 짧은 = { id: 맨, 판정: '정상' };",
    "    return 모드 === '정식먼저' ? [정식, 짧은] : [짧은, 정식];",
    '  }) }) };',
    "  return { text: JSON.stringify({ 줄: 줄.map((id) => ({ id, 직역: id === process.env.FAKE_EMPTY_ID ? '' : '직역 ' + id })) }) };",
    '};',
    '',
  ].join('\n'));
  const 결과방 = path.join(방, '결과');
  const 밖 = path.join(결과방, 'LAB_시험편', 'TH.판본.대조.json');
  const 앞 = path.join(결과방, 'LAB_시험편', 'TH.앞.대조.json');
  fs.mkdirSync(path.dirname(밖), { recursive: true });
  const 기본env = { ...process.env, SYNK_LOCALCHECK_CALLER: 가짜파일, SYNK_LOCALCHECK_DIR: 결과방 };
  for (const k of ['GEMINI_MODEL', 'GEMINI_GRAMMAR_MODEL', 'SYNK_LOCALCHECK_BATCH', 'FAKE_MODE', 'FAKE_EMPTY_ID', 'FAKE_AWKWARD_ID']) delete 기본env[k];
  const 도구 = path.join(__dirname, '..', 'tools', '현지어대조.js');
  return {
    방, 준비, 밖, 앞, opus: 밖.replace(/\.json$/, '') + '.역번역_질문.md',
    글쓰기: (줄) => fs.writeFileSync(글, JSON.stringify({ 꼴: '판본글/1', 편: 'LAB_시험편', 판본: 'TH', 언어: 'th', 나라: ['TH'], 틀: '이야기', 줄 }, null, 2) + '\n'),
    지문: () => require('node:crypto').createHash('sha256').update(fs.readFileSync(글)).digest('hex'),
    run: (args, env = {}) => spawnSync(process.execPath, [도구, '--판본', 편, '--키', 'TH', ...args], { env: { ...기본env, ...env }, encoding: 'utf8' }),
    현지어: () => JSON.parse(fs.readFileSync(준비, 'utf8')).돌림.판본.TH.검수?.현지어,
    부른것: () => (fs.existsSync(부른) ? fs.readFileSync(부른, 'utf8').trim().split('\n').filter(Boolean) : []),
    부른지우기: () => fs.writeFileSync(부른, ''),
    결과: () => JSON.parse(fs.readFileSync(밖, 'utf8')),
    쓰기: (f, 기록) => fs.writeFileSync(f, JSON.stringify(기록, null, 2) + '\n'),
    끝: () => fs.rmSync(방, { recursive: true, force: true }),
  };
}
// 결과 파일의 줄 한 칸(앞 실행이 남긴 꼴)
const 결과줄 = (id, 더 = {}) => {
  const z = 판본줄.find((x) => x.id === id);
  return { id, 편: 'LAB_시험편', 판본: 'TH', 칸: z.칸, 대조: '직역', 원문: z.원문, 번역: z.글, 장면: '', 문법: '정상', 문제: '', 고침: '', 불편: '', 직역: `직역 LAB_시험편#${id}`, 웃음까닭: '', 판정: '거름망 통과', 까닭: [], ...더 };
};
const 판정불능 = { 문법: null, 판정: '검수 필요', 까닭: ['문법 판정불능'] };

test('R2 GA1 — 한 응답에 정식 열쇠(랩#s1 어색)와 맨 id(s1 정상)가 함께 오면 순서와 상관없이 정식 답이 이긴다', async () => {
  const 줄들 = C.판본글줄({ 편: '랩', 판본: 'TH', 줄: [{ id: 's1', 칸: '머리', 글: 'ก' }, { id: 'p4', 칸: '게시글', 글: 'ข' }] }, '랩.json');
  const 문법답 = (앞뒤) => 각본((호출, 줄) => (호출.층 === '문법' ? JSON.stringify({ 줄: 줄.flatMap((x) => (x.id === '랩#s1' ? 앞뒤 : [{ id: x.id, 판정: '정상' }])) }) : undefined));
  for (const [이름, 앞뒤] of [
    ['정식 먼저', [{ id: '랩#s1', 판정: '어색', 문제: '어순' }, { id: 's1', 판정: '정상' }]],
    ['맨 id 먼저', [{ id: 's1', 판정: '정상' }, { id: '랩#s1', 판정: '어색', 문제: '어순' }]],
  ]) {
    const g = 문법답(앞뒤);
    const r = await C.대조하기({ 줄들, 언어이름: '태국어', 부름: g.부름, 문법모델: 'carbon', 역모델: 'hydrogen' });
    assert.equal(r.줄[0].문법, '어색', 이름);
    assert.equal(r.줄[0].문제, '어순', 이름);
    assert.deepEqual(r.줄[0].까닭, ['문법 어색'], 이름);
    assert.equal(r.줄[1].판정, '거름망 통과', 이름);
    assert.equal(g.층('문법').length, 1, `${이름}: 빠진 줄이 없어 다시 묻지 않는다`);
  }
  // 정식 답이 쓸 수 없는 답(판정 「모름」)이면 맨 id의 쓸 수 있는 답을 받는다
  const g = 문법답([{ id: '랩#s1', 판정: '모름' }, { id: 's1', 판정: '정상' }]);
  const r = await C.대조하기({ 줄들, 언어이름: '태국어', 부름: g.부름, 문법모델: 'carbon', 역모델: 'hydrogen' });
  assert.equal(r.줄[0].문법, '정상');
  assert.equal(r.줄[0].판정, '거름망 통과');

  // 명령줄 --판본 --기록 — 정식 「어색」이 맨 id 「정상」에 덮이지 않아 「검수 필요」로 남는다(두 순서 모두)
  const 판 = 판본판('현지어R2GA1-');
  try {
    for (const 모드 of ['정식먼저', '맨먼저']) {
      const 기록 = 판.run(['--다시모두', '--기록', '--뜻대조', '세 줄의 직역을 원문과 견줌'], { FAKE_MODE: 모드 });
      assert.equal(기록.status, 2, `${모드}: ${기록.stdout}${기록.stderr}`);
      assert.equal(판.결과().줄.find((x) => x.id === 's1').문법, '어색', 모드);
      assert.equal(판.현지어().결과, '검수 필요', 모드);
      assert.match(판.현지어().문제[0], /검수 필요한 줄 1 — s1\(문법 어색\)/, 모드);
    }
  } finally {
    판.끝();
  }
});

test('R2 GA2 — 이미 통과한 줄에 단 --판정은 부르기 전에 멈추고, 재시도 통과로 실패한 실행은 방금 통과한 줄만 갈아 끼워 다른 줄의 사람판정 · Opus 직역을 지킨다', () => {
  const 판 = 판본판('현지어R2GA2-');
  const p4 = 결과줄('p4', { 문법: '어색', 문제: '어순', 판정: '검수 필요', 까닭: ['문법 어색'], 사람판정: { 까닭: '태국어 구어에서 흔한 어순이라 그대로 둔다', 때: '2026-12-03T00:00:00.000Z' }, 직역Opus: 'Opus가 옮긴 p4', 웃음까닭Opus: '' });
  const 메모 = ['--기록', '--뜻대조', '세 줄의 직역을 원문과 견줌'];
  try {
    // ① s1은 앞 결과에서 통과 — --다시 p4 --판정 s1은 모델을 부르기 전에 종료 1, 결과 파일은 한 글자도 안 바뀐다
    판.쓰기(판.밖, { 도구: 'tools/현지어대조.js', 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-hydrogen', 줄: [결과줄('s1'), 결과줄('p3'), p4] });
    const 앞글 = fs.readFileSync(판.밖, 'utf8');
    const 하나 = 판.run(['--다시', 'p4', '--판정', 's1=통과한 줄에 판정을 달아 본다', ...메모]);
    assert.equal(하나.status, 1, 하나.stdout + 하나.stderr);
    assert.match(하나.stderr, /실행 오류: 줄 「s1」는 거름망을 통과했다 — 통과한 줄에는 판정을 달지 않는다/);
    assert.deepEqual(판.부른것(), [], '부르기 전에 멈춘다');
    assert.equal(fs.readFileSync(판.밖, 'utf8'), 앞글, 'p4의 사람판정 · 직역Opus가 든 결과 파일을 덮지 않는다');
    assert.ok(!fs.existsSync(판.opus), 'Opus 질문도 쓰지 않는다');
    assert.equal(판.현지어(), undefined);

    // ② s1은 앞 실행에서 역번역 없음 — --다시 p4 --판정 s1을 줬는데 재시도에서 통과: s1의 새 직역만 갈아 끼우고 p4 · p3은 그대로, 종료 1
    판.쓰기(판.밖, { 도구: 'tools/현지어대조.js', 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: [결과줄('s1', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'] }), 결과줄('p3'), p4] });
    const 둘 = 판.run(['--다시', 'p4', '--판정', 's1=역번역이 비어 사람이 직접 원문과 견줬다', ...메모]);
    assert.equal(둘.status, 1, 둘.stdout + 둘.stderr);
    assert.match(둘.stderr, /실행 오류: 줄 「s1」는 이번 재시도에서 거름망을 통과했다\(새 결과는 저장함\)/);
    assert.deepEqual(판.부른것().map((x) => x.split(' ')[2].split(',').sort().join()), ['LAB_시험편#p4,LAB_시험편#s1', 'LAB_시험편#p4,LAB_시험편#s1'], 's1 · p4를 다시 물었다');
    const 둘결과 = 판.결과();
    const s1 = 둘결과.줄.find((x) => x.id === 's1');
    assert.equal(s1.판정, '거름망 통과');
    assert.equal(s1.직역, '직역 LAB_시험편#s1', 's1의 새 직역은 저장했다');
    assert.equal(s1.사람판정, undefined, '실패한 실행의 --판정은 적지 않는다');
    assert.deepEqual(둘결과.줄.find((x) => x.id === 'p4'), p4, '--다시로 함께 본 p4(이번엔 정상)의 사람판정 · 직역Opus · 앞 판정은 그대로');
    assert.deepEqual(둘결과.줄.find((x) => x.id === 'p3'), 결과줄('p3'));
    assert.deepEqual(둘결과.줄.map((x) => x.id), ['s1', 'p3', 'p4'], '줄 차례도 그대로');
    assert.equal(둘결과.역모델, 'gemini-4-neon · gemini-4-hydrogen', '갈아 끼운 줄을 부른 이번 모델을 더한다');
    assert.equal(둘결과.문법모델, 'gemini-4-carbon');
    const 질문 = fs.readFileSync(판.opus, 'utf8');
    assert.match(질문, /\[LAB_시험편#s1\]/);
    assert.ok(!질문.includes('LAB_시험편#p4'), 'Opus 질문은 갈아 끼운 줄만');
    assert.equal(판.현지어(), undefined, '준비.json은 그대로');

    // ③ 판정 없이 다시 — 지켜 둔 p4 사람판정을 이어 부르지 않고 통과, 모델은 줄을 댄 결과 파일의 모델
    판.부른지우기();
    const 셋 = 판.run(메모);
    assert.equal(셋.status, 0, 셋.stdout + 셋.stderr);
    assert.deepEqual(판.부른것(), []);
    assert.equal(판.현지어().결과, '통과');
    assert.deepEqual(판.현지어().판정줄.map((z) => z.줄), ['p4']);
    assert.equal(판.현지어().역모델, 'gemini-4-neon · gemini-4-hydrogen');

    // ④ 결과 파일이 아직 없는 첫 실행이면 잃을 앞 기록이 없으니 새 결과를 통째로 쓰고 종료 1
    fs.rmSync(판.밖);
    const 넷 = 판.run(['--판정', 's1=처음부터 사람이 원문과 견줬다', ...메모]);
    assert.equal(넷.status, 1, 넷.stdout + 넷.stderr);
    assert.deepEqual(판.결과().줄.map((x) => [x.id, x.판정, x.사람판정]), [['s1', '거름망 통과', undefined], ['p3', '거름망 통과', undefined], ['p4', '거름망 통과', undefined]]);
    assert.equal(판.결과().역모델, 'gemini-4-hydrogen');
  } finally {
    판.끝();
  }
});

test('R2 GA3 · CA2 — 다시 묻지 않은 판본 기록의 모델은 실제로 줄을 댄 앞 결과 파일의 모델이고, 두 파일에서 섞여 오면 둘 다 적는다', () => {
  // 순수 — 줄을 대지 않은 파일의 모델은 세지 않고, 모델 기록이 없으면 null(부른 쪽이 이번 설정값으로 대신한다)
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '현지어R2GA3단위-'));
  try {
    const a = path.join(방, 'a.json'), b = path.join(방, 'b.json'), c = path.join(방, 'c.json');
    fs.writeFileSync(a, JSON.stringify({ 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: [{ id: 's1', 번역: '가', ...판정불능 }] }));
    fs.writeFileSync(b, JSON.stringify({ 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-hydrogen', 줄: [{ id: 's1', 번역: '가', 판정: '거름망 통과', 문법: '정상', 까닭: [], 직역: '직역' }] }));
    fs.writeFileSync(c, JSON.stringify({ 줄: [{ id: 's1', 번역: '가', 판정: '거름망 통과', 문법: '정상', 까닭: [], 직역: '직역' }] }));
    const 줄들 = [{ id: 's1', 편: '편', 글: '가' }];
    const m = C.앞결과모으기([a, b], 줄들);
    assert.deepEqual([...m.keys()], ['편#s1']);
    assert.deepEqual(Object.getOwnPropertySymbols(m), [], 'Map에 속성을 달지 않는다');
    assert.ok(!('차례' in m.get('편#s1')) && !('파일' in m.get('편#s1')), '줄 결과에도 속성을 달지 않는다');
    assert.deepEqual(C.이은모델(m, ['편#s1']), { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-hydrogen' });
    assert.deepEqual(C.이은모델(C.앞결과모으기([c, a], 줄들), ['편#s1']), { 문법모델: null, 역모델: null });
    assert.deepEqual(C.이은모델(new Map(), ['편#s1']), { 문법모델: null, 역모델: null });
    assert.deepEqual(C.이은모델(null, []), { 문법모델: null, 역모델: null });
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }

  const 판 = 판본판('현지어R2GA3-');
  const 설정 = { GEMINI_GRAMMAR_MODEL: 'gemini-4-설정문법' };
  const 메모 = ['--역모델', 'gemini-4-argon', '--기록', '--뜻대조', '세 줄의 직역을 원문과 견줌'];
  try {
    // ① 밖은 neon으로 판정불능만, .앞은 hydrogen으로 통과 — 줄을 댄 .앞의 hydrogen을 적는다(밖의 neon도 이번 설정 argon도 아니다)
    판.쓰기(판.밖, { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: 판본줄.map((z) => 결과줄(z.id, { ...판정불능, 직역: '' })) });
    판.쓰기(판.앞, { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-hydrogen', 줄: 판본줄.map((z) => 결과줄(z.id)) });
    const 하나 = 판.run(메모, 설정);
    assert.equal(하나.status, 0, 하나.stdout + 하나.stderr);
    assert.deepEqual(판.부른것(), []);
    assert.equal(판.결과().다시본줄, 0);
    assert.equal(판.결과().역모델, 'gemini-4-hydrogen');
    assert.equal(판.결과().문법모델, 'gemini-4-carbon');
    assert.equal(판.현지어().역모델, 'gemini-4-hydrogen');
    assert.equal(판.현지어().문법모델, 'gemini-4-carbon');
    assert.match(하나.stdout, /직역 역번역 gemini-4-hydrogen — 이번엔 부르지 않고 앞 결과를 이음/);

    // ② s1 · p3은 밖(carbon 역번역), p4는 .앞(hydrogen)에서 섞여 온다 — 둘 다 적는다(파일 차례, 같은 이름은 한 번)
    판.쓰기(판.밖, { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-carbon', 줄: [결과줄('s1'), 결과줄('p3'), 결과줄('p4', { ...판정불능 })] });
    판.쓰기(판.앞, { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-hydrogen', 줄: [결과줄('p4')] });
    const 둘 = 판.run(메모, 설정);
    assert.equal(둘.status, 0, 둘.stdout + 둘.stderr);
    assert.deepEqual(판.부른것(), []);
    assert.equal(판.결과().역모델, 'gemini-4-carbon · gemini-4-hydrogen');
    assert.equal(판.결과().문법모델, 'gemini-4-carbon');
    assert.equal(판.현지어().역모델, 'gemini-4-carbon · gemini-4-hydrogen');

    // ③ 줄을 댄 파일에 모델 기록이 없고 호출도 0회면 부르지 않은 이번 설정값(argon · 설정문법)을 지어내지 않고 null로 남긴다(r5 GA4)
    판.쓰기(판.밖, { 줄: 판본줄.map((z) => 결과줄(z.id)) });
    fs.rmSync(판.앞);
    const 셋 = 판.run(메모, 설정);
    assert.equal(셋.status, 0, 셋.stdout + 셋.stderr);
    assert.deepEqual(판.부른것(), []);
    assert.equal(판.결과().역모델, null);
    assert.equal(판.결과().문법모델, null);
    assert.equal(판.현지어().역모델, null);
    assert.equal(판.현지어().문법모델, null);
    assert.ok(!/argon|설정문법/.test(JSON.stringify(판.현지어())), '부르지 않은 설정값은 준비.json에 없다');
    assert.match(셋.stdout, /문법 채점 앞 결과 기록 없음\(high\) · 직역 역번역 앞 결과 기록 없음 — 이번엔 부르지 않고 앞 결과를 이음/);
  } finally {
    판.끝();
  }
});

test('R2 GA4 — --대조표의 같은 id 답은 빈 직역 뒤의 쓸 수 있는 직역을 붙이고, 쓸 수 있는 직역 뒤의 빈 직역은 덮지 않는다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '현지어R2GA4-'));
  const 표 = path.join(방, '결과.json');
  const 답 = path.join(방, 'opus.md');
  const 도구 = path.join(__dirname, '..', 'tools', '현지어대조.js');
  try {
    for (const [이름, 답줄, 기대] of [
      ['빈 글 뒤 직역', [{ id: '1', 직역: '' }, { id: '1', 직역: '유효한 직역' }], '유효한 직역'],
      ['객체 뒤 직역', [{ id: '1', 직역: { 한국어: '객체' } }, { id: '1', 직역: '객체 뒤 유효한 직역' }], '객체 뒤 유효한 직역'],
      ['직역 뒤 빈 글', [{ id: '1', 직역: '먼저 온 유효한 직역' }, { id: '1', 직역: '  ' }], '먼저 온 유효한 직역'],
      ['직역 뒤 객체', [{ id: '1', 직역: '먼저 온 직역' }, { id: '1', 직역: {} }], '먼저 온 직역'],
    ]) {
      fs.writeFileSync(표, JSON.stringify({ 언어: '버마어', 줄: [{ id: '1', 대조: '직역', 원문: '원문', 번역: '번역', 문법: '정상', 판정: '거름망 통과', 까닭: [], 직역: '직역' }] }));
      fs.writeFileSync(답, JSON.stringify({ 줄: 답줄 }));
      const t = spawnSync(process.execPath, [도구, '--대조표', 표, '--역번역답', 답], { encoding: 'utf8' });
      assert.equal(t.status, 0, `${이름}: ${t.stdout}${t.stderr}`);
      assert.match(t.stdout, /Opus 직역 1\/1줄을 붙였다/, 이름);
      assert.equal(JSON.parse(fs.readFileSync(표, 'utf8')).줄[0].직역Opus, 기대, 이름);
    }
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

// ── 12-03 3회차 교차 검수(lab-check-bottleneck-20261203-r3) GA1 ~ GA5 회귀 ──
// 불변식 1: 결과 줄마다 그 줄을 낸 모델을 적고, 머리 · 준비.json의 모델은 「줄」 배열에 실제로 든 줄들의 모델에서만 계산한다.
// 불변식 2: 실패한 --판정 실행의 부분 저장은 --판정 줄 중 방금 통과한 줄만 갈아 끼우고, 글이 바뀌었으면 글지문을 비운다.
// 불변식 3: --대조표의 같은 id 답은 더 많이 채운 답(직역 > 웃음까닭)을 받는다.
const R3메모 = ['--기록', '--뜻대조', '남은 줄의 직역을 원문과 견줌'];
const R3판정 = (id) => ['--판정', `${id}=역번역이 비어 사람이 직접 원문과 견줬다`];

test('R3 GA1 — 줄마다 낸 모델을 적어, 글.json에서 빠진 줄(p4 hydrogen)의 모델은 다음 기록에 남지 않는다', () => {
  // 순수 — 머리 모델은 줄들의 모델만 모으고, 앞머리는 이름 차례만 정한다. 어느 줄에도 없을 때만 기본값
  assert.equal(C.줄모델([{ 역모델: 'n' }, { 역모델: 'h' }, { 역모델: 'n' }], '역모델'), 'n · h');
  assert.equal(C.줄모델([{ 역모델: 'h' }, { 역모델: 'n' }], '역모델', { 앞머리: ['n'] }), 'n · h', '앞 기록 머리 차례가 먼저');
  assert.equal(C.줄모델([{ 역모델: 'n' }], '역모델', { 앞머리: ['h · n'], 기본값: 'd' }), 'n', '줄에 없는 앞머리 이름은 적지 않는다');
  assert.equal(C.줄모델([{}, null, { 역모델: null }], '역모델', { 기본값: 'd' }), 'd');
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '현지어R3GA1단위-'));
  try {
    // 머리는 「neon · hydrogen」이지만 줄마다 모델이 적힌 결과 — 이은 줄 s1의 모델은 그 줄의 neon뿐이다(머리 전체를 줄의 출처로 읽지 않는다)
    const a = path.join(방, 'a.json');
    const 통과 = { 판정: '거름망 통과', 문법: '정상', 까닭: [], 직역: '직역' };
    fs.writeFileSync(a, JSON.stringify({ 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon · gemini-4-hydrogen', 줄: [
      { id: 's1', 번역: '가', ...통과, 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon' },
      { id: 'p4', 번역: '라', ...통과, 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-hydrogen' },
    ] }));
    const m = C.앞결과모으기([a], [{ id: 's1', 편: '편', 글: '가' }]);
    assert.deepEqual(C.이은모델(m, ['편#s1']), { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon' });
    assert.ok(!('차례' in m.get('편#s1')) && !('파일' in m.get('편#s1')), '줄 결과에 임시 속성을 달지 않는다');
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }

  const 판 = 판본판('현지어R3GA1-');
  try {
    // ① neon으로 셋을 물었는데 p4 직역이 (다시 물어도) 비었다
    const 하나 = 판.run(['--역모델', 'gemini-4-neon'], { FAKE_EMPTY_ID: 'LAB_시험편#p4' });
    assert.equal(하나.status, 2, 하나.stdout + 하나.stderr);
    // ② 기본(hydrogen)으로 다시 — p4만 다시 묻고 s1 · p3은 neon 결과를 잇는다. 줄마다 낸 모델이 남는다
    판.부른지우기();
    const 둘 = 판.run([]);
    assert.equal(둘.status, 0, 둘.stdout + 둘.stderr);
    assert.deepEqual(판.부른것(), ['문법 gemini-4-carbon LAB_시험편#p4', '역 gemini-4-hydrogen LAB_시험편#p4']);
    assert.deepEqual(판.결과().줄.map((r) => [r.id, r.역모델, r.문법모델]), [['s1', 'gemini-4-neon', 'gemini-4-carbon'], ['p3', 'gemini-4-neon', 'gemini-4-carbon'], ['p4', 'gemini-4-hydrogen', 'gemini-4-carbon']]);
    assert.equal(판.결과().역모델, 'gemini-4-neon · gemini-4-hydrogen');
    // ③ 글.json에서 p4를 빼고 기록 — 호출 없이 s1 · p3만 이으니 결과 파일 · 준비.json에 hydrogen이 남지 않는다
    판.글쓰기(판본줄.filter((z) => z.id !== 'p4'));
    판.부른지우기();
    const 셋 = 판.run(R3메모);
    assert.equal(셋.status, 0, 셋.stdout + 셋.stderr);
    assert.deepEqual(판.부른것(), []);
    assert.deepEqual(판.결과().줄.map((r) => r.id), ['s1', 'p3']);
    assert.equal(판.결과().역모델, 'gemini-4-neon');
    assert.equal(판.결과().문법모델, 'gemini-4-carbon');
    assert.equal(판.현지어().역모델, 'gemini-4-neon');
    assert.equal(판.현지어().문법모델, 'gemini-4-carbon');
    assert.equal(판.현지어().결과, '통과');
    assert.match(셋.stdout, /직역 역번역 gemini-4-neon — 이번엔 부르지 않고 앞 결과를 이음/);
  } finally {
    판.끝();
  }
});

test('R3 GA2 — 재시도 통과로 실패한 실행의 부분 저장은 글.json이 앞 기록 뒤에 바뀌었으면 글지문을 비우고, 그대로면 지금 지문을 둔다', () => {
  const 판 = 판본판('현지어R3GA2-');
  const 역번역없는s1 = 결과줄('s1', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'], 직역Opus: 'Opus가 옮긴 옛 s1', 웃음까닭Opus: '' });
  try {
    const 옛지문 = 판.지문();
    const 앞기록 = { 도구: 'tools/현지어대조.js', 글지문: 옛지문, 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-hydrogen', 줄: [역번역없는s1, 결과줄('p3'), 결과줄('p4')] };
    // ① 글.json 그대로 — --판정 s1이 재시도에서 통과: 부분 저장의 글지문은 지금 지문
    판.쓰기(판.밖, 앞기록);
    const 하나 = 판.run([...R3판정('s1'), ...R3메모]);
    assert.equal(하나.status, 1, 하나.stdout + 하나.stderr);
    assert.equal(판.결과().글지문, 옛지문);
    assert.equal(판.결과().줄.find((x) => x.id === 's1').직역Opus, 'Opus가 옮긴 옛 s1', '글이 같은 줄은 앞서 붙인 Opus 직역을 잇는다');
    // ② s1의 글을 고친 뒤 — 같은 앞 기록에서 --판정 s1이 새 글로 통과: s1은 새 글로 갈아 끼우고, 옛 글.json의 SHA-256은 남기지 않는다
    판.쓰기(판.밖, 앞기록);
    판.글쓰기(판본줄.map((z) => (z.id === 's1' ? { ...z, 글: 'อย่าไปนะ' } : z)));
    판.부른지우기();
    const 둘 = 판.run([...R3판정('s1'), ...R3메모]);
    assert.equal(둘.status, 1, 둘.stdout + 둘.stderr);
    assert.match(둘.stderr, /줄 「s1」는 이번 재시도에서 거름망을 통과했다\(새 결과는 저장함\)/);
    assert.deepEqual(판.부른것(), ['문법 gemini-4-carbon LAB_시험편#s1', '역 gemini-4-hydrogen LAB_시험편#s1']);
    const j = 판.결과();
    const s1 = j.줄.find((x) => x.id === 's1');
    assert.equal(s1.번역, 'อย่าไปนะ');
    assert.equal(s1.판정, '거름망 통과');
    assert.equal(s1.직역Opus, undefined, '글이 바뀐 줄의 옛 Opus 직역은 잇지 않는다');
    assert.notEqual(판.지문(), 옛지문);
    assert.equal(j.글지문, null, '새 글과 옛 SHA-256을 한 파일에 섞지 않는다');
    assert.equal(판.현지어(), undefined, '준비.json은 그대로');
  } finally {
    판.끝();
  }
});

test('R3 GA3 — --대조표의 같은 웃음 줄 id 답은 직역+웃음까닭 뒤에 직역만 온 답이 웃음까닭을 지우지 않는다(더 많이 채운 답)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '현지어R3GA3-'));
  const 표 = path.join(방, '결과.json');
  const 답 = path.join(방, 'opus.md');
  const 도구 = path.join(__dirname, '..', 'tools', '현지어대조.js');
  const 가득 = { id: 'g1', 직역: '배꼽이 빠진다', 웃음까닭: '글자 그대로 옮겨 웃긴다' };
  try {
    for (const [이름, 답줄, 직역, 까닭] of [
      ['직역+까닭 뒤 직역만', [가득, { id: 'g1', 직역: '배꼽 빠짐', 웃음까닭: '' }], '배꼽이 빠진다', '글자 그대로 옮겨 웃긴다'],
      ['직역+까닭 뒤 까닭 없는 직역(칸 없음)', [가득, { id: 'g1', 직역: '배꼽 빠짐' }], '배꼽이 빠진다', '글자 그대로 옮겨 웃긴다'],
      ['직역만 뒤 직역+까닭', [{ id: 'g1', 직역: '배꼽 빠짐' }, 가득], '배꼽이 빠진다', '글자 그대로 옮겨 웃긴다'],
      ['까닭만 뒤 직역만 — 직역이 먼저', [{ id: 'g1', 직역: '', 웃음까닭: '까닭만' }, { id: 'g1', 직역: '배꼽 빠짐' }], '배꼽 빠짐', ''],
    ]) {
      fs.writeFileSync(표, JSON.stringify({ 언어: '태국어', 줄: [{ id: 'g1', 칸: '개그', 대조: '웃음', 원문: '배꼽 빠지겠다', 번역: 'สะดือหลุด', 문법: '정상', 판정: '거름망 통과', 까닭: [], 직역: '직역' }] }));
      fs.writeFileSync(답, JSON.stringify({ 줄: 답줄 }));
      const t = spawnSync(process.execPath, [도구, '--대조표', 표, '--역번역답', 답], { encoding: 'utf8' });
      assert.equal(t.status, 0, `${이름}: ${t.stdout}${t.stderr}`);
      const r = JSON.parse(fs.readFileSync(표, 'utf8')).줄[0];
      assert.equal(r.직역Opus, 직역, 이름);
      assert.equal(r.웃음까닭Opus, 까닭, 이름);
    }
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

test('R3 GA4 — --다시 p4 --판정 s1이 둘 다 통과해도 실패한 실행은 --판정 줄(s1)만 갈아 끼우고, 사람판정 없는 p4의 Opus 직역 · 앞 상태를 지킨다', () => {
  const 판 = 판본판('현지어R3GA4-');
  const p4 = 결과줄('p4', { 문법: '어색', 문제: '어순', 판정: '검수 필요', 까닭: ['문법 어색'], 직역Opus: 'Opus가 옮긴 p4', 웃음까닭Opus: '' });
  const 옛s1 = 결과줄('s1', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'], 직역Opus: 'Opus가 옮긴 s1', 웃음까닭Opus: '' });
  try {
    판.쓰기(판.밖, { 도구: 'tools/현지어대조.js', 글지문: 판.지문(), 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-hydrogen', 줄: [옛s1, 결과줄('p3'), p4] });
    const 둘 = 판.run(['--다시', 'p4', ...R3판정('s1'), ...R3메모]);
    assert.equal(둘.status, 1, 둘.stdout + 둘.stderr);
    assert.match(둘.stderr, /줄 「s1」는 이번 재시도에서 거름망을 통과했다\(새 결과는 저장함\)/);
    assert.ok(!/「p4」/.test(둘.stderr), '--판정을 달지 않은 p4는 오류 줄에 없다');
    assert.deepEqual(판.부른것().map((x) => x.split(' ')[2].split(',').sort().join()), ['LAB_시험편#p4,LAB_시험편#s1', 'LAB_시험편#p4,LAB_시험편#s1'], 's1 · p4를 다시 물었고 둘 다 정상으로 통과했다');
    const j = 판.결과();
    assert.deepEqual(j.줄.find((x) => x.id === 'p4'), p4, 'p4는 이번에 통과했어도 --판정 줄이 아니라 앞 기록 그대로(직역Opus · 검수 필요)');
    assert.deepEqual(j.줄.find((x) => x.id === 'p3'), 결과줄('p3'));
    const s1 = j.줄.find((x) => x.id === 's1');
    assert.equal(s1.판정, '거름망 통과');
    assert.equal(s1.직역, '직역 LAB_시험편#s1');
    assert.equal(s1.직역Opus, 'Opus가 옮긴 s1', '갈아 끼운 s1도 글이 그대로라 Opus 직역을 잇는다');
    assert.equal(s1.사람판정, undefined);
    assert.equal(s1.역모델, 'gemini-4-hydrogen');
    assert.deepEqual(j.줄.map((x) => x.id), ['s1', 'p3', 'p4']);
    assert.equal(j.글지문, 판.지문());
    assert.ok(!fs.readFileSync(판.opus, 'utf8').includes('LAB_시험편#p4'), 'Opus 질문도 갈아 끼운 줄만');
    assert.equal(판.현지어(), undefined);
  } finally {
    판.끝();
  }
});

test('R3 GA5 — neon 판정불능 한 줄만 든 기록을 hydrogen 재시도로 갈아 끼우면 머리 역모델은 hydrogen만 남고, 이어 쓴 기록도 hydrogen', () => {
  for (const [꼴, 줄모델] of [['줄에 모델이 적힌 기록', { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon' }], ['구판 기록(머리에만 모델)', {}]]) {
    const 판 = 판본판('현지어R3GA5-');
    try {
      판.글쓰기(판본줄.filter((z) => z.id === 's1'));
      판.쓰기(판.밖, { 도구: 'tools/현지어대조.js', 글지문: 판.지문(), 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: [결과줄('s1', { ...판정불능, 직역: '', ...줄모델 })] });
      // ① 기본(hydrogen)으로 --판정 s1 — 재시도에서 통과해 종료 1, 유일한 줄 s1을 갈아 끼웠으니 neon은 남지 않는다
      const 하나 = 판.run([...R3판정('s1'), ...R3메모]);
      assert.equal(하나.status, 1, `${꼴}: ${하나.stdout}${하나.stderr}`);
      assert.deepEqual(판.부른것(), ['문법 gemini-4-carbon LAB_시험편#s1', '역 gemini-4-hydrogen LAB_시험편#s1'], 꼴);
      const j = 판.결과();
      assert.deepEqual(j.줄.map((x) => [x.id, x.판정, x.역모델]), [['s1', '거름망 통과', 'gemini-4-hydrogen']], 꼴);
      assert.equal(j.역모델, 'gemini-4-hydrogen', 꼴);
      assert.equal(j.문법모델, 'gemini-4-carbon', 꼴);
      assert.equal(j.구판출처, undefined, `${꼴}: 구판 줄이 모두 바뀌면 구판출처를 두지 않는다`);
      assert.equal(판.현지어(), undefined, 꼴);
      // ② 호출 없이 기록 — 갈아 끼운 s1을 이어 준비.json에도 hydrogen
      판.부른지우기();
      const 둘 = 판.run(R3메모);
      assert.equal(둘.status, 0, `${꼴}: ${둘.stdout}${둘.stderr}`);
      assert.deepEqual(판.부른것(), [], 꼴);
      assert.equal(판.결과().역모델, 'gemini-4-hydrogen', 꼴);
      assert.equal(판.현지어().역모델, 'gemini-4-hydrogen', 꼴);
      assert.equal(판.현지어().결과, '통과', 꼴);
    } finally {
      판.끝();
    }
  }
});
// ── 12-03 r4 설계검토(lab-check-bottleneck-20261203-r4) 보완 1 · 2 회귀 ──
// 보완 1: 구판 결과 파일의 부분 저장은 원래 머리를 「구판출처」에 고정하고, 줄 모델 없는 옛 줄은 그 칸으로만 폴백한다.
// 보완 2: 부분 저장에서 직역Opus · 웃음까닭Opus를 잇는 잣대는 글지문과 하나다(글지문이 다르면 잇지 않는다).
test('r4 보완 1 — 구판 결과 파일의 부분 저장은 원래 머리를 구판출처에 고정해, 남은 구판 줄(p3 · p4)이 새로 부른 hydrogen을 물려받지 않는다', () => {
  const 판 = 판본판('현지어R4구판-');
  try {
    판.쓰기(판.밖, { 도구: 'tools/현지어대조.js', 글지문: 판.지문(), 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: [결과줄('s1', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'] }), 결과줄('p3'), 결과줄('p4')] });
    const 줄글 = (id) => JSON.stringify(판.결과().줄.find((x) => x.id === id));
    const 앞p3 = 줄글('p3'), 앞p4 = 줄글('p4');
    // ① 기본(hydrogen)으로 --판정 s1 — 재시도에서 통과해 s1만 갈아 끼우고 종료 1
    const 하나 = 판.run([...R3판정('s1'), ...R3메모]);
    assert.equal(하나.status, 1, 하나.stdout + 하나.stderr);
    assert.deepEqual(판.부른것(), ['문법 gemini-4-carbon LAB_시험편#s1', '역 gemini-4-hydrogen LAB_시험편#s1']);
    const j = 판.결과();
    assert.equal(줄글('p3'), 앞p3, '구판 p3은 바이트 그대로(줄 모델을 써 넣지 않는다)');
    assert.equal(줄글('p4'), 앞p4, '구판 p4도 바이트 그대로');
    assert.equal(j.줄.find((x) => x.id === 's1').역모델, 'gemini-4-hydrogen');
    assert.deepEqual(j.구판출처, { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon' }, '구판 원래 머리를 고정 칸에 남긴다');
    assert.equal(j.역모델, 'gemini-4-neon · gemini-4-hydrogen');
    assert.equal(j.문법모델, 'gemini-4-carbon');
    assert.equal(판.현지어(), undefined);
    // ② 글.json에서 s1을 빼고 호출 없이 기록 — p3 · p4만 남으니 hydrogen은 결과 파일에도 준비.json에도 남지 않는다
    판.글쓰기(판본줄.filter((z) => z.id !== 's1'));
    판.부른지우기();
    const 둘 = 판.run(R3메모);
    assert.equal(둘.status, 0, 둘.stdout + 둘.stderr);
    assert.deepEqual(판.부른것(), []);
    const k = 판.결과();
    assert.deepEqual(k.줄.map((r) => [r.id, r.역모델]), [['p3', 'gemini-4-neon'], ['p4', 'gemini-4-neon']]);
    assert.equal(k.역모델, 'gemini-4-neon', '머리 전체(neon · hydrogen)를 구판 줄의 출처로 물려받지 않는다');
    assert.equal(k.문법모델, 'gemini-4-carbon');
    assert.equal(k.구판출처, undefined, '모든 줄에 줄 모델이 적힌 정상 저장에는 구판출처가 없다');
    assert.equal(판.현지어().역모델, 'gemini-4-neon');
    assert.equal(판.현지어().문법모델, 'gemini-4-carbon');
    assert.equal(판.현지어().결과, '통과');
    assert.match(둘.stdout, /직역 역번역 gemini-4-neon — 이번엔 부르지 않고 앞 결과를 이음/);
  } finally {
    판.끝();
  }
});

test('r4 보완 2 — 글.json이 바뀌어 글지문이 다르면, 글이 그대로인 s1을 갈아 끼워도 옛 직역Opus · 웃음까닭Opus를 잇지 않는다', () => {
  const 판 = 판본판('현지어R4지문-');
  const 줄모델 = { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-hydrogen' };
  try {
    판.글쓰기(판본줄.filter((z) => z.id !== 'p4'));
    const 옛지문 = 판.지문();
    const 옛s1 = 결과줄('s1', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'], 직역Opus: 'Opus가 옮긴 옛 s1', 웃음까닭Opus: '옛 웃음까닭', ...줄모델 });
    판.쓰기(판.밖, { 도구: 'tools/현지어대조.js', 글지문: 옛지문, 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-hydrogen', 줄: [옛s1, 결과줄('p3', 줄모델)] });
    // p3의 글만 고친다 — s1의 글은 그대로라 번역 문자열은 같지만 글지문은 달라진다
    판.글쓰기(판본줄.filter((z) => z.id !== 'p4').map((z) => (z.id === 'p3' ? { ...z, 글: 'จะพูดกับใครดี' } : z)));
    assert.notEqual(판.지문(), 옛지문);
    const 하나 = 판.run([...R3판정('s1'), ...R3메모]);
    assert.equal(하나.status, 1, 하나.stdout + 하나.stderr);
    assert.match(하나.stderr, /줄 「s1」는 이번 재시도에서 거름망을 통과했다\(새 결과는 저장함\)/);
    const j = 판.결과();
    assert.equal(j.글지문, null);
    const s1 = j.줄.find((x) => x.id === 's1');
    assert.equal(s1.번역, 'อย่าไป', 's1의 글은 그대로');
    assert.equal(s1.판정, '거름망 통과');
    assert.equal(s1.직역Opus, undefined, '글지문이 다르면 옛 Opus 직역을 잇지 않는다');
    assert.equal(s1.웃음까닭Opus, undefined, '웃음까닭Opus도 잇지 않는다');
    assert.deepEqual(j.줄.find((x) => x.id === 'p3'), 결과줄('p3', 줄모델), '--판정 줄이 아닌 p3은 앞 기록 그대로');
    assert.equal(j.구판출처, undefined, '줄마다 모델이 적힌 기록에는 구판출처를 두지 않는다');
    assert.equal(판.현지어(), undefined);
  } finally {
    판.끝();
  }
});

// ── 12-03 4회차 교차 검수(lab-check-bottleneck-20261203-r4) GA1 · GA4 · GA3 · GA2 회귀 ──
test('R4 GA1 · GA4 — 모델 칸이 null인 줄(모델 모름)은 다른 줄만 검사한 파일 머리의 모델(p4의 hydrogen)로 채우지 않는다', () => {
  // 순수 — 칸이 있으면 null이어도 그대로, 칸이 아예 없는 구판 줄만 머리로
  assert.deepEqual(C.이은모델(new Map(), []), { 문법모델: null, 역모델: null });
  const 판 = 판본판('현지어R4GA1-');
  try {
    // ① 모델 정보 없는 구판 기록(머리에도 줄에도 모델 없음) — s1 통과, p4 역번역 없음
    판.글쓰기(판본줄.filter((z) => z.id !== 'p3'));
    판.쓰기(판.밖, { 도구: 'tools/현지어대조.js', 글지문: 판.지문(), 줄: [결과줄('s1'), 결과줄('p4', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'] })] });
    const 하나 = 판.run([]);
    assert.equal(하나.status, 0, 하나.stdout + 하나.stderr);
    assert.deepEqual(판.부른것(), ['문법 gemini-4-carbon LAB_시험편#p4', '역 gemini-4-hydrogen LAB_시험편#p4']);
    const j = 판.결과();
    assert.deepEqual(j.줄.map((r) => [r.id, r.역모델, r.문법모델]), [['s1', null, null], ['p4', 'gemini-4-hydrogen', 'gemini-4-carbon']]);
    assert.equal(j.역모델, 'gemini-4-hydrogen');
    // ② 글.json에서 p4를 빼고 neon으로 기록 — 호출 0회, s1의 null을 머리의 hydrogen으로 채우지 않는다
    판.글쓰기(판본줄.filter((z) => z.id === 's1'));
    판.부른지우기();
    const 둘 = 판.run(['--역모델', 'gemini-4-neon', ...R3메모]);
    assert.equal(둘.status, 0, 둘.stdout + 둘.stderr);
    assert.deepEqual(판.부른것(), []);
    const k = 판.결과();
    assert.deepEqual(k.줄.map((r) => [r.id, r.역모델, r.문법모델]), [['s1', null, null]]);
    assert.equal(k.역모델, null, '호출 0회 · 출처 모르는 줄만 — 부르지 않은 neon을 적지 않는다(r5 GA4)');
    assert.equal(판.현지어().역모델, null);
    for (const 이름 of ['hydrogen', 'neon']) {
      assert.ok(!JSON.stringify(k).includes(이름), `${이름}이 결과 파일에 남지 않는다`);
      assert.ok(!JSON.stringify(판.현지어()).includes(이름), `${이름}이 준비.json에 남지 않는다`);
    }
    assert.equal(판.현지어().결과, '통과');
  } finally {
    판.끝();
  }
});

// ── 12-03 5회차 교차 검수(lab-check-bottleneck-20261203-r5) GA1 · GA2 · GA3 회귀 ──
// 실패한 --판정 실행의 부분 저장은 「밖 || .앞」 한 기준에서 갈아 끼울 줄만 바꿔 밖에 쓰고, Opus 직역은 밖 → .앞 차례로 찾는다.
test('R4 GA3 · R5 GA1 · GA2 · GA3 — 밖이 없고 .앞에만 앞 기록이 있으면 .앞 전체를 기준으로 s1만 갈아 끼워 밖에 쓰고, 이어진 실행에서도 p4의 검수 필요 · 직역Opus를 잃지 않는다', () => {
  const 판 = 판본판('현지어R5GA3-');
  const 줄모델 = { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon' };
  const 옛s1 = 결과줄('s1', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'], 직역Opus: 'Opus가 옮긴 s1', 웃음까닭Opus: '', ...줄모델 });
  const p4 = 결과줄('p4', { 문법: '어색', 문제: '어순', 판정: '검수 필요', 까닭: ['문법 어색'], 직역Opus: 'Opus가 옮긴 p4', 웃음까닭Opus: '', ...줄모델 });
  try {
    판.쓰기(판.앞, { 도구: 'tools/현지어대조.js', 글지문: 판.지문(), 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: [옛s1, 결과줄('p3', 줄모델), p4] });
    const 앞글 = fs.readFileSync(판.앞, 'utf8');
    assert.ok(!fs.existsSync(판.밖));
    // ① --다시 p4 --판정 s1 — 둘 다 통과해 종료 1. 밖 = .앞 전체에서 s1만 갈아 끼운 [s1(통과), p3, p4(검수 필요 · 직역Opus)], .앞은 그대로
    const 하나 = 판.run(['--다시', 'p4', ...R3판정('s1'), ...R3메모]);
    assert.equal(하나.status, 1, 하나.stdout + 하나.stderr);
    assert.match(하나.stderr, /줄 「s1」는 이번 재시도에서 거름망을 통과했다\(새 결과는 저장함\)/);
    const j = 판.결과();
    assert.deepEqual(j.줄.map((x) => [x.id, x.판정]), [['s1', '거름망 통과'], ['p3', '거름망 통과'], ['p4', '검수 필요']]);
    assert.equal(j.줄[0].직역Opus, 'Opus가 옮긴 s1', '글지문 · 글이 같아 .앞의 Opus 직역을 잇는다');
    assert.equal(j.줄[0].역모델, 'gemini-4-hydrogen');
    assert.deepEqual(j.줄[2], p4, '--판정 줄이 아닌 p4는 .앞 그대로(검수 필요 · 직역Opus)');
    assert.equal(j.글지문, 판.지문());
    assert.equal(j.역모델, 'gemini-4-neon · gemini-4-hydrogen');
    assert.equal(j.문법모델, 'gemini-4-carbon');
    assert.equal(fs.readFileSync(판.앞, 'utf8'), 앞글);
    assert.ok(!fs.readFileSync(판.opus, 'utf8').includes('LAB_시험편#p4'), 'Opus 질문은 갈아 끼운 줄만');
    assert.equal(판.현지어(), undefined);

    // GA2 — 그 밖에 --대조표를 돌려도 p4가 표에 남아 종료 2(s1 답만 붙이고 p4의 Opus 직역은 그대로)
    const 답 = path.join(판.방, 'opus답.json');
    fs.writeFileSync(답, JSON.stringify({ 줄: [{ id: 'LAB_시험편#s1', 직역: 'Opus가 다시 옮긴 s1' }] }));
    const 표 = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '현지어대조.js'), '--대조표', 판.밖, '--역번역답', 답], { encoding: 'utf8' });
    assert.equal(표.status, 2, 표.stdout + 표.stderr);
    assert.match(표.stdout, /\[p4\] LAB_시험편 · TH · 직역\(게시글\) — 검수 필요/);
    assert.match(표.stdout, /직역\(Opus\): Opus가 옮긴 p4/);
    assert.equal(판.결과().줄.find((x) => x.id === 'p4').직역Opus, 'Opus가 옮긴 p4');

    // GA1 · GA3 — 글을 바꾸지 않고 --다시 p4 --판정 p4: p4가 통과해 종료 1, 밖의 p4에서 Opus 직역을 이어 잃지 않는다
    판.부른지우기();
    const 둘 = 판.run(['--다시', 'p4', ...R3판정('p4'), ...R3메모]);
    assert.equal(둘.status, 1, 둘.stdout + 둘.stderr);
    assert.match(둘.stderr, /줄 「p4」는 이번 재시도에서 거름망을 통과했다\(새 결과는 저장함\)/);
    assert.deepEqual(판.부른것(), ['문법 gemini-4-carbon LAB_시험편#p4', '역 gemini-4-hydrogen LAB_시험편#p4']);
    const k = 판.결과();
    assert.deepEqual(k.줄.map((x) => [x.id, x.판정]), [['s1', '거름망 통과'], ['p3', '거름망 통과'], ['p4', '거름망 통과']]);
    const k4 = k.줄.find((x) => x.id === 'p4');
    assert.equal(k4.직역Opus, 'Opus가 옮긴 p4', 'p4의 Opus 직역을 잃지 않는다');
    assert.equal(k4.사람판정, undefined);
    assert.equal(k4.역모델, 'gemini-4-hydrogen');
    assert.equal(k.글지문, 판.지문());
    assert.equal(판.현지어(), undefined);

    // 이어서 호출 없이 기록 — 모두 이어 통과, p4의 Opus 직역은 그대로
    판.부른지우기();
    const 셋 = 판.run(R3메모);
    assert.equal(셋.status, 0, 셋.stdout + 셋.stderr);
    assert.deepEqual(판.부른것(), []);
    assert.equal(판.결과().줄.find((x) => x.id === 'p4').직역Opus, 'Opus가 옮긴 p4');
    assert.equal(판.현지어().결과, '통과');
    assert.equal(fs.readFileSync(판.앞, 'utf8'), 앞글);
  } finally {
    판.끝();
  }
});

test('R5 GA1 — s1만 든 낡은 밖과 p4(직역Opus)가 든 .앞이 함께 있으면, 실패한 --다시 p4 --판정 p4도 .앞에서 p4의 Opus 직역을 찾아 잇는다', () => {
  const 판 = 판본판('현지어R5GA1-');
  const 새모델 = { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-hydrogen' };
  const 옛모델 = { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon' };
  const s1 = 결과줄('s1', { 직역Opus: 'Opus가 옮긴 s1', 웃음까닭Opus: '', ...새모델 });
  const p4 = 결과줄('p4', { 문법: '어색', 문제: '어순', 판정: '검수 필요', 까닭: ['문법 어색'], 직역Opus: 'Opus가 옮긴 p4', 웃음까닭Opus: '', ...옛모델 });
  try {
    판.쓰기(판.밖, { 도구: 'tools/현지어대조.js', 글지문: null, 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-hydrogen', 줄: [s1] });
    판.쓰기(판.앞, { 도구: 'tools/현지어대조.js', 글지문: 판.지문(), 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: [결과줄('s1', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'], ...옛모델 }), 결과줄('p3', 옛모델), p4] });
    const 앞글 = fs.readFileSync(판.앞, 'utf8');
    const 하나 = 판.run(['--다시', 'p4', ...R3판정('p4'), ...R3메모]);
    assert.equal(하나.status, 1, 하나.stdout + 하나.stderr);
    assert.match(하나.stderr, /줄 「p4」는 이번 재시도에서 거름망을 통과했다\(새 결과는 저장함\)/);
    assert.deepEqual(판.부른것(), ['문법 gemini-4-carbon LAB_시험편#p4', '역 gemini-4-hydrogen LAB_시험편#p4']);
    const j = 판.결과();
    assert.deepEqual(j.줄[0], s1, '밖의 s1은 그대로');
    const j4 = j.줄.find((x) => x.id === 'p4');
    assert.equal(j4.판정, '거름망 통과');
    assert.equal(j4.직역Opus, 'Opus가 옮긴 p4', '밖에 없는 p4의 Opus 직역은 .앞에서 찾아 잇는다');
    assert.equal(j4.역모델, 'gemini-4-hydrogen');
    assert.equal(fs.readFileSync(판.앞, 'utf8'), 앞글);
    assert.equal(판.현지어(), undefined);
  } finally {
    판.끝();
  }
});

test('R4 GA2 — --대조표의 직역 줄은 웃음까닭 메모에 점수를 주지 않아 뒤의 고친 직역이 붙고, 웃음 줄은 직역+웃음까닭을 지킨다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '현지어R4GA2-'));
  const 표 = path.join(방, '결과.json');
  const 답 = path.join(방, 'opus.md');
  const 도구 = path.join(__dirname, '..', 'tools', '현지어대조.js');
  try {
    for (const [대조, 직역, 까닭] of [['직역', '고친 직역', ''], ['웃음', '초안', '쓸데없는 메모']]) {
      fs.writeFileSync(표, JSON.stringify({ 언어: '버마어', 줄: [{ id: '1', 대조, 원문: '원문', 번역: '번역', 문법: '정상', 판정: '거름망 통과', 까닭: [], 직역: '직역' }] }));
      fs.writeFileSync(답, JSON.stringify({ 줄: [{ id: '1', 직역: '초안', 웃음까닭: '쓸데없는 메모' }, { id: '1', 직역: '고친 직역', 웃음까닭: '' }] }));
      const t = spawnSync(process.execPath, [도구, '--대조표', 표, '--역번역답', 답], { encoding: 'utf8' });
      assert.equal(t.status, 0, `${대조}: ${t.stdout}${t.stderr}`);
      const r = JSON.parse(fs.readFileSync(표, 'utf8')).줄[0];
      assert.equal(r.직역Opus, 직역, 대조);
      assert.equal(r.웃음까닭Opus, 까닭, 대조);
    }
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

// ── 12-03 6회차 교차 검수(lab-check-bottleneck-20261203-r6) GA1 ~ GA4 회귀 ──
// 단일 정본 불변식: 실패한 --판정 실행의 부분 저장은 지금 글.json의 줄 차례로 [밖, .앞]에서 줄을 모은다(지운 줄은 되살리지 않고, 밖에 없는 .앞 줄은
// 잃지 않는다). 갈아 끼울 줄의 Opus 직역은 글지문이 지금 지문과 같은 기록에서만 밖 → .앞 차례로 찾는다.
const R6대조표 = (판, 답줄) => {
  const 답 = path.join(판.방, 'opus답.json');
  fs.writeFileSync(답, JSON.stringify({ 줄: 답줄 }));
  return spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '현지어대조.js'), '--대조표', 판.밖, '--역번역답', 답], { encoding: 'utf8' });
};

test('R6 GA1 — 밖이 없고 .앞에 p4(검수 필요)가 있어도, 글.json에서 p4를 지운 뒤의 실패한 --판정 s1은 p4를 밖에 되살리지 않고 --대조표도 종료 0', () => {
  const 판 = 판본판('현지어R6GA1-');
  const 줄모델 = { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon' };
  const p4 = 결과줄('p4', { 문법: '어색', 문제: '어순', 판정: '검수 필요', 까닭: ['문법 어색'], 직역Opus: 'Opus가 옮긴 p4', 웃음까닭Opus: '', ...줄모델 });
  try {
    const 옛지문 = 판.지문();
    판.쓰기(판.앞, { 도구: 'tools/현지어대조.js', 글지문: 옛지문, 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: [결과줄('s1', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'], ...줄모델 }), 결과줄('p3', 줄모델), p4] });
    const 앞글 = fs.readFileSync(판.앞, 'utf8');
    판.글쓰기(판본줄.filter((z) => z.id !== 'p4'));
    assert.notEqual(판.지문(), 옛지문);
    assert.ok(!fs.existsSync(판.밖));
    const 하나 = 판.run([...R3판정('s1'), ...R3메모]);
    assert.equal(하나.status, 1, 하나.stdout + 하나.stderr);
    assert.match(하나.stderr, /줄 「s1」는 이번 재시도에서 거름망을 통과했다\(새 결과는 저장함\)/);
    assert.deepEqual(판.부른것(), ['문법 gemini-4-carbon LAB_시험편#s1', '역 gemini-4-hydrogen LAB_시험편#s1']);
    const j = 판.결과();
    assert.deepEqual(j.줄.map((x) => [x.id, x.판정]), [['s1', '거름망 통과'], ['p3', '거름망 통과']], '글.json에서 지운 p4는 밖에 옮기지 않는다');
    const 글 = JSON.stringify(j);
    assert.ok(!글.includes('พิมพ์ในคอมเมนต์') && !글.includes('Opus가 옮긴 p4'), '지운 p4의 글 · Opus 직역이 결과 파일 어디에도 없다');
    assert.deepEqual(j.줄[1], 결과줄('p3', 줄모델), 'p3은 .앞 그대로');
    assert.equal(j.줄[0].역모델, 'gemini-4-hydrogen');
    assert.equal(j.글지문, null, '지금 글.json은 .앞이 본 글과 다르다');
    assert.equal(j.역모델, 'gemini-4-neon · gemini-4-hydrogen');
    assert.equal(j.문법모델, 'gemini-4-carbon');
    assert.equal(j.구판출처, undefined);
    assert.equal(fs.readFileSync(판.앞, 'utf8'), 앞글);
    assert.equal(판.현지어(), undefined);

    // 그 밖에 --대조표 — 남은 두 줄이 모두 통과라 종료 0, p4는 표에 없다
    const 표 = R6대조표(판, [{ id: 'LAB_시험편#s1', 직역: 'Opus가 옮긴 s1' }]);
    assert.equal(표.status, 0, 표.stdout + 표.stderr);
    assert.ok(!/\[p4\]/.test(표.stdout), 표.stdout);
    assert.match(표.stdout, /결과: 거름망 통과 2줄 · 검수 필요 0줄/);
  } finally {
    판.끝();
  }
});

test('R6 GA2 · GA4 — 글지문 없는 밖에 p4가 있든 없든 Opus 직역은 글지문이 맞는 .앞에서 찾고, 같은 --다시 p4 --판정 p4를 두 번 돌린 뒤 --기록까지 직역Opus · 웃음까닭Opus를 지킨다', () => {
  const 새모델 = { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-hydrogen' };
  const 옛모델 = { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon' };
  const s1 = 결과줄('s1', { 직역Opus: 'Opus가 옮긴 s1', 웃음까닭Opus: '', ...새모델 });
  const 앞p4 = 결과줄('p4', { 문법: '어색', 문제: '어순', 판정: '검수 필요', 까닭: ['문법 어색'], 직역Opus: 'Opus가 옮긴 p4', 웃음까닭Opus: '댓글을 부르는 말투', ...옛모델 });
  const 낡은p4 = 결과줄('p4', { 문법: '어색', 문제: '어순', 판정: '검수 필요', 까닭: ['문법 어색'], ...새모델 });
  for (const [꼴, 밖줄] of [['밖에 p4 없음(R5 GA1 꼴)', [s1]], ['밖에 직역Opus 없는 p4', [s1, 낡은p4]]]) {
    const 판 = 판본판('현지어R6GA2-');
    try {
      판.쓰기(판.밖, { 도구: 'tools/현지어대조.js', 글지문: null, 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-hydrogen', 줄: 밖줄 });
      판.쓰기(판.앞, { 도구: 'tools/현지어대조.js', 글지문: 판.지문(), 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: [결과줄('s1', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'], ...옛모델 }), 결과줄('p3', 옛모델), 앞p4] });
      const 앞글 = fs.readFileSync(판.앞, 'utf8');
      for (const 회 of ['첫째', '둘째']) {
        판.부른지우기();
        const t = 판.run(['--다시', 'p4', ...R3판정('p4'), ...R3메모]);
        assert.equal(t.status, 1, `${꼴} ${회}: ${t.stdout}${t.stderr}`);
        assert.match(t.stderr, /줄 「p4」는 이번 재시도에서 거름망을 통과했다\(새 결과는 저장함\)/, `${꼴} ${회}`);
        assert.deepEqual(판.부른것(), ['문법 gemini-4-carbon LAB_시험편#p4', '역 gemini-4-hydrogen LAB_시험편#p4'], `${꼴} ${회}`);
        const j = 판.결과();
        assert.deepEqual(j.줄.map((x) => x.id), ['s1', 'p3', 'p4'], `${꼴} ${회}: 글.json 차례로 밖 · .앞의 줄을 모은다`);
        assert.deepEqual(j.줄[0], s1, `${꼴} ${회}: 밖의 s1은 그대로`);
        const j4 = j.줄[2];
        assert.equal(j4.판정, '거름망 통과', `${꼴} ${회}`);
        assert.equal(j4.직역Opus, 'Opus가 옮긴 p4', `${꼴} ${회}: 글지문이 맞는 .앞에서 Opus 직역을 찾는다`);
        assert.equal(j4.웃음까닭Opus, '댓글을 부르는 말투', `${꼴} ${회}`);
        assert.equal(j4.사람판정, undefined, `${꼴} ${회}`);
        assert.equal(j4.역모델, 'gemini-4-hydrogen', `${꼴} ${회}`);
        assert.equal(j.글지문, null, `${꼴} ${회}: 밖의 글지문을 모르니 비운 채로 둔다`);
        assert.equal(fs.readFileSync(판.앞, 'utf8'), 앞글, `${꼴} ${회}`);
        assert.equal(판.현지어(), undefined, `${꼴} ${회}`);
      }
      // 이어서 호출 없이 기록 — 모두 이어 통과, p4의 Opus 직역 · 웃음까닭은 끝까지 그대로
      판.부른지우기();
      const 셋 = 판.run(R3메모);
      assert.equal(셋.status, 0, `${꼴}: ${셋.stdout}${셋.stderr}`);
      assert.deepEqual(판.부른것(), [], 꼴);
      const k4 = 판.결과().줄.find((x) => x.id === 'p4');
      assert.equal(k4.직역Opus, 'Opus가 옮긴 p4', 꼴);
      assert.equal(k4.웃음까닭Opus, '댓글을 부르는 말투', 꼴);
      assert.equal(판.현지어().결과, '통과', 꼴);
    } finally {
      판.끝();
    }
  }
});

test('R6 GA3 — 밖에 p3만 있고 .앞에 p4(검수 필요 · 직역Opus)가 있으면 실패한 --판정 s1이 s1 · p3 · p4를 모두 밖에 모으고 --대조표는 p4를 보여 종료 2, 구판 .앞의 p4는 밖의 모델로 물들지 않는다', () => {
  const 판 = 판본판('현지어R6GA3-');
  // 둘 다 구판(줄에 모델 없음) — 밖은 neon, .앞은 argon으로 낸 결과
  const 앞p4 = 결과줄('p4', { 문법: '어색', 문제: '어순', 판정: '검수 필요', 까닭: ['문법 어색'], 직역Opus: 'Opus가 옮긴 p4', 웃음까닭Opus: '' });
  try {
    판.쓰기(판.밖, { 도구: 'tools/현지어대조.js', 글지문: 판.지문(), 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: [결과줄('p3')] });
    판.쓰기(판.앞, { 도구: 'tools/현지어대조.js', 글지문: 판.지문(), 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-argon', 줄: [결과줄('s1', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'] }), 결과줄('p3'), 앞p4] });
    const 앞글 = fs.readFileSync(판.앞, 'utf8');
    const 하나 = 판.run([...R3판정('s1'), ...R3메모]);
    assert.equal(하나.status, 1, 하나.stdout + 하나.stderr);
    assert.match(하나.stderr, /줄 「s1」는 이번 재시도에서 거름망을 통과했다\(새 결과는 저장함\)/);
    assert.deepEqual(판.부른것(), ['문법 gemini-4-carbon LAB_시험편#s1', '역 gemini-4-hydrogen LAB_시험편#s1'], 'p3은 밖, p4는 .앞에서 잇고 s1만 다시 묻는다');
    const j = 판.결과();
    assert.deepEqual(j.줄.map((x) => [x.id, x.판정]), [['s1', '거름망 통과'], ['p3', '거름망 통과'], ['p4', '검수 필요']], '밖에 없는 .앞의 p4도 잃지 않는다');
    assert.equal(j.줄[0].역모델, 'gemini-4-hydrogen');
    assert.deepEqual(j.줄[1], 결과줄('p3'), '밖의 구판 p3은 바이트 그대로');
    assert.deepEqual(j.줄[2], { ...앞p4, 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-argon' }, '.앞에서 데려온 구판 p4는 .앞의 모델로 빈 칸만 채운다(밖의 neon이 아니다)');
    assert.deepEqual(j.구판출처, { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon' }, '구판출처는 밖의 원래 머리 — 남은 구판 줄은 밖의 p3뿐');
    assert.equal(j.역모델, 'gemini-4-neon · gemini-4-hydrogen · gemini-4-argon');
    assert.equal(j.문법모델, 'gemini-4-carbon');
    assert.equal(j.글지문, 판.지문());
    assert.equal(fs.readFileSync(판.앞, 'utf8'), 앞글);
    assert.equal(판.현지어(), undefined);

    // 그 밖에 --대조표 — p4가 표에 남아 종료 2(s1 답만 붙이고 p4의 Opus 직역은 그대로)
    const 표 = R6대조표(판, [{ id: 'LAB_시험편#s1', 직역: 'Opus가 옮긴 s1' }]);
    assert.equal(표.status, 2, 표.stdout + 표.stderr);
    assert.match(표.stdout, /\[p4\] LAB_시험편 · TH · 직역\(게시글\) — 검수 필요/);
    assert.match(표.stdout, /직역\(Opus\): Opus가 옮긴 p4/);

    // 이어서 호출 없이 다시 — p3은 밖의 neon, p4는 .앞의 argon을 줄 출처로 잇는다
    판.부른지우기();
    const 둘 = 판.run([]);
    assert.equal(둘.status, 2, 둘.stdout + 둘.stderr);
    assert.deepEqual(판.부른것(), []);
    const k = 판.결과();
    assert.deepEqual(k.줄.map((x) => [x.id, x.역모델]), [['s1', 'gemini-4-hydrogen'], ['p3', 'gemini-4-neon'], ['p4', 'gemini-4-argon']]);
    assert.equal(k.줄.find((x) => x.id === 'p4').직역Opus, 'Opus가 옮긴 p4');
  } finally {
    판.끝();
  }
});

// ── 12-03 7회차 교차 검수(lab-check-bottleneck-20261203-r7) GA1 · GA2 회귀 ──
// 실패한 --판정 실행의 부분 저장에서 밖에 없는 줄은 지금 글과 번역이 같은 .앞 줄만 잇고, 번역이 바뀌었거나 새 줄이면 이번 채점 결과를 넣는다.
test('R7 GA1 — .앞에 통과한 옛 p4(옛 번역 · 직역Opus)가 있고 밖에 p4가 없을 때, 글.json의 p4를 새 번역으로 바꾸고 검수 필요가 나오면 실패한 --판정 s1은 옛 .앞 줄이 아니라 새 결과를 밖에 저장하고 --대조표는 종료 2', () => {
  const 판 = 판본판('현지어R7GA1-');
  const 줄모델 = { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon' };
  const 옛p4 = 결과줄('p4', { 직역Opus: 'Opus가 옮긴 옛 p4', 웃음까닭Opus: '', ...줄모델 });
  const 새글 = 'พิมพ์ไว้ในคอมเมนต์นะ';
  try {
    const 옛지문 = 판.지문();
    판.쓰기(판.앞, { 도구: 'tools/현지어대조.js', 글지문: 옛지문, 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: [결과줄('s1', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'], ...줄모델 }), 결과줄('p3', 줄모델), 옛p4] });
    판.쓰기(판.밖, { 도구: 'tools/현지어대조.js', 글지문: 옛지문, 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: [결과줄('s1', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'], ...줄모델 }), 결과줄('p3', 줄모델)] });
    const 앞글 = fs.readFileSync(판.앞, 'utf8');
    판.글쓰기(판본줄.map((z) => (z.id === 'p4' ? { ...z, 글: 새글 } : z)));
    assert.notEqual(판.지문(), 옛지문);
    const 하나 = 판.run([...R3판정('s1'), ...R3메모], { FAKE_AWKWARD_ID: 'p4' });
    assert.equal(하나.status, 1, 하나.stdout + 하나.stderr);
    assert.match(하나.stderr, /줄 「s1」는 이번 재시도에서 거름망을 통과했다\(새 결과는 저장함\)/);
    assert.deepEqual(판.부른것().map((x) => x.split(' ').slice(0, 2).join(' ') + ' ' + x.split(' ')[2].split(',').sort().join()),
      ['문법 gemini-4-carbon LAB_시험편#p4,LAB_시험편#s1', '역 gemini-4-hydrogen LAB_시험편#p4,LAB_시험편#s1'], '번역이 바뀐 p4와 역번역 없던 s1을 다시 묻는다');
    const j = 판.결과();
    assert.deepEqual(j.줄.map((x) => [x.id, x.판정]), [['s1', '거름망 통과'], ['p3', '거름망 통과'], ['p4', '검수 필요']]);
    const j4 = j.줄[2];
    assert.equal(j4.번역, 새글, 'p4는 지금 글의 새 번역으로 저장한다');
    assert.equal(j4.문법, '어색');
    assert.deepEqual(j4.까닭, ['문법 어색']);
    assert.equal(j4.직역Opus, undefined, '옛 번역에 붙은 Opus 직역을 잇지 않는다');
    assert.equal(j4.역모델, 'gemini-4-hydrogen', '이번 채점 모델이 p4의 출처다');
    assert.ok(!JSON.stringify(j).includes('Opus가 옮긴 옛 p4'), '옛 .앞 p4의 Opus 직역이 결과 파일 어디에도 없다');
    assert.deepEqual(j.줄[1], 결과줄('p3', 줄모델), 'p3은 밖 그대로');
    assert.equal(j.글지문, null);
    assert.equal(fs.readFileSync(판.앞, 'utf8'), 앞글);
    assert.equal(판.현지어(), undefined);

    // 그 밖에 --대조표 — s1 답만 붙여도 p4(검수 필요)가 표에 남아 종료 2
    const 표 = R6대조표(판, [{ id: 'LAB_시험편#s1', 직역: 'Opus가 옮긴 s1' }]);
    assert.equal(표.status, 2, 표.stdout + 표.stderr);
    assert.match(표.stdout, /\[p4\] LAB_시험편 · TH · 직역\(게시글\) — 검수 필요/);
    assert.ok(!표.stdout.includes('Opus가 옮긴 옛 p4'), 표.stdout);
  } finally {
    판.끝();
  }
});

test('R7 GA2 — 밖에 s1 · p3만 있고 .앞이 없거나 .앞에도 p4가 없을 때, 글.json에 새로 넣은 p4가 검수 필요면 실패한 --판정 s1은 p4를 빠뜨리지 않고 밖에 저장하고 --대조표는 종료 2', () => {
  const 줄모델 = { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon' };
  for (const 꼴 of ['.앞 없음', '.앞에 p4 없음']) {
    const 판 = 판본판('현지어R7GA2-');
    try {
      판.글쓰기(판본줄.filter((z) => z.id !== 'p4'));
      const 옛지문 = 판.지문();
      const 밖줄 = [결과줄('s1', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'], ...줄모델 }), 결과줄('p3', 줄모델)];
      판.쓰기(판.밖, { 도구: 'tools/현지어대조.js', 글지문: 옛지문, 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: 밖줄 });
      if (꼴 === '.앞에 p4 없음') 판.쓰기(판.앞, { 도구: 'tools/현지어대조.js', 글지문: 옛지문, 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: 밖줄 });
      // 새 줄 p4를 글.json에 넣는다
      판.글쓰기(판본줄);
      assert.notEqual(판.지문(), 옛지문, 꼴);
      const 하나 = 판.run([...R3판정('s1'), ...R3메모], { FAKE_AWKWARD_ID: 'p4' });
      assert.equal(하나.status, 1, `${꼴}: ${하나.stdout}${하나.stderr}`);
      assert.match(하나.stderr, /줄 「s1」는 이번 재시도에서 거름망을 통과했다\(새 결과는 저장함\)/, 꼴);
      const j = 판.결과();
      assert.deepEqual(j.줄.map((x) => [x.id, x.판정]), [['s1', '거름망 통과'], ['p3', '거름망 통과'], ['p4', '검수 필요']], `${꼴}: 새 줄 p4가 빠지지 않는다`);
      const j4 = j.줄[2];
      assert.equal(j4.번역, 'พิมพ์ในคอมเมนต์', 꼴);
      assert.equal(j4.문법, '어색', 꼴);
      assert.equal(j4.역모델, 'gemini-4-hydrogen', 꼴);
      assert.equal(j4.문법모델, 'gemini-4-carbon', 꼴);
      assert.deepEqual(j.줄[1], 결과줄('p3', 줄모델), `${꼴}: p3은 밖 그대로`);
      assert.equal(j.역모델, 'gemini-4-neon · gemini-4-hydrogen', 꼴);
      assert.equal(j.글지문, null, 꼴);
      assert.equal(판.현지어(), undefined, 꼴);

      // 그 밖에 --대조표 — p4가 표에 남아 종료 2
      const 표 = R6대조표(판, [{ id: 'LAB_시험편#s1', 직역: 'Opus가 옮긴 s1' }]);
      assert.equal(표.status, 2, `${꼴}: ${표.stdout}${표.stderr}`);
      assert.match(표.stdout, /\[p4\] LAB_시험편 · TH · 직역\(게시글\) — 검수 필요/, 꼴);
    } finally {
      판.끝();
    }
  }
});

// ── 12-03 8회차 교차 검수(lab-check-bottleneck-20261203-r8) GA1 회귀 ──
// 실패한 --판정 실행이 이번 채점 결과로 새로 저장한 줄(두 앞 결과에 없던 새 줄 · .앞과 번역이 바뀐 줄)은 Opus 질문에도 들어간다 —
// 빠지면 다음 실행이 밖에 저장된 그 줄을 이어 써 Opus 질문이 영영 생기지 않는다.
test('R8 GA1 — 실패한 --판정 s1이 이번 채점 결과로 새로 저장한 p4(새 줄 · 번역이 바뀐 줄)는 밖과 함께 Opus 질문 파일에도 s1과 나란히 들어간다', () => {
  const 줄모델 = { 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon' };
  const 검사 = (판, 꼴, p4글) => {
    const 하나 = 판.run([...R3판정('s1'), ...R3메모], { FAKE_AWKWARD_ID: 'p4' });
    assert.equal(하나.status, 1, `${꼴}: ${하나.stdout}${하나.stderr}`);
    assert.match(하나.stderr, /줄 「s1」는 이번 재시도에서 거름망을 통과했다\(새 결과는 저장함\)/, 꼴);
    const j = 판.결과();
    assert.deepEqual(j.줄.map((x) => [x.id, x.판정]), [['s1', '거름망 통과'], ['p3', '거름망 통과'], ['p4', '검수 필요']], `${꼴}: 밖에 s1과 새 p4를 저장한다`);
    assert.equal(j.줄[2].번역, p4글, 꼴);
    assert.ok(fs.existsSync(판.opus), `${꼴}: Opus 질문 파일을 쓴다`);
    const 질문 = fs.readFileSync(판.opus, 'utf8');
    assert.match(질문, /\[LAB_시험편#s1\]/, `${꼴}: 갈아 끼운 s1`);
    assert.ok(질문.includes(`[LAB_시험편#p4] (직역 · 게시글) ${p4글}`), `${꼴}: 새로 저장한 p4도 지금 번역으로 Opus 질문에 든다\n${질문}`);
    assert.ok(!질문.includes('LAB_시험편#p3'), `${꼴}: 밖에서 그대로 이은 p3은 묻지 않는다`);
  };

  // ① 두 앞 결과(밖 · .앞)에 없던 새 줄 p4
  for (const 꼴 of ['.앞 없음', '.앞에 p4 없음']) {
    const 판 = 판본판('현지어R8GA1-');
    try {
      판.글쓰기(판본줄.filter((z) => z.id !== 'p4'));
      const 옛지문 = 판.지문();
      const 밖줄 = [결과줄('s1', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'], ...줄모델 }), 결과줄('p3', 줄모델)];
      판.쓰기(판.밖, { 도구: 'tools/현지어대조.js', 글지문: 옛지문, 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: 밖줄 });
      if (꼴 === '.앞에 p4 없음') 판.쓰기(판.앞, { 도구: 'tools/현지어대조.js', 글지문: 옛지문, 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: 밖줄 });
      판.글쓰기(판본줄);
      검사(판, 꼴, 'พิมพ์ในคอมเมนต์');
    } finally {
      판.끝();
    }
  }

  // ② .앞에 옛 번역의 p4가 있고 밖에 p4가 없을 때 글.json의 p4 번역을 바꾼 경우(R7 GA1 꼴)
  const 판 = 판본판('현지어R8GA1-');
  const 새글 = 'พิมพ์ไว้ในคอมเมนต์นะ';
  try {
    const 옛지문 = 판.지문();
    판.쓰기(판.앞, { 도구: 'tools/현지어대조.js', 글지문: 옛지문, 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: [결과줄('s1', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'], ...줄모델 }), 결과줄('p3', 줄모델), 결과줄('p4', { 직역Opus: 'Opus가 옮긴 옛 p4', 웃음까닭Opus: '', ...줄모델 })] });
    판.쓰기(판.밖, { 도구: 'tools/현지어대조.js', 글지문: 옛지문, 문법모델: 'gemini-4-carbon', 역모델: 'gemini-4-neon', 줄: [결과줄('s1', { 직역: '', 판정: '검수 필요', 까닭: ['역번역 없음'], ...줄모델 }), 결과줄('p3', 줄모델)] });
    판.글쓰기(판본줄.map((z) => (z.id === 'p4' ? { ...z, 글: 새글 } : z)));
    검사(판, '번역이 바뀐 p4', 새글);
    assert.ok(!fs.readFileSync(판.opus, 'utf8').includes('พิมพ์ในคอมเมนต์\n'), 'Opus 질문에 p4의 옛 번역은 없다');
  } finally {
    판.끝();
  }
});

test('동시 읽기 — --동시가 먼저, 다음 SYNK_LOCALCHECK_PARALLEL, 없으면 기본값. 1 ~ 8의 정수가 아니면 멈춘다(12-18)', () => {
  assert.equal(C.동시읽기([], {}), 1);
  assert.equal(C.동시읽기([], {}, 3), 3);
  assert.equal(C.동시읽기(['--동시', '2'], { SYNK_LOCALCHECK_PARALLEL: '5' }, 3), 2);
  assert.equal(C.동시읽기([], { SYNK_LOCALCHECK_PARALLEL: '5' }, 3), 5);
  assert.equal(C.동시읽기([], { SYNK_LOCALCHECK_PARALLEL: ' ' }, 3), 3);
  for (const [argv, env] of [[['--동시'], {}], [['--동시', '--묶음'], {}], [['--동시', '0'], {}], [['--동시', '9'], {}], [['--동시', '2.5'], {}], [[], { SYNK_LOCALCHECK_PARALLEL: 'x' }]]) {
    assert.throws(() => C.동시읽기(argv, env), /(--동시|SYNK_LOCALCHECK_PARALLEL)/, JSON.stringify([argv, env]));
  }
});

test('agy검수기간인가 — 이 PC에서 2027-01-03까지만 예이고, 서버와 가짜 agy 시험은 아니오(12-24)', (t) => {
  const 옛 = process.env.SYNK_CARBON_NOW;
  t.after(() => { if (옛 === undefined) delete process.env.SYNK_CARBON_NOW; else process.env.SYNK_CARBON_NOW = 옛; });
  process.env.SYNK_CARBON_NOW = '2027-01-03T23:59:59+09:00';
  assert.equal(C.agy검수기간인가({}, 'win32'), true);
  assert.equal(C.agy검수기간인가({}, 'linux'), false);
  assert.equal(C.agy검수기간인가({ SYNK_AGY_BIN: 'C:/임시/fake-agy.js' }, 'win32'), false);
  process.env.SYNK_CARBON_NOW = '2027-01-04T00:00:00+09:00';
  assert.equal(C.agy검수기간인가({}, 'win32'), false);
});

test('대조 — 동시 3이면 묶음을 나란히 보내되 묶음마다 문법 → 역번역 순서를 지키고, 줄 결과 · 호출 오류는 하나씩 보낸 것과 같다(12-18)', async () => {
  const 줄들 = Array.from({ length: 10 }, (_, i) => ({ id: `p${i + 1}`, 칸: '뜻', 대조: '직역', 원문: `원문 ${i + 1}`, 글: `글 ${i + 1}`, 장면: '' }));
  const 만들기 = () => {
    let 지금 = 0, 최대 = 0;
    const 차례 = [];
    const g = 가짜();
    const 부름 = async (model, prompt, 옵션) => {
      지금 += 1; 최대 = Math.max(최대, 지금);
      const 문법 = /문법·맞춤법/.test(prompt);
      const ids = [...String(prompt).matchAll(/^\[([^\]]+)\]/gm)].map((m) => m[1]);
      차례.push(`${문법 ? '문법' : '역'}:${ids.join(',')}`);
      await new Promise((r) => setTimeout(r, 5));
      try {
        if (!문법 && ids.includes('p7')) throw new Error('가짜 한도');
        return await g.부름(model, prompt, 옵션);
      } finally { 지금 -= 1; }
    };
    return { 부름, 차례, 최대: () => 최대 };
  };
  const 하나 = 만들기();
  const r1 = await C.대조하기({ 줄들, 언어이름: '버마어', 부름: 하나.부름, 문법모델: 'a', 역모델: 'f' });
  const 셋 = 만들기();
  const r3 = await C.대조하기({ 줄들, 언어이름: '버마어', 부름: 셋.부름, 문법모델: 'a', 역모델: 'f', 동시: 3 });
  assert.equal(하나.최대(), 1, '기본은 하나씩(agy 길)');
  assert.equal(셋.최대(), 3, '묶음 셋(4 · 4 · 2줄)을 나란히');
  assert.deepEqual(r3.줄, r1.줄);
  assert.ok(r1.호출오류.length > 0 && r1.호출오류.every((e) => /^역번역 실패/.test(e)), r1.호출오류.join('\n'));
  assert.deepEqual(r3.호출오류, r1.호출오류, '오류는 묶음 차례대로');
  assert.equal(셋.차례.length, 하나.차례.length);
  for (const [i, x] of 셋.차례.entries()) {
    if (!x.startsWith('역:')) continue;
    assert.ok(셋.차례.slice(0, i).includes(`문법:${x.slice(2)}`), `묶음마다 문법 채점이 먼저(${x})`);
  }
  await assert.rejects(C.대조하기({ 줄들, 언어이름: '버마어', 부름: 셋.부름, 문법모델: 'a', 역모델: 'f', 동시: 0 }), /동시는 1 이상의 정수/);
});

test('호출 준비 — 부름은 AI 스튜디오 먼저(스튜디오먼저 · 웹받을꼴 json · 역할 현지어대조)를 주고, 시험 이음매에서는 동시 1, --동시를 주면 그대로(12-18)', async () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '현지어호출-'));
  const 가짜파일 = path.join(방, '가짜호출.js');
  fs.writeFileSync(가짜파일, "'use strict';\nmodule.exports.부르기 = async (o) => ({ text: JSON.stringify({ 스튜디오먼저: o.스튜디오먼저, 웹받을꼴: o.웹받을꼴, 역할: o.역할 }) });\n");
  try {
    const 기본 = C.호출준비([], { SYNK_LOCALCHECK_CALLER: 가짜파일 });
    assert.deepEqual(JSON.parse(await 기본.부름('gemini-4-carbon', '질문')), { 스튜디오먼저: true, 웹받을꼴: 'json', 역할: '현지어대조' });
    assert.equal(기본.동시, 1);
    assert.equal(C.호출준비(['--동시', '2'], { SYNK_LOCALCHECK_CALLER: 가짜파일 }).동시, 2);
    assert.throws(() => C.호출준비(['--동시', '0'], { SYNK_LOCALCHECK_CALLER: 가짜파일 }), /--동시는 1 ~ 8의 정수/);
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

test('호출 준비 — 두 층이 다 AI 스튜디오로 가는 길이면 동시 기본 3, 한 층이라도 agy로 가면 1(12-18)', (t) => {
  const 구독 = require('../tools/lib/제미나이구독호출.js');
  const 본 = [];
  t.mock.method(구독, '스튜디오로갈까', ({ model, thinking }) => { 본.push(`${model}/${thinking}`); return model !== 'gemini-4-neon'; });
  assert.equal(C.호출준비([], {}).동시, 3);
  assert.deepEqual(본, ['gemini-4-carbon/high', 'gemini-4-hydrogen/high']);
  assert.equal(C.호출준비([], { GEMINI_MODEL: 'gemini-4-neon' }).동시, 1, '역번역이 agy로 가면 하나씩');
  assert.equal(C.호출준비(['--동시', '5'], {}).동시, 5);
});
