/* 공개 — synk.im(공개 저장소 main)에 내 파일만 얹어 올리는 도구.
 * 임시 bare 원격(file://, 부분 클론 허용)·로컬 HTTP 서버(공개 주소 흉내)·가짜 gh로 잰다.
 * 실제 synk-policy·synk.im·GitHub·전역 git 설정은 건드리지 않는다. */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const 원도구 = require(path.join(REPO, 'tools', '공개.js'));
const { 검수증거, 다시증거 } = require('./lib/검수증명.js');
// 기존 배포 시나리오도 실제 증거를 만든다. 생산 코드에는 시험용 검수 우회가 없다.
async function 증거있는실행(명령, 옵션) {
  const { _검수시험, ...실제 } = 옵션;
  if (실제.실행 && 실제.계획 && 실제.메시지 && !실제.위에 && !실제.검수 && _검수시험) {
    const 폴더 = path.join(_검수시험.뿌리, `검수-${crypto.randomBytes(4).toString('hex')}`);
    const 후보 = path.join(폴더, 'candidate');
    const 미리 = await 원도구[명령]({ ...실제, 실행: false, 후보폴더: 후보 });
    실제.검수 = 미리.결과 === '미리 보기'
      ? await 검수증거({ ..._검수시험, 배포후보: 후보, 폴더: path.join(폴더, 'review') }) : '미리보기에서-차단';
  }
  return 원도구[명령](실제);
}
const 도구 = { ...원도구, 올리기: o => 증거있는실행('올리기', o), 기준: o => 증거있는실행('기준', o) };
const 속 = 도구._시험;
const 엇 = require(path.join(REPO, 'tools', 'lib', 'import엇갈림.js'));

const 빠른 = require('./lib/git빠른픽스처.js');

// 시험 git은 이 PC·CI의 시스템·전역 설정을 읽지 않는다. curl은 프록시를 타지 않는다.
// 전역 자리에는 자동 정리(maintenance · gc --auto)만 끈 시험 전용 설정을 둔다(11-11 — 픽스처 git 수 줄이기, tests/lib/git빠른픽스처.js).
for (const k of Object.keys(process.env)) if (/^GIT_/.test(k)) delete process.env[k];
Object.assign(process.env, {
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: 빠른.시험전역설정('synk-publish-test'),
  GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid',
  NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost',
});

const 블롭id = (b) => crypto.createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${b.length}\0`), b])).digest('hex');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const sha12 = (b) => sha(b).slice(0, 12);
const 글 = (s) => Buffer.from(s, 'utf8');

function 쓰기(폴더, 경로, 내용) {
  const 파일 = path.join(폴더, ...경로.split('/'));
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  fs.writeFileSync(파일, 내용);
}

/** 공개 저장소 .github/site-check/check.mjs의 도구 이름 단계와 같은 꼴(낱말·태그 목록과 skipPage가 빼는 쪽만 바꾼다) */
const 점검원문 = (낱말, 태그 = 'suno|\\budio\\b', 뺀쪽 = 'privacy|terms|data-deletion|brief|ai\\/manual') => [
  '// 2. 도구 이름',
  '  const skipDir = /(^|\\/)(vendor|node_modules)\\//;',
  `  const skipPage = /^((en\\/)?(${뺀쪽})\\/|ai\\/book\\/index\\.html$)/;`,
  '  const skipFile = /(^|\\/)knowledge-engine\\.js$/;',
  "  const listOf = b64 => new RegExp(Buffer.from(b64, 'base64').toString('utf8'), 'i');",
  `  const words = listOf('${Buffer.from(낱말).toString('base64')}');`,
  `  const tagWords = listOf('${Buffer.from(태그).toString('base64')}');`,
  '    if (/\\.(html|js|mjs|css|json|txt|xml|md|svg|webmanifest)$/i.test(f)) {',
  '',
].join('\n');

/** 공개 전 점검의 측정 자리에 끼우는 빈 측정(오류 · 위반 없음) */
const 빈쪽재기 = async (일) => ({ 주소: 일.주소, 실림: true, 오류: [], 콘솔: [], axe: { 좁은: { 어긴것: [] }, 넓은: { 어긴것: [] } }, 문제: null });

/**
 * 임시 공개 저장소: bare origin(main) + 남이 올리는 작업본. 도구 사본(bare 부분 클론)은 도구가 따로 받는다.
 * 만드는 상태는 예전(설정 · remote add · fetch · reset · add · commit · push)과 같다 — git 프로세스 수만 줄였다(11-11, tests/lib/git빠른픽스처.js):
 * 설정은 config 파일에 한 번에 적고, 바탕은 작업본에서 커밋한 뒤 push 대신 객체를 복사해 origin 가지 · 작업본의 origin/main을 세운다.
 * 남의 공개(올림)는 origin에 fast-import로 같은 커밋을 만들고 작업본은 fetch · reset으로 따라간다(옛 판과 다른 것은 작업본 FETCH_HEAD 하나 — 읽는 곳 없음).
 */
function 새공개본(t, 파일 = {}) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-publish-test-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  const origin = path.join(뿌리, 'origin.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  빠른.설정붙이기(origin, [['uploadpack', { allowFilter: true, allowAnySHA1InWant: true }]]);
  const 작업 = path.join(뿌리, '남');
  execFileSync('git', ['init', '-q', '-b', 'main', 작업]);
  빠른.설정붙이기(path.join(작업, '.git'), [빠른.원격설정(origin)]);
  const g = (...a) => execFileSync('git', ['-C', 작업, '-c', 'core.autocrlf=false', '-c', 'core.quotepath=false', ...a], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  /** 남의 공개(다른 세션이 synk-policy에 직접 올림) — 도구가 그사이 올린 커밋 위에 */
  const 올림 = (바꿀 = {}, 지울 = [], 메시지 = '남의 공개') => {
    // 바꿀 것 · 지울 것 없이 부르면 빈 커밋이다(남이 건 「Pages 다시 걸기」 흉내, 11-11) — 빠른 길은 바뀐 것이 없으면 던지므로 옛 길로 간다
    const 빈 = !Object.keys(바꿀).length && !지울.length;
    const 새것 = 빈 ? null : 빠른.원격에빠른커밋(origin, 'main', { ...바꿀, ...Object.fromEntries(지울.map((p) => [p, null])) }, `${메시지}\n`);
    if (새것 === null) return 올림복제(바꿀, 지울, 메시지, { 빈 });
    g('fetch', '-q', 'origin');
    g('reset', '-q', '--hard', 'origin/main');
    return 새것;
  };
  /** 올림의 옛 길 — 작업본에서 받아 고치고 커밋해 push한다(fast-import가 같은 커밋을 못 만드는 경우 · 일부러 거는 빈 커밋) */
  const 올림복제 = (바꿀 = {}, 지울 = [], 메시지 = '남의 공개', { 빈 = false } = {}) => {
    g('fetch', '-q', 'origin');
    g('reset', '-q', '--hard', 'origin/main');
    for (const [p, v] of Object.entries(바꿀)) 쓰기(작업, p, v);
    for (const p of 지울) fs.rmSync(path.join(작업, ...p.split('/')));
    g('add', '-A');
    g('commit', '-q', ...(빈 ? ['--allow-empty'] : []), '-m', 메시지);
    g('push', '-q', 'origin', 'main');
    return g('rev-parse', 'HEAD').trim();
  };
  // 바탕(첫 커밋): 작업본에서 커밋하고, push 대신 객체를 복사해 origin 가지와 작업본의 origin/main(push가 세우는 추적 ref)을 세운다
  for (const [p, v] of Object.entries({ '.github/site-check/check.mjs': 점검원문('suno|금지낱말'), ...파일 })) 쓰기(작업, p, v);
  g('add', '-A');
  g('commit', '-q', '-m', '바탕');
  const 바탕 = g('rev-parse', 'HEAD').trim();
  빠른.객체복사로세우기(path.join(작업, '.git'), origin, 'main', 바탕);
  g('update-ref', 'refs/remotes/origin/main', 바탕, '');
  const 사본 = path.join(뿌리, '사본.git');
  const 원격주소 = `file:///${origin.replace(/\\/g, '/')}`;
  const og = (...a) => execFileSync('git', ['--git-dir', origin, '-c', 'core.quotepath=false', ...a], { stdio: ['pipe', 'pipe', 'pipe'] });
  return {
    뿌리, origin, 작업, 바탕, 올림, 사본, 원격주소,
    머리: () => og('rev-parse', 'main').toString().trim(),
    파일: (p, rev = 'main') => og('show', `${rev}:${p}`),
    있나: (p, rev = 'main') => { try { og('cat-file', '-e', `${rev}:${p}`); return true; } catch (_) { return false; } },
    og,
    /** 로컬 폴더(빌드 출력 흉내) */
    로컬: (이름, 파일들) => { const d = path.join(뿌리, 이름); fs.mkdirSync(d, { recursive: true }); for (const [p, v] of Object.entries(파일들)) 쓰기(d, p, v); return d; },
    후보폴더: () => path.join(뿌리, `후보-${crypto.randomBytes(3).toString('hex')}`),
    // 공개 전 점검(4-1)은 크롬 대신 빈 측정을 쓴다 — 그 점검 자체는 tests/공개전점검.test.js가 본다
    // Pages 유실 살피기(11-10)는 끈다 — 켜는 시험은 다시걸기안함: false와 가짜 gh를 함께 준다(진짜 gh를 부르지 않게)
    옵션: (덧 = {}) => ({ 사본, 원격주소, 주소: 'http://127.0.0.1:9', 점검안함: true, 다시걸기안함: true, 검수저장소: 작업,
      _검수시험: { 저장소: 작업, 바탕, 뿌리 }, _쪽재기: 빈쪽재기, ...덧 }),
  };
}

/** 공개 주소 흉내: 경로 → 바이트. 쿼리는 무시한다. */
async function 공개서버(t) {
  const 파일 = new Map();
  const 요청 = [];
  const 서버 = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname.slice(1));
    요청.push(`${req.method} ${p}`);
    const b = 파일.get(p);
    if (!b) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('없음'); return; }
    res.writeHead(200, { 'content-length': b.length, 'x-cache': 'HIT' });
    res.end(req.method === 'HEAD' ? undefined : b);
  });
  await new Promise((r) => 서버.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => 서버.close(r)));
  return { 주소: `http://127.0.0.1:${서버.address().port}`, 파일, 요청 };
}

/** 가짜 gh: run list는 목록(배포 점검 실행 · 부른 차례) 함수가, run view는 실패 단계 하나, rerun은 기록만(다시실패면 던진다),
 *  run download는 아티팩트[이름]의 파일들(경로 → 내용)을 -D 폴더에 쓴다(없으면 던진다 — 옛 점검·만료 흉내).
 *  Pages 유실(11-10): --workflow pages-build-deployment 목록은 페이지(부른 차례) 함수가, api …/runs/<id>/jobs는 작업(id),
 *  api …/jobs/<id>/logs는 로그[id](없으면 던진다) */
function 가짜gh(목록, { 다시실패 = false, 아티팩트 = {}, 페이지 = () => [], 작업 = () => null, 로그 = {} } = {}) {
  const 부름 = [];
  const gh = (args) => {
    부름.push(args.join(' '));
    if (args[0] === 'run' && args[1] === 'list') {
      const pages = args.includes('pages-build-deployment');
      const n = 부름.filter((a) => a.startsWith('run list') && a.includes('pages-build-deployment') === pages).length;
      return JSON.stringify(pages ? 페이지(n) : 목록(n));
    }
    if (args[0] === 'api') {
      const 잡 = /\/actions\/runs\/(\d+)\/jobs$/.exec(args[1]);
      if (잡) {
        const j = 작업(Number(잡[1]));
        if (!j) throw Object.assign(new Error('no run'), { 이유: `gh api 실패 — 실행 ${잡[1]} 없음` });
        return JSON.stringify({ total_count: j.length, jobs: j });
      }
      const 줄 = /\/actions\/jobs\/(\d+)\/logs$/.exec(args[1]);
      if (줄) {
        if (로그[줄[1]] == null) throw Object.assign(new Error('no log'), { 이유: `gh api 실패 — 작업 ${줄[1]} 로그 없음` });
        return 로그[줄[1]];
      }
    }
    if (args[0] === 'run' && args[1] === 'view') return JSON.stringify({ jobs: [{ steps: [{ name: '점검', conclusion: 'failure' }, { name: '준비', conclusion: 'success' }] }] });
    if (args[0] === 'run' && args[1] === 'rerun') { if (다시실패) throw Object.assign(new Error('rerun 거절'), { 이유: 'gh run rerun 실패 — 권한 없음' }); return ''; }
    if (args[0] === 'run' && args[1] === 'download') {
      const 이름 = args[args.indexOf('-n') + 1], 폴더 = args[args.indexOf('-D') + 1];
      if (!아티팩트[이름]) throw Object.assign(new Error('no artifact'), { 이유: `gh run download 실패 — no artifact matches ${이름}` });
      for (const [p, v] of Object.entries(아티팩트[이름])) 쓰기(폴더, p, v);
      return '';
    }
    throw new Error(`모르는 gh ${args.join(' ')}`);
  };
  gh.부름 = 부름;
  return gh;
}

const 실행 = (id, sha, status, conclusion, attempt = 1, at = '2026-10-19T00:00:00Z') => ({ databaseId: id, headSha: sha, status, conclusion, createdAt: at, url: `u/${id}`, attempt });

/** Pages 실행의 작업 셋 — deploy 작업 id는 실행 id × 10 + 1 */
const 페이지작업 = (id, deploy결론, deploy상태 = 'completed') => [
  { id: id * 10, name: 'build', status: 'completed', conclusion: 'success' },
  { id: id * 10 + 2, name: 'report-build-status', status: 'completed', conclusion: 'success' },
  { id: id * 10 + 1, name: 'deploy', status: deploy상태, conclusion: deploy상태 === 'completed' ? deploy결론 : null },
];
/** deploy 작업 로그 — 11-10 실측 로그(qa/pages-배포유실-20261110)의 줄 꼴을 줄인 것 */
const 로그줄 = (...줄) => `\uFEFF${줄.map((x, i) => `2026-11-09T20:${String(30 + i).padStart(2, '0')}:00.0000000Z ${x}`).join('\n')}\n`;
const 배포로그 = {
  // 첫 시도: syncing_files를 되풀이하다 시간 초과 직전에 빈칸 한 줄(b2e8f31f 1번째 시도)
  빈칸: 로그줄('Created deployment for b2e8f31f, ID: b2e8f31f', 'Current status: deployment_queued', 'Current status: syncing_files', 'Getting Pages deployment status...',
    'Current status: syncing_files', 'Getting Pages deployment status...', 'Current status: ', '##[error]Timeout reached, aborting!', 'Canceling Pages deployment...', 'Canceled deployment with ID b2e8f31f'),
  // 같은 커밋으로 다시 건 회차: 처음부터 빈칸(POST pages/builds 회차)
  빈칸다시: 로그줄('Created deployment for b2e8f31f, ID: b2e8f31f', 'Current status: ', 'Current status: ', 'Current status: ', '##[error]Timeout reached, aborting!', 'Canceled deployment with ID b2e8f31f'),
  // 멈춤: 빈칸 없이 syncing_files에서 10분(9bb747da 1번째 시도)
  멈춤: 로그줄('Created deployment for 9bb747da, ID: 9bb747da', 'Current status: deployment_queued', 'Current status: syncing_files', 'Current status: syncing_files',
    '##[error]Timeout reached, aborting!', 'Canceling Pages deployment...', 'Canceled deployment with ID 9bb747da'),
  // 겹침: 앞 배포가 진행 중이라 만들기부터 거절(b78bdd6a)
  겹침: 로그줄('##[error]Creating Pages deployment failed',
    '##[error]HttpError: Deployment request failed for b78bdd6a due to in progress deployment. Please cancel 65b0a028 first or wait for it to complete.'),
  성공: 로그줄('Created deployment for 5663f740, ID: 5663f740', 'Current status: deployment_in_progress', 'Current status: syncing_files', 'Reported success!'),
  취소: 로그줄('Created deployment for 6817f379, ID: 6817f379', 'Current status: deployment_in_progress', 'Current status: syncing_files', 'Canceling Pages deployment...', 'Canceled deployment with ID 6817f379'),
};

const 후보읽기 = (폴더, p) => fs.readFileSync(path.join(폴더, ...p.split('/')));
const 종류들 = (r) => Object.fromEntries(r.항목.map((x) => [x.경로, x.종류]));

// ── 미리 보기 ──────────────────────────────────────────────────────────────

test('미리 보기: 공개본 + 내 파일만 · 같은 파일과 줄끝만 다른 파일은 뺀다 · 원격은 그대로 · 사본은 bare', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': 'A\n', 'b.txt': 'B\n', 'c.txt': 'C1\nC2\n' });
  const 로컬 = 공.로컬('빌드', { 'a.txt': 'A2\n', 'b.txt': 'B\n', 'c.txt': 'C1\r\nC2\r\n', 'new/d.txt': 'D\n' });
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt', 'b.txt', 'c.txt', 'new/d.txt'] }));
  assert.equal(r.결과, '미리 보기');
  assert.deepEqual(종류들(r), { 'a.txt': '바꿈', 'new/d.txt': '새' });
  assert.match(r.건너뜀.find((x) => x.경로 === 'b.txt').이유, /이미 공개본과 같다/);
  assert.match(r.건너뜀.find((x) => x.경로 === 'c.txt').이유, /줄끝만 다르다/);
  assert.match(r.계획, /^[0-9a-f]{12}$/);
  assert.equal(공.머리(), 공.바탕, '미리 보기는 push하지 않는다');
  assert.equal(execFileSync('git', ['--git-dir', 공.사본, 'rev-parse', '--is-bare-repository'], { encoding: 'utf8' }).trim(), 'true');
  const 다시 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt', 'b.txt', 'c.txt', 'new/d.txt'] }));
  assert.equal(다시.계획, r.계획, '같은 입력·같은 공개본이면 계획 해시가 같다');
  const 줄끝도 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['c.txt'], 줄끝도: true }));
  assert.deepEqual(종류들(줄끝도), { 'c.txt': '바꿈' });
});

test('3방향(--기준): 기준 뒤 남이 같은 파일을 고쳤으면 둘 다 살리고, 겹치면 멈춘다', async (t) => {
  const 줄들 = Array.from({ length: 10 }, (_, i) => `줄 ${i + 1}`);
  const 판 = (고침) => `${줄들.map((l, i) => 고침[i] ?? l).join('\n')}\n`;
  const 공 = 새공개본(t, { 'page.html': 판({}), 'logo.webp': Buffer.from([1, 0, 2, 3]) });
  const 기준 = 공.바탕;
  공.올림({ 'page.html': 판({ 1: '줄 2 — 남이 공개본에서 고침' }), 'logo.webp': Buffer.from([1, 0, 9, 9]) });
  const 내판 = 공.로컬('내판', { 'page.html': 판({ 8: '줄 9 — 내가 고침' }), 'logo.webp': Buffer.from([1, 0, 7, 7]) });

  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 내판, 항목: ['page.html'], 기준, 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기');
  assert.match(r.항목[0].방법, /3방향/);
  const 합친 = 후보읽기(후보, 'page.html').toString('utf8');
  assert.match(합친, /줄 2 — 남이 공개본에서 고침/);
  assert.match(합친, /줄 9 — 내가 고침/);

  // 앞 공개본을 후보 곁에 남긴다 — 검수는 달라진 곳만 읽고, manifest에는 들지 않는다. 같은 폴더로 다시 미리 봐도 멈추지 않는다
  const 기록 = JSON.parse(fs.readFileSync(path.join(후보, '후보.json'), 'utf8'));
  const 앞글 = fs.readFileSync(path.join(후보, '.앞판', 'page.html'));
  assert.equal(기록.앞판['page.html'], 블롭id(앞글));
  assert.match(앞글.toString('utf8'), /줄 2 — 남이 공개본에서 고침/);
  assert.doesNotMatch(앞글.toString('utf8'), /내가 고침/);
  assert.equal(기록.항목.some((x) => x.경로.startsWith('.앞판')), false);
  assert.equal((await 도구.올리기(공.옵션({ 원본: 내판, 항목: ['page.html'], 기준, 후보폴더: 후보 }))).결과, '미리 보기');

  // 기준 없이 덮으면 남의 변경이 되돌아간다 — 하루 안에 남이 고친 파일이라고 알린다
  const 덮기 = await 도구.올리기(공.옵션({ 원본: 내판, 항목: ['page.html'] }));
  assert.ok(덮기.알림.some((x) => x.검사 === '덮어쓰기' && x.경로 === 'page.html'));

  // 같은 줄을 둘 다 고치면 멈춘다 · 그림을 둘 다 바꿔도 멈춘다
  const 겹침 = 공.로컬('겹침', { 'page.html': 판({ 1: '줄 2 — 나도 고침' }) });
  const g = await 도구.올리기(공.옵션({ 원본: 겹침, 항목: ['page.html'], 기준 }));
  assert.equal(g.결과, '걸림');
  assert.match(g.걸림[0].이유, /1곳 겹친다/);
  const 그림 = await 도구.올리기(공.옵션({ 원본: 내판, 항목: ['logo.webp'], 기준 }));
  assert.equal(그림.결과, '걸림');
  assert.match(그림.걸림[0].이유, /그림·바이너리/);
  assert.equal(공.머리() !== 기준, true);
});

/** PATH 앱 묶음 흉내: 화면 코드, 첫 쪽(앱의 해시를 꼬리표로 부른다), 홈 자료와, 묶음 도구가 적는 꼴의 명세(원본, 파일, 화면 해시, 지을 때 본 공개 커밋, 봉인). */
function 앱묶음({ 화면 = '옛 겉', 마감 = '5월 20일', 바탕 = null, 공유그림 = 'https://synk.im/assets/og/path-app.jpg', 더 = {} } = {}) {
  const 앱 = `export const 화면 = '${화면}';\nexport const 마감 = '${마감}';\n`;
  const 파일들 = { 'app.mjs': 앱, 'home-feed.json': `{"마감":"${마감}"}\n`,
    'index.html': `<!doctype html>\n<meta name="synk-visit-scope" content="excluded">\n<meta property="og:image" content="${공유그림}">\n<script type="module" src="./app.mjs?v=${sha(글(앱))}"></script>\n`, ...더 };
  const files = Object.entries(파일들).map(([name, 몸]) => ({ name, sha256: sha(글(몸)) }));
  const 명세 = { version: 1, builtOn: 바탕, sourceFiles: [['app.mjs', 화면], ['study-data.mjs', 마감]].map(([이름, 몸]) => ({ file: `experiences/path-app/${이름}`, sha256: sha(글(`원본 ${몸}`)) })),
    files, outputFiles: files.filter((x) => ['app.mjs', 'index.html'].includes(x.name)).map(({ name, sha256 }) => ({ file: name, sha256 })) };
  명세.seal = require('../tools/lib/묶음명세.cjs').봉인(명세);
  return Object.fromEntries([...Object.entries(파일들), ['build-manifest.json', `${JSON.stringify(명세, null, 2)}\n`]].map(([이름, 몸]) => [`path/app/${이름}`, 몸]));
}

test('3방향(PATH 앱): 지을 때의 공개 커밋을 기준으로 주면, 그 뒤 올라온 정정한 자료를 덮지 않고 멈춘다(2026-12-15)', async (t) => {
  const { 공개기준찾기 } = await import('../tools/path자료/공개판짓기.mjs');
  const 열린판 = 앱묶음(), 항목 = Object.keys(열린판), 공 = 새공개본(t, 열린판);
  const 원본 = 공.로컬('새 겉', 앱묶음({ 화면: '새 겉', 바탕: 공.바탕 }));
  const 받아둠 = await 도구.올리기(공.옵션({ 원본, 항목 })); // 도구가 사본을 받아 둔다
  assert.equal(받아둠.결과, '미리 보기', JSON.stringify(받아둠.걸림));
  const 본파일들 = new Map(항목.map((p) => [p.slice('path/app/'.length), 글(열린판[p])]));
  const 기준 = await 공개기준찾기(본파일들, { 사본: 공.사본 });
  assert.equal(기준, 공.바탕);
  const 첫후보 = 공.후보폴더(), 첫미리 = await 도구.올리기(공.옵션({ 원본, 항목, 기준, 후보폴더: 첫후보 }));
  assert.deepEqual(첫미리.걸림, [], '그사이 바뀐 것이 없으면 그대로 올라간다');
  for (const p of ['path/app/index.html', 'path/app/app.mjs']) assert.equal(sha(후보읽기(첫후보, p)), sha(후보읽기(원본, p)), '공개 도구가 새로 맞춘 꼬리표도 묶음에 적힌 것과 같다');

  // 새 겉을 짓고 올리기 전에 자료 회차가 같은 날 정정한 마감을 올렸다
  const 정정 = 공.올림(앱묶음({ 마감: '5월 25일', 바탕: 공.바탕 }), [], 'PATH 자료 확인');
  const 멈춘 = await 도구.올리기(공.옵션({ 원본, 항목, 기준 }));
  assert.ok(멈춘.걸림.some((x) => x.경로 === 'path/app/build-manifest.json' && x.검사 === '3방향'), JSON.stringify(멈춘.걸림));
  // 올릴 때 새로 받은 커밋을 기준으로 주거나 기준을 아예 주지 않으면 3방향은 걸리지 않는다. 그대로 두면 옛 마감으로 덮으므로 명세가 적은 바탕에서 멈춘다
  for (const 덧 of [{ 기준: 정정 }, {}]) {
    const 덮음 = await 도구.올리기(공.옵션({ 원본, 항목, ...덧 }));
    assert.deepEqual(덮음.걸림.map((x) => `${x.경로} ${x.검사}`), ['path/app/build-manifest.json 묶음 명세'], JSON.stringify(덮음.걸림));
    assert.match(덮음.걸림[0].이유, new RegExp(`${공.바탕.slice(0, 8)} 위에서 지은 묶음인데 지금 공개본은 ${정정.slice(0, 8)}`));
  }
  // 정정한 자료 위에서 다시 지은 묶음은 올라간다. path/app 밖의 공개가 뒤에 더 나가도 바탕은 그대로다
  공.올림({ 'index.html': '다른 쪽의 공개\n' });
  const 다시 = 공.로컬('다시 지은 새 겉', 앱묶음({ 화면: '새 겉', 마감: '5월 25일', 바탕: 정정 })), 후보 = 공.후보폴더();
  const 올라감 = await 도구.올리기(공.옵션({ 원본: 다시, 항목, 기준: 정정, 후보폴더: 후보 }));
  assert.deepEqual([올라감.걸림, 종류들(올라감)], [[], { 'path/app/app.mjs': '바꿈', 'path/app/build-manifest.json': '바꿈', 'path/app/index.html': '토큰' }], '이미 같은 홈 자료는 건너뛰고, 첫 쪽은 꼬리표만 갈린다');
  assert.match(후보읽기(후보, 'path/app/app.mjs').toString('utf8'), /새 겉[\s\S]*5월 25일/);
});

test('묶음 명세(PATH 앱): 명세 없이 첫 쪽만 고친 공개와 검수용 묶음은 막고, 공유 그림만 올리는 공개는 막지 않는다(2026-12-15)', async (t) => {
  const 그림주소 = 'https://synk.im/assets/og/path-app.jpg', 옛그림 = Buffer.from([1, 0, 2]), 그림 = Buffer.from([1, 0, 3]);
  const 열린판 = 앱묶음(), 공 = 새공개본(t, { ...열린판, 'assets/og/path-app.jpg': 옛그림 });
  const 막힌곳 = (r) => r.걸림.filter((x) => x.검사 === '묶음 명세').map((x) => x.경로);
  // 12-06부터 12-10까지 여섯 번 있었던 일: 첫 쪽의 검색용 두 줄만 고쳐 명세 없이 올렸다
  const 첫쪽만 = 공.로컬('첫 쪽만', { 'path/app/index.html': 열린판['path/app/index.html'].replace('<script', '<link rel="canonical" href="https://synk.im/path/app/">\n<script') });
  const r = await 도구.올리기(공.옵션({ 원본: 첫쪽만, 항목: ['path/app/index.html'] }));
  assert.equal(r.결과, '걸림');
  assert.deepEqual(막힌곳(r), ['path/app/index.html']);
  // 잠금 없이 지은 검수용 묶음은 바탕이 없다
  const 검수용 = 공.로컬('검수용', 앱묶음({ 화면: '새 겉' }));
  const 검수용결과 = await 도구.올리기(공.옵션({ 원본: 검수용, 항목: Object.keys(열린판) }));
  assert.deepEqual(막힌곳(검수용결과), ['path/app/build-manifest.json'], JSON.stringify(검수용결과.걸림));
  // 공유 그림을 새로 올린다. 첫 쪽이 그림을 꼬리표 없이 부르면 첫 쪽은 그대로다. 꼬리표로 부르던 판이어도 명세째 올리는 첫 쪽이라 꼬리표를 갈지 않고 알린다(4차 교차 검수 GA1)
  const 새그림 = 공.로컬('새 그림', { 'assets/og/path-app.jpg': 그림 }), 그림만 = { 원본: 새그림, 항목: ['assets/og/path-app.jpg'] };
  const 그대로 = await 도구.올리기(공.옵션(그림만));
  assert.deepEqual([막힌곳(그대로), 종류들(그대로)], [[], { 'assets/og/path-app.jpg': '바꿈' }]);
  공.올림(앱묶음({ 바탕: 공.바탕, 공유그림: `${그림주소}?v=${sha(옛그림).slice(0, 10)}` }));
  const 꼬리표 = await 도구.올리기(공.옵션(그림만));
  assert.deepEqual([막힌곳(꼬리표), 종류들(꼬리표)], [[], { 'assets/og/path-app.jpg': '바꿈' }]);
  assert.ok(꼬리표.알림.some((x) => x.경로 === 'path/app/index.html' && x.검사 === '?v=' && /명세째 올리는 묶음의 파일이라 꼬리표를 갈지 않았다.*assets\/og\/path-app\.jpg/.test(x.이유)), JSON.stringify(꼬리표.알림));
  // 이름만 비슷한 다른 폴더(path/application)는 묶음 명세가 보지 않는다(4차 교차 검수 GA7)
  const 다른앱 = 공.로컬('이름이 비슷한 폴더', { 'path/application/index.html': '<!doctype html>\n<meta name="synk-visit-scope" content="excluded">\n<title>다른 앱</title>\n' });
  assert.deepEqual(막힌곳(await 도구.올리기(공.옵션({ 원본: 다른앱, 항목: ['path/application/index.html'] }))), []);
});

test('묶음 명세(PATH 앱): 명세가 없던 옛 앱을 고치면 첫 쪽의 꼬리표를 여느 때처럼 간다(5차 교차 검수 카본 C2)', async (t) => {
  const 옛앱 = "export const 화면 = '명세가 없던 옛 앱';\n", 새앱 = "export const 화면 = '명세가 없던 옛 앱을 고침';\n";
  const 첫쪽 = `<!doctype html>\n<meta name="synk-visit-scope" content="excluded">\n<script type="module" src="./app.mjs?v=${sha(글(옛앱))}"></script>\n`;
  const 공 = 새공개본(t, { 'path/app/app.mjs': 옛앱, 'path/app/index.html': 첫쪽 }), 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 공.로컬('옛 앱 고침', { 'path/app/app.mjs': 새앱 }), 항목: ['path/app/app.mjs'], 후보폴더: 후보 }));
  assert.deepEqual([r.걸림, 종류들(r)], [[], { 'path/app/app.mjs': '바꿈', 'path/app/index.html': '토큰' }], JSON.stringify(r.걸림));
  assert.ok(!r.알림.some((x) => /명세째 올리는 묶음/.test(x.이유)), JSON.stringify(r.알림));
  const 새첫쪽 = 후보읽기(후보, 'path/app/index.html').toString('utf8');
  assert.ok(!새첫쪽.includes(sha(글(옛앱))) && 새첫쪽.includes(`./app.mjs?v=${sha(글(새앱)).slice(0, 8)}`), 새첫쪽);
});

test('묶음 명세(PATH 앱): 바탕 없이 올리는 것은 한 번도 올린 적 없는 폴더뿐이고, 지웠던 폴더에는 지운 공개 위에서 지은 것만 올린다(2026-12-15)', async (t) => {
  const 공 = 새공개본(t, { 'index.html': '홈\n' }), 첫판 = 앱묶음(), 항목 = Object.keys(첫판);
  const 막힌글 = async (이름, 묶음) => (await 도구.올리기(공.옵션({ 원본: 공.로컬(이름, 묶음), 항목 }))).걸림.filter((x) => x.검사 === '묶음 명세').map((x) => x.이유).join();
  assert.equal(await 막힌글('첫 판', 첫판), '');
  const 올린 = 공.올림(첫판), 지운 = 공.올림({}, 항목, 'PATH 앱을 내린다');
  assert.match(await 막힌글('첫 판을 다시', 첫판), /적혀 있지 않은/);
  assert.match(await 막힌글('지우기 전 위에서', 앱묶음({ 바탕: 올린 })), new RegExp(`지금 공개본은 ${지운.slice(0, 8)}이다`));
  assert.equal(await 막힌글('지운 뒤에', 앱묶음({ 바탕: 지운 })), '');
  // 지운 폴더에 명세 없이 옛 화면만 되살리는 공개도 막는다(4차 교차 검수 GB5)
  const 명세없이 = Object.fromEntries(Object.entries(앱묶음({ 바탕: 지운 })).filter(([p]) => !p.endsWith('/build-manifest.json')));
  const 되살림 = await 도구.올리기(공.옵션({ 원본: 공.로컬('명세 없이 되살림', 명세없이), 항목: Object.keys(명세없이) }));
  assert.match(되살림.걸림.filter((x) => x.검사 === '묶음 명세').map((x) => x.이유).join(), /명세 없이 묶음 폴더에 파일을 올린다/, JSON.stringify(되살림.걸림));
});

test('3방향(--기준폴더): 원고 빌드끼리 견줘 내가 바꾼 파일만 올리고 남의 직접 수정은 둔다 · 원고에서 지운 파일은 지운다', async (t) => {
  const 공 = 새공개본(t, {
    'world/a.js': 'A\n', 'world/b.js': 'B-공개본에서 직접 고침\n', 'world/c.js': 'C\n', 'world/old.js': 'OLD\n',
    'world/index.html': `<script src="a.js?v=${sha12(글('A\n'))}"></script>\n<p>hi</p>\n<footer>f</footer>\n<!-- 공개본에만 -->\n`,
    'world/live-only.txt': '남이 공개본에만 올린 파일\n',
  });
  const 기준빌드 = 공.로컬('기준빌드', {
    'a.js': 'A\n', 'b.js': 'B\n', 'c.js': 'C\n', 'old.js': 'OLD\n',
    'index.html': '<script src="a.js?v=aaaaaaaaaaaa"></script>\n<p>hi</p>\n<footer>f</footer>\n',
  });
  const 내빌드 = 공.로컬('내빌드', {
    'a.js': 'A2\n', 'b.js': 'B\n', 'c.js': 'C\n',
    'index.html': '<script src="a.js?v=bbbbbbbbbbbb"></script>\n<p>hi there</p>\n<footer>f</footer>\n',
  });
  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 내빌드, 공개폴더: 'world', 항목: ['.'], 기준폴더: 기준빌드, 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  assert.deepEqual(종류들(r), { 'world/a.js': '바꿈', 'world/index.html': '바꿈', 'world/old.js': '지움' });
  assert.match(r.건너뜀.find((x) => x.경로 === 'world/b.js').이유, /기준과 같다/);
  assert.equal(후보읽기(후보, 'world/index.html').toString('utf8'),
    `<script src="a.js?v=${sha12(글('A2\n'))}"></script>\n<p>hi there</p>\n<footer>f</footer>\n<!-- 공개본에만 -->\n`,
    '빌드 토큰은 공개본 값으로 맞춘 뒤 합치고, 바뀐 a.js 토큰만 새 값');
  assert.ok(!r.항목.some((x) => x.경로 === 'world/live-only.txt'), '공개본에만 있는 남의 파일은 지우지 않는다');
});

test('3방향 지움: 지우려는 파일을 기준 뒤 남이 고쳤으면 멈추고, 그대로면 지운다', async (t) => {
  const 공 = 새공개본(t, { 'site/old.txt': 'v1\n', 'site/keep.txt': 'k\n', 'site/gone.txt': 'g\n' });
  const 기준 = 공.바탕;
  공.올림({ 'site/old.txt': 'v2 — 남이 공개본에서 고침\n' });
  const 직접 = await 도구.올리기(공.옵션({ 지움: ['site/old.txt', 'site/gone.txt'], 기준 }));
  assert.equal(직접.결과, '걸림');
  assert.deepEqual(직접.걸림.map((x) => `${x.경로}:${x.검사}`), ['site/old.txt:3방향']);
  assert.match(직접.걸림[0].이유, /남이 바꿨다/);
  // 기준폴더: 기준 빌드에만 있는 파일(원고에서 지운 파일)도 같은 규칙
  const 기준빌드 = 공.로컬('기준빌드', { 'old.txt': 'v1\n', 'keep.txt': 'k\n', 'gone.txt': 'g\n' });
  const 내빌드 = 공.로컬('내빌드', { 'keep.txt': 'k\n' });
  const 폴더 = await 도구.올리기(공.옵션({ 원본: 내빌드, 공개폴더: 'site', 항목: ['.'], 기준폴더: 기준빌드 }));
  assert.equal(폴더.결과, '걸림');
  assert.deepEqual(폴더.걸림.map((x) => x.경로), ['site/old.txt']);
  assert.deepEqual(종류들(폴더), { 'site/gone.txt': '지움' }, '남이 안 고친 파일은 지운다');
  assert.equal(공.있나('site/old.txt'), true);
});

