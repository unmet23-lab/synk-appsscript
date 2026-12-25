'use strict';

const fs = require('node:fs');
const path = require('node:path');
const PUSH_MS = 30 * 60_000;
// 재시도와 제작 예산은 유지한다. 워커 종료 뒤에만 바깥 마감까지 남은 시간 안에서
// PC 시험 자리 대기 60분 + 검사 30분 + 동기화 여유 5분까지 허용한다.
const POST_PUSH_MS = 95 * 60_000;
const MAX_AGE = 72 * 3600_000;
// 글만 고친 커밋은 이 PC에서 바로 올린다. 그 밖에는 문지기(tools/문지기.js)로 보내 GitHub가 시험하고 합치게 한다. 보통 5분이다(2026-12-25).
// 이 PC에서 시험하면 자리를 60분까지 기다리고, 붐비면 멀쩡한 결과도 시한이나 초를 재는 시험에 걸린다. 12-11부터 12-25까지 46번 가운데 15번만 올라갔다.
const RECORD = /\.(?:md|txt)$/i;

const POOL_BRANCH = /^refs\/heads\/wsched\/([a-z0-9-]+)-([0-9a-f]{24})$/;
const SLOT_NAME = /^slot-(\d+)$/;
const PRESERVED_NAME = /^slot-\d+-\d+-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** 비교용 경로 — git은 Windows에서도 C:/… 꼴로 실제 경로를 주므로 둘 다 실제 경로로 풀고 Windows에서는 대소문자를 무시한다. */
function samePathKey(p, platform = process.platform) {
  let r = path.resolve(p);
  try { r = fs.realpathSync.native(r); } catch { /* 사라진 자리 */ }
  return platform === 'win32' ? r.toLowerCase() : r;
}
/** 풀이 놓일 수 있는 자리들(지금 쓰는 자리가 앞). 자리는 따뜻한사본풀이 정한다. */
function poolDirs(mainRepo) { return require('../../lib/따뜻한사본풀.mjs').poolDirs(mainRepo); }

/** `git worktree list --porcelain -z` — 빈 칸으로 나뉜 묶음마다 worktree · HEAD · branch · detached · locked · prunable. */
function parseWorktreeList(out) {
  const list = [];
  let cur = null;
  for (const field of String(out || '').split('\0')) {
    if (!field) { cur = null; continue; }
    const sp = field.indexOf(' ');
    const key = sp < 0 ? field : field.slice(0, sp), val = sp < 0 ? '' : field.slice(sp + 1);
    if (key === 'worktree') { cur = { path: val }; list.push(cur); continue; }
    if (!cur) continue;
    if (key === 'HEAD') cur.head = val;
    else if (key === 'branch') cur.branch = val;
    else if (key === 'detached' || key === 'bare') cur[key] = true;
    else if (key === 'locked' || key === 'prunable') cur[key] = val || true;
  }
  return list;
}

/** 대여 잠금 판정은 따뜻한사본풀의 poolStatus를 그대로 쓴다. 'free' · 'held' · 'unknown'(빈 · 깨진 잠금이나 읽기 실패). */
function slotLockState(poolDir, n) {
  if (!Number.isInteger(n) || n < 1 || n > 16) return { state: 'unknown', why: '자리 번호 ' + n };
  try {
    const { poolStatus } = require('../../lib/따뜻한사본풀.mjs');
    const s = poolStatus({ poolDir, slotCount: n }).at(-1);
    if (!s) return { state: 'unknown', why: '상태 없음' };
    if (s.holder === '(빈 잠금)') return { state: 'unknown', why: '빈 잠금 또는 깨진 잠금' };
    return s.holder ? { state: 'held', why: s.holder } : { state: 'free' };
  } catch (e) { return { state: 'unknown', why: e.code || e.message }; }
}

/**
 * 대여 자리(<풀>/slot-N)와 그 보존 자리(<풀>-preserved/slot-N-<시각>-<uuid>) 바로 아래에서(poolDir가 없으면 풀이 놓일 수 있는 자리 모두)
 * 가지가 wsched/<id>-<24자리 16진수>와 꼭 맞는 사본을 git이 아는 목록으로 찾는다. id가 null이면 모든 예약을 본다.
 * 다른 회차가 쥔 slot-N은 빼고, 잠금을 읽지 못한 slot-N은 「확인 못 함」으로 빼며 로그에 적는다.
 */
