import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { 담당표, 보고하기, 글로 } from '../tools/오리진성과보고.mjs';
import { 사업집계, 고객집계, 반복확인, 운영근거, 수신진단 } from '../tools/lib/성과후속.mjs';
import 성과 from '../tools/lib/오리진성과.cjs';
import 행동목록 from '../tools/사이트방문/핵심행동목록.json' with { type: 'json' };

const now = Date.parse('2026-12-15T00:01:00+09:00');
const 표 = 담당표(), 쪽 = '/shift/ai-one-task/';
const 전 = { 시도: 5, 실사용: 4, 고객초: 200, 직원초: 100, 수정초: 60, 복구초: 40, 총비용원: 400 };
const 비교 = { 기존: 전, 새방식: { ...전, 직원초: 60, 총비용원: 420 } };
const 행 = { 쪽, 시작: '2026-11-14', 마감: '2026-12-14', 참여: 5, '7일확인': 4, '7일사용': 3, '30일확인': 2, '30일반복': 1, 비교 };
const 입력 = (...관측) => ({ 판: 1, 자료: '실측', 근거: '승인집계', 관측 });
const 읽기 = (...rows) => 고객집계(입력(...rows), 표, now);
const 전날 = { ...행, 마감: '2026-12-13', '7일사용': 2, '30일확인': null, '30일반복': null, 비교: null };

test('한국 자정 기준 7일 사용과 30일 반복의 분모, 건당 시간과 증가한 비용을 구분한다', () => {
  const [v] = 읽기(행, 전날);
  assert.equal(v.담당, 'ACADEMY');
  assert.deepEqual(v.일주일, { 대상: 5, 확인: 4, 사용: 3, 미응답: 1, 전일차: 1 });
  assert.deepEqual(v.한달, { 대상: 3, 확인: 2, 사용: 1, 미응답: 1, 전일차: null });
  assert.equal(v.건당.절감초, 10);
  assert.equal(v.건당.절감원, -5);
  assert.equal(읽기({ ...행, 비교: { 기존: 전, 새방식: { ...전, 복구초: 80 } } })[0].건당.절감초, -10);
  assert.equal(읽기({ ...행, 비교: { 기존: 전, 새방식: { ...전, 실사용: 0 } } })[0].건당, null);
  assert.equal(읽기({ ...행, '30일확인': 0, '30일반복': 0 })[0].한달.사용, 0);
  const [늦음] = 고객집계(입력(전날, 행), 표, now + 86400000);
  assert.deepEqual([늦음.어제, 늦음.지연일, 늦음.일주일.전일차], [false, 1, 1]);
  assert.equal(읽기({ ...전날, 마감: '2026-11-21' })[0].한달, null);
  assert.equal(읽기({ ...전날, 마감: '2026-12-12' }, 행)[0].일주일.전일차, null);
});

test('시험, 원문, 잘못된 날짜, 누계 역전과 중복, 분모 초과는 승인 실적이 될 수 없다', () => {
  for (const d of [{ 자료: '시험' }, { 근거: null }, { 판: 2 }, { 고객: '비공개' }]) {
    assert.throws(() => 고객집계({ ...입력(행), ...d }, 표, now));
  }
  for (const d of [{ 쪽: '/가짜/' }, { 참여: 0 }, { 참여: -1 }, { 참여: 3.1 }, { 참여: 1e19 }, { '7일확인': 6 },
    { '30일확인': 4 }, { '7일사용': 5 }, { '30일반복': 3 }, { '30일반복': null }, { '7일확인': '4' },
    { 마감: '2026-12-15' }, { 마감: '2026-12-13' }, { 시작: '2026-09-31' }, { 이름: '가짜' },
    { 비교: { ...비교, 기존: { ...전, 시도: 6 } } }, { 비교: { ...비교, 원문: '유출금지' } }]) {
    assert.throws(() => 읽기({ ...행, ...d }), JSON.stringify(d));
  }
  assert.throws(() => 읽기({ ...전날, 마감: '2026-11-20' }));
  assert.throws(() => 읽기(행, 행));
  assert.throws(() => 읽기(행, { ...전날, 참여: 8 }));
  assert.throws(() => 읽기(행, { ...전날, '7일사용': 4 }));
  assert.equal(읽기(행, { ...행, 시작: '2026-11-01' }).length, 2);
});