test('기준 없이 폴더를 주면 목록만 보이고 멈춘다(--전부면 미리 보기)', async (t) => {
  const 공 = 새공개본(t, { 'site/a.css': 'a{}\n', 'site/b.css': 'b{}\n', 'site/live.css': 'live{}\n' });
  const 빌드 = 공.로컬('빌드', { 'a.css': 'a{color:red}\n', 'b.css': 'b{}\n' });
  const r = await 도구.올리기(공.옵션({ 원본: 빌드, 공개폴더: 'site', 항목: ['.'] }));
  assert.equal(r.결과, '멈춤');
  assert.match(r.이유, /목록만/);
  assert.deepEqual(종류들(r), { 'site/a.css': '바꿈' });
  assert.ok(r.알림.some((x) => /공개본에만 있는 파일 1개/.test(x.이유)));
  const 전부 = await 도구.올리기(공.옵션({ 원본: 빌드, 공개폴더: 'site', 항목: ['.'], 전부: true }));
  assert.equal(전부.결과, '미리 보기');
});

// ── ?v= ────────────────────────────────────────────────────────────────────

test('?v= 갱신: 바뀐 파일을 부르는 토큰만, 사슬 끝까지 · 다른 사이트·.github·안 바뀐 파일·64자·이름 토큰·꼬리 맞춤', async (t) => {
  const K1 = '{"q":1}\n', L1 = 'export const x = 1;\n', S = 'body{}\n', CS1 = '.care{}\n', W1 = Buffer.from([7, 7, 7]);
  const app1 = `import { x } from './lib.js?v=${sha12(글(L1))}';\nfetch('/knowledge.json?v=${sha12(글(K1))}');\n`;
  const 공개 = {
    'knowledge.json': K1, 'lib.js': L1, 'style.css': S, 'app.js': app1,
    'index.html': `<script type="module" src="./app.js?v=${sha12(글(app1))}"></script>\n<a href="https://www.youtube.com/watch?v=abcdefabcdef">영상</a>\n<link rel="stylesheet" href="/style.css?v=feedfacecafe">\n`,
    'world/index.html': '<script src="../app.js?v=atlas-20261017"></script>\n',
    'care/style.css': CS1,
    'care/index.html': `<link rel="stylesheet" href="./style.css?v=${sha(글(CS1))}">\n`,
    'world/assets/tutor-photos/onb/mongle-기본.webp': W1,
    'world/data/photos.mjs': `export default {"onb":{"기본":"onb/mongle-기본.webp?v=${sha12(W1)}"}};\n`,
    'world/data/app.mjs': "import 사진 from './photos.mjs';\n",
    '.github/desktop-preview/index.html': `<script src="/app.js?v=${sha12(글(app1))}"></script>\n`,
    // 어느 파일도 부르지 않는 옛 파일(루트 app.js 꼴) — 토큰을 고치지 않고 알린다. 주석 속 이름은 부르는 것이 아니다(site-bar.js 꼴).
    'legacy.js': "fetch('/knowledge.json?v=dec311b1711a');\n",
    'note.js': '// On the old page legacy.js and app.js did this.\nexport const 쉼 = 1;\n',
    // 쓰는 파일인데 토큰이 CRLF 작업본으로 계산됐거나(en/sites.js 꼴) 옛 판의 해시다 — 그래도 따라 바꾼다
    'en/sites.js': `fetch('/knowledge.json?v=${sha12(Buffer.from(K1.replace(/\n/g, '\r\n')))}');\n`,
    'en/index.html': '<script type="module" src="./sites.js"></script>\n',
  };
  const 공 = 새공개본(t, 공개);
  const K2 = '{"q":2}\n', CS2 = '.care{color:red}\n', W2 = Buffer.from([8, 8, 8, 8]);
  const 로컬 = 공.로컬('빌드', { 'knowledge.json': K2, 'care/style.css': CS2, 'world/assets/tutor-photos/onb/mongle-기본.webp': W2 });
  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['knowledge.json', 'care/style.css', 'world/assets/tutor-photos/onb/mongle-기본.webp'], 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  assert.deepEqual(종류들(r), {
    'app.js': '토큰', 'care/index.html': '토큰', 'care/style.css': '바꿈', 'en/sites.js': '토큰', 'index.html': '토큰', 'knowledge.json': '바꿈',
    'world/assets/tutor-photos/onb/mongle-기본.webp': '바꿈', 'world/data/photos.mjs': '토큰', 'world/index.html': '토큰',
  });
  const app2 = 후보읽기(후보, 'app.js').toString('utf8');
  assert.equal(app2, `import { x } from './lib.js?v=${sha12(글(L1))}';\nfetch('/knowledge.json?v=${sha12(글(K2))}');\n`);
  const index = 후보읽기(후보, 'index.html').toString('utf8');
  assert.match(index, new RegExp(`\\./app\\.js\\?v=${sha12(글(app2))}"`), '사슬: knowledge.json → app.js → index.html');
  assert.match(index, /watch\?v=abcdefabcdef/, '다른 사이트 주소는 그대로');
  assert.match(index, /style\.css\?v=feedfacecafe/, '안 바뀐 파일의 토큰은 공개본 값 그대로');
  assert.equal(후보읽기(후보, 'world/index.html').toString('utf8'), `<script src="../app.js?v=${sha12(글(app2))}"></script>\n`, '이름 토큰은 sha256 12자로');
  assert.equal(후보읽기(후보, 'care/index.html').toString('utf8'), `<link rel="stylesheet" href="./style.css?v=${sha(글(CS2))}">\n`, '64자 토큰은 64자로');
  assert.match(후보읽기(후보, 'world/data/photos.mjs').toString('utf8'), new RegExp(`mongle-기본\\.webp\\?v=${sha12(W2)}`), '기준 폴더가 다른 데이터 모듈은 꼬리 맞춤');
  assert.ok(!r.항목.some((x) => x.경로.startsWith('.github/')), '.github 아래는 고치지 않는다');
  assert.ok(!r.항목.some((x) => x.경로 === 'legacy.js'), '어느 파일도 부르지 않는 옛 파일은 고치지 않는다');
  assert.ok(r.알림.some((x) => x.경로 === 'legacy.js' && /어느 파일도 부르지 않는/.test(x.이유)));
  assert.match(후보읽기(후보, 'en/sites.js').toString('utf8'), new RegExp(`knowledge\\.json\\?v=${sha12(글(K2)).slice(0, 12)}`),
    '쓰는 파일의 토큰은 공개본 값이 옛 내용 해시와 달라도(CRLF·옛 판) 따라 바꾼다');

  const 정한 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['knowledge.json'], 토큰: 'rel-20261019', 후보폴더: 공.후보폴더() }));
  const 앱 = 정한.항목.find((x) => x.경로 === 'app.js');
  assert.deepEqual(앱.토큰.map((x) => x.후), ['rel-20261019']);
  const 끔 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['knowledge.json'], 토큰안함: true }));
  assert.deepEqual(종류들(끔), { 'knowledge.json': '바꿈' });
});

test('?v= 토큰 맞춤: 빌드 HTML의 토큰은 공개본 값으로 되돌리고 바뀐 파일만 새 값 · 지우는 파일을 부르면 알린다', async (t) => {
  const 공 = 새공개본(t, {
    'page.html': `<link href="a.css?v=${sha12(글('a{}\n'))}"><link href="b.css?v=222222222222">\n<p>x</p>\n`,
    'a.css': 'a{}\n', 'b.css': 'b{}\n', 'gone.js': '1\n', 'uses-gone.html': '<script src="gone.js?v=333333333333"></script>\n',
  });
  const 빌드 = 공.로컬('빌드', {
    'page.html': '<link href="a.css?v=aaaaaaaaaaaa"><link href="b.css?v=bbbbbbbbbbbb">\n<p>y</p>\n',
    'a.css': 'a{color:red}\n',
  });
  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 빌드, 항목: ['page.html', 'a.css'], 지움: ['gone.js'], 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  assert.equal(후보읽기(후보, 'page.html').toString('utf8'), `<link href="a.css?v=${sha12(글('a{color:red}\n'))}"><link href="b.css?v=222222222222">\n<p>y</p>\n`);
  assert.match(r.항목.find((x) => x.경로 === 'page.html').방법, /공개본 값으로/);
  assert.ok(r.알림.some((x) => x.경로 === 'uses-gone.html' && /지우는 파일/.test(x.이유)));
  assert.equal(r.항목.find((x) => x.경로 === 'gone.js').종류, '지움');

  // 토큰만 다른 빌드 HTML은 공개본 그대로
  const 공2 = 새공개본(t, { 'page.html': '<link href="a.css?v=111111111111">\n<p>x</p>\n', 'a.css': 'a{}\n' });
  const 빌드2 = 공2.로컬('빌드', { 'page.html': '<link href="a.css?v=aaaaaaaaaaaa">\n<p>x</p>\n' });
  const 같음 = await 도구.올리기(공2.옵션({ 원본: 빌드2, 항목: ['page.html'] }));
  assert.equal(같음.결과, '올릴 것 없음');
  assert.match(같음.건너뜀[0].이유, /토큰만/);
  const 그대로 = await 도구.올리기(공2.옵션({ 원본: 빌드2, 항목: ['page.html'], 토큰안함: true }));
  assert.deepEqual(종류들(그대로), { 'page.html': '바꿈' });
});

test('?v= 토큰 맞춤: 다른 사이트 주소(유튜브 watch?v=)는 그대로 두고 이 사이트 자산 ?v=만 공개본 값으로(10-30 prompts)', async (t) => {
  // 10-30 공개본 꼴: 앞 공개에서 두 영상이 이미 같은 id로 틀려 있었다 — 참조 글이 모두 https://www.youtube.com/watch 하나라 맞춤이 새 id를 그 값으로 되돌렸다
  const 영상 = (id, 앞 = 'https:') => `<a href="${앞}//www.youtube.com/watch?v=${id}">영상</a>`;
  const 공 = 새공개본(t, {
    'prompts/index.html': '<link href="style.css?v=111111111111"><script src="https://synk.im/prompts/app.js?v=222222222222"></script>\n'
      + `${영상('5xb_pMP0QRo')}${영상('5xb_pMP0QRo')}\n<p>x</p>\n`,
    'prompts/style.css': 'p{}\n', 'prompts/app.js': '1\n',
  });
  const 빌드 = 공.로컬('빌드', {
    'prompts/index.html': '<link href="style.css?v=aaaaaaaaaaaa"><script src="https://synk.im/prompts/app.js?v=bbbbbbbbbbbb"></script>\n'
      + `${영상('5xb_pMP0QRo')}${영상('Ab-cd_EF012')}${영상('Zz9_yy8-XX7', '')}\n<p>y</p>\n`,
  });
  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 빌드, 항목: ['prompts/index.html'], 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  assert.equal(후보읽기(후보, 'prompts/index.html').toString('utf8'),
    '<link href="style.css?v=111111111111"><script src="https://synk.im/prompts/app.js?v=222222222222"></script>\n'
      + `${영상('5xb_pMP0QRo')}${영상('Ab-cd_EF012')}${영상('Zz9_yy8-XX7', '')}\n<p>y</p>\n`,
    '상대 경로·synk.im 주소 토큰은 공개본 값, 영상 id는 빌드 그대로');
  assert.match(r.항목.find((x) => x.경로 === 'prompts/index.html').방법, /\?v= 2개 공개본 값으로/);

  // 영상 id만 바뀐 빌드는 토큰만 다른 것이 아니다 — 고친 링크를 올린다
  const 빌드2 = 공.로컬('빌드2', {
    'prompts/index.html': '<link href="style.css?v=111111111111"><script src="https://synk.im/prompts/app.js?v=222222222222"></script>\n'
      + `${영상('5xb_pMP0QRo')}${영상('Ab-cd_EF012')}\n<p>x</p>\n`,
  });
  const 후보2 = 공.후보폴더();
  const r2 = await 도구.올리기(공.옵션({ 원본: 빌드2, 항목: ['prompts/index.html'], 후보폴더: 후보2 }));
  assert.deepEqual(종류들(r2), { 'prompts/index.html': '바꿈' });
  assert.match(후보읽기(후보2, 'prompts/index.html').toString('utf8'), /watch\?v=Ab-cd_EF012/);
});

// ── 검사 ────────────────────────────────────────────────────────────────────

test('도구 이름: 후보의 check.mjs 규칙·MP3 태그·그림 제작 표시·더한 줄의 AI 이름을 막는다(--허용은 AI 이름만)', async (t) => {
  const 공 = 새공개본(t, { 'app.js': '// 기존 주석: gemini 이야기\nconst a = 1;\n', 'pulse/index.html': '<p>모델</p>\n' });
  const 로컬 = 공.로컬('빌드', {
    'lab/index.html': '<p>금지낱말로 만든 노래</p>\n',
    'privacy/index.html': '<p>처리 위탁: 금지낱말 주식회사</p>\n',
    'song.mp3': Buffer.concat([Buffer.from('ID3\u0003\u0000'), Buffer.from('TSSE Made with Suno', 'latin1'), Buffer.alloc(64)]),
    'pic.png': Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0]), Buffer.from('caBX c2pa.manifest', 'latin1')]),
    'app.js': '// 기존 주석: gemini 이야기\nconst a = 1;\n// see https://claude.ai/x\n',
    'pulse/index.html': '<p>모델</p>\n<p>AI로 만든 모델입니다</p>\n',
    'lab2/index.html': '<p>AI로 만든 그림</p>\n',
    'builds/manual/view.js': 'const 안내 = "계속 쓸 때는 ChatGPT와 Claude는 프로젝트의 지침, Gemini는 스킬";\n',
  });
  const 항목 = ['lab/index.html', 'privacy/index.html', 'song.mp3', 'pic.png', 'app.js', 'pulse/index.html', 'lab2/index.html', 'builds/manual/view.js'];
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목 }));
  assert.equal(r.결과, '걸림');
  assert.equal(r.규칙출처, '.github/site-check/check.mjs', '배포 점검 규칙을 후보의 check.mjs에서 읽는다');
  assert.ok(r.알림.some((x) => x.검사 === '도구 이름' && /사본과 다르다/.test(x.이유)), 'check.mjs 목록이 도구 사본과 다르면 알린다');
  const 걸린 = (p) => r.걸림.filter((x) => x.경로 === p).map((x) => x.검사);
  assert.deepEqual(걸린('lab/index.html'), ['도구 이름'], '도구에 든 사본 목록에 없는 낱말도 check.mjs 목록으로 잡는다');
  assert.deepEqual(걸린('privacy/index.html'), [], '처리 위탁 업체를 적는 페이지는 점검처럼 뺀다');
  assert.deepEqual(걸린('song.mp3'), ['도구 이름']);
  assert.deepEqual(걸린('pic.png'), ['제작 표시']);
  assert.deepEqual(걸린('app.js'), ['AI 이름'], '더한 줄만 본다(이미 있던 줄의 이름은 다른 검사 몫)');
  assert.deepEqual(걸린('pulse/index.html'), [], 'PULSE 가상 모델 고지는 남긴다');
  assert.deepEqual(걸린('lab2/index.html'), ['AI 이름']);
  assert.deepEqual(걸린('builds/manual/view.js'), [], 'AI 도구 사용법이 내용인 맞춤 도구 페이지는 AI 이름 검사에서 뺀다');
  assert.equal(공.머리(), 공.바탕);

  const 허용 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['app.js', 'song.mp3'], 허용: ['app.js', 'song.mp3'] }));
  assert.deepEqual(허용.걸림.map((x) => `${x.경로}:${x.검사}`), ['song.mp3:도구 이름'], '배포 점검 규칙은 --허용으로 넘기지 않는다');
  assert.ok(허용.알림.some((x) => x.경로 === 'app.js' && /--허용으로 넘김/.test(x.이유)));
});

test('도구 이름 — AI 매뉴얼 웹북 ai/manual/(12-01): 도구 이름 · AI 이름만 빼고 제작 표시 · 이 PC 경로 · 거둔 말은 본다', () => {
  const 새규칙 = 속.점검규칙읽기(점검원문('codex|\\.tmp/'));
  const 옛규칙 = 속.점검규칙읽기(점검원문('codex|\\.tmp/', undefined, 'privacy|terms|data-deletion|brief'));
  const 사본 = 속.점검규칙읽기('');
  assert.equal(새규칙.출처, '.github/site-check/check.mjs');
  assert.equal(사본.skipPage.source, 새규칙.skipPage.source, '도구 사본의 skipPage는 공개 check.mjs와 같은 판이다');
  const 그림 = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0]), Buffer.from('caBX c2pa.manifest', 'latin1')]);
  const 거둔 = JSON.parse(fs.readFileSync(path.join(REPO, 'tools', 'lib', '거둔말.json'), 'utf8')).말[0].꼴.split('|')[0];
  const 항목들 = [
    { 경로: 'ai/manual/copy.js', 버퍼: 글('const 스위치 = "codex로 짜고 Claude로 검토";\n') },
    { 경로: 'en/ai/manual/index.html', 버퍼: 글('<p>Gemini · codex</p>\n') },
    { 경로: 'ai/manual/assets/cover.png', 버퍼: 그림 },
    { 경로: 'ai/manual/manual.js', 버퍼: 글('// see C:/Users/q1212/Documents/x\n') },
    { 경로: 'ai/manual/data/book.json', 버퍼: 글(`{"t":"${거둔}"}\n`) },
    { 경로: 'ai/index.html', 버퍼: 글('<p>codex</p>\n') },
    // 책 판매 쪽은 한국어 index.html 한 파일만 뺀다(12-20)
    { 경로: 'ai/book/index.html', 버퍼: 글('<p>codex와 Claude를 쓰는 책</p>\n') },
    { 경로: 'ai/book/en/index.html', 버퍼: 글('<p>codex</p>\n') },
    { 경로: 'ai/book/book-ko.mjs', 버퍼: 글('// codex\n') },
    { 경로: 'en/ai/book/index.html', 버퍼: 글('<p>codex</p>\n') },
    { 경로: 'ai/manualx/index.html', 버퍼: 글('<p>codex</p>\n') },
    { 경로: 'ai/guide/index.html', 버퍼: 글('<p>Claude로 정리</p>\n') },
    // 도구안내 쪽 안의 vendor/ · knowledge-engine.js는 전처럼 모두 뺀다(카본 A1)
    { 경로: 'builds/app/vendor/pic.png', 버퍼: 그림 },
    { 경로: 'ai/manual/vendor/pic.png', 버퍼: 그림 },
    { 경로: 'builds/app/knowledge-engine.js', 버퍼: 글(`const t = "${거둔}";\n`) },
  ];
  const 걸린 = (r) => Object.fromEntries(항목들.map((x) => [x.경로, r.걸림.filter((y) => y.경로 === x.경로).map((y) => y.검사)]));
  for (const [이름, 규칙] of [['새 check.mjs', 새규칙], ['도구 사본', 사본]]) {
    assert.deepEqual(걸린(속.검사하기(항목들, 규칙)), {
      'ai/manual/copy.js': [], 'en/ai/manual/index.html': [],
      'ai/manual/assets/cover.png': ['제작 표시'], 'ai/manual/manual.js': ['내부 경로'], 'ai/manual/data/book.json': ['거둔 말'],
      'ai/book/index.html': [], 'ai/book/en/index.html': ['도구 이름', 'AI 이름'], 'ai/book/book-ko.mjs': ['도구 이름', 'AI 이름'], 'en/ai/book/index.html': ['도구 이름', 'AI 이름'],
      'ai/index.html': ['도구 이름', 'AI 이름'], 'ai/manualx/index.html': ['도구 이름', 'AI 이름'], 'ai/guide/index.html': ['AI 이름'],
      'builds/app/vendor/pic.png': [], 'ai/manual/vendor/pic.png': [], 'builds/app/knowledge-engine.js': [],
    },`${이름}: 웹북 폴더만 도구 이름을 빼고, 이웃 쪽과 다른 검사는 그대로다`);
  }
  // 빼 준 판매 쪽에서도 이 PC 경로와 거둔 말은 본다
  const 판매 = 속.검사하기([{ 경로: 'ai/book/index.html', 버퍼: 글(`<p>C:/Users/q1212/Documents/x</p>\n<p>${거둔}</p>\n`) }], 새규칙);
  assert.deepEqual(판매.걸림.map((x) => x.검사).sort(), ['거둔 말', '내부 경로']);
  // 공개 check.mjs가 아직 ai/manual을 빼지 않으면 배포 점검이 실패하므로 도구도 막는다(--허용으로도 넘기지 않는다)
  const 옛 = 속.검사하기(항목들.slice(0, 1), 옛규칙, { 허용: ['ai/manual/copy.js'] });
  assert.deepEqual(옛.걸림.map((x) => x.검사), ['도구 이름']);
});

test('업무 백업 피드의 판(11-23 게시 도구 설계 검토): 공개된 판보다 높을 때만 덮고, 지우거나 낮추면 --허용이 있어도 막는다', () => {
  const 규칙 = 속.점검규칙읽기(점검원문('suno'));
  const F = 'desktop/releases/workbackup.json';
  const 피드 = (version) => JSON.stringify({ version, notes: '', platforms: {} }, null, 2);
  const 검사 = (새, 옛, 옵션) => 속.검사하기([{ 경로: F, 버퍼: 새 === null ? null : 글(새), 공개있음: 옛 !== undefined, 공개버퍼: 옛 === undefined || 새 === null ? null : 글(옛) }], 규칙, 옵션);
  const 걸린 = (r) => r.걸림.filter((x) => x.검사 === '피드 판').map((x) => x.이유);
  assert.deepEqual(걸린(검사(피드('0.7.1'), 피드('0.7.0'))), [], '높은 판');
  assert.deepEqual(걸린(검사(피드('0.10.0'), 피드('0.9.9'))), [], '자리마다 숫자로 견준다');
  assert.deepEqual(걸린(검사(피드('0.7.0'))), [], '공개본이 없으면 첫 판');
  assert.deepEqual(걸린(검사(피드('0.7.0'), 피드('0.7.0'))), [], '바이트가 같으면 올릴 것이 없다');
  assert.match(걸린(검사(피드('0.7.0').replace('""', '"다시"'), 피드('0.7.0')))[0], /0\.7\.0이 공개된 판 0\.7\.0보다 높지 않다/, '같은 판의 다른 내용');
  assert.match(걸린(검사(피드('0.6.9'), 피드('0.7.0'), { 허용: [F] }))[0], /높지 않다/, '낮은 판은 --허용으로도 넘기지 않는다');
  assert.match(걸린(검사(null, 피드('0.7.0')))[0], /지우지 않는다/);
  assert.match(걸린(검사('{', 피드('0.7.0')))[0], /올릴 피드의 판/);
  assert.match(걸린(검사(피드('0.7.01'), 피드('0.7.0')))[0], /올릴 피드의 판/, '앞자리 0은 판으로 읽지 않는다');
  assert.deepEqual(걸린(검사(피드('999999.999999.999999'), 피드('0.7.0'))), [], '솔리오가 읽는 가장 큰 판');
  assert.match(걸린(검사(피드('1000000.0.0'), 피드('0.7.0')))[0], /올릴 피드의 판/, '솔리오가 거절하는 일곱 자리');
  // 솔리오가 피드의 판을 읽는 꼴과 글자 그대로 같다
  const 꼴 = (파일, 이름) => fs.readFileSync(path.join(REPO, ...파일), 'utf8').match(new RegExp(`const ${이름} = (/\\^[^\\n]*\\$/);`))?.[1];
  assert.ok(꼴(['desktop', 'src', 'solio-backup.cjs'], 'VERSION'));
  assert.equal(꼴(['tools', '공개.js'], '피드판꼴'), 꼴(['desktop', 'src', 'solio-backup.cjs'], 'VERSION'));
  assert.match(걸린(검사(피드('0.7.1'), '{'))[0], /공개된 피드의 판/);
  assert.match(걸린(속.검사하기([{ 경로: F, 버퍼: 글(피드('0.7.1')), 공개있음: true, 공개버퍼: null }], 규칙))[0], /공개된 피드를 읽지 못해/);
  assert.deepEqual(걸린(속.검사하기([{ 경로: 'desktop/releases/preview.json', 버퍼: 글(피드('0.1.0')), 공개있음: true, 공개버퍼: 글(피드('0.2.0')) }], 규칙)), [], 'PC 앱 피드는 이 검사 밖');
});

test('업무 백업 피드의 판 — 실제 후보: 공개본보다 낮은 판 · 지움은 걸리고 높은 판은 실제로 올라간다', async (t) => {
  const F = 'desktop/releases/workbackup.json';
  const 피드 = (version) => JSON.stringify({ version, notes: '', platforms: {} }, null, 2) + '\n';
  const 공 = 새공개본(t, { [F]: 피드('0.7.2') });
  const 낮은 = await 도구.올리기(공.옵션({ 원본: 공.로컬('낮은', { 'workbackup.json': 피드('0.7.1') }), 공개폴더: 'desktop/releases', 항목: ['workbackup.json'], 허용: [F] }));
  assert.equal(낮은.결과, '걸림');
  assert.deepEqual(낮은.걸림.map((x) => `${x.경로}:${x.검사}`), [`${F}:피드 판`]);
  const 지움 = await 도구.올리기(공.옵션({ 지움: [F] }));
  assert.deepEqual(지움.걸림.map((x) => `${x.경로}:${x.검사}`), [`${F}:피드 판`]);
  assert.equal(공.머리(), 공.바탕, '걸리면 아무것도 올리지 않는다');
  const 높은원본 = 공.로컬('높은', { 'workbackup.json': 피드('0.7.3') });
  const 높은 = await 도구.올리기(공.옵션({ 원본: 높은원본, 공개폴더: 'desktop/releases', 항목: ['workbackup.json'] }));
  assert.deepEqual(높은.걸림, []);
  // 실제로 올린다(GPT publish-feed GA5)
  const 올림 = await 도구.올리기(공.옵션({ 원본: 높은원본, 공개폴더: 'desktop/releases', 항목: ['workbackup.json'], 실행: true, 계획: 높은.계획, 메시지: '피드 0.7.3', 기다림: 0.01, 간격: 0.1 }));
  assert.match(올림.결과, /^올림/);
  assert.equal(JSON.parse(공.파일(F).toString('utf8')).version, '0.7.3');
});

// ── PC 앱 판 번호 줄(2026-12-16) ─────────────────────────────────────────────
// PC 앱 공개는 판을 낼 때마다 라이브의 홈 · 내려받기 쪽 · llms.txt의 판 번호 줄을 고친다. 원고(experiences/synk-home-v2/public)는 그대로라
// 원고로 쪽을 다시 올리면 판이 되돌아갔다. 공개.js가 올릴 쪽의 판 번호 줄만 후보 피드에 맞추는지, 실제 planSite로 낸 판 위에서 본다.
const PC공개 = require(path.join(REPO, 'desktop', 'tools', 'publish-platform-release.cjs'));
const PC시각 = { '0.5.97': '2026-12-16T03:00:00.000Z', '0.5.98': '2026-12-16T05:16:31.675Z', '0.5.99': '2026-12-17T01:00:00.000Z' };
const PC주소 = (v, 꼬리) => `https://github.com/unmet23-lab/synk-policy/releases/download/platform-preview-${v}/SYNK-Platform-Preview-${v}-Signal-${꼬리}`;
const PC태그 = (v) => `https://github.com/unmet23-lab/synk-policy/releases/tag/platform-preview-${v}`;
const PC피드 = (v) => `${JSON.stringify({
  schemaVersion: 1, product: 'platform', channel: 'preview', version: v, buildId: `20261216.${v.split('.')[2]}`, releaseId: `platform-preview-${v}`, publishedAt: PC시각[v],
  artifacts: [['win32', 'x64', 'win-x64.exe'], ['darwin', 'arm64', 'mac-arm64.dmg'], ['darwin', 'x64', 'mac-x64.dmg']]
    .map(([platform, arch, 꼬리]) => ({ platform, arch, url: PC주소(v, 꼬리), bytes: 1, sha256: '0'.repeat(64), asarSHA256: '0'.repeat(64) })),
}, null, 2)}\n`;
const PC클라 = 'window.synkPlatform = 1;\n';
const 점날 = (날) => 날.replace(/-/g, '.');
// 쪽 모양은 원고(synk-home-v2)와 같다: 홈 소식 한 줄, 내려받기 구역, 바닥 기준일, 내려받기 쪽 끝의 client.js. 내 고침과 판 번호 줄 사이에는 빈 줄 둘을 둔다(3방향이 붙은 줄로 겹치지 않게).
const PC홈 = ({ v, 날, 바닥, 제목 = 'SYNK' }) => ['<!doctype html>', '<html lang="ko">', '<head><title>SYNK</title></head>', '<body>', `<h1>${제목}</h1>`, '<p>회사 소개</p>',
  '<section class="band dk" id="news"><div class="now" id="now">',
  `<ol class="news"><li><a href="/shift/solio/#platform"><time datetime="${날}">${점날(날)}</time><span class="who">솔리오</span><b>PC 앱 Preview ${v}</b></a></li><li><a href="/ai/"><time datetime="2026-12-15">2026.12.15</time><b>강의 안내</b></a></li></ol>`,
  '</div></section>', '<p>바닥 앞</p>',
  `<footer class="foot"><div class="foot-bottom"><span>회사 및 사업 안내 기준일 <time class="mono" datetime="${바닥}">${점날(바닥)}</time></span></div></footer>`,
  '</body>', '</html>', ''].join('\n');
const PC솔리오 = ({ v, 바닥, 소개 = '솔리오 소개' }) => ['<!doctype html>', '<html lang="ko">', '<head><title>솔리오</title></head>', '<body>', `<p>${소개}</p>`, '<p>설치 안내</p>', '<h2 id="pf-t">PC 앱</h2>',
  `<section class="get dk" id="platform" data-platform-version="${v}" aria-labelledby="pf-t">`, '<span id="platform-get" class="anchor" aria-hidden="true"></span>',
  `<a href="${PC주소(v, 'win-x64.exe')}">Windows</a> <a href="${PC주소(v, 'mac-arm64.dmg')}">Mac Apple</a> <a href="${PC주소(v, 'mac-x64.dmg')}">Mac Intel</a>`,
  `<a href="${PC태그(v)}">SHA-256</a>`, '</section>', '<p>도움말</p>', '<p>바닥 앞</p>',
  `<footer class="foot"><div class="foot-bottom"><span>회사 및 사업 안내 기준일 <time class="mono" datetime="${바닥}">${점날(바닥)}</time></span></div></footer>`,
  `<script defer src="/desktop/releases/client.js?v=${sha12(글(PC클라))}"></script>`, '</body>', '</html>', ''].join('\n');
const PCllms = ({ v, 덧 = '' }) => ['# SYNK', '', '- 회사: SYNK', `- PRODUCTS: SYNK Platform Preview ${v}`, `- Windows: ${PC주소(v, 'win-x64.exe')}`, `- Mac Apple: ${PC주소(v, 'mac-arm64.dmg')}`,
  `- Mac Intel: ${PC주소(v, 'mac-x64.dmg')}`, `- 판 안내: ${PC태그(v)}`, '- 문의: synk.im', '- 개인정보: synk.im/privacy', ''].join('\n') + 덧;
const PC쪽들 = (v, 날, 바닥) => ({ 'index.html': PC홈({ v, 날, 바닥 }), 'shift/solio/index.html': PC솔리오({ v, 바닥 }), 'llms.txt': PCllms({ v }), [PC공개.FEED]: PC피드(v), 'desktop/releases/client.js': PC클라 });
/** PC 앱 공개 흉내: 지금 공개본 파일을 임시 폴더에 꺼내 실제 planSite로 고친 파일을 남의 공개(피드 + 쪽)로 올린다 */
function PC판내기(공, v) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-pc-site-'));
  try {
    for (const p of ['index.html', 'shift/solio/index.html', 'llms.txt', PC공개.FEED, 'desktop/releases/client.js']) if (공.있나(p)) 쓰기(방, p, 공.파일(p));
    const 쓸것 = PC공개.planSite({ publicDir: 방, manifest: JSON.parse(PC피드(v)), clientFile: path.join(방, 'desktop', 'releases', 'client.js') });
    return 공.올림(Object.fromEntries(쓸것.map((w) => [w.relative, w.value])), [], `Publish unified Platform ${v} downloads and update feed`);
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
}
const PC항목 = ['index.html', 'shift/solio/index.html', 'llms.txt'];

test('PC 앱 판 번호 줄: 옛 판 원고를 다시 올려도 판 번호 줄만 라이브 피드로 맞추고 나머지는 원고대로 — 올린 뒤에도 판이 되돌아가지 않는다', async (t) => {
  const 공 = 새공개본(t, PC쪽들('0.5.97', '2026-12-16', '2026-12-16'));
  // 원고: 0.5.97 때 지은 쪽에 홈 제목 · 솔리오 소개 · llms 한 줄을 고쳤다
  const 원고 = 공.로컬('원고', { 'index.html': PC홈({ v: '0.5.97', 날: '2026-12-16', 바닥: '2026-12-16', 제목: '새 제목' }),
    'shift/solio/index.html': PC솔리오({ v: '0.5.97', 바닥: '2026-12-16', 소개: '새 소개' }), 'llms.txt': PCllms({ v: '0.5.97', 덧: '- 새 줄\n' }) });
  // 그사이 PC 앱 공개가 이튿날 0.5.99를 냈다 — planSite가 판 번호 줄, 홈 소식 날짜, 바닥 기준일을 고친다(본 쪽 모양이 planSite의 결과와 같은지도 함께 본다)
  PC판내기(공, '0.5.99');
  assert.equal(공.파일('index.html').toString('utf8'), PC홈({ v: '0.5.99', 날: '2026-12-17', 바닥: '2026-12-17' }));
  assert.equal(공.파일('shift/solio/index.html').toString('utf8'), PC솔리오({ v: '0.5.99', 바닥: '2026-12-17' }));
  assert.equal(공.파일('llms.txt').toString('utf8'), PCllms({ v: '0.5.99' }));

  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 원고, 항목: PC항목, 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  // 판 번호 줄(주소 · Preview 글 · data-platform-version · 홈 소식의 PC 앱 줄)은 0.5.99, 바닥 기준일과 내 고침은 원고 그대로
  assert.equal(후보읽기(후보, 'index.html').toString('utf8'), PC홈({ v: '0.5.99', 날: '2026-12-17', 바닥: '2026-12-16', 제목: '새 제목' }));
  assert.equal(후보읽기(후보, 'shift/solio/index.html').toString('utf8'), PC솔리오({ v: '0.5.99', 바닥: '2026-12-16', 소개: '새 소개' }));
  assert.equal(후보읽기(후보, 'llms.txt').toString('utf8'), PCllms({ v: '0.5.99', 덧: '- 새 줄\n' }));
  const 방법 = Object.fromEntries(r.항목.map((x) => [x.경로, x.방법]));
  assert.match(방법['index.html'], /PC 앱 판 번호 1줄을 공개본 피드\(0\.5\.99\)에 맞춤/);
  assert.match(방법['shift/solio/index.html'], /PC 앱 판 번호 3줄을/);
  assert.match(방법['llms.txt'], /PC 앱 판 번호 5줄을/);
  assert.ok(!r.알림.some((x) => x.검사 === 'PC 판 번호'), JSON.stringify(r.알림));
  const 덮음 = r.알림.find((x) => x.검사 === '덮어쓰기');
  assert.match(덮음.이유, /Publish unified Platform 0\.5\.99/);
  assert.match(덮음.이유, /PC 앱 판 번호 줄은 공개본 피드\(0\.5\.99\)에 맞춰 두었다/, '손으로 원고를 맞추러 가지 않게 알린다');

  // 실제로 올려도(검수 생략 운영과 같게) 라이브 판은 0.5.99 그대로, 내 고침은 실린다
  const 올림 = await 원도구.올리기(공.옵션({ 원본: 원고, 항목: PC항목, 실행: true, 계획: r.계획, 메시지: '홈 원고 다시 올림', 검수없이: '시험', 기다림: 0.01, 간격: 0.1 }));
  assert.match(올림.결과, /^올림/, 올림.이유);
  assert.equal(공.파일('shift/solio/index.html').toString('utf8'), PC솔리오({ v: '0.5.99', 바닥: '2026-12-16', 소개: '새 소개' }));
  assert.match(공.파일('index.html').toString('utf8'), /<b>PC 앱 Preview 0\.5\.99<\/b>/);
  assert.match(공.파일('llms.txt').toString('utf8'), /SYNK Platform Preview 0\.5\.99\n[\s\S]*- 새 줄\n$/);
  assert.equal(JSON.parse(공.파일(PC공개.FEED).toString('utf8')).version, '0.5.99', '피드는 건드리지 않는다');
});

