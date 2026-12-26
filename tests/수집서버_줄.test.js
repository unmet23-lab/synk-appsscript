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
        else if (m.method === 'account/rateLimits/read' && 몫.silent) { /* 답하지 않는다 */ }
        else if (m.method === 'account/rateLimits/read' && 몫.error) process.stdout.write(JSON.stringify({ id: m.id, error: { code: 401, message: 몫.error } }) + '\n');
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
      // foreignIds: 묶음에 없는 id로만 답한다(모델이 id를 지어낸 답)
      답 = { results: 카드들.map((c, i) => ({ id: 설정.foreignIds ? `${c.id.split(':')[0]}:${'f'.repeat(20)}${String(i).padStart(4, '0')}` : c.id,
        verdict: (설정.filter || []).some((w) => c.title.includes(w)) ? 'filtered' : 'pass', reason: 설정.reason ?? '가짜 판정', dupOf: null })) };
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
  if (할일 === 'balance') return 끝('', 'Error: API error (status 402 Payment Required): Grok Build usage balance exhausted\n', 1);
  if (할일 === 'login') return 끝('', 'Error: not logged in. Run grok login.\n', 1);
  if (할일 === 'prose-credit') return 끝(JSON.stringify({ text: 'AWS Activate 스타트업 크레딧(credits) 공고를 찾았지만 표로 정리하지 못했다. 신청서 글자 수 limit 안내도 있었다.', stopReason: 'end_turn', total_cost_usd: 0.2, num_turns: 4 }), '', 0);
  if (할일 === 'schema-error') return 끝(JSON.stringify({ subtype: 'error_max_structured_output_retries', is_error: true,
    stopReason: 설정.stop || 'end_turn', text: 설정.text, num_turns: 5, total_cost_usd: 0.2 }), 설정.err, 설정.exit || 0);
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

