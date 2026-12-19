'use strict';
// Solio Pick 1단계 배선 3파일(main.cjs · solio-motif-desktop.cjs · solio-motif-lock.cjs) 회귀 시험(r2 GA1~GA5).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const E = require('../src/solio-pick-engine.cjs');
const { createDesktopSolioMotif } = require('../src/solio-motif-desktop.cjs');
const { atomicWriteFile } = require('../src/solio-motif-lock.cjs');

const TMP = [];
const tmpDir = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-pick-wiring-')); TMP.push(d); return d; };
test.after(() => { for (const d of TMP) fs.rmSync(d, { recursive: true, force: true }); });

const ACCOUNT_A = '30000000-0000-4000-8000-0000000000a1';
const ACCOUNT_B = '30000000-0000-4000-8000-0000000000b2';
const SELF = { compartmentId: 'personal', scopeKind: 'self' };
const CONCISE = { domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'concise', polarity: 'adopt' };
const KEY_CONCISE = 'copy_tone|copyTone|concise|adopt';
const BLOCK_CONCISE = '[Pick] 선호 간결한 말투 [/Pick]';
const h64 = 'c'.repeat(64);
const copyMatch = i => ({ id: 'm' + i, ts: i, domain: 'copy_tone', left: { candidateHash: h64, attrs: { copyTone: 'concise' } }, right: { candidateHash: h64, attrs: { copyTone: 'formal' } }, outcome: 'left', reasonChip: null });

function makeRig(userId = ACCOUNT_A) {
  const root = tmpDir();
  for (const d of ['u', 'h', 'a']) fs.mkdirSync(path.join(root, d));
  const st = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: userId, is_adult_verified: true } };
  const real = createDesktopSolioMotif({
    userData: path.join(root, 'u'), homeDir: path.join(root, 'h'), appDataDir: path.join(root, 'a'),
    platform: process.platform, getAuthState: () => st, wipeGraceMs: 600000,
  });
  const motif = { snapshot: i => real.snapshot(i), upsertOverlay: i => real.upsertOverlay(i), deleteOverlay: i => real.deleteOverlay(i), feedbackTone: i => real.feedbackTone(i) };
  const host = E.createSolioPickHost({ userData: path.join(root, 'u'), getAuthState: () => st, motif });
  const dir = path.join(root, 'u', 'Office', userId, 'pick', 'personal', 'self');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'matches.json'), JSON.stringify({ v: 1, matches: Array.from({ length: 3 }, (_, i) => copyMatch(i)) }));
  const compDirOf = () => {
    const walk = d => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) {
          if (e.name === 'personal' && fs.existsSync(path.join(p, 'meta.json'))) return p;
          const hit = walk(p);
          if (hit) return hit;
        }
      }
      return null;
    };
    return walk(root);
  };
  const rub = () => JSON.parse(fs.readFileSync(path.join(dir, 'rubric.json'), 'utf8'));
  const slotOf = async () => (await real.snapshot({ compartmentId: 'personal' })).domain_overlays?.creative_leisure?.draft_format?.value ?? null;
  return { root, st, real, host, dir, compDirOf, rub, slotOf };
}