test('PC 앱 판 번호 줄: 원고가 판 번호 줄만 옛 판이면(줄끝이 CRLF여도) 올릴 것이 없고, 같은 날 판은 planSite와 바이트까지 같다', async (t) => {
  const 공 = 새공개본(t, PC쪽들('0.5.97', '2026-12-16', '2026-12-16'));
  PC판내기(공, '0.5.98');
  const 옛 = PC쪽들('0.5.97', '2026-12-16', '2026-12-16');
  const 같은 = await 도구.올리기(공.옵션({ 원본: 공.로컬('원고', Object.fromEntries(PC항목.map((p) => [p, 옛[p]]))), 항목: PC항목 }));
  assert.equal(같은.결과, '올릴 것 없음', JSON.stringify(같은.항목));
  assert.deepEqual(같은.건너뜀.map((x) => x.이유), PC항목.map(() => 'PC 앱 판 번호 줄만 공개본과 달랐다(공개본 그대로)'), '맞춘 결과가 PC 앱 공개가 쓴 바이트와 같다');
  // Windows에서 git archive로 지은 원고(CRLF)도 판 번호 줄을 맞추면 줄끝만 다르다
  const crlf = await 도구.올리기(공.옵션({ 원본: 공.로컬('원고crlf', Object.fromEntries(PC항목.map((p) => [p, 옛[p].replace(/\n/g, '\r\n')]))), 항목: PC항목 }));
  assert.equal(crlf.결과, '올릴 것 없음');
  assert.ok(crlf.건너뜀.every((x) => /줄끝만 다르다/.test(x.이유)), JSON.stringify(crlf.건너뜀));
  // 판 번호 줄이 없는 쪽 · 목록 밖 쪽은 그대로 간다
  const 밖 = await 도구.올리기(공.옵션({ 원본: 공.로컬('밖', { 'about/index.html': '<p>PC 앱 Preview 0.5.97</p>\n' }), 항목: ['about/index.html'], 후보폴더: 공.후보폴더() }));
  assert.equal(밖.결과, '미리 보기');
  assert.equal(밖.항목[0].방법, '내 판');
});

test('PC 앱 판 번호 줄: 피드를 함께 올리면 그 피드로 맞추고(--만으로 피드를 빼면 공개본 피드), 3방향(--기준)은 판 번호 줄로 겹치지 않는다', async (t) => {
  const 공 = 새공개본(t, PC쪽들('0.5.97', '2026-12-16', '2026-12-16'));
  PC판내기(공, '0.5.98');
  // 교차 검수 GA1 · 카본 A2: 원고 쪽이 공개본(0.5.98)과 바이트까지 같아도 피드(0.5.99)와 함께 올리면 판 번호 줄만 맞춘 내 판이 된다(전에는 미리 보기가 죽었다)
  const 같은쪽 = 공.로컬('같은쪽', { 'llms.txt': 공.파일('llms.txt'), [PC공개.FEED]: PC피드('0.5.99') });
  const 같은 = await 도구.올리기(공.옵션({ 원본: 같은쪽, 항목: ['llms.txt', PC공개.FEED], 후보폴더: 공.후보폴더() }));
  assert.equal(같은.결과, '미리 보기', JSON.stringify(같은.걸림));
  assert.equal(같은.항목.find((x) => x.경로 === 'llms.txt').방법, '내 판 · PC 앱 판 번호 5줄을 올릴 피드(0.5.99)에 맞춤');
  // 교차 검수 GA2 · 카본 A1: 내 피드가 기준과 같아 후보에서 빠지면 공개본 피드로 맞춘다 — 기준(0.5.97) 때 피드와 새 en/llms.txt(이미 0.5.98)를 올린다
  const 기준피드 = 공.로컬('기준피드', { [PC공개.FEED]: PC피드('0.5.97'), 'en/llms.txt': PCllms({ v: '0.5.98' }) });
  const 빠짐후보 = 공.후보폴더();
  const 빠짐 = await 도구.올리기(공.옵션({ 원본: 기준피드, 항목: [PC공개.FEED, 'en/llms.txt'], 기준: 공.바탕, 후보폴더: 빠짐후보 }));
  assert.equal(빠짐.결과, '미리 보기', JSON.stringify(빠짐.걸림));
  assert.ok(빠짐.건너뜀.some((x) => x.경로 === PC공개.FEED && /기준과 같다/.test(x.이유)), JSON.stringify(빠짐.건너뜀));
  assert.deepEqual(빠짐.항목.map((x) => [x.경로, x.방법]), [['en/llms.txt', '내 판(기준 뒤 공개본 그대로)']], '후보에 남는 공개본 피드(0.5.98)와 이미 맞아 그대로 간다');
  assert.equal(후보읽기(빠짐후보, 'en/llms.txt').toString('utf8'), PCllms({ v: '0.5.98' }));
  // PC 앱 공개가 공개.js로 피드와 함께 옛 홈 원고를 올리면 홈은 올리는 피드(0.5.99)로 맞는다
  const 피드와 = 공.로컬('피드와', { 'index.html': PC홈({ v: '0.5.98', 날: '2026-12-16', 바닥: '2026-12-16', 제목: '새 제목' }), [PC공개.FEED]: PC피드('0.5.99') });
  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 피드와, 항목: ['index.html', PC공개.FEED], 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  assert.equal(후보읽기(후보, 'index.html').toString('utf8'), PC홈({ v: '0.5.99', 날: '2026-12-17', 바닥: '2026-12-16', 제목: '새 제목' }));
  assert.match(r.항목.find((x) => x.경로 === 'index.html').방법, /올릴 피드\(0\.5\.99\)에 맞춤/);
  const 올림 = await 원도구.올리기(공.옵션({ 원본: 피드와, 항목: ['index.html', PC공개.FEED], 실행: true, 계획: r.계획, 메시지: 'PC 0.5.99', 검수없이: '시험', 기다림: 0.01, 간격: 0.1 }));
  assert.match(올림.결과, /^올림/, 올림.이유);
  assert.match(공.파일('index.html').toString('utf8'), /<b>PC 앱 Preview 0\.5\.99<\/b>/);
  // --만으로 피드를 이번에 올리지 않으면 공개본 피드(이제 0.5.99)로 맞춘다
  const 만 = await 도구.올리기(공.옵션({ 원본: 공.로컬('만', { 'index.html': PC홈({ v: '0.5.97', 날: '2026-12-16', 바닥: '2026-12-16', 제목: '또 새 제목' }), [PC공개.FEED]: PC피드('0.5.98') }),
    항목: ['index.html', PC공개.FEED], 만: ['index.html'], 후보폴더: 공.후보폴더() }));
  assert.match(만.항목[0].방법, /공개본 피드\(0\.5\.99\)에 맞춤/);

  // 3방향: 기준(0.5.98) 뒤 공개본은 이튿날 0.5.99(바닥 기준일도 고침)로 갔고, 원고는 기준보다도 옛 0.5.97 + 내 고침이다.
  // 맞추지 않으면 판 번호 줄을 두 쪽이 다르게 고쳐 겹친다. 맞추면 두 쪽이 같게 고친 줄이라 겹치지 않는다.
  const 셋공 = 새공개본(t, PC쪽들('0.5.97', '2026-12-16', '2026-12-16'));
  const 기준 = PC판내기(셋공, '0.5.98');
  PC판내기(셋공, '0.5.99');
  const 원고 = 셋공.로컬('원고', { 'index.html': PC홈({ v: '0.5.97', 날: '2026-12-16', 바닥: '2026-12-16', 제목: '3방향 제목' }), 'shift/solio/index.html': PC솔리오({ v: '0.5.97', 바닥: '2026-12-16', 소개: '3방향 소개' }), 'llms.txt': PCllms({ v: '0.5.97', 덧: '- 3방향 줄\n' }) });
  const 셋후보 = 셋공.후보폴더();
  const 셋 = await 도구.올리기(셋공.옵션({ 원본: 원고, 항목: PC항목, 기준, 후보폴더: 셋후보 }));
  assert.equal(셋.결과, '미리 보기', JSON.stringify(셋.걸림));
  assert.ok(셋.항목.every((x) => /3방향/.test(x.방법)), JSON.stringify(셋.항목.map((x) => x.방법)));
  // 기준이 있으면 PC 앱 공개가 고친 바닥 기준일도 3방향으로 살아난다
  assert.equal(후보읽기(셋후보, 'index.html').toString('utf8'), PC홈({ v: '0.5.99', 날: '2026-12-17', 바닥: '2026-12-17', 제목: '3방향 제목' }));
  assert.equal(후보읽기(셋후보, 'shift/solio/index.html').toString('utf8'), PC솔리오({ v: '0.5.99', 바닥: '2026-12-17', 소개: '3방향 소개' }));
  assert.equal(후보읽기(셋후보, 'llms.txt').toString('utf8'), PCllms({ v: '0.5.99', 덧: '- 3방향 줄\n' }));

  // 기준 뒤 공개본이 판 번호 줄 바로 옆 줄을 고쳤고(피드만 0.5.98로 가고 쪽은 0.5.97로 남음) 원고가 그 공개본과 같으면,
  // 3방향은 붙은 줄을 겹침으로 잡는다(git merge-file 겹침 1곳) — 공개본 위에 판 번호 줄만 맞춘 내 판을 바로 쓴다
  const 넷공 = 새공개본(t, PC쪽들('0.5.97', '2026-12-16', '2026-12-16'));
  const 옆줄 = (v) => PCllms({ v }).replace('- 문의: synk.im', '- 문의: hello@synk.im');
  넷공.올림({ 'llms.txt': 옆줄('0.5.97'), [PC공개.FEED]: PC피드('0.5.98') });
  const 넷후보 = 넷공.후보폴더();
  const 넷 = await 도구.올리기(넷공.옵션({ 원본: 넷공.로컬('원고', { 'llms.txt': 넷공.파일('llms.txt') }), 항목: ['llms.txt'], 기준: 넷공.바탕, 후보폴더: 넷후보 }));
  assert.equal(넷.결과, '미리 보기', JSON.stringify(넷.걸림));
  assert.equal(넷.항목[0].방법, '내 판(공개본과 같은 판에 판 번호 줄만 맞춤) · PC 앱 판 번호 5줄을 공개본 피드(0.5.98)에 맞춤');
  assert.equal(후보읽기(넷후보, 'llms.txt').toString('utf8'), 옆줄('0.5.98'));

  // 교차 검수 r2 GA1: 기준의 쪽이 이미 새 판(0.5.99)이고 공개본 쪽은 옛 판(0.5.98)일 때 새 피드(0.5.99)와 함께 올리면
  // ① 판을 맞춘 내 판이 기준과 같아 「기준과 같다」로 빠지던 쪽은 공개본 위에 판 번호 줄만 맞추고
  // ② 내 판 번호 줄이 기준과 같아 3방향이 공개본의 옛 판 줄을 고르던 쪽은 합친 결과의 판 번호 줄도 맞춘다
  // 영어 쪽은 실제처럼 한국어 쪽과 바이트가 다르게 둔다(경로가 다른 같은 바이트는 3방향이 사본에 없는 blob을 읽는 다른 문제를 밟는다)
  const 영 = (v, 덧) => PCllms({ v, 덧 }).replace('# SYNK\n', '# SYNK (English)\n');
  const 다섯공 = 새공개본(t, { ...PC쪽들('0.5.98', '2026-12-16', '2026-12-16'), 'llms.txt': PCllms({ v: '0.5.99' }), 'en/llms.txt': 영('0.5.99') });
  다섯공.올림({ 'llms.txt': PCllms({ v: '0.5.98' }), 'en/llms.txt': 영('0.5.98') });
  const 다섯후보 = 다섯공.후보폴더();
  const 다섯원고 = 다섯공.로컬('원고', { 'llms.txt': PCllms({ v: '0.5.98' }), 'en/llms.txt': 영('0.5.99', '- 3방향 줄\n'), [PC공개.FEED]: PC피드('0.5.99') });
  const 다섯 = await 도구.올리기(다섯공.옵션({ 원본: 다섯원고, 항목: ['llms.txt', 'en/llms.txt', PC공개.FEED], 기준: 다섯공.바탕, 후보폴더: 다섯후보 }));
  assert.equal(다섯.결과, '미리 보기', JSON.stringify(다섯.걸림));
  const 다섯방법 = Object.fromEntries(다섯.항목.map((x) => [x.경로, x.방법]));
  assert.equal(다섯방법[PC공개.FEED], '내 판(기준 뒤 공개본 그대로)');
  assert.equal(다섯방법['llms.txt'], '기준과 같은 내 판 · 공개본의 PC 앱 판 번호 5줄만 올릴 피드(0.5.99)에 맞춤');
  assert.equal(다섯방법['en/llms.txt'], '3방향(기준 뒤 남의 변경 보존) · 합친 결과의 PC 앱 판 번호 5줄을 올릴 피드(0.5.99)에 맞춤');
  assert.equal(후보읽기(다섯후보, 'llms.txt').toString('utf8'), PCllms({ v: '0.5.99' }));
  assert.equal(후보읽기(다섯후보, 'en/llms.txt').toString('utf8'), 영('0.5.99', '- 3방향 줄\n'));
});

test('PC 앱 판 번호 줄: 피드를 못 읽거나 쪽 모양이 달라 못 맞추면 알리고 내 판 그대로 — 피드가 없는 공개본은 조용히 그대로', async (t) => {
  const 공 = 새공개본(t, { ...PC쪽들('0.5.97', '2026-12-16', '2026-12-16'), [PC공개.FEED]: '{' });
  const 원고 = 공.로컬('원고', { 'llms.txt': PCllms({ v: '0.5.96', 덧: '- 새 줄\n' }) });
  const 깨진 = await 도구.올리기(공.옵션({ 원본: 원고, 항목: ['llms.txt'] }));
  assert.equal(깨진.항목[0].방법, '내 판');
  assert.ok(깨진.알림.some((x) => x.검사 === 'PC 판 번호' && /공개본 피드를 쓸 수 없어\(JSON 객체가 아니다\)/.test(x.이유)), JSON.stringify(깨진.알림));
  const 없는 = 새공개본(t, { 'llms.txt': PCllms({ v: '0.5.97' }) });
  const 조용 = await 도구.올리기(없는.옵션({ 원본: 원고, 항목: ['llms.txt'] }));
  assert.equal(조용.항목[0].방법, '내 판');
  assert.ok(!조용.알림.some((x) => x.검사 === 'PC 판 번호'));

  // 피드 모양 · 쪽 모양 · 글자 바이트
  const 읽기 = (v) => 속.PC피드읽기(글(v));
  assert.equal(읽기('{').문제, 'JSON 객체가 아니다');
  assert.equal(읽기('[]').문제, 'JSON 객체가 아니다');
  const 피드 = JSON.parse(PC피드('0.5.99'));
  assert.equal(읽기(JSON.stringify({ ...피드, version: '0.5' })).문제, '판(version)이 x.y.z 꼴이 아니다');
  assert.equal(읽기(JSON.stringify({ ...피드, releaseId: 'a"b' })).문제, 'releaseId가 판과 맞지 않는다(기대: platform-preview-0.5.99)');
  assert.equal(읽기(JSON.stringify({ ...피드, releaseId: 'platform-preview-0.5.98' })).문제, 'releaseId가 판과 맞지 않는다(기대: platform-preview-0.5.99)');
  assert.equal(읽기(JSON.stringify({ ...피드, publishedAt: undefined })).문제, '낸 시각(publishedAt)이 없다');
  const 세OS = '세 OS(win32-x64 · darwin-arm64 · darwin-x64) 항목이 하나씩 있지 않다', 남주소 = '내려받기 주소가 이 판 릴리스의 파일이 아니다';
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: 피드.artifacts.slice(1) })).문제, 세OS);
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: [...피드.artifacts, null] })).문제, 세OS);
  // 교차 검수 r2 GA2: 글자가 아닌 OS 값(이어 붙이면 던지는 값)도 던지지 않고 문제로 알린다
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: [{ ...피드.artifacts[0], platform: { toString: null } }, ...피드.artifacts.slice(1)] })).문제, 세OS);
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: [{ ...피드.artifacts[0], arch: ['x64'] }, ...피드.artifacts.slice(1)] })).문제, 세OS);
  // 교차 검수 GA3: 같은 OS 항목이 겹치면 updateSiteText가 마지막 항목의 주소를 쓰므로 PC 앱 공개 도구(validateRelease)처럼 받지 않는다
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: [...피드.artifacts, { ...피드.artifacts[0], url: PC주소('0.5.99', 'missing.exe') }] })).문제, 세OS);
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: 피드.artifacts.map((a, i) => (i ? a : { ...a, url: 'https://x/"><b>' })) })).문제, 남주소, '주소가 쪽 모양을 깨면 쓰지 않는다');
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: 피드.artifacts.map((a, i) => (i ? a : { ...a, url: a.url.replace('-0.5.99-', '-0.5.98-') })) })).문제, 남주소, '파일 이름의 판이 다르다');
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: 피드.artifacts.map((a, i) => (i ? a : { ...a, url: PC주소('0.5.98', 'win-x64.exe') })) })).문제, 남주소, '다른 판 릴리스의 파일이다');
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: 피드.artifacts.map((a, i) => (i ? a : { ...a, url: a.url.replace('.exe', '.dmg') })) })).문제, 남주소, 'Windows 파일이 exe가 아니다');
  assert.equal(읽기(PC피드('0.5.99')).문제, undefined, 'PC 앱 공개가 내는 피드는 받는다');
  // 교차 검수 GA4: 마크다운 링크의 태그 주소는 판 부분만 바꾸고 닫는 괄호와 문장 끝 마침표는 그대로 둔다(같은 판이면 바이트도 그대로)
  const 문서 = (v) => `- [판 안내](${PC태그(v)}).\n- 내려받기: ${PC태그(v)}, 끝\n`;
  assert.equal(PC공개.alignVersionLines(문서('0.5.98'), 피드, 'docs/platform.md'), 문서('0.5.99'));
  assert.equal(PC공개.alignVersionLines(문서('0.5.99'), 피드, 'docs/platform.md'), 문서('0.5.99'));
  const 판피드 = { 피드, 출처: '공개본 피드', 파일들: PC공개.VERSION_FILES, 맞추기: PC공개.alignVersionLines };
  const 알림 = [];
  assert.equal(속.판번호맞춤('index.html', Buffer.from([0xff, 0x0a]), 판피드, 알림), null);
  assert.match(알림.pop().이유, /UTF-8로 읽을 수 없는/);
  const 띄운소식 = PC홈({ v: '0.5.97', 날: '2026-12-16', 바닥: '2026-12-16' }).replace('</li><li>', '</li> <li>');
  assert.equal(속.판번호맞춤('index.html', 글(띄운소식), 판피드, 알림), null);
  assert.match(알림.pop().이유, /판 번호 줄을 맞추지 못해\(Unexpected home news markup\)/);
  assert.equal(속.판번호맞춤('about/index.html', 글('Preview 0.5.97'), 판피드, 알림), null, '목록 밖 파일');
  assert.deepEqual(속.판번호맞춤('llms.txt', 글(PCllms({ v: '0.5.99' })), 판피드, 알림), { 버퍼: null, 줄: 0 }, '이미 맞는 파일은 맞춘 것으로 센다(덮어쓰기 덧글)');
  assert.deepEqual(알림, []);
});

test('거둔 말(11-06): 결정 표로 거둔 화면 말이 더한 줄에 다시 실리면 막고, 이미 있던 줄 · 코드 안 이름 · --허용은 넘긴다', () => {
  const 규칙 = 속.점검규칙읽기(점검원문('suno'));
  const 검사 = (줄들, 옵션) => 속.검사하기(줄들.map(([경로, 새, 옛]) => ({ 경로, 버퍼: 글(새), 공개버퍼: 옛 === undefined ? null : 글(옛) })), 규칙, 옵션);
  const r = 검사([
    ['lab/index.html', '<p>AI 감독이 고칠 점이 있으면 테이크 2로 다시 갑니다.</p>\n'],
    ['en/lab/index.html', '<h1>Join the cast of a K-drama</h1>\n'],
    ['index.html', '<span>TAKE 1</span>\n'],
    ['pulse/casting/app.js', 'const 옛 = "#g-OPALINE";\n'],
    ['world/drama/pilot.mjs', 'const 키 = { take2: "한 번 더", take2Start: "한 번 더 하기" };\n'],
    // 공개본에 이미 있던 거둔 말 줄은 그대로 두고 새 줄만 더한 판 — 더한 줄만 보므로 걸리지 않는다(GPT 검수 GA1: 거둔 말 꼴에 맞는 옛 줄이어야 이 조건을 잰다)
    ['shift/index.html', '<p>AI 감독 노트</p>\n<p>새 줄</p>\n', '<p>AI 감독 노트</p>\n'],
    // 같은 거둔 말을 새로 더하면 걸린다
    ['path/index.html', '<p>AI 감독 노트</p>\n<p>AI 감독 노트</p>\n', '<p>AI 감독 노트</p>\n'],
    ['lab2/index.html', '<p>장면이 끝나면 코치가 고칠 점 하나만 짚습니다.</p>\n'],
  ]);
  const 걸린 = r.걸림.filter((x) => x.검사 === '거둔 말').map((x) => x.경로).sort();
  assert.deepEqual(걸린, ['en/lab/index.html', 'index.html', 'lab/index.html', 'path/index.html', 'pulse/casting/app.js'], '감독 틀 · 옛 그룹 표기를 새로 더한 줄만 — 이미 있던 줄 · 코드 키 take2 · 새 코치 글은 넘긴다');
  assert.match(r.걸림.find((x) => x.경로 === 'lab/index.html').이유, /AI 감독/);
  const 허용 = 검사([['pulse/casting/app.js', 'const 옛 = "#g-OPALINE";\n']], { 허용: ['pulse/casting/app.js'] });
  assert.deepEqual(허용.걸림, [], '옛 주소를 잇는 코드 한 줄은 --허용으로 넘긴다');
  assert.ok(허용.알림.some((x) => x.검사 === '거둔 말' && /--허용으로 넘김/.test(x.이유)));
});

test('AI 이름 한글·맨 GPT와 이 PC 경로: 10-19 공개본에서 샌 줄은 잡고, 공개본의 흔한 낱말 줄은 넘긴다', () => {
  const 규칙 = 속.점검규칙읽기(점검원문('suno'));
  const 검사 = (줄들, 옵션) => 속.검사하기(줄들.map(([경로, 새, 옛]) => ({ 경로, 버퍼: 글(새), 공개버퍼: 옛 === undefined ? null : 글(옛) })), 규칙, 옵션);
  const 걸린 = (r) => r.걸림.map((x) => `${x.경로} ${x.검사}`).sort();
  // 10-19 공개본(synk-policy e3909ee)에 실제로 실려 나간 줄과 같은 꼴
  const 샌줄 = 검사([
    ['world/brand-opening/first-run.mjs', '// 몽글 그림은 GPT 이미지 2.5로 한 판에 구워 나눔\n'],
    ['world/korean-runner/course-motion.mjs', '// 수정을 옮김 — snapshot/gpt-games-local-20261006 course-motion.mjs).\n'],
    ['world/hangul-stage/songs.mjs', '// 시각은 노래에서 목소리만 떼어(Demucs) 잰 음절 시작이다\n// Documents/synk-vendor/hangul-mascot-video/vowel-dance-full-v6/scripts/).\n'],
    ['world/brand-opening/home-town.mjs', '// 다시 잰다(격자 사진: .tmp/world-firstrun-20261014).\n'],
    ['brief/katana/view.js', '// 펠트 그림(10-13 GPT 이미지 2.5로 구워 오림, 판·지시문은 Documents/synk-vendor/katana-tool-felt/).\n'],
    ['vendor/lib.js', '// built in C:\\Users\\me\\lib\n'],
    ['a/path.js', "const 곳 = '/c/Users/me/x';\n"],
    ['a/korean.js', '// 지피티로 만든 판 · (수노 노래) · 클로드가 다시 그림\n'],
    ['a/mono.js', '// MonoGPT Biz-Pro로 구움\n'],
    ['a/video.js', '// Veo 3.1로 만든 장면\n'],
    ['.github/site-check/note.mjs', '// Documents/synk-vendor/x GPT 이미지\n'],
  ]);
  assert.deepEqual(걸린(샌줄), [
    'a/korean.js AI 이름', 'a/mono.js AI 이름', 'a/path.js 내부 경로', 'a/video.js AI 이름',
    'brief/katana/view.js 내부 경로',
    'vendor/lib.js 내부 경로',
    'world/brand-opening/first-run.mjs AI 이름',
    'world/brand-opening/home-town.mjs 내부 경로',
    'world/hangul-stage/songs.mjs AI 이름', 'world/hangul-stage/songs.mjs 내부 경로',
    'world/korean-runner/course-motion.mjs AI 이름',
  ], 'AI 이름은 맞춤 도구(brief/)·vendor에서 빼고, 이 PC 경로는 .github/만 뺀다');
  assert.equal(샌줄.요약.경로줄, 11, '이 PC 경로는 .github/ 말고 모든 글 파일의 더한 줄을 본다');

  // 공개본에 지금 있는 줄 — 흔한 낱말과 겹치는 이름·일부러 둔 글(10-19 e3909ee 948개로 잰 거짓 경보)
  const 흔한줄 = 검사([
    ['try/rhythm/index.html', '<canvas class="hero-runway" id="hero-runway"></canvas>\n'],
    ['nombre/rules.js', "    if (w.startsWith('ll')) { out.push({ rule: 'll', src: 'll' }); i += 2; continue; } // llama 야마\n"],
    ['path/models/whisper-base/tokenizer.json', '{"model": {"vocab": {"llama": 1, "runway": 2, "veo": 3, "sora": 4}}}\n'],
    ['builds/move/content.js', "  { id: 'onedrive', title: 'OneDrive 동기화가 끝났는지 보기' },\n"],
    ['homepage.css', '/* 규칙의 정본은 SYNK-appsscript/docs/디자인/플랫폼_시그널/README.md. */\n'],
    ['a/links.html', '<a href="https://example.com/documents/guide.pdf">안내</a>\n'],
    ['a/race.js', "const 글 = '사이클링 대회와 교수노조 회의';\nconst 임시 = 'cache.tmp/x';\n"],
    ['world/hangul-stage/audio.mjs', '// 10-03 목소리는 Typecast로 정했다\nconst a = 2;\n', '// 10-03 목소리는 Typecast로 정했다\nconst a = 1;\n'],
  ]);
  assert.deepEqual(걸린(흔한줄), [], '흔한 낱말·원고 머리말·주소의 documents·이미 공개본에 있던 줄은 넘긴다');

  const 허용 = 검사([['world/brand-opening/home-town.mjs', '// .tmp/world-firstrun-20261014 · 지피티\n']], { 허용: ['world/brand-opening/home-town.mjs'] });
  assert.deepEqual(허용.걸림, []);
  assert.deepEqual(허용.알림.map((x) => x.검사).sort(), ['AI 이름', '내부 경로'], '--허용은 사람이 본 AI 이름·이 PC 경로를 알림으로 넘긴다');
});

test('검수 AI 이름(10-23): 더한 줄의 Fable·아르곤·아스트라·argon·숫자 붙은 Opus·Sonnet은 잡고, 녹음 코덱·받아쓰기 어휘·붙은 낱말은 넘긴다', () => {
  const 규칙 = 속.점검규칙읽기(점검원문('suno'));
  const 검사 = (줄들) => 속.검사하기(줄들.map(([경로, 새]) => ({ 경로, 버퍼: 글(새), 공개버퍼: null })), 규칙);
  const 걸린 = (r) => r.걸림.map((x) => `${x.경로} ${x.검사}`).sort();
  // 10-21 말하기 후보·10-23 공개본에 실려 나간 꼴(파일마다 한 꼴 — 이름 검사는 파일마다 처음 걸린 줄 하나만 알린다)
  const 샌 = 검사([
    ['world/app-shell.mjs', '// 자리가 다르면 다시 그린다(10-22 Fable P3).\n'],
    ['world/world-speaking-practice.mjs', '// 녹음 칸을 다시 그린다(10-21 Fable 검수)\n'],
    ['ub/app.js', '  // 줄바꿈이 다른 칸처럼 보이지 않게(10-21 아르곤 검수)\n'],
    ['a/astra.js', '// 백엔드 검수(아스트라 재확인) 반영\n'],
    ['a/argon.json', '{"stage": "argon"}\n'],
    ['a/opus.js', '// 문항 1차는 Opus 5.5\n'],
    ['a/sonnet.js', '// 하위 일은 sonnet-5-5\n'],
  ]);
  assert.deepEqual(걸린(샌), ['a/argon.json AI 이름', 'a/astra.js AI 이름', 'a/opus.js AI 이름', 'a/sonnet.js AI 이름', 'ub/app.js AI 이름',
    'world/app-shell.mjs AI 이름', 'world/world-speaking-practice.mjs AI 이름']);
  // 공개본(7340f37)의 거짓 경보 후보 — WORLD 녹음 코덱, 받아쓰기 모델 어휘, 이름이 붙은 다른 낱말·한글 낱말 속
  const 흔한 = 검사([
    ['world/world-speaking-practice.mjs', "const MIMES=['audio/webm;codecs=opus','audio/ogg;codecs=opus'];\n"],
    ['path/models/whisper-base/tokenizer.json', '{"ĠAstra": 45242, "opus": 23280, "Ġoct opus": 92557}\n'],
    ['a/story.js', "const 이야기 = 'Aesop fables · a fabled town';\n"],
    ['a/hash.js', "import { hash } from './argon2.js';\n"],
    ['a/korean.js', '// 케이블·테이블 정리\n'],
  ]);
  assert.deepEqual(걸린(흔한), []);
});

test('제작 표시 · 영상과 소리(11-06): C2PA를 빼고 남는 handler · 태그 · SEI의 생성 도구 표시를 잡고, ffmpeg · Remotion 영상과 Pixel 사진은 넘긴다', () => {
  const 규칙 = 속.점검규칙읽기(점검원문('suno'));
  const 검사 = (항목, 옵션) => 속.검사하기(항목.map(([경로, 버퍼]) => ({ 경로, 버퍼, 공개버퍼: null })), 규칙, 옵션);
  const 걸린 = (r) => r.걸림.filter((x) => x.검사 === '제작 표시').map((x) => x.경로).sort();
  const 상자 = (종류, ...몸) => { const b = Buffer.concat(몸.map((x) => (Buffer.isBuffer(x) ? x : Buffer.from(x, 'latin1')))); const 머리 = Buffer.alloc(8); 머리.writeUInt32BE(8 + b.length); 머리.write(종류, 4, 'latin1'); return Buffer.concat([머리, b]); };
  const hdlr = (종류, 이름) => 상자('hdlr', Buffer.alloc(8), 종류, Buffer.alloc(12), `${이름}\0`);
  const 태그 = (열쇠, 값) => 상자(열쇠, 상자('data', Buffer.from([0, 0, 0, 1, 0, 0, 0, 0]), 값));
  const 키태그 = (값들) => 상자('meta', Buffer.alloc(4), hdlr('mdta', ''), 상자('keys', Buffer.alloc(4), ...Object.keys(값들).map((k) => 상자('mdta', k))),
    상자('ilst', ...Object.values(값들).map((v, i) => { const b = 태그('xxxx', v); b.writeUInt32BE(i + 1, 4); return b; })));
  const 무작위 = (n, 씨) => { const b = Buffer.alloc(n); let x = 씨; for (let i = 0; i < n; i++) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; b[i] = x >>> 24; } return b; };
  // ffmpeg가 쓰는 보통 MP4 — 트랙 handler · 인코더 · x264 SEI(재인코딩 판)와 Remotion comment
  const mp4 = (...안) => Buffer.concat([상자('ftyp', 'isom', Buffer.from([0, 0, 2, 0]), 'isomiso2avc1mp41'), 상자('moov', ...안), 상자('mdat', 무작위(4096, 7))]);
  const 보통트랙 = [hdlr('vide', 'VideoHandler'), hdlr('soun', 'SoundHandler')];
  const 보통인코더 = 상자('udta', 상자('meta', Buffer.alloc(4), hdlr('mdir', ''), 상자('ilst', 태그('\xa9too', 'Lavf63.1.102'))));

  // 11-06 실측: 이 PC의 생성 원본을 ffmpeg로 그릇만 다시 싸거나(-c copy) 재인코딩하면 C2PA는 빠지고 아래가 남았다.
  const 샌 = 검사([
    // Flow · Veo — 트랙 handler(공개본 world-menu-*-omni11-v6-web.mp4 둘, 11-04 캐스팅북 루프 다섯)
    ['flow-copy.mp4', mp4(hdlr('vide', 'ISO Media file produced by Google Inc. Created on: 11/03/2026.'), hdlr('soun', 'ISO Media file produced by Google Inc. Created on: 11/03/2026.'), 보통인코더)],
    // Flow 원본의 인코더 칸 ©too = Google(C2PA를 걷어 낸 판)
    ['flow-encoder.mp4', mp4(...보통트랙, 상자('udta', 상자('meta', Buffer.alloc(4), hdlr('mdir', ''), 상자('ilst', 태그('\xa9too', 'Google')))))],
    // 드리미나 · Seedance — 재인코딩해도 comment로 남는 생성 번호, 원본의 LvMetaInfo · aigc_label_type
    ['dreamina-reencode.mp4', mp4(...보통트랙, 상자('udta', 상자('meta', Buffer.alloc(4), hdlr('mdir', ''), 상자('ilst', 태그('\xa9too', 'Lavf63.1.102'), 태그('\xa9cmt', 'vid:v1c762g50003dbm847vog65gs1g9cb70')))))],
    ['dreamina-raw.mp4', mp4(...보통트랙, 키태그({ LvMetaInfo: '{"data":{"os":"","product":"dreamina","exportType":"generation","videoId":"0"}}' }))],
    ['dreamina-label.mp4', mp4(...보통트랙, 키태그({ UserComment: '{"aigc_label_type":0,"source_info":"web"}' }))],
    // Wan · Kling — 중국 표시 규정 AIGC 칸(원본), Kling 비트스트림 SEI(-c copy 뒤에도 남는다)
    ['wan-raw.mp4', mp4(...보통트랙, 키태그({ AIGC: '{"Label":"1","ContentProducer":"001191000000000000000000000","ProduceID":"R-x","ReservedCode1":"K-x"}' }))],
    ['kling-copy.mp4', Buffer.concat([mp4(...보통트랙, 보통인코더), Buffer.from([0, 0, 0, 0x20, 0x06, 0x05]), 무작위(16, 3), Buffer.from('kling-ai', 'latin1'), 무작위(64, 5)])],
    ['xmp.png', Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from('<rdf:Description TC260:AIGC="{&quot;Label&quot;:&quot;1&quot;}"/>', 'latin1')])],
    // ComfyUI 워크플로(로컬 H3 원본 영상 · ComfyUI PNG의 tEXt)
    ['h3-raw.mp4', mp4(...보통트랙, 키태그({ prompt: '{"1": {"class_type": "UNETLoader", "inputs": {"unet_name": "model.safetensors"}}}' }))],
    ['comfy.png', Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), 상자('tEXt', 'workflow\0{"nodes": [{"id": 1, "class_type": "KSampler"}]}')])],
    // Suno m4a — AAC로 재인코딩해도 comment가 따라온다
    ['bgm.m4a', mp4(hdlr('soun', 'SoundHandler'), 상자('udta', 상자('meta', Buffer.alloc(4), hdlr('mdir', ''), 상자('ilst', 태그('\xa9cmt', 'made with suno; created=2026-09-06T19:34:05Z')))))],
    // HyperFrames 렌더 태그(공개본 world/assets/videos/ 셋)
    ['hyperframes.mp4', mp4(...보통트랙, 키태그({ hyperframes_version: '0.8.140', hyperframes_renderer: 'hyperframes' }))],
  ]);
  assert.deepEqual(걸린(샌), ['bgm.m4a', 'comfy.png', 'dreamina-label.mp4', 'dreamina-raw.mp4', 'dreamina-reencode.mp4', 'flow-copy.mp4', 'flow-encoder.mp4',
    'h3-raw.mp4', 'hyperframes.mp4', 'kling-copy.mp4', 'wan-raw.mp4', 'xmp.png'], '11-06 이전 검사는 이 열둘을 모두 넘겼다');
  assert.match(샌.걸림.find((x) => x.경로 === 'flow-copy.mp4').이유, /produced by Google/);
  assert.match(샌.걸림.find((x) => x.경로 === 'flow-encoder.mp4').이유, /“·too.*Google”/, '눈에 안 보이는 바이트는 ·로 보인다');

  // 정상 영상 · 그림 — ffmpeg 재인코딩(x264 SEI), Remotion, -map_metadata -1로 지운 판, Pixel 사진 EXIF, 큰 영상 속 우연한 짧은 낱말
  const 정상 = 검사([
    ['clean.mp4', Buffer.concat([mp4(...보통트랙, 보통인코더), Buffer.from('x264 - core 165 - H.264/MPEG-4 AVC codec - Copyleft 2003-2025 - http://www.videolan.org/x264.html', 'latin1')])],
    ['remotion.mp4', mp4(...보통트랙, 상자('udta', 상자('meta', Buffer.alloc(4), hdlr('mdir', ''), 상자('ilst', 태그('\xa9too', 'Lavf63.1.102'), 태그('\xa9cmt', 'Made with Remotion 4.0.535')))))],
    ['pixel.jpg', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), Buffer.from('Exif\0\0MM\0*Google\0Pixel 9 Pro\0HDR+ 1.0.0', 'latin1')])],
    ['noise.mp4', Buffer.concat([mp4(...보통트랙, 보통인코더), Buffer.from('..veo..Sora..AIGC..kling..chuckling..vid:v12..Seed..Google..', 'latin1')])],
    ['quicktime.mov', mp4(hdlr('vide', 'Core Media Video'), hdlr('soun', 'Core Media Audio'))],
  ]);
  assert.deepEqual(걸린(정상), [], 'ffmpeg · Remotion 영상, 사진의 Google 제조사 칸, 짧은 낱말 조각은 막지 않는다');
  assert.equal(정상.요약.미디어, 5);

  // --허용은 사람이 본 제작 표시를 알림으로 넘긴다(그대로)
  const 허용 = 검사([['flow-copy.mp4', mp4(hdlr('vide', 'ISO Media file produced by Google Inc.'))]], { 허용: ['flow-copy.mp4'] });
  assert.deepEqual(허용.걸림, []);
  assert.ok(허용.알림.some((x) => x.검사 === '제작 표시' && /--허용으로 넘김/.test(x.이유)));
});

