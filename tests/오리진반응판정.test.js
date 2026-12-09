'use strict';
// 오리진 반응 판정(tools/오리진반응판정.js) 시험. 임시 폴더에서만 쓰고 실제 방문 요약과 장부를 읽지 않는다. 숫자는 지어낸 값이다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

process.env.SYNK_ORIGIN_BOARD_GIT = path.join(os.tmpdir(), 'origin-react-없는-저장소');
const 반응 = require('../tools/오리진반응판정.js');
const 판 = require('../tools/오리진판.js');

const 도구 = path.join(__dirname, '..', 'tools', '오리진반응판정.js');
const 쪽 = '/korean/idioms/';
const 시각 = (날, 때 = '12:00') => Date.parse(`${날}T${때}:00+09:00`);
const 날더하기 = (날, n) => new Date(Date.parse(`${날}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const 지금 = 시각('2026-12-26');
const 목록 = { [쪽]: ['idiom_daily_complete'] };
const 걸주소 = { version: 1, links: [{ url: `https://synk.im${쪽}`, active: true, expiresOn: null }] };

function 장({ id = '261204-LAB-x', 반영 = '2026-12-10', 재는값 = [`- 측정 경로: ${쪽}`, '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 상태 = '반영됨', 검수행 = '고객 화면', 만들것 = '- 화면' } = {}) {
  return 판.장풀기(장글({ id, 반영, 재는값, 상태, 검수행, 만들것 }), `${id}.md`);
}
function 장글({ id, 반영, 재는값, 상태, 검수행, 만들것 }) {
  return ['# 시험', '', `- 상태: ${상태}`, `- 부서: ${id.split('-')[1]}`, '- 크기: 작음', '- 차례: 1', `- 만든날: 20${id.slice(0, 2)}-${id.slice(2, 4)}-${id.slice(4, 6)}`, '- 결과:', '- 검수:', '- 유호님:', '',
    '## 만들 것', '', 만들것, '', '## 완료 조건', '', `검수 행: ${검수행}`, '', '## 재는 값', '', ...재는값, '', '## 기록', '', '- 2026-12-04 09:00 기획: 기획됨',
    ...(반영 ? [`- ${반영} 09:00 구현: 반영됨`] : []), ...(상태 === '반영됨' ? [] : [`- 2026-12-20 09:00 기획: ${상태}`]), ''].join('\n');
}
/** 시작날부터 n일의 확정 줄. 방문과 핵심행동은 합이다(앞날부터 고르게 나눈다). */
function 날들({ 시작 = '2026-12-10', n = 16, 방문 = 0, 핵심 = 0, 첫집계날 = 시작, 덧 = () => ({}) } = {}) {
  const 몫 = (합, i) => Math.floor(합 / n) + (i < 합 % n ? 1 : 0);
  return [...Array(n).keys()].map((i) => ({ 쪽, 날: 날더하기(시작, i), 방문: 몫(방문, i), 핵심행동: 몫(핵심, i), 한도초과: 0, 첫집계날, 확정: true, 집계때: '2026-12-25T15:30:00.000Z', ...덧(i) }));
}
const 문맥 = (o = {}) => ({ 일별: 날들(), 지금ms: 지금, 행동목록: 목록, 걸주소, 급증: false, 같은경로장: () => ['261204-LAB-x'], 켜진날수: () => 20, ...o });
const 본다 = (일별, o = {}, c = 장()) => 반응.카드반응판정(c, 문맥({ ...o, 일별 }));
const 요약 = (받은때, 날마다, 첫집계날 = '2026-12-10') => ({ 판: 1, 방문: { 급증: null }, 행동: { 상태: '됨', 받은때, 화면별: [{ 쪽, 첫집계날, 날마다 }] } });

test('일별병합: 확정이 먼저, 그다음 늦은 집계, 있는 값을 null로 덮지 않는다', () => {
  const 하루 = (집계때, 칸) => ({ 날: 칸.날, 집계때, 화면별행동: [{ 쪽, 한도초과: 0, ...칸 }] });
  const 합 = (o) => 반응.일별병합(o);
  // 같은 날의 부분값은 늦게 집계한 쪽
  const 늦 = 하루('2026-12-10T09:00:00Z', { 날: '2026-12-10', 방문: 7, 핵심행동: 2 }), 이 = 하루('2026-12-10T01:00:00Z', { 날: '2026-12-10', 방문: 3, 핵심행동: 1 });
  for (const 줄 of [[늦, 이], [이, 늦]]) assert.deepEqual([합({ 하루줄들: 줄 })[0].방문, 합({ 하루줄들: 줄 })[0].확정], [7, false]);
  // 다음 날의 요약은 확정이라 숫자가 작아도 이긴다
  const r = 합({ 하루줄들: [늦], 요약: 요약('2026-12-11T01:00:00Z', [{ 날: '2026-12-10', 방문: 6, 핵심행동: null, 한도초과: 2 }, { 날: '2026-12-11', 방문: 1, 핵심행동: 0, 한도초과: 0 }]) });
  assert.deepEqual(r.map((x) => [x.날, x.방문, x.핵심행동, x.한도초과, x.확정]), [['2026-12-10', 6, 2, 2, false], ['2026-12-11', 1, 0, 0, false]], '핵심 행동은 아직 부분값이라 그날은 확정이 아니다');
  // 장부의 확정값은 더 늦은 부분값에 지지 않는다
  const 장부 = [{ 쪽, 날: '2026-12-10', 방문: 9, 핵심행동: 3, 한도초과: 0, 첫집계날: '2026-12-10', 확정: true, 집계때: '2026-12-09T00:00:00Z' }];
  assert.equal(합({ 기존장부줄들: 장부, 하루줄들: [늦] })[0].방문, 9);
  // 한국 날짜로 가른다: UTC 16:39는 한국 다음 날이다
  assert.equal(합({ 하루줄들: [하루('2026-12-10T16:39:00Z', { 날: '2026-12-10', 방문: 1, 핵심행동: 0 })] })[0].확정, true);
  // 못 쓸 것은 버린다
  assert.deepEqual(합({ 하루줄들: [null, {}, { 화면별행동: [{ 쪽, 날: '2026-12-10' }] }], 요약: { 행동: { 상태: '못 읽음' } }, 기존장부줄들: [null, { 쪽: 'x', 날: '2026-12-10', 집계때: '2026-12-10T00:00:00Z' }] }), []);
});

test('일별병합: 집계때가 글이 아닌 줄은 섞지 않는다', () => {
  const 줄 = { 쪽, 날: '2026-12-10', 방문: 9, 핵심행동: 3, 한도초과: 0, 첫집계날: '2026-12-10', 확정: true };
  for (const 집계때 of [0, 1765000000000, null, undefined, '']) {
    assert.deepEqual(반응.일별병합({ 기존장부줄들: [{ ...줄, 집계때 }], 하루줄들: [{ 집계때, 화면별행동: [{ ...줄 }] }] }), [], String(집계때));
  }
  assert.equal(반응.일별병합({ 기존장부줄들: [{ ...줄, 집계때: 0 }, { ...줄, 방문: 4, 집계때: '2026-12-11T00:00:00Z' }] })[0].방문, 4);
});

test('반응장부갱신: 확정된 지난날만 쌓고, 7일 창에서 빠진 날도 남고, 깨진 장부는 덮지 않는다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-react-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = path.join(dir, '안', '반응장부.jsonl');
  const 첫 = 반응.일별병합({ 요약: 요약('2026-12-12T01:00:00Z', [{ 날: '2026-12-10', 방문: 5, 핵심행동: 1 }, { 날: '2026-12-11', 방문: 4, 핵심행동: 1 }, { 날: '2026-12-12', 방문: 1, 핵심행동: 0 }]) });
  assert.equal(반응.반응장부갱신(f, 첫, { 지금ms: 시각('2026-12-12') }), 2);
  const 둘 = 반응.일별병합({ 요약: 요약('2026-12-20T01:00:00Z', [{ 날: '2026-12-19', 방문: 2, 핵심행동: 0 }]) });
  assert.equal(반응.반응장부갱신(f, 둘, { 지금ms: 시각('2026-12-20') }), 3);
  const 줄 = fs.readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(줄.map((x) => [x.날, x.방문]), [['2026-12-10', 5], ['2026-12-11', 4], ['2026-12-19', 2]]);
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ['반응장부.jsonl'], '잠금과 임시 파일이 남지 않는다');
  fs.appendFileSync(f, '{깨짐\n');
  const 앞 = fs.readFileSync(f, 'utf8');
  assert.throws(() => 반응.반응장부갱신(f, 둘, { 지금ms: 시각('2026-12-20') }), /깨진 줄/);
  assert.equal(fs.readFileSync(f, 'utf8'), 앞);
});

test('목표풀기: 웹 숫자를 읽고, 비웹 목표만 있으면 판독 불가다', () => {
  const p = (s) => { const r = 반응.목표풀기([s]); return [r.판독가능, r.방문, r.전환율, r.핵심행동]; };
  assert.deepEqual(p('- 14일 목표: 방문 30회 이상, 전환율 20% 이상'), [true, 30, 0.2, null]);
  assert.deepEqual(p('- 목표: 방문자 수 1,200명, 완료 12건'), [true, 1200, null, 12]);
  assert.deepEqual(p('- 목표: 완료율 12.5%, 핵심 행동 5건'), [true, null, 0.125, 5]);
  assert.deepEqual(p('- 목표: 복사 8건'), [true, null, null, 8]);
  assert.deepEqual(p('- 14일 목표: 평균 처리시간 30초 이하'), [false, null, null, null]);
  assert.deepEqual(p('- 목표: 재방문 30%'), [false, null, null, null]);
  assert.equal(반응.목표풀기(['- 감']).있음, false);
  assert.equal(반응.목표풀기(['- 감']).판독가능, true);
});

test('측정 경로와 유입 주소', () => {
  assert.equal(반응.장경로(장()), 쪽);
  assert.equal(반응.장경로(장({ 재는값: ['- `모으기.js 행동보기 --경로 /shift/ai-one-task/`'], 만들것: 'https://synk.im/korean/idioms/' })), '/shift/ai-one-task/');
  assert.equal(반응.장경로(장({ 재는값: ['- 감'], 만들것: '- https://synk.im/korean/idioms/ 공개' })), 쪽);
  assert.equal(반응.장경로(장({ 재는값: ['- --경로 /korean/idioms/'], 검수행: '내부 도구' })), null, '내부 도구 장은 화면 주소를 말해도 겹치지 않는다');
  assert.equal(반응.경로정규화('https://www.synk.im/korean/idioms?utm_source=x'), 쪽);
  assert.equal(반응.경로정규화('https://other.com/korean/idioms/'), null);
  const 켜짐 = (행) => 반응.주소켜짐({ links: [{ url: `https://synk.im${쪽}`, active: true, expiresOn: null, ...행 }] }, 쪽, '2026-12-26');
  assert.deepEqual([켜짐({}), 켜짐({ active: false }), 켜짐({ expiresOn: '2026-12-26' }), 켜짐({ expiresOn: '2026-12-25' }), 켜짐({ expiresOn: '엉뚱' }), 켜짐({ url: 'https://synk.im/x/' })], [true, false, true, false, false, false]);
  assert.equal(반응.주소켜짐(null, 쪽, '2026-12-26'), false);
});

test('측정전: 반영 전, 경로 없음, 목록 밖, 잰 날 없음', () => {
  assert.equal(본다(날들(), {}, 장({ 반영: null, 상태: '만드는중' })).판정, '측정전');
  assert.equal(본다(날들(), {}, 장({ 재는값: ['- 감'] })).판정, '측정전');
  assert.equal(본다(날들(), { 행동목록: {} }).판정, '측정전');
  assert.equal(본다([]).판정, '측정전');
  assert.equal(본다(날들({ 방문: 90, 덧: () => ({ 핵심행동: null, 첫집계날: null }) })).판정, '측정전');
  assert.equal(본다(날들({ 방문: 90, 핵심: 30 }), { 급증: true }, 장({ 재는값: ['- 감'] })).판정, '측정전', '급증보다 먼저다');
});

test('수동확인필요: 급증 · 한도 초과 · 비웹 목표 · 같은 경로의 다른 장 · 결측 30% 초과', () => {
  const 좋음 = 날들({ 방문: 100, 핵심: 40 });
  const 수동 = (r, 식) => { assert.equal(r.판정, '수동확인필요'); assert.match(r.까닭, 식); };
  assert.equal(본다(좋음).판정, '확장');
  수동(본다(좋음, { 급증: true }), /급증/);
  수동(본다(날들({ 방문: 100, 핵심: 40, 덧: (i) => ({ 한도초과: i === 3 ? 1 : 0 }) })), /한도/);
  수동(본다(좋음, {}, 장({ 재는값: [`- 측정 경로: ${쪽}`, '- 14일 목표: 평균 처리시간 30초 이하'] })), /기계로/);
  수동(본다(좋음, { 같은경로장: () => ['261204-LAB-x', '261204-LAB-y'] }), /261204-LAB-y/);
  수동(본다(날들({ 방문: 100, 핵심: 40 }).filter((_, i) => i >= 5)), /확정된 기록이 없는 날이 14일 가운데 5일/);
  assert.equal(본다(날들({ 방문: 100, 핵심: 40 }).filter((_, i) => i >= 4)).판정, '확장', '14일 가운데 4일(28.6%)은 지난다');
  수동(본다(날들({ n: 3, 방문: 5 }), { 급증: true }), /급증/);
});

test('관찰중: 첫집계날부터 14일을 재고, 핵심행동이 null인 날은 세지 않는다', () => {
  const c = 장({ 반영: '2026-12-04' });
  const 늦은계측 = 날들({ 시작: '2026-12-10', n: 13, 방문: 100, 핵심: 40 });
  const r = 본다(늦은계측, { 지금ms: 시각('2026-12-23') }, c);
  assert.deepEqual([r.판정, r.시작일, r.측정일수], ['관찰중', '2026-12-10', 13]);
  assert.equal(본다(날들({ 시작: '2026-12-10', n: 14, 방문: 100, 핵심: 40 }), { 지금ms: 시각('2026-12-24') }, c).판정, '확장');
  // 12-01에 반영됐어도 계측이 12-10에 시작됐으면 그때부터다
  const 구판 = 장({ id: '261201-LAB-x', 반영: '2026-12-01' });
  assert.equal(본다(늦은계측, { 지금ms: 시각('2026-12-23') }, 구판).시작일, '2026-12-10');
  const 빈날 = 날들({ 방문: 160, 핵심: 40, 덧: (i) => (i < 4 ? { 핵심행동: null } : {}) });
  const s = 본다(빈날);
  assert.deepEqual([s.판정, s.측정일수, s.결측일, s.총방문], ['확장', 10, 4, 100], 'null인 날은 결측일이다');
  assert.equal(본다([...날들({ n: 13, 방문: 100, 핵심: 40 }), { ...날들({ n: 1, 시작: '2026-12-23' })[0], 확정: false }], { 지금ms: 시각('2026-12-23') }).판정, '관찰중', '오늘의 부분값은 넣지 않는다');
  // 마지막 반영 날부터 다시 잰다
  const 다시 = 장({ 반영: '2026-12-20' });
  assert.deepEqual([본다(날들({ 방문: 100, 핵심: 40 }), {}, 다시).판정, 본다(날들({ 방문: 100, 핵심: 40 }), {}, 다시).시작일], ['관찰중', '2026-12-20']);
});

test('유입연결필요 · 표본부족대기 · 확장 · 수정 · 폐기의 경계', () => {
  const v = (방문, 핵심, o) => 본다(날들({ n: 14, 방문, 핵심 }), o).판정;
  const 꺼짐 = { 걸주소: { links: [] } };
  assert.equal(v(19, 10, 꺼짐), '유입연결필요');
  assert.equal(v(19, 10), '표본부족대기');
  assert.equal(v(20, 5), '확장');
  assert.equal(v(20, 0), '표본부족대기', '방문 20~59에서 0건은 우연일 수 있다');
  assert.equal(v(59, 2), '표본부족대기');
  assert.equal(v(20, 4), '수정', '전환율은 되지만 핵심 행동이 5건보다 적다');
  assert.equal(v(60, 3), '수정', '전환율이 하한 5%에 닿았다');
  assert.equal(v(100, 19), '수정');
  assert.equal(v(60, 2), '폐기');
  assert.equal(v(200, 9), '폐기', '핵심 행동이 5건이 넘어도 전환율이 하한 아래면 같다');
  assert.equal(v(60, 2, { 켜진날수: () => 7 }), '폐기');
  assert.equal(v(60, 2, { 켜진날수: () => 6 }), '수정', '주소가 7일 켜진 것을 확인하지 못하면 닫지 않는다');
  assert.equal(v(60, 2, 꺼짐), '수정');
  const 목표장 = (s) => 장({ 재는값: [`- 측정 경로: ${쪽}`, `- 14일 목표: ${s}`] });
  assert.equal(본다(날들({ n: 14, 방문: 100, 핵심: 25 }), {}, 목표장('방문 150회, 전환율 20%')).판정, '수정', '방문 목표에 못 미침');
  assert.equal(본다(날들({ 방문: 100, 핵심: 25 }), {}, 목표장('전환율 30%')).판정, '수정');
  assert.equal(본다(날들({ 방문: 100, 핵심: 25 }), {}, 목표장('완료 30건')).판정, '수정');
  const 목표3 = (방문, 핵심) => 본다(날들({ n: 14, 방문, 핵심 }), {}, 목표장('전환율 3%')).판정;
  assert.deepEqual([목표3(200, 8), 목표3(200, 10), 목표3(200, 39), 목표3(200, 40)], ['폐기', '수정', '수정', '확장'], '목표를 낮게 적어도 확장선 20%와 폐기 하한 5%는 내려가지 않는다');
});

test('초안: 닫는 명령은 폐기에만 나온다', () => {
  const 모음 = [
    본다([]), 본다(날들({ 방문: 100, 핵심: 40 }), { 급증: true }), 본다(날들({ n: 3 }), { 지금ms: 시각('2026-12-13') }), 본다(날들({ 방문: 5 }), { 걸주소: null }),
    본다(날들({ 방문: 30 })), 본다(날들({ 방문: 100, 핵심: 40 })), 본다(날들({ 방문: 100, 핵심: 10 })), 본다(날들({ 방문: 100, 핵심: 1 })),
  ];
  assert.deepEqual(모음.map((r) => r.판정), ['측정전', '수동확인필요', '관찰중', '유입연결필요', '표본부족대기', '확장', '수정', '폐기']);
  for (const r of 모음) {
    const s = 반응.초안(r);
    assert.ok(s);
    assert.equal(/ 닫음 /.test(s), r.판정 === '폐기', r.판정);
  }
});

test('실제 명령: 장부를 쌓고, 미갱신이면 쓰지 않고, git 이력으로 켜진 날을 세어 폐기를 낸다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-react-cli-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = (n) => path.join(dir, n), 판폴더 = p('판'), 주소폴더 = p('주소');
  fs.mkdirSync(판폴더); fs.mkdirSync(주소폴더);
  const 기본 = { 반영: '2026-12-10', 재는값: [`- 측정 경로: ${쪽}`, '- 14일 목표: 전환율 20%'], 상태: '반영됨', 검수행: '고객 화면', 만들것: '- 화면' };
  fs.writeFileSync(path.join(판폴더, '261204-LAB-x.md'), 장글({ id: '261204-LAB-x', ...기본 }));
  fs.writeFileSync(path.join(판폴더, '261204-전체-y.md'), 장글({ id: '261204-전체-y', ...기본, 재는값: ['- 목표: 3건'], 검수행: '내부 도구' }));
  const 걸주소파일 = path.join(주소폴더, '지금걸주소.json');
  fs.writeFileSync(걸주소파일, JSON.stringify(걸주소));
  const git = (때, ...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.hooksPath=', ...a], { cwd: 주소폴더, encoding: 'utf8', env: { ...process.env, GIT_COMMITTER_DATE: 때, GIT_AUTHOR_DATE: 때 } }); assert.equal(r.status, 0, r.stderr); };
  git('2026-12-10T00:00:00+09:00', 'init', '-q');
  git('2026-12-10T00:00:00+09:00', 'add', '-A');
  git('2026-12-10T00:00:00+09:00', 'commit', '-qm', '켬');
  const 전체 = 날들({ 방문: 160, 핵심: 1 });
  fs.writeFileSync(p('장부.jsonl'), 전체.slice(0, 10).map((x) => JSON.stringify(x)).join('\n') + '\n');
  fs.writeFileSync(p('요약.json'), JSON.stringify(요약('2026-12-26T01:00:00Z', 전체.slice(10))));
  fs.writeFileSync(p('하루.jsonl'), '');
  const 부름 = (...a) => spawnSync(process.execPath, [도구, '--판', 판폴더, '--요약', p('요약.json'), '--하루', p('하루.jsonl'), '--장부', p('장부.jsonl'), '--급증', p('급증.json'), '--걸주소', 걸주소파일, ...a],
    { encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT || 'child-v8', SYNK_ORIGIN_BOARD_NOW: String(지금) } });
  const 앞 = fs.readFileSync(p('장부.jsonl'), 'utf8');
  const 읽기만 = 부름('--장부미갱신', '--초안', '--json');
  assert.equal(읽기만.status, 0, 읽기만.stderr);
  assert.equal(fs.readFileSync(p('장부.jsonl'), 'utf8'), 앞);
  const r = JSON.parse(읽기만.stdout).결과;
  assert.deepEqual(r.map((x) => [x.id, x.판정, x.켜진날수]), [['261204-LAB-x', '폐기', 16]]);
  assert.match(r[0].초안, /상태 261204-LAB-x 닫음/);
  assert.ok(!읽기만.stdout.includes(dir.replace(/\\/g, '\\\\')), '로컬 경로를 내지 않는다');
  assert.equal(부름('--json').status, 0);
  assert.equal(fs.readFileSync(p('장부.jsonl'), 'utf8').trim().split('\n').length, 16);
  assert.deepEqual(JSON.parse(부름('--모두', '--json').stdout).결과.map((x) => x.id), ['261204-LAB-x', '261204-전체-y']);
  fs.writeFileSync(p('급증.json'), '{"처음날":"2026-12-20"}');
  assert.match(부름('--초안').stdout, /수동확인필요/);
  assert.doesNotMatch(부름('--초안').stdout, / 닫음 /);
  fs.writeFileSync(p('급증.json'), '깨짐');
  assert.equal(부름().status, 2, '못 읽은 급증을 없음으로 보지 않는다');
  for (const a of [['--모름'], ['--일수', '0'], ['--id', '261204-LAB-none'], ['--id']]) assert.equal(부름(...a).status, 2, a.join(' '));
  // git 밖 파일은 0일이라 폐기를 내지 않는다
  assert.equal(반응.주소켜진날수(p('없음.json'), 쪽, 지금), 0);
});

test('일별병합: 부분값 0이 늦은 확정값을 덮거나 확정 시각을 빌리지 못하고, 차례를 바꾸거나 다시 넣어도 같다', () => {
  const 날 = '2026-12-10';
  const 부분 = (집계때, 방문, 핵심행동) => ({ 날, 집계때, 화면별행동: [{ 쪽, 날, 방문, 핵심행동, 한도초과: 0 }] });
  const 원들 = [
    { 하루줄들: [부분('2026-12-10T03:00:00Z', 3, 0)] }, { 하루줄들: [부분('2026-12-10T09:00:00Z', 5, 0)] },
    { 요약: 요약('2026-12-11T01:00:00Z', [{ 날, 방문: 9, 핵심행동: null, 한도초과: null }]) }, // 방문만 확정
    { 요약: 요약('2026-12-12T01:00:00Z', [{ 날, 방문: null, 핵심행동: 7, 한도초과: 1 }]) }, // 핵심 행동은 뒤늦게 확정
  ].map((o) => 반응.일별병합(o));
  const 차례들 = (xs) => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => 차례들([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])));
  const 답 = 반응.일별병합({ 기존장부줄들: 원들.flat() });
  assert.deepEqual([답[0].방문, 답[0].핵심행동, 답[0].한도초과, 답[0].확정], [9, 7, 1, true]);
  for (const 줄 of 차례들(원들)) {
    let 쌓임 = [];
    for (const x of 줄) 쌓임 = 반응.일별병합({ 기존장부줄들: JSON.parse(JSON.stringify([...쌓임, ...x])) });
    assert.deepEqual(쌓임, 답);
    assert.deepEqual(반응.일별병합({ 기존장부줄들: [...쌓임, ...쌓임, ...줄.flat()] }), 답, '다시 넣어도 같다');
  }
  const 반쪽 = 반응.일별병합({ 기존장부줄들: [...원들[1], ...원들[2]] })[0];
  assert.deepEqual([반쪽.확정, 반응.유효일(반쪽)], [false, false], '핵심 행동이 부분값이면 잰 날이 아니다');
  const 같은때 = [부분('2026-12-10T03:00:00Z', 3, 1), 부분('2026-12-10T03:00:00Z', 4, 0)];
  assert.deepEqual(반응.일별병합({ 하루줄들: 같은때 }), 반응.일별병합({ 하루줄들: [...같은때].reverse() }));
});