test('wiring r2 GA1 & GA5: general writes (setHonorific) keep requireSameLogin=true and block ledger rename synchronously on account switch', async t => {
  const r = makeRig(ACCOUNT_A);
  assert.equal((await r.real.setHonorific({ compartmentId: 'personal', honorific: 'polite' })).ok, true);
  const ledgerPath = path.join(r.compDirOf(), 'ledger.jsonl');
  const before = fs.readFileSync(ledgerPath);
  const origOpen = fsp.open;
  t.after(() => { fsp.open = origOpen; });
  fsp.open = async (p, ...rest) => {
    const fh = await origOpen(p, ...rest);
    if (!/\.ledger\.jsonl\..*\.tmp$/.test(String(p))) return fh;
    const close = fh.close.bind(fh);
    fh.close = async () => {
      r.st.account = { synk_user_id: ACCOUNT_B, is_adult_verified: true };
      r.st.sessionGeneration = 2;
      return close();
    };
    return fh;
  };
  const res = await r.real.setHonorific({ compartmentId: 'personal', honorific: 'casual' });
  fsp.open = origOpen;
  assert.equal(res.ok, false);
  assert.equal(res.code, 'AUTH_CHANGED');
  assert.deepEqual(fs.readFileSync(ledgerPath), before, '계정 전환 뒤 이전 계정의 원장이 교체되지 않는다');
  // beforeRename이 예약한 마이크로태스크 안에서 대상 파일을 읽으면 이미 동기 renameSync로 새 내용으로 교체돼 있어야 한다(wiring r3 GA4)
  const d = tmpDir();
  const target = path.join(d, 'x.txt');
  fs.writeFileSync(target, 'old');
  let seenInMicrotask = null;
  await atomicWriteFile(target, 'new', {
    rootBoundary: d,
    beforeRename: () => {
      Promise.resolve().then(() => { seenInMicrotask = fs.readFileSync(target, 'utf8'); });
    },
  });
  await Promise.resolve();
  assert.equal(seenInMicrotask, 'new', '마이크로태스크가 실행되기 전에 동기 renameSync로 이미 새 내용이 확정돼야 한다');
});

test('wiring r2 GA2: meta.json symlink throws SYMLINK_FORBIDDEN instead of falling back to default meta', async t => {
  const r = makeRig(ACCOUNT_A);
  assert.equal((await r.real.upsertOverlay({ compartmentId: 'personal', guideDomain: 'creative_leisure', slotKey: 'draft_format', value: '보존 값' })).ok, true);
  const compDir = r.compDirOf();
  const metaPath = path.join(compDir, 'meta.json');
  const origLstat = fsp.lstat;
  t.after(() => { fsp.lstat = origLstat; });
  fsp.lstat = async (p, ...rest) => {
    const st = await origLstat(p, ...rest);
    if (path.resolve(String(p)) === path.resolve(metaPath)) {
      return Object.assign(Object.create(Object.getPrototypeOf(st)), st, { isSymbolicLink: () => true });
    }
    return st;
  };
  const snap = await r.real.snapshot({ compartmentId: 'personal' });
  assert.equal(snap.ok, false, '심볼릭 링크 meta.json은 정상 스냅샷을 돌려주지 않는다');
  const ledgerBefore = fs.readFileSync(path.join(compDir, 'ledger.jsonl'));
  const writeRes = await r.real.setHonorific({ compartmentId: 'personal', honorific: 'casual' });
  assert.equal(writeRes.ok, false);
  assert.deepEqual(fs.readFileSync(path.join(compDir, 'ledger.jsonl')), ledgerBefore, '심볼릭 링크 meta.json에서는 원장에 쓰지 않는다');
});

