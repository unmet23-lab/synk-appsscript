import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { 가리기, JSON읽기, 원자JSON, 서울날 } from '../lib/공통.mjs';
import {
  도구, 노드, JSON풀기, 시한, 링크오류, 링크없는폴더, 링크없이만들기, 원자내보내기, 내보낼방, 날판정읽기, 보통파일들, 시각꼴, 보관이름, 원래이름, 줄기,
  안전이름, 덮지않고옮기기, 보관하기, 정한자리로, 링크비켜두기, 회차넣기,
} from './shared.mjs';

// ---------- frontier-radar ----------

export const 후보최대 = 20;
export const 후보오류최대 = 3;

/** 관문 출력의 판정값(GA4): status · decision · verdict 가운데 비어 있지 않은 문자열이 하나는 있어야 한다. */
function 판정키(j) {
  if (!j || typeof j !== 'object') return null;
  for (const k of ['status', 'decision', 'verdict']) if (typeof j[k] === 'string' && j[k].trim()) return j[k].trim();
  return null;
}

/**
 * 끝 코드 0으로만 나올 수 있는 진행 · 통과 판정(r3 GA1 · GA10). 앞 넷은 tools/기술흡수관문.mjs가 실제로 끝 코드 0으로 내는 값이고,
 * 나머지는 다른 판본 관문의 통과 계열 이름이다. 관문은 이 밖의 모든 판정(REJECTED_WITH_REOPEN · BLOCKED · APPROVAL_REQUIRED · ROLLED_BACK · FROZEN_DROP …)을 끝 코드 3으로 낸다.
 */
export const 통과판정 = Object.freeze(['SANDBOX_BENCHMARKING', 'CANARY_ASSIMILATED', 'CANARY_DRAINING', 'ACTIVE_ASSIMILATED', 'PASS', 'PASSED', 'APPROVED', 'CANARY', 'AUTO_ADOPTED', 'OBSERVE', 'SHADOW', 'ADOPT', 'ADOPTED']);

/**
 * 끝 코드 3으로만 나올 수 있는 정상 거절 · 보류 · 멈춤 판정(r4 GA1 · GA7 · GA10). 앞 여덟은 tools/기술흡수관문.mjs가 실제로 끝 코드 3으로 내는 값
 * (REJECTED_WITH_REOPEN · REJECTED · FROZEN_DROP · BENCHMARK_APPROVAL_REQUIRED · APPROVAL_REQUIRED · BLOCKED · CANARY_STATE_INVALID · ROLLED_BACK)이고,
 * 나머지는 다른 판본 관문의 거절 계열 이름이다. 이 목록 밖의 값(SUCCESS 등)이 끝 코드 3으로 오면 모순으로 보고 오류로 다시 시도한다.
 */
export const 거절판정 = Object.freeze([
  'REJECTED_WITH_REOPEN', 'REJECTED', 'FROZEN_DROP', 'BENCHMARK_APPROVAL_REQUIRED', 'APPROVAL_REQUIRED', 'BLOCKED', 'CANARY_STATE_INVALID', 'ROLLED_BACK',
  'REJECT', 'DENIED', 'HOLD', 'PAUSED', 'MANUAL_REVIEW', 'FAILED', 'STOP', 'VETOED', 'DEFERRED', 'FROZEN_REJECTED', 'BENCHMARK_FAILED',
]);
const 승인지문맞나 = (v) => typeof v === 'string' && /^[a-f0-9]{64}$/i.test(v);

