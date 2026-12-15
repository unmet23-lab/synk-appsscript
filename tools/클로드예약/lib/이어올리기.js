'use strict';

const fs = require('node:fs');
const path = require('node:path');
const PUSH_MS = 30 * 60_000;
const MAX_AGE = 72 * 3600_000;

function previousNames(root, id) {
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
  return found;
}

function resumeTools({ id, wtRoot, mainRepo, repoRoot, nodeBin, run, now, say }) {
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
    return { dir, head, commits: times.length, changes: changes?.length ?? null, latest,
      stale: Boolean(times.length || changes?.length) && !(age >= -60000 && age <= MAX_AGE) };
  }
  function push(wt, info, remaining) {
    const timeout = Math.min(PUSH_MS, Math.floor(remaining));
    const finish = reason => {
      const result = { ...info, at: new Date(now()).toISOString(), ok: reason === 'ok', reason };
      say('이어올리기 ' + info.dir + ' ' + info.commits + '개 ' + reason);
      return result;
    };
    if (info.stale) return finish('stale');
    if (timeout < 1000) return finish('budget');
    if (inspect(wt)?.head !== info.head) return finish('changed');
    const r = run(nodeBin, [path.join(repoRoot, 'tools', '바로올리기.js'), '이어올리기', '--실행', '--json'], timeout, wt.dir);
    if (r.status !== 0) return finish(r.error?.code === 'ETIMEDOUT' ? 'timeout' :
      ({ 4: 'conflict', 5: 'check', 6: 'network', 124: 'timeout' })[r.status] || 'failed');
    let j;
    try { j = JSON.parse(r.stdout); } catch { return finish('invalid'); }
    return finish((j.결과 === '올림' && j.원격확인 || j.결과 === '올릴 것 없음') ? 'ok' : 'unverified');
  }
  function find(state = {}) {
    const all = previousNames(wtRoot,id).map(wt => ({ wt, info: inspect(wt) })).filter(x => x.info);
    const left = all.filter(x => x.info.commits || x.info.changes || x.info.changes === null);
    const held = [...(state.blockedPushes || []),state.lastPendingPush];
    for (const {info} of left) {
      const hold = held.find(x=>x?.fails >= 2 && x.dir === info.dir && x.head === info.head);
      if (hold) info.blocked = hold.reason || 'failed';
    }
    left.sort((a,b) => b.info.latest-a.info.latest);
    return { left, first: left.find(x => x.info.commits && !x.info.stale && !x.info.blocked) };
  }
  return { inspect, push, find };
}

function update(t, round) {
  if (!round) return;
  if (round.left) t.remainingWorktrees = round.left.slice(0, 20);
  if (round.after) t.lastPushAfterWorker = round.after;
  if (!round.left && !round.after && !round.before) return;
  const pending = new Map();
  for (const p of [...(t.blockedPushes || []), ...(t.pendingPushes || []), t.lastPendingPush]) {
    if (p?.fails) pending.set(p.dir,p);
  }
  for (const x of [round.before,round.after]) {
    if (!x) continue;
    const p = pending.get(x.dir);
    pending.delete(x.dir);
    if (!x.ok) pending.set(x.dir,{...x,fails:1+(p?.head === x.head ? Number(p?.fails)||0 : 0)});
  }
  const left = [...pending.values()].filter(p=>!round.left ||
    round.left.some(x=>x.dir === p.dir && x.head === p.head && x.commits));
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
  return (round.left || []).filter(a => !a.stale && a.commits && a.blocked && a.dir !== round.before?.dir)
    .sort((a,b) => b.latest - a.latest).slice(0,3);
}
function handoff(round) {
  const x = round.before;
  const msg = x && !x.ok ? '남은 사본 ' + x.dir + '에 올리지 못한 커밋 ' + x.commits + '개, 까닭 ' + x.reason + '. 새 편을 고르기 전에 이것부터 이 사본으로 옮겨 풀고 올려라. 원본은 건드리지 않는다.\n' : '';
  const recent = (round.left || []).filter(a => !a.stale).sort((a,b)=>b.latest-a.latest);
  const pending = recent.filter(a => a.changes).slice(0,3);
  const held = heldWork(round);
  return msg + held.map(a => '자동 재시도 중단 ' + a.dir + ' 커밋 ' + a.commits + '개 (' + a.blocked + '). 원본과 원격을 대조하고 미반영분만 이어서 처리해라.\n').join('')
    + pending.map(a => '남은 사본 ' + a.dir + '에서 미완성 파일 ' + a.changes + '개의 단계와 게시 주소부터 대조하고 겹치는 작업은 반복하지 마라.\n').join('');
}
module.exports = { heldWork, PUSH_MS, previousNames, resumeTools, outcome, update, handoff };
