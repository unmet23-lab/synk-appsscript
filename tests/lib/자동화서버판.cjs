'use strict';
/* 자동화 전용 서버(tools/자동화서버) 시험의 공용 판이다. tests/자동화서버.test.js와 이름 뒤에 _가 붙은 파일들이 함께 쓴다(12-19 한 파일을 나누며 옮김).
 * 실제 임시 git 저장소(seed · origin · 서버 리포)와 작업 맥락, 가짜 Gmail, 가짜 응답을 내준다. 네트워크 · SSH · 실제 키는 쓰지 않는다.
 * 나눈 까닭: 한 파일 232건이 한 실행기에서 차례로 돌아 CPU가 다 찬 낮의 이 PC에서 91분 55초 걸렸다(그때 올리기 한도는 15분이었다). 맨 위 훅이
 *   운영체제를 보고 갈려 뽑힐 때마다 파일째 이 PC 몫이 됐다. 2주 커밋으로 세면 자동화서버를 고친 것은 49개인데, 시험 글에 적힌 가짜 파일 이름이
 *   실제 파일과 같거나 받기.cjs가 부르는 모듈 수백 개 가운데 하나가 바뀌어 505개에 더 뽑혔다(docs/현장노트/git_줄끝_잠금.md 「자동화서버 시험 나눔」).
 * 나눈 자리: 무엇이 그 코드를 돌리느냐로 가른다.
 *   · 서버 판(이 파일) — 리눅스 자동화 서버에서만 도는 코드의 시험이다. 이름에 아무것도 안 붙은 파일(작업 흐름 · 공통 · 클로드실행)과 _패치, _팁,
 *     _시험고르기, _메일훑기, _답장초안이 쓴다. 일꾼 서버와 CI가 온전히 보므로 이 PC는 운영체제에 따라 갈리는 몇 건만 이름으로 돈다. 그래서 이 파일에는
 *     tools/lib/서버못본시험.cjs의 환경무늬에 드는 낱말을 주석에도 적지 않는다. 적으면 이 판을 쓰는 시험이 모두 이 PC 몫으로 간다.
 *   · PC 판(자동화서버PC판.cjs과 그것을 넓힌 자동화서버받기판.cjs · 자동화서버정리판.cjs) — 이 PC에서 도는 코드와, Git Bash로 돌리는 서버준비.sh의
 *     시험이다. _받기*, _손글씨이름*, _설치, _서버준비*, _디스크정리_*가 쓰고 이 PC에서도 모두 돈다.
 * 새 시험도 이 기준으로 넣는다. 실제 저장소 파일과 이름이 같은 가짜 파일(tools/관련시험.js · AGENTS.md · config 따위)을 글에 적으면 그 파일을
 *   고친 올리기마다 조각이 뽑히니, 그런 시험은 이미 그 이름을 쓰는 짧은 조각에 둔다.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const REPO = path.resolve(__dirname, '../..');
const AUTO = path.join(REPO, 'tools', '자동화서버');
const imp = (rel) => import(pathToFileURL(path.join(AUTO, rel)).href);
// 관문(tools/관련시험.js)은 도움 모듈에서 이 꼴로 적은 경로만 따라간다. 공통.mjs를 고치면 이 판을 쓰는 조각이 모두 뽑힌다.
const 공통길 = path.join(__dirname, '../../tools/자동화서버/lib/공통.mjs');

const 자리 = { 전용: null }; // PC 판이 시험용 드라이브 고르기를 넣는다(자동화서버PC판.cjs)
function 새폴더(name) {
  const prefix = `synk-auto-${name}-`;
  const 전용 = (name === 'world' || name === 'seed') && 자리.전용?.(prefix);
  return fs.realpathSync(전용 || fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
}
const 치우기 = (d) => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
function tmp(t, name) {
  const d = 새폴더(name);
  t.after(() => 치우기(d));
  return d;
}
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const 읽 = (f) => fs.readFileSync(f, 'utf8');
const 길 = (f) => f.replaceAll('\\', '/');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
function git(dir, ...args) {
  const r = spawnSync('git', ['-c', 'init.templateDir=', '-c', 'core.autocrlf=false', '-c', 'core.quotepath=false', '-c', 'user.name=t', '-c', 'user.email=t@invalid', '-C', dir, ...args], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

const 지금ms = Date.parse('2026-12-05T01:00:00Z'); // 토요일 10:00 KST
const 초 = Math.floor(지금ms / 1000);
const 가짜키 = (n) => `sk-ant-api03-${n}${'x'.repeat(24)}`;
const 번들 = (o = {}) => ({ schema: 'synk-claude-keys-bundle/v1', list: { 키: [{ 이름: 'A', 키파일: 'a.txt', 갱신일: 17 }, { 이름: 'B', 키파일: 'b.txt', 갱신일: 20 }], ...o.list }, keys: { 'a.txt': Buffer.from(가짜키('A')).toString('base64'), 'b.txt': Buffer.from(가짜키('B')).toString('base64'), ...o.keys } });

async function 서버폴더(t) {
  const d = tmp(t, 'world');
  const 공 = await import(pathToFileURL(공통길).href);
  const p = 공.경로({ SYNK_AUTO_ROOT: path.join(d, 'srv'), SYNK_AUTO_ETC: path.join(d, 'etc'), CREDENTIALS_DIRECTORY: path.join(d, 'cred') });
  for (const x of [p.runs, p.exports, p.data, p.etc, p.cred]) fs.mkdirSync(x, { recursive: true });
  for (const [n, v] of Object.entries({ 'claude-keys.json': JSON.stringify(번들()), 'telegram.env': 'TELEGRAM_BOT_TOKEN=x\n', 'tip-ledger.json': '{}', 'tip-ledger-status.json': '{}', 'workspace.json': '{}', 'rsi-upload-token.json': '{}' })) write(path.join(p.cred, n), v);
  return { d, p, 공 };
}

function 시드만들기(seed, 파일들) {
  git(seed, 'init', '-q', '-b', 'master');
  const 기본 = { 'AGENTS.md': '# 안내\n', 'docs/참고카드/README.md': '# 카드\n', 'docs/오리진/작업장부.md': '# 장부\n\n| 날짜 | 회차 |\n|---|---|\n| 12-04 | 총괄 |\n', 'docs/오리진/판/old.md': '# 옛 장\n줄1\n', 'src/a.js': 'const a = 1;\n', '.gitignore': '.tmp/\n' };
  for (const [k, v] of Object.entries({ ...기본, ...파일들 })) write(path.join(seed, ...k.split('/')), v);
  git(seed, 'add', '-A'); git(seed, 'commit', '-q', '-m', 'seed');
}

function 저장소준비(seed, origin, repo, 파일들, 묶기 = false) {
  fs.mkdirSync(seed);
  시드만들기(seed, 파일들);
  // 여러 번 복사하는 기본판에서만 작은 객체들을 한 번 묶는다. 사본끼리 파일을 공유하지 않는다.
  if (묶기) git(seed, 'repack', '-adq');
  git(seed, 'clone', '-q', '--bare', seed, origin);
  git(seed, 'clone', '-q', origin, repo);
  return git(repo, 'rev-parse', 'HEAD');
}

// 기본 파일과 같은 Git 이력을 파일마다 한 번 만들고, 시험에는 색인과 참조까지 독립된 사본을 준다.
// 처음 쓰는 시험이 만들고 프로세스가 끝날 때 치운다. node:test 훅으로 만들면 관문이 이름으로 좁히지 못해 파일째 이 PC에서 돈다.
let 기본판, 기본머리;

/** Git을 쓰는 작업만 seed, origin과 서버 리포를 만든다. */
async function 세상(t, 파일들) {
  const { d, p, 공 } = await 서버폴더(t);
  const seed = path.join(d, 'seed'), origin = path.join(d, 'origin.git');
  let head;
  if (파일들) {
    head = 저장소준비(seed, origin, p.repo, 파일들);
  } else {
    if (!기본판) {
      기본판 = 새폴더('seed');
      process.once('exit', () => { try { 치우기(기본판); } catch (e) { console.warn('자동화서버 시험의 기본판을 못 치웠다', 기본판, e.code); } });
    }
    const 원본시드 = path.join(기본판, 'seed'), 원본원격 = path.join(기본판, 'origin.git'), 원본사본 = path.join(기본판, 'repo');
    if (!기본머리) {
      기본머리 = 저장소준비(원본시드, 원본원격, 원본사본, {}, true);
      git(원본원격, 'remote', 'set-url', 'origin', '../seed');
    }
    fs.cpSync(원본시드, seed, { recursive: true });
    fs.cpSync(원본원격, origin, { recursive: true });
    fs.cpSync(원본사본, p.repo, { recursive: true });
    git(p.repo, 'remote', 'set-url', 'origin', origin);
    head = 기본머리;
  }
  const 커밋 = (rel, text, msg) => { git(seed, 'pull', '-q', '--ff-only', origin, 'master'); write(path.join(seed, ...rel.split('/')), text); git(seed, 'add', '-A'); git(seed, 'commit', '-q', '-m', msg); git(seed, 'push', '-q', origin, 'master'); return git(seed, 'rev-parse', 'HEAD'); };
  // 여러 파일을 한 커밋 · 한 푸시로(실제 c.올리기처럼 — GC8)
  const 여럿커밋 = (files, msg) => { git(seed, 'pull', '-q', '--ff-only', origin, 'master'); for (const [rel, text] of Object.entries(files)) write(path.join(seed, ...rel.split('/')), text); git(seed, 'add', '-A'); git(seed, 'commit', '-q', '-m', msg); git(seed, 'push', '-q', origin, 'master'); return git(seed, 'rev-parse', 'HEAD'); };
  return { d, p, 공, origin, seed, 커밋, 여럿커밋, head };
}

