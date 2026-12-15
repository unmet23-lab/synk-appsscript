'use strict';
// 워크스페이스 운영 승인함 PC 동기화 · 채널 전환 회귀 시험(2026-12-07, docs/설계_워크스페이스_운영승인함_20261207.md).
// 회사 서버 ops-approvals.mjs 서비스(실제 Store)와 PC 동기화를 메모리에서 이어 붙인 E2E까지 본다. 실제 네트워크 · 텔레그램은 0회다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const 뿌리 = path.resolve(__dirname, '..');
const 액션 = require('../tools/lib/텔레그램액션.js');
const 승인 = require('../tools/시안승인.js');
const 장부도구 = require('../tools/고르심장부.js');
const 동기 = require('../tools/lib/워크스페이스승인동기.js');
const CLI = require('../tools/워크스페이스승인동기.js');

const 회사 = path.join(뿌리, 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company');
const 서버모듈 = () => import(pathToFileURL(path.join(회사, 'ops-approvals.mjs')).href);
const 저장모듈 = () => import(pathToFileURL(path.join(회사, 'store.mjs')).href);

function 자리(t) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ws-sync-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  const 액션상태 = path.join(폴더, 'act', 'actions.json');
  const 시안상태 = path.join(폴더, 'pa', 'preview.json');
  const env = {
    LOCALAPPDATA: path.join(폴더, 'local'), SYNK_OPS_APPROVAL_CHANNEL: 'workspace',
    SYNK_TELEGRAM_ACTIONS_STATE: 액션상태, SYNK_PREVIEW_APPROVAL_STATE: 시안상태,
  };
  return { 폴더, env, 액션상태, 시안상태, 장부: path.join(폴더, 'pa', '고르심기록.jsonl'), 피드백: path.join(폴더, 'pa', 'preview.feedback.jsonl') };
}

/** fetch를 세는 가짜 — 부르면 실패로 끝나게 한다(호출 수만 본다) */
function 망세기() {
  const 호출 = [];
  return { 호출, fetchImpl: async (url) => { 호출.push(String(url)); throw new Error('네트워크를 부르면 안 된다'); } };
}

async function 서버(t) {
  const [{ createOpsApprovalsService, normalizeOpsApprovalSnapshot }, { Store }] = await Promise.all([서버모듈(), 저장모듈()]);
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ws-store-'));
  const store = new Store(폴더);
  t.after(() => { store.close(); fs.rmSync(폴더, { recursive: true, force: true }); });
  const service = createOpsApprovalsService({ store });
  const admin = store.createUser({ email: 'ops-admin@example.test', name: 'Admin', role: 'admin' });
  const robot = store.createUser({ email: 'ops-robot@example.test', name: 'Robot', role: 'admin' });
  return { store, service, admin, robot, normalize: normalizeOpsApprovalSnapshot };
}

/** 회사 서버 서비스를 그대로 부르는 가짜 작업실 연결. 잃음(호출 목록) → true면 서버는 처리하지만 응답이 유실된다 */
function 이음(s, { 잃음 } = {}) {
  const 호출 = [];
  const connect = async () => ({
    post: async (p, body) => {
      호출.push(p);
      const 본문 = JSON.parse(JSON.stringify(body));
      if (p === '/api/ops-approvals/sync') {
        const r = s.service.sync(s.robot, 본문);
        if (잃음 && 잃음(호출)) throw new Error('응답 유실');
        return JSON.parse(JSON.stringify(r));
      }
      if (p === '/api/logout') return { ok: true };
      throw new Error(`모르는 경로 ${p}`);
    },
  });
  return { connect, 호출, 동기수: () => 호출.filter((x) => x === '/api/ops-approvals/sync').length };
}

const 동기옵션 = (판, 더 = {}) => ({ env: 판.env, dryRun: false, 시안장부: 판.장부, 전환점검포함: false, ...더 });
const 액션항목 = (판, token) => JSON.parse(fs.readFileSync(판.액션상태, 'utf8')).items[token];
const 시안항목 = (판, token) => JSON.parse(fs.readFileSync(판.시안상태, 'utf8')).items[token];
const 줄들 = (파일) => (fs.existsSync(파일) ? fs.readFileSync(파일, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

async function 액션하나(판, 더 = {}) {
  const r = await 액션.보내기({ kind: 'reels-dm', refId: 'ep1/item1/p1', fingerprint: 'plan-1', text: '「봄 편」 릴스 댓글 DM을 연결할까요?', okLabel: '✅ DM 등록 승인', noLabel: '⏭️ 건너뛰기',
    meta: { episode: '봄 편', itemId: 'item1', account: 'synk_official', postId: 'p1', url: 'https://www.instagram.com/p/abc/?igsh=xyz', keyword: '자료', planFile: 'C:\\Users\\yuho\\plan.json', planHash: 'plan-1' },
    env: 판.env, ...더 });
  assert.equal(r.ok, true, JSON.stringify(r));
  return r;
}

async function 시안하나(판, 묶음 = 'b1', 후보 = ['A=창가 옆빛 판', 'B=골목 저녁 판']) {
  장부도구.예측({ 묶음, 편: '봄 편', 단계: '이미지', 후보, 누가: '아르곤', 고름: 'A' }, 판.장부);
  const r = await 승인.보내기({ 묶음, 장부: 판.장부, env: 판.env });
  assert.equal(r.ok, true, JSON.stringify(r));
  return r;
}

// ── 채널 ─────────────────────────────────────────────────────────────────────

test('1. 전달채널 — 명시값을 따르고, 시험 자리 · fetchImpl 주입은 telegram(기존 시험 호환)', () => {
  assert.equal(액션.전달채널({ SYNK_OPS_APPROVAL_CHANNEL: 'workspace' }), 'workspace');
  assert.equal(액션.전달채널({ SYNK_OPS_APPROVAL_CHANNEL: 'BOTH' }), 'both');
  assert.equal(액션.전달채널({ SYNK_OPS_APPROVAL_CHANNEL: 'telegram' }, async () => {}), 'telegram');
  assert.equal(액션.전달채널({ SYNK_OPS_APPROVAL_CHANNEL: 'workspace' }, async () => {}), 'workspace', '명시한 채널이 fetchImpl보다 먼저다');
  assert.equal(액션.전달채널({}), 'telegram', '시험 자리(NODE_TEST_CONTEXT)의 기본은 telegram');
  assert.equal(액션.전달채널({ SYNK_OPS_APPROVAL_CHANNEL: '이상한값' }), 'telegram');
});

test('2. 운영(비시험) 기본 채널은 workspace — 자식 프로세스에서 텔레그램 API 0회로 pending이 생긴다(텔레그램액션)', (t) => {
  const 판 = 자리(t);
  const 대본 = `
    globalThis.fetch = async () => { throw new Error('fetch 호출'); };
    const a = require(${JSON.stringify(path.join(뿌리, 'tools', 'lib', '텔레그램액션.js'))});
    (async () => {
      const env = { LOCALAPPDATA: ${JSON.stringify(판.env.LOCALAPPDATA)}, SYNK_TELEGRAM_ACTIONS_STATE: ${JSON.stringify(판.액션상태)} };
      const r = await a.보내기({ kind: 'server-patch', refId: 'p-1', fingerprint: 'fp-1', text: '서버 패치를 반영할까요?', env });
      console.log(JSON.stringify({ 채널: a.전달채널({}), r }));
    })().catch((e) => { console.log(JSON.stringify({ 오류: String(e.message) })); });`;
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT; delete env.SYNK_OPS_APPROVAL_CHANNEL;
  const r = spawnSync(process.execPath, ['-e', 대본], { encoding: 'utf8', env, timeout: 20000 });
  const v = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.equal(v.채널, 'workspace');
  assert.equal(v.r.ok, true, JSON.stringify(v));
  assert.equal(v.r.channel, 'workspace');
  assert.equal(v.r.status, 'pending');
  const it = 액션항목(판, v.r.token);
  assert.equal(it.status, 'pending'); assert.equal(it.channel, 'workspace'); assert.equal(it.message_id, undefined);
});

test('3. 운영(비시험) 기본 채널은 workspace — 시안승인 보내기도 텔레그램 0회로 pending과 후보 메타를 저장한다', (t) => {
  const 판 = 자리(t);
  장부도구.예측({ 묶음: 'c1', 편: '봄 편', 단계: '이미지', 후보: ['A=창가 판', 'B=골목 판'], 누가: '아르곤', 고름: 'A' }, 판.장부);
  const 대본 = `
    globalThis.fetch = async () => { throw new Error('fetch 호출'); };
    const s = require(${JSON.stringify(path.join(뿌리, 'tools', '시안승인.js'))});
    s.보내기({ 묶음: 'c1', 장부: ${JSON.stringify(판.장부)}, env: { LOCALAPPDATA: ${JSON.stringify(판.env.LOCALAPPDATA)}, SYNK_PREVIEW_APPROVAL_STATE: ${JSON.stringify(판.시안상태)} } })
      .then((r) => console.log(JSON.stringify(r)), (e) => console.log(JSON.stringify({ 오류: String(e.message) })));`;
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT; delete env.SYNK_OPS_APPROVAL_CHANNEL;
  const r = spawnSync(process.execPath, ['-e', 대본], { encoding: 'utf8', env, timeout: 20000 });
  const v = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(v.channel, 'workspace');
  const it = 시안항목(판, v.token);
  assert.equal(it.status, 'pending'); assert.equal(it.channel, 'workspace');
  assert.deepEqual(it.후보, ['A', 'B']); assert.deepEqual(it.후보설명, ['창가 판', '골목 판']);
  assert.match(it.displayText, /첫 시안이에요/);
});

test('4. workspace 보내기(텔레그램액션) — fetch 0회, 화면 글 · 단추 저장, 중복은 그대로, 새 지문은 앞 대기를 superseded로', async (t) => {
  const 판 = 자리(t); const 망 = 망세기();
  const 긴글 = '가'.repeat(5000);
  const r = await 액션.보내기({ kind: 'sales-followup', refId: 'v1:k1:followup1:1', fingerprint: 'f1', text: 긴글, okLabel: '📝 만들기', noLabel: '⏭️ 건너뛰기', env: 판.env, fetchImpl: 망.fetchImpl });
  assert.equal(r.ok, true); assert.equal(r.channel, 'workspace'); assert.equal(망.호출.length, 0);
  const it = 액션항목(판, r.token);
  assert.equal(it.displayText.length, 4500); assert.equal(it.okLabel, '📝 만들기'); assert.equal(it.noLabel, '⏭️ 건너뛰기');
  const 또 = await 액션.보내기({ kind: 'sales-followup', refId: 'v1:k1:followup1:1', fingerprint: 'f1', text: '다시', env: 판.env, fetchImpl: 망.fetchImpl });
  assert.equal(또.duplicate, true); assert.equal(또.token, r.token);
  const 새 = await 액션.보내기({ kind: 'sales-followup', refId: 'v1:k1:followup1:1', fingerprint: 'f2', text: '바뀐 초안', env: 판.env, fetchImpl: 망.fetchImpl });
  assert.deepEqual(새.superseded, [r.token]);
  assert.equal(액션항목(판, r.token).status, 'superseded');
  assert.equal(액션항목(판, 새.token).status, 'pending');
  assert.equal(망.호출.length, 0);
  assert.equal(액션.대기있음({ env: 판.env }), false, '워크스페이스 항목만 있으면 텔레그램 수신(getUpdates)이 필요 없다');
});

test('5. both 채널 — 텔레그램으로도 보내고 화면 글 · 단추 · 채널을 항목에 함께 남긴다', async (t) => {
  const 판 = 자리(t);
  const 호출 = [];
  const fetchImpl = async (url, init) => { 호출.push(String(url).split('/').pop()); return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 77 } }) }; void init; };
  const env = { ...판.env, SYNK_OPS_APPROVAL_CHANNEL: 'both', SYNK_TELEGRAM_BOT_TOKEN: '999999:TEST-test-test-test-test-test', SYNK_TELEGRAM_ALLOWED_USERS: '12345' };
  const r = await 액션.보내기({ kind: 'reels-dm', refId: 'x/y/z', fingerprint: 'f', text: '글', okLabel: '승인', noLabel: '건너뛰기', 대상: 'telegram:12345', env, fetchImpl });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(호출.length >= 1);
  const it = 액션항목(판, r.token);
  assert.equal(it.channel, 'both'); assert.equal(it.displayText, '글'); assert.equal(it.okLabel, '승인'); assert.equal(it.message_id, 77);
});

test('6. 외부결정적용(액션) — 승인 반영 · 같은 decisionId 멱등 · 다른 결정은 NOT_PENDING · 지문 불일치 · 잘못된 결정', async (t) => {
  const 판 = 자리(t);
  const r = await 액션하나(판);
  const 공통 = { token: r.token, fingerprint: 'plan-1', decidedAt: '2026-12-07T01:00:00.000Z', decidedBy: 'u1' };
  assert.deepEqual(액션.외부결정적용({ ...공통, decision: 'choose', decisionId: 'd0' }, { env: 판.env }), { ok: false, skipped: true, reason: 'INVALID_DECISION' });
  assert.equal(액션.외부결정적용({ ...공통, fingerprint: 'plan-0', decision: 'approve', decisionId: 'd1' }, { env: 판.env }).reason, 'FINGERPRINT_MISMATCH');
  const 첫 = 액션.외부결정적용({ ...공통, decision: 'approve', decisionId: 'd1' }, { env: 판.env });
  assert.equal(첫.ok, true); assert.equal(첫.status, 'approved');
  const it = 액션항목(판, r.token);
  assert.equal(it.status, 'approved'); assert.equal(it.decidedSource, 'workspace'); assert.equal(it.decisionId, 'd1'); assert.equal(it.decidedBy, 'u1');
  assert.deepEqual(액션.외부결정적용({ ...공통, decision: 'approve', decisionId: 'd1' }, { env: 판.env }), { ok: true, alreadyApplied: true, status: 'approved' });
  const 둘 = 액션.외부결정적용({ ...공통, decision: 'reject', decisionId: 'd2' }, { env: 판.env });
  assert.deepEqual(둘, { ok: false, skipped: true, reason: 'NOT_PENDING', status: 'approved' });
  assert.equal(액션항목(판, r.token).status, 'approved', '이미 정한 결정을 덮지 않는다');
});

test('7. 외부결정적용(액션) — executing · done은 덮어쓰지 않고, 긴 지문은 해시 지문으로도 맞춘다', async (t) => {
  const 판 = 자리(t);
  const 긴지문 = `sha:${'a'.repeat(200)}`;
  const r = await 액션.보내기({ kind: 'server-patch', refId: 'patch-1', fingerprint: 긴지문, text: '패치', env: 판.env });
  const 해시 = 액션.워크스페이스지문(액션항목(판, r.token));
  assert.match(해시, /^h:[0-9a-f]{40}$/);
  assert.equal(액션.외부결정적용({ token: r.token, decision: 'approve', fingerprint: 해시, decisionId: 'd1' }, { env: 판.env }).status, 'approved');
  const 클레임 = 액션.실행클레임(r.token, { kind: 'server-patch', refId: 'patch-1', fingerprint: 긴지문, env: 판.env });
  assert.equal(클레임.ok, true);
  assert.equal(액션.외부결정적용({ token: r.token, decision: 'reject', fingerprint: 해시, decisionId: 'd2' }, { env: 판.env }).reason, 'NOT_PENDING');
  assert.equal(액션항목(판, r.token).status, 'executing');
});

test('8. 실행완료(workspace 항목) — 텔레그램 답장 없이 결과 · 오류 요약을 항목에 남긴다', async (t) => {
  const 판 = 자리(t); const 망 = 망세기();
  const r = await 액션하나(판);
  액션.외부결정적용({ token: r.token, decision: 'approve', fingerprint: 'plan-1', decisionId: 'd1' }, { env: 판.env });
  const c = 액션.실행클레임(r.token, { kind: 'reels-dm', refId: 'ep1/item1/p1', fingerprint: 'plan-1', env: 판.env });
  const 끝 = await 액션.실행완료(r.token, { execId: c.execId, status: 'failed', error: 'token=abcdef123456 실패', replyText: '등록을 마치지 못했어요', env: 판.env, fetchImpl: 망.fetchImpl });
  assert.equal(끝.ok, true); assert.equal(끝.답장, undefined); assert.equal(망.호출.length, 0);
  const it = 액션항목(판, r.token);
  assert.equal(it.resultSummary, '등록을 마치지 못했어요');
  assert.ok(it.errorSummary.includes('[비밀값]') && !it.errorSummary.includes('abcdef123456'));
});

// ── 시안 결정 ────────────────────────────────────────────────────────────────

test('9. 시안 workspace 보내기(시험 자리, 명시 채널) — 텔레그램 0회, 같은 묶음 다시 보내면 앞 대기는 superseded', async (t) => {
  const 판 = 자리(t); const 망 = 망세기();
  장부도구.예측({ 묶음: 'b1', 편: '봄 편', 단계: '이미지', 후보: ['A=창가 판'], 누가: '아르곤', 고름: 'A' }, 판.장부);
  const r1 = await 승인.보내기({ 묶음: 'b1', 장부: 판.장부, env: 판.env, fetchImpl: 망.fetchImpl });
  const r2 = await 승인.보내기({ 묶음: 'b1', 장부: 판.장부, env: 판.env, fetchImpl: 망.fetchImpl });
  assert.equal(망.호출.length, 0);
  assert.equal(r1.channel, 'workspace'); assert.deepEqual(r2.superseded, [r1.token]);
  assert.equal(시안항목(판, r1.token).status, 'superseded'); assert.equal(시안항목(판, r2.token).status, 'pending');
  assert.equal(시안항목(판, r2.token).편, '봄 편');
});

test('10. 시안 외부결정적용 choose — 공개 장부에는 정형 문구 고르심만, 항목은 closed, 같은 decisionId는 멱등', async (t) => {
  const 판 = 자리(t);
  const r = await 시안하나(판);
  const 결정 = { token: r.token, decision: 'choose', choiceIndex: 1, decisionId: 'd-choose', decidedAt: '2026-12-07T02:00:00.000Z', decidedBy: 'u1' };
  const a = await 승인.외부결정적용(결정, { env: 판.env, 장부: 판.장부 });
  assert.equal(a.ok, true, JSON.stringify(a)); assert.equal(a.판정, '승인'); assert.deepEqual(a.고름, ['B']);
  const 고르심 = 줄들(판.장부).filter((e) => e.종류 === '고르심');
  assert.equal(고르심.length, 1);
  assert.equal(고르심[0].말씀, '워크스페이스: B'); assert.deepEqual(고르심[0].고름, ['B']); assert.equal(고르심[0].출처id, 'ws:d-choose');
  const it = 시안항목(판, r.token);
  assert.equal(it.status, 'closed'); assert.equal(it.판정, '승인'); assert.equal(it.decisionId, 'd-choose'); assert.equal(it.pendingConfirm, undefined);
  assert.deepEqual(await 승인.외부결정적용(결정, { env: 판.env, 장부: 판.장부 }), { ok: true, alreadyApplied: true, status: 'closed' });
  assert.equal((await 승인.외부결정적용({ ...결정, decisionId: 'd-other' }, { env: 판.env, 장부: 판.장부 })).reason, 'NOT_PENDING');
  assert.equal(줄들(판.장부).filter((e) => e.종류 === '고르심').length, 1, '두 번 적지 않는다');
});

test('11. 시안 외부결정적용 reject + 사유 — 사유는 비공개 feedback.jsonl에만, 공개 장부에는 정형 문구만', async (t) => {
  const 판 = 자리(t);
  const r = await 시안하나(판, 'b2', ['A=창가 판']);
  const 사유 = '빛이 너무 세요. 010-1234-5678로 연락 주세요';
  const a = await 승인.외부결정적용({ token: r.token, decision: 'reject', feedback: 사유, decisionId: 'd-rej' }, { env: 판.env, 장부: 판.장부 });
  assert.equal(a.ok, true, JSON.stringify(a)); assert.equal(a.판정, '반려');
  const 장부글 = fs.readFileSync(판.장부, 'utf8');
  assert.ok(!장부글.includes('빛이 너무'), '공개 장부에 사유 원문이 없다');
  const 고르심 = 줄들(판.장부).filter((e) => e.종류 === '고르심');
  assert.equal(고르심[0].말씀, '워크스페이스: 다시'); assert.deepEqual(고르심[0].고름, []);
  const 피드백 = 줄들(판.피드백);
  assert.ok(피드백.some((x) => x.판정 === '반려' && String(x.지적).includes('빛이 너무 세요')), JSON.stringify(피드백));
  assert.equal(시안항목(판, r.token).status, 'closed');
});

test('12. 시안 외부결정적용 — 후보가 여럿인데 approve면 CHOICE_REQUIRED, 지문이 다르면 FINGERPRINT_MISMATCH, 상태는 그대로', async (t) => {
  const 판 = 자리(t);
  const r = await 시안하나(판, 'b3');
  assert.equal((await 승인.외부결정적용({ token: r.token, decision: 'approve', decisionId: 'd1' }, { env: 판.env, 장부: 판.장부 })).reason, 'CHOICE_REQUIRED');
  assert.equal((await 승인.외부결정적용({ token: r.token, decision: 'choose', choiceIndex: 9, decisionId: 'd2' }, { env: 판.env, 장부: 판.장부 })).reason, 'INVALID_CHOICE');
  assert.equal((await 승인.외부결정적용({ token: r.token, decision: 'choose', choiceIndex: 0, fingerprint: 'pv:틀림', decisionId: 'd3' }, { env: 판.env, 장부: 판.장부 })).reason, 'FINGERPRINT_MISMATCH');
  assert.equal(시안항목(판, r.token).status, 'pending');
});

// ── 마스킹 · 스냅샷 ───────────────────────────────────────────────────────────

test('13. 마스킹글 — 로컬 경로 · 이메일 · 전화번호 · 봇 토큰 · API 키 · vaultId를 모두 [가림]으로', () => {
  const 비밀 = ['C:\\Users\\yuho\\AppData\\Local\\synk\\state.json', 'D:/SYNK/작업/a.txt', '\\\\nas\\share\\x', '/home/yuho/.ssh/id', '/Users/yuho/x', '%LOCALAPPDATA%\\synk\\x', '~/Documents/SYNK-보관함/영업',
    'founder@synk.im', 'a.b+c@school.go.kr', '010-1234-5678', '01098765432', '02-123-4567', '123456789:AAbbccddeeffgghhiijjkkllmmnn', 'sk-proj-abcdefghijklmnop', 'GOCSPX-abcdefghijkl', 'ghp_abcdefghijklmnopqrst', 'AIzaSyabcdefghijklmnop'];
  const 글 = `${비밀.join(' | ')} | vaultId: vault-1234 | "vaultId":"v-9" | https://www.instagram.com/p/abc/`;
  const 가린 = 동기.마스킹글(글);
  for (const x of 비밀) assert.ok(!가린.includes(x), `${x}가 남았다: ${가린}`);
  assert.ok(!/vault-1234|v-9/.test(가린));
  assert.ok(가린.includes('https://www.instagram.com/p/abc/'), '공개 주소는 남긴다');
  assert.ok(가린.includes('[가림]'));
});

test('14. 스냅샷 — 민감 칸(vaultId · repoRoot · planFile · chat_id · 경로 · 메일 · 전화)이 1바이트도 없고 서버 스키마가 그대로 받는다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t);
  await 액션하나(판);
  await 액션.보내기({ kind: 'server-patch', refId: 'patch-1', fingerprint: 'sha-1', text: '변경 파일: C:\\Users\\yuho\\SYNK\\tools\\a.js\n담당 founder@synk.im',
    meta: { patchId: 'patch-1', jobId: 'origin-plan', files: ['docs/a.md', 'C:\\Users\\yuho\\b.js', '../밖.txt'], repoRoot: '/home/yuho/SYNK', commitMessage: 'x' }, env: 판.env });
  await 액션.보내기({ kind: 'sales-followup', refId: 'vault-xyz:k1:followup1:1', fingerprint: 'fu-1', text: '기관: 시험학교\n담당 010-2222-3333 · teacher@school.kr',
    meta: { id: 'k1', org: '시험학교', orgEpoch: 1, stage: 'followup1', vaultId: 'vault-xyz', lastSentAt: '2026-12-01T00:00:00.000Z', fromEmailHash: 'abc' }, env: 판.env });
  await 시안하나(판);
  const r = 동기.스냅샷짓기({ env: 판.env, 전환점검포함: false });
  const 글 = JSON.stringify(r.snapshot);
  for (const x of ['vault-xyz', 'vaultId', 'repoRoot', '/home/yuho', 'C:\\\\Users', 'planFile', 'plan.json', 'chat_id', 'founder@synk.im', 'teacher@school.kr', '010-2222-3333', 'fromEmailHash', 'commitMessage', 'igsh', 판.폴더]) {
    assert.ok(!글.includes(x), `${x}가 스냅샷에 남았다`);
  }
  const 받음 = s.normalize(r.snapshot, { now: Date.now() });
  assert.equal(받음.items.length, 4);
  const 종류 = Object.fromEntries(받음.items.map((x) => [x.kind, x]));
  assert.deepEqual(Object.keys(종류).sort(), ['auto-patch', 'preview-approval', 'reels-dm', 'sales-followup']);
  assert.deepEqual(종류['auto-patch'].meta.patchFiles, ['docs/a.md']);
  assert.equal(종류['reels-dm'].url, 'https://www.instagram.com/p/abc/');
  assert.equal(종류['reels-dm'].meta.keyword, '자료');
  assert.equal(종류['sales-followup'].meta.daysSinceSent >= 0, true);
  assert.deepEqual(종류['preview-approval'].meta.choices.map((c) => c.name), ['A', 'B']);
  assert.ok(종류['preview-approval'].id.startsWith('pv:'));
  // 화면에 그대로 나가는 제목과 요약에는 가운뎃점과 줄표를 쓰지 않는다(괄호 표기)
  for (const x of r.snapshot.items) {
    assert.ok(!/[·—]/.test(x.title), `제목에 가운뎃점이나 줄표: ${x.title}`);
    assert.ok(!/[·—]/.test(x.summary || ''), `요약에 가운뎃점이나 줄표: ${x.summary}`);
  }
  assert.equal(종류['sales-followup'].title, '영업 팔로업 초안 (시험학교)');
  assert.equal(종류['auto-patch'].title, '서버 변경 반영 승인 (origin-plan)');
  assert.match(종류['preview-approval'].title, /^시안 고르기 \(.+\)$/);
  assert.match(종류['reels-dm'].title, /^릴스 댓글 DM 연결 승인( \(.+\))?$/);
});

test('15. 스냅샷 — 최대 200건 · 850KB 이하로 자르고(진행 중 항목을 먼저 남김) 서버가 받는다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t);
  const items = {};
  const 지금 = Date.now();
  for (let i = 0; i < 260; i++) {
    const token = i.toString(16).padStart(10, '0');
    items[token] = { token, seq: i, kind: 'server-patch', refId: `p${i}`, fingerprint: `f${i}`, channel: 'workspace', displayText: '긴 글 '.repeat(1500),
      status: i < 30 ? 'pending' : 'done', sentAt: new Date(지금 - i * 1000).toISOString(), executedAt: new Date(지금 - i * 1000).toISOString() };
  }
  fs.mkdirSync(path.dirname(판.액션상태), { recursive: true });
  fs.writeFileSync(판.액션상태, JSON.stringify({ version: 1, schema: 액션.상태스키마, items, processedKeys: [], seq: 260 }));
  const r = 동기.스냅샷짓기({ env: 판.env, 전환점검포함: false });
  assert.ok(r.snapshot.items.length <= 200);
  assert.ok(r.bytes <= 850 * 1024, String(r.bytes));
  assert.equal(r.snapshot.items.filter((x) => x.status === 'pending').length, 30, '대기 항목은 하나도 빠지지 않는다');
  assert.doesNotThrow(() => s.normalize(r.snapshot, { now: Date.now() }));
});

test('16. 서버 넘김 점검 — 전환점검 표를 serverHandoff 꼴로 옮기고, 점검이 던져도 빈 배열', () => {
  const 표 = [{ 작업: 'origin-plan', 적용24시간: 1, 적용7일: 3, 이미7일: 0, 충돌7일: 0, 거절7일: 1, 대기: 2, 판단: '아직 켜 두세요: 미해결 대기 2건', 끄기준비: false }];
  assert.deepEqual(동기.넘김점검(() => ({ 표 }), { 저장소들: [] }), [{ job: 'origin-plan', applied24h: 1, applied7d: 3, already7d: 0, conflict7d: 0, rejected7d: 1, pending: 2, verdict: '아직 켜 두세요: 미해결 대기 2건', canDisableApp: false }]);
  assert.deepEqual(동기.넘김점검(() => { throw new Error('읽기 실패'); }, { 저장소들: [] }), []);
});

// ── 동기화 ───────────────────────────────────────────────────────────────────

test('17. 미리보기(dryRun) — 로그인 · 네트워크 0회, ack 파일도 쓰지 않는다', async (t) => {
  const 판 = 자리(t);
  await 액션하나(판);
  let 열림 = 0;
  const r = await 동기.동기화실행({ env: 판.env, connect: async () => { 열림++; return {}; }, 전환점검포함: false });
  assert.equal(r.sent, false); assert.equal(열림, 0);
  assert.equal(r.counts.pending, 1); assert.ok(r.bytes > 0); assert.equal(r.snapshot.version, 1);
  assert.equal(fs.existsSync(동기.기본ack경로(판.env)), false);
});

test('18. 시험 자리 가드 — connect를 주입하지 않으면 실제 네트워크 0회(TEST_NO_CONNECT), 비차단동기화도 건너뜀', async (t) => {
  const 판 = 자리(t);
  const 원래 = globalThis.fetch; let 부름 = 0;
  globalThis.fetch = async () => { 부름++; throw new Error('네트워크'); };
  t.after(() => { globalThis.fetch = 원래; });
  const r = await 동기.동기화실행({ env: 판.env, dryRun: false, 전환점검포함: false });
  assert.equal(r.skipped, true); assert.equal(r.reason, 'TEST_NO_CONNECT');
  const b = await 동기.비차단동기화({ env: 판.env });
  assert.equal(b.reason, 'TEST_NO_CONNECT');
  const b2 = await 동기.비차단동기화({ env: { ...판.env, NODE_TEST_CONTEXT: undefined } });
  assert.equal(b2.skipped, true);
  assert.equal(부름, 0);
});

test('19. ack 파일 자리 — 운영은 %LOCALAPPDATA%\\synk\\telegram-actions\\workspace-sync-ack.json, 격리면 액션 state 옆 .ws-ack.json', () => {
  assert.equal(동기.기본ack경로({ LOCALAPPDATA: path.join('L') }), path.join('L', 'synk', 'telegram-actions', 'workspace-sync-ack.json'));
  assert.equal(동기.기본ack경로({}, path.join('X', 'actions.json')), path.resolve('X', 'actions.ws-ack.json'));
});

test('20. E2E 승인 — 올림 → 워크스페이스 approve → PC approved + 두 번째 sync로 ack 정리 → 실행 완료 → 워크스페이스 done, 로그아웃', async (t) => {
  const 판 = 자리(t); const s = await 서버(t); const 선 = 이음(s);
  const r = await 액션하나(판);
  const 첫 = await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  assert.equal(첫.ok, true, JSON.stringify(첫)); assert.deepEqual(첫.applied, []);
  const 화면 = s.service.workspace(s.admin);
  const 줄 = 화면.items.find((x) => x.id === `act:${r.token}`);
  assert.equal(줄.status, 'pending'); assert.equal(줄.okLabel, '✅ DM 등록 승인');
  const 결정 = s.service.decide(s.admin, { id: 줄.id, fingerprint: 줄.fingerprint, decision: 'approve' }).decision;
  const 둘 = await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  assert.equal(둘.ok, true, JSON.stringify(둘));
  assert.deepEqual(둘.applied.map((x) => [x.id, x.status]), [[줄.id, 'approved']]);
  assert.equal(액션항목(판, r.token).status, 'approved');
  assert.equal(둘.second.ok, true, '새 결정이 있으면 곧바로 두 번째 sync');
  assert.equal(s.store.all('opsApprovalDecisions').length, 0, '두 번째 sync의 ackIds로 서버 대기 결정이 지워졌다');
  assert.ok(s.store.get('opsApprovalMeta', 'meta').acked.some((x) => x.decisionId === 결정.decisionId));
  assert.deepEqual(동기.ack읽기(동기.기본ack경로(판.env)), [], '확정된 ack는 파일에서 덜어 낸다');
  assert.equal(s.service.workspace(s.admin).items.find((x) => x.id === 줄.id).status, 'approved');
  // 트랙 실행기가 실행을 마친다
  const c = 액션.실행클레임(r.token, { kind: 'reels-dm', refId: 'ep1/item1/p1', fingerprint: 'plan-1', env: 판.env });
  await 액션.실행완료(r.token, { execId: c.execId, status: 'done', replyText: 'DM 등록을 마쳤어요', env: 판.env });
  const 셋 = await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  assert.equal(셋.ok, true);
  const 끝 = s.service.workspace(s.admin).items.find((x) => x.id === 줄.id);
  assert.equal(끝.status, 'done'); assert.equal(끝.meta.resultSummary, 'DM 등록을 마쳤어요'); assert.equal(끝.meta.decidedSource, 'workspace');
  assert.equal(선.호출.filter((x) => x === '/api/logout').length, 3, '회차마다 finally에서 로그아웃');
});

test('21. E2E 응답 유실 — 첫 sync 응답을 잃어도, 두 번째 sync가 실패해도 결정은 유실 · 중복 없이 다음 sync에서 마무리', async (t) => {
  const 판 = 자리(t); const s = await 서버(t);
  const r = await 액션하나(판);
  await 동기.동기화실행(동기옵션(판, { connect: 이음(s).connect }));
  const 줄 = s.service.workspace(s.admin).items[0];
  const 결정 = s.service.decide(s.admin, { id: 줄.id, fingerprint: 줄.fingerprint, decision: 'reject' }).decision;
  // ① 첫 sync 응답 유실 — PC는 아무것도 반영하지 않았고 서버 결정도 남는다
  const 유실 = await 동기.동기화실행(동기옵션(판, { connect: 이음(s, { 잃음: (호출) => 호출.length === 1 }).connect }));
  assert.equal(유실.ok, false);
  assert.equal(액션항목(판, r.token).status, 'pending');
  assert.equal(s.store.all('opsApprovalDecisions').length, 1);
  // ② 다시 받음 → 반영, 그러나 두 번째 sync가 실패 → ack는 파일에 남는다
  const 반쯤 = await 동기.동기화실행(동기옵션(판, { connect: 이음(s, { 잃음: (호출) => 호출.filter((x) => x.endsWith('/sync')).length === 2 }).connect }));
  assert.equal(반쯤.ok, true); assert.equal(반쯤.second.ok, false);
  assert.equal(액션항목(판, r.token).status, 'rejected');
  assert.deepEqual(동기.ack읽기(동기.기본ack경로(판.env)), [결정.decisionId.toLowerCase()]);
  // ③ 다음 sync — 밀린 ack를 보내 서버가 정리하고, 같은 결정이 다시 와도 멱등
  const 끝 = await 동기.동기화실행(동기옵션(판, { connect: 이음(s).connect }));
  assert.equal(끝.ok, true); assert.deepEqual(끝.applied, []);
  assert.equal(s.store.all('opsApprovalDecisions').length, 0);
  assert.deepEqual(동기.ack읽기(동기.기본ack경로(판.env)), []);
  assert.equal(액션항목(판, r.token).status, 'rejected');
  assert.equal(s.service.workspace(s.admin).items[0].status, 'rejected');
});

test('22. E2E 되돌리기 — 워크스페이스에서 cancel하면 PC sync 뒤에도 pending 그대로', async (t) => {
  const 판 = 자리(t); const s = await 서버(t); const 선 = 이음(s);
  const r = await 액션하나(판);
  await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  const 줄 = s.service.workspace(s.admin).items[0];
  const 결정 = s.service.decide(s.admin, { id: 줄.id, fingerprint: 줄.fingerprint, decision: 'approve' }).decision;
  assert.equal(s.service.cancel(s.admin, { id: 줄.id, decisionId: 결정.decisionId }).cancelled, true);
  const 뒤 = await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  assert.equal(뒤.ok, true); assert.deepEqual(뒤.applied, []);
  assert.equal(액션항목(판, r.token).status, 'pending');
  assert.equal(s.service.workspace(s.admin).counts.pending, 1);
});

test('23. E2E 시안 — choose와 reject + 사유가 고르심기록.jsonl(정형 문구)과 feedback.jsonl(사유)로 나뉘어 저장되고 워크스페이스는 마감으로 보인다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t); const 선 = 이음(s);
  const 가 = await 시안하나(판, 'g1', ['A=창가 판', 'B=골목 판']);
  const 나 = await 시안하나(판, 'g2', ['A=창가 판']);
  await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  const 줄들화면 = s.service.workspace(s.admin).items;
  const 가줄 = 줄들화면.find((x) => x.id === `pv:${가.token}`); const 나줄 = 줄들화면.find((x) => x.id === `pv:${나.token}`);
  assert.deepEqual(가줄.meta.choices.map((c) => c.index), [0, 1]);
  s.service.decide(s.admin, { id: 가줄.id, fingerprint: 가줄.fingerprint, decision: 'choose', choiceIndex: 0 });
  s.service.decide(s.admin, { id: 나줄.id, fingerprint: 나줄.fingerprint, decision: 'reject', feedback: '얼굴이 너무 어두워요' });
  const r = await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.applied.length, 2, JSON.stringify(r));
  const 고르심 = 줄들(판.장부).filter((e) => e.종류 === '고르심');
  assert.deepEqual(고르심.map((e) => [e.묶음, e.말씀, e.고름]).sort(), [['g1', '워크스페이스: A', ['A']], ['g2', '워크스페이스: 다시', []]]);
  assert.ok(!fs.readFileSync(판.장부, 'utf8').includes('어두워요'));
  assert.ok(줄들(판.피드백).some((x) => x.묶음 === 'g2' && String(x.지적).includes('얼굴이 너무 어두워요')));
  const 끝 = s.service.workspace(s.admin).items;
  assert.equal(끝.find((x) => x.id === 가줄.id).status, 'done');
  assert.equal(끝.find((x) => x.id === 나줄.id).status, 'done_rejected');
  assert.equal(s.store.all('opsApprovalDecisions').length, 0);
});

test('24. 트리거 — 새로 반영한 트랙만 한 번 띄우고(주입한 spawn), 미리보기 · 결정 없음이면 띄우지 않는다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t); const 선 = 이음(s);
  const 띄움 = [];
  const spawnImpl = (실행, 인자, 옵션) => { 띄움.push({ 인자, detached: 옵션.detached, 표지: 옵션.env.SYNK_OPS_APPROVAL_TRIGGERED }); return { on() {}, unref() {} }; };
  await 액션하나(판);
  await 동기.동기화실행(동기옵션(판, { connect: 선.connect, 트리거: true, spawnImpl }));
  assert.equal(띄움.length, 0, '새 결정이 없으면 띄우지 않는다');
  await 동기.동기화실행({ env: 판.env, 트리거: true, spawnImpl, 전환점검포함: false });
  assert.equal(띄움.length, 0, '미리보기는 띄우지 않는다');
  const 줄 = s.service.workspace(s.admin).items[0];
  s.service.decide(s.admin, { id: 줄.id, fingerprint: 줄.fingerprint, decision: 'approve' });
  const r = await 동기.동기화실행(동기옵션(판, { connect: 선.connect, 트리거: true, spawnImpl }));
  assert.equal(r.triggered.length, 1);
  assert.equal(띄움.length, 1); assert.ok(띄움[0].인자[0].endsWith('릴스DM자동연결.js')); assert.deepEqual(띄움[0].인자.slice(1), ['--실행']);
  assert.equal(띄움[0].detached, true); assert.equal(띄움[0].표지, '1');
  // 시험 자리에서 spawnImpl 없이 트리거하면 실제 자식은 띄우지 않는다
  const 판2 = 자리(t); const s2 = await 서버(t); const 선2 = 이음(s2);
  await 액션하나(판2);
  await 동기.동기화실행(동기옵션(판2, { connect: 선2.connect }));
  const 줄2 = s2.service.workspace(s2.admin).items[0];
  s2.service.decide(s2.admin, { id: 줄2.id, fingerprint: 줄2.fingerprint, decision: 'approve' });
  const r2 = await 동기.동기화실행(동기옵션(판2, { connect: 선2.connect, 트리거: true }));
  assert.deepEqual(r2.triggered, []);
  assert.deepEqual(동기.트랙명령('auto-patch').slice(1), ['--승인반영']);
  assert.deepEqual(동기.트랙명령('sales-followup').slice(1), ['동기화', '--실행']);
});

test('25. 결정 반영 영구 건너뜀 — 판을 올린 뒤 PC에서 먼저 처리된 결정(NOT_PENDING)은 ack해 서버 대기에서 지운다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t); const 선 = 이음(s);
  const r = await 액션하나(판);
  await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  const 줄 = s.service.workspace(s.admin).items[0];
  s.service.decide(s.admin, { id: 줄.id, fingerprint: 줄.fingerprint, decision: 'approve' });
  // 판을 올린 바로 뒤(서버는 아직 pending으로 본다) PC에서 텔레그램으로 먼저 거절됐다 — 경합
  const 경합 = { connect: async () => {
    const ws = await 선.connect();
    return { post: async (p, body) => {
      const r2 = await ws.post(p, body);
      if (p.endsWith('/sync') && 선.동기수() === 2) 액션.외부결정적용({ token: r.token, decision: 'reject', fingerprint: 'plan-1', decisionId: 'local-1' }, { env: 판.env });
      return r2;
    } };
  } };
  const 뒤 = await 동기.동기화실행(동기옵션(판, 경합));
  assert.equal(뒤.ok, true);
  assert.deepEqual(뒤.skippedDecisions.map((x) => x.reason), ['NOT_PENDING']);
  assert.equal(액션항목(판, r.token).status, 'rejected');
  assert.equal(s.store.all('opsApprovalDecisions').length, 0);
});

test('26. CLI — 기본은 미리보기, --실행 · --트리거 · --저장소를 넘기고, 모르는 옵션은 끝 코드 2', async () => {
  assert.deepEqual(CLI.인자([]), { 실행: false, 트리거: false, json: false, 저장소: null });
  assert.equal(CLI.인자(['--실행', '--트리거', '--json']).트리거, true);
  assert.throws(() => CLI.인자(['--실행', '--미리보기']));
  const 받은 = [];
  const 동기화 = async (o) => { 받은.push(o); return { ok: true, sent: !o.dryRun, bytes: 10, counts: { total: 1, pending: 1 }, warnings: [] }; };
  const 찍음 = [];
  assert.equal(await CLI.main([], { out: (x) => 찍음.push(x), 동기화 }), 0);
  assert.equal(받은[0].dryRun, true);
  assert.equal(await CLI.main(['--실행', '--트리거', '--저장소', 'X'], { out: () => {}, 동기화, 정본판정: () => true }), 0);
  assert.equal(받은[1].dryRun, false); assert.equal(받은[1].트리거, true); assert.equal(받은[1].시안저장소, path.resolve('X'));
  assert.equal(받은[1].repoRoot, path.resolve('X'));
  assert.equal(await CLI.main(['--이상'], { out: () => {}, err: () => {}, 동기화 }), 2);
  assert.match(찍음[0], /미리보기/);
});

// ── 1차 교차 검수 보완(12-07) ────────────────────────────────────────────────

const 잠깐 = (ms) => new Promise((res) => setTimeout(res, ms));
const 해시 = (파일) => require('node:crypto').createHash('sha256').update(fs.readFileSync(파일)).digest('hex');

test('27. [PC GA1 · 회사 GA3] 1차 sync로 받아 간 결정은 PC가 ack하기 전에도 서버에서 되돌릴 수 없고, 같은 시각에도 두 sync가 모두 저장된다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t);
  const 고정 = Date.now();
  const clock = () => new Date(고정);
  await 액션하나(판);
  const 첫 = await 동기.동기화실행(동기옵션(판, { connect: 이음(s).connect, clock }));
  assert.equal(첫.first.stored, true);
  const 줄 = s.service.workspace(s.admin).items[0];
  const 결정 = s.service.decide(s.admin, { id: 줄.id, fingerprint: 줄.fingerprint, decision: 'approve' }).decision;
  // 1차 sync 응답을 받은 바로 뒤(PC가 아직 ack를 보내기 전) 관리자가 되돌리기를 누른다
  const 되돌림 = [];
  const 선 = 이음(s);
  const 엿봄 = { connect: async () => {
    const ws = await 선.connect();
    return { post: async (p, body) => {
      const r = await ws.post(p, body);
      if (p.endsWith('/sync') && 선.동기수() === 1) {
        try { s.service.cancel(s.admin, { id: 줄.id, decisionId: 결정.decisionId }); 되돌림.push('취소됨'); } catch (e) { 되돌림.push(e.code); }
        되돌림.push(s.service.workspace(s.admin).items[0].pendingDecision?.canCancel);
      }
      return r;
    } };
  } };
  const 둘 = await 동기.동기화실행(동기옵션(판, { ...엿봄, clock }));
  assert.deepEqual(되돌림, ['SYNK_OPS_RECEIVED', false], '받아 간 결정은 되돌리지 못한다');
  assert.equal(둘.ok, true, JSON.stringify(둘));
  assert.deepEqual(둘.applied.map((x) => x.status), ['approved'], 'PC는 받은 결정을 그대로 반영한다');
  // 시계가 멈춰 있어도(같은 밀리초) 두 판이 모두 저장된다 — generatedAt이 직전 판보다 1ms씩 늦다
  assert.equal(둘.first.stored, true); assert.equal(둘.second.stored, true);
  const 마지막 = 동기.ack판읽기(동기.기본ack경로(판.env)).lastGeneratedAt;
  assert.ok(Date.parse(마지막) >= 고정 + 2, 마지막);
  assert.equal(s.service.workspace(s.admin).items[0].status, 'approved');
});

test('28. [PC GA2] 상태 파일이 깨져 읽지 못하면 부분 판을 올리지 않는다(PARTIAL_READ, 업로드 0회) — 서버의 기존 판과 대기 결정이 그대로', async (t) => {
  const 판 = 자리(t); const s = await 서버(t);
  // 파일이 아직 없는 첫 실행은 오류가 아니다
  assert.equal(동기.스냅샷짓기({ env: 판.env, 전환점검포함: false }).partialRead, false);
  await 액션하나(판);
  await 동기.동기화실행(동기옵션(판, { connect: 이음(s).connect }));
  const 줄 = s.service.workspace(s.admin).items[0];
  s.service.decide(s.admin, { id: 줄.id, fingerprint: 줄.fingerprint, decision: 'approve' });
  fs.writeFileSync(판.액션상태, '{ 깨진 json');
  const 판짓기 = 동기.스냅샷짓기({ env: 판.env, 전환점검포함: false });
  assert.equal(판짓기.partialRead, true); assert.equal(판짓기.warnings[0].source, 'telegram-actions');
  let 올림 = 0; let 열림 = 0;
  const r = await 동기.동기화실행(동기옵션(판, { connect: async () => { 열림++; return { post: async () => { 올림++; return { ok: true }; } }; } }));
  assert.equal(r.ok, false); assert.equal(r.sent, false); assert.equal(r.reason, 'PARTIAL_READ');
  assert.equal(올림, 0); assert.equal(열림, 0);
  const 화면 = s.service.workspace(s.admin);
  assert.equal(화면.items.length, 1); assert.equal(화면.items[0].id, 줄.id);
  assert.equal(s.store.all('opsApprovalDecisions').length, 1, '대기 결정이 그대로 남는다');
  // CLI도 실패(끝 코드 1)로 알린다
  assert.equal(await CLI.main(['--실행'], { out: () => {}, 동기화: async () => r }), 1);
});

test('29. [PC GA3] 상세 본문의 링크 쿼리 · 조각을 떼고 해외 전화번호를 가린다(날짜 · 시각 · 버전은 그대로)', async (t) => {
  const 판 = 자리(t);
  const 본문 = [
    '릴스: https://www.instagram.com/reel/abc/?igsh=secret123',
    '자료: https://example.test/file#token=abc',
    '로그인 주소: https://user:pw@example.test/x',
    '연락: +1-415-555-0199, (415) 555-0199, 415-555-0199, +44 20 7946 0958, +81-3-1234-5678, +82 10-1234-5678',
    '날짜 2026-12-07, 시각 2026-12-07T03:00:00.000+09:00, 버전 1.2.3, 수 1234567',
  ].join('\n');
  const r = await 액션.보내기({ kind: 'reels-dm', refId: 'ep9/item1/p9', fingerprint: 'plan-9', text: 본문, meta: { episode: '9화', keyword: '자료' }, env: 판.env });
  assert.equal(r.ok, true);
  const 줄 = 동기.스냅샷짓기({ env: 판.env, 전환점검포함: false }).snapshot.items[0];
  assert.ok(줄.detail.includes('https://www.instagram.com/reel/abc/'), 줄.detail);
  for (const x of ['igsh', 'secret123', 'token=abc', 'user:pw', '415-555-0199', '(415)', '7946', '1234-5678', '+1', '+44', '+81', '+82']) assert.ok(!줄.detail.includes(x), `${x}가 남았다: ${줄.detail}`);
  for (const x of ['2026-12-07,', '2026-12-07T03:00:00.000+09:00', '1.2.3', '1234567']) assert.ok(줄.detail.includes(x), `${x}가 사라졌다: ${줄.detail}`);
  assert.equal(동기.마스킹글('https://example.test/a/b'), 'https://example.test/a/b');
});

test('30. [PC GA4 · CA1 · R3 GA9] 첨부 파일 — 명시한 workspace는 코드 2로 거절(장부 · state 무변경), 운영 기본은 텔레그램 단독으로 파일을 보내고 워크스페이스 판에는 올리지 않는다, 파일 없으면 workspace 단독', async (t) => {
  const 판 = 자리(t);
  const 파일 = path.join(판.폴더, '시안.png'); fs.writeFileSync(파일, 'png');
  // 시안은 25 MiB 이하 png · jpg · mp4 · webm이면 워크스페이스 미디어로 올린다(기능 1, 시험 75) — 텔레그램 폴백 길은 비지원 형식으로 본다
  const 시안파일 = path.join(판.폴더, '시안.gif'); fs.writeFileSync(시안파일, 'gif');
  // (1) 명시 workspace + 파일
  const 액션거절 = await 액션.보내기({ kind: 'reels-dm', refId: 'f/1', fingerprint: 'f1', text: '글', filePath: 파일, env: 판.env });
  assert.equal(액션거절.ok, false); assert.equal(액션거절.코드, 2); assert.match(액션거절.error, /워크스페이스 운영 승인함에 직접 올릴 수 없다/);
  assert.equal(fs.existsSync(판.액션상태), false, '액션 state를 만들지 않는다');
  const 시안거절 = await 승인.보내기({ 묶음: 'f1', 편: '봄 편', 단계: '이미지', 후보: ['A=창가 판'], 누가: '아르곤', 고름: 'A', 장부: 판.장부, env: 판.env, 파일: 시안파일 });
  assert.equal(시안거절.ok, false); assert.equal(시안거절.코드, 2); assert.match(시안거절.error, /시안 파일\(--파일\)/);
  assert.equal(fs.existsSync(판.장부), false, '예측도 장부에 쓰지 않는다'); assert.equal(fs.existsSync(판.시안상태), false);
  // (2) 운영 기본(명시 없음) + 파일 → telegram 단독: 텔레그램으로 실물 파일을 보내고, 워크스페이스에는 껍데기 카드를 올리지 않는다
  const 정보 = 액션.전달채널정보({ NODE_TEST_CONTEXT: '' });
  assert.deepEqual(정보, { channel: 'workspace', explicit: false });
  const tg = require('../tools/lib/텔레그램시안.js');
  const 원래 = tg.시안보내기; const 보냄 = [];
  tg.시안보내기 = async (대상, o) => { 보냄.push({ 대상, 파일: o.filePath }); return { ok: true, chat_id: '12345', message_id: 41, method: 'sendDocument' }; };
  t.after(() => { tg.시안보내기 = 원래; });
  const 기본env = { ...판.env, NODE_TEST_CONTEXT: '', SYNK_TELEGRAM_TEST_BOT_TOKEN: '999999:TEST-test-test-test-test-test', SYNK_TELEGRAM_ALLOWED_USERS: '12345' };
  delete 기본env.SYNK_OPS_APPROVAL_CHANNEL;
  const 둘 = await 액션.보내기({ kind: 'reels-dm', refId: 'f/2', fingerprint: 'f2', text: '시안 확인', filePath: 파일, 대상: 'telegram:12345', env: 기본env });
  assert.equal(둘.ok, true, JSON.stringify(둘));
  assert.equal(보냄.length, 1); assert.equal(보냄[0].파일, path.resolve(파일));
  const 둘항목 = 액션항목(판, 둘.token);
  assert.equal(둘항목.channel, 'telegram'); assert.equal(둘항목.hasFile, true); assert.equal(둘항목.displayText, '시안 확인'); assert.equal(둘항목.message_id, 41);
  assert.equal(동기.스냅샷짓기({ env: 판.env, 전환점검포함: false }).snapshot.items.some((x) => x.id === `act:${둘.token}`), false, '파일이 붙은 항목은 워크스페이스 판에 오르지 않는다');
  // (3) 운영 기본 + 파일 없음 → workspace 단독, 텔레그램 0회
  보냄.length = 0;
  const 셋 = await 액션.보내기({ kind: 'reels-dm', refId: 'f/3', fingerprint: 'f3', text: '파일 없는 요청', env: 기본env });
  assert.equal(셋.ok, true); assert.equal(셋.channel, 'workspace'); assert.equal(보냄.length, 0);
  // 시안도 운영 기본 + 파일이면 workspace로 저장하지 않고 텔레그램 단독으로 간다
  const 시안둘 = await 승인.보내기({ 묶음: 'f2', 편: '봄 편', 단계: '이미지', 후보: ['A=창가 판'], 누가: '아르곤', 고름: 'A', 장부: 판.장부, env: 기본env, 파일: 시안파일, 대상: 'telegram:12345' });
  assert.equal(시안둘.ok, true, JSON.stringify(시안둘));
  assert.equal(시안항목(판, 시안둘.token).channel, 'telegram'); assert.equal(보냄.length, 1); assert.equal(보냄[0].파일, path.resolve(시안파일));
  assert.equal(동기.스냅샷짓기({ env: 판.env, 전환점검포함: false }).snapshot.items.some((x) => x.id === `pv:${시안둘.token}`), false, '파일이 붙은 시안은 워크스페이스 판에 오르지 않는다');
});

/** 비격리(운영 사본 흉내) 시안 판 — 임시 LOCALAPPDATA의 기본 state + 임시 저장소 정본 장부 */
function 운영흉내(t) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ws-ops-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  const 저장소 = path.join(폴더, 'repo');
  const 장부 = path.join(저장소, 'docs', '_ops', '고르심기록.jsonl');
  fs.mkdirSync(path.dirname(장부), { recursive: true });
  const env = { LOCALAPPDATA: path.join(폴더, 'local'), SYNK_OPS_APPROVAL_CHANNEL: 'workspace' };
  const 상태 = 승인.기본상태경로(env);
  const 넣기 = (묶음, token, 후보 = ['A']) => {
    장부도구.예측({ 묶음, 편: '봄 편', 단계: '이미지', 후보: 후보.map((x) => `${x}=판`), 누가: '아르곤', 고름: 후보[0] }, 장부);
    const 예측 = 장부도구.묶음들(장부도구.읽기(장부)).get(묶음).예측.map((e) => ({ ...e }));
    const s = fs.existsSync(상태) ? JSON.parse(fs.readFileSync(상태, 'utf8')) : { items: {} };
    s.items[token] = { token, seq: Object.keys(s.items).length + 1, 묶음, 후보, predictionEvents: 예측, channel: 'workspace', displayText: '시안', status: 'pending', sentAt: new Date().toISOString() };
    fs.mkdirSync(path.dirname(상태), { recursive: true }); fs.writeFileSync(상태, JSON.stringify(s));
    return s.items[token];
  };
  return { 폴더, 저장소, 장부, env, 상태, 넣기, 항목: (token) => JSON.parse(fs.readFileSync(상태, 'utf8')).items[token] };
}

test('31. [PC GA5] 정본(비격리) 시안 결정은 원격 정본에 오르기 전까지 「처리 중」, ws:<decisionId> 행이 원격에서 보이면 그때 closed · done', async (t) => {
  const o = 운영흉내(t);
  const it = o.넣기('w1', 'a1b2c3d4e5');
  const 남은 = [];
  const 옵션 = { env: o.env, 저장소: o.저장소, _정본저장소인가: () => true, _게시: { 종류: '운영', 남은장부적기: (경로들) => { 남은.push(...경로들); } } };
  const r = await 승인.외부결정적용({ token: it.token, decision: 'approve', fingerprint: 승인.시안지문(it), decisionId: 'd-ops-1', decidedBy: 'u1' }, 옵션);
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.status, 'approved');
  assert.ok(남은.includes('docs/_ops/고르심기록.jsonl'), '운영 사본 갱신이 올리도록 남은장부에 적었다');
  let 지금 = o.항목(it.token);
  assert.equal(지금.status, 'approved'); assert.equal(지금.remotePublished, false); assert.equal(지금.decidedSource, 'workspace');
  assert.equal(동기.시안항목(지금).status, 'executing', '원격에 오르기 전에는 done이 아니다');
  // 원격 장부에 아직 그 행이 없으면 그대로
  assert.deepEqual(승인.워크스페이스게시확정({ env: o.env, 저장소: o.저장소, 원격장부글: '' }).승격, []);
  assert.equal(o.항목(it.token).status, 'approved');
  // 원격 장부(방금 올린 정본)에 ws:d-ops-1 행이 보이면 closed로 올린다
  const 원격 = fs.readFileSync(o.장부, 'utf8');
  assert.ok(원격.includes('ws:d-ops-1'));
  const 확정 = 승인.워크스페이스게시확정({ env: o.env, 저장소: o.저장소, 원격장부글: 원격 });
  assert.deepEqual(확정.승격, [it.token]);
  지금 = o.항목(it.token);
  assert.equal(지금.status, 'closed'); assert.equal(지금.remotePublished, true); assert.equal(지금.판정, '승인');
  assert.equal(동기.시안항목(지금).status, 'done');
  // 다시 반영 요청이 와도 멱등
  assert.deepEqual(await 승인.외부결정적용({ token: it.token, decision: 'approve', fingerprint: 승인.시안지문(it), decisionId: 'd-ops-1' }, 옵션), { ok: true, alreadyApplied: true, status: 'closed' });
  // 반려도 원격 확인 전에는 executing_reject
  const 둘 = o.넣기('w2', 'f0e1d2c3b4');
  await 승인.외부결정적용({ token: 둘.token, decision: 'reject', feedback: '다시', decisionId: 'd-ops-2' }, 옵션);
  assert.equal(동기.시안항목(o.항목(둘.token)).status, 'executing_reject');
  승인.워크스페이스게시확정({ env: o.env, 저장소: o.저장소, 원격장부글: fs.readFileSync(o.장부, 'utf8') });
  assert.equal(동기.시안항목(o.항목(둘.token)).status, 'done_rejected');
});

test('32. [PC GA6] 개발 워크트리를 시안 저장소로 주면 운영 시안 결정을 그 장부에 쓰지 않고 거절, CLI --저장소도 정본일 때만 시안 저장소로 넘긴다', async (t) => {
  const o = 운영흉내(t);
  const it = o.넣기('w3', '0a1b2c3d4e');
  const 앞장부 = fs.readFileSync(o.장부, 'utf8');
  const r = await 승인.외부결정적용({ token: it.token, decision: 'approve', decisionId: 'd-dev-1' }, { env: o.env, 저장소: o.저장소 });
  assert.equal(r.ok, false); assert.equal(r.코드, 2); assert.match(r.error, /공용 작업본이나 등록된 운영 사본만/);
  assert.equal(fs.readFileSync(o.장부, 'utf8'), 앞장부, '개발 워크트리 장부에 쓰지 않았다');
  assert.equal(o.항목(it.token).status, 'pending');
  assert.equal(승인.정본저장소인가(o.저장소), false);
  // CLI: 정본이 아닌 --저장소는 실행기 위치(repoRoot)에만 쓴다
  const 받은 = [];
  const 동기화 = async (x) => { 받은.push(x); return { ok: true, sent: true, counts: {}, warnings: [] }; };
  assert.equal(await CLI.main(['--실행', '--저장소', o.저장소], { out: () => {}, 동기화 }), 0);
  assert.equal(받은[0].repoRoot, path.resolve(o.저장소)); assert.equal(받은[0].시안저장소, undefined);
});

test('33. [PC GA7 · R3 GA4] 영업 CLI — 임시 보관함 · 저장소 안 보관함이나 격리 state로 도는 회차는 운영 승인함 동기화를 0회 부른다', async (t) => {
  const cli = await import(pathToFileURL(path.join(뿌리, 'tools', '영업자동화', 'cli.mjs')).href);
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ws-sales-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  // 시험은 임시 폴더 뿌리(임시뿌리)를 바꿔 넣어 「임시 폴더 밖 운영 보관함」을 흉내 낸다
  const 가짜임시 = path.join(폴더, 'tmp'); fs.mkdirSync(가짜임시);
  const 운영 = path.join(폴더, '운영보관함'); fs.mkdirSync(운영);
  const 임시 = path.join(가짜임시, '임시보관함'); fs.mkdirSync(임시);
  const 뿌리주입 = { 임시뿌리: 가짜임시 };
  assert.equal(cli.워크스페이스동기허용({ 실행: true, dir: 운영, env: { SYNK_SALES_DIR: 운영 }, ...뿌리주입 }), true);
  assert.equal(cli.워크스페이스동기허용({ 실행: true, env: { SYNK_SALES_DIR: 운영 }, ...뿌리주입 }), true);
  assert.equal(cli.워크스페이스동기허용({ 실행: true, dir: 운영, env: {}, ...뿌리주입 }), false, '기본 보관함과 다른 --보관폴더는 동기화하지 않는다(R4 GA4)');
  assert.equal(cli.워크스페이스동기허용({ 실행: false, dir: 운영, env: {}, ...뿌리주입 }), false);
  assert.equal(cli.워크스페이스동기허용({ 실행: true, dir: 임시, env: { SYNK_SALES_DIR: 운영 }, ...뿌리주입 }), false);
  assert.equal(cli.워크스페이스동기허용({ 실행: true, dir: path.join(뿌리, 'docs', '영업보관'), env: {}, ...뿌리주입 }), false, '저장소 안 보관함은 격리');
  // 임시뿌리를 주지 않으면 진짜 os.tmpdir()이 기준이라 임시 폴더 안의 보관함은 언제나 격리다
  assert.equal(cli.워크스페이스동기허용({ 실행: true, dir: 운영, env: {} }), false);
  for (const 열쇠 of ['SYNK_SALES_VAULT_DIR', 'SYNK_TELEGRAM_ACTIONS_STATE', 'SYNK_PREVIEW_APPROVAL_STATE', 'NODE_TEST_CONTEXT']) {
    assert.equal(cli.워크스페이스동기허용({ 실행: true, dir: 운영, env: { [열쇠]: '1' }, ...뿌리주입 }), false, 열쇠);
  }
  // 실제 main — 임시 보관함(--보관폴더)이면 앞쪽 동기화를 부르지 않는다
  let 부름 = 0;
  const 동기스파이 = async () => { 부름++; return { ok: true, skipped: true }; };
  await assert.rejects(cli.main(['동기화', '--실행', '--보관폴더', 임시], { 출력: () => {}, env: { SYNK_SALES_DIR: 운영 }, 워크스페이스동기화: 동기스파이, ...뿌리주입 }));
  assert.equal(부름, 0);
  // 운영 보관함이면 앞쪽 동기화를 부른다(배선 확인 — 그 뒤 동기화는 시험 격리 주입이 없어 거절된다)
  await assert.rejects(cli.main(['동기화', '--실행', '--보관폴더', 운영], { 출력: () => {}, env: { SYNK_SALES_DIR: 운영 }, 워크스페이스동기화: 동기스파이, ...뿌리주입 }));
  assert.equal(부름, 1);
});

test('34. [PC GA8] 넘김 점검은 공용 작업본과 운영 사본의 큐를 모두 합친다 — 어느 쪽이든 대기가 있으면 끄지 말라고 한다', () => {
  const 줄 = (대기, 끄기준비, 적용 = 0) => ({ 작업: 'origin-plan', 적용24시간: 적용, 적용7일: 적용, 이미7일: 0, 충돌7일: 0, 거절7일: 0, 대기, 판단: 끄기준비 ? '서버만으로 충분' : `아직 켜 두세요: 대기 ${대기}건`, 끄기준비 });
  const 본 = [];
  const 점검 = (o) => { 본.push(o.작업본); return { 표: [o.작업본 === '공용' ? 줄(0, true, 1) : 줄(1, false)] }; };
  const r = 동기.넘김점검(점검, { 저장소들: ['공용', '운영'] });
  assert.deepEqual(본, ['공용', '운영']);
  assert.equal(r.length, 1);
  assert.equal(r[0].pending, 1); assert.equal(r[0].applied24h, 1); assert.equal(r[0].canDisableApp, false); assert.match(r[0].verdict, /아직 켜 두세요/);
  // 스냅샷도 repoRoot(운영 사본)의 대기를 반영한다
  const 판 = 동기.스냅샷짓기({ env: { LOCALAPPDATA: os.tmpdir(), SYNK_TELEGRAM_ACTIONS_STATE: path.join(os.tmpdir(), 'no-such-actions.json'), SYNK_PREVIEW_APPROVAL_STATE: path.join(os.tmpdir(), 'no-such-preview.json') },
    repoRoot: '운영', 전환점검: 점검, 점검저장소: ['공용', '운영'] });
  assert.equal(판.snapshot.serverHandoff[0].pending, 1); assert.equal(판.snapshot.serverHandoff[0].canDisableApp, false);
  // 양쪽 다 준비됐을 때만 끌 수 있다
  assert.equal(동기.넘김점검(() => ({ 표: [줄(0, true, 2)] }), { 저장소들: ['공용', '운영'] })[0].canDisableApp, true);
  // 기본 목록은 지정한 repoRoot를 먼저 넣고 실경로로 겹침을 뺀다
  const 목록 = 동기.점검저장소들(뿌리);
  assert.equal(목록[0], path.resolve(뿌리));
  assert.equal(new Set(목록.map((p) => fs.realpathSync.native(p).toLowerCase())).size, 목록.length);
});

test('35. [PC GA9] 승인된 패치 카드의 meta.repoRoot(검증된 운영 사본)를 실행기에 --저장소로 넘기고, 허용 밖 경로는 띄우지 않는다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t); const 선 = 이음(s);
  const 운영 = path.join(판.폴더, '운영사본');
  fs.mkdirSync(path.join(운영, 'tools', '자동화서버'), { recursive: true });
  fs.writeFileSync(path.join(운영, 'tools', '자동화서버', '대기패치처리.cjs'), '');
  fs.writeFileSync(path.join(운영, 'tools', '릴스DM자동연결.js'), '');
  const 밖 = path.join(판.폴더, '임의경로'); fs.mkdirSync(밖);
  await 액션.보내기({ kind: 'server-patch', refId: 'patch-a', fingerprint: 'pa', text: '패치 A', meta: { jobId: 'origin-plan', repoRoot: 운영 }, env: 판.env });
  await 액션.보내기({ kind: 'server-patch', refId: 'patch-b', fingerprint: 'pb', text: '패치 B', meta: { jobId: 'origin-plan', repoRoot: 밖 }, env: 판.env });
  await 동기.동기화실행(동기옵션(판, { connect: 선.connect, repoRoot: 운영 }));
  for (const 줄 of s.service.workspace(s.admin).items) s.service.decide(s.admin, { id: 줄.id, fingerprint: 줄.fingerprint, decision: 'approve' });
  const 띄움 = [];
  const spawnImpl = (실행, 인자) => { 띄움.push(인자); return { on() {}, unref() {} }; };
  const r = await 동기.동기화실행(동기옵션(판, { connect: 선.connect, repoRoot: 운영, 트리거: true, spawnImpl }));
  assert.equal(r.applied.length, 2);
  assert.equal(띄움.length, 1, JSON.stringify(띄움));
  assert.ok(띄움[0][0].endsWith(path.join('자동화서버', '대기패치처리.cjs')));
  assert.deepEqual(띄움[0].slice(1), ['--승인반영', '--저장소', path.resolve(운영)]);
  assert.ok(!띄움.flat().includes(밖), '임의 외부 경로는 넘기지 않는다');
  assert.equal(동기.허용저장소(밖, 운영), null);
  assert.equal(동기.허용저장소(path.join(판.폴더, '없는곳'), 운영), null);
  // 릴스 DM은 지정한 repoRoot가 공용 작업본과 다르면 그 저장소를 넘긴다
  assert.deepEqual(동기.트랙작업들([{ id: 'act:0000000000', kind: 'reels-dm' }], { env: 판.env, repoRoot: 운영, 지정됨: true }), [{ kind: 'reels-dm', 저장소: 운영, 실행뿌리: path.resolve(운영) }]);
  assert.deepEqual(동기.트랙작업들([{ id: 'act:0000000000', kind: 'reels-dm' }], { env: 판.env, repoRoot: 운영, 지정됨: false }), [{ kind: 'reels-dm', 실행뿌리: path.resolve(운영) }]);
});

test('36. [PC GA10] 화면 글이 없는 구형 대기 카드 — 릴스 DM은 계획 파일에서 본문을 되살리고, 못 살리면 확인 필요로 올려 승인을 막는다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t);
  const 계획 = path.join(판.폴더, '묶음', '계획.json');
  fs.mkdirSync(path.dirname(계획), { recursive: true });
  fs.writeFileSync(계획, JSON.stringify({ items: [{ id: 'item1', dm: { message: '자료 링크를 보내 드려요. 문의 010-1234-5678', public_reply_text: 'DM으로 보내 드렸어요!' } }] }));
  const planHash = 해시(계획);
  const 옛 = (token, meta, kind = 'reels-dm') => ({ token, seq: 1, kind, refId: `old/${token}`, fingerprint: `fp-${token}`, meta: kind === 'reels-dm' ? { planHash, ...meta } : meta, status: 'pending', sentAt: new Date().toISOString() });
  const 살림 = 동기.액션항목(옛('aaaaaaaaaa', { episode: '옛 편', keyword: '자료', itemId: 'item1', planFile: 계획 }));
  assert.equal(살림.status, 'pending');
  assert.match(살림.detail, /DM 문구: 자료 링크를 보내 드려요/); assert.match(살림.detail, /공개 답글: DM으로 보내 드렸어요!/);
  assert.ok(!살림.detail.includes('010-1234-5678'), '되살린 본문도 마스킹한다');
  assert.equal(동기.액션항목(옛('bbbbbbbbbb', { planPath: 계획, itemId: 'item1' })).status, 'pending', 'planPath도 읽는다');
  const 막힘 = 동기.액션항목(옛('cccccccccc', { episode: '옛 편', planFile: path.join(판.폴더, '없음', '계획.json') }));
  assert.equal(막힘.status, 'needs_reconciliation'); assert.match(막힘.meta.errorSummary, /전환 전에 만들어진 요청이라/);
  const 패치 = 동기.액션항목(옛('dddddddddd', { jobId: 'origin-plan' }, 'server-patch'));
  assert.equal(패치.status, 'needs_reconciliation');
  // 서버는 확인 필요 줄의 결정을 받지 않는다(승인 단추도 없다)
  s.service.sync(s.robot, { version: 1, generatedAt: new Date().toISOString(), channel: 'workspace', items: [살림, 막힘, 패치] });
  assert.throws(() => s.service.decide(s.admin, { id: 막힘.id, fingerprint: 막힘.fingerprint, decision: 'approve' }), { status: 409, code: 'SYNK_OPS_NOT_PENDING' });
  assert.equal(s.service.decide(s.admin, { id: 살림.id, fingerprint: 살림.fingerprint, decision: 'approve' }).ok, true);
});

test('37. [PC GA11] 시안 기다리기 — 이미 정해진 워크스페이스 시안은 봇 없이 바로, 대기 시안은 운영 승인함 동기화로 결정을 받아 돌아온다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t);
  const 가 = await 시안하나(판, 'k1', ['A=창가 판']);
  await 승인.외부결정적용({ token: 가.token, decision: 'approve', decisionId: 'd-k1' }, { env: 판.env, 장부: 판.장부 });
  const 시작 = Date.now();
  const 바로 = await 승인.기다리기({ 묶음: 'k1', env: 판.env, 장부: 판.장부, 초: 3 });
  assert.equal(바로.ok, true, JSON.stringify(바로)); assert.equal(바로.status, 'closed');
  assert.ok(Date.now() - 시작 < 2000);
  const 나 = await 시안하나(판, 'k2');
  const 선 = 이음(s);
  await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  const 줄 = s.service.workspace(s.admin).items.find((x) => x.id === `pv:${나.token}`);
  s.service.decide(s.admin, { id: 줄.id, fingerprint: 줄.fingerprint, decision: 'choose', choiceIndex: 1 });
  const 받음 = await 승인.기다리기({ 묶음: 'k2', env: 판.env, 장부: 판.장부, connect: 선.connect, 초: 5, 간격: 0.05 });
  assert.equal(받음.ok, true, JSON.stringify(받음)); assert.equal(받음.status, 'closed'); assert.equal(받음.판정, '승인');
  assert.equal(줄들(판.장부).filter((e) => e.종류 === '고르심' && e.묶음 === 'k2')[0].말씀, '워크스페이스: B');
});

test('38. [PC GA12 · CA4] 시간제한을 넘긴 동기화는 실제로 멈춘다 — 늦게 깨어난 연결이 결정을 반영하지 않는다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t); const 선 = 이음(s);
  const r = await 액션하나(판);
  await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  const 줄 = s.service.workspace(s.admin).items[0];
  s.service.decide(s.admin, { id: 줄.id, fingerprint: 줄.fingerprint, decision: 'approve' });
  let 받은신호 = null;
  const 느림 = async (o) => { 받은신호 = o?.signal || null; await 잠깐(30); return 선.connect(); };
  const 결과 = await 동기.비차단동기화({ env: 판.env, 시간제한ms: 5, connect: 느림, 시안장부: 판.장부, 전환점검포함: false });
  assert.equal(결과.timeout, true, JSON.stringify(결과));
  await 잠깐(60);
  if (받은신호) assert.equal(받은신호.aborted, true);
  assert.equal(액션항목(판, r.token).status, 'pending', '늦게 깨어나도 approved로 바꾸지 않는다');
  // 연결까지 간 뒤에 시간이 넘는 경우 — connect에 AbortSignal을 넘기고, 신호를 무시하고 늦게 돌아와도 반영하지 않는다
  받은신호 = null;
  const 느림2 = async (o) => { 받은신호 = o?.signal || null; await 잠깐(400); return 선.connect(); };
  const 결과2 = await 동기.비차단동기화({ env: 판.env, 시간제한ms: 200, connect: 느림2, 시안장부: 판.장부, 전환점검포함: false });
  assert.equal(결과2.timeout, true, JSON.stringify(결과2));
  assert.ok(받은신호, 'connect에 AbortSignal을 넘긴다'); assert.equal(받은신호.aborted, true);
  await 잠깐(450);
  assert.equal(액션항목(판, r.token).status, 'pending', '신호를 무시한 연결이 늦게 돌아와도 approved로 바꾸지 않는다');
  assert.equal(s.store.all('opsApprovalDecisions').length, 1, '서버 결정은 다음 동기화가 받는다');
  assert.deepEqual(동기.ack읽기(동기.기본ack경로(판.env)), []);
  // 다음 정상 동기화가 마무리한다
  const 다음 = await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  assert.deepEqual(다음.applied.map((x) => x.status), ['approved']);
});

test('39. [PC CA6] 시험이 운영 경로를 직접 밟는다 — NODE_TEST_CONTEXT를 비운 env로 격리 가드 · 끔 스위치 · 채널 오타 기본값', async (t) => {
  const 판 = 자리(t);
  const 원래 = globalThis.fetch; let 부름 = 0;
  globalThis.fetch = async () => { 부름++; throw new Error('네트워크'); };
  t.after(() => { globalThis.fetch = 원래; });
  const 운영처럼 = { ...판.env, NODE_TEST_CONTEXT: '' };
  assert.equal(동기.시험자리인가(운영처럼), false); assert.equal(동기.시험자리인가({}), Boolean(process.env.NODE_TEST_CONTEXT));
  assert.deepEqual(await 동기.비차단동기화({ env: 운영처럼 }), { ok: true, skipped: true, reason: 'ISOLATED_STATE' });
  assert.deepEqual(await 동기.비차단동기화({ env: { ...운영처럼, SYNK_OPS_APPROVAL_SYNC: 'off' } }), { ok: true, skipped: true, reason: 'OFF' });
  assert.equal(부름, 0);
  // 채널 오타는 기록하고 운영 기본값(workspace)으로
  assert.deepEqual(액션.전달채널정보({ SYNK_OPS_APPROVAL_CHANNEL: 'typo', NODE_TEST_CONTEXT: '' }), { channel: 'workspace', explicit: false, invalidValue: 'typo' });
  assert.equal(액션.전달채널({ SYNK_OPS_APPROVAL_CHANNEL: 'typo', NODE_TEST_CONTEXT: '' }), 'workspace');
  assert.deepEqual(액션.전달채널정보({ SYNK_OPS_APPROVAL_CHANNEL: 'Both' }), { channel: 'both', explicit: true });
});

test('40. [PC CA5] 실행기 동기화 경고 — 실패 · 저장 안 됨은 한 줄 경고, 건너뜀은 조용히', () => {
  assert.equal(동기.동기화경고('릴스 DM 앞', { ok: true, skipped: true, reason: 'OFF' }), '');
  assert.equal(동기.동기화경고('릴스 DM 앞', null), '');
  assert.equal(동기.동기화경고('릴스 DM 앞', { ok: true, first: { stored: true } }), '');
  assert.match(동기.동기화경고('서버 패치 뒤', { ok: false, timeout: true }), /서버 패치 뒤.*실패: 시간제한/);
  assert.match(동기.동기화경고('영업 팔로업 앞', { ok: true, first: { stored: false, reason: 'older' } }), /저장하지 않았다\(older\)/);
  // 세 실행기가 앞뒤 결과를 workspaceSync로 남기고 경고를 찍는다(배선)
  for (const [파일, 이름] of [['tools/릴스DM자동연결.js', '릴스 DM'], ['tools/자동화서버/대기패치처리.cjs', '서버 패치'], ['tools/영업자동화/cli.mjs', '영업 팔로업']]) {
    const 글 = fs.readFileSync(path.join(뿌리, 파일), 'utf8');
    assert.match(글, /workspaceSync = \{ before: 앞동기, after: 뒤동기 \}/, 파일);
    assert.ok(글.includes(`동기경고('${이름} 앞'`) && 글.includes(`동기경고('${이름} 뒤'`), 파일);
  }
});

// ── 2차 재검수(R2) 보완 ─────────────────────────────────────────────────────

/** 서버를 그대로 부르되, sync 요청 본문을 모으고 n번째 sync 응답 직후 끼어들 일을 돌린다 */
function 엿보는이음(s, 끼어들기 = {}) {
  const 선 = 이음(s); const 본문들 = [];
  const connect = async () => {
    const ws = await 선.connect();
    return { post: async (p, body) => {
      if (p.endsWith('/sync')) 본문들.push(JSON.parse(JSON.stringify(body)));
      const r = await ws.post(p, body);
      if (p.endsWith('/sync') && 끼어들기[선.동기수()]) await 끼어들기[선.동기수()](r);
      return r;
    } };
  };
  return { connect, 본문들, 선 };
}

test('41. [PC R2 GA8 · 회사 R2 GA2] 두 번째(ACK 확정) sync는 pullDecisions:false — 그 사이 관리자가 내린 새 결정은 잠기지 않고 되돌릴 수 있으며 다음 sync에 전달된다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t);
  const 가 = await 액션하나(판);
  const 나 = await 액션하나(판, { refId: 'ep1/item2/p2', fingerprint: 'plan-2', meta: { episode: '봄 편', itemId: 'item2', keyword: '자료2' } });
  await 동기.동기화실행(동기옵션(판, { connect: 이음(s).connect }));
  const 줄 = (token) => s.service.workspace(s.admin).items.find((x) => x.id === `act:${token}`);
  s.service.decide(s.admin, { id: 줄(가.token).id, fingerprint: 줄(가.token).fingerprint, decision: 'approve' });
  let B = null;
  const 엿봄 = 엿보는이음(s, { 1: () => { B = s.service.decide(s.admin, { id: 줄(나.token).id, fingerprint: 줄(나.token).fingerprint, decision: 'reject' }).decision; } });
  const r = await 동기.동기화실행(동기옵션(판, { connect: 엿봄.connect }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.applied.map((x) => x.id), [`act:${가.token}`]);
  assert.equal(엿봄.본문들.length, 2);
  assert.equal(엿봄.본문들[0].pullDecisions, undefined, '첫 sync는 결정을 받아 간다(기본)');
  assert.equal(엿봄.본문들[1].pullDecisions, false, '두 번째 sync는 ACK 확인 전용');
  assert.equal(r.second.ok, true);
  // B는 PC에 전달되지 않았고 아직 되돌릴 수 있다
  assert.equal(액션항목(판, 나.token).status, 'pending');
  assert.equal(줄(나.token).pendingDecision.canCancel, true);
  assert.equal(s.store.get('opsApprovalDecisions', `act:${나.token}`).dispatchedAt, undefined);
  assert.deepEqual(s.service.cancel(s.admin, { id: `act:${나.token}`, decisionId: B.decisionId }), { ok: true, cancelled: true });
  s.service.decide(s.admin, { id: 줄(나.token).id, fingerprint: 줄(나.token).fingerprint, decision: 'approve' });
  // 다음 일반 sync가 받아 반영한다
  const 다음 = await 동기.동기화실행(동기옵션(판, { connect: 이음(s).connect }));
  assert.deepEqual(다음.applied.map((x) => [x.id, x.status]), [[`act:${나.token}`, 'approved']]);
  assert.equal(s.store.all('opsApprovalDecisions').length, 0);
});

test('42. [PC R2 GA8] 전에 있던 상태 파일이 한 회차 사라지면 업로드를 막고(PARTIAL_READ), 결정 반영 중 사라져도 NOT_FOUND로 ack하지 않으며 복원 뒤 정상 반영한다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t);
  const r = await 액션하나(판);
  // 첫 실행 전에는 파일이 없어도 오류가 아니다
  await 동기.동기화실행(동기옵션(판, { connect: 이음(s).connect }));
  assert.deepEqual(동기.ack판읽기(동기.기본ack경로(판.env)).seenSources, { actions: true, preview: false }, '항목을 본 상태 파일을 기록한다');
  const 줄 = s.service.workspace(s.admin).items[0];
  s.service.decide(s.admin, { id: 줄.id, fingerprint: 줄.fingerprint, decision: 'approve' });
  // (1) 파일이 한 회차 사라졌다 — 빈 판을 올리지 않는다
  const 숨김 = `${판.액션상태}.moving`;
  fs.renameSync(판.액션상태, 숨김);
  const 판짓기 = 동기.스냅샷짓기({ env: 판.env, 전환점검포함: false, 본적있음: { actions: true } });
  assert.equal(판짓기.partialRead, true); assert.equal(판짓기.warnings[0].source, 'telegram-actions');
  let 열림 = 0;
  const 막힘 = await 동기.동기화실행(동기옵션(판, { connect: async () => { 열림++; return 이음(s).connect(); } }));
  assert.equal(막힘.ok, false); assert.equal(막힘.reason, 'PARTIAL_READ'); assert.equal(열림, 0);
  assert.equal(s.service.workspace(s.admin).items.length, 1, '서버 판이 그대로');
  fs.renameSync(숨김, 판.액션상태);
  // (2) 판은 정상으로 올렸는데, 결정을 반영하기 직전에 파일이 사라졌다 — NOT_FOUND여도 ack하지 않고 미룬다
  const 엿봄 = 엿보는이음(s, { 1: () => { fs.renameSync(판.액션상태, 숨김); } });
  const 미룸 = await 동기.동기화실행(동기옵션(판, { connect: 엿봄.connect }));
  assert.equal(미룸.ok, true, JSON.stringify(미룸));
  assert.deepEqual(미룸.acked, []); assert.deepEqual(미룸.skippedDecisions, []);
  assert.equal(미룸.deferred.length, 1); assert.match(미룸.deferred[0].error, /상태 파일이 보이지 않아/);
  assert.equal(s.store.all('opsApprovalDecisions').length, 1, '서버 결정이 남아 있다');
  // (3) 복원하면 다음 동기화가 정상 반영한다
  fs.renameSync(숨김, 판.액션상태);
  const 다음 = await 동기.동기화실행(동기옵션(판, { connect: 이음(s).connect }));
  assert.deepEqual(다음.applied.map((x) => x.status), ['approved']);
  assert.equal(액션항목(판, r.token).status, 'approved');
  assert.equal(s.store.all('opsApprovalDecisions').length, 0);
  // 결정이 적힐 상태 파일 경로(파일이 있어도 토큰이 없는 NOT_FOUND는 R5부터 무효로 회신하지 않고 보류한다)
  assert.equal(동기.결정상태파일('act:0000000000', { env: 판.env }), path.resolve(판.액션상태));
});

test('43. [PC R2 GA9 · CA3] 대괄호 쿼리 · 1을 붙인 북미 번호 · 구분자 없는 북미 번호를 가리고, 날짜 · 유닉스 시각 · 해시 · 버전은 그대로 둔다', () => {
  const 글 = 동기.마스킹글([
    '자료: https://example.test/list?key[]=demo-protected-value&b=1, 끝.',
    '목록 [https://example.test/a/b] 과 (https://example.test/c?x=1).',
    '연락 1-415-555-0199 · 1.415.555.0199 · 1 415 555 0199',
    '연락처 2025550146 또는 12025550146, 다른곳:2025550147',
    '날짜 2026-12-07 · 유닉스 초 1765000000 · 밀리초 1765000000000 · 해시 a1b2c3d4e5 · 버전 1.2.3 · 날짜수 20261207',
  ].join('\n'));
  for (const x of ['demo-protected-value', 'key[]', '?x=1', '415', '555-0199', '2025550146', '12025550146', '2025550147']) assert.ok(!글.includes(x), `${x}가 남았다: ${글}`);
  assert.ok(글.includes('https://example.test/list, 끝.'), 글);
  assert.ok(글.includes('[https://example.test/a/b]'), '짝 맞는 대괄호 안 주소는 닫는 괄호를 꼬리로 남긴다');
  assert.ok(글.includes('(https://example.test/c).'), 글);
  for (const x of ['2026-12-07', '1765000000 ', '1765000000000', 'a1b2c3d4e5', '1.2.3', '20261207']) assert.ok(글.includes(x), `${x}가 사라졌다: ${글}`);
});

test('44. [PC R2 GA10 · R3 GA9] 시안 --파일 — 없는 파일은 장부 · state를 쓰지 않고 거절, 글 폴백이면 실패로 회수, 정상 전송은 텔레그램 단독으로 성공하고 워크스페이스 판에는 오르지 않는다', async (t) => {
  const 판 = 자리(t);
  const tg = require('../tools/lib/텔레그램시안.js');
  const 원래 = { 보내기: tg.시안보내기, 지우기: tg.버튼지우기 };
  const 보냄 = []; const 지움 = []; let 폴백 = '';
  tg.시안보내기 = async (대상, o) => { 보냄.push(o.filePath); return { ok: true, chat_id: '12345', message_id: 50 + 보냄.length, method: 폴백 ? 'sendMessage' : 'sendVideo', ...(폴백 ? { fallback: 폴백 } : {}) }; };
  tg.버튼지우기 = async (chat, mid) => { 지움.push(mid); return { ok: true }; };
  t.after(() => { tg.시안보내기 = 원래.보내기; tg.버튼지우기 = 원래.지우기; });
  const 기본env = { ...판.env, NODE_TEST_CONTEXT: '', SYNK_TELEGRAM_TEST_BOT_TOKEN: '999999:TEST-test-test-test-test-test', SYNK_TELEGRAM_ALLOWED_USERS: '12345' };
  delete 기본env.SYNK_OPS_APPROVAL_CHANNEL;
  const 보내 = (묶음, 파일) => 승인.보내기({ 묶음, 편: '봄 편', 단계: '영상', 후보: ['A=창가 판'], 누가: '아르곤', 고름: 'A', 장부: 판.장부, env: 기본env, 파일, 대상: 'telegram:12345' });
  // (1) 없는 MP4 — 장부 · state 무변경, 텔레그램 0회
  const 없음 = await 보내('v1', path.join(판.폴더, '없는영상.mp4'));
  assert.equal(없음.ok, false); assert.equal(없음.코드, 1); assert.equal(없음.error, '시안 첨부 파일을 찾지 못했다');
  assert.equal(fs.existsSync(판.장부), false); assert.equal(fs.existsSync(판.시안상태), false); assert.equal(보냄.length, 0);
  // 폴더도 일반 파일이 아니라 거절한다
  const 폴더 = path.join(판.폴더, '폴더.mp4'); fs.mkdirSync(폴더);
  assert.equal((await 보내('v1', 폴더)).ok, false); assert.equal(fs.existsSync(판.장부), false);
  // (2) 파일은 있지만 업로드가 400으로 글 폴백 — 실패로 회수하고 pending을 남기지 않는다
  // 텔레그램 폴백 길은 워크스페이스 미디어 비지원 형식(.mov)으로 본다 — 25 MiB 이하 mp4는 워크스페이스로 간다(시험 75)
  const 영상 = path.join(판.폴더, '봄편_시안.mov'); fs.writeFileSync(영상, 'mov');
  폴백 = '텔레그램이 파일을 받지 않았어요';
  const 실패 = await 보내('v2', 영상);
  assert.equal(실패.ok, false); assert.equal(실패.코드, 1); assert.match(실패.error, /시안 첨부 파일을 텔레그램으로 보내지 못했다/); assert.equal(실패.fallback, 폴백);
  assert.equal(Object.values(JSON.parse(fs.readFileSync(판.시안상태, 'utf8')).items).filter((x) => x.묶음 === 'v2').length, 0, 'pending을 저장하지 않는다');
  assert.deepEqual(지움, [51], '글로 대체된 메시지의 버튼을 지운다');
  assert.equal(동기.스냅샷짓기({ env: 판.env, 전환점검포함: false }).snapshot.items.length, 0);
  // (3) 정상 전송 — 텔레그램 단독으로 성공하고(파일 이름만 남김), 실물을 볼 수 없는 워크스페이스 판에는 올리지 않는다
  폴백 = '';
  const 성공 = await 보내('v3', 영상);
  assert.equal(성공.ok, true, JSON.stringify(성공));
  const 항목 = Object.values(JSON.parse(fs.readFileSync(판.시안상태, 'utf8')).items).find((x) => x.묶음 === 'v3');
  assert.equal(항목.channel, 'telegram'); assert.equal(항목.첨부이름, '봄편_시안.mov'); assert.equal(항목.첨부전달, 'telegram'); assert.equal(항목.hasFile, true);
  assert.ok(!JSON.stringify(항목).includes(판.폴더), 'state의 화면 칸에 로컬 경로가 없다');
  assert.equal(동기.스냅샷짓기({ env: 판.env, 전환점검포함: false }).snapshot.items.some((x) => x.id === `pv:${항목.token}`), false);
  // 명시한 both 채널로 보낸 파일 시안도 판에 오르지 않는다(실물은 텔레그램에만 있다)
  const 둘env = { ...기본env, SYNK_OPS_APPROVAL_CHANNEL: 'both' };
  const 둘 = await 승인.보내기({ 묶음: 'v3b', 편: '봄 편', 단계: '영상', 후보: ['A=창가 판'], 누가: '아르곤', 고름: 'A', 장부: 판.장부, env: 둘env, 파일: 영상, 대상: 'telegram:12345' });
  assert.equal(둘.ok, true, JSON.stringify(둘));
  assert.equal(동기.스냅샷짓기({ env: 판.env, 전환점검포함: false }).snapshot.items.some((x) => x.id === `pv:${둘.token}`), false);
  // 명시 telegram 채널의 글 폴백은 예전처럼 성공으로 둔다(호환)
  폴백 = '텔레그램이 파일을 받지 않았어요';
  const tgenv = { ...기본env, SYNK_OPS_APPROVAL_CHANNEL: 'telegram' };
  const 예전 = await 승인.보내기({ 묶음: 'v4', 편: '봄 편', 단계: '영상', 후보: ['A=창가 판'], 누가: '아르곤', 고름: 'A', 장부: 판.장부, env: tgenv, 파일: 영상, 대상: 'telegram:12345' });
  assert.equal(예전.ok, true); assert.equal(예전.fallback, 폴백);
});

test('45. [PC R2 GA11] 원격 정본에 내 반려(ws:) 뒤로 PC 승인 B가 오른 묶음은 게시확정 · 공용 작업본 즉시 게시 모두 정본 최종 판정(승인 B)으로 맞춰 done으로 올린다', async (t) => {
  const PC승인 = (묶음) => `${JSON.stringify({ 때: new Date(Date.now() + 1000).toISOString(), 묶음, 종류: '고르심', 고름: ['B'], 말씀: 'PC에서 B' })}\n`;
  // (1) 운영 사본 경로 — 워크스페이스게시확정
  const o = 운영흉내(t);
  const it = o.넣기('r1', '1a2b3c4d5e', ['A', 'B']);
  const 옵션 = { env: o.env, 저장소: o.저장소, _정본저장소인가: () => true, _게시: { 종류: '운영', 남은장부적기: () => {} } };
  const r = await 승인.외부결정적용({ token: it.token, decision: 'reject', feedback: '다시', decisionId: 'd-r1' }, 옵션);
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(동기.시안항목(o.항목(it.token)).status, 'executing_reject');
  const 원격 = fs.readFileSync(o.장부, 'utf8') + PC승인('r1');
  assert.ok(원격.includes('ws:d-r1'));
  assert.deepEqual(승인.원격최종판정(장부도구.묶음들(원격.split('\n').filter(Boolean).map((l) => JSON.parse(l))).get('r1')), { 판정: '승인', 고름: ['B'], 출처id: '' });
  const 확정 = 승인.워크스페이스게시확정({ env: o.env, 저장소: o.저장소, 원격장부글: 원격 });
  assert.deepEqual(확정.승격, [it.token]);
  const 닫힘 = o.항목(it.token);
  assert.equal(닫힘.status, 'closed'); assert.equal(닫힘.판정, '승인'); assert.deepEqual(닫힘.고름, ['B']); assert.equal(닫힘.닫은까닭, 'PC에서 먼저 결정');
  assert.equal(동기.시안항목(닫힘).status, 'done', 'done_rejected가 아니다');
  // (2) 공용 작업본 즉시 게시 경로 — 게시가 됐다는 것만으로 닫지 않고 원격 정본을 읽어 맞춘다
  const o2 = 운영흉내(t);
  const it2 = o2.넣기('r2', '5e4d3c2b1a', ['A', 'B']);
  let 원격읽기 = () => fs.readFileSync(o2.장부, 'utf8') + PC승인('r2');
  const 옵션2 = { env: o2.env, 저장소: o2.저장소, _정본저장소인가: () => true, _게시: { 종류: '일반', 장부올리기: async () => ({ 결과: '올림' }) }, _원격장부읽기: (ms) => 원격읽기(ms) };
  const r2 = await 승인.외부결정적용({ token: it2.token, decision: 'reject', feedback: '다시', decisionId: 'd-r2' }, 옵션2);
  assert.equal(r2.ok, true, JSON.stringify(r2)); assert.equal(r2.게시.결과, '올림');
  assert.equal(r2.status, 'closed'); assert.equal(r2.판정, '승인'); assert.deepEqual(r2.고름, ['B']);
  assert.equal(o2.항목(it2.token).판정, '승인'); assert.equal(동기.시안항목(o2.항목(it2.token)).status, 'done');
  // 원격을 읽지 못하면 닫지 않고 remotePublished:false로 남겨 다음 회차가 확정한다
  const it3 = o2.넣기('r3', '0f1e2d3c4b', ['A', 'B']);
  원격읽기 = () => '';
  const r3 = await 승인.외부결정적용({ token: it3.token, decision: 'reject', decisionId: 'd-r3' }, 옵션2);
  assert.equal(r3.ok, true); assert.equal(r3.status, 'rejected');
  assert.equal(o2.항목(it3.token).remotePublished, false); assert.equal(동기.시안항목(o2.항목(it3.token)).status, 'executing_reject');
  // 원격 정본의 최종 판정이 내 결정이면 그대로 워크스페이스 결정으로 닫는다
  assert.deepEqual(승인.워크스페이스게시확정({ env: o2.env, 저장소: o2.저장소, 원격장부글: fs.readFileSync(o2.장부, 'utf8') }).승격, [it3.token]);
  assert.equal(o2.항목(it3.token).닫은까닭, '워크스페이스 결정'); assert.equal(동기.시안항목(o2.항목(it3.token)).status, 'done_rejected');
});

test('46. [PC R2 GA12] 영업 CLI — SYNK_SALES_DIR을 임시 폴더로 두고 --보관폴더 없이 동기화해도 운영 승인함 동기화를 0회 부른다', async (t) => {
  const cli = await import(pathToFileURL(path.join(뿌리, 'tools', '영업자동화', 'cli.mjs')).href);
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ws-sales2-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  let 부름 = 0;
  const 동기스파이 = async () => { 부름++; return { ok: true, skipped: true }; };
  await cli.main(['동기화', '--실행'], { 출력: () => {}, env: { SYNK_SALES_DIR: 폴더 }, 워크스페이스동기화: 동기스파이 }).catch(() => null);
  assert.equal(부름, 0);
  assert.equal(cli.워크스페이스동기허용({ 실행: true, env: { SYNK_SALES_DIR: 폴더 } }), false);
});

test('47. [PC R2 GA13 · CA1] 구형 릴스 카드 본문은 계획 지문(planHash)이 맞고 항목이 정확히 정해질 때만 되살린다', (t) => {
  const 판 = 자리(t);
  const 계획 = path.join(판.폴더, '묶음2', '계획.json');
  fs.mkdirSync(path.dirname(계획), { recursive: true });
  const 쓰기 = (items) => { fs.writeFileSync(계획, JSON.stringify({ items })); return 해시(계획); };
  const 항목 = (id, 글) => ({ id, dm: { message: 글, public_reply_text: '보냈어요' } });
  const 옛 = (token, meta, fingerprint = `fp-${token}`) => ({ token, seq: 1, kind: 'reels-dm', refId: `old/${token}`, fingerprint, meta, status: 'pending', sentAt: new Date().toISOString() });
  const h1 = 쓰기([항목('item1', '첫 문구')]);
  assert.equal(동기.액션항목(옛('aaaaaaaaaa', { planFile: 계획, planHash: h1, itemId: 'item1' })).status, 'pending');
  assert.equal(동기.액션항목(옛('aaaaaaaaab', { planFile: 계획, planHash: h1 })).status, 'pending', '항목이 하나뿐이면 itemId 없이도 된다');
  assert.equal(동기.액션항목(옛('aaaaaaaaac', { planFile: 계획 }, h1)).status, 'pending', '카드 지문이 계획 해시 꼴이면 그것으로 대조한다');
  // (1) 승인 뒤 계획 파일이 바뀌었다 — 지문이 어긋나 되살리지 않는다
  쓰기([항목('item1', '바뀐 문구')]);
  const 바뀜 = 동기.액션항목(옛('bbbbbbbbbb', { planFile: 계획, planHash: h1, itemId: 'item1' }));
  assert.equal(바뀜.status, 'needs_reconciliation'); assert.ok(!String(바뀜.detail || '').includes('바뀐 문구'));
  // 지문을 모르면(planHash도 해시 꼴 지문도 없음) 되살리지 않는다
  assert.equal(동기.액션항목(옛('bbbbbbbbbc', { planFile: 계획, itemId: 'item1' })).status, 'needs_reconciliation');
  // (2) 항목 둘짜리 계획 — itemId가 없거나 맞지 않으면 첫 항목으로 넘겨짚지 않는다
  const h2 = 쓰기([항목('item1', '첫째'), 항목('item2', '둘째')]);
  assert.equal(동기.액션항목(옛('cccccccccc', { planFile: 계획, planHash: h2 })).status, 'needs_reconciliation');
  assert.equal(동기.액션항목(옛('cccccccccd', { planFile: 계획, planHash: h2, itemId: 'item9' })).status, 'needs_reconciliation');
  const 맞음 = 동기.액션항목(옛('ccccccccce', { planFile: 계획, planHash: h2, itemId: 'item2' }));
  assert.equal(맞음.status, 'pending'); assert.match(맞음.detail, /DM 문구: 둘째/); assert.ok(!맞음.detail.includes('첫째'));
});

test('48. [PC R2 GA1] 운영 사본에서 릴스 DM 실행기를 띄울 때 실행기가 든 저장소와 대상이 같으면 --저장소를 넘기지 않는다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t); const 선 = 이음(s);
  const 운영 = path.join(판.폴더, '운영사본');
  fs.mkdirSync(path.join(운영, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(운영, 'tools', '릴스DM자동연결.js'), '');
  await 액션하나(판);
  await 동기.동기화실행(동기옵션(판, { connect: 선.connect, repoRoot: 운영 }));
  const 줄 = s.service.workspace(s.admin).items[0];
  s.service.decide(s.admin, { id: 줄.id, fingerprint: 줄.fingerprint, decision: 'approve' });
  const 띄움 = [];
  const r = await 동기.동기화실행(동기옵션(판, { connect: 선.connect, repoRoot: 운영, 트리거: true, spawnImpl: (실행, 인자, 옵션) => { 띄움.push({ 인자, cwd: 옵션.cwd }); return { on() {}, unref() {} }; } }));
  assert.equal(r.triggered.length, 1, JSON.stringify(r));
  assert.equal(띄움.length, 1);
  assert.equal(띄움[0].인자[0], path.join(운영, 'tools', '릴스DM자동연결.js'));
  assert.deepEqual(띄움[0].인자.slice(1), ['--실행'], '--저장소가 붙지 않는다');
  assert.equal(띄움[0].cwd, path.resolve(운영));
  // 허용 목록에 든 다른 저장소를 대상으로 줄 때는 그대로 넘기고, 허용 밖 저장소는 띄우지 않는다
  const 다른 = path.join(판.폴더, '다른'); fs.mkdirSync(다른);
  const 또 = [];
  const 띄워 = (작업, 허용) => 동기.트랙기동(작업, { repoRoot: 운영, env: 판.env, _운영저장소들: () => 허용, spawnImpl: (실행, 인자) => { 또.push(인자); return { on() {}, unref() {} }; } });
  const 허용됨 = await 띄워([{ kind: 'reels-dm', 저장소: 다른 }], [다른]);
  assert.equal(허용됨[0].ok, true); assert.deepEqual(또[0].slice(1), ['--실행', '--저장소', 다른]);
  const 밖 = await 띄워([{ kind: 'reels-dm', 저장소: 다른 }], []);
  assert.equal(밖[0].ok, false); assert.match(밖[0].error, /허용되지 않은 대상 저장소/); assert.equal(또.length, 1);
});

test('49. [PC R2 GA2] 운영 사본 갱신의 마감 동기화(시안 장부 올린 뒤)는 트리거로 돌아 그 사이 새 결정의 실행기를 띄운다', () => {
  const 글 = fs.readFileSync(path.join(뿌리, 'tools', '운영사본.js'), 'utf8');
  const 마감 = 글.slice(글.indexOf("워크스페이스게시확정({ 저장소: f.운영사본, 운영상태폴더: 상태폴더 })"));
  assert.ok(마감.length > 0);
  const 호출 = 마감.slice(마감.indexOf('비차단동기화({'), 마감.indexOf('});', 마감.indexOf('비차단동기화({')));
  assert.match(호출, /트리거: true/);
  assert.doesNotMatch(글, /비차단동기화\(\{[^}]*트리거: false/, '운영 사본 갱신에는 트리거를 끈 동기화가 없다');
});

test('50. [PC R2 GA5] 결정을 반영했지만 마감으로 실행기를 못 띄웠으면 기동 대기에 남겨 다음 트리거 동기화가 띄운다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t); const 선 = 이음(s);
  await 액션하나(판);
  await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  const 줄 = s.service.workspace(s.admin).items[0];
  s.service.decide(s.admin, { id: 줄.id, fingerprint: 줄.fingerprint, decision: 'approve' });
  const ack = 동기.기본ack경로(판.env);
  // 트리거 없는 회차(실행기 앞 동기화 등)가 결정을 반영했다 — 기동 대기에 남는다
  const r = await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  assert.deepEqual(r.applied.map((x) => x.status), ['approved']); assert.deepEqual(r.triggered, []);
  const 기대 = [{ kind: 'reels-dm', 실행뿌리: path.resolve(뿌리) }];
  assert.deepEqual(동기.ack판읽기(ack).pendingTriggers, 기대);
  // 띄우다 실패한 기동은 남는다
  const 띄움 = [];
  const spawnImpl = (실행, 인자) => { 띄움.push(인자); return { on() {}, unref() {} }; };
  const 없음 = await 동기.동기화실행(동기옵션(판, { connect: 선.connect, 트리거: true, spawnImpl: () => { throw new Error('띄우기 실패'); } }));
  assert.equal(없음.triggered[0].ok, false); assert.equal(띄움.length, 0);
  assert.deepEqual(동기.ack판읽기(ack).pendingTriggers, 기대);
  // 새 결정이 없어도 다음 트리거 동기화가 이어서 띄우고, 띄운 것만 지운다
  const 다음 = await 동기.동기화실행(동기옵션(판, { connect: 선.connect, 트리거: true, spawnImpl }));
  assert.deepEqual(다음.applied, []);
  assert.equal(띄움.length, 1); assert.ok(띄움[0][0].endsWith('릴스DM자동연결.js'));
  assert.deepEqual(동기.ack판읽기(ack).pendingTriggers, []);
  // 한 번 더 돌아도 다시 띄우지 않는다
  await 동기.동기화실행(동기옵션(판, { connect: 선.connect, 트리거: true, spawnImpl }));
  assert.equal(띄움.length, 1);
  // 결정 반영 중 마감에 걸려도 반영한 결정의 기동 대기는 남는다
  assert.deepEqual(동기.기동합치기([{ kind: 'reels-dm' }, 'reels-dm', { kind: 'mail' }, { kind: 'auto-patch', 저장소: '상대경로', 실행뿌리: '상대' }]), [{ kind: 'reels-dm' }, { kind: 'auto-patch' }]);
});

test('51. [PC R2 GA6 · GA7 · R3 GA2] 구형 패치 안내는 실제 정리 길을, 두 번째 동기화 실패는 경고를, 파일만 보낸 요청은 가짜 안내 글 없이 텔레그램 단독으로', async (t) => {
  const 패치 = 동기.액션항목({ token: 'dddddddddd', seq: 1, kind: 'server-patch', refId: 'old/p', fingerprint: 'fp', meta: { jobId: 'origin-plan' }, status: 'pending', sentAt: new Date().toISOString() });
  assert.equal(패치.status, 'needs_reconciliation');
  assert.equal(패치.meta.errorSummary, '전환 전에 만들어진 요청이라 본문을 확인할 수 없어요. PC에서 대기 패치 CLI(--거절)로 정리하거나 새 패치로 다시 올려 주세요.');
  // GA7
  assert.match(동기.동기화경고('릴스 DM 뒤', { ok: true, first: { stored: true }, second: { ok: false, error: '응답 유실' } }), /릴스 DM 뒤.*두 번째 확인 실패: 응답 유실/);
  assert.match(동기.동기화경고('릴스 DM 뒤', { ok: true, first: { stored: true }, second: { ok: false, reason: 'PARTIAL_READ', error: '못 읽음' } }), /두 번째 확인 실패/);
  assert.match(동기.동기화경고('서버 패치 뒤', { ok: true, first: { stored: true }, second: { ok: true, stored: false, reason: 'older' } }), /두 번째 확인 판을 서버가 저장하지 않았다\(older\)/);
  assert.equal(동기.동기화경고('서버 패치 뒤', { ok: true, first: { stored: true }, second: { ok: true, stored: true } }), '');
  assert.equal(동기.동기화경고('서버 패치 뒤', { ok: true, first: { stored: true }, second: null }), '');
  // R3 GA2 — 글 없이 파일만 보낸 요청: 발송 전에 가짜 안내 글을 넣지 않고, 워크스페이스 판에 올리지 않는다
  const 판 = 자리(t);
  const 파일 = path.join(판.폴더, '시안표.png'); fs.writeFileSync(파일, 'png');
  const tg = require('../tools/lib/텔레그램시안.js');
  const 원래 = tg.시안보내기;
  tg.시안보내기 = async () => ({ ok: true, chat_id: '12345', message_id: 77, method: 'sendPhoto' });
  t.after(() => { tg.시안보내기 = 원래; });
  const 기본env = { ...판.env, NODE_TEST_CONTEXT: '', SYNK_TELEGRAM_TEST_BOT_TOKEN: '999999:TEST-test-test-test-test-test', SYNK_TELEGRAM_ALLOWED_USERS: '12345' };
  delete 기본env.SYNK_OPS_APPROVAL_CHANNEL;
  const r = await 액션.보내기({ kind: 'reels-dm', refId: 'f/only', fingerprint: 'fo', filePath: 파일, 대상: 'telegram:12345', env: 기본env });
  assert.equal(r.ok, true, JSON.stringify(r));
  const 항목 = 액션항목(판, r.token);
  assert.equal(항목.channel, 'telegram'); assert.equal(항목.displayText, ''); assert.equal(항목.hasFile, true);
  assert.equal(동기.스냅샷짓기({ env: 판.env, 전환점검포함: false }).snapshot.items.some((x) => x.id === `act:${r.token}`), false);
});

test('52. [PC R2 GA3 · CA4] both 시안 기다리기 — 워크스페이스 동기화가 마감을 다 쓰면 텔레그램 받기를 부르지 않고 바로 코드 3', async (t) => {
  const 판 = 자리(t);
  const 가 = await 시안하나(판, 'm1', ['A=창가 판']);
  const 상태 = JSON.parse(fs.readFileSync(판.시안상태, 'utf8'));
  상태.items[가.token].channel = 'both';
  fs.writeFileSync(판.시안상태, JSON.stringify(상태));
  const 망 = 망세기();
  // 실제 파일과 잠금을 준비하는 데 걸린 시간과 300ms 수신 마감을 분리한다.
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() });
  const 접속 = Promise.withResolvers();
  let 돌아옴 = false;
  const 느림 = async ({ signal } = {}) => new Promise((_, rej) => {
    const 타이머 = setTimeout(() => rej(new Error('늦은 연결')), 1500);
    타이머.unref?.();
    signal.addEventListener('abort', () => { clearTimeout(타이머); rej(new Error('중단됨')); }, { once: true });
    접속.resolve(signal);
  });
  const 실행 = 승인.기다리기({ 묶음: 'm1', env: 판.env, 장부: 판.장부, connect: 느림, fetchImpl: 망.fetchImpl, 초: 0.3, 간격: 0.05 })
    .finally(() => { 돌아옴 = true; });
  const 신호 = await Promise.race([접속.promise, 실행]);
  t.mock.timers.tick(299);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(돌아옴, false);
  assert.equal(신호.aborted, false);
  t.mock.timers.tick(1);
  assert.equal(신호.aborted, true, '300ms에 워크스페이스 연결을 중단한다');
  const r = await 실행;
  t.mock.timers.reset();
  assert.equal(r.코드, 3, JSON.stringify(r)); assert.equal(r.ok, false);
  assert.equal(망.호출.length, 0, '텔레그램 받기(fetch)를 0회 부른다');
});

// ── 3차 재검수(R3) · 독립 설계 검토 반영 ───────────────────────────────────────

/** 운영 기본 채널(명시 없음)을 시험 자리에서 밟는 env — 텔레그램 시험 봇만 쓴다 */
const 운영기본env = (판, 더 = {}) => {
  const env = { ...판.env, NODE_TEST_CONTEXT: '', SYNK_TELEGRAM_TEST_BOT_TOKEN: '999999:TEST-test-test-test-test-test', SYNK_TELEGRAM_ALLOWED_USERS: '12345', ...더 };
  if (!Object.hasOwn(더, 'SYNK_OPS_APPROVAL_CHANNEL')) delete env.SYNK_OPS_APPROVAL_CHANNEL;
  return env;
};
/** 텔레그램 발송을 가로챈다 → { 보냄, 지움, 폴백(바꿀 수 있음) } */
function 발송가로채기(t) {
  const tg = require('../tools/lib/텔레그램시안.js');
  const 원래 = { 보내기: tg.시안보내기, 지우기: tg.버튼지우기 };
  const 판 = { 보냄: [], 지움: [], 폴백: '' };
  tg.시안보내기 = async (대상, o) => { 판.보냄.push(o.filePath); return { ok: true, chat_id: '12345', message_id: 80 + 판.보냄.length, method: 판.폴백 ? 'sendMessage' : 'sendPhoto', ...(판.폴백 ? { fallback: 판.폴백 } : {}) }; };
  tg.버튼지우기 = async (chat, mid) => { 판.지움.push(mid); return { ok: true }; };
  t.after(() => { tg.시안보내기 = 원래.보내기; tg.버튼지우기 = 원래.지우기; });
  return 판;
}

test('53. [PC R3 GA9 · GA2] 액션 첨부 — 운영 기본은 텔레그램 단독, 파일 대신 글만 가면 예약을 회수해 실패로, 가짜 안내 글 없음, 파일 없는 릴스 · 패치 · 영업은 워크스페이스 단독', async (t) => {
  const 판 = 자리(t);
  const 가로 = 발송가로채기(t);
  const 파일 = path.join(판.폴더, '시안.png'); fs.writeFileSync(파일, 'png');
  const env = 운영기본env(판);
  // (1) 운영 기본 + 파일 + 글 대체(fallback) → 실패, 예약 회수, 보낸 메시지 버튼 지움
  가로.폴백 = '텔레그램이 파일을 받지 않았어요';
  const 실패 = await 액션.보내기({ kind: 'reels-dm', refId: 'g/1', fingerprint: 'g1', text: '확인', filePath: 파일, 대상: 'telegram:12345', env });
  assert.equal(실패.ok, false); assert.equal(실패.코드, 1); assert.match(실패.error, /첨부 파일을 보내지 못했다 — 글 대체로 승인 가능 카드를 만들지 않는다/);
  assert.equal(실패.fallback, 가로.폴백); assert.deepEqual(가로.지움, [81]);
  assert.equal(Object.values(JSON.parse(fs.readFileSync(판.액션상태, 'utf8')).items).filter((x) => x.refId === 'g/1').length, 0, '예약이 남지 않는다');
  // (2) 명시 both + 없는 파일 → 아무것도 쓰지 않고 거절, 발송 0회
  가로.폴백 = '';
  const 앞보냄 = 가로.보냄.length;
  const 없음 = await 액션.보내기({ kind: 'reels-dm', refId: 'g/2', fingerprint: 'g2', text: '확인', filePath: path.join(판.폴더, '없는.png'), 대상: 'telegram:12345', env: 운영기본env(판, { SYNK_OPS_APPROVAL_CHANNEL: 'both' }) });
  assert.equal(없음.ok, false); assert.equal(없음.코드, 1); assert.equal(가로.보냄.length, 앞보냄);
  assert.equal(Object.values(JSON.parse(fs.readFileSync(판.액션상태, 'utf8')).items).some((x) => x.refId === 'g/2'), false);
  // (3) 명시 both + 파일 정상 → 성공, 화면 글은 보낸 글 그대로(가짜 안내 없음), 워크스페이스 판에는 오르지 않는다
  const 둘 = await 액션.보내기({ kind: 'reels-dm', refId: 'g/3', fingerprint: 'g3', filePath: 파일, 대상: 'telegram:12345', env: 운영기본env(판, { SYNK_OPS_APPROVAL_CHANNEL: 'both' }) });
  assert.equal(둘.ok, true, JSON.stringify(둘));
  const 둘항목 = 액션항목(판, 둘.token);
  assert.equal(둘항목.channel, 'both'); assert.equal(둘항목.hasFile, true); assert.equal(둘항목.displayText, '');
  assert.equal(동기.스냅샷짓기({ env: 판.env, 전환점검포함: false }).snapshot.items.some((x) => x.id === `act:${둘.token}`), false);
  // (4) 명시 telegram 채널의 글 대체는 예전처럼 성공(호환)
  가로.폴백 = '파일이 너무 커요';
  const 예전 = await 액션.보내기({ kind: 'reels-dm', refId: 'g/4', fingerprint: 'g4', text: '확인', filePath: 파일, 대상: 'telegram:12345', env: 운영기본env(판, { SYNK_OPS_APPROVAL_CHANNEL: 'telegram' }) });
  assert.equal(예전.ok, true); assert.equal(예전.fallback, '파일이 너무 커요');
  // (5) 파일 없는 릴스 DM · 서버 대기 패치 · 영업 팔로업은 운영 기본에서 워크스페이스 단독(텔레그램 0회)
  가로.폴백 = ''; const 전 = 가로.보냄.length;
  for (const kind of ['reels-dm', 'server-patch', 'sales-followup']) {
    const r = await 액션.보내기({ kind, refId: `w/${kind}`, fingerprint: 'w', text: `${kind} 본문`, env });
    assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.channel, 'workspace');
    assert.ok(동기.스냅샷짓기({ env: 판.env, 전환점검포함: false }).snapshot.items.some((x) => x.id === `act:${r.token}`), kind);
  }
  assert.equal(가로.보냄.length, 전, '텔레그램 0회');
});

test('54. [PC R3 GA9 · 설계 검토] 판에 올리는 항목은 허용 목록 — 실물을 워크스페이스에서 볼 수 있는 항목만', () => {
  const 때 = new Date().toISOString();
  const 액션줄 = (더) => ({ token: 'abcdefabcd', seq: 1, kind: 'reels-dm', refId: 'r', fingerprint: 'f', displayText: '본문', status: 'pending', sentAt: 때, ...더 });
  assert.equal(동기.액션항목(액션줄({ channel: 'telegram' })), null);
  assert.equal(동기.액션항목(액션줄({ channel: 'both', hasFile: true })), null);
  assert.equal(동기.액션항목(액션줄({ hasFile: true })), null);
  assert.equal(동기.액션항목(액션줄({ channel: 'workspace' })).status, 'pending');
  assert.equal(동기.액션항목(액션줄({ channel: 'both' })).status, 'pending');
  // 전환 전 카드(channel 없음 · 파일 없음)는 예전 규칙대로 — 본문이 없으면 확인 필요
  assert.equal(동기.액션항목(액션줄({})).status, 'pending');
  assert.equal(동기.액션항목(액션줄({ displayText: '' , kind: 'sales-followup' })).status, 'needs_reconciliation');
  const 시안줄 = (더) => ({ token: 'abcdefabce', seq: 1, 묶음: 'b', 후보: ['A'], displayText: '시안', status: 'pending', sentAt: 때, ...더 });
  assert.equal(동기.시안항목(시안줄({ channel: 'telegram' })), null);
  assert.equal(동기.시안항목(시안줄({})), null, '채널 칸이 없는 전환 전 시안(텔레그램)');
  assert.equal(동기.시안항목(시안줄({ channel: 'both', 첨부이름: 'a.mp4' })), null);
  assert.equal(동기.시안항목(시안줄({ channel: 'workspace', hasFile: true })), null);
  assert.equal(동기.시안항목(시안줄({ channel: 'workspace' })).status, 'pending');
  assert.equal(동기.시안항목(시안줄({ channel: 'both' })).status, 'pending');
});

test('55. [PC R3 GA7] 외부결정적용 — 상태 파일이 없거나 비면 STATE_MISSING(보류), 깨진 파일은 오류(보류), 정상 파일에 토큰이 없을 때만 NOT_FOUND', async (t) => {
  const 판 = 자리(t);
  const 결정 = { token: 'abcdefabcd', decision: 'approve', fingerprint: 'f', decisionId: '11111111-1111-4111-8111-111111111111' };
  // 액션
  assert.deepEqual(액션.외부결정적용(결정, { env: 판.env }), { ok: false, skipped: true, reason: 'STATE_MISSING' });
  assert.equal(fs.existsSync(판.액션상태), false, '없는 파일을 빈 상태로 만들지 않는다');
  fs.mkdirSync(path.dirname(판.액션상태), { recursive: true }); fs.writeFileSync(판.액션상태, '');
  // 빈 파일은 단일 읽기에서 READ_ERROR — 보류(영구 건너뜀이 아니다)
  const 빈 = 액션.외부결정적용(결정, { env: 판.env });
  assert.equal(빈.reason, 'READ_ERROR'); assert.equal(빈.ok, false); assert.equal(빈.skipped, undefined);
  fs.writeFileSync(판.액션상태, '{깨짐');
  const 깨짐 = 액션.외부결정적용(결정, { env: 판.env });
  assert.equal(깨짐.ok, false); assert.equal(깨짐.skipped, undefined); assert.ok(깨짐.error);
  fs.rmSync(판.액션상태);
  await 액션하나(판);
  assert.equal(액션.외부결정적용(결정, { env: 판.env }).reason, 'NOT_FOUND');
  // 시안
  const 시안결정 = (더 = {}) => 승인.외부결정적용({ ...결정, ...더 }, { env: 판.env, 장부: 판.장부 });
  assert.deepEqual(await 시안결정(), { ok: false, skipped: true, reason: 'STATE_MISSING' });
  fs.mkdirSync(path.dirname(판.시안상태), { recursive: true }); fs.writeFileSync(판.시안상태, '');
  const 시안빈 = await 시안결정();
  assert.equal(시안빈.reason, 'READ_ERROR'); assert.equal(시안빈.ok, false); assert.equal(시안빈.skipped, undefined);
  fs.writeFileSync(판.시안상태, '[1,2');
  const 시안깨짐 = await 시안결정();
  assert.equal(시안깨짐.ok, false); assert.equal(시안깨짐.skipped, undefined); assert.ok(시안깨짐.error);
  fs.rmSync(판.시안상태);
  await 시안하나(판);
  assert.equal((await 시안결정()).reason, 'NOT_FOUND');
  // 영구 건너뜀 목록에 STATE_MISSING은 없다
  assert.equal(동기.영구건너뜀.includes('STATE_MISSING'), false);
});

test('56. [PC R3 GA7 · 설계 검토 1] 확정 무효는 invalidAckIds로 — 서버는 대기만 지우고 「PC가 받음」으로 남기지 않는다, 상태 파일이 사라지면 아무것도 돌려주지 않는다', async (t) => {
  const 판 = 자리(t);
  const 가 = await 액션하나(판);
  // 서버가 pendingDecisions로 준 결정이 로컬에서 이미 끝났다(NOT_PENDING) — 가짜 서버로 요청 본문을 본다
  const 상태 = JSON.parse(fs.readFileSync(판.액션상태, 'utf8'));
  상태.items[가.token].status = 'done'; fs.writeFileSync(판.액션상태, JSON.stringify(상태));
  const 결정id = '22222222-2222-4222-8222-222222222222';
  const 본문들 = [];
  const connect = async () => ({ post: async (p, body) => {
    if (p !== '/api/ops-approvals/sync') return { ok: true };
    본문들.push(JSON.parse(JSON.stringify(body)));
    return { ok: true, stored: true, reason: '', revision: 본문들.length, counts: {},
      pendingDecisions: 본문들.length === 1 ? [{ decisionId: 결정id, id: `act:${가.token}`, kind: 'reels-dm', fingerprint: 'plan-1', decision: 'approve' }] : [], orphanedDecisions: [] };
  } });
  const r = await 동기.동기화실행(동기옵션(판, { connect }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.acked, []); assert.deepEqual(r.invalidAcked, [결정id]);
  assert.equal(본문들.length, 2);
  assert.deepEqual(본문들[1].invalidAckIds, [결정id]); assert.deepEqual(본문들[1].ackIds, []);
  assert.deepEqual(동기.ack판읽기(동기.기본ack경로(판.env)).invalidAckIds, [], '전송이 확인되면 덜어 낸다');
  // 두 번째 전송이 실패하면 ack 파일에 남아 다음 동기화 첫 요청에 실린다
  const 판2 = 자리(t); const 나 = await 액션하나(판2);
  const 상태2 = JSON.parse(fs.readFileSync(판2.액션상태, 'utf8')); 상태2.items[나.token].status = 'done'; fs.writeFileSync(판2.액션상태, JSON.stringify(상태2));
  const 본문2 = []; let 번째 = 0;
  const 끊김 = async () => ({ post: async (p, body) => {
    if (p !== '/api/ops-approvals/sync') return { ok: true };
    번째++; 본문2.push(JSON.parse(JSON.stringify(body)));
    if (번째 === 2) throw new Error('응답 유실');
    return { ok: true, stored: true, counts: {}, pendingDecisions: 번째 === 1 ? [{ decisionId: 결정id, id: `act:${나.token}`, kind: 'reels-dm', fingerprint: 'plan-1', decision: 'approve' }] : [], orphanedDecisions: [] };
  } });
  await 동기.동기화실행(동기옵션(판2, { connect: 끊김 }));
  assert.deepEqual(동기.ack판읽기(동기.기본ack경로(판2.env)).invalidAckIds, [결정id]);
  await 동기.동기화실행(동기옵션(판2, { connect: 끊김 }));
  assert.deepEqual(본문2[2].invalidAckIds, [결정id]);
  assert.deepEqual(동기.ack판읽기(동기.기본ack경로(판2.env)).invalidAckIds, []);
  // 상태 파일이 통째로 사라진 회차(STATE_MISSING)는 ack도 무효도 돌려주지 않고 보류한다
  const 판3 = 자리(t); const 다 = await 액션하나(판3);
  const 본문3 = [];
  const 셋 = async () => ({ post: async (p, body) => {
    if (p !== '/api/ops-approvals/sync') return { ok: true };
    본문3.push(JSON.parse(JSON.stringify(body)));
    if (본문3.length === 1) fs.rmSync(판3.액션상태);   // 응답을 돌려주기 직전에 상태 파일이 사라진다
    return { ok: true, stored: true, counts: {}, pendingDecisions: [{ decisionId: 결정id, id: `act:${다.token}`, kind: 'reels-dm', fingerprint: 'plan-1', decision: 'approve' }], orphanedDecisions: [] };
  } });
  const r3 = await 동기.동기화실행(동기옵션(판3, { connect: 셋 }));
  assert.deepEqual(r3.acked, []); assert.deepEqual(r3.invalidAcked, []); assert.equal(r3.deferred.length, 1);
  assert.equal(본문3.length, 1, '돌려줄 것이 없으니 두 번째 동기화도 없다');
  assert.equal(fs.existsSync(판3.액션상태), false, '빈 상태 파일을 새로 만들지 않는다');
});

test('57. [PC R3 · 설계 검토 1 · R4 GA2] 서버가 알려 준 고아 결정 — 토큰이 단순히 사라졌으면 보존하고, 로컬에서 끝난 항목만 invalidAckIds로 정리하며, 다시 나타난 줄은 다시 결정할 수 있다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t); const 선 = 이음(s);
  const 가 = await 액션하나(판);
  await 액션.보내기({ kind: 'server-patch', refId: 'keep/1', fingerprint: 'k1', text: '남는 줄', env: 판.env });
  await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  const 줄 = s.service.workspace(s.admin).items.find((x) => x.id === `act:${가.token}`);
  const { decision } = s.service.decide(s.admin, { id: 줄.id, fingerprint: 줄.fingerprint, decision: 'approve' });
  // 결정을 받아 가기 전에 로컬에서 그 카드가 사라졌다(파일은 정상) — 일시 누락일 수 있어 무효로 확정하지 않고 보존한다
  const 원래 = fs.readFileSync(판.액션상태, 'utf8');
  const 상태 = JSON.parse(원래); delete 상태.items[가.token]; fs.writeFileSync(판.액션상태, JSON.stringify(상태));
  assert.equal(동기.고아무효인가({ id: `act:${가.token}`, fingerprint: 줄.fingerprint }, { env: 판.env }), false);
  const 보존 = await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  assert.equal(보존.ok, true, JSON.stringify(보존));
  assert.deepEqual(보존.invalidAcked, []);
  assert.equal(s.store.get('opsApprovalDecisions', `act:${가.token}`)?.decisionId, decision.decisionId, '단순 부재는 서버 결정을 지운다고 돌려주지 않는다');
  // 로컬에 항목이 실제로 있고 끝났다(명시적 종결) — 그때만 invalidAckIds로 정리한다
  const 끝남 = JSON.parse(원래); 끝남.items[가.token].status = 'done'; fs.writeFileSync(판.액션상태, JSON.stringify(끝남));
  assert.equal(동기.고아무효인가({ id: `act:${가.token}`, fingerprint: 줄.fingerprint }, { env: 판.env }), true);
  const r = await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  assert.equal(r.ok, true, JSON.stringify(r));
  // 끝난 줄은 판에 done으로 올라가 서버가 판 저장 때 정리한다(판 밖에 남은 경우는 아래 59-2에서 invalidAckIds로 정리됨을 본다)
  assert.deepEqual(r.acked, []);
  assert.equal(s.store.all('opsApprovalDecisions').length, 0, '서버 대기에서 정리됐다');
  assert.equal((s.store.get('opsApprovalMeta', 'meta')?.acked || []).some((e) => e.decisionId === decision.decisionId), false, '「PC가 받음」으로 남기지 않는다');
  // 같은 줄이 돌아오면 다시 결정할 수 있다
  fs.writeFileSync(판.액션상태, 원래);
  await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  const 돌아옴 = s.service.workspace(s.admin).items.find((x) => x.id === `act:${가.token}`);
  assert.equal(돌아옴.pcReceived, false);
  assert.equal(s.service.decide(s.admin, { id: 돌아옴.id, fingerprint: 돌아옴.fingerprint, decision: 'reject' }).ok, true);
  // 상태 파일이 없거나 깨졌으면 고아 결정을 확정하지 않는다(보류)
  const 판2 = 자리(t);
  assert.equal(동기.고아무효인가({ id: 'act:abcdefabcd', fingerprint: 'f' }, { env: 판2.env }), false);
  fs.mkdirSync(path.dirname(판2.액션상태), { recursive: true }); fs.writeFileSync(판2.액션상태, '{깨짐');
  assert.equal(동기.고아무효인가({ id: 'act:abcdefabcd', fingerprint: 'f' }, { env: 판2.env }), false);
  // 정상 파일에서 아직 pending이고 지문이 같으면 무효가 아니다
  assert.equal(동기.고아무효인가({ id: `act:${가.token}`, fingerprint: 돌아옴.fingerprint }, { env: 판.env }), false);
  assert.equal(동기.고아무효인가({ id: `act:${가.token}`, fingerprint: '다른지문' }, { env: 판.env }), true);
});

test('58. [PC R3 GA10] 게시 확정용 원격장부읽기는 이번 호출 전용 임시 참조로만 읽고, fetch가 실패하면 로컬 추적 판으로 넘어가지 않는다', (t) => {
  const 곳 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ws-remote-'));
  t.after(() => fs.rmSync(곳, { recursive: true, force: true }));
  fs.mkdirSync(path.join(곳, '.git'));
  const 장부 = path.join(곳, 'docs', '_ops', '고르심기록.jsonl');
  const 부름 = [];
  const 가짜 = (결과들) => (cmd, args, o) => { 부름.push(args.slice(2)); assert.equal(o.env.GIT_TERMINAL_PROMPT, '0'); const f = 결과들[args[2]]; return typeof f === 'function' ? f(args) : f || { status: 0, stdout: '' }; };
  // fetch 실패 → null, show는 부르지 않는다(로컬 refs/remotes/origin/master로 넘어가지 않는다), 임시 참조는 지운다
  assert.equal(승인.원격장부읽기(장부, 곳, { 시간ms: 5000, 폴백안함: true, spawn: 가짜({ fetch: { status: 128, stdout: '' } }) }), null);
  assert.deepEqual(부름.map((x) => x[0]), ['fetch', 'update-ref']);
  const 참조 = 부름[0].at(-1).split(':')[1];
  assert.match(참조, /^refs\/synk\/preview-check-\d+-[0-9a-f]{8}$/);
  assert.ok(부름[0].includes('--refmap=') && 부름[0].includes('--no-tags'));
  assert.deepEqual(부름[1], ['update-ref', '-d', 참조]);
  // 성공 → 그 참조의 SHA로 읽는다
  부름.length = 0;
  const sha = 'a'.repeat(40);
  const 글 = 승인.원격장부읽기(장부, 곳, { 시간ms: 5000, 폴백안함: true, spawn: 가짜({ 'rev-parse': { status: 0, stdout: `${sha}\n` }, show: (a) => ({ status: 0, stdout: a.at(-1) === `${sha}:docs/_ops/고르심기록.jsonl` ? '원격 글' : '' }) }) });
  assert.equal(글, '원격 글');
  assert.deepEqual(부름.map((x) => x[0]), ['fetch', 'rev-parse', 'show', 'update-ref']);
  assert.notEqual(부름[0].at(-1).split(':')[1], 참조, '호출마다 다른 임시 참조');
  // 게시확정은 실제 git fetch가 실패하면(이 폴더는 저장소가 아니다) 아무것도 닫지 않는다
  const o = 운영흉내(t);
  const it = o.넣기('rp1', 'abcdefabcd');
  const s = JSON.parse(fs.readFileSync(o.상태, 'utf8'));
  Object.assign(s.items[it.token], { status: 'approved', decidedSource: 'workspace', remotePublished: false, decisionId: 'd-ga10', decidedAt: new Date().toISOString() });
  fs.writeFileSync(o.상태, JSON.stringify(s));
  fs.mkdirSync(path.join(o.저장소, '.git'), { recursive: true });
  const 확정 = 승인.워크스페이스게시확정({ env: o.env, 저장소: o.저장소, 시간ms: 3000 });
  assert.deepEqual(확정.승격, []); assert.match(확정.이유, /새로 받지 못했다/);
  assert.equal(o.항목(it.token).remotePublished, false); assert.equal(o.항목(it.token).status, 'approved');
});

test('59. [PC R3 GA6] 원격 확인만 남은 워크스페이스 시안 결정은 밀린 게시가 없어도 받기 · 동기화가 다시 확인해 done으로 올린다', async (t) => {
  // (1) 동기화실행 — 비격리(운영 기본 시안 state)에서 남은 항목이 있으면 판을 짓기 직전에 게시확정을 부른다
  const o = 운영흉내(t); const s = await 서버(t); const 선 = 이음(s);
  const it = o.넣기('rp2', 'abcdefabce');
  const 상태 = JSON.parse(fs.readFileSync(o.상태, 'utf8'));
  Object.assign(상태.items[it.token], { status: 'approved', decidedSource: 'workspace', remotePublished: false, decisionId: 'd-ga6', decidedAt: new Date().toISOString(), 판정: '승인', 고름: ['A'] });
  fs.writeFileSync(o.상태, JSON.stringify(상태));
  const 원격글 = `${JSON.stringify({ 때: new Date().toISOString(), 묶음: 'rp2', 종류: '고르심', 고름: ['A'], 말씀: '워크스페이스: 좋아', 출처id: 'ws:d-ga6' })}\n`;
  const 부름 = [];
  const 게시확정 = (opts) => { 부름.push(opts); return 승인.워크스페이스게시확정({ ...opts, 원격장부글: 원격글 }); };
  const r = await 동기.동기화실행({ env: o.env, dryRun: false, connect: 선.connect, 전환점검포함: false, 게시확정 });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(부름.length, 1); assert.ok(부름[0].시간ms >= 300 && 부름[0].시간ms <= 3000);
  assert.equal(o.항목(it.token).status, 'closed'); assert.equal(o.항목(it.token).remotePublished, true);
  assert.equal(s.service.workspace(s.admin).items.find((x) => x.id === `pv:${it.token}`).status, 'done');
  // 남은 항목이 없으면 부르지 않는다. 격리(별도 시안 state) 판도 부르지 않는다
  await 동기.동기화실행({ env: o.env, dryRun: false, connect: 선.connect, 전환점검포함: false, 게시확정 });
  assert.equal(부름.length, 1);
  const 판 = 자리(t);
  await 동기.동기화실행({ ...동기옵션(판, { connect: 이음(await 서버(t)).connect }), 게시확정 });
  assert.equal(부름.length, 1);
  // (2) 받기 — 새 결정 · 밀린 게시가 없어도 원격 확인만 남은 항목을 확정한다
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ws-ga6-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5 }));
  const 토큰 = `123456789:${'A'.repeat(32)}`;
  const 시험설정 = path.join(폴더, 'test-telegram.env');
  fs.writeFileSync(시험설정, `TELEGRAM_BOT_TOKEN=${토큰}\nTELEGRAM_ALLOWED_USERS=9990001\n`);
  const 받기상태 = path.join(폴더, 'pa', 'state.json'); const 받기장부 = path.join(폴더, '고르심.jsonl');
  fs.mkdirSync(path.dirname(받기상태), { recursive: true }); fs.writeFileSync(받기장부, '');
  fs.writeFileSync(받기상태, JSON.stringify({ items: { abcdefabcf: { token: 'abcdefabcf', seq: 1, 묶음: 'rp3', 후보: ['A'], channel: 'workspace', status: 'approved', decidedSource: 'workspace',
    remotePublished: false, decisionId: 'd-ga6b', decidedAt: new Date().toISOString(), sentAt: new Date().toISOString() } } }));
  const env = { SYNK_TELEGRAM_BOT_TOKEN: 토큰, SYNK_TELEGRAM_ALLOWED_USERS: '9990001', SYNK_TELEGRAM_ENV: 시험설정, SYNK_PREVIEW_APPROVAL_STATE: 받기상태, LOCALAPPDATA: path.join(폴더, 'local') };
  const 받기원격 = `${JSON.stringify({ 때: new Date().toISOString(), 묶음: 'rp3', 종류: '고르심', 고름: ['A'], 말씀: '워크스페이스: 좋아', 출처id: 'ws:d-ga6b' })}\n`;
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, result: [] }) });
  const 받음 = await 승인.받기({ 장부: 받기장부, env, _기본장부: 받기장부, _기본상태: 받기상태, _원격장부읽기: () => 받기원격, fetchImpl });
  assert.equal(받음.ok, true, JSON.stringify(받음));
  assert.deepEqual(받음.워크스페이스확정?.승격, ['abcdefabcf'], JSON.stringify(받음));
  const 끝 = JSON.parse(fs.readFileSync(받기상태, 'utf8')).items.abcdefabcf;
  assert.equal(끝.status, 'closed'); assert.equal(끝.remotePublished, true);
});

test('60. [PC R3 GA1 · GA8 · 설계 검토 4] 마스킹 불변식 — 아이디 · 비밀번호 붙은 주소는 대괄호 · 조사 사이에서도 통째로 가리고, 마침표 뒤 북미 번호도 가린다', () => {
  const 줄 = [
    '[https://reviewer:synthetic-value@192.0.2.1]에서 확인하세요',
    '[https://user:pa]ss@192.0.2.1]',
    '프로필 https://tiktok.com/@synkbrief 참고',
    '연락처 2025550146.',
    '번호 2025550146.2025550147 끝',
    '쿼리 https://example.test/a?key[]=val&x=1 끝',
    '보존 2026-12-07 1765000000 1765000000000 1.2.3 a1b2c3d4e5',
  ].join('\n');
  const 글 = 동기.마스킹글(줄);
  for (const 비밀 of ['reviewer', 'synthetic-value', 'pa]ss', 'user:', '192.0.2.1', '2025550146', '2025550147', 'val', 'key[]']) assert.ok(!글.includes(비밀), `${비밀}가 남았다: ${글}`);
  assert.ok(글.includes('[[가림]]에서 확인하세요'), 글);
  assert.ok(글.includes('https://tiktok.com/@synkbrief'), 글);
  assert.ok(글.includes('연락처 [가림].'), 글);
  assert.ok(글.includes('번호 [가림].[가림] 끝'), 글);
  assert.ok(글.includes('쿼리 https://example.test/a 끝'), 글);
  for (const x of ['2026-12-07', '1765000000 ', '1765000000000', '1.2.3', 'a1b2c3d4e5']) assert.ok(글.includes(x), `${x}가 사라졌다: ${글}`);
  // URL로 풀리지 않는 인증정보 주소도 가린다
  assert.equal(동기.마스킹글('https://user:p@ss@host/x'), '[가림]');
  assert.equal(동기.마스킹글('https://u:p@[::1/'), '[가림]');
});

test('61. [PC R3 GA3] 운영 사본에서 받은 릴스 결정의 기동 대기는 공용 작업본에서 --실행 --트리거를 돌려도 운영 사본 실행기를 --저장소 없이 띄운다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t); const 선 = 이음(s);
  const 운영 = path.join(판.폴더, '운영사본');
  fs.mkdirSync(path.join(운영, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(운영, 'tools', '릴스DM자동연결.js'), '');
  const 등록 = () => [운영];
  await 액션하나(판);
  await 동기.동기화실행(동기옵션(판, { connect: 선.connect, repoRoot: 운영, _운영저장소들: 등록 }));
  const 줄 = s.service.workspace(s.admin).items[0];
  s.service.decide(s.admin, { id: 줄.id, fingerprint: 줄.fingerprint, decision: 'approve' });
  // 운영 사본 회차는 트리거 없이 결정만 반영했다 — 기동 대기에 실행뿌리(운영 사본)가 함께 남는다
  await 동기.동기화실행(동기옵션(판, { connect: 선.connect, repoRoot: 운영, _운영저장소들: 등록 }));
  const ack = 동기.기본ack경로(판.env);
  assert.deepEqual(동기.ack판읽기(ack).pendingTriggers, [{ kind: 'reels-dm', 저장소: 운영, 실행뿌리: path.resolve(운영) }]);
  // 공용 작업본(이 저장소)에서 트리거
  const 띄움 = [];
  const r = await 동기.동기화실행(동기옵션(판, { connect: 선.connect, 트리거: true, _운영저장소들: 등록,
    spawnImpl: (실행, 인자, 옵션) => { 띄움.push({ 실행, 인자, cwd: 옵션.cwd, shell: 옵션.shell }); return { on() {}, unref() {} }; } }));
  assert.equal(r.triggered.length, 1, JSON.stringify(r)); assert.equal(r.triggered[0].ok, true);
  assert.equal(띄움[0].실행, process.execPath); assert.equal(띄움[0].shell, false);
  assert.equal(띄움[0].인자[0], path.join(path.resolve(운영), 'tools', '릴스DM자동연결.js'));
  assert.deepEqual(띄움[0].인자.slice(1), ['--실행'], '--저장소 없이(공용 미디어 보조 경로 유지)');
  assert.equal(띄움[0].cwd, path.resolve(운영));
  assert.deepEqual(동기.ack판읽기(ack).pendingTriggers, []);
  // 등록되지 않은 실행뿌리는 띄우지 않고 기동 대기에 남긴다
  const 남김 = await 동기.트랙기동([{ kind: 'reels-dm', 실행뿌리: 운영 }], { repoRoot: 뿌리, env: 판.env, _운영저장소들: () => [], spawnImpl: () => { throw new Error('띄우면 안 된다'); } });
  assert.equal(남김[0].ok, false); assert.match(남김[0].error, /허용되지 않은 실행 저장소/);
});

test('62. [PC R3 GA5 · 설계 검토 3] 실행기 자식이 비동기 error(EACCES)를 내면 기동 실패로 보고 기동 대기에서 지우지 않는다, spawn이 먼저 오면 지운다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t); const 선 = 이음(s);
  await 액션하나(판);
  await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  const 줄 = s.service.workspace(s.admin).items[0];
  s.service.decide(s.admin, { id: 줄.id, fingerprint: 줄.fingerprint, decision: 'approve' });
  const { EventEmitter } = require('node:events');
  const 자식만들기 = (이벤트) => () => {
    const 자식 = new EventEmitter(); 자식.unref = () => {};
    setImmediate(() => { if (이벤트 === 'error') 자식.emit('error', Object.assign(new Error('spawn EACCES'), { code: 'EACCES' })); else 자식.emit('spawn'); });
    return 자식;
  };
  const r = await 동기.동기화실행(동기옵션(판, { connect: 선.connect, 트리거: true, spawnImpl: 자식만들기('error') }));
  assert.equal(r.triggered.length, 1); assert.equal(r.triggered[0].ok, false); assert.match(r.triggered[0].error, /EACCES/);
  const ack = 동기.기본ack경로(판.env);
  assert.equal(동기.ack판읽기(ack).pendingTriggers.length, 1, '기동 대기에 남는다');
  const 다음 = await 동기.동기화실행(동기옵션(판, { connect: 선.connect, 트리거: true, spawnImpl: 자식만들기('spawn') }));
  assert.equal(다음.triggered[0].ok, true);
  assert.deepEqual(동기.ack판읽기(ack).pendingTriggers, []);
  // EventEmitter가 아닌 단순 가짜는 예전처럼 곧바로 성공
  assert.deepEqual(await 동기.기동판정({ on() {}, unref() {} }), { ok: true });
});

test('63. [PC R3 GA4] 영업 CLI와 팔로업 동기화는 같은 격리 판정 — 임시 폴더 SYNK_SALES_DIR은 0회, 임시 폴더 · 저장소 밖 운영 보관함은 정상 허용', async (t) => {
  const cli = await import(pathToFileURL(path.join(뿌리, 'tools', '영업자동화', 'cli.mjs')).href);
  const 팔로업 = await import(pathToFileURL(path.join(뿌리, 'tools', '영업자동화', 'lib', '팔로업.mjs')).href);
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ws-sales3-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  // (1) os.tmpdir() 안의 SYNK_SALES_DIR — 팔로업도 시험 자리로 본다, CLI는 동기화 0회
  let 부름 = 0;
  const 동기스파이 = async () => { 부름++; return { ok: true, skipped: true }; };
  await cli.main(['동기화', '--실행'], { 출력: () => {}, env: { SYNK_SALES_DIR: 폴더 }, 워크스페이스동기화: 동기스파이 }).catch(() => null);
  assert.equal(부름, 0);
  assert.equal(cli.영업격리보관함인가(폴더), true);
  assert.equal(팔로업.시험자리인가(폴더, {}), true);
  // (2) 임시 폴더 · 저장소 밖의 합성 운영 보관함(임시뿌리를 바꿔 넣어 흉내) — 운영으로 보고 동기화를 허용한다
  const 가짜임시 = path.join(폴더, 'tmp'); fs.mkdirSync(가짜임시);
  const 외부 = path.join(폴더, '외부운영보관함'); fs.mkdirSync(외부);
  assert.equal(cli.영업격리보관함인가(외부, { 임시뿌리: 가짜임시 }), false);
  assert.equal(cli.워크스페이스동기허용({ 실행: true, env: { SYNK_SALES_DIR: 외부 }, 임시뿌리: 가짜임시 }), true);
  await cli.main(['동기화', '--실행'], { 출력: () => {}, env: { SYNK_SALES_DIR: 외부 }, 워크스페이스동기화: 동기스파이, 임시뿌리: 가짜임시 }).catch(() => null);
  assert.equal(부름, 1, '운영 보관함 회차는 앞쪽 동기화를 부른다');
  // 저장소 안 보관함은 팔로업의 보관폴더확인이 거절하는 자리라 격리다. 대소문자만 다른 임시 폴더 경로도 Windows에서는 같은 자리다
  assert.equal(cli.영업격리보관함인가(path.join(뿌리, 'docs', '영업')), true);
  if (process.platform === 'win32') assert.equal(cli.영업격리보관함인가(폴더.toUpperCase()), true);
});

// ── 4차 재검수(R4) 반영 ────────────────────────────────────────────────────────

test('64. [PC R4 GA1] 마스킹 — 쿼리 · 조각 안의 한글이나 「[」 없이 온 「]」 뒤 글을 주소 밖 조사로 떼지 않는다, 「[주소]에서」만 꼬리를 남긴다', () => {
  assert.equal(동기.마스킹글('https://u:p@example.test/a?token=합성비밀값'), '[가림]');
  assert.equal(동기.마스킹글('https://example.test/a?key=abc]합성비밀값'), 'https://example.test/a');
  assert.equal(동기.마스킹글('[https://reviewer:synthetic-value@192.0.2.1]에서 확인하세요'), '[[가림]]에서 확인하세요');
  assert.equal(동기.마스킹글('https://u:p@example.test/a에서'), '[가림]');
  assert.equal(동기.마스킹글('https://example.test/a#조각합성비밀값.'), 'https://example.test/a.');
  assert.equal(동기.마스킹글('https://u:p@example.test/a]합성비밀값'), '[가림]');
  // 쿼리 · 조각 · 인증정보가 없는 평범한 주소는 그대로, 끝 문장부호와 괄호 밖 글은 남긴다
  assert.equal(동기.마스킹글('https://example.com/reel/abc/에서'), 'https://example.com/reel/abc/에서');
  assert.equal(동기.마스킹글('(https://example.test/c?x=1).'), '(https://example.test/c).');
  assert.equal(동기.마스킹글('[https://example.test/a?k=v]에서 봐요'), '[https://example.test/a]에서 봐요');
  for (const x of ['https://u:p@example.test/a?token=합성비밀값', 'https://example.test/a?key=abc]합성비밀값', 'https://u:p@example.test/a]합성비밀값']) {
    assert.equal(동기.마스킹글(x).includes('합성비밀값'), false, x);
  }
});

/** 그 파일의 다음 readFileSync 한 번만 ENOENT로 실패시킨다(stat · exists로는 파일이 계속 보인다) */
function 한번없음(t, 파일) {
  const 원래 = fs.readFileSync; let 남음 = 1; const 대상 = path.resolve(파일);
  fs.readFileSync = function (p, ...a) {
    if (남음 > 0 && typeof p === 'string' && path.resolve(p) === 대상) { 남음--; throw Object.assign(new Error(`ENOENT: ${p}`), { code: 'ENOENT' }); }
    return 원래.call(this, p, ...a);
  };
  const 풀기 = () => { fs.readFileSync = 원래; };
  t.after(풀기);
  return { 풀기, 남음: () => 남음 };
}
/** 첫 응답에 결정 · 고아 결정을 싣고, 응답 직전에 끼어들기를 부르는 가짜 서버 */
function 가짜서버(첫응답, 끼어들기 = () => {}) {
  const 본문들 = [];
  const connect = async () => ({ post: async (p, body) => {
    if (p !== '/api/ops-approvals/sync') return { ok: true };
    본문들.push(JSON.parse(JSON.stringify(body)));
    const 처음 = 본문들.length === 1;
    if (처음) 끼어들기();
    return { ok: true, stored: true, reason: '', revision: 본문들.length, counts: {},
      pendingDecisions: 처음 ? (첫응답.pendingDecisions || []) : [], orphanedDecisions: 처음 ? (첫응답.orphanedDecisions || []) : [] };
  } });
  return { connect, 본문들 };
}

test('65. [PC R4 GA7 · GA2 · 회사 R4 GA1] 단일 읽기 — readFileSync가 한 번 ENOENT면 stat에 파일이 보여도 STATE_MISSING으로 보류, 고아 결정은 단순 부재면 보존하고 로컬에서 끝난 항목만 무효로 돌려준다', async (t) => {
  // (1) 외부결정적용 — 액션 · 시안 모두 한 번의 ENOENT를 NOT_FOUND로 확정하지 않는다
  const 판 = 자리(t);
  const 가 = await 액션하나(판);
  const 결정 = { token: 가.token, decision: 'approve', fingerprint: 'plan-1', decisionId: '65656565-6565-4565-8565-656565656565' };
  let 막음 = 한번없음(t, 판.액션상태);
  assert.ok(fs.statSync(판.액션상태).size > 0, 'stat으로는 파일이 있다');
  assert.deepEqual(액션.외부결정적용(결정, { env: 판.env }), { ok: false, skipped: true, reason: 'STATE_MISSING' });
  막음.풀기();
  assert.equal(액션항목(판, 가.token).status, 'pending', '아무것도 바꾸지 않았다');
  const 시 = await 시안하나(판);
  막음 = 한번없음(t, 판.시안상태);
  assert.deepEqual(await 승인.외부결정적용({ token: 시.token, decision: 'choose', choiceIndex: 0, decisionId: '65656565-6565-4565-8565-656565656566' }, { env: 판.env, 장부: 판.장부 }),
    { ok: false, skipped: true, reason: 'STATE_MISSING' });
  막음.풀기();
  // 직접 읽기 도우미도 같은 판정이다
  assert.deepEqual(액션.상태엄격읽기(path.join(판.폴더, '없는.json')), { ok: false, reason: 'STATE_MISSING' });
  assert.equal(액션.상태엄격읽기(판.액션상태).ok, true);
  fs.writeFileSync(path.join(판.폴더, '빈.json'), '');
  assert.equal(액션.상태엄격읽기(path.join(판.폴더, '빈.json')).reason, 'READ_ERROR');
  assert.equal(승인.상태엄격읽기(path.join(판.폴더, '빈.json')).reason, 'READ_ERROR');
  assert.equal(승인.상태엄격읽기(path.join(판.폴더, '없는.json')).reason, 'STATE_MISSING');
  // 동기화 흐름 — 결정을 받은 순간 한 번 ENOENT면 ack도 invalidAckIds도 보내지 않고 보류한다
  const 판1 = 자리(t); const 나 = await 액션하나(판1);
  const 결정id = '65656565-6565-4565-8565-656565656567';
  const 서1 = 가짜서버({ pendingDecisions: [{ decisionId: 결정id, id: `act:${나.token}`, kind: 'reels-dm', fingerprint: 'plan-1', decision: 'approve' }] }, () => 한번없음(t, 판1.액션상태));
  const r1 = await 동기.동기화실행(동기옵션(판1, { connect: 서1.connect }));
  assert.equal(r1.ok, true, JSON.stringify(r1));
  assert.deepEqual(r1.acked, []); assert.deepEqual(r1.invalidAcked, []); assert.equal(r1.deferred.length, 1);
  assert.equal(서1.본문들.length, 1, '돌려줄 것이 없어 두 번째 요청도 없다');
  assert.deepEqual(동기.ack판읽기(동기.기본ack경로(판1.env)).invalidAckIds, []);
  // (2) 고아 결정 — 읽기 ENOENT · 단순 부재는 보존, 실제로 있는 항목이 끝났을 때만 무효
  const 고아 = (판x, token, id) => ({ orphanedDecisions: [{ decisionId: id, id: `act:${token}`, kind: 'reels-dm', fingerprint: 'plan-1', decidedAt: new Date().toISOString() }] });
  const 판2 = 자리(t); const 둘 = await 액션하나(판2);
  const 고아id = '65656565-6565-4565-8565-656565656568';
  const 서2 = 가짜서버(고아(판2, 둘.token, 고아id), () => 한번없음(t, 판2.액션상태));
  const r2 = await 동기.동기화실행(동기옵션(판2, { connect: 서2.connect }));
  assert.deepEqual(r2.invalidAcked, [], '읽기 ENOENT는 보류'); assert.equal(서2.본문들.length, 1);
  const 상태 = JSON.parse(fs.readFileSync(판2.액션상태, 'utf8'));
  const 지운 = JSON.parse(JSON.stringify(상태)); delete 지운.items[둘.token]; fs.writeFileSync(판2.액션상태, JSON.stringify(지운));
  const 서3 = 가짜서버(고아(판2, 둘.token, 고아id));
  const r3 = await 동기.동기화실행(동기옵션(판2, { connect: 서3.connect }));
  assert.deepEqual(r3.invalidAcked, [], '단순 부재(일시 누락)는 보존'); assert.equal(서3.본문들.length, 1);
  assert.deepEqual(동기.ack판읽기(동기.기본ack경로(판2.env)).invalidAckIds, []);
  const 끝남 = JSON.parse(JSON.stringify(상태)); 끝남.items[둘.token].status = 'done'; fs.writeFileSync(판2.액션상태, JSON.stringify(끝남));
  const 서4 = 가짜서버(고아(판2, 둘.token, 고아id));
  const r4 = await 동기.동기화실행(동기옵션(판2, { connect: 서4.connect }));
  assert.deepEqual(r4.invalidAcked, [고아id], '로컬에서 실제로 끝난 항목만 무효로 정리한다');
  assert.deepEqual(서4.본문들[1].invalidAckIds, [고아id]);
  // 지문이 바뀐 항목도 명시적 무효다
  const 바뀜 = JSON.parse(JSON.stringify(상태)); 바뀜.items[둘.token].fingerprint = 'plan-2'; fs.writeFileSync(판2.액션상태, JSON.stringify(바뀜));
  assert.equal(동기.고아무효인가({ id: `act:${둘.token}`, fingerprint: 'plan-1' }, { env: 판2.env }), true);
});

test('66. [PC R4 GA3 · GA9] 로컬 장부의 ws: 반려가 아직 원격에 없으면 원격의 PC 승인 B로 먼저 닫지 않는다, pendingPush · 남은장부도 보류, 원격에 오른 뒤에만 정본 최종 판정으로 확정', async (t) => {
  const PC승인 = (묶음) => `${JSON.stringify({ 때: new Date(Date.now() + 1000).toISOString(), 묶음, 종류: '고르심', 고름: ['B'], 말씀: 'PC에서 B' })}\n`;
  const o = 운영흉내(t);
  const it = o.넣기('g3', '6a6b6c6d6e', ['A', 'B']);
  const 앞장부 = fs.readFileSync(o.장부, 'utf8');
  const 옵션 = { env: o.env, 저장소: o.저장소, _정본저장소인가: () => true, _게시: { 종류: '운영', 남은장부적기: () => {} } };
  const r = await 승인.외부결정적용({ token: it.token, decision: 'reject', feedback: '다시', decisionId: 'd-g3' }, 옵션);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(fs.readFileSync(o.장부, 'utf8').includes('ws:d-g3'), '로컬 장부에는 내 반려 행이 있다');
  // 원격 정본에는 PC 승인 B만 — 내 행은 아직 안 올라갔다
  const 원격앞 = 앞장부 + PC승인('g3');
  const 보류 = 승인.워크스페이스게시확정({ env: o.env, 저장소: o.저장소, 원격장부글: 원격앞 });
  assert.deepEqual(보류.승격, []);
  assert.equal(o.항목(it.token).status, 'rejected'); assert.equal(o.항목(it.token).remotePublished, false);
  assert.equal(동기.시안항목(o.항목(it.token)).status, 'executing_reject', 'done으로 조기 마감하지 않는다');
  // 동기화 사전 확인 경로도 같다
  const s = await 서버(t); const 선 = 이음(s);
  const 부름 = [];
  const 게시확정 = (opts) => { 부름.push(opts); return 승인.워크스페이스게시확정({ ...opts, 저장소: o.저장소, 원격장부글: 원격앞 }); };
  const 동 = await 동기.동기화실행({ env: o.env, dryRun: false, connect: 선.connect, 전환점검포함: false, 게시확정 });
  assert.equal(동.ok, true, JSON.stringify(동)); assert.equal(부름.length, 1);
  assert.equal(동기.시안항목(o.항목(it.token)).status, 'executing_reject');
  assert.equal(s.service.workspace(s.admin).items.find((x) => x.id === `pv:${it.token}`).status, 'executing_reject');
  // pendingPush가 남아 있으면 원격에 내 행이 보여도 아무것도 닫지 않는다
  const 원격뒤 = fs.readFileSync(o.장부, 'utf8') + PC승인('g3');
  const 상태 = JSON.parse(fs.readFileSync(o.상태, 'utf8')); 상태.pendingPush = true; fs.writeFileSync(o.상태, JSON.stringify(상태));
  assert.deepEqual(승인.워크스페이스게시확정({ env: o.env, 저장소: o.저장소, 원격장부글: 원격뒤 }), { ok: true, skipped: true, reason: 'PENDING_PUSH', 승격: [], 남음: 1 });
  상태.pendingPush = false; fs.writeFileSync(o.상태, JSON.stringify(상태));
  // 운영 사본의 남은장부에 고르심 장부가 남아 있어도 보류한다(주입 · 실제 상태 폴더 둘 다)
  assert.equal(승인.워크스페이스게시확정({ env: o.env, 저장소: o.저장소, 원격장부글: 원격뒤, _남은장부읽기: () => ({ 'docs/_ops/고르심기록.jsonl': { 시각: new Date().toISOString() } }) }).reason, 'PENDING_PUSH');
  const 상태폴더 = path.join(o.폴더, 'ops');
  fs.mkdirSync(상태폴더, { recursive: true });
  fs.writeFileSync(path.join(상태폴더, '남은장부.json'), JSON.stringify({ paths: { 'docs/_ops/고르심기록.jsonl': { 시각: new Date().toISOString(), 표: 'x' } } }));
  assert.equal(승인.워크스페이스게시확정({ env: o.env, 저장소: o.저장소, 운영상태폴더: 상태폴더, 원격장부글: 원격뒤 }).reason, 'PENDING_PUSH');
  assert.equal(o.항목(it.token).remotePublished, false);
  // 남은장부가 비고 원격에 ws:d-g3가 오른 뒤에만 정본 최종 판정(PC 승인 B)으로 확정한다
  fs.writeFileSync(path.join(상태폴더, '남은장부.json'), JSON.stringify({ paths: {} }));
  const 확정 = 승인.워크스페이스게시확정({ env: o.env, 저장소: o.저장소, 운영상태폴더: 상태폴더, 원격장부글: 원격뒤 });
  assert.deepEqual(확정.승격, [it.token]);
  const 닫힘 = o.항목(it.token);
  assert.equal(닫힘.status, 'closed'); assert.equal(닫힘.판정, '승인'); assert.deepEqual(닫힘.고름, ['B']);
  assert.equal(동기.시안항목(닫힘).status, 'done');
  // 로컬 장부에 내 행이 없는(지연 응답 등) 항목은 예전처럼 원격의 다른 결정으로 닫을 수 있다
  const 둘 = o.넣기('g4', '7a7b7c7d7e', ['A', 'B']);
  const s2 = JSON.parse(fs.readFileSync(o.상태, 'utf8'));
  Object.assign(s2.items[둘.token], { status: 'rejected', decidedSource: 'workspace', remotePublished: false, decisionId: 'd-g4', decidedAt: new Date().toISOString() });
  fs.writeFileSync(o.상태, JSON.stringify(s2));
  assert.deepEqual(승인.워크스페이스게시확정({ env: o.env, 저장소: o.저장소, 원격장부글: fs.readFileSync(o.장부, 'utf8') + PC승인('g4') }).승격, [둘.token]);
});

test('67. [PC R4 GA4] 영업 CLI — SYNK_SALES_DIR 임시 폴더는 차단, 외부 운영 보관함은 허용, 그 위에 다른 --보관폴더를 따로 주면 차단', async (t) => {
  const cli = await import(pathToFileURL(path.join(뿌리, 'tools', '영업자동화', 'cli.mjs')).href);
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ws-sales4-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  const 가짜임시 = path.join(폴더, 'tmp'); fs.mkdirSync(가짜임시);
  const 임시보관 = path.join(가짜임시, '영업'); fs.mkdirSync(임시보관);
  const 운영 = path.join(폴더, '운영보관함'); fs.mkdirSync(운영);
  const 다른 = path.join(폴더, '다른보관함'); fs.mkdirSync(다른);
  const 주입 = { 임시뿌리: 가짜임시 };
  // ① SYNK_SALES_DIR이 임시 폴더 → 차단
  assert.equal(cli.워크스페이스동기허용({ 실행: true, env: { SYNK_SALES_DIR: 임시보관 }, ...주입 }), false);
  assert.equal(cli.워크스페이스동기허용({ 실행: true, dir: 임시보관, env: { SYNK_SALES_DIR: 임시보관 }, ...주입 }), false);
  // ② 임시 폴더 밖 외부 운영 보관함 — --보관폴더 생략 · 같은 경로면 허용
  assert.equal(cli.워크스페이스동기허용({ 실행: true, env: { SYNK_SALES_DIR: 운영 }, ...주입 }), true);
  assert.equal(cli.워크스페이스동기허용({ 실행: true, dir: 운영, env: { SYNK_SALES_DIR: 운영 }, ...주입 }), true);
  assert.equal(cli.워크스페이스동기허용({ 실행: true, dir: `${운영}${path.sep}`, env: { SYNK_SALES_DIR: 운영 }, ...주입 }), true);
  // ③ 외부 운영 보관함 위에 다른 --보관폴더 → 차단
  assert.equal(cli.워크스페이스동기허용({ 실행: true, dir: 다른, env: { SYNK_SALES_DIR: 운영 }, ...주입 }), false);
  let 부름 = 0;
  const 스파이 = async () => { 부름++; return { ok: true, skipped: true }; };
  await cli.main(['동기화', '--실행', '--보관폴더', 다른], { 출력: () => {}, env: { SYNK_SALES_DIR: 운영 }, 워크스페이스동기화: 스파이, ...주입 }).catch(() => null);
  assert.equal(부름, 0, '다른 --보관폴더 회차는 운영 승인함을 동기화하지 않는다');
  await cli.main(['동기화', '--실행'], { 출력: () => {}, env: { SYNK_SALES_DIR: 운영 }, 워크스페이스동기화: 스파이, ...주입 }).catch(() => null);
  assert.equal(부름, 1, '외부 운영 보관함 회차는 부른다');
});

test('68. [PC R4 GA6] 첨부 전용(both) 요청 — 파일 업로드가 400이든 네트워크 오류든 글 대체 sendMessage는 0회, 400이면 예약을 회수해 나중 버튼 승인도 없다', async (t) => {
  const 판 = 자리(t);
  const 파일 = path.join(판.폴더, '시안.png'); fs.writeFileSync(파일, 'png');
  const 부름 = [];
  let 업로드 = 'bad';
  const fetchImpl = async (url) => {
    const 방법 = String(url).split('/').pop();
    부름.push(방법);
    if (방법 === 'sendMessage') return new Response(JSON.stringify({ ok: true, result: { message_id: 9, chat: { id: 12345 } } }), { status: 200 });
    if (업로드 === 'net') throw new TypeError('fetch failed');
    return new Response(JSON.stringify({ ok: false, description: 'Bad Request: wrong file' }), { status: 400 });
  };
  const env = 운영기본env(판, { SYNK_OPS_APPROVAL_CHANNEL: 'both' });
  const r = await 액션.보내기({ kind: 'reels-dm', refId: 'f/1', fingerprint: 'f1', text: '확인', filePath: 파일, 대상: 'telegram:12345', env, fetchImpl });
  assert.equal(r.ok, false, JSON.stringify(r)); assert.equal(r.코드, 1);
  assert.match(r.error, /첨부 파일을 보내지 못했다 — 글 대체로 승인 가능 카드를 만들지 않는다/);
  assert.equal(부름.filter((x) => x === 'sendMessage').length, 0, '글 대체를 망에 보내지 않는다');
  assert.ok(부름.includes('sendPhoto'));
  assert.equal(Object.values(JSON.parse(fs.readFileSync(판.액션상태, 'utf8')).items).some((x) => x.refId === 'f/1'), false, '예약을 회수했다');
  // 5분 뒤 누가 그 토큰 버튼을 눌러도 받을 항목이 없다(조회 0건)
  assert.equal(액션.대기있음({ env: 판.env, 지금: Date.now() + 5 * 60000 + 1 }), false);
  // 네트워크 오류도 글 대체는 0회(사진이 갔을 수 있어 24시간 복구 창의 sending으로만 남는다)
  업로드 = 'net'; 부름.length = 0;
  const n = await 액션.보내기({ kind: 'reels-dm', refId: 'f/2', fingerprint: 'f2', text: '확인', filePath: 파일, 대상: 'telegram:12345', env, fetchImpl });
  assert.equal(n.ok, false); assert.equal(n.delivery, 'uncertain');
  assert.equal(부름.filter((x) => x === 'sendMessage').length, 0);
  // 명시 telegram 채널은 예전처럼 글 대체로 성공한다(호환)
  업로드 = 'bad'; 부름.length = 0;
  const 예전 = await 액션.보내기({ kind: 'reels-dm', refId: 'f/3', fingerprint: 'f3', text: '확인', filePath: 파일, 대상: 'telegram:12345', env: 운영기본env(판, { SYNK_OPS_APPROVAL_CHANNEL: 'telegram' }), fetchImpl });
  assert.equal(예전.ok, true, JSON.stringify(예전)); assert.ok(예전.fallback);
  assert.equal(부름.filter((x) => x === 'sendMessage').length, 1);
});

test('69. [PC R4 GA5] 기동 대기 — 실경로(링크 · Windows 대소문자)만 다른 같은 저장소의 대기 2건은 한 번 띄운 뒤 모두 지워진다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t); const 선 = 이음(s);
  const 운영 = path.join(판.폴더, 'OpsRepo');
  fs.mkdirSync(path.join(운영, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(운영, 'tools', '릴스DM자동연결.js'), '');
  let 다른표기;
  if (process.platform === 'win32') 다른표기 = 운영.toUpperCase();
  else { 다른표기 = path.join(판.폴더, 'opsrepo-link'); fs.symlinkSync(운영, 다른표기, 'dir'); }
  assert.equal(동기.기동합치기([{ kind: 'reels-dm', 저장소: 운영, 실행뿌리: 운영 }, { kind: 'reels-dm', 저장소: 다른표기, 실행뿌리: 다른표기 }]).length, 1);
  // ack 파일에 예전 회차가 남긴 두 줄을 그대로 적어 둔다
  const ack = 동기.기본ack경로(판.env);
  fs.mkdirSync(path.dirname(ack), { recursive: true });
  fs.writeFileSync(ack, JSON.stringify({ version: 1, ackIds: [], invalidAckIds: [], pendingTriggers: [
    { kind: 'reels-dm', 저장소: 운영, 실행뿌리: 운영 }, { kind: 'reels-dm', 저장소: 다른표기, 실행뿌리: 다른표기 }] }));
  const 띄움 = [];
  const r = await 동기.동기화실행(동기옵션(판, { connect: 선.connect, 트리거: true, _운영저장소들: () => [운영],
    spawnImpl: (실행, 인자) => { 띄움.push(인자); return { on() {}, unref() {} }; } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(띄움.length, 1, '한 번만 띄운다');
  assert.deepEqual(동기.ack판읽기(ack).pendingTriggers, [], '두 줄 모두 대기에서 지워졌다');
});

// ── 5차 재검수(R5) 반영 ────────────────────────────────────────────────────────

test('70. [회사 R5 GA3 · GA4] 결정을 받은 직후 상태 파일에서 항목이 한 회차 빠져 NOT_FOUND가 나도 invalidAckIds로 회신하지 않고, ACK 확인 전용 요청 뒤에도 서버 결정이 남아 항목이 돌아오면 그대로 전해진다', async (t) => {
  assert.equal(동기.영구건너뜀.includes('NOT_FOUND'), false);
  assert.deepEqual([...동기.영구건너뜀], ['NOT_PENDING', 'FINGERPRINT_MISMATCH', 'INVALID_DECISION', 'INVALID_CHOICE', 'CHOICE_REQUIRED', 'UNKNOWN_KIND']);
  const 판 = 자리(t); const s = await 서버(t);
  const 가 = await 액션하나(판);
  const 나 = await 액션하나(판, { refId: 'ep1/item2/p2', fingerprint: 'plan-2', meta: { episode: '봄 편', itemId: 'item2', keyword: '자료2' } });
  await 동기.동기화실행(동기옵션(판, { connect: 이음(s).connect }));
  const 줄 = (token) => s.service.workspace(s.admin).items.find((x) => x.id === `act:${token}`);
  s.service.decide(s.admin, { id: 줄(가.token).id, fingerprint: 줄(가.token).fingerprint, decision: 'approve' });
  const 나결정 = s.service.decide(s.admin, { id: 줄(나.token).id, fingerprint: 줄(나.token).fingerprint, decision: 'reject' }).decision;
  // 첫 응답을 받은 직후 정상 상태 파일에서 「나」 항목만 한 회차 빠진다(파일은 그대로 있고 읽기도 정상이다)
  let 빠진 = null;
  const 엿봄 = 엿보는이음(s, { 1: () => {
    const v = JSON.parse(fs.readFileSync(판.액션상태, 'utf8')); 빠진 = v.items[나.token]; delete v.items[나.token];
    fs.writeFileSync(판.액션상태, JSON.stringify(v));
  } });
  const r = await 동기.동기화실행(동기옵션(판, { connect: 엿봄.connect }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.applied.map((x) => [x.id, x.status]), [[`act:${가.token}`, 'approved']]);
  assert.deepEqual(r.invalidAcked, [], 'NOT_FOUND는 무효로 회신하지 않는다');
  assert.deepEqual(r.skippedDecisions, []);
  assert.deepEqual(r.deferred.map((x) => [x.id, x.reason]), [[`act:${나.token}`, 'NOT_FOUND']]);
  // 두 번째 요청은 ACK 확인 전용(pullDecisions:false)이고 invalidAckIds가 없다
  assert.equal(엿봄.본문들.length, 2);
  assert.equal(엿봄.본문들[1].pullDecisions, false);
  assert.equal(엿봄.본문들.some((b) => (b.invalidAckIds || []).length), false, 'invalidAckIds를 보내지 않는다');
  assert.deepEqual(동기.ack판읽기(동기.기본ack경로(판.env)).invalidAckIds, []);
  // 서버의 「나」 결정은 그대로 남아 있다(판에서 빠진 줄의 결정으로 보존)
  assert.equal(s.store.get('opsApprovalDecisions', `act:${나.token}`)?.decisionId, 나결정.decisionId);
  // 다음 동기화가 항목 없이 한 번 더 돌아도(고아 결정 알림을 받아도) 지우지 않는다
  const 또 = await 동기.동기화실행(동기옵션(판, { connect: 이음(s).connect }));
  assert.deepEqual(또.invalidAcked, []);
  assert.equal(s.store.get('opsApprovalDecisions', `act:${나.token}`)?.decisionId, 나결정.decisionId);
  // 항목이 돌아오면 기존 결정이 그대로 전해져 반영된다
  const v = JSON.parse(fs.readFileSync(판.액션상태, 'utf8')); v.items[나.token] = 빠진; fs.writeFileSync(판.액션상태, JSON.stringify(v));
  const 복원 = await 동기.동기화실행(동기옵션(판, { connect: 이음(s).connect }));
  assert.deepEqual(복원.applied.map((x) => [x.id, x.status]), [[`act:${나.token}`, 'rejected']]);
  assert.equal(액션항목(판, 나.token).decisionId, 나결정.decisionId);
  assert.equal(s.store.all('opsApprovalDecisions').length, 0);
});

test('71. [PC R5 GA1 · GA3] 마스킹 — 작은따옴표 · 대괄호가 든 인증정보 주소는 통째로 가리고, 쿼리 뒤 글은 남기지 않으며, 「[주소]에서」만 꼬리를 남긴다', () => {
  const 표 = [
    ["https://operator:review'sample@example.test/a", '[가림]'],
    ['[https://u:p@example.test/a?token=[표기]합성비밀값', '[[가림]'],
    ['https://u:p@example.test/a?token=합성비밀값', '[가림]'],
    ['https://example.test/a?key=abc]합성비밀값', 'https://example.test/a'],
    ['https://example.test/a?token=[표기]합성비밀값', 'https://example.test/a'],
    ['[https://reviewer:synthetic-value@192.0.2.1]에서 확인하세요', '[[가림]]에서 확인하세요'],
    ['https://www.tiktok.com/@synkbrief', 'https://www.tiktok.com/@synkbrief'],
    ['[https://example.test/a?key=abc]합성비밀값', '[https://example.test/a'],
    ['[https://u:p@example.test/a]합성비밀값', '[[가림]'],
    ["주소 'https://example.test/a' 참고", "주소 'https://example.test/a' 참고"],
    ["https://example.test/a'https://u:p@example.test/b", "https://example.test/a'[가림]"],
    ['(https://u:p@example.test/a).', '([가림]).'],
  ];
  for (const [넣음, 기대] of 표) assert.equal(동기.마스킹글(넣음), 기대, 넣음);
  for (const [넣음] of 표) for (const 비밀 of ['합성비밀값', 'review', 'sample', 'synthetic-value', 'operator', 'u:p']) {
    assert.equal(동기.마스킹글(넣음).includes(비밀), false, `${비밀}가 남았다: ${넣음}`);
  }
  // 화면 칸(한줄 · 여러줄)으로 지어도 같다
  const 글 = 동기.마스킹글("검토: https://operator:review'sample@example.test/a 와 [https://u:p@example.test/a?token=[표기]합성비밀값 끝");
  assert.equal(글, '검토: [가림] 와 [[가림] 끝');
});

test('72. [PC R5 GA5] 스냅샷짓기는 상태 파일을 한 번만 읽는다 — 전에 본 파일이 그 읽기에서 ENOENT면 exists로 보여도 부분 읽기이고, 동기화실행은 /sync를 0회 부른다', async (t) => {
  const 판 = 자리(t); const s = await 서버(t);
  await 액션하나(판);
  await 동기.동기화실행(동기옵션(판, { connect: 이음(s).connect }));
  assert.equal(동기.ack판읽기(동기.기본ack경로(판.env)).seenSources.actions, true);
  // (1) 한 번의 readFileSync만 ENOENT — existsSync는 계속 true다
  const 막음 = 한번없음(t, 판.액션상태);
  assert.equal(fs.existsSync(판.액션상태), true);
  const 판짓기 = 동기.스냅샷짓기({ env: 판.env, 전환점검포함: false, 본적있음: { actions: true } });
  assert.equal(막음.남음(), 0, '그 한 번의 읽기에서 ENOENT를 만났다');
  막음.풀기();
  assert.equal(판짓기.partialRead, true);
  assert.equal(판짓기.warnings[0].source, 'telegram-actions');
  // 처음 실행(본 적 없음)이면 같은 ENOENT도 빈 상태다
  const 처음막음 = 한번없음(t, 판.액션상태);
  assert.equal(동기.스냅샷짓기({ env: 판.env, 전환점검포함: false, 본적있음: {} }).partialRead, false);
  처음막음.풀기();
  // 빈 파일 · 깨진 JSON은 언제나 부분 읽기다
  const 원래 = fs.readFileSync(판.액션상태, 'utf8');
  for (const 깨짐 of ['', '{"items":']) {
    fs.writeFileSync(판.액션상태, 깨짐);
    assert.equal(동기.스냅샷짓기({ env: 판.env, 전환점검포함: false, 본적있음: {} }).partialRead, true, JSON.stringify(깨짐));
  }
  fs.writeFileSync(판.액션상태, 원래);
  // (2) 동기화실행 — 그 파일의 모든 읽기가 ENOENT여도 existsSync는 true인 동안 업로드하지 않는다
  const 본래 = fs.readFileSync; const 대상 = path.resolve(판.액션상태);
  fs.readFileSync = function (p, ...a) {
    if (typeof p === 'string' && path.resolve(p) === 대상) throw Object.assign(new Error(`ENOENT: ${p}`), { code: 'ENOENT' });
    return 본래.call(this, p, ...a);
  };
  t.after(() => { fs.readFileSync = 본래; });
  const 선 = 이음(s);
  const 막힘 = await 동기.동기화실행(동기옵션(판, { connect: 선.connect }));
  fs.readFileSync = 본래;
  assert.equal(막힘.ok, false); assert.equal(막힘.reason, 'PARTIAL_READ');
  assert.equal(선.동기수(), 0, '/sync를 부르지 않는다');
  assert.equal(s.service.workspace(s.admin).items.length, 1, '서버 판이 그대로');
});

test('73. [PC R5 GA4 · GA6] 운영 사본에서 적은 미게시 워크스페이스 반려는 저장소 인자 없이 돌린 동기화에서도 조기 마감하지 않고, 원격에 합쳐진 뒤에만 최종 판정으로 닫는다', async (t) => {
  const 운영사본 = require('../tools/운영사본.js');
  const o = 운영흉내(t);
  const 상태폴더 = path.join(o.폴더, 'ops-state');
  fs.mkdirSync(상태폴더, { recursive: true });
  const it = o.넣기('g5', '8a8b8c8d8e', ['A', 'B']);
  const 앞장부 = fs.readFileSync(o.장부, 'utf8');
  const 옵션 = { env: o.env, 저장소: o.저장소, 운영상태폴더: 상태폴더, _정본저장소인가: () => true,
    _게시: { 종류: '운영', 남은장부적기: (경로들, 결과) => 운영사본.남은장부적기(경로들, 결과, 상태폴더) } };
  const r = await 승인.외부결정적용({ token: it.token, decision: 'reject', feedback: '다시', decisionId: 'd-g5' }, 옵션);
  assert.equal(r.ok, true, JSON.stringify(r));
  const 적힘 = o.항목(it.token);
  assert.equal(적힘.remotePublished, false);
  assert.equal(path.resolve(적힘.장부경로), path.resolve(o.장부));
  assert.equal(path.resolve(적힘.게시저장소), path.resolve(o.저장소));
  assert.equal(적힘.운영상태폴더, 상태폴더);
  assert.ok(운영사본.남은장부읽기(상태폴더)['docs/_ops/고르심기록.jsonl'], '운영 상태 폴더의 남은장부에 올릴 장부가 남았다');
  // 원격 정본에는 PC 승인 B만 있다(내 반려 행은 운영 사본 장부에만 있다)
  const PC승인 = `${JSON.stringify({ 때: new Date(Date.now() - 60000).toISOString(), 묶음: 'g5', 종류: '고르심', 고름: ['B'], 말씀: 'PC에서 B' })}\n`;
  const 원격앞 = 앞장부 + PC승인;
  // 영업 CLI처럼 저장소 · 운영상태폴더 없이(공용 작업본 기준) 게시 확정을 부른다
  const s = await 서버(t); const 선 = 이음(s);
  const 부름 = [];
  const 게시확정 = (opts) => { 부름.push(opts); return 승인.워크스페이스게시확정({ ...opts, 원격장부글: 원격앞 }); };
  const 동 = await 동기.동기화실행({ env: o.env, dryRun: false, connect: 선.connect, 전환점검포함: false, 게시확정 });
  assert.equal(동.ok, true, JSON.stringify(동)); assert.equal(부름.length, 1);
  assert.equal(부름[0].저장소, undefined); assert.equal(부름[0].운영상태폴더, undefined);
  assert.equal(o.항목(it.token).status, 'rejected'); assert.equal(o.항목(it.token).remotePublished, false);
  assert.equal(s.service.workspace(s.admin).items.find((x) => x.id === `pv:${it.token}`).status, 'executing_reject', 'done으로 조기 마감하지 않는다');
  assert.equal(승인.워크스페이스게시확정({ env: o.env, 원격장부글: 원격앞 }).reason, 'PENDING_PUSH');
  // 남은장부가 비어도(올림은 끝났다고 적혔지만) 원격에 내 행이 없으면 여전히 닫지 않는다 — 항목의 장부에 ws:d-g5가 남아 있다
  운영사본.남은장부적기(['docs/_ops/고르심기록.jsonl'], { 결과: '올림' }, 상태폴더);
  assert.equal(운영사본.남은장부읽기(상태폴더)['docs/_ops/고르심기록.jsonl'], undefined);
  assert.equal(승인.워크스페이스게시확정({ env: o.env, 원격장부글: 원격앞 }).reason, 'PENDING_PUSH');
  assert.equal(o.항목(it.token).status, 'rejected');
  // 운영 사본 장부가 원격에 합쳐진 뒤에만 정본 최종 판정(마지막 결정인 내 반려)으로 닫는다
  const 내행 = fs.readFileSync(o.장부, 'utf8').slice(앞장부.length);
  assert.ok(내행.includes('ws:d-g5'));
  const 원격뒤 = 원격앞 + 내행;
  const 게시확정뒤 = (opts) => 승인.워크스페이스게시확정({ ...opts, 원격장부글: 원격뒤 });
  const 동2 = await 동기.동기화실행({ env: o.env, dryRun: false, connect: 선.connect, 전환점검포함: false, 게시확정: 게시확정뒤 });
  assert.equal(동2.ok, true, JSON.stringify(동2));
  const 닫힘 = o.항목(it.token);
  assert.equal(닫힘.status, 'closed'); assert.equal(닫힘.remotePublished, true); assert.equal(닫힘.판정, '반려');
  assert.equal(동기.시안항목(닫힘).status, 'done_rejected');
  assert.equal(s.service.workspace(s.admin).items.find((x) => x.id === `pv:${it.token}`).status, 'done_rejected');
});

test('74. [PC R5 GA2] 텔레그램액션.외부결정적용 — 잠금 파일을 열 수 없어도 예외를 던지지 않고 { ok: false, error }로 돌려준다', async (t) => {
  const 판 = 자리(t);
  const 가 = await 액션하나(판);
  // 잠금 자리(actions.lock.sqlite)를 폴더로 막아 열기 오류를 낸다
  const 잠금자리 = path.join(path.dirname(판.액션상태), 'actions.lock.sqlite');
  fs.rmSync(잠금자리, { force: true, recursive: true });
  fs.mkdirSync(잠금자리, { recursive: true });
  let r;
  assert.doesNotThrow(() => { r = 액션.외부결정적용({ token: 가.token, decision: 'approve', fingerprint: 'plan-1', decisionId: '72727272-7272-4272-8272-727272727272' }, { env: 판.env }); });
  assert.equal(r.ok, false); assert.equal(typeof r.error, 'string'); assert.ok(r.error.length > 0);
  assert.equal(r.busy, undefined);
  assert.equal(액션항목(판, 가.token).status, 'pending', '아무것도 바꾸지 않았다');
  fs.rmSync(잠금자리, { recursive: true, force: true });
  assert.equal(액션.외부결정적용({ token: 가.token, decision: 'approve', fingerprint: 'plan-1', decisionId: '72727272-7272-4272-8272-727272727272' }, { env: 판.env }).ok, true);
});

// ── Wave 2: 시안 실물 미디어(기능 1) · 상위 25% 후속 3편(기능 4) ─────────────────────────────

/** 미디어 업로드 · HEAD · sync를 흉내 내는 가짜 작업실 연결. sync 응답은 차례대로 응답들에서 꺼낸다 */
function 가짜미디어서버({ 응답들 = [], head = () => 200 } = {}) {
  const crypto = require('node:crypto');
  const 올림 = []; const 머리 = []; const syncs = []; const 미디어들 = new Map();
  const ws = {
    post: async (경로, 몸) => {
      if (경로 === '/api/logout') return { ok: true };
      assert.equal(경로, '/api/ops-approvals/sync');
      syncs.push(JSON.parse(JSON.stringify(몸)));
      const 다음 = 응답들.length ? 응답들.shift() : {};
      return { ok: true, stored: true, revision: syncs.length, pendingDecisions: [], ...(typeof 다음 === 'function' ? 다음(몸) : 다음) };
    },
    request: async (method, 경로, { headers = {}, body } = {}) => {
      if (method === 'HEAD') { const id = 경로.split('/').pop(); 머리.push(id); return { status: head(id) }; }
      assert.equal(method, 'POST'); assert.equal(경로, '/api/ops-approvals/media');
      const id = crypto.randomUUID();
      const kind = String(headers['content-type']).startsWith('video/') ? 'video' : 'image';
      올림.push({ id, headers: { ...headers }, size: body.length, sha: crypto.createHash('sha256').update(body).digest('hex') });
      미디어들.set(id, kind);
      return { status: 200, data: { ok: true, media: { id, kind, mimeType: headers['content-type'], byteSize: body.length, url: `/api/ops-approvals/media/${id}` } } };
    },
  };
  return { connect: async () => ws, ws, 올림, 머리, syncs };
}
// 실제 형식 머리(매직 바이트) — 회사 서버 studio-media.mjs의 validMediaSignature를 그대로 통과하는 픽스처(GC14)
const PNG머리 = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const JPEG머리 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
// ftyp 상자: 크기 24 · 'ftyp' · 주 브랜드 isom · 부 버전 0x200 · 호환 isom · mp42
const MP4머리 = Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from('ftypisom', 'ascii'), Buffer.from([0x00, 0x00, 0x02, 0x00]), Buffer.from('isommp42', 'ascii')]);
const 그림바이트 = (덧 = '그림 시안') => Buffer.concat([PNG머리, Buffer.from(덧)]);
const 사진바이트 = (덧 = '사진 시안') => Buffer.concat([JPEG머리, Buffer.from(덧)]);
const 영상바이트 = (덧 = '영상 시안') => Buffer.concat([MP4머리, Buffer.from(덧)]);
const 미디어서명 = async () => (await import(pathToFileURL(path.join(회사, 'studio-media.mjs')).href)).validMediaSignature;
const 시안보내기 = (판, 묶음, 파일, env = 판.env) => 승인.보내기({ 묶음, 편: '봄 편', 단계: '영상', 후보: ['A=창가 판'], 누가: '아르곤', 고름: 'A', 장부: 판.장부, env, 파일 });
const 판의시안 = (body, token) => body.items.find((x) => x.id === `pv:${token}`);

test('75. [기능 1 · CA8] 25 MiB 이하 PNG · MP4 시안 — 워크스페이스로 바로 올리고, 동기화가 SHA-256 캐시로 한 번만 올려 meta.media(중립 라벨)로 붙인다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '유호_봄편_원본컷.png'); fs.writeFileSync(그림, 그림바이트());
  const 영상 = path.join(판.폴더, '유호_봄편_원본영상.mp4'); fs.writeFileSync(영상, 영상바이트());
  // 픽스처는 서버의 실제 형식 검사(validMediaSignature)를 통과한다(GC14)
  const 서명 = await 미디어서명();
  assert.equal(서명('image/png', fs.readFileSync(그림)), true); assert.equal(서명('video/mp4', fs.readFileSync(영상)), true);
  assert.equal(서명('image/png', Buffer.from('\x89PNG\r\n\x1a\n그림')), false, '예전 UTF-8 문자열 픽스처는 실제 PNG가 아니었다');
  // 명시 workspace + 지원 형식 → 장부 · state에 기록하고 텔레그램은 부르지 않는다(첨부경로는 로컬 전용, hasFile · 첨부이름 없음)
  const 가 = await 시안보내기(판, 'm1', 그림);
  assert.equal(가.ok, true, JSON.stringify(가)); assert.equal(가.channel, 'workspace'); assert.equal(가.첨부, 'workspace-media');
  const 가항목 = 시안항목(판, 가.token);
  assert.equal(가항목.channel, 'workspace'); assert.equal(가항목.첨부경로, path.resolve(그림));
  assert.equal(가항목.hasFile, undefined); assert.equal(가항목.첨부이름, undefined);
  // 영상도 워크스페이스로 바로 간다(both 채널은 따로 — 시험 79)
  const 나 = await 시안보내기(판, 'm2', 영상);
  assert.equal(나.ok, true, JSON.stringify(나)); assert.equal(나.channel, 'workspace');
  assert.equal(시안항목(판, 나.token).channel, 'workspace');
  // 같은 내용의 다른 시안(복사본) — 캐시가 같은 미디어를 다시 쓴다
  const 복사 = path.join(판.폴더, '복사본.png'); fs.copyFileSync(그림, 복사);
  const 다 = await 시안보내기(판, 'm3', 복사);
  assert.equal(다.ok, true);
  // 미디어를 올리기 전(미리보기 · 캐시 없음)에는 보지 못한 시안을 판에 싣지 않는다
  const 미리 = await 동기.동기화실행({ env: 판.env, 전환점검포함: false });
  assert.equal(미리.snapshot.items.filter((x) => x.kind === 'preview-approval').length, 0);
  const 서버 = 가짜미디어서버();
  const 캐시 = path.join(판.폴더, 'local', 'synk', 'ops', 'ws-media-cache.json');
  const r = await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(서버.올림.length, 2, '같은 내용(SHA-256)은 한 번만 올린다');
  assert.deepEqual(서버.올림.map((x) => x.headers['content-type']).sort(), ['image/png', 'video/mp4']);
  assert.deepEqual(서버.올림.map((x) => x.headers['x-file-name']).sort(), ['preview.mp4', 'preview.png'], '원본 파일 이름 대신 중립 이름만 보낸다');
  // 첫 sync는 캐시만으로 곧바로 보낸다(새 첨부는 아직 없음) — 업로드 뒤 두 번째 sync(pullDecisions:false)로 meta.media를 붙인다(GC10)
  assert.equal(서버.syncs.length, 2);
  assert.equal(서버.syncs[0].items.filter((x) => x.kind === 'preview-approval').length, 0);
  assert.equal(서버.syncs[1].pullDecisions, false);
  assert.equal(r.media.uploaded, 2);
  const 몸 = 서버.syncs[1];
  const [ma, mb, mc] = [판의시안(몸, 가.token), 판의시안(몸, 나.token), 판의시안(몸, 다.token)];
  assert.deepEqual(ma.meta.media, [{ id: 서버.올림.find((x) => x.headers['content-type'] === 'image/png').id, kind: 'image', mimeType: 'image/png', byteSize: fs.statSync(그림).size, label: '시안 1' }]);
  assert.equal(mb.meta.media[0].kind, 'video'); assert.equal(mb.meta.media[0].label, '시안 1');
  assert.equal(mc.meta.media[0].id, ma.meta.media[0].id, '복사본은 캐시의 같은 미디어');
  const 글 = JSON.stringify(서버.syncs);
  for (const 금지 of ['유호_봄편', '원본컷', '원본영상', '복사본', 판.폴더, '첨부경로', '첨부목록']) assert.ok(!글.includes(금지), `서버로 새었다: ${금지}`);
  assert.equal(r.media.ready, 3); assert.deepEqual(r.media.failed, []);
  const 캐시판 = JSON.parse(fs.readFileSync(캐시, 'utf8'));
  assert.equal(Object.keys(캐시판.entries).length, 2);
  for (const [sha, x] of Object.entries(캐시판.entries)) { assert.match(sha, /^[0-9a-f]{64}$/); assert.ok(서버.올림.some((u) => u.sha === sha && u.id === x.id)); }
  // 다음 동기화 · 미리보기는 캐시를 다시 쓴다(올리기 0회) — 첫 sync에 바로 실리고 두 번째 sync는 없다
  const 앞수 = 서버.syncs.length;
  const r2 = await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  assert.equal(r2.ok, true); assert.equal(서버.올림.length, 2); assert.equal(서버.syncs.length - 앞수, 1);
  assert.deepEqual(판의시안(서버.syncs.at(-1), 가.token).meta.media, ma.meta.media);
  const 미리2 = await 동기.동기화실행({ env: 판.env, 전환점검포함: false });
  assert.equal(미리2.snapshot.items.filter((x) => x.kind === 'preview-approval' && x.meta?.media?.length).length, 3);
  // 본문에는 원본 파일 이름을 붙이지 않는다 — 텔레그램 전용 옛 시안도 이름 없이 「텔레그램으로 전달됨」만
  assert.equal(동기.시안본문({ displayText: '본문', 첨부이름: '유호_봄편_원본.mp4' }), '본문\n첨부 시안: 텔레그램으로 전달됨');
  // 비지원 형식은 예전처럼 명시 workspace면 코드 2로 거절한다(장부 무변경)
  const gif = path.join(판.폴더, 'x.gif'); fs.writeFileSync(gif, 'gif');
  const 장부앞 = fs.readFileSync(판.장부, 'utf8');
  const 거절 = await 시안보내기(판, 'm4', gif);
  assert.equal(거절.ok, false); assert.equal(거절.코드, 2); assert.equal(fs.readFileSync(판.장부, 'utf8'), 장부앞);
});

test('76. [GA4 · CA6] missingMediaIds를 받으면 캐시에서 빼고 곧바로 다시 올려 두 번째 sync로 바로잡는다 · 7일 지난 캐시는 HEAD 404면 다시 올린다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '시안.jpg'); fs.writeFileSync(그림, 사진바이트());
  assert.equal((await 미디어서명())('image/jpeg', fs.readFileSync(그림)), true);
  const 가 = await 시안보내기(판, 'g1', 그림);
  assert.equal(가.ok, true, JSON.stringify(가));
  const 캐시 = path.join(판.폴더, 'local', 'synk', 'ops', 'ws-media-cache.json');
  // 1회차: 정상 업로드
  const 서버 = 가짜미디어서버();
  assert.equal((await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }))).ok, true);
  const 첫id = 서버.올림[0].id;
  // 2회차: 서버가 그 미디어를 지웠다고 알린다 → 캐시에서 빼고 다시 올린 뒤 즉시 두 번째 sync(pullDecisions:false)로 새 id를 싣는다
  const 서버2 = 가짜미디어서버({ 응답들: [(몸) => ({ missingMediaIds: 판의시안(몸, 가.token).meta.media.map((m) => m.id) })] });
  const r = await 동기.동기화실행(동기옵션(판, { connect: 서버2.connect }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.media.missing, [첫id]); assert.equal(r.media.reuploaded, true);
  assert.equal(서버2.올림.length, 1); assert.notEqual(서버2.올림[0].id, 첫id);
  assert.equal(서버2.syncs.length, 2, '다시 올린 미디어로 곧바로 한 번 더 보낸다');
  assert.equal(판의시안(서버2.syncs[0], 가.token).meta.media[0].id, 첫id);
  assert.equal(판의시안(서버2.syncs[1], 가.token).meta.media[0].id, 서버2.올림[0].id);
  assert.equal(서버2.syncs[1].pullDecisions, false);
  assert.ok(!JSON.stringify(JSON.parse(fs.readFileSync(캐시, 'utf8'))).includes(첫id), '지워진 id는 캐시에 남지 않는다');
  // 모르는 id만 알려 오면(캐시에 없음) 다시 올리지도, 두 번째 sync도 하지 않는다
  const 서버3 = 가짜미디어서버({ 응답들: [{ missingMediaIds: ['99999999-9999-4999-8999-999999999999', 'not-a-uuid'] }] });
  const r3 = await 동기.동기화실행(동기옵션(판, { connect: 서버3.connect }));
  assert.equal(r3.ok, true); assert.equal(서버3.올림.length, 0); assert.equal(서버3.syncs.length, 1); assert.equal(r3.media.reuploaded, false);
  // 7일 경과 생존 확인 — 시안미디어올리기 직접(now · cacheFile 주입)
  const 따로캐시 = path.join(판.폴더, 'cache2.json');
  const 날 = 24 * 3600_000; let 지금 = Date.parse('2026-12-07T00:00:00Z');
  const now = () => 지금;
  let 살아있음 = 200;
  const s4 = 가짜미디어서버({ head: () => 살아있음 });
  const a = await 동기.시안미디어올리기(그림, { connect: s4.ws, cacheFile: 따로캐시, env: 판.env, now });
  assert.equal(a.ok, true); assert.equal(a.uploaded, true); assert.equal(s4.올림.length, 1);
  지금 += 6 * 날;
  const b = await 동기.시안미디어올리기(그림, { connect: s4.ws, cacheFile: 따로캐시, env: 판.env, now });
  assert.equal(b.cached, true); assert.equal(s4.머리.length, 0, '7일 안에는 HEAD도 부르지 않는다'); assert.equal(b.media.id, a.media.id);
  지금 += 2 * 날;
  const c = await 동기.시안미디어올리기(그림, { connect: s4.ws, cacheFile: 따로캐시, env: 판.env, now });
  assert.equal(c.cached, true); assert.equal(c.checked, true); assert.deepEqual(s4.머리, [a.media.id]); assert.equal(s4.올림.length, 1);
  // 확인 시각이 갱신돼 다시 7일 동안은 HEAD 없음
  지금 += 3 * 날;
  assert.equal((await 동기.시안미디어올리기(그림, { connect: s4.ws, cacheFile: 따로캐시, env: 판.env, now })).cached, true); assert.equal(s4.머리.length, 1);
  지금 += 8 * 날; 살아있음 = 404;
  const d = await 동기.시안미디어올리기(그림, { connect: s4.ws, cacheFile: 따로캐시, env: 판.env, now });
  assert.equal(d.uploaded, true); assert.notEqual(d.media.id, a.media.id); assert.equal(s4.올림.length, 2);
  // HEAD가 404 · 410이 아닌 오류(5xx)면 캐시를 지우지 않고 그대로 쓴다
  지금 += 8 * 날; 살아있음 = 503;
  const e = await 동기.시안미디어올리기(그림, { connect: s4.ws, cacheFile: 따로캐시, env: 판.env, now });
  assert.equal(e.cached, true); assert.equal(e.checked, false); assert.equal(e.media.id, d.media.id); assert.equal(s4.올림.length, 2);
  // forceUpload는 캐시를 건너뛴다
  assert.equal((await 동기.시안미디어올리기(그림, { connect: s4.ws, cacheFile: 따로캐시, env: 판.env, now, forceUpload: true })).uploaded, true);
  // 연결 없이(미리보기) 캐시가 없으면 올리지 않는다
  const 없음 = await 동기.시안미디어올리기(그림, { cacheFile: path.join(판.폴더, 'none.json'), env: 판.env, now });
  assert.deepEqual([없음.ok, 없음.reason], [false, 'NO_CONNECTION']);
});

test('77. [기능 1] 심볼릭 링크 · 25 MiB 초과 · 빈 파일 · 비지원 형식 · 폴더는 올리지 않고, 25 MiB 초과 시안은 텔레그램 폴백 안내를 유지한다', async (t) => {
  const 판 = 자리(t);
  const 진짜 = path.join(판.폴더, '진짜.png'); fs.writeFileSync(진짜, 그림바이트());
  assert.equal((await 미디어서명())('image/png', fs.readFileSync(진짜)), true);
  const 큰 = path.join(판.폴더, '큰.mp4'); fs.writeFileSync(큰, ''); fs.truncateSync(큰, 25 * 1024 * 1024 + 1);
  const 딱 = path.join(판.폴더, '딱.webm'); fs.writeFileSync(딱, ''); fs.truncateSync(딱, 25 * 1024 * 1024);
  const 빈 = path.join(판.폴더, '빈.png'); fs.writeFileSync(빈, '');
  const 폴더 = path.join(판.폴더, '폴더.jpg'); fs.mkdirSync(폴더);
  const 문서 = path.join(판.폴더, '문서.pdf'); fs.writeFileSync(문서, 'pdf');
  let 링크 = null;
  try { 링크 = path.join(판.폴더, '링크.png'); fs.symlinkSync(진짜, 링크); } catch { 링크 = null; }
  const 검사 = (p) => 동기.미디어파일검사(p).reason || 'OK';
  assert.equal(검사(진짜), 'OK'); assert.equal(검사(딱), 'OK', '정확히 25 MiB는 받는다');
  assert.equal(검사(큰), 'TOO_LARGE'); assert.equal(검사(빈), 'EMPTY'); assert.equal(검사(폴더), 'NOT_FILE'); assert.equal(검사(문서), 'UNSUPPORTED_TYPE');
  assert.equal(검사(path.join(판.폴더, '없음.png')), 'MISSING');
  if (링크) assert.equal(검사(링크), 'SYMLINK');
  const 서버 = 가짜미디어서버();
  for (const p of [큰, 빈, 폴더, 문서, ...(링크 ? [링크] : [])]) {
    const r = await 동기.시안미디어올리기(p, { connect: 서버.ws, cacheFile: path.join(판.폴더, 'c.json'), env: 판.env });
    assert.equal(r.ok, false, p); assert.ok(r.error);
  }
  assert.equal(서버.올림.length, 0, '거절한 파일은 한 바이트도 올리지 않는다');
  // 상태 파일에 링크 · 큰 파일이 첨부경로로 적혀 있어도 워크스페이스 판에 싣지 않는다
  const 기본 = { token: 'abcdef0123', 묶음: 'x', channel: 'workspace', status: 'pending', sentAt: new Date().toISOString(), 후보: ['A'] };
  assert.equal(동기.워크스페이스시안인가({ ...기본, 첨부경로: 진짜 }), true);
  assert.equal(동기.워크스페이스시안인가({ ...기본, 첨부경로: 큰 }), false);
  assert.equal(동기.워크스페이스시안인가({ ...기본, 첨부목록: [진짜, 문서] }), false, '하나라도 못 올리면 싣지 않는다');
  assert.equal(동기.워크스페이스시안인가({ ...기본, 첨부목록: [] }), false);
  if (링크) assert.equal(동기.워크스페이스시안인가({ ...기본, 첨부경로: 링크 }), false);
  assert.equal(동기.워크스페이스시안인가({ ...기본, 첨부경로: 진짜, 첨부이름: '진짜.png' }), false, '텔레그램으로 보낸 시안은 그대로 제외');
  // 25 MiB 초과 시안 — 명시 workspace는 예전처럼 코드 2 거절(장부 · state 무변경), 첨부경로를 남기지 않는다
  const 거절 = await 시안보내기(판, 'big1', 큰);
  assert.equal(거절.ok, false); assert.equal(거절.코드, 2); assert.match(거절.error, /시안 파일\(--파일\)/);
  // 옛 「직접 올릴 수 없다」 대신 구체적인 까닭과 길을 알린다(GD11)
  assert.match(거절.error, /25 MiB를 넘어 워크스페이스에 직접 올릴 수 없어요\. 파일 크기를 줄이거나 SYNK_OPS_APPROVAL_CHANNEL=both\/telegram으로 보내 주세요\./);
  assert.equal(거절.reason, 'TOO_LARGE');
  assert.equal(fs.existsSync(판.장부), false); assert.equal(fs.existsSync(판.시안상태), false);
  if (링크) {
    const 링크거절 = await 시안보내기(판, 'lnk1', 링크);
    assert.equal(링크거절.ok, false); assert.equal(링크거절.코드, 2, '링크는 워크스페이스 미디어로 받지 않는다');
  }
  // 운영 기본(명시 없음) + 25 MiB 초과 → 예전처럼 텔레그램 단독 폴백(첨부이름 · hasFile), 워크스페이스 판에는 오르지 않는다
  const tg = require('../tools/lib/텔레그램시안.js');
  const 원래 = tg.시안보내기; const 보냄 = [];
  tg.시안보내기 = async (대상, o) => { 보냄.push(o.filePath); return { ok: true, chat_id: '12345', message_id: 91, method: 'sendDocument' }; };
  t.after(() => { tg.시안보내기 = 원래; });
  const 기본env = { ...판.env, NODE_TEST_CONTEXT: '', SYNK_TELEGRAM_TEST_BOT_TOKEN: '999999:TEST-test-test-test-test-test', SYNK_TELEGRAM_ALLOWED_USERS: '12345' };
  delete 기본env.SYNK_OPS_APPROVAL_CHANNEL;
  const 폴백 = await 승인.보내기({ 묶음: 'big2', 편: '봄 편', 단계: '영상', 후보: ['A=창가 판'], 누가: '아르곤', 고름: 'A', 장부: 판.장부, env: 기본env, 파일: 큰, 대상: 'telegram:12345' });
  assert.equal(폴백.ok, true, JSON.stringify(폴백)); assert.deepEqual(보냄, [path.resolve(큰)]);
  const 폴백항목 = 시안항목(판, 폴백.token);
  assert.equal(폴백항목.channel, 'telegram'); assert.equal(폴백항목.hasFile, true); assert.equal(폴백항목.첨부경로, undefined);
  assert.equal(동기.스냅샷짓기({ env: 판.env, 전환점검포함: false }).snapshot.items.some((x) => x.id === `pv:${폴백.token}`), false);
});

test('78. [기능 4] hit:<entryId> 승인은 후속3편대기.jsonl에 마스킹된 한 줄로 멱등 기록하고, 반려는 파일을 건드리지 않고 확정한다', async (t) => {
  const 판 = 자리(t);
  const 후속 = path.join(판.폴더, 'repo', 'docs', '마케팅', '기획장부', '후속3편대기.jsonl');
  // 승인은 서버가 3편 기획안(followup.slots)을 실어 보낸 완전한 응답이다(GPT GC7)
  const 결정 = (id, decision, decisionId, feedback = '') => ({ decisionId, id, kind: 'hit-followup', fingerprint: 'f', decision, choiceIndex: null, feedback,
    decidedAt: '2026-12-07T01:02:03.000Z', decidedBy: 'admin', followup: { title: '원본', slots: [{ slot: 1, label: '1편' }, { slot: 2, label: '2편' }, { slot: 3, label: '3편' }] } });
  // 직접 반영 — 승인 · 중복 승인 · 반려 · 잘못된 결정
  const a = 동기.후속결정반영(결정('hit:post-1', 'approve', 'aaaaaaaa-0000-4000-8000-000000000001', '자막 더 크게 yuho.test@example.com 010-1234-5678'), { env: 판.env, 후속장부: 후속 });
  assert.deepEqual(a, { ok: true, applied: true, status: 'queued' });
  const b = 동기.후속결정반영(결정('hit:post-1', 'approve', 'aaaaaaaa-0000-4000-8000-000000000002'), { env: 판.env, 후속장부: 후속 });
  assert.deepEqual(b, { ok: true, applied: true, alreadyApplied: true, status: 'queued' });
  const 앞 = fs.readFileSync(후속, 'utf8');
  const c = 동기.후속결정반영(결정('hit:post-2', 'reject', 'aaaaaaaa-0000-4000-8000-000000000003'), { env: 판.env, 후속장부: 후속 });
  assert.deepEqual(c, { ok: true, applied: true, status: 'rejected' });
  assert.equal(fs.readFileSync(후속, 'utf8'), 앞, '반려는 대기열을 건드리지 않는다');
  assert.equal(동기.후속결정반영(결정('hit:post-3', 'maybe', 'aaaaaaaa-0000-4000-8000-000000000004'), { env: 판.env, 후속장부: 후속 }).reason, 'INVALID_DECISION');
  assert.equal(동기.후속결정반영(결정('hit:bad id!', 'approve', 'aaaaaaaa-0000-4000-8000-000000000005'), { env: 판.env, 후속장부: 후속 }).reason, 'INVALID_DECISION');
  const 줄 = 줄들(후속);
  assert.equal(줄.length, 1);
  assert.deepEqual(Object.keys(줄[0]), ['entryId', 'hitId', 'decisionId', 'approvedAt', 'feedback', 'status', 'source', 'slots']);
  assert.deepEqual([줄[0].entryId, 줄[0].decisionId, 줄[0].approvedAt, 줄[0].status], ['post-1', 'aaaaaaaa-0000-4000-8000-000000000001', '2026-12-07T01:02:03.000Z', 'queued']);
  assert.match(줄[0].feedback, /^자막 더 크게/); assert.ok(!/example\.com|1234-5678/.test(줄[0].feedback), 줄[0].feedback);
  // 시험 자리에서 후속장부 · repoRoot 없이는 공용 저장소에 쓰지 않는다
  assert.throws(() => 동기.후속장부경로({ env: 판.env }), /TEST_NO_REPO/);
  assert.equal(동기.후속장부경로({ env: 판.env, repoRoot: path.join(판.폴더, 'repo') }), 후속);
  // 동기화 길 — pendingDecisions의 hit: 승인 · 반려가 ackIds로 확정되고, 다시 내려와도(응답 유실) 줄이 늘지 않는다
  const 받은 = [];
  const 결정들 = [결정('hit:post-9', 'approve', 'bbbbbbbb-0000-4000-8000-000000000009', '좋아요'), 결정('hit:post-8', 'reject', 'bbbbbbbb-0000-4000-8000-000000000008')];
  const connect = async () => ({ post: async (경로, 몸) => {
    if (경로 === '/api/logout') return { ok: true };
    받은.push(JSON.parse(JSON.stringify(몸)));
    return { ok: true, stored: true, pendingDecisions: 몸.pullDecisions === false ? [] : 결정들 };
  } });
  const 옵션 = 동기옵션(판, { connect, repoRoot: path.join(판.폴더, 'repo') });
  const r = await 동기.동기화실행(옵션);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.acked.sort(), ['bbbbbbbb-0000-4000-8000-000000000008', 'bbbbbbbb-0000-4000-8000-000000000009']);
  assert.deepEqual(받은[1].ackIds.sort(), r.acked);
  await 동기.동기화실행(옵션);
  const 뒤 = 줄들(후속);
  assert.deepEqual(뒤.map((x) => x.entryId), ['post-1', 'post-9']);
  // repoRoot도 후속장부도 없으면(시험 자리) 오류로 보류하고 ack하지 않는다 — 다음 동기화에 다시 받는다
  const 받은2 = [];
  const connect2 = async () => ({ post: async (경로, 몸) => {
    if (경로 === '/api/logout') return { ok: true };
    받은2.push(몸);
    return { ok: true, stored: true, pendingDecisions: [결정('hit:post-7', 'approve', 'cccccccc-0000-4000-8000-000000000007')] };
  } });
  const r2 = await 동기.동기화실행(동기옵션(판, { connect: connect2 }));
  assert.equal(r2.ok, true); assert.deepEqual(r2.acked, []); assert.equal(r2.deferred.length, 1); assert.match(r2.deferred[0].error, /TEST_NO_REPO/);
  assert.equal(받은2.length, 1, 'ack할 것이 없으니 두 번째 sync도 없다');
});

// ── 공식 교차 검수(ws-5pillars-backend-20261207) 회귀 — 시안 미디어 · 후속 3편 ─────────────────

const 미디어캐시 = (판) => path.join(판.폴더, 'local', 'synk', 'ops', 'ws-media-cache.json');

test('79. [GD1] both 채널 + 지원 PNG — 채널을 both로 두어 텔레그램 실물 발송과 워크스페이스 카드(meta.media)가 둘 다 된다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '두곳.png'); fs.writeFileSync(그림, 그림바이트('두 곳'));
  const tg = require('../tools/lib/텔레그램시안.js');
  const 원래 = tg.시안보내기; const 보냄 = [];
  tg.시안보내기 = async (대상, o) => { 보냄.push(o.filePath); return { ok: true, chat_id: '12345', message_id: 77, method: 'sendPhoto' }; };
  t.after(() => { tg.시안보내기 = 원래; });
  const env = { ...판.env, NODE_TEST_CONTEXT: '', SYNK_OPS_APPROVAL_CHANNEL: 'both', SYNK_TELEGRAM_TEST_BOT_TOKEN: '999999:TEST-test-test-test-test-test', SYNK_TELEGRAM_ALLOWED_USERS: '12345' };
  const r = await 승인.보내기({ 묶음: 'both1', 편: '봄 편', 단계: '이미지', 후보: ['A=창가 판'], 누가: '아르곤', 고름: 'A', 장부: 판.장부, env, 파일: 그림, 대상: 'telegram:12345' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(보냄, [path.resolve(그림)], '텔레그램으로도 실물을 보냈다');
  const 항목 = 시안항목(판, r.token);
  assert.equal(항목.channel, 'both', 'workspace로 덮어쓰지 않는다');
  assert.equal(항목.첨부경로, path.resolve(그림)); assert.equal(항목.첨부이름, undefined); assert.equal(항목.hasFile, undefined); assert.equal(항목.첨부전달, 'both');
  assert.equal(동기.워크스페이스시안인가(항목), true);
  const 서버 = 가짜미디어서버();
  const s = await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  assert.equal(s.ok, true, JSON.stringify(s));
  const 카드 = 판의시안(서버.syncs.at(-1), r.token);
  assert.ok(카드, '워크스페이스 카드에도 오른다'); assert.equal(카드.meta.media.length, 1);
  assert.ok(!카드.detail.includes('텔레그램으로 전달됨'));
  // both + 25 MiB 초과는 예전처럼 텔레그램 첨부로만(워크스페이스 카드 없음)
  const 큰 = path.join(판.폴더, '큰.png'); fs.writeFileSync(큰, ''); fs.truncateSync(큰, 25 * 1024 * 1024 + 1);
  const r2 = await 승인.보내기({ 묶음: 'both2', 편: '봄 편', 단계: '이미지', 후보: ['A=창가 판'], 누가: '아르곤', 고름: 'A', 장부: 판.장부, env, 파일: 큰, 대상: 'telegram:12345' });
  assert.equal(r2.ok, true, JSON.stringify(r2));
  const 큰항목 = 시안항목(판, r2.token);
  assert.deepEqual([큰항목.channel, 큰항목.첨부경로, 큰항목.hasFile, Boolean(큰항목.첨부이름)], ['both', undefined, true, true]);
  assert.equal(동기.워크스페이스시안인가(큰항목), false);
});

test('80. [GC1] 첨부 시안 지문은 첨부 내용(SHA-256)을 섞는다 — 같은 경로의 PNG A를 B로 바꾸면 지문이 바뀌고 옛 A 승인은 FINGERPRINT_MISMATCH', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '같은경로.png'); fs.writeFileSync(그림, 그림바이트('A 그림'));
  const 가 = await 시안보내기(판, 'fp1', 그림);
  assert.equal(가.ok, true, JSON.stringify(가));
  const 서버 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  const 지문A = 판의시안(서버.syncs.at(-1), 가.token).fingerprint;
  const 항목 = 시안항목(판, 가.token);
  assert.notEqual(지문A, 승인.시안지문(항목), '첨부 내용이 지문에 들어간다');
  assert.equal(지문A, 동기.시안카드지문(항목, { env: 판.env }));
  // 첨부가 없는 시안은 예전 지문 그대로
  const 일반 = { token: 'abcdef0123', 묶음: 'x', 후보: ['A'], seq: 3 };
  assert.equal(동기.시안카드지문(일반, { env: 판.env }), 승인.시안지문(일반));
  // 같은 경로를 B로 바꾼다
  fs.writeFileSync(그림, 그림바이트('B 그림 — 완전히 다른 시안'));
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  const 지문B = 판의시안(서버.syncs.at(-1), 가.token).fingerprint;
  assert.notEqual(지문B, 지문A);
  assert.equal(서버.올림.length, 2, 'B를 새로 올렸다');
  assert.notEqual(판의시안(서버.syncs.at(-1), 가.token).meta.media[0].id, 서버.올림[0].id);
  // 옛 A 카드에 내린 승인은 B 시안에 적용되지 않는다
  const 옛 = await 승인.외부결정적용({ token: 가.token, decision: 'approve', fingerprint: 지문A, decisionId: 'gc1-old' }, { env: 판.env, 장부: 판.장부 });
  assert.deepEqual([옛.ok, 옛.reason], [false, 'FINGERPRINT_MISMATCH']);
  assert.equal(시안항목(판, 가.token).status, 'pending');
  // 동기화 길도 같다 — 서버가 A 지문의 결정을 내려도 무효로 확정하고 반영하지 않는다
  const 서버2 = 가짜미디어서버({ 응답들: [{ pendingDecisions: [{ decisionId: '80808080-0000-4000-8000-000000000001', id: `pv:${가.token}`, kind: 'preview-approval', fingerprint: 지문A, decision: 'approve', decidedAt: new Date().toISOString() }] }] });
  const s2 = await 동기.동기화실행(동기옵션(판, { connect: 서버2.connect }));
  assert.deepEqual(s2.skippedDecisions.map((x) => x.reason), ['FINGERPRINT_MISMATCH']);
  const 새 = await 승인.외부결정적용({ token: 가.token, decision: 'approve', fingerprint: 지문B, decisionId: 'gc1-new' }, { env: 판.env, 장부: 판.장부 });
  assert.equal(새.ok, true, JSON.stringify(새));
});

test('81. [GC9] 올린 뒤 로컬 원본을 지우거나 옮겨도 카드는 캐시된 meta.media로 남고 지문 · 승인도 그대로 — missingMediaIds가 오면 그때 빠진다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '지울원본.png'); fs.writeFileSync(그림, 그림바이트('지울 원본'));
  const 가 = await 시안보내기(판, 'mv1', 그림);
  const 서버 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  const 앞카드 = 판의시안(서버.syncs.at(-1), 가.token);
  assert.ok(앞카드);
  const 캐시판 = JSON.parse(fs.readFileSync(미디어캐시(판), 'utf8'));
  assert.equal(Object.keys(캐시판.paths).length, 1, '경로 기준 업로드 기록을 남긴다');
  assert.ok(!JSON.stringify(서버.syncs).includes('지울원본'), '경로 기록은 서버로 가지 않는다');
  fs.renameSync(그림, path.join(판.폴더, '옮긴곳.png'));
  assert.equal(동기.워크스페이스시안인가(시안항목(판, 가.token)), false, '캐시를 모르면 예전처럼 뺀다');
  assert.equal(동기.워크스페이스시안인가(시안항목(판, 가.token), { 캐시판: 동기.미디어캐시읽기(미디어캐시(판)) }), true);
  const 서버2 = 가짜미디어서버();
  const r = await 동기.동기화실행(동기옵션(판, { connect: 서버2.connect }));
  assert.equal(r.ok, true, JSON.stringify(r));
  const 카드 = 판의시안(서버2.syncs[0], 가.token);
  assert.ok(카드, '원본이 사라져도 카드를 판에서 빼지 않는다');
  assert.deepEqual(카드.meta.media, 앞카드.meta.media); assert.equal(카드.fingerprint, 앞카드.fingerprint, '지문도 그대로');
  assert.equal(서버2.올림.length, 0);
  assert.equal((await 동기.동기화실행({ env: 판.env, 전환점검포함: false })).snapshot.items.some((x) => x.id === `pv:${가.token}`), true, '미리보기도 같다');
  // 이미 내린 승인은 원본이 없어도 적용된다
  const 됨 = await 승인.외부결정적용({ token: 가.token, decision: 'approve', fingerprint: 카드.fingerprint, decisionId: 'gc9-ok' }, { env: 판.env, 장부: 판.장부 });
  assert.equal(됨.ok, true, JSON.stringify(됨));
  // 서버가 그 미디어를 지웠다고 알리면 캐시 · 경로 기록에서 빼고, 다시 올릴 원본이 없으니 카드는 빠진다
  const 나 = await 시안보내기(판, 'mv2', (() => { const p = path.join(판.폴더, '둘째.png'); fs.writeFileSync(p, 그림바이트('둘째')); return p; })());
  const 서버3 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버3.connect }));
  const 둘째id = 판의시안(서버3.syncs.at(-1), 나.token).meta.media[0].id;
  fs.rmSync(path.join(판.폴더, '둘째.png'));
  const 서버4 = 가짜미디어서버({ 응답들: [{ missingMediaIds: [둘째id] }] });
  const r4 = await 동기.동기화실행(동기옵션(판, { connect: 서버4.connect }));
  assert.equal(r4.ok, true); assert.deepEqual(r4.media.missing, [둘째id]);
  assert.ok(!JSON.stringify(JSON.parse(fs.readFileSync(미디어캐시(판), 'utf8'))).includes(둘째id));
  const 서버5 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버5.connect }));
  assert.equal(판의시안(서버5.syncs.at(-1), 나.token), undefined);
});

test('82. [GC13] 같은 내용(SHA-256)의 첨부 두 개는 같은 media id를 한 번만 싣는다 — 실제 서버 정규화를 400 없이 통과한다', async (t) => {
  const 판 = 자리(t);
  const s = await 서버(t);
  const a = path.join(판.폴더, '앞.png'); fs.writeFileSync(a, 그림바이트('같은 그림'));
  const b = path.join(판.폴더, '뒤.png'); fs.copyFileSync(a, b);
  const 가 = await 시안보내기(판, 'dup1', a);
  const 상태 = JSON.parse(fs.readFileSync(판.시안상태, 'utf8'));
  상태.items[가.token].첨부목록 = [a, b];
  fs.writeFileSync(판.시안상태, JSON.stringify(상태));
  const m = { id: '82828282-0000-4000-8000-000000000001', kind: 'image', mimeType: 'image/png', byteSize: 10 };
  assert.deepEqual(동기.시안미디어칸({ token: 가.token, 첨부목록: [a, b] }, new Map([[가.token, [m, m]]])).media.map((x) => [x.id, x.label]), [[m.id, '시안 1']]);
  const 미디어서버 = 가짜미디어서버();
  const r = await 동기.동기화실행(동기옵션(판, { connect: 미디어서버.connect }));
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(미디어서버.올림.length, 1);
  const 판몸 = 미디어서버.syncs.at(-1);
  assert.equal(판의시안(판몸, 가.token).meta.media.length, 1);
  assert.doesNotThrow(() => s.normalize(판몸, { now: Date.now() }));
  // 중복을 그대로 실으면 서버가 판 전체를 거절한다(회귀 기준)
  const 나쁜 = JSON.parse(JSON.stringify(판몸));
  판의시안(나쁜, 가.token).meta.media.push({ ...판의시안(나쁜, 가.token).meta.media[0], label: '시안 2' });
  assert.throws(() => s.normalize(나쁜, { now: Date.now() }));
});

test('83. [GC10] 첫 /sync를 먼저 보내 다른 결재를 주고받은 뒤 남은 시간에 새 첨부를 올린다 — 마감까지 2초 미만이면 올리지 않는다', async (t) => {
  const 판 = 자리(t);
  const 가 = await 액션하나(판);
  const 그림 = path.join(판.폴더, '큰신규.png'); fs.writeFileSync(그림, 그림바이트('큰 신규 시안'));
  const 나 = await 시안보내기(판, 'slow1', 그림);
  const 사건 = [];
  const 서버 = 가짜미디어서버({ 응답들: [(몸) => ({ pendingDecisions: [{ decisionId: '83838383-0000-4000-8000-000000000001', id: `act:${가.token}`, kind: 'reels-dm',
    fingerprint: 몸.items.find((x) => x.id === `act:${가.token}`).fingerprint, decision: 'approve', decidedAt: new Date().toISOString() }] })] });
  const 원래요청 = 서버.ws.request; const 원래post = 서버.ws.post;
  서버.ws.post = async (경로, 몸) => { if (경로.endsWith('/sync')) 사건.push(`sync${몸.pullDecisions === false ? ':ack' : ''}`); return 원래post(경로, 몸); };
  서버.ws.request = async (method, 경로, o) => { if (method === 'POST') { 사건.push(`upload(결정=${액션항목(판, 가.token).status})`); await new Promise((r) => setTimeout(r, 150)); } return 원래요청(method, 경로, o); };
  const r = await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  assert.equal(r.ok, true, JSON.stringify(r));
  // 결정 ACK는 업로드를 기다리지 않고 먼저 가고(GD6), 업로드 뒤 미디어를 붙인 판이 한 번 더 간다
  assert.deepEqual(사건, ['sync', 'sync:ack', 'upload(결정=approved)', 'sync:ack'], '첫 sync · 결정 반영 · ACK가 업로드보다 먼저다');
  assert.deepEqual(서버.syncs[1].ackIds, ['83838383-0000-4000-8000-000000000001']);
  assert.equal(판의시안(서버.syncs[0], 나.token), undefined); assert.equal(판의시안(서버.syncs[1], 나.token), undefined);
  assert.equal(판의시안(서버.syncs[2], 나.token).meta.media.length, 1);
  assert.deepEqual(r.acked, ['83838383-0000-4000-8000-000000000001']);
  assert.equal(r.second.ok, true); assert.equal(r.third.ok, true);
  // 마감까지 2초 미만이면 업로드를 다음 회차로 미룬다(첫 sync는 그대로 간다)
  const 판2 = 자리(t);
  const 그림2 = path.join(판2.폴더, '미룸.png'); fs.writeFileSync(그림2, 그림바이트('미룸'));
  const 다 = await 시안보내기(판2, 'late1', 그림2);
  const 서버2 = 가짜미디어서버();
  const r2 = await 동기.동기화실행(동기옵션(판2, { connect: 서버2.connect, 시간제한ms: 1500 }));
  assert.equal(r2.ok, true, JSON.stringify(r2)); assert.equal(서버2.올림.length, 0); assert.equal(서버2.syncs.length, 1);
  assert.equal(판의시안(서버2.syncs[0], 다.token), undefined);
  const r3 = await 동기.동기화실행(동기옵션(판2, { connect: 서버2.connect }));
  assert.equal(r3.ok, true); assert.equal(서버2.올림.length, 1); assert.ok(판의시안(서버2.syncs.at(-1), 다.token));
});

test('84. [GC3 · GC4] hit: 승인은 원본 entryId(해시로 줄인 id가 아니라)와 followup(원본 게시물 · 비교 지표 · 3편 기획안)을 마스킹해 적고, 운영 사본이면 남은장부에 등록한다', async (t) => {
  const 판 = 자리(t);
  const { hitFollowupId, HIT_FOLLOWUP_SLOTS } = await import(pathToFileURL(path.join(회사, 'hit-followup.mjs')).href);
  const 긴entry = `instagram:${'긴원본아이디'.repeat(12)}`;
  const id = hitFollowupId(긴entry);
  assert.match(id, /^hit:h-[0-9a-f]{40}$/, '서버는 긴 entryId를 해시로 줄인다');
  const followup = { entryId: 긴entry, channelName: 'SYNK 랩 yuho.test@example.com', platform: 'instagram', title: '터진 릴스 010-1234-5678', url: 'https://www.instagram.com/reel/Hit1/?igsh=track',
    format: { id: 'reels-3cut', label: '3컷 전후 비교' }, observedAt: '2026-12-05T03:00:00.000Z',
    topMetrics: [{ id: 'views', label: '조회수', value: 1200, unit: 'count', median: 400, deltaPercent: 200, sampleCount: 4 }],
    slots: HIT_FOLLOWUP_SLOTS.map((x) => ({ ...x })) };
  const 결정 = { decisionId: '84848484-0000-4000-8000-000000000001', id, kind: 'hit-followup', fingerprint: 'f', decision: 'approve', feedback: '자막 크게', decidedAt: '2026-12-07T01:02:03.000Z', entryId: 긴entry, followup };
  const 후속 = path.join(판.폴더, 'repo', 'docs', '마케팅', '기획장부', '후속3편대기.jsonl');
  const 운영상태 = path.join(판.폴더, 'ops-state');
  const a = 동기.후속결정반영(결정, { env: 판.env, 후속장부: 후속, 운영상태폴더: 운영상태 });
  assert.deepEqual(a, { ok: true, applied: true, status: 'queued' });
  const [줄] = 줄들(후속);
  assert.equal(줄.entryId, 긴entry, 'd.id가 해시여도 원본 entryId를 적는다'); assert.equal(줄.hitId, id);
  assert.deepEqual(줄.slots, HIT_FOLLOWUP_SLOTS.map((x) => ({ slot: x.slot, label: x.label, guide: x.guide })));
  assert.equal(줄.slots.length, 3);
  assert.equal(줄.source.url, 'https://www.instagram.com/reel/Hit1/', '쿼리를 뗀다');
  assert.deepEqual(줄.source.format, { id: 'reels-3cut', label: '3컷 전후 비교' });
  assert.deepEqual(줄.source.topMetrics, [{ id: 'views', label: '조회수', value: 1200, unit: 'count', median: 400, deltaPercent: 200, sampleCount: 4 }]);
  assert.equal(줄.source.observedAt, '2026-12-05T03:00:00.000Z');
  const 글 = fs.readFileSync(후속, 'utf8');
  assert.ok(!/example\.com|1234-5678|igsh/.test(글), 글);
  // 운영 사본 남은장부 — 같은 운영사본.js 회차가 origin/master로 올린다
  const 남은 = require('../tools/운영사본.js').남은장부읽기(운영상태);
  assert.ok(남은['docs/마케팅/기획장부/후속3편대기.jsonl'], JSON.stringify(남은));
  assert.match(남은['docs/마케팅/기획장부/후속3편대기.jsonl'].이유, /워크스페이스 후속 3편 승인/);
  // 같은 entryId · hitId는 멱등
  assert.equal(동기.후속결정반영({ ...결정, decisionId: '84848484-0000-4000-8000-000000000002' }, { env: 판.env, 후속장부: 후속, 운영상태폴더: 운영상태 }).alreadyApplied, true);
  assert.equal(줄들(후속).length, 1);
  // 남은장부에 적지 못하면 쓰지 않고 ack하지 않는다(다음 동기화에 다시)
  const 다른 = { ...결정, id: 'hit:post-x', entryId: 'post-x', decisionId: '84848484-0000-4000-8000-000000000003' };
  const 실패 = 동기.후속결정반영(다른, { env: 판.env, 후속장부: 후속, 운영상태폴더: 운영상태, _남은장부적기: () => { throw new Error('잠김'); } });
  assert.equal(실패.ok, false); assert.equal(줄들(후속).length, 1);
  // 동기화 길: 운영상태폴더를 넘기면 결정반영이 그대로 전달한다
  const 운영상태2 = path.join(판.폴더, 'ops-state-2');
  const connect = async () => ({ post: async (경로, 몸) => (경로 === '/api/logout' ? { ok: true }
    : { ok: true, stored: true, pendingDecisions: 몸.pullDecisions === false ? [] : [{ ...다른, decisionId: '84848484-0000-4000-8000-000000000004' }] }) });
  const r = await 동기.동기화실행(동기옵션(판, { connect, repoRoot: path.join(판.폴더, 'repo'), 운영상태폴더: 운영상태2 }));
  assert.equal(r.ok, true, JSON.stringify(r)); assert.deepEqual(r.acked, ['84848484-0000-4000-8000-000000000004']);
  assert.ok(require('../tools/운영사본.js').남은장부읽기(운영상태2)['docs/마케팅/기획장부/후속3편대기.jsonl']);
  assert.deepEqual(줄들(후속).map((x) => x.entryId), [긴entry, 'post-x']);
});

// ── 2차 교차 검수(ws-5pillars-pcsync-r2-20261207) 회귀 — 시안 미디어 ─────────────────────────────

test('85. [GPT GC1 · 카본 C2] 첨부 해시는 파일이 없을 때(MISSING)만 경로 기록으로 폴백한다 — 0바이트 · 너무 큼 · 링크는 옛 해시를 쓰지 않는다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '폴백.png'); fs.writeFileSync(그림, 그림바이트('폴백 A'));
  const 가 = await 시안보내기(판, 'fb1', 그림);
  const 서버 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  const 카드 = 판의시안(서버.syncs.at(-1), 가.token);
  const 캐시판 = () => 동기.미디어캐시읽기(미디어캐시(판));
  const 기록sha = Object.values(캐시판().paths)[0].sha256;
  assert.equal(동기.첨부해시하나(그림, 캐시판()), 기록sha);
  // ① 0바이트로 덮어쓰는 중 — 옛 해시가 아니라 unreadable 표식, 승인 대조는 미룬다(무효로 확정하지 않는다)
  fs.writeFileSync(그림, '');
  const 빈 = 동기.첨부해시하나(그림, 캐시판());
  assert.match(빈, /^unreadable:[0-9a-f]{32}:EMPTY$/); assert.notEqual(빈, 기록sha);
  const 미룸 = await 승인.외부결정적용({ token: 가.token, decision: 'approve', fingerprint: 카드.fingerprint, decisionId: 'gc1-empty' }, { env: 판.env, 장부: 판.장부 });
  assert.deepEqual([미룸.ok, 미룸.reason], [false, 'MEDIA_BUSY']);
  assert.equal(동기.고아무효인가({ id: `pv:${가.token}`, fingerprint: 카드.fingerprint }, { env: 판.env, 시안상태파일: 판.시안상태 }), false);
  const 서버2 = 가짜미디어서버({ 응답들: [{ pendingDecisions: [{ decisionId: '85858585-0000-4000-8000-000000000001', id: `pv:${가.token}`, kind: 'preview-approval', fingerprint: 카드.fingerprint, decision: 'approve', decidedAt: new Date().toISOString() }] }] });
  const s2 = await 동기.동기화실행(동기옵션(판, { connect: 서버2.connect }));
  assert.deepEqual([s2.acked, s2.invalidAcked, s2.deferred.length], [[], [], 1], JSON.stringify(s2));
  assert.ok(!판의시안(서버2.syncs[0], 가.token), '읽을 수 없는 첨부의 옛 미리보기를 새 지문과 섞어 올리지 않는다');
  // ② 25 MiB 초과 · 심볼릭 링크 — invalid 표식(옛 승인과 맞지 않는다)
  fs.truncateSync(그림, 25 * 1024 * 1024 + 1);
  assert.match(동기.첨부해시하나(그림, 캐시판()), /^invalid:[0-9a-f]{32}:TOO_LARGE$/);
  if (process.platform !== 'win32') {
    const 진짜 = path.join(판.폴더, '진짜.png'); fs.writeFileSync(진짜, 그림바이트('폴백 A'));
    fs.rmSync(그림); fs.symlinkSync(진짜, 그림);
    assert.match(동기.첨부해시하나(그림, 캐시판()), /^invalid:[0-9a-f]{32}:SYMLINK$/);
  }
  // ③ 파일이 디스크에 없을 때만 경로 기록(마지막으로 올린 내용)의 해시를 쓴다
  fs.rmSync(그림);
  assert.equal(동기.첨부해시하나(그림, 캐시판()), 기록sha);
  assert.match(동기.첨부해시하나(path.join(판.폴더, '모르는.png'), 캐시판()), /^missing:/);
  // ④ 같은 파일을 되살리면 옛 승인이 다시 맞는다
  fs.writeFileSync(그림, 그림바이트('폴백 A'));
  const 됨 = await 승인.외부결정적용({ token: 가.token, decision: 'approve', fingerprint: 카드.fingerprint, decisionId: 'gc1-back' }, { env: 판.env, 장부: 판.장부 });
  assert.equal(됨.ok, true, JSON.stringify(됨));
});

test('86. [GPT GC1] 올린 미디어(미리보기)와 지문은 같은 바이트 — 업로드 뒤 A → B로 바뀌면 그 판에서 빼고 B를 다시 올릴 대상으로 알린다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '바뀜.png'); fs.writeFileSync(그림, 그림바이트('업로드 A'));
  const 가 = await 시안보내기(판, 'ab1', 그림);
  const 서버 = 가짜미디어서버();
  // 업로드는 파일을 한 번 읽어 그 바이트로 해시 · 업로드 · 경로 기록(fstat 판)을 확정한다
  const 준비 = await 동기.시안미디어준비({ env: 판.env, 시안상태파일: 판.시안상태, connect: 서버.ws });
  const 표 = 준비.표;
  const shaA = require('node:crypto').createHash('sha256').update(그림바이트('업로드 A')).digest('hex');
  assert.equal(표.get(가.token)[0].sha256, shaA); assert.equal(서버.올림[0].sha, shaA);
  const 기록 = Object.values(동기.미디어캐시읽기(미디어캐시(판)).paths)[0];
  const st = fs.statSync(그림);
  assert.deepEqual([기록.sha256, 기록.size, 기록.mtimeMs, 기록.ctimeMs], [shaA, st.size, st.mtimeMs, st.ctimeMs]);
  // 업로드 직후 같은 경로가 B로 바뀌었다 — 옛 A 미리보기 + 새 B 지문을 싣지 않는다
  fs.writeFileSync(그림, 그림바이트('업로드 뒤 바뀐 B'));
  const 짓기 = (미디어표) => 동기.스냅샷짓기({ env: 판.env, 시안상태파일: 판.시안상태, 전환점검포함: false, 미디어표 });
  const 섞임 = 짓기(표);
  assert.equal(섞임.snapshot.items.some((x) => x.id === `pv:${가.token}`), false);
  assert.deepEqual(섞임.mediaStale, [가.token]);
  // A가 /sync로 게시된 뒤(GE3 posted) 다시 준비하면 B를 올리고 B의 미리보기 · B의 지문이 함께 오른다
  동기.토큰게시표시(미디어캐시(판), new Map([[가.token, 표.get(가.token)]]));
  const 다시 = await 동기.시안미디어준비({ env: 판.env, 시안상태파일: 판.시안상태, connect: 서버.ws });
  const 맞음 = 짓기(다시.표);
  const 카드 = 맞음.snapshot.items.find((x) => x.id === `pv:${가.token}`);
  const shaB = require('node:crypto').createHash('sha256').update(그림바이트('업로드 뒤 바뀐 B')).digest('hex');
  assert.equal(서버.올림.at(-1).sha, shaB);
  assert.equal(카드.meta.media[0].id, 서버.올림.at(-1).id);
  assert.equal(카드.fingerprint, 승인.시안지문(시안항목(판, 가.token), [shaB]));
  assert.deepEqual(맞음.mediaStale, []);
  // 동기화 길: 불일치 시안이 남은 채 업로드할 시간이 없으면 미업로드로 센다
  fs.writeFileSync(그림, 그림바이트('또 바뀐 C'));
  const 서버2 = 가짜미디어서버();
  const 기동들 = [];
  const r = await 동기.동기화실행(동기옵션(판, { connect: 서버2.connect, 시간제한ms: 1500, 트리거: true, 기동: (인자, 옵션) => { 기동들.push({ 인자, 옵션 }); return { unref() {} }; } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(!판의시안(서버2.syncs[0], 가.token), 'C를 옛 미디어와 섞어 올리지 않는다');
  assert.equal(기동들.length, 1, '못 올린 C는 백그라운드 업로드로 넘긴다');
});

test('87. [GPT GB8] 같은 크기 · 같은 수정 시각으로 내용만 바꾼 시안 — 지문이 바뀌고 옛 승인은 막힌다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '같은크기.png');
  const A = 그림바이트('내용 AAAA'); const B = 그림바이트('내용 BBBB');
  assert.equal(A.length, B.length);
  const 고정때 = 1796000000; // 초 단위 — utimes는 밀리초 아래를 잘라 같은 값으로 되돌릴 수 있게 정수로 박는다
  fs.writeFileSync(그림, A); fs.utimesSync(그림, 고정때, 고정때);
  const 가 = await 시안보내기(판, 'gb8', 그림);
  const 서버 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  const 지문A = 판의시안(서버.syncs.at(-1), 가.token).fingerprint;
  const 앞 = fs.statSync(그림);
  fs.writeFileSync(그림, B);
  fs.utimesSync(그림, 고정때, 고정때);
  const 뒤 = fs.statSync(그림);
  assert.deepEqual([뒤.size, 뒤.mtimeMs], [앞.size, 앞.mtimeMs], '크기 · 수정 시각이 같다');
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  const 카드B = 판의시안(서버.syncs.at(-1), 가.token);
  assert.notEqual(카드B.fingerprint, 지문A, '내용이 바뀌면 지문도 바뀐다');
  assert.equal(서버.올림.length, 2, 'B를 새로 올렸다');
  assert.equal(서버.올림[1].sha, require('node:crypto').createHash('sha256').update(B).digest('hex'));
  const 옛 = await 승인.외부결정적용({ token: 가.token, decision: 'approve', fingerprint: 지문A, decisionId: 'gb8-old' }, { env: 판.env, 장부: 판.장부 });
  assert.deepEqual([옛.ok, 옛.reason], [false, 'FINGERPRINT_MISMATCH']);
  assert.equal(시안항목(판, 가.token).status, 'pending');
});

test('88. [GPT GB9] 실제 작업실 연결 꼴(headers() + fetch) — 바이너리 POST · HEAD에 세션 쿠키 · origin · CSRF 머리를 싣는다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '연결.png'); const 바이트 = 그림바이트('작업실 연결');
  fs.writeFileSync(그림, 바이트);
  const 부름 = [];
  // tools/작업실예약.js의 연결 객체와 같은 꼴: base · origin · cookie · csrf · headers(extra) · fetch(url, init)
  const ws = {
    base: 'https://company.example.test', origin: 'https://company.example.test', cookie: 'synk_company_session=세션값', csrf: 'csrf-토큰',
    headers(extra = {}) { return { cookie: this.cookie, origin: this.origin, 'x-csrf-token': this.csrf || '', ...extra }; },
    fetch: async (url, init) => {
      부름.push({ url, method: init.method, headers: { ...init.headers }, body: init.body, redirect: init.redirect, signal: init.signal });
      if (init.method === 'HEAD') return { status: 200, text: async () => '' };
      return { status: 201, text: async () => JSON.stringify({ ok: true, media: { id: '88888888-0000-4000-8000-000000000001', kind: 'image', mimeType: 'image/png', byteSize: 바이트.length } }) };
    },
  };
  const 캐시 = path.join(판.폴더, 'cache.json');
  let 지금 = Date.parse('2026-12-07T03:00:00Z');
  const r = await 동기.시안미디어올리기(그림, { connect: ws, cacheFile: 캐시, env: 판.env, now: () => 지금 });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.uploaded, true);
  const 올림 = 부름[0];
  assert.equal(올림.url, 'https://company.example.test/api/ops-approvals/media'); assert.equal(올림.method, 'POST'); assert.equal(올림.redirect, 'error');
  assert.deepEqual([올림.headers.cookie, 올림.headers.origin, 올림.headers['x-csrf-token'], 올림.headers['content-type'], 올림.headers['x-file-name']],
    ['synk_company_session=세션값', 'https://company.example.test', 'csrf-토큰', 'image/png', 'preview.png']);
  assert.ok(Buffer.isBuffer(올림.body) && 올림.body.equals(바이트), '파일 바이트를 그대로 보낸다');
  assert.ok(올림.signal, '마감 신호가 붙는다');
  // 7일이 지나면 HEAD로 살아 있는지 본다 — 같은 인증 머리
  지금 += 8 * 24 * 3600_000;
  const h = await 동기.시안미디어올리기(그림, { connect: ws, cacheFile: 캐시, env: 판.env, now: () => 지금 });
  assert.deepEqual([h.ok, h.cached, h.checked], [true, true, true]);
  const 머리 = 부름[1];
  assert.equal(머리.method, 'HEAD'); assert.equal(머리.url, 'https://company.example.test/api/ops-approvals/media/88888888-0000-4000-8000-000000000001');
  assert.deepEqual([머리.headers.cookie, 머리.headers['x-csrf-token']], ['synk_company_session=세션값', 'csrf-토큰']);
  assert.equal(머리.body, undefined);
});

test('89. [GPT GC2] 10초 비차단 회차에서 못 올린 첨부는 미디어만 올리는 detached 자식으로 넘긴다 — 중복 기동은 잠금으로 막는다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '큰시안.png'); fs.writeFileSync(그림, 그림바이트('큰 시안'));
  const 가 = await 시안보내기(판, 'bg1', 그림);
  const 기동들 = [];
  const 기동 = (인자, 옵션) => { 기동들.push({ 인자, 옵션 }); return { on() {}, unref() {} }; };
  // ① 마감까지 2초가 안 남아 업로드를 건너뛴 회차(dryRun false · 트리거) → 한 번 띄운다
  const 서버 = 가짜미디어서버();
  const r = await 동기.동기화실행(동기옵션(판, { connect: 서버.connect, 시간제한ms: 1500, 트리거: true, 기동 }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(서버.올림.length, 0); assert.equal(r.media.remaining, 1);
  assert.equal(기동들.length, 1); assert.deepEqual(r.media.background, { ok: true, started: true });
  const { 인자, 옵션 } = 기동들[0];
  assert.equal(path.basename(인자[0]), '워크스페이스승인동기.js'); assert.ok(인자.includes('--실행') && 인자.includes('--미디어만'));
  assert.equal(옵션.detached, true); assert.equal(옵션.shell, false); assert.equal(옵션.stdio, 'ignore');
  // ② 트리거가 아니거나(직접 CLI) 시간이 넉넉하면 띄우지 않는다
  기동들.length = 0;
  await 동기.동기화실행(동기옵션(판, { connect: 가짜미디어서버().connect, 시간제한ms: 1500, 기동 }));
  assert.equal(기동들.length, 0, '트리거가 아니면 띄우지 않는다');
  // ③ 다른 자식이 미디어 잠금을 쥐고 있으면 띄우지 않는다
  const ack = 동기.기본ack경로(판.env);
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const 잠금 = OS잠금(path.join(path.dirname(ack), 'ws-media-upload.lock.sqlite'), { 기다림ms: 0 });
  assert.deepEqual(동기.미디어뒤로기동({ env: 판.env, ack경로: ack, 기동 }), { ok: true, started: false, reason: 'ALREADY_RUNNING' });
  assert.equal(기동들.length, 0);
  assert.equal((await 동기.동기화실행(동기옵션(판, { connect: 가짜미디어서버().connect, 미디어만: true }))).reason, 'BUSY', '자식끼리도 겹치지 않는다');
  잠금.풀기();
  // ④ 자식(미디어만): /sync 없이 첨부만 끝까지 올려 캐시에 기록한다 → 다음 회차는 캐시로 바로 카드를 싣는다
  const 서버2 = 가짜미디어서버();
  const m = await 동기.동기화실행(동기옵션(판, { connect: 서버2.connect, 미디어만: true, 시간제한ms: 120_000 }));
  assert.deepEqual([m.ok, m.mediaOnly, m.uploaded, m.remaining], [true, true, 1, 0], JSON.stringify(m));
  assert.equal(서버2.syncs.length, 0, '판 · 결정은 주고받지 않는다');
  const 서버3 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버3.connect, 시간제한ms: 1500 }));
  assert.equal(서버3.올림.length, 0); assert.ok(판의시안(서버3.syncs[0], 가.token)?.meta.media.length === 1, '캐시로 첫 판에 실린다');
  // 입구: 미리보기(--실행 없음)는 네트워크 0회, 모르는 옵션은 거절
  assert.equal((await 동기.미디어만입구(['--미디어만', '--ack파일', ack])).reason, 'DRY_RUN');
  await assert.rejects(() => 동기.미디어만입구(['--실행']), /--미디어만/);
  await assert.rejects(() => 동기.미디어만입구(['--미디어만', '--모름']), /모르는 옵션/);
  // 시험 자리에서는 기동 주입 없이 실제 자식을 띄우지 않는다
  const 서버4 = 가짜미디어서버();
  fs.writeFileSync(그림, 그림바이트('다시 바뀐 큰 시안'));
  const r4 = await 동기.동기화실행(동기옵션(판, { connect: 서버4.connect, 시간제한ms: 1500, 트리거: true }));
  assert.equal(r4.media.background, undefined);
});

test('90. [GPT GC6] dryRun 미리보기는 미디어 캐시 · 경로 기록을 한 번도 쓰지 않는다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '미리.png'); fs.writeFileSync(그림, 그림바이트('미리보기'));
  await 시안보내기(판, 'dry1', 그림);
  await 동기.동기화실행(동기옵션(판, { connect: 가짜미디어서버().connect }));
  // 경로 기록을 지우고 확인 시각을 낡게 만든다 — 예전에는 미리보기가 경로 기록을 다시 썼다
  const 캐시 = JSON.parse(fs.readFileSync(미디어캐시(판), 'utf8'));
  캐시.paths = {};
  for (const x of Object.values(캐시.entries)) x.checkedAt = '2026-01-01T00:00:00.000Z';
  fs.writeFileSync(미디어캐시(판), JSON.stringify(캐시));
  const 앞 = fs.readFileSync(미디어캐시(판), 'utf8'); const 앞때 = fs.statSync(미디어캐시(판)).mtimeMs;
  const 쓰기 = [];
  const 원래 = fs.renameSync;
  t.mock.method(fs, 'renameSync', function (a, b) { if (String(b) === 미디어캐시(판)) 쓰기.push(b); return 원래.call(this, a, b); });
  const r = await 동기.동기화실행({ env: 판.env, 전환점검포함: false });
  assert.equal(r.sent, false);
  assert.ok(r.snapshot.items.length >= 1);
  assert.deepEqual(쓰기, [], '캐시 파일을 바꿔 끼우지 않았다');
  assert.equal(fs.readFileSync(미디어캐시(판), 'utf8'), 앞); assert.equal(fs.statSync(미디어캐시(판)).mtimeMs, 앞때);
});

test('91. [GPT GC7] hit: 후속 승인은 followup.slots가 비었으면 대기열에 적지도 ACK하지도 않고 보류한다', async (t) => {
  const 판 = 자리(t);
  const 후속 = path.join(판.폴더, 'repo', 'docs', '마케팅', '기획장부', '후속3편대기.jsonl');
  const 결정 = (followup) => ({ decisionId: '91919191-0000-4000-8000-000000000001', id: 'hit:post-91', kind: 'hit-followup', fingerprint: 'f', decision: 'approve',
    decidedAt: '2026-12-07T01:02:03.000Z', decidedBy: 'admin', ...(followup === undefined ? {} : { followup }) });
  for (const f of [undefined, null, {}, { slots: [] }, { slots: [null, 'x'] }]) {
    const r = 동기.후속결정반영(결정(f), { env: 판.env, 후속장부: 후속 });
    assert.deepEqual([r.ok, r.reason], [false, 'FOLLOWUP_INCOMPLETE'], JSON.stringify(f));
  }
  assert.equal(fs.existsSync(후속), false);
  // 동기화 길: 불완전한 응답은 deferred(ack 없음) → 다음 응답에 slots가 오면 기록 · ACK
  let 차례 = 0; const 받은 = [];
  const connect = async () => ({ post: async (경로, 몸) => {
    if (경로 === '/api/logout') return { ok: true };
    받은.push(JSON.parse(JSON.stringify(몸))); 차례 += 1;
    if (몸.pullDecisions === false) return { ok: true, stored: true, pendingDecisions: [] };
    return { ok: true, stored: true, pendingDecisions: [결정(차례 === 1 ? { title: '원본' } : { title: '원본', slots: [{ slot: 1, label: '1편' }, { slot: 2, label: '2편' }, { slot: 3, label: '3편' }] })] };
  } });
  const 옵션 = 동기옵션(판, { connect, 후속장부: 후속 });
  const r1 = await 동기.동기화실행(옵션);
  assert.deepEqual([r1.acked, r1.deferred.length], [[], 1], JSON.stringify(r1));
  assert.equal(fs.existsSync(후속), false);
  const r2 = await 동기.동기화실행(옵션);
  assert.deepEqual(r2.acked, ['91919191-0000-4000-8000-000000000001']);
  assert.deepEqual(줄들(후속).map((x) => x.slots.length), [3]);
});

// ── 공식 교차 검수(GPT GC4~GC9 · GD1 · 카본 C2 · C3 · D1) 회귀 ─────────────────────────────

const 내용해시 = (b) => require('node:crypto').createHash('sha256').update(b).digest('hex');
/** 시안 항목 칸을 고쳐 쓴다(시험용) */
function 시안고치기(판, token, 고침) {
  const 상태 = JSON.parse(fs.readFileSync(판.시안상태, 'utf8'));
  고침(상태.items[token]);
  fs.writeFileSync(판.시안상태, JSON.stringify(상태));
}

test('92. [GPT GC4] 첨부 [A, B]가 [B, A]로 맞바뀌면 순서대로 대조해 그 판에서 뺀다', async (t) => {
  const 판 = 자리(t);
  const a = path.join(판.폴더, '첫.png'); const b = path.join(판.폴더, '둘.png');
  fs.writeFileSync(a, 그림바이트('A 시안')); fs.writeFileSync(b, 그림바이트('B 시안'));
  const 가 = await 시안보내기(판, 'sw1', a);
  시안고치기(판, 가.token, (it) => { it.첨부목록 = [a, b]; delete it.첨부해시; });
  const 서버 = 가짜미디어서버();
  const 준비 = await 동기.시안미디어준비({ env: 판.env, 시안상태파일: 판.시안상태, connect: 서버.ws });
  assert.deepEqual(준비.표.get(가.token).map((m) => m.sha256), [내용해시(그림바이트('A 시안')), 내용해시(그림바이트('B 시안'))]);
  const 짓기 = (표) => 동기.스냅샷짓기({ env: 판.env, 시안상태파일: 판.시안상태, 전환점검포함: false, 미디어표: 표 });
  assert.ok(짓기(준비.표).snapshot.items.some((x) => x.id === `pv:${가.token}`));
  // 내용을 맞바꾼다 — 정렬하면 같은 집합이라 예전에는 옛 미리보기 순서를 그대로 실었다
  fs.writeFileSync(a, 그림바이트('B 시안')); fs.writeFileSync(b, 그림바이트('A 시안'));
  const 바뀜 = 짓기(준비.표);
  assert.equal(바뀜.snapshot.items.some((x) => x.id === `pv:${가.token}`), false);
  assert.deepEqual(바뀜.mediaStale, [가.token]);
});

test('93. [GPT GC5] 첨부가 [A, A, B]로 겹쳐도 choices[i].mediaId는 원래 자리 파일의 media를 가리키고 서버 정규화를 통과한다', async (t) => {
  const 판 = 자리(t);
  const s = await 서버(t);
  const a = path.join(판.폴더, 'a.png'); const a2 = path.join(판.폴더, 'a2.png'); const b = path.join(판.폴더, 'b.png');
  fs.writeFileSync(a, 그림바이트('같은 A')); fs.copyFileSync(a, a2); fs.writeFileSync(b, 그림바이트('다른 B'));
  const 가 = await 시안보내기(판, 'dup5', a);
  시안고치기(판, 가.token, (it) => { it.첨부목록 = [a, a2, b]; it.후보 = ['A', 'B', 'C']; delete it.첨부해시; });
  const 미디어서버 = 가짜미디어서버();
  const r = await 동기.동기화실행(동기옵션(판, { connect: 미디어서버.connect }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(미디어서버.올림.length, 2, '같은 내용은 한 번만 올린다');
  const idA = 미디어서버.올림.find((x) => x.sha === 내용해시(그림바이트('같은 A'))).id;
  const idB = 미디어서버.올림.find((x) => x.sha === 내용해시(그림바이트('다른 B'))).id;
  const 판몸 = 미디어서버.syncs.at(-1);
  const 카드 = 판의시안(판몸, 가.token);
  assert.deepEqual(카드.meta.choices.map((c) => [c.index, c.mediaId]), [[0, idA], [1, idA], [2, idB]]);
  assert.deepEqual(카드.meta.media.map((m) => [m.id, m.label]), [[idA, '시안 1'], [idB, '시안 3']]);
  const 정규 = s.normalize(판몸, { now: Date.now() });
  const 정규카드 = 정규.items.find((x) => x.id === `pv:${가.token}`);
  assert.deepEqual(정규카드.meta.choices.map((c) => c.mediaId), [idA, idA, idB]);
  // 후보 수와 첨부 수가 다르면 mediaId를 잇지 않는다
  const 표 = new Map([[가.token, [{ id: idA, kind: 'image', mimeType: 'image/png' }, { id: idA, kind: 'image', mimeType: 'image/png' }, { id: idB, kind: 'image', mimeType: 'image/png' }]]]);
  const 둘 = 동기.시안항목({ ...시안항목(판, 가.token), 후보: ['A', 'B'] }, { 미디어표: 표 });
  assert.ok(둘.meta.choices.every((c) => c.mediaId === undefined));
});

test('94. [GPT GC6] 미디어읽기판 — 링크는 열기 전에 거절하고, 열기 · 읽기 사이 경로 바꿔치기(TOCTOU)는 CHANGED로 막는다', (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '진짜.png'); fs.writeFileSync(그림, 그림바이트('진짜'));
  const 딴 = path.join(판.폴더, '딴.png');
  assert.equal(동기.미디어읽기판(그림).버퍼.equals(그림바이트('진짜')), true);
  // ① 심볼릭 링크(만들 수 없는 환경이면 건너뛴다)
  const 링크 = path.join(판.폴더, '링크.png');
  let 링크됨 = true;
  try { fs.symlinkSync(그림, 링크); } catch { 링크됨 = false; }
  if (링크됨) {
    let 오류 = null; const 원래열기 = fs.openSync; let 열림 = 0;
    fs.openSync = (...a) => { 열림++; return 원래열기(...a); };
    try { 동기.미디어읽기판(링크); } catch (e) { 오류 = e; } finally { fs.openSync = 원래열기; }
    assert.equal(오류?.reason, 'SYMLINK'); assert.equal(열림, 0, '링크는 열지도 않는다');
  } else t.diagnostic('심볼릭 링크를 만들 수 없어 링크 거절 확인은 건너뛴다');
  // ② lstat 뒤 · 열기 전에 다른 파일로 바꿔치기 → fstat(dev · ino)가 lstat와 달라 CHANGED
  const 바꿔치기 = (이름, 동작) => {
    const 원래 = fs[이름]; let 한번 = false;
    fs[이름] = (...a) => { if (!한번) { 한번 = true; if (이름 === 'readSync') { const n = 원래(...a); 동작(); return n; } 동작(); } return 원래(...a); };
    return () => { fs[이름] = 원래; };
  };
  fs.writeFileSync(딴, 그림바이트('진짜')); // 같은 크기 · 같은 내용이어도 다른 inode
  let 되돌림 = 바꿔치기('openSync', () => fs.renameSync(딴, 그림));
  try { assert.throws(() => 동기.미디어읽기판(그림), (e) => e.reason === 'CHANGED'); } finally { 되돌림(); }
  // ③ 다 읽은 직후 경로를 다른 파일(또는 링크)로 바꿔치기 → 읽은 뒤 lstat가 달라 CHANGED
  fs.writeFileSync(딴, 그림바이트('가짜'));
  if (process.platform !== 'win32') {
    되돌림 = 바꿔치기('readSync', () => fs.renameSync(딴, 그림));
    try { assert.throws(() => 동기.미디어읽기판(그림), (e) => e.reason === 'CHANGED'); } finally { 되돌림(); }
    if (링크됨) {
      const 원본 = path.join(판.폴더, '원본.png'); fs.writeFileSync(원본, 그림바이트('원본'));
      fs.writeFileSync(그림, 그림바이트('진짜'));
      되돌림 = 바꿔치기('readSync', () => { fs.rmSync(그림); fs.symlinkSync(원본, 그림); });
      try { assert.throws(() => 동기.미디어읽기판(그림), (e) => e.reason === 'CHANGED'); } finally { 되돌림(); }
    }
  } else {
    // Windows는 fd가 열린 파일 위로 rename하면 EPERM이라, 읽은 직후 다음 lstat(그림) 한 번만 가로채 사후 lstat 분기를 본다.
    const 원래lstat = fs.lstatSync; const 원래read = fs.readSync;
    const 읽은뒤lstat = (가짜) => {
      let 무장 = false; let 씀 = false;
      fs.readSync = (...a) => { const n = 원래read(...a); 무장 = true; return n; };
      fs.lstatSync = (경로, ...a) => {
        if (무장 && !씀 && path.resolve(String(경로)) === path.resolve(그림)) { 씀 = true; return 가짜(); }
        return 원래lstat(경로, ...a);
      };
      return () => { fs.lstatSync = 원래lstat; fs.readSync = 원래read; return 씀; };
    };
    // 다른 파일(다른 inode)로 바뀜
    되돌림 = 읽은뒤lstat(() => 원래lstat(딴));
    let 씀 = false;
    try { assert.throws(() => 동기.미디어읽기판(그림), (e) => e.reason === 'CHANGED'); } finally { 씀 = 되돌림(); }
    assert.equal(씀, true, '읽은 뒤 lstat를 가로챘다');
    // 링크로 바뀜
    되돌림 = 읽은뒤lstat(() => { const 진짜 = 원래lstat(그림); return Object.assign(Object.create(Object.getPrototypeOf(진짜)), 진짜, { isSymbolicLink: () => true }); });
    try { assert.throws(() => 동기.미디어읽기판(그림), (e) => e.reason === 'CHANGED'); } finally { 씀 = 되돌림(); }
    assert.equal(씀, true, '읽은 뒤 lstat를 가로챘다');
    assert.equal(동기.미디어읽기판(그림).버퍼.length > 0, true, '복구 뒤에는 다시 읽힌다');
  }
});

test('95. [GPT GC7 · 카본 C2] 시안미디어준비는 미디어만올리기와 같은 OS 잠금을 쥔다 — 바쁘면 올리지도 캐시를 쓰지도 않고, 캐시는 최신 판과 합쳐 쓴다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '잠금.png'); fs.writeFileSync(그림, 그림바이트('잠금 시안'));
  const 가 = await 시안보내기(판, 'lk1', 그림);
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const ack = 동기.기본ack경로(판.env);
  const 잠금 = OS잠금(path.join(path.dirname(ack), 'ws-media-upload.lock.sqlite'), { 기다림ms: 0 });
  assert.equal(잠금.busy, undefined);
  const 서버 = 가짜미디어서버();
  try {
    const 바쁨 = await 동기.시안미디어준비({ env: 판.env, 시안상태파일: 판.시안상태, connect: 서버.ws });
    assert.equal(바쁨.busy, true); assert.equal(서버.올림.length, 0); assert.equal(fs.existsSync(미디어캐시(판)), false, '캐시를 쓰지 않는다');
    // 동기화 길도 같은 잠금을 본다 — 백그라운드 자식이 올리는 동안 겹쳐 올리지 않는다
    const r = await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
    assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(서버.올림.length, 0);
    assert.equal(fs.existsSync(미디어캐시(판)), false);
  } finally { 잠금.풀기(); }
  const 풀림 = await 동기.시안미디어준비({ env: 판.env, 시안상태파일: 판.시안상태, connect: 서버.ws });
  assert.equal(풀림.busy, undefined); assert.equal(서버.올림.length, 1); assert.equal(풀림.표.get(가.token).length, 1);
  // 캐시 합치기: 옛 사본으로 쓰더라도 그 사이 다른 프로세스가 적은 기록을 지우지 않고, 더 늦은 확인 시각이 이긴다
  const 캐시 = 미디어캐시(판);
  const 옛 = 동기.미디어캐시읽기(캐시);
  const [sha0] = Object.keys(옛.entries);
  const 남 = 동기.미디어캐시읽기(캐시);
  const 새sha = 'b'.repeat(64);
  남.entries[새sha] = { id: '95959595-0000-4000-8000-000000000001', kind: 'image', mimeType: 'image/png', byteSize: 3, uploadedAt: '2099-01-01T00:00:00.000Z', checkedAt: '2099-01-01T00:00:00.000Z' };
  남.entries[sha0].checkedAt = '2099-01-01T00:00:00.000Z';
  동기.미디어캐시쓰기(캐시, 남);
  const 내sha = 'c'.repeat(64);
  옛.entries[내sha] = { id: '95959595-0000-4000-8000-000000000002', kind: 'image', mimeType: 'image/png', byteSize: 4, uploadedAt: '2098-01-01T00:00:00.000Z', checkedAt: '2098-01-01T00:00:00.000Z' };
  동기.미디어캐시쓰기(캐시, 옛);
  const 합 = 동기.미디어캐시읽기(캐시);
  assert.ok(합.entries[새sha] && 합.entries[내sha], '양쪽 기록이 모두 남는다');
  assert.equal(합.entries[sha0].checkedAt, '2099-01-01T00:00:00.000Z', '더 늦은 확인 시각이 이긴다');
  assert.equal(Object.keys(합.paths).length, 1, '경로 기록도 잃지 않는다');
  // 일부러 뺀 기록은 합칠 때 되살리지 않는다
  assert.equal(동기.미디어캐시빼기(캐시, ['95959595-0000-4000-8000-000000000001']), 1);
  assert.equal(동기.미디어캐시읽기(캐시).entries[새sha], undefined);
});

test('96. [카본 C3] 운영상태폴더를 주고 미디어캐시파일을 빼면 캐시는 그 폴더의 ws-media-cache.json이고 백그라운드 자식에도 같은 경로를 넘긴다', async (t) => {
  const 판 = 자리(t);
  const 운영 = path.join(판.폴더, '운영상태');
  const 그림 = path.join(판.폴더, '운영.png'); fs.writeFileSync(그림, 그림바이트('운영 시안'));
  const 가 = await 시안보내기(판, 'c3a', 그림);
  const 서버 = 가짜미디어서버();
  const r = await 동기.동기화실행(동기옵션(판, { connect: 서버.connect, 운영상태폴더: 운영 }));
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(서버.올림.length, 1);
  const 캐시 = path.join(운영, 'ws-media-cache.json');
  assert.equal(fs.existsSync(캐시), true); assert.equal(fs.existsSync(미디어캐시(판)), false, '기본 AppData 캐시로 떨어지지 않는다');
  assert.ok(Object.keys(동기.미디어캐시읽기(캐시).paths).length === 1);
  // 업로드할 시간이 없는 트리거 회차 → 백그라운드 자식 인자에 같은 캐시 경로
  const 나그림 = path.join(판.폴더, '운영2.png'); fs.writeFileSync(나그림, 그림바이트('운영 시안 둘'));
  await 시안보내기(판, 'c3b', 나그림);
  const 기동들 = [];
  const 기동 = (인자, 옵션) => { 기동들.push({ 인자, 옵션 }); return { on() {}, unref() {} }; };
  await 동기.동기화실행(동기옵션(판, { connect: 가짜미디어서버().connect, 운영상태폴더: 운영, 시간제한ms: 1500, 트리거: true, 기동 }));
  assert.equal(기동들.length, 1);
  const 인자 = 기동들[0].인자;
  assert.equal(인자[인자.indexOf('--미디어캐시') + 1], path.resolve(캐시));
  void 가;
});

test('97. [GPT GC8] 경로 기록 열쇠는 NFC로 바꾸지 않는다 — NFD 이름과 NFC 이름은 서로 다른 파일이다', async (t) => {
  if (process.platform === 'darwin') { t.skip('macOS는 파일 시스템이 이름을 정규화한다'); return; }
  const 판 = 자리(t);
  const NFD = path.join(판.폴더, '각.png');  // 「각」 NFD(자모 셋)
  const NFC = NFD.normalize('NFC');
  assert.notEqual(NFD, NFC);
  fs.writeFileSync(NFD, 그림바이트('자모 이름')); fs.writeFileSync(NFC, 그림바이트('완성형 이름'));
  const 가 = await 시안보내기(판, 'nfd1', NFD);
  const 서버 = 가짜미디어서버();
  const 준비 = await 동기.시안미디어준비({ env: 판.env, 시안상태파일: 판.시안상태, connect: 서버.ws });
  assert.equal(준비.표.get(가.token).length, 1);
  const 열쇠들 = Object.keys(동기.미디어캐시읽기(미디어캐시(판)).paths);
  // Windows의 경로열쇠는 드라이브 · 경로 대소문자만 소문자로 맞추고 NFD를 NFC로 바꾸지 않는다
  const 기대열쇠 = process.platform === 'win32' ? path.resolve(NFD).toLowerCase() : path.resolve(NFD);
  const nfc열쇠 = process.platform === 'win32' ? path.resolve(NFC).toLowerCase() : path.resolve(NFC);
  assert.deepEqual(열쇠들, [기대열쇠]);
  assert.notEqual(열쇠들[0], nfc열쇠);
  // NFC 이름의 파일을 지워도 NFD 시안의 해시는 NFD 파일 그대로다
  fs.rmSync(NFC);
  assert.deepEqual(동기.시안첨부해시들(시안항목(판, 가.token), { env: 판.env }), [내용해시(그림바이트('자모 이름'))]);
});

test('98. [GPT GC9] 첨부가 옮겨지고 경로 기록도 없어 missing: 표식만 남으면 고아 결정을 무효로 확정하지 않는다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '옮김.png'); fs.writeFileSync(그림, 그림바이트('옮길 시안'));
  const 가 = await 시안보내기(판, 'gc9', 그림);
  const 지문 = 동기.시안카드지문(시안항목(판, 가.token), { env: 판.env });
  const d = { id: `pv:${가.token}`, kind: 'preview-approval', fingerprint: 지문, decisionId: '98989898-0000-4000-8000-000000000001' };
  const 옵션 = { env: 판.env, 시안상태파일: 판.시안상태 };
  assert.equal(동기.고아무효인가(d, 옵션), false, '같은 파일이면 무효가 아니다');
  fs.renameSync(그림, path.join(판.폴더, '다른곳.png'));
  assert.ok(동기.시안첨부해시들(시안항목(판, 가.token), { env: 판.env })[0].startsWith('missing:'));
  assert.equal(동기.고아무효인가(d, 옵션), false, '옮겨졌을 뿐 바꿔치기 증거가 없다');
  // 같은 경로에 다른 내용이 있으면(바꿔치기) 여전히 무효다
  fs.writeFileSync(그림, 그림바이트('바꿔친 시안'));
  assert.equal(동기.고아무효인가(d, 옵션), true);
});

test('99. [GPT GD1] --파일 등록 때 첨부 해시를 state에 적고, 첫 동기화 전에 파일이 바뀌었으면 바뀐 시안을 올리지 않는다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '등록.png'); fs.writeFileSync(그림, 그림바이트('등록 A'));
  const 가 = await 시안보내기(판, 'gd1', 그림);
  assert.equal(가.ok, true, JSON.stringify(가));
  assert.deepEqual(시안항목(판, 가.token).첨부해시, [내용해시(그림바이트('등록 A'))]);
  // 첫 동기화 전에 같은 경로를 B로 바꿨다
  fs.writeFileSync(그림, 그림바이트('바꿔친 B'));
  const 서버 = 가짜미디어서버();
  const r = await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(서버.올림.length, 0, '바뀐 시안은 올리지 않는다');
  assert.ok(서버.syncs.every((몸) => !판의시안(몸, 가.token)), '판에도 싣지 않는다');
  assert.ok(r.media.failed.some((x) => x.token === 가.token && x.reason === 'HASH_MISMATCH'), JSON.stringify(r.media));
  // 등록 때 내용으로 돌려놓으면 올라간다
  fs.writeFileSync(그림, 그림바이트('등록 A'));
  const 서버2 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버2.connect }));
  assert.equal(서버2.올림.length, 1); assert.equal(서버2.올림[0].sha, 내용해시(그림바이트('등록 A')));
  assert.ok(판의시안(서버2.syncs.at(-1), 가.token)?.meta.media.length === 1);
});

test('100. [카본 D1] 외부결정적용 — 이미 닫힌 시안은 첨부를 해시하지 않고 곧바로 NOT_PENDING', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '닫힘.png'); fs.writeFileSync(그림, 그림바이트('닫힌 시안'));
  const 가 = await 시안보내기(판, 'd1', 그림);
  시안고치기(판, 가.token, (it) => { it.status = 'closed'; it.closedAt = new Date().toISOString(); });
  let 해시함 = 0;
  const r = await 승인.외부결정적용({ token: 가.token, decision: 'approve', fingerprint: 'pv:틀린지문', decisionId: 'd1-closed' },
    { env: 판.env, 장부: 판.장부, _첨부해시들: () => { 해시함++; return ['x'.repeat(64)]; } });
  assert.deepEqual([r.ok, r.skipped, r.reason, r.status], [false, true, 'NOT_PENDING', 'closed']);
  assert.equal(해시함, 0, '첨부를 해시하지 않았다');
});

// ── 4차 설계 검토(Fable 5.2 R4) 회귀 ─────────────────────────────

test('101. [R4-P1-1] 앞선 시안이 같은 경로로 올린 기록이 있어도, 반려 뒤 같은 경로로 재등록한 새 시안의 첫 동기화는 등록 해시와 대조한다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '같은자리.png'); fs.writeFileSync(그림, 그림바이트('시안 A'));
  const 가 = await 시안보내기(판, 'r4a', 그림);
  const 서버 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  assert.equal(서버.올림.length, 1, 'A를 올려 경로 기록이 남았다');
  const 기록at = Date.parse(Object.values(동기.미디어캐시읽기(미디어캐시(판)).paths)[0].at);
  assert.ok(Number.isFinite(기록at));
  // A는 오래전에 반려돼 닫혔다(이 동기화의 미디어 대상이 아니다)
  const 옛때 = new Date(Date.now() - 30 * 24 * 3600_000).toISOString();
  시안고치기(판, 가.token, (it) => { it.status = 'closed'; it.closedAt = 옛때; it.decidedAt = 옛때; });
  // 같은 경로를 B로 바꿔 --파일로 재등록 — 등록 시각(sentAt)은 A 업로드 기록보다 늦다
  fs.writeFileSync(그림, 그림바이트('시안 B'));
  const 나 = await 시안보내기(판, 'r4b', 그림);
  assert.equal(나.ok, true, JSON.stringify(나));
  시안고치기(판, 나.token, (it) => { it.sentAt = new Date(기록at + 1000).toISOString(); });
  assert.deepEqual(시안항목(판, 나.token).첨부해시, [내용해시(그림바이트('시안 B'))]);
  // 첫 동기화 전에 같은 경로를 C로 바꿨다 → HASH_MISMATCH로 막고 C를 올리지 않는다
  fs.writeFileSync(그림, 그림바이트('바꿔친 C'));
  const 서버2 = 가짜미디어서버();
  const r = await 동기.동기화실행(동기옵션(판, { connect: 서버2.connect }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(r.media.failed.some((x) => x.token === 나.token && x.reason === 'HASH_MISMATCH'), JSON.stringify(r.media));
  assert.ok(!서버2.올림.some((x) => x.sha === 내용해시(그림바이트('바꿔친 C'))), 'C를 올리지 않는다');
  assert.ok(서버2.syncs.every((몸) => !판의시안(몸, 나.token)), '판에도 싣지 않는다');
  // 동기화 경고에 다시 등록하라는 안내가 실린다(R4-P2-4)
  assert.match(동기.동기화경고('시험', r), /시안 파일이 등록 뒤 바뀌어 올리지 않았어요\(1건\)\. 새 시안으로 다시 등록해 주세요\./);
  // B로 돌려놓으면 정상으로 올라가 판에 실린다
  fs.writeFileSync(그림, 그림바이트('시안 B'));
  const 서버3 = 가짜미디어서버();
  const r3 = await 동기.동기화실행(동기옵션(판, { connect: 서버3.connect }));
  assert.equal(r3.ok, true, JSON.stringify(r3));
  assert.ok(!r3.media.failed.length, JSON.stringify(r3.media));
  assert.deepEqual(서버3.올림.map((x) => x.sha), [내용해시(그림바이트('시안 B'))]);
  assert.ok(판의시안(서버3.syncs.at(-1), 나.token)?.meta.media.length === 1);
  assert.equal(동기.동기화경고('시험', r3), '');
});

test('101-2. [R4-P1-1 · GD2] 이 시안 토큰이 그 자리를 올린 기록(tokens)이 있으면 대조를 생략하고(지문 · 재업로드 규칙이 맡는다), 토큰 기록이 없으면 경로 기록 시각과 상관없이 대조한다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '시각.png'); fs.writeFileSync(그림, 그림바이트('시각 A'));
  const 가 = await 시안보내기(판, 'r4t', 그림);
  const 서버 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  assert.equal(서버.올림.length, 1);
  // 등록 뒤 이미 한 번 올린 경로 — 그 뒤의 변경은 등록 해시로 막지 않는다
  fs.writeFileSync(그림, 그림바이트('시각 B'));
  const 서버2 = 가짜미디어서버();
  const r2 = await 동기.동기화실행(동기옵션(판, { connect: 서버2.connect }));
  assert.ok(!r2.media.failed.some((x) => x.reason === 'HASH_MISMATCH'), JSON.stringify(r2.media));
  assert.equal(서버2.올림.length, 1, '첫 게시 뒤 바뀐 내용은 다시 올린다');
  // 토큰 기록이 없으면(경로 기록이 최신이어도) 생략하지 않고 대조한다 — 경로 기록 시각은 판정에 쓰지 않는다
  const 캐시 = 미디어캐시(판); const 날것 = JSON.parse(fs.readFileSync(캐시, 'utf8'));
  assert.ok(날것.tokens?.[가.token]?.['0'], '토큰 기록이 남았다');
  for (const v of Object.values(날것.paths)) v.at = new Date(Date.now() + 3600_000).toISOString();
  delete 날것.tokens;
  fs.writeFileSync(캐시, JSON.stringify(날것));
  // ack 상태의 게시 기록(r6 GA3)도 없앤다
  const ack = 동기.기본ack경로(판.env); const 날ack = JSON.parse(fs.readFileSync(ack, 'utf8'));
  assert.ok(날ack.postedTokens?.[가.token]?.['0']); delete 날ack.postedTokens; fs.writeFileSync(ack, JSON.stringify(날ack));
  fs.writeFileSync(그림, 그림바이트('시각 C'));
  const 서버3 = 가짜미디어서버();
  const r3 = await 동기.동기화실행(동기옵션(판, { connect: 서버3.connect }));
  assert.ok(r3.media.failed.some((x) => x.token === 가.token && x.reason === 'HASH_MISMATCH'), JSON.stringify(r3.media));
});

test('102. [R4-P2-1] 원본이 옮겨지고 경로 기록도 없어 missing:만 남은 시안에 웹 결정이 오면 FINGERPRINT_MISMATCH로 무효화하지 않고 다음 동기화로 미룬다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '옮겨질.png'); fs.writeFileSync(그림, 그림바이트('옮겨질 시안'));
  const 가 = await 시안보내기(판, 'r4m', 그림);
  const 지문 = 동기.시안카드지문(시안항목(판, 가.token), { env: 판.env });
  fs.renameSync(그림, path.join(판.폴더, '딴데.png'));
  assert.ok(동기.시안첨부해시들(시안항목(판, 가.token), { env: 판.env })[0].startsWith('missing:'));
  const 미룸 = await 승인.외부결정적용({ token: 가.token, decision: 'approve', fingerprint: 지문, decisionId: 'r4m-1' }, { env: 판.env, 장부: 판.장부 });
  assert.deepEqual([미룸.ok, 미룸.reason, Boolean(미룸.skipped)], [false, 'MEDIA_BUSY', false]);
  assert.equal(시안항목(판, 가.token).status, 'pending', '시안은 그대로 대기다');
  // 동기화 길: ack도 무효 ack도 아니고 보류된다
  const 서버 = 가짜미디어서버({ 응답들: [{ pendingDecisions: [{ decisionId: '10210210-0000-4000-8000-000000000001', id: `pv:${가.token}`, kind: 'preview-approval', fingerprint: 지문, decision: 'approve', decidedAt: new Date().toISOString() }] }] });
  const r = await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  assert.deepEqual([r.acked, r.invalidAcked, r.deferred.length], [[], [], 1], JSON.stringify(r));
  assert.ok(!(서버.syncs.at(-1).invalidAckIds || []).includes('10210210-0000-4000-8000-000000000001'));
});

test('103. [R4-P2-4] 동기화경고 — HASH_MISMATCH(미디어만 올리기 결과 포함)는 다시 등록 안내를 한 줄 남기고, 다른 경고와 함께면 이어 붙인다', () => {
  const 실패 = [{ token: 'a', reason: 'HASH_MISMATCH' }, { token: 'b', reason: 'HASH_MISMATCH' }, { token: 'c', reason: 'UPLOAD_FAILED' }];
  const 안내 = '시안 파일이 등록 뒤 바뀌어 올리지 않았어요(2건). 새 시안으로 다시 등록해 주세요.';
  assert.equal(동기.동기화경고('앞', { ok: true, media: { failed: 실패 } }), 안내);
  assert.equal(동기.동기화경고('앞', { ok: true, mediaOnly: true, failed: 실패 }), 안내);
  assert.equal(동기.동기화경고('앞', { ok: true, first: { stored: false, reason: 'X' }, media: { failed: 실패 } }), `운영 승인함 동기화(앞): 서버가 판을 저장하지 않았다(X) / ${안내}`);
  assert.equal(동기.동기화경고('앞', { ok: true, media: { failed: [{ reason: 'UPLOAD_FAILED' }] } }), '');
  assert.equal(동기.동기화경고('앞', { skipped: true, media: { failed: 실패 } }), '');
});

test('104. [R4-P2-4] 비차단동기화 — 마감에 걸리면 안쪽 실행이 잠금을 풀 때까지 잠깐(정리대기) 기다린 뒤 돌아온다(다른 두 동기화와 같은 꼴)', {timeout: 30_000}, async (t) => {
  const 판 = 자리(t);
  // 연결 전에 파일을 읽는 시간으로 200ms가 소진되면 정리 대기를 검증할 수 없다.
  t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: Date.now()});
  const 접속 = Promise.withResolvers();
  let 중단됨 = false, 돌아옴 = false;
  let 정리됨 = false;
  const connect = async (o) => ({ post: async (경로, _몸, i) => {
    // 로그아웃은 안쪽 실행의 finally(잠금 풀기 바로 앞)에서 불린다 — 정리가 끝났다는 표식으로 쓴다
    if (경로 === '/api/logout') { 정리됨 = true; return { ok: true }; }
    const signal = i?.signal || o?.signal;
    // 멈춤 신호를 받고도 조금 늦게(150ms) 끝나는 연결 — 그 사이 잠금은 안쪽 실행이 쥐고 있다
    return new Promise((_res, rej) => {
      signal.addEventListener('abort', () => {
        중단됨 = true;
        setTimeout(() => rej(new Error('aborted')), 150);
      }, { once: true });
      접속.resolve();
    });
  } });
  const 시작 = performance.now();
  const 실행 = 동기.비차단동기화({ ...동기옵션(판, { connect }), 시간제한ms: 200 }).finally(() => { 돌아옴 = true; });
  await Promise.race([접속.promise, 실행]);
  t.mock.timers.tick(200);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(중단됨, true);
  assert.equal(돌아옴, false, '연결이 정리되기 전에는 돌아오지 않는다');
  t.mock.timers.tick(150);
  const r = await 실행;
  t.mock.timers.reset();
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.ok(performance.now() - 시작 < 2500, '정리대기 안에 돌아온다');
  assert.equal(정리됨, true, '안쪽 실행이 finally 정리(로그아웃 · 잠금 풀기)를 마친 뒤에 돌아온다');
  // 돌아온 즉시 동기화 잠금을 기다림 없이 다시 잡을 수 있다
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const 다시 = OS잠금(동기.기본ack경로(판.env).replace(/\.json$/i, '') + '.lock.sqlite', { 기다림ms: 0 });
  assert.ok(!다시.busy, '비차단동기화가 돌아온 뒤 잠금이 이미 풀려 있다');
  다시.풀기();
});

// ── 5대 기능 교차 검수(GD · GE · D · B) 회귀 ─────────────────────────────

test('105. [GD1 · GE1 · D1] 첨부 해시 순서를 보존한다 — [A, B]와 [B, A]는 다른 지문이고, 시안첨부해시들은 첨부 순서 그대로다', async (t) => {
  const 판 = 자리(t);
  const a = path.join(판.폴더, '가.png'); const b = path.join(판.폴더, '나.png');
  fs.writeFileSync(a, 그림바이트('순서 A')); fs.writeFileSync(b, 그림바이트('순서 B'));
  const it = { token: '0123456789', 묶음: 'o1', 후보: ['A=가', 'B=나'], seq: 1 };
  const [hA, hB] = [내용해시(그림바이트('순서 A')), 내용해시(그림바이트('순서 B'))];
  assert.notEqual(승인.시안지문(it, [hA, hB]), 승인.시안지문(it, [hB, hA]), '맞바뀐 순서는 다른 지문이다');
  assert.equal(승인.시안지문(it, [hA, hB]), 승인.시안지문(it, [hA, hB]));
  assert.deepEqual(동기.시안첨부해시들({ ...it, 첨부목록: [b, a] }, { env: 판.env }), [hB, hA]);
  assert.notEqual(동기.시안카드지문({ ...it, 첨부목록: [a, b] }, { env: 판.env }), 동기.시안카드지문({ ...it, 첨부목록: [b, a] }, { env: 판.env }));
});

test('106. [GD2] 반려된 A와 같은 경로로 재등록한 B — 등록 뒤 C로 바뀌면 닫힌 A가 C를 올리거나 경로 기록을 덮지 않고, B는 HASH_MISMATCH로 막는다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '공용자리.png'); fs.writeFileSync(그림, 그림바이트('시안 A'));
  const 가 = await 시안보내기(판, 'gd2a', 그림);
  const 서버 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  assert.equal(서버.올림.length, 1);
  // A는 방금(14일 안) 반려됐다 — 닫힌 시안이라도 최근이면 판에 실리는 대상이다
  const 지금 = new Date().toISOString();
  시안고치기(판, 가.token, (it) => { it.status = 'closed'; it.판정 = '반려'; it.closedAt = 지금; it.decidedAt = 지금; });
  fs.writeFileSync(그림, 그림바이트('시안 B'));
  const 나 = await 시안보내기(판, 'gd2b', 그림);
  fs.writeFileSync(그림, 그림바이트('바꿔친 C'));
  const 서버2 = 가짜미디어서버();
  const r = await 동기.동기화실행(동기옵션(판, { connect: 서버2.connect }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(서버2.올림.length, 0, '닫힌 A도, 바뀐 B도 C를 올리지 않는다');
  assert.ok(r.media.failed.some((x) => x.token === 나.token && x.reason === 'HASH_MISMATCH'), JSON.stringify(r.media));
  const 캐시 = 동기.미디어캐시읽기(미디어캐시(판));
  assert.deepEqual(Object.values(캐시.paths).map((x) => x.sha256), [내용해시(그림바이트('시안 A'))], '경로 기록은 A 그대로다');
  assert.equal(캐시.tokens[나.token], undefined);
  assert.ok(캐시.tokens[가.token]?.['0'], 'A는 자기 토큰 기록만 지닌다');
});

test('107. [GD3 · D2] B가 첫 업로드 전에 사라지면 같은 경로의 옛 A 미디어(H_A · M_A)를 B에 붙이지 않는다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '사라질자리.png'); fs.writeFileSync(그림, 그림바이트('시안 A'));
  const 가 = await 시안보내기(판, 'gd3a', 그림);
  const 서버 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  const A미디어 = 서버.올림[0].id;
  const 옛때 = new Date(Date.now() - 30 * 24 * 3600_000).toISOString();
  시안고치기(판, 가.token, (it) => { it.status = 'closed'; it.closedAt = 옛때; it.decidedAt = 옛때; });
  fs.writeFileSync(그림, 그림바이트('시안 B'));
  const 나 = await 시안보내기(판, 'gd3b', 그림);
  fs.rmSync(그림);
  const 캐시판 = 동기.미디어캐시읽기(미디어캐시(판));
  const B = 시안항목(판, 나.token);
  assert.ok(동기.시안첨부해시들(B, { 캐시판 })[0].startsWith('missing:'), 'H_A를 B의 해시로 쓰지 않는다');
  assert.equal(동기.워크스페이스시안인가(B, { 캐시판 }), false);
  const 서버2 = 가짜미디어서버();
  const r = await 동기.동기화실행(동기옵션(판, { connect: 서버2.connect }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(서버2.syncs.every((몸) => !판의시안(몸, 나.token)), 'B 카드는 판에 오르지 않는다');
  assert.ok(!JSON.stringify(서버2.syncs).includes(A미디어), 'A 미디어를 어디에도 붙이지 않는다');
  // 구형 시안(등록 해시 없음)은 경로 기록 폴백을 그대로 쓴다
  assert.equal(동기.사라진첨부기록(캐시판, 그림, { token: 나.token, 자리: 0, 등록: null })?.media.id, A미디어);
  assert.equal(동기.사라진첨부기록(캐시판, 그림, { token: 나.token, 자리: 0, 등록: [내용해시(그림바이트('시안 B'))] }), null);
});

test('108. [D3] 첫 게시가 캐시 히트였던 시안도 토큰 기록이 남아, 그 뒤 파일을 고치면 등록 해시로 막지 않고 다시 올린다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, '캐시자리.png'); fs.writeFileSync(그림, 그림바이트('같은 내용 X'));
  const 가 = await 시안보내기(판, 'd3a', 그림);
  const 서버 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  const 옛때 = new Date(Date.now() - 30 * 24 * 3600_000).toISOString();
  시안고치기(판, 가.token, (it) => { it.status = 'closed'; it.closedAt = 옛때; it.decidedAt = 옛때; });
  const 나 = await 시안보내기(판, 'd3b', 그림);
  const 서버2 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버2.connect }));
  assert.equal(서버2.올림.length, 0, '같은 내용이라 캐시 히트로 게시했다');
  assert.ok(동기.미디어캐시읽기(미디어캐시(판)).tokens[나.token]?.['0'], '캐시 히트도 토큰 기록을 남긴다');
  fs.writeFileSync(그림, 그림바이트('고친 Y'));
  const 서버3 = 가짜미디어서버();
  const r3 = await 동기.동기화실행(동기옵션(판, { connect: 서버3.connect }));
  assert.ok(!r3.media.failed.some((x) => x.reason === 'HASH_MISMATCH'), JSON.stringify(r3.media));
  assert.deepEqual(서버3.올림.map((x) => x.sha), [내용해시(그림바이트('고친 Y'))]);
  assert.equal(판의시안(서버3.syncs.at(-1), 나.token)?.meta.media[0].id, 서버3.올림[0].id);
});

test('109. [GD4] 미디어캐시빼기 — 미디어 업로드 잠금이 바쁘면 지우지 않고(0), 풀리면 내용 · 경로 · 토큰 기록을 모두 지운다', (t) => {
  const 판 = 자리(t);
  const 캐시 = 미디어캐시(판);
  const id = '10910910-0000-4000-8000-000000000001';
  const media = { id, kind: 'image', mimeType: 'image/png', byteSize: 3 };
  const sha = 'a'.repeat(64);
  const 때 = new Date().toISOString();
  동기.미디어캐시쓰기(캐시, { entries: { [sha]: { ...media, uploadedAt: 때, checkedAt: 때 } },
    paths: { [path.join(판.폴더, 'x.png').toLowerCase()]: { sha256: sha, size: 3, mtimeMs: 1, ctimeMs: 1, ino: '1', media, at: 때 } } });
  동기.토큰기록쓰기(캐시, 'abcdef0123', 0, { sha256: sha, media });
  const 잠금경로 = path.join(판.폴더, 'ws-media-upload.lock.sqlite');
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const 쥠 = OS잠금(잠금경로, { 기다림ms: 0 });
  assert.ok(!쥠.busy);
  try {
    assert.equal(동기.미디어캐시빼기(캐시, [id], { 잠금경로 }), 0, '잠금이 바쁘면 건너뛴다');
    assert.ok(JSON.stringify(동기.미디어캐시읽기(캐시)).includes(id));
  } finally { 쥠.풀기(); }
  assert.equal(동기.미디어캐시빼기(캐시, [id], { 잠금경로 }), 3);
  const 뒤 = 동기.미디어캐시읽기(캐시);
  assert.ok(!JSON.stringify(뒤).includes(id));
  assert.deepEqual(뒤.tokens, {});
});

test('110. [GD5] 사전 조회 — 1 MiB 넘는 캐시 파일은 같은 판이면 다시 읽지 않고, 자체 예산이 끝나면 멈춘다', async (t) => {
  const 판 = 자리(t);
  const 큰 = path.join(판.폴더, '큰그림.png'); fs.writeFileSync(큰, Buffer.concat([PNG머리, Buffer.alloc(1024 * 1024 + 10, 7)]));
  const 가 = await 시안보내기(판, 'gd5a', 큰);
  const 서버 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  assert.equal(서버.올림.length, 1);
  const 원래열기 = fs.openSync; let 큰열기 = 0;
  fs.openSync = function (p, ...남) { if (path.resolve(String(p)) === path.resolve(큰)) 큰열기++; return 원래열기.call(this, p, ...남); };
  try {
    const r = await 동기.시안미디어준비({ env: 판.env, 쓰기안함: true });
    assert.equal(r.표.get(가.token)?.[0]?.id, 서버.올림[0].id);
    assert.equal(큰열기, 0, '큰 파일을 다시 읽지 않았다');
  } finally { fs.openSync = 원래열기; }
  // 캐시에 없는 시안이 여럿이고 읽기가 느려도 예산(40ms)이 끝나면 멈춰 남은 시안을 「남음」으로 센다
  for (const n of [1, 2, 3, 4]) { const p = path.join(판.폴더, `느림${n}.png`); fs.writeFileSync(p, 그림바이트(`느림 ${n}`)); await 시안보내기(판, `gd5s${n}`, p); }
  fs.openSync = function (p, ...남) { if (/느림\d\.png$/.test(String(p))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30); return 원래열기.call(this, p, ...남); };
  try {
    const 시작 = Date.now();
    const r = await 동기.시안미디어준비({ env: 판.env, 쓰기안함: true, 사전예산ms: 40 });
    assert.ok(Date.now() - 시작 < 1000);
    assert.ok(r.남음 >= 1, JSON.stringify({ 남음: r.남음 }));
  } finally { fs.openSync = 원래열기; }
});

test('111. [GD6 · D4] 업로드가 없어도 미디어표가 첫 판과 달라지면(백그라운드 완료 · 캐시 히트) 바뀐 판을 한 번 더 보낸다', async (t) => {
  const 판 = 자리(t);
  const 바이트들 = 그림바이트('뒤에서 올린 시안');
  const 그림 = path.join(판.폴더, '뒤에서끝남.png'); fs.writeFileSync(그림, 바이트들);
  const 가 = await 시안보내기(판, 'd4a', 그림);
  const 미리id = '11111111-0000-4000-8000-000000000001';
  // 첫 sync 응답이 오기 전 백그라운드 자식이 업로드를 마쳐 캐시에 적었다(흉내)
  const 서버 = 가짜미디어서버({ 응답들: [() => {
    const 때 = new Date().toISOString();
    동기.미디어캐시쓰기(미디어캐시(판), { entries: { [내용해시(바이트들)]: { id: 미리id, kind: 'image', mimeType: 'image/png', byteSize: 바이트들.length, uploadedAt: 때, checkedAt: 때 } }, paths: {} });
    return {};
  }] });
  const r = await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(서버.올림.length, 0, '새로 올린 것은 없다(캐시 히트)');
  assert.equal(서버.syncs.length, 2, '표가 바뀌어 두 번째 판을 보냈다');
  assert.equal(판의시안(서버.syncs[0], 가.token), undefined);
  assert.equal(판의시안(서버.syncs[1], 가.token)?.meta.media[0].id, 미리id);
  // 바뀐 것이 없으면 더 보내지 않는다
  const 서버2 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버2.connect }));
  assert.equal(서버2.syncs.length, 1);
});

test('112. [GD7] 후속 3편 — slots가 정확히 3개이고 번호 1 · 2 · 3과 기획 본문이 모두 있을 때만 queued로 기록한다', (t) => {
  const 판 = 자리(t);
  const 후속 = path.join(판.폴더, 'repo', 'docs', '마케팅', '기획장부', '후속3편대기.jsonl');
  const 결정 = (n, slots) => ({ decisionId: `11211211-0000-4000-8000-00000000000${n}`, id: `hit:gd7-${n}`, kind: 'hit-followup', decision: 'approve', followup: { title: '원본', slots } });
  const 안됨 = [
    [{ slot: 1, title: '1편' }, { slot: 2, title: '2편' }],
    [{ slot: 1, title: '1편' }, { slot: 1, title: '또 1편' }, { slot: 2, title: '2편' }],
    [{ slot: 1, title: '1편' }, { slot: 2, hook: '훅' }, { slot: 3 }],
    [{ slot: 1, title: '1편' }, { slot: 2, title: '2편' }, { slot: 3, title: '3편' }, { slot: 4, title: '4편' }],
    [{ title: '1편' }, { title: '2편' }, { title: '3편' }],
  ];
  안됨.forEach((slots, i) => {
    const r = 동기.후속결정반영(결정(i + 1, slots), { env: 판.env, 후속장부: 후속 });
    assert.deepEqual([r.ok, r.deferred, r.reason], [false, true, 'FOLLOWUP_INCOMPLETE'], `${i}: ${JSON.stringify(r)}`);
  });
  assert.equal(fs.existsSync(후속) ? fs.readFileSync(후속, 'utf8') : '', '');
  const 됨 = 동기.후속결정반영(결정(9, [{ slot: 2, hook: '질문 훅' }, { slot: 1, title: '1편 제목' }, { slot: 3, angle: '대비 각도' }]), { env: 판.env, 후속장부: 후속 });
  assert.deepEqual(됨, { ok: true, applied: true, status: 'queued' });
  assert.equal(줄들(후속).length, 1);
});

test('R5-1. [GE1 · GF4 · E6] 빈 slots queued 줄은 3슬롯 재전달로 복구 · 첨부 시안 지문 누락은 FINGERPRINT_MISMATCH · 세 번째 판 미저장 경고', async (t) => {
  const 판 = 자리(t);
  const 후속 = path.join(판.폴더, 'repo', '후속3편대기.jsonl'); fs.mkdirSync(path.dirname(후속), { recursive: true });
  fs.writeFileSync(후속, `${JSON.stringify({ entryId: 'post-9', hitId: 'hit:post-9', status: 'queued', slots: [] })}\n`);
  const d = { decisionId: 'aaaaaaaa-0000-4000-8000-0000000000e1', id: 'hit:post-9', decision: 'approve',
    followup: { title: '원본', slots: [{ slot: 1, title: '1편' }, { slot: 2, title: '2편' }, { slot: 3, title: '3편' }] } };
  assert.deepEqual(동기.후속결정반영(d, { env: 판.env, 후속장부: 후속 }), { ok: true, applied: true, status: 'queued', repaired: true });
  assert.deepEqual(줄들(후속).map((x) => x.slots.length), [3]);
  assert.equal(동기.후속결정반영(d, { env: 판.env, 후속장부: 후속 }).alreadyApplied, true);
  const 그림 = path.join(판.폴더, 'f.png'); fs.writeFileSync(그림, 그림바이트('지문 없음'));
  const 가 = await 시안보내기(판, 'gf4', 그림);
  for (const fingerprint of [undefined, null, '']) {
    assert.equal((await 승인.외부결정적용({ token: 가.token, decision: 'approve', fingerprint, decisionId: 'gf4' }, { env: 판.env, 장부: 판.장부 })).reason, 'FINGERPRINT_MISMATCH');
  }
  assert.match(동기.동기화경고('t', { ok: true, third: { ok: true, stored: false, reason: 'X' } }), /미디어 판을 서버가 저장하지 않았다/);
});

test('R5-2. [GE2 · GE3] 올리기만 한 시안은 게시 전 B 변조를 막고, /sync 게시 뒤에는 missingMediaIds로 미디어가 빠져도 posted가 남아 B를 다시 올린다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, 'p.png'); fs.writeFileSync(그림, 그림바이트('게시 A'));
  const 가 = await 시안보내기(판, 'ge3', 그림);
  const 서버 = 가짜미디어서버();
  const 준비 = () => 동기.시안미디어준비({ env: 판.env, 시안상태파일: 판.시안상태, connect: 서버.ws });
  const 토큰칸 = () => 동기.미디어캐시읽기(미디어캐시(판)).tokens[가.token]?.['0'];
  await 준비();   // --미디어만과 같은 업로드만 — 아직 게시 전
  assert.equal(토큰칸().posted, false);
  fs.writeFileSync(그림, 그림바이트('게시 전 B'));
  assert.deepEqual((await 준비()).실패.map((x) => x.reason), ['HASH_MISMATCH']);
  fs.writeFileSync(그림, 그림바이트('게시 A'));
  assert.equal((await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }))).ok, true);
  assert.ok(판의시안(서버.syncs[0], 가.token)?.meta.media.length); assert.equal(토큰칸().posted, true);
  assert.ok(동기.미디어캐시빼기(미디어캐시(판), [토큰칸().media.id]));
  assert.deepEqual(Object.keys(토큰칸()).sort(), ['at', 'posted', 'sha256'], '게시한 자리는 표시와 해시만 남긴다(r6 GA1)');
  fs.writeFileSync(그림, 그림바이트('게시 뒤 B'));
  assert.deepEqual((await 준비()).실패, []);
  assert.equal(서버.올림.at(-1).sha, 내용해시(그림바이트('게시 뒤 B'))); assert.equal(토큰칸().posted, true);
});

test('R5-3. [GE4 · E1 · E2] 닫힌 시안 A는 같은 경로를 B가 덮어써도 동결 미디어로 남고, 게시 전 닫힌 시안에는 B 이미지를 붙이지 않는다', async (t) => {
  const 판 = 자리(t);
  const p = path.join(판.폴더, 'same.png'); const q = path.join(판.폴더, 'other.png');
  fs.writeFileSync(p, 그림바이트('닫힐 A')); fs.writeFileSync(q, 그림바이트('안 올린 N'));
  const 가 = await 시안보내기(판, 'ge4a', p); const 나 = await 시안보내기(판, 'ge4n', q);
  const 닫기 = (token) => 시안고치기(판, token, (it) => { it.status = 'closed'; it.판정 = '반려'; it.closedAt = new Date().toISOString(); });
  닫기(나.token);
  const 서버 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  const A = 판의시안(서버.syncs.at(-1), 가.token);
  assert.ok(A?.meta.media.length); assert.equal(서버.올림.length, 1);
  닫기(가.token);
  fs.writeFileSync(p, 그림바이트('덮어쓴 B')); fs.writeFileSync(q, 그림바이트('덮어쓴 B'));
  const 다 = await 시안보내기(판, 'ge4b', p);
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  const 끝 = 서버.syncs.at(-1);
  assert.ok(판의시안(끝, 다.token)?.meta.media.length, 'B 시안은 새로 올라간다');
  assert.equal(판의시안(끝, 가.token)?.meta.media[0].id, A.meta.media[0].id, '닫힌 A 카드는 A 미디어 그대로');
  assert.equal(판의시안(끝, 가.token).fingerprint, A.fingerprint);
  assert.equal(판의시안(끝, 나.token), undefined, '게시 전 닫힌 시안에 B 이미지를 붙이지 않는다');
});

test('R5-4. [GE5 · E3 · GE6] 사전 예산이 앞쪽 미캐시 파일에 소진돼도 기게시 시안은 남고, 결재와 missingMediaIds가 함께 오면 결재 ACK가 먼저다', async (t) => {
  const 판 = 자리(t);
  const 큰 = path.join(판.폴더, 'big.png'); const 작은 = path.join(판.폴더, 'small.png');
  const 신규 = await (fs.writeFileSync(큰, 그림바이트('x'.repeat(4 << 20))), 시안보내기(판, 'ge5n', 큰));
  fs.renameSync(큰, `${큰}.bak`);   // 업로드 회차에는 신규 파일이 없어 기존 시안만 올라간다
  // 기존 시안은 같은 판 큰 파일(무읽기 1단계)이라 사전 예산과 상관없이 남는다 — 작은 파일은 읽어야 해 예산을 지킨다(r6 GA4)
  fs.writeFileSync(작은, 그림바이트(`기존 시안${'y'.repeat(2 << 20)}`)); const 기존 = await 시안보내기(판, 'ge5o', 작은);
  const 서버 = 가짜미디어서버();
  await 동기.시안미디어준비({ env: 판.env, 시안상태파일: 판.시안상태, connect: 서버.ws });
  fs.renameSync(`${큰}.bak`, 큰);
  const 사전 = await 동기.시안미디어준비({ env: 판.env, 시안상태파일: 판.시안상태, 사전예산ms: 1, 쓰기안함: true });
  assert.ok(사전.표.has(기존.token)); assert.ok(!사전.표.has(신규.token)); assert.ok(사전.남음 >= 1);
  // GE6
  fs.rmSync(큰); const 다 = await 액션하나(판); const 결정id = 'abababab-0000-4000-8000-000000000006';
  const 옛id = 서버.올림[0].id;
  const 서버2 = 가짜미디어서버({ 응답들: [{ missingMediaIds: [옛id], pendingDecisions: [{ decisionId: 결정id, id: `act:${다.token}`, kind: 'reels-dm', fingerprint: 'plan-1', decision: 'approve' }] }] });
  const r = await 동기.동기화실행(동기옵션(판, { connect: 서버2.connect }));
  assert.deepEqual(r.acked, [결정id]); assert.equal(r.media.reuploaded, true);
  assert.deepEqual(서버2.syncs[1].ackIds, [결정id]);
  assert.equal(판의시안(서버2.syncs[1], 기존.token)?.meta.media[0].id, 옛id, 'ACK 판은 미디어 재조회 전에 나간다');
  assert.notEqual(판의시안(서버2.syncs[2], 기존.token).meta.media[0].id, 옛id);
});

const 닫기 = (판, token) => 시안고치기(판, token, (it) => { it.status = 'closed'; it.판정 = '반려'; it.closedAt = new Date().toISOString(); });

test('R6-1. [GA1 · GA2 · GA5] 게시한 B 미디어만 빠진 닫힌 시안은 A로 되돌아가지 않고, posted 없는 구판 토큰은 미정(undefined)으로 읽고, 구형 닫힌 시안은 옛 paths A를 훔치지 않는다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, 'ga1.png'); fs.writeFileSync(그림, 그림바이트('등록 A'));
  const 가 = await 시안보내기(판, 'r6ga1', 그림);
  const 서버 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  fs.writeFileSync(그림, 그림바이트('게시 B'));
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  assert.equal(서버.올림.length, 2);
  const [A, B] = 서버.올림;
  닫기(판, 가.token);
  assert.ok(동기.미디어캐시빼기(미디어캐시(판), [B.id]));
  assert.equal(동기.미디어캐시읽기(미디어캐시(판)).tokens[가.token]['0'].sha256, B.sha);
  assert.equal((await 동기.시안미디어준비({ env: 판.env, 쓰기안함: true })).표.has(가.token), false, '등록 해시 A로 되돌아가지 않는다');
  // GA2(r7 GA3): posted 칸이 없는 구판 온전 항목은 undefined로 두고 등록 해시 대조로 가린다, 명시적 false는 미게시
  const 캐시 = 미디어캐시(판); const 날것 = JSON.parse(fs.readFileSync(캐시, 'utf8'));
  const media = { id: A.id, kind: 'image', mimeType: 'image/png', byteSize: 1 };
  날것.tokens = { aaaaaaaaaa: { 0: { sha256: A.sha, media } }, bbbbbbbbbb: { 0: { sha256: A.sha, media, posted: false } } };
  fs.writeFileSync(캐시, JSON.stringify(날것));
  const 읽음 = 동기.미디어캐시읽기(캐시).tokens;
  assert.deepEqual([읽음.aaaaaaaaaa['0'].posted, 읽음.bbbbbbbbbb['0'].posted], [undefined, false]);
  // GA5: 등록 해시 · 토큰 기록이 없는 구형 닫힌 시안 B는 지금 파일을 해시한다 — 같은 경로의 옛 paths A를 붙이지 않는다
  const q = path.join(판.폴더, 'ga5.png'); fs.writeFileSync(q, 그림바이트('구형 B'));
  const 나 = await 시안보내기(판, 'r6ga5', q);
  시안고치기(판, 나.token, (it) => { delete it.첨부해시; });
  닫기(판, 나.token);
  동기.미디어캐시쓰기(캐시, { paths: { [path.resolve(q)]: { sha256: A.sha, size: 1, mtimeMs: 1, ctimeMs: 1, ino: '1', media, at: new Date().toISOString() } } });
  assert.equal((await 동기.시안미디어준비({ env: 판.env, 쓰기안함: true })).표.has(나.token), false);
  fs.writeFileSync(q, 그림바이트('등록 A'));
  assert.equal((await 동기.시안미디어준비({ env: 판.env, 쓰기안함: true })).표.get(나.token)?.[0]?.id, A.id, '지금 파일이 A면 A 캐시를 쓴다');
});

test('R6-2. [GA3 · GA11 · GA13] 미디어 잠금이 바빠도 첫 sync 직후 ack 상태 postedTokens로 게시를 바로 확정하고 결재를 기다리게 하지 않는다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, 'ga3.png'); fs.writeFileSync(그림, 그림바이트('게시 A'));
  const 가 = await 시안보내기(판, 'r6ga3', 그림);
  await 동기.시안미디어준비({ env: 판.env, connect: 가짜미디어서버().ws });   // 올리기만(게시 전)
  const ack = 동기.기본ack경로(판.env);
  const 잠금 = require('../tools/lib/OS잠금.js');
  const 경로 = 동기.미디어잠금경로(ack);
  const 쥠 = 잠금.OS잠금(경로, { 기다림ms: 0 });
  assert.ok(!쥠.busy);
  try {
    const 다 = await 액션하나(판); const 결정id = 'abababab-0000-4000-8000-0000000000a3';
    const 서버 = 가짜미디어서버({ 응답들: [{ pendingDecisions: [{ decisionId: 결정id, id: `act:${다.token}`, kind: 'reels-dm', fingerprint: 'plan-1', decision: 'approve' }] }] });
    // 다른 파일의 읽기와 쓰기는 빼고 실제로 점유된 미디어 잠금을 시도한 구간만 잰다.
    const 원래 = 잠금.OS잠금, 시도 = [];
    const 관찰 = t.mock.method(잠금, 'OS잠금', (파일, 옵션) => {
      if (파일 !== 경로) return 원래(파일, 옵션);
      const 시작 = performance.now();
      const 결과 = 원래(파일, 옵션);
      시도.push({ 대기: 옵션?.기다림ms, 바쁨: 결과.busy, 걸림: performance.now() - 시작 });
      return 결과;
    });
    const r = await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
    관찰.mock.restore();
    assert.ok(시도.length > 0);
    assert.ok(시도.every(x => x.대기 === 0 && x.바쁨), JSON.stringify(시도));
    assert.ok(시도.reduce((합, x) => 합 + x.걸림, 0) < 900, '미디어 잠금을 기다리지 않는다');
    assert.deepEqual(r.acked, [결정id]);
    assert.ok(판의시안(서버.syncs[0], 가.token)?.meta.media.length);
    assert.ok(동기.ack판읽기(ack).postedTokens[가.token]['0'], '게시를 ack 상태에 확정했다');
    assert.equal(동기.미디어캐시읽기(미디어캐시(판)).tokens[가.token]['0'].posted, false, '캐시 미러는 잠금이 풀린 뒤로 미룬다');
  } finally { 쥠.풀기(); }
  // ack 게시 기록만으로도 게시 뒤 B는 등록 해시 대조 없이 다시 올린다
  fs.writeFileSync(그림, 그림바이트('게시 뒤 B'));
  assert.deepEqual((await 동기.시안미디어준비({ env: 판.env, connect: 가짜미디어서버().ws, ack파일: ack })).실패, []);
});

test('R6-3. [GA4 · GA7 · GA12 · A1 · A3 · A5] 옛 paths · 토큰 기록이 있어도 덮어써 다시 읽어야 하는 파일은 사전 예산에서 멈춘다', async (t) => {
  const 판 = 자리(t);
  const 파일들 = [1, 2, 3, 4].map((n) => path.join(판.폴더, `덮음${n}.png`));
  for (const [i, p] of 파일들.entries()) { fs.writeFileSync(p, 그림바이트(`처음 ${i}`)); await 시안보내기(판, `r6ga4${i}`, p); }
  await 동기.시안미디어준비({ env: 판.env, connect: 가짜미디어서버().ws });
  for (const [i, p] of 파일들.entries()) fs.writeFileSync(p, 그림바이트(`덮어씀 ${i}`));
  const 원래열기 = fs.openSync;
  fs.openSync = function (p, ...남) { if (/덮음\d\.png$/.test(String(p))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30); return 원래열기.call(this, p, ...남); };
  try {
    const r = await 동기.시안미디어준비({ env: 판.env, 쓰기안함: true, 사전예산ms: 40 });
    assert.ok(r.남음 >= 1, JSON.stringify({ 남음: r.남음 }));
  } finally { fs.openSync = 원래열기; }
});

test('R6-4. [GA10] 슬롯 번호가 [1, 1, 1]인 기존 queued 줄은 불완전으로 보고 정상 [1, 2, 3] 재전달로 복구한다', (t) => {
  const 판 = 자리(t);
  const 후속 = path.join(판.폴더, 'repo', '후속3편대기.jsonl'); fs.mkdirSync(path.dirname(후속), { recursive: true });
  fs.writeFileSync(후속, `${JSON.stringify({ entryId: 'post-r6', hitId: 'hit:post-r6', status: 'queued', slots: [1, 1, 1].map((slot, i) => ({ slot, title: `${i}편` })) })}\n`);
  const d = (번호) => ({ decisionId: 'aaaaaaaa-0000-4000-8000-0000000000aa', id: 'hit:post-r6', decision: 'approve', followup: { title: '원본', slots: 번호.map((slot) => ({ slot, title: `${slot}편` })) } });
  assert.equal(동기.후속결정반영(d([1, 1, 2]), { env: 판.env, 후속장부: 후속 }).reason, 'FOLLOWUP_INCOMPLETE');
  assert.equal(동기.후속결정반영(d([1, 2, 3]), { env: 판.env, 후속장부: 후속 }).repaired, true);
  assert.deepEqual(줄들(후속).map((x) => x.slots.map((s) => s.slot)), [[1, 2, 3]]);
});

test('R7-1. [GA2 · GA7] 미디어 잠금이 바빠 캐시 미러를 건너뛰어도 닫힌 시안은 게시한 B로 남고, missingMediaIds 뒤에도 ack 게시 기록이 B 해시를 지킨다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, 'r7ga2.png'); fs.writeFileSync(그림, 그림바이트('등록 A'));
  const 가 = await 시안보내기(판, 'r7ga2', 그림);
  const 서버 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  fs.writeFileSync(그림, 그림바이트('게시 B'));
  await 동기.시안미디어준비({ env: 판.env, connect: 서버.ws, ack파일: 동기.기본ack경로(판.env) });   // B 올리기만
  const ack = 동기.기본ack경로(판.env); const B = 서버.올림.at(-1);
  const 쥠 = require('../tools/lib/OS잠금.js').OS잠금(동기.미디어잠금경로(ack), { 기다림ms: 0 });
  try { await 동기.동기화실행(동기옵션(판, { connect: 서버.connect })); } finally { 쥠.풀기(); }
  const 칸 = () => 동기.ack판읽기(ack).postedTokens[가.token]['0'];
  assert.deepEqual([칸().sha256, 칸().media.id], [B.sha, B.id], 'ack에 { at, sha256, media }를 남긴다');
  // 캐시 토큰 기록을 옛 A 게시로 되돌려도(미러 건너뜀) 더 늦은 ack 게시 B를 쓴다
  const 캐시 = 미디어캐시(판); const 날것 = JSON.parse(fs.readFileSync(캐시, 'utf8'));
  const A = 서버.올림[0]; 날것.tokens[가.token]['0'] = { sha256: A.sha, media: { id: A.id, kind: 'image', mimeType: 'image/png', byteSize: 1 }, at: '2026-01-01T00:00:00.000Z', posted: true };
  fs.writeFileSync(캐시, JSON.stringify(날것));
  닫기(판, 가.token);
  const 표 = async () => (await 동기.시안미디어준비({ env: 판.env, 쓰기안함: true, ack파일: ack })).표.get(가.token)?.[0];
  assert.deepEqual([(await 표())?.id, (await 표())?.sha256], [B.id, B.sha], '닫힌 시안이 A로 되돌아가지 않는다');
  // 서버가 B를 잃었다 — 잠금이 바빠 캐시는 못 고쳐도 ack에서 media만 빼고 B 해시는 남긴다
  const 쥠2 = require('../tools/lib/OS잠금.js').OS잠금(동기.미디어잠금경로(ack), { 기다림ms: 0 });
  try { await 동기.동기화실행(동기옵션(판, { connect: 가짜미디어서버({ 응답들: [{ missingMediaIds: [B.id] }] }).connect })); } finally { 쥠2.풀기(); }
  assert.deepEqual([칸().sha256, 칸().media], [B.sha, undefined]);
  assert.notEqual((await 표())?.id, A.id, '미디어가 빠져도 A로 되돌아가지 않는다');
});

test('R7-2. [GA3 · GA10] posted 없는 구판 --미디어만 A 캐시는 게시가 아니라 B 변조를 HASH_MISMATCH로 막고, 구판 B 게시 캐시는 통과한다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, 'r7ga3.png'); fs.writeFileSync(그림, 그림바이트('등록 A'));
  const 가 = await 시안보내기(판, 'r7ga3', 그림);
  const 서버 = 가짜미디어서버();
  await 동기.시안미디어준비({ env: 판.env, connect: 서버.ws });
  const 캐시 = 미디어캐시(판); const 구판으로 = (sha) => {
    const 날것 = JSON.parse(fs.readFileSync(캐시, 'utf8')); const x = 날것.tokens[가.token]['0'];
    delete x.posted; x.sha256 = sha; fs.writeFileSync(캐시, JSON.stringify(날것));
  };
  구판으로(내용해시(그림바이트('등록 A')));
  fs.writeFileSync(그림, 그림바이트('변조 B'));
  assert.deepEqual((await 동기.시안미디어준비({ env: 판.env, connect: 서버.ws })).실패.map((x) => x.reason), ['HASH_MISMATCH']);
  구판으로(내용해시(그림바이트('구판 게시 B')));   // 구판에서 등록 A와 다른 B를 올린 기록 = 게시한 B
  assert.deepEqual((await 동기.시안미디어준비({ env: 판.env, connect: 서버.ws })).실패, []);
});

test('R7-3. [GA4 · GA5 · GA6 · A2] 1단계는 캐시를 한 번만 읽고, 앞쪽 느린 수정본이 있어도 변경 없는 1 MiB 이하 기게시 · --미디어만 시안을 무읽기로 확보한다', async (t) => {
  const 판 = 자리(t);
  const 파일 = (n, 덧) => { const p = path.join(판.폴더, `r7a2-${n}.png`); fs.writeFileSync(p, 그림바이트(덧)); return p; };
  const 느림 = 파일('slow', '느린 A'); const 느린시안 = await 시안보내기(판, 'r7a2s', 느림);
  const 게시들 = []; for (let i = 0; i < 4; i++) 게시들.push(await 시안보내기(판, `r7a2p${i}`, 파일(`p${i}`, `기게시 ${i}`)));
  const 서버 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  const 올림만 = await 시안보내기(판, 'r7a2m', 파일('m', '미디어만'));
  await 동기.시안미디어준비({ env: 판.env, connect: 서버.ws });
  assert.equal(동기.미디어캐시읽기(미디어캐시(판)).tokens[올림만.token]['0'].posted, false);
  fs.writeFileSync(느림, 그림바이트('느린 수정본 B'));
  const 캐시 = 미디어캐시(판); let 캐시읽음 = 0;
  const 원래 = { open: fs.openSync, read: fs.readFileSync };
  fs.openSync = function (p, ...남) { if (String(p) === 느림) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60); return 원래.open.call(this, p, ...남); };
  fs.readFileSync = function (p, ...남) { if (String(p) === 캐시) 캐시읽음++; return 원래.read.call(this, p, ...남); };
  let r;
  try { r = await 동기.시안미디어준비({ env: 판.env, 쓰기안함: true, 사전예산ms: 20, ack파일: 동기.기본ack경로(판.env) }); } finally { Object.assign(fs, { openSync: 원래.open, readFileSync: 원래.read }); }
  for (const x of [...게시들, 올림만]) assert.ok(r.표.has(x.token), x.token);
  assert.ok(!r.표.has(느린시안.token));
  assert.ok(캐시읽음 <= 3, `캐시 읽기 ${캐시읽음}회`);
});

test('R8-1. [GA11 · GA15] B 게시 뒤 --미디어만이 옛 A를 더 늦은 시각으로 캐시에 적어도 닫힌 시안은 ack 게시 B를 지키고, B 미디어가 빠져도 A로 되돌아가지 않는다', async (t) => {
  const 판 = 자리(t);
  const 그림 = path.join(판.폴더, 'r8ga11.png'); fs.writeFileSync(그림, 그림바이트('등록 A'));
  const 가 = await 시안보내기(판, 'r8ga11', 그림);
  const 서버 = 가짜미디어서버();
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  fs.writeFileSync(그림, 그림바이트('게시 B'));
  const ack = 동기.기본ack경로(판.env);
  await 동기.동기화실행(동기옵션(판, { connect: 서버.connect }));
  const A = 서버.올림[0]; const B = 서버.올림.at(-1); assert.notEqual(A.sha, B.sha);
  const 칸 = () => 동기.ack판읽기(ack).postedTokens[가.token]['0'];
  assert.equal(칸().sha256, B.sha);
  // --미디어만이 옛 A를 ack보다 늦은 시각으로 캐시 토큰 기록에 적었다
  const 캐시 = 미디어캐시(판); const 날것 = JSON.parse(fs.readFileSync(캐시, 'utf8'));
  날것.tokens[가.token]['0'] = { sha256: A.sha, media: { id: A.id, kind: 'image', mimeType: 'image/png', byteSize: 1 }, at: '2099-01-01T00:00:00.000Z', posted: false };
  fs.writeFileSync(캐시, JSON.stringify(날것));
  닫기(판, 가.token);
  const 표 = async () => (await 동기.시안미디어준비({ env: 판.env, 쓰기안함: true, ack파일: ack })).표.get(가.token)?.[0];
  assert.deepEqual([(await 표())?.id, (await 표())?.sha256], [B.id, B.sha], '늦은 캐시 A가 ack 게시 B를 덮지 않는다');
  const 쥠 = require('../tools/lib/OS잠금.js').OS잠금(동기.미디어잠금경로(ack), { 기다림ms: 0 });
  try { await 동기.동기화실행(동기옵션(판, { connect: 가짜미디어서버({ 응답들: [{ missingMediaIds: [B.id] }] }).connect })); } finally { 쥠.풀기(); }
  assert.deepEqual([칸().sha256, 칸().media], [B.sha, undefined]);
  const 뒤 = await 표();
  assert.notEqual(뒤?.id, A.id, 'B 미디어가 빠져도 캐시의 옛 A로 되돌아가지 않는다');
  if (뒤) assert.equal(뒤.sha256, B.sha);
});

test('R8-2. [GA4] 2단계는 기게시 시안을 올리기만 한 큰 수정본보다 먼저 본다 — 수정본이 사전 예산을 먼저 쓰지 못한다', async (t) => {
  const 판 = 자리(t);
  const 파일 = (n, 덧) => { const p = path.join(판.폴더, `r8ga4-${n}.png`); fs.writeFileSync(p, 그림바이트(덧)); return p; };
  const 큰 = 파일('m', '올리기만 A'); const 올림만 = await 시안보내기(판, 'r8ga4m', 큰);   // 상태 순서상 앞
  const 작은 = 파일('p', '기게시'); const 게시 = await 시안보내기(판, 'r8ga4p', 작은);
  const 서버 = 가짜미디어서버();
  await 동기.시안미디어준비({ env: 판.env, connect: 서버.ws });
  const 캐시 = 미디어캐시(판); const 날것 = JSON.parse(fs.readFileSync(캐시, 'utf8'));
  날것.tokens[게시.token]['0'].posted = true; fs.writeFileSync(캐시, JSON.stringify(날것));
  assert.equal(동기.미디어캐시읽기(캐시).tokens[올림만.token]['0'].posted, false);
  // 둘 다 1단계에서 읽어야 한다 — 기게시는 내용 그대로 시각만, 올리기만 한 쪽은 2 MiB 수정본
  const 뒤시각 = new Date(Date.now() + 5000); fs.utimesSync(작은, 뒤시각, 뒤시각);
  fs.writeFileSync(큰, 그림바이트(`수정본 B${'z'.repeat(2 << 20)}`));
  const 원래 = fs.openSync;
  fs.openSync = function (p, ...남) { if (String(p) === 큰) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 80); return 원래.call(this, p, ...남); };
  let r;
  try { r = await 동기.시안미디어준비({ env: 판.env, 쓰기안함: true, 사전예산ms: 30 }); } finally { fs.openSync = 원래; }
  assert.ok(r.표.has(게시.token), '기게시 시안이 먼저 처리돼 남는다');
  assert.ok(!r.표.has(올림만.token));
});
