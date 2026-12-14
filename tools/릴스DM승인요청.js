'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { resultRows } = require('./lib/게시성과연결');
const { verifyDependencies, resultFileFor } = require('./lib/sns-publisher');
const { inspectEpisode } = require('./lib/릴스DM후보');
const { readHistory } = require('./lib/릴스DM등록이력');
const { preparePlan } = require('./lib/릴스DM계획');

const repoRoot = path.resolve(__dirname, '..');
const secureRoot = path.join(os.homedir(), 'SYNK_보안');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

const 기본요청파일 = () => path.join(secureRoot, '릴스DM승인요청', '요청.sqlite');
const 스키마판 = 4;
// exec_status 전이: open → executing(실행 클레임) → committing(approvePlan 직전) → applied(등록 · 흔적 기록 뒤). executing은 open으로 되돌릴 수 있고, committing은 외부 쓰기 진입 전 승인 기록이 없을 때만 open으로 되돌린다(GA3 r2)
const 실행상태들 = ['open', 'executing', 'committing', 'applied'];
const 실행임대ms = 15 * 60 * 1000;
const 기본등록뿌리 = () => path.join(secureRoot, 'sns-dm-publications');

/** GA3 — 그 계획 · 항목의 Talk 등록이 실제로 끝났는가(status.json state=registered + journal.json stage=complete) */
function 등록완료인가(registrationRoot, planFile, itemId) {
  if (!registrationRoot || typeof planFile !== 'string' || typeof itemId !== 'string') return false;
  try {
    const prefix = registrationPrefix(registrationRoot, planFile, itemId);
    return readJson(prefix + '.status.json')?.state === 'registered' && readJson(prefix + '.journal.json')?.stage === 'complete';
  } catch { return false; }
}

function 트랜잭션(db, action) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = action();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* 이미 끝남 */ }
    throw error;
  }
}

const 열이름들 = (db, table) => new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name));