/** 끝 코드와 판정값을 함께 본다 → 정상 판정 { status, reason, … } 또는 { status: 'ERROR', reason } */
function 관문판정(r, j) {
  if (r.timedOut) return { status: 'ERROR', reason: 'TIMEOUT' };
  if (r.code !== 0 && r.code !== 3) return { status: 'ERROR', reason: `EXIT_${r.code}` };
  const 값 = 판정키(j);
  if (!값) return { status: 'ERROR', reason: 'NO_VERDICT' };
  const 큰 = 값.toUpperCase();
  if (큰 === 'ERROR') return { status: 'ERROR', reason: 'GATE_ERROR', gateStatus: 값 };
  // 끝 코드 0은 통과 목록만, 끝 코드 3은 거절 목록만 정상이다. 어긋나거나 어느 목록에도 없으면 모순이라 오류로 다시 시도한다
  if (!(r.code === 0 ? 통과판정 : 거절판정).includes(큰)) return { status: 'ERROR', reason: 'EXIT_VERDICT_MISMATCH', gateStatus: 값 };
  // r4 GA7: 승인 대기 판정은 64자 hex 승인 지문이 꼭 있어야 하고, 다른 판정도 지문 칸이 있으면 같은 형식이어야 한다(true · 빈 값 · 짧은 값은 오류)
  const 지문있음 = j.approval_bundle_sha256 !== undefined && j.approval_bundle_sha256 !== null;
  if ((큰 === 'APPROVAL_REQUIRED' || 지문있음) && !승인지문맞나(j.approval_bundle_sha256)) return { status: 'ERROR', reason: 'INVALID_APPROVAL_SHA256', gateStatus: 값 };
  return { status: 값, reason: j.reason || null, assimilation_id: j.assimilation_id || null, ...(지문있음 ? { approval_bundle_sha256: j.approval_bundle_sha256.toLowerCase() } : {}) };
}

/** 앞 날짜 파일을 회차 목록으로 올린다: 신형 { runs } 그대로, 구형 단일 판정({ verdicts } 또는 { items })은 회차 하나로(r3 GA3). */
function 레이더회차들(앞) {
  if (!앞) return [];
  if (Array.isArray(앞.runs)) return 앞.runs.filter((x) => x && typeof x === 'object');
  const 목록 = Array.isArray(앞.verdicts) ? 앞.verdicts : Array.isArray(앞.items) ? 앞.items : null;
  if (!목록) return [];
  const { schema: _s, items: _i, ...rest } = 앞;
  return [{ ...rest, verdicts: 목록, processed: Number.isFinite(앞.processed) ? 앞.processed : 목록.length }];
}

/**
 * 선점 · 보관 파일을 candidates/<이름>으로 되돌린다(r4 GA2 · GA9). 되돌리기 직전에 data/frontier/candidates까지 링크가 아닌지 다시 보고,
 * 링크이거나 폴더가 없거나 같은 이름 자리가 이미 차 있으면(링크 포함) candidates/에 쓰지 않고 data/frontier/failed/로 격리한다 → 'candidates/<이름>' | 'failed/<보관 이름>'
 */
function 후보로되돌리기(c, 칸, 후보방, src, 이름, ms) {
  try {
    if (링크없는폴더(c.p.data, 후보방) === 'ok') {
      const dest = path.join(후보방, 이름);
      let 빔 = false;
      try { fs.lstatSync(dest); } catch (e) { if (e?.code === 'ENOENT') 빔 = true; else throw e; }
      if (빔) { 덮지않고옮기기(src, dest); return `candidates/${이름}`; }
    }
  } catch (e) { if (!(e instanceof 링크오류) && e?.code !== 'EEXIST' && e?.code !== 'ENOENT') throw e; }
  return `failed/${보관하기(src, 링크없이만들기(c.p.data, path.join(칸, 'failed')), 줄기(이름), ms)}`;
}

/**
 * GA5: 공급기가 성공한 회차의 리포 머리 · 날을 feeder-seen.json에 덧붙인다(공급기가 쓴 seen은 그대로 둔다).
 * 이력이 링크 · 깨짐이면 손대지 않는다(다음 회차가 그냥 다시 훑는다). 같은 폴더 임시 파일 → rename으로 원자 저장한다.
 */
