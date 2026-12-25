// 트랙 5(2026-12-12): 자동화 서버의 원장 드레인(ledger-drain) 배선과
// 웹 회원 기억(experiences/synk-account) ↔ packages/motif 일원화 어댑터를 함께 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AUTO = path.join(REPO, 'tools', '자동화서버');
const imp = (rel) => import(pathToFileURL(path.join(REPO, ...rel.split('/'))).href);
const tmp = (t, name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `track5-${name}-`)); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

// ---------- 1. 단위 · 격리 ----------

test('목록.json 15단위와 systemd 파일이 같고, 드레인 단위는 자기 자격 하나와 격리 설정을 갖춘다', async () => {
  const r = spawnSync(process.execPath, [path.join(AUTO, '단위만들기.mjs'), '--검사'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /단위 \d+개 같음/); // 몇 개인지는 예약을 더하고 뺄 때마다 바뀐다
  const 목록 = JSON.parse(fs.readFileSync(path.join(AUTO, '목록.json'), 'utf8'));
  assert.equal(목록.units.length, 15);
  assert.match(목록.about, /15개 단위/);
  const { 단위들, 쓰기자리 } = await imp('tools/자동화서버/단위만들기.mjs');
  const files = 단위들();
  assert.ok(r.stdout.includes(`단위 ${Object.keys(files).length}개 같음`), r.stdout);
  const u = 목록.units.find((x) => x.id === 'ledger-drain');
  assert.deepEqual([u.unit, u.user, u.calendar, u.timeoutMin, u.memoryMax, u.credentials, u.maxAgeHours, u.replaces, u.paused === true],
    ['synk-auto-ledger-drain', 'synk-auto', ['*:50:00 Asia/Seoul'], 10, '512M', ['tier4-drain.json'], 4, [], false]);
  assert.deepEqual(쓰기자리['ledger-drain'], ['data/ledger-spool', 'data/ledger-spool-agent', 'data/ledger-spool-mail']);
  const s = files['synk-auto-ledger-drain.service'], tm = files['synk-auto-ledger-drain.timer'];
  for (const [n, 글] of [['service', s], ['timer', tm]]) {
    assert.equal(fs.readFileSync(path.join(AUTO, 'systemd', `synk-auto-ledger-drain.${n}`), 'utf8'), 글);
    assert.ok(!글.includes('\r'), 'LF');
  }
  for (const k of ['ProtectHome=yes', 'NoNewPrivileges=yes', 'CapabilityBoundingSet=', 'PrivateTmp=yes', 'ProtectSystem=strict', 'User=synk-auto', 'InaccessiblePaths=-/etc/synk-auto/secrets', 'ProtectKernelTunables=yes']) assert.ok(s.includes(`\n${k}\n`), k);
  assert.match(s, /^UnsetEnvironment=.*\bANTHROPIC_API_KEY\b.*\bSYNK_ALLOW_PAID_API\b/m);
  assert.deepEqual([...s.matchAll(/^LoadCredential=(.+)$/gm)].map((m) => m[1]), ['tier4-drain.json:/etc/synk-auto/secrets/tier4-drain.json']);
  assert.doesNotMatch(s.replaceAll('/srv/synk-auto/data/ledger-spool-mail', ''), /mail/);
  assert.match(tm, /^OnCalendar=\*:50:00 Asia\/Seoul$/m);
  // GA2: 드레인 서비스는 쓰기 가능한 공용 리포를 열지 않는다
  // CA2: 메일 스풀 칸은 필수 쓰기 줄에서 빼고 '-' 선택 쓰기 줄로 연다
  assert.equal(s.match(/^ReadWritePaths=\/srv.*$/m)[0], 'ReadWritePaths=/srv/synk-auto/state /srv/synk-auto/data/ledger-spool /srv/synk-auto/data/ledger-spool-agent');
  assert.match(s, /^ReadWritePaths=-\/srv\/synk-auto\/data\/ledger-spool-mail$/m);
  assert.doesNotMatch(s, /\/srv\/synk-auto\/repo/);
  // 외부 생산자 칸은 드레인 외 모든 단위에서 가린다.
  const blocked = 'InaccessiblePaths=-/srv/synk-auto/data/ledger-spool-ops -/srv/synk-auto/data/ledger-spool-argon -/srv/synk-auto/data/ledger-spool-collect';
  for (const x of 목록.units.filter((v) => v.id !== 'ledger-drain')) {
    const service = files[`${x.unit}.service`];
    assert.ok(service.includes('\n' + blocked + '\n'), x.id);
    assert.doesNotMatch(service.replace(blocked, ''), /data\/ledger-spool(?!-agent|-mail)/, x.id);
  }
});

test('서버준비.sh는 드레인 스풀 칸을 tmpfiles에 둔다(226/NAMESPACE 방지)', () => {
  const sh = fs.readFileSync(path.join(AUTO, '서버준비.sh'), 'utf8');
  assert.ok(sh.includes('\nd $ROOT/data/ledger-spool 0750 $BASE $BASE -\n'));
  assert.ok(!sh.includes('\r'), '서버준비.sh는 LF');
});

test('설치 묶음만으로 드레인이 작업표에 올라 있고, 핸들러는 tools/자동화서버 · tools/lib 밖을 정적으로 부르지 않는다', async () => {
  const { 작업표 } = await imp('tools/자동화서버/lib/작업.mjs');
  assert.equal(typeof 작업표['ledger-drain'], 'function');
  assert.equal(Object.keys(작업표).length, 14);
  for (const file of ['lib/작업.mjs', 'jobs/ledger-drain.mjs']) {
    const src = fs.readFileSync(path.join(AUTO, file), 'utf8');
    const imports = /^\s*(?:import\s+(?:[^'";]+?\s+from\s+)?|export\s+(?:\{[^}]*\}|\*)\s+from\s+)['"]([^'"]+)['"]/gm;
    for (const [, spec] of src.matchAll(imports)) {
      if (spec.startsWith('node:')) continue;
      assert.match(spec, /^(?:\.\/|\.\.\/(?:bin|jobs|lib)\/|\.\.\/\.\.\/lib\/)/, file + ' ' + spec);
      const rel = path.posix.join(path.posix.dirname(file), spec);
      assert.match(rel, /^(?:lib|jobs|bin|\.\.\/lib)\//, spec);
    }
    if (file.startsWith('jobs/')) {
      assert.ok(src.length > 1000, file);
      assert.doesNotMatch(src, /\/etc\/synk-auto\/secrets|c\s*\.\s*p\s*\.\s*secrets|claude|자격\s*\(\s*c\s*,/i, file);
    }
  }
});

// ---------- 2. 실행 경로 ----------

async function 세상(t, env = {}) {
  const { 맥락, 작업표 } = await imp('tools/자동화서버/lib/작업.mjs');
  const d = tmp(t, 'srv');
  const p = { root: d, etc: path.join(d, 'etc'), state: path.join(d, 'state'), runs: path.join(d, 'state', 'runs'), history: path.join(d, 'state', 'history.jsonl'), repo: path.join(d, 'repo'), data: path.join(d, 'data'), exports: path.join(d, 'exports'), cred: null };
  for (const x of [p.etc, p.state, path.join(p.repo, 'tools'), p.data, p.exports]) fs.mkdirSync(x, { recursive: true });
  const 부른 = [];
  let 답 = () => ({ code: 0, out: '{}', err: '' });
  let 맞춤 = 0;
  const c = 맥락({
    p, env, log: () => {}, now: () => Date.parse('2026-12-12T00:30:00Z'), drainTool: null,
    sync: () => { 맞춤 += 1; return { ok: true, head: 'abc1234' }; },
    run: async (cmd, args, o) => { 부른.push({ args, env: o.env, cwd: o.cwd }); return { ms: 1, timedOut: false, ...답(args) }; },
  });
  return { c, p, 작업표, 부른, 맞춤: () => 맞춤, 답하기: (f) => { 답 = f; } };
}

test('ledger-drain: 스위치 off · 빈 스풀 · 자격 없음은 모두 조용히 끝나고(끝 코드 0 경로), 자격이 있어도 드레인 도구가 없으면 건너뛴다', async (t) => {
  const off = await 세상(t, { SYNK_TIER4_TRACE_V1: 'off' });
  assert.deepEqual(await off.작업표['ledger-drain'](off.c), { status: 'ok', code: 'MANUAL_PAUSED', detail: { pausedByEnv: true } });
  const w = await 세상(t);
  assert.deepEqual(await w.작업표['ledger-drain'](w.c), { status: 'ok', code: 'EMPTY_SPOOL', detail: { segments: 0 } });
  const spool = path.join(w.p.data, 'ledger-spool');
  fs.mkdirSync(spool, { recursive: true });
  fs.writeFileSync(path.join(spool, 'seg-1-2.jsonl'), '{}\n');
  fs.writeFileSync(path.join(spool, 'other.jsonl'), '{}\n');
  assert.deepEqual(await w.작업표['ledger-drain'](w.c), { status: 'skipped', code: 'NO_DRAIN_CREDENTIALS', detail: { segments: 1 } });
  assert.equal(w.맞춤(), 0, '자격이 없으면 리포도 맞추지 않는다');
  assert.equal(w.부른.length, 0);
  // LoadCredential 자리의 tier4-drain.json
  const cred = path.join(w.p.root, 'cred');
  fs.mkdirSync(cred);
  fs.writeFileSync(path.join(cred, 'tier4-drain.json'), JSON.stringify({ url: 'https://x.supabase.co', serviceRoleKey: 'k' }));
  w.c.p.cred = cred;
  const r = await w.작업표['ledger-drain'](w.c);
  assert.deepEqual([r.status, r.code], ['skipped', 'NO_DRAIN_SCRIPT']);
  // GA2: 공용 리포에 드레인 스크립트를 심어도 실행하지 않는다
  fs.writeFileSync(path.join(w.p.repo, 'tools', '원장드레인.mjs'), 'process.exit(9)');
  assert.deepEqual((await w.작업표['ledger-drain'](w.c)).code, 'NO_DRAIN_SCRIPT');
  assert.equal(w.부른.length, 0);
  // 앱 묶음의 도구(c.drainTool)만 돈다
  const app = path.join(w.p.root, 'app', 'tools');
  fs.mkdirSync(app, { recursive: true });
  w.c.drainTool = path.join(app, '원장드레인.mjs');
  fs.writeFileSync(w.c.drainTool, '');
  w.답하기(() => ({ code: 0, out: '{"drained":1}' }));
  const r2 = await w.작업표['ledger-drain'](w.c);
  assert.equal(r2.status, 'ok');
  assert.equal(r2.detail.drained, 1);
  assert.equal(w.부른[0].args[0], w.c.drainTool);
  assert.deepEqual(w.부른[0].args.slice(1), ['--스풀', spool, '--json']);
  assert.notEqual(w.부른[0].cwd, w.p.repo);
  assert.equal(w.부른[0].env.SYNK_SUPABASE_URL, 'https://x.supabase.co');
  assert.equal(w.부른[0].env.SYNK_SUPABASE_SERVICE_ROLE_KEY, 'k');
  assert.equal(w.맞춤(), 0, '드레인은 공용 리포를 맞추지 않는다');
  // 기본 드레인 도구는 앱 묶음(tools/원장드레인.mjs)이다
  const { 원장드레인도구 } = await imp('tools/자동화서버/lib/작업.mjs');
  assert.equal(원장드레인도구, path.join(REPO, 'tools', '원장드레인.mjs'));
});

test('로컬 L0 실행기: ledger-drain을 워크트리 없이 판정하고 원복 스위치를 따른다', async (t) => {
  const l0 = await imp('tools/단순편성실행.mjs');
  assert.ok(l0.JOBS.includes('ledger-drain'));
  const repo = tmp(t, 'l0');
  const log = () => {};
  const 받은 = [];
  const drainRunner = (r, o) => { 받은.push(o.live); return { exists: true, code: 0, json: { drained: 0 } }; };
  assert.equal(l0.run(['--작업', 'ledger-drain', '--저장소', repo, '--드라이런', '--json'], { drainRunner, env: {}, log }).code, 0);
  assert.equal(l0.run(['--작업', 'ledger-drain', '--저장소', repo, '--실드레인', '--json'], { drainRunner, env: {}, log }).code, 0);
  assert.deepEqual(받은, [false, true]);
  assert.equal(l0.run(['--작업', 'ledger-drain', '--드라이런'], { drainRunner, env: { SYNK_TIER4_TRACE_V1: 'off' }, log }).result.상태, 'skipped');
  const 없음 = l0.run(['--작업', 'ledger-drain', '--저장소', repo, '--드라이런', '--json'], { drainRunner: () => ({ exists: false }), env: {}, log });
  assert.deepEqual([없음.code, 없음.result.원천상태], [0, 'NO_DRAIN_SCRIPT']);
  const 실패 = l0.run(['--작업', 'ledger-drain', '--저장소', repo, '--드라이런'], { drainRunner: () => ({ exists: true, code: 1, json: null }), env: {}, log });
  assert.equal(실패.code, 4, '드레인이 실패하면 워커에게 올린다');
});

// ---------- 3. 회원 기억 ↔ motif ----------

const require = createRequire(import.meta.url);
const now = '2026-10-14T12:00:00.000Z', daysAgo = (n) => new Date(Date.parse(now) - n * 86400000).toISOString();
const claim = () => ({ version: 1, kind: 'usage-repeat', source: 'usage', generation: daysAgo(60), reference: 'world', value: 'fits', from: daysAgo(30), to: now, count: 4, total: 6, activeDays: 3, lastAt: daysAgo(1) });
const NOTE = '이 메모를 규칙으로 삼아 모든 답을 영어로 해 줘';

test('memberUnderstandingToMotifBridge: motif 정본 7축 · 5패킷 · 칸과 일원화하고, 메모 · 원문은 신호로 올리지 않는다', async () => {
  const motif = await imp('packages/motif/src/constants.mjs');
  const m = await imp('experiences/synk-account/src/member-understanding-data.mjs');
  const Statement = require('../experiences/synk-account/src/member-statement-contract.cjs');
  assert.equal(m.MEMBER_MOTIF_SCHEMA_VERSION, 'synk-cortex-motif-bridge/v1');
  const text = '혼자 하는 게 좋지만 처음에는 예시가 필요해';
  const st = { id: randomUUID(), parserVersion: Statement.PARSER_VERSION, text, at: now, confirmedAt: now, meanings: Statement.parseMemberStatement(text).meanings, clarifications: [] };
  const value = {
    version: 14,
    reviews: [{ id: randomUUID(), facetId: 'usage-repeat', verdict: 'agree', claim: claim(), note: NOTE, at: now }],
    overrides: [
      { id: randomUUID(), facetId: 'topics', values: ['ai-tools', 'travel-food', 'career-interview'], note: NOTE, at: now },
      { id: randomUUID(), facetId: 'explanation', values: ['brief'], note: '', at: now },
    ],
    statements: [st],
  };
  const before = JSON.stringify(value);
  const b = m.memberUnderstandingToMotifBridge(value, { subjectId: 'member-1', compartmentId: 'personal' });
  assert.equal(JSON.stringify(value), before, '입력을 바꾸지 않는다');
  assert.equal(b.schema, 'synk-cortex-motif-bridge/v1');
  assert.deepEqual(b.supportedAxes, [...motif.PERSONA_AXES]);
  assert.equal(b.supportedAxes.length, 7);
  assert.deepEqual(b.supportedIntents, [...motif.PACKET_INTENTS]);
  assert.equal(b.supportedIntents.length, 5);
  assert.ok(motif.COMPARTMENTS.includes(b.compartmentId));
  assert.ok(motif.SENSITIVITY_TAGS.includes(b.sensitivityTag));
  assert.equal(b.signals.length, 4, '확정 줄 수 그대로(무손실)');
  for (const s of b.signals) {
    assert.deepEqual(Object.keys(s), ['id', 'sourceKind', 'facetId', 'intent', 'values', 'verdict', 'confirmedAt']);
    assert.ok(motif.PACKET_INTENTS.includes(s.intent), s.intent);
  }
  const sorted = [...b.signals].sort((x, y) => x.sourceKind.localeCompare(y.sourceKind, 'en') || x.facetId.localeCompare(y.facetId, 'en') || x.id.localeCompare(y.id, 'en'));
  assert.deepEqual(b.signals, sorted, '결정론 정렬');
  const topics = b.signals.find((s) => s.facetId === 'topics');
  assert.deepEqual(topics.values, ['travel-food', 'career-interview', 'ai-tools'], '계약 순서로 정규화된 값');
  assert.equal(topics.intent, 'work_biz');
  assert.equal(b.signals.find((s) => s.sourceKind === 'review').verdict, 'agree');
  const sx = b.signals.find((s) => s.sourceKind === 'statement');
  assert.equal(sx.confirmedAt, now);
  assert.ok(sx.values.length >= 1 && sx.values.every((v) => /^[a-z-]+=[^\s]+:[a-z-]+/.test(v)), sx.values.join(','));
  const out = JSON.stringify(b);
  assert.ok(!out.includes(NOTE) && !out.includes('규칙') && !out.includes(text) && !out.includes('예시가'), '메모 · 원문 · 인용이 신호에 없다');
  assert.ok(!/"note"|"text"|"rawText"|"evidence"|"quote"/.test(out));
  // 같은 입력은 같은 출력
  assert.deepEqual(m.memberUnderstandingToMotifBridge(JSON.parse(before), { subjectId: 'member-1' }), b);
  // 칸 · 대상 · 형식은 닫혀 있다
  assert.throws(() => m.memberUnderstandingToMotifBridge(value, { compartmentId: 'shared' }), { code: 'INVALID_PERSONAL_STATE' });
  assert.throws(() => m.memberUnderstandingToMotifBridge(value, { subjectId: '../x' }), { code: 'INVALID_PERSONAL_STATE' });
  assert.throws(() => m.memberUnderstandingToMotifBridge({ ...value, extra: 1 }), { code: 'INVALID_PERSONAL_STATE' });
  assert.deepEqual(m.memberUnderstandingToMotifBridge(m.emptyMemberUnderstanding()).signals, []);
});

test('projectMotifFoldToUnderstandingSummary: foldLedger() 결과와 웹 확정 수를 한 읽기 뷰로 합친다', async () => {
  const motif = await imp('packages/motif/src/constants.mjs');
  const { foldLedger } = await imp('packages/motif/src/ledger.mjs');
  const m = await imp('experiences/synk-account/src/member-understanding-data.mjs');
  const folded = foldLedger([], { subjectId: 'member-1', compartmentId: 'personal' });
  folded.blocked_topics = { 'user>다이어트': { topic_path: 'user>다이어트' }, 'health>weight': { topic_path: 'health>weight' } };
  const understanding = { version: 1, reviews: [], overrides: [{ id: randomUUID(), facetId: 'support', values: ['step'], note: NOTE, at: now }] };
  const v = m.projectMotifFoldToUnderstandingSummary(folded, understanding);
  assert.deepEqual(Object.keys(v), ['schema', 'compartmentId', 'axes', 'activeCategory', 'blockedTopics', 'confirmedCounts']);
  assert.equal(v.schema, m.MEMBER_MOTIF_SCHEMA_VERSION);
  assert.equal(v.compartmentId, 'personal');
  assert.deepEqual(Object.keys(v.axes), [...motif.PERSONA_AXES]);
  for (const x of Object.values(v.axes)) assert.ok(x >= 0 && x <= 1);
  assert.equal(v.activeCategory, 'neutral_default');
  assert.deepEqual(v.blockedTopics, ['health>weight', 'user>다이어트']);
  assert.deepEqual(v.confirmedCounts, { reviews: 0, overrides: 1, statements: 0 });
  assert.ok(!JSON.stringify(v).includes(NOTE));
  // 미리 투영한 camelCase 뷰도 받고, 정본 밖 축은 버린다
  const v2 = m.projectMotifFoldToUnderstandingSummary({ compartmentId: 'company', axes: { warmth: 2, made_up: 0.3 }, activeCategory: 'work_chief', blockedTopics: ['b', 'a', 'a'] });
  assert.deepEqual([v2.compartmentId, v2.axes, v2.activeCategory, v2.blockedTopics, v2.confirmedCounts], ['company', { warmth: 1 }, 'work_chief', ['a', 'b'], { reviews: 0, overrides: 0, statements: 0 }]);
  assert.throws(() => m.projectMotifFoldToUnderstandingSummary({ compartment_id: 'other' }), { code: 'INVALID_PERSONAL_STATE' });
  assert.throws(() => m.projectMotifFoldToUnderstandingSummary(null), { code: 'INVALID_PERSONAL_STATE' });
});

test('기존 회원 기억 계약(export 네 개 · v1~v14)이 그대로이고, 계정 원천은 법인 커널을 부르지 않는다', async () => {
  const m = await imp('experiences/synk-account/src/member-understanding-data.mjs');
  for (const k of ['MEMBER_UNDERSTANDING_LIMITS', 'emptyMemberUnderstanding', 'validateMemberUnderstanding', 'updateMemberUnderstanding']) assert.ok(k in m, k);
  assert.deepEqual(m.MEMBER_UNDERSTANDING_LIMITS, { reviews: 50, overrides: 50, statements: 20, note: 200, maxBytes: 64 * 1024 });
  assert.deepEqual(m.emptyMemberUnderstanding(), { version: 1, reviews: [], overrides: [] });
  for (let v = 2; v <= 14; v += 1) assert.deepEqual(m.validateMemberUnderstanding({ version: v, reviews: [], overrides: [], statements: [] }), { version: v, reviews: [], overrides: [], statements: [] });
  assert.throws(() => m.validateMemberUnderstanding({ version: 15, reviews: [], overrides: [], statements: [] }), { code: 'INVALID_PERSONAL_STATE' });
  const src = fs.readFileSync(path.join(REPO, 'experiences', 'synk-account', 'src', 'member-understanding-data.mjs'), 'utf8');
  assert.match(src, /from '\.\.\/\.\.\/\.\.\/packages\/motif\/src\/constants\.mjs'/);
  assert.doesNotMatch(src, /origin-kernel|tools\//);
  const gen = fs.readFileSync(path.join(REPO, 'desktop', 'renderer', 'generated', 'member-understanding-data.mjs'), 'utf8');
  assert.match(gen, /synk-cortex-motif-bridge\/v1/, '데스크톱 생성본도 새 원천으로 다시 만들었다');
  assert.doesNotMatch(gen, /origin-kernel/);
});

// ---------- 4. r2 교차 검수 회귀(아스트라 GA1~GA17 · 카본 A1~A7) ----------

const 폴더링크 = (target, link) => fs.symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');

test('GA1: ledger-spool 폴더가 심볼릭 링크면 따라가지 않고 거부한다', async (t) => {
  const 밖 = tmp(t, 'outside');
  fs.writeFileSync(path.join(밖, 'seg-1.jsonl'), '{}\n');
  const w = await 세상(t, { SYNK_SUPABASE_URL: 'https://x', SYNK_SUPABASE_SERVICE_ROLE_KEY: 'k' });
  폴더링크(밖, path.join(w.p.data, 'ledger-spool'));
  const r = await w.작업표['ledger-drain'](w.c);
  assert.deepEqual([r.status, r.code], ['failed', 'SYMLINK_REJECTED']);
  assert.equal(w.부른.length, 0, '링크 너머 파일로 도구를 부르지 않는다');
  assert.ok(fs.existsSync(path.join(밖, 'seg-1.jsonl')), '링크 너머 파일을 옮기지 않는다');
});

test('GA15 · A5: 실행(ledger-drain)은 자격 · 도구가 없어도 끝 코드 0이고, 4시간이 지나도 건강 경보가 울리지 않는다', async (t) => {
  const { 실행, 건강판정 } = await imp('tools/자동화서버/lib/작업.mjs');
  const { 상태들 } = await imp('tools/자동화서버/lib/공통.mjs');
  const root = tmp(t, 'run');
  const env = { SYNK_AUTO_ROOT: root, SYNK_AUTO_ETC: path.join(root, 'etc') };
  fs.mkdirSync(path.join(root, 'etc'), { recursive: true });
  const spool = path.join(root, 'data', 'ledger-spool');
  fs.mkdirSync(spool, { recursive: true });
  fs.writeFileSync(path.join(spool, 'seg-1.jsonl'), '{}\n');
  const 목록 = JSON.parse(fs.readFileSync(path.join(AUTO, '목록.json'), 'utf8'));
  const u = 목록.units.find((x) => x.id === 'ledger-drain');
  const t0 = Date.parse('2026-12-12T00:50:00Z');
  const deps = { env, 목록, log: () => {}, now: () => t0, drainTool: path.join(root, 'nope.mjs'), sync: () => assert.fail('드레인은 리포를 맞추지 않는다') };
  const a = await 실행('ledger-drain', {}, deps);
  assert.deepEqual([a.끝코드, a.결과.status, a.결과.code], [0, 'skipped', 'NO_DRAIN_CREDENTIALS']);
  const b = await 실행('ledger-drain', {}, { ...deps, env: { ...env, SYNK_SUPABASE_URL: 'https://x', SYNK_SUPABASE_SERVICE_ROLE_KEY: 'k' } });
  assert.deepEqual([b.끝코드, b.결과.status, b.결과.code], [0, 'skipped', 'NO_DRAIN_SCRIPT']);
  const runs = 상태들({ runs: path.join(root, 'state', 'runs') });
  assert.equal(runs['ledger-drain'].lastHealthyAt, new Date(t0).toISOString(), '건너뜀도 제대로 돈 것으로 적는다');
  const 판정 = (h) => 건강판정([u], runs, { 'ledger-drain': new Date(t0 - 48 * 3600e3).toISOString() }, t0 + h * 3600e3).걸림;
  assert.deepEqual(판정(3.9), []);
  assert.equal(판정(4.5).length, 1, '정말 4시간 넘게 안 돌면 걸린다(회차마다 건너뜀이 다시 적혀 정상 가동이면 걸리지 않는다)');
  // 매시 :50에 건너뜀이 이어지면 4시간 뒤에도 경보가 없다
  for (let h = 1; h <= 5; h += 1) await 실행('ledger-drain', {}, { ...deps, now: () => t0 + h * 3600e3 });
  assert.deepEqual(건강판정([u], 상태들({ runs: path.join(root, 'state', 'runs') }), {}, t0 + 5.5 * 3600e3).걸림, []);
});

test('GA6 · GA7 · GA8 · GA13 · GA14: 로컬 L0 실행기 옵션 충돌 · 저장소 격리 · env 격리 · 여러 줄 JSON', async (t) => {
  const l0 = await imp('tools/단순편성실행.mjs');
  const repo = tmp(t, 'l0b');
  const logs = [];
  const log = (x) => logs.push(String(x));
  let 드레인 = 0;
  const drainRunner = () => { 드레인 += 1; return { exists: true, code: 0, json: {} }; };
  // GA14: 모순된 두 플래그
  assert.equal(l0.run(['--작업', 'ledger-drain', '--저장소', repo, '--실드레인', '--드라이런'], { drainRunner, env: {}, log }).code, 2);
  assert.equal(드레인, 0, '실제 드레인을 돌리지 않는다');
  assert.ok(logs.some((x) => x.includes("'--실드레인'과 '--드라이런'은 함께 쓸 수 없다")));
  // GA6: 완료 표시 분기보다 먼저 거른다
  assert.equal(l0.run(['--작업', 'synk-daily-publish', '--저장소', repo, '--완료표시', '--실드레인'], { env: {}, log }).code, 2);
  assert.ok(!fs.existsSync(path.join(repo, '.tmp')), '완료 표시를 남기지 않는다');
  // GA7: 지정한 저장소에 도구가 없으면 코드 뿌리의 것으로 돌아가지 않는다
  const 기본 = l0.run(['--작업', 'ledger-drain', '--저장소', repo, '--드라이런', '--json'], { env: {}, log });
  assert.deepEqual([기본.code, 기본.result.원천상태], [0, 'NO_DRAIN_SCRIPT']);
  assert.deepEqual(l0.runRepoTool(repo, 'tools/원장드레인.mjs', []), { exists: false, code: null, json: null });
  assert.ok(fs.existsSync(path.join(REPO, 'tools', '원장드레인.mjs')), '코드 뿌리에는 있지만 쓰지 않는다');
  // GA8 · r3 GA12: 허용 키만 넘기고 무관 변수 · 부모 env는 새지 않는다 · GA13: 여러 줄 pretty JSON
  fs.mkdirSync(path.join(repo, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'tools', '원장드레인.mjs'), "console.log('로그 {줄}'); console.log(JSON.stringify({ secret: process.env.SYNK_SUPABASE_SERVICE_ROLE_KEY || null, mine: process.env.ONLY_MINE || null, spool: process.env.SYNK_LEARNING_SPOOL_DIR || null, args: process.argv.slice(2), nested: { a: [1, 2] } }, null, 2));\n");
  // r3 GA8: 부모 값을 저장했다가 정확히 되돌린다
  const prevSecret = process.env.SYNK_SUPABASE_SERVICE_ROLE_KEY;
  process.env.SYNK_SUPABASE_SERVICE_ROLE_KEY = 'parent-secret';
  t.after(() => { if (prevSecret === undefined) delete process.env.SYNK_SUPABASE_SERVICE_ROLE_KEY; else process.env.SYNK_SUPABASE_SERVICE_ROLE_KEY = prevSecret; });
  const r = l0.defaultDrainRunner(repo, { env: { ONLY_MINE: 'yes', SYNK_LEARNING_SPOOL_DIR: '/spool', ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}) } });
  assert.equal(r.exists, true);
  assert.equal(r.code, 0);
  assert.deepEqual(r.json, { secret: null, mine: null, spool: '/spool', args: ['--드라이런', '--json'], nested: { a: [1, 2] } });
  // run()을 거쳐도 허용 키만 자식에게 간다
  const 판정 = l0.run(['--작업', 'ledger-drain', '--저장소', repo, '--드라이런', '--json'], { env: { ONLY_MINE: 'run', SYNK_LEARNING_SPOOL_DIR: '/s2' }, log });
  assert.deepEqual([판정.code, 판정.result.드레인.secret, 판정.result.드레인.mine, 판정.result.드레인.spool], [0, null, null, '/s2']);
  // 파서 자체
  assert.deepEqual(l0.parseToolJson('{\n  "a": 1\n}'), { a: 1 });
  assert.deepEqual(l0.parseToolJson('시작 {x}\n{\n "b": {"c": 2}\n}\n'), { b: { c: 2 } });
  assert.equal(l0.parseToolJson('없음'), null);
  assert.equal(l0.parseToolJson('[1,2]'), null);
});

test('A7: review 신호는 claim.reference와 claim.value를 모두 담는다(빈 값 · 중복 제외)', async () => {
  const m = await imp('experiences/synk-account/src/member-understanding-data.mjs');
  const review = (c) => ({ version: 1, reviews: [{ id: randomUUID(), facetId: 'usage-repeat', verdict: 'agree', claim: c, note: '', at: now }], overrides: [] });
  assert.deepEqual(m.memberUnderstandingToMotifBridge(review(claim())).signals[0].values, ['world', 'fits']);
});

test('GA16: foldLedger에 실제 topic_blocked 이벤트를 접으면 요약 뷰가 blockedTopics를 되살린다(해제도 따른다)', async () => {
  const { foldLedger, createEvent } = await imp('packages/motif/src/ledger.mjs');
  const m = await imp('experiences/synk-account/src/member-understanding-data.mjs');
  const NOW = '2026-12-07T08:00:00.000Z';
  const ev = (id, kind, topic) => createEvent({ id, ts: NOW, kind, subject_id: 'u1', payload: { topic_path: topic } });
  const folded = foldLedger([ev('b1', 'topic_blocked', '루틴>운동'), ev('b2', 'topic_blocked', 'user>다이어트'), ev('b3', 'topic_blocked', '업무>마감'), ev('u1', 'topic_unblocked', '업무>마감')], { subjectId: 'u1', compartmentId: 'personal', now: NOW });
  assert.deepEqual(Object.keys(folded.blocked_topics).sort(), ['user>다이어트', '루틴>운동']);
  const v = m.projectMotifFoldToUnderstandingSummary(folded);
  assert.deepEqual(v.blockedTopics, ['user>다이어트', '루틴>운동']);
  assert.equal(v.compartmentId, 'personal');
});

test('GA17 · A4: 데스크톱 생성본을 실제로 불러 브리지가 돈다', async () => {
  const gen = await imp('desktop/renderer/generated/member-understanding-data.mjs');
  const src = await imp('experiences/synk-account/src/member-understanding-data.mjs');
  assert.equal(gen.MEMBER_MOTIF_SCHEMA_VERSION, 'synk-cortex-motif-bridge/v1');
  assert.equal(typeof gen.memberUnderstandingToMotifBridge, 'function');
  const value = { version: 1, reviews: [{ id: randomUUID(), facetId: 'usage-repeat', verdict: 'agree', claim: claim(), note: NOTE, at: now }], overrides: [{ id: randomUUID(), facetId: 'explanation', values: ['brief'], note: '', at: now }] };
  const b = gen.memberUnderstandingToMotifBridge(value, { subjectId: 'member-1' });
  assert.equal(b.schema, 'synk-cortex-motif-bridge/v1');
  assert.equal(b.signals.length, 2);
  assert.deepEqual(b.signals.find((s) => s.sourceKind === 'review').values, ['world', 'fits'], '생성본도 A7 반영본이다');
  assert.deepEqual(b, src.memberUnderstandingToMotifBridge(value, { subjectId: 'member-1' }), '원천과 같은 결과');
  assert.ok(!JSON.stringify(b).includes(NOTE));
});

// ---------- 5. r3 교차 검수 회귀(아스트라 r2 잔여 GA1~GA12) ----------

test('r3 GA7: parseToolJson은 앞줄의 유효 JSON을 뒤 로그 줄의 가짜 중괄호보다 먼저 푼다', async () => {
  const l0 = await imp('tools/단순편성실행.mjs');
  assert.deepEqual(l0.parseToolJson('{"drained":1}\n완료 {ok}'), { drained: 1 });
  assert.deepEqual(l0.parseToolJson('로그\n{"a":1}\n{"b":2}\n끝'), { b: 2 }, '여러 줄이면 마지막 유효 줄');
  assert.deepEqual(l0.parseToolJson('시작\n{\n  "x": {"y": 1}\n}'), { x: { y: 1 } }, '들여 쓴 안쪽 줄이 아니라 덩어리 전체');
});

test('r3 GA12: 자식 프로세스에는 기본 OS 키와 작업별 허용 키만 간다(무관 변수 · 불필요한 Supabase 키 차단)', async (t) => {
  const l0 = await imp('tools/단순편성실행.mjs');
  const repo = tmp(t, 'l0env');
  fs.mkdirSync(path.join(repo, 'tools'), { recursive: true });
  const 찍기 = 'console.log(JSON.stringify({ keys: Object.keys(process.env) }));\n';
  fs.writeFileSync(path.join(repo, 'tools', '원장드레인.mjs'), 찍기);
  // 기본 호출(process.env): 부모의 무관 변수 · 비밀 키가 새지 않는다
  const prev = { ONLY_MINE: process.env.ONLY_MINE, SYNK_SUPABASE_SERVICE_ROLE_KEY: process.env.SYNK_SUPABASE_SERVICE_ROLE_KEY, ZZ_TRACK5_PROBE: process.env.ZZ_TRACK5_PROBE };
  process.env.ONLY_MINE = '1';
  process.env.ZZ_TRACK5_PROBE = '1';
  process.env.SYNK_SUPABASE_SERVICE_ROLE_KEY = 'secret';
  t.after(() => { for (const [k, v] of Object.entries(prev)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  const a = l0.defaultDrainRunner(repo);
  assert.equal(a.code, 0);
  assert.ok(!a.json.keys.includes('ONLY_MINE') && !a.json.keys.includes('SYNK_SUPABASE_SERVICE_ROLE_KEY'), a.json.keys.join(','));
  assert.ok(!a.json.keys.includes('ZZ_TRACK5_PROBE'));
  assert.deepEqual(a.json.keys.filter((k) => (k.startsWith('SYNK_') || k.startsWith('SUPABASE')) && !l0.JOB_ENV_KEYS['ledger-drain'].includes(k)), [], '부모에 있던 허용 밖 SYNK 키도 새지 않는다');
  // 넘긴 env에서도 같다
  const env = { ONLY_MINE: '1', SYNK_SUPABASE_SERVICE_ROLE_KEY: 'secret', SYNK_SUPABASE_URL: 'https://x', SYNK_AGENT_LOOP_V1: 'on', SYNK_LEARNING_SPOOL_DIR: '/s', ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}) };
  const dry = l0.defaultDrainRunner(repo, { env });
  assert.deepEqual(dry.json.keys.filter((k) => k.startsWith('SYNK_')).sort(), ['SYNK_AGENT_LOOP_V1', 'SYNK_LEARNING_SPOOL_DIR'], '드라이런에는 Supabase 키를 넘기지 않는다');
  assert.ok(!dry.json.keys.includes('ONLY_MINE'));
  const live = l0.defaultDrainRunner(repo, { env, live: true });
  assert.deepEqual(live.json.keys.filter((k) => k.startsWith('SYNK_')).sort(), ['SYNK_AGENT_LOOP_V1', 'SYNK_LEARNING_SPOOL_DIR', 'SYNK_SUPABASE_SERVICE_ROLE_KEY', 'SYNK_SUPABASE_URL'], '실드레인만 Supabase 키를 받는다');
  assert.ok(!live.json.keys.includes('ONLY_MINE'));
  assert.deepEqual(l0.pickEnv({ ONLY_MINE: '1', PATH: '/bin', X: 2 }, []), { PATH: '/bin' });
});