const 받은때 = '2026-12-14T06:10:00.000Z';
function 자료() {
  const measured = Object.keys(행동목록);
  return { 범위: { measured, 상태: '공개본 확인', 확인때: 받은때, retiredMeasured: [] },
    행동수집범위: { 받은때, measured, 하한: {} },
    행동: { 상태: '됨', 받은때, 화면별: measured.map(쪽 => ({ 쪽, 날마다: [{ 날: '2026-12-14', 핵심행동: null }] })) } };
}
const 카드 = { id: '261101-LIFE-sample', 쪽, 상태: '반영됨', 측정대상: true, 판정: '측정전',
  방문만: { 방문: 300, 일수: 30, 시작: '2026-11-15', 끝: '2026-12-14' }, 반영시각ms: now - 30 * 86400000 };
function 기준(요약 = 자료(), ...결과) {
  return { 날: '2026-12-15', 결과: 결과.length ? 결과 : [카드], 급증: false, 깨진줄: 0, 행동수신: 받은때, 방문수신: 받은때,
    검수: 성과.검수집계([], now), 진단자료: { 요약, 행동목록, 장목록: [카드.id] } };
}
test('실제 집계기를 통과하는 모든 시험은 메모리 안에서 끝나며 30일 방문만으로 0건이 되지 않는다', () => {
  const r = 기준(), 이전 = JSON.stringify(r);
  const 시험 = 수신진단(r.진단자료.요약, 행동목록, now);
  assert.equal(시험.size, Object.keys(행동목록).length);
  for (const 값 of 시험.values()) assert.equal(값, '집계 시험 통과');
  const v = 보고하기(r, now, 표), [x] = v.화면;
  assert.deepEqual([x.방문, x.행동, x.진단.경과일, x.진단.구분, v.후속수], [300, null, 30, '첫 행동 수신 미확인', 0]);
  assert.equal(이전, JSON.stringify(r));
  assert.ok(!JSON.stringify(v).includes(카드.id));
  assert.match(글로(v), /300회/);
  const 관측 = d => 보고하기(기준(자료(), { ...카드, ...d }), now, 표).화면[0].진단.구분;
  assert.equal(관측({ 방문만: null }), '방문 자료 미확인');
  assert.equal(관측({ 방문만: { 방문: 0 } }), '확정 방문 없음');
  assert.equal(관측({ 판정: '관찰중', 측정일수: 2, 총방문: 1, 총핵심행동: 0 }), '관찰 기간 행동 0건');
  const topik = { ...카드, 쪽: '/korean/topik-mock/' };
  const 둘 = 보고하기(기준(자료(), topik, { ...topik, id: 'b' }), now, 표);
  assert.deepEqual([둘.화면.length, 둘.화면[0].행동, 둘.후속수], [1, null, 0]);
  assert.match(둘.우선, /실전 결과를 처음 연 횟수는 한 번/);
  assert.equal(둘.화면[0].행동의미, '실전 결과를 처음 연 횟수');
});

test('범위, 화면 수신, 이름 변경, 오래된 수신은 고객 이탈로 해석하지 않는다', () => {
  const f = (변경, 목록 = 행동목록) => { const s = 자료(); 변경(s); return 수신진단(s, 목록, now).get(쪽); };
  assert.equal(f(s => { s.범위.measured = []; }), '집계 범위 누락');
  assert.equal(f(s => { s.행동수집범위.measured = []; }), '집계 범위 누락');
  assert.equal(f(s => { s.범위.상태 = '동봉 목록 사용'; }), '공개 범위 재확인');
  assert.equal(f(s => { s.행동.화면별 = []; }), '집계 행 확인');
  assert.equal(f(s => { s.행동.화면별.push({ 쪽 }); }), '집계 행 확인');
  assert.equal(f(s => { s.행동.받은때 = '2026-12-11'; }), '수신 확인');
  assert.equal(f(() => {}, { [쪽]: ['wrong_name'] }), '집계 시험 실패');
  const r = 기준();
  r.행동수신 = null;
  assert.equal(보고하기(r, now, 표).우선, '행동 자료 수신 확인');
});