// 문서로: docs 줄 문서 읽기 시험은 contest-gemini를 옛 문서 태스크 꼴(runner 없음)로 쓴다 — 12-11에 contest-gemini가 runner: agy로 바뀌어도
// 문서 읽기 틀(블록 · 회차 · 정리)은 같은 블록으로 시험한다. agy 직접 수집 시험은 문서로: false로 목록.json 그대로 쓴다.
async function 판(t, { 줄 = 'gpt', 일들 = [], 설정 = { gpt: { accounts: ['bake1'] } }, 문서로 = true } = {}) {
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
  const 목록 = 목록읽기().filter((j) => 일들.includes(j.id)).map((j) => (문서로 && j.runner === 'agy' ? Object.freeze({ ...j, runner: undefined }) : j));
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
  for (const 낱 of ['exec', '--skip-git-repo-check', '--ephemeral', '--json', 'model_reasoning_effort="high"', 'web_search="live"', '-']) assert.ok(x.argv.includes(낱), 낱);
  assert.equal(x.argv[x.argv.indexOf('-s') + 1], 'read-only');
  assert.equal(x.argv[x.argv.indexOf('-m') + 1], 'gpt-6.3-astra');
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
  assert.equal(편지.model, 'gpt-6.3-astra');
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

test('쉬게 한 일: 쉬는 동안 부르지 않고, 되살리면 밀린 회차 없이 다음 정규 회차부터 돈다', async (t) => {
  const p = await 판(t, { 일들: ['info-gpt'] });
  p.계정('bake1');
  p.도구설정('codex', { answer: { report: '정보', unavailable: [], cards: [] }, quota: { bake1: { weekly: 10 } } });
  const 목록 = (칸) => p.목록.map((j) => ({ ...j, pausedFrom: '2026-12-03T10:00:00+09:00', pauseReason: '시험', ...칸 }));
  p.때('2026-12-02', '20:00');
  await p.돌리기({ 목록: 목록() });
  p.때('2026-12-03', '02:05');
  assert.equal((await p.돌리기({ 목록: 목록() })).result, 'empty', '쉬기 전 회차는 돈다');
  p.때('2026-12-05', '14:05');
  assert.deepEqual(await p.돌리기({ 목록: 목록() }), { 한일: 'none' });
  const 되살림 = 목록({ pausedUntil: '2026-12-06T10:00:00+09:00' });
  p.때('2026-12-06', '10:05');
  assert.deepEqual(await p.돌리기({ 목록: 되살림 }), { 한일: 'none' });
  p.때('2026-12-06', '14:05');
  assert.equal((await p.돌리기({ 목록: 되살림 })).result, 'empty');
  assert.deepEqual([p.실행들().length, p.상태().history.filter((h) => h.code === 'SUPERSEDED').length], [2, 0]);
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
  // 카드가 왔는데 하나도 쓸 수 없으면(제목이 없거나 칸이 다르다) 빈 답이 아니라 틀린 답이다(5회차 GQ1) — 하나라도 쓸 수 있으면 그것을 받는다
  const 틀린카드 = [카드(1, { title: null }), 카드(2, { section: 'info' })];
  p.도구설정('codex', { answer: { report: '찾음', unavailable: [], cards: 틀린카드 }, quota: { bake1: { weekly: 10 } } });
  p.때('2026-12-04', '10:31');
  assert.deepEqual(await p.돌리기(), { 한일: 'ran', job: 'contest-gpt', result: 'failed', code: 'BAD_OUTPUT' });
  p.도구설정('codex', { answer: { report: '찾음', unavailable: [], cards: [...틀린카드, 카드(3)] }, quota: { bake1: { weekly: 10 } } });
  p.때('2026-12-04', '11:05');
  assert.deepEqual(await p.돌리기(), { 한일: 'ran', job: 'contest-gpt', result: 'ok', code: null });
  // 같은 회차를 다시 부르면 편지 이름 끝이 무작위라 이름 차례가 부른 차례가 아니다 — 된 편지를 골라 본다
  assert.deepEqual(p.받은편지().map((n) => p.편지(n)).filter((x) => x.status === 'ok').map((x) => x.cards.map((c) => c.title)), [['AI 영상 공모 3']]);
});

test('gpt 계정: 설정이 없으면 빈 목록(bake1 묵시 폴백 금지), 수집은 95% 문턱 아래인 첫 계정을 쓰고, 모두 넘으면 풀리는 시각까지 멈췄다가 저절로 다시 돈다(상태 문서의 줄 꼴은 그대로)', async (t) => {
  const { gpt계정들 } = await 부르기('lib/줄.mjs');
  const { 상태문서 } = await 부르기('lib/상태.mjs');
  assert.deepEqual(gpt계정들({}), []);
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

/** 판정 묶음에 넣을 카드(선별이 만든 카드 꼴의 필요한 칸만). */
const 판정카드 = (n, 칸 = 'contest') => ({
  id: `${칸}:${String(n).repeat(24).slice(0, 24)}`, title: `${칸} 카드 ${n}`, url: null, officialUrl: null, organizer: null, round: null, summary: null,
  deadline: null, eligibility: null, aiClause: null, whyUs: null, facts: [],
});

test('gpt 시간: 회차 한 번의 시간은 계정을 바꿔도 하나로 센다(systemd 85분 안) — 첫 계정이 70분 만에 한도에 닿으면 남은 시간이 짧아 다음 계정을 부르지 않고 회차를 기록하며 끝내고(줄은 멈추지 않음), 다음 바퀴가 새 시간으로 다음 계정을 부른다(판정도 같다)', async (t) => {
  const 판정 = await 부르기('lib/판정.mjs');
  const p = await 판(t, { 일들: ['contest-gpt'], 설정: { gpt: { accounts: ['bake1', 'bake2'] } } });
  p.계정('bake1');
  p.계정('bake2');
  p.도구설정('codex', { exec: { bake1: 'quota', bake2: 'answer' }, answer: { report: 'r', unavailable: [], cards: [카드(1)] }, quota: { bake1: { weekly: 10 }, bake2: { weekly: 20 } } });
  p.때('2026-12-03', '09:00');
  await p.돌리기();
  const 기준 = p.때('2026-12-03', '10:31');
  // 가짜 시계: codex 실행 하나가 70분 걸린 것으로 친다(첫 계정이 70분 일하다 한도에 닿음)
  const r = await p.돌리기({ 지금: () => 기준 + p.실행들().length * 70 * 60e3 });
  assert.deepEqual(r, { 한일: 'ran', job: 'contest-gpt', result: 'failed', code: 'QUOTA' });
  assert.deepEqual(p.실행들().map((x) => x.계정), ['bake1'], '85분 가운데 남은 10분으로는 다음 계정을 부르지 않는다');
  let s = p.상태();
  assert.deepEqual([s.state, s.stopReason, s.resumeAt], ['idle', null, null], '다음 계정이 남았을 수 있으니 줄을 멈추지 않는다');
  assert.equal(s.quota.accounts.bake1.until, p.b.서울에서('2026-12-03', '15:05'), '한도에 닿은 계정은 막아 둔다');
  assert.deepEqual([s.runs['contest-gpt'].result, s.runs['contest-gpt'].code], ['failed', 'QUOTA'], '회차는 끊기지 않고 기록된다');
  assert.equal(p.받은편지().length, 1);
  p.때('2026-12-03', '11:43');
  assert.deepEqual(await p.돌리기(), { 한일: 'ran', job: 'contest-gpt', result: 'ok', code: null }, '다음 바퀴가 새 시간으로 bake2를 부른다');
  assert.deepEqual(p.실행들().map((x) => x.계정), ['bake1', 'bake2']);

  // 판정: 첫 계정이 75분 만에 로그인이 풀리면 남은 5분으로는 다음 계정을 부르지 않고, 로그인된 계정이 남았을 수 있으니 줄을 멈추지 않는다
  const q = await 판(t, { 설정: { gpt: { accounts: ['bake1', 'bake2'] } } });
  q.계정('bake1');
  q.계정('bake2');
  q.도구설정('codex', { exec: { bake1: 'login', bake2: 'answer' }, quota: { bake1: { weekly: 10 }, bake2: { weekly: 20 } } });
  const 묶음 = 판정.묶음쓰기(q.뿌리, { section: 'contest', cards: [판정카드('a')], criteria: '조건표', cases: [], live: [], now: q.b.서울에서('2026-12-03', '10:00') });
  const 기준2 = q.때('2026-12-03', '10:05');
  assert.deepEqual(await q.돌리기({ 지금: () => 기준2 + q.실행들().length * 75 * 60e3 }), { 한일: 'judged', batchId: 묶음, result: 'failed', code: 'LOGIN_EXPIRED', judged: 0 });
  assert.deepEqual(q.실행들().map((x) => x.계정), ['bake1']);
  s = q.상태();
  assert.deepEqual([s.state, s.stopReason], ['idle', null], '로그인 풀림 하나로 줄을 멈추지 않는다');
  assert.equal(s.quota.accounts.bake1.login, false);
  q.때('2026-12-03', '11:52');
  const r3 = await q.돌리기();
  assert.deepEqual([r3.한일, r3.batchId, r3.result], ['judged', 묶음, 'ok'], '30분 뒤 다음 계정으로 같은 묶음을 판정한다');
  assert.deepEqual(q.실행들().map((x) => x.계정), ['bake1', 'bake2']);
});

test('gpt 시간: 계정을 바꾸면 다음 계정은 회차에 남은 시간만 쓴다(일 한도 75분을 새로 주지 않는다) — 실제로 부를 때 그 시간만 주고, 준 시간은 원문 usage.limitMs에도 남는다', async (t) => {
  const gpt = await 부르기('lib/부르기gpt.mjs');
  const p = await 판(t, { 일들: ['contest-gpt'], 설정: { gpt: { accounts: ['bake1', 'bake2'] } } });
  p.계정('bake1');
  p.계정('bake2');
  p.도구설정('codex', { exec: { bake1: 'quota', bake2: 'answer' }, answer: { report: 'r', unavailable: [], cards: [] }, quota: { bake1: { weekly: 10 }, bake2: { weekly: 20 } } });
  p.때('2026-12-03', '09:00');
  await p.돌리기();
  const 기준 = p.때('2026-12-03', '10:31');
  // 가짜 codex는 바로 끝나 시간 한도를 드러내지 않는다 — 실제 부르기를 감싸 계정마다 받은 시간을 본다(GB5)
  const 준시간 = [];
  const GPT부르기 = (a) => { 준시간.push([path.basename(a.codexHome).replace(/^\.codex-/, ''), a.시간ms]); return gpt.GPT부르기(a); };
  // 첫 계정이 30분 만에 한도에 닿으면 회차에 남은 시간은 85분 − 뒷정리 5분 − 30분 = 50분이다(일 한도 75분의 절반은 넘으니 bake2를 부른다).
  const r = await p.돌리기({ 지금: () => 기준 + (p.실행들().length ? 30 * 60e3 : 0), GPT부르기 });
  assert.deepEqual(r, { 한일: 'ran', job: 'contest-gpt', result: 'empty', code: null });
  assert.deepEqual(p.실행들().map((x) => x.계정), ['bake1', 'bake2']);
  assert.deepEqual(준시간, [['bake1', 75 * 60e3], ['bake2', 50 * 60e3]], 'bake2를 부를 때 남은 50분만 준다');
  const 편지 = p.편지(p.받은편지()[0]);
  assert.deepEqual([편지.usage.account, 편지.usage.limitMs], ['bake2', 50 * 60e3], '준 시간은 원문에도 남는다');
  assert.equal(편지.usage.quotaBefore, 20, '부르기 전 몫도 결과를 낸 계정(bake2)의 것이다(5회차 GQ6)');
  // 한 번에 끝난 회차는 일 한도를 그대로 쓴다
  p.도구설정('codex', { exec: { bake2: 'answer' }, answer: { report: 'r', unavailable: [], cards: [] }, quota: { bake1: { weekly: 10 }, bake2: { weekly: 20 } } });
  p.때('2026-12-04', '10:31');
  await p.돌리기({ GPT부르기 });
  // (하루 뒤에는 bake1의 막힘이 풀려 어느 계정이 부를지는 고르기에 달렸다 — 여기서는 받은 시간만 본다)
  assert.deepEqual(준시간.slice(2).map((x) => x[1]), [75 * 60e3], '한 번에 끝난 회차는 일 한도 75분을 그대로 준다');
  assert.equal(p.편지(p.받은편지().find((n) => n.includes('20261204T1030'))).usage.limitMs, 75 * 60e3);
});

/** 몫 읽기 답(부르기gpt.몫풀기 꼴). */
const 몫답 = (weeklyUsedPct) => ({ weeklyUsedPct, sessionUsedPct: 1, weeklyResetsAt: null, sessionResetsAt: null });
const 계정이름 = (codexHome) => path.basename(codexHome).replace(/^\.codex-/, '');

test('gpt 시간(3회차 GD5): 남은 시간은 부르기 바로 앞에서 잰다 — 37분 31초를 남기고 첫 계정이 한도에 닿은 뒤 다음 계정 조회에 2초가 걸리면, 37분 29초로 부르지 않고 회차를 적고 끝내며(줄은 멈추지 않음) 다음 깸이 새 시간으로 부른다', async (t) => {
  const gpt = await 부르기('lib/부르기gpt.mjs');
  const p = await 판(t, { 일들: ['contest-gpt'], 설정: { gpt: { accounts: ['bake1', 'bake2'] } } });
  p.계정('bake1');
  p.계정('bake2');
  p.도구설정('codex', { exec: { bake1: 'quota', bake2: 'answer' }, answer: { report: 'r', unavailable: [], cards: [] } });
  p.때('2026-12-03', '09:00');
  await p.돌리기();
  const 기준 = p.때('2026-12-03', '10:31');
  const 마감 = 기준 + 80 * 60e3; // 85분 − 뒷정리 5분
  const 준시간 = [];
  const 몫읽기 = async () => { p.더하기(2000); return 몫답(10); }; // 몫 읽기 한 번에 2초
  // 첫 부르기는 마감 37분 31초 앞에서 끝난다(가짜 시계)
  const GPT부르기 = async (a) => { 준시간.push([계정이름(a.codexHome), a.시간ms]); const r = await gpt.GPT부르기(a); p.더하기(마감 - (37 * 60 + 31) * 1e3 - p.지금()); return r; };
  assert.deepEqual(await p.돌리기({ 몫읽기, GPT부르기 }), { 한일: 'ran', job: 'contest-gpt', result: 'failed', code: 'QUOTA' });
  assert.deepEqual(준시간, [['bake1', 75 * 60e3]], '조회 2초가 빠진 37분 29초는 75분의 절반보다 짧아 bake2를 부르지 않는다');
  const s = p.상태();
  assert.deepEqual([s.state, s.stopReason, s.runs['contest-gpt'].code], ['idle', null, 'QUOTA'], '다음 계정이 남았으니 줄을 멈추지 않는다');
  p.더하기(2 * 60e3);
  const r = await p.돌리기({ 몫읽기, GPT부르기: (a) => { 준시간.push([계정이름(a.codexHome), a.시간ms]); return gpt.GPT부르기(a); } });
  assert.deepEqual([r.한일, r.job, r.result], ['ran', 'contest-gpt', 'empty'], '다음 깸이 같은 회차를 bake2로 돈다');
  assert.deepEqual(준시간.at(-1), ['bake2', 75 * 60e3], '새 깸은 새 시간이다');
});

test('gpt 시간(3회차 GD5): 한 번도 부르지 못했으면 「이번에는 돌지 않음」이다 — 원문 · 회차 기록 · 다시 부르기 횟수 · 판정 실패 때를 건드리지 않아 다음 깸이 같은 회차와 묶음을 새 시간으로 돈다(멈춰 있던 줄은 멈춘 채로)', async (t) => {
  const 판정 = await 부르기('lib/판정.mjs');
  const p = await 판(t, { 일들: ['contest-gpt'] });
  p.계정('bake1');
  p.도구설정('codex', { answer: { report: 'r', unavailable: [], cards: [] }, quota: { bake1: { weekly: 10 } } });
  p.때('2026-12-03', '09:00');
  await p.돌리기();
  const 앞runs = p.상태().runs;
  p.때('2026-12-03', '10:31');
  // 계정 조회가 43분 걸린 것으로 친다 → 남은 37분은 75분의 절반(37분 30초)보다 짧다
  const 느린몫 = async () => { p.더하기(43 * 60e3); return 몫답(10); };
  const 회차 = new Date(p.b.서울에서('2026-12-03', '10:30')).toISOString();
  assert.deepEqual(await p.돌리기({ 몫읽기: 느린몫 }), { 한일: 'not-run', job: 'contest-gpt', slot: 회차, code: 'NO_TIME' });
  assert.deepEqual([p.실행들().length, p.받은편지().length], [0, 0], '부르지도 원문을 쓰지도 않는다');
  let s = p.상태();
  assert.deepEqual([s.state, s.job, s.slot, s.stopReason], ['idle', null, null, null]);
  assert.deepEqual(s.runs, 앞runs, '회차 기록을 건드리지 않는다');
  assert.ok(!s.history.some((h) => h.slot === 회차), '실행 기록(상태 문서)에도 싣지 않는다');
  p.더하기(2 * 60e3);
  const r = await p.돌리기();
  assert.deepEqual([r.한일, r.job, r.result], ['ran', 'contest-gpt', 'empty'], '다음 깸이 같은 회차를 돈다');
  assert.equal(p.상태().runs['contest-gpt'].attempts, 1, '돌지 않은 깸은 다시 부르기 횟수에 들지 않는다');

  // 판정: 몫이 바닥나 멈춘 줄에서 판정 한도 20분의 절반도 못 남기면 부르지 않고, 멈춘 상태를 그대로 되돌린다
  const q = await 판(t);
  q.계정('bake1');
  q.도구설정('codex', { quota: { bake1: { weekly: 10 } } });
  const 묶음 = 판정.묶음쓰기(q.뿌리, { section: 'contest', cards: [판정카드('a')], criteria: '조건표', cases: [], live: [], now: q.b.서울에서('2026-12-03', '10:00') });
  const 풀림 = new Date(q.b.서울에서('2026-12-05', '09:00')).toISOString(), 멈춘때 = new Date(q.b.서울에서('2026-12-03', '08:00')).toISOString();
  q.상태쓰기({ state: 'stopped', stopReason: 'QUOTA', resumeAt: 풀림, since: 멈춘때, startedAt: 멈춘때 });
  q.때('2026-12-03', '10:05');
  const 느린몫2 = async () => { q.더하기(71 * 60e3); return 몫답(10); };
  assert.deepEqual(await q.돌리기({ 몫읽기: 느린몫2 }), { 한일: 'judge-not-run', batchId: 묶음, code: 'NO_TIME' });
  assert.deepEqual([q.실행들().length, q.받은편지().length], [0, 0], '판정 답 편지를 쓰지 않는다');
  s = q.상태();
  assert.deepEqual([s.state, s.stopReason, s.resumeAt, s.since, s.paused, s.job], ['stopped', 'QUOTA', 풀림, 멈춘때, null, null], '멈춰 있던 줄은 멈춘 채로');
  assert.deepEqual([s.judge.failedAt, s.judge.answered, s.judge.history], [null, [], []], '실패로 적지 않는다');
  q.더하기(2 * 60e3);
  const r2 = await q.돌리기();
  assert.deepEqual([r2.한일, r2.batchId, r2.result], ['judged', 묶음, 'ok'], '30분을 기다리지 않고 다음 깸이 판정한다');
});

test('gpt 시간(3회차 GD5): 뒷정리의 계정 조회도 이번 깸 안에서만 한다 — 몫 읽기마다 20초가 걸려도 상태를 쓸 30초를 systemd 한도(85분) 안에 남기고, 시간이 없어 읽지 못한 계정은 쓸 수 있는 것으로 보아 줄을 멈추지 않는다', async (t) => {
  const gpt = await 부르기('lib/부르기gpt.mjs');
  const 계정들 = Array.from({ length: 12 }, (_, i) => `bake${i + 1}`);
  const p = await 판(t, { 일들: ['benchmark-gpt'], 설정: { gpt: { accounts: 계정들 } } });
  for (const a of 계정들) p.계정(a);
  p.도구설정('codex', { exec: { bake1: 'quota' } });
  p.때('2026-12-04', '09:00');
  await p.돌리기();
  const 기준 = p.때('2026-12-04', '16:31');
  // 몫 읽기는 받은 한도를 다 쓰고 끝난다(가장 느린 꼴). bake1만 문턱 아래이고, 나머지는 96%라 벤치마킹(85%) · 일반 수집(95%) 어느 쪽에도 못 쓴다
  const 읽음 = [];
  const 몫읽기 = async (a) => { const ms = a.시간ms ?? 20e3; 읽음.push([계정이름(a.codexHome), ms]); p.더하기(ms); return 몫답(계정이름(a.codexHome) === 'bake1' ? 10 : 96); };
  // 첫 계정은 79분 일하다 한도에 닿는다 → 다음 계정 찾기(85%)가 11개를 읽고 못 찾은 뒤, 뒷정리가 일반 수집 문턱(95%)으로 다시 찾는다
  const GPT부르기 = async (a) => { const r = await gpt.GPT부르기(a); p.더하기(기준 + 79 * 60e3 - p.지금()); return r; };
  assert.deepEqual(await p.돌리기({ 몫읽기, GPT부르기 }), { 한일: 'ran', job: 'benchmark-gpt', result: 'failed', code: 'QUOTA' });
  assert.ok(p.지금() <= 기준 + 85 * 60e3 - 30e3, `마지막 몫 읽기가 깸 ${(p.지금() - 기준) / 1e3}초에 끝났다 — 상태를 쓸 30초를 남긴다`);
  assert.ok(읽음.every(([, ms]) => ms >= 1000 && ms <= 20e3), '한 번의 몫 읽기는 20초 안이고, 1초도 남지 않았으면 읽지 않는다');
  const s = p.상태();
  assert.deepEqual([s.state, s.stopReason], ['idle', null], '읽지 못한 계정이 남았으니 줄을 멈추지 않는다');
  assert.ok(s.quota.accounts.bake1.until > 기준, '한도에 닿은 계정은 막아 둔다');
});

/**
 * systemd 시간 값(systemd.time(7)) → ms. 단위 없는 수는 초, 0과 infinity는 한도 없음(Infinity)이다. 낱칸을 이어 쓸 수 있다(「1h 25min」 · 「55s500ms」).
 * systemd가 읽지 못하는 값은 경고만 하고 그 줄을 버리므로, 시험은 던져서 사람이 보게 한다.
 */
function systemd시간(값) {
  const 단위 = new Map([
    ...['usec', 'us', 'μs', 'µs'].map((u) => [u, 1e-3]), ...['msec', 'ms'].map((u) => [u, 1]),
    ...['seconds', 'second', 'sec', 's', ''].map((u) => [u, 1e3]), ...['minutes', 'minute', 'min', 'm'].map((u) => [u, 60e3]),
    ...['hours', 'hour', 'hr', 'h'].map((u) => [u, 3600e3]), ...['days', 'day', 'd'].map((u) => [u, 864e5]),
    ...['weeks', 'week', 'w'].map((u) => [u, 7 * 864e5]), ...['months', 'month', 'M'].map((u) => [u, 30.44 * 864e5]),
    ...['years', 'year', 'y'].map((u) => [u, 365.25 * 864e5]),
  ]);
  const v = 값.trim();
  if (v === 'infinity') return Infinity;
  const 낱칸 = /\s*(\d+(?:\.\d*)?|\.\d+)\s*([A-Za-zμµ]*)/y;
  let 합 = 0, i = 0;
  while (i < v.length) {
    낱칸.lastIndex = i;
    const m = 낱칸.exec(v);
    if (!m || !단위.has(m[2])) throw Error(`systemd가 읽지 못하는 시간 값이다: ${값}`);
    합 += Number(m[1]) * 단위.get(m[2]);
    i = 낱칸.lastIndex;
  }
  if (!v) throw Error('빈 시간 값');
  return 합 === 0 ? Infinity : 합;
}

/**
 * 서비스 이름 하나에서 systemd v255가 보는 drop-in 곳들(service.d 앞까지, 겹침 포함)을 그 차례로 낸다 — src/shared/dropin.c의
 * unit_file_find_dirs 그대로다(4회차 GG2). 이름의 곳 → 인스턴스면 틀 이름으로 같은 셈 → 이름(@ 앞)을 마지막 -에서 자른 앞마디(끝이 -면 한 번만
 * 떼고 그 앞 -까지 남긴다)에 인스턴스를 붙인 이름으로 같은 셈. 그래서 인스턴스 앞마디의 곳(synk-collect-@gpt.service.d)과 그 틀
 * (synk-collect-@.service.d)도 읽힌다.
 */
function systemd드롭인곳(이름) {
  const 곳들 = [`${이름}.d`];
  const m = /^([^@]+)@(.*)\.service$/.exec(이름);
  const 인스턴스 = m && m[2] ? m[2] : null;
  if (인스턴스 !== null) 곳들.push(...systemd드롭인곳(`${m[1]}@.service`));
  let 앞 = m ? m[1] : 이름.replace(/\.service$/, '');
  for (let 뗌 = false; ;) {
    const i = 앞.lastIndexOf('-');
    if (i <= 0) return 곳들; // -가 없거나 맨 앞에만 있다
    if (i + 1 < 앞.length || 뗌) { 앞 = 앞.slice(0, i + 1); break; }
    앞 = 앞.slice(0, i); 뗌 = true; // 끝의 -는 한 번만 뗀다
  }
  return [...곳들, ...systemd드롭인곳(`${앞}${인스턴스 === null ? '' : `@${인스턴스}`}.service`)];
}

/**
 * 설정 파일 글 → systemd v255 conf-parser가 한 줄로 읽어 parse_line에 넘기는 줄들(앞뒤 빈칸을 뗀 것)(4회차 GG7). 첫 글자(앞 빈칸 뒤)가 # · ;인
 * 줄은 이어 쓰는 중에도 건너뛰고 이음을 시작하지도 않는다. 끝에 이스케이프되지 않은 \가 있으면 그것을 빈칸으로 바꾸고 다음 줄을 그대로 잇는다.
 * 빈 줄은 이음을 끝내고, 글 끝에서 이어 쓰던 줄도 한 줄로 읽는다.
 */
function systemd줄들(글) {
  const 뗌 = (s) => s.replace(/^[ \t\n\r]+|[ \t\n\r]+$/g, ''); // systemd의 WHITESPACE
  const out = [];
  let 이음 = null;
  for (const 줄 of 글.split(/\r\n|\r|\n/)) {
    if (/^[ \t\n\r]*[#;]/.test(줄)) continue;
    const p = 이음 === null ? 줄 : 이음 + 줄;
    let 이스케이프 = false;
    for (const 글자 of p) 이스케이프 = 이스케이프 ? false : 글자 === '\\';
    if (이스케이프) { 이음 = p.slice(0, -1) + ' '; continue; }
    out.push(뗌(p));
    이음 = null;
  }
  if (이음 !== null) out.push(뗌(이음));
  return out;
}

/**
 * 인스턴스 서비스(<이름>@<인스턴스>.service)가 systemd v255에서 실제로 받는 시작 한도(ms)를 단위 폴더의 파일로 셈한다.
 * 본 파일(인스턴스 파일이 없으면 틀 <이름>@.service)을 읽은 뒤 drop-in을 읽는다. drop-in 곳은 systemd드롭인곳의 차례 뒤에 service.d이고,
 * 모든 곳의 *.conf를 파일 이름 순으로 한 줄에 세운다. 같은 이름이 여러 곳에 있으면 앞 곳(인스턴스가 가장 앞)의 것만 쓴다. 줄은 systemd줄들로 읽는다.
 * [Service]의 TimeoutStartSec=와 TimeoutSec=(시작 · 멈춤 둘 다)가 뒤에 읽은 것으로 덮인다. 빈 값은 systemd가 시간으로 읽지 못해(EINVAL) 경고만 하고
 * 버리는 줄이라 앞서 읽은 한도가 그대로다(4회차 GG6, load-fragment.c config_parse_service_timeout).
 * 덧은 시험이 끼워 보는 가상 drop-in [{ 곳, 이름, 글 }]이다(같은 곳의 같은 이름이면 실제 파일 대신 쓴다).
 */
function systemd시작한도(dir, 단위이름, 덧 = []) {
  const m = /^([^@]+)@(.+)\.service$/.exec(단위이름);
  assert.ok(m, `인스턴스 서비스 이름이 아니다: ${단위이름}`);
  const 틀 = `${m[1]}@.service`;
  const 본 = fs.existsSync(path.join(dir, 단위이름)) ? 단위이름 : 틀;
  const 고른 = new Map(); // 파일 이름 → 글
  for (const 곳 of [...systemd드롭인곳(단위이름), 'service.d']) {
    for (const x of 덧.filter((d) => d.곳 === 곳)) if (!고른.has(x.이름)) 고른.set(x.이름, x.글);
    const 자리 = path.join(dir, 곳);
    if (!fs.existsSync(자리)) continue;
    for (const f of fs.readdirSync(자리).filter((n) => n.endsWith('.conf'))) if (!고른.has(f)) 고른.set(f, fs.readFileSync(path.join(자리, f), 'utf8'));
  }
  let 한도 = 90e3;
  for (const 글 of [fs.readFileSync(path.join(dir, 본), 'utf8'), ...[...고른.keys()].sort().map((f) => 고른.get(f))]) {
    let 칸 = null;
    for (const l of systemd줄들(글)) {
      if (!l || /^[#;]/.test(l)) continue;
      const 칸머리 = /^\[([^\]]+)\]$/.exec(l);
      if (칸머리) { 칸 = 칸머리[1]; continue; }
      const i = l.indexOf('=');
      if (칸 !== 'Service' || i < 0) continue;
      const 키 = l.slice(0, i).trim(), 값 = l.slice(i + 1).trim();
      if ((키 === 'TimeoutStartSec' || 키 === 'TimeoutSec') && 값 !== '') 한도 = systemd시간(값);
    }
  }
  return 한도;
}

test('gpt 줄 시간 한도: 코드가 세는 줄 시간은 systemd가 gpt 줄 단위에 실제로 주는 시작 한도(틀과 drop-in을 systemd처럼 합친 값)와 같고, gpt 일과 판정의 한도는 뒷정리 몫을 남긴다', async () => {
  const { gpt줄시간 } = await 부르기('lib/줄.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const 단위 = path.join(코드, 'systemd');
  const gpt단위 = 'synk-collect-lane@gpt.service';
  assert.equal(systemd시작한도(단위, gpt단위), gpt줄시간.한도, 'systemd가 gpt 줄에 주는 시작 한도와 같다');
  // 셈 자체(GB6): 뒤 번호 drop-in의 어느 꼴이든, 틀 drop-in도 이름 순으로, 같은 이름은 인스턴스가 이기게 systemd처럼 합친다
  const 인스턴스곳 = `${gpt단위}.d`, 틀곳 = 'synk-collect-lane@.service.d';
  const 덧붙여 = (...덧) => systemd시작한도(단위, gpt단위, 덧.map(([곳, 이름, 줄]) => ({ 곳, 이름, 글: `[Service]\n${줄}\n` })));
  assert.equal(덧붙여([인스턴스곳, '90-late.conf', 'TimeoutStartSec=60s']), 60e3, '뒤 번호 drop-in의 TimeoutStartSec=60s가 이긴다');
  assert.equal(덧붙여([인스턴스곳, '90-late.conf', 'TimeoutStartSec=3600']), 3600e3, '단위 없는 수는 초다');
  assert.equal(덧붙여([인스턴스곳, '90-late.conf', 'TimeoutStartSec=1h 25min']), 85 * 60e3, '낱칸을 이어 쓴 꼴');
  // 빈 값은 systemd가 시간으로 읽지 못해 버리는 줄이다 — 기본값(90초)으로 돌리지 않고 앞서 읽은 한도를 그대로 둔다(4회차 GG6)
  assert.equal(덧붙여([인스턴스곳, '90-late.conf', 'TimeoutStartSec=']), gpt줄시간.한도, '빈 값 앞에 읽은 85분이 그대로다');
  assert.equal(덧붙여([인스턴스곳, '80-a.conf', 'TimeoutStartSec=60s'], [인스턴스곳, '90-b.conf', 'TimeoutSec=']), 60e3, '뒤 파일의 빈 TimeoutSec=도 앞 값을 지우지 않는다');
  assert.equal(덧붙여([틀곳, '90-late.conf', 'TimeoutSec=1h']), 3600e3, '틀 drop-in도 합치고, TimeoutSec=도 시작 한도를 정한다');
  // drop-in 곳은 systemd v255 dropin.c의 차례다(4회차 GG2): 대시 앞마디에 인스턴스를 붙인 곳과 그 틀까지 읽고, 같은 이름은 앞 곳이 가린다
  assert.deepEqual(systemd드롭인곳(gpt단위), [인스턴스곳, 틀곳, 'synk-collect-.service.d', 'synk-.service.d', 'synk-collect-@gpt.service.d', 'synk-collect-@.service.d',
    'synk-.service.d', 'synk-@gpt.service.d', 'synk-@.service.d']);
  assert.equal(덧붙여(['synk-collect-@gpt.service.d', '90-short.conf', 'TimeoutStartSec=60s']), 60e3, '대시 앞마디에 인스턴스를 붙인 곳의 60초가 실제 한도다');
  for (const [곳, 값, ms] of [['synk-collect-@.service.d', '2min', 120e3], ['synk-@gpt.service.d', '3min', 180e3], ['synk-@.service.d', '4min', 240e3], ['synk-.service.d', '5min', 300e3], ['service.d', '6min', 360e3]]) {
    assert.equal(덧붙여([곳, '90-late.conf', `TimeoutStartSec=${값}`]), ms, 곳);
  }
  assert.equal(덧붙여([틀곳, '90-x.conf', 'TimeoutStartSec=2min'], ['synk-collect-@gpt.service.d', '90-x.conf', 'TimeoutStartSec=60s']), 120e3, '같은 이름이면 틀 곳이 인스턴스 앞마디 곳을 가린다');
  assert.equal(덧붙여(['synk-collect-.service.d', '90-x.conf', 'TimeoutStartSec=2min'], ['synk-collect-@gpt.service.d', '90-x.conf', 'TimeoutStartSec=60s']), 120e3, '틀의 앞마디 곳이 인스턴스 앞마디 곳보다 앞이다');
  assert.equal(덧붙여(['synk-@gpt.service.d', '90-x.conf', 'TimeoutStartSec=3min'], ['service.d', '90-x.conf', 'TimeoutStartSec=60s']), 180e3, 'service.d는 맨 뒤다');
  // 줄 읽기는 systemd v255 conf-parser다(4회차 GG7): 이어 쓰는 중의 주석 줄은 건너뛰고 남은 줄을 잇는다
  assert.equal(덧붙여([인스턴스곳, '90-late.conf', 'TimeoutStartSec=1h \\\n# 주석\n  ; 주석\n  25min']), 85 * 60e3, '주석을 사이에 둔 1h 25min');
  assert.equal(덧붙여([인스턴스곳, '90-late.conf', 'TimeoutStartSec=1h\\\n25min']), 85 * 60e3, '끝의 \\는 빈칸으로 바뀌어 잇는다');
  assert.equal(덧붙여([인스턴스곳, '90-late.conf', 'TimeoutStartSec=1h \\\n\n25min']), 3600e3, '빈 줄은 이음을 끝낸다');
  assert.equal(덧붙여([인스턴스곳, '90-late.conf', '# 메모 \\\nTimeoutStartSec=5min']), 300e3, '\\로 끝나는 주석 줄은 다음 줄을 삼키지 않는다');
  assert.equal(systemd시작한도(단위, gpt단위, [{ 곳: 인스턴스곳, 이름: '90-late.conf', 글: '[Service]\nTimeoutStartSec=1h \\' }]), 3600e3, '줄바꿈 없는 글 끝의 이음도 한 줄로 읽는다');
  assert.equal(덧붙여([틀곳, '10-lane.conf', 'TimeoutStartSec=60s']), gpt줄시간.한도, '같은 이름이면 인스턴스 drop-in이 틀 것을 가린다');
  assert.equal(덧붙여([인스턴스곳, '20-a.conf', 'TimeoutStartSec=60s'], [틀곳, '30-b.conf', 'TimeoutStartSec=85min']), 85 * 60e3, '곳이 아니라 파일 이름 순이다');
  assert.equal(덧붙여([인스턴스곳, '30-b.conf', 'TimeoutStartSec=60s'], [틀곳, '20-a.conf', 'TimeoutStartSec=85min']), 60e3);
  assert.equal(덧붙여(['synk-collect-.service.d', '90-late.conf', 'TimeoutStartSec=2min']), 120e3, '이름 앞마디 곳도 읽는다');
  assert.equal(systemd시작한도(단위, gpt단위, [{ 곳: 인스턴스곳, 이름: '90-late.conf', 글: '[Unit]\nTimeoutStartSec=60s\n' }]), gpt줄시간.한도, '[Service] 밖의 줄은 systemd도 쓰지 않는다');
  assert.throws(() => 덧붙여([인스턴스곳, '90-late.conf', 'TimeoutStartSec=85분']), /읽지 못하는/);
  for (const [값, ms] of [['5100', 5100e3], ['85min', 85 * 60e3], ['85 min', 85 * 60e3], ['1.5h', 5400e3], ['5min 20s', 320e3], ['55s500ms', 55.5e3], ['2 hours', 7200e3], ['infinity', Infinity], ['0', Infinity]]) {
    assert.equal(systemd시간(값), ms, 값);
  }
  assert.ok(gpt줄시간.뒷정리 >= 3 * 60e3);
  assert.ok(gpt줄시간.쓰기 > 0 && gpt줄시간.쓰기 < gpt줄시간.뒷정리, '몫 읽기를 끝낸 뒤 상태를 쓸 몫이 뒷정리 안에 있다');
  assert.ok(gpt줄시간.판정 <= gpt줄시간.한도 - gpt줄시간.뒷정리, '판정 한도가 뒷정리 몫을 남긴다');
  for (const job of 목록읽기().filter((j) => j.lane === 'gpt')) assert.ok(job.timeoutMin * 60e3 <= gpt줄시간.한도 - gpt줄시간.뒷정리, `${job.id} 시간 한도가 뒷정리 몫을 남긴다`);
});

test('muse 줄 시간 한도: muse 줄 단위도 systemd에서 gpt 줄과 같은 시작 한도(85분)를 받아 코드가 같은 값으로 세고, muse 일마다(공식 게시판 훑기 둘과 그 뒤에 더한 일) 한도는 뒷정리 몫을 남긴다', async () => {
  const { gpt줄시간 } = await 부르기('lib/줄.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  assert.equal(systemd시작한도(path.join(코드, 'systemd'), 'synk-collect-lane@muse.service'), gpt줄시간.한도, 'systemd가 muse 줄에 주는 시작 한도와 같다');
  const 일들 = 목록읽기().filter((j) => j.lane === 'muse');
  for (const id of ['contest-muse', 'info-muse']) assert.ok(일들.some((j) => j.id === id), `${id}는 muse 줄 일이다`);
  for (const job of 일들) assert.ok(job.timeoutMin * 60e3 <= gpt줄시간.한도 - gpt줄시간.뒷정리, `${job.id} 시간 한도가 뒷정리 몫을 남긴다`);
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

test('판정 선별은 무료 경로로 확정한 것만 빼고 불확실한 카드와 키가 없는 회차를 GPT로 넘긴다', async (t) => {
  const 판정 = await 부르기('lib/판정.mjs');
  const p = await 판(t);
  p.계정('bake1');
  p.때('2026-12-14', '10:00');
  const 쓰기 = (...cards) => 판정.묶음쓰기(p.뿌리, { section: 'info', cards, criteria: '조건표', cases: [], live: [], now: p.지금() });
  const a = 판정카드('a', 'info'), b = 판정카드('b', 'info');
  const 판단env = { SYNK_ENABLE_GEMINI_DECISION: '1', SYNK_GEMINI_FREE_API_KEY: 'test-key-gemini',
    SUBQ_API_KEY: 'test-key-expired', SYNK_SNAP_PROMOTION_EXPIRES_KST: '2026-12-13', SYNK_GEMINI_FREE_EXPIRES_KST: '2099-01-01' };
  const 호출 = [];
  const 판단 = async input => {
    호출.push(input.provider);
    return { ok: true, answers: { c0: { choice: 'pass', confidence: 0.95 }, c1: { choice: 'filtered', confidence: 0.1 } } };
  };
  const id = 쓰기({ ...a, title: '같은 모집', url: 'https://a.example.edu/event' }, { ...b, title: '같은 모집', url: 'https://b.example.edu/news' });
  assert.equal((await p.돌리기({ 판단, 판단env })).judged, 2);
  assert.deepEqual(호출, []);
  assert.ok(p.실행들().at(-1).프롬프트.includes(a.id) && p.실행들().at(-1).프롬프트.includes(b.id));
  const 읽기 = k => p.편지(p.받은편지().find(n => n.startsWith('judge-' + k)));
  assert.deepEqual(읽기(id).results.map(r => [r.id, r.by || 'GPT']), [[a.id, 'GPT'], [b.id, 'GPT']]);
  const id2 = 쓰기(a);
  assert.equal((await p.돌리기({ 판단, 판단env })).judged, 1);
  assert.equal(읽기(id2).model, 'gemini-decision');
  assert.equal(읽기(id2).results[0].by, 'L1');
  assert.deepEqual(호출, ['gemini-decision']);
  assert.equal(p.실행들().length, 1);
  쓰기(b);
  assert.equal((await p.돌리기({ 판단, 판단env: {} })).judged, 1);
  assert.equal(p.실행들().length, 2);
  assert.equal(p.상태().judge.history.at(-1).fallback, 'no_provider_configured');
  const id3 = 쓰기(a);
  const 불확실 = async () => ({ ok: true, answers: { c0: { choice: 'filtered', confidence: 0.1 } } });
  assert.equal((await p.돌리기({ 판단: 불확실, 판단env })).judged, 1);
  assert.equal(p.상태().judge.l1Tried, id3);
  assert.equal(p.실행들().length, 3);
  const same = { title: '연속 모집', url: 'https://ex.kr/post/123' };
  const 다른회차 = await 판정.운영선판정({ section: 'contest', cards: [{ ...a, ...same, round: '1' }, { ...b, ...same, round: '2' }] }, { 지금: p.지금(), env: 판단env });
  assert.equal(다른회차.remaining.length, 2);
  const 다른원문 = await 판정.운영선판정({ section: 'info', cards: [{ ...a, ...same }, { ...b, ...same, officialUrl: 'https://ex.kr/application/2' }] }, { 지금: p.지금(), env: 판단env });
  assert.equal(다른원문.remaining.length, 2);
});

test('gpt 판정(5회차 GQ4): 계정을 바꾸다 자정을 넘기면 다음 계정의 요청문에는 그때의 날짜가 들어간다', async (t) => {
  const gpt = await 부르기('lib/부르기gpt.mjs');
  const 판정 = await 부르기('lib/판정.mjs');
  const p = await 판(t, { 설정: { gpt: { accounts: ['bake1', 'bake2'] } } });
  p.계정('bake1'); p.계정('bake2');
  p.도구설정('codex', { exec: { bake1: 'quota' }, quota: { bake1: { weekly: 10 }, bake2: { weekly: 10 } } });
  판정.묶음쓰기(p.뿌리, { section: 'contest', cards: [판정카드('a')], criteria: '조건표', cases: [], live: [], now: p.b.서울에서('2026-12-04', '23:00') });
  p.때('2026-12-04', '23:59');
  const GPT부르기 = async (a) => { const r = await gpt.GPT부르기(a); p.더하기(2 * 60e3); return r; };
  assert.equal((await p.돌리기({ GPT부르기 })).result, 'ok');
  assert.deepEqual(p.실행들().map((x) => [x.계정, /오늘은 (\S+)\(서울\)/.exec(x.프롬프트)[1], /어제\((\S+)\)보다/.exec(x.프롬프트)[1]]),
    [['bake1', '2026-12-04', '2026-12-03'], ['bake2', '2026-12-05', '2026-12-04']]);
});

test('gpt 판정: 답의 id가 모두 묶음 밖이면 판정하지 못한 답(BAD_OUTPUT)으로 적고 그 묶음을 답한 것으로 치지 않아, 30분 뒤 다시 판정한다', async (t) => {
  const 판정 = await 부르기('lib/판정.mjs');
  const p = await 판(t);
  p.계정('bake1');
  p.도구설정('codex', { foreignIds: true, quota: { bake1: { weekly: 10 } } });
  const batchId = 판정.묶음쓰기(p.뿌리, { section: 'contest', cards: [판정카드('a'), 판정카드('b')], criteria: '조건표', cases: [], live: [], now: p.b.서울에서('2026-12-03', '10:00') });
  p.때('2026-12-03', '10:05');
  assert.deepEqual(await p.돌리기(), { 한일: 'judged', batchId, result: 'failed', code: 'BAD_OUTPUT', judged: 0 });
  const 답 = p.편지(p.받은편지().find((n) => n.startsWith(`judge-${batchId}-`)));
  assert.deepEqual([답.status, 답.code, 답.results], ['failed', 'BAD_OUTPUT', []], '선별이 실패한 답으로 받아 카드를 다시 묶게 한다');
  let s = p.상태();
  assert.ok(!s.judge.answered.includes(batchId), '답한 묶음으로 치지 않는다');
  assert.deepEqual([s.judge.history.at(-1).result, s.judge.history.at(-1).code, s.judge.history.at(-1).judged], ['failed', 'BAD_OUTPUT', 0]);
  assert.equal(s.state, 'idle');
  p.때('2026-12-03', '10:20');
  assert.deepEqual(await p.돌리기(), { 한일: 'none' }, '실패 뒤 30분 안에는 다시 부르지 않는다');
  p.도구설정('codex', { quota: { bake1: { weekly: 10 } } });
  p.때('2026-12-03', '10:36');
  const r = await p.돌리기();
  assert.deepEqual([r.한일, r.batchId, r.result, r.judged], ['judged', batchId, 'ok', 2], '묶음이 대기 폴더에 남아 있으면 다시 판정한다');
  s = p.상태();
  assert.ok(s.judge.answered.includes(batchId));
});

test('판정 묶음 차례: 기다리는 묶음은 칸 이름이 아니라 만든 시각 순(오래된 것부터)이고, gpt 줄은 가장 오래된 묶음부터 판정한다', async (t) => {
  const 판정 = await 부르기('lib/판정.mjs');
  const p = await 판(t);
  p.계정('bake1');
  p.도구설정('codex', { quota: { bake1: { weekly: 10 } } });
  const 쓰기 = (칸, n, 날, 때) => 판정.묶음쓰기(p.뿌리, { section: 칸, cards: [판정카드(n, 칸)], criteria: '', cases: [], live: [], now: p.b.서울에서(날, 때) });
  const 오후 = 쓰기('content', 3, '2026-12-03', '15:00');
  const 오전 = 쓰기('info', 2, '2026-12-03', '09:00');
  const 어제 = 쓰기('info', 1, '2026-12-02', '23:59');
  const 벤치 = 쓰기('benchmark', 4, '2026-12-03', '09:00');
  assert.deepEqual(판정.기다리는묶음(p.뿌리), [어제, ...[오전, 벤치].sort(), 오후], '만든 시각이 같으면 이름 차례');
  p.때('2026-12-03', '15:05');
  const r = await p.돌리기();
  assert.deepEqual([r.한일, r.batchId, r.result], ['judged', 어제, 'ok'], '칸 이름이 뒤인 어제 묶음부터 판정한다');
});

test('판정 요청문: 카드 · 조건표 · 사람이 살린 예 · 살아 있는 카드의 글을 그대로 싣는다 — $& · $$ · $` · $\' 같은 치환 글과 {{카드}} 같은 자리 글을 다시 풀지 않는다', async () => {
  const 판정 = await 부르기('lib/판정.mjs');
  const batch = {
    section: 'contest',
    criteria: '조건 $& 표 $$ 끝 {{카드}} {{잘못거른예}}',
    cases: [{ title: "사례 $' 제목", reason: '까닭 $`', status: '써 볼 것', note: '메모 $1 {{살아있는카드}}' }],
    live: [{ id: 'contest:live', title: '살아 있는 $& 카드 {{칸}}', organizer: null, deadline: null }],
    cards: [{ ...판정카드('c'), title: 'JavaScript $& 활용 $$ {{조건표}}' }],
  };
  const 글 = 판정.판정프롬프트(batch);
  assert.match(글, /^# 수집 카드 판정 · contest\n/);
  assert.ok(글.includes(`## 조건표\n\n${batch.criteria}\n`), '조건표를 그대로 싣는다');
  assert.ok(글.includes("- 사례 $' 제목: 걸렀던 까닭 「까닭 $`」 → 사람이 「써 볼 것」로 살림(메모: 메모 $1 {{살아있는카드}})\n"), '사람이 살린 예를 그대로 싣는다');
  assert.ok(글.includes(`\n${JSON.stringify(batch.live)}\n`), '살아 있는 카드를 그대로 싣는다');
  assert.equal(글.split('## 이번 카드').at(-1).trim(), JSON.stringify(batch.cards), '이번 카드 칸에는 카드 JSON만 그대로 있다');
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

test('몫을 못 읽으면 까닭을 상태에 남기고(메일은 가림), 다시 읽히면 지운다', async (t) => {
  const gpt = await 부르기('lib/부르기gpt.mjs');
  const p = await 판(t, { 일들: ['contest-gpt'], 설정: { gpt: { accounts: ['bake2', 'bake3'] } } });
  p.계정('bake2');
  p.계정('bake3');
  p.도구설정('codex', { quota: { bake2: { error: 'refresh token revoked for someone@example.com' }, bake3: { silent: true } } });
  const 까닭들 = [];
  const 읽 = (이름, 더 = {}) => gpt.몫읽기({ bin: path.join(p.도구, 'codex.cjs'), 홈: p.홈, codexHome: gpt.계정자리(p.홈, 이름), 못읽은까닭: (글) => 까닭들.push(글), ...더 });
  assert.equal(await 읽('bake2'), null);
  assert.equal(await 읽('bake3', { 시간ms: 2000 }), null);
  assert.deepEqual(까닭들, ['오류 401 refresh token revoked for someone@example.com', '2초 안에 답이 없음']);

  p.도구설정('codex', { quota: { bake2: { error: 'refresh token revoked for someone@example.com' } } });
  const 앞회차 = (날) => ({ runs: { 'contest-gpt': { lastSlot: new Date(p.b.서울에서(날, '10:30')).toISOString(), result: 'ok', code: null, attempts: 1 } } });
  p.상태쓰기(앞회차('2026-12-02'));
  p.때('2026-12-03', '10:31');
  assert.equal((await p.돌리기()).한일, 'ran');
  const 칸 = p.상태().quota.accounts.bake2;
  assert.match(칸.readFailReason, /^오류 401 refresh token revoked/);
  assert.doesNotMatch(칸.readFailReason, /someone@example\.com/);

  p.도구설정('codex', { quota: {} });
  p.때('2026-12-04', '10:31');
  await p.돌리기();
  assert.deepEqual([p.상태().quota.accounts.bake2.readFails, p.상태().quota.accounts.bake2.readFailReason], [0, null]);
});

/* ── grok 줄 ──────────────────────────────────────────────── */

test('grok 줄: 진행 보고 뒤에 붙은 완전한 최종 답만 살리고 실제 오류, 잘린 답, 중복은 그대로 막는다', async (t) => {
  const 앞 = JSON.stringify({ report: 'checking credits } "limit"', unavailable: [], cards: [] });
  const 항목 = 카드(7, { debate: { motion: null, keyFacts: [], policy: [], sideA: [], sideB: [], fit: null, fitWhy: null }, mediaRefs: [] });
  const 끝 = JSON.stringify({ report: '완료', unavailable: ['닫힌 곳'], cards: [항목] });
  const text = 앞 + '\n\n' + 앞 + 끝;
  const 실행 = async (옵션, 해외 = false) => {
    const p = await 판(t, { 줄: 'grok', 일들: [해외 ? 'pulse-briefs-grok' : 'contest-grok'] });
    p.도구설정('grok', { do: 'schema-error', text, ...옵션 });
    p.때(해외 ? '2026-12-22' : '2026-12-03', 해외 ? '04:30' : '09:00');
    await p.돌리기();
    p.때(해외 ? '2026-12-22' : '2026-12-03', 해외 ? '05:41' : '19:31');
    const r = await p.돌리기();
    return [r.code, p.상태().state, p.편지(p.받은편지()[0]).cards.map((c) => c.title)];
  };
  assert.deepEqual(await 실행({}), [null, 'idle', [항목.title]]);
  const 빈끝 = JSON.stringify({ report: '검색어: video RFP\n확인한 출처: 공공 구매 게시판\n제외 사유: 직원 채용\n공개 의뢰 조사 완료 0건', unavailable: ['접근 제한'], cards: [] });
  assert.deepEqual(await 실행({ text: 앞 + 앞 + 빈끝 }), ['BAD_OUTPUT', 'idle', []]);
  assert.deepEqual(await 실행({ text: 앞 + 앞 + 빈끝 }, true), [null, 'idle', []]);
  for (const 옵션 of [{ text: 앞 + 빈끝 + 빈끝 }, { text: 앞 + 빈끝 + 끝 }, { text: 앞 + 빈끝 + '{' },
    { text: 앞 + 빈끝.replace('직원 채용', ' ') }, { text: 앞 + 빈끝.replace('공개 의뢰 조사 완료 0건','확인 중') },
    { text: 앞 + 빈끝, stop: 'max_turns' }, { text: 앞 + 빈끝, exit: 1 },
    { text: 끝 + 끝 }, { text: 앞 + 앞 }, { text: text + '{' }, { text: '안내' + text },
    { text: JSON.stringify({ report: '일부', unavailable: ['빠진 출처'], cards: [] }) + 끝 },
    { text: text.replace('"quote":', '"extra":') }, { text: text.replace('"contest"', '"other"') },
    { text: text.replace('"mediaRefs":[]', '"mediaRefs":{}') }, { stop: 'max_turns' }, { exit: 1 }]) {
    assert.deepEqual(await 실행(옵션, 옵션.text?.includes('검색어:')), ['BAD_OUTPUT', 'idle', []]);
  }
  assert.deepEqual(await 실행({ err: 'Error: insufficient credits' }), ['BILLING', 'stopped', []]);
  assert.deepEqual(await 실행({ err: 'Error: rate limit exceeded (429)' }), ['QUOTA', 'stopped', []]);
  assert.deepEqual(await 실행({ err: 'Error: not logged in' }), ['LOGIN_EXPIRED', 'stopped', []]);
});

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

  // balance는 주간 사용량을 다 썼을 때 그록이 실제로 낸 402 글이다(12-24). 결제 낱말이 들었어도 한도로 본다.
  for (const 할일 of ['quota', 'balance']) {
    const q = await 판(t, { 줄: 'grok', 일들: ['contest-grok'] });
    q.도구설정('grok', { do: 할일 });
    q.때('2026-12-03', '09:00');
    await q.돌리기();
    q.때('2026-12-03', '19:31');
    assert.equal((await q.돌리기()).code, 'QUOTA', 할일);
    s = q.상태();
    assert.deepEqual([s.state, s.stopReason, s.resumeAt], ['stopped', 'QUOTA', new Date(q.지금() + 6 * 3600e3).toISOString()]);
    q.도구설정('grok', { answer: { report: 'r', unavailable: [], cards: [] } });
    q.더하기(5 * 3600e3);
    assert.deepEqual(await q.돌리기(), { 한일: 'stopped', code: 'QUOTA' });
    q.더하기(3600e3 + 60e3);
    assert.equal((await q.돌리기()).result, 'empty', '6시간이 지나면 저절로 다시 돈다');
    assert.equal(q.상태().state, 'idle');
  }
});

test('grok 줄: 모델이 쓴 답 글의 「크레딧」 · 「limit」 낱말로는 멈추지 않는다(CLI 오류 글만 가른다)', async (t) => {
  const grok = await 부르기('lib/부르기grok.mjs');
  assert.equal(grok.오류가르기('Error: insufficient credits'), 'BILLING');
  assert.equal(grok.오류가르기('API error (status 402 Payment Required): Grok Build usage balance exhausted'), 'QUOTA', '주간 사용량 소진은 저절로 풀린다');
  assert.equal(grok.오류가르기('API error (status 402 Payment Required): personal-team-blocked:spending-limit: You have run out of credits or need a Grok subscription.'), 'BILLING', '요금제가 끝난 것은 사람이 본다');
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

test('docs 줄 회차: 블록에 적힌 날짜 · 시각에서 가장 가까운 그 일의 회차를 고른다(서버가 읽은 때가 아님) — 정시에서 몇 분 어긋난 블록을 다음 날 읽어도 블록 날의 회차이고, 아직 오지 않은 회차를 적은 블록만 지금 앞의 회차로 친다', async (t) => {
  const p = await 판(t, { 줄: 'docs', 일들: ['contest-gemini', 'info-gemini-univ'], 설정: { docs: { 'contest-gemini': 문서id, 'info-gemini-univ': 문서id } } });
  const 답 = { report: 'Gemini 조사', unavailable: [], cards: [] };
  p.도구설정('gws', { docs: { [문서id]: [
    블록('contest-gemini@2026-12-04T09:02', 답), // 금요일 09시 태스크가 실제 시각을 적었다
    블록('info-gemini-univ@2026-12-04T12:58', 답), // 13시 태스크가 조금 일찍 돌았다(01시보다 13시에 가깝다)
    블록('contest-gemini@2026-12-09T09:00', 답), // 날짜가 틀린 블록(아직 오지 않은 회차)
  ].join('\n') } });
  p.때('2026-12-05', '09:10'); // 토요일에 처음 읽는다
  assert.deepEqual(await p.돌리기(), { 한일: 'read', 받음: 3 });
  const 회차 = (날, 때) => new Date(p.b.서울에서(날, 때)).toISOString();
  const 편지들 = p.받은편지('docs').map((n) => [n.replace(/-[0-9a-f]{8}\.json$/, ''), p.편지(n, 'docs').slot]);
  assert.deepEqual(편지들, [
    ['contest-gemini-20261204T0900', 회차('2026-12-04', '09:00')],
    ['contest-gemini-20261205T0900', 회차('2026-12-05', '09:00')],
    ['info-gemini-univ-20261204T1300', 회차('2026-12-04', '13:00')],
  ]);
  const 기록 = p.상태().history.map((h) => [h.job, h.slot]);
  assert.deepEqual(기록, [['contest-gemini', 회차('2026-12-04', '09:00')], ['info-gemini-univ', 회차('2026-12-04', '13:00')], ['contest-gemini', 회차('2026-12-05', '09:00')]], '실행 기록도 블록 날의 회차로 남긴다');
});

test('docs 줄: 쉬는 회차에 쓴 블록은 받지 않고, 쉬기 전 회차의 답은 늦게 읽어도 제 회차로 받는다', async (t) => {
  const p = await 판(t, { 줄: 'docs', 일들: ['info-gemini-univ'], 설정: { docs: { 'info-gemini-univ': 문서id } } });
  const 답 = { report: 'Gemini 조사', unavailable: [], cards: [] };
  p.도구설정('gws', { docs: { [문서id]: ['2026-12-04T13:00', '2026-12-05T01:00', '2026-12-05T13:02'].map((때) => 블록(`info-gemini-univ@${때}`, 답)).join('\n') } });
  p.때('2026-12-05', '14:20');
  const 목록 = p.목록.map((j) => ({ ...j, pausedFrom: '2026-12-04T22:00:00+09:00', pauseReason: '시험' }));
  assert.deepEqual(await p.돌리기({ 목록 }), { 한일: 'read', 받음: 1 });
  assert.deepEqual(p.상태().history.map((h) => h.slot), [new Date(p.b.서울에서('2026-12-04', '13:00')).toISOString()]);
});

test('블록 줄: 글을 앞에서부터 끝난 블록 · 덜 쓴 블록 · 블록 밖 글로 펴고, 블록 사이 빈 줄과 문서가 붙이는 보이지 않는 글자는 건너뛴다', async () => {
  const 문서 = await 부르기('lib/문서읽기.mjs');
  const 답 = { report: 'r', unavailable: [], cards: [] };
  const 가 = 블록('contest-gemini@2026-12-03T09:00', 답), 나 = 블록('contest-gemini@2026-12-04T09:00', 답, { 끝: false }), 다 = 블록('contest-gemini@2026-12-05T09:00', 답);
  const 글 = ['', '​', 가, '', 나, 다, ' 뒤 메모', ''].join('\n');
  const 줄 = 문서.블록줄(글);
  assert.deepEqual(줄.map((x) => [x.꼴, x.회차id ?? null]), [['블록', 'contest-gemini@2026-12-03T09:00'], ['덜씀', 'contest-gemini@2026-12-04T09:00'], ['블록', 'contest-gemini@2026-12-05T09:00'], ['글', null]]);
  assert.equal(글.slice(줄[0].시작자리, 줄[0].끝자리), 가 + '\n', '끝난 블록은 BEGIN부터 END 줄 끝까지다');
  assert.equal(글.slice(줄[1].시작자리, 줄[1].끝자리), 나 + '\n', '덜 쓴 블록은 다음 BEGIN 앞까지다');
  assert.equal(글.slice(줄[3].시작자리, 줄[3].끝자리), ' 뒤 메모\n', '마지막 블록 뒤의 글');
  assert.deepEqual(문서.블록찾기(글).map((x) => x.회차id), ['contest-gemini@2026-12-03T09:00', 'contest-gemini@2026-12-05T09:00'], '블록 찾기는 끝난 블록만 낸다');
  assert.deepEqual(문서.블록줄(['제목', 가].join('\n')).map((x) => x.꼴), ['글', '블록'], '맨 앞의 글도 블록 밖 글이다');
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

// 문서를 25만 자 넘게 만드는 큰 블록의 답(보고 글이 길다)
const 큰답 = { report: '가'.repeat(250_001), unavailable: [], cards: [] };

test('docs 줄 문서 크기 정리: 글이 25만 자를 넘으면 문서 맨 앞부터 이어진 안전한 블록(받아 쓸 수 있게 보관한 지 2시간 넘음 · 사흘 넘음)의 마지막 END 줄 끝까지를 한 번에 지우고(읽은 판에만), 방금 받은 블록과 쓰는 중인 블록은 남기며, 실패하면 알림만 남기고 다음 바퀴에 다시 한다', async (t) => {
  const { 상태문서 } = await 부르기('lib/상태.mjs');
  const p = await 판(t, { 줄: 'docs', 일들: ['contest-gemini'], 설정: { docs: { 'contest-gemini': 문서id } } });
  const 답 = { report: 'Gemini 조사', unavailable: [], cards: [] };
  const 옛 = 블록('contest-gemini@2026-12-02T09:00', 큰답), 새 = 블록('contest-gemini@2026-12-03T09:00', 답), 쓰는중 = 블록('contest-gemini@2026-12-03T12:00', 답, { 끝: false });
  const 지우기들 = (q = p) => q.기록('gws').filter((x) => x.argv[2] === 'batchUpdate');
  const 문서글 = (q = p) => JSON.parse(fs.readFileSync(path.join(q.도구, 'gws.json'), 'utf8')).docs[문서id];
  p.도구설정('gws', { docs: { [문서id]: 옛 } });
  p.때('2026-12-03', '09:40');
  assert.deepEqual(await p.돌리기(), { 한일: 'read', 받음: 1 });
  assert.equal(지우기들().length, 0, '받은 지 2시간이 안 된 블록은 지우지 않는다');
  // 그사이 Gemini가 문서를 고쳐 읽은 판이 아니면 지우기가 거절된다 → 알림 코드만 남기고 줄은 멈추지 않는다
  const 온글 = [옛, 새, 쓰는중].join('\n');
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
    requests: [{ deleteContentRange: { range: { startIndex: 1, endIndex: 1 + 옛.length + 1, tabId: 't.0' } } }],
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
  const 묵은 = 블록('contest-gemini@2026-11-28T09:00', 큰답);
  q.도구설정('gws', { docs: { [문서id]: [묵은, 새].join('\n') } });
  q.때('2026-12-03', '12:00');
  assert.deepEqual(await q.돌리기(), { 한일: 'read', 받음: 1 });
  assert.equal(JSON.parse(지우기들(q)[0].argv.at(-1)).requests[0].deleteContentRange.range.endIndex, 1 + 묵은.length + 1);
  assert.equal(문서글(q), 새);
});

test('docs 줄: 설정 gws.configDir를 주면 읽기(documents.get)와 정리(batchUpdate) 모두 그 자격 폴더로 gws를 부르고, 없으면 기본 gws-docs를 쓴다', async (t) => {
  const 묵은 = 블록('contest-gemini@2026-11-28T09:00', 큰답);
  const 새 = 블록('contest-gemini@2026-12-03T09:00', { report: 'Gemini 조사', unavailable: [], cards: [] });
  const 돌려봄 = async (gws) => {
    const 설정 = { docs: { 'contest-gemini': 문서id } };
    if (gws) 설정.gws = gws;
    const q = await 판(t, { 줄: 'docs', 일들: ['contest-gemini'], 설정 });
    q.도구설정('gws', { docs: { [문서id]: [묵은, 새].join('\n') } });
    q.때('2026-12-03', '12:00');
    assert.deepEqual(await q.돌리기(), { 한일: 'read', 받음: 1 });
    const 기록 = q.기록('gws');
    const 읽기 = 기록.filter((x) => x.argv[2] === 'get'), 지우기 = 기록.filter((x) => x.argv[2] === 'batchUpdate');
    assert.equal(읽기.length, 1);
    assert.equal(지우기.length, 1, '사흘 넘은 큰 블록을 지운다');
    return { q, 읽기: 읽기[0], 지우기: 지우기[0] };
  };
  const 따로폴더 = path.join(os.tmpdir(), 'synk-gws-docs-unmet25');
  const 따로 = await 돌려봄({ configDir: 따로폴더 });
  assert.equal(따로.읽기.configDir, 따로폴더, '읽기는 설정한 자격 폴더로');
  assert.equal(따로.지우기.configDir, 따로폴더, '정리도 설정한 자격 폴더로');
  assert.deepEqual([따로.읽기.home, 따로.읽기.keyring], [따로.q.홈, 'file']);
  const 기본 = await 돌려봄(null);
  assert.equal(기본.읽기.configDir, path.join(기본.q.홈, '.config', 'gws-docs'), '설정이 없으면 기본 자격 폴더');
  assert.equal(기본.지우기.configDir, path.join(기본.q.홈, '.config', 'gws-docs'));
});

/** 문서 정리 판: 09:40에 먼저 읽어 받을 것을 받고, 12:00(2시간 20분 뒤)에 다시 읽어 정리한다. */
async function 정리판(t, 먼저, 나중 = 먼저) {
  const p = await 판(t, { 줄: 'docs', 일들: ['contest-gemini'], 설정: { docs: { 'contest-gemini': 문서id } } });
  p.도구설정('gws', { docs: { [문서id]: 먼저.join('\n') } });
  p.때('2026-12-03', '09:40');
  await p.돌리기();
  p.도구설정('gws', { docs: { [문서id]: 나중.join('\n') } });
  p.때('2026-12-03', '12:00');
  await p.돌리기();
  return {
    p,
    지움: () => p.기록('gws').filter((x) => x.argv[2] === 'batchUpdate').map((x) => JSON.parse(x.argv.at(-1)).requests[0].deleteContentRange.range.endIndex),
    글: () => JSON.parse(fs.readFileSync(path.join(p.도구, 'gws.json'), 'utf8')).docs[문서id],
    막힘: () => p.상태().alerts.filter((a) => a.code === 'DOC_TRIM_BLOCKED').length,
  };
}
const 작은답 = { report: 'Gemini 조사', unavailable: [], cards: [] };
const 받은큰 = 블록('contest-gemini@2026-12-03T09:00', 큰답); // 09:40에 받아 12:00에는 받은 지 2시간이 넘는다

test('docs 줄 문서 크기 정리(GD4): 방금 받은 블록 뒤에 사흘 넘은 블록이 붙어도 방금 받은 블록 앞에서 멈추고, 블록 사이 빈 줄 · 보이지 않는 글자는 이어짐을 끊지 않는다', async (t) => {
  const 옛 = 블록('contest-gemini@2026-12-02T09:00', 큰답), 묵은 = 블록('contest-gemini@2026-11-28T09:00', 작은답);
  const 새 = 블록('contest-gemini@2026-12-03T09:00', 작은답), 묵은2 = 블록('contest-gemini@2026-11-27T09:00', 작은답);
  const x = await 정리판(t, [옛], [옛, '', '​', 묵은, 새, 묵은2]);
  assert.deepEqual(x.지움(), [1 + [옛, '', '​', 묵은].join('\n').length + 1], '옛 · 묵은 블록의 END 줄 끝까지만 지운다');
  assert.equal(x.글(), [새, 묵은2].join('\n'), '방금 받은 새 블록과 그 뒤는 남는다');
  assert.equal(x.막힘(), 0, '2시간 지나면 풀리는 것은 알리지 않는다');
});

test('docs 줄 문서 크기 정리(GF1): END 없는 앞 회차 뒤에 받은 지 2시간 넘은 회차가 있어도 지우지 않고, 덜 쓴 채 멈춘 블록 때문에 줄이지 못했다고 알린다', async (t) => {
  const 덜씀 = 블록('contest-gemini@2026-12-02T09:00', 작은답, { 끝: false });
  const x = await 정리판(t, [덜씀, 받은큰]);
  assert.deepEqual([x.지움(), x.글()], [[], [덜씀, 받은큰].join('\n')]);
  assert.equal(x.막힘(), 1);
});

test('docs 줄 문서 크기 정리(GG1): 이 문서에 연결되지 않은 일의 블록(받지 않음) 뒤에 받은 블록이 있어도 지우지 않는다', async (t) => {
  const 남의 = 블록('content-gemini-1200@2026-12-02T12:00', 작은답);
  const x = await 정리판(t, [남의, 받은큰]);
  assert.deepEqual([x.지움(), x.글()], [[], [남의, 받은큰].join('\n')]);
  assert.equal(x.막힘(), 0, '사흘이 지나면 풀리니 알리지 않는다');
});

test('docs 줄 문서 크기 정리(GG2): 꼴이 틀려 BAD_OUTPUT으로 받은 블록은 받은 지 2시간이 지나도 사흘 동안 문서에 남기고(고쳐 다시 받을 수 있는 유일한 원문), 사흘이 지나면 그 뒤 블록까지 지운다', async (t) => {
  const 깨진 = ['SYNK-COLLECT-BEGIN contest-gemini@2026-12-02T09:00', '깨진 글', 'SYNK-COLLECT-END contest-gemini@2026-12-02T09:00'].join('\n');
  const x = await 정리판(t, [깨진, 받은큰]);
  const 깨진편지 = x.p.받은편지('docs').map((n) => x.p.편지(n, 'docs')).find((b) => b.usage.block === 'contest-gemini@2026-12-02T09:00');
  assert.deepEqual([깨진편지.status, 깨진편지.code, 깨진편지.text], ['failed', 'BAD_OUTPUT', null]);
  assert.deepEqual([x.지움(), x.글()], [[], [깨진, 받은큰].join('\n')]);
  assert.equal(x.막힘(), 0);
  x.p.때('2026-12-06', '09:00');
  await x.p.돌리기();
  assert.deepEqual(x.지움(), [1 + [깨진, 받은큰].join('\n').length], '사흘 지난 깨진 블록과 그 뒤 받은 블록을 지운다(본문 마지막 줄바꿈은 남긴다)');
});

test('docs 줄(GB7): 꼴이 틀려 BAD_OUTPUT으로 받은 블록을 사흘 안에 문서에서 고치면 같은 회차로 다시 받는다(받은 표의 열쇠는 회차 id와 본문이다) — 고친 블록도 한 번만 받는다', async (t) => {
  const p = await 판(t, { 줄: 'docs', 일들: ['contest-gemini'], 설정: { docs: { 'contest-gemini': 문서id } } });
  const 표 = 'contest-gemini@2026-12-02T09:00';
  p.도구설정('gws', { docs: { [문서id]: [`SYNK-COLLECT-BEGIN ${표}`, '깨진 글', `SYNK-COLLECT-END ${표}`].join('\n') } });
  p.때('2026-12-03', '09:40');
  assert.deepEqual(await p.돌리기(), { 한일: 'read', 받음: 1 });
  p.도구설정('gws', { docs: { [문서id]: 블록(표, { report: '고친 조사', unavailable: [], cards: [카드(3)] }) } });
  p.때('2026-12-03', '09:51');
  assert.deepEqual(await p.돌리기(), { 한일: 'read', 받음: 1 }, '고친 블록을 받는다');
  const 편지들 = p.받은편지('docs').map((n) => p.편지(n, 'docs')).filter((b) => b.usage.block === 표).sort((a, b) => a.finishedAt.localeCompare(b.finishedAt));
  assert.deepEqual(편지들.map((b) => [b.status, b.code, b.cards.length]), [['failed', 'BAD_OUTPUT', 0], ['ok', null, 1]]);
  assert.equal(편지들[0].slot, 편지들[1].slot, '같은 회차로 받는다');
  p.때('2026-12-03', '10:02');
  assert.deepEqual(await p.돌리기(), { 한일: 'read', 받음: 0 }, '고친 블록도 한 번만 받는다');
});

test('블록 줄 END 줄(3회차 GD4, 4회차 GG1): END 줄은 표식과 회차 id만 있는 줄일 때만 끝이다 — 뒤에 글이 붙은 줄은 끝이 아니라 그 블록은 덜씀이고(뒤에 제대로 된 END 줄이 와도), 뒤의 빈칸 · CR · 문서가 붙이는 보이지 않는 글자 · 글 끝은 끝으로 읽는다', async () => {
  const 문서 = await 부르기('lib/문서읽기.mjs');
  const 표 = 'contest-gemini@2026-12-03T09:00';
  const 앞 = [`SYNK-COLLECT-BEGIN ${표}`, JSON.stringify(작은답)];
  const 펴기 = (...뒤) => 문서.블록줄([...앞, ...뒤].join('\n')).map((x) => x.꼴);
  assert.deepEqual(펴기(`SYNK-COLLECT-END ${표} 운영 메모`, '다음 글'), ['덜씀'], '메모가 붙은 END 줄은 끝이 아니다');
  assert.deepEqual(펴기(`SYNK-COLLECT-END ${표}메모`), ['덜씀'], '회차 id 뒤에 바로 붙은 글도 끝이 아니다');
  assert.deepEqual(펴기(`SYNK-COLLECT-END ${표} \t\r`, '다음 글'), ['블록', '글'], '뒤의 빈칸 · CR은 끝으로 읽는다');
  assert.deepEqual(펴기(`SYNK-COLLECT-END ${표}`, '다음 글'), ['블록', '글'], '문서가 붙이는 보이지 않는 글자도');
  assert.deepEqual(펴기(`SYNK-COLLECT-END  ${표}`), ['블록'], '표식과 id 사이 빈칸이 여럿이어도 · 글 끝에 있어도');
  // 메모가 붙은 END 줄 뒤에 제대로 된 END 줄이 와도 그 블록은 덜씀이다 — 제대로 된 줄까지를 블록으로 읽으면 메모 줄이 문서 정리가 지우는
  // 범위(끝자리 앞)에 든다(4회차 GG1). 다음 블록이 오면 덜씀의 끝자리는 그 BEGIN 줄 머리이고, 다음 블록은 따로 끝난 블록으로 읽는다
  for (const 메모 of [`SYNK-COLLECT-END ${표} 운영 메모`, `SYNK-COLLECT-END ${표}메모`]) {
    assert.deepEqual(펴기(메모, `SYNK-COLLECT-END ${표}`, '남길 글'), ['덜씀'], 메모);
    const 다음 = 'contest-gemini@2026-12-03T10:00';
    const 글 = [...앞, 메모, `SYNK-COLLECT-END ${표}`, '남길 글', `SYNK-COLLECT-BEGIN ${다음}`, JSON.stringify(작은답), `SYNK-COLLECT-END ${다음}`].join('\n');
    const 줄 = 문서.블록줄(글);
    assert.deepEqual(줄.map((x) => [x.꼴, x.회차id]), [['덜씀', 표], ['블록', 다음]]);
    assert.equal(글.slice(줄[0].끝자리), `SYNK-COLLECT-BEGIN ${다음}\n${JSON.stringify(작은답)}\nSYNK-COLLECT-END ${다음}`, '덜씀은 다음 BEGIN 줄 머리까지다');
    assert.deepEqual(문서.블록찾기(글).map((x) => x.회차id), [다음], '메모가 붙은 블록은 받을 블록에 들지 않는다');
  }
  // 다른 회차의 END 줄은 이 블록의 끝을 정하지 않는다
  assert.deepEqual(펴기('SYNK-COLLECT-END contest-gemini@2026-12-02T09:00', `SYNK-COLLECT-END ${표}`), ['블록']);
});

test('docs 줄 END 줄(3회차 GD4, 4회차 GG1): END 줄 뒤에 운영 메모가 붙은 블록은 그 뒤에 제대로 된 END 줄이 와도 받지 않고, 문서 정리도 그 줄째 지우지 않으며 맨 앞이면 줄이지 못했다고 알린다', async (t) => {
  const 표 = 'contest-gemini@2026-12-02T09:00';
  const 메모줄 = `SYNK-COLLECT-END ${표} 운영 메모: 지우지 마세요`;
  for (const 메모블록 of [[블록(표, 큰답, { 끝: false }), 메모줄].join('\n'), [블록(표, 큰답, { 끝: false }), 메모줄, `SYNK-COLLECT-END ${표}`].join('\n')]) {
    const x = await 정리판(t, [메모블록, 받은큰]);
    assert.ok(!x.p.받은편지('docs').some((n) => x.p.편지(n, 'docs').usage.block === 표), '메모가 붙은 블록은 받지 않는다');
    assert.deepEqual([x.지움(), x.글()], [[], [메모블록, 받은큰].join('\n')], '메모 줄째 지우지 않는다');
    assert.equal(x.막힘(), 1, '사람이 문서를 봐야 한다');
  }
});

test('docs 줄 문서 크기 정리: 블록 밖 글(제목 · 메모)은 그 자리에서 이어짐을 끊어 그 뒤 블록을 지우지 않고, 맨 앞의 블록 밖 글 때문에 줄이지 못했다고 알린다', async (t) => {
  const x = await 정리판(t, ['메모: 수집 결과 문서', 받은큰]);
  assert.deepEqual([x.지움(), x.글()], [[], ['메모: 수집 결과 문서', 받은큰].join('\n')]);
  assert.equal(x.막힘(), 1);
  const { 상태문서 } = await 부르기('lib/상태.mjs');
  const doc = 상태문서(x.p.뿌리, { 목록: x.p.목록, now: x.p.지금() });
  assert.ok(doc.alerts.some((a) => a.code === 'doc-trim-blocked'), '상태 문서에는 doc-trim-blocked로 나간다');
  collectedStatusDoc(doc);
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

test('입구 bin/줄.mjs: 할 일 없음 · 다시 켜기 · 멈춤(muse 설정 꼴 틀림)은 0, 쓰는 법이 틀리면 2, 설정이 깨졌으면 3으로 끝난다', async (t) => {
  const 바닥 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-lanebin-'));
  t.after(() => fs.rmSync(바닥, { recursive: true, force: true }));
  const 뿌리 = path.join(바닥, 'root'), 홈 = path.join(바닥, 'home');
  fs.mkdirSync(path.join(뿌리, 'state'), { recursive: true });
  fs.mkdirSync(홈);
  const 설정 = path.join(바닥, 'config.json');
  fs.writeFileSync(설정, '{}');
  const 입구 = path.join(코드, 'bin', '줄.mjs');
  // 실제 실행 날짜와 관계없이 구독 전환 경계 양쪽에서 같은 입구를 실행한다.
  const 전환 = (await 부르기('lib/목록.mjs')).뮤즈만료;
  const 돌림 = (args, 덧 = {}, 시각 = 전환 - 1000) => spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent('Date.now = () => ' + 시각), 입구, ...args], { encoding: 'utf8', env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: 홈, USERPROFILE: 홈, SYNK_COLLECT_ROOT: 뿌리, SYNK_COLLECT_CONFIG: 설정, ...덧 } });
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
  r = 돌림(['muse']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { 줄: 'muse', 한일: 'none' });
  fs.writeFileSync(설정, JSON.stringify({ muse: { model: 'Bad Model' } }));
  r = 돌림(['muse']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { 줄: 'muse', 한일: 'stopped', code: 'CONFIG_INVALID' });
  r = 돌림(['muse'], {}, 전환);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { 줄: 'muse', 한일: 'none' });
  assert.equal(JSON.parse(fs.readFileSync(path.join(뿌리, 'state', 'lane-muse.json'), 'utf8')).state, 'idle');
  fs.writeFileSync(설정, '{ 깨진');
  r = 돌림(['gpt']);
  assert.equal(r.status, 3);
  assert.match(r.stderr, /설정 파일을 읽지 못했다/);
});

/* ── 이미 수집한 공고(state/known-contest.json) ─────────────────── */

test('요청문: 공모전 일은 뿌리의 state/known-contest.json 제목(문자열만 · 최대 120개)을 「이미 수집한 공고」로 끝에 붙이고, 공모전이 아닌 일 · 제미나이 · 파일 없음 · 2-인자 호출은 그대로다', async (t) => {
  const { 요청문만들기 } = await 부르기('lib/줄.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const { 서울에서 } = await 부르기('lib/바탕.mjs');
  const 일들 = new Map(목록읽기().map((j) => [j.id, j]));
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-known-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const slot = 서울에서('2026-12-07', '10:30');
  // 제미나이 문서 태스크(runner 없음)에는 붙이지 않고, docs 줄이 agy로 직접 부르는 일(runner: agy, 12-11 contest-gemini)에는 붙인다
  const agy일 = [...일들.values()].find((j) => j.section === 'contest' && j.who === 'gemini' && j.runner === 'agy');
  const 공모 = 일들.get('contest-gpt'), 정보 = 일들.get('info-gpt'), 제미나이 = agy일 && { ...agy일, runner: undefined, prompt: '요청문/gemini-contest-gemini.md' };
  assert.ok(공모 && 정보 && 제미나이 && agy일);
  const 그냥 = 요청문만들기(공모, slot);

  // 파일이 없으면 2-인자 호출과 같다
  assert.equal(요청문만들기(공모, slot, { 뿌리 }), 그냥);
  assert.ok(!그냥.includes('## 이미 수집한 공고'));

  const 제목들 = Array.from({ length: 130 }, (_, i) => `공모 ${i + 1}`);
  fs.mkdirSync(path.join(뿌리, 'state'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'state', 'known-contest.json'), JSON.stringify({ version: 1, updatedAt: '2026-12-07T00:00:00.000Z', titles: ['2026 AI 영상 공모전', 7, null, ...제목들] }));
  const 글 = 요청문만들기(공모, slot, { 뿌리 });
  assert.ok(글.startsWith(그냥.trimEnd()), '앞부분은 그대로');
  const 꼬리 = 글.slice(글.indexOf('## 이미 수집한 공고 (중복 제외 · 정정 공지는 예외)'));
  assert.match(꼬리, /^## 이미 수집한 공고 \(중복 제외 · 정정 공지는 예외\)\n\n[^\n]+\n\n- 2026 AI 영상 공모전\n- 공모 1\n/, 꼬리.slice(0, 120));
  const 줄들 = 꼬리.split('\n').filter((l) => l.startsWith('- '));
  assert.equal(줄들.length, 120, '최대 120개');
  assert.equal(줄들.at(-1), '- 공모 119');
  assert.ok(!꼬리.includes('- 7') && !꼬리.includes('- null'), '문자열만');
  assert.match(요청문만들기(agy일, slot, { 뿌리 }), /## 이미 수집한 공고 \(중복 제외 · 정정 공지는 예외\)\n\n[^\n]+\n\n- 2026 AI 영상 공모전/, 'agy 직접 수집에도 붙인다');
  assert.ok(요청문만들기(agy일, slot).includes('## 답 꼴'), 'agy 직접 수집에는 카드 규칙도 붙는다');
  for (const id of ['contest-grok', 'contest-muse']) if (일들.has(id)) assert.match(요청문만들기(일들.get(id), slot, { 뿌리 }), /## 이미 수집한 공고 \(중복 제외 · 정정 공지는 예외\)\n\n[^\n]+\n\n- 2026 AI 영상 공모전/, id);

  // 공모전이 아닌 일 · 제미나이 · 2-인자 호출은 붙이지 않는다
  assert.equal(요청문만들기(정보, slot, { 뿌리 }), 요청문만들기(정보, slot));
  assert.equal(요청문만들기(제미나이, slot, { 뿌리 }), 요청문만들기(제미나이, slot));
  assert.equal(요청문만들기(공모, slot), 그냥);

  // 깨진 파일 · 빈 목록도 그대로
  fs.writeFileSync(path.join(뿌리, 'state', 'known-contest.json'), '{ 깨진');
  assert.equal(요청문만들기(공모, slot, { 뿌리 }), 그냥);
  fs.writeFileSync(path.join(뿌리, 'state', 'known-contest.json'), JSON.stringify({ version: 1, titles: [] }));
  assert.equal(요청문만들기(공모, slot, { 뿌리 }), 그냥);
});

test('요청문: 새 판(items)은 주최 · 마감 · 공식 주소를 함께 싣고 정정 공지 예외를 안내하며, 옛 판(titles)도 읽는다(12-08 GA3 · GA4)', async (t) => {
  const { 요청문만들기, 이미수집줄들 } = await 부르기('lib/줄.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const { 서울에서 } = await 부르기('lib/바탕.mjs');
  const 일들 = new Map(목록읽기().map((j) => [j.id, j]));
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-known2-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  fs.mkdirSync(path.join(뿌리, 'state'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'state', 'known-contest.json'), JSON.stringify({ version: 2, items: [
    { title: '지역 문화 영상 공모', org: '동부문화재단', url: 'https://east.example/1', deadline: '2026-12-20' },
    { title: '지역 문화 영상 공모', org: '서부문화재단', url: 'https://west.example/1', deadline: '' },
    { title: '메타 없는 공모', org: '', url: '', deadline: '' },
    null, { org: '제목 없음' },
  ] }));
  const 글 = 요청문만들기(일들.get('contest-gpt'), 서울에서('2026-12-07', '10:30'), { 뿌리 });
  assert.ok(글.includes('## 이미 수집한 공고 (중복 제외 · 정정 공지는 예외)\n\n제목 · 주최 · 회차 · 공고번호 · 공식 주소가 모두 같은 공고는 중복해서 넣지 말고 새 공고만 찾는다. 제목이 같더라도 주최 · 회차 · 공고번호 · 부문 · 공식 주소 가운데 하나라도 다른 별개 · 다음 회차 공고이거나, '));
  assert.ok(글.includes('마감 연장 · 상금 변경 · 접수 재개 · 취소 같은 정정 공지가 새로 확인된 경우에는 카드로 포함해 바뀐 내용을 적는다.'));
  assert.ok(글.includes('- 지역 문화 영상 공모 (주최: 동부문화재단 · 마감: 2026-12-20 · https://east.example/1)\n'
    + '- 지역 문화 영상 공모 (주최: 서부문화재단 · https://west.example/1)\n- 메타 없는 공모\n'), 글.slice(-600));
  assert.ok(!글.includes('제목 없음'));
  assert.deepEqual(이미수집줄들({ version: 1, titles: ['  옛  공모 ', 3] }), ['- 옛 공모'], '옛 판 titles도 읽는다');
  for (const id of ['contest-gpt', 'contest-grok', 'contest-muse']) {
    const 원 = fs.readFileSync(path.join(코드, '요청문', `${id}.md`), 'utf8');
    assert.match(원, /제목 · 주최 · 회차 · 공고번호 · 공식 주소가 모두 같은 공고는 다시 넣지 않고 새 공고만 찾는다\. 단, 주최 · 회차 · 공고번호 · 부문 · 공식 주소 가운데 하나라도 다른 별개 · 다음 회차 공고이거나 공식 게시판(?: · X)?에서 마감 연장 · 상금 변경 · 선착순 조기 마감 · 접수 재개 · 취소 같은 정정 공지가 새로 확인된 경우에는 (?:예외로 )?카드로 포함(?:해|하고) `바뀐 점` 사실에 (?:변경 사실|변경 내용\(예: `선착순 조기 마감`\))(?:을|를) 적는다\./, id);
  }
});

test('요청문: 160자 넘는 공식 주소는 자르지 않고, 회차 · 공고번호가 다른 같은 제목 공고는 회차 · 공고번호와 함께 따로 싣는다(12-08 GA1 · GA5)', async (t) => {
  const { 요청문만들기, 이미수집줄들 } = await 부르기('lib/줄.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const { 서울에서 } = await 부르기('lib/바탕.mjs');
  const 일들 = new Map(목록읽기().map((j) => [j.id, j]));
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-known3-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  fs.mkdirSync(path.join(뿌리, 'state'), { recursive: true });
  const 긴주소 = `https://board.example/notice/view?${'category=culture&'.repeat(12)}noticeNo=2026-99999`;
  assert.ok(긴주소.length > 160);
  const 상시 = 'https://always.example/apply';
  fs.writeFileSync(path.join(뿌리, 'state', 'known-contest.json'), JSON.stringify({ version: 2, items: [
    { title: '긴 주소 공모', org: '게시판재단', round: '', notice: '', url: 긴주소, deadline: '2026-12-20' },
    { title: '상시 영상 공모', org: '상시재단', round: '1차', notice: '', url: 상시, deadline: '2026-12-20' },
    { title: '상시 영상 공모', org: '상시재단', round: '2차', notice: '', url: 상시, deadline: '2026-12-27' },
    { title: '상시 지원사업', org: '상시재단', round: '2026', notice: '공고 제2026-1호', url: 상시, deadline: '' },
    { title: '상시 지원사업', org: '상시재단', round: '2026', notice: '공고 제2026-2호', url: 상시, deadline: '' },
  ] }));
  const 줄들 = [
    `- 긴 주소 공모 (주최: 게시판재단 · 마감: 2026-12-20 · ${긴주소})`,
    `- 상시 영상 공모 (주최: 상시재단 · 회차: 1차 · 마감: 2026-12-20 · ${상시})`,
    `- 상시 영상 공모 (주최: 상시재단 · 회차: 2차 · 마감: 2026-12-27 · ${상시})`,
    `- 상시 지원사업 (주최: 상시재단 · 회차: 2026 · 공고번호: 공고 제2026-1호 · ${상시})`,
    `- 상시 지원사업 (주최: 상시재단 · 회차: 2026 · 공고번호: 공고 제2026-2호 · ${상시})`,
  ];
  assert.deepEqual(이미수집줄들(JSON.parse(fs.readFileSync(path.join(뿌리, 'state', 'known-contest.json'), 'utf8'))), 줄들);
  const 글 = 요청문만들기(일들.get('contest-gpt'), 서울에서('2026-12-07', '10:30'), { 뿌리 });
  assert.ok(글.endsWith(줄들.join('\n') + '\n'), 글.slice(-800));
  assert.ok(글.includes('noticeNo=2026-99999'), '주소 끝의 공고번호까지 싣는다');
});

test('gpt 줄: 공모전 회차는 줄돌리기가 뿌리를 넘겨 state/known-contest.json의 이미 수집한 공고를 실제 요청문에 싣는다', async (t) => {
  const p = await 판(t, { 일들: ['contest-gpt'] });
  p.계정('bake1');
  p.도구설정('codex', { quota: { bake1: { weekly: 10 } } });
  p.상태쓰기({ runs: { 'contest-gpt': { lastSlot: new Date(p.b.서울에서('2026-12-02', '10:30')).toISOString(), result: 'ok', code: null, attempts: 1 } } });
  fs.writeFileSync(path.join(p.뿌리, 'state', 'known-contest.json'), JSON.stringify({ version: 1, titles: ['청년 숏폼 챌린지'] }));
  p.때('2026-12-03', '10:31');
  const r = await p.돌리기();
  assert.equal(r.job, 'contest-gpt');
  const [x] = p.실행들();
  assert.match(x.프롬프트, /## 이미 수집한 공고 \(중복 제외 · 정정 공지는 예외\)\n\n[^\n]+\n\n- 청년 숏폼 챌린지/);
  assert.match(x.프롬프트, /이미 수집한 공고」와 제목 · 주최 · 회차 · 공고번호 · 공식 주소가 모두 같은 공고는 다시 넣지 않고 새 공고만 찾는다/);
  assert.match(x.프롬프트, /마감 연장 · 상금 변경 · 접수 재개 · 취소 같은 정정 공지/);
});

test('gpt 줄(2026-12-09 Pro 1번 성역 격리): gpt.accounts 비어 있으면 bake1 묵시 폴백 금지(CONFIG_INVALID) · protectedAccounts 차단 · 몫 읽기 null은 fail-closed 건너뜀', async (t) => {
  const { gpt계정들 } = await 부르기('lib/줄.mjs');
  const gpt = await 부르기('lib/부르기gpt.mjs');

  assert.deepEqual(gpt계정들({}), [], '설정 누락 시 bake1 묵시 폴백 금지');
  assert.deepEqual(gpt계정들({ gpt: { accounts: [] } }), [], '빈 계정 목록 시 bake1 묵시 폴백 금지');
  assert.deepEqual(gpt계정들({ gpt: { accounts: ['bake2', 'bake1', 'bake3'], protectedAccounts: ['bake1'] } }), ['bake2', 'bake3'], '보호 계정은 accounts에 있어도 제외');

  // 1) 설정 gpt.accounts가 비어 있으면 bake1 폴더가 있어도 절대 실행하지 않고 CONFIG_INVALID로 멈춘다
  const pEmpty = await 판(t, { 일들: ['contest-gpt'], 설정: {} });
  pEmpty.계정('bake1');
  pEmpty.도구설정('codex', { quota: { bake1: { weekly: 10 } } });
  pEmpty.상태쓰기({ runs: { 'contest-gpt': { lastSlot: new Date(pEmpty.b.서울에서('2026-12-02', '10:30')).toISOString(), result: 'ok', code: null, attempts: 1 } } });
  pEmpty.때('2026-12-03', '10:31');
  assert.deepEqual(await pEmpty.돌리기(), { 한일: 'stopped', code: 'CONFIG_INVALID' });
  assert.equal(pEmpty.실행들().length, 0, 'bake1으로 절대 실행하지 않는다');

  // 2) protectedAccounts에 포함된 bake1은 건너뛰고 bake2로 실행한다
  const pProt = await 판(t, { 일들: ['contest-gpt'], 설정: { gpt: { accounts: ['bake1', 'bake2'], protectedAccounts: ['bake1'] } } });
  pProt.계정('bake1');
  pProt.계정('bake2');
  pProt.도구설정('codex', { quota: { bake1: { weekly: 5 }, bake2: { weekly: 20 } } });
  pProt.상태쓰기({ runs: { 'contest-gpt': { lastSlot: new Date(pProt.b.서울에서('2026-12-02', '10:30')).toISOString(), result: 'ok', code: null, attempts: 1 } } });
  pProt.때('2026-12-03', '10:31');
  const rProt = await pProt.돌리기();
  assert.equal(rProt.한일, 'ran');
  assert.equal(pProt.실행들()[0].계정, 'bake2', '보호 계정 bake1 대신 bake2 사용');

  // 3) 몫 읽기 실패(null) 시 맹목 실행 금지(fail-closed) → 다음 계정으로 넘어가고, 전부 실패면 실행하지 않고 QUOTA_READ_FAILED
  const pFail = await 판(t, { 일들: ['contest-gpt'], 설정: { gpt: { accounts: ['bake2', 'bake3'] } } });
  pFail.계정('bake2');
  pFail.계정('bake3');
  const 고름 = await gpt.계정고르기({
    계정들: ['bake2', 'bake3'],
    문턱값: 95,
    홈: pFail.홈,
    bin: path.join(pFail.도구, 'codex.cjs'),
    지금: Date.now(),
    몫읽기함수: async ({ codexHome }) => (codexHome.endsWith('bake2') ? null : { weeklyUsedPct: 30, sessionUsedPct: 10, reached: false }),
  });
  assert.equal(고름.계정, 'bake3', '몫 읽기 실패한 bake2를 맹목 실행하지 않고 bake3 선택');
  assert.equal(고름.읽기실패수, 1);

  pFail.상태쓰기({ runs: { 'contest-gpt': { lastSlot: new Date(pFail.b.서울에서('2026-12-02', '10:30')).toISOString(), result: 'ok', code: null, attempts: 1 } } });
  pFail.때('2026-12-03', '10:31');
  const rNull = await pFail.돌리기({ 몫읽기: async () => null });
  assert.equal(rNull.한일, 'not-run');
  assert.equal(rNull.code, 'QUOTA_READ_FAILED');
  assert.equal(pFail.실행들().length, 0, '모든 계정 몫 읽기 실패 시 codex exec를 실행하지 않는다');

  // 4) 몫풀기 빈 rateLimits({}) · usedPercent null(주간/5시간 손상창) 오판 차단(fail-closed) + protectedAccounts 형식 오타 CONFIG_INVALID
  assert.equal(gpt.몫풀기({ rateLimits: { secondary: { usedPercent: null, windowDurationMins: 10080 } } }).weeklyUsedPct, null);
  assert.equal(gpt.몫풀기({ rateLimits: { primary: { usedPercent: null, windowDurationMins: 300 }, secondary: { usedPercent: 10, windowDurationMins: 10080 } } }).손상창, true);
  const 고름빈 = await gpt.계정고르기({
    계정들: ['bake2'], 문턱값: 95, 홈: pFail.홈, bin: path.join(pFail.도구, 'codex.cjs'), 지금: Date.now(),
    몫읽기함수: async () => gpt.몫풀기({ rateLimits: {} }),
  });
  assert.equal(고름빈.계정, null, '주간 사용률이 없는 빈 rateLimits는 선택하지 않고 fail-closed');
  assert.equal(고름빈.읽기실패수, 1);
  const 고름세션손상 = await gpt.계정고르기({
    계정들: ['bake2'], 문턱값: 95, 홈: pFail.홈, bin: path.join(pFail.도구, 'codex.cjs'), 지금: Date.now(),
    몫읽기함수: async () => gpt.몫풀기({ rateLimits: { primary: { usedPercent: null, windowDurationMins: 300 }, secondary: { usedPercent: 10, windowDurationMins: 10080 } } }),
  });
  assert.equal(고름세션손상.계정, null, '5시간 창 usedPercent null 손상창은 선택하지 않고 fail-closed');
  assert.equal(고름세션손상.읽기실패수, 1);
  assert.deepEqual(gpt계정들({ gpt: { accounts: ['bake2'], protectedAccounts: ['BAKE 1'] } }), [], 'protectedAccounts 형식 오타는 말없이 버리지 않고 빈 목록(CONFIG_INVALID)');

  // 4b) 앞 계정(bake2) 몫 조회가 3회 연속 실패하고 bake3로 폴백 성공해도 QUOTA_UNREADABLE 알림이 기록된다
  pFail.상태쓰기({
    runs: { 'contest-gpt': { lastSlot: new Date(pFail.b.서울에서('2026-12-02', '10:30')).toISOString(), result: 'ok', code: null, attempts: 1 } },
    quota: { weeklyUsedPct: null, at: null, billedUsd: null, accounts: { bake2: { readFails: 2 } } },
  });
  pFail.때('2026-12-03', '10:31');
  const rFallback = await pFail.돌리기({
    몫읽기: async ({ codexHome }) => (codexHome.endsWith('bake2') ? null : { weeklyUsedPct: 20, sessionUsedPct: 10, 손상창: false, reached: false }),
  });
  assert.equal(rFallback.한일, 'ran');
  const stAfter = pFail.상태();
  assert.ok(stAfter.alerts.some((a) => a.code === 'QUOTA_UNREADABLE' && a.detail.includes('bake2')), '폴백 성공 시에도 3회 연속 실패 계정 QUOTA_UNREADABLE 알림 발행');

  // 5) 설치기(서버준비.sh CONFIG_CHECK_JS)가 gpt.protectedAccounts를 허용하고 accounts와 겹치면 6으로 거절한다
  const { spawnSync } = require('node:child_process');
  const sh = fs.readFileSync(path.join(path.resolve(__dirname, '..'), 'tools', '수집서버', '서버준비.sh'), 'utf8');
  const m = sh.match(/CONFIG_CHECK_JS='\r?\n([\s\S]*?)\r?\n'/);
  assert.ok(m, '서버준비.sh에 CONFIG_CHECK_JS가 있다');
  const tmpCfg = path.join(pFail.뿌리, 'cfg-check.json');
  fs.writeFileSync(tmpCfg, JSON.stringify({ gpt: { accounts: ['bake2', 'bake3'], protectedAccounts: ['bake1'] } }));
  const okCfg = spawnSync(process.execPath, ['-e', m[1], tmpCfg], { encoding: 'utf8', windowsHide: true });
  assert.equal(okCfg.status, 0, `protectedAccounts 정상 설정 허용: ${okCfg.stderr}`);
  fs.writeFileSync(tmpCfg, JSON.stringify({ gpt: { accounts: ['bake1', 'bake2'], protectedAccounts: ['bake1'] } }));
  const overlapCfg = spawnSync(process.execPath, ['-e', m[1], tmpCfg], { encoding: 'utf8', windowsHide: true });
  assert.equal(overlapCfg.status, 6, 'accounts와 protectedAccounts가 겹치면 설치기가 6으로 거절한다');
});

/* ── docs 줄의 agy 일(12-11 contest-gemini 직접 수집) ──────────────────────── */

const 정보문서id = 'DOC_info_gemini_univ_0000001';
/** docs 줄 + agy 판: contest-gemini(runner agy)와 info-gemini-univ(문서 태스크). agy 홈뿌리 · 가짜 agy를 시험 폴더에 둔다. */
async function agy판(t, { 계정들 = {}, agy설정 = { accounts: ['77yuhbs', 'unmet25'] } } = {}) {
  const 설정 = { docs: { 'contest-gemini': 문서id, 'info-gemini-univ': 정보문서id }, agy: agy설정 };
  const p = await 판(t, { 줄: 'docs', 일들: ['contest-gemini', 'info-gemini-univ'], 설정, 문서로: false });
  const 홈뿌리 = path.join(p.바닥, 'var-lib');
  const agyBin = path.join(p.도구, 'agy.cjs');
  fs.copyFileSync(path.join(__dirname, '수집서버_가짜agy.cjs'), agyBin);
  const 홈 = (이름) => path.join(홈뿌리, `synk-argon-${이름}`);
  // 로그인 파일은 처음에 가짜 시계보다 앞의 때로 둔다(그 뒤에 바뀌면 막은 뒤 다시 로그인한 것으로 본다). 옛: false면 지금 바뀐 것이다.
  const 로그인 = (이름, { 옛 = true } = {}) => {
    const d = path.join(홈(이름), '.gemini', 'antigravity-cli'); fs.mkdirSync(d, { recursive: true });
    const f = path.join(d, 'antigravity-oauth-token'); fs.writeFileSync(f, '{}');
    if (옛) { const t = new Date('2026-11-01T00:00:00Z'); fs.utimesSync(f, t, t); }
  };
  for (const [이름, v] of Object.entries(계정들)) if (v.로그인 !== false) 로그인(이름); else fs.mkdirSync(홈(이름), { recursive: true });
  const 할일 = (j) => fs.writeFileSync(path.join(p.도구, 'agy.json'), JSON.stringify(j));
  할일(Object.fromEntries(Object.entries(계정들).map(([k, v]) => [k, v.할일 || {}])));
  // contest-gemini 문서에 블록이 있어도 runner: agy라 읽지 않아야 한다. 정보 문서는 그대로 읽는다.
  p.도구설정('gws', { docs: {
    [문서id]: 블록('contest-gemini@2026-12-02T09:00', { report: '문서 태스크', unavailable: [], cards: [카드(99)] }),
    [정보문서id]: 블록('info-gemini-univ@2026-12-02T01:00', { report: '정보 조사', unavailable: [], cards: [] }),
  } });
  return {
    ...p, 홈뿌리, agyBin, 홈, 로그인, 할일,
    agy기록: () => { try { return fs.readFileSync(path.join(p.도구, 'agy.log.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } },
    agy돌리기: (옵션 = {}) => p.돌리기({ agyBin, agy홈뿌리: 홈뿌리, ...옵션 }),
    읽은문서: () => p.기록('gws').map((x) => JSON.parse(x.argv[x.argv.indexOf('--params') + 1]).documentId),
  };
}

test('docs 줄 agy: contest-gemini는 문서를 읽지 않고 agy로 직접 돌며(카드 규칙 · 이미 수집한 공고 부착), 첫 계정이 한도면 다음 계정으로 넘기고, 때가 된 문서 읽기는 agy 앞에 먼저 한다', async (t) => {
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const 일 = 목록읽기().find((j) => j.id === 'contest-gemini');
  assert.deepEqual([일.lane, 일.who, 일.runner, 일.timeoutMin, 일.prompt, 일.export], ['docs', 'gemini', 'agy', 35, '요청문/contest-gemini.md', 'contest-report']);
  const p = await agy판(t, { 계정들: {
    '77yuhbs': { 할일: { usage: { weekly: 0.5, h5: 0.5 }, run: 'quota' } },
    unmet25: { 할일: { usage: { weekly: 0.7, h5: 0.9 }, run: 'ok', answer: { report: 'agy 조사', unavailable: [], cards: [카드(1)] } } },
  } });
  fs.mkdirSync(path.join(p.뿌리, 'state'), { recursive: true });
  fs.writeFileSync(path.join(p.뿌리, 'state', 'known-contest.json'), JSON.stringify({ version: 1, titles: ['이미 본 AI 영상 공모'] }));
  // 처음 보는 일은 소급하지 않는다 — 첫 깸은 기준만 적고 정보 문서만 읽는다
  p.때('2026-12-02', '10:00');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'read', 받음: 1 });
  assert.deepEqual(p.읽은문서(), [정보문서id], 'contest-gemini 문서는 설정에 남아 있어도 읽지 않는다');
  assert.equal(p.agy기록().length, 0);
  // 다음 날 09:00 회차: agy로 직접 돈다(77yuhbs 한도 → unmet25)
  p.때('2026-12-03', '09:05');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'ran', job: 'contest-gemini', result: 'ok', code: null });
  const 부름 = p.agy기록().filter((x) => x.mode === 'run');
  assert.deepEqual(부름.map((x) => x.name), ['77yuhbs', 'unmet25']);
  for (const x of p.agy기록()) {
    assert.deepEqual(x.envKeys.filter((k) => 비밀꼴.test(k)), [], 'API 키 꼴 변수를 넘기지 않는다');
    assert.equal(x.home, p.홈(x.name));
  }
  assert.equal(부름[1].args[부름[1].args.indexOf('--model') + 1], 'gemini-4-hydrogen-high');
  const 지시 = JSON.parse(부름[1].input).message.content;
  assert.ok(지시.startsWith('# 공모전과 지원사업 찾기 · Gemini (2026-12-03 09:00)\n\n이 실행에서는 웹 검색과 웹 페이지 읽기 도구만 쓸 수 있다.'), 지시.slice(0, 120));
  assert.ok(지시.includes('## 답 꼴'), '카드 규칙을 붙인다');
  assert.match(지시, /## 이미 수집한 공고 \(중복 제외 · 정정 공지는 예외\)\n\n[^\n]+\n\n- 이미 본 AI 영상 공모\n/, '이미 수집한 공고를 붙인다');
  assert.deepEqual(p.읽은문서(), [정보문서id, 정보문서id], '때가 된 문서 읽기는 agy 앞에 먼저 한다(GB1) — contest-gemini 문서는 읽지 않는다');
  const [name] = p.받은편지('docs').filter((n) => n.startsWith('contest-gemini-'));
  assert.match(name, /^contest-gemini-20261203T0900-[0-9a-f]{8}\.json$/);
  const 편지 = p.편지(name, 'docs');
  assert.deepEqual([편지.who, 편지.model, 편지.status, 편지.cards.length, 편지.usage.runner, 편지.usage.account], ['gemini', 'gemini-4-hydrogen-high', 'ok', 1, 'agy', 'unmet25']);
  assert.ok(!JSON.stringify(편지).includes('@'), '계정 메일을 적지 않는다');
  const s = p.상태();
  assert.equal(s.state, 'idle');
  assert.equal(s.agy.state, 'idle');
  assert.ok(s.agy.accounts['77yuhbs'].until > p.지금(), '한도에 걸린 계정은 막아 둔다');
  assert.equal(s.agy.accounts.unmet25.weeklyUsedPct, 30);
  assert.equal(s.runs['contest-gemini'].result, 'ok');
  // 다음 깸: agy 회차는 끝났고 문서는 09:05에 읽었으니 10분을 기다린다
  p.때('2026-12-03', '09:08');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'wait' });
  p.때('2026-12-03', '09:16');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'read', 받음: 0 });
  assert.equal(p.agy기록().filter((x) => x.mode === 'run').length, 2);
});

test('docs 줄 agy: 모든 계정 몫이 바닥이면 유료 길 없이 s.agy만 QUOTA로 멈추고 같은 깸에 문서 읽기는 그대로 하며, 가장 이른 풀림 뒤에 저절로 다시 돈다', async (t) => {
  const p = await agy판(t, { 계정들: {
    '77yuhbs': { 할일: { usage: { weekly: 0.01, h5: 0.5, weeklyReset: '2026-12-03T06:00:00Z' } } },
    unmet25: { 할일: { usage: { weekly: 0.5, h5: 0, h5Reset: '2026-12-03T03:00:00Z' } } },
  } });
  p.때('2026-12-02', '10:00');
  await p.agy돌리기();
  p.때('2026-12-03', '09:05');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'read', 받음: 0 }, 'agy가 멈춰도 문서 읽기는 막지 않는다');
  assert.equal(p.기록('gws').length, 2);
  assert.equal(p.agy기록().filter((x) => x.mode === 'run').length, 0, '몫이 바닥이면 부르지 않는다');
  let s = p.상태();
  assert.equal(s.state, 'idle', '줄 전체는 멈추지 않는다');
  assert.deepEqual([s.agy.state, s.agy.stopReason, s.agy.resumeAt], ['stopped', 'QUOTA', '2026-12-03T03:00:00.000Z']);
  assert.ok(s.alerts.some((a) => a.code === 'QUOTA'));
  // 풀리기 전: 부르지 않는다
  p.때('2026-12-03', '11:30');
  await p.agy돌리기();
  assert.equal(p.agy기록().filter((x) => x.mode === 'run').length, 0);
  // 풀린 뒤(12:00 KST = 03:00Z): 저절로 다시 돈다
  p.할일({ '77yuhbs': { usage: { weekly: 0.01, h5: 0.5, weeklyReset: '2026-12-03T06:00:00Z' } }, unmet25: { usage: { weekly: 0.5, h5: 1 }, run: 'ok' } });
  p.때('2026-12-03', '12:05');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'ran', job: 'contest-gemini', result: 'empty', code: null });
  assert.deepEqual(p.agy기록().filter((x) => x.mode === 'run').map((x) => x.name), ['unmet25']);
  s = p.상태();
  assert.deepEqual([s.agy.state, s.agy.stopReason, s.agy.resumeAt], ['idle', null, null]);
});

test('docs 줄 agy: 로그인된 계정이 없으면 LOGIN_EXPIRED로 s.agy만 멈추고, 홈에 다시 로그인하면 사람이 켜지 않아도 다음 깸에 돈다', async (t) => {
  const p = await agy판(t, { 계정들: { '77yuhbs': { 로그인: false, 할일: { usage: { weekly: 0.9, h5: 0.9 }, run: 'ok' } }, unmet25: { 로그인: false } } });
  p.때('2026-12-02', '10:00');
  await p.agy돌리기();
  p.때('2026-12-03', '09:05');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'read', 받음: 0 });
  assert.deepEqual([p.상태().agy.state, p.상태().agy.stopReason], ['stopped', 'LOGIN_EXPIRED']);
  assert.equal(p.agy기록().length, 0, '로그인이 없는 홈으로는 agy를 띄우지 않는다');
  p.로그인('77yuhbs', { 옛: false });
  p.때('2026-12-03', '09:20');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'ran', job: 'contest-gemini', result: 'empty', code: null });
  assert.ok(p.상태().alerts.some((a) => a.code === 'RESUMED'));
});

test('docs 줄 agy: 홈 settings.json의 useG1Credits · modelProvider와 틀린 설정 agy 칸은 CONFIG_INVALID로 s.agy만 멈추고(문서 읽기는 그대로), --다시켜기가 s.agy와 계정 막힘을 함께 푼다', async (t) => {
  const p = await agy판(t, { 계정들: { '77yuhbs': { 할일: { usage: { weekly: 0.9, h5: 0.9 }, run: 'ok' } } }, agy설정: { accounts: ['77yuhbs'] } });
  fs.writeFileSync(path.join(p.홈('77yuhbs'), '.gemini', 'antigravity-cli', 'settings.json'), JSON.stringify({ useG1Credits: true }));
  p.때('2026-12-02', '10:00');
  await p.agy돌리기();
  p.때('2026-12-03', '09:05');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'read', 받음: 0 });
  assert.deepEqual([p.상태().agy.state, p.상태().agy.stopReason], ['stopped', 'CONFIG_INVALID']);
  assert.equal(p.agy기록().length, 0, '유료 크레딧이 켜진 홈은 몫도 읽지 않는다');
  // 고친 뒤에도 사람이 다시 켤 때까지 멈춰 있다
  fs.writeFileSync(path.join(p.홈('77yuhbs'), '.gemini', 'antigravity-cli', 'settings.json'), JSON.stringify({}));
  const s0 = p.상태(); s0.agy.accounts['77yuhbs'] = { until: p.지금() + 3600e3, blockedAt: p.지금() }; p.상태쓰기(s0);
  p.때('2026-12-03', '09:20');
  await p.agy돌리기();
  assert.equal(p.agy기록().length, 0);
  assert.deepEqual(await p.agy돌리기({ 다시켜기: true }), { 한일: 'resumed' });
  const s = p.상태();
  assert.deepEqual([s.agy.state, s.agy.stopReason, s.agy.resumeAt, s.agy.accounts['77yuhbs'].until], ['idle', null, null, undefined]);
  p.때('2026-12-03', '09:24');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'ran', job: 'contest-gemini', result: 'empty', code: null });
  // 설정의 agy 칸이 틀리면 부르지 않고 멈춘다
  const q = await agy판(t, { 계정들: { '77yuhbs': { 할일: { usage: { weekly: 0.9, h5: 0.9 }, run: 'ok' } } }, agy설정: { accounts: ['77yuhbs'], model: 'gemini-4-argon-high' } });
  q.때('2026-12-02', '10:00');
  await q.agy돌리기();
  q.때('2026-12-03', '09:05');
  assert.deepEqual(await q.agy돌리기(), { 한일: 'read', 받음: 0 });
  assert.deepEqual([q.상태().agy.stopReason, q.agy기록().length], ['CONFIG_INVALID', 0]);
  assert.ok(q.상태().alerts.some((a) => a.code === 'CONFIG_INVALID' && a.detail.includes('agy.model')));
});

test('docs 줄 상태: 옛 상태 파일(agy 칸 없음)도 읽고 agy 칸을 기본값으로 채운다', async () => {
  const { 상태읽기, 새상태 } = await 부르기('lib/줄.mjs');
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-agy-state-'));
  try {
    fs.mkdirSync(path.join(뿌리, 'state'));
    fs.writeFileSync(path.join(뿌리, 'state', 'lane-docs.json'), JSON.stringify({ ...새상태('docs'), agy: undefined, docs: { lastReadAt: '2026-12-01T00:00:00.000Z', received: {} } }));
    const s = 상태읽기(뿌리, 'docs');
    assert.deepEqual(s.agy, { state: 'idle', stopReason: null, resumeAt: null, since: null, accounts: {} });
    assert.equal(s.docs.lastReadAt, '2026-12-01T00:00:00.000Z');
  } finally { fs.rmSync(뿌리, { recursive: true, force: true }); }
});

/* ── docs 줄 agy 교차 검수 반영(12-11 contest-agy-multi 보완) ─────────────── */

const 쉼 = (ms) => new Promise((r) => setTimeout(r, ms));
const 빈답 = { report: 'agy 조사', unavailable: [], cards: [] };

test('docs 줄 agy(GB1): 09:00 agy가 35분 도는 동안에도 같은 프로세스에서 문서를 문서간격마다 곁읽기하고(줄 상태는 agy 것 그대로), 끝나면 줄은 쉼으로 돌아간다', async (t) => {
  const p = await agy판(t, { 계정들: { '77yuhbs': { 할일: { usage: { weekly: 0.5, h5: 0.5 } } } }, agy설정: { accounts: ['77yuhbs'] } });
  p.때('2026-12-02', '10:00');
  await p.agy돌리기();
  const 앞 = p.기록('gws').length;
  p.때('2026-12-03', '09:05');
  const 도중상태 = [], 타이머 = 가짜곁타이머();
  const 부르기 = async () => {
    // 이전 읽기가 끝나 다음 알람을 건 뒤에만 시계를 넘긴다. 자식 프로세스 시작 속도와 무관하게 10분 간격 그대로 본다.
    for (let i = 0; i < 3; i += 1) {
      await 기다리기(() => 타이머.걸림.length === i + 1, '곁읽기가 다음 알람을 걸었다');
      const 알람 = 타이머.걸림[i];
      assert.equal(알람.ms, 10 * 60e3);
      p.더하기(알람.ms);
      알람.fn();
      await 기다리기(() => 타이머.걸림.length === i + 2, '곁읽기를 마쳤다');
      도중상태.push(p.상태().state);
    }
    p.더하기(6 * 60e3);
    return { 됨: true, code: null, 답: 빈답, 원문: JSON.stringify(빈답), 토큰: null, 걸린ms: 36 * 60e3 };
  };
  assert.deepEqual(await p.agy돌리기({ agy부르기: 부르기, 곁타이머: 타이머 }), { 한일: 'ran', job: 'contest-gemini', result: 'empty', code: null });
  const 읽음 = p.기록('gws').length - 앞;
  assert.equal(읽음, 4, '시작할 때 한 번, 이후 10분마다 세 번 읽는다');
  assert.ok(도중상태.every((x) => x === 'running'), '곁읽기는 줄 상태(running)를 덮지 않는다');
  const s = p.상태();
  assert.deepEqual([s.state, s.job, s.slot, s.agy.state], ['idle', null, null, 'idle']);
  assert.ok(Date.parse(s.docs.lastReadAt) > p.b.서울에서('2026-12-03', '09:05'), '곁읽기가 lastReadAt을 고쳤다');
  assert.equal(s.runs['contest-gemini'].result, 'empty');
  assert.equal(p.받은편지('docs').filter((n) => n.startsWith('info-gemini-univ-')).length, 1, '같은 블록은 곁읽기에서도 한 번만 받는다');
});

test('docs 줄 agy(B1): 문서 읽기의 쉬는 때 · gws 멈춤은 agy를 막지 않고, gws 멈춤 상태는 agy가 덮지 않으며, agy 일이 없으면 지금처럼 paused · stopped를 돌려준다', async (t) => {
  const p = await agy판(t, { 계정들: { '77yuhbs': { 할일: { usage: { weekly: 0.5, h5: 0.5 }, run: 'ok' } } }, agy설정: { accounts: ['77yuhbs'] } });
  p.때('2026-12-02', '10:00');
  await p.agy돌리기();
  const 앞 = p.기록('gws').length;
  // 쉬는 때(09:00~09:30)에도 agy는 돈다 — 문서는 읽지 않는다
  p.설정.docs.pauseWindows = [['09:00', '09:30']];
  p.때('2026-12-03', '09:05');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'ran', job: 'contest-gemini', result: 'empty', code: null });
  assert.equal(p.기록('gws').length, 앞, '쉬는 때에는 문서를 읽지 않는다');
  p.때('2026-12-03', '09:10');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'paused' }, 'agy 일이 없으면 지금처럼 paused');
  // gws 멈춤 중에도 agy는 돌고, 끝난 뒤 gws 멈춤을 그대로 되돌린다
  delete p.설정.docs.pauseWindows;
  const 멈춘때 = '2026-12-03T00:00:00.000Z';
  p.상태쓰기({ ...p.상태(), state: 'stopped', stopReason: 'LOGIN_EXPIRED', resumeAt: null, since: 멈춘때 });
  p.때('2026-12-04', '09:05');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'ran', job: 'contest-gemini', result: 'empty', code: null });
  assert.equal(p.기록('gws').length, 앞, 'gws가 멈춰 있으면 문서는 읽지 않는다');
  let s = p.상태();
  assert.deepEqual([s.state, s.stopReason, s.since, s.job, s.slot, s.paused], ['stopped', 'LOGIN_EXPIRED', 멈춘때, null, null, null]);
  assert.equal(s.runs['contest-gemini'].lastSlot, p.b.iso(p.b.서울에서('2026-12-04', '09:00')));
  p.때('2026-12-04', '09:20');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'stopped', code: 'LOGIN_EXPIRED' }, 'agy 일이 없으면 지금처럼 stopped');
  // agy가 도중에 끊겨도(running 그대로) 다음 깸이 gws 멈춤으로 되돌린다
  s = p.상태(); p.상태쓰기({ ...s, state: 'running', job: 'contest-gemini', slot: s.runs['contest-gemini'].lastSlot, pid: 999999999, paused: { stopReason: 'LOGIN_EXPIRED', resumeAt: null, since: 멈춘때 } });
  p.때('2026-12-04', '09:30');
  await p.agy돌리기();
  s = p.상태();
  assert.deepEqual([s.state, s.stopReason], ['stopped', 'LOGIN_EXPIRED']);
});

