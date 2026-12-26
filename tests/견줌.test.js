'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 그림눈 = require('../tools/lib/그림눈.js');
const 견줌 = require('../tools/lib/견줌.js');
const 맹검 = require('../tools/미학맹검.js');

// CI에는 ffmpeg가 없다. 그림 뜨기는 베끼기로, 크기는 파일에 적힌 글로 흉내 낸다
그림눈.ffmpeg돌리기 = (args) => { fs.copyFileSync(args[args.indexOf('-i') + 1], args.at(-1)); return ''; };
그림눈.영상정보 = (f) => (/세로/.test(fs.readFileSync(f, 'utf8')) ? { 너비: 390, 높이: 844 } : { 너비: 1440, 높이: 900 });

function 자리(t) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '견줌-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 넣기 = (갈래, 묶음, 이름, 힘, 때, 꼴 = '가로') => {
    const f = path.join(뿌리, '창고', 갈래, 묶음, `${이름}.jpg`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, `힘=${힘} ${꼴} ${묶음} ${이름}`);
    fs.utimesSync(f, new Date(때), new Date(때));
    return f;
  };
  const 시안 = (이름, 힘, 꼴 = '가로') => { const f = path.join(뿌리, `${이름}.png`); fs.writeFileSync(f, `힘=${힘} ${꼴} ${이름}`); return f; };
  const 말 = [], 부름 = [];
  const 손 = (묻기) => ({ 묻기: async (q) => { 부름.push(q); return 묻기(q, 부름.length); }, 뿌리: path.join(뿌리, '창고'), 작업뿌리: path.join(뿌리, '작업'), 적중파일: path.join(뿌리, '적중.json'), 말하기: (글) => 말.push(글) });
  return { 뿌리, 넣기, 시안, 말, 부름, 손 };
}

const 힘of = (f) => Number(/힘=(\d+)/.exec(fs.readFileSync(f, 'utf8'))[1]);
const 물은쌍 = (글) => /^쌍: (.+)$/m.exec(글)[1].split(', ').map((x) => x.split('-'));
/** 그림에 적힌 힘이 센 쪽을 고르는 눈. 앞자리만 고르는 눈은 자리버릇으로 흉내 낸다 */
const 힘센눈 = ({ 그림들, 글 }) => ({ 결과: '받음', 답: JSON.stringify({ 쌍: 물은쌍(글).map(([a, b]) => {
  const [가, 나] = [힘of(그림들[a - 1]), 힘of(그림들[b - 1])];
  return { 쌍: `${a}-${b}`, 고름: 가 > 나 ? a : b, 모자람: `힘 ${Math.min(가, 나)}짜리는 첫눈에 붙드는 장면이 없다` };
}), 읽힘: { '01': '숨을 고르는 앱' } }) });
const 자리버릇 = ({ 글 }) => ({ 결과: '받음', 답: JSON.stringify({ 쌍: 물은쌍(글).map(([a, b]) => ({ 쌍: `${a}-${b}`, 고름: a, 모자람: '뒤가 허전하다' })) }) });

test('두 번 모두 이긴 것만 이긴 것이다. 앞자리만 고르는 눈의 답은 한 쌍도 이기지 못한다', async (t) => {
  const 판 = 자리(t);
  const [가, 나] = [판.시안('가', 9), 판.시안('나', 1)];
  const 묻기 = (눈) => 견줌.두번묻기({ 장들: [가, 나], 쌍들: [[가, 나]], 갈래: '컷', 폴더: path.join(판.뿌리, '작업', 눈.name), 묻기: async (q) => 눈(q) });
  assert.equal((await 묻기(힘센눈)).쌍[0].이긴, 가);
  assert.equal((await 묻기(자리버릇)).쌍[0].이긴, null);
});

