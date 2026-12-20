'use strict';
/* 공개 도구(tools/공개.js — synk.im 공개 저장소 main에 내 파일만 얹어 올린다) 시험의 공용 판이다. tests/공개.test.js와 tests/공개_*.test.js가 함께 쓴다.
 * 임시 bare 원격(file://, 부분 클론 허용)·로컬 HTTP 서버(공개 주소 흉내)·가짜 gh로 잰다.
 * 실제 synk-policy·synk.im·GitHub·전역 git 설정은 건드리지 않는다.
 *
 * 나눈 까닭(12-20): 한 파일 82건이 한 실행기에서 차례로 돌았다. 이 PC가 한가한 새벽에도 11~14분이라, 조금만 바쁘면 깨진 시험이 없는데도 올리기의
 *   시험 시간 한도(그때 15분)를 넘겨 다른 세션의 올리기까지 멈췄다(docs/현장노트/git_줄끝_잠금.md 「공개 시험 나눔」).
 * 나눈 기준은 시험이 띄우는 프로세스 수다. 윈도우에서는 이 수가 걸리는 시간을 거의 정한다. 12-20에 82건이 6,450개쯤 띄웠고 조각마다 400개를 넘지 않게
 *   모았다. 새 시험은 같은 것을 보는 조각에 넣되, 그 조각이 400개를 넘으면 새 조각으로 나눈다(세는 법은 tools/시험자식세기.cjs 머리).
 * 자리:
 *   · 공개 — 검사 규칙과 작은 함수, 사용법과 명령줄, 채우기, 관문 모듈 목록, 공용 작업본 자리
 *   · 공개_미리보기, _세방향, _앱묶음, _토큰 — 실제 올리기를 부르지 않는 시험. 검수 도구를 불러오지 않으므로, 검수 쪽 모듈만 고친 올리기에서는 이 PC가
 *     다시 돌지 않는다. 실제 올리기(실행: true)를 부르는 시험은 이 넷에 넣지 않는다.
 *   · 공개_이름엇갈림, _PC앱판, _피드 — import 이름 엇갈림, PC 앱 판 번호 줄, 피드의 판
 *   · 공개_검수관문, _검수관문_사슬, _검수관문_생성물 — 검수 증거와 올릴 후보 대조
 *   · 공개_실행, _경합, _바이트대조, _색인알림 — 올리기와 그사이 바뀐 것, 올린 뒤 공개 주소 대조와 검색엔진 알림
 *   · 공개_배포점검, _기준이미지, _공개전점검 — 배포 점검 기다리기와 기준 이미지, push 전 점검
 *   · 공개_배포유실, _배포유실_간격, _배포유실_바뀜, _배포유실_올리기 — Pages 배포가 사라졌을 때(tests/lib/공개유실판.cjs도 쓴다)
 * 조각 머리에는 다른 시험 파일의 경로를 적지 않는다. 적으면 그 파일을 고칠 때마다 이 조각까지 「글에 경로」로 뽑힌다.
 * 이 판의 글을 고칠 때는 tools/lib/서버못본시험.cjs의 환경무늬도 본다. 그 낱말이 이 판에 있어서 이 판을 쓰는 시험을 이 PC가 이름으로 다시 돈다. 공개는 늘
 *   이 PC에서 하므로 나누면서 그대로 두었다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '../..');
const 원도구 = require('../../tools/공개.js');
const { 검수증거, 다시증거 } = require('./검수증명.js');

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

const 빠른 = require('./git빠른픽스처.js');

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

const 후보읽기 = (폴더, p) => fs.readFileSync(path.join(폴더, ...p.split('/')));
const 종류들 = (r) => Object.fromEntries(r.항목.map((x) => [x.경로, x.종류]));

module.exports = {
  REPO, 원도구, 검수증거, 다시증거, 도구, 속, 블롭id, sha, sha12, 글, 쓰기, 점검원문, 새공개본, 공개서버, 가짜gh, 실행, 후보읽기, 종류들,
};