// 작업 · 패치 시험에는 같은 origin의 독립된 로컬 클론이면 충분하다.
// 공용 리포에서 가져오는 동작과 격리는 tests/자동화서버.test.js의 임시워크트리만들기 통합 시험에서 직접 확인한다.
function 시험사본(w, id) {
  const dir = path.join(w.p.work, id + '-' + crypto.randomBytes(5).toString('hex'));
  fs.mkdirSync(w.p.work, { recursive: true });
  git(w.d, 'clone', '-q', w.origin, dir);
  return { dir, baseSha: git(dir, 'rev-parse', 'HEAD'), warning: null };
}

/** 서버가 낸 패치 하나를 exports에 만들고 패치 이름을 돌려준다. */
async function 냄(w, jobId, rel, text, key = crypto.randomUUID()) {
  const { 패치내보내기 } = await imp('lib/패치.mjs');
  const wt = 시험사본(w, jobId);
  write(path.join(wt.dir, ...rel.split('/')), text);
  const r = 패치내보내기(wt.dir, { jobId, targetKey: key, baseSha: wt.baseSha, commitMessage: `docs: ${jobId} 시험`, exportsDir: w.p.exports, stateDir: w.p.state, now: 지금ms });
  w.공.임시워크트리지우기(w.p, wt.dir);
  return r.patchId;
}

