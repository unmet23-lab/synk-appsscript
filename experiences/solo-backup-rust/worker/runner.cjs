'use strict';
// Scheduled-run mode of the worker (STAGE1_DESIGN.md 4.2). The Rust run executable
// (WorkBackupRun.exe) starts the worker with SWB_MODE=run: only the profile engines
// are opened — no timers, no dialogs, no Google recovery service, no recommended
// backup — and a single `$run` frame does one run and returns its result.
// Every app method stays unavailable in this mode (dispatcher.cjs).
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const engineRoot = process.env.SWB_ENGINE_ROOT || path.resolve(__dirname, '../engine');
const { Profiles, appFolders } = require(path.join(engineRoot, 'src/profiles.cjs'));
const { ProvisionClient } = require(path.join(engineRoot, 'src/provision-client.cjs'));
const { applyStatus, telemetryRun, APP_VERSION } = require(path.join(engineRoot, 'src/account.cjs'));
const kits = require(path.join(engineRoot, 'src/move-kit.cjs'));
const solio = require(path.join(engineRoot, 'src/solio.cjs'));

// `network`: 손님이 쉬도록 고른 Wi-Fi(4.14 「쉬는 회선」). `request`: 솔리오가 깨운 요청 작업(4.13).
const SKIP = new Set(['battery', 'saver', 'metered', 'network']);
const TRIGGERS = new Set(['hourly', 'logon', 'wake', 'unlock', 'manual', 'request', 'test']);

// The provisioning server's measurement queue (서버API.md 「측정 받는 꼴」): runs not sent yet, 7 days and 200 at most.
const QUEUE = 'telemetry-queue.json', WEEK = 7 * 86400000, QUEUE_MAX = 200, SERVER_MS = 20000;
// 옮겨 오기 꾸러미 (4.6): once a day; the last one's program list stays beside it for a day winget cannot answer.
const KIT_DAY = 86400000, KIT_LAST = 'movekit-last.json';
const bounded = (promise, ms) => Promise.race([promise, new Promise((_, no) => { const t = setTimeout(() => no(Object.assign(new Error('TIMEOUT'), { code: 'NETWORK' })), ms); t.unref?.(); })]);

