#!/usr/bin/env node
// 자동화 서버 작업 하나를 돌린다(systemd synk-auto-*.service의 ExecStart).
//   node tools/자동화서버/bin/실행.mjs <작업id> [--강제]
//   node tools/자동화서버/bin/실행.mjs <작업id> --정리     강제로 끝난 실행이 남긴 잠금을 치운다(ExecStopPost)
// 끝 코드: 0 성공 · 건너뜀 · 꺼짐 · 겹침, 1 실패, 2 쓰는 법, 3 일시정지.
// nightly-qa(클라우드 야간 공개 화면 QA)는 AI · 자격 없이 리포의 tools/야간QA.mjs만 돌리므로 여기서 바로 잇는다 —
// 일시정지 · 꺼짐 · 잠금 · 상태 기록은 lib/작업.mjs 실행()과 같은 순서 · 같은 공통 함수로 한다(건강 점검이 그대로 본다).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportWal } from '../jobs/nightly-qa.mjs';
import { shareSegments } from '../jobs/agent-spool.mjs';
import { 실행 } from '../lib/작업.mjs';
import {
  경로, 가리기, 가린끝, 남은잠금치우기, 목록읽기, 꺼짐, 잠그기, 무거운잠금, 상태기록, 원자복사, JSON읽기, 리포맞추기, 돌리기, 자식환경, 서울날,
} from '../lib/공통.mjs';

const 분 = 60_000, 시간 = 3_600_000;
export const 야간QAid = 'nightly-qa';
/** PC 받기 · 내보내기읽기.py와 같은 이름 규칙: qa/latest.json · qa/<YYYY-MM-DD>.json만. */
export const 야간QA칸 = /^(latest|\d{4}-\d{2}-\d{2})\.json$/;

/**
 * 야간 QA 본문 → { status, code, detail, error }. c: { p, now, sync, run, node, log, childEnv, heavyWaitMs, deadline }
 * design-ref와 같은 Playwright 자리(/opt/synk-auto/playwright, NODE_PATH /opt/synk-auto/cli/node_modules)로 공용 리포의 tools/야간QA.mjs를 돌려
 * exports/qa/<서울 날짜>.json에 영수증을 쓰고 latest.json으로 베낀다. 결함을 찾은 회차(끝 코드 1)도 영수증이 새로 나왔으면 제대로 돈 것이다 —
 * 결함은 PC 아침 점검이 영수증으로 알린다. 영수증이 없거나 낡았으면 · 도구가 못 돌았으면(끝 코드 2 · 시간 넘김) 실패로 남겨 건강 점검이 잇단 실패를 잡는다.
 */