// 장 261218-ALL-world-actions-counted: 공개할 측정 목록 파일을 그대로 범위로 준다. 그 파일에서 /world/를 빼면(고친 줄을 되돌리면) 첫 판정이 깨진다.
test('SYNK LEVEL(/world/)은 공개할 측정 목록으로 돌린 수신 진단에서 범위 누락이 아니고, 행동 이름마다 /world/의 행동으로 한 번씩 세어진다', () => {
  const 월드 = '/world/';
  const 공개 = JSON.parse(fs.readFileSync(new URL('../experiences/synk-home-v2/public/site-visit-scope.json', import.meta.url), 'utf8'));
  const 진단 = (목록, 이름표 = 행동목록) => {
    const s = 자료(), 승인 = Object.keys(행동목록).filter(p => 목록.measured.includes(p));
    s.범위 = { ...s.범위, measured: 목록.measured, retiredMeasured: 목록.retiredMeasured };
    s.행동수집범위 = { ...s.행동수집범위, measured: 승인 };
    s.행동.화면별 = 승인.map(쪽 => ({ 쪽, 날마다: [{ 날: '2026-12-14', 핵심행동: null }] }));
    return 수신진단(s, 이름표, now).get(월드);
  };
  assert.ok(행동목록[월드].length >= 6);
  assert.equal(진단(공개), '집계 시험 통과');
  assert.equal(진단({ ...공개, measured: 공개.measured.filter(p => p !== 월드) }), '집계 범위 누락');
  // 목록에 없는 이름이 섞이면 실제 집계기가 버리므로 통과하지 않는다
  assert.equal(진단(공개, { ...행동목록, [월드]: [...행동목록[월드], 'world_unlisted'] }), '집계 시험 실패');
});

