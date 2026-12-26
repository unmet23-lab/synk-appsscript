'use strict';
// Every evening the company server sends what customers would lose to storage outside Google, with restic (README 「구글 밖 사본」).
// Google holds the server, the hourly copies of its disks and the Drive copies, so one closed account could take them all.
// Two repositories, so that one can be seen to stop while the other goes on: `server` (the recovery archive, the files beside
// its databases, the Google documents) and `supabase` (the database, its files, the key that opens its vault). The storage key
// cannot delete: what restic removes there is only hidden, for 30 days.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { spawn } = require('node:child_process'), { Readable } = require('node:stream'), { pipeline } = require('node:stream/promises');
const { drive, oauth, storageIdentity, STORAGE_LIST_SQL, storageToBackup } = require('./backup.cjs');

const HOST = 'synk-company', REPOSITORIES = ['server', 'supabase'], DAY = 86400000;
// The rows of these two run logs are most of what Supabase sends, and nobody needs them back (evening-db.py).
const RUN_LOGS = ['cron.job_run_details', 'ops.cron_runs'];
// A database in use cannot be copied as a file: the archive holds a consistent copy of both. Drafts of requests nobody sent
// are promised to be gone in 14 days. The last one is a cache.
const LEFT_OUT = ['company.sqlite*', 'messenger/messenger.sqlite*', 'pulse-request-media', 'ws-bundle-cache'];
const EXTENSION = { document: 'docx', sheet: 'xlsx' };

const need = (ok, code) => { if (!ok) throw Error(code); };
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
function write(file, value) { fs.writeFileSync(`${file}.part`, JSON.stringify(value), { mode: 0o600 }); fs.renameSync(`${file}.part`, file); }
/** Keeps what was asked for as a file and tells what arrived. */
async function keep(answer, file) {
  need(answer.ok, `HTTP_${answer.status}`);
  const md5 = crypto.createHash('md5'), sha256 = crypto.createHash('sha256'); let bytes = 0;
  await pipeline(Readable.fromWeb(answer.body), async function* (source) { for await (const part of source) { md5.update(part); sha256.update(part); bytes += part.length; yield part; } }, fs.createWriteStream(file, { mode: 0o600 }));
  return { bytes, md5: md5.digest(), sha256: sha256.digest('hex') };
}

/** Runs a program to its end. What it says can quote data, so that goes to a file only root reads, and only `code` is told. */
const runner = log => (command, args, { code, env, to = 'pipe' }) => new Promise((resolve, reject) => {
  const child = spawn(command, args, { stdio: ['ignore', to, log], env: { ...process.env, ...env } }), said = [];
  child.stdout?.on('data', bytes => said.push(bytes));
  child.on('error', () => reject(Error(code)));
  child.on('close', status => status === 0 ? resolve(Buffer.concat(said).toString('utf8')) : reject(Error(`${code}_${status}`)));
});

