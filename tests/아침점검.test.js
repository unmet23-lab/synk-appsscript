'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 아침점검 = require('../tools/아침점검.js');
const { 게시표지점검 } = require('../tools/lib/게시표지점검.js');

function 임시장환경(nowIso = '2026-12-01T00:00:00.000Z') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-morning-'));
  const backupFile = path.join(dir, 'backup-health.json');
  const opsFile = path.join(dir, 'ops-status.json');
  const gitLockFile = path.join(dir, 'git잠금치움.jsonl');
  const 점검방 = path.join(dir, 'morning-state');

  const now = new Date(nowIso);
  const recent = new Date(now.getTime() - 5 * 60_000).toISOString();

  fs.writeFileSync(backupFile, JSON.stringify({
    schemaVersion: 1,
    checkedAt: recent,
    components: [
      { id: 'server', label: '매일 백업', status: 'healthy', lastSuccessAt: recent, codes: [] },
      { id: 'onedrive', label: 'OneDrive', status: 'healthy', lastSuccessAt: recent, codes: [] },
    ],
  }), 'utf8');

  fs.writeFileSync(opsFile, JSON.stringify({
    schemaVersion: 1,
    checkedAt: recent,
    state: 'ok',
    behind: 0,
    unpushed: [],
    head: 'abc1234',
  }), 'utf8');

  const healthySns = async () => ({
    appRunning: true,
    connections: [{ platform: 'youtube', state: 'connected', checkedAt: recent }],
    inbox: [],
    jobs: { total: 2, overdue: 0, recentFailed: 0 },
  });

  return {
    dir, backupFile, opsFile, gitLockFile, 점검방, now, recent, healthySns,
    지우기: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

test('모두 정상이면 텔레그램을 보내지 않고 ok를 반환한다', async () => {
  const t = 임시장환경();
  const sent = [];
  try {
    const r = await 아침점검.실행({
      now: t.now,
      점검방: t.점검방,
      backupHealthFile: t.backupFile,
      opsStatusFile: t.opsFile,
      gitLockLogFile: t.gitLockFile,
      readSnsRemote: t.healthySns,
      uptimeSeconds: 7200,
      skipFieldNoteArchive: true,
      staleWorktreesCheck: () => [],
      skipTempSweep: true,
      fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }),
      docHealthCheck: () => [],
      skipWorkflowBoardSync: true,
      실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
      sender: async (target, text, opts) => { sent.push({ target, text, opts }); return { ok: true, message_id: '1' }; },
    });
    assert.equal(r.status, 'ok');
    assert.equal(r.sent, false);
    assert.equal(sent.length, 0);
  } finally {
    t.지우기();
  }
});

test('PC 백업 실패 시 무음(silent: true)으로 1통 발송하고, 같은 날 재실행 시 중복 발송하지 않는다', async () => {
  const t = 임시장환경();
  const old = new Date(t.now.getTime() - 25 * 3600_000).toISOString();
  fs.writeFileSync(t.backupFile, JSON.stringify({
    schemaVersion: 1,
    checkedAt: t.recent,
    components: [
      { id: 'onedrive', label: 'OneDrive 문서·소스', status: 'failed', lastSuccessAt: old, codes: ['SCHEDULE_LAST_RUN_FAILED'] },
    ],
  }), 'utf8');

  const sent = [];
  const sender = async (target, text, opts) => { sent.push({ target, text, opts }); return { ok: true, message_id: '42' }; };
  try {
    const r1 = await 아침점검.실행({
      now: t.now,
      점검방: t.점검방,
      backupHealthFile: t.backupFile,
      opsStatusFile: t.opsFile,
      gitLockLogFile: t.gitLockFile,
      readSnsRemote: t.healthySns,
      uptimeSeconds: 7200,
      skipFieldNoteArchive: true,
      staleWorktreesCheck: () => [],
      skipTempSweep: true,
      fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }),
      docHealthCheck: () => [],
      skipWorkflowBoardSync: true,
      실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
      sender,
    });
    assert.equal(r1.status, 'sent');
    assert.equal(r1.sent, true);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].opts.silent, true);
    assert.match(sent[0].text, /SYNK · 아침 점검/);
    assert.match(sent[0].text, /OneDrive 문서·소스/);

    const r2 = await 아침점검.실행({
      now: new Date(t.now.getTime() + 60_000),
      점검방: t.점검방,
      backupHealthFile: t.backupFile,
      opsStatusFile: t.opsFile,
      gitLockLogFile: t.gitLockFile,
      readSnsRemote: t.healthySns,
      uptimeSeconds: 7200,
      skipFieldNoteArchive: true,
      staleWorktreesCheck: () => [],
      skipTempSweep: true,
      fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }),
      docHealthCheck: () => [],
      skipWorkflowBoardSync: true,
      실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
      sender,
    });
    assert.equal(r2.status, 'already_claimed');
    assert.equal(r2.sent, false);
    assert.equal(sent.length, 1);
  } finally {
    t.지우기();
  }
});

test('마른실행은 문제가 있어도 발송·되살리기 없이 dryrun 결과와 본문을 돌려준다', async () => {
  const t = 임시장환경();
  fs.writeFileSync(t.gitLockFile, JSON.stringify({ schemaVersion: 1, at: t.recent, ageHours: 15 }) + '\n', 'utf8');
  const sent = [];
  let psCalled = false;
  try {
    const r = await 아침점검.실행({
      dryRun: true,
      now: t.now,
      점검방: t.점검방,
      backupHealthFile: t.backupFile,
      opsStatusFile: t.opsFile,
      gitLockLogFile: t.gitLockFile,
      readSnsRemote: t.healthySns,
      uptimeSeconds: 7200,
      skipFieldNoteArchive: true,
      staleWorktreesCheck: () => [],
      fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }),
      docHealthCheck: () => [],
      실행: () => { psCalled = true; return { code: 0, stdout: '[]', stderr: '' }; },
      sender: async (target, text, opts) => { sent.push({ target, text, opts }); return { ok: true, message_id: '9' }; },
    });
    assert.equal(r.status, 'dryrun');
    assert.equal(r.sent, false);
    assert.equal(sent.length, 0);
    assert.equal(psCalled, false);
    assert.match(r.text, /git 유지 잠금/);
  } finally {
    t.지우기();
  }
});

test('현장 지식 카드에 만료나 스택충돌이 있으면 아침 점검 본문에 1줄을 싣는다', async () => {
  const t = 임시장환경();
  try {
    const r = await 아침점검.실행({
      dryRun: true,
      now: t.now,
      점검방: t.점검방,
      backupHealthFile: t.backupFile,
      opsStatusFile: t.opsFile,
      gitLockLogFile: t.gitLockFile,
      readSnsRemote: t.healthySns,
      uptimeSeconds: 7200,
      skipFieldNoteArchive: true,
      staleWorktreesCheck: () => [],
      실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
      fieldCardsCheck: () => ({
        오류: [],
        스택충돌: [{ id: 'VID-TEST-1', 제목: '테스트' }],
        만료: [{ id: 'DEP-WEB-01', 제목: '만료카드' }],
      }),
      docHealthCheck: () => [],
    });
    assert.equal(r.status, 'dryrun');
    assert.ok(r.attentionIds.includes('field-cards-audit'));
    assert.match(r.text, /현장 지식 카드 점검 필요/);
    assert.match(r.text, /VID-TEST-1, DEP-WEB-01/);
  } finally {
    t.지우기();
  }
});

test('임시폴더정리는 24시간 넘은 synk-*만 지우고 활성 워크트리(.git)와 최근·다른 폴더는 남긴다', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-sweep-test-'));
  try {
    const now = new Date('2026-12-02T00:00:00.000Z');
    const oldTime = new Date(now.getTime() - 30 * 3600_000);
    const freshTime = new Date(now.getTime() - 2 * 3600_000);

    const oldJunk = path.join(base, 'synk-cut-old');
    const oldWt = path.join(base, 'synk-wt-old');
    const freshJunk = path.join(base, 'synk-cut-fresh');
    const otherApp = path.join(base, 'other-app-old');
    for (const d of [oldJunk, oldWt, freshJunk, otherApp]) fs.mkdirSync(d);
    fs.writeFileSync(path.join(oldWt, '.git'), 'gitdir: C:/fake\n', 'utf8');
    for (const d of [oldJunk, oldWt, otherApp]) fs.utimesSync(d, oldTime, oldTime);
    fs.utimesSync(freshJunk, freshTime, freshTime);

    const r = 아침점검.임시폴더정리({ 폴더: base, 지금: now });
    assert.equal(r.지움, 1);
    assert.equal(r.건너뜀, 1);
    assert.equal(fs.existsSync(oldJunk), false);
    assert.equal(fs.existsSync(oldWt), true);
    assert.equal(fs.existsSync(freshJunk), true);
    assert.equal(fs.existsSync(otherApp), true);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('문서건강점검은 핵심 문서 상한 초과와 결정 표 깨진 행을 잡아 반환값 docBloatAudit에 남기고, 유호님 텔레그램 본문에는 싣지 않는다(12-07)', async () => {
  const t = 임시장환경();
  const fakeRepo = path.join(t.dir, 'repo');
  try {
    fs.mkdirSync(path.join(fakeRepo, 'docs', '_ops'), { recursive: true });
    fs.mkdirSync(path.join(fakeRepo, 'docs', '현장노트'), { recursive: true });
    fs.writeFileSync(path.join(fakeRepo, 'docs', 'AI_계정과_크레딧.md'), '가'.repeat(20000), 'utf8'); // ~60KB > 48KB
    fs.writeFileSync(path.join(fakeRepo, 'docs', '_ops', '결정.md'), [
      '# 현재 결정',
      '<!-- 결정표 시작 · tools/결정.js 가 이 구간만 읽고 쓴다 -->',
      '| 날짜 | 성격 | 결정 | 근거 |',
      '|---|---|---|---|',
      '| 2026-11-28 | 확정 | 파이프가 빠진 행 |',
      '<!-- 결정표 끝 -->',
    ].join('\n'), 'utf8');

    const 문제 = 아침점검.문서건강점검({ 뿌리: fakeRepo, 오늘: '2026-12-02' });
    assert.equal(문제.length, 2);
    assert.match(문제[0], /AI_계정과_크레딧\.md/);
    assert.match(문제[1], /결정\.md 못 읽은\/깨진 행 1건/);

    const r = await 아침점검.실행({
      dryRun: true,
      now: t.now,
      점검방: t.점검방,
      backupHealthFile: t.backupFile,
      opsStatusFile: t.opsFile,
      gitLockLogFile: t.gitLockFile,
      readSnsRemote: t.healthySns,
      uptimeSeconds: 7200,
      skipFieldNoteArchive: true,
      staleWorktreesCheck: () => [],
      fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }),
      repoRoot: fakeRepo,
      실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
    });
    assert.ok(!r.attentionIds.includes('doc-bloat-audit'), '텔레그램 본문 밖');
    assert.doesNotMatch(r.text || '', /문서·장부 정리 필요/);
    assert.match(r.docBloatAudit.title, /문서·장부 정리 필요 \(2건\)/, '반환값 · 건강 기록에는 남는다');
    assert.match(r.docBloatAudit.detail, /AI_계정과_크레딧\.md/);
  } finally {
    t.지우기();
  }
});

test('문서건강점검은 트랙 세 장 가운데 어느 장이든 닫힘 형식이 어긋난 줄이 열을 넘으면 그 장의 이름으로 알린다', () => {
  const { 트랙들 } = require('../tools/lib/트랙파일.js');
  const 어긋난 = Array.from({ length: 12 }, (_, i) => `- **일 ${i}** 남은 일: 없음 그런데 더 본다`).join('\n');
  for (const 장 of 트랙들) {
    const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-sheets-'));
    try {
      for (const p of [트랙들[0], 장]) {
        fs.mkdirSync(path.dirname(path.join(방, p)), { recursive: true });
        fs.writeFileSync(path.join(방, p), p === 장 ? `# 장\n\n${어긋난}\n` : '# 이어갈 작업\n');
      }
      assert.deepEqual(아침점검.문서건강점검({ 뿌리: 방, 오늘: '2026-12-25' }), [`${path.basename(장)} 닫힘 형식 어긋난 줄 12건`]);
    } finally { fs.rmSync(방, { recursive: true, force: true }); }
  }
});

