'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { resultRows } = require('./lib/게시성과연결');
const { verifyDependencies } = require('./lib/sns-publisher');
const { inspectEpisode } = require('./lib/릴스DM후보');
const { readHistory } = require('./lib/릴스DM등록이력');
const { preparePlan } = require('./lib/릴스DM계획');

const repoRoot = path.resolve(__dirname, '..');
const secureRoot = path.join(os.homedir(), 'SYNK_보안');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

function openRequests(file, write) {
  if (!write && !fs.existsSync(file)) return null;
  if (write) fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file, { readOnly: !write });
  db.exec('PRAGMA busy_timeout=15000');
  if (write) db.exec(`PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS requests (
      post TEXT PRIMARY KEY, episode TEXT NOT NULL, item TEXT NOT NULL, fingerprint TEXT NOT NULL,
      card TEXT NOT NULL, notified INTEGER NOT NULL DEFAULT 0, UNIQUE(episode,item)
    )`);
  return db;
}

function fingerprint(candidate) {
  const { account, postId, videoHash, keyword, resources, draft } = candidate;
  const data = [account, postId, videoHash, keyword, resources, draft.title, draft.caption, draft.dm];
  const stable = (_, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value;
  return createHash('sha256').update(JSON.stringify(data, stable)).digest('hex');
}

function requestFor(db, candidate, history, options) {
  const { episode, itemId, account, postId, url, keyword, resources } = candidate;
  const summary = { episode, itemId, account, postId, url, keyword, resources };
  const digest = fingerprint(candidate);
  const existing = db?.prepare('SELECT * FROM requests WHERE post=? OR (episode=? AND item=?)').all(postId, episode, itemId) || [];
  if (existing.length) {
    const row = existing[0];
    if (existing.length !== 1 || row.episode !== episode || row.item !== itemId || row.post !== postId || row.fingerprint !== digest) {
      return { ...summary, state: 'needs_reconciliation', reason: '준비한 요청과 게시물 또는 원고가 달라졌습니다.' };
    }
    const card = JSON.parse(row.card);
    if (!fs.existsSync(card.planFile)) return { ...summary, state: 'needs_reconciliation', reason: '기존 요청의 계획 파일을 확인해 주세요.' };
    const prior = history(candidate);
    if (prior && prior.state !== 'previously_prepared') return { ...summary, ...prior };
    const bytes = fs.readFileSync(card.planFile);
    if (createHash('sha256').update(bytes).digest('hex') !== card.planHash ||
        ((!row.notified || !options.write) && verifyDependencies(JSON.parse(bytes).items[0]).length)) {
      return { ...summary, state: 'needs_reconciliation', reason: '준비 당시의 계획과 현재 파일을 대조해 주세요.' };
    }
    return { ...card, state: 'previously_prepared', awaitingNotice: !row.notified };
  }
  const prior = history(candidate);
  if (prior) return { ...summary, ...prior };
  if (!candidate.videoFile) return { ...summary, state: 'needs_reconciliation', reason: '게시 지문과 대조할 영상 파일을 확인해 주세요.' };
  if (!options.write) return { ...summary, state: 'eligible' };
  fs.mkdirSync(options.bundleRoot, { recursive: true, mode: 0o700 });
  // The existing publisher binds approval and registration to this absolute path.
  const directory = fs.mkdtempSync(path.join(options.bundleRoot, 'plan-'));
  let planFile;
  try {
    planFile = preparePlan(options.repo, directory, candidate);
  } catch (error) {
    // Discard only the unpublished scratch folder this invocation just created.
    if (path.dirname(fs.realpathSync(directory)) === fs.realpathSync(options.bundleRoot)) {
      fs.rmSync(directory, { recursive: true, force: true });
    }
    throw error;
  }
  const bytes = fs.readFileSync(planFile);
  const planHash = createHash('sha256').update(bytes).digest('hex');
  const { dm } = JSON.parse(bytes).items[0];
  const card = { ...summary, title: dm.title, message: dm.message, publicReply: dm.public_reply_text || null,
    duration: dm.duration_mode, endsAt: dm.ends_at, planFile, planHash, observedAt: candidate.observedAt };
  db.prepare('INSERT INTO requests(post,episode,item,fingerprint,card) VALUES(?,?,?,?,?)')
    .run(postId, episode, itemId, digest, JSON.stringify(card));
  return { ...card, state: 'prepared', awaitingNotice: true };
}

function evaluate(db, candidate, history, options) {
  if (!options.write) return requestFor(db, candidate, history, options);
  // A process exit rolls back the claim. A partial bundle has no approval and is never reused.
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = requestFor(db, candidate, history, options);
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function run({
  repo = repoRoot, episodes, since, write = false,
  requestFile = path.join(secureRoot, '릴스DM승인요청', '요청.sqlite'),
  registrationRoot = path.join(secureRoot, 'sns-dm-publications'),
  bundleRoot = path.join(repo, '.tmp', '릴스DM승인요청'), historyFor,
} = {}) {
  const root = path.join(repo, 'docs', '마케팅');
  const selected = episodes?.length ? episodes : fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name);
  if (selected.some(name => !name || /[\\/:]/.test(name) || name === '.' || name === '..')) throw Error('편 폴더 이름을 확인해 주세요.');
  if (since != null && !Number.isFinite(Date.parse(since))) throw Error('시작 시각을 확인해 주세요.');
  const start = since == null ? -Infinity : Date.parse(since);
  const issues = [], candidates = [], results = [];
  for (const episode of new Set(selected)) {
    try {
      const receipt = path.join(root, episode, '게시', '게시결과.json');
      if (!fs.existsSync(receipt)) continue;
      // A scheduled timestamp can bring an incomplete receipt to our attention.
      // Only inspectEpisode's confirmed observation may produce a request.
      const recent = resultRows(readJson(receipt)).some(row => row?.상태 === '게시됨' &&
        (row.플랫폼 === 'instagram' || String(row.계정).endsWith('-instagram')) &&
        [row.게시관측시각, row.시각, row.기록시각].some(time => Date.parse(time) >= start));
      if (!recent && since != null) continue;
      const inspected = inspectEpisode(repo, episode);
      candidates.push(...inspected.candidates.filter(c => Date.parse(c.observedAt) >= start && Date.parse(c.observedAt) <= Date.now()));
      issues.push(...inspected.issues);
    } catch (error) { issues.push({ episode, reason: error.message }); }
  }
  const db = openRequests(requestFile, write);
  try {
    const knownPlans = db?.prepare('SELECT card FROM requests').all().map(row => JSON.parse(row.card).planFile) || [];
    const history = candidates.length ? (historyFor || readHistory(repo, registrationRoot, knownPlans)) : null;
    for (const candidate of candidates) {
      if (candidates.some(other => other !== candidate && (other.postId === candidate.postId ||
          (other.episode === candidate.episode && other.itemId === candidate.itemId)))) {
        issues.push({ episode: candidate.episode, reason: '같은 릴스 또는 같은 원고를 가리키는 게시 기록이 여럿입니다.' });
        continue;
      }
      try { results.push(evaluate(db, candidate, history, { repo, write, bundleRoot })); }
      catch (error) { issues.push({ episode: candidate.episode, reason: error.message }); }
    }
  } finally { db?.close(); }
  return { prepared: results.filter(result => result.state === 'prepared'),
    awaitingNotice: results.filter(result => result.awaitingNotice), results, issues };
}

function acknowledge(post, planHash, requestFile = path.join(secureRoot, '릴스DM승인요청', '요청.sqlite')) {
  if (!/^[\w-]{1,100}$/.test(post) || !/^[a-f0-9]{64}$/.test(planHash)) throw Error('게시물과 요청 지문을 확인해 주세요.');
  if (!fs.existsSync(requestFile)) throw Error('준비한 요청을 찾을 수 없습니다.');
  const db = openRequests(requestFile, true);
  try {
    const row = db.prepare('SELECT card FROM requests WHERE post=?').get(post);
    if (!row || JSON.parse(row.card).planHash !== planHash) throw Error('이 게시물의 요청 지문과 다릅니다.');
    db.prepare('UPDATE requests SET notified=1 WHERE post=?').run(post);
  } finally { db.close(); }
}

function main(args) {
  const [mode, ...rest] = args;
  if (mode === '--안내확인' && rest.length === 2) return acknowledge(rest[0], rest[1]);
  if (!['--점검', '--준비'].includes(mode)) throw Error('--점검 또는 --준비를 지정해 주세요.');
  const episodes = [];
  let since;
  for (let i = 0; i < rest.length; i += 2) {
    const flag = rest[i], value = rest[i + 1];
    if (!value || value.startsWith('--')) throw Error('옵션 값을 확인해 주세요.');
    if (flag === '--편') episodes.push(value);
    else if (flag === '--시작' && since == null && /(?:Z|[+-]\d\d:\d\d)$/.test(value)) since = value;
    else throw Error('사용법: --점검 [--편 <이름>] 또는 --준비 --시작 <시간대 있는 시각>');
  }
  if (mode === '--준비' && !since) throw Error('자동화를 시작한 시각을 지정해 주세요.');
  const report = run({ episodes, since, write: mode === '--준비' });
  console.log(JSON.stringify(report, null, 2));
  if (report.issues.length) process.exitCode = 2;
}

if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { run, acknowledge };