/** One try at an evening: every part by its name, and what keeps a repository in order. */
function evening({ conf, state, here, units, python, restic, run }) {
  const config = read(path.join(conf, 'config.json')), secrets = read(path.join(conf, 'credentials.json')), place = read(path.join(conf, 'offsite.json'));
  const pg = path.join(here, 'pg-client.py'), login = ['-h', config.dbHost, '-p', '5432', '-U', config.dbUser, '-d', 'postgres', '-w'];
  const google = (credentials, email) => drive(oauth(credentials, email, config.restrictedClientId));
  const empty = name => { const folder = path.join(state, name); fs.rmSync(folder, { recursive: true, force: true }); fs.mkdirSync(folder, { mode: 0o700 }); return folder; };

  const repository = (name, args, options) => run(restic, args, { code: 'RESTIC', ...options, env: {
    RESTIC_REPOSITORY: `${place.base}/${name}`, RESTIC_PASSWORD: place.passwords[name], RESTIC_CACHE_DIR: path.join(state, 'cache'),
    AWS_ACCESS_KEY_ID: place.id, AWS_SECRET_ACCESS_KEY: place.key, AWS_DEFAULT_REGION: place.region } });
  const send = async (name, tag, ...what) => {
    const said = await repository(name, ['backup', '--quiet', '--json', '--no-scan', '--host', HOST, '--tag', tag, ...what]);
    const { total_bytes_processed: bytes, data_added_packed: added } = JSON.parse(said.trim().split('\n').at(-1));
    return { bytes, added };
  };

  let found; // it takes half a minute to read the newest archive's lists, and three parts ask for them
  const sources = async () => found ??= JSON.parse(await run(python, ['-I', path.join(here, 'company-sources.py')], { code: 'SOURCES' }));

  const parts = {
    // Only a twentieth of an archive is new each night, which restic can tell only when it is not compressed: 1.9 GB become 0.1.
    // One older than 36 hours stops here (company-sources.py), and gzip's own check stops a damaged one.
    async archive() {
      const { path: file } = (await sources()).archives[0];
      return send('server', 'archive', '--stdin-filename', path.basename(file, '.gz'), '--stdin-from-command', '--', 'gzip', '-dc', file);
    },
    async files() {
      const data = path.dirname(path.dirname((await sources()).registryPath)), change = path.join(data, 'media-cloud-switch.json');
      const sent = await send('server', 'files', ...LEFT_OUT.map(name => `--exclude=${path.join(data, name)}`), data, conf, here, units);
      need(!fs.existsSync(change) || read(change).mode !== 'evict', 'FILMS_LEAVE_THE_DISK'); // from then on some are only in Google's bucket
      return sent;
    },
    async documents() {
      const { registryPath, activeConnectionId, files } = await sources(), { connections } = read(registryPath), folder = empty('documents'), open = {};
      const from = id => open[id] ??= (async () => { const { credentials, email } = connections.find(one => one.id === id), account = google(credentials, email); await account.identity(); return account; })();
      const active = await from(activeConnectionId);
      for (const { id, role, exportMime } of read(path.join(conf, 'native.json')))
        await keep(await active.req(`files/${id}/export?mimeType=${encodeURIComponent(exportMime)}`), path.join(folder, `${role}.${EXTENSION[exportMime.split('.').at(-1)]}`));
      for (const { fileId, connectionId, remoteId, md5 } of files) {
        const came = await keep(await (await from(connectionId)).req(`files/${remoteId}?alt=media`), path.join(folder, `attachment-${fileId}`));
        need(came.md5.toString('hex') === md5, 'ATTACHMENT_CHANGED');
      }
      return send('server', 'documents', folder); // only when every one of them came
    },
    async database() {
      const sent = await send('supabase', 'database', '--stdin-filename', 'supabase.dump', '--stdin-from-command', '--',
        python, '-I', pg, 'pg_dump', ...login, '-Fc', '-Z', '0', ...RUN_LOGS.map(table => `--exclude-table-data=${table}`));
      const back = path.join(state, 'back.dump'), file = fs.openSync(back, 'w', 0o600); // it counts once it has come back and opens
      try {
        await repository('supabase', ['dump', '--host', HOST, '--tag', 'database', 'latest', '/supabase.dump'], { to: file });
        await run(python, ['-I', pg, 'pg_restore', '-f', '/dev/null', back], { code: 'DATABASE_COPY_BROKEN' });
        const tables = (await run(python, ['-I', pg, 'pg_restore', '-l', back], { code: 'DATABASE_COPY_BROKEN' })).split(' TABLE DATA ').length - 1;
        need(tables >= 50, 'DATABASE_COPY_INVALID');
        return { ...sent, tables };
      } finally { fs.closeSync(file); fs.rmSync(back, { force: true }); }
    },
    // What customers put in Supabase's own storage stays here between evenings, so that only new files are fetched: the free plan sends 5 GB a month.
    async storage() {
      const folder = path.join(state, 'storage'), index = path.join(folder, 'index.json');
      fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
      const had = new Set((fs.existsSync(index) ? read(index) : []).map(one => JSON.stringify(one)));
      const listed = storageToBackup(JSON.parse(await run(python, ['-I', pg, 'psql', ...login, '-X', '-q', '-At', '-c', STORAGE_LIST_SQL], { code: 'STORAGE_LIST' })));
      const objects = listed.map(one => ({ ...one, file: crypto.createHash('sha256').update(`${one.bucket_id}/${one.name}`).digest('hex') })); // customers choose the names
      for (const one of objects) {
        const file = path.join(folder, one.file);
        if (had.has(JSON.stringify(one)) && fs.existsSync(file)) continue;
        const answer = await fetch(`https://${config.dbRef}.supabase.co/storage/v1/object/authenticated/${`${one.bucket_id}/${one.name}`.split('/').map(encodeURIComponent).join('/')}`,
          { headers: { Authorization: `Bearer ${secrets.storageKey}`, apikey: secrets.storageKey }, signal: AbortSignal.timeout(1800000) });
        const came = await keep(answer, `${file}.part`);
        storageIdentity(one, answer.headers.get('etag'), { bytes: came.bytes, md5b64: came.md5.toString('base64') });
        fs.renameSync(`${file}.part`, file); // a file under its own name is always a whole one
      }
      const kept = new Set(['index.json', ...objects.map(one => one.file)]);
      for (const name of fs.readdirSync(folder)) if (!kept.has(name)) fs.rmSync(path.join(folder, name));
      write(index, objects);
      return { ...await send('supabase', 'storage', folder), objects: objects.length }; // an empty list goes too, so that a deleted file ages out
    },
    async vault() {
      const from = google(secrets.drive77, '77yuhbs@gmail.com'), folder = empty('vault');
      for (const { driveFileId, sha256, path: name } of read(path.join(conf, 'vault-key-dependency.json')).remote) {
        const came = await keep(await from.req(`files/${driveFileId}?alt=media`), path.join(folder, path.basename(name)));
        need(came.sha256 === sha256, 'VAULT_KEY_CHANGED');
      }
      return send('supabase', 'vault', folder);
    },
  };
  return { parts,
    /** Frees the lock of a run that was cut off. One in use stays. */
    unlock: name => repository(name, ['unlock', '--quiet']),
    /** 50 days here, 7 until the next time, 30 hidden and a day or two there: what a customer deletes is gone within 90. */
    async tidy(name, week) {
      await repository(name, ['forget', '--quiet', '--group-by', 'tags', '--keep-within', '50d', '--prune', '--max-unused', '0']);
      await repository(name, ['check', '--quiet', `--read-data-subset=${week % 8 + 1}/8`]); // in eight weeks everything has been read back once
      return {};
    } };
}

