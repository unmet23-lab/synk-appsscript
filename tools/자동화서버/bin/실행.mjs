#!/usr/bin/env node
// 자동화 서버 작업 하나를 돌린다(systemd synk-auto-*.service의 ExecStart).
//   node tools/자동화서버/bin/실행.mjs <작업id> [--강제]
//   node tools/자동화서버/bin/실행.mjs <작업id> --정리     강제로 끝난 실행이 남긴 잠금을 치운다(ExecStopPost)
// 끝 코드: 0 성공 · 건너뜀 · 꺼짐 · 겹침, 1 실패, 2 쓰는 법.
import { 실행 } from '../lib/작업.mjs';
import { 경로, 가리기, 남은잠금치우기 } from '../lib/공통.mjs';

const argv = process.argv.slice(2);
const ids = argv.filter((a) => /^[a-z][a-z0-9-]{1,40}$/.test(a));
if (ids.length !== 1 || argv.some((a) => a !== ids[0] && a !== '--강제' && a !== '--정리') || (argv.includes('--강제') && argv.includes('--정리'))) {
  console.error('쓰는 법: node tools/자동화서버/bin/실행.mjs <작업id> [--강제 | --정리]');
  process.exitCode = 2;
} else if (argv.includes('--정리')) 남은잠금치우기(경로(), ids[0]);
else {
  실행(ids[0], { force: argv.includes('--강제') }).then(
    (r) => { process.exitCode = r.끝코드; },
    (e) => { console.error(`실행 실패: ${가리기(e?.message || e, 300)}`); process.exitCode = e?.code === 'UNKNOWN_JOB' ? 2 : 1; },
  );
}