function poolCopies({ mainRepo, poolDir, id = null, run, say = () => {} }) {
  const found = [], skipped = [];
  if (!mainRepo || !run) return { found, skipped, ok: false };
  const pools = (poolDir ? [path.resolve(poolDir)] : poolDirs(mainRepo))
    .map(dir => ({ dir, slotRoot: samePathKey(dir), keptRoot: samePathKey(dir + '-preserved') }));
  const r = run('git', ['-C', mainRepo, 'worktree', 'list', '--porcelain', '-z'], 15000);
  if (!r || r.status !== 0) { say('이어올리기 대여 자리 찾기 확인 못 함: git worktree list 종료 ' + (r && r.status)); return { found, skipped, ok: false }; }
  for (const w of parseWorktreeList(r.stdout)) {
    const m = POOL_BRANCH.exec(w.branch || '');
    if (!m || !w.path || (id !== null && m[1] !== id)) continue;
    const dir = path.resolve(w.path), name = path.basename(dir), parent = samePathKey(path.dirname(dir));
    const pool = pools.find(p => parent === p.slotRoot ? SLOT_NAME.test(name) : parent === p.keptRoot && PRESERVED_NAME.test(name));
    if (!pool) continue;
    const kind = parent === pool.slotRoot ? 'slot' : 'preserved';
    const branch = w.branch.slice('refs/heads/'.length);
    const skip = why => { skipped.push({ dir, branch, why }); say('이어올리기 ' + dir + ' 건너뜀: ' + why); };
    if (w.prunable) { skip('사라진 자리(prunable)'); continue; }
    try { if (!fs.lstatSync(dir).isDirectory() || !fs.lstatSync(path.join(dir, '.git')).isFile()) { skip('사본 아님'); continue; } }
    catch { skip('사본 아님'); continue; }
    if (kind === 'slot') {
      const lock = slotLockState(pool.dir, Number(SLOT_NAME.exec(name)[1]));
      if (lock.state === 'held') { skip('다른 회차가 쓰는 중(' + lock.why + ')'); continue; }
      if (lock.state !== 'free') { skip('대여 잠금 확인 못 함(' + lock.why + ')'); continue; }
    }
    found.push({ dir, branch, id: m[1], warm: false, pool: kind, ...(kind === 'preserved' ? { preservedRoot: pool.dir + '-preserved' } : {}) });
  }
  return { found, skipped, ok: true };
}

/** 보존 자리 사본을 지워도 되는 자리인지 — 보존 자리 바로 아래 · 풀이 쓰는 이름 · 링크 아님. */
function preservedPathOk(wt) {
  if (!wt || wt.pool !== 'preserved' || !wt.preservedRoot || !wt.dir) return false;
  try { if (fs.lstatSync(wt.dir).isSymbolicLink()) return false; } catch { return false; }
  return samePathKey(path.dirname(path.resolve(wt.dir))) === samePathKey(wt.preservedRoot) && PRESERVED_NAME.test(path.basename(wt.dir));
}

function previousNames(root, id, pool = {}) {
  if (!/^[a-z0-9-]+$/.test(id)) return [];
  const prefix = 'wsched-' + id + '-';
  const found = [];
  for (const name of fs.existsSync(root) ? fs.readdirSync(root) : []) {
    if (!name.startsWith(prefix)) continue;
    const suffix = name.slice(prefix.length);
    if (suffix !== 'warm' && !/^\d{8}-\d{4}-\d+$/.test(suffix)) continue;
    const dir = path.join(root, name);
    try { if (!fs.lstatSync(dir).isDirectory() || !fs.lstatSync(path.join(dir,'.git')).isFile()) continue; }
    catch { continue; }
    found.push({ dir, branch: 'wsched/' + id + '-' + (suffix === 'warm' ? suffix : suffix.slice(4)), warm: suffix === 'warm' });
  }
  if (pool.mainRepo && pool.run) {
    const seen = new Set(found.map(x => samePathKey(x.dir)));
    const result = poolCopies({ ...pool, id });
    pool.onScan?.(result);
    for (const x of result.found) if (!seen.has(samePathKey(x.dir))) found.push(x);
  }
  return found;
}

// 같은 사본인지 — 가지가 둘 다 있으면 가지로, 옛 기록(가지 없음)은 폴더로 짝짓는다.
const sameCopy = (a, b) => Boolean(a && b) && (a.branch && b.branch ? a.branch === b.branch : a.dir === b.dir);

/** 올리지 못한 까닭 한 줄 — 깨진 시험이 있으면 그 파일 이름, 없으면 올리기가 낸 글. 버리면 다음 회차가 같은 검사를 처음부터 다시 돌려야 안다. */
function whyBlocked(j) {
  const broken = [...new Set((j?.관련시험?.결과?.실패 || []).map(x => x?.파일).filter(Boolean))];
  return (broken.length ? '깨진 시험 ' + broken.slice(0,5).join(', ') : String(j?.이유 || '')).replace(/\s+/g,' ').slice(0,300);
}

