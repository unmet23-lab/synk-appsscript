'use strict';
// 워크스페이스 5대 생산성 PC 동기화 회귀 시험(2026-12-07, docs/설계_워크스페이스_5대생산성_20261207.md 3절 · 5절).
// 오리진 직통 지시창 · 진행 현황판(tools/lib/오리진워크스페이스동기.js)과 AI 연료통 · 서버 조종석(tools/lib/워크스페이스조종석동기.js)을 본다.
// 실제 네트워크 · SSH · ~/SYNK_보안 · 공용 저장소는 0회다. 판 · 수집함 · 상태 폴더는 모두 임시 폴더다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 오리진 = require('../tools/lib/오리진워크스페이스동기.js');
const 조종석 = require('../tools/lib/워크스페이스조종석동기.js');
const 오리진CLI = require('../tools/오리진워크스페이스동기.js');
const 조종석CLI = require('../tools/워크스페이스조종석동기.js');
const 판도구 = require('../tools/오리진판.js');

const 고정시각 = new Date('2026-12-07T03:00:00.000Z');
const 시계 = () => new Date(고정시각);
const 비밀들 = ['yuho.test@example.com', 'sk-ant-api03-abcdefghijklmnop', 'C:\\Users\\yuho\\SYNK_보안\\키.json', '/home/yuho/secret.txt', 'ghp_abcdefghijklmnop1234', '010-1234-5678'];
const 새지않음 = (글) => {
  const s = typeof 글 === 'string' ? 글 : JSON.stringify(글);
  for (const 비밀 of [...비밀들, 'yuho', 'example.com', 'sk-ant', 'SYNK_보안', 'ghp_', '1234-5678']) assert.ok(!s.includes(비밀), `민감정보가 새었다: ${비밀}`);
};
// 서버 방어선(SYNK_COCKPIT_SECRET_BLOCKED)과 같은 꼴
const 서버가막을꼴 = /@|sk-|ya29\.|AIza|ghp_|[A-Za-z]:[\\/]|(?:^|[\s"'(])\/(?:home|Users|opt|root|tmp|var|srv|mnt)\//;

function 임시(t, 머리 = 'synk-ws5-') {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 머리));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  return 폴더;
}

const 장글 = ({ 제목, 상태, 부서 = 'SHIFT', 크기 = '중간', 차례 = '1', 유호님 = '', 한문장 = '한 문장 요약', 덧 = '', 기록 = [] }) => [
  `# ${제목}`, '', `- 상태: ${상태}`, `- 부서: ${부서}`, `- 크기: ${크기}`, `- 차례: ${차례}`, '- 만든날: 2026-12-05', '- 결과: ', '- 검수: ', `- 유호님: ${유호님}`, '',
  '## 한 문장', '', 한문장, '', '## 근거', '', `- 근거 한 줄 ${덧}`, '', '## 참고할 최고 사례', '', '- 사례', '', '## 만들 것', '', '- 화면', '',
  '## 하지 않을 것', '', '- 없음', '', '## 완료 조건', '', '- [ ] 된다', '', '## 재는 값', '', '- 값', '', '## 기록', '', ...기록, '',
].join('\n');

/** 임시 저장소: docs/오리진/판 · 수집함 */
function 오리진자리(t) {
  const 뿌리 = 임시(t, 'synk-origin-ws-');
  const 판 = path.join(뿌리, 'docs', '오리진', '판');
  const 수집함 = path.join(뿌리, 'docs', '오리진', '수집함');
  fs.mkdirSync(판, { recursive: true }); fs.mkdirSync(수집함, { recursive: true });
  fs.writeFileSync(path.join(수집함, '요청.md'), '# 수집 요청\n\n안내 글.\n\n## LAB\n\n- [x] 예전 요청\n\n## SHIFT\n\n## PULSE\n\n- [ ] 영상 요청\n\n## PATH\n', 'utf8');
  const 쓰기 = (id, 옵션) => { const p = path.join(판, `${id}.md`); fs.writeFileSync(p, 장글(옵션), 'utf8'); return p; };
  const env = { LOCALAPPDATA: path.join(뿌리, 'local'), NODE_TEST_CONTEXT: 'child-v8' };
  return { 뿌리, 판, 수집함, 쓰기, env, 지시: path.join(수집함, '대표지시.jsonl'), 요청: path.join(수집함, '요청.md'), 로그: path.join(뿌리, 'local', 'origin-card-actions.jsonl') };
}
const 지문 = (p) => 판도구.설계지문(판도구.장불러오기(p));

/** 회사 서버 /api/origin-board/sync의 2단계 확정을 흉내 내는 가짜 서버 */
function 가짜오리진서버({ directives = [], cardActions = [] } = {}) {
  const 받은 = []; const 상태 = { directives: directives.map((d) => ({ ...d, dispatchedAt: null, status: 'queued' })), actions: cardActions.map((a) => ({ ...a, dispatchedAt: null })) };
  const connect = async () => ({
    post: async (경로, 몸) => {
      받은.push({ 경로, 몸: JSON.parse(JSON.stringify(몸)) });
      if (경로 === '/api/logout') return { ok: true };
      assert.equal(경로, '/api/origin-board/sync');
      for (const id of 몸.ackDirectiveIds || []) { const d = 상태.directives.find((x) => x.id === id); if (d) d.status = 'synced'; }
      for (const r of 몸.actionResults || []) { const a = 상태.actions.find((x) => x.actionId === r.actionId); if (a) a.appliedStatus = r.status; }
      // 실제 서버처럼 pullPending:false(회신 전용)면 dispatchedAt을 찍지 않고 빈 대기 목록을 돌려준다(GB6 · 카본 B1)
      if (몸.pullPending === false) return { ok: true, stored: true, revision: 받은.length, pendingDirectives: [], pendingCardActions: [] };
      const pendingDirectives = 상태.directives.filter((d) => !d.dispatchedAt);
      pendingDirectives.forEach((d) => { d.dispatchedAt = 'now'; });
      const pendingCardActions = 상태.actions.filter((a) => !a.dispatchedAt);
      pendingCardActions.forEach((a) => { a.dispatchedAt = 'now'; });
      return { ok: true, stored: true, revision: 받은.length, pendingDirectives, pendingCardActions };
    },
  });
  return { connect, 받은, 상태, 동기수: () => 받은.filter((x) => x.경로 === '/api/origin-board/sync').length };
}

// ── 오리진 ─────────────────────────────────────────────────────────────────

test('1. 오리진 스냅샷 — 장 목록 칸을 채우고 제목 · 요약 · 유호님 메모의 비밀 · 경로 · 이메일을 가린다', (t) => {
  const 자리 = 오리진자리(t);
  자리.쓰기('261205-SHIFT-quote-calc', { 제목: `견적 계산기 ${비밀들[0]}`, 상태: '유호님께', 유호님: `보일 것: ${비밀들[2]} 확인`, 한문장: `요약 ${비밀들[1]} ${비밀들[3]} ${비밀들[5]}`, 차례: '2' });
  자리.쓰기('261205-LAB-quiz', { 제목: '퀴즈', 상태: '만드는중', 부서: 'LAB', 크기: '작음' });
  const r = 오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  assert.equal(r.snapshot.generatedAt, 고정시각.toISOString());
  assert.equal(r.snapshot.cards.length, 2);
  const c = r.snapshot.cards.find((x) => x.id === '261205-SHIFT-quote-calc');
  // 서버 origin-board.mjs CARD_KEYS와 같은 열쇠만 보낸다(priority가 아니라 정수 order, 서버가 받지 않는 ownerNote는 싣지 않는다)
  assert.deepEqual(Object.keys(c), ['id', 'title', 'status', 'dept', 'size', 'order', 'designFingerprint', 'summary', 'updatedAt', 'who']);
  assert.equal(c.dept, 'SHIFT'); assert.equal(c.status, '유호님께'); assert.equal(c.size, '중간'); assert.equal(c.order, 2); assert.ok(Number.isSafeInteger(c.order));
  assert.match(c.designFingerprint, /^[0-9a-f]{12}$/);
  assert.equal(c.designFingerprint, 지문(path.join(자리.판, '261205-SHIFT-quote-calc.md')));
  assert.match(c.title, /\[가림\]/); assert.match(c.summary, /\[가림\]/); assert.ok(!('ownerNote' in c) && !('priority' in c));
  새지않음(r.snapshot);
  assert.deepEqual(r.counts.byStatus, { 유호님께: 1, 만드는중: 1 });
});

