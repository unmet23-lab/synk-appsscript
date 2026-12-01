#!/usr/bin/env node
// 관문 실효 재기 — CI와 시험 꼴 관문이 창 안에서 몇 번 돌고 몇 번 빨강으로 끝났는지 다시 센다(일회용).
// 읽기 호출만 한다. 시험과 워크플로를 돌리지 않는다. 못 재는 값은 null로 둔다(추정하지 않는다).
//   node 재기_CI.mjs          워크플로 실행 수 · 시험 고친 커밋 수 · 로컬 일꾼 대기열 (gh 호출 1천 번 안팎)
//   node 재기_CI.mjs --단계   빨강 실행마다 깨진 작업 · 단계 이름까지 읽는다 (gh 호출 3천 번 남짓 더)
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const 창시작 = '2026-10-31T15:00:00Z'; // 2026-11-01 00:00 KST
const 상한 = 2500; // created 거름을 쓰면 total_count가 여기서 멈춘다(재면서 확인). 닿으면 날마다 나눠 센다
const 동시 = 6;
const 단계도 = process.argv.includes('--단계');
const 여기 = path.dirname(fileURLToPath(import.meta.url));
const 저장소 = path.resolve(여기, '../../../..');
const 지금 = Date.now();
const 캐시파일 = path.join(os.tmpdir(), 'synk-관문실효-CI-작업캐시.json');

const iso = (t) => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z');
const 깃 = (인자) => execFileSync('git', 인자, { cwd: 저장소, encoding: 'utf8', maxBuffer: 256e6 }).trim();
const 쉼 = (ms) => new Promise((r) => setTimeout(r, ms));
let 호출수 = 0;
function gh(인자) {
  return new Promise((res, rej) => execFile('gh', 인자, { cwd: 저장소, encoding: 'utf8', maxBuffer: 512e6, windowsHide: true },
    (e, out, err) => (e ? rej(new Error(String(err || e.message).slice(0, 300))) : res(out))));
}
async function api(주소, jq) {
  for (let 번 = 1; ; 번++) {
    try { 호출수++; return (await gh(['api', 주소, '--jq', jq])).trim(); } catch (e) {
      if (번 >= 4) throw e;
      await 쉼(/rate limit|secondary/i.test(e.message) ? 90e3 : 3e3 * 번);
    }
  }
}
async function 한도기다림(필요) {
  for (;;) {
    const r = JSON.parse(await gh(['api', 'rate_limit', '--jq', '.resources.core']));
    if (r.remaining >= Math.min(필요, 4000) + 300) return;
    const 초 = Math.max(10, r.reset - Date.now() / 1000 + 10);
    console.error(`API 한도 ${r.remaining} 남음 — ${Math.round(초)}초 기다린다`);
    await 쉼(초 * 1000);
  }
}
async function 모두(목록, 일) {
  const 결과 = Array(목록.length); let i = 0;
  await Promise.all(Array.from({ length: 동시 }, async () => { while (i < 목록.length) { const k = i++; 결과[k] = await 일(목록[k], k); } }));
  return 결과;
}