/** 작업 맥락: 아무것도 밖으로 나가지 않는다. */
// 작업 흐름 시험은 일시정지(paused)와 상관없이 그 작업의 흐름을 본다 — 일시정지는 자동화서버.test.js의 「paused」 시험이 따로 본다.
const 풀린목록 = () => ({ units: JSON.parse(fs.readFileSync(path.join(AUTO, '목록.json'), 'utf8')).units.map(({ paused, pauseReason, ...u }) => u) });
function 맥(w, o = {}) {
  const 보낸 = [], 부른 = [];
  const deps = {
    목록: 풀린목록(),
    p: w.p, env: { ...process.env, CREDENTIALS_DIRECTORY: w.p.cred }, now: () => o.now ?? 지금ms, log: () => {}, heavyWaitMs: 0,
    send: async (x) => { 보낸.push(x); return { ok: true }; },
    sync: () => ({ ok: true, head: w.head }),
    만들기: (id) => 시험사본(w, id),
    sandbox: (cmd, args) => ({ cmd, args }),
    selectTests: () => ({ 시험: ['tests/a.test.js'], 기록전용: false }),
    claude: async (a) => { 부른.push(a); return o.모델 ? (await o.모델(a)) || { 글: '요약' } : { 글: '요약' }; },
    ...o.deps,
  };
  return { deps, 보낸, 부른 };
}
const 성공 = { code: 0, out: '', err: '', ms: 1, timedOut: false };

