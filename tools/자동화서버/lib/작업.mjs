// 자동화 서버의 16개 작업(bin/실행.mjs가 부른다. nightly-qa는 실행.mjs가 바로 잇는다). 작업마다 { status, code, detail, error }를 돌려준다.
// 돈이 드는 일(Claude)은 「할 일이 있나 → 이미 했나 → 대기 패치가 있나」를 AI 없이 먼저 본다.
// 시험은 맥락(c)의 run · runSync · sync · send · claude · 만들기 등을 바꿔 끼운다.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { HERE, 경로, 목록읽기, 꺼짐, 가리기, 가린끝, 잠그기, 상태기록, 자식환경, 돌리기, 리포맞추기, 임시워크트리만들기, 임시워크트리지우기, 샌드박스실행준비 } from './공통.mjs';
import { 클로드실행 } from './클로드실행.mjs';
import { 패치내보내기 } from './패치.mjs';
import { 메일훑기 } from '../bin/메일훑기.mjs';
import { 분, 작업오류, 자격, 도구 } from '../jobs/shared.mjs';
import { tipSync } from '../jobs/tip-sync.mjs';
import { 팁모듈불러오기, tipJudge } from '../jobs/tip-judge.mjs';
import { designRef } from '../jobs/design-ref.mjs';
import { rsiHealth } from '../jobs/rsi-health.mjs';
import { seoulDay } from '../jobs/seoul-day.mjs';
import { originPlan } from '../jobs/origin-plan.mjs';
import { originChief } from '../jobs/origin-chief.mjs';
import { originBuild } from '../jobs/origin-build.mjs';
import { pathRefresh } from '../jobs/path-refresh.mjs';
import { mailSweep } from '../jobs/mail-sweep.mjs';
import { snsCommentAuto } from '../jobs/sns-comment-auto.mjs';
import { 기계상태, health } from '../jobs/health.mjs';
import { originAutonomy } from '../jobs/origin-autonomy.mjs';
import { frontierRadar } from '../jobs/frontier-radar.mjs';
import { sovereignRefresh } from '../jobs/sovereign-refresh.mjs';
import { 원장드레인도구, ledgerDrain } from '../jobs/ledger-drain.mjs';

export { 결과로, 바이트자르기, 보관줄기최대, 보관이름, 보관하기 } from '../jobs/shared.mjs';
export { 디자인내보내기 } from '../jobs/design-ref.mjs';
export { 장부오늘줄, 사라진장부행 } from '../jobs/origin-chief.mjs';
export { 알린묶음최대, 알림줄상한, 알림글상한, 낮출횟수, 뺄횟수, 중요메일글, 중요묶음고르기, 초안메일글, 최대초안전송, 초안묶음고르기 } from '../jobs/mail-sweep.mjs';
export { 댓글모드 } from '../jobs/sns-comment-auto.mjs';
export { 기계상태, 건강판정 } from '../jobs/health.mjs';
export { 후보최대, 후보오류최대, 통과판정, 거절판정 } from '../jobs/frontier-radar.mjs';
export { 원장드레인도구, 드레인자격 } from '../jobs/ledger-drain.mjs';

// ---------- 맥락 ----------

export function 맥락(deps = {}) {
  const env = deps.env || process.env;
  const p = deps.p || 경로(env);
  const c = {
    p, env, force: !!deps.force, now: deps.now || (() => Date.now()), node: deps.node || process.execPath,
    log: deps.log || ((s) => process.stdout.write(`${가리기(s)}\n`)),
    run: deps.run || 돌리기,
    runSync: deps.runSync || ((cmd, args, o) => { const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024, ...o }); return { code: r.status ?? 127, stdout: r.stdout || '', stderr: r.stderr || String(r.error?.message || '') }; }),
    sync: deps.sync || (() => 리포맞추기(p)),
    claude: deps.claude || 클로드실행,
    sandbox: deps.sandbox || 샌드박스실행준비,
    selectTests: deps.selectTests || ((o) => { const file = 도구(p.repo, 'tools/관련시험.js'); return createRequire(file)(file).고르기({ ...o, 받기: false }); }),
    만들기: deps.만들기 || ((id) => 임시워크트리만들기(p, id, { now: c.now() })),
    지우기: deps.지우기 || ((dir) => 임시워크트리지우기(p, dir)),
    팁모듈: deps.팁모듈 || 팁모듈불러오기,
    importExpiry: deps.importExpiry || ((뿌리) => import(pathToFileURL(path.join(뿌리, 'tools', 'path자료만료.mjs')).href)),
    패치내보내기: deps.패치내보내기 || 패치내보내기,
    메일: deps.메일 || 메일훑기,
    sys: deps.sys || 기계상태,
    heavyWaitMs: deps.heavyWaitMs,
    // 원장 드레인은 앱 묶음의 도구만 쓴다(시험만 바꿔 끼운다, GA2)
    drainTool: deps.drainTool === undefined ? 원장드레인도구 : deps.drainTool,
    childEnv: (더할 = {}) => { const e = 자식환경({ LANG: 'C.UTF-8', TZ: 'Asia/Seoul', ...더할 }, env); delete e.CREDENTIALS_DIRECTORY; return e; },
    py: env.SYNK_TIP_PYTHON || '/opt/synk-auto/venv/bin/python',
  };
  c.send = deps.send || ((text) => 텔레그램보내기(c, text));
  return c;
}