// ── 워크플로 실행 수 ──────────────────────────────────────────────────────────
const 날들 = [];
for (let t = Date.parse(창시작); t < 지금; t += 864e5) 날들.push([t, t + 864e5 - 1000]);
const 세기캐시 = new Map();
function 세기(곳, 파일, 범위, 상태, 가지) {
  const q = new URLSearchParams({ created: 범위, per_page: '1' });
  if (상태) q.set('status', 상태);
  if (가지) q.set('branch', 가지);
  const 열쇠 = `repos/{owner}/${곳}/actions/workflows/${파일}/runs?${q}`;
  if (!세기캐시.has(열쇠)) 세기캐시.set(열쇠, api(열쇠, '.total_count').then(Number));
  return 세기캐시.get(열쇠);
}
/** t0 뒤에 만들어진 실행 수 — 날마다 나눠 더한다. 하루치가 상한에 닿으면 null. */
async function 날마다(곳, 파일, 상태, 가지, t0 = Date.parse(창시작)) {
  const 값들 = await 모두(날들.filter(([, 끝]) => 끝 >= t0), ([시작, 끝]) => 세기(곳, 파일, `${iso(Math.max(시작, t0))}..${iso(끝)}`, 상태, 가지));
  return 값들.some((n) => n >= 상한) ? null : 값들.reduce((a, b) => a + b, 0);
}
async function 창세기(곳, 파일, 상태, 가지) {
  const 한번 = await 세기(곳, 파일, `>=${창시작}`, 상태, 가지);
  return 한번 < 상한 ? { 값: 한번, 방법: '한 번' } : { 값: await 날마다(곳, 파일, 상태, 가지), 방법: '날마다' };
}
const 결론들 = ['success', 'failure', 'cancelled', 'skipped', 'timed_out', 'startup_failure', 'action_required', 'neutral', 'stale'];
async function 워크플로재기(곳, 파일) {
  const 전체 = await 창세기(곳, 파일, null, null);
  const 결론별 = {}; const 방법 = new Set([전체.방법]);
  for (const 결론 of 결론들) { const r = await 창세기(곳, 파일, 결론, null); 결론별[결론] = r.값; 방법.add(r.방법); }
  // 검산: 상한에 안 닿은 값도 날마다 더한 값과 같은지 failure 한 칸으로 본다(전체가 상한에 닿은 워크플로만)
  let 검산 = null;
  if (전체.방법 === '날마다' && 결론별.failure != null && (await 세기(곳, 파일, `>=${창시작}`, 'failure', null)) < 상한) {
    검산 = (await 날마다(곳, 파일, 'failure', null)) === 결론별.failure ? 'failure 한 번 = 날마다 합' : 'failure 한 번 ≠ 날마다 합';
  }
  const 합 = Object.values(결론별).every((n) => n != null) ? Object.values(결론별).reduce((a, b) => a + b, 0) : null;
  const master전체 = await 창세기(곳, 파일, null, 'master');
  const master빨강 = await 창세기(곳, 파일, 'failure', 'master');
  return { 전체: 전체.값, 결론별, 진행중_대기: 전체.값 != null && 합 != null ? 전체.값 - 합 : null, master만: { 돈횟수: master전체.값, 빨강: master빨강.값 }, 방법: [...방법].join(' · '), 검산 };
}