function 임시(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-aggregate-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test('운영근거는 Windows 공용 사본에만 두 정리 대기 위치를 연결한다', t => {
  const dir = 임시(t);
  for (const 폴더 of ['main', 'other']) fs.mkdirSync(path.join(dir, 폴더, '.tmp'), { recursive: true });
  for (const id of ['a', 'b']) {
    const 이름 = 'origin-' + id, 위치 = path.join(dir, id, '20261215', '검수', 이름 + '__1');
    fs.mkdirSync(위치, { recursive: true });
    fs.writeFileSync(path.join(위치, '묶음.json'), JSON.stringify({ 이름, 만든때: new Date(now).toISOString(), 도구: 'tools/검수묶음.mjs' }));
    fs.writeFileSync(path.join(위치, '지적표.json'), JSON.stringify({ 이름, 지적: [] }));
  }
  // 시험 프로세스의 공용 설정은 건드리지 않는다. 자식만 가상의 운영 위치를 가리킨다.
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const script = `
    import path from 'node:path';
    import 정리 from './tools/tmp자동정리.js';
    import { 운영근거 } from './tools/lib/성과후속.mjs';
    const dir = process.argv[1];
    Object.assign(정리.기본, { 임시: path.join(dir, 'main', '.tmp'), 대기: path.join(dir, 'a'), 먼대기: path.join(dir, 'b') });
    const 읽기 = 이름 => 운영근거(path.join(dir, 이름), [], ['a','b'], '2026-12-02', ${now}).반복.보관묶음;
    console.log(JSON.stringify([읽기('main'), 읽기('other'), 읽기('MAIN')]));
  `;
  const r = execFileSync(process.execPath, ['--input-type=module', '-e', script, dir], {
    cwd: new URL('../', import.meta.url), encoding: 'utf8', env, windowsHide: true });
  assert.deepEqual(JSON.parse(r), process.platform === 'win32' ? [2, 0, 2] : [0, 0, 0]);
});

test('자동 정리된 검수를 원래 작업과 시각으로 합치고, 이동 중 사본과 번호가 붙은 중복은 한 번만 센다', t => {
  const dir = 임시(t);
  const 원본 = path.join(dir, '검수'), 대기 = ['C', 'D'].map(v => path.join(dir, v));
  const 창고 = (n, 날 = '20261215') => path.join(대기[n], 날, '검수');
  const 넣기 = (root, 이름, 만든때, 꼬리 = '', 문제 = '심볼릭 링크') => {
    const 위치 = path.join(root, 이름 + 꼬리);
    fs.mkdirSync(위치, { recursive: true });
    fs.writeFileSync(path.join(위치, '묶음.json'), JSON.stringify({ 이름, 만든때, 도구: 'tools/검수묶음.mjs' }));
    const 지적 = [{ 처리: '반영', 등급: 'P2', 문제 }];
    fs.writeFileSync(path.join(위치, '지적표.json'), JSON.stringify({ 이름, 지적 }));
  };
  const 이력 = new Map(), 시작 = '2026-12-02', 처음 = '2026-12-02T00:00:00+09:00';
  const 읽기 = () => 반복확인(원본, ['a', 'b', 'c'], 시작, now, 이력, 대기);
  넣기(원본, 'origin-a-x', new Date(now - 1000).toISOString());
  넣기(창고(0), 'origin-a-x', 처음, '', '자정');
  넣기(창고(1), 'origin-b-x', 처음, '__1__2');
  넣기(창고(0, '20261214'), 'origin-b-x', 처음);
  넣기(창고(0), 'origin-b-old', '2026-12-01T23:59:59+09:00');
  넣기(창고(1), 'origin-b-future', '2026-12-15T00:01:01+09:00');
  넣기(창고(0, '20261216'), 'origin-c-later', 처음);
  넣기(창고(0), 'origin-c-copy', 처음, '.옮기는중');
  넣기(창고(1), 'origin-unknown-x', 처음);
  const r = 읽기();
  assert.deepEqual([r.상태, r.읽은묶음, r.보관묶음, r.중복, r.작업수], ['정상', 2, 1, 2, 2]);
  assert.deepEqual(r.첫시험.map(x => [x.유형, x.작업수]), [['파일 경로', 2]]);
  assert.equal(이력.get('b').최초, Date.parse(처음));
  assert.equal(이력.get('a').최초, now - 1000);
  assert.equal(이력.get('a').유형.has('날짜와 시각'), false);
  assert.equal(반복확인(원본, ['a', 'b'], 시작, now).읽은묶음, 1);
  fs.renameSync(원본, path.join(dir, '바깥'));
  assert.equal(읽기().보관묶음, 2);
  fs.symlinkSync(path.join(dir, '바깥'), path.join(창고(0), 'origin-c-link'), 'junction');
  fs.symlinkSync(path.join(dir, '바깥'), path.join(대기[1], '20261213'), 'junction');
  넣기(창고(1), 'origin-c-invalid', 처음, '__oops');
  const 제외 = 읽기();
  assert.equal(제외.상태, '일부 제외');
  assert.equal(제외.작업수, 2);
  assert.ok(제외.제외 >= 2 && 제외.보관오류 > 0);
  assert.doesNotMatch(JSON.stringify(제외), /origin-[abc]|심볼릭 링크/);
});

test('새 검수 기록에서는 고쳐서 풀린 흠만 세고, 소문자로 적힌 이름도 그 장으로 본다', t => {
  const 뿌리 = 임시(t), ids = ['261211-LIFE-a', '261211-LIFE-b', '261211-LIFE-c'];
  for (const [id, 상태] of [[ids[0], '고침'], [ids[1], '고침'], [ids[2], '넘김']]) {
    const 이름 = `origin-${id}-x`.toLowerCase(), 위치 = path.join(뿌리, '깨보기', 이름);
    fs.mkdirSync(위치, { recursive: true });
    fs.writeFileSync(path.join(위치, '기록.json'), JSON.stringify({ 이름, 만든때: 받은때, 지적: [{ 제목: '파일을 심볼릭 링크로 열면 대상이 다르다', 상태 }] }));
  }
  const 결과 = 반복확인(path.join(뿌리, '검수'), ids, '2026-12-02', now);
  assert.equal(결과.읽은묶음, 3);
  assert.deepEqual(결과.첫시험.map(x => [x.유형, x.작업수]), [['파일 경로', 2]]);
});

test('한 작업 여러 차례 검수는 한 번, 실제 반영과 다른 작업만 유형별로 묶는다', async t => {
  const { 검수자지적넣기, 처리하기 } = await import('../tools/검수묶음.mjs');
  const dir = 임시(t), ids = ['261211-LIFE-a','261211-LIFE-b','261211-LIFE-a-etc'];
  const 추가 = (id, 끝, 처리, 시각 = 받은때) => {
    const 이름 = 'origin-' + id + '-' + 끝, 위치 = path.join(dir, 이름);
    fs.mkdirSync(위치);
    fs.writeFileSync(path.join(위치, '묶음.json'), JSON.stringify({ 이름, 도구: 'tools/검수묶음.mjs', 만든때: 시각 }));
    const i = { 처리, 문제: '노출금지. 파일을 심볼릭 링크로 열면 대상이 다르다. 누락을 방지한다.', 등급: 'P2' };
    const 결과표 = { 이름, 지적: [] }, 지적 = { grade: i.등급, location: 'a:1', quote: 'a', problem: i.문제, fix: '확인' };
    검수자지적넣기(결과표, 'Claude', 'A', [지적]);
    검수자지적넣기(결과표, '아르곤', 'A', [지적]);
    const 값 = 처리 === '반영' ? '반영' : '재현안됨:다른 조건';
    처리하기(결과표, ['CA1=' + 값, 'A1=' + 값]);
    fs.writeFileSync(path.join(위치, '지적표.json'), JSON.stringify(결과표));
  };
  const 계산 = () => 반복확인(dir, ids, '2026-12-02', now);
  추가(ids[0], 'a', '반영'); 추가(ids[0], 'b2', '반영');
  추가(ids[1], 'a', '재현 안 됨'); 추가(ids[1], 'b', '반영', '2026-11-30'); 추가(ids[1], 'c', '반영', '2026-12-30');
  추가('261211-LIFE-unknown', 'a', '반영');
  assert.deepEqual(계산().첫시험, []);
  추가(ids[2], 'a', '반영');
  fs.writeFileSync(path.join(dir, 'origin-' + ids[1] + '-notes.md'), '메모');
  const 결과 = 계산();
  assert.equal(결과.제외, 0);
  assert.deepEqual(결과.첫시험.map(x => [x.유형, x.작업수]), [['파일 경로', 2]]);
  assert.doesNotMatch(JSON.stringify(결과), /노출금지|261211/);
  fs.mkdirSync(path.join(dir, 'origin-' + ids[0] + '-broken'));
  assert.equal(계산().제외, 1);
  // 장을 만든 날짜가 오래됐어도 이번 주 재검수는 읽는다. 기간 밖 묶음은 읽기 한도를 차지하지 않는다.
  for (let n = 0; n < 161; n++) 추가(ids[1], 'old-' + n, '반영', '2026-10-01');
  const 다시 = 계산();
  assert.equal(다시.제외, 1);
  assert.deepEqual(다시.첫시험, 결과.첫시험);
  // 기간 안 161개 중 맨 처음 묶음에만 두 번째 작업의 지적을 둔다.
  const 별도 = path.join(dir, '최근');
  fs.mkdirSync(별도);
  for (let n = 0; n <= 160; n++) {
    const 이름 = 'origin-' + ids[n ? 0 : 1] + '-sample-' + n;
    const 위치 = path.join(별도, 이름);
    fs.mkdirSync(위치);
    fs.writeFileSync(path.join(위치, '묶음.json'), JSON.stringify({ 이름, 도구: 'tools/검수묶음.mjs',
      만든때: new Date(Date.parse(받은때) + n * 1000).toISOString() }));
    fs.writeFileSync(path.join(위치, '지적표.json'), JSON.stringify({ 이름, 지적: [{ 처리: '반영', 문제: '심볼릭 링크', 등급: 'P2' }] }));
  }
  const 최근 = 반복확인(별도, ids, '2026-12-02', now);
  assert.deepEqual([최근.읽은묶음, 최근.제외, 최근.작업수, 최근.첫시험], [160, 1, 1, []]);
  const 대기 = path.join(dir, '대기'), 보관 = path.join(대기, '20261214', '검수');
  fs.mkdirSync(보관, { recursive: true });
  const 마지막 = 'origin-' + ids[0] + '-sample-160';
  fs.renameSync(path.join(별도, 마지막), path.join(보관, 마지막));
  const 합침 = 반복확인(별도, ids, '2026-12-02', now, null, [대기]);
  assert.deepEqual([합침.읽은묶음, 합침.제외, 합침.보관묶음, 합침.첫시험], [160, 1, 1, []]);
});

test('임시 판을 실제로 읽은 진단과 매일 동기화가 같고 별도 자료에는 운영 집계가 없다', async t => {
  const { default: 반응 } = await import('../tools/오리진반응판정.js');
  const { default: 동기화 } = await import('../tools/오리진매일동기화.js');
  const { 운영뿌리 } = await import('../tools/오리진성과보고.mjs');
  const dir = 임시(t), p = name => path.join(dir, name);
  for (const k of ['판', '원천', '수집함']) fs.mkdirSync(p(k));
  fs.writeFileSync(p('판/261101-ACADEMY-sample.md'), [
    '# 시험', '', '- 상태: 반영됨', '- 부서: ACADEMY', '- 크기: 작음', '- 차례: 1', '- 만든날: 2026-11-01',
    '- 결과:', '- 검수:', '- 유호님:', '', '## 만들 것', '', '- 화면', '', '## 완료 조건', '',
    '검수 행: 고객 화면', '', '## 재는 값', '', '- 측정 경로: ' + 쪽, '', '## 기록', '',
    '- 2026-11-01 09:00 기획: 기획됨', '- 2026-11-02 09:00 구현: 반영됨',
  ].join('\n'));
  const 요약 = { ...자료(), 판: 1, 만든때: 받은때, 방문: { 상태: '됨', 받은때 } };
  요약.행동.화면별.find(x => x.쪽 === 쪽).날마다.unshift({ 날: '2026-12-13', 방문: 9, 핵심행동: null });
  fs.writeFileSync(p('요약.json'), JSON.stringify(요약));
  fs.writeFileSync(p('하루.jsonl'), '');
  fs.writeFileSync(p('장소.json'), '{"version":1,"links":[]}');
  const o = { 판: p('판'), 요약: p('요약.json'), 하루: p('하루.jsonl'), 급증: p('없음.json'), 걸주소: p('장소.json'),
    장부: p('장부.jsonl'), 현재ms: now, 장부미갱신: true };
  const 직접 = 보고하기(반응.판정하기({ ...o, 성과: true, 보고근거: true }), now, 표);
  assert.equal(직접.화면[0].진단.집계, '집계 시험 통과');
  const v = await 동기화.동기화하기({ ...o, 상태: p('상태.json'), 원천: p('원천'), 수집함: p('수집함') });
  assert.equal(v.반응.상태, '정상', v.반응.오류);
  const 보고 = v.반응.성과;
  assert.deepEqual(보고.화면, 직접.화면);
  assert.deepEqual([보고.집계상태, 보고.반복.상태], ['별도 실행', '별도 실행']);
  assert.doesNotMatch(fs.readFileSync(p('상태.json'), 'utf8'), /진단자료|261101-ACADEMY-sample/);
  assert.equal(fs.existsSync(p('장부.jsonl')), false);
  for (const k of ['SYNK_ORIGIN_SHARED_ROOT', 'SYNK_ORIGIN_BOARD_DIR', 'SYNK_SITE_VISITS_LEDGER',
    'SYNK_SITE_VISITS_SUMMARY', 'SYNK_REVIEW_DIR', 'SYNK_ORIGIN_INBOX_DIR']) {
    const 옛 = process.env[k];
    try { process.env[k] = dir; assert.equal(운영뿌리(), null); }
    finally { if (옛 === undefined) delete process.env[k]; else process.env[k] = 옛; }
  }
});


test('임시 운영 집계에서 관측일과 판단을 함께 읽고 시험 입력과 오염된 파일은 격리한다', t => {
  const root = 임시(t), dir = path.join(root, '.tmp', '오리진', '승인성과');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, '실측.json');
  const 실행 = () => 보고하기(기준(), now, 표, root);
  assert.equal(실행().집계상태, '승인 집계 없음');
  fs.writeFileSync(file, JSON.stringify(입력(전날, 행)));
  const 실적 = 실행();
  assert.equal(실적.점검.length, 0);
  assert.equal(실적.실적.filter(x => x.장기성과 !== '미확인').length, 1);
  assert.match(실적.요점[0], /30일 반복 1\/2명/);
  assert.match(실적.요점[1], /10초 절감.*5원 증가/);
  assert.match(실적.요점[2], /오늘 먼저.*비용 증가/);
  const 늦게 = 일 => 보고하기({ ...기준(), 결과: [], 방문수신: new Date(now + 일 * 86400000).toISOString(),
    행동수신: new Date(now + 일 * 86400000).toISOString() }, now + 일 * 86400000, 표, root);
  assert.match(늦게(1).우선, /12-14 마감.*비용 증가/);
  assert.doesNotMatch(늦게(2).우선, /비용 증가/);
  assert.equal(운영근거(null, 표, [], '2026-12-02', now).관측.length, 0);
  for (const 자료 of ['{', JSON.stringify({ ...입력(행), 자료: '시험' }), JSON.stringify(입력({ ...행, 고객: '숨길정보' }))]) {
    fs.writeFileSync(file, 자료);
    const v = 실행();
    assert.equal(v.집계상태, '승인 집계 점검');
    assert.ok(v.실적.every(x => x.장기성과 === '미확인'));
    assert.equal(v.화면[0].방문, 300);
    assert.doesNotMatch(JSON.stringify(v), /숨길정보/);
  }
});