function 공급머리적기(c, 파일, head, day) {
  try {
    if (!fs.lstatSync(파일).isFile()) return;
    const j = JSON.parse(fs.readFileSync(파일, 'utf8'));
    if (!j || typeof j !== 'object' || !j.seen || typeof j.seen !== 'object') return;
    const tmp = path.join(path.dirname(파일), `.feeder-seen.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
    try {
      fs.writeFileSync(tmp, `${JSON.stringify({ ...j, lastSyncedRepoHead: String(head).slice(0, 80), lastFedDay: day }, null, 1)}\n`, { flag: 'wx', mode: 0o640 });
      fs.renameSync(tmp, 파일);
    } finally { fs.rmSync(tmp, { force: true }); }
  } catch (e) { c.log(`[frontier-radar] 공급 머리 기록 건너뜀(${가리기(e?.code || 'ERROR', 40)})`); }
}

async function frontierRadar(c) {
  const 칸 = path.join(c.p.data, 'frontier');
  const 후보방 = path.join(칸, 'candidates');
  const 처리방경로 = path.join(칸, 'processing');
  const 링크실패 = (e) => ({ status: 'failed', code: e.code, error: e.message });
  let 잔여 = [];
  try {
    링크없는폴더(c.p.data, 후보방);
    // r4 GA4: 단위 잠금 안에서 시작했는데 processing/에 남은 보통 .json은 앞 회차가 선점 직후 비정상 종료하며 남긴 후보다. 링크는 따라가지 않는다
    if (링크없는폴더(c.p.data, 처리방경로) === 'ok') 잔여 = 보통파일들(처리방경로, (n) => n.endsWith('.json'));
  } catch (e) { if (e instanceof 링크오류) return 링크실패(e); throw e; }
  let 전체 = 보통파일들(후보방, (n) => n.endsWith('.json'));
  let 찾음 = 전체.length + 잔여.length;
  const 공급기 = () => fs.existsSync(도구(c.p.repo, 'tools/신기술후보공급.mjs'));
  // GA11: 후보가 없고 공급기(tools/신기술후보공급.mjs)도 없으면 리포를 맞추지 않고 바로 끝낸다(잔여 후보가 있으면 끝내지 않는다)
  if (!찾음 && !공급기()) return { status: 'ok', code: 'NO_CANDIDATES', detail: { count: 0 } };
  const sync = c.sync();
  if (!fs.existsSync(도구(c.p.repo, 'tools/기술흡수관문.mjs'))) return { status: 'skipped', code: 'NO_FRONTIER_SCRIPT', detail: { totalFound: 찾음, repo: sync.head || null } };
  // 트랙 2(12-12): 공급기가 있으면 공개 원천의 새 후보를 candidates/에 덧붙인다(이미 공급한 항목은 feeder-seen.json으로 거른다).
  // 공급기 오류는 로그만 남기고(Fail-Open) 이미 있는 후보 심사를 이어 간다. 링크 폴더는 기존 규율대로 거부한다
  let autoFedCount = 0, 공급경고 = null, 공급함 = false, 공급생략 = false;
  if (공급기()) {
    공급함 = true;
    const 이력자리 = path.join(칸, 'feeder-seen.json');
    const 오늘 = new Date(c.now() + 9 * 3600_000).toISOString().slice(0, 10);
    // GA5: 리포 머리와 날이 앞 회차 공급 때와 같고 후보도 없으면 공개 원천이 그대로이니 다시 훑지 않는다(머리가 바뀌거나 모르면 늘 훑는다)
    if (!찾음 && sync.head) {
      const 앞 = (() => { try { return fs.lstatSync(이력자리).isFile() ? JSON읽기(이력자리, null) : null; } catch { return null; } })();
      공급생략 = 앞?.lastSyncedRepoHead === sync.head && 앞?.lastFedDay === 오늘;
    }
    // GA4: 공급 전에 이미 있던 후보 이름을 기억한다. 공급기가 실패하면(비0 · 시한) 그새 생긴 후보는 이번 회차에 심사하지 않는다
    const 기존후보 = new Set(전체);
    if (!공급생략) {
      try {
        링크없이만들기(c.p.data, 후보방);
        const fr = await 노드(c, c.p.repo, 'tools/신기술후보공급.mjs', ['--저장소', c.p.repo, '--후보방', 후보방, '--이력', 이력자리, '--최대', '10', '--현재', String(c.now()), '--json'], { timeoutMs: 시한(c, 3, 1) });
        if (fr.code === 0 && !fr.timedOut) {
          const fOut = JSON풀기(fr.out);
          autoFedCount = Math.max(0, Math.trunc(Number(fOut?.written) || 0));
          // A1 · GA2: 상한(--최대 10)에 걸려 못 쓴 후보가 남았으면 머리 · 날을 적지 않는다(다음 회차가 같은 머리 · 같은 날에도 11번째부터 이어 공급한다)
          const 소진 = !!fOut && fOut.truncated !== true && !(Number(fOut.remaining) > 0) && autoFedCount < 10;
          if (sync.head && 소진) 공급머리적기(c, 이력자리, sync.head, 오늘);
        } else 공급경고 = fr.timedOut ? 'TIMEOUT' : `EXIT_${fr.code}`;
      } catch (e) {
        if (e instanceof 링크오류) return 링크실패(e);
        공급경고 = 가리기(e?.code || e?.message || 'ERROR', 80);
      }
    }
    if (공급경고) c.log(`[frontier-radar] 후보 자동 공급 실패(${공급경고}) — 공급 전부터 있던 후보만 심사한다`);
    전체 = 보통파일들(후보방, (n) => n.endsWith('.json'));
    if (공급경고) 전체 = 전체.filter((n) => 기존후보.has(n));
    찾음 = 전체.length + 잔여.length;
    if (!찾음) return { status: 'ok', code: 'NO_CANDIDATES', detail: { count: 0, autoFedCount, ...(공급경고 ? { autoFeedError: 공급경고, feederError: 공급경고 } : {}), ...(공급생략 ? { feederSkipped: 'SAME_REPO_HEAD' } : {}), repo: sync.head || null } };
  }
  const 공급표시 = 공급함 ? { autoFedCount, ...(공급경고 ? { autoFeedError: 공급경고, feederError: 공급경고 } : {}) } : {};
  // GA3 · A3: 오류 이력(errors.json)이 없는 후보를 먼저, 오류 난 후보는 적게 실패한 것부터 고른다 — 앞쪽 실패 후보가 뒤를 영구히 막지 않는다
  const 이력파일 = path.join(칸, 'errors.json');
  const 이력 = (() => { try { return fs.lstatSync(이력파일).isFile() ? (JSON읽기(이력파일, {}) || {}) : {}; } catch { return {}; } })();
  const 오류수 = (n) => Number(이력[n]?.count) || 0;
  // r4 GA4: 잔여 후보를 예산(후보최대) 안에서 먼저 넣는다
  const 고른잔여 = 잔여.slice(0, 후보최대);
  const 고름 = [...전체].sort((a, b) => 오류수(a) - 오류수(b) || (a < b ? -1 : a > b ? 1 : 0)).slice(0, 후보최대 - 고른잔여.length);
  let 처리방;
  try { 처리방 = 링크없이만들기(c.p.data, 처리방경로); } catch (e) { if (e instanceof 링크오류) return 링크실패(e); throw e; }
  const 판정 = [];
  let 멈춤 = null, 사라짐 = 0;
  const 대상 = [...고른잔여.map((n) => ({ n, 잔여: true })), ...고름.map((n) => ({ n, 잔여: false }))];
  for (const { n: 원, 잔여: 이어 } of 대상) {
    // r3 GA2 · GA9: 실행 직전마다 data/frontier · candidates · 대상 파일이 링크가 아닌지 다시 보고, processing/<고유 이름>으로 원자 선점한다.
    // 관문에는 선점한 불변 파일만 넘긴다(실행 중 candidates를 링크로 바꾸거나 같은 이름으로 덮어써도 판정 대상이 바뀌지 않는다)
    const n = 이어 ? 원래이름(원) : 원;
    let claimed;
    try {
      링크없는폴더(c.p.data, 후보방);
      링크없는폴더(c.p.data, 처리방);
      if (이어) {
        claimed = path.join(처리방, 원);
        const st = fs.lstatSync(claimed);
        if (st.isSymbolicLink() || !st.isFile()) { 사라짐 += 1; continue; }
      } else {
        const src = path.join(후보방, n);
        const st = fs.lstatSync(src);
        if (st.isSymbolicLink() || !st.isFile()) { 사라짐 += 1; continue; } // 링크 파일은 따라가지도 옮기지도 않는다
        claimed = path.join(처리방, 보관이름(안전이름(n), c.now()));
        fs.renameSync(src, claimed);
        const st2 = fs.lstatSync(claimed);
        if (st2.isSymbolicLink() || !st2.isFile()) { 링크비켜두기(c, 칸, claimed, 안전이름(n)); throw new 링크오류(`frontier/candidates/${n}`); }
      }
    } catch (e) {
      if (e?.code === 'ENOENT') { 사라짐 += 1; continue; } // 그새 다른 곳으로 옮겨졌다
      if (e instanceof 링크오류) { 멈춤 = e; break; }
      throw e;
    }
    const r = await 노드(c, c.p.repo, 'tools/기술흡수관문.mjs', [claimed, '--카나리원장', path.join(칸, '활성카나리.json'), '--json'], { timeoutMs: 시한(c, 8, 1) });
    판정.push({ file: n, exit: r.code, ...관문판정(r, JSON풀기(r.out)), ...(이어 ? { recoveredFromProcessing: true } : {}), claimed });
  }
  if (!판정.length) return 멈춤 ? 링크실패(멈춤) : { status: 'ok', code: 'NO_CANDIDATES', detail: { count: 0, totalFound: 찾음, vanished: 사라짐, ...공급표시 } };
  const now = c.now(), ranAt = new Date(now).toISOString();
  const 되돌리기 = (src, 이름) => 후보로되돌리기(c, 칸, 후보방, src, 이름, now);
  // r3 GA3 · r4 GA8: 내보낼 자리와 앞 회차를 먼저 준비한다. 여기서 실패하면 아무것도 옮기지 않았으니 선점 후보를 모두 candidates/로(링크면 failed/로) 되돌린다
  let 날, dest, 앞회차;
  try {
    날 = 서울날(now);
    dest = 내보낼방(c, 'frontier');
    앞회차 = 레이더회차들(날판정읽기(c, 'frontier', 날));
  } catch (e) {
    for (const v of 판정) { try { 되돌리기(v.claimed, v.file); } catch { /* processing/에 남으면 다음 회차가 이어받는다 */ } }
    throw e;
  }
  // r4 GA8: 정상 판정 후보는 먼저 done/으로 옮겨 실제로 안착한 이름을 적는다. 옮기기가 실패한 후보만 ERROR(ARCHIVE_FAILED)로 바꾼다
  const 끝방 = 링크없이만들기(c.p.data, path.join(칸, 'done'));
  const 끝 = [];
  for (const v of 판정) {
    if (v.status === 'ERROR') continue;
    try {
      const 이름 = 보관하기(v.claimed, 끝방, 줄기(v.file), now);
      v.archived = `done/${이름}`;
      끝.push({ v, at: path.join(끝방, 이름) });
    } catch (e) {
      Object.assign(v, { status: 'ERROR', reason: 'ARCHIVE_FAILED', archiveError: 가리기(e?.code || e?.message || 'ERROR', 80) });
    }
  }
  // 오류 후보는 done/으로 보내지 않는다: 후보오류최대번 쌓이면 failed/로(<날>.json을 쓴 뒤 옮긴다), 아니면 candidates/로 되돌려 다시 시도한다
  const 새이력 = { ...이력 };
  const 실패로 = [];
  for (const v of 판정) {
    if (v.status !== 'ERROR') { delete 새이력[v.file]; continue; }
    v.errorCode = v.reason;
    const count = 오류수(v.file) + 1;
    if (count < 후보오류최대) {
      v.archived = 되돌리기(v.claimed, v.file);
      if (v.archived.startsWith('candidates/')) { 새이력[v.file] = { count, lastAt: ranAt, lastReason: v.reason }; continue; }
      delete 새이력[v.file];
      continue;
    }
    v.archived = `failed/${보관이름(줄기(v.file), now)}`;
    실패로.push(v);
    delete 새이력[v.file];
  }
  const 오류 = 판정.filter((x) => x.status === 'ERROR').length;
  const 옮김 = 판정.filter((x) => !String(x.archived || '').startsWith('candidates/')).length;
  const remaining = Math.max(0, 찾음 - 옮김 - 사라짐);
  const 요약 = { totalFound: 찾음, totalPending: 찾음, processed: 판정.length, remaining, truncated: 찾음 > 후보최대, ...(고른잔여.length ? { recoveredFromProcessing: 고른잔여.length } : {}) };
  const 남길 = 판정.map(({ claimed: _c, ...v }) => v);
  const runId = `${시각꼴(now)}-${crypto.randomBytes(4).toString('hex')}`;
  const 이번 = { runId, ranAt, count: 판정.length, errors: 오류, ...요약, ...공급표시, ...(멈춤 ? { stoppedBy: 멈춤.code } : {}), verdicts: 남길 };
  const runs = 회차넣기(앞회차, 이번);
  const totalDayProcessed = runs.reduce((s, x) => s + (Number(x.processed) || (Array.isArray(x.verdicts) ? x.verdicts.length : 0)), 0);
  const 스키마 = 'synk-auto-frontier-radar/v2';
  // <날>.json을 원자 저장한다. 실패하면 done/에 옮긴 후보와 failed/로 갈 후보를 candidates/로(링크면 failed/로) 되돌려 판정을 잃지 않는다
  try {
    원자내보내기(path.join(dest, `${날}.json`), { schema: 스키마, date: 날, ...이번, totalDayProcessed, runCount: runs.length, runs }, 'frontier');
  } catch (e) {
    for (const { v, at } of 끝) { try { 되돌리기(at, v.file); } catch { /* done/에 남는다 */ } }
    for (const v of 실패로) { try { 되돌리기(v.claimed, v.file); } catch { /* processing/에 남으면 다음 회차가 이어받는다 */ } }
    throw e;
  }
  // r4 GA8: <날>.json에 기록한 뒤에는 되돌리지 않는다. 오류 이력 · 마지막 오류 후보의 failed/ 이동을 마치고 latest.json을 쓴다(실패하면 오류만 전파한다)
  const 전체이름 = new Set([...전체, ...잔여.map(원래이름)]);
  for (const n of Object.keys(새이력)) if (!전체이름.has(n)) delete 새이력[n];
  원자JSON(이력파일, 새이력, 0o640);
  const 실패방 = 실패로.length ? 링크없이만들기(c.p.data, path.join(칸, 'failed')) : null;
  for (const v of 실패로) v.archived = `failed/${정한자리로(v.claimed, 실패방, v.archived.slice('failed/'.length), 줄기(v.file), now)}`;
  원자내보내기(path.join(dest, 'latest.json'), { schema: 스키마, ...이번, todayDate: 날, todayRunCount: runs.length, totalDayProcessed }, 'frontier');
  const detail = { runId, count: 판정.length, errors: 오류, ...요약, day: 날, repo: sync.head || null, syncWarning: sync.warning || null, ...공급표시 };
  if (멈춤) return { ...링크실패(멈춤), detail };
  if (오류 === 판정.length) return { status: 'failed', code: 'ALL_CANDIDATES_FAILED', detail };
  // GA10: 일부만 실패한 회차는 운영 상태에서 따로 보이게 한다
  return { status: 'ok', code: 오류 > 0 ? 'PARTIAL_ERRORS' : null, detail };
}

export { frontierRadar };