// ── 빨강 실행의 작업 · 단계 이름 (--단계) ─────────────────────────────────────
let 작업캐시 = {};
try { 작업캐시 = JSON.parse(fs.readFileSync(캐시파일, 'utf8')); } catch { /* 처음 */ }
async function 빨강목록(곳, 파일) {
  const 줄들 = [];
  await 모두(날들, async ([시작, 끝]) => {
    for (let 쪽 = 1; ; 쪽++) {
      const q = new URLSearchParams({ created: `${iso(시작)}..${iso(끝)}`, status: 'failure', per_page: '100', page: String(쪽) });
      const 글 = await api(`repos/{owner}/${곳}/actions/workflows/${파일}/runs?${q}`, '.workflow_runs[] | [.id, .created_at, .head_branch] | @tsv');
      const 받은 = 글 ? 글.split('\n') : [];
      for (const 줄 of 받은) { const [id, 때, 가지] = 줄.split('\t'); 줄들.push({ id, 때: Date.parse(때), 가지 }); }
      if (받은.length < 100) break;
    }
  });
  return [...new Map(줄들.map((x) => [x.id, x])).values()];
}
async function 작업읽기(곳, 실행들) {
  let 새 = 0;
  await 모두(실행들, async (x) => {
    const 열쇠 = `${곳}/${x.id}`;
    if (!작업캐시[열쇠]) {
      작업캐시[열쇠] = JSON.parse(await api(`repos/{owner}/${곳}/actions/runs/${x.id}/jobs?per_page=100`, '[.jobs[] | {n: .name, c: .conclusion, s: [.steps[]? | [.name, .conclusion]]}]'));
      if (++새 % 200 === 0) { fs.writeFileSync(캐시파일, JSON.stringify(작업캐시)); console.error(`  작업 ${새}건 읽음`); }
    }
    x.작업 = 작업캐시[열쇠];
  });
  fs.writeFileSync(캐시파일, JSON.stringify(작업캐시));
}
/** 그 실행에서 (작업, 단계)의 결론 — 단계가 없거나 못 간 실행은 null. */
function 단계결론(x, 작업re, 단계re) {
  const 결론 = (x.작업 || []).filter((j) => 작업re.test(j.n)).flatMap((j) => j.s.filter(([이름]) => 단계re.test(이름)).map(([, c]) => c));
  return 결론.includes('failure') ? 'failure' : 결론.includes('success') ? 'success' : null;
}
function 깨진자리(실행들) {
  const 표 = {};
  for (const x of 실행들) {
    const 깨진 = (x.작업 || []).filter((j) => j.c === 'failure');
    if (!깨진.length) 표['(빨강인데 깨진 작업이 없다 — 작업이 뜨지 않은 실행)'] = (표['(빨강인데 깨진 작업이 없다 — 작업이 뜨지 않은 실행)'] || 0) + 1;
    for (const j of 깨진) {
      const 열쇠 = `${j.n} › ${j.s.filter(([, c]) => c === 'failure').map(([이름]) => 이름).join(' + ') || '(단계 이름 없음)'}`;
      표[열쇠] = (표[열쇠] || 0) + 1;
    }
  }
  return Object.fromEntries(Object.entries(표).sort((a, b) => b[1] - a[1]));
}
/** 실패 로그에서 깨진 시험 파일 이름만 — 빨강 실행이 수십 건 이하일 때만 부른다. */
async function 깨진시험파일(x) {
  const 글 = await gh(['run', 'view', x.id, '--log-failed']); 호출수++;
  const 줄들 = 글.split('\n'); const 파일들 = new Set();
  for (let i = 0; i < 줄들.length; i++) {
    if (!/\bnot ok \d+ - /.test(줄들[i])) continue;
    for (let k = i + 1; k < Math.min(i + 12, 줄들.length); k++) {
      const m = /location: '.*?(tests\/[^':]+\.test\.[cm]?js)/.exec(줄들[k]);
      if (m) { 파일들.add(m[1]); break; }
    }
  }
  return [...파일들];
}