test('묻는 글은 점수를 매기지 말라 하고, 어느 장이 새 시안이고 본보기인지 알리지 않는다', async (t) => {
  const 판 = 자리(t);
  판.넣기('화면', '가', '고름_첫안', 8, 2000); 판.넣기('화면', '가', '보냄_둘째안', 3, 2000); 판.넣기('화면', '나', '고름_셋째안', 7, 1000); 판.넣기('화면', '나', '보냄_넷째안', 2, 1000);
  assert.equal(await 견줌.명령(['--견줌만', 판.시안('새홈', 5), '--무엇', '회사 첫 화면', '--이름', '홈'], 판.손(힘센눈)), 0);
  assert.equal(판.부름.length, 2);
  for (const q of 판.부름) {
    assert.match(q.글, /비김은 없고 점수도 매기지 않는다/);
    assert.match(q.글, /무엇을 만든 것인가: 회사 첫 화면/);
    assert.doesNotMatch(q.글, /시안|본보기|고르신|돌려보내신|기각/);
    assert.deepEqual(q.그림들.map((f) => path.basename(f)), ['화면01.jpg', '화면02.jpg', '화면03.jpg', '화면04.jpg']);
  }
  assert.deepEqual(판.부름[0].그림들.map(힘of), 판.부름[1].그림들.map(힘of).reverse(), '둘째 부름은 차례를 뒤집는다');
});

test('새 시안이 선 자리와 모자란 곳을 세 줄 안으로 말하고, 나란히 놓은 그림과 기록을 남긴다', async (t) => {
  const 판 = 자리(t);
  for (const [묶음, 때] of [['가', 2000], ['나', 1000]]) { 판.넣기('화면', 묶음, '고름_고른안', 8, 때); 판.넣기('화면', 묶음, '보냄_보낸안', 3, 때); }
  const [위, 사이, 아래] = [판.시안('위', 9), 판.시안('사이', 5), 판.시안('아래', 1)];
  assert.equal(await 견줌.명령(['--견줌만', 아래, 위, 사이, '--이름', '셋'], 판.손(힘센눈)), 0);
  const 글 = 판.말.join('\n');
  assert.match(글, /^이 눈은 아직 믿을 만하지 않다\. 「화면」에서 아직 재지 않았다/);
  assert.match(글, /제품을 주지 않아 공통 기준으로 견주었다\. 제품이 있으면 --제품 home\|pulse/);
  assert.match(글, /^본보기: 고르신 첫째 판은 가의 고른안, 고르신 둘째 판은 나의 고른안, 돌려보내신 판은 가의 보낸안$/m);
  assert.match(글, /둘째 시안\(위\.png\): 고르신 판보다 위에 선다/);
  assert.match(글, /셋째 시안\(사이\.png\): 고르신 판과 돌려보내신 판 사이에 선다\n {2}1\. 힘 5짜리는/);
  assert.match(글, /첫째 시안\(아래\.png\): 돌려보내신 판보다 아래에 선다/);
  assert.doesNotMatch(글, /기각|\d점/);
  assert.ok(글.split('\n').filter((줄) => /^ {2}[4-9]\./.test(줄)).length === 0, '모자란 곳은 세 줄까지다');
  const 기록 = JSON.parse(fs.readFileSync(path.join(판.뿌리, '작업', '셋', '견줌.json'), 'utf8'));
  assert.deepEqual(기록.시안.map((s) => [s.파일, s.자리, s.이긴수]), [['아래.png', '아래', 0], ['위.png', '위', 5], ['사이.png', '사이', 2]], '기록은 준 차례대로다');
  assert.ok(fs.existsSync(path.join(판.뿌리, '작업', '셋', '나란히.jpg')));
});

test('앞뒤 회차에서 번호가 달라도 모자란 곳은 나란히 놓은 그림의 이름표로 부르고, 고르신 판마다 한 줄씩 먼저 적는다', async (t) => {
  const 판 = 자리(t);
  판.넣기('화면', '가', '고름_첫안', 8, 2000); 판.넣기('화면', '가', '보냄_둘째안', 3, 2000); 판.넣기('화면', '나', '고름_셋째안', 7, 1000); 판.넣기('화면', '나', '보냄_넷째안', 2, 1000);
  const 띠만들기 = 그림눈.띠만들기;
  let 이름표;
  그림눈.띠만들기 = (칸들, 밖, 꼴) => { 이름표 = 꼴.이름들; return 띠만들기(칸들, 밖, 꼴); };
  t.after(() => { 그림눈.띠만들기 = 띠만들기; });
  const 번호로말하는눈 = ({ 그림들, 글 }, 몇째) => ({ 결과: '받음', 답: JSON.stringify({ 쌍: 물은쌍(글).map(([a, b]) => {
    const [진, 이긴] = 힘of(그림들[a - 1]) < 힘of(그림들[b - 1]) ? [a, b] : [b, a];
    return { 쌍: `${a}-${b}`, 고름: 이긴, 모자람: `${진}는 0:06에 뜬 2026이 화면 ${이긴}와 견줘 흐리다(${몇째}번째)` };
  }) }) });
  await 견줌.명령(['--견줌만', 판.시안('새홈', 5), '--이름', '홈'], 판.손(번호로말하는눈));
  const 기록 = JSON.parse(fs.readFileSync(path.join(판.뿌리, '작업', '홈', '견줌.json'), 'utf8'));
  assert.deepEqual(기록.시안[0].모자람, ['첫째 판과 견줘 흐리다(1번째)', '둘째 판과 견줘 흐리다(1번째)', '첫째 판과 견줘 흐리다(2번째)'].map((끝) => `시안은 0:06에 뜬 2026이 고르신 ${끝}`));
  assert.deepEqual(이름표, [...기록.본보기.map((b) => b.이름), 기록.시안[0].이름]);
});