export async function 야간QA작업(c) {
  const sync = c.sync();
  try { await exportWal(c); } catch { c.log('WAL_PROBE_OR_EXPORT_FAILED'); }
  const 시작 = c.now();
  const 방 = path.join(c.p.exports, 'qa');
  const 날파일 = path.join(방, `${서울날(시작)}.json`);
  const 풀기 = await 무거운잠금(c.p, { maxWaitMs: c.heavyWaitMs ?? 3 * 분 });
  if (!풀기) return { status: 'skipped', code: 'HEAVY_BUSY', detail: { why: '다른 무거운 회차가 돌고 있음' } };
  // 회차마다 고유한 임시 파일에 영수증을 받는다 — 앞 회차가 남긴 <서울날>.json을 이번 결과로 잘못 읽지 않게.
  const 임시파일 = path.join(방, `.run-${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.json`);
  try {
    fs.mkdirSync(방, { recursive: true, mode: 0o750 });
    // 단위 시한(15분)에서 무거운 잠금을 기다린 몫과 뒤처리 1분을 뺀다. 도구 안쪽 한도는 바깥보다 1분 짧게 — 도구가 먼저 영수증을 쓴다.
    const 남은 = Math.max(2 * 분, Math.min(12 * 분, (c.deadline || Date.now() + 15 * 분) - Date.now() - 분));
    const 안쪽초 = Math.max(60, Math.floor(남은 / 1000) - 60);
    const r = await c.run(c.node, [path.join(c.p.repo, 'tools', '야간QA.mjs'), '--출력', 임시파일, '--시간', String(안쪽초)], {
      env: c.childEnv({ PLAYWRIGHT_BROWSERS_PATH: '/opt/synk-auto/playwright', NODE_PATH: '/opt/synk-auto/cli/node_modules' }), cwd: c.p.repo, timeoutMs: 남은,
    });
    c.log(`[tools/야간QA.mjs] 끝 코드 ${r.code}${r.timedOut ? ' (시간 넘김)' : ''}
${가린끝(r.out, 1200)}${r.err ? `
${가린끝(r.err, 600)}` : ''}`);
    const detail = { repo: sync?.head || null, syncWarning: sync?.warning || null };
    const 영수증 = JSON읽기(임시파일, null);
    const 새것 = !!(영수증 && 영수증.schema === 'synk-nightly-qa/v1' && Date.parse(영수증.ranAt) >= 시작 - 분);
    const 실패 = (code) => ({ status: 'failed', code, error: 가린끝(r.err, 300) || 가린끝(r.out, 300) || null, detail: { ...detail, tail: 가린끝(r.out, 400) } });
    if (r.timedOut) return 실패('TIMEOUT');
    if (!새것) return 실패(r.code === 0 || r.code === 1 ? 'REPORT_MISSING' : `EXIT_${r.code}`);
    원자복사(임시파일, 날파일, 0o640);
    원자복사(임시파일, path.join(방, 'latest.json'), 0o640);
    const s = 영수증.summary || {};
    const 요약 = { ...detail, total: s.total ?? null, failed: s.failed ?? null, slow: s.slowCount ?? null, skipped: s.skipped ?? null };
    // 끝 코드 2(브라우저를 못 띄움)도 영수증은 남긴다 — PC가 받아 아침 점검에 보이고, 서버 건강 점검은 실패로 센다.
    if (r.code !== 0 && r.code !== 1) return { ...실패(`EXIT_${r.code}`), detail: 요약 };
    // 도구 안쪽 --시간을 넘겨 부분 결과만 남긴 회차도 영수증은 PC로 보내되, 서버 상태는 시간 넘김 실패로 남겨 마지막 정상 시각을 갱신하지 않는다.
    if (Array.isArray(영수증.failures) && 영수증.failures.some((f) => f?.kind === 'timeout')) return { ...실패('TIMEOUT'), detail: 요약 };
    return { status: 'ok', code: s.failed ? 'DEFECTS' : null, error: null, detail: 요약 };
  } finally {
    try { fs.rmSync(임시파일, { force: true }); } catch {}
    풀기();
  }
}