test('도구 사본 = 배포 점검 목록(10-23 판): 샌 꼴은 잡고 공개본의 낱말 조각은 넘긴다 · check.mjs와 같으면 조용하다 · WORLD 공개 빌드와 같은 목록', async (t) => {
  const 사본 = 속.점검규칙읽기(null);
  const 풀기 = (b64) => Buffer.from(b64, 'base64').toString('utf8');
  const 낱말 = new RegExp(풀기(사본.낱말), 'i');
  // 10-19 공개본 정리(e3909ee → de4f278)·10-20 음성 목록에서 실제로 샌 꼴
  for (const 샌 of [
    '몽글 그림은 GPT 이미지 2.5로 구워', '지피티로 만든 판', 'Codex로 구운 펠트 판', 'Seedance 2.5 720p', 'Kling 2.1', 'kling-v2-1',
    '목소리만 떼어(Demucs)', '타입캐스트 하나', '힉스필드 카타나', '나노바나나', '나노 바나나 프로', 'Documents/synk-vendor/hangul-songs/',
    '(격자 사진: .tmp/world-firstrun-20261014)', '.tmp\\x', '클로드가 다시 그림', '제미나이 젬', '(수노 노래)', '"provider": "typecast"',
  ]) assert.match(샌, 낱말, 샌);
  // 10-21 말하기 후보·10-23 공개본(7340f37, 점검 범위 글 875개 가운데 10개)에 실려 나간 검수 AI 이름
  for (const 샌 of [
    '(Fable 2차 검수 반영)', '(10-22 Fable P3)', '(10-21 Fable 검수)', '(§6-4; Fable P1-4)', 'Fable검수', '"reviewer": "fable"',
    '(10-21 아르곤 검수)', 'Gemini 4 Argon', 'gemini-4-argon', '(아스트라 재확인)', '페이블·아르곤 검수',
  ]) assert.match(샌, 낱말, 샌);
  // 공개본(1c34773, 점검 범위 글 850개)에 있는 낱말 조각 — 받아쓰기 모델 어휘·한글 낱말 속·다른 경로
  for (const 흔한 of [
    '"chuckling": 32312, "Ġtackling": 344', '"Ġsparkling": 399, "inkling": 452', '사이클링 대회와 교수노조 회의', '가수노래',
    'cache.tmp/x', 'a-.tmp/x', '<canvas class="hero-runway">', '쌍둥이자리 gemini', 'https://example.com/documents/guide.pdf',
  ]) assert.doesNotMatch(흔한, 낱말, 흔한);
  // 10-23 공개본(7340f37)에서 잰 검수 AI 이름 둘레 — 받아쓰기 어휘 ĠAstra·opus, WORLD 녹음 코덱, 계정 묶음 이름 속 astra. 영문 astra·opus는
  // 목록에 넣지 않았고, 붙은 낱말(fables·argon2)과 한글 낱말 속(케이블·테이블)은 넘긴다
  for (const 흔한 of [
    '"ĠAstra": 45242, "opus": 23280', "'audio/webm;codecs=opus','audio/ogg;codecs=opus'", 'globalThis.SynkAtlasTravel',
    'Aesop fables · a fabled town', "import { hash } from './argon2.js'", '케이블·테이블 정리',
  ]) assert.doesNotMatch(흔한, 낱말, 흔한);

  // 후보의 check.mjs 목록이 사본과 같으면 어긋남을 알리지 않는다
  const 공 = 새공개본(t, { '.github/site-check/check.mjs': 점검원문(풀기(사본.낱말), 풀기(사본.태그)), 'a.txt': '하나\n' });
  const r = await 도구.올리기(공.옵션({ 원본: 공.로컬('빌드', { 'a.txt': '둘\n' }), 항목: ['a.txt'] }));
  assert.equal(r.규칙출처, '.github/site-check/check.mjs');
  assert.ok(!r.알림.some((x) => /사본과 다르다/.test(x.이유)), '목록이 같으면 조용하다');

  // WORLD 공개 빌드의 이름 검사(publicToolName)도 같은 두 목록이다
  const 빌드 = fs.readFileSync(path.join(REPO, 'tools', 'build-world-app-public.mjs'), 'utf8');
  const 함수 = /function publicToolName\(relative,bytes\)\{[\s\S]*?\n\}/.exec(빌드);
  assert.ok(함수, 'publicToolName을 찾는다');
  assert.deepEqual([...함수[0].matchAll(/\.match\(\/(.+?)\/i\)/g)].map((m) => m[1]), [풀기(사본.낱말), 풀기(사본.태그)]);
});

test('공개 경로·제작 자료·저장 용량: 밑줄 폴더·qa/·-original 그림·큰 파일은 막고 Jekyll 머리말은 알린다', async (t) => {
  const 공 = 새공개본(t, { 'index.html': '<p>홈</p>\n' });
  const 로컬 = 공.로컬('빌드', {
    '_shared/x.js': 'export {}\n', 'try/racing/qa/play.cjs': '//\n', 'art/mongle-original.png': Buffer.from([1, 0, 1]),
    'notes/README.md': '# 안내\n', 'feed.xml': '---\ntitle: x\n---\n<rss/>\n', 'big.bin': Buffer.alloc(100, 1), 'mid.bin': Buffer.alloc(50, 1),
  });
  const 항목 = ['_shared/x.js', 'try/racing/qa/play.cjs', 'art/mongle-original.png', 'notes/README.md', 'feed.xml', 'big.bin', 'mid.bin'];
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목, 한도: { 파일: 60, 파일경고: 45 } }));
  const 걸린 = r.걸림.map((x) => `${x.경로}:${x.검사}`).sort();
  assert.deepEqual(걸린, ['_shared/x.js:공개 경로', 'art/mongle-original.png:제작 자료', 'big.bin:저장 용량', 'try/racing/qa/play.cjs:제작 자료']);
  const 알린 = r.알림.map((x) => `${x.경로 || ''}:${x.검사}`);
  for (const a of ['feed.xml:공개 경로', 'mid.bin:저장 용량']) assert.ok(알린.includes(a), a);
  assert.ok(!알린.includes('notes/README.md:공개 경로'), '머리말 없는 .md는 그대로 나가니 알리지 않는다');
  const 허용 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['art/mongle-original.png'], 허용: ['art/mongle-original.png'] }));
  assert.equal(허용.결과, '미리 보기');
});

// ── import 이름 엇갈림(공개 주소 캐시 10분) ─────────────────────────────────

/** 짝을 한 줄 글로: 「① 부르는 → 대상: 이름,…」(옛 판은 (옛), 모듈째 없으면 (모듈)) */
const 짝글들 = (e) => e.짝.map((x) => `${x.종류} ${x.부르는}${x.판 === '옛' ? '(옛)' : ''} → ${x.대상}: ${[...x.이름, ...(x.모듈없음 ? ['(모듈)'] : [])].join(',')}`);

test('import 이름 읽기: 주석·문자열·틀 글·정규식은 걷어 내고 정적 import·export 꼴을 모두 읽는다', () => {
  const r = 엇.모듈읽기([
    "import a, { b as c, 'd e' as f } from './x.mjs';",
    "import { default as g } from './g.mjs'",
    'import * as ns from "../y.mjs"',
    "import './side.mjs';",
    "import h, * as ns2 from '/world/z.mjs?v=abc';",
    '// import { 주석 } from "./주석.mjs";',
    '/* export const 막힘 = 1;',
    '   import { 막힘 } from "./막힘.mjs"; */',
    "const 글 = \"import { 글속 } from './글속.mjs'\";",
    'const 틀 = `export const 틀속 = ${"}"} import { 틀속 } from \'./틀속.mjs\'`;',
    "const 식 = /import { 식속 } from '.\\/식속.mjs'/g, 몫 = 4 / 2 / 1;",
    "if (식.test(글)) /'/.exec(글);",
    'const 반 = 글.length / 2; const 따옴 = "\'";',
    "obj.import('./dyn.mjs'); import('./dyn2.mjs'); const m = import.meta.url;",
    'export default function () {}',
    'export const k1 = 1, k2 = (a, b) => { return a / b }, { k3, k4: k5, ...k6 } = obj, [k7, , k8 = 2] = arr',
    'export let k9',
    'export async function k10() {}',
    'export function* k11() {}',
    'export class K12 extends Base {}',
    'export { k13, k14 as k15, k16 as "글 이름" };',
    "export { r1, r2 as r3 } from './re.mjs';",
    "export * from './star.mjs';",
    "export * as ns3 from './star2.mjs';",
    'const 객체 = { import: 1, export: 2 }; class Q { export() {} }',
  ].join('\n'));
  assert.equal(r.문제, null);
  assert.deepEqual(r.가져옴, [
    { 지정자: './x.mjs', 이름: ['default', 'b', 'd e'] },
    { 지정자: './g.mjs', 이름: ['default'] },
    { 지정자: '../y.mjs', 이름: [] },
    { 지정자: './side.mjs', 이름: [] },
    { 지정자: '/world/z.mjs?v=abc', 이름: ['default'] },
    { 지정자: './re.mjs', 이름: ['r1', 'r2'] },
    { 지정자: './star.mjs', 이름: [] },
    { 지정자: './star2.mjs', 이름: [] },
  ], '주석·문자열·틀 글·정규식 속 import와 동적 import()·import.meta·속성 이름은 빼고');
  assert.deepEqual([...r.내보냄].sort(), ['K12', 'default', 'k1', 'k10', 'k11', 'k13', 'k15', 'k2', 'k3', 'k5', 'k6', 'k7', 'k8', 'k9', 'ns3', 'r1', 'r3', '글 이름'].sort());
  assert.deepEqual(r.모두다시, ['./star.mjs']);
  // esbuild 묶음 끝의 export {…}(world-account.bundle.mjs 꼴)
  const 묶음 = 엇.모듈읽기('var x = 1;\nvar export_worldLearning = import_game.default;\nexport {\n  createWorldAccount,\n  export_worldLearning as worldLearning\n};\n');
  assert.deepEqual([...묶음.내보냄], ['createWorldAccount', 'worldLearning']);
  const 별 = 엇.모듈읽기("export * from './a.mjs';\nexport const b = 1;\n");
  assert.deepEqual([엇.내보내나(별, 'b'), 엇.내보내나(별, 'c'), 엇.내보내나(별, 'default')], [true, '모름', false], 'export *는 default를 넘기지 않는다');
  const 호스트 = new Set(['synk.im']);
  assert.deepEqual(엇.지정자풀기('world/a/b.mjs', './x.mjs', 호스트), { 경로: 'world/a/x.mjs', 쿼리: '' });
  assert.deepEqual(엇.지정자풀기('world/a/b.mjs', '../y.mjs?v=1#h', 호스트), { 경로: 'world/y.mjs', 쿼리: '?v=1#h' });
  assert.deepEqual(엇.지정자풀기('world/a/b.mjs', '/world/z.mjs', 호스트), { 경로: 'world/z.mjs', 쿼리: '' });
  assert.deepEqual(엇.지정자풀기('a.mjs', 'https://synk.im/world/q.mjs', 호스트), { 경로: 'world/q.mjs', 쿼리: '' });
  for (const 바깥 of ['https://cdn.example.com/x.mjs', 'three', 'data:text/javascript,1', '../../x.mjs']) assert.equal(엇.지정자풀기('world/b.mjs', 바깥, 호스트), null, 바깥);
  // 검수(10-20 Fable)로 더한 꼴: case·default·라벨 블록과 export default 뒤의 정규식, 역슬래시 + CRLF 줄 이음 글, \u로 쓴 이름
  const 역 = String.fromCharCode(92);
  const 꼴 = 엇.모듈읽기([
    "switch (x) { case 1: { y(); } /['\"]/.test(z); default: { w(); } /['\"]/.test(z); }",
    "outer: { break outer; } /['\"]/.exec(z);",
    'const 삼항 = a ? { b: 1 } : { c: 2 }, 몫2 = 6 / 3 / 2;',
    'export const 하나 = 1;',
    "export default /['\"]/;",
    'export const 둘 = 2;',
    `const 이음 = 'abc${역}${String.fromCharCode(13, 10)}def'; export const 같은줄 = 3;`,
    `export const ${역}uD55C = 4, ${역}u{AE00} = 5;`,
  ].join('\n'));
  assert.equal(꼴.문제, null);
  assert.deepEqual([...꼴.내보냄].sort(), ['default', '같은줄', '글', '둘', '하나', '한'].sort());
});

test('import 이름 세기: ①·②·③ 가르기 · 이미 깨져 있던 짝·export *·지운 모듈·새 파일·처음 쓰는 ?v= 주소 · 1단계는 엇갈림을 푸는 최소', () => {
  /** 옛 = 공개본 {경로: 글}, 바꿈 = {경로: 새 글 | null(지움)} */
  const 세보기 = (옛, 바꿈, 덧 = {}) => {
    const 후 = { ...옛 };
    for (const [p, v] of Object.entries(바꿈)) if (v === null) delete 후[p]; else 후[p] = v;
    return 엇.세기({
      바뀐: Object.keys(바꿈).map((p) => [p, 바꿈[p] === null ? '지움' : p in 옛 ? '바꿈' : '새']),
      옛판: (p) => 옛[p] ?? null, 새판: (p) => 후[p] ?? null, 모든경로: [...new Set([...Object.keys(옛), ...Object.keys(후)])], ...덧,
    });
  };
  // ① 새 이름(공개본에서도 없던 이름 broken은 세지 않는다) → 1단계는 새 이름을 내보내는 쪽
  const 하나 = 세보기(
    { 'w/shell.mjs': "import { a, broken } from './lib.mjs';", 'w/lib.mjs': 'export const a = 1;' },
    { 'w/shell.mjs': "import { a, b, broken } from './lib.mjs';", 'w/lib.mjs': 'export const a = 1, b = 2;' },
  );
  assert.deepEqual(짝글들(하나), ['① w/shell.mjs → w/lib.mjs: b']);
  assert.deepEqual(하나.나눔, { '1단계': ['w/lib.mjs'], 남는: [] });

  // ② 옛 판만 부르던 이름을 없앰 → 1단계는 그 이름을 그만 부르는 쪽. 새 판도 계속 부르면 ③이고 나누지 않는다(사람이 넘긴 ③은 빼고).
  const 옛둘 = { 'w/a.mjs': "import { x, y } from './t.mjs';", 'w/t.mjs': 'export const x = 1, y = 2;', 'w/c.mjs': "import { x } from './t.mjs';" };
  const 바꿈둘 = { 'w/a.mjs': "import { y } from './t.mjs';", 'w/t.mjs': 'export const y = 2;', 'w/c.mjs': "import { x } from './t.mjs';\nexport const z = 1;" };
  const 둘 = 세보기(옛둘, 바꿈둘);
  assert.deepEqual(짝글들(둘), ['② w/a.mjs(옛) → w/t.mjs: x', '③ w/c.mjs → w/t.mjs: x']);
  assert.equal(둘.나눔, null);
  assert.deepEqual(세보기(옛둘, 바꿈둘, { 넘김: new Set(['w/c.mjs']) }).나눔['1단계'], ['w/a.mjs']);
  assert.equal(세보기(옛둘, 바꿈둘, { 넘김: new Set(['w/t.mjs']) }).나눔, null, '넘김은 부르는 쪽 경로로만 받는다');
  const 안씀 = 세보기(옛둘, 바꿈둘, { 쓰이나: (p) => p !== 'w/c.mjs' });
  assert.deepEqual([안씀.짝.find((x) => x.종류 === '③').안쓰임, 안씀.나눔['1단계']], [true, ['w/a.mjs']], '아무도 안 부르는 모듈의 ③은 나눔을 막지 않는다');
  assert.deepEqual(세보기(옛둘, { ...바꿈둘, 'w/c.mjs': 'export const z = 1;' }).나눔, { '1단계': ['w/a.mjs', 'w/c.mjs'], 남는: [] });

  // 지운 모듈: 바뀐 모듈의 옛 판만 부르면 ②, 안 바뀌는 모듈이 부르면 ③
  const 셋 = 세보기(
    { 'w/u.mjs': "import { x } from './del.mjs';", 'w/m.mjs': "import { x } from './del.mjs';", 'w/del.mjs': 'export const x = 1;' },
    { 'w/del.mjs': null, 'w/m.mjs': 'export const m = 1;' },
  );
  assert.deepEqual(짝글들(셋), ['② w/m.mjs(옛) → w/del.mjs: (모듈)', '③ w/u.mjs → w/del.mjs: (모듈)']);

  // export *: 모르는 이름은 세지 않고(알 수 없음), default는 export *로 넘어오지 않아 ③
  const 넷 = 세보기(
    { 'w/re.mjs': "export * from './lib.mjs';", 'w/lib.mjs': 'export const a = 1;', 'w/user.mjs': "import { a } from './re.mjs';" },
    { 'w/user.mjs': "import { a, maybe } from './re.mjs';\nimport d from './re.mjs';" },
  );
  assert.deepEqual(짝글들(넷), ['③ w/user.mjs → w/re.mjs: default']);
  assert.deepEqual(넷.알수없음, [{ 부르는: 'w/user.mjs', 대상: 'w/re.mjs', 이름: 'maybe' }]);

  // 새 파일로 가는 import는 ①이 아니다(캐시에 옛 판이 없다). 새 파일에 없는 이름은 ③
  assert.deepEqual(짝글들(세보기({ 'w/app.mjs': 'export const z = 1;' }, { 'w/app.mjs': "import { n } from './new.mjs';\nexport const z = 1;", 'w/new.mjs': 'export const n = 1;' })), []);
  assert.deepEqual(짝글들(세보기({ 'w/app.mjs': '' }, { 'w/app.mjs': "import { n, typo } from './new.mjs';", 'w/new.mjs': 'export const n = 1;' })), ['③ w/app.mjs → w/new.mjs: typo']);

  // ?v=: 공개본이 그 모듈을 부르던 값과 다르면 처음 쓰는 주소라 ①에서 뺀다
  const 옛여섯 = { 'w/v.mjs': "import { s } from './s.mjs?v=1111';", 'w/s.mjs': 'export const s = 1;' };
  const 바꿈여섯 = (값) => ({ 'w/v.mjs': `import { s, s2 } from './s.mjs?v=${값}';`, 'w/s.mjs': 'export const s = 1, s2 = 2;' });
  const 옛토큰들 = () => new Set(['1111']);
  const 새주소 = 세보기(옛여섯, 바꿈여섯('2222'), { 옛토큰들 });
  assert.deepEqual([짝글들(새주소), 새주소.새주소], [[], 1]);
  assert.deepEqual(짝글들(세보기(옛여섯, 바꿈여섯('1111'), { 옛토큰들 })), ['① w/v.mjs → w/s.mjs: s2'], '공개본과 같은 주소는 캐시를 탄다');
  assert.deepEqual(짝글들(세보기(옛여섯, 바꿈여섯('2222'))), ['① w/v.mjs → w/s.mjs: s2'], '공개본 값을 모르면 ?v= 주소도 캐시를 탈 수 있다고 본다');

  // 새 이름을 부르면서 남이 쓰던 이름도 없애면 나눠도 안 풀린다(남는 짝)
  const 막힘 = 세보기({ 'w/p.mjs': "import { y } from './t.mjs';", 'w/t.mjs': 'export const y = 1;' }, { 'w/p.mjs': "import { x } from './t.mjs';", 'w/t.mjs': 'export const x = 1;' });
  assert.deepEqual(짝글들(막힘), ['① w/p.mjs → w/t.mjs: x', '② w/p.mjs(옛) → w/t.mjs: y']);
  assert.deepEqual([막힘.나눔['1단계'], 막힘.나눔.남는.length], [[], 2]);
});

test('import 이름 엇갈림: 세 짝을 세고 ③은 걸림(--허용이면 알림), ①·②는 1단계를 --만 명령으로 보이며 1단계를 올린 뒤에는 0이다', async (t) => {
  const 묶음 = (이름들) => `function createWorldAccount() {}\nfunction loadWorldConfig() {}\nfunction createGuestTrials() {}\nexport {\n${이름들.map((x) => `  ${x}`).join(',\n')}\n};\n`;
  const 셸 = (이름들) => `import {${이름들.join(',')}} from './world-account.bundle.mjs';\nimport {restoreTutorSelection} from './tutor-selection-sync.mjs';\nimport './report-view.mjs';\nimport './town.mjs';\nimport './foo.mjs';\n`;
  const 셸1 = 셸(['createWorldAccount']);
  const 공 = 새공개본(t, {
    'world/index.html': `<script type="module" src="/world/app-shell.mjs?v=${sha12(글(셸1))}"></script>\n`,
    'world/app-shell.mjs': 셸1,
    'world/world-account.bundle.mjs': 묶음(['createWorldAccount', 'loadWorldConfig']),
    'world/tutor-selection-sync.mjs': 'export function restoreTutorSelection(a) { return a; }\n',
    'world/town.mjs': "import {loadWorldConfig} from './world-account.bundle.mjs';\n",
    // 아무 파일도 부르지 않는 옛 모듈(루트 app.js 꼴) — 그 ③은 알림만
    'world/old-root.mjs': "import {loadWorldConfig} from './world-account.bundle.mjs';\n",
    'world/badges.mjs': 'export function legacyBadge() {}\nexport function badge() {}\n',
    'world/old-panel.mjs': "import {legacyBadge} from './badges.mjs';\nexport const panel = 1;\n",
    'world/legacy-util.mjs': 'export const util = 1;\n',
    'world/foo.mjs': "import {util} from './legacy-util.mjs';\n",
    'world/report.mjs': 'export const scoreRun = 1;\n',
    'world/report-view.mjs': "import { scoreRun } from './report.mjs?v=runner-20261014';\n",
  });
  // 손님 체험(10-19) 꼴: 새 셸이 묶음의 새 이름을 부르고, 배지에서 옛 이름을 빼며 패널은 그 이름을 그만 부른다
  const 빌드 = (덧) => 공.로컬(`빌드-${crypto.randomBytes(3).toString('hex')}`, {
    'world/app-shell.mjs': 셸(['createWorldAccount', 'createGuestTrials']),
    'world/world-account.bundle.mjs': 묶음(['createGuestTrials', 'createWorldAccount', 'loadWorldConfig']),
    'world/tutor-selection-sync.mjs': 'export function restoreTutorSelection(a, b = {}) { return [a, b]; }\n',
    'world/badges.mjs': 'export function badge() {}\n',
    'world/old-panel.mjs': "import {badge} from './badges.mjs';\nexport const panel = 2;\n",
    'world/report.mjs': 'export const scoreRun = 1, newStat = 2;\n',
    'world/report-view.mjs': "import { scoreRun, newStat } from './report.mjs?v=runner-20261014';\n",
    // 새 파일은 도구가 ?v=를 갈지 않는다 — 공개본과 같은 주소라 캐시의 옛 report.mjs를 받을 수 있다(①)
    'world/report-card.mjs': "import { newStat } from './report.mjs?v=runner-20261014';\n",
    ...덧,
  });
  const 항목 = ['world/app-shell.mjs', 'world/world-account.bundle.mjs', 'world/tutor-selection-sync.mjs', 'world/badges.mjs', 'world/old-panel.mjs', 'world/report.mjs', 'world/report-view.mjs', 'world/report-card.mjs'];

  // ③: 안 바뀌는 town.mjs가 부르는 이름을 묶음에서 빼고, foo.mjs가 부르는 모듈을 지운다 → 걸림(아무도 안 부르는 old-root.mjs는 알림)
  const 나쁜 = 빌드({ 'world/world-account.bundle.mjs': 묶음(['createGuestTrials', 'createWorldAccount']) });
  const 걸린 = await 도구.올리기(공.옵션({ 원본: 나쁜, 항목, 지움: ['world/legacy-util.mjs'] }));
  assert.equal(걸린.결과, '걸림');
  assert.deepEqual(걸린.엇갈림.셈, { '①': 2, '②': 1, '③': 3 });
  assert.deepEqual(짝글들(걸린.엇갈림).filter((x) => x.startsWith('③')), [
    '③ world/foo.mjs → world/legacy-util.mjs: (모듈)',
    '③ world/old-root.mjs → world/world-account.bundle.mjs: loadWorldConfig',
    '③ world/town.mjs → world/world-account.bundle.mjs: loadWorldConfig',
  ]);
  const import걸림 = 걸린.걸림.filter((x) => x.검사 === 'import 이름');
  assert.deepEqual(import걸림.map((x) => x.경로), ['world/foo.mjs', 'world/town.mjs']);
  assert.match(import걸림[1].이유, /--허용 world\/town\.mjs$/);
  assert.ok(걸린.알림.some((x) => x.경로 === 'world/old-root.mjs' && /안 쓰는 옛 모듈/.test(x.이유)));
  assert.equal(걸린.엇갈림.나눔, null);
  const 대상허용 = await 도구.올리기(공.옵션({ 원본: 나쁜, 항목, 지움: ['world/legacy-util.mjs'], 허용: ['world/world-account.bundle.mjs', 'world/legacy-util.mjs'] }));
  assert.equal(대상허용.결과, '걸림', '③은 부르는 쪽 경로로만 넘긴다(대상 경로 허용은 그 파일의 다른 검사까지 끄므로)');
  const 넘김 = await 도구.올리기(공.옵션({ 원본: 나쁜, 항목, 지움: ['world/legacy-util.mjs'], 허용: ['world/town.mjs', 'world/foo.mjs'] }));
  assert.equal(넘김.결과, '미리 보기', '사람이 본 ③은 --허용으로 넘긴다');
  assert.equal(넘김.알림.filter((x) => x.검사 === 'import 이름' && /--허용으로 넘김/.test(x.이유)).length, 2);

  // ①·②만: 1단계 = 새 이름을 내보내는 묶음·report + 옛 이름을 그만 부르는 패널. report-view는 도구가 갈아 끼운 ?v= 새 주소로 불러
  // ①이 아니고, 새 파일 report-card는 공개본과 같은 주소로 불러 ①이다.
  // 이 미리 보기는 명령줄 --json으로 받는다(결과가 JSON에도 그대로 들어간다).
  const 좋은 = 빌드({});
  const argv = ['올리기', '--원본', 좋은, ...항목];
  const 찍힘 = [];
  const 원래 = console.log;
  console.log = (s) => 찍힘.push(String(s));
  try {
    assert.equal(await 도구.main([...argv, '--사본', 공.사본, '--원격주소', 공.원격주소, '--json']), 0);
  } finally {
    console.log = 원래;
  }
  const r = JSON.parse(찍힘.join('\n'));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  assert.deepEqual(짝글들(r.엇갈림), [
    '① world/app-shell.mjs → world/world-account.bundle.mjs: createGuestTrials',
    '① world/report-card.mjs → world/report.mjs: newStat',
    '② world/old-panel.mjs(옛) → world/badges.mjs: legacyBadge',
  ]);
  assert.equal(r.엇갈림.새주소, 1);
  assert.deepEqual(r.엇갈림.나눔['1단계'], ['world/old-panel.mjs', 'world/report.mjs', 'world/world-account.bundle.mjs']);
  assert.ok(['world/app-shell.mjs', 'world/badges.mjs', 'world/index.html', 'world/report-card.mjs'].every((p) => r.엇갈림.나눔['2단계'].includes(p)));
  const 글줄 = 속.올리기글(r, argv);
  assert.match(글줄, /import 이름\(캐시 10분\) — ① 2짝 · ② 1짝 · ③ 0짝/);
  assert.match(글줄, /--만 world\/old-panel\.mjs --만 world\/report\.mjs --만 world\/world-account\.bundle\.mjs\n/);
  assert.match(글줄, /한 번에 올리려면\(위 import ①·② 영향과 최종 후보 검수를 확인한 뒤/);
  // 1단계 명령은 미리 보기다 — 받은 명령의 --실행·--계획·메시지는 빼고, 미리 보기가 아닌 결과에는 나눔을 안 보인다
  const 실행글 = 속.올리기글(r, [...argv, '-m', '한 번에', '--실행', '--계획', '0123456789ab', '--json']);
  const 단계줄 = 실행글.split('\n').find((l) => l.includes('--만 world/old-panel.mjs'));
  assert.ok(단계줄 && !/--실행|--계획|-m |--json/.test(단계줄), 단계줄);
  assert.doesNotMatch(속.올리기글({ ...r, 결과: '올림', 커밋: '0'.repeat(40) }, argv), /나눠 올린다/);

  // 1단계(--만)는 엇갈림 0(report를 부르는 report-view는 ?v=만 따라 바뀐다) — 올리고 나면 원래 명령의 남은 2단계도 0
  const 일 = await 도구.올리기(공.옵션({ 원본: 좋은, 항목, 만: r.엇갈림.나눔['1단계'] }));
  assert.deepEqual(종류들(일), { 'world/old-panel.mjs': '바꿈', 'world/report.mjs': '바꿈', 'world/report-view.mjs': '토큰', 'world/world-account.bundle.mjs': '바꿈' });
  assert.deepEqual(일.엇갈림.셈, { '①': 0, '②': 0, '③': 0 });
  await assert.rejects(도구.올리기(공.옵션({ 원본: 좋은, 항목, 만: ['world/town.mjs'] })), /--만 world\/town\.mjs/);
  const 올림 = await 도구.올리기(공.옵션({ 원본: 좋은, 항목, 만: r.엇갈림.나눔['1단계'], 실행: true, 계획: 일.계획, 메시지: '1단계', 기다림: 0.01, 간격: 0.1 }));
  assert.match(올림.결과, /^올림/);
  const 이 = await 도구.올리기(공.옵션({ 원본: 좋은, 항목 }));
  assert.deepEqual([이.엇갈림.셈, 이.엇갈림.나눔], [{ '①': 0, '②': 0, '③': 0 }, null], '1단계가 공개본에 있으면 2단계는 엇갈림이 없다');
  assert.ok(!이.항목.some((x) => x.경로 === 'world/world-account.bundle.mjs'));
});

test('import 이름 엇갈림 0: 10-20 화면 언어 1판처럼 새 모듈을 더하고 묶음 내보내기만 늘리면 한 번에 올린다(주석·글 속 import는 세지 않는다)', async (t) => {
  const 묶음 = (덧 = '') => `function createWorldAccount() {}\nfunction loadWorldConfig() {}\n${덧}var export_worldLearning = 1;\nexport {\n  ${덧 ? 'createDeviceRecordsOffer,\n  ' : ''}createWorldAccount,\n  loadWorldConfig,\n  export_worldLearning as worldLearning\n};\n`;
  const 공 = 새공개본(t, {
    'world/index.html': '<script type="module" src="./app-shell.mjs?v=1a2b3c4d5e6f"></script>\n',
    'world/app-shell.mjs': "import {createWorldAccount, loadWorldConfig} from './world-account.bundle.mjs';\nimport {createLifeExperience} from './life-ui.mjs';\n",
    'world/world-account.bundle.mjs': 묶음(),
    'world/life-ui.mjs': "import {PACKS} from './life-content.mjs';\nexport function createLifeExperience() { return PACKS; }\n",
    'world/life-content.mjs': 'export const PACKS = [], LESSONS = [];\n',
    'world/hangul-stage/app.mjs': "import * as audio from './audio.mjs';\nimport { SONGS } from './songs.mjs';\n",
    'world/hangul-stage/audio.mjs': 'export function play() {}\n',
    'world/hangul-stage/songs.mjs': 'export const SONGS = [];\n',
  });
  const 로컬 = 공.로컬('빌드', {
    'world/brand-opening/world-strings.mjs': 'export default { ko: {}, en: {}, mn: {} };\n',
    'world/brand-opening/world-lang.mjs': "import STRINGS from './world-strings.mjs';\nexport const LANGS = ['ko', 'en', 'mn'];\nexport function t(k) { return STRINGS.ko[k] ?? k; }\nexport const tMessage = (k) => t(k);\n",
    'world/app-shell.mjs': [
      "import {createWorldAccount, loadWorldConfig, worldLearning} from './world-account.bundle.mjs';",
      "import {createLifeExperience} from './life-ui.mjs';",
      "import {t} from './brand-opening/world-lang.mjs';",
      "// import {ghost} from './world-account.bundle.mjs'; — 주석 속 import는 부르는 것이 아니다",
      "const 안내 = \"import {ghost2} from './world-account.bundle.mjs'\";",
      '',
    ].join('\n'),
    'world/world-account.bundle.mjs': 묶음('function createDeviceRecordsOffer() {}\n'),
    'world/life-ui.mjs': "import {PACKS, LESSONS} from './life-content.mjs';\nimport {t as tr, tMessage} from './brand-opening/world-lang.mjs';\nexport function createLifeExperience() { return [PACKS, LESSONS, tr, tMessage]; }\n",
    'world/hangul-stage/lang.mjs': "export { t, LANGS } from '../brand-opening/world-lang.mjs';\nexport const currentLang = () => 'ko';\n",
    'world/hangul-stage/app.mjs': "import * as audio from './audio.mjs';\nimport { SONGS } from './songs.mjs';\nimport { t as tr, currentLang } from './lang.mjs';\n",
  });
  const 항목 = ['world/brand-opening/world-strings.mjs', 'world/brand-opening/world-lang.mjs', 'world/app-shell.mjs', 'world/world-account.bundle.mjs', 'world/life-ui.mjs', 'world/hangul-stage/lang.mjs', 'world/hangul-stage/app.mjs'];
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  assert.deepEqual([r.엇갈림.셈, r.엇갈림.짝, r.엇갈림.나눔, r.엇갈림.모듈.바뀐], [{ '①': 0, '②': 0, '③': 0 }, [], null, 7]);
  const 글줄 = 속.올리기글(r, ['올리기']);
  assert.match(글줄, /import 이름\(캐시 10분\) — ① 0짝 · ② 0짝 · ③ 0짝 · 바뀐 모듈 7개/);
  assert.match(글줄, /\n검사와 최종 후보 검수를 마친 뒤 올리기:/);
  assert.doesNotMatch(글줄, /나눠 올린다/);
});

// ── 실행 ────────────────────────────────────────────────────────────────────

test('새 탭 로그인 복구의 직접 승인은 계획 번호가 같아도 다른 바이트와 점검 생략을 거절한다', () => {
  const 후보 = { 계획: '6ad1aeff7057', 공개전점검: { 결과: '통과' }, 항목: [
    { 경로: 'account/dist/platform.js', 종류: '바꿈', 모드: '100644', 버퍼: Buffer.from('다른 파일') },
  ] };
  const 승인 = 원도구._시험.포털복귀승인;
  assert.match(승인(후보, {}).사유[0], /승인과 다르다/);
  assert.equal(승인({ ...후보, 계획: '5bab6c45a6f8' }, {}).통과, false);
  assert.equal(승인({ ...후보, 계획: 'e6e520999c5e' }, {}).통과, false);
  assert.equal(승인({ ...후보, 계획: 'c03a9548f182' }, {}).통과, false);
  assert.equal(승인({ ...후보, 공개전점검: { 결과: '건너뜀' } }, {}).통과, false);
  assert.equal(승인(후보, { 원격주소: 'file:///tmp/repo' }).통과, false);
});

test('검수 관문: 미검수 미리보기는 되고 실행은 ID 없이 원격 변경 전에 멈춘다', async t => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 입력 = 공.옵션({ 원본: 공.로컬('build', { 'a.txt': '새\n' }), 항목: ['a.txt'] });
  const 미리 = await 원도구.올리기(입력);
  assert.equal(미리.결과, '미리 보기');
  await assert.rejects(원도구.올리기({ ...입력, 실행: true, 계획: 미리.계획, 메시지: 'x' }), /--검수/);
  const 없음 = await 원도구.올리기({ ...입력, 실행: true, 계획: 미리.계획, 메시지: 'x', 검수: path.join(공.뿌리, '없는검수') });
  assert.equal(없음.결과, '멈춤');
  assert.equal(공.머리(), 공.바탕);
});