const 응답 = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body), json: async () => body });
const 부족 = { error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } };

/** 가짜 Gmail: 계정(refresh token)마다 편지들. */
function 가짜메일(편지, { 실패 = [], 쪽크기 = 100, 늦춤ms = 0 } = {}) {
  const 물음 = [], 재기 = { inFlight: 0, maxInFlight: 0 };
  const fetch = async (url, o = {}) => {
    const u = new URL(url);
    if (u.hostname === 'oauth2.googleapis.com') { const rt = new URLSearchParams(o.body.toString()).get('refresh_token'); return 실패.includes(rt) ? 응답(400, { error: 'invalid_grant' }) : 응답(200, { access_token: `AT-${rt}` }); }
    const rt = o.headers.authorization.replace('Bearer AT-', '');
    const 함 = 편지[rt] || [];
    if (u.pathname.endsWith('/messages')) {
      const q = u.searchParams.get('q');
      물음.push({ rt, q });
      const after = Number(/after:(\d+)/.exec(q)[1]);
      // 실제 API처럼 최신순으로 끊어 주고 다음 쪽 표를 낸다(GB2 · CB1).
      const 크기 = Math.min(쪽크기, Number(u.searchParams.get('maxResults')) || 100), 앞 = Number(u.searchParams.get('pageToken') || 0);
      const 모두 = 함.filter((m) => m.t >= after).sort((a, b) => b.t - a.t);
      return 응답(200, { messages: 모두.slice(앞, 앞 + 크기).map((m) => ({ id: m.id })), ...(앞 + 크기 < 모두.length ? { nextPageToken: String(앞 + 크기) } : {}) });
    }
    재기.inFlight += 1; 재기.maxInFlight = Math.max(재기.maxInFlight, 재기.inFlight);
    if (늦춤ms) await new Promise((r) => setTimeout(r, 늦춤ms)); else await null;
    재기.inFlight -= 1;
    const m = 함.find((x) => x.id === u.pathname.split('/').pop());
    물음.push({ rt, id: m.id, format: u.searchParams.get('format'), fields: u.searchParams.get('fields'), headers: u.searchParams.getAll('metadataHeaders') });
    return 응답(200, { id: m.id, internalDate: String(m.t * 1000), snippet: m.snippet, payload: { headers: [{ name: 'From', value: m.from }, { name: 'Subject', value: m.subject }, ...(m.replyTo ? [{ name: 'Reply-To', value: m.replyTo }] : [])] } });
  };
  return { fetch, 물음, 재기 };
}
const 계정들 = (p, 이메일들) => write(path.join(p.cred, 'mail-accounts.json'), JSON.stringify({ schema: 'synk-auto-mail-accounts/v1', client: { id: 'cid', secret: 's' }, accounts: 이메일들.map((email) => ({ email, refreshToken: `rt-${email}` })) }));
const 통 = (id, t, o = {}) => ({ id, t, from: 'z@z.com', subject: `s-${id}`, snippet: '', ...o });

module.exports = { REPO, AUTO, imp, 자리, tmp, write, 읽, 길, sha, git, 지금ms, 초, 가짜키, 번들, 서버폴더, 세상, 시험사본, 냄, 풀린목록, 맥, 성공, 응답, 부족, 가짜메일, 계정들, 통 };