/** nightly-qa 한 회차를 lib/작업.mjs 실행()과 같은 틀(일시정지 → 꺼짐 → 잠금 → 본문 → 상태 기록)로 돌린다 → { 끝코드, 결과 }. deps는 시험용. */
export async function 야간QA실행({ force = false } = {}, deps = {}) {
  const u = (deps.목록 || 목록읽기()).units.find((x) => x.id === 야간QAid);
  if (!u) throw Object.assign(new Error(`모르는 작업: ${야간QAid}`), { code: 'UNKNOWN_JOB' });
  const env = deps.env || process.env;
  const p = deps.p || 경로(env);
  const c = {
    p, now: deps.now || (() => Date.now()), node: deps.node || process.execPath,
    log: deps.log || ((s) => process.stdout.write(`${가리기(s)}\n`)),
    run: deps.run || 돌리기, sync: deps.sync || (() => 리포맞추기(p)), heavyWaitMs: deps.heavyWaitMs,
    childEnv: (더할 = {}) => { const e = 자식환경({ LANG: 'C.UTF-8', TZ: 'Asia/Seoul', ...더할 }, env); delete e.CREDENTIALS_DIRECTORY; return e; },
  };
  if (u.paused === true && !force) {
    c.log(`${야간QAid}: 일시정지(${가리기(u.pauseReason || '까닭 없음', 200)}) — 재개하려면 목록.json의 paused를 해제하고 설치.mjs --실행으로 반영한다`);
    return { 끝코드: 3, 결과: { status: 'paused', code: 'PAUSED' } };
  }
  const off = 꺼짐(p);
  if (off) { c.log(`꺼져 있어 돌지 않음(${off})`); return { 끝코드: off === 'etc-unreadable' ? 1 : 0, 결과: { status: 'off', code: off } }; }
  const 풀기 = 잠그기(path.join(p.state, `${야간QAid}.lock`), { maxAgeMs: (u.timeoutMin + 10) * 분 });
  if (!풀기) { c.log(`${야간QAid}: 다른 실행이 돌고 있어 건너뜀`); return { 끝코드: 0, 결과: { status: 'locked', code: 'LOCKED' } }; }
  const startedAt = new Date(c.now()).toISOString();
  c.deadline = Date.now() + u.timeoutMin * 분;
  let 결과;
  try { 결과 = await (deps.작업 || 야간QA작업)(c); } catch (e) {
    결과 = { status: 'failed', code: typeof e?.code === 'string' && /^[A-Z][A-Z0-9_]{1,60}$/.test(e.code) ? e.code : 'EXCEPTION', error: 가리기(e?.message || e, 300) };
  } finally { 풀기(); }
  상태기록(p, 야간QAid, { ...결과, job: 야간QAid, startedAt, endedAt: new Date(c.now()).toISOString() });
  c.log(JSON.stringify({ id: 야간QAid, status: 결과.status, code: 결과.code || null, ...(결과.error ? { error: 가리기(결과.error, 300) } : {}), ...(결과.detail ? { detail: 결과.detail } : {}) }));
  return { 끝코드: 결과.status === 'failed' ? 1 : 0, 결과 };
}

/**
 * 이 파일을 직접 띄웠는가. 서버는 /opt/synk-auto/app 심볼릭 링크를 거쳐 띄우므로 argv[1](링크 경로)과
 * import.meta.url(실제 경로)이 다르다 — 둘 다 realpath로 풀어 비교한다. 풀 수 없으면 예전 비교로 물러선다.
 */
export function 직접실행인가(argv1 = process.argv[1], 이파일 = fileURLToPath(import.meta.url)) {
  if (!argv1) return false;
  try { return fs.realpathSync(argv1) === fs.realpathSync(이파일); } catch { return path.resolve(argv1) === 이파일; }
}

if (직접실행인가()) {
  const argv = process.argv.slice(2);
  const ids = argv.filter((a) => /^[a-z][a-z0-9-]{1,40}$/.test(a));
  if (ids.length !== 1 || argv.some((a) => a !== ids[0] && a !== '--강제' && a !== '--정리') || (argv.includes('--강제') && argv.includes('--정리'))) {
    console.error('쓰는 법: node tools/자동화서버/bin/실행.mjs <작업id> [--강제 | --정리]');
    process.exitCode = 2;
  } else if (argv.includes('--정리')) {
    남은잠금치우기(경로(), ids[0]);
    if (ids[0] === 'tip-judge') shareSegments(경로().data);
  }
  else {
    (ids[0] === 야간QAid ? 야간QA실행({ force: argv.includes('--강제') }) : 실행(ids[0], { force: argv.includes('--강제') })).then(
      (r) => { process.exitCode = r.끝코드; },
      (e) => { console.error(`실행 실패: ${가리기(e?.message || e, 300)}`); process.exitCode = e?.code === 'UNKNOWN_JOB' ? 2 : 1; },
    );
  }
}