test('검수 관문: 고객 index.html을 내부라고 적어 검수를 생략할 수 없고 정상 화면 증거는 반영한다', async t => {
  const 공 = 새공개본(t, { 'index.html': '<main>시작</main>\n' });
  const 새 = '<main><h1>학습 시작</h1><a href="/join/">가입하고 계속</a></main>\n';
  const 후보 = 공.후보폴더();
  const 입력 = 공.옵션({ 원본: 공.로컬('build', { 'index.html': 새 }), 항목: ['index.html'], 후보폴더: 후보 });
  const 미리 = await 원도구.올리기(입력);
  const { 준비하기, 검수확인 } = await import(require('node:url').pathToFileURL(path.join(REPO, 'tools/검수묶음.mjs')));
  const 내부 = path.join(공.뿌리, 'internal-review');
  await 준비하기({ 이름: 'internal-review', 저장소: 공.작업, 바탕: 공.바탕, 배포후보: 후보, 폴더: 내부,
    종류: '화면', 예외: '내부', 대상: 'index.html', 사유: '운영 확인' });
  assert.equal(검수확인(내부, { 저장소: 공.작업 }).통과, true, '내부 도구용 공통 후검수 정책 자체는 유지한다');
  const 실행 = { ...입력, 실행: true, 계획: 미리.계획, 메시지: 'Publish learning entry' };
  const 막힘 = await 원도구.올리기({ ...실행, 검수: 내부 });
  assert.equal(막힘.결과, '멈춤');
  assert.match(막힘.이유, /synk\.im 공개 후보에는 내부 예외/);
  assert.equal(공.머리(), 공.바탕, '검수자 응답 없는 내부 표기로는 공개 저장소를 바꾸지 않는다');
  const 정상 = await 검수증거({ 저장소: 공.작업, 바탕: 공.바탕, 배포후보: 후보, 폴더: path.join(공.뿌리, 'screen-review') });
  const 반영 = await 원도구.올리기({ ...실행, 검수: 정상, 받기: async () => ({ 상태: 200, 버퍼: Buffer.from(새), 머리: '' }) });
  assert.equal(반영.결과, '올림', '실제 Argon→Fable 응답 schema와 입력 증명을 갖춘 정상 경로는 통과한다');
  assert.equal(공.파일('index.html').toString(), 새);
});

test('PC 백엔드 검수는 계산 원천과 앞 동결본을 묶고 공개 전 실제 전체 해시를 확인한다', async t => {
  const dir = '.github/desktop-preview/unified/', spec = dir + 'release-input.json', name = 'src/blake2b.cjs';
  const published = dir + 'source/' + name, old = 'module.exports = 1;\n', next = 'module.exports = 2;\n';
  const definition = (v, bytes) => ({
    schemaVersion: 1, product: 'platform', channel: 'preview', version: '0.5.' + v, releaseId: 'platform-preview-0.5.' + v,
    buildId: '20261129.' + v, manifestUrl: 'https://example.invalid/preview.json',
    sourceFiles: [{ path: name, bytes: Buffer.byteLength(bytes), sha256: sha(bytes) }],
    sourceHash: sha(Buffer.concat([Buffer.from(name + '\0' + Buffer.byteLength(bytes) + '\0'), Buffer.from(bytes)])),
  });
  const 공 = 새공개본(t, { [spec]: JSON.stringify(definition(1, old)), [published]: old, ['desktop/' + name]: old });
  쓰기(공.작업, 'desktop/' + name, next);
  for (const wrongHash of [true, false]) {
    const contract = definition(2, next);
    if (wrongHash) contract.sourceHash = '0'.repeat(64);
    const 폴더 = path.join(공.뿌리, 'candidate-' + wrongHash);
    const 입력 = 공.옵션({ 원본: 공.로컬('input-' + wrongHash, { [spec]: JSON.stringify(contract), [published]: next }), 항목: [spec, published], 후보폴더: 폴더 });
    const 미리 = await 원도구.올리기(입력);
    assert.equal(미리.결과, '미리 보기');
    await assert.rejects(검수증거({ 저장소: 공.작업, 바탕: 공.바탕, 배포후보: 폴더, 폴더: path.join(공.뿌리, 'screen-' + wrongHash), 검수종류: '화면' }), /PC 백엔드 공개는 현재 일반 백엔드 검수/);
    const 검수 = await 검수증거({ 저장소: 공.작업, 바탕: 공.바탕, 배포후보: 폴더, 폴더: path.join(공.뿌리, 'review-' + wrongHash), 검수종류: '백엔드' });
    if (wrongHash) {
      const 결과 = await 원도구.올리기({ ...입력, 검수, 실행: true, 계획: 미리.계획, 메시지: 'PC backend component' });
      assert.equal(결과.결과, '멈춤');
      assert.match(결과.이유, /PC 최종 공개 원천 전체 해시/);
      assert.equal(공.머리(), 공.바탕);
    } else {
      const license = 'src/native/solio-install-blake2b-LICENSE.txt', notice = 'MIT\n', publicLicense = dir + 'source/' + license;
      쓰기(공.작업, 'desktop/' + license, notice);
      const amended = structuredClone(contract);
      amended.sourceFiles.push({ path: license, bytes: notice.length, sha256: sha(notice) });
      amended.sourceHash = sha(Buffer.from(name + '\0' + next.length + '\0' + next + license + '\0' + notice.length + '\0' + notice));
      const 새폴더 = path.join(공.뿌리, 'amended-candidate');
      const 고침 = 공.옵션({ 원본: 공.로컬('amended-input', { [spec]: JSON.stringify(amended), [published]: next, [publicLicense]: notice }),
        항목: [spec, published, publicLicense], 후보폴더: 새폴더 });
      // 먼저 미리 본 대상과 같은 앞 공개본이 필요하므로 새로 공개하기 전 다시 검수한다.
      const 새계획 = await 원도구.올리기(고침);
      const 다시 = await 다시증거({ 앞: 검수, 저장소: 공.작업, 배포후보: 새폴더, 폴더: path.join(공.뿌리, 'review-amended') });
      const 반영 = await 원도구.올리기({ ...고침, 검수: 다시, 실행: true, 계획: 새계획.계획, 메시지: 'Include the reviewed notice' });
      assert.equal(반영.결과, '올림', 반영.이유);
      assert.equal(반영.검수.정책.PC백엔드, true);
      assert.equal(공.파일(published).toString(), next);
      assert.equal(공.파일(publicLicense).toString(), notice);
    }
  }
});

test('검수 관문: 검수한 소스 변경과 새 계획의 후보 바이트 변경을 각각 막는다', async t => {
  const 공 = 새공개본(t, { 'source.txt': '원천 옛\n', 'a.txt': '옛\n' });
  쓰기(공.작업, 'source.txt', '검수할 원천\n');
  const 빌드 = 공.로컬('build', { 'a.txt': '새\n' });
  const 후보 = 공.후보폴더();
  const 입력 = 공.옵션({ 원본: 빌드, 항목: ['a.txt'], 후보폴더: 후보 });
  const 미리 = await 원도구.올리기(입력);
  const 검수 = await 검수증거({ 저장소: 공.작업, 바탕: 공.바탕, 배포후보: 후보, 폴더: path.join(공.뿌리, 'review') });
  쓰기(공.작업, 'source.txt', '검수 뒤 소스 변경\n');
  const 소스 = await 원도구.올리기({ ...입력, 실행: true, 계획: 미리.계획, 메시지: 'x', 검수 });
  assert.equal(소스.결과, '멈춤');
  쓰기(공.작업, 'source.txt', '검수할 원천\n');
  쓰기(빌드, 'a.txt', '다른 최종 바이트\n');
  const 새계획 = await 원도구.올리기({ ...입력, 후보폴더: undefined });
  const 다름 = await 원도구.올리기({ ...입력, 실행: true, 계획: 새계획.계획, 메시지: 'x', 검수 });
  assert.equal(다름.결과, '멈춤');
  assert.match(다름.이유, /최종 바이트/);
  assert.equal(공.머리(), 공.바탕);
});

test('검수 관문: 검수 뒤 고친 후보는 바뀐 diff만 다시 본 사슬의 끝 후보로 올리고, 끝 후보와 다른 바이트는 막는다', async t => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 빌드 = 공.로컬('build', { 'a.txt': '새\n' });
  const 후보 = 공.후보폴더();
  const 입력 = 공.옵션({ 원본: 빌드, 항목: ['a.txt'], 후보폴더: 후보 });
  await 원도구.올리기(입력);
  const 검수 = await 검수증거({ 저장소: 공.작업, 바탕: 공.바탕, 배포후보: 후보, 폴더: path.join(공.뿌리, 'review') });
  쓰기(빌드, 'a.txt', '새 고침\n');
  const 후보2 = 공.후보폴더();
  const 새계획 = await 원도구.올리기({ ...입력, 후보폴더: 후보2 });
  const 실행 = { ...입력, 실행: true, 계획: 새계획.계획, 메시지: 'Publish fix', 받기: async () => ({ 상태: 200, 버퍼: Buffer.from('새 고침\n'), 머리: '' }) };
  const 막힘 = await 원도구.올리기({ ...실행, 검수 });
  assert.equal(막힘.결과, '멈춤');
  assert.match(막힘.이유, /최종 바이트.*바뀐 부분만 다시 검수한다: .*다시 <새 이름> --앞 review --배포후보/);
  const 다시 = await 다시증거({ 앞: 검수, 저장소: 공.작업, 배포후보: 후보2, 폴더: path.join(공.뿌리, 'review-2') });
  // 사슬 끝 후보와 다른 바이트(그새 빌드가 또 바뀜)는 막는다
  쓰기(빌드, 'a.txt', '또 고침\n');
  const 또계획 = await 원도구.올리기({ ...입력, 후보폴더: undefined });
  const 다름 = await 원도구.올리기({ ...실행, 계획: 또계획.계획, 검수: 다시 });
  assert.equal(다름.결과, '멈춤'); assert.match(다름.이유, /사슬 끝 review-2.*최종 바이트/);
  쓰기(빌드, 'a.txt', '새 고침\n');
  const 올림 = await 원도구.올리기({ ...실행, 검수: 다시 });
  assert.equal(올림.결과, '올림', 올림.이유);
  assert.deepEqual(올림.검수.사슬, ['review', 'review-2']);
  assert.equal(공.파일('a.txt').toString(), '새 고침\n');
});

test('검수 관문: 검수가 견준 앞 공개본이 지금 공개본의 그 판이 아니면(꾸밈·되돌리기) 올리지 않고, 공개본이 다른 파일로 움직인 것은 잇는다', async t => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n', 'b.txt': '다른 파일\n' });
  const 빌드 = 공.로컬('build', { 'a.txt': '새\n' });
  const 후보 = 공.후보폴더();
  const 입력 = 공.옵션({ 원본: 빌드, 항목: ['a.txt'], 후보폴더: 후보 });
  const 미리 = await 원도구.올리기(입력);
  const 실행 = { ...입력, 실행: true, 계획: 미리.계획, 메시지: 'Publish', 받기: async () => ({ 상태: 200, 버퍼: Buffer.from('새\n'), 머리: '' }) };
  const 진짜 = await 검수증거({ 저장소: 공.작업, 바탕: 공.바탕, 배포후보: 후보, 폴더: path.join(공.뿌리, 'real') });

  // .앞판과 후보.json을 함께 고쳐 후보 바이트를 앞 판처럼 꾸미면 검수 묶음에는 달라진 곳이 없다고 나온다 — 공개 커밋과 대조해 막는다
  const 기록파일 = path.join(후보, '후보.json'), 기록 = JSON.parse(fs.readFileSync(기록파일, 'utf8')), 옛번호 = 기록.앞판['a.txt'];
  쓰기(후보, '.앞판/a.txt', '새\n');
  fs.writeFileSync(기록파일, JSON.stringify({ ...기록, 앞판: { 'a.txt': 블롭id(글('새\n')) } }));
  const 꾸밈 = await 검수증거({ 저장소: 공.작업, 바탕: 공.바탕, 배포후보: 후보, 폴더: path.join(공.뿌리, 'forged') });
  const 막힘 = await 원도구.올리기({ ...실행, 검수: 꾸밈 });
  assert.equal(막힘.결과, '멈춤');
  assert.match(막힘.이유, /검수가 견준 앞 공개본이 지금 공개본과 다르다: a\.txt/);
  assert.equal(공.머리(), 공.바탕);

  쓰기(후보, '.앞판/a.txt', '옛\n');
  fs.writeFileSync(기록파일, JSON.stringify({ ...기록, 앞판: { 'a.txt': 옛번호 } }));

  // 진짜 앞 판이면 그사이 다른 파일이 공개돼도 올라간다
  공.올림({ 'b.txt': '남의 공개\n' });
  const 새계획 = await 원도구.올리기({ ...입력, 후보폴더: undefined });
  const 올림 = await 원도구.올리기({ ...실행, 계획: 새계획.계획, 검수: 진짜 });
  assert.equal(올림.결과, '올림', 올림.이유);
  assert.equal(공.파일('a.txt').toString(), '새\n');

  // 되돌리기: 옛 커밋의 판을 앞 판으로 대고 그사이 바뀐 공개본을 옛 바이트로 되돌리는 후보는, 검수 diff가 비어도 지금 공개본과 견줘 막는다
  const 옛커밋 = 공.머리();
  공.올림({ 'a.txt': '남이 다시 고침\n' });
  const 되돌림빌드 = 공.로컬('rollback', { 'a.txt': '새\n' });
  const 되돌림후보 = 공.후보폴더();
  const 되돌림입력 = 공.옵션({ 원본: 되돌림빌드, 항목: ['a.txt'], 후보폴더: 되돌림후보 });
  const 되돌림미리 = await 원도구.올리기(되돌림입력);
  const 되기록파일 = path.join(되돌림후보, '후보.json'), 되기록 = JSON.parse(fs.readFileSync(되기록파일, 'utf8'));
  쓰기(되돌림후보, '.앞판/a.txt', '새\n');
  fs.writeFileSync(되기록파일, JSON.stringify({ ...되기록, 위: 옛커밋, 앞판: { 'a.txt': 블롭id(글('새\n')) } }));
  const 되검수 = await 검수증거({ 저장소: 공.작업, 바탕: 공.바탕, 배포후보: 되돌림후보, 폴더: path.join(공.뿌리, 'rollback-review') });
  const 되막힘 = await 원도구.올리기({ ...되돌림입력, 실행: true, 계획: 되돌림미리.계획, 메시지: 'Rollback', 검수: 되검수, 받기: async () => ({ 상태: 200, 버퍼: Buffer.from('새\n'), 머리: '' }) });
  assert.equal(되막힘.결과, '멈춤');
  assert.match(되막힘.이유, /검수가 견준 앞 공개본이 지금 공개본과 다르다: a\.txt/);
  assert.equal(공.파일('a.txt').toString(), '남이 다시 고침\n');
});

test('검수 관문: 시험 실행 표지로 지은 생성물 검수는 표지가 켜져 있든 꺼져 있든 공개를 통과하지 못한다. 생성물 검수의 증명에도 앞 공개본 판이 실린다(검수 생성물 칸 · 설계 주인 11-21 · 11-22)', async t => {
  const 공 = 새공개본(t, { 'gen.txt': '머리\n가운데\nv1\n' });
  // 생성물 칸은 허용 목록의 명세에만 쓴다(설계 주인 11-22) — 합성 명세를 쓰는 이 시험만 node 시험 실행의 표지로 묶음을 건너뛴다.
  process.env.SYNK_생성물_시험 = '1';
  t.after(() => { delete process.env.SYNK_생성물_시험; });
  // 원천 저장소: 바탕은 지금 라이브 판(셋째 줄 v1)을, 원천은 후보(셋째 줄 v2)를 짓는다 — 바탕 재현이 같아 생성물은 본문 대신 원천 차이로 검수된다
  const 원천 = path.join(공.뿌리, 'source');
  const sg = (...a) => execFileSync('git', ['-C', 원천, '-c', 'core.autocrlf=false', '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  fs.mkdirSync(원천);
  sg('init', '-q', '-b', 'main');
  쓰기(원천, 'tools/build.mjs', "import fs from 'node:fs';fs.mkdirSync('.tmp/out',{recursive:true});fs.writeFileSync('.tmp/out/gen.txt','머리\\n가운데\\n'+fs.readFileSync('src/v.txt','utf8'));\n");
  쓰기(원천, 'src/v.txt', 'v1\n');
  sg('add', '-A'); sg('commit', '-q', '-m', 'base');
  const 바탕커밋 = sg('rev-parse', 'HEAD').trim();
  쓰기(원천, 'src/v.txt', 'v2\n');
  sg('commit', '-q', '-am', 'v2');
  const 원천커밋 = sg('rev-parse', 'HEAD').trim();
  const 명세 = path.join(공.뿌리, 'gen-spec.json');
  fs.writeFileSync(명세, JSON.stringify({ 판: 1, 원천저장소: 원천, 원천: 원천커밋, 꺼냄: ['src', 'tools'], 빌더: [['tools/build.mjs']],
    항목: [{ 경로: 'gen.txt', 만든곳: '.tmp/out/gen.txt', 바탕: 바탕커밋, 원천경로: ['src'] }] }));
  const 기준 = 공.로컬('base', { 'gen.txt': '머리\n가운데\nv1\n' });
  const 빌드 = 공.로컬('build', { 'gen.txt': '머리\n가운데\nv2\n' });
  const 후보 = 공.후보폴더();
  const 입력 = 공.옵션({ 원본: 빌드, 기준폴더: 기준, 항목: ['gen.txt'], 후보폴더: 후보 });
  await 원도구.올리기(입력);
  const 검수 = path.join(공.뿌리, 'gen-review');
  // 시험 표지로 지은 검수는 증거를 다 지은 뒤 마지막 확인이 그 표시 하나로 막는다(설계 주인 11-22). 증거 도우미가 그 사유 하나로만 실패하는지 본다.
  await assert.rejects(검수증거({ 저장소: 공.작업, 바탕: 공.바탕, 배포후보: 후보, 폴더: 검수, 생성물: 명세 }), e => {
    const 사유 = e.message.replace(/^시험 검수 증거 생성 실패: /, '').split(' / ');
    assert.match(e.message, /^시험 검수 증거 생성 실패: /);
    assert.equal(사유.length, 1, `막는 사유는 「허용 목록 건너뜀」 표시 하나뿐이다: ${e.message}`);
    assert.match(사유[0], /「허용 목록 건너뜀」 표시가 있다/);
    return true;
  });
  const 목록 = JSON.parse(fs.readFileSync(path.join(검수, '묶음.json'), 'utf8'));
  assert.equal(목록.증명.생성물.항목[0].바탕재현, true, '바탕 재현이 같은 생성물');
  assert.equal(목록.증명.생성물.허용목록건너뜀, true, '시험 표지로 지은 증명에는 「허용 목록 건너뜀」 표시가 남는다');
  // 공개는 라이브가 검수 뒤 움직였는지 이 판으로 본다(앞 시험이 그 멈춤을 본다). 시험 표지로 지은 생성물 검수는 확인이 먼저 막아 그 멈춤까지 가지 않는다.
  assert.equal(목록.증명.후보앞판?.항목?.['gen.txt'], 블롭id(글('머리\n가운데\nv1\n')), '생성물 검수의 증명에도 앞 공개본 판이 실린다');
  // 검수 뒤 남이 생성물의 첫 줄을 고쳐 올린다 — 글이었다면 셋째 줄 고침과 깨끗이 합쳐지는 자리다
  공.올림({ 'gen.txt': '남이 고친 머리\n가운데\nv1\n' });
  const 새계획 = await 원도구.올리기({ ...입력, 후보폴더: undefined });
  const 막힘 = await 원도구.올리기({ ...입력, 후보폴더: undefined, 실행: true, 계획: 새계획.계획, 메시지: 'Publish generated', 검수,
    받기: async () => ({ 상태: 200, 버퍼: Buffer.from('남이 고친 머리\n가운데\nv2\n'), 머리: '' }) });
  assert.equal(막힘.결과, '멈춤');
  assert.match(막힘.이유, /「허용 목록 건너뜀」 표시가 있다/, '표지가 켜져 있어도 시험 환경에서 지은 검수는 공개를 통과하지 못한다');
  delete process.env.SYNK_생성물_시험;
  const 끈뒤 = await 원도구.올리기({ ...입력, 후보폴더: undefined, 실행: true, 계획: 새계획.계획, 메시지: 'Publish generated', 검수,
    받기: async () => ({ 상태: 200, 버퍼: Buffer.from('남이 고친 머리\n가운데\nv2\n'), 머리: '' }) });
  assert.equal(끈뒤.결과, '멈춤');
  assert.match(끈뒤.이유, /「허용 목록 건너뜀」 표시가 있다/, '표지가 꺼져 있어도 막는다');
  assert.equal(공.파일('gen.txt').toString(), '남이 고친 머리\n가운데\nv1\n', '아무것도 올리지 않았다');
});

test('검수 관문: 자동 토큰 파일·삭제·모드를 포함한 최종 후보 전체가 검수에 있어야 한다', async t => {
  const 공 = 새공개본(t, { 'app.css': 'a{}\n', 'index.html': '<link href="app.css?v=1111">\n', 'gone.txt': '없앨 것\n' });
  const 후보 = 공.후보폴더();
  const 입력 = 공.옵션({ 원본: 공.로컬('build', { 'app.css': 'a{color:red}\n' }), 항목: ['app.css'], 지움: ['gone.txt'], 후보폴더: 후보 });
  const 미리 = await 원도구.올리기(입력);
  const manifest = JSON.parse(fs.readFileSync(path.join(후보, '후보.json')));
  assert.equal(manifest.종류, 'synk.im');
  assert.deepEqual(manifest.항목.find(x => x.경로 === 'gone.txt'), { 경로: 'gone.txt', 종류: '지움', sha256: null, 모드: null });
  assert.equal(manifest.항목.find(x => x.경로 === 'index.html').모드, '100644');
  // 불완전한 후보를 검수한 경우: 검수 자체가 정상 완료돼도 실제 공개 범위와 다르다.
  manifest.항목 = manifest.항목.filter(x => x.경로 !== 'index.html');
  fs.writeFileSync(path.join(후보, '후보.json'), JSON.stringify(manifest));
  const 검수 = await 검수증거({ 저장소: 공.작업, 바탕: 공.바탕, 배포후보: 후보, 폴더: path.join(공.뿌리, 'review') });
  const r = await 원도구.올리기({ ...입력, 실행: true, 계획: 미리.계획, 메시지: 'x', 검수 });
  assert.equal(r.결과, '멈춤');
  assert.match(r.이유, /최종 바이트/);
  assert.equal(공.머리(), 공.바탕);
});

test('--실행: 계획이 같을 때만 별도 인덱스로 커밋·push하고, 공개 주소 바이트와 배포 점검까지 본다', async (t) => {
  const 옛 = 'a{}\n';
  const 공 = 새공개본(t, { 'app.css': 옛, 'index.html': `<link rel="stylesheet" href="/app.css?v=${sha12(글(옛))}">\n`, 'gone.txt': '지울 파일\n' });
  const 서버 = await 공개서버(t);
  const 새 = 'a{color:blue}\n';
  const 로컬 = 공.로컬('빌드', { 'app.css': 새 });
  const 입력 = { 원본: 로컬, 항목: ['app.css'], 지움: ['gone.txt'] };
  const 미리 = await 도구.올리기(공.옵션(입력));
  assert.equal(미리.결과, '미리 보기');

  const 틀린계획 = await 도구.올리기(공.옵션({ ...입력, 실행: true, 계획: '000000000000', 메시지: 'x' }));
  assert.equal(틀린계획.결과, '멈춤');
  assert.match(틀린계획.이유, /계획이 미리 보기와 다르다/);
  assert.equal(공.머리(), 공.바탕);

  // Pages가 새 판을 내준다고 치고, 배포 점검은 origin 머리의 실행이 통과한다
  서버.파일.set('app.css', 글(새));
  서버.파일.set('index.html', 글(`<link rel="stylesheet" href="/app.css?v=${sha12(글(새))}">\n`));
  const gh = 가짜gh(() => [{ databaseId: 41, headSha: 공.머리(), status: 'completed', conclusion: 'success', createdAt: '2026-10-19T00:00:00Z', url: 'u', attempt: 1 }]);
  const r = await 도구.올리기(공.옵션({ ...입력, 실행: true, 계획: 미리.계획, 메시지: 'Publish app.css\n\nSource: 시험', 주소: 서버.주소, 기다림: 0.1, 간격: 0.2, 점검안함: false, gh }));
  assert.equal(r.결과, '올림', JSON.stringify(r.확인));
  assert.equal(공.머리(), r.커밋);
  assert.equal(r.원격머리, r.커밋);
  assert.equal(공.og('rev-parse', `${r.커밋}^`).toString().trim(), 공.바탕, '부모는 미리 보기 때의 공개본');
  assert.equal(공.og('log', '-1', '--format=%an <%ae>|%s', r.커밋).toString().trim(), 'yuho <301381929+unmet23-lab@users.noreply.github.com>|Publish app.css');
  const 바뀜 = 공.og('diff-tree', '-r', '--no-renames', '--name-status', `${r.커밋}^`, r.커밋).toString().trim().split('\n').sort();
  assert.deepEqual(바뀜, ['D\tgone.txt', 'M\tapp.css', 'M\tindex.html']);
  assert.deepEqual({ 통과: r.확인.대조.통과, 같음: r.확인.대조.같음, 전체: r.확인.대조.전체 }, { 통과: true, 같음: 3, 전체: 3 }, '지운 파일은 404로 확인');
  assert.equal(r.확인.점검.결과, '통과');
  assert.equal(r.확인.점검.실행, 41);
});

test('--실행: 그사이 남이 다른 파일을 올렸으면 새 판 위에, 내 경로를 고쳤으면 멈춘다', async (t) => {
  const 공 = 새공개본(t, { 'mine.txt': '1\n', 'other.txt': 'o\n' });
  const 로컬 = 공.로컬('빌드', { 'mine.txt': '2\n' });
  const 입력 = { 원본: 로컬, 항목: ['mine.txt'], 메시지: 'Publish mine' };
  const 미리 = await 도구.올리기(공.옵션(입력));
  const 남 = 공.올림({ 'other.txt': 'o2\n' });
  const r = await 도구.올리기(공.옵션({ ...입력, 실행: true, 계획: 미리.계획, 기다림: 0.01, 간격: 0.1 }));
  assert.match(r.결과, /^올림/);
  assert.equal(공.og('rev-parse', `${r.커밋}^`).toString().trim(), 남, '새 공개본 위에 얹는다');
  assert.equal(공.파일('other.txt').toString(), 'o2\n', '남의 변경을 지키고');
  assert.equal(공.파일('mine.txt').toString(), '2\n');

  const 로컬2 = 공.로컬('빌드2', { 'mine.txt': '3\n' });
  const 미리2 = await 도구.올리기(공.옵션({ 원본: 로컬2, 항목: ['mine.txt'] }));
  공.올림({ 'mine.txt': '남이 같은 파일을 고침\n' });
  const 머리 = 공.머리();
  const 멈춤 = await 도구.올리기(공.옵션({ 원본: 로컬2, 항목: ['mine.txt'], 실행: true, 계획: 미리2.계획, 메시지: 'x' }));
  assert.equal(멈춤.결과, '멈춤');
  assert.match(멈춤.이유, /계획이 미리 보기와 다르다/);
  assert.equal(공.머리(), 머리, '아무것도 올리지 않았다');
});

test('push 경합: 커밋을 만든 뒤 남이 먼저 올리면 거절을 받고 새 판 위에서 다시 만든다', async (t) => {
  const 공 = 새공개본(t, { 'mine.txt': '1\n', 'other.txt': 'o\n' });
  const 로컬 = 공.로컬('빌드', { 'mine.txt': '2\n' });
  const 미리 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['mine.txt'] }));
  let 남 = null;
  const r = await 도구.올리기(공.옵션({
    원본: 로컬, 항목: ['mine.txt'], 실행: true, 계획: 미리.계획, 메시지: 'Publish mine', 기다림: 0.01, 간격: 0.1,
    _밀기전: () => { if (!남) 남 = 공.올림({ 'other.txt': '경합\n' }); },
  }));
  assert.match(r.결과, /^올림/);
  assert.equal(r.다시한수, 1);
  assert.equal(공.og('rev-parse', `${r.커밋}^`).toString().trim(), 남);
  assert.equal(공.파일('other.txt').toString(), '경합\n');
});

test('바이트 대조 실패: 공개 주소가 옛 바이트를 주면 「올림·확인 덜 됨」과 다른 파일을 알린다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n', 'b.txt': 'b\n' });
  const 서버 = await 공개서버(t);
  서버.파일.set('a.txt', 글('옛\n')); // Pages가 아직 옛 판을 내준다
  const 로컬 = 공.로컬('빌드', { 'a.txt': '새\n' });
  const 미리 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'] }));
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 실행: true, 계획: 미리.계획, 메시지: 'Publish a', 주소: 서버.주소, 기다림: 0.02, 간격: 0.3 }));
  assert.equal(r.결과, '올림·확인 덜 됨');
  assert.equal(공.머리(), r.커밋, 'push는 됐다');
  assert.equal(r.확인.대조.통과, false);
  assert.deepEqual(r.확인.대조.다름.map((x) => [x.경로, x.상태]), [['a.txt', 200]]);
  assert.match(속.올리기글(r, []), /바이트 대조 실패 0\/1[\s\S]*다름 a\.txt/);
});

test('확인: 올라간 커밋을 다시 대조하고(남의 공개도) 지운 파일은 404를 기다린다', async (t) => {
  const 공 = 새공개본(t, { 'keep.txt': 'k\n', 'gone.txt': 'g\n', 'pic.webp': Buffer.from([1, 2, 3]) });
  const 커밋 = 공.올림({ 'keep.txt': 'k2\n', 'pic.webp': Buffer.from([4, 5, 6, 7]), 'README.md': '# x\n', 'feed.xml': '---\nlayout: x\n---\n<rss/>\n' }, ['gone.txt']);
  const 서버 = await 공개서버(t);
  서버.파일.set('keep.txt', 글('k2\n'));
  서버.파일.set('pic.webp', Buffer.from([4, 5, 6, 7]));
  서버.파일.set('README.md', 글('# x\n')); // 머리말 없는 .md는 그대로 나간다
  서버.파일.set('gone.txt', 글('g\n')); // 아직 안 지워짐
  const 반쯤 = await 도구.확인(공.옵션({ 커밋, 주소: 서버.주소, 기다림: 0.01, 간격: 0.2 }));
  assert.equal(반쯤.결과, '확인 덜 됨');
  assert.deepEqual(반쯤.대조.다름.map((x) => x.경로), ['gone.txt']);
  assert.deepEqual(반쯤.빠짐.map((x) => x.경로), ['feed.xml'], 'Jekyll 머리말 파일만 뺀다');
  서버.파일.delete('gone.txt');
  const 됨 = await 도구.확인(공.옵션({ 커밋, 주소: 서버.주소, 기다림: 0.01, 간격: 0.2 }));
  assert.equal(됨.결과, '확인함');
  assert.equal(됨.대조.같음, 4);
  // --부터: 여러 커밋에 걸친 공개도 한 번에 본다
  const 앞 = 공.올림({ 'a.txt': 'a\n' });
  const 끝 = 공.올림({ 'b.txt': 'b\n' });
  서버.파일.set('a.txt', 글('a\n'));
  서버.파일.set('b.txt', 글('b\n'));
  const 범위 = await 도구.확인(공.옵션({ 커밋: 끝, 부터: `${앞}^`, 주소: 서버.주소, 기다림: 0.01, 간격: 0.2 }));
  assert.equal(범위.결과, '확인함');
  assert.equal(범위.대조.전체, 2);
  // 뒤 공개가 같은 파일을 다시 바꾸면 그 경로는 지금 main 판으로 대조한다(Pages는 main 머리를 내준다)
  공.올림({ 'keep.txt': 'k3 — 뒤 공개\n' });
  서버.파일.set('keep.txt', 글('k3 — 뒤 공개\n'));
  const 뒤 = await 도구.확인(공.옵션({ 커밋, 주소: 서버.주소, 기다림: 0.01, 간격: 0.2 }));
  assert.equal(뒤.결과, '확인함', JSON.stringify(뒤.대조));
  assert.deepEqual(뒤.대조.뒤바뀜, ['keep.txt']);
  assert.match(속.확인결과글(뒤), /지금 main\([0-9a-f]{7}\) 판으로 대조: keep\.txt/);
});

test('배포 점검: 앞 회차가 끝나도 내 변경을 포함한 대기 회차의 결과까지 기다리며 지정한 짧은 기한은 지킨다', async t => {
  const 앞 = 'a'.repeat(40), 내 = 'b'.repeat(40), 뒤 = 'c'.repeat(40);
  const git = { 돌리기: args => ({ status: args[0] === 'cat-file' || args.at(-1) === 뒤 ? 0 : 1 }) };
  let 시각 = Date.now();
  t.mock.method(Date, 'now', () => 시각);
  const 목록 = n => {
    시각 += 30 * 60 * 1000;
    return [
      실행(3, 뒤, n < 2 ? 'pending' : n === 2 ? 'in_progress' : 'completed', n < 3 ? '' : 'success', 1, '2026-10-19T00:02:00Z'),
      실행(2, 내, 'completed', 'cancelled', 1, '2026-10-19T00:01:00Z'),
      실행(1, 앞, n < 2 ? 'in_progress' : 'completed', n < 2 ? '' : 'success'),
    ];
  };
  const 대기 = 원도구._시험.점검기다리기;
  const 결과 = await 대기(git, 내, { gh: 가짜gh(목록), 간격ms: 1 });
  assert.deepEqual([결과.결과, 결과.실행, 결과.뒤커밋], ['통과', 3, true]);
  const 짧게 = await 대기(git, 내, { gh: 가짜gh(목록), 간격ms: 1, 기다림ms: 1000 });
  assert.deepEqual([짧게.결과, 짧게.실행], ['기다림 끝', 3]);
});

test('배포 점검: 취소된 내 실행은 뒤 커밋 실행으로, 실패는 바이트가 같을 때 한 번만 다시 돌린다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '1\n' });
  const 내커밋 = 공.올림({ 'a.txt': '2\n' }, [], '내 공개');
  const 뒤커밋 = 공.올림({ 'b.txt': 'b\n' }, [], '뒤 공개');
  const 서버 = await 공개서버(t);
  서버.파일.set('a.txt', 글('2\n'));
  // 첫 응답: 내 실행만 취소된 채 보이고 뒤 실행은 아직 없다 — 실패가 아니라 기다릴 때다
  const 취소 = 가짜gh((n) => (n === 1 ? [실행(1, 내커밋, 'completed', 'cancelled')]
    : n === 2 ? [실행(1, 내커밋, 'completed', 'cancelled'), 실행(2, 뒤커밋, 'in_progress', '', 1, '2026-10-19T00:01:00Z')]
      : [실행(1, 내커밋, 'completed', 'cancelled'), 실행(2, 뒤커밋, 'completed', 'success', 1, '2026-10-19T00:01:00Z')]));
  const a = await 도구.확인(공.옵션({ 커밋: 내커밋, 주소: 서버.주소, 기다림: 0.01, 간격: 0.05, 점검안함: false, gh: 취소 }));
  assert.equal(a.점검.결과, '통과');
  assert.equal(a.점검.실행, 2);
  assert.equal(a.점검.뒤커밋, true);

  const 다시 = 가짜gh((n) => (n === 1 ? [실행(5, 내커밋, 'completed', 'failure', 1)]
    : n === 2 ? [실행(5, 내커밋, 'completed', 'failure', 1)] // 다시 돌린 직전: 아직 옛 시도가 보인다
      : n === 3 ? [실행(5, 내커밋, 'in_progress', '', 2)]
        : [실행(5, 내커밋, 'completed', 'success', 2)]));
  const b = await 도구.확인(공.옵션({ 커밋: 내커밋, 주소: 서버.주소, 기다림: 0.01, 점검기다림: 0.2, 간격: 0.05, 점검안함: false, 재실행: true, gh: 다시 }));
  assert.equal(b.점검.결과, '통과', JSON.stringify(b.점검));
  assert.equal(b.점검.재실행, 5);
  assert.equal(다시.부름.filter((x) => x.startsWith('run rerun')).length, 1);

  const 실패 = 가짜gh(() => [실행(9, 내커밋, 'completed', 'failure', 1)]);
  const c = await 도구.확인(공.옵션({ 커밋: 내커밋, 주소: 서버.주소, 기다림: 0.01, 간격: 0.05, 점검안함: false, gh: 실패 }));
  assert.equal(c.결과, '확인 덜 됨');
  assert.equal(c.점검.결과, '실패');
  assert.deepEqual(c.점검.실패단계, ['점검']);
  assert.equal(실패.부름.filter((x) => x.startsWith('run rerun')).length, 0, '--재실행 없이는 다시 돌리지 않는다');
});

// ── Pages 배포 유실(11-10) ─────────────────────────────────────────────────

