import fs from 'node:fs';
import path from 'node:path';
import { 목록읽기, JSON읽기, 원자JSON, 상태들, 못돈건너뜀 } from '../lib/공통.mjs';
import { 시간, 알리기, 링크없는폴더 } from './shared.mjs';
import { exportWal } from './nightly-qa.mjs';

/** 디스크 · 스왑을 읽는다(못 읽으면 null). */
export function 기계상태(p) {
  const out = { diskFree: null, diskTotal: null, swapTotalKB: null, swapFreeKB: null };
  try { const s = fs.statfsSync(p.root); out.diskFree = s.bavail * s.bsize; out.diskTotal = s.blocks * s.bsize; } catch { /* 못 읽음 */ }
  try {
    const t = fs.readFileSync('/proc/meminfo', 'utf8');
    out.swapTotalKB = Number(/^SwapTotal:\s+(\d+)/m.exec(t)?.[1]);
    out.swapFreeKB = Number(/^SwapFree:\s+(\d+)/m.exec(t)?.[1]);
  } catch { /* 리눅스 아님 */ }
  return out;
}

/** 건강 판정(순수). 할 일이 없어 건너뛴 회차도 제대로 돈 것으로 센다. 처음 본 뒤 max(24시간, 기한)까지는 기다린다. 일시정지(paused) 단위는 보지 않는다. */
export function 건강판정(units, runs, firstSeen = {}, now = Date.now(), sys = {}, keyHealth = null) {
  const 걸림 = [], seen = { ...firstSeen };
  for (const u of units) {
    if (u.id === 'health' || u.paused === true) continue;
    if (!seen[u.id]) seen[u.id] = new Date(now).toISOString();
    const r = runs[u.id] || null;
    if (r && r.consecutiveFailures >= 2) { 걸림.push({ id: u.id, 까닭: `${r.consecutiveFailures}번 잇달아 실패했어요(${r.lastCode || '까닭 코드 없음'})` }); continue; }
    if (r?.lastHealthyAt) {
      const h = (now - Date.parse(r.lastHealthyAt)) / 시간;
      if (h > u.maxAgeHours) 걸림.push({ id: u.id, 까닭: `제대로 돈 지 ${Math.floor(h)}시간 지났어요(기한 ${u.maxAgeHours}시간${못돈건너뜀.has(r.lastCode) ? ', 다른 회차가 길어 밀림' : ''})` });
    } else if (now - Date.parse(r?.firstRunAt || seen[u.id]) > Math.max(24, u.maxAgeHours) * 시간) {
      걸림.push({ id: u.id, 까닭: r ? `아직 한 번도 성공하지 못했어요(${r.lastCode || r.lastStatus})` : '한 번도 돌지 않았어요' });
    }
  }
  if (Number.isFinite(sys.diskFree) && sys.diskTotal && (sys.diskFree < 3e9 || sys.diskFree / sys.diskTotal < 0.1)) 걸림.push({ id: '디스크', 까닭: `남은 자리가 ${(sys.diskFree / 1e9).toFixed(1)}GB예요` });
  if (Number.isFinite(sys.swapTotalKB)) {
    if (!sys.swapTotalKB) 걸림.push({ id: '스왑', 까닭: '꺼져 있어요(4GB여야 해요)' });
    else if (sys.swapFreeKB / sys.swapTotalKB < 0.05) 걸림.push({ id: '스왑', 까닭: '거의 다 찼어요' });
  }
  if (keyHealth && keyHealth.ok === false) 걸림.push({ id: 'Claude 키', 까닭: '쓸 수 있는 무료 크레딧 키가 없어요' });
  return { 걸림, firstSeen: seen };
}

async function health(c) {
  const file = path.join(c.p.state, 'health.json');
  const old = JSON읽기(file, {}) || {};
  const { 걸림, firstSeen } = 건강판정(목록읽기().units, 상태들(c.p), old.firstSeen || {}, c.now(), c.sys(c.p), JSON읽기(path.join(c.p.state, 'claude-key-health.json'), null));
  let ok = true;
  if (걸림.length) ok = await 알리기(c, [`[SYNK 자동화 서버] 점검에서 ${걸림.length}건이 걸렸어요.`, ...걸림.map((x) => `· ${x.id}: ${x.까닭}`), '자세히: node tools/자동화서버/설치.mjs --확인'].join('\n'));
  원자JSON(file, { firstSeen, checkedAt: new Date(c.now()).toISOString(), issues: 걸림 }, 0o660);
  const detail = { issues: 걸림.length };
  // UTC 자정 직후 전날의 연속 관측을 다시 확인한다. 실패해도 건강 판정과 알림은 유지한다.
  if (typeof c.run === 'function' && c.p?.repo) {
    try {
      const dir = path.join(c.p.repo, 'tools', 'worker-loop');
      if (링크없는폴더(c.p.repo, dir) === 'ok' && fs.lstatSync(path.join(dir, 'wal-telemetry.cjs'), { throwIfNoEntry: false })?.isFile()) {
        // 실행기만 주입한 경우에도 부모의 환경이나 자격을 물려주지 않는다.
        await exportWal(typeof c.childEnv === 'function' ? c : { ...c, node: c.node ?? process.execPath, childEnv: extra => extra });
        detail.walExport = 'ok';
      }
    } catch (error) {
      // 자식의 출력이나 경로가 섞일 수 있는 오류 문장은 상태 기록에 싣지 않는다.
      const known = ['WAL_PROBE_MISSING', 'WAL_PROBE_FAILED', 'WAL_TELEMETRY_EMPTY', 'WAL_TELEMETRY_INVALID'];
      const code = error?.code || (known.includes(error?.message) ? error.message : null);
      detail.walExport = typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,63}$/.test(code) ? code : 'WAL_EXPORT_FAILED';
    }
  }
  return ok ? { status: 'ok', code: 걸림.length ? 'NOTIFIED' : null, detail } : { status: 'failed', code: 'SEND_FAILED', detail };
}

export { health };