test('docs 줄 agy(B2): 돌 일이 없어 일찍 돌아가도 running 되돌림 · 다시 로그인으로 푼 멈춤(RESUMED)을 상태 파일에 남긴다', async (t) => {
  const p = await agy판(t, { 계정들: { '77yuhbs': { 할일: { usage: { weekly: 0.5, h5: 0.5 } } } }, agy설정: { accounts: ['77yuhbs'] } });
  p.때('2026-12-02', '10:00');
  await p.agy돌리기();
  let s = p.상태();
  s.agy.state = 'running';
  p.상태쓰기(s);
  p.때('2026-12-02', '10:03');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'wait' });
  assert.equal(p.상태().agy.state, 'idle', '끊긴 agy running을 되돌린 것을 남긴다');
  s = p.상태();
  s.agy = { ...s.agy, state: 'stopped', stopReason: 'LOGIN_EXPIRED', resumeAt: null, since: p.b.iso(p.지금()) };
  p.상태쓰기(s);
  p.로그인('77yuhbs', { 옛: false });
  p.때('2026-12-02', '10:05');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'wait' });
  s = p.상태();
  assert.deepEqual([s.agy.state, s.agy.stopReason], ['idle', null], '다시 로그인으로 푼 멈춤을 남긴다');
  assert.ok(s.alerts.some((a) => a.code === 'RESUMED'));
});