const 등록코드식 = /^D\d{4,}$/;
const 게시물주소ID = (url) => { try { return /\/(?:p|reels?)\/([\w-]{1,100})(?:[/?#]|$)/.exec(new URL(String(url)).pathname + '/')?.[1] || null; } catch { return null; } };

/**
 * GA8(r2) — 그 게시물의 편 게시결과.json(판 · 추가게시 행의 후속 칸)에 DM 등록 완료 흔적이 있는가. 저장소는 주어진 repo와 계획 파일의
 * 위쪽 폴더들 가운데 docs/마케팅/<편>/게시/게시결과.json이 있는 곳을 쓴다. Talk 상태에 등록 코드가 있으면 같은 코드의 흔적만 인정한다.
 */
function 게시결과흔적있음(card, row, repo, registrationRoot) {
  const episode = typeof card?.episode === 'string' ? card.episode : row.episode;
  const postId = typeof card?.postId === 'string' ? card.postId : row.post;
  if (typeof episode !== 'string' || !episode || /[\\/:]/.test(episode) || episode === '.' || episode === '..') return false;
  if (typeof postId !== 'string' || !postId) return false;
  let code = null;
  try { const c = readJson(registrationPrefix(registrationRoot, card.planFile, row.item) + '.status.json')?.routing_code; if (등록코드식.test(String(c || ''))) code = c; } catch { /* 코드 없이 흔적만 본다 */ }
  const 뿌리들 = [];
  if (repo) 뿌리들.push(path.resolve(repo));
  for (let cur = path.dirname(path.resolve(card.planFile)); ; cur = path.dirname(cur)) {
    뿌리들.push(cur);
    if (path.dirname(cur) === cur) break;
  }
  for (const 뿌리 of 뿌리들) {
    const 파일 = path.join(뿌리, 'docs', '마케팅', episode, '게시', '게시결과.json');
    if (!fs.existsSync(파일)) continue;
    let 결과;
    try { 결과 = readJson(파일); } catch { return false; }
    const 행들 = [...(Array.isArray(결과?.판) ? 결과.판 : []), ...(Array.isArray(결과?.추가게시) ? 결과.추가게시 : [])]
      .filter(r => r && (typeof card.account !== 'string' || r.계정 === card.account) && 게시물주소ID(r.주소) === postId);
    return 행들.some(r => Array.isArray(r.후속) && r.후속.some(x => typeof x === 'string' && /DM 등록 완료: D\d{4,}\b/.test(x)
      && (!code || new RegExp(`\\b${code}\\b`).test(x))));
  }
  return false;
}

/**
 * GA2 · GA8(r2) — 이전 판정 근거를 BEGIN IMMEDIATE 잠금 안에서 지금 행으로 읽는다(잠금 전에 읽으면 그 사이 v3가 끝낸 applied를 committing으로 되돌린다).
 * applied는 Talk 등록 완료(status.json state=registered + journal.json stage=complete)와 그 게시물의 게시결과.json 등록 흔적이 모두 있어야 한다.
 */
function 근거모으기(db, registrationRoot, repo) {
  const 미리 = new Map();
  if (!열이름들(db, 'requests').size) return 미리;
  for (const row of db.prepare('SELECT post, episode, item, card FROM requests').all()) {
    let started = null, registered = false;
    try {
      const card = JSON.parse(row.card);
      if (typeof card.planFile === 'string' && path.isAbsolute(card.planFile)) {
        const 톡완료 = 등록완료인가(registrationRoot, card.planFile, row.item);
        registered = 톡완료 && 게시결과흔적있음(card, row, repo, registrationRoot);
        const 톡흔적 = registrationRoot && ['.status.json', '.journal.json', '.lock']
          .some(suffix => fs.existsSync(registrationPrefix(registrationRoot, card.planFile, row.item) + suffix));
        if (registered) started = 'applied';
        else if (톡흔적 || fs.existsSync(resultFileFor(card.planFile))) started = 'committing';
        else if (fs.existsSync(card.planFile) && (readJson(card.planFile).items || []).some(item => item?.approval != null)) started = 'committing';
      }
    } catch { /* 읽을 수 없으면 open으로 두고 다른 검사가 막는다(applied 행은 근거가 없어 committing으로 보정된다) */ }
    미리.set(row.post, { card: row.card, started, registered });
  }
  return 미리;
}

/**
 * N1 · N2 · N4 · N5 — 요청 장부 스키마를 user_version으로 한 번만 올린다. 동시 프로세스가 같은 열을 두 번 더하지 않게 BEGIN IMMEDIATE 안에서
 * user_version을 다시 보고 고친다. GA2 · GA8(r2) — 백필 · 보정 근거도 같은 잠금 안에서 지금 행으로 읽고 판정한다.
 */
function migrate(db, registrationRoot = 기본등록뿌리(), repo = repoRoot) {
  if (db.prepare('PRAGMA user_version').get().user_version >= 스키마판) return;
  트랜잭션(db, () => {
    const 판 = db.prepare('PRAGMA user_version').get().user_version;
    if (판 >= 스키마판) return;
    const 미리 = 근거모으기(db, registrationRoot, repo);
    if (판 < 2) 판2로(db, 미리);
    // GB3 — 구버전 --준비가 plan_hash 없이 INSERT해도 카드의 planHash로 곧바로 채운다
    db.exec(`CREATE TRIGGER IF NOT EXISTS requests_fill_plan_hash_insert
      AFTER INSERT ON requests
      WHEN NEW.plan_hash = '' AND json_valid(NEW.card) AND json_type(NEW.card, '$.planHash') = 'text'
      BEGIN
        UPDATE requests SET plan_hash = json_extract(NEW.card, '$.planHash') WHERE post = NEW.post AND plan_hash = '';
      END`);
    db.prepare(`UPDATE requests SET plan_hash = json_extract(card, '$.planHash')
      WHERE plan_hash = '' AND exec_status = 'open' AND json_valid(card) AND json_type(card, '$.planHash') = 'text'`).run();
    // GA3 — v2 · v3가 게시 영수증만 보고 applied로 찍은 행은 실제 Talk 등록 완료 + 게시결과 흔적이 없으면 committing으로 바로잡는다
    if (판 >= 2) {
      const 보정 = db.prepare("UPDATE requests SET exec_status='committing' WHERE post=? AND exec_status='applied'");
      for (const row of db.prepare("SELECT post FROM requests WHERE exec_status='applied'").all()) {
        if (!미리.get(row.post)?.registered) 보정.run(row.post);
      }
    }
    db.exec(`PRAGMA user_version = ${스키마판}`);
  });
}

function 판2로(db, 미리) {
  db.exec(`CREATE TABLE IF NOT EXISTS requests (
    post TEXT PRIMARY KEY, episode TEXT NOT NULL, item TEXT NOT NULL, fingerprint TEXT NOT NULL,
    card TEXT NOT NULL, notified INTEGER NOT NULL DEFAULT 0, UNIQUE(episode,item)
  )`);
  const 열 = 열이름들(db, 'requests');
  if (!열.has('plan_hash')) db.exec("ALTER TABLE requests ADD COLUMN plan_hash TEXT NOT NULL DEFAULT ''");
  if (!열.has('exec_status')) db.exec("ALTER TABLE requests ADD COLUMN exec_status TEXT NOT NULL DEFAULT 'open'");
  if (!열.has('exec_token')) db.exec('ALTER TABLE requests ADD COLUMN exec_token TEXT');
  if (!열.has('claimed_at')) db.exec('ALTER TABLE requests ADD COLUMN claimed_at INTEGER');
  const 고침 = db.prepare('UPDATE requests SET plan_hash=?, exec_status=? WHERE post=?');
  for (const row of db.prepare('SELECT post, card, plan_hash, exec_status FROM requests').all()) {
    let planHash = row.plan_hash;
    try { const v = JSON.parse(row.card).planHash; if (!planHash && /^[a-f0-9]{64}$/.test(v)) planHash = v; } catch { /* 빈 값 그대로 — CAS가 맞는 행을 못 찾아 멈춘다 */ }
    const 앞 = 미리.get(row.post);
    const status = row.exec_status === 'open' && 앞 && 앞.card === row.card && 앞.started ? 앞.started
      : 실행상태들.includes(row.exec_status) ? row.exec_status : 'open';
    고침.run(planHash || '', status, row.post);
  }
  db.exec(`CREATE TABLE IF NOT EXISTS folder_failures (
    key TEXT PRIMARY KEY, code TEXT NOT NULL, fail_count INTEGER NOT NULL DEFAULT 1, last_failed_at INTEGER NOT NULL
  )`);
  // N4 — 실행을 시작한 행은 옛 코드나 다른 경로가 카드 · 지문 · 계획 지문을 바꾸거나 지울 수 없다(상태 전이 칸만 바꿀 수 있다)
  db.exec(`CREATE TRIGGER IF NOT EXISTS requests_locked_update BEFORE UPDATE ON requests
    WHEN OLD.exec_status <> 'open' AND (NEW.card <> OLD.card OR NEW.fingerprint <> OLD.fingerprint OR NEW.plan_hash <> OLD.plan_hash)
    BEGIN SELECT RAISE(ABORT, 'REQUEST_LOCKED'); END`);
  db.exec(`CREATE TRIGGER IF NOT EXISTS requests_locked_delete BEFORE DELETE ON requests
    WHEN OLD.exec_status <> 'open'
    BEGIN SELECT RAISE(ABORT, 'REQUEST_LOCKED'); END`);
}

// GB3 — plan_hash가 빈 옛 행은 카드의 planHash를 그 행의 계획 지문으로 인정한다(트리거 · 백필이 못 채운 행도 같은 판정)
const 계획지문SQL = "COALESCE(NULLIF(plan_hash, ''), CASE WHEN json_valid(card) AND json_type(card, '$.planHash') = 'text' THEN json_extract(card, '$.planHash') END, '')";

function openRequests(file, write, { registrationRoot, repo } = {}) {
  if (!write && !fs.existsSync(file)) return null;
  if (write) fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file, { readOnly: !write });
  try {
    db.exec('PRAGMA busy_timeout=15000');
    if (write) {
      db.exec('PRAGMA synchronous=FULL');
      migrate(db, registrationRoot || 기본등록뿌리(), repo || repoRoot);
    }
  } catch (error) { db.close(); throw error; }
  return db;
}

function fingerprint(candidate) {
  const { account, postId, videoHash, keyword, resources, draft } = candidate;
  const data = [account, postId, videoHash, keyword, resources, draft.title, draft.caption, draft.dm];
  const stable = (_, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value;
  return createHash('sha256').update(JSON.stringify(data, stable)).digest('hex');
}

// 기존 sns-dm-registration.js가 계획 경로 · 항목으로 고르는 비공개 상태 · 저널 · 잠금 파일 접두어
function registrationPrefix(root, planFile, itemId) {
  const key = createHash('sha256').update(JSON.stringify({ itemId, planFile: path.resolve(planFile) })).digest('hex');
  return path.join(root, key);
}

/**
 * GB7 — 기존 요청의 계획이 아직 한 번도 실행되지 않았는가(승인 기록 · 게시 영수증 · Talk 상태 · 저널 · 잠금이 모두 없다).
 * 이때만 원고가 바뀐 요청을 새 계획으로 바꿔 다시 승인받을 수 있다.
 */
function unappliedPlan(card, itemId, registrationRoot) {
  if (!card || typeof card.planFile !== 'string' || !path.isAbsolute(card.planFile) || !registrationRoot) return false;
  const prefix = registrationPrefix(registrationRoot, card.planFile, itemId);
  if (['.status.json', '.journal.json', '.lock'].some(suffix => fs.existsSync(prefix + suffix))) return false;
  if (fs.existsSync(resultFileFor(card.planFile))) return false;
  if (!fs.existsSync(card.planFile)) return true;
  try {
    const plan = readJson(card.planFile);
    return Array.isArray(plan.items) && plan.items.every(item => item?.approval == null);
  } catch { return false; }
}

function prepareCard(db, candidate, summary, options) {
  fs.mkdirSync(options.bundleRoot, { recursive: true, mode: 0o700 });
  // The existing publisher binds approval and registration to this absolute path.
  const directory = fs.mkdtempSync(path.join(options.bundleRoot, 'plan-'));
  let planFile;
  try {
    planFile = preparePlan(options.repo, directory, candidate, { mediaFallbackRoot: options.mediaFallbackRoot });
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
  return { ...summary, title: dm.title, message: dm.message, publicReply: dm.public_reply_text || null,
    duration: dm.duration_mode, endsAt: dm.ends_at, planFile, planHash, observedAt: candidate.observedAt };
}

// N6 — Windows는 대소문자를 가리지 않으므로 소문자로 비교한다. 없는 파일은 가장 가까운 있는 상위 폴더의 실경로에 나머지를 붙여 본다
function realish(p) {
  let rest = [], cur = path.resolve(p);
  for (;;) {
    try {
      const real = path.join(fs.realpathSync.native(cur), ...rest.reverse());
      return process.platform === 'win32' ? real.toLowerCase() : real;
    } catch {
      const parent = path.dirname(cur);
      if (parent === cur) { const r = path.resolve(p); return process.platform === 'win32' ? r.toLowerCase() : r; }
      rest.push(path.basename(cur));
      cur = parent;
    }
  }
}

/** GA1 · GA8 — 카드의 계획 파일이 지금 이 사본의 계획 묶음 폴더(bundleRoot) 안쪽인가(실경로 + Windows 소문자 비교) */
function inBundleRoot(planFile, bundleRoot) {
  if (typeof planFile !== 'string' || !path.isAbsolute(planFile) || typeof bundleRoot !== 'string' || !bundleRoot) return false;
  const relative = path.relative(realish(bundleRoot), realish(planFile));
  return Boolean(relative) && !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep);
}

function discardPlan(planFile, bundleRoot) {
  try {
    const directory = path.dirname(planFile);
    if (path.dirname(fs.realpathSync(directory)) === fs.realpathSync(bundleRoot)) fs.rmSync(directory, { recursive: true, force: true });
  } catch { /* 지우지 못한 준비 폴더는 승인 기록이 없어 다시 쓰이지 않는다 */ }
}

function requestFor(db, candidate, history, options) {
  const { episode, itemId, account, postId, url, keyword, resources } = candidate;
  const summary = { episode, itemId, account, postId, url, keyword, resources };
  const digest = fingerprint(candidate);
  const existing = db?.prepare('SELECT * FROM requests WHERE post=? OR (episode=? AND item=?)').all(postId, episode, itemId) || [];
  if (existing.length) {
    const row = existing[0];
    // GB5 · CB1 — 외부 쓰기 전(executing)에 멈춰 임대가 지난 행은 open으로 거둔다(committing · applied는 절대 거두지 않는다)
    const now = options.now ?? Date.now(), leaseMs = options.leaseMs ?? 실행임대ms;
    if (row.exec_status === 'executing' && row.claimed_at != null && row.claimed_at + leaseMs <= now) {
      if (options.write) {
        // CA3 — 실제로 한 행을 거두었을 때만 open으로 본다. 그 사이 다른 실행이 잡았으면 실행을 시작한 요청으로 멈춘다
        const reclaimed = db.prepare("UPDATE requests SET exec_status='open', exec_token=NULL, claimed_at=NULL WHERE post=? AND exec_status='executing' AND claimed_at=?")
          .run(row.post, row.claimed_at).changes;
        if (reclaimed !== 1) return { ...summary, state: 'needs_reconciliation', reason: '이미 실행을 시작한 요청입니다.' };
      }
      row.exec_status = 'open';
    }
    const samePost = existing.length === 1 && row.episode === episode && row.item === itemId && row.post === postId;
    if (samePost && row.fingerprint !== digest && options.allowUnappliedRefresh) {
      // GB7 — 승인 전 초안 수정: 이전 계획이 Talk을 한 번도 부르지 않았고, 실제 이력에도 그 계획 말고는 등록 · 대조 흔적이 없을 때만
      // 같은 행을 새 원고의 계획으로 바꿔 새 승인 버튼을 보낸다. 이전 승인 카드는 요청 장부의 계획 지문이 달라져 실행되지 않는다.
      let card = null;
      try { card = JSON.parse(row.card); } catch { /* 아래에서 대조 필요 */ }
      if (!card || typeof card !== 'object') {
        return { ...summary, state: 'needs_reconciliation', reason: '준비한 요청의 기록을 읽을 수 없습니다.' };
      }
      // GA1 · GA8 · N6 — 다른 사본(운영 사본 ↔ 공용 작업본)이 준비한 요청은 이 사본이 바꾸지 않는다
      if (!inBundleRoot(card.planFile, options.bundleRoot)) {
        return { ...summary, state: 'needs_reconciliation', reason: '다른 작업 사본에서 준비한 요청입니다.' };
      }
      // GA2 · GA13 — 실행을 시작한(executing · committing · applied) 요청은 바꾸지 않는다. 정확성의 단일 심판은 requests.exec_status다
      if ((row.exec_status ?? 'open') !== 'open') {
        return { ...summary, state: 'needs_reconciliation', reason: '이미 실행을 시작한 요청입니다.' };
      }
      const prior = unappliedPlan(card, itemId, options.registrationRoot) ? history(candidate) : undefined;
      // GA2 — 바뀐 원고의 자료 폴더를 기존 등록본이 쓰고 있으면 교체하지 않고 폴더 점유로 알린다(자동화 A단계가 전용 폴더를 다시 준비한다)
      if (prior?.state === 'resource_folder_in_use') return { ...summary, ...prior };
      // GA6 — 이력 판정이 「이 요청의 옛 계획이 원고와만 다르다(미실행 · 등록 흔적 없음)」일 때만 바꾼다
      const onlyOldPlan = prior === null || (prior?.state === 'needs_reconciliation' && prior.replaceableDraftMismatch === true
        && typeof prior.planFile === 'string' && path.resolve(prior.planFile) === path.resolve(card.planFile));
      if (prior !== undefined && onlyOldPlan && candidate.videoFile) {
        if (!options.write) return { ...summary, state: 'eligible_refresh', previousPlanFile: card.planFile };
        const next = prepareCard(db, candidate, summary, options);
        const changed = db.prepare("UPDATE requests SET fingerprint=?, plan_hash=?, card=?, notified=0 WHERE post=? AND episode=? AND item=? AND exec_status='open'")
          .run(digest, next.planHash, JSON.stringify(next), postId, episode, itemId).changes;
        if (changed !== 1) {
          discardPlan(next.planFile, options.bundleRoot);
          return { ...summary, state: 'needs_reconciliation', reason: '이미 실행을 시작한 요청입니다.' };
        }
        return { ...next, state: 'prepared', awaitingNotice: true, refreshed: true, previousPlanFile: card.planFile };
      }
    }
    if (!samePost || row.fingerprint !== digest) {
      return { ...summary, state: 'needs_reconciliation', reason: '준비한 요청과 게시물 또는 원고가 달라졌습니다.' };
    }
    let card;
    try { card = JSON.parse(row.card); } catch { return { ...summary, state: 'needs_reconciliation', reason: '준비한 요청의 기록을 읽을 수 없습니다.' }; }
    if (typeof card?.planFile !== 'string' || !fs.existsSync(card.planFile)) return { ...summary, state: 'needs_reconciliation', reason: '기존 요청의 계획 파일을 확인해 주세요.' };
    const prior = history(candidate);
    if (prior && prior.state !== 'previously_prepared') {
      const { replaceableDraftMismatch: _drop, ...rest } = prior;
      return { ...summary, ...rest };
    }
    const bytes = fs.readFileSync(card.planFile);
    if (createHash('sha256').update(bytes).digest('hex') !== card.planHash ||
        ((!row.notified || !options.write) && verifyDependencies(JSON.parse(bytes).items[0],
          { repoRoot: options.repo, mediaFallbackRoot: options.mediaFallbackRoot, ignoreLegacyDmFolderOverride: options.ignoreLegacyDmFolderOverride === true }).length)) {
      return { ...summary, state: 'needs_reconciliation', reason: '준비 당시의 계획과 현재 파일을 대조해 주세요.' };
    }
    return { ...card, state: 'previously_prepared', awaitingNotice: !row.notified, execStatus: row.exec_status ?? 'open' };
  }
  const prior = history(candidate);
  if (prior) {
    const { replaceableDraftMismatch: _drop, ...rest } = prior;
    return { ...summary, ...rest };
  }
  if (!candidate.videoFile) return { ...summary, state: 'needs_reconciliation', reason: '게시 지문과 대조할 영상 파일을 확인해 주세요.' };
  if (!options.write) return { ...summary, state: 'eligible' };
  const card = prepareCard(db, candidate, summary, options);
  db.prepare('INSERT INTO requests(post,episode,item,fingerprint,card,plan_hash) VALUES(?,?,?,?,?,?)')
    .run(postId, episode, itemId, digest, JSON.stringify(card), card.planHash);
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
  requestFile = 기본요청파일(),
  registrationRoot = 기본등록뿌리(),
  bundleRoot = path.join(repo, '.tmp', '릴스DM승인요청'), historyFor,
  // 운영 사본에서 돌 때 git 밖 파일(최종.mp4 · .tmp/dm-*)만 읽기 전용으로 찾는 보조 저장소. undefined면 SYNK_SNS_MEDIA_FALLBACK_ROOT, null이면 쓰지 않는다
  mediaFallbackRoot,
  // GB7 — 아직 실행하지 않은 요청의 원고가 바뀌면 새 계획으로 바꿔 다시 묻는다(기본 꺼짐, 릴스DM자동연결.js가 켠다)
  allowUnappliedRefresh = false,
  // GB5 — executing 임대 만료 판정 시각 · 길이(시험용 주입)
  now, leaseMs,
  // GA1(r2) — 구형 계획의 곁 파일 의존(dm-folder-override) 바이트 비교를 뺀다. 자료 폴더를 직접 대조하는 릴스DM자동연결.js만 true로 넘긴다
  ignoreLegacyDmFolderOverride = false,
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
      const inspected = inspectEpisode(repo, episode, { mediaFallbackRoot });
      candidates.push(...inspected.candidates.filter(c => Date.parse(c.observedAt) >= start && Date.parse(c.observedAt) <= Date.now()));
      issues.push(...inspected.issues);
    } catch (error) { issues.push({ episode, reason: error.message }); }
  }
  const db = openRequests(requestFile, write, { registrationRoot, repo });
  try {
    const knownPlans = (db?.prepare('SELECT card FROM requests').all() || []).flatMap(row => {
      try { const planFile = JSON.parse(row.card).planFile; return typeof planFile === 'string' && path.isAbsolute(planFile) ? [planFile] : []; }
      catch { return []; }
    });
    const history = candidates.length ? (historyFor || readHistory(repo, registrationRoot, knownPlans, { mediaFallbackRoot })) : null;
    for (const candidate of candidates) {
      if (candidates.some(other => other !== candidate && (other.postId === candidate.postId ||
          (other.episode === candidate.episode && other.itemId === candidate.itemId)))) {
        issues.push({ episode: candidate.episode, reason: '같은 릴스 또는 같은 원고를 가리키는 게시 기록이 여럿입니다.' });
        continue;
      }
      try { results.push(evaluate(db, candidate, history, { repo, write, bundleRoot, mediaFallbackRoot, registrationRoot, allowUnappliedRefresh, now, leaseMs, ignoreLegacyDmFolderOverride })); }
      catch (error) { issues.push({ episode: candidate.episode, reason: error.message }); }
    }
  } finally { db?.close(); }
  return { prepared: results.filter(result => result.state === 'prepared'),
    awaitingNotice: results.filter(result => result.awaitingNotice), results, issues };
}

const 게시물식 = /^[\w-]{1,100}$/;
const 지문식 = /^[a-f0-9]{64}$/;
function 입력검사(post, planHash, token) {
  if (!게시물식.test(String(post)) || !지문식.test(String(planHash))) throw Error('게시물과 요청 지문을 확인해 주세요.');
  if (token !== undefined && (typeof token !== 'string' || !token || token.length > 200 || /[\s\0]/.test(token))) throw Error('실행 토큰을 확인해 주세요.');
}
function 장부열기(requestFile) {
  if (!fs.existsSync(requestFile)) throw Error('준비한 요청을 찾을 수 없습니다.');
  return openRequests(requestFile, true);
}

/** GA3 · N7 — 안내 완료를 같은 계획 지문의 행에만 원자적으로 적는다 → { ok: true } · { ok: false, stale: true } */
function acknowledge(post, planHash, requestFile = 기본요청파일()) {
  입력검사(post, planHash);
  const db = 장부열기(requestFile);
  try {
    const changed = 트랜잭션(db, () => db.prepare(`UPDATE requests SET notified=1 WHERE post=? AND ${계획지문SQL}=?`).run(post, planHash).changes);
    return changed === 1 ? { ok: true } : { ok: false, stale: true };
  } finally { db.close(); }
}

/** 지금 요청 장부의 그 게시물 상태(읽기 전용) → { planHash, execStatus, notified } · null */
function requestState(post, requestFile = 기본요청파일()) {
  if (!게시물식.test(String(post))) return null;
  const db = openRequests(requestFile, false);
  if (!db) return null;
  try {
    const row = db.prepare('SELECT * FROM requests WHERE post=?').get(post);
    if (!row) return null;
    let planHash = row.plan_hash || '';
    if (!planHash) { try { planHash = JSON.parse(row.card).planHash || ''; } catch { /* 빈 값 */ } }
    return { planHash, execStatus: row.exec_status ?? 'open', notified: Boolean(row.notified), token: row.exec_token || null };
  } finally { db.close(); }
}

function 현재(db, post, planHash) {
  const row = db.prepare(`SELECT exec_status, ${계획지문SQL} AS hash FROM requests WHERE post=?`).get(post);
  if (!row) return 'missing';
  if (row.hash !== planHash) return 'stale';
  return row.exec_status;
}

/**
 * N1 · N2 — 실행 클레임. 외부 쓰기 전에 비정상 종료돼 임대(leaseMs)가 지난 executing은 먼저 open으로 거둔 뒤,
 * open인 같은 계획 지문의 행만 executing으로 바꾼다 → { ok: true } · { ok: false, reason }
 */
function claimExecution(post, planHash, token, requestFile = 기본요청파일(), { now = Date.now(), leaseMs = 실행임대ms } = {}) {
  입력검사(post, planHash, token);
  const db = 장부열기(requestFile);
  try {
    return 트랜잭션(db, () => {
      db.prepare(`UPDATE requests SET exec_status='open', exec_token=NULL, claimed_at=NULL WHERE post=? AND ${계획지문SQL}=? AND exec_status='executing' AND claimed_at IS NOT NULL AND claimed_at + ? <= ?`)
        .run(post, planHash, leaseMs, now);
      const changed = db.prepare(`UPDATE requests SET exec_status='executing', exec_token=?, claimed_at=? WHERE post=? AND ${계획지문SQL}=? AND exec_status='open'`)
        .run(token, now, post, planHash).changes;
      return changed === 1 ? { ok: true } : { ok: false, reason: 현재(db, post, planHash) };
    });
  } finally { db.close(); }
}

function 전이(sql, post, planHash, token, requestFile) {
  입력검사(post, planHash, token);
  const db = 장부열기(requestFile);
  try {
    return 트랜잭션(db, () => {
      const changed = db.prepare(sql).run(post, planHash, token).changes;
      return changed === 1 ? { ok: true } : { ok: false, reason: 현재(db, post, planHash) };
    });
  } finally { db.close(); }
}
/** approvePlan 직전 — 내 토큰의 executing만 committing으로. 실패하면 approvePlan · Talk 등록에 들어가지 않는다 */
const markCommitting = (post, planHash, token, requestFile = 기본요청파일()) =>
  전이(`UPDATE requests SET exec_status='committing' WHERE post=? AND ${계획지문SQL}=? AND exec_status='executing' AND exec_token=?`, post, planHash, token, requestFile);
/** Talk 등록 성공 · 게시결과 흔적 기록 뒤 — 내 토큰의 committing만 applied로 */
const markApplied = (post, planHash, token, requestFile = 기본요청파일()) =>
  전이(`UPDATE requests SET exec_status='applied' WHERE post=? AND ${계획지문SQL}=? AND exec_status='committing' AND exec_token=?`, post, planHash, token, requestFile);
/**
 * GA3(r2) — 외부 쓰기(Talk 등록) 진입 전 실패(승인 직전 폴더 재대조 · approvePlan 실패) — 내 토큰 · 같은 계획 지문의 committing만 open으로 되돌린다.
 * 같은 잠금 안에서 그 계획에 로컬 승인 기록 · 게시 영수증 · Talk 상태 · 저널 · 잠금이 하나라도 있으면 되돌리지 않는다 → { ok: true } · { ok: false, reason }
 */
function releaseCommittingBeforeExternalWrite(post, planHash, token, requestFile = 기본요청파일(), { registrationRoot = 기본등록뿌리() } = {}) {
  입력검사(post, planHash, token);
  if (token === undefined) throw Error('실행 토큰을 확인해 주세요.');
  const db = 장부열기(requestFile);
  try {
    return 트랜잭션(db, () => {
      const row = db.prepare(`SELECT item, card, exec_status, exec_token, ${계획지문SQL} AS hash FROM requests WHERE post=?`).get(post);
      if (!row) return { ok: false, reason: 'missing' };
      if (row.hash !== planHash) return { ok: false, reason: 'stale' };
      if (row.exec_status !== 'committing' || row.exec_token !== token) return { ok: false, reason: row.exec_status };
      let card = null;
      try { card = JSON.parse(row.card); } catch { return { ok: false, reason: 'card_unreadable' }; }
      if (!unappliedPlan(card, row.item, registrationRoot)) return { ok: false, reason: 'approval_recorded' };
      const changed = db.prepare(`UPDATE requests SET exec_status='open', exec_token=NULL, claimed_at=NULL WHERE post=? AND ${계획지문SQL}=? AND exec_status='committing' AND exec_token=?`)
        .run(post, planHash, token).changes;
      return changed === 1 ? { ok: true } : { ok: false, reason: 현재(db, post, planHash) };
    });
  } finally { db.close(); }
}
/** 외부 쓰기 전 검증 실패 — 내 토큰의 executing만 open으로 되돌린다(committing · applied는 절대 되돌리지 않는다) */
const releaseExecution = (post, planHash, token, requestFile = 기본요청파일()) =>
  전이(`UPDATE requests SET exec_status='open', exec_token=NULL, claimed_at=NULL WHERE post=? AND ${계획지문SQL}=? AND exec_status='executing' AND exec_token=?`, post, planHash, token, requestFile);

// ── N8 — 폴더 준비 실패 이력(실패 이력 없는 항목 먼저, 오래된 실패 순) ──────────

const 실패키식 = /^[^\0]{1,400}$/;
/** 실패 이력 읽기(읽기 전용) → Map(key → { code, failCount, lastFailedAt }) — 장부나 표가 없으면 빈 Map */
function folderFailures(requestFile = 기본요청파일()) {
  const db = openRequests(requestFile, false);
  if (!db) return new Map();
  try {
    return new Map(db.prepare('SELECT key, code, fail_count, last_failed_at FROM folder_failures').all()
      .map(r => [r.key, { code: r.code, failCount: r.fail_count, lastFailedAt: r.last_failed_at }]));
  } catch { return new Map(); } finally { db.close(); }
}
function recordFolderFailure(key, code, requestFile = 기본요청파일(), { now = Date.now() } = {}) {
  if (!실패키식.test(String(key))) throw Error('실패 이력 키를 확인해 주세요.');
  const db = openRequests(requestFile, true);
  try {
    트랜잭션(db, () => db.prepare(`INSERT INTO folder_failures(key, code, fail_count, last_failed_at) VALUES(?,?,1,?)
      ON CONFLICT(key) DO UPDATE SET code=excluded.code, fail_count=fail_count+1, last_failed_at=excluded.last_failed_at`)
      .run(key, String(code || 'unknown').slice(0, 80), now));
  } finally { db.close(); }
}
function clearFolderFailure(key, requestFile = 기본요청파일()) {
  if (!fs.existsSync(requestFile)) return;
  const db = openRequests(requestFile, true);
  try { 트랜잭션(db, () => db.prepare('DELETE FROM folder_failures WHERE key=?').run(String(key))); } finally { db.close(); }
}
/**
 * 지금 막힌 목록에 없는 키를 청소한다. GA5 · GA9(r2) — checkedKeys(이번 회차에 실제로 검사 · 판정한 게시물 키)를 주면 그 가운데 막힌 목록(keepKeys)에
 * 없는 해결된 키만 지운다. 기간(--시작) 밖이거나 점검이 실패해 판정하지 않은 같은 편 옛 릴스의 실패 이력은 남는다. checkedKeys를 주지 않으면 막힌 목록 밖 전체를 지운다
 */
function pruneFolderFailures(keepKeys, requestFile = 기본요청파일(), { checkedKeys } = {}) {
  if (!fs.existsSync(requestFile)) return;
  const keep = new Set([...keepKeys].map(String));
  const checked = checkedKeys == null ? null : new Set([...checkedKeys].map(String));
  if (checked && !checked.size) return;
  const db = openRequests(requestFile, true);
  try {
    트랜잭션(db, () => {
      const drop = db.prepare('DELETE FROM folder_failures WHERE key=?');
      for (const { key } of db.prepare('SELECT key FROM folder_failures').all()) {
        if (keep.has(key)) continue;
        if (checked && !checked.has(key)) continue;
        drop.run(key);
      }
    });
  } finally { db.close(); }
}

function main(args) {
  const [mode, ...rest] = args;
  if (mode === '--안내확인' && rest.length === 2) {
    if (!acknowledge(rest[0], rest[1]).ok) throw Error('이 게시물의 요청 지문과 다릅니다.');
    return;
  }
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
module.exports = { run, acknowledge, requestState, claimExecution, markCommitting, markApplied, releaseExecution, releaseCommittingBeforeExternalWrite, inBundleRoot,
  folderFailures, recordFolderFailure, clearFolderFailure, pruneFolderFailures, openRequests };
