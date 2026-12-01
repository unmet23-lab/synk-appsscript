#!/usr/bin/env node
'use strict';
/**
 * 아침 9시 경량 점검(2026-12-01, 추천안 A) — 하루 480번 돌던 헤르메스 5분 감시·15분 진단·고침 대신
 * 매일 09:00 KST 하루 한 번 핵심 3가지(PC 백업, 회사 SNS 연결·수집, 운영 사본) + git 잠금 치움 안내만 점검한다.
 *
 * - AI 호출 없음. overview.cjs의 검증 함수들과 되살리기.js를 재사용한다.
 * - 문제가 0건이면 아무것도 보내지 않는다.
 * - 문제가 1건 이상 있으면 tools/lib/텔레그램보내기.js로 무음(silent: true) 1통만 보낸다(하루 1통 중복 방지).
 *
 *   node tools/아침점검.js                실제 점검 + 백업 1회 되살리기 + 문제 시 무음 텔레그램
 *   node tools/아침점검.js --마른실행     되살리기·텔레그램 발송·상태 저장 없이 결과만 출력
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const overview = require('./hermes-synk/overview.cjs');
const { clean } = require('./hermes-synk/monitor.cjs');
const { 되살리기 } = require('./크레딧작업/되살리기.js');
const 텔레그램 = require('./lib/텔레그램보내기.js');
const 현장주입 = require('./현장주입.js');

const 대상 = 'telegram:6017495834';

function 기본점검방(환경 = process.env) {
  if (환경.SYNK_MORNING_DIR) return 환경.SYNK_MORNING_DIR;
  const 로컬 = 환경.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(로컬, 'synk', '아침점검');
}

function kst날짜(now) {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

function 기본명령실행(cmd, args = []) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  return { code: r.status ?? 1, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function JSON읽기(파일, 기본 = null) {
  try { return JSON.parse(fs.readFileSync(파일, 'utf8')); } catch { return 기본; }
}

function JSON쓰기(파일, 값) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.tmp`;
  fs.writeFileSync(임시, JSON.stringify(값, null, 2) + '\n', 'utf8');
  fs.renameSync(임시, 파일);
}

function 본문만들기(항목들, 되살림) {
  const 줄들 = ['SYNK · 아침 점검'];
  if (되살림?.예약) {
    줄들.push(`- 백업 자동 재시작: ${되살림.예약} (${되살림.결과 || '시작함'})`);
  }
  for (const x of 항목들.slice(0, 8)) {
    const 제목 = clean(x.title, 150);
    const 설명 = x.detail ? clean(x.detail, 240) : '';
    줄들.push(`- ${제목}${설명 ? `\n  ${설명}` : ''}`);
  }
  if (항목들.length > 8) {
    줄들.push(`그 밖에 ${항목들.length - 8}건 더 있어요.`);
  }
  return 줄들.join('\n');
}

async function 실행(옵션 = {}) {
  const now = 옵션.now ? new Date(옵션.now) : new Date();
  const dryRun = Boolean(옵션.dryRun);
  const 점검방 = 옵션.점검방 || 기본점검방();
  const uptimeSeconds = Number.isFinite(옵션.uptimeSeconds) ? 옵션.uptimeSeconds : os.uptime();
  const ps실행 = 옵션.실행 || 기본명령실행;

  // 1. 하루 한 번 백업 실패 시 1회 자동 되살리기 (마른실행 제외)
  let 되살림 = null;
  if (!dryRun) {
    try {
      const r = 되살리기({
        방: 점검방,
        실행: ps실행,
        지금: now,
        상태파일: 옵션.backupHealthFile,
      });
      if (r?.예약) 되살림 = r;
    } catch { /* 되살리기 실패가 전체 아침 점검을 막지 않게 한다 */ }
  }

  // 2. 핵심 3가지 + git 잠금 치움 안내 수집
  const backup = overview.backupSnapshot({
    hermesHome: 점검방,
    now,
    backupHealthFile: 옵션.backupHealthFile,
    uptimeSeconds,
    persistState: !dryRun,
  });

  let sns;
  try {
    sns = await overview.snsSnapshot({
      hermesHome: 점검방,
      now,
      remoteRefresh: true,
      readSnsRemote: 옵션.readSnsRemote,
    });
  } catch {
    sns = { available: false, stale: true, refreshFailed: true, connections: [], inbox: [], jobs: null };
  }

  const ops = overview.opsCopySnapshot({
    hermesHome: 점검방,
    now,
    opsStatusFile: 옵션.opsStatusFile,
  });

  const gitLock = overview.gitLockSnapshot({
    now,
    gitLockLogFile: 옵션.gitLockLogFile,
  });

  // 3. 알림 대상 선별 (overview.buildEvents를 재사용해 overview.cjs를 수정하지 않는다)
  const 빈수집 = { available: true, complete: true, items: [] };
  const 전체이벤트 = overview.buildEvents({
    track: 빈수집,
    tips: 빈수집,
    ledger: { available: true, stale: false, rows: [] },
    tasks: 빈수집,
    research: { available: true, items: [] },
    runtimes: [],
    now,
    backup,
    sns,
    gateway: { available: false },
    ops,
    tipWorker: null,
    tipIntake: null,
    fixes: { available: false, items: [] },
    gitLock,
  });
  const 수집이벤트 = 전체이벤트.filter((e) => e.kind !== 'notice');

  // 하루 1회 점검에서는 PC가 30분 넘게 켜져 있는데 운영 사본 갱신(5분 주기)이 30분 이상 묵었으면 멈춤으로 본다.
  if (ops?.available && ops.stale && uptimeSeconds > 1800 && !수집이벤트.some((e) => e.id === 'ops-copy-task' && e.needs_attention)) {
    수집이벤트.push({
      id: 'ops-copy-task',
      kind: 'ops',
      needs_attention: true,
      notify: true,
      title: '운영 사본 갱신이 멈춤',
      detail: `마지막 갱신 ${ops.checkedAt} · Windows 예약 「SYNK 운영 사본 갱신」을 확인해 주세요`,
    });
  }

  // SNS 원격 조회가 아예 처음부터 실패했고 캐시도 없을 때는 미확인 경고 1줄을 낸다.
  if (!sns.available && sns.refreshFailed && !수집이벤트.some((e) => e.id === 'coverage-sns' && e.needs_attention)) {
    수집이벤트.push({
      id: 'coverage-sns',
      kind: 'coverage',
      needs_attention: true,
      notify: true,
      title: '회사 SNS 상태 조회 실패',
      detail: '회사 서버를 읽지 못했습니다. SSH 연결이나 서버 상태를 확인해 주세요.',
    });
  }

  // 현장 지식 카드 오류·스택충돌·유통기한 만료 확인 (건강하면 0건, 문제 있을 때만 아침 1통에 1줄 추가)
  try {
    const 카드점검 = 옵션.fieldCardsCheck
      ? 옵션.fieldCardsCheck({ 기준일: kst날짜(now) })
      : 현장주입.점검({ 뿌리: 옵션.fieldCardsRoot, 기준일: kst날짜(now), 노트확인: false });
    const 문제수 = (카드점검?.오류?.length || 0) + (카드점검?.스택충돌?.length || 0) + (카드점검?.만료?.length || 0);
    if (문제수 > 0) {
      const 조각 = [];
      if (카드점검.오류?.length) 조각.push(`오류 ${카드점검.오류.length}건`);
      if (카드점검.스택충돌?.length) 조각.push(`스택충돌 ${카드점검.스택충돌.length}건`);
      if (카드점검.만료?.length) 조각.push(`유통기한 만료 ${카드점검.만료.length}건`);
      const 대표목록 = [
        ...(카드점검.스택충돌 || []).map((x) => x.id),
        ...(카드점검.만료 || []).map((x) => x.id),
      ].slice(0, 5);
      수집이벤트.push({
        id: 'field-cards-audit',
        kind: 'field_cards',
        needs_attention: true,
        notify: true,
        title: `현장 지식 카드 점검 필요 (${조각.join(' · ')})`,
        detail: `${대표목록.length ? `대상: ${대표목록.join(', ')} · ` : ''}node tools/현장주입.js 점검 으로 확인해 주세요`,
      });
    }
  } catch { /* 카드 점검 실패가 백업·SNS 아침 점검을 막지 않게 한다 */ }

  // git 잠금 치움 안내: 이미 한 번 알린 notice id는 다시 알리지 않는다.
  const 본알림파일 = path.join(점검방, 'seen-notices.json');
  const 본알림 = new Set(JSON읽기(본알림파일, []));
  const 잠금안내 = 전체이벤트.filter((e) => e.kind === 'notice' && e.needs_attention && !본알림.has(e.id));

  const 알림항목 = [
    ...수집이벤트.filter((e) => e.needs_attention === true && e.notify !== false),
    ...잠금안내,
  ];

  const 요약 = {
    checkedAt: now.toISOString(),
    day: kst날짜(now),
    dryRun,
    revived: 되살림?.예약 ? { task: 되살림.예약, result: 되살림.결과 } : null,
    counts: {
      backupComponents: backup.components.length,
      snsConnections: sns.connections?.length || 0,
      opsAvailable: ops.available,
      attention: 알림항목.length,
    },
    attentionIds: 알림항목.map((x) => x.id),
  };

  if (!알림항목.length && !되살림?.예약) {
    return { ...요약, status: 'ok', sent: false, text: '' };
  }

  const text = 본문만들기(알림항목, 되살림);
  if (dryRun) {
    return { ...요약, status: 'dryrun', sent: false, text };
  }

  // 하루 1통 중복 방지
  const outboxDir = path.join(점검방, 'outbox');
  fs.mkdirSync(outboxDir, { recursive: true });
  const claim = path.join(outboxDir, `daily-${요약.day}.claim`);
  const receipt = path.join(outboxDir, `daily-${요약.day}.receipt.json`);
  try {
    fs.writeFileSync(claim, now.toISOString(), { flag: 'wx', encoding: 'utf8' });
  } catch (e) {
    if (e.code === 'EEXIST') {
      return { ...요약, status: 'already_claimed', sent: false, text };
    }
    throw e;
  }

  const sendFn = 옵션.sender || ((target, msg, opts) => 텔레그램.보내기(target, msg, opts));
  let sendResult;
  try {
    sendResult = await sendFn(대상, text, { silent: true });
  } catch (err) {
    sendResult = { ok: false, error: String(err?.message || err).slice(0, 200) };
  }

  const 상태 = sendResult?.ok ? 'sent' : 'failed';
  JSON쓰기(receipt, {
    day: 요약.day,
    status: 상태,
    attemptedAt: now.toISOString(),
    message_id: sendResult?.message_id ?? null,
    error: sendResult?.error ?? null,
    attentionIds: 요약.attentionIds,
  });

  if (sendResult?.ok && 잠금안내.length) {
    const merged = [...new Set([...본알림, ...잠금안내.map((x) => x.id)])].slice(-100);
    JSON쓰기(본알림파일, merged);
  }

  return { ...요약, status: 상태, sent: Boolean(sendResult?.ok), message_id: sendResult?.message_id ?? null, text };
}

module.exports = { 실행, 본문만들기, 기본점검방, kst날짜 };

if (require.main === module) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--마른실행') || args.includes('--dry-run');
  실행({ dryRun })
    .then((r) => {
      console.log(JSON.stringify(r, null, 2));
      process.exitCode = r.status === 'failed' ? 1 : 0;
    })
    .catch((e) => {
      console.error(String(e?.message || e).slice(0, 300));
      process.exitCode = 1;
    });
}
