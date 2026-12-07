'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const B = require('../tools/디자인기준판.js');
const ROOT = path.resolve(__dirname, '..');
const CLI = path.join(ROOT, 'tools', '디자인기준판.js');
const PERSONAL_PATH = [/[A-Za-z]:\\\\?Users\\\\?/i, /[A-Za-z]:\/Users\//i, /\/home\//, /\/Users\/[^/\s]+/];

function scratch(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'design-board-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function makeJpg(file, color, size = '1440x900') {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${color}:s=${size}`, '-frames:v', '1', '-update', '1', file], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}

function writeJson(file, v) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `\uFEFF${JSON.stringify(v, null, 1)}`);
}

const row = (id, title, intro, take = {}) => ({
  id, title, url: `https://www.awwwards.com/sites/${id.split(':')[1]}`, source: 'Awwwards 오늘의 사이트',
  facts: [{ label: '소개', value: intro }], take: { where: '', how: '', gain: '', cost: '', risk: '', ...take },
  localPath: '/srv/synk-auto/data/design/2026-12-05',
});

function assertNoPersonalPaths(text, label) {
  for (const re of PERSONAL_PATH) assert.doesNotMatch(text, re, `${label}: ${re}`);
}

/** CLI는 표준 장부(홈 아래)를 늘 함께 보므로, 시험은 가짜 홈을 줘서 실제 ~/Documents 장부를 건드리지 않는다. */
function homeEnv(home) {
  fs.mkdirSync(home, { recursive: true });
  return { ...process.env, USERPROFILE: home, HOME: home };
}
function runCli(args, home) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: 'utf8', timeout: 120000, env: homeEnv(home) });
}
const standardLedger = (home) => path.join(home, 'Documents', 'SYNK-보관함', '디자인수집', '기준판_장부.json');

/**
 * 가짜 홈에서 main()을 부르되 시드림그림 대신 fakeRun을 쓴다(실제 크레딧을 쓰지 않는다).
 * 부른 횟수와 받은 인자는 <홈>/불림.jsonl에 남긴다(출력 폴더는 실행 전용 임시 폴더라 끝나면 지워진다).
 * images: 전용 출력 폴더에 만들 그림 수(기본은 성공일 때 1장). 0이면 종료 코드 0이어도 그림이 없다. empty면 0바이트 그림.
 */
function runMainWithFakeSeedream(args, home, fakeStatus, { images = fakeStatus === 0 ? 1 : 0, empty = false } = {}) {
  const opts = { status: fakeStatus, images, empty, log: path.join(home, '불림.jsonl') };
  const code = `
    const B = require(${JSON.stringify(path.join(ROOT, 'tools', '디자인기준판.js'))});
    const fs = require('node:fs'); const path = require('node:path');
    const o = ${JSON.stringify(opts)};
    B.main(${JSON.stringify(args)}, { runSeedream: ({ brand, date, promptFile, outDir }) => {
      const finalDir = path.dirname(outDir);
      fs.appendFileSync(o.log, JSON.stringify({
        runDir: path.basename(outDir), promptDir: path.basename(path.dirname(promptFile)), prompt: fs.readFileSync(promptFile, 'utf8'),
        finalHasPrompt: fs.readdirSync(finalDir).some((n) => n.endsWith('_dreamina.txt')),
      }) + '\\n');
      for (let i = 1; i <= o.images; i += 1) fs.writeFileSync(path.join(outDir, '기준판_' + brand + '_' + date + '_' + i + '.png'), o.empty ? '' : 'png');
      return { status: o.status };
    } }).then((c) => { process.exitCode = c; });`;
  fs.mkdirSync(home, { recursive: true });
  return spawnSync(process.execPath, ['-e', code], { cwd: ROOT, encoding: 'utf8', timeout: 120000, env: homeEnv(home) });
}
const fakeCalls = (home) => {
  const f = path.join(home, '불림.jsonl');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
};

