'use strict';
// 수집 서버 줄 시험(gpt · grok · docs): 가짜 codex · grok · gws로 회차 셈, 도구 끄기 인자, 계정 몫과 멈춤, 판정 묶음, 문서 블록을 본다.
// 설계: docs/수집서버_24시간_설계.md 6-1 · 6-3 · 6-4 · 6-10(3판), 12-03 서버 설치 결정(도구 끄기 · gws · .ready).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const 코드 = path.resolve(__dirname, '../tools/수집서버');
const 부르기 = (상대) => import(pathToFileURL(path.join(코드, 상대)).href);
const { collectedStatusDoc } = require('../docs/마케팅/온라인마케팅지도/engagement/company/collected.mjs');

const 도구끄기 = ['--ignore-user-config', '--ignore-rules', '--disable', 'shell_tool', '--disable', 'apps', '--disable', 'plugins',
  '--disable', 'memories', '--disable', 'browser_use', '--disable', 'computer_use', '--disable', 'in_app_browser'];
const 비밀꼴 = /API_KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL/i;

/* ── 가짜 도구(시험 폴더에 .cjs로 쓴다 — 실행 함수가 node로 감싸 부른다) ─────────────── */

function 가짜codex() {
  const fs = require('node:fs');
  const path = require('node:path');
  const 설정 = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'codex.json'), 'utf8')); } catch { return {}; } })();
  const argv = process.argv.slice(2);
  const 계정 = path.basename(process.env.CODEX_HOME || '').replace(/^\.codex-/, '');
  const 기록 = (x) => fs.appendFileSync(path.join(__dirname, 'codex.log.jsonl'), JSON.stringify(x) + '\n');
  process.stdin.setEncoding('utf8');
  if (argv[0] === 'app-server') {
    const 몫 = (설정.quota || {})[계정] || {};
    기록({ mode: 'app-server', 계정 });
    let buf = '';
    process.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let m; try { m = JSON.parse(line); } catch { continue; }
        기록({ mode: 'rpc', 계정, method: m.method ?? null, id: m.id ?? null });
        // 메서드 이름으로 답한다 — 이름이 틀린 요청에는 JSON-RPC 오류를 돌려준다(id만 보고 답하지 않는다)
        if (m.method === 'initialize') process.stdout.write(JSON.stringify({ id: m.id, result: {} }) + '\n');
        else if (m.method === 'account/rateLimits/read') {
          process.stdout.write(JSON.stringify({ id: m.id, result: { rateLimits: {
            primary: { usedPercent: 몫.session ?? 1, windowDurationMins: 300, resetsAt: 몫.sessionResetsAt ?? null },
            secondary: { usedPercent: 몫.weekly ?? 1, windowDurationMins: 10080, resetsAt: 몫.weeklyResetsAt ?? null },
          } } }) + '\n');
        } else if (m.id != null) process.stdout.write(JSON.stringify({ id: m.id, error: { code: -32601, message: 'Method not found' } }) + '\n');
      }
    });
    process.stdin.on('end', () => process.exit(0));
    return;
  }
  let 프롬프트 = '';
  process.stdin.on('data', (d) => { 프롬프트 += d; });
  process.stdin.on('end', () => {
    const 답파일 = argv[argv.indexOf('-o') + 1];
    const 판정 = argv.includes('web_search="disabled"');
    const 할일 = (설정.exec || {})[계정] || (설정.exec || {})['*'] || 'answer';
    기록({ mode: 'exec', 계정, 할일, argv, codexHome: process.env.CODEX_HOME, home: process.env.HOME, envKeys: Object.keys(process.env), cwd: process.cwd(), 판정, 프롬프트 });
    if (할일 === 'sleep') { setTimeout(() => {}, 60000); return; }
    if (할일 === 'quota') { process.stdout.write(JSON.stringify({ type: 'error', message: "You've hit your usage limit. Upgrade to Pro, or try again at 3:05 PM." }) + '\n'); process.exit(1); }
    if (할일 === 'login') { process.stdout.write(JSON.stringify({ type: 'turn.failed', error: { message: '401 Unauthorized: refresh token expired, please log in again' } }) + '\n'); process.exit(1); }
    if (할일 === 'crash') { process.stderr.write('ERROR: something unexpected happened\n'); process.exit(1); }
    if (할일 === 'bad') { fs.writeFileSync(답파일, 'not json'); process.exit(0); }
    let 답;
    if (판정) {
      const 카드들 = JSON.parse(프롬프트.split('## 이번 카드').at(-1).trim());
      답 = { results: 카드들.map((c) => ({ id: c.id, verdict: (설정.filter || []).some((w) => c.title.includes(w)) ? 'filtered' : 'pass', reason: 설정.reason ?? '가짜 판정', dupOf: null })) };
    } else 답 = 설정.answer || { report: '찾은 것 없음', unavailable: [], cards: [] };
    fs.writeFileSync(답파일, JSON.stringify(답));
    process.stdout.write(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 10, output_tokens: 5 } }) + '\n');
    process.exit(0);
  });
}

function 가짜grok() {
  const fs = require('node:fs');
  const path = require('node:path');
  const 설정 = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'grok.json'), 'utf8')); } catch { return {}; } })();
  const argv = process.argv.slice(2);
  const 값 = (k) => argv[argv.indexOf(k) + 1];
  const 프롬프트 = fs.readFileSync(값('--prompt-file'), 'utf8');
  fs.appendFileSync(path.join(__dirname, 'grok.log.jsonl'), JSON.stringify({ argv, envKeys: Object.keys(process.env), home: process.env.HOME, cwd: process.cwd(), 프롬프트길이: 프롬프트.length, 스키마: JSON.parse(값('--json-schema')).type }) + '\n');
  const 끝 = (out, err, code) => { if (out) process.stdout.write(out); if (err) process.stderr.write(err); process.exitCode = code; };
  const 할일 = 설정.do || 'answer';
  if (할일 === 'billing') return 끝('', 'Error: insufficient credits. Add a payment method to keep using Grok (billing).\n', 1);
  if (할일 === 'quota') return 끝('', 'Error: rate limit exceeded (429). Try again later.\n', 1);
  if (할일 === 'login') return 끝('', 'Error: not logged in. Run grok login.\n', 1);
  if (할일 === 'prose-credit') return 끝(JSON.stringify({ text: 'AWS Activate 스타트업 크레딧(credits) 공고를 찾았지만 표로 정리하지 못했다. 신청서 글자 수 limit 안내도 있었다.', stopReason: 'end_turn', total_cost_usd: 0.2, num_turns: 4 }), '', 0);
  if (할일 === 'fail-credit-text') return 끝(JSON.stringify({ text: 'startup credits 공고 일부, usage limit 300자', total_cost_usd: 0.3 }), 'Error: maximum turns reached\n', 1);
  return 끝(JSON.stringify({ text: '찾았다', structuredOutput: 설정.answer || { report: '', unavailable: [], cards: [] }, stopReason: 'end_turn', usage: { input_tokens: 100 }, total_cost_usd: 설정.cost ?? 0.5, num_turns: 3 }), '', 0);
}

function 가짜gws() {
  const fs = require('node:fs');
  const path = require('node:path');
  const 이름 = path.basename(__filename, '.cjs');
  const 설정 = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 이름 + '.json'), 'utf8')); } catch { return {}; } })();
  const argv = process.argv.slice(2);
  fs.appendFileSync(path.join(__dirname, 이름 + '.log.jsonl'), JSON.stringify({ argv, home: process.env.HOME, configDir: process.env.GOOGLE_WORKSPACE_CLI_CONFIG_DIR, keyring: process.env.GOOGLE_WORKSPACE_CLI_KEYRING_BACKEND, envKeys: Object.keys(process.env) }) + '\n');
  const 할일 = 설정.do || 'doc';
  if (할일 === 'auth') { process.stderr.write('Error: Request had invalid authentication credentials for hong@example.com (401 UNAUTHENTICATED)\n'); process.exitCode = 1; return; }
  if (할일 === 'fail') { process.stderr.write('Error: The caller hong@example.com does not have permission (403)\n'); process.exitCode = 1; return; }
  const params = JSON.parse(argv[argv.indexOf('--params') + 1]);
  const 글 = (설정.docs || {})[params.documentId];
  if (글 == null) { process.stderr.write('Error: not found\n'); process.exitCode = 1; return; }
  const 판 = (설정.revisions || {})[params.documentId] || 'rev-1';
  const 몸 = 글 + '\n'; // 문서 색인 1부터, 문단마다 줄바꿈으로 끝난다
  if (argv[2] === 'batchUpdate') {
    // deleteContentRange 하나만 받는다. 읽은 판(requiredRevisionId)이 아니거나 탭 · 범위가 틀리면(본문 마지막 줄바꿈까지 지우기 포함) 400.
    const body = JSON.parse(argv[argv.indexOf('--json') + 1]);
    const range = body.requests?.[0]?.deleteContentRange?.range || {};
    const 거절 = (message) => { process.stdout.write(JSON.stringify({ error: { code: 400, message, status: 'FAILED_PRECONDITION' } })); process.exitCode = 1; };
    if (설정.conflict || body.writeControl?.requiredRevisionId !== 판) return 거절('The required revision ID does not match the latest revision.');
    if ((body.requests || []).length !== 1 || range.tabId !== 't.0' || !(range.startIndex >= 1 && range.startIndex < range.endIndex && range.endIndex <= 몸.length)) return 거절('Invalid deletion range.');
    설정.docs[params.documentId] = (몸.slice(0, range.startIndex - 1) + 몸.slice(range.endIndex - 1)).slice(0, -1);
    설정.revisions = { ...설정.revisions, [params.documentId]: 판 + '+' };
    fs.writeFileSync(path.join(__dirname, 이름 + '.json'), JSON.stringify(설정));
    process.stdout.write(JSON.stringify({ documentId: params.documentId, replies: [{}], writeControl: { requiredRevisionId: 판 + '+' } }));
    return;
  }
  let 자리 = 1;
  const 문단 = 몸.slice(0, -1).split('\n').map((줄) => {
    const content = 줄 + '\n', 칸 = { startIndex: 자리, endIndex: 자리 + content.length };
    자리 += content.length;
    return { ...칸, paragraph: { elements: [{ ...칸, textRun: { content } }] } };
  });
  process.stdout.write(JSON.stringify({ documentId: params.documentId, title: 'SYNK 수집', revisionId: 판,
    tabs: [{ tabProperties: { tabId: 't.0' }, documentTab: { body: { content: [{ endIndex: 1, sectionBreak: {} }, ...문단] } } }] }));
}