test('docs 줄 agy(GB2): 첫 계정이 25분 뒤 한도로 막히고 다음 계정을 부를 시간이 절반에 못 미치면 NO_TIME — 원문 · 회차를 적지 않고 첫 계정 막힘만 남겨 다음 깸이 다음 계정으로 다시 돈다', async (t) => {
  const p = await agy판(t, { 계정들: {
    '77yuhbs': { 할일: { usage: { weekly: 0.5, h5: 0.5 } } },
    unmet25: { 할일: { usage: { weekly: 0.5, h5: 0.5 } } },
  } });
  p.때('2026-12-02', '10:00');
  await p.agy돌리기();
  const 기준 = p.상태().runs['contest-gemini'];
  p.때('2026-12-03', '09:05');
  const 부른 = [];
  const 부르기 = async ({ 계정자리, 시간ms }) => {
    const 이름 = path.basename(계정자리).replace(/^synk-argon-/, '');
    부른.push([이름, 시간ms]);
    if (이름 === '77yuhbs') { p.더하기(25 * 60e3); return { 됨: false, code: 'QUOTA', 걸린ms: 25 * 60e3 }; }
    return { 됨: true, code: null, 답: 빈답, 원문: '{}', 토큰: null, 걸린ms: 60e3 };
  };
  assert.deepEqual(await p.agy돌리기({ agy부르기: 부르기 }), { 한일: 'not-run', job: 'contest-gemini', slot: p.b.iso(p.b.서울에서('2026-12-03', '09:00')), code: 'NO_TIME' });
  assert.deepEqual(부른.map((x) => x[0]), ['77yuhbs'], '남은 시간(15분)이 절반(17.5분)에 못 미쳐 unmet25를 부르지 않는다');
  let s = p.상태();
  assert.deepEqual(s.runs['contest-gemini'], 기준, '회차를 적지 않는다');
  assert.equal(p.받은편지('docs').filter((n) => n.startsWith('contest-gemini-')).length, 0, '실패 원문을 쓰지 않는다');
  assert.ok(s.agy.accounts['77yuhbs'].until > p.지금(), '첫 계정 막힘은 남긴다');
  assert.equal(s.agy.accounts.unmet25?.until, undefined);
  assert.deepEqual([s.state, s.agy.state], ['idle', 'idle']);
  // 2분 뒤 다음 깸: 막힌 첫 계정은 건너뛰고 unmet25로 온전한 시간에 같은 회차를 돈다
  p.더하기(2 * 60e3);
  assert.deepEqual(await p.agy돌리기({ agy부르기: 부르기 }), { 한일: 'ran', job: 'contest-gemini', result: 'empty', code: null });
  assert.deepEqual(부른.slice(1), [['unmet25', 35 * 60e3]]);
});