/** The event the morning backup's alert policy mails. The policy's text names the morning's files, so the error names ours. */
async function report(failed, at) {
  const project = 'synk-bake-unmet27';
  const ask = async (url, options) => { const answer = await fetch(url, { ...options, signal: AbortSignal.timeout(30000) }); need(answer.ok, 'REPORT_REFUSED'); return answer.json(); };
  const { access_token: token } = await ask('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', { headers: { 'Metadata-Flavor': 'Google' } });
  const error = `OFFSITE ${Object.entries(failed).map(([name, code]) => `${name} ${code}`).join(', ')} (see offsite/state.json and synk-server-backup-offsite.service)`;
  await ask('https://logging.googleapis.com/v2/entries:write', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({
    logName: `projects/${project}/logs/synk_server_backup`, resource: { type: 'global', labels: { project_id: project } },
    entries: [{ severity: 'ERROR', jsonPayload: { event: 'SYNK_SERVER_BACKUP_FAILED', role: 'company', error, runId: `offsite-${at.toISOString().slice(0, 10)}`, occurredAt: at.toISOString() } }] }) });
}

async function main({ conf = '/etc/synk-server-backup', state = '/var/lib/synk-server-backup/offsite', here = __dirname, units = '/etc/systemd/system',
  python = '/usr/bin/python3', restic = path.join(__dirname, 'bin/restic'), run, sleep = ms => new Promise(done => setTimeout(done, ms)), now = Date.now } = {}) {
  fs.mkdirSync(state, { recursive: true, mode: 0o700 });
  const started = new Date(now()), done = {}, failed = {}, stateFile = path.join(state, 'state.json');
  run ??= runner(fs.openSync(path.join(state, 'last.log'), 'w', 0o600));
  const tidied = { ...(fs.existsSync(stateFile) ? read(stateFile).tidied : {}) };
  for (const minutes of [0, 10, 60]) { // a short fault of a network must not cost the evening
    await sleep(minutes * 60000);
    const { parts, unlock, tidy } = evening({ conf, state, here, units, python, restic, run }), jobs = { ...parts };
    for (const name of REPOSITORIES) {
      await unlock(name).catch(() => {}); // when it cannot, the parts say why
      if (started - (tidied[name] ?? 0) > 6.5 * DAY) jobs[`tidy-${name}`] = async () => { await tidy(name, Math.floor(started / DAY / 7)); tidied[name] = started.getTime(); return {}; };
    }
    for (const [name, job] of Object.entries(jobs)) {
      if (name in done) continue;
      const began = now();
      try { done[name] = { ...await job(), seconds: Math.round((now() - began) / 1000) }; delete failed[name]; }
      catch (error) { failed[name] = /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'FAILED'; } // any other text can quote data
    }
    if (!Object.keys(failed).length) break;
  }
  const bad = Object.keys(failed).length > 0;
  console.log(JSON.stringify({ done, failed }));
  try { write(stateFile, { status: bad ? 'failed' : 'success', startedAt: started, completedAt: new Date(now()), done, failed, tidied }); }
  finally { if (bad) await report(failed, started); } // a full disk must not keep the failure from being mailed
  return bad ? 1 : 0;
}

module.exports = { main, runner, LEFT_OUT, RUN_LOGS };
if (require.main === module) main().then(code => { process.exitCode = code; }, () => { console.error('OFFSITE_FAILED'); process.exitCode = 1; });