test('확정일만 세고 관찰 창을 14일로 고정한다', () => {
  const 섞임 = 본다(날들({ n: 14, 방문: 140, 핵심: 42, 덧: (i) => ({ 확정: i >= 4 }) }));
  assert.deepEqual([섞임.측정일수, 섞임.결측일, 섞임.총방문, 섞임.미확정일수], [10, 4, 100, 4]);
  assert.equal(본다(날들({ n: 14, 방문: 140, 핵심: 42, 덧: (i) => ({ 확정: i >= 5 }) })).판정, '수동확인필요');
  const 긴 = [...날들({ n: 14, 방문: 28, 핵심: 2 }), ...날들({ 시작: '2026-12-24', n: 14, 방문: 280, 핵심: 140, 첫집계날: '2026-12-10' })];
  const 늦게 = { 지금ms: 시각('2027-01-20') };
  const r = 본다(긴, 늦게);
  assert.deepEqual([r.창끝, r.총방문, r.총핵심행동], ['2026-12-23', 28, 2], '창 뒤의 숫자는 넣지 않는다');
  assert.equal(본다(긴, { ...늦게, 관찰일수: 28 }).총방문, 308, '--일수로 창을 밝혀 늘린다');
  assert.equal(본다(날들({ n: 2, 방문: 5 }), { 지금ms: 시각('2026-12-13') }).판정, '관찰중', '어제 값이 아직 없다고 걸리지 않는다');
});