test('본보기는 고르신 판 둘을 서로 다른 묶음에서, 돌려보내신 판 하나를 가장 새로 고르신 묶음에서 쓰고, 세로 시안에는 세로 묶음이 먼저다', (t) => {
  const 판 = 자리(t);
  판.넣기('화면', '넓은', '고름_a', 5, 3000); 판.넣기('화면', '넓은', '보냄_b', 5, 3000);
  판.넣기('화면', '폰새것', '고름_a', 5, 2000, '세로'); 판.넣기('화면', '폰새것', '보냄_b', 5, 2000, '세로');
  판.넣기('화면', '폰옛것', '고름_a', 5, 1000, '세로'); 판.넣기('화면', '폰옛것', '보냄_b', 5, 1000, '세로');
  판.넣기('화면', '한쪽뿐', '고름_a', 5, 4000);
  fs.writeFileSync(path.join(판.뿌리, '창고', '화면', 'desktop.ini'), '');   // 탐색기가 폴더에 남기는 낱파일
  const 묶음들 = 견줌.묶음읽기('화면', path.join(판.뿌리, '창고'));
  assert.deepEqual(묶음들.map((m) => m.묶음), ['넓은', '폰새것', '폰옛것'], '돌려보내신 판이 없는 묶음은 쓰지 않는다');
  const 어디 = (본) => [...본.고름, ...본.보냄].map((f) => path.basename(path.dirname(f)));
  assert.deepEqual(어디(견줌.본보기고르기(묶음들, true)), ['폰새것', '폰옛것', '폰새것']);
  assert.deepEqual(어디(견줌.본보기고르기(묶음들, false)), ['넓은', '폰새것', '넓은']);
  assert.deepEqual(어디(견줌.본보기고르기(묶음들, false, ['폰옛것'])), ['폰옛것', '폰옛것']);
  assert.throws(() => 견줌.본보기고르기(묶음들, false, ['없는묶음']), /본보기 묶음이 없다: 없는묶음\. 있는 묶음은 넓은, 폰새것, 폰옛것/);
});

