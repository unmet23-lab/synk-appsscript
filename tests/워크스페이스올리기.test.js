'use strict';
/* 수집 자료를 워크스페이스 칸으로(12-01). 실제 서버 · 보관함은 쓰지 않는다 — 임시 보관함과 가짜 연결로 본다. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 올 = require('../tools/수집/워크스페이스올리기.js');

function 보관함(t) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ws-collect-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 회차 = (날, fit, 후보) => {
    fs.mkdirSync(path.join(뿌리, 날), { recursive: true });
    fs.writeFileSync(path.join(뿌리, 날, '합침.json'), JSON.stringify({ hot: [], fit, extra: [] }));
    fs.writeFileSync(path.join(뿌리, 날, '후보.json'), JSON.stringify({ 후보 }));
  };
  return { 뿌리, 회차 };
}
const 후보 = (id, 덧 = {}) => ({ id, 곳: 'GitHub', 이름: id.slice(3), 주소: `https://github.com/${id.slice(3)}`, 별: 1200, 오름주: 300, 언어: 'Python', 라이선스: 'MIT', 올린날: '2026-11-29', 만든날: '2026-10-01', ...덧 });
const 의견 = (누가, 덧 = {}) => ({ 누가, where: '검수 도구', how: '묶음 검수에 붙인다', gain: '반복이 준다', effort: '하', risks: ['한 사람이 관리'], license: 'MIT, 상업 이용 가능',
  evidence: { url: 'https://github.com/a/one', quote: 'pip install one', 확인: true }, ...덧 });

test('지난 30일 회차를 새것부터 모아 한 판으로 짓고, 같은 것은 새 회차 것을 쓴다', (t) => {
  const b = 보관함(t);
  b.회차('2026-11-30', [{ id: 'gh:a/one', 의견: [의견('carbon'), 의견('sol')] }], [후보('gh:a/one')]);
  b.회차('2026-11-27', [{ id: 'gh:a/one', 의견: [의견('sol', { where: '옛 자리' })] }, { id: 'gh:a/two', 의견: [의견('sol', { evidence: { url: '', quote: '', 확인: null } })] }], [후보('gh:a/one'), 후보('gh:a/two', { 올린날: '2026-06-01' })]);
  b.회차('2026-10-01', [{ id: 'gh:a/old', 의견: [의견('sol')] }], [후보('gh:a/old')]);
  fs.writeFileSync(path.join(b.뿌리, '본것.json'), JSON.stringify({ 'gh:a/one': { 처음: '2026-11-20' } }));
  const { rows, 회차들 } = 올.오픈소스판(b.뿌리, { 오늘: '2026-12-01' });
  assert.deepEqual(회차들, ['2026-11-30', '2026-11-27']);
  assert.deepEqual(rows.map((r) => [r.id, r.collectedAt, r.firstSeenAt]), [['gh:a/one', '2026-11-30', '2026-11-20'], ['gh:a/two', '2026-11-27', '2026-11-27']]);
  assert.equal(rows[0].take.where, '검수 도구');
  assert.equal(rows[0].take.cost, '적음'); // 하 · 중 · 상은 읽는 말로 — 이름 「드는 일」을 값에 다시 붙이지 않는다(Fable collected-screen F4)
  // 상속된 이름은 값이 아니다(GPT collected-backend-p2 GA1)
  for (const 이상 of ['__proto__', 'constructor', 'toString', '최상']) assert.equal(올.의견칸([{ ...의견('카본'), effort: 이상 }]).take.cost, '');
  assert.deepEqual(rows[0].reviewers, ['카본', 'GPT']);
  assert.deepEqual(rows[0].readme, { quote: 'pip install one', url: 'https://github.com/a/one', matched: true });
  // 사실 칸은 모으기가 읽은 값뿐이다. 조사관의 라이선스 판단(상업 이용 가능)은 어디에도 싣지 않는다
  const 사실 = Object.fromEntries(rows[0].facts.map((f) => [f.label, f.value]));
  assert.equal(사실['라이선스'], 'MIT'); assert.equal(사실['최근 90일 올림'], '있음'); assert.equal(사실['별'], '1,200');
  assert.ok(!JSON.stringify(rows).includes('상업 이용 가능'));
  // 오래 올리지 않은 저장소는 「없음」, 인용이 없으면 readme는 null
  assert.equal(Object.fromEntries(rows[1].facts.map((f) => [f.label, f.value]))['최근 90일 올림'], '없음');
  assert.equal(rows[1].readme, null);
});

test('주소가 http(s)가 아니거나 후보에 없는 추천은 싣지 않는다', (t) => {
  const b = 보관함(t);
  b.회차('2026-11-30', [{ id: 'gh:a/one', 의견: [의견('sol')] }, { id: 'gh:a/ghost', 의견: [의견('sol')] }], [후보('gh:a/one', { 주소: 'javascript:alert(1)' })]);
  assert.equal(올.오픈소스판(b.뿌리, { 오늘: '2026-12-01' }).rows.length, 0);
});

test('올리기는 칸 경로로 판을 보내고, 받은 판단 가운데 「안 씀」을 보관함에 남긴다', async (t) => {
  const b = 보관함(t);
  const 보냄 = [];
  const 연결 = async () => ({ post: async (경로, 몸) => { 보냄.push([경로, 몸]); return { stored: true, changed: true, decisions: [{ id: 'gh:a/one', status: '안 씀' }, { id: 'gh:a/two', status: '써 볼 것' }] }; } });
  const 답 = await 올.올리기('opensource', [{ id: 'x' }], { 연결, generatedAt: '2026-12-01T00:00:00.000Z' });
  assert.deepEqual(보냄, [['/api/collected/opensource/snapshot', { version: 1, generatedAt: '2026-12-01T00:00:00.000Z', rows: [{ id: 'x' }] }]]);
  올.판단쓰기(b.뿌리, 'opensource', 답.decisions);
  assert.deepEqual([...올.안씀(b.뿌리)], ['gh:a/one']);
  // 오픈소스조사의 회차도 같은 파일을 읽어 그것을 후보에서 뺀다
  const 조사 = require('../tools/수집/오픈소스조사.js');
  assert.equal(typeof 조사.인자, 'function');
  assert.equal(조사.인자(['전부', '--워크스페이스']).워크스페이스, true);
});