test('첫 행동이 오늘 집계됐으면 수신 누락 경고를 내지 않는다', () => {
  const v = 보고하기(기준(자료(), { ...카드, 시작일: '2026-12-15', 측정일수: 0 }), now, 표);
  assert.equal(v.화면[0].진단.구분, '확정일 대기');
  assert.doesNotMatch(v.우선, /기록이 없어/);
});


test('실사용이 완전히 사라지면 시간 절감은 보류하고 경로별로 감소와 과제 수를 남긴다', t => {
  const root = 임시(t), dir = path.join(root, '.tmp', '오리진', '승인성과');
  fs.mkdirSync(dir, { recursive: true });
  const 감소 = { ...행, 비교: { 기존: 전, 새방식: { ...전, 실사용: 0 } } };
  const 파일 = path.join(dir, '실측.json');
  fs.writeFileSync(파일, JSON.stringify(입력(감소, { ...감소, 쪽: '/solio/shortform/' })));
  const v = 보고하기(기준(), now, 표, root);
  assert.match(v.우선, /실사용 감소/);
  assert.match(v.요점[1], /4건에서 0건.*건당 비교 보류/);
  assert.equal(글로(v).match(/건당 비교 보류/g).length, 2);
  assert.match(글로(v), /PRODUCTS .*shortform.*4건에서 0건/);
  assert.match(글로(v), /ACADEMY .*ai-one-task.*4건에서 0건/);
  fs.writeFileSync(파일, JSON.stringify(입력(전날)));
  const 만기 = 보고하기(기준(), now, 표, root);
  assert.match(만기.우선, /30일 승인 집계 확인.*2026-12-14/);
  assert.doesNotMatch(만기.요점[0], /30일 반복 0/);
  const r = 기준();
  r.진단자료.행동목록 = {};
  assert.equal(보고하기(r, now, 표).화면[0].진단.구분, '행동 이름 확인');
  r.결과 = [{ ...카드, 측정대상: false }];
  assert.equal(보고하기(r, now, 표).화면[0].진단, null);
  const 응답 = 확인수 => ({ ...전날, 시작: '2026-12-07', 마감: '2026-12-14', '7일확인': 확인수, '7일사용': 0 });
  fs.writeFileSync(파일, JSON.stringify(입력(응답(0))));
  const 무응답 = 보고하기(기준(), now, 표, root);
  assert.match(무응답.요점[0], /응답 없음.*30일 대상 미확인/);
  assert.match(무응답.우선, /7일 승인 집계 확인/);
  fs.writeFileSync(파일, JSON.stringify(입력(응답(5))));
  assert.match(보고하기(기준(), now, 표, root).요점[0], /사용 0\/5명.*30일 대상 없음/);
  fs.writeFileSync(파일, JSON.stringify(입력({ ...응답(0), 시작: '2026-12-05' })));
  const 이전 = 보고하기(기준(), now, 표, root);
  assert.match(이전.우선, /송신과 수신/);
  assert.match(이전.요점[0], /집계 확인 필요/);
});