test('무료 ffmpeg 타일 합성: 참고 JPG 4장 + 우리본 1장 → 유효한 JPEG, 0크레딧', async (t) => {
  const dir = scratch(t);
  const archive = path.join(dir, '보관함');
  const d1 = path.join(archive, '2026-12-05');
  makeJpg(path.join(d1, 'shots', 'awwwards-alpha.jpg'), 'red');
  makeJpg(path.join(d1, 'shots', 'awwwards-beta.jpg'), 'blue');
  writeJson(path.join(d1, '판.json'), [
    row('awwwards:alpha', 'Alpha', 'A quiet minimalist studio', { how: '제목 한 줄을 크게 두고 나머지는 작게 눌러 위계를 만든다', risk: '회색 얇은 본문 글자' }),
    row('awwwards:beta', 'Beta', 'Bold statement typography'),
  ]);
  writeJson(path.join(d1, '실측.json'), [{ id: 'awwwards:beta', 제목: { 글꼴: 'Inter', 크기: 96, 굵기: 800 }, 캡처: 'C:\\Users\\someone\\shots\\awwwards-beta.jpg' }]);
  const d2 = path.join(archive, '2026-12-03');
  makeJpg(path.join(d2, 'shots', 'recent-gamma.png'), 'green');
  makeJpg(path.join(d2, 'shots', 'recent-delta.jpg'), 'yellow');
  // 14일 밖 폴더는 읽지 않는다
  makeJpg(path.join(archive, '2026-11-01', 'shots', 'old.jpg'), 'white');
  const ours = path.join(dir, '우리본_최종.jpg');
  makeJpg(ours, 'purple', '1080x1920');

  const refs = B.collectRecentReferences({ archiveDir: archive, date: '2026-12-07' });
  assert.equal(refs.length, 4);
  assert.ok(!refs.some((r) => /old/.test(r.id)));
  const alpha = refs.find((r) => r.id === 'awwwards:alpha');
  assert.equal(alpha.adopt, '제목 한 줄을 크게 두고 나머지는 작게 눌러 위계를 만든다');
  assert.equal(alpha.avoid, '회색 얇은 본문 글자');
  assert.equal(alpha.needsReview, false);
  assert.equal(refs[0].id, 'awwwards:alpha', '사람이 쓴 가져올 것이 먼저');
  const beta = refs.find((r) => r.id === 'awwwards:beta');
  assert.equal(beta.needsReview, true);
  assert.match(beta.adopt, /96px/);
  assert.ok(beta.image && beta.image.endsWith('awwwards-beta.jpg'));
  assert.ok(B.validateTakeaways(refs).ok);

  const out = path.join(dir, '밖');
  const r = await B.buildBoard({ brand: 'synkbrief', archiveDir: archive, outDir: out, oursImages: [ours], date: '2026-12-07' });
  assert.deepEqual(fs.readdirSync(out).sort(), ['기준판_synkbrief_2026-12-07.jpg', '기준판_synkbrief_2026-12-07.json', '기준판_synkbrief_2026-12-07.md']);
  const jpg = fs.readFileSync(r.jpg);
  assert.deepEqual([...jpg.subarray(0, 3)], [0xff, 0xd8, 0xff]);
  assert.deepEqual(B.jpegSize(jpg), { width: 1920, height: 960 });
  const doc = JSON.parse(fs.readFileSync(r.jsonPath, 'utf8'));
  assert.equal(doc.schema, 'synk-design-board/v1');
  assert.equal(doc.mode, 'free');
  assert.equal(doc.creditsUsed, 0);
  assert.equal(doc.board.method, 'ffmpeg-tile');
  assert.equal(doc.board.tiles, 5);
  assert.equal(doc.boardSha256, require('node:crypto').createHash('sha256').update(jpg).digest('hex'));
  assert.equal(doc.references.length, 4);
  for (const x of doc.references) {
    assert.ok(x.id && x.title && typeof x.adopt === 'string' && x.adopt && typeof x.avoid === 'string' && x.avoid, x.id);
    assert.equal(typeof x.needsReview, 'boolean');
  }
  assert.deepEqual(doc.ours.map((o) => o.name), ['우리본_최종.jpg']);
  const md = fs.readFileSync(r.mdPath, 'utf8');
  assert.match(md, /## 30초 체크표/);
  assert.match(md, /## 이번 주 적용 액션 1개/);
  assert.match(md, /\| 1 \| Alpha/);
  for (const [label, text] of [['json', JSON.stringify(doc)], ['md', md]]) assertNoPersonalPaths(text, label);
  assert.ok(!JSON.stringify(doc).includes(dir), '임시 절대 경로 없음');
  assert.deepEqual(fs.readdirSync(out).filter((n) => n.includes('.tmp-')), []);
});

test('캡처 없는 판.json 전용 폴더는 Playwright 카드 기준판(1920×1080)으로 폴백한다', async (t) => {
  const dir = scratch(t);
  const archive = path.join(dir, '보관함');
  writeJson(path.join(archive, '2026-12-05', '판.json'), [
    row('awwwards:garcy-studio', 'Garcy Studio', 'An independent design studio with playful interactions and analog textures'),
    row('awwwards:casa-momo', 'Casa Momo', 'Warm, quiet minimalist aesthetic'),
    row('awwwards:kiss-branding', 'Kiss Branding', 'Brand strategy and identity'),
    row('awwwards:plain', 'Plain', ''),
  ]);
  const out = path.join(dir, '밖');
  const r = await B.buildBoard({ brand: 'shift', archiveDir: archive, outDir: out, date: '2026-12-07' });
  const jpg = fs.readFileSync(r.jpg);
  assert.deepEqual(B.jpegSize(jpg), { width: 1920, height: 1080 });
  assert.ok(jpg.length > 30000);
  const doc = JSON.parse(fs.readFileSync(r.jsonPath, 'utf8'));
  assert.equal(doc.board.method, 'playwright-card');
  assert.equal(doc.creditsUsed, 0);
  assert.equal(doc.references.length, 4);
  for (const x of doc.references) {
    assert.ok(x.adopt.trim() && x.avoid.trim(), x.id);
    assert.equal(x.needsReview, true);
  }
  assert.notEqual(doc.references[0].adopt, doc.references[1].adopt, '항목마다 다른 초안');
  assert.ok(B.validateTakeaways(r.refs).ok);
  assertNoPersonalPaths(fs.readFileSync(r.jsonPath, 'utf8'), 'json');
  assertNoPersonalPaths(fs.readFileSync(r.mdPath, 'utf8'), 'md');
  assert.doesNotMatch(fs.readFileSync(r.jsonPath, 'utf8'), /\/srv\/synk-auto/);
});

test('validateTakeaways: 가져올 것 · 버릴 것이 빈 항목을 잡는다', () => {
  assert.deepEqual(B.validateTakeaways([{ id: 'a', adopt: '하나', avoid: '둘' }]), { ok: true, problems: [] });
  const bad = B.validateTakeaways([{ id: 'a', adopt: ' ', avoid: '둘' }, { id: 'b', adopt: '하나' }]);
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.problems, [{ id: 'a', missing: ['adopt'] }, { id: 'b', missing: ['avoid'] }]);
  assert.equal(B.validateTakeaways([]).ok, false);
});

test('Dreamina 주 1회 · 브랜드당 1장 · 9크레딧 상한', (t) => {
  const dir = scratch(t);
  const ledgerPath = path.join(dir, '기준판_장부.json');
  const day0 = new Date('2026-12-07T10:00:00+09:00');
  const first = B.checkWeeklyDreaminaCap({ ledgerPath, brand: 'synkbrief', now: day0 });
  assert.deepEqual(first, { allowed: true, brand: 'synkbrief', maxImages: 1, maxCredits: 9 });
  B.recordDreaminaUsage({ ledgerPath, brand: 'synkbrief', at: day0, date: '2026-12-07' });
  const saved = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
  assert.equal(saved.runs.length, 1);
  assert.deepEqual([saved.runs[0].credits, saved.runs[0].images], [9, 1]);

  const day3 = new Date(day0.getTime() + 3 * 86400e3);
  const blocked = B.checkWeeklyDreaminaCap({ ledgerPath, brand: 'synkbrief', now: day3 });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, 'weekly_brand_cap');
  assert.equal(blocked.lastRunAt, day0.toISOString());
  assert.equal(blocked.nextAllowedAt, new Date(day0.getTime() + 7 * 86400e3).toISOString());
  assert.equal(blocked.creditsUsedThisWeek, 9);

  assert.equal(B.checkWeeklyDreaminaCap({ ledgerPath, brand: 'yuhobuilds', now: day3 }).allowed, true, '다른 브랜드는 허용');
  assert.equal(B.checkWeeklyDreaminaCap({ ledgerPath, brand: 'synkbrief', now: new Date(day0.getTime() + 8 * 86400e3) }).allowed, true, '8일 뒤 같은 브랜드 허용');

  assert.throws(() => B.recordDreaminaUsage({ ledgerPath, brand: 'pulse', images: 2 }), /상한 초과/);
  assert.throws(() => B.recordDreaminaUsage({ ledgerPath, brand: 'pulse', credits: 18 }), /상한 초과/);
  assert.equal(JSON.parse(fs.readFileSync(ledgerPath, 'utf8')).runs.length, 1, '거부된 기록은 남지 않는다');
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.includes('.tmp-')), []);
});

test('CLI --dreamina: 상한이면 종료 코드 2로 막고, 드라이런은 지시문만 쓰고 장부를 바꾸지 않는다', (t) => {
  const dir = scratch(t);
  const archive = path.join(dir, '보관함');
  const d1 = path.join(archive, '2026-12-05');
  makeJpg(path.join(d1, 'shots', 'a.jpg'), 'red');
  makeJpg(path.join(d1, 'shots', 'b.jpg'), 'blue');
  const ledgerPath = path.join(dir, '장부.json');
  const run = (args) => runCli(args, path.join(dir, '홈'));

  const out = path.join(dir, '밖');
  const dry = run(['--브랜드', 'yuhobuilds', '--보관함', archive, '--밖', out, '--날짜', '2026-12-07', '--dreamina', '--드라이런', '--장부', ledgerPath, '--json']);
  assert.equal(dry.status, 0, dry.stderr);
  const s = JSON.parse(dry.stdout.trim().split('\n').pop());
  assert.equal(s.dreamina, 'dry-run');
  assert.equal(s.creditsUsed, 0);
  assert.ok(fs.existsSync(path.join(out, s.dreaminaPrompt)));
  assert.equal(fs.existsSync(ledgerPath), false, '드라이런은 장부에 쓰지 않는다');

  B.recordDreaminaUsage({ ledgerPath, brand: 'yuhobuilds', at: new Date(Date.now() - 2 * 86400e3) });
  const before = fs.readFileSync(ledgerPath, 'utf8');
  const out2 = path.join(dir, '밖2');
  const blocked = run(['--브랜드', 'yuhobuilds', '--보관함', archive, '--밖', out2, '--dreamina', '--장부', ledgerPath]);
  assert.equal(blocked.status, 2, blocked.stderr);
  assert.match(blocked.stdout, /weekly_brand_cap/);
  assert.equal(fs.existsSync(out2), false, '차단되면 아무것도 만들지 않는다');
  assert.equal(fs.readFileSync(ledgerPath, 'utf8'), before);

  assert.equal(run(['--브랜드', 'nope']).status, 2);
  assert.equal(run(['--브랜드', 'pulse', '--날짜', '12-07']).status, 2);
});

test('scrubPaths와 인자 해석', () => {
  assert.equal(B.scrubPaths('C:\\Users\\someone\\Documents\\x.jpg'), '~\\Documents\\x.jpg');
  assert.equal(B.scrubPaths('C:/Users/someone/a'), '~/a');
  assert.equal(B.scrubPaths('/home/user/a'), '~/a');
  assert.equal(B.scrubPaths(path.join(os.homedir(), 'x')), path.join('~', 'x'));
  const o = B.parseArgs(['--브랜드', 'pulse', '--참고', 'a.jpg', 'b.png', '--우리본', 'c.jpg', '--json']);
  assert.deepEqual([o.브랜드, o.참고, o.우리본, o.json], ['pulse', ['a.jpg', 'b.png'], ['c.jpg'], true]);
  assert.throws(() => B.parseArgs(['--브랜드', 'pulse', '--참고']), /이미지가 필요/);
});

