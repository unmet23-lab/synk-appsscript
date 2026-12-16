'use strict';
// Handler bodies carried from the reviewed 0.5.0 Electron controller. Only the
// native adapter and awaited startup setter differ; the backup engine is shared.
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os');
const engineRoot = process.env.SWB_ENGINE_ROOT || path.resolve(__dirname, '../engine');
const { Profiles, appFolders } = require(path.join(engineRoot, 'src/profiles.cjs'));
const { parseKit } = require(path.join(engineRoot, 'src/engine.cjs'));
const { RecoveryService } = require(path.join(engineRoot, 'src/recovery-service.cjs'));
const { clientConfig } = require(path.join(engineRoot, 'src/recovery-auth.cjs'));
const { protection } = require(path.join(engineRoot, 'src/protection.cjs'));
const fileSelection = require(path.join(engineRoot, 'src/restore-select.cjs'));
const { RecommendedBackup } = require(path.join(engineRoot, 'src/recommended.cjs'));
const { FirstRange, sourceDiff } = require(path.join(engineRoot, 'src/first-range.cjs'));
const { Account, APP_VERSION } = require(path.join(engineRoot, 'src/account.cjs'));
const { MoveService } = require(path.join(engineRoot, 'src/move-service.cjs'));
const solio = require(path.join(engineRoot, 'src/solio.cjs'));
const recoveryCode = require(path.join(engineRoot, 'src/recovery-code.cjs'));
const secretVault = require(path.join(engineRoot, 'src/secret-vault.cjs'));
const continuity = require(path.join(engineRoot, 'src/continuity.cjs'));
const crypto = require('node:crypto');
const contract = require('../contract/methods.json');

// 마스터 복구 코드 · USB 키트 · 비밀 열쇠 금고 · 토큰 제외 이어 하기(RECOVERY_VAULT_AND_CONTINUITY_DESIGN.md, Wave 3A).
const coded = (code, message) => Object.assign(new Error(message), { code });
const badInput = () => coded('BAD_INPUT', '요청을 확인하지 못했습니다.');
const DRAFT_TTL = 10 * 60 * 1000, KIT_TTL = 10 * 60 * 1000;
// The words the screen gets for a vault file's kind (Fable P2-5): never the engine's own names.
const UI_VAULT_KIND = { ssh_private_key: 'ssh-private-key', ssh_public_key: 'ssh-public-key', ssh_config: 'ssh-config', ssh_known_hosts: 'ssh-known-hosts', env_file: 'env-file', api_key_file: 'secret-key-file' };
const toUiVaultKind = kind => (Object.hasOwn(UI_VAULT_KIND, kind) ? UI_VAULT_KIND[kind] : null);
/**
 * Whether the USB kit noted on this PC still opens today's backup (2.3): `none` (no kit), `vault_key_mismatch` (the
 * vault is sealed with another code than the kit's — reseal the vault, not a new kit), `envelope_stale` (the envelope
 * or the repository changed since), `unverified` (the envelope's generation is not known here), `fresh`.
 */
function computeRecoveryKitStatus(config, accountState, { awaitingVaultReseal = false } = {}) {
  const kit = config?.usbRecoveryKit || null;
  const generation = Number.isSafeInteger(accountState?.envelope?.generation) ? accountState.envelope.generation : null;
  const vaultKeyId = config?.lastSecretVault?.keyId || null;
  // GA5: the envelope first — a kit whose envelope cannot open today's backup is stale whatever the vault's key says; the
  // vault key's mismatch is told beside it (`vaultKeyMismatch`) so the screen can say both.
  const vaultKeyMismatch = Boolean(kit && vaultKeyId && kit.keyId !== vaultKeyId);
  let status;
  if (!kit) status = 'none';
  else if (kit.repositoryId !== config?.repositoryId || accountState?.envelopeInvalid === true || accountState?.readKey === 'missing'
    || (Array.isArray(accountState?.needs) && accountState.needs.includes('read-key')) || (generation !== null && kit.envelopeGeneration !== generation)) status = 'envelope_stale';
  else if (generation === null) status = 'unverified';
  else if (vaultKeyMismatch) status = 'vault_key_mismatch';
  else status = 'fresh';
  return { status, kit, currentGeneration: generation, vaultKeyId, vaultKeyMismatch, awaitingVaultReseal: Boolean(awaitingVaultReseal) };
}
const sameFile = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