test('제품을 주면 그 제품의 두 줄로 묻고 같은 제품의 묶음을 먼저 세운다. 모르는 제품이면 묻기 전에 멈춘다', async (t) => {
  const 판 = 자리(t);
  판.넣기('화면', 'synk-calm-말랑한숨-20261223', '고름_a', 8, 3000); 판.넣기('화면', 'synk-calm-말랑한숨-20261223', '보냄_b', 3, 3000);
  판.넣기('화면', '홈임팩트_20261222', '고름_a', 8, 1000, '세로'); 판.넣기('화면', '홈임팩트_20261222', '보냄_b', 3, 1000, '세로');
  await 견줌.명령(['--견줌만', 판.시안('새홈', 5), '--제품', 'home', '--이름', '홈'], 판.손(힘센눈));
  const 기록 = JSON.parse(fs.readFileSync(path.join(판.뿌리, '작업', '홈', '견줌.json'), 'utf8'));
  assert.equal(기록.제품, 'home');
  assert.equal(기록.본보기[0].묶음, '홈임팩트_20261222', '새로 고르신 Calm보다 같은 제품이 먼저다');
  for (const 줄 of 견줌.제품취향.home) assert.ok(판.부름[0].글.includes(줄));
  assert.doesNotMatch(판.부름[0].글, /이름난 디자인상을 받은 작업처럼/, '공통 두 줄은 함께 싣지 않는다');
  await assert.rejects(견줌.명령(['--견줌만', 판.시안('다른', 5), '--제품', 'homee'], 판.손(힘센눈)), /모르는 제품이다: homee\. 있는 제품은 home, pulse/);
  assert.equal(판.부름.length, 2);
  판.넣기('발표물', 'PULSE소개서_20261223', '고름_a', 8, 1000); 판.넣기('발표물', 'PULSE소개서_20261223', '보냄_b', 3, 1000);
  await 견줌.명령(['--견줌만', 판.시안('소개서', 5), '--갈래', '발표물', '--이름', '소개서'], 판.손(힘센눈));
  assert.ok(판.부름.at(-1).글.includes(견줌.제품취향.print[0]), '발표물은 제품을 주지 않아도 소개서 기준으로 묻는다');
  // 묶음 표에 적지 않은 새 소개서도 새로 고르신 차례로 세우고, 맞힌 비율도 견줄 때와 같은 물음으로 잰다
  판.넣기('발표물', '새소개서_20270110', '고름_a', 8, 9000); 판.넣기('발표물', '새소개서_20270110', '보냄_b', 3, 9000);
  await 견줌.명령(['--견줌만', 판.시안('소개서둘', 5), '--갈래', '발표물', '--이름', '소개서둘'], 판.손(힘센눈));
  assert.equal(JSON.parse(fs.readFileSync(path.join(판.뿌리, '작업', '소개서둘', '견줌.json'), 'utf8')).본보기[0].묶음, '새소개서_20270110');
  const 앞 = 판.부름.length;
  await 견줌.명령(['--견줌되돌려', '--갈래', '발표물', '--눈', 'opus'], 판.손(힘센눈));
  assert.ok(판.부름.length > 앞); for (const q of 판.부름.slice(앞)) assert.ok(q.글.includes(견줌.제품취향.print[0]));
});

test('제품마다 두 줄이고, 어느 쪽을 고르셨는지 알려 주는 말이 없다. 묶음 표는 있는 제품만 가리킨다', () => {
  for (const [제품, 줄들] of Object.entries(견줌.제품취향)) { assert.equal(줄들.length, 2, 제품); assert.doesNotMatch(줄들.join(' '), /시안|본보기|고르신|돌려보내신|기각/, 제품); }
  for (const 제품 of Object.values(견줌.묶음제품)) assert.ok(견줌.제품취향[제품], 제품);
  const 글 = (갈래) => 견줌.물음글({ 갈래, 제품: 'pulse', 번호들: ['01', '02'], 쌍들: [['01', '02']] });
  assert.ok(글('화면').includes(견줌.제품취향.pulse[0]));
  assert.ok(!글('컷').includes(견줌.제품취향.pulse[0]), '영상은 제품을 주어도 영상 기준으로 묻는다');
});

test('되돌려 잴 때는 한 대화에 한 제품만 두고 그 제품의 두 줄로 묻는다', async (t) => {
  const 판 = 자리(t);
  for (const 묶음 of ['synk-calm-말랑한숨-20261223', '홈임팩트_20261222']) { 판.넣기('화면', 묶음, '고름_a', 9, 1000); 판.넣기('화면', 묶음, '보냄_b', 5, 1000); }
  assert.equal(await 견줌.명령(['--견줌되돌려', '--갈래', '화면', '--눈', 'opus'], 판.손(힘센눈)), 0);
  assert.equal(판.부름.length, 4);
  const 셈 = (제품) => 판.부름.filter((q) => q.글.includes(견줌.제품취향[제품][0])).length;
  assert.deepEqual([셈('home'), 셈('calm')], [2, 2]);
});

test('눈이 이미 고르신 판까지 돌려보내신 판보다 낮게 보면 그 답을 버리라고 말한다', async (t) => {
  const 판 = 자리(t);
  판.넣기('컷', '가', '고름_a', 1, 1000); 판.넣기('컷', '가', '보냄_b', 9, 1000);
  await 견줌.명령(['--견줌만', 판.시안('새컷', 5), '--갈래', '컷'], 판.손(힘센눈));
  assert.match(판.말.join('\n'), /이미 고르신 판까지 돌려보내신 판보다 낮게 보았다\. 이 답은 버리고 직접 본다/);
});