test('docs 줄 agy(GB2 · B3 · GPT r2 GA4): MODEL_UNAVAILABLE 계정은 그 모델로만 1시간 막아(modelBlocked) 다시 도는 회차에서 건너뛰고, 모든 계정이 모델로 막히면 MODEL_UNAVAILABLE로 멈춘다', async (t) => {
  const p = await agy판(t, { 계정들: {
    '77yuhbs': { 할일: { usage: { weekly: 0.5, h5: 0.5 }, run: 'model' } },
    unmet25: { 할일: { usage: { weekly: 0.5, h5: 0.5 }, run: 'bad' } },
  } });
  p.때('2026-12-02', '10:00');
  await p.agy돌리기();
  p.때('2026-12-03', '09:05');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'ran', job: 'contest-gemini', result: 'failed', code: 'BAD_OUTPUT' });
  const 막음 = p.상태().agy.accounts['77yuhbs'];
  assert.deepEqual(막음.modelBlocked, { model: 'gemini-4-hydrogen-high', until: p.지금() + 60 * 60e3, blockedAt: p.지금() });
  assert.deepEqual([막음.modelUnavailable, 막음.until, 막음.blockedAt], [undefined, undefined, undefined], '몫 막힘(until)과 섞지 않는다');
  // 30분 뒤 다시 부르는 회차: 77yuhbs는 막혀 있어 부르지 않는다
  p.때('2026-12-03', '09:40');
  await p.agy돌리기();
  assert.deepEqual(p.agy기록().filter((x) => x.mode === 'run').map((x) => x.name), ['77yuhbs', 'unmet25', 'unmet25']);
  // 모든 계정이 모델로 막히면 몫(QUOTA)이 아니라 MODEL_UNAVAILABLE로 멈춘다
  const q = await agy판(t, { 계정들: { '77yuhbs': { 할일: { usage: { weekly: 0.5, h5: 0.5 }, run: 'model' } } }, agy설정: { accounts: ['77yuhbs'] } });
  q.때('2026-12-02', '10:00');
  await q.agy돌리기();
  q.때('2026-12-03', '09:05');
  assert.deepEqual(await q.agy돌리기(), { 한일: 'ran', job: 'contest-gemini', result: 'failed', code: 'MODEL_UNAVAILABLE' });
  assert.deepEqual([q.상태().agy.state, q.상태().agy.stopReason], ['stopped', 'MODEL_UNAVAILABLE']);
});