function freeArchive(dir) {
  const archive = path.join(dir, '보관함');
  const d1 = path.join(archive, '2026-12-05');
  makeJpg(path.join(d1, 'shots', 'a.jpg'), 'red');
  makeJpg(path.join(d1, 'shots', 'b.jpg'), 'blue');
  return archive;
}

test('표준 장부는 --보관함과 무관하게 고정이고, --장부로 상한을 우회하지 못한다', (t) => {
  const dir = scratch(t);
  assert.equal(B.DEFAULT_LEDGER_PATH, path.join(B.DEFAULT_ARCHIVE, '기준판_장부.json'));
  const home = path.join(dir, '홈');
  const archive = freeArchive(dir);
  // 가짜 홈의 표준 장부에 이번 주 기록이 있다
  fs.mkdirSync(path.dirname(standardLedger(home)), { recursive: true });
  B.recordDreaminaUsage({ ledgerPath: standardLedger(home), brand: 'pulse', at: new Date(Date.now() - 86400e3) });
  const before = fs.readFileSync(standardLedger(home), 'utf8');

  // 다른 보관함 + 빈 --장부로 바꿔 불러도 표준 장부가 막는다(크레딧 0, 아무것도 만들지 않음)
  const other = path.join(dir, '빈장부.json');
  const out = path.join(dir, '밖');
  const r = runMainWithFakeSeedream(['--브랜드', 'pulse', '--보관함', archive, '--밖', out, '--dreamina', '--장부', other], home, 0);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /주의: --장부/);
  assert.match(r.stdout, /weekly_brand_cap/);
  assert.equal(fs.existsSync(out), false);
  assert.equal(fs.existsSync(other), false);
  assert.equal(fs.readFileSync(standardLedger(home), 'utf8'), before);
});

test('장부가 깨지면 .broken-* 로 떠 두고 종료 코드 2로 멈춘다(빈 장부로 다시 시작하지 않는다)', (t) => {
  const dir = scratch(t);
  const ledgerPath = path.join(dir, '장부.json');
  for (const broken of ['{"runs": [', '{"version":1}', '[]', '']) {
    for (const n of fs.readdirSync(dir)) if (n.includes('.broken-')) fs.rmSync(path.join(dir, n));
    fs.writeFileSync(ledgerPath, broken);
    assert.throws(() => B.loadLedger(ledgerPath), (e) => e.code === 'CORRUPT_LEDGER', JSON.stringify(broken));
    assert.throws(() => B.checkWeeklyDreaminaCap({ ledgerPath, brand: 'pulse' }), (e) => e.code === 'CORRUPT_LEDGER');
    assert.throws(() => B.reserveDreaminaRun({ ledgerPath, brand: 'pulse' }), (e) => e.code === 'CORRUPT_LEDGER');
    const backups = fs.readdirSync(dir).filter((n) => n.startsWith('장부.json.broken-'));
    assert.ok(backups.length >= 1, JSON.stringify(broken));
    assert.equal(fs.readFileSync(path.join(dir, backups[0]), 'utf8'), broken);
    assert.equal(fs.readFileSync(ledgerPath, 'utf8'), broken, '원본은 그대로 둔다');
    assert.equal(fs.existsSync(`${ledgerPath}.lock`), false, '잠금을 남기지 않는다');
  }
  assert.deepEqual(B.loadLedger(path.join(dir, '없는장부.json')), { version: 1, runs: [] }, '파일이 없으면 빈 장부');

  // CLI: 깨진 --장부 → 2, 아무것도 만들지 않음
  const home = path.join(dir, '홈');
  const archive = freeArchive(dir);
  fs.writeFileSync(ledgerPath, '{ 깨짐');
  for (const n of fs.readdirSync(dir)) if (n.includes('.broken-')) fs.rmSync(path.join(dir, n));
  const out = path.join(dir, '밖');
  const r = runCli(['--브랜드', 'shift', '--보관함', archive, '--밖', out, '--dreamina', '--장부', ledgerPath], home);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stdout, /corrupt_ledger/);
  assert.equal(fs.existsSync(out), false);
  assert.ok(fs.readdirSync(dir).some((n) => n.startsWith('장부.json.broken-')));
  // 표준 장부가 깨져도 같다
  const home2 = path.join(dir, '홈2');
  fs.mkdirSync(path.dirname(standardLedger(home2)), { recursive: true });
  fs.writeFileSync(standardLedger(home2), 'null');
  const r2 = runMainWithFakeSeedream(['--브랜드', 'shift', '--보관함', archive, '--밖', out, '--dreamina'], home2, 0);
  assert.equal(r2.status, 2, r2.stderr);
  assert.equal(fs.existsSync(out), false, '시드림그림을 부르지 않았다');
  assert.ok(fs.readdirSync(path.dirname(standardLedger(home2))).some((n) => n.includes('.broken-')));
});

test('예약 후 지출: pending · failed_after_spend가 같은 주 재실행을 막고, cancelled는 막지 않는다', (t) => {
  const dir = scratch(t);
  const ledgerPath = path.join(dir, '장부.json');
  const now = new Date('2026-12-07T10:00:00+09:00');
  const later = new Date(now.getTime() + 2 * 86400e3);

  // 성공: pending → ok
  let calls = 0;
  const ok = B.runDreaminaWithReservation({ ledgerPaths: [ledgerPath], brand: 'synkbrief', date: '2026-12-07', now, run: () => {
    calls += 1;
    const mid = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')).runs;
    assert.equal(mid.length, 1);
    assert.equal(mid[0].status, 'pending', '부르기 전에 pending을 먼저 적는다');
    assert.deepEqual([mid[0].credits, mid[0].images, mid[0].brand, mid[0].date], [9, 1, 'synkbrief', '2026-12-07']);
    assert.match(mid[0].id, /^dr-/);
    assert.equal(fs.existsSync(`${ledgerPath}.lock`), false, '부르는 동안은 잠금을 쥐고 있지 않는다');
    return { status: 0 };
  } });
  assert.equal(ok.ok, true);
  assert.equal(calls, 1);
  assert.equal(JSON.parse(fs.readFileSync(ledgerPath, 'utf8')).runs[0].status, 'ok');
  const again = B.runDreaminaWithReservation({ ledgerPaths: [ledgerPath], brand: 'synkbrief', now: later, run: () => { calls += 1; return { status: 0 }; } });
  assert.equal(again.blocked, true);
  assert.equal(calls, 1, '막히면 부르지 않는다');

  // 실패(종료 코드 1) · 시간 초과(null) · 예외 → failed_after_spend, 같은 주 차단
  for (const [brand, run] of [['yuhobuilds', () => ({ status: 1 })], ['pulse', () => ({ status: null })], ['shift', () => { throw new Error('터짐'); }]]) {
    const r = B.runDreaminaWithReservation({ ledgerPaths: [ledgerPath], brand, now, run });
    assert.equal(r.ok, false, brand);
    assert.equal(r.status, 'failed_after_spend', brand);
    const row = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')).runs.find((x) => x.brand === brand);
    assert.equal(row.status, 'failed_after_spend');
    const cap = B.checkWeeklyDreaminaCap({ ledgerPath, brand, now: later });
    assert.equal(cap.allowed, false, brand);
    assert.equal(cap.lastStatus, 'failed_after_spend');
  }

  // 손으로 넣은 pending 줄도 막는다(실행이 중간에 죽은 경우)
  const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
  ledger.runs.push({ id: 'dr-x', brand: 'synkbrief', at: new Date(later.getTime() + 8 * 86400e3).toISOString(), credits: 9, images: 1, status: 'pending' });
  ledger.runs.push({ id: 'dr-y', brand: 'pulse', at: new Date(later.getTime() + 8 * 86400e3).toISOString(), credits: 9, images: 1, status: 'cancelled' });
  fs.writeFileSync(ledgerPath, JSON.stringify(ledger));
  const future = new Date(later.getTime() + 9 * 86400e3);
  assert.equal(B.checkWeeklyDreaminaCap({ ledgerPath, brand: 'synkbrief', now: future }).allowed, false, 'pending은 막는다');
  assert.equal(B.checkWeeklyDreaminaCap({ ledgerPath, brand: 'pulse', now: future }).allowed, true, 'cancelled는 막지 않는다');

  // 두 장부 중 뒤 장부가 막으면 앞 장부의 예약은 cancelled로 풀고 부르지 않는다
  const a = path.join(dir, 'a.json');
  const b = path.join(dir, 'b.json');
  B.recordDreaminaUsage({ ledgerPath: b, brand: 'shift', at: now });
  const two = B.runDreaminaWithReservation({ ledgerPaths: [a, b], brand: 'shift', now, run: () => { throw new Error('부르면 안 됨'); } });
  assert.equal(two.blocked, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(a, 'utf8')).runs.map((x) => x.status), ['cancelled']);
  assert.equal(B.checkWeeklyDreaminaCap({ ledgerPath: a, brand: 'shift', now }).allowed, true);
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.endsWith('.lock') || n.includes('.tmp-')), []);
});

