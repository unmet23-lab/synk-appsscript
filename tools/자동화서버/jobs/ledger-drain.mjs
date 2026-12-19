import { takeSegments, pendingFiles } from './agent-spool.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { HERE, 가린끝, JSON읽기 } from '../lib/공통.mjs';
import { 결과로, JSON풀기, 시한, 꺼짐값, 링크오류, 링크없는폴더 } from './shared.mjs';

// 원장 드레인 도구는 root만 고치는 앱 묶음의 것만 쓴다. 공용 리포(synk-auto가 쓸 수 있는 자리)의 스크립트는 드레인 자격과 함께 실행하지 않는다(GA2).
export const 원장드레인도구 = path.resolve(HERE, '../../원장드레인.mjs');

/** 드레인 자격: 환경(SYNK_SUPABASE_URL + SYNK_SUPABASE_SERVICE_ROLE_KEY) 또는 LoadCredential 자리의 tier4-drain.json. 비밀 폴더(InaccessiblePaths)는 직접 읽지 않는다. */
export function 드레인자격(c) {
  const url = String(c.env.SYNK_SUPABASE_URL || '').trim(), key = String(c.env.SYNK_SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (url && key) return { url, serviceRoleKey: key };
  if (!c.p.cred) return null;
  const j = JSON읽기(path.join(c.p.cred, 'tier4-drain.json'), null);
  return j && typeof j.url === 'string' && j.url.trim() && typeof j.serviceRoleKey === 'string' && j.serviceRoleKey.trim() ? { url: j.url.trim(), serviceRoleKey: j.serviceRoleKey.trim() } : null;
}

/**
 * 원장 드레인: 공용 리포를 맞추지도(c.sync) 실행하지도 않는다(GA2). root 소유 앱 묶음의 원장드레인도구(c.drainTool)가 있을 때만 돈다.
 * 자격 · 도구가 없으면 skipped(건강 판정에서 정상 가동으로 센다, A5).
 */
async function ledgerDrain(c) {
  if (꺼짐값(c.env.SYNK_TIER4_TRACE_V1)) return { status: 'ok', code: 'MANUAL_PAUSED', detail: { pausedByEnv: true } };
  const primarySpool = path.join(c.p.data, 'ledger-spool');
  const candidates = [primarySpool];
  const spools = [];
  let segments = 0;
  try {
    링크없는폴더(c.p.data, primarySpool);
    for (const producer of ['agent', 'ops', 'argon', 'mail', 'collect']) {
      const box = path.join(c.p.data, 'ledger-spool-' + producer);
      // 원래 칸이 사라져도 앞 회차에 인수한 파일은 다시 살핀다.
      const inbox = takeSegments(c.p.data, box, primarySpool, producer + '-inbox');
      const owner = fs.lstatSync(box, { throwIfNoEntry: false });
      if (owner && (!process.getuid || owner.uid === process.getuid())) candidates.push(box);
      if (링크없는폴더(c.p.data, inbox) === 'ok') candidates.push(inbox);
    }
    // origin-autonomy는 GA1 격리로 기본 스풀에 쓸 수 없다. 명시된 서비스 홈만 확인한다.
    const homeRoot = String(c.p.home || c.env.HOME || '').trim();
    const home = homeRoot ? fs.lstatSync(homeRoot, { throwIfNoEntry: false }) : null;
    if (home?.isSymbolicLink()) throw new 링크오류('.');
    if (home?.isDirectory()) {
      const homeSpool = path.join(homeRoot, 'SYNK_보안', '원장스풀');
      if (path.resolve(homeSpool) !== path.resolve(primarySpool) && fs.lstatSync(homeSpool, { throwIfNoEntry: false })) {
        링크없는폴더(homeRoot, homeSpool);
        candidates.push(homeSpool);
      }
    }
    for (const dir of new Set(candidates)) {
      const count = pendingFiles(dir);
      segments += count;
      if (count) spools.push(dir);
    }
  } catch (e) {
    if (e instanceof 링크오류) return { status: 'failed', code: e.code, error: e.message };
    throw e;
  }
  if (!segments) return { status: 'ok', code: 'EMPTY_SPOOL', detail: { segments: 0 } };
  const 자격값 = 드레인자격(c);
  if (!자격값) return { status: 'skipped', code: 'NO_DRAIN_CREDENTIALS', detail: { segments } };
  const tool = c.drainTool;
  if (!tool || !fs.existsSync(tool)) return { status: 'skipped', code: 'NO_DRAIN_SCRIPT', detail: { segments } };
  const drainEnv = { SYNK_SUPABASE_URL: 자격값.url, SYNK_SUPABASE_SERVICE_ROLE_KEY: 자격값.serviceRoleKey };
  if (c.env.SYNK_AGENT_LOOP_V1) drainEnv.SYNK_AGENT_LOOP_V1 = c.env.SYNK_AGENT_LOOP_V1;
  if (typeof c.env.SYNK_SUPABASE_ALLOWED_REFS === 'string') drainEnv.SYNK_SUPABASE_ALLOWED_REFS = c.env.SYNK_SUPABASE_ALLOWED_REFS;
  const delays = c.busyRetryDelays ?? [3_000, 8_000, 15_000];
  let last, failure, drained = null;
  for (const dir of spools) {
    // 같은 스풀의 재시도와 대기 시간도 처음 정한 시한에 포함한다.
    const start = Date.now();
    const deadline = Math.min(c.deadline ?? Infinity, start + 시한(c, 8, 1));
    let runTimeoutMs = deadline - start;
    if (runTimeoutMs <= 0) {
      failure ??= 결과로({ code: 1, timedOut: true }, { segments });
      break;
    }
    for (let attempt = 0; ; attempt++) {
      const nativeTimeoutMs = runTimeoutMs <= 60_000
        ? Math.max(10_000, runTimeoutMs - 5_000)
        : Math.max(60_000, Math.min(420_000, runTimeoutMs - 30_000));
      const env = c.childEnv({ ...drainEnv, SYNK_LEDGER_DRAIN_TIMEOUT_MS: String(nativeTimeoutMs) });
      const r = await c.run(c.node, [tool, '--스풀', dir, '--json'], { env, cwd: path.dirname(tool), timeoutMs: runTimeoutMs });
      c.log(`[원장드레인 --스풀 ${dir}] 끝 코드 ${r.code}${r.timedOut ? ' (시간 넘김)' : ''}\n${가린끝(r.out, 1200)}${r.err ? `\n${가린끝(r.err, 600)}` : ''}`);
      const j = JSON풀기(r.out);
      const count = j?.drained ?? j?.sent;
      if (Number.isFinite(count)) drained = (drained ?? 0) + count;
      last = 결과로(r, { segments });
      if (r.code === 0 && !r.timedOut) break;

      // 잠금 충돌 때만 디스크에 남은 파일을 다시 읽는다. 단건 RPC 한 번의 여유가 필요하다.
      const delay = delays[attempt];
      if (!r.timedOut && r.code !== 0 && j?.reason === 'SPOOL_BUSY' && attempt < 3 &&
          Number.isFinite(delay) && deadline - Date.now() > delay + 15_000) {
        await (c.sleep ?? sleep)(delay);
        runTimeoutMs = deadline - Date.now();
        if (runTimeoutMs > 15_000) continue;
      }
      failure ??= { ...last, status: 'failed' };
      break;
    }
  }
  const result = failure ?? last;
  return { ...result, detail: { ...result.detail, drained } };
}

export { ledgerDrain };
