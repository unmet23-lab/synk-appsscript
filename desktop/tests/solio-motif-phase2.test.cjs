'use strict';
// SYNK 모티프 2단계 종합 시험: 로컬 AES-256-GCM 암호화 · 2단계 키링 · 토큰 래핑 DEK · 실프로세스 암호화 MCP ·
// 실제 회사 서버 모듈(solio-motif-sync.mjs) HTTP 다기기 동기화 · E2E · 동봉 Node 런타임 검증.
// 모두 임시 폴더와 지어낸 계정 · 가짜 OS 보호기만 쓴다(실제 홈 디렉터리 · OS 금고 · 외부 네트워크 미접촉).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');

// CA8: 동봉 Node 검사가 그룹 쓰기 비트(0o020)도 거부하므로, umask 002 환경에서도 시험이 만든 폴더 · 파일이 그룹 쓰기 없이 생기게 한다
if (process.platform !== 'win32') process.umask(0o022);

const { createDesktopSolioMotif, subjectHashOf } = require('../src/solio-motif-desktop.cjs');
const binder = require('../src/solio-motif-binder.cjs');
const motifCrypto = require('../src/solio-motif-crypto.cjs');
const { createDiskStoreAdapter } = require('../src/solio-motif-mcp-server.cjs');
const { sha256File, verifyBundledNodeBinary } = require('../src/motif-node-pins.cjs');
const { stageBundledNodeRuntime, resolveMotifNodeBundle } = require('../tools/motif-node-runtime.cjs');

const ALICE = '11111111-1111-4111-8111-111111111111';

async function makeTempEnv(prefix = 'synk-motif-p2-') {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), prefix));
  const userData = path.join(root, 'userData');
  const homeDir = path.join(root, 'home');
  const appDataDir = path.join(root, 'appData');
  for (const d of [userData, homeDir, appDataDir]) await fsp.mkdir(d, { recursive: true });
  return { root, userData, homeDir, appDataDir, cleanup: () => fsp.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) };
}

// 가짜 OS 보호기(safeStorage 대역): 시험 안에서만 쓰는 무작위 키로 봉인한다
function fakeProtector() {
  const key = crypto.randomBytes(32);
  return {
    isEncryptionAvailable: () => true,
    encryptString(text) {
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', key, iv);
      const ct = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
      return Buffer.concat([Buffer.from('FKP1'), iv, c.getAuthTag(), ct]);
    },
    decryptString(buf) {
      const b = Buffer.from(buf);
      const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(4, 16));
      d.setAuthTag(b.subarray(16, 32));
      return Buffer.concat([d.update(b.subarray(32)), d.final()]).toString('utf8');
    },
  };
}

function hostOpts(env) {
  return { homeDir: env.homeDir, appDataDir: env.appDataDir, platform: process.platform };
}

function makeMotif(env, extra = {}) {
  const auth = extra.auth || { signedIn: true, sessionGeneration: 1, account: { synk_user_id: extra.userId || 'user-p2', is_adult_verified: true } };
  return createDesktopSolioMotif({
    userData: env.userData,
    homeDir: env.homeDir,
    appDataDir: env.appDataDir,
    platform: process.platform,
    getAuthState: () => auth,
    wipeGraceMs: 60_000,
    ...extra,
  });
}

function walkFiles(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(p));
    else if (ent.isFile()) out.push(p);
  }
  return out;
}

function assertNoBytes(dir, needles, label) {
  for (const file of walkFiles(dir)) {
    const buf = fs.readFileSync(file);
    for (const needle of needles) {
      assert.equal(buf.includes(needle), false, `${label}: ${path.basename(file)} must not contain the secret bytes`);
    }
  }
}

function spawnMcpClient(entry) {
  const child = spawn(entry.command, entry.args, { env: { ...process.env, ...entry.env }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let buf = Buffer.alloc(0);
  let stderr = '';
  const pending = new Map();
  child.stderr.on('data', c => { stderr += c.toString('utf8'); });
  child.stdout.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.subarray(0, nl).toString('utf8').trim();
      buf = buf.subarray(nl + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      const p = pending.get(msg.id);
      if (p) { pending.delete(msg.id); p(msg); }
    }
  });
  let nextId = 1;
  return {
    request(method, params) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => { pending.delete(id); reject(new Error(`MCP timeout ${method} ${stderr}`)); }, 10_000);
        pending.set(id, msg => { clearTimeout(t); resolve(msg); });
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      });
    },
    async close() {
      child.stdin.end();
      await new Promise(r => { const t = setTimeout(() => { try { child.kill(); } catch {} r(); }, 1500); child.once('exit', () => { clearTimeout(t); r(); }); });
    },
  };
}

async function callTool(entry, name, args) {
  const c = spawnMcpClient(entry);
  try {
    const r = await c.request('tools/call', { name, arguments: args });
    return r.result;
  } finally {
    await c.close();
  }
}

function cDir(motif, userId, comp = 'personal') {
  return path.join(motif.storeDir, subjectHashOf(userId), comp);
}

test('GA12 · CA8: 1차 평문은 첫 조회에 SYNK-MOTIF-ENC-1로 승격되고, 레거시 토큰은 재연결로 바뀌며, 저장소에 기억 평문 · 원시 DEK가 0바이트다', async () => {
  const env = await makeTempEnv();
  const userId = 'user-upgrade';
  try {
    const MARK = '결론 세 줄 평문표식';
    const basic = makeMotif(env, { userId });
    await basic.selectCategory({ categoryId: 'work_chief' });
    await basic.declareCore({ slotKey: 'answer_length', value: MARK });
    const bound = await basic.bindMcp({ hostId: 'claude_cli' });
    assert.equal(bound.ok, true);
    assert.equal(bound.encryption.status, 'basic', '보호기가 없으면 로컬 기본 보호로 정직 표시');
    const dir = cDir(basic, userId);
    assert.match(fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8'), new RegExp(MARK), '1차 평문 원장 확인');
    basic.dispose();

    const prot = fakeProtector();
    const enc = makeMotif(env, { userId, keyProtector: prot });
    const snap = await enc.snapshot();
    assert.equal(snap.ok, true);
    assert.equal(snap.universal_core.answer_length.value, MARK, '승격 뒤에도 그대로 읽힌다');
    assert.equal(snap.encryption.status, 'os_solo');
    assert.deepEqual(snap.encryption.local_delegated_hosts, []);
    assert.equal(snap.hosts.find(h => h.id === 'claude_cli').status, 'reconnect_required', '레거시 토큰은 재연결 필요로 정직 표시');

    for (const name of ['ledger.jsonl', 'state.json', 'packets.json']) {
      assert.ok(motifCrypto.isEncryptedContent(fs.readFileSync(path.join(dir, name), 'utf8')), `${name} 암호화 승격`);
    }
    const tokens = JSON.parse(fs.readFileSync(path.join(enc.storeDir, 'tokens.json'), 'utf8')).tokens;
    const legacy = tokens.find(t => t.host_id === 'claude_cli');
    assert.ok(legacy.revoked_at);
    assert.equal(legacy.revoke_reason, 'ENCRYPTION_UPGRADE_REBIND');

    const ring = await motifCrypto.readKeyring(dir, motifCrypto.createKeyProtector({ keyProtector: prot }));
    await enc.whenBootSweepDone(); // 만들고 20ms 뒤에 도는 기동 정리가 .global.lock을 지우는 순간 훑으면 목록에 있던 파일을 못 연다(12-24)
    assertNoBytes(enc.storeDir, [Buffer.from(MARK), ring.current.dek, Buffer.from(ring.current.dek.toString('base64')), Buffer.from(ring.current.dek.toString('hex'))], 'GA12/CA8');

    // 폐기된 레거시 토큰으로 MCP 접근 → 거절
    const entry = (await binder.readBoundEntry('claude_cli', hostOpts(env))).entry;
    const legacyRes = await callTool(entry, 'get_motif_brief', { intent_enum: 'work_biz', task_summary: '보고서' });
    assert.equal(legacyRes.isError, true);
    assert.equal(legacyRes.structuredContent.code, 'INVALID_OR_REVOKED_TOKEN');

    // 래핑 DEK 없는 미폐기 토큰이 암호화 파일에 닿으면 크래시 대신 ENCRYPTION_UPGRADE_REBIND_REQUIRED
    const raw = `smtf_${crypto.randomBytes(24).toString('hex')}`;
    const doc = JSON.parse(fs.readFileSync(path.join(enc.storeDir, 'tokens.json'), 'utf8'));
    doc.tokens.push({ token_id: 'tok-legacy00001', token_sha256: crypto.createHash('sha256').update(raw).digest('hex'), subject_id: userId, subject_hash: subjectHashOf(userId), compartment_id: 'personal', host_id: 'codex', wipe_epoch: 0, created_at: new Date().toISOString(), revoked_at: null });
    fs.writeFileSync(path.join(enc.storeDir, 'tokens.json'), JSON.stringify(doc));
    const adapter = createDiskStoreAdapter({ storeDir: enc.storeDir, rawToken: raw });
    const authRes = await adapter.authorize();
    assert.equal(authRes.ok, false);
    assert.equal(authRes.code, 'ENCRYPTION_UPGRADE_REBIND_REQUIRED');
    enc.dispose();
  } finally {
    await env.cleanup();
  }
});

test('CA8 · GA11: 암호화 원장 + wrapped_dek로 실프로세스 MCP 자식이 get_motif_brief · propose_memory_update 왕복, unbind 뒤 os_solo 복귀와 복호화 불가', async () => {
  const env = await makeTempEnv();
  const userId = 'user-mcp-enc';
  try {
    const prot = fakeProtector();
    const motif = makeMotif(env, { userId, keyProtector: prot });
    await motif.selectCategory({ categoryId: 'work_chief' });
    await motif.declareCore({ slotKey: 'answer_length', value: '결론 3줄 요약 중심' });
    await motif.upsertOverlay({ guideDomain: 'work_finance', slotKey: 'industry', value: 'B2B AI 교육 회사' });
    const bound = await motif.bindMcp({ hostId: 'claude_cli' });
    assert.equal(bound.ok, true);
    assert.equal(bound.encryption.status, 'os_delegated');
    assert.deepEqual(bound.encryption.local_delegated_hosts, ['claude_cli']);

    const dir = cDir(motif, userId);
    const tokens = JSON.parse(fs.readFileSync(path.join(motif.storeDir, 'tokens.json'), 'utf8')).tokens;
    const tok = tokens.find(t => t.host_id === 'claude_cli' && !t.revoked_at);
    assert.ok(tok.wrapped_dek && tok.wrapped_dek.kid);
    const ring = await motifCrypto.readKeyring(dir, motifCrypto.createKeyProtector({ keyProtector: prot }));
    assert.equal(tok.wrapped_dek.kid, ring.current.kid);

    const entry = (await binder.readBoundEntry('claude_cli', hostOpts(env))).entry;
    const brief = await callTool(entry, 'get_motif_brief', { intent_enum: 'work_biz', task_summary: '분기 보고서 정리' });
    assert.equal(brief.isError, false, JSON.stringify(brief.structuredContent));
    assert.ok(brief.structuredContent.items.some(i => /결론 3줄/.test(i.text)));
    assert.ok(brief.structuredContent.items.some(i => /B2B AI 교육/.test(i.text)));

    const CLAIM = '주간 회의록을 표로 정리하는 것을 선호';
    const prop = await callTool(entry, 'propose_memory_update', { slot_key: 'deliverable_style', claim: CLAIM, evidence: '대화 중 언급' });
    assert.equal(prop.isError, false, JSON.stringify(prop.structuredContent));

    // 자식이 쓴 원장도 암호화 그대로이고, 데스크톱이 투명하게 읽는다
    const ledgerRaw = fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8');
    assert.ok(motifCrypto.isEncryptedContent(ledgerRaw));
    assert.doesNotMatch(ledgerRaw, /주간 회의록/);
    const snap = await motif.snapshot();
    assert.ok(snap.quarantine.some(q => q.claim === CLAIM), '검역소에 격리 수신');
    await motif.whenBootSweepDone();
    assertNoBytes(motif.storeDir, [Buffer.from(CLAIM), Buffer.from('결론 3줄 요약 중심'), ring.current.dek, Buffer.from(ring.current.dek.toString('base64'))], 'CA8');

    const unbound = await motif.unbindMcp({ hostId: 'claude_cli' });
    assert.equal(unbound.ok, true);
    assert.equal(unbound.encryption.status, 'os_solo');
    const after = JSON.parse(fs.readFileSync(path.join(motif.storeDir, 'tokens.json'), 'utf8')).tokens;
    assert.ok(after.every(t => !t.wrapped_dek), 'GA11: 연결 해제 시 wrapped_dek 즉시 제거');
    const denied = await callTool(entry, 'get_motif_brief', { intent_enum: 'work_biz', task_summary: '해제 뒤 호출' });
    assert.equal(denied.isError, true);
    // 원문 토큰만으로는 DEK를 다시 풀 수 없다(래핑본이 없고, 다른 키로는 열리지 않음)
    assert.throws(() => motifCrypto.decryptMotifContent(ledgerRaw, { kid: ring.current.kid, dek: crypto.randomBytes(32) }, { subjectHash: subjectHashOf(userId), compartmentId: 'personal', fileKind: 'ledger' }), /DECRYPT_FAILED/);
    motif.dispose();
  } finally {
    await env.cleanup();
  }
});

test('CA3 · GA2: requestWipe → cancelWipe는 같은 kid로 정상 복호화, finalizeWipe는 크립토 슈레딩(옛 DEK로 새 원장 · 새 키링으로 옛 원장 모두 열리지 않음)', async () => {
  const env = await makeTempEnv();
  const userId = 'user-shred';
  try {
    const prot = fakeProtector();
    const motif = makeMotif(env, { userId, keyProtector: prot });
    await motif.selectCategory({ categoryId: 'work_chief' });
    await motif.declareCore({ slotKey: 'answer_length', value: '핵심 2줄 요약' });
    const before = await motif.snapshot();
    const kid1 = before.encryption.kid;
    assert.ok(kid1);
    const dir = cDir(motif, userId);
    const ctx = { subjectHash: subjectHashOf(userId), compartmentId: 'personal', fileKind: 'ledger' };
    const pr = motifCrypto.createKeyProtector({ keyProtector: prot });
    const ring1 = await motifCrypto.readKeyring(dir, pr);
    const oldLedger = fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8');

    const pending = await motif.requestWipe({ compartmentId: 'personal' });
    assert.ok(pending.pending_wipe);
    const cancelled = await motif.cancelWipe({ compartmentId: 'personal' });
    assert.equal(cancelled.pending_wipe, null);
    assert.equal(cancelled.universal_core.answer_length.value, '핵심 2줄 요약', 'cancelWipe 뒤 정상 복호화');
    assert.equal(cancelled.encryption.kid, kid1, '유예 삭제는 kid를 바꾸지 않는다');

    await motif.requestWipe({ compartmentId: 'personal' });
    const fin = await motif.finalizeWipe({ compartmentId: 'personal' });
    assert.equal(fin.ok, true);
    assert.deepEqual(fin.universal_core, {});
    assert.notEqual(fin.encryption.kid, kid1, 'finalizeWipe는 새 DEK/kid 발급');
    const ring2 = await motifCrypto.readKeyring(dir, pr);
    assert.equal(ring2.previous, null);
    assert.throws(() => motifCrypto.decryptMotifContent(oldLedger, ring2, ctx), /DECRYPT_FAILED/, '새 키링으로 옛 원장 복호화 불가');
    const newLedger = fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8');
    assert.throws(() => motifCrypto.decryptMotifContent(newLedger, ring1, ctx), /DECRYPT_FAILED/, '옛 DEK로 새 원장 복호화 불가');
    motif.dispose();
  } finally {
    await env.cleanup();
  }
});

test('CA9 · GA3: 키 회전 중간 크래시(새 키만 저장 · 일부 파일만 재암호화)도 다음 부팅에 복구되고, 기존 MCP 토큰은 즉시 거절된다', async () => {
  const env = await makeTempEnv();
  const userId = 'user-rotate';
  try {
    const prot = fakeProtector();
    const pr = motifCrypto.createKeyProtector({ keyProtector: prot });
    const motif = makeMotif(env, { userId, keyProtector: prot });
    await motif.selectCategory({ categoryId: 'work_chief' });
    await motif.declareCore({ slotKey: 'answer_length', value: '회전 전 기억' });
    await motif.bindMcp({ hostId: 'claude_cli' });
    const entry = (await binder.readBoundEntry('claude_cli', hostOpts(env))).entry;
    const ok = await callTool(entry, 'get_motif_brief', { intent_enum: 'work_biz', task_summary: '회전 전' });
    assert.equal(ok.isError, false);
    motif.dispose();

    // 크래시 흉내: 1단계(새 키 current + 옛 키 previous 저장) 뒤 원장만 새 키로 바꾸고 멈춘다
    const dir = cDir(motif, userId);
    const ring = await motifCrypto.beginKeyRotation(dir, pr, motif.storeDir);
    const ctx = { subjectHash: subjectHashOf(userId), compartmentId: 'personal', fileKind: 'ledger' };
    const plain = motifCrypto.decryptMotifContent(fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8'), ring, ctx).plaintext;
    fs.writeFileSync(path.join(dir, 'ledger.jsonl'), motifCrypto.encryptMotifContent(plain, ring.current, ctx));

    const rebooted = makeMotif(env, { userId, keyProtector: prot });
    const snap = await rebooted.snapshot();
    assert.equal(snap.ok, true);
    assert.equal(snap.universal_core.answer_length.value, '회전 전 기억', '크래시 뒤에도 기억 보존');
    assert.equal(snap.encryption.kid, ring.current.kid);
    const recovered = await motifCrypto.readKeyring(dir, pr);
    assert.equal(recovered.previous, null, '복구가 회전을 끝까지 커밋');
    for (const name of ['ledger.jsonl', 'state.json', 'packets.json']) {
      assert.equal(motifCrypto.envelopeKid(fs.readFileSync(path.join(dir, name), 'utf8')), ring.current.kid, `${name} 새 kid`);
    }
    const denied = await callTool(entry, 'get_motif_brief', { intent_enum: 'work_biz', task_summary: '회전 뒤' });
    assert.equal(denied.isError, true, '회전 전 토큰 거절');

    // 정상 회전: 새 연결 → rotateEncryptionKey → kid 교체 + 토큰 KEY_ROTATED 폐기 + 기억 보존
    await rebooted.bindMcp({ hostId: 'claude_cli' });
    const entry2 = (await binder.readBoundEntry('claude_cli', hostOpts(env))).entry;
    assert.equal((await callTool(entry2, 'get_motif_brief', { intent_enum: 'work_biz', task_summary: '새 연결' })).isError, false);
    const rotated = await rebooted.rotateEncryptionKey({ compartmentId: 'personal' });
    assert.equal(rotated.ok, true);
    assert.notEqual(rotated.encryption.kid, ring.current.kid);
    assert.equal(rotated.encryption.status, 'os_solo');
    assert.equal(rotated.universal_core.answer_length.value, '회전 전 기억');
    assert.equal(rotated.hosts.find(h => h.id === 'claude_cli').status, 'reconnect_required');
    const tokens = JSON.parse(fs.readFileSync(path.join(rebooted.storeDir, 'tokens.json'), 'utf8')).tokens;
    assert.ok(tokens.some(t => t.revoke_reason === 'KEY_ROTATED'));
    assert.equal((await callTool(entry2, 'get_motif_brief', { intent_enum: 'work_biz', task_summary: '회전 뒤 2' })).isError, true);
    rebooted.dispose();
  } finally {
    await env.cleanup();
  }
});

// ── 실제 회사 서버 모듈 HTTP 다기기 동기화 ──
async function startCompanyServer(t) {
  const companyDir = path.resolve(__dirname, '..', '..', 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company');
  const { createSolioMotifSync, SOLIO_MOTIF_PATHS } = await import(pathToFileURL(path.join(companyDir, 'solio-motif-sync.mjs')).href);
  const { Store } = await import(pathToFileURL(path.join(companyDir, 'store.mjs')).href);
  const directory = await fsp.mkdtemp(path.join(os.tmpdir(), 'synk-motif-p2-server-'));
  const store = new Store(directory);
  const users = { 'tok-alice': ALICE };
  const send = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
  const handler = createSolioMotifSync({
    store,
    identity: async req => {
      const tok = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
      if (users[tok]) return users[tok];
      throw Object.assign(new Error('auth'), { status: 401, code: 'AUTH_REQUIRED' });
    },
    hasCompanyAccess: () => true,
    send,
    clientAddress: () => '127.0.0.1',
    origin: 'https://workspace.synk.im',
    trialTier: 'T1',
    env: {},
    limits: { nativePerMinute: 100_000, mcpIpPerMinute: 100_000, mcpTokenPerMinute: 100_000 },
  });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (await handler(req, res, url)) return;
    res.writeHead(404); res.end();
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise(r => server.close(r));
    store.close();
    await fsp.rm(directory, { recursive: true, force: true });
  });
  const get = async comp => {
    const r = await fetch(`${origin}${SOLIO_MOTIF_PATHS.sync}?compartment=${comp}`, { headers: { Authorization: 'Bearer tok-alice' } });
    return r.json();
  };
  const mcp = async (secret, name, args) => {
    const r = await fetch(origin + SOLIO_MOTIF_PATHS.mcp, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    });
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  return { baseUrl: origin + '/api/native/solio/motif', get, mcp };
}

test('다기기 실제 HTTP 동기화: 변경 전파 · 원격 검역소 격리 · 유예 삭제 미전파(CA1) · 확정 파기 부활 0건과 회사 칸 연쇄(CA2 · CA5) · E2E 잠금 해제(CA12 · GA10)', async t => {
  const srv = await startCompanyServer(t);
  const envA = await makeTempEnv('synk-motif-p2-a-');
  const envB = await makeTempEnv('synk-motif-p2-b-');
  t.after(() => Promise.all([envA.cleanup(), envB.cleanup()]));
  const account = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: ALICE, is_adult_verified: true } };
  const common = { auth: account, getAccessToken: async () => 'tok-alice', fetcher: globalThis.fetch.bind(globalThis), syncBaseUrl: srv.baseUrl };
  const A = makeMotif(envA, { ...common, keyProtector: fakeProtector() });
  const B = makeMotif(envB, { ...common, keyProtector: fakeProtector() });
  t.after(() => { A.dispose(); B.dispose(); });

  // 1) PC A 변경 → 동기화 → PC B pull 일치(T1 민감 원사실은 서버로 가지 않음 — CA10)
  await A.selectCategory({ categoryId: 'work_chief' });
  await A.declareCore({ slotKey: 'answer_length', value: '핵심 2줄 요약' });
  await A.declareCore({ slotKey: 'forbid_list', value: '이혼 얘기 금지' });
  await A.setCompanySync({ enabled: true });
  assert.equal((await A.setCloudSync({ enabled: true, compartmentId: 'personal' })).sync_state.status, 'dirty');
  const a1 = await A.syncNow({ compartmentId: 'personal' });
  assert.equal(a1.ok, true, JSON.stringify(a1.sync_result || a1.code));
  assert.equal(a1.sync_result.action, 'pushed');
  assert.equal(a1.sync_state.status, 'synced');
  await A.setCloudSync({ enabled: true, compartmentId: 'company' });
  assert.equal((await A.syncNow({ compartmentId: 'company' })).ok, true);
  const remote1 = await srv.get('personal');
  assert.equal(remote1.status, 'active');
  assert.doesNotMatch(JSON.stringify(remote1.bundle), /이혼/, 'T1 sensitive_raw 본문은 서버에 없다');

  await B.setCloudSync({ enabled: true, compartmentId: 'personal' });
  const b1 = await B.syncNow({ compartmentId: 'personal' });
  assert.equal(b1.ok, true, JSON.stringify(b1.sync_result || b1.code));
  assert.equal(b1.universal_core.answer_length.value, '핵심 2줄 요약');
  assert.equal(b1.active_category_id, 'work_chief');
  assert.equal((await B.snapshot({ compartmentId: 'company' })).universal_core.answer_length.value, '핵심 2줄 요약', 'B 회사 칸 연동 사본');
  await B.setCloudSync({ enabled: true, compartmentId: 'company' });
  assert.equal((await B.syncNow({ compartmentId: 'company' })).ok, true);
  assert.equal((await A.syncNow({ compartmentId: 'personal' })).sync_result.action, 'up_to_date', '이미 맞으면 다시 올리지 않는다');

  // 2) 원격 MCP 열쇠 → 원격 제안 → PC B 검역소 격리 수신(자동 승격 없음) + 서버 ack
  const issued = await A.manageRemoteMcp({ action: 'issue', label: 'gemini_web', compartmentId: 'personal' });
  assert.equal(issued.ok, true, JSON.stringify(issued.code));
  assert.match(issued.remote_issued.clientSecret, /^smfs_/);
  assert.equal(issued.remote_issued.destinationKey, 'remote_mcp:gemini_web');
  assert.equal(issued.remote_mcp.items.length, 1);
  assert.ok(!JSON.stringify(issued.remote_mcp).includes(issued.remote_issued.clientSecret), '시크릿은 저장 · 재노출하지 않는다');
  const consent = await A.updateConsent({ destinationId: 'remote_mcp:gemini_web', destinationConsented: true });
  assert.equal(consent.ok, true);
  assert.equal((await A.updateConsent({ destinationId: 'remote_mcp:evil', destinationConsented: true })).code, 'VALUE');
  const proposal = await srv.mcp(issued.remote_issued.clientSecret, 'propose_memory_update', { slot_key: 'industry', claim: 'B2B 교육 회사 운영', evidence: '웹 대화에서 언급' });
  assert.equal(proposal.status, 200);
  assert.equal(proposal.data.result.isError, false, JSON.stringify(proposal.data));
  const b2 = await B.syncNow({ compartmentId: 'personal' });
  assert.equal(b2.ok, true, JSON.stringify(b2.sync_result || b2.code));
  assert.ok(b2.quarantine.some(q => q.claim === 'B2B 교육 회사 운영'), '원격 제안은 검역소로만 들어온다');
  assert.equal(b2.domain_overlays.work_finance?.industry, undefined, '자동 승격 없음');
  assert.deepEqual((await srv.get('personal')).remoteQuarantine, [], '받은 제안은 서버에서 ack');

  // 3) CA1 · GA1: PC A 유예 삭제 + 취소는 서버와 PC B를 지우지 않는다
  await A.syncNow({ compartmentId: 'personal' });
  const pendingA = await A.requestWipe({ compartmentId: 'personal' });
  assert.ok(pendingA.pending_wipe);
  const paused = await A.syncNow({ compartmentId: 'personal' });
  assert.equal(paused.ok, false);
  assert.equal(paused.code, 'WIPE_PENDING');
  assert.equal(paused.sync_state.status, 'paused');
  assert.equal((await srv.get('personal')).status, 'active', '유예 중에는 원격 파기 없음');
  await A.cancelWipe({ compartmentId: 'personal' });
  assert.equal((await A.syncNow({ compartmentId: 'personal' })).ok, true);
  const afterCancel = await srv.get('personal');
  assert.equal(afterCancel.status, 'active');
  assert.equal(afterCancel.wipeEpoch, 0, '취소된 유예 삭제는 서버 wipeEpoch를 올리지 않는다');
  const b3 = await B.syncNow({ compartmentId: 'personal' });
  assert.equal(b3.ok, true);
  assert.equal(b3.wipe_epoch, 0);
  assert.equal(b3.universal_core.answer_length.value, '핵심 2줄 요약', 'PC B 기억 유지');

  // 4) CA2 · CA5: PC B 오프라인 중 PC A 확정 파기 → 재접속한 B에서 부활 0건 + 회사 칸 연동 사본 연쇄 삭제
  await A.requestWipe({ compartmentId: 'personal' });
  const finA = await A.finalizeWipe({ compartmentId: 'personal' });
  assert.equal(finA.ok, true);
  assert.equal(finA.remote_wipe.ok, true, '확정 파기는 즉시 원격 전파');
  const wipedRemote = await srv.get('personal');
  assert.equal(wipedRemote.status, 'wiped');
  assert.ok(wipedRemote.lastWipeId);
  assert.ok((await srv.get('company')).personalCascadeWipeIds.includes(wipedRemote.lastWipeId), '서버 회사 칸 연쇄 기록');

  assert.equal((await B.snapshot({ compartmentId: 'personal' })).universal_core.answer_length.value, '핵심 2줄 요약', '오프라인 B는 아직 옛 사본');
  const b4 = await B.syncNow({ compartmentId: 'personal' });
  assert.equal(b4.ok, true, JSON.stringify(b4.sync_result || b4.code));
  assert.equal(b4.sync_result.action, 'remote_wiped');
  assert.deepEqual(b4.universal_core, {});
  assert.equal(b4.wipe_epoch, wipedRemote.wipeEpoch);
  assert.equal((await B.snapshot({ compartmentId: 'company' })).universal_core.answer_length, undefined, 'B 로컬 회사 칸 연동 사본 연쇄 삭제');
  assert.equal((await B.syncNow({ compartmentId: 'company' })).ok, true);
  assert.equal((await B.syncNow({ compartmentId: 'personal' })).ok, true);
  assert.equal((await A.syncNow({ compartmentId: 'personal' })).ok, true);
  const revived = await srv.get('personal');
  assert.doesNotMatch(JSON.stringify(revived), /핵심 2줄 요약/, '서버 기억 부활 0건');
  assert.deepEqual((await A.snapshot({ compartmentId: 'personal' })).universal_core, {});
  assert.doesNotMatch(JSON.stringify((await srv.get('company')).bundle || {}), /핵심 2줄 요약/, '서버 회사 칸 사본도 없음');

  // 5) CA12 · GA10: PC A E2E 켜기 → 복구 암호 없는 B는 멈추고 덮어쓰지 않음 → 잠금 해제 뒤 복호화 pull
  await A.declareCore({ slotKey: 'answer_length', value: '파기 뒤 새 기억' });
  assert.equal((await A.syncNow({ compartmentId: 'personal' })).ok, true);
  assert.equal((await B.syncNow({ compartmentId: 'personal' })).universal_core.answer_length.value, '파기 뒤 새 기억');
  const PASS = '연필 바다 고양이 2026';
  assert.equal((await A.enableE2eSync({ passphrase: '짧은암호', compartmentId: 'personal' })).code, 'E2E_PASSPHRASE_TOO_SHORT');
  const e2eOn = await A.enableE2eSync({ passphrase: PASS, compartmentId: 'personal' });
  assert.equal(e2eOn.ok, true, JSON.stringify(e2eOn.sync_result || e2eOn.code));
  assert.equal(e2eOn.encryption.e2e_enabled, true);
  assert.equal(e2eOn.encryption.status, 'e2e');
  await A.declareCore({ slotKey: 'decision_style', value: '종단간 봉인 뒤 결정 방식' });
  assert.equal((await A.syncNow({ compartmentId: 'personal' })).ok, true);
  const sealed = await srv.get('personal');
  assert.equal(sealed.mode, 'client_sealed');
  assert.equal(sealed.bundle, null);
  assert.doesNotMatch(sealed.clientCiphertext, /종단간 봉인 뒤|파기 뒤 새 기억/, '서버는 봉투만 본다');
  assert.equal(JSON.parse(sealed.clientCiphertext).schema, 'SYNK-MOTIF-E2E-1');
  const listed = await A.manageRemoteMcp({ action: 'list', compartmentId: 'personal' });
  assert.deepEqual(listed.remote_mcp.items, [], 'E2E 전환 시 원격 MCP 자동 비활성');
  assert.equal(listed.remote_mcp.blocked_reason, 'e2e');
  assert.equal((await A.manageRemoteMcp({ action: 'issue', label: 'claude_web', compartmentId: 'personal' })).code, 'E2E_SEALED_LOCAL_ONLY');

  await B.declareCore({ slotKey: 'conclusion_order', value: 'B 로컬 메모' });
  const locked = await B.syncNow({ compartmentId: 'personal' });
  assert.equal(locked.ok, false);
  assert.equal(locked.code, 'E2E_PASSPHRASE_REQUIRED');
  assert.equal(locked.encryption.e2e_locked, true);
  assert.equal(locked.sync_state.status, 'e2e_passphrase_required');
  const stillSealed = await srv.get('personal');
  assert.equal(stillSealed.revision, sealed.revision, 'B는 서버를 덮어쓰지 않는다');
  assert.equal(stillSealed.mode, 'client_sealed');
  assert.equal((await B.unlockE2eSync({ passphrase: '틀린 복구 암호입니다요', compartmentId: 'personal' })).code, 'E2E_PASSPHRASE_INVALID');
  const unlocked = await B.unlockE2eSync({ passphrase: PASS, compartmentId: 'personal' });
  assert.equal(unlocked.ok, true, JSON.stringify(unlocked.sync_result || unlocked.code));
  assert.equal(unlocked.universal_core.decision_style.value, '종단간 봉인 뒤 결정 방식', '복호화 pull');
  assert.equal(unlocked.universal_core.conclusion_order.value, 'B 로컬 메모', 'B 로컬 기억도 보존');
  assert.equal(unlocked.encryption.e2e_locked, false);
  assert.equal((await srv.get('personal')).mode, 'client_sealed');
  assert.equal((await A.syncNow({ compartmentId: 'personal' })).universal_core.conclusion_order.value, 'B 로컬 메모');

  // 명시적 끄기만 server_encrypted로 되돌리고, 다른 PC는 서버 모드를 따른다
  const off = await A.disableE2eSync({ compartmentId: 'personal' });
  assert.equal(off.ok, true, JSON.stringify(off.sync_result || off.code));
  assert.equal(off.encryption.e2e_enabled, false);
  assert.equal((await srv.get('personal')).mode, 'server_encrypted');
  const bOff = await B.syncNow({ compartmentId: 'personal' });
  assert.equal(bOff.ok, true);
  assert.equal(bOff.encryption.e2e_enabled, false);
  assert.equal((await srv.get('personal')).mode, 'server_encrypted', 'B가 조용히 다시 봉인하지 않는다');
});

// ── 동봉 Node 런타임(CA15 · CA20 · GA17) ──
function tarEntry(name, data, type = '0') {
  const header = Buffer.alloc(512, 0);
  header.write(name, 0, 100, 'utf8');
  header.write('0000755\0', 100);
  header.write('0000000\0', 108);
  header.write('0000000\0', 116);
  header.write(data.length.toString(8).padStart(11, '0') + '\0', 124);
  header.write('00000000000\0', 136);
  header.write('        ', 148);
  header.write(type, 156);
  header.write('ustar\0', 257);
  header.write('00', 263);
  let sum = 0;
  for (const b of header) sum += b;
  header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
  return Buffer.concat([header, data, Buffer.alloc((512 - (data.length % 512)) % 512, 0)]);
}

test('CA15 · GA17: 동봉 motif-node 심볼릭 링크 · 변조 해시 거부, 정상 핀은 bundled 우선 실행, 준비 도구와 릴리스 fail-closed', async t => {
  const env = await makeTempEnv('synk-motif-p2-node-');
  t.after(() => env.cleanup());
  const name = process.platform === 'win32' ? 'node.exe' : 'node';

  // 정상 동봉: 실제 node 바이너리(하드 링크 또는 복사)를 resources/motif-node에 둔다
  const resources = path.join(env.root, 'resources');
  const bundleDir = path.join(resources, 'motif-node');
  fs.mkdirSync(bundleDir, { recursive: true });
  if (process.platform !== 'win32') fs.chmodSync(bundleDir, 0o755); // CA8: 그룹 쓰기 비트 없이
  const bundled = path.join(bundleDir, name);
  // E1: 하드 링크는 원본 node와 inode를 공유해 뒤의 chmod · 변조 시험이 원본까지 바꾼다. 늘 복사본에 실행 비트를 준다
  fs.copyFileSync(process.execPath, bundled);
  fs.chmodSync(bundled, 0o755);
  const pin = sha256File(bundled);

  const good = binder.resolveNodeRunner({ resourcesPath: resources, motifNodeSha256: pin, packaged: true });
  assert.equal(good.source, 'bundled');
  assert.equal(good.command, bundled);
  assert.equal(good.asNode, false);
  const tampered = binder.resolveNodeRunner({ resourcesPath: resources, motifNodeSha256: 'f'.repeat(64), packaged: true });
  assert.notEqual(tampered.source, 'bundled', '변조 해시 거부');
  assert.equal(tampered.bundledCode, 'MOTIF_NODE_HASH_MISMATCH');
  assert.equal(binder.inspectRuntimeStatus({ resourcesPath: resources, motifNodeSha256: 'f'.repeat(64) }).bundled_rejected, 'MOTIF_NODE_HASH_MISMATCH');
  assert.equal(verifyBundledNodeBinary(bundleDir, { expectedBinarySha256: null }).code, 'MOTIF_NODE_PIN_MISSING', '핀 없이는 동봉 실행 안 함');

  if (process.platform !== 'win32') {
    const linkRes = path.join(env.root, 'resources-link');
    fs.mkdirSync(path.join(linkRes, 'motif-node'), { recursive: true });
    fs.symlinkSync(process.execPath, path.join(linkRes, 'motif-node', name));
    const linked = binder.resolveNodeRunner({ resourcesPath: linkRes, motifNodeSha256: pin, packaged: true });
    assert.notEqual(linked.source, 'bundled');
    assert.equal(linked.bundledCode, 'MOTIF_NODE_SYMLINK', '심볼릭 링크 거부');
    const dirLink = path.join(env.root, 'resources-dirlink');
    fs.mkdirSync(dirLink);
    fs.symlinkSync(bundleDir, path.join(dirLink, 'motif-node'));
    assert.equal(binder.resolveNodeRunner({ resourcesPath: dirLink, motifNodeSha256: pin }).bundledCode, 'MOTIF_NODE_SYMLINK');
  }

  // 데스크톱이 정상 핀으로 bundled를 우선 써서 실제 MCP 자식을 띄운다
  const motif = makeMotif(env, { userId: 'user-node', keyProtector: fakeProtector(), resourcesPath: resources, motifNodeSha256: pin });
  t.after(() => motif.dispose());
  await motif.selectCategory({ categoryId: 'work_chief' });
  await motif.declareCore({ slotKey: 'answer_length', value: '동봉 런타임 확인' });
  const bound = await motif.bindMcp({ hostId: 'claude_cli' });
  assert.equal(bound.ok, true);
  assert.equal(bound.runtime_status.source, 'bundled');
  assert.equal(bound.runtime_status.label, '실행 환경: 솔리오 내장 Node 런타임 사용 중');
  const entry = (await binder.readBoundEntry('claude_cli', hostOpts(env))).entry;
  assert.equal(entry.command, bundled);
  assert.equal(entry.env.ELECTRON_RUN_AS_NODE, undefined);
  const brief = await callTool(entry, 'get_motif_brief', { intent_enum: 'work_biz', task_summary: '동봉 실행' });
  assert.equal(brief.isError, false, JSON.stringify(brief.structuredContent));
  assert.ok(brief.structuredContent.items.some(i => /동봉 런타임 확인/.test(i.text)));

  // 준비 도구: 아카이브 핀 대조 → 바이너리 + LICENSE만 추출 → 포장 검증
  const fakeBinary = Buffer.from('#!/bin/sh\necho synthetic node\n');
  const archiveName = 'node-v24.23.0-darwin-arm64.tar.gz';
  const root = 'node-v24.23.0-darwin-arm64';
  const tar = Buffer.concat([
    tarEntry(`${root}/bin/node`, fakeBinary),
    tarEntry(`${root}/LICENSE`, Buffer.from('MIT synthetic')),
    tarEntry(`${root}/include/node/extra.h`, Buffer.from('// not extracted')),
    Buffer.alloc(1024, 0),
  ]);
  const archiveDir = path.join(env.root, 'download');
  fs.mkdirSync(archiveDir);
  const archivePath = path.join(archiveDir, archiveName);
  fs.writeFileSync(archivePath, zlib.gzipSync(tar));
  const pins = { 'darwin-arm64': { file: archiveName, sha256: sha256File(archivePath), format: 'tar.gz' } };
  assert.throws(() => stageBundledNodeRuntime({ platform: 'darwin', arch: 'arm64', archivePath, destDir: path.join(env.root, 'bad'), pins: { 'darwin-arm64': { ...pins['darwin-arm64'], sha256: '0'.repeat(64) } } }), /digest differs/);
  const stageRoot = path.join(env.root, 'stage-root');
  const destDir = path.join(stageRoot, '.stage', 'motif-node', 'darwin-arm64');
  const staged = stageBundledNodeRuntime({ platform: 'darwin', arch: 'arm64', archivePath, destDir, pins });
  assert.deepEqual(fs.readdirSync(destDir).sort(), ['LICENSE', 'motif-node.json', 'node']);
  assert.equal(staged.binarySha256, crypto.createHash('sha256').update(fakeBinary).digest('hex'));
  // GE1 · CE1: 릴리스(required)는 자체 매니페스트만으로 통과하지 않고 외부 기준(아카이브)이 있어야 한다
  assert.throws(() => resolveMotifNodeBundle({ root: stageRoot, platform: 'darwin', arch: 'arm64', required: true, pins }), /external reference/);
  const resolved = resolveMotifNodeBundle({ root: stageRoot, platform: 'darwin', arch: 'arm64', required: true, pins, archivePath });
  assert.equal(resolved.binarySha256, staged.binarySha256);
  assert.equal(resolved.trust, 'archive');
  fs.appendFileSync(path.join(destDir, 'node'), 'tampered');
  assert.throws(() => resolveMotifNodeBundle({ root: stageRoot, platform: 'darwin', arch: 'arm64', required: true, pins, archivePath }), /changed after staging/);
  const emptyRoot = path.join(env.root, 'empty-root');
  assert.throws(() => resolveMotifNodeBundle({ root: emptyRoot, platform: 'win32', arch: 'x64', required: true }), /Release builds must bundle/);
  assert.equal(resolveMotifNodeBundle({ root: emptyRoot, platform: 'win32', arch: 'x64', required: true, allowMissing: true }), null);
  assert.equal(resolveMotifNodeBundle({ root: emptyRoot, platform: 'win32', arch: 'x64', required: false }), null);

  // 포장 도구: 퓨즈 불변 + 언팩 목록 + 릴리스 fail-closed 배선
  const pkg = require('../tools/package.cjs');
  assert.deepEqual(pkg.PLATFORM_FUSES, {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
  });
  const cfg = pkg.configFor('platform', { mode: 'release', platform: 'win32', arch: 'x64' });
  assert.deepEqual(cfg.electronFuses, pkg.PLATFORM_FUSES);
  for (const item of ['src/solio-motif-mcp-server.cjs', 'src/solio-motif-lock.cjs', 'src/solio-motif-crypto.cjs', 'src/motif-core/**']) {
    assert.ok(cfg.asarUnpack.includes(item), item);
  }
  // GE4: 해시 검증기(motif-node-pins.cjs)는 app.asar 안에 봉인된 채로 둔다
  assert.equal(cfg.asarUnpack.includes('src/motif-node-pins.cjs'), false);
  assert.equal(pkg.MOTIF_ASAR_UNPACK.includes('src/motif-node-pins.cjs'), false);
  const opts = pkg.parseOptions(['--mode=release', '--platform=win32', '--arch=x64', '--motif-node-dir=x', '--allow-missing-motif-node=true']);
  assert.equal(opts.motifNodeDir, 'x');
  assert.equal(opts.allowMissingMotifNode, 'true');
  assert.throws(() => pkg.parseOptions(['--allow-missing-motif-node=yes']), /allow-missing-motif-node/);
  const pkgSource = fs.readFileSync(path.join(__dirname, '..', 'tools', 'package.cjs'), 'utf8');
  assert.match(pkgSource, /resolveMotifNodeBundle\(\{root,platform:options\.platform,arch:options\.arch,motifNodeDir:options\.motifNodeDir\|\|null,required:options\.mode==='release'/);
  assert.match(pkgSource, /motifNodeSha256:motifNode\.binarySha256/);
  const { resolveReleaseMotifNode } = require('../tools/build-platform-release.cjs');
  assert.throws(() => resolveReleaseMotifNode({ motifNodeDir: path.join(env.root, 'missing-dir') }, { platform: 'win32', arch: 'x64' }), /does not exist/);
  assert.throws(() => resolveReleaseMotifNode({ allowMissingMotifNode: 'maybe' }, { platform: 'win32', arch: 'x64' }), /allow-missing-motif-node/);
  const buildSource = fs.readFileSync(path.join(__dirname, '..', 'tools', 'build-platform-release.cjs'), 'utf8');
  assert.match(buildSource, /asarUnpack:\[\.\.\.MOTIF_ASAR_UNPACK(?:,[^\]]*)?\]/);
});

// ---- packaging (GC/CC/Carbon C) ----
{
  const runtimeTools = require('../tools/motif-node-runtime.cjs');
  const WIN_ARCHIVE = 'node-v24.23.0-win-x64.zip';
  const WIN_ROOT = 'node-v24.23.0-win-x64';
  const FAKE_EXE = Buffer.from('MZ synthetic node.exe '.repeat(64));

  // 합성 zip: entries = [{ name, data, method: 0|8, madeBy: 3|0(DOS), mode }] (중앙 디렉터리 + 로컬 헤더 + EOCD)
  const buildZip = entries => {
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const e of entries) {
      const name = Buffer.from(e.name, 'utf8');
      const data = e.method === 8 ? zlib.deflateRawSync(e.data) : e.data;
      const crc = zlib.crc32(e.data);
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(e.method, 8);
      local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(e.data.length, 22); local.writeUInt16LE(name.length, 26);
      const central = Buffer.alloc(46);
      central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(((e.madeBy ?? 3) << 8) | 20, 4); central.writeUInt16LE(20, 6);
      central.writeUInt16LE(e.method, 10); central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(e.data.length, 24);
      central.writeUInt16LE(name.length, 28); central.writeUInt32LE(((e.mode ?? 0o100644) << 16) >>> 0, 38); central.writeUInt32LE(offset, 42);
      locals.push(local, name, data);
      centrals.push(central, name);
      offset += 30 + name.length + data.length;
    }
    const cd = Buffer.concat(centrals);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, cd, eocd]);
  };
  const winEntries = (overrides = {}) => [
    { name: `${WIN_ROOT}/node.exe`, data: FAKE_EXE, method: 8, mode: 0o100755, ...overrides.binary },
    { name: `${WIN_ROOT}/LICENSE`, data: Buffer.from('MIT synthetic license'), method: 0 },
    { name: `${WIN_ROOT}/npx`, data: Buffer.from('node_modules/npm/bin/npx-cli.js'), method: 0, mode: 0o120777 },
    { name: `${WIN_ROOT}/node_modules/`, data: Buffer.alloc(0), method: 0, mode: 0o040755 },
  ];
  const sha = buffer => crypto.createHash('sha256').update(buffer).digest('hex');
  const writeArchive = (dir, entries) => {
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, WIN_ARCHIVE);
    fs.writeFileSync(file, buildZip(entries));
    return { file, pins: { 'win32-x64': { file: WIN_ARCHIVE, sha256: sha256File(file), format: 'zip' } } };
  };
  const tmpRoot = t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-motif-pkg-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
  };

  test('Carbon C2 · CC3: 합성 zip(stored · deflate · 심볼릭 링크)에서 win32-x64 동봉 런타임을 한 번 읽어 검증 · 추출한다', t => {
    const dir = tmpRoot(t);
    const { file, pins } = writeArchive(path.join(dir, 'download'), winEntries());
    const zipEntries = runtimeTools.readZipEntries(fs.readFileSync(file));
    const byName = Object.fromEntries(zipEntries.map(e => [e.name.slice(WIN_ROOT.length + 1), e]));
    assert.deepEqual([byName['node.exe'].isFile, byName['node.exe'].isLink], [true, false]);
    assert.deepEqual([byName.npx.isFile, byName.npx.isLink], [false, true]);
    assert.equal(byName['node_modules/'].isFile, false);
    assert.deepEqual(byName['node.exe'].read(), FAKE_EXE, 'deflate 복원');
    // DOS가 만든 항목의 상위 비트는 유닉스 모드가 아니다(링크로 오인하지 않음)
    const dos = runtimeTools.readZipEntries(buildZip([{ name: 'a.txt', data: Buffer.from('x'), method: 0, madeBy: 0, mode: 0o120777 }]))[0];
    assert.deepEqual([dos.isLink, dos.isFile], [false, true]);

    // 아카이브는 정확히 한 번 readFileSync로 읽힌다(검증과 추출이 같은 Buffer)
    const destDir = path.join(dir, 'desktop', '.stage', 'motif-node', 'win32-x64');
    const original = fs.readFileSync;
    let archiveReads = 0;
    fs.readFileSync = function (p, ...rest) { if (typeof p === 'number' || p === file) archiveReads++; return original.call(this, p, ...rest); };
    let staged;
    try { staged = runtimeTools.stageBundledNodeRuntime({ platform: 'win32', arch: 'x64', archivePath: file, destDir, pins }); } finally { fs.readFileSync = original; }
    assert.equal(archiveReads, 1);
    assert.deepEqual(fs.readdirSync(destDir).sort(), ['LICENSE', 'motif-node.json', 'node.exe']);
    assert.equal(staged.binarySha256, sha(FAKE_EXE));
    assert.equal(staged.manifest.archiveSha256, pins['win32-x64'].sha256);
    assert.deepEqual(fs.readFileSync(path.join(destDir, 'node.exe')), FAKE_EXE);

    // 바이너리 자리가 링크면 거절, 서명된 바이너리 핀이 다르면 거절
    const linked = writeArchive(path.join(dir, 'linked'), winEntries({ binary: { mode: 0o120777, method: 0 } }));
    assert.throws(() => runtimeTools.stageBundledNodeRuntime({ platform: 'win32', arch: 'x64', archivePath: linked.file, destDir: path.join(dir, 'l'), pins: linked.pins }), /regular file/);
    assert.throws(() => runtimeTools.stageBundledNodeRuntime({ platform: 'win32', arch: 'x64', archivePath: file, destDir: path.join(dir, 'p'), pins: { 'win32-x64': { ...pins['win32-x64'], binarySha256: 'a'.repeat(64) } } }), /signed pin/);
  });

  test('GC1 · CC2: resolveMotifNodeBundle은 manifest의 binarySha256 자기 보증을 믿지 않고 핀 · 기대값 · 아카이브와 대조한다', t => {
    const dir = tmpRoot(t);
    const { file, pins } = writeArchive(path.join(dir, 'download'), winEntries());
    const root = path.join(dir, 'desktop');
    const destDir = path.join(root, '.stage', 'motif-node', 'win32-x64');
    const staged = runtimeTools.stageBundledNodeRuntime({ platform: 'win32', arch: 'x64', archivePath: file, destDir, pins });
    const resolve = extra => resolveMotifNodeBundle({ root, platform: 'win32', arch: 'x64', required: true, pins, ...extra });
    // GE1 · CE1: 릴리스(required)는 manifest 자기 보증만으로 통과하지 않는다. 개발 판(required: false)만 trust=manifest를 허용
    assert.throws(() => resolve(), /external reference/);
    assert.equal(resolve({ required: false }).trust, 'manifest');
    assert.equal(resolve({ archivePath: file }).trust, 'archive');
    assert.equal(resolve({ expectedBinarySha256: staged.binarySha256 }).trust, 'expected');
    assert.equal(resolve({ pins: { 'win32-x64': { ...pins['win32-x64'], binarySha256: staged.binarySha256 } } }).trust, 'pin');
    assert.throws(() => resolve({ pins: { 'win32-x64': { ...pins['win32-x64'], binarySha256: 'b'.repeat(64) } } }), /differs from the signed pin/);
    assert.throws(() => resolve({ expectedBinarySha256: 'c'.repeat(64) }), /expected digest/);

    // 바이너리와 manifest를 함께 바꿔 스스로 맞춘 위조: 아카이브 · 핀 기준이 있으면 막힌다
    const forged = Buffer.from('MZ forged');
    const manifestFile = path.join(destDir, 'motif-node.json');
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    fs.writeFileSync(path.join(destDir, 'node.exe'), forged);
    fs.writeFileSync(manifestFile, JSON.stringify({ ...manifest, binarySha256: sha(forged) }));
    assert.equal(resolve({ required: false }).binarySha256, sha(forged), '개발 판에서 기준이 없으면 manifest만 대조된다(trust=manifest)');
    assert.throws(() => resolve(), /external reference/, '릴리스는 위조된 자기 보증을 받지 않는다');
    assert.throws(() => resolve({ archivePath: file }), /pinned official archive/);
    assert.throws(() => resolve({ pins: { 'win32-x64': { ...pins['win32-x64'], binarySha256: staged.binarySha256 } } }), /signed pin/);
    // manifest의 archiveSha256도 핀과 같아야 한다
    fs.writeFileSync(manifestFile, JSON.stringify({ ...manifest, archiveSha256: 'd'.repeat(64) }));
    assert.throws(() => resolve({ required: false }), /not staged from the pinned/);
  });

  // 임시 desktop 루트: src(모티프 MCP 서버) · renderer · assets · 형제 packages/motif/src · 준비된 motif-node
  const desktopFixture = t => {
    const dir = tmpRoot(t);
    const root = path.join(dir, 'desktop');
    const write = (rel, text) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
    write('src/solio-motif-mcp-server.cjs', "'use strict';\n");
    write('src/main.cjs', "'use strict';\n");
    for (const name of ['index.html', 'launcher.mjs', 'launcher.css']) write('renderer/' + name, '/* synthetic */\n');
    write('assets/synthetic.txt', 'asset');
    const core = path.join(dir, 'packages', 'motif', 'src');
    fs.mkdirSync(core, { recursive: true });
    // GA10: MOTIF_CORE_REQUIRED 13파일(3단계 catalyst · edu-adapter · voice-vessel 포함). compiler.mjs는 아래에서 따로 쓴다
    for (const name of ['index.mjs', 'constants.mjs', 'gate.mjs', 'persona.mjs', 'ledger.mjs', 'explore.mjs', 'mcp-handler.mjs', 'sync.mjs', 'eval-phase0.mjs', 'catalyst.mjs', 'edu-adapter.mjs', 'voice-vessel.mjs']) {
      fs.writeFileSync(path.join(core, name), 'export {};\n');
    }
    fs.writeFileSync(path.join(core, 'compiler.mjs'), 'export const synthetic = 1;\n');
    const { file, pins } = writeArchive(path.join(dir, 'download'), winEntries());
    return { dir, root, core, file, pins };
  };

  test('Carbon C2 · GD1 · GE2: package.cjs prepare()가 합성 핀 아카이브로 검증(trust=archive)해 runtime.json(motifNodeSha256) · src/motif-core를 만들고 afterPack에서 motif-node를 직접 싣는다', t => {
    const f = desktopFixture(t);
    const motifNodeDir = path.join(f.root, '.stage', 'motif-node', 'win32-x64');
    runtimeTools.stageBundledNodeRuntime({ platform: 'win32', arch: 'x64', archivePath: f.file, destDir: motifNodeDir, pins: f.pins });
    // A2 · CA3: win32-x64 릴리스 prepare()는 숏폼 FFmpeg 준비 폴더 · 서명된 공식 핀 대조를 요구한다.
    // 이 시험은 motif-node가 주제라, 합성 숏폼 준비본을 두고 이 시험 동안만 서명된 핀을 그 해시로 바꾼다(끝나면 원복)
    {
      const ffDir = path.join(f.root, 'build', 'shortform-ffmpeg'), bytes = { 'ffmpeg.exe': 'MZ sf ffmpeg', 'ffprobe.exe': 'MZ sf ffprobe', 'LICENSE.txt': 'LGPL sf' };
      fs.mkdirSync(ffDir, { recursive: true });
      for (const [name, data] of Object.entries(bytes)) fs.writeFileSync(path.join(ffDir, name), data);
      const h = name => sha(Buffer.from(bytes[name]));
      fs.writeFileSync(path.join(ffDir, 'pin.json'), JSON.stringify({ ffmpeg: h('ffmpeg.exe'), ffprobe: h('ffprobe.exe'), licenses: ['LGPL', 'OpenH264'], platform: 'win32', arch: 'x64', licenseFiles: { 'LICENSE.txt': h('LICENSE.txt') } }));
      const key = require.resolve('../src/shortform-ffmpeg-pins.cjs');
      require(key);
      const mod = require.cache[key], original = mod.exports;
      mod.exports = { ...original, SHORTFORM_FFMPEG_ARCHIVE_PINS: { 'win32-x64': { file: 'ffmpeg-sf.zip', sha256: 'a'.repeat(64), ffmpegSha256: h('ffmpeg.exe'), ffprobeSha256: h('ffprobe.exe'), licenseFile: 'LICENSE.txt', licenseSha256: h('LICENSE.txt'), licenses: ['LGPL', 'OpenH264'] } } };
      t.after(() => { mod.exports = original; });
    }
    const releaseConfig = path.join(f.dir, 'release.json');
    fs.writeFileSync(releaseConfig, JSON.stringify({ version: 1, approved: true, releases: [] }));
    const pkg = require('../tools/package.cjs');
    const deps = { desktopRoot: f.root, verifyRenderer: () => {}, motifNodePins: f.pins };
    const options = { mode: 'release', platform: 'win32', arch: 'x64', releaseConfig };
    // GD1 · GE1: 아카이브 · 외부 핀 없이 릴리스(required)로 부르면 자체 매니페스트만으로는 거부한다
    assert.throws(() => pkg.prepare('platform', options, deps), /external reference/);
    const released = { ...options, motifNodeArchive: f.file };
    const config = pkg.prepare('platform', released, deps);
    const stage = config.directories.app;
    assert.ok(stage.startsWith(path.join(f.root, '.stage') + path.sep), stage);
    const runtime = JSON.parse(fs.readFileSync(path.join(stage, 'runtime.json'), 'utf8'));
    assert.equal(runtime.motifNodeSha256, sha(FAKE_EXE));
    assert.equal(runtimeTools.resolveMotifNodeBundle({ root: f.root, platform: 'win32', arch: 'x64', required: true, pins: f.pins, archivePath: f.file }).trust, 'archive');
    // GE2: motif-node는 extraResources로 넘기지 않는다(Windows .exe 자동 재서명 노출 차단)
    assert.equal(config.extraResources.some(r => r.to === 'motif-node'), false);
    assert.equal(fs.readFileSync(path.join(stage, 'src', 'motif-core', 'compiler.mjs'), 'utf8'), 'export const synthetic = 1;\n');
    assert.deepEqual(config.electronFuses, pkg.PLATFORM_FUSES);
    assert.ok(pkg.configFor('platform', { mode: 'release', platform: 'darwin', arch: 'arm64' }).mac.signIgnore.includes(runtimeTools.MOTIF_NODE_MAC_SIGN_IGNORE));
    assert.equal(runtimeTools.MOTIF_NODE_MAC_SIGN_IGNORE, '/Contents/Resources/motif-node/node$');
    assert.equal(pkg.parseOptions(['--platform=win32', '--arch=x64', '--motif-node-archive=a.zip']).motifNodeArchive, 'a.zip');
    // 공식 핀(주입 없음)으로는 합성 아카이브 · 합성 준비본이 통과하지 못한다
    const renamed = path.join(f.dir, 'other', WIN_ARCHIVE);
    fs.mkdirSync(path.dirname(renamed));
    fs.copyFileSync(f.file, renamed);
    assert.throws(() => pkg.prepare('platform', { ...options, motifNodeArchive: renamed }, { desktopRoot: f.root, verifyRenderer: () => {} }), /official|pinned/);

    // GC2 · CC1 · GE2: afterPack이 검증된 준비 폴더에서 산출물 resources/motif-node/로 직접 복사하고, afterSign · verifyBuilt가 다시 대조한다
    const guard = pkg.guardMotifNode(config, released);
    assert.equal(typeof config.afterPack, 'function');
    assert.equal(typeof config.afterSign, 'function');
    const appOutDir = path.join(f.dir, 'dist', 'win-unpacked');
    fs.mkdirSync(path.join(appOutDir, 'resources'), { recursive: true });
    const delivered = path.join(appOutDir, 'resources', 'motif-node', 'node.exe');
    return (async () => {
      assert.throws(() => guard.verifyBuilt(), /never checked/);
      await config.afterPack({ appOutDir });
      assert.deepEqual(fs.readFileSync(delivered), FAKE_EXE, 'afterPack이 동봉본을 직접 복사');
      assert.deepEqual(fs.readdirSync(path.dirname(delivered)).sort(), ['LICENSE', 'node.exe'], 'motif-node.json 등 다른 파일은 싣지 않는다');
      await config.afterSign({ appOutDir });
      assert.deepEqual(guard.verifyBuilt(), [delivered]);
      fs.appendFileSync(delivered, 'resigned');
      assert.throws(() => guard.verifyBuilt(), /Delivered motif-node binary hash mismatch/);
      await assert.rejects(config.afterSign({ appOutDir }), /Delivered motif-node binary hash mismatch/);
      // 준비 폴더가 그사이 바뀌었으면 복사하지 않고 멈춘다
      fs.appendFileSync(path.join(motifNodeDir, 'node.exe'), 'swapped');
      await assert.rejects(config.afterPack({ appOutDir }), /changed after staging/);
      // macOS 산출물 위치(서명 검증만 하는 기존 경로)
      const macOut = path.join(f.dir, 'dist', 'mac-arm64');
      const macRes = path.join(macOut, 'SYNK Platform.app', 'Contents', 'Resources', 'motif-node');
      fs.mkdirSync(macRes, { recursive: true });
      fs.writeFileSync(path.join(macRes, 'node'), FAKE_EXE, { mode: 0o755 });
      fs.writeFileSync(path.join(macRes, 'LICENSE'), 'MIT synthetic', { mode: 0o644 });
      assert.throws(() => runtimeTools.createDeliveredMotifNodeGuard({ platform: 'darwin', binarySha256: sha(FAKE_EXE) }), /LICENSE has no pinned digest/, 'GI1: LICENSE 해시 없이는 검증기를 만들지 않는다');
      const macGuard = runtimeTools.createDeliveredMotifNodeGuard({ platform: 'darwin', binarySha256: sha(FAKE_EXE), licenseSha256: sha(Buffer.from('MIT synthetic')) });
      await macGuard.afterSign({ appOutDir: macOut, packager: { appInfo: { productFilename: 'SYNK Platform' } } });
      assert.equal(macGuard.verifyBuilt().length, 1);
    })();
  });

  test('GE2 · GE5: macOS afterPack 복사는 실행 비트(0o755)를 보장하고, 실행 비트가 없는 동봉본은 거절한다', { skip: process.platform === 'win32' }, t => {
    const dir = tmpRoot(t);
    const source = path.join(dir, 'staged');
    fs.mkdirSync(source);
    fs.writeFileSync(path.join(source, 'node'), FAKE_EXE, { mode: 0o644 });
    fs.writeFileSync(path.join(source, 'LICENSE'), 'MIT synthetic', { mode: 0o644 });
    const licenseSha256 = sha(Buffer.from('MIT synthetic'));
    fs.writeFileSync(path.join(source, 'motif-node.json'), JSON.stringify({ licenseSha256 }));
    const appOutDir = path.join(dir, 'mac-arm64');
    fs.mkdirSync(path.join(appOutDir, 'SYNKPlatformPreview.app', 'Contents', 'Resources'), { recursive: true });
    const delivered = runtimeTools.deliverMotifNode({ appOutDir, platform: 'darwin', productFilename: 'SYNKPlatformPreview', sourceDir: source, binarySha256: sha(FAKE_EXE) });
    assert.equal(delivered, path.join(appOutDir, 'SYNKPlatformPreview.app', 'Contents', 'Resources', 'motif-node', 'node'));
    assert.equal(fs.statSync(delivered).mode & 0o777, 0o755);
    const resourcesDir = path.dirname(path.dirname(delivered));
    assert.equal(runtimeTools.verifyDeliveredMotifNode({ resourcesDir, platform: 'darwin', binarySha256: sha(FAKE_EXE), licenseSha256 }), delivered);
    // GE5: POSIX 호스트에서는 실행 비트가 빠지면 검증이 거부한다(Windows NTFS는 POSIX 0o111 비트 미지원)
    if (process.platform !== 'win32') {
      fs.chmodSync(delivered, 0o644);
      assert.throws(() => runtimeTools.verifyDeliveredMotifNode({ resourcesDir, platform: 'darwin', binarySha256: sha(FAKE_EXE), licenseSha256 }), /must be executable/);
    }
    // Windows 판정은 실행 비트를 보지 않는다(해시만 대조)
    const winRes = path.join(dir, 'win', 'resources');
    fs.mkdirSync(path.join(winRes, 'motif-node'), { recursive: true });
    fs.writeFileSync(path.join(winRes, 'motif-node', 'node.exe'), FAKE_EXE, { mode: 0o644 });
    fs.writeFileSync(path.join(winRes, 'motif-node', 'LICENSE'), 'MIT synthetic', { mode: 0o644 });
    assert.ok(runtimeTools.verifyDeliveredMotifNode({ resourcesDir: winRes, platform: 'win32', binarySha256: sha(FAKE_EXE), licenseSha256 }));
  });

  test('GE2 · GE3: build-platform-release는 motif-node를 extraResources로 넘기지 않고 afterPack에서 복사하며, 도구는 동결 배치(source/src)의 핀도 찾는다', t => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'tools', 'build-platform-release.cjs'), 'utf8');
    assert.equal(/to:'motif-node'/.test(source), false, 'extraResources에 motif-node 없음');
    assert.match(source, /deliverMotifNode\(\{appOutDir:context\.appOutDir/);
    assert.match(source, /const motifRuntime=\(\)=>require\('\.\/motif-node-runtime\.cjs'\)/);
    assert.equal(/^const \{[^}]*\}=require\('\.\/motif-node-runtime\.cjs'\)/m.test(source), false, '상단에서 즉시 불러오지 않는다');
    const pkgSource = fs.readFileSync(path.join(__dirname, '..', 'tools', 'package.cjs'), 'utf8');
    assert.equal(/to:'motif-node'/.test(pkgSource), false);
    // 통합 릴리스 동결 배치: unified/tools/motif-node-runtime.cjs + unified/source/src/motif-node-pins.cjs
    const dir = tmpRoot(t);
    const tools = path.join(dir, 'unified', 'tools');
    const src = path.join(dir, 'unified', 'source', 'src');
    fs.mkdirSync(tools, { recursive: true });
    fs.mkdirSync(src, { recursive: true });
    fs.copyFileSync(path.join(__dirname, '..', 'tools', 'motif-node-runtime.cjs'), path.join(tools, 'motif-node-runtime.cjs'));
    fs.copyFileSync(path.join(__dirname, '..', 'src', 'motif-node-pins.cjs'), path.join(src, 'motif-node-pins.cjs'));
    const run = require('node:child_process').spawnSync(process.execPath, ['-e', 'const m=require(process.argv[1]);process.stdout.write(String(typeof m.resolveMotifNodeBundle))', path.join(tools, 'motif-node-runtime.cjs')], { encoding: 'utf8', windowsHide: true });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, 'function');
    // build-platform-release.cjs만 따로 있어도 적재는 죽지 않는다
    const lone = path.join(dir, 'lone');
    fs.mkdirSync(lone);
    for (const name of ['build-platform-release.cjs', 'archive-verification.cjs', 'freeze-platform-release.cjs', 'source-hash.cjs']) fs.copyFileSync(path.join(__dirname, '..', 'tools', name), path.join(lone, name));
    const loaded = require('node:child_process').spawnSync(process.execPath, ['-e', 'require(process.argv[1]);process.stdout.write("ok")', path.join(lone, 'build-platform-release.cjs')], { encoding: 'utf8', windowsHide: true });
    assert.equal(loaded.status, 0, loaded.stderr);
  });

  test('GC2 · CC1: build-platform-release는 빌드 직후 전달된 motif-node 해시를 runtime.json · motifNode와 대조한다', t => {
    const dir = tmpRoot(t);
    const { verifyDeliveredRuntime } = require('../tools/build-platform-release.cjs');
    const resources = path.join(dir, 'resources');
    fs.mkdirSync(path.join(resources, 'motif-node'), { recursive: true });
    const delivered = path.join(resources, 'motif-node', 'node.exe');
    fs.writeFileSync(delivered, FAKE_EXE);
    fs.writeFileSync(path.join(resources, 'motif-node', 'LICENSE'), 'MIT synthetic');
    const runtimeFile = path.join(dir, 'runtime.json');
    const motifNode = { binarySha256: sha(FAKE_EXE), licenseSha256: sha(Buffer.from('MIT synthetic')) };
    fs.writeFileSync(runtimeFile, JSON.stringify({ motifNodeSha256: motifNode.binarySha256 }));
    assert.equal(verifyDeliveredRuntime({ resources, platform: 'win32', motifNode, runtimeFile }), delivered);
    fs.writeFileSync(delivered, Buffer.from('MZ re-signed'));
    assert.throws(() => verifyDeliveredRuntime({ resources, platform: 'win32', motifNode, runtimeFile }), /Delivered motif-node binary hash mismatch/);
    fs.writeFileSync(runtimeFile, JSON.stringify({ motifNodeSha256: 'e'.repeat(64) }));
    assert.throws(() => verifyDeliveredRuntime({ resources, platform: 'win32', motifNode, runtimeFile }), /runtime\.json motif-node pin differs/);
    fs.writeFileSync(runtimeFile, JSON.stringify({}));
    assert.throws(() => verifyDeliveredRuntime({ resources, platform: 'win32', motifNode: null, runtimeFile }), /not verified/, '동봉 안 한 판에 motif-node가 남아 있으면 멈춤');
    const source = fs.readFileSync(path.join(__dirname, '..', 'tools', 'build-platform-release.cjs'), 'utf8');
    assert.match(source, /verifyDeliveredRuntime\(\{resources,platform,motifNode,shortformFfmpeg,runtimeFile:path\.join\(stage,'runtime\.json'\)\}\);/);
    assert.match(source, /config\.mac\.signIgnore\.push\(MOTIF_NODE_MAC_SIGN_IGNORE\);/);
    assert.deepEqual(require('../tools/package.cjs').PLATFORM_FUSES, {
      runAsNode: false,
      enableNodeOptionsEnvironmentVariable: false,
      enableEmbeddedAsarIntegrityValidation: true,
      onlyLoadAppFromAsar: true,
    });
  });

  test('CC5 · Carbon C2: freeze()는 motif-core를 src/motif-core로 동결하고, MCP 서버가 있는데 코어가 없으면 멈춘다', t => {
    const { freeze } = require('../tools/freeze-platform-release.cjs');
    const definition = { schemaVersion: 1, product: 'platform', channel: 'preview', version: '0.4.4', releaseId: 'platform-preview-0.4.4', buildId: '20261014.1', manifestUrl: 'https://synk.im/desktop/releases/preview.json' };
    const f = desktopFixture(t);
    const output = path.join(f.dir, 'frozen');
    for(const name of ['main.cjs','program-root.cjs'])fs.copyFileSync(path.join(__dirname,'..','src',name),path.join(f.root,'src',name));
    const report = freeze({ source: f.root, output, definition });
    assert.equal(report.ok, true);
    assert.equal(fs.readFileSync(path.join(output, 'source', 'src', 'motif-core', 'compiler.mjs'), 'utf8'), 'export const synthetic = 1;\n');
    const contract = JSON.parse(fs.readFileSync(path.join(output, 'release-input.json'), 'utf8'));
    assert.ok(contract.sourceFiles.some(row => row.path === 'src/motif-core/compiler.mjs'));

    // GE6: 폴더가 비어 있지 않아도 핵심 파일(sync.mjs 등) 하나라도 없으면 멈춘다
    fs.rmSync(path.join(f.core, 'sync.mjs'));
    const partial = path.join(f.dir, 'frozen-partial');
    assert.throws(() => freeze({ source: f.root, output: partial, definition }), /missing sync\.mjs/);
    assert.equal(fs.existsSync(partial), false, '빠진 핵심 파일은 출력 폴더를 만들기 전에 거절');
    fs.rmSync(f.core, { recursive: true });
    const missing = path.join(f.dir, 'frozen-missing');
    assert.throws(() => freeze({ source: f.root, output: missing, definition }), /Motif core \(packages\/motif\/src\) is required/);
    assert.equal(fs.existsSync(missing), false, '실패한 동결은 출력 폴더를 남기지 않는다');
  });
}

// ---- 암호화 · 바인더 · 호스트 · 동기화 회귀(GA · GB · CA · CB · Carbon A/B) ----
{
  const { startStdioServer, verifyRunningNodeBinary } = require('../src/solio-motif-mcp-server.cjs');

  test('GA1 · GA4 · GA5 · GA6 · CA3: 멈춘 회전 재개 · 안전한 키링 교체 · NFC 암호 규칙 · 깨진 봉투 fail-closed · E2E 봉투 엄격 검증', async () => {
    const env = await makeTempEnv('synk-motif-p2-crypto-');
    try {
      const pr = motifCrypto.createKeyProtector({ keyProtector: fakeProtector() });
      const dir = path.join(env.root, 'c');
      const ring0 = await motifCrypto.loadOrCreateKeyring(dir, pr, env.root);
      const r1 = await motifCrypto.beginKeyRotation(dir, pr, env.root);
      assert.equal(r1.previous.kid, ring0.current.kid);
      // GA1: 커밋 전에 다시 시작해도 옛 키 A를 잃지 않고 미커밋 키링을 그대로 돌려준다
      const r2 = await motifCrypto.beginKeyRotation(dir, pr, env.root);
      assert.equal(r2.resumed, true);
      assert.equal(r2.current.kid, r1.current.kid);
      assert.equal(r2.previous.kid, ring0.current.kid);
      assert.equal((await motifCrypto.readKeyring(dir, pr)).previous.kid, ring0.current.kid);
      await motifCrypto.commitKeyRotation(dir, pr, env.root);

      // GA4: 봉인이 실패하면 옛 dek.enc가 그대로 남는다
      const before = fs.readFileSync(path.join(dir, 'dek.enc'));
      const broken = { available: true, policy: 'auto', seal() { throw Object.assign(new Error('x'), { code: 'SEAL_FAILED' }); }, unseal: pr.unseal };
      await assert.rejects(motifCrypto.shredKeyring(dir, broken, env.root));
      assert.deepEqual(fs.readFileSync(path.join(dir, 'dek.enc')), before, '실패한 파기는 키링을 지우지 않는다');
      const shred = await motifCrypto.shredKeyring(dir, pr, env.root);
      assert.notEqual(shred.current.kid, r1.current.kid);

      // GA5: NFC 정규화 뒤 코드포인트 수로 12자 이상 512자 이하
      const nfd = '가'.normalize('NFD').repeat(12); // 24 코드포인트지만 NFC로 12자
      assert.equal(motifCrypto.checkE2ePassphrase(nfd), null);
      assert.equal(motifCrypto.checkE2ePassphrase('가'.normalize('NFD').repeat(11)), 'E2E_PASSPHRASE_TOO_SHORT');
      assert.equal(motifCrypto.checkE2ePassphrase('😀'.repeat(512)), null);
      assert.equal(motifCrypto.checkE2ePassphrase('😀'.repeat(513)), 'E2E_PASSPHRASE_TOO_LONG');
      await assert.rejects(motifCrypto.deriveE2eSyncKey('a'.repeat(513), motifCrypto.newE2eSalt()), { code: 'E2E_PASSPHRASE_TOO_LONG' });

      // GA6 · CA2: 봉투 표식이 있는데 깨졌으면 평문으로 폴백하지 않는다
      const ctx = { subjectHash: 'sh', compartmentId: 'personal', fileKind: 'ledger' };
      const good = motifCrypto.encryptMotifContent('기억', shred.current, ctx);
      assert.throws(() => motifCrypto.decryptMotifContent(good.slice(0, 40), shred, ctx), { code: 'DECRYPT_FAILED' });
      const noIv = JSON.stringify({ ...JSON.parse(good), iv: undefined });
      assert.throws(() => motifCrypto.isEncryptedContent(noIv), { code: 'DECRYPT_FAILED' });
      assert.equal(motifCrypto.decryptMotifContent('{"kind":"plain"}\n', shred, ctx).wasPlaintext, true, '1차 평문은 그대로 읽는다');

      // CA3 · Carbon A4: E2E 봉투 엄격 검증과 오류 코드 분리
      const salt = motifCrypto.newE2eSalt();
      const key = await motifCrypto.deriveE2eSyncKey('연필 바다 고양이 2026', salt);
      const e2eCtx = { subjectHash: 'sh', compartmentId: 'personal', wipeEpoch: 2 };
      assert.throws(() => motifCrypto.sealE2eSyncPayload({ a: 1 }, key, salt, { ...e2eCtx, wipeEpoch: null }), { code: 'ENCRYPTION_CONTEXT_INVALID' });
      assert.throws(() => motifCrypto.sealE2eSyncPayload({ a: 1 }, key, salt, { ...e2eCtx, wipeEpoch: -1 }), { code: 'ENCRYPTION_CONTEXT_INVALID' });
      const sealed = motifCrypto.sealE2eSyncPayload({ a: 1 }, key, salt, e2eCtx);
      assert.deepEqual(motifCrypto.openE2eSyncPayload(sealed, key, e2eCtx), { a: 1 });
      const doc = JSON.parse(sealed);
      for (const bad of [{ alg: 'A128GCM' }, { kdf: { ...doc.kdf, alg: 'pbkdf2' } }, { kdf: { ...doc.kdf, N: 1.5 } }, { iv: 'AAAA' }, { tag: 'AAAA' }, { ct: '' }, { kdf: { ...doc.kdf, salt: 'AAAA' } }]) {
        assert.throws(() => motifCrypto.readE2eEnvelope(JSON.stringify({ ...doc, ...bad })), { code: 'E2E_ENVELOPE_INVALID' });
      }
      assert.throws(() => motifCrypto.openE2eSyncPayload(sealed, key, { ...e2eCtx, wipeEpoch: 3 }), { code: 'E2E_ENVELOPE_INVALID' });
      const other = await motifCrypto.deriveE2eSyncKey('다른 복구 암호입니다요', salt);
      assert.throws(() => motifCrypto.openE2eSyncPayload(sealed, other, e2eCtx), { code: 'E2E_PASSPHRASE_REQUIRED' });
    } finally {
      await env.cleanup();
    }
  });

  test('GA3 · GA2 · Carbon A5: 동봉 Node 해시는 매번 다시 읽고, MCP 서버는 넘겨받은 핀과 자기 실행 파일이 다르면 기동하지 않는다', async () => {
    const env = await makeTempEnv('synk-motif-p2-pin-');
    try {
      const dir = path.join(env.root, 'motif-node');
      fs.mkdirSync(dir, { mode: 0o755 });
      if (process.platform !== 'win32') fs.chmodSync(dir, 0o755);
      const bin = path.join(dir, process.platform === 'win32' ? 'node.exe' : 'node');
      fs.writeFileSync(bin, Buffer.from('original-binary-bytes'), { mode: 0o755 });
      if (process.platform !== 'win32') fs.chmodSync(bin, 0o755);
      const pin = sha256File(bin);
      assert.equal(verifyBundledNodeBinary(dir, { expectedBinarySha256: pin }).ok, true);
      const st = fs.statSync(bin);
      fs.writeFileSync(bin, Buffer.from('tampered-binary-bytes')); // 같은 크기
      fs.utimesSync(bin, st.atime, st.mtime); // 같은 수정 시각
      assert.equal(verifyBundledNodeBinary(dir, { expectedBinarySha256: pin }).code, 'MOTIF_NODE_HASH_MISMATCH', '캐시로 변조를 놓치지 않는다');

      // GA2: bundled 실행이면 바인더가 핀을 env로 넘긴다
      const goodPin = sha256File(bin);
      const entry = binder.buildServerEntry({ storeDir: env.root, token: 'smtf_x', resourcesPath: env.root, motifNodeSha256: goodPin, env: { PATH: '' } });
      assert.equal(entry.env.SYNK_MOTIF_NODE_SHA256, goodPin);
      assert.equal(entry.command, bin);
      const sys = binder.buildServerEntry({ storeDir: env.root, token: 'smtf_x' });
      assert.equal(sys.env.SYNK_MOTIF_NODE_SHA256, undefined, '시스템 Node에는 핀을 넘기지 않는다');
      assert.equal(verifyRunningNodeBinary({ env: { SYNK_MOTIF_NODE_SHA256: goodPin }, execPath: bin }).ok, true);
      // P1-1: 동봉 motif-node 경로로 떠 있는데 핀이 비어 있으면 fail-closed, 시스템 Node는 핀 없이 통과
      assert.equal(verifyRunningNodeBinary({ env: {}, execPath: bin }).code, 'MOTIF_NODE_HASH_MISMATCH');
      assert.equal(verifyRunningNodeBinary({ env: { SYNK_MOTIF_NODE_SHA256: '' }, execPath: bin }).code, 'MOTIF_NODE_HASH_MISMATCH');
      assert.equal(verifyRunningNodeBinary({ env: {}, execPath: path.join(env.root, 'system-bin', 'node') }).checked, false);
      await assert.rejects(
        startStdioServer({ storeDir: env.root, rawToken: 'smtf_x', env: {}, execPath: bin, stderr: { write: () => {} } }),
        { code: 'MOTIF_NODE_HASH_MISMATCH' },
      );
      let errText = '';
      await assert.rejects(
        startStdioServer({ storeDir: env.root, rawToken: 'smtf_x', env: { SYNK_MOTIF_NODE_SHA256: pin }, execPath: bin, stderr: { write: s => { errText += s; } } }),
        { code: 'MOTIF_NODE_HASH_MISMATCH' },
      );
      assert.match(errText, /MOTIF_NODE_HASH_MISMATCH/);
    } finally {
      await env.cleanup();
    }
  });

  test('Carbon B1 · CC4 · GB12 · GB11: 빈 칸 레거시 토큰 폐기, unbind 뒤 wrapped_dek 0건 · 원문 토큰 복호화 불가 · DEK 자동 회전, 연결 중 키가 바뀌면 다시 발급', async () => {
    const env = await makeTempEnv('synk-motif-p2-bind-');
    const userId = 'user-bind';
    try {
      const prot = fakeProtector();
      const sh = subjectHashOf(userId);
      // Carbon B1: 아직 폴더가 없는 회사 칸에 래핑 DEK 없는 1차 토큰이 남아 있다
      const storeDir = path.join(env.userData, 'motif');
      fs.mkdirSync(storeDir, { recursive: true });
      fs.writeFileSync(path.join(storeDir, 'tokens.json'), JSON.stringify({ tokens: [{ token_id: 'tok-legacy01', token_sha256: 'x', subject_hash: sh, compartment_id: 'company', host_id: 'codex', wipe_epoch: 0, revoked_at: null }] }));
      const motif = makeMotif(env, { userId, keyProtector: prot });
      await motif.selectCategory({ categoryId: 'work_chief' });
      await motif.declareCore({ slotKey: 'answer_length', value: '연결 전 기억' });
      const legacy = JSON.parse(fs.readFileSync(path.join(storeDir, 'tokens.json'), 'utf8')).tokens.find(t => t.token_id === 'tok-legacy01');
      assert.ok(legacy.revoked_at, '빈 칸의 레거시 토큰도 즉시 폐기');
      assert.equal(legacy.revoke_reason, 'ENCRYPTION_UPGRADE_REBIND');

      // GB11: 설정 파일을 쓰는 사이 키가 회전돼 첫 토큰이 죽으면 다시 발급해 살아 있는 토큰으로 끝낸다
      const original = binder.bindMcpHost;
      let calls = 0;
      binder.bindMcpHost = async (...args) => {
        const r = await original(...args);
        if (++calls === 1) await motif.rotateEncryptionKey({ compartmentId: 'personal' });
        return r;
      };
      let bound;
      try { bound = await motif.bindMcp({ hostId: 'claude_cli' }); } finally { binder.bindMcpHost = original; }
      assert.equal(bound.ok, true);
      assert.equal(calls, 2, '죽은 토큰을 두고 한 번 더 발급');
      const entry = (await binder.readBoundEntry('claude_cli', hostOpts(env))).entry;
      assert.equal((await callTool(entry, 'get_motif_brief', { intent_enum: 'work_biz', task_summary: '연결 확인' })).isError, false, '설정 파일의 토큰이 살아 있다');
      const kidBefore = (await motif.snapshot()).encryption.kid;

      // CC4 · GB12
      const rawToken = entry.env.SYNK_MOTIF_TOKEN;
      const live = JSON.parse(fs.readFileSync(path.join(storeDir, 'tokens.json'), 'utf8')).tokens.find(t => !t.revoked_at && t.host_id === 'claude_cli');
      const wrappedCopy = live.wrapped_dek;
      const un = await motif.unbindMcp({ hostId: 'claude_cli' });
      assert.equal(un.ok, true);
      assert.equal(un.encryption.status, 'os_solo');
      assert.notEqual(un.encryption.kid, kidBefore, '마지막 로컬 연결이 풀리면 DEK를 새로 발급');
      assert.equal(un.universal_core.answer_length.value, '연결 전 기억');
      const tokensText = fs.readFileSync(path.join(storeDir, 'tokens.json'), 'utf8');
      assert.equal(JSON.parse(tokensText).tokens.filter(t => t.wrapped_dek).length, 0, 'wrapped_dek 0건');
      assert.equal(tokensText.includes(wrappedCopy.ct), false);
      assert.throws(() => motifCrypto.unwrapDekWithToken({ rawToken, tokenId: live.token_id, subjectHash: sh, compartmentId: 'personal', wrapped: undefined }), { code: 'UNWRAP_FAILED' });
      // 해제 전에 빼 둔 래핑 DEK를 원문 토큰으로 풀어도 새 kid 원장은 열리지 않는다
      const oldKey = motifCrypto.unwrapDekWithToken({ rawToken, tokenId: live.token_id, subjectHash: sh, compartmentId: 'personal', wrapped: wrappedCopy });
      const ledgerRaw = fs.readFileSync(path.join(cDir(motif, userId), 'ledger.jsonl'), 'utf8');
      assert.throws(() => motifCrypto.decryptMotifContent(ledgerRaw, oldKey, { subjectHash: sh, compartmentId: 'personal', fileKind: 'ledger' }), { code: 'DECRYPT_FAILED' });
      assert.equal((await callTool(entry, 'get_motif_brief', { intent_enum: 'work_biz', task_summary: '해제 뒤' })).isError, true, '해제 뒤 MCP 실행 실패');
      motif.dispose();
    } finally {
      await env.cleanup();
    }
  });

  test('GB1 · CB5: 확정 파기 도중 멈춘 칸은 다음 조회에서 파기를 마저 끝내고 원격 파기 예약을 먼저 남긴다', async () => {
    const env = await makeTempEnv('synk-motif-p2-wiperesume-');
    const userId = 'user-wipe-resume';
    try {
      const prot = fakeProtector();
      const pr = motifCrypto.createKeyProtector({ keyProtector: prot });
      const motif = makeMotif(env, { userId, keyProtector: prot });
      await motif.selectCategory({ categoryId: 'work_chief' });
      await motif.declareCore({ slotKey: 'answer_length', value: '지워져야 할 기억' });
      motif.dispose();
      const dir = cDir(motif, userId);
      // 크래시 흉내: 표식과 새 키 키링(옛 키 previous)만 남기고 멈췄다
      const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
      const wipeId = crypto.randomUUID();
      fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ ...meta, wipe_in_progress: { target_wipe_epoch: 1, storage_frozen_under_14: false, wipe_id: wipeId, from_remote: null } }));
      fs.writeFileSync(path.join(dir, 'sync.json'), JSON.stringify({ v: 1, enabled: false, revision: 3, pending_remote_wipe: { wipeId, targetWipeEpoch: 1, cascadeCompanyFromPersonal: true }, last_wipe_id: wipeId }));
      await motifCrypto.beginWipeRotation(dir, pr, motif.storeDir);

      const rebooted = makeMotif(env, { userId, keyProtector: prot });
      const snap = await rebooted.snapshot();
      assert.equal(snap.ok, true);
      assert.deepEqual(snap.universal_core, {});
      assert.equal(snap.wipe_epoch, 1);
      const after = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
      assert.equal(after.wipe_in_progress, undefined);
      assert.equal((await motifCrypto.readKeyring(dir, pr)).previous, null, '옛 키 파기 완료');
      const sdoc = JSON.parse(fs.readFileSync(path.join(dir, 'sync.json'), 'utf8'));
      assert.equal(sdoc.pending_remote_wipe.wipeId, wipeId, '같은 원격 파기 예약 유지(중복 발급 없음)');
      assert.equal(snap.remote_mcp.blocked_reason, 'locked', 'Fable F5: 원격 파기 대기 중에는 잠금 안내');
      assert.equal(fs.existsSync(path.join(dir, 'state.json')) ? fs.readFileSync(path.join(dir, 'state.json'), 'utf8').includes('지워져야') : false, false);
      rebooted.dispose();
    } finally {
      await env.cleanup();
    }
  });

  function flakyFetch() {
    const ctl = { failPost: null, failAll: false, rejectPost: null };
    const fetcher = async (url, init = {}) => {
      const u = String(url);
      if (ctl.failAll || (ctl.failPost && (init.method || 'GET') === 'POST' && u.includes(ctl.failPost))) throw new TypeError('network down');
      // 서버가 요청을 받고 커밋하지 않은 채 분명히 거절한 경우(응답 유실 NETWORK와 구별)
      if (ctl.rejectPost && (init.method || 'GET') === 'POST' && u.includes(ctl.rejectPost)) {
        return new Response(JSON.stringify({ ok: false, code: 'PAYLOAD_TOO_LARGE' }), { status: 413, headers: { 'Content-Type': 'application/json' } });
      }
      return globalThis.fetch(url, init);
    };
    return { ctl, fetcher };
  }

  test('실제 HTTP: GB3 · CB1 · CB2 · GB7 · GC4 · GC5 · Fable F1 · GB10 · Carbon B4 · GB4 · CB7', async t => {
    const srv = await startCompanyServer(t);
    const envs = await Promise.all(['a', 'b', 'c'].map(n => makeTempEnv(`synk-motif-p2-h${n}-`)));
    t.after(() => Promise.all(envs.map(e => e.cleanup())));
    const account = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: ALICE, is_adult_verified: true } };
    const fa = flakyFetch();
    const fb = flakyFetch();
    const fc = flakyFetch();
    const mk = (env, f, prot = fakeProtector()) => makeMotif(env, { auth: account, getAccessToken: async () => 'tok-alice', fetcher: f.fetcher, syncBaseUrl: srv.baseUrl, keyProtector: prot });
    const protA = fakeProtector();
    const A = mk(envs[0], fa, protA);
    const B = mk(envs[1], fb);
    t.after(() => { A.dispose(); B.dispose(); });

    // GC4: 선언이 원장에 실제로 저장되고, 민감 원사실은 서버로 가지 않는다
    await A.selectCategory({ categoryId: 'work_chief' });
    const dc = await A.declareCore({ slotKey: 'forbid_list', value: '이혼 얘기 금지' });
    assert.equal(dc.ok, true);
    {
      const pDir = path.join(A.storeDir, subjectHashOf(ALICE), 'personal');
      const ring = await motifCrypto.readKeyring(pDir, motifCrypto.createKeyProtector({ keyProtector: protA }));
      const ledger = motifCrypto.decryptMotifContent(fs.readFileSync(path.join(pDir, 'ledger.jsonl'), 'utf8'), ring, { subjectHash: subjectHashOf(ALICE), compartmentId: 'personal', fileKind: 'ledger' }).plaintext;
      assert.ok(ledger.split('\n').some(l => l.includes('"core_declared"') && l.includes('이혼 얘기 금지')), '원장에 실제로 저장');
    }
    await A.declareCore({ slotKey: 'answer_length', value: '핵심 세 줄' });
    await A.setCompanySync({ enabled: true });

    const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
    // GB1(구 GB3 갱신): 회사 칸만 동기화한 상태에서 개인 칸을 파기하면 개인 칸 원격 파기는 예약하지 않는다
    // (한 번도 동기화하지 않은 개인 칸이 다른 PC의 개인 정본을 지우지 않는다). 회사 사본은 로컬에서 지우고 회사 칸 동기화로 맞춘다
    await A.setCloudSync({ enabled: true, compartmentId: 'company' });
    assert.equal((await A.syncNow({ compartmentId: 'company' })).ok, true);
    assert.equal((await srv.get('company')).status, 'active');
    assert.match(JSON.stringify((await srv.get('company')).bundle || {}), /핵심 세 줄/, '파기 전 회사 칸 서버에 개인 연동 사본이 있다');
    await A.requestWipe({ compartmentId: 'personal' });
    const fin = await A.finalizeWipe({ compartmentId: 'personal' });
    assert.equal(fin.remote_wipe.ok, true, JSON.stringify(fin.remote_wipe));
    assert.equal(fin.remote_wipe.skipped, true, 'GB1: 개인 칸 원격 파기 예약 없음');
    assert.equal(readJson(path.join(A.storeDir, subjectHashOf(ALICE), 'personal', 'sync.json')).pending_remote_wipe, null);
    assert.equal((await srv.get('personal')).status, 'empty', 'GB1: 서버 개인 칸은 건드리지 않는다');
    assert.equal(readJson(path.join(A.storeDir, subjectHashOf(ALICE), 'personal', 'meta.json')).pending_company_wipe_cascade, undefined, 'GB5: 회사 사본 정리가 끝나 표식이 지워졌다');
    assert.equal((await A.syncNow({ compartmentId: 'company' })).ok, true);
    assert.doesNotMatch(JSON.stringify((await srv.get('company')).bundle || {}), /핵심 세 줄/, '회사 칸 동기화로 서버 회사 사본도 지워진다');

    // 개인 칸 동기화 켜기 + 파기 뒤 새 기억
    await A.declareCore({ slotKey: 'answer_length', value: '파기 뒤 기억' });
    await A.setCloudSync({ enabled: true, compartmentId: 'personal' });
    const a1 = await A.syncNow({ compartmentId: 'personal' });
    assert.equal(a1.ok, true, JSON.stringify(a1.sync_result || a1.code));
    assert.doesNotMatch(JSON.stringify(await srv.get('personal')), /이혼/, 'GC4: 서버 응답에 민감 원사실 없음');

    // Fable F1: A가 발급한 원격 연결이 B의 동기화 뒤 B 목록에 나타난다
    const issued = await A.manageRemoteMcp({ action: 'issue', label: 'gemini_web', compartmentId: 'personal' });
    assert.equal(issued.ok, true, JSON.stringify(issued.code));
    await B.setCloudSync({ enabled: true, compartmentId: 'personal' });
    const b1 = await B.syncNow({ compartmentId: 'personal' });
    assert.equal(b1.ok, true, JSON.stringify(b1.sync_result || b1.code));
    assert.equal(b1.remote_mcp.items.length, 1, '다른 기기 발급 목록 반영');
    await A.manageRemoteMcp({ action: 'revoke', all: true, compartmentId: 'personal' });
    assert.equal((await B.manageRemoteMcp({ action: 'list', compartmentId: 'personal' })).remote_mcp.items.length, 0, '다른 기기 폐기 반영');

    // CB1 · GC1 · GG1: B가 오프라인으로 확정 파기(전송 실패) → 그사이 A가 같은 세대로 파기 · 재활성화 →
    // B는 세대를 올려 A의 신세대 기억을 지우지 않고 보류 파기를 superseded로 정리한 뒤 최신 세대를 받는다
    fb.ctl.failAll = true;
    await B.requestWipe({ compartmentId: 'personal' });
    const bFin = await B.finalizeWipe({ compartmentId: 'personal' });
    assert.equal(bFin.remote_wipe.ok, false);
    const bLocked = await B.snapshot({ compartmentId: 'personal' });
    assert.equal(bLocked.sync_state.pending_remote_wipe, true);
    assert.equal(bLocked.remote_mcp.blocked_reason, 'locked');
    assert.equal((await B.manageRemoteMcp({ action: 'issue', label: 'claude_web', compartmentId: 'personal' })).code, 'WIPE_PENDING', 'GB7');
    await A.requestWipe({ compartmentId: 'personal' });
    await A.finalizeWipe({ compartmentId: 'personal' });
    await A.declareCore({ slotKey: 'answer_length', value: 'A의 새 기억' });
    assert.equal((await A.syncNow({ compartmentId: 'personal' })).ok, true);
    const aActive = await srv.get('personal');
    assert.equal(aActive.status, 'active');
    // CB1: 동기화를 꺼 둔 상태에서도 다음 동기화 시도가 보류 파기를 먼저 보낸다
    await B.setCloudSync({ enabled: false, compartmentId: 'personal' });
    fb.ctl.failAll = false;
    const bOff = await B.syncNow({ compartmentId: 'personal' });
    assert.equal(bOff.code, 'SYNC_DISABLED');
    const kept = await srv.get('personal');
    assert.equal(kept.status, 'active', 'GG1: 같은 세대에서 이미 끝난 파기 뒤의 신세대 기억을 지우지 않는다');
    assert.equal(kept.wipeEpoch, aActive.wipeEpoch, 'GG1: 파기 세대를 더 올리지 않는다');
    assert.match(JSON.stringify(kept.bundle || {}), /A의 새 기억/);
    const bSyncDoc = readJson(path.join(B.storeDir, subjectHashOf(ALICE), 'personal', 'sync.json'));
    assert.equal(bSyncDoc.pending_remote_wipe, null, '보류 파기는 superseded로 정리');
    const aAfter = await A.syncNow({ compartmentId: 'personal' });
    assert.equal(aAfter.ok, true);
    assert.equal(aAfter.universal_core.answer_length?.value, 'A의 새 기억', 'A의 신세대 기억 유지');
    await B.setCloudSync({ enabled: true, compartmentId: 'personal' });
    const bPulled = await B.syncNow({ compartmentId: 'personal' });
    assert.equal(bPulled.ok, true, JSON.stringify(bPulled.sync_result || bPulled.code));
    assert.equal(bPulled.universal_core.answer_length?.value, 'A의 새 기억', 'B는 다음 pull로 최신 세대를 받는다');
    await B.setCloudSync({ enabled: false, compartmentId: 'personal' });

    // GC5: 파기 이후 새 원격 연결이 살아 있다가 E2E 전환으로 실제 폐기된다
    await A.declareCore({ slotKey: 'answer_length', value: 'E2E 전 기억' });
    assert.equal((await A.syncNow({ compartmentId: 'personal' })).ok, true);
    const issued2 = await A.manageRemoteMcp({ action: 'issue', label: 'claude_web', compartmentId: 'personal' });
    assert.equal(issued2.ok, true, JSON.stringify(issued2.code));
    const alive = await srv.mcp(issued2.remote_issued.clientSecret, 'get_motif_brief', { intent_enum: 'work_biz', task_summary: '확인' });
    assert.equal(alive.status, 200);
    assert.equal(alive.data.result.isError, false, JSON.stringify(alive.data));

    // GB10 · Fable F2 · GC6: 서버가 분명히 거절하면(비커밋) 키 캐시 · 모드 · 원격 목록을 모두 되돌린다
    const aDir = path.join(A.storeDir, subjectHashOf(ALICE), 'personal');
    fa.ctl.rejectPost = '/sync';
    const failed = await A.enableE2eSync({ passphrase: '연필 바다 고양이 2026', compartmentId: 'personal' });
    fa.ctl.rejectPost = null;
    assert.equal(failed.ok, false);
    assert.equal(failed.sync_result?.code || failed.code, 'PAYLOAD_TOO_LARGE');
    assert.equal(failed.encryption.e2e_enabled, false);
    assert.equal(failed.remote_mcp.items.length, 1, '실패하면 원격 목록도 그대로');
    assert.equal(fs.existsSync(path.join(aDir, 'e2e-sync.key.enc')), false, '키 캐시 롤백');
    const sdocFailed = JSON.parse(fs.readFileSync(path.join(aDir, 'sync.json'), 'utf8'));
    assert.equal(sdocFailed.mode, 'server_encrypted');
    assert.equal(sdocFailed.pending_mode_change, null);
    assert.equal((await srv.mcp(issued2.remote_issued.clientSecret, 'get_motif_brief', { intent_enum: 'work_biz', task_summary: '아직' })).data.result.isError, false);

    const on = await A.enableE2eSync({ passphrase: '연필 바다 고양이 2026', compartmentId: 'personal' });
    assert.equal(on.ok, true, JSON.stringify(on.sync_result || on.code));
    assert.equal((await srv.get('personal')).mode, 'client_sealed');
    const dead = await srv.mcp(issued2.remote_issued.clientSecret, 'get_motif_brief', { intent_enum: 'work_biz', task_summary: '폐기 뒤' });
    assert.ok(dead.status !== 200 || dead.data?.result?.isError === true || dead.data?.error, 'E2E 전환은 원격 자격을 실제로 폐기');

    // Carbon B3: 같은 칸에서 복구 암호를 바꾸면 옛 키로 열어 새 키 · 솔트로 다시 봉인한다
    const oldSalt = JSON.parse((await srv.get('personal')).clientCiphertext).kdf.salt;
    const rekey = await A.enableE2eSync({ passphrase: '새로운 복구 암호 2027년', compartmentId: 'personal' });
    assert.equal(rekey.ok, true, JSON.stringify(rekey.sync_result || rekey.code));
    const resealed = await srv.get('personal');
    assert.notEqual(JSON.parse(resealed.clientCiphertext).kdf.salt, oldSalt, '새 솔트로 재봉인');
    assert.equal((await B.unlockE2eSync({ passphrase: '새로운 복구 암호 2027년', compartmentId: 'personal' })).ok, true);

    // Carbon B4 · GB10: 동기화를 끈 상태에서 E2E를 끄면 키 캐시를 남기고 끄기 예약만 둔다
    await A.setCloudSync({ enabled: false, compartmentId: 'personal' });
    const offWhileDisabled = await A.disableE2eSync({ compartmentId: 'personal' });
    assert.equal(offWhileDisabled.ok, true);
    assert.equal(fs.existsSync(path.join(aDir, 'e2e-sync.key.enc')), true, '서버 반영 전에는 키 캐시를 지우지 않는다');
    assert.equal(JSON.parse(fs.readFileSync(path.join(aDir, 'sync.json'), 'utf8')).pending_mode_change, 'disable_e2e');
    await A.setCloudSync({ enabled: true, compartmentId: 'personal' });
    const offSynced = await A.syncNow({ compartmentId: 'personal' });
    assert.equal(offSynced.ok, true, JSON.stringify(offSynced.sync_result || offSynced.code));
    assert.equal((await srv.get('personal')).mode, 'server_encrypted');
    assert.equal(fs.existsSync(path.join(aDir, 'e2e-sync.key.enc')), false, '서버 반영 뒤에 키 캐시 삭제');

    // GB4: 연쇄 삭제 대기열은 200건으로 잘리지 않고 나눠 보낸 뒤에만 비운다
    const ids = Array.from({ length: 450 }, (_, i) => `ev-cascade-${i}`);
    const sdocNow = JSON.parse(fs.readFileSync(path.join(aDir, 'sync.json'), 'utf8'));
    fs.writeFileSync(path.join(aDir, 'sync.json'), JSON.stringify({ ...sdocNow, pending_cascade_ids: ids }));
    const chunked = await A.syncNow({ compartmentId: 'personal' });
    assert.equal(chunked.ok, true, JSON.stringify(chunked.sync_result || chunked.code));
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(aDir, 'sync.json'), 'utf8')).pending_cascade_ids, []);
    const known = (await srv.get('company')).personalDeletedSourceEventIds || [];
    assert.ok(ids.every(id => known.includes(id)), '450건 모두 서버에 전달');

    // CB7: 동기화를 켜기 전 이 기기에서만 파기했던 C는 서버(다른 PC 기억)를 지우지 않고 에포크를 맞춰 합친다
    const srv2 = await startCompanyServer(t);
    const envD = await makeTempEnv('synk-motif-p2-hd-');
    t.after(() => envD.cleanup());
    const mk2 = env => makeMotif(env, { auth: account, getAccessToken: async () => 'tok-alice', fetcher: globalThis.fetch.bind(globalThis), syncBaseUrl: srv2.baseUrl, keyProtector: fakeProtector() });
    const D = mk2(envD);
    const C = mk2(envs[2]);
    t.after(() => { C.dispose(); D.dispose(); });
    await D.selectCategory({ categoryId: 'work_chief' });
    await D.declareCore({ slotKey: 'answer_length', value: 'D가 올린 기억' });
    await D.setCloudSync({ enabled: true, compartmentId: 'personal' });
    assert.equal((await D.syncNow({ compartmentId: 'personal' })).ok, true);
    await C.selectCategory({ categoryId: 'work_chief' });
    await C.requestWipe({ compartmentId: 'personal' });
    await C.finalizeWipe({ compartmentId: 'personal' });
    await C.finalizeWipe({ compartmentId: 'personal' }).catch(() => {});
    await C.declareCore({ slotKey: 'conclusion_order', value: 'C 로컬 기억' });
    const serverBefore = await srv2.get('personal');
    assert.equal((await C.snapshot({ compartmentId: 'personal' })).wipe_epoch, 1, 'C는 로컬에서만 파기');
    await C.setCloudSync({ enabled: true, compartmentId: 'personal' });
    const c1 = await C.syncNow({ compartmentId: 'personal' });
    assert.equal(c1.ok, true, JSON.stringify(c1.sync_result || c1.code));
    const serverAfter = await srv2.get('personal');
    assert.match(JSON.stringify(serverAfter.bundle), /D가 올린 기억/, '다른 PC 기억 보존');
    assert.equal(c1.universal_core.answer_length.value, 'D가 올린 기억');
    assert.equal(serverAfter.wipeEpoch, serverBefore.wipeEpoch, '서버를 파기하지 않는다');
    assert.equal(serverAfter.status, 'active');
    assert.equal(c1.universal_core.conclusion_order.value, 'C 로컬 기억');
    assert.equal(c1.wipe_epoch, serverBefore.wipeEpoch);
  });
}

// ---- Fable 5.2 설계 검토 보완 회귀(바인더 핀 전달 · 재연결 판정 · DEK 회전 공통 불변식 · E2E 옛 키 봉인 보관) ----
{
  function makeBundledNode(root, bytes) {
    const dir = path.join(root, 'motif-node');
    fs.mkdirSync(dir, { recursive: true });
    const bin = path.join(dir, process.platform === 'win32' ? 'node.exe' : 'node');
    fs.writeFileSync(bin, Buffer.from(bytes), { mode: 0o755 });
    return { dir, bin, pin: sha256File(bin) };
  }

  test('Fable P1-1 · P1-2: Codex config.toml에 SYNK_MOTIF_NODE_SHA256까지 기록하고, 앱 업데이트로 동봉 핀 · 명령이 바뀌면 재연결 필요로 판정한다', async () => {
    const env = await makeTempEnv('synk-motif-p2-tomlpin-');
    const userId = 'user-tomlpin';
    try {
      const resRoot = path.join(env.root, 'resources');
      const first = makeBundledNode(resRoot, 'bundled-node-v1');

      // renderTomlEntry는 env 전체를 순회한다(하드코딩 3개가 아님)
      const toml = binder.renderTomlEntry({ command: first.bin, args: ['srv.cjs'], env: { SYNK_MOTIF_STORE_DIR: '/s', SYNK_MOTIF_TOKEN: 'smtf_t', SYNK_MOTIF_NODE_SHA256: first.pin } });
      assert.match(toml, new RegExp(`SYNK_MOTIF_NODE_SHA256 = "${first.pin}"`));
      assert.match(toml, /SYNK_MOTIF_TOKEN = "smtf_t"/);

      const prot = fakeProtector();
      const motif = makeMotif(env, { userId, keyProtector: prot, resourcesPath: resRoot, motifNodeSha256: first.pin });
      await motif.selectCategory({ categoryId: 'work_chief' });
      const bound = await motif.bindMcp({ hostId: 'codex' });
      assert.equal(bound.ok, true, JSON.stringify(bound.code));
      const entry = (await binder.readBoundEntry('codex', hostOpts(env))).entry;
      assert.equal(entry.command, first.bin);
      assert.equal(entry.env.SYNK_MOTIF_NODE_SHA256, first.pin, 'Codex 설정에도 핀이 빠짐없이 전달');
      assert.equal(bound.hosts.find(h => h.id === 'codex').status, 'connected');
      motif.dispose();

      // 앱 업데이트: 동봉 런타임 바이트(핀)가 바뀌었다. 설정 파일의 옛 핀으로는 MCP 서버가 기동하지 않으므로 재연결 필요
      fs.writeFileSync(first.bin, Buffer.from('bundled-node-v2-updated'));
      const newPin = sha256File(first.bin);
      const sh = subjectHashOf(userId);
      const readTokens = () => JSON.parse(fs.readFileSync(path.join(env.userData, 'motif', 'tokens.json'), 'utf8')).tokens;
      const inspect = runnerOpts => binder.inspectHostStatuses({ tokens: readTokens(), subjectHash: sh, compartmentId: 'personal', wipeEpoch: 0, envOpts: hostOpts(env), runnerOpts });
      const stale = (await inspect({ resourcesPath: resRoot, motifNodeSha256: newPin })).find(h => h.id === 'codex');
      assert.equal(stale.status, 'needs_rebind', '설정의 SYNK_MOTIF_NODE_SHA256이 현재 동봉 핀과 다르다');
      assert.equal(stale.statusLabel, '재연결 필요');

      // 설치 경로가 바뀐 업데이트(같은 핀 · 다른 command)도 재연결 필요
      fs.writeFileSync(first.bin, Buffer.from('bundled-node-v1'));
      const moved = makeBundledNode(path.join(env.root, 'resources-new'), 'bundled-node-v1');
      assert.equal(moved.pin, first.pin);
      assert.equal((await inspect({ resourcesPath: resRoot, motifNodeSha256: first.pin })).find(h => h.id === 'codex').status, 'connected', '핀 · 명령이 같으면 연결됨');
      assert.equal((await inspect({ resourcesPath: path.join(env.root, 'resources-new'), motifNodeSha256: first.pin })).find(h => h.id === 'codex').status, 'needs_rebind');

      // 데스크톱 스냅샷도 같은 판정을 싣는다
      fs.writeFileSync(first.bin, Buffer.from('bundled-node-v2-updated'));
      const updated = makeMotif(env, { userId, keyProtector: prot, resourcesPath: resRoot, motifNodeSha256: newPin });
      const snapAfterUpdate = await updated.snapshot();
      assert.equal(snapAfterUpdate.hosts.find(h => h.id === 'codex').status, 'needs_rebind');
      const rebound = await updated.bindMcp({ hostId: 'codex' });
      assert.equal(rebound.hosts.find(h => h.id === 'codex').status, 'connected', '다시 연결하면 새 핀으로 정상');
      assert.equal((await binder.readBoundEntry('codex', hostOpts(env))).entry.env.SYNK_MOTIF_NODE_SHA256, newPin);
      updated.dispose();
      const systemRunner = (await inspect(null)).find(h => h.id === 'codex');
      assert.equal(systemRunner.status, 'connected', '동봉 런타임이 아닐 때는 핀 일치를 요구하지 않는다');
    } finally {
      await env.cleanup();
    }
  });

  test('Fable P1-3: requestWipe → cancelWipe로 마지막 위임 토큰이 폐기되면 rekey_due로 DEK를 실제 회전하고, 멈춘 rekey_due는 재기동 때 마저 돈다', async () => {
    const env = await makeTempEnv('synk-motif-p2-rekey-');
    const userId = 'user-rekey';
    try {
      const prot = fakeProtector();
      const pr = motifCrypto.createKeyProtector({ keyProtector: prot });
      const motif = makeMotif(env, { userId, keyProtector: prot });
      await motif.selectCategory({ categoryId: 'work_chief' });
      await motif.declareCore({ slotKey: 'answer_length', value: '회전 뒤에도 남을 기억' });
      const bound = await motif.bindMcp({ hostId: 'claude_cli' });
      assert.equal(bound.ok, true);
      const dir = cDir(motif, userId);
      const kidBefore = (await motifCrypto.readKeyring(dir, pr)).current.kid;
      const entry = (await binder.readBoundEntry('claude_cli', hostOpts(env))).entry;
      const tokensPath = path.join(motif.storeDir, 'tokens.json');
      const live = JSON.parse(fs.readFileSync(tokensPath, 'utf8')).tokens.find(t => !t.revoked_at && t.host_id === 'claude_cli');
      const wrappedCopy = live.wrapped_dek;

      await motif.requestWipe({ compartmentId: 'personal' });
      const cancelled = await motif.cancelWipe({ compartmentId: 'personal' });
      assert.equal(cancelled.ok, true);
      assert.equal(cancelled.universal_core.answer_length.value, '회전 뒤에도 남을 기억');
      const ring = await motifCrypto.readKeyring(dir, pr);
      assert.notEqual(ring.current.kid, kidBefore, '마지막 위임 토큰 폐기 뒤 DEK 회전');
      assert.equal(ring.previous, null, '옛 키 파기 완료');
      assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')).rekey_due, false, 'rekey_due 해제');
      const oldKey = motifCrypto.unwrapDekWithToken({ rawToken: entry.env.SYNK_MOTIF_TOKEN, tokenId: live.token_id, subjectHash: subjectHashOf(userId), compartmentId: 'personal', wrapped: wrappedCopy });
      assert.throws(() => motifCrypto.decryptMotifContent(fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8'), oldKey, { subjectHash: subjectHashOf(userId), compartmentId: 'personal', fileKind: 'ledger' }), { code: 'DECRYPT_FAILED' });
      motif.dispose();

      // 크래시 흉내: rekey_due 표식만 남고 회전 전에 꺼졌다 → 새 인스턴스 첫 진입에서 마저 회전
      const kidMid = (await motifCrypto.readKeyring(dir, pr)).current.kid;
      const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
      fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ ...meta, rekey_due: true }));
      const rebooted = makeMotif(env, { userId, keyProtector: prot });
      const snap = await rebooted.snapshot();
      assert.equal(snap.ok, true);
      assert.equal(snap.universal_core.answer_length.value, '회전 뒤에도 남을 기억');
      assert.notEqual((await motifCrypto.readKeyring(dir, pr)).current.kid, kidMid, '재기동 때 밀린 회전 완료');
      assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')).rekey_due, false);
      rebooted.dispose();
    } finally {
      await env.cleanup();
    }
  });

  test('Fable P1-4: 복구 암호 변경 중 앱이 꺼져도 e2e-sync.key.enc에 봉인된 previous 키로 새 인스턴스가 원격을 열어 새 키로 재봉인하고 previous를 지운다', async t => {
    const srv = await startCompanyServer(t);
    const env = await makeTempEnv('synk-motif-p2-e2ecrash-');
    t.after(() => env.cleanup());
    const account = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: ALICE, is_adult_verified: true } };
    const prot = fakeProtector();
    const pr = motifCrypto.createKeyProtector({ keyProtector: prot });
    const ctl = { hangSyncPost: false, hung: 0 };
    const fetcher = async (url, init = {}) => {
      if (ctl.hangSyncPost && (init.method || 'GET') === 'POST' && String(url).includes('/sync')) {
        ctl.hung++;
        return new Promise(() => {}); // 앱이 꺼진 것처럼 응답이 영영 오지 않는다
      }
      return globalThis.fetch(url, init);
    };
    const mk = () => makeMotif(env, { auth: account, getAccessToken: async () => 'tok-alice', fetcher, syncBaseUrl: srv.baseUrl, keyProtector: prot });
    const OLD_PASS = '연필 바다 고양이 2026';
    const NEW_PASS = '새로운 복구 암호 2027년';

    const A = mk();
    await A.selectCategory({ categoryId: 'work_chief' });
    await A.declareCore({ slotKey: 'answer_length', value: '봉인 기억' });
    await A.setCloudSync({ enabled: true, compartmentId: 'personal' });
    assert.equal((await A.syncNow({ compartmentId: 'personal' })).ok, true);
    const on = await A.enableE2eSync({ passphrase: OLD_PASS, compartmentId: 'personal' });
    assert.equal(on.ok, true, JSON.stringify(on.sync_result || on.code));
    const oldEnv = JSON.parse((await srv.get('personal')).clientCiphertext);

    const dir = path.join(A.storeDir, subjectHashOf(ALICE), 'personal');
    const keyFile = path.join(dir, 'e2e-sync.key.enc');
    ctl.hangSyncPost = true;
    void A.enableE2eSync({ passphrase: NEW_PASS, compartmentId: 'personal' }); // 서버 푸시 도중 멈춤
    for (let i = 0; i < 200 && ctl.hung === 0; i++) await new Promise(r => setTimeout(r, 25));
    assert.equal(ctl.hung, 1, '새 키 봉인본 푸시 도중에 멈췄다');
    const sealedDoc = JSON.parse(pr.unseal(fs.readFileSync(keyFile)));
    assert.ok(sealedDoc.previous && typeof sealedDoc.previous.key === 'string', 'previous 키가 메모리가 아니라 키 파일에 봉인돼 있다');
    assert.equal(sealedDoc.previous.salt, oldEnv.kdf.salt);
    assert.notEqual(sealedDoc.salt, oldEnv.kdf.salt);
    assert.equal((await srv.get('personal')).clientCiphertext.includes(oldEnv.kdf.salt), true, '서버는 아직 옛 키 봉인본');
    A.dispose();

    // 재기동: 새 호스트 인스턴스가 previous로 원격을 열고 current로 다시 봉인해 올린 뒤 previous를 지운다
    ctl.hangSyncPost = false;
    const A2 = mk();
    t.after(() => A2.dispose());
    const resumed = await A2.syncNow({ compartmentId: 'personal' });
    assert.equal(resumed.ok, true, JSON.stringify(resumed.sync_result || resumed.code));
    const remote = await srv.get('personal');
    assert.equal(remote.mode, 'client_sealed');
    const newEnv = JSON.parse(remote.clientCiphertext);
    assert.equal(newEnv.kdf.salt, sealedDoc.salt, '새 솔트로 재봉인');
    const newKey = await motifCrypto.deriveE2eSyncKey(NEW_PASS, newEnv.kdf.salt);
    const opened = motifCrypto.openE2eSyncPayload(remote.clientCiphertext, newKey, { subjectHash: subjectHashOf(ALICE), compartmentId: 'personal', wipeEpoch: Number(remote.wipeEpoch) || 0 });
    assert.match(JSON.stringify(opened), /봉인 기억/);
    const after = JSON.parse(pr.unseal(fs.readFileSync(keyFile)));
    assert.equal(after.previous, undefined, '서버 확정 뒤 previous 제거');
    assert.equal(after.salt, sealedDoc.salt);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'sync.json'), 'utf8')).pending_mode_change, null);
  });
}

// ---- 2회차 3사 검수 회귀(GA1~GA3 · B1 · B2 · GB1~GB7 · GC1~GC8 · C1~C3) ----
{
  const { withFileLock } = require('../src/solio-motif-lock.cjs');
  const compDir = (motif, userId, comp = 'personal') => path.join(motif.storeDir, subjectHashOf(userId), comp);
  const readLines = file => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  const waitFor = async (cond, ms = 3000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (await cond()) return true; await new Promise(r => setTimeout(r, 20)); }
    return false;
  };
  // 원자 쓰기(rename) 순서를 기록한다: 크래시 안전 순서(무엇이 먼저 디스크에 확정되는지)를 확인하는 데 쓴다
  const recordRenames = t => {
    const original = fsp.rename;
    const originalSync = fs.renameSync;
    const log = [];
    const record = (from, to) => {
      let text = null;
      try { text = fs.readFileSync(from, 'utf8'); } catch { text = null; }
      log.push({ name: path.basename(String(to)), dir: path.basename(path.dirname(String(to))), text });
    };
    fsp.rename = async function (from, to) {
      record(from, to);
      return original.call(this, from, to);
    };
    fs.renameSync = function (from, to) {
      record(from, to);
      return originalSync.call(this, from, to);
    };
    const restore = () => { fsp.rename = original; fs.renameSync = originalSync; };
    t.after(restore);
    return { log, restore };
  };

  test('GA2: 평문 기억 값 안의 봉투 표식 글자는 봉투로 오탐하지 않고, 진짜 머리글의 손상 봉투만 DECRYPT_FAILED로 닫는다', () => {
    const plainLine = JSON.stringify({ id: 'ev-1', kind: 'core_declared', payload: { value: 'SYNK-MOTIF-ENC-1 이라는 글자를 기억해 줘' } }) + '\n';
    assert.equal(motifCrypto.isEncryptedContent(plainLine), false);
    assert.equal(motifCrypto.looksLikeEnvelope(plainLine), false);
    const opened = motifCrypto.decryptMotifContent(plainLine, null);
    assert.equal(opened.wasPlaintext, true);
    assert.equal(opened.plaintext, plainLine);
    // 진짜 봉투 머리글인데 깨졌으면 평문으로 폴백하지 않는다
    assert.throws(() => motifCrypto.isEncryptedContent('{"schema":"SYNK-MOTIF-ENC-1","v":1,"alg":"A256GCM"'), e => e.code === 'DECRYPT_FAILED');
    assert.throws(() => motifCrypto.isEncryptedContent('{ "schema" : "SYNK-MOTIF-ENC-1", "v": 2 }'), e => e.code === 'DECRYPT_FAILED');
    const key = { kid: 'kid-test-1', dek: crypto.randomBytes(32) };
    const ctx = { subjectHash: 'a'.repeat(64), compartmentId: 'personal', fileKind: 'ledger' };
    const sealed = motifCrypto.encryptMotifContent('비밀', key, ctx);
    assert.equal(motifCrypto.isEncryptedContent(sealed), true);
    assert.equal(motifCrypto.decryptMotifContent(sealed, key, ctx).plaintext, '비밀');
  });

  test('GA3: Linux도 safeStorage가 켜져 있고 basic_text가 아니면 기기 암호화를 쓴다', () => {
    const fakeSafe = backend => ({
      isEncryptionAvailable: () => true,
      ...(backend === undefined ? {} : { getSelectedStorageBackend: () => backend }),
      encryptString: s => Buffer.from(String(s)),
      decryptString: b => Buffer.from(b).toString(),
    });
    assert.equal(motifCrypto.createKeyProtector({ safeStorage: fakeSafe('gnome_libsecret'), platform: 'linux' }).available, true);
    assert.equal(motifCrypto.createKeyProtector({ safeStorage: fakeSafe('kwallet5'), platform: 'linux' }).kind, 'safe_storage');
    // GA17: Linux는 실제 키링 백엔드가 확인될 때만 허용한다(조회 함수 없음 · unknown · basic_text 거부)
    assert.equal(motifCrypto.createKeyProtector({ safeStorage: fakeSafe(undefined), platform: 'linux' }).available, false, '백엔드 조회 함수가 없으면 Linux는 거부한다');
    assert.equal(motifCrypto.createKeyProtector({ safeStorage: fakeSafe('unknown'), platform: 'linux' }).available, false, 'unknown 백엔드는 거부한다');
    assert.equal(motifCrypto.createKeyProtector({ safeStorage: fakeSafe('kwallet6'), platform: 'linux' }).available, true);
    assert.equal(motifCrypto.createKeyProtector({ safeStorage: fakeSafe(undefined), platform: 'linux', encryptionPolicy: 'strict' }).blocked, true);
    assert.equal(motifCrypto.createKeyProtector({ safeStorage: fakeSafe('basic_text'), platform: 'darwin' }).available, false);
    assert.equal(motifCrypto.createKeyProtector({ safeStorage: fakeSafe('unknown'), platform: 'darwin' }).available, true);
    assert.equal(motifCrypto.createKeyProtector({ safeStorage: fakeSafe('basic_text'), platform: 'linux' }).available, false);
    assert.equal(motifCrypto.createKeyProtector({ safeStorage: { ...fakeSafe('gnome_libsecret'), isEncryptionAvailable: () => false }, platform: 'linux' }).available, false);
    assert.equal(motifCrypto.createKeyProtector({ safeStorage: fakeSafe('basic_text'), platform: 'linux', encryptionPolicy: 'strict' }).blocked, true);
    assert.equal(motifCrypto.createKeyProtector({ safeStorage: fakeSafe(undefined), platform: 'win32' }).available, true);
  });

  test('GA1: 해시가 맞아도 타인 쓰기 권한이 있는 동봉 Node(파일 또는 폴더)는 bundled로 채택하지 않는다', { skip: process.platform === 'win32' }, async () => {
    const env = await makeTempEnv('synk-motif-p2-ga1-');
    try {
      const resources = path.join(env.root, 'resources');
      const dir = path.join(resources, 'motif-node');
      fs.mkdirSync(dir, { recursive: true, mode: 0o755 });
      fs.chmodSync(dir, 0o755);
      const bin = path.join(dir, 'node');
      fs.writeFileSync(bin, '#!/bin/sh\necho synthetic\n');
      fs.chmodSync(bin, 0o755);
      const pin = sha256File(bin);
      assert.equal(binder.resolveNodeRunner({ resourcesPath: resources, motifNodeSha256: pin }).source, 'bundled');
      fs.chmodSync(bin, 0o757);
      const writable = binder.resolveNodeRunner({ resourcesPath: resources, motifNodeSha256: pin });
      assert.notEqual(writable.source, 'bundled');
      assert.equal(writable.bundledCode, 'MOTIF_NODE_WRITABLE');
      fs.chmodSync(bin, 0o755);
      fs.chmodSync(dir, 0o777);
      assert.equal(binder.resolveNodeRunner({ resourcesPath: resources, motifNodeSha256: pin }).bundledCode, 'MOTIF_NODE_WRITABLE', '폴더가 누구나 쓰기면 바꿔치기 가능');
      fs.chmodSync(dir, 0o755);
      assert.equal(binder.checkBundledBinaryGuard(bin, dir, 'linux'), null);
      assert.equal(binder.checkBundledBinaryGuard(path.join(dir, 'missing'), dir, 'linux'), 'MOTIF_NODE_MISSING');
    } finally {
      await env.cleanup();
    }
  });

  test('B1 · GB3: 보호기가 일시적으로 없으면 암호화된 칸은 SECURE_STORAGE_UNAVAILABLE로 닫히고, 그사이 만료된 파기는 옛 키 파일까지 지운다', async () => {
    const env = await makeTempEnv('synk-motif-p2-b1-');
    const userId = 'user-b1';
    try {
      const prot = fakeProtector();
      const M1 = makeMotif(env, { userId, keyProtector: prot });
      await M1.selectCategory({ categoryId: 'work_chief' });
      await M1.declareCore({ slotKey: 'answer_length', value: '암호화된 기억' });
      const dir = compDir(M1, userId);
      assert.equal(fs.existsSync(path.join(dir, 'dek.enc')), true);
      const ledgerBefore = fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8');
      assert.equal(motifCrypto.looksLikeEnvelope(ledgerBefore), true);
      M1.dispose();

      // B1: 보호기 없이 다시 열면 평문으로 덮어쓰지 않고 닫는다
      const M2 = makeMotif(env, { userId });
      const snap = await M2.snapshot();
      assert.equal(snap.ok, false);
      assert.equal(snap.code, 'SECURE_STORAGE_UNAVAILABLE');
      const write = await M2.declareCore({ slotKey: 'conclusion_order', value: '평문으로 쓰이면 안 됨' });
      assert.equal(write.code, 'SECURE_STORAGE_UNAVAILABLE');
      assert.equal(fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8'), ledgerBefore, '원장 그대로');
      M2.dispose();

      // GB3: 삭제 유예를 걸어 둔 뒤 보호기 없이 만료 파기가 돌면 dek.enc · e2e-sync.key.enc도 지운다
      const M3 = makeMotif(env, { userId, keyProtector: prot });
      assert.equal((await M3.requestWipe({ compartmentId: 'personal' })).ok, true);
      M3.dispose();
      fs.writeFileSync(path.join(dir, 'e2e-sync.key.enc'), prot.encryptString(JSON.stringify({ v: 1 })));
      const M4 = makeMotif(env, { userId, now: () => '2099-01-01T00:00:00.000Z' });
      try {
        assert.equal(await waitFor(() => !fs.existsSync(path.join(dir, 'dek.enc'))), true, '만료 파기가 옛 키를 지운다');
        // 앱은 두 키 파일을 차례로 지운다. 첫 파일이 사라진 순간 둘째를 보면 그 사이에 걸린다(12-10 CI)
        assert.equal(await waitFor(() => !fs.existsSync(path.join(dir, 'e2e-sync.key.enc'))), true, '만료 파기가 옛 동기화 키도 지운다');
        await waitFor(() => !JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')).wipe_in_progress);
        const ledgerAfter = fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8');
        assert.equal(motifCrypto.looksLikeEnvelope(ledgerAfter), false);
        assert.doesNotMatch(ledgerAfter, /암호화된 기억/);
        // GB8: 개인 칸 조회는 개인 칸만 준비하므로 평문 무덤 원장을 그대로 연다.
        // 아직 암호화된 회사 칸(연동 사본)은 그 칸을 열 때만 fail-closed
        const after = await M4.snapshot();
        assert.equal(after.ok, true, after.code);
        if (fs.existsSync(path.join(compDir(M4, userId, 'company'), 'dek.enc'))) {
          assert.equal((await M4.snapshot({ compartmentId: 'company' })).code, 'SECURE_STORAGE_UNAVAILABLE');
        }
      } finally {
        M4.dispose();
      }
      // 보호기가 돌아와도 옛 키가 없으니 옛 암호문을 열 수 없다(새 키로 새로 시작)
      const M5 = makeMotif(env, { userId, keyProtector: prot });
      const back = await M5.snapshot();
      assert.equal(back.ok, true, back.code);
      assert.deepEqual(back.universal_core, {});
      assert.equal(motifCrypto.looksLikeEnvelope(fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8')), true, '새 키로 다시 암호화');
      M5.dispose();
    } finally {
      await env.cleanup();
    }
  });

  test('GB5 · B2: 회사 칸이 삭제 유예 중이어도 개인 원본 삭제는 회사 칸 연동 사본을 즉시 지운다', async () => {
    const env = await makeTempEnv('synk-motif-p2-gb5-');
    const userId = 'user-gb5';
    try {
      const M = makeMotif(env, { userId });
      await M.selectCategory({ categoryId: 'work_chief' });
      await M.declareCore({ slotKey: 'answer_length', value: '회사에도 보이는 기억' });
      assert.equal((await M.setCompanySync({ enabled: true })).ok, true);
      const cLedger = path.join(compDir(M, userId, 'company'), 'ledger.jsonl');
      const mirror = readLines(cLedger).find(ev => ev.kind === 'company_sync_mirrored' && !ev.purged && /회사에도/.test(JSON.stringify(ev.payload)));
      assert.ok(mirror, '회사 칸 연동 사본 생성');
      const sourceId = mirror.source_personal_event_id || mirror.payload?.source_personal_event_id;
      assert.equal((await M.requestWipe({ compartmentId: 'company' })).ok, true);
      const del = await M.deleteEvent({ eventId: sourceId, compartmentId: 'personal' });
      assert.equal(del.ok, true, del.code);
      const live = readLines(cLedger).filter(ev => ev.kind === 'company_sync_mirrored' && !ev.purged && (ev.source_personal_event_id || ev.payload?.source_personal_event_id) === sourceId);
      assert.equal(live.length, 0, '유예 중에도 사본 제거');
      assert.doesNotMatch(fs.readFileSync(cLedger, 'utf8'), /회사에도 보이는 기억/);
      assert.ok(JSON.parse(fs.readFileSync(path.join(compDir(M, userId, 'company'), 'meta.json'), 'utf8')).pending_wipe, '회사 칸 유예는 그대로');
      // 회사 칸 삭제를 취소해도 지운 개인 원본 사본은 되살아나지 않는다
      await M.cancelWipe({ compartmentId: 'company' });
      assert.doesNotMatch(fs.readFileSync(cLedger, 'utf8'), /회사에도 보이는 기억/);
      M.dispose();
    } finally {
      await env.cleanup();
    }
  });

  test('GB1: bindMcp는 칸 잠금 안에서 meta를 다시 읽어 그사이 켜진 삭제 유예면 토큰을 만들지 않는다', async () => {
    const env = await makeTempEnv('synk-motif-p2-gb1-');
    const userId = 'user-gb1';
    try {
      const M = makeMotif(env, { userId });
      await M.selectCategory({ categoryId: 'work_chief' });
      await M.declareCore({ slotKey: 'answer_length', value: '연결 경합' });
      await M.snapshot();
      const dir = compDir(M, userId);
      let bindPromise;
      await withFileLock(path.join(dir, '.motif.lock'), async () => {
        bindPromise = M.bindMcp({ hostId: 'claude_cli' });
        await new Promise(r => setTimeout(r, 200)); // 바깥 확인을 지나 잠금에서 기다리는 사이
        const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
        fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ ...meta, pending_wipe: { requested_at: new Date().toISOString(), finalize_at: '2099-01-01T00:00:00.000Z', target_wipe_epoch: 1 } }));
      }, { rootBoundary: M.storeDir });
      const res = await bindPromise;
      assert.equal(res.ok, false);
      assert.equal(res.code, 'WIPE_PENDING');
      const tokensFile = path.join(M.storeDir, 'tokens.json');
      const tokens = fs.existsSync(tokensFile) ? JSON.parse(fs.readFileSync(tokensFile, 'utf8')).tokens : [];
      assert.equal(tokens.filter(tk => !tk.revoked_at).length, 0, '살아 있는 토큰 0개');
      assert.equal((await binder.readBoundEntry('claude_cli', hostOpts(env))).entry, null, '호스트 설정 미기록');
      M.dispose();
    } finally {
      await env.cleanup();
    }
  });

  test('GB6 · GB7: 개인 기억 삭제는 연쇄 삭제 ID를 원장보다 먼저 sync.json에 남기고, 미전송 대기열이 4000건이면 자르지 않고 SYNC_REQUIRED로 거절한다', async t => {
    const env = await makeTempEnv('synk-motif-p2-gb6-');
    const userId = 'user-gb6';
    t.after(() => env.cleanup());
    const M = makeMotif(env, { userId });
    t.after(() => M.dispose());
    await M.selectCategory({ categoryId: 'work_chief' });
    await M.declareCore({ slotKey: 'answer_length', value: '첫 기억' });
    await M.declareCore({ slotKey: 'conclusion_order', value: '둘째 기억' });
    await M.setCloudSync({ enabled: true, compartmentId: 'personal' });
    const dir = compDir(M, userId);
    const declared = readLines(path.join(dir, 'ledger.jsonl')).filter(ev => /첫 기억|둘째 기억/.test(JSON.stringify(ev.payload || {})));
    assert.equal(declared.length >= 2, true);
    const [first, second] = declared;

    const rec = recordRenames(t);
    const del = await M.deleteEvent({ eventId: first.id, compartmentId: 'personal' });
    rec.restore();
    assert.equal(del.ok, true, del.code);
    const personalWrites = rec.log.filter(r => r.dir === 'personal');
    const syncIdx = personalWrites.findIndex(r => r.name === 'sync.json' && r.text && JSON.parse(r.text).pending_cascade_ids?.includes(first.id));
    const ledgerIdx = personalWrites.findIndex(r => r.name === 'ledger.jsonl');
    assert.ok(syncIdx >= 0, 'sync.json에 삭제 ID 기록');
    assert.ok(ledgerIdx > syncIdx, `sync.json(${syncIdx})이 원장(${ledgerIdx})보다 먼저 확정`);

    // GB7: 미전송 대기열 4000건(서버 deletedSourceIdsMax)이면 새 삭제를 거절하고 대기열을 자르지 않는다
    const sdoc = JSON.parse(fs.readFileSync(path.join(dir, 'sync.json'), 'utf8'));
    const full = Array.from({ length: 4000 }, (_, i) => `ev-queued-${i}`);
    fs.writeFileSync(path.join(dir, 'sync.json'), JSON.stringify({ ...sdoc, pending_cascade_ids: full }));
    const refused = await M.deleteEvent({ eventId: second.id, compartmentId: 'personal' });
    assert.equal(refused.ok, false);
    assert.equal(refused.code, 'SYNC_REQUIRED');
    const after = JSON.parse(fs.readFileSync(path.join(dir, 'sync.json'), 'utf8'));
    assert.deepEqual(after.pending_cascade_ids, full, '서버 확인 전 삭제 ID를 버리지 않는다');
    assert.equal(readLines(path.join(dir, 'ledger.jsonl')).some(ev => ev.kind === 'event_deleted' && ev.payload?.target_event_id === second.id), false, '거절된 삭제는 원장에도 없다');
    // 이미 대기 중인 ID의 재삭제는 대기열을 늘리지 않으므로 받는다
    fs.writeFileSync(path.join(dir, 'sync.json'), JSON.stringify({ ...sdoc, pending_cascade_ids: [...full.slice(1), second.id] }));
    assert.equal((await M.deleteEvent({ eventId: second.id, compartmentId: 'personal' })).ok, true);
  });

  test('GB2 · GB4: 마지막 위임 토큰 폐기는 rekey_due를 tokens.json보다 먼저 남기고, 확정 파기는 wipe_in_progress를 지우기 전에 토큰을 폐기한다', async t => {
    const env = await makeTempEnv('synk-motif-p2-gb2-');
    const userId = 'user-gb2';
    t.after(() => env.cleanup());
    const prot = fakeProtector();
    const pr = motifCrypto.createKeyProtector({ keyProtector: prot });
    const M = makeMotif(env, { userId, keyProtector: prot });
    t.after(() => M.dispose());
    await M.selectCategory({ categoryId: 'work_chief' });
    await M.declareCore({ slotKey: 'answer_length', value: '위임 기억' });
    const dir = compDir(M, userId);
    assert.equal((await M.bindMcp({ hostId: 'claude_cli' })).ok, true);
    const kidBefore = (await motifCrypto.readKeyring(dir, pr)).current.kid;

    let rec = recordRenames(t);
    const unbound = await M.unbindMcp({ hostId: 'claude_cli' });
    rec.restore();
    assert.equal(unbound.ok, true, unbound.code);
    const metaDueIdx = rec.log.findIndex(r => r.name === 'meta.json' && r.text && JSON.parse(r.text).rekey_due === true);
    const tokensIdx = rec.log.findIndex(r => r.name === 'tokens.json' && r.text && JSON.parse(r.text).tokens.some(tk => tk.revoked_at && tk.host_id === 'claude_cli'));
    assert.ok(metaDueIdx >= 0, 'rekey_due 표식 영속화');
    assert.ok(tokensIdx > metaDueIdx, `rekey_due(${metaDueIdx})가 tokens.json 폐기(${tokensIdx})보다 먼저`);
    assert.notEqual((await motifCrypto.readKeyring(dir, pr)).current.kid, kidBefore, 'DEK 회전 완료');
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')).rekey_due, false, '회전 뒤 표식 해제');

    // GB4
    assert.equal((await M.requestWipe({ compartmentId: 'personal' })).ok, true);
    // 유예 중에도 살아 남은 위임 토큰(예: 재개 · 경합)을 흉내 낸다
    const tokensFile = path.join(M.storeDir, 'tokens.json');
    const tdoc = JSON.parse(fs.readFileSync(tokensFile, 'utf8'));
    tdoc.tokens.push({ token_id: 'tok-survivor', token_sha256: '0'.repeat(64), subject_id: userId, subject_hash: subjectHashOf(userId), compartment_id: 'personal', host_id: 'codex', wipe_epoch: 0, created_at: new Date().toISOString(), revoked_at: null });
    fs.writeFileSync(tokensFile, JSON.stringify(tdoc));
    rec = recordRenames(t);
    const wiped = await M.finalizeWipe({ compartmentId: 'personal' });
    rec.restore();
    assert.equal(wiped.ok, true, wiped.code);
    const revokeIdx = rec.log.findIndex(r => r.name === 'tokens.json' && r.text && JSON.parse(r.text).tokens.every(tk => tk.revoked_at));
    const metaWrites = rec.log.map((r, i) => ({ ...r, i })).filter(r => r.name === 'meta.json' && r.dir === 'personal' && r.text);
    const clearIdx = metaWrites.find(r => r.i > (metaWrites.find(m => JSON.parse(m.text).wipe_in_progress)?.i ?? -1) && !JSON.parse(r.text).wipe_in_progress)?.i;
    assert.ok(revokeIdx >= 0, '토큰 폐기 기록');
    assert.ok(clearIdx > revokeIdx, `토큰 폐기(${revokeIdx})가 wipe_in_progress 해제(${clearIdx})보다 먼저`);
  });

  function sniffFetch() {
    const ctl = { failPost: null, dropResponse: null, onPull: null, afterPost: null, posts: [] };
    const fetcher = async (url, init = {}) => {
      const u = String(url);
      const method = init.method || 'GET';
      if (method === 'POST') ctl.posts.push(u);
      if (ctl.failPost && method === 'POST' && u.includes(ctl.failPost)) throw new TypeError('network down');
      if (ctl.onPull && method === 'GET' && /\/sync(\?|$)/.test(new URL(u).pathname + (new URL(u).search ? '?' : ''))) {
        const hook = ctl.onPull;
        ctl.onPull = null;
        await hook();
      }
      if (ctl.dropResponse && method === 'POST' && u.includes(ctl.dropResponse)) {
        ctl.dropResponse = null;
        await globalThis.fetch(url, init); // 서버는 반영했는데
        throw new TypeError('response lost'); // 응답만 유실
      }
      if (ctl.afterPost && method === 'POST' && u.includes(ctl.afterPost.path)) {
        const hook = ctl.afterPost.fn;
        ctl.afterPost = null;
        const res = await globalThis.fetch(url, init); // 서버는 반영했고
        await hook(); // 응답을 읽기 전에 무언가 바뀐다
        return res;
      }
      return globalThis.fetch(url, init);
    };
    return { ctl, fetcher };
  }

  // 토큰 대기 제어: plan의 항목을 getAccessToken 호출마다 하나씩 쓴다('ok' · 'fail' · 대기 중 실행할 함수)
  function tokenControl(value = 'tok-alice') {
    const ctl = { plan: [], calls: 0 };
    const getAccessToken = async () => {
      ctl.calls += 1;
      const step = ctl.plan.length ? ctl.plan.shift() : 'ok';
      if (step === 'fail') throw Object.assign(new Error('token network'), { retryable: true });
      if (typeof step === 'function') await step();
      return value;
    };
    return { ctl, getAccessToken };
  }

  test('실제 HTTP: GC1 · CC1 · GC2 · GC3 · GC4 · GC6 · GC7 · GC8 · C2 · C3', async t => {
    const srv = await startCompanyServer(t);
    const envs = await Promise.all(['a', 'b', 'c', 'd'].map(n => makeTempEnv(`synk-motif-p2-r2${n}-`)));
    t.after(() => Promise.all(envs.map(e => e.cleanup())));
    const account = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: ALICE, is_adult_verified: true } };
    const fa = sniffFetch();
    const fb = sniffFetch();
    const ta = tokenControl();
    const mk = (env, f, prot = fakeProtector(), getAccessToken = async () => 'tok-alice') => makeMotif(env, { auth: account, getAccessToken, fetcher: f.fetcher, syncBaseUrl: srv.baseUrl, keyProtector: prot });
    const protA = fakeProtector();
    const A = mk(envs[0], fa, protA, ta.getAccessToken);
    const B = mk(envs[1], fb);
    t.after(() => { A.dispose(); B.dispose(); });
    const aDir = path.join(A.storeDir, subjectHashOf(ALICE), 'personal');
    const aSync = () => JSON.parse(fs.readFileSync(path.join(aDir, 'sync.json'), 'utf8'));

    await A.selectCategory({ categoryId: 'work_chief' });
    await A.declareCore({ slotKey: 'answer_length', value: 'A 처음 기억' });
    await A.setCloudSync({ enabled: true, compartmentId: 'personal' });
    assert.equal((await A.syncNow({ compartmentId: 'personal' })).ok, true);
    await B.setCloudSync({ enabled: true, compartmentId: 'personal' });
    assert.equal((await B.syncNow({ compartmentId: 'personal' })).ok, true);

    // GA24 (c) · GA25: 새 기기의 첫 업로드 응답이 유실된 뒤 동기화를 끄고 E2E를 켜면 SYNC_REQUIRED로 거절한다
    const fc = sniffFetch();
    const C = mk(envs[2], fc);
    t.after(() => C.dispose());
    const cDirP = path.join(C.storeDir, subjectHashOf(ALICE), 'personal');
    await C.selectCategory({ categoryId: 'work_chief' });
    await C.declareCore({ slotKey: 'conclusion_order', value: 'C 첫 업로드 기억' });
    await C.setCloudSync({ enabled: true, compartmentId: 'personal' });
    fc.ctl.dropResponse = '/sync';
    const cFirst = await C.syncNow({ compartmentId: 'personal' });
    assert.equal(cFirst.ok, false);
    assert.equal(cFirst.code, 'NETWORK');
    const cSync = JSON.parse(fs.readFileSync(path.join(cDirP, 'sync.json'), 'utf8'));
    assert.equal(Number(cSync.revision) || 0, 0, '응답 유실로 revision은 그대로');
    assert.equal(cSync.sync_attempted, true, '전송 시도는 영속 기록');
    await C.setCloudSync({ enabled: false, compartmentId: 'personal' });
    const cE2e = await C.enableE2eSync({ passphrase: '새 기기 복구 암호 2026년', compartmentId: 'personal' });
    assert.equal(cE2e.ok, false);
    assert.equal(cE2e.code, 'SYNC_REQUIRED');
    assert.equal(fs.existsSync(path.join(cDirP, 'e2e-sync.key.enc')), false);
    // C가 올린 기억까지 A · B가 다시 맞춰 둔다(아래 시나리오의 기준 상태)
    assert.equal((await A.syncNow({ compartmentId: 'personal' })).ok, true);
    assert.equal((await B.syncNow({ compartmentId: 'personal' })).ok, true);

    // GC1 · CC1: A의 /wipe가 서버에 반영됐는데 응답만 유실 → B가 파기를 받고 새 기억을 올려 active → A 재시도는 다시 파기하지 않는다
    await A.requestWipe({ compartmentId: 'personal' });
    fa.ctl.dropResponse = '/wipe';
    const aw = await A.finalizeWipe({ compartmentId: 'personal' });
    assert.equal(aw.remote_wipe?.ok, false, '응답 유실');
    assert.ok(aSync().pending_remote_wipe, '원격 파기 예약 유지');
    assert.equal((await srv.get('personal')).status, 'wiped');
    const b2 = await B.syncNow({ compartmentId: 'personal' });
    assert.equal(b2.ok, true, JSON.stringify(b2.sync_result || b2.code));
    await B.declareCore({ slotKey: 'decision_style', value: 'B 파기 뒤 새 기억' });
    assert.equal((await B.syncNow({ compartmentId: 'personal' })).ok, true);
    const activeAgain = await srv.get('personal');
    assert.equal(activeAgain.status, 'active');
    const a2 = await A.syncNow({ compartmentId: 'personal' });
    assert.equal(a2.ok, true, JSON.stringify(a2.sync_result || a2.code));
    const afterRetry = await srv.get('personal');
    assert.equal(afterRetry.status, 'active', '같은 파기를 다시 보내 B의 새 기억을 지우지 않는다');
    assert.equal(afterRetry.wipeEpoch, activeAgain.wipeEpoch);
    assert.equal(a2.universal_core.decision_style?.value, 'B 파기 뒤 새 기억');
    assert.equal(aSync().pending_remote_wipe, null);

    // GC3: GET /sync 응답을 기다리는 사이 동기화를 끄면 원격 파기를 적용하지 않는다
    await B.requestWipe({ compartmentId: 'personal' });
    assert.equal((await B.finalizeWipe({ compartmentId: 'personal' })).remote_wipe?.ok, true);
    fa.ctl.onPull = () => A.setCloudSync({ enabled: false, compartmentId: 'personal' });
    const a3 = await A.syncNow({ compartmentId: 'personal' });
    assert.equal(a3.ok, false);
    assert.equal(a3.code, 'SYNC_DISABLED');
    assert.equal((await A.snapshot({ compartmentId: 'personal' })).universal_core.decision_style?.value, 'B 파기 뒤 새 기억', '끈 뒤에는 원격 파기를 적용하지 않음');
    await A.setCloudSync({ enabled: true, compartmentId: 'personal' });
    assert.equal((await A.syncNow({ compartmentId: 'personal' })).ok, true);
    assert.deepEqual((await A.snapshot({ compartmentId: 'personal' })).universal_core, {}, '다시 켜면 그때 적용');

    // GC4: 받는 사이 삭제 유예가 켜지면 POST /sync를 보내지 않는다
    await A.declareCore({ slotKey: 'answer_length', value: '올라가면 안 되는 기억' });
    fa.ctl.posts.length = 0;
    fa.ctl.onPull = () => A.requestWipe({ compartmentId: 'personal' });
    const a4 = await A.syncNow({ compartmentId: 'personal' });
    assert.equal(a4.ok, false);
    assert.equal(a4.code, 'WIPE_PENDING');
    assert.equal(fa.ctl.posts.filter(u => u.includes('/sync')).length, 0, 'POST 없음');
    assert.doesNotMatch(JSON.stringify(await srv.get('personal')), /올라가면 안 되는/);
    await A.cancelWipe({ compartmentId: 'personal' });

    // CA3 · GA22 · CA9: GET /sync가 아니라 POST 직전 getAccessToken() 대기 도중에 삭제 유예가 켜져도 beforeSend가 POST를 막는다
    fa.ctl.posts.length = 0;
    let wipeRequestedDuringToken = false;
    ta.ctl.plan = ['ok', async () => { wipeRequestedDuringToken = (await A.requestWipe({ compartmentId: 'personal' })).ok !== false; }];
    const a4b = await A.syncNow({ compartmentId: 'personal' });
    assert.equal(wipeRequestedDuringToken, true, '토큰 대기 중에 삭제 유예가 켜졌다');
    assert.equal(a4b.ok, false);
    assert.equal(a4b.code, 'WIPE_PENDING');
    assert.equal(fa.ctl.posts.filter(u => u.includes('/sync')).length, 0, '토큰 대기 뒤에도 POST 없음');
    assert.doesNotMatch(JSON.stringify(await srv.get('personal')), /올라가면 안 되는/);
    ta.ctl.plan = [];
    await A.cancelWipe({ compartmentId: 'personal' });
    assert.equal((await A.syncNow({ compartmentId: 'personal' })).ok, true);

    // GC7 · FA1: 동기화 이력이 있는데 동기화를 끈 채 E2E를 켜면 로컬만 봉인 성공으로 확정하지 않는다
    await A.setCloudSync({ enabled: false, compartmentId: 'personal' });
    const refused = await A.enableE2eSync({ passphrase: '연필 바다 고양이 2026', compartmentId: 'personal' });
    assert.equal(refused.ok, false);
    assert.equal(refused.code, 'SYNC_REQUIRED');
    assert.equal(fs.existsSync(path.join(aDir, 'e2e-sync.key.enc')), false);
    assert.notEqual(aSync().mode, 'client_sealed');
    assert.equal((await srv.get('personal')).mode, 'server_encrypted');
    await A.setCloudSync({ enabled: true, compartmentId: 'personal' });

    // GA24 (a): 요청이 나가기 전(POST 토큰 단계)에 NETWORK로 실패하면 전면 롤백한다(mode는 server_encrypted 그대로, 키 캐시 없음)
    const OLD = '연필 바다 고양이 2026';
    const NEW = '새로운 복구 암호 2027년';
    fa.ctl.posts.length = 0;
    ta.ctl.plan = ['ok', 'ok', 'fail']; // enable의 GET · runSync의 GET은 통과, POST 직전 토큰에서 실패
    const preSend = await A.enableE2eSync({ passphrase: OLD, compartmentId: 'personal' });
    ta.ctl.plan = [];
    assert.equal(preSend.ok, false);
    assert.equal(preSend.code, 'NETWORK');
    assert.equal(fa.ctl.posts.filter(u => u.includes('/sync')).length, 0, 'POST /sync는 나가지 않았다');
    assert.equal(aSync().mode, 'server_encrypted', '전송 전 실패는 봉인 모드로 바꾸지 않는다');
    assert.equal(aSync().pending_mode_change, null, '전송 전 실패는 예약을 남기지 않는다');
    assert.equal(fs.existsSync(path.join(aDir, 'e2e-sync.key.enc')), false, '전송 전 실패는 새 키를 남기지 않는다');
    assert.equal(preSend.encryption.e2e_enabled, false);
    assert.equal((await srv.get('personal')).mode, 'server_encrypted');

    // Carbon P1: 이력이 있는 칸은 POST /sync 성공 전에는 mode를 미리 client_sealed로 쓰지 않는다
    let modeDuringPost = null;
    fa.ctl.afterPost = { path: '/sync', fn: async () => { modeDuringPost = aSync().mode; } };

    // GC6 · GC8 · C2: 새 키 봉인본 POST의 응답이 유실되면(NETWORK) 새 키 · 옛 키(previous) · enable_e2e 예약을 보존한다
    const on = await A.enableE2eSync({ passphrase: OLD, compartmentId: 'personal' });
    assert.equal(modeDuringPost, 'server_encrypted', '전송 중에는 아직 확정 전 모드');
    assert.equal(aSync().mode, 'client_sealed', '성공 응답 뒤에 확정');
    assert.equal(on.ok, true, JSON.stringify(on.sync_result || on.code));
    const pr = motifCrypto.createKeyProtector({ keyProtector: fakeProtector() });
    void pr;
    fa.ctl.dropResponse = '/sync';
    const lost = await A.enableE2eSync({ passphrase: NEW, compartmentId: 'personal' });
    assert.equal(lost.ok, false);
    assert.equal(lost.code, 'NETWORK');
    const sd = aSync();
    assert.equal(sd.pending_mode_change, 'enable_e2e', '예약 보존');
    assert.equal(sd.mode, 'client_sealed');
    assert.equal(fs.existsSync(path.join(aDir, 'e2e-sync.key.enc')), true, '새 키를 지우지 않는다');
    const converged = await A.syncNow({ compartmentId: 'personal' });
    assert.equal(converged.ok, true, JSON.stringify(converged.sync_result || converged.code));
    const sealed = await srv.get('personal');
    assert.equal(sealed.mode, 'client_sealed');
    const newKey = await motifCrypto.deriveE2eSyncKey(NEW, JSON.parse(sealed.clientCiphertext).kdf.salt);
    assert.doesNotThrow(() => motifCrypto.openE2eSyncPayload(sealed.clientCiphertext, newKey, { subjectHash: subjectHashOf(ALICE), compartmentId: 'personal', wipeEpoch: Number(sealed.wipeEpoch) || 0 }), '새 키로 수렴');
    assert.equal(aSync().pending_mode_change, null);

    // GA24 (b): 서버가 새 키 봉인본을 받은 뒤 응답을 읽기 전에 계정이 바뀌면(ACCOUNT_CHANGED) 새 키 · previous · 예약을 보존한다
    const NEWER = '세 번째 복구 암호 2028년';
    const saltBefore = JSON.parse(motifCrypto.createKeyProtector({ keyProtector: protA }).unseal(fs.readFileSync(path.join(aDir, 'e2e-sync.key.enc')))).salt;
    fa.ctl.afterPost = { path: '/sync', fn: async () => { account.sessionGeneration = 2; } };
    const switched = await A.enableE2eSync({ passphrase: NEWER, compartmentId: 'personal' });
    account.sessionGeneration = 1;
    assert.equal(switched.ok, false);
    assert.ok(['AUTH_CHANGED', 'ACCOUNT_CHANGED'].includes(switched.code), String(switched.code));
    const keyAfterSwitch = JSON.parse(motifCrypto.createKeyProtector({ keyProtector: protA }).unseal(fs.readFileSync(path.join(aDir, 'e2e-sync.key.enc'))));
    assert.notEqual(keyAfterSwitch.salt, saltBefore, '서버가 받았을 수 있는 새 키를 되돌리지 않는다');
    assert.equal(keyAfterSwitch.previous?.salt, saltBefore, '옛 키는 previous로 보존');
    assert.equal(aSync().pending_mode_change, 'enable_e2e', '예약 보존');
    const conv2 = await A.syncNow({ compartmentId: 'personal' });
    assert.equal(conv2.ok, true, JSON.stringify(conv2.sync_result || conv2.code));
    const sealed2 = await srv.get('personal');
    const newerKey = await motifCrypto.deriveE2eSyncKey(NEWER, JSON.parse(sealed2.clientCiphertext).kdf.salt);
    assert.doesNotThrow(() => motifCrypto.openE2eSyncPayload(sealed2.clientCiphertext, newerKey, { subjectHash: subjectHashOf(ALICE), compartmentId: 'personal', wipeEpoch: Number(sealed2.wipeEpoch) || 0 }));

    // C3: 서버 반영 전에는 mode를 미리 바꾸지 않는다(실패하면 그대로 봉인 모드)
    fa.ctl.failPost = '/sync';
    const offFail = await A.disableE2eSync({ compartmentId: 'personal' });
    fa.ctl.failPost = null;
    assert.equal(offFail.ok, false);
    assert.equal(aSync().mode, 'client_sealed');
    assert.equal(aSync().pending_mode_change, null);
    assert.equal(offFail.encryption.e2e_enabled, true, '화면이 거짓으로 꺼짐을 보이지 않는다');

    // C3: 파기된 봉인 칸에서 E2E를 끄면 내용이 없어도 disable_e2e를 서버에 확정 전송한 뒤에만 정리한다
    await A.requestWipe({ compartmentId: 'personal' });
    assert.equal((await A.finalizeWipe({ compartmentId: 'personal' })).remote_wipe?.ok, true);
    const wipedRow = await srv.get('personal');
    assert.equal(wipedRow.status, 'wiped');
    const off = await A.disableE2eSync({ compartmentId: 'personal' });
    assert.equal(off.ok, true, JSON.stringify(off.sync_result || off.code));
    assert.equal((await srv.get('personal')).mode, 'server_encrypted', '서버에 해제 확정');
    assert.equal(aSync().mode, 'server_encrypted');
    assert.equal(aSync().pending_mode_change, null);
    assert.equal(fs.existsSync(path.join(aDir, 'e2e-sync.key.enc')), false, '확정 뒤 키 캐시 정리');
  });

  test('실제 HTTP: GC5 · C1 · GC8 · 봉인 회사 칸을 새 PC가 처음 받을 때 삭제된 개인 사본을 지우고, 개인 파기 표식을 봉인 업로드에도 싣는다', async t => {
    const srv = await startCompanyServer(t);
    const envs = await Promise.all(['a', 'c'].map(n => makeTempEnv(`synk-motif-p2-gc5${n}-`)));
    t.after(() => Promise.all(envs.map(e => e.cleanup())));
    const account = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: ALICE, is_adult_verified: true } };
    const fa = sniffFetch();
    const protA = fakeProtector();
    const A = makeMotif(envs[0], { auth: account, getAccessToken: async () => 'tok-alice', fetcher: fa.fetcher, syncBaseUrl: srv.baseUrl, keyProtector: protA });
    const C = makeMotif(envs[1], { auth: account, getAccessToken: async () => 'tok-alice', fetcher: globalThis.fetch.bind(globalThis), syncBaseUrl: srv.baseUrl, keyProtector: fakeProtector() });
    t.after(() => { A.dispose(); C.dispose(); });
    const PASS = '회사 칸 봉인 복구 암호 2026';
    const sh = subjectHashOf(ALICE);
    await A.selectCategory({ categoryId: 'work_chief' });
    await A.declareCore({ slotKey: 'answer_length', value: '회사에도 가는 개인 기억' });
    await A.setCompanySync({ enabled: true });
    for (const comp of ['personal', 'company']) {
      await A.setCloudSync({ enabled: true, compartmentId: comp });
      assert.equal((await A.syncNow({ compartmentId: comp })).ok, true);
    }
    const onCo = await A.enableE2eSync({ passphrase: PASS, compartmentId: 'company' });
    assert.equal(onCo.ok, true, JSON.stringify(onCo.sync_result || onCo.code));
    assert.equal((await srv.get('company')).mode, 'client_sealed');

    // 개인 원본 삭제 → 개인 칸만 동기화(서버 회사 칸 봉인본에는 아직 사본이 들어 있다)
    const pr = motifCrypto.createKeyProtector({ keyProtector: protA });
    const pDir = path.join(A.storeDir, sh, 'personal');
    const ring = await motifCrypto.readKeyring(pDir, pr);
    const plain = motifCrypto.decryptMotifContent(fs.readFileSync(path.join(pDir, 'ledger.jsonl'), 'utf8'), ring, { subjectHash: sh, compartmentId: 'personal', fileKind: 'ledger' }).plaintext;
    const source = plain.split('\n').filter(Boolean).map(l => JSON.parse(l)).find(ev => /회사에도 가는/.test(JSON.stringify(ev.payload || {})));
    assert.ok(source);
    assert.equal((await A.deleteEvent({ eventId: source.id, compartmentId: 'personal' })).ok, true);
    assert.equal((await A.syncNow({ compartmentId: 'personal' })).ok, true);
    assert.ok(((await srv.get('company')).personalDeletedSourceEventIds || []).includes(source.id));

    // GC5: 새 PC C가 봉인된 회사 칸을 처음 받으면 삭제된 개인 원본의 사본을 바로 지운다
    const cUnlock = await C.unlockE2eSync({ passphrase: PASS, compartmentId: 'company' });
    assert.equal(cUnlock.ok, true, JSON.stringify(cUnlock.sync_result || cUnlock.code));
    assert.equal(cUnlock.universal_core?.answer_length, undefined, '삭제된 개인 원본 사본이 새 PC에 나타나지 않는다');
    const cCoDir = path.join(C.storeDir, sh, 'company');
    assert.equal(fs.readdirSync(cCoDir).filter(n => n.endsWith('.json') || n.endsWith('.jsonl')).some(n => {
      try { return /회사에도 가는/.test(fs.readFileSync(path.join(cCoDir, n), 'utf8')); } catch { return false; }
    }), false, 'C 디스크에도 평문 없음');
    // GA11 · GA23: 걷어낸 사본만으로도 서버 봉인본을 정제해 다시 올리고, 걷어낸 사본 ID는 톰스톤으로 남긴다
    const coRow = await srv.get('company');
    const coKey = await motifCrypto.deriveE2eSyncKey(PASS, JSON.parse(coRow.clientCiphertext).kdf.salt);
    const coOpened = motifCrypto.openE2eSyncPayload(coRow.clientCiphertext, coKey, { subjectHash: sh, compartmentId: 'company', wipeEpoch: Number(coRow.wipeEpoch) || 0 });
    assert.doesNotMatch(JSON.stringify(coOpened), /회사에도 가는/, '서버 봉인 회사 칸에서도 삭제 사본이 사라진다(즉시 재봉인)');
    const purgedMirrorIds = (coOpened.events || []).filter(ev => ev?.kind === 'company_sync_mirrored' && ev.purged === true).map(ev => ev.id);
    assert.ok(purgedMirrorIds.length > 0, '걷어낸 사본 흔적');
    assert.ok(purgedMirrorIds.every(id => (coOpened.meta?.tombstones || []).includes(id)), '걷어낸 사본 ID가 톰스톤에 합쳐진다');

    // C1: 개인 칸 파기 뒤 봉인 회사 칸 업로드는 basedOnPersonalCascadeWipeIds를 실어야 서버가 받는다
    await A.requestWipe({ compartmentId: 'personal' });
    assert.equal((await A.finalizeWipe({ compartmentId: 'personal' })).remote_wipe?.ok, true);
    const cascadeIds = (await srv.get('company')).personalCascadeWipeIds || [];
    assert.ok(cascadeIds.length > 0, '서버 회사 칸 연쇄 파기 표식');
    const cAfter = await C.syncNow({ compartmentId: 'company' });
    assert.equal(cAfter.ok, true, JSON.stringify(cAfter.sync_result || cAfter.code));
    await C.declareCore({ slotKey: 'decision_style', value: 'C 회사 칸 새 기억', compartmentId: 'company' });
    fa.ctl.posts.length = 0;
    const cPush = await C.syncNow({ compartmentId: 'company' });
    assert.equal(cPush.ok, true, JSON.stringify(cPush.sync_result || cPush.code));
    assert.equal((await srv.get('company')).mode, 'client_sealed');

    // GC8 · C2: 서버가 이미 E2E를 푼 상태(응답 유실로 로컬은 키 캐시를 그대로 가짐)에서 새 암호로 다시 켤 때 옛 키를 previous로 보존한다
    const aCoDir = path.join(A.storeDir, sh, 'company');
    const oldSalt = JSON.parse(pr.unseal(fs.readFileSync(path.join(aCoDir, 'e2e-sync.key.enc')))).salt;
    assert.equal((await A.syncNow({ compartmentId: 'company' })).ok, true);
    fa.ctl.dropResponse = '/sync';
    await A.disableE2eSync({ compartmentId: 'company' });
    assert.equal((await srv.get('company')).mode, 'server_encrypted', '서버는 해제 반영');
    assert.equal(fs.existsSync(path.join(aCoDir, 'e2e-sync.key.enc')), true, '응답 유실로 로컬 키 캐시는 남음');
    fa.ctl.failPost = '/sync';
    const again = await A.enableE2eSync({ passphrase: '다른 새 복구 암호 2028년', compartmentId: 'company' });
    fa.ctl.failPost = null;
    assert.equal(again.code, 'NETWORK');
    const keyDoc = JSON.parse(pr.unseal(fs.readFileSync(path.join(aCoDir, 'e2e-sync.key.enc'))));
    assert.ok(keyDoc.previous, '옛 키를 덮어써 잃지 않는다');
    assert.equal(keyDoc.previous.salt, oldSalt);
    assert.notEqual(keyDoc.salt, oldSalt);
  });

  test('실제 HTTP: GC2 · 서버와 처음 맞추는 칸이 이 기기에서만 두 번 파기된 뒤 쓴 새 기억은 옛 원격 파기에 휘말리지 않는다', async t => {
    const srv = await startCompanyServer(t);
    const envs = await Promise.all(['c', 'd'].map(n => makeTempEnv(`synk-motif-p2-gc2${n}-`)));
    t.after(() => Promise.all(envs.map(e => e.cleanup())));
    const account = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: ALICE, is_adult_verified: true } };
    const mk = env => makeMotif(env, { auth: account, getAccessToken: async () => 'tok-alice', fetcher: globalThis.fetch.bind(globalThis), syncBaseUrl: srv.baseUrl, keyProtector: fakeProtector() });
    const D = mk(envs[1]);
    const C = mk(envs[0]);
    t.after(() => { C.dispose(); D.dispose(); });
    // 서버: D가 올리고 한 번 파기(lastWipeId X) 뒤 새 기억으로 에포크 1 active
    await D.selectCategory({ categoryId: 'work_chief' });
    await D.declareCore({ slotKey: 'answer_length', value: 'D 처음' });
    await D.setCloudSync({ enabled: true, compartmentId: 'personal' });
    assert.equal((await D.syncNow({ compartmentId: 'personal' })).ok, true);
    await D.requestWipe({ compartmentId: 'personal' });
    assert.equal((await D.finalizeWipe({ compartmentId: 'personal' })).remote_wipe?.ok, true);
    await D.declareCore({ slotKey: 'decision_style', value: 'D 파기 뒤 기억' });
    assert.equal((await D.syncNow({ compartmentId: 'personal' })).ok, true);
    const server = await srv.get('personal');
    assert.equal(server.status, 'active');
    assert.equal(server.wipeEpoch, 1);
    assert.ok(server.lastWipeId);
    // C: 동기화를 켜기 전 이 기기에서만 두 번 파기(에포크 2)하고 새 기억을 쓴다
    await C.selectCategory({ categoryId: 'work_chief' });
    for (let i = 0; i < 2; i++) {
      await C.requestWipe({ compartmentId: 'personal' });
      await C.finalizeWipe({ compartmentId: 'personal' });
    }
    assert.equal((await C.snapshot({ compartmentId: 'personal' })).wipe_epoch, 2);
    await C.declareCore({ slotKey: 'conclusion_order', value: 'C 로컬 새 기억' });
    await C.setCloudSync({ enabled: true, compartmentId: 'personal' });
    const c1 = await C.syncNow({ compartmentId: 'personal' });
    assert.equal(c1.ok, true, JSON.stringify(c1.sync_result || c1.code));
    assert.equal(c1.universal_core.conclusion_order?.value, 'C 로컬 새 기억', '로컬 새 기억 보존');
    assert.equal(c1.universal_core.decision_style?.value, 'D 파기 뒤 기억', '서버 기억도 합침');
    assert.equal(c1.wipe_epoch, 1, '로컬 에포크를 서버에 맞춤');
    const after = await srv.get('personal');
    assert.equal(after.status, 'active');
    assert.equal(after.wipeEpoch, 1, '서버를 지우지 않는다');
  });
  // ── 3회차(r3) 회귀 시험 ─────────────────────────────────────────────
  test('GA8 · GA2 · GA6: 키 순서가 바뀐 정상 봉투는 복호화하고, 평문 속 표식 글자는 평문, 깨진 봉투는 DECRYPT_FAILED', () => {
    const key = { kid: 'kid-r3-ga8', dek: crypto.randomBytes(32) };
    const ctx = { subjectHash: 'a'.repeat(64), compartmentId: 'personal', fileKind: 'ledger' };
    const sealed = motifCrypto.encryptMotifContent('키 순서 무관', key, ctx);
    const doc = JSON.parse(sealed);
    const reordered = JSON.stringify({ v: doc.v, schema: doc.schema, alg: doc.alg, kid: doc.kid, iv: doc.iv, tag: doc.tag, ct: doc.ct }) + '\n';
    assert.equal(motifCrypto.looksLikeEnvelope(reordered), true);
    assert.equal(motifCrypto.isEncryptedContent(reordered), true);
    assert.equal(motifCrypto.decryptMotifContent(reordered, key, ctx).plaintext, '키 순서 무관');
    // GA2: 평문 원장(여러 줄 · 한 줄) 안의 표식 글자는 봉투가 아니다
    const ndjson = '{"id":"ev-1","payload":{"note":"\\"schema\\":\\"SYNK-MOTIF-ENC-1\\""}}\n{"id":"ev-2","payload":{"v":1}}\n';
    assert.equal(motifCrypto.looksLikeEnvelope(ndjson), false);
    assert.equal(motifCrypto.decryptMotifContent(ndjson, key, ctx).wasPlaintext, true);
    const single = JSON.stringify({ v: 1, note: 'SYNK-MOTIF-ENC-1' });
    assert.equal(motifCrypto.isEncryptedContent(single), false);
    // GA6: 깨진 봉투(정상 순서 · 바뀐 순서)는 평문으로 폴백하지 않는다
    assert.throws(() => motifCrypto.decryptMotifContent(sealed.slice(0, 60), key, ctx), err => err.code === 'DECRYPT_FAILED');
    assert.throws(() => motifCrypto.decryptMotifContent(reordered.slice(0, 70), key, ctx), err => err.code === 'DECRYPT_FAILED');
    assert.throws(() => motifCrypto.decryptMotifContent(JSON.stringify({ v: 1, schema: 'SYNK-MOTIF-ENC-1', alg: 'A256GCM' }), key, ctx), err => err.code === 'DECRYPT_FAILED');
  });

  test('CA8: 동봉 Node 폴더 · 파일에 그룹 쓰기 권한이 있으면 MOTIF_NODE_WRITABLE로 거부한다', { skip: process.platform === 'win32' }, async () => {
    const env = await makeTempEnv('synk-motif-p2-ca8-');
    try {
      const dir = path.join(env.root, 'motif-node');
      fs.mkdirSync(dir);
      fs.chmodSync(dir, 0o755);
      const bin = path.join(dir, 'node');
      fs.writeFileSync(bin, 'x');
      fs.chmodSync(bin, 0o755);
      assert.equal(binder.checkBundledBinaryGuard(bin, dir, 'linux'), null);
      fs.chmodSync(dir, 0o775);
      assert.equal(binder.checkBundledBinaryGuard(bin, dir, 'linux'), 'MOTIF_NODE_WRITABLE', '그룹 쓰기 폴더');
      fs.chmodSync(dir, 0o755);
      fs.chmodSync(bin, 0o775);
      assert.equal(binder.checkBundledBinaryGuard(bin, dir, 'linux'), 'MOTIF_NODE_WRITABLE', '그룹 쓰기 파일');
    } finally {
      await env.cleanup();
    }
  });

  test('GA22 · CA9 · GA24: 동기화 클라이언트는 토큰을 받은 직후 beforeSend로 막고, 실제 전송 여부(dispatched)를 돌려준다', async () => {
    const { createMotifSyncClient } = require('../src/solio-motif-sync-client.cjs');
    const held = { id: 'u', generation: 1 };
    let gen = 1;
    let fetchCalls = 0;
    let order = [];
    const ok = { ok: true, status: 200, text: async () => JSON.stringify({ version: 1, compartmentId: 'personal', revision: 3 }) };
    const mk = (fetcher, getAccessToken = async () => { order.push('token'); return 'tok'; }) => createMotifSyncClient({
      getAccessToken,
      fetcher: async (...a) => { fetchCalls += 1; order.push('fetch'); return fetcher(...a); },
      sameLogin: h => h.id === 'u' && h.generation === gen,
      baseUrl: 'https://example.invalid/api',
    });
    const body = { compartmentId: 'personal' };
    // beforeSend 차단: 토큰 뒤 · fetch 전
    const blocked = await mk(async () => ok).pushCompartment(held, body, { beforeSend: async () => { order.push('gate'); return { ok: false, code: 'WIPE_PENDING' }; } });
    assert.deepEqual(order, ['token', 'gate']);
    assert.equal(fetchCalls, 0);
    assert.equal(blocked.code, 'WIPE_PENDING');
    assert.equal(blocked.dispatched, false);
    // 통과하면 보낸다
    order = [];
    const sent = await mk(async () => ok).pushCompartment(held, body, { beforeSend: async () => ({ ok: true }) });
    assert.equal(sent.ok, true);
    assert.deepEqual(order, ['token', 'fetch']);
    // 전송 뒤 네트워크 오류: dispatched true
    const lost = await mk(async () => { throw new TypeError('lost'); }).pushCompartment(held, body);
    assert.equal(lost.code, 'NETWORK');
    assert.equal(lost.dispatched, true);
    // 토큰 단계 네트워크 오류: dispatched false
    const pre = await mk(async () => ok, async () => { throw Object.assign(new Error('t'), { retryable: true }); }).pushCompartment(held, body);
    assert.equal(pre.code, 'NETWORK');
    assert.notEqual(pre.dispatched, true);
    // 전송 뒤 계정 전환: ACCOUNT_CHANGED · dispatched true
    const switched = await mk(async () => { gen = 2; return ok; }).pushCompartment(held, body);
    gen = 1;
    assert.equal(switched.code, 'ACCOUNT_CHANGED');
    assert.equal(switched.dispatched, true);
    // 서버의 명시적 거절도 전송은 된 것이다
    const refused = await mk(async () => ({ ok: false, status: 409, text: async () => JSON.stringify({ error: { code: 'SYNC_CONFLICT' } }) })).pushCompartment(held, body);
    assert.equal(refused.code, 'SYNC_CONFLICT');
    assert.equal(refused.dispatched, true);
  });

  test('GA9 · Carbon Q1: 보호기가 없을 때 e2e 키 캐시나 state · packets 암호 봉투만 남은 칸도 SECURE_STORAGE_UNAVAILABLE 코드로 닫는다', async () => {
    const env = await makeTempEnv('synk-motif-p2-ga9-');
    const userId = 'user-ga9';
    try {
      const prot = fakeProtector();
      const M1 = makeMotif(env, { userId, keyProtector: prot });
      await M1.selectCategory({ categoryId: 'work_chief' });
      await M1.declareCore({ slotKey: 'answer_length', value: '암호화된 기억' });
      M1.dispose();
      const dir = compDir(M1, userId);
      const stateEnv = fs.readFileSync(path.join(dir, 'state.json'), 'utf8');
      assert.equal(motifCrypto.looksLikeEnvelope(stateEnv), true);
      // 경우 1: dek.enc · 원장은 없고 e2e 키 캐시만 남았다
      fs.renameSync(path.join(dir, 'dek.enc'), path.join(env.root, 'dek.bak'));
      fs.renameSync(path.join(dir, 'ledger.jsonl'), path.join(env.root, 'ledger.bak'));
      fs.renameSync(path.join(dir, 'state.json'), path.join(env.root, 'state.bak'));
      if (fs.existsSync(path.join(dir, 'packets.json'))) fs.renameSync(path.join(dir, 'packets.json'), path.join(env.root, 'packets.bak'));
      fs.writeFileSync(path.join(dir, 'e2e-sync.key.enc'), prot.encryptString(JSON.stringify({ v: 1 })));
      const M2 = makeMotif(env, { userId });
      const s2 = await M2.snapshot();
      assert.equal(s2.ok, false);
      assert.equal(s2.code, 'SECURE_STORAGE_UNAVAILABLE');
      M2.dispose();
      // 경우 2: state.json 암호 봉투만 남았다(원장 · 키 파일 없음)
      fs.unlinkSync(path.join(dir, 'e2e-sync.key.enc'));
      fs.writeFileSync(path.join(dir, 'state.json'), stateEnv);
      const M3 = makeMotif(env, { userId });
      const s3 = await M3.snapshot();
      assert.equal(s3.ok, false);
      assert.equal(s3.code, 'SECURE_STORAGE_UNAVAILABLE');
      const w3 = await M3.declareCore({ slotKey: 'conclusion_order', value: '평문으로 쓰이면 안 됨' });
      assert.equal(w3.code, 'SECURE_STORAGE_UNAVAILABLE');
      assert.equal(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'), stateEnv, '봉투를 평문으로 덮어쓰지 않는다');
      M3.dispose();
      // 경우 3(GG6): packets.json 암호 봉투만 남았다(원장 · 상태 · 키 파일 없음)
      const packetsBak = path.join(env.root, 'packets.bak');
      assert.ok(fs.existsSync(packetsBak), 'packets.json 봉투가 만들어져 있었다');
      const packetsEnv = fs.readFileSync(packetsBak, 'utf8');
      assert.equal(motifCrypto.looksLikeEnvelope(packetsEnv), true);
      fs.unlinkSync(path.join(dir, 'state.json'));
      fs.writeFileSync(path.join(dir, 'packets.json'), packetsEnv);
      const M4 = makeMotif(env, { userId });
      const s4 = await M4.snapshot();
      assert.equal(s4.ok, false);
      assert.equal(s4.code, 'SECURE_STORAGE_UNAVAILABLE');
      assert.equal((await M4.declareCore({ slotKey: 'conclusion_order', value: '평문으로 쓰이면 안 됨' })).code, 'SECURE_STORAGE_UNAVAILABLE');
      assert.equal(fs.readFileSync(path.join(dir, 'packets.json'), 'utf8'), packetsEnv, 'packets 봉투를 평문으로 덮어쓰지 않는다');
      M4.dispose();
    } finally {
      await env.cleanup();
    }
  });

  test('Carbon Q1: runAuthorized 안에서 DECRYPT_FAILED가 나면 미처리 예외가 아니라 코드로 돌려준다', async () => {
    const env = await makeTempEnv('synk-motif-p2-q1-');
    const userId = 'user-q1';
    try {
      const M = makeMotif(env, { userId, keyProtector: fakeProtector() });
      await M.selectCategory({ categoryId: 'work_chief' });
      await M.declareCore({ slotKey: 'answer_length', value: '손상될 기억' });
      const dir = compDir(M, userId);
      const raw = fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8');
      fs.writeFileSync(path.join(dir, 'ledger.jsonl'), raw.slice(0, 80)); // 깨진 봉투
      const snap = await M.snapshot();
      assert.equal(snap.ok, false);
      assert.equal(snap.code, 'DECRYPT_FAILED');
      M.dispose();
    } finally {
      await env.cleanup();
    }
  });

  test('GA10: 스냅샷은 meta 가드와 원장 읽기를 한 칸 잠금 안에서 해, 잠금 대기 중 켜진 삭제 유예의 원장을 읽지 않는다', async () => {
    const env = await makeTempEnv('synk-motif-p2-ga10-');
    const userId = 'user-ga10';
    try {
      const M = makeMotif(env, { userId, keyProtector: fakeProtector() });
      await M.selectCategory({ categoryId: 'work_chief' });
      await M.declareCore({ slotKey: 'answer_length', value: '읽히면 안 되는 기억' });
      await M.snapshot();
      const dir = compDir(M, userId);
      let snapPromise;
      await withFileLock(path.join(dir, '.motif.lock'), async () => {
        snapPromise = M.snapshot();
        await new Promise(r => setTimeout(r, 200));
        const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
        fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ ...meta, pending_wipe: { requested_at: new Date().toISOString(), finalize_at: '2099-01-01T00:00:00.000Z', target_wipe_epoch: 1 } }));
      }, { rootBoundary: M.storeDir });
      const snap = await snapPromise;
      assert.equal(snap.ok, true);
      assert.ok(snap.pending_wipe, '잠금 안에서 다시 읽은 유예 상태');
      assert.deepEqual(snap.universal_core, {}, '유예 중 원장 본문을 읽지 않는다');
      M.dispose();
    } finally {
      await env.cleanup();
    }
  });

  test('GA18: bindMcp는 칸 잠금을 기다리는 사이 계정이 바뀌면 이전 계정 토큰을 만들지 않는다', async () => {
    const env = await makeTempEnv('synk-motif-p2-ga18-');
    const userId = 'user-ga18';
    try {
      const auth = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: userId, is_adult_verified: true } };
      const M = makeMotif(env, { userId, auth });
      await M.selectCategory({ categoryId: 'work_chief' });
      await M.declareCore({ slotKey: 'answer_length', value: '계정 전환 경합' });
      await M.snapshot();
      const dir = compDir(M, userId);
      let bindPromise;
      await withFileLock(path.join(dir, '.motif.lock'), async () => {
        bindPromise = M.bindMcp({ hostId: 'claude_cli' });
        await new Promise(r => setTimeout(r, 200));
        auth.sessionGeneration = 2; // 잠금 대기 중 다시 로그인
      }, { rootBoundary: M.storeDir });
      const res = await bindPromise;
      assert.equal(res.ok, false);
      assert.equal(res.code, 'AUTH_CHANGED');
      const tokensFile = path.join(M.storeDir, 'tokens.json');
      const tokens = fs.existsSync(tokensFile) ? JSON.parse(fs.readFileSync(tokensFile, 'utf8')).tokens : [];
      assert.equal(tokens.length, 0, '이전 계정 토큰을 만들지 않는다');
      M.dispose();
    } finally {
      await env.cleanup();
    }
  });

  test('GA19: 두 호스트를 동시에 해제해도 마지막 해제에서 rekey_due와 DEK 회전이 빠지지 않는다', async () => {
    const env = await makeTempEnv('synk-motif-p2-ga19-');
    const userId = 'user-ga19';
    try {
      const prot = fakeProtector();
      const pr = motifCrypto.createKeyProtector({ keyProtector: prot });
      for (let round = 0; round < 3; round++) {
        const M = makeMotif(env, { userId, keyProtector: prot });
        await M.selectCategory({ categoryId: 'work_chief' });
        await M.declareCore({ slotKey: 'answer_length', value: `동시 해제 ${round}` });
        assert.equal((await M.bindMcp({ hostId: 'claude_cli' })).ok, true);
        assert.equal((await M.bindMcp({ hostId: 'gemini_cli' })).ok, true);
        const dir = compDir(M, userId);
        const kidBefore = (await motifCrypto.readKeyring(dir, pr)).current.kid;
        const [u1, u2] = await Promise.all([M.unbindMcp({ hostId: 'claude_cli' }), M.unbindMcp({ hostId: 'gemini_cli' })]);
        assert.equal(u1.ok, true, JSON.stringify(u1.code));
        assert.equal(u2.ok, true, JSON.stringify(u2.code));
        const tokens = JSON.parse(fs.readFileSync(path.join(M.storeDir, 'tokens.json'), 'utf8')).tokens;
        assert.equal(tokens.filter(t => !t.revoked_at || t.wrapped_dek).length, 0, '살아 있거나 래핑 DEK를 가진 토큰 0개');
        const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
        assert.notEqual(meta.rekey_due, true, 'rekey_due가 남지 않는다(회전 완료)');
        assert.equal(fs.existsSync(path.join(dir, 'rekey-due.json')), false);
        const kidAfter = (await motifCrypto.readKeyring(dir, pr)).current.kid;
        assert.notEqual(kidAfter, kidBefore, '마지막 해제 뒤 DEK가 회전됐다');
        assert.equal((await M.snapshot()).universal_core.answer_length?.value, `동시 해제 ${round}`);
        M.dispose();
      }
    } finally {
      await env.cleanup();
    }
  });

  test('실제 HTTP: GA14 · GA20 · GA21 · 서버 6회차(새 wipeId)', async t => {
    const srv = await startCompanyServer(t);
    const envs = await Promise.all(['a', 'b'].map(n => makeTempEnv(`synk-motif-p2-r3${n}-`)));
    const made = [];
    // 정리 순서: 인스턴스를 먼저 닫고 기동 정리가 끝난 뒤에 임시 폴더를 지운다(지운 폴더의 잠금 파일에 늦게 닿지 않게)
    t.after(async () => {
      for (const M of made) M.dispose();
      await Promise.all(made.map(M => M.whenBootSweepDone()));
      await Promise.all(envs.map(e => e.cleanup()));
    });
    const account = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: ALICE, is_adult_verified: true } };
    const fa = sniffFetch();
    const fb = sniffFetch();
    const protA = fakeProtector();
    const A = makeMotif(envs[0], { auth: account, getAccessToken: async () => 'tok-alice', fetcher: fa.fetcher, syncBaseUrl: srv.baseUrl, keyProtector: protA });
    const B = makeMotif(envs[1], { auth: account, getAccessToken: async () => 'tok-alice', fetcher: fb.fetcher, syncBaseUrl: srv.baseUrl, keyProtector: fakeProtector() });
    made.push(A, B);
    const sh = subjectHashOf(ALICE);
    const aDir = path.join(A.storeDir, sh, 'personal');
    const bDir = path.join(B.storeDir, sh, 'personal');
    const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
    const pr = motifCrypto.createKeyProtector({ keyProtector: protA });
    const aLedger = async () => {
      const ring = await motifCrypto.readKeyring(aDir, pr);
      return motifCrypto.decryptMotifContent(fs.readFileSync(path.join(aDir, 'ledger.jsonl'), 'utf8'), ring, { subjectHash: sh, compartmentId: 'personal', fileKind: 'ledger' })
        .plaintext.split('\n').filter(Boolean).map(l => JSON.parse(l));
    };

    await A.selectCategory({ categoryId: 'work_chief' });
    await A.declareCore({ slotKey: 'answer_length', value: 'A 처음 기억' });
    await A.setCompanySync({ enabled: true });
    for (const comp of ['personal', 'company']) {
      await A.setCloudSync({ enabled: true, compartmentId: comp });
      assert.equal((await A.syncNow({ compartmentId: comp })).ok, true);
    }
    await B.setCloudSync({ enabled: true, compartmentId: 'personal' });
    assert.equal((await B.syncNow({ compartmentId: 'personal' })).ok, true);

    // GA20: sync.json에는 적혔지만 원장 삭제 전에 꺼진(아직 살아 있는) 사건은 서버로 보내지 않고 대기열에서 뺀다
    const liveEv = (await aLedger()).find(ev => /A 처음 기억/.test(JSON.stringify(ev.payload || {})));
    assert.ok(liveEv);
    const sdocA = readJson(path.join(aDir, 'sync.json'));
    fs.writeFileSync(path.join(aDir, 'sync.json'), JSON.stringify({ ...sdocA, pending_cascade_ids: [liveEv.id] }));
    await A.declareCore({ slotKey: 'decision_style', value: 'A 두 번째' });
    assert.equal((await A.syncNow({ compartmentId: 'personal' })).ok, true);
    assert.equal(((await srv.get('company')).personalDeletedSourceEventIds || []).includes(liveEv.id), false, '살아 있는 사건 ID는 서버 연쇄 삭제로 가지 않는다');
    assert.deepEqual(readJson(path.join(aDir, 'sync.json')).pending_cascade_ids, [], '미완료 삭제 ID를 대기열에서 정리');
    assert.equal((await A.snapshot({ compartmentId: 'personal' })).universal_core.answer_length?.value, 'A 처음 기억');

    // GA14: 원격 꾸러미 meta에만 있는 미성년 재잠금도 병합 뒤 영속화하고 스냅샷에 보인다
    assert.equal((await B.syncNow({ compartmentId: 'personal' })).ok, true);
    const bMeta = readJson(path.join(bDir, 'meta.json'));
    fs.writeFileSync(path.join(bDir, 'meta.json'), JSON.stringify({ ...bMeta, minor_relocked: true }));
    const bSnap = await B.snapshot({ compartmentId: 'personal' });
    assert.equal(bSnap.minor_relocked, true, 'meta의 재잠금이 스냅샷에 보인다');
    await B.declareCore({ slotKey: 'conclusion_order', value: 'B 기억' });
    assert.equal((await B.syncNow({ compartmentId: 'personal' })).ok, true);
    assert.equal((await srv.get('personal')).bundle?.meta?.minor_relocked, true, 'B가 올린 꾸러미 meta에 재잠금이 실린다');
    const aMerged = await A.syncNow({ compartmentId: 'personal' });
    assert.equal(aMerged.ok, true);
    assert.equal(readJson(path.join(aDir, 'meta.json')).minor_relocked, true, 'A가 병합 결과를 영속화');
    assert.equal(aMerged.minor_relocked, true);

    // 서버 6회차 · GG1: 다른 기기가 같은 세대에서 파기를 마친 뒤 새 기억을 올렸으면 세대를 올려 다시 파기하지 않는다(신세대 기억 보존)
    await A.requestWipe({ compartmentId: 'personal' });
    fa.ctl.failPost = '/wipe';
    const aw = await A.finalizeWipe({ compartmentId: 'personal' });
    fa.ctl.failPost = null;
    assert.equal(aw.remote_wipe?.ok, false);
    const firstWipeId = readJson(path.join(aDir, 'sync.json')).pending_remote_wipe?.wipeId;
    assert.ok(firstWipeId);
    await B.requestWipe({ compartmentId: 'personal' });
    assert.equal((await B.finalizeWipe({ compartmentId: 'personal' })).remote_wipe?.ok, true);
    await B.declareCore({ slotKey: 'decision_style', value: 'B 파기 뒤 새 기억' });
    assert.equal((await B.syncNow({ compartmentId: 'personal' })).ok, true);
    const bRow = await srv.get('personal');
    assert.equal(bRow.status, 'active');
    const aRetry = await A.syncNow({ compartmentId: 'personal' });
    assert.equal(aRetry.ok, true, JSON.stringify(aRetry.sync_result || aRetry.code));
    const afterRetry = await srv.get('personal');
    assert.equal(afterRetry.status, 'active', 'GG1: 신세대 기억이 지워지지 않는다');
    assert.equal(afterRetry.wipeEpoch, bRow.wipeEpoch, 'GG1: 파기 세대를 더 올리지 않는다');
    assert.equal(afterRetry.lastWipeId, bRow.lastWipeId);
    assert.notEqual(afterRetry.lastWipeId, firstWipeId);
    assert.match(JSON.stringify(afterRetry.bundle || {}), /B 파기 뒤 새 기억/, 'GG1: 서버에 B의 신세대 기억이 남는다');
    assert.equal(aRetry.universal_core.decision_style?.value, 'B 파기 뒤 새 기억', 'A도 최신 세대를 받는다');
    const aSyncDoc = readJson(path.join(aDir, 'sync.json'));
    assert.equal(aSyncDoc.pending_remote_wipe, null, '보류 파기는 superseded로 정리');
    assert.equal(aSyncDoc.last_wipe_id, afterRetry.lastWipeId);

    // GA21: 원격 에포크가 로컬보다 낮으면 wipeId가 달라도 원격 파기를 적용하지 않는다(로컬 새 기억 보존)
    assert.equal((await A.syncNow({ compartmentId: 'personal' })).ok, true);
    await A.requestWipe({ compartmentId: 'personal' });
    fa.ctl.failPost = '/wipe';
    await A.finalizeWipe({ compartmentId: 'personal' });
    fa.ctl.failPost = null;
    await A.declareCore({ slotKey: 'answer_length', value: 'A 로컬 파기 뒤 새 기억' });
    const localEpoch = (await A.snapshot({ compartmentId: 'personal' })).wipe_epoch;
    const remoteRow = await srv.get('personal');
    assert.ok(localEpoch > remoteRow.wipeEpoch);
    // 예약이 사라지고 다른 wipeId만 남은 상태(옛 판 sync.json)
    const sd = readJson(path.join(aDir, 'sync.json'));
    fs.writeFileSync(path.join(aDir, 'sync.json'), JSON.stringify({ ...sd, pending_remote_wipe: null, last_wipe_id: crypto.randomUUID() }));
    const a21 = await A.syncNow({ compartmentId: 'personal' });
    assert.equal(a21.ok, true, JSON.stringify(a21.sync_result || a21.code));
    assert.equal(a21.universal_core.answer_length?.value, 'A 로컬 파기 뒤 새 기억', '낮은 원격 에포크로 로컬 새 기억을 지우지 않는다');
    assert.ok(a21.wipe_epoch >= localEpoch, '로컬 에포크가 내려가지 않는다');
  });
}

// ── 2026-12-07 바인더 회귀 시험(GA3 · A1 · GA4 · A6) ──

// 패키징 Electron 경로(findSystemNode · null 반환)를 일반 Node 시험에서 밟도록 process.versions.electron을 잠시 흉내 낸다
async function withFakeElectron(fn) {
  const had = Object.prototype.hasOwnProperty.call(process.versions, 'electron');
  const prev = process.versions.electron;
  Object.defineProperty(process.versions, 'electron', { value: '99.0.0', configurable: true, enumerable: true, writable: true });
  try {
    return await fn();
  } finally {
    if (had) Object.defineProperty(process.versions, 'electron', { value: prev, configurable: true, enumerable: true, writable: true });
    else delete process.versions.electron;
  }
}

// 동봉 Node 자리(resources/motif-node/<name>)에 실행 가능한 바이너리를 두고 실제 핀을 돌려준다
function stageBundled(resources, name = process.platform === 'win32' ? 'node.exe' : 'node') {
  const dir = path.join(resources, 'motif-node');
  fs.mkdirSync(dir, { recursive: true });
  // CF7: umask 002 환경에서도 상위 resources 폴더까지 그룹 쓰기 없이 맞춘다
  if (process.platform !== 'win32') { fs.chmodSync(resources, 0o755); fs.chmodSync(dir, 0o755); }
  const bin = path.join(dir, name);
  // E1: 원본 node와 inode를 공유하지 않도록 늘 복사한다(뒤의 chmod · 변조가 원본을 바꾸지 않게)
  fs.copyFileSync(process.execPath, bin);
  if (process.platform !== 'win32') fs.chmodSync(bin, 0o755);
  return { dir, bin, pin: sha256File(bin) };
}

test('GA3: 거절된 동봉 Node 폴더가 PATH에 있어도(직접 또는 심볼릭 링크) system으로 다시 채택하지 않는다', async () => {
  const env = await makeTempEnv('synk-motif-p2-ga3-');
  try {
    const resources = path.join(env.root, 'resources');
    const { dir, bin } = stageBundled(resources);
    const realBin = fs.realpathSync(bin);
    const tamperedPin = 'f'.repeat(64);

    // findSystemNode 단독: 제외 폴더를 넘기면 그 폴더의 바이너리를 고르지 않는다
    assert.equal(binder.findSystemNode(process.platform, { PATH: dir }), bin, '제외 없이는 PATH 첫 후보');
    const excluded = binder.findSystemNode(process.platform, { PATH: dir }, { excludeDir: dir });
    assert.notEqual(excluded, bin, 'GA3: 제외 폴더의 바이너리는 후보가 아님');

    await withFakeElectron(async () => {
      const runner = binder.resolveNodeRunner({ resourcesPath: resources, motifNodeSha256: tamperedPin, env: { PATH: dir }, packaged: false });
      assert.ok(runner, 'electron_dev 또는 다른 system 대체는 허용');
      assert.equal(runner.bundledCode, 'MOTIF_NODE_HASH_MISMATCH');
      assert.notEqual(runner.command, bin, 'GA3: 변조로 거절된 동봉 바이너리가 PATH 경유 system으로 재선택되면 안 된다');

      if (process.platform !== 'win32') {
        // PATH의 다른 폴더에 동봉 바이너리를 가리키는 심볼릭 링크를 둬도 실경로 비교로 걸러 낸다
        const shimDir = path.join(env.root, 'shim');
        fs.mkdirSync(shimDir, { recursive: true });
        fs.symlinkSync(bin, path.join(shimDir, 'node'));
        const viaLink = binder.resolveNodeRunner({ resourcesPath: resources, motifNodeSha256: tamperedPin, env: { PATH: shimDir }, packaged: false });
        assert.ok(viaLink);
        assert.notEqual(viaLink.command, path.join(shimDir, 'node'), 'GA3: 심볼릭 링크로 가리킨 거절 바이너리도 제외');
        assert.notEqual(fs.realpathSync(viaLink.command), realBin);
      }

      // Windows 규칙: 대소문자만 다른 경로도 같은 폴더로 본다
      const winRes = path.join(env.root, 'winres');
      const win = stageBundled(winRes, 'node.exe');
      const upperDir = process.platform === 'win32' ? win.dir.toUpperCase() : win.dir;
      const winRunner = binder.resolveNodeRunner({ platform: 'win32', resourcesPath: winRes, motifNodeSha256: tamperedPin, env: { PATH: upperDir }, packaged: false });
      assert.ok(winRunner);
      assert.equal(winRunner.bundledCode, 'MOTIF_NODE_HASH_MISMATCH');
      assert.notEqual(winRunner.source, 'system', 'GA3(win32): 거절된 node.exe를 system으로 재선택하지 않는다');
    });

    // 정상 핀이면 여전히 bundled
    const ok = binder.resolveNodeRunner({ resourcesPath: resources, motifNodeSha256: sha256File(bin), env: { PATH: dir } });
    assert.equal(ok.source, 'bundled');
  } finally {
    await env.cleanup();
  }
});

test('A1 · GA4: 핀이 적힌 설정인데 동봉 Node를 못 쓰거나(변조 · 없음) 설정의 실행 파일이 사라졌으면 연결됨이 아니라 재연결 필요다', async () => {
  const env = await makeTempEnv('synk-motif-p2-ga4-');
  try {
    const resources = path.join(env.root, 'resources');
    const { bin, pin } = stageBundled(resources);
    const rawToken = 'smtf_' + crypto.randomBytes(16).toString('hex');
    const tokens = [{
      token_id: 'tok-ga4',
      token_sha256: crypto.createHash('sha256').update(rawToken).digest('hex'),
      host_id: 'claude_cli',
      subject_hash: 'sh-ga4',
      compartment_id: 'personal',
      wipe_epoch: 0,
    }];
    const writeEntry = entry => fs.writeFileSync(
      binder.resolveHostConfigPath('claude_cli', hostOpts(env)),
      JSON.stringify({ mcpServers: { [binder.SERVER_KEY]: entry } }, null, 2) + '\n',
    );
    const inspect = async runnerOpts => (await binder.inspectHostStatuses({
      tokens, subjectHash: 'sh-ga4', compartmentId: 'personal', wipeEpoch: 0, envOpts: hostOpts(env), runnerOpts,
    })).find(h => h.id === 'claude_cli');

    writeEntry({ command: bin, args: ['srv.cjs'], env: { SYNK_MOTIF_TOKEN: rawToken, SYNK_MOTIF_STORE_DIR: env.userData, SYNK_MOTIF_NODE_SHA256: pin } });
    assert.equal((await inspect({ resourcesPath: resources, motifNodeSha256: pin })).status, 'connected', '정상 동봉 핀 · 명령 일치');

    // 동봉 Node가 변조돼 대체 실행기로 떨어짐(bundledPin 없음) → 옛 핀 설정은 기동 즉시 막힌다
    const tampered = await inspect({ resourcesPath: resources, motifNodeSha256: 'f'.repeat(64) });
    assert.equal(tampered.status, 'needs_rebind', 'A1: 동봉 런타임 거절 뒤 핀 설정을 연결됨으로 보이면 안 된다');
    assert.equal(tampered.statusLabel, '재연결 필요');
    assert.equal(tampered.tokenId, 'tok-ga4');
    // 동봉 런타임 폴더 자체가 없음
    assert.equal((await inspect({ resourcesPath: path.join(env.root, 'no-resources'), motifNodeSha256: pin })).status, 'needs_rebind');

    // GA4: 설정의 실행 파일이 디스크에 없으면(핀 없음 · system 실행기) 재연결 필요
    const gone = path.join(env.root, 'gone', process.platform === 'win32' ? 'node.exe' : 'node');
    writeEntry({ command: gone, args: ['srv.cjs'], env: { SYNK_MOTIF_TOKEN: rawToken, SYNK_MOTIF_STORE_DIR: env.userData } });
    assert.equal((await inspect(null)).status, 'needs_rebind', 'GA4: 없는 실행 파일을 가리키는 설정은 연결됨이 아니다');
    assert.equal((await inspect({ nodeExecutable: process.execPath })).status, 'needs_rebind');

    // 대조군: 존재하는 system 실행기 · 핀 없음 → 연결됨
    writeEntry({ command: process.execPath, args: ['srv.cjs'], env: { SYNK_MOTIF_TOKEN: rawToken, SYNK_MOTIF_STORE_DIR: env.userData } });
    assert.equal((await inspect({ nodeExecutable: process.execPath })).status, 'connected');
  } finally {
    await env.cleanup();
  }
});

test('A6: 패키징판에서 실행기를 하나도 못 찾아도 runtime_status.bundled_rejected에 동봉 Node 거절 사유를 그대로 싣는다', async () => {
  const env = await makeTempEnv('synk-motif-p2-a6-');
  try {
    const resources = path.join(env.root, 'resources');
    stageBundled(resources, 'node.exe');
    await withFakeElectron(async () => {
      // win32 규칙 + 빈 PATH · ProgramFiles 없음 → system 후보 0개, 패키징이라 electron_dev도 없음
      const opts = { platform: 'win32', env: {}, packaged: true, resourcesPath: resources, motifNodeSha256: 'f'.repeat(64) };
      assert.equal(binder.resolveNodeRunner(opts), null);
      const status = binder.inspectRuntimeStatus(opts);
      assert.equal(status.source, 'missing');
      assert.equal(status.ok, false);
      assert.equal(status.bundled_rejected, 'MOTIF_NODE_HASH_MISMATCH', 'A6: 뭉뚱그린 MOTIF_NODE_UNAVAILABLE 대신 실제 거절 코드');
      const noPin = binder.inspectRuntimeStatus({ ...opts, motifNodeSha256: null });
      assert.equal(noPin.bundled_rejected, 'MOTIF_NODE_PIN_MISSING');
      const noDir = binder.inspectRuntimeStatus({ ...opts, resourcesPath: path.join(env.root, 'none') });
      assert.equal(noDir.bundled_rejected, 'MOTIF_NODE_MISSING');
    });
  } finally {
    await env.cleanup();
  }
});

// ── 2026-12-07 전수 지적 회귀 시험(옛 코드에서 실패 · 새 코드에서 통과) ─────────────────────────
const { createMotifSyncClient } = require('../src/solio-motif-sync-client.cjs');
const { setTimeout: sleep } = require('node:timers/promises');

const readJsonFile = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const plainLedgerOf = dir => fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
const compDirOf = (M, userId, comp) => path.join(M.storeDir, subjectHashOf(userId), comp);

async function decryptedLedgerOf(M, comp, prot, userId = ALICE) {
  const dir = compDirOf(M, userId, comp);
  const raw = fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8');
  const ring = await motifCrypto.readKeyring(dir, motifCrypto.createKeyProtector({ keyProtector: prot }));
  return motifCrypto.decryptMotifContent(raw, ring, { subjectHash: subjectHashOf(userId), compartmentId: comp, fileKind: 'ledger' })
    .plaintext.split('\n').filter(Boolean).map(l => JSON.parse(l));
}

// 요청을 기록하고, 요청 앞(before) · 응답 뒤(after) 끼어들기와 가짜 응답(respond)을 넣을 수 있는 fetcher
function recFetch() {
  const ctl = { log: [], before: null, after: null, respond: null };
  const fetcher = async (url, init = {}) => {
    const u = new URL(String(url));
    const method = init.method || 'GET';
    let body = null;
    try { body = init.body ? JSON.parse(init.body) : null; } catch { body = null; }
    const rec = { method, path: u.pathname, body };
    ctl.log.push(rec);
    if (ctl.before) await ctl.before(rec);
    if (ctl.respond) {
      const fake = await ctl.respond(rec);
      if (fake) return fake;
    }
    const res = await globalThis.fetch(url, init);
    if (ctl.after) await ctl.after(rec);
    return res;
  };
  return { ctl, fetcher };
}

async function httpRig(t, names) {
  const srv = await startCompanyServer(t);
  const envs = await Promise.all(names.map(n => makeTempEnv(`synk-motif-p2-r${n}-`)));
  const made = [];
  t.after(async () => { for (const M of made) M.dispose(); await Promise.all(envs.map(e => e.cleanup())); });
  const account = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: ALICE, is_adult_verified: true } };
  const mk = (i, { tokenHook = null, extra = {} } = {}) => {
    const f = recFetch();
    const prot = fakeProtector();
    const M = makeMotif(envs[i], {
      auth: account,
      getAccessToken: async () => { if (tokenHook) await tokenHook(); return 'tok-alice'; },
      fetcher: f.fetcher,
      syncBaseUrl: srv.baseUrl,
      keyProtector: prot,
      ...extra,
    });
    made.push(M);
    return { M, f, prot, syncPath: comp => path.join(compDirOf(M, ALICE, comp), 'sync.json') };
  };
  return { srv, mk };
}

const E2E_PASS = 'regression-recovery-pass-1207';

// ── 1. solio-motif-crypto.cjs ──
test('GA1: 회전 확정 · 키링 교체 · 파기 회전 · E2E 캐시 삭제 뒤 칸 폴더에 옛 DEK가 담긴 임시 파일이 남지 않는다', async () => {
  const env = await makeTempEnv('synk-motif-p2-ga1r-');
  try {
    const pr = motifCrypto.createKeyProtector({ keyProtector: fakeProtector() });
    const dir = path.join(env.root, 'comp');
    await fsp.mkdir(dir, { recursive: true });
    const stale = ['.dek.enc.123.abcdef012345.tmp', 'dek.enc.tmp', 'dek.enc.tmp-9', '.e2e-sync.key.enc.1.bb.tmp',
      '.ledger.jsonl.77.aa.tmp', '.state.json.1.cc.tmp', 'packets.json.tmp'];
    const plant = () => { for (const n of stale) fs.writeFileSync(path.join(dir, n), 'old-sealed-dek'); };
    const left = () => stale.filter(n => fs.existsSync(path.join(dir, n)));
    fs.writeFileSync(path.join(dir, 'keep.txt'), 'x');
    await motifCrypto.loadOrCreateKeyring(dir, pr, env.root);
    const ops = {
      commitKeyRotation: async () => { await motifCrypto.beginKeyRotation(dir, pr, env.root); await motifCrypto.commitKeyRotation(dir, pr, env.root); },
      shredKeyring: () => motifCrypto.shredKeyring(dir, pr, env.root),
      beginWipeRotation: () => motifCrypto.beginWipeRotation(dir, pr, env.root),
      deleteE2eKeyCache: () => motifCrypto.deleteE2eKeyCache(dir, env.root),
    };
    for (const [name, op] of Object.entries(ops)) {
      plant();
      await op();
      assert.deepEqual(left(), [], `${name} 뒤 임시 파일 0개`);
    }
    assert.ok(fs.existsSync(path.join(dir, 'keep.txt')), '관계없는 파일은 지우지 않는다');
    assert.ok(fs.existsSync(path.join(dir, 'dek.enc')));
  } finally {
    await env.cleanup();
  }
});

test('GA5 · A2: dek가 깨진 키링은 KEYRING_UNREADABLE이고, 파기 회전은 새 키링으로 끝난다', async () => {
  const env = await makeTempEnv('synk-motif-p2-ga5r-');
  try {
    const pr = motifCrypto.createKeyProtector({ keyProtector: fakeProtector() });
    const dir = path.join(env.root, 'comp');
    await fsp.mkdir(dir, { recursive: true });
    for (const dek of ['not*base64!', Buffer.alloc(5).toString('base64')]) {
      fs.writeFileSync(path.join(dir, 'dek.enc'), pr.seal(JSON.stringify({ v: 2, current: { kid: 'k-broken1', dek }, previous: null })));
      await assert.rejects(motifCrypto.readKeyring(dir, pr), { code: 'KEYRING_UNREADABLE' });
      const ring = await motifCrypto.beginWipeRotation(dir, pr, env.root);
      assert.equal(ring.previous, null, '읽을 수 없는 옛 키는 버린다');
      assert.equal((await motifCrypto.readKeyring(dir, pr)).current.kid, ring.current.kid);
    }
  } finally {
    await env.cleanup();
  }
});

test('GA6: 첫 줄이 봉투 머리글이면 뒤에 원장 줄이 붙어도 평문으로 보지 않고 DECRYPT_FAILED로 닫는다', () => {
  const key = { kid: 'k-ga6-regress', dek: crypto.randomBytes(32) };
  const ctx = { subjectHash: 'abc123', compartmentId: 'personal', fileKind: 'ledger' };
  const envelope = motifCrypto.encryptMotifContent('[]', key, ctx);
  const tail = JSON.stringify({ id: 'ev-1', kind: 'core_declared', payload: { value: '평문 꼬리' } }) + '\n';
  for (const mixed of [envelope + tail, JSON.stringify({ kid: key.kid, v: 1, schema: 'SYNK-MOTIF-ENC-1' }) + '\n' + tail]) {
    assert.equal(motifCrypto.looksLikeEnvelope(mixed), true);
    assert.throws(() => motifCrypto.decryptMotifContent(mixed, key, ctx), { code: 'DECRYPT_FAILED' });
  }
  const plainNdjson = tail + JSON.stringify({ id: 'ev-2', kind: 'note', payload: { text: '"schema":"SYNK-MOTIF-ENC-1"' } }) + '\n';
  assert.equal(motifCrypto.looksLikeEnvelope(plainNdjson), false, '진짜 평문 원장은 그대로 평문');
  assert.equal(motifCrypto.decryptMotifContent(motifCrypto.encryptMotifContent('정상', key, ctx), key, ctx).plaintext, '정상');
});

test('GA7 · A5: E2E 봉투의 솔트 · scrypt 파라미터를 바꾸면 같은 키로도 열리지 않고, kid가 맞는데 열리지 않으면 E2E_ENVELOPE_INVALID다', () => {
  const k = crypto.randomBytes(32);
  const salt = motifCrypto.newE2eSalt();
  const ctx = { subjectHash: 'abc123', compartmentId: 'personal', wipeEpoch: 2 };
  const sealed = motifCrypto.sealE2eSyncPayload({ a: 1 }, k, salt, ctx);
  assert.deepEqual(motifCrypto.openE2eSyncPayload(sealed, k, ctx), { a: 1 });
  const mutations = [
    d => { d.kdf.salt = motifCrypto.newE2eSalt(); },
    d => { d.kdf.N = 1024; },
    d => { d.kdf.r = 1; },
    d => { d.kdf.p = 2; },
    d => { const ct = Buffer.from(d.ct, 'base64'); ct[0] ^= 1; d.ct = ct.toString('base64'); },
  ];
  for (const mut of mutations) {
    const doc = JSON.parse(sealed);
    mut(doc);
    assert.throws(() => motifCrypto.openE2eSyncPayload(JSON.stringify(doc), k, ctx), { code: 'E2E_ENVELOPE_INVALID' });
  }
  assert.throws(() => motifCrypto.openE2eSyncPayload(sealed, crypto.randomBytes(32), ctx), { code: 'E2E_PASSPHRASE_REQUIRED' }, '다른 키는 여전히 암호 필요');
});

test('A4: OS 보호기 encryptString 예외는 원문 없이 SECURE_STORAGE_UNAVAILABLE로 표준화한다', () => {
  const pr = motifCrypto.createKeyProtector({
    keyProtector: { isEncryptionAvailable: () => true, encryptString() { throw new Error('/home/someone/keyring secret'); }, decryptString: () => '' },
  });
  assert.throws(() => pr.seal('x'), err => err.code === 'SECURE_STORAGE_UNAVAILABLE' && !/secret|home/.test(err.message));
});

// ── 3. solio-motif-sync-client.cjs ──
function clientRig({ fetchImpl = null, token = async () => 'tok-1' } = {}) {
  const state = { current: { id: 'u-1', generation: 1 }, fetchCalls: 0 };
  const held = { id: 'u-1', generation: 1 };
  const client = createMotifSyncClient({
    getAccessToken: () => token(state),
    sameLogin: h => state.current.id === h.id && state.current.generation === h.generation,
    fetcher: async (url, init) => {
      state.fetchCalls += 1;
      if (fetchImpl) return fetchImpl(url, init, state);
      return new Response(JSON.stringify({ version: 1, compartmentId: 'personal', revision: 1 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
    baseUrl: 'https://example.invalid/api',
  });
  return { client, state, held };
}

test('GD4: 본문 직렬화 오류는 전송 전 실패(dispatched: false)이고 fetcher를 부르지 않는다', async () => {
  const { client, state, held } = clientRig();
  const res = await client.pushCompartment(held, { compartmentId: 'personal', bad: 10n });
  assert.equal(res.ok, false);
  assert.equal(res.dispatched, false);
  assert.equal(state.fetchCalls, 0);
});

test('GD2: beforeSend 직후 끼어든 마이크로태스크의 상태 변화도 syncGuard가 fetcher 호출과 같은 틱에서 막는다', async () => {
  const { client, state, held } = clientRig();
  let wiping = false;
  const res = await client.pushCompartment(held, { compartmentId: 'personal' }, {
    beforeSend: async () => { queueMicrotask(() => { wiping = true; }); return { ok: true }; },
    syncGuard: () => (wiping ? { ok: false, code: 'WIPE_PENDING' } : { ok: true }),
  });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'WIPE_PENDING');
  assert.equal(res.dispatched, false);
  assert.equal(state.fetchCalls, 0, '요청이 나가지 않았다');
  const ok = await client.pushCompartment(held, { compartmentId: 'personal' }, { syncGuard: () => ({ ok: true }) });
  assert.equal(ok.ok, true);
});

test('GD5: 배열 응답은 성공이 아니고, /wipe 성공은 version 1 · 같은 칸 응답만 인정한다', async () => {
  const arr = clientRig({ fetchImpl: () => new Response('[]', { status: 200 }) });
  assert.equal((await arr.client.manageRemoteMcpToken(arr.held, { action: 'list', compartmentId: 'personal' })).ok, false);
  const other = clientRig({ fetchImpl: () => new Response(JSON.stringify({ version: 1, compartmentId: 'company', revision: 3 }), { status: 200 }) });
  const wrong = await other.client.wipeCompartment(other.held, { compartmentId: 'personal', expectedRevision: 0, targetWipeEpoch: 1, wipeId: crypto.randomUUID() });
  assert.equal(wrong.ok, false, '다른 칸 응답은 파기 확정이 아니다');
  const noVer = clientRig({ fetchImpl: () => new Response(JSON.stringify({ compartmentId: 'personal', revision: 3 }), { status: 200 }) });
  assert.equal((await noVer.client.wipeCompartment(noVer.held, { compartmentId: 'personal', expectedRevision: 0, targetWipeEpoch: 1, wipeId: crypto.randomUUID() })).ok, false);
  const wipeId = crypto.randomUUID();
  const good = clientRig({ fetchImpl: () => new Response(JSON.stringify({ version: 1, compartmentId: 'personal', revision: 3, status: 'wiped', lastWipeId: wipeId, wipeEpoch: 1 }), { status: 200 }) });
  assert.equal((await good.client.wipeCompartment(good.held, { compartmentId: 'personal', expectedRevision: 0, targetWipeEpoch: 1, wipeId })).ok, true);
});

test('D2: 토큰 예외 · 빈 토큰 · 전송 예외 중에 계정이 바뀌었으면 LOGIN · NETWORK보다 ACCOUNT_CHANGED가 먼저다', async () => {
  const switched = { id: 'u-2', generation: 2 };
  const thrown = clientRig({ token: async state => { state.current = switched; throw Object.assign(new Error('x'), { retryable: true }); } });
  assert.equal((await thrown.client.pushCompartment(thrown.held, { compartmentId: 'personal' })).code, 'ACCOUNT_CHANGED');
  const empty = clientRig({ token: async state => { state.current = switched; return ''; } });
  assert.equal((await empty.client.pushCompartment(empty.held, { compartmentId: 'personal' })).code, 'ACCOUNT_CHANGED');
  const net = clientRig({ fetchImpl: (u, i, state) => { state.current = switched; throw new TypeError('down'); } });
  const r = await net.client.pushCompartment(net.held, { compartmentId: 'personal' });
  assert.equal(r.code, 'ACCOUNT_CHANGED');
  assert.equal(r.dispatched, true);
});

// ── 4. solio-motif-desktop.cjs(로컬) ──
test('GB2: 미성년 재잠금(meta)이 있으면 파기로 원장이 비어도 본인 인증 없이 adult · 원격 목적지 동의를 켤 수 없다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb2r-');
  const userId = 'user-gb2r';
  const M = makeMotif(env, { userId });
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '첫 기억' });
    const metaPath = path.join(compDirOf(M, userId, 'personal'), 'meta.json');
    fs.writeFileSync(metaPath, JSON.stringify({ ...readJsonFile(metaPath), minor_relocked: true }));
    await M.requestWipe({ compartmentId: 'personal' });
    const fin = await M.finalizeWipe({ compartmentId: 'personal' });
    assert.notEqual(fin.ok, false, JSON.stringify(fin.code));
    assert.equal(readJsonFile(metaPath).minor_relocked, true, '재잠금은 파기 뒤에도 meta에 남는다');
    assert.equal((await M.updateConsent({ ageStatus: 'adult' })).code, 'ADULT_VERIFICATION_REQUIRED');
    assert.equal((await M.updateConsent({ destinationId: 'remote_mcp:gemini_web', destinationConsented: true })).code, 'ADULT_VERIFICATION_REQUIRED');
    assert.notEqual((await M.updateConsent({ destinationId: 'remote_mcp:gemini_web', destinationConsented: false })).ok, false, '끄기는 허용');
  } finally {
    M.dispose();
    await env.cleanup();
  }
});

test('GB3 · B6: 연령 보호 격리 중 브리프 미리보기는 원장 · 패킷을 읽지 않고 빈 보호 응답을 준다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb3r-');
  const userId = 'user-gb3r';
  const M = makeMotif(env, { userId, keyProtector: fakeProtector() });
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '브리프에 나오면 안 됨' });
    assert.equal((await M.snapshot()).ok, true);
    const dir = compDirOf(M, userId, 'personal');
    const metaPath = path.join(dir, 'meta.json');
    fs.writeFileSync(metaPath, JSON.stringify({ ...readJsonFile(metaPath), access_quarantined: true }));
    // 원장을 읽으면 DECRYPT_FAILED가 나도록 머리글만 남은 깨진 봉투로 바꾼다
    fs.writeFileSync(path.join(dir, 'ledger.jsonl'), '{"schema":"SYNK-MOTIF-ENC-1","v":1,"broken"\n');
    const res = await M.previewBrief({ intentEnum: 'work_biz', taskSummary: '격리 확인' });
    assert.equal(res.ok, true, JSON.stringify(res.code));
    assert.equal(res.brief.blocked_quarantined, true);
    assert.deepEqual(res.brief.items, []);
    assert.doesNotMatch(res.card_text, /브리프에 나오면/);
  } finally {
    M.dispose();
    await env.cleanup();
  }
});

test('GB4 · B1: 회사 칸이 연령 확인 대기 중이어도 개인 개별 삭제는 회사 칸 연동 사본을 즉시 지운다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb4r-');
  const userId = 'user-gb4r';
  const M = makeMotif(env, { userId });
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '회사에도 가는 기억' });
    await M.setCompanySync({ enabled: true });
    const pDir = compDirOf(M, userId, 'personal');
    const cDir = compDirOf(M, userId, 'company');
    const mirrorLive = () => plainLedgerOf(cDir).some(ev => ev.kind === 'company_sync_mirrored' && !ev.purged && /회사에도 가는/.test(JSON.stringify(ev.payload || {})));
    assert.equal(mirrorLive(), true, '연동 사본이 있다');
    const src = plainLedgerOf(pDir).find(ev => ev.kind === 'core_declared' && /회사에도 가는/.test(JSON.stringify(ev.payload || {})));
    const cMetaPath = path.join(cDir, 'meta.json');
    fs.writeFileSync(cMetaPath, JSON.stringify({ ...readJsonFile(cMetaPath), pending_under_14_confirm: true }));
    const del = await M.deleteEvent({ eventId: src.id, compartmentId: 'personal' });
    assert.notEqual(del.ok, false, JSON.stringify(del.code));
    assert.equal(mirrorLive(), false, '회사 칸 사본이 즉시 지워진다');
    assert.equal(readJsonFile(cMetaPath).pending_under_14_confirm, true, '연령 확인 대기 표식은 그대로');
  } finally {
    M.dispose();
    await env.cleanup();
  }
});

test('GB5 · B2: 개인 파기 뒤 회사 사본 정리 전에 꺼졌으면 다음 기동이 표식을 보고 마저 지우고, 보호기가 막혀 있으면 표식을 보존한다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb5r-');
  const userId = 'user-gb5r';
  const M1 = makeMotif(env, { userId });
  let M2 = null;
  let M3 = null;
  try {
    await M1.declareCore({ slotKey: 'answer_length', value: '회사에도 가는 기억' });
    await M1.setCompanySync({ enabled: true });
    // GB5: 실제 sleep 대신 M1의 기동 정리가 끝난 뒤에 표식을 심는다(늦게 끝난 M1 정리가 표식을 지우지 않게)
    await M1.whenBootSweepDone();
    M1.dispose();
    const pMetaPath = path.join(compDirOf(M1, userId, 'personal'), 'meta.json');
    const cDir = compDirOf(M1, userId, 'company');
    const mirrorLive = () => plainLedgerOf(cDir).some(ev => ev.kind === 'company_sync_mirrored' && !ev.purged && /회사에도 가는/.test(JSON.stringify(ev.payload || {})));
    assert.equal(mirrorLive(), true);
    fs.writeFileSync(pMetaPath, JSON.stringify({ ...readJsonFile(pMetaPath), pending_company_wipe_cascade: true }));
    M2 = makeMotif(env, { userId, encryptionPolicy: 'strict' });
    assert.equal((await M2.snapshot()).code, 'SECURE_STORAGE_UNAVAILABLE');
    await M2.whenBootSweepDone();
    M2.dispose();
    assert.equal(readJsonFile(pMetaPath).pending_company_wipe_cascade, true, '보호기가 막혀 있으면 표식 보존');
    assert.equal(mirrorLive(), true);
    M3 = makeMotif(env, { userId });
    assert.equal((await M3.snapshot()).ok, true);
    assert.equal(mirrorLive(), false, '남은 회사 사본을 마저 지운다');
    assert.equal(readJsonFile(pMetaPath).pending_company_wipe_cascade, undefined, '정리가 끝난 뒤 표식을 지운다');
  } finally {
    M2?.dispose();
    M3?.dispose();
    await env.cleanup();
  }
});

test('GB5: 개인 칸 파기는 meta에 회사 사본 정리 표식을 남기고 정리가 끝나면 지운다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb5f-');
  const userId = 'user-gb5f';
  const M = makeMotif(env, { userId });
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '회사에도 가는 기억' });
    await M.setCompanySync({ enabled: true });
    await M.requestWipe({ compartmentId: 'personal' });
    await M.finalizeWipe({ compartmentId: 'personal' });
    const pMeta = readJsonFile(path.join(compDirOf(M, userId, 'personal'), 'meta.json'));
    assert.equal(pMeta.pending_company_wipe_cascade, undefined);
    assert.equal(pMeta.subject_id, userId, 'GB7: meta에 진짜 subject_id');
    const cDir = compDirOf(M, userId, 'company');
    assert.equal(plainLedgerOf(cDir).some(ev => ev.kind === 'company_sync_mirrored' && !ev.purged), false);
  } finally {
    M.dispose();
    await env.cleanup();
  }
});

test('GB6: sync.json이 손상되면 기본값(revision 0)으로 덮어쓰지 않고 오류로 멈춘다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb6r-');
  const userId = 'user-gb6r';
  const M = makeMotif(env, { userId });
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '기억' });
    await M.setCloudSync({ enabled: true });
    const sPath = path.join(compDirOf(M, userId, 'personal'), 'sync.json');
    const broken = '{"v":1,"enabled":true,"revision":7,"last_wipe_id":"w-1"';
    fs.writeFileSync(sPath, broken);
    let r;
    try { r = await M.setCloudSync({ enabled: false }); } catch (err) { r = { ok: false, code: err?.code || 'THROWN' }; }
    assert.notEqual(r?.ok, true);
    assert.equal(fs.readFileSync(sPath, 'utf8'), broken, '동기화 이력을 기본값으로 덮어쓰지 않는다');
  } finally {
    M.dispose();
    await env.cleanup();
  }
});

test('GB7: 로그아웃 상태 기동이 만료 파기를 확정해도 파기 머리글에 진짜 subject_id를 쓴다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb7r-');
  const userId = 'user-gb7r';
  const M1 = makeMotif(env, { userId, wipeGraceMs: 400 });
  let M2 = null;
  let M3 = null;
  try {
    await M1.declareCore({ slotKey: 'answer_length', value: '파기될 기억' });
    await M1.requestWipe({ compartmentId: 'personal' });
    M1.dispose(); // 유예 타이머를 지운 채 앱이 꺼진다
    const pDir = compDirOf(M1, userId, 'personal');
    assert.equal(readJsonFile(path.join(pDir, 'meta.json')).subject_id, userId, 'meta에 subject_id 기록');
    // 가상 시계: 실제 sleep 없이 유예(400ms)가 이미 지난 시각으로 기동한다
    M2 = makeMotif(env, { auth: { signedIn: false }, now: () => new Date(Date.now() + 60_000).toISOString() });
    await M2.whenBootSweepDone();
    assert.equal(readJsonFile(path.join(pDir, 'meta.json')).pending_wipe, null, '로그아웃 기동이 만료 파기를 확정');
    const header = plainLedgerOf(pDir).find(ev => ev.kind === 'wipe_header' || ev.kind === 'wipe_finalized');
    assert.equal(header?.subject_id, userId, '머리글에 subjectHash가 아니라 진짜 subject_id');
    M2.dispose();
    M3 = makeMotif(env, { userId });
    const snap = await M3.snapshot();
    assert.equal(snap.wipe_epoch, 1);
    assert.deepEqual(snap.universal_core, {});
  } finally {
    M2?.dispose();
    M3?.dispose();
    await env.cleanup();
  }
});

test('GC6 · C5: 서버에 봉인본이 있을 수 있는 칸은 동기화가 꺼져 있어도 E2E 끄기가 키 캐시와 client_sealed를 지우지 않는다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gc6r-');
  const userId = 'user-gc6r';
  const M = makeMotif(env, { userId, keyProtector: fakeProtector() });
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '기억' });
    const en = await M.enableE2eSync({ passphrase: E2E_PASS });
    assert.notEqual(en.ok, false, JSON.stringify(en.code));
    const dir = compDirOf(M, userId, 'personal');
    const sPath = path.join(dir, 'sync.json');
    assert.equal(readJsonFile(sPath).pending_mode_change, 'enable_e2e', 'GC2: 첫 동기화 전에도 켜기 예약 유지');
    for (const mark of [{ sync_attempted: true }, { remote_mode_seen: 'client_sealed' }, { status: 'e2e_passphrase_required' }]) {
      fs.writeFileSync(sPath, JSON.stringify({ ...readJsonFile(sPath), sync_attempted: false, remote_mode_seen: null, status: 'off', mode: 'client_sealed', ...mark }));
      await M.disableE2eSync({});
      const after = readJsonFile(sPath);
      assert.equal(after.mode, 'client_sealed', `${JSON.stringify(mark)}: client_sealed 유지`);
      assert.equal(after.pending_mode_change, 'disable_e2e');
      assert.ok(fs.existsSync(path.join(dir, motifCrypto.E2E_KEY_FILE)), '키 캐시 유지');
    }
  } finally {
    M.dispose();
    await env.cleanup();
  }
});

test('B4 · GB9: 지금 키와 다른 kid를 래핑한 옛 토큰은 previous가 없어도 다음 기동에서 폐기한다', async () => {
  const env = await makeTempEnv('synk-motif-p2-b4r-');
  const userId = 'user-b4r';
  const prot = fakeProtector();
  const M1 = makeMotif(env, { userId, keyProtector: prot });
  let M2 = null;
  try {
    await M1.declareCore({ slotKey: 'answer_length', value: '기억' });
    M1.dispose();
    const tokensPath = path.join(M1.storeDir, 'tokens.json');
    const doc = fs.existsSync(tokensPath) ? readJsonFile(tokensPath) : { tokens: [] };
    doc.tokens.push({
      token_id: 'tok-stalekid01', token_sha256: 'x'.repeat(64), subject_id: userId, subject_hash: subjectHashOf(userId),
      compartment_id: 'personal', host_id: 'claude_cli', wipe_epoch: 0, created_at: new Date().toISOString(), revoked_at: null,
      wrapped_dek: { v: 1, alg: 'A256GCM-HKDF', kid: 'k-old-rotated-away', iv: 'AAAAAAAAAAAAAAAA', tag: 'AAAAAAAAAAAAAAAAAAAAAA==', ct: 'AAAA' },
    });
    fs.writeFileSync(tokensPath, JSON.stringify(doc));
    M2 = makeMotif(env, { userId, keyProtector: prot });
    assert.equal((await M2.snapshot()).ok, true);
    const tok = readJsonFile(tokensPath).tokens.find(t => t.token_id === 'tok-stalekid01');
    assert.ok(tok.revoked_at, '옛 kid 토큰 폐기');
    assert.equal(tok.revoke_reason, 'KEY_ROTATED');
    assert.equal(tok.wrapped_dek, undefined, '래핑 DEK도 지운다');
  } finally {
    M2?.dispose();
    await env.cleanup();
  }
});

test('B3: 여러 칸 토큰 폐기는 syncCompanyFromPersonalLocked와 같은 순서(personal → company)로 칸 잠금을 잡는다', async () => {
  const env = await makeTempEnv('synk-motif-p2-b3r-');
  const userId = 'user-b3r';
  const M = makeMotif(env, { userId, keyProtector: fakeProtector() });
  const realOpen = fsp.open;
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '회사에도 가는 기억' });
    await M.setCompanySync({ enabled: true });
    assert.equal((await M.snapshot()).ok, true);
    const tokensPath = path.join(M.storeDir, 'tokens.json');
    const doc = fs.existsSync(tokensPath) ? readJsonFile(tokensPath) : { tokens: [] };
    for (const comp of ['company', 'personal']) {
      doc.tokens.push({
        token_id: `tok-b3-${comp}`, token_sha256: crypto.randomBytes(32).toString('hex'), subject_id: userId, subject_hash: subjectHashOf(userId),
        compartment_id: comp, host_id: 'claude_cli', wipe_epoch: 0, created_at: new Date().toISOString(), revoked_at: null,
        wrapped_dek: { v: 1, alg: 'A256GCM-HKDF', kid: 'k-whatever', iv: 'AAAAAAAAAAAAAAAA', tag: 'AAAAAAAAAAAAAAAAAAAAAA==', ct: 'AAAA' },
      });
    }
    fs.writeFileSync(tokensPath, JSON.stringify(doc));
    const order = [];
    fsp.open = function patched(p, flags, ...rest) {
      if (flags === 'wx' && typeof p === 'string' && p.endsWith('.motif.lock')) order.push(path.basename(path.dirname(p)));
      return realOpen.call(this, p, flags, ...rest);
    };
    await M.unbindMcp({ hostId: 'claude_cli' });
    fsp.open = realOpen;
    const firstP = order.indexOf('personal');
    const firstC = order.indexOf('company');
    assert.ok(firstP >= 0 && firstC >= 0, JSON.stringify(order));
    assert.ok(firstP < firstC, `personal 먼저: ${JSON.stringify(order)}`);
  } finally {
    fsp.open = realOpen;
    M.dispose();
    await env.cleanup();
  }
});

// ── 4. solio-motif-desktop.cjs(실제 HTTP) ──
test('실제 HTTP · GB8: 동기화가 켜진 개인 칸 개별 삭제는 곧바로 서버 개인 칸 · 회사 칸 연쇄 삭제에 반영되고, 오프라인이면 대기열에 남는다', async t => {
  const { srv, mk } = await httpRig(t, ['a']);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'answer_length', value: '지울 기억 하나' });
  await A.M.declareCore({ slotKey: 'conclusion_order', value: '오프라인 삭제 기억' });
  await A.M.setCompanySync({ enabled: true });
  await A.M.setCloudSync({ enabled: true, compartmentId: 'personal' });
  assert.equal((await A.M.syncNow({ compartmentId: 'personal' })).ok, true);
  assert.match(JSON.stringify((await srv.get('personal')).bundle || {}), /지울 기억 하나/);
  const ledger = await decryptedLedgerOf(A.M, 'personal', A.prot);
  const src = ledger.find(ev => ev.kind === 'core_declared' && /지울 기억 하나/.test(JSON.stringify(ev.payload || {})));
  const del = await A.M.deleteEvent({ eventId: src.id, compartmentId: 'personal' });
  assert.notEqual(del.ok, false, JSON.stringify(del.code));
  assert.doesNotMatch(JSON.stringify((await srv.get('personal')).bundle || {}), /지울 기억 하나/, '서버 개인 칸에서 곧바로 사라진다');
  assert.ok(((await srv.get('company')).personalDeletedSourceEventIds || []).includes(src.id), '서버 회사 칸 연쇄 삭제 반영');
  assert.deepEqual(readJsonFile(A.syncPath('personal')).pending_cascade_ids, [], '보낸 연쇄 삭제 ID는 대기열에서 빠진다');
  // 오프라인: 로컬 삭제와 대기열은 그대로 남는다
  const off = (await decryptedLedgerOf(A.M, 'personal', A.prot)).find(ev => ev.kind === 'core_declared' && /오프라인 삭제/.test(JSON.stringify(ev.payload || {})));
  A.f.ctl.before = async () => { throw new TypeError('network down'); };
  const del2 = await A.M.deleteEvent({ eventId: off.id, compartmentId: 'personal' });
  A.f.ctl.before = null;
  assert.notEqual(del2.ok, false, JSON.stringify(del2.code));
  assert.ok(readJsonFile(A.syncPath('personal')).pending_cascade_ids.includes(off.id));
  assert.doesNotMatch(JSON.stringify(await decryptedLedgerOf(A.M, 'personal', A.prot)), /오프라인 삭제 기억/);
});

test('실제 HTTP · GC2 · C3: 첫 동기화 전에 E2E를 켠 기기는 서버에 server_encrypted 본문이 있어도 기억을 평문 bundle로 올리지 않는다', async t => {
  const { srv, mk } = await httpRig(t, ['a', 'b']);
  const B = mk(1);
  await B.M.declareCore({ slotKey: 'answer_length', value: 'B 서버 평문 기억' });
  await B.M.setCloudSync({ enabled: true });
  assert.equal((await B.M.syncNow({})).ok, true);
  assert.equal((await srv.get('personal')).mode, 'server_encrypted');
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'conclusion_order', value: 'A 봉인돼야 할 기억' });
  const en = await A.M.enableE2eSync({ passphrase: E2E_PASS });
  assert.notEqual(en.ok, false, JSON.stringify(en.code));
  assert.equal(readJsonFile(A.syncPath('personal')).pending_mode_change, 'enable_e2e');
  await A.M.setCloudSync({ enabled: true });
  const s = await A.M.syncNow({});
  assert.equal(s.ok, true, JSON.stringify(s.sync_result || s.code));
  const posts = A.f.ctl.log.filter(r => r.method === 'POST' && r.path.endsWith('/sync'));
  assert.ok(posts.length > 0);
  assert.doesNotMatch(JSON.stringify(posts.map(p => p.body)), /A 봉인돼야 할 기억/, '평문 bundle로 올라가지 않는다');
  assert.equal((await srv.get('personal')).mode, 'client_sealed');
  assert.equal(readJsonFile(A.syncPath('personal')).pending_mode_change, null, '확정 뒤 예약 정리');
});

test('실제 HTTP · C2: 빈 칸에서 켠 E2E는 내용이 없어도 서버에 client_sealed 전환을 확정 푸시한다', async t => {
  const { srv, mk } = await httpRig(t, ['a']);
  const A = mk(0);
  await A.M.setCloudSync({ enabled: true });
  const en = await A.M.enableE2eSync({ passphrase: E2E_PASS });
  assert.notEqual(en.ok, false, JSON.stringify(en.code || en.sync_result));
  assert.equal((await srv.get('personal')).mode, 'client_sealed');
  assert.equal(readJsonFile(A.syncPath('personal')).pending_mode_change, null);
  assert.equal(readJsonFile(A.syncPath('personal')).mode, 'client_sealed');
});

test('실제 HTTP · C1: 파기된 원격 E2E 칸을 처음 받는 기기는 remote.mode(client_sealed)를 보존해 평문으로 올리지 않는다', async t => {
  const { srv, mk } = await httpRig(t, ['a', 'b']);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'answer_length', value: 'A 기억' });
  await A.M.setCloudSync({ enabled: true });
  assert.equal((await A.M.syncNow({})).ok, true);
  assert.notEqual((await A.M.enableE2eSync({ passphrase: E2E_PASS })).ok, false);
  assert.equal((await srv.get('personal')).mode, 'client_sealed');
  await A.M.requestWipe({});
  assert.equal((await A.M.finalizeWipe({})).remote_wipe?.ok, true);
  assert.equal((await srv.get('personal')).status, 'wiped');
  const B = mk(1);
  await B.M.setCloudSync({ enabled: true });
  await B.M.syncNow({});
  const bs = readJsonFile(B.syncPath('personal'));
  assert.equal(bs.mode, 'client_sealed', '원격 파기 적용 때 봉인 모드 보존');
  assert.equal(bs.remote_mode_seen, 'client_sealed');
  await B.M.declareCore({ slotKey: 'conclusion_order', value: 'B 평문으로 가면 안 됨' });
  await B.M.syncNow({});
  assert.doesNotMatch(JSON.stringify(B.f.ctl.log.filter(r => r.method === 'POST').map(r => r.body)), /B 평문으로 가면 안 됨/);
});

test('실제 HTTP · C4: 서버와 처음 맞추는 새 기기의 로컬 기억은 원격의 과거 파기에 지워지지 않고 원격 세대에 맞춰 합쳐진다', async t => {
  const { srv, mk } = await httpRig(t, ['a', 'b']);
  const B = mk(1);
  await B.M.declareCore({ slotKey: 'answer_length', value: 'B 옛 기억' });
  await B.M.setCloudSync({ enabled: true });
  assert.equal((await B.M.syncNow({})).ok, true);
  await B.M.requestWipe({});
  assert.equal((await B.M.finalizeWipe({})).remote_wipe?.ok, true);
  await B.M.declareCore({ slotKey: 'answer_length', value: 'B 파기 뒤 기억' });
  assert.equal((await B.M.syncNow({})).ok, true);
  const row = await srv.get('personal');
  assert.equal(row.status, 'active');
  assert.ok(row.wipeEpoch >= 1);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'conclusion_order', value: 'A 새 기기 로컬 기억' });
  await A.M.setCloudSync({ enabled: true });
  const s = await A.M.syncNow({});
  assert.equal(s.ok, true, JSON.stringify(s.sync_result || s.code));
  assert.equal(s.universal_core.conclusion_order?.value, 'A 새 기기 로컬 기억', '새 기기 로컬 기억 보존');
  assert.equal(s.universal_core.answer_length?.value, 'B 파기 뒤 기억', '원격 신세대 기억과 합친다');
  assert.equal(s.wipe_epoch, row.wipeEpoch);
  assert.match(JSON.stringify((await srv.get('personal')).bundle || {}), /A 새 기기 로컬 기억/);
});

test('실제 HTTP · GC3 · GD2: 꾸러미를 만든 뒤 전송 직전에 지운 사건은 서버에 올라가지 않는다(beforeSend 원장 대조 · syncGuard)', async t => {
  const { srv, mk } = await httpRig(t, ['a']);
  let hook = null;
  let onDeleteQueued = null;
  const A = mk(0, {
    tokenHook: () => hook?.(),
    extra: {
      onSyncEnqueued: comp => {
        if (comp === 'personal' && onDeleteQueued) {
          const fn = onDeleteQueued;
          onDeleteQueued = null;
          fn();
        }
      },
    },
  });
  await A.M.declareCore({ slotKey: 'answer_length', value: 'GC3 지울 기억' });
  await A.M.setCloudSync({ enabled: true });
  assert.equal((await A.M.syncNow({})).ok, true);
  await A.M.declareCore({ slotKey: 'conclusion_order', value: 'GC3 새 기억' });
  const src = (await decryptedLedgerOf(A.M, 'personal', A.prot)).find(ev => ev.kind === 'core_declared' && /GC3 지울 기억/.test(JSON.stringify(ev.payload || {})));
  let calls = 0;
  let delP = null;
  hook = async () => {
    calls += 1;
    if (calls !== 2) return; // 1: GET /sync, 2: POST /sync 직전 토큰
    // deleteEvent는 원장 교체 → syncCompanyFromPersonalLocked → release(g.busy=0) 뒤에 enqueueSync('personal')를 부른다.
    // g.busy가 1인 채로 hook이 돌아가면 리눅스 로컬호스트에서 재시도 3회가 release() 전에 모두 소진돼 SYNC_CONFLICT가 날 수 있다.
    let rejectQueued = null;
    const queued = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (onDeleteQueued) {
          onDeleteQueued = null;
          reject(new Error('deleteEvent did not reach enqueueSync(personal) within 15s'));
        }
      }, 15000);
      if (typeof timer.unref === 'function') timer.unref();
      onDeleteQueued = () => { clearTimeout(timer); resolve(); };
      rejectQueued = err => {
        if (!onDeleteQueued) return;
        onDeleteQueued = null;
        clearTimeout(timer);
        reject(err);
      };
    });
    delP = A.M.deleteEvent({ eventId: src.id, compartmentId: 'personal' });
    delP.then(
      res => { if (onDeleteQueued) rejectQueued(new Error(`deleteEvent settled without enqueueSync: ${JSON.stringify(res)}`)); },
      err => { if (onDeleteQueued) rejectQueued(err); },
    );
    await queued;
    assert.doesNotMatch(JSON.stringify(await decryptedLedgerOf(A.M, 'personal', A.prot)), /GC3 지울 기억/);
  };
  const before = A.f.ctl.log.length;
  const r = await A.M.syncNow({});
  hook = null;
  await delP;
  const posts = A.f.ctl.log.slice(before).filter(x => x.method === 'POST' && x.path.endsWith('/sync'));
  assert.ok(posts.length >= 1);
  assert.doesNotMatch(JSON.stringify(posts.map(p => p.body)), /GC3 지울 기억/, '삭제된 사건이 서버로 올라가지 않는다');
  assert.equal(r.ok, true, JSON.stringify(r.sync_result || r.code));
  assert.doesNotMatch(JSON.stringify((await srv.get('personal')).bundle || {}), /GC3 지울 기억/);
  assert.match(JSON.stringify((await srv.get('personal')).bundle || {}), /GC3 새 기억/);
});

test('실제 HTTP · GC4: 연쇄 삭제 여러 회차 중 E2E 전환이 앞 회차에 확정되면 뒤 회차가 거절돼도 되돌리지 않는다', async t => {
  const { srv, mk } = await httpRig(t, ['a']);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'answer_length', value: '기억' });
  await A.M.setCloudSync({ enabled: true });
  assert.equal((await A.M.syncNow({})).ok, true);
  const sp = A.syncPath('personal');
  fs.writeFileSync(sp, JSON.stringify({ ...readJsonFile(sp), pending_cascade_ids: Array.from({ length: 250 }, (_, i) => `ev-gone-${i}`) }));
  let syncPosts = 0;
  A.f.ctl.respond = async rec => {
    if (rec.method !== 'POST' || !rec.path.endsWith('/sync')) return null;
    syncPosts += 1;
    if (syncPosts < 2) return null;
    return new Response(JSON.stringify({ error: { code: 'COMPANY_ACCESS_REVOKED' } }), { status: 403, headers: { 'Content-Type': 'application/json' } });
  };
  const en = await A.M.enableE2eSync({ passphrase: E2E_PASS });
  A.f.ctl.respond = null;
  assert.equal(syncPosts, 2, '두 회차로 나뉘어 전송');
  assert.equal(en.ok, false);
  assert.equal((await srv.get('personal')).mode, 'client_sealed', '서버는 이미 봉인 전환을 확정');
  const sd = readJsonFile(sp);
  assert.equal(sd.mode, 'client_sealed', '로컬도 되돌리지 않는다');
  assert.equal(sd.pending_mode_change, null);
  assert.ok(fs.existsSync(path.join(compDirOf(A.M, ALICE, 'personal'), motifCrypto.E2E_KEY_FILE)), '키 캐시 유지');
});

test('실제 HTTP · GC5: E2E 켜기는 같은 칸의 진행 중 동기화가 끝난 뒤에야 원격을 읽는다(큐 직렬화)', async t => {
  const { mk } = await httpRig(t, ['a']);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'answer_length', value: '기억' });
  await A.M.setCloudSync({ enabled: true });
  assert.equal((await A.M.syncNow({})).ok, true);
  await A.M.declareCore({ slotKey: 'conclusion_order', value: '새 기억' });
  let slowFirstGet = true;
  A.f.ctl.after = async rec => {
    if (slowFirstGet && rec.method === 'GET') { slowFirstGet = false; await sleep(200); }
  };
  const start = A.f.ctl.log.length;
  const [s1, s2] = await Promise.all([A.M.syncNow({}), A.M.enableE2eSync({ passphrase: E2E_PASS })]);
  A.f.ctl.after = null;
  assert.equal(s1.ok, true, JSON.stringify(s1.sync_result || s1.code));
  assert.notEqual(s2.ok, false, JSON.stringify(s2.code || s2.sync_result));
  const seq = A.f.ctl.log.slice(start).map(r => `${r.method} ${r.path.split('/').pop()}`);
  const firstPost = seq.indexOf('POST sync');
  const secondGet = seq.indexOf('GET sync', seq.indexOf('GET sync') + 1);
  assert.ok(firstPost >= 0 && secondGet > firstPost, `앞선 동기화의 전송이 끝난 뒤 켜기가 원격을 읽는다: ${JSON.stringify(seq)}`);
});

test('실제 HTTP · GC7: 원격 열쇠 목록 응답이 늦게 와도 그사이 발급한 열쇠를 덮어써 지우지 않는다', async t => {
  const { mk } = await httpRig(t, ['a']);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'answer_length', value: '기억' });
  await A.M.setCloudSync({ enabled: true });
  assert.equal((await A.M.syncNow({})).ok, true);
  let release;
  const gate = new Promise(r => { release = r; });
  let holding = true;
  let listSeen = false;
  A.f.ctl.after = async rec => {
    if (holding && rec.path.endsWith('/mcp-token') && rec.body?.action === 'list') { holding = false; listSeen = true; await gate; }
  };
  await A.M.declareCore({ slotKey: 'conclusion_order', value: '새 기억' });
  const syncP = A.M.syncNow({});
  for (let i = 0; i < 300 && !listSeen; i++) await sleep(10);
  assert.equal(listSeen, true, '목록 요청이 서버에서 처리됐다(응답은 보류)');
  const issued = await A.M.manageRemoteMcp({ action: 'issue', label: 'claude_web' });
  assert.ok(issued.remote_issued, JSON.stringify(issued.code));
  release();
  await syncP;
  A.f.ctl.after = null;
  const items = readJsonFile(A.syncPath('personal')).remote_tokens;
  assert.ok(items.some(i => i.tokenId === issued.remote_issued.tokenId), '늦은 목록이 새 열쇠를 지우지 않는다');
});

// ── 2026-12-07 Desktop v2 최종 P1 마감 회귀 시험(옛 코드에서 실패 · 새 코드에서 통과) ─────────────────
const waitUntil = async (cond, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return true;
    await sleep(20);
  }
  return false;
};

test('GA1 · GA3: 상위 resources 폴더가 누구나 쓰기면 WRITABLE, 실행 비트 없는 동봉 node는 NOT_EXECUTABLE로 거절하고 시스템 Node로 넘어간다', { skip: process.platform === 'win32' }, async () => {
  const env = await makeTempEnv('synk-motif-p2-ga1p-');
  try {
    const resources = path.join(env.root, 'resources');
    const { dir, bin, pin } = stageBundled(resources);
    fs.chmodSync(resources, 0o755);
    assert.equal(binder.resolveNodeRunner({ resourcesPath: resources, motifNodeSha256: pin }).source, 'bundled', '정상 권한이면 동봉 Node');
    fs.chmodSync(resources, 0o777);
    assert.equal(binder.checkBundledBinaryGuard(bin, dir, 'linux'), 'MOTIF_NODE_WRITABLE', 'GA1: 상위 resources가 0777이면 거절');
    assert.equal(binder.resolveNodeRunner({ resourcesPath: resources, motifNodeSha256: pin }).bundledCode, 'MOTIF_NODE_WRITABLE');
    fs.chmodSync(resources, 0o755);
    fs.chmodSync(bin, 0o644);
    assert.equal(binder.checkBundledBinaryGuard(bin, dir, 'linux'), 'MOTIF_NODE_NOT_EXECUTABLE', 'GA3: 실행 비트 없음');
    const runner = binder.resolveNodeRunner({ resourcesPath: resources, motifNodeSha256: pin });
    assert.notEqual(runner.source, 'bundled', '실행할 수 없는 동봉본을 시스템 Node보다 먼저 고르지 않는다');
    assert.equal(runner.bundledCode, 'MOTIF_NODE_NOT_EXECUTABLE');
  } finally {
    await env.cleanup();
  }
});

test('GE1 · E1: 래핑 DEK가 있는 토큰은 평문으로 바뀐 원장을 ENCRYPTION_REQUIRED로, 다른 kid 봉투를 재연결 안내로 거절한다', async () => {
  const env = await makeTempEnv('synk-motif-p2-ge1-');
  const userId = 'user-ge1';
  try {
    const prot = fakeProtector();
    const M = makeMotif(env, { userId, keyProtector: prot });
    await M.selectCategory({ categoryId: 'work_chief' });
    await M.declareCore({ slotKey: 'answer_length', value: '암호화된 칸 기억' });
    assert.equal((await M.bindMcp({ hostId: 'claude_cli' })).ok, true);
    const raw = (await binder.readBoundEntry('claude_cli', hostOpts(env))).entry.env.SYNK_MOTIF_TOKEN;
    const adapter = createDiskStoreAdapter({ storeDir: M.storeDir, rawToken: raw });
    const authed = await adapter.authorize();
    assert.equal(authed.ok, true, authed.code);
    await adapter.readState(authed.auth);
    const dir = cDir(M, userId);
    const ledgerPath = path.join(dir, 'ledger.jsonl');
    const sealed = fs.readFileSync(ledgerPath, 'utf8');
    // GE1: 평문 원장 바꿔치기
    fs.writeFileSync(ledgerPath, JSON.stringify({ id: 'ev-forged', kind: 'core_declared', payload: { slot_key: 'answer_length', value: '위조' } }) + '\n');
    await assert.rejects(adapter.readState(authed.auth), { code: 'ENCRYPTION_REQUIRED' });
    const proposed = await adapter.submitQuarantineProposal(authed.auth, { slot_key: 'answer_length', claim: 'x', evidence: 'y', now: new Date().toISOString() });
    assert.equal(proposed.ok, false);
    assert.equal(proposed.code, 'ENCRYPTION_REQUIRED');
    assert.match(fs.readFileSync(ledgerPath, 'utf8'), /위조/, '평문 위조본에 덧붙여 쓰지 않는다');
    // E1: 인가 뒤 다른 kid로 봉인된 파일(키 회전 직후 경합)은 재연결 안내로 거절한다
    const otherKey = { kid: 'k-other-rotated', dek: crypto.randomBytes(32) };
    fs.writeFileSync(ledgerPath, motifCrypto.encryptMotifContent('', otherKey, { subjectHash: subjectHashOf(userId), compartmentId: 'personal', fileKind: 'ledger' }));
    await assert.rejects(adapter.readState(authed.auth), { code: 'ENCRYPTION_UPGRADE_REBIND_REQUIRED' });
    const rebind = await adapter.recordOutcome(authed.auth, { proposal_id: 'mcp-prop-1', adopted: true, edit_count: 0, now: new Date().toISOString() });
    assert.equal(rebind.code, 'ENCRYPTION_UPGRADE_REBIND_REQUIRED');
    assert.match(rebind.message, /다시 연결/);
    fs.writeFileSync(ledgerPath, sealed);
    M.dispose();
  } finally {
    await env.cleanup();
  }
});

test('GE3 · E2 · GE4: /wipe 성공은 이 파기 ID 톰스톤 또는 superseded 확인만, 응답 형식 오류는 dispatched: true, Promise 가드는 미처리 거부를 남기지 않는다', async () => {
  const wipeId = crypto.randomUUID();
  const body = { compartmentId: 'personal', expectedRevision: 0, targetWipeEpoch: 2, wipeId };
  const reply = obj => clientRig({ fetchImpl: () => new Response(JSON.stringify(obj), { status: 200 }) });
  const base = { version: 1, compartmentId: 'personal', revision: 4 };
  const active = reply({ ...base, status: 'active', wipeEpoch: 2, lastWipeId: wipeId });
  const r1 = await active.client.wipeCompartment(active.held, body);
  assert.deepEqual([r1.ok, r1.code, r1.dispatched], [false, 'NETWORK', true], '같은 칸의 활성 행은 파기 확정이 아니다');
  const otherTomb = reply({ ...base, status: 'wiped', wipeEpoch: 2, lastWipeId: crypto.randomUUID() });
  assert.equal((await otherTomb.client.wipeCompartment(otherTomb.held, body)).ok, false, '다른 파기 ID 톰스톤');
  const lowEpoch = reply({ ...base, status: 'wiped', wipeEpoch: 1, lastWipeId: wipeId });
  assert.equal((await lowEpoch.client.wipeCompartment(lowEpoch.held, body)).ok, false, '요청보다 낮은 에포크');
  const noEpoch = reply({ ...base, status: 'wiped', lastWipeId: wipeId });
  assert.equal((await noEpoch.client.wipeCompartment(noEpoch.held, body)).ok, false, '에포크 없음');
  const good = reply({ ...base, status: 'wiped', wipeEpoch: 2, lastWipeId: wipeId });
  const g = await good.client.wipeCompartment(good.held, body);
  assert.equal(g.ok, true);
  assert.equal(g.data.lastWipeId, wipeId);
  const sup = reply({ ...base, status: 'active', wipeEpoch: 3, lastWipeId: crypto.randomUUID(), idempotent: true, superseded: true });
  const s = await sup.client.wipeCompartment(sup.held, body);
  assert.equal(s.ok, true, '이미 반영된 뒤 다시 쓰인 칸의 superseded 확인');
  assert.equal(s.result.superseded, true);
  // E2: 전송 전 실패는 dispatched: false, 받은 뒤 형식 오류는 dispatched: true
  const bad = clientRig();
  assert.equal((await bad.client.wipeCompartment(bad.held, { compartmentId: 'nope' })).dispatched, false);
  assert.equal((await bad.client.pullCompartment(bad.held, 'nope')).dispatched, false);
  const wrongPull = reply({ version: 1, compartmentId: 'company' });
  const p = await wrongPull.client.pullCompartment(wrongPull.held, 'personal');
  assert.deepEqual([p.ok, p.code, p.dispatched], [false, 'NETWORK', true]);
  // GE4
  const unhandled = [];
  const onUnhandled = reason => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const rig = clientRig();
    const res = await rig.client.pushCompartment(rig.held, { compartmentId: 'personal' }, { syncGuard: () => Promise.reject(new Error('late guard')) });
    assert.deepEqual([res.ok, res.dispatched, rig.state.fetchCalls], [false, false, 0]);
    await sleep(30);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
  assert.deepEqual(unhandled, [], 'Promise 가드 거부가 미처리로 남지 않는다');
});

test('GB3: 암호화 승격이 끝난 칸에 평문 원장이 들어오면 받아 주거나 다시 암호화하지 않고 DECRYPT_FAILED로 닫는다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb3-');
  const userId = 'user-gb3';
  try {
    const prot = fakeProtector();
    const M1 = makeMotif(env, { userId, keyProtector: prot });
    await M1.selectCategory({ categoryId: 'work_chief' });
    await M1.declareCore({ slotKey: 'answer_length', value: '봉인된 기억' });
    const dir = cDir(M1, userId);
    assert.equal(readJsonFile(path.join(dir, 'meta.json')).encryption_upgraded, true, '승격 완료 표식');
    M1.dispose();
    const forged = JSON.stringify({ id: 'ev-forged', kind: 'core_declared', payload: { slot_key: 'answer_length', value: '바꿔치기 평문' } }) + '\n';
    fs.writeFileSync(path.join(dir, 'ledger.jsonl'), forged);
    const M2 = makeMotif(env, { userId, keyProtector: prot });
    const snap = await M2.snapshot();
    assert.equal(snap.ok, false);
    assert.equal(snap.code, 'DECRYPT_FAILED');
    assert.equal(fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8'), forged, '평문을 새 키로 감싸 정본처럼 만들지 않는다');
    M2.dispose();
  } finally {
    await env.cleanup();
  }
});

test('B1 · B2: 격리된 개인 칸은 파기 취소 뒤에도 회사 칸으로 연동되지 않고, 격리 표식이 원장 접기 결과로 지워지지 않는다', async () => {
  const env = await makeTempEnv('synk-motif-p2-b1q-');
  const userId = ALICE;
  try {
    const prot = fakeProtector();
    const M = makeMotif(env, { userId, keyProtector: prot });
    await M.selectCategory({ categoryId: 'work_chief' });
    await M.declareCore({ slotKey: 'answer_length', value: '회사로 가면 안 되는 기억' });
    await M.setCompanySync({ enabled: true });
    const mirrors = async () => (await decryptedLedgerOf(M, 'company', prot, userId)).filter(ev => ev && ev.source_personal_wipe_epoch !== undefined && ev.purged !== true && ev.payload !== null);
    assert.ok((await mirrors()).length > 0, '연동 사본이 먼저 있다');
    assert.equal((await M.requestWipe({ compartmentId: 'personal' })).ok, true);
    assert.equal((await mirrors()).length, 0, '유예 중에는 사본을 비운다');
    const pMetaPath = path.join(cDir(M, userId), 'meta.json');
    fs.writeFileSync(pMetaPath, JSON.stringify({ ...readJsonFile(pMetaPath), access_quarantined: true }));
    const cancelled = await M.cancelWipe({ compartmentId: 'personal' });
    assert.notEqual(cancelled.ok, false, JSON.stringify(cancelled.code));
    const pMeta = readJsonFile(pMetaPath);
    assert.equal(pMeta.pending_wipe, null, '명시적 취소는 유예를 내린다');
    assert.equal(pMeta.access_quarantined, true, 'B2: 격리 표식은 남는다');
    assert.equal((await mirrors()).length, 0, 'B1: 격리된 개인 기억은 회사 칸으로 다시 연동되지 않는다');
    M.dispose();
  } finally {
    await env.cleanup();
  }
});

test('B3: 로그아웃 상태 기동 파기는 회사 칸 폴더가 없으면 새로 만들지 않고 회사 연쇄를 끝낸다', async () => {
  const env = await makeTempEnv('synk-motif-p2-b3-');
  const userId = 'user-b3';
  try {
    const prot = fakeProtector();
    const M1 = makeMotif(env, { userId, keyProtector: prot });
    await M1.selectCategory({ categoryId: 'work_chief' });
    await M1.declareCore({ slotKey: 'answer_length', value: '만료될 기억' });
    assert.equal((await M1.requestWipe({ compartmentId: 'personal' })).ok, true);
    M1.dispose();
    const companyDir = cDir(M1, userId, 'company');
    fs.rmSync(companyDir, { recursive: true, force: true });
    const M2 = makeMotif(env, { userId, keyProtector: prot, auth: { signedIn: false }, now: () => '2099-01-01T00:00:00.000Z' });
    try {
      const pMetaPath = path.join(cDir(M1, userId), 'meta.json');
      assert.equal(await waitUntil(() => { const m = readJsonFile(pMetaPath); return !m.pending_wipe && !m.wipe_in_progress && !m.pending_company_wipe_cascade; }), true, '만료 파기와 회사 연쇄가 끝난다');
      assert.equal(fs.existsSync(companyDir), false, '회사 칸 폴더 · 연령 미확인 메타를 새로 만들지 않는다');
    } finally {
      M2.dispose();
    }
  } finally {
    await env.cleanup();
  }
});

test('GB6: 마지막 위임 토큰 폐기가 tokens.json에 닿기 전에 꺼졌어도 재시작 때 토큰부터 폐기하고 DEK 회전을 마친다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb6-');
  const userId = 'user-gb6';
  try {
    const prot = fakeProtector();
    const M1 = makeMotif(env, { userId, keyProtector: prot });
    await M1.selectCategory({ categoryId: 'work_chief' });
    await M1.declareCore({ slotKey: 'answer_length', value: '위임된 기억' });
    assert.equal((await M1.bindMcp({ hostId: 'claude_cli' })).ok, true);
    M1.dispose();
    const dir = cDir(M1, userId);
    const pr = motifCrypto.createKeyProtector({ keyProtector: prot });
    const kidBefore = (await motifCrypto.readKeyring(dir, pr)).current.kid;
    // ① rekey_due · 전부 폐기 표식은 남았고 ② tokens.json 저장 전에 꺼진 상태
    const metaPath = path.join(dir, 'meta.json');
    fs.writeFileSync(metaPath, JSON.stringify({ ...readJsonFile(metaPath), rekey_due: true, pending_token_revoke_all: true }));
    const tokensPath = path.join(M1.storeDir, 'tokens.json');
    assert.ok(readJsonFile(tokensPath).tokens.some(t => !t.revoked_at && t.wrapped_dek), '살아 있는 위임 토큰');
    const M2 = makeMotif(env, { userId, keyProtector: prot });
    const snap = await M2.snapshot();
    assert.equal(snap.ok, true, snap.code);
    assert.equal(readJsonFile(tokensPath).tokens.some(t => !t.revoked_at && t.wrapped_dek && t.compartment_id === 'personal'), false, '살아 남은 위임 토큰을 마저 폐기');
    assert.notEqual((await motifCrypto.readKeyring(dir, pr)).current.kid, kidBefore, 'DEK 회전 완료');
    const after = readJsonFile(metaPath);
    assert.equal(after.rekey_due, false);
    assert.equal(after.pending_token_revoke_all, undefined);
    M2.dispose();
  } finally {
    await env.cleanup();
  }
});

test('실제 HTTP · D1 · GD1: 한 번도 동기화하지 않은 새 기기의 로컬 기억은 서버의 파기 톰스톤(wiped) 때문에 사라지지 않고 원격 세대에 맞춰 올라간다', async t => {
  const { srv, mk } = await httpRig(t, ['a', 'b']);
  const B = mk(1);
  await B.M.declareCore({ slotKey: 'answer_length', value: 'B 옛 기억' });
  await B.M.setCloudSync({ enabled: true });
  assert.equal((await B.M.syncNow({})).ok, true);
  assert.equal((await B.M.requestWipe({ compartmentId: 'personal' })).ok, true);
  const fin = await B.M.finalizeWipe({ compartmentId: 'personal' });
  assert.notEqual(fin.ok, false, JSON.stringify(fin.code));
  const tomb = await srv.get('personal');
  assert.equal(tomb.status, 'wiped');
  assert.ok(Number(tomb.wipeEpoch) >= 1);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'conclusion_order', value: 'A 새 기기 기억' });
  await A.M.setCloudSync({ enabled: true });
  const s = await A.M.syncNow({});
  assert.equal(s.ok, true, JSON.stringify(s.sync_result || s.code));
  assert.match(JSON.stringify(await decryptedLedgerOf(A.M, 'personal', A.prot)), /A 새 기기 기억/, '로컬 기억 보존');
  const after = await srv.get('personal');
  assert.equal(after.status, 'active');
  assert.match(JSON.stringify(after.bundle || {}), /A 새 기기 기억/, '정상 업로드');
  assert.doesNotMatch(JSON.stringify(after.bundle || {}), /B 옛 기억/, '파기된 옛 기억은 살아나지 않는다');
});

test('실제 HTTP · GD8: 업로드 응답을 기다리는 사이 동기화를 끄면 상태를 synced로 되돌리지 않는다', async t => {
  const { mk } = await httpRig(t, ['a']);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'answer_length', value: '끄기 경합 기억' });
  await A.M.setCloudSync({ enabled: true });
  A.f.ctl.after = async rec => {
    if (rec.method === 'POST' && rec.path.endsWith('/sync')) {
      A.f.ctl.after = null;
      const p = A.syncPath('personal');
      fs.writeFileSync(p, JSON.stringify({ ...readJsonFile(p), enabled: false, status: 'off' }));
    }
  };
  await A.M.syncNow({});
  const doc = readJsonFile(A.syncPath('personal'));
  assert.equal(doc.enabled, false);
  assert.equal(doc.status, 'off');
});

// ── v2-r2 핵심 5건 회귀 시험(D2 · GD7, D3 · GD6, GB1 · C1 · GC1, GD3, GA2) ──

test('실제 HTTP · D2 · GD7: 원격 wiped + client_sealed 톰스톤을 받은 새 기기가 새 기억 작성 후 unlockE2eSync로 새 복구 암호 키를 설정하고 봉인 업로드한다', async t => {
  const { srv, mk } = await httpRig(t, ['a', 'b']);
  const PASS1 = '기존 복구 암호 2026년';
  const PASS2 = '새 기기 복구 암호 2027년';
  const B = mk(1);
  await B.M.declareCore({ slotKey: 'answer_length', value: 'B 봉인 기억' });
  await B.M.setCloudSync({ enabled: true });
  assert.equal((await B.M.syncNow({})).ok, true);
  assert.equal((await B.M.enableE2eSync({ passphrase: PASS1, compartmentId: 'personal' })).ok, true);
  assert.equal((await B.M.requestWipe({ compartmentId: 'personal' })).ok, true);
  assert.notEqual((await B.M.finalizeWipe({ compartmentId: 'personal' })).ok, false);
  const tomb = await srv.get('personal');
  assert.equal(tomb.status, 'wiped');
  assert.equal(tomb.mode, 'client_sealed');

  const A = mk(0);
  await A.M.declareCore({ slotKey: 'conclusion_order', value: 'A 새 기기 봉인 기억' });
  await A.M.setCloudSync({ enabled: true });
  // 첫 동기화는 원격 wiped + client_sealed 톰스톤을 만나 E2E 키가 없어 잠금 대기
  await A.M.syncNow({});
  const unlocked = await A.M.unlockE2eSync({ passphrase: PASS2, compartmentId: 'personal' });
  assert.equal(unlocked.ok, true, JSON.stringify(unlocked.code || unlocked));
  const after = await srv.get('personal');
  assert.equal(after.status, 'active');
  assert.equal(after.mode, 'client_sealed');
  assert.equal(typeof after.clientCiphertext, 'string');
  assert.match(JSON.stringify(await decryptedLedgerOf(A.M, 'personal', A.prot)), /A 새 기기 봉인 기억/);
});

test('실제 HTTP · D3 · GD6: 원격 파기가 대기 중인 상태에서 enableE2eSync · disableE2eSync 호출 시 원격 파기 적용 뒤 요청한 모드 전환까지 서버에 확정 반영된다', async t => {
  const { srv, mk } = await httpRig(t, ['a', 'b']);
  const PASS = '원격 파기 뒤 봉인 암호 2026';
  const A = mk(0), B = mk(1);
  await A.M.declareCore({ slotKey: 'answer_length', value: '초기 공유 기억' });
  await A.M.setCloudSync({ enabled: true });
  assert.equal((await A.M.syncNow({})).ok, true);
  await B.M.setCloudSync({ enabled: true });
  assert.equal((await B.M.syncNow({})).ok, true);

  // B가 확정 파기 → 서버는 wiped(epoch 1) 상태, A는 아직 모름
  assert.equal((await B.M.requestWipe({ compartmentId: 'personal' })).ok, true);
  assert.notEqual((await B.M.finalizeWipe({ compartmentId: 'personal' })).ok, false);
  assert.equal((await srv.get('personal')).status, 'wiped');

  // A가 바로 enableE2eSync 호출 → 원격 파기를 먼저 적용하고 이어서 client_sealed 모드 전환까지 서버에 확정!
  const on = await A.M.enableE2eSync({ passphrase: PASS, compartmentId: 'personal' });
  assert.equal(on.ok, true, JSON.stringify(on.code || on));
  let cur = await srv.get('personal');
  assert.equal(cur.mode, 'client_sealed');
  assert.ok(Number(cur.wipeEpoch) >= 1);
  assert.doesNotMatch(JSON.stringify(await decryptedLedgerOf(A.M, 'personal', A.prot)), /초기 공유 기억/);

  // 다시 B가 파기(epoch 2) → A가 disableE2eSync 호출 시 원격 파기 적용 뒤 server_encrypted 전환까지 서버에 확정!
  await B.M.syncNow({});
  assert.equal((await B.M.requestWipe({ compartmentId: 'personal' })).ok, true);
  assert.notEqual((await B.M.finalizeWipe({ compartmentId: 'personal' })).ok, false);
  const off = await A.M.disableE2eSync({ compartmentId: 'personal' });
  assert.equal(off.ok, true, JSON.stringify(off.code || off));
  cur = await srv.get('personal');
  assert.equal(cur.mode, 'server_encrypted');
  assert.ok(Number(cur.wipeEpoch) >= 2);
});

test('실제 HTTP · GB1 · C1 · GC1: 개인 동기화 꺼짐 + 회사 동기화 켜짐 상태에서 개인 사건 삭제 및 확정 파기 시 서버 개인 칸은 건드리지 않고 서버 회사 사본이 즉시 제거된다', async t => {
  const { srv, mk } = await httpRig(t, ['a']);
  const A = mk(0);
  const d1 = await A.M.declareCore({ slotKey: 'answer_length', value: '회사로 연동될 기억 하나' });
  const d2 = await A.M.declareCore({ slotKey: 'conclusion_order', value: '회사로 연동될 기억 둘' });
  await A.M.setCompanySync({ enabled: true });
  // 개인 클라우드 동기화는 꺼짐, 회사 클라우드 동기화만 켬
  await A.M.setCloudSync({ enabled: false, compartmentId: 'personal' });
  await A.M.setCloudSync({ enabled: true, compartmentId: 'company' });
  assert.equal((await A.M.syncNow({ compartmentId: 'company' })).ok, true);
  assert.equal((await srv.get('personal')).status, 'empty', '개인 칸은 서버에 올라가지 않는다');
  assert.match(JSON.stringify((await srv.get('company')).bundle || {}), /회사로 연동될 기억 하나/);

  // 1) 개인 사건 개별 삭제 → 서버 개인 칸은 empty 유지, 서버 회사 사본은 즉시 제거
  const pLedger = await decryptedLedgerOf(A.M, 'personal', A.prot);
  const ev1 = pLedger.find(e => e.payload?.value === '회사로 연동될 기억 하나');
  assert.ok(ev1 && d1 && d2);
  assert.equal((await A.M.deleteEvent({ eventId: ev1.id, compartmentId: 'personal' })).ok, true);
  assert.equal((await srv.get('personal')).status, 'empty', '서버 개인 칸은 건드리지 않는다');
  assert.doesNotMatch(JSON.stringify((await srv.get('company')).bundle || {}), /회사로 연동될 기억 하나/, '서버 회사 사본이 즉시 제거됨');
  assert.match(JSON.stringify((await srv.get('company')).bundle || {}), /회사로 연동될 기억 둘/);

  // 2) 개인 확정 파기 → 서버 개인 칸은 empty 유지, 서버 회사 사본 전체 연쇄 제거
  assert.equal((await A.M.requestWipe({ compartmentId: 'personal' })).ok, true);
  assert.notEqual((await A.M.finalizeWipe({ compartmentId: 'personal' })).ok, false);
  assert.equal((await srv.get('personal')).status, 'empty', '개인 확정 파기도 꺼진 개인 서버 칸에 올리지 않는다');
  assert.doesNotMatch(JSON.stringify((await srv.get('company')).bundle || {}), /회사로 연동될 기억 둘/, '서버 회사 사본도 연쇄 제거됨');
});

test('실제 HTTP · GD3: 원격 자격 발급 요청 도중 삭제 유예 시작 시 방금 발급된 토큰을 서버에 즉시 폐기하고 WIPE_PENDING 반환(시크릿 미노출)', async t => {
  const { mk } = await httpRig(t, ['a']);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'answer_length', value: '원격 발급 경합 기억' });
  await A.M.setCloudSync({ enabled: true });
  assert.equal((await A.M.syncNow({})).ok, true);
  let wipeTriggered = false;
  A.f.ctl.after = async rec => {
    if (!wipeTriggered && rec.method === 'POST' && rec.path.endsWith('/mcp-token')) {
      wipeTriggered = true;
      A.f.ctl.after = null;
      await A.M.requestWipe({ compartmentId: 'personal' });
    }
  };
  const issued = await A.M.manageRemoteMcp({ action: 'issue', label: 'gemini_web', compartmentId: 'personal' });
  assert.equal(issued.ok, false);
  assert.equal(issued.code, 'WIPE_PENDING');
  assert.equal(issued.token, undefined, '시크릿 미노출');
  assert.equal(issued.clientSecret, undefined, '시크릿 미노출');
  // 유예 취소 후 서버 토큰 목록 확인 → 방금 발급됐던 토큰이 서버에 즉시 폐기돼 0건이어야 한다
  assert.equal((await A.M.cancelWipe({ compartmentId: 'personal' })).ok, true);
  const listed = await A.M.manageRemoteMcp({ action: 'list', compartmentId: 'personal' });
  assert.equal(listed.ok, true, JSON.stringify(listed.code));
  assert.equal(listed.remote_mcp.items.length, 0, '경합 발급된 원격 토큰은 서버에서 즉시 폐기됨');
});

test('GA2: win32 플랫폼 옵션으로 NODE.EXE vs node.exe 경로 비교 시 정상 connected 판정한다', async () => {
  const env = await makeTempEnv('synk-motif-p2-ga2-win-');
  const userId = 'user-ga2-win';
  try {
    const prot = fakeProtector();
    const resRoot = path.join(env.root, 'resources');
    const nodeDir = path.join(resRoot, 'motif-node');
    fs.mkdirSync(nodeDir, { recursive: true });
    const binPath = path.join(nodeDir, 'node.exe');
    fs.writeFileSync(binPath, Buffer.from('synthetic-win-node'));
    const pin = sha256File(binPath);
    const motif = makeMotif(env, { userId, keyProtector: prot, resourcesPath: resRoot, motifNodeSha256: pin });
    await motif.selectCategory({ categoryId: 'work_chief' });
    const bound = await motif.bindMcp({ hostId: 'claude_cli' });
    assert.equal(bound.ok, true, JSON.stringify(bound.code));
    // 설정 파일의 command를 대문자 NODE.EXE로 바꿔도 win32 플랫폼 옵션에서는 동일 실행 파일로 connected 판정
    const cfgPath = path.join(env.homeDir, '.claude.json');
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    cfg.mcpServers.synk_motif.command = path.join(nodeDir, 'NODE.EXE');
    // Windows에서 동봉 Node로 묶으면 설정에 핀이 함께 적힌다(리눅스 호스트에서도 같은 설정을 흉내 낸다)
    cfg.mcpServers.synk_motif.env = { ...cfg.mcpServers.synk_motif.env, SYNK_MOTIF_NODE_SHA256: pin };
    fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
    const sh = subjectHashOf(userId);
    const tokens = JSON.parse(fs.readFileSync(path.join(env.userData, 'motif', 'tokens.json'), 'utf8')).tokens;
    const statuses = await binder.inspectHostStatuses({
      tokens,
      subjectHash: sh,
      compartmentId: 'personal',
      wipeEpoch: 0,
      envOpts: { ...hostOpts(env), platform: 'win32' },
      runnerOpts: { resourcesPath: resRoot, motifNodeSha256: pin, platform: 'win32' },
    });
    assert.equal(statuses.find(h => h.id === 'claude_cli').status, 'connected');
    motif.dispose();
  } finally {
    await env.cleanup();
  }
});

// ── Desktop v3-r2 P1 회귀(GA1 · GA2 · GA3 · GB1~GB8 · B1 · B2 · C1~C4 · GC1~GC8) ──
const offlineFetch = async () => { throw new TypeError('offline'); };
const offlineOpts = { fetcher: offlineFetch, getAccessToken: async () => 'tok-offline', syncBaseUrl: 'https://example.invalid/api/native/solio/motif' };
const patchMeta = (dir, patch) => {
  const p = path.join(dir, 'meta.json');
  fs.writeFileSync(p, JSON.stringify({ ...readJsonFile(p), ...patch }, null, 2));
};
const patchSync = (dir, patch) => {
  const p = path.join(dir, 'sync.json');
  fs.writeFileSync(p, JSON.stringify({ ...readJsonFile(p), ...patch }, null, 2));
};

test('GA1 · A9: macOS 앱 번들의 Contents · *.app 폴더가 그룹 쓰기거나 링크면 동봉 Node를 거부하고, sticky 0o1777 번들 폴더도 거부한다', { skip: process.platform === 'win32' }, async () => {
  const env = await makeTempEnv('synk-motif-p2-ga1mac-');
  try {
    const app = path.join(env.root, 'SYNK.app');
    const contents = path.join(app, 'Contents');
    const resources = path.join(contents, 'Resources');
    fs.mkdirSync(resources, { recursive: true });
    for (const d of [app, contents]) fs.chmodSync(d, 0o755);
    const { dir, bin } = stageBundled(resources);
    assert.equal(binder.checkBundledBinaryGuard(bin, dir, process.platform), null, '모두 0o755면 통과');
    fs.chmodSync(contents, 0o775);
    assert.equal(binder.checkBundledBinaryGuard(bin, dir, process.platform), 'MOTIF_NODE_WRITABLE', 'Contents 그룹 쓰기 거부');
    fs.chmodSync(contents, 0o1777);
    assert.equal(binder.checkBundledBinaryGuard(bin, dir, process.platform), 'MOTIF_NODE_WRITABLE', 'A9: 번들 안 sticky 0o1777 Contents도 거부');
    fs.chmodSync(contents, 0o755);
    fs.chmodSync(app, 0o1777);
    assert.equal(binder.checkBundledBinaryGuard(bin, dir, process.platform), 'MOTIF_NODE_WRITABLE', 'A9: sticky 0o1777 *.app 루트도 거부');
    fs.chmodSync(app, 0o755);
    fs.chmodSync(app, 0o775);
    assert.equal(binder.checkBundledBinaryGuard(bin, dir, process.platform), 'MOTIF_NODE_WRITABLE', '*.app 루트 그룹 쓰기 거부');
    fs.chmodSync(app, 0o755);
    // Contents가 다른 곳을 가리키는 링크면 거부
    const real = path.join(env.root, 'real-app');
    fs.mkdirSync(real, { mode: 0o755 });
    fs.renameSync(contents, path.join(real, 'Contents'));
    fs.symlinkSync(path.join(real, 'Contents'), contents);
    assert.equal(binder.checkBundledBinaryGuard(bin, dir, process.platform), 'MOTIF_NODE_SYMLINK');
  } finally {
    await env.cleanup();
  }
});

test('GA2: commitKeyRotation은 정식 키링을 쓰기 전에 옛 DEK 임시 파일부터 지운다(키링 쓰기가 실패해도 남지 않는다)', async () => {
  const env = await makeTempEnv('synk-motif-p2-ga2pre-');
  try {
    let failSeal = false;
    const base = fakeProtector();
    const pr = motifCrypto.createKeyProtector({ keyProtector: { ...base, encryptString: t => { if (failSeal) throw new Error('disk full'); return base.encryptString(t); } } });
    const dir = path.join(env.root, 'comp');
    await fsp.mkdir(dir, { recursive: true });
    await motifCrypto.beginKeyRotation(dir, pr, env.root);
    const stale = ['.dek.enc.9.aa.tmp', 'dek.enc.tmp'];
    for (const n of stale) fs.writeFileSync(path.join(dir, n), 'old-sealed-dek');
    failSeal = true;
    await assert.rejects(motifCrypto.commitKeyRotation(dir, pr, env.root), { code: 'SECURE_STORAGE_UNAVAILABLE' });
    assert.deepEqual(stale.filter(n => fs.existsSync(path.join(dir, n))), [], '키링 쓰기 전에 이미 지워졌다');
    assert.ok((await motifCrypto.readKeyring(dir, pr)).previous, '정식 키링은 아직 옛 키를 갖고 있어 다시 시도할 수 있다');
  } finally {
    await env.cleanup();
  }
});

test('GA3: 핀 없이 시스템 Node로 묶인 설정은 동봉 Node가 복구돼도 연결됨을 유지하고, 동봉 경로를 가리킬 때만 다시 묶으라고 한다', async () => {
  const env = await makeTempEnv('synk-motif-p2-ga3keep-');
  try {
    const resources = path.join(env.root, 'resources');
    const { bin, pin } = stageBundled(resources);
    const rawToken = 'smtf_' + crypto.randomBytes(16).toString('hex');
    const tokens = [{ token_id: 'tok-ga3k', token_sha256: crypto.createHash('sha256').update(rawToken).digest('hex'), host_id: 'claude_cli', subject_hash: 'sh-ga3k', compartment_id: 'personal', wipe_epoch: 0 }];
    const writeEntry = entry => fs.writeFileSync(binder.resolveHostConfigPath('claude_cli', hostOpts(env)), JSON.stringify({ mcpServers: { [binder.SERVER_KEY]: entry } }, null, 2) + '\n');
    const inspect = async runnerOpts => (await binder.inspectHostStatuses({ tokens, subjectHash: 'sh-ga3k', compartmentId: 'personal', wipeEpoch: 0, envOpts: hostOpts(env), runnerOpts })).find(h => h.id === 'claude_cli');
    writeEntry({ command: process.execPath, args: ['srv.cjs'], env: { SYNK_MOTIF_TOKEN: rawToken } });
    assert.equal((await inspect({ resourcesPath: resources, motifNodeSha256: pin })).status, 'connected', '유효한 시스템 Node 설정은 그대로 연결됨');
    writeEntry({ command: bin, args: ['srv.cjs'], env: { SYNK_MOTIF_TOKEN: rawToken } });
    assert.equal((await inspect({ resourcesPath: resources, motifNodeSha256: pin })).status, 'needs_rebind', '동봉 경로인데 핀이 없으면 다시 묶는다');
  } finally {
    await env.cleanup();
  }
});

test('GB1: confirmUnder14는 표식 없는 칸을 먼저 처리하고, 두 칸 로컬 처리를 모두 마친 뒤에 원격 열쇠를 폐기한다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb1u14-');
  const userId = 'user-gb1u14';
  const order = [];
  let snapshotAtFirstRevoke = null;
  let M = null;
  const fetcher = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    if (String(url).endsWith('/mcp-token') && body?.action === 'revoke') {
      order.push(body.compartmentId);
      if (!snapshotAtFirstRevoke) {
        snapshotAtFirstRevoke = ['personal', 'company'].map(c => plainLedgerOf(compDirOf(M, userId, c)).some(ev => ev.kind === 'under_14_confirmed'));
      }
      return new Response(JSON.stringify({ version: 1, compartmentId: body.compartmentId, revoked: [] }), { status: 200 });
    }
    throw new TypeError('offline');
  };
  M = makeMotif(env, { userId, fetcher, getAccessToken: async () => 'tok', syncBaseUrl: 'https://example.invalid/api/native/solio/motif' });
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '연령 확인 기억' });
    await M.setCompanySync({ enabled: true });
    for (const c of ['personal', 'company']) await M.setCloudSync({ enabled: true, compartmentId: c });
    patchMeta(compDirOf(M, userId, 'personal'), { pending_under_14_confirm: true });
    const res = await M.confirmUnder14({ purge: false });
    assert.notEqual(res.ok, false, JSON.stringify(res.code));
    assert.deepEqual(order, ['company', 'personal'], '표식 없는 회사 칸을 먼저, 표식 있는 개인 칸을 나중에');
    assert.deepEqual(snapshotAtFirstRevoke, [true, true], '첫 원격 폐기 전에 두 칸 로컬 처리가 끝났다');
  } finally {
    M.dispose();
    await env.cleanup();
  }
});

test('GB2: 회사 sync.json이 깨져 있어도 개인 칸 파기는 끝나고, 연쇄 표식을 남겼다가 회사 칸 정리 때 다시 반영한다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb2cs-');
  const userId = 'user-gb2cs';
  const M = makeMotif(env, { userId, ...offlineOpts });
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '회사에도 가는 기억' });
    await M.setCompanySync({ enabled: true });
    await M.setCloudSync({ enabled: true, compartmentId: 'company' });
    const pDir = compDirOf(M, userId, 'personal');
    const cSync = path.join(compDirOf(M, userId, 'company'), 'sync.json');
    const goodCompanySync = fs.readFileSync(cSync, 'utf8');
    fs.writeFileSync(cSync, '{ broken');
    assert.equal((await M.requestWipe({ compartmentId: 'personal' })).ok, true);
    const fin = await M.finalizeWipe({ compartmentId: 'personal' });
    assert.notEqual(fin.ok, false, JSON.stringify(fin.code));
    const pMeta = readJsonFile(path.join(pDir, 'meta.json'));
    assert.equal(pMeta.wipe_epoch, 1);
    assert.equal(pMeta.wipe_in_progress, undefined);
    assert.equal(typeof pMeta.pending_company_cascade_wipe_id, 'string', '회사 반영 실패 표식');
    assert.equal(pMeta.pending_company_cascade_wipe_epoch, 1);
    assert.doesNotMatch(fs.readFileSync(path.join(pDir, 'ledger.jsonl'), 'utf8'), /회사에도 가는/, '개인 원장은 파기됐다');
    fs.writeFileSync(cSync, goodCompanySync);
    assert.equal((await M.snapshot({ compartmentId: 'personal' })).ok, true);
    const cdoc = readJsonFile(cSync);
    assert.ok(cdoc.personal_cascade_wipe_ids.includes(pMeta.pending_company_cascade_wipe_id), '연쇄 파기 ID를 다시 반영');
    assert.equal(cdoc.personal_wipe_epoch, 1);
    const after = readJsonFile(path.join(pDir, 'meta.json'));
    assert.equal(after.pending_company_wipe_cascade, undefined);
    assert.equal(after.pending_company_cascade_wipe_id, undefined);
    assert.equal(after.pending_company_cascade_wipe_epoch, undefined);
  } finally {
    M.dispose();
    await env.cleanup();
  }
});

test('GB3: 회사 칸만 암호화돼 있고 보호기가 없어도 평문 개인 칸의 삭제 요청 · 확정 파기는 통과한다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb3wipe-');
  const userId = 'user-gb3wipe';
  const M1 = makeMotif(env, { userId, ...offlineOpts });
  let M = null;
  try {
    await M1.declareCore({ slotKey: 'answer_length', value: '평문 개인 기억' });
    await M1.setCompanySync({ enabled: true });
    M1.dispose();
    // 회사 칸만 다른 때 보호기로 암호화돼 있고, 지금은 보호기가 없다(새 프로세스)
    fs.writeFileSync(path.join(compDirOf(M1, userId, 'company'), motifCrypto.KEYRING_FILE), 'sealed-elsewhere');
    M = makeMotif(env, { userId, ...offlineOpts });
    const req = await M.requestWipe({ compartmentId: 'personal' });
    assert.equal(req.ok, true, JSON.stringify(req.code));
    const fin = await M.finalizeWipe({ compartmentId: 'personal' });
    assert.notEqual(fin.ok, false, JSON.stringify(fin.code));
    assert.equal(readJsonFile(path.join(compDirOf(M, userId, 'personal'), 'meta.json')).wipe_epoch, 1);
  } finally {
    M1.dispose();
    M?.dispose();
    await env.cleanup();
  }
});

test('GB6: 암호화 승격은 meta.json에 진짜 subject_id를 남기고, 승격이 끝난 칸에 없으면 보강한다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb6sid-');
  const userId = 'user-gb6sid';
  const M1 = makeMotif(env, { userId });
  let M2 = null;
  let M3 = null;
  try {
    await M1.declareCore({ slotKey: 'answer_length', value: '승격될 기억' });
    M1.dispose();
    const metaPath = path.join(compDirOf(M1, userId, 'personal'), 'meta.json');
    const { subject_id: _drop, ...rest } = readJsonFile(metaPath);
    fs.writeFileSync(metaPath, JSON.stringify(rest));
    const prot = fakeProtector();
    M2 = makeMotif(env, { userId, keyProtector: prot });
    assert.equal((await M2.snapshot()).ok, true);
    let meta = readJsonFile(metaPath);
    assert.equal(meta.encryption_upgraded, true);
    assert.equal(meta.subject_id, userId, '1차 승격 때 subject_id 저장');
    M2.dispose();
    const { subject_id: _drop2, ...rest2 } = meta;
    fs.writeFileSync(metaPath, JSON.stringify(rest2));
    M3 = makeMotif(env, { userId, keyProtector: prot });
    assert.equal((await M3.snapshot()).ok, true);
    meta = readJsonFile(metaPath);
    assert.equal(meta.subject_id, userId, '이미 승격된 칸도 보강');
  } finally {
    M2?.dispose();
    M3?.dispose();
    await env.cleanup();
  }
});

test('GB4: strict 보호기 부재로 로그아웃 기동하면 처리할 파기가 없을 때도, 만료 파기가 있을 때도 평문 원장을 읽지 않는다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb4boot-');
  const userId = 'user-gb4boot';
  const M1 = makeMotif(env, { userId });
  const reads = [];
  const origReadFile = fsp.readFile;
  let M2 = null;
  let M3 = null;
  try {
    await M1.declareCore({ slotKey: 'answer_length', value: '읽히면 안 되는 평문' });
    M1.dispose();
    const pDir = compDirOf(M1, userId, 'personal');
    const metaPath = path.join(pDir, 'meta.json');
    const { subject_id: _drop, ...rest } = readJsonFile(metaPath);
    fs.writeFileSync(metaPath, JSON.stringify(rest));
    fsp.readFile = function patched(p, ...a) { if (String(p).endsWith('ledger.jsonl')) reads.push(String(p)); return origReadFile.call(this, p, ...a); };
    M2 = makeMotif(env, { auth: { signedIn: false }, encryptionPolicy: 'strict' });
    await sleep(200);
    M2.dispose();
    assert.deepEqual(reads, [], '처리할 일이 없으면 원장을 읽지 않는다');
    fs.writeFileSync(metaPath, JSON.stringify({ ...rest, pending_wipe: { target_wipe_epoch: 1, finalize_at: '2000-01-01T00:00:00.000Z' } }));
    M3 = makeMotif(env, { auth: { signedIn: false }, encryptionPolicy: 'strict' });
    await sleep(200);
    assert.deepEqual(reads, [], 'strict 보호기 부재면 계정 ID를 찾으려 평문 원장을 파싱하지 않는다');
  } finally {
    fsp.readFile = origReadFile;
    M2?.dispose();
    M3?.dispose();
    await env.cleanup();
  }
});

test('GB5: 보호기 없이 확정 파기하면 encryption_upgraded를 지워, 보호기가 돌아와도 DECRYPT_FAILED로 잠기지 않는다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb5enc-');
  const userId = 'user-gb5enc';
  const prot = fakeProtector();
  let clockMs = Date.parse('2026-12-08T00:00:00.000Z');
  const fakeNow = () => new Date(clockMs).toISOString();
  const M1 = makeMotif(env, { userId, keyProtector: prot, wipeGraceMs: 60_000, now: fakeNow });
  let M2 = null;
  let M3 = null;
  try {
    await M1.declareCore({ slotKey: 'answer_length', value: '암호화된 기억' });
    assert.equal((await M1.snapshot()).ok, true);
    const pDir = compDirOf(M1, userId, 'personal');
    assert.equal(readJsonFile(path.join(pDir, 'meta.json')).encryption_upgraded, true);
    assert.equal((await M1.requestWipe({ compartmentId: 'personal' })).ok, true);
    assert.ok(readJsonFile(path.join(pDir, 'meta.json')).pending_wipe, '유예 삭제가 아직 확정되지 않은 상태');
    M1.dispose();
    clockMs += 120_000;
    M2 = makeMotif(env, { userId, now: fakeNow });
    for (let i = 0; i < 100 && readJsonFile(path.join(pDir, 'meta.json')).pending_wipe; i++) await sleep(30);
    const meta = readJsonFile(path.join(pDir, 'meta.json'));
    assert.equal(meta.pending_wipe, null, '보호기 없이 기동 파기 확정');
    assert.equal(meta.encryption_upgraded, undefined, '평문 무덤 원장이면 승격 표식을 지운다');
    assert.equal(fs.existsSync(path.join(pDir, motifCrypto.KEYRING_FILE)), false);
    M2.dispose();
    M3 = makeMotif(env, { userId, keyProtector: prot, now: fakeNow });
    const snap = await M3.snapshot();
    assert.equal(snap.ok, true, JSON.stringify(snap.code));
    assert.equal(snap.wipe_epoch, 1);
  } finally {
    M1.dispose();
    M2?.dispose();
    M3?.dispose();
    await env.cleanup();
  }
});

test('GB7: deleteEvent의 원장 저장이 실패하면 방금 넣은 pending_cascade_ids를 되돌린다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb7del-');
  const userId = 'user-gb7del';
  const M = makeMotif(env, { userId, ...offlineOpts });
  const origRename = fsp.rename;
  const origRenameSync = fs.renameSync;
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '지울 기억' });
    await M.setCloudSync({ enabled: true, compartmentId: 'personal' });
    const pDir = compDirOf(M, userId, 'personal');
    const src = plainLedgerOf(pDir).find(ev => ev.kind === 'core_declared');
    fsp.rename = function patched(from, to, ...a) {
      if (String(to).endsWith('ledger.jsonl')) return Promise.reject(Object.assign(new Error('EIO'), { code: 'EIO' }));
      return origRename.call(this, from, to, ...a);
    };
    fs.renameSync = function patchedSync(from, to) {
      if (String(to).endsWith('ledger.jsonl')) throw Object.assign(new Error('EIO'), { code: 'EIO' });
      return origRenameSync.call(this, from, to);
    };
    let res;
    try { res = await M.deleteEvent({ eventId: src.id, compartmentId: 'personal' }); } catch (err) { res = { ok: false, code: err?.code }; }
    fsp.rename = origRename;
    fs.renameSync = origRenameSync;
    assert.equal(res.ok, false);
    assert.deepEqual(readJsonFile(path.join(pDir, 'sync.json')).pending_cascade_ids || [], [], '실패 직후 대기열에 남지 않는다');
    assert.ok(plainLedgerOf(pDir).some(ev => ev.id === src.id && !ev.purged), '원장은 그대로');
  } finally {
    fsp.rename = origRename;
    fs.renameSync = origRenameSync;
    M.dispose();
    await env.cleanup();
  }
});

test('GB8 · B6: pending_company_resync · 모드 전환 · 연쇄 대기열이 남으면 버전이 같아도 스냅샷은 dirty다', async () => {
  const env = await makeTempEnv('synk-motif-p2-gb8dirty-');
  const userId = 'user-gb8dirty';
  const M = makeMotif(env, { userId, ...offlineOpts });
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '회사 기억' });
    await M.setCompanySync({ enabled: true });
    await M.setCloudSync({ enabled: true, compartmentId: 'company' });
    // 기동 정리(배경 회사 재동기화 포함)가 끝난 뒤에 표식을 심는다(실제 sleep 없이 경합 제거)
    await M.whenBootSweepDone();
    const cDir = compDirOf(M, userId, 'company');
    // setCompartment는 배경 회사 재동기화를 깨우지 않으므로 오프라인 실패가 상태를 바꾸지 않는다
    const view = async () => (await M.setCompartment({ compartmentId: 'company' })).sync_state.status;
    const mv = (await M.setCompartment({ compartmentId: 'company' })).memory_version;
    const clean = { status: 'synced', last_synced_memory_version: mv, last_error: null, pending_company_resync: undefined, pending_mode_change: null, pending_cascade_ids: [] };
    patchSync(cDir, clean);
    assert.equal(await view(), 'synced');
    for (const patch of [{ pending_company_resync: true }, { pending_mode_change: 'enable_e2e' }, { pending_cascade_ids: ['ev-x'] }]) {
      patchSync(cDir, patch);
      assert.equal(await view(), 'dirty', JSON.stringify(patch));
      patchSync(cDir, clean);
    }
  } finally {
    M.dispose();
    await env.cleanup();
  }
});

test('B1 · B2: 만 14세 미만 확인 대기 칸은 스냅샷이 원장을 읽지 않고, 브리프 미리보기도 막는다', async () => {
  const env = await makeTempEnv('synk-motif-p2-b1u14-');
  const userId = 'user-b1u14';
  const M = makeMotif(env, { userId, keyProtector: fakeProtector() });
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '확인 대기 중 숨길 기억' });
    assert.equal((await M.snapshot()).ok, true);
    const dir = compDirOf(M, userId, 'personal');
    patchMeta(dir, { pending_under_14_confirm: true });
    fs.writeFileSync(path.join(dir, 'ledger.jsonl'), '{"schema":"SYNK-MOTIF-ENC-1","v":1,"broken"\n');
    const snap = await M.snapshot();
    assert.equal(snap.ok, true, JSON.stringify(snap.code));
    assert.equal(snap.pending_under_14_confirm, true);
    assert.deepEqual(snap.universal_core, {});
    const brief = await M.previewBrief({ intentEnum: 'work_biz', taskSummary: '확인 대기' });
    assert.equal(brief.ok, true, JSON.stringify(brief.code));
    assert.equal(brief.brief.blocked_quarantined, true);
    assert.doesNotMatch(brief.card_text, /숨길 기억/);
  } finally {
    M.dispose();
    await env.cleanup();
  }
});

test('GC1 · GC3: pull · push 응답에 상태 · 에포크 · 리비전이 빠지거나 틀리면 NETWORK로 거부한다', async () => {
  let reply = null;
  const { client, held } = clientRig({ fetchImpl: async () => new Response(JSON.stringify(reply), { status: 200 }) });
  const good = { version: 1, compartmentId: 'personal', status: 'active', wipeEpoch: 0, revision: 2 };
  reply = good;
  assert.equal((await client.pullCompartment(held, 'personal')).ok, true);
  for (const bad of [{ status: undefined }, { status: 'gone' }, { wipeEpoch: undefined }, { wipeEpoch: -1 }, { wipeEpoch: '1' }, { revision: undefined }, { revision: 1.5 }, { compartmentId: 'company' }]) {
    reply = { ...good, ...bad };
    const r = await client.pullCompartment(held, 'personal');
    assert.equal(r.code, 'NETWORK', JSON.stringify(bad));
    assert.equal(r.dispatched, true);
  }
  reply = { version: 1, compartmentId: 'personal', revision: 3 };
  assert.equal((await client.pushCompartment(held, { compartmentId: 'personal' })).ok, true);
  for (const bad of [{ revision: 0 }, { revision: undefined }, { revision: '3' }, { version: 2 }, { compartmentId: 'company' }]) {
    reply = { version: 1, compartmentId: 'personal', revision: 3, ...bad };
    assert.equal((await client.pushCompartment(held, { compartmentId: 'personal' })).code, 'NETWORK', JSON.stringify(bad));
  }
  // 설계 검토(Fable 5.2): /mcp-token도 action별 계약 검증(list=items · issue=token.tokenId · revoke=revoked)과 /wipe wipeId 필수 검증
  assert.equal((await client.wipeCompartment(held, { compartmentId: 'personal', expectedRevision: 0, targetWipeEpoch: 1 })).code, 'VALUE');
  reply = { version: 1, compartmentId: 'personal' };
  assert.equal((await client.manageRemoteMcpToken(held, { action: 'list', compartmentId: 'personal' })).code, 'NETWORK');
  assert.equal((await client.manageRemoteMcpToken(held, { action: 'revoke', compartmentId: 'personal', all: true })).code, 'NETWORK');
  assert.equal((await client.manageRemoteMcpToken(held, { action: 'issue', compartmentId: 'personal', label: 'custom' })).code, 'NETWORK');
  reply = { version: 1, compartmentId: 'personal', items: [] };
  assert.equal((await client.manageRemoteMcpToken(held, { action: 'list', compartmentId: 'personal' })).ok, true);
  reply = { version: 1, compartmentId: 'personal', revoked: [] };
  assert.equal((await client.manageRemoteMcpToken(held, { action: 'revoke', compartmentId: 'personal', all: true })).ok, true);
  reply = { version: 1, compartmentId: 'personal', token: { tokenId: 'tok_1' } };
  assert.equal((await client.manageRemoteMcpToken(held, { action: 'issue', compartmentId: 'personal', label: 'custom' })).ok, true);
});

test('실제 HTTP · GC2: /wipe가 WIPE_EPOCH_STALE과 함께 불완전하거나 파기가 확인되지 않은 current를 주면 보류 파기를 지우지 않는다', async t => {
  const { mk } = await httpRig(t, ['a']);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'answer_length', value: '파기 재시도 기억' });
  await A.M.setCloudSync({ enabled: true });
  assert.equal((await A.M.syncNow({})).ok, true);
  let current = null;
  A.f.ctl.respond = rec => (rec.path.endsWith('/wipe')
    ? new Response(JSON.stringify({ error: { code: 'WIPE_EPOCH_STALE' }, current }), { status: 409, headers: { 'Content-Type': 'application/json' } })
    : null);
  const pendingNow = () => readJsonFile(A.syncPath('personal')).pending_remote_wipe;
  current = { status: 'bogus', wipeEpoch: 5, revision: 9 };
  assert.equal((await A.M.requestWipe({ compartmentId: 'personal' })).ok, true);
  const fin = await A.M.finalizeWipe({ compartmentId: 'personal' });
  assert.equal(fin.remote_wipe?.ok, false);
  assert.ok(pendingNow(), '알 수 없는 상태면 보류 파기 유지');
  for (const cur of [{ status: 'wiped', wipeEpoch: '5', revision: 9 }, { status: 'active' }, { status: 'wiped', wipeEpoch: 0, lastWipeId: crypto.randomUUID(), revision: 9 }, { status: 'empty', wipeEpoch: 0, revision: 0 }]) {
    current = cur;
    const r = await A.M.syncNow({});
    assert.notEqual(r.sync_result?.ok, true, JSON.stringify(cur));
    assert.ok(pendingNow(), `보류 파기 유지: ${JSON.stringify(cur)}`);
  }
  A.f.ctl.respond = null;
  assert.equal((await A.M.syncNow({})).ok, true);
  assert.equal(pendingNow(), null, '서버가 실제로 파기하면 정리');
});

test('실제 HTTP · C2: 동기화가 꺼진 칸의 원격 파기 전송이 실패해도 상태는 off, last_error는 null로 남는다', async t => {
  const { mk } = await httpRig(t, ['a']);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'answer_length', value: '꺼진 칸 기억' });
  await A.M.setCloudSync({ enabled: true });
  assert.equal((await A.M.syncNow({})).ok, true);
  await A.M.setCloudSync({ enabled: false });
  A.f.ctl.respond = rec => (rec.path.endsWith('/wipe') ? new Response('{}', { status: 503 }) : null);
  assert.equal((await A.M.requestWipe({ compartmentId: 'personal' })).ok, true);
  await A.M.finalizeWipe({ compartmentId: 'personal' });
  const doc = readJsonFile(A.syncPath('personal'));
  assert.ok(doc.pending_remote_wipe, '원격 파기는 다음에 다시 보낸다');
  assert.equal(doc.status, 'off');
  assert.equal(doc.last_error, null);
  A.f.ctl.respond = null;
  await A.M.snapshot({});
  for (let i = 0; i < 100 && readJsonFile(A.syncPath('personal')).pending_remote_wipe; i++) await sleep(30);
  const done = readJsonFile(A.syncPath('personal'));
  assert.equal(done.pending_remote_wipe, null);
  assert.equal(done.status, 'off', '성공 뒤에도 꺼진 칸은 off');
});

test('실제 HTTP · C1: 파기된 봉인 칸을 받은 빈 기기가 unlockE2eSync하면 새 키로 봉인 업로드를 확정하고 켜기 예약을 정리한다', async t => {
  const { srv, mk } = await httpRig(t, ['a', 'b']);
  const B = mk(1);
  await B.M.declareCore({ slotKey: 'answer_length', value: 'B 봉인 기억' });
  await B.M.setCloudSync({ enabled: true });
  assert.equal((await B.M.syncNow({})).ok, true);
  assert.equal((await B.M.enableE2eSync({ passphrase: E2E_PASS, compartmentId: 'personal' })).ok, true);
  assert.equal((await B.M.requestWipe({ compartmentId: 'personal' })).ok, true);
  assert.notEqual((await B.M.finalizeWipe({ compartmentId: 'personal' })).ok, false);
  assert.equal((await srv.get('personal')).status, 'wiped');
  const A = mk(0);
  await A.M.setCloudSync({ enabled: true });
  await A.M.syncNow({});
  const unlocked = await A.M.unlockE2eSync({ passphrase: E2E_PASS + '-new', compartmentId: 'personal' });
  assert.equal(unlocked.ok, true, JSON.stringify(unlocked.code || unlocked.sync_result));
  const doc = readJsonFile(A.syncPath('personal'));
  assert.equal(doc.pending_mode_change, null, '켜기 예약이 확정됐다');
  const remote = await srv.get('personal');
  assert.equal(remote.mode, 'client_sealed');
  assert.equal(typeof remote.clientCiphertext, 'string', '새 키 봉인본이 올라갔다');
});

test('실제 HTTP · C3: 연령 보호 확인 대기 중에는 unlockE2eSync가 키를 저장하거나 동기화를 켜지 않는다', async t => {
  const { mk } = await httpRig(t, ['a', 'b']);
  const B = mk(1);
  await B.M.declareCore({ slotKey: 'answer_length', value: 'B 봉인 기억' });
  await B.M.setCloudSync({ enabled: true });
  assert.equal((await B.M.syncNow({})).ok, true);
  assert.equal((await B.M.enableE2eSync({ passphrase: E2E_PASS, compartmentId: 'personal' })).ok, true);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'answer_length', value: 'A 기억' });
  const aDir = compDirOf(A.M, ALICE, 'personal');
  patchMeta(aDir, { pending_under_14_confirm: true });
  const res = await A.M.unlockE2eSync({ passphrase: E2E_PASS, compartmentId: 'personal' });
  assert.equal(res.code, 'UNDER_14_QUARANTINED');
  assert.equal(fs.existsSync(path.join(aDir, motifCrypto.E2E_KEY_FILE)), false);
  assert.notEqual(fs.existsSync(A.syncPath('personal')) && readJsonFile(A.syncPath('personal')).enabled, true);
});

test('실제 HTTP · GC4: disableE2eSync가 서버에 닿지 못하면 앞서 있던 enable_e2e 예약을 되살린다', async t => {
  const { mk } = await httpRig(t, ['a']);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'answer_length', value: '모드 예약 기억' });
  await A.M.setCloudSync({ enabled: true });
  assert.equal((await A.M.syncNow({})).ok, true);
  patchSync(compDirOf(A.M, ALICE, 'personal'), { pending_mode_change: 'enable_e2e' });
  A.f.ctl.respond = rec => (rec.path.endsWith('/sync') ? new Response('{}', { status: 503 }) : null);
  await A.M.disableE2eSync({ compartmentId: 'personal' });
  assert.equal(readJsonFile(A.syncPath('personal')).pending_mode_change, 'enable_e2e');
});

test('실제 HTTP · GC5 · GC6: unlockE2eSync 도중 동기화를 끄면 키를 저장하지 않고 enabled를 되살리지 않으며, 성공하면 remote_mode_seen을 남긴다', async t => {
  const { mk } = await httpRig(t, ['a', 'b', 'c']);
  const B = mk(1);
  await B.M.declareCore({ slotKey: 'answer_length', value: 'B 봉인 기억' });
  await B.M.setCloudSync({ enabled: true });
  assert.equal((await B.M.syncNow({})).ok, true);
  assert.equal((await B.M.enableE2eSync({ passphrase: E2E_PASS, compartmentId: 'personal' })).ok, true);

  const A = mk(0);
  await A.M.declareCore({ slotKey: 'answer_length', value: 'A 기억' });
  A.f.ctl.before = async rec => {
    if (rec.method === 'GET' && rec.path.endsWith('/sync')) {
      A.f.ctl.before = null;
      await A.M.setCloudSync({ enabled: false, compartmentId: 'personal' });
    }
  };
  const res = await A.M.unlockE2eSync({ passphrase: E2E_PASS, compartmentId: 'personal' });
  assert.equal(res.code, 'SYNC_DISABLED');
  assert.equal(readJsonFile(A.syncPath('personal')).enabled, false);
  assert.equal(fs.existsSync(path.join(compDirOf(A.M, ALICE, 'personal'), motifCrypto.E2E_KEY_FILE)), false);

  // GC6: 잠금 해제 뒤 첫 동기화가 실패해도 원격 봉인 확인은 남는다
  const C = mk(2);
  await C.M.declareCore({ slotKey: 'answer_length', value: 'C 기억' });
  let gets = 0;
  C.f.ctl.respond = rec => {
    if (rec.method === 'GET' && rec.path.endsWith('/sync')) { gets += 1; if (gets === 1) return null; }
    return new Response('{}', { status: 503 });
  };
  await C.M.unlockE2eSync({ passphrase: E2E_PASS, compartmentId: 'personal' });
  assert.equal(readJsonFile(C.syncPath('personal')).remote_mode_seen, 'client_sealed');
});

test('실제 HTTP · GC7 · GC8 · C4: 원격 열쇠 발급 중 끄기 · 일괄 폐기 · 원격 파기 · 연령 격리가 끼면 기록 · 시크릿 없이 서버에서 끄고, 토큰 대기 중이면 보내지 않는다', async t => {
  const { mk } = await httpRig(t, ['a']);
  let tokenHook = null;
  const A = mk(0, { tokenHook: async () => { const h = tokenHook; tokenHook = null; if (h) await h(); } });
  await A.M.declareCore({ slotKey: 'answer_length', value: '원격 열쇠 경합 기억' });
  await A.M.setCloudSync({ enabled: true });
  assert.equal((await A.M.syncNow({})).ok, true);
  const pDir = compDirOf(A.M, ALICE, 'personal');
  const onIssue = fn => {
    A.f.ctl.after = async rec => {
      if (rec.method === 'POST' && rec.path.endsWith('/mcp-token') && rec.body?.action === 'issue') {
        A.f.ctl.after = null;
        await fn();
      }
    };
  };
  const issue = () => A.M.manageRemoteMcp({ action: 'issue', label: 'gemini_web', compartmentId: 'personal' });
  const expectBlocked = (res, code) => {
    assert.equal(res.ok, false, JSON.stringify(res));
    assert.equal(res.code, code);
    assert.equal(res.remote_issued, undefined, '시크릿 미노출');
    assert.deepEqual(readJsonFile(A.syncPath('personal')).remote_tokens || [], [], '기록하지 않는다');
  };

  onIssue(() => A.M.setCloudSync({ enabled: false, compartmentId: 'personal' }));
  expectBlocked(await issue(), 'SYNC_REQUIRED');
  await A.M.setCloudSync({ enabled: true, compartmentId: 'personal' });

  onIssue(() => A.M.manageRemoteMcp({ action: 'revoke', all: true, compartmentId: 'personal' }));
  expectBlocked(await issue(), 'TOKEN_REVOKED');

  const lastWipeId = readJsonFile(A.syncPath('personal')).last_wipe_id ?? null;
  onIssue(async () => patchSync(pDir, { last_wipe_id: crypto.randomUUID() }));
  expectBlocked(await issue(), 'WIPE_PENDING');
  patchSync(pDir, { last_wipe_id: lastWipeId });

  onIssue(async () => patchMeta(pDir, { pending_under_14_confirm: true }));
  expectBlocked(await issue(), 'UNDER_14_QUARANTINED');
  patchMeta(pDir, { pending_under_14_confirm: false });

  // 액세스 토큰을 기다리는 사이 동기화를 끄면 발급 요청 자체가 나가지 않는다
  const issuedBefore = A.f.ctl.log.filter(r => r.body?.action === 'issue').length;
  tokenHook = () => A.M.setCloudSync({ enabled: false, compartmentId: 'personal' });
  const blocked = await issue();
  assert.equal(blocked.ok, false);
  assert.equal(A.f.ctl.log.filter(r => r.body?.action === 'issue').length, issuedBefore, '발급 요청을 보내지 않았다');
  await A.M.setCloudSync({ enabled: true, compartmentId: 'personal' });

  const listed = await A.M.manageRemoteMcp({ action: 'list', compartmentId: 'personal' });
  assert.equal(listed.ok, true, JSON.stringify(listed.code));
  assert.equal(listed.remote_mcp.items.length, 0, '경합 중 발급된 열쇠는 서버에서 모두 꺼졌다');
  const ok = await issue();
  assert.equal(ok.ok, true, JSON.stringify(ok.code));
  assert.match(ok.remote_issued.clientSecret, /^smfs_/);
});

// ── Desktop v3-r3 P1 회귀(A1~A11 · GA1~GA4 · GA8~GA21) ──
const jsonRes = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('GA1 · A3: 원장 교체 뒤 meta.json 쓰기가 실패하면 확정된 삭제 ID를 pending_cascade_ids에서 되돌리지 않는다', async () => {
  const env = await makeTempEnv('synk-motif-p2-ga1del-');
  const userId = 'user-ga1del';
  const M = makeMotif(env, { userId, ...offlineOpts });
  const origRename = fsp.rename;
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '지울 기억' });
    await M.setCloudSync({ enabled: true, compartmentId: 'personal' });
    const pDir = compDirOf(M, userId, 'personal');
    const src = plainLedgerOf(pDir).find(ev => ev.kind === 'core_declared');
    let armed = true;
    fsp.rename = function patched(from, to, ...a) {
      if (armed && String(to).startsWith(pDir) && String(to).endsWith('meta.json')) {
        armed = false;
        return Promise.reject(Object.assign(new Error('EIO'), { code: 'EIO' }));
      }
      return origRename.call(this, from, to, ...a);
    };
    let res;
    try { res = await M.deleteEvent({ eventId: src.id, compartmentId: 'personal' }); } catch (err) { res = { ok: false, code: err?.code }; }
    fsp.rename = origRename;
    assert.equal(armed, false, 'meta.json 쓰기에서 실패시켰다');
    assert.ok(plainLedgerOf(pDir).some(ev => ev.kind === 'event_deleted' && ev.payload?.target_event_id === src.id), '원장에는 삭제가 확정됐다');
    assert.deepEqual(readJsonFile(path.join(pDir, 'sync.json')).pending_cascade_ids, [src.id], '확정된 삭제 ID는 대기열에 남는다');
    assert.equal(res?.ok, false, 'meta.json 실패는 호출자에게 실패로 보인다');
  } finally {
    fsp.rename = origRename;
    M.dispose();
    await env.cleanup();
  }
});

test('A10 · GA15: sync.json 선기록 직후 원장 교체 전에 꺼진 잔재는 재기동 직후(평문 · 암호화 모두) 정리된다', async () => {
  for (const prot of [null, fakeProtector()]) {
    const env = await makeTempEnv('synk-motif-p2-a10-');
    const userId = 'user-a10';
    const extra = { userId, ...offlineOpts, ...(prot ? { keyProtector: prot } : {}) };
    const M1 = makeMotif(env, extra);
    let M2 = null;
    try {
      await M1.declareCore({ slotKey: 'answer_length', value: '살아 있는 기억' });
      await M1.setCloudSync({ enabled: true, compartmentId: 'personal' });
      const pDir = compDirOf(M1, userId, 'personal');
      const live = (await M1.snapshot()).timeline?.find?.(ev => ev.kind === 'core_declared')?.id ||
        (prot ? (await decryptedLedgerOf(M1, 'personal', prot, userId)) : plainLedgerOf(pDir)).find(ev => ev.kind === 'core_declared').id;
      await M1.whenBootSweepDone();
      M1.dispose();
      // 강제 종료 재현: 삭제 ID만 sync.json에 남고 원장에는 아직 살아 있다
      patchSync(pDir, { pending_cascade_ids: [live, 'ev-already-gone'] });
      M2 = makeMotif(env, extra);
      assert.equal((await M2.snapshot()).ok, true);
      assert.deepEqual(readJsonFile(path.join(pDir, 'sync.json')).pending_cascade_ids, ['ev-already-gone'], prot ? '암호화 경로' : '평문 경로');
    } finally {
      M1.dispose();
      M2?.dispose();
      await env.cleanup();
    }
  }
});

test('실제 HTTP · GA2 · A1: 회사 칸 업로드 중 새로 생긴 개인 파기 표식 · 재동기화 표식은 보존하고, 이미 있던 표식은 비푸시 성공에서 정리한다', async t => {
  const { mk } = await httpRig(t, ['a']);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'answer_length', value: '회사로 가는 기억' });
  await A.M.setCompanySync({ enabled: true });
  await A.M.setCloudSync({ enabled: true, compartmentId: 'company' });
  const lateId = crypto.randomUUID();
  let injected = false;
  A.f.ctl.before = async rec => {
    if (!injected && rec.method === 'POST' && rec.path.endsWith('/sync') && rec.body?.compartmentId === 'company') {
      injected = true;
      const doc = readJsonFile(A.syncPath('company'));
      fs.writeFileSync(A.syncPath('company'), JSON.stringify({ ...doc, pending_company_resync: true, personal_cascade_wipe_ids: [...(doc.personal_cascade_wipe_ids || []), lateId] }, null, 2));
    }
  };
  const first = await A.M.syncNow({ compartmentId: 'company' });
  A.f.ctl.before = null;
  assert.equal(injected, true, '회사 칸 업로드가 나갔다');
  assert.equal(first.sync_result?.ok, true, JSON.stringify(first.sync_result));
  let doc = readJsonFile(A.syncPath('company'));
  assert.equal(doc.pending_company_resync, true, 'GA2: 업로드 도중 생긴 재동기화 표식은 지우지 않는다');
  assert.ok(doc.personal_cascade_wipe_ids.includes(lateId), 'GA2: 업로드 도중 생긴 개인 파기 표식을 덮어쓰지 않는다');
  // A1: 이미 있던 재동기화 표식은 다음 성공(비푸시 포함)에서 정리된다
  fs.writeFileSync(A.syncPath('company'), JSON.stringify({ ...doc, personal_cascade_wipe_ids: (doc.personal_cascade_wipe_ids || []).filter(id => id !== lateId) }, null, 2));
  const second = await A.M.syncNow({ compartmentId: 'company' });
  assert.equal(second.sync_result?.ok, true, JSON.stringify(second.sync_result));
  doc = readJsonFile(A.syncPath('company'));
  assert.equal(doc.pending_company_resync, undefined, 'A1: 시작 때 있던 재동기화 표식은 성공하면 정리한다');
});

test('GA3: confirmUnder14의 두 번째 칸 저장이 실패해도 이미 처리한 첫 칸의 원격 MCP 열쇠는 서버에서 폐기한다', async () => {
  const env = await makeTempEnv('synk-motif-p2-ga3u14-');
  const userId = 'user-ga3u14';
  const log = [];
  const M = makeMotif(env, {
    userId,
    getAccessToken: async () => 'tok-ga3',
    syncBaseUrl: 'https://example.invalid/api/native/solio/motif',
    fetcher: async (url, init = {}) => {
      let body = null;
      try { body = init.body ? JSON.parse(init.body) : null; } catch { body = null; }
      log.push({ path: new URL(String(url)).pathname, body });
      throw new TypeError('offline');
    },
  });
  const origRename = fsp.rename;
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '연령 확인 기억' });
    await M.setCompanySync({ enabled: true });
    await M.setCloudSync({ enabled: true, compartmentId: 'personal' });
    await M.setCloudSync({ enabled: true, compartmentId: 'company' });
    const pDir = compDirOf(M, userId, 'personal');
    const cDir = compDirOf(M, userId, 'company');
    patchMeta(pDir, { pending_under_14_confirm: true });
    patchMeta(cDir, { pending_under_14_confirm: true });
    log.length = 0;
    fsp.rename = function patched(from, to, ...a) {
      if (String(to).startsWith(cDir) && String(to).endsWith('ledger.jsonl')) return Promise.reject(Object.assign(new Error('EIO'), { code: 'EIO' }));
      return origRename.call(this, from, to, ...a);
    };
    try { await M.confirmUnder14({ purge: false }); } catch { /* 두 번째 칸 실패 */ }
    fsp.rename = origRename;
    const revokes = log.filter(r => r.path.endsWith('/mcp-token') && r.body?.action === 'revoke' && r.body?.all === true);
    assert.deepEqual(revokes.map(r => r.body.compartmentId), ['personal'], '로컬 처리를 마친 개인 칸만 원격 폐기한다');
  } finally {
    fsp.rename = origRename;
    M.dispose();
    await env.cleanup();
  }
});

test('실제 HTTP · GA4: 열쇠 하나 폐기는 동시에 진행 중인 새 열쇠 발급을 깨뜨리지 않는다', async t => {
  const { mk } = await httpRig(t, ['a']);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'answer_length', value: '원격 열쇠 기억' });
  await A.M.setCloudSync({ enabled: true });
  assert.equal((await A.M.syncNow({})).ok, true);
  const first = await A.M.manageRemoteMcp({ action: 'issue', label: 'gemini_web' });
  assert.equal(first.ok, true, JSON.stringify(first.code));
  let revoked = null;
  A.f.ctl.before = async rec => {
    if (rec.method === 'POST' && rec.path.endsWith('/mcp-token') && rec.body?.action === 'issue') {
      A.f.ctl.before = null;
      revoked = await A.M.manageRemoteMcp({ action: 'revoke', tokenId: first.remote_issued.tokenId });
    }
  };
  const second = await A.M.manageRemoteMcp({ action: 'issue', label: 'claude_web' });
  assert.equal(revoked?.ok, true, JSON.stringify(revoked?.code));
  assert.equal(second.ok, true, JSON.stringify(second.code));
  assert.ok(second.remote_issued?.clientSecret, '새 열쇠 시크릿을 돌려준다');
  const listed = await A.M.manageRemoteMcp({ action: 'list' });
  assert.deepEqual(listed.remote_mcp.items.map(i => i.tokenId), [second.remote_issued.tokenId], '새 열쇠는 서버에 살아 있다');
});

test('A4 · GA9: 연령 확인 대기 중이면 스냅샷의 원격 연결이 잠김(locked)으로 보인다', async () => {
  const env = await makeTempEnv('synk-motif-p2-a4lock-');
  const userId = 'user-a4lock';
  const M = makeMotif(env, { userId, ...offlineOpts });
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '기억' });
    patchMeta(compDirOf(M, userId, 'personal'), { pending_under_14_confirm: true });
    const snap = await M.snapshot();
    assert.equal(snap.remote_mcp.available, false);
    assert.equal(snap.remote_mcp.blocked_reason, 'locked');
  } finally {
    M.dispose();
    await env.cleanup();
  }
});

test('A5 · GA10: persistDerivedState는 컴파일 전에 meta의 단조 보호 표식을 state에 합친다', async () => {
  const env = await makeTempEnv('synk-motif-p2-a5fold-');
  const userId = 'user-a5fold';
  const M = makeMotif(env, { userId, ...offlineOpts });
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '기억' });
    const pDir = compDirOf(M, userId, 'personal');
    patchMeta(pDir, { minor_relocked: true, storage_frozen_under_14: true, access_quarantined: true, pending_under_14_confirm: true });
    // 연령 확인 해제(dismiss)는 확인 대기만 내리고, 나머지 단조 표식은 state.json에도 그대로 남아야 한다
    await M.dismissUnder14({});
    const state = readJsonFile(path.join(pDir, 'state.json'));
    assert.equal(state.minor_relocked, true);
    assert.equal(state.storage_frozen_under_14, true);
    assert.equal(state.access_quarantined, true);
  } finally {
    M.dispose();
    await env.cleanup();
  }
});

test('실제 HTTP · A6 · GA11: 이미 server_encrypted로 파기된 원격 칸에 남은 disable_e2e 예약은 비푸시 성공에서 정리한다', async t => {
  const { mk } = await httpRig(t, ['a']);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'answer_length', value: '파기할 기억' });
  await A.M.setCloudSync({ enabled: true });
  assert.equal((await A.M.syncNow({})).ok, true);
  await A.M.requestWipe({ compartmentId: 'personal' });
  await A.M.finalizeWipe({ compartmentId: 'personal' });
  assert.equal((await A.M.syncNow({})).sync_result?.ok, true);
  const before = readJsonFile(A.syncPath('personal'));
  assert.equal(before.pending_remote_wipe, null, '원격 파기가 확정됐다');
  fs.writeFileSync(A.syncPath('personal'), JSON.stringify({ ...before, pending_mode_change: 'disable_e2e' }, null, 2));
  const res = await A.M.syncNow({});
  assert.equal(res.sync_result?.ok, true, JSON.stringify(res.sync_result));
  assert.equal(readJsonFile(A.syncPath('personal')).pending_mode_change, null, '봉인본이 없는 파기 칸의 끄기 예약은 정리된다');
});

test('A7 · GA12: 삭제 유예 · 연령 확인 대기 중 enableE2eSync는 키를 저장하지 않고 막힌다', async () => {
  const env = await makeTempEnv('synk-motif-p2-a7e2e-');
  const userId = 'user-a7e2e';
  const M = makeMotif(env, { userId, ...offlineOpts, keyProtector: fakeProtector() });
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '기억' });
    const pDir = compDirOf(M, userId, 'personal');
    const keyFile = path.join(pDir, motifCrypto.E2E_KEY_FILE);
    await M.requestWipe({ compartmentId: 'personal' });
    assert.equal((await M.enableE2eSync({ passphrase: E2E_PASS })).code, 'WIPE_PENDING');
    assert.equal(fs.existsSync(keyFile), false, '유예 중에는 키를 저장하지 않는다');
    assert.equal((await M.cancelWipe({ compartmentId: 'personal' })).ok, true);
    patchMeta(pDir, { pending_under_14_confirm: true });
    assert.equal((await M.enableE2eSync({ passphrase: E2E_PASS })).code, 'UNDER_14_QUARANTINED');
    assert.equal(fs.existsSync(keyFile), false, '연령 확인 대기 중에는 키를 저장하지 않는다');
  } finally {
    M.dispose();
    await env.cleanup();
  }
});

test('A8 · GA13: enable_e2e 예약 중에는 원격 열쇠를 발급하지 않는다', async () => {
  const env = await makeTempEnv('synk-motif-p2-a8issue-');
  const userId = 'user-a8issue';
  const M = makeMotif(env, { userId, ...offlineOpts });
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '기억' });
    await M.setCloudSync({ enabled: true, compartmentId: 'personal' });
    patchSync(compDirOf(M, userId, 'personal'), { revision: 1, pending_mode_change: 'enable_e2e' });
    assert.equal((await M.manageRemoteMcp({ action: 'issue', label: 'gemini_web' })).code, 'E2E_SEALED_LOCAL_ONLY');
  } finally {
    M.dispose();
    await env.cleanup();
  }
});

test('실제 HTTP · A8 · GA13: 목록 응답을 기다리는 사이 봉인 모드로 바뀌면 칸 잠금 안에서 보고 목록을 쓰지 않는다', async t => {
  const { mk } = await httpRig(t, ['a']);
  const A = mk(0);
  await A.M.declareCore({ slotKey: 'answer_length', value: '목록 기억' });
  await A.M.setCloudSync({ enabled: true });
  assert.equal((await A.M.syncNow({})).ok, true);
  assert.equal((await A.M.manageRemoteMcp({ action: 'issue', label: 'gemini_web' })).ok, true);
  A.f.ctl.after = async rec => {
    if (rec.method === 'POST' && rec.path.endsWith('/mcp-token') && rec.body?.action === 'list') {
      A.f.ctl.after = null;
      const doc = readJsonFile(A.syncPath('personal'));
      fs.writeFileSync(A.syncPath('personal'), JSON.stringify({ ...doc, mode: 'client_sealed', remote_tokens: [] }, null, 2));
    }
  };
  await A.M.manageRemoteMcp({ action: 'list' });
  assert.deepEqual(readJsonFile(A.syncPath('personal')).remote_tokens, [], '봉인 칸에 늦은 목록을 되살리지 않는다');
});

test('A9 · GA14: 앱 번들 위 조상 폴더가 그룹 · 타인 쓰기이거나 링크면 동봉 Node를 거부한다', { skip: process.platform === 'win32' }, async () => {
  const env = await makeTempEnv('synk-motif-p2-a9anc-');
  try {
    const parent = path.join(env.root, 'Apps');
    const app = path.join(parent, 'SYNK.app');
    const resources = path.join(app, 'Contents', 'Resources');
    fs.mkdirSync(resources, { recursive: true });
    for (const d of [parent, app, path.join(app, 'Contents')]) fs.chmodSync(d, 0o755);
    const { dir, bin } = stageBundled(resources);
    assert.equal(binder.checkBundledBinaryGuard(bin, dir, process.platform), null, '조상이 모두 막혀 있으면 통과');
    fs.chmodSync(parent, 0o777);
    assert.equal(binder.checkBundledBinaryGuard(bin, dir, process.platform), 'MOTIF_NODE_WRITABLE', '타인 쓰기 조상 거부');
    fs.chmodSync(parent, 0o775);
    assert.equal(binder.checkBundledBinaryGuard(bin, dir, process.platform), 'MOTIF_NODE_WRITABLE', '그룹 쓰기 조상 거부');
    fs.chmodSync(parent, 0o755);
    const real = path.join(env.root, 'real-apps');
    fs.renameSync(parent, real);
    fs.symlinkSync(real, parent);
    const linkedBin = path.join(parent, 'SYNK.app', 'Contents', 'Resources', 'motif-node', path.basename(bin));
    assert.equal(binder.checkBundledBinaryGuard(linkedBin, path.dirname(linkedBin), process.platform), 'MOTIF_NODE_SYMLINK', '링크 조상 거부');
  } finally {
    await env.cleanup();
  }
});

test('A11 · GA16 · GA18: GET /sync는 파기 ID 계약을, POST /sync는 판 번호 증가와 모드 일치를 확인한다', async () => {
  let reply = null;
  const { client, held } = clientRig({ fetchImpl: async () => jsonRes(reply) });
  const base = { version: 1, compartmentId: 'personal', revision: 2 };
  for (const [doc, ok] of [
    [{ ...base, status: 'wiped', wipeEpoch: 1, lastWipeId: null }, false],
    [{ ...base, status: 'active', wipeEpoch: 2, lastWipeId: '' }, false],
    [{ ...base, status: 'active', wipeEpoch: 1 }, false],
    [{ ...base, status: 'active', wipeEpoch: 1, lastWipeId: 'w-1' }, true],
    [{ ...base, status: 'empty', revision: 0, wipeEpoch: 0, lastWipeId: null }, true],
    [{ ...base, status: 'active', wipeEpoch: 0 }, true],
  ]) {
    reply = doc;
    const res = await client.pullCompartment(held, 'personal');
    assert.equal(res.ok, ok, JSON.stringify(doc));
    if (!ok) assert.equal(res.code, 'NETWORK');
  }
  const body = { compartmentId: 'personal', expectedRevision: 5, mode: 'client_sealed' };
  for (const [doc, ok] of [
    [{ ...base, revision: 5, mode: 'client_sealed' }, false],
    [{ ...base, revision: 6, mode: 'server_encrypted' }, false],
    [{ ...base, revision: 6 }, false],
    [{ ...base, revision: 6, mode: 'client_sealed' }, true],
  ]) {
    reply = doc;
    const res = await client.pushCompartment(held, body);
    assert.equal(res.ok, ok, JSON.stringify(doc));
  }
});

test('GA17: WIPE_EPOCH_STALE 응답의 지금 상태에 판 번호나 파기 ID가 빠지면 보류 파기를 지우지 않는다', async () => {
  const env = await makeTempEnv('synk-motif-p2-ga17-');
  const userId = 'user-ga17';
  let current = null;
  const M = makeMotif(env, {
    userId,
    getAccessToken: async () => 'tok-ga17',
    syncBaseUrl: 'https://example.invalid/api/native/solio/motif',
    fetcher: async url => {
      if (new URL(String(url)).pathname.endsWith('/wipe')) return jsonRes({ error: { code: 'WIPE_EPOCH_STALE' }, current }, 409);
      throw new TypeError('offline');
    },
  });
  try {
    await M.declareCore({ slotKey: 'answer_length', value: '기억' });
    await M.setCloudSync({ enabled: true, compartmentId: 'personal' });
    const pDir = compDirOf(M, userId, 'personal');
    const pending = { wipeId: crypto.randomUUID(), targetWipeEpoch: 1, cascadeCompanyFromPersonal: true };
    for (const cur of [
      { status: 'active', wipeEpoch: 3, lastWipeId: 'w-remote' },
      { status: 'wiped', wipeEpoch: 3, revision: 4 },
      { status: 'wiped', wipeEpoch: 3, revision: -1, lastWipeId: 'w-remote' },
    ]) {
      current = cur;
      patchSync(pDir, { enabled: true, revision: 2, pending_remote_wipe: pending });
      await M.syncNow({});
      assert.deepEqual(readJsonFile(path.join(pDir, 'sync.json')).pending_remote_wipe, pending, JSON.stringify(cur));
    }
    current = { status: 'wiped', wipeEpoch: 3, revision: 4, lastWipeId: 'w-remote' };
    await M.syncNow({});
    assert.equal(readJsonFile(path.join(pDir, 'sync.json')).pending_remote_wipe, null, '온전한 지금 상태면 정리한다');
  } finally {
    M.dispose();
    await env.cleanup();
  }
});

test('실제 HTTP · GA19: 큐에서 기다리는 사이 동기화를 끄면 E2E 잠금 해제가 키를 저장하거나 동기화를 되살리지 않는다', async t => {
  let onEnqueued = null;
  const { mk } = await httpRig(t, ['a']);
  const A = mk(0, { extra: { onSyncEnqueued: comp => { if (onEnqueued) onEnqueued(comp); } } });
  await A.M.declareCore({ slotKey: 'answer_length', value: '봉인 기억' });
  await A.M.setCloudSync({ enabled: true });
  assert.equal((await A.M.syncNow({})).ok, true);
  let release;
  const gate = new Promise(r => { release = r; });
  let reached;
  const atGet = new Promise(r => { reached = r; });
  A.f.ctl.before = async rec => {
    if (rec.method === 'GET' && rec.path.endsWith('/sync')) { A.f.ctl.before = null; reached(); await gate; }
  };
  const syncing = A.M.syncNow({});
  await atGet;
  const queued = new Promise(r => { onEnqueued = () => { onEnqueued = null; r(); }; });
  const unlocking = A.M.unlockE2eSync({ passphrase: E2E_PASS });
  await queued;
  assert.equal((await A.M.setCloudSync({ enabled: false })).ok, true);
  release();
  const res = await unlocking;
  await syncing;
  assert.equal(res.code, 'SYNC_DISABLED');
  const doc = readJsonFile(A.syncPath('personal'));
  assert.equal(doc.enabled, false, '동기화를 되살리지 않는다');
  assert.equal(fs.existsSync(path.join(compDirOf(A.M, ALICE, 'personal'), motifCrypto.E2E_KEY_FILE)), false, '키를 저장하지 않는다');
});

test('실제 HTTP · GA20 · GA21: 발급 뒤 스냅샷을 만드는 사이 동기화를 끄면 시크릿을 돌려주지 않고 서버에서 그 열쇠를 끈다', async t => {
  let armed = false;
  let M = null;
  let disabling = null;
  const { mk } = await httpRig(t, ['a']);
  const A = mk(0, {
    extra: {
      now: () => {
        // 끄기는 진입 즉시(await 전) 끄기 순번을 올린다. 끝나기를 아래에서 기다린다(시험이 끝난 뒤 남는 작업 0건)
        if (armed) { armed = false; disabling = M.setCloudSync({ enabled: false }); }
        return new Date().toISOString();
      },
    },
  });
  M = A.M;
  await A.M.declareCore({ slotKey: 'answer_length', value: '늦은 발급 기억' });
  await A.M.setCloudSync({ enabled: true });
  assert.equal((await A.M.syncNow({})).ok, true);
  A.f.ctl.after = async rec => {
    if (rec.method === 'POST' && rec.path.endsWith('/mcp-token') && rec.body?.action === 'issue') {
      A.f.ctl.after = null;
      armed = true;
    }
  };
  const res = await A.M.manageRemoteMcp({ action: 'issue', label: 'gemini_web' });
  assert.ok(disabling, '발급 도중 동기화 끄기가 끼어들었다');
  assert.equal((await disabling).ok, true);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'SYNC_REQUIRED');
  assert.equal(res.remote_issued, undefined, '시크릿을 돌려주지 않는다');
  const issuedId = A.f.ctl.log.filter(r => r.path.endsWith('/mcp-token') && r.body?.action === 'revoke' && typeof r.body?.tokenId === 'string').map(r => r.body.tokenId).at(-1);
  assert.ok(issuedId, '방금 발급한 열쇠를 서버에서 폐기 요청했다');
  assert.equal((readJsonFile(A.syncPath('personal')).remote_tokens || []).length, 0, '로컬 목록에도 남기지 않는다');
  assert.equal((await A.M.setCloudSync({ enabled: true })).ok, true);
  const listed = await A.M.manageRemoteMcp({ action: 'list' });
  assert.equal(listed.remote_mcp.items.length, 0, '서버에도 살아 있는 열쇠가 없다');
});
