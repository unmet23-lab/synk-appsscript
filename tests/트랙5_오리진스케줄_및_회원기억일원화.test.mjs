// 트랙 5(2026-12-12): 자동화 서버 무비용 Node 단위 3종(origin-autonomy · frontier-radar · ledger-drain) 배선과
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
const NEW = ['origin-autonomy', 'frontier-radar', 'ledger-drain'];

// ---------- 1. 단위 · 격리 ----------

test('목록.json 17단위와 systemd 파일이 같고, 새 단위 3종은 무자격 · 격리 설정을 갖춘다', async () => {
  const r = spawnSync(process.execPath, [path.join(AUTO, '단위만들기.mjs'), '--검사'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /단위 \d+개 같음/); // 몇 개인지는 예약을 더하고 뺄 때마다 바뀐다
  const 목록 = JSON.parse(fs.readFileSync(path.join(AUTO, '목록.json'), 'utf8'));
  assert.equal(목록.units.length, 17);
  assert.match(목록.about, /17개 단위/);
  const { 단위들, 쓰기자리 } = await imp('tools/자동화서버/단위만들기.mjs');
  const files = 단위들();
  const 기대 = {
    'origin-autonomy': ['*-*-* 06,18:00:00 Asia/Seoul', 24, ['repo', 'data/autonomy', 'exports/autonomy']],
    'frontier-radar': ['*-*-* 06:15:00 Asia/Seoul', 36, ['repo', 'data/frontier', 'exports/frontier']],
    'ledger-drain': ['*:50:00 Asia/Seoul', 4, ['data/ledger-spool', 'data/ledger-spool-agent', 'data/ledger-spool-mail']],
  };
  // GA1: 셋은 서로의 data 칸을 읽지 못한다
  const 막음 = {
    'origin-autonomy': 'InaccessiblePaths=-/srv/synk-auto/data/frontier -/srv/synk-auto/data/ledger-spool',
    'frontier-radar': 'InaccessiblePaths=-/srv/synk-auto/data/autonomy -/srv/synk-auto/data/ledger-spool',
    'ledger-drain': 'InaccessiblePaths=-/srv/synk-auto/data/autonomy -/srv/synk-auto/data/frontier',
  };
  // 12-23 유호님 「여섯 개 꺼 줘」: 읽는 곳이 없던 둘은 서비스만 남기고 타이머를 만들지 않는다
  const 멈춤 = new Set(['origin-autonomy', 'frontier-radar']);
  for (const id of NEW) {
    const u = 목록.units.find((x) => x.id === id);
    assert.ok(u, id);
    assert.deepEqual([u.unit, u.user, u.calendar, u.timeoutMin, u.memoryMax, u.credentials, u.maxAgeHours, u.replaces, u.paused === true], [`synk-auto-${id}`, 'synk-auto', [기대[id][0]], 10, '512M', id === 'ledger-drain' ? ['tier4-drain.json'] : [], 기대[id][1], [], 멈춤.has(id)], id);
    assert.deepEqual(쓰기자리[id], 기대[id][2]);
    const s = files[`${u.unit}.service`], tm = files[`${u.unit}.timer`];
    assert.ok(s, `${id} 서비스`);
    assert.equal(Boolean(tm), !멈춤.has(id), `${id} 타이머`);
    assert.equal(fs.readFileSync(path.join(AUTO, 'systemd', `${u.unit}.service`), 'utf8'), s);
    assert.equal(fs.existsSync(path.join(AUTO, 'systemd', `${u.unit}.timer`)), Boolean(tm), `${id} 타이머 파일`);
    if (tm) assert.equal(fs.readFileSync(path.join(AUTO, 'systemd', `${u.unit}.timer`), 'utf8'), tm);
    for (const k of ['ProtectHome=yes', 'NoNewPrivileges=yes', 'CapabilityBoundingSet=', 'PrivateTmp=yes', 'ProtectSystem=strict', 'User=synk-auto', 'InaccessiblePaths=-/etc/synk-auto/secrets', 'ProtectKernelTunables=yes']) assert.ok(s.includes(`\n${k}\n`), `${id} ${k}`);
    assert.match(s, /^UnsetEnvironment=.*\bANTHROPIC_API_KEY\b.*\bSYNK_ALLOW_PAID_API\b/m);
    // 트랙 3(12-12): 드레인만 자기 자격 한 파일(tier4-drain.json)을 싣는다 — 다른 둘은 자격이 없다
    if (id === 'ledger-drain') assert.deepEqual([...s.matchAll(/^LoadCredential=(.+)$/gm)].map((m) => m[1]), ['tier4-drain.json:/etc/synk-auto/secrets/tier4-drain.json']);
    else assert.doesNotMatch(s, /^LoadCredential=/m, '자격 파일을 싣지 않는다');
    // CA2: 메일 스풀 칸은 필수 쓰기 줄에서 빼고 '-' 선택 쓰기 줄로 연다
    const 필수 = 기대[id][2].filter((x) => x !== 'data/ledger-spool-mail');
    assert.match(s, new RegExp(`^ReadWritePaths=/srv/synk-auto/state ${필수.map((x) => `/srv/synk-auto/${x}`).join(' ')}$`, 'm'));
    assert.equal(/^ReadWritePaths=-\/srv\/synk-auto\/data\/ledger-spool-mail$/m.test(s), 기대[id][2].includes('data/ledger-spool-mail'), id);
    assert.doesNotMatch(s.replaceAll('/srv/synk-auto/data/ledger-spool-mail', ''), /mail/);
    assert.ok(s.includes(`\n${막음[id]}\n`), `${id} 서로 막기`);
    if (tm) assert.match(tm, new RegExp(`^OnCalendar=${기대[id][0].replace(/[*]/g, '\\*')}$`, 'm'));
    assert.ok(!s.includes('\r') && !(tm || '').includes('\r'), 'LF');
  }
  // GA2: 드레인 서비스는 쓰기 가능한 공용 리포를 열지 않는다
  const drain = files['synk-auto-ledger-drain.service'];
  assert.equal(drain.match(/^ReadWritePaths=\/srv.*$/m)[0], 'ReadWritePaths=/srv/synk-auto/state /srv/synk-auto/data/ledger-spool /srv/synk-auto/data/ledger-spool-agent');
  assert.match(drain, /^ReadWritePaths=-\/srv\/synk-auto\/data\/ledger-spool-mail$/m);
  assert.doesNotMatch(drain, /\/srv\/synk-auto\/repo/);
  // 외부 생산자 칸은 드레인 외 모든 단위에서 가린다.
  const blocked = 'InaccessiblePaths=-/srv/synk-auto/data/ledger-spool-ops -/srv/synk-auto/data/ledger-spool-argon -/srv/synk-auto/data/ledger-spool-collect';
  for (const u of 목록.units.filter((x) => !NEW.includes(x.id))) {
    const service = files[`${u.unit}.service`];
    assert.ok(service.includes('\n' + blocked + '\n'), u.id);
    assert.doesNotMatch(service.replace(blocked, ''), /data\/(autonomy|frontier|ledger-spool(?!-agent|-mail))/, u.id);
  }
});

test('서버준비.sh는 새 칸 5줄을 tmpfiles에 두고(226/NAMESPACE 방지), 내보내기읽기.py는 autonomy · frontier의 날짜 · latest 파일만 낸다', () => {
  const sh = fs.readFileSync(path.join(AUTO, '서버준비.sh'), 'utf8');
  for (const line of ['d $ROOT/data/autonomy 0750 $BASE $BASE -', 'd $ROOT/data/frontier 0750 $BASE $BASE -', 'd $ROOT/data/ledger-spool 0750 $BASE $BASE -', 'd $ROOT/exports/autonomy 2750 $BASE $EXPORT_GROUP 60d', 'd $ROOT/exports/frontier 2750 $BASE $EXPORT_GROUP 60d']) assert.ok(sh.includes(`\n${line}\n`), line);
  assert.ok(!sh.includes('\r'), '서버준비.sh는 LF');
  const py = ['python3', 'python'].find((x) => spawnSync(x, ['--version']).status === 0);
  const src = fs.readFileSync(path.join(AUTO, 'bin', '내보내기읽기.py'), 'utf8');
  assert.match(src, /'autonomy': 1, 'frontier': 1, 'telemetry': 1\}/);
  assert.match(src, /'autonomy': qa_name, 'frontier': qa_name,\s+'telemetry': lambda name: name == 'synk-auto-1-wal\.json'\}/);
  if (!py) return;
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'track5-exp-'));
  try {
    for (const k of ['autonomy', 'frontier']) {
      fs.mkdirSync(path.join(d, k), { recursive: true });
      for (const n of ['latest.json', '2026-12-12.json', 'input.json', 'secret.txt']) fs.writeFileSync(path.join(d, k, n), '{}');
    }
    const r = spawnSync(py, ['-I', path.join(AUTO, 'bin', '내보내기읽기.py')], { input: '{"mode":"list"}', encoding: 'utf8', env: { ...process.env, SYNK_AUTO_EXPORTS_DIR: d } });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout).entries.map((e) => e.rel).sort(), ['autonomy/2026-12-12.json', 'autonomy/latest.json', 'frontier/2026-12-12.json', 'frontier/latest.json']);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('설치 묶음만으로 새 작업 셋이 작업표에 올라 있고, 핸들러는 tools/자동화서버 · tools/lib 밖을 정적으로 부르지 않는다', async () => {
  const { 작업표 } = await imp('tools/자동화서버/lib/작업.mjs');
  for (const id of NEW) assert.equal(typeof 작업표[id], 'function', id);
  assert.equal(Object.keys(작업표).length, 16);
  for (const file of ['lib/작업.mjs', ...NEW.map((id) => 'jobs/' + id + '.mjs')]) {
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

async function 세상(t, env = {}, { 도구들 = true, drainTool = null, now = '2026-12-12T00:30:00Z' } = {}) {
  const { 맥락, 작업표 } = await imp('tools/자동화서버/lib/작업.mjs');
  const d = tmp(t, 'srv');
  const p = { root: d, etc: path.join(d, 'etc'), state: path.join(d, 'state'), runs: path.join(d, 'state', 'runs'), history: path.join(d, 'state', 'history.jsonl'), repo: path.join(d, 'repo'), data: path.join(d, 'data'), exports: path.join(d, 'exports'), cred: null };
  for (const x of [p.etc, p.state, p.repo, p.data, p.exports]) fs.mkdirSync(x, { recursive: true });
  if (도구들) {
    fs.mkdirSync(path.join(p.repo, 'tools'), { recursive: true });
    for (const n of ['오리진자율엔진.mjs', '기술흡수관문.mjs']) fs.writeFileSync(path.join(p.repo, 'tools', n), '');
  }
  let 지금 = Date.parse(now);
  const 부른 = [];
  let 답 = () => ({ code: 0, out: '{}', err: '' });
  let 맞춤 = 0;
  const c = 맥락({
    p, env, log: () => {}, now: () => 지금, drainTool,
    sync: () => { 맞춤 += 1; return { ok: true, head: 'abc1234' }; },
    run: async (cmd, args, o) => { 부른.push({ args, env: o.env, cwd: o.cwd }); return { ms: 1, timedOut: false, ...답(args) }; },
  });
  return { c, p, 작업표, 부른, 맞춤: () => 맞춤, 답하기: (f) => { 답 = f; }, 시각: (iso) => { 지금 = Date.parse(iso); } };
}

test('origin-autonomy: SYNK_ORIGIN_AUTONOMY_V3=off면 리포도 도구도 건드리지 않고 manual_paused로 끝난다', async (t) => {
  const w = await 세상(t, { SYNK_ORIGIN_AUTONOMY_V3: ' OFF ' });
  const r = await w.작업표['origin-autonomy'](w.c);
  assert.deepEqual(r, { status: 'ok', code: 'MANUAL_PAUSED', detail: { pausedByEnv: true, mode: 'manual_paused' } });
  assert.equal(w.부른.length, 0);
  assert.equal(w.맞춤(), 0);
});

test('origin-autonomy: 입력이 없으면 상태만, 있으면 돌리기 --입력으로 부르고 판정을 exports/autonomy에 날짜 · latest로 원자 저장한다', async (t) => {
  const w = await 세상(t);
  w.답하기(() => ({ code: 0, out: JSON.stringify({ mode: 'autonomous', day: '2026-12-12', caps: { build: { used: 0, cap: 5 } } }) }));
  const r1 = await w.작업표['origin-autonomy'](w.c);
  assert.equal(r1.status, 'ok');
  assert.equal(w.맞춤(), 1);
  assert.deepEqual(w.부른[0].args.slice(1), ['상태', '--json']);
  assert.equal(w.부른[0].args[0], path.join(w.p.repo, 'tools', '오리진자율엔진.mjs'));
  assert.equal(w.부른[0].env.SYNK_ORIGIN_AUTONOMY_LEDGER, path.join(w.p.data, 'autonomy', '자율엔진_원장.json'), '원장은 data 칸에 둔다');
  const latest = JSON.parse(fs.readFileSync(path.join(w.p.exports, 'autonomy', 'latest.json'), 'utf8'));
  assert.equal(latest.result.mode, 'autonomous');
  assert.deepEqual(fs.readdirSync(path.join(w.p.exports, 'autonomy')).sort(), ['2026-12-12.json', 'latest.json']);
  fs.mkdirSync(path.join(w.p.data, 'autonomy'), { recursive: true });
  fs.writeFileSync(path.join(w.p.data, 'autonomy', 'input.json'), '{"metrics":{}}');
  w.답하기(() => ({ code: 0, out: JSON.stringify({ mode: 'manual_paused', day: '2026-12-12', decisions: [] }) }));
  const r2 = await w.작업표['origin-autonomy'](w.c);
  assert.deepEqual([w.부른[1].args[1], w.부른[1].args[2], w.부른[1].args[4]], ['돌리기', '--입력', '--json']);
  assert.equal(path.dirname(w.부른[1].args[3]), path.join(w.p.data, 'autonomy', 'processing'), '선점한 processing/ 파일만 엔진에 넘긴다');
  assert.equal(r2.code, 'MANUAL_PAUSED', '도구가 manual_paused를 내도 그대로 적는다');
  w.답하기(() => ({ code: 1, out: '', err: 'boom' }));
  assert.equal((await w.작업표['origin-autonomy'](w.c)).status, 'failed');
});

test('frontier-radar: 후보가 없으면 조용히 NO_CANDIDATES, 후보 하나면 관문을 불러 요약을 exports/frontier에 남긴다(링크 · 다른 확장자는 무시)', async (t) => {
  const w = await 세상(t);
  const r0 = await w.작업표['frontier-radar'](w.c);
  assert.deepEqual(r0, { status: 'ok', code: 'NO_CANDIDATES', detail: { count: 0 } });
  assert.equal(w.부른.length, 0);
  assert.equal(fs.existsSync(path.join(w.p.exports, 'frontier')), false);
  const 후보방 = path.join(w.p.data, 'frontier', 'candidates');
  fs.mkdirSync(후보방, { recursive: true });
  fs.writeFileSync(path.join(후보방, 'a.json'), '{"candidate":{}}');
  fs.writeFileSync(path.join(후보방, 'note.txt'), 'x');
  w.답하기(() => ({ code: 3, out: JSON.stringify({ status: 'REJECTED_WITH_REOPEN', reason: 'GOLDEN_SET_TOO_SMALL', assimilation_id: 'as-1' }) }));
  const r1 = await w.작업표['frontier-radar'](w.c);
  assert.equal(r1.status, 'ok');
  assert.equal(r1.detail.count, 1);
  assert.equal(w.부른.length, 1);
  assert.equal(w.부른[0].args[0], path.join(w.p.repo, 'tools', '기술흡수관문.mjs'));
  assert.equal(path.dirname(w.부른[0].args[1]), path.join(w.p.data, 'frontier', 'processing'), '선점한 processing/ 파일만 관문에 넘긴다');
  assert.ok(w.부른[0].args.includes('--json'));
  const latest = JSON.parse(fs.readFileSync(path.join(w.p.exports, 'frontier', 'latest.json'), 'utf8'));
  assert.match(latest.verdicts[0].archived, /^done\/a-\d{8}T\d{6}Z-[0-9a-f]{8}\.json$/);
  assert.deepEqual({ ...latest.verdicts[0], archived: null }, { file: 'a.json', exit: 3, status: 'REJECTED_WITH_REOPEN', reason: 'GOLDEN_SET_TOO_SMALL', assimilation_id: 'as-1', archived: null });
  assert.ok(fs.existsSync(path.join(w.p.exports, 'frontier', '2026-12-12.json')));
  assert.deepEqual([latest.totalFound, latest.processed, latest.remaining, latest.truncated], [1, 1, 0, false]);
  assert.ok(fs.existsSync(path.join(w.p.data, 'frontier', latest.verdicts[0].archived)), '판정이 난 후보는 done/으로 옮긴다');
  assert.deepEqual(fs.readdirSync(path.join(w.p.data, 'frontier', 'processing')), [], 'processing/에 남지 않는다');
  assert.equal(fs.existsSync(path.join(후보방, 'a.json')), false);
});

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

test('로컬 L0 실행기: origin-autonomy · ledger-drain을 워크트리 없이 판정하고 원복 스위치를 따른다', async (t) => {
  const l0 = await imp('tools/단순편성실행.mjs');
  assert.ok(l0.JOBS.includes('origin-autonomy') && l0.JOBS.includes('ledger-drain'));
  assert.ok(!l0.MARKABLE_JOBS.includes('origin-autonomy'));
  const repo = tmp(t, 'l0');
  const logs = [];
  const log = (x) => logs.push(x);
  let 부름 = 0;
  const autonomyRunner = () => { 부름 += 1; return { exists: true, code: 0, json: { mode: 'autonomous', caps: { build: { used: 1, cap: 5 } } } }; };
  const a = l0.run(['--작업', 'origin-autonomy', '--저장소', repo, '--드라이런', '--json'], { autonomyRunner, env: {}, log });
  assert.equal(a.code, 0);
  assert.equal(a.result.모드, 'autonomous');
  const off = l0.run(['--작업', 'origin-autonomy', '--저장소', repo, '--드라이런', '--json'], { autonomyRunner, env: { SYNK_ORIGIN_AUTONOMY_V3: 'off' }, log });
  assert.equal(off.result.모드, 'manual_paused');
  assert.equal(부름, 1, 'off면 엔진을 부르지 않는다');
  const 받은 = [];
  const drainRunner = (r, o) => { 받은.push(o.live); return { exists: true, code: 0, json: { drained: 0 } }; };
  assert.equal(l0.run(['--작업', 'ledger-drain', '--저장소', repo, '--드라이런', '--json'], { drainRunner, env: {}, log }).code, 0);
  assert.equal(l0.run(['--작업', 'ledger-drain', '--저장소', repo, '--실드레인', '--json'], { drainRunner, env: {}, log }).code, 0);
  assert.deepEqual(받은, [false, true]);
  assert.equal(l0.run(['--작업', 'ledger-drain', '--드라이런'], { drainRunner, env: { SYNK_TIER4_TRACE_V1: 'off' }, log }).result.상태, 'skipped');
  const 없음 = l0.run(['--작업', 'ledger-drain', '--저장소', repo, '--드라이런', '--json'], { drainRunner: () => ({ exists: false }), env: {}, log });
  assert.deepEqual([없음.code, 없음.result.원천상태], [0, 'NO_DRAIN_SCRIPT']);
  assert.equal(l0.run(['--작업', 'origin-autonomy', '--실드레인'], { autonomyRunner, env: {}, log }).code, 2);
  const 실패 = l0.run(['--작업', 'origin-autonomy', '--저장소', repo, '--드라이런'], { autonomyRunner: () => ({ exists: true, code: 1, json: null }), env: {}, log });
  assert.equal(실패.code, 4, '엔진이 실패하면 워커에게 올린다');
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

const 원이름 = (n) => n.replace(/-\d{8}T\d{6}Z-[0-9a-f]{8}\.json$/, '.json');
const 폴더링크 = (target, link) => fs.symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');

test('GA1: candidates · data/autonomy · ledger-spool 폴더가 심볼릭 링크면 따라가지 않고 거부한다', async (t) => {
  const 밖 = tmp(t, 'outside');
  fs.writeFileSync(path.join(밖, 'stolen.json'), '{"candidate":{}}');
  fs.writeFileSync(path.join(밖, 'seg-1.jsonl'), '{}\n');
  fs.writeFileSync(path.join(밖, 'input.json'), '{}');
  const w = await 세상(t, { SYNK_SUPABASE_URL: 'https://x', SYNK_SUPABASE_SERVICE_ROLE_KEY: 'k' });
  fs.mkdirSync(path.join(w.p.data, 'frontier'), { recursive: true });
  폴더링크(밖, path.join(w.p.data, 'frontier', 'candidates'));
  폴더링크(밖, path.join(w.p.data, 'autonomy'));
  폴더링크(밖, path.join(w.p.data, 'ledger-spool'));
  for (const id of NEW) {
    const r = await w.작업표[id](w.c);
    assert.deepEqual([r.status, r.code], ['failed', 'SYMLINK_REJECTED'], id);
  }
  assert.equal(w.부른.length, 0, '링크 너머 파일로 도구를 부르지 않는다');
  assert.ok(fs.existsSync(path.join(밖, 'stolen.json')) && fs.existsSync(path.join(밖, 'input.json')), '링크 너머 파일을 옮기지 않는다');
  // data/frontier 자체가 링크인 경우(부모 링크)도 막는다
  const w2 = await 세상(t);
  fs.mkdirSync(path.join(밖, 'candidates'));
  fs.writeFileSync(path.join(밖, 'candidates', 'x.json'), '{}');
  폴더링크(밖, path.join(w2.p.data, 'frontier'));
  assert.equal((await w2.작업표['frontier-radar'](w2.c)).code, 'SYMLINK_REJECTED');
  assert.equal(w2.부른.length, 0);
});

test('GA3 · A3: 후보 25건이면 1회차 20건을 판정해 done/으로 옮기고 2회차에 남은 5건을 모두 처리한다', async (t) => {
  const w = await 세상(t);
  const 후보방 = path.join(w.p.data, 'frontier', 'candidates');
  fs.mkdirSync(후보방, { recursive: true });
  const 이름 = Array.from({ length: 25 }, (_, i) => `c${String(i).padStart(2, '0')}.json`);
  for (const n of 이름) fs.writeFileSync(path.join(후보방, n), '{}');
  w.답하기(() => ({ code: 3, out: JSON.stringify({ status: 'REJECTED_WITH_REOPEN', reason: 'R' }) }));
  const r1 = await w.작업표['frontier-radar'](w.c);
  assert.deepEqual([r1.status, r1.code, r1.detail.totalFound, r1.detail.processed, r1.detail.remaining, r1.detail.truncated], ['ok', null, 25, 20, 5, true]);
  const l1 = JSON.parse(fs.readFileSync(path.join(w.p.exports, 'frontier', 'latest.json'), 'utf8'));
  assert.deepEqual([l1.totalFound, l1.totalPending, l1.processed, l1.remaining, l1.truncated], [25, 25, 20, 5, true]);
  assert.deepEqual(fs.readdirSync(후보방).sort(), 이름.slice(20));
  const r2 = await w.작업표['frontier-radar'](w.c);
  assert.deepEqual([r2.detail.totalFound, r2.detail.processed, r2.detail.remaining, r2.detail.truncated], [5, 5, 0, false]);
  assert.deepEqual(fs.readdirSync(후보방), []);
  assert.deepEqual(fs.readdirSync(path.join(w.p.data, 'frontier', 'done')).map(원이름).sort(), 이름);
  assert.equal(w.부른.length, 25, '같은 후보를 두 번 판정하지 않는다');
  const r3 = await w.작업표['frontier-radar'](w.c);
  assert.equal(r3.code, 'NO_CANDIDATES');
});

test('processing에서 이어받은 후보가 다시 실패해도 원래 이름으로 오류 횟수를 누적한다', async (t) => {
  const w = await 세상(t);
  const dir = path.join(w.p.data, 'frontier');
  fs.mkdirSync(path.join(dir, 'processing'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'candidates'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'processing', 'left-20261211T000000Z-0123abcd.json'), '{}');
  const history = path.join(dir, 'errors.json');
  fs.writeFileSync(history, JSON.stringify({ 'left.json': { count: 1 } }));
  w.답하기(() => ({ code: 1, out: '', err: 'boom' }));
  await w.작업표['frontier-radar'](w.c);
  assert.equal(JSON.parse(fs.readFileSync(history, 'utf8'))['left.json'].count, 2);
  await w.작업표['frontier-radar'](w.c);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'failed')).map(원이름), ['left.json']);
});

test('GA3: 앞쪽 오류 후보가 뒤 후보를 영구히 막지 않고, 3번 실패하면 failed/로 옮긴다', async (t) => {
  const w = await 세상(t);
  const 후보방 = path.join(w.p.data, 'frontier', 'candidates');
  fs.mkdirSync(후보방, { recursive: true });
  for (let i = 0; i < 22; i += 1) fs.writeFileSync(path.join(후보방, `c${String(i).padStart(2, '0')}.json`), '{}');
  // 앞 20건은 늘 실패, 나머지는 통과
  w.답하기((args) => (Number(path.basename(args[1]).slice(1, 3)) < 20 ? { code: 1, out: '', err: 'boom' } : { code: 0, out: '{"status":"PASS"}' }));
  const r1 = await w.작업표['frontier-radar'](w.c);
  assert.deepEqual([r1.status, r1.code], ['failed', 'ALL_CANDIDATES_FAILED']);
  const r2 = await w.작업표['frontier-radar'](w.c);
  assert.deepEqual([r2.status, r2.code, r2.detail.errors, r2.detail.processed], ['ok', 'PARTIAL_ERRORS', 18, 20], '오류 이력이 없는 c20 · c21이 먼저 뽑힌다');
  assert.ok(fs.readdirSync(path.join(w.p.data, 'frontier', 'done')).map(원이름).includes('c21.json'));
  const 이력 = JSON.parse(fs.readFileSync(path.join(w.p.data, 'frontier', 'errors.json'), 'utf8'));
  assert.equal(이력['c00.json'].count, 2);
  assert.equal(이력['c19.json'].count, 1, 'c18 · c19는 2회차에 밀려 아직 1번');
  for (let i = 0; i < 3; i += 1) await w.작업표['frontier-radar'](w.c);
  assert.deepEqual(fs.readdirSync(후보방), [], '3번 실패한 후보는 모두 failed/로 갔다');
  assert.equal(fs.readdirSync(path.join(w.p.data, 'frontier', 'failed')).length, 20);
});

test('GA4 · GA10: 관문이 끝 코드 0으로 {}를 내면 ERROR로 세고, 일부만 실패하면 PARTIAL_ERRORS다', async (t) => {
  const w = await 세상(t);
  const 후보방 = path.join(w.p.data, 'frontier', 'candidates');
  fs.mkdirSync(후보방, { recursive: true });
  fs.writeFileSync(path.join(후보방, 'a.json'), '{}');
  w.답하기(() => ({ code: 0, out: '{}' }));
  const r = await w.작업표['frontier-radar'](w.c);
  assert.deepEqual([r.status, r.code, r.detail.errors], ['failed', 'ALL_CANDIDATES_FAILED', 1]);
  const latest = JSON.parse(fs.readFileSync(path.join(w.p.exports, 'frontier', 'latest.json'), 'utf8'));
  assert.deepEqual(latest.verdicts[0], { file: 'a.json', exit: 0, status: 'ERROR', reason: 'NO_VERDICT', errorCode: 'NO_VERDICT', archived: 'candidates/a.json' });
  assert.equal(latest.errors, 1);
  assert.ok(fs.existsSync(path.join(후보방, 'a.json')), '오류 후보는 다시 시도하게 남는다');
  fs.writeFileSync(path.join(후보방, 'b.json'), '{}');
  w.답하기((args) => (path.basename(args[1]).startsWith('a-') ? { code: 3, out: '{"status":"  "}' } : { code: 3, out: '{"decision":"HOLD"}' }));
  const r2 = await w.작업표['frontier-radar'](w.c);
  assert.deepEqual([r2.status, r2.code, r2.detail.errors, r2.detail.count], ['ok', 'PARTIAL_ERRORS', 1, 2]);
  const l2 = JSON.parse(fs.readFileSync(path.join(w.p.exports, 'frontier', 'latest.json'), 'utf8'));
  assert.equal(l2.verdicts.find((v) => v.file === 'b.json').status, 'HOLD', 'decision 키도 판정으로 받는다');
});

test('GA11: 후보가 없으면 리포를 맞추지 않고, GA9: 도구가 없으면 조용히 건너뛴다', async (t) => {
  const w = await 세상(t, {}, { 도구들: false });
  assert.equal((await w.작업표['frontier-radar'](w.c)).code, 'NO_CANDIDATES');
  assert.equal(w.맞춤(), 0);
  fs.mkdirSync(path.join(w.p.data, 'frontier', 'candidates'), { recursive: true });
  fs.writeFileSync(path.join(w.p.data, 'frontier', 'candidates', 'a.json'), '{}');
  assert.deepEqual(await w.작업표['frontier-radar'](w.c), { status: 'skipped', code: 'NO_FRONTIER_SCRIPT', detail: { totalFound: 1, repo: 'abc1234' } });
  assert.deepEqual(await w.작업표['origin-autonomy'](w.c), { status: 'skipped', code: 'NO_ORIGIN_SCRIPT', detail: { repo: 'abc1234' } });
  assert.equal(w.부른.length, 0);
});

test('GA5 · A6 · r3 GA5 · GA11: 06시 돌리기 입력은 processed/로 가고, <날>.json은 그날 모든 회차를 runs로 쌓고 latest.json은 최신 회차다', async (t) => {
  const w = await 세상(t, {}, { now: '2026-12-11T21:00:00Z' }); // 서울 12-12 06:00
  const 방 = path.join(w.p.data, 'autonomy');
  fs.mkdirSync(방, { recursive: true });
  fs.writeFileSync(path.join(방, 'input.json'), '{"metrics":{}}');
  w.답하기(() => ({ code: 0, out: JSON.stringify({ mode: 'autonomous', day: '2026-12-12', decisions: [{ id: 'd1' }] }) }));
  const r1 = await w.작업표['origin-autonomy'](w.c);
  assert.deepEqual([r1.status, r1.detail.mode, r1.detail.decisions, r1.detail.runCount], ['ok', 'run', 1, 1]);
  assert.match(r1.detail.archived, /^input-20261211T210000Z-[0-9a-f]{8}\.json$/);
  assert.equal(fs.existsSync(path.join(방, 'input.json')), false, '쓴 입력은 남지 않는다');
  assert.equal(fs.readFileSync(path.join(방, 'processed', r1.detail.archived), 'utf8'), '{"metrics":{}}');
  assert.deepEqual(fs.readdirSync(path.join(방, 'processing')), []);
  const 날파일 = path.join(w.p.exports, 'autonomy', '2026-12-12.json');
  const 최신 = path.join(w.p.exports, 'autonomy', 'latest.json');
  // 18시 상태 조회
  w.시각('2026-12-12T09:00:00Z');
  w.답하기(() => ({ code: 0, out: JSON.stringify({ mode: 'autonomous', day: '2026-12-12', caps: { build: { used: 1, cap: 5 } } }) }));
  const r2 = await w.작업표['origin-autonomy'](w.c);
  assert.deepEqual(w.부른[1].args.slice(1), ['상태', '--json'], '입력이 소진돼 상태만 본다');
  assert.equal(r2.detail.runCount, 2);
  const 날 = JSON.parse(fs.readFileSync(날파일, 'utf8'));
  assert.deepEqual(날.runs.map((x) => [x.mode, x.ranAt]), [['run', '2026-12-11T21:00:00.000Z'], ['status', '2026-12-12T09:00:00.000Z']], '06시 돌리기 판정이 남는다');
  assert.deepEqual(날.runs[0].result.decisions, [{ id: 'd1' }]);
  assert.equal(날.lastRun.ranAt, '2026-12-11T21:00:00.000Z');
  const l = JSON.parse(fs.readFileSync(최신, 'utf8'));
  assert.deepEqual([l.mode, l.ranAt, l.todayDate, l.todayRunCount, l.result.caps.build.used], ['status', '2026-12-12T09:00:00.000Z', '2026-12-12', 2, 1], 'latest는 18시 최신 회차');
  // 같은 날 18시 돌리기도 06시 판정을 덮지 않는다
  fs.writeFileSync(path.join(방, 'input.json'), '{"metrics":{"n":2}}');
  w.시각('2026-12-12T09:00:05Z');
  w.답하기(() => ({ code: 0, out: JSON.stringify({ mode: 'autonomous', day: '2026-12-12', decisions: [{ id: 'd2' }] }) }));
  await w.작업표['origin-autonomy'](w.c);
  const 날2 = JSON.parse(fs.readFileSync(날파일, 'utf8'));
  assert.deepEqual(날2.runs.map((x) => x.mode), ['run', 'status', 'run']);
  assert.deepEqual(날2.runs.filter((x) => x.mode === 'run').map((x) => x.result.decisions[0].id), ['d1', 'd2']);
  assert.equal(JSON.parse(fs.readFileSync(최신, 'utf8')).result.decisions[0].id, 'd2');
  assert.equal(fs.readdirSync(path.join(방, 'processed')).length, 2);
  // 다음 날 상태 조회는 새 날짜 파일을 연다
  w.시각('2026-12-12T21:00:00Z');
  await w.작업표['origin-autonomy'](w.c);
  const 다음 = JSON.parse(fs.readFileSync(path.join(w.p.exports, 'autonomy', '2026-12-13.json'), 'utf8'));
  assert.deepEqual([다음.mode, 다음.runs.length], ['status', 1]);
});

test('r3 GA5 · GA11: 배포 전 구형 단일 날짜 파일(lastStatusCheck 포함)도 runs로 올려 보존한다', async (t) => {
  const w = await 세상(t, {}, { now: '2026-12-12T09:00:00Z' });
  const dest = path.join(w.p.exports, 'autonomy');
  fs.mkdirSync(dest, { recursive: true });
  const 구형 = { schema: 'synk-auto-origin-autonomy/v1', ranAt: '2026-12-11T21:00:00.000Z', command: '돌리기', mode: 'run', result: { mode: 'autonomous', decisions: [{ id: 'old' }] }, lastStatusCheck: { checkedAt: '2026-12-12T03:00:00.000Z', statusPayload: { mode: 'autonomous' } } };
  fs.writeFileSync(path.join(dest, '2026-12-12.json'), JSON.stringify(구형));
  w.답하기(() => ({ code: 0, out: JSON.stringify({ mode: 'autonomous', caps: {} }) }));
  await w.작업표['origin-autonomy'](w.c);
  const 날 = JSON.parse(fs.readFileSync(path.join(dest, '2026-12-12.json'), 'utf8'));
  assert.deepEqual(날.runs.map((x) => [x.mode, x.ranAt]), [['run', '2026-12-11T21:00:00.000Z'], ['status', '2026-12-12T03:00:00.000Z'], ['status', '2026-12-12T09:00:00.000Z']]);
  assert.deepEqual(날.runs[0].result.decisions, [{ id: 'old' }]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dest, 'latest.json'), 'utf8')).todayRunCount, 3);
});

