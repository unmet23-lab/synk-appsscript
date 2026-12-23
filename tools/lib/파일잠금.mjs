// 배타 파일 잠금. tools/라디오제작/lib/공용.mjs에서 그대로 옮겼다(12-23 라디오 제작 도구 정리). 유튜브 다국어 갱신이 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}
/** 낡은 잠금을 원자적으로 치운다. 치우는 사람은 한 번에 하나뿐이고, 옮긴 뒤에도 본 그 잠금이 맞는지 다시 본다. */
function stealStaleLock(lockPath, seen, isStale) {
  const steal = `${lockPath}.steal`;
  try { fs.writeFileSync(steal, String(process.pid), { flag: 'wx' }); } catch {
    try { if (Date.now() - fs.statSync(steal).mtimeMs > 30000) fs.rmSync(steal, { force: true }); } catch { /* 이미 없음 */ }
    return;
  }
  try {
    if (readText(lockPath) !== seen || !isStale()) return;
    const staleTmp = `${lockPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.stale`;
    fs.renameSync(lockPath, staleTmp);
    if (readText(staleTmp) !== seen) { try { fs.linkSync(staleTmp, lockPath); } catch { /* 그사이 새 잠금이 생김 */ } }
    fs.rmSync(staleTmp, { force: true });
  } catch { /* 다른 쪽이 먼저 치움 */ } finally { fs.rmSync(steal, { force: true }); }
}
/**
 * 배타 파일 잠금(wx). 쥔 동안 heartbeatMs마다 수정 시각을 갱신하고, staleMs 넘게 갱신이 없으면 낡은 것으로 치운다.
 * checkPid면 같은 PC의 주인 프로세스를 함께 본다: 죽었으면 바로 치우고, 살아 있으면 aliveMaxMs까지 치우지 않는다.
 */
export async function withFileLock(lockPath, owner, fn, { retryMs = 200, maxWaitMs = 60000, staleMs = 360000, heartbeatMs = 60000, now = () => Date.now(), checkPid = false, aliveMaxMs = 2 * 60 * 60 * 1000, waitMessage } = {}) {
  const token = crypto.randomBytes(6).toString('hex');
  const started = now();
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  for (;;) {
    try {
      fs.writeFileSync(lockPath, `${owner} ${new Date(now()).toISOString()} pid=${process.pid} ${token}`, { flag: 'wx' });
      break;
    } catch (error) {
      if (error.code !== 'EEXIST' && error.code !== 'EPERM' && error.code !== 'EBUSY') throw error; // Windows는 지우는 중인 파일에 EPERM을 준다
      const seen = readText(lockPath);
      const isStale = () => {
        try {
          const age = now() - fs.statSync(lockPath).mtimeMs;
          const pid = checkPid ? Number(/\bpid=(\d+)\b/.exec(seen || '')?.[1] || 0) : 0;
          if (pid) return pidAlive(pid) ? age > aliveMaxMs : true;
          return age > staleMs;
        } catch { return false; }
      };
      if (seen !== null && isStale()) {
        stealStaleLock(lockPath, seen, isStale);
        if (!fs.existsSync(lockPath)) continue;
      }
      if (now() - started >= maxWaitMs) throw Object.assign(new Error(waitMessage || `잠금을 ${Math.round(maxWaitMs / 1000)}초 안에 얻지 못했습니다: ${lockPath}`), { code: 'LOCK_BUSY' });
      await wait(retryMs);
    }
  }
  const mine = () => (readText(lockPath) || '').endsWith(token);
  const beat = setInterval(() => {
    try { if (mine()) { const t = new Date(now()); fs.utimesSync(lockPath, t, t); } } catch { /* 다음 번에 다시 */ }
  }, heartbeatMs);
  beat.unref?.();
  try { return await fn(); } finally {
    clearInterval(beat);
    if (mine()) fs.rmSync(lockPath, { force: true });
  }
}