// 텔레그램 도구는 root만 고치는 앱 묶음의 것을 쓴다. 공용 리포 것은 synk-auto가 고칠 수 있어 다른 사용자가 실행하면 안 된다(CD3).
export const 텔레그램도구 = path.resolve(HERE, '../../lib/텔레그램보내기.js');

/** 텔레그램 무음 한 통 → { ok, error }. 보내기 전에 비밀값을 가린다. */
export async function 텔레그램보내기(c, text) {
  const envFile = 자격(c, 'telegram.env');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-auto-tg-'));
  try {
    const file = path.join(dir, '글.txt');
    fs.writeFileSync(file, 가리기(text, 3800), { mode: 0o600 });
    const r = await c.run(c.node, [텔레그램도구, '--파일', file, '--무음'], { env: c.childEnv({ SYNK_TELEGRAM_ENV: envFile }), cwd: dir, timeoutMs: 90_000 });
    let j = null;
    try { j = JSON.parse(String(r.out).trim().split(/\r?\n/).pop()); } catch { /* 아래 */ }
    return r.code === 0 && j?.ok === true ? { ok: true } : { ok: false, error: 가린끝(j?.error || r.err, 200) || `EXIT_${r.code}` };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

export const 작업표 = Object.freeze({
  'tip-sync': tipSync, 'tip-judge': tipJudge, 'design-ref': designRef, 'rsi-health': rsiHealth, 'seoul-day': seoulDay,
  'origin-plan': originPlan, 'origin-chief': originChief, 'origin-build': originBuild, 'path-refresh': pathRefresh, 'mail-sweep': mailSweep, 'sns-comment-auto': snsCommentAuto, health,
  'origin-autonomy': originAutonomy, 'frontier-radar': frontierRadar, 'ledger-drain': ledgerDrain, 'sovereign-refresh': sovereignRefresh,
});

/**
 * 작업 하나를 꺼짐 확인 · 잠금 · 상태 기록과 함께 돌린다 → { 끝코드, 결과 }.
 * 일시정지(목록 paused: true) 단위는 --강제일 때만 돈다 — 아니면 상태를 적지 않고 바로 PAUSED(끝 코드 3)로 끝난다(12-06 앱 · 서버 중복 정리).
 * deps.목록은 시험용(목록.json 대신 쓸 { units }).
 */
export async function 실행(id, { force = false } = {}, deps = {}) {
  const u = (deps.목록 || 목록읽기()).units.find((x) => x.id === id);
  if (!u || !Object.hasOwn(작업표, id)) throw new 작업오류('UNKNOWN_JOB', `모르는 작업: ${id}`);
  const c = 맥락({ ...deps, force });
  if (u.paused === true && !force) {
    // 일반 셸에는 LoadCredential 자격이 없어 --강제로 돌려도 실패한다 — 다른 비활성 타이머를 건드리지 않는 --실행 재개 절차를 안내한다(2차 교차 검수 GB2 · r2 GA2).
    c.log(`${id}: 일시정지(${가리기(u.pauseReason || '까닭 없음', 200)}) — 재개하려면 목록.json의 paused를 해제하고 설치.mjs --실행으로 반영한다`);
    // 끝 코드 3: --강제 없이 systemctl start · 설치.mjs --지금실행으로 누른 일시정지 작업을 성공(0)으로 오인하지 않게 막힘으로 끝낸다(12-06 GPT 검수 GA8).
    return { 끝코드: 3, 결과: { status: 'paused', code: 'PAUSED' } };
  }
  const off = 꺼짐(c.p);
  if (off) { c.log(`꺼져 있어 돌지 않음(${off})`); return { 끝코드: off === 'etc-unreadable' ? 1 : 0, 결과: { status: 'off', code: off } }; }
  const 풀기 = 잠그기(path.join(c.p.state, `${id}.lock`), { maxAgeMs: (u.timeoutMin + 10) * 분 });
  if (!풀기) { c.log(`${id}: 다른 실행이 돌고 있어 건너뜀`); return { 끝코드: 0, 결과: { status: 'locked', code: 'LOCKED' } }; }
  const startedAt = new Date(c.now()).toISOString();
  c.deadline = Date.now() + u.timeoutMin * 분;
  let 결과;
  try { 결과 = await 작업표[id](c); } catch (e) {
    결과 = { status: 'failed', code: typeof e?.code === 'string' && /^[A-Z][A-Z0-9_]{1,60}$/.test(e.code) ? e.code : 'EXCEPTION', error: 가리기(e?.message || e, 300) };
  } finally { 풀기(); }
  상태기록(c.p, id, { ...결과, job: id, startedAt, endedAt: new Date(c.now()).toISOString() });
  c.log(JSON.stringify({ id, status: 결과.status, code: 결과.code || null, ...(결과.error ? { error: 가리기(결과.error, 300) } : {}), ...(결과.detail ? { detail: 결과.detail } : {}) }));
  return { 끝코드: 결과.status === 'failed' ? 1 : 0, 결과 };
}