test('되돌려 재면 두 번 다 고르신 쪽을 짚은 쌍만 맞힘으로 세어 적고, 여덟 쌍에서 65%를 넘은 눈만 믿는다', async (t) => {
  const 판 = 자리(t);
  for (let i = 0; i < 8; i++) { 판.넣기('컷', `묶음${i}`, '고름_a', i < 6 ? 9 : 1, 1000 + i); 판.넣기('컷', `묶음${i}`, '보냄_b', 5, 1000 + i); }
  assert.equal(await 견줌.명령(['--견줌되돌려', '--갈래', '컷', '--눈', 'opus'], 판.손(힘센눈)), 0);
  const 적중 = JSON.parse(fs.readFileSync(path.join(판.뿌리, '적중.json'), 'utf8'));
  const { 잰날, ...셈 } = 적중.opus.컷;
  assert.deepEqual(셈, { 쌍: 8, 맞힘: 6, 갈림: 0, 틀림: 2, 부름: 6 });
  assert.equal(견줌.믿음글('opus', '컷', 적중), '「컷」에서 이 눈은 유호님이 고르신 8쌍 가운데 6쌍을 두 번 다 맞혔다.');
  assert.match(견줌.믿음글('opus', '컷', { opus: { 컷: { 쌍: 8, 맞힘: 5 } } }), /^이 눈은 아직 믿을 만하지 않다/);
  assert.match(견줌.믿음글('opus', '컷', { opus: { 컷: { 쌍: 4, 맞힘: 4 } } }), /^이 눈은 아직 믿을 만하지 않다/, '쌍이 적으면 다 맞혀도 아직이다');
  assert.equal(견줌.나은눈('컷', { opus: { 컷: { 쌍: 8, 맞힘: 6 } }, gpt: { 컷: { 쌍: 8, 맞힘: 5 } } }), 'opus');
  assert.equal(견줌.나은눈('화면', {}), 'gpt');
});

test('되돌려 재다가 한 대화라도 막히면 맞힌 수를 적지 않고 앞에 잰 값을 그대로 둔다', async (t) => {
  const 판 = 자리(t), 적중파일 = path.join(판.뿌리, '적중.json'), 앞값 = { opus: { 컷: { 쌍: 4, 맞힘: 1, 갈림: 0, 틀림: 3 } } };
  for (let i = 0; i < 4; i++) { 판.넣기('컷', `묶음${i}`, '고름_a', 9, 1000 + i); 판.넣기('컷', `묶음${i}`, '보냄_b', 5, 1000 + i); }
  fs.writeFileSync(적중파일, JSON.stringify(앞값));
  const 셋째부름이막힘 = (q, 몇째) => (몇째 === 3 ? { 결과: '막힘', 첫줄: '계정이 모두 쓰이는 중' } : 힘센눈(q));
  assert.equal(await 견줌.명령(['--견줌되돌려', '--갈래', '컷', '--눈', 'opus'], 판.손(셋째부름이막힘)), 2);
  assert.deepEqual(JSON.parse(fs.readFileSync(적중파일, 'utf8')), 앞값);
  assert.match(판.말.join('\n'), /대화 1개가 막혀 맞힌 수를 적지 않았다/);
});

test('물은 쌍 가운데 하나라도 답이 빠지면 「갈림」으로 세지 않고 막힘으로 알린다. 앞에 잰 값도 그대로다', async (t) => {
  const 판 = 자리(t), 적중파일 = path.join(판.뿌리, '적중.json'), 앞값 = { opus: { 컷: { 쌍: 4, 맞힘: 3, 갈림: 0, 틀림: 1 } } };
  for (let i = 0; i < 4; i++) { 판.넣기('컷', `묶음${i}`, '고름_a', 9, 1000 + i); 판.넣기('컷', `묶음${i}`, '보냄_b', 5, 1000 + i); }
  for (const 바꿈 of [(쌍) => 쌍.slice(1), ([x, ...남은]) => [{ ...x, 고름: '선택 안 함' }, ...남은]]) {
    fs.writeFileSync(적중파일, JSON.stringify(앞값));
    const 한쌍빠짐 = async (물음) => {
      const r = await 힘센눈(물음), 답 = JSON.parse(r.답);
      return 답.쌍.length > 1 ? { ...r, 답: JSON.stringify({ ...답, 쌍: 바꿈(답.쌍) }) } : r;
    };
    assert.equal(await 견줌.명령(['--견줌되돌려', '--갈래', '컷', '--눈', 'opus'], { ...판.손(한쌍빠짐), 적중파일 }), 2);
    assert.deepEqual(JSON.parse(fs.readFileSync(적중파일, 'utf8')), 앞값);
  }
});

