'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function pidAlive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }

/**
 * GE8: WAL 폴더 안 배타 잠금(wal.lock, wx). 보유 프로세스가 죽은 낡은 잠금만 원자 이동으로 회수하고,
 * 옮긴 내용이 판정한 내용과 다르면(그 사이 다른 회수자가 새로 잡았으면) 되돌려 놓고 물러난다.
 * GA59: 잡으면 { path, token }을 돌려주고, 해제는 파일의 token이 내 것일 때만 지운다.
 * GF10·GF11: 폴더를 막 만든 쪽과 그 폴더를 발견한 쪽이 겹쳐도, 이 잠금 파일을 만든 하나만 폴더의 주인이다(폴더가 사라졌으면 null).
 * @returns {{path:string, token:string}|null} 못 잡으면 null
 */
function acquireWalLock(walDir, name = 'wal.lock') {
  const lock = path.join(walDir, name);
  for (let attempt = 0; attempt < 3; attempt++) {
    const token = crypto.randomBytes(8).toString('hex');
    try {
      const fd = fs.openSync(lock, 'wx');
      try { fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: Date.now(), token })); } finally { fs.closeSync(fd); }
      return { path: lock, token };
    } catch (e) { if (e.code === 'ENOENT') return null; if (e.code !== 'EEXIST') throw e; }
    let raw = '';
    try { raw = fs.readFileSync(lock, 'utf8'); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    let pid = null;
    try { pid = JSON.parse(raw).pid; } catch { pid = null; }
    const young = (p, ms) => { try { return Date.now() - fs.statSync(p).mtimeMs < ms; } catch { return false; } };
    if (Number.isInteger(pid) ? pidAlive(pid) : young(lock, 10_000)) return null;
    if (!fs.existsSync(walDir)) return null;
    const reap = require('../lib/OS잠금.js').OS잠금(`${lock}.reap.sqlite`, { 기다림ms: 2000 });
    if (reap.busy) return null;
    try {
      let again = null;
      try { again = fs.readFileSync(lock, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      if (again === null) continue;
      if (again !== raw) return null;
      const grave = `${lock}.stale-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
      try { fs.renameSync(lock, grave); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
      let got = null;
      try { got = fs.readFileSync(grave, 'utf8'); } catch { got = null; }
      if (got !== raw) { try { fs.linkSync(grave, lock); } catch { /* 이미 새 잠금이 있다 */ } fs.rmSync(grave, { force: true }); return null; }
      fs.rmSync(grave, { force: true });
    } finally { reap.풀기(); }
  }
  return null;
}
function releaseWalLock(lock) {
  if (!lock || typeof lock !== 'object') return;
  try {
    let cur = null;
    try { cur = JSON.parse(fs.readFileSync(lock.path, 'utf8')).token; } catch { return; } // 없거나 깨졌으면 내 것이 아니다
    if (cur === lock.token) fs.rmSync(lock.path, { force: true });
  } catch { /* 폴더째 지워졌을 수 있다 */ }
}

module.exports = { acquireWalLock, releaseWalLock };