const { spawnSync } = require('node:child_process');
const git = (인자) => {
  const r = spawnSync('git', ['-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', ...인자], { encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${인자.join(' ')} 실패: ${r.stderr}`);
  return r.stdout;
};

test('오래된사본점검은 14일 넘은 C 사본만 잡고 주 저장소·운영 사본·최근 사본·없는 폴더·D 사본은 빼며, 실행()에서 stale-c-worktrees 1줄을 만든다', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-stale-wt-'));
  const 환경 = 임시장환경('2026-12-02T00:00:00.000Z');
  try {
    // 임시 폴더가 C:면 실제 판별식 그대로, 그 외에는 두 구분자 모두 정규화해서 시험 폴더 내부만 C 드라이브로 본다.
    const C에있음 = /^c:[/\\]/i.test(base);
    const 드라이브식 = C에있음 ? undefined : { test: p => path.resolve(p).startsWith(base + path.sep) };
    const now = 환경.now;
    const 날전 = (일) => new Date(now.getTime() - 일 * 86400_000);
    const 시각맞추기 = (p, 일) => fs.utimesSync(p, 날전(일), 날전(일));
    const 만들기 = (상대, 일, gitdir일 = 일) => {
      const 폴더 = path.join(base, ...상대.split('/'));
      const gd = path.join(base, 'main-git', 'worktrees', 상대.replace(/[\\/]/g, '_'));
      fs.mkdirSync(폴더, { recursive: true });
      fs.mkdirSync(gd, { recursive: true });
      fs.writeFileSync(path.join(폴더, '.git'), `gitdir: ${gd}\n`);
      for (const f of ['index', 'HEAD']) { fs.writeFileSync(path.join(gd, f), 'x'); 시각맞추기(path.join(gd, f), gitdir일); }
      시각맞추기(폴더, 일);
      return 폴더;
    };
    const 슬래시 = (p) => p.replace(/\\/g, '/');
    const main = path.join(base, 'SYNK-appsscript');
    fs.mkdirSync(path.join(main, '.git'), { recursive: true });
    시각맞추기(main, 60);
    const 오래 = 만들기('old-a', 40);
    const 흔한이름 = 만들기('job-b/SYNK-appsscript', 20);
    const 잠긴 = 만들기('locked-c', 15);
    const 최근 = 만들기('fresh-d', 3);
    const 최근gitdir = 만들기('touched-e', 30, 1);   // 폴더는 오래됐지만 index · HEAD가 어제다
    const 운영 = 만들기('AppData/Local/SYNK/ops/SYNK-appsscript', 50);
    const 없는 = path.join(base, 'gone-f');
    const porcelain = [
      `worktree ${슬래시(main)}`, 'HEAD abc', 'branch refs/heads/master', '',
      `worktree ${슬래시(오래)}`, 'HEAD abc', 'detached', '',
      `worktree ${흔한이름}`, 'HEAD abc', 'detached', '',
      `worktree ${슬래시(잠긴)}`, 'HEAD abc', 'detached', 'locked 작업 중', '',
      `worktree ${최근}`, 'HEAD abc', 'detached', '',
      `worktree ${최근gitdir}`, 'HEAD abc', 'detached', '',
      `worktree ${슬래시(운영)}`, 'HEAD abc', 'detached', '',
      `worktree ${슬래시(없는)}`, 'HEAD abc', 'detached', 'prunable gitdir file points to non-existent location', '',
      'worktree D:/SYNK-worktrees/codex/old/SYNK-appsscript', 'HEAD abc', 'detached', '',
    ].join('\n');
    const 부름 = [];
    const r = 아침점검.오래된사본점검({ 저장소: main, 지금: now, 드라이브식, git실행: (인자) => { 부름.push(인자); return porcelain; } });
    assert.deepEqual(부름, [['-C', path.resolve(main), 'worktree', 'list', '--porcelain']]);
    assert.deepEqual(r.map((x) => [x.이름, x.경과일, x.잠김]), [['old-a', 40, false], ['job-b', 20, false], ['locked-c', 15, true]]);
    assert.equal(r[0].경로, path.resolve(오래));
    assert.deepEqual(아침점검.오래된사본점검({ 저장소: main, 지금: now, 기준일수: 30, 드라이브식, git실행: () => porcelain }).map((x) => x.이름), ['old-a']);

    // 넘긴 점검 함수의 결과에서 상위 3곳만 싣는다
    const 넷 = [['a', 40], ['b', 30], ['c', 20], ['d', 15]].map(([이름, 경과일]) => ({ 경로: `C:/x/${이름}`, 이름, 경과일, 잠김: false }));
    const 넷결과 = await 아침점검.실행({
      dryRun: true, now, 점검방: 환경.점검방, backupHealthFile: 환경.backupFile, opsStatusFile: 환경.opsFile, gitLockLogFile: 환경.gitLockFile,
      readSnsRemote: 환경.healthySns, uptimeSeconds: 7200, skipFieldNoteArchive: true, staleWorktreesCheck: () => 넷,
      fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }), docHealthCheck: () => [], 실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
    });
    assert.deepEqual(넷결과.attentionIds, ['stale-c-worktrees']);
    assert.match(넷결과.text, /C 드라이브에 14일 넘은 작업 사본 4곳 방치\n {2}a\(40일\), b\(30일\), c\(20일\) · 필요 없으면 정리해 달라고 말씀해 주세요/);

    // 실행()은 staleWorktreesCheck가 없으면 mainRepoRoot의 진짜 git worktree 목록을 읽는다(C: 판별식 그대로라 임시 폴더가 C:일 때만)
    if (!C에있음) return;
    const 진짜 = path.join(base, 'real-main');
    git(['init', '-q', '-b', 'master', 진짜]);
    fs.writeFileSync(path.join(진짜, 'a.txt'), 'a\n');
    git(['-C', 진짜, 'add', '-A']);
    git(['-C', 진짜, 'commit', '-q', '-m', '처음']);
    const 옛사본 = path.join(base, 'real-old');
    git(['-C', 진짜, 'worktree', 'add', '-q', '--detach', 옛사본]);
    const 옛gitdir = path.resolve(옛사본, /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(path.join(옛사본, '.git'), 'utf8'))[1]);
    for (const f of ['index', 'HEAD']) 시각맞추기(path.join(옛gitdir, f), 25);
    시각맞추기(옛사본, 25);
    const 실행결과 = await 아침점검.실행({
      dryRun: true,
      now,
      점검방: 환경.점검방,
      backupHealthFile: 환경.backupFile,
      opsStatusFile: 환경.opsFile,
      gitLockLogFile: 환경.gitLockFile,
      readSnsRemote: 환경.healthySns,
      uptimeSeconds: 7200,
      skipFieldNoteArchive: true,
      mainRepoRoot: 진짜,
      fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }),
      docHealthCheck: () => [],
      실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
    });
    assert.equal(실행결과.status, 'dryrun');
    assert.deepEqual(실행결과.attentionIds, ['stale-c-worktrees']);
    assert.match(실행결과.text, /C 드라이브에 14일 넘은 작업 사본 1곳 방치/);
    assert.match(실행결과.text, /real-old\(25일\) · 필요 없으면 정리해 달라고 말씀해 주세요/);
  } finally {
    환경.지우기();
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('현장 노트 자동 이관은 한 통을 보낸 뒤에만 돌아 올린 절 수를 archivedNotes에 남기고, 성공과 건너뜀은 알리지 않으며 멈춘 까닭만 다음 한 통에 1줄로 싣는다', async () => {
  const 환경 = 임시장환경();
  try {
    const sent = [];
    const 받은 = [];
    const 공통 = {
      now: 환경.now,
      점검방: 환경.점검방,
      backupHealthFile: 환경.backupFile,
      opsStatusFile: 환경.opsFile,
      gitLockLogFile: 환경.gitLockFile,
      readSnsRemote: 환경.healthySns,
      uptimeSeconds: 7200,
      skipTempSweep: true,
      staleWorktreesCheck: () => [],
      fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }),
      docHealthCheck: () => [],
      skipWorkflowBoardSync: true,
      실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
      sender: async (target, text, opts) => { sent.push({ target, text, opts }); return { ok: true, message_id: '7' }; },
    };

    const 올림 = await 아침점검.실행({ ...공통, fieldNoteArchiveFn: async (o) => { 받은.push(o); return { 옮긴총수: 12, 올림: { 결과: '올림', 커밋: 'abc123456' } }; } });
    const { 마감, ...이관인자 } = 받은[0];
    assert.deepEqual(이관인자, { 실행: true, 오늘: '2026-12-01', 최소: 1 });
    assert.ok(마감 > Date.now() && 마감 <= Date.now() + 7 * 60_000, '예약 한도 14분의 앞 절반에서만 새로 시작한다');
    assert.equal(올림.archivedNotes, 12);
    assert.equal(올림.status, 'ok');
    assert.equal(sent.length, 0);

    const 건너뜀 = await 아침점검.실행({ ...공통, fieldNoteArchiveFn: async (o) => { 받은.push(o); return { 옮긴총수: 3, 건너뜀: true, 올림: null }; } });
    assert.equal(받은.length, 2);
    assert.equal(건너뜀.archivedNotes, 0);
    assert.equal(건너뜀.status, 'ok');
    assert.equal(sent.length, 0);

    let 마른부름 = false;
    const 마른 = await 아침점검.실행({ ...공통, dryRun: true, fieldNoteArchiveFn: async () => { 마른부름 = true; return { 옮긴총수: 99, 올림: { 결과: '올림' } }; } });
    assert.equal(마른부름, false);
    assert.equal(마른.archivedNotes, 0);
    assert.equal(마른.status, 'ok');

    const 멈춤 = await 아침점검.실행({ ...공통, fieldNoteArchiveFn: async () => { throw new Error('origin을 받지 못했다'); } });
    assert.equal(멈춤.archivedNotes, 0);
    assert.equal(멈춤.status, 'ok');
    assert.equal(sent.length, 0);

    // 다음 회차: 지난번 까닭이 실린 한 통이 먼저 나가고, 이관은 그 뒤에 시작한다
    let 이관전보낸수 = null;
    const 다음 = await 아침점검.실행({ ...공통, fieldNoteArchiveFn: async () => { 이관전보낸수 = sent.length; return { 옮긴총수: 2, 올림: { 결과: '올림' } }; } });
    assert.deepEqual(다음.attentionIds, ['field-note-archive']);
    assert.equal(다음.status, 'sent');
    assert.equal(다음.archivedNotes, 2);
    assert.equal(이관전보낸수, 1);
    assert.match(sent[0].text, /현장 노트 자동 이관이 멈춤\n {2}origin을 받지 못했다/);

    // 그 이관이 잘 끝났으니 더는 알리지 않는다
    const 그다음 = await 아침점검.실행({ ...공통, fieldNoteArchiveFn: async () => ({ 미룸: true }) });
    assert.deepEqual(그다음.attentionIds, []);
    assert.equal(sent.length, 1);
  } finally {
    환경.지우기();
  }
});

// 1-d 시험의 공통 옵션. 텔레그램은 가짜로 받고, 다른 단계는 모두 건강한 값으로 둔다.
function 계기판공통(환경, sent) {
  return {
    now: 환경.now,
    점검방: 환경.점검방,
    backupHealthFile: 환경.backupFile,
    opsStatusFile: 환경.opsFile,
    gitLockLogFile: 환경.gitLockFile,
    readSnsRemote: 환경.healthySns,
    uptimeSeconds: 7200,
    skipTempSweep: true,
    skipFieldNoteArchive: true,
    staleWorktreesCheck: () => [],
    fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }),
    docHealthCheck: () => [],
    실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
    sender: async (target, text, opts) => { sent.push({ target, text, opts }); return { ok: true, message_id: '11' }; },
  };
}

test('1-d: 워크플로우 계기판 동기화는 주입 함수를 저장소 뿌리와 함께 실제 보내기로 부르고, 결과만 workflowBoardSync에 남기며 알리지 않는다', async () => {
  const 환경 = 임시장환경();
  try {
    const sent = [];
    const 받은 = [];
    const 공통 = { ...계기판공통(환경, sent), repoRoot: path.join(환경.dir, 'repo') };
    const 응답 = (result) => async (o) => { 받은.push(o); return { sent: true, bytes: 10, counts: { workflows: 1, github: 0, huggingface: 0 }, result }; };

    const 저장 = await 아침점검.실행({ ...공통, workflowBoardSyncFn: 응답({ stored: true, syncedAt: '2026-12-01T00:00:01.000Z' }) });
    assert.deepEqual(받은, [{ repoRoot: 공통.repoRoot, dryRun: false }]);
    assert.deepEqual(저장.workflowBoardSync, { ok: true, stored: true, reason: null });
    assert.equal(저장.status, 'ok');

    const 같음 = await 아침점검.실행({ ...공통, workflowBoardSyncFn: 응답({ stored: false, reason: 'same' }) });
    assert.deepEqual(같음.workflowBoardSync, { ok: true, stored: false, reason: 'same' });
    assert.equal(같음.status, 'ok');

    const 이름 = await 아침점검.실행({ ...공통, workflowBoardSyncFn: 응답({ stored: false, reason: 'older' }) });
    assert.deepEqual(이름.workflowBoardSync, { ok: false, stored: false, reason: 'older' });
    assert.equal(이름.status, 'ok', '저장되지 않아도 아침 점검을 실패로 보지 않는다');
    assert.equal(sent.length, 0, '동기화 결과는 텔레그램으로 알리지 않는다');

    // repoRoot를 주지 않으면 tools 폴더의 위(저장소 뿌리)를 쓴다
    await 아침점검.실행({ ...공통, repoRoot: undefined, workflowBoardSyncFn: 응답({ stored: true }) });
    assert.equal(받은.at(-1).repoRoot, path.resolve(__dirname, '..'));
    assert.equal(받은.length, 4);
  } finally {
    환경.지우기();
  }
});

test('1-d: 마른실행, 끄기 옵션, 주입 없는 시험 실행에서는 계기판 동기화를 부르지 않는다', async () => {
  const 환경 = 임시장환경();
  const 원래 = process.env.NODE_TEST_CONTEXT;
  try {
    const sent = [];
    let 불림 = 0;
    const 부름 = async () => { 불림 += 1; return { result: { stored: true } }; };
    const 공통 = 계기판공통(환경, sent);

    const 마른 = await 아침점검.실행({ ...공통, dryRun: true, workflowBoardSyncFn: 부름 });
    assert.deepEqual(마른.workflowBoardSync, { skipped: 'dryRun' });
    const 끔 = await 아침점검.실행({ ...공통, skipWorkflowBoardSync: true, workflowBoardSyncFn: 부름 });
    assert.deepEqual(끔.workflowBoardSync, { skipped: 'option' });
    assert.equal(불림, 0);

    // node --test 밖에서 이 파일을 직접 돌려도 실제 서버로 보내지 않게 시험 표시를 켠 채로 본다
    process.env.NODE_TEST_CONTEXT = 원래 || 'child';
    const 시험 = await 아침점검.실행({ ...공통 });
    assert.deepEqual(시험.workflowBoardSync, { skipped: 'test' });
    assert.equal(시험.status, 'ok');
  } finally {
    if (원래 === undefined) delete process.env.NODE_TEST_CONTEXT;
    else process.env.NODE_TEST_CONTEXT = 원래;
    환경.지우기();
  }
});

test('1-d: 계기판 동기화가 예외를 던지거나 끝나지 않아도 아침 점검과 무음 알림은 그대로 끝난다', async () => {
  const 환경 = 임시장환경();
  try {
    const old = new Date(환경.now.getTime() - 25 * 3600_000).toISOString();
    fs.writeFileSync(환경.backupFile, JSON.stringify({
      schemaVersion: 1,
      checkedAt: 환경.recent,
      components: [{ id: 'onedrive', label: 'OneDrive 문서·소스', status: 'failed', lastSuccessAt: old, codes: ['SCHEDULE_LAST_RUN_FAILED'] }],
    }), 'utf8');
    const sent = [];
    const 실패 = await 아침점검.실행({
      ...계기판공통(환경, sent),
      workflowBoardSyncFn: async () => { throw Object.assign(new Error('작업실 로그인 실패'), { code: 'NO_CREDENTIAL' }); },
    });
    assert.deepEqual(실패.workflowBoardSync, { error: '작업실 로그인 실패' });
    assert.equal(실패.status, 'sent', '동기화가 실패해도 백업 문제 알림은 나간다');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].opts.silent, true);
    assert.match(sent[0].text, /OneDrive 문서·소스/);
    assert.doesNotMatch(sent[0].text, /계기판|작업실 로그인/, '동기화 실패를 알림에 싣지 않는다');

    // 응답이 오지 않아도 상한 시간 뒤 다음 단계로 넘어간다(다른 날짜라 하루 1통 막음에 걸리지 않는다)
    const 시작 = Date.now();
    const 멈춤 = await 아침점검.실행({
      ...계기판공통(환경, sent),
      now: new Date(환경.now.getTime() + 86400_000),
      workflowBoardSyncFn: () => new Promise(() => {}),
      workflowBoardSyncTimeoutMs: 30,
    });
    assert.match(멈춤.workflowBoardSync.error, /끝나지 않았습니다/);
    assert.ok(Date.now() - 시작 < 10_000);
    assert.equal(멈춤.status, 'sent');
    assert.equal(sent.length, 2);
  } finally {
    환경.지우기();
  }
});

// 예약멈춤.js --json의 회차 하나(아침 점검이 쓰는 칸만). 때는 KST
function 앱회차(작업, 때, 종류, { 제목 = `【매일】 ${작업}`, 세션 = null, 한도 } = {}) {
  const 예정 = Date.parse(`${때}+09:00`);
  return {
    작업, 제목, 예정, 시작: 세션 ? 예정 + 60_000 : null, 세션, 열쇠: `${작업}|${때.slice(0, 10)}`, 회차열쇠: `${작업}|${예정}`,
    판정: { 종류, 확실: false, ...(한도 ? { 한도: true } : {}) },
  };
}
const 앱상태 = (...회차들) => ({ 상태: '읽음', 오프셋분: 540, 회차들 });

// 임시장환경의 지금은 12-01 09:00 KST라 11-30 07:00부터 12-01 07:00 앞까지를 본다
async function 앱예약시험(상태) {
  const 환경 = 임시장환경();
  try {
    const sent = [];
    const appTaskCheck = typeof 상태 === 'function' ? 상태 : async () => 상태;
    const r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, appTaskCheck });
    return { r, sent };
  } finally {
    환경.지우기();
  }
}

test('앱 예약: 지난 하루에 멈추거나 시작하지 못한 회차가 있으면 무음 알림에 한 줄 싣고, 없으면 조용하며, 못 읽었으면 그것을 알린다(12-04)', async () => {
  const 조용 = await 앱예약시험(앱상태(앱회차('잘됨', '2026-11-30T12:00:00', '끝남', { 세션: 's0' })));
  assert.equal(조용.r.status, 'ok');
  assert.equal(조용.sent.length, 0);

  const 멈춤 = await 앱예약시험(앱상태(
    앱회차('고른기획', '2026-11-30T15:10:00', '멈춤', { 제목: '【매일 07:10·15:10】 yuhobuilds 고른 기획 제작', 세션: 's1', 한도: true }),
    앱회차('공모감시', '2026-12-01T00:17:00', '시작 안 함', { 제목: '【3시간마다】 공모 멈춤 감시' }),
    앱회차('자료확인', '2026-11-30T16:30:00', '보고 없음', { 제목: '【매일 04:30·16:30】 PATH 자료 확인 — 원문 대조 · 딥리서치 …', 세션: 's2' }),
    앱회차('넷째', '2026-12-01T05:00:00', '멈춤', { 세션: 's3' }),
  ));
  assert.equal(멈춤.r.status, 'sent');
  assert.deepEqual(멈춤.r.attentionIds, ['app-task-stalls']);
  assert.equal(멈춤.sent[0].opts.silent, true);
  const 글 = 멈춤.sent[0].text;
  assert.match(글, /- Claude 앱 예약 작업 4건이 멈췄거나 시작하지 못한 것 같아요\(지난 하루\)/);
  assert.match(글, /yuhobuilds 고른 기획 제작\(11-30 15:10 회차\) 멈춤, 공모 멈춤 감시\(12-01 00:17 회차\) 시작 안 함, PATH 자료 확인\(11-30 16:30 회차\) 보고 없음 말고도 1건/);
  assert.match(글, /\/이어서로 다시 깨울 수 있어요\(한도로 끊긴 것은 풀린 뒤에\)/);
  assert.match(글, /「지금 실행」/);
  assert.doesNotMatch(글, /넷째|node tools/);

  const 시작만 = await 앱예약시험(앱상태(앱회차('혼자', '2026-12-01T04:00:00', '시작 안 함')));
  assert.doesNotMatch(시작만.sent[0].text, /이어서/);

  const 모름 = await 앱예약시험({ 상태: '모름', 이유: '5분 안에 앱 기록을 다 읽지 못함', 회차들: [] });
  assert.deepEqual(모름.r.attentionIds, ['app-task-watch']);
  assert.match(모름.sent[0].text, /Claude 앱 예약 작업이 멈췄는지 확인하지 못했어요\n {2}5분 안에 앱 기록을 다 읽지 못함/);
});

test('GC12 앱 예약: APP_NOT_STOPPED 실패 기록만 있으면 이관된 작업으로 치지 않고, 정상 실행 기록이나 정본이 있을 때만 뺀다(12-07)', () => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-앱예약-미정지-'));
  try {
    const 목록 = { tasks: [
      { id: 'stuck-a', mode: 'local-rotate' }, // 실행.js 상태값(app_not_stopped)
      { id: 'stuck-b', mode: 'local-rotate' }, // failed + lastCode APP_NOT_STOPPED
      { id: 'stuck-c', mode: 'local-rotate' }, // failed + lastError에 APP_NOT_STOPPED
      { id: 'ok-after', mode: 'local-rotate' }, // 지금은 APP_NOT_STOPPED지만 정상 실행 기록이 있다
      { id: 'canon', mode: 'local-rotate' }, // APP_NOT_STOPPED지만 정본이 있다
      { id: 'other-fail', mode: 'local-rotate' }, // 다른 실패는 돈 기록으로 본다(예전 그대로)
    ] };
    fs.mkdirSync(path.join(폴더, 'skills', 'canon'), { recursive: true });
    fs.writeFileSync(path.join(폴더, 'skills', 'canon', 'SKILL.md'), '---\nname: x\n---\n본문 지시문\n', 'utf8');
    const at = '2026-12-06T16:40:00Z';
    fs.writeFileSync(path.join(폴더, 'state.json'), JSON.stringify({ tasks: {
      'stuck-a': { lastRunAt: at, lastStatus: 'app_not_stopped' },
      'stuck-b': { lastRunAt: at, lastStatus: 'failed', lastCode: 'APP_NOT_STOPPED' },
      'stuck-c': { lastRunAt: at, lastStatus: 'failed', lastError: 'skill: APP_NOT_STOPPED (앱 SKILL.md가 살아 있음)' },
      'ok-after': { lastRunAt: at, lastStatus: 'app_not_stopped', lastSuccessAt: '2026-12-05T16:40:00Z' },
      canon: { lastRunAt: at, lastStatus: 'app_not_stopped' },
      'other-fail': { lastRunAt: at, lastStatus: 'failed', lastCode: 'EXIT_1' },
    } }), 'utf8');
    assert.deepEqual([...아침점검.이관된앱작업({ 목록, 상태폴더: 폴더 })].sort(), ['canon', 'ok-after', 'other-fail']);
  } finally { fs.rmSync(폴더, { recursive: true, force: true }); }
});

test('앱 예약: Windows 예약으로 이관이 확인된 local-rotate 작업만 멈춤 경보에서 빼고, 미이관 작업과 앱 정본 작업(origin-plan · origin-chief)은 계속 감시한다(12-07)', async () => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-앱예약-이관-'));
  const 환경 = 임시장환경();
  try {
    const 목록 = { tasks: [
      { id: 'synk-daily-lab', mode: 'local-rotate' }, // 정본 SKILL.md가 있다
      { id: 'session-retro', mode: 'local-rotate' }, // state.json에 돈 기록이 있다
      { id: 'synk-daily-threads', mode: 'local-rotate' }, // 이관 흔적이 없다
      { id: 'origin-plan', mode: 'app-keep' },
      { id: 'origin-chief', mode: 'local-rotate' }, // 잘못 적혀 있어도 앱 정본 작업은 감시한다
    ] };
    fs.mkdirSync(path.join(폴더, 'skills', 'synk-daily-lab'), { recursive: true });
    fs.writeFileSync(path.join(폴더, 'skills', 'synk-daily-lab', 'SKILL.md'), '---\nname: x\n---\n본문 지시문\n', 'utf8');
    fs.mkdirSync(path.join(폴더, 'skills', 'origin-chief'), { recursive: true });
    fs.writeFileSync(path.join(폴더, 'skills', 'origin-chief', 'SKILL.md'), '---\nname: x\n---\n본문\n', 'utf8');
    fs.writeFileSync(path.join(폴더, 'state.json'), JSON.stringify({ tasks: { 'session-retro': { lastRunAt: '2026-11-30T16:40:00Z' }, 'synk-daily-threads': {} } }), 'utf8');
    assert.deepEqual([...아침점검.이관된앱작업({ 목록, 상태폴더: 폴더 })].sort(), ['session-retro', 'synk-daily-lab']);

    // GC10: 원복 정지 파일(restored-<id>.flag)이 있으면 앱으로 되돌아간 것 — 정본 · 돈 기록이 남아 있어도 이관으로 보지 않고 계속 감시한다
    fs.writeFileSync(path.join(폴더, 'restored-synk-daily-lab.flag'), '', 'utf8');
    assert.deepEqual([...아침점검.이관된앱작업({ 목록, 상태폴더: 폴더 })], ['session-retro']);
    const 환경R = 임시장환경(); // 같은 날 알림 중복 막기가 아래 본 시험을 가리지 않게 점검방을 따로 쓴다
    try {
      const sentR = [];
      const 원복 = await 아침점검.실행({ ...계기판공통(환경R, sentR), skipWorkflowBoardSync: true, claudeSchedStateDir: 폴더, claudeSchedCatalog: 목록,
        appTaskCheck: async () => 앱상태(앱회차('synk-daily-lab', '2026-11-30T15:00:00', '시작 안 함')) });
      assert.deepEqual(원복.attentionIds, ['app-task-stalls']);
      assert.match(sentR[0].text, /synk-daily-lab/);
    } finally { 환경R.지우기(); }
    fs.rmSync(path.join(폴더, 'restored-synk-daily-lab.flag'));

    const sent = [];
    const r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, claudeSchedStateDir: 폴더, claudeSchedCatalog: 목록,
      appTaskCheck: async () => 앱상태(
        앱회차('synk-daily-lab', '2026-11-30T15:00:00', '시작 안 함'),
        앱회차('session-retro', '2026-11-30T16:40:00', '시작 안 함'),
        앱회차('synk-daily-threads', '2026-11-30T12:00:00', '시작 안 함'),
        앱회차('origin-plan', '2026-11-30T10:00:00', '멈춤', { 세션: 's1' }),
        앱회차('origin-chief', '2026-11-30T11:00:00', '멈춤', { 세션: 's2' })) });
    assert.deepEqual(r.attentionIds, ['app-task-stalls']);
    assert.match(sent[0].text, /작업 3건이/);
    assert.doesNotMatch(sent[0].text, /synk-daily-lab|session-retro/);
    assert.match(sent[0].text, /synk-daily-threads/);

    // 이관된 작업만 멈췄으면 조용하다
    const sent2 = [];
    const 조용 = await 아침점검.실행({ ...계기판공통(환경, sent2), skipWorkflowBoardSync: true, migratedAppTasks: ['synk-daily-lab'],
      appTaskCheck: async () => 앱상태(앱회차('synk-daily-lab', '2026-11-30T15:00:00', '시작 안 함')) });
    assert.equal(조용.status, 'ok');
    assert.equal(sent2.length, 0);
  } finally {
    환경.지우기();
    fs.rmSync(폴더, { recursive: true, force: true });
  }
});

test('앱 예약: 26시간 전~2시간 전 회차에서 작업·날짜마다 하나씩 고르고, 그날 다시 돌려 끝난 것은 뺀다', async () => {
  const { sent } = await 앱예약시험(앱상태(
    앱회차('창밖', '2026-11-30T06:59:00', '시작 안 함'), // 어제 아침 점검이 실었다
    앱회차('앞뒤', '2026-11-30T06:30:00', '멈춤', { 세션: 's1' }),
    앱회차('앞뒤', '2026-11-30T12:00:00', '멈춤', { 세션: 's2' }), // 같은 날 창 밖에서 멈춘 회차가 창 안 회차를 가리지 않는다
    앱회차('멈춘것', '2026-11-30T07:00:00', '멈춤', { 세션: 's3' }),
    앱회차('멈춘것', '2026-11-30T15:00:00', '멈춤', { 세션: 's4' }), // 같은 작업·같은 날 둘째
    앱회차('건너뜀', '2026-11-30T21:17:00', '시작 안 함'),
    앱회차('건너뜀', '2026-11-30T23:00:00', '끝남', { 세션: 's5' }), // 그날 돈 회차가 있다
    앱회차('다시돌림', '2026-12-01T06:00:00', '보고 없음', { 세션: 's6' }),
    앱회차('다시돌림', '2026-12-01T08:00:00', '끝남', { 세션: 's7' }), // 2시간 안이어도 다시 돌려 끝난 것은 안다
    앱회차('늦음', '2026-12-01T07:00:00', '시작 안 함'), // 2시간 안 — 내일 아침 점검이 싣는다
  ));
  assert.match(sent[0].text, /작업 2건이/);
  assert.match(sent[0].text, /앞뒤\(11-30 12:00 회차\) 멈춤, 멈춘것\(11-30 07:00 회차\) 멈춤\. /);
});

test('앱 예약: 확인이 예외를 던지면 아침 점검은 끝까지 돌고 못 본 것을 알리며, 주입이 없는 시험 실행과 끄기 옵션에서는 이 PC의 앱 기록을 읽지 않는다', async () => {
  const 깨짐 = await 앱예약시험(async () => { throw new Error('망가짐'); });
  assert.equal(깨짐.r.status, 'sent');
  assert.deepEqual(깨짐.r.attentionIds, ['app-task-watch']);
  assert.match(깨짐.sent[0].text, /확인하지 못했어요\n {2}망가짐/);

  const 환경 = 임시장환경();
  try {
    const sent = [];
    let 불림 = 0;
    const 주입없음 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true });
    const 끔 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, skipAppTaskCheck: true,
      appTaskCheck: async () => { 불림 += 1; return { 상태: '모름', 이유: '불리면 안 됨' }; } });
    assert.equal(주입없음.status, 'ok');
    assert.equal(끔.status, 'ok');
    assert.equal(불림, 0);
    assert.equal(sent.length, 0);
  } finally {
    환경.지우기();
  }
});

test('앱 예약: 실제 예약멈춤.js --json을 띄워 읽고, 상한을 넘기거나 결과가 깨지면 「모름」과 까닭을 준다', () => {
  const 빈폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-앱예약-'));
  try {
    const 실제 = 아침점검.앱예약읽기({ 띄우기: (명령, 인자, 설정) => {
      const 출력 = path.join(빈폴더, '예약결과.json');
      const fd = fs.openSync(출력, 'w');
      try {
        const 결과 = spawnSync(명령, 인자, { ...설정, stdio: ['ignore', fd, 'inherit'],
          env: { ...process.env, SYNK_CLAUDE_SESSIONS: path.join(빈폴더, '없음') } });
        return { ...결과, stdout: fs.readFileSync(출력, 'utf8') };
      } finally { fs.closeSync(fd); }
    } });
    assert.deepEqual(실제, { 상태: '모름', 이유: '앱 세션 기록 폴더(claude-code-sessions)를 못 찾았다', 회차들: [] });
  } finally {
    fs.rmSync(빈폴더, { recursive: true, force: true });
  }

  const 답 = (결과, 덧 = {}) => 아침점검.앱예약읽기({ ...덧, 띄우기: () => 결과 });
  assert.deepEqual(답({ status: 1, stdout: '{"상태":"읽음","회차들":[]}', stderr: '' }), { 상태: '읽음', 회차들: [] }, '알릴 것이 있으면 종료 1이다');
  assert.deepEqual(답({ error: Object.assign(new Error('spawnSync node ETIMEDOUT'), { code: 'ETIMEDOUT' }) }, { 상한ms: 240_000 }),
    { 상태: '모름', 이유: '4분 안에 앱 기록을 다 읽지 못함' });
  assert.deepEqual(답({ status: 1, stdout: '{"반쪽"', stderr: '앱 기록 폴더 없음' }), { 상태: '모름', 이유: '앱 기록 폴더 없음' });
  assert.deepEqual(답({ status: 3, stdout: '', stderr: '' }), { 상태: '모름', 이유: '결과를 읽지 못함(종료 3)' });
});

// GPT 앱 예약(tools/클로드예약/회차조회.js stalledTasks의 결과 꼴). 이름은 지어낸 것이고, 풀리는 때는 앱처럼 이 PC의 시각으로 적는다.
const GPT멈춤 = (이름들, cause = 'usage', resetsAt = cause === 'usage' ? new Date(2026, 11, 27, 11, 10).getTime() : null) => 이름들.map((name) => ({ name, cause, resetsAt }));

test('GPT 앱 예약: 빈손으로 끝나고 있으면 몇 개가 왜 멈췄는지 맨 앞에 한 줄 싣고, 없으면 조용하며, 못 읽었으면 그것을 알린다(12-25)', async () => {
  const 환경 = 임시장환경('2026-12-25T00:00:00.000Z');
  const sent = [];
  let 받은때 = null;
  const 점검 = (결과, 더 = {}) => 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
    gptAppTaskCheck: async ({ 지금 }) => { 받은때 = 지금.getTime(); return 결과; }, ...더 });
  try {
    const 열넷 = GPT멈춤(['새 문의 확인', '원문 확인과 갱신', '영상 제작', ...Array.from({ length: 11 }, (_, i) => `넷째부터 ${i}`)]);
    const 멈춤 = await 점검({ unread: 0, tasks: 열넷 }, {
      expiryCheck: () => [{ 글: 'acct1 무료 크레딧 D-7(2027-01-01)', 짧은글: 'acct1 D-7(01-01)', 별칭: 'acct1', 만료일: '2027-01-01', 표시: 'D-7' }] });
    assert.deepEqual(멈춤.attentionIds, ['gpt-app-task-stalls', 'expiry-watch']);
    assert.equal(받은때, 환경.now.getTime());
    assert.ok(멈춤.text.startsWith('SYNK · 아침 점검\n- GPT 앱 예약 14개가 빈손으로 끝나고 있어요\n'
      + '  까닭은 GPT 사용량이 다 찬 것이고 12월 27일 11시 10분에 풀려요. 멈춘 것: 새 문의 확인, 원문 확인과 갱신, 영상 제작 말고도 11개.\n'), 멈춤.text);

    // 멈춘 것이 없는 날과 이 앱이 없는 PC(null)는 조용하다
    for (const 결과 of [{ unread: 0, tasks: [] }, null]) assert.equal((await 점검(결과)).status, 'ok');

    // 못 읽었으면 조용히 넘기지 않는다. 영어 오류는 옮기지 않는다
    const 깨짐 = await 점검(null, { gptAppTaskCheck: () => { throw new Error('database is locked'); } });
    assert.deepEqual(깨짐.attentionIds, ['gpt-app-task-watch']);
    assert.match(깨짐.text, /- GPT 앱 예약이 멈췄는지 확인하지 못했어요\n {2}앱이 남긴 예약 기록을 열지 못했거나 기록의 형식이 바뀌었어요\./);
    assert.doesNotMatch(깨짐.text, /database/);
    const 못찾음 = await 점검({ unread: 2, tasks: [] });
    assert.deepEqual(못찾음.attentionIds, ['gpt-app-task-watch']);
    assert.match(못찾음.text, /2개는 앱에 남은 기록을 찾지 못해 확인하지 못했어요\./);

    // 끄기 옵션과 주입이 없는 시험 실행에서는 이 PC의 앱 기록을 읽지 않는다
    받은때 = null;
    assert.equal((await 점검({ unread: 0, tasks: 열넷 }, { skipGptAppTaskCheck: true })).status, 'ok');
    assert.equal(받은때, null);
    assert.equal((await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true })).status, 'ok');
    assert.equal(sent.length, 0);
  } finally {
    환경.지우기();
  }
});

test('GPT 앱 예약: 까닭이 섞이거나 이미 풀렸어도 쉬운 말로 240자 안에 적고, 알림이 많은 날 남는 앞 60자에 까닭과 풀리는 때를 둔다(12-25)', () => {
  const 지금 = new Date(2026, 11, 25, 9).getTime();
  const 줄 = (tasks, unread = 0) => 아침점검.GPT앱예약이벤트({ unread, tasks }, 지금);
  const 하나 = 줄(GPT멈춤(['새 문의 확인']));
  assert.equal(하나.detail, '까닭은 GPT 사용량이 다 찬 것이고 12월 27일 11시 10분에 풀려요. 멈춘 것: 새 문의 확인.');
  assert.ok(하나.detail.slice(0, 60).includes('12월 27일 11시 10분에 풀려요.'));

  // 예약마다 풀리는 때가 다르면 늦은 때를, 이미 풀렸으면 지난 일로 적는다
  assert.match(줄([...GPT멈춤(['가'], 'usage', new Date(2026, 11, 25, 15).getTime()), ...GPT멈춤(['나'])]).detail, /12월 27일 11시 10분에 풀려요/);
  const 풀림 = 줄(GPT멈춤(['하루 한 번 도는 예약'], 'usage', new Date(2026, 11, 25, 8).getTime()));
  assert.equal(풀림.title, 'GPT 앱 예약 1개가 빈손으로 끝났어요');
  assert.match(풀림.detail, /^까닭은 GPT 사용량이 다 찼던 것이고 12월 25일 8시에 풀려 다음 차례부터 다시 돌아요\. /);
  assert.match(줄(GPT멈춤(['가'], 'usage', null)).detail, /^까닭은 GPT 사용량이 다 찬 것이고 풀리는 때는 기록에 없어요\. /);
  assert.match(줄(GPT멈춤(['가'], 'login')).detail, /^까닭은 GPT 앱 로그인이 풀린 것이라 앱에 다시 로그인해야 해요\. /);

  const 섞임 = 줄([...GPT멈춤(['가', '나']), ...GPT멈춤(['다'], 'error')], 1);
  assert.equal(섞임.title, 'GPT 앱 예약 3개가 빈손으로 끝나고 있어요');
  assert.equal(섞임.detail, '까닭은 사용량(12월 27일 11시 10분에 풀려요) 2개, 다른 오류 1개예요. '
    + '멈춘 것: 가, 나, 다. 1개는 앱에 남은 기록을 찾지 못해 확인하지 못했어요.');
  // 알림이 많은 날 남는 앞 60자에도 까닭이 빠짐없이 들어 있다
  assert.match(줄([...GPT멈춤(['가', '나']), ...GPT멈춤(['다'], 'plan'), ...GPT멈춤(['라'], 'login')]).detail.slice(0, 60), /^까닭은 사용량\(12월 27일 11시 10분에 풀려요\) 2개, 요금제 1개, 로그인 1개예요\./);

  // 이름이 길고 까닭이 셋이면 보일 이름을 줄여 문장이 잘리지 않게 하고, 이름 속 기호는 옮기지 않는다
  const 긴이름 = '아주 긴 이름을 가진 예약 · 원문 대조와 갱신과 확인 — 덧붙인 설명';
  const 길게 = 줄([...GPT멈춤([긴이름, 긴이름]), ...GPT멈춤([긴이름], 'plan'), ...GPT멈춤([긴이름], 'login')], 3);
  assert.ok(길게.detail.length <= 240, String(길게.detail.length));
  assert.match(길게.detail, /멈춘 것: 아주 긴 이름을 가진 예약 원문 대조와 갱신과 확인, 아주 긴 이름을 가진 예약 원문 대조와 갱신과 확인 말고도 2개\. 3개는 [^.]+\.$/);
  for (const x of [하나, 풀림, 섞임, 길게]) assert.doesNotMatch(x.title + x.detail, /[·—]|덧붙인/);
});

async function 허깅페이스시험(파일들, 확인) {
  const 환경 = 임시장환경();
  try {
    const hfStateDir = path.join(환경.dir, 'hf');
    fs.mkdirSync(hfStateDir);
    for (const [이름, 값] of Object.entries(파일들(환경))) {
      fs.writeFileSync(path.join(hfStateDir, 이름), JSON.stringify(값), 'utf8');
    }
    const sent = [];
    const r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, hfStateDir });
    확인(r, sent);
  } finally {
    환경.지우기();
  }
}

function 허깅페이스알림확인(r, sent, 글) {
  assert.equal(r.status, 'sent');
  assert.deepEqual(r.attentionIds, ['hf-pro-health']);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].opts.silent, true);
  assert.match(sent[0].text, /허깅페이스 PRO 점검 필요/);
  assert.match(sent[0].text, 글);
}

test('허깅페이스: 상태 파일이 없거나 자동 운영이 정상이면 알리지 않는다', async () => {
  const 조용 = (r, sent) => {
    assert.equal(r.status, 'ok');
    assert.equal(sent.length, 0);
  };
  await 허깅페이스시험(() => ({}), 조용);
  await 허깅페이스시험((e) => ({ '자동운영.json': { 때: e.recent, 문제들: [] } }), 조용);
  assert.deepEqual(아침점검.허깅페이스건강점검({ 상태폴더: path.join(os.tmpdir(), 'synk-없는-hf-폴더') }), []);
});

test('허깅페이스: 멈춤.json이나 추론멈춤.json이 있으면 무음 알림에 1줄 싣는다', async () => {
  await 허깅페이스시험(() => ({ '멈춤.json': { 까닭: '한도 초과' } }), (r, sent) => 허깅페이스알림확인(r, sent, /ZeroGPU 넘침 멈춤: 한도 초과/));
  await 허깅페이스시험(() => ({ '추론멈춤.json': { 까닭: '402 응답' } }), (r, sent) => 허깅페이스알림확인(r, sent, /추론 멈춤: 402 응답/));
});

test('허깅페이스: 자동운영.json에 문제들이 있으면 앞 3건을 알린다', async () => {
  await 허깅페이스시험(
    (e) => ({ '자동운영.json': { 때: e.recent, 문제들: ['Space synk-media-studio 상태 RUNTIME_ERROR', '둘째', '셋째', '넷째'] } }),
    (r, sent) => {
      허깅페이스알림확인(r, sent, /RUNTIME_ERROR/);
      assert.match(sent[0].text, /셋째/);
      assert.doesNotMatch(sent[0].text, /넷째/);
    },
  );
});

test('허깅페이스: 마지막 자동 운영이 40시간 전이면 멈춤을 알린다', async () => {
  await 허깅페이스시험(
    (e) => ({ '자동운영.json': { 때: new Date(e.now.getTime() - 40 * 3600_000).toISOString(), 문제들: [] } }),
    (r, sent) => 허깅페이스알림확인(r, sent, /매일 자동 동기화가 40시간 넘게 멈춤/),
  );
});

test('허깅페이스: 멈춤 파일과 자동 운영이 같은 멈춤을 적어도 한 번만 알린다', async () => {
  const 문제들 = ['ZeroGPU 멈춤: 한도 초과', '월 $2 추론 멈춤: 402 응답', '첫째', '둘째', '셋째', '넷째'];
  await 허깅페이스시험((e) => ({ '멈춤.json': { 까닭: '한도 초과' }, '자동운영.json': { 때: e.recent, 문제들: ['ZeroGPU 멈춤: 한도 초과'] } }), (r, sent) => {
    허깅페이스알림확인(r, sent, /점검 필요 \(1건\)/);
    assert.equal(sent[0].text.match(/한도 초과/g).length, 1);
  });
  await 허깅페이스시험(
    (e) => ({ '멈춤.json': { 까닭: '한도 초과' }, '추론멈춤.json': { 까닭: '402 응답' }, '자동운영.json': { 때: e.recent, 문제들 } }),
    (r, sent) => {
      허깅페이스알림확인(r, sent, /점검 필요 \(5건\)/);
      assert.match(sent[0].text, /셋째/);
      assert.doesNotMatch(sent[0].text, /넷째/);
    },
  );
  // 멈춤 파일이 없으면 자동 운영이 적은 멈춤을 그대로 알린다
  await 허깅페이스시험((e) => ({ '멈춤.json': { 까닭: 'x' }, '자동운영.json': { 때: e.recent, 문제들 } }), (r, sent) => 허깅페이스알림확인(r, sent, /추론 멈춤: 402 응답/));
});

test('허깅페이스: 동기화를 건너뛴 새 회차가 멈춘 동기화를 가리지 않는다', async () => {
  const 전 = (e, 시간) => new Date(e.now.getTime() - 시간 * 3600_000).toISOString();
  const 회차 = (e, 시간) => ({ '자동운영.json': { 때: e.recent, 동기화: { 건너뜀: true }, 문제들: [], 마지막동기화때: 시간 ? 전(e, 시간) : null } });
  await 허깅페이스시험((e) => 회차(e, 40), (r, sent) => 허깅페이스알림확인(r, sent, /매일 자동 동기화가 40시간 넘게 멈춤/));
  await 허깅페이스시험((e) => 회차(e, 0), (r, sent) => 허깅페이스알림확인(r, sent, /동기화 멈춤/));
  await 허깅페이스시험((e) => 회차(e, 20), (r, sent) => {
    assert.equal(r.status, 'ok');
    assert.equal(sent.length, 0);
  });
});

test('오리진 매일 동기화: 정상이면 0건이고, 오류 · 36시간 넘김 · 손상 · 없음을 무음 알림 한 줄로 알린다', async () => {
  const 환경 = 임시장환경();
  try {
    const 파일 = path.join(환경.dir, '매일동기화_상태.json');
    const 전 = (시간) => new Date(환경.now.getTime() - 시간 * 3600_000).toISOString();
    const 값 = (더 = {}) => ({ 판: 1, 실행때: 전(4), 반응: { 상태: '정상' }, 수집: { 상태: '정상' }, 전환: { 상태: '정상' }, ...더 });
    const 점검 = (글) => {
      fs.writeFileSync(파일, typeof 글 === 'string' ? 글 : JSON.stringify(글), 'utf8');
      return 아침점검.오리진매일동기화점검({ 상태파일: 파일, 지금: 환경.now });
    };
    const 하나 = (문제, 식) => { assert.equal(문제.length, 1, 문제.join()); assert.match(문제[0], 식); };
    하나(아침점검.오리진매일동기화점검({ 상태파일: 파일, 지금: 환경.now }), /없음/);
    assert.deepEqual(점검(값()), []);
    assert.deepEqual(점검(값({ 실행때: 전(36) })), [], '꼭 36시간은 넘은 것이 아니다');
    하나(점검(값({ 실행때: 전(37) })), /37시간 넘게 멈춤/);
    const 알림 = (목록, 상태='정상', 시각=전(4)) => 점검(값({실행때:시각, 반응:{상태:'정상',성과:{미반영:{상태,목록}}}}));
    const 사본 = [{종류:'완료 기록 대조',작업:'private'}, {종류:'후속 작업 확인'}];
    하나(알림(사본), /완료 기록 1건, 후속 작업 1건/);
    assert.doesNotMatch(알림(사본)[0], /private/);
    assert.deepEqual(알림(사본,'정상',전(13)),[]);
    assert.deepEqual(알림([]),[]);
    하나(알림([],'조회 실패'),/확인하지 못함/);
    하나(점검(값({ 반응: { 상태: '오류', 오류: '요약 깨짐' } })), /반응 장부 오류: 요약 깨짐/);
    하나(점검(값({ 수집: { 상태: '잠김' } })), /수집 연계 잠김/);
    하나(점검(값({ 수집: undefined })), /수집 연계 상태 없음/);
    하나(점검(값({ 전환: { 상태: '오류', 오류: '공개본 확인 단계에서 멈췄습니다' } })), /채널별 전환 집계 오류: 공개본 확인/);
    for (const 깨진 of ['{깨짐', '', 'null', '[]', JSON.stringify(값({ 실행때: 'x' }))]) 하나(점검(깨진), /읽지 못함/);

    const sent = [];
    const 공통 = { ...계기판공통(환경, sent), skipWorkflowBoardSync: true, originSyncStateFile: 파일 };
    점검(값());
    assert.equal((await 아침점검.실행(공통)).status, 'ok');
    점검(값({ 반응: { 상태: '오류', 오류: '요약 깨짐' } }));
    assert.equal((await 아침점검.실행({ ...공통, skipOriginSyncCheck: true })).status, 'ok');
    const r = await 아침점검.실행(공통);
    assert.deepEqual(r.attentionIds, ['origin-daily-sync']);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].opts.silent, true);
    assert.match(sent[0].text, /오리진 매일 동기화 점검 필요/);
  } finally {
    환경.지우기();
  }
});

test('만료 D-7 · Claude 앱 계정 85%: 문제가 없으면 조용하고, 있으면 무음 1통에 한 줄씩 싣고, 주입이 없는 시험 실행과 끄기 옵션에서는 보지 않는다(12-06)', async () => {
  const 환경 = 임시장환경('2026-12-08T00:00:00.000Z'); // KST 12-08 09:00
  try {
    const 감시파일 = path.join(환경.dir, '만료감시.json');
    fs.writeFileSync(감시파일, JSON.stringify({ 항목: [{ 별칭: 'acct1', 무엇: '무료 크레딧', 만료일: '2026-12-15', 조치: '소진' }] }));
    const 먼감시 = path.join(환경.dir, '먼감시.json');
    fs.writeFileSync(먼감시, JSON.stringify({ 항목: [{ 별칭: 'acct2', 만료일: '2027-03-05' }] }));
    const 설정 = path.join(환경.dir, '.claude.json');
    fs.writeFileSync(설정, JSON.stringify({ oauthAccount: { emailAddress: 'me@example.invalid' } }));
    const 구독 = path.join(환경.dir, 'subs');
    fs.mkdirSync(구독);
    const 뒤 = 환경.now.getTime() + 86400_000;
    const 보드 = (내사용률) => fs.writeFileSync(path.join(구독, 'board.json'), JSON.stringify([
      { service: 'claude', source: 'auto', email: 'me@example.invalid', folder: 'claude-me', loginUntil: 뒤, live: { weekly: { usedPercent: 내사용률, resetsAt: 뒤 } } },
      { service: 'claude', source: 'auto', email: 'spare@example.invalid', folder: 'claude-spare', loginUntil: 뒤, live: { weekly: { usedPercent: 20, resetsAt: 뒤 } } },
    ]));

    const sent = [];
    const 공통 = { ...계기판공통(환경, sent), skipWorkflowBoardSync: true, openaiBudgetFile: null, claudeConfigFile: 설정, claudeSubsDir: 구독 };

    보드(84);
    assert.equal((await 아침점검.실행({ ...공통, expiryWatchFile: 먼감시 })).status, 'ok');
    assert.equal(sent.length, 0);

    보드(96);
    const 마른 = await 아침점검.실행({ ...공통, dryRun: true, expiryWatchFile: 감시파일 });
    assert.equal(마른.status, 'dryrun');
    assert.deepEqual(마른.attentionIds, ['expiry-watch', 'claude-app-weekly-limit']);
    assert.match(마른.text, /- 만료 임박 1건\n {2}acct1 무료 크레딧 D-7\(2026-12-15\): 소진/);
    assert.match(마른.text, /- Claude 앱 계정 주간 한도 96% — 계정 전환 필요\n {2}현재 me\(96%\) · 전환 추천: spare\(20%\)/);
    assert.ok(!마른.text.includes('example.invalid'));
    assert.equal(sent.length, 0);

    const r = await 아침점검.실행({ ...공통, expiryWatchFile: 감시파일 });
    assert.equal(r.status, 'sent');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].opts.silent, true);

    // 끄기 옵션과, 주입 없이 도는 시험 실행에서는 보지 않는다
    const 끔 = await 아침점검.실행({ ...공통, dryRun: true, expiryWatchFile: 감시파일, skipExpiryCheck: true, skipAppAccountCheck: true });
    assert.equal(끔.status, 'ok');
    const 주입없음 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true });
    assert.deepEqual(주입없음.attentionIds, []);

    // 점검 함수가 예외를 던져도 아침 점검은 끝난다
    const 예외 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
      expiryCheck: () => { throw new Error('깨짐'); }, appAccountCheck: async () => { throw new Error('깨짐'); } });
    assert.equal(예외.status, 'ok');
  } finally {
    환경.지우기();
  }
});

test('클로드 예약 · 티스토리 세션: 이상이 있을 때만 아침 점검 알림에 합류하고, 미설치면 조용하다', async () => {
  const 환경 = 임시장환경();
  try {
    const 클로드 = path.join(환경.dir, 'claude-sched', 'state.json');
    const 티스토리 = path.join(환경.dir, 'tistory-keepalive', 'state.json');
    let sent = [];
    let r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, claudeSchedStateFile: 클로드, tistoryKeepaliveStateFile: 티스토리 });
    assert.equal(r.status, 'ok');
    assert.equal(sent.length, 0);

    fs.mkdirSync(path.dirname(클로드), { recursive: true });
    fs.mkdirSync(path.dirname(티스토리), { recursive: true });
    fs.writeFileSync(클로드, JSON.stringify({ tasks: { 'synk-daily-threads': { lastExitCode: 3, consecutiveFailures: 1, lastFailExitCode: 3, lastFailAt: new Date(new Date(환경.now).getTime() - 3600_000).toISOString(), lastRunAt: new Date(new Date(환경.now).getTime() - 3600_000).toISOString() } } }));
    fs.writeFileSync(티스토리, JSON.stringify({ status: 'need_password', consecutiveFailures: 1 }));
    sent = [];
    r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, claudeSchedStateFile: 클로드, tistoryKeepaliveStateFile: 티스토리 });
    assert.equal(r.status, 'sent');
    assert.deepEqual([...r.attentionIds].sort(), ['claude-sched-health', 'tistory-keepalive-health']);
    assert.match(sent[0].text, /synk-daily-threads: 구독 계정이 모두 한도/);
    assert.match(sent[0].text, /티스토리 카카오 비밀번호 다시 로그인 필요/);

    // 점검 함수가 던져도 아침 점검은 막히지 않는다
    sent = [];
    r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, claudeSchedCheck: () => { throw new Error('x'); }, skipTistoryKeepaliveCheck: true });
    assert.equal(r.status, 'ok');
  } finally {
    환경.지우기();
  }
});

test('SYNK 예약 연속 실패(12-12): 연달아 실패한 예약만 알림 한 줄로 싣고, 없으면 조용하며, 점검이 던져도 막히지 않는다 · 주입 없는 시험 실행에서는 보지 않는다', async () => {
  const 환경 = 임시장환경();
  try {
    let sent = [];
    const 줄 = 'SYNK 서버 자동화 받기: 5회 연속 실패(종료 1, 12-12 21:23부터) — 게시 성과 요약을 다시 만들지 못했습니다';
    let r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, schedTaskCheck: () => [줄] });
    assert.equal(r.status, 'sent');
    assert.deepEqual(r.attentionIds, ['sched-task-failures']);
    assert.match(sent[0].text, /손볼 SYNK 예약 1건/);
    assert.ok(sent[0].text.includes('SYNK 서버 자동화 받기: 5회 연속 실패'), sent[0].text);
    sent = [];
    r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, schedTaskCheck: () => [] });
    assert.deepEqual(r.attentionIds, []);
    r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, schedTaskCheck: () => { throw new Error('x'); } });
    assert.equal(r.status, 'ok');
    r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, schedTaskCheck: () => [줄], skipSchedTaskCheck: true });
    assert.deepEqual(r.attentionIds, [], '끄기 옵션');
    assert.equal(sent.length, 0);
  } finally {
    환경.지우기();
  }
});

test('결과 감시가 센 것은 알림 한 줄로 싣고, 없거나 점검이 던지면 조용하다', async () => {
  const 환경 = 임시장환경();
  try {
    let sent = [];
    const 줄 = '어제(12월 24일) 나갔어야 할 8개 가운데 5개만 나간 것이 확인돼요';
    let r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, outcomeCheck: async () => [줄] });
    assert.deepEqual(r.attentionIds, ['outcome-watch']);
    assert.match(sent[0].text, /실제로 나오지 않은 것 1건/);
    assert.ok(sent[0].text.includes(줄), sent[0].text);
    for (const outcomeCheck of [() => [], () => { throw new Error('x'); }]) {
      r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, outcomeCheck });
      assert.deepEqual(r.attentionIds, []);
    }
  } finally {
    환경.지우기();
  }
});

test('만료 임박 5건이면 다섯째 항목의 별칭과 만료일까지 아침 점검 글에서 잘리지 않는다(12-06 GA10)', async () => {
  const 환경 = 임시장환경('2026-12-20T00:00:00.000Z'); // KST 12-20 09:00
  try {
    const sent = [];
    // 감시 파일은 때마다 늘고 주니(12-19) 그날의 다섯 줄을 여기 적어 두고 다섯 건이 잘리지 않는지 본다
    const 다섯 = [
      ['q121235', 'OpenAI 무료 API 크레딧(168달러)', '2026-12-15'],
      ['unmet29', 'Claude 무료 API 크레딧(PC 공용 키 하나)', '2026-12-21'],
      ['hoyoointernational', 'Claude 무료 API 크레딧(200달러) 만료와 Ultra 자동 갱신', '2026-12-22'],
      ['muse1', 'Muse Code Power Usage 구독', '2026-12-22'],
      ['lalamerrose', 'OpenAI 무료 API 크레딧(146달러)', '2026-12-25'],
    ].map(([별칭, 무엇, 만료일]) => ({ 별칭, 무엇, 만료일, 조치: '만료 전 확인' }));
    const 오건감시 = path.join(환경.dir, '만료감시_5건.json');
    fs.writeFileSync(오건감시, JSON.stringify({ 항목: 다섯 }));
    const r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, openaiBudgetFile: null,
      expiryWatchFile: 오건감시, skipAppAccountCheck: true });
    assert.ok(r.attentionIds.includes('expiry-watch'));
    const 줄 = r.text.split('\n');
    const i = 줄.indexOf('- 만료 임박 5건');
    assert.ok(i >= 0, r.text);
    const 설명 = 줄[i + 1];
    assert.match(설명, /lalamerrose [^·]*D-5\(12-25\)$/);
    for (const 별칭 of ['q121235', 'unmet29', 'hoyoointernational', 'muse1', 'lalamerrose']) assert.ok(설명.includes(별칭), 별칭);
    assert.ok(!설명.endsWith('…'));
  } finally {
    환경.지우기();
  }
});

test('만료 D-7 · Claude 85% 경보는 다른 알림이 8건 넘게 쌓여도 텔레그램 본문 앞에 실린다(2차 교차 검수 GB4)', async () => {
  const 환경 = 임시장환경('2026-12-08T00:00:00.000Z');
  try {
    const 오래전 = new Date(환경.now.getTime() - 10 * 86400_000).toISOString();
    fs.writeFileSync(환경.backupFile, JSON.stringify({
      schemaVersion: 1,
      checkedAt: new Date(환경.now.getTime() - 5 * 60_000).toISOString(),
      components: Array.from({ length: 10 }, (_, i) => ({ id: `part${i}`, label: `백업 조각 ${i}`, status: 'failed', lastSuccessAt: 오래전, codes: ['E_FAIL'] })),
    }), 'utf8');
    const sent = [];
    const r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true,
      docHealthCheck: () => ['문서 하나'], staleWorktreesCheck: () => [{ 이름: '사본', 경과일: 20 }],
      expiryCheck: () => [{ 글: 'acct1 무료 크레딧 D-7(2026-12-15)', 짧은글: 'acct1 D-7(12-15)', 별칭: 'acct1', 만료일: '2026-12-15', 표시: 'D-7' }],
      appAccountCheck: () => ({ 문제: { 제목: 'Claude 앱 계정 주간 한도 96% — 계정 전환 필요', 세부: '현재 me(96%)' } }) });
    assert.ok(r.attentionIds.length > 8, r.attentionIds.join());
    assert.deepEqual(r.attentionIds.slice(0, 2), ['expiry-watch', 'claude-app-weekly-limit']);
    assert.equal(sent.length, 1);
    assert.match(sent[0].text, /만료 임박 1건/);
    assert.match(sent[0].text, /Claude 앱 계정 주간 한도 96%/);
    assert.match(sent[0].text, /그 밖에 \d+건 더 있어요/);
  } finally {
    환경.지우기();
  }
});

test('티스토리 세션: 성공 기록 전 초기 양보(busy_clip · busy)는 처음 본 지 24시간 안이면 조용하고, 넘으면 알린다(GA6)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-아침-티스토리-'));
  try {
    const f = path.join(dir, 'state.json');
    const 지금 = new Date('2026-12-06T09:00:00Z');
    const h = (n) => new Date(지금.getTime() - n * 3600_000).toISOString();
    const 점검 = (v) => { fs.writeFileSync(f, JSON.stringify(v)); return 아침점검.티스토리세션건강점검({ 상태파일: f, 지금 }); };
    // 첫 회차부터 네이버 클립에 양보만 함(status 없음) — 6시간
    assert.deepEqual(점검({ firstSeenAt: h(6), lastSkippedAt: h(1), lastSkipReason: 'busy_clip', consecutiveFailures: 0 }), []);
    assert.deepEqual(점검({ firstSeenAt: h(6), lastSkipReason: 'busy' }), []);
    assert.deepEqual(점검({ lastStatus: 'busy_clip', consecutiveFailures: 0, lastRunAt: h(3) }), []);
    // 24시간이 지나도 성공이 없으면 알린다
    assert.match(점검({ firstSeenAt: h(30), lastSkipReason: 'busy_clip', consecutiveFailures: 0 })[0], /성공 기록 없음/);
    // 실패 상태면 유예하지 않는다
    assert.match(점검({ firstSeenAt: h(2), status: 'aside_offline', lastSkipReason: 'busy_clip', consecutiveFailures: 1 })[0], /성공 기록 없음/);
    // 처음 시각을 모르면 유예하지 않는다
    assert.match(점검({ lastSkipReason: 'busy_clip' })[0], /성공 기록 없음/);
    // lastSuccessAt도 성공으로 본다
    assert.deepEqual(점검({ status: 'already', lastSuccessAt: h(2), consecutiveFailures: 0 }), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('클로드 예약: 전부 한도는 최근 36시간 안 실패만 — 슬롯 건너뜀 뒤에도 유지, 오래된 주간 한도는 조용(GA5 · CA1)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-아침-클로드-'));
  try {
    const f = path.join(dir, 'state.json');
    const 지금 = new Date('2026-12-06T09:00:00Z');
    const h = (n) => new Date(지금.getTime() - n * 3600_000).toISOString();
    const 점검 = (t) => { fs.writeFileSync(f, JSON.stringify({ tasks: { x: t } })); return 아침점검.클로드예약건강점검({ 상태파일: f, 지금, 목록: null }); };
    assert.match(점검({ lastExitCode: 3, consecutiveFailures: 1, lastFailExitCode: 3, lastFailAt: h(35) })[0], /x: 구독 계정이 모두 한도/);
    assert.match(점검({ lastExitCode: 0, lastStatus: 'skipped_slot_busy', consecutiveFailures: 1, lastFailExitCode: 3, lastFailAt: h(10), lastRunAt: h(1) })[0], /모두 한도/);
    assert.deepEqual(점검({ lastExitCode: 3, consecutiveFailures: 1, lastFailExitCode: 3, lastFailAt: h(37) }), []);
    assert.deepEqual(점검({ lastExitCode: 3, consecutiveFailures: 1 }), [], '시각이 없으면 한도 경보를 내지 않는다');
    assert.deepEqual(점검({ lastExitCode: 0, consecutiveFailures: 0, lastFailExitCode: 3, lastFailAt: h(2) }), [], '성공으로 연속 실패가 0이면 조용');
    // 양성 대조: 정지 파일이 없으면 연속 실패를 알린다(CA2)
    assert.match(점검({ lastExitCode: 1, consecutiveFailures: 5, lastFailAt: h(1) })[0], /x: 5번 연속 실패/);
    // 원복 정지 파일이 있으면 끈 작업
    fs.writeFileSync(path.join(dir, 'restored-x.flag'), 'restored\n');
    assert.deepEqual(점검({ lastExitCode: 1, consecutiveFailures: 5, lastFailAt: h(1) }), []);
    // 정지 파일을 푼 뒤 옛 lastStatus: 'disabled'만 남아 며칠 안 돌면 미실행 경보(CB3 · CA2)
    fs.rmSync(path.join(dir, 'restored-x.flag'));
    fs.writeFileSync(f, JSON.stringify({ tasks: { x: { lastStatus: 'disabled', lastRunAt: h(72) } } }));
    const 목록 = { tasks: [{ id: 'x', mode: 'local-rotate', schedule: { type: 'daily' } }] };
    assert.match(아침점검.클로드예약건강점검({ 상태파일: f, 지금, 목록 }).join('\n'), /x: 오래 안 돈 작업\(72시간째/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('24시간 미응답 고객 문의는 맨 앞으로 강제 승격하고, 건수 · 긴급 · 최장 경과 · 링크만 싣는다(Wave 3C)', async () => {
  const 환경 = 임시장환경('2026-12-08T00:00:00.000Z');
  try {
    const sent = [];
    const 비밀 = ['private-customer@example.test', 'SECRET-ORIGINAL-TEXT'];
    const r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
      expiryCheck: () => [{ 글: 'acct1 무료 크레딧 D-7(2026-12-15)', 짧은글: 'acct1 D-7(12-15)', 별칭: 'acct1', 만료일: '2026-12-15', 표시: 'D-7' }],
      csOverdueCheck: async () => ({ count: 2, items: [
        { id: 'web-1', tier: 'urgent', dept: 'SHIFT', overdueHours: 30, createdAt: '2026-12-06T00:00:00.000Z', email: 비밀[0], message: 비밀[1] },
        { id: 'web-2', tier: 'normal', dept: 'ALL', overdueHours: 3, createdAt: '2026-12-06T20:00:00.000Z' },
      ] }) });
    assert.equal(r.status, 'dryrun');
    assert.ok(r.attentionIds.includes('cs-overdue'));
    assert.ok(r.attentionIds.indexOf('cs-overdue') < 2, r.attentionIds.join());
    assert.match(r.text, /24시간 미응답 고객 문의 2건/);
    assert.match(r.text, /긴급 1건 · 기한 넘긴 지 최장 30시간 · https:\/\/workspace\.synk\.im\/\?tab=crm/);
    for (const 값 of 비밀) assert.ok(!r.text.includes(값), 값);

    // 0건, 끄기, 주입 없는 시험 실행은 조용하다
    for (const 옵션 of [{ csOverdueCheck: () => ({ count: 0, items: [] }) }, { csOverdueCheck: () => ({ count: 3, items: [] }), skipCsOverdueCheck: true }, {}]) {
      const 조용 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, ...옵션 });
      assert.ok(!조용.attentionIds.includes('cs-overdue'));
      assert.ok(!조용.attentionIds.includes('cs-overdue-check-failed'));
    }
    // 점검 자체가 깨지면 승격 항목 없이 낮은 순위 경고 한 줄만 남고 아침 점검은 끝까지 간다(페이블 P2 #74).
    const 깨짐 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, csOverdueCheck: () => { throw new Error('깨짐'); } });
    assert.equal(깨짐.status, 'dryrun');
    assert.ok(!깨짐.attentionIds.includes('cs-overdue'));
    assert.ok(깨짐.attentionIds.includes('cs-overdue-check-failed'));
    assert.equal(sent.length, 0);
  } finally {
    환경.지우기();
  }
});

test('새 AI 상담은 한국어 요약으로 영업 칸에 싣고, 한 통이 나간 뒤에만 실은 상담으로 적어 다음 날 되풀이하지 않는다(12-24)', async () => {
  const 환경 = 임시장환경('2026-12-25T00:00:00.000Z');
  const 시각 = (글) => Date.parse(`${글}:00.000Z`);
  const 상담 = (id, 더 = {}) => ({ id, at: 시각('2026-12-24T03:00'), level: 'plain', channel: '홈페이지 채팅', language: '영어', durationSec: 39, summary: '값을 물었습니다.', toolErrors: 0, ...더 });
  try {
    const sent = [];
    let 목록 = [상담('c1', { language: '몽골어', summary: '이름 술드를 한글로 쓰는 법을 물었습니다.' }), 상담('c2', { level: 'notable', summary: '견적을 부탁했습니다.' }), 상담('c0', { level: 'reply', told: true })];
    const 공통 = { ...계기판공통(환경, sent), skipWorkflowBoardSync: true, consultRead: async () => ({ 상담들: 목록, 못읽은날: 0 }) };
    const 실은파일 = path.join(환경.점검방, 'ai-consult-shown.json');

    const 마른 = await 아침점검.실행({ ...공통, dryRun: true });
    assert.match(마른.text, /오늘 볼 영업 기회\n- 새 AI 상담 2건\n  연락처 없이 간 손님: 영어, 견적을 부탁했습니다\.\n  AI가 답한 상담: 몽골어, 이름 술드를 한글로 쓰는 법을 물었습니다\.\n  앞서 바로 알려 드린 상담 1건은 뺐어요\.\n  모두 보기 https:\/\/elevenlabs\.io\/app\/agents\/history/);
    assert.ok(!fs.existsSync(실은파일), '마른실행은 기록하지 않는다');

    // 못 나간 날은 적지 않아 다음 날 다시 실린다
    const 실패 = await 아침점검.실행({ ...공통, sender: async () => ({ ok: false, error: 'x' }) });
    assert.equal(실패.status, 'failed');
    assert.ok(!fs.existsSync(실은파일));

    // 상담만 있는 날에도 소리 없이 한 통
    const 다음날 = { now: new Date('2026-12-26T00:00:00.000Z') };
    const 보냄 = await 아침점검.실행({ ...공통, ...다음날 });
    assert.equal(보냄.status, 'sent');
    assert.ok(보냄.shownIds.includes('ai-consult'));
    assert.deepEqual([sent.length, sent[0].opts.silent], [1, true]);
    const 실은 = () => Object.keys(JSON.parse(fs.readFileSync(실은파일, 'utf8')).ids).sort();
    assert.deepEqual(실은(), ['c0', 'c1', 'c2']);

    // 새 상담만 실리고, 새 상담이 없으면 조용하다
    목록 = [...목록, 상담('c3', { at: 시각('2026-12-26T03:00'), summary: '카드 결제가 되는지 물었습니다.' })];
    const 셋째날 = await 아침점검.실행({ ...공통, now: new Date('2026-12-27T00:00:00.000Z'), dryRun: true });
    assert.match(셋째날.text, /새 AI 상담 1건\n  AI가 답한 상담: 영어, 카드 결제가 되는지 물었습니다\./);
    목록 = 목록.slice(0, 3);
    const 없음 = await 아침점검.실행({ ...공통, now: new Date('2026-12-27T00:00:00.000Z'), dryRun: true });
    assert.ok(!없음.attentionIds.includes('ai-consult'));

    // 읽지 못한 날은 까닭 한 줄만 남기고 점검은 끝까지 간다. 주입이 없거나 끄면 보지 않는다
    const 못읽음 = await 아침점검.실행({ ...공통, dryRun: true, consultRead: async () => { throw new Error('상담 저장소 응답 503'); } });
    assert.ok(못읽음.attentionIds.includes('ai-consult-unreadable') && !못읽음.attentionIds.includes('ai-consult'));
    assert.match(못읽음.text, /AI 상담 기록을 읽지 못했어요\n  상담 저장소 응답 503\. 다시 읽히는 날 못 실은 상담까지/);
    // 앞날 것은 읽혔는데 새로 온 하루치만 열리지 않아도 조용히 넘어가지 않는다
    const 하루못읽음 = await 아침점검.실행({ ...공통, dryRun: true, consultRead: async () => ({ 상담들: 목록, 못읽은날: 1 }) });
    assert.ok(하루못읽음.attentionIds.includes('ai-consult-unreadable') && !하루못읽음.attentionIds.includes('ai-consult'));
    assert.match(하루못읽음.text, /하루 목록 1개가 열리지 않음/);

    // 상담이 몰린 날은 나머지를 건수로 접고, 다음 날로 미루지 않는다
    목록 = Array.from({ length: 20 }, (_, i) => 상담(`d${String(i).padStart(2, '0')}`, { at: 시각('2026-12-27T03:00') + i, summary: '작은 카페에 맞는 광고와 결제 방법을 물었습니다. '.repeat(4) }));
    const 첫날 = await 아침점검.실행({ ...공통, now: new Date('2026-12-28T00:00:00.000Z') });
    const 첫날실린 = (첫날.text.match(/AI가 답한 상담: /g) || []).length;
    assert.ok(첫날실린 > 0 && 첫날실린 < 20 && 첫날.text.includes(`그 밖에 AI가 답한 상담 ${20 - 첫날실린}건이 더 있어요.`), 첫날.text);
    assert.deepEqual(실은(), ['c0', 'c1', 'c2', ...목록.map((x) => x.id)]);
    const 이튿날 = await 아침점검.실행({ ...공통, now: new Date('2026-12-29T00:00:00.000Z'), dryRun: true });
    assert.ok(!이튿날.attentionIds.includes('ai-consult'));

    // 바로 알려 드린 상담뿐인 날은 싣지 않고 번호만 적어 둔다(마른실행은 적지 않는다). 그래야 다음 한 통이 며칠 치를 세지 않는다
    const 앞목록 = 목록;
    목록 = [...목록, 상담('t1', { level: 'reply', told: true }), 상담('t2', { level: 'reply', told: true })];
    for (const dryRun of [true, false]) {
      const 조용한날 = await 아침점검.실행({ ...공통, now: new Date('2026-12-29T00:00:00.000Z'), dryRun });
      assert.ok(!조용한날.attentionIds.some((id) => id.startsWith('ai-consult')));
      assert.equal(실은().includes('t1') && 실은().includes('t2'), !dryRun);
    }
    목록 = [...목록, 상담('t3', { told: true }), 상담('n1')];
    const 그다음 = await 아침점검.실행({ ...공통, now: new Date('2026-12-30T00:00:00.000Z'), dryRun: true });
    assert.match(그다음.text, /새 AI 상담 1건\n  AI가 답한 상담: 영어, 값을 물었습니다\.\n  앞서 바로 알려 드린 상담 1건은 뺐어요\./);
    목록 = 앞목록;

    // 실은 기록을 열지 못하면 앞서 실은 것까지 되풀이하지 않고, 읽지 못했다고만 알린다
    fs.renameSync(실은파일, `${실은파일}.keep`); fs.mkdirSync(실은파일);
    const 잠김 = await 아침점검.실행({ ...공통, dryRun: true });
    assert.ok(잠김.attentionIds.includes('ai-consult-unreadable') && !잠김.attentionIds.includes('ai-consult'));
    fs.rmdirSync(실은파일); fs.renameSync(`${실은파일}.keep`, 실은파일);
    // 깨진 기록도 비어 있는 것으로 보지 않는다. 어느 파일인지 알리고, 한 통이 나가도 그 파일을 덮어쓰지 않는다
    fs.writeFileSync(실은파일, '{깨짐');
    const 깨진날 = await 아침점검.실행({ ...공통, now: new Date('2026-12-31T00:00:00.000Z') });
    assert.ok(깨진날.status === 'sent' && 깨진날.shownIds.includes('ai-consult-unreadable') && !깨진날.shownIds.includes('ai-consult'));
    assert.match(깨진날.text, /파일이 깨짐\(지우면 다시 실림: .*ai-consult-shown\.json\)/);
    assert.equal(fs.readFileSync(실은파일, 'utf8'), '{깨짐');
    for (const 옵션 of [{ consultRead: undefined }, { skipConsultCheck: true }]) {
      const 조용 = await 아침점검.실행({ ...공통, dryRun: true, ...옵션 });
      assert.ok(!조용.attentionIds.some((id) => id.startsWith('ai-consult')));
    }
  } finally { 환경.지우기(); }
});

test('견적을 보낸 뒤 챙길 손님은 영업 칸에 한 줄로 싣고, 처음 보는 일이 생긴 날에만 다시 알린다(12-25)', async () => {
  const 환경 = 임시장환경('2026-12-26T00:00:00.000Z');
  const 수락 = { id: 'a', say: 'accepted' }, 답장 = { id: 'b', say: 'reply' };
  const 답 = (todo, unread = 0) => ({ report: { unread }, todo });
  try {
    const sent = [];
    let 지금것 = 답([수락]);
    const 부름 = [];
    const 공통 = { ...계기판공통(환경, sent), skipWorkflowBoardSync: true, quoteFollow: async (인자) => { 부름.push(인자); return 지금것; } };
    const 실은파일 = path.join(환경.점검방, 'quote-follow-shown.json');
    const 날 = (일) => ({ now: new Date(`2026-12-${일}T00:00:00.000Z`) });

    const 마른 = await 아침점검.실행({ ...공통, dryRun: true });
    assert.match(마른.text, /오늘 볼 영업 기회\n- 견적을 받은 손님에게 새로 챙길 일이 생겼어요\n  수락한 견적 1건\. 수락은 운영 승인함에, 답장은 회사 메일함에 있어요\./);
    assert.deepEqual([부름, fs.existsSync(실은파일)], [[{ record: false }], false], '마른실행은 기록하지 않는다');

    // 못 나간 날은 적지 않아 다음 날 다시 실리고, 나간 뒤에는 처음 보는 일만 센다
    await 아침점검.실행({ ...공통, sender: async () => ({ ok: false, error: 'x' }) });
    assert.ok(!fs.existsSync(실은파일));
    assert.ok((await 아침점검.실행({ ...공통, ...날(27) })).shownIds.includes('quote-follow'));
    assert.deepEqual([sent.length, sent[0].opts.silent], [1, true]);
    assert.ok(!(await 아침점검.실행({ ...공통, ...날(28), dryRun: true })).attentionIds.includes('quote-follow'));
    지금것 = 답([수락, 답장]);
    assert.match((await 아침점검.실행({ ...공통, ...날(28) })).text, /생겼어요\n  손님 답장 1건\./);
    // 하나를 끝내 줄어든 날과, 하루 사라졌다 돌아온 날에는 이미 본 말을 다시 싣지 않는다
    for (const todo of [[답장], [수락], [수락, 답장], []]) {
      지금것 = 답(todo);
      assert.ok(!(await 아침점검.실행({ ...공통, ...날(29) })).attentionIds.includes('quote-follow'), JSON.stringify(todo));
    }

    // 메일함이나 회사 서버를 읽지 못한 날은 고쳐질 때까지 날마다 한 줄로 알리고, 점검은 끝까지 간다
    for (const quoteFollow of [async () => 답([수락], 1), async () => { throw new Error('INCOMPLETE'); }]) {
      for (const 일 of [30, 31]) {
        const 못읽음 = await 아침점검.실행({ ...공통, ...날(일), quoteFollow });
        assert.ok(못읽음.shownIds.includes('quote-follow-unreadable') && !못읽음.attentionIds.includes('quote-follow'));
        assert.match(못읽음.text, /보낸 견적의 답을 확인하지 못했어요\n  .*회사 메일함을 봐 주세요/);
      }
    }
    // 주입이 없거나 끄면 보지 않는다
    for (const 옵션 of [{ quoteFollow: undefined }, { skipQuoteFollowCheck: true }]) {
      const 조용 = await 아침점검.실행({ ...공통, ...날(30), dryRun: true, ...옵션 });
      assert.ok(!조용.attentionIds.some((id) => id.startsWith('quote-follow')));
    }
  } finally { 환경.지우기(); }
});

test('한 통이 길어지는 날에는 AI 상담 글만 짧은 것으로 바꿔 한도 안에 싣는다(12-24)', () => {
  const 상담 = { id: 'ai-consult', needs_attention: true, title: '새 AI 상담 9건', detail: `짧은 상담 글 ${'가'.repeat(350)}`, longDetail: `긴 상담 글 ${'나'.repeat(580)}` };
  const 여유 = 아침점검.본문만들기([상담], null);
  assert.ok(여유.includes('긴 상담 글') && !여유.includes('짧은 상담 글'));
  const 일반 = Array.from({ length: 8 }, (_, i) => ({ id: `g${i}`, needs_attention: true, title: `일반 ${'다'.repeat(140)}`, detail: '라'.repeat(240) }));
  const 영업 = ['pulse-brief-radar', 'shift-b2b-lead-radar', 'inquiry-approval', 'cs-overdue'].map((id) => ({ id, needs_attention: true, title: `영업 ${'마'.repeat(100)}`, detail: '바'.repeat(240) }));
  const 날 = Array.from({ length: 6 }, (_, i) => ({ id: `t${i}`, kind: 'track_due', title: `날 ${'사'.repeat(50)}`, detail: '아'.repeat(40) }));
  const 가득 = 아침점검.본문만들기([...영업, 상담, ...일반, ...날], null);
  assert.ok(가득.length <= 3890, String(가득.length));
  assert.ok(가득.includes('짧은 상담 글') && !가득.includes('긴 상담 글'));
  assert.equal((가득.match(/^- 일반 /gm) || []).length, 8, '일반 경보 여덟 건이 밀려나지 않는다');
});

test('멈춘 것을 알리는 줄은 다른 줄에 밀리지 않고 앞에 오며, 모두 가득한 날에도 한 통 한도를 넘지 않는다(12-25)', () => {
  const 줄 = (id, 더 = {}) => ({ id, needs_attention: true, title: `${id} 제목 ${'가'.repeat(100)}`, detail: '나'.repeat(240), ...더 });
  const 일반 = Array.from({ length: 10 }, (_, i) => 줄(`g${i}`));
  const 멈춤 = ['claude-sched-health', 'gcs-backup-health', 'sched-task-failures', 'outcome-watch', 'gpt-app-task-stalls'].map((id) => 줄(id));
  const 차례 = (글) => [...글.matchAll(/^- (\S+) 제목/gm)].map((m) => m[1]);
  const 앞에온다 = [...멈춤].reverse().map((x) => x.id);
  const 본문 = 아침점검.본문만들기([...일반, ...멈춤], null);
  assert.deepEqual(차례(본문), [...앞에온다, 'g0', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6']);
  assert.match(본문, /그 밖에 3건 더 있어요\./);
  assert.deepEqual(차례(아침점검.본문만들기([...일반, 멈춤[2]], null)), ['sched-task-failures', 'g0', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7'], '하나만 멈춘 날은 여덟 줄이 그대로 남는다');
  const 영업 = ['pulse-brief-radar', 'shift-b2b-lead-radar', 'inquiry-approval', 'cs-overdue', 'quote-follow', 'ai-consult'].map((id) => 줄(id, { title: '영업'.repeat(75), longDetail: '다'.repeat(600) }));
  const 날 = Array.from({ length: 8 }, (_, i) => ({ id: i ? `t${i}` : 'track-due-older', kind: 'track_due', title: '남은 일'.repeat(40), detail: '라'.repeat(120) }));
  const 가득 = 아침점검.본문만들기([...영업, { id: 'marketing-play-scoreboard', title: '월요일 성적표', detail: '길별 실적'.repeat(200) }, ...일반, ...멈춤, ...날], { 예약: '백업' }, '실적'.repeat(150));
  assert.ok(가득.length <= 4096, String(가득.length));
  assert.equal((가득.match(/^- (gpt-app-task-stalls|outcome-watch|sched-task-failures|gcs-backup-health|claude-sched-health) /gm) || []).length, 5);
});

test('첫 연락 묶음: 승인을 기다리는 카드가 있는 날에만 「오늘 보낼 것 N건」과 승인함 주소를 맨 앞에 싣고, 점검이 깨져도 아침 점검은 끝까지 간다(12-14)', async () => {
  const 환경 = 임시장환경('2026-12-08T00:00:00.000Z');
  try {
    const sent = [];
    const 받은 = [];
    const 줄 = { id: 'sales-outreach-today', kind: 'sales_outreach', needs_attention: true, notify: true, title: '오늘 보낼 것 10건', detail: '운영 승인함에서 첫 연락 카드를 보고 「모두 승인」을 눌러 주세요. https://workspace.synk.im/?tab=ops-approvals' };
    const r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
      outreachCheck: async (o) => { 받은.push(o); return { 이벤트들: [줄] }; } });
    assert.equal(r.status, 'dryrun');
    assert.equal(받은.length, 1);
    assert.equal(typeof 받은[0].지금, 'number', '주입 점검도 실제 점검처럼 지금을 밀리초 숫자로 받는다');
    assert.ok(r.attentionIds.indexOf('sales-outreach-today') >= 0 && r.attentionIds.indexOf('sales-outreach-today') < 2, r.attentionIds.join());
    assert.match(r.text, /오늘 보낼 것 10건/);
    assert.match(r.text, /https:\/\/workspace\.synk\.im\/\?tab=ops-approvals/);
    // 카드가 없는 날, 끄기, 주입 없는 시험 실행은 조용하다
    for (const 옵션 of [{ outreachCheck: () => ({ 이벤트들: [] }) }, { outreachCheck: () => ({ 이벤트들: [줄] }), skipOutreachCheck: true }, {}]) {
      const 조용 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, ...옵션 });
      assert.ok(!조용.attentionIds.includes('sales-outreach-today'));
    }
    // 점검이 깨져도 아침 점검은 끝까지 가고, 깨진 것은 조용히 넘기지 않고 코드만 담은 한 줄로 알린다(12-15 카본 끝판 B)
    const 깨짐 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
      outreachCheck: () => { throw Object.assign(new Error('C:\\Users\\someone\\영업 깨짐'), { code: 'OUTREACH_FILE_BROKEN' }); } });
    assert.ok(['ok', 'dryrun'].includes(깨짐.status), 깨짐.status);
    assert.ok(!깨짐.attentionIds.includes('sales-outreach-today'));
    assert.ok(깨짐.attentionIds.includes('sales-outreach-check-failed'), 깨짐.attentionIds.join());
    assert.match(깨짐.text, /첫 연락 묶음 점검 확인 못 함/);
    assert.match(깨짐.text, /OUTREACH_FILE_BROKEN/);
    assert.doesNotMatch(깨짐.text, /someone/);
    assert.equal(sent.length, 0);
  } finally {
    환경.지우기();
  }
});

test('계정 낱말 댓글 셈: 알릴 것이 있는 날에만 맨 앞에 싣고, 끄거나 주입 없는 시험은 조용하며, 셈이 깨져도 끝까지 간다(12-19)', async () => {
  const 환경 = 임시장환경('2026-12-21T00:00:00.000Z');
  try {
    const sent = [];
    const 받은 = [];
    const 줄 = { id: 'account-word-L0001-count-2026-12-21', kind: 'account_word', needs_attention: true, notify: true,
      title: '@synk.mn 「ТЕСТ」 댓글 1번째 셈', detail: '지난 사흘 서버가 본 낱말 댓글과 자동 공개 답글은 인스타그램 3건과 3건이에요.' };
    const r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
      accountWordCheck: async (o) => { 받은.push(o); return { 이벤트들: [줄] }; } });
    assert.equal(받은.length, 1);
    assert.equal(typeof 받은[0].지금, 'number');
    assert.ok(r.attentionIds.indexOf(줄.id) >= 0 && r.attentionIds.indexOf(줄.id) < 3, r.attentionIds.join());
    assert.match(r.text, /「ТЕСТ」 댓글 1번째 셈/);
    for (const 옵션 of [{ accountWordCheck: () => ({ 이벤트들: [] }) }, { accountWordCheck: () => ({ 이벤트들: [줄] }), skipAccountWordCheck: true }, {}]) {
      const 조용 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, ...옵션 });
      assert.ok(!조용.attentionIds.some((id) => String(id).startsWith('account-word-')), 조용.attentionIds.join());
    }
    const 깨짐 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
      accountWordCheck: () => { throw Object.assign(new Error('C:\\Users\\someone\\낱말 깨짐'), { code: 'ROWS_INVALID' }); } });
    assert.ok(['ok', 'dryrun'].includes(깨짐.status), 깨짐.status);
    assert.ok(깨짐.attentionIds.includes('account-word-check-failed'), 깨짐.attentionIds.join());
    assert.match(깨짐.text, /ROWS_INVALID/);
    assert.doesNotMatch(깨짐.text, /someone/);
    assert.equal(sent.length, 0);
  } finally {
    환경.지우기();
  }
});

test('책 주간 업데이트: 빠진 날에만 싣고, 마른 실행은 기록을 쓰지 않게 넘기며, 점검이 깨져도 끝까지 간다(12-19)', async () => {
  const 환경 = 임시장환경('2026-12-08T00:00:00.000Z');
  try {
    const sent = [];
    const 받은 = [];
    const 줄 = { id: 'book-update-missing', kind: 'book_update', needs_attention: true, notify: true,
      title: '책 주간 업데이트가 비었어요(12월 14일 주)', detail: '한국어판은 12월 7일 주가 마지막이라 1주 밀렸어요.' };
    const 돌리기 = (옵션) => 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, ...옵션 });
    const r = await 돌리기({ bookUpdateCheck: async (o) => { 받은.push(o); return { 이벤트들: [줄] }; } });
    assert.equal(받은.length, 1);
    assert.equal(typeof 받은[0].지금, 'number');
    assert.equal(받은[0].쓰기, false);
    assert.ok(r.attentionIds.includes('book-update-missing'), r.attentionIds.join());
    assert.match(r.text, /책 주간 업데이트가 비었어요/);
    for (const 옵션 of [{ bookUpdateCheck: () => ({ 이벤트들: [] }) }, { bookUpdateCheck: () => ({ 이벤트들: [줄] }), skipBookUpdateCheck: true }, {}]) {
      const 조용 = await 돌리기(옵션);
      assert.ok(!조용.attentionIds.some((id) => String(id).startsWith('book-update-')), 조용.attentionIds.join());
    }
    const 깨짐 = await 돌리기({ bookUpdateCheck: () => { throw Object.assign(new Error('C:\\Users\\someone\\깨짐'), { code: 'SHAPE_CHANGED' }); } });
    assert.ok(깨짐.attentionIds.includes('book-update-check-failed'), 깨짐.attentionIds.join());
    assert.doesNotMatch(깨짐.text, /someone/);
    assert.equal(sent.length, 0);
  } finally { 환경.지우기(); }
});

test('페이스북 표지: 실어 보낸 편은 다음 날 조용하고 그 뒤에 빠진 편만 싣으며, 점검이 깨져도 끝까지 간다(12-22)', async () => {
  const 환경 = 임시장환경('2026-12-08T00:00:00.000Z');
  try {
    const sent = [];
    const 받은 = [];
    const 공용 = path.join(환경.dir, 'repo');
    const 걸림 = (편, 때) => {
      const 방 = path.join(공용, 'docs', '마케팅', 편, '게시');
      fs.mkdirSync(방, { recursive: true });
      fs.writeFileSync(path.join(방, '게시결과.json'), JSON.stringify({ 판: [{ 계정: 'lab-facebook', 상태: '예약됨',
        시각: '2026-12-20T21:00:00+09:00', 기록시각: 때, coverSkipped: true, 표지빠짐: { 때, 까닭: '표지 파일 창을 열지 못함' } }] }));
    };
    const 돌리기 = (날, 옵션) => 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, mainRepoRoot: 공용,
      now: new Date(`2026-12-${날}T00:00:00.000Z`), ...옵션 });
    const 표지 = (ids) => ids.filter((id) => id.startsWith('post-cover-'));
    // 넘겨받은 공용 작업본만 읽는다. 이 사본의 진짜 게시 기록은 시험에서 열지 않는다.
    const postCoverCheck = (o) => { 받은.push(o); return 게시표지점검({ ...o, 뿌리들: o.뿌리들.slice(0, 1) }); };
    걸림('LAB_첫편_mn_20261207', '2026-12-07T05:10:00.000Z');
    const 첫날 = await 돌리기('08', { postCoverCheck });
    assert.equal(첫날.status, 'sent');
    assert.deepEqual(표지(첫날.shownIds), ['post-cover-skipped:LAB_첫편_mn_20261207@2026-12-07T05:10:00.000Z']);
    assert.match(sent[0].text, /페이스북 표지가 빠진 편 1개: 첫편\(12월 20일 21시\)\n {2}표지 파일 창을 열지 못함\. 공개 전인 편은/);
    // 공용 작업본과 이 사본을 함께 보고, 보낸 영수증이 남는 자리를 넘긴다.
    assert.deepEqual(받은[0].뿌리들, [공용, path.join(__dirname, '..')]);
    assert.equal(받은[0].보낸폴더, path.join(환경.점검방, 'outbox'));
    assert.deepEqual(표지((await 돌리기('09', { postCoverCheck })).attentionIds), []);
    걸림('LAB_둘째편_mn_20261209', '2026-12-09T05:10:00.000Z');
    assert.deepEqual(표지((await 돌리기('10', { postCoverCheck })).shownIds), ['post-cover-skipped:LAB_둘째편_mn_20261209@2026-12-09T05:10:00.000Z']);

    let 불림 = 0;
    const 늘알림 = () => { 불림 += 1; return { id: 'post-cover-skipped:늘', kind: 'post_cover', needs_attention: true, notify: true, title: '늘 있는 알림' }; };
    const 마른 = async (옵션) => 표지((await 돌리기('11', { dryRun: true, ...옵션 })).attentionIds);
    assert.deepEqual(await 마른({ postCoverCheck: 늘알림 }), ['post-cover-skipped:늘']);
    assert.deepEqual(await 마른({ postCoverCheck: 늘알림, skipPostCoverCheck: true }), []);
    assert.equal(불림, 1, '건너뛰면 부르지도 않는다');
    assert.deepEqual(await 마른({}), []);
    const 깨짐 = await 돌리기('11', { dryRun: true, postCoverCheck: () => { throw Object.assign(new Error('C:\\Users\\someone\\깨짐'), { code: 'NO_POST_RECORDS' }); } });
    assert.deepEqual(표지(깨짐.attentionIds), ['post-cover-check-failed']);
    assert.match(깨짐.text, /표지가 빠진 편이 있는지 알 수 없어요\(NO_POST_RECORDS\)/);
    assert.doesNotMatch(깨짐.text, /someone/);
  } finally { 환경.지우기(); }
});

test('판매처 공개 화면: 알릴 것이 있는 날에만 맨 앞에 싣고, 마른 실행은 알림 기록을 쓰지 않게 넘기며, 점검이 깨져도 끝까지 간다(12-18)', async () => {
  const 환경 = 임시장환경('2026-12-08T00:00:00.000Z');
  try {
    const sent = [];
    const 받은 = [];
    const 줄 = { id: 'storefront-passed-soomgo', kind: 'storefront', needs_attention: true, notify: true,
      title: '숨고 포트폴리오 「잠깐」 심사 통과', detail: '로그인 없이 보는 공개 목록에 1,290,000원으로 보여요. https://soomgo.com/profile/users/19609288' };
    const r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
      storefrontCheck: async (o) => { 받은.push(o); return { 이벤트들: [줄] }; } });
    assert.equal(r.status, 'dryrun');
    assert.equal(받은.length, 1);
    assert.equal(typeof 받은[0].지금, 'number');
    assert.equal(받은[0].쓰기, false, '마른 실행은 심사 통과 기록을 남기지 않는다');
    assert.ok(r.attentionIds.indexOf('storefront-passed-soomgo') >= 0 && r.attentionIds.indexOf('storefront-passed-soomgo') < 3, r.attentionIds.join());
    assert.match(r.text, /숨고 포트폴리오 「잠깐」 심사 통과/);
    // 알릴 것이 없는 날, 끄기, 주입 없는 시험 실행은 조용하다(시험은 공개 화면을 부르지 않는다)
    for (const 옵션 of [{ storefrontCheck: () => ({ 이벤트들: [] }) }, { storefrontCheck: () => ({ 이벤트들: [줄] }), skipStorefrontCheck: true }, {}]) {
      const 조용 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, ...옵션 });
      assert.ok(!조용.attentionIds.some((id) => String(id).startsWith('storefront-')), 조용.attentionIds.join());
    }
    const 깨짐 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
      storefrontCheck: () => { throw Object.assign(new Error('C:\\Users\\someone\\설정 깨짐'), { code: 'SHAPE_CHANGED' }); } });
    assert.ok(['ok', 'dryrun'].includes(깨짐.status), 깨짐.status);
    assert.ok(깨짐.attentionIds.includes('storefront-check-failed'), 깨짐.attentionIds.join());
    assert.match(깨짐.text, /판매처 공개 화면 점검 확인 못 함/);
    assert.match(깨짐.text, /SHAPE_CHANGED/);
    assert.doesNotMatch(깨짐.text, /someone/);
    assert.equal(sent.length, 0);
  } finally {
    환경.지우기();
  }
  // 심사 통과는 알림이 실제로 나간 뒤 본문에 실린 것만 기록한다. 마른 실행과 보내기 실패는 기록하지 않아 다음 점검에 다시 실린다.
  const 판 = { 이벤트들: [{ id: 'storefront-passed-soomgo', kind: 'storefront', needs_attention: true, notify: true, title: '숨고 포트폴리오 「잠깐」 심사 통과', detail: '공개 목록에 보여요.' }],
    새통과: [{ 열쇠: 'soomgo/a2', 자리: 'soomgo' }], 오늘: '2026-12-08' };
  for (const [보냄, 기대] of [[true, 1], [false, 0]]) {
    const 새환경 = 임시장환경('2026-12-08T00:00:00.000Z');
    try {
      const 기록 = [];
      const sent = [];
      const 공통 = { ...계기판공통(새환경, sent), skipWorkflowBoardSync: true, storefrontCheck: async () => 판, storefrontRecord: async (a) => { 기록.push(a); } };
      if (!보냄) 공통.sender = async () => ({ ok: false, error: 'offline' });
      const r = await 아침점검.실행(공통);
      assert.equal(r.status, 보냄 ? 'sent' : 'failed', r.status);
      assert.equal(기록.length, 기대, `보냄 ${보냄}`);
      if (보냄) {
        assert.equal(기록[0].판, 판);
        assert.ok(기록[0].알린id.has('storefront-passed-soomgo'));
      }
    } finally {
      새환경.지우기();
    }
  }
});

test('앱 소개서 점검: 알릴 것이 있는 날에만 맨 앞 묶음에 싣고, 마른 실행은 기록을 쓰지 않게 넘기며, 점검이 깨져도 끝까지 간다(12-19)', async () => {
  const 환경 = 임시장환경('2026-12-08T00:00:00.000Z');
  try {
    const sent = [];
    const 받은 = [];
    const 줄 = { id: 'app-intro-promise-level-comeback', kind: 'app_intro', needs_attention: true, notify: true,
      title: 'SYNK LEVEL 소개서 9쪽과 12쪽을 고칠 때예요', detail: 'SYNK LEVEL 「컴백 준비」가 열렸다는 신호가 있어요.' };
    const r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
      introCheck: async (o) => { 받은.push(o); return { 이벤트들: [줄] }; } });
    assert.equal(r.status, 'dryrun');
    assert.equal(받은.length, 1);
    assert.equal(typeof 받은[0].지금, 'number');
    assert.equal(받은[0].쓰기, false, '마른 실행은 처음 본 날 기록을 남기지 않는다');
    assert.ok(r.attentionIds.indexOf('app-intro-promise-level-comeback') >= 0 && r.attentionIds.indexOf('app-intro-promise-level-comeback') < 3, r.attentionIds.join());
    assert.match(r.text, /SYNK LEVEL 소개서 9쪽과 12쪽을 고칠 때예요/);
    // 알릴 것이 없는 날, 끄기, 주입 없는 시험 실행은 조용하다(시험은 synk.im을 부르지 않는다)
    for (const 옵션 of [{ introCheck: () => ({ 이벤트들: [] }) }, { introCheck: () => ({ 이벤트들: [줄] }), skipIntroCheck: true }, {}]) {
      const 조용 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, ...옵션 });
      assert.ok(!조용.attentionIds.some((id) => String(id).startsWith('app-intro-')), 조용.attentionIds.join());
    }
    const 깨짐 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
      introCheck: () => { throw Object.assign(new Error('C:\\Users\\someone\\감시 목록 깨짐'), { code: 'SHAPE_CHANGED' }); } });
    assert.ok(['ok', 'dryrun'].includes(깨짐.status), 깨짐.status);
    assert.ok(깨짐.attentionIds.includes('app-intro-check-failed'), 깨짐.attentionIds.join());
    assert.match(깨짐.text, /앱 소개서 점검 확인 못 함/);
    assert.match(깨짐.text, /SHAPE_CHANGED/);
    assert.doesNotMatch(깨짐.text, /someone/);
    assert.equal(sent.length, 0);
  } finally {
    환경.지우기();
  }
});

test('cs미응답점검: 주소와 운영 값이 모두 있을 때만 읽고, 실패해도 0건으로 조용히 돌아온다', async () => {
  const 호출 = [];
  const fetchImpl = async (url, opts) => { 호출.push({ url, auth: opts.headers.Authorization }); return { ok: true, json: async () => ({ count: 1, items: [{ id: 'web-1', tier: 'urgent', dept: 'SHIFT', overdueHours: 5, createdAt: '2026-12-06T00:00:00Z', email: 'x@example.test' }] }) }; };
  assert.deepEqual(await 아침점검.cs미응답점검({ url: 'https://ws.example.test/api/cs-triage/overdue', token: '', fetchImpl }), { count: 0, items: [] });
  assert.equal(호출.length, 0);
  const r = await 아침점검.cs미응답점검({ url: 'https://ws.example.test/api/cs-triage/overdue', token: 'ops-token-value', fetchImpl });
  assert.equal(호출[0].auth, 'Bearer ops-token-value');
  assert.equal(r.count, 1);
  assert.deepEqual(Object.keys(r.items[0]).sort(), ['createdAt', 'dept', 'id', 'overdueHours', 'tier']);
  // 운영 값이 있는데 못 읽으면 0건과 함께 failed · 까닭을 돌려준다(조용히 묻지 않는다).
  assert.deepEqual(await 아침점검.cs미응답점검({ url: 'https://ws.example.test/x', token: 't', fetchImpl: async () => { throw new Error('down'); } }), { count: 0, items: [], failed: true, reason: 'network' });
  assert.deepEqual(await 아침점검.cs미응답점검({ url: 'https://ws.example.test/x', token: 't', fetchImpl: async () => ({ ok: false, status: 401 }) }), { count: 0, items: [], failed: true, reason: 'http_401' });
  assert.deepEqual(await 아침점검.cs미응답점검({ url: 'https://ws.example.test/x', token: 't', fetchImpl: async () => ({ ok: false, status: 503 }) }), { count: 0, items: [], failed: true, reason: 'http_503' });
  const 시간초과 = async () => { throw Object.assign(new Error('timeout'), { name: 'TimeoutError' }); };
  assert.deepEqual(await 아침점검.cs미응답점검({ url: 'https://ws.example.test/x', token: 't', fetchImpl: 시간초과 }), { count: 0, items: [], failed: true, reason: 'timeout' });
  assert.deepEqual(await 아침점검.cs미응답점검({ url: 'https://ws.example.test/x', token: 't', fetchImpl: async () => ({ ok: true, json: async () => { throw new SyntaxError('x'); } }) }), { count: 0, items: [], failed: true, reason: 'invalid_json' });
});

test('cs미응답점검 실패 가시화: 운영 값이 있는데 401 · 5xx · 시간 초과 · 오프라인이면 낮은 순위 경고 한 줄, 아침 점검은 끝까지 간다(페이블 P2 #74)', async () => {
  const 환경 = 임시장환경('2026-12-08T00:00:00.000Z');
  try {
    const sent = [];
    for (const reason of ['http_401', 'http_503', 'timeout', 'network']) {
      const r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
        csOverdueCheck: async () => ({ count: 0, items: [], failed: true, reason }) });
      assert.equal(r.status, 'dryrun');
      assert.ok(r.attentionIds.includes('cs-overdue-check-failed'), reason);
      assert.ok(!r.attentionIds.includes('cs-overdue'));
      assert.match(r.text, /고객 문의 미응답 점검 확인 못 함/);
      assert.ok(r.text.includes(reason));
    }
    // 운영 값이 없으면(조용히 건너뜀) 경고가 없다.
    const 값없음 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
      csOverdueCheck: () => 아침점검.cs미응답점검({ url: 'https://ws.example.test/x', token: '', fetchImpl: async () => { throw new Error('x'); } }) });
    assert.ok(!값없음.attentionIds.includes('cs-overdue-check-failed'));
    assert.equal(sent.length, 0);
  } finally {
    환경.지우기();
  }
});

test('cs미응답점검 2차 마감(아스트라 P2 #5): HTTP 200이어도 건수 · 목록이 없는 본문은 invalid-payload 실패, 못 읽은 문의 수는 넘긴다', async () => {
  const 응답 = (본문) => async () => ({ ok: true, json: async () => 본문 });
  for (const 본문 of [{}, null, { count: 1 }, { items: [] }, { count: '2', items: [] }, { count: 1, items: {} }]) {
    assert.deepEqual(await 아침점검.cs미응답점검({ url: 'https://ws.example.test/x', token: 't', fetchImpl: 응답(본문) }), { count: 0, items: [], failed: true, reason: 'invalid-payload' }, JSON.stringify(본문));
  }
  assert.deepEqual(await 아침점검.cs미응답점검({ url: 'https://ws.example.test/x', token: 't', fetchImpl: 응답({ count: 0, items: [] }) }), { count: 0, items: [] });
  const r = await 아침점검.cs미응답점검({ url: 'https://ws.example.test/x', token: 't', fetchImpl: 응답({ count: 0, items: [], unreadableCount: 3 }) });
  assert.equal(r.unreadableCount, 3);
  assert.equal(r.failed, undefined);
});

test('아침 점검 2차 마감(아스트라 P2 #6 · 페이블 P2): 점검 실패 · 못 읽은 문의 경고는 8건 자르기에 묻히지 않게 앞에 싣고, 실제 미응답보다는 뒤, 링크는 CRM 문의함', async () => {
  const 환경 = 임시장환경('2026-12-08T00:00:00.000Z');
  try {
    const sent = [];
    const 함께 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
      csOverdueCheck: async () => ({ count: 1, unreadableCount: 2, items: [{ id: 'web-1', tier: 'urgent', dept: 'ALL', overdueHours: 4, createdAt: '2026-12-06T00:00:00.000Z' }] }) });
    const 순서 = 함께.attentionIds;
    assert.ok(순서.includes('cs-overdue-unreadable'), 순서.join());
    assert.ok(순서.indexOf('cs-overdue') < 순서.indexOf('cs-overdue-unreadable'), 순서.join());
    assert.ok(순서.indexOf('cs-overdue-unreadable') < 3, 순서.join());
    assert.match(함께.text, /원문을 읽지 못한 고객 문의 2건/);
    assert.match(함께.text, /https:\/\/workspace\.synk\.im\/\?tab=crm&section=inquiries/);
    for (const reason of ['invalid-payload', 'http_401']) {
      const 실패 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
        expiryCheck: () => [{ 글: 'acct1 D-7', 짧은글: 'acct1 D-7', 별칭: 'acct1', 만료일: '2026-12-15', 표시: 'D-7' }],
        csOverdueCheck: async () => ({ count: 0, items: [], failed: true, reason }) });
      const 위치 = 실패.attentionIds.indexOf('cs-overdue-check-failed');
      assert.ok(위치 >= 0 && 위치 < 3, 실패.attentionIds.join());
      assert.ok(실패.text.includes(reason));
      assert.match(실패.text, /고객 문의 미응답 점검 확인 못 함/);
    }
    assert.equal(sent.length, 0);
  } finally {
    환경.지우기();
  }
});

test('인스타릴스로그아웃점검: 파일 없음 0건, 24시간 안 로그아웃 멈춤은 경고, 24시간 지남 · 다른 사유는 0건, 깨진 파일은 경고(12-08)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-릴스멈춤-'));
  try {
    const 상태파일 = path.join(dir, '릴스_로그아웃_일시정지.json');
    const 지금 = new Date('2026-12-08T00:00:00.000Z');
    const 쓰기 = (v) => fs.writeFileSync(상태파일, typeof v === 'string' ? v : JSON.stringify(v));
    assert.deepEqual(아침점검.인스타릴스로그아웃점검({ 상태파일, 지금 }), []);
    쓰기({ 막힌때: '2026-12-07T10:00:00.000Z', 까닭: '로그인 화면(계정 로그아웃)', 알림보냄: true });
    assert.deepEqual(아침점검.인스타릴스로그아웃점검({ 상태파일, 지금 }), ['인스타 릴스 수집 로그아웃 멈춤(ego 유호 프로필 재로그인 필요)']);
    쓰기({ 막힌때: '2026-12-07T10:00:00.000Z', 까닭: '로그아웃 화면' });
    assert.equal(아침점검.인스타릴스로그아웃점검({ 상태파일, 지금 }).length, 1);
    쓰기({ 막힌때: '2026-12-06T23:59:00.000Z', 까닭: '로그인 화면' });
    assert.deepEqual(아침점검.인스타릴스로그아웃점검({ 상태파일, 지금 }), [], '24시간이 지나면 다음 회차가 다시 시도한다');
    쓰기({ 막힌때: '2026-12-07T10:00:00.000Z', 까닭: '계정 보호 확인' });
    assert.deepEqual(아침점검.인스타릴스로그아웃점검({ 상태파일, 지금 }), []);
    쓰기({ 막힌때: '2026-12-08T01:00:00.000Z', 까닭: '로그인 화면' });
    assert.deepEqual(아침점검.인스타릴스로그아웃점검({ 상태파일, 지금 }), [], '미래 시각은 믿지 않는다');
    for (const 깨짐 of ['{ 깨짐', '[]', 'null', '3']) {
      쓰기(깨짐);
      assert.deepEqual(아침점검.인스타릴스로그아웃점검({ 상태파일, 지금 }), ['인스타 릴스 로그아웃 일시정지 파일을 읽지 못함'], 깨짐);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('아침 점검 실행: 인스타 릴스 로그아웃 일시정지는 reels-logout-pause로 싣고, 파일이나 함수를 넘기지 않은 시험은 보지 않는다(12-08)', async () => {
  const 환경 = 임시장환경('2026-12-08T00:00:00.000Z');
  try {
    const sent = [];
    const 상태파일 = path.join(환경.점검방, '..', '릴스_로그아웃_일시정지.json');
    fs.writeFileSync(상태파일, JSON.stringify({ 막힌때: '2026-12-07T20:00:00.000Z', 까닭: '로그인 화면' }));
    const r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, reelsLogoutStateFile: 상태파일 });
    assert.ok(r.attentionIds.includes('reels-logout-pause'), r.attentionIds.join());
    assert.match(r.text, /인스타 릴스 수집 로그인 풀림/);
    const 함수 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, reelsLogoutCheck: () => ['x'] });
    assert.ok(함수.attentionIds.includes('reels-logout-pause'));
    const 끔 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, reelsLogoutStateFile: 상태파일, skipReelsLogoutCheck: true });
    assert.ok(!끔.attentionIds.includes('reels-logout-pause'));
    const 안봄 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true });
    assert.ok(!안봄.attentionIds.includes('reels-logout-pause'));
    assert.equal(sent.length, 0);
  } finally {
    환경.지우기();
  }
});

test('GA5 아침 점검 실행: 릴스 로그아웃 일시정지 파일이 깨졌으면 제목이 「로그인 풀림」이 아니라 「점검 필요」다', async () => {
  const 환경 = 임시장환경('2026-12-08T00:00:00.000Z');
  try {
    const sent = [];
    const 상태파일 = path.join(환경.점검방, '..', '릴스_로그아웃_일시정지.json');
    fs.writeFileSync(상태파일, '{ 깨짐');
    const r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, reelsLogoutStateFile: 상태파일 });
    assert.ok(r.attentionIds.includes('reels-logout-pause'), r.attentionIds.join());
    assert.match(r.text, /인스타 릴스 수집 점검 필요/);
    assert.doesNotMatch(r.text, /로그인 풀림/);
    assert.match(r.text, /일시정지 파일을 읽지 못함/);
    assert.equal(sent.length, 0);
  } finally {
    환경.지우기();
  }
});

// ── 축 2 · 오푸스 라우팅 요약(GA10) ──
function 라우팅장부만들기(줄들) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-opus-routing-'));
  const 파일 = path.join(dir, 'opus-routing.jsonl');
  fs.writeFileSync(파일, 줄들.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n') + '\n');
  return { dir, 파일, 지우기: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
const 라우팅지금 = new Date('2026-12-09T00:00:00.000Z');
const 레코드 = (분전, resolvedTarget, reasonCode, exitCode, runId = `r-${Math.random()}`) => ({
  ts: new Date(라우팅지금.getTime() - 분전 * 60_000).toISOString(), runId, requestedMode: 'auto', resolvedTarget, reasonCode, exitCode, durationMs: 10, model: 'claude-opus-5-5',
});

test('오푸스라우팅점검: 최근 24시간 완료 레코드만 세고 같은 runId는 마지막 줄만 쓰며 정상이면 알림 0건', () => {
  const 장 = 라우팅장부만들기([
    레코드(10, 'remote', 'remote', 0),
    레코드(20, 'remote', 'remote', 1, 'dup'),
    레코드(21, 'remote', 'remote', 0, 'dup'), // 같은 runId — 마지막 줄(성공)만 센다
    레코드(30, 'local', 'scheduler', 0),
    레코드(40, 'local', 'unspecified_local', 0),
    레코드(25 * 60, 'local', 'unspecified_local', 0), // 24시간 밖
    레코드(-10, 'local', 'unspecified_local', 0), // 10분 뒤(미래) — 1분 여유 밖
    { ...레코드(5, 'remote', 'remote', 0), exitCode: '0' }, // 숫자 아님
    { ...레코드(5, 'pending', 'remote', 0) }, // 완료 레코드 아님
    '{깨진 줄',
  ]);
  try {
    const r = 아침점검.오푸스라우팅점검({ 장부파일: 장.파일, 지금: 라우팅지금, env: {} });
    assert.equal(r.total, 4);
    assert.equal(r.remote, 2);
    assert.equal(r.local, 2);
    assert.equal(r.remotePct, 50);
    assert.equal(r.unspecifiedLocal, 1);
    assert.equal(r.remoteFailed, 0);
    assert.equal(r.remoteFailPct, 0);
    assert.equal(r.event, null);
  } finally { 장.지우기(); }
});

test('오푸스라우팅점검: 파일 없음은 0건 · unspecified_local 3건 이상이면 opus-routing-anomaly', () => {
  const 없음 = 아침점검.오푸스라우팅점검({ 장부파일: path.join(os.tmpdir(), 'synk-없는-장부-xyz.jsonl'), 지금: 라우팅지금, env: {} });
  assert.equal(없음.total, 0);
  assert.equal(없음.remotePct, null);
  assert.equal(없음.event, null);
  const 장 = 라우팅장부만들기([레코드(1, 'local', 'unspecified_local', 0), 레코드(2, 'local', 'unspecified_local', 0), 레코드(3, 'local', 'unspecified_local', 0), 레코드(4, 'remote', 'remote', 0)]);
  try {
    const r = 아침점검.오푸스라우팅점검({ 장부파일: 장.파일, 지금: 라우팅지금, env: {} });
    assert.equal(r.unspecifiedLocal, 3);
    assert.equal(r.event.id, 'opus-routing-anomaly');
    assert.equal(r.event.kind, 'opus_routing');
    assert.equal(r.event.needs_attention, true);
    assert.equal(r.event.notify, true);
    assert.match(r.event.title, /원격 25%/);
    assert.match(r.event.title, /unspecified_local 3건/);
    assert.match(r.event.detail, /원격 실패 0건/);
  } finally { 장.지우기(); }
});

test('오푸스라우팅점검: 원격 4건 이상 · 실패율 50% 이상이면 알림, 3건이면 알림 없음', () => {
  const 넷 = 라우팅장부만들기([레코드(1, 'remote', 'remote', 1), 레코드(2, 'remote', 'remote', 3), 레코드(3, 'remote', 'remote', 0), 레코드(4, 'remote', 'remote', 0)]);
  const 셋 = 라우팅장부만들기([레코드(1, 'remote', 'remote', 1), 레코드(2, 'remote', 'remote', 3), 레코드(3, 'remote', 'remote', 0)]);
  try {
    const r = 아침점검.오푸스라우팅점검({ 장부파일: 넷.파일, 지금: 라우팅지금, env: {} });
    assert.equal(r.remoteFailed, 2);
    assert.equal(r.remoteFailPct, 50);
    assert.equal(r.event?.id, 'opus-routing-anomaly');
    assert.match(r.event.title, /원격 실패 2건/);
    assert.match(r.event.detail, /원격 실패 2\/4건\(50%\)/);
    assert.equal(아침점검.오푸스라우팅점검({ 장부파일: 셋.파일, 지금: 라우팅지금, env: {} }).event, null);
  } finally { 넷.지우기(); 셋.지우기(); }
});

test('오푸스라우팅점검: 원격 실패율은 반올림 없이 정수로 견준다 — 50/101(49.50%)은 알림 없음, 51/101은 알림(GB15)', () => {
  const 줄들 = (실패) => Array.from({ length: 101 }, (_, i) => 레코드(1 + (i % 600), 'remote', 'remote', i < 실패 ? 1 : 0));
  const 반 = 라우팅장부만들기(줄들(50));
  const 넘음 = 라우팅장부만들기(줄들(51));
  try {
    const r = 아침점검.오푸스라우팅점검({ 장부파일: 반.파일, 지금: 라우팅지금, env: {} });
    assert.equal(r.remote, 101);
    assert.equal(r.remoteFailed, 50);
    assert.equal(r.remoteFailPct, 50, '표시용 백분율은 반올림 50%');
    assert.equal(r.event, null, '49.50%는 50% 미만이다');
    assert.equal(아침점검.오푸스라우팅점검({ 장부파일: 넘음.파일, 지금: 라우팅지금, env: {} }).event?.id, 'opus-routing-anomaly');
  } finally { 반.지우기(); 넘음.지우기(); }
});

test('오푸스라우팅점검: SYNK_LOAD_GUARD=off면 장부를 읽지 않고 skipped', () => {
  const 장 = 라우팅장부만들기([레코드(1, 'local', 'unspecified_local', 0), 레코드(2, 'local', 'unspecified_local', 0), 레코드(3, 'local', 'unspecified_local', 0)]);
  try {
    const r = 아침점검.오푸스라우팅점검({ 장부파일: 장.파일, 지금: 라우팅지금, env: { SYNK_LOAD_GUARD: 'off' } });
    assert.deepEqual(r, { skipped: true, total: 0, remote: 0, local: 0, remotePct: null, unspecifiedLocal: 0, remoteFailed: 0, remoteFailPct: null, event: null });
  } finally { 장.지우기(); }
});

function 라우팅실행옵션(t, sent) {
  return {
    now: t.now, 점검방: t.점검방, backupHealthFile: t.backupFile, opsStatusFile: t.opsFile, gitLockLogFile: t.gitLockFile,
    readSnsRemote: t.healthySns, uptimeSeconds: 7200, skipFieldNoteArchive: true, staleWorktreesCheck: () => [], skipTempSweep: true,
    fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }), docHealthCheck: () => [], skipWorkflowBoardSync: true,
    실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
    sender: async (target, text, opts) => { sent.push({ target, text, opts }); return { ok: true, message_id: '1' }; },
  };
}

test('실행: 오푸스 라우팅 이상이면 opus-routing-anomaly를 알리고 요약.opusRouting을 싣는다 · 정상이면 알림 0건', async () => {
  const t = 임시장환경('2026-12-09T00:00:00.000Z');
  const 나쁜 = 라우팅장부만들기([레코드(1, 'local', 'unspecified_local', 0), 레코드(2, 'local', 'unspecified_local', 0), 레코드(3, 'local', 'unspecified_local', 0), 레코드(4, 'remote', 'remote', 0)]);
  const 좋은 = 라우팅장부만들기([레코드(1, 'remote', 'remote', 0), 레코드(2, 'local', 'scheduler', 0)]);
  try {
    const sent = [];
    const r = await 아침점검.실행({ ...라우팅실행옵션(t, sent), dryRun: true, opusRoutingFile: 나쁜.파일 });
    assert.ok(r.attentionIds.includes('opus-routing-anomaly'), JSON.stringify(r.attentionIds));
    assert.deepEqual(r.opusRouting, { total: 4, remote: 1, local: 3, remotePct: 25, unspecifiedLocal: 3, remoteFailed: 0, remoteFailPct: 0 });
    assert.match(r.text, /오푸스 워커 라우팅 점검 필요/);
    const 정상 = await 아침점검.실행({ ...라우팅실행옵션(t, sent), opusRoutingFile: 좋은.파일 });
    assert.equal(정상.status, 'ok');
    assert.equal(정상.sent, false);
    assert.equal(sent.length, 0);
    assert.deepEqual(정상.opusRouting, { total: 2, remote: 1, local: 1, remotePct: 50, unspecifiedLocal: 0, remoteFailed: 0, remoteFailPct: 0 });
    const 끔 = await 아침점검.실행({ ...라우팅실행옵션(t, sent), dryRun: true, opusRoutingFile: 나쁜.파일, skipOpusRoutingCheck: true });
    assert.equal(끔.opusRouting, null);
    assert.ok(!끔.attentionIds.includes('opus-routing-anomaly'));
  } finally { t.지우기(); 나쁜.지우기(); 좋은.지우기(); }
});

test('실행: SYNK_LOAD_GUARD=off면 라우팅 알림을 우회하고 opusRouting은 null', async () => {
  const t = 임시장환경('2026-12-09T00:00:00.000Z');
  const 나쁜 = 라우팅장부만들기([레코드(1, 'local', 'unspecified_local', 0), 레코드(2, 'local', 'unspecified_local', 0), 레코드(3, 'local', 'unspecified_local', 0)]);
  const 앞 = process.env.SYNK_LOAD_GUARD;
  process.env.SYNK_LOAD_GUARD = 'off';
  try {
    const r = await 아침점검.실행({ ...라우팅실행옵션(t, []), dryRun: true, opusRoutingFile: 나쁜.파일 });
    assert.ok(!r.attentionIds.includes('opus-routing-anomaly'));
    assert.equal(r.opusRouting, null);
  } finally {
    if (앞 === undefined) delete process.env.SYNK_LOAD_GUARD; else process.env.SYNK_LOAD_GUARD = 앞;
    t.지우기(); 나쁜.지우기();
  }
});

test('실행: 시험 안(NODE_TEST_CONTEXT)에서 라우팅 옵션을 주지 않으면 실제 .tmp/opus-routing.jsonl을 열지 않는다', async () => {
  const t = 임시장환경('2026-12-09T00:00:00.000Z');
  const 본읽기 = fs.readFileSync;
  const 읽은 = [];
  fs.readFileSync = function (p, ...rest) { 읽은.push(String(p)); return 본읽기.call(this, p, ...rest); };
  try {
    const r = await 아침점검.실행({ ...라우팅실행옵션(t, []), dryRun: true });
    assert.equal(r.opusRouting, null);
    assert.ok(!읽은.some((p) => p.endsWith('opus-routing.jsonl')), 읽은.join('\n'));
  } finally { fs.readFileSync = 본읽기; t.지우기(); }
});

test('출처태그 · 출처안전정제: 고정 표지(home · root · SYNK-appsscript)와 불투명 해시(dir-<8hex>)만 허용해 계정명 · 이메일 · 다국어 도메인 유출을 구조적으로 차단한다(GA5 · r4 GA2 · GA5)', () => {
  const { 출처태그, 출처안전정제 } = require('../tools/lib/오푸스라우팅장부.js');
  const 홈 = path.join(os.tmpdir(), 'alice');
  assert.equal(출처태그({ 작업폴더: 홈, home: 홈 }), 'home', '홈 자체');
  assert.equal(출처태그({ 작업폴더: path.parse(process.cwd()).root, home: 홈 }), 'root', '드라이브 뿌리');
  assert.equal(출처태그({ 작업폴더: path.join(홈, 'Documents', 'SYNK-appsscript'), home: 홈 }), 'SYNK-appsscript', '공용 저장소 고정 표지');
  // r4 GA2 · GA5: 계정명과 무관한 임의 이름 · 이메일 · 도메인(.im · .中国 · __) · 동명 root 폴더 모두 폴더명을 남기지 않고 불투명 dir-<8hex>로 기록한다
  for (const 이름 of ['ALICE', 'alice-client', 'root', 'carol_example.im', 'carol_example.__', 'bob@example.invalid', 'bob@example.中国', 'pc-load-followup-20261209']) {
    const 태그 = 출처태그({ 작업폴더: path.join(os.tmpdir(), 'other', 이름), home: 홈 });
    assert.match(태그, /^dir-[0-9a-f]{8}$/, `${이름} → ${태그}`);
    assert.ok(!태그.includes('alice') && !태그.includes('carol') && !태그.includes('bob') && !태그.includes('.'), `${이름} 원문 미노출`);
  }
  const 같은1 = 출처태그({ 작업폴더: path.join(홈, 'wt-same'), home: 홈 });
  const 같은2 = 출처태그({ 작업폴더: path.join(홈, 'wt-same'), home: 홈 });
  const 다름 = 출처태그({ 작업폴더: path.join(홈, 'wt-other'), home: 홈 });
  assert.equal(같은1, 같은2, '같은 경로는 항상 같은 불투명 식별자');
  assert.notEqual(같은1, 다름, '다른 경로는 서로 다른 불투명 식별자');
  // r5 GA4: Linux에서는 역슬래시가 폴더명 문자로 허용되므로 구분자로 치환하지 않는다(Windows만 치환)
  const 리눅스역슬 = 출처태그({ 작업폴더: '/srv/work/team\\notes', home: '/home/u', platform: 'linux' });
  const 리눅스하위 = 출처태그({ 작업폴더: '/srv/work/team/notes', home: '/home/u', platform: 'linux' });
  assert.notEqual(리눅스역슬, 리눅스하위, 'r5 GA4: Linux에서는 team\\notes와 team/notes가 서로 다른 출처 해시다');
  assert.equal(출처태그({ 작업폴더: '', home: 홈 }), null);
  assert.equal(출처태그({ home: 홈 }), null);
  // 읽기 화이트리스트: 허용 표지 · dir-<8hex>만 통과, 과거 장부의 모든 임의 문자열(계정 무관 .im · .__ 등)은 user-dir
  for (const 통과 of ['home', 'root', 'user-dir', 'SYNK-appsscript', 'dir-0123abcd']) {
    assert.equal(출처안전정제(통과), 통과);
  }
  for (const 차단 of ['carol_example.im', 'carol_example.__', 'alice_example.invalid', 'alice-client', 'bob_예시.한국', 'dir-xyz', 'dir-0123456789']) {
    assert.equal(출처안전정제(차단), 'user-dir', `${차단}은 user-dir로 접힌다`);
  }
});

test('오푸스라우팅점검: unspecified_local 3건 이상이면 화이트리스트 정제된 source 상위 3개를 240자 안에서 detail 끝에 붙이고, 과거 임의 문자열은 user-dir로 접는다(GA7 · r2 GA6 · r4 GA2 · GA5)', () => {
  const 붙임 = (r, source) => ({ ...r, source });
  const 옛 = 라우팅장부만들기([레코드(1, 'local', 'unspecified_local', 0), 레코드(2, 'local', 'unspecified_local', 0), 레코드(3, 'local', 'unspecified_local', 0), 레코드(4, 'remote', 'remote', 0)]);
  const 새 = 라우팅장부만들기([
    붙임(레코드(1, 'local', 'unspecified_local', 0), 'dir-aaaa1111'),
    붙임(레코드(2, 'local', 'unspecified_local', 0), 'dir-aaaa1111'),
    붙임(레코드(3, 'local', 'unspecified_local', 0), 'SYNK-appsscript'),
    붙임(레코드(4, 'local', 'unspecified_local', 0), 'dir-bbbb2222'),
    붙임(레코드(5, 'local', 'unspecified_local', 0), 'dir-cccc3333'),
    붙임(레코드(6, 'local', 'unspecified_local', 0), '  '),
    레코드(7, 'local', 'unspecified_local', 0),
    붙임(레코드(8, 'local', 'scheduler', 0), 'dir-dddd4444'),
    레코드(9, 'remote', 'remote', 0),
  ]);
  // r4 GA2 · GA5: 현재 OS 계정명(alice)과 무관한 과거 장부 문자열(carol_example.im · carol_example.__ · bob_example.invalid)도 읽을 때 모두 user-dir로 차단한다
  const 과거 = 라우팅장부만들기([
    붙임(레코드(1, 'local', 'unspecified_local', 0), 'carol_example.im'),
    붙임(레코드(2, 'local', 'unspecified_local', 0), 'carol_example.__'),
    붙임(레코드(3, 'local', 'unspecified_local', 0), 'bob_example.invalid'),
    붙임(레코드(4, 'local', 'unspecified_local', 0), 'dir-1234abcd'),
  ]);
  // 240자 상한이 매우 빡빡할 때도(원격 실패 경보 동반) detail은 240자를 넘지 않는다
  const 빡빡 = 라우팅장부만들기([
    붙임(레코드(1, 'local', 'unspecified_local', 0), 'SYNK-appsscript'),
    붙임(레코드(2, 'local', 'unspecified_local', 0), 'dir-11111111'),
    붙임(레코드(3, 'local', 'unspecified_local', 0), 'dir-22222222'),
    레코드(4, 'remote', 'remote', 1),
    레코드(5, 'remote', 'remote', 1),
    레코드(6, 'remote', 'remote', 1),
    레코드(7, 'remote', 'remote', 0),
  ]);
  try {
    const r옛 = 아침점검.오푸스라우팅점검({ 장부파일: 옛.파일, 지금: 라우팅지금, env: {} });
    assert.equal(r옛.event.detail, '최근 24시간 4건 중 원격 1건(25%) · 로컬 3건 · unspecified_local 3건 · 원격 실패 0건(0%) · 사유 없는 --로컬(unspecified_local) 3건');
    const r = 아침점검.오푸스라우팅점검({ 장부파일: 새.파일, 지금: 라우팅지금, env: {} });
    assert.deepEqual(Object.keys(r).sort(), ['total', 'remote', 'local', 'remotePct', 'unspecifiedLocal', 'remoteFailed', 'remoteFailPct', 'event'].sort(), '반환 키 그대로');
    assert.equal(r.unspecifiedLocal, 7);
    assert.match(r.event.detail, / · 출처: dir-aaaa1111\(2\), dir-bbbb2222\(1\), dir-cccc3333\(1\)$/);
    assert.doesNotMatch(r.event.detail, /dir-dddd4444/);
    const r빡빡 = 아침점검.오푸스라우팅점검({ 장부파일: 빡빡.파일, 지금: 라우팅지금, env: {} });
    assert.ok(r빡빡.event.detail.length <= 240, `GA7: 텔레그램 240자 안 (${r빡빡.event.detail.length}자): ${r빡빡.event.detail}`);
    const 본문 = 아침점검.본문만들기([r빡빡.event]);
    assert.ok(본문.includes(r빡빡.event.detail), 'GA7: 본문만들기 240자 자르기에 걸리지 않는다');
    assert.ok(r빡빡.event.detail.includes('SYNK-appsscript(1)') && r빡빡.event.detail.includes('dir-11111111(1)'), r빡빡.event.detail);
    const r과거 = 아침점검.오푸스라우팅점검({ 장부파일: 과거.파일, 지금: 라우팅지금, env: { USERNAME: 'alice' } });
    assert.doesNotMatch(r과거.event.detail, /carol|bob|invalid|\.im|__/i, `r4 GA2 · GA5: 계정 무관 과거 임의 문자열도 모두 가린다: ${r과거.event.detail}`);
    assert.match(r과거.event.detail, /user-dir\(3\), dir-1234abcd\(1\)/);
  } finally { 옛.지우기(); 새.지우기(); 과거.지우기(); 빡빡.지우기(); }
});

test('클로드 로그인 갱신은 수동 확인, 10일 초과, 연속 실패, 상태 손상을 구분한다', async () => {
  const 환경 = 임시장환경();
  try {
    const 상태파일 = path.join(환경.dir, 'renew.json');
    const 지금 = new Date(환경.now);
    const 전 = h => new Date(+지금 - h * 3600_000).toISOString();
    const 읽기 = () => 아침점검.클로드로그인갱신건강점검({ 상태파일, 지금 });
    const 점검 = 값 => { fs.writeFileSync(상태파일, JSON.stringify(값)); return 읽기(); };
    assert.deepEqual(읽기(), []);
    fs.writeFileSync(상태파일, '{');
    assert.deepEqual(읽기(), ['클로드 로그인 자동 갱신 상태 파일을 읽지 못함']);
    for (const 오류 of [
      { schema: 'unknown' }, { status: 'unknown' }, { accounts: [] }, { accounts: { alice: null } },
      { accounts: { bob: [] } }, { status: 'disabled', lastRunAt: 0 }, { lastSuccessAt: 'invalid' },
      { lastAlertAt: false }, { lastSkippedAt: 'invalid' }, { firstSeenAt: {} },
      { needsManualAliases: null }, { needsManualAliases: [1] }, { needsManualAliases: ['a@b'] },
      { needsManualAliases: ['alice\nbob'] }, { consecutiveFailures: -1 }, { consecutiveFailures: '1' },
      { consecutiveFailures: 1.5 }, { consecutiveFailures: Number.MAX_SAFE_INTEGER + 1 },
    ]) {
      assert.deepEqual(점검({ lastSuccessAt: 전(1), ...오류 }), ['클로드 로그인 갱신 상태 파일이 손상됨']);
    }
    assert.deepEqual(점검({ status: 'disabled', consecutiveFailures: 3 }), []);
    assert.deepEqual(점검({ status: 'ok', lastSuccessAt: 전(240) }), []);
    assert.deepEqual(점검({ status: 'busy', firstSeenAt: 전(24) }), []);
    assert.match(점검({ status: 'busy', firstSeenAt: 전(25), lastSkippedAt: 전(1) })[0], /성공 기록 없음/);
    assert.match(점검({ lastSuccessAt: 전(241) })[0], /241시간/);
    for (const value of ['off', '0', 'false', '끔', ' OFF ']) {
      const env = { SYNK_CLAUDE_RENEW_ENABLED: value };
      assert.deepEqual(아침점검.클로드로그인갱신건강점검({ 상태파일, 지금, env }), []);
    }
    assert.match(점검({ lastSuccessAt: 전(1), consecutiveFailures: 2 })[0], /연속 실패 2회/);
    assert.deepEqual(점검({ status: 'needs_manual', needsManualAliases: ['alice', 'bob'], lastSuccessAt: 전(10) }),
      ['클로드 로그인 수동 확인 필요(alice, bob). 조치 후 --계정 <별칭> 재실행']);
    assert.deepEqual(점검({ status: 'needs_manual', needsManualAliases: ['alice', 'bob'],
      lastRunAt: '2026-12-11T19:20:00Z', lastSuccessAt: 전(10) }),
      ['클로드 로그인 수동 확인 필요(alice, bob). 마지막 확인 12-12 04:20 KST. 조치 후 --계정 <별칭> 재실행']);
    const sent = [];
    const 옵션 = { ...계기판공통(환경, sent), skipWorkflowBoardSync: true, claudeRenewStateFile: 상태파일 };
    const 결과 = await 아침점검.실행(옵션);
    assert.deepEqual(결과.attentionIds, ['claude-login-renew-health']);
    assert.match(sent[0].text, /수동 확인 필요\(alice, bob\)/);
    assert.match(sent[0].text, /마지막 확인 12-12 04:20 KST.*조치 후 --계정 <별칭> 재실행/);
    let 횟수 = 0;
    const claudeRenewCheck = () => { 횟수++; return []; };
    await 아침점검.실행({ ...옵션, claudeRenewCheck });
    await 아침점검.실행({ ...옵션, claudeRenewCheck, skipClaudeRenewCheck: true });
    assert.equal(횟수, 1);
  } finally { 환경.지우기(); }
});

test('CLI 파서 카나리: 정상이면 조용하고, 형식 변경은 맨 앞에 싣고, 마른실행과 지금 시각을 그대로 넘기며, 깨져도 아침 점검은 끝까지 간다(12-12 설계 A3)', async () => {
  const 환경 = 임시장환경('2026-12-12T00:00:00.000Z');
  try {
    const sent = [], 받음 = [];
    const 공통 = { ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true };
    // 정상: 알림 없음, 마른실행 · 지금 전파
    const 정상 = await 아침점검.실행({ ...공통, cliCanaryCheck: async a => { 받음.push(a); return { status: 'ok', usedPercent: 10, cliVersion: '2.1.346' }; } });
    assert.ok(['ok', 'dryrun'].includes(정상.status), 정상.status);
    assert.ok(!정상.attentionIds.some(id => id.startsWith('cli-parser-canary')), 정상.attentionIds.join());
    assert.equal(받음.length, 1);
    assert.equal(받음[0].dryRun, true);
    assert.equal(new Date(받음[0].지금).getTime(), 환경.now.getTime());
    // 형식 변경: 최우선으로 맨 앞에 싣는다.
    const 깨짐 = await 아침점검.실행({ ...공통,
      expiryCheck: () => [{ 글: 'acct1 무료 크레딧 D-7(2026-12-19)', 짧은글: 'acct1 D-7(12-19)', 별칭: 'acct1', 만료일: '2026-12-19', 표시: 'D-7' }],
      cliCanaryCheck: async () => ({ status: 'format-broken', reason: 'usage-parser', cliVersion: '2.1.400', snippet: 'Current week (all models): ten percent' }) });
    assert.ok(깨짐.attentionIds.includes('cli-parser-canary'), 깨짐.attentionIds.join());
    // 최우선 묶음(만료 D-7 다음)에 실려 8건 자르기에 묻히지 않는다.
    assert.deepEqual(깨짐.attentionIds.slice(0, 2), ['expiry-watch', 'cli-parser-canary'], 깨짐.attentionIds.join());
    assert.match(깨짐.text, /Claude CLI \/usage 출력 형식 변경 감지/);
    assert.match(깨짐.text, /2\.1\.400/);
    // 연속 3일 건너뜀은 제목과 본문 일수가 같다.
    const 건너뜀 = await 아침점검.실행({ ...공통, cliCanaryCheck: async () => ({ status: 'skipped', reason: 'all-busy', consecutiveSkipped: 3, alertSkipped: true }) });
    assert.ok(건너뜀.attentionIds.includes('cli-parser-canary-skipped'));
    assert.match(건너뜀.text, /연속 3일 건너뜀/);
    // 끄기 옵션 · 예외는 조용히 넘어간다.
    const 끔 = await 아침점검.실행({ ...공통, skipCliCanaryCheck: true, cliCanaryCheck: async () => ({ status: 'format-broken', reason: 'usage-parser' }) });
    assert.ok(!끔.attentionIds.includes('cli-parser-canary'));
    const 예외 = await 아침점검.실행({ ...공통, cliCanaryCheck: async () => { throw new Error('깨짐'); } });
    assert.ok(['ok', 'dryrun'].includes(예외.status), 예외.status);
    assert.ok(!예외.attentionIds.some(id => id.startsWith('cli-parser-canary')));
    assert.equal(sent.length, 0);
  } finally {
    환경.지우기();
  }
});

test('AI 인용 측정(12-16): 받아 온 요약에 막힌 서비스가 있으면 본문에 한 줄을 싣는다', async () => {
  const t = 임시장환경();
  try {
    const r = await 아침점검.실행({
      dryRun: true,
      now: t.now,
      점검방: t.점검방,
      backupHealthFile: t.backupFile,
      opsStatusFile: t.opsFile,
      gitLockLogFile: t.gitLockFile,
      readSnsRemote: t.healthySns,
      uptimeSeconds: 7200,
      skipFieldNoteArchive: true,
      staleWorktreesCheck: () => [],
      fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }),
      docHealthCheck: () => [],
      aiMeasureCheck: () => ['AI 인용 측정 2026-12-14 회차에서 Claude가 한 문항도 답하지 못했습니다(Claude API 무료 크레딧 키가 모두 소진)'],
      실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
      sender: async () => ({ ok: true, message_id: '9' }),
    });
    assert.equal(r.status, 'dryrun');
    assert.ok(r.attentionIds.includes('ai-search-measure'), r.attentionIds.join(','));
    assert.match(r.text, /AI 인용 측정 손볼 곳 1건/);
  } finally {
    t.지우기();
  }
});

test('GitHub 시험 고침(12-22): AI가 못 고친 시험만 본문에 한 줄을 싣고, 상태 파일이 없으면 조용하다', async () => {
  const t = 임시장환경();
  const 부르기 = (ciRepairStateFile) => 아침점검.실행({
    dryRun: true, now: t.now, 점검방: t.점검방, backupHealthFile: t.backupFile, opsStatusFile: t.opsFile, gitLockLogFile: t.gitLockFile,
    readSnsRemote: t.healthySns, uptimeSeconds: 7200, skipFieldNoteArchive: true, staleWorktreesCheck: () => [],
    fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }), docHealthCheck: () => [], ciRepairStateFile,
    실행: () => ({ code: 0, stdout: '[]', stderr: '' }), sender: async () => ({ ok: true, message_id: '9' }),
  });
  const 파일 = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ci고침-아침-')), '상태.json');
  try {
    assert.ok(!(await 부르기(파일)).attentionIds?.includes('ci-repair'));
    fs.writeFileSync(파일, JSON.stringify({ 사건: { a: { 워크플로: 'syntax-check', 이름: '가 시험', 맡음: [], 못고침: { 때: t.now, 글: '외부 서비스가 막혔다' }, 닫힘: null, 지금깨짐: true } } }));
    const r = await 부르기(파일);
    assert.ok(r.attentionIds.includes('ci-repair'), r.attentionIds.join(','));
    assert.match(r.text, /GitHub 시험에 손볼 곳이 있습니다/);
    assert.match(r.text, /가 시험/);
    // 새벽 손님 걷기가 찾은 흠은 다른 일이 아무리 많아도 가려지지 않는다(12-24부터 사흘 내내 가려졌다)
    assert.ok(!r.attentionIds.includes('walk-repair'));
    const 고침 = (결과, 글) => ({ 워크플로: '손님 걷기', 이름: '[글자 잘림] https://synk.im/: 「제목」', 걷기: {}, 맡음: [{ 시작: t.now, 끝: t.now, 결과, 글 }], 못고침: null, 닫힘: null, 지금깨짐: true });
    fs.writeFileSync(파일, JSON.stringify({ 사건: { a: 고침('공개 남음', '영어 제목을 줄였다'), b: 고침('고침', '목록이 제자리에 있다'), c: { ...고침('못 고침', ''), 못고침: { 때: t.now, 글: '원본이 없다' } } } }));
    const 둘 = await 부르기(파일);
    assert.ok(둘.attentionIds.includes('walk-repair') && !둘.attentionIds.includes('ci-repair'), 둘.attentionIds.join(','));
    const 제목 = '손님 화면: 못 고친 것 1건, 내보내기만 남은 것 1건, 고친 것 1건';
    assert.ok(둘.text.includes(제목), 둘.text);
    // 가장 붐비는 날에는 제목이 40자에서 잘린다. 그래도 세 가지 수가 모두 보인다
    const 긴 = (id) => ({ id, needs_attention: true, title: '제목'.repeat(60), detail: '설명'.repeat(200) });
    const 가득 = 아침점검.본문만들기([...['pulse-brief-radar', 'shift-b2b-lead-radar', 'inquiry-approval', 'cs-overdue', 'ai-consult', 'quote-follow', 'marketing-play-scoreboard', 'gpt-app-task-stalls', 'outcome-watch', 'sched-task-failures', 'ci-repair', 'nightly-qa-health'].map(긴),
      ...Array.from({ length: 60 }, (_, i) => 긴(`g${i}`)), ...Array.from({ length: 6 }, (_, i) => ({ ...긴(`due-${i}`), kind: 'track_due' })), { id: 'walk-repair', needs_attention: true, title: 제목, detail: '' }]);
    assert.ok(가득.length <= 4096 && !가득.includes('제목'.repeat(21)), '제목을 40자로 줄인 날이어야 한다');
    assert.ok(가득.includes(제목), 가득);
  } finally { fs.rmSync(path.dirname(파일), { recursive: true, force: true }); t.지우기(); }
});

test('남은 일 날짜 알림: 여덟 자리를 쓰지 않고 맨 끝 칸에 상한까지 싣고, 묵은 줄 수만 있는 날은 보내지 않는다(12-19)', async () => {
  const 날짜줄 = (n) => ({ id: `track-due-${String(n).padStart(10, '0')}`, kind: 'track_due', needs_attention: true, notify: true,
    title: `오늘 12-2${n % 10} · 날짜 줄 ${n}`, detail: `남은 일: ${n}번 회차 결과를 본다.` });
  const 묵은 = { id: 'track-due-older', kind: 'track_due', needs_attention: true, notify: true, title: '날짜가 일주일 넘게 지난 열린 줄 3개', detail: '트랙에서 닫거나 남은 조각만 남겨요.' };
  const 일반 = Array.from({ length: 9 }, (_, i) => ({ id: `g${i}`, needs_attention: true, title: `일반 경보 ${i}`, detail: 'x'.repeat(300) }));
  const 본문 = 아침점검.본문만들기([...일반, ...Array.from({ length: 8 }, (_, i) => 날짜줄(i)), 묵은]);
  assert.ok(본문.indexOf('날이 된 남은 일') > 본문.indexOf('일반 경보 7'), '날짜 칸은 일반 경보 뒤에 온다');
  assert.equal((본문.match(/날짜 줄 \d/g) || []).length, 6, '날이 된 줄은 여섯 줄까지');
  assert.match(본문, /날짜가 일주일 넘게 지난 열린 줄 3개/);
  assert.match(본문, /그 밖에 1건 더 있어요\./);
  assert.match(본문, /날이 된 남은 일이 2줄 더 있어요\(node tools\/남은일날짜\.js\)\./);
  assert.ok(본문.length < 3900, `한 통 한도 안: ${본문.length}`);
  // 날짜 칸이 없으면 예전 본문과 같다
  assert.doesNotMatch(아침점검.본문만들기(일반), /날이 된 남은 일/);

  const 환경 = 임시장환경('2026-12-19T00:00:00.000Z');
  try {
    const sent = [];
    const 받은 = [];
    const r = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
      trackDueCheck: async (o) => { 받은.push(o); return { 이벤트들: [날짜줄(1), 묵은] }; } });
    assert.equal(r.status, 'dryrun');
    assert.equal(typeof 받은[0].지금, 'number');
    assert.ok(r.attentionIds.includes('track-due-0000000001') && r.attentionIds.includes('track-due-older'), r.attentionIds.join());
    assert.match(r.text, /날이 된 남은 일\n- 오늘 12-21 · 날짜 줄 1/);
    // 묵은 줄 수만 있으면 조용하다. 끄기와 주입 없는 시험 실행도 트랙을 읽지 않는다.
    for (const 옵션 of [{ trackDueCheck: () => ({ 이벤트들: [묵은] }) }, { trackDueCheck: () => ({ 이벤트들: [날짜줄(1)] }), skipTrackDueCheck: true }, {}]) {
      const 조용 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, ...옵션 });
      assert.equal(조용.status, 'ok', JSON.stringify(조용.attentionIds));
    }
    // 트랙 파일을 넘기면 실제 도구로 읽는다(오늘 날이 된 줄 하나)
    const 트랙 = path.join(환경.dir, '트랙.md');
    fs.writeFileSync(트랙, '# 이어갈 작업\n- **시험 줄 (12월 18일)** 했다. 남은 일: 12-19 첫 회차 결과를 본다.\n', 'utf8');
    const 읽음 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true, trackFile: 트랙 });
    assert.match(읽음.text, /날이 된 남은 일\n- 오늘 12-19 · 시험 줄 \(12월 18일\)\n  남은 일: 12-19 첫 회차 결과를 본다\./);
    const 깨짐 = await 아침점검.실행({ ...계기판공통(환경, sent), skipWorkflowBoardSync: true, dryRun: true,
      trackDueCheck: () => { throw Object.assign(new Error('C:\\Users\\someone\\트랙'), { code: 'EACCES' }); } });
    assert.match(깨짐.text, /남은 일 날짜 알림 확인 못 함/);
    assert.doesNotMatch(깨짐.text, /someone/);
    assert.equal(sent.length, 0);
  } finally {
    환경.지우기();
  }
});

test('월요일 성적표와 영업 네 건, 날짜 알림을 함께 실어도 일반 경보 여덟 건의 상세를 남긴다', () => {
  const 영업 = ['pulse-brief-radar', 'shift-b2b-lead-radar', 'inquiry-approval', 'cs-overdue']
    .map(id => ({ id, title: '영업'.repeat(75), detail: '가'.repeat(235) + '초안 위치' }));
  const 성적표 = { id: 'marketing-play-scoreboard', title: '월요일 성적표', detail: '길별 실적'.repeat(200) };
  const 일반 = Array.from({ length: 8 }, (_, i) => ({ id: 'warning-' + i, title: '일반 경보'.repeat(30), detail: '상세' + i + '나'.repeat(240) }));
  const 날짜 = Array.from({ length: 8 }, (_, i) => ({ id: i ? 'due-' + i : 'track-due-older', kind: 'track_due',
    title: '남은 일'.repeat(40), detail: '다'.repeat(120) }));
  for (const 날 of [[], 날짜]) {
    const 본문 = 아침점검.본문만들기([성적표, ...영업, ...일반, ...날], { 예약: '백업' }, '실적'.repeat(150));
    assert.ok(본문.length <= 4096, String(본문.length));
    assert.ok(본문.includes('길별 실적'));
    assert.equal(본문.match(/초안 위치/g).length, 4);
    for (const x of 일반) assert.ok(본문.includes(x.detail.slice(0, 60)), x.id);
    if (날.length) assert.ok(본문.includes('날이 된 남은 일'));
  }
});
