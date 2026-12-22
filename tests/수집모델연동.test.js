'use strict';
// 솔리오 워크플로우 지도 → 외부 수집 스크립트(tools/수집/) 모델 연동(12-04, Live IPC)
const test = require('node:test');
const { after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawnSync } = require('node:child_process');

const 수집모델 = require('../tools/수집/모델.js');
const 공모 = require('../tools/수집/공모찾기.js');
const 조사 = require('../tools/수집/오픈소스조사.js');
const 디 = require('../tools/수집/디자인참고.js');
const 데스크톱 = require('../desktop/src/solio-workflow-config.cjs');

const 윈도 = process.platform === 'win32';
const 만든것 = [];
const 서버들 = [];
const 서비스들 = [];
after(() => {
  for (const s of 서버들) try { s.close(); } catch { /* 이미 닫힘 */ }
  for (const wf of 서비스들) wf.dispose();
  for (const d of 만든것) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 });
});
/* 실제 경로로 정규화한 임시 폴더(macOS /var -> /private/var 같은 링크를 지난다) */
function 방() { const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wfcli-'))); 만든것.push(d); return d; }

const 세션A = 'a7000001-0000-4000-8000-000000000001';
const 세션B = 'b7000001-0000-4000-8000-000000000002';
const 활성 = (assignments, { chosen = Object.keys(assignments), sessionId = 세션A, 더 = {} } = {}) =>
  JSON.stringify({ v: 1, active: true, sessionId, assignments, chosen, updatedAt: 1, ...더 }) + '\n';
const 꺼짐 = '{"v":1,"active":false}\n';

/* 시험용 경량 IPC 서버. 응답은 글(그대로 보내고 닫음)이나 소켓을 받는 함수. 바꾸기로 다음 접속의 응답을 바꾼다 */
let 번호 = 0;
function 시험엔드포인트() {
  if (윈도) return `\\\\.\\pipe\\synk-solio-wf-test-${process.pid}-${++번호}-${crypto.randomBytes(4).toString('hex')}`;
  const d = 방();
  fs.chmodSync(d, 0o700);
  return path.join(d, `s${++번호}.sock`);
}
async function 시험서버(응답) {
  const 엔드포인트 = 시험엔드포인트();
  const 상태 = { 응답 };
  const 서버 = net.createServer((s) => {
    s.on('error', () => {});
    const r = 상태.응답;
    if (typeof r === 'function') r(s); else s.end(r);
  });
  await new Promise((res, rej) => { 서버.once('error', rej); 서버.listen(엔드포인트, res); });
  if (!윈도) fs.chmodSync(엔드포인트, 0o600);
  서버.unref();
  서버들.push(서버);
  return { 엔드포인트, 바꾸기: (r) => { 상태.응답 = r; }, 닫기: () => new Promise((r) => 서버.close(() => r())) };
}
/* 데스크톱 설정 서비스(실물)와 로그인 상태 */
async function 데스크톱회원() {
  const 상태 = { value: { signedIn: true, sessionGeneration: 1, account: { synk_user_id: 'member-a-1234567890' } } };
  const wf = 데스크톱.createSolioWorkflowConfig({ userData: 방(), getAuthState: () => 상태.value });
  서비스들.push(wf);
  assert.equal(await wf.ipcReady(), true);
  return {
    wf, 로그아웃: () => { 상태.value = { signedIn: false, sessionGeneration: 1, account: null }; return wf.accountChanged(); },
    전환: (id) => { 상태.value = { signedIn: true, sessionGeneration: 2, account: { synk_user_id: id } }; return wf.accountChanged(); },
  };
}
/* 자식 프로세스 대신 인자만 받아 적는 실행기 */
function 받아적기(답 = '{"ok":true}') {
  const 부름 = [];
  const 실행 = async (파일, 인자들) => {
    부름.push({ 파일, 인자들 });
    const o = 인자들.indexOf('-o');
    if (o >= 0) fs.writeFileSync(인자들[o + 1], 답);
    const 출력 = 인자들.includes('--output-format') && 답 ? JSON.stringify({ result: 답, response: 답, status: 'SUCCESS', is_error: false }) : '';
    return { code: 0, out: 출력, err: '', 초: 1 };
  };
  return { 부름, 실행 };
}
const 값 = (인자들, 이름) => 인자들[인자들.indexOf(이름) + 1];
const 추론값 = (인자들) => 인자들.find((x) => x.startsWith('model_reasoning_effort='));
/* Claude · agy 실행 파일 자리를 이 node로 바꿔(있는 파일) 받아적기만 부르게 한다 */
async function 바이너리(일) {
  const 앞 = { c: process.env.SYNK_CLAUDE_BIN, a: process.env.SYNK_AGY_BIN };
  process.env.SYNK_CLAUDE_BIN = process.execPath; process.env.SYNK_AGY_BIN = process.execPath;
  try { return await 일(); } finally {
    if (앞.c === undefined) delete process.env.SYNK_CLAUDE_BIN; else process.env.SYNK_CLAUDE_BIN = 앞.c;
    if (앞.a === undefined) delete process.env.SYNK_AGY_BIN; else process.env.SYNK_AGY_BIN = 앞.a;
  }
}
async function 조용히(일) { const 로그 = console.log; console.log = () => {}; try { return await 일(); } finally { console.log = 로그; } }
async function 받아찍기(일) { const 줄들 = [], 로그 = console.log; console.log = (...a) => 줄들.push(a.join(' ')); try { await 일(); } finally { console.log = 로그; } return 줄들; }
const 읽기 = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
/* 디자인 수집 시험 보관함(사이트 하나) */
function 디자인보관함() {
  const 보관함 = 방(), 날짜 = '2026-12-04';
  fs.mkdirSync(path.join(보관함, 날짜), { recursive: true });
  fs.writeFileSync(path.join(보관함, 날짜, '모음.json'), JSON.stringify({ 어워즈: [{ id: 'a1', 이름: '사이트', 주소: 'https://example.com/a', 곳: '어워즈' }], 리센트: [] }));
  return { 보관함, 날짜 };
}
const 디자인답 = JSON.stringify({ sites: [{ id: 'a1', when: '첫 화면을 지을 때', take: '큰 글씨 머리', skip: '' }] });
/* 오픈소스 시험 보관함(후보 없음 → 네트워크를 쓰지 않는다) */
function 오픈소스보관함() {
  const 보관함 = 방(), 날짜 = '2026-12-04';
  fs.mkdirSync(path.join(보관함, 날짜), { recursive: true });
  fs.writeFileSync(path.join(보관함, 날짜, '후보.json'), JSON.stringify({ 후보: [] }));
  return { 보관함, 날짜, 날폴더: path.join(보관함, 날짜) };
}
const 오픈소스답 = JSON.stringify({ hot: [], fit: [] });
const 옛클로드답 = (모델 = 'claude-opus-5-6') => JSON.stringify({ 결과: '받음', 고른답: { hot: [], fit: [], extra: [], a1: { when: '옛 세션', take: '옛 답', skip: '' } }, 모델, 추론: null, 초: 1 });

test('기존 SOL · 카본 · 네온 값과 허용표 · 수집 노드는 그대로 얼어 있다', () => {
  assert.deepEqual({ ...수집모델.SOL }, { 이름: 'SOL', 모델: 'gpt-6.3-astra', 추론: 'high' });
  assert.deepEqual({ ...수집모델.카본 }, { 이름: '카본', 모델: 'gemini-4-carbon-high' });
  assert.deepEqual({ ...수집모델.네온 }, { 이름: '네온', 웹모델: 'Neon', 수준: '기본' });
  for (const v of [수집모델.SOL, 수집모델.카본, 수집모델.네온, 수집모델.허용모델, 수집모델.수집노드]) assert.ok(Object.isFrozen(v));
  assert.deepEqual([...수집모델.수집노드], ['collectContests', 'collectOss', 'collectDesign']);
  // 허용표는 데스크톱 모델 목록과 같은 번호다
  assert.deepEqual(Object.keys(수집모델.허용모델).sort(), 데스크톱.WORKFLOW_MODELS.map((m) => m.id).sort());
});

test('엔드포인트: 데스크톱과 똑같은 SHA-256 이름을 계산하고, 직접 받은 값은 정해진 꼴만 쓴다', () => {
  const 기본 = 'C:\\Users\\u\\AppData\\Roaming\\SYNK Desktop\\im.synk.platform.preview';
  assert.equal(수집모델.기본userData({ APPDATA: 'C:\\Users\\u\\AppData\\Roaming' }, 'win32', 'C:\\Users\\u'), 기본);
  assert.equal(수집모델.기본userData({}, 'win32', 'C:\\Users\\u'), 기본);
  assert.equal(수집모델.기본userData({}, 'darwin', '/Users/u'), '/Users/u/Library/Application Support/SYNK Desktop/im.synk.platform.preview');
  assert.equal(수집모델.기본userData({}, 'linux', '/home/u'), '/home/u/.config/SYNK Desktop/im.synk.platform.preview');
  assert.equal(수집모델.기본userData({ XDG_CONFIG_HOME: '/x' }, 'linux', '/home/u'), '/x/SYNK Desktop/im.synk.platform.preview');
  const 같음 = 데스크톱.workflowIpcEndpoint(기본, { platform: 'win32' });
  assert.match(같음, /^\\\\\.\\pipe\\synk-solio-wf-[0-9a-f]{16}$/);
  assert.equal(수집모델.활성엔드포인트({ APPDATA: 'C:\\Users\\u\\AppData\\Roaming' }, 'win32', 'C:\\Users\\u'), 같음);
  assert.equal(수집모델.활성엔드포인트({ SOLIO_WORKFLOW_USER_DATA: 기본.toUpperCase() }, 'win32', 'C:\\x'), 같음, 'Windows는 대소문자를 가리지 않는다');
  assert.equal(수집모델.활성엔드포인트({ SOLIO_WORKFLOW_USER_DATA: 'D:\\other' }, 'win32', 'C:\\x'), 데스크톱.workflowIpcEndpoint('D:\\other', { platform: 'win32' }));
  // 직접 받은 Windows 엔드포인트는 synk-solio-wf- 파이프 이름만
  assert.equal(수집모델.활성엔드포인트({ SOLIO_WORKFLOW_ENDPOINT: '\\\\.\\pipe\\synk-solio-wf-abc-1' }, 'win32'), '\\\\.\\pipe\\synk-solio-wf-abc-1');
  for (const 틀림 of ['\\\\.\\pipe\\other-pipe', 'C:\\x\\y.sock', '\\\\.\\pipe\\synk-solio-wf-../x', '\\\\server\\pipe\\synk-solio-wf-a']) {
    assert.equal(수집모델.활성엔드포인트({ SOLIO_WORKFLOW_ENDPOINT: 틀림, APPDATA: 'C:\\a' }, 'win32'), null, 틀림);
  }
  // POSIX: 상대 경로 · .. · NUL은 파일 시스템을 보기 전에 거절
  for (const 틀림 of ['rel.sock', '/tmp/../x.sock', '/tmp/a\0b.sock']) assert.equal(수집모델.활성엔드포인트({ SOLIO_WORKFLOW_ENDPOINT: 틀림 }, 'linux'), null, 틀림);
});

test('POSIX 엔드포인트: 내 소켓 · 0o700 폴더 · 링크 없는 길만 믿는다', { skip: 윈도 && '유닉스 소켓 권한은 POSIX 계약이다' }, async () => {
  const 서버 = await 시험서버(활성({ collectOss: 'gpt-6-luna' }));
  assert.equal(수집모델.활성엔드포인트({ SOLIO_WORKFLOW_ENDPOINT: 서버.엔드포인트 }), 서버.엔드포인트);
  assert.equal((await 수집모델.워크플로우읽기({ 엔드포인트: 서버.엔드포인트 })).assignments.collectOss, 'gpt-6-luna');
  // 폴더가 남에게 열려 있으면 거절
  fs.chmodSync(path.dirname(서버.엔드포인트), 0o755);
  assert.equal(await 수집모델.워크플로우읽기({ 엔드포인트: 서버.엔드포인트 }), null);
  fs.chmodSync(path.dirname(서버.엔드포인트), 0o700);
  // 소켓이 남에게 열려 있으면 거절
  fs.chmodSync(서버.엔드포인트, 0o666);
  assert.equal(await 수집모델.워크플로우읽기({ 엔드포인트: 서버.엔드포인트 }), null);
  fs.chmodSync(서버.엔드포인트, 0o600);
  // 링크를 거친 길은 거절
  const 링크 = path.join(방(), 'l');
  fs.symlinkSync(path.dirname(서버.엔드포인트), 링크);
  assert.equal(await 수집모델.워크플로우읽기({ 엔드포인트: path.join(링크, path.basename(서버.엔드포인트)) }), null);
  // 보통 파일은 소켓이 아니다
  const 파일 = path.join(path.dirname(서버.엔드포인트), 'f.sock');
  fs.writeFileSync(파일, 활성({ collectOss: 'gpt-6-luna' }), { mode: 0o600 });
  assert.equal(await 수집모델.워크플로우읽기({ 엔드포인트: 파일 }), null);
  // 데스크톱의 실제 소켓 자리도 같은 규칙을 지난다
  const { wf } = await 데스크톱회원();
  const { SOLIO_WORKFLOW_ENDPOINT: _무시, ...바깥 } = process.env; // 데스크톱과 같은 XDG_RUNTIME_DIR을 본다
  assert.equal(수집모델.활성엔드포인트({ ...바깥, SOLIO_WORKFLOW_USER_DATA: path.dirname(wf.root) }), wf.ipcEndpoint);
  assert.ok(Buffer.byteLength(wf.ipcEndpoint) < 104, 'sun_path 한도 안이다');
  assert.equal((fs.lstatSync(path.dirname(wf.ipcEndpoint)).mode & 0o777), 0o700);
  assert.equal((fs.lstatSync(wf.ipcEndpoint).mode & 0o077), 0);
});

test('서버가 없거나 닫혔으면 예외 없이 null이고 기본값으로 돌아간다', async () => {
  const 없음 = 윈도 ? `\\\\.\\pipe\\synk-solio-wf-none-${process.pid}-${crypto.randomBytes(4).toString('hex')}` : path.join(방(), 'none.sock');
  const t0 = Date.now();
  assert.equal(await 수집모델.워크플로우읽기({ 엔드포인트: 없음 }), null);
  assert.deepEqual(await 수집모델.노드모델('collectContests', 'sol', { 기본: 공모.누가들.sol, 엔드포인트: 없음 }),
    { 이름: 'Sol', 모델: 'gpt-6.3-astra', 추론: 'high', 출처: '기본', 선택모델ID: null });
  assert.equal((await 수집모델.노드모델('collectOss', 'carbon', { 기본: 조사.조사관들.carbon, env: { SOLIO_WORKFLOW_ENDPOINT: 없음 } })).출처, '기본');
  const 서버 = await 시험서버(활성({ collectOss: 'gpt-6-luna' }));
  assert.equal((await 수집모델.노드모델('collectOss', 'sol', { 엔드포인트: 서버.엔드포인트 })).모델, 'gpt-6-luna');
  await 서버.닫기();
  assert.equal(await 수집모델.워크플로우읽기({ 엔드포인트: 서버.엔드포인트 }), null, '앱이 꺼지면 바로 기본값');
  assert.ok(Date.now() - t0 < 2000, '시간 초과를 기다리지 않는다');
  // 틀린 꼴의 엔드포인트는 접속하지 않는다
  assert.equal(await 수집모델.워크플로우읽기({ 엔드포인트: '\\\\.\\pipe\\other' }), null);
});

test('16KB 초과 · 시간 초과 · 깨진 JSON · 비활성 · 세션 번호 틀림 · 허용표 밖 · 다른 회사 모델은 거절한다', async () => {
  const 읽어 = async (응답, 옵션 = {}) => { const s = await 시험서버(응답); return 수집모델.워크플로우읽기({ 엔드포인트: s.엔드포인트, ...옵션 }); };
  const 큰글 = 활성({ collectOss: 'gpt-6-luna' }, { 더: { pad: 'x'.repeat(17 * 1024) } });
  assert.equal(await 읽어(큰글), null, '16KB 초과');
  assert.equal(await 읽어((s) => { s.write('{"v":1,'); for (let i = 0; i < 20; i++) s.write('x'.repeat(1024)); }), null, '줄 끝 없이 16KB를 넘김');
  const t0 = Date.now();
  assert.equal(await 읽어(() => {}, { 시간ms: 100 }), null, '아무것도 보내지 않으면 시간 초과');
  assert.ok(Date.now() - t0 < 1500);
  assert.equal(await 읽어('{"v":1,"active":tru\n'), null, '깨진 JSON');
  assert.equal(await 읽어(꺼짐), null, 'active: false');
  assert.equal(await 읽어(JSON.stringify({ v: 2, active: true, sessionId: 세션A, assignments: { collectOss: 'gpt-6-luna' }, chosen: ['collectOss'] }) + '\n'), null, '다른 판');
  assert.equal(await 읽어(활성({ collectOss: 'gpt-6-luna' }, { sessionId: 세션A.toUpperCase() })), null, '대문자 세션 번호');
  assert.equal(await 읽어(JSON.stringify({ v: 1, active: true, assignments: { collectOss: 'gpt-6-luna' }, chosen: ['collectOss'] }) + '\n'), null, '세션 번호 없음');
  assert.equal(await 읽어(활성({ collectOss: 'gpt-9-made-up' })), null, '허용표 밖만 있으면 고른 자리가 없다');
  // 개행 뒤의 글은 보지 않고, 줄 하나만 믿는다
  const 두줄 = await 읽어(활성({ collectOss: 'gpt-6-luna' }) + 활성({ collectOss: 'gpt-6.3-astra' }));
  assert.equal(두줄.assignments.collectOss, 'gpt-6-luna');
  // 허용표의 자리 · 모델만 다시 골라 담고 나머지 키는 버린다
  const 다듬음 = await 읽어(활성({ collectOss: 'gpt-6-luna', collectDesign: 'rm -rf /', bogus: 'gpt-6-luna' }, { chosen: ['collectOss', 'collectDesign', 'bogus', 'toString'], 더: { memberId: 'member-a', email: 'a@b.c' } }));
  assert.deepEqual(다듬음, { v: 1, active: true, sessionId: 세션A, assignments: { collectOss: 'gpt-6-luna' }, chosen: ['collectOss'], updatedAt: 1 });
  // 다른 회사 도구 · 고르지 않은 자리 · 수집 밖 노드는 기본값
  const s = await 시험서버(활성({ collectOss: 'gpt-6-luna', collectDesign: 'gemini-4-neon', writer: 'claude-opus-5-6' }, { chosen: ['collectOss', 'writer'] }));
  const 노 = (노드, 도구) => 수집모델.노드모델(노드, 도구, { 기본: { 모델: '기본값' }, 엔드포인트: s.엔드포인트 });
  assert.equal((await 노('collectOss', 'carbon')).출처, '기본', 'GPT 배정은 agy에 넣지 않는다');
  assert.equal((await 노('collectOss', 'claude')).출처, '기본');
  assert.equal((await 노('collectDesign', 'gemini')).출처, '기본', 'chosen에 없는 자리');
  assert.equal((await 노('writer', 'claude')).출처, '기본', '수집 노드가 아니다');
  assert.equal((await 노('collectOss', 'grok')).출처, '기본', '모르는 도구');
  assert.deepEqual(await 노('collectOss', 'codex'), { 모델: 'gpt-6-luna', 추론: 'low', 출처: 'solio', 선택모델ID: 'gpt-6-luna', 세션ID: 세션A });
});

test('과도기 구버전 Solio 앱이 보낸 gpt-6.2-astra는 정본 gpt-6.3-astra로 올리고, 허용표 밖 번호는 그대로 거절한다', async () => {
  const s = await 시험서버(활성({ collectOss: 'gpt-6.2-astra', collectDesign: 'gpt-9-made-up', collectContests: 'rm -rf /' }));
  const 읽음 = await 수집모델.워크플로우읽기({ 엔드포인트: s.엔드포인트 });
  assert.deepEqual(읽음, { v: 1, active: true, sessionId: 세션A, assignments: { collectOss: 'gpt-6.3-astra' }, chosen: ['collectOss'], updatedAt: 1 });
  assert.deepEqual(await 수집모델.노드모델('collectOss', 'sol', { 기본: 수집모델.SOL, 엔드포인트: s.엔드포인트 }),
    { ...수집모델.SOL, 모델: 'gpt-6.3-astra', 추론: 'high', 출처: 'solio', 선택모델ID: 'gpt-6.3-astra', 세션ID: 세션A });
  assert.equal((await 수집모델.노드모델('collectDesign', 'sol', { 기본: 수집모델.SOL, 엔드포인트: s.엔드포인트 })).출처, '기본', '미등록 모델 번호');
  assert.equal((await 수집모델.노드모델('collectContests', 'sol', { 기본: 수집모델.SOL, 엔드포인트: s.엔드포인트 })).출처, '기본');
  const 밖만 = await 시험서버(활성({ collectOss: 'gpt-6.1-astra' }));
  assert.equal(await 수집모델.워크플로우읽기({ 엔드포인트: 밖만.엔드포인트 }), null, '별칭에 없는 옛 번호');
});

test('구버전 Solio 앱이 IPC로 보낸 Opus 5.5 배정을 Opus 5.6으로 올린다', async () => {
  assert.equal(Object.hasOwn(수집모델.허용모델, 'claude-opus-5-5'), false);
  const s = await 시험서버(활성({ collectOss: 'claude-opus-5-5' }));
  assert.deepEqual(await 수집모델.노드모델('collectOss', 'claude', { 엔드포인트: s.엔드포인트 }),
    { 모델: 'claude-opus-5-6', 출처: 'solio', 선택모델ID: 'claude-opus-5-6', 세션ID: 세션A });
});

test('6.3 Astra 전환: 구버전 Solio 앱이 보낸 gpt-6.2-sol-max는 데스크톱 별칭과 같은 gpt-6.3-astra-xhigh로 올리고, 허용표에서 옛 SOL은 빠진다', async () => {
  assert.equal(Object.hasOwn(수집모델.허용모델, 'gpt-6.2-sol-max'), false);
  assert.deepEqual({ ...수집모델.허용모델['gpt-6.3-astra-xhigh'] }, { vendor: 'gpt', 모델: 'gpt-6.3-astra', 추론: 'xhigh' });
  assert.deepEqual({ ...수집모델.허용모델['gpt-6.3-astra'] }, { vendor: 'gpt', 모델: 'gpt-6.3-astra', 추론: 'high' });
  assert.deepEqual(await 데스크톱.resolveWorkflowTurnOptions(async () => 'gpt-6.2-sol-max', 'collectOss', 'codex'), { model: 'gpt-6.3-astra', effort: 'xhigh' }, '데스크톱 본체와 1:1로 같은 승격');
  const s = await 시험서버(활성({ collectOss: 'gpt-6.2-sol-max', collectContests: 'gpt-6.2-astra' }));
  const 읽음 = await 수집모델.워크플로우읽기({ 엔드포인트: s.엔드포인트 });
  assert.deepEqual(읽음.assignments, { collectOss: 'gpt-6.3-astra-xhigh', collectContests: 'gpt-6.3-astra' });
  assert.deepEqual(await 수집모델.노드모델('collectOss', 'sol', { 기본: 수집모델.SOL, 엔드포인트: s.엔드포인트 }),
    { ...수집모델.SOL, 모델: 'gpt-6.3-astra', 추론: 'xhigh', 출처: 'solio', 선택모델ID: 'gpt-6.3-astra-xhigh', 세션ID: 세션A });
  assert.equal((await 수집모델.노드모델('collectOss', 'carbon', { 기본: 수집모델.카본, 엔드포인트: s.엔드포인트 })).출처, '기본', '승격한 GPT 배정도 agy에 넣지 않는다');
});

test('실물 데스크톱 서비스: 공모찾기 · 오픈소스조사 · 디자인참고가 collectContests · collectOss · collectDesign 배정으로 Codex · agy · Claude를 부른다', async () => {
  const { wf } = await 데스크톱회원();
  const 엔드포인트 = wf.ipcEndpoint;
  assert.equal((await wf.setAssignment({ nodeId: 'collectContests', modelId: 'gpt-6.3-astra' })).ok, true);
  await 바이너리(async () => {
    // 공모찾기: Codex
    let a = 받아적기();
    let r = await 공모.부르기('sol', '요청', 60_000, { 엔드포인트, 실행: a.실행 });
    assert.deepEqual([값(a.부름[0].인자들, '-m'), 추론값(a.부름[0].인자들)], ['gpt-6.3-astra', 'model_reasoning_effort="high"']);
    assert.deepEqual([r.답글, r.사용모델, r.사용추론, r.모델출처], ['{"ok":true}', 'gpt-6.3-astra', 'high', 'solio']);
    assert.equal((await 공모.모델고르기('sol', { 엔드포인트 })).선택모델ID, 'gpt-6.3-astra');
    // userData로도 같은 서버를 찾는다
    assert.equal((await 공모.모델고르기('sol', { userData: path.dirname(wf.root) })).선택모델ID, 'gpt-6.3-astra');
    // 공모찾기: Claude · agy
    assert.equal((await wf.setAssignment({ nodeId: 'collectContests', modelId: 'claude-fable-5-2' })).ok, true);
    a = 받아적기();
    await 공모.부르기('opus', '요청', 60_000, { 엔드포인트, 실행: a.실행 });
    assert.equal(값(a.부름[0].인자들, '--model'), 'claude-fable-5-2');
    assert.equal((await wf.setAssignment({ nodeId: 'collectContests', modelId: 'gemini-4-neon' })).ok, true);
    a = 받아적기();
    r = await 공모.부르기('gemini', '요청', 120_000, { 엔드포인트, 실행: a.실행 });
    assert.equal(값(a.부름[0].인자들, '--model'), 'gemini-4-neon');
    assert.equal(r.모델출처, 'solio');
    a = 받아적기();
    await 공모.부르기('sol', '요청', 60_000, { 엔드포인트, 실행: a.실행 });
    assert.equal(값(a.부름[0].인자들, '-m'), 'gpt-6.3-astra', 'Gemini 배정은 Codex에 넣지 않는다');
    // 오픈소스조사: collectOss → sol · carbon · claude, 노드를 주면 그 자리
    assert.equal((await wf.setAssignment({ nodeId: 'collectOss', modelId: 'gpt-6-luna' })).ok, true);
    assert.equal((await wf.setAssignment({ nodeId: 'collectDesign', modelId: 'gemini-4-neon' })).ok, true);
    a = 받아적기();
    r = await 조사.부르기('sol', '요청', 60_000, { 엔드포인트, 실행: a.실행 });
    assert.deepEqual([값(a.부름[0].인자들, '-m'), 추론값(a.부름[0].인자들), r.사용모델, r.모델출처], ['gpt-6-luna', 'model_reasoning_effort="low"', 'gpt-6-luna', 'solio']);
    a = 받아적기();
    await 조사.부르기('carbon', '요청', 120_000, { 노드: 'collectDesign', 엔드포인트, 실행: a.실행 });
    assert.equal(값(a.부름[0].인자들, '--model'), 'gemini-4-neon');
    a = 받아적기();
    await 조사.부르기('carbon', '요청', 120_000, { 엔드포인트, 실행: a.실행 });
    assert.equal(값(a.부름[0].인자들, '--model'), 'gemini-4-carbon-high', 'GPT 배정은 카본에 넣지 않는다');
    assert.equal((await wf.setAssignment({ nodeId: 'collectOss', modelId: 'claude-haiku-5-5' })).ok, true);
    const 고른 = await 조사.조사관고르기(null, { 엔드포인트 });
    assert.deepEqual(고른.누가들, ['sol', 'carbon', 'claude']);
    assert.deepEqual([고른.선택모델들.claude.모델, 고른.선택모델들.claude.자동추가, 고른.선택모델들.claude.세션ID], ['claude-haiku-5-5', true, wf.liveSnapshot().sessionId]);
    assert.deepEqual(await 조사.조사관고르기(['claude'], { 엔드포인트 }), { 누가들: ['claude'], 선택모델들: {} }, '명시한 조사관이 이긴다');
    a = 받아적기();
    r = await 조사.부르기('claude', '요청', 60_000, { 선택모델: 고른.선택모델들.claude, 엔드포인트, 실행: a.실행 });
    assert.deepEqual([값(a.부름[0].인자들, '--model'), r.사용모델], ['claude-haiku-5-5', 'claude-haiku-5-5']);
    await assert.rejects(조사.부르기('grok', '요청', 1000, { 엔드포인트, 실행: a.실행 }), /모르는 조사관/);
    // 디자인참고: collectDesign에 Claude를 고르면 Claude 조사관이 더해져 그 모델로 불린다
    assert.equal((await wf.setAssignment({ nodeId: 'collectDesign', modelId: 'claude-fable-5-2' })).ok, true);
    // 조사관고르기는 동기 그대로이고, Claude 자동 추가는 읽기단계가 한다(R9 P1-8)
    assert.deepEqual(디.조사관고르기({}), ['sol', 'carbon']);
    assert.deepEqual(디.조사관고르기({ SYNK_DESIGN_REVIEWERS: 'sol' }), ['sol'], '명시한 값이 이긴다');
    assert.deepEqual(디.조사관고르기({ SYNK_DESIGN_REVIEWERS: 'sol,claude' }), ['sol', 'claude']);
    assert.throws(() => 디.조사관고르기({ SYNK_DESIGN_REVIEWERS: 'grok' }), /sol · carbon · claude/);
    const { 보관함, 날짜 } = 디자인보관함();
    a = 받아적기(디자인답);
    const 받음 = [];
    const 부르기 = (누가, 글내용, 시간ms, 옵션) => { 받음.push({ 누가, 옵션 }); return 누가 === 'claude' ? 조사.부르기(누가, 글내용, 시간ms, { ...옵션, 실행: a.실행 }) : Promise.resolve({ 막힘: '실패', 까닭: '시험' }); };
    await 조용히(() => 디.읽기단계({ 보관함, 날짜, 시간분: 1 }, { 부르기, 엔드포인트, 설정env: {} }));
    assert.deepEqual(받음.map((x) => x.누가).sort(), ['carbon', 'claude', 'sol']);
    assert.ok(받음.every((x) => x.옵션.노드 === 'collectDesign' && x.옵션.엔드포인트 === 엔드포인트));
    assert.deepEqual(a.부름.map((x) => 값(x.인자들, '--model')), ['claude-fable-5-2']);
    const 답 = 읽기(path.join(보관함, 날짜, '답_claude.json'));
    assert.deepEqual([답.결과, 답.모델], ['받음', 'claude-fable-5-2']);
    // 솔리오 출처 디스크 답은 지금 세션과 같을 때만 판에 싣는다(R10 P0-1)
    assert.deepEqual(디.디자인판(보관함, { 오늘: 날짜, 허용세션ID: wf.liveSnapshot().sessionId })[0].reviewers, ['Claude']);
    assert.deepEqual(디.디자인판(보관함, { 오늘: 날짜 })[0].reviewers, [], '세션을 모르면 솔리오 답을 싣지 않는다');
  });
});

test('R8 P0-2 공모찾기: 모델을 고른 뒤 띄우기 직전에 로그아웃 · 계정 전환이 있으면 옛 회원 모델이 아니라 최신 모델로 부르고 요약도 그 값이다', async () => {
  const 돌려 = async (바꿈) => {
    // 회원 A는 기본값(gpt-6.3-astra · high)과 실행 인자가 갈리는 XHigh를 골랐다
    const 서버 = await 시험서버(활성({ collectContests: 'gpt-6.3-astra-xhigh' }));
    const a = 받아적기('');
    const 부르기 = async (누가, 글내용, 시간ms, 옵션) => { 바꿈(서버); return 공모.부르기(누가, 글내용, 시간ms, { ...옵션, 실행: a.실행 }); };
    const 줄들 = await 받아찍기(() => 공모.main(['sol', '--보관함', 방(), '--시간분', '1'], { 부르기, 엔드포인트: 서버.엔드포인트 }));
    return { 요약: JSON.parse(줄들.at(-1)), 인자: a.부름.map((x) => [값(x.인자들, '-m'), 추론값(x.인자들)]) };
  };
  // 대조: 그대로면 고른 Astra XHigh
  let r = await 돌려(() => {});
  assert.deepEqual(r.인자, [['gpt-6.3-astra', 'model_reasoning_effort="xhigh"']]);
  assert.deepEqual([r.요약.입력출처, r.요약.모델, r.요약.모델출처], ['ai', 'gpt-6.3-astra', 'solio']);
  // 로그아웃 → 기본 6.3 Astra high
  r = await 돌려((s) => s.바꾸기(꺼짐));
  assert.deepEqual(r.인자, [['gpt-6.3-astra', 'model_reasoning_effort="high"']]);
  assert.deepEqual([r.요약.모델, r.요약.모델출처], ['gpt-6.3-astra', '기본']);
  // B 회원으로 전환(B는 Luna) → Luna
  r = await 돌려((s) => s.바꾸기(활성({ collectContests: 'gpt-6-luna' }, { sessionId: 세션B })));
  assert.deepEqual(r.인자, [['gpt-6-luna', 'model_reasoning_effort="low"']]);
  assert.deepEqual([r.요약.모델, r.요약.모델출처], ['gpt-6-luna', 'solio']);
  // 앱이 꺼짐 → 기본
  r = await 돌려((s) => s.닫기());
  assert.deepEqual(r.인자, [['gpt-6.3-astra', 'model_reasoning_effort="high"']]);
  assert.deepEqual([r.요약.모델, r.요약.모델출처], ['gpt-6.3-astra', '기본']);
  // 외부에서 넘긴 선택모델도 띄우기 직전 값이 이긴다
  const 서버 = await 시험서버(꺼짐);
  const a = 받아적기();
  const 결과 = await 공모.부르기('sol', '요청', 60_000, { 선택모델: { 이름: 'Sol', 모델: 'gpt-6.3-astra', 추론: 'xhigh', 출처: 'solio', 선택모델ID: 'gpt-6.3-astra-xhigh', 세션ID: 세션A }, 엔드포인트: 서버.엔드포인트, 실행: a.실행 });
  assert.deepEqual([값(a.부름[0].인자들, '-m'), 추론값(a.부름[0].인자들), 결과.사용모델, 결과.모델출처], ['gpt-6.3-astra', 'model_reasoning_effort="high"', 'gpt-6.3-astra', '기본']);
  // --답 재처리는 AI를 부르지 않으니 입력출처: 파일만
  const 답 = path.join(방(), '답.txt');
  fs.writeFileSync(답, '이건 JSON이 아니다');
  let 불림 = 0;
  const 줄들 = await 받아찍기(() => 공모.main(['sol', '--보관함', 방(), '--답', 답], { 부르기: async () => { 불림++; return { 막힘: '실패' }; }, 엔드포인트: 서버.엔드포인트 }));
  const 요약 = JSON.parse(줄들.at(-1));
  assert.equal(불림, 0);
  assert.equal(요약.입력출처, '파일');
  assert.equal(Object.hasOwn(요약, '모델'), false);
  assert.equal(Object.hasOwn(요약, '모델출처'), false);
});

test('R8 P0-2 · P1-4 오픈소스조사: 띄우기 직전 세션이 바뀌면 자동 Claude는 건너뛰고 옛 답_claude.json은 보고에 섞이지 않으며, SOL은 최신 모델로 부른다', async () => {
  await 바이너리(async () => {
    const 돌려 = async (바꿈, { 옛답 = true } = {}) => {
      const 서버 = await 시험서버(활성({ collectOss: 'claude-fable-5-2' }));
      const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
      if (옛답) fs.writeFileSync(path.join(날폴더, '답_claude.json'), 옛클로드답());
      const a = 받아적기(오픈소스답);
      let 바뀜 = false;
      const 부르기 = async (누가, 글내용, 시간ms, 옵션) => {
        if (!바뀜) { 바뀜 = true; 바꿈(서버); }
        return 조사.부르기(누가, 글내용, 시간ms, { ...옵션, 실행: a.실행 });
      };
      await 조용히(() => 조사.main(['전부', '--보관함', 보관함, '--날짜', 날짜], { 부르기, 엔드포인트: 서버.엔드포인트 }));
      return {
        claude: a.부름.filter((x) => x.인자들.includes('--allowedTools')).map((x) => 값(x.인자들, '--model')),
        sol: a.부름.filter((x) => x.인자들.includes('-m')).map((x) => 값(x.인자들, '-m')),
        답: 읽기(path.join(날폴더, '답_claude.json')), 보고: fs.readFileSync(path.join(날폴더, '보고.md'), 'utf8'),
      };
    };
    // 대조: 그대로면 자동 Claude가 Fable로 불리고(옛 Opus 답은 모델이 달라 다시 쓰지 않는다) 보고에 나온다
    let r = await 돌려(() => {});
    assert.deepEqual(r.claude, ['claude-fable-5-2']);
    assert.deepEqual([r.답.결과, r.답.모델], ['받음', 'claude-fable-5-2']);
    assert.match(r.보고, /Claude\(/);
    // B 회원으로 전환(같은 Fable이지만 다른 세션) → Claude 건너뜀, 답 파일은 덮어쓰지 않고(R10 P1-1) 보고에 Claude 없음
    r = await 돌려((s) => s.바꾸기(활성({ collectOss: 'claude-fable-5-2' }, { sessionId: 세션B })));
    assert.deepEqual(r.claude, []);
    assert.deepEqual([r.답.결과, r.답.모델], ['받음', 'claude-opus-5-6'], '건너뛰어도 답 파일을 건드리지 않는다');
    assert.doesNotMatch(r.보고, /Claude/);
    // 로그아웃 → 건너뜀
    r = await 돌려((s) => s.바꾸기(꺼짐));
    assert.deepEqual([r.claude, r.답.모델], [[], 'claude-opus-5-6']);
    assert.doesNotMatch(r.보고, /Claude/);
    // 같은 세션에서 다른 Claude 모델로 바뀜 → 고를 때 모델로 부르지 않는다
    r = await 돌려((s) => s.바꾸기(활성({ collectOss: 'claude-haiku-5-5' })));
    assert.deepEqual(r.claude, []);
    // 같은 세션에서 GPT 배정으로 바뀌면 SOL이 그 최신 모델로 불린다(자동 Claude는 건너뜀)
    r = await 돌려((s) => s.바꾸기(활성({ collectOss: 'gpt-6.3-astra' })));
    assert.deepEqual([r.claude, r.sol], [[], ['gpt-6.3-astra']]);
  });
  // 이번 회차 조사관에 Claude가 없으면(배정 없음) 오늘 남은 답_claude.json을 보고에 합치지 않는다
  const 서버 = await 시험서버(꺼짐);
  const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
  fs.writeFileSync(path.join(날폴더, '답_claude.json'), 옛클로드답('claude-fable-5-2'));
  const a = 받아적기(오픈소스답);
  await 조용히(() => 조사.main(['전부', '--보관함', 보관함, '--날짜', 날짜], { 부르기: (누가, 글, ms, 옵션) => 조사.부르기(누가, 글, ms, { ...옵션, 실행: a.실행 }), 엔드포인트: 서버.엔드포인트 }));
  assert.doesNotMatch(fs.readFileSync(path.join(날폴더, '보고.md'), 'utf8'), /Claude/);
});

test('R8 P1-3 오픈소스조사: 같은 날 Astra XHigh에서 Astra로 바꾸면 오늘 답_sol.json을 다시 쓰지 않고 새로 부르며, 모델 기록 없는 옛 답은 기본일 때만 쓴다', async () => {
  const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
  const 답파일 = path.join(날폴더, '답_sol.json');
  const 서버 = await 시험서버(활성({ collectOss: 'gpt-6.3-astra-xhigh' }));
  const 돌려 = async () => {
    const a = 받아적기(오픈소스답);
    await 조용히(() => 조사.main(['조사', 'sol', '--보관함', 보관함, '--날짜', 날짜], { 부르기: (누가, 글, ms, 옵션) => 조사.부르기(누가, 글, ms, { ...옵션, 실행: a.실행 }), 엔드포인트: 서버.엔드포인트 }));
    return a.부름.map((x) => [값(x.인자들, '-m'), 추론값(x.인자들)]);
  };
  assert.deepEqual(await 돌려(), [['gpt-6.3-astra', 'model_reasoning_effort="xhigh"']]);
  assert.deepEqual([읽기(답파일).결과, 읽기(답파일).모델, 읽기(답파일).추론], ['받음', 'gpt-6.3-astra', 'xhigh']);
  assert.deepEqual(await 돌려(), [], '같은 모델 · 추론이면 오늘 답을 다시 쓴다');
  서버.바꾸기(활성({ collectOss: 'gpt-6.3-astra' }));
  assert.deepEqual(await 돌려(), [['gpt-6.3-astra', 'model_reasoning_effort="high"']]);
  assert.deepEqual([읽기(답파일).모델, 읽기(답파일).추론], ['gpt-6.3-astra', 'high']);
  assert.deepEqual(await 돌려(), []);
  // 모델 기록 없는 옛 답: 솔리오 배정이 있으면 새로, 기본이면 다시 쓴다
  const 옛 = () => { const j = 읽기(답파일); delete j.모델; delete j.추론; fs.writeFileSync(답파일, JSON.stringify(j)); };
  옛();
  assert.deepEqual(await 돌려(), [['gpt-6.3-astra', 'model_reasoning_effort="high"']]);
  옛();
  서버.바꾸기(꺼짐);
  assert.deepEqual(await 돌려(), [], '기본 모델이면 옛 답을 다시 쓴다');
  // 답재사용 규칙 그대로
  assert.equal(조사.답재사용({ 모델: 'a', 추론: null }, { 모델: 'a', 출처: 'solio' }), true);
  assert.equal(조사.답재사용({ 모델: 'a', 추론: 'max' }, { 모델: 'a', 추론: 'low' }), false);
  assert.equal(조사.답재사용({}, { 모델: 'a', 출처: '기본' }), true);
  assert.equal(조사.답재사용({}, { 모델: 'a', 출처: 'solio' }), false);
});

test('R8 P1-4 디자인참고: 자동 Claude를 건너뛰거나 이번 회차에 Claude를 쓰지 않으면 옛 답_claude.json이 디자인 판에 섞이지 않는다', async () => {
  await 바이너리(async () => {
    const 돌려 = async (바꿈, 설정env = {}) => {
      const 서버 = await 시험서버(활성({ collectDesign: 'claude-fable-5-2' }));
      const { 보관함, 날짜 } = 디자인보관함();
      fs.writeFileSync(path.join(보관함, 날짜, '답_claude.json'), 옛클로드답());
      const a = 받아적기(디자인답);
      const 부르기 = async (누가, 글내용, 시간ms, 옵션) => {
        if (누가 !== 'claude') return { 막힘: '실패', 까닭: '시험' };
        바꿈(서버);
        return 조사.부르기(누가, 글내용, 시간ms, { ...옵션, 실행: a.실행 });
      };
      const 답들 = await 조용히(() => 디.읽기단계({ 보관함, 날짜, 시간분: 1 }, { 부르기, 엔드포인트: 서버.엔드포인트, 설정env }));
      // main처럼 이번 회차 답들을 오늘 판에 넘긴다
      return { 부름: a.부름.length, 답: 읽기(path.join(보관함, 날짜, '답_claude.json')), 판: 디.디자인판(보관함, { 오늘: 날짜, 답들 }) };
    };
    // 대조: 그대로면 Fable로 부르고 판에 Claude 의견이 실린다
    let r = await 돌려(() => {});
    assert.deepEqual([r.부름, r.답.결과, r.답.모델, r.판[0].reviewers], [1, '받음', 'claude-fable-5-2', ['Claude']]);
    // 세션 전환 · 로그아웃 → 건너뜀, 답 파일은 건드리지 않고(R10 P1-1) 판에 Claude 없음
    for (const 바꿈 of [(s) => s.바꾸기(활성({ collectDesign: 'claude-fable-5-2' }, { sessionId: 세션B })), (s) => s.바꾸기(꺼짐), (s) => s.닫기()]) {
      r = await 돌려(바꿈);
      assert.deepEqual([r.부름, r.답.결과, r.답.모델], [0, '받음', 'claude-opus-5-6']);
      assert.deepEqual(r.판[0].reviewers, []);
      assert.equal(r.판[0].take.how, '');
    }
    // 이번 회차에 Claude를 쓰지 않음(SYNK_DESIGN_REVIEWERS=sol) → 판에 옛 Claude 답 없음
    r = await 돌려(() => {}, { SYNK_DESIGN_REVIEWERS: 'sol' });
    assert.deepEqual([r.부름, r.답.결과, r.판[0].reviewers], [0, '받음', []]);
  });
  // 하루줄들은 넘겨받은 답들만 합칠 수도 있다
  const { 보관함, 날짜 } = 디자인보관함();
  fs.writeFileSync(path.join(보관함, 날짜, '답_claude.json'), 옛클로드답());
  assert.deepEqual(디.하루줄들(보관함, 날짜, {})[0].reviewers, ['Claude']);
  assert.deepEqual(디.하루줄들(보관함, 날짜, {}, { 답들: { sol: { a1: { when: '지금', take: '새 답', skip: '' } } } })[0].reviewers, ['SOL']);
});

test('R8 P1-5 디자인참고: Claude를 명시했고 배정이 없다가 띄우기 직전 Haiku가 배정되면 답_claude.json에 실제로 띄운 claude-haiku-5-5를 적는다', async () => {
  await 바이너리(async () => {
    const 서버 = await 시험서버(꺼짐);
    const { 보관함, 날짜 } = 디자인보관함();
    const a = 받아적기(디자인답);
    const 받음 = [];
    const 부르기 = async (누가, 글내용, 시간ms, 옵션) => {
      받음.push(옵션.선택모델);
      서버.바꾸기(활성({ collectDesign: 'claude-haiku-5-5' }));
      return 조사.부르기(누가, 글내용, 시간ms, { ...옵션, 실행: a.실행 });
    };
    await 조용히(() => 디.읽기단계({ 보관함, 날짜, 시간분: 1 }, { 부르기, 엔드포인트: 서버.엔드포인트, 설정env: { SYNK_DESIGN_REVIEWERS: 'claude' } }));
    assert.deepEqual([받음.length, 받음[0].모델, 받음[0].출처], [1, 'claude-opus-5-6', '기본'], '고를 때는 배정이 없어 기본 Opus였다');
    assert.deepEqual(a.부름.map((x) => 값(x.인자들, '--model')), ['claude-haiku-5-5']);
    const 답 = 읽기(path.join(보관함, 날짜, '답_claude.json'));
    assert.deepEqual([답.결과, 답.모델, 답.추론], ['받음', 'claude-haiku-5-5', null]);
  });
});

test('R8 P2-1 오픈소스조사: --답은 조사관 한 명과만 쓸 수 있다', async () => {
  const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
  const 답 = path.join(방(), '답.json');
  fs.writeFileSync(답, '{}');
  const 서버 = await 시험서버(꺼짐);
  await assert.rejects(조사.main(['조사', '--조사관', 'sol,claude', '--답', 답, '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트 }), /--답은 조사관 한 명과 함께 써야 합니다/);
  await assert.rejects(조사.main(['조사', 'sol', '--조사관', 'claude', '--답', 답, '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트 }), /--답은 조사관 한 명과 함께 써야 합니다/);
  assert.equal(fs.existsSync(path.join(날폴더, '답_sol.json')), false);
  assert.equal(fs.existsSync(path.join(날폴더, '답_claude.json')), false);
  // 한 명이면 그대로 받고, 부르지 않았으니 모델을 적지 않는다
  await 조용히(() => 조사.main(['조사', 'sol', '--답', 답, '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트, 부르기: async () => assert.fail('부르면 안 된다') }));
  const j = 읽기(path.join(날폴더, '답_sol.json'));
  assert.deepEqual([j.입력출처, Object.hasOwn(j, '모델')], ['파일', false]);
  assert.equal(fs.existsSync(path.join(날폴더, '답_claude.json')), false);
});

test('격리: 디자인 읽기단계는 process.env의 SYNK_DESIGN_REVIEWERS=none이 아니라 넘긴 설정env를 따르고, 회원 파일 도우미에 디스크 미러가 없다', async () => {
  const { 보관함, 날짜 } = 디자인보관함();
  const 서버 = await 시험서버(꺼짐);
  const 받음 = [];
  const 부르기 = async (누가, 글내용, 시간ms, 옵션) => { 받음.push({ 누가, 옵션 }); return { 막힘: '실패', 까닭: '시험' }; };
  const 앞 = process.env.SYNK_DESIGN_REVIEWERS;
  process.env.SYNK_DESIGN_REVIEWERS = 'none';
  try { await 조용히(() => 디.읽기단계({ 보관함, 날짜, 시간분: 1 }, { 부르기, 엔드포인트: 서버.엔드포인트, 설정env: {} })); } finally {
    if (앞 === undefined) delete process.env.SYNK_DESIGN_REVIEWERS; else process.env.SYNK_DESIGN_REVIEWERS = 앞;
  }
  assert.deepEqual(받음.map((r) => r.누가).sort(), ['carbon', 'sol']);
  for (const r of 받음) assert.deepEqual(r.옵션, { 노드: 'collectDesign', 선택모델: { ...조사.조사관들[r.누가], 출처: '기본', 선택모델ID: null }, 엔드포인트: 서버.엔드포인트, 설정env: {} });
  // 디스크 미러 흔적이 남지 않았다. 12-10까지 회원 파일 도우미는 HEAD와의 차이로 보았는데, 다른 작업이 그 파일을 고치면 올리기 전에는 늘 걸리고 올라간 뒤에는 아무것도 보지 못했다
  const 원본 = ['solio-workflow-config.cjs', 'solio-member-file.cjs'].map((이름) => fs.readFileSync(path.join(__dirname, '..', 'desktop', 'src', 이름), 'utf8')).join('\n');
  for (const 옛것 of ['cli-state-', '.alive', 'cli-active.json', 'tombstone', 'purgeAllStatesSync', 'invalidationRetry']) assert.ok(!원본.includes(옛것), 옛것);
  assert.ok(!fs.readFileSync(path.join(__dirname, '..', 'tools', '수집', '모델.js'), 'utf8').includes('cli-state-'));
});

test('R9 P1-1 · P1-8 디자인참고: 재기는 함수로 내보내고, 조사관고르기는 동기 배열을 돌려준다', () => {
  assert.equal(typeof 디.재기, 'function');
  const 고른 = 디.조사관고르기({});
  assert.equal(Array.isArray(고른), true);
  assert.equal(typeof 고른.then, 'undefined', 'Promise가 아니다');
  assert.deepEqual(고른, ['sol', 'carbon']);
  assert.deepEqual(디.조사관고르기({ SYNK_DESIGN_REVIEWERS: 'none' }), []);
  assert.deepEqual(디.조사관고르기({ SYNK_DESIGN_REVIEWERS: 'claude' }), ['claude']);
});

/* 실행 도중 서버 응답을 바꾸는 실행기(띄운 뒤 · 끝나기 전에 로그아웃 · 전환이 일어난 셈) */
function 도중바꿈(답, 바꿈) {
  const a = 받아적기(답);
  return { 부름: a.부름, 실행: async (파일, 인자들, 옵션) => { const r = await a.실행(파일, 인자들, 옵션); await 바꿈(인자들); return r; } };
}

test('R9 P0-1 · P0-2 실행 중 솔리오 세션이 바뀌면 오픈소스조사 · 공모찾기 · 디자인참고 모두 그 답을 쓰지도 집계하지도 않는다', async () => {
  await 바이너리(async () => {
    for (const 바꿈 of [(s) => s.바꾸기(활성({ collectOss: 'gpt-6.3-astra' }, { sessionId: 세션B })), (s) => s.바꾸기(꺼짐), (s) => s.닫기()]) {
      // 오픈소스조사 전부: SOL은 솔리오 Astra로 띄웠지만 끝나기 전에 세션이 바뀐다. 카본은 기본 모델이라 그대로 받는다
      const 서버 = await 시험서버(활성({ collectOss: 'gpt-6.3-astra' }));
      const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
      const a = 도중바꿈(오픈소스답, async (인자들) => { if (인자들.includes('-m')) await 바꿈(서버); });
      const 줄들 = await 받아찍기(() => 조사.main(['전부', '--보관함', 보관함, '--날짜', 날짜], { 부르기: (누가, 글, ms, 옵션) => 조사.부르기(누가, 글, ms, { ...옵션, 실행: a.실행 }), 엔드포인트: 서버.엔드포인트 }));
      assert.deepEqual(a.부름.filter((x) => x.인자들.includes('-m')).map((x) => 값(x.인자들, '-m')), ['gpt-6.3-astra'], '띄우기는 했다');
      assert.equal(fs.existsSync(path.join(날폴더, '답_sol.json')), false, '옛 회원의 답 파일에 쓰지 않는다');
      assert.equal(읽기(path.join(날폴더, '답_carbon.json')).결과, '받음');
      const 보고 = fs.readFileSync(path.join(날폴더, '보고.md'), 'utf8');
      assert.doesNotMatch(보고, /GPT\(/, '보고에도 섞지 않는다');
      assert.match(보고, /카본\(받음/);
      assert.ok(줄들.some((l) => l.includes('실행 중 솔리오 세션이 바뀌어 결과를 저장하지 않음')));
    }
    // 공모찾기: 원본 파일을 남기지 않고 요약은 건너뜀
    const 서버 = await 시험서버(활성({ collectContests: 'gpt-6.3-astra' }));
    const 보관함 = 방();
    const a = 도중바꿈('{"items":[]}', async () => 서버.바꾸기(활성({ collectContests: 'gpt-6.3-astra' }, { sessionId: 세션B })));
    let 코드;
    const 줄들 = await 받아찍기(async () => { 코드 = await 공모.main(['sol', '--보관함', 보관함, '--시간분', '1'], { 부르기: (누가, 글, ms, 옵션) => 공모.부르기(누가, 글, ms, { ...옵션, 실행: a.실행 }), 엔드포인트: 서버.엔드포인트 }); });
    const 요약 = JSON.parse(줄들.at(-1));
    assert.deepEqual([요약.결과, 요약.까닭, 코드], ['건너뜀', '실행 중 솔리오 세션이 바뀌어 결과를 저장하지 않음', 2]);
    assert.equal(fs.existsSync(path.join(보관함, '공모수집')), false, '원본 파일을 쓰지 않는다');
    // 디자인참고: 명시한 Claude가 솔리오 Fable로 띄워졌는데 끝나기 전에 로그아웃
    const 디서버 = await 시험서버(활성({ collectDesign: 'claude-fable-5-2' }));
    const { 보관함: 디보관함, 날짜 } = 디자인보관함();
    const d = 도중바꿈(디자인답, async () => 디서버.바꾸기(꺼짐));
    await 조용히(() => 디.읽기단계({ 보관함: 디보관함, 날짜, 시간분: 1 }, { 부르기: (누가, 글, ms, 옵션) => 조사.부르기(누가, 글, ms, { ...옵션, 실행: d.실행 }), 엔드포인트: 디서버.엔드포인트, 설정env: { SYNK_DESIGN_REVIEWERS: 'claude' } }));
    assert.deepEqual(d.부름.map((x) => 값(x.인자들, '--model')), ['claude-fable-5-2']);
    assert.equal(fs.existsSync(path.join(디보관함, 날짜, '답_claude.json')), false);
    assert.deepEqual(디.디자인판(디보관함, { 오늘: 날짜 })[0].reviewers, []);
  });
});

test('R9 P0-2 오픈소스조사: 전부는 겹친 회차가 디스크 답을 덮어써도 이번 회차 메모리 답을 집계하고, 솔리오 답 캐시는 같은 세션에서만 다시 쓴다', async () => {
  await 바이너리(async () => {
    const 서버 = await 시험서버(꺼짐);
    const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
    const 카본파일 = path.join(날폴더, '답_carbon.json');
    const a = 받아적기(오픈소스답);
    const 실행 = async (파일, 인자들, 옵션) => {
      if (인자들.includes('-m')) {
        // SOL이 도는 사이 카본 답이 저장되고, 겹친 다른 회차가 그 파일을 덮어쓴다
        for (let i = 0; i < 200 && 읽기안전(카본파일)?.결과 !== '받음'; i++) await new Promise((r) => setTimeout(r, 10));
        fs.writeFileSync(카본파일, JSON.stringify({ 결과: '못 부름', 까닭: '다른 회차가 덮어씀' }));
      }
      return a.실행(파일, 인자들, 옵션);
    };
    await 조용히(() => 조사.main(['전부', '--보관함', 보관함, '--날짜', 날짜], { 부르기: (누가, 글, ms, 옵션) => 조사.부르기(누가, 글, ms, { ...옵션, 실행 }), 엔드포인트: 서버.엔드포인트 }));
    assert.equal(읽기(카본파일).까닭, '다른 회차가 덮어씀', '디스크는 덮어쓰였다');
    const 보고 = fs.readFileSync(path.join(날폴더, '보고.md'), 'utf8');
    assert.match(보고, /카본\(받음/);
    assert.doesNotMatch(보고, /다른 회차가 덮어씀/);
  });
  // 솔리오 출처 답 파일에는 출처와 세션 번호가 남고, 같은 세션 · 같은 모델일 때만 다시 쓴다
  const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
  const 서버 = await 시험서버(활성({ collectOss: 'gpt-6.3-astra' }));
  const 돌려 = async () => {
    const a = 받아적기(오픈소스답);
    await 조용히(() => 조사.main(['조사', 'sol', '--보관함', 보관함, '--날짜', 날짜], { 부르기: (누가, 글, ms, 옵션) => 조사.부르기(누가, 글, ms, { ...옵션, 실행: a.실행 }), 엔드포인트: 서버.엔드포인트 }));
    return a.부름.length;
  };
  assert.equal(await 돌려(), 1);
  const 답 = 읽기(path.join(날폴더, '답_sol.json'));
  assert.deepEqual([답.모델, 답.모델출처, 답.세션ID], ['gpt-6.3-astra', 'solio', 세션A]);
  assert.equal(await 돌려(), 0, '같은 세션 · 같은 모델이면 다시 쓴다');
  서버.바꾸기(활성({ collectOss: 'gpt-6.3-astra' }, { sessionId: 세션B }));
  assert.equal(await 돌려(), 1, '다른 회원 세션이면 같은 모델이어도 새로 부른다');
  assert.equal(읽기(path.join(날폴더, '답_sol.json')).세션ID, 세션B);
  assert.equal(조사.답재사용({ 모델: 'gpt-6.3-astra', 추론: 'high', 모델출처: 'solio', 세션ID: 세션A }, { 모델: 'gpt-6.3-astra', 추론: 'high', 출처: '기본' }), false, '로그아웃 뒤 기본 모델이어도 옛 회원 답은 쓰지 않는다');
  assert.equal(조사.답재사용({ 모델: 'gpt-6.3-astra', 추론: 'high', 모델출처: '기본' }, { 모델: 'gpt-6.3-astra', 추론: 'high', 출처: '기본' }), true);
});
function 읽기안전(f) { try { return 읽기(f); } catch { return null; } }

test('R9 P1-4 실물 데스크톱: collectDesign에 Fable을 배정한 뒤 writer · reviewFinal을 바꿔도 세션이 그대로라 자동 Claude가 정상 실행된다', async () => {
  const { wf } = await 데스크톱회원();
  const 엔드포인트 = wf.ipcEndpoint;
  assert.equal((await wf.setAssignment({ nodeId: 'collectDesign', modelId: 'claude-fable-5-2' })).ok, true);
  const 처음 = wf.liveSnapshot().sessionId;
  await 바이너리(async () => {
    const { 보관함, 날짜 } = 디자인보관함();
    const a = 도중바꿈(디자인답, async () => { assert.equal((await wf.setAssignment({ nodeId: 'reviewFinal', modelId: 'claude-opus-5-6' })).ok, true); });
    const 부르기 = async (누가, 글내용, 시간ms, 옵션) => {
      if (누가 !== 'claude') return { 막힘: '실패', 까닭: '시험' };
      assert.equal(옵션.선택모델.자동추가, true);
      assert.equal((await wf.setAssignment({ nodeId: 'writer', modelId: 'gpt-6.3-astra' })).ok, true);
      return 조사.부르기(누가, 글내용, 시간ms, { ...옵션, 실행: a.실행 });
    };
    await 조용히(() => 디.읽기단계({ 보관함, 날짜, 시간분: 1 }, { 부르기, 엔드포인트, 설정env: {} }));
    assert.deepEqual(a.부름.map((x) => 값(x.인자들, '--model')), ['claude-fable-5-2'], '자동 Claude가 취소되지 않았다');
    const 답 = 읽기(path.join(보관함, 날짜, '답_claude.json'));
    assert.deepEqual([답.결과, 답.모델, 답.모델출처, 답.세션ID], ['받음', 'claude-fable-5-2', 'solio', 처음]);
    assert.deepEqual(디.디자인판(보관함, { 오늘: 날짜, 허용세션ID: 처음 })[0].reviewers, ['Claude']);
  });
  assert.equal(wf.liveSnapshot().sessionId, 처음);
});

test('R9 P1-7 오픈소스조사: 전부 --답 <파일>(조사관 미지정)은 sol 한 명의 파일 입력으로 보고까지 끝나고, 여러 조사관을 명시하면 거절한다', async () => {
  const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
  const 답 = path.join(방(), '답.json');
  fs.writeFileSync(답, 오픈소스답);
  const 서버 = await 시험서버(꺼짐);
  let 코드;
  await 조용히(async () => { 코드 = await 조사.main(['전부', '--답', 답, '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트, 부르기: async () => assert.fail('부르면 안 된다') }); });
  assert.equal(코드, 0);
  const j = 읽기(path.join(날폴더, '답_sol.json'));
  assert.deepEqual([j.결과, j.입력출처, Object.hasOwn(j, '모델')], ['받음', '파일', false]);
  assert.equal(fs.existsSync(path.join(날폴더, '답_carbon.json')), false);
  assert.ok(fs.existsSync(path.join(날폴더, '보고.md')));
  // 조사 sol --답도 그대로
  assert.equal(await 조용히(() => 조사.main(['조사', 'sol', '--답', 답, '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트, 부르기: async () => assert.fail('부르면 안 된다') })), 0);
  const 새 = 오픈소스보관함();
  await assert.rejects(조사.main(['전부', '--조사관', 'sol,claude', '--답', 답, '--보관함', 새.보관함, '--날짜', 새.날짜], { 엔드포인트: 서버.엔드포인트 }), /--답은 조사관 한 명과 함께 써야 합니다/);
  assert.equal(fs.existsSync(path.join(새.날폴더, '답_sol.json')), false);
});

test('R9 P2-1 공모찾기: 실행 파일이 없어 프로세스를 띄우지 못하면 요약에 모델 · 모델출처를 적지 않는다', async () => {
  const 서버 = await 시험서버(활성({ collectContests: 'claude-fable-5-2' }));
  const 없음 = async () => ({ code: 127, out: '', err: 'spawn claude ENOENT', 초: 0 });
  let 코드;
  const 줄들 = await 받아찍기(async () => { 코드 = await 공모.main(['opus', '--보관함', 방(), '--시간분', '1'], { 부르기: (누가, 글, ms, 옵션) => 공모.부르기(누가, 글, ms, { ...옵션, 실행: 없음 }), 엔드포인트: 서버.엔드포인트 }); });
  const 요약 = JSON.parse(줄들.at(-1));
  assert.deepEqual([요약.결과, 요약.막힘, 코드], ['못 부름', '설치', 3]);
  assert.equal(Object.hasOwn(요약, '모델'), false);
  assert.equal(Object.hasOwn(요약, '모델출처'), false);
  const r = await 공모.부르기('opus', '요청', 60_000, { 엔드포인트: 서버.엔드포인트, 실행: 없음 });
  assert.deepEqual([r.막힘, r.사용모델, r.모델출처], ['설치', undefined, undefined]);
  // Claude 실행 파일 찾기: macOS · Linux는 claude, Windows는 claude.exe, 없으면 PATH의 claude
  const 집 = 방();
  assert.equal(조사.클로드실행파일({}, 'linux', 집), 'claude');
  assert.equal(조사.클로드실행파일({}, 'win32', 집), 'claude');
  fs.mkdirSync(path.join(집, '.local', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(집, '.local', 'bin', 'claude'), '');
  assert.equal(조사.클로드실행파일({}, 'darwin', 집), path.join(집, '.local', 'bin', 'claude'));
  assert.equal(조사.클로드실행파일({ SYNK_CLAUDE_BIN: '/x/claude' }, 'linux', 집), '/x/claude');
});

test('R9 P2-2 엔드포인트: 빈 엔드포인트도 사전 조회와 실행 직전 조회에 똑같이 전해져 기본 엔드포인트로 새지 않는다', async () => {
  const 서버 = await 시험서버(활성({ collectDesign: 'claude-fable-5-2', collectOss: 'gpt-6.3-astra' }));
  const 설정env = { SOLIO_WORKFLOW_ENDPOINT: 서버.엔드포인트 };
  const 원래 = 수집모델.노드모델;
  const 본것 = [];
  수집모델.노드모델 = (노드, 도구, 옵션 = {}) => { 본것.push([노드, 도구, 옵션.엔드포인트]); return 원래(노드, 도구, 옵션); };
  try {
    // 디자인참고: 빈 엔드포인트라 Claude 자동 추가가 없고, 부르기에도 ''가 간다
    const { 보관함, 날짜 } = 디자인보관함();
    const 받음 = [];
    await 조용히(() => 디.읽기단계({ 보관함, 날짜, 시간분: 1 }, { 부르기: async (누가, 글, ms, 옵션) => { 받음.push({ 누가, 옵션 }); return { 막힘: '실패', 까닭: '시험' }; }, 엔드포인트: '', 설정env }));
    assert.deepEqual(받음.map((x) => x.누가).sort(), ['carbon', 'sol']);
    assert.ok(받음.every((x) => Object.hasOwn(x.옵션, '엔드포인트') && x.옵션.엔드포인트 === ''));
    // 오픈소스조사: 사전 조회 · 실행 직전 조회 모두 ''를 받아 SOL은 기본 6.3 Astra high
    await 바이너리(async () => {
      const o = 오픈소스보관함();
      const a = 받아적기(오픈소스답);
      본것.length = 0;
      await 조용히(() => 조사.main(['전부', '--보관함', o.보관함, '--날짜', o.날짜], { 부르기: (누가, 글, ms, 옵션) => 조사.부르기(누가, 글, ms, { ...옵션, 실행: a.실행 }), 엔드포인트: '', 설정env }));
      assert.deepEqual(a.부름.filter((x) => x.인자들.includes('-m')).map((x) => 값(x.인자들, '-m')), ['gpt-6.3-astra']);
      assert.ok(본것.length >= 3, JSON.stringify(본것));
      assert.ok(본것.every(([, , e]) => e === ''), JSON.stringify(본것));
    });
  } finally { 수집모델.노드모델 = 원래; }
});

/* ── GPT 6.2 SOL MAX 10차 검수(WFCLI-R10) ── */
const 솔리오답 = (세션ID, 고른답 = { hot: [], fit: [], extra: [] }) => JSON.stringify({ 결과: '받음', 고른답, 모델: 'gpt-6.3-astra', 추론: 'high', 모델출처: 'solio', 세션ID, 초: 1 });
/* 파일이 그 꼴이 될 때까지 기다린다(병렬 조사관 차례 맞추기) */
async function 기다림(f, 맞음) { for (let i = 0; i < 300 && !맞음(읽기안전(f)); i++) await new Promise((r) => setTimeout(r, 10)); }

test('R10 P0-1 오픈소스 보고 단독: A의 솔리오 답이 남은 날 B로 바꿔 보고만 돌려도 A의 답이 섞이지 않는다', async () => {
  const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
  fs.writeFileSync(path.join(날폴더, '답_sol.json'), 솔리오답(세션A));
  fs.writeFileSync(path.join(날폴더, '답_carbon.json'), JSON.stringify({ 결과: '받음', 고른답: { hot: [], fit: [], extra: [] }, 모델: 'gemini-4-carbon-high', 추론: null, 모델출처: '기본', 초: 1 }));
  const 서버 = await 시험서버(활성({ collectOss: 'gpt-6.3-astra' }));
  const 보고 = async () => { await 조용히(() => 조사.main(['보고', '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트 })); return fs.readFileSync(path.join(날폴더, '보고.md'), 'utf8'); };
  // 대조: 같은 세션이면 실린다
  assert.match(await 보고(), /GPT\(받음/);
  for (const 바꿈 of [활성({ collectOss: 'gpt-6.3-astra' }, { sessionId: 세션B }), 꺼짐]) {
    서버.바꾸기(바꿈);
    const 글 = await 보고();
    assert.doesNotMatch(글, /GPT\(/, 'A의 답은 싣지 않는다');
    assert.match(글, /카본\(받음/, '기본 출처 답은 그대로');
  }
  // 함수로 직접 불러도 같다
  const r = await 조용히(() => 조사.명령_보고({ 보관함, 날짜, 날짜폴더: 날폴더 }, { 엔드포인트: 서버.엔드포인트 }));
  assert.equal(r.조사.sol, null);
});

test('R10 P0-1 디자인참고: SYNK_DESIGN_REVIEWERS=none이면 하루줄들 · 디자인판 · main 판에 남은 답_sol.json이 섞이지 않고, 솔리오 답은 지금 세션 것만 싣는다', async () => {
  const { 보관함, 날짜 } = 디자인보관함();
  const 고른답 = { a1: { when: '옛 회차', take: '옛 답', skip: '' } };
  fs.writeFileSync(path.join(보관함, 날짜, '답_sol.json'), JSON.stringify({ 결과: '받음', 고른답, 모델: 'gpt-6.3-astra', 추론: 'high', 모델출처: '기본', 초: 1 }));
  assert.deepEqual(디.하루줄들(보관함, 날짜, {})[0].reviewers, ['SOL'], '대조: 허용조사관이 없으면 읽는다');
  assert.deepEqual(디.하루줄들(보관함, 날짜, {}, { 허용조사관: [] })[0].reviewers, []);
  assert.deepEqual(디.디자인판(보관함, { 오늘: 날짜, 허용조사관: [] })[0].reviewers, []);
  const 서버 = await 시험서버(꺼짐);
  const 판 = async (명령, 설정env) => {
    await 조용히(() => 디.main([명령, '--보관함', 보관함, '--날짜', 날짜, '--올리지않음'], { 엔드포인트: 서버.엔드포인트, 설정env, 부르기: async () => assert.fail('부르면 안 된다') }));
    return 읽기(path.join(보관함, 날짜, '판.json'))[0].reviewers;
  };
  assert.deepEqual(await 판('읽기', { SYNK_DESIGN_REVIEWERS: 'none' }), []);
  assert.deepEqual(await 판('올리기', { SYNK_DESIGN_REVIEWERS: 'none' }), []);
  // 솔리오 출처 답: A 세션 답은 B 세션에서 판에 싣지 않는다
  fs.writeFileSync(path.join(보관함, 날짜, '답_sol.json'), 솔리오답(세션A, 고른답));
  서버.바꾸기(활성({ collectDesign: 'gpt-6.3-astra' }));
  assert.deepEqual(await 판('올리기', {}), ['SOL'], '대조: 같은 세션');
  서버.바꾸기(활성({ collectDesign: 'gpt-6.3-astra' }, { sessionId: 세션B }));
  assert.deepEqual(await 판('올리기', {}), []);
  assert.deepEqual(디.하루줄들(보관함, 날짜, {}, { 허용세션ID: 세션B })[0].reviewers, []);
  assert.deepEqual(디.하루줄들(보관함, 날짜, {}, { 허용세션ID: 세션A })[0].reviewers, ['SOL']);
});

test('R10 P0-2 병렬 수집: 첫 조사관이 끝난 뒤 두 번째가 끝나기 전에 B로 바뀌면 첫 조사관의 A 답도 집계 · 반환에서 뺀다', async () => {
  await 바이너리(async () => {
    // 오픈소스조사 전부: SOL(솔리오 Astra)이 먼저 끝나 답을 쓰고, 카본(기본)이 끝나기 전에 B로 바뀐다
    const 서버 = await 시험서버(활성({ collectOss: 'gpt-6.3-astra' }));
    const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
    const a = 받아적기(오픈소스답);
    const 실행 = async (파일, 인자들, 옵션) => {
      if (!인자들.includes('-m')) { await 기다림(path.join(날폴더, '답_sol.json'), (j) => j?.결과 === '받음'); 서버.바꾸기(활성({ collectOss: 'gpt-6.3-astra' }, { sessionId: 세션B })); }
      return a.실행(파일, 인자들, 옵션);
    };
    const 줄들 = await 받아찍기(() => 조사.main(['전부', '--보관함', 보관함, '--날짜', 날짜], { 부르기: (누가, 글, ms, 옵션) => 조사.부르기(누가, 글, ms, { ...옵션, 실행 }), 엔드포인트: 서버.엔드포인트 }));
    assert.equal(읽기(path.join(날폴더, '답_sol.json')).세션ID, 세션A, 'SOL은 A 세션일 때 끝났다');
    assert.ok(줄들.includes('GPT: 건너뜀 — 실행 중 솔리오 세션이 바뀌어 결과를 저장하지 않음'), '전부가 병렬 수집 뒤 집계 앞에서 직접 뺀다');
    const 요약 = JSON.parse(줄들.at(-1));
    assert.deepEqual(Object.keys(요약.조사관), ['carbon'], '이번 회차 집계 목록에서도 빠진다');
    const 보고 = fs.readFileSync(path.join(날폴더, '보고.md'), 'utf8');
    assert.doesNotMatch(보고, /GPT\(/, '최종 집계에서 A 답을 뺀다');
    assert.match(보고, /카본\(받음/);
    // 디자인참고 읽기단계: 같은 차례
    const 디서버 = await 시험서버(활성({ collectDesign: 'gpt-6.3-astra' }));
    const { 보관함: 디보관함, 날짜: 디날짜 } = 디자인보관함();
    const d = 받아적기(디자인답);
    const 디실행 = async (파일, 인자들, 옵션) => {
      if (!인자들.includes('-m')) { await 기다림(path.join(디보관함, 디날짜, '답_sol.json'), (j) => j?.결과 === '받음'); 디서버.바꾸기(꺼짐); }
      return d.실행(파일, 인자들, 옵션);
    };
    const 답들 = await 조용히(() => 디.읽기단계({ 보관함: 디보관함, 날짜: 디날짜, 시간분: 1 }, { 부르기: (누가, 글, ms, 옵션) => 조사.부르기(누가, 글, ms, { ...옵션, 실행: 디실행 }), 엔드포인트: 디서버.엔드포인트, 설정env: {} }));
    assert.deepEqual(Object.keys(답들).sort(), ['carbon'], 'A의 SOL 답은 돌려주지 않는다');
    assert.deepEqual(디.디자인판(디보관함, { 오늘: 디날짜, 답들 })[0].reviewers, ['카본']);
  });
});

test('R10 P1-1 건너뜀: B가 저장한 오늘 답을 늦게 끝난 A 회차가 덮어쓰지 않는다', async () => {
  await 바이너리(async () => {
    // 오픈소스조사
    const 서버 = await 시험서버(활성({ collectOss: 'gpt-6.3-astra' }));
    const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
    const 답파일 = path.join(날폴더, '답_sol.json');
    const B답 = 솔리오답(세션B);
    const a = 도중바꿈(오픈소스답, async () => { fs.writeFileSync(답파일, B답); 서버.바꾸기(활성({ collectOss: 'gpt-6.3-astra' }, { sessionId: 세션B })); });
    const 줄들 = await 받아찍기(() => 조사.main(['조사', 'sol', '--보관함', 보관함, '--날짜', 날짜], { 부르기: (누가, 글, ms, 옵션) => 조사.부르기(누가, 글, ms, { ...옵션, 실행: a.실행 }), 엔드포인트: 서버.엔드포인트 }));
    assert.ok(줄들.some((l) => l.includes('건너뜀')));
    assert.equal(fs.readFileSync(답파일, 'utf8'), B답, 'B의 답 파일 그대로');
    // 디자인참고
    const 디서버 = await 시험서버(활성({ collectDesign: 'gpt-6.3-astra' }));
    const { 보관함: 디보관함, 날짜: 디날짜 } = 디자인보관함();
    const 디파일 = path.join(디보관함, 디날짜, '답_sol.json');
    const 디B답 = 솔리오답(세션B, { a1: { when: 'B', take: 'B 답', skip: '' } });
    const d = 도중바꿈(디자인답, async () => { fs.writeFileSync(디파일, 디B답); 디서버.바꾸기(활성({ collectDesign: 'gpt-6.3-astra' }, { sessionId: 세션B })); });
    const 답들 = await 조용히(() => 디.읽기단계({ 보관함: 디보관함, 날짜: 디날짜, 시간분: 1 }, { 부르기: (누가, 글, ms, 옵션) => 조사.부르기(누가, 글, ms, { ...옵션, 실행: d.실행 }), 엔드포인트: 디서버.엔드포인트, 설정env: { SYNK_DESIGN_REVIEWERS: 'sol' } }));
    assert.deepEqual(답들, {});
    assert.equal(fs.readFileSync(디파일, 'utf8'), 디B답, 'B의 답 파일 그대로');
  });
});

test('R10 P1-5 세션그대로: 같은 세션에서 그 자리를 다른 회사 모델로 바꿔도 끝난 답을 버리지 않고, 세션이 바뀌면 거짓이다', async () => {
  const 서버 = await 시험서버(활성({ collectOss: 'gpt-6.3-astra' }));
  const a = 도중바꿈(오픈소스답, async () => 서버.바꾸기(활성({ collectOss: 'gemini-4-neon' })));
  const r = await 조사.부르기('sol', '요청', 60_000, { 엔드포인트: 서버.엔드포인트, 실행: a.실행 });
  assert.deepEqual([r.건너뜀, r.답글, r.사용모델, r.모델출처, r.세션ID], [undefined, 오픈소스답, 'gpt-6.3-astra', 'solio', 세션A]);
  assert.equal(await 수집모델.세션그대로(세션A, { 엔드포인트: 서버.엔드포인트 }), true);
  assert.equal(await 수집모델.세션그대로(세션B, { 엔드포인트: 서버.엔드포인트 }), false);
  assert.equal(await 수집모델.세션그대로(null, { 엔드포인트: 서버.엔드포인트 }), false);
  서버.바꾸기(꺼짐);
  assert.equal(await 수집모델.세션그대로(세션A, { 엔드포인트: 서버.엔드포인트 }), false, '로그아웃 · 초기화');
  await 서버.닫기();
  assert.equal(await 수집모델.세션그대로(세션A, { 엔드포인트: 서버.엔드포인트 }), false, '앱 종료');
});

test('R10 P2-1 엔드포인트: SOLIO_WORKFLOW_ENDPOINT=""는 기본 앱 엔드포인트로 새지 않고 null이다', async () => {
  const 바탕 = { APPDATA: 'C:\\Users\\u\\AppData\\Roaming' };
  assert.ok(수집모델.활성엔드포인트(바탕, 'win32', 'C:\\Users\\u'), '대조: 적지 않으면 기본 파이프');
  assert.equal(수집모델.활성엔드포인트({ ...바탕, SOLIO_WORKFLOW_ENDPOINT: '' }, 'win32', 'C:\\Users\\u'), null);
  assert.equal(수집모델.활성엔드포인트({ SOLIO_WORKFLOW_ENDPOINT: '' }, 'linux', '/home/u'), null);
  assert.ok(수집모델.활성엔드포인트({ ...바탕, SOLIO_WORKFLOW_ENDPOINT: undefined }, 'win32', 'C:\\Users\\u'), 'undefined는 적지 않은 것');
  // 기본 앱이 실제로 떠 있어도 빈 값이면 접속하지 않는다
  const { wf } = await 데스크톱회원();
  assert.equal((await wf.setAssignment({ nodeId: 'collectOss', modelId: 'gpt-6-luna' })).ok, true);
  const userData = path.dirname(wf.root);
  assert.equal((await 수집모델.워크플로우읽기({ env: { SOLIO_WORKFLOW_USER_DATA: userData } })).assignments.collectOss, 'gpt-6-luna', '대조');
  assert.equal(await 수집모델.워크플로우읽기({ env: { SOLIO_WORKFLOW_USER_DATA: userData, SOLIO_WORKFLOW_ENDPOINT: '' } }), null);
  // POSIX 검증에서도 Windows 파이프 꼴은 거절
  assert.equal(수집모델.활성엔드포인트({ SOLIO_WORKFLOW_ENDPOINT: '\\\\.\\pipe\\synk-solio-wf-abc' }, 'linux'), null);
});

/* ── GPT 6.2 SOL MAX 11차 검수(WFCLI-R11) ── */
const 기본카본답 = () => JSON.stringify({ 결과: '받음', 고른답: { hot: [], fit: [], extra: [] }, 모델: 'gemini-4-carbon-high', 추론: null, 모델출처: '기본', 초: 1 });
/* 수집모델.현재세션을 감싸 부른 차례를 세고, 언제(앞 · 뒤)에 무엇을 할지 고른다 */
async function 현재세션감싸기(일, { 앞, 뒤 } = {}) {
  const 원래 = 수집모델.현재세션;
  let n = 0;
  수집모델.현재세션 = async (옵션) => { n += 1; if (앞) await 앞(n); const r = await 원래(옵션); if (뒤) await 뒤(n); return r; };
  try { await 일(); } finally { 수집모델.현재세션 = 원래; }
  return n;
}

test('R11 P0-1 디자인참고: 읽기단계가 A의 답을 돌려준 뒤 판을 짓기 직전 B로 바뀌면 메모리로 넘어온 A의 답도 판.json에 싣지 않는다', async () => {
  await 바이너리(async () => {
    const 돌려 = async (바꿈) => {
      const 서버 = await 시험서버(활성({ collectDesign: 'gpt-6.3-astra' }));
      const { 보관함, 날짜 } = 디자인보관함();
      const a = 받아적기(디자인답);
      // 첫 현재세션 조회는 읽기단계의 마지막 확인(A)이다. 그 뒤 · main이 판을 짓기 직전에 바꾼다
      const 조회 = await 현재세션감싸기(() => 조용히(() => 디.main(['읽기', '--보관함', 보관함, '--날짜', 날짜, '--올리지않음'], {
        부르기: (누가, 글, ms, 옵션) => 조사.부르기(누가, 글, ms, { ...옵션, 실행: a.실행 }), 엔드포인트: 서버.엔드포인트, 설정env: { SYNK_DESIGN_REVIEWERS: 'sol' } })),
      { 뒤: (n) => { if (n === 1) 바꿈(서버); } });
      return { 조회, 부름: a.부름.length, 답: 읽기(path.join(보관함, 날짜, '답_sol.json')), 판: 읽기(path.join(보관함, 날짜, '판.json'))[0].reviewers };
    };
    // 대조: 그대로면 A의 SOL 답이 판에 실린다
    let r = await 돌려(() => {});
    assert.deepEqual([r.조회, r.부름, r.답.세션ID, r.판], [2, 1, 세션A, ['SOL']]);
    for (const 바꿈 of [(s) => s.바꾸기(활성({ collectDesign: 'gpt-6.3-astra' }, { sessionId: 세션B })), (s) => s.바꾸기(꺼짐)]) {
      r = await 돌려(바꿈);
      assert.deepEqual([r.조회, r.부름, r.답.세션ID], [2, 1, 세션A], '읽기단계는 A일 때 끝났다');
      assert.deepEqual(r.판, [], '판을 짓기 직전 세션으로 메모리 답도 거른다');
    }
    // 함수로: 읽기단계가 돌려준 답들은 예전 꼴 그대로이고, 세션 기록은 열거되지 않는 심볼로 따라간다
    const 서버 = await 시험서버(활성({ collectDesign: 'gpt-6.3-astra' }));
    const { 보관함, 날짜 } = 디자인보관함();
    const a = 받아적기(디자인답);
    const 답들 = await 조용히(() => 디.읽기단계({ 보관함, 날짜, 시간분: 1 }, { 부르기: (누가, 글, ms, 옵션) => 조사.부르기(누가, 글, ms, { ...옵션, 실행: a.실행 }), 엔드포인트: 서버.엔드포인트, 설정env: { SYNK_DESIGN_REVIEWERS: 'sol' } }));
    assert.deepEqual(Object.keys(답들), ['sol']);
    assert.deepEqual(답들, { sol: { a1: { when: '첫 화면을 지을 때', take: '큰 글씨 머리', skip: '' } } });
    assert.deepEqual(답들[디.세션메타], { sol: { 모델출처: 'solio', 세션ID: 세션A } });
    assert.deepEqual(디.디자인판(보관함, { 오늘: 날짜, 답들, 허용세션ID: 세션A })[0].reviewers, ['SOL']);
    assert.deepEqual(디.디자인판(보관함, { 오늘: 날짜, 답들, 허용세션ID: 세션B })[0].reviewers, []);
    assert.deepEqual(디.하루줄들(보관함, 날짜, {}, { 답들, 허용세션ID: null })[0].reviewers, [], '로그아웃(null)도 거른다');
  });
});

test('R11 P0-2 오픈소스 보고: 밖확인을 기다리는 사이 A→B로 바뀌면 A의 답을 빼고 다시 집계 · 보고하고, 합침.json에 답세션을 남긴다', async () => {
  const 돌려 = async (바꿈) => {
    const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
    fs.writeFileSync(path.join(날폴더, '답_sol.json'), 솔리오답(세션A));
    fs.writeFileSync(path.join(날폴더, '답_carbon.json'), 기본카본답());
    const 서버 = await 시험서버(활성({ collectOss: 'gpt-6.3-astra' }));
    let 확인 = 0;
    const 밖확인 = async (extra) => { 확인 += 1; 바꿈(서버); return extra; };
    const 줄들 = await 받아찍기(() => 조사.main(['보고', '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트, 밖확인 }));
    return { 확인, 줄들, 보고: fs.readFileSync(path.join(날폴더, '보고.md'), 'utf8'), 합침: 읽기(path.join(날폴더, '합침.json')) };
  };
  // 대조: 그대로면 A의 GPT 답이 실리고 답세션에 출처가 남는다
  let r = await 돌려(() => {});
  assert.equal(r.확인, 1);
  assert.match(r.보고, /GPT\(받음/);
  assert.deepEqual(r.합침.답세션, [{ 누가: 'carbon', 결과: '받음', 모델출처: '기본', 세션ID: null }, { 누가: 'sol', 결과: '받음', 모델출처: 'solio', 세션ID: 세션A }]);
  for (const 바꿈 of [(s) => s.바꾸기(활성({ collectOss: 'gpt-6.3-astra' }, { sessionId: 세션B })), (s) => s.바꾸기(꺼짐)]) {
    r = await 돌려(바꿈);
    assert.equal(r.확인, 2, '만료된 답을 빼고 다시 집계했다');
    assert.doesNotMatch(r.보고, /GPT\(/, 'A의 답은 보고에 없다');
    assert.match(r.보고, /카본\(받음/);
    assert.deepEqual(r.합침.답세션, [{ 누가: 'carbon', 결과: '받음', 모델출처: '기본', 세션ID: null }]);
    assert.ok(r.줄들.includes('GPT: 건너뜀 — 실행 중 솔리오 세션이 바뀌어 결과를 저장하지 않음'));
  }
});

test('R11 P0-3 오픈소스 올리기 --알림: A가 만든 보고를 B 세션에서 그대로 보내지 않고 지금 세션 기준으로 다시 집계해 보내며, 전부도 보내기 직전에 다시 본다', async () => {
  const 준비 = async () => {
    const o = 오픈소스보관함();
    fs.writeFileSync(path.join(o.날폴더, '답_sol.json'), 솔리오답(세션A));
    fs.writeFileSync(path.join(o.날폴더, '답_carbon.json'), 기본카본답());
    const 서버 = await 시험서버(활성({ collectOss: 'gpt-6.3-astra' }));
    await 조용히(() => 조사.main(['보고', '--보관함', o.보관함, '--날짜', o.날짜], { 엔드포인트: 서버.엔드포인트 }));
    assert.deepEqual(읽기(path.join(o.날폴더, '합침.json')).답세션.map((x) => x.세션ID), [null, 세션A], 'A의 보고');
    return { ...o, 서버 };
  };
  const 받은사람 = (r) => Object.keys(r.조사).filter((k) => r.조사[k]?.결과 === '받음').sort();
  const 올려 = async ({ 보관함, 날짜, 서버 }) => {
    const 보냄 = [];
    let 코드;
    await 조용히(async () => { 코드 = await 조사.main(['올리기', '--알림', '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트, 알리기: (o, r) => { 보냄.push(r); return '보냄'; } }); });
    return { 코드, 보냄 };
  };
  // 대조: 같은 세션이면 저장한 보고를 그대로 보낸다
  let o = await 준비();
  let 보고앞 = fs.statSync(path.join(o.날폴더, '보고.md')).mtimeMs;
  let r = await 올려(o);
  assert.equal(r.코드, 0);
  assert.deepEqual(받은사람(r.보냄[0]), ['carbon', 'sol']);
  assert.equal(fs.statSync(path.join(o.날폴더, '보고.md')).mtimeMs, 보고앞, '다시 집계하지 않았다');
  for (const 바꿈 of [활성({ collectOss: 'gpt-6.3-astra' }, { sessionId: 세션B }), 꺼짐]) {
    o = await 준비();
    o.서버.바꾸기(바꿈);
    r = await 올려(o);
    assert.equal(r.코드, 0);
    assert.equal(r.보냄.length, 1);
    assert.deepEqual(받은사람(r.보냄[0]), ['carbon'], 'A의 답을 빼고 보낸다');
    assert.ok(!r.보냄[0].합침.답세션.some((x) => x.모델출처 === 'solio'));
    assert.doesNotMatch(fs.readFileSync(path.join(o.날폴더, '보고.md'), 'utf8'), /GPT\(/, '보고.md도 지금 세션 기준으로 다시 썼다');
    assert.deepEqual(읽기(path.join(o.날폴더, '합침.json')).답세션, [{ 누가: 'carbon', 결과: '받음', 모델출처: '기본', 세션ID: null }]);
  }
  // 디스크에 지금 세션의 새 솔리오 답이 생겼으면(B가 다시 조사) 옛 보고 대신 그 답으로 다시 집계한다
  o = await 준비();
  o.서버.바꾸기(활성({ collectOss: 'gpt-6.3-astra' }, { sessionId: 세션B }));
  fs.writeFileSync(path.join(o.날폴더, '답_sol.json'), 솔리오답(세션B));
  r = await 올려(o);
  assert.deepEqual(r.보냄[0].합침.답세션.find((x) => x.누가 === 'sol'), { 누가: 'sol', 결과: '받음', 모델출처: 'solio', 세션ID: 세션B });
  // 전부: 보고를 쓴 뒤 알림 바로 앞에서 B로 바뀌면 이번 회차 A 답을 빼고 다시 집계해 보낸다
  await 바이너리(async () => {
    const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
    const 서버 = await 시험서버(활성({ collectOss: 'gpt-6.3-astra' }));
    const a = 받아적기(오픈소스답);
    const 보냄 = [];
    let 바뀜 = false;
    await 현재세션감싸기(() => 조용히(() => 조사.main(['전부', '--알림', '--보관함', 보관함, '--날짜', 날짜], {
      부르기: (누가, 글, ms, 옵션) => 조사.부르기(누가, 글, ms, { ...옵션, 실행: a.실행 }), 엔드포인트: 서버.엔드포인트, 알리기: (o2, r2) => { 보냄.push(r2); return '보냄'; } })),
    { 앞: () => { if (!바뀜 && fs.existsSync(path.join(날폴더, '보고.md'))) { 바뀜 = true; 서버.바꾸기(활성({ collectOss: 'gpt-6.3-astra' }, { sessionId: 세션B })); } } });
    assert.equal(바뀜, true);
    assert.deepEqual(받은사람(보냄[0]), ['carbon']);
    assert.ok(!보냄[0].합침.답세션.some((x) => x.모델출처 === 'solio'));
    assert.doesNotMatch(fs.readFileSync(path.join(날폴더, '보고.md'), 'utf8'), /GPT\(/);
  });
});

/* ── GPT 6.2 SOL MAX 12차 검수(WFCLI-R12) ── */
const 올모듈 = require('../tools/수집/워크스페이스올리기.js');
const 쉼 = (ms) => new Promise((r) => setTimeout(r, ms));
/* 오픈소스 워크스페이스 모듈 대역. 올리기를 기다리는 사이에 할 일(도중)을 부른다 */
const 오픈소스워크스페이스 = (도중) => ({ 오픈소스판: () => ({ rows: [] }), 올리기: async () => { await 도중(); return { changed: false, decisions: [] }; }, 판단쓰기: () => {} });

test('R12 P0-1 오픈소스 전부 · 올리기: 워크스페이스 응답을 기다리는 사이 A→B로 바뀌면 알림 직전에 다시 집계해 A의 답 없이 보낸다', async () => {
  const 받은사람 = (r) => Object.keys(r.조사).filter((k) => r.조사[k]?.결과 === '받음').sort();
  // 올리기 --워크스페이스 --알림
  const 올려 = async (바꿈) => {
    const o = 오픈소스보관함();
    fs.writeFileSync(path.join(o.날폴더, '답_sol.json'), 솔리오답(세션A));
    fs.writeFileSync(path.join(o.날폴더, '답_carbon.json'), 기본카본답());
    const 서버 = await 시험서버(활성({ collectOss: 'gpt-6.3-astra' }));
    await 조용히(() => 조사.main(['보고', '--보관함', o.보관함, '--날짜', o.날짜], { 엔드포인트: 서버.엔드포인트 }));
    const 보냄 = [];
    let 올림 = 0, 코드;
    await 조용히(async () => { 코드 = await 조사.main(['올리기', '--워크스페이스', '--알림', '--보관함', o.보관함, '--날짜', o.날짜], {
      엔드포인트: 서버.엔드포인트, 워크스페이스: 오픈소스워크스페이스(async () => { 올림 += 1; 바꿈(서버); }), 알리기: (o2, r) => { 보냄.push(r); return '보냄'; } }); });
    return { 코드, 올림, 보냄, 보고: fs.readFileSync(path.join(o.날폴더, '보고.md'), 'utf8') };
  };
  let r = await 올려(() => {});
  assert.deepEqual([r.코드, r.올림, 받은사람(r.보냄[0])], [0, 1, ['carbon', 'sol']], '대조: 그대로면 저장한 보고를 보낸다');
  for (const 바꿈 of [(s) => s.바꾸기(활성({ collectOss: 'gpt-6.3-astra' }, { sessionId: 세션B })), (s) => s.바꾸기(꺼짐)]) {
    r = await 올려(바꿈);
    assert.deepEqual([r.코드, r.올림, r.보냄.length], [0, 1, 1]);
    assert.deepEqual(받은사람(r.보냄[0]), ['carbon'], 'A의 답 없이 보낸다');
    assert.ok(!r.보냄[0].합침.답세션.some((x) => x.모델출처 === 'solio'));
    assert.doesNotMatch(r.보고, /GPT\(/, '보고.md도 지금 세션 기준으로 다시 썼다');
  }
  // 전부 --워크스페이스 --알림
  await 바이너리(async () => {
    for (const [대조, 바꿈] of [[true, () => {}], [false, (s) => s.바꾸기(활성({ collectOss: 'gpt-6.3-astra' }, { sessionId: 세션B }))]]) {
      const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
      const 서버 = await 시험서버(활성({ collectOss: 'gpt-6.3-astra' }));
      const a = 받아적기(오픈소스답);
      const 보냄 = [];
      let 올림 = 0;
      await 조용히(() => 조사.main(['전부', '--워크스페이스', '--알림', '--보관함', 보관함, '--날짜', 날짜], {
        부르기: (누가, 글, ms, 옵션) => 조사.부르기(누가, 글, ms, { ...옵션, 실행: a.실행 }), 엔드포인트: 서버.엔드포인트,
        워크스페이스: 오픈소스워크스페이스(async () => { 올림 += 1; 바꿈(서버); }), 알리기: (o2, r2) => { 보냄.push(r2); return '보냄'; } }));
      assert.equal(올림, 1);
      assert.equal(보냄.length, 1);
      assert.deepEqual(받은사람(보냄[0]), 대조 ? ['carbon', 'sol'] : ['carbon']);
      if (!대조) assert.doesNotMatch(fs.readFileSync(path.join(날폴더, '보고.md'), 'utf8'), /GPT\(/);
    }
  });
});

test('R12 P0-2 디자인참고: 디자인판을 지은 뒤 판.json 쓰기 · 올리기 직전에 로그아웃되면 A의 솔리오 답을 빼고 판을 다시 지어 저장 · 업로드한다', async () => {
  const 앞 = { 디자인올리기: 올모듈.디자인올리기, 판단쓰기: 올모듈.판단쓰기 };
  const 올린 = [];
  // 디자인 참고는 선조회 → 거르기 → 올리기 한 길(디자인올리기)로 올린다. 짓기는 판을 지을 때마다 세션을 다시 보느라 Promise다(GPT 6.2 SOL MAX GI4)
  올모듈.디자인올리기 = async (짓기) => { const rows = await 짓기(new Set()); 올린.push({ 칸: 'design', rows }); return { stored: true, changed: true, decisions: [], rows }; };
  올모듈.판단쓰기 = () => {};
  try {
    const 돌려 = async (바꿈) => {
      const { 보관함, 날짜 } = 디자인보관함();
      fs.writeFileSync(path.join(보관함, 날짜, '답_sol.json'), 솔리오답(세션A, { a1: { when: 'A', take: 'A 답', skip: '' } }));
      const 서버 = await 시험서버(활성({ collectDesign: 'gpt-6.3-astra' }));
      올린.length = 0;
      // 첫 현재세션 조회(A)로 판을 지은 직후 · 판.json을 쓰기 전에 바꾼다
      await 현재세션감싸기(() => 조용히(() => 디.main(['올리기', '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트, 설정env: {} })),
        { 뒤: (n) => { if (n === 1) 바꿈(서버); } });
      return { 판: 읽기(path.join(보관함, 날짜, '판.json'))[0].reviewers, 올린: 올린.map((x) => x.rows[0].reviewers) };
    };
    assert.deepEqual(await 돌려(() => {}), { 판: ['SOL'], 올린: [['SOL']] }, '대조: 그대로면 A의 답이 실린다');
    for (const 바꿈 of [(s) => s.바꾸기(꺼짐), (s) => s.바꾸기(활성({ collectDesign: 'gpt-6.3-astra' }, { sessionId: 세션B }))]) {
      assert.deepEqual(await 돌려(바꿈), { 판: [], 올린: [[]] }, '다시 지은 판을 저장하고 올린다');
    }
    // 계속 바뀌면 두 번 다시 지은 뒤 솔리오 답을 모두 뺀다
    const 원래 = 수집모델.워크플로우읽기;
    let 읽음 = 0;
    수집모델.워크플로우읽기 = async () => { 읽음 += 1; return { v: 1, active: true, sessionId: crypto.randomUUID() }; };
    try {
      const { 보관함, 날짜 } = 디자인보관함();
      fs.writeFileSync(path.join(보관함, 날짜, '답_sol.json'), 솔리오답(세션A, { a1: { when: 'A', take: 'A 답', skip: '' } }));
      const 서버 = await 시험서버(활성({ collectDesign: 'gpt-6.3-astra' }));
      await 조용히(() => 디.main(['올리기', '--보관함', 보관함, '--날짜', 날짜, '--올리지않음'], { 엔드포인트: 서버.엔드포인트, 설정env: {} }));
      assert.equal(읽음, 3, '처음 확인과 두 번의 다시 확인');
      assert.deepEqual(읽기(path.join(보관함, 날짜, '판.json'))[0].reviewers, []);
    } finally { 수집모델.워크플로우읽기 = 원래; }
  } finally { Object.assign(올모듈, 앞); }
});

test('R12 P0-3 오픈소스: A의 솔리오 호출이 못 부름으로 끝난 날 B로 바꿔 올리기를 돌리면 A의 실패 사유가 담긴 보고를 다시 쓰지 않고 다시 집계한다', async () => {
  await 바이너리(async () => {
    const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
    const 서버 = await 시험서버(활성({ collectOss: 'gpt-6.3-astra' }));
    const 실패실행 = async () => ({ code: 1, out: '', err: 'A 회원 SOL 실패 까닭', 초: 1 });
    await 조용히(() => 조사.main(['조사', 'sol', '--보관함', 보관함, '--날짜', 날짜], { 부르기: (누가, 글, ms, 옵션) => 조사.부르기(누가, 글, ms, { ...옵션, 실행: 실패실행 }), 엔드포인트: 서버.엔드포인트 }));
    const 기록 = 읽기(path.join(날폴더, '답_sol.json'));
    assert.deepEqual([기록.결과, 기록.모델출처, 기록.세션ID], ['못 부름', 'solio', 세션A], '실패 기록에도 출처와 세션을 남긴다');
    fs.writeFileSync(path.join(날폴더, '답_carbon.json'), 기본카본답());
    await 조용히(() => 조사.main(['보고', '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트 }));
    assert.match(fs.readFileSync(path.join(날폴더, '보고.md'), 'utf8'), /A 회원 SOL 실패 까닭/, '대조: A 세션의 보고에는 실린다');
    assert.deepEqual(읽기(path.join(날폴더, '합침.json')).답세션.find((x) => x.누가 === 'sol'), { 누가: 'sol', 결과: '못 부름', 모델출처: 'solio', 세션ID: 세션A });
    서버.바꾸기(활성({ collectOss: 'gpt-6.3-astra' }, { sessionId: 세션B }));
    const 보냄 = [];
    await 조용히(() => 조사.main(['올리기', '--알림', '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트, 알리기: (o, r) => { 보냄.push(r); return '보냄'; } }));
    assert.equal(보냄.length, 1);
    assert.equal(보냄[0].조사.sol ?? null, null);
    assert.ok(!보냄[0].합침.답세션.some((x) => x.누가 === 'sol'));
    assert.doesNotMatch(fs.readFileSync(path.join(날폴더, '보고.md'), 'utf8'), /A 회원 SOL 실패 까닭|GPT\(/, '만료된 실패 사유는 보고에서 빠진다');
    // 보고 단독도 같다
    await 조용히(() => 조사.main(['보고', '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트 }));
    assert.doesNotMatch(fs.readFileSync(path.join(날폴더, '보고.md'), 'utf8'), /A 회원 SOL 실패 까닭/);
    // 부르기가 사용모델 없이 출처만 돌려줘도 남긴다
    const r = await 조용히(() => 조사.명령_조사({ 보관함, 날짜, 시간분: 1, 다시: true }, 'sol', { 엔드포인트: 서버.엔드포인트,
      부르기: async () => ({ 막힘: '한도', 까닭: '한도', 초: 1, 모델출처: 'solio', 세션ID: 세션B }) }));
    assert.deepEqual([r.결과, r.모델출처, r.세션ID], ['못 부름', 'solio', 세션B]);
  });
});

test('겹친 조사에서 시계가 같은 밀리초를 가리켜도 나중에 시작한 답을 보존한다', async t => {
  const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
  const 고정 = Date.now(), 경과 = performance.now();
  t.mock.method(Date, 'now', () => 고정);
  t.mock.method(performance, 'now', () => 경과);
  const 대기 = Promise.withResolvers();
  const 실행 = (모델, 지연) => 조사.명령_조사({ 보관함, 날짜, 시간분: 1 }, 'sol', {
    선택모델: { 모델 }, 부르기: async () => {
      if (지연) await 대기.promise;
      return { 답글: 오픈소스답, 초: 1, 사용모델: 모델, 사용추론: 'high' };
    },
  });
  const 첫 = 실행('gpt-6-luna', true);
  const 둘 = await 실행('gpt-6.3-astra', false).finally(() => 대기.resolve());
  const 옛답 = await 첫;
  const 파일 = 읽기(path.join(날폴더, '답_sol.json'));
  assert.equal(옛답.모델, 'gpt-6-luna');
  assert.equal(파일.모델, 'gpt-6.3-astra');
  assert.equal(파일.시작시각, 둘.시작시각);
  assert.ok(둘.시작시각 > 옛답.시작시각);
});

test('겹친 디자인 조사에서 첫 회차의 모델 배정이 나중에 끝나도 새 답을 덮어쓰지 않는다', async t => {
  const 서버 = await 시험서버(활성({ collectDesign: 'gpt-6.3-astra' }));
  const { 보관함, 날짜 } = 디자인보관함();
  const 파일 = path.join(보관함, 날짜, '답_sol.json');
  const 원래 = 수집모델.노드모델;
  const 대기 = Promise.withResolvers();
  let 배정 = 0;
  t.mock.method(수집모델, '노드모델', async (...args) => {
    if (++배정 !== 1) return 원래(...args);
    await 대기.promise;
    return { ...await 원래(...args), 모델: 'gpt-6-luna' };
  });
  const 실행 = (모델, 답글) => 디.읽기단계({ 보관함, 날짜, 시간분: 1 }, {
    엔드포인트: 서버.엔드포인트, 설정env: { SYNK_DESIGN_REVIEWERS: 'sol' },
    부르기: async () => ({ 답글, 초: 1, 사용모델: 모델, 사용추론: 'high', 모델출처: 'solio', 세션ID: 세션A }),
  });
  const 첫 = 실행('gpt-6-luna', JSON.stringify({ sites: [{ id: 'a1', when: '옛 회차', take: '옛 모델 답', skip: '' }] }));
  await 실행('gpt-6.3-astra', 디자인답).finally(() => 대기.resolve());
  const 옛답 = await 첫;
  assert.equal(옛답.sol.a1.take, '옛 모델 답');
  assert.equal(읽기(파일).모델, 'gpt-6.3-astra');
  assert.equal(읽기(파일).고른답.a1.take, '큰 글씨 머리');
});

test('R12 P1-4 겹친 회차: 같은 로그인에서 먼저 시작한 회차가 늦게 끝나도 나중에 시작한 회차의 새 모델 답_sol.json을 덮어쓰지 않는다', async () => {
  const 솔리오결과 = (모델, 답글) => ({ 답글, 초: 1, 사용모델: 모델, 사용추론: 'high', 모델출처: 'solio', 세션ID: 세션A });
  // 오픈소스조사
  {
    const 서버 = await 시험서버(활성({ collectOss: 'gpt-6.3-astra' }));
    const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
    const o = { 보관함, 날짜, 시간분: 1 };
    const 문 = (() => { let 열기; const p = new Promise((r) => { 열기 = r; }); return { p, 열기 }; })();
    const 첫 = 조용히(() => 조사.명령_조사(o, 'sol', { 엔드포인트: 서버.엔드포인트, 선택모델: { 모델: 'gpt-6-luna' }, 부르기: async () => { await 문.p; return 솔리오결과('gpt-6-luna', 오픈소스답); } }));
    await 쉼(5);
    const 둘 = await 조용히(() => 조사.명령_조사(o, 'sol', { 엔드포인트: 서버.엔드포인트, 선택모델: { 모델: 'gpt-6.3-astra' }, 부르기: async () => 솔리오결과('gpt-6.3-astra', 오픈소스답) }));
    assert.equal(읽기(path.join(날폴더, '답_sol.json')).모델, 'gpt-6.3-astra');
    문.열기();
    const 첫결과 = await 첫;
    assert.equal(첫결과.모델, 'gpt-6-luna', '옛 회차의 결과는 메모리로만 돌려준다');
    const 파일 = 읽기(path.join(날폴더, '답_sol.json'));
    assert.equal(파일.모델, 'gpt-6.3-astra', '새 모델 답 파일 그대로');
    assert.equal(파일.시작시각, 둘.시작시각);
    assert.ok(Number.isFinite(파일.시작시각) && 파일.시작시각 > 첫결과.시작시각);
  }
  // 디자인참고
  {
    const 서버 = await 시험서버(활성({ collectDesign: 'gpt-6.3-astra' }));
    const { 보관함, 날짜 } = 디자인보관함();
    const 파일 = path.join(보관함, 날짜, '답_sol.json');
    const 문 = (() => { let 열기; const p = new Promise((r) => { 열기 = r; }); return { p, 열기 }; })();
    const 옛답 = JSON.stringify({ sites: [{ id: 'a1', when: '옛 회차', take: '옛 모델 답', skip: '' }] });
    const 찾기 = { 엔드포인트: 서버.엔드포인트, 설정env: { SYNK_DESIGN_REVIEWERS: 'sol' } };
    const 첫 = 조용히(() => 디.읽기단계({ 보관함, 날짜, 시간분: 1 }, { ...찾기, 부르기: async () => { await 문.p; return 솔리오결과('gpt-6-luna', 옛답); } }));
    await 쉼(5);
    await 조용히(() => 디.읽기단계({ 보관함, 날짜, 시간분: 1 }, { ...찾기, 부르기: async () => 솔리오결과('gpt-6.3-astra', 디자인답) }));
    assert.equal(읽기(파일).모델, 'gpt-6.3-astra');
    문.열기();
    const 첫답들 = await 첫;
    assert.equal(첫답들.sol.a1.take, '옛 모델 답', '옛 회차의 답은 그 회차 메모리로만 남는다');
    assert.equal(읽기(파일).모델, 'gpt-6.3-astra', '새 모델 답 파일 그대로');
    assert.equal(읽기(파일).고른답.a1.take, '큰 글씨 머리');
  }
});

test('R12 P0-4 CLI 소켓 검증: 뿌리부터 소켓 부모까지 모든 조상이 서버와 같은 소유 · 쓰기 기준을 지나야 한다', async () => {
  const 나 = 1000;
  const 폴더 = (uid, mode) => ({ uid, mode, isSymbolicLink: () => false, isDirectory: () => true, isSocket: () => false });
  const 소켓 = (uid = 나, mode = 0o140600) => ({ uid, mode, isSymbolicLink: () => false, isDirectory: () => false, isSocket: () => true });
  const 링크 = () => ({ uid: 나, mode: 0o777, isSymbolicLink: () => true, isDirectory: () => false, isSocket: () => false });
  const 나무 = (바꿈 = {}) => ({ '/': 폴더(0, 0o40755), '/tmp': 폴더(0, 0o41777), '/tmp/open': 폴더(나, 0o40755), '/tmp/open/s': 폴더(나, 0o40700), '/tmp/open/s/w.sock': 소켓(), ...바꿈 });
  const 믿음 = (t) => 수집모델.소켓믿음('/tmp/open/s/w.sock', { uid: 나, lstat: (p) => { if (!t[p]) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); return t[p]; } });
  assert.equal(믿음(나무()), true, '대조: 모두 믿을 만하다');
  assert.equal(믿음(나무({ '/tmp/open': 폴더(나, 0o40777) })), false, '그룹 · 기타 쓰기가 열린 non-sticky 조상');
  assert.equal(믿음(나무({ '/tmp/open': 폴더(나, 0o40775) })), false, '그룹 쓰기만 열려도 거절');
  assert.equal(믿음(나무({ '/tmp/open': 폴더(나, 0o41777) })), true, 'sticky면 받아들인다');
  assert.equal(믿음(나무({ '/tmp/open': 폴더(4242, 0o40755) })), false, '남이 주인인 조상');
  assert.equal(믿음(나무({ '/tmp': 폴더(0, 0o40777) })), false, 'root 것이라도 non-sticky로 열려 있으면 거절');
  assert.equal(믿음(나무({ '/': 폴더(0, 0o40777) })), false, '뿌리도 본다');
  assert.equal(믿음(나무({ '/tmp/open': 링크() })), false, '링크 조상');
  assert.equal(믿음(나무({ '/tmp/open/s': 폴더(나, 0o40750) })), false, '부모 폴더는 남에게 닫혀 있어야 한다');
  assert.equal(믿음(나무({ '/tmp/open/s': 폴더(0, 0o40700) })), false, '부모 폴더는 내 것이어야 한다');
  assert.equal(믿음(나무({ '/tmp/open/s/w.sock': 소켓(나, 0o140660) })), false, '소켓이 남에게 열려 있다');
  assert.equal(믿음(나무({ '/tmp/open/s/w.sock': 소켓(4242) })), false, '남의 소켓');
  assert.equal(믿음(나무({ '/tmp/open/s/w.sock': 폴더(나, 0o40700) })), false, '소켓이 아니다');
  for (const [k, 값] of Object.entries({ '/': 폴더(0, 0o40755), '/tmp': 폴더(0, 0o41777) })) assert.equal(수집모델.믿는조상(값, 나), true, k);
});

test('R12 P0-4 CLI 실물: 그룹 · 기타 쓰기가 열린 non-sticky 조상 아래의 소켓은 읽지 않는다', { skip: 윈도 && '유닉스 폴더 권한은 POSIX 계약이다' }, async () => {
  const 열린 = 방();
  const 아래 = path.join(열린, 's');
  fs.mkdirSync(아래, { mode: 0o700 });
  const 끝점 = path.join(아래, 'w.sock');
  const 서버 = net.createServer((s) => s.end(활성({ collectOss: 'gpt-6.3-astra' })));
  await new Promise((res, rej) => { 서버.once('error', rej); 서버.listen(끝점, res); });
  서버.unref(); 서버들.push(서버);
  fs.chmodSync(끝점, 0o600);
  fs.chmodSync(열린, 0o700);
  assert.equal((await 수집모델.워크플로우읽기({ 엔드포인트: 끝점 }))?.sessionId, 세션A, '대조');
  fs.chmodSync(열린, 0o777);
  assert.equal(await 수집모델.워크플로우읽기({ 엔드포인트: 끝점 }), null);
  fs.chmodSync(열린, 0o1777);
  assert.equal((await 수집모델.워크플로우읽기({ 엔드포인트: 끝점 }))?.sessionId, 세션A, 'sticky면 읽는다');
  fs.chmodSync(열린, 0o700);
});

/* ── GPT 6.2 13차 검수(WFCLI-R13) ── */
test('R13 P0-1 수집모델: 적은 userData는 기본 앱 꼴로 끝나도 해시 소켓이고, 자동 탐색만 고정 이름이다', () => {
  const 기본꼴 = '/home/u/.config/SYNK Desktop/im.synk.platform.preview';
  assert.match(수집모델.엔드포인트이름(기본꼴, 'linux'), /\/[0-9a-f]{16}\.sock$/);
  assert.match(수집모델.엔드포인트이름('/srv/profileA/SYNK Desktop/im.synk.platform.preview', 'linux'), /\/[0-9a-f]{16}\.sock$/);
  assert.match(수집모델.엔드포인트이름(기본꼴, 'linux', { 기본탐색: true }), /\/im\.synk\.platform\.preview\.sock$/);
  assert.equal(수집모델.엔드포인트이름('/srv/profileA/SYNK Desktop/im.synk.platform.preview', 'linux'),
    데스크톱.workflowIpcEndpoint('/srv/profileA/SYNK Desktop/im.synk.platform.preview', { platform: 'linux', env: {}, homedir: '/home/u' }), '데스크톱과 같은 해시');
});

test('R13 P1-5 오픈소스 보고 --알림(워크스페이스 없음): 보고를 쓴 뒤 디스크에 지금 세션 답이 생기면 알림 직전에 다시 집계해 보낸다', async () => {
  const 받은사람 = (r) => Object.keys(r.조사).filter((k) => r.조사[k]?.결과 === '받음').sort();
  for (const 명령 of ['보고', '올리기']) {
    const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
    fs.writeFileSync(path.join(날폴더, '답_carbon.json'), 기본카본답());
    const 서버 = await 시험서버(활성({ collectOss: 'gpt-6.3-astra' }));
    if (명령 === '올리기') await 조용히(() => 조사.main(['보고', '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트 }));
    const 보냄 = [];
    let 넣음 = false;
    // 보고: 보고를 쓴 뒤의 첫 세션 확인 앞, 올리기: 첫 맞추기를 지난 뒤(두 번째 세션 확인 앞)에 지금 세션 답이 새로 생긴다
    await 현재세션감싸기(() => 조용히(() => 조사.main([명령, '--알림', '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트, 알리기: (o, r) => { 보냄.push(r); return '보냄'; } })),
      { 앞: (n) => { if (!넣음 && (명령 === '보고' ? fs.existsSync(path.join(날폴더, '보고.md')) : n === 2)) { 넣음 = true; fs.writeFileSync(path.join(날폴더, '답_sol.json'), 솔리오답(세션A)); } } });
    assert.equal(넣음, true, 명령);
    assert.equal(보냄.length, 1, 명령);
    assert.deepEqual(받은사람(보냄[0]), ['carbon', 'sol'], `${명령}: 새 답까지 다시 집계해 보낸다`);
  }
});

test('R13 P1-6 오픈소스: 합침.json에 지정조사관을 남기고, 올리기의 다시 집계가 그 목록을 지켜 다른 조사관을 더하지 않는다', async () => {
  const { 보관함, 날짜, 날폴더 } = 오픈소스보관함();
  fs.writeFileSync(path.join(날폴더, '답_sol.json'), 솔리오답(세션A));
  const 서버 = await 시험서버(활성({ collectOss: 'gpt-6.3-astra' }));
  await 조용히(() => 조사.명령_보고({ 보관함, 날짜 }, { 조사관목록: ['sol'], 엔드포인트: 서버.엔드포인트, 밖확인: async (x) => x }));
  assert.deepEqual(읽기(path.join(날폴더, '합침.json')).지정조사관, ['sol']);
  // B로 바뀐 뒤 sol과 claude의 B 세션 답이 디스크에 생겼다
  서버.바꾸기(활성({ collectOss: 'gpt-6.3-astra' }, { sessionId: 세션B }));
  fs.writeFileSync(path.join(날폴더, '답_sol.json'), 솔리오답(세션B));
  fs.writeFileSync(path.join(날폴더, '답_claude.json'), 솔리오답(세션B));
  const 보냄 = [];
  await 조용히(() => 조사.main(['올리기', '--알림', '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트, 알리기: (o, r) => { 보냄.push(r); return '보냄'; } }));
  assert.equal(보냄.length, 1);
  assert.deepEqual(Object.keys(보냄[0].조사), ['sol'], 'claude가 끼지 않는다');
  assert.equal(보냄[0].조사.sol.세션ID, 세션B);
  assert.deepEqual(읽기(path.join(날폴더, '합침.json')).지정조사관, ['sol']);
});

test('GPT 6.2 SOL MAX GI1 · GI2 · GI3 디자인참고: 409 재시도로 판을 다시 지을 때 세션을 다시 보고, stored:true일 때만 판.json을 내용까지 맞춘다', async () => {
  const 앞 = { 디자인올리기: 올모듈.디자인올리기, 판단쓰기: 올모듈.판단쓰기 };
  올모듈.판단쓰기 = () => {};
  try {
    // GI1: 선조회 뒤 첫 판은 A, 409를 받고 다시 짓기 직전 B(또는 로그아웃)로 바뀌면 두 번째 판에서 A의 답이 빠진다
    for (const 바꿈 of [null, (s) => s.바꾸기(꺼짐), (s) => s.바꾸기(활성({ collectDesign: 'gpt-6.3-astra' }, { sessionId: 세션B }))]) {
      const { 보관함, 날짜 } = 디자인보관함();
      fs.writeFileSync(path.join(보관함, 날짜, '답_sol.json'), 솔리오답(세션A, { a1: { when: 'A', take: 'A 답', skip: '' } }));
      const 서버 = await 시험서버(활성({ collectDesign: 'gpt-6.3-astra' }));
      const 지은 = [];
      올모듈.디자인올리기 = async (짓기) => {
        지은.push((await 짓기(new Set()))[0].reviewers);
        if (바꿈) 바꿈(서버); // 409 충돌 뒤 다시 짓기 전에 세션이 바뀐다
        const rows = await 짓기(new Set());
        지은.push(rows[0].reviewers);
        return { stored: true, changed: true, decisions: [], rows };
      };
      await 조용히(() => 디.main(['올리기', '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트, 설정env: {} }));
      assert.deepEqual(지은, 바꿈 ? [['SOL'], []] : [['SOL'], ['SOL']], '다시 지은 판은 지금 세션 기준이다');
      assert.deepEqual(읽기(path.join(보관함, 날짜, '판.json'))[0].reviewers, 바꿈 ? [] : ['SOL'], '판.json도 올린 판이다');
    }
    // GI2: stored:false면(더 새 회차 B가 이미 저장) 늦게 끝난 A는 B의 판.json을 덮지 않는다
    {
      const { 보관함, 날짜 } = 디자인보관함();
      const 서버 = await 시험서버(꺼짐);
      const B판 = JSON.stringify([{ id: 'b-run', title: 'B 회차' }]);
      fs.writeFileSync(path.join(보관함, 날짜, '판.json'), B판);
      올모듈.디자인올리기 = async (짓기) => ({ stored: false, changed: false, decisions: [], rows: await 짓기(new Set()) });
      await 조용히(() => 디.main(['올리기', '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트, 설정env: {} }));
      assert.equal(fs.readFileSync(path.join(보관함, 날짜, '판.json'), 'utf8'), B판);
    }
    // GI3: 줄 id가 같아도 내용(take.how)이 다르면 판.json은 서버가 받은 판으로 바뀐다
    {
      const { 보관함, 날짜 } = 디자인보관함();
      const 서버 = await 시험서버(꺼짐);
      올모듈.디자인올리기 = async (짓기) => {
        const rows = (await 짓기(new Set())).map((r) => ({ ...r, take: { ...r.take, how: '다시 거른 판의 가져올 것' } }));
        return { stored: true, changed: true, decisions: [], rows };
      };
      await 조용히(() => 디.main(['올리기', '--보관함', 보관함, '--날짜', 날짜], { 엔드포인트: 서버.엔드포인트, 설정env: {} }));
      const 판 = 읽기(path.join(보관함, 날짜, '판.json'));
      assert.deepEqual([판.length, 판[0].id, 판[0].take.how], [1, 'a1', '다시 거른 판의 가져올 것']);
    }
  } finally { Object.assign(올모듈, 앞); }
});