test('목표풀기: 절 하나라도 웹 지표로 읽히지 않으면 판독 불가다', () => {
  const p = (s) => 반응.목표풀기([`- 14일 목표: ${s}`]).판독가능;
  for (const s of ['방문 30회, 유료 가입 3건', '방문 30초 이하', '방문 30회 및 평균 처리시간 30초', '방문 30회; 감상', '방문 30회 이하', '전환율 20% 이상이면 좋다', '전환율 200%', '완료 3분', '많이']) assert.equal(p(s), false, s);
  for (const s of ['방문 1,200회 이상, 전환율 20% 이상', '방문 30회 및 완료 5건', '방문자 30명; 복사율 5% 초과.', '14일 동안 방문 30회']) assert.equal(p(s), true, s);
  assert.equal(반응.목표풀기(['- 목표: 방문 1,200회, 완료 12건']).방문, 1200);
  assert.equal(본다(날들({ n: 14, 방문: 100, 핵심: 40 }), {}, 장({ 재는값: [`- 측정 경로: ${쪽}`, '- 14일 목표: 방문 30회, 유료 가입 3건'] })).판정, '수동확인필요');
});

test('켜진 날수: 오늘과 끊김 없이 이어지는 구간만 세고, 중간 만료나 꺼짐이 있으면 그 뒤부터 센다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-react-link-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = path.join(dir, '지금걸주소.json');
  const git = (때, ...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.hooksPath=', ...a], { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_COMMITTER_DATE: 때, GIT_AUTHOR_DATE: 때 } }); assert.equal(r.status, 0, r.stderr); };
  git('2026-12-01T00:00:00+09:00', 'init', '-q');
  const 커밋 = (날, 행, 시 = '10:00:00') => { fs.writeFileSync(f, JSON.stringify({ links: [{ url: `https://synk.im${쪽}`, active: true, expiresOn: null, 메모: `${날}${시}`, ...행 }] })); git(`${날}T${시}+09:00`, 'add', '-A'); git(`${날}T${시}+09:00`, 'commit', '-qm', 날); };
  const 날수 = (날) => 반응.주소켜진날수(f, 쪽, 시각(날));
  커밋('2026-12-01', { expiresOn: '2026-12-05' });
  assert.deepEqual([날수('2026-12-05'), 날수('2026-12-06')], [4, 0], '만료일까지 산다');
  커밋('2026-12-10', { expiresOn: null });
  assert.equal(날수('2026-12-20'), 10, '12-06 ~ 12-09 공백 앞은 세지 않는다');
  커밋('2026-12-15', { expiresOn: '2026-12-25' });
  assert.equal(날수('2026-12-20'), 10, '이어진 커밋은 잇는다');
  커밋('2026-12-21', { active: false }, '09:00:00');
  커밋('2026-12-21', {}, '11:00:00');
  assert.equal(날수('2026-12-22'), 12, '같은 날은 마지막 커밋이 그날의 값이다');
  커밋('2026-12-23', { active: false });
  assert.equal(날수('2026-12-24'), 0);
  커밋('2026-12-25', {});
  assert.equal(날수('2026-12-26'), 1);
});

test('초안: 지금 「반영됨」이 아닌 장에는 상태를 바꾸는 명령을 내지 않는다', () => {
  for (const 상태 of ['닫음', '만드는중', '보류']) {
    for (const [핵심, 판정] of [[1, '폐기'], [10, '수정']]) {
      const r = 본다(날들({ n: 14, 방문: 100, 핵심 }), {}, 장({ 상태 }));
      assert.equal(r.판정, 판정);
      assert.equal(반응.초안(r), null);
    }
  }
  for (const 상태 of ['닫음', '만드는중', '검수중']) for (const 판정 of ['확장', '유입연결필요', '수정', '폐기', '관찰중']) assert.equal(반응.초안({ 판정, 상태, id: 'x', 부서: 'LAB', 쪽, 까닭: '' }), null, `${상태} ${판정}`);
  assert.equal(반응.초안({ 판정: '모르는 판정', 상태: '반영됨', id: 'x' }), null, '모르는 판정이 닫기로 떨어지지 않는다');
});

test('운영 장부 보호: 틀린 인자면 쓰기 전에 멈추고, 자료를 따로 주고 --장부가 없으면 기본 장부에 쓰지 않는다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-react-guard-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = (n) => path.join(dir, n);
  fs.mkdirSync(p('판'));
  // { 요약 } · { 하루 } · { 급증 }만 줄 때 기본 판 자리를 빈 임시 판으로 돌린다(실제 docs/오리진/판을 읽지 않게).
  fs.mkdirSync(p('기본판'));
  const 옛판 = process.env.SYNK_ORIGIN_BOARD_DIR;
  process.env.SYNK_ORIGIN_BOARD_DIR = p('기본판');
  t.after(() => { if (옛판 === undefined) delete process.env.SYNK_ORIGIN_BOARD_DIR; else process.env.SYNK_ORIGIN_BOARD_DIR = 옛판; });
  fs.writeFileSync(p('요약.json'), JSON.stringify(요약('2026-12-12T01:00:00Z', [{ 날: '2026-12-10', 방문: 5, 핵심행동: 1 }])));
  fs.writeFileSync(p('하루.jsonl'), '');
  const 기본장부 = path.join(require('../tools/lib/공용작업본.js').공용작업본(path.join(__dirname, '..')), '.tmp', '오리진', '반응장부.jsonl');
  const 지문 = () => { try { const s = fs.statSync(기본장부); return `${s.mtimeMs} ${s.size}`; } catch { return null; } };
  const 앞 = 지문();
  for (const o of [{ 판: p('판') }, { 요약: p('요약.json') }, { 하루: p('하루.jsonl') }, { 급증: p('급증.json') }]) {
    const r = 반응.판정하기({ ...o, 현재ms: 지금 });
    assert.deepEqual([r.장부줄, r.운영장부보호], [null, true], Object.keys(o).join());
  }
  assert.equal(지문(), 앞);
  const 공통 = { 판: p('판'), 요약: p('요약.json'), 하루: p('하루.jsonl'), 장부: p('장부.jsonl'), 급증: p('급증.json'), 현재ms: 지금 };
  for (const 나쁜 of [{ id: '261204-LAB-none' }, { 판: p('없음') }, { 요약: p('없음.json') }, { 하루: p('없음.jsonl') }, { 장부: p('하루.jsonl') }]) assert.throws(() => 반응.판정하기({ ...공통, ...나쁜 }), (e) => e.코드 === 2);
  assert.throws(() => 반응.인자읽기(['--id', '엉뚱']), (e) => e.코드 === 2);
  assert.ok(!fs.existsSync(p('장부.jsonl')), '틀린 인자면 장부를 만들지 않는다');
  assert.equal(반응.판정하기(공통).장부줄, 1);
});

test('장부 덮기 차단: 기본 자리까지 대조해 읽는 파일과 같으면 멈추고, 반응 장부가 아닌 파일은 덮지 않는다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-react-over-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = (n) => path.join(dir, n);
  fs.mkdirSync(p('판')); fs.mkdirSync(p('방문'));
  const 요약글 = JSON.stringify(요약('2026-12-12T01:00:00Z', [{ 날: '2026-12-10', 방문: 5, 핵심행동: 1 }]));
  const 하루글 = JSON.stringify({ 날: '2026-12-10', 집계때: '2026-12-10T01:00:00Z', 화면별행동: [] }) + '\n';
  for (const [n, s] of [['요약.json', 요약글], ['방문/하루.jsonl', 하루글], ['방문/급증.json', 'null'], ['다른.jsonl', 하루글], ['쪽만.jsonl', JSON.stringify({ 쪽, 날: '2026-12-10', 방문: 1, 화면별행동: [] }) + '\n']]) fs.writeFileSync(p(n), s);
  const 부름 = (...a) => spawnSync(process.execPath, [도구, '--판', p('판'), ...a], { encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT || 'child-v8', SYNK_ORIGIN_BOARD_NOW: String(지금), SYNK_SITE_VISITS_LEDGER: p('방문'), SYNK_SITE_VISITS_SUMMARY: p('요약.json') } });
  const 찍기 = () => ['요약.json', '방문/하루.jsonl', '방문/급증.json', '다른.jsonl', '쪽만.jsonl'].map((n) => fs.readFileSync(p(n), 'utf8'));
  const 앞 = 찍기();
  for (const f of ['방문/하루.jsonl', '방문/급증.json', '요약.json', '판', '방문/../방문/하루.jsonl']) {
    const r = 부름('--장부', dir + path.sep + f);
    assert.equal(r.status, 2, f);
    assert.match(r.stderr, /같은 파일/, f);
  }
  fs.linkSync(p('방문/하루.jsonl'), p('링크.jsonl'));
  assert.equal(부름('--장부', p('링크.jsonl')).status, 2, '하드 링크');
  for (const f of ['다른.jsonl', '쪽만.jsonl']) {
    const r = 부름('--장부', p(f));
    assert.equal(r.status, 2, f);
    assert.match(r.stderr, /반응 장부가 아닌 파일/);
  }
  assert.deepEqual(찍기(), 앞, '아무것도 바뀌지 않았다');
  assert.equal(부름('--장부', p('장부.jsonl')).status, 0);
  assert.equal(부름('--장부', p('장부.jsonl')).status, 0, '제 장부는 다시 쓴다');
});

test('관찰일수는 14일보다 줄이지 못한다', () => {
  assert.throws(() => 반응.인자읽기(['--일수', '13']), (e) => e.코드 === 2);
  for (const n of ['14', '21']) assert.equal(반응.인자읽기(['--일수', n]).일수, Number(n));
  for (const n of [0, 1, 13, 14.5]) assert.throws(() => 본다(날들({ 방문: 100, 핵심: 40 }), { 관찰일수: n }), /14 이상/, String(n));
  for (const n of [14, 21]) assert.ok(본다(날들({ 방문: 100, 핵심: 40 }), { 관찰일수: n }).판정);
  assert.throws(() => 반응.판정하기({ 일수: 13, 현재ms: 지금 }), (e) => e.코드 === 2);
  assert.equal(spawnSync(process.execPath, [도구, '--일수', '13'], { encoding: 'utf8' }).status, 2);
});

test('목표의 초과는 같은 값이면 이룬 것이 아니고, 또는이 든 목표는 사람이 본다', () => {
  const 목표장 = (s) => 장({ 재는값: [`- 측정 경로: ${쪽}`, `- 14일 목표: ${s}`] });
  const v = (s, 방문, 핵심) => 본다(날들({ n: 14, 방문, 핵심 }), {}, 목표장(s)).판정;
  assert.deepEqual([v('전환율 20% 초과', 100, 20), v('전환율 20% 초과', 100, 21), v('전환율 20% 이상', 100, 20)], ['수정', '확장', '확장']);
  assert.deepEqual([v('방문 100회 초과', 100, 30), v('방문 100회를 넘는다', 100, 30), v('방문 100회 이상', 100, 30), v('완료 30건 넘게', 100, 30), v('완료 30건', 100, 30)], ['수정', '수정', '확장', '수정', '확장']);
  assert.deepEqual([v('전환율 19.99999999% 초과', 100, 20), v('전환율 20.00000001% 이상', 100, 20), v('전환율 33.3% 초과', 1000, 333), v('전환율 33.3% 이상', 1000, 333), v('전환율 33.3% 초과', 1000, 334)], ['확장', '수정', '수정', '확장', '확장']);
  assert.match(본다(날들({ n: 14, 방문: 100, 핵심: 20 }), {}, 목표장('전환율 20% 초과')).까닭, /기준 20% 초과/);
  assert.deepEqual(반응.목표풀기(['- 목표: 방문 30회 초과, 전환율 20%']).연산, { 방문: '>', 전환율: '>=' });
  assert.deepEqual(반응.목표풀기(['- 목표: 방문 30회 초과, 방문 30회 이상']).연산, { 방문: '>' }, '같은 값이면 더 엄한 쪽');
  for (const s of ['방문 30회 또는 완료 5건', '방문 30회 혹은 완료 5건', '방문 30회 or 완료 5건', '방문 30회, 또는 완료 5건', '방문 30회이거나 완료 5건']) {
    assert.equal(반응.목표풀기([`- 목표: ${s}`]).판독가능, false, s);
    assert.equal(v(s, 100, 40), '수동확인필요', s);
  }
  assert.equal(반응.목표풀기(['- 목표: 방문 30회를 달성']).방문, 30);
});

test('장부 덮기 차단: 집계때가 없거나 시각이 아닌 줄이 있으면 쓰지 않고 멈춘다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-react-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = path.join(dir, '반응장부.jsonl');
  for (const 집계때 of [undefined, null, '', '어제', 1765000000000]) {
    const 글 = `${JSON.stringify({ ...날들({ n: 1 })[0], 집계때 })}\n`;
    fs.writeFileSync(f, 글);
    assert.throws(() => 반응.반응장부갱신(f, 날들({ n: 2 }), { 지금ms: 지금 }), /반응 장부가 아닌 파일/, String(집계때));
    assert.equal(fs.readFileSync(f, 'utf8'), 글);
  }
});

/* ── 같은 경로의 반영됨 장: 최신 반영 장 하나만 재고 앞선 장은 인계됨 ── */