test('GA12: input.json 확인이 ENOENT 아닌 오류면 INPUT_STAT_ERROR로 실패한다', async (t) => {
  const w = await 세상(t);
  fs.mkdirSync(path.join(w.p.data, 'autonomy'), { recursive: true });
  const 원래 = fs.lstatSync;
  t.mock.method(fs, 'lstatSync', (p, ...rest) => {
    if (String(p).endsWith(`${path.sep}input.json`)) { const e = new Error('EACCES'); e.code = 'EACCES'; throw e; }
    return 원래(p, ...rest);
  });
  const r = await w.작업표['origin-autonomy'](w.c);
  assert.deepEqual([r.status, r.code], ['failed', 'INPUT_STAT_ERROR']);
  assert.equal(w.부른.length, 0);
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

test('GA6 · GA7 · GA8 · GA9 · GA13 · GA14: 로컬 L0 실행기 옵션 충돌 · 저장소 격리 · env 격리 · 여러 줄 JSON · 엔진 부재', async (t) => {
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
  // GA9: 엔진이 없으면 종료 0 · NO_ORIGIN_SCRIPT
  const 없음 = l0.run(['--작업', 'origin-autonomy', '--저장소', repo, '--드라이런', '--json'], { autonomyRunner: () => ({ exists: false }), env: {}, log });
  assert.deepEqual([없음.code, 없음.result.완결, 없음.result.원천상태], [0, true, 'NO_ORIGIN_SCRIPT']);
  // 기본 실행기로도: 빈 저장소에는 tools/오리진자율엔진.mjs가 없다 → CODE_ROOT로 돌아가지 않는다(GA7)
  const 기본 = l0.run(['--작업', 'origin-autonomy', '--저장소', repo, '--드라이런', '--json'], { env: {}, log });
  assert.deepEqual([기본.code, 기본.result.원천상태], [0, 'NO_ORIGIN_SCRIPT']);
  assert.deepEqual(l0.runRepoTool(repo, 'tools/오리진자율엔진.mjs', ['상태']), { exists: false, code: null, json: null });
  assert.ok(fs.existsSync(path.join(REPO, 'tools', '오리진자율엔진.mjs')), '코드 뿌리에는 있지만 쓰지 않는다');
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

test('r3 GA1 · GA10: 끝 코드와 판정이 어긋나면(3+PASS · 0+REJECTED) EXIT_VERDICT_MISMATCH 오류로 done/에 보내지 않고, 맞으면 정상 판정이다', async (t) => {
  const w = await 세상(t);
  const 후보방 = path.join(w.p.data, 'frontier', 'candidates');
  fs.mkdirSync(후보방, { recursive: true });
  const 답 = { a: { code: 3, out: '{"status":"PASS"}' }, b: { code: 0, out: '{"status":"REJECTED"}' }, c: { code: 0, out: '{"status":"SANDBOX_BENCHMARKING"}' }, d: { code: 3, out: '{"status":"REJECTED_WITH_REOPEN"}' }, e: { code: 3, out: '{"verdict":"HOLD"}' } };
  for (const k of Object.keys(답)) fs.writeFileSync(path.join(후보방, `${k}.json`), '{}');
  w.답하기((args) => 답[path.basename(args[1])[0]]);
  const r = await w.작업표['frontier-radar'](w.c);
  assert.deepEqual([r.status, r.code, r.detail.errors], ['ok', 'PARTIAL_ERRORS', 2]);
  const latest = JSON.parse(fs.readFileSync(path.join(w.p.exports, 'frontier', 'latest.json'), 'utf8'));
  const 판 = Object.fromEntries(latest.verdicts.map((v) => [v.file, v]));
  for (const k of ['a', 'b']) {
    assert.deepEqual([판[`${k}.json`].status, 판[`${k}.json`].errorCode, 판[`${k}.json`].archived], ['ERROR', 'EXIT_VERDICT_MISMATCH', `candidates/${k}.json`], k);
  }
  assert.deepEqual(['c', 'd', 'e'].map((k) => 판[`${k}.json`].status), ['SANDBOX_BENCHMARKING', 'REJECTED_WITH_REOPEN', 'HOLD']);
  assert.deepEqual(fs.readdirSync(후보방).sort(), ['a.json', 'b.json'], '모순 판정 후보는 다시 시도하게 candidates/에 남는다');
  assert.deepEqual(fs.readdirSync(path.join(w.p.data, 'frontier', 'done')).map(원이름).sort(), ['c.json', 'd.json', 'e.json']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(w.p.data, 'frontier', 'errors.json'), 'utf8'))['a.json'].lastReason, 'EXIT_VERDICT_MISMATCH');
  // 3번 어긋나면 done/이 아니라 failed/로 간다
  for (let i = 0; i < 2; i += 1) await w.작업표['frontier-radar'](w.c);
  assert.deepEqual(fs.readdirSync(path.join(w.p.data, 'frontier', 'failed')).map(원이름).sort(), ['a.json', 'b.json']);
  assert.deepEqual(fs.readdirSync(path.join(w.p.data, 'frontier', 'done')).map(원이름).sort(), ['c.json', 'd.json', 'e.json']);
});

test('r3 GA2: 자율 엔진이 도는 동안 생산자가 새 input.json(B)을 써도 B는 남고, 선점한 A만 판정해 processed/로 간다', async (t) => {
  const w = await 세상(t);
  const 방 = path.join(w.p.data, 'autonomy');
  fs.mkdirSync(방, { recursive: true });
  fs.writeFileSync(path.join(방, 'input.json'), '{"v":"A"}');
  let 본입력 = null;
  w.답하기((args) => {
    본입력 = fs.readFileSync(args[3], 'utf8');
    fs.writeFileSync(path.join(방, 'input.json'), '{"v":"B"}'); // 실행 중 생산자
    return { code: 0, out: JSON.stringify({ mode: 'autonomous', decisions: [] }) };
  });
  const r = await w.작업표['origin-autonomy'](w.c);
  assert.equal(r.status, 'ok');
  assert.equal(본입력, '{"v":"A"}');
  assert.equal(fs.readFileSync(path.join(방, 'input.json'), 'utf8'), '{"v":"B"}', 'B는 다음 회차를 위해 남는다');
  assert.equal(fs.readFileSync(path.join(방, 'processed', r.detail.archived), 'utf8'), '{"v":"A"}');
  // 엔진이 실패하면 선점 입력은 input.json 자리가 차 있어 덮지 않고 failed/로 간다
  w.답하기(() => ({ code: 1, out: '', err: 'boom' }));
  const r2 = await w.작업표['origin-autonomy'](w.c);
  assert.equal(r2.status, 'failed');
  assert.equal(r2.detail.input, 'input.json', '자리가 비어 있으면 되돌린다');
  assert.equal(fs.readFileSync(path.join(방, 'input.json'), 'utf8'), '{"v":"B"}');
  w.답하기(() => { fs.writeFileSync(path.join(방, 'input.json'), '{"v":"C"}'); return { code: 1, out: '' }; });
  const r3 = await w.작업표['origin-autonomy'](w.c);
  assert.match(r3.detail.input, /^failed\/input-/);
  assert.equal(fs.readFileSync(path.join(방, 'input.json'), 'utf8'), '{"v":"C"}', '새 입력을 덮지 않는다');
  assert.equal(fs.readFileSync(path.join(방, r3.detail.input), 'utf8'), '{"v":"B"}');
});

test('r3 GA9: 첫 후보를 도는 사이 candidates가 링크로 바뀌면 둘째 후보부터 막고, 실행 중 같은 이름 새 후보는 덮이지 않는다', async (t) => {
  const 밖 = tmp(t, 'outside3');
  fs.writeFileSync(path.join(밖, 'b.json'), '{"stolen":true}');
  const w = await 세상(t);
  const 칸 = path.join(w.p.data, 'frontier');
  const 후보방 = path.join(칸, 'candidates');
  fs.mkdirSync(후보방, { recursive: true });
  fs.writeFileSync(path.join(후보방, 'a.json'), '{"v":1}');
  fs.writeFileSync(path.join(후보방, 'b.json'), '{"v":2}');
  const 본 = [];
  w.답하기((args) => {
    본.push(fs.readFileSync(args[1], 'utf8'));
    if (본.length === 1) {
      fs.writeFileSync(path.join(후보방, 'a.json'), '{"v":"new"}'); // 같은 이름 새 후보
      fs.renameSync(후보방, path.join(칸, 'candidates-old'));
      폴더링크(밖, 후보방);
    }
    return { code: 3, out: '{"status":"REJECTED"}' };
  });
  const r = await w.작업표['frontier-radar'](w.c);
  assert.deepEqual([r.status, r.code], ['failed', 'SYMLINK_REJECTED']);
  assert.deepEqual(본, ['{"v":1}'], '링크 너머 b.json으로 관문을 부르지 않는다');
  assert.equal(fs.readFileSync(path.join(밖, 'b.json'), 'utf8'), '{"stolen":true}', '링크 너머 파일을 옮기지 않는다');
  assert.equal(fs.readFileSync(path.join(칸, 'candidates-old', 'a.json'), 'utf8'), '{"v":"new"}', '실행 중 새로 온 같은 이름 후보는 그대로 남는다');
  const done = fs.readdirSync(path.join(칸, 'done'));
  assert.equal(done.length, 1);
  assert.equal(fs.readFileSync(path.join(칸, 'done', done[0]), 'utf8'), '{"v":1}', '판정한 바로 그 파일이 done/으로 간다');
  const latest = JSON.parse(fs.readFileSync(path.join(w.p.exports, 'frontier', 'latest.json'), 'utf8'));
  assert.equal(latest.stoppedBy, 'SYMLINK_REJECTED');
  assert.equal(latest.verdicts.length, 1);
});

test('r3 GA3: 25건을 같은 날 두 회차로 돌면 <날>.json의 runs에 20건과 5건 판정이 모두 남고, 내보내기가 실패하면 done/으로 옮기지 않는다', async (t) => {
  const w = await 세상(t);
  const 후보방 = path.join(w.p.data, 'frontier', 'candidates');
  fs.mkdirSync(후보방, { recursive: true });
  for (let i = 0; i < 25; i += 1) fs.writeFileSync(path.join(후보방, `c${String(i).padStart(2, '0')}.json`), '{}');
  w.답하기(() => ({ code: 3, out: '{"status":"REJECTED_WITH_REOPEN"}' }));
  await w.작업표['frontier-radar'](w.c);
  w.시각('2026-12-12T01:30:00Z');
  await w.작업표['frontier-radar'](w.c);
  const 날 = JSON.parse(fs.readFileSync(path.join(w.p.exports, 'frontier', '2026-12-12.json'), 'utf8'));
  assert.deepEqual(날.runs.map((x) => x.verdicts.length), [20, 5]);
  assert.deepEqual([날.totalDayProcessed, 날.runCount, 날.processed], [25, 2, 5]);
  assert.deepEqual([...날.runs[0].verdicts, ...날.runs[1].verdicts].map((v) => v.file).sort(), Array.from({ length: 25 }, (_, i) => `c${String(i).padStart(2, '0')}.json`));
  const l = JSON.parse(fs.readFileSync(path.join(w.p.exports, 'frontier', 'latest.json'), 'utf8'));
  assert.deepEqual([l.processed, l.todayRunCount, l.totalDayProcessed], [5, 2, 25]);
  // 구형 단일 날짜 파일도 runs로 올린다
  const w2 = await 세상(t);
  fs.mkdirSync(path.join(w2.p.exports, 'frontier'), { recursive: true });
  fs.writeFileSync(path.join(w2.p.exports, 'frontier', '2026-12-12.json'), JSON.stringify({ schema: 'synk-auto-frontier-radar/v1', ranAt: 'old', processed: 2, verdicts: [{ file: 'o1.json' }, { file: 'o2.json' }] }));
  fs.mkdirSync(path.join(w2.p.data, 'frontier', 'candidates'), { recursive: true });
  fs.writeFileSync(path.join(w2.p.data, 'frontier', 'candidates', 'n.json'), '{}');
  w2.답하기(() => ({ code: 3, out: '{"status":"REJECTED"}' }));
  await w2.작업표['frontier-radar'](w2.c);
  const 날2 = JSON.parse(fs.readFileSync(path.join(w2.p.exports, 'frontier', '2026-12-12.json'), 'utf8'));
  assert.deepEqual([날2.runs.length, 날2.runs[0].ranAt, 날2.totalDayProcessed], [2, 'old', 3]);
  // 내보내기 실패: exports/frontier 자리가 파일이면 판정 후보를 done/으로 보내지 않고 candidates/로 되돌린다
  const w3 = await 세상(t);
  fs.writeFileSync(path.join(w3.p.exports, 'frontier'), 'not a dir');
  fs.mkdirSync(path.join(w3.p.data, 'frontier', 'candidates'), { recursive: true });
  fs.writeFileSync(path.join(w3.p.data, 'frontier', 'candidates', 'k.json'), '{"keep":1}');
  w3.답하기(() => ({ code: 3, out: '{"status":"REJECTED"}' }));
  await assert.rejects(() => w3.작업표['frontier-radar'](w3.c));
  assert.equal(fs.readFileSync(path.join(w3.p.data, 'frontier', 'candidates', 'k.json'), 'utf8'), '{"keep":1}');
  assert.equal(fs.existsSync(path.join(w3.p.data, 'frontier', 'done')), false);
  assert.deepEqual(fs.readdirSync(path.join(w3.p.data, 'frontier', 'processing')), []);
});

test('r3 GA4: 같은 이름 파일을 105번 연달아 보관해도 ARCHIVE_NAME_EXHAUSTED 없이 모두 고유 이름으로 남는다', async (t) => {
  const { 보관하기 } = await imp('tools/자동화서버/lib/작업.mjs');
  const d = tmp(t, 'arch');
  const src = path.join(d, 'in'), dest = path.join(d, 'out');
  fs.mkdirSync(src); fs.mkdirSync(dest);
  const 고정 = Date.parse('2026-12-12T00:00:00Z');
  const 이름 = new Set();
  for (let i = 0; i < 105; i += 1) {
    fs.writeFileSync(path.join(src, 'a.json'), String(i));
    이름.add(보관하기(path.join(src, 'a.json'), dest, 'a', 고정));
  }
  assert.equal(이름.size, 105);
  assert.equal(fs.readdirSync(dest).length, 105);
  for (const n of 이름) assert.match(n, /^a-20261212T000000Z-[0-9a-f]{8}\.json$/);
});

test('r3 GA6: 돌리기가 끝 코드 0으로 {}를 내면 INVALID_ORIGIN_OUTPUT이고 입력은 processed/가 아니라 failed/로 격리된다', async (t) => {
  const w = await 세상(t);
  const 방 = path.join(w.p.data, 'autonomy');
  fs.mkdirSync(방, { recursive: true });
  fs.writeFileSync(path.join(방, 'input.json'), '{"metrics":{}}');
  w.답하기(() => ({ code: 0, out: '{}' }));
  const r = await w.작업표['origin-autonomy'](w.c);
  assert.deepEqual([r.status, r.code], ['failed', 'INVALID_ORIGIN_OUTPUT']);
  assert.equal(fs.existsSync(path.join(방, 'processed')), false);
  assert.match(r.detail.input, /^failed\/input-/);
  assert.equal(fs.readFileSync(path.join(방, r.detail.input), 'utf8'), '{"metrics":{}}');
  assert.equal(fs.existsSync(path.join(w.p.exports, 'autonomy', 'latest.json')), false, '빈 판정은 내보내지 않는다');
  // mode만 있고 decisions가 없어도 같다
  fs.writeFileSync(path.join(방, 'input.json'), '{}');
  w.답하기(() => ({ code: 0, out: '{"mode":"autonomous"}' }));
  assert.equal((await w.작업표['origin-autonomy'](w.c)).code, 'INVALID_ORIGIN_OUTPUT');
});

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
  for (const n of ['오리진자율엔진.mjs', '원장드레인.mjs']) fs.writeFileSync(path.join(repo, 'tools', n), 찍기);
  // 기본 호출(process.env): 부모의 무관 변수 · 비밀 키가 새지 않는다
  const prev = { ONLY_MINE: process.env.ONLY_MINE, SYNK_SUPABASE_SERVICE_ROLE_KEY: process.env.SYNK_SUPABASE_SERVICE_ROLE_KEY, ZZ_TRACK5_PROBE: process.env.ZZ_TRACK5_PROBE };
  process.env.ONLY_MINE = '1';
  process.env.ZZ_TRACK5_PROBE = '1';
  process.env.SYNK_SUPABASE_SERVICE_ROLE_KEY = 'secret';
  t.after(() => { for (const [k, v] of Object.entries(prev)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  const a = l0.defaultAutonomyRunner(repo);
  assert.equal(a.code, 0);
  assert.ok(!a.json.keys.includes('ONLY_MINE') && !a.json.keys.includes('SYNK_SUPABASE_SERVICE_ROLE_KEY'), a.json.keys.join(','));
  assert.ok(!a.json.keys.includes('ZZ_TRACK5_PROBE'));
  assert.deepEqual(a.json.keys.filter((k) => (k.startsWith('SYNK_') || k.startsWith('SUPABASE')) && !l0.JOB_ENV_KEYS['origin-autonomy'].includes(k)), [], '부모에 있던 허용 밖 SYNK 키도 새지 않는다');
  // 넘긴 env에서도 같다
  const env = { ONLY_MINE: '1', SYNK_SUPABASE_SERVICE_ROLE_KEY: 'secret', SYNK_SUPABASE_URL: 'https://x', SYNK_AGENT_LOOP_V1: 'on', SYNK_LEARNING_SPOOL_DIR: '/s', ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}) };
  const b = l0.defaultAutonomyRunner(repo, { env });
  assert.deepEqual(b.json.keys.filter((k) => k.startsWith('SYNK_')).sort(), ['SYNK_AGENT_LOOP_V1']);
  const dry = l0.defaultDrainRunner(repo, { env });
  assert.deepEqual(dry.json.keys.filter((k) => k.startsWith('SYNK_')).sort(), ['SYNK_AGENT_LOOP_V1', 'SYNK_LEARNING_SPOOL_DIR'], '드라이런에는 Supabase 키를 넘기지 않는다');
  assert.ok(!dry.json.keys.includes('ONLY_MINE'));
  const live = l0.defaultDrainRunner(repo, { env, live: true });
  assert.deepEqual(live.json.keys.filter((k) => k.startsWith('SYNK_')).sort(), ['SYNK_AGENT_LOOP_V1', 'SYNK_LEARNING_SPOOL_DIR', 'SYNK_SUPABASE_SERVICE_ROLE_KEY', 'SYNK_SUPABASE_URL'], '실드레인만 Supabase 키를 받는다');
  assert.ok(!live.json.keys.includes('ONLY_MINE'));
  assert.deepEqual(l0.pickEnv({ ONLY_MINE: '1', PATH: '/bin', X: 2 }, []), { PATH: '/bin' });
});

// ---------- 6. r4 교차 검수 회귀(아스트라 r3 잔여 GA1 ~ GA11) ----------

test('r4 GA1 · GA7 · GA10: 끝 코드 3에 거절 목록 밖 SUCCESS나 형식이 틀린 승인 지문(true)이 오면 ERROR로 done/에 보내지 않는다', async (t) => {
  const w = await 세상(t);
  const 칸 = path.join(w.p.data, 'frontier');
  const 후보방 = path.join(칸, 'candidates');
  fs.mkdirSync(후보방, { recursive: true });
  const 지문 = 'ab'.repeat(32);
  const 답 = {
    s: { code: 3, out: '{"status":"SUCCESS"}' },
    t: { code: 3, out: JSON.stringify({ status: 'APPROVAL_REQUIRED', approval_bundle_sha256: true }) },
    u: { code: 3, out: '{"status":"APPROVAL_REQUIRED"}' },
    v: { code: 3, out: JSON.stringify({ status: 'APPROVAL_REQUIRED', approval_bundle_sha256: 지문 }) },
    x: { code: 3, out: '{"status":"FROZEN_DROP"}' },
  };
  for (const k of Object.keys(답)) fs.writeFileSync(path.join(후보방, `${k}.json`), '{}');
  w.답하기((args) => 답[path.basename(args[1])[0]]);
  const r = await w.작업표['frontier-radar'](w.c);
  assert.deepEqual([r.status, r.code, r.detail.errors], ['ok', 'PARTIAL_ERRORS', 3]);
  const 판 = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(w.p.exports, 'frontier', 'latest.json'), 'utf8')).verdicts.map((v) => [v.file, v]));
  assert.deepEqual([판['s.json'].status, 판['s.json'].errorCode], ['ERROR', 'EXIT_VERDICT_MISMATCH']);
  assert.deepEqual([판['t.json'].status, 판['t.json'].errorCode], ['ERROR', 'INVALID_APPROVAL_SHA256']);
  assert.deepEqual([판['u.json'].status, 판['u.json'].errorCode], ['ERROR', 'INVALID_APPROVAL_SHA256'], '승인 대기에는 지문이 꼭 있어야 한다');
  assert.deepEqual([판['v.json'].status, 판['v.json'].approval_bundle_sha256], ['APPROVAL_REQUIRED', 지문]);
  assert.equal(판['x.json'].status, 'FROZEN_DROP');
  assert.deepEqual(fs.readdirSync(후보방).sort(), ['s.json', 't.json', 'u.json']);
  assert.deepEqual(fs.readdirSync(path.join(칸, 'done')).map(원이름).sort(), ['v.json', 'x.json']);
});

