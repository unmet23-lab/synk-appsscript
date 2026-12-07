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
  assert.ok(shift절.includes('- [ ] [대표 지시 #aaaaaaaa] (높음) 강의 견적 계산기 [가림] - 본문 [가림] 확인해 줘 (원문: docs/오리진/수집함/대표지시.jsonl)'), shift절);
  assert.match(요청, /## 전체\n\n- \[ \] \[대표 지시 #bbbbbbbb\] \(긴급\) 광고 \(대표 지시 aaaaaaaa\] 흉내 \(원문: docs\/오리진\/수집함\/대표지시\.jsonl\)\n$/);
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

test('4. 카드 결정 — approve(유호님께+지문 일치 → applied) · 지문 불일치(stale) · 설계중 approve 거부(failed) · hold · revise(CA5 · GA9)', (t) => {
  const 자리 = 오리진자리(t);
  const p1 = 자리.쓰기('261205-SHIFT-approve-me', { 제목: '승인할 장', 상태: '유호님께' });
  const p2 = 자리.쓰기('261205-SHIFT-draft', { 제목: '설계중 장', 상태: '설계중' });
  const 지문1 = 지문(p1); const 지문2 = 지문(p2);
  const 부름 = [];
  const runBoardCli = (args) => { 부름.push(args); return { status: 0, stdout: '됨', stderr: '' }; };
  // 서버 actionResults는 UUID만 받는다 — 카드 결정 id도 UUID(소문자로 맞춤, 카본 C3)
  const [A1, A2, A3, A4, A5, A6, A7, A8, A9] = Array.from({ length: 9 }, (_, i) => `a0000000-0000-4000-8000-00000000000${i + 1}`);
  const 결과 = 오리진.카드결정반영([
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
  assert.deepEqual(부름[0], ['상태', '261205-SHIFT-approve-me', '기획됨', '--누가', '유호님 · 워크스페이스', '--유호님', '보셨음: 워크스페이스 승인', '--본설계', 지문1]);
  assert.deepEqual(부름[1].slice(0, 5), ['상태', '261205-SHIFT-draft', '보류', '--누가', '유호님 · 워크스페이스']);
  assert.equal(부름[1][5], '--글'); assert.match(부름[1][6], /^워크스페이스 보류: 잠시 멈춤 \[가림\]$/);
  assert.deepEqual(부름[2].slice(0, 5), ['적기', '261205-SHIFT-draft', '--누가', '유호님 · 워크스페이스', '--글']);
  assert.ok(!부름[2][5].startsWith('--'), '메모가 옵션처럼 읽히지 않는다');
  assert.ok(부름[2][5].endsWith(`[결정 #${A5.slice(0, 8)}]`), '수정 의견 줄에 결정 표식을 붙인다(GC11)');
  assert.equal(부름.length, 3, '거절 · stale 결정은 오리진판을 부르지 않는다');
  for (const args of 부름) for (const a of args) assert.equal(typeof a, 'string');
  새지않음(결과); 새지않음(부름);
  // 같은 actionId를 다시 받아도 다시 반영하지 않는다(로그 멱등)
  const 다시 = 오리진.카드결정반영([{ actionId: A1, cardId: '261205-SHIFT-approve-me', decision: 'approve', designFingerprint: 지문1 }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그, runBoardCli });
  assert.deepEqual(다시.map((x) => x.status), ['applied']); assert.equal(부름.length, 3);
  // 오리진판이 거절하면 failed와 까닭
  const 거절 = 오리진.카드결정반영([{ actionId: A9, cardId: '261205-SHIFT-approve-me', decision: 'approve', designFingerprint: 지문1 }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그, runBoardCli: () => ({ status: 3, stdout: '', stderr: `거절: 유호님께 올린 뒤 설계가 바뀌었다 ${비밀들[3]}` }) });
  assert.equal(거절[0].status, 'failed'); assert.match(거절[0].resultNote, /설계가 바뀌었다/); 새지않음(거절);
});

test('5. 카드 결정 실제 반영 — 임시 판에서 오리진판.js 적기 · 상태 보류가 정적 인자로 장에 기록된다', (t) => {
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261205-SHIFT-real-board', { 제목: '실제 판 장', 상태: '설계중' });
  const fp = 지문(p);
  const 결과 = 오리진.카드결정반영([
    { actionId: 'b0000000-0000-4000-8000-000000000001', cardId: '261205-SHIFT-real-board', decision: 'revise', designFingerprint: fp, note: '버튼 문구를 더 쉽게 $(touch /tmp/x) ; rm -rf' },
    { actionId: 'b0000000-0000-4000-8000-000000000002', cardId: '261205-SHIFT-real-board', decision: 'hold', designFingerprint: fp, note: '다음 주에' },
  ], { env: 자리.env, repoRoot: 자리.뿌리, boardDir: 자리.판, actionLogFile: 자리.로그 });
  assert.deepEqual(결과.map((x) => x.status), ['applied', 'applied'], JSON.stringify(결과));
  const 장 = 판도구.장불러오기(p);
  assert.equal(장.머리.상태, '보류');
  const 기록 = fs.readFileSync(p, 'utf8');
  assert.ok(기록.includes('유호님 · 워크스페이스: 적음 — 워크스페이스 수정 의견: 버튼 문구를 더 쉽게 $(touch [가림]'), 기록);
  assert.match(기록, /유호님 · 워크스페이스: 보류 — .*워크스페이스 보류: 다음 주에/);
});

test('6. 오리진 2단계 sync — 지시 기록 · 카드 결정 뒤 두 번째 sync로 ack와 결과를 회신하고, 다음 회차는 다시 보내지 않는다', async (t) => {
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261205-PULSE-reel', { 제목: '릴스 장', 상태: '유호님께', 부서: 'PULSE' });
  const did = 'dddddddd-4444-4444-8444-444444444444';
  const 서버 = 가짜오리진서버({
    directives: [{ id: did, dept: 'PULSE', priority: '높음', title: '릴스 3편 더', body: '' }],
    cardActions: [{ actionId: 'ca111111-1111-4111-8111-111111111111', cardId: '261205-PULSE-reel', decision: 'approve', designFingerprint: 지문(p) }],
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
  assert.equal(r1.ok, true); assert.equal(r1.second.ok, false);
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

test('13. worker-stop 스크립트 실기 — 임시 잠금 자리로 바꾼 사본을 bash로 돌려 flock 경합을 확인한다', { skip: process.platform === 'win32' || spawnSync('bash', ['-c', 'command -v flock'], { encoding: 'utf8' }).status !== 0 }, (t) => {
  const 폴더 = 임시(t, 'synk-flock-');
  let 사본 = 조종석.일꾼정지스크립트.replaceAll('/opt/synk-worker', 폴더).replace('sudo -n poweroff', 'echo POWEROFF_SIMULATED').replace('sleep 60', 'sleep 0');
  const 잠금낱말 = 사본.split(/\s+/).filter((w) => w.includes('coding.lock'));
  assert.equal(잠금낱말.length, 9);
  assert.ok(잠금낱말.every((w) => w.startsWith(`${폴더}/`)), '실제 잠금 자리가 남지 않는다');
  assert.ok(!/poweroff/.test(사본) && 사본.includes('POWEROFF_SIMULATED'), '실제 끄기가 남지 않는다');
  fs.mkdirSync(path.join(폴더, 'claude-lock'), { recursive: true });
  for (const i of [1, 2, 3]) fs.mkdirSync(path.join(폴더, 'claude-slots-lock', `slot-${i}`), { recursive: true });
  // 유휴: 모두 잡고 끈다(없는 슬롯 4~8 폴더는 건너뛴다)
  const 유휴 = spawnSync('bash', ['-s'], { input: 사본, encoding: 'utf8', timeout: 20_000 });
  assert.equal(유휴.status, 0, 유휴.stderr); assert.match(유휴.stdout, /LOCKS_HELD\nPOWEROFF_SIMULATED\nPOWEROFF_ISSUED/);
  assert.equal(조종석.정지판정({ code: 유휴.status, stdout: 유휴.stdout }).ok, true);
  // 끄기 명령이 실패하면 POWEROFF_FAILED · 종료 1 — 껐다고 보지 않는다(GD6)
  const 실패본 = 조종석.일꾼정지스크립트.replaceAll('/opt/synk-worker', 폴더).replace('sudo -n poweroff', 'false');
  const 실패 = spawnSync('bash', ['-s'], { input: 실패본, encoding: 'utf8', timeout: 20_000 });
  assert.equal(실패.status, 1); assert.match(실패.stdout, /POWEROFF_FAILED/); assert.ok(!/POWEROFF_ISSUED/.test(실패.stdout));
  assert.equal(조종석.정지판정({ code: 실패.status, stdout: 실패.stdout }).ok, false);
  // 슬롯 2가 사용 중(다른 프로세스가 flock을 쥐고 있음): 끄지 않는다
  const 잠금 = path.join(폴더, 'claude-slots-lock', 'slot-2', 'coding.lock');
  const 바쁨 = spawnSync('flock', ['-n', 잠금, 'bash', '-s'], { input: 사본, encoding: 'utf8', timeout: 20_000 });
  assert.equal(바쁨.status, 75, `${바쁨.stdout} ${바쁨.stderr}`); assert.match(바쁨.stdout, /BUSY_SLOTS/); assert.ok(!바쁨.stdout.includes('POWEROFF_SIMULATED'));
  const 판정 = 조종석.정지판정({ code: 바쁨.status, stdout: 바쁨.stdout, stderr: 바쁨.stderr });
  assert.equal(판정.busy, true);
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

test('15. 조종석 2단계 sync — 명령 수령 → 실행 → 결과 회신, 이미 실행한 명령은 다시 돌리지 않는다', async (t) => {
  const 폴더 = 임시(t);
  const env = { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 };
  const 받은 = []; const 명령 = [
    { id: 'cmd-1', action: 'auto-run-collect' }, { id: 'cmd-2', action: 'worker-stop' }, { id: 'cmd-3', action: 'refresh-fuel' }, { id: 'cmd-4', action: 'format-disk' },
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
  assert.equal(갱신['cmd-1'].status, 'done'); assert.match(갱신['cmd-1'].resultSummary, /수집을 시작/);
  assert.equal(갱신['cmd-2'].status, 'failed'); assert.equal(갱신['cmd-2'].errorSummary, '실행 중인 작업 슬롯이 있어 서버를 끄지 않았어요.');
  assert.equal(갱신['cmd-3'].status, 'done'); assert.match(갱신['cmd-3'].resultSummary, /연료통을 새로 읽었어요/);
  assert.equal(갱신['cmd-4'].status, 'failed'); assert.equal(갱신['cmd-4'].errorSummary, '허용되지 않은 제어 명령이에요.');
  assert.deepEqual(실행됨, ['auto-run-collect', 'worker-stop']);
  assert.equal(탐지, 2, '서버 명령 뒤에는 상태를 다시 본다');
  새지않음(받은); assert.ok(!서버가막을꼴.test(JSON.stringify(syncs.map((x) => x.몸))));
  assert.ok(받은.some((x) => x.경로 === '/api/logout'));
  // 서버가 같은 명령을 다시 내려도(응답 유실 등) 다시 실행하지 않는다
  대기 = [{ id: 'cmd-1', action: 'auto-run-collect' }];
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
  const 서버 = 가짜오리진서버({
    directives: [{ id: 'f0f0f0f0-1111-4111-8111-111111111111', dept: 'PULSE', priority: '높음', title: '릴스 더', body: '' }],
    cardActions: [{ actionId: 'ca333333-3333-4333-8333-333333333333', cardId: '261205-PULSE-reel', decision: 'approve', designFingerprint: 지문(p) }],
  });
  const 부름 = [];
  const r = await 오리진.동기화실행({ env: 자리.env, repoRoot: 자리.뿌리, connect: 서버.connect, dryRun: false, clock: 시계, 받기: false,
    runBoardCli: (args) => { 부름.push(args); return { status: 0 }; } });
  assert.equal(r.ok, true, JSON.stringify(r));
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
  for (const 파일 of ['tools/lib/오리진워크스페이스동기.js', 'tools/lib/워크스페이스조종석동기.js', 'tools/lib/워크스페이스승인동기.js', 'tools/시안승인.js', 'tools/운영사본.js',
    'tools/오리진워크스페이스동기.js', 'tools/워크스페이스조종석동기.js']) {
    const 글 = fs.readFileSync(path.join(__dirname, '..', 파일), 'utf8');
    assert.ok(!/[‎‏‪-‮⁦-⁩﻿]/.test(글), `${파일}에 보이지 않는 원시 제어문자가 있다`);
  }
  assert.equal(오리진.제어.source, '[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f-\\u009f\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]');
  assert.equal(오리진.한줄('견적-계산기 2026-12-07 a‐b', 100), '견적-계산기 2026-12-07 a‐b', '하이픈(ASCII · 유니코드)은 지우지 않는다');
  assert.equal(오리진.한줄('앞‮뒤⁦x⁩‏', 100), '앞 뒤 x', '양방향 제어문자는 지운다');
});

test('21. [GC2] 지시로컬기록은 요청.md를 오리진RSI.잠그고(요청.md.lock) 안에서 읽고 쓴다 — 다른 프로세스가 잠근 채 덧붙인 줄을 덮어쓰지 않는다', async (t) => {
  const 자리 = 오리진자리(t);
  // 주입 잠금: 요청.md 경로와 5초 기다림으로 부르고, 그 안에서 쓴다
  const 부름 = [];
  const 요청잠금 = (f, ms, 일) => { 부름.push([f, ms]); const 앞 = fs.readFileSync(자리.요청, 'utf8'); const r = 일(); assert.notEqual(fs.readFileSync(자리.요청, 'utf8'), 앞, '잠금 안에서 썼다'); return r; };
  const r = 오리진.지시로컬기록([{ id: 'a1a1a1a1-1111-4111-8111-111111111111', dept: 'LAB', title: '잠금 시험' }], { env: 자리.env, repoRoot: 자리.뿌리, clock: 시계, 요청잠금 });
  assert.deepEqual(부름, [[자리.요청, 5000]]); assert.equal(r.requestAdded.length, 1);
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

test('22. [GC5] 설계 단계 결정은 이미 기획됨 · 만드는중 · 검수중 · 반영됨으로 넘어간 카드를 건드리지 않고 stale로 끝낸다(서버에는 stale_fingerprint)', (t) => {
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
  const 결과 = 오리진.카드결정반영(결정, { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그, runBoardCli: (a) => { 부름.push(a); return { status: 0 }; } });
  assert.equal(부름.length, 0, '이미 넘어간 카드에는 오리진판을 부르지 않는다');
  assert.ok(결과.every((x) => x.status === 'stale'), JSON.stringify(결과));
  for (const [상태, 이름] of Object.entries(장들)) assert.equal(판도구.장불러오기(path.join(자리.판, `261205-SHIFT-${이름}.md`)).머리.상태, 상태);
  // 서버 회신 꼴로는 stale_fingerprint(서버 ORIGIN_ACTION_RESULTS 안)
  const 판 = 오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계, actionResults: 결과 });
  assert.ok(판.snapshot.actionResults.every((x) => x.status === 'stale_fingerprint'));
  // 유호님께 · 설계중에서는 그대로 받는다
  assert.deepEqual(오리진.결정받는상태, { approve: ['유호님께'], hold: ['유호님께', '설계중'], revise: ['유호님께', '설계중'] });
  const p = 자리.쓰기('261205-SHIFT-ready', { 제목: '올라온 장', 상태: '유호님께' });
  const 됨 = 오리진.카드결정반영([{ actionId: 새id(), cardId: '261205-SHIFT-ready', decision: 'hold', designFingerprint: 지문(p) }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그, runBoardCli: (a) => { 부름.push(a); return { status: 0 }; } });
  assert.equal(됨[0].status, 'applied'); assert.equal(부름.length, 1);
});

test('23. [GC7] 판 폴더가 없거나 장을 읽지 못하면 boardReadable:false — 동기화는 로그인 · cards:[] 업로드 없이 멈춘다', async (t) => {
  const 자리 = 오리진자리(t);
  자리.쓰기('261205-SHIFT-keep', { 제목: '지킬 장', 상태: '만드는중' });
  // ① 정상 판은 읽힌다
  assert.equal(오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 }).boardReadable, true);
  // ② 장 하나를 읽을 수 없다(읽기 권한 없음 — 권한이 듣지 않는 자리(Windows · root)에서는 판 자리를 파일로 바꿔 흉내 낸다)
  const 깨진 = 자리.쓰기('261205-SHIFT-broken', { 제목: '못 읽는 장', 상태: '설계중' });
  fs.chmodSync(깨진, 0o000);
  let 권한들음 = false; try { fs.readFileSync(깨진); } catch { 권한들음 = true; }
  t.after(() => { try { fs.chmodSync(깨진, 0o644); } catch { /* 이미 지움 */ } });
  const 판자리 = 자리.판;
  if (!권한들음) { fs.chmodSync(깨진, 0o644); fs.renameSync(판자리, `${판자리}.bak`); fs.writeFileSync(판자리, '폴더가 아님'); }
  const 깨짐 = 오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 });
  assert.equal(깨짐.boardReadable, false); assert.deepEqual(깨짐.snapshot.cards, []); assert.ok(깨짐.warnings.some((w) => w.source === 'board'));
  let 연결 = 0;
  const 서버 = 가짜오리진서버();
  const connect = async (o) => { 연결 += 1; return 서버.connect(o); };
  const r1 = await 오리진동기(자리, { connect });
  assert.deepEqual([r1.ok, r1.sent, r1.boardReadable], [false, false, false]); assert.match(r1.error, /판을 읽지 못해/);
  assert.equal(연결, 0); assert.equal(서버.동기수(), 0, '빈 cards를 올리지 않는다');
  assert.equal((await 오리진.동기화실행({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계 })).boardReadable, false, '미리보기도 알린다');
  // ③ 판 폴더가 아예 없다
  try { fs.chmodSync(깨진, 0o644); } catch { /* 옮겨짐 */ }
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
  const p = 자리.쓰기('261205-LAB-real', { 제목: '실서버 장', 상태: '유호님께', 부서: 'LAB' });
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
  const 지시 = service.createDirective(admin, { dept: 'LAB', title: '실서버 지시', priority: '보통' }).directive;
  const 결정 = service.decideCard(admin, { cardId: '261205-LAB-real', designFingerprint: 지문(p), decision: 'revise', note: '실서버 의견' }).action;
  const 부름 = [];
  const runBoardCli = (args) => { 부름.push(args); return { status: 0 }; };
  // 1회차: 반영은 했지만 두 번째(회신) 응답을 잃는다 → ACK 전이라 서버는 다음 회차에도 같은 지시 · 결정을 다시 내린다
  잃을차례 = new Set([차례 + 2]);
  const r1 = await 오리진동기(자리, { connect, runBoardCli });
  assert.equal(r1.ok, true); assert.equal(r1.second.ok, false);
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

test('25. [GC11] 결정 로그를 판 반영 전에 in_progress로 남기고, 로그 교체가 실패한 뒤 같은 결정이 다시 와도 판에 두 줄 남기지 않는다', (t) => {
  const 자리 = 오리진자리(t);
  const p = 자리.쓰기('261205-SHIFT-log', { 제목: '로그 장', 상태: '설계중' });
  const fp = 지문(p);
  const id = 'f1100000-0000-4000-8000-000000000001';
  const 결정 = { actionId: id, cardId: '261205-SHIFT-log', decision: 'revise', designFingerprint: fp, note: '버튼을 키워 주세요' };
  // 실제 오리진판.js로 반영하되, 반영 직후 결과 로그를 잃은 것처럼 로그에서 결과 줄을 지운다(in_progress만 남김)
  const r1 = 오리진.카드결정반영([결정], { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그 });
  assert.equal(r1[0].status, 'applied', JSON.stringify(r1));
  const 로그줄 = fs.readFileSync(자리.로그, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(로그줄.map((x) => x.status), ['in_progress', 'applied'], '판을 고치기 전에 in_progress를 먼저 남긴다');
  fs.writeFileSync(자리.로그, `${JSON.stringify(로그줄[0])}\n`, 'utf8');
  const 표식 = `[결정 #${id.slice(0, 8)}]`;
  assert.equal(fs.readFileSync(p, 'utf8').split(표식).length - 1, 1);
  const r2 = 오리진.카드결정반영([결정], { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그 });
  assert.equal(r2[0].status, 'applied'); assert.match(r2[0].resultNote, /판 기록으로 확인/);
  assert.equal(fs.readFileSync(p, 'utf8').split(표식).length - 1, 1, '같은 의견을 두 줄 남기지 않는다');
  // 로그가 통째로 사라져도 판의 결정 표식으로 막는다
  fs.rmSync(자리.로그);
  const r3 = 오리진.카드결정반영([결정], { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그 });
  assert.equal(r3[0].status, 'applied'); assert.equal(fs.readFileSync(p, 'utf8').split(표식).length - 1, 1);
  // in_progress만 남은 보류 결정은 카드가 이미 보류면 다시 부르지 않는다
  const q = 자리.쓰기('261205-SHIFT-held', { 제목: '보류된 장', 상태: '보류' });
  const hid = 'f1100000-0000-4000-8000-000000000002';
  fs.appendFileSync(자리.로그, `${JSON.stringify({ actionId: hid, status: 'in_progress', cardId: '261205-SHIFT-held', decision: 'hold' })}\n`);
  const 부름 = [];
  const r4 = 오리진.카드결정반영([{ actionId: hid, cardId: '261205-SHIFT-held', decision: 'hold', designFingerprint: 지문(q) }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그, runBoardCli: (a) => { 부름.push(a); return { status: 0 }; } });
  assert.equal(r4[0].status, 'applied'); assert.equal(부름.length, 0);
});

test('26. [GC12] directiveUpdates 상한 200에서 진행 중(planned · building · reviewing) 지시를 done보다 먼저 싣는다', (t) => {
  const 자리 = 오리진자리(t);
  const u = (i, status) => ({ id: `${String(i).padStart(8, '0')}-0000-4000-8000-000000000000`, status });
  const 끝난 = Array.from({ length: 250 }, (_, i) => u(i + 1, 'done'));
  const 진행 = [u(900, 'planned'), u(901, 'building'), u(902, 'reviewing')];
  const r = 오리진.스냅샷짓기({ env: 자리.env, repoRoot: 자리.뿌리, clock: 시계, directiveUpdates: [...끝난, ...진행] });
  assert.equal(r.snapshot.directiveUpdates.length, 200);
  for (const x of 진행) assert.ok(r.snapshot.directiveUpdates.some((y) => y.id === x.id && y.status === x.status), x.status);
  assert.equal(r.snapshot.directiveUpdates.filter((x) => x.status === 'done').length, 197);
  assert.deepEqual(오리진.지시갱신고르기([u(1, 'done'), u(2, 'building')], 1).map((x) => x.status), ['building']);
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

test('28. [카본 C3 · C4] actionId · ackDirectiveIds는 UUID 소문자로 맞추고, { env, repoRoot }만 준 시험 호출도 실제 판에 반영한다', (t) => {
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
  const r = 오리진.카드결정반영([{ actionId: 'C4C4C4C4-0000-4000-8000-000000000001', cardId: '261205-SHIFT-cfour', decision: 'hold', designFingerprint: 지문(p), note: 'C4' }],
    { env: 자리.env, repoRoot: 자리.뿌리, actionLogFile: 자리.로그 });
  assert.deepEqual(r.map((x) => [x.actionId, x.status]), [['c4c4c4c4-0000-4000-8000-000000000001', 'applied']], JSON.stringify(r));
  assert.equal(판도구.장불러오기(p).머리.상태, '보류');
  // 저장소도 판도 주지 않은 시험 호출은 여전히 막는다
  assert.throws(() => 오리진.카드결정반영([], { env: 자리.env, actionLogFile: 자리.로그 }), /TEST_NO_REPO/);
});

test('29. [GC6 · 카본 D4] 운영상태폴더를 주면 ws-origin-sync.json · ws-cockpit-sync.json을 그 폴더에 쓰고, 운영 사본은 따라가기 뒤에만 오리진 판을 올린다', async (t) => {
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
  // 운영사본.js: 오리진 판 올리기는 origin/master 따라가기 뒤, HEAD === origin/master일 때만
  const 글 = fs.readFileSync(path.join(__dirname, '..', 'tools', '운영사본.js'), 'utf8');
  const 따라 = 글.indexOf("require('./lib/git-publish-core.cjs').따라가기(");
  const 오리진부름 = 글.indexOf("덧동기('./lib/오리진워크스페이스동기.js'");
  assert.ok(따라 > 0 && 오리진부름 > 따라, '오리진 동기화는 따라가기 뒤에 있다');
  assert.equal(글.split("덧동기('./lib/오리진워크스페이스동기.js'").length - 1, 1, '따라가기 앞에서 올리지 않는다');
  assert.match(글.slice(오리진부름 - 200, 오리진부름 + 10), /머리 === O \?/);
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
  fs.writeFileSync(보드, `﻿${JSON.stringify({ rows: [{ service: 'gpt', state: 'ok', live: { weekly: { usedPercent: 10 } } }] })}`, 'utf8');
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
  const nb = await 조종석.비차단동기화({ env: { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 }, connect, 도구실행, 시간제한ms: 600, boardFile: null, clock: 시계,
    probeAuto: async () => ({ status: 'running' }), probeWorker: async () => ({ status: 'running' }) });
  assert.ok(Date.now() - 시작2 < 3000, '마감 안에 돌아온다');
  assert.equal(nb.ok, false);
  const 끝 = await 자식결과;
  assert.ok(끝.aborted || 끝.timedOut, JSON.stringify(끝));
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

test('37. [GD8 · 카본 D7] 2차 회신 실패는 결과 ok:false · secondFailed와 CLI 안내 · 종료 코드 1로 드러난다', async () => {
  const 줄 = [];
  const 실패 = { ok: false, sent: true, secondFailed: true, bytes: 10, second: { ok: false, error: '끊김' }, error: '결과 회신(두 번째 동기화)이 실패했어요: 끊김', executed: [{ action: 'worker-wake', status: 'done', resultSummary: '켰어요' }] };
  assert.equal(await 조종석CLI.main(['--실행'], { out: (s) => 줄.push(s), 동기화: async () => 실패 }), 1);
  assert.match(줄[0], /2차 회신 실패: 끊김/); assert.match(줄[0], /명령 worker-wake: done/);
  assert.equal(await 조종석CLI.main(['--실행'], { out: () => {}, 동기화: async () => ({ ok: true, sent: true, bytes: 1 }) }), 0);
  // 1차는 됐지만 2차 응답이 ok:false(예: 409)여도 실패로 본다
  const 폴더 = 임시({ after: () => {} });
  let 차례 = 0;
  const connect = async () => ({ post: async (경로) => {
    if (경로 === '/api/logout') return { ok: true };
    차례 += 1;
    return 차례 === 1 ? { ok: true, pendingCommands: [{ id: 'z', action: 'refresh-fuel' }] } : { ok: false, reason: 'STALE' };
  } });
  const r = await 조종석.동기화실행({ env: { NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 폴더 }, connect, dryRun: false, boardFile: null, clock: 시계 });
  assert.equal(r.ok, false); assert.equal(r.secondFailed, true); assert.equal(r.second.ok, false);
  fs.rmSync(폴더, { recursive: true, force: true });
});

test('38. [GC7 · GC8] 오리진 CLI는 판을 못 읽은 회차와 2차 회신 실패를 사람 글로 알린다', async () => {
  const 줄 = [];
  assert.equal(await 오리진CLI.main(['--실행'], { out: (s) => 줄.push(s), 동기화: async () => ({ ok: false, sent: false, boardReadable: false, error: '오리진 판을 읽지 못해 현황판을 올리지 않았어요: 오리진 판 폴더가 없어요.' }) }), 1);
  assert.match(줄[0], /판을 읽지 못해 현황판을 올리지 않았어요\(기존 카드는 그대로예요\)/);
  assert.equal(await 오리진CLI.main(['--실행'], { out: (s) => 줄.push(s), 동기화: async () => ({ ok: true, sent: true, counts: { cards: 1 }, bytes: 1, second: { ok: false, error: '끊김' } }) }), 0);
  assert.match(줄[1], /2차 회신 실패: 끊김/);
});