test('담은 그림은 이름만으로 고르신 판과 돌려보내신 판이 갈리고, 본보기가 없거나 눈이 막히면 끝 코드가 2다', async (t) => {
  const 판 = 자리(t);
  const 뿌리 = path.join(판.뿌리, '창고');
  const 담은 = 견줌.담기({ 갈래: '표지', 묶음: '배너/1', 고름: ['1:가'], 그림들: { '1:가': 판.시안('ㄱ', 5), 나: 판.시안('ㄴ', 5) }, 때: 1000, 뿌리 });
  assert.deepEqual(담은.map((f) => path.relative(뿌리, f).split(path.sep)), [['표지', '배너_1', '고름_1_가.jpg'], ['표지', '배너_1', '보냄_나.jpg']]);
  assert.equal(await 견줌.명령(['--견줌만', 판.시안('새화면', 5)], 판.손(힘센눈)), 2);
  assert.match(판.말.join('\n'), /「화면」 갈래에 담아 둔 본보기가 없다/);
  assert.doesNotMatch(판.말.join('\n'), /공통 기준으로 견주었다/, '견주지 못했으면 견주었다고 말하지 않는다');
  assert.equal(await 견줌.명령(['--견줌만', 판.시안('새표지', 5), '--갈래', '표지'], 판.손(() => ({ 결과: '막힘', 첫줄: '한도' }))), 2);
  assert.match(판.말.join('\n'), /견주지 못했다\. 한도/);
  await assert.rejects(견줌.명령(['--견줌만', 판.시안('x', 1), '--갈래', '노래'], 판.손(힘센눈)), /갈래는 화면, 발표물, 표지, 컷, 편 가운데 하나다/);
});

test('--편을 주면 그 편의 검수 폴더에 견준 파일의 지문과 함께 남고, 눈이 막히면 기록을 남기지 않는다', async (t) => {
  const 판 = 자리(t), 편 = path.join(판.뿌리, '편');
  판.넣기('컷', '가', '고름_고른컷', 8, 2000); 판.넣기('컷', '가', '보냄_보낸컷', 3, 2000);
  const 시안 = 판.시안('마지막컷', 5), 검수 = path.join(편, '검수');
  assert.equal(await 견줌.명령(['--견줌만', 시안, '--갈래', '컷', '--편', 편], 판.손(() => ({ 결과: '막힘', 첫줄: '한도' }))), 2);
  const 회차 = fs.readdirSync(검수);
  assert.match(회차.join(), /^견줌_\d{8}-\d{4}$/);
  assert.equal(fs.existsSync(path.join(검수, 회차[0], '견줌.json')), false);
  assert.equal(await 견줌.명령(['--견줌만', 시안, '--갈래', '컷', '--편', 편], 판.손(힘센눈)), 0);
  const 기록 = JSON.parse(fs.readFileSync(path.join(검수, fs.readdirSync(검수).at(-1), '견줌.json'), 'utf8'));
  assert.deepEqual(기록.시안.map((s) => [s.파일, s.자리, s.해시]), [['마지막컷.png', '사이', require('node:crypto').createHash('sha256').update(fs.readFileSync(시안)).digest('hex')]]);
});

test('미학맹검.js의 옛 화면 명령은 견줌으로 가는 길을 알려 준다', async () => {
  for (const argv of [['a.png', '--매체', '화면'], ['a.png', '--매체', '발표물'], ['a.png', '--참고', '없음=x'], ['a.png', '--본보기', '만족=b.png'], ['--시안확인', 'x']]) {
    await assert.rejects(맹검.main(argv), /--견줌만/, argv.join(' '));
  }
});

test('저장소에 적힌 맞힌 수는 셈이 맞는다', () => {
  for (const [눈, 갈래들] of Object.entries(견줌.적중읽기())) for (const [갈래, r] of Object.entries(갈래들)) {
    assert.ok(갈래 in 견줌.갈래들, `${눈} ${갈래}`);
    assert.equal(r.맞힘 + r.갈림 + r.틀림, r.쌍, `${눈} ${갈래}`);
  }
});