const 옛판 = async () => ({ 상태: 200, 버퍼: 글('옛\n'), 머리: '' }); // 사라진 배포 — 공개 주소는 앞 판 그대로
const 유실옵션 = (덧) => ({ 기다림: 0.01, 간격: 0.05, 살핌기다림: 0.01, 다시걸기안함: false, ...덧 });

test('Pages 유실(11-10): deploy 로그 꼴 — 빈칸(첫 시도 · 다시 건 회차) · 멈춤 · 겹침 · 성공 · 취소를 가르고, --다시걸기안함이면 Pages를 보지 않는다', async (t) => {
  const 꼴 = 속.배포로그꼴;
  assert.equal(꼴(배포로그.빈칸), '빈칸', '시간 초과 직전의 빈칸 한 줄로 유실을 안다');
  assert.equal(꼴(배포로그.빈칸다시), '빈칸');
  assert.equal(꼴(배포로그.빈칸.replace(/\n/g, '\r\n')), '빈칸', 'CRLF 로그도 같다');
  assert.equal(꼴(배포로그.멈춤), '멈춤', 'syncing_files만 되풀이한 시간 초과는 멈춤');
  assert.equal(꼴(배포로그.겹침), '겹침');
  assert.equal(꼴(배포로그.성공), '성공');
  assert.equal(꼴(배포로그.취소), '취소');
  assert.equal(꼴(''), '모름');
  assert.equal(꼴(로그줄('Current status: syncing_files', 'Current status: syncing_files_more')), '모름', '값이 있는 상태 줄은 빈칸이 아니다');
  assert.equal(도구.인자읽기(['확인', 'abc1234', '--다시걸기안함']).다시걸기안함, true);
  assert.equal(도구.인자읽기(['확인', 'abc1234']).다시걸기안함, undefined);
  // --유실간격(11-11): 분, 0이면 연달아 유실에도 바로 건다. 안 주면 도구 기본(15분)
  assert.equal(도구.인자읽기(['확인', 'abc1234', '--유실간격', '0']).유실간격, 0);
  assert.equal(도구.인자읽기(['올리기', 'a.txt', '--유실간격', '7.5']).유실간격, 7.5);
  assert.equal(도구.인자읽기(['확인', 'abc1234']).유실간격, undefined);
  for (const 값 of ['-1', '십오']) assert.throws(() => 도구.인자읽기(['확인', 'abc1234', '--유실간격', 값]), /--유실간격는 0 이상 숫자다/, 값);

  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 커밋 = 공.올림({ 'a.txt': '새\n' });
  const gh = 가짜gh(() => [], { 페이지: () => [실행(71, 커밋, 'completed', 'failure')], 작업: () => 페이지작업(71, 'failure'), 로그: { 711: 배포로그.빈칸 } });
  const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기: 옛판, 다시걸기안함: true, gh })));
  assert.equal(r.결과, '확인 덜 됨');
  assert.equal(공.머리(), 커밋, '걸지 않는다');
  assert.equal(r.배포, undefined);
  assert.deepEqual(gh.부름, [], 'Pages 실행도 보지 않는다');
});

test('Pages 유실(11-10): 확인이 이미 끝난 빈칸 꼴을 보면 대조 전에 내용이 같은 빈 커밋 하나를 강제 없이 올리고, 새 배포로 대조 · 배포 점검을 마친다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 커밋 = 공.올림({ 'a.txt': '새\n' }, [], '내 공개');
  const 다시건 = () => 공.머리() !== 커밋;
  // 빈 커밋의 배포가 나가야 새 판이 뜬다. 배포 점검은 내 커밋 회차가 반영을 못 봐 실패, 빈 커밋 회차가 통과
  const 받기 = async () => ({ 상태: 200, 버퍼: 글(다시건() ? '새\n' : '옛\n'), 머리: '' });
  const gh = 가짜gh(
    () => [실행(91, 커밋, 'completed', 'failure'), ...(다시건() ? [실행(92, 공.머리(), 'completed', 'success', 1, '2026-11-10T00:30:00Z')] : [])],
    { 페이지: () => [실행(71, 커밋, 'completed', 'failure')], 작업: (id) => (id === 71 ? 페이지작업(71, 'failure') : null), 로그: { 711: 배포로그.빈칸 } });
  const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, 점검안함: false, gh })));
  assert.equal(r.결과, '확인함', JSON.stringify(r.배포));
  const 빈 = 공.머리();
  assert.notEqual(빈, 커밋);
  assert.equal(r.배포.다시건커밋, 빈);
  assert.equal(공.og('rev-parse', `${빈}^`).toString().trim(), 커밋, '부모는 배포를 잃은 커밋(빨리 감기 push)');
  assert.equal(공.og('rev-parse', `${빈}^{tree}`).toString().trim(), 공.og('rev-parse', `${커밋}^{tree}`).toString().trim(), '트리가 같다 — 내용은 그대로');
  assert.equal(공.og('rev-list', '--count', `${커밋}..main`).toString().trim(), '1', '빈 커밋은 하나');
  assert.equal(공.og('log', '-1', '--format=%an <%ae>|%s', 빈).toString().trim(),
    `yuho <301381929+unmet23-lab@users.noreply.github.com>|Pages 다시 걸기 — ${커밋.slice(0, 7)} 배포 유실`);
  assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 && s.다시걸기.결과]), [['대조 전', '빈칸', 71, '올림']]);
  assert.equal(r.대조.통과, true);
  assert.deepEqual([r.점검.결과, r.점검.실행, r.점검.뒤커밋], ['통과', 92, true], '빈 커밋 회차의 배포 점검이 내 커밋을 품는다');
  const 글줄 = 속.확인결과글(r);
  assert.match(글줄, /Pages 실행 71\([0-9a-f]{7}\) 배포 유실 — syncing_files 뒤 상태가 빈칸/);
  assert.match(글줄, new RegExp(`빈 커밋 ${빈.slice(0, 7)}「Pages 다시 걸기 — ${커밋.slice(0, 7)} 배포 유실」을 main에 올려 새 배포를 걸었다`));
});

test('Pages 유실(11-10): 올리기 뒤 대조가 시간을 넘기고 deploy가 빈칸 꼴로 끝났으면 빈 커밋 하나로 새 배포를 걸고 대조 · 배포 점검을 잇는다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 로컬 = 공.로컬('빌드', { 'a.txt': '새\n' });
  const 미리 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'] }));
  const 다시건 = () => /^Pages 다시 걸기/.test(공.og('log', '-1', '--format=%s', 'main').toString());
  const 내것 = () => 공.og('rev-parse', 다시건() ? 'main^' : 'main').toString().trim();
  const 받기 = async () => ({ 상태: 200, 버퍼: 글(다시건() ? '새\n' : '옛\n'), 머리: '' });
  const gh = 가짜gh(
    () => [실행(91, 내것(), 'completed', 'failure'), ...(다시건() ? [실행(92, 공.머리(), 'completed', 'success', 1, '2026-11-10T00:30:00Z')] : [])],
    { 페이지: () => [실행(81, 내것(), 'completed', 'failure'), ...(다시건() ? [실행(82, 공.머리(), 'in_progress', '', 1, '2026-11-10T00:30:00Z')] : [])],
      작업: (id) => (id === 81 ? 페이지작업(81, 'failure') : null), 로그: { 811: 배포로그.빈칸 } });
  const r = await 도구.올리기(공.옵션(유실옵션({ 원본: 로컬, 항목: ['a.txt'], 실행: true, 계획: 미리.계획, 메시지: 'Publish a', 받기, 점검안함: false, gh })));
  assert.equal(r.결과, '올림', JSON.stringify(r.확인));
  const 빈 = 공.머리();
  assert.equal(공.og('rev-parse', `${빈}^`).toString().trim(), r.커밋, '내 공개 커밋 위에 빈 커밋 하나');
  assert.equal(공.og('log', '-1', '--format=%s', 빈).toString().trim(), `Pages 다시 걸기 — ${r.커밋.slice(0, 7)} 배포 유실`);
  assert.equal(공.파일('a.txt').toString(), '새\n');
  assert.deepEqual(r.확인.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 && s.다시걸기.결과]), [['대조 뒤', '빈칸', 81, '올림']]);
  assert.equal(r.확인.배포.다시건커밋, 빈);
  assert.equal(r.확인.대조.통과, true);
  assert.deepEqual([r.확인.점검.결과, r.확인.점검.실행], ['통과', 92]);
  assert.match(속.올리기글(r, []), /\[올림\][\s\S]*Pages 실행 81\([0-9a-f]{7}\) 배포 유실[\s\S]*Pages 다시 걸기[\s\S]*바이트 대조 1\/1 같음[\s\S]*배포 점검 통과 — 실행 92/);
});

test('Pages 유실(11-10): 뒤 커밋이 이미 main 머리면 내 커밋 배포가 빈칸이어도 걸지 않고 그 커밋의 배포를 본다 — 그 배포가 빈칸이면 그 위에 건다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 커밋 = 공.올림({ 'a.txt': '새\n' }, [], '내 공개');
  const 뒤 = 공.올림({ 'b.txt': 'b\n' }, [], '뒤 공개');
  const 내실행 = 실행(71, 커밋, 'completed', 'failure');
  const 로그 = { 711: 배포로그.빈칸, 721: 배포로그.빈칸 };
  // 뒤 커밋의 배포가 아직 도는 중 — 끝나기를 기다리다 그대로 두고 알린다
  const 도는 = 가짜gh(() => [], { 페이지: () => [내실행, 실행(72, 뒤, 'in_progress', '', 1, '2026-11-10T00:30:00Z')],
    작업: (id) => (id === 71 ? 페이지작업(71, 'failure') : 페이지작업(72, null, 'in_progress')), 로그 });
  const a = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기: 옛판, gh: 도는 })));
  assert.equal(a.결과, '확인 덜 됨');
  assert.equal(공.머리(), 뒤, '빈 커밋을 올리지 않았다');
  assert.deepEqual(a.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.커밋]), [['대조 뒤', '도는 중', 72, 뒤]]);
  assert.ok(!도는.부름.some((x) => x.includes('actions/jobs/711/logs')), '내 커밋의 지난 실행은 보지 않는다 — Pages는 main 머리를 내준다');
  assert.match(속.확인결과글(a), /Pages 실행 72\([0-9a-f]{7}\) 아직 도는 중/);
  // 뒤 커밋의 배포가 대조보다 늦게 성공으로 끝났다 — 기다렸다가 대조만 다시 해 닫는다(빈 커밋 없음).
  // 살핌기다림은 넉넉히 1분: 끝남은 시간이 아니라 Pages 목록을 네 번째 부를 때 오는데, 바쁜 PC에서는 한 번 살피기(fetch · merge-base)가
  // 몇 초씩 걸려 3초 한도로는 첫 관찰에서 「도는 중」으로 끝났다(11-10 1,073초 회차). 빠른 PC에서는 네 번째 부름에서 바로 끝난다.
  let 끝남 = false;
  const 늦은 = 가짜gh(() => [], {
    페이지: (n) => { if (n >= 4) 끝남 = true; return [내실행, 끝남 ? 실행(72, 뒤, 'completed', 'success', 1, '2026-11-10T00:30:00Z') : 실행(72, 뒤, 'in_progress', '', 1, '2026-11-10T00:30:00Z')]; },
    작업: () => 페이지작업(72, null, 'in_progress'), 로그 });
  const 늦게 = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기: async () => ({ 상태: 200, 버퍼: 글(끝남 ? '새\n' : '옛\n'), 머리: '' }), 살핌기다림: 1, gh: 늦은 })));
  assert.equal(늦게.결과, '확인함', JSON.stringify(늦게.배포));
  assert.equal(공.머리(), 뒤);
  assert.deepEqual(늦게.배포.기록.map((s) => [s.꼴, s.실행, s.다시대조, typeof s.기다린초]), [['성공', 72, true, 'number']]);
  // 뒤 커밋의 배포가 이미 성공으로 끝났는데 바이트가 다르다 — 걸지 않고, 짧게 한 번만 다시 대조한 뒤 같은 실행은 다시 적지 않는다
  const 성공 = 가짜gh(() => [], { 페이지: () => [내실행, 실행(72, 뒤, 'completed', 'success', 1, '2026-11-10T00:30:00Z')], 작업: () => 페이지작업(71, 'failure'), 로그 });
  const b = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기: 옛판, gh: 성공 })));
  assert.equal(b.결과, '확인 덜 됨');
  assert.equal(공.머리(), 뒤);
  assert.deepEqual(b.배포.기록.map((s) => [s.꼴, s.실행, s.기다린초, s.다시대조]), [['성공', 72, undefined, true]]);
  assert.match(속.확인결과글(b), /Pages 실행 72\([0-9a-f]{7}\) 배포 성공 — 바이트를 짧게 다시 대조했다\(그래도 다르면 까닭은 Pages 밖/);
  // 뒤 커밋의 배포도 빈칸으로 사라졌다 — main 머리인 그 커밋 위에 건다(같은 규칙)
  const 빈칸 = 가짜gh(() => [], { 페이지: () => [내실행, 실행(72, 뒤, 'completed', 'failure', 1, '2026-11-10T00:30:00Z')], 작업: (id) => 페이지작업(id, 'failure'), 로그 });
  const c = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기: 옛판, gh: 빈칸 })));
  assert.equal(c.배포.기록[0].실행, 72);
  assert.equal(공.og('rev-parse', 'main^').toString().trim(), 뒤, '빈 커밋은 뒤 커밋 위에');
  assert.equal(공.og('log', '-1', '--format=%s', 'main').toString().trim(), `Pages 다시 걸기 — ${뒤.slice(0, 7)} 배포 유실`);
});

test('Pages 유실(11-10 · 11-11): 겹침 · 러너 줄 · 취소에는 빈 커밋을 걸지 않고 알리기만 한다 — 실행을 다시 돌리지도 않는다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 경우 = [
    ['겹침', (c) => 실행(61, c, 'completed', 'failure'), () => 페이지작업(61, 'failure'), { 611: 배포로그.겹침 },
      /Pages 실행 61\([0-9a-f]{7}\) 배포 겹침\(in progress deployment\) — 빈 커밋은 걸지 않는다\. 앞 배포가 끝난 뒤: gh run rerun 61 -R unmet23-lab\/synk-policy --failed/],
    ['러너 줄', (c) => 실행(63, c, 'queued', ''), () => [{ id: 630, name: 'build', status: 'queued', conclusion: null }], {},
      /Pages 실행 63\([0-9a-f]{7}\) 아직 러너를 못 잡았다 — 빈 커밋은 걸지 않는다/],
    ['취소', (c) => 실행(64, c, 'completed', 'cancelled'), () => 페이지작업(64, 'cancelled'), { 641: 배포로그.취소 },
      /Pages 실행 64\([0-9a-f]{7}\) 배포 취소 — 빈칸 · 시간 초과 없이 취소됐다\(뒤 push · 손으로 취소\)/],
  ];
  for (const [꼴, 실행값, 작업, 로그, 글꼴] of 경우) {
    const 커밋 = 공.올림({ 'a.txt': `${꼴}\n` }, [], 꼴);
    const gh = 가짜gh(() => [], { 페이지: () => [실행값(커밋)], 작업, 로그 });
    const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기: 옛판, gh })));
    assert.equal(r.결과, '확인 덜 됨', 꼴);
    assert.equal(공.머리(), 커밋, `${꼴}: 빈 커밋을 걸지 않는다`);
    assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.다시걸기]), [['대조 뒤', 꼴, undefined]], 꼴);
    assert.equal(r.배포.다시건커밋, null, 꼴);
    assert.equal(gh.부름.filter((x) => x.startsWith('run rerun')).length, 0, `${꼴}: 도구가 실행을 다시 돌리지 않는다`);
    assert.match(속.확인결과글(r), 글꼴);
  }
});

test('Pages 유실(11-11): 멈춤 꼴로 끝난 첫 시도에도 빈 커밋 「… 배포 멈춤」을 건다 — 확인은 대조 전에, 올리기는 대조 뒤에, 같은 실행은 다시 돌리지 않는다', async (t) => {
  // 확인: 이미 멈춤으로 끝난 실행(11-10 밤 fa8a5e6 첫 시도 꼴) — 기다리지 않고 바로 건다
  {
    const 공 = 새공개본(t, { 'a.txt': '옛\n' });
    const 커밋 = 공.올림({ 'a.txt': '새\n' }, [], '내 공개');
    const 다시건 = () => 공.머리() !== 커밋;
    const 받기 = async () => ({ 상태: 200, 버퍼: 글(다시건() ? '새\n' : '옛\n'), 머리: '' });
    const 잔 = [];
    const gh = 가짜gh(
      () => [실행(91, 커밋, 'completed', 'failure'), ...(다시건() ? [실행(92, 공.머리(), 'completed', 'success', 1, '2026-11-10T00:30:00Z')] : [])],
      { 페이지: () => [실행(62, 커밋, 'completed', 'failure')], 작업: (id) => (id === 62 ? 페이지작업(62, 'failure') : null), 로그: { 621: 배포로그.멈춤 } });
    const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, 점검안함: false, gh, _잠깐: async (ms) => { 잔.push(ms); } })));
    assert.equal(r.결과, '확인함', JSON.stringify(r.배포));
    const 빈 = 공.머리();
    assert.equal(공.og('rev-parse', `${빈}^`).toString().trim(), 커밋, '부모는 배포가 멈춘 커밋(빨리 감기 push)');
    assert.equal(공.og('rev-parse', `${빈}^{tree}`).toString().trim(), 공.og('rev-parse', `${커밋}^{tree}`).toString().trim(), '트리가 같다');
    assert.equal(공.og('rev-list', '--count', `${커밋}..main`).toString().trim(), '1', '빈 커밋은 하나');
    assert.equal(공.og('log', '-1', '--format=%an <%ae>|%s', 빈).toString().trim(),
      `yuho <301381929+unmet23-lab@users.noreply.github.com>|Pages 다시 걸기 — ${커밋.slice(0, 7)} 배포 멈춤`);
    const 본문 = 공.og('log', '-1', '--format=%b', 빈).toString();
    assert.match(본문, new RegExp(`실행 62이 ${커밋}의 배포를 내보내지 못했다\\(빈칸 없이 syncing_files · updating_pages에서 시간 초과 — GitHub 쪽 멈춤, deploy가 그 배포를 스스로 취소했다\\)`));
    assert.match(본문, /같은 실행을 다시 돌리는 대신 내용이 같은 빈 커밋으로 새 배포를 건다\(강제 없는 push/);
    assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 && s.다시걸기.결과, s.기다림]), [['대조 전', '멈춤', 62, '올림', undefined]]);
    assert.deepEqual(잔, [], '첫 유실은 간격을 기다리지 않는다');
    assert.equal(gh.부름.filter((x) => x.startsWith('run rerun')).length, 0, '같은 실행을 다시 돌리지 않는다');
    assert.deepEqual([r.점검.결과, r.점검.실행, r.점검.뒤커밋], ['통과', 92, true], '빈 커밋 회차의 배포 점검이 내 커밋을 품는다');
    const 글줄 = 속.확인결과글(r);
    assert.match(글줄, /Pages 실행 62\([0-9a-f]{7}\) 배포 멈춤 — 빈칸 없이 syncing_files · updating_pages에서 10분\(deploy가 그 배포를 스스로 취소했다\)/);
    assert.match(글줄, new RegExp(`빈 커밋 ${빈.slice(0, 7)}「Pages 다시 걸기 — ${커밋.slice(0, 7)} 배포 멈춤」을 main에 올려 새 배포를 걸었다`));
    assert.doesNotMatch(글줄, /gh run rerun/, '멈춤 줄은 손으로 다시 돌리라고 안내하지 않는다');
  }
  // 올리기: 대조가 시간을 넘긴 뒤 deploy가 멈춤으로 끝난 것을 본다
  {
    const 공 = 새공개본(t, { 'a.txt': '옛\n' });
    const 로컬 = 공.로컬('빌드', { 'a.txt': '새\n' });
    const 미리 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'] }));
    const 다시건 = () => /^Pages 다시 걸기/.test(공.og('log', '-1', '--format=%s', 'main').toString());
    const 내것 = () => 공.og('rev-parse', 다시건() ? 'main^' : 'main').toString().trim();
    const 받기 = async () => ({ 상태: 200, 버퍼: 글(다시건() ? '새\n' : '옛\n'), 머리: '' });
    const gh = 가짜gh(
      () => [실행(91, 내것(), 'completed', 'failure'), ...(다시건() ? [실행(92, 공.머리(), 'completed', 'success', 1, '2026-11-10T00:30:00Z')] : [])],
      { 페이지: () => [실행(81, 내것(), 'completed', 'failure'), ...(다시건() ? [실행(82, 공.머리(), 'in_progress', '', 1, '2026-11-10T00:30:00Z')] : [])],
        작업: (id) => (id === 81 ? 페이지작업(81, 'failure') : null), 로그: { 811: 배포로그.멈춤 } });
    const r = await 도구.올리기(공.옵션(유실옵션({ 원본: 로컬, 항목: ['a.txt'], 실행: true, 계획: 미리.계획, 메시지: 'Publish a', 받기, 점검안함: false, gh })));
    assert.equal(r.결과, '올림', JSON.stringify(r.확인));
    const 빈 = 공.머리();
    assert.equal(공.og('rev-parse', `${빈}^`).toString().trim(), r.커밋, '내 공개 커밋 위에 빈 커밋 하나');
    assert.equal(공.og('log', '-1', '--format=%s', 빈).toString().trim(), `Pages 다시 걸기 — ${r.커밋.slice(0, 7)} 배포 멈춤`);
    assert.deepEqual(r.확인.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 && s.다시걸기.결과, s.기다림]), [['대조 뒤', '멈춤', 81, '올림', undefined]]);
    assert.equal(r.확인.배포.다시건커밋, 빈);
    assert.equal(r.확인.대조.통과, true);
    assert.deepEqual([r.확인.점검.결과, r.확인.점검.실행], ['통과', 92]);
    assert.equal(gh.부름.filter((x) => x.startsWith('run rerun')).length, 0);
    assert.match(속.올리기글(r, []), /\[올림\][\s\S]*Pages 실행 81\([0-9a-f]{7}\) 배포 멈춤[\s\S]*Pages 다시 걸기[\s\S]*바이트 대조 1\/1 같음[\s\S]*배포 점검 통과 — 실행 92/);
  }
});

test('Pages 유실(11-10 · 11-11): 다시 건 빈 커밋의 배포도 나가지 않으면 그 호출은 더 걸지 않고(한 번 부를 때 한 번), 이어서 부른 확인이 그 유실이 끝난 뒤 15분을 채우고 한 번 더 건다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 커밋 = 공.올림({ 'a.txt': '새\n' }, [], '내 공개');
  // 11-10 밤과 같은 꼴: 내 커밋은 빈칸 → 바로 건 빈 커밋은 멈춤(23:11:30 KST에 끝남) → 15분 뒤 그 위에 한 번 더 건 것이 나간다
  const 뒤커밋 = () => 공.og('rev-list', '--reverse', `${커밋}..main`).toString().trim().split('\n').filter(Boolean);
  const 페이지 = () => {
    const [빈1, 빈2] = 뒤커밋();
    return [실행(71, 커밋, 'completed', 'failure'),
      ...(빈1 ? [실행(72, 빈1, 'completed', 'failure', 1, '2026-11-10T14:00:00Z')] : []),
      ...(빈2 ? [실행(73, 빈2, 'completed', 'success', 1, '2026-11-10T14:27:00Z')] : [])];
  };
  const 작업 = (id) => 페이지작업(id, 'failure').map((j) => (id === 72 && j.name === 'deploy' ? { ...j, completed_at: '2026-11-10T14:11:30Z' } : j));
  const 받기 = async () => ({ 상태: 200, 버퍼: 글(뒤커밋().length > 1 ? '새\n' : '옛\n'), 머리: '' });
  const gh = 가짜gh(() => [], { 페이지, 작업, 로그: { 711: 배포로그.빈칸, 721: 배포로그.멈춤 } });
  const 잔 = [];
  let 시계 = Date.parse('2026-11-10T14:12:00Z');
  const 가짜시계 = { _지금: () => 시계, _잠깐: async (ms) => { 잔.push(ms); 시계 += ms; } };

  const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, gh, ...가짜시계 })));
  assert.equal(r.결과, '확인 덜 됨');
  assert.equal(뒤커밋().length, 1, '빈 커밋은 하나뿐');
  const [빈1] = 뒤커밋();
  assert.deepEqual(잔, [], '첫 유실은 기다리지 않고 건다');
  assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 ? s.다시걸기.결과 : null, Boolean(s.더안함)]),
    [['대조 전', '빈칸', 71, '올림', false], ['다시 건 뒤', '멈춤', 72, null, true]]);
  assert.match(속.확인결과글(r), new RegExp('다시 건 배포도 나가지 않았다 — 한 번 부를 때 한 번만 건다\\. 이어서 다시 부르면 도구가 이 유실이 끝난 뒤 15분을 채우고 한 번 더 건다'
    + `\\(그사이 다른 공개가 올라가면 그 커밋의 배포를 본다\\): node tools/공개\\.js 확인 ${커밋.slice(0, 7)}`));
  // --유실간격 0으로 돌린 호출의 안내는 「바로」다
  assert.match(속.배포살핌글({ 커밋, 유실간격분: 0, 기록: [{ 꼴: '빈칸', 커밋: 빈1, 실행: 72, 더안함: true }] }).join('\n'), /이어서 다시 부르면 바로 한 번 더 건다/);

  // 안내대로 이어서 부른다(같은 커밋) — 머리가 「Pages 다시 걸기」 빈 커밋이라 연달아 유실: 멈춤이 끝난 14:11:30Z + 15분 = 14:26:30Z까지 기다린다
  const r2 = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, gh, ...가짜시계 })));
  assert.equal(r2.결과, '확인함', JSON.stringify(r2.배포));
  assert.deepEqual(잔, [870000], '지금(14:12:00Z)부터 14:26:30Z까지 870초 한 번');
  assert.equal(뒤커밋().length, 2, '빈 커밋이 하나 더');
  const 빈2 = 공.머리();
  assert.equal(공.og('rev-parse', `${빈2}^`).toString().trim(), 빈1, '둘째 빈 커밋은 첫 빈 커밋 위에');
  assert.equal(공.og('log', '-1', '--format=%s', 빈2).toString().trim(), `Pages 다시 걸기 — ${빈1.slice(0, 7)} 배포 멈춤`);
  assert.deepEqual(r2.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 && s.다시걸기.결과, s.기다림]),
    [['대조 전', '멈춤', 72, '올림', { 까지: '2026-11-10T14:26:30.000Z', 초: 870, 분: 15 }]]);
  assert.equal(r2.배포.다시건커밋, 빈2);
  assert.equal(r2.대조.통과, true);
  const 글줄 = 속.확인결과글(r2);
  assert.match(글줄, /Pages 실행 72\([0-9a-f]{7}\) 배포 멈춤 —[^\n]*\n  연달아 유실\(다시 건 배포까지 나가지 않았다\) — 바로 걸지 않고 이 유실이 끝난 뒤 15분이 되는 11-10 23:26 KST까지 870초 기다렸다\n  빈 커밋 [0-9a-f]{7}「Pages 다시 걸기 — [0-9a-f]{7} 배포 멈춤」/);
  assert.equal(gh.부름.filter((x) => x.startsWith('run rerun')).length, 0, '어느 호출도 실행을 다시 돌리지 않는다');
});

test('Pages 유실(11-11): 연달아 유실의 간격은 그 유실이 끝난 때부터 잰다 — 이미 지났으면 바로, 끝난 때를 모르거나 시계가 어긋나면 간격만큼만, --유실간격 0이면 바로', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 커밋 = 공.올림({ 'a.txt': '새\n' }, [], '내 공개');
  // 앞 호출(또는 다른 세션)이 건 빈 커밋이 머리 — 그 배포도 빈칸으로 사라졌다. 경우마다 도구가 건 빈 커밋이 다음 경우의 머리가 된다
  공.올림({}, [], `Pages 다시 걸기 — ${커밋.slice(0, 7)} 배포 유실`);
  const 지금 = Date.parse('2026-11-10T14:12:00Z');
  const 분 = 60 * 1000;
  const 경우 = [
    // [이름, deploy 작업이 끝난 때, --유실간격(분), 기다린 ms(null = 안 기다림)]
    ['끝난 지 30초', '2026-11-10T14:11:30Z', undefined, 14.5 * 분],
    ['끝난 지 20분(간격이 이미 지남)', '2026-11-10T13:52:00Z', undefined, null],
    ['끝난 때 모름', null, undefined, 15 * 분],
    ['끝난 때가 앞날(시계 어긋남)', '2026-11-10T14:30:00Z', undefined, 15 * 분],
    ['--유실간격 5', '2026-11-10T14:11:30Z', 5, 4.5 * 분],
    ['--유실간격 0', '2026-11-10T14:11:30Z', 0, null],
  ];
  let 번호 = 70;
  for (const [이름, 끝난때, 유실간격, 기다린] of 경우) {
    const 위 = 공.머리();
    const 이실행 = ++번호;
    const 잔 = [];
    let 시계 = 지금;
    const gh = 가짜gh(() => [], {
      페이지: () => [실행(이실행, 위, 'completed', 'failure')],
      작업: () => 페이지작업(이실행, 'failure').map((j) => (끝난때 && j.name === 'deploy' ? { ...j, completed_at: 끝난때 } : j)),
      로그: { [이실행 * 10 + 1]: 배포로그.빈칸 } });
    const 받기 = async () => ({ 상태: 200, 버퍼: 글(공.머리() === 위 ? '옛\n' : '새\n'), 머리: '' });
    const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, gh, 유실간격, _지금: () => 시계, _잠깐: async (ms) => { 잔.push(ms); 시계 += ms; } })));
    assert.equal(r.결과, '확인함', `${이름}: ${JSON.stringify(r.배포)}`);
    assert.deepEqual(잔, 기다린 == null ? [] : [기다린], 이름);
    const 빈 = 공.머리();
    assert.equal(공.og('rev-parse', `${빈}^`).toString().trim(), 위, `${이름}: 사라진 배포의 커밋 위에 빈 커밋 하나`);
    assert.equal(공.og('log', '-1', '--format=%s', 빈).toString().trim(), `Pages 다시 걸기 — ${위.slice(0, 7)} 배포 유실`, 이름);
    const 간격분 = 유실간격 == null ? 15 : 유실간격;
    assert.equal(r.배포.유실간격분, 간격분, 이름);
    assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 && s.다시걸기.결과, s.기다림]),
      [['대조 전', '빈칸', 이실행, '올림', 기다린 == null ? undefined : { 까지: new Date(지금 + 기다린).toISOString(), 초: 기다린 / 1000, 분: 간격분 }]], 이름);
    assert.equal(/연달아 유실/.test(속.확인결과글(r)), 기다린 != null, `${이름}: 기다렸을 때만 그 줄을 적는다`);
  }
});

test('Pages 유실(11-11): 간격을 기다리는 사이 Pages가 바뀌면(누가 다시 돌림 · 남의 새 공개) 걸지 않고 그 배포를 본다 — 다시 본 것을 못 읽었으면 그대로 건다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 커밋 = 공.올림({ 'a.txt': '새\n' }, [], '내 공개');
  공.올림({}, [], `Pages 다시 걸기 — ${커밋.slice(0, 7)} 배포 유실`);
  const 지금 = () => Date.parse('2026-11-10T14:12:00Z');
  // ① 기다리는 사이 누가 그 실행을 다시 돌렸다(2번째 시도가 도는 중) — 걸지 않고, 도는 배포를 알린다
  {
    const 위 = 공.머리();
    let 돌림 = false;
    const gh = 가짜gh(() => [], {
      페이지: () => [돌림 ? 실행(75, 위, 'in_progress', '', 2) : 실행(75, 위, 'completed', 'failure')],
      작업: () => (돌림 ? 페이지작업(75, null, 'in_progress') : 페이지작업(75, 'failure')), 로그: { 751: 배포로그.멈춤 } });
    const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기: 옛판, gh, _지금: 지금, _잠깐: async () => { 돌림 = true; } })));
    assert.equal(r.결과, '확인 덜 됨');
    assert.equal(공.머리(), 위, '빈 커밋을 걸지 않는다');
    assert.equal(r.배포.다시건커밋, null);
    assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.시도, s.다시걸기 && s.다시걸기.결과]),
      [['대조 전', '멈춤', 75, 1, '안 함'], ['대조 뒤', '도는 중', 75, 2, undefined]]);
    const 글줄 = 속.확인결과글(r);
    assert.match(글줄, /연달아 유실\(다시 건 배포까지 나가지 않았다\)[^\n]*900초 기다렸다\n  빈 커밋을 걸지 않았다 — 기다리는 사이 Pages가 바뀌었다\(도는 중\) — 그 배포를 본다/);
    assert.match(글줄, /Pages 실행 75\([0-9a-f]{7} · 2번째 시도\) 아직 도는 중/);
  }
  // ② 기다린 뒤 Pages 실행 목록을 못 읽었다 — 그대로 건다(빈 커밋 걸기가 fetch로 머리를 다시 확인한다)
  {
    const 위 = 공.머리();
    let 못읽음 = false;
    const gh = 가짜gh(() => [], {
      페이지: () => { if (못읽음) { 못읽음 = false; throw Object.assign(new Error('502'), { 이유: 'gh run list 실패 — HTTP 502' }); } return [실행(76, 위, 'completed', 'failure')]; },
      작업: () => 페이지작업(76, 'failure'), 로그: { 761: 배포로그.빈칸 } });
    const 받기 = async () => ({ 상태: 200, 버퍼: 글(공.머리() === 위 ? '옛\n' : '새\n'), 머리: '' });
    const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, gh, _지금: 지금, _잠깐: async () => { 못읽음 = true; } })));
    assert.equal(r.결과, '확인함', JSON.stringify(r.배포));
    assert.equal(공.og('rev-parse', 'main^').toString().trim(), 위, '빈 커밋 하나를 걸었다');
    assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 && s.다시걸기.결과, s.기다림 && s.기다림.초]), [['대조 전', '빈칸', 76, '올림', 900]]);
  }
  // ③ 기다리는 사이 남이 새 공개를 올렸다 — 걸지 않고 그 커밋의 배포로 대조를 잇는다
  {
    const 위 = 공.머리(); // ②에서 도구가 건 빈 커밋 — 이 배포도 사라졌다
    let 남 = null;
    const gh = 가짜gh(() => [], { 페이지: () => [실행(77, 위, 'completed', 'failure')], 작업: () => 페이지작업(77, 'failure'), 로그: { 771: 배포로그.빈칸 } });
    const 받기 = async () => ({ 상태: 200, 버퍼: 글(남 ? '새\n' : '옛\n'), 머리: '' }); // 남의 커밋 배포가 내 판도 싣는다
    const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, gh, _지금: 지금, _잠깐: async () => { 남 = 공.올림({ 'b.txt': 'b\n' }, [], '남의 공개'); } })));
    assert.equal(r.결과, '확인함', JSON.stringify(r.배포));
    assert.equal(공.머리(), 남, '남의 커밋이 머리 — 빈 커밋은 없다');
    assert.equal(r.배포.다시건커밋, null);
    assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.다시걸기 && s.다시걸기.결과]), [['대조 전', '빈칸', 77, '안 함']]);
    assert.match(속.확인결과글(r), new RegExp(`빈 커밋을 걸지 않았다 — 기다리는 사이 Pages가 바뀌었다\\(main ${남.slice(0, 7)} · 실행 없음\\) — 그 배포를 본다`));
  }
});

test('Pages 유실(11-11): 손으로 다시 돌린 시도(2번째 시도)가 멈춤으로 끝나도 연달아 유실이다 — 실행이 끝난 때(updatedAt)부터 간격을 채우고 「… 배포 멈춤」으로 건다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 커밋 = 공.올림({ 'a.txt': '새\n' }, [], '내 공개');
  const 잔 = [];
  let 시계 = Date.parse('2026-11-10T14:50:00Z');
  // deploy 작업에 completed_at이 없으면 실행의 updatedAt(14:45Z)을 끝난 때로 쓴다 → 15:00Z(11-11 00:00 KST)까지 10분
  const gh = 가짜gh(() => [], { 페이지: () => [{ ...실행(62, 커밋, 'completed', 'failure', 2), updatedAt: '2026-11-10T14:45:00Z' }], 작업: () => 페이지작업(62, 'failure'), 로그: { 621: 배포로그.멈춤 } });
  const 받기 = async () => ({ 상태: 200, 버퍼: 글(공.머리() === 커밋 ? '옛\n' : '새\n'), 머리: '' });
  const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, gh, _지금: () => 시계, _잠깐: async (ms) => { 잔.push(ms); 시계 += ms; } })));
  assert.equal(r.결과, '확인함', JSON.stringify(r.배포));
  assert.deepEqual(잔, [10 * 60 * 1000]);
  assert.equal(공.og('rev-parse', 'main^').toString().trim(), 커밋);
  assert.equal(공.og('log', '-1', '--format=%s', 'main').toString().trim(), `Pages 다시 걸기 — ${커밋.slice(0, 7)} 배포 멈춤`);
  assert.deepEqual(r.배포.기록.map((s) => [s.때, s.꼴, s.실행, s.시도, s.다시걸기 && s.다시걸기.결과, s.기다림]),
    [['대조 전', '멈춤', 62, 2, '올림', { 까지: '2026-11-10T15:00:00.000Z', 초: 600, 분: 15 }]]);
  assert.match(속.확인결과글(r), /Pages 실행 62\([0-9a-f]{7} · 2번째 시도\) 배포 멈춤 —[^\n]*\n  연달아 유실\(다시 건 배포까지 나가지 않았다\) — 바로 걸지 않고 이 유실이 끝난 뒤 15분이 되는 11-11 00:00 KST까지 600초 기다렸다/);
  assert.equal(gh.부름.filter((x) => x.startsWith('run rerun')).length, 0);
});