test('장부 잠금: 살아 있는 PID는 기다린 뒤 LEDGER_LOCKED, 죽은 PID 잠금은 회수, 동시 예약은 한 번만 통과', async (t) => {
  const dir = scratch(t);
  const ledgerPath = path.join(dir, '장부.json');
  const lock = `${ledgerPath}.lock`;
  fs.writeFileSync(lock, `${process.pid}\n`);
  const t0 = Date.now();
  assert.throws(() => B.withLedgerLock(ledgerPath, () => 1, { timeoutMs: 300, retryMs: 20 }), (e) => e.code === 'LEDGER_LOCKED');
  assert.ok(Date.now() - t0 >= 250, '바로 포기하지 않고 다시 해 본다');
  assert.ok(fs.existsSync(lock), '남의 잠금은 지우지 않는다');
  fs.writeFileSync(lock, '999999\n');
  assert.equal(B.withLedgerLock(ledgerPath, () => 'ok'), 'ok', '죽은 PID 잠금은 회수한다');
  assert.equal(fs.existsSync(lock), false);
  assert.throws(() => B.withLedgerLock(ledgerPath, () => { throw new Error('안에서 실패'); }), /안에서 실패/);
  assert.equal(fs.existsSync(lock), false, '실패해도 잠금을 푼다');

  // 프로세스 여러 개가 같은 순간에 예약 — 정확히 하나만 pending을 얻는다
  const { spawn } = require('node:child_process');
  const go = Date.now() + 1500;
  const code = `
    const B = require(${JSON.stringify(path.join(ROOT, 'tools', '디자인기준판.js'))});
    while (Date.now() < ${go}) {}
    const r = B.reserveDreaminaRun({ ledgerPath: ${JSON.stringify(ledgerPath)}, brand: 'pulse', date: '2026-12-07', lockOptions: { timeoutMs: 20000, retryMs: 5 } });
    process.stdout.write(r.reserved ? 'R' : 'B');`;
  const outs = await Promise.all(Array.from({ length: 6 }, () => new Promise((resolve, reject) => {
    const c = spawn(process.execPath, ['-e', code], { cwd: ROOT });
    let s = '';
    let err = '';
    c.stdout.on('data', (d) => { s += d; });
    c.stderr.on('data', (d) => { err += d; });
    c.on('close', (status) => (status === 0 ? resolve(s) : reject(new Error(err))));
  })));
  assert.equal(outs.filter((s) => s === 'R').length, 1, outs.join(','));
  assert.equal(outs.filter((s) => s === 'B').length, 5, outs.join(','));
  const runs = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')).runs;
  assert.deepEqual(runs.map((r) => r.status), ['pending']);
  assert.equal(fs.existsSync(lock), false);
});

test('CLI 유료 경로(가짜 시드림그림): 성공은 JSON · MD 둘 다 9크레딧, 실패는 failed_after_spend로 남기고 재실행 차단', (t) => {
  const dir = scratch(t);
  const home = path.join(dir, '홈');
  const archive = freeArchive(dir);
  const out = path.join(dir, '밖');
  const ok = runMainWithFakeSeedream(['--브랜드', 'synkbrief', '--보관함', archive, '--밖', out, '--날짜', '2026-12-07', '--dreamina', '--json'], home, 0);
  assert.equal(ok.status, 0, ok.stderr);
  const s = JSON.parse(ok.stdout.trim().split('\n').pop());
  assert.deepEqual([s.dreamina, s.creditsUsed, s.dreaminaImages], ['done', 9, ['기준판_synkbrief_2026-12-07_1.png']]);
  const doc = JSON.parse(fs.readFileSync(path.join(out, '기준판_synkbrief_2026-12-07.json'), 'utf8'));
  assert.equal(doc.mode, 'dreamina');
  assert.equal(doc.creditsUsed, 9);
  assert.deepEqual(doc.dreamina.images, ['기준판_synkbrief_2026-12-07_1.png']);
  assert.equal(doc.boardSha256, require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(out, '기준판_synkbrief_2026-12-07.jpg'))).digest('hex'));
  const md = fs.readFileSync(path.join(out, '기준판_synkbrief_2026-12-07.md'), 'utf8');
  assert.match(md, /- 방식: Dreamina 1장 추가 · 쓴 크레딧 9/);
  assert.match(md, /- Dreamina 그림: `기준판_synkbrief_2026-12-07_1\.png`/);
  assert.deepEqual(fs.readdirSync(out).filter((n) => n.startsWith('.stage-') || n.includes('.tmp-')), []);
  const ledger = JSON.parse(fs.readFileSync(standardLedger(home), 'utf8'));
  assert.deepEqual(ledger.runs.map((r) => [r.brand, r.status, r.credits]), [['synkbrief', 'ok', 9]]);

  // 같은 주 다시 → 2, 시드림그림을 부르지 않는다
  const first = fakeCalls(home);
  assert.equal(first.length, 1);
  assert.match(first[0].runDir, /^\.dreamina-run-\d+-\d+$/, '실행 전용 폴더로 넘긴다');
  assert.equal(first[0].promptDir, first[0].runDir, '지시문도 실행 전용 폴더에 쓴다');
  assert.equal(first[0].finalHasPrompt, false, '예약 확정 전 · 실행 중에는 최종 폴더에 지시문을 쓰지 않는다');
  assert.equal(fs.readFileSync(path.join(out, '기준판_synkbrief_2026-12-07_dreamina.txt'), 'utf8'), first[0].prompt, '성공 뒤 지시문을 최종 위치로 옮긴다');
  assert.deepEqual(fs.readdirSync(out).filter((n) => n.startsWith('.dreamina-run-') || n.includes('.bak-') || n.endsWith('.lock')), []);
  const calledBefore = fakeCalls(home).length;
  const again = runMainWithFakeSeedream(['--브랜드', 'synkbrief', '--보관함', archive, '--밖', path.join(dir, '밖2'), '--dreamina'], home, 0);
  assert.equal(again.status, 2, again.stderr);
  assert.equal(fakeCalls(home).length, calledBefore);

  // 다른 브랜드 실패 → 1, 장부에 failed_after_spend, MD는 실패를 정직하게 적는다, 같은 주 재실행 2
  const out3 = path.join(dir, '밖3');
  const bad = runMainWithFakeSeedream(['--브랜드', 'pulse', '--보관함', archive, '--밖', out3, '--날짜', '2026-12-07', '--dreamina'], home, 1);
  assert.equal(bad.status, 1, bad.stderr);
  assert.match(bad.stderr, /failed_after_spend/);
  const l2 = JSON.parse(fs.readFileSync(standardLedger(home), 'utf8'));
  assert.equal(l2.runs.find((r) => r.brand === 'pulse').status, 'failed_after_spend');
  const doc3 = JSON.parse(fs.readFileSync(path.join(out3, '기준판_pulse_2026-12-07.json'), 'utf8'));
  assert.equal(doc3.creditsUsed, 0);
  assert.equal(doc3.dreamina.status, 'failed_after_spend');
  assert.match(fs.readFileSync(path.join(out3, '기준판_pulse_2026-12-07.md'), 'utf8'), /Dreamina 실패/);
  const retry = runMainWithFakeSeedream(['--브랜드', 'pulse', '--보관함', archive, '--밖', path.join(dir, '밖4'), '--dreamina'], home, 0);
  assert.equal(retry.status, 2, retry.stderr);
});

