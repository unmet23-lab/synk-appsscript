import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { 목록읽기, JSON읽기, 원자JSON, 상태들, 못돈건너뜀 } from '../lib/공통.mjs';
import { 시간, 알리기, 링크없는폴더, 링크오류 } from './shared.mjs';
import { exportWal } from './nightly-qa.mjs';
import { 링크없는폴더 as 링크없는길 } from '../../lib/원장스풀공유.mjs';

// ---------- SYNK-Fluency-1 그림자 자문 통계 내보내기 ----------
// 댓글 회차가 state/sns-comment-auto/fluency-advisory.json에 남긴 적중 통계에서 recordedKeys(지문)를 뺀 숫자만 PC로 보낸다.
const 자문스키마 = 'synk-fluency-advisory/v1';
const 자문판정 = ['auto_reply', 'spam_deleted', 'escalated', 'hold_review'];
const 자문상한 = 32768;
const 자문오류 = (code) => Object.assign(new Error(code), { code });
const 셈 = (n) => Number.isSafeInteger(n) && n >= 0;
const 맨객체 = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const ISO꼴 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

/** 엄격한 ISO-8601 UTC만 정규화해 돌려준다(RFC 1123 · 이메일 섞인 글 · 달력에 없는 날은 null). 댓글고유진단.정규ISO와 같은 기준. */
function 정규ISO(updatedAt) {
  if (typeof updatedAt !== 'string' || !ISO꼴.test(updatedAt)) return null;
  const ms = Date.parse(updatedAt);
  if (!Number.isFinite(ms)) return null;
  const 정규 = new Date(ms).toISOString();
  return 정규.slice(0, 19) === updatedAt.slice(0, 19) ? 정규 : null;
}

/** 유효한 자문 통계 → 무PII 요약(recordedKeys 제외), 아니면 null(순수). */
export function 자문요약(v) {
  if (!맨객체(v) || v.schema !== 자문스키마) return null;
  const { total, hits, misses, agreed, disagreed } = v;
  if (![total, hits, misses, agreed, disagreed].every(셈) || total !== hits + misses || agreed + disagreed !== hits) return null;
  const updatedAt = 정규ISO(v.updatedAt);
  if (!updatedAt || !맨객체(v.byVerdict)) return null;
  const keys = v.recordedKeys ?? [];
  if (!Array.isArray(keys) || keys.length > 256 || !keys.every((k) => typeof k === 'string' && /^[0-9a-f]{16,64}$/.test(k)) ||
      new Set(keys).size !== keys.length) return null;
  const byVerdict = {}, 합 = { total: 0, hits: 0, agreed: 0 };
  for (const [verdict, row] of Object.entries(v.byVerdict)) {
    if (!자문판정.includes(verdict) || !맨객체(row) || ![row.total, row.hits, row.agreed].every(셈) ||
        row.agreed > row.hits || row.hits > row.total) return null;
    byVerdict[verdict] = { total: row.total, hits: row.hits, agreed: row.agreed };
    for (const k of Object.keys(합)) 합[k] += row[k];
  }
  if (합.total !== total || 합.hits !== hits || 합.agreed !== agreed) return null;
  return { schema: 자문스키마, updatedAt, total, hits, misses, agreed, disagreed, byVerdict };
}