/* ── 시험 판 ─────────────────────────────────────────────── */

async function 판(t, { 줄 = 'gpt', 일들 = [], 설정 = {} } = {}) {
  const b = await 부르기('lib/바탕.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const { 줄돌리기, 줄상태파일 } = await 부르기('lib/줄.mjs');
  const 바닥 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-lane-'));
  t.after(() => fs.rmSync(바닥, { recursive: true, force: true }));
  const 뿌리 = path.join(바닥, 'root'), 홈 = path.join(바닥, 'home'), 도구 = path.join(바닥, 'bin');
  for (const d of [뿌리, 홈, 도구]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(도구, 'codex.cjs'), `'use strict';\n(${가짜codex.toString()})();\n`);
  fs.writeFileSync(path.join(도구, 'grok.cjs'), `'use strict';\n(${가짜grok.toString()})();\n`);
  fs.writeFileSync(path.join(도구, 'gws.cjs'), `'use strict';\n(${가짜gws.toString()})();\n`);
  const 목록 = 목록읽기().filter((j) => 일들.includes(j.id));
  let now = 0;
  const 판 = {
    b, 바닥, 뿌리, 홈, 도구, 목록, 설정,
    지금: () => now,
    때: (날, 시) => { now = b.서울에서(날, 시); return now; },
    더하기: (ms) => { now += ms; return now; },
    계정(이름, { 진짜자리 = null } = {}) {
      const 자리 = path.join(홈, '.codex-' + 이름);
      if (진짜자리) { fs.mkdirSync(진짜자리, { recursive: true }); fs.symlinkSync(진짜자리, 자리, 'junction'); } else fs.mkdirSync(자리, { recursive: true });
      fs.writeFileSync(path.join(진짜자리 || 자리, 'auth.json'), '{}');
    },
    도구설정: (이름, v) => fs.writeFileSync(path.join(도구, 이름 + '.json'), JSON.stringify(v)),
    기록: (이름) => { try { return fs.readFileSync(path.join(도구, 이름 + '.log.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } },
    실행들: () => 판.기록('codex').filter((x) => x.mode === 'exec'),
    상태: () => JSON.parse(fs.readFileSync(줄상태파일(뿌리, 줄), 'utf8')),
    상태쓰기: (s) => { fs.mkdirSync(path.join(뿌리, 'state'), { recursive: true }); fs.writeFileSync(줄상태파일(뿌리, 줄), JSON.stringify({ lane: 줄, ...s })); },
    받은편지: (이 = 줄) => { try { return fs.readdirSync(path.join(뿌리, 'inbox', 이)).filter((n) => n.endsWith('.json') && !n.startsWith('.')).sort(); } catch { return []; } },
    편지: (name, 이 = 줄) => JSON.parse(fs.readFileSync(path.join(뿌리, 'inbox', 이, name), 'utf8')),
    돌리기: (옵션 = {}) => 줄돌리기(줄, {
      뿌리, 홈, 지금: 판.지금, 설정: 판.설정, 목록,
      codexBin: path.join(도구, 'codex.cjs'), grokBin: path.join(도구, 'grok.cjs'), gwsBin: path.join(도구, 'gws.cjs'), ...옵션,
    }),
  };
  return 판;
}

const 카드 = (n, 덧 = {}) => ({
  section: 'contest', title: `AI 영상 공모 ${n}`, url: `https://board.synk-qa.kr/view/${n}`, officialUrl: `https://gongmo.synk-qa.kr/notice/${n}`,
  organizer: '가상 문화재단', round: '2026', summary: '생성형 AI 영상을 받는 공모', deadline: '2026-12-20', eligibility: '누구나', aiClause: 'allowed', whyUs: '우리 영상으로 낼 수 있다',
  facts: [{ name: '마감', value: '2026-12-20', sourceUrl: `https://gongmo.synk-qa.kr/notice/${n}`, quote: '접수 마감 2026년 12월 20일' }], ...덧,
});
const 초 = (ms) => Math.floor(ms / 1000);

function 환경바꾸기(t, 값들) {
  const 앞 = {};
  for (const [k, v] of Object.entries(값들)) { 앞[k] = process.env[k]; if (v == null) delete process.env[k]; else process.env[k] = v; }
  t.after(() => { for (const [k, v] of Object.entries(앞)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
}

/* ── gpt 줄 ───────────────────────────────────────────────── */

test('gpt 줄: 처음 깨면 지난 회차를 소급하지 않고, 다음 회차에 codex를 도구 끄기 인자 · 새 환경 · 실제 CODEX_HOME으로 한 번 부른다', async (t) => {
  환경바꾸기(t, { OPENAI_API_KEY: 'sk-test-not-passed', CODEX_API_KEY: 'test-not-passed' });
  const p = await 판(t, { 일들: ['contest-gpt'] });
  p.계정('bake1', { 진짜자리: path.join(p.바닥, 'accounts', 'real-bake1') });
  p.도구설정('codex', { answer: { report: '찾아본 곳: 공모 게시판. 문의 hong@example.com 010-1234-5678', unavailable: ['막힌 곳'], cards: [카드(1), 카드(2)] }, quota: { 'real-bake1': { weekly: 40 } } });
  p.때('2026-12-03', '09:00');
  assert.deepEqual(await p.돌리기(), { 한일: 'none' }, '설치 뒤 첫 깸은 지난 회차(12-02 10:30)를 소급하지 않는다');
  assert.equal(p.실행들().length, 0);
  p.때('2026-12-03', '10:31');
  const r = await p.돌리기();
  assert.deepEqual(r, { 한일: 'ran', job: 'contest-gpt', result: 'ok', code: null });
  const [x] = p.실행들();
  const i = x.argv.indexOf('--ignore-user-config');
  assert.ok(i > 0, '도구 끄기 인자가 실린다');
  assert.deepEqual(x.argv.slice(i, i + 도구끄기.length), 도구끄기);
  for (const 낱 of ['exec', '--skip-git-repo-check', '--ephemeral', '--json', 'model_reasoning_effort="max"', 'web_search="live"', '-']) assert.ok(x.argv.includes(낱), 낱);
  assert.equal(x.argv[x.argv.indexOf('-s') + 1], 'read-only');
  assert.equal(x.argv[x.argv.indexOf('-m') + 1], 'gpt-6.2-sol');
  assert.ok(x.argv[x.argv.indexOf('--output-schema') + 1].endsWith('카드스키마.json'));
  assert.equal(x.codexHome, fs.realpathSync.native(path.join(p.바닥, 'accounts', 'real-bake1')), 'CODEX_HOME은 <HOME>/.codex-bake1의 실제 경로다');
  assert.equal(x.home, p.홈);
  assert.ok(!x.envKeys.some((k) => 비밀꼴.test(k)), `API 키 · 토큰 환경을 넘기지 않는다: ${x.envKeys.filter((k) => 비밀꼴.test(k))}`);
  assert.doesNotMatch(x.프롬프트, /\{\{/);
  assert.ok(x.프롬프트.includes('`section`은 늘 `contest`'));
  const [name] = p.받은편지();
  assert.match(name, /^contest-gpt-20261203T1030-[0-9a-f]{8}\.json$/);
  const 편지 = p.편지(name);
  assert.equal(편지.schema, 'synk-collect-raw/v1');
  assert.equal(편지.who, 'gpt');
  assert.equal(편지.model, 'gpt-6.2-sol');
  assert.equal(편지.slot, new Date(p.b.서울에서('2026-12-03', '10:30')).toISOString());
  assert.equal(편지.status, 'ok');
  assert.equal(편지.cards.length, 2);
  assert.equal(편지.redacted, 2, '메일 · 전화 꼴을 가린 뒤 쓴다');
  assert.ok(!편지.text.includes('hong@example.com') && !편지.text.includes('010-1234-5678'));
  assert.ok(편지.text.includes('막힌 곳'));
  assert.deepEqual([편지.usage.account, 편지.usage.quotaBefore], ['bake1', 40]);
  const s = p.상태();
  assert.equal(s.state, 'idle');
  assert.equal(s.runs['contest-gpt'].result, 'ok');
  assert.equal(s.quota.weeklyUsedPct, 40);
  assert.equal(fs.readFileSync(path.join(p.뿌리, 'inbox', '.ready'), 'utf8'), new Date(p.지금()).toISOString() + '\n', '.ready에 시각 글을 쓴다');
  p.때('2026-12-03', '10:40');
  assert.deepEqual(await p.돌리기(), { 한일: 'none' }, '같은 회차를 두 번 돌지 않는다');
  assert.equal(p.실행들().length, 1);
});

test('gpt 줄: 건너뛴 사이 회차는 SUPERSEDED, 12시간 넘게 늦은 회차는 LATE_12H로 적고 부르지 않으며, 상태 문서에는 missed-로 나간다', async (t) => {
  const { 상태문서 } = await 부르기('lib/상태.mjs');
  const p = await 판(t, { 일들: ['info-gpt', 'benchmark-gpt'] });
  p.계정('bake1');
  p.도구설정('codex', { answer: { report: '정보', unavailable: [], cards: [] }, quota: { bake1: { weekly: 10 } } });
  p.때('2026-12-02', '15:00');
  assert.deepEqual(await p.돌리기(), { 한일: 'none' });
  p.때('2026-12-03', '14:05');
  const r = await p.돌리기();
  assert.equal(r.job, 'info-gpt');
  assert.equal(r.result, 'empty');
  const s = p.상태();
  const 건너뜀 = s.history.find((h) => h.job === 'info-gpt' && h.code === 'SUPERSEDED');
  assert.equal(건너뜀.slot, new Date(p.b.서울에서('2026-12-03', '02:00')).toISOString());
  assert.equal(건너뜀.result, 'skipped');
  // 벤치마킹(화 · 금 16:30): 토요일 05:00에 깨면 금요일 회차가 12시간 넘게 늦었다
  p.때('2026-12-05', '05:00');
  const 앞수 = p.실행들().length;
  const r2 = await p.돌리기();
  assert.equal(r2.job, 'info-gpt', '같은 날 02:00 정보 회차는 3시간 늦어 돈다');
  assert.equal(p.상태().history.find((h) => h.job === 'benchmark-gpt' && h.code === 'LATE_12H').slot, new Date(p.b.서울에서('2026-12-04', '16:30')).toISOString());
  assert.equal(p.실행들().length, 앞수 + 1, '늦은 벤치마킹은 부르지 않는다');
  const doc = 상태문서(p.뿌리, { 목록: p.목록, now: p.지금() });
  const 놓침 = doc.jobs.find((j) => j.id === 'benchmark-gpt' && j.scheduledAt === new Date(p.b.서울에서('2026-12-04', '16:30')).toISOString());
  assert.deepEqual([놓침.result, 놓침.code], ['skipped', 'missed-late-12h']);
  assert.ok(doc.jobs.some((j) => j.code === 'missed-superseded'));
  collectedStatusDoc(doc);
});

test('gpt 줄: 실패하면 같은 회차를 30분 뒤 한 번 더 부르고, 그 뒤로는 부르지 않는다', async (t) => {
  const p = await 판(t, { 일들: ['contest-gpt'] });
  p.계정('bake1');
  p.도구설정('codex', { exec: { '*': 'crash' }, quota: { bake1: { weekly: 10 } } });
  p.때('2026-12-03', '09:00');
  await p.돌리기();
  p.때('2026-12-03', '10:31');
  assert.deepEqual(await p.돌리기(), { 한일: 'ran', job: 'contest-gpt', result: 'failed', code: 'CLI_FAILED' });
  assert.equal(p.상태().state, 'idle', 'CLI 실패로는 줄이 멈추지 않는다');
  p.때('2026-12-03', '10:50');
  assert.deepEqual(await p.돌리기(), { 한일: 'none' });
  p.때('2026-12-03', '11:02');
  assert.equal((await p.돌리기()).result, 'failed');
  assert.equal(p.상태().runs['contest-gpt'].attempts, 2);
  p.때('2026-12-03', '12:00');
  assert.deepEqual(await p.돌리기(), { 한일: 'none' });
  assert.equal(p.실행들().length, 2);
  assert.equal(p.받은편지().length, 2, '실패한 회차도 받은 편지함에 남는다');
});

test('gpt 줄: 시간 한도를 넘기면 TIMEOUT, 답이 스키마 꼴이 아니면 BAD_OUTPUT으로 적고 줄은 멈추지 않는다', async (t) => {
  const p = await 판(t, { 일들: ['contest-gpt'] });
  p.계정('bake1');
  p.도구설정('codex', { exec: { '*': 'sleep' }, quota: { bake1: { weekly: 10 } } });
  p.때('2026-12-03', '09:00');
  await p.돌리기();
  p.때('2026-12-03', '10:31');
  assert.deepEqual(await p.돌리기({ 시간ms: 1500 }), { 한일: 'ran', job: 'contest-gpt', result: 'failed', code: 'TIMEOUT' });
  assert.equal(p.상태().state, 'idle');
  p.도구설정('codex', { exec: { '*': 'bad' }, quota: { bake1: { weekly: 10 } } });
  p.때('2026-12-03', '11:05');
  assert.deepEqual(await p.돌리기(), { 한일: 'ran', job: 'contest-gpt', result: 'failed', code: 'BAD_OUTPUT' });
  assert.equal(p.상태().state, 'idle');
});

test('gpt 계정: 설정이 없으면 bake1, 수집은 95% 문턱 아래인 첫 계정을 쓰고, 모두 넘으면 풀리는 시각까지 멈췄다가 저절로 다시 돈다(상태 문서의 줄 꼴은 그대로)', async (t) => {
  const { gpt계정들 } = await 부르기('lib/줄.mjs');
  const { 상태문서 } = await 부르기('lib/상태.mjs');
  assert.deepEqual(gpt계정들({}), ['bake1']);
  assert.deepEqual(gpt계정들({ gpt: { accounts: ['bake2', 'bake2', '../x', 'bake3'] } }), ['bake2', 'bake3']);
  const p = await 판(t, { 일들: ['contest-gpt'], 설정: { gpt: { accounts: ['bake1', 'bake2'] } } });
  p.계정('bake1');
  p.계정('bake2');
  const 풀림1 = p.b.서울에서('2026-12-06', '00:00'), 풀림2 = p.b.서울에서('2026-12-04', '15:00');
  p.도구설정('codex', { answer: { report: 'r', unavailable: [], cards: [카드(1)] }, quota: { bake1: { weekly: 96, weeklyResetsAt: 초(풀림1) }, bake2: { weekly: 50, weeklyResetsAt: 초(풀림2) } } });
  p.때('2026-12-03', '09:00');
  await p.돌리기();
  p.때('2026-12-03', '10:31');
  assert.equal((await p.돌리기()).result, 'ok');
  assert.equal(p.실행들()[0].계정, 'bake2', '95%를 넘은 bake1을 건너뛴다');
  p.도구설정('codex', { answer: { report: 'r', unavailable: [], cards: [] }, quota: { bake1: { weekly: 96, weeklyResetsAt: 초(풀림1) }, bake2: { weekly: 97, weeklyResetsAt: 초(풀림2) } } });
  p.때('2026-12-04', '10:31');
  assert.deepEqual(await p.돌리기(), { 한일: 'stopped', code: 'QUOTA' });
  let s = p.상태();
  assert.deepEqual([s.state, s.stopReason, s.resumeAt], ['stopped', 'QUOTA', new Date(풀림2).toISOString()], '가장 이른 풀림 시각까지 쉰다');
  assert.ok(s.alerts.some((a) => a.code === 'QUOTA'));
  assert.equal(p.실행들().length, 1, '몫이 모두 넘으면 부르지 않는다');
  const doc = 상태문서(p.뿌리, { 목록: p.목록, now: p.지금() });
  assert.deepEqual(Object.keys(doc.lanes.gpt).sort(), ['job', 'since', 'state', 'stopReason'], 'resumeAt은 줄 파일에만 있다');
  assert.deepEqual([doc.lanes.gpt.state, doc.lanes.gpt.stopReason], ['stopped', 'quota']);
  assert.ok(doc.alerts.some((a) => a.code === 'quota'));
  collectedStatusDoc(doc);
  p.때('2026-12-04', '12:00');
  assert.deepEqual(await p.돌리기(), { 한일: 'stopped', code: 'QUOTA' });
  p.도구설정('codex', { answer: { report: 'r', unavailable: [], cards: [] }, quota: { bake1: { weekly: 96, weeklyResetsAt: 초(풀림1) }, bake2: { weekly: 3 } } });
  p.때('2026-12-04', '15:05');
  const r = await p.돌리기();
  assert.deepEqual([r.한일, r.job], ['ran', 'contest-gpt'], '풀리는 시각이 지나면 저절로 다시 돈다');
  s = p.상태();
  assert.deepEqual([s.state, s.stopReason, s.resumeAt], ['idle', null, null]);
});

for (const [일, 날] of [['benchmark-gpt', '2026-12-04'], ['benchmark-product-gpt', '2026-12-05']]) {
  test(`gpt 계정: ${일}는 89%에서 돌고, 90%와 91%에서는 그 회차만 건너뛰며(QUOTA_LOW) 줄은 멈추지 않는다`, async (t) => {
    const { 상태문서 } = await 부르기('lib/상태.mjs');
    for (const [몫, 건너뜀] of [[89, false], [90, true], [91, true]]) {
      const p = await 판(t, { 일들: [일] });
      p.계정('bake1');
      p.도구설정('codex', { answer: { report: '사례', unavailable: [], cards: [] }, quota: { bake1: { weekly: 몫 } } });
      p.때(날, '09:00');
      await p.돌리기();
      p.때(날, '16:31');
      const r = await p.돌리기();
      if (!건너뜀) {
        assert.deepEqual([r.한일, r.job, r.result], ['ran', 일, 'empty'], `${몫}%`);
        assert.equal(p.실행들().length, 1, `${몫}%`);
        continue;
      }
      assert.deepEqual(r, { 한일: 'skipped', job: 일, code: 'QUOTA_LOW' }, `${몫}%`);
      assert.equal(p.상태().state, 'idle');
      assert.equal(p.실행들().length, 0);
      const doc = 상태문서(p.뿌리, { 목록: p.목록, now: p.지금() });
      assert.deepEqual(doc.jobs.map((j) => [j.result, j.code]), [['skipped', 'quota-low']]);
    }
  });
}

test('gpt 계정: 벤치마킹 중 계정이 막혀 90% 문턱으로 다음 계정을 못 찾아도, 일반 수집 문턱(95%) 아래 계정이 있으면 줄을 멈추지 않고 다음 날 정보 회차를 그 계정으로 돈다', async (t) => {
  const p = await 판(t, { 일들: ['benchmark-gpt', 'info-gpt'], 설정: { gpt: { accounts: ['bake1', 'bake2'] } } });
  p.계정('bake1');
  p.계정('bake2');
  const 풀림2 = p.b.서울에서('2026-12-07', '09:00');
  p.도구설정('codex', { exec: { bake1: 'login', bake2: 'answer' }, answer: { report: '정보', unavailable: [], cards: [] }, quota: { bake1: { weekly: 89 }, bake2: { weekly: 90, weeklyResetsAt: 초(풀림2) } } });
  p.때('2026-12-04', '14:05');
  await p.돌리기();
  p.때('2026-12-04', '16:31');
  assert.deepEqual(await p.돌리기(), { 한일: 'ran', job: 'benchmark-gpt', result: 'failed', code: 'LOGIN_EXPIRED' });
  assert.deepEqual(p.실행들().map((x) => x.계정), ['bake1'], '90% 계정은 벤치마킹(90%)에 쓰지 않는다');
  const s = p.상태();
  assert.deepEqual([s.state, s.stopReason, s.resumeAt], ['idle', null, null], '90% 계정이 일반 수집 문턱 아래라 줄을 멈추지 않는다');
  assert.equal(s.quota.accounts.bake1.login, false);
  p.때('2026-12-05', '02:01');
  assert.deepEqual(await p.돌리기(), { 한일: 'skipped', job: 'benchmark-gpt', code: 'QUOTA_LOW' }, '막혔던 벤치마킹 회차는 90% 문턱이라 건너뛴다');
  p.때('2026-12-05', '02:03');
  const r = await p.돌리기();
  assert.deepEqual([r.한일, r.job, r.result], ['ran', 'info-gpt', 'empty'], '다음 날 02시 정보 회차를 돈다');
  assert.equal(p.실행들().at(-1).계정, 'bake2');
});

test('gpt 계정: 한도 오류가 나면 그 계정을 풀리는 시각까지 막고 다음 계정으로 넘어가며, 로그인이 풀리면 멈췄다가 사람이 다시 켜야 돈다', async (t) => {
  const { 상태문서 } = await 부르기('lib/상태.mjs');
  const p = await 판(t, { 일들: ['contest-gpt'], 설정: { gpt: { accounts: ['bake1', 'bake2'] } } });
  p.계정('bake1');
  p.계정('bake2');
  p.도구설정('codex', { exec: { bake1: 'quota', bake2: 'answer' }, answer: { report: 'r', unavailable: [], cards: [카드(1)] }, quota: { bake1: { weekly: 10 }, bake2: { weekly: 20 } } });
  p.때('2026-12-03', '09:00');
  await p.돌리기();
  p.때('2026-12-03', '10:31');
  assert.equal((await p.돌리기()).result, 'ok');
  assert.deepEqual(p.실행들().map((x) => x.계정), ['bake1', 'bake2']);
  assert.equal(p.상태().quota.accounts.bake1.until, p.b.서울에서('2026-12-03', '15:05'), '「try again at 3:05 PM」을 한국 시각으로 읽는다');
  assert.equal(p.상태().state, 'idle');

  const q = await 판(t, { 일들: ['contest-gpt'] });
  q.계정('bake1');
  q.도구설정('codex', { exec: { bake1: 'login' }, quota: { bake1: { weekly: 10 } } });
  q.때('2026-12-03', '09:00');
  await q.돌리기();
  q.때('2026-12-03', '10:31');
  assert.deepEqual(await q.돌리기(), { 한일: 'ran', job: 'contest-gpt', result: 'failed', code: 'LOGIN_EXPIRED' });
  let s = q.상태();
  assert.deepEqual([s.state, s.stopReason, s.resumeAt], ['stopped', 'LOGIN_EXPIRED', null], '로그인 풀림은 저절로 다시 돌지 않는다');
  assert.equal(상태문서(q.뿌리, { 목록: q.목록, now: q.지금() }).lanes.gpt.stopReason, 'login-expired');
  q.때('2026-12-03', '12:00');
  assert.deepEqual(await q.돌리기(), { 한일: 'stopped', code: 'LOGIN_EXPIRED' });
  assert.equal(q.실행들().length, 1);
  q.도구설정('codex', { exec: { bake1: 'answer' }, answer: { report: 'r', unavailable: [], cards: [] }, quota: { bake1: { weekly: 10 } } });
  assert.deepEqual(await q.돌리기({ 다시켜기: true }), { 한일: 'resumed' });
  s = q.상태();
  assert.deepEqual([s.state, s.stopReason], ['idle', null]);
  assert.equal(s.quota.accounts.bake1.login, undefined);
  assert.ok(s.alerts.some((a) => a.code === 'RESUMED'));
  assert.equal(q.실행들().length, 1, '다시 켜기는 상태만 되돌린다');
  q.때('2026-12-03', '12:02');
  const r = await q.돌리기();
  assert.deepEqual([r.한일, r.job, r.result], ['ran', 'contest-gpt', 'empty'], '멈췄던 회차를 다시 돈다');
});

test('gpt 판정: 묶음을 웹 검색 없이(medium) 판정해 inbox/gpt에 답을 쓰고, 수집 몫이 바닥나 멈춘 동안에도 98% 아래 계정이 있으면 판정은 돈다', async (t) => {
  const 판정 = await 부르기('lib/판정.mjs');
  const p = await 판(t, { 일들: ['contest-gpt'] });
  p.계정('bake1');
  const 풀림 = p.b.서울에서('2026-12-05', '09:00');
  p.도구설정('codex', { filter: ['걸러질'], reason: '담당 hong@example.com 010-1234-5678 확인', quota: { bake1: { weekly: 96, weeklyResetsAt: 초(풀림) } } });
  p.때('2026-12-03', '09:00');
  await p.돌리기();
  p.때('2026-12-03', '10:31');
  assert.deepEqual(await p.돌리기(), { 한일: 'stopped', code: 'QUOTA' });
  const 카드들 = [
    { id: 'contest:aaaaaaaaaaaaaaaaaaaaaaaa', title: 'AI 영상 공모', url: 'https://gongmo.synk-qa.kr/1', officialUrl: null, organizer: '재단', round: '2026', summary: null, deadline: '2026-12-20', eligibility: null, aiClause: 'allowed', whyUs: null, foundBy: ['gpt'], sources: [{ url: 'https://gongmo.synk-qa.kr/1', who: 'gpt' }], facts: [{ name: '마감', value: '2026-12-20', sourceUrl: 'https://gongmo.synk-qa.kr/1', quote: '접수 마감', check: '확인됨' }] },
    { id: 'contest:bbbbbbbbbbbbbbbbbbbbbbbb', title: '걸러질 건축 공모', url: 'https://gongmo.synk-qa.kr/2', officialUrl: null, organizer: '시청', round: null, summary: null, deadline: null, eligibility: null, aiClause: null, whyUs: null, foundBy: ['grok'], sources: [], facts: [] },
  ];
  const batchId = 판정.묶음쓰기(p.뿌리, { section: 'contest', cards: 카드들, criteria: '조건표 글', cases: [], live: [], now: p.지금() });
  const 묶음 = 판정.묶음읽기(p.뿌리, batchId);
  assert.ok(!JSON.stringify(묶음.cards).includes('foundBy') && !JSON.stringify(묶음.cards).includes('"who"'), '누가 찾았는지는 눈가림한다');
  assert.equal(묶음.cards[0].facts[0].confirmed, true);
  p.때('2026-12-03', '10:35');
  const r = await p.돌리기();
  assert.deepEqual([r.한일, r.batchId, r.result, r.judged], ['judged', batchId, 'ok', 2]);
  const x = p.실행들().at(-1);
  assert.ok(x.판정);
  for (const 낱 of ['web_search="disabled"', 'model_reasoning_effort="medium"', '--json', '-']) assert.ok(x.argv.includes(낱), 낱);
  const i = x.argv.indexOf('--ignore-user-config');
  assert.deepEqual(x.argv.slice(i, i + 도구끄기.length), 도구끄기, '판정에도 도구 끄기 인자가 실린다');
  assert.ok(x.argv[x.argv.indexOf('--output-schema') + 1].endsWith('판정스키마.json'));
  const 답이름 = p.받은편지().find((n) => n.startsWith(`judge-${batchId}-`));
  const 답 = p.편지(답이름);
  assert.equal(답.schema, 'synk-collect-judge/v1');
  assert.deepEqual(답.results.map((x) => [x.id, x.verdict]), [[카드들[0].id, 'pass'], [카드들[1].id, 'filtered']]);
  assert.deepEqual(답.results.map((x) => x.reason), ['담당 [가림] [가림] 확인', '담당 [가림] [가림] 확인'], '판정 까닭도 카드 답과 같게 메일 · 전화 꼴을 가려 쓴다');
  assert.doesNotMatch(JSON.stringify(답), /hong@|010-1234/);
  const s = p.상태();
  assert.deepEqual([s.state, s.stopReason, s.resumeAt], ['stopped', 'QUOTA', new Date(풀림).toISOString()], '판정 뒤 멈춘 상태로 돌아간다');
  p.때('2026-12-03', '10:40');
  assert.deepEqual(await p.돌리기(), { 한일: 'stopped', code: 'QUOTA' }, '답한 묶음은 다시 판정하지 않는다');
});

test('몫 읽기: codex app-server에 account/rateLimits/read를 물어 주간 · 5시간 몫과 풀리는 시각을 읽는다', async (t) => {
  const gpt = await 부르기('lib/부르기gpt.mjs');
  const p = await 판(t);
  p.계정('bake1');
  const 풀림 = Date.UTC(2026, 11, 6, 0, 0);
  p.도구설정('codex', { quota: { bake1: { weekly: 42, weeklyResetsAt: 초(풀림), session: 7 } } });
  const 몫 = await gpt.몫읽기({ bin: path.join(p.도구, 'codex.cjs'), 홈: p.홈, codexHome: gpt.계정자리(p.홈, 'bake1') });
  assert.deepEqual([몫.weeklyUsedPct, 몫.weeklyResetsAt, 몫.sessionUsedPct], [42, 풀림, 7]);
  assert.deepEqual(p.기록('codex').filter((x) => x.mode === 'rpc').map((x) => [x.method, x.id]), [['initialize', 0], ['initialized', null], ['account/rateLimits/read', 1]],
    '가짜 app-server는 메서드 이름으로 답한다(이름이 틀리면 오류)');
  assert.equal(gpt.계정자리(p.홈, '../etc'), null);
  assert.equal(gpt.계정자리(p.홈, 'nobody'), null);
});

/* ── grok 줄 ──────────────────────────────────────────────── */

test('grok 줄: 셈값 비용만으로는 멈추지 않음 — total_cost_usd는 billedUsd에 쌓아 적기만 하고, 웹 열기를 막은 인자 · 새 환경으로 부른다', async (t) => {
  환경바꾸기(t, { XAI_API_KEY: 'xai-test-not-passed', GROK_API_KEY: 'test-not-passed' });
  const { 상태문서 } = await 부르기('lib/상태.mjs');
  const p = await 판(t, { 줄: 'grok', 일들: ['contest-grok'], 설정: { grok: { maxTurns: 12 } } });
  p.도구설정('grok', { answer: { report: 'X 공지', unavailable: [], cards: [카드(1)] }, cost: 12.5 });
  p.때('2026-12-03', '09:00');
  assert.deepEqual(await p.돌리기(), { 한일: 'none' });
  p.때('2026-12-03', '19:31');
  assert.deepEqual(await p.돌리기(), { 한일: 'ran', job: 'contest-grok', result: 'ok', code: null });
  p.도구설정('grok', { answer: { report: 'X 공지', unavailable: [], cards: [] }, cost: 30 });
  p.때('2026-12-04', '19:31');
  assert.equal((await p.돌리기()).result, 'empty');
  const s = p.상태();
  assert.deepEqual([s.state, s.stopReason, s.quota.billedUsd], ['idle', null, 42.5], '셈값이 커도 멈추지 않는다');
  const [x] = p.기록('grok');
  for (const 도구 of ['Bash', 'Read', 'Edit', 'Write', 'Grep', 'Glob', 'MCPTool', 'WebFetch']) assert.ok(x.argv.some((a, i) => a === '--deny' && x.argv[i + 1] === 도구), `--deny ${도구}`);
  assert.equal(x.argv[x.argv.indexOf('--permission-mode') + 1], 'dontAsk');
  assert.equal(x.argv[x.argv.indexOf('--max-turns') + 1], '12');
  assert.equal(x.argv[x.argv.indexOf('--output-format') + 1], 'json');
  assert.ok(x.argv.includes('--no-subagents') && x.argv.includes('--no-auto-update'));
  assert.equal(x.스키마, 'object');
  assert.equal(x.home, p.홈);
  assert.ok(!x.envKeys.some((k) => 비밀꼴.test(k)), `API 키 환경을 넘기지 않는다: ${x.envKeys.filter((k) => 비밀꼴.test(k))}`);
  const doc = 상태문서(p.뿌리, { 목록: p.목록, now: p.지금() });
  assert.deepEqual(doc.quotas.grok.billedUsd, 42.5);
  collectedStatusDoc(doc);
});

test('grok 줄: 결제 오류 글이면 멈춤 — 사람이 다시 켜야 돌고, 한도 글이면 6시간 뒤 저절로 다시 돈다', async (t) => {
  const { 상태문서 } = await 부르기('lib/상태.mjs');
  const p = await 판(t, { 줄: 'grok', 일들: ['contest-grok'] });
  p.도구설정('grok', { do: 'billing' });
  p.때('2026-12-03', '09:00');
  await p.돌리기();
  p.때('2026-12-03', '19:31');
  assert.deepEqual(await p.돌리기(), { 한일: 'ran', job: 'contest-grok', result: 'failed', code: 'BILLING' });
  let s = p.상태();
  assert.deepEqual([s.state, s.stopReason, s.resumeAt], ['stopped', 'BILLING', null]);
  assert.ok(s.alerts.some((a) => a.code === 'BILLING'));
  assert.equal(상태문서(p.뿌리, { 목록: p.목록, now: p.지금() }).lanes.grok.stopReason, 'billing');
  p.때('2026-12-04', '02:31');
  assert.deepEqual(await p.돌리기(), { 한일: 'stopped', code: 'BILLING' }, '시간이 지나도 저절로 돌지 않는다');
  assert.equal(p.기록('grok').length, 1);
  assert.deepEqual(await p.돌리기({ 다시켜기: true }), { 한일: 'resumed' });
  p.도구설정('grok', { answer: { report: 'r', unavailable: [], cards: [] } });
  p.때('2026-12-04', '02:33');
  assert.deepEqual(await p.돌리기(), { 한일: 'ran', job: 'contest-grok', result: 'empty', code: null }, '다시 켠 뒤 멈췄던 회차를 돈다');

  const q = await 판(t, { 줄: 'grok', 일들: ['contest-grok'] });
  q.도구설정('grok', { do: 'quota' });
  q.때('2026-12-03', '09:00');
  await q.돌리기();
  q.때('2026-12-03', '19:31');
  assert.equal((await q.돌리기()).code, 'QUOTA');
  s = q.상태();
  assert.deepEqual([s.state, s.stopReason, s.resumeAt], ['stopped', 'QUOTA', new Date(q.지금() + 6 * 3600e3).toISOString()]);
  q.도구설정('grok', { answer: { report: 'r', unavailable: [], cards: [] } });
  q.더하기(5 * 3600e3);
  assert.deepEqual(await q.돌리기(), { 한일: 'stopped', code: 'QUOTA' });
  q.더하기(3600e3 + 60e3);
  assert.equal((await q.돌리기()).result, 'empty', '6시간이 지나면 저절로 다시 돈다');
  assert.equal(q.상태().state, 'idle');
});

test('grok 줄: 모델이 쓴 답 글의 「크레딧」 · 「limit」 낱말로는 멈추지 않는다(CLI 오류 글만 가른다)', async (t) => {
  const grok = await 부르기('lib/부르기grok.mjs');
  assert.equal(grok.오류가르기('Error: insufficient credits'), 'BILLING');
  assert.equal(grok.오류가르기('Error: rate limit exceeded (429)'), 'QUOTA');
  assert.equal(grok.오류가르기('Error: maximum turns reached'), null, '턴 한도는 몫이 아니다');
  assert.equal(grok.오류가르기('Error: context window limit'), null);
  assert.equal(grok.오류가르기('Error: max turns limit reached'), null);
  assert.equal(grok.오류가르기('Error: not logged in'), 'LOGIN_EXPIRED');
  const p = await 판(t, { 줄: 'grok', 일들: ['contest-grok'] });
  p.도구설정('grok', { do: 'prose-credit' });
  p.때('2026-12-03', '09:00');
  await p.돌리기();
  p.때('2026-12-03', '19:31');
  assert.deepEqual(await p.돌리기(), { 한일: 'ran', job: 'contest-grok', result: 'failed', code: 'BAD_OUTPUT' });
  assert.equal(p.상태().state, 'idle');
  p.도구설정('grok', { do: 'fail-credit-text' });
  p.때('2026-12-03', '20:05');
  assert.deepEqual(await p.돌리기(), { 한일: 'ran', job: 'contest-grok', result: 'failed', code: 'CLI_FAILED' });
  assert.equal(p.상태().state, 'idle');
});

test('codex · grok 실행 파일: 옵션이 없으면 CODEX_BIN · GROK_BIN 환경으로 찾는다', async (t) => {
  const p = await 판(t, { 일들: ['contest-gpt'] });
  환경바꾸기(t, { CODEX_BIN: path.join(p.도구, 'codex.cjs'), GROK_BIN: path.join(p.도구, 'grok.cjs') });
  p.계정('bake1');
  p.도구설정('codex', { answer: { report: 'r', unavailable: [], cards: [] }, quota: { bake1: { weekly: 10 } } });
  p.때('2026-12-03', '09:00');
  await p.돌리기({ codexBin: undefined });
  p.때('2026-12-03', '10:31');
  assert.equal((await p.돌리기({ codexBin: undefined })).result, 'empty');
  assert.equal(p.실행들().length, 1);
  const q = await 판(t, { 줄: 'grok', 일들: ['contest-grok'] });
  q.때('2026-12-03', '09:00');
  await q.돌리기({ grokBin: undefined });
  q.때('2026-12-03', '19:31');
  assert.equal((await q.돌리기({ grokBin: undefined })).한일, 'ran');
  assert.equal(p.기록('grok').length, 1, 'GROK_BIN이 가리킨 가짜 그록이 불렸다');
});

/* ── docs 줄 ──────────────────────────────────────────────── */

const 문서id = 'DOC_contest_gemini_000000001';
const 울 = '```';
const 블록 = (표, 답, { 끝 = true } = {}) => [`SYNK-COLLECT-BEGIN ${표}`, `${울}json`, JSON.stringify(답), 울, ...(끝 ? [`SYNK-COLLECT-END ${표}`] : [])].join('\n');

test('docs 줄 쉬는 때: 기본 04:55~06:00(한국 시각)에는 문서를 읽지 않고 끝나며, 설정의 pauseWindows를 따른다', async (t) => {
  const { 쉬는때인가 } = await 부르기('lib/줄.mjs');
  const b = await 부르기('lib/바탕.mjs');
  assert.equal(쉬는때인가(b.서울에서('2026-12-03', '04:55')), true);
  assert.equal(쉬는때인가(b.서울에서('2026-12-03', '05:59')), true);
  assert.equal(쉬는때인가(b.서울에서('2026-12-03', '06:00')), false);
  assert.equal(쉬는때인가(b.서울에서('2026-12-03', '00:10'), [['23:30', '00:30']]), true, '자정을 넘는 칸');
  const p = await 판(t, { 줄: 'docs', 일들: ['contest-gemini'], 설정: { docs: { 'contest-gemini': 문서id } } });
  p.도구설정('gws', { docs: { [문서id]: '아직 결과 없음' } });
  p.때('2026-12-03', '05:30');
  assert.deepEqual(await p.돌리기(), { 한일: 'paused' });
  assert.equal(p.기록('gws').length, 0, '쉬는 때에는 gws를 부르지 않는다');
  p.때('2026-12-03', '06:00');
  assert.deepEqual(await p.돌리기(), { 한일: 'read', 받음: 0 });
  assert.equal(p.기록('gws').length, 1);
  p.설정.docs.pauseWindows = [['23:30', '00:30']];
  p.때('2026-12-04', '00:10');
  assert.deepEqual(await p.돌리기(), { 한일: 'paused' });
  p.때('2026-12-04', '05:30');
  assert.deepEqual(await p.돌리기(), { 한일: 'read', 받음: 0 }, '설정한 쉬는 때가 기본값을 갈아 끼운다');
});

test('docs 줄: gws를 정한 인자 · 환경으로 부르고, 끝난 블록만 한 번씩 받는다(덜 쓴 블록 · 사흘 넘은 블록 · 받은 블록은 건너뜀), 설정 gws.bin을 먼저 쓴다', async (t) => {
  const p = await 판(t, { 줄: 'docs', 일들: ['contest-gemini'], 설정: { docs: { 'contest-gemini': 문서id } } });
  const 답 = { report: 'Gemini 조사', unavailable: [], cards: [카드(7)] };
  let 글 = ['앞 글', 블록('contest-gemini@2026-11-28T09:00', 답), 블록('contest-gemini@2026-12-03T09:00', 답), 블록('contest-gemini@2026-12-02T09:00', 답, { 끝: false })].join('\n');
  p.도구설정('gws', { docs: { [문서id]: 글 } });
  p.때('2026-12-03', '09:40');
  assert.deepEqual(await p.돌리기(), { 한일: 'read', 받음: 1 });
  const [x] = p.기록('gws');
  assert.deepEqual(x.argv, ['docs', 'documents', 'get', '--params', JSON.stringify({ documentId: 문서id, includeTabsContent: true })]);
  assert.equal(x.home, p.홈);
  assert.equal(x.configDir, path.join(p.홈, '.config', 'gws-docs'));
  assert.equal(x.keyring, 'file');
  assert.ok(!x.envKeys.some((k) => 비밀꼴.test(k)));
  const [name] = p.받은편지('docs');
  assert.match(name, /^contest-gemini-20261203T0900-[0-9a-f]{8}\.json$/);
  const 편지 = p.편지(name, 'docs');
  assert.deepEqual([편지.who, 편지.model, 편지.status, 편지.cards.length, 편지.usage.document], ['gemini', 'gemini-app-task', 'ok', 1, 문서id]);
  p.때('2026-12-03', '09:45');
  assert.deepEqual(await p.돌리기(), { 한일: 'wait' }, '10분마다 읽는다');
  p.때('2026-12-03', '09:51');
  assert.deepEqual(await p.돌리기(), { 한일: 'read', 받음: 0 }, '받은 블록은 다시 받지 않는다');
  글 += '\nSYNK-COLLECT-END contest-gemini@2026-12-02T09:00';
  p.도구설정('gws', { docs: { [문서id]: 글 } });
  fs.copyFileSync(path.join(p.도구, 'gws.cjs'), path.join(p.도구, 'gws2.cjs'));
  p.도구설정('gws2', { docs: { [문서id]: 글 } });
  p.설정.gws = { bin: path.join(p.도구, 'gws2.cjs') };
  p.때('2026-12-03', '10:02');
  assert.deepEqual(await p.돌리기(), { 한일: 'read', 받음: 1 }, '다 쓴 블록은 받는다');
  assert.equal(p.기록('gws').length, 2, '설정의 gws.bin이 있으면 옵션의 gws를 쓰지 않는다');
  assert.equal(p.기록('gws2').length, 1);
  assert.ok(p.받은편지('docs').some((n) => n.startsWith('contest-gemini-20261202T0900-')));
});

test('docs 줄: gws 오류 원문은 남기지 않고 코드만 적으며, 인증 실패는 LOGIN_EXPIRED로 가르고 그 바퀴를 그친다(줄은 멈추지 않음)', async (t) => {
  const { 상태문서 } = await 부르기('lib/상태.mjs');
  const p = await 판(t, { 줄: 'docs', 일들: ['contest-gemini', 'content-gemini-0600'], 설정: { docs: { 'contest-gemini': 문서id, 'content-gemini-0600': 'DOC_content_gemini_00000001' } } });
  p.도구설정('gws', { do: 'fail' });
  p.때('2026-12-03', '09:40');
  assert.deepEqual(await p.돌리기(), { 한일: 'read', 받음: 0 });
  let 글 = fs.readFileSync(path.join(p.뿌리, 'state', 'lane-docs.json'), 'utf8');
  assert.ok(p.상태().alerts.some((a) => a.code === 'DOC_UNREADABLE'));
  assert.ok(!글.includes('hong@example.com') && !글.includes('permission'), '오류 원문을 남기지 않는다');
  assert.equal(p.기록('gws').length, 2, '못 읽은 문서는 건너뛰고 다음 문서를 읽는다');
  p.도구설정('gws', { do: 'auth' });
  p.때('2026-12-03', '09:51');
  assert.deepEqual(await p.돌리기(), { 한일: 'read', 받음: 0 });
  assert.equal(p.기록('gws').length, 3, '로그인이 풀리면 같은 로그인을 쓰는 다음 문서는 부르지 않는다');
  const s = p.상태();
  assert.equal(s.state, 'idle', 'gws에 다시 로그인하면 저절로 읽도록 줄을 멈추지 않는다');
  assert.ok(s.alerts.some((a) => a.code === 'LOGIN_EXPIRED'));
  글 = fs.readFileSync(path.join(p.뿌리, 'state', 'lane-docs.json'), 'utf8');
  assert.ok(!글.includes('hong@example.com') && !글.includes('invalid authentication'));
  const doc = 상태문서(p.뿌리, { 목록: p.목록, now: p.지금() });
  assert.ok(doc.alerts.some((a) => a.code === 'login-expired') && doc.alerts.some((a) => a.code === 'format-doc-unreadable'));
  collectedStatusDoc(doc);
});

test('블록 찾기: 줄 머리의 표식만 친다 — JSON 문자열 안의 BEGIN · END 글은 다음 시작이나 끝으로 보지 않고, 문서가 붙이는 사용자 정의 문자(U+EC03 · U+EC02)는 그대로 읽는다', async () => {
  const 문서 = await 부르기('lib/문서읽기.mjs');
  const 표 = 'contest-gemini@2026-12-03T09:00';
  const 답 = { report: `블록은 SYNK-COLLECT-BEGIN <일>@<날짜> 줄로 시작해 SYNK-COLLECT-END ${표} 줄로 끝난다`, unavailable: [], cards: [] };
  const 글 = ['앞 글', 블록(표, 답), '뒤 글'].join('\n');
  const 찾음 = 문서.블록찾기(글);
  assert.deepEqual(찾음.map((x) => [x.회차id, x.JSON]), [[표, 답]], '표식을 설명하는 JSON도 한 블록으로 읽는다');
  assert.equal(글.slice(찾음[0].끝자리), '뒤 글', '끝자리는 END 줄 끝(줄바꿈 다음)이다');
  // Gemini 문서 꼴: 코드 블록 앞뒤에 U+EC03 · U+EC02가 붙고 울타리가 없다 — JSON은 첫 { 부터 끝 } 까지로 꺼낸다
  const 실제 = ['앞 글', `SYNK-COLLECT-BEGIN ${표}`, `${JSON.stringify(답)}`, `SYNK-COLLECT-END ${표}`, ''].join('\n');
  assert.deepEqual(문서.블록찾기(실제).map((x) => [x.회차id, x.JSON]), [[표, 답]]);
  const 붙음 = [`SYNK-COLLECT-BEGIN ${표}`, JSON.stringify(답), `SYNK-COLLECT-END ${표}`, ''].join('\n');
  assert.deepEqual(문서.블록찾기(붙음).map((x) => [x.회차id, x.JSON]), [[표, 답]], '표식 줄 앞뒤에 붙어도 읽는다');
  assert.deepEqual(문서.블록찾기(`설명: SYNK-COLLECT-BEGIN ${표}\n{}\nSYNK-COLLECT-END ${표}\n`), [], '줄 가운데의 표식은 치지 않는다');
  assert.deepEqual(문서.블록찾기([블록(표, 답, { 끝: false }), 블록('contest-gemini@2026-12-04T09:00', 답)].join('\n')).map((x) => x.회차id), ['contest-gemini@2026-12-04T09:00'],
    'END 없이 다음 BEGIN 줄이 오면 덜 쓴 블록이다');
});

test('docs 줄 문서 크기 정리: 글이 25만 자를 넘으면 받은 지 2시간 넘은 끝난 블록 가운데 가장 뒤 블록의 END 줄 끝까지를 문서 맨 앞부터 한 번에 지우고(읽은 판에만), 뒤 글과 쓰는 중인 블록은 남기며, 실패하면 알림만 남기고 다음 바퀴에 다시 한다', async (t) => {
  const { 상태문서 } = await 부르기('lib/상태.mjs');
  const p = await 판(t, { 줄: 'docs', 일들: ['contest-gemini'], 설정: { docs: { 'contest-gemini': 문서id } } });
  const 답 = { report: 'Gemini 조사', unavailable: [], cards: [] };
  const 앞글 = '가'.repeat(250_001);
  const 옛 = 블록('contest-gemini@2026-12-02T09:00', 답), 새 = 블록('contest-gemini@2026-12-03T09:00', 답), 쓰는중 = 블록('contest-gemini@2026-12-03T12:00', 답, { 끝: false });
  const 지우기들 = (q = p) => q.기록('gws').filter((x) => x.argv[2] === 'batchUpdate');
  const 문서글 = (q = p) => JSON.parse(fs.readFileSync(path.join(q.도구, 'gws.json'), 'utf8')).docs[문서id];
  p.도구설정('gws', { docs: { [문서id]: [앞글, 옛].join('\n') } });
  p.때('2026-12-03', '09:40');
  assert.deepEqual(await p.돌리기(), { 한일: 'read', 받음: 1 });
  assert.equal(지우기들().length, 0, '받은 지 2시간이 안 된 블록은 지우지 않는다');
  // 그사이 Gemini가 문서를 고쳐 읽은 판이 아니면 지우기가 거절된다 → 알림 코드만 남기고 줄은 멈추지 않는다
  const 온글 = [앞글, 옛, 새, 쓰는중].join('\n');
  p.도구설정('gws', { docs: { [문서id]: 온글 }, conflict: true });
  p.때('2026-12-03', '12:00');
  assert.deepEqual(await p.돌리기(), { 한일: 'read', 받음: 1 });
  assert.equal(지우기들().length, 1);
  let s = p.상태();
  assert.equal(s.state, 'idle');
  assert.ok(s.alerts.some((a) => a.code === 'DOC_TRIM_FAILED'));
  assert.ok(!fs.readFileSync(path.join(p.뿌리, 'state', 'lane-docs.json'), 'utf8').includes('required revision'), '오류 원문은 남기지 않는다');
  assert.equal(문서글(), 온글);
  // 다음 바퀴: 다시 읽고 지운다 — 옛 블록(받은 지 2시간 넘음)의 END 줄 끝까지, 새 블록(방금 받음)과 쓰는 중인 블록은 남긴다
  p.도구설정('gws', { docs: { [문서id]: 온글 } });
  p.때('2026-12-03', '12:11');
  assert.deepEqual(await p.돌리기(), { 한일: 'read', 받음: 0 });
  const x = 지우기들()[1];
  assert.deepEqual(x.argv.slice(0, 5), ['docs', 'documents', 'batchUpdate', '--params', JSON.stringify({ documentId: 문서id })]);
  assert.deepEqual(JSON.parse(x.argv[x.argv.indexOf('--json') + 1]), {
    writeControl: { requiredRevisionId: 'rev-1' },
    requests: [{ deleteContentRange: { range: { startIndex: 1, endIndex: 1 + 앞글.length + 1 + 옛.length + 1, tabId: 't.0' } } }],
  });
  assert.deepEqual([x.home, x.configDir, x.keyring], [p.홈, path.join(p.홈, '.config', 'gws-docs'), 'file'], '읽기와 같은 환경으로 부른다');
  assert.equal(문서글(), [새, 쓰는중].join('\n'));
  p.때('2026-12-03', '12:22');
  assert.deepEqual(await p.돌리기(), { 한일: 'read', 받음: 0 }, '남은 블록을 다시 받지 않는다');
  assert.equal(지우기들().length, 2, '25만 자 아래면 지우지 않는다');
  const doc = 상태문서(p.뿌리, { 목록: p.목록, now: p.지금() });
  assert.ok(doc.alerts.some((a) => a.code === 'doc-trim-failed'));
  collectedStatusDoc(doc);

  // 사흘 넘은 블록은 받지 않았어도(어차피 받지 않는다) 첫 바퀴에 지운다
  const q = await 판(t, { 줄: 'docs', 일들: ['contest-gemini'], 설정: { docs: { 'contest-gemini': 문서id } } });
  const 묵은 = 블록('contest-gemini@2026-11-28T09:00', 답);
  q.도구설정('gws', { docs: { [문서id]: [앞글, 묵은, 새].join('\n') } });
  q.때('2026-12-03', '12:00');
  assert.deepEqual(await q.돌리기(), { 한일: 'read', 받음: 1 });
  assert.equal(JSON.parse(지우기들(q)[0].argv.at(-1)).requests[0].deleteContentRange.range.endIndex, 1 + 앞글.length + 1 + 묵은.length + 1);
  assert.equal(문서글(q), 새);
});

test('문서 앞 지우기 범위: 표 · 차례는 통째로만 지우고 걸치면 그 앞에서 자르며, 표 · 구역 나눔 바로 앞 줄바꿈과 본문 마지막 줄바꿈은 남긴다(탭이 없으면 tabId 없음, 색인이 없으면 null)', async () => {
  const { 지울범위 } = await 부르기('lib/문서읽기.mjs');
  const 문단 = (글, 시작) => ({ startIndex: 시작, endIndex: 시작 + 글.length, paragraph: { elements: [{ startIndex: 시작, endIndex: 시작 + 글.length, textRun: { content: 글 } }] } });
  const 표 = (시작, 끝, 칸글, 칸시작) => ({ startIndex: 시작, endIndex: 끝, table: { tableRows: [{ tableCells: [{ content: [문단(칸글, 칸시작)] }] }] } });
  const 탭문서 = (content) => ({ revisionId: 'r', tabs: [{ tabProperties: { tabId: 't.0' }, documentTab: { body: { content: [{ endIndex: 1, sectionBreak: {} }, ...content] } } }] });
  // 글: 'abc\n'[0,4) 'END\n'[4,8) 표 안 'cell\n'[8,13) 'tail\n'[13,18) — 문서 색인: abc 1, END 5, 표 9~19(칸 11), tail 19, 본문 끝 24
  const 뒤에표 = 탭문서([문단('abc\n', 1), 문단('END\n', 5), 표(9, 19, 'cell\n', 11), 문단('tail\n', 19)]);
  assert.deepEqual(지울범위(뒤에표, 8), { startIndex: 1, endIndex: 8, tabId: 't.0' }, '표 바로 앞 줄바꿈은 남긴다');
  assert.deepEqual(지울범위(뒤에표, 13), { startIndex: 1, endIndex: 8, tabId: 't.0' }, 'END가 표 안이면 표 앞에서 자른다');
  assert.deepEqual(지울범위(뒤에표, 18), { startIndex: 1, endIndex: 23, tabId: 't.0' }, '본문 마지막 줄바꿈은 남긴다');
  // 표가 통째로 범위 안이면 표까지 지운다: 'abc\n' 표 안 'x\n' 'END\n' 'tail\n'
  const 앞에표 = 탭문서([문단('abc\n', 1), 표(5, 11, 'x\n', 7), 문단('END\n', 11), 문단('tail\n', 15)]);
  assert.deepEqual(지울범위(앞에표, 10), { startIndex: 1, endIndex: 15, tabId: 't.0' });
  const 구역 = 탭문서([문단('abc\n', 1), 문단('END\n', 5), { startIndex: 9, endIndex: 10, sectionBreak: {} }, 문단('tail\n', 10)]);
  assert.deepEqual(지울범위(구역, 8), { startIndex: 1, endIndex: 8, tabId: 't.0' }, '구역 나눔 바로 앞 줄바꿈은 남긴다');
  assert.equal(지울범위(탭문서([표(1, 8, 'END\n', 3), 문단('tail\n', 8)]), 4), null, '맨 앞 표 안이면 지울 것이 없다');
  const 옛꼴 = { body: { content: [{ endIndex: 1, sectionBreak: {} }, 문단('abc\n', 1), 문단('END\n', 5), 문단('tail\n', 9)] } };
  assert.deepEqual(지울범위(옛꼴, 8), { startIndex: 1, endIndex: 9 }, '탭이 없는 옛 꼴은 tabId를 싣지 않는다');
  assert.equal(지울범위({ tabs: [{ tabProperties: { tabId: 't.0' }, documentTab: { body: { content: [{ paragraph: { elements: [{ textRun: { content: 'END\n' } }] } }] } } }] }, 4), null, '색인이 없으면 null');
});

/* ── 줄 상태 ──────────────────────────────────────────────── */

test('줄 상태: 살아 있는 다른 프로세스가 돌리는 중이면 손대지 않고, 끊긴 회차는 INTERRUPTED로 적고 되돌리며(판정 중 끊김은 멈춘 상태로), 상태 파일은 줄 이름 · 무작위가 든 임시 이름에서 rename된다', async (t) => {
  const p = await 판(t, { 일들: ['contest-gpt'] });
  p.계정('bake1');
  p.때('2026-12-03', '10:40');
  const slot = new Date(p.b.서울에서('2026-12-03', '10:30')).toISOString();
  p.상태쓰기({ state: 'running', pid: process.ppid, job: 'contest-gpt', slot, since: slot, runs: {} });
  const 앞 = fs.readFileSync(path.join(p.뿌리, 'state', 'lane-gpt.json'), 'utf8');
  assert.deepEqual(await p.돌리기(), { 한일: 'busy' });
  assert.equal(fs.readFileSync(path.join(p.뿌리, 'state', 'lane-gpt.json'), 'utf8'), 앞);
  const 죽은 = spawnSync(process.execPath, ['-e', '']).pid;
  p.상태쓰기({ state: 'running', pid: 죽은, job: 'contest-gpt', slot, since: slot, runs: {} });
  const 바뀜 = [];
  const 원래 = fs.renameSync;
  fs.renameSync = function (from, to) { 바뀜.push([String(from), String(to)]); return 원래.apply(this, arguments); };
  try { assert.deepEqual(await p.돌리기(), { 한일: 'none' }); } finally { fs.renameSync = 원래; }
  const s = p.상태();
  assert.equal(s.state, 'idle');
  assert.deepEqual([s.history.at(-1).code, s.history.at(-1).result], ['INTERRUPTED', 'failed']);
  const 상태바뀜 = 바뀜.filter(([, to]) => to === path.join(p.뿌리, 'state', 'lane-gpt.json'));
  assert.ok(상태바뀜.length >= 1);
  for (const [from] of 상태바뀜) {
    assert.equal(path.dirname(from), path.join(p.뿌리, 'state'));
    assert.match(path.basename(from), /^\.lane-gpt\.json\.gpt\.\d+\.[0-9a-f]{12}\.tmp$/);
  }
  const resumeAt = new Date(p.b.서울에서('2026-12-04', '00:00')).toISOString();
  p.상태쓰기({ state: 'running', pid: 죽은, job: 'judge', slot: null, since: slot, paused: { stopReason: 'QUOTA', resumeAt, since: slot }, runs: {} });
  await p.돌리기();
  const s2 = p.상태();
  assert.deepEqual([s2.state, s2.stopReason, s2.resumeAt], ['stopped', 'QUOTA', resumeAt], '판정이 끊기면 앞의 멈춤으로 돌아간다');
});

test('입구 bin/줄.mjs: 할 일 없음 · 다시 켜기는 0, 쓰는 법이 틀리면 2, 설정이 깨졌으면 3으로 끝난다', async (t) => {
  const 바닥 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-lanebin-'));
  t.after(() => fs.rmSync(바닥, { recursive: true, force: true }));
  const 뿌리 = path.join(바닥, 'root'), 홈 = path.join(바닥, 'home');
  fs.mkdirSync(path.join(뿌리, 'state'), { recursive: true });
  fs.mkdirSync(홈);
  const 설정 = path.join(바닥, 'config.json');
  fs.writeFileSync(설정, '{}');
  const 입구 = path.join(코드, 'bin', '줄.mjs');
  const 돌림 = (args, 덧 = {}) => spawnSync(process.execPath, [입구, ...args], { encoding: 'utf8', env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: 홈, USERPROFILE: 홈, SYNK_COLLECT_ROOT: 뿌리, SYNK_COLLECT_CONFIG: 설정, ...덧 } });
  let r = 돌림(['gpt']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { 줄: 'gpt', 한일: 'none' });
  fs.writeFileSync(path.join(뿌리, 'state', 'lane-grok.json'), JSON.stringify({ lane: 'grok', state: 'stopped', stopReason: 'BILLING', since: new Date().toISOString(), runs: {}, history: [], alerts: [] }));
  r = 돌림(['grok', '--다시켜기']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { 줄: 'grok', 한일: 'resumed' });
  const s = JSON.parse(fs.readFileSync(path.join(뿌리, 'state', 'lane-grok.json'), 'utf8'));
  assert.deepEqual([s.state, s.stopReason], ['idle', null]);
  assert.equal(돌림(['nope']).status, 2);
  assert.equal(돌림(['gpt', '--x']).status, 2);
  assert.equal(돌림([]).status, 2);
  fs.writeFileSync(설정, '{ 깨진');
  r = 돌림(['gpt']);
  assert.equal(r.status, 3);
  assert.match(r.stderr, /설정 파일을 읽지 못했다/);
});