test('wiring r2 GA3: meta.json EBUSY during first Pick upsert returns WIPE_EPOCH_STALE (pre-commit reject) and clears pendingBlockHash so user text is never deleted', async t => {
  const r = makeRig(ACCOUNT_A);
  // 초기 기준표 확보(lastMotifWipeSeq: 0)
  assert.equal((await r.host.snapshot(SELF)).ok, true);
  // 모티프 upsertOverlay 시점에 meta.json 읽기가 EBUSY 실패하도록 주입
  const origReadFile = fsp.readFile;
  t.after(() => { fsp.readFile = origReadFile; });
  let failOnUpsert = false;
  const origUpsert = r.real.upsertOverlay;
  r.real.upsertOverlay = async input => {
    failOnUpsert = true;
    try { return await origUpsert(input); } finally { failOnUpsert = false; }
  };
  fsp.readFile = async (p, ...rest) => {
    if (failOnUpsert && String(p).endsWith('meta.json')) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
    return origReadFile(p, ...rest);
  };
  const res = await r.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  r.real.upsertOverlay = origUpsert;
  fsp.readFile = origReadFile;
  assert.equal(res.ok, true);
  assert.equal(res.motifResult, 'PENDING');
  assert.equal(r.rub().motifMeta.copy_tone?.pendingBlockHash, undefined, '커밋 전 거절(WIPE_EPOCH_STALE)에서 예정 해시를 지웠다');
  // 사용자가 같은 [Pick] 문구를 직접 저장한 뒤 Pick 연동을 해제해도 사용자 슬롯을 지우지 않는다
  assert.equal((await r.real.upsertOverlay({ compartmentId: 'personal', guideDomain: 'creative_leisure', slotKey: 'draft_format', value: BLOCK_CONCISE })).ok, true);
  const un = await r.host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  assert.equal(un.motifResult, 'SLOT_USER_MODIFIED');
  assert.equal(await r.slotOf(), BLOCK_CONCISE, '사용자가 직접 저장한 슬롯은 보호된다');
});

test('wiring r2 GA4: main solioPickKeyOf uses renewingAccount() so restoring/signedIn:false during same-account token refresh keeps in-progress Pick sessions', () => {
  const src = fs.readFileSync(require.resolve('../src/main.cjs'), 'utf8');
  assert.match(src, /const solioPickKeyOf=s=>\{const id=s\?\.signedIn===true\?s\.account\?\.synk_user_id:renewingAccount\(\);return typeof id==='string'&&id\?`\$\{id\}:\$\{s\?\.sessionGeneration\}`:'';\};/);
  // 실제 auth-service.cjs의 renewingAccountId 동작(같은 세대 restoring + signedIn:false)과 동일한 흐름을 검증
  let renewingId = null;
  const keyOf = s => {
    const id = s?.signedIn === true ? s.account?.synk_user_id : renewingId;
    return typeof id === 'string' && id ? `${id}:${s?.sessionGeneration}` : '';
  };
  const st = { signedIn: true, status: 'signed-in', account: { synk_user_id: ACCOUNT_A }, sessionGeneration: 1 };
  const host = E.createSolioPickHost({ userData: tmpDir(), getAuthState: () => st });
  let authKey = keyOf(st);
  const notify = next => {
    const k = keyOf(next);
    if (k !== authKey) { authKey = k; host.accountChanged(); }
  };
  return (async () => {
    const cand = id => ({ id, title: id, revealLabel: id, kind: 'text', content: '본문 ' + id, attrs: { copyTone: 'concise' } });
    const s = await host.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('a'), cand('b'), cand('c')] });
    assert.equal(s.ok, true);
    const v1 = await host.recordVote({ ...SELF, sessionId: s.sessionId, matchId: s.match.matchId, outcome: 'left' });
    assert.equal(v1.ok, true);
    // 토큰 갱신 시작: auth-service.cjs install()이 status='restoring', signedIn=false를 보내지만 renewingAccount()가 ACCOUNT_A를 유지한다
    renewingId = ACCOUNT_A;
    notify({ signedIn: false, status: 'restoring', account: null, sessionGeneration: 1 });
    // 토큰 갱신 완료: 다시 signedIn=true, 같은 계정 · 같은 세대
    renewingId = null;
    notify({ signedIn: true, status: 'signed-in', account: { synk_user_id: ACCOUNT_A }, sessionGeneration: 1 });
    const v2 = await host.recordVote({ ...SELF, sessionId: s.sessionId, matchId: v1.match.matchId, outcome: 'left' });
    assert.equal(v2.ok, true, '같은 계정 토큰 갱신 뒤에도 진행 중인 비교가 SESSION_NOT_FOUND로 끊기지 않는다');
    // 실제 로그아웃(discard): renewingAccount()=null, sessionGeneration 증가 → 즉시 세션 소거
    renewingId = null;
    notify({ signedIn: false, status: 'signed-out', account: null, sessionGeneration: 2 });
    const v3 = await host.recordVote({ ...SELF, sessionId: s.sessionId, matchId: v2.match.matchId, outcome: 'left' });
    assert.equal(v3.code, 'SESSION_NOT_FOUND');
  })();
});