// ── 재는 대상 ─────────────────────────────────────────────────────────────────
const 문서이름 = { // docs/_ops/관문_자동화.md 「CI — GitHub Actions」 표의 이름과 맞춘 것. 표에 없는 워크플로는 「문서에 없음」
  'conditional-qa.yml': 'conditional-qa', 'conditional-qa-local.yml': 'conditional-qa-local', 'syntax-check.yml': 'syntax-check',
  'records-check.yml': 'records-check', 'windows-check.yml': 'windows-check', 'wide-tests.yml': 'wide-tests', 'workbackup-t2.yml': 'workbackup-t2',
  'workbackup-clean-windows.yml': 'workbackup-clean-windows', 'workbackup-audit.yml': 'workbackup-audit', 'mn-check-eval.yml': 'mn-check-eval',
};
const 대기취소 = '새 push가 오면 기다리던 실행은 시작 전에 취소된다(concurrency · cancel-in-progress: false). cancelled에 이것이 든다.';
const 덧 = { // 워크플로 파일과 tools/conditional-qa/README.md에서 확인한 것만
  'conditional-qa.yml': 'local-coverage 작업은 로컬 결과가 아직이면 대기 상태를 남기고 자기 실행을 취소한다(README). cancelled에 이것이 들고, 취소는 통과도 빨강도 아니다.',
  'conditional-qa-local.yml': '빨강은 커밋 하나가 깨졌다는 뜻이 아니다. 24시간 안의 로컬 실패를 실행마다 다시 세어 실패 몇 건이면 그동안 도는 실행이 모두 빨갛다(README).',
  'syntax-check.yml': 대기취소, 'wide-tests.yml': 대기취소, 'records-check.yml': 대기취소, 'windows-check.yml': 대기취소,
};
const 단계관문 = [ // 문서 표에는 워크플로처럼 적혀 있지만 실제로는 한 단계 · 한 작업인 것
  { 관문: 'Atlas 시험 묶음', 곳: '{repo}', 파일: 'syntax-check.yml', 작업: /^check$/, 단계: /^verify Atlas package/, 담당도구: '.github/workflows/syntax-check.yml 단계 「verify Atlas package」(npm --prefix packages/atlas run check)' },
  { 관문: 'Talk 고정 엔진 소비처 회귀', 곳: 'SYNK-talk', 파일: 'ci.yml', 작업: /personal_source/, 단계: /네 소비 서버 묶음 재생성 대조|개인자료 원천/, 담당도구: 'SYNK-talk 저장소 .github/workflows/ci.yml 작업 personal_source' },
];
const 안전시험 = { 파일: 'syntax-check.yml', 작업: /^check$/, 단계: /^run SYNK safety tests/ };
const 시험관문 = [
  { 관문: 'OpenAI 크레딧 길', 시험: 'tests/오픈AI크레딧길.test.mjs', 원본: ['tools/lib/오픈AI키.mjs'], 파일: 'wide-tests.yml', 작업: /루트/, 단계: /^run tests/ },
  { 관문: 'qa 화면 스크립트 시간 한도', 시험: 'tests/화면시험관문.test.js', 원본: ['tools/lib/화면시험.cjs'], ...안전시험, 덧: '시험 코드가 GITHUB_ACTIONS에서는 한도 빠진 사본을 진단으로만 남긴다. CI에서 이 까닭으로는 빨강이 나지 않는다.' },
  { 관문: '영상 입구', 시험: 'tests/영상입구.test.js', 원본: ['.claude/skills/synk-video'], ...안전시험 },
  { 관문: '영상 관문', 시험: 'tests/영상관문.test.js', 원본: ['.claude/workflows/video-gate.js'], ...안전시험 },
  { 관문: '굽기 사본 금지', 시험: 'tests/굽기사본금지.test.js', 원본: ['tools/그림굽기.js', 'tests/fixtures/그림굽기/얼린사본.txt'], ...안전시험 },
  { 관문: '편 틀 대조', 시험: 'tests/편틀.test.js', 원본: ['tools/편틀'], ...안전시험 },
  { 관문: '크기 알림 표 대조', 시험: 'tests/크기상한.test.js', 원본: ['tools/lib/git-publish-core.cjs', 'docs/_ops/크기_상한.md'], ...안전시험 },
  { 관문: '결정 표', 시험: 'tests/결정정본.test.js', 원본: ['docs/_ops/결정.md'], 파일: 'records-check.yml', 작업: /^records$/, 단계: /^run the tests that read record files/, 로그로: true },
  { 관문: '회사 정적 배포 분류', 시험: 'docs/마케팅/온라인마케팅지도/engagement/company/deploy-static-swap.test.mjs', 원본: ['docs/마케팅/온라인마케팅지도/engagement/company/deploy/static/policy.json'], 파일: 'wide-tests.yml', 작업: /회사/, 단계: /^run tests/ },
];
const 커밋수 = (경로들) => { const 글 = 깃(['log', 'origin/master', `--since=${창시작}`, '--format=%h', '--', ...경로들]); return 글 ? 글.split('\n').length : 0; };