test('docs 줄 상태(GB6): 손상된 agy.accounts 항목(null · 글 · 배열)은 빈 칸으로 읽고, --다시켜기와 다음 깸이 TypeError 없이 돈다', async (t) => {
  const { 상태읽기 } = await 부르기('lib/줄.mjs');
  const p = await agy판(t, { 계정들: { unmet25: { 할일: { usage: { weekly: 0.5, h5: 0.5 }, run: 'ok' } } }, agy설정: { accounts: ['unmet25'] } });
  p.때('2026-12-02', '10:00');
  await p.agy돌리기();
  const s0 = p.상태();
  p.상태쓰기({ ...s0, agy: { ...s0.agy, accounts: { unmet25: null, '77yuhbs': 'x', yuhobuilds: [1] } } });
  assert.deepEqual(상태읽기(p.뿌리, 'docs').agy.accounts, { unmet25: {}, '77yuhbs': {}, yuhobuilds: {} });
  assert.deepEqual(await p.agy돌리기({ 다시켜기: true }), { 한일: 'resumed' });
  assert.deepEqual(p.상태().agy.accounts.unmet25, {});
  p.상태쓰기({ ...p.상태(), agy: { ...p.상태().agy, accounts: { unmet25: null } } });
  p.때('2026-12-03', '09:05');
  assert.deepEqual(await p.agy돌리기(), { 한일: 'ran', job: 'contest-gemini', result: 'empty', code: null });
});