test('wiring r3 GA1: confirmUnder14({ purge: false }) returns error and preserves personal pending_under_14_confirm when company meta read fails with EBUSY', async t => {
  const r = makeRig(ACCOUNT_A);
  // 개인 칸에 만 14세 미만 확인 대기 상태 생성
  await r.real.upsertOverlay({ compartmentId: 'personal', guideDomain: 'creative_leisure', slotKey: 'memo_age', value: '저는 만 12살이에요' });
  const before = await r.real.snapshot({ compartmentId: 'personal' });
  assert.equal(before.pending_under_14_confirm, true);
  // 회사 칸을 먼저 초기화해 meta.json이 존재하게 만든 뒤, confirmUnder14 중 회사 칸 meta.json 읽기에 EBUSY 주입
  await r.real.upsertOverlay({ compartmentId: 'company', guideDomain: 'work_finance', slotKey: 'priority_rule', value: '회사 기준' });
  // 앱이 켜지고 0.02초 뒤에 도는 기동 정리도 회사 칸 meta.json을 읽는다. 끝난 뒤에 세어야 주입한 EBUSY를 정리가 가로채지 않는다
  await r.real.whenBootSweepDone();
  const origReadFile = fsp.readFile;
  t.after(() => { fsp.readFile = origReadFile; });
  let failOnce = true;
  let companyReads = 0;
  fsp.readFile = async (p, ...rest) => {
    const s = String(p).replace(/\\/g, '/');
    if (s.endsWith('/company/meta.json')) {
      companyReads += 1;
      // 1회차(ensureCrypto)·2회차(confirmUnder14의 cMeta)는 통과하고, 3회차(appendEventsLocked 안 readMeta)에서 EBUSY 발생
      if (failOnce && companyReads >= 3) { failOnce = false; throw Object.assign(new Error('busy'), { code: 'EBUSY' }); }
    }
    return origReadFile(p, ...rest);
  };
  const res = await r.real.confirmUnder14({ compartmentId: 'personal', purge: false });
  fsp.readFile = origReadFile;
  assert.equal(res.ok, false, '회사 칸 저장이 실패하면 confirmUnder14도 실패를 반환한다');
  const after = await r.real.snapshot({ compartmentId: 'personal' });
  assert.equal(after.pending_under_14_confirm, true, '개인 칸 확인 대기 표식이 풀리지 않고 남아 재시도할 수 있다');
});