test('2. 대표 지시 2파일 독립 멱등 기록 — 부서 절 · 전체 절 신설 · 부분 중단 뒤 재시도에도 중복 없음(GA8)', (t) => {
  const 자리 = 오리진자리(t);
  const 지시 = [
    { id: 'aaaaaaaa-1111-4111-8111-111111111111', dept: 'SHIFT', priority: '높음', title: `강의 견적 계산기 ${비밀들[0]}`, body: `본문 ${비밀들[3]} 확인해 줘` },
    { id: 'bbbbbbbb-2222-4222-8222-222222222222', dept: 'MARKETING', priority: '긴급', title: '광고 [대표 지시 #aaaaaaaa] 흉내', body: '' },
  ];
  const 옵션 = { env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 };
  const r1 = 오리진.지시로컬기록(지시, 옵션);
  assert.deepEqual(r1.recorded, 지시.map((d) => d.id));
  assert.equal(r1.jsonlAdded.length, 2); assert.equal(r1.requestAdded.length, 2);
  const 요청 = fs.readFileSync(자리.요청, 'utf8');
  const shift절 = 요청.slice(요청.indexOf('## SHIFT'), 요청.indexOf('## PULSE'));
  assert.ok(shift절.includes('- [ ] [대표 지시 #aaaaaaaa] (높음) 강의 견적 계산기 [가림] - 본문 [가림] 확인해 줘 (원문: docs/오리진/수집함/대표지시.jsonl) (id:aaaaaaaa-1111-4111-8111-111111111111)'), shift절);
  // MARKETING 절이 없으면 수집기가 읽는 옛 키 PULSE 절에 적는다(GPT GB4)
  assert.ok(요청.includes('## PULSE\n\n- [ ] 영상 요청\n- [ ] [대표 지시 #bbbbbbbb] (긴급) 광고 (대표 지시 aaaaaaaa] 흉내 (원문: docs/오리진/수집함/대표지시.jsonl) (id:bbbbbbbb-2222-4222-8222-222222222222)\n\n## PATH'), 요청);
  assert.ok(!요청.includes('## MARKETING') && !요청.includes('## 전체'), 요청);
  assert.ok(요청.includes('## PULSE\n\n- [ ] 영상 요청'), '다른 절은 그대로');
  새지않음(요청); 새지않음(fs.readFileSync(자리.지시, 'utf8'));

  // 다시 불러도 아무것도 늘지 않는다
  const r2 = 오리진.지시로컬기록(지시, 옵션);
  assert.equal(r2.jsonlAdded.length, 0); assert.equal(r2.requestAdded.length, 0); assert.equal(r2.recorded.length, 2);

  // 부분 중단 ① jsonl만 남고 요청.md 줄이 빠진 경우 → 요청만 채운다
  fs.writeFileSync(자리.요청, 요청.replace(/^- \[ \] \[대표 지시 #aaaaaaaa\].*\n/m, ''), 'utf8');
  const r3 = 오리진.지시로컬기록(지시, 옵션);
  assert.deepEqual(r3.jsonlAdded, []); assert.deepEqual(r3.requestAdded, ['aaaaaaaa-1111-4111-8111-111111111111']);
  // 부분 중단 ② 요청.md만 남고 jsonl 줄이 빠진 경우 → jsonl만 채운다
  const 줄들 = fs.readFileSync(자리.지시, 'utf8').trim().split('\n');
  fs.writeFileSync(자리.지시, `${줄들.filter((l) => !l.includes('bbbbbbbb')).join('\n')}\n`, 'utf8');
  const r4 = 오리진.지시로컬기록(지시, 옵션);
  assert.deepEqual(r4.jsonlAdded, ['bbbbbbbb-2222-4222-8222-222222222222']); assert.deepEqual(r4.requestAdded, []);
  const 최종요청 = fs.readFileSync(자리.요청, 'utf8');
  for (const d of 지시) {
    assert.equal(최종요청.split(`[대표 지시 #${d.id.slice(0, 8)}]`).length - 1, 1, '요청 줄은 하나');
    assert.equal(fs.readFileSync(자리.지시, 'utf8').split(d.id).length - 1, 1, 'jsonl 줄은 하나');
  }
});

test('3. 지시-판 자동 추적 — 지시 태그가 붙은 장의 상태를 directiveUpdates로 회신한다(A2)', (t) => {
  const 자리 = 오리진자리(t);
  const id = 'cccccccc-3333-4333-8333-333333333333';
  오리진.지시로컬기록([{ id, dept: 'LAB', priority: '보통', title: '퀴즈 개선' }], { env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  let r = 오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  assert.deepEqual(r.snapshot.directiveUpdates, [], '연결된 장이 아직 없다');
  자리.쓰기('261206-LAB-quiz-v2', { 제목: '퀴즈 둘째 판', 상태: '설계중', 부서: 'LAB', 덧: `([대표 지시 #${id.slice(0, 8)}])` });
  r = 오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  assert.deepEqual(r.snapshot.directiveUpdates, [{ id, status: 'planned', linkedCardId: '261206-LAB-quiz-v2' }]);
  자리.쓰기('261206-LAB-quiz-v2', { 제목: '퀴즈 둘째 판', 상태: '검수중', 부서: 'LAB', 덧: `([대표 지시 #${id.slice(0, 8)}])` });
  r = 오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  assert.equal(r.snapshot.directiveUpdates[0].status, 'reviewing');
  자리.쓰기('261206-LAB-quiz-v2', { 제목: '퀴즈 둘째 판', 상태: '반영됨', 부서: 'LAB', 덧: `([대표 지시 #${id.slice(0, 8)}])` });
  assert.equal(오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 }).snapshot.directiveUpdates[0].status, 'done');
});

test('4. 카드 결정 — approve(유호님께+지문 일치 → applied) · 지문 불일치(stale) · 설계중 approve 거부(failed) · hold · revise(CA5 · GA9)', async (t) => {
  const 자리 = 오리진자리(t);
  const p1 = 자리.쓰기('261205-SHIFT-approve-me', { 제목: '승인할 장', 상태: '유호님께' });
  const p2 = 자리.쓰기('261205-SHIFT-draft', { 제목: '설계중 장', 상태: '설계중' });
  const 지문1 = 지문(p1); const 지문2 = 지문(p2);
  const 부름 = [];
  const runBoardCli = (args) => { 부름.push(args); return { status: 0, stdout: '됨', stderr: '' }; };
  // 서버 actionResults는 UUID만 받는다 — 카드 결정 id도 UUID(소문자로 맞춤, 카본 C3)
  const [A1, A2, A3, A4, A5, A6, A7, A8, A9] = Array.from({ length: 9 }, (_, i) => `a0000000-0000-4000-8000-00000000000${i + 1}`);
  const 결과 = await 오리진.카드결정반영([
    { actionId: A1, cardId: '261205-SHIFT-approve-me', decision: 'approve', designFingerprint: 지문1 },
    { actionId: A2, cardId: '261205-SHIFT-approve-me', decision: 'approve', designFingerprint: '000000000000' },
    { actionId: A3, cardId: '261205-SHIFT-draft', decision: 'approve', designFingerprint: 지문2 },
    { actionId: A4, cardId: '261205-SHIFT-draft', decision: 'hold', designFingerprint: 지문2, note: `잠시 멈춤 ${비밀들[0]}` },
    { actionId: A5, cardId: '261205-SHIFT-draft', decision: 'revise', designFingerprint: 지문2, note: `--다시 ${비밀들[2]} 고쳐 주세요` },
    { actionId: A6, cardId: '261205-SHIFT-draft', decision: 'revise', designFingerprint: '111111111111', note: '늦은 의견' },
    { actionId: A7, cardId: '../../etc/passwd', decision: 'hold', designFingerprint: 지문2 },
    { actionId: A8, cardId: '261205-SHIFT-draft', decision: 'delete', designFingerprint: 지문2 },
  ], { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그, runBoardCli });
  const 상태 = Object.fromEntries(결과.map((x) => [x.actionId, x.status]));
  assert.deepEqual(상태, { [A1]: 'applied', [A2]: 'stale_fingerprint', [A3]: 'failed', [A4]: 'applied', [A5]: 'applied', [A6]: 'stale_fingerprint', [A7]: 'failed', [A8]: 'failed' });
  assert.match(결과.find((x) => x.actionId === A3).resultNote, /유호님께 단계의 카드만/);
  // 모든 결정 줄에 전체 actionId와 결정한 설계 지문을 남긴다(GPT GB6)
  assert.deepEqual(부름[0], ['상태', '261205-SHIFT-approve-me', '기획됨', '--누가', '유호님 · 워크스페이스', '--유호님', '보셨음: 워크스페이스 승인', '--본설계', 지문1,
    '--글', `워크스페이스 설계 승인 [결정 #${A1} 지문 ${지문1}]`]);
  assert.deepEqual(부름[1].slice(0, 5), ['상태', '261205-SHIFT-draft', '보류', '--누가', '유호님 · 워크스페이스']);
  assert.equal(부름[1][5], '--글'); assert.equal(부름[1][6], `워크스페이스 보류: 잠시 멈춤 [가림] [결정 #${A4} 지문 ${지문2}]`);
  assert.deepEqual(부름[2].slice(0, 5), ['적기', '261205-SHIFT-draft', '--누가', '유호님 · 워크스페이스', '--글']);
  assert.ok(!부름[2][5].startsWith('--'), '메모가 옵션처럼 읽히지 않는다');
  assert.ok(부름[2][5].endsWith(오리진.결정기록(A5, 지문2)), '수정 의견 줄에 결정 기록을 붙인다(GC11 · GB6)');
  assert.equal(부름.length, 3, '거절 · stale 결정은 오리진판을 부르지 않는다');
  for (const args of 부름) for (const a of args) assert.equal(typeof a, 'string');
  새지않음(결과); 새지않음(부름);
  // 같은 actionId를 다시 받아도 다시 반영하지 않는다(로그 멱등)
  const 다시 = await 오리진.카드결정반영([{ actionId: A1, cardId: '261205-SHIFT-approve-me', decision: 'approve', designFingerprint: 지문1 }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그, runBoardCli });
  assert.deepEqual(다시.map((x) => x.status), ['applied']); assert.equal(부름.length, 3);
  // 오리진판이 거절하면 failed와 까닭
  const 거절 = await 오리진.카드결정반영([{ actionId: A9, cardId: '261205-SHIFT-approve-me', decision: 'approve', designFingerprint: 지문1 }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그, runBoardCli: () => ({ status: 3, stdout: '', stderr: `거절: 유호님께 올린 뒤 설계가 바뀌었다 ${비밀들[3]}` }) });
  assert.equal(거절[0].status, 'failed'); assert.match(거절[0].resultNote, /설계가 바뀌었다/); 새지않음(거절);
});

test('5. 카드 결정 실제 반영 — 임시 판에서 수정 의견 · 보류가 오리진판 기록 꼴로 장에 기록된다(장 잠금 안 직접 반영, GB3)', async (t) => {
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261205-SHIFT-real-board', { 제목: '실제 판 장', 상태: '설계중' });
  const fp = 지문(p);
  const 결과 = await 오리진.카드결정반영([
    { actionId: 'b0000000-0000-4000-8000-000000000001', cardId: '261205-SHIFT-real-board', decision: 'revise', designFingerprint: fp, note: '버튼 문구를 더 쉽게 $(touch /tmp/x) ; rm -rf' },
    { actionId: 'b0000000-0000-4000-8000-000000000002', cardId: '261205-SHIFT-real-board', decision: 'hold', designFingerprint: fp, note: '다음 주에' },
  ], { env: 자리.env, repoRoot: 자리.뿌리, boardDir: 자리.판, actionLogFile: 자리.로그 });
  assert.deepEqual(결과.map((x) => x.status), ['applied', 'applied'], JSON.stringify(결과));
  const 장 = 판도구.장불러오기(p);
  assert.equal(장.머리.상태, '보류');
  const 기록 = fs.readFileSync(p, 'utf8');
  assert.ok(기록.includes('유호님 · 워크스페이스: 적음 — 워크스페이스 수정 의견: 버튼 문구를 더 쉽게 $(touch [가림]'), 기록);
  assert.match(기록, /유호님 · 워크스페이스: 보류 — 글: 워크스페이스 보류: 다음 주에/);
  assert.ok(기록.includes(오리진.결정기록('b0000000-0000-4000-8000-000000000001', fp)) && 기록.includes(오리진.결정기록('b0000000-0000-4000-8000-000000000002', fp)));
  // 오리진판.js가 그대로 읽는다 — 기록 줄 둘이 깨지지 않고 마지막 상태 기록이 보류다
  assert.equal(장.깨진기록.length, 0, JSON.stringify(장.깨진기록));
  assert.equal(장.기록.at(-1).상태, '보류'); assert.equal(장.적은기록.at(-1).종류, '적음');
  assert.equal(fs.existsSync(path.join(자리.판, '.261205-SHIFT-real-board.md.lock')), false, '장 잠금을 남기지 않는다');
});

test('6. 오리진 2단계 sync — 지시 기록 · 카드 결정 뒤 두 번째 sync로 ack와 결과를 회신하고, 다음 회차는 다시 보내지 않는다', async (t) => {
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261205-MARKETING-reel', { 제목: '릴스 장', 상태: '유호님께', 부서: 'MARKETING' });
  const did = 'dddddddd-4444-4444-8444-444444444444';
  const 서버 = 가짜오리진서버({
    directives: [{ id: did, dept: 'MARKETING', priority: '높음', title: '릴스 3편 더', body: '' }],
    cardActions: [{ actionId: 'ca111111-1111-4111-8111-111111111111', cardId: '261205-MARKETING-reel', decision: 'approve', designFingerprint: 지문(p) }],
  });
  const 부름 = [];
  const r = await 오리진.동기화실행({ env: 자리.env, repoRoot: 자리.뿌리, connect: 서버.connect, dryRun: false, clock: 시계,
    runBoardCli: (args) => { 부름.push(args); return { status: 0, stdout: '', stderr: '' }; } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(서버.동기수(), 2);
  const [첫, 둘] = 서버.받은.filter((x) => x.경로 === '/api/origin-board/sync');
  assert.deepEqual(첫.몸.ackDirectiveIds, []); assert.deepEqual(첫.몸.actionResults, []);
  assert.deepEqual(둘.몸.ackDirectiveIds, [did]);
  assert.equal(첫.몸.pullPending, undefined); assert.equal(둘.몸.pullPending, false, '회신 전용 두 번째 sync는 새 지시 · 결정을 받지 않는다(GC8)');
  assert.deepEqual(둘.몸.actionResults, [{ actionId: 'ca111111-1111-4111-8111-111111111111', status: 'applied', resultNote: '설계를 승인해 기획됨으로 옮겼어요.' }]);
  assert.ok(Date.parse(둘.몸.generatedAt) > Date.parse(첫.몸.generatedAt), 'generatedAt은 늘 늦어진다');
  assert.equal(서버.상태.directives[0].status, 'synced'); assert.equal(서버.상태.actions[0].appliedStatus, 'applied');
  assert.equal(부름.length, 1);
  assert.ok(fs.readFileSync(자리.요청, 'utf8').includes(`[대표 지시 #${did.slice(0, 8)}]`));
  assert.ok(서버.받은.some((x) => x.경로 === '/api/logout'));
  // 다음 회차: 밀린 ack · 결과가 없으므로 sync 한 번만, 빈 ack
  const 전 = 서버.동기수();
  const r2 = await 오리진.동기화실행({ env: 자리.env, repoRoot: 자리.뿌리, connect: 서버.connect, dryRun: false, clock: 시계, runBoardCli: () => ({ status: 0 }) });
  assert.equal(r2.ok, true); assert.equal(서버.동기수() - 전, 1);
  assert.deepEqual(서버.받은.filter((x) => x.경로 === '/api/origin-board/sync').at(-1).몸.ackDirectiveIds, []);
});

test('7. 오리진 두 번째 sync가 끊기면 ack · 결과를 상태 파일에 남겨 다음 회차 첫 sync로 보낸다', async (t) => {
  const 자리 = 오리진자리(t);
  const did = 'eeeeeeee-5555-4555-8555-555555555555';
  let 차례 = 0; const 받은 = [];
  const connect = async () => ({ post: async (경로, 몸) => {
    if (경로 === '/api/logout') return { ok: true };
    차례 += 1; 받은.push(JSON.parse(JSON.stringify(몸)));
    if (차례 === 1) return { ok: true, pendingDirectives: [{ id: did, dept: 'PATH', priority: '보통', title: '경로 정리' }], pendingCardActions: [] };
    if (차례 === 2) throw new Error('연결 끊김');
    return { ok: true, pendingDirectives: [], pendingCardActions: [] };
  } });
  const r1 = await 오리진.동기화실행({ env: 자리.env, repoRoot: 자리.뿌리, connect, dryRun: false, clock: 시계 });
  // 2차 회신 실패는 ok:false · secondFailed로 드러난다(GD4)
  assert.equal(r1.ok, false); assert.equal(r1.secondFailed, true); assert.equal(r1.second.ok, false); assert.match(r1.error, /결과 회신/);
  assert.deepEqual(오리진.상태읽기(path.join(자리.env.LOCALAPPDATA, 'synk', 'ops', 'origin-ws-sync.json')).ackDirectiveIds, [did]);
  const r2 = await 오리진.동기화실행({ env: 자리.env, repoRoot: 자리.뿌리, connect, dryRun: false, clock: 시계 });
  assert.equal(r2.ok, true);
  assert.deepEqual(받은[2].ackDirectiveIds, [did], '밀린 ack가 다음 첫 sync에 실린다');
  assert.deepEqual(오리진.상태읽기(path.join(자리.env.LOCALAPPDATA, 'synk', 'ops', 'origin-ws-sync.json')).ackDirectiveIds, []);
});

test('7-2. 서버가 이미 내준 지시를 기록하지 못하면 ack하지 않고 로컬에 남겨 다음 회차가 다시 기록한다', async (t) => {
  const 자리 = 오리진자리(t);
  const did = 'ffffffff-6666-4666-8666-666666666666';
  const 서버 = 가짜오리진서버({ directives: [{ id: did, dept: 'LAB', priority: '긴급', title: `기록 실패 시험 ${비밀들[0]}` }] });
  // 요청.md 자리에 폴더를 두어 쓰기가 실패하게 만든다
  fs.rmSync(자리.요청); fs.mkdirSync(자리.요청);
  const r1 = await 오리진.동기화실행({ env: 자리.env, repoRoot: 자리.뿌리, connect: 서버.connect, dryRun: false, clock: 시계 });
  assert.equal(r1.ok, true); assert.equal(r1.directives.recorded.length, 0); assert.equal(r1.directives.errors[0].file, 'request');
  assert.equal(서버.동기수(), 1, 'ack할 것이 없어 두 번째 sync를 보내지 않는다');
  const 상태 = 오리진.상태읽기(path.join(자리.env.LOCALAPPDATA, 'synk', 'ops', 'origin-ws-sync.json'));
  assert.deepEqual(상태.retryDirectives.map((x) => x.directiveId), [did]); 새지않음(상태);
  // 고친 뒤 다음 회차: 서버는 다시 주지 않지만(dispatchedAt) 로컬 보관분으로 기록하고 ack한다
  fs.rmdirSync(자리.요청); fs.writeFileSync(자리.요청, '# 수집 요청\n\n## LAB\n', 'utf8');
  const r2 = await 오리진.동기화실행({ env: 자리.env, repoRoot: 자리.뿌리, connect: 서버.connect, dryRun: false, clock: 시계 });
  assert.equal(r2.ok, true); assert.deepEqual(r2.directives.recorded, [did]);
  assert.deepEqual(서버.받은.filter((x) => x.경로 === '/api/origin-board/sync').at(-1).몸.ackDirectiveIds, [did]);
  assert.equal(서버.상태.directives[0].status, 'synced');
  assert.equal(fs.readFileSync(자리.지시, 'utf8').trim().split('\n').length, 1, 'jsonl은 첫 회차에 쓴 한 줄 그대로');
  assert.match(fs.readFileSync(자리.요청, 'utf8'), /## LAB\n\n- \[ \] \[대표 지시 #ffffffff\] \(긴급\) 기록 실패 시험 \[가림\]/);
  assert.deepEqual(오리진.상태읽기(path.join(자리.env.LOCALAPPDATA, 'synk', 'ops', 'origin-ws-sync.json')).retryDirectives, []);
});

test('8. NODE_TEST_CONTEXT 격리 — connect · 저장소를 주지 않으면 네트워크 · 공용 저장소 · AppData 0회(오리진 · 조종석)', async () => {
  const env = { NODE_TEST_CONTEXT: 'child-v8' };
  assert.deepEqual(await 오리진.동기화실행({ env, dryRun: false }), { ok: false, skipped: true, reason: 'TEST_NO_CONNECT' });
  assert.equal((await 오리진.비차단동기화({ env })).reason, 'TEST_NO_CONNECT');
  assert.equal((await 오리진.비차단동기화({ env: { ...env, SYNK_ORIGIN_WS_SYNC: 'off' } })).reason, 'OFF');
  assert.throws(() => 오리진.스냅샷짓기({ env }), /TEST_NO_REPO/);
  assert.throws(() => 오리진.지시로컬기록([{ id: 'aaaaaaaa-1111-4111-8111-111111111111', title: 'x' }], { env }), /TEST_NO_REPO/);
  assert.throws(() => 오리진.상태폴더(env), /TEST_NO_STATE_DIR/);
  assert.deepEqual(await 조종석.동기화실행({ env, dryRun: false }), { ok: false, skipped: true, reason: 'TEST_NO_CONNECT' });
  assert.equal((await 조종석.비차단동기화({ env })).reason, 'TEST_NO_CONNECT');
  // 조종석: 주입 없는 탐지 · 연료 · 명령은 실제 자원에 닿지 않는다
  const 서버들 = await 조종석.서버상태수집({ env });
  assert.deepEqual(서버들.map((s) => s.state), ['unknown', 'unknown']);
  const 연료 = 조종석.연료통수집({ env });
  assert.deepEqual(연료.expiringCredits, []); assert.ok(연료.providers.every((p) => p.status === 'unknown'));
  const 명령 = await 조종석.안전명령실행({ id: 'c1', action: 'worker-stop' }, { env });
  assert.equal(명령.status, 'failed'); assert.match(명령.errorSummary, /시험 자리/);
  // CLI 미리보기는 네트워크 없이 끝난다
  const 줄 = [];
  assert.equal(await 오리진CLI.main(['--미리보기'], { out: (s) => 줄.push(s), 동기화: (o) => { assert.equal(o.dryRun, true); return { ok: true, counts: { cards: 0 }, bytes: 1 }; } }), 0);
  assert.equal(await 조종석CLI.main(['--실행', '--미리보기'], { out: () => {}, err: () => {} }), 2);
});

// ── 조종석 ─────────────────────────────────────────────────────────────────

test('9. 연료통 — 이메일 · 계정 폴더 · 키 이름을 버리고 익명 셈과 별칭만 남긴다', (t) => {
  const 폴더 = 임시(t);
  const 보드 = path.join(폴더, 'board.json');
  const 지금 = 고정시각.getTime();
  fs.writeFileSync(보드, JSON.stringify({ rows: [
    { service: 'claude', source: 'auto', folder: 'claude-yuho', email: 'yuho.test@example.com', state: 'ok', live: { weekly: { usedPercent: 30, resetsAt: 지금 + 1e6 } } },
    { service: 'claude', source: 'auto', folder: 'claude-b', email: 'b.yuho@example.com', state: 'ok', live: { weekly: { usedPercent: 100, resetsAt: 지금 - 1 } } },
    { service: 'claude', source: 'auto', folder: 'claude-c', email: 'c.yuho@example.com', state: 'needs-login' },
    { service: 'gpt', source: 'auto', folder: 'gpt-yuho', email: 'g.yuho@example.com', state: 'ok', live: { weekly: { usedPercent: 90 } }, token: 'sk-ant-api03-abcdefghijklmnop' },
  ] }), 'utf8');
  const creditFn = () => ({ 임박일수: 10, 임박: [{ 이름: 'yuho.test@example.com 키 sk-ant-api03-abcdefghijklmnop', 남은일: 2.2 }, { 이름: 'C:\\Users\\yuho\\SYNK_보안\\키.json', 남은일: 8 }],
    나머지: [{ 이름: 'ghp_abcdefghijklmnop1234', 남은일: 15 }, { 이름: '먼 키', 남은일: 90 }] });
  const f = 조종석.연료통수집({ env: { NODE_TEST_CONTEXT: '1' }, boardFile: 보드, creditFn, clock: 시계 });
  새지않음(f);
  assert.ok(!JSON.stringify(f).includes('claude-yuho') && !JSON.stringify(f).includes('folder'));
  const 클 = f.providers.find((p) => p.id === 'claude');
  assert.deepEqual({ ...클 }, { alias: 'Claude', provider: 'claude', label: 'Claude', id: 'claude', totalAccounts: 3, activeAccounts: 2, remainingPct: 85, status: 'ok',
    note: '구독 3개 중 2개 사용 가능, 1개 다시 로그인 필요' });
  assert.equal(f.providers.find((p) => p.id === 'gpt').status, 'low', '서버 FUEL_STATES(ok · low · empty · unknown)만 쓴다');
  assert.equal(f.providers.find((p) => p.id === 'gemini').status, 'unknown');
  assert.deepEqual(f.expiringCredits, [
    { alias: '무료 크레딧 #1', provider: 'claude', daysLeft: 3, status: 'danger', note: 'Claude 무료 크레딧, 3일 남음(곧 만료)' },
    { alias: '무료 크레딧 #2', provider: 'claude', daysLeft: 8, status: 'warn', note: 'Claude 무료 크레딧, 8일 남음' },
    { alias: '무료 크레딧 #3', provider: 'claude', daysLeft: 15, status: 'ok', note: 'Claude 무료 크레딧, 15일 남음(여유)' },
  ]);
  // 올리는 판은 서버 PROVIDER_KEYS에 맞춰 계정 수와 별칭, 상태를 그대로 싣는다
  const 판 = 조종석.스냅샷짓기({ fuel: f, servers: [], clock: 시계 }).snapshot;
  assert.deepEqual(판.fuel.providers.find((p) => p.provider === 'claude'),
    { alias: 'Claude', id: 'claude', label: 'Claude', provider: 'claude', totalAccounts: 3, activeAccounts: 2, remainingPct: 85, status: 'ok', note: '구독 3개 중 2개 사용 가능, 1개 다시 로그인 필요' });
});

test('10. 서버 상태 — 주입 탐지 결과를 마스킹하고, 실패 · 8초 초과는 unknown으로 안전 저하한다', async () => {
  const env = { NODE_TEST_CONTEXT: '1' };
  const 서버들 = await 조종석.서버상태수집({ env, clock: 시계,
    probeAuto: async () => ({ status: 'running', summary: 'RUNNING 주소 34.64.12.7 · /home/synk/exports 확인 yuho.test@example.com' }),
    probeWorker: async () => ({ status: 'idle', summary: '슬롯 0/8 사용', busySlots: 0, totalSlots: 8 }) });
  assert.equal(서버들[0].id, 'synk-auto-1'); assert.equal(서버들[0].state, 'online', 'running → online');
  assert.ok(!서버들[0].message.includes('34.64') && !서버가막을꼴.test(서버들[0].message), 서버들[0].message);
  assert.equal(서버들[1].slotsBusy, 0); assert.equal(서버들[1].slotsTotal, 8); assert.equal(서버들[1].state, 'idle');
  for (const s of 서버들) assert.deepEqual(Object.keys(s).filter((k) => !['id', 'label', 'state', 'message', 'checkedAt', 'slotsBusy', 'slotsTotal'].includes(k)), []);
  // 상태 옮김표: running → online, stopped → offline, idle · busy 그대로, starting · stopping · 모름 → unknown
  for (const [옛, 새] of [['running', 'online'], ['stopped', 'offline'], ['idle', 'idle'], ['busy', 'busy'], ['starting', 'unknown'], ['stopping', 'unknown'], ['unknown', 'unknown'], ['hacked', 'unknown']]) {
    assert.equal(조종석.서버상태옮김(옛), 새, 옛);
  }
  const 시작 = Date.now();
  const 오프 = await 조종석.서버상태수집({ env, timeoutMs: 80,
    probeAuto: async () => { throw new Error('NODE_NOT_RUNNING at C:\\Users\\yuho\\.ssh\\synk_auto'); },
    probeWorker: () => new Promise(() => {}) });
  assert.ok(Date.now() - 시작 < 2000, '마감 안에 돌아온다');
  assert.deepEqual(오프.map((s) => s.state), ['unknown', 'unknown']);
  assert.match(오프[1].message, /응답이 없어요/);
  새지않음(오프); assert.ok(!서버가막을꼴.test(JSON.stringify(오프)));
  assert.equal((await 조종석.서버상태수집({ env, probeAuto: async () => ({ status: 'hacked' }), probeWorker: async () => ({}) }))[0].state, 'unknown');
});

test('11. 7종 화이트리스트 밖 명령은 처리기가 있어도 실행하지 않는다', async () => {
  let 불림 = 0;
  const handlers = new Proxy({}, { get: () => () => { 불림 += 1; return { ok: true }; } });
  for (const action of ['rm -rf /', 'worker-stop; reboot', '__proto__', 'constructor', 'toString', '', 'AUTO-CHECK-HEALTH', 'shell']) {
    const r = await 조종석.안전명령실행({ id: 'x', action }, { env: { NODE_TEST_CONTEXT: '1' }, handlers, clock: 시계 });
    assert.equal(r.status, 'failed'); assert.equal(r.errorSummary, '허용되지 않은 제어 명령이에요.');
  }
  assert.equal(불림, 0);
  assert.deepEqual(Object.keys(조종석.명령들).sort(), ['auto-check-health', 'auto-restart-timers', 'auto-run-collect', 'refresh-fuel', 'worker-check-health', 'worker-stop', 'worker-wake']);
  // 화이트리스트 안의 명령은 주입한 원격 실행기에 고정 원격 명령만 넘긴다
  const 넘김 = [];
  const 원격실행 = async (대상, o) => { 넘김.push([대상, o.remote]); return { code: 0, stdout: 'running\nfailed=0\nup 3 hours', stderr: '' }; };
  for (const action of ['auto-check-health', 'auto-run-collect', 'auto-restart-timers']) {
    const r = await 조종석.안전명령실행({ id: action, action, note: '$(rm -rf ~)' }, { env: { NODE_TEST_CONTEXT: '1' }, 원격실행, clock: 시계 });
    assert.equal(r.status, 'done', JSON.stringify(r));
  }
  assert.deepEqual(넘김, [['auto', 조종석.자동화원격['auto-check-health']], ['auto', 조종석.자동화원격['auto-run-collect']], ['auto', 조종석.자동화원격['auto-restart-timers']]]);
});

test('12. worker-stop — 슬롯 하나라도 사용 중이면 BUSY_SLOTS로 거절, 유휴면 잠금 9개를 모두 잡고 끈다(GA11)', async () => {
  const s = 조종석.일꾼정지스크립트;
  assert.equal(조종석.일꾼잠금들.length, 9);
  assert.ok(s.includes('/opt/synk-worker/claude-lock/coding.lock'));
  for (let i = 1; i <= 8; i++) assert.ok(s.includes(`/opt/synk-worker/claude-slots-lock/slot-${i}/coding.lock`));
  assert.ok(s.indexOf('flock -n') < s.indexOf('sudo -n poweroff'), '잠금을 모두 잡은 뒤에만 끈다');
  assert.match(s, /flock -n "\$fd" \|\| \{ echo BUSY_SLOTS; exit 75; \}/);
  // 끄기가 성공한 뒤에만 POWEROFF_ISSUED, 잠금 fd를 쥔 채 커널이 내려갈 때까지 기다린다(GD3 · GD6)
  assert.ok(s.includes('if sudo -n poweroff; then echo POWEROFF_ISSUED; sleep 60; else echo POWEROFF_FAILED; exit 1; fi'));
  assert.ok(!/sudo -n bash/.test(s));
  const 넘김 = [];
  const 바쁨 = await 조종석.안전명령실행({ id: 'w1', action: 'worker-stop' }, { env: { NODE_TEST_CONTEXT: '1' }, clock: 시계,
    원격실행: async (대상, o) => { 넘김.push({ 대상, ...o }); return { code: 75, stdout: 'BUSY_SLOTS\n', stderr: '' }; } });
  assert.deepEqual({ status: 바쁨.status, errorSummary: 바쁨.errorSummary }, { status: 'failed', errorSummary: '실행 중인 작업 슬롯이 있어 서버를 끄지 않았어요.' });
  // 일꾼서버.js와 같은 일반 사용자 SSH로 bash -s(root 셸 아님 — 잠금 파일이 root:root로 생기지 않게, 카본 D8)
  assert.deepEqual(넘김.map((x) => [x.대상, x.remote, x.input]), [['worker', 'bash -s', s]]);
  assert.ok(Number(넘김[0].timeoutMs) > 0, '마감이 원격 실행기까지 전달된다');
  const 끔 = await 조종석.안전명령실행({ id: 'w2', action: 'worker-stop' }, { env: { NODE_TEST_CONTEXT: '1' }, clock: 시계,
    원격실행: async () => ({ code: 255, stdout: 'LOCKS_HELD\nPOWEROFF_ISSUED\n', stderr: 'Connection to 34.64.1.2 closed by remote host.' }) });
  assert.equal(끔.status, 'done'); assert.match(끔.resultSummary, /껐어요/);
  // 잠금은 잡았지만 끄기 전에 SSH가 끊긴 경우(POWEROFF_ISSUED 없음)는 껐다고 보지 않는다(GD6)
  for (const code of [255, null, 0]) assert.equal(조종석.정지판정({ code, stdout: 'LOCKS_HELD\n', stderr: '' }).ok, false, String(code));
  for (const code of [0, 255, null]) assert.equal(조종석.정지판정({ code, stdout: 'LOCKS_HELD\nPOWEROFF_ISSUED\n' }).ok, true, String(code));
  assert.equal(조종석.정지판정({ code: 1, stdout: 'LOCKS_HELD\nPOWEROFF_ISSUED\n' }).ok, false);
  const 거부 = 조종석.정지판정({ code: 1, stdout: 'LOCKS_HELD\nPOWEROFF_FAILED\n', stderr: 'sudo: a password is required' });
  assert.equal(거부.ok, false); assert.match(거부.error, /끄기 명령이 거절/);
  const 이미 = await 조종석.안전명령실행({ id: 'w3', action: 'worker-stop' }, { env: { NODE_TEST_CONTEXT: '1' }, 원격실행: async () => ({ offline: true }) });
  assert.equal(이미.status, 'done');
  const 모름 = await 조종석.안전명령실행({ id: 'w4', action: 'worker-stop' }, { env: { NODE_TEST_CONTEXT: '1' }, 원격실행: async () => ({ code: 1, stdout: '', stderr: 'sudo: a password is required' }) });
  assert.equal(모름.status, 'failed');
});

test('12-2. [R4-P1-2] worker-stop — 잠금을 잡은 뒤(LOCKS_HELD) 끄기 전에 SSH 세션(sshd|sshd-session)을 세어 2개 이상 · 조회 오류면 BUSY_SESSIONS로 끄지 않는다(모든 플랫폼 글 검사)', () => {
  const s = 조종석.일꾼정지스크립트;
  const 잡음 = s.indexOf('echo LOCKS_HELD'); const 세기 = s.indexOf("pgrep -u \"$(id -u)\" -x 'sshd|sshd-session'"); const 바쁨 = s.indexOf('echo BUSY_SESSIONS; exit 75'); const 끔 = s.indexOf('sudo -n poweroff');
  assert.ok(잡음 >= 0 && 세기 > 잡음 && 바쁨 > 세기 && 끔 > 바쁨, '순서: LOCKS_HELD → 세션 세기 → BUSY_SESSIONS → poweroff');
  assert.ok(s.includes('if [ "$rc" -ne 0 ] && [ "$rc" -ne 1 ]; then echo BUSY_SESSIONS; exit 75; fi'), 'pgrep 오류는 fail-closed');
  assert.ok(s.includes('if [ "$cnt" -gt 1 ]; then echo BUSY_SESSIONS; exit 75; fi'), '자기 연결 하나(0~1개)만 허용');
  assert.deepEqual(조종석.정지판정({ code: 75, stdout: 'LOCKS_HELD\nBUSY_SESSIONS\n' }), { ok: false, busy: true, error: '열려 있는 작업 세션이 있어 서버를 끄지 않았어요.' });
  assert.deepEqual(조종석.정지판정({ code: 75, stdout: 'BUSY_SLOTS\n' }), { ok: false, busy: true, error: 조종석.바쁨글 });
});

test('13. worker-stop 스크립트 실기 — 임시 잠금 자리로 바꾼 사본을 bash로 돌려 flock 경합을 확인한다', { skip: process.platform === 'win32' || spawnSync('bash', ['-c', 'command -v flock'], { encoding: 'utf8' }).status !== 0 }, (t) => {
  const 폴더 = 임시(t, 'synk-flock-');
  let 사본 = 조종석.일꾼정지스크립트.replaceAll('/opt/synk-worker', 폴더).replace('sudo -n poweroff', 'echo POWEROFF_SIMULATED').replace('sleep 60', 'sleep 0');
  const 잠금낱말 = 사본.split(/\s+/).filter((w) => w.includes('coding.lock'));
  assert.equal(잠금낱말.length, 9);
  assert.ok(잠금낱말.every((w) => w.startsWith(`${폴더}/`)), '실제 잠금 자리가 남지 않는다');
  assert.ok(!/poweroff/.test(사본) && 사본.includes('POWEROFF_SIMULATED'), '실제 끄기가 남지 않는다');
  fs.mkdirSync(path.join(폴더, 'claude-lock'), { recursive: true });
  for (const i of [1, 2, 3]) fs.mkdirSync(path.join(폴더, 'claude-slots-lock', `slot-${i}`), { recursive: true });
  // 실행 환경의 실제 SSH 세션 수에 흔들리지 않게 PATH 앞에 가짜 pgrep을 둔다(R4-P1-2) — PGREP_MODE: none(0개 · 종료 1) · one · two · error(종료 2)
  const 가짜bin = path.join(폴더, 'bin');
  fs.mkdirSync(가짜bin, { recursive: true });
  fs.writeFileSync(path.join(가짜bin, 'pgrep'), ['#!/bin/bash', 'case "${PGREP_MODE:-one}" in', '  none) exit 1;;', '  one) echo 1001; exit 0;;',
    '  two) printf "1001\\n1002\\n"; exit 0;;', '  error) echo "pgrep: bad" >&2; exit 2;;', 'esac', ''].join('\n'), { mode: 0o755 });
  const 환경 = (mode = 'one') => ({ ...process.env, PATH: `${가짜bin}:${process.env.PATH}`, PGREP_MODE: mode });
  // 유휴: 모두 잡고 끈다(없는 슬롯 4~8 폴더는 건너뛰지 않고 만든 뒤 잠근다, GC3)
  const 유휴 = spawnSync('bash', ['-s'], { input: 사본, encoding: 'utf8', timeout: 20_000, env: 환경('one') });
  assert.equal(유휴.status, 0, 유휴.stderr); assert.match(유휴.stdout, /LOCKS_HELD\nPOWEROFF_SIMULATED\nPOWEROFF_ISSUED/);
  for (let i = 4; i <= 8; i++) assert.ok(fs.existsSync(path.join(폴더, 'claude-slots-lock', `slot-${i}`, 'coding.lock')), `없던 slot-${i} 잠금도 만들어 잡았다`);
  assert.equal(조종석.정지판정({ code: 유휴.status, stdout: 유휴.stdout }).ok, true);
  // SSH 세션이 0개여도(pgrep 종료 1) 끈다
  const 영 = spawnSync('bash', ['-s'], { input: 사본, encoding: 'utf8', timeout: 20_000, env: 환경('none') });
  assert.equal(영.status, 0, 영.stderr); assert.match(영.stdout, /LOCKS_HELD\nPOWEROFF_SIMULATED\nPOWEROFF_ISSUED/);
  // 다른 SSH 세션이 열려 있으면(2개) 잠금을 다 잡았어도 끄지 않는다(R4-P1-2 · 쉬면끄기.sh any_session)
  const 세션 = spawnSync('bash', ['-s'], { input: 사본, encoding: 'utf8', timeout: 20_000, env: 환경('two') });
  assert.equal(세션.status, 75, `${세션.stdout} ${세션.stderr}`); assert.match(세션.stdout, /LOCKS_HELD\nBUSY_SESSIONS/);
  assert.ok(!세션.stdout.includes('POWEROFF_SIMULATED') && !세션.stdout.includes('POWEROFF_ISSUED'));
  const 세션판정 = 조종석.정지판정({ code: 세션.status, stdout: 세션.stdout, stderr: 세션.stderr });
  assert.deepEqual(세션판정, { ok: false, busy: true, error: '열려 있는 작업 세션이 있어 서버를 끄지 않았어요.' });
  // pgrep 조회 오류(종료 2)는 fail-closed — 끄지 않는다
  const 오류 = spawnSync('bash', ['-s'], { input: 사본, encoding: 'utf8', timeout: 20_000, env: 환경('error') });
  assert.equal(오류.status, 75, `${오류.stdout} ${오류.stderr}`); assert.match(오류.stdout, /BUSY_SESSIONS/); assert.ok(!오류.stdout.includes('POWEROFF_SIMULATED'));
  // 끄기 명령이 실패하면 POWEROFF_FAILED · 종료 1 — 껐다고 보지 않는다(GD6)
  const 실패본 = 조종석.일꾼정지스크립트.replaceAll('/opt/synk-worker', 폴더).replace('sudo -n poweroff', 'false');
  const 실패 = spawnSync('bash', ['-s'], { input: 실패본, encoding: 'utf8', timeout: 20_000, env: 환경('one') });
  assert.equal(실패.status, 1); assert.match(실패.stdout, /POWEROFF_FAILED/); assert.ok(!/POWEROFF_ISSUED/.test(실패.stdout));
  assert.equal(조종석.정지판정({ code: 실패.status, stdout: 실패.stdout }).ok, false);
  // 슬롯 2가 사용 중(다른 프로세스가 flock을 쥐고 있음): 끄지 않는다
  const 잠금 = path.join(폴더, 'claude-slots-lock', 'slot-2', 'coding.lock');
  const 바쁨 = spawnSync('flock', ['-n', 잠금, 'bash', '-s'], { input: 사본, encoding: 'utf8', timeout: 20_000, env: 환경('one') });
  assert.equal(바쁨.status, 75, `${바쁨.stdout} ${바쁨.stderr}`); assert.match(바쁨.stdout, /BUSY_SLOTS/); assert.ok(!바쁨.stdout.includes('POWEROFF_SIMULATED'));
  const 판정 = 조종석.정지판정({ code: 바쁨.status, stdout: 바쁨.stdout, stderr: 바쁨.stderr });
  assert.equal(판정.busy, true);
  // GPT GA3: 9개 잠금 자리를 모두 만든 뒤, 가짜 끄기 명령 안에서 별도 프로세스의 flock -n이 9개 모두 실패하는지(=스크립트가 다 쥐고 있는지) 본다
  for (let i = 4; i <= 8; i++) fs.mkdirSync(path.join(폴더, 'claude-slots-lock', `slot-${i}`), { recursive: true });
  const 잠금들 = 조종석.일꾼잠금들.map((f) => f.replace('/opt/synk-worker', 폴더));
  const 검사 = path.join(폴더, '쥠검사.sh');
  fs.writeFileSync(검사, ['#!/bin/bash', 'n=0', `for f in ${잠금들.join(' ')}; do`, '  [ -f "$f" ] || { echo "MISSING $f"; continue; }',
    '  if flock -n "$f" true </dev/null; then echo "FREE $f"; else echo "HELD $f"; n=$((n+1)); fi', 'done', 'echo "HELD_COUNT=$n"', ''].join('\n'));
  const 쥠본 = 조종석.일꾼정지스크립트.replaceAll('/opt/synk-worker', 폴더).replace('sudo -n poweroff', `bash ${검사}`).replace('sleep 60', 'sleep 0');
  const 쥠 = spawnSync('bash', ['-s'], { input: 쥠본, encoding: 'utf8', timeout: 20_000, env: 환경('one') });
  assert.equal(쥠.status, 0, 쥠.stderr);
  assert.match(쥠.stdout, /LOCKS_HELD\n/); assert.match(쥠.stdout, /HELD_COUNT=9\n/, 쥠.stdout);
  assert.ok(!/FREE |MISSING /.test(쥠.stdout), 쥠.stdout);
  for (const f of 잠금들) assert.ok(fs.existsSync(f), `잠금 파일이 생겼다: ${f}`);
  // 끝난 뒤에는 잠금이 모두 풀린다
  for (const f of 잠금들) assert.equal(spawnSync('flock', ['-n', f, 'true']).status, 0, f);
});

test('14. resultSummary · errorSummary 마스킹 — 이메일 · 로컬 경로 · API 키 · IP가 서버 방어선에 걸리지 않는다(GA1 · CA4)', async () => {
  const 더러운 = `실패 ${비밀들.join(' ')} AIzaSyA1234567890abcdef ya29.a0AfH6SMBxyz12345 sk-short user@host 192.168.0.12 /opt/synk-worker/claude-slots-lock/slot-1 ~/.ssh/synk_worker %USERPROFILE%\\x`;
  const handlers = {
    'auto-check-health': () => ({ ok: true, summary: 더러운 }),
    'worker-wake': () => ({ ok: false, error: 더러운 }),
    'worker-check-health': () => { throw new Error(더러운); },
  };
  for (const action of Object.keys(handlers)) {
    const r = await 조종석.안전명령실행({ id: action, action }, { env: { NODE_TEST_CONTEXT: '1' }, handlers, clock: 시계 });
    const 글 = `${r.resultSummary} ${r.errorSummary}`;
    assert.ok(글.trim().length > 0);
    새지않음(글);
    assert.ok(!서버가막을꼴.test(글), `서버가 막을 꼴이 남았다: ${글}`);
    assert.ok(!/192\.168|\.ssh|USERPROFILE|AIza|ya29/.test(글), 글);
  }
  const 판 = 조종석.스냅샷짓기({ fuel: { providers: [{ id: 'claude', label: 'Claude', note: 더러운 }], expiringCredits: [] }, servers: [{ id: 'synk-auto-1', summary: 더러운 }],
    commandUpdates: [{ id: 'c', status: 'failed', errorSummary: 더러운 }], clock: 시계 });
  새지않음(판.snapshot); assert.ok(!서버가막을꼴.test(JSON.stringify(판.snapshot)));
});

test('15. 조종석 2단계 sync — 명령 수령 → 실행 → 결과 회신, 이미 실행한 명령은 다시 돌리지 않는다(UUID 명령 · 실제 서버 정규화 통과, GA4)', async (t) => {
  const 폴더 = 임시(t);
  const env = { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 };
  const { normalizeOpsCockpitSync } = await import(require('node:url').pathToFileURL(path.join(__dirname, '..', 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company', 'ops-cockpit.mjs')).href);
  const [C1, C2, C3, C4] = ['1', '2', '3', '4'].map((n) => `c0c0c0c0-0000-4000-8000-00000000000${n}`);
  const 받은 = []; const 명령 = [
    { id: C1, action: 'auto-run-collect' }, { id: C2, action: 'worker-stop' }, { id: C3, action: 'refresh-fuel' }, { id: C4, action: 'format-disk' },
  ];
  let 대기 = [...명령];
  const connect = async () => ({ post: async (경로, 몸) => {
    받은.push({ 경로, 몸: JSON.parse(JSON.stringify(몸)) });
    if (경로 === '/api/logout') return { ok: true };
    assert.equal(경로, '/api/ops-cockpit/sync');
    const pendingCommands = 대기; 대기 = [];
    return { ok: true, stored: true, pendingCommands };
  } });
  const 실행됨 = [];
  const handlers = {
    'auto-run-collect': () => { 실행됨.push('auto-run-collect'); return { ok: true, summary: '수집을 시작했어요. started' }; },
    'worker-stop': () => { 실행됨.push('worker-stop'); return { ok: false, busy: true }; },
  };
  let 탐지 = 0;
  const 옵션 = { env, connect, dryRun: false, handlers, clock: 시계, boardFile: null, creditFn: () => ({ 임박: [{ 이름: 'yuho.test@example.com', 남은일: 1 }], 나머지: [] }),
    probeAuto: async () => { 탐지 += 1; return { status: 'running', summary: 'ok' }; }, probeWorker: async () => ({ status: 'busy', summary: '슬롯 2/8 사용', busySlots: 2, totalSlots: 8 }) };
  const r = await 조종석.동기화실행(옵션);
  assert.equal(r.ok, true, JSON.stringify(r));
  const syncs = 받은.filter((x) => x.경로 === '/api/ops-cockpit/sync');
  assert.equal(syncs.length, 2);
  assert.deepEqual(syncs[0].몸.commandUpdates, []);
  assert.deepEqual(syncs[0].몸.servers.map((s) => [s.id, s.state, s.slotsBusy ?? null, s.slotsTotal ?? null]), [['synk-auto-1', 'online', null, null], ['synk-worker-1', 'busy', 2, 8]]);
  assert.deepEqual(syncs[0].몸.fuel.expiringCredits, [{ alias: '무료 크레딧 #1', provider: 'claude', daysLeft: 1, status: 'danger', note: 'Claude 무료 크레딧, 1일 남음(곧 만료)' }]);
  const 갱신 = Object.fromEntries(syncs[1].몸.commandUpdates.map((x) => [x.id, x]));
  assert.equal(갱신[C1].status, 'done'); assert.match(갱신[C1].resultSummary, /수집을 시작/);
  assert.equal(갱신[C2].status, 'failed'); assert.equal(갱신[C2].errorSummary, '실행 중인 작업 슬롯이 있어 서버를 끄지 않았어요.');
  assert.equal(갱신[C3].status, 'done'); assert.match(갱신[C3].resultSummary, /연료통을 새로 읽었어요/);
  assert.equal(갱신[C4].status, 'failed'); assert.equal(갱신[C4].errorSummary, '허용되지 않은 제어 명령이에요.');
  // 두 판 모두 실제 회사 서버 정규화(normalizeOpsCockpitSync)를 400 없이 통과한다
  for (const x of syncs) assert.doesNotThrow(() => normalizeOpsCockpitSync(x.몸, { now: 고정시각.getTime() + 60_000 }), JSON.stringify(x.몸.commandUpdates));
  assert.deepEqual(normalizeOpsCockpitSync(syncs[1].몸, { now: 고정시각.getTime() + 60_000 }).commandUpdates.map((x) => x.id).sort(), [C1, C2, C3, C4]);
  assert.deepEqual(실행됨, ['auto-run-collect', 'worker-stop']);
  assert.equal(탐지, 2, '서버 명령 뒤에는 상태를 다시 본다');
  새지않음(받은); assert.ok(!서버가막을꼴.test(JSON.stringify(syncs.map((x) => x.몸))));
  assert.ok(받은.some((x) => x.경로 === '/api/logout'));
  // 서버가 같은 명령을 다시 내려도(응답 유실 등) 다시 실행하지 않는다
  대기 = [{ id: C1, action: 'auto-run-collect' }];
  const r2 = await 조종석.동기화실행(옵션);
  assert.equal(r2.ok, true); assert.deepEqual(실행됨, ['auto-run-collect', 'worker-stop']);
});

test('16. 조종석 두 번째 sync가 끊기면 실행 결과를 남겨 다음 회차 첫 sync에 회신한다 · 미리보기는 네트워크 0회', async (t) => {
  const 폴더 = 임시(t);
  const env = { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 };
  let 차례 = 0; const 몸들 = [];
  const connect = async () => ({ post: async (경로, 몸) => {
    if (경로 === '/api/logout') return { ok: true };
    차례 += 1; 몸들.push(JSON.parse(JSON.stringify(몸)));
    if (차례 === 1) return { ok: true, pendingCommands: [{ id: 'cmd-x', action: 'worker-wake' }] };
    if (차례 === 2) throw new Error('끊김');
    return { ok: true, pendingCommands: [] };
  } });
  const handlers = { 'worker-wake': () => ({ ok: true, summary: '32코어 작업 서버를 켰어요.' }) };
  const 옵션 = { env, connect, dryRun: false, handlers, clock: 시계, boardFile: null, creditFn: () => ({}), probeAuto: async () => ({ status: 'running' }), probeWorker: async () => ({ status: 'running' }) };
  const r1 = await 조종석.동기화실행(옵션);
  // 2차 회신 실패는 이번 회차 실패로 알린다(GD8 · 카본 D7) — second.ok === false는 그대로
  assert.equal(r1.second.ok, false); assert.equal(r1.ok, false); assert.equal(r1.secondFailed, true); assert.match(r1.error, /결과 회신/);
  const r2 = await 조종석.동기화실행(옵션);
  assert.equal(r2.ok, true);
  assert.deepEqual(몸들[2].commandUpdates.map((x) => [x.id, x.status]), [['cmd-x', 'done']]);
  let 망 = 0;
  const 미리 = await 조종석.동기화실행({ env, connect: async () => { 망 += 1; return {}; }, clock: 시계, boardFile: null });
  assert.equal(미리.sent, false); assert.equal(망, 0);
  assert.deepEqual(미리.snapshot.servers.map((s) => s.state), ['unknown', 'unknown']);
});

// ── 실제 회사 서버 정규화와의 호환(Wave 2 스키마 정합) ───────────────────────

const 회사폴더 = path.join(__dirname, '..', 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company');
const 서버모듈 = (이름) => import(require('node:url').pathToFileURL(path.join(회사폴더, 이름)).href);
const 서버열쇠표 = (이름, 상수) => {
  const m = fs.readFileSync(path.join(회사폴더, 이름), 'utf8').match(new RegExp(`const ${상수}=\\[([^\\]]*)\\]`));
  assert.ok(m, `${이름}에서 ${상수}를 찾지 못했다`);
  return m[1].split(',').map((x) => x.trim().replace(/^'|'$/g, ''));
};

test('17. 오리진 스냅샷이 실제 서버 normalizeOriginBoardSync를 그대로 통과한다(CARD_KEYS · order · 진행 상태 · UUID 결과)', async (t) => {
  const { normalizeOriginBoardSync } = await 서버모듈('origin-board.mjs');
  const { assertNoSecrets } = await 서버모듈('ops-cockpit.mjs');
  const 서버카드열쇠 = 서버열쇠표('origin-board.mjs', 'CARD_KEYS');
  assert.ok(오리진.서버카드키.every((k) => 서버카드열쇠.includes(k)), `PC 카드 열쇠가 서버 CARD_KEYS 밖에 있다: ${오리진.서버카드키.filter((k) => !서버카드열쇠.includes(k))}`);
  const 자리 = 오리진자리(t);
  자리.쓰기('261205-SHIFT-quote-calc', { 제목: `견적 계산기 ${비밀들[0]}`, 상태: '유호님께', 유호님: `보일 것: ${비밀들[2]} 확인`, 한문장: `요약 ${비밀들[1]} ${비밀들[3]}`, 차례: '2' });
  자리.쓰기('261205-LAB-quiz', { 제목: '퀴즈', 상태: '만드는중', 부서: 'LAB', 크기: '작음', 차례: '' });
  자리.쓰기('261205-PULSE-odd', { 제목: '상태가 이상한 장', 상태: '어딘가' });
  const did = 'abababab-1111-4111-8111-111111111111';
  오리진.지시로컬기록([{ id: did, dept: 'LAB', priority: '보통', title: '퀴즈 개선' }], { env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  fs.appendFileSync(path.join(자리.판, '261205-LAB-quiz.md'), `\n참고: [대표 지시 #${did.slice(0, 8)}]\n`, 'utf8');
  const r = 오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계,
    ackDirectiveIds: [did.toUpperCase(), 'not-a-uuid'],
    directiveUpdates: [{ id: 'cdcdcdcd-2222-4222-8222-222222222222', status: 'queued' }, { id: 'efefefef-3333-4333-8333-333333333333', status: 'done', linkedCardId: null }],
    actionResults: [{ actionId: 'ca-legacy', status: 'applied' }, { actionId: 'ca222222-2222-4222-8222-222222222222', status: 'weird', resultNote: '메모' }] });
  // 알 수 없는 상태의 장은 sync 전체를 막지 않게 빼고 경고로 남긴다
  assert.deepEqual(r.snapshot.cards.map((c) => c.id).sort(), ['261205-LAB-quiz', '261205-SHIFT-quote-calc']);
  assert.ok(r.warnings.some((w) => /card:261205-PULSE-odd/.test(w.source)));
  const quiz = r.snapshot.cards.find((c) => c.id === '261205-LAB-quiz');
  assert.equal(quiz.order, null);
  // 서버는 진행 4상태만 받고, linkedCardId가 없으면 열쇠를 빼며, actionResults는 UUID만
  assert.deepEqual(r.snapshot.directiveUpdates.find((u) => u.id === 'efefefef-3333-4333-8333-333333333333'), { id: 'efefefef-3333-4333-8333-333333333333', status: 'done' });
  assert.ok(!r.snapshot.directiveUpdates.some((u) => u.id.startsWith('cdcdcdcd')));
  assert.deepEqual(r.snapshot.actionResults, [{ actionId: 'ca222222-2222-4222-8222-222222222222', status: 'failed', resultNote: '메모' }]);
  const n = normalizeOriginBoardSync(r.snapshot, { now: 고정시각.getTime() });
  assert.equal(n.cards.length, 2);
  const 쇼 = n.cards.find((c) => c.id === '261205-SHIFT-quote-calc');
  assert.equal(쇼.order, 2); assert.equal(쇼.status, '유호님께'); assert.match(쇼.designFingerprint, /^[0-9a-f]{12}$/);
  assert.deepEqual(n.ackDirectiveIds, [did]);
  assert.ok(n.directiveUpdates.some((u) => u.id === did && u.linkedCardId === '261205-LAB-quiz'));
  // 마스킹을 거친 판은 서버 비밀값 방어선에도 걸리지 않는다
  assert.doesNotThrow(() => assertNoSecrets(r.snapshot));
  새지않음(r.snapshot);
  // dryRun 동기화 판도 그대로 통과한다
  const 미리 = await 오리진.동기화실행({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  assert.doesNotThrow(() => normalizeOriginBoardSync(미리.snapshot, { now: 고정시각.getTime() }));
});

test('18. 조종석 판이 실제 서버 assertNoSecrets · normalizeOpsCockpitSync를 그대로 통과한다(열쇠 · 상태 옮김 · 더러운 글)', async (t) => {
  const { normalizeOpsCockpitSync, assertNoSecrets } = await 서버모듈('ops-cockpit.mjs');
  assert.deepEqual([...조종석.서버열쇠.provider], 서버열쇠표('ops-cockpit.mjs', 'PROVIDER_KEYS'));
  assert.deepEqual([...조종석.서버열쇠.credit], 서버열쇠표('ops-cockpit.mjs', 'CREDIT_KEYS'));
  const 서버서버열쇠 = 서버열쇠표('ops-cockpit.mjs', 'SERVER_KEYS');
  assert.ok(조종석.서버열쇠.server.every((k) => 서버서버열쇠.includes(k)), `PC 서버 열쇠가 서버 SERVER_KEYS 밖에 있다`);
  assert.deepEqual([...조종석.서버열쇠.timer], 서버열쇠표('ops-cockpit.mjs', 'TIMER_KEYS'));
  const 폴더 = 임시(t);
  const 보드 = path.join(폴더, 'board.json');
  fs.writeFileSync(보드, JSON.stringify({ rows: [
    { service: 'claude', folder: 'claude-yuho', email: 'yuho.test@example.com', state: 'ok', live: { weekly: { usedPercent: 30 } } },
    { service: 'gpt', folder: 'gpt-yuho', email: 'g.yuho@example.com', state: 'ok', live: { weekly: { usedPercent: 90 } } },
    { service: 'gemini', folder: 'g', state: 'needs-login' },
  ] }), 'utf8');
  const 더러운 = `실패 ${비밀들.join(' ')} AIzaSyA1234567890abcdef ya29.a0AfH6SMBxyz12345 user@host 192.168.0.12 /home/synk/x file:///C:/x %LOCALAPPDATA%\\synk`;
  const env = { NODE_TEST_CONTEXT: '1' };
  const fuel = 조종석.연료통수집({ env, boardFile: 보드, clock: 시계, creditFn: () => ({ 임박: [{ 이름: 비밀들[0], 남은일: 2 }], 나머지: [] }) });
  const 상태들 = ['running', 'stopped', 'starting', 'stopping', 'idle', 'busy', 'unknown'];
  for (const 옛 of 상태들) {
    const servers = await 조종석.서버상태수집({ env, clock: 시계,
      probeAuto: async () => ({ status: 옛, summary: 더러운 }),
      probeWorker: async () => { throw new Error(더러운); } });
    const 판 = 조종석.스냅샷짓기({ fuel, servers, clock: 시계,
      commandUpdates: [{ id: '0a0a0a0a-1111-4111-8111-111111111111', status: 'failed', errorSummary: 더러운, startedAt: 고정시각.toISOString() }] }).snapshot;
    assert.doesNotThrow(() => assertNoSecrets(판), 옛);
    const n = normalizeOpsCockpitSync(판, { now: 고정시각.getTime() });
    assert.equal(n.servers[0].state, 조종석.서버상태옮김(옛));
    assert.equal(n.servers[1].state, 'unknown');
    assert.deepEqual(n.fuel.providers.map((p) => [p.alias, p.provider, p.status]), [['Claude', 'claude', 'ok'], ['GPT', 'gpt', 'low'], ['Gemini', 'gemini', 'empty']]);
    assert.equal(n.fuel.expiringCredits[0].daysLeft, 2);
    새지않음(판);
  }
  // 옛 꼴(status · summary · busySlots · totalSlots)이나 모르는 열쇠 · 모르는 서버가 섞여 들어와도 서버 꼴로만 옮긴다
  const 옛판 = 조종석.스냅샷짓기({ clock: 시계,
    fuel: { providers: [{ id: 'claude', label: 'Claude', totalAccounts: 2, activeAccounts: 1, remainingPct: 140, status: 'warn', note: 더러운 }], expiringCredits: [{ alias: 'x', provider: 'claude', status: 'danger', daysLeft: 3 }], creditError: 'e', collectedAt: 고정시각.toISOString() },
    servers: [{ id: 'synk-worker-1', label: '32코어', status: 'running', summary: 더러운, busySlots: 1, totalSlots: 8 }, { id: 'evil-1', status: 'running' }] }).snapshot;
  assert.doesNotThrow(() => assertNoSecrets(옛판));
  const 옛 = normalizeOpsCockpitSync(옛판, { now: 고정시각.getTime() });
  assert.deepEqual([옛.servers.length, 옛.servers[0].state, 옛.servers[0].slotsBusy, 옛.servers[0].slotsTotal], [1, 'online', 1, 8]);
  assert.deepEqual([옛.fuel.providers[0].status, 옛.fuel.providers[0].remainingPct], ['warn', 100]);
  // dryRun 미리보기 판도 그대로 통과한다
  const 미리 = await 조종석.동기화실행({ env, clock: 시계, boardFile: null });
  assert.doesNotThrow(() => normalizeOpsCockpitSync(assertNoSecrets(미리.snapshot), { now: 고정시각.getTime() }));
});

test('19. 오리진 받기: false(운영 사본용) — pullPending:false로 판만 올리고, 서버가 지시 · 카드 결정을 보내도 저장소를 고치지 않는다', async (t) => {
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261205-PULSE-reel', { 제목: '릴스 장', 상태: '유호님께', 부서: 'PULSE' });
  const 판앞 = fs.readFileSync(p, 'utf8'); const 요청앞 = fs.readFileSync(자리.요청, 'utf8');
  // 잘못 구현된(또는 옛) 서버가 pullPending:false를 무시하고 지시 · 카드 결정을 그대로 내려보낸다(GPT GA6)
  const 받은 = [];
  const 서버 = { 받은, connect: async () => ({ post: async (경로, 몸) => {
    받은.push({ 경로, 몸: JSON.parse(JSON.stringify(몸)) });
    if (경로 === '/api/logout') return { ok: true };
    return { ok: true, stored: true,
      pendingDirectives: [{ id: 'f0f0f0f0-1111-4111-8111-111111111111', dept: 'PULSE', priority: '높음', title: '릴스 더', body: '' }],
      pendingCardActions: [{ actionId: 'ca333333-3333-4333-8333-333333333333', cardId: '261205-PULSE-reel', decision: 'approve', designFingerprint: 지문(p) }] };
  } }) };
  const 부름 = [];
  const r = await 오리진.동기화실행({ env: 자리.env, repoRoot: 자리.뿌리, connect: 서버.connect, dryRun: false, clock: 시계, 받기: false,
    runBoardCli: (args) => { 부름.push(args); return { status: 0 }; } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.directives, null); assert.deepEqual(r.actionResults, []);
  assert.equal(fs.existsSync(path.join(자리.뿌리, 'local', 'synk', 'ops', 'origin-card-actions.jsonl')), false, '결정 로그도 쓰지 않는다');
  const syncs = 서버.받은.filter((x) => x.경로 === '/api/origin-board/sync');
  assert.equal(syncs.length, 1); assert.equal(syncs[0].몸.pullPending, false);
  assert.equal(부름.length, 0); assert.equal(fs.existsSync(자리.지시), false);
  assert.equal(fs.readFileSync(p, 'utf8'), 판앞); assert.equal(fs.readFileSync(자리.요청, 'utf8'), 요청앞);
  const { normalizeOriginBoardSync } = await 서버모듈('origin-board.mjs');
  assert.equal(normalizeOriginBoardSync(syncs[0].몸, { now: 고정시각.getTime() }).pullPending, false);
});

// ── 공식 교차 검수(ws-5pillars-backend-20261207) 회귀 — 오리진 ─────────────────────────────

const 잠깐 = (ms) => new Promise((r) => setTimeout(r, ms));
const 오리진상태 = (자리, 이름 = 'origin-ws-sync.json') => 오리진.상태읽기(path.join(자리.env.LOCALAPPDATA, 'synk', 'ops', 이름));
const 오리진동기 = (자리, 더 = {}) => 오리진.동기화실행({ env: 자리.env, repoRoot: 자리.뿌리, dryRun: false, clock: 시계, ...더 });

test('20. [카본 C1] 제어 문자 정규식은 ASCII 이스케이프만 쓰고(원시 양방향 제어문자 없음), 하이픈은 남기고 양방향 제어는 지운다', () => {
  // 시험 파일 자신도 원시 양방향 제어문자 · 원시 BOM 없이 ASCII 이스케이프만 쓴다(카본 A1 · A2)
  for (const 파일 of ['tools/lib/오리진워크스페이스동기.js', 'tools/lib/워크스페이스조종석동기.js', 'tools/lib/워크스페이스승인동기.js', 'tools/시안승인.js', 'tools/운영사본.js',
    'tools/오리진워크스페이스동기.js', 'tools/워크스페이스조종석동기.js', 'tests/워크스페이스5대동기.test.js', 'tests/워크스페이스승인동기.test.js']) {
    const 글 = fs.readFileSync(path.join(__dirname, '..', 파일), 'utf8');
    assert.ok(!/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/.test(글), `${파일}에 보이지 않는 원시 제어문자가 있다`);
  }
  assert.equal(오리진.제어.source, '[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f-\\u009f\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]');
  assert.equal(오리진.한줄('견적-계산기 2026-12-07 a‐b', 100), '견적-계산기 2026-12-07 a‐b', '하이픈(ASCII · 유니코드)은 지우지 않는다');
  assert.equal(오리진.한줄('앞\u202e뒤\u2066x\u2069\u200f', 100), '앞 뒤 x', '양방향 제어문자는 지운다');
});

test('21. [GC2] 지시로컬기록은 요청.md를 오리진RSI.잠그고(요청.md.lock) 안에서 읽고 쓴다 — 다른 프로세스가 잠근 채 덧붙인 줄을 덮어쓰지 않는다', async (t) => {
  const 자리 = 오리진자리(t);
  // 주입 잠금: 요청.md 경로와 5초 기다림으로 부르고, 그 안에서 쓴다
  const 부름 = [];
  const 요청잠금 = (f, ms, 일) => { 부름.push([f, ms]); const 앞 = fs.readFileSync(자리.요청, 'utf8'); const r = 일(); assert.notEqual(fs.readFileSync(자리.요청, 'utf8'), 앞, '잠금 안에서 썼다'); return r; };
  const r = 오리진.지시로컬기록([{ id: 'a1a1a1a1-1111-4111-8111-111111111111', dept: 'LAB', title: '잠금 시험' }], { env: 자리.env, repoRoot: 자리.뿌리, clock: 시계, 요청잠금 });
  // 대표지시.jsonl과 요청.md를 같은 잠금 묶음으로 잡는다(GB1)
  assert.deepEqual(부름, [[[자리.지시, 자리.요청], 5000]]); assert.equal(r.requestAdded.length, 1); assert.equal(r.jsonlAdded.length, 1);
  // 실제 경합: 자식 프로세스가 같은 잠금을 쥐고 0.6초 뒤 요청발행 줄을 덧붙인다 → 이쪽은 기다렸다가 그 줄 위에 덧붙인다
  const { spawn } = require('node:child_process');
  const RSI = path.join(__dirname, '..', 'tools', 'lib', '오리진RSI.js');
  const 자식글 = `const fs=require('fs');const R=require(${JSON.stringify(RSI)});const f=${JSON.stringify(자리.요청)};
R.잠그고(f,5000,()=>{process.stdout.write('LOCKED\\n');const t=fs.readFileSync(f,'utf8');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,600);fs.writeFileSync(f,t+'- [ ] 요청발행 자식 줄\\n');});`;
  const 자식 = spawn(process.execPath, ['-e', 자식글], { stdio: ['ignore', 'pipe', 'pipe'] });
  const 끝남 = new Promise((res) => 자식.on('close', res));
  await new Promise((res, rej) => { 자식.stdout.on('data', (d) => { if (String(d).includes('LOCKED')) res(); }); 자식.on('error', rej); 자식.on('close', () => res()); });
  const 시작 = Date.now();
  const r2 = 오리진.지시로컬기록([{ id: 'b2b2b2b2-2222-4222-8222-222222222222', dept: 'PATH', title: '경합 지시' }], { env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  assert.equal(await 끝남, 0);
  assert.ok(Date.now() - 시작 >= 300, '잠금이 풀릴 때까지 기다렸다');
  assert.deepEqual(r2.errors, []); assert.deepEqual(r2.requestAdded, ['b2b2b2b2-2222-4222-8222-222222222222']);
  const 글 = fs.readFileSync(자리.요청, 'utf8');
  assert.ok(글.includes('- [ ] 요청발행 자식 줄'), '다른 쪽이 잠금 안에서 쓴 줄을 덮지 않았다');
  assert.ok(글.includes('[대표 지시 #b2b2b2b2]') && 글.includes('[대표 지시 #a1a1a1a1]'));
  assert.equal(fs.existsSync(`${자리.요청}.lock`), false, '잠금 파일을 남기지 않는다');
});

test('22. [GC5] 설계 단계 결정은 이미 기획됨 · 만드는중 · 검수중 · 반영됨으로 넘어간 카드를 건드리지 않고 stale로 끝낸다(서버에는 stale_fingerprint)', async (t) => {
  const 자리 = 오리진자리(t);
  const 장들 = { 기획됨: 'p-planned', 만드는중: 'p-build', 검수중: 'p-review', 반영됨: 'p-done' };
  const 지문들 = {};
  for (const [상태, 이름] of Object.entries(장들)) 지문들[상태] = 지문(자리.쓰기(`261205-SHIFT-${이름}`, { 제목: 이름, 상태 }));
  const 부름 = [];
  let n = 0; const 새id = () => `c5000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const 결정 = [];
  for (const [상태, 이름] of Object.entries(장들)) for (const decision of ['approve', 'hold', 'revise']) {
    결정.push({ actionId: 새id(), cardId: `261205-SHIFT-${이름}`, decision, designFingerprint: 지문들[상태], note: '늦게 온 의견', 상태 });
  }
  const 결과 = await 오리진.카드결정반영(결정, { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그, runBoardCli: (a) => { 부름.push(a); return { status: 0 }; } });
  assert.equal(부름.length, 0, '이미 넘어간 카드에는 오리진판을 부르지 않는다');
  // 4상태 × 3결정 = 12건이 하나도 빠지지 않고 각자 stale로 돌아온다(GPT GA7)
  assert.equal(결과.length, 12);
  assert.deepEqual(결과.map((x) => x.actionId), 결정.map((x) => x.actionId));
  for (const x of 결정) assert.equal(결과.find((y) => y.actionId === x.actionId)?.status, 'stale', `${x.상태} ${x.decision}`);
  for (const [상태, 이름] of Object.entries(장들)) assert.equal(판도구.장불러오기(path.join(자리.판, `261205-SHIFT-${이름}.md`)).머리.상태, 상태);
  // 서버 회신 꼴로는 stale_fingerprint(서버 ORIGIN_ACTION_RESULTS 안)
  const 판 = 오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계, actionResults: 결과 });
  assert.ok(판.snapshot.actionResults.every((x) => x.status === 'stale_fingerprint'));
  // 유호님께 · 설계중에서는 그대로 받는다
  assert.deepEqual(오리진.결정받는상태, { approve: ['유호님께'], hold: ['유호님께', '설계중'], revise: ['유호님께', '설계중'] });
  const p = 자리.쓰기('261205-SHIFT-ready', { 제목: '올라온 장', 상태: '유호님께' });
  const 됨 = await 오리진.카드결정반영([{ actionId: 새id(), cardId: '261205-SHIFT-ready', decision: 'hold', designFingerprint: 지문(p) }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그, runBoardCli: (a) => { 부름.push(a); return { status: 0 }; } });
  assert.equal(됨[0].status, 'applied'); assert.equal(부름.length, 1);
});

test('23. [GC7] 판 폴더가 없거나 장을 읽지 못하면 boardReadable:false — 동기화는 로그인 · cards:[] 업로드 없이 멈춘다', async (t) => {
  const 자리 = 오리진자리(t);
  자리.쓰기('261205-SHIFT-keep', { 제목: '지킬 장', 상태: '만드는중' });
  // ① 정상 판은 읽힌다
  assert.equal(오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 }).boardReadable, true);
  // ② 장 하나를 읽을 수 없다 — OS · 권한(root · Windows)과 상관없이 그 장의 읽기에 EACCES를 결정적으로 주입한다(카본 A3 · GPT GA5)
  const 깨진 = 자리.쓰기('261205-SHIFT-broken', { 제목: '못 읽는 장', 상태: '설계중' });
  const 원래읽기 = fs.readFileSync;
  let 주입 = 0;
  t.mock.method(fs, 'readFileSync', function (f, ...나머지) {
    if (path.resolve(String(f)) === path.resolve(깨진)) { 주입 += 1; throw Object.assign(new Error(`EACCES: permission denied, open '${f}'`), { code: 'EACCES', errno: -13 }); }
    return 원래읽기.call(this, f, ...나머지);
  });
  const 깨짐 = 오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  assert.equal(깨짐.boardReadable, false); assert.deepEqual(깨짐.snapshot.cards, []); assert.ok(깨짐.warnings.some((w) => w.source === 'board'));
  let 연결 = 0;
  const 서버 = 가짜오리진서버();
  const connect = async (o) => { 연결 += 1; return 서버.connect(o); };
  const r1 = await 오리진동기(자리, { connect });
  assert.deepEqual([r1.ok, r1.sent, r1.boardReadable], [false, false, false]); assert.match(r1.error, /판을 읽지 못해/);
  assert.equal(연결, 0); assert.equal(서버.동기수(), 0, '빈 cards를 올리지 않는다');
  assert.equal((await 오리진.동기화실행({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 })).boardReadable, false, '미리보기도 알린다');
  assert.ok(주입 >= 3, `EACCES가 실제로 주입됐다(${주입}회)`);
  assert.ok(깨짐.warnings.find((w) => w.source === 'board').error.includes('EACCES'), JSON.stringify(깨짐.warnings));
  // ③ 판 폴더가 아예 없다
  fs.rmSync(자리.판, { recursive: true, force: true });
  const 없음 = 오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  assert.equal(없음.boardReadable, false); assert.match(없음.warnings[0].error, /판 폴더가 없어요/);
  const r2 = await 오리진동기(자리, { connect });
  assert.equal(r2.ok, false); assert.equal(연결, 0); assert.equal(서버.동기수(), 0);
  // 비차단 길도 같다
  const r3 = await 오리진.비차단동기화({ env: 자리.env, repoRoot: 자리.뿌리, connect, clock: 시계, 시간제한ms: 2000 });
  assert.equal(r3.ok, false); assert.equal(서버.동기수(), 0);
});

test('24. [GC8 · GB6 · 카본 B1] 두 번째(회신) sync는 pullPending:false — 그 사이 새로 온 지시는 잠기지 않고 다음 회차 첫 sync에 받는다', async (t) => {
  const 자리 = 오리진자리(t);
  const 첫지시 = { id: 'd8d8d8d8-1111-4111-8111-111111111111', dept: 'LAB', priority: '보통', title: '첫 지시' };
  const 사이지시 = { id: 'e8e8e8e8-2222-4222-8222-222222222222', dept: 'PATH', priority: '높음', title: '사이에 온 지시' };
  const 서버 = 가짜오리진서버({ directives: [첫지시] });
  const 원래 = 서버.connect;
  let 차례 = 0;
  const connect = async (o) => { const ws = await 원래(o); return { post: async (경로, 몸) => {
    if (경로 === '/api/origin-board/sync' && ++차례 === 2) 서버.상태.directives.push({ ...사이지시, dispatchedAt: null, status: 'queued' });   // 두 요청 사이에 새 지시
    return ws.post(경로, 몸);
  } }; };
  const r1 = await 오리진동기(자리, { connect });
  assert.equal(r1.ok, true, JSON.stringify(r1));
  const syncs = () => 서버.받은.filter((x) => x.경로 === '/api/origin-board/sync');
  assert.equal(syncs()[1].몸.pullPending, false);
  const 사이 = 서버.상태.directives.find((d) => d.id === 사이지시.id);
  assert.equal(사이.dispatchedAt, null, '회신 전용 sync는 새 지시에 dispatchedAt을 찍지 않는다');
  assert.ok(!fs.readFileSync(자리.요청, 'utf8').includes('#e8e8e8e8'));
  const r2 = await 오리진동기(자리, { connect });
  assert.equal(r2.ok, true); assert.deepEqual(r2.directives.recorded, [사이지시.id]);
  assert.ok(fs.readFileSync(자리.요청, 'utf8').includes('[대표 지시 #e8e8e8e8]'));
});

test('24-2. [카본 B1] 실제 createOriginBoardService.sync — ACK 전 같은 지시 · 결정을 다시 내려도 로컬 반영은 한 번뿐이다', async (t) => {
  const { createOriginBoardService } = await 서버모듈('origin-board.mjs');
  const { Store } = await 서버모듈('store.mjs');
  const 저장폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-origin-store-'));
  const store = new Store(저장폴더);
  t.after(() => {
    try { store.close(); } finally { fs.rmSync(저장폴더, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
  });
  const service = createOriginBoardService({ store, clock: () => 고정시각.toISOString() });
  const admin = store.createUser({ email: 'origin-admin@example.test', name: 'Admin', role: 'admin' });
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261205-ACADEMY-real', { 제목: '실서버 장', 상태: '유호님께', 부서: 'ACADEMY' });
  // 첫 sync로 판을 올린 뒤 관리자가 지시 · 카드 결정을 남긴다
  let 잃을차례 = new Set();
  let 차례 = 0;
  const connect = async () => ({ post: async (경로, 몸) => {
    if (경로 === '/api/logout') return { ok: true };
    차례 += 1;
    const r = JSON.parse(JSON.stringify(service.sync(admin, JSON.parse(JSON.stringify(몸)))));
    if (잃을차례.has(차례)) throw new Error('응답 유실');
    return r;
  } });
  assert.equal((await 오리진동기(자리, { connect, runBoardCli: () => ({ status: 0 }) })).ok, true);
  const 지시 = service.createDirective(admin, { dept: 'ACADEMY', title: '실서버 지시', priority: '보통' }).directive;
  const 결정 = service.decideCard(admin, { cardId: '261205-ACADEMY-real', designFingerprint: 지문(p), decision: 'revise', note: '실서버 의견' }).action;
  const 부름 = [];
  const runBoardCli = (args) => { 부름.push(args); return { status: 0 }; };
  // 1회차: 반영은 했지만 두 번째(회신) 응답을 잃는다 → ACK 전이라 서버는 다음 회차에도 같은 지시 · 결정을 다시 내린다
  잃을차례 = new Set([차례 + 2]);
  const r1 = await 오리진동기(자리, { connect, runBoardCli });
  assert.equal(r1.ok, false); assert.equal(r1.secondFailed, true); assert.equal(r1.second.ok, false);
  잃을차례 = new Set([차례 + 1]);   // 2회차 첫 응답도 잃는다(서버는 처리)
  const r2 = await 오리진동기(자리, { connect, runBoardCli });
  assert.equal(r2.ok, false);
  잃을차례 = new Set();
  const r3 = await 오리진동기(자리, { connect, runBoardCli });
  assert.equal(r3.ok, true, JSON.stringify(r3));
  assert.equal(부름.length, 1, '카드 결정은 한 번만 반영한다');
  assert.equal(fs.readFileSync(자리.지시, 'utf8').trim().split('\n').filter((l) => l.includes(지시.id)).length, 1);
  assert.equal(fs.readFileSync(자리.요청, 'utf8').split(`#${지시.id.slice(0, 8)}`).length - 1, 1);
  const 뒤 = service.workspace(admin);
  assert.equal(JSON.stringify(뒤).includes('"status":"queued"'), false, '지시는 ACK로 synced가 됐다');
  assert.ok(JSON.stringify(뒤).includes(결정.actionId) && JSON.stringify(뒤).includes('"appliedStatus":"applied"'), '카드 결정 결과가 서버에 회신됐다');
  // 더 내릴 것이 없다
  const 마지막 = service.sync(admin, { ...오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, 생성ms: 고정시각.getTime() + 60_000 }).snapshot });
  assert.deepEqual([마지막.pendingDirectives.length, 마지막.pendingCardActions.length], [0, 0]);
});

test('25. [GC11 · GPT GB6 · GA8] 결정 로그를 판 반영 전에 in_progress로 남기고, 판의 [결정 #전체id 지문] 기록으로만 반영 여부를 확인한다', async (t) => {
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261205-SHIFT-log', { 제목: '로그 장', 상태: '설계중' });
  const fp = 지문(p);
  const id = 'f1100000-0000-4000-8000-000000000001';
  const 결정 = { actionId: id, cardId: '261205-SHIFT-log', decision: 'revise', designFingerprint: fp, note: '버튼을 키워 주세요' };
  // 실제 판에 직접 반영하되, 반영 직후 결과 로그를 잃은 것처럼 로그에서 결과 줄을 지운다(in_progress만 남김)
  const r1 = await 오리진.카드결정반영([결정], { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그 });
  assert.equal(r1[0].status, 'applied', JSON.stringify(r1));
  const 로그줄 = fs.readFileSync(자리.로그, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(로그줄.map((x) => x.status), ['in_progress', 'applied'], '판을 고치기 전에 in_progress를 먼저 남긴다');
  fs.writeFileSync(자리.로그, `${JSON.stringify(로그줄[0])}\n`, 'utf8');
  const 표식 = 오리진.결정기록(id, fp);
  assert.equal(표식, `[결정 #${id} 지문 ${fp}]`, '전체 actionId와 결정한 설계 지문');
  assert.equal(fs.readFileSync(p, 'utf8').split(표식).length - 1, 1);
  const r2 = await 오리진.카드결정반영([결정], { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그 });
  assert.equal(r2[0].status, 'applied'); assert.match(r2[0].resultNote, /판 기록으로 확인/);
  assert.equal(fs.readFileSync(p, 'utf8').split(표식).length - 1, 1, '같은 의견을 두 줄 남기지 않는다');
  // 로그가 통째로 사라져도 판의 결정 기록으로 막는다
  fs.rmSync(자리.로그);
  const r3 = await 오리진.카드결정반영([결정], { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그 });
  assert.equal(r3[0].status, 'applied'); assert.equal(fs.readFileSync(p, 'utf8').split(표식).length - 1, 1);
  // GB6: in_progress만 남은 보류 결정 — 카드가 보류여도 판에 그 결정 기록이 없으면 「반영됨」으로 추측하지 않는다(stale)
  const q = 자리.쓰기('261205-SHIFT-held', { 제목: '보류된 장', 상태: '보류' });
  const hid = 'f1100000-0000-4000-8000-000000000002';
  fs.appendFileSync(자리.로그, `${JSON.stringify({ actionId: hid, status: 'in_progress', cardId: '261205-SHIFT-held', decision: 'hold' })}\n`);
  const 부름 = [];
  const r4 = await 오리진.카드결정반영([{ actionId: hid, cardId: '261205-SHIFT-held', decision: 'hold', designFingerprint: 지문(q) }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그, runBoardCli: (a) => { 부름.push(a); return { status: 0 }; } });
  assert.equal(r4[0].status, 'stale'); assert.equal(부름.length, 0);
  // 판에 그 결정의 기록(전체 id)이 있으면 applied로 닫고 다시 부르지 않는다
  const hid2 = 'f1100000-0000-4000-8000-000000000003';
  자리.쓰기('261205-SHIFT-held2', { 제목: '보류된 장 둘', 상태: '보류', 기록: [`- 2026-12-07 12:00 유호님 · 워크스페이스: 보류 — 글: 워크스페이스 보류: 잠시 ${오리진.결정기록(hid2, 'abcdefabcdef')}`] });
  fs.appendFileSync(자리.로그, `${JSON.stringify({ actionId: hid2, status: 'in_progress', cardId: '261205-SHIFT-held2', decision: 'hold' })}\n`);
  // 결정은 판 기록과 같은 지문을 싣는다(GD2 — 다른 지문 표식은 반영으로 보지 않는다)
  const r5 = await 오리진.카드결정반영([{ actionId: hid2, cardId: '261205-SHIFT-held2', decision: 'hold', designFingerprint: 'abcdefabcdef' }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그, runBoardCli: (a) => { 부름.push(a); return { status: 0 }; } });
  assert.equal(r5[0].status, 'applied'); assert.match(r5[0].resultNote, /판 기록으로 확인/); assert.equal(부름.length, 0);
  // GA8: 판 CLI가 불리는 바로 그 순간 디스크 로그에 이 결정의 in_progress가 이미 적혀 있다
  const r = 자리.쓰기('261205-SHIFT-cli', { 제목: '승인 장', 상태: '유호님께' });
  const aid = 'f1100000-0000-4000-8000-000000000004';
  const 그순간 = [];
  const r6 = await 오리진.카드결정반영([{ actionId: aid, cardId: '261205-SHIFT-cli', decision: 'approve', designFingerprint: 지문(r) }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그, runBoardCli: () => {
      그순간.push(fs.readFileSync(자리.로그, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((x) => x.actionId === aid));
      return { status: 0 };
    } });
  assert.equal(r6[0].status, 'applied');
  assert.equal(그순간.length, 1);
  assert.deepEqual(그순간[0].map((x) => x.status), ['in_progress'], 'CLI 호출 순간 in_progress만 디스크에 있다');
  assert.equal(그순간[0][0].designFingerprint, 지문(r));
});

test('25-2. [카본 B1 · GPT GB7] in_progress 로그를 쓰지 못하면 판을 고치지 않고 failed로 확정하지도 않는다 — 경고만 남기고 다음 회차에 재시도', async (t) => {
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261205-SHIFT-nolog', { 제목: '로그 못 쓰는 장', 상태: '유호님께' });
  const 판앞 = fs.readFileSync(p, 'utf8');
  // 로그 자리에 폴더를 두어 쓰기가 실패하게 만든다(읽기는 EISDIR이라 jsonl읽기가 던지지 않게 빈 로그로 시작 → 쓰기 단계에서만 실패)
  const 로그 = path.join(자리.뿌리, 'local', 'ro', 'origin-card-actions.jsonl');
  fs.mkdirSync(path.dirname(로그), { recursive: true });
  const 원래 = fs.writeFileSync;
  t.mock.method(fs, 'writeFileSync', function (f, ...나머지) {
    if (String(f).startsWith(`${로그}.`)) throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
    return 원래.call(this, f, ...나머지);
  });
  const 부름 = []; const 경고들 = [];
  const aid = 'b1b1b1b1-0000-4000-8000-000000000001';
  const 결과 = await 오리진.카드결정반영([{ actionId: aid, cardId: '261205-SHIFT-nolog', decision: 'approve', designFingerprint: 지문(p) },
    { actionId: 'b1b1b1b1-0000-4000-8000-000000000002', cardId: '261205-SHIFT-nolog', decision: 'hold', designFingerprint: 지문(p), note: 'x' }],
  { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 로그, runBoardCli: (a) => { 부름.push(a); return { status: 0 }; }, 경고들 });
  assert.deepEqual(결과, [], 'failed로 회신하지 않는다(서버가 다시 내려보낸다)');
  assert.equal(부름.length, 0, '판 CLI를 부르지 않는다');
  assert.equal(fs.readFileSync(p, 'utf8'), 판앞);
  assert.equal(경고들.length, 2); assert.match(경고들[0].error, /결정 로그를 쓰지 못해/);
  // 동기화 길: actionResults에 싣지 않고 actionWarnings로만 알린다
  const 서버 = 가짜오리진서버({ cardActions: [{ actionId: aid, cardId: '261205-SHIFT-nolog', decision: 'approve', designFingerprint: 지문(p) }] });
  const r = await 오리진동기(자리, { connect: 서버.connect, actionLogFile: 로그, runBoardCli: (a) => { 부름.push(a); return { status: 0 }; } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.actionResults, []); assert.equal(r.actionWarnings.length, 1);
  assert.equal(서버.상태.actions[0].appliedStatus, undefined, '서버에 실패로 닫지 않았다');
  assert.equal(부름.length, 0);
});

test('26. [GC12 · GB2] directiveUpdates 상한 200에서 이미 보고한 done보다 진행 중(planned · building · reviewing) 지시를 먼저 싣는다', (t) => {
  const 자리 = 오리진자리(t);
  const u = (i, status) => ({ id: `${String(i).padStart(8, '0')}-0000-4000-8000-000000000000`, status });
  const 끝난 = Array.from({ length: 250 }, (_, i) => u(i + 1, 'done'));
  const 진행 = [u(900, 'planned'), u(901, 'building'), u(902, 'reviewing')];
  const 보고됨 = Object.fromEntries(끝난.map((x) => [x.id, '2026-12-06T00:00:00.000Z']));
  const r = 오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계, directiveUpdates: [...끝난, ...진행], reportedDone: 보고됨 });
  assert.equal(r.snapshot.directiveUpdates.length, 200);
  for (const x of 진행) assert.ok(r.snapshot.directiveUpdates.some((y) => y.id === x.id && y.status === x.status), x.status);
  assert.equal(r.snapshot.directiveUpdates.filter((x) => x.status === 'done').length, 197);
  assert.deepEqual(오리진.지시갱신고르기([u(1, 'done'), u(2, 'building')], 1, { [u(1).id]: 'x' }).map((x) => x.status), ['building']);
  // 미보고 새 done은 진행보다 먼저다(GB2)
  assert.deepEqual(오리진.지시갱신고르기([u(1, 'done'), u(2, 'building')], 1).map((x) => x.status), ['done']);
});

test('27. [카본 C2] 첫 응답 직후 마감에 걸려도 서버가 내준 지시를 retryDirectives에 먼저 남겨 다음 회차에 기록한다', async (t) => {
  const 자리 = 오리진자리(t);
  const did = 'c2c2c2c2-1111-4111-8111-111111111111';
  let 차례 = 0;
  const 마감 = new AbortController();
  const connect = async () => ({ post: async (경로) => {
    if (경로 === '/api/logout') return { ok: true };
    차례 += 1;
    // 첫 응답이 오는 순간 마감이 지난다(서버는 이미 dispatchedAt을 찍었다)
    if (차례 === 1) { 마감.abort(); return { ok: true, pendingDirectives: [{ id: did, dept: 'LAB', priority: '보통', title: '마감 시험' }], pendingCardActions: [] }; }
    return { ok: true, pendingDirectives: [], pendingCardActions: [] };
  } });
  const r1 = await 오리진동기(자리, { connect, signal: 마감.signal });
  assert.equal(r1.timeout, true); assert.equal(r1.단계, '첫 응답 뒤');
  assert.deepEqual(오리진상태(자리).retryDirectives.map((x) => x.directiveId), [did]);
  assert.equal(fs.existsSync(자리.지시), false, '마감 뒤에는 기록하지 않았다');
  const r2 = await 오리진동기(자리, { connect });
  assert.equal(r2.ok, true); assert.deepEqual(r2.directives.recorded, [did]);
  assert.deepEqual(오리진상태(자리).retryDirectives, []);
});

test('28. [카본 C3 · C4] actionId · ackDirectiveIds는 UUID 소문자로 맞추고, { env, repoRoot }만 준 시험 호출도 실제 판에 반영한다', async (t) => {
  const 자리 = 오리진자리(t);
  const 파일 = path.join(자리.env.LOCALAPPDATA, 'synk', 'ops', 'origin-ws-sync.json');
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  fs.writeFileSync(파일, JSON.stringify({ ackDirectiveIds: ['AAAAAAAA-1111-4111-8111-111111111111', 'aaaaaaaa-1111-4111-8111-111111111111', 'not-uuid'],
    actionResults: [{ actionId: 'BBBBBBBB-2222-4222-8222-222222222222', status: 'applied' }, { actionId: 'act-legacy', status: 'failed' }] }));
  const s = 오리진.상태읽기(파일);
  assert.deepEqual(s.ackDirectiveIds, ['aaaaaaaa-1111-4111-8111-111111111111']);
  assert.deepEqual(s.actionResults.map((x) => x.actionId), ['bbbbbbbb-2222-4222-8222-222222222222'], '보낼 수 없는 결과는 남기지 않는다');
  assert.equal(오리진.결정정리({ actionId: 'act-1', cardId: 'x', decision: 'hold' }), null);
  assert.equal(오리진.결정정리({ actionId: 'CCCCCCCC-3333-4333-8333-333333333333', cardId: 'x', decision: 'hold' }).actionId, 'cccccccc-3333-4333-8333-333333333333');
  // 카본 C4: boardDir 없이 repoRoot만 줘도(시험 자리) 그 저장소의 판을 실제로 고친다
  const p = 자리.쓰기('261205-SHIFT-cfour', { 제목: 'C4 장', 상태: '설계중' });
  const r = await 오리진.카드결정반영([{ actionId: 'C4C4C4C4-0000-4000-8000-000000000001', cardId: '261205-SHIFT-cfour', decision: 'hold', designFingerprint: 지문(p), note: 'C4' }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그 });
  assert.deepEqual(r.map((x) => [x.actionId, x.status]), [['c4c4c4c4-0000-4000-8000-000000000001', 'applied']], JSON.stringify(r));
  assert.equal(판도구.장불러오기(p).머리.상태, '보류');
  // 저장소도 판도 주지 않은 시험 호출은 여전히 막는다
  await assert.rejects(() => 오리진.카드결정반영([], { env: 자리.env, actionLogFile: 자리.로그 }), /TEST_NO_REPO/);
});

test('29. [GC6 · 카본 D4 · GPT GB1 · GA2] 운영상태폴더를 주면 ws-origin-sync.json · ws-cockpit-sync.json을 그 폴더에 쓰고, 운영사본.js는 오리진 현황판을 부르지 않는다', async (t) => {
  const 자리 = 오리진자리(t);
  자리.쓰기('261205-SHIFT-ops', { 제목: '운영 장', 상태: '만드는중' });
  const 운영 = path.join(자리.뿌리, 'ops-state');
  const env = { NODE_TEST_CONTEXT: '1' };   // LOCALAPPDATA 없음 — 운영상태폴더가 없으면 TEST_NO_STATE_DIR로 막힌다
  const 서버 = 가짜오리진서버();
  const r = await 오리진.비차단동기화({ env, repoRoot: 자리.뿌리, connect: 서버.connect, 운영상태폴더: 운영, 받기: false, clock: 시계 });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(fs.existsSync(path.join(운영, 'ws-origin-sync.json')));
  const 조 = await 조종석.비차단동기화({ env, connect: async () => ({ post: async () => ({ ok: true, pendingCommands: [] }) }), 운영상태폴더: 운영, boardFile: null, clock: 시계 });
  assert.equal(조.ok, true, JSON.stringify(조));
  assert.ok(fs.existsSync(path.join(운영, 'ws-cockpit-sync.json')));
  // 운영사본.js: 오리진 현황판 동기화(카드 올림 + 지시 · 결재 받기)는 작업본의 tools/오리진워크스페이스동기.js --실행 전용이다(GPT GB1 · GA2).
  // 운영 사본은 승인동기 · 조종석동기만 부른다
  const 글 = fs.readFileSync(path.join(__dirname, '..', 'tools', '운영사본.js'), 'utf8');
  const 코드 = 글.split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');
  assert.ok(!/오리진워크스페이스동기/.test(코드), '운영사본.js 코드는 오리진 동기화 모듈을 부르지 않는다');
  assert.ok(!/워크스페이스\.오리진\s*=/.test(코드));
  assert.ok(코드.includes("require('./lib/워크스페이스승인동기.js').비차단동기화("), '승인동기는 그대로 부른다');
  // 조종석동기는 10초 안에 명령을 받지 않고(명령받기: false) 명령 전용 뒤 프로세스를 띄운다(카본 C1 · GPT GD2)
  assert.ok(코드.includes("덧동기('./lib/워크스페이스조종석동기.js', { 명령받기: false, 뒤로명령기동: true })"), '조종석동기는 명령받기: false · 뒤로명령기동: true로 부른다');
  assert.match(코드, /const 덧동기 = async \(모듈, 더 = \{\}\) => \{[\s\S]*?비차단동기화\(\{[^}]*\.\.\.더 \}\)/, '덧동기 옵션이 비차단동기화까지 전달된다');
});

// ── 공식 교차 검수 회귀 — 조종석 ────────────────────────────────────────────

test('30. [GD5 · 카본 D1] Number(null) === 0 버그 — null · 빈 값은 0%나 D-0으로 바뀌지 않는다', (t) => {
  assert.equal(조종석.숫자읽기(null), null); assert.equal(조종석.숫자읽기(undefined), null); assert.equal(조종석.숫자읽기(''), null);
  assert.equal(조종석.숫자읽기('x'), null); assert.equal(조종석.숫자읽기(0), 0); assert.equal(조종석.숫자읽기('12.5'), 12.5);
  const 지금 = 고정시각.getTime();
  assert.equal(조종석.남은비율({ live: { weekly: { usedPercent: null }, remainingPercent: null } }, 지금), null, 'usedPercent null은 100%가 아니다');
  assert.equal(조종석.남은비율({ live: { weekly: { usedPercent: null } }, remainingPercent: 40 }, 지금), 40);
  assert.equal(조종석.남은비율({ live: { weekly: { usedPercent: '' } } }, 지금), null);
  const 폴더 = 임시(t);
  const 보드 = path.join(폴더, 'board.json');
  fs.writeFileSync(보드, JSON.stringify({ rows: [{ service: 'claude', state: 'ok', live: { weekly: { usedPercent: null }, remainingPercent: null } }] }));
  const f = 조종석.연료통수집({ env: { NODE_TEST_CONTEXT: '1' }, boardFile: 보드, clock: 시계,
    creditFn: () => ({ 임박: [{ 남은일: null }, { 남은일: '' }, { 남은일: undefined }, { 남은일: 5 }], 나머지: [] }) });
  const 클 = f.providers.find((p) => p.id === 'claude');
  assert.equal(클.remainingPct, null); assert.equal(클.status, 'ok', '모르는 잔량은 empty가 아니다');
  assert.deepEqual(f.expiringCredits.map((c) => [c.daysLeft, c.status]), [[5, 'warn']], 'null 남은일은 daysLeft 0(danger)이 되지 않는다');
});

test('31. [카본 D6] UTF-8 BOM이 붙은 구독 보드도 읽는다(\\uFEFF 이스케이프)', (t) => {
  const 폴더 = 임시(t);
  const 보드 = path.join(폴더, 'board.json');
  fs.writeFileSync(보드, `\ufeff${JSON.stringify({ rows: [{ service: 'gpt', state: 'ok', live: { weekly: { usedPercent: 10 } } }] })}`, 'utf8');
  const r = 조종석.연료통수집({ env: { NODE_TEST_CONTEXT: '1' }, boardFile: 보드, clock: 시계 });
  assert.deepEqual([r.providers.find((p) => p.id === 'gpt').status, r.providers.find((p) => p.id === 'gpt').remainingPct], ['ok', 90]);
  assert.ok(fs.readFileSync(path.join(__dirname, '..', 'tools', 'lib', '워크스페이스조종석동기.js'), 'utf8').includes(".replace(/^\\uFEFF/, '')"));
});

test('32. [GD2 · 카본 D2] 원격 · 도구 실행은 비동기 spawn — 이벤트 루프를 막지 않고 timeoutMs · signal에 자식을 정리한다(10초 비차단 마감이 실제로 작동)', async (t) => {
  assert.ok(!/spawnSync/.test(fs.readFileSync(path.join(__dirname, '..', 'tools', 'lib', '워크스페이스조종석동기.js'), 'utf8')), 'spawnSync를 쓰지 않는다');
  // 이벤트 루프가 도는 동안 자식이 시간 초과로 정리된다
  let 틱 = 0; const 타이머 = setInterval(() => { 틱 += 1; }, 20);
  const 시작 = Date.now();
  const r = await 조종석.프로세스실행(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { timeoutMs: 300 });
  clearInterval(타이머);
  assert.equal(r.timedOut, true); assert.equal(r.code, null);
  assert.ok(Date.now() - 시작 < 5000); assert.ok(틱 >= 3, `이벤트 루프가 막히지 않았다(틱 ${틱})`);
  // signal 중단
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 150);
  const a = await 조종석.프로세스실행(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { signal: ac.signal, timeoutMs: 20_000 });
  assert.equal(a.aborted, true);
  const 미리 = new AbortController(); 미리.abort();
  assert.equal((await 조종석.프로세스실행(process.execPath, ['-e', ''], { signal: 미리.signal })).notStarted, true);
  // 정상 종료 · 표준 입력
  const ok = await 조종석.프로세스실행(process.execPath, ['-e', 'process.stdin.pipe(process.stdout)'], { input: 'hello', timeoutMs: 10_000 });
  assert.deepEqual([ok.code, ok.stdout], [0, 'hello']);
  // 비차단동기화: 오래 걸리는 도구 명령도 마감 안에 돌아오고 자식은 죽는다
  const 폴더 = 임시(t);
  let 자식결과 = null;
  const 도구실행 = async (repoRoot, 인자들, o) => { o.onBeforeExecute?.(); 자식결과 = 조종석.프로세스실행(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], o); return 자식결과; };
  도구실행.알림직접 = true;
  const connect = async () => ({ post: async (경로) => (경로 === '/api/logout' ? { ok: true } : { ok: true, pendingCommands: [{ id: 'slow-1', action: 'worker-check-health' }] }) });
  const 시작2 = Date.now();
  // 비차단동기화 기본값은 명령받기: false(R4-P2-3) — 여기서는 직접 실행 경로의 마감을 보려고 명령받기: true를 밝혀 넘긴다
  const nb = await 조종석.비차단동기화({ env: { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 }, connect, 도구실행, 시간제한ms: 600, 명령받기: true, boardFile: null, clock: 시계,
    probeAuto: async () => ({ status: 'running' }), probeWorker: async () => ({ status: 'running' }) });
  assert.ok(Date.now() - 시작2 < 3000, '마감 안에 돌아온다');
  assert.equal(nb.ok, false);
  // 돌아온 즉시 OS 잠금이 이미 풀려 있다(r4) — 다음 호출이 BUSY로 막히지 않고, Windows에서 열린 잠금 파일 때문에 폴더 삭제가 EPERM으로 실패하지 않는다
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const 다시 = OS잠금(path.join(폴더, 'synk', 'ops', 'ws-cockpit-sync.lock.sqlite'), { 기다림ms: 0 });
  assert.ok(!다시.busy, '비차단동기화가 돌아온 뒤 잠금을 곧바로 다시 잡을 수 있다');
  다시.풀기();
  const 끝 = await 자식결과;
  assert.ok(끝.aborted || 끝.timedOut, JSON.stringify(끝));
  fs.rmSync(폴더, { recursive: true, force: true });
  assert.ok(!fs.existsSync(폴더), '임시 폴더를 바로 지울 수 있다');
});

test('33. [GD4] 조종석 두 번째(결과 회신) sync는 pullCommands:false — 그 사이 들어온 새 명령 B는 잠기지 않고 다음 회차에 실행된다', async (t) => {
  const 폴더 = 임시(t);
  const env = { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 };
  const 명령 = [{ id: 'A', action: 'refresh-fuel', dispatchedAt: null, done: false }];
  const 몸들 = [];
  const connect = async () => ({ post: async (경로, 몸) => {
    if (경로 === '/api/logout') return { ok: true };
    몸들.push(JSON.parse(JSON.stringify(몸)));
    for (const u of 몸.commandUpdates || []) { const c = 명령.find((x) => x.id === u.id); if (c) c.done = true; }
    if (몸들.length === 2 && !명령.some((x) => x.id === 'B')) 명령.push({ id: 'B', action: 'refresh-fuel', dispatchedAt: null, done: false });
    if (몸.pullCommands === false) return { ok: true, pendingCommands: [] };
    const 보낼 = 명령.filter((x) => !x.done);
    보낼.forEach((x) => { x.dispatchedAt = x.dispatchedAt || 'now'; });
    return { ok: true, pendingCommands: 보낼.map(({ id, action }) => ({ id, action })) };
  } });
  const 옵션 = { env, connect, dryRun: false, clock: 시계, boardFile: null, creditFn: () => ({}) };
  const r1 = await 조종석.동기화실행(옵션);
  assert.equal(r1.ok, true, JSON.stringify(r1));
  assert.equal(몸들[1].pullCommands, false); assert.equal(몸들[0].pullCommands, undefined);
  assert.equal(명령.find((x) => x.id === 'B').dispatchedAt, null, '회신 전용 sync는 B를 내려보내지 않는다');
  const r2 = await 조종석.동기화실행(옵션);
  assert.deepEqual(r2.executed.map((x) => [x.id, x.status]), [['B', 'done']]);
});

test('34. [카본 D3 · GD7] 실제 실행 직전(onBeforeExecute)에만 done을 남긴다 — 주소 조회 같은 사전 단계에서 마감에 걸린 명령은 다음 회차에 다시 실행된다', async (t) => {
  const 폴더 = 임시(t);
  const env = { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 };
  const 상태 = () => JSON.parse(fs.readFileSync(path.join(폴더, 'synk', 'ops', 'ws-cockpit-sync.json'), 'utf8'));
  let 느림 = true; const 실행됨 = []; let 진입 = 0;
  const ac = new AbortController();
  const 원격실행 = async (대상, o) => {
    진입 += 1;
    if (느림) { ac.abort(); await 잠깐(50); }   // 주소 조회 도중 마감이 온다
    if (o.signal?.aborted) return { code: null, aborted: true, notStarted: true, stdout: '', stderr: '' };
    o.onBeforeExecute?.(); 실행됨.push(대상);
    return { code: 0, stdout: 'started', stderr: '' };
  };
  원격실행.알림직접 = true;
  const connect = async () => ({ post: async (경로, 몸) => (경로 === '/api/logout' ? { ok: true }
    : { ok: true, pendingCommands: (몸.commandUpdates || []).some((u) => u.id === 'run-1') || 몸.pullCommands === false ? [] : [{ id: 'run-1', action: 'auto-run-collect' }] }) });
  const 옵션 = { env, connect, 원격실행, boardFile: null, clock: 시계, probeAuto: async () => ({ status: 'running' }), probeWorker: async () => ({ status: 'running' }) };
  const r1 = await 조종석.동기화실행({ ...옵션, dryRun: false, signal: ac.signal });
  assert.equal(r1.ok, false); assert.equal(r1.timeout, true); assert.equal(진입, 1, '명령 실행 단계까지 갔다');
  assert.deepEqual(실행됨, [], '마감 뒤에 원격 명령을 띄우지 않았다');
  assert.equal(상태().done['run-1'], undefined, '실행하지 않은 명령은 done에 남기지 않는다');
  assert.deepEqual(상태().updates, []);
  느림 = false;
  const r2 = await 조종석.동기화실행({ ...옵션, dryRun: false });
  assert.equal(r2.ok, true, JSON.stringify(r2)); assert.deepEqual(실행됨, ['auto']);
  assert.ok(상태().done['run-1']);
  // onBeforeExecute는 실행 직전에 done과 실패 폴백 결과를 함께 남긴다(실행 중 끊겨도 같은 명령을 다시 돌리지 않는다)
  const 기록 = [];
  const 끊김 = async (대상, o) => { o.onBeforeExecute(); 기록.push(JSON.parse(JSON.stringify(상태()))); throw new Error('PC가 꺼짐'); };
  끊김.알림직접 = true;
  const connect2 = async () => ({ post: async (경로, 몸) => (경로 === '/api/logout' ? { ok: true } : { ok: true, pendingCommands: 몸.pullCommands === false ? [] : [{ id: 'run-2', action: 'auto-check-health' }] }) });
  await 조종석.동기화실행({ ...옵션, dryRun: false, connect: connect2, 원격실행: 끊김 });
  assert.ok(기록[0].done['run-2']); assert.equal(기록[0].updates.find((u) => u.id === 'run-2').status, 'failed');
  // 안전명령실행: 이미 중단된 signal이면 시작하지 않고 aborted
  const 끝난신호 = new AbortController(); 끝난신호.abort();
  let 알림 = 0;
  const 중단 = await 조종석.안전명령실행({ id: 'x', action: 'auto-check-health' }, { env, 원격실행, signal: 끝난신호.signal, onBeforeExecute: () => { 알림 += 1; } });
  assert.deepEqual([중단.status, 중단.aborted, 중단.started, 알림], ['failed', true, false, 0]);
});

test('35. [카본 D5 · GD9] 시험 자리에서 worker-check-health · worker-wake는 원격실행만 주입해도 실제 일꾼서버.js를 띄우지 않는다 — 도구실행 주입으로만 연다', async () => {
  const env = { NODE_TEST_CONTEXT: '1' };
  const 원격실행 = async () => { throw new Error('부르면 안 된다'); };
  for (const action of ['worker-check-health', 'worker-wake']) {
    const r = await 조종석.안전명령실행({ id: action, action }, { env, 원격실행, clock: 시계 });
    assert.equal(r.status, 'failed'); assert.equal(r.errorSummary, 조종석.시험막음글);
  }
  const 부름 = [];
  const 도구실행 = async (repoRoot, 인자들, o) => { 부름.push(인자들.map((a) => path.basename(a))); return { code: 0, stdout: '켜짐', stderr: '' }; };
  const 깸 = await 조종석.안전명령실행({ id: 'w', action: 'worker-wake' }, { env, 도구실행, clock: 시계 });
  const 봄 = await 조종석.안전명령실행({ id: 'h', action: 'worker-check-health' }, { env, 도구실행, clock: 시계 });
  assert.deepEqual([깸.status, 봄.status], ['done', 'done']);
  assert.deepEqual(부름, [['일꾼서버.js', '--켜기'], ['일꾼서버.js']]);
  // 원격 명령(auto-*, worker-stop)은 도구실행만으로는 열리지 않는다
  assert.equal((await 조종석.안전명령실행({ id: 's', action: 'worker-stop' }, { env, 도구실행 })).errorSummary, 조종석.시험막음글);
});

test('36. [GD10] 미리보기에서 한쪽 탐지기만 주입하면 빠진 쪽은 기본 GCE · SSH 탐지기 대신 「미리보기」 스텁이다', async () => {
  let 불림 = 0;
  const r = await 조종석.동기화실행({ env: { NODE_TEST_CONTEXT: '1' }, clock: 시계, boardFile: null, probeWorker: async () => { 불림 += 1; return { status: 'idle', busySlots: 0, totalSlots: 8 }; } });
  assert.equal(r.sent, false); assert.equal(불림, 1);
  const [자동, 일꾼] = r.snapshot.servers;
  assert.deepEqual([자동.id, 자동.state, 자동.message], ['synk-auto-1', 'unknown', '미리보기에서는 서버를 보지 않았어요.']);
  assert.equal(일꾼.state, 'idle');
  const r2 = await 조종석.동기화실행({ env: { NODE_TEST_CONTEXT: '1' }, clock: 시계, boardFile: null, probeAuto: async () => ({ status: 'running' }) });
  assert.deepEqual([r2.snapshot.servers[1].state, r2.snapshot.servers[1].message], ['unknown', '미리보기에서는 서버를 보지 않았어요.']);
});

test('37. [GD8 · 카본 D7] 2차 회신 실패는 결과 ok:false · secondFailed와 CLI 안내 · 종료 코드 1로 드러난다', async (t) => {
  const 줄 = [];
  const 실패 = { ok: false, sent: true, secondFailed: true, bytes: 10, second: { ok: false, error: '끊김' }, error: '결과 회신(두 번째 동기화)이 실패했어요: 끊김', executed: [{ action: 'worker-wake', status: 'done', resultSummary: '켰어요' }] };
  assert.equal(await 조종석CLI.main(['--실행'], { out: (s) => 줄.push(s), 동기화: async () => 실패 }), 1);
  assert.match(줄[0], /2차 회신 실패: 끊김/); assert.match(줄[0], /명령 worker-wake: done/);
  assert.equal(await 조종석CLI.main(['--실행'], { out: () => {}, 동기화: async () => ({ ok: true, sent: true, bytes: 1 }) }), 0);
  // 1차는 됐지만 2차 응답이 ok:false(예: 409)여도 실패로 본다
  const 폴더 = 임시(t);
  let 차례 = 0;
  const connect = async () => ({ post: async (경로) => {
    if (경로 === '/api/logout') return { ok: true };
    차례 += 1;
    return 차례 === 1 ? { ok: true, pendingCommands: [{ id: 'z', action: 'refresh-fuel' }] } : { ok: false, reason: 'STALE' };
  } });
  const r = await 조종석.동기화실행({ env: { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 }, connect, dryRun: false, boardFile: null, clock: 시계 });
  assert.equal(r.ok, false); assert.equal(r.secondFailed, true); assert.equal(r.second.ok, false);
  assert.equal(await 조종석CLI.main(['--실행'], { out: () => {}, 동기화: async () => r }), 1, '실제 2차 실패 결과도 CLI 종료 코드 1');
});

test('38. [GC7 · GC8] 오리진 CLI는 판을 못 읽은 회차와 2차 회신 실패를 사람 글로 알린다', async () => {
  const 줄 = [];
  assert.equal(await 오리진CLI.main(['--실행'], { out: (s) => 줄.push(s), 동기화: async () => ({ ok: false, sent: false, boardReadable: false, error: '오리진 판을 읽지 못해 현황판을 올리지 않았어요: 오리진 판 폴더가 없어요.' }) }), 1);
  assert.match(줄[0], /판을 읽지 못해 현황판을 올리지 않았어요\(기존 카드는 그대로예요\)/);
  // 2차 회신 실패는 종료 코드 1이다(GD4) — ok가 참으로 와도 second.ok:false면 실패로 본다
  assert.equal(await 오리진CLI.main(['--실행'], { out: (s) => 줄.push(s), 동기화: async () => ({ ok: true, sent: true, counts: { cards: 1 }, bytes: 1, second: { ok: false, error: '끊김' } }) }), 1);
  assert.match(줄[1], /2차 회신 실패: 끊김/);
  assert.equal(await 오리진CLI.main(['--실행'], { out: (s) => 줄.push(s), 동기화: async () => ({ ok: false, secondFailed: true, sent: true, counts: { cards: 1 }, bytes: 1, second: { ok: false, error: '끊김' }, error: '결과 회신(두 번째 동기화)이 실패했어요: 끊김' }) }), 1);
  assert.match(줄[2], /2차 회신 실패: 끊김/); assert.ok(!/실패: 결과 회신/.test(줄[2]), '같은 실패를 두 번 적지 않는다');
  assert.equal(await 오리진CLI.main(['--실행'], { out: (s) => 줄.push(s), 동기화: async () => ({ ok: true, sent: true, counts: { cards: 1 }, bytes: 1, second: { ok: true } }) }), 0);
});

// ── 2차 교차 검수(ws-5pillars-pcsync-r2-20261207) 회귀 — 오리진 ───────────────────────────────

test('39. [GPT GB2] 카드 summary에 한 문장 · 만들 것 · 하지 않을 것 · 완료 조건 · 재는 값을 마스킹해 600자 안에 담는다(서버 정규화 통과)', async (t) => {
  const { normalizeOriginBoardSync, ORIGIN_BOARD_LIMITS } = await 서버모듈('origin-board.mjs');
  assert.equal(오리진.한도.summary, ORIGIN_BOARD_LIMITS.summary);
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261207-SHIFT-summary', { 제목: '요약 장', 상태: '유호님께', 한문장: `견적을 1분 안에 ${비밀들[0]}` });
  const 글 = fs.readFileSync(p, 'utf8').replace('- 화면', `- 견적 화면 ${비밀들[3]}`).replace('- [ ] 된다', '- [ ] 강의 견적이 1분 안에 나온다\n- [ ] 오류 0건');
  fs.writeFileSync(p, 글, 'utf8');
  const c = 오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 }).snapshot.cards[0];
  const 줄 = c.summary.split('\n');
  assert.match(줄[0], /^견적을 1분 안에 \[가림\]/);
  assert.ok(줄.some((l) => l.startsWith('만들 것: - 견적 화면 [가림]')), c.summary);
  assert.ok(줄.some((l) => l.startsWith('하지 않을 것: ')));
  assert.ok(줄.some((l) => l === '완료 조건: - [ ] 강의 견적이 1분 안에 나온다 - [ ] 오류 0건'), c.summary);
  assert.ok(줄.some((l) => l.startsWith('재는 값: ')));
  새지않음(c.summary);
  // 아주 긴 설계도 600자 안에서 자르고, 서버 정규화를 통과한다
  fs.writeFileSync(p, 글.replace('- 없음', `- ${'아주 긴 제외 항목 '.repeat(120)}`), 'utf8');
  const 긴 = 오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  assert.ok(긴.snapshot.cards[0].summary.length <= 600, String(긴.snapshot.cards[0].summary.length));
  assert.doesNotThrow(() => normalizeOriginBoardSync(긴.snapshot, { now: 고정시각.getTime() }));
});

test('40. [GPT GB4] 요청.md 신부서 6키 — 그 절이 있으면 그 절, 없으면 수집기 옛 키 호환 절(MARKETING → PULSE · ACADEMY → LAB · LIFE → PATH), 둘 다 없으면 새 절', (t) => {
  const 자리 = 오리진자리(t);
  assert.deepEqual({ ...오리진.새키옛키() }, { ...require('../tools/수집/오리진원천수집.js').새키옛키 }, '수집기의 새키옛키를 그대로 쓴다');
  const id = (n) => `4b4b4b4${n}-0000-4000-8000-00000000000${n}`;
  const 지시 = [
    { id: id(1), dept: 'MARKETING', title: '마케팅 지시' }, { id: id(2), dept: 'ACADEMY', title: '아카데미 지시' }, { id: id(3), dept: 'LIFE', title: '라이프 지시' },
    { id: id(4), dept: 'SHIFT', title: '시프트 지시' }, { id: id(5), dept: '전체', title: '전체 지시' },
  ];
  const r = 오리진.지시로컬기록(지시, { env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  assert.deepEqual(r.errors, []);
  const 글 = fs.readFileSync(자리.요청, 'utf8');
  const 절 = (이름) => { const a = 글.indexOf(`## ${이름}\n`); if (a < 0) return null; const b = 글.indexOf('\n## ', a + 3); return 글.slice(a, b < 0 ? undefined : b); };
  assert.ok(절('PULSE').includes('#4b4b4b41] (보통) 마케팅 지시'), 절('PULSE'));
  assert.ok(절('LAB').includes('아카데미 지시')); assert.ok(절('PATH').includes('라이프 지시')); assert.ok(절('SHIFT').includes('시프트 지시'));
  assert.ok(절('전체').includes('전체 지시'));
  for (const 새 of ['MARKETING', 'ACADEMY', 'LIFE']) assert.equal(절(새), null, `${새} 절을 새로 만들지 않는다`);
  // 수집기의 요청초점이 옛 키 절을 곧바로 읽는다
  const 수집 = require('../tools/수집/오리진원천수집.js');
  assert.ok(수집.요청초점(글, 'MARKETING').some((x) => x.includes('마케팅 지시')), JSON.stringify(수집.요청초점(글, 'MARKETING')));
  assert.ok(수집.요청초점(글, 'ACADEMY').some((x) => x.includes('아카데미 지시')));
  assert.ok(수집.요청초점(글, 'LIFE').some((x) => x.includes('라이프 지시')));
  // 신부서 절이 이미 있으면 그 절이 먼저다 · 옛 키 절도 없으면 새 절을 만든다
  assert.equal(오리진.요청절고르기('# 요청\n\n## MARKETING\n\n## PULSE\n', 'MARKETING'), 'MARKETING');
  assert.equal(오리진.요청절고르기('# 요청\n\n## LAB\n', 'ARTIST'), 'ARTIST');
  assert.equal(오리진.요청절고르기('# 요청\n\n## PULSE\n', 'CONTENTS'), 'PULSE');
  assert.equal(오리진.요청절고르기('', '모르는부서'), '전체');
});

test('41. [GPT GB5] reportedDone — 진행 → 미보고 새 done → 이미 보고한 done 순으로 200건을 채우고, 보낸 done은 상태 파일에 기록한다(최근 10000건)', async (t) => {
  const 자리 = 오리진자리(t);
  const u = (i, status) => ({ id: `${String(i).padStart(8, '0')}-0000-4000-8000-000000000000`, status });
  const 옛 = Array.from({ length: 250 }, (_, i) => u(i + 1, 'done'));
  const 새 = [u(800, 'done'), u(801, 'done')];
  const 진행 = [u(900, 'building')];
  const 보고됨 = Object.fromEntries(옛.map((x) => [x.id, '2026-12-06T00:00:00.000Z']));
  const r = 오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계, directiveUpdates: [...옛, ...새, ...진행], reportedDone: 보고됨 });
  const ids = r.snapshot.directiveUpdates.map((x) => x.id);
  assert.equal(ids.length, 200);
  assert.deepEqual(ids.slice(0, 3), [새[0].id, 새[1].id, 진행[0].id], '미보고 done 전환이 앞선 완료 지시 · 진행 지시에 밀리지 않는다(GB2)');
  // 동기화가 성공하면 보낸 done id를 reportedDone에 남긴다
  const did = 'a5a5a5a5-1111-4111-8111-111111111111';
  오리진.지시로컬기록([{ id: did, dept: 'LAB', title: '끝난 지시' }], { env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  자리.쓰기('261207-LAB-done', { 제목: '끝난 장', 상태: '반영됨', 부서: 'LAB', 덧: `[대표 지시 #${did.slice(0, 8)}]` });
  const 서버 = 가짜오리진서버();
  const s1 = await 오리진동기(자리, { connect: 서버.connect });
  assert.equal(s1.ok, true, JSON.stringify(s1));
  assert.ok(오리진상태(자리).reportedDone[did], '보낸 done을 기록했다');
  // 10000건만 남긴다(GC6 · C5에서 1000 → 10000)
  const 많이 = Object.fromEntries(Array.from({ length: 10100 }, (_, i) => [`${String(i).padStart(8, '0')}-1111-4111-8111-111111111111`, new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString()]));
  assert.equal(Object.keys(오리진.보고됨정리(많이)).length, 10000);
});

test('42. [카본 B2] 지시진행찾기는 서버 cardId 규칙에 맞는 장 id만 linkedCardId로 싣는다', () => {
  const did = 'b2b2b2b2-9999-4999-8999-999999999999';
  const 장 = (id, 상태) => ({ id, 머리: { 상태 }, 줄들: [{ 글: `[대표 지시 #${did.slice(0, 8)}]` }] });
  assert.deepEqual(오리진.지시진행찾기([{ directiveId: did }], [장('나쁜 id/../x', '검수중')]), []);
  assert.deepEqual(오리진.지시진행찾기([{ directiveId: did }], [장('나쁜 id', '반영됨'), 장('261207-LAB-ok', '설계중')]),
    [{ id: did, status: 'planned', linkedCardId: '261207-LAB-ok' }]);
});

test('43. [카본 B3] 오리진판 실행기는 비동기 spawn — 이벤트 루프를 막지 않고, signal에 자식을 정리하며, 직접 반영과 같은 기록 줄을 쓴다', async (t) => {
  assert.ok(!/spawnSync/.test(fs.readFileSync(path.join(__dirname, '..', 'tools', 'lib', '오리진워크스페이스동기.js'), 'utf8')), 'spawnSync를 쓰지 않는다');
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261207-SHIFT-spawn', { 제목: '실행기 장', 상태: '설계중' });
  const run = 오리진.기본보드실행({ 저장소: 자리.뿌리, 판: 자리.판, env: { ...process.env, ...자리.env } });
  let 틱 = 0; const 타이머 = setInterval(() => { 틱 += 1; }, 10);
  const 약속 = run(['적기', '261207-SHIFT-spawn', '--누가', 오리진.누가, '--글', '실행기 의견 [결정 #x]']);
  assert.ok(약속 instanceof Promise);
  const r = await 약속;
  clearInterval(타이머);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(틱 >= 1, `이벤트 루프가 돌았다(틱 ${틱})`);
  const CLI줄 = fs.readFileSync(p, 'utf8').split('\n').find((l) => l.includes('실행기 의견'));
  // 직접 반영이 쓴 줄과 모양(시각 뒤)이 같다
  const q = 자리.쓰기('261207-SHIFT-direct', { 제목: '직접 장', 상태: '설계중' });
  await 오리진.카드결정반영([{ actionId: 'b3b3b3b3-0000-4000-8000-000000000001', cardId: '261207-SHIFT-direct', decision: 'revise', designFingerprint: 지문(q), note: '실행기 의견' }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그 });
  const 직접줄 = fs.readFileSync(q, 'utf8').split('\n').find((l) => l.includes('실행기 의견'));
  const 꼴 = (l) => l.replace(/^- \d{4}-\d\d-\d\d \d\d:\d\d /, '').replace(/ \[결정 #.*\]$/, '');
  assert.equal(꼴(직접줄), `${오리진.누가}: 적음 — 워크스페이스 수정 의견: 실행기 의견`);
  assert.equal(꼴(CLI줄), `${오리진.누가}: 적음 — 실행기 의견`);
  // signal 중단 · 시작 전 중단
  const 미리 = new AbortController(); 미리.abort();
  assert.equal((await run(['보기'], { signal: 미리.signal })).notStarted, true);
  // 끝나지 않는 가짜 오리진판.js(저장소의 tools/오리진판.js를 먼저 쓴다) — 중단하면 곧바로 aborted로 돌아오고 자식도 죽는다
  const 느린저장소 = 임시(t);
  fs.mkdirSync(path.join(느린저장소, 'tools'), { recursive: true });
  const pid파일 = path.join(느린저장소, 'pid.txt');
  // pid 파일은 임시 파일에 쓰고 rename으로 바꿔 끼운다 — 시험이 빈 파일을 읽어 pid 0으로 보지 않게(A2)
  const pid임시 = `${pid파일}.tmp`;
  fs.writeFileSync(path.join(느린저장소, 'tools', '오리진판.js'), `const fs = require('fs'); fs.writeFileSync(${JSON.stringify(pid임시)}, String(process.pid)); fs.renameSync(${JSON.stringify(pid임시)}, ${JSON.stringify(pid파일)}); setInterval(() => {}, 1000);\n`);
  const ac = new AbortController();
  const 느린 = 오리진.기본보드실행({ 저장소: 느린저장소, 판: 자리.판, env: { ...process.env, ...자리.env } });
  const 약속2 = 느린(['보기'], { signal: ac.signal, timeoutMs: 20_000 });
  for (let i = 0; i < 200 && !fs.existsSync(pid파일); i++) await 잠깐(25);
  assert.ok(fs.existsSync(pid파일), '자식이 떴다');
  const 시작 = Date.now();
  ac.abort();
  const a = await 약속2;
  assert.equal(a.aborted, true, JSON.stringify(a)); assert.equal(a.status, null); assert.ok(!a.notStarted, '시작한 뒤 중단');
  assert.ok(Date.now() - 시작 < 2000, '중단하면 곧바로 돌아온다');
  const pid = Number(fs.readFileSync(pid파일, 'utf8'));
  assert.ok(Number.isInteger(pid) && pid > 0, `pid 파일이 온전하다(${pid})`);
  let 살아있음 = true;
  for (let i = 0; i < 80 && 살아있음; i++) { try { process.kill(pid, 0); await 잠깐(25); } catch { 살아있음 = false; } }
  assert.equal(살아있음, false, '중단한 자식 프로세스를 정리했다');
});

test('44. [GPT GB3] 보류 · 수정 의견 직접 반영은 오리진판.js와 같은 장 잠금 안에서 상태 · 지문을 다시 대조한다', async (t) => {
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261207-SHIFT-lock', { 제목: '잠금 장', 상태: '유호님께' });
  const fp = 지문(p);
  const 잠금 = path.join(자리.판, '.261207-SHIFT-lock.md.lock');
  // ① 다른 회차(오리진판.js)가 장 잠금을 쥐고 있으면 기다리다 못 잡고 — 결과를 확정하지 않고 경고로 넘긴다(다음 회차에 다시)
  fs.writeFileSync(잠금, 'pid 1 오리진판');
  const 경고들 = [];
  const 시작 = Date.now();
  const r1 = await 오리진.카드결정반영([{ actionId: '44444444-0000-4000-8000-000000000001', cardId: '261207-SHIFT-lock', decision: 'hold', designFingerprint: fp, note: '잠시' }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그, 경고들 });
  assert.deepEqual(r1, []); assert.equal(경고들.length, 1); assert.ok(Date.now() - 시작 >= 4000, '오리진판 잠금 기다림(5초)을 지킨다');
  assert.equal(판도구.장불러오기(p).머리.상태, '유호님께');
  fs.rmSync(잠금);
  // ② 잠금을 풀면 다음 회차가 반영한다
  const r2 = await 오리진.카드결정반영([{ actionId: '44444444-0000-4000-8000-000000000001', cardId: '261207-SHIFT-lock', decision: 'hold', designFingerprint: fp, note: '잠시' }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그 });
  assert.equal(r2[0].status, 'applied'); assert.equal(판도구.장불러오기(p).머리.상태, '보류');
  // ③ 잠금 안 재대조 — 바깥 확인 뒤 설계가 바뀌었거나 상태가 넘어갔으면 쓰지 않는다
  const q = 자리.쓰기('261207-SHIFT-recheck', { 제목: '재대조 장', 상태: '설계중' });
  const a = { actionId: '44444444-0000-4000-8000-000000000002', cardId: '261207-SHIFT-recheck', decision: 'revise', designFingerprint: 지문(q), note: '의견' };
  fs.writeFileSync(q, fs.readFileSync(q, 'utf8').replace('- 화면', '- 바뀐 화면'));
  const 앞 = fs.readFileSync(q, 'utf8');
  assert.equal(오리진.판직접반영(q, a, { 지금ms: () => 고정시각.getTime() }).status, 'stale_fingerprint');
  fs.writeFileSync(q, 앞.replace('- 상태: 설계중', '- 상태: 만드는중'));
  assert.equal(오리진.판직접반영(q, { ...a, designFingerprint: 지문(q) }, { 지금ms: () => 고정시각.getTime() }).status, 'stale');
  assert.equal(fs.existsSync(path.join(자리.판, '.261207-SHIFT-recheck.md.lock')), false);
  // 줄끝(CRLF) · BOM을 지킨다
  const crlf = 자리.쓰기('261207-SHIFT-crlf', { 제목: 'CRLF 장', 상태: '설계중' });
  fs.writeFileSync(crlf, `\uFEFF${fs.readFileSync(crlf, 'utf8').replace(/\n/g, '\r\n')}`);
  const c = 오리진.판직접반영(crlf, { actionId: '44444444-0000-4000-8000-000000000003', cardId: '261207-SHIFT-crlf', decision: 'hold', designFingerprint: 지문(crlf), note: 'CRLF' }, { 지금ms: () => 고정시각.getTime() });
  assert.equal(c.status, 'applied');
  const 글 = fs.readFileSync(crlf, 'utf8');
  assert.ok(글.startsWith('\uFEFF')); assert.ok(!/[^\r]\n/.test(글), 'LF만 있는 줄이 없다');
  assert.equal(판도구.장불러오기(crlf).머리.상태, '보류');
  assert.ok(글.includes('- 2026-12-07 12:00 유호님 · 워크스페이스: 보류 — 글: 워크스페이스 보류: CRLF [결정 #44444444-0000-4000-8000-000000000003 지문 '));
});

test('45. [GPT GA1] 첫 수령 응답 유실 → ACK 없이 재요청 → 같은 지시 · 결정 재전달 → 로컬 기록 · 판 CLI는 한 번뿐', async (t) => {
  const { createOriginBoardService } = await 서버모듈('origin-board.mjs');
  const { Store } = await 서버모듈('store.mjs');
  const 저장폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-origin-ga1-'));
  const store = new Store(저장폴더);
  t.after(() => { try { store.close(); } finally { fs.rmSync(저장폴더, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } });
  let 지금 = 고정시각.getTime();
  const service = createOriginBoardService({ store, clock: () => new Date(지금).toISOString() });
  const admin = store.createUser({ email: 'origin-ga1@example.test', name: 'Admin', role: 'admin' });
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261207-ACADEMY-ga1', { 제목: 'GA1 장', 상태: '유호님께', 부서: 'ACADEMY' });
  let 차례 = 0; let 잃을 = 0;
  const connect = async () => ({ post: async (경로, 몸) => {
    if (경로 === '/api/logout') return { ok: true };
    차례 += 1;
    const r = JSON.parse(JSON.stringify(service.sync(admin, JSON.parse(JSON.stringify(몸)))));
    if (차례 === 잃을) throw new Error('응답 유실');
    return r;
  } });
  const 시계2 = () => new Date(지금);
  assert.equal((await 오리진동기(자리, { connect, clock: 시계2, runBoardCli: () => ({ status: 0 }) })).ok, true);
  const 지시 = service.createDirective(admin, { dept: 'ACADEMY', title: 'GA1 지시', priority: '보통' }).directive;
  service.decideCard(admin, { cardId: '261207-ACADEMY-ga1', designFingerprint: 지문(p), decision: 'approve' });
  const 부름 = [];
  const runBoardCli = (args) => { 부름.push(args); return { status: 0 }; };
  // 1회차: 서버는 지시 · 결정을 내줬지만(dispatchedAt) 첫 응답이 유실된다 — PC는 아무것도 받지 못했다
  지금 += 60_000; 잃을 = 차례 + 1;
  const r1 = await 오리진동기(자리, { connect, clock: 시계2, runBoardCli });
  assert.equal(r1.ok, false); assert.equal(부름.length, 0); assert.equal(fs.existsSync(자리.지시), false);
  // 2회차: ACK가 없으니 서버가 같은 id를 다시 내려보낸다 → 한 번 기록 · 한 번 반영 · ACK
  지금 += 60_000; 잃을 = 0;
  const r2 = await 오리진동기(자리, { connect, clock: 시계2, runBoardCli });
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.deepEqual(r2.directives?.recorded, [지시.id]);
  assert.equal(부름.length, 1);
  // 3회차: 서버가 (가령 다른 유실로) 또 내려보내도 로컬 기록 · CLI는 늘지 않는다
  지금 += 60_000;
  const r3 = await 오리진동기(자리, { connect, clock: 시계2, runBoardCli });
  assert.equal(r3.ok, true);
  assert.equal(부름.length, 1, '판 CLI는 한 번뿐');
  assert.equal(fs.readFileSync(자리.지시, 'utf8').trim().split('\n').filter((l) => l.includes(지시.id)).length, 1);
  assert.equal(fs.readFileSync(자리.요청, 'utf8').split(`#${지시.id.slice(0, 8)}`).length - 1, 1);
});

// ── 2차 교차 검수 회귀 — 조종석 ────────────────────────────────────────────

test('46. [GPT GC3] 실행 직전 상태 기록(onBeforeExecute)이 실패하면 원격 명령을 띄우지 않고 skipped — 서버에 failed로 닫지 않고 다음 회차에 실행', async (t) => {
  const 폴더 = 임시(t);
  const env = { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 };
  // 단위: 기록 실패 → 처리기 · 원격 실행기 0회
  let 불림 = 0;
  for (const 주입 of [{ handlers: { 'auto-run-collect': () => { 불림 += 1; return { ok: true }; } } }, { 원격실행: async () => { 불림 += 1; return { code: 0 }; } }]) {
    const r = await 조종석.안전명령실행({ id: 'gc3', action: 'auto-run-collect' }, { env, ...주입, onBeforeExecute: () => { throw new Error('디스크 가득'); } });
    assert.deepEqual([r.status, r.started, r.stateWriteFailed, r.aborted], ['skipped', false, true, true]);
    assert.match(r.errorSummary, /실행 기록을 남기지 못해/);
  }
  assert.equal(불림, 0, '기록 실패 뒤에는 명령을 실행하지 않는다');
  // 동기화: 상태 파일 쓰기가 실패하는 회차 → 실행 0 · 회신 0, 다음 회차에 실행
  const 상태파일 = path.join(폴더, 'synk', 'ops', 'ws-cockpit-sync.json');
  const 몸들 = []; const 실행됨 = [];
  const connect = async () => ({ post: async (경로, 몸) => {
    if (경로 === '/api/logout') return { ok: true };
    몸들.push(JSON.parse(JSON.stringify(몸)));
    const 회신됨 = 몸들.some((b) => (b.commandUpdates || []).some((u) => u.id === 'gc3-cmd'));
    return { ok: true, pendingCommands: 몸.pullCommands === false || 회신됨 ? [] : [{ id: 'gc3-cmd', action: 'auto-run-collect' }] };
  } });
  const handlers = { 'auto-run-collect': () => { 실행됨.push(1); return { ok: true, summary: '시작' }; } };
  const 옵션 = { env, connect, handlers, dryRun: false, boardFile: null, clock: 시계 };
  const 원래 = fs.renameSync;
  let 막기 = true;
  // 판 기록(lastGeneratedAt) · 덜기는 되게 두고, 이 명령을 「실행함」으로 적는 쓰기(done에 gc3-cmd)만 실패하게 한다
  t.mock.method(fs, 'renameSync', function (a, b) {
    if (막기 && String(b) === 상태파일 && /"gc3-cmd":/.test(fs.readFileSync(a, 'utf8'))) throw Object.assign(new Error('EPERM: 디스크 잠김'), { code: 'EPERM' });
    return 원래.call(this, a, b);
  });
  const r1 = await 조종석.동기화실행(옵션);
  막기 = false;
  assert.equal(r1.ok, true, JSON.stringify(r1));
  assert.equal(조종석.상태읽기(상태파일).done['gc3-cmd'], undefined);
  assert.deepEqual(실행됨, [], '실행하지 않았다');
  assert.deepEqual(r1.executed, []); assert.equal(r1.deferred?.[0]?.status, 'skipped');
  assert.ok(!몸들.some((b) => (b.commandUpdates || []).some((u) => u.id === 'gc3-cmd' && u.status === 'failed')), '서버에 failed로 닫지 않았다');
  const r2 = await 조종석.동기화실행(옵션);
  assert.equal(r2.ok, true, JSON.stringify(r2)); assert.deepEqual(실행됨, [1]);
  assert.deepEqual(r2.executed.map((x) => [x.id, x.status]), [['gc3-cmd', 'done']]);
});

test('47. [GPT GC4 · 카본 C1] worker-stop — 실행기 마감 · 중단에 모은 stdout(POWEROFF_ISSUED)을 바깥 마감이 버리지 않는다', async () => {
  const env = { NODE_TEST_CONTEXT: '1' };
  // ① 실행기가 자기 마감(timeoutMs)에 자식을 정리하고 모은 stdout과 함께 돌아온다 — 바깥 마감은 여유를 두고 기다린다
  const 받은마감 = [];
  const 원격실행 = async (대상, o) => {
    받은마감.push(o.timeoutMs);
    await 잠깐(o.timeoutMs);
    return { code: null, timedOut: true, stdout: 'LOCKS_HELD\nPOWEROFF_ISSUED\n', stderr: '' };
  };
  const r = await 조종석.안전명령실행({ id: 'w', action: 'worker-stop' }, { env, 원격실행, 남은ms: 200, clock: 시계 });
  assert.equal(r.status, 'done', JSON.stringify(r)); assert.match(r.resultSummary, /껐어요/);
  assert.equal(받은마감[0], 200, '마감이 실행기 안까지 전달된다');
  // ② signal 중단 — 실행기가 중단을 받아 자식을 정리하며 stdout을 돌려줄 시간을 준다
  const ac = new AbortController();
  const 원격2 = async (대상, o) => new Promise((res) => {
    o.signal.addEventListener('abort', () => setTimeout(() => res({ code: null, aborted: true, stdout: 'LOCKS_HELD\nPOWEROFF_ISSUED\n', stderr: '' }), 100), { once: true });
  });
  setTimeout(() => ac.abort(), 50);
  const r2 = await 조종석.안전명령실행({ id: 'w2', action: 'worker-stop' }, { env, 원격실행: 원격2, signal: ac.signal, clock: 시계 });
  assert.equal(r2.status, 'done', JSON.stringify(r2));
  // ③ 실제 자식 프로세스: POWEROFF_ISSUED를 찍고 멈춘 자식이 마감에 잘려도 stdout이 남아 정지판정이 껐다고 본다
  const 실제 = await 조종석.프로세스실행(process.execPath, ['-e', "process.stdout.write('LOCKS_HELD\\nPOWEROFF_ISSUED\\n'); setTimeout(() => {}, 20000)"], { timeoutMs: 800 });
  assert.equal(실제.timedOut, true); assert.equal(조종석.정지판정(실제).ok, true, JSON.stringify(실제));
  // ④ 여유가 지나도 돌아오지 않는 실행기는 바깥 마감이 끊는다
  const 시작 = Date.now();
  const r4 = await 조종석.안전명령실행({ id: 'w4', action: 'worker-stop' }, { env, 원격실행: () => new Promise(() => {}), 남은ms: 100, clock: 시계 });
  assert.equal(r4.status, 'failed'); assert.ok(Date.now() - 시작 < 100 + 조종석.실행여유ms + 1000);
});

test('48. [GPT GC5] 상태 파일을 읽지 못하면(깨진 JSON · 읽기 오류) 기존 파일을 덮어쓰지 않고 명령 동기화를 보류한다', async (t) => {
  const 폴더 = 임시(t);
  const env = { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 };
  const 상태파일 = path.join(폴더, 'synk', 'ops', 'ws-cockpit-sync.json');
  fs.mkdirSync(path.dirname(상태파일), { recursive: true });
  const 깨진 = '{"done": {"cmd-이미": "2026-12-07T00:00:00Z"}, "updates": [';
  fs.writeFileSync(상태파일, 깨진);
  let 연결 = 0; let 실행 = 0;
  const 옵션 = { env, dryRun: false, boardFile: null, clock: 시계, handlers: { 'refresh-fuel': () => { 실행 += 1; return { ok: true }; } },
    connect: async () => { 연결 += 1; return { post: async () => ({ ok: true, pendingCommands: [{ id: 'cmd-이미', action: 'refresh-fuel' }] }) }; } };
  const r = await 조종석.동기화실행(옵션);
  assert.deepEqual([r.ok, r.error, r.stateUnreadable], [false, '상태 파일을 읽지 못해 명령 동기화를 보류했어요.', true]);
  assert.equal(fs.readFileSync(상태파일, 'utf8'), 깨진, '기존 파일을 덮어쓰지 않았다');
  assert.deepEqual([연결, 실행], [0, 0]);
  assert.throws(() => 조종석.상태읽기(상태파일), /깨져/);
  // 읽기 오류(폴더) — ENOENT만 빈 기본값이다
  fs.rmSync(상태파일); fs.mkdirSync(상태파일);
  assert.throws(() => 조종석.상태읽기(상태파일), /읽지 못했어요/);
  assert.equal((await 조종석.동기화실행(옵션)).stateUnreadable, true);
  fs.rmdirSync(상태파일);
  assert.deepEqual(조종석.상태읽기(상태파일), { updates: [], done: {}, lastGeneratedAt: null });
});

test('49. [GPT GC8] 두 번째(결과 회신) POST 응답이 null이면 실패로 본다', async (t) => {
  const 폴더 = 임시(t);
  let 차례 = 0;
  const connect = async () => ({ post: async (경로) => {
    if (경로 === '/api/logout') return { ok: true };
    차례 += 1;
    return 차례 === 1 ? { ok: true, pendingCommands: [{ id: 'n1', action: 'refresh-fuel' }] } : null;
  } });
  const r = await 조종석.동기화실행({ env: { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 }, connect, dryRun: false, boardFile: null, clock: 시계 });
  assert.equal(r.ok, false); assert.equal(r.secondFailed, true); assert.match(r.error, /결과 회신/);
  // 결과는 상태 파일에 남아 다음 회차에 회신된다
  assert.equal(조종석.상태읽기(path.join(폴더, 'synk', 'ops', 'ws-cockpit-sync.json')).updates[0].id, 'n1');
});

test('50. [GPT GC9 · GC1] auto-check-health — systemctl list-units --failed 명령 글(모든 플랫폼에서 글 검사)', () => {
  const 명령 = 조종석.자동화원격['auto-check-health'];
  assert.ok(!/--failed[^;]*2>\/dev\/null/.test(명령), '--failed의 오류를 버리지 않는다');
  assert.ok(명령.includes("systemctl list-units --failed --no-legend --plain 'synk-auto-*' 2>&1"), '동사 list-units를 밝혀 쓴다(GC1)');
  assert.ok(!/systemctl --failed/.test(명령), '동사 없는 systemctl --failed를 쓰지 않는다');
  assert.match(명령, /\|\| \{ echo "failed_check_error=\$out"; exit 1; \}/);
});

test('50-2. [GPT GC9 · GC1] auto-check-health 실기 — list-units --failed가 실패하면 failed=0으로 거짓 성공하지 않고 종료 1', { skip: process.platform === 'win32' || spawnSync('bash', ['-c', 'true']).status !== 0 }, (t) => {
  const 명령 = 조종석.자동화원격['auto-check-health'];
  const 폴더 = 임시(t, 'synk-gc9-');
  const 가짜 = (실패) => {
    fs.writeFileSync(path.join(폴더, 'systemctl'), ['#!/bin/bash', 'case "$1" in', '  is-system-running) echo running;;',
      `  list-units) [ "$2" = "--failed" ] || { echo "bad args $*" >&2; exit 9; }; ${실패 ? 'echo "Failed to connect to bus" >&2; exit 1' : 'printf "synk-auto-a.service loaded failed failed x\\n\\n"'};;`,
      '  *) echo "unexpected $*" >&2; exit 9;;', 'esac', ''].join('\n'), { mode: 0o755 });
    fs.writeFileSync(path.join(폴더, 'uptime'), '#!/bin/bash\necho up 1 hour\n', { mode: 0o755 });
  };
  const 돌림 = () => spawnSync('bash', ['-c', 명령], { encoding: 'utf8', env: { ...process.env, PATH: `${폴더}:${process.env.PATH}` } });
  가짜(true);
  const 실패 = 돌림();
  assert.equal(실패.status, 1); assert.match(실패.stdout, /failed_check_error=Failed to connect to bus/); assert.ok(!/failed=0/.test(실패.stdout), 실패.stdout);
  가짜(false);
  const 됨 = 돌림();
  assert.equal(됨.status, 0, 됨.stderr); assert.match(됨.stdout, /^running\nfailed=1\nup 1 hour/);
});

test('51. [카본 C3] 서버상태수집은 외부 signal을 탐지기와 마감에 잇고, 2차 수집은 남은 마감 안에서만 기다려 결과 회신이 마감에 먹히지 않는다', async (t) => {
  const env = { NODE_TEST_CONTEXT: '1' };
  // signal 중단 — 탐지기가 끝나지 않아도 곧바로 unknown으로 돌아오고, 탐지기도 중단 신호를 받는다
  const ac = new AbortController(); const 받은신호 = [];
  const 걸림 = ({ signal }) => { 받은신호.push(signal); return new Promise(() => {}); };
  setTimeout(() => ac.abort(), 50);
  const 시작 = Date.now();
  const 줄 = await 조종석.서버상태수집({ env, probeAuto: 걸림, probeWorker: 걸림, timeoutMs: 20_000, signal: ac.signal, clock: 시계 });
  assert.ok(Date.now() - 시작 < 2000); assert.deepEqual(줄.map((x) => x.state), ['unknown', 'unknown']);
  assert.ok(받은신호.every((s) => s.aborted), '탐지기에 중단이 전해졌다');
  // 동기화: 서버 명령 뒤 2차 수집에서 탐지기가 멈춰도 남은 마감 - 2초 안에 끊고 결과 회신을 보낸다
  const 폴더 = 임시(t);
  let 탐지 = 0; const 몸들 = [];
  const probe = async () => { 탐지 += 1; return 탐지 <= 2 ? { status: 'running' } : new Promise(() => {}); };
  const connect = async () => ({ post: async (경로, 몸) => {
    if (경로 === '/api/logout') return { ok: true };
    몸들.push(몸);
    return { ok: true, pendingCommands: 몸들.length === 1 ? [{ id: 'c3', action: 'auto-run-collect' }] : [] };
  } });
  const 시작2 = Date.now();
  const r = await 조종석.동기화실행({ env: { ...env, LOCALAPPDATA: 폴더 }, connect, dryRun: false, boardFile: null, clock: 시계, 시간제한ms: 4000,
    handlers: { 'auto-run-collect': () => ({ ok: true, summary: '시작' }) }, probeAuto: probe, probeWorker: probe });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(Date.now() - 시작2 < 4000, `마감 안에 회신까지 끝났다(${Date.now() - 시작2}ms)`);
  assert.equal(몸들.length, 2); assert.equal(몸들[1].commandUpdates[0].id, 'c3');
});

test('52. [카본 C4] 시험 자리 운영 상태 폴더 — 호스트 LOCALAPPDATA 그대로면 임시 폴더로, 시험이 덮어쓴 값(임시 · 다른 값)은 그대로 쓴다', (t) => {
  const 승인동기 = require('../tools/lib/워크스페이스승인동기.js');
  const 원래 = Object.prototype.hasOwnProperty.call(process.env, 'LOCALAPPDATA') ? process.env.LOCALAPPDATA : undefined;
  const 호스트 = path.join(path.parse(os.tmpdir()).root, 'synk-host-like', 'AppData', 'Local');
  process.env.LOCALAPPDATA = 호스트;
  t.after(() => { if (원래 === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = 원래; });
  const 임시뿌리 = fs.realpathSync(os.tmpdir());
  const 안 = (p) => { const r = path.relative(임시뿌리, fs.existsSync(p) ? fs.realpathSync(p) : path.resolve(p)); return !r.startsWith('..') && !path.isAbsolute(r); };
  const 호스트env = { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 호스트 };
  for (const [이름, 폴더] of [['승인', 승인동기.운영상태경로(호스트env)], ['조종석', 조종석.상태폴더(호스트env)], ['오리진', 오리진.상태폴더(호스트env)]]) {
    assert.ok(!폴더.startsWith(호스트), `${이름}: 호스트 AppData로 떨어지지 않는다(${폴더})`);
    assert.ok(안(폴더) || 폴더.startsWith(os.tmpdir()), `${이름}: 임시 폴더 아래(${폴더})`);
  }
  assert.ok(!승인동기.기본ack경로(호스트env).startsWith(호스트), 'ack 파일도 호스트 AppData로 가지 않는다');
  // 시험이 임시 폴더나 호스트와 다른 값으로 덮어쓰면 그 값을 쓴다(기존 시험과 호환)
  const 임시L = 임시(t);
  assert.equal(조종석.상태폴더({ NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 임시L }), path.join(임시L, 'synk', 'ops'));
  const 다른 = path.join(path.parse(os.tmpdir()).root, 'synk-explicit-test-local');
  assert.equal(승인동기.운영상태경로({ NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 다른 }), path.join(다른, 'synk', 'ops'));
  // SYNK_OPS_STATE_DIR가 가장 먼저 · 둘 다 없으면 fail-closed
  assert.equal(오리진.상태폴더({ NODE_TEST_CONTEXT: '1', SYNK_OPS_STATE_DIR: 임시L, LOCALAPPDATA: 호스트 }), path.resolve(임시L));
  assert.throws(() => 조종석.상태폴더({ NODE_TEST_CONTEXT: '1' }), /TEST_NO_STATE_DIR/);
  // 운영(시험 아님)은 예전 그대로
  assert.equal(승인동기.운영상태경로({ NODE_TEST_CONTEXT: '', LOCALAPPDATA: 호스트 }), path.join(호스트, 'synk', 'ops'));
});

// ── 4차 설계 검토(Fable 5.2) 확정안 r4 ─────────────────────────────────────

test('92. [r4 · Fable P1] 조종석글은 서버 opsCockpitSecretLike와 같은 기준으로 가린다 — 실제 회사 서버 함수로 교차 검증', async () => {
  const { pathToFileURL } = require('node:url');
  const 서버 = await import(pathToFileURL(path.join(__dirname, '..', 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company', 'ops-cockpit.mjs')).href);
  const 막을것 = ['//home/홍길동/계약서.pdf', '/data/shared/홍길동/계약서.pdf', '/données/x/y', '실패./mnt/shared/홍길동/계약서.pdf', '오류/home/홍길동/계약서.pdf',
    'https:///home/홍길동/x', 'https://home/홍길동/x', '~/secret', '~\\secret', '$HOME/x', '${HOME}/x', '\uff0fhome\uff0f홍길동\uff0fa', '값=/etc/passwd',
    '오류-/data/a/b', '//api/ops-cockpit', '/api/../etc/passwd', '%LOCALAPPDATA%\\synk', '%APPDATA%/x', 'file:///C:/a', '\\\\host\\share\\a', 'Bearer abc.def',
    'gho_abcdef 토큰', 'C:\\Users\\홍길동\\a.png', 'yuho@example.com', 'http://localhost:3000/opt/x',
    // r5 GA1 · GA6 · GA9: 웹 주소 쿼리 안 경로, 첫 디렉터리에 공백이 든 절대 경로
    'https://example.com/view?file=/home/홍길동/계약서.pdf', '/공유 자료/홍길동/계약서.pdf', '/data 공유/홍길동/계약서.pdf'];
  for (const 원문 of 막을것) {
    assert.equal(서버.opsCockpitSecretLike(원문), true, `서버가 원문을 막는다: ${원문}`);
    for (const 앞뒤 of [(x) => x, (x) => `실패: ${x} 확인`, (x) => `"${x}"`, (x) => `(${x}).`]) {
      const 가린 = 조종석.조종석글(앞뒤(원문));
      assert.equal(서버.opsCockpitSecretLike(가린), false, `${앞뒤(원문)} → ${가린}`);
    }
  }
  // 안전한 글은 그대로 둔다(일반 웹 주소 · 내부 API · 상대 표기 · 나눗셈)
  for (const 글 of ['https://example.com/opt/x/y', '/api/ops-cockpit', '/api/ops-cockpit.', 'a/var/b', '수집/분석/게시', '2 / 8', '슬롯 2/8 사용 중']) {
    assert.equal(조종석.조종석글(글), 글, 글);
    assert.equal(서버.opsCockpitSecretLike(글), false, 글);
  }
  // 섞인 글도 웹 주소는 남기고 경로만 가린다
  const 섞임 = 조종석.조종석글('참고 https://example.com/opt/x/y 그리고 /data/shared/홍길동/계약서.pdf, /api/ops-cockpit');
  assert.match(섞임, /^참고 https:\/\/example\.com\/opt\/x\/y 그리고 \[가림\],? \/api\/ops-cockpit$/);
  // 길이를 잘라도 서버가 막는 꼴이 생기지 않는다
  for (let n = 5; n <= 60; n += 1) {
    const 가린 = 조종석.조종석글('주소 https://ex.co/home/abc/def/ghi 와 /home/홍길동/x', n);
    assert.equal(서버.opsCockpitSecretLike(가린), false, `${n}: ${가린}`);
  }
  // 깊이가림을 거친 판 전체가 서버 방어선을 그대로 지난다
  const 판 = 조종석.깊이가림({ note: 막을것.join(' '), list: 막을것 });
  assert.doesNotThrow(() => 서버.assertNoSecrets(판));
});

test('93. [r4 · Fable P2] 오리진 동기화는 서버 updated에 든 done만 reportedDone에 기록하고, 건너뛴 done은 다음 회차에 다시 싣는다', async (t) => {
  const 자리 = 오리진자리(t);
  const did = 'c3c3c3c3-1111-4111-8111-111111111111';
  오리진.지시로컬기록([{ id: did, dept: 'LAB', title: '끝난 지시' }], { env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  자리.쓰기('261207-LAB-done2', { 제목: '끝난 장', 상태: '반영됨', 부서: 'LAB', 덧: `[대표 지시 #${did.slice(0, 8)}]` });
  let 받아줌 = false; const 몸들 = [];
  const connect = async () => ({
    post: async (경로, 몸) => {
      if (경로 === '/api/logout') return { ok: true };
      몸들.push(JSON.parse(JSON.stringify(몸)));
      const done = (몸.directiveUpdates || []).filter((u) => u.status === 'done').map((u) => u.id);
      return { ok: true, stored: true, revision: 몸들.length, updated: 받아줌 ? done : [], pendingDirectives: [], pendingCardActions: [] };
    },
  });
  // 1회차: 서버가 done을 건너뛰었다(updated: [])
  const s1 = await 오리진동기(자리, { connect });
  assert.equal(s1.ok, true, JSON.stringify(s1));
  assert.ok(몸들.some((b) => (b.directiveUpdates || []).some((u) => u.id === did && u.status === 'done')), '첫 회차에 done을 보냈다');
  assert.ok(!오리진상태(자리).reportedDone[did], '건너뛴 done은 보고한 것으로 적지 않는다');
  // 2회차: 다시 실어 보내고, 서버가 updated에 넣어 준 뒤에야 기록한다
  받아줌 = true; 몸들.length = 0;
  const s2 = await 오리진동기(자리, { connect, clock: () => new Date(고정시각.getTime() + 60_000) });
  assert.equal(s2.ok, true, JSON.stringify(s2));
  assert.ok(몸들[0].directiveUpdates.some((u) => u.id === did && u.status === 'done'), '다음 회차에 다시 싣는다');
  assert.ok(오리진상태(자리).reportedDone[did], 'updated에 든 뒤에만 기록한다');
  // 함수 자체: updated가 없으면(옛 가짜 서버) 하위 호환으로 모두 기록, 있으면 든 것만
  const 판 = { snapshot: { directiveUpdates: [{ id: did, status: 'done' }, { id: 'd4d4d4d4-1111-4111-8111-111111111111', status: 'done' }, { id: 'e5e5e5e5-1111-4111-8111-111111111111', status: 'building' }] } };
  assert.deepEqual(Object.keys(오리진.보고됨더하기({}, 판, '2026-12-07T03:00:00.000Z')).sort(), [did, 'd4d4d4d4-1111-4111-8111-111111111111']);
  assert.deepEqual(Object.keys(오리진.보고됨더하기({}, 판, '2026-12-07T03:00:00.000Z', [did.toUpperCase()])), [did]);
  assert.deepEqual(오리진.보고됨더하기({}, 판, '2026-12-07T03:00:00.000Z', []), {});
  // 응답 유실 뒤 재전송: 서버는 이미 done이라 updated: []이지만 confirmedDone: [did]로 알려 준다 — 이것도 reportedDone에 기록해 재전송을 멈춘다
  const 자리2 = 오리진자리(t);
  오리진.지시로컬기록([{ id: did, dept: 'LAB', title: '끝난 지시' }], { env: 자리2.env, repoRoot: 자리2.뿌리, clock: 시계 });
  자리2.쓰기('261207-LAB-done2', { 제목: '끝난 장', 상태: '반영됨', 부서: 'LAB', 덧: `[대표 지시 #${did.slice(0, 8)}]` });
  const 몸들2 = [];
  const connect2 = async () => ({
    post: async (경로, 몸) => {
      if (경로 === '/api/logout') return { ok: true };
      몸들2.push(JSON.parse(JSON.stringify(몸)));
      const done = (몸.directiveUpdates || []).filter((u) => u.status === 'done').map((u) => u.id);
      return { ok: true, stored: true, revision: 몸들2.length, updated: [], confirmedDone: done, pendingDirectives: [], pendingCardActions: [] };
    },
  });
  const s3 = await 오리진동기(자리2, { connect: connect2 });
  assert.equal(s3.ok, true, JSON.stringify(s3));
  assert.ok(몸들2[0].directiveUpdates.some((u) => u.id === did && u.status === 'done'), '재전송한 done을 실었다');
  assert.ok(오리진상태(자리2).reportedDone[did], 'confirmedDone에 든 done도 보고한 것으로 기록한다');
});

test('94. 오리진 비차단동기화는 시간 초과 뒤 안쪽 실행이 OS 잠금을 풀 때까지 기다렸다가 돌아온다', async (t) => {
  const 자리 = 오리진자리(t);
  let 로그아웃 = 0;
  // 멈춤 신호를 받으면 조금 늦게(50ms) 끊긴다 — 곧바로 돌아오면 잠금이 아직 잡혀 있다
  const connect = async (o = {}) => ({
    post: (경로) => {
      if (경로 === '/api/logout') { 로그아웃 += 1; return Promise.resolve({ ok: true }); }
      return new Promise((_, 거절) => {
        const 끊기 = () => setTimeout(() => 거절(new Error('aborted')), 50);
        if (o.signal?.aborted) 끊기(); else o.signal?.addEventListener('abort', 끊기, { once: true });
      });
    },
  });
  const 시작 = Date.now();
  const r = await 오리진.비차단동기화({ env: 자리.env, repoRoot: 자리.뿌리, connect, clock: 시계, 시간제한ms: 300 });
  assert.ok(Date.now() - 시작 < 3000, '마감(+정리 대기) 안에 돌아온다');
  assert.equal(r.ok, false, JSON.stringify(r)); assert.equal(r.timeout, true, JSON.stringify(r));
  assert.equal(로그아웃, 1, '안쪽 finally(로그아웃 · 잠금 풀기)가 끝난 뒤 돌아왔다');
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const 상태파일 = 오리진.자리들({ env: 자리.env, repoRoot: 자리.뿌리 }).상태파일();
  const 다시 = OS잠금(상태파일.replace(/\.json$/i, '') + '.lock.sqlite', { 기다림ms: 0 });
  assert.ok(!다시.busy, '비차단동기화가 돌아온 뒤 잠금을 곧바로 다시 잡을 수 있다');
  다시.풀기();
});

// ── 3차 교차 검수(GPT · 카본) 회귀 ─────────────────────────────────────────────

/** 조종석 가짜 서버 — pullCommands:false면 명령을 내려보내지 않고 dispatchedAt도 찍지 않는다(실제 ops-cockpit.mjs와 같은 규칙) */
function 가짜조종석서버(명령 = []) {
  const 상태 = 명령.map((c) => ({ ...c, dispatchedAt: null, done: false }));
  const 몸들 = []; const 로그아웃 = [];
  const connect = async () => ({ post: async (경로, 몸, o) => {
    if (경로 === '/api/logout') { 로그아웃.push(o); return { ok: true }; }
    몸들.push(JSON.parse(JSON.stringify(몸)));
    for (const u of 몸.commandUpdates || []) { const c = 상태.find((x) => x.id === u.id); if (c) c.done = true; }
    if (몸.pullCommands === false) return { ok: true, pendingCommands: [] };
    const 보낼 = 상태.filter((x) => !x.done && !x.dispatchedAt);
    보낼.forEach((x) => { x.dispatchedAt = 'now'; });
    return { ok: true, pendingCommands: 보낼.map(({ id, action }) => ({ id, action })) };
  } });
  return { connect, 몸들, 상태, 로그아웃 };
}

test('95. [카본 C1 · GPT GD2] 명령받기:false — 첫 sync는 pullCommands:false로 판과 밀린 updates만 올리고, 새 명령은 잠그지도 실행하지도 않는다. 성공하면 잠금을 푼 뒤 뒤 프로세스를 한 번 띄운다', async (t) => {
  const 폴더 = 임시(t);
  const env = { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 };
  const 상태파일 = path.join(폴더, 'synk', 'ops', 'ws-cockpit-sync.json');
  // 지난 회차에 회신하지 못한 결과 하나가 상태 파일에 남아 있다
  fs.mkdirSync(path.dirname(상태파일), { recursive: true });
  fs.writeFileSync(상태파일, JSON.stringify({ version: 1, updates: [{ id: 'old-1', status: 'done', startedAt: null, finishedAt: null, resultSummary: '예전 결과', errorSummary: '' }], done: { 'old-1': '2026-12-06T00:00:00.000Z' } }));
  const 서버 = 가짜조종석서버([{ id: 'wake-1', action: 'worker-wake' }]);
  const 실행됨 = []; const 뒤로 = [];
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const 뒤로기동 = (o) => {
    const 잠금 = OS잠금(o.stateFile.replace(/\.json$/i, '') + '.lock.sqlite', { 기다림ms: 0 });
    뒤로.push({ ...o, 잠금비었음: !잠금.busy }); if (!잠금.busy) 잠금.풀기();
  };
  const 공통 = { env, connect: 서버.connect, boardFile: null, clock: 시계, handlers: { 'worker-wake': () => { 실행됨.push('wake-1'); return { ok: true, summary: '켰어요' }; } } };
  const r = await 조종석.비차단동기화({ ...공통, 명령받기: false, 뒤로명령기동: true, 뒤로기동 });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(서버.몸들.length, 1, '두 번째 sync가 필요 없다');
  assert.equal(서버.몸들[0].pullCommands, false);
  assert.deepEqual(서버.몸들[0].commandUpdates.map((x) => x.id), ['old-1'], '밀린 updates는 보낸다');
  assert.equal(서버.상태[0].dispatchedAt, null, '새 명령에 dispatchedAt을 찍지 않는다');
  assert.deepEqual(실행됨, [], '10초 안에서는 명령을 실행하지 않는다');
  assert.deepEqual(r.executed, []);
  assert.equal(뒤로.length, 1, '뒤 프로세스를 한 번만 띄운다');
  assert.equal(뒤로[0].stateFile, 상태파일, '같은 상태 파일(같은 잠금)을 넘긴다');
  assert.equal(뒤로[0].잠금비었음, true, '잠금을 푼 뒤에 띄운다');
  assert.deepEqual(조종석.상태읽기(상태파일).updates, [], '보낸 updates는 덜었다');
  // 뒤 프로세스(명령받기 기본 true)가 같은 상태 파일로 명령을 받아 실행한다
  const r2 = await 조종석.동기화실행({ ...공통, dryRun: false, stateFile: 뒤로[0].stateFile });
  assert.deepEqual(r2.executed.map((x) => [x.id, x.status]), [['wake-1', 'done']]);
  assert.deepEqual(실행됨, ['wake-1']);
  // 첫 sync가 실패해도(서버 응답 실패 · 네트워크 오류 · 마감) 잠금을 잡았고 상태 파일이 멀쩡하면 잠금을 푼 뒤 띄운다(R4-P2-3)
  const 실패connect = async () => ({ post: async (경로) => (경로 === '/api/logout' ? { ok: true } : { ok: false, reason: 'DOWN' }) });
  const r3 = await 조종석.동기화실행({ ...공통, dryRun: false, connect: 실패connect, 명령받기: false, 뒤로명령기동: true, 뒤로기동 });
  assert.equal(r3.ok, false); assert.equal(뒤로.length, 2, '첫 sync가 실패해도 뒤 프로세스를 띄운다');
  assert.equal(뒤로[1].잠금비었음, true, '잠금을 푼 뒤에 띄운다');
  const 끊김connect = async () => ({ post: async (경로) => { if (경로 === '/api/logout') return { ok: true }; throw new Error('fetch failed: ECONNRESET'); } });
  const r3b = await 조종석.동기화실행({ ...공통, dryRun: false, connect: 끊김connect, 명령받기: false, 뒤로명령기동: true, 뒤로기동 });
  assert.equal(r3b.ok, false); assert.equal(뒤로.length, 3, '네트워크 오류로 첫 sync가 끊겨도 띄운다');
  const 마감connect = async () => ({ post: async (경로, _몸, o) => { if (경로 === '/api/logout') return { ok: true };
    return new Promise((_res, rej) => { o?.signal?.addEventListener('abort', () => rej(new Error('aborted')), { once: true }); }); } });
  const r3c = await 조종석.비차단동기화({ ...공통, connect: 마감connect, 시간제한ms: 300, 명령받기: false, 뒤로명령기동: true, 뒤로기동 });
  assert.equal(r3c.ok, false); assert.equal(뒤로.length, 4, '마감으로 첫 sync가 잘려도 잠금을 푼 뒤 띄운다');
  assert.equal(뒤로[3].잠금비었음, true);
  // 명령받기를 밝히지 않은 비차단동기화도 기본 명령받기: false라 뒤 프로세스를 띄운다
  await 조종석.비차단동기화({ ...공통, 뒤로명령기동: true, 뒤로기동 });
  assert.equal(뒤로.length, 5, '비차단동기화 기본값은 명령받기: false');
  // 이 회차가 직접 명령을 받으면(명령받기: true) 띄우지 않는다 · 뒤로명령기동 없으면 띄우지 않는다
  await 조종석.동기화실행({ ...공통, dryRun: false, 명령받기: true, 뒤로명령기동: true, 뒤로기동 });
  assert.equal(뒤로.length, 5, '명령받기: true면 띄우지 않는다');
  await 조종석.동기화실행({ ...공통, dryRun: false, 명령받기: false, 뒤로기동 });
  assert.equal(뒤로.length, 5, '뒤로명령기동 없이는 띄우지 않는다');
  // 잠금을 잡지 못했으면(BUSY) 띄우지 않는다
  const 남잠금 = OS잠금(상태파일.replace(/\.json$/i, '') + '.lock.sqlite', { 기다림ms: 0 });
  assert.ok(!남잠금.busy);
  try {
    const 바쁨 = await 조종석.동기화실행({ ...공통, dryRun: false, 명령받기: false, 뒤로명령기동: true, 뒤로기동 });
    assert.equal(바쁨.reason, 'BUSY'); assert.equal(뒤로.length, 5, 'BUSY면 띄우지 않는다');
  } finally { 남잠금.풀기(); }
  // 상태 파일이 깨졌으면 띄우지 않는다
  const 원래상태 = fs.readFileSync(상태파일, 'utf8');
  fs.writeFileSync(상태파일, '{ 깨짐');
  const 손상 = await 조종석.동기화실행({ ...공통, dryRun: false, 명령받기: false, 뒤로명령기동: true, 뒤로기동 });
  assert.equal(손상.stateUnreadable, true); assert.equal(뒤로.length, 5, '상태 파일 손상이면 띄우지 않는다');
  fs.writeFileSync(상태파일, 원래상태);
  // 시험 자리에서 뒤로기동을 주입하지 않으면 실제 프로세스를 띄우지 않는다(예외 없이 끝난다)
  const r4 = await 조종석.동기화실행({ ...공통, dryRun: false, 명령받기: false, 뒤로명령기동: true });
  assert.equal(r4.ok, true, JSON.stringify(r4));
});

test('96. [카본 C1 · GPT GD2] 기본뒤로기동은 node tools/워크스페이스조종석동기.js --실행을 분리 · stdio ignore · unref로 한 번 띄우고, CLI --실행은 5분 마감을 건다', async (t) => {
  const 부름 = []; let 풀림 = 0;
  const spawnImpl = (명령, 인자들, 옵션) => { 부름.push({ 명령, 인자들, 옵션 }); return { pid: 4321, on: () => {}, unref: () => { 풀림 += 1; } }; };
  const 상태파일 = path.join(임시(t), 'ws-cockpit-sync.json');
  const r = 조종석.기본뒤로기동({ env: { A: '1' }, repoRoot: path.join(__dirname, '..'), stateFile: 상태파일, spawnImpl });
  assert.deepEqual(r, { pid: 4321 });
  assert.equal(부름.length, 1); assert.equal(풀림, 1);
  assert.equal(부름[0].명령, process.execPath);
  assert.deepEqual(부름[0].인자들, [path.join(__dirname, '..', 'tools', '워크스페이스조종석동기.js'), '--실행']);
  assert.equal(부름[0].옵션.detached, true); assert.equal(부름[0].옵션.stdio, 'ignore'); assert.equal(부름[0].옵션.shell, false);
  assert.equal(부름[0].옵션.env.SYNK_OPS_COCKPIT_STATE_FILE, 상태파일); assert.equal(부름[0].옵션.env.A, '1');
  // 뒤 프로세스는 SYNK_OPS_COCKPIT_STATE_FILE의 상태 파일을 쓴다
  const 폴더 = 임시(t);
  const 지정 = path.join(폴더, 'ops', 'ws-cockpit-sync.json');
  const 서버 = 가짜조종석서버();
  const s = await 조종석.동기화실행({ env: { NODE_TEST_CONTEXT: '1', SYNK_OPS_COCKPIT_STATE_FILE: 지정 }, connect: 서버.connect, dryRun: false, boardFile: null, clock: 시계 });
  assert.equal(s.ok, true, JSON.stringify(s)); assert.ok(fs.existsSync(지정));
  // CLI --실행은 전체 5분 마감, 미리보기는 마감 없음
  const 받은 = [];
  await 조종석CLI.main(['--실행'], { out: () => {}, 동기화: async (o) => { 받은.push(o); return { ok: true, sent: true, bytes: 1 }; } });
  await 조종석CLI.main([], { out: () => {}, 동기화: async (o) => { 받은.push(o); return { ok: true, sent: false, bytes: 1 }; } });
  assert.equal(조종석.뒤로마감ms, 300_000);
  assert.deepEqual(받은, [{ dryRun: false, 시간제한ms: 300_000 }, { dryRun: true }]);
});

test('97. [GC2] auto-restart-timers — 설치된 synk-auto-*.timer를 list-unit-files로 읽어 하나 이상일 때만 다시 켜고, 목록 실패 · 0개는 종료 1', (t) => {
  const 명령 = 조종석.자동화원격['auto-restart-timers'];
  assert.ok(명령.includes("systemctl list-unit-files --state=enabled 'synk-auto-*.timer'"), '꺼 둔(disabled) 타이머는 고르지 않는다(R4-P2-2)');
  assert.equal(명령, "raw=$(systemctl list-unit-files --state=enabled 'synk-auto-*.timer' --no-legend --plain 2>&1) || { echo \"timers_list_error=$raw\"; exit 1; }; units=$(printf '%s\\n' \"$raw\" | awk 'NF {print $1}'); [ -n \"$units\" ] || { echo timers_not_found; exit 1; }; sudo -n systemctl restart $units && echo \"timers=$(printf '%s\\n' \"$units\" | wc -l | tr -d ' ')\"");
  assert.ok(!명령.includes("restart 'synk-auto-*.timer'"), '로드된 단위만 잡는 글롭 restart를 쓰지 않는다');
  if (process.platform === 'win32' || spawnSync('bash', ['-c', 'command -v awk']).status !== 0) return;
  const 폴더 = 임시(t, 'synk-gc2-');
  const 기록 = path.join(폴더, 'sudo.log');
  const 가짜 = (꼴) => {
    // 실제 systemctl처럼 --state=enabled면 enabled 타이머만 낸다(B2 · GB3)
    const 목록 = { 실패: 'echo "Failed to connect to bus" >&2; exit 1', 빈: 'exit 0', 둘: 'printf "synk-auto-a.timer enabled enabled\\nsynk-auto-c.timer enabled enabled\\n\\n"' }[꼴];
    fs.writeFileSync(path.join(폴더, 'systemctl'), ['#!/bin/bash', 'case "$1" in', `  list-unit-files) [ "$2" = "--state=enabled" ] || { echo "no state filter" >&2; exit 8; }; ${목록};;`, '  *) echo "unexpected $*" >&2; exit 9;;', 'esac', ''].join('\n'), { mode: 0o755 });
    fs.writeFileSync(path.join(폴더, 'sudo'), ['#!/bin/bash', `echo "$*" >> ${JSON.stringify(기록)}`, 'exit 0', ''].join('\n'), { mode: 0o755 });
    fs.rmSync(기록, { force: true });
  };
  const 돌림 = () => spawnSync('bash', ['-c', 명령], { encoding: 'utf8', env: { ...process.env, PATH: `${폴더}:${process.env.PATH}` } });
  가짜('실패');
  const 실패 = 돌림();
  assert.equal(실패.status, 1); assert.match(실패.stdout, /timers_list_error=Failed to connect to bus/); assert.ok(!fs.existsSync(기록), '목록 실패면 다시 켜지 않는다');
  가짜('빈');
  const 빈 = 돌림();
  assert.equal(빈.status, 1); assert.match(빈.stdout, /timers_not_found/); assert.ok(!fs.existsSync(기록), '0개면 다시 켜지 않는다');
  가짜('둘');
  const 됨 = 돌림();
  assert.equal(됨.status, 0, 됨.stderr); assert.match(됨.stdout, /timers=2/);
  assert.equal(fs.readFileSync(기록, 'utf8').trim(), '-n systemctl restart synk-auto-a.timer synk-auto-c.timer', '켜 둔 타이머는 멈춰 있어도 이름으로 다시 켠다');
});

test('98. [GC3] worker-stop — 잠금 폴더가 없으면 건너뛰지 않고 만들어 9개를 모두 flock -n으로 잡고, 만들지 못하면 LOCK_DIR_FAILED로 끄지 않는다', (t) => {
  const s = 조종석.일꾼정지스크립트;
  assert.ok(s.includes('  [ -d "$d" ] || mkdir -p "$d" || { echo LOCK_DIR_FAILED; exit 3; }'));
  assert.ok(!/\|\| continue/.test(s), '없는 슬롯을 건너뛰지 않는다');
  const 판정 = 조종석.정지판정({ code: 3, stdout: 'LOCK_DIR_FAILED\n' });
  assert.equal(판정.ok, false); assert.match(판정.error, /폴더를 만들지 못해/);
  if (process.platform === 'win32' || spawnSync('bash', ['-c', 'command -v flock'], { encoding: 'utf8' }).status !== 0) return;
  // 폴더 자리에 파일이 있어 mkdir이 실패하면 끄지 않는다
  const 폴더 = 임시(t, 'synk-gc3-');
  fs.writeFileSync(path.join(폴더, 'claude-lock'), '파일');
  const 사본 = s.replaceAll('/opt/synk-worker', 폴더).replace('sudo -n poweroff', 'echo POWEROFF_SIMULATED').replace('sleep 60', 'sleep 0');
  const r = spawnSync('bash', ['-s'], { input: 사본, encoding: 'utf8', timeout: 20_000 });
  assert.equal(r.status, 3, `${r.stdout} ${r.stderr}`); assert.match(r.stdout, /LOCK_DIR_FAILED/); assert.ok(!/POWEROFF/.test(r.stdout));
});

test('99. [GC13] 실행 기록이 없던 명령의 done 표시와 결과(updates)는 한 번의 원자 쓰기로 남는다', async (t) => {
  const 폴더 = 임시(t);
  const 상태파일 = path.join(폴더, 'synk', 'ops', 'ws-cockpit-sync.json');
  const 쓴글 = [];
  const 원래 = fs.writeFileSync;
  fs.writeFileSync = function 엿보기(파일, 글, ...나머지) {
    if (typeof 파일 === 'string' && 파일.startsWith(`${상태파일}.`) && 파일.endsWith('.tmp')) 쓴글.push(JSON.parse(String(글)));
    return 원래.call(this, 파일, 글, ...나머지);
  };
  t.after(() => { fs.writeFileSync = 원래; });
  // 허용되지 않은 action은 실행 직전 표시(onBeforeExecute) 없이 failed로 끝난다 — 그 done과 결과가 같은 쓰기에 들어야 한다
  const 서버 = 가짜조종석서버([{ id: 'bad-1', action: 'rm-rf' }]);
  const r = await 조종석.동기화실행({ env: { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 }, connect: 서버.connect, dryRun: false, boardFile: null, clock: 시계 });
  fs.writeFileSync = 원래;
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.executed.map((x) => [x.id, x.status]), [['bad-1', 'failed']]);
  const 첫done = 쓴글.findIndex((x) => x.done?.['bad-1']);
  assert.ok(첫done >= 0, '실행 기록을 남겼다');
  assert.ok(쓴글[첫done].updates.some((u) => u.id === 'bad-1' && u.status === 'failed'), 'done을 처음 쓴 그 쓰기에 결과도 들었다');
  assert.ok(!쓴글.some((x) => x.updates.some((u) => u.id === 'bad-1')) || 쓴글.findIndex((x) => x.updates.some((u) => u.id === 'bad-1')) === 첫done, '결과가 done보다 먼저 쓰이지 않는다');
});

test('100. [GC14] 기본자동화탐지는 signal을 받아 중단되면 곧바로 멈춘다(모듈 · 토큰 · 서버 조회를 부르지 않는다)', async () => {
  const ac = new AbortController(); ac.abort();
  const 시작 = Date.now();
  await assert.rejects(() => 조종석.기본자동화탐지({ signal: ac.signal }), (e) => e.중단 === true);
  assert.ok(Date.now() - 시작 < 500);
  assert.equal(조종석.기본자동화탐지.length, 0, '옵션 객체 하나({ signal } = {})를 받는다');
  assert.match(조종석.기본자동화탐지.toString(), /^async function 기본자동화탐지\(\{ signal \} = \{\}\)/);
});

test('101. [GB1] 대표지시.jsonl 읽기 · 덧붙이기 · 원자 쓰기도 요청.md와 같은 잠금 묶음 안에서 한다 — 다른 프로세스가 jsonl을 잠근 채 덧붙인 줄을 덮어쓰지 않는다', async (t) => {
  const 자리 = 오리진자리(t);
  // 주입 잠금: 두 파일을 함께 잠그고, 잠금 안에서 jsonl도 썼다
  const 부름 = [];
  const 요청잠금 = (f, ms, 일) => { 부름.push(f); const 앞 = fs.existsSync(자리.지시); const r = 일(); assert.ok(!앞 && fs.existsSync(자리.지시), 'jsonl을 잠금 안에서 썼다'); return r; };
  오리진.지시로컬기록([{ id: 'c1c1c1c1-1111-4111-8111-111111111111', dept: 'LAB', title: '잠금 묶음' }], { env: 자리.env, repoRoot: 자리.뿌리, clock: 시계, 요청잠금 });
  assert.deepEqual(부름, [[자리.지시, 자리.요청]]);
  // 실제 경합: 다른 상태 파일로 도는 동기화(자식)가 jsonl 잠금을 쥔 채 0.6초 뒤 줄을 덧붙인다
  const { spawn } = require('node:child_process');
  const RSI = path.join(__dirname, '..', 'tools', 'lib', '오리진RSI.js');
  const 자식글 = `const fs=require('fs');const R=require(${JSON.stringify(RSI)});const f=${JSON.stringify(자리.지시)};
R.잠그고(f,5000,()=>{process.stdout.write('LOCKED\\n');const t=fs.readFileSync(f,'utf8');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,600);fs.writeFileSync(f,t+JSON.stringify({directiveId:'d2d2d2d2-2222-4222-8222-222222222222',title:'자식 지시'})+'\\n');});`;
  const 자식 = spawn(process.execPath, ['-e', 자식글], { stdio: ['ignore', 'pipe', 'pipe'] });
  const 끝남 = new Promise((res) => 자식.on('close', res));
  await new Promise((res, rej) => { 자식.stdout.on('data', (d) => { if (String(d).includes('LOCKED')) res(); }); 자식.on('error', rej); 자식.on('close', () => res()); });
  const 시작 = Date.now();
  const r = 오리진.지시로컬기록([{ id: 'e3e3e3e3-3333-4333-8333-333333333333', dept: 'PATH', title: '경합 지시' }], { env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  assert.equal(await 끝남, 0);
  assert.ok(Date.now() - 시작 >= 300, 'jsonl 잠금이 풀릴 때까지 기다렸다');
  assert.deepEqual(r.errors, []); assert.deepEqual(r.jsonlAdded, ['e3e3e3e3-3333-4333-8333-333333333333']);
  const 글 = fs.readFileSync(자리.지시, 'utf8');
  for (const id of ['c1c1c1c1-1111-4111-8111-111111111111', 'd2d2d2d2-2222-4222-8222-222222222222', 'e3e3e3e3-3333-4333-8333-333333333333']) assert.ok(글.includes(id), `줄이 남았다: ${id}`);
  assert.equal(fs.existsSync(`${자리.지시}.lock`), false, '잠금 파일을 남기지 않는다');
});

test('102. [GB2] 진행 중 지시가 200건이어도 새 done 전환을 먼저 싣는다', () => {
  const u = (i, status) => ({ id: `${String(i).padStart(8, '0')}-0000-4000-8000-000000000000`, status });
  const 진행 = Array.from({ length: 200 }, (_, i) => u(i + 1, 'building'));
  const 새끝 = [u(900, 'done')]; const 옛끝 = [u(901, 'done')];
  const 고른 = 오리진.지시갱신고르기([...옛끝, ...진행, ...새끝], 200, { [옛끝[0].id]: 'x' });
  assert.equal(고른.length, 200);
  assert.equal(고른[0].id, 새끝[0].id, '새 done이 맨 앞');
  assert.ok(!고른.some((x) => x.id === 옛끝[0].id), '이미 보고한 done이 맨 뒤라 잘린다');
  assert.equal(고른.filter((x) => x.status === 'building').length, 199);
});

test('103. [GB3] 앞 8자가 같은 지시 — 요청.md 줄은 전체 id 표식으로 따로 남고, 옛 짧은 태그 줄은 충돌이 없을 때만 같은 지시로 본다. 지시진행찾기도 충돌 무리는 전체 id로만 맞춘다', (t) => {
  const 자리 = 오리진자리(t);
  const 하나 = 'abcdef12-1111-4111-8111-111111111111'; const 둘 = 'abcdef12-2222-4222-8222-222222222222';
  const 옵션 = { env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 };
  assert.ok(오리진.요청줄({ directiveId: 하나, priority: '보통', title: '제목', body: '' }).endsWith(`[대표 지시 #abcdef12] (보통) 제목 (원문: docs/오리진/수집함/대표지시.jsonl) (id:${하나})`.slice(-60)));
  const r1 = 오리진.지시로컬기록([{ id: 하나, dept: 'LAB', title: '첫 지시' }, { id: 둘, dept: 'LAB', title: '둘째 지시' }], 옵션);
  assert.deepEqual(r1.requestAdded, [하나, 둘], '짧은 태그가 같아도 둘 다 적는다');
  const 요청 = fs.readFileSync(자리.요청, 'utf8');
  assert.equal(요청.split('[대표 지시 #abcdef12]').length - 1, 2);
  assert.ok(요청.includes(`(id:${하나})`) && 요청.includes(`(id:${둘})`));
  assert.deepEqual(오리진.지시로컬기록([{ id: 하나, dept: 'LAB', title: '첫 지시' }, { id: 둘, dept: 'LAB', title: '둘째 지시' }], 옵션).requestAdded, [], '다시 불러도 늘지 않는다');
  // 옛 줄(전체 id 표식 없음) 호환 — 충돌이 없으면 같은 지시로 보고 다시 쓰지 않는다
  assert.equal(오리진.요청에있음('- [ ] [대표 지시 #abcdef12] (보통) 옛 줄\n', 하나, new Set([하나])), true);
  // 앞 8자가 같은 다른 id를 알고 있으면 옛 줄만으로는 어느 지시인지 몰라 새 줄을 쓴다
  assert.equal(오리진.요청에있음('- [ ] [대표 지시 #abcdef12] (보통) 옛 줄\n', 둘, new Set([하나, 둘])), false);
  // 그 태그 줄이 다른 전체 id 표식을 달고 있으면 새 줄을 쓴다
  assert.equal(오리진.요청에있음(`- [ ] [대표 지시 #abcdef12] (보통) x (id:${하나})\n`, 둘, new Set([둘])), false);
  // 옛 줄만 있는 요청.md + jsonl에 하나가 있는 상태에서 둘이 오면 둘의 줄을 새로 적는다
  const 자리2 = 오리진자리(t);
  fs.writeFileSync(자리2.지시, `${JSON.stringify({ directiveId: 하나, title: '옛 지시' })}\n`);
  fs.appendFileSync(자리2.요청, '\n## LAB\n\n- [ ] [대표 지시 #abcdef12] (보통) 옛 지시 (원문: docs/오리진/수집함/대표지시.jsonl)\n');
  const r2 = 오리진.지시로컬기록([{ id: 둘, dept: 'LAB', title: '새 지시' }], { env: 자리2.env, repoRoot: 자리2.뿌리, clock: 시계 });
  assert.deepEqual(r2.requestAdded, [둘]);
  assert.ok(fs.readFileSync(자리2.요청, 'utf8').includes(`(id:${둘})`));
  // 지시진행찾기: 충돌 무리는 짧은 태그로 맞추지 않는다
  const 장 = (id, 상태, 글) => ({ id, 머리: { 상태 }, 줄들: [{ 글 }] });
  const 지시줄 = [{ directiveId: 하나 }, { directiveId: 둘 }];
  assert.deepEqual(오리진.지시진행찾기(지시줄, [장('261207-LAB-short', '검수중', '[대표 지시 #abcdef12]')]), [], '짧은 태그만으로는 누구 것인지 모른다');
  assert.deepEqual(오리진.지시진행찾기(지시줄, [장('261207-LAB-full', '검수중', `[대표 지시 #abcdef12] (id:${둘})`)]), [{ id: 둘, status: 'reviewing', linkedCardId: '261207-LAB-full' }]);
  // 충돌이 없으면 짧은 태그로 여전히 맞춘다(옛 장 호환)
  assert.deepEqual(오리진.지시진행찾기([{ directiveId: 하나 }], [장('261207-LAB-short', '검수중', '[대표 지시 #abcdef12]')]), [{ id: 하나, status: 'reviewing', linkedCardId: '261207-LAB-short' }]);
});

test('104. [GD4] 오리진 두 번째(회신) sync가 실패하면 동기화실행은 ok:false · CLI 종료 코드 1', async (t) => {
  for (const 둘째 of ['throw', 'null', 'notok']) {
    const 자리 = 오리진자리(t);
    let 차례 = 0;
    const connect = async () => ({ post: async (경로) => {
      if (경로 === '/api/logout') return { ok: true };
      차례 += 1;
      if (차례 === 1) return { ok: true, pendingDirectives: [{ id: 'f4f4f4f4-4444-4444-8444-444444444444', dept: 'LAB', title: '회신 실패 지시' }], pendingCardActions: [] };
      if (둘째 === 'throw') throw new Error('연결 끊김');
      return 둘째 === 'null' ? null : { ok: false, reason: 'STALE' };
    } });
    const 줄 = [];
    const 코드 = await 오리진CLI.main(['--실행'], { out: (s) => 줄.push(s), 동기화: (o) => 오리진동기(자리, { ...o, connect }) });
    assert.equal(코드, 1, 둘째);
    assert.match(줄[0], /2차 회신 실패/, 둘째);
    const r = await 오리진동기(자리, { connect: async () => ({ post: async (경로) => (경로 === '/api/logout' ? { ok: true } : { ok: true, pendingDirectives: [], pendingCardActions: [] }) }) });
    assert.equal(r.ok, true, '다음 회차는 밀린 ack를 보내고 성공한다');
  }
});

test('105. [카본 B1] 로그아웃은 중단된 동기화 signal을 다시 쓰지 않는다 — 연결 fetch는 /api/logout에 따로 2초 마감, finally 로그아웃도 따로 마감', async (t) => {
  for (const 모듈 of [오리진, 조종석]) {
    const ac = new AbortController(); ac.abort();
    const 받은 = [];
    const f = 모듈.신호fetch(ac.signal, (u, i) => { 받은.push([u, i.signal]); return 'ok'; });
    f('https://x.example/api/origin-board/sync', { method: 'POST', signal: AbortSignal.timeout(1000) });
    f('https://x.example/api/logout', { method: 'POST', signal: ac.signal });
    assert.equal(받은[0][1], ac.signal, '동기화 요청은 마감 signal을 잇는다');
    assert.notEqual(받은[1][1], ac.signal); assert.equal(받은[1][1].aborted, false, '로그아웃은 중단되지 않은 따로 마감');
  }
  // 동기화 중 마감 signal이 중단돼도 finally 로그아웃은 살아 있는 signal로 보낸다
  const 로그아웃신호 = [];
  const 자리 = 오리진자리(t);
  자리.쓰기('261207-SHIFT-b1', { 제목: '장', 상태: '설계중' });
  const ac = new AbortController();
  const connect = async () => ({ post: async (경로, 몸, o) => {
    if (경로 === '/api/logout') { 로그아웃신호.push(o?.signal); return { ok: true }; }
    ac.abort();
    return { ok: true, pendingDirectives: [], pendingCardActions: [] };
  } });
  const r = await 오리진동기(자리, { connect, signal: ac.signal });
  assert.equal(r.ok, false); assert.equal(r.timeout, true);
  assert.equal(로그아웃신호.length, 1); assert.ok(로그아웃신호[0] && 로그아웃신호[0] !== ac.signal && !로그아웃신호[0].aborted);
  const 폴더 = 임시(t); const ac2 = new AbortController();
  const 신호2 = [];
  const connect2 = async () => ({ post: async (경로, 몸, o) => {
    if (경로 === '/api/logout') { 신호2.push(o?.signal); return { ok: true }; }
    ac2.abort();
    return { ok: true, pendingCommands: [{ id: 'q1', action: 'refresh-fuel' }] };
  } });
  const r2 = await 조종석.동기화실행({ env: { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 }, connect: connect2, dryRun: false, boardFile: null, clock: 시계, signal: ac2.signal });
  assert.equal(r2.ok, false);
  assert.equal(신호2.length, 1); assert.ok(신호2[0] && !신호2[0].aborted);
  for (const 파일 of ['오리진워크스페이스동기.js', '워크스페이스조종석동기.js']) {
    const 글 = fs.readFileSync(path.join(__dirname, '..', 'tools', 'lib', 파일), 'utf8');
    assert.ok(!글.includes('fetch(u, { ...i, signal })'), `${파일}: 닫힌 signal로 모든 요청을 덮어쓰지 않는다`);
    assert.ok(글.includes('fetchImpl: 신호fetch(signal)'), 파일);
  }
});

test('106. [카본 B4] 제어 문자 제거 · 공백 정리 뒤에 생기는 태그 흉내도 푼다', (t) => {
  const 자리 = 오리진자리(t);
  const 진짜 = 'a7a7a7a7-1111-4111-8111-111111111111'; const 가짜 = 'b8b8b8b8-2222-4222-8222-222222222222';
  const 흉내들 = ['[대표\u200e지시 #a7a7a7a7]', '[대표 지시\u202e#a7a7a7a7]', '[\u2066대표 지시 #a7a7a7a7]', '[대표\t지시 #a7a7a7a7]', `(id:${진짜})`, `( ID : ${진짜})`];
  const r = 오리진.지시로컬기록([{ id: 가짜, dept: 'LAB', title: `제목 ${흉내들.join(' ')}`, body: `본문 ${흉내들.join(' ')}` }], { env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  assert.deepEqual(r.requestAdded, [가짜]);
  const 요청 = fs.readFileSync(자리.요청, 'utf8');
  assert.ok(!요청.includes('[대표 지시 #a7a7a7a7]'), 요청);
  assert.ok(!요청.includes(`(id:${진짜})`), 요청);
  const 기록 = JSON.parse(fs.readFileSync(자리.지시, 'utf8').trim());
  for (const k of ['title', 'body']) {
    assert.ok(!/\[\s*대표\s*지시\s*#/.test(기록[k]), `${k}: ${기록[k]}`);
    assert.ok(!/\(\s*id\s*:/i.test(기록[k]), `${k}: ${기록[k]}`);
  }
  // 흉내 낸 진짜 지시가 나중에 와도 이미 있는 것으로 오인하지 않고 적는다
  const r2 = 오리진.지시로컬기록([{ id: 진짜, dept: 'LAB', title: '진짜 지시' }], { env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  assert.deepEqual(r2.requestAdded, [진짜]);
});

// ── 2026-12-08 교차 검수 P1 회귀(GC2~GC8 · C1~C6 · GE3~GE6 · E1 · E2 · B1) ──────────────────────────────

const BOM = String.fromCharCode(0xfeff);

test('107. [GC2 · C4] 오리진 상태 파일 — BOM은 걷고 읽고, 손상 · 꼴 불일치는 빈 상태로 덮어쓰지 않고 멈춘다(로그인 0회)', async (t) => {
  const 자리 = 오리진자리(t);
  자리.쓰기('261208-SHIFT-state', { 제목: '상태 장', 상태: '설계중' });
  const 상태파일 = path.join(자리.env.LOCALAPPDATA, 'synk', 'ops', 'origin-ws-sync.json');
  fs.mkdirSync(path.dirname(상태파일), { recursive: true });
  const did = 'c4c4c4c4-0000-4000-8000-000000000001';
  // BOM이 붙은 멀쩡한 파일은 그대로 읽는다
  fs.writeFileSync(상태파일, `${BOM}${JSON.stringify({ version: 1, ackDirectiveIds: [did], reportedDone: { [did]: '2026-12-07T00:00:00.000Z' } })}`);
  assert.deepEqual(오리진.상태읽기(상태파일).ackDirectiveIds, [did]);
  assert.deepEqual(Object.keys(오리진.상태읽기(상태파일).reportedDone), [did]);
  // 없는 파일은 빈 상태
  assert.deepEqual(오리진.상태읽기(path.join(path.dirname(상태파일), '없음.json')).ackDirectiveIds, []);
  const 손상들 = [
    '{"ackDirectiveIds": [',
    '[1, 2]',
    'null',
    JSON.stringify({ ackDirectiveIds: did }),
    JSON.stringify({ actionResults: {} }),
    JSON.stringify({ retryDirectives: 'x' }),
    JSON.stringify({ reportedDone: [did] }),
  ];
  for (const 글 of 손상들) {
    fs.writeFileSync(상태파일, 글);
    assert.throws(() => 오리진.상태읽기(상태파일), (e) => e.상태못읽음 === true && /오리진 동기화 상태 파일을 읽지 못했어요/.test(e.message), 글);
    const 서버 = 가짜오리진서버();
    let 연결 = 0;
    const r = await 오리진동기(자리, { connect: async (o) => { 연결 += 1; return 서버.connect(o); } });
    assert.deepEqual([r.ok, r.sent, r.stateUnreadable], [false, false, true], `${글} → ${JSON.stringify(r)}`);
    assert.equal(fs.readFileSync(상태파일, 'utf8'), 글, '손상된 상태 파일을 덮어쓰지 않았다');
    assert.equal(연결, 0, '로그인하지 않았다');
  }
  // 읽기 오류(폴더 자리)도 빈 상태로 보지 않는다
  fs.rmSync(상태파일); fs.mkdirSync(상태파일);
  assert.throws(() => 오리진.상태읽기(상태파일), (e) => e.상태못읽음 === true);
  fs.rmdirSync(상태파일);
});

test('108. [GC3] 결정 로그 — 로그 파일 잠금이 바쁘면 판을 고치지 않고 보류하고, 운영상태폴더를 주면 그 폴더에 로그를 둔다', async (t) => {
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261208-SHIFT-loglock', { 제목: '로그 잠금 장', 상태: '유호님께' });
  fs.mkdirSync(path.dirname(자리.로그), { recursive: true });
  const 잠금 = path.join(path.dirname(자리.로그), `.${path.basename(자리.로그)}.lock`);
  fs.writeFileSync(잠금, 'pid 1 다른 동기화');
  const 경고들 = [];
  const r = await 오리진.카드결정반영([{ actionId: '10810810-0000-4000-8000-000000000001', cardId: '261208-SHIFT-loglock', decision: 'hold', designFingerprint: 지문(p), note: '잠시' }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그, 경고들 });
  assert.deepEqual(r, [], '결과를 확정하지 않는다(다음 회차에 다시)');
  assert.equal(경고들.length, 1); assert.match(경고들[0].error, /결정 로그를 쓰지 못해/);
  assert.equal(판도구.장불러오기(p).머리.상태, '유호님께', '판을 고치지 않았다');
  assert.ok(!fs.existsSync(자리.로그) || !fs.readFileSync(자리.로그, 'utf8').trim(), '로그를 덮어쓰지 않았다');
  fs.rmSync(잠금);
  // 잠금이 풀리면 반영하고, 로그 잠금 파일은 남기지 않는다
  const r2 = await 오리진.카드결정반영([{ actionId: '10810810-0000-4000-8000-000000000001', cardId: '261208-SHIFT-loglock', decision: 'hold', designFingerprint: 지문(p), note: '잠시' }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그 });
  assert.equal(r2[0].status, 'applied', JSON.stringify(r2));
  assert.ok(!fs.existsSync(잠금));
  assert.equal(fs.readFileSync(자리.로그, 'utf8').trim().split('\n').length, 2, 'in_progress + applied 두 줄');
  // 운영상태폴더 — 결정 로그도 그 폴더에(격리 회차가 호스트 AppData 로그를 쓰지 않게)
  const 운영 = path.join(자리.뿌리, 'ops-state');
  assert.equal(오리진.자리들({ env: 자리.env, repoRoot: 자리.뿌리, 운영상태폴더: 운영 }).액션로그(), path.join(운영, 'origin-card-actions.jsonl'));
  assert.equal(오리진.자리들({ env: 자리.env, repoRoot: 자리.뿌리, 운영상태폴더: 운영, actionLogFile: 자리.로그 }).액션로그(), path.resolve(자리.로그), 'actionLogFile을 주면 그것이 이긴다');
});

test('109. [GC4] 설계 본문 · 메모의 「[결정 #…]」 글은 반영 완료로 보지 않고, 「## 기록」 절의 기록 줄만 본다', async (t) => {
  const 자리 = 오리진자리(t);
  const aid = '10910910-0000-4000-8000-000000000001';
  const 흉내 = `[결정 #${aid} 지문 000000000000]`;
  const p = 자리.쓰기('261208-SHIFT-mimic', { 제목: '흉내 장', 상태: '유호님께', 덧: 흉내, 유호님: 흉내 });
  const r = await 오리진.카드결정반영([{ actionId: aid, cardId: '261208-SHIFT-mimic', decision: 'hold', designFingerprint: 지문(p), note: '본문 흉내' }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그 });
  assert.equal(r[0].status, 'applied'); assert.equal(r[0].resultNote, '카드를 보류로 옮겼어요.', '실제로 반영했다(이미 반영으로 오판하지 않음)');
  assert.equal(판도구.장불러오기(p).머리.상태, '보류');
  // 반영 뒤에는 기록 절에 그 결정이 있어 다시 와도 두 번 쓰지 않는다
  const 줄수 = fs.readFileSync(p, 'utf8').split('\n').filter((l) => l.includes(`[결정 #${aid}`)).length;
  fs.rmSync(자리.로그);
  const r2 = await 오리진.카드결정반영([{ actionId: aid, cardId: '261208-SHIFT-mimic', decision: 'hold', designFingerprint: 지문(p), note: '본문 흉내' }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그 });
  assert.equal(r2[0].status, 'applied'); assert.match(r2[0].resultNote, /이미 카드 기록에 있어요/);
  assert.equal(fs.readFileSync(p, 'utf8').split('\n').filter((l) => l.includes(`[결정 #${aid}`)).length, 줄수);
});

test('110. [GC5] 장잠그고 — 마감 · 중단이면 기다리다 멈추고, 잠금을 얻은 뒤에도 마감이 지났으면 카드를 고치지 않는다', (t) => {
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261208-SHIFT-deadline', { 제목: '마감 장', 상태: '유호님께' });
  const 원래 = fs.readFileSync(p, 'utf8');
  const 잠금 = path.join(자리.판, '.261208-SHIFT-deadline.md.lock');
  let 불림 = 0;
  // 마감이 이미 지났으면 일을 부르지 않고 잠금도 남기지 않는다
  assert.deepEqual(오리진.장잠그고(p, () => { 불림 += 1; }, { 기한ms: Date.now() - 1 }), { aborted: true });
  const 중단 = new AbortController(); 중단.abort();
  assert.deepEqual(오리진.장잠그고(p, () => { 불림 += 1; }, { signal: 중단.signal }), { aborted: true });
  assert.equal(불림, 0); assert.ok(!fs.existsSync(잠금));
  // 다른 회차가 잠금을 쥐고 있으면 5초가 아니라 마감(0.3초)에 멈춘다
  fs.writeFileSync(잠금, 'pid 1 오리진판');
  const 시작 = Date.now();
  assert.deepEqual(오리진.장잠그고(p, () => { 불림 += 1; }, { 기한ms: Date.now() + 300 }), { aborted: true });
  assert.ok(Date.now() - 시작 < 2000, `마감에 맞춰 멈췄다(${Date.now() - 시작}ms)`);
  fs.rmSync(잠금);
  // 판직접반영도 마감이 지났으면 카드를 고치지 않고 busy(다음 회차)로 돌아온다
  const r = 오리진.판직접반영(p, { actionId: '11011011-0000-4000-8000-000000000001', decision: 'hold', designFingerprint: 지문(p), note: '늦음' },
    { 지금ms: () => Date.now(), 기한ms: Date.now() - 1 });
  assert.equal(r.status, 'busy'); assert.equal(r.aborted, true);
  assert.equal(fs.readFileSync(p, 'utf8'), 원래, '카드를 고치지 않았다');
  assert.ok(!fs.existsSync(잠금), '잠금을 남기지 않았다');
  // 마감 안이면 그대로 반영한다
  const r2 = 오리진.판직접반영(p, { actionId: '11011011-0000-4000-8000-000000000001', decision: 'hold', designFingerprint: 지문(p), note: '제때' },
    { 지금ms: () => Date.now(), 기한ms: Date.now() + 10_000 });
  assert.equal(r2.status, 'applied');
});

test('111. [GC6 · C5] directiveUpdates 기아 방지 — 진행 200건이 이미 보고됐어도 201번째 바뀐 진행이 실리고, 새 done 1,200건이 진행을 밀어내지 않는다', () => {
  const u = (i, status, 덧 = {}) => ({ id: `${String(i).padStart(8, '0')}-2222-4222-8222-222222222222`, status, ...덧 });
  const 서명 = (x) => `${x.status}|${x.linkedCardId || ''}|${x.resultNote || ''}`;
  // ① 이미 같은 진행을 보고한 200건 + 바뀐 진행 1건
  const 옛진행 = Array.from({ length: 200 }, (_, i) => u(i + 1, 'building', { linkedCardId: `card-${i + 1}` }));
  const 바뀐 = u(201, 'reviewing', { linkedCardId: 'card-201' });
  const 보고진행 = Object.fromEntries(옛진행.map((x) => [x.id, 서명(x)]));
  보고진행[바뀐.id] = 'building|card-201|';
  const 고른1 = 오리진.지시갱신고르기([...옛진행, 바뀐], 200, {}, 보고진행);
  assert.equal(고른1.length, 200); assert.equal(고른1[0].id, 바뀐.id, '바뀐 진행이 맨 앞에 실린다');
  // ② 새 done 1,200건 + 새 진행 50건 — 진행 50건은 모두 실린다
  const 새끝 = Array.from({ length: 1200 }, (_, i) => u(10_000 + i, 'done'));
  const 새진행 = Array.from({ length: 50 }, (_, i) => u(20_000 + i, 'building'));
  const 고른2 = 오리진.지시갱신고르기([...새끝, ...새진행], 200, {}, {});
  assert.equal(고른2.length, 200);
  assert.equal(고른2.filter((x) => x.status === 'building').length, 50, '새 진행이 새 done 폭주에 밀리지 않는다');
  // ③ 둘 다 넘치면 절반씩 나눠 번갈아 싣는다
  const 많은진행 = Array.from({ length: 300 }, (_, i) => u(30_000 + i, 'planned'));
  const 고른3 = 오리진.지시갱신고르기([...새끝, ...많은진행], 200, {}, {});
  assert.deepEqual([고른3.filter((x) => x.status === 'done').length, 고른3.filter((x) => x.status === 'planned').length], [100, 100]);
  assert.deepEqual(고른3.slice(0, 4).map((x) => x.status), ['done', 'planned', 'done', 'planned']);
  // ④ 보고됨더하기는 이미 있는 id의 시각을 덮어쓰지 않는다 · 상한은 10000
  const 앞 = { [새끝[0].id]: '2026-01-01T00:00:00.000Z' };
  const 판 = { snapshot: { directiveUpdates: [새끝[0], 새끝[1]] } };
  const 뒤 = 오리진.보고됨더하기(앞, 판, '2026-12-08T00:00:00.000Z');
  assert.equal(뒤[새끝[0].id], '2026-01-01T00:00:00.000Z'); assert.equal(뒤[새끝[1].id], '2026-12-08T00:00:00.000Z');
  assert.equal(오리진.한도.reportedDone, 10000);
  // ⑤ 상한을 넘으면 지금 지시 목록에 없는 id부터 뺀다(지금 있는 옛 완료는 남는다)
  const 넘침 = Object.fromEntries(Array.from({ length: 10_001 }, (_, i) => [`${String(i).padStart(8, '0')}-3333-4333-8333-333333333333`, new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString()]));
  const 가장옛 = `${String(0).padStart(8, '0')}-3333-4333-8333-333333333333`;
  const 정리 = 오리진.보고됨정리(넘침, [가장옛]);
  assert.equal(Object.keys(정리).length, 10_000); assert.ok(정리[가장옛], '지금 목록에 있는 가장 옛 완료는 남는다');
});

test('112. [GC6] 동기화 뒤 reportedProgress — 서버에 보낸 비완료 진행 서명을 남기고, 완료된 지시는 정리한다', async (t) => {
  const 자리 = 오리진자리(t);
  const did = 'a1a1a1a1-6666-4666-8666-666666666666';
  오리진.지시로컬기록([{ id: did, dept: 'SHIFT', title: '진행 지시' }], { env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  const p = 자리.쓰기('261208-SHIFT-progress', { 제목: '진행 장', 상태: '만드는중', 덧: `[대표 지시 #${did.slice(0, 8)}]` });
  const 서버 = 가짜오리진서버();
  const r1 = await 오리진동기(자리, { connect: 서버.connect });
  assert.equal(r1.ok, true, JSON.stringify(r1));
  assert.equal(오리진상태(자리).reportedProgress[did], 'building|261208-SHIFT-progress|');
  // 완료되면 reportedProgress에서 빠지고 reportedDone으로 간다
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('- 상태: 만드는중', '- 상태: 반영됨'));
  const r2 = await 오리진동기(자리, { connect: 서버.connect });
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.equal(오리진상태(자리).reportedProgress[did], undefined);
  assert.ok(오리진상태(자리).reportedDone[did]);
});

test('113. [GC7] 설계요약 — 「만들 것」이 길어도 「완료 조건」 몫을 남겨 600자 안에 함께 싣는다', (t) => {
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261208-SHIFT-summary', { 제목: '긴 설계', 상태: '유호님께' });
  const 긴글 = Array.from({ length: 80 }, (_, i) => `- 화면 조각 ${i}번을 만든다`).join('\n');
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('- 화면', 긴글).replace('- [ ] 된다', '- [ ] 견적이 3초 안에 나온다'));
  const 요약 = 오리진.설계요약(판도구.장불러오기(p));
  assert.ok(요약.length <= 600, `${요약.length}자`);
  assert.match(요약, /만들 것: - 화면 조각 0번/);
  assert.match(요약, /완료 조건: - \[ \] 견적이 3초 안에 나온다/, '완료 조건이 잘리지 않았다');
});

test('114. [GC8 · C2] SYNK_ORIGIN_WS_SYNC_ALLOW_TEST=1이어도 시험 자리에서는 주입 connect 없이 연결하지 않는다 · 정리대기 2.5초', async (t) => {
  const 자리 = 오리진자리(t);
  자리.쓰기('261208-SHIFT-allow', { 제목: '우회 장', 상태: '설계중' });
  const env = { ...자리.env, SYNK_ORIGIN_WS_SYNC_ALLOW_TEST: '1' };
  assert.deepEqual(await 오리진.동기화실행({ env, repoRoot: 자리.뿌리, dryRun: false }), { ok: false, skipped: true, reason: 'TEST_NO_CONNECT' });
  assert.deepEqual(await 오리진.비차단동기화({ env, repoRoot: 자리.뿌리 }), { ok: false, skipped: true, reason: 'TEST_NO_CONNECT' });
  const 글 = fs.readFileSync(path.join(__dirname, '..', 'tools', 'lib', '오리진워크스페이스동기.js'), 'utf8');
  assert.ok(!글.includes('SYNK_ORIGIN_WS_SYNC_ALLOW_TEST'), '우회 환경 변수를 읽지 않는다');
  for (const 파일 of ['오리진워크스페이스동기.js', '워크스페이스조종석동기.js']) {
    assert.match(fs.readFileSync(path.join(__dirname, '..', 'tools', 'lib', 파일), 'utf8'), /const 정리대기ms = 2500;/, 파일);
  }
});

test('115. [C1 · C6] 첫 sync POST가 실패하면 sent:false, 카드 결정 반영 중 마감이 지나면 회신할 것이 없어도 ok로 보고하지 않는다', async (t) => {
  const 자리 = 오리진자리(t);
  자리.쓰기('261208-SHIFT-sent', { 제목: '보냄 장', 상태: '설계중' });
  // ① 로그인은 됐지만 첫 POST가 실패 — 판이 서버에 닿지 않았다
  const r1 = await 오리진동기(자리, { connect: async () => ({ post: async (경로) => { if (경로 === '/api/logout') return { ok: true }; throw new Error('ECONNRESET'); } }) });
  assert.deepEqual([r1.ok, r1.sent], [false, false], JSON.stringify(r1));
  // ② 카드 결정 반영(runBoardCli)이 마감을 넘기면 시간끝
  const p = 자리.쓰기('261208-SHIFT-late', { 제목: '늦은 장', 상태: '유호님께' });
  const 서버 = 가짜오리진서버({ cardActions: [{ actionId: '11511511-0000-4000-8000-000000000001', cardId: '261208-SHIFT-late', decision: 'approve', designFingerprint: 지문(p) }] });
  const r2 = await 오리진동기(자리, { connect: 서버.connect, 시간제한ms: 1500,
    runBoardCli: async () => { await 잠깐(1700); return { status: null, timedOut: true }; } });
  assert.equal(r2.ok, false, JSON.stringify(r2)); assert.equal(r2.timeout, true); assert.equal(r2.sent, true);
  assert.equal(r2.단계, '카드 결정 반영 뒤');
});

// ── 조종석(GE3~GE6 · E1 · E2 · B1) ───────────────────────────────────────────

test('116. [GE5 · E1] worker-stop BUSY_SESSIONS — errorSummary는 전용 안내(열려 있는 작업 세션)를 지키고, 오류 글이 없을 때만 바쁨글이다', async () => {
  const 세션 = await 조종석.안전명령실행({ id: 's1', action: 'worker-stop' }, { env: { NODE_TEST_CONTEXT: '1' }, clock: 시계,
    handlers: { 'worker-stop': () => 조종석.정지판정({ code: 75, stdout: 'LOCKS_HELD\nBUSY_SESSIONS\n' }) } });
  assert.equal(세션.status, 'failed'); assert.equal(세션.errorSummary, '열려 있는 작업 세션이 있어 서버를 끄지 않았어요.');
  const 슬롯 = await 조종석.안전명령실행({ id: 's2', action: 'worker-stop' }, { env: { NODE_TEST_CONTEXT: '1' }, clock: 시계,
    handlers: { 'worker-stop': () => ({ ok: false, busy: true }) } });
  assert.equal(슬롯.errorSummary, 조종석.바쁨글);
});

test('117. [GE3 · E2] 시간제한ms만 준 동기화실행은 안쪽 AbortSignal로 로그인 · POST를 실제로 멈춘다', async (t) => {
  const 폴더 = 임시(t);
  const env = { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 };
  let 연결signal = null; let 보낸signal = null; const 로그아웃 = [];
  const connect = async (o) => {
    연결signal = o?.signal || null;
    return { post: (경로, 몸, opt) => {
      if (경로 === '/api/logout') { 로그아웃.push(opt); return Promise.resolve({ ok: true }); }
      보낸signal = opt?.signal || null;
      // 응답하지 않는 서버 — signal이 멈춰야만 끝난다
      return new Promise((res, rej) => { opt?.signal?.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true }); });
    } };
  };
  const 시작 = Date.now();
  const r = await 조종석.동기화실행({ env, connect, dryRun: false, boardFile: null, clock: 시계, 시간제한ms: 400,
    probeAuto: async () => ({ status: 'running' }), probeWorker: async () => ({ status: 'stopped' }) });
  assert.equal(r.ok, false); assert.equal(r.timeout, true, JSON.stringify(r));
  assert.ok(Date.now() - 시작 < 5000, `마감에 맞춰 멈췄다(${Date.now() - 시작}ms)`);
  assert.ok(연결signal && 보낸signal, 'connect · POST에 signal을 넘겼다');
  assert.equal(보낸signal.aborted, true, 'POST signal이 실제로 중단됐다');
  assert.equal(로그아웃.length, 1); assert.notEqual(로그아웃[0].signal, 보낸signal, '로그아웃은 중단된 signal을 다시 쓰지 않는다');
  // 바깥 signal을 주면 그것을 그대로 쓴다
  const 바깥 = new AbortController();
  setTimeout(() => 바깥.abort(), 200).unref?.();
  const r2 = await 조종석.동기화실행({ env, connect, dryRun: false, boardFile: null, clock: 시계, signal: 바깥.signal,
    probeAuto: async () => ({ status: 'running' }), probeWorker: async () => ({ status: 'stopped' }) });
  assert.equal(r2.ok, false); assert.equal(보낸signal, 바깥.signal);
});

test('118. [GE4] 조종석 상태 파일 — BOM은 걷고 읽고, updates 비배열 · done 비객체 손상은 빈 판으로 덮어쓰지 않고 보류한다', async (t) => {
  const 폴더 = 임시(t);
  const env = { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 };
  const 상태파일 = path.join(폴더, 'synk', 'ops', 'ws-cockpit-sync.json');
  fs.mkdirSync(path.dirname(상태파일), { recursive: true });
  fs.writeFileSync(상태파일, `${BOM}${JSON.stringify({ version: 1, updates: [], done: { 'cmd-1': '2026-12-07T00:00:00.000Z' } })}`);
  assert.deepEqual(조종석.상태읽기(상태파일).done, { 'cmd-1': '2026-12-07T00:00:00.000Z' });
  for (const 글 of [JSON.stringify({ updates: { a: 1 }, done: {} }), JSON.stringify({ updates: [], done: ['cmd-1'] }), JSON.stringify({ updates: 'x' })]) {
    fs.writeFileSync(상태파일, 글);
    assert.throws(() => 조종석.상태읽기(상태파일), (e) => e.상태못읽음 === true, 글);
    let 연결 = 0;
    const r = await 조종석.동기화실행({ env, dryRun: false, boardFile: null, clock: 시계, connect: async () => { 연결 += 1; return { post: async () => ({ ok: true }) }; } });
    assert.equal(r.stateUnreadable, true, 글); assert.equal(연결, 0);
    assert.equal(fs.readFileSync(상태파일, 'utf8'), 글, '손상된 파일을 덮어쓰지 않았다');
  }
});

test('119. [GE6 · B1] worker-stop — 세션 수(cnt)가 비었거나 정수가 아니면 BUSY_SESSIONS · 종료 75, auto-restart-timers는 wc 공백을 걷는다', (t) => {
  const s = 조종석.일꾼정지스크립트;
  const 검사 = s.indexOf('case "$cnt" in ""|*[!0-9]*) echo BUSY_SESSIONS; exit 75;; esac');
  assert.ok(검사 > 0 && 검사 < s.indexOf('if [ "$cnt" -gt 1 ]'), '정수 검사가 비교보다 앞선다');
  assert.ok(s.includes('sudo -n poweroff만 허용') || /runner는 일반 사용자 권한/.test(fs.readFileSync(path.join(__dirname, '..', 'tools', 'lib', '워크스페이스조종석동기.js'), 'utf8')), '권한 경계 주석');
  assert.ok(조종석.자동화원격['auto-restart-timers'].endsWith("wc -l | tr -d ' ')\""));
  if (process.platform === 'win32' || spawnSync('bash', ['-c', 'command -v flock'], { encoding: 'utf8' }).status !== 0) return;
  const 폴더 = 임시(t, 'synk-ge6-');
  const 사본 = s.replaceAll('/opt/synk-worker', 폴더).replace('sudo -n poweroff', 'echo POWEROFF_SIMULATED').replace('sleep 60', 'sleep 0');
  const 가짜bin = path.join(폴더, 'bin');
  fs.mkdirSync(가짜bin, { recursive: true });
  fs.writeFileSync(path.join(가짜bin, 'pgrep'), ['#!/bin/bash', 'echo 1001', 'exit 0', ''].join('\n'), { mode: 0o755 });
  // awk가 아무것도 내지 않는 환경(빈 cnt)
  fs.writeFileSync(path.join(가짜bin, 'awk'), ['#!/bin/bash', 'cat >/dev/null', 'exit 0', ''].join('\n'), { mode: 0o755 });
  const r = spawnSync('bash', ['-s'], { input: 사본, encoding: 'utf8', timeout: 20_000, env: { ...process.env, PATH: `${가짜bin}:${process.env.PATH}` } });
  assert.equal(r.status, 75, `${r.stdout} ${r.stderr}`); assert.match(r.stdout, /BUSY_SESSIONS/); assert.ok(!r.stdout.includes('POWEROFF_SIMULATED'));
});

test('R5-1. [GD1 · GD2 · GD3] 모든 장 요약 실패면 boardReadable:false · 「## 기록 예시」 · 미완성 · 다른 지문 표식은 반영으로 보지 않는다 · 6자 완료 조건 보존', async (t) => {
  const 자리 = 오리진자리(t);
  자리.쓰기('261205-PULSE-odd', { 제목: '이상한 장', 상태: '어딘가' });
  const 판 = 오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  assert.deepEqual([판.boardReadable, 판.snapshot.cards], [false, []]);
  fs.rmSync(path.join(자리.판, '261205-PULSE-odd.md'));
  const 부름 = [];
  const 해봄 = async (n, 꾸밈) => {
    const id = `f2200000-0000-4000-8000-00000000000${n}`; const cardId = `261205-SHIFT-gd2${n}`;
    const p = 자리.쓰기(cardId, { 제목: cardId, 상태: '유호님께' });
    fs.writeFileSync(p, 꾸밈(fs.readFileSync(p, 'utf8'), id));
    return (await 오리진.카드결정반영([{ actionId: id, cardId, decision: 'approve', designFingerprint: 지문(p) }],
      { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그, runBoardCli: (a) => { 부름.push(a); return { status: 0 }; } }))[0];
  };
  const 기록에 = (줄) => (글) => 글.replace('## 기록\n', `## 기록\n\n- 2026-12-07 12:00 유호님: 적음 — 메모 ${줄}\n`);
  await 해봄(1, (글, id) => 글.replace('## 재는 값', `## 기록 예시\n\n- 예 ${오리진.결정기록(id, 'abcdefabcdef')}\n\n## 재는 값`));
  await 해봄(2, (글, id) => 기록에(`[결정 #${id} 지문 abc`)(글));
  await 해봄(3, (글, id) => 기록에(오리진.결정기록(id, '000000000000'))(글));
  assert.equal(부름.length, 3, '닫힌 완전한 같은 지문 표식만 반영으로 본다');
  const q = 자리.쓰기('261205-SHIFT-short', { 제목: '짧은 완료', 상태: '유호님께' });
  const 긴글 = Array.from({ length: 80 }, (_, i) => `- 화면 조각 ${i}번을 만든다`).join('\n');
  fs.writeFileSync(q, fs.readFileSync(q, 'utf8').replace('- 화면', 긴글).replace('- [ ] 된다', '테스트 통과'));
  assert.match(오리진.설계요약(판도구.장불러오기(q)), /\n완료 조건: 테스트 통과(\n|$)/);
});

test('R5-2. [GF1 · GF2 · GF3] 공백 든 파일명 경로 통째 마스킹 · 상태 항목 꼴 오류 fail-closed · ALLOW_TEST 우회 없음', async (t) => {
  assert.equal(조종석.조종석글('오류: /home/runner/계약 김민수.pdf 확인'), '오류: [가림] 확인');
  assert.equal(조종석.조종석글('/data 공유/보고서 최종.docx'), '[가림]');
  assert.equal(조종석.조종석글('오류: /home/runner/x 정상 동작'), '오류: [가림] 정상 동작');
  assert.equal(조종석.조종석글('GET /api/ops-cockpit 실패'), 'GET /api/ops-cockpit 실패');
  const 파일 = path.join(임시(t), 's.json');
  for (const 판 of [{ done: { c1: null } }, { done: { c1: ' ' } }, { updates: [{ id: 'u1' }] }, { updates: [null] }]) {
    fs.writeFileSync(파일, JSON.stringify(판));
    assert.throws(() => 조종석.상태읽기(파일), (e) => e.상태못읽음 === true, JSON.stringify(판));
  }
  const env = { NODE_TEST_CONTEXT: 'child-v8', SYNK_OPS_COCKPIT_SYNC_ALLOW_TEST: '1' };
  assert.deepEqual(await 조종석.동기화실행({ env, dryRun: false }), { ok: false, skipped: true, reason: 'TEST_NO_CONNECT' });
  assert.equal((await 조종석.비차단동기화({ env })).reason, 'TEST_NO_CONNECT');
});

test('R6-1. [GA9] 판 결정 기록은 결정 종류 문구와 지문이 함께 맞아야 반영으로 보고, 잠금 안 재확인도 지문을 대조한다', (t) => {
  const id = 'f6600000-0000-4000-8000-000000000001';
  const 판글 = (줄) => `# 장\n\n## 기록\n\n- 2026-12-07 12:00 유호님: ${줄}\n`;
  const 승인줄 = 판글(`기획됨 — 유호님 「보셨음: 워크스페이스 승인」 글: 워크스페이스 설계 승인 ${오리진.결정기록(id, 'abcdef')}`);
  assert.equal(오리진.판에결정있음(승인줄, id, 'approve', 'abcdef'), true);
  assert.equal(오리진.판에결정있음(승인줄, id, 'approve'), true, '지문이 없으면 닫힌 완전 표식');
  for (const [d, fp] of [['hold', 'abcdef'], ['revise', 'abcdef'], ['approve', '000000'], ['other', 'abcdef']]) assert.equal(오리진.판에결정있음(승인줄, id, d, fp), false, `${d} ${fp}`);
  assert.equal(오리진.판에결정있음(판글(`적음 — 워크스페이스 수정 의견: 예 ${오리진.결정표식(id)}`), id, 'revise'), true, '구형 수정 의견 표식');
  assert.equal(오리진.판에결정있음(판글(`적음 — 워크스페이스 수정 의견: 예 ${오리진.결정표식(id)}`), id, 'hold'), false);
  // 잠금 안: 같은 id의 다른 지문 보류 기록은 반영으로 보지 않고 지금 지문으로 새로 적는다
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261208-SHIFT-ga9', { 제목: 'GA9 장', 상태: '유호님께', 기록: [`- 2026-12-07 12:00 유호님: 적음 — 워크스페이스 보류: 옛 ${오리진.결정기록(id, '000000000000')}`] });
  const fp = 지문(p);
  const r = 오리진.판직접반영(p, { actionId: id, cardId: '261208-SHIFT-ga9', decision: 'hold', designFingerprint: fp, note: '새' }, { 지금ms: () => Date.parse('2026-12-08T00:00:00Z') });
  assert.equal(r.status, 'applied'); assert.doesNotMatch(r.resultNote || '', /판 기록으로 확인/);
  assert.ok(fs.readFileSync(p, 'utf8').includes(`워크스페이스 보류: 새 ${오리진.결정기록(id, fp)}`));
  assert.equal(판도구.장불러오기(p).머리.상태, '보류');
});

test('R6-2. [A2 · GA6 · GA15] API 오류 문구 · 경로 뒤 콜론은 문장을 먹지 않고, 상태 파일의 잘못된 done 시각 · 손상 status는 멈춘다', (t) => {
  assert.equal(조종석.조종석글('GET /api/ops-cockpit 실패 (1.5s)'), 'GET /api/ops-cockpit 실패 (1.5s)');
  assert.equal(조종석.조종석글('GET /api/ops-cockpit 실패 — See config.json'), 'GET /api/ops-cockpit 실패 — See config.json');
  assert.match(조종석.조종석글('POST /api/ops-cockpit/sync 오류: 127.0.0.1 연결 거부'), /^POST \/api\/ops-cockpit\/sync 오류: \S+ 연결 거부$/);
  assert.equal(조종석.조종석글('오류: /home/runner/config: 설정을 찾을 수 없습니다. See config.json'), '오류: [가림]: 설정을 찾을 수 없습니다. See config.json');
  assert.equal(조종석.조종석글('/home/runner/계약 김민수.pdf'), '[가림]');
  assert.equal(조종석.조종석글('/data 공유/계약 김민수.pdf'), '[가림]');
  const 파일 = path.join(임시(t), 's.json');
  for (const 판 of [{ done: { c1: 'yesterday' } }, { done: { c1: '2026-13-45T99:00:00Z' } }, { updates: [{ id: 'u1', status: 'finished' }] }]) {
    fs.writeFileSync(파일, JSON.stringify(판));
    assert.throws(() => 조종석.상태읽기(파일), (e) => e.상태못읽음 === true, JSON.stringify(판));
  }
  fs.writeFileSync(파일, JSON.stringify({ done: { c1: '2026-12-07T00:00:00.000Z' }, updates: [{ id: 'u1', status: 'running' }] }));
  assert.equal(조종석.상태읽기(파일).updates[0].status, 'running');
});

test('R7-1. [GA9 · GA1 · A1 · GA12] 실제 결정 줄 꼴만 반영으로 보고, 공백 · 괄호 · 괄호 감싼 파일 경로를 가리고, 없는 달력 날짜 done은 멈춘다', (t) => {
  const id = 'f7700000-0000-4000-8000-000000000001'; const 판글 = (줄) => `# 장\n\n## 기록\n\n- 2026-12-07 12:00 유호님: ${줄}\n`;
  assert.equal(오리진.판에결정있음(판글(`적음 — 메모: 워크스페이스 설계 승인 ${오리진.결정기록(id, 'abcdef')}`), id, 'approve', 'abcdef'), false, '일반 적기 메모 인용');
  assert.equal(오리진.판에결정있음(판글(`보류 — 글: 워크스페이스 보류: 잠시 ${오리진.결정기록(id, 'abcdef')}`), id, 'hold', 'abcdef'), true);
  const 다른지문 = 판글(`적음 — 워크스페이스 수정 의견: 예 ${오리진.결정표식(id)} ${오리진.결정기록(id, '000000')}`);
  assert.equal(오리진.판에결정있음(다른지문, id, 'revise'), true, '지문 없이 물으면 닫힌 완전 표식');
  assert.equal(오리진.판에결정있음(다른지문, id, 'revise', 'abcdef'), false, '다른 지문 줄을 8자 표식으로 통과시키지 않는다');
  for (const [글, 나온] of [['/home/runner/승인 테스트이름.webm', '[가림]'], ['/home/runner/계약서 (김민수 최종).pdf.', '[가림].'],
    ['[/home/runner/계약 김민수.pdf]', '[[가림]]'], ['{/home/runner/계약 김민수.pdf}', '{[가림]}'], ['GET /api/ops-cockpit 실패 (1.5s)', 'GET /api/ops-cockpit 실패 (1.5s)'],
    ['오류: /home/runner/config: 설정을 찾을 수 없습니다. See config.json', '오류: [가림]: 설정을 찾을 수 없습니다. See config.json']]) assert.equal(조종석.조종석글(글), 나온, 글);
  assert.match(조종석.조종석글('POST /api/ops-cockpit/sync 오류: 127.0.0.1 연결 거부'), /^POST \/api\/ops-cockpit\/sync 오류: \S+ 연결 거부$/);
  // r8 A1 · GA1 · GA2: 숫자 든 긴 확장자와 줄:열 꼬리도 가리고, API 오류 문구는 그대로 둔다
  for (const [글, 나온] of [['/home/runner/자료 모음/기록 원본.sqlite', '[가림]'], ['/home/runner/자료 모음/기록 원본.sqlite3', '[가림]'],
    ['/home/runner/설정 모음/계약 김민수.json:7:3', '[가림]:7:3'], ['/home/runner/설정 모음/계약 김민수.json:7:3.', '[가림]:7:3.'],
    ['GET /api/ops-cockpit 실패 (1.5s)', 'GET /api/ops-cockpit 실패 (1.5s)'],
    ['오류: /home/runner/config: 설정을 찾을 수 없습니다. See config.json', '오류: [가림]: 설정을 찾을 수 없습니다. See config.json']]) assert.equal(조종석.조종석글(글), 나온, 글);
  assert.match(조종석.조종석글('POST /api/ops-cockpit/sync 오류: 127.0.0.1 연결 거부'), /^POST \/api\/ops-cockpit\/sync 오류: \S+ 연결 거부$/);
  // r8 A2 · GA16: 지문을 넘긴 revise는 8자 표식으로 물러나지 않고, 인용문 속 표식이 든 기획됨 줄은 결정 줄이 아니다
  assert.equal(오리진.판에결정있음(판글(`적음 — 워크스페이스 수정 의견: 예 ${오리진.결정표식(id)}`), id, 'revise', 'abcdef'), false, '지문 준 revise의 8자 표식');
  assert.equal(오리진.판에결정있음(판글(`적음 — 워크스페이스 수정 의견: 예 ${오리진.결정기록(id, 'abcdef')}`), id, 'revise', 'abcdef'), true);
  assert.equal(오리진.판에결정있음(판글(`기획됨 — 메모 글: 참고 "워크스페이스 설계 승인 ${오리진.결정기록(id, 'abcdef')}" 검토`), id, 'approve', 'abcdef'), false, '인용문 줄');
  assert.equal(오리진.판에결정있음(판글(`기획됨 — 메모 글: 참고 "워크스페이스 설계 승인 ${오리진.결정기록(id, 'abcdef')}" 검토`), id, 'approve'), false, '인용문 줄(지문 생략)');
  const 시작 = Date.now(); 조종석.조종석글(`/a/${'b '.repeat(20000)}`); assert.ok(Date.now() - 시작 < 500, '40 KB 최악 입력도 선형');
  const 파일 = path.join(임시(t), 's.json'); fs.writeFileSync(파일, JSON.stringify({ done: { c1: '2026-02-30T00:00:00.000Z' } }));
  assert.throws(() => 조종석.상태읽기(파일), (e) => e.상태못읽음 === true);
});