async function main() {
  const 결과 = {
    재는창: { 시작: 창시작, 끝: iso(지금), 시작_KST: '2026-11-01 00:00' }, master커밋수: Number(깃(['rev-list', '--count', `--since=${창시작}`, 'origin/master'])),
    CI빨강이막는것: [ // 문서와 코드에서 확인한 것만
      '바로올리기는 master CI 빨강을 경고로만 보이고 막지 않는다(docs/_ops/관문_자동화.md 「master CI 빨간불 경고」 · tools/lib/git-publish-core.cjs의 빠른경고글).',
      'tools/ci빨간불.js가 10분마다 읽어 새 실패와 복구를 텔레그램으로 알린다.',
      'deploy 스킬은 라이브 전에 node tools/원격ci.js로 대상 커밋의 원격 상태를 확인하라고 적는다(.claude/skills/deploy/SKILL.md). 절차이고, tools/deploy-security-check.js 안에서 CI 상태를 읽는 코드는 찾지 못했다.',
    ],
    관문들: [],
  };
  const 넣기 = (x) => 결과.관문들.push(x);

  // A. 워크플로
  const 등록 = (await api('repos/{owner}/{repo}/actions/workflows?per_page=100', '.workflows[] | [.path, .name, .state] | @tsv')).split('\n').map((줄) => 줄.split('\t'));
  const 재기표 = {};
  await 한도기다림(1300);
  for (const [경로, 이름] of 등록) {
    const 파일 = path.basename(경로);
    console.error(`A ${파일}`);
    const r = (재기표[파일] = await 워크플로재기('{repo}', 파일));
    const 빨강 = r.결론별.failure == null ? null : r.결론별.failure + (r.결론별.timed_out || 0) + (r.결론별.startup_failure || 0);
    넣기({
      관문: 문서이름[파일] || `${이름} (문서에 없음)`, 담당도구: 경로, 돈횟수: r.전체, 막은횟수: 빨강,
      넘긴횟수: r.결론별.cancelled == null ? null : r.결론별.cancelled + r.결론별.skipped,
      결론별: r.결론별, 진행중_대기: r.진행중_대기, master만: r.master만,
      잰방법: `GitHub Actions 실행 목록의 total_count(창 ${r.방법}, 모든 가지). 막은횟수는 빨강으로 끝난 실행 수(failure + timed_out + startup_failure), 넘긴횟수는 cancelled + skipped.${r.검산 ? ` 검산: ${r.검산}.` : ''}`,
      기록자리: `gh api repos/{owner}/{repo}/actions/workflows/${파일}/runs`,
      한계: `push 뒤에 돌아 push를 막지 않는다. 다시 돌린 실행은 마지막 시도의 결론만 센다. 진행 중 · 대기 실행은 결론이 없다.${덧[파일] ? ` ${덧[파일]}` : ''}`,
    });
  }

  // 빨강 실행의 깨진 자리
  const 빨강 = {}; // `${곳}/${파일}` → 실행들(작업 포함)
  if (단계도) {
    for (const [곳, 파일] of [['{repo}', 'syntax-check.yml'], ['{repo}', 'wide-tests.yml'], ['{repo}', 'records-check.yml'], ['SYNK-talk', 'ci.yml']]) {
      console.error(`단계 ${곳} ${파일}`);
      const 실행들 = await 빨강목록(곳, 파일);
      await 한도기다림(실행들.length);
      await 작업읽기(곳, 실행들);
      빨강[`${곳}/${파일}`] = 실행들;
      const 줄 = 결과.관문들.find((x) => 곳 === '{repo}' && x.담당도구.endsWith(`/${파일}`));
      if (줄) 줄.깨진자리 = 깨진자리(실행들);
    }
  }
  const 단계재기 = async (곳, 파일, 작업re, 단계re, t0) => {
    const 실행들 = 빨강[`${곳}/${파일}`];
    if (!실행들) return null;
    const 뒤 = 실행들.filter((x) => x.때 >= t0);
    const 성공 = await 날마다(곳, 파일, 'success', null, t0);
    const 간 = 뒤.filter((x) => 단계결론(x, 작업re, 단계re)).length;
    return { 돈: 성공 == null ? null : 성공 + 간, 단계빨강: 뒤.filter((x) => 단계결론(x, 작업re, 단계re) === 'failure').length, 실행들: 뒤 };
  };

  // 문서 표의 단계 · 작업 꼴 관문
  for (const g of 단계관문) {
    console.error(`단계 관문 ${g.관문}`);
    const 딴곳 = g.곳 !== '{repo}';
    const 워크 = 딴곳 ? await 워크플로재기(g.곳, g.파일) : 재기표[g.파일];
    const r = await 단계재기(g.곳, g.파일, g.작업, g.단계, Date.parse(창시작));
    넣기({
      관문: g.관문, 담당도구: g.담당도구, 돈횟수: r ? r.돈 : null, 막은횟수: r ? r.단계빨강 : null, 넘긴횟수: null,
      워크플로전체: { 돈횟수: 워크.전체, 결론별: 워크.결론별 },
      잰방법: r ? '성공 실행 수 + 빨강 실행 가운데 그 단계까지 간 수를 돈횟수로, 그 단계가 failure인 빨강 실행 수를 막은횟수로 셌다(빨강 실행마다 작업 · 단계 이름을 읽음).' : '--단계 없이 돌려 단계별 수를 읽지 않았다.',
      기록자리: `gh api repos/{owner}/${g.곳}/actions/runs/<id>/jobs`,
      한계: `이름이 같은 워크플로 파일은 없다. ${g.담당도구} 안에서 돈다. 취소된 실행에서 그 단계가 돌았는지는 세지 않았다.`,
    });
  }

  // B. 시험 한 파일이 곧 관문
  let 기록시험 = null; // records-check 빨강 실행마다 깨진 시험 파일
  for (const g of 시험관문) {
    console.error(`B ${g.시험}`);
    const 생김 = Date.parse(깃(['log', 'origin/master', '--diff-filter=A', '--format=%cI', '--', g.시험]).split('\n').pop());
    const t0 = Math.max(생김, Date.parse(창시작));
    const r = await 단계재기('{repo}', g.파일, g.작업, g.단계, t0);
    let 막은 = null; let 방법 = '빨강 실행의 로그를 읽지 않아 어느 시험이 깨졌는지는 모른다.';
    if (g.로그로 && r && r.실행들.length <= 40) {
      기록시험 ||= new Map(await 모두(r.실행들, async (x) => [x.id, await 깨진시험파일(x)]));
      막은 = r.실행들.filter((x) => (기록시험.get(x.id) || []).includes(g.시험)).length;
      방법 = `빨강 실행 ${r.실행들.length}건의 실패 로그에서 not ok 줄의 시험 파일 이름을 읽었다(이 가운데 master 가지 ${r.실행들.filter((x) => x.가지 === 'master' && (기록시험.get(x.id) || []).includes(g.시험)).length}건).`;
    }
    넣기({
      관문: g.관문, 담당도구: `${g.시험} (${g.파일}의 ${g.단계.source.replace(/^\^/, '')} 단계)`, 돈횟수: r ? r.돈 : null, 막은횟수: 막은, 넘긴횟수: null,
      시험단계빨강수: r ? r.단계빨강 : null, 시험고친커밋수: 커밋수([g.시험]), 지키는원본고친커밋수: 커밋수(g.원본), 지키는원본: g.원본,
      시험생긴때: iso(생김),
      잰방법: `돈횟수는 시험이 생긴 뒤(창 안) 만들어진 ${g.파일} 실행 가운데 성공 수 + 그 시험 단계까지 간 빨강 수. ${방법} 커밋 수는 git log origin/master --since.`,
      기록자리: `gh api …/workflows/${g.파일}/runs · …/runs/<id>/jobs · git log`,
      한계: `${막은 == null ? `막은횟수는 기록 없음. 그 단계는 시험 파일 여럿을 한꺼번에 돌려 단계 이름으로는 가를 수 없고, 빨강 실행이 수십 건을 넘어 로그를 받지 않았다. 시험단계빨강수가 위쪽 끝이다. ` : ''}시험이 생긴 커밋 시각으로 갈라서 그 커밋보다 앞선 가지의 실행도 섞인다.${g.덧 ? ` ${g.덧}` : ''}`,
    });
  }

  // C. 조건부 시험 로컬 판정 — 로컬 일꾼의 대기열 기록
  const 일꾼 = path.join(os.homedir(), 'security-audit-skill', 'SYNK-conditional-qa');
  let c = null;
  try {
    const q = JSON.parse(fs.readFileSync(path.join(일꾼, 'queue.json'), 'utf8'));
    const 안 = q.items.filter((x) => Date.parse(x.startedAt || x.notRun?.at || q.activatedAt) >= Date.parse(창시작));
    const 수 = (목록, 열쇠) => 목록.reduce((표, x) => { const k = 열쇠(x); 표[k] = (표[k] || 0) + 1; return 표; }, {});
    const 회차 = fs.readdirSync(path.join(일꾼, 'runs')).filter((이름) => Number(이름.split('-').pop()) >= Date.parse(창시작)).length;
    c = {
      상태별: 수(안, (x) => x.status), 안돌림까닭: 수(안.filter((x) => x.notRun), (x) => x.notRun.reason),
      실패꼴: 수(안.filter((x) => x.status === 'failed'), (x) => String(x.error || '').replace(/\d+\/\d+.*/, 'N/M').replace(/:.*/, '').slice(0, 60)),
      다시재서통과: 안.filter((x) => x.status === 'passed' && (x.history || []).some((h) => h.status === 'failed')).length,
      회차폴더수: 회차, 대기열켠때: q.activatedAt, 항목수: 안.length,
    };
  } catch { /* 일꾼 기록이 이 PC에 없다 */ }
  넣기({
    관문: '조건부 시험 로컬 판정 (커밋 상태 conditional-qa/local)', 담당도구: 'tools/conditional-qa/worker.cjs',
    돈횟수: c ? (c.상태별.passed || 0) + (c.상태별.failed || 0) : null, 막은횟수: c ? c.상태별.failed || 0 : null, 넘긴횟수: c ? c.상태별['not-run'] || 0 : null,
    세부: c,
    잰방법: '로컬 일꾼 대기열 queue.json의 커밋별 마지막 상태를 셌다(passed + failed = 돈횟수, failed = 막은횟수, not-run = 넘긴횟수). 회차폴더수는 runs/ 아래 폴더 수로 다시 잰 것까지 든다.',
    기록자리: '~/security-audit-skill/SYNK-conditional-qa/queue.json · runs/',
    한계: 'GitHub 커밋 상태와 하나씩 대조하지 않았다(커밋마다 API 한 번이라 8천 번). 커밋별 마지막 상태라 다시 재서 통과로 바뀐 실패는 「다시재서통과」에만 남는다. 대기열은 2026-11-01 18:25 KST에 켜졌다.',
  });

  // D. CI 빨간불 알림
  let 상태 = null;
  try { 상태 = JSON.parse(fs.readFileSync(path.join(path.resolve(저장소, 깃(['rev-parse', '--git-common-dir'])), 'synk-ci빨간불', '상태.json'), 'utf8')); } catch { /* 없음 */ }
  넣기({
    관문: 'CI 빨간불 알림', 담당도구: 'tools/ci빨간불.js', 돈횟수: null, 막은횟수: null, 넘긴횟수: null,
    지금상태: 상태 && { 확인시각: 상태.확인시각, 상태별: Object.values(상태.워크플로).reduce((표, w) => { 표[w.상태] = (표[w.상태] || 0) + 1; return 표; }, {}) },
    잰방법: '상태 파일과 회차 기록 파일을 읽었다.',
    기록자리: '<공용 git 폴더>/synk-ci빨간불/상태.json · <공용 git 폴더>/synk-숨김실행/ci빨간불.log',
    한계: '기록 없음. 상태.json은 지금 상태만 담고 회차마다 덮어쓴다. ci빨간불.log도 마지막 회차만 남는다. 보낸 알림을 쌓는 파일은 코드에서 찾지 못했다.',
  });

  결과.gh호출수 = 호출수;
  fs.writeFileSync(path.join(여기, '결과_CI.json'), `${JSON.stringify(결과, null, 2)}\n`);
  console.error(`끝 — gh 호출 ${호출수}번 → 결과_CI.json`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