test('개인 경로는 객체 칸에서 먼저 지워 JSON이 깨지지 않고, JPG 카드 · 지시문 · JSON · MD 어디에도 남지 않는다', async (t) => {
  const dir = scratch(t);
  const home = path.join(dir, '홈');
  const archive = path.join(dir, '보관함');
  const secretWin = 'C:\\Users\\tester\\secret\\memo.txt';
  writeJson(path.join(archive, '2026-12-05', '판.json'), [
    row('awwwards:pathy', `Pathy ${secretWin}`, 'Bold statement "/home/reviewer" grid', { how: `제목을 크게 — 원본은 ${secretWin}에 있다`, risk: '"/home/reviewer"의 회색 글' }),
    row('awwwards:other', 'Other', 'quiet minimal /Users/someone/x'),
  ]);
  writeJson(path.join(archive, '2026-12-05', '실측.json'), {});
  // 가짜 홈에서는 크롬을 띄우지 않도록 캡처 2장을 둬 ffmpeg 타일로 만든다(카드 HTML은 아래 boardHtml로 따로 본다)
  makeJpg(path.join(archive, '2026-12-05', 'shots', 'awwwards-pathy.jpg'), 'red');
  makeJpg(path.join(archive, '2026-12-05', 'shots', 'awwwards-other.jpg'), 'blue');
  const refs = B.collectRecentReferences({ archiveDir: archive, date: '2026-12-07' });
  for (const r of refs) for (const k of ['title', 'intro', 'adopt', 'avoid', 'source']) assertNoPersonalPaths(String(r[k] ?? ''), `${r.id}.${k}`);
  assert.match(refs.find((r) => r.id === 'awwwards:pathy').avoid, /^"~"의 회색 글$/, '큰따옴표를 망가뜨리지 않는다');
  // validateTakeaways도 검사 전에 지운다
  const raw = [{ id: 'x', adopt: `a ${secretWin}`, avoid: '"/home/reviewer"' }];
  assert.ok(B.validateTakeaways(raw).ok);
  assertNoPersonalPaths(JSON.stringify(raw), 'validateTakeaways');
  assertNoPersonalPaths(B.boardHtml({ brand: 'pulse', date: '2026-12-07', refs, ours: [] }), 'card html');

  const out = path.join(dir, '밖');
  const r = runCli(['--브랜드', 'pulse', '--보관함', archive, '--밖', out, '--날짜', '2026-12-07', '--dreamina', '--드라이런', '--json'], home);
  assert.equal(r.status, 0, r.stderr);
  const s = JSON.parse(r.stdout.trim().split('\n').pop());
  const jsonText = fs.readFileSync(path.join(out, s.json), 'utf8');
  const doc = JSON.parse(jsonText);
  assert.equal(doc.references.find((x) => x.id === 'awwwards:pathy').avoid, '"~"의 회색 글');
  assert.equal(doc.mode, 'dreamina-dry-run');
  for (const f of [s.json, s.md, s.dreaminaPrompt]) assertNoPersonalPaths(fs.readFileSync(path.join(out, f), 'utf8'), f);
  assert.match(fs.readFileSync(path.join(out, s.md), 'utf8'), /- 방식: Dreamina 드라이런 · 쓴 크레딧 0/);
  assert.equal(doc.board.method, 'ffmpeg-tile');
  assert.deepEqual([...fs.readFileSync(path.join(out, s.board)).subarray(0, 3)], [0xff, 0xd8, 0xff]);
});

test('% 가 든 경로 · 실측.json이 {}여도 기준판을 만들고, ffmpeg가 실패하면 카드 판으로 폴백한다', async (t) => {
  const dir = scratch(t);
  assert.equal(B.buildDesignBoard, B.buildBoard, 'buildDesignBoard 별칭');
  const archive = path.join(dir, '보관%d함');
  const d1 = path.join(archive, '2026-12-05');
  makeJpg(path.join(d1, 'shots', 'awwwards-a.jpg'), 'red');
  makeJpg(path.join(d1, 'shots', 'awwwards-b.jpg'), 'blue');
  writeJson(path.join(d1, '판.json'), [row('awwwards:a', 'A', 'quiet'), row('awwwards:b', 'B', 'bold')]);
  writeJson(path.join(d1, '실측.json'), {});
  const out = path.join(dir, '밖%d%03d');
  const r = await B.buildDesignBoard({ brand: 'pulse', archiveDir: archive, outDir: out, date: '2026-12-07' });
  assert.equal(r.doc.board.method, 'ffmpeg-tile');
  const jpg = fs.readFileSync(r.jpg);
  assert.deepEqual([...jpg.subarray(0, 3)], [0xff, 0xd8, 0xff]);
  assert.deepEqual(B.jpegSize(jpg), { width: 1920, height: 720 });
  assert.deepEqual(fs.readdirSync(out).sort(), ['기준판_pulse_2026-12-07.jpg', '기준판_pulse_2026-12-07.json', '기준판_pulse_2026-12-07.md']);

  // ffmpeg가 없거나 실패하면 카드 판으로 폴백
  const old = process.env.FFMPEG_PATH;
  process.env.FFMPEG_PATH = process.execPath; // node -version은 0이 아니라 ffmpegPath()가 null → 카드 판
  t.after(() => { if (old === undefined) delete process.env.FFMPEG_PATH; else process.env.FFMPEG_PATH = old; });
  const out2 = path.join(dir, '밖2');
  const r2 = await B.buildBoard({ brand: 'pulse', archiveDir: archive, outDir: out2, date: '2026-12-07' });
  assert.equal(r2.doc.board.method, 'playwright-card');
  assert.deepEqual(B.jpegSize(fs.readFileSync(r2.jpg)), { width: 1920, height: 1080 });
});

test('composeFreeTileBoard가 던지면 buildBoard가 카드 판으로 이어 간다', async (t) => {
  const dir = scratch(t);
  const archive = path.join(dir, '보관함');
  const d1 = path.join(archive, '2026-12-05');
  makeJpg(path.join(d1, 'shots', 'awwwards-a.jpg'), 'red');
  // 확장자는 그림인데 내용이 깨진 파일 → ffmpeg 합성 실패
  fs.writeFileSync(path.join(d1, 'shots', 'awwwards-b.jpg'), 'not a jpeg');
  writeJson(path.join(d1, '판.json'), [row('awwwards:a', 'A', 'quiet'), row('awwwards:b', 'B', 'bold')]);
  const r = await B.buildBoard({ brand: 'shift', archiveDir: archive, outDir: path.join(dir, '밖'), date: '2026-12-07' });
  assert.equal(r.doc.board.method, 'playwright-card');
  assert.equal(r.doc.board.fallbackFrom.method, 'ffmpeg-tile');
  assertNoPersonalPaths(JSON.stringify(r.doc), 'fallback reason');
  assert.deepEqual(fs.readdirSync(path.join(dir, '밖')).filter((n) => n.startsWith('.stage-')), []);
});

