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