// 「새 PC로 옮겨 오기」의 입력 (4.6): what each folder's place may be, as the screen sends it.
const moveRefused = () => Object.assign(new Error('옮겨 올 내용을 확인하지 못했습니다.'), { code: 'BAD_INPUT' });
const MODES = ['original', 'newFolder', 'oneDriveGaps', 'skip'];
function moveChoices(v) {
  if (v.choices === undefined) return {};
  if (!v.choices || typeof v.choices !== 'object' || Array.isArray(v.choices) || Object.keys(v.choices).length > 30) throw moveRefused();
  return Object.fromEntries(Object.entries(v.choices).map(([folder, c]) => {
    if (folder.length > 1024 || !c || typeof c !== 'object' || !MODES.includes(c.mode) || (c.sameDrive !== undefined && typeof c.sameDrive !== 'boolean')) throw moveRefused();
    return [folder, { mode: c.mode, ...(c.sameDrive ? { sameDrive: true } : {}) }];
  }));
}
// 「옛 PC 백업에서 꺼내기」 (검토 M2): a PC that already writes takes old files out only into new folders — never into the
// places it backs up — whatever the screen chose, for every folder of the old backup (a folder left out stays left out).
function writerChoices(choices) {
  const kept = Object.fromEntries(Object.entries(choices).map(([folder, c]) => [folder, c.mode === 'skip' ? c : { mode: 'newFolder' }]));
  return new Proxy(kept, { get: (t, k) => (typeof k === 'string' && /^[A-Za-z]:[\\/]/.test(k) ? (Object.hasOwn(t, k) ? t[k] : { mode: 'newFolder' }) : t[k]) });
}
// `runner`: a stand-in restic for the in-process worker tests — taken only in test mode, never by the dispatcher.
async function createApplication({ host, root, workRoot = null, resticPath, clientPath, publish, testMode = false, runner = null }) {
  // ending: the windowless host's end has begun (host.rs, `$ending`, SOLIO_ONE_CLIENT.md 2.1 「끝」). The window's own timers stop and
  // nothing new is taken up; what is going finishes.
  const firstBackupEnd = new AbortController();
  let closing = false, ending = false, dialogBusy = false, launchAtLogin = false;
  // The recovery code being shown (never written anywhere; gone after 10 minutes, once used, or as the window ends), the
  // USB kit picked and waiting for its code, the vault's candidate files (by id, so the screen never sends a path), and the
  // continuity scan running beside the window.
  let codeDraft = null, kitStash = null, vaultCandidateSeq = 0, vaultScanBusy = false, continuityAbort = null;
  // GA8 · CA4: the draft and the kit are dropped from memory the moment they expire, not only when next asked for.
  let draftTimer = null, kitTimer = null;
  function setDraft(next) {
    clearTimeout(draftTimer); draftTimer = null;
    codeDraft = next;
    if (next) { const mine = next; draftTimer = setTimeout(() => { if (codeDraft === mine) codeDraft = null; draftTimer = null; }, Math.max(0, next.expiresAt - Date.now())); draftTimer.unref?.(); }
  }
  function setKitStash(next) {
    clearTimeout(kitTimer); kitTimer = null;
    kitStash = next;
    if (next) { const mine = next; kitTimer = setTimeout(() => { if (kitStash === mine) kitStash = null; kitTimer = null; }, Math.max(0, next.expiresAt - Date.now())); kitTimer.unref?.(); }
  }
  // GA3 · Q3: a kit written to the USB whose note on this PC failed — kept (10 minutes) so the note alone can be tried again.
  let pendingKitRecord = null, pendingKitTimer = null, codeEpoch = 0;
  function setPendingKit(next) {
    clearTimeout(pendingKitTimer); pendingKitTimer = null;
    pendingKitRecord = next;
    if (next) { const mine = next; pendingKitTimer = setTimeout(() => { if (pendingKitRecord === mine) pendingKitRecord = null; pendingKitTimer = null; }, Math.max(0, next.expiresAt - Date.now())); pendingKitTimer.unref?.(); }
  }
  // GA1: the draft's timer held still while the kit is written and noted, so it cannot drop the draft mid-way.
  function pauseDraftTimer() { clearTimeout(draftTimer); draftTimer = null; }
  function clearCodeMemory() { codeEpoch++; setDraft(null); setKitStash(null); setPendingKit(null); }
  const vaultCandidates = new Map();
  let continuityJob = { status: 'idle', stage: null, startedAt: null, at: null, error: null, result: null };
  // 솔리오(STAGE1_DESIGN.md 4.13): 상태 파일, 솔리오가 남긴 「보호 시작」 이어 하기(`setup`), 쉬는 회선(4.14).
  const solioFiles = new solio.SolioFiles({ root });
  let solioSetup = null, solioBusy = false, solioAgain = false, restNetworks = await solio.readRestNetworks(root), aiTools = await solio.readAiTools(root);
  // 공간 비우기 2판(SPACE_DESIGN.md 12.5): 시험 표식이 있는 PC에서만 열린다. 창을 열 때, 화면이 물을 때, 바꾼 뒤에 다시 읽는다.
  let spaceFree = await solio.spaceFreeInfo(root).catch(() => ({ open: false }));
  const window = null, handlers = new Map();
  const secretStore = {
    encrypt: async value => Buffer.from(await host('secret.encrypt', [value]), 'base64'),
    decrypt: async bytes => host('secret.decrypt', [bytes.toString('base64')])
  };
  // Every version's own folders stay off-limits even when this run has a root of its own (test mode — 카본 끝판 B1).
  const profiles = new Profiles({root, workRoot, resticPath, secretStore, oddWalkHost: host, hostEndSignal: firstBackupEnd.signal, protectedPaths: appFolders(root), ...(testMode && typeof runner === 'function' ? { runner } : {})}); await profiles.open();
  let client = null;
  if (clientPath) client = clientConfig(JSON.parse(await fs.readFile(clientPath, 'utf8')));
  const shell = {
    openExternal: url => host('openExternal', [url]),
    openPath: async target => {
      // Only folders the engine wrote down itself: a finished restore's, and the one a stopped or failed restore left (화면 세션 E29).
      const completed = Object.values(profiles.engines).flatMap(e => [e.config?.lastRestore?.path, e.config?.lastSelectedRestore?.path, e.config?.lastRestoreError?.path, e.config?.lastSelectedRestoreError?.path]).filter(Boolean);
      if (!completed.includes(target)) throw new Error('완료된 복구 폴더가 없습니다.');
      await require(path.join(engineRoot, 'src/paths.cjs')).directory(target);
      await host('openPath', [target]); return '';
    }
  };
  const dialog = {
    showOpenDialog: (_window, options) => host('dialog.open', [options]),
    showSaveDialog: (_window, options) => host('dialog.save', [options]),
    showMessageBox: (_window, options) => host('dialog.message', [options])
  };
  const googleOnly = url => { const u = new URL(url); if (u.origin !== 'https://accounts.google.com' || u.pathname !== '/o/oauth2/v2/auth') throw new Error('허용되지 않은 로그인 주소입니다.'); return shell.openExternal(url); };
  const recovery = new RecoveryService({root, secretStore, engine: profiles.engines.b2, client, openExternal: googleOnly});
  await recovery.open();
  // 「Google로 시작」 · 「보호 시작」 (STAGE1_DESIGN.md 2.1 · 4.5): the provisioning server, envelope v3, the cloud profile.
  const account = new Account({root, secretStore, client, openExternal: googleOnly, engine: profiles.engines.b2, appVersion: APP_VERSION});
  await account.open();
  // 「새 PC로 옮겨 오기」 (STAGE1_DESIGN.md 4.6 · 4.6b) on the cloud profile's repository: the Rust host gives files.* ·
  // folders.* · reinstall.*, the account's device pins the old device's backup while it is copied (move/pin).
  // 화면 세션 E19: 「프로그램과 설정」 reads the repository only when no kit is kept on this PC (a move from before it was
  // kept), and then as any read does: not while an engine job runs, under the engine lock.
  const move = new MoveService({ engine: profiles.engines.b2, host, stateDir: root, localDir: workRoot || root,
    server: { pinMove: id => account.provision.pinMove(id), unpinMove: () => account.provision.unpinMove() },
    repo: async fn => {
      if (jobsRunning()) throw Object.assign(new Error('진행 중인 작업이 끝난 뒤 다시 눌러 주세요.'), { code: 'JOB_BUSY' });
      if (!(await engineLock())) throw Object.assign(new Error('예약 백업이 도는 중입니다. 끝나면 다시 눌러 주세요.'), { code: 'RUN_ACTIVE' });
      try { return await fn(); } finally { engineUnlock(); }
    } });
  // The reinstall runs beside the window's other work: it never reads the repository, so it holds no engine job and a
  // scheduled backup is not kept waiting for it (up to hours).
  let reinstallJob = null;
  let moveProgress = null;
  launchAtLogin = await host('startup.read', []);
  const recommended = new RecommendedBackup({root:path.join(root,'recommended'),workRoot:workRoot?path.join(workRoot,'recommended'):null,resticPath,secretStore,
    plannerPath:path.join(path.dirname(resticPath),'WorkBackupPlanner.exe'),inventoryPath:path.join(path.dirname(resticPath),'WorkBackupInventory.exe'),
    protectedPaths:[root,...(workRoot?[workRoot]:[]),...appFolders(root),...Object.values(profiles.engines).flatMap(e=>e.config&&!e.isCloud()?[e.config.repository]:[])],
    registerStartup:()=>setStartup(true),cloudContext:()=>{
      const source=profiles.engines.b2,account=recovery.getState();
      return {ready:source.config?.mode==='backup'&&!source.config.readOnly&&!!source.cloudCredentials&&account.connected&&account.readKeyReady,
        connection:source.config?.provider?{...source.config.provider,credentials:source.cloudCredentials}:null,
        syncFor:engine=>recovery.operation(async()=>{
          const service=new RecoveryService({root:path.join(root,'recommended'),secretStore,engine,auth:recovery.auth,vault:recovery.vault});
          await service.open();try{await service.save({...service.record,subject:recovery.auth.tokens.sub,readKey:recovery.record.readKey});await service.sync();}finally{await service.stop();}
        })};
    }});
  await recommended.open();recommended.onChange=()=>push();
  // 첫 보호 범위(STAGE1_DESIGN.md 4.17): 보호를 시작하기 전이면 창이 열릴 때 진단을 뒤에서 돌려 지킬 폴더를 미리 채운다.
  // 범위의 경로는 이 창에만 가고, 솔리오 상태 파일(solioStatus)은 엔진 설정만 읽으므로 그쪽으로 새지 않는다.
  const range = new FirstRange({ root, work: workRoot, inventoryPath: path.join(path.dirname(resticPath), 'WorkBackupInventory.exe'), plannerPath: path.join(path.dirname(resticPath), 'WorkBackupPlanner.exe'),
    forbidden: () => [...profiles.engines.b2.forbidden(), ...Object.values(profiles.engines).flatMap(e => e.config && !e.isCloud() ? [e.config.repository] : []), path.join(root, 'recommended'), ...(workRoot ? [path.join(workRoot, 'recommended')] : [])] });
  await range.open(); range.onChange = () => push();
  const protectedHere = () => { const c = profiles.engines.b2.config; return c?.mode === 'backup' && !!c.repositoryId; };
  // 이미 보호 중인 쓰는 기기면 지금 지키는 폴더를 범위에 넣음으로 심는다 — 「폴더 자동 추천」이 그 폴더를 말없이 빼서 30일 뒤 지워지게 하지 않게
  // (Fable 설계 검토 P1 #2). 같은 목록이면 범위는 아무것도 하지 않는다. 쓰는 기기가 아니면 심지 않고 견주지도 않는다
  const seedRange = () => { const c = profiles.engines.b2.config; range.syncCurrent(c?.mode === 'backup' && !c.readOnly && c.repositoryId ? (c.sources || []) : null); };
  // 창이 열릴 때의 저절로 찾기는 이 함수 끝(돌려주기 바로 앞)에서 띄운다 — 아래 「첫 보호 범위 찾기」.
  function state() {
    seedRange();
    const value = {...profiles.getState(), version:APP_VERSION, recovery:recovery.getState(), account:account.state(), device:account.deviceName, launchAtLogin,recommended:recommended.state(), range:range.state(),
      solio:{ setup: solioSetup && Date.now() - Date.parse(solioSetup.at) < 1800000 ? { ...solioSetup } : null, restNetworks: [...restNetworks], aiTools, spaceFree },
      move:{ reinstall: reinstallJob ? { ...reinstallJob } : null, progress: moveProgress && cloud().job?.kind === 'move' ? { bytes: moveProgress.bytes, total: moveProgress.total, folder: moveProgress.folder, bytesPerSecond: moveProgress.bytesPerSecond } : null },
      // Nothing secret: the kit's note, the envelope's generation and the vault's key number; the scan's counts only.
      recoveryKitStatus: computeRecoveryKitStatus(profiles.engines.b2.config, account.state(), { awaitingVaultReseal: Boolean(codeDraft && codeDraft.expiresAt > Date.now() && codeDraft.awaitingVaultReseal) }),
      continuity: continuitySummary()};
    withRun(value);
    return {...value, protection:protection(value,{startupRegistered:launchAtLogin})};
  }
  function continuitySummary() {
    const r = continuityJob.result;
    return { status: continuityJob.status, stage: continuityJob.stage, at: continuityJob.at, error: continuityJob.error, counts: r ? { ...r.counts } : null };
  }
  // 화면에 새 상태를 알리고 솔리오 상태 파일을 맞춘다. 돌려주는 약속은 상태 파일 쓰기가 끝날 때 풀린다(작업 메서드가 잠금을 쥔 채 기다린다).
  function push() { publish(state()); return solioStatus(); }
  // 상태 파일은 이 창이 엔진 잠금을 쥔 동안에만 쓴다. 예약 회차는 도는 내내 잠금을 쥐고 쓰므로 둘이 엇갈려 덮지 않는다(검수 GB1).
  // 상태 파일을 쓰려고 잠금을 따로 쥐지는 않는다(그 순간 시작한 예약 회차가 「바쁨」으로 끝나지 않게). 이 창이 잠금을 쥔 때 —
  // 작업 메서드, 창의 작업, 요청 처리, 1분마다의 확인 — 에 쓴다. 쓸 차례가 오면 그 자리에서(첫 기다림 전에) 잠금을 붙들어,
  // 그사이 작업이 끝나도 쓰기가 끝날 때까지 놓지 않는다(다시 검수 GA1). 잠금을 쥐지 않은 때 바뀐 것은 다음에 쥘 때 쓴다.
  // 같은 내용이면 쓰지 않는다. 쓰지 못해도 창은 그대로다.
  let solioRun = Promise.resolve(), solioPin = false;
  function solioStatus() {
    if (lockHeld && !solioPin) { lockUsers++; solioPin = true; }
    if (solioBusy) { solioAgain = true; return solioRun; }
    solioBusy = true;
    const make = async () => solio.statusOf({ state: profiles.engines.b2.getState(), version: APP_VERSION, startupRegistered: launchAtLogin,
      ledger: await solio.readJson(path.join(root, 'notify.json')), update: await solio.readJson(path.join(root, 'update.json')), spaceFree: await solio.spaceFreeOf(root) });
    solioRun = (async () => {
      try {
        do {
          solioAgain = false;
          const pinned = solioPin; solioPin = false;
          // 잠금을 붙들었으면 예약 회차는 돌 수 없다(5초마다 읽는 진행 값이 아직 남아 있어도 쓴다 — 카본 끝판 CB9).
        try { if (pinned) await solioFiles.writeStatus(await make()); }
          catch { /* 다음 차례에 다시 쓴다 */ }
          finally { if (pinned) engineUnlock(); }
        } while (solioAgain && !closing);
      } finally {
        // 마지막 확인과 같은 틈에 끝낸다: 그 뒤에 온 차례는 새로 돌고, 붙든 잠금이 남지 않는다(닫는 중이면 놓는다).
        if (solioPin) { solioPin = false; engineUnlock(); }
        solioBusy = false;
      }
    })();
    return solioRun;
  }
  // A scheduled run's progress (progress.json, read by the host) shows as that profile's
  // job — 「예약 백업 · 단계 N%」 — while this window runs nothing there itself.
  let runProgress = null;
  function withRun(value) {
    const runs = runProgress?.profiles; if (!runs) return;
    for (const [name, job] of Object.entries(runs)) {
      if (!job || !value.profiles?.[name] || value.profiles[name].job) continue;
      const shown = { kind: job.kind || 'backup', stage: `예약 백업 · ${job.stage || '진행 중'}`, percent: job.percent ?? null, scheduled: true };
      value.profiles[name] = { ...value.profiles[name], job: shown };
      if (name === value.profile && !value.job) value.job = shown;
    }
  }
  // The engine lock (STAGE1_DESIGN.md 4.1): a scheduled run holds it for a whole run; this
  // window takes it only while one of its operations runs, reads the settings again first,
  // and lets it go when its last job ends. The window no longer schedules backups itself.
  // Lock and unlock reach the host in the order they were asked (host calls otherwise run on
  // separate threads), and a request counts as a user before its answer arrives, so a job
  // ending meanwhile cannot let the lock go under it (review GA1).
  let lockUsers = 0, lockHeld = false, lockChain = Promise.resolve();
  const jobsRunning = () => Object.values(profiles.engines).some(e => e.job);
  function lockCall(method) { const call = lockChain.then(() => host(method, [])); lockChain = call.catch(() => {}); return call; }
  // Settings reloads run one after another (reviews D2 · D3): an operation waits for a reload
  // already under way and then reads again, instead of acting on a half-opened engine.
  let reloadChain = Promise.resolve();
  function reloadSettings() { const run = reloadChain.then(() => profiles.reload()); reloadChain = run.catch(() => {}); return run; }
  async function engineLock() {
    lockUsers++;
    if ((await lockCall('engine.lock').catch(() => false)) !== true) { engineUnlock(); return false; }
    lockHeld = true;
    try { await reloadSettings(); } catch (e) { engineUnlock(); throw e; }
    return true;
  }
  function engineUnlock() { lockUsers = Math.max(0, lockUsers - 1); maybeUnlock(); }
  function maybeUnlock() { if (lockUsers === 0 && !jobsRunning()) { lockHeld = false; void lockCall('engine.unlock').catch(() => {}); } }
  for (const engine of Object.values(profiles.engines)) engine.on('idle', maybeUnlock);
  async function setStartup(enabled) { launchAtLogin = await host('startup.set', [enabled]); return launchAtLogin; }
  function launchJob(engine, action) {
    if (closing || engine.stopping || engine.job) throw new Error('진행 중인 작업이 끝난 뒤 다시 눌러 주세요.');
    void action().catch(() => push()); return state();
  }
  // `codes`: the error's code (and the details some carry, such as the device list of LIMIT_DEVICES) reach the screen.
  const CODE = /^[A-Z][A-Z_]{1,31}$/;
  // `job`: the handler works beside an engine job (화면 세션 E19 — 「프로그램과 설정」 while the first backup runs).
  function handle(name, action, {read=false,switching=false,safeErrors=false,codes=false,job=false,lock=!read&&!switching}={}) {
    handlers.set(name, async (...args) => {
      if (!read && (closing || dialogBusy || recovery.busy)) return {ok:false,error:'진행 중인 작업이 끝난 뒤 다시 눌러 주세요.'};
      // The slot is taken before the first wait, so a second click cannot slip in while the
      // first one waits for the engine lock (review D1).
      let claimed = false, held = false;
      if (!read) { dialogBusy = true; claimed = true; }
      try {
        if (lock) {
          try { held = await engineLock(); } catch (e) { return {ok:false,error:profiles.current.clean(e.message)}; }
          if (!held) return {ok:false,error:'예약 백업이 도는 중입니다. 끝나면 다시 눌러 주세요.',code:'RUN_ACTIVE'};
        }
        const context = {engine:profiles.current, selection:profiles.selection};
        if (!read && !switching && !job && context.engine.job) return {ok:false,error:'진행 중인 작업이 끝난 뒤 다시 눌러 주세요.'};
        if ((context.engine.config?.readOnly || context.engine.config?.mode === 'restore') && !contract[name].allowedReadOnly) return {ok:false,error:'복구 전용 연결입니다.',code:'READ_ONLY'};
        // 답하기 전에 솔리오 상태 파일 쓰기까지 마친다. 그 쓰기가 붙든 잠금이 답한 뒤에 남지 않게 한다(메서드 안에서 잠금을 쥐는 것도).
        try { profiles.boundaries(); const result=await action(context,...args); await push(); return {ok:true,value:result}; }
        catch(e) { if(safeErrors) {const clean=fileSelection.safeError(e);return {ok:false,error:clean.message,code:clean.code};}return {ok:false,error:context.engine.clean(e.message),...(e.code==='RUN_ACTIVE'||(codes&&CODE.test(e.code||''))?{code:e.code}:{}),...(codes&&e.details?{details:e.details}:{})}; }
      } finally { if (claimed) dialogBusy=false; if (held) engineUnlock(); }
    });
  }
  async function folder(title,multi=false) {
    const result=await dialog.showOpenDialog(null,{title,properties:['openDirectory','createDirectory',...(multi?['multiSelections']:[])]});
    return result.canceled?null:result.filePaths;
  }
    handle('getState', () => state(), { read: true });
    handle('previewRecommended',()=>{void recommended.discover().catch(()=>push());return state();},{switching:true});
    handle('backupRecommended',()=>{void recommended.backup().catch(()=>push());return state();},{switching:true});
    handle('startRecommended',async(_context,input)=>{
      if(recommended.busy)throw Error('추천 자료 작업이 끝난 뒤 다시 눌러 주세요.');
      let parent,keyFile;
      if(input?.destination==='local'&&!recommended.engine?.config){
        const picked=await folder('추천 백업을 보관할 별도 드라이브');if(!picked)return state();parent=picked[0];profiles.assertOutput(parent);
      }
      if(input?.destination==='local'&&!recommended.engine?.hasRecovery()){
        const picked=await dialog.showSaveDialog(null,{title:'추천 백업 복구 키 보관',defaultPath:'추천업무백업-복구키.json',filters:[{name:'복구 키',extensions:['json']}],properties:['showOverwriteConfirmation']});if(picked.canceled)return state();keyFile=picked.filePath;profiles.assertOutput(path.dirname(keyFile));
      }
      void recommended.start(input,{parent,keyFile}).catch(()=>push());return state();
    },{switching:true});
    handle('restoreRecommended',async()=>{
      if(recommended.busy)throw Error('추천 자료 작업이 끝난 뒤 다시 눌러 주세요.');
      const answer=await dialog.showMessageBox(null,{type:'question',message:'추천 백업 전체를 새 폴더에 복구할까요?',detail:'저장된 모든 자료를 내려받아 확인합니다. 원본은 유지하며 저장 용량·다운로드 사용량이 필요합니다. 같은 PC에서의 파일 복구이며 새 Windows에서 프로그램 실행까지 확인하지는 않습니다.',buttons:['취소','전체 복구 확인'],defaultId:0,cancelId:0});if(answer.response!==1)return state();
      const picked=await folder('복구한 추천 자료를 담을 별도 드라이브');if(!picked)return state();profiles.assertOutput(picked[0]);void recommended.restore(picked[0]).catch(()=>push());return state();
    },{switching:true});
    handle('selectProfile', (_context, name) => { profiles.select(name); return state(); }, { switching: true });
    // A restore-only connection to the account's backup chooses the folders it backs up once it takes the seat (화면
    // 세션 부탁 12): the dialog first, then the engine lock for the settings it writes.
    handle('chooseSources', async ({ engine, selection }) => {
      if (engine.isCloud() && engine.config?.mode === 'restore') {
        const picked = await folder('이 PC에서 백업할 작업 폴더 선택', true);
        // 화면 세션 E14: the dialog closed without a folder is not 「the same folders again」.
        if (!picked) throw Object.assign(new Error('폴더를 고르지 않았습니다.'), { code: 'CANCELED' });
        {
          if (!await engineLock()) throw Object.assign(new Error('예약 백업이 도는 중입니다. 끝나면 다시 눌러 주세요.'), { code: 'RUN_ACTIVE' });
          try { await profiles.engines.b2.chooseNextSources(picked); } finally { engineUnlock(); }
        }
        return [...(profiles.engines.b2.config?.nextSources || [])];
      }
      if (engine.config?.repositoryId || (engine.isCloud() && engine.config)) throw new Error('설정한 작업 폴더는 이 시험판에서 변경할 수 없습니다.'); const picked = await folder('백업할 작업 폴더 선택', true); if (picked) { await engine.resetUnfinishedSetup(); selection.sources = picked; } return [...selection.sources];
    }, { lock: false, codes: true });
    // Folders after setup (STAGE1_DESIGN.md 4.2 「폴더 더하기 · 빼기」): the dialog first, and only then the engine lock
    // for the change — a scheduled run is not held up while a dialog is open. Taking one out says its backups go in 30 days.
    async function changeSources(next) {
      if (!await engineLock()) throw Object.assign(new Error('예약 백업이 도는 중입니다. 끝나면 다시 눌러 주세요.'), { code: 'RUN_ACTIVE' });
      try { const engine = profiles.current; await engine.changeSources(next(engine.config?.sources || [])); }
      finally { engineUnlock(); }
    }
    const backupReady = engine => { if (engine.config?.mode !== 'backup' || engine.config.readOnly || !engine.config.repositoryId) throw new Error('백업을 설정한 뒤 폴더를 바꿀 수 있습니다.'); };
    handle('addSources', async ({ engine }) => {
      backupReady(engine);
      const picked = await folder('백업에 더할 작업 폴더 선택', true); if (!picked) return state();
      await changeSources(sources => [...sources, ...picked]); return state();
    }, { lock: false });
    handle('removeSource', async ({ engine }, folderPath) => {
      backupReady(engine);
      if (typeof folderPath !== 'string' || !engine.config.sources.includes(folderPath)) throw new Error('뺄 폴더를 목록에서 골라 주세요.');
      if (engine.config.sources.length < 2) throw Object.assign(new Error('백업할 폴더를 하나 이상 남겨 주세요.'), { code: 'LAST_FOLDER' });
      const answer = await dialog.showMessageBox(null, { type: 'question', message: '이 폴더를 백업에서 뺄까요?', detail: `${folderPath}\n\n이 폴더의 백업은 30일 뒤 지워집니다. 그때까지는 되살릴 수 있습니다. 폴더 안의 파일은 그대로 둡니다.`, buttons: ['취소', '빼기'], defaultId: 0, cancelId: 0 });
      if (answer.response !== 1) return state();
      await changeSources(sources => sources.filter(s => s !== folderPath)); return state();
    }, { lock: false, codes: true });
    handle('chooseTarget', async ({ engine, selection }) => { if (engine.isCloud() || engine.config?.repositoryId) throw new Error('설정한 저장소는 이 시험판에서 변경할 수 없습니다.'); const picked = await folder('백업을 보관할 폴더 선택'); if (picked) { profiles.assertLocalTarget(picked[0]); await engine.resetUnfinishedSetup(); selection.target = picked[0]; } return selection.target; }, { lock: false });
    handle('reuseLocalSources', ({ engine, selection }) => { if (!engine.isCloud() || engine.config) throw new Error('새 클라우드 연결에서만 폴더를 가져올 수 있습니다.'); selection.sources = [...(profiles.engines.local.config?.sources || [])]; return state(); }, { lock: false });
    handle('setup', async ({ engine, selection }) => { profiles.assertLocalTarget(selection.target); await engine.setup({ sources: selection.sources, parent: selection.target }); return state(); });
    handle('setupCloud', async ({ engine, selection }, input) => { if (!input || typeof input !== 'object') throw new Error('B2 연결 정보를 입력해 주세요.'); const { endpoint, bucket, keyId, applicationKey } = input; await engine.setupCloud({ sources: selection.sources, endpoint, bucket, credentials: { keyId, applicationKey } }); if (recovery.getState().connected && recovery.getState().readKeyReady) await recovery.sync().catch(() => {}); return state(); });
    handle('connectRecovery', async () => { await recovery.connect(); return state(); });
    handle('disconnectRecovery', async () => { await recovery.disconnect(); profiles.engines.b2.discardCatalog(); return state(); });
    handle('syncRecovery', async () => { await recovery.sync(); return state(); });
    handle('findRecoveryBackups', async () => { await recovery.discover(); return state(); });
    handle('importAccountRecovery', async (_context, id) => { if (typeof id !== 'string') throw new Error('복구할 백업을 선택해 주세요.'); await recovery.import(id); profiles.select('b2'); return state(); });
    handle('updateCloudCredentials', async ({ engine }, credentials) => { await engine.updateCloudCredentials(credentials); return state(); });
    handle('saveRecoveryKit', async ({ engine }) => {
      const result = await dialog.showSaveDialog(window, { title: '복구 키를 별도 장소에 저장', defaultPath: '업무백업-복구키.json', filters: [{ name: '복구 키', extensions: ['json'] }], properties: ['createDirectory', 'showOverwriteConfirmation'] });
      if (result.canceled) throw new Error('복구 키 저장을 취소했습니다. 저장 후 백업을 시작할 수 있습니다.');
      profiles.assertOutput(path.dirname(result.filePath));
      await engine.saveRecoveryKit(result.filePath); return state();
    });
    handle('startAutomatic', async ({ engine }) => { await engine.setAutomatic(true); profiles.tick(); return state(); });
    handle('setAutomatic', async ({ engine }, enabled) => { await engine.setAutomatic(enabled); if (enabled) profiles.tick(); return state(); });
    handle('setAiWorkBackup', async ({ engine }, request) => {
      await engine.setAiWorkBackup(request);
      return state();
    }, { codes: true });
    handle('backupNow', ({ engine }) => launchJob(engine, () => engine.backupNow()));
    handle('protectNow', ({ engine }) => { engine.assertBackupReady(); return launchJob(engine, () => engine.protectNow({ registerStartup: async () => setStartup(true) })); });
    handle('pauseAutomatic', async ({ engine }, minutes) => { await engine.pauseAutomatic(minutes); return state(); });
    handle('resumeAutomatic', async ({ engine }) => { await engine.resumeAutomatic(); profiles.tick(); return state(); });
    handle('probeRestore', ({ engine }) => { engine.assertBackupReady(); return launchJob(engine, () => engine.probeRestore()); });
    handle('checkRepository', async ({ engine }) => { if (engine.isCloud()) { const answer = await dialog.showMessageBox(window, { type: 'question', message: '클라우드에서 백업 전체를 내려받아 점검합니다.', detail: '오래 걸리고 회선을 많이 씁니다.', buttons: ['취소', '전체 점검'], defaultId: 0, cancelId: 0 }); if (answer.response !== 1) throw new Error('전체 점검을 취소했습니다.'); } return launchJob(engine, () => engine.checkRepository()); });
    // Where restored files go (화면 세션 부탁 2): `{ place: 'default' }` is 「다운로드 › 되살린 파일 (<날짜>)」 without a
    // dialog, anything else asks for a folder as before. A place that overlaps the backed-up folders is OUTPUT_UNSAFE.
    async function restorePlace(input, title) {
      if (input?.place !== undefined && !['default', 'pick'].includes(input.place)) throw Object.assign(new Error('되살릴 자리를 확인하지 못했습니다.'), { code: 'BAD_INPUT' });
      if (input?.place === 'default') {
        const known = await host('folders.downloads', []).catch(() => null);
        return { parent: typeof known === 'string' && path.isAbsolute(known) ? known : path.join(os.homedir(), 'Downloads'), named: true };
      }
      const picked = await folder(title);
      return picked ? { parent: picked[0], named: false } : null;
    }
    function resumeInput(input, field) {
      if (!input || typeof input !== 'object' || Array.isArray(input) || typeof input[field] !== 'string' || !input[field] || input[field].length > 128) throw badInput();
      return input;
    }
    handle('listRestorePoints', ({ engine }, input) => engine.listRestorePoints(resumeInput(input,'context')), { codes:true });
    handle('previewAiResume', ({ engine }, input) => engine.previewAiResume(resumeInput(input,'id')), { codes:true });
    handle('applyAiResume', ({ engine }, input) => engine.applyAiResume(resumeInput(input,'token')), { codes:true });
    handle('restoreLatest', async ({ engine }, input) => {
      if (input?.point !== undefined) {
        const point = resumeInput(input.point, 'id');
        if (!/^[a-f0-9]{64}$/.test(point.id) || !point.context || point.context !== engine.getState().aiWork.context) throw badInput();
      }
      if (engine.config?.health?.status === 'attention') {
        const answer = await dialog.showMessageBox(window, { type: 'warning', message: '백업 점검을 아직 마치지 못했습니다.', detail: '복구를 시도하고 파일 내용을 검증합니다. 일부 파일은 복구되지 않을 수 있습니다.', buttons: ['취소', '복구 시도'], defaultId: 0, cancelId: 0 });
        if (answer.response !== 1) throw new Error('복구를 취소했습니다.');
      }
      const place = await restorePlace(input, '복구한 파일을 담을 별도 폴더 선택'); if (!place) throw new Error('복구를 취소했습니다.');
      profiles.assertOutput(place.parent);
      if (input?.point !== undefined) place.point = input.point;
      return launchJob(engine, () => engine.restoreLatest(place));
    }, { codes: true });
    // 대량 삭제 · 변경 멈춤 (4.4) 「지워지기 전으로 되살리기」: the folders that changed, from the backup the hold keeps, into a
    // new folder (`place` as restoreLatest). 「확인을 마침」: the change is the person's, and the backups before it may go.
    const massInput = (input, keys) => { if (input !== undefined && input !== null && (typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !keys.includes(k)))) throw Object.assign(new Error('요청을 확인하지 못했습니다.'), { code: 'BAD_INPUT' }); return input || {}; };
    handle('restoreMassBefore', async ({ engine }, input) => {
      const given = massInput(input, ['place', 'folder', 'sub']);
      if (!engine.config?.massHold) throw Object.assign(new Error('한꺼번에 지워지기 전의 판이 없습니다.'), { code: 'NOT_FOUND' });
      const place = await restorePlace(given, '지워지기 전 파일을 담을 별도 폴더 선택'); if (!place) throw new Error('복구를 취소했습니다.');
      profiles.assertOutput(place.parent);
      return launchJob(engine, () => engine.restoreMassBefore({ ...place, folder: given.folder, sub: given.sub }));
    }, { codes: true });
    handle('massConfirm', async ({ engine }, input) => { massInput(input, []); await engine.massConfirm(); return state(); }, { codes: true });
    function catalogInput({ engine }, input, keys, required = keys) {
      fileSelection.request(input, keys, required);
      if (!['local', 'b2'].includes(input.profile) || input.profile !== profiles.profile || engine !== profiles.engines[input.profile]) throw fileSelection.issue('CATALOG_EXPIRED');
      return input;
    }
    // 「옛 PC 백업에서 꺼내기」 (4.6): `from` an old device of this repository, `folder` · `sub` a part of its backup
    // (화면 세션 E26). The engine checks them; the files still go to a new folder only.
    handle('openFileCatalog', async (context, input) => {
      catalogInput(context, input, ['profile', 'from', 'folder', 'sub'], ['profile']);
      return context.engine.openFileCatalog({ from: input.from, folder: input.folder, sub: input.sub });
    }, { safeErrors: true });
    handle('browseBackupFolder', async (context, input) => {
      catalogInput(context, input, ['profile', 'from', 'folder', 'sub'], ['profile', 'folder']);
      return context.engine.browseBackupFolder({ from: input.from, folder: input.folder, sub: input.sub });
    }, { safeErrors: true });
    handle('queryFileCatalog', (context, input) => {
      catalogInput(context, input, ['profile', 'token', 'query', 'offset']); return context.engine.queryFileCatalog(input);
    }, { read: true, safeErrors: true });
    handle('setFileSelection', (context, input) => {
      catalogInput(context, input, ['profile', 'token', 'revision', 'action', 'ids', 'query'], ['profile', 'token', 'revision', 'action']);
      if (dialogBusy || closing || recovery?.busy) throw fileSelection.issue('JOB_BUSY');
      return context.engine.setFileSelection(input);
    }, { read: true, safeErrors: true });
    handle('closeFileCatalog', (context, input) => {
      catalogInput(context, input, ['profile', 'token']);
      if (dialogBusy || closing) throw fileSelection.issue('JOB_BUSY');
      return context.engine.closeFileCatalog(input);
    }, { read: true, safeErrors: true });
    handle('restoreSelected', async (context, input) => {
      const keys = ['profile', 'token', 'revision', 'place'], required = ['profile', 'token', 'revision'];
      catalogInput(context, input, keys, required);
      if (input.place !== undefined && !['default', 'pick'].includes(input.place)) throw fileSelection.issue('INVALID_REQUEST');
      context.engine.prepareSelectedRestore(input);
      const place = await restorePlace(input, '선택한 파일을 복구할 별도 폴더 선택');
      if (!place) return { profile: input.profile, token: input.token, canceled: true };
      catalogInput(context, input, keys, required);
      try { profiles.assertOutput(place.parent); } catch { throw fileSelection.issue('OUTPUT_UNSAFE'); }
      context.engine.prepareSelectedRestore(input);
      const started = launchJob(context.engine, () => context.engine.restoreSelected({ token: input.token, revision: input.revision, ...place }));
      return { profile: input.profile, token: input.token, started: true, state: started };
    }, { safeErrors: true });
    // 화면 세션 요청 16: 「그만두기」 on a running restore. It works beside the job, so it takes no slot or lock.
    handle('cancelRestore', ({ engine }) => engine.cancelRestore(), { read: true });
    // 화면 세션 E27 「이 폴더 통째로 꺼내기」: a part of a backup (this device's or `from`'s), whole, into a new folder.
    handle('restoreScope', async (context, input) => {
      catalogInput(context, input, ['profile', 'from', 'folder', 'sub', 'place'], ['profile', 'folder']);
      const { engine } = context;
      engine.catalogHost(input.from);
      if (engine.config?.health?.status === 'attention') {
        const answer = await dialog.showMessageBox(window, { type: 'warning', message: '백업 점검을 아직 마치지 못했습니다.', detail: '복구를 시도하고 파일 내용을 검증합니다. 일부 파일은 복구되지 않을 수 있습니다.', buttons: ['취소', '복구 시도'], defaultId: 0, cancelId: 0 });
        if (answer.response !== 1) throw new Error('복구를 취소했습니다.');
      }
      const place = await restorePlace(input, '꺼낸 폴더를 담을 별도 폴더 선택'); if (!place) throw new Error('복구를 취소했습니다.');
      profiles.assertOutput(place.parent);
      return launchJob(engine, () => engine.restoreScope({ from: input.from, folder: input.folder, sub: input.sub, ...place }));
    }, { codes: true });
    handle('openSelectedRestoreFolder', async (context, input) => {
      catalogInput(context, input, ['profile', 'unfinished'], ['profile']);
      if (input.unfinished !== undefined && typeof input.unfinished !== 'boolean') throw fileSelection.issue('INVALID_REQUEST');
      // 화면 세션 E29: `unfinished` — the folder a stopped or failed selected restore left, to remove it.
      const target = input.unfinished ? context.engine.config?.lastSelectedRestoreError?.path : context.engine.config?.lastSelectedRestore?.path;
      if (!target) throw fileSelection.issue('INVALID_REQUEST');
      try { await require(path.join(engineRoot, 'src/paths.cjs')).directory(target); } catch { throw fileSelection.issue('OUTPUT_UNSAFE'); }
      if (await shell.openPath(target)) throw fileSelection.issue('OPERATION_FAILED');
      return { profile: input.profile, opened: true };
    }, { safeErrors: true });
    async function readKit() {
      const picked = await dialog.showOpenDialog(window, { title: '복구 키 파일 선택', properties: ['openFile'], filters: [{ name: '복구 키', extensions: ['json'] }] });
      if (picked.canceled) throw new Error('연결을 취소했습니다.');
      const stat = await fs.stat(picked.filePaths[0]); if (stat.size > 65536) throw new Error('복구 키 파일이 너무 큽니다.');
      return fs.readFile(picked.filePaths[0], 'utf8');
    }
    handle('importRecoveryKit', async ({ engine }, credentials) => {
      const text = await readKit();
      if (parseKit(text).type !== engine.providerType) throw new Error('복구 키와 맞는 로컬·클라우드 탭을 선택해 주세요.');
      const repo = engine.isCloud() ? null : await folder('백업 폴더 고르기(이름이 work-backup-으로 시작합니다)'); if (!engine.isCloud() && !repo) throw new Error('연결을 취소했습니다.');
      if (repo) profiles.assertLocalTarget(repo[0]);
      await engine.importRecoveryKit({ text, repository: repo?.[0], credentials }); return state();
    });
    handle('recoverCredential', async ({ engine }, credentials) => { await engine.recoverCredential(await readKit(), credentials); return state(); });
    handle('setLaunchAtLogin', async (_context, enabled) => {
      await setStartup(enabled);
      return state();
    }, { lock: false });
    // The account's requests. Each answers with the window's state unless it has a value of its own.
    const cloud = () => profiles.engines.b2;
    const objectInput = input => input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    const sourcesOf = input => Array.isArray(input.sources) ? input.sources : cloud().config?.mode === 'restore' && cloud().config.nextSources?.length ? [...cloud().config.nextSources] : [...profiles.selections.b2.sources];
    function protect() { const engine = cloud(); return launchJob(engine, () => engine.protectNow({ registerStartup: async () => setStartup(true) })); }
    handle('signInGoogle', async (_context, input) => { solioSetup = null; await account.signIn({ hint: objectInput(input).hint }); return state(); }, { lock: false, codes: true });
    // 쉬는 회선(4.14): 손님이 고른 Wi-Fi 이름. 회차 실행기가 그 회선에서는 종량 회선과 같이 쉰다(직접 누른 「지금 백업」만 예외).
    handle('setRestNetworks', async (_context, names) => { restNetworks = await solio.writeRestNetworks(root, names); return state(); }, { codes: true });
    // 「AI 도구」(4.16): 도구마다 켜고 끄기와 가리는 낱말. MCP 연결이 알려 온 도구 목록은 그때 다시 읽는다.
    handle('setAiTools', async (_context, input) => { aiTools = await solio.writeAiTools(root, input); return state(); }, { codes: true });
    handle('aiToolsState', async () => { aiTools = await solio.readAiTools(root); return aiTools; }, { read: true });
    // 공간 비우기 2판(12.4 「엔진 창 쪽 방법」): 누를 때 비우기의 동의와 드라이브마다 정한 선. 엔진 창에서 부르는 것은 넓히는 쪽도 받는다.
    // 솔리오는 이 둘을 바꾸지 못한다(요청 파일의 `space-setting`은 줄이는 쪽만). 상태 파일의 `spaceFree`도 바로 맞춘다.
    handle('spaceFreeState', async () => { spaceFree = await solio.spaceFreeInfo(root); return spaceFree; }, { read: true });
    handle('setPressFree', async (_context, on) => { await solio.setPressFree(root, on); spaceFree = await solio.spaceFreeInfo(root); await push(); return state(); }, { codes: true });
    handle('setStartLine', async (_context, input) => {
      const v = objectInput(input);
      await solio.setStartLine(root, v.drive, v.gb);
      spaceFree = await solio.spaceFreeInfo(root);
      return state();
    }, { codes: true });
    // 화면 세션 E30: the Wi-Fi this PC is on, for 「쉬는 Wi-Fi」 — read when that screen asks, never kept or written to a log.
    // The host reads it only then (Windows counts it as a location access). Anything that could not be a Wi-Fi name, or a
    // host that could not read one, is null: the screen then offers the field to type it in.
    handle('wifiName', async () => { const name = await host('wifi.name', []).catch(() => null); return solio.okNetworkName(name) ? name : null; }, { read: true });
    // 「보호 시작」 · 「이어서 백업」의 폴더(4.17, Fable F12): 화면이 준 것, 복구 전용 연결에 적어 둔 것, 첫 보호 범위의 넣은 폴더,
    // 이 창에서 고른 것 차례다. 범위는 이 둘에만 쓰고 takeWriteSeat는 지금대로 sourcesOf를 쓴다. 범위를 찾거나 세는 중이면, 또는
    // 넣은 폴더가 시범 용량의 1.5배를 넘으면 기다리지 않고 거절한다(화면은 그동안 단추를 막는다, F3).
    // 저장소를 확인하기 전에 멈춘 첫 시작은 설정에 적힌 폴더로 다시 하므로, 범위가 바뀌었으면 그 폴더를 먼저 바꾼다.
    async function startSources(v) {
      let chosen;
      if (Array.isArray(v.sources) || (cloud().config?.mode === 'restore' && cloud().config.nextSources?.length)) chosen = sourcesOf(v);
      else {
        // 범위 파일이 아직 없는 첫 진단 중에도 기다리게 한다(GPT GA9)
        const why = range.data || range.status === 'scanning' ? range.blocker() : null;
        if (why === 'RANGE_BUSY') throw Object.assign(new Error('지킬 자료를 아직 찾고 있습니다. 다 찾은 뒤 눌러 주세요.'), { code: 'RANGE_BUSY' });
        if (why === 'RANGE_TOO_BIG') throw Object.assign(new Error('지킬 폴더가 시범 용량의 1.5배를 넘습니다. 큰 폴더를 빼 주세요.'), { code: 'RANGE_TOO_BIG' });
        if (why === 'RANGE_FULL') throw Object.assign(new Error('지킬 폴더는 30곳까지입니다. 몇 곳을 빼 주세요.'), { code: 'RANGE_FULL' });
        chosen = await range.sources() || sourcesOf(v);
      }
      // 어느 길로 고른 폴더든, 저장소를 확인하기 전에 멈춘 첫 시작의 설정에 적힌 폴더와 다르면 먼저 바꾼다(GA10)
      const c = cloud().config;
      if (c && c.mode === 'backup' && !c.repositoryId && Array.isArray(chosen) && chosen.length && (c.sources.length !== chosen.length || c.sources.some(p => !chosen.some(q => q.toLowerCase() === p.toLowerCase())))) await cloud().updateUnfinishedSources(chosen);
      return chosen;
    }
    // 「보호 시작」: the repository and the envelope here, then the schedule and the first backup as a job.
    handle('startProtection', async (_context, input) => {
      const v = objectInput(input); profiles.select('b2');
      await account.startProtection({ sources: await startSources(v), googleStepDone: v.googleStepDone === true }); return protect();
    }, { codes: true });
    handle('continueBackup', async (_context, input) => { const v = objectInput(input); profiles.select('b2'); await account.continueBackup({ sources: await startSources(v), googleStepDone: v.googleStepDone === true }); return protect(); }, { codes: true });
    // 첫 보호 범위의 「다시 찾기」 · 「넣기」 · 「빼기」 · 「추가 보호」(4.17). 엔진 설정과 저장소를 건드리지 않아 엔진 잠금을 쥐지 않는다.
    // 보호를 시작한 뒤에도 쓰는 기기(복구 전용이 아닌 클라우드 백업)는 설정 서랍의 「폴더 자동 추천」에서 같은 범위를 다시 고르고,
    // 「이 목록으로 바꾸기」(rangeApply)로 지키는 폴더를 바꾼다(12-07). 복구 전용 연결이나 덜 만든 설정에서는 거절한다.
    const backupWriter = () => { const c = cloud().config; return c?.mode === 'backup' && !c.readOnly && !!c.repositoryId; };
    const rangeOpen = () => {
      if (!protectedHere() || backupWriter()) return;
      throw cloud().config?.readOnly ? Object.assign(new Error('복구 전용 연결입니다.'), { code: 'READ_ONLY' }) : Object.assign(new Error('이미 보호를 시작했습니다. 폴더는 설정에서 바꿔 주세요.'), { code: 'SET_UP' });
    };
    const rangeRefusal = { RANGE_BUSY: '지킬 자료를 아직 찾고 있습니다. 다 찾은 뒤 눌러 주세요.', RANGE_TOO_BIG: '지킬 폴더가 시범 용량의 1.5배를 넘습니다. 큰 폴더를 빼 주세요.', RANGE_FULL: '지킬 폴더는 30곳까지입니다. 몇 곳을 빼 주세요.',
      RANGE_GONE: '찾을 수 없는 폴더를 목록에서 빼 두었습니다. 목록을 확인하고 다시 눌러 주세요.', RANGE_EMPTY: '지킬 폴더를 하나 이상 넣어 주세요.' };
    // 모르는 부호도 빈 글로 내지 않는다
    const rangeRefuse = code => Object.assign(new Error(rangeRefusal[code] || '지킬 폴더를 바꾸지 못했습니다. 목록을 다시 확인해 주세요.'), { code: rangeRefusal[code] ? code : 'RANGE_BUSY' });
    // 이미 보호 중인 PC는 찾기 전에 지금 지키는 폴더를 범위에 알린다 — 다 찾은 뒤 넣음으로 심는다
    handle('rangeFind', () => { rangeOpen(); seedRange(); void range.find(); return state(); }, { lock: false, codes: true });
    handle('rangeSet', async (_context, input) => { rangeOpen(); const v = objectInput(input); await range.set(v.path, v.on); return state(); }, { lock: false, codes: true });
    handle('rangeAdd', async () => {
      rangeOpen();
      const picked = await folder('더 지킬 폴더 선택', true);
      if (!picked) throw Object.assign(new Error('폴더를 고르지 않았습니다.'), { code: 'CANCELED' });
      const r = await range.add(picked);
      return { skipped: r.skipped, state: state() };
    }, { lock: false, codes: true });
    // 「이 목록으로 바꾸기」(12-07): 이미 보호 중인 쓰는 기기에서 범위의 넣은 폴더(서로 품으면 바깥 것)로 지키는 폴더를 바꾼다. 찾거나 세는 중이거나
    // 시범 용량의 1.5배 · 30곳을 넘으면 거절한다. 지금 지키는 폴더 가운데 새 목록에 (같거나 품는 폴더로) 없는 것이 있으면 폴더 빼기처럼 한 번 묻는다 —
    // 빠지는 폴더의 백업은 30일 뒤 지워진다. 확인 창이 떠 있는 동안 예약 백업을 막지 않도록 엔진 잠금은 바꿀 때만 쥐고, 쥔 뒤에 쓰는 기기인지 ·
    // 범위가 막히지 않았는지 · 지키는 폴더와 새 목록이 확인 창을 띄울 때와 같은지 다시 본다 — 그사이 바뀌었으면 RANGE_CHANGED로 멈춘다(Fable 설계 검토 P1 #3).
    // 답: 바꿨으면 { applied: true }, 확인 창에서 취소했으면 { canceled: true }, 바꿀 것이 없으면 { unchanged: true } — 모두 state를 품는다
    let rangeApplying = false;
    const sourceKeys = list => [...new Set((Array.isArray(list) ? list : []).filter(p => typeof p === 'string').map(p => path.resolve(p).toLowerCase()))].sort().join('\n');
    const rangeChanged = () => Object.assign(new Error('확인하는 사이 백업 설정이 바뀌었습니다. 목록을 다시 확인해 주세요.'), { code: 'RANGE_CHANGED' });
    const writerOrRefuse = () => {
      const c = cloud().config;
      if (c?.readOnly || c?.mode === 'restore') throw Object.assign(new Error('복구 전용 연결입니다.'), { code: 'READ_ONLY' });
      if (!backupWriter()) throw Object.assign(new Error('백업을 설정한 뒤 폴더를 바꿀 수 있습니다.'), { code: 'SET_UP' });
    };
    /** 범위가 내는 새 목록 — 찾는 중이면 RANGE_BUSY, 넣은 폴더가 없으면 RANGE_EMPTY, 그사이 없어진 폴더가 있으면 RANGE_GONE */
    async function rangeNext() {
      if (!range.data || range.finding || range.status === 'scanning') throw rangeRefuse('RANGE_BUSY');
      const why = range.blocker();
      if (why) throw rangeRefuse(why);
      let next;
      try { next = await range.sources(); } catch (e) { throw e?.code === 'RANGE_GONE' ? rangeRefuse('RANGE_GONE') : e; }
      if (Array.isArray(next) && next.length) return next;
      throw rangeRefuse(!range.data || range.finding ? 'RANGE_BUSY' : 'RANGE_EMPTY');
    }
    handle('rangeApply', async () => {
      if (rangeApplying) throw Object.assign(new Error('진행 중인 작업이 끝난 뒤 다시 눌러 주세요.'), { code: 'JOB_BUSY' });
      rangeApplying = true;
      try {
        // 쓰는 기기인지 먼저 본다 — 복구 전용 연결에서 클라우드 프로필로 바꾸지 않는다
        writerOrRefuse();
        profiles.select('b2');
        const next = await rangeNext();
        const before = [...(cloud().config.sources || [])], beforeKeys = sourceKeys(before), nextKeys = sourceKeys(next);
        const { removing, adding } = sourceDiff(before, next);
        if (!removing.length && !adding.length) return { applied: false, unchanged: true, state: state() };
        if (removing.length) {
          const shown = [...removing.slice(0, 5), ...(removing.length > 5 ? [`외 ${removing.length - 5}곳`] : [])].join('\n');
          const answer = await dialog.showMessageBox(null, { type: 'question', message: '지키는 폴더를 새 추천 목록으로 바꿀까요?', detail: `${shown}\n\n빠지는 폴더의 백업은 30일 뒤 지워집니다. 그때까지는 되살릴 수 있습니다. 폴더 안의 파일은 그대로 둡니다.`, buttons: ['취소', '바꾸기'], defaultId: 0, cancelId: 0 });
          if (answer.response !== 1) return { applied: false, canceled: true, state: state() };
        }
        if (!await engineLock()) throw Object.assign(new Error('예약 백업이 도는 중입니다. 끝나면 다시 눌러 주세요.'), { code: 'RUN_ACTIVE' });
        try {
          // 잠금을 쥐며 설정을 다시 읽었다 — 확인 창이 떠 있던 사이 쓰는 자리를 넘겼거나 폴더가 바뀌었으면 멈춘다
          if (!backupWriter() || sourceKeys(cloud().config.sources) !== beforeKeys) throw rangeChanged();
          const why = range.blocker();
          if (why) throw rangeRefuse(why);
          let again;
          try { again = await range.sources(); } catch (e) { throw e?.code === 'RANGE_GONE' ? rangeRefuse('RANGE_GONE') : e; }
          if (sourceKeys(again) !== nextKeys) throw rangeChanged();
          await cloud().changeSources(next);
        } finally { engineUnlock(); }
        return { applied: true, state: state() };
      } finally { rangeApplying = false; }
    }, { lock: false, codes: true });
    // Folders chosen before the backup was opened go into its settings too, so they outlast the window (화면 세션 부탁 12).
    handle('openAccountBackup', async () => {
      profiles.select('b2'); await account.openBackup();
      const picked = [...profiles.selections.b2.sources];
      if (picked.length) { try { await cloud().chooseNextSources(picked); } catch { /* the screen chooses them again */ } }
      return state();
    }, { codes: true });
    handle('devicesList', () => account.devices(), { lock: false, codes: true });
    handle('takeWriteSeat', async (_context, input) => { const v = objectInput(input); const r = await account.takeWriteSeat({ sources: sourcesOf(v) }); return { previous: r.previous, state: state() }; }, { codes: true });
    handle('revokeDevice', (_context, deviceId) => account.revokeDevice(deviceId), { lock: false, codes: true });
    handle('reportLost', (_context, deviceId) => account.reportLost(deviceId), { lock: false, codes: true });
    handle('rotateReadKey', async (_context, input) => { await account.rotateReadKey({ googleStepDone: objectInput(input).googleStepDone === true }); return state(); }, { codes: true });
    handle('restorePlan', (_context, at) => account.restorePlan(at), { lock: false, codes: true });
    handle('restoreRun', async (_context, at) => { const r = await account.restoreRun(at); return { jobId: r.jobId, ...(r.left ? { left: r.left } : {}), state: state() }; }, { codes: true });
    handle('restoreJob', (_context, jobId) => account.restoreJob(jobId), { lock: false, codes: true });
    handle('restoreChoose', async (_context, jobId, choice) => { await account.restoreChoose(jobId, choice); return state(); }, { codes: true });
    // The screen told how the restore ended (account.restoreEnded): it is not told again.
    handle('restoreSeen', async (_context, jobId) => { await account.restoreSeen(jobId); return state(); }, { lock: false, codes: true });
    // 「그만두기」 while a Google sign-in waits in the browser (화면 세션 부탁 13): the waiting request ends as CANCELED.
    // It reads nothing and takes no slot, so it reaches the worker while that request holds the window.
    handle('cancelGoogle', () => { account.cancelSignIn(); recovery.auth?.cancel?.(); return null; }, { read: true });
    // 「Google 기기 관리 열기」 · 「연결된 앱 열기」 (화면 세션 부탁): the screen names the page, the account code gives its address.
    handle('openGoogleAccount', async (_context, kind) => { await shell.openExternal(account.googlePage(kind)); return null; }, { read: true, codes: true });
    // 「새 PC로 옮겨 오기」 (4.6 · 4.6b). Each answers with what its screen shows (공유 노트 「옮겨오기_화면자료」).
    // The old device must be one the repository has backups of (move.devices), not any name the screen sends.
    async function moveFrom(v) {
      if (typeof v.from !== 'string' || !(await move.devices()).some(d => d.from === v.from)) throw Object.assign(new Error('옮겨 올 PC를 다시 골라 주세요.'), { code: 'BAD_INPUT' });
      return v.from;
    }
    handle('moveDevices', () => move.devices(), { codes: true });
    // The places a move uses: on a PC that already writes, new folders only — the preview shows what the move does
    // (GPT workbackup-movewire GA1).
    const placesOf = v => (cloud().config?.mode === 'backup' ? writerChoices(moveChoices(v)) : moveChoices(v));
    // One old device at a time: a reinstall for one and a move of another would write each other's state (GPT GA2).
    const reinstalling = () => Object.assign(new Error('프로그램을 까는 중입니다. 끝난 뒤 다시 눌러 주세요.'), { code: 'JOB_BUSY' });
    handle('movePreview', async (_context, input) => { const v = objectInput(input); const from = await moveFrom(v); return move.preview({ from, choices: placesOf(v) }); }, { codes: true });
    handle('moveStart', async (_context, input) => {
      const v = objectInput(input), engine = cloud();
      if (reinstallJob?.running) throw reinstalling();
      const from = await moveFrom(v), choices = placesOf(v);
      // Again after the wait: this request holds the window's slot (dialogBusy), so none should have started meanwhile.
      if (reinstallJob?.running) throw reinstalling();
      moveProgress = null;
      return launchJob(engine, () => engine.operation('move', () => move.start({ from, choices, onProgress: p => { trackMove(p); engine.stage('옮겨 오는 중', Number.isFinite(p.percent) ? p.percent : null); } })));
    }, { codes: true });
    // 화면 세션 E6: only a place the last move's result names opens (its side folder, a new folder, a root).
    handle('moveOpen', async (_context, input) => {
      const v = objectInput(input);
      if (typeof v.path !== 'string' || v.path.length > 1024) throw moveRefused();
      const target = (await move.places()).find(p => p.toLowerCase() === v.path.toLowerCase());
      if (!target) throw Object.assign(new Error('옮겨 온 결과에 없는 자리입니다.'), { code: 'BAD_INPUT' });
      try { await require(path.join(engineRoot, 'src/paths.cjs')).directory(target); }
      catch { throw Object.assign(new Error('그 폴더가 지금 없습니다.'), { code: 'MOVE_GONE' }); }
      await host('openPath', [target]); return null;
    }, { read: true, codes: true });
    // 화면 세션 E10: a restore-only connection keeps the folders it will back up once it takes the seat, by path — the
    // places the last move put files (not 「따로 둔 것」) or folders already kept; no dialog.
    handle('setNextSources', async (_context, input) => {
      const v = objectInput(input);
      if (!Array.isArray(v.sources) || !v.sources.length || v.sources.length > 30 || v.sources.some(p => typeof p !== 'string' || p.length > 1024)) throw moveRefused();
      const allowed = [...await move.places({ keep: true }), ...(profiles.engines.b2.config?.nextSources || [])];
      const picked = v.sources.map(p => allowed.find(a => a.toLowerCase() === p.toLowerCase()));
      if (picked.some(p => !p)) throw Object.assign(new Error('옮겨 온 자리나 이미 고른 폴더만 적을 수 있습니다.'), { code: 'BAD_INPUT' });
      await profiles.engines.b2.chooseNextSources([...new Set(picked)]);
      return [...(profiles.engines.b2.config?.nextSources || [])];
    }, { codes: true });
    handle('moveResult', () => move.result(), { read: true });
    // 화면 세션 E7: the move's bytes, total and folder as they come, and a speed over at least five seconds (no time is
    // guessed here: the screen says what it can from these).
    function trackMove(p) {
      const now = Date.now(), prev = moveProgress;
      let rate = prev?.bytesPerSecond ?? null, mark = prev?.mark || { t: now, bytes: p.bytes || 0 };
      if (now - mark.t >= 5000) { const r = Math.max(0, ((p.bytes || 0) - mark.bytes) / ((now - mark.t) / 1000)); rate = rate == null ? r : rate * 0.6 + r * 0.4; mark = { t: now, bytes: p.bytes || 0 }; }
      moveProgress = { bytes: Number.isSafeInteger(p.bytes) ? p.bytes : null, total: Number.isSafeInteger(p.total) ? p.total : null, folder: typeof p.folder === 'string' ? p.folder : null,
        bytesPerSecond: rate == null ? null : Math.round(rate), mark };
    }
    // A move stopped part-way is told by its state (화면 세션 E1); `running`: one runs in this window now.
    handle('moveState', async () => ({ ...await move.status(), running: cloud().job?.kind === 'move' }), { read: true });
    // 화면 세션 E19: 「프로그램과 설정」 works beside an engine job (the first backup after the handover): none of it holds
    // the repository — the kit is kept on this PC (MoveService.kitContext).
    handle('moveReinstallList', () => move.reinstallList(), { lock: false, job: true, codes: true });
    handle('moveReinstall', (_context, input) => {
      const v = objectInput(input);
      if (!Array.isArray(v.ids) || !v.ids.length || v.ids.length > 200 || v.ids.some(id => typeof id !== 'string' || id.length > 128)) throw moveRefused();
      if (reinstallJob?.running) throw reinstalling();
      if (cloud().job?.kind === 'move') throw Object.assign(new Error('옮겨 오는 중입니다. 끝난 뒤 다시 눌러 주세요.'), { code: 'JOB_BUSY' });
      reinstallJob = { running: true, stage: 'start', at: new Date().toISOString(), results: null, error: null, current: null, left: null, approval: false };
      // 화면 세션 E18: the program being installed, how many are left, and whether the person has yet to say yes.
      void move.reinstall({ ids: v.ids, onProgress: p => { reinstallJob = { ...reinstallJob, stage: p.stage === 'elevated' ? 'elevated' : 'user', current: typeof p.current === 'string' ? p.current : null,
        left: Number.isSafeInteger(p.left) ? p.left : null, approval: p.approval === true }; push(); } })
        .then(results => { reinstallJob = { ...reinstallJob, running: false, stage: 'done', results }; })
        .catch(e => { reinstallJob = { ...reinstallJob, running: false, stage: 'failed', error: CODE.test(e.code || '') ? e.code : 'REINSTALL_FAILED' }; })
        .finally(() => push());
      return state();
    }, { lock: false, job: true, codes: true });
    handle('moveRestoreSettings', () => {
      // Not while a move places files or programs are installed: the settings go where those land.
      if (cloud().job?.kind === 'move') throw Object.assign(new Error('옮겨 오는 중입니다. 끝난 뒤 다시 눌러 주세요.'), { code: 'JOB_BUSY' });
      if (reinstallJob?.running) throw reinstalling();
      return move.restoreSettings();
    }, { lock: false, job: true, codes: true });
    handle('moveChecklist', () => move.checklist(), { lock: false, job: true, codes: true });
    handle('moveCheck', (_context, input) => { const v = objectInput(input); if (typeof v.id !== 'string' || v.id.length > 128 || typeof v.done !== 'boolean') throw moveRefused(); return move.check({ id: v.id, done: v.done }); }, { lock: false, job: true, codes: true });
    // 화면 세션 E16: a table program's official or license page. The screen names the program and the page; the address
    // comes from the table this app carries, and the host opens only an address that table holds.
    handle('moveOpenProgramPage', async (_context, input) => {
      const v = objectInput(input);
      const program = require(path.join(engineRoot, 'src/move-apps.cjs')).TABLE.programs.find(p => p.id === v.id);
      const url = program && (v.kind === 'site' || v.kind === 'license') ? program[v.kind] : null;
      if (typeof url !== 'string' || !url.startsWith('https://')) throw moveRefused();
      await shell.openExternal(url); return null;
    }, { read: true, codes: true });
    handle('moveRelease', async () => { await move.release(); return state(); }, { lock: false, codes: true });
    // 화면 세션 E29: `{ unfinished: true }` opens the folder a stopped or failed restore left (lastRestoreError.path), to remove it.
    handle('openRestoreFolder', async ({ engine }, input) => {
      if (input !== undefined && input !== null && (typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some((k) => k !== 'unfinished') || (input.unfinished !== undefined && typeof input.unfinished !== 'boolean'))) throw Object.assign(new Error('열 폴더를 확인하지 못했습니다.'), { code: 'BAD_INPUT' });
      const unfinished = input?.unfinished === true;
      const target = unfinished ? engine.config?.lastRestoreError?.path : engine.config?.lastRestore?.path;
      if (!target) throw Object.assign(new Error(unfinished ? '만들다 만 복구 폴더가 없습니다.' : '완료된 복구 폴더가 없습니다.'), { code: 'NOT_FOUND' });
      if (unfinished) { try { await require(path.join(engineRoot, 'src/paths.cjs')).directory(target); } catch { throw Object.assign(new Error('그 폴더를 찾지 못했습니다.'), { code: 'NOT_FOUND' }); } }
      const error = await shell.openPath(target); if (error) throw new Error(error); return null;
    }, { lock: false, codes: true });

    // ---- 마스터 복구 코드 · USB 비상 키트 · 비밀 열쇠 금고 · 토큰 제외 이어 하기 (RECOVERY_VAULT_AND_CONTINUITY_DESIGN.md) ----
    // The code, the kit's text and the vault's bytes never reach a state, a log or a setting: only what each answer names.
    const cloudBackupReady = () => {
      const e = cloud();
      if (!e.config || e.config.mode !== 'backup' || e.config.readOnly || !e.config.repositoryId) throw coded('NOT_BACKUP', '백업용 연결에서만 쓸 수 있습니다.');
      return e;
    };
    const cloudConnected = () => {
      const e = cloud();
      if (!e.config?.repositoryId) throw coded('NOT_CONFIGURED', '백업이 연결되어 있지 않습니다.');
      return e;
    };
    const jobBusy = () => coded('JOB_BUSY', '진행 중인 작업이 끝난 뒤 다시 눌러 주세요.');
    const runActive = () => coded('RUN_ACTIVE', '예약 백업이 도는 중입니다. 끝나면 다시 눌러 주세요.');
    const inputOf = (input, keys) => {
      if (input === undefined || input === null) return {};
      if (typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !keys.includes(k))) throw badInput();
      return input;
    };
    // The draft the screen names, still fresh and for this repository.
    function draftFor(draftId, repositoryId) {
      if (typeof draftId !== 'string' || !codeDraft || codeDraft.draftId !== draftId || codeDraft.expiresAt <= Date.now() || (repositoryId && codeDraft.repositoryId !== repositoryId)) throw coded('DRAFT_EXPIRED', '복구 코드를 다시 만들어 주세요.');
      return codeDraft;
    }
    // A code typed by the person: its form and checksum before anything else (Fable P3-3: a typo never reaches a job).
    function typedCode(input) { const parsed = recoveryCode.parseRecoveryCode(input); parsed.raw.fill(0); return parsed.code; }
    function keyIdOf(code, repositoryId) { const k = recoveryCode.deriveKeys(code, repositoryId); k.backupWrapKey.fill(0); k.secretVaultKey.fill(0); return k.keyId; }
    function kitAccountReady() {
      const a = account.state();
      if (!a.connected) throw coded('NOT_SIGNED_IN', 'Google로 시작한 뒤 다시 눌러 주세요.');
      if (a.googleStepRequired) throw coded('GOOGLE_STEP', '잃어버린 기기의 Google 접근을 먼저 지워 주세요.');
      if (a.readKey === 'missing' || (Array.isArray(a.needs) && a.needs.includes('read-key'))) throw coded('READ_KEY', '복구 전용 키를 먼저 다시 받아 주세요.');
    }
    handle('recoveryCodeDraft', () => {
      const engine = cloudBackupReady(), repositoryId = engine.config.repositoryId;
      const code = recoveryCode.generateRecoveryCode(), keyId = keyIdOf(code, repositoryId), now = Date.now();
      setDraft({ draftId: crypto.randomUUID(), code, keyId, repositoryId, createdAt: new Date(now).toISOString(), expiresAt: now + DRAFT_TTL, awaitingVaultReseal: false });
      return { draftId: codeDraft.draftId, groups: code.slice(9).split('-'), prefix: 'SYNK-RK1', keyId, repositoryShort: repositoryId.slice(0, 8), createdAt: codeDraft.createdAt, needsVaultReseal: Boolean(engine.config.lastSecretVault?.id) };
    }, { lock: false, codes: true });
    handle('recoveryCodeClear', () => { clearCodeMemory(); return null; }, { read: true });
    handle('saveUsbRecoveryKit', async (_context, input) => {
      const v = inputOf(input, ['draftId', 'existingCode', 'mode', 'confirmAllInOne', 'recordOnly']);
      if (v.recordOnly !== undefined && typeof v.recordOnly !== 'boolean') throw badInput();
      if (v.recordOnly === true) {
        // GA3 · Q3: only this PC's note tried again — no dialog, the USB file not written again.
        if (Object.keys(v).some(k => k !== 'recordOnly')) throw badInput();
        const engine = cloudBackupReady();
        const pending = pendingKitRecord;
        if (!pending || pending.expiresAt <= Date.now() || pending.record.repositoryId !== engine.config.repositoryId) { setPendingKit(null); throw coded('DRAFT_EXPIRED', '비상 복구 파일을 다시 저장해 주세요.'); }
        if (!(await engineLock())) throw runActive();
        try {
          const now = cloudBackupReady();
          if (pendingKitRecord !== pending || pending.expiresAt <= Date.now() || now.config.repositoryId !== pending.record.repositoryId) throw coded('DRAFT_EXPIRED', '비상 복구 파일을 다시 저장해 주세요.');
          const held = pending.draftId && codeDraft?.draftId === pending.draftId && codeDraft.expiresAt > Date.now() ? codeDraft : null;
          if (held) pauseDraftTimer();
          try {
            await now.recordUsbRecoveryKit(pending.record);
          } catch (err) {
            if (held && codeDraft === held) setDraft({ ...held, expiresAt: Date.now() + DRAFT_TTL });
            throw err;
          }
          if (pendingKitRecord === pending) setPendingKit(null);
          const needsVaultReseal = pending.needsVaultReseal;
          let draftId = null;
          if (held && codeDraft === held) {
            if (needsVaultReseal) { setDraft({ ...held, expiresAt: Date.now() + DRAFT_TTL, awaitingVaultReseal: true }); draftId = held.draftId; }
            else setDraft(null);
          }
          return { fileSaved: true, recordRetried: true, needsVaultReseal, draftId, kit: { ...pending.record }, state: state() };
        } finally { engineUnlock(); }
      }
      const saveEpoch = codeEpoch;
      const mode = v.mode === undefined ? 'split' : v.mode;
      if (!['split', 'all-in-one'].includes(mode) || (mode === 'all-in-one' && v.confirmAllInOne !== true)) throw badInput();
      if ((v.draftId === undefined) === (v.existingCode === undefined)) throw badInput();
      let engine = cloudBackupReady();
      kitAccountReady();
      const repositoryId = engine.config.repositoryId;
      let code;
      if (v.draftId !== undefined) code = draftFor(v.draftId, repositoryId).code;
      else {
        code = typedCode(v.existingCode);
        const vaultKeyId = engine.config.lastSecretVault?.keyId;
        if (vaultKeyId && keyIdOf(code, repositoryId) !== vaultKeyId) throw coded('KEY_MISMATCH', '금고를 잠근 복구 코드가 아닙니다.');
      }
      const picked = await dialog.showSaveDialog(null, { title: '복구 키트를 USB에 저장', defaultPath: recoveryCode.KIT_NAME, filters: [{ name: '복구 키트', extensions: ['json'] }], properties: ['createDirectory', 'showOverwriteConfirmation'] });
      if (!picked || picked.canceled || typeof picked.filePath !== 'string' || !path.isAbsolute(picked.filePath)) throw coded('CANCELED', '키트 저장을 그만두었습니다.');
      const filePath = picked.filePath;
      if (!(await engineLock())) throw runActive();
      let savedDraft = null, settled = false;
      try {
        // Again under the lock: the dialog may have stayed open for minutes.
        engine = cloudBackupReady();
        if (engine.config.repositoryId !== repositoryId) throw coded('DRAFT_EXPIRED', '복구 코드를 다시 만들어 주세요.');
        if (v.draftId !== undefined) draftFor(v.draftId, repositoryId);
        kitAccountReady();
        await recoveryCode.assertSafeKitPath(filePath, { backupSources: engine.config.sources || [], homeDir: os.homedir(), strictSyncRoots: true });
        profiles.assertOutput(path.dirname(filePath));
        const envelopeV3 = await account.readCurrentEnvelope();
        if (envelopeV3?.repositoryId !== repositoryId) throw coded('NO_ENVELOPE', '이 백업의 복구 봉투를 찾지 못했습니다.');
        const built = recoveryCode.buildRecoveryKit({ envelopeV3, recoveryCode: code, mode });
        // GA1: the draft checked once more right before the USB is written, held here, and its timer stilled until the
        // file and this PC's note are both done. `saveEpoch` (captured before the first await) guards against recoveryCodeClear.
        if (codeEpoch !== saveEpoch) throw coded('CANCELED', '키트 저장을 그만두었습니다.');
        if (v.draftId !== undefined) { savedDraft = draftFor(v.draftId, repositoryId); pauseDraftTimer(); }
        await require(path.join(engineRoot, 'src/paths.cjs')).atomic(filePath, built.json);
        const vaultKeyId = engine.config.lastSecretVault?.id ? engine.config.lastSecretVault.keyId : null;
        const needsVaultReseal = Boolean(vaultKeyId) && built.kit.keyId !== vaultKeyId;
        const kitRecord = { mode, createdAt: built.kit.createdAt, repositoryId: built.kit.repositoryId, keyId: built.kit.keyId, envelopeGeneration: built.kit.envelopeGeneration };
        // The draft kept 10 minutes more from now (GA8), its timer set again — unless it was cleared meanwhile (the
        // window ended, 「지우기」).
        const stillMine = () => codeEpoch === saveEpoch && Boolean(savedDraft) && codeDraft === savedDraft;
        const keepDraft = () => { if (stillMine()) { setDraft({ ...savedDraft, expiresAt: Date.now() + DRAFT_TTL, awaitingVaultReseal: needsVaultReseal || savedDraft.awaitingVaultReseal }); return true; } return false; };
        let recordError = null;
        try { await engine.recordUsbRecoveryKit(kitRecord); } catch (err) { recordError = CODE.test(err?.code || '') ? err.code : 'FAILED'; }
        settled = true;
        if (recordError) {
          // GA3 · GA9: the file is on the USB already — the new code must not be thrown away with a failure. It stays (10
          // minutes), the note waits to be tried again alone (unless clearCodeMemory ran meanwhile), and the screen is told.
          const kept = keepDraft();
          if (codeEpoch === saveEpoch) setPendingKit({ record: { ...kitRecord }, draftId: kept ? savedDraft.draftId : null, needsVaultReseal, expiresAt: Date.now() + KIT_TTL });
          return { fileSaved: true, recordError, needsVaultReseal, draftId: kept ? savedDraft.draftId : null, kit: kitRecord, state: state() };
        }
        if (codeEpoch === saveEpoch) setPendingKit(null);
        // A new code whose vault is still sealed with the old one stays (10 minutes) for 「금고 다시 잠그기」; else it goes.
        let draftId = null;
        if (needsVaultReseal && keepDraft()) draftId = savedDraft.draftId;
        else if (stillMine()) setDraft(null);
        return { state: state(), needsVaultReseal, draftId };
      } finally {
        // A failure before the note (a bad path, the write itself): the draft's own timer set again as it was.
        if (!settled && savedDraft && codeDraft === savedDraft) setDraft(savedDraft);
        engineUnlock();
      }
    }, { lock: false, codes: true });
    handle('pickUsbRecoveryKit', async () => {
      const picked = await dialog.showOpenDialog(null, { title: '복구 키트 파일 선택', properties: ['openFile'], filters: [{ name: '복구 키트', extensions: ['json'] }] });
      if (!picked || picked.canceled || !Array.isArray(picked.filePaths) || typeof picked.filePaths[0] !== 'string') throw coded('CANCELED', '키트 고르기를 그만두었습니다.');
      const file = picked.filePaths[0];
      const st = await fs.stat(file).catch(() => null);
      if (!st || !st.isFile() || st.size > 1024 * 1024) throw coded('INVALID', '솔리오 복구 키트가 아닙니다.');
      const text = await fs.readFile(file, 'utf8');
      const parsed = recoveryCode.parseRecoveryKit(text);
      setKitStash({ kitToken: crypto.randomUUID(), text, info: parsed.kit, expiresAt: Date.now() + KIT_TTL });
      return { kitToken: kitStash.kitToken, mode: parsed.kit.mode, createdAt: parsed.kit.createdAt, repositoryShort: parsed.kit.repositoryId.slice(0, 8), keyId: parsed.kit.keyId,
        envelopeGeneration: parsed.kit.envelopeGeneration, needsCode: parsed.needsCode, hasWarning: Boolean(parsed.kit.warning) };
    }, { lock: false, codes: true });
    handle('openUsbRecoveryKit', async (_context, input) => {
      const v = inputOf(input, ['kitToken', 'recoveryCode', 'confirmedExternal']);
      if (v.confirmedExternal !== true || typeof v.kitToken !== 'string' || (v.recoveryCode !== undefined && typeof v.recoveryCode !== 'string')) throw badInput();
      if (!kitStash || kitStash.kitToken !== v.kitToken || kitStash.expiresAt <= Date.now()) { setKitStash(null); throw coded('DRAFT_EXPIRED', '키트 파일을 다시 골라 주세요.'); }
      // CA5: never switch the profile under a running job or over a PC that already has a backup connected.
      if (jobsRunning()) throw jobBusy();
      if (cloud().config) throw coded('ALREADY_CONFIGURED', '이미 백업이 연결된 PC입니다.');
      profiles.select('b2');
      try {
        await cloud().importRecoveryKit({ text: kitStash.text, recoveryCode: v.recoveryCode });
        setKitStash(null);
        return state();
      } catch (e) {
        // A mistyped code may be typed again; anything else needs the file picked again.
        if (!['BAD_CODE', 'BAD_CHECKSUM', 'KEY_MISMATCH', 'RECOVERY_CODE_REQUIRED'].includes(e?.code)) setKitStash(null);
        throw e;
      }
    }, { codes: true, job: true });
    // One candidate per file: a path already listed keeps its id.
    function addCandidate({ path: p, kind, size, mtime, inVault = false, stale = false, picked = false }) {
      // GA7 · CA6: what the vault holds now is the latest look's word, never an earlier one's.
      for (const c of vaultCandidates.values()) if (sameFile(c.path, p)) { Object.assign(c, { kind, size, mtime, inVault, stale, picked: c.picked || picked }); return c; }
      const c = { id: `cand-${++vaultCandidateSeq}`, path: p, kind, name: path.basename(p), folder: path.dirname(p), size, mtime, inVault, stale, picked };
      vaultCandidates.set(c.id, c);
      return c;
    }
    const shownCandidate = c => ({ id: c.id, name: c.name, folder: c.folder, kind: toUiVaultKind(c.kind), size: c.size, mtime: c.mtime, inVault: c.inVault, stale: c.stale });
    // One file the vault may take: no sign-in file, no link on the way, a plain file under the size limit. The content is
    // never read here (an SSH file with no `.pub` name is told by its first line only).
    async function vaultFileCheck(p, homeDir) {
      if (typeof p !== 'string' || !path.isAbsolute(p)) return { reason: 'invalid' };
      if (secretVault.isAiLoginPath(p, { homeDir, env: process.env })) return { reason: 'ai_login_token' };
      try { await recoveryCode.assertNoLinks(p); } catch (e) { if (e.code === 'LINKED_PATH') return { reason: 'link' }; return { reason: 'unreadable' }; }
      const st = await fs.lstat(p).catch(() => null);
      if (!st) return { reason: 'missing' };
      if (st.isSymbolicLink()) return { reason: 'link' };
      if (!st.isFile()) return { reason: 'not_file' };
      if (st.size > secretVault.LIMITS.maxFileBytes) return { reason: 'too_large' };
      return { st };
    }
    async function sshKindOf(p, name) {
      const low = name.toLowerCase();
      if (low === 'config') return 'ssh_config';
      if (low === 'known_hosts' || low.startsWith('known_hosts.')) return 'ssh_known_hosts';
      if (low.endsWith('.pub')) return 'ssh_public_key';
      if (low === 'authorized_keys' || low.startsWith('.')) return null;
      let fh;
      try { fh = await fs.open(p, 'r'); const buf = Buffer.alloc(100); const { bytesRead } = await fh.read(buf, 0, 100, 0); const head = buf.subarray(0, bytesRead).toString('latin1'); buf.fill(0); return /^-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(head) ? 'ssh_private_key' : null; }
      catch { return null; } finally { await fh?.close().catch(() => {}); }
    }
    // What the vault holds and what changed since, by path (the scan's and the picked files' one word for it, GA7).
    function vaultMarksOf(c) {
      const sealed = (Array.isArray(c?.lastSecretVault?.sealedFiles) ? c.lastSecretVault.sealedFiles : []).filter(f => f && typeof f.path === 'string' && path.isAbsolute(f.path) && secretVault.KINDS.has(f.kind));
      const staleList = [...(Array.isArray(c?.secretVaultStale?.paths) ? c.secretVaultStale.paths : []), ...(Array.isArray(c?.secretVaultStale?.unreadable) ? c.secretVaultStale.unreadable : [])].filter(x => typeof x === 'string');
      return { sealed, staleList, inVault: p => sealed.some(f => sameFile(path.resolve(f.path), path.resolve(p))), stale: p => staleList.some(x => sameFile(path.resolve(x), path.resolve(p))) };
    }
    // GA6: a file right inside ~/.ssh is told by the same rule wherever it comes from (the scan or picked by hand).
    async function sshKindIn(p, homeDir) {
      const sshDir = path.join(homeDir, '.ssh');
      if (!sameFile(path.dirname(path.resolve(p)), path.resolve(sshDir))) return null;
      if (!(await continuity.chainFree(homeDir, sshDir))) return null;
      return sshKindOf(p, path.basename(p));
    }
    const SCAN_TIME_MS = 55000, SCAN_MAX_ENTRIES = 200000;
    handle('secretVaultScan', async () => {
      const engine = cloudBackupReady();
      if (vaultScanBusy) throw coded('JOB_BUSY', '이미 찾는 중입니다.');
      vaultScanBusy = true;
      try {
        const homeDir = os.homedir(), c = engine.config, rejected = [], found = [];
        let truncated = false;
        // CA7: the whole look ends before the window's 60-second wait does, and walks at most 200,000 entries over all
        // folders; what was found by then is answered, told as cut.
        const signal = AbortSignal.timeout(SCAN_TIME_MS);
        const marks = vaultMarksOf(c), sealed = marks.sealed;
        const take = async (p, kind) => {
          const r = await vaultFileCheck(p, homeDir);
          if (r.reason) { rejected.push({ name: path.basename(p), kind: toUiVaultKind(kind), reason: r.reason }); return; }
          found.push({ path: path.resolve(p), kind, size: r.st.size, mtime: new Date(r.st.mtimeMs).toISOString(), inVault: marks.inVault(p), stale: marks.stale(p) });
        };
        try {
          // ~/.ssh, right inside it (the folder itself no link).
          const sshDir = path.join(homeDir, '.ssh');
          if (await continuity.chainFree(homeDir, sshDir)) {
            for (const d of (await fs.readdir(sshDir, { withFileTypes: true }).catch(() => [])).sort((a, b) => a.name.localeCompare(b.name))) {
              if (signal.aborted) { truncated = true; break; }
              const p = path.join(sshDir, d.name);
              if (d.isSymbolicLink()) { rejected.push({ name: d.name, kind: null, reason: 'link' }); continue; }
              if (!d.isFile()) continue;
              const kind = await sshKindOf(p, d.name);
              if (kind) await take(p, kind);
            }
          }
          // `.env` files in the folders this PC backs up, by the continuity walk's rules and limits.
          const MAX_ENV = 200;
          let envCount = 0, entries = 0;
          for (const root of Array.isArray(c.sources) ? c.sources : []) {
            if (envCount >= MAX_ENV || entries >= SCAN_MAX_ENTRIES) { truncated = true; break; }
            if (typeof root !== 'string' || !path.isAbsolute(root) || !(await continuity.chainFree(root))) continue;
            const r = await continuity.walk(root, { maxDepth: 16, maxEntries: SCAN_MAX_ENTRIES - entries, signal,
              onDir: (_dir, names) => { entries += names.length; return true; },
              onFile: async abs => {
                if (!continuity.ENV_NAME.test(path.basename(abs))) return true;
                if (envCount >= MAX_ENV) { truncated = true; return false; }
                envCount++; await take(abs, 'env_file'); return true;
              } });
            if (r.truncated) truncated = true;
          }
        } catch (e) {
          if (e?.code !== 'CANCELED' || !signal.aborted) throw e;
          truncated = true;
        }
        // What the vault already holds, there or not any more.
        for (const f of sealed) {
          if (found.some(x => sameFile(x.path, path.resolve(f.path)))) continue;
          const st = await fs.lstat(f.path).catch(() => null);
          found.push({ path: path.resolve(f.path), kind: f.kind, size: Number.isSafeInteger(f.size) ? f.size : null, mtime: st ? new Date(st.mtimeMs).toISOString() : null, inVault: true, stale: !st || !st.isFile() || st.isSymbolicLink() || marks.stale(f.path) });
        }
        // A new scan: the files picked by hand stay, the rest is listed anew.
        for (const [id, cand] of vaultCandidates) if (!cand.picked) vaultCandidates.delete(id);
        const candidates = found.map(x => shownCandidate(addCandidate(x)));
        return { candidates, rejected, truncated };
      } finally { vaultScanBusy = false; }
    }, { lock: false, codes: true });
    handle('secretVaultPickFiles', async () => {
      const engine = cloudBackupReady();
      const picked = await dialog.showOpenDialog(null, { title: '금고에 넣을 비밀 파일 선택', properties: ['openFile', 'multiSelections'] });
      if (!picked || picked.canceled || !Array.isArray(picked.filePaths) || !picked.filePaths.length) throw coded('CANCELED', '파일 고르기를 그만두었습니다.');
      if (picked.filePaths.length > secretVault.LIMITS.maxFiles) throw coded('TOO_MANY', '한 번에 200개까지 고를 수 있습니다.');
      const homeDir = os.homedir(), accepted = [], rejected = [], marks = vaultMarksOf(engine.config);
      for (const p of picked.filePaths) {
        const isEnv = /^\.env(?:\..+)?$/i.test(path.basename(String(p)));
        const r = await vaultFileCheck(p, homeDir);
        const kind = isEnv ? 'env_file' : (!r.reason && await sshKindIn(p, homeDir)) || 'api_key_file';
        if (r.reason) { rejected.push({ name: path.basename(String(p)), kind: toUiVaultKind(kind), reason: r.reason }); continue; }
        accepted.push(shownCandidate(addCandidate({ path: path.resolve(p), kind, size: r.st.size, mtime: new Date(r.st.mtimeMs).toISOString(), inVault: marks.inVault(p), stale: marks.stale(p), picked: true })));
      }
      return { accepted, rejected };
    }, { lock: false, codes: true });
    handle('secretVaultEnable', async () => { await cloudBackupReady().enableSecretVault(); return state(); }, { codes: true });
    handle('secretVaultSeal', async (_context, input) => {
      const engine = cloudBackupReady();
      const v = inputOf(input, ['candidateIds', 'useSealedFiles', 'recoveryCode', 'draftId', 'allowRemoval']);
      if ((v.draftId === undefined) === (v.recoveryCode === undefined)) throw badInput();
      // The code first, before any file is read or any job begins (Fable P3-3).
      const code = v.draftId !== undefined ? draftFor(v.draftId, engine.config.repositoryId).code : typedCode(v.recoveryCode);
      let entries = [], rejected = [];
      if (v.useSealedFiles === true) {
        if (v.candidateIds !== undefined) throw badInput();
        const got = await secretVault.recollectSealedEntries(engine.config.lastSecretVault?.sealedFiles, { homeDir: os.homedir(), env: process.env });
        if (got.refused) {
          const e = got.refused.reason === 'ai_login_token' ? coded('AI_LOGIN_FORBIDDEN', '구독 로그인 파일은 금고에 저장할 수 없습니다.') : coded('AUTO_RESEAL_REFUSED', '금고에 넣었던 파일을 다시 읽지 못했습니다. 파일을 다시 골라 주세요.');
          e.details = { reason: got.refused.reason };
          throw e;
        }
        entries = got.entries;
      } else {
        if (v.useSealedFiles !== undefined && v.useSealedFiles !== false) throw badInput();
        if (!Array.isArray(v.candidateIds) || !v.candidateIds.length || v.candidateIds.length > secretVault.LIMITS.maxFiles || v.candidateIds.some(id => typeof id !== 'string' || id.length > 32)) throw badInput();
        const items = v.candidateIds.map(id => { const c = vaultCandidates.get(id); if (!c) throw badInput(); return { kind: c.kind, path: c.path }; });
        const got = await secretVault.collectSecretEntries({ items, homeDir: os.homedir(), env: process.env });
        entries = got.entries;
        rejected = got.rejected.map(r => ({ name: typeof r.path === 'string' ? path.basename(r.path) : null, kind: toUiVaultKind(r.kind), reason: r.reason }));
      }
      try {
        const deviceId = engine.config.host;
        if (typeof deviceId !== 'string' || !/^[a-z0-9]{12}$/.test(deviceId)) throw coded('NO_DEVICE', '이 PC의 기기 번호를 확인하지 못했습니다.');
        const last = await engine.storeSecretVault({ entries, recoveryCode: code, deviceId, allowRemoval: v.allowRemoval === true });
        if (v.draftId !== undefined && codeDraft?.draftId === v.draftId) setDraft(null);
        return { lastSecretVault: last, rejected, state: state() };
      } finally { for (const e of entries) if (Buffer.isBuffer(e.data)) e.data.fill(0); }
    }, { codes: true });
    handle('secretVaultSetAutoReseal', async (_context, enabled) => { await cloudBackupReady().setSecretVaultAutoReseal(Boolean(enabled)); return state(); }, { codes: true });
    handle('secretVaultMarkRotated', async () => { await cloudBackupReady().markSecretVaultKeysRotated(); return state(); }, { codes: true });
    handle('secretVaultList', () => {
      const engine = cloudConnected();
      if (jobsRunning()) throw jobBusy();
      return engine.listSecretVaultSnapshots({ timeoutMs: 45000 });
    }, { lock: true, codes: true, job: true });
    const uiInspect = info => ({ ...info, otherFiles: Array.isArray(info?.otherFiles) ? info.otherFiles.map(f => ({ ...f, kind: toUiVaultKind(f.kind) })) : info?.otherFiles });
    handle('secretVaultInspect', async (_context, input) => {
      const engine = cloudConnected();
      if (jobsRunning()) throw jobBusy();
      const v = inputOf(input, ['snapshotId', 'recoveryCode']);
      const code = typedCode(v.recoveryCode);
      const snap = await engine.readSecretVaultSnapshot(v.snapshotId, { timeoutMs: 45000 });
      const info = secretVault.inspectSecretVault(snap.text, { recoveryCode: code, repositoryId: engine.config.repositoryId });
      return { ...uiInspect(info), snapshotId: snap.id, deviceId: snap.deviceId, keyId: snap.keyId };
    }, { lock: true, codes: true, job: true });
    // A vault entry's place inside the picked safe folder (Fable 2차 P3-3): `mapped/<its path, drive letter as a folder>`;
    // an empty, `.`, `..`, `:` or control-character part is refused (null: not restored).
    function safeSubPath(pickedDir, relPath) {
      if (typeof relPath !== 'string' || !relPath) return null;
      const parts = relPath.replace(/^\/(?=[^/])/, '').split('/');
      if (parts.some(x => !x || x === '.' || x === '..' || x.includes(':') || x.includes('\\') || /[\u0000-\u001f\u007f]/.test(x))) return null;
      return path.join(pickedDir, 'mapped', ...parts);
    }
    // GA2: the folders under the picked safe folder are made one at a time, each one already there checked to be a real
    // folder (no link or junction) that really stays inside the picked one — never `mkdir -p` through a link.
    async function ensureSafeSubDir(pickedDir, targetDir) {
      const unsafe = () => coded('UNSAFE_KIT_PATH', '고른 안전 폴더 밖으로 이어지는 자리에는 쓰지 않습니다.');
      const base = path.resolve(pickedDir), target = path.resolve(targetDir);
      const realBase = await fs.realpath(base);
      const inside = (p, root) => {
        const rel = process.platform === 'win32' ? path.relative(root.toLowerCase(), p.toLowerCase()) : path.relative(root, p);
        return rel === '' || (!!rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
      };
      if (!inside(target, base)) throw unsafe();
      const parts = path.relative(base, target).split(path.sep).filter(Boolean);
      let cur = base;
      for (const part of parts) {
        cur = path.join(cur, part);
        let st = null;
        try { st = await fs.lstat(cur); } catch (e) { if (e.code !== 'ENOENT') throw e; }
        if (!st) {
          try { await fs.mkdir(cur); } catch (e) { if (e.code !== 'EEXIST') throw e; }
          st = await fs.lstat(cur);
        }
        if (st.isSymbolicLink() || !st.isDirectory()) throw unsafe();
        if (!inside(await fs.realpath(cur), realBase)) throw unsafe();
      }
    }
    // 「프로젝트 자리로」: an old path moves where the last move put its folder. `moveRes` is the last move's result, read
    // once per restore (move.result() probes the host for every root). 「원래 자리」 (mode 'original') puts the folder at
    // `destination`; 「새 폴더」 and 「OneDrive 빈 곳」 put it in `newFolder` (or the root marked newFolder); a folder not
    // moved ('skip' or any other mode) maps nothing.
    function movedPlaceOf(originalPath, moveRes) {
      if (typeof originalPath !== 'string') return null;
      const flavor = p => (/^[A-Za-z]:[\\/]|^\\\\/.test(p) ? path.win32 : path.posix);
      const absolute = p => typeof p === 'string' && p !== '' && path.isAbsolute(p);
      const destOf = f => {
        if (f.mode === 'original') return absolute(f.destination) ? f.destination : null;
        if (f.mode === 'newFolder' || f.mode === 'oneDriveGaps') {
          if (absolute(f.newFolder)) return f.newFolder;
          const root = Array.isArray(f.roots) ? f.roots.find(x => x && x.kind === 'newFolder' && absolute(x.path)) : null;
          return root ? root.path : null;
        }
        return null;
      };
      let best = null;
      for (const f of Array.isArray(moveRes?.folders) ? moveRes.folders : []) {
        if (!f || typeof f.original !== 'string') continue;
        const dest = destOf(f);
        if (!dest) continue;
        const P = flavor(f.original);
        if (flavor(originalPath) !== P) continue;
        const win = P === path.win32, a = P.resolve(f.original), b = P.resolve(originalPath);
        const rel = win ? P.relative(a.toLowerCase(), b.toLowerCase()) : P.relative(a, b);
        if (rel === '' || rel === '..' || rel.startsWith('..' + P.sep) || P.isAbsolute(rel)) continue;
        if (!best || a.length > best.a.length) best = { a, dest, rest: P.relative(a, b).split(P.sep) };
      }
      return best ? path.join(best.dest, ...best.rest) : null;
    }
    handle('secretVaultRestore', async (_context, input) => {
      cloudConnected();
      const v = inputOf(input, ['snapshotId', 'recoveryCode', 'reason', 'allowOnLost', 'targetMode', 'onlyRelPaths']);
      const reason = v.reason, allowOnLost = v.allowOnLost === true, targetMode = v.targetMode === undefined ? 'safe_folder' : v.targetMode;
      if (!['broken_or_replaced', 'lost_or_stolen'].includes(reason) || !['safe_folder', 'mapped_projects'].includes(targetMode) || (v.allowOnLost !== undefined && typeof v.allowOnLost !== 'boolean')) throw badInput();
      if (typeof v.snapshotId !== 'string' || !/^[a-f0-9]{64}$/.test(v.snapshotId)) throw badInput();
      // GB1: only the files named (those an earlier restore skipped), 1–500 of them.
      if (v.onlyRelPaths !== undefined && (!Array.isArray(v.onlyRelPaths) || !v.onlyRelPaths.length || v.onlyRelPaths.length > 500 || v.onlyRelPaths.some(x => typeof x !== 'string' || !x || x.length > 1024))) throw badInput();
      const only = v.onlyRelPaths === undefined ? {} : { onlyRelPaths: [...v.onlyRelPaths] };
      const code = typedCode(v.recoveryCode);
      // `job: true` lets this through the window's generic check so a running job is told by its code; it is checked
      // here before the dialog, and again under the lock.
      if (jobsRunning()) throw jobBusy();
      const writes = !(reason === 'lost_or_stolen' && !allowOnLost);
      let pickedDir = null;
      if (writes && targetMode === 'safe_folder') {
        const picked = await folder('비밀 열쇠를 꺼낼 별도 안전 폴더 선택');
        if (!picked) throw coded('CANCELED', '꺼내기를 그만두었습니다.');
        pickedDir = path.resolve(picked[0]);
      }
      if (!(await engineLock())) throw runActive();
      try {
        if (jobsRunning()) throw jobBusy();
        const engine = cloudConnected(), repositoryId = engine.config.repositoryId;
        const backupSources = [...(engine.config.sources || []), ...(engine.config.nextSources || [])];
        if (pickedDir) {
          await recoveryCode.assertSafeKitPath(pickedDir, { backupSources, homeDir: os.homedir(), strictSyncRoots: true });
          profiles.assertOutput(pickedDir);
        }
        const result = await engine.operation('vault-restore', async () => {
          const snap = await engine.readSecretVaultSnapshot(v.snapshotId, { timeoutMs: 45000 });
          if (!writes) return secretVault.restoreSecretVault(snap.text, { recoveryCode: code, repositoryId, reason, allowOnLost: false, homeDir: os.homedir() });
          const common = { recoveryCode: code, repositoryId, reason, allowOnLost, strictSyncRoots: true, backupSources, ...only };
          if (targetMode === 'safe_folder') {
            return secretVault.restoreSecretVault(snap.text, { ...common, homeDir: pickedDir, mapPath: async (_original, entry) => {
              const dst = safeSubPath(pickedDir, entry?.relPath);
              if (!dst) return null;
              await recoveryCode.assertNoLinks(pickedDir);
              await ensureSafeSubDir(pickedDir, path.dirname(dst));
              return dst;
            } });
          }
          const moveRes = await move.result().catch(() => null);
          return secretVault.restoreSecretVault(snap.text, { ...common, homeDir: os.homedir(), mapPath: original => movedPlaceOf(original, moveRes) });
        });
        const out = { ...result };
        if (Array.isArray(result?.results)) out.results = result.results.map(r => ({ ...r, kind: toUiVaultKind(r.kind) }));
        if (result?.inspect) out.inspect = uiInspect(result.inspect);
        return out;
      } finally { engineUnlock(); }
    }, { lock: false, codes: true, job: true });
    // 토큰 제외 이어 하기(3.2): beside the window, one at a time, its lists kept here (nothing secret, the bytes dropped at once).
    const LIST_MAX = 200;
    function continuityRoots() {
      const c = profiles.engines.b2.config, out = [];
      for (const p of [...(c?.sources || []), ...(c?.nextSources || [])]) if (typeof p === 'string' && path.isAbsolute(p) && !out.some(q => sameFile(q, p))) out.push(p);
      return out;
    }
    handle('continuityStart', () => {
      if (continuityJob.status === 'running') return continuitySummary();
      if (closing || ending) throw jobBusy();
      const abort = new AbortController(), signal = abort.signal;
      continuityAbort = abort;
      continuityJob = { status: 'running', stage: 'env', startedAt: new Date().toISOString(), at: null, error: null, result: null };
      push();
      const stage = name => { if (continuityAbort === abort) { continuityJob = { ...continuityJob, stage: name }; push(); } };
      void (async () => {
        const homeDir = os.homedir(), roots = continuityRoots();
        try {
          const env = await continuity.collectEnvChecklist(roots, { signal });
          stage('ai');
          const ai = await continuity.collectAiKnowledge({ homeDir, signal });
          for (const x of [...ai.memories, ...ai.skills]) { if (Buffer.isBuffer(x.data)) x.data.fill(0); delete x.data; }
          stage('sessions');
          const sessions = await continuity.planRecentAiSessions({ homeDir, signal });
          stage('git');
          const git = await continuity.collectGitContinuity(roots, { signal });
          const result = {
            counts: { envFiles: env.files.length, envKeys: env.files.reduce((n, f) => n + f.keys.length, 0), memories: ai.memories.length, skills: ai.skills.length,
              skillsWithHooks: ai.skills.filter(x => x.hasHooks).length, sessions: sessions.files.length, sessionBytes: sessions.totalBytes,
              excludedSecrets: sessions.excludedSecrets + ai.left.filter(x => x.reason === 'secret-looking').length, gitRepos: git.repos.length, gitDirty: git.repos.reduce((n, r) => n + r.dirty.length + (r.dirtyCut || 0), 0) },
            env: env.files.slice(0, LIST_MAX).map(f => ({ path: f.path, keys: [...f.keys], ...(f.skipped ? { skipped: f.skipped } : {}), ...(f.dialectConflict ? { dialectConflict: true } : {}) })),
            memories: ai.memories.slice(0, LIST_MAX).map(m => ({ project: m.project, name: m.name, relPath: m.relPath, size: m.size, originalProjectPath: m.originalProjectPath ?? null, projectPathConflict: m.projectPathConflict === true })),
            skills: ai.skills.slice(0, LIST_MAX).map(x => ({ root: x.root, relPath: x.relPath, sideRelPath: x.sideRelPath, size: x.size, hasHooks: x.hasHooks === true })),
            sessions: sessions.files.slice(0, LIST_MAX).map(f => ({ relPath: f.relPath, size: f.size, mtime: f.mtime })),
            git: git.repos.slice(0, LIST_MAX).map(r => ({ path: r.path, branch: r.branch ?? null, detached: r.detached === true, remotes: Array.isArray(r.remotes) ? r.remotes.map(x => ({ name: x.name, url: x.url ?? null })) : [], dirty: r.dirty.length + (r.dirtyCut || 0), statusError: r.statusError || null, trackedScanSkipped: r.trackedScanSkipped ?? null, stagedError: r.stagedError ?? null })),
            truncated: { env: env.truncated || env.files.length > LIST_MAX, ai: ai.truncated, sessions: sessions.truncated, git: git.truncated || git.repos.length > LIST_MAX },
          };
          if (continuityAbort === abort) continuityJob = { ...continuityJob, status: 'done', stage: null, at: new Date().toISOString(), result };
        } catch (e) {
          const canceledNow = e?.code === 'CANCELED' || signal.aborted;
          if (continuityAbort === abort) continuityJob = { ...continuityJob, status: canceledNow ? 'canceled' : 'failed', stage: null, at: new Date().toISOString(), error: canceledNow ? 'CANCELED' : CODE.test(e?.code || '') ? e.code : 'CONTINUITY_FAILED', result: null };
        } finally {
          if (continuityAbort === abort) { continuityAbort = null; if (!closing) push(); }
        }
      })();
      return continuitySummary();
    }, { read: true, codes: true });
    handle('continuityCancel', () => { continuityAbort?.abort(); return continuitySummary(); }, { read: true });
    handle('continuityState', () => ({ ...continuityJob }), { read: true });

  profiles.on('state',push); recovery.on('state',push);
  // No backup timer here any more: Windows Task Scheduler starts the runs (STAGE1_DESIGN.md
  // 4.1 · 4.2). The account-recovery check runs only while this window holds the engine
  // lock, so it never writes settings under a scheduled run (review N5).
  clearInterval(recovery.timer);
  async function recoveryTick() {
    if (closing || recovery.busy) return;
    let held = false;
    try { held = await engineLock(); if (held) { await recovery.tick(); await solioStatus(); } } catch { /* next minute */ } finally { if (held) engineUnlock(); }
  }
  // The account's look each hour while this window is open, and the envelope read back once a day (4.5). It writes the
  // engine's settings (moved, pins), so it runs under the engine lock like the recovery check.
  let accountAt = 0, recheckAt = 0;
  async function accountTick() {
    // Each minute while a restore holds this PC, so the hold goes soon after the restore ends.
    if (closing || dialogBusy || Date.now() - accountAt < (account.holding() ? 60000 : 3600000)) return;
    let held = false;
    try {
      held = await engineLock(); if (!held) return;
      accountAt = Date.now();
      const recheck = Date.now() - recheckAt >= 86400000;
      await account.refresh({ recheck });
      if (recheck) recheckAt = Date.now();
    } catch { /* the next hour */ } finally { if (held) engineUnlock(); push(); }
  }
  async function refreshRun() {
    if (closing) return;
    const next = await host('run.progress', []).catch(() => null);
    if (JSON.stringify(next ?? null) === JSON.stringify(runProgress)) return;
    const ended = !!runProgress && !next;
    runProgress = next ?? null;
    // A run that just ended wrote new settings; read them (writes are atomic, no lock needed).
    if (ended && lockUsers === 0 && !jobsRunning()) await reloadSettings().catch(() => {});
    push();
  }
  const timers = [setInterval(() => void recoveryTick(), 60000), setInterval(() => void refreshRun(), 5000), setInterval(() => void accountTick(), 60000)];
  for (const t of timers) t.unref?.();
  // 솔리오가 남긴 「보호 시작」 이어 하기(`setup`, 4.13): 창이 떠 있는 동안 2초마다 요청 폴더를 본다. 다른 요청(지금 백업 · 공간
  // 설정 · 고르기)은 쉼 판단이 드는 회차 실행기의 몫이라 남겨 둔다. 요청은 엔진 잠금을 쥐고 차지한다.
  // 엔진 창이 맡는 요청은 setup과 확인을 넘지 못한 것(거절만 하면 된다)이다. 회차 실행기 몫만 있으면 잠금을 쥐지 않는다. 그래야
  // 요청 작업이 띄운 회차가 이 창의 잠금에 막혀 「바쁨」으로 끝나지 않는다(카본 끝판 CB2).
  const windowWants = c => !c.ok || c.value.kind === 'setup';
  // The pass going now, one at a time: the end waits for it before it answers, so the worker never stops in the middle of a
  // claim (Fable 설계 검토 끝의setup요청 D2).
  let solioPass = null;
  function solioTick() {
    if (!solioPass) solioPass = solioOnce().finally(() => { solioPass = null; });
    return solioPass;
  }
  async function solioOnce() {
    // An ending host leaves a setup request for the host SYNK 솔리오 starts next: taken here, it would be marked done and
    // kept in this worker's memory only (Fable 설계 검토 호스트끝 F2)
    if (closing || ending || dialogBusy) return;
    let held = false;
    try {
      if (!(await solioFiles.pending(windowWants))) return;
      held = await engineLock(); if (!held || ending) return;
      await solioFiles.ready(); await solioFiles.sweep();
      // The end may begin while the folder is readied and swept: look again, and per request before it is claimed and again
      // just before the claim (a request not wanted stays in the folder for the next host). One already being claimed as
      // the end began is answered 「interrupted」, never kept in memory as done: the person presses again (SOLIO_ONE_CLIENT.md
      // 2.1 한계, GPT -r4 GA2 · -r5 GA1, Fable 설계 검토 끝의setup요청 「나」).
      if (ending) return;
      const done = await solioFiles.process({ wants: c => !ending && windowWants(c), handle: async req => {
        if (ending) return { result: 'failed', reason: 'interrupted' };
        const c = profiles.engines.b2.config;
        if (c?.movedTo) return { result: 'rejected', reason: 'moved' };
        // 이미 보호를 시작한 PC는 버린다. 옮겨 오기만 한 PC(복구 전용)는 「보호 시작」만 받는다.
        if (c?.repositoryId && (req.mode === 'move' || (c.mode === 'backup' && !c.readOnly))) return { result: 'rejected', reason: 'set-up' };
        solioSetup = { mode: req.mode, hint: req.hint, at: new Date(req.at).toISOString() };
        return { result: 'done' };
      } });
      if (done.length) await push();
    } catch { /* 다음 차례 */ } finally { if (held) engineUnlock(); }
  }
  const solioTimer = setInterval(() => void solioTick(), 2000); solioTimer.unref?.(); timers.push(solioTimer);
  void solioTick();
  void recoveryTick(); void refreshRun(); void accountTick();
  let startupRefresh = null;
  // The window's end: the continuity scan stops, the code shown, the kit picked and the candidates are forgotten.
  function forgetVaultWork() { continuityAbort?.abort(); clearCodeMemory(); vaultCandidates.clear(); }
  // 첫 보호 범위 찾기(4.17): 보호를 시작하기 전이면 창이 열릴 때 뒤에서 찾는다. find()는 곧바로 onChange → push()를 불러 위의 선언
  // (runProgress · solioRun 따위)에 닿으므로, 모든 선언이 끝난 여기서 띄운다. 앞에서 띄우던 판은 시험 모드가 아닌 모든 새 PC에서
  // 워커 시작이 실패했다(TDZ, CI 45481198341 · 45491962318의 BOOT). CI의 시험 판(SWB_TEST)은 시험이 고른 폴더로 시작하므로 저절로
  // 찾지 않는다(「다시 찾기」로는 찾는다)
  if (!testMode && !protectedHere() && range.stale()) void range.find();
  return {
    state,
    async call(name,args) {
      if (!Object.hasOwn(contract,name) || !handlers.has(name)) throw new Error('INVALID_METHOD');
      if(name==='getState') {
        startupRefresh ||= host('startup.read',[]).then(value=>{launchAtLogin=value===true;return true;},()=>false).finally(()=>{startupRefresh=null;});
        if (!await startupRefresh) return {ok:false,error:'앱 내부 연결에 문제가 생겼습니다. 앱을 다시 실행해 주세요.',code:'STARTUP_READ_FAILED'};
      }
      return handlers.get(name)(...args);
    },
    // The host's end (`$ending`): the timers stop, so no setup request, account look or recovery check is taken up any more;
    // a Google sign-in waiting for the browser ends (a code already received is still exchanged and saved); the first range's
    // finding stops. A setup pass going is waited for before the answer. Jobs, a reinstall and calls already going finish;
    // the host waits for them within its limits.
    async ending() { if(ending||closing)return;ending=true;forgetVaultWork();firstBackupEnd.abort();for(const t of timers)clearInterval(t);clearInterval(recommended.timer);try{account.cancelSignIn();}catch{}try{recovery.auth?.cancel?.();}catch{}await range.stop().catch(()=>{});await solioPass?.catch(()=>{}); },
    takeFirstBackupHandoff() {
      const engines = Object.values(profiles.engines);
      const runNow = engines.some(engine => engine.firstBackupHandedOff);
      for (const engine of engines) engine.firstBackupHandedOff = false;
      return { runNow };
    },
    async stop() { if(closing)return;closing=true;forgetVaultWork();for(const t of timers)clearInterval(t);await range.stop();await recommended.stop();await Promise.all([recovery.stop(),profiles.stop()]);await lockCall('engine.unlock').catch(()=>{}); },
    active:()=>profiles.active()||!!recommended.engine?.config?.automatic||recommended.busy, busy:()=>profiles.busy()||recommended.busy,
    // The in-process worker tests reach the parts they stand in for (test mode only; never reached over the pipe).
    ...(testMode ? { internals: { profiles, account, recovery, move, range, vaultMemory: () => ({ draft: codeDraft, kit: kitStash, draftTimer: Boolean(draftTimer), kitTimer: Boolean(kitTimer) }), pendingKit: () => ({ record: pendingKitRecord, timer: Boolean(pendingKitTimer) }), expireDraftIn: ms => { if (codeDraft) setDraft({ ...codeDraft, expiresAt: Date.now() + ms }); } } } : {})
  };
}
module.exports={createApplication,moveInput:{moveChoices,writerChoices},vaultInput:{toUiVaultKind,computeRecoveryKitStatus}};