test('r4 GA6: 225바이트 긴 이름 후보도 191바이트 이하 done/ 보관 이름으로 글자를 깨지 않고 옮긴다', async (t) => {
  const { 보관이름, 바이트자르기 } = await imp('tools/자동화서버/lib/작업.mjs');
  const w = await 세상(t);
  const 칸 = path.join(w.p.data, 'frontier');
  const 후보방 = path.join(칸, 'candidates');
  fs.mkdirSync(후보방, { recursive: true });
  const 이름 = `${'가'.repeat(73)}x.json`;
  assert.equal(Buffer.byteLength(이름), 225);
  fs.writeFileSync(path.join(후보방, 이름), '{"long":1}');
  w.답하기(() => ({ code: 3, out: '{"status":"REJECTED"}' }));
  const r = await w.작업표['frontier-radar'](w.c);
  assert.deepEqual([r.status, r.code], ['ok', null]);
  const done = fs.readdirSync(path.join(칸, 'done'));
  assert.equal(done.length, 1);
  assert.ok(Buffer.byteLength(done[0]) <= 191, `${Buffer.byteLength(done[0])}바이트`);
  assert.ok(!done[0].includes('�'), '멀티바이트 글자를 깨지 않는다');
  assert.match(done[0], /^가+-\d{8}T\d{6}Z-[0-9a-f]{8}\.json$/);
  assert.equal(fs.readFileSync(path.join(칸, 'done', done[0]), 'utf8'), '{"long":1}');
  const latest = JSON.parse(fs.readFileSync(path.join(w.p.exports, 'frontier', 'latest.json'), 'utf8'));
  assert.deepEqual([latest.verdicts[0].file, latest.verdicts[0].archived], [이름, `done/${done[0]}`], '실제 안착한 이름을 적는다');
  assert.ok(Buffer.byteLength(보관이름('나'.repeat(300), Date.now())) <= 191);
  assert.equal(바이트자르기('가나다', 7), '가나');
});