/* ── GPT r2 재검수 반영(12-11 contest-agy-multi-20261211-r2) ─────────────── */

test('docs 줄 agy(GPT r2 GA4): 첫 계정이 hydrogen에서 MODEL_UNAVAILABLE로 막힌 뒤 같은 회차 재시도에서 설정을 carbon으로 바꾸면 첫 계정을 건너뛰지 않고 바로 부르며, --다시켜기는 modelBlocked도 지운다', async (t) => {
  const p = await agy판(t, { 계정들: {
    '77yuhbs': { 할일: { usage: { weekly: 0.5, h5: 0.5 } } },
    unmet25: { 할일: { usage: { weekly: 0.5, h5: 0.5 } } },
  } });
  p.때('2026-12-02', '10:00');
  await p.agy돌리기();
  const 부른 = [];
  const 가짜부르기 = async ({ 계정자리, 모델 }) => {
    const 이름 = path.basename(계정자리).replace(/^synk-argon-/, '');
    부른.push([이름, 모델]);
    if (모델 === 'gemini-4-hydrogen-high') return 이름 === '77yuhbs' ? { 됨: false, code: 'MODEL_UNAVAILABLE', 걸린ms: 1000 } : { 됨: false, code: 'BAD_OUTPUT', 걸린ms: 1000 };
    return { 됨: true, code: null, 답: 빈답, 원문: '{}', 토큰: null, 걸린ms: 1000 };
  };
  p.때('2026-12-03', '09:05');
  assert.deepEqual(await p.agy돌리기({ agy부르기: 가짜부르기 }), { 한일: 'ran', job: 'contest-gemini', result: 'failed', code: 'BAD_OUTPUT' });
  assert.deepEqual(부른, [['77yuhbs', 'gemini-4-hydrogen-high'], ['unmet25', 'gemini-4-hydrogen-high']]);
  assert.equal(p.상태().agy.accounts['77yuhbs'].modelBlocked.model, 'gemini-4-hydrogen-high');
  // 같은 회차 재시도(30분 뒤) — 설정의 모델을 carbon으로 바꾸면 77yuhbs의 hydrogen 막힘은 지키지 않는다
  p.설정.agy = { ...p.설정.agy, model: 'gemini-4-carbon-high' };
  p.때('2026-12-03', '09:35');
  assert.deepEqual(await p.agy돌리기({ agy부르기: 가짜부르기 }), { 한일: 'ran', job: 'contest-gemini', result: 'empty', code: null });
  assert.deepEqual(부른.slice(2), [['77yuhbs', 'gemini-4-carbon-high']], '첫 계정을 건너뛰지 않고 바로 부른다');
  // 같은 모델로 되돌리면 아직 1시간 안이라 건너뛴다
  const { 계정고르기 } = await 부르기('lib/부르기agy.mjs');
  const 막힌계정 = p.상태().agy.accounts;
  const 고름 = (모델) => 계정고르기({ 계정들: ['77yuhbs', 'unmet25'], stopPct: 95, 홈뿌리: p.홈뿌리, bin: p.agyBin, 실행파일검사안함: true, 지금: p.지금(), 막힌계정, 모델,
    몫읽기함수: async () => ({ windowUsedPct: 10, windowResetsAt: null, weeklyUsedPct: 10, weeklyResetsAt: null }) });
  assert.deepEqual((await 고름('gemini-4-hydrogen-high')).본[0], { 이름: '77yuhbs', 막힘: 'MODEL_UNAVAILABLE', until: 막힌계정['77yuhbs'].modelBlocked.until });
  assert.equal((await 고름('gemini-4-carbon-high')).계정, '77yuhbs');
  assert.deepEqual(await p.agy돌리기({ 다시켜기: true }), { 한일: 'resumed' });
  assert.equal(p.상태().agy.accounts['77yuhbs'].modelBlocked, undefined, '--다시켜기가 modelBlocked도 지운다');
});