test('카드 판 소개글은 낱말 중간에서 끊지 않는다', () => {
  assert.equal(B.truncateWords('짧은 글', 120), '짧은 글');
  const intro = 'An independent design studio crafting brand identities, websites and a playful portfolio. A second sentence goes on and on.';
  const cut = B.truncateWords(intro, 90);
  assert.ok(cut.endsWith('…'));
  assert.ok(!/portfolio\. A…$/.test(cut), cut);
  assert.ok(intro.startsWith(cut.slice(0, -1)), cut);
  assert.match(cut, /\S…$/);
  assert.equal(B.truncateWords('abcdefghij', 5), 'abcde…', '공백이 없으면 글자 수로 자른다');
});

test('장부 줄 단위 엄격 검증: 깨진 pending 줄(at: "bad") 등은 조용히 건너뛰지 않고 CORRUPT_LEDGER(종료 2)로 막는다', (t) => {
  const dir = scratch(t);
  const ledgerPath = path.join(dir, '장부.json');
  const good = { id: 'dr-a', brand: 'pulse', at: '2026-12-01T01:00:00.000Z', credits: 9, images: 1, status: 'ok' };
  for (const [label, bad] of [
    ['at: bad pending', { id: 'dr-x', brand: 'synkbrief', at: 'bad', credits: 9, images: 1, status: 'pending' }],
    ['at 없음', { id: 'dr-x', brand: 'synkbrief', status: 'pending' }],
    ['at 숫자', { id: 'dr-x', brand: 'synkbrief', at: 1765000000000, status: 'pending' }],
    ['brand 빈 글', { id: 'dr-x', brand: ' ', at: '2026-12-01T01:00:00.000Z', status: 'pending' }],
    ['brand 없음', { id: 'dr-x', at: '2026-12-01T01:00:00.000Z', status: 'pending' }],
    ['모르는 status', { id: 'dr-x', brand: 'synkbrief', at: '2026-12-01T01:00:00.000Z', status: 'done' }],
    ['null 줄', null],
    ['문자열 줄', 'pending'],
    ['배열 줄', ['synkbrief']],
  ]) {
    for (const n of fs.readdirSync(dir)) if (n.includes('.broken-')) fs.rmSync(path.join(dir, n));
    const text = JSON.stringify({ version: 1, runs: [good, bad] });
    fs.writeFileSync(ledgerPath, text);
    assert.throws(() => B.loadLedger(ledgerPath), (e) => e.code === 'CORRUPT_LEDGER' && /번째 줄/.test(e.message), label);
    assert.throws(() => B.checkWeeklyDreaminaCap({ ledgerPath, brand: 'synkbrief' }), (e) => e.code === 'CORRUPT_LEDGER', label);
    assert.throws(() => B.reserveDreaminaRun({ ledgerPath, brand: 'synkbrief' }), (e) => e.code === 'CORRUPT_LEDGER', label);
    const backups = fs.readdirSync(dir).filter((n) => n.startsWith('장부.json.broken-'));
    assert.ok(backups.length >= 1, label);
    assert.equal(fs.readFileSync(path.join(dir, backups[0]), 'utf8'), text, label);
    assert.equal(fs.readFileSync(ledgerPath, 'utf8'), text, `${label}: 원본은 그대로`);
    assert.equal(fs.existsSync(`${ledgerPath}.lock`), false);
  }
  // 상태가 없는 옛 줄(ok로 본다) · cancelled 줄은 정상
  fs.writeFileSync(ledgerPath, JSON.stringify({ version: 1, runs: [good, { brand: 'shift', at: '2026-12-01T01:00:00.000Z', credits: 9 }, { ...good, id: 'dr-c', status: 'cancelled' }] }));
  assert.equal(B.loadLedger(ledgerPath).runs.length, 3);
  assert.equal(B.checkWeeklyDreaminaCap({ ledgerPath, brand: 'shift', now: new Date('2026-12-03T00:00:00Z') }).allowed, false, '상태 없는 옛 줄은 막는다');
  assert.equal(B.ledgerRowProblem(good), '');

  // CLI: 깨진 pending 줄이 든 --장부 → 2, 아무것도 만들지 않고 시드림그림을 부르지 않는다
  const home = path.join(dir, '홈');
  const archive = freeArchive(dir);
  fs.writeFileSync(ledgerPath, JSON.stringify({ version: 1, runs: [{ id: 'dr-x', brand: 'synkbrief', at: 'bad', credits: 9, images: 1, status: 'pending' }] }));
  const out = path.join(dir, '밖');
  const r = runMainWithFakeSeedream(['--브랜드', 'synkbrief', '--보관함', archive, '--밖', out, '--dreamina', '--장부', ledgerPath], home, 0);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stdout, /corrupt_ledger/);
  assert.equal(fs.existsSync(out), false);
  assert.deepEqual(fakeCalls(home), []);
});

test('스테일 잠금 회수: 빈 잠금 · 30초 넘게 묵은 잠금은 원자적으로 회수하고, 풀 때는 내 잠금만 지운다', async (t) => {
  const dir = scratch(t);
  const ledgerPath = path.join(dir, '장부.json');
  const lock = `${ledgerPath}.lock`;
  const leftovers = () => fs.readdirSync(dir).filter((n) => n.includes('.stale-') || n.includes('.new-'));

  // 빈 잠금(만든 직후 죽음) · PID를 못 읽는 잠금 · PID 0
  for (const body of ['', '\n', 'abc\n', '0\n']) {
    fs.writeFileSync(lock, body);
    assert.equal(B.withLedgerLock(ledgerPath, () => 'ok', { timeoutMs: 300, retryMs: 10 }), 'ok', JSON.stringify(body));
    assert.equal(fs.existsSync(lock), false);
  }
  // 살아 있는 PID라도 30초 넘게 묵은 잠금은 회수한다
  fs.writeFileSync(lock, `${process.pid}\n2026-01-01T00:00:00.000Z\n`);
  const old = new Date(Date.now() - 60000);
  fs.utimesSync(lock, old, old);
  assert.equal(B.withLedgerLock(ledgerPath, () => 'ok', { timeoutMs: 300, retryMs: 10 }), 'ok');
  // 갓 만든 살아 있는 잠금은 회수하지 않는다
  fs.writeFileSync(lock, `${process.pid}\n`);
  assert.throws(() => B.withLedgerLock(ledgerPath, () => 1, { timeoutMs: 150, retryMs: 10 }), (e) => e.code === 'LEDGER_LOCKED');
  assert.ok(fs.existsSync(lock));
  fs.rmSync(lock);
  assert.equal(B.LOCK_STALE_MS, 30000);

  // 잠금을 쥔 동안 잠금 파일 내용은 PID · 시각 · 토큰이 다 적혀 있다(빈 잠금으로 보이는 순간이 없다)
  B.withLedgerLock(ledgerPath, () => {
    const [pid, at, token] = fs.readFileSync(lock, 'utf8').split('\n');
    assert.deepEqual([Number(pid), Number.isFinite(Date.parse(at)), /^[0-9a-f]{16}$/.test(token)], [process.pid, true, true]);
  });
  // 그사이 다른 실행이 잠금을 새로 세웠으면(내 잠금이 스테일로 회수된 경우) 풀 때 남의 잠금을 지우지 않는다
  B.withLedgerLock(ledgerPath, () => { fs.writeFileSync(lock, '424242\n2026-12-07T00:00:00.000Z\nffffffffffffffff\n'); });
  assert.equal(fs.readFileSync(lock, 'utf8').split('\n')[0], '424242', '남의 잠금은 남긴다');
  fs.rmSync(lock);
  assert.deepEqual(leftovers(), []);

  // 죽은 PID 잠금을 여러 프로세스가 동시에 봐도 정확히 하나씩만 잠금 안에 들어간다(겹침 0)
  const { spawn } = require('node:child_process');
  fs.writeFileSync(lock, '999999\n');
  const counter = path.join(dir, '안.txt');
  const go = Date.now() + 1500;
  const code = `
    const B = require(${JSON.stringify(path.join(ROOT, 'tools', '디자인기준판.js'))});
    const fs = require('node:fs');
    while (Date.now() < ${go}) {}
    for (let i = 0; i < 5; i += 1) B.withLedgerLock(${JSON.stringify(ledgerPath)}, () => {
      fs.appendFileSync(${JSON.stringify(counter)}, '+');
      const t = Date.now() + 15; while (Date.now() < t) {}
      fs.appendFileSync(${JSON.stringify(counter)}, '-');
    }, { timeoutMs: 30000, retryMs: 3 });`;
  await Promise.all(Array.from({ length: 5 }, () => new Promise((resolve, reject) => {
    const c = spawn(process.execPath, ['-e', code], { cwd: ROOT });
    let err = '';
    c.stderr.on('data', (d) => { err += d; });
    c.on('close', (status) => (status === 0 ? resolve() : reject(new Error(err))));
  })));
  assert.equal(fs.readFileSync(counter, 'utf8'), '+-'.repeat(25), '잠금 구간이 겹치지 않는다');
  assert.equal(fs.existsSync(lock), false);
  assert.deepEqual(leftovers(), []);
});

