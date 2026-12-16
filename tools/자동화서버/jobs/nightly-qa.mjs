import fs from 'node:fs';
import path from 'node:path';
import { JSON읽기, 원자JSON } from '../lib/공통.mjs';
import { 내보낼방, 링크없는폴더 } from './shared.mjs';

// 자격이 없는 야간 QA가 동기화한 리포에서 격리된 자식으로 실행한다.
// 원장 전송 계정에서 실행하는 앱 묶음에는 워커나 리포 코드를 추가하지 않는다.
export async function exportWal(c) {
  const dir = path.resolve(c.p.state, 'telemetry', 'wal');
  const file = path.join(c.p.repo, 'tools', 'worker-loop', 'wal-telemetry.cjs');
  링크없는폴더(c.p.state, dir);
  if (!fs.existsSync(file)) throw Error('WAL_PROBE_MISSING');
  const r = await c.run(c.node, [file, '--probe'], {
    cwd: c.p.repo, timeoutMs: 60000, env: c.childEnv({ SYNK_CORTEX_TELEMETRY_DIR: dir }),
  });
  if (r.code !== 0 || r.timedOut) throw Error('WAL_PROBE_FAILED');
  const rows = JSON.parse(r.out);
  if (!Array.isArray(rows) || !rows.length || rows.length > 21) throw Error('WAL_TELEMETRY_EMPTY');
  const dest = path.join(내보낼방(c, 'telemetry'), 'synk-auto-1-wal.json');
  const previous = JSON읽기(dest, null)?.evidence;
  const now = Date.now();
  const evidence = rows.map(({ source, date, native, fallback, firstObservedAtMs, lastObservedAtMs, coveredSeconds }) => {
    if (source !== 'synk-auto-1/wal' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        ![native, fallback, firstObservedAtMs, lastObservedAtMs, coveredSeconds].every(n => Number.isSafeInteger(n) && n >= 0) ||
        native + fallback < 1 || coveredSeconds > 86400 || firstObservedAtMs > lastObservedAtMs ||
        [firstObservedAtMs, lastObservedAtMs].some(t => new Date(t).toISOString().slice(0, 10) !== date))
      throw Error('WAL_TELEMETRY_INVALID');
    const row = { source, date, native, fallback, firstObservedAtMs, lastObservedAtMs };
    // 이미 확인한 연속 가동 구간은 재부팅 뒤에도 잃지 않는다. 두 구간을 더하지 않는다.
    const prior = Array.isArray(previous) && previous.find(x => x?.date === date && x.source === source);
    if (Number.isSafeInteger(prior?.coveredSeconds) && prior.coveredSeconds <= 86400)
      coveredSeconds = Math.max(coveredSeconds, prior.coveredSeconds);
    return { ...row, coveredSeconds };
  });
  원자JSON(dest, { updatedAt: new Date(now).toISOString(), evidence }, 0o640);
}