/** 곁읽기 타이머를 손으로 울리는 가짜(옵션 곁타이머). 걸림에 { fn, ms, 꺼짐 }이 쌓인다. */
function 가짜곁타이머() {
  const 걸림 = [];
  return { 걸림, 걸기: (fn, ms) => { const h = { fn, ms, 꺼짐: false }; 걸림.push(h); return h; }, 끄기: (h) => { h.꺼짐 = true; } };
}
const 기다리기 = async (조건, 말) => { for (let i = 0; i < 400 && !조건(); i += 1) await 쉼(5); assert.ok(조건(), 말); };

test('docs 줄 agy(GPT r2 GA8): 08:56에 문서를 읽고 09:05에 agy가 시작하면 첫 곁읽기는 10분 뒤(09:15)가 아니라 남은 1분 뒤(09:06)에 한다', async (t) => {
  const p = await agy판(t, { 계정들: { '77yuhbs': { 할일: { usage: { weekly: 0.5, h5: 0.5 } } } }, agy설정: { accounts: ['77yuhbs'] } });
  p.때('2026-12-02', '10:00');
  await p.agy돌리기();
  p.상태쓰기({ ...p.상태(), docs: { ...p.상태().docs, lastReadAt: p.b.iso(p.b.서울에서('2026-12-03', '08:56')) } });
  const 타이머 = 가짜곁타이머();
  const 부르기 = async () => {
    await 기다리기(() => 타이머.걸림.length === 1, '곁읽기 타이머가 걸렸다');
    assert.equal(타이머.걸림[0].ms, 60e3, '남은 간격 1분');
    p.더하기(60e3); // 09:06
    타이머.걸림[0].fn();
    await 기다리기(() => p.상태().docs.lastReadAt === p.b.iso(p.b.서울에서('2026-12-03', '09:06')), '09:06에 곁읽기를 했다');
    await 기다리기(() => 타이머.걸림.length === 2, '다음 곁읽기 타이머');
    assert.equal(타이머.걸림[1].ms, 10 * 60e3, '읽은 뒤에는 문서간격 뒤');
    return { 됨: true, code: null, 답: 빈답, 원문: '{}', 토큰: null, 걸린ms: 60e3 };
  };
  p.때('2026-12-03', '09:05');
  assert.deepEqual(await p.agy돌리기({ agy부르기: 부르기, 곁타이머: 타이머 }), { 한일: 'ran', job: 'contest-gemini', result: 'empty', code: null });
  assert.equal(타이머.걸림[1].꺼짐, true, '끝나면 걸어 둔 타이머를 끈다');
  assert.equal(p.상태().docs.lastReadAt, p.b.iso(p.b.서울에서('2026-12-03', '09:06')), '09:05에는 앞선 읽기를 건너뛰었고 09:06에 읽었다');
});

test('docs 줄 agy(GPT r2 GA1): 쉬는 때(09:00~09:10)인 09:05에 agy가 시작해도 곁읽기를 켜 두고 09:10에 쉬는 때가 끝나자마자 문서를 읽는다', async (t) => {
  const p = await agy판(t, { 계정들: { '77yuhbs': { 할일: { usage: { weekly: 0.5, h5: 0.5 } } } }, agy설정: { accounts: ['77yuhbs'] } });
  p.때('2026-12-02', '10:00');
  await p.agy돌리기();
  const 앞 = p.기록('gws').length;
  p.설정.docs.pauseWindows = [['09:00', '09:10']];
  const 타이머 = 가짜곁타이머();
  const 부르기 = async () => {
    await 기다리기(() => 타이머.걸림.length === 1, '곁읽기 타이머가 걸렸다');
    assert.equal(타이머.걸림[0].ms, 5 * 60e3, '쉬는 때가 끝나는 09:10까지');
    assert.equal(p.기록('gws').length, 앞, '쉬는 때에는 읽지 않는다');
    p.더하기(5 * 60e3); // 09:10
    타이머.걸림[0].fn();
    await 기다리기(() => p.상태().docs.lastReadAt === p.b.iso(p.b.서울에서('2026-12-03', '09:10')), '09:10에 곁읽기를 했다');
    return { 됨: true, code: null, 답: 빈답, 원문: '{}', 토큰: null, 걸린ms: 5 * 60e3 };
  };
  p.때('2026-12-03', '09:05');
  assert.deepEqual(await p.agy돌리기({ agy부르기: 부르기, 곁타이머: 타이머 }), { 한일: 'ran', job: 'contest-gemini', result: 'empty', code: null });
  assert.ok(p.기록('gws').length > 앞, '쉬는 때가 끝난 뒤 문서를 읽었다');
});

test('휴지끝까지ms(GPT r2 GA1): 지금 든 쉬는 때의 끝까지 남은 ms — 자정을 넘는 창 · 이어지는 창 · 분 안의 초를 센다', async () => {
  const { 휴지끝까지ms } = await 부르기('lib/줄.mjs');
  const b = await 부르기('lib/바탕.mjs');
  const 때 = (날, 시) => b.서울에서(날, 시);
  assert.equal(휴지끝까지ms(때('2026-12-03', '09:05'), [['09:00', '09:10']]), 5 * 60e3);
  assert.equal(휴지끝까지ms(때('2026-12-03', '09:05') + 30e3, [['09:00', '09:10']]), 4 * 60e3 + 30e3);
  assert.equal(휴지끝까지ms(때('2026-12-03', '09:10'), [['09:00', '09:10']]), 0, '쉬는 때가 아니면 0');
  assert.equal(휴지끝까지ms(때('2026-12-03', '23:50'), [['23:30', '00:30']]), 40 * 60e3, '자정을 넘는 창');
  assert.equal(휴지끝까지ms(때('2026-12-04', '00:10'), [['23:30', '00:30']]), 20 * 60e3);
  assert.equal(휴지끝까지ms(때('2026-12-03', '09:05'), [['09:00', '09:10'], ['09:10', '09:20'], ['09:15', '09:30']]), 25 * 60e3, '이어지고 겹치는 창');
  assert.equal(휴지끝까지ms(때('2026-12-03', '09:05'), [['00:00', '12:00'], ['12:00', '00:00']]), null, '끝이 없으면 null');
});