test('r4 GA2 · GA9: 오류 복원 · 내보내기 실패 복원 때 candidates가 링크로 바뀌어 있으면 링크 너머에 쓰지 않고 failed/로 격리한다', async (t) => {
  const 밖 = tmp(t, 'outside4');
  const w = await 세상(t);
  const 칸 = path.join(w.p.data, 'frontier');
  const 후보방 = path.join(칸, 'candidates');
  fs.mkdirSync(후보방, { recursive: true });
  fs.writeFileSync(path.join(후보방, 'a.json'), '{"v":"a"}');
  const 바꾸기 = () => { fs.renameSync(후보방, path.join(칸, `candidates-old-${randomUUID()}`)); 폴더링크(밖, 후보방); };
  w.답하기(() => { 바꾸기(); return { code: 1, out: '', err: 'boom' }; });
  const r = await w.작업표['frontier-radar'](w.c);
  assert.equal(r.status, 'failed');
  assert.deepEqual(fs.readdirSync(밖), [], '링크 너머에 후보를 쓰지 않는다');
  const latest = JSON.parse(fs.readFileSync(path.join(w.p.exports, 'frontier', 'latest.json'), 'utf8'));
  assert.match(latest.verdicts[0].archived, /^failed\/a-/);
  assert.equal(fs.readFileSync(path.join(칸, latest.verdicts[0].archived), 'utf8'), '{"v":"a"}');
  assert.deepEqual(fs.readdirSync(path.join(칸, 'processing')), []);
  // 내보내기 실패 복원 경로
  const w2 = await 세상(t);
  const 칸2 = path.join(w2.p.data, 'frontier');
  const 후보방2 = path.join(칸2, 'candidates');
  fs.mkdirSync(후보방2, { recursive: true });
  fs.writeFileSync(path.join(후보방2, 'k.json'), '{"keep":1}');
  fs.writeFileSync(path.join(w2.p.exports, 'frontier'), 'not a dir');
  w2.답하기(() => { fs.renameSync(후보방2, path.join(칸2, 'candidates-old')); 폴더링크(밖, 후보방2); return { code: 3, out: '{"status":"REJECTED"}' }; });
  await assert.rejects(() => w2.작업표['frontier-radar'](w2.c));
  assert.deepEqual(fs.readdirSync(밖), []);
  const 격리 = fs.readdirSync(path.join(칸2, 'failed'));
  assert.equal(격리.length, 1);
  assert.equal(fs.readFileSync(path.join(칸2, 'failed', 격리[0]), 'utf8'), '{"keep":1}');
});

