#!/usr/bin/env node
// 서버 운영 자동화 작업 하나를 돌린다(systemd synk-ops-*.service의 ExecStart).
//   node tools/서버자동화/bin/실행.mjs <작업id> [--모드 <이름>] [--강제]
// 작업id: account-metrics | analytics | post-perf | channel-followers | media-gc | path-watch(--모드 원문대조|만료확인) | contest-alert | contest-elig
//         | contest-map | opensource(--모드 수집|올리기) | health. 유닛 id(path-diff · opensource-collect …)를 바로 줘도 된다.
// /etc/synk-ops/off · off.install이 있으면 돌지 않는다. 결과는 /srv/synk-ops/state/runs/<id>.json과 history.jsonl에 남는다.
// 끝 코드: 0 성공 · 건너뜀 · 꺼짐 · 겹침, 1 실패, 2 쓰는 법.
import { 실행 } from '../lib/작업.mjs';
import { 가리기 } from '../lib/공통.mjs';

function 인자(argv) {
  const o = { job: null, mode: null, force: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--모드') { o.mode = argv[i + 1]; i += 1; if (!o.mode) throw new Error('--모드 뒤에 이름이 없다'); }
    else if (a === '--강제') o.force = true;
    else if (!o.job && /^[a-z][a-z0-9-]{1,40}$/.test(a)) o.job = a;
    else throw new Error(`모르는 인자: ${a}`);
  }
  if (!o.job) throw new Error('작업id를 주세요');
  return o;
}

let o;
try { o = 인자(process.argv.slice(2)); } catch (e) {
  console.error(`${e.message}\n쓰는 법: node tools/서버자동화/bin/실행.mjs <작업id> [--모드 <이름>] [--강제]`);
  process.exit(2);
}
실행(o.job, { mode: o.mode, force: o.force }).then(
  (r) => { process.exitCode = r.끝코드; },
  (e) => { console.error(`실행 실패: ${가리기(e?.message || e, 300)}`); process.exitCode = e?.code === 'UNKNOWN_JOB' || e?.code === 'MODE_REQUIRED' || e?.code === 'UNKNOWN_MODE' ? 2 : 1; },
);