test('Pages 유실(11-10): 빈 커밋을 올리기 직전 남이 새 커밋을 올리면 거절을 받고 걸지 않는다(강제 push 없음) — 남의 배포로 대조를 잇는다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 커밋 = 공.올림({ 'a.txt': '새\n' }, [], '내 공개');
  let 남 = null;
  const 받기 = async () => ({ 상태: 200, 버퍼: 글(남 ? '새\n' : '옛\n'), 머리: '' }); // 남의 커밋 배포가 내 판도 싣는다
  const gh = 가짜gh(() => [], { 페이지: () => [실행(71, 커밋, 'completed', 'failure')], 작업: () => 페이지작업(71, 'failure'), 로그: { 711: 배포로그.빈칸 } });
  const r = await 도구.확인(공.옵션(유실옵션({ 커밋, 받기, gh, _다시걸기전: () => { if (!남) 남 = 공.올림({ 'b.txt': 'b\n' }, [], '남의 공개'); } })));
  assert.equal(r.결과, '확인함', JSON.stringify(r.배포));
  assert.equal(공.머리(), 남, '남의 커밋이 머리 — 빈 커밋은 없다');
  assert.equal(r.배포.다시건커밋, null);
  assert.equal(r.배포.기록[0].다시걸기.결과, '남이 올림');
  assert.match(속.확인결과글(r), /빈 커밋을 걸지 않았다 — push 직전에 남이 새 커밋을 올렸다/);
});

// ── 검수(10-19 Fable)로 더한 경우 ──────────────────────────────────────────

test('미리 보기 뒤 내 로컬 파일이 바뀌면 --실행이 멈춘다(계획의 새 판이 다르다)', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '1\n' });
  const 로컬 = 공.로컬('빌드', { 'a.txt': '2\n' });
  const 미리 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'] }));
  쓰기(로컬, 'a.txt', '3 — 미리 보기 뒤에 고침\n');
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 실행: true, 계획: 미리.계획, 메시지: 'x' }));
  assert.equal(r.결과, '멈춤');
  assert.match(r.이유, /계획이 미리 보기와 다르다/);
  assert.equal(공.머리(), 공.바탕);
});

test('3방향 줄끝: 공개본이 CRLF면 합친 뒤 CRLF로 돌리고, 줄끝이 섞인 판은 LF로 맞춰 합친다', async (t) => {
  const 판 = (고침, 끝 = '\n') => `${['줄 1', '줄 2', '줄 3', '줄 4', '줄 5', '줄 6'].map((l, i) => 고침[i] ?? l).join(끝)}${끝}`;
  const 공 = 새공개본(t, { 'p.html': 판({}), 'q.html': 판({}) });
  const 기준 = 공.바탕;
  // 남이 CRLF 작업본에서 줄 2를 고쳐 올렸다(q는 한 줄만 CRLF로 섞임)
  공.올림({ 'p.html': 판({ 1: '줄 2 남' }, '\r\n'), 'q.html': `줄 1\r\n${판({ 1: '줄 2 남' }).slice('줄 1\n'.length)}` });
  const 내판 = 공.로컬('내판', { 'p.html': 판({ 4: '줄 5 나' }), 'q.html': 판({ 4: '줄 5 나' }) });
  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 내판, 항목: ['p.html', 'q.html'], 기준, 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  assert.equal(후보읽기(후보, 'p.html').toString('utf8'), 판({ 1: '줄 2 남', 4: '줄 5 나' }, '\r\n'));
  assert.equal(후보읽기(후보, 'q.html').toString('utf8'), 판({ 1: '줄 2 남', 4: '줄 5 나' }));
  assert.match(r.항목.find((x) => x.경로 === 'q.html').방법, /섞인/);
});

test('?v= 슬래시 없는 참조: 이름이 하나뿐이면 꼬리 맞춤으로 고치고, 여럿이면 고치지 않고 알린다', async (t) => {
  const 사진 = Buffer.from([1, 2, 3]);
  const 공 = 새공개본(t, {
    'world/brand-opening/assets/tutors/marin-기본.webp': 사진,
    'world/brand-opening/tutor-profiles.mjs': `export default {"기본":"marin-기본.webp?v=${sha12(사진)}","표정":"face.webp?v=${sha12(사진)}","눈":"eye.webp?v=${sha12(사진)}"};\n`,
    'world/brand-opening/app.mjs': "import 프로필 from './tutor-profiles.mjs';\n",
    'world/a/face.webp': 사진, 'world/b/face.webp': 사진,
    // 같은 이름 둘 중 하나만 토큰 해시와 맞는다 — 그쪽이 대상이다
    'world/c/eye.webp': 사진, 'world/d/eye.webp': Buffer.from([5, 5]),
  });
  const 새사진 = Buffer.from([9, 9, 9, 9]);
  const 로컬 = 공.로컬('빌드', { 'world/brand-opening/assets/tutors/marin-기본.webp': 새사진, 'world/a/face.webp': 새사진, 'world/c/eye.webp': 새사진 });
  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['world/brand-opening/assets/tutors/marin-기본.webp', 'world/a/face.webp', 'world/c/eye.webp'], 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  const 프로필 = 후보읽기(후보, 'world/brand-opening/tutor-profiles.mjs').toString('utf8');
  assert.match(프로필, new RegExp(`marin-기본\\.webp\\?v=${sha12(새사진)}`));
  assert.match(프로필, new RegExp(`eye\\.webp\\?v=${sha12(새사진)}`), '같은 이름이 여럿이어도 토큰 해시가 맞는 하나를 고른다');
  assert.match(프로필, new RegExp(`face\\.webp\\?v=${sha12(사진)}`), '어느 face.webp인지 모르면(둘 다 맞으면) 그대로 둔다');
  assert.ok(r.알림.some((x) => x.경로 === 'world/brand-opening/tutor-profiles.mjs' && /가리킬 수 있는 파일이 2개/.test(x.이유)));
});

test('지움: 밑줄 경로도 지울 수 있고, 기준 빌드와 공개본이 줄끝만 다르면 남이 바꾼 것으로 보지 않는다', async (t) => {
  const 공 = 새공개본(t, { '_shared/x.js': 'x\n', 'site/crlf.txt': 'c1\r\nc2\r\n', 'site/keep.txt': 'k\n' });
  const 밑줄 = await 도구.올리기(공.옵션({ 지움: ['_shared/x.js'] }));
  assert.equal(밑줄.결과, '미리 보기', JSON.stringify(밑줄.걸림));
  assert.deepEqual(종류들(밑줄), { '_shared/x.js': '지움' });
  const 기준빌드 = 공.로컬('기준빌드', { 'crlf.txt': 'c1\nc2\n', 'keep.txt': 'k\n' });
  const 내빌드 = 공.로컬('내빌드', { 'keep.txt': 'k\n' });
  const r = await 도구.올리기(공.옵션({ 원본: 내빌드, 공개폴더: 'site', 항목: ['.'], 기준폴더: 기준빌드 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  assert.deepEqual(종류들(r), { 'site/crlf.txt': '지움' });
  assert.match(r.항목[0].방법, /줄끝/);
});

test('push가 세 번 다 거절되면 멈추고 아무것도 올리지 않는다', async (t) => {
  const 공 = 새공개본(t, { 'mine.txt': '1\n', 'other.txt': 'o\n' });
  const 로컬 = 공.로컬('빌드', { 'mine.txt': '2\n' });
  const 미리 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['mine.txt'] }));
  let 번 = 0;
  const r = await 도구.올리기(공.옵션({
    원본: 로컬, 항목: ['mine.txt'], 실행: true, 계획: 미리.계획, 메시지: 'x',
    _밀기전: () => { 번++; 공.올림({ 'other.txt': `경합 ${번}\n` }); },
  }));
  assert.equal(r.결과, '멈춤');
  assert.match(r.이유, /거절/);
  assert.equal(번, 3);
  assert.equal(공.파일('mine.txt').toString(), '1\n');
});

test('배포 점검: 실행이 안 보이면 못 찾음, 안 끝나면 기다림 끝, gh가 안 되면 못 찾음 · rerun이 실패해도 push 결과는 남는다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '1\n' });
  const 커밋 = 공.올림({ 'a.txt': '2\n' });
  const 서버 = await 공개서버(t);
  서버.파일.set('a.txt', 글('2\n'));
  const 짧게 = { 커밋, 주소: 서버.주소, 기다림: 0.01, 점검기다림: 0.005, 간격: 0.05, 점검안함: false };
  const a = await 도구.확인(공.옵션({ ...짧게, gh: 가짜gh(() => []) }));
  assert.equal(a.점검.결과, '못 찾음');
  const b = await 도구.확인(공.옵션({ ...짧게, gh: 가짜gh(() => [실행(3, 커밋, 'in_progress', '', 1)]) }));
  assert.equal(b.점검.결과, '기다림 끝');
  const c = await 도구.확인(공.옵션({ ...짧게, gh: () => { throw Object.assign(new Error('x'), { 이유: 'gh 인증 없음' }); } }));
  assert.equal(c.점검.결과, '못 찾음');
  assert.match(c.점검.이유, /gh 인증 없음/);

  const 로컬 = 공.로컬('빌드', { 'a.txt': '3\n' });
  const 미리 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'] }));
  서버.파일.set('a.txt', 글('3\n'));
  const gh = 가짜gh(() => [실행(8, 공.머리(), 'completed', 'failure', 1)], { 다시실패: true });
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 실행: true, 계획: 미리.계획, 메시지: 'x', ...짧게, 커밋: undefined, 재실행: true, gh }));
  assert.equal(r.결과, '올림·확인 덜 됨');
  assert.equal(공.머리(), r.커밋, 'push는 됐고 커밋이 결과에 남는다');
  assert.equal(r.확인.점검.결과, '실패');
  assert.match(r.확인.점검.재실행오류, /권한 없음/);

  // 확인 자체가 오류로 끝나도(망이 끊김) push 결과와 커밋은 남는다
  const 로컬2 = 공.로컬('빌드2', { 'a.txt': '4\n' });
  const 미리2 = await 도구.올리기(공.옵션({ 원본: 로컬2, 항목: ['a.txt'] }));
  const 끊김 = await 도구.올리기(공.옵션({
    원본: 로컬2, 항목: ['a.txt'], 실행: true, 계획: 미리2.계획, 메시지: 'x', 점검안함: true,
    받기: () => { throw new Error('망 끊김'); },
  }));
  assert.equal(끊김.결과, '올림·확인 덜 됨');
  assert.equal(공.머리(), 끊김.커밋);
  assert.match(끊김.확인.오류, /망 끊김/);
  assert.match(속.올리기글(끊김, []), /확인 중 오류\(push는 됐다\): 망 끊김/);
});

test('?v= 순환: 서로를 부르는 두 파일이 같이 바뀌면 멈춘다(--토큰안함이면 그대로 올린다)', async (t) => {
  const 공 = 새공개본(t, {
    'a.js': "import './b.js?v=111111111111';\n", 'b.js': "import './a.js?v=222222222222';\n",
    'index.html': '<script type="module" src="a.js?v=333333333333"></script>\n',
  });
  const 로컬 = 공.로컬('빌드', { 'a.js': "import './b.js?v=111111111111';\n// 새 줄\n" });
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.js'] }));
  assert.equal(r.결과, '멈춤');
  assert.match(r.이유, /서로를 부르며/);
  const 끔 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.js'], 토큰안함: true }));
  assert.equal(끔.결과, '미리 보기');
});

test('바이트 대조: 8MB 넘는 파일은 HEAD 크기가 다르면 몸을 받지 않는다', async (t) => {
  const 큰 = Buffer.alloc(9 * 1024 * 1024, 3);
  const 공 = 새공개본(t, { 'big.bin': Buffer.alloc(10, 1) });
  const 서버 = await 공개서버(t);
  서버.파일.set('big.bin', Buffer.alloc(10, 1)); // 아직 옛 판(크기부터 다름)
  const 로컬 = 공.로컬('빌드', { 'big.bin': 큰 });
  const 미리 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['big.bin'] }));
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['big.bin'], 실행: true, 계획: 미리.계획, 메시지: 'x', 주소: 서버.주소, 기다림: 0.01, 간격: 0.2 }));
  assert.equal(r.결과, '올림·확인 덜 됨');
  assert.ok(서버.요청.includes('HEAD big.bin'));
  assert.ok(!서버.요청.includes('GET big.bin'), '크기가 다르면 9MB를 받지 않는다');
  서버.파일.set('big.bin', 큰);
  const 됨 = await 도구.확인(공.옵션({ 커밋: r.커밋, 주소: 서버.주소, 기다림: 0.01, 간격: 0.2 }));
  assert.equal(됨.결과, '확인함');
});

test('후보폴더: 이 도구가 써 둔 폴더면 다시 쓰고, 다른 파일이 섞였으면 멈춘다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '1\n' });
  const 로컬 = 공.로컬('빌드', { 'a.txt': '2\n', 'b.txt': 'b\n' });
  const 후보 = 공.후보폴더();
  assert.equal((await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt', 'b.txt'], 후보폴더: 후보 }))).결과, '미리 보기');
  const 다시 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 후보폴더: 후보 }));
  assert.equal(다시.결과, '미리 보기');
  assert.ok(!fs.existsSync(path.join(후보, 'b.txt')), '전에 쓴 후보를 비우고 다시 쓴다');
  쓰기(후보, '남의파일.txt', 'x');
  const 막힘 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 후보폴더: 후보 }));
  assert.equal(막힘.결과, '멈춤');
  assert.ok(fs.existsSync(path.join(후보, '남의파일.txt')), '남의 파일은 지우지 않는다');
});

test('채우기: 기본은 PATH 면접 영상 — 쿼리 없는 주소로 받고 HEAD로 x-cache를 적는다', async (t) => {
  const 영상 = Buffer.alloc(3000, 7);
  const 공 = 새공개본(t, {
    'path/assets/interview/film/strict-question-4k.mp4': 영상, 'path/assets/interview/film/strict-question-720p.mp4': 영상,
    'path/assets/interview/film/other.mp4': 영상, 'world/assets/videos/a.mp4': 영상,
  });
  const 서버 = await 공개서버(t);
  서버.파일.set('path/assets/interview/film/strict-question-4k.mp4', 영상);
  서버.파일.set('path/assets/interview/film/strict-question-720p.mp4', 영상);
  const r = await 도구.채우기(공.옵션({ 주소: 서버.주소 }));
  assert.equal(r.결과, '채움', JSON.stringify(r));
  assert.deepEqual(r.파일.map((x) => [x.경로, x.상태, x.크기, x.캐시]), [
    ['path/assets/interview/film/strict-question-4k.mp4', 200, 3000, 'HIT'],
    ['path/assets/interview/film/strict-question-720p.mp4', 200, 3000, 'HIT'],
  ]);
  const 없음 = await 도구.채우기(공.옵션({ 주소: 서버.주소, 항목: ['world/assets/videos/*.mp4'] }));
  assert.equal(없음.결과, '덜 참', '공개 주소가 404면 덜 참');
});

// ── 사용법·명령줄 ───────────────────────────────────────────────────────────

test('사용법: --실행에는 --계획·메시지 · --위에는 미리 보기 전용 · 작업본(비 bare) 사본은 거절', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '1\n' });
  const 로컬 = 공.로컬('빌드', { 'a.txt': '2\n' });
  await assert.rejects(도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 실행: true, 메시지: 'x' })), /--계획/);
  await assert.rejects(도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 실행: true, 계획: 'abc' })), /메시지/);
  await assert.rejects(도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 실행: true, 계획: 'abc', 메시지: 'x', 위에: 'main' })), /--위에/);
  await assert.rejects(도구.올리기(공.옵션({ 항목: ['../a.txt=' + path.join(로컬, 'a.txt')] })), /\.\./);
  const 작업본 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 사본: 공.작업 }));
  assert.equal(작업본.결과, '멈춤');
  assert.match(작업본.이유, /bare 저장소가 아니다/);
  // 지난 공개 재현: --위에 바탕 위에서 만든다
  공.올림({ 'a.txt': '남\n' });
  const 재현 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 위에: 공.바탕 }));
  assert.equal(재현.위, 공.바탕);
  assert.equal(재현.항목[0].전, 블롭id(글('1\n')));
});

test('명령줄: 미리 보기는 계획 해시가 붙은 올리는 명령을 보이고 종료 0, 걸리면 1, 잘못 쓰면 2', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '1\n' });
  const 로컬 = 공.로컬('빌드', { 'a.txt': '2\n', 'bad.html': '<p>금지낱말</p>\n' });
  const 찍힘 = [];
  const 원래 = { log: console.log, error: console.error };
  console.log = (s) => 찍힘.push(String(s));
  console.error = () => {};
  try {
    const 공통 = ['--사본', 공.사본, '--원격주소', 공.원격주소];
    assert.equal(await 도구.main(['올리기', '--원본', 로컬, 'a.txt', ...공통]), 0);
    const 출력 = 찍힘.join('\n');
    const m = /계획 ([0-9a-f]{12})/.exec(출력);
    assert.ok(m, 출력);
    assert.match(출력, new RegExp(`--실행 --계획 ${m[1]}`));
    assert.equal(await 도구.main(['올리기', '--원본', 로컬, 'bad.html', ...공통]), 1);
    assert.equal(await 도구.main(['올리기', '--모르는것']), 2);
    assert.equal(await 도구.main(['올리기', '--원본', 로컬, 'a.txt', '--실행', ...공통]), 2);
  } finally {
    Object.assign(console, 원래);
  }
  assert.equal(공.머리(), 공.바탕);
});

test('작은 함수: 참조 풀기·토큰 값·점검 규칙 읽기·glob', () => {
  const 있는 = new Set(['account/dist/platform.js', 'social-conversion.js', 'en/index.html', 'world/a/b.webp']);
  const 있나 = (p) => 있는.has(p);
  const 꼬리 = (u) => [...있는].filter((p) => p === u || p.endsWith(`/${u}`));
  const 호스트 = new Set(['synk.im']);
  assert.deepEqual(속.참조풀기('account/platform.html', './dist/platform.js', 있나, 꼬리, 호스트), { 경로: 'account/dist/platform.js' });
  assert.deepEqual(속.참조풀기('account/platform.html', '/social-conversion.js', 있나, 꼬리, 호스트), { 경로: 'social-conversion.js' });
  assert.deepEqual(속.참조풀기('x/y.html', 'https://synk.im/en/', 있나, 꼬리, 호스트), { 경로: 'en/index.html' });
  assert.equal(속.참조풀기('x/y.html', 'https://www.youtube.com/watch', 있나, 꼬리, 호스트), null);
  assert.equal(속.참조풀기('x/y.html', 'data:image/png;base64', 있나, 꼬리, 호스트), null);
  assert.deepEqual(속.참조풀기('data/m.mjs', 'a/b.webp', 있나, 꼬리, 호스트), { 경로: 'world/a/b.webp', 꼬리: true });
  const b = 글('x');
  assert.equal(속.토큰값(b, '35983c432263'), sha12(b));
  assert.equal(속.토큰값(b, 'atlas-20261017'), sha12(b));
  assert.equal(속.토큰값(b, '2'), sha12(b));
  assert.equal(속.토큰값(b, sha(글('y'))), sha(b));
  assert.equal(속.토큰값(b, 'abc', 'rel-1'), 'rel-1');
  const 사본 = 속.점검규칙읽기(null);
  assert.equal(사본.출처, '도구 사본');
  assert.match('made with suno', new RegExp(Buffer.from(사본.낱말, 'base64').toString(), 'i'));
  const 읽음 = 속.점검규칙읽기(점검원문('x|y'));
  assert.equal(읽음.출처, '.github/site-check/check.mjs');
  assert.ok(읽음.skipPage.test('en/privacy/index.html') && 읽음.글.test('a.webmanifest'));
  assert.ok(속.glob식('path/assets/interview/film/strict-*.mp4').test('path/assets/interview/film/strict-question-4k.mp4'));
  assert.ok(!속.glob식('path/*.mp4').test('path/a/b.mp4'));
  assert.ok(속.glob식('path/**/*.mp4').test('path/a/b/c.mp4') && 속.glob식('path/**/*.mp4').test('path/c.mp4'));
  assert.ok(속.glob식('world/**').test('world/a/b.glb') && !속.glob식('world/**').test('worldx/a'));
  assert.deepEqual(속.참조풀기('x/y.html', 'https://synk.im/', 있나, 꼬리, 호스트), null, '뿌리 index.html이 없으면 null');
  assert.deepEqual(속.참조풀기('x/y.html', '/', (p) => p === 'index.html', 꼬리, 호스트), { 경로: 'index.html' });
  // check.mjs의 목록은 이름으로 읽는다(순서가 바뀌어도)
  const 바꾼순서 = 점검원문('a|b').split('\n');
  const [w, tg] = [바꾼순서.findIndex((l) => l.includes('const words')), 바꾼순서.findIndex((l) => l.includes('const tagWords'))];
  [바꾼순서[w], 바꾼순서[tg]] = [바꾼순서[tg], 바꾼순서[w]];
  const 읽음2 = 속.점검규칙읽기(바꾼순서.join('\n'));
  assert.equal(Buffer.from(읽음2.낱말, 'base64').toString(), 'a|b');
});

test('도구 사본(256자 넘는 base64)은 OneDrive 문서 백업 검토 목록에 그 값이 있어 평문 사본으로 남는다(10-20)', () => {
  // 10-20 판 목록이 452자가 되자 OneDrive 문서 백업이 이 파일을 내장 자료로 막아 19:30부터 실행마다 실패했다.
  const { textPolicy } = require(path.join(REPO, 'tools', '이어하기꾸러미.js'));
  const 원문 = fs.readFileSync(path.join(REPO, 'tools', '공개.js'));
  const 긴값 = (원문.toString('utf8').match(/[A-Za-z0-9+/]{256,}={0,2}/g) || []).map((값) => crypto.createHash('sha256').update(값).digest('hex'));
  assert.equal(textPolicy('tools/공개.js', 원문), null,
    '점검규칙사본을 바꿨으면 값을 풀어 도구 이름 정규식인지 보고 tools/github-backup-reviewed-literals.json에 ' +
    '경로 tools/공개.js · 값 SHA-256 · kind encoded-text · 사유 한 줄을 더한다. 지금 긴 값 SHA: ' + 긴값.join(', '));
});

// ── 배포 점검 6단계(기준 이미지·접근성, 10-21) ───────────────────────────────

const 견줌결과 = (덧 = {}) => ({ status: 'passed', problems: [], notes: [], visual: { baseline: { commit: 'abc1234', run: 3 }, run: 41, checked: 66, same: 64, tiny: [],
  changed: [{ route: '/lab/', device: 'mobile', percent: 3.21, rows: [120, 860], height: [5000, 5100] }], layout: [], missing: [{ route: '/new/', device: 'desktop' }],
  unstable: [], removed: [], errors: [], envChanged: null, ...덧 },
  a11y: { baseline: true, checked: 66, fresh: [{ key: '/lab/|desktop', id: 'button-name', impact: 'critical', count: 1, was: 0, targets: ['#go'] }], known: 40, errors: [] } });

test('배포 점검 결과: 끝난 회차의 site-check-result에서 기준 이미지·접근성 줄을 보이고, 못 받으면 판정은 그대로 둔다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '1\n' });
  const 서버 = await 공개서버(t);
  const 커밋 = 공.올림({ 'a.txt': '2\n' });
  서버.파일.set('a.txt', 글('2\n'));
  const 짧게 = { 커밋, 주소: 서버.주소, 기다림: 0.05, 간격: 0.05, 점검안함: false };
  const gh = 가짜gh(() => [실행(41, 커밋, 'completed', 'success')], { 아티팩트: { 'site-check-result': { 'result.json': JSON.stringify(견줌결과()) } } });
  const r = await 도구.확인(공.옵션({ ...짧게, gh }));
  assert.equal(r.결과, '확인함');
  assert.ok(gh.부름.some((a) => a.startsWith('run download 41') && a.includes('-n site-check-result')));
  const 글줄 = 속.확인결과글(r);
  assert.match(글줄, /기준 이미지 — 쪽 66장 · 같음 64 · 달라짐 1 · 기준 없음 1 · 흔들림 0/);
  assert.match(글줄, /달라짐 \/lab\/ 휴대폰 3\.21% \(위에서 120~860px\)/);
  assert.match(글줄, /node tools\/공개\.js 기준 --점검 41 <쪽 경로…>/);
  assert.match(글줄, /접근성\(axe\) — 기준에 없던 위반 치명 1 · 심각 0/);
  // 아티팩트가 없으면(6단계 전의 점검·만료) 세부 없이 그대로 통과
  const 옛 = await 도구.확인(공.옵션({ ...짧게, gh: 가짜gh(() => [실행(41, 커밋, 'completed', 'success')]) }));
  assert.equal(옛.결과, '확인함');
  assert.equal(옛.점검.세부, undefined);
  // 기준이 아직 없으면 처음 올리는 명령을 보인다
  const 처음 = await 도구.확인(공.옵션({ ...짧게, gh: 가짜gh(() => [실행(42, 커밋, 'completed', 'success')], { 아티팩트: { 'site-check-result': { 'result.json': JSON.stringify(견줌결과({ baseline: null })) } } }) }));
  assert.match(속.확인결과글(처음), /기준 이미지 — 아직 없다.*node tools\/공개\.js 기준 --점검 42 --전부/);
});

test('기준: 쪽을 안 고르면 달라진 쪽만 보이고, 고른 쪽만 옛 기준 위에 올리며(--점검 고정), --전부는 없어진 쪽 그림을 지운다', async (t) => {
  const 옛목록 = { createdAt: '2026-10-21T00:00:00Z', commit: 'old', run: 3, env: { os: 'ubuntu24' }, shots: {
    '/': { desktop: { file: 'desktop/home.jpg', sha256: 'h1', cssHeight: 900 } }, '/gone/': { desktop: { file: 'desktop/gone.jpg', sha256: 'g1', cssHeight: 900 } } } };
  const 공 = 새공개본(t, { '.github/site-check/baseline/manifest.json': JSON.stringify(옛목록), '.github/site-check/baseline/desktop/home.jpg': '옛 첫 쪽',
    '.github/site-check/baseline/desktop/gone.jpg': '없어진 쪽', '.github/site-check/baseline/axe.json': JSON.stringify({ '/|desktop': { region: { impact: 'moderate', count: 1 } } }) });
  const 커밋 = 공.머리();
  const 이번 = { createdAt: '2026-10-22T00:00:00Z', commit: 커밋, run: 77, env: { os: 'ubuntu24' }, shots: {
    '/': { desktop: { file: 'desktop/home.jpg', sha256: 'h2', cssHeight: 950 }, mobile: { file: 'mobile/home.jpg', sha256: 'm2', cssHeight: 1800 } },
    '/lab/': { desktop: { file: 'desktop/lab.jpg', sha256: 'l2', cssHeight: 4000 } } } };
  const 아티팩트 = {
    'site-check-shots': { 'manifest.json': JSON.stringify(이번), 'axe.json': JSON.stringify({ '/|desktop': {}, '/lab/|desktop': { 'color-contrast': { impact: 'serious', count: 2 } } }),
      'baseline-before.json': JSON.stringify(옛목록), 'baseline-axe-before.json': JSON.stringify({ '/|desktop': { region: { impact: 'moderate', count: 1 } } }),
      'desktop/home.jpg': '새 첫 쪽', 'mobile/home.jpg': '새 첫 쪽 휴대폰', 'desktop/lab.jpg': '새 랩' },
    'site-check-result': { 'result.json': JSON.stringify(견줌결과({ changed: [{ route: '/', device: 'desktop', percent: 2.5 }], missing: [{ route: '/', device: 'mobile' }, { route: '/lab/', device: 'desktop' }],
      removed: [{ route: '/gone/', device: 'desktop' }], near: [{ route: '/', device: 'mobile' }] })) },
  };
  const gh = () => 가짜gh(() => [실행(78, 'x', 'completed', 'cancelled'), 실행(77, 커밋, 'completed', 'success')], { 아티팩트 });

  const 고를 = await 도구.기준(공.옵션({ gh: gh() }));
  assert.equal(고를.결과, '고를 것');
  assert.equal(고를.실행, 77, '취소된 회차는 건너뛴다');
  assert.deepEqual(고를.쪽, ['/', '/lab/']);
  assert.match(속.기준글(고를, ['기준']), /달라짐 \/ 컴퓨터 2\.50%[\s\S]*node tools\/공개\.js 기준 --점검 77 lab\/ home/);
  assert.match(속.기준글(고를, ['기준']), /거의 같음으로 안정\(고르면 올리기 전에 그림을 열어 끝까지 그려졌는지 본다\): \/ 휴대폰/, '거의 같음으로 안정한 쪽을 고를 것 목록에 보인다(11-29)');
  // Git Bash가 바꿔 넘긴 쪽 경로(/lab/ → C:/Program Files/Git/lab/)를 되살리고, 앞 / 없는 쪽·home도 받는다
  const 되살리기 = (p) => 속.쪽되살리기(p, 'C:/Program Files/Git');
  assert.deepEqual(['C:/Program Files/Git/lab/topik4/', 'C:/Program Files/Git/', 'lab/topik4', 'home', '/en/'].map(되살리기), ['/lab/topik4/', '/', '/lab/topik4/', '/', '/en/']);
  assert.throws(() => 되살리기('D:/somewhere/x'), /Windows 경로로 바뀌어 왔다/);
  await assert.rejects(도구.기준(공.옵션({ gh: gh(), 항목: ['/없음/'] })), /캡처에 없는 쪽/);

  const 전부 = await 도구.기준(공.옵션({ gh: gh(), 전부: true }));
  assert.equal(전부.결과, '미리 보기', JSON.stringify(전부.걸림));
  assert.equal(종류들(전부)['.github/site-check/baseline/desktop/gone.jpg'], '지움', '그 회차가 없어진 쪽으로 본 그림은 지운다');
  assert.equal(종류들(전부)['.github/site-check/baseline/desktop/lab.jpg'], '새');

  const 미리 = await 도구.기준(공.옵션({ gh: gh(), 항목: ['/'] }));
  assert.equal(미리.결과, '미리 보기');
  assert.deepEqual(Object.keys(종류들(미리)).sort(), ['.github/site-check/baseline/axe.json', '.github/site-check/baseline/desktop/home.jpg',
    '.github/site-check/baseline/manifest.json', '.github/site-check/baseline/mobile/home.jpg']);
  assert.deepEqual(미리.기준갱신.axe못돎, ['/|mobile'], '그 회차 axe에 열쇠가 없는 쪽은 옛 접근성 기준을 둔다(Fable F3)');
  const 미리글 = 속.기준글(미리, ['기준', '/']);
  assert.match(미리글, /axe가 안 돈 쪽 1개는 접근성 기준을 옛것으로 둔다: \/\|mobile/);
  // 거의 같음으로 안정한 그림은 막지 않고 열어 볼 그림으로 알린다(11-29) — 후보 폴더가 없으면 아티팩트 받는 명령을
  assert.deepEqual(미리.기준갱신.거의같음, [{ route: '/', device: 'mobile', file: 'mobile/home.jpg' }]);
  assert.match(미리글, /거의 같음으로 안정한 그림 1장 — 그리다 만 그림일 수 있다[^\n]*\n {4}\/ 휴대폰: mobile\/home\.jpg\n {4}그림 받기: gh run download 77 -R unmet23-lab\/synk-policy -n site-check-shots -D <폴더>/);
  assert.equal(미리.결과, '미리 보기', '거의 같음은 막지 않는다');
  const 랩미리 = await 도구.기준(공.옵션({ gh: gh(), 항목: ['/lab/'] }));
  assert.deepEqual(랩미리.기준갱신.거의같음, [], '고르지 않은 쪽의 거의 같음은 알리지 않는다');
  assert.ok(!/거의 같음/.test(속.기준글(랩미리, ['기준', '/lab/'])));
  const 후보방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-baseline-near-'));
  t.after(() => fs.rmSync(후보방, { recursive: true, force: true }));
  const 후보미리 = await 도구.기준(공.옵션({ gh: gh(), 항목: ['/'], 후보폴더: path.join(후보방, '후보') }));
  const 후보그림 = path.join(후보방, '후보', '.github', 'site-check', 'baseline', 'mobile', 'home.jpg');
  assert.equal(fs.readFileSync(후보그림, 'utf8'), '새 첫 쪽 휴대폰');
  assert.ok(속.기준글(후보미리, ['기준', '/']).includes(`/ 휴대폰: ${후보그림}`), '후보 폴더가 있으면 거기 쓴 그림 자리를 보인다');
  assert.ok(!/그림 받기/.test(속.기준글(후보미리, ['기준', '/'])));
  assert.match(미리글, /git diff --quiet origin\/master -- tools\/공개\.js && node tools\/공개\.js 기준 \/ --점검 77 -m '<메시지>' --검수 <이름> --실행 --계획 [0-9a-f]+/, '올리는 명령이 같은 회차와 검수 증거를 잡고, 판정기 상시 허락 꼴 그대로다');
  const 메시지준글 = 속.기준글(미리, ['기준', '/', '-m', '한 번에 올림', '--후보폴더', 'x']);
  assert.match(메시지준글, / 기준 \/ --점검 77 -m '<메시지>' --검수 <이름> --실행/, '미리 보기에 준 메시지 · 후보 폴더는 다시 찍지 않는다(허용 줄은 작은따옴표 글자 그대로만 덮는다)');
  assert.ok(!메시지준글.includes('한 번에 올림'));
  assert.match(미리글, /알림 \[공개 경로\]\s+— 배포 점검의 기준 이미지 4개를 바꾼다/);
  assert.ok(!/baseline\/desktop\/home\.jpg — 배포 점검·워크플로/.test(미리글), '기준 그림마다 알리지 않는다');
  const 올림 = await 도구.기준(공.옵션({ gh: gh(), 항목: ['/'], 점검: '77', 실행: true, 계획: 미리.계획, 메시지: 'Site check baseline: home' }));
  assert.match(올림.결과, /^올림/, JSON.stringify(올림));
  assert.equal(공.파일('.github/site-check/baseline/desktop/home.jpg').toString(), '새 첫 쪽');
  assert.equal(공.파일('.github/site-check/baseline/desktop/gone.jpg').toString(), '없어진 쪽', '고른 쪽만 바꾸고 나머지 옛 기준은 둔다');
  const 새목록 = JSON.parse(공.파일('.github/site-check/baseline/manifest.json').toString());
  assert.deepEqual(Object.keys(새목록.shots), ['/', '/gone/']);
  assert.deepEqual({ ...새목록.shots['/'].desktop }, { file: 'desktop/home.jpg', sha256: 'h2', cssHeight: 950, run: 77 });
  assert.deepEqual(JSON.parse(공.파일('.github/site-check/baseline/axe.json').toString()), { '/|desktop': {} }, '고른 쪽의 axe도 그 회차 것으로');
});