test('r4 GA5 · GA11: mode 없이 command 돌리기만 있는 구형 autonomy/<날>.json 뒤 18시 상태 조회도 lastRun이 아침 돌리기를 가리킨다', async (t) => {
  const w = await 세상(t, {}, { now: '2026-12-12T09:00:00Z' });
  const dest = path.join(w.p.exports, 'autonomy');
  fs.mkdirSync(dest, { recursive: true });
  fs.writeFileSync(path.join(dest, '2026-12-12.json'), JSON.stringify({ schema: 'synk-auto-origin-autonomy/v1', ranAt: '2026-12-11T21:00:00.000Z', command: '돌리기', result: { mode: 'autonomous', decisions: [{ id: 'morning' }] } }));
  w.답하기(() => ({ code: 0, out: JSON.stringify({ mode: 'autonomous', caps: {} }) }));
  const r = await w.작업표['origin-autonomy'](w.c);
  assert.equal(r.detail.mode, 'status');
  const 날 = JSON.parse(fs.readFileSync(path.join(dest, '2026-12-12.json'), 'utf8'));
  assert.deepEqual(날.runs.map((x) => x.mode), ['run', 'status']);
  assert.ok(날.lastRun, 'lastRun이 null이 아니다');
  assert.deepEqual([날.lastRun.ranAt, 날.lastRun.result.decisions[0].id], ['2026-12-11T21:00:00.000Z', 'morning']);
  assert.ok(날.runs[1].runId, '새 회차에는 runId가 있다');
});