test('wiring r3 GA5: ENCRYPTION_UNAVAILABLE is a pre-commit reject so pendingBlockHash is cleared and user text is never deleted', async () => {
  const B = require('../src/solio-pick-motif-bridge.cjs');
  assert.equal(B.PRE_COMMIT_REJECT.has('ENCRYPTION_UNAVAILABLE'), true);
  assert.equal(B.PRE_COMMIT_REJECT.has('SECURE_STORAGE_UNAVAILABLE'), false, '원장 저장 뒤 스냅샷 단계에서도 나올 수 있어 예정 해시를 지우지 않는다');
  assert.equal(B.PRE_COMMIT_REJECT.has('DECRYPT_FAILED'), false, '원장 저장 뒤 스냅샷 단계에서도 나올 수 있어 예정 해시를 지우지 않는다');
  const root = tmpDir();
  const st = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: ACCOUNT_A } };
  const slots = {};
  let failEnc = true;
  const motif = {
    async snapshot() { return { ok: true, wipe_epoch: 0, local_wipe_seq: 0, domain_overlays: slots.v ? { creative_leisure: { draft_format: { value: slots.v } } } : {} }; },
    async upsertOverlay({ value }) {
      if (failEnc) { failEnc = false; return { ok: false, code: 'ENCRYPTION_UNAVAILABLE' }; }
      slots.v = value; return { ok: true };
    },
    async deleteOverlay() { delete slots.v; return { ok: true }; },
    async feedbackTone() { return { ok: true }; },
  };
  const host = E.createSolioPickHost({ userData: root, getAuthState: () => st, motif });
  const dir = path.join(root, 'Office', ACCOUNT_A, 'pick', 'personal', 'self');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'matches.json'), JSON.stringify({ v: 1, matches: Array.from({ length: 3 }, (_, i) => copyMatch(i)) }));
  const res = await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(res.motifResult, 'PENDING');
  const rub = JSON.parse(fs.readFileSync(path.join(dir, 'rubric.json'), 'utf8'));
  assert.equal(rub.motifMeta.copy_tone?.pendingBlockHash, undefined, 'ENCRYPTION_UNAVAILABLE 거절 시 예정 해시를 즉시 지웠다');
  slots.v = BLOCK_CONCISE;
  const un = await host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  assert.equal(un.motifResult, 'SLOT_USER_MODIFIED');
  assert.equal(slots.v, BLOCK_CONCISE, '사용자 블록이 삭제되지 않는다');
});

