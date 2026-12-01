'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 아침점검 = require('../tools/아침점검.js');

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
      실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
      fieldCardsCheck: () => ({
        오류: [],
        스택충돌: [{ id: 'VID-TEST-1', 제목: '테스트' }],
        만료: [{ id: 'DEP-WEB-01', 제목: '만료카드' }],
      }),
    });
    assert.equal(r.status, 'dryrun');
    assert.ok(r.attentionIds.includes('field-cards-audit'));
    assert.match(r.text, /현장 지식 카드 점검 필요/);
    assert.match(r.text, /VID-TEST-1, DEP-WEB-01/);
  } finally {
    t.지우기();
  }
});