test('세 공개 화면이 보내는 모의 기록을 네트워크 없이 실제 수신기로 읽는다', async t => {
  const { 행동모듈 } = await import('../tools/사이트방문/공개사본.mjs');
  const { default: 셈 } = await import('../tools/사이트방문/방문셈.js');
  const 요청 = [], 자료주소 = code => 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
  const 가상환경 = 자료주소("export const FORM={action:'https://example.invalid/test',record:'test'}; export const counting=()=>true; export const pageOf=url=>new URL(url).pathname;");
  for (const k of ['document', 'window', 'location']) {
    const 이전 = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { configurable: true, value: {} });
    t.after(() => { if (이전) Object.defineProperty(globalThis, k, 이전); else delete globalThis[k]; });
  }
  t.mock.method(globalThis, 'fetch', async (url, 옵션) => {
    요청.push({ url, 기록: 옵션.body.get('test'), 타임스탬프: 받은때 });
  });
  const 대상 = ['/studio/fit/', '/study-abroad/check/', '/korean/topik-mock/'];
  for (const p of 대상) {
    globalThis.location.href = 'https://example.invalid' + p;
    const 가상 = 행동모듈(p).replace(/"\/assets\/v10\/visit-count\.js[^"]*"/, JSON.stringify(가상환경));
    const 송신기 = await import(자료주소(가상));
    await 송신기.sendCoreAction();
  }
  assert.equal(요청.length, 대상.length);
  assert.ok(요청.every(x => x.url === 'https://example.invalid/test'));
  const 판독 = 셈.방문줄들(요청, 540, { 세는쪽: 대상 });
  assert.deepEqual(판독.행동줄들.map(r => [r.쪽, r.행동]), 대상.map(p => [p, 행동목록[p][0]]));
});