test('배포 점검 결과·기준: 칸이 빠진 결과 JSON도 출력이 터지지 않고, 목록을 못 읽거나 --전부에 견줌 결과가 없으면 기준은 멈춘다', async (t) => {
  // 옛·부분 결과(목록 칸 없음)를 보여도 TypeError 없이 줄을 낸다 — push 뒤 출력이라 터지면 종료 코드가 깨진다
  const 부분 = { 결과: '확인함', 커밋: 'a'.repeat(40), 요약: { 시각: 0, 제목: 't' }, main에있음: true, 빠짐: [], 대조: { 통과: true, 같음: 0, 전체: 0, 바퀴: 0, 초: 0 },
    점검: { 결과: '통과', 실행: 5, 세부: { 실행: 5, 기준이미지: { baseline: { commit: 'x' } }, 접근성: { baseline: true, fresh: [{ impact: 'critical', id: 'x' }] } } } };
  const 글줄 = 속.확인결과글(부분);
  assert.match(글줄, /기준 이미지 — 쪽 \?장 · 같음 \? · 달라짐 0/);
  assert.match(글줄, /치명 1/);
  assert.match(속.기준글({ 결과: '고를 것', 실행: 5, 견줌: { baseline: null } }, ['기준']), /찍힌 쪽 0개/);

  const 공 = 새공개본(t, { '.github/site-check/baseline/manifest.json': JSON.stringify({ shots: { '/': { desktop: { file: 'desktop/home.jpg', sha256: 'h1' } } } }) });
  const 커밋 = 공.머리();
  const 회차 = () => [실행(90, 커밋, 'completed', 'success')];
  const 깨짐 = await 도구.기준(공.옵션({ gh: 가짜gh(회차, { 아티팩트: { 'site-check-shots': { 'manifest.json': '{깨진' } } }), 전부: true }));
  assert.equal(깨짐.결과, '멈춤');
  assert.match(깨짐.이유, /캡처 목록\(manifest\.json\)을 못 읽었다/);
  const 이번 = { createdAt: '2026-10-22T00:00:00Z', commit: 커밋, run: 90, env: {}, shots: { '/': { desktop: { file: 'desktop/home.jpg', sha256: 'h2' } } } };
  const 견줌없음 = await 도구.기준(공.옵션({ gh: 가짜gh(회차, { 아티팩트: { 'site-check-shots': { 'manifest.json': JSON.stringify(이번), 'baseline-before.json': JSON.stringify({ shots: { '/': { desktop: { file: 'desktop/home.jpg' } } } }), 'desktop/home.jpg': '새' } } }), 전부: true }));
  assert.equal(견줌없음.결과, '멈춤');
  assert.match(견줌없음.이유, /견줌 결과\(site-check-result\)를 못 받아/);
  // 쪽을 고르면 견줌 결과 없이도 올릴 수 있다 — 거의 같음인지 모른다고 알린다(11-29)
  const 견줌없이고름 = await 도구.기준(공.옵션({ gh: 가짜gh(회차, { 아티팩트: { 'site-check-shots': { 'manifest.json': JSON.stringify(이번), 'desktop/home.jpg': '새' } } }), 항목: ['/'] }));
  assert.equal(견줌없이고름.결과, '미리 보기', JSON.stringify(견줌없이고름.걸림));
  assert.match(속.기준글(견줌없이고름, ['기준', '/']), /견줌 결과\(site-check-result\)를 못 받아 거의 같음으로 안정한 그림인지 모른다/);
  // near 칸이 배열이 아니거나 빈 자리가 섞여도 미리 보기가 멈추지 않는다(GPT GA2)
  for (const near of [{}, [null, 3, { route: '/', device: 'desktop' }]]) {
    const 깨진near = await 도구.기준(공.옵션({ gh: 가짜gh(회차, { 아티팩트: { 'site-check-shots': { 'manifest.json': JSON.stringify(이번), 'desktop/home.jpg': '새' },
      'site-check-result': { 'result.json': JSON.stringify(견줌결과({ near })) } } }), 항목: ['/'] }));
    assert.equal(깨진near.결과, '미리 보기', JSON.stringify(near));
    assert.deepEqual(깨진near.기준갱신.거의같음, Array.isArray(near) ? [{ route: '/', device: 'desktop', file: 'desktop/home.jpg' }] : []);
  }
  // 거의 같음 그림은 줄이지 않고 다 적는다(GPT GA1)
  const 아홉 = Array.from({ length: 9 }, (_, i) => ({ route: `/p${i}/`, device: 'desktop', file: `desktop/p${i}.jpg` }));
  const 아홉글 = 속.기준글({ 결과: '미리 보기', 기준갱신: { 실행: 5, 쪽: 아홉.map((x) => x.route), 거의같음: 아홉 } }, ['기준']);
  assert.match(아홉글, /거의 같음으로 안정한 그림 9장/);
  assert.match(아홉글, /\/p8\/ 컴퓨터: desktop\/p8\.jpg/);
  assert.ok(!/… 외/.test(아홉글));
  // 캡처를 못 받으면 gh 오류를 까닭으로 보인다(10-31 — 있는 아티팩트를 못 받았는데 「없다」로만 나왔다)
  const 못받음 = await 도구.기준(공.옵션({ gh: 가짜gh(회차) }));
  assert.equal(못받음.결과, '멈춤');
  assert.match(못받음.이유, /점검 90의 캡처 아티팩트\(site-check-shots\)를 못 받았다 — gh run download 실패 — no artifact matches site-check-shots/);
});

// ── 공개 전 점검(4-1, 11-08) ────────────────────────────────────────────────

/**
 * 쪽 글의 표시(<!--치명:규칙:선택자--> · <!--오류:말-->)를 읽는 가짜 측정 — 공개 도구가 띄운 로컬 서버에서 받은 글로 잰다.
 * 받은 판 · 쪽 · 글은 .본에 남는다(후보 서버는 후보 바이트, 공개본 서버는 앞 공개본 바이트를 내주는지 본다).
 */
function 표시측정() {
  const 본 = [];
  const 재기 = async (일) => {
    const res = await fetch(일.주소);
    const html = await res.text();
    본.push({ 판: 일.판, 쪽: 일.쪽.주소, 상태: res.status, html });
    const 표 = [...html.matchAll(/<!--(치명|오류):([^>]*?)-->/g)];
    const 어긴것 = 표.filter((m) => m[1] === '치명').map((m) => { const [id, 대상] = m[2].split(':'); return { id, impact: 'critical', help: id, n: 1, 곳: [{ 대상, html: '' }] }; });
    const 오류 = 표.filter((m) => m[1] === '오류').map((m) => ({ 말: m[2], 곳: '', 열쇠: m[2], 수: 1 }));
    return { 주소: 일.주소, 실림: true, 오류, 콘솔: [], axe: { 좁은: { 어긴것 }, 넓은: { 어긴것 } }, 문제: null };
  };
  재기.본 = 본;
  return 재기;
}

test('공개 전 점검: 미리 보기에서 바뀐 쪽의 새 치명 위반 · 잡히지 않은 오류는 걸림 — 후보 · 앞 공개본 바이트를 로컬 서버로 재고, 있던 것은 알림', async (t) => {
  const 옛 = '<main><h1>찰칵</h1><!--치명:image-alt:#old--></main>\n';
  const 공 = 새공개본(t, { 'world/snap/index.html': 옛, 'world/snap/app.js': 'export const a = 1;\n', 'a.txt': '1\n' });
  const 새 = '<main><h1>찰칵</h1><!--치명:image-alt:#old--><div class="entry" role="listbox"><button>찍기</button></div><!--치명:aria-required-children:.entry--><!--오류:TypeError: 지워진 요소--></main>\n';
  const 로컬 = 공.로컬('빌드', { 'world/snap/index.html': 새, 'world/new/index.html': '<main><h1>새</h1></main>\n', 'a.txt': '2\n' });
  const 측정 = 표시측정();
  const argv = ['올리기', '--원본', 로컬, 'world/snap/index.html', 'world/new/index.html', 'a.txt'];
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: argv.slice(3), _쪽재기: 측정 }));
  assert.equal(r.결과, '걸림');
  const 점검걸림 = r.걸림.filter((x) => x.검사 === '공개 전 점검');
  assert.equal(점검걸림.length, 2, JSON.stringify(r.걸림));
  assert.ok(점검걸림.every((x) => x.경로 === 'world/snap/index.html'));
  assert.match(점검걸림.map((x) => x.이유).join('\n'), /잡히지 않은 오류 1가지\(앞 공개본의 같은 쪽에는 없던 것\): TypeError: 지워진 요소/);
  assert.match(점검걸림.map((x) => x.이유).join('\n'), /aria-required-children 새 1곳/);
  assert.ok(r.알림.some((x) => x.검사 === '공개 전 점검' && /image-alt 1곳은 앞 공개본에도/.test(x.이유)), '공개본에도 있던 치명 위반은 알림');
  assert.equal(r.공개전점검.결과, '걸림');
  assert.deepEqual(r.공개전점검.쪽.map((x) => [x.주소, x.새쪽]), [['/world/new/', true], ['/world/snap/', false]], '후보 항목 차례(경로순)');
  // 후보 서버는 후보 바이트를, 공개본 서버는 앞 공개본 바이트를 내줬다 · 새 쪽은 공개본을 재지 않는다 · 막힌 쪽은 공개본을 한 번 더
  const 본 = (판, 쪽) => 측정.본.filter((x) => x.판 === 판 && x.쪽 === 쪽);
  assert.equal(본('후보', '/world/snap/')[0].html, 새);
  assert.ok(본('공개본', '/world/snap/').length === 2 && 본('공개본', '/world/snap/').every((x) => x.html === 옛));
  assert.equal(본('공개본', '/world/new/').length, 0);
  assert.equal(본('후보', '/world/new/')[0].상태, 200);
  const 글줄 = 속.올리기글(r, argv);
  assert.match(글줄, /공개 전 점검 — 걸림 · 쪽 2개\(새 1\)를 후보 · 앞 공개본으로 로컬에서 직접 열어 잼/);
  assert.match(글줄, /걸림 \[공개 전 점검\] world\/snap\/index\.html — axe 치명 위반/);
  assert.match(글줄, /--공개전점검건너뜀 "<까닭>"/);
  assert.equal(공.머리(), 공.바탕);
  // 바뀐 HTML이 없으면 재지 않는다
  const 글만 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], _쪽재기: 측정 }));
  assert.equal(글만.결과, '미리 보기');
  assert.equal(글만.공개전점검.결과, '볼 쪽 없음');
});

test('공개 전 점검: --공개전점검건너뜀 "<까닭>"이면 재지 않고 넘기며 까닭은 커밋 메시지 끝에 남는다 · 크롬이 없으면 「못 잼」 알림으로 막지 않는다', async (t) => {
  const 공 = 새공개본(t, { 'g/index.html': '<main>옛</main>\n' });
  const 새 = '<main>새<!--치명:aria-required-children:.entry--></main>\n';
  const 로컬 = 공.로컬('빌드', { 'g/index.html': 새 });
  const 측정 = 표시측정();
  const 까닭 = '의도한 listbox — 화면 검수에서 봄';
  const 넘김 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['g/index.html'], _쪽재기: 측정, 공개전점검건너뜀: 까닭 }));
  assert.equal(넘김.결과, '미리 보기', JSON.stringify(넘김.걸림));
  assert.equal(넘김.공개전점검.결과, '건너뜀');
  assert.equal(측정.본.length, 0, '건너뛰면 재지 않는다');
  assert.ok(넘김.알림.some((x) => x.검사 === '공개 전 점검' && x.이유.includes(`건너뜀 — ${까닭}`)));
  const 글줄 = 속.올리기글(넘김, ['올리기', '--원본', 로컬, 'g/index.html', '--공개전점검건너뜀', 까닭]);
  assert.match(글줄, /공개 전 점검 — 건너뜀: 의도한 listbox/);
  assert.match(글줄, /--공개전점검건너뜀 "의도한 listbox — 화면 검수에서 봄" .*--실행 --계획 [0-9a-f]{12}/, '올리는 명령에도 까닭이 그대로 실린다');
  const 서버 = await 공개서버(t);
  서버.파일.set('g/index.html', Buffer.from(새));
  const 올림 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['g/index.html'], _쪽재기: 측정, 공개전점검건너뜀: 까닭,
    실행: true, 계획: 넘김.계획, 메시지: 'g 쪽 listbox', 주소: 서버.주소, 기다림: 0.1, 간격: 0.2 }));
  assert.equal(올림.결과, '올림', JSON.stringify({ 이유: 올림.이유, 걸림: 올림.걸림 }));
  assert.equal(공.og('log', '-1', '--format=%B', 'main').toString().trim(), `g 쪽 listbox\n\n공개 전 점검 건너뜀: ${까닭}`);
  // 크롬을 못 띄우는 PC: 막지 않고 「못 잼」을 알린다
  const 못 = await 도구.올리기(공.옵션({ 원본: 공.로컬('빌드2', { 'g/index.html': '<main>또<!--치명:button-name:#go--></main>\n' }), 항목: ['g/index.html'],
    _쪽재기: null, _브라우저열기: async () => { throw new Error('크롬을 못 찾았다 (SYNK_CHROME 으로 경로를 줄 수 있다)'); } }));
  assert.equal(못.결과, '미리 보기', JSON.stringify(못.걸림));
  assert.equal(못.공개전점검.결과, '못 잼');
  assert.ok(못.알림.some((x) => x.검사 === '공개 전 점검' && /못 잼 — 크롬을 못 찾았다/.test(x.이유)));
  assert.match(속.올리기글(못, ['올리기']), /공개 전 점검 — 못 잼: 크롬을 못 찾았다/);
  // 까닭 없는 건너뜀은 사용법 오류(커밋 메시지에 남길 말이 없다)
  assert.throws(() => 도구.인자읽기(['올리기', 'a=b', '--공개전점검건너뜀']), /뒤에 값이 없다/);
  assert.throws(() => 도구.인자읽기(['올리기', 'a=b', '--공개전점검건너뜀', '--실행']), /까닭을 적는다/);
  assert.throws(() => 도구.인자읽기(['올리기', 'a=b', '--공개전점검건너뜀', '  ']), /까닭을 적는다/);
  assert.equal(도구.인자읽기(['올리기', 'a=b', '--공개전점검건너뜀', '의도']).공개전점검건너뜀, '의도');
  await assert.rejects(원도구.올리기(공.옵션({ 원본: 로컬, 항목: ['g/index.html'], 공개전점검건너뜀: ' ' })), /까닭을 적는다/);
});

test('공개 전 점검 읽개: 처음 읽을 때 git cat-file을 띄우고, 닫기는 그 git이 끝난 뒤에 돌아간다(사본 폴더를 쥔 채 동기 일로 넘어가지 않는다)', async (t) => {
  const 공 = 새공개본(t, { 'a/index.html': '<main>a</main>\n' });
  await 도구.올리기(공.옵션({ 원본: 공.로컬('빌드', { 'a/index.html': '<main>b</main>\n' }), 항목: ['a/index.html'] })); // 도구 사본을 만든다
  const git = 속.git도구(공.사본);
  const oid = git.글(['rev-parse', 'refs/remotes/origin/main:a/index.html']);
  const 안읽음 = 속.차례읽개(git);
  await 안읽음.닫기(); // 읽지 않았으면 git을 띄우지 않는다
  const 읽개 = 속.차례읽개(git);
  assert.equal((await 읽개.읽기(oid)).toString(), '<main>a</main>\n');
  assert.equal(await 읽개.읽기('0'.repeat(40)), null, '사본에 없는 blob은 null');
  await 읽개.닫기();
  // 닫기 바로 뒤 이벤트 고리를 돌리지 않고 사본 폴더를 옮긴다 — 11-08 실측: stdin.end()만 하고 돌아가면 git이 살아 남아 Windows가 그 폴더를 못 옮긴다
  fs.renameSync(공.사본, `${공.사본}-옮김`);
  fs.renameSync(`${공.사본}-옮김`, 공.사본);
  await assert.rejects(읽개.읽기(oid), /닫았다/);
});

test('공개 전 점검: --실행도 push 전에 다시 잰다 — 미리 보기 뒤 걸리면 커밋 · push 없이 걸림', async (t) => {
  const 공 = 새공개본(t, { 'g/index.html': '<main>옛</main>\n' });
  const 로컬 = 공.로컬('빌드', { 'g/index.html': '<main>새</main>\n' });
  const 후보 = 공.후보폴더();
  const 입력 = 공.옵션({ 원본: 로컬, 항목: ['g/index.html'], 후보폴더: 후보 });
  const 미리 = await 원도구.올리기(입력);
  assert.equal(미리.결과, '미리 보기');
  assert.equal(미리.공개전점검.결과, '통과');
  const 검수 = await 검수증거({ 저장소: 공.작업, 바탕: 공.바탕, 배포후보: 후보, 폴더: path.join(공.뿌리, 'review') });
  // 그사이 이 PC의 측정이 새 오류를 본다(예: 미리 보기 뒤에 바뀐 판정 · 가끔 나는 오류가 이번엔 남)
  const 막는측정 = async (일) => ({ 주소: 일.주소, 실림: true, 오류: 일.판 === '후보' ? [{ 말: 'TypeError: x', 곳: '', 열쇠: 'TypeError: x', 수: 1 }] : [], 콘솔: [],
    axe: { 좁은: { 어긴것: [] }, 넓은: { 어긴것: [] } }, 문제: null });
  const r = await 원도구.올리기({ ...입력, 후보폴더: undefined, 실행: true, 계획: 미리.계획, 메시지: 'x', 검수, _쪽재기: 막는측정 });
  assert.equal(r.결과, '걸림');
  assert.ok(r.걸림.some((x) => x.검사 === '공개 전 점검' && /TypeError: x/.test(x.이유)));
  assert.equal(공.머리(), 공.바탕, '걸리면 push하지 않는다');
});

test('관문 모듈: 진짜 공개는 검수 · 점검 모듈이 origin/master와 다르면 사본을 열기 전에 멈춘다 — 판정기 앞머리 git diff는 공개.js만 본다(2026-11-09)', async () => {
  const 속 = 원도구._시험;
  // 공개.js에서 따라가며 부르는 저장소 안 모듈은 다 목록에 있어야 한다 — 새 모듈을 부르면 여기서 걸려 목록(과 허용 줄의 설명)을 함께 본다.
  // 검수자를 부르는 통로와 끝 stderr 안내(현장주입.js)는 --실행의 판정에 안 쓰여 뺀다.
  // tools/lib/오픈AI키.mjs는 GPT 구독 몫이 다 찬 날 검수 도구가 GPT 검수자를 API 크레딧으로 부르는 통로다(12-02). 확인 · 증명 판정은 이 모듈을 쓰지 않는다.
  // tools/lib/클로드구독계정.js는 Claude 검수자의 구독 10계정 순환 · 무료 API 크레딧 호출 통로다(12-03). 확인 · 증명 판정은 이 모듈을 쓰지 않는다.
  // tools/lib/agy계정.js는 카본 검수자의 다중 agy 계정 순환 · 역할 차례 호출 통로다(12-07). 확인 · 증명 판정은 이 모듈을 쓰지 않는다.
  // tools/lib/카본웹부르기.js는 카본 검수자를 Gemini Ultra 웹 줄로 부르는 통로다(12-16). 검수묶음.mjs의 「카본」 명령 안에서만 부르고, 확인 · 증명 판정은 이 모듈을 쓰지 않는다(웹 답의 모델 이름도 검수묶음.mjs 안 상수로 본다).
  // tools/lib/고유학습포집.js(와 그 아래 원장스풀러.js)는 검수묶음.mjs를 직접 실행한 「확인」 명령만 통과한 고침을 학습 스풀에 남기는 Fail-Open 통로다(12-12).
  // 공개.js는 검수묶음에서 검수확인 · 보이는이름만 가져오므로 확인 · 증명 판정은 이 모듈을 쓰지 않는다(관문모듈에 넣으면 이 모듈을 고치는 세션마다 공개가 멈춘다).
  // tools/lib/검수고유진단.js(와 그 아래 판단모델연결.js·판단모델.js·cortex-common.cjs)도 검수묶음.mjs를 직접 실행한 「확인」·「집계」 명령만 통과한 사슬에 읽기 전용 Guard 자문을 덧붙이는 Fail-Open 통로다(12-17).
  // desktop/src/claude-auth-lock.cjs는 Claude 검수자를 부를 때(CLAUDE단건부르기)만 계정 폴더 격리 · 활성 세션 잠금을 거는 통로다(f98d026 12-13). 확인 · 증명 판정은 이 모듈을 쓰지 않는다.
  // desktop/tools/update-signing.cjs는 PC 앱 공개 도구가 피드에 서명할 때만 쓰는 모듈이다(12-16). 공개.js는 그 도구의 판 번호 줄 맞춤만 쓰고 서명 · 판정은 이 모듈을 거치지 않는다.
  // desktop/src/platform-update.cjs는 PC 앱 공개 도구가 판을 낼 때 피드 모양 검사(validateRelease)에만 쓴다(12-16). 공개.js의 판 번호 줄 맞춤과 피드 읽기(PC피드읽기)는 이 모듈을 거치지 않는다.
  //   그 도구는 이 모듈을 「있으면 저장소 자리, 없으면 공개 사본 자리」의 조건부 require로 부르므로 아래 따라가기가 그 꼴도 읽는다(교차 검수 GA5).
  const 통로 = new Set(['tools/codex계정.js', 'desktop/src/ai-subscriptions.cjs', 'tools/lib/그록호출.js', 'tools/lib/제미나이구독호출.js', 'tools/lib/오픈AI키.mjs', 'tools/lib/클로드구독계정.js', 'tools/lib/agy계정.js', 'tools/lib/카본웹부르기.js', 'tools/현장주입.js', 'tools/lib/고유학습포집.js', 'tools/lib/검수고유진단.js', 'desktop/src/claude-auth-lock.cjs', 'desktop/tools/update-signing.cjs', 'desktop/src/platform-update.cjs']);
  // 검수 준비·다시에서만 도는 개발 시험의 지연 호출 두 곳이다. 모듈 자체를 통로 목록에 넣지 않는다.
  // 시험돌리기 밖에서 같은 모듈을 다시 부르면 원래의 관문 의존성 검사가 그대로 따라간다.
  const { 시험돌리기 } = await import('../tools/검수묶음.mjs');
  const 시험본문 = 시험돌리기.toString();
  const 시험전용 = new Set(['./일꾼시험.js', './lib/관련시험몰이.cjs']);
  const 확인한호출 = [], 조건부 = [];
  const 본 = new Set(), 줄 = ['tools/공개.js'];
  while (줄.length) {
    const 파일 = 줄.pop();
    if (본.has(파일) || 통로.has(파일)) continue;
    본.add(파일);
    const 글 = fs.readFileSync(path.join(REPO, 파일), 'utf8');
    for (const m of 글.matchAll(/(?:require|import)\(\s*'(\.{1,2}\/[^']+)'\s*\)|from\s+'(\.{1,2}\/[^']+)'|require\(\s*fs\.existsSync\(\s*path\.join\(\s*__dirname\s*,\s*'(\.{1,2}\/[^']+)'\s*\)\s*\)\s*\?/g)) {
      if (m[3]) 조건부.push(`${파일} → ${m[3]}`);
      if (파일 === 'tools/검수묶음.mjs' && 시험전용.has(m[1])) {
        const 시작 = 글.indexOf(시험본문);
        assert.notEqual(시작, -1, '실제 개발 시험 함수의 범위를 확인한다');
        if (m.index >= 시작 && m.index + m[0].length <= 시작 + 시험본문.length && m[0].startsWith('require(')) {
          확인한호출.push(m[1]);
          continue;
        }
      }
      줄.push(path.posix.join(path.posix.dirname(파일), m[1] || m[2] || m[3]));
    }
  }
  assert.deepEqual(확인한호출.sort(), [...시험전용].sort(), '개발 시험 전용 호출 두 곳만 구분한다');
  assert.deepEqual(조건부, ['desktop/tools/publish-platform-release.cjs → ../src/platform-update.cjs'], 'PC 앱 공개 도구의 조건부 require도 따라간다');
  본.delete('tools/공개.js');
  assert.deepEqual([...본].sort(), 속.관문모듈.filter((p) => !p.endsWith('.json')).sort(), '관문모듈과 실제로 따라가며 부르는 모듈이 같다');
  const 도구글 = fs.readFileSync(path.join(REPO, 'tools', '공개.js'), 'utf8');
  assert.match(도구글, /'lib', '거둔말\.json'/, 'fs로 읽는 거둔 말 규칙도 목록에 둔 까닭');

  const 불림 = [];
  const tracked = 속.관문모듈.join('\0') + '\0';
  assert.deepEqual(속.관문모듈다름((인자) => { 불림.push(인자); return { status: 0, stdout: 인자[0] === 'ls-tree' ? tracked : '' }; }), []);
  assert.deepEqual(불림[0].slice(0, 5), ['diff', '--name-only', '-z', 'origin/master', '--']);
  assert.deepEqual(불림[0].slice(5), 속.관문모듈.map((p) => `:/${p}`), '저장소 뿌리 기준으로 견준다');
  assert.deepEqual(속.관문모듈다름(([cmd]) => ({ status: 0, stdout: cmd === 'ls-tree' ? tracked : 'tools/검수묶음.mjs\0tools/lib/검수증명.mjs\0' })), ['tools/검수묶음.mjs', 'tools/lib/검수증명.mjs']);
  const localOnly = 'tools/lib/PC백엔드후보.mjs';
  assert.deepEqual(속.관문모듈다름(([cmd]) => ({ status: 0, stdout: cmd === 'ls-tree' ? tracked.replace(localOnly + '\0', '') : '' })), [localOnly]);

  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '공개-관문-'));
  try {
    const 파일 = path.join(방, 'a.txt');
    fs.writeFileSync(파일, 'x');
    const 사본 = path.join(방, '사본');
    const 입력 = { 항목: [`a.txt=${파일}`], 실행: true, 계획: 'abc', 메시지: 'x', 검수: 'y', 사본 };
    const 다름 = await 원도구.올리기({ ...입력, _관문모듈다름: () => ['tools/검수묶음.mjs'] });
    assert.equal(다름.결과, '멈춤');
    assert.match(다름.이유, /tools\/검수묶음\.mjs/);
    assert.match(다름.이유, /따라가기/, '뒤처졌을 때의 길을 함께 보인다');
    assert.ok(!fs.existsSync(사본), '멈출 때 사본(원격)을 건드리지 않는다');
    // 못 견주면 통과가 아니다(origin/master가 없는 곳 등)
    const 못봄 = await 원도구.올리기({ ...입력, _관문모듈다름: () => 속.관문모듈다름(() => ({ status: 128, stderr: "fatal: bad revision 'origin/master'" })) });
    assert.equal(못봄.결과, '멈춤');
    assert.match(못봄.이유, /견주지 못했다 — fatal: bad revision/);
    assert.ok(!fs.existsSync(사본));
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

test('공용 작업본에서 상대 경로로 git에 없는 파일을 올리려 하면 멈추고, 추적 파일 · 공용 밖 · 절대 경로 · 세션 사본은 지나간다', (t) => {
  const 속 = 원도구._시험;
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-publish-common-'));
  const 앞자리 = process.cwd();
  t.after(() => { process.chdir(앞자리); fs.rmSync(방, { recursive: true, force: true, maxRetries: 5 }); });
  const 공용 = path.join(방, 'main'), 사본 = path.join(방, 'copy'), 밖 = path.join(방, 'other');
  const 쓰기 = (뿌리, 경로) => { const f = path.join(뿌리, 경로); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x\n'); };
  쓰기(공용, '문서/추적.html');
  쓰기(공용, '섞임/추적.html');
  쓰기(공용, 'Docs/Tracked.html');
  const g = (...a) => execFileSync('git', ['-C', 공용, '-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', ...a], { stdio: ['pipe', 'pipe', 'pipe'] });
  g('init', '-q');
  g('add', '-A');
  g('commit', '-qm', '바탕');
  쓰기(공용, 'dist/prompts/index.html');     // 공용 작업본에 남은 옛 빌드
  쓰기(공용, '섞임/새것.html');
  쓰기(사본, 'dist/prompts/index.html');     // 세션 사본의 새 빌드
  쓰기(밖, 'x.html');
  const 자리 = { 공용, cwd: 공용 };

  process.chdir(공용);
  assert.throws(() => 속.항목모으기({ 원본: 'dist', 항목: ['prompts'] }, 자리), /git에 없는 파일 1개.*dist\/prompts\/index\.html.*절대 경로/);
  assert.throws(() => 속.항목모으기({ 원본: 'dist', 항목: ['.'] }, 자리), /git에 없는 파일 1개/);
  assert.throws(() => 속.항목모으기({ 항목: ['a.html=dist/prompts/index.html'] }, 자리), /git에 없는 파일 1개/);
  assert.throws(() => 속.항목모으기({ 원본: '.', 항목: ['섞임'] }, 자리), /git에 없는 파일 1개.*섞임\/새것\.html/);
  assert.equal(속.항목모으기({ 항목: ['a.html=문서/추적.html'] }, 자리).올릴.size, 1);
  assert.equal(속.항목모으기({ 원본: '문서', 항목: ['.'] }, 자리).올릴.size, 1);
  assert.equal(속.항목모으기({ 항목: [`a.html=${path.join('..', 'other', 'x.html')}`] }, 자리).올릴.size, 1);
  assert.equal(속.항목모으기({ 원본: path.join(공용, 'dist'), 항목: ['prompts'] }, 자리).올릴.size, 1);
  assert.equal(속.항목모으기({ 원본: path.join(사본, 'dist'), 항목: ['prompts'] }, 자리).올릴.get('prompts/index.html'), path.join(사본, 'dist', 'prompts', 'index.html'));

  process.chdir(사본);
  assert.equal(속.항목모으기({ 원본: 'dist', 항목: ['prompts'] }, { 공용, cwd: 사본 }).올릴.size, 1);

  // 윈도우에서 대소문자만 다른 경로는 같은 추적 파일이다(GPT 검수 GA2)
  process.chdir(공용);
  if (process.platform === 'win32') assert.equal(속.항목모으기({ 항목: ['a.html=docs/TRACKED.html'] }, 자리).올릴.size, 1);

  // 기본 길: 도구 자리에서 git에 물어 공용 작업본을 찾는다 — GIT_CEILING_DIRECTORIES가 있어도, 워크트리의 도구로 불러도(GPT 검수 GA1)
  const 천장앞 = process.env.GIT_CEILING_DIRECTORIES;
  t.after(() => { if (천장앞 === undefined) delete process.env.GIT_CEILING_DIRECTORIES; else process.env.GIT_CEILING_DIRECTORIES = 천장앞; });
  const 옛빌드 = { 원본: 'dist', 항목: ['prompts'] };
  delete process.env.GIT_CEILING_DIRECTORIES;
  assert.throws(() => 속.항목모으기(옛빌드, { 도구자리: 공용, cwd: 공용 }), /git에 없는 파일 1개/);
  process.env.GIT_CEILING_DIRECTORIES = 공용;
  assert.throws(() => 속.항목모으기(옛빌드, { 도구자리: 공용, cwd: 공용 }), /git에 없는 파일 1개/);
  delete process.env.GIT_CEILING_DIRECTORIES;
  const 일감 = path.join(방, 'wt');
  g('worktree', 'add', '-q', 일감);
  assert.throws(() => 속.항목모으기(옛빌드, { 도구자리: 일감, cwd: 공용 }), /git에 없는 파일 1개/, '워크트리의 도구로 공용 작업본에서 불러도 막는다');
  process.chdir(사본);
  assert.equal(속.항목모으기(옛빌드, { 도구자리: 일감, cwd: 사본 }).올릴.size, 1, '공용 작업본이 아닌 자리에서 부른 것');
  assert.equal(속.항목모으기(옛빌드, { 도구자리: 사본, cwd: 사본 }).올릴.size, 1, '저장소 밖의 도구');

  // git을 못 읽으면 지나가지 않는다 — 추적 파일인지 모르는 채 올리지 않는다
  process.chdir(공용);
  fs.rmSync(path.join(공용, '.git'), { recursive: true, force: true, maxRetries: 5 });
  fs.writeFileSync(path.join(공용, '.git'), 'gitdir: 없는/자리\n');
  assert.throws(() => 속.항목모으기({ 항목: ['a.html=문서/추적.html'] }, 자리), /추적 파일을 못 읽었다/);
  assert.throws(() => 속.항목모으기({ 항목: ['a.html=문서/추적.html'] }, { 도구자리: 공용, cwd: 공용 }), /공용 작업본을 못 찾았다/);
});

test('검색엔진 알림(12-16): 바이트 대조가 통과하면 내 판으로 바뀐 쪽만 넘기고, 대조가 실패하면 넘기지 않는다', async (t) => {
  const 공 = 새공개본(t, { 'index.html': '<p>홈</p>\n', 'a/index.html': '<p>a</p>\n' });
  const 받기 = async (u) => {
    const p = decodeURIComponent(new URL(u).pathname.slice(1));
    return 공.있나(p) ? { 상태: 200, 버퍼: 공.파일(p), 머리: '' } : { 상태: 404, 버퍼: Buffer.alloc(0), 머리: '' };
  };
  const 넘긴 = [];
  const _색인알리기 = async (쪽) => { 넘긴.push([...쪽].sort()); return { 알린쪽: ['https://synk.im/a/', 'https://synk.im/b/'], 뺀쪽: [], 문제: [], 결과: [{ name: '네이버', status: 200 }, { name: '빙과 그 밖', status: 202 }] }; };
  const 항목 = ['a/index.html', 'b/index.html', 'site.css'];
  const 원본 = 공.로컬('새', { 'a/index.html': '<p>새 a</p>\n', 'b/index.html': '<p>b</p>\n', 'site.css': 'b{}\n' });
  const 미리 = await 도구.올리기(공.옵션({ 원본, 항목 }));
  assert.deepEqual(미리.걸림, []);
  const 올림 = await 도구.올리기(공.옵션({ 원본, 항목, 실행: true, 계획: 미리.계획, 메시지: '색인 알림', 기다림: 0.05, 간격: 0.1, 받기, _색인알리기 }));
  assert.equal(올림.결과, '올림');
  assert.deepEqual(넘긴, [['a/index.html', 'b/index.html', 'site.css']], '지우지 않은 내 파일만 넘긴다(HTML 고르기는 indexnow.mjs가 한다)');
  assert.match(속.올리기글(올림, []), /검색엔진 알림: 2쪽 — 네이버 200 · 빙과 그 밖 202/);
  // 대조가 시간 안에 같아지지 않으면(쪽이 아직 나가지 않았다) 알리지 않는다
  const 원본2 = 공.로컬('새2', { 'a/index.html': '<p>또 a</p>\n' });
  const 미리2 = await 도구.올리기(공.옵션({ 원본: 원본2, 항목: ['a/index.html'] }));
  const 덜됨 = await 도구.올리기(공.옵션({ 원본: 원본2, 항목: ['a/index.html'], 실행: true, 계획: 미리2.계획, 메시지: '대조 실패', 기다림: 0.01, 간격: 0.1, _색인알리기 }));
  assert.equal(덜됨.결과, '올림·확인 덜 됨');
  assert.equal(넘긴.length, 1);
  assert.equal(덜됨.색인알림, undefined);
});

test('검색엔진 알림(12-16): 진짜 synk.im 공개가 아니거나 끄면 보내지 않고, 결과 글은 공개를 되돌리지 않는다고 알린다', async () => {
  const 항목 = [{ 경로: 'a/index.html', 후: 'x', 종류: '바꿈' }, { 경로: 'b/index.html', 후: 'y', 종류: '토큰' }, { 경로: 'c/index.html', 후: null, 종류: '지움' }];
  // 막는 조건을 하나씩 따로 본다 — 이 시험 자체가 node --test 안이라 환경을 비워 주지 않으면 앞 조건이 빠져도 통과한다
  assert.match(속.색인건너뜀({ 주소: 'http://127.0.0.1:9' }, {}), /--주소/);
  assert.match(속.색인건너뜀({ 받기: async () => ({}) }, {}), /받기를 끼운/);
  assert.match(속.색인건너뜀({}, { NODE_TEST_CONTEXT: 'child-v8' }), /node --test/);
  assert.equal(속.색인건너뜀({ 색인알림안함: true }, {}), '--색인알림안함');
  assert.equal(속.색인건너뜀({}, {}), null, '진짜 공개는 보낸다');
  assert.match((await 속.색인알리기(항목, {})).건너뜀, /진짜 synk\.im 공개가 아니다/, 'node --test 안에서는 보내지 않는다');
  assert.deepEqual(await 속.색인알리기(항목, { 색인알림안함: true }), { 건너뜀: '--색인알림안함' });
  let 받은;
  await 속.색인알리기(항목, { _색인알리기: async (쪽) => { 받은 = 쪽; return {}; } });
  assert.deepEqual(받은, ['a/index.html'], '?v= 꼬리표만 바뀐 쪽과 지운 쪽은 넘기지 않는다');
  assert.equal(도구.인자읽기(['올리기', 'a', '--색인알림안함']).색인알림안함, true);
  assert.match(속.색인알림글({ 오류: '90초 안에 끝나지 않았다' }), /못 보냄 — 90초.*공개는 그대로다/);
  assert.match(속.색인알림글({ 알린쪽: [], 뺀쪽: ['https://synk.im/x/ — noindex'], 문제: [], 결과: [] }), /알릴 쪽 없음 · 뺀 쪽 1개/);
  assert.match(속.색인알림글({ 알린쪽: [], 뺀쪽: [], 문제: ['열쇠 파일이 공개돼 있지 않다'], 결과: [] }), /안 보냄 — 열쇠 파일/);
  assert.match(속.색인알림글({ 알린쪽: ['u'], 뺀쪽: [], 문제: [], 결과: [{ name: '네이버', status: 500 }, { name: '빙', status: 200 }] }), /1쪽 — 네이버 500.*손으로/);
  const 안보냄 = 속.색인결과({ 알릴쪽: ['u'], 뺀쪽: [], 문제: ['열쇠 파일'], 결과: [] });
  assert.deepEqual(안보냄.알린쪽, [], '보내지 않은 주소를 알린 쪽으로 적지 않는다');
  assert.match(속.색인알림글(속.색인결과({ 알릴쪽: ['u'], 뺀쪽: [], 문제: [], 결과: [{ name: '네이버', status: 500 }] })), /못 보냄 — 네이버 500/);
  assert.deepEqual(속.색인결과({ 알릴쪽: ['u'], 뺀쪽: [], 문제: [], 결과: [{ name: '네이버', status: 202 }] }).알린쪽, ['u']);
  assert.match(속.단계명령(['올리기', 'a', '--색인알림안함', '--실행'], ['a/x.js']), /--색인알림안함/, '나눠 올리는 명령에도 끈 선택이 남는다');
});