test('wiring r5: real encrypted motif returns pre_commit:true on company-prep failure and omits pre_commit on post-commit snapshot failure', async () => {
  const mkEncRig = failHook => {
    const root = tmpDir();
    for (const d of ['u', 'h', 'a']) fs.mkdirSync(path.join(root, d));
    const st = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: ACCOUNT_A, is_adult_verified: true } };
    const keyProtector = {
      isEncryptionAvailable: () => true,
      encryptString(str) {
        failHook('encrypt');
        return Buffer.concat([Buffer.from('WRAP:'), Buffer.from(String(str), 'utf8')]);
      },
      decryptString(buf) {
        failHook('decrypt');
        const b = Buffer.from(buf);
        if (!b.subarray(0, 5).equals(Buffer.from('WRAP:'))) throw new Error('bad wrap');
        return b.subarray(5).toString('utf8');
      },
    };
    const real = createDesktopSolioMotif({
      userData: path.join(root, 'u'), homeDir: path.join(root, 'h'), appDataDir: path.join(root, 'a'),
      platform: process.platform, getAuthState: () => st, wipeGraceMs: 600000,
      keyProtector, encryptionPolicy: 'strict',
    });
    const motif = { snapshot: i => real.snapshot(i), upsertOverlay: i => real.upsertOverlay(i), deleteOverlay: i => real.deleteOverlay(i), feedbackTone: i => real.feedbackTone(i) };
    const host = E.createSolioPickHost({ userData: path.join(root, 'u'), getAuthState: () => st, motif });
    const dir = path.join(root, 'u', 'Office', ACCOUNT_A, 'pick', 'personal', 'self');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'matches.json'), JSON.stringify({ v: 1, matches: Array.from({ length: 3 }, (_, i) => copyMatch(i)) }));
    const rub = () => JSON.parse(fs.readFileSync(path.join(dir, 'rubric.json'), 'utf8'));
    const slotOf = async () => (await real.snapshot({ compartmentId: 'personal' })).domain_overlays?.creative_leisure?.draft_format?.value ?? null;
    return { real, host, rub, slotOf };
  };

  // 1) 커밋 전: 개인 칸은 준비됐지만 첫 쓰기에서 회사 칸 암호화 준비(encrypt)가 SECURE_STORAGE_UNAVAILABLE로 실패
  let failCompanyPrep = false;
  const r1 = mkEncRig(op => {
    if (failCompanyPrep && op === 'encrypt') {
      failCompanyPrep = false;
      throw new Error('prep blocked');
    }
  });
  assert.equal((await r1.real.snapshot({ compartmentId: 'personal' })).ok, true);
  failCompanyPrep = true;
  const directPre = await r1.real.upsertOverlay({ compartmentId: 'personal', guideDomain: 'creative_leisure', slotKey: 'draft_format', value: BLOCK_CONCISE });
  assert.equal(directPre.ok, false);
  assert.equal(directPre.code, 'SECURE_STORAGE_UNAVAILABLE');
  assert.equal(directPre.pre_commit, true, '회사 칸 암호화 준비 실패는 pre_commit: true로 돌려준다');
  assert.equal(await r1.slotOf(), null, '원장에 쓰이지 않았다');

  // 같은 시나리오를 Pick 호스트 경유로 확인: 예정 해시가 지워지고 사용자 직접 문구가 보존된다
  const r2 = mkEncRig(op => {
    if (failCompanyPrep && op === 'encrypt') {
      failCompanyPrep = false;
      throw new Error('prep blocked');
    }
  });
  assert.equal((await r2.real.snapshot({ compartmentId: 'personal' })).ok, true);
  failCompanyPrep = true;
  const appliedPre = await r2.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(appliedPre.motifResult, 'PENDING');
  assert.equal(r2.rub().motifMeta.copy_tone?.pendingBlockHash, undefined, 'pre_commit: true 응답은 예정 해시를 지운다');
  assert.equal(await r2.slotOf(), null);
  assert.equal((await r2.real.upsertOverlay({ compartmentId: 'personal', guideDomain: 'creative_leisure', slotKey: 'draft_format', value: BLOCK_CONCISE })).ok, true);
  const unlinkedPre = await r2.host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  assert.equal(unlinkedPre.motifResult, 'SLOT_USER_MODIFIED');
  assert.equal(await r2.slotOf(), BLOCK_CONCISE, '사용자가 직접 적은 문구가 삭제되지 않는다');

  // 2) 커밋 후: 원장 저장이 끝난 뒤 buildSnapshotFor에서 키 파일(dek.enc) 읽기가 ENOENT로 실패(DECRYPT_FAILED) → pre_commit 없음 → 예정 해시 유지
  const r3 = mkEncRig(() => {});
  assert.equal((await r3.real.setHonorific({ compartmentId: 'personal', honorific: 'polite' })).ok, true);
  const origRenameSync = fs.renameSync;
  const origReadFile = fsp.readFile;
  let hideDekAfterCommit = false;
  try {
    fs.renameSync = (from, to) => {
      const out = origRenameSync(from, to);
      if (String(to).endsWith('ledger.jsonl')) hideDekAfterCommit = true;
      return out;
    };
    fsp.readFile = async (p, ...rest) => {
      if (hideDekAfterCommit && String(p).endsWith('dek.enc')) {
        throw Object.assign(new Error('missing dek'), { code: 'ENOENT' });
      }
      return origReadFile(p, ...rest);
    };
    const appliedPost = await r3.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
    assert.equal(appliedPost.motifResult, 'PENDING', '커밋 뒤 스냅샷 DECRYPT_FAILED는 PENDING으로 남는다');
  } finally {
    hideDekAfterCommit = false;
    fs.renameSync = origRenameSync;
    fsp.readFile = origReadFile;
  }
  assert.equal(await r3.slotOf(), BLOCK_CONCISE, '원장에는 Pick 블록이 이미 커밋되어 있다');
  assert.equal(
    r3.rub().motifMeta.copy_tone?.pendingBlockHash,
    crypto.createHash('sha256').update(BLOCK_CONCISE, 'utf8').digest('hex'),
    '커밋 후 실패(pre_commit 없음)는 예정 해시를 유지한다',
  );
  const syncedPost = await r3.host.snapshot(SELF);
  assert.deepEqual(syncedPost.rules.map(x => [x.motifLinked, x.motifSynced]), [[true, true]]);
  const unlinkedPost = await r3.host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  assert.equal(unlinkedPost.motifResult, 'OK');
  assert.equal(await r3.slotOf(), null);
});