test('r4 GA4 · GA3 · GA8: 선점 직후 멈춰 processing/에 남은 후보 · 입력을 다음 회차가 이어서 처리하고, 같은 runId 회차는 두 번 쌓지 않는다', async (t) => {
  const w = await 세상(t);
  const 칸 = path.join(w.p.data, 'frontier');
  fs.mkdirSync(path.join(칸, 'processing'), { recursive: true });
  fs.mkdirSync(path.join(칸, 'candidates'), { recursive: true });
  fs.writeFileSync(path.join(칸, 'processing', 'left-20261211T000000Z-0123abcd.json'), '{"left":1}');
  w.답하기(() => ({ code: 3, out: '{"status":"REJECTED"}' }));
  const r = await w.작업표['frontier-radar'](w.c);
  assert.notEqual(r.code, 'NO_CANDIDATES', 'candidates/가 비어도 잔여 후보가 있으면 끝내지 않는다');
  assert.deepEqual([r.status, r.detail.processed, r.detail.recoveredFromProcessing], ['ok', 1, 1]);
  assert.deepEqual(fs.readdirSync(path.join(칸, 'processing')), []);
  const done = fs.readdirSync(path.join(칸, 'done'));
  assert.deepEqual(done.map(원이름), ['left.json']);
  assert.equal(fs.readFileSync(path.join(칸, 'done', done[0]), 'utf8'), '{"left":1}');
  const latest = JSON.parse(fs.readFileSync(path.join(w.p.exports, 'frontier', 'latest.json'), 'utf8'));
  assert.deepEqual([latest.verdicts[0].file, latest.verdicts[0].recoveredFromProcessing], ['left.json', true]);
  // 잔여 링크 파일은 따라가지 않는다
  const 밖 = tmp(t, 'outside5');
  fs.writeFileSync(path.join(밖, 'x.json'), '{}');
  try { fs.symlinkSync(path.join(밖, 'x.json'), path.join(칸, 'processing', 'x-20261211T000000Z-0123abcd.json')); } catch { /* Windows 권한 없으면 건너뛴다 */ }
  assert.equal((await w.작업표['frontier-radar'](w.c)).code, 'NO_CANDIDATES');
  assert.equal(w.부른.length, 1);
  // origin-autonomy: input.json이 없고 processing/에 잔여 입력이 있으면 이어서 돌리고, 앞 회차가 이미 적은 같은 runId는 갱신만 한다
  const 방 = path.join(w.p.data, 'autonomy');
  fs.mkdirSync(path.join(방, 'processing'), { recursive: true });
  const 남은 = 'input-20261212T000000Z-89abcdef.json';
  fs.writeFileSync(path.join(방, 'processing', 남은), '{"metrics":{"left":1}}');
  const dest = path.join(w.p.exports, 'autonomy');
  fs.mkdirSync(dest, { recursive: true });
  fs.writeFileSync(path.join(dest, '2026-12-12.json'), JSON.stringify({ schema: 'synk-auto-origin-autonomy/v2', runs: [{ runId: `run:${남은}`, ranAt: 'crashed', command: '돌리기', mode: 'run', result: { mode: 'autonomous', decisions: [] }, archived: 남은 }] }));
  let 본 = null;
  w.답하기((args) => { 본 = args.slice(1); return { code: 0, out: JSON.stringify({ mode: 'autonomous', decisions: [{ id: 'again' }] }) }; });
  const a = await w.작업표['origin-autonomy'](w.c);
  assert.deepEqual([a.status, a.detail.mode, a.detail.recoveredFromProcessing, a.detail.archived], ['ok', 'run', true, 남은]);
  assert.deepEqual(본.slice(0, 1), ['돌리기']);
  assert.deepEqual(fs.readdirSync(path.join(방, 'processing')), []);
  assert.equal(fs.readFileSync(path.join(방, 'processed', 남은), 'utf8'), '{"metrics":{"left":1}}');
  const 날 = JSON.parse(fs.readFileSync(path.join(dest, '2026-12-12.json'), 'utf8'));
  assert.equal(날.runs.length, 1, '같은 runId 회차를 두 번 쌓지 않는다');
  assert.equal(날.runs[0].result.decisions[0].id, 'again');
  assert.equal(날.lastRun.recoveredFromProcessing, true);
});