/** 문지기가 찍은 글에서 걸린 까닭만. 걸린 작업의 이름은 두 칸, 그 까닭은 네 칸 들여 쓴다. */
function whyGate({ stdout, stderr }) {
  const bad = String(stdout || '').split('\n').filter(l => /^ +✗ /.test(l)), deep = bad.filter(l => l.startsWith('    '));
  const lines = deep.length ? deep : bad.length ? bad : ((stdout || '') + '\n' + (stderr || '')).trim().split('\n').slice(-1);
  return lines.map(l => l.trim().replace(/^✗ /,'').replace(/\s+/g,' ').slice(0,140)).join(' · ').slice(0,300);
}

function resumeTools({ id, wtRoot, mainRepo, repoRoot, nodeBin, run, now, say = () => {}, poolDir }) {
  const read = (dir, args) => {
    const r = run('git', ['-C', dir, ...args], 15000);
    return r.status === 0 ? r.stdout.trimEnd() : null;
  };
  function inspect(wt) {
    const dir = wt.dir;
    if (read(dir,['symbolic-ref','--short','HEAD']) !== wt.branch) return null;
    const common = d => read(d, ['rev-parse','--path-format=absolute','--git-common-dir']);
    const base = common(mainRepo);
    if (!base || common(dir) !== base) return null;
    const head = read(dir,['rev-parse','HEAD']);
    if (!head || !/^[a-f0-9]{40,64}$/.test(head)) return null;
    const dirty = read(dir,['status','--porcelain','-z']);
    const rows = read(dir,['log','--format=%ct','--cherry-pick','--right-only','origin/master...'+head]);
    if (rows === null) return null;
    const times = rows ? rows.split('\n').map(t => Number(t) * 1000) : [];
    const changes = dirty === null ? null : dirty.split('\0').filter(Boolean);
    let latest = times[0] || 0;
    if (!times.length && changes?.length) {
      // 커밋 전 작업은 실제 수정 파일의 시각을 쓴다. 삭제한 파일은 사본 생성 시각만 남을 수 있다.
      for (const item of ['?? .git', ...changes]) {
        const file = item.slice(3);
        if (!file || path.isAbsolute(file) || file.split(/[\\/]/).includes('..')) continue;
        try { latest = Math.max(latest, fs.lstatSync(path.join(dir,file)).mtimeMs); } catch { /* 삭제 또는 이름 변경 */ }
      }
    }
    const age = now() - latest;
    return { dir, branch: wt.branch, head, commits: times.length, changes: changes?.length ?? null, latest,
      stale: Boolean(times.length || changes?.length) && !(age >= -60000 && age <= MAX_AGE) };
  }
  function push(wt, info, remaining, { afterWorker = false } = {}) {
    const timeout = Math.min(afterWorker ? POST_PUSH_MS : PUSH_MS, Math.floor(remaining));
    const finish = (reason, detail) => {
      const result = { ...info, at: new Date(now()).toISOString(), ok: reason === 'ok', reason, ...(detail ? { detail } : {}) };
      say('이어올리기 ' + info.dir + ' ' + info.commits + '개 ' + reason + (detail ? ' · ' + detail : ''));
      return result;
    };
    if (wt.pool === 'slot' || info.movable) return finish('moving_slot');
    if (info.stale) return finish('stale');
    if (timeout < 1000) return finish('budget');
    if (inspect(wt)?.head !== info.head) return finish('changed');
    const files = read(wt.dir, ['diff','--name-only','-z','origin/master...HEAD']);
    let ms = timeout;
    if (files === null || files.split('\0').some(f => f && !RECORD.test(f))) {
      const began = now();
      const g = run(nodeBin, [path.join(repoRoot, 'tools', '문지기.js'), '올리기', '--기다림', '--남기고'], timeout, wt.dir);
      const sent = /^보냈다: /m.test(g.stdout);
      // 합쳐졌으면 남은 커밋이 없다. 남았으면 같은 내용이 다른 커밋으로 먼저 올라간 것이라, 아래에서 이 사본만 master에 맞춘다.
      if (g.status === 0 && !inspect(wt)?.commits) return finish('ok');
      if (g.error?.code === 'ETIMEDOUT') return finish('timeout', sent ? 'GitHub가 확인을 이어 가고, 통과하면 저절로 합친다' : '');
      if (g.status === 3) return finish('conflict', whyGate(g));
      if (g.status && (sent || /^ +✗ /m.test(g.stdout))) return finish('check', whyGate(g));
      // 보내지도 못했으면(로그인, 통신, 느린 git) 막힌 것이 아니다. 남은 시간 안에서 이 PC가 올린다.
      ms -= now() - began;
      if (ms < 1000) return finish('budget');
    }
    const r = run(nodeBin, [path.join(repoRoot, 'tools', '바로올리기.js'), '이어올리기', '--실행', '--json'], ms, wt.dir);
    let j = null;
    try { j = JSON.parse(r.stdout); } catch { /* 시한에 끊겼거나 글이 깨졌다 */ }
    if (r.status !== 0) return finish(r.error?.code === 'ETIMEDOUT' ? 'timeout' :
      ({ 4: 'conflict', 5: 'check', 6: 'network', 124: 'timeout' })[r.status] || 'failed', whyBlocked(j));
    if (!j) return finish('invalid');
    return finish((j.결과 === '올림' && j.원격확인 || j.결과 === '올릴 것 없음') ? 'ok' : 'unverified');
  }
  function find(state = {}) {
    const unknown = [];
    let failed = false;
    const onScan = ({ok,skipped}) => { failed = !ok; unknown.push(...skipped); };
    const all = previousNames(wtRoot,id,{ mainRepo, poolDir, run, say, onScan })
      .map(wt => ({wt,info:inspect(wt)})).filter(x => {
        if (!x.info) unknown.push(x.wt);
        return x.info;
      });
    // 빌리기 전의 slot-N은 조회만 한다. 대여 중 옮겨질 수 있어 보존 자리로 이동한 뒤에만 이어 올린다.
    for (const x of all) if (x.wt.pool === 'slot') x.info.movable = true;
    const left = all.filter(x => x.info.commits || x.info.changes || x.info.changes === null);
    const held = [...(state.blockedPushes || []),state.lastPendingPush];
    for (const {info} of left) {
      const hold = held.find(x=>x?.fails >= 2 && sameCopy(x, info) && x.head === info.head);
      if (hold) info.blocked = [hold.reason || 'failed', hold.detail].filter(Boolean).join(' · ');
    }
    left.sort((a,b) => b.info.latest-a.info.latest);
    return { left, unknown, failed, first: left.find(x => !x.info.movable && x.info.commits && !x.info.stale && !x.info.blocked) };
  }
  return { inspect, push, find };
}