const 소유장 = (id, 반영, 덧기록 = []) => {
  const 글 = 장글({ id, 반영, 재는값: [`- 측정 경로: ${쪽}`, '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 상태: '반영됨', 검수행: '고객 화면', 만들것: '- 화면' });
  return 판.장풀기(덧기록.length ? 글.replace(/(구현: 반영됨\n)(?![\s\S]*구현: 반영됨)/, `$1${덧기록.join('\n')}\n`) : 글, `${id}.md`);
};
/** 장들을 경로소유로 묶어 각 장을 판정한다. → { id: 결과(초안 포함) } */
const 소유본다 = (장들, 일별 = 날들({ 방문: 100, 핵심: 40 }), o = {}) => {
  const 문맥값 = 문맥({ 일별, 경로소유: 반응.경로소유정리(장들), ...o });
  return Object.fromEntries(장들.map((c) => { const r = 반응.카드반응판정(c, 문맥값); return [c.id, { ...r, 초안: 반응.초안(r) }]; }));
};
const 인계확인 = (r, 후속, 날) => {
  assert.equal(r.판정, '인계됨', r.까닭);
  assert.deepEqual(r.후속장, 후속);
  assert.equal(r.후속반영날, 날);
  assert.match(r.까닭, new RegExp(`후속 장 ${후속.join(', ')}\\(${날} 반영\\)`));
  assert.doesNotMatch(r.초안, / 닫음 /);
  assert.match(r.초안, /따로 닫지 않는다/);
};

test('경로소유정리: 순수 함수로 최신 반영 장과 앞선 장을 가르고, 반영된 적 없는 장과 경로 없는 장은 넣지 않는다', () => {
  const A = 소유장('261204-LAB-a', '2026-12-04'), B = 소유장('261206-LAB-b', '2026-12-06');
  const 앞 = JSON.stringify([A, B]);
  const m = 반응.경로소유정리([B, A, 장({ id: '261204-LAB-c', 반영: null, 상태: '닫음' }), 장({ id: '261204-LAB-d', 반영: null, 상태: '만드는중' }), 장({ id: '261204-LAB-e', 재는값: ['- 감'], 검수행: '내부 도구' })]);
  assert.equal(JSON.stringify([A, B]), 앞, '장을 고치지 않는다');
  assert.deepEqual([...m.keys()], [쪽]);
  assert.deepEqual(m.get(쪽), { 쪽, 모두: ['261204-LAB-a', '261206-LAB-b'], 반영날없음: [], 최신반영날: '2026-12-06', 최신들: ['261206-LAB-b'], 최신활성들: ['261206-LAB-b'], 앞선들: ['261204-LAB-a'] });
});

test('순차 반영 승계: 앞선 장은 인계됨이고, 최신 장은 앞선 장 때문에 수동확인필요에 걸리지 않는다', () => {
  const A = 소유장('261204-LAB-a', '2026-12-04'), B = 소유장('261206-LAB-b', '2026-12-06');
  const r = 소유본다([A, B]);
  인계확인(r[A.id], [B.id], '2026-12-06');
  assert.equal(r[A.id].측정일수, 14, '참고 수치는 그대로 싣는다');
  assert.equal(r[B.id].판정, '확장', r[B.id].까닭);
  assert.deepEqual(r[B.id].앞선장, [A.id]);
  assert.equal(소유본다([A, B], 날들({ n: 5, 방문: 30, 핵심: 10 }), { 지금ms: 시각('2026-12-15') })[B.id].판정, '관찰중');
  assert.ok(!('앞선장' in 소유본다([B])[B.id]), '혼자인 장은 모양이 그대로다');
  assert.ok(!('앞선장' in 반응.카드반응판정(B, 문맥())), '경로소유가 없으면 모양이 그대로다');
});

test('3장 연쇄 승계: 가장 늦게 반영된 장만 활성 소유이고 앞선 장들은 모두 그 장에 넘긴다', () => {
  const A = 소유장('261204-LAB-a', '2026-12-04'), B = 소유장('261206-LAB-b', '2026-12-06'), C = 소유장('261208-LAB-c', '2026-12-08');
  const r = 소유본다([C, A, B]);
  인계확인(r[A.id], [C.id], '2026-12-08');
  인계확인(r[B.id], [C.id], '2026-12-08');
  assert.equal(r[C.id].판정, '확장');
  assert.deepEqual(r[C.id].앞선장, [A.id, B.id]);
});

test('같은 날 동시 반영: 최신 장들은 수동확인필요로 닫혀 있고, 앞선 장은 그 장들에 넘긴다', () => {
  const A = 소유장('261204-LAB-a', '2026-12-04'), B = 소유장('261206-LAB-b', '2026-12-06'), C = 소유장('261206-LAB-c', '2026-12-06');
  const r = 소유본다([A, B, C]);
  인계확인(r[A.id], [B.id, C.id], '2026-12-06');
  for (const [나, 남] of [[B, C], [C, B]]) {
    assert.equal(r[나.id].판정, '수동확인필요');
    assert.match(r[나.id].까닭, new RegExp(`같은 날 반영돼 같은 경로를 재는 반영됨 장이 또 있다\\(${남.id}\\)`));
    assert.ok(!('앞선장' in r[나.id]));
    assert.doesNotMatch(r[나.id].초안, / 닫음 /);
  }
});

test('재개 뒤 재반영: 마지막 반영됨 기록으로 가리므로 다시 반영한 앞 장이 활성 소유가 된다', () => {
  const A = 소유장('261204-LAB-a', '2026-12-04', ['- 2026-12-08 09:00 구현: 만드는중 — 다시', '- 2026-12-10 09:00 구현: 반영됨']);
  const B = 소유장('261206-LAB-b', '2026-12-06');
  assert.deepEqual(A.기록.map((e) => [e.날, e.상태]).slice(-3), [['2026-12-04', '반영됨'], ['2026-12-08', '만드는중'], ['2026-12-10', '반영됨']]);
  const r = 소유본다([A, B]);
  인계확인(r[B.id], [A.id], '2026-12-10');
  assert.equal(r[A.id].판정, '확장');
  assert.deepEqual(r[A.id].앞선장, [B.id]);
});

test('반영 기록이 없는 반영됨 장이 섞이면 승계하지 않고 닫힌 채로 수동확인필요다', () => {
  const A = 소유장('261204-LAB-a', '2026-12-04'), B = 소유장('261206-LAB-b', null);
  const m = 반응.경로소유정리([A, B]).get(쪽);
  assert.deepEqual([m.반영날없음, m.최신반영날, m.최신들, m.앞선들], [[B.id], null, [], []]);
  const r = 소유본다([A, B]);
  assert.deepEqual([r[B.id].판정, r[B.id].까닭], ['측정전', '반영된 기록이 없다']);
  assert.equal(r[A.id].판정, '수동확인필요');
  assert.match(r[A.id].까닭, new RegExp(`같은 경로를 재는 반영됨 장이 또 있다\\(${B.id}; 반영 기록이 없는 장`));
  // 셋째 장이 더 늦게 반영돼도 가르지 않는다
  const C = 소유장('261208-LAB-c', '2026-12-08');
  const s = 소유본다([A, B, C]);
  assert.deepEqual([s[A.id].판정, s[C.id].판정], ['수동확인필요', '수동확인필요']);
});

test('잰 날이 없는 앞선 장도 후속 장이 반영됐으면 측정전이 아니라 인계됨이다', () => {
  const A = 소유장('261204-LAB-a', '2026-12-04'), B = 소유장('261206-LAB-b', '2026-12-06');
  인계확인(소유본다([A, B], [])[A.id], [B.id], '2026-12-06');
  인계확인(소유본다([A, B], 날들({ 방문: 90, 덧: () => ({ 핵심행동: null, 첫집계날: null }) }))[A.id], [B.id], '2026-12-06');
  인계확인(소유본다([A, B], 날들(), { 행동목록: {} })[A.id], [B.id], '2026-12-06');
  인계확인(소유본다([A, B], 날들(), { 급증: true })[A.id], [B.id], '2026-12-06');
  assert.equal(소유본다([A, B], [])[B.id].판정, '측정전', '최신 장은 그대로 잰 날을 기다린다');
});

test('실제 명령: --id로 하나만 봐도 전체 반영 이력으로 소유를 가리고, 반영된 적 없는 장은 끼지 않는다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-react-own-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = (n) => path.join(dir, n), 판폴더 = p('판');
  fs.mkdirSync(판폴더);
  const 기본 = { 재는값: [`- 측정 경로: ${쪽}`, '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 화면' };
  const 쓰기 = (id, 반영, 상태) => fs.writeFileSync(path.join(판폴더, `${id}.md`), 장글({ id, 반영, 상태, ...기본 }));
  쓰기('261204-LAB-a', '2026-12-04', '반영됨');
  쓰기('261206-LAB-b', '2026-12-06', '반영됨');
  쓰기('261208-LAB-c', null, '닫음');
  쓰기('261209-LAB-d', null, '버림');
  쓰기('261210-LAB-e', null, '만드는중');
  const 전체 = 날들({ 방문: 100, 핵심: 40 });
  fs.writeFileSync(p('요약.json'), JSON.stringify(요약('2026-12-26T01:00:00Z', 전체.map(({ 날, 방문, 핵심행동 }) => ({ 날, 방문, 핵심행동, 한도초과: 0 })))));
  fs.writeFileSync(p('하루.jsonl'), '');
  fs.writeFileSync(p('행동목록.json'), JSON.stringify(목록));
  fs.writeFileSync(p('걸주소.json'), JSON.stringify(걸주소));
  const 공통 = { 판: 판폴더, 요약: p('요약.json'), 하루: p('하루.jsonl'), 급증: p('급증.json'), 행동목록: p('행동목록.json'), 걸주소: p('걸주소.json'), 장부: p('장부.jsonl'), 장부미갱신: true, 초안: true, 현재ms: 지금 };
  const 하나 = (id) => { const r = 반응.판정하기({ ...공통, id }); assert.equal(r.결과.length, 1); return r.결과[0]; };
  인계확인(하나('261204-LAB-a'), ['261206-LAB-b'], '2026-12-06');
  const b = 하나('261206-LAB-b');
  assert.deepEqual([b.판정, b.앞선장], ['확장', ['261204-LAB-a']]);
  for (const id of ['261208-LAB-c', '261209-LAB-d', '261210-LAB-e']) {
    const r = 하나(id);
    assert.equal(r.판정, '측정전', id);
    assert.equal(r.초안, null, `${id}: 반영됨이 아닌 장에는 명령을 내지 않는다`);
  }
  const 모두 = 반응.판정하기(공통);
  assert.deepEqual(모두.결과.map((x) => [x.id, x.판정]), [['261204-LAB-a', '인계됨'], ['261206-LAB-b', '확장']]);
  const 글 = spawnSync(process.execPath, [도구, '--판', 판폴더, '--요약', p('요약.json'), '--하루', p('하루.jsonl'), '--급증', p('급증.json'), '--행동목록', p('행동목록.json'), '--걸주소', p('걸주소.json'), '--장부미갱신', '--초안'], { encoding: 'utf8', env: { ...process.env, SYNK_ORIGIN_BOARD_NOW: String(지금) } });
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /인계됨 {2}261204-LAB-a/);
  assert.match(글.stdout, /제안: 후속 장 261206-LAB-b의 반응 판정으로 이어 본다\. 이 장은 따로 닫지 않는다\./);
  assert.match(글.stdout, /앞선 장 261204-LAB-a에서 이 경로 측정을 이어받았다/);
  assert.doesNotMatch(글.stdout, /수동확인필요/);
});

test('GA1: 후속 반영 장을 수정하려 만드는중이나 닫음으로 바꿔도 앞선 장이 되살아나 후속 수치를 오판하지 않는다', () => {
  const A = 소유장('261204-LAB-a', '2026-12-04');
  const B반영 = 소유장('261206-LAB-b', '2026-12-06');
  const B경로있는재개 = 판.장풀기(
    장글({ id: '261206-LAB-b', 반영: '2026-12-06', 상태: '만드는중', 재는값: [`- 측정 경로: ${쪽}`, '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 화면' })
      .replace('구현: 반영됨', `구현: 반영됨 — 경로 「${쪽}」`),
    '261206-LAB-b.md',
  );
  const B이탈스냅샷닫음 = 판.장풀기(
    장글({ id: '261206-LAB-b', 반영: '2026-12-06', 상태: '닫음', 재는값: [`- 측정 경로: ${쪽}`, '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 화면' })
      .replace('기획: 닫음', `기획: 닫음 — 경로 「${쪽}」`),
    '261206-LAB-b.md',
  );
  const B경로없는수동재개 = 장({ id: '261206-LAB-b', 반영: '2026-12-06', 상태: '만드는중' });
  // 12/04~05 하루 10방문 · 10핵심, 12/06~19 하루 10방문 · 1핵심 → 12/20 기준 B는 10%(수정), A가 되살아나면 32/140=22.9%(확장 오판!)
  const 일별 = [
    ...날들({ 시작: '2026-12-04', n: 2, 방문: 20, 핵심: 20, 첫집계날: '2026-12-04' }),
    ...날들({ 시작: '2026-12-06', n: 14, 방문: 140, 핵심: 14, 첫집계날: '2026-12-04' }),
  ];
  const 시점 = { 지금ms: 시각('2026-12-20') };
  const 앞 = 소유본다([A, B반영], 일별, 시점);
  인계확인(앞[A.id], [B반영.id], '2026-12-06');
  assert.equal(앞[B반영.id].판정, '수정');
  const 재개뒤 = 소유본다([A, B경로있는재개], 일별, 시점);
  인계확인(재개뒤[A.id], [B경로있는재개.id], '2026-12-06');
  assert.equal(재개뒤[B경로있는재개.id].판정, '수정', '경로가 일치하는 재개 장을 --id로 보면 기존 경로 성적이 나온다');
  assert.equal(재개뒤[B경로있는재개.id].초안, null);
  const 닫은뒤 = 소유본다([A, B이탈스냅샷닫음], 일별, 시점);
  인계확인(닫은뒤[A.id], [B이탈스냅샷닫음.id], '2026-12-06');
  // 기록에 경로가 없는 수동 편집 재개 장은 가변 본문을 믿지 않고 닫힌 실패(수동확인필요)로 A의 거짓 확장을 막는다
  const 미확정뒤 = 소유본다([A, B경로없는수동재개], 일별, 시점);
  assert.equal(미확정뒤[A.id].판정, '수동확인필요');
  assert.match(미확정뒤[A.id].까닭, /반영 당시 경로가 기록되지 않은 장\(261206-LAB-b\)/);
  assert.equal(미확정뒤[B경로없는수동재개.id].판정, '수동확인필요');
});

test('r2 GA1 · GA2: 재개한 장의 본문 측정 경로를 다른 경로로 바꿔도 새 경로를 빼앗지 않고 원래 경로 앞선 장도 되살아나지 않는다', (t) => {
  const 쪽1 = '/korean/idioms/';
  const 쪽2 = '/shift/ai-one-task/';
  const 쪽3 = '/studio/fit/';
  const 카드 = (id, 반영, 경로, 상태 = '반영됨', 기록경로 = null, 이탈경로 = null) => {
    let 글 = 장글({ id, 반영, 상태, 재는값: [`- 측정 경로: ${경로}`, '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 화면' });
    if (기록경로) 글 = 글.replace('구현: 반영됨', `구현: 반영됨 — 경로 「${기록경로}」`);
    if (이탈경로) 글 = 글.replace(`기획: ${상태}`, `기획: ${상태} — 경로 「${이탈경로}」`);
    return 판.장풀기(글, `${id}.md`);
  };
  const 일별 = [
    ...날들({ 시작: '2026-12-04', n: 2, 방문: 20, 핵심: 20, 첫집계날: '2026-12-04' }),
    ...날들({ 시작: '2026-12-06', n: 14, 방문: 140, 핵심: 14, 첫집계날: '2026-12-04' }),
    ...날들({ 시작: '2026-12-05', n: 15, 방문: 150, 핵심: 60, 첫집계날: '2026-12-05', 덧: () => ({ 쪽: 쪽2 }) }),
    ...날들({ 시작: '2026-12-07', n: 14, 방문: 140, 핵심: 56, 첫집계날: '2026-12-07', 덧: () => ({ 쪽: 쪽3 }) }),
  ];
  const 공통문맥 = {
    지금ms: 시각('2026-12-22'),
    행동목록: { [쪽1]: ['a'], [쪽2]: ['b'], [쪽3]: ['c'] },
    걸주소: { version: 1, links: [쪽1, 쪽2, 쪽3].map((p) => ({ url: `https://synk.im${p}`, active: true, expiresOn: null })) },
  };
  const A = 카드('261204-LAB-a', '2026-12-04', 쪽1, '반영됨', 쪽1);
  const C = 카드('261205-LAB-c', '2026-12-05', 쪽2, '반영됨', 쪽2);
  const D = 카드('261207-LAB-d', '2026-12-07', 쪽3, '반영됨', 쪽3);

  // 1) B에 불변 기록 경로(쪽1)가 있을 때: 본문 측정 경로를 쪽2로 바꿔도 C(쪽2)는 정상 확장, A(쪽1)는 계속 인계됨, B 자신은 경로 불일치 수동확인필요
  for (const B of [
    카드('261206-LAB-b', '2026-12-06', 쪽2, '만드는중', 쪽1, null),
    카드('261206-LAB-b', '2026-12-06', 쪽2, '만드는중', null, 쪽1),
  ]) {
    const r = 소유본다([A, B, C, D], 일별, 공통문맥);
    인계확인(r[A.id], [B.id], '2026-12-06');
    assert.equal(r[C.id].판정, '확장', 'C 경로의 반응 판정이 빠지거나 인계됨이 되지 않는다');
    assert.equal(r[D.id].판정, '확장');
    assert.equal(r[B.id].판정, '수동확인필요', '기록 경로와 본문 경로가 어긋난 B 자신은 수동확인필요다');
    assert.match(r[B.id].까닭, /반영 기록의 경로\(\/korean\/idioms\/\)와 카드 본문의 측정 경로\(\/shift\/ai-one-task\/\)/);
  }

  // 2) B에 기록 경로가 아예 없는 수동/옛 카드가 만드는중에서 본문 경로를 쪽2로 바꿨을 때:
  //    C(12/05)는 인계됨으로 숨겨지지 않고 수동확인필요, A(12/04)도 거짓 확장이 아니라 수동확인필요, B(12/06)보다 늦은 D(12/07)는 정상 확장
  const B미확정 = 카드('261206-LAB-b', '2026-12-06', 쪽2, '만드는중', null, null);
  const r미확정 = 소유본다([A, B미확정, C, D], 일별, 공통문맥);
  assert.equal(r미확정[C.id].판정, '수동확인필요', 'C가 인계됨으로 빠지지 않는다');
  assert.equal(r미확정[A.id].판정, '수동확인필요', 'A가 거짓 확장으로 돌아오지 않는다');
  assert.equal(r미확정[D.id].판정, '확장', '미확정 반영(12/06)보다 늦게 반영된 D(12/07)는 영향받지 않는다');

  // 3) 한 카드가 12/04 쪽1 반영 후 12/06 쪽2로 재반영했을 때: 두 경로의 앞선 장 모두 인계됨을 유지한다
  const A0 = 카드('261203-LAB-a0', '2026-12-03', 쪽1, '반영됨', 쪽1);
  const B이동글 = 장글({ id: '261204-LAB-bmove', 반영: '2026-12-04', 상태: '반영됨', 재는값: [`- 측정 경로: ${쪽2}`, '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 화면' })
    .replace('구현: 반영됨', `구현: 반영됨 — 경로 「${쪽1}」\n- 2026-12-05 09:00 기획: 만드는중 — 다시\n- 2026-12-06 09:00 구현: 반영됨 — 경로 「${쪽2}」`);
  const B이동 = 판.장풀기(B이동글, '261204-LAB-bmove.md');
  const r이동 = 소유본다([A0, B이동, C], 일별, 공통문맥);
  인계확인(r이동[A0.id], [B이동.id], '2026-12-04');
  인계확인(r이동[C.id], [B이동.id], '2026-12-06');
  assert.equal(r이동[B이동.id].판정, '확장');

  // 4) 실제 오리진판.상태옮기기 E2E: 옛 반영됨 장을 만드는중 --다시로 열면 이탈 줄에 경로가 스냅샷돼 본문을 고쳐도 승계·분리가 유지된다
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-react-e2e-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const 판폴더 = path.join(dir, '판');
  fs.mkdirSync(판폴더);
  const 장쓰 = (id, 날, 경로) => fs.writeFileSync(path.join(판폴더, `${id}.md`),
    장글({ id, 반영: 날, 상태: '반영됨', 재는값: [`- 측정 경로: ${경로}`, '- 들어올 길: 캡션', '- 핵심 행동: 완료', '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 화면' })
      .replace('- 2026-12-04 09:00 기획: 기획됨', '- 2026-12-02 09:00 기획: 기획됨')
      .replace('- 유호님:\n', '- 유호님:\n\n## 한 문장\n\n- 한 줄\n\n## 근거\n\n- 근거\n\n## 참고할 최고 사례\n\n- 사례\n')
      .replace('## 완료 조건', '## 하지 않을 것\n\n- 없음\n\n## 완료 조건'));
  장쓰('261202-ACADEMY-card-a', '2026-12-04', 쪽1);
  장쓰('261202-ACADEMY-card-b', '2026-12-06', 쪽1);
  장쓰('261202-ACADEMY-card-c', '2026-12-05', 쪽2);
  판.상태옮기기({ 폴더: 판폴더, id: '261202-ACADEMY-card-b', 새상태: '만드는중', 다시: true, 누가: '구현', 글: '수정', 현재ms: 시각('2026-12-08'), 선점안함: true });
  // 본문의 측정 경로를 쪽2로 수정해도 스냅샷 덕분에 A는 인계됨, C는 정상 확장
  const b파일 = path.join(판폴더, '261202-ACADEMY-card-b.md');
  fs.writeFileSync(b파일, fs.readFileSync(b파일, 'utf8').replace(`- 측정 경로: ${쪽1}`, `- 측정 경로: ${쪽2}`));
  const 요약파일 = path.join(dir, '요약.json'), 하루파일 = path.join(dir, '하루.jsonl'), 목록파일 = path.join(dir, '목록.json'), 주소파일 = path.join(dir, '주소.json'), 급증파일 = path.join(dir, '급증.json');
  fs.writeFileSync(요약파일, JSON.stringify({
    판: 1, 방문: { 급증: null }, 행동: {
      상태: '됨', 받은때: '2026-12-22T01:00:00Z',
      화면별: [
        { 쪽: 쪽1, 첫집계날: '2026-12-04', 날마다: 일별.filter((x) => x.쪽 === 쪽1).map(({ 날, 방문, 핵심행동 }) => ({ 날, 방문, 핵심행동, 한도초과: 0 })) },
        { 쪽: 쪽2, 첫집계날: '2026-12-05', 날마다: 일별.filter((x) => x.쪽 === 쪽2).map(({ 날, 방문, 핵심행동 }) => ({ 날, 방문, 핵심행동, 한도초과: 0 })) },
      ],
    },
  }));
  fs.writeFileSync(하루파일, '');
  fs.writeFileSync(목록파일, JSON.stringify(공통문맥.행동목록));
  fs.writeFileSync(주소파일, JSON.stringify(공통문맥.걸주소));
  const e2e = 반응.판정하기({ 판: 판폴더, 요약: 요약파일, 하루: 하루파일, 급증: 급증파일, 행동목록: 목록파일, 걸주소: 주소파일, 장부미갱신: true, 초안: true, 현재ms: 시각('2026-12-22') });
  const 표 = Object.fromEntries(e2e.결과.map((x) => [x.id, x]));
  인계확인(표['261202-ACADEMY-card-a'], ['261202-ACADEMY-card-b'], '2026-12-06');
  assert.equal(표['261202-ACADEMY-card-c'].판정, '확장');
});

test('v2 검수 회귀(GA1~GA4 · A1~A2 · CA1~CA3): 적기 뒤 이탈 스냅샷, 콘텐츠 경로 삭제 차단, 끝 슬래시 누락 불일치, 비활성 후속 초안', (t) => {
  const 쪽1 = '/korean/idioms/';
  const 쪽2 = '/shift/ai-one-task/';
  const 일별 = [
    ...날들({ 시작: '2026-12-04', n: 2, 방문: 20, 핵심: 20, 첫집계날: '2026-12-04' }),
    ...날들({ 시작: '2026-12-06', n: 14, 방문: 140, 핵심: 14, 첫집계날: '2026-12-04' }),
    ...날들({ 시작: '2026-12-05', n: 15, 방문: 150, 핵심: 60, 첫집계날: '2026-12-05', 덧: () => ({ 쪽: 쪽2 }) }),
  ];
  const 공통문맥 = {
    지금ms: 시각('2026-12-22'),
    행동목록: { [쪽1]: ['a'], [쪽2]: ['b'] },
    걸주소: { version: 1, links: [쪽1, 쪽2].map((p) => ({ url: `https://synk.im${p}`, active: true, expiresOn: null })) },
  };
  const A = 판.장풀기(장글({ id: '261204-ACADEMY-old', 반영: '2026-12-04', 상태: '반영됨', 재는값: [`- 측정 경로: ${쪽1}`, '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 화면' }).replace('구현: 반영됨', `구현: 반영됨 — 경로 「${쪽1}」`), '261204-ACADEMY-old.md');
  const C = 판.장풀기(장글({ id: '261205-ACADEMY-other', 반영: '2026-12-05', 상태: '반영됨', 재는값: [`- 측정 경로: ${쪽2}`, '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 화면' }).replace('구현: 반영됨', `구현: 반영됨 — 경로 「${쪽2}」`), '261205-ACADEMY-other.md');

  // GA1 · A1 · CA2: 반영됨 상태에서 적기를 남긴 뒤 만드는중 --다시로 열어도 이탈 줄의 경로 스냅샷을 정상 판독한다
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-react-v2-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const 판폴더 = path.join(dir, '판');
  fs.mkdirSync(판폴더);
  fs.writeFileSync(path.join(판폴더, '261202-ACADEMY-note-b.md'),
    장글({ id: '261202-ACADEMY-note-b', 반영: '2026-12-06', 상태: '반영됨', 재는값: [`- 측정 경로: ${쪽1}`, '- 들어올 길: 캡션', '- 핵심 행동: 완료', '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 화면' })
      .replace('- 2026-12-04 09:00 기획: 기획됨', '- 2026-12-02 09:00 기획: 기획됨')
      .replace('- 유호님:\n', '- 유호님:\n\n## 한 문장\n\n- 한 줄\n\n## 근거\n\n- 근거\n\n## 참고할 최고 사례\n\n- 사례\n')
      .replace('## 완료 조건', '## 하지 않을 것\n\n- 없음\n\n## 완료 조건'));
  판.적기({ 폴더: 판폴더, id: '261202-ACADEMY-note-b', 누가: '기획', 글: '유입 주소 연결 필요', 현재ms: 시각('2026-12-07') });
  판.상태옮기기({ 폴더: 판폴더, id: '261202-ACADEMY-note-b', 새상태: '만드는중', 다시: true, 누가: '구현', 글: '수정', 현재ms: 시각('2026-12-08'), 선점안함: true });
  const B적기뒤 = 판.장불러오기(path.join(판폴더, '261202-ACADEMY-note-b.md'));
  assert.equal(반응.반영기록경로(B적기뒤, B적기뒤.기록.findIndex((e) => e.상태 === '반영됨')), 쪽1);
  const r적기 = 소유본다([A, B적기뒤, C], 일별, 공통문맥);
  인계확인(r적기[A.id], [B적기뒤.id], '2026-12-06');
  assert.equal(r적기[C.id].판정, '확장');
  // GA4 · CA3: 후속 장이 만드는중(비활성)이라 A의 초안이 활성 측정 장 없음을 밝힌다
  assert.deepEqual(r적기[A.id].후속활성, []);
  assert.match(r적기[A.id].초안, /이미 닫혔거나 다른 상태 · 경로로 옮겨 가 이 경로를 재는 활성 장이 없다/);

  // GA2: 옛 콘텐츠 장이 스냅샷 없이 재개돼 본문 측정 경로를 지워도 경로미확정에 잡혀 A의 거짓 확장을 막는다
  const B콘텐츠삭제 = 판.장풀기(
    장글({ id: '261206-ACADEMY-content', 반영: '2026-12-06', 상태: '만드는중', 재는값: ['- 14일 목표: 방문 20회 이상'], 검수행: '콘텐츠', 만들것: '- 콘텐츠' }),
    '261206-ACADEMY-content.md',
  );
  const r콘텐츠 = 소유본다([A, B콘텐츠삭제], 일별, 공통문맥);
  assert.equal(r콘텐츠[A.id].판정, '수동확인필요', '콘텐츠 옛 장의 본문 경로 삭제가 A 거짓 확장을 풀지 못한다');
  assert.match(r콘텐츠[A.id].까닭, /261206-ACADEMY-content/);
  // 반대로 이탈 시 「경로 「없음」」이 스냅샷된 비웹 장은 경로미확정에 들지 않아 A·C를 방해하지 않는다
  const B비웹확정 = 판.장풀기(
    장글({ id: '261206-ACADEMY-nonweb', 반영: '2026-12-06', 상태: '닫음', 재는값: ['- 감'], 검수행: '콘텐츠', 만들것: '- 비웹' })
      .replace('기획: 닫음', '기획: 닫음 — 경로 「없음」'),
    '261206-ACADEMY-nonweb.md',
  );
  assert.deepEqual(반응.경로소유정리([C, B비웹확정]).경로미확정, []);
  assert.equal(소유본다([C, B비웹확정], 일별, 공통문맥)[C.id].판정, '확장');

  // GA3 · A2: 기록경로가 있는데 본문 측정 경로에 끝 슬래시가 빠지거나 삭제돼 본문경로가 null이어도 수동확인필요다
  for (const 재는값 of [
    ['- 측정 경로: /shift/ai-one-task', '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'],
    ['- 14일 목표: 방문 20회 이상, 전환율 20% 이상'],
  ]) {
    const B깨짐 = 판.장풀기(
      장글({ id: '261206-ACADEMY-broken-path', 반영: '2026-12-06', 상태: '만드는중', 재는값, 검수행: '고객 화면', 만들것: '- 화면' })
        .replace('구현: 반영됨', `구현: 반영됨 — 경로 「${쪽1}」`),
      '261206-ACADEMY-broken-path.md',
    );
    const r깨짐 = 소유본다([A, B깨짐], 일별, 공통문맥);
    assert.equal(r깨짐[B깨짐.id].판정, '수동확인필요');
    assert.match(r깨짐[B깨짐.id].까닭, /유효한 측정 경로를 읽지 못했다/);
  }

  // Fable 설계 검토 P1: 꼴 틀린 측정 경로(/korean/idioms)를 가진 옛 반영됨 장이나 이탈 시 「경로 「미확정」」이 찍힌 장이 A를 되살리지 못한다
  for (const B오류 of [
    판.장풀기(장글({ id: '261210-ACADEMY-badfmt', 반영: '2026-12-10', 상태: '반영됨', 재는값: ['- 측정 경로: /korean/idioms', '- 14일 목표: 방문 20회 이상'], 검수행: '콘텐츠', 만들것: '- 화면' }), '261210-ACADEMY-badfmt.md'),
    판.장풀기(장글({ id: '261210-ACADEMY-badfmt', 반영: '2026-12-10', 상태: '만드는중', 재는값: ['- 측정 경로: /korean/idioms', '- 14일 목표: 방문 20회 이상'], 검수행: '콘텐츠', 만들것: '- 화면' }).replace('기획: 만드는중', '기획: 만드는중 — 경로 「미확정」'), '261210-ACADEMY-badfmt.md'),
  ]) {
    const r오류 = 소유본다([A, B오류], 일별, 공통문맥);
    assert.equal(r오류[A.id].판정, '수동확인필요', '꼴 틀린 경로·미확정 장 때문에 A가 확장으로 되살아나지 않는다');
    assert.equal(r오류[B오류.id].판정, '수동확인필요', 'B 자신도 측정전으로 빠지지 않고 수동확인필요로 걸린다');
  }

  // Fable 설계 검토 P2 #1: 「경로 「없음」」으로 반영된 비웹 장 본문에 사후에 측정 경로가 생겨도 A를 인계됨으로 빼지 못한다
  const B사후경로 = 판.장풀기(
    장글({ id: '261210-ALL-nonweb-edit', 반영: '2026-12-10', 상태: '반영됨', 재는값: [`- 측정 경로: ${쪽1}`], 검수행: '내부 도구', 만들것: '- 도구' })
      .replace('구현: 반영됨', '구현: 반영됨 — 경로 「없음」'),
    '261210-ALL-nonweb-edit.md',
  );
  const r사후 = 소유본다([A, B사후경로], 날들({ 시작: '2026-12-04', n: 16, 방문: 140, 핵심: 70, 첫집계날: '2026-12-04' }), 공통문맥);
  assert.equal(r사후[A.id].판정, '확장', '비웹 장의 사후 경로 추가가 A의 소유를 빼앗지 못한다');
  assert.equal(r사후[B사후경로.id].판정, '수동확인필요');
  assert.match(r사후[B사후경로.id].까닭, /측정 경로 없음으로 적혔는데/);

  // Fable 설계 검토 P2 #2: 경로미확정 장에 「경로확정 「/.../」」 또는 「경로확정 「없음」」 적기 줄을 남기면 공식 해제된다
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-react-resolve-'));
  t.after(() => fs.rmSync(dir2, { recursive: true, force: true }));
  const 판2 = path.join(dir2, '판');
  fs.mkdirSync(판2);
  const b2파일 = path.join(판2, '261206-ACADEMY-resolve.md');
  fs.writeFileSync(b2파일, 장글({ id: '261206-ACADEMY-resolve', 반영: '2026-12-06', 상태: '만드는중', 재는값: ['- 감'], 검수행: '콘텐츠', 만들것: '- x' })
    .replace('기획: 만드는중', '기획: 만드는중 — 경로 「미확정」'));
  assert.equal(소유본다([C, 판.장불러오기(b2파일)], 일별, 공통문맥)[C.id].판정, '수동확인필요');
  판.적기({ 폴더: 판2, id: '261206-ACADEMY-resolve', 누가: '총괄', 글: '경로확정 「없음」', 현재ms: 시각('2026-12-21') });
  assert.equal(소유본다([C, 판.장불러오기(b2파일)], 일별, 공통문맥)[C.id].판정, '확장', '경로확정 「없음」 적기로 미확정이 공식 해제된다');

  // v2-r2 GA1 · GA2 · GA3 · GA5 · A1 · A2 회귀 검증:
  // 1) GA3: 「경로확정 「없음」은 보류」처럼 꼬리가 붙은 문장은 확정이 아니다
  const b3파일 = path.join(판2, '261206-ACADEMY-hold.md');
  fs.writeFileSync(b3파일, 장글({ id: '261206-ACADEMY-hold', 반영: '2026-12-06', 상태: '만드는중', 재는값: ['- 감'], 검수행: '콘텐츠', 만들것: '- x' })
    .replace('기획: 만드는중', '기획: 만드는중 — 경로 「미확정」'));
  판.적기({ 폴더: 판2, id: '261206-ACADEMY-hold', 누가: '총괄', 글: '경로확정 「없음」은 보류', 현재ms: 시각('2026-12-21') });
  assert.equal(소유본다([C, 판.장불러오기(b3파일)], 일별, 공통문맥)[C.id].판정, '수동확인필요', '꼬리가 붙은 보류 문구는 미확정을 풀지 못한다');

  // 2) GA2 · A1: 12/06 미확정 반영 뒤 12/10 재반영된 장도 날짜 지정 「경로확정 「2026-12-06 없음」」으로 앞 구간을 해제할 수 있다
  const b4파일 = path.join(판2, '261206-ACADEMY-repub.md');
  fs.writeFileSync(b4파일, 장글({ id: '261206-ACADEMY-repub', 반영: '2026-12-06', 상태: '반영됨', 재는값: [`- 측정 경로: ${쪽1}`, '- 14일 목표: 방문 20회 이상'], 검수행: '콘텐츠', 만들것: '- x' })
    .replace('구현: 반영됨', `구현: 반영됨\n- 2026-12-08 09:00 기획: 만드는중 — 경로 「미확정」\n- 2026-12-10 09:00 구현: 반영됨 — 경로 「${쪽1}」`));
  assert.equal(소유본다([C, 판.장불러오기(b4파일)], 일별, 공통문맥)[C.id].판정, '수동확인필요');
  판.적기({ 폴더: 판2, id: '261206-ACADEMY-repub', 누가: '총괄', 글: '경로확정 「2026-12-06 없음」', 현재ms: 시각('2026-12-21') });
  assert.equal(소유본다([C, 판.장불러오기(b4파일)], 일별, 공통문맥)[C.id].판정, '확장', '날짜 지정 경로확정으로 재반영 앞 구간 미확정이 해제된다');

  // 3) GA5: 부서가 ALL인 옛 콘텐츠 장도 스냅샷 없이 재개돼 본문 경로가 삭제되면 경로미확정으로 A의 거짓 확장을 막는다
  const B전체콘텐츠 = 판.장풀기(
    장글({ id: '261206-ALL-content', 반영: '2026-12-06', 상태: '만드는중', 재는값: ['- 14일 목표: 방문 20회 이상'], 검수행: '콘텐츠', 만들것: '- 콘텐츠' }),
    '261206-ALL-content.md',
  );
  assert.equal(소유본다([A, B전체콘텐츠], 일별, 공통문맥)[A.id].판정, '수동확인필요', '부서 ALL 옛 장의 미기록 이탈도 거짓 확장을 막는다');

  // 4) GA1: 반영 결과에 synk.im/ 주소가 남아 있지만 본문 경로가 없는 옛 콘텐츠 장을 만드는중 --다시로 열면 「미확정」이 스냅샷돼 A가 되살아나지 않는다
  const b5파일 = path.join(판2, '261202-ACADEMY-resurl.md');
  fs.writeFileSync(b5파일, 장글({ id: '261202-ACADEMY-resurl', 반영: '2026-12-06', 상태: '반영됨', 재는값: ['- 14일 목표: 방문 20회 이상'], 검수행: '콘텐츠', 만들것: '- 콘텐츠' })
    .replace('- 2026-12-04 09:00 기획: 기획됨', '- 2026-12-02 09:00 기획: 기획됨')
    .replace('- 유호님:\n', '- 유호님:\n\n## 한 문장\n\n- 한 줄\n\n## 근거\n\n- 근거\n\n## 참고할 최고 사례\n\n- 사례\n')
    .replace('## 완료 조건', '## 하지 않을 것\n\n- 없음\n\n## 완료 조건')
    .replace('구현: 반영됨', '구현: 반영됨 — 결과 「https://synk.im/korean/idioms/」'));
  판.상태옮기기({ 폴더: 판2, id: '261202-ACADEMY-resurl', 새상태: '만드는중', 다시: true, 누가: '구현', 글: '수정', 현재ms: 시각('2026-12-08'), 선점안함: true });
  const B결과URL = 판.장불러오기(b5파일);
  assert.equal(B결과URL.기록.at(-1).덧말.경로, '미확정');
  assert.equal(소유본다([A, B결과URL], 일별, 공통문맥)[A.id].판정, '수동확인필요', '결과에 synk.im/이 남은 옛 콘텐츠 장 이탈이 A 거짓 확장을 막는다');

  // v2-r3 · v2-r4 전수 회귀 검증:
  // 1) 같은 날 2회 미기록 반영에서는 날짜만 적은 확정이 모호해 거부되고, #1 또는 HH:MM으로 지정해야 1차만 해제되고 2차 활성 소유는 보존된다
  const b6파일 = path.join(판2, '261206-ACADEMY-sameday-active.md');
  fs.writeFileSync(b6파일, 장글({ id: '261206-ACADEMY-sameday-active', 반영: '2026-12-06', 상태: '반영됨', 재는값: [`- 측정 경로: ${쪽1}`, '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 화면' })
    .replace('구현: 반영됨', '구현: 반영됨\n- 2026-12-06 09:30 기획: 만드는중\n- 2026-12-06 10:00 구현: 반영됨'));
  판.적기({ 폴더: 판2, id: '261206-ACADEMY-sameday-active', 누가: '총괄', 글: '경로확정 「2026-12-06 없음」', 현재ms: 시각('2026-12-07', '12:00') });
  assert.equal(소유본다([A, 판.장불러오기(b6파일), C], 일별, 공통문맥)[C.id].판정, '수동확인필요', '같은 날 미기록 2건에서 날짜만 적은 확정은 모호해 거부');
  판.적기({ 폴더: 판2, id: '261206-ACADEMY-sameday-active', 누가: '총괄', 글: '경로확정 「2026-12-06 09:00 없음」', 현재ms: 시각('2026-12-07', '12:01') });
  const r같은날활성 = 소유본다([A, 판.장불러오기(b6파일), C], 일별, 공통문맥);
  인계확인(r같은날활성[A.id], ['261206-ACADEMY-sameday-active'], '2026-12-06');
  assert.equal(r같은날활성[C.id].판정, '확장', '시각 지정으로 1차만 해제되고 2차 활성 소유는 보존된다');

  const b7파일 = path.join(판2, '261206-ACADEMY-samemin.md');
  fs.writeFileSync(b7파일, 장글({ id: '261206-ACADEMY-samemin', 반영: '2026-12-06', 상태: '만드는중', 재는값: ['- 감'], 검수행: '콘텐츠', 만들것: '- x' })
    .replace('구현: 반영됨', '구현: 반영됨\n- 2026-12-06 09:00 기획: 만드는중\n- 2026-12-06 09:00 구현: 반영됨'));
  판.적기({ 폴더: 판2, id: '261206-ACADEMY-samemin', 누가: '총괄', 글: '경로확정 「2026-12-06 없음」', 현재ms: 시각('2026-12-07') });
  assert.equal(소유본다([C, 판.장불러오기(b7파일)], 일별, 공통문맥)[C.id].판정, '수동확인필요');
  판.적기({ 폴더: 판2, id: '261206-ACADEMY-samemin', 누가: '총괄', 글: '경로확정 「#1 없음」', 현재ms: 시각('2026-12-07', '12:01') });
  assert.equal(소유본다([C, 판.장불러오기(b7파일)], 일별, 공통문맥)[C.id].판정, '수동확인필요', '#2가 남아 아직 미확정');
  판.적기({ 폴더: 판2, id: '261206-ACADEMY-samemin', 누가: '총괄', 글: '경로확정 「#2 없음」', 현재ms: 시각('2026-12-07', '12:02') });
  assert.equal(소유본다([C, 판.장불러오기(b7파일)], 일별, 공통문맥)[C.id].판정, '확장', '#1 · #2 모두 해제돼 정상 판정');

  // 2) v2-r4 GA1 · A1: 미확정 장에 본문 경로 추가 뒤 #1 확정 가능, 비웹 확정한 옛 장에 본문 경로가 사후 추가돼도 확정이 증발하지 않는다
  const bGA1 = 판.장풀기(
    장글({ id: '261206-ACADEMY-ga1', 반영: '2026-12-06', 상태: '반영됨', 재는값: [`- 측정 경로: ${쪽1}`, '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '콘텐츠', 만들것: '- x' })
      .replace('구현: 반영됨', `구현: 반영됨 — 경로 「미확정」\n- 2026-12-07 09:00 총괄: 적음 — 경로확정 「#1 ${쪽1}」`),
    '261206-ACADEMY-ga1.md',
  );
  const rGA1 = 소유본다([A, bGA1, C], 일별, 공통문맥);
  인계확인(rGA1[A.id], [bGA1.id], '2026-12-06');
  assert.equal(rGA1[bGA1.id].판정, '수정', '본문 경로가 있어도 미확정 줄에 #1 확정이 정상 적용된다');
  assert.equal(rGA1[C.id].판정, '확장');

  const bA1 = 판.장풀기(
    장글({ id: '261206-ALL-a1', 반영: '2026-12-06', 상태: '반영됨', 재는값: [`- 측정 경로: ${쪽1}`], 검수행: '콘텐츠', 만들것: '- x' })
      .replace('구현: 반영됨', '구현: 반영됨 — 결과 「https://synk.im/korean/idioms/」\n- 2026-12-07 09:00 총괄: 적음 — 경로확정 「#1 없음」'),
    '261206-ALL-a1.md',
  );
  const rA1 = 소유본다([A, bA1], 날들({ 시작: '2026-12-04', n: 16, 방문: 140, 핵심: 70, 첫집계날: '2026-12-04' }), 공통문맥);
  assert.equal(rA1[A.id].판정, '확장', '비웹 확정 뒤 사후 본문 경로 추가가 기존 경로확정 「#1 없음」을 무효화하지 않는다');
  assert.equal(rA1[bA1.id].판정, '수동확인필요');

  // 3) v2-r4 GA2 (v2-r5 A3·GA5): 모호해서 거부된 생략형 적기는 나중 #2 이탈 스냅샷이 붙어도 1차에 소급 적용되지 않는다
  const bGA2 = 판.장풀기(
    장글({ id: '261206-ACADEMY-ga2', 반영: '2026-12-06', 상태: '만드는중', 재는값: ['- 감'], 검수행: '콘텐츠', 만들것: '- x' })
      .replace('구현: 반영됨', '구현: 반영됨\n- 2026-12-07 09:00 기획: 만드는중\n- 2026-12-08 09:00 구현: 반영됨\n- 2026-12-09 09:00 총괄: 적음 — 경로확정 「없음」\n- 2026-12-09 10:00 총괄: 적음 — 경로확정 「#2 없음」')
      .replace(/기획: 만드는중\n$/, '기획: 만드는중 — 경로 「없음」\n'),
    '261206-ACADEMY-ga2.md',
  );
  assert.equal(bGA2.기록.at(-1)?.덧말?.경로, '없음', '2차 반영 이탈 줄에 경로 「없음」 스냅샷이 실제로 붙었다');
  assert.equal(소유본다([C, bGA2], 일별, 공통문맥)[C.id].판정, '수동확인필요', '과거 모호 거부 적기가 1차 미확정을 소급 해제하지 못한다');

  // 4) v2-r4 GA5 · GA7 · GA9: 같은 분(09:00) 1차 반영 → 적기 → 이탈 → 2차 미확정 재반영의 인과 순서를 지킨다
  const bSameMinCausal = 판.장풀기(
    장글({ id: '261206-ACADEMY-causal', 반영: '2026-12-06', 상태: '반영됨', 재는값: ['- 감'], 검수행: '콘텐츠', 만들것: '- x' })
      .replace('구현: 반영됨', '구현: 반영됨\n- 2026-12-06 09:00 총괄: 적음 — 경로확정 「없음」\n- 2026-12-06 09:00 기획: 만드는중 — 경로 「없음」\n- 2026-12-06 09:00 구현: 반영됨 — 경로 「미확정」'),
    '261206-ACADEMY-causal.md',
  );
  assert.equal(소유본다([C, bSameMinCausal], 일별, 공통문맥)[C.id].판정, '수동확인필요', '앞 적기가 같은 분 2차 미확정 반영에 번지지 않는다');

  // 5) v2-r4 · v2-r5 A1·A2·GA1~GA4: 외부 URL·접두 도메인 무시, 괄호/백틱/구분자 뒤 synk.im 감지, 문서 등장 순서 보존, /preview-index.html · /lesson초급/ 임의 절단 차단
  for (const 외부주소 of [
    'https://github.com/team/synk.im/pull/42',
    'https://docs.example.org/issues/(synk.im/korean/idioms/)',
    'docs.example.org/issues/(synk.im/korean/idioms/)',
    'https://docs.example.org/(a)(synk.im/korean/idioms/)',
    'https://example.org/a,synk.im/korean/idioms/',
    'URL:https://example.org/a,synk.im/korean/idioms/',
    'URL:https://example.org/a,초급(synk.im/korean/idioms/)',
    '[참고](https://example.org/a,synk.im/korean/idioms/)',
    'search.example.org?q=(synk.im/korean/idioms/)',
    '127.0.0.1:3000/search?q=(synk.im/korean/idioms/)',
    '127.0.0.1?q=(synk.im/korean/idioms/)',
    '[::1]:3000/search?q=(synk.im/korean/idioms/)',
    '[::ffff:127.0.0.1]?q=(synk.im/korean/idioms/)',
    'src/__synk.im/korean/idioms/',
    'help．synk.im/korean/idioms/',
    'synk.im.example.org/release',
    'user@synk.im',
    'https://web.archive.org/web/2026/https://synk.im/korean/idioms/',
  ]) {
    const b외부 = 판.장풀기(
      장글({ id: '261202-ACADEMY-exturl', 반영: '2026-12-06', 상태: '반영됨', 재는값: ['- 감'], 검수행: '콘텐츠', 만들것: '- x' })
        .replace('구현: 반영됨', `구현: 반영됨 — 결과 「${외부주소}」`),
      '261202-ACADEMY-exturl.md',
    );
    assert.equal(소유본다([C, b외부], 일별, 공통문맥)[C.id].판정, '확장', `외부 URL(${외부주소})은 미확정으로 오인하지 않는다`);
  }
  for (const 감싸진싱크 of [
    'https://synk.im/',
    '배포 주소는 synk.im!',
    '배포 완료(synk.im/korean/idioms/)',
    '배포 완료(synk.im/korean/idioms/)에서 확인',
    '웹/앱(synk.im/korean/idioms/)',
    '(신규)https://synk.im/korean/idioms/',
    '[1]/https://synk.im/korean/idioms/',
    '[09:00]/https://synk.im/korean/idioms/',
    '1차:https://synk.im/korean/idioms/',
    'A안:https://synk.im/korean/idioms/',
    '[PR](https://github.com/team/app/pull/42)/https://synk.im/korean/idioms/',
    '배포 (synk.im/korean/idioms/)',
    '`synk.im/korean/idioms/`',
    '"synk.im/korean/idioms/"',
    '**https://synk.im/korean/idioms/**',
    '**배포: https://synk.im/korean/idioms/**',
    '**URL:https://synk.im/korean/idioms/**',
    '__synk.im/korean/idioms/__',
    'URL:https://synk.im/korean/idioms/',
    '--url=synk.im/korean/idioms/',
    '배포:(synk.im/korean/idioms/)',
    'v1.2(synk.im/korean/idioms/)',
    '이전,synk.im/korean/idioms/',
    'https://github.com/team/app/pull/42→https://synk.im/korean/idioms/',
    '[PR](https://github.com/team/app/pull/42)·https://synk.im/korean/idioms/',
    'https://preview.example.org:8443·synk.im/korean/idioms/',
    'https://github.com/team/app/pull/42·synk.im/korean/idioms/',
    'https://github.com/team/app/pull/42,https://synk.im/korean/idioms/',
  ]) {
    const b싱크감지 = 판.장풀기(
      장글({ id: '261206-ACADEMY-wrapurl', 반영: '2026-12-06', 상태: '반영됨', 재는값: ['- 감'], 검수행: '콘텐츠', 만들것: '- x' })
        .replace('구현: 반영됨', `구현: 반영됨 — 결과 「${감싸진싱크}」`),
      '261206-ACADEMY-wrapurl.md',
    );
    assert.equal(소유본다([A, b싱크감지], 일별, 공통문맥)[A.id].판정, '수동확인필요', `비웹 장 결과에 실제 synk.im 주소(${감싸진싱크})가 있으면 미확정으로 보호`);
  }

  // GA2: 스킴 없는 결과 주소가 본문 참고 링크의 https:// 주소보다 먼저 등장하면 결과 주소를 소유 경로로 고른다
  const b등장순서 = 판.장풀기(
    장글({ id: '261206-ACADEMY-order', 반영: '2026-12-06', 상태: '반영됨', 재는값: ['- 들어올 길: 캡션', '- 핵심 행동: 완료', '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 참고 https://synk.im/studio/fit/' })
      .replace('구현: 반영됨', '구현: 반영됨 — 결과 「synk.im/korean/idioms/」'),
    '261206-ACADEMY-order.md',
  );
  const r등장순서 = 소유본다([A, b등장순서], 일별, 공통문맥);
  assert.equal(r등장순서[b등장순서.id].쪽, 쪽1, '스킴 없는 결과 주소가 본문 참고 https:// 링크보다 우선한다');
  인계확인(r등장순서[A.id], [b등장순서.id], '2026-12-06');

  // GA3 · GA4 · v2-r6 GA8 · v2-r7 GA2·GA9 · v2-r8 A2·GA10 · Fable P1: 비정규·와일드카드 synk.im 주소는 임의 절단·본문 참고 링크 폴백 없이 오류·미확정으로 닫는다
  for (const 비정규 of ['https://synk.im/preview-index.html', 'https://synk.im/studio/*', 'https://synk.im/korean/idioms*초급/', 'https://synk.im/lesson초급/', 'synk.im/lesson초급/', 'https://synk.im/studio/초급', 'https://synk.im/korean/idioms·초급/', 'https://synk.im/korean/idioms,초급/', 'https://synk.im/korean/idioms에 반영']) {
    const b비정규 = 판.장풀기(
      장글({ id: '261206-ACADEMY-badpath', 반영: '2026-12-06', 상태: '반영됨', 재는값: ['- 들어올 길: 캡션', '- 핵심 행동: 완료'], 검수행: '고객 화면', 만들것: '- 참고 https://synk.im/studio/fit/' })
        .replace('구현: 반영됨', `구현: 반영됨 — 결과 「${비정규}」`),
      '261206-ACADEMY-badpath.md',
    );
    const r비정규 = 소유본다([A, b비정규], 일별, 공통문맥);
    assert.equal(r비정규[b비정규.id].쪽, null, `${비정규} 는 임의 경로로 잘리거나 본문 참고 링크(/studio/fit/)를 훔치지 않는다`);
    assert.equal(r비정규[b비정규.id].판정, '수동확인필요', `${비정규} 원인 장은 수동확인필요`);
    assert.equal(r비정규[A.id].판정, '수동확인필요', `${비정규} 가 미확정으로 A를 보호한다`);
  }

  // 끝 슬래시 빠진 https://synk.im/korean/idioms 및 /index.html · 끝 _/~~/__ 보존 · 마크다운 강조 구절 · 끝 슬래시 뒤 한국어 조사
  const b슬래시없음 = 판.장풀기(
    장글({ id: '261206-ACADEMY-noslash', 반영: '2026-12-06', 상태: '반영됨', 재는값: ['- 들어올 길: 캡션', '- 핵심 행동: 완료', '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 화면' })
      .replace('구현: 반영됨', '구현: 반영됨 — 결과 「https://synk.im/korean/idioms」'),
    '261206-ACADEMY-noslash.md',
  );
  const r슬래시없음 = 소유본다([A, b슬래시없음], 일별, 공통문맥);
  인계확인(r슬래시없음[A.id], [b슬래시없음.id], '2026-12-06');
  assert.equal(r슬래시없음[b슬래시없음.id].쪽, 쪽1, '끝 슬래시 없는 synk.im/korean/idioms 가 /korean/idioms/ 로 온전 복원된다');
  for (const [글, 기대] of [
    ['https://synk.im/studio/fit/에 반영', '/studio/fit/'],
    ['https://synk.im/studio/fit/에도 적용', '/studio/fit/'],
    ['synk.im/studio/fit/로 열림', '/studio/fit/'],
    ['https://synk.im/korean/idioms/에서 확인', '/korean/idioms/'],
    ['synk.im/korean/idioms/index.html', '/korean/idioms/'],
    ['https://synk.im/korean/idioms_', '/korean/idioms_/'],
    ['https://synk.im/korean/idioms~~', '/korean/idioms~~/'],
    ['https://example.org/my__draft https://synk.im/korean/idioms__', '/korean/idioms__/'],
    ['**배포: https://synk.im/korean/idioms/**', '/korean/idioms/'],
    ['__synk.im/korean/idioms/__', '/korean/idioms/'],
    ['배포 (synk.im/studio/fit/)', '/studio/fit/'],
  ]) {
    const c조사 = 판.장풀기(
      장글({ id: '261206-ACADEMY-josa', 반영: '2026-12-06', 상태: '반영됨', 재는값: ['- 들어올 길: 캡션', '- 핵심 행동: 완료'], 검수행: '고객 화면', 만들것: `- ${글}` }),
      '261206-ACADEMY-josa.md',
    );
    assert.equal(반응.장경로(c조사), 기대, 글);
  }
  // v2-r8 GA5: 결과에 명시적 「--경로 /korean/idioms/」가 있으면 같은 결과 줄의 참고 링크보다 --경로를 우선 채택한다
  const c결과명령 = 판.장풀기(
    장글({ id: '261206-ACADEMY-rescmd', 반영: '2026-12-06', 상태: '반영됨', 재는값: ['- 들어올 길: 캡션', '- 핵심 행동: 완료'], 검수행: '고객 화면', 만들것: '- 화면' })
      .replace('- 결과:', '- 결과: 측정 --경로 /korean/idioms/ · 참고 https://synk.im/studio/fit/'),
    '261206-ACADEMY-rescmd.md',
  );
  assert.equal(반응.장경로(c결과명령), 쪽1, '결과의 명시적 --경로가 같은 줄 참고 링크보다 우선한다');

  const b외부화면 = 판.장풀기(
    장글({ id: '261206-ACADEMY-extscreen', 반영: '2026-12-06', 상태: '반영됨', 재는값: ['- 들어올 길: 캡션', '- 핵심 행동: 완료'], 검수행: '고객 화면', 만들것: '- 화면' })
      .replace('구현: 반영됨', '구현: 반영됨 — 결과 「https://github.com/team/synk.im/pull/42」'),
    '261206-ACADEMY-extscreen.md',
  );
  const r외부화면 = 소유본다([A, b외부화면], 일별, 공통문맥);
  assert.equal(r외부화면[b외부화면.id].쪽, null, '외부 GitHub 주소에서 /pull/ 을 뽑지 않는다');
  assert.equal(r외부화면[b외부화면.id].판정, '수동확인필요', 'A3: 미확정 원인 옛 고객화면 장 자신도 수동확인필요다');
  assert.equal(r외부화면[A.id].판정, '수동확인필요');

  // 6) v2-r4 A2 · v2-r5 A4·GA6 · v2-r6 GA1·GA7·A4 · v2-r7 A1·GA1·GA6: 경로확정 보완(이탈 스냅샷 복사 뒤 포함) · 반영 줄 결과 URL + 불변 경로 스냅샷 일치 · 머리 드리프트 · 본문 --경로 양방향 충돌 검증
  const bA2 = 판.장풀기(
    장글({ id: '261206-ACADEMY-a2', 반영: '2026-12-06', 상태: '반영됨', 재는값: ['- 들어올 길: 캡션', '- 핵심 행동: 완료', '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 화면' })
      .replace('구현: 반영됨', `구현: 반영됨\n- 2026-12-07 09:00 총괄: 적음 — 경로확정 「${쪽1}」`),
    '261206-ACADEMY-a2.md',
  );
  const rA2 = 소유본다([A, bA2], 일별, 공통문맥);
  인계확인(rA2[A.id], [bA2.id], '2026-12-06');
  assert.equal(rA2[bA2.id].판정, '수정', '경로확정으로 보완한 옛 고객화면 장이 본문 없음 오류에 걸리지 않는다');

  // v2-r6 A4 · GA7: 경로확정 뒤 만드는중으로 이탈하며 이탈 줄에 「경로 「/.../」」 스냅샷이 복사돼도 보완됨이 유지되어 본문 없음 불일치가 나지 않는다
  const bGA7Exit = 판.장풀기(
    장글({ id: '261206-ACADEMY-ga7', 반영: '2026-12-06', 상태: '만드는중', 재는값: ['- 들어올 길: 캡션', '- 핵심 행동: 완료', '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 화면' })
      .replace('구현: 반영됨', `구현: 반영됨\n- 2026-12-07 09:00 총괄: 적음 — 경로확정 「${쪽1}」`)
      .replace(/기획: 만드는중\n$/, `기획: 만드는중 — 경로 「${쪽1}」\n`),
    '261206-ACADEMY-ga7.md',
  );
  const rGA7Exit = 소유본다([bGA7Exit], 일별, 공통문맥);
  assert.equal(rGA7Exit[bGA7Exit.id].판정, '수정', '경로확정 뒤 이탈 스냅샷이 붙어도 보완됨이 유지된다');

  const bGA6 = 판.장풀기(
    장글({ id: '261206-ACADEMY-ga6', 반영: '2026-12-06', 상태: '반영됨', 재는값: ['- 들어올 길: 캡션', '- 핵심 행동: 완료', '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 화면' })
      .replace('구현: 반영됨', `구현: 반영됨 — 결과 「https://synk.im${쪽1}」 경로 「${쪽1}」`),
    '261206-ACADEMY-ga6.md',
  );
  const rGA6 = 소유본다([A, bGA6], 일별, 공통문맥);
  인계확인(rGA6[A.id], [bGA6.id], '2026-12-06');
  assert.equal(rGA6[bGA6.id].판정, '수정', '머리 결과가 비고 반영 줄 결과에만 URL이 있어도 불변 경로 스냅샷과 일치하면 통과한다');
  // v2-r6 GA1 · v2-r7 A1·GA1·GA6: 본문 --경로가 반영 경로와 다르거나, 반대로 본문 --경로가 일치해도 머리 결과가 다른/비정규 주소로 바뀌면 모두 불일치를 잡는다
  const bGA1Cmd = 판.장풀기(
    장글({ id: '261206-ACADEMY-ga1cmd', 반영: '2026-12-06', 상태: '반영됨', 재는값: ['- 들어올 길: 캡션', '- 핵심 행동: 완료', '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 확인: node tools/x.js --경로 /studio/fit/' })
      .replace('구현: 반영됨', `구현: 반영됨 — 결과 「https://synk.im${쪽1}」 경로 「${쪽1}」`),
    '261206-ACADEMY-ga1cmd.md',
  );
  assert.equal(소유본다([A, bGA1Cmd], 일별, 공통문맥)[bGA1Cmd.id].판정, '수동확인필요', '본문 --경로가 반영 경로와 다르면 불일치를 잡는다');
  for (const 바뀐머리 of ['https://synk.im/studio/fit/', 'https://synk.im/studio/new.html', 'https://synk.im/']) {
    const bCmdHeadDrift = 판.장풀기(
      장글({ id: '261206-ACADEMY-cmdhead', 반영: '2026-12-06', 상태: '반영됨', 재는값: ['- 들어올 길: 캡션', '- 핵심 행동: 완료', '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: `- 확인: node tools/x.js --경로 ${쪽1}` })
        .replace('- 결과:', `- 결과: ${바뀐머리}`)
        .replace('구현: 반영됨', `구현: 반영됨 — 결과 「https://synk.im${쪽1}」 경로 「${쪽1}」`),
      '261206-ACADEMY-cmdhead.md',
    );
    assert.equal(소유본다([A, bCmdHeadDrift], 일별, 공통문맥)[bCmdHeadDrift.id].판정, '수동확인필요', `본문 --경로가 같아도 머리 결과가 ${바뀐머리}로 바뀌면 불일치를 잡는다`);
  }
  // 반대로 머리 결과가 다른 경로 또는 비정규 주소로 수정되면 반영 줄 결과로 떨어지지 않고 불일치를 잡는다
  for (const 바뀐머리 of ['https://synk.im/studio/fit/', 'https://synk.im/studio/new.html']) {
    const bGA6Drift = 판.장풀기(
      장글({ id: '261206-ACADEMY-ga6d', 반영: '2026-12-06', 상태: '반영됨', 재는값: ['- 들어올 길: 캡션', '- 핵심 행동: 완료', '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 검수행: '고객 화면', 만들것: '- 화면' })
        .replace('- 결과:', `- 결과: ${바뀐머리}`)
        .replace('구현: 반영됨', `구현: 반영됨 — 결과 「https://synk.im${쪽1}」 경로 「${쪽1}」`),
      '261206-ACADEMY-ga6d.md',
    );
    assert.equal(소유본다([A, bGA6Drift], 일별, 공통문맥)[bGA6Drift.id].판정, '수동확인필요', `머리 결과가 ${바뀐머리}로 바뀌면 불일치를 잡는다`);
  }

  // 7) ALL 부서 콘텐츠 옛 장도 결과에 synk.im/ 호스트가 있으면 미확정 + 원인 장 자신도 수동확인필요다
  const B전체URL = 판.장풀기(
    장글({ id: '261206-ALL-resurl', 반영: '2026-12-06', 상태: '반영됨', 재는값: ['- 감'], 검수행: '콘텐츠', 만들것: '- x' })
      .replace('구현: 반영됨', '구현: 반영됨 — 결과 「https://synk.im/korean/idioms/」'),
    '261206-ALL-resurl.md',
  );
  const r전체URL = 소유본다([A, B전체URL], 일별, 공통문맥);
  assert.equal(r전체URL[A.id].판정, '수동확인필요', 'ALL 부서 장의 synk.im 결과도 미확정으로 A를 보호한다');
  assert.equal(r전체URL[B전체URL.id].판정, '수동확인필요', '원인 장 자신도 측정전이 아니라 수동확인필요다');
});

test('A1: 반영됨 기록의 날이 비었거나 달력에 없는 날이면 카드반응판정도 측정전으로 닫힌다', () => {
  for (const 나쁜날 of ['', '2026-02-30', 'not-a-date']) {
    const c = 장({ id: '261204-LAB-bad', 반영: '2026-12-04' });
    c.기록 = c.기록.map((e) => (e.상태 === '반영됨' ? { ...e, 날: 나쁜날 } : e));
    assert.equal(반응.반영날(c), null, 나쁜날);
    const r = 본다(날들({ 시작: '2026-12-01', n: 16, 방문: 100, 핵심: 40 }), {}, c);
    assert.deepEqual([r.판정, r.까닭], ['측정전', '반영된 기록이 없다'], 나쁜날);
  }
});