/** 통계가 없으면 null, 내보냈으면 'ok'. 링크 · 크기 · 꼴이 틀리면 코드만 담은 오류를 던진다. */
export function exportFluencyAdvisory(c) {
  if (!c?.p?.state || !c.p.exports) return null;
  const dir = path.join(c.p.state, 'sns-comment-auto');
  const src = path.join(dir, 'fluency-advisory.json');
  try { if (링크없는길(c.p.state, dir) === 'missing') return null; } catch { throw 자문오류('FLUENCY_ADVISORY_SYMLINK'); }
  const st = fs.lstatSync(src, { throwIfNoEntry: false });
  if (!st) return null;
  if (st.isSymbolicLink() || !st.isFile()) throw 자문오류('FLUENCY_ADVISORY_SYMLINK');
  if (st.size > 자문상한) throw 자문오류('FLUENCY_ADVISORY_TOO_LARGE');
  let fd;
  try { fd = fs.openSync(src, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0)); } catch (e) {
    if (e?.code === 'ENOENT') return null;
    throw 자문오류(e?.code === 'ELOOP' ? 'FLUENCY_ADVISORY_SYMLINK' : 'FLUENCY_ADVISORY_READ_FAILED');
  }
  let 값;
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.ino !== st.ino || opened.dev !== st.dev) throw 자문오류('FLUENCY_ADVISORY_SYMLINK');
    if (opened.size > 자문상한) throw 자문오류('FLUENCY_ADVISORY_TOO_LARGE');
    try { 값 = JSON.parse(fs.readFileSync(fd, 'utf8').replace(/^\uFEFF/, '')); } catch { throw 자문오류('FLUENCY_ADVISORY_INVALID'); }
  } finally { fs.closeSync(fd); }
  const 요약 = 자문요약(값);
  if (!요약) throw 자문오류('FLUENCY_ADVISORY_INVALID');
  const outDir = path.join(c.p.exports, 'telemetry');
  const dest = path.join(outDir, 'fluency-advisory.json');
  try {
    // setgid는 tmpfiles가 관리한다. RestrictSUIDSGID는 이미 있는 폴더에도 setgid mkdir을 거부한다.
    링크없는길(c.p.exports, outDir);
    fs.mkdirSync(outDir, { recursive: true, mode: 0o750 });
    if (링크없는길(c.p.exports, outDir) !== 'ok') throw Error('missing');
    if (fs.lstatSync(dest, { throwIfNoEntry: false })?.isSymbolicLink()) throw new 링크오류(dest);
  } catch (e) {
    throw 자문오류(e instanceof 링크오류 ? 'FLUENCY_ADVISORY_SYMLINK' : 'FLUENCY_ADVISORY_EXPORT_DIR');
  }
  // 바뀐 것이 없으면 다시 쓰지 않는다(mtime을 지켜 PC 받기가 「그대로」로 본다).
  const 새바이트 = Buffer.from(JSON.stringify(요약, null, 2) + '\n', 'utf8');
  let 옛바이트 = null;
  try { 옛바이트 = fs.readFileSync(dest); } catch { /* 처음 내보냄 */ }
  if (옛바이트 && 옛바이트.equals(새바이트)) return 'ok';
  // 비교한 바이트 그대로 원자적으로 쓴다(직렬화 꼴이 달라 매번 다시 쓰는 일이 없게).
  const tmp = path.join(outDir, `.fluency-advisory-${process.pid}-${crypto.randomBytes(6).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(tmp, 새바이트, { flag: 'wx', mode: 0o640 });
    fs.renameSync(tmp, dest);
  } catch { throw 자문오류('FLUENCY_ADVISORY_WRITE_FAILED'); } finally { fs.rmSync(tmp, { force: true }); }
  return 'ok';
}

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
  // 그림자 자문 통계는 있을 때만 내보낸다. 실패해도 오류 코드만 남기고 건강 판정과 알림은 그대로 둔다.
  try {
    if (exportFluencyAdvisory(c) === 'ok') detail.fluencyAdvisoryExport = 'ok';
  } catch (error) {
    const code = error?.code;
    detail.fluencyAdvisoryExport = typeof code === 'string' && /^FLUENCY_ADVISORY_[A-Z_]{1,40}$/.test(code) ? code : 'FLUENCY_ADVISORY_EXPORT_FAILED';
  }
  return ok ? { status: 'ok', code: 걸림.length ? 'NOTIFIED' : null, detail } : { status: 'failed', code: 'SEND_FAILED', detail };
}

export { health };