const 사업입력 = (...관측) => ({ 판: 1, 자료: '사업성과', 근거: '승인집계', 관측 });
const 집단 = { 시작: '2026-11-14', 마감: '2026-12-14' };
const 엔터 = { ...집단, 쪽: '/entertainment/contents/', 대상: 6, 응답: 5, 좋았음: 4, 행동: '다음편', 실행: 3, 둘다: 2 };
const 광고 = { ...집단, 쪽: '/studio/fit/', 문의: 12, 유효: 8, 첫주문: 5, 취소: 2, 재의뢰: 1 };
const 직접 = { ...집단, 쪽, 참여: 10, 확인: 9, 직접완료: 6, '7일확인': 5, '7일사용': 3, '30일확인': 2, '30일반복': 1 };
const 사업 = (...rows) => 사업집계(사업입력(...rows), 표, now);

test('같은 사람이 즐기고 다음 편을 봤는지 확인하고 문의에서 취소를 뺀 유료 고객을 센다', () => {
  const [a, b, c] = 사업(엔터, 광고, 직접);
  assert.deepEqual([a.종류, a.둘다, a.미응답], ['ENTER', 2, 1]);
  assert.deepEqual([b.종류, b.부적합, b.유지, b.재의뢰], ['PULSE', 4, 3, 1]);
  assert.deepEqual([c.종류, c.미응답, c.일주일.대상, c.한달.대상, c.한달.미응답], ['SHIFT', 1, 6, 3, 1]);
  assert.equal(사업({ ...엔터, 쪽: '/entertainment/artist/', 행동: '다시찾음' })[0].담당, 'STUDIOS');
  assert.equal(사업({ ...광고, 첫주문: null, 취소: null, 재의뢰: null })[0].유지, null);
  assert.equal(사업({ ...광고, 첫주문: 0, 취소: 0, 재의뢰: 0 })[0].유지, 0);
});
test('중복, 자유 입력, 불가능한 합계, 잘못된 담당과 너무 이른 후속 확인은 거절한다', () => {
  assert.throws(() => 사업(광고, { ...광고, 마감: '2026-12-13' }));
  for (const row of [
    { ...엔터, 둘다: 1 }, { ...엔터, 실행: 6 }, { ...엔터, 응답: 7 }, { ...엔터, 행동: '다시찾음' },
    { ...엔터, 이름: '기록하지 않음' }, { ...엔터, 마감: '2026-12-15' }, { ...엔터, 쪽: '/not-real/' },
    { ...광고, 취소: 6 }, { ...광고, 재의뢰: 4 }, { ...광고, 취소: null }, { ...광고, 문의: 1 },
    { ...광고, 첫주문: 10 }, { ...광고, 유효: '1' }, { ...광고, 쪽 }, { ...직접, 직접완료: 10 },
    { ...직접, '7일확인': 7 }, { ...직접, '30일확인': 4 }, { ...직접, 마감: '2026-12-13' },
    { ...직접, '7일사용': null }, { ...직접, 시작: '2026-12-10' }
  ]) assert.throws(() => 사업(row));
});
test('운영 보고와 연결하고 미확인, 실제 0명, 기한과 오염된 자료를 구별한다', t => {
  const root = 임시(t), dir = path.join(root, '.tmp', '오리진', '승인성과');
  fs.mkdirSync(dir, { recursive: true });
  const 실행 = () => 보고하기(기준(), now, 표, root);
  const 넣기 = x => fs.writeFileSync(path.join(dir, '사업성과.json'), JSON.stringify(x));
  assert.equal(실행().사업.상태, '승인 자료 없음');
  const 미정 = { ...직접, '7일확인': null, '7일사용': null, '30일확인': null, '30일반복': null };
  const [대기] = 사업({ ...미정, 시작: '2026-12-08' });
  assert.equal(대기.예정, '2026-12-15');
  assert.equal(대기.확인필요, false);
  넣기(사업입력(엔터, { ...광고, 재의뢰: null }, 미정));
  const v = 실행(), 글 = 글로(v);
  assert.ok(v.사업.집단.at(-1).확인필요);
  assert.match(글, /다음 편 시청 3명, 두 가지 모두 2명/);
  assert.match(글, /취소 제외 3명, 재의뢰 미확인/);
  assert.match(글, /자기 업무를 혼자 완료 6명, 7일 재사용 미확인/);
  넣기(사업입력(직접, { ...미정, 시작: '2026-12-06', '7일확인': 0, '7일사용': 0 }));
  const 두집단 = 실행();
  assert.equal(두집단.사업.집단[0].확인필요, false);
  assert.match(글로(두집단), /7일 재사용 미확인 \(미응답 6명\)/);
  assert.equal(글로(두집단).match(/30일 반복 1명/g).length, 1);
  넣기(사업입력({ ...광고, 재의뢰: 0 }));
  assert.match(글로(실행()), /재의뢰 0명/);
  넣기({ ...사업입력(직접), 근거: '가공시험자료' });
  assert.equal(실행().사업.상태, '사업 집계 점검');
  assert.doesNotMatch(JSON.stringify(실행()), /가공시험자료/);
  assert.equal(실행().집계상태, '승인 집계 없음');
});