// The daily 옮겨 오기 꾸러미 (4.6 「옮겨 오기 꾸러미」): after a cloud backup that ran, where this PC's folders are, its
// programs and the 4.6b settings files go into the repository as this device's own small snapshot (tag movekit —
// cleanup keeps the newest). A run that rested, a moved seat, a restore and a test run make none, and a kit that
// fails is not the run's failure: the next run tries again. `dir` is the local folder that keeps the last program list.
async function dailyKit({ engine, host, dir, resticPath, result, now = Date.now() }) {
  const c = engine?.config;
  if (!c?.repositoryId || c.mode !== 'backup' || c.readOnly || c.movedTo || c.serverRestore || engine.accountHold || !['complete', 'partial'].includes(result?.outcome)) return false;
  if (now - (Date.parse(c.moveKit?.at) || 0) < KIT_DAY) return false;
  const last = path.join(dir, KIT_LAST);
  let previous = null;
  try { const v = JSON.parse(await fs.readFile(last, 'utf8')); if (Array.isArray(v?.programs?.winget)) previous = { programs: { winget: v.programs.winget } }; } catch { /* none yet */ }
  const inventory = path.join(path.dirname(resticPath), 'WorkBackupInventory.exe');
  const inventoryExe = await fs.access(inventory).then(() => inventory, () => null);
  const text = await kits.buildKit({ host, inventoryExe, previous, now: new Date(now) });
  await kits.storeKit(engine, text, { host: engine.hostName });
  const kit = JSON.parse(text);
  // The screen's 「앱 설정 N개」 line (4.6 검토 M16): how many apps' settings the kit carries, and which were too big.
  engine.config.moveKit = { at: kit.createdAt, apps: kit.apps.length, tooBig: kit.tooBig.slice(0, 50) };
  await engine.save();
  const tmp = `${last}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify({ createdAt: kit.createdAt, programs: { winget: kit.programs.winget } })); await fs.rename(tmp, last);
  return true;
}

// `server` and `restic`: a test's stand-ins for the provisioning client (null: none) and the restic runs.
async function createRunner({ host, root, workRoot = null, resticPath, publish = () => {}, server: given, restic = null, serverMs = SERVER_MS }) {
  const secretStore = {
    encrypt: async value => Buffer.from(await host('secret.encrypt', [value]), 'base64'),
    decrypt: async bytes => host('secret.decrypt', [bytes.toString('base64')])
  };
  const profiles = new Profiles({ root, workRoot, resticPath, secretStore, oddWalkHost: host, protectedPaths: appFolders(root), ...(restic ? { runner: restic } : {}) });
  await profiles.open();
  // progress.json for the window: job kind, stage and percent per profile — no
  // paths or settings leave the worker in run mode.
  const progress = () => ({ profiles: Object.fromEntries(Object.entries(profiles.engines).map(([name, e]) =>
    [name, e.job ? { kind: e.job.kind, stage: e.job.stage, percent: e.job.percent } : null])) });
  profiles.on('state', () => { publish(progress()); void status(false); });
  // 솔리오 상태 파일(4.13): 작업이 도는 동안(5초에 한 번까지)과 회차가 끝날 때 쓴다. 쓰지 못해도 회차는 그대로다.
  const files = new solio.SolioFiles({ root });
  // `freeing`: 공간 비우기 2판이 도는 동안(SPACE_DESIGN.md 12.3-4) — 상태 파일의 작업 단계가 `free`(「비우는 중」)다.
  let startup = null, statusChain = Promise.resolve(), freeing = false;
  function status(force) {
    statusChain = statusChain.then(async () => {
      const value = solio.statusOf({ state: profiles.engines.b2.getState(), version: APP_VERSION, startupRegistered: startup,
        ledger: await solio.readJson(path.join(root, 'notify.json')), update: await solio.readJson(path.join(root, 'update.json')),
        spaceFree: await solio.spaceFreeOf(root), freeing });
      await files.writeStatus(value, { force });
    }).catch(() => {});
    return statusChain;
  }
  // This PC's device of the account, when it was provisioned (device.bin). No Google sign-in is made in a run: the
  // device token reads the status and sends the measurements (4.5 「토큰마다 할 수 있는 일」).
  async function connect() {
    if (given !== undefined) return given;
    const dir = path.join(root, 'device');
    try { await fs.access(path.join(dir, 'device.bin')); } catch { return null; }
    try { const p = new ProvisionClient({ dir, secretStore, auth: null }); await p.open(); return p.state().connected ? p : null; } catch { return null; }
  }
  const ownCloud = server => { const c = profiles.engines.b2?.config; return !!server && !!c?.repositoryId && c.host === server.state().deviceId; };
  let server = null, measured = null;
  async function report() {
    // Runs queued by earlier runs go too, when this one has none of its own.
    if (!ownCloud(server)) return;
    const item = measured && telemetryRun({ ...measured, maxRssKb: process.resourceUsage().maxRSS, cpuMs: Math.round((process.cpuUsage(measured.cpu).user + process.cpuUsage(measured.cpu).system) / 1000) });
    measured = null;
    const file = path.join(root, QUEUE), now = Date.now();
    let runs = [];
    try { const v = JSON.parse(await fs.readFile(file, 'utf8')); if (Array.isArray(v?.runs)) runs = v.runs; } catch { /* none yet */ }
    runs = [...runs, ...(item ? [item] : [])].filter(r => r && Number.isSafeInteger(r.startedAt) && now - r.startedAt < WEEK).slice(-QUEUE_MAX);
    const keep = async list => { const tmp = `${file}.${process.pid}.tmp`; await fs.writeFile(tmp, JSON.stringify({ runs: list })); await fs.rename(tmp, file); };
    if (!runs.length) return fs.rm(file, { force: true }).catch(() => {});
    await keep(runs).catch(() => {});
    // The same run sent again is counted once by the server, so a lost answer only costs a resend.
    try { await bounded(server.telemetry({ env: { appVersion: APP_VERSION, ...(process.platform === 'win32' ? { windows: os.release() } : {}), standby: 'unknown' }, runs }), serverMs); await fs.rm(file, { force: true }); }
    catch { /* kept for the next run */ }
  }
  let running = false, closing = false, stopped = null;
  return {
    async runOnce(input) {
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('RUN_INPUT');
      const trigger = TRIGGERS.has(input.trigger) ? input.trigger : null;
      if (!trigger) throw Error('RUN_TRIGGER');
      const skipCloud = input.skipCloud == null ? null : SKIP.has(input.skipCloud) ? input.skipCloud : null;
      if (input.skipCloud != null && !skipCloud) throw Error('RUN_SKIP');
      // 계기와 상관없이 본 쉼 판단: 요청으로 온 「지금 백업」은 화면에서 누른 것과 달리 이것을 지킨다(4.13).
      // `rest`를 주지 않은 호출은 `skipCloud`를 쉼 판단으로 쓴다(카본 끝판 CC5).
      const rest = input.rest == null ? skipCloud : SKIP.has(input.rest) ? input.rest : null;
      if (input.rest != null && !rest) throw Error('RUN_SKIP');
      if (running || closing) throw Error('RUN_BUSY');
      running = true;
      let ended = false;
      try {
        // 작업 스케줄러 등록 여부를 먼저 읽는다. 회차가 도는 동안 쓰는 상태 파일도 그 값을 쓴다(카본 끝판 CC1).
        startup = await host('startup.read', []).then(v => typeof v === 'boolean' ? v : null, () => null);
        const startedAt = Date.now(), cpu = process.cpuUsage();
        // The server status first (4.5): a seat that moved, a restore running or waiting, an account over its limit,
        // the snapshot a reading PC copies. Offline or slow, the run goes on with what it last knew.
        server = await connect();
        // Only an answer that came in time is applied: a late one must not change the settings under the run (GPT
        // workbackup-runstatus GA2).
        if (server && trigger !== 'test') {
          let status = null;
          try { status = await bounded(server.status(), serverMs); } catch { /* last known state */ }
          if (status) await applyStatus(profiles.engines.b2, status, server.state().deviceId).catch(() => {});
        }
        // A run started by the person ("지금 백업") is the only forced one; the
        // scheduler never forces.
        const results = await profiles.runOnce({ skipCloud, force: trigger === 'manual' });
        // 솔리오의 요청(4.13): 어느 계기로 돌든 백업 뒤에 요청 폴더를 읽는다. 요청 처리가 실패해도 회차 결과는 그대로다.
        let requests = [];
        if (trigger !== 'test' || input.requests === true) {
          try {
            // 공간 비우기 2판: 확인 · 지우기는 실행기(host `space.free` · `space.resume`)가 한다. 모든 프로필의 백업 폴더를 넘겨
            // 겹치는 자리를 건드리지 않게 한다(넘기기만 하고 적지 않는다).
            const folders = Object.values(profiles.engines).flatMap(e => Array.isArray(e.config?.sources) ? e.config.sources : []);
            const r = await solio.runRequests({ files, engine: profiles.engines.b2, root, rest, result: results.b2, driveSize: solio.driveSize, host, folders,
              onFree: async on => { freeing = on; await status(true); } });
            requests = r.done;
            if (r.forced) results.b2 = r.forced;
          } catch { requests = [{ kind: 'all', result: 'failed', reason: 'error' }]; }
        }
        if (ownCloud(server) && results.b2) measured = { trigger, startedAt, result: results.b2, skipCloud, cpu, fill: null };
        if (trigger !== 'test') await dailyKit({ engine: profiles.engines.b2, host, dir: workRoot || root, resticPath, result: results.b2 }).catch(() => {});
        // When each profile last backed up — a partial snapshot counts — as a time only: the run executable judges
        // 「사흘 넘게」 from it (2.2).
        for (const [name, engine] of Object.entries(profiles.engines)) {
          const at = Math.max(Date.parse(engine.config?.lastBackup?.at) || 0, Date.parse(engine.config?.lastPartial?.at) || 0);
          if (results[name] && at > 0) results[name].lastBackupMs = at;
          if (results[name] && engine.config?.automatic) results[name].automatic = true;
        }
        // maxRSS is this worker's peak working set in KB (the T7 measure, 4.3).
        startup = await host('startup.read', []).then(v => typeof v === 'boolean' ? v : null, () => null);
        await status(true); ended = true;
        return { trigger, skipCloud, profiles: results, requests, worker: { maxRssKb: process.resourceUsage().maxRSS } };
      } finally {
        // 도중에 끝나도(예외) 마지막 상태를 남긴다. 진행 중이라는 상태가 파일에 남지 않게(카본 끝판 CC3).
        if (!ended) await status(true);
        running = false;
      }
    },
    // The fill after a partial run (4.2 「도우미」): the run executable passes the links the helper made to each drive's
    // shadow copy — none when it could not — and each profile whose newest partial snapshot is due fills from them.
    // A profile not due is left out; one whose fill fails says so without a message (paths stay in the worker).
    async fillOnce(input) {
      if (!input || typeof input !== 'object' || Array.isArray(input) || !Array.isArray(input.links)) throw Error('FILL_INPUT');
      if (running || closing) throw Error('RUN_BUSY');
      running = true;
      try {
        const results = {};
        for (const [name, engine] of Object.entries(profiles.engines)) {
          if (!engine.fillDue()) continue;
          try { results[name] = await engine.fillNow({ links: input.links }); }
          catch (e) { results[name] = { outcome: 'failed', reason: e.message === 'FILL_INPUT' ? 'input' : 'fill' }; }
        }
        if (measured && results.b2) measured.fill = results.b2;
        return { profiles: results };
      } finally { await status(true); running = false; }
    },
    // Every caller waits for the same stop, so a second $shutdown cannot exit before the first has saved (review E1).
    // The run's measurement is queued, and the queue sent, before the worker ends (4.9 · 5.5).
    stop() { if (!stopped) { closing = true; stopped = profiles.stop().then(() => status(true)).then(() => report().catch(() => {})); } return stopped; }
  };
}
module.exports = { createRunner, dailyKit };