function update(t, round) {
  if (!round) return;
  if (round.left) t.remainingWorktrees = round.left.slice(0, 20);
  if (round.after) t.lastPushAfterWorker = round.after;
  if (!round.left && !round.after && !round.before) return;
  // 폴더가 아니라 가지로 짝짓는다 — 대여 자리에서 보존 자리로 옮겨져도 같은 사본이다. 옛 state.json(가지 없음)은 폴더로 읽는다.
  const pending = [];
  const take = x => { for (let i = pending.length - 1; i >= 0; i--) if (sameCopy(pending[i], x)) return pending.splice(i, 1)[0]; return null; };
  for (const p of [...(t.blockedPushes || []), ...(t.pendingPushes || []), t.lastPendingPush]) {
    if (!p?.fails) continue;
    const i = pending.findIndex(q => sameCopy(q, p));  // Map.set처럼 처음 자리에 덮어쓴다
    if (i >= 0) pending[i] = p; else pending.push(p);
  }
  for (const x of [round.before,round.after]) {
    if (!x) continue;
    const p = take(x);
    if (!x.ok) pending.push({...x,fails:1+(p?.head === x.head ? Number(p?.fails)||0 : 0)});
  }
  const left = [];
  for (const p of pending) {
    if (!round.left) { left.push(p); continue; }
    const now = round.left.find(x=>sameCopy(x,p) && x.head === p.head && x.commits);
    if (now) left.push({ ...p, dir: now.dir, branch: p.branch || now.branch });
    else if (!round.left.some(x=>sameCopy(x,p)) && (round.failed || round.unknown?.some(x=>sameCopy(x,p)))) left.push(p);
  }
  t.blockedPushes = left.filter(p=>p.fails >= 2).slice(-20);
  t.pendingPushes = left.filter(p=>p.fails < 2).slice(-20);
  if (left.length) t.lastPendingPush = left.at(-1);
  else delete t.lastPendingPush;
}
function outcome(code, remoteLost, after) {
  if (code === 0) return remoteLost ? 'remote_failed' : after && !after.ok ? 'push_failed' : 'ok';
  if (code === 124) return after?.ok ? 'timeout_pushed' : 'timeout';
  return code === 3 ? 'all_limited' : 'failed';
}
function heldWork(round) {
  return (round.left || []).filter(a => !a.movable && !a.stale && a.commits && a.blocked && !sameCopy(a, round.before))
    .sort((a,b) => b.latest - a.latest).slice(0,3);
}
function handoff(round) {
  const x = round.before;
  const msg = x && !x.ok ? '남은 사본 ' + x.dir + '에 올리지 못한 커밋 ' + x.commits + '개, 까닭 ' + x.reason + (x.detail ? '(' + x.detail + ')' : '') + '. 새 편을 고르기 전에 이것부터 이 사본으로 옮겨 풀고 올려라. 원본은 건드리지 않는다.\n' : '';
  const recent = (round.left || []).filter(a => !a.movable && !a.stale).sort((a,b)=>b.latest-a.latest);
  const pending = recent.filter(a => a.changes).slice(0,3);
  const held = heldWork(round);
  return msg + held.map(a => '자동 재시도 중단 ' + a.dir + ' 커밋 ' + a.commits + '개 (' + a.blocked + '). 원본과 원격을 대조하고 미반영분만 이어서 처리해라.\n').join('')
    + pending.map(a => '남은 사본 ' + a.dir + '에서 미완성 파일 ' + a.changes + '개의 단계와 게시 주소부터 대조하고 겹치는 작업은 반복하지 마라.\n').join('');
}