test('scrubPaths: 홈 밖 임의 드라이브 경로(D:\\개인작업\\원본.png)도 [PATH]로 지워 JSON · MD · 카드 · 지시문에 남지 않는다', async (t) => {
  assert.equal(B.scrubPaths('D:\\개인작업\\원본.png'), '[PATH]');
  assert.equal(B.scrubPaths('원본은 D:\\개인작업\\원본.png 에 있다'), '원본은 [PATH] 에 있다');
  assert.equal(B.scrubPaths('E:/작업/a.jpg, "F:\\x\\y.png"'), '[PATH], "[PATH]"');
  assert.equal(B.scrubPaths('https://www.awwwards.com/sites/a'), 'https://www.awwwards.com/sites/a', 'URL은 드라이브가 아니다');
  assert.equal(B.scrubPaths('file:///C:/x 와 시각 10:30'), 'file:///[PATH] 와 시각 10:30');
  assert.equal(B.scrubPaths('C:\\Users\\someone\\Documents\\x.jpg'), '~\\Documents\\x.jpg', '홈 경로는 그대로 ~');

  const dir = scratch(t);
  const home = path.join(dir, '홈');
  const archive = path.join(dir, '보관함');
  const secret = 'D:\\개인작업\\원본.png';
  writeJson(path.join(archive, '2026-12-05', '판.json'), [
    row('awwwards:drive', `Drive ${secret}`, `quiet minimal ${secret}`, { how: `제목을 크게 — 원본은 ${secret}에 있다`, risk: `${secret}의 회색 글` }),
    row('awwwards:other', 'Other', 'bold statement'),
  ]);
  makeJpg(path.join(archive, '2026-12-05', 'shots', 'awwwards-drive.jpg'), 'red');
  makeJpg(path.join(archive, '2026-12-05', 'shots', 'awwwards-other.jpg'), 'blue');
  const DRIVE = /[A-Za-z]:[\\/]/;
  const refs = B.collectRecentReferences({ archiveDir: archive, date: '2026-12-07' });
  for (const r of refs) for (const k of ['title', 'intro', 'adopt', 'avoid']) assert.doesNotMatch(String(r[k] ?? ''), DRIVE, `${r.id}.${k}`);
  assert.equal(refs.find((r) => r.id === 'awwwards:drive').avoid, '[PATH]의 회색 글');
  assert.doesNotMatch(B.boardHtml({ brand: 'pulse', date: '2026-12-07', refs, ours: [] }).replace(/data:[^'")]+/g, ''), DRIVE, 'card html');
  assert.doesNotMatch(B.dreaminaPrompt({ brand: 'pulse', date: '2026-12-07', refs: [{ adopt: `가져올 것 ${secret}` }] }), DRIVE);

  const out = path.join(dir, '밖');
  const r = runCli(['--브랜드', 'pulse', '--보관함', archive, '--밖', out, '--날짜', '2026-12-07', '--dreamina', '--드라이런', '--json'], home);
  assert.equal(r.status, 0, r.stderr);
  const s = JSON.parse(r.stdout.trim().split('\n').pop());
  for (const f of [s.json, s.md, s.dreaminaPrompt]) {
    const text = fs.readFileSync(path.join(out, f), 'utf8');
    assert.ok(!text.includes('개인작업'), f);
    assert.doesNotMatch(text.replace(/https?:\/\/\S+/g, ''), DRIVE, f);
  }
  assert.match(fs.readFileSync(path.join(out, s.json), 'utf8'), /\[PATH\]/);
});

test('Dreamina: 시드림그림이 종료 코드 0이어도 새 그림이 0장(또는 빈 파일)이면 failed_after_spend · 종료 1', (t) => {
  const dir = scratch(t);
  const home = path.join(dir, '홈');
  const archive = freeArchive(dir);
  for (const [brand, opts] of [['synkbrief', { images: 0 }], ['yuhobuilds', { images: 1, empty: true }]]) {
    const out = path.join(dir, `밖-${brand}`);
    const r = runMainWithFakeSeedream(['--브랜드', brand, '--보관함', archive, '--밖', out, '--날짜', '2026-12-07', '--dreamina', '--json'], home, 0, opts);
    assert.equal(r.status, 1, `${brand}: ${r.stderr}`);
    assert.match(r.stderr, /0장/);
    const s = JSON.parse(r.stdout.trim().split('\n').pop());
    assert.deepEqual([s.ok, s.dreamina, s.creditsUsed], [false, 'failed_after_spend', 0]);
    const row = JSON.parse(fs.readFileSync(standardLedger(home), 'utf8')).runs.find((x) => x.brand === brand);
    assert.equal(row.status, 'failed_after_spend', brand);
    const doc = JSON.parse(fs.readFileSync(path.join(out, `기준판_${brand}_2026-12-07.json`), 'utf8'));
    assert.deepEqual([doc.creditsUsed, doc.dreamina.status, doc.dreamina.images], [0, 'failed_after_spend', []]);
    assert.match(fs.readFileSync(path.join(out, `기준판_${brand}_2026-12-07.md`), 'utf8'), /Dreamina 실패/);
    assert.deepEqual(fs.readdirSync(out).filter((n) => /\.(png|jpe?g|webp)$/i.test(n) && n !== `기준판_${brand}_2026-12-07.jpg`), [], '그림을 최종 위치에 두지 않는다');
    assert.deepEqual(fs.readdirSync(out).filter((n) => n.startsWith('.dreamina-run-')), [], '전용 폴더를 치운다');
    // 같은 주 재실행은 막힌다
    const again = runMainWithFakeSeedream(['--브랜드', brand, '--보관함', archive, '--밖', path.join(dir, `again-${brand}`), '--dreamina'], home, 0);
    assert.equal(again.status, 2, again.stderr);
  }
  assert.equal(fakeCalls(home).length, 2, '재실행에서는 시드림그림을 부르지 않는다');

  // 실행 단위: verified:false면 status 0이어도 ok가 아니다
  const ledgerPath = path.join(dir, '단위장부.json');
  const r = B.runDreaminaWithReservation({ ledgerPaths: [ledgerPath], brand: 'shift', run: () => ({ status: 0, verified: false }) });
  assert.deepEqual([r.ok, r.status], [false, 'failed_after_spend']);
  const imgDir = path.join(dir, '그림');
  fs.mkdirSync(imgDir);
  fs.writeFileSync(path.join(imgDir, 'a.png'), 'x');
  fs.writeFileSync(path.join(imgDir, 'b.webp'), '');
  fs.writeFileSync(path.join(imgDir, 'c.txt'), 'x');
  assert.deepEqual(B.newImagesIn(imgDir), ['a.png']);
});

test('기준판 다중 파일 커밋: 중간 실패면 옮긴 것을 지우고 옛 JPG · MD · JSON을 되살려 해시가 어긋나지 않는다', async (t) => {
  const dir = scratch(t);
  // 단위: commitAtomicGroup
  const files = ['a.jpg', 'a.md', 'a.json'];
  const stage = path.join(dir, 'stage');
  const out = path.join(dir, 'out');
  fs.mkdirSync(stage);
  fs.mkdirSync(out);
  for (const f of files) { fs.writeFileSync(path.join(out, f), `old ${f}`); fs.writeFileSync(path.join(stage, f), `new ${f}`); }
  const pairs = files.map((f) => [path.join(stage, f), path.join(out, f)]);
  let moves = 0;
  const failSecond = (from, to) => {
    if (from.startsWith(stage)) { moves += 1; if (moves === 2) { const e = new Error('디스크 가득'); e.code = 'ENOSPC'; throw e; } }
    fs.renameSync(from, to);
  };
  assert.throws(() => B.commitAtomicGroup(pairs, { rename: failSecond }), /디스크 가득/);
  for (const f of files) assert.equal(fs.readFileSync(path.join(out, f), 'utf8'), `old ${f}`, `${f} 원복`);
  assert.deepEqual(fs.readdirSync(out).filter((n) => n.includes('.bak-')), []);
  // 대상이 없던 자리에서 실패하면 옮긴 것을 지워 반쪽 묶음을 남기지 않는다
  const out2 = path.join(dir, 'out2');
  fs.mkdirSync(out2);
  moves = 0;
  assert.throws(() => B.commitAtomicGroup(files.map((f) => [path.join(stage, f), path.join(out2, f)]), { rename: failSecond }));
  assert.deepEqual(fs.readdirSync(out2), []);
  // 성공하면 새것으로 바뀌고 .bak-<pid>가 남지 않는다
  for (const f of files) fs.writeFileSync(path.join(stage, f), `new ${f}`);
  assert.deepEqual(B.commitAtomicGroup(pairs).backedUp, 3);
  for (const f of files) assert.equal(fs.readFileSync(path.join(out, f), 'utf8'), `new ${f}`);
  assert.deepEqual(fs.readdirSync(out).filter((n) => n.includes('.bak-')), []);

  // 통합: 기준판을 한 번 만든 뒤, 다시 만들다 JSON 옮기기에서 실패 → 옛 묶음 그대로, JSON의 boardSha256이 JPG와 맞다
  const archive = freeArchive(dir);
  const board = path.join(dir, '기준판');
  const first = await B.buildBoard({ brand: 'pulse', archiveDir: archive, outDir: board, date: '2026-12-07' });
  const before = Object.fromEntries(fs.readdirSync(board).map((n) => [n, fs.readFileSync(path.join(board, n))]));
  const p = await B.prepareBoard({ brand: 'pulse', archiveDir: archive, outDir: board, date: '2026-12-07', oursImages: [path.join(archive, '2026-12-05', 'shots', 'a.jpg')] });
  p.writeDocs({ mode: 'free', creditsUsed: 0 });
  const failJson = (from, to) => { if (from.includes('.stage-') && to.endsWith('.json')) throw Object.assign(new Error('JSON 옮기기 실패'), { code: 'EIO' }); fs.renameSync(from, to); };
  assert.throws(() => p.commit({ rename: failJson }), /JSON 옮기기 실패/);
  p.discard();
  assert.deepEqual(fs.readdirSync(board).sort(), Object.keys(before).sort(), '남은 파일이 같다(.bak · .lock · .stage 없음)');
  for (const [n, buf] of Object.entries(before)) assert.ok(fs.readFileSync(path.join(board, n)).equals(buf), `${n} 원복`);
  const doc = JSON.parse(fs.readFileSync(first.jsonPath, 'utf8'));
  assert.equal(doc.boardSha256, require('node:crypto').createHash('sha256').update(fs.readFileSync(first.jpg)).digest('hex'));
  assert.deepEqual(doc.ours, [], '새 묶음(우리본 있음)이 섞이지 않았다');

  // 같은 (브랜드, 날짜) 묶음을 다른 실행이 커밋 중이면(.board-<브랜드>-<날짜>.lock) 기다린 뒤 BOARD_LOCKED
  const p2 = await B.prepareBoard({ brand: 'pulse', archiveDir: archive, outDir: board, date: '2026-12-07' });
  const boardLock = path.join(board, '.board-pulse-2026-12-07.lock');
  fs.writeFileSync(boardLock, `${process.pid}\n`);
  try {
    assert.throws(() => B.withFileLock(boardLock, () => 1, { timeoutMs: 100, retryMs: 10, code: 'BOARD_LOCKED' }), (e) => e.code === 'BOARD_LOCKED');
  } finally {
    fs.rmSync(boardLock);
  }
  const r2 = p2.commit();
  assert.ok(fs.existsSync(r2.jsonPath));
  assert.deepEqual(fs.readdirSync(board).filter((n) => n.startsWith('.')), []);
});

test('카드 기준판: 긴 가져올 것 · 버릴 것은 110자 안팎에서 낱말 경계 「…」로 줄이고, 카드 안에서 줄 중간이 잘리지 않는다', async () => {
  const long = (k) => `${k} 첫 화면에서 제목 한 줄을 크게 두고 나머지 설명은 작게 눌러 위계를 만든다. `.repeat(6).trim();
  const mk = (n, withShot) => Array.from({ length: n }, (_, i) => ({
    id: `r${i}`, title: `아주 긴 참고 제목이 카드 폭을 넘어가는 경우 ${i} `.repeat(3), source: 'Awwwards 오늘의 사이트', image: null,
    intro: withShot ? '' : 'An independent studio with playful interactions and analog textures. '.repeat(3),
    measured: { 제목: { 글꼴: 'Inter', 크기: 96, 굵기: 800 } }, adopt: long(`가져올 ${i}`), avoid: long(`버릴 ${i}`), needsReview: true,
  }));
  const html = B.boardHtml({ brand: 'shift', date: '2026-12-07', refs: mk(6, false), ours: [] });
  assert.ok(!html.includes(long('가져올 0')), '전문은 카드에 싣지 않는다');
  const shown = /<p class="ok">([^<]*)<\/p>/.exec(html)[1];
  assert.ok(shown.endsWith('…') && [...shown].length <= B.CARD_TEXT_MAX + 1, shown);
  assert.ok(long('가져올 0').startsWith(shown.slice(0, -1)), '앞부분 그대로 · 낱말 경계');
  assert.match(shown, /\S…$/);

  const { launchChromium } = require('../tools/lib/인포그래픽SVG틀.js');
  const browser = await launchChromium();
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.route(/^https?:/, (route) => route.abort());
    for (const n of [1, 2, 4, 5, 6]) {
      await page.setContent(B.boardHtml({ brand: 'shift', date: '2026-12-07', refs: mk(n, n % 2 === 0), ours: [] }));
      const res = await page.evaluate(async () => {
        await document.fonts.ready;
        return [...document.querySelectorAll('.card')].map((card) => {
          const c = card.getBoundingClientRect();
          const inner = c.bottom - parseFloat(getComputedStyle(card).paddingBottom) - parseFloat(getComputedStyle(card).borderBottomWidth);
          const kids = [...card.children].map((el) => {
            const r = el.getBoundingClientRect();
            const lh = parseFloat(getComputedStyle(el).lineHeight) || 0;
            return { tag: `${el.tagName}.${el.className}`, bottom: r.bottom, h: r.height, lh };
          });
          return { inner, kids };
        });
      });
      assert.equal(res.length, n);
      for (const card of res) {
        for (const k of card.kids) {
          assert.ok(k.bottom <= card.inner + 0.5, `${n}장 카드: ${k.tag} 아래 ${k.bottom.toFixed(1)} > 카드 안쪽 ${card.inner.toFixed(1)}`);
          if (/^P\./.test(k.tag) && k.lh) {
            const lines = k.h / k.lh;
            assert.ok(Math.abs(lines - Math.round(lines)) < 0.05, `${n}장 카드: ${k.tag} 높이 ${k.h}가 줄 높이 ${k.lh}의 정수배(줄 중간 잘림 없음)`);
          }
        }
      }
    }
  } finally {
    await browser.close();
  }
});