/** 찾기만 — 올리지 않고 대여 자리와 보존 자리에서 찾은 사본을 보인다. node tools/클로드예약/lib/이어올리기.js --찾기만 [예약 id] [--저장소 <경로>] */
function findOnly(argv, { log = console.log, spawnSyncImpl = require('node:child_process').spawnSync } = {}) {
  const at = argv.indexOf('--저장소');
  const repo = at >= 0 ? argv[at + 1] : null;
  const rest = argv.filter((a, i) => a !== '--찾기만' && a !== '--json' && (at < 0 || (i !== at && i !== at + 1)));
  if (rest.length>1 || at>=0 && (!repo || repo.startsWith('--'))) { log('예약 id 하나와 저장소 경로를 확인한다'); return 2; }
  const id = rest[0] || null;
  if (id !== null && !/^[a-z0-9][a-z0-9-]*$/.test(id)) { log('예약 id가 맞지 않는다: ' + id); return 2; }
  const mainRepo = path.resolve(repo || require('../../lib/공용작업본.js').공용작업본(path.join(__dirname, '..', '..', '..')));
  const run = (cmd, args, timeout, cwd) => {
    const r = spawnSyncImpl(cmd, args, { cwd, timeout, encoding: 'utf8', windowsHide: true });
    return { status: r.status, stdout: String(r.stdout || ''), error: r.error };
  };
  const lines = [];
  const { found, skipped, ok } = poolCopies({ mainRepo, id, run, say: s => lines.push(s) });
  const onDisk = poolDirs(mainRepo).flatMap(dir => { try { return fs.readdirSync(dir + '-preserved').filter(n => PRESERVED_NAME.test(n)); } catch { return []; } });
  const kept = found.filter(x => x.pool === 'preserved');
  const rows = found.map(x => {
    const info = resumeTools({ id: x.id, mainRepo, run, now: Date.now }).inspect(x);
    return { 자리: x.dir, 종류: x.pool, 예약: x.id, 가지: x.branch, 커밋: info?.commits ?? null, 미커밋: info?.changes ?? null, 오래됨: info?.stale ?? null };
  });
  const missing = id ? [] : onDisk.filter(n => !kept.some(x => path.basename(x.dir) === n));
  const out = { 저장소: mainRepo, 예약: id || '(모두)', 찾기됨: ok, 보존자리_폴더수: onDisk.length, 보존자리_찾은수: kept.length,
    대여자리_찾은수: found.length - kept.length, 같음: id === null ? onDisk.length === kept.length : null, 못찾은_보존폴더: missing, 건너뜀: skipped, 사본: rows, 로그: lines };
  log(JSON.stringify(out, null, 2));
  return ok ? 0 : 1;
}

module.exports = { sameCopy, heldWork, PUSH_MS, POST_PUSH_MS, MAX_AGE, previousNames, poolDirs, poolCopies, parseWorktreeList, preservedPathOk, resumeTools, outcome, update, handoff, findOnly };

if (require.main === module && process.argv.includes('--찾기만')) process.exitCode = findOnly(process.argv.slice(2));
