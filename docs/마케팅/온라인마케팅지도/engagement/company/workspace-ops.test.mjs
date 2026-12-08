import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { createCompanyApp } from './server.mjs';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'synk-ws-ops-'));
  const nowMs = Date.now();
  const clockIso = new Date(nowMs).toISOString();
  const todayKst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nowMs));
  const kstDayShift = days => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nowMs + days * 86400000));
  const app = createCompanyApp({
    dataDir: root,
    port: 0,
    allowTestHost: true,
    schedule: false,
    clock: () => clockIso,
  });
  const addr = await app.start();
  const base = 'http://127.0.0.1:' + addr.port;
  const team = { id: 'team-ops', name: '제작운영팀', active: true, createdAt: clockIso };
  app.store.put('teams', team.id, team);

  const users = {};
  const tokens = {};
  const addUser = (key, spec) => {
    const created = app.store.createUser(spec);
    if (spec.workspaceProfile) {
      app.store.put('users', created.id, { ...created, workspaceProfile: spec.workspaceProfile });
    }
    users[key] = app.store.get('users', created.id);
    tokens[key] = app.store.mint('session', created.id, { csrfToken: 'csrf-' + key }, 60);
  };

  addUser('admin', { name: '관리자 유호', email: 'admin@ops.example.test', role: 'admin', teamId: team.id });
  app.store.put('settings', 'workspaceOwner', { userId: users.admin.id, setAt: clockIso, setBy: 'test' });
  addUser('alice', {
    name: '담당자 앨리스',
    email: 'alice@ops.example.test',
    role: 'member',
    teamId: team.id,
    workspaceProfile: {
      version: 1,
      revision: 1,
      memberships: [{ company: 'PULSE', role: 'producer' }, { company: 'SHIFT', role: 'instructor' }],
      duties: ['clients', 'pages'],
    },
  });
  addUser('bob', {
    name: '대리인 밥',
    email: 'bob@ops.example.test',
    role: 'member',
    teamId: team.id,
    workspaceProfile: {
      version: 1,
      revision: 1,
      memberships: [{ company: 'PULSE', role: 'producer' }, { company: 'SHIFT', role: 'instructor' }],
      duties: ['clients', 'pages'],
    },
  });
  addUser('teacherOnly', {
    name: '교사 민지',
    email: 'minji@ops.example.test',
    role: 'member',
    teamId: team.id,
    workspaceProfile: {
      version: 1,
      revision: 1,
      memberships: [{ company: 'LAB', role: 'teacher' }],
      duties: [],
    },
  });

  t.after(async () => {
    await app.stop();
    assert.equal(dirname(resolve(root)), resolve(tmpdir()));
    await rm(root, { recursive: true, force: true });
  });

  async function req(path, { body, user = 'admin' } = {}) {
    const res = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(user ? { Cookie: 'synk_company_session=' + tokens[user] } : {}),
        ...(body === undefined ? {} : {
          Origin: app.origin,
          'X-CSRF-Token': 'csrf-' + user,
          'Content-Type': 'application/json',
        }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: res.status, data: await res.json() };
  }

  return { app, base, users, req, todayKst, kstDayShift };
}

test('전사 통합 검색이 권한(ACL)에 맞춰 고객/프로젝트/직원/안내를 필터링한다', async t => {
  const f = await fixture(t);
  f.app.clientProjects.save(f.users.admin, {
    title: '솔리오 런칭 필름',
    customerName: '솔리오 대표',
    contact: 'solio-client@example.test',
    ownerId: f.users.alice.id,
    summary: '앱 소개 영상',
  });
  f.app.websiteInquiries.receiveSolio({
    account: '11111111-2222-4333-8444-555555555555',
    requestId: 'aaaaaaaa-1111-4222-8333-444444444444',
    kind: 'idea',
    text: '솔리오 검색창 단축키 추가 제안',
    appVersion: '1.5.0',
  });

  const adminSearch = await f.req('/api/workspace/search?q=' + encodeURIComponent('솔리오'));
  assert.equal(adminSearch.status, 200);
  assert.ok(adminSearch.data.items.some(i => i.kind === 'project'));
  assert.ok(adminSearch.data.items.some(i => i.kind === 'inquiry'));

  // 교사 전용 계정은 프로젝트/문의 모두 검색되지 않아야 함
  const teacherSearch = await f.req('/api/workspace/search?q=' + encodeURIComponent('솔리오'), { user: 'teacherOnly' });
  assert.equal(teacherSearch.status, 200);
  assert.equal(teacherSearch.data.items.some(i => i.kind === 'project'), false);
  assert.equal(teacherSearch.data.items.some(i => i.kind === 'inquiry'), false);
});

test('부재 일괄 인수인계 트랜잭션, 권한 부족 대리인 거절, 복귀 원복 및 /api/state 부재 표시를 검증한다', async t => {
  const f = await fixture(t);
  // 앨리스에게 프로젝트(검토자가 밥인 케이스 포함), 강의 일정, 채널 배정
  const proj = f.app.clientProjects.save(f.users.admin, {
    title: '도담 브랜드 필름',
    customerName: '도담 대표',
    ownerId: f.users.alice.id,
    reviewerId: f.users.bob.id,
  }).project;
  f.app.store.put('companyWork', 'work-shift-1', {
    id: 'work-shift-1',
    company: 'SHIFT',
    ownerId: f.users.alice.id,
    title: '소상공인 AI 특강 준비',
    date: '2026-12-09',
    status: 'open',
    note: '교안 확인',
    revision: 1,
    createdAt: '2026-12-07T01:00:00.000Z',
    updatedAt: '2026-12-07T01:00:00.000Z',
  });
  f.app.store.put('channels', 'ch-1', {
    id: 'ch-1',
    name: 'SYNK 공식 유튜브',
    displayName: 'SYNK 공식 유튜브',
    platform: 'youtube',
    active: true,
    teamId: 'team-ops',
    ownerIds: [f.users.alice.id],
    updatedAt: '2026-12-07T01:00:00.000Z',
  });

  // 1) 업무량 조회
  const wl = await f.req(`/api/members/${f.users.alice.id}/workload`);
  assert.equal(wl.status, 200);
  assert.equal(wl.data.counts.projects, 1);
  assert.equal(wl.data.counts.companyWork, 1);
  assert.equal(wl.data.counts.channels, 1);

  // 2) 권한 부족 대리인(교사 민지)에게 넘기면 거절(400)되고 원자성 유지
  const deniedBackup = await f.req(`/api/members/${f.users.alice.id}/handoff`, {
    body: { toUserId: f.users.teacherOnly.id, returnDate: '2026-12-12', reason: '연차', scopes: ['projects', 'companyWork', 'channels'] },
  });
  assert.equal(deniedBackup.status, 400);
  assert.equal(f.app.store.get('clientProjects', proj.id).ownerId, f.users.alice.id);

  // 3) 적격 대리인(밥)에게 일괄 인수인계 성공 (검토자=담당자 충돌도 자동 해소)
  const handoff = await f.req(`/api/members/${f.users.alice.id}/handoff`, {
    body: { toUserId: f.users.bob.id, returnDate: '2026-12-12', reason: '연차', scopes: ['projects', 'companyWork', 'channels'] },
  });
  assert.equal(handoff.status, 200);
  assert.equal(handoff.data.handoff.movedTotal, 3);
  const movedProj = f.app.store.get('clientProjects', proj.id);
  assert.equal(movedProj.ownerId, f.users.bob.id);
  assert.equal(movedProj.reviewerId, null, '대리인이 기존 검토자였을 때 담당자=검토자 충돌이 해소되어야 함');
  assert.equal(f.app.store.get('companyWork', 'work-shift-1').ownerId, f.users.bob.id);
  assert.deepEqual(f.app.store.get('channels', 'ch-1').ownerIds, [f.users.bob.id]);

  // 중복 인계 시도 시 409 거절
  const dupHandoff = await f.req(`/api/members/${f.users.alice.id}/handoff`, {
    body: { toUserId: f.users.bob.id, scopes: ['projects'] },
  });
  assert.equal(dupHandoff.status, 409);

  // /api/state의 members에 absence 표시 노출 (단, 개인 부재 사유 reason은 비노출)
  const st = await f.req('/api/state');
  const aliceState = st.data.members.find(m => m.id === f.users.alice.id);
  assert.equal(aliceState.absence?.active, true);
  assert.equal(aliceState.absence?.backupUserName, '대리인 밥');
  assert.equal(aliceState.absence?.reason, undefined, '공개 상태 브로드캐스트에는 개인 부재 사유가 포함되지 않아야 함');

  // 부재 중 채널에 다른 공동 담당자(admin)가 추가돼도 복귀 원복 시 차분으로 보존되어야 함
  const midCh = f.app.store.get('channels', 'ch-1');
  f.app.store.put('channels', 'ch-1', { ...midCh, ownerIds: [...midCh.ownerIds, f.users.admin.id] });

  // 4) 복귀 원복
  const restore = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, {
    body: { handoffId: handoff.data.handoff.id },
  });
  assert.equal(restore.status, 200);
  assert.equal(restore.data.restoredTotal, 3);
  const backProj = f.app.store.get('clientProjects', proj.id);
  assert.equal(backProj.ownerId, f.users.alice.id);
  assert.equal(backProj.reviewerId, f.users.bob.id, '임시 해제했던 검토자도 복원되어야 함');
  assert.equal(f.app.store.get('companyWork', 'work-shift-1').ownerId, f.users.alice.id);
  assert.deepEqual(f.app.store.get('channels', 'ch-1').ownerIds.sort(), [f.users.admin.id, f.users.alice.id].sort(), '부재 중 추가된 공동 담당자는 유지되고 대리인만 원래 담당자로 교체');
});

test('연쇄 부재 인계(A→B→C)에서 A가 먼저 복귀하면 C에게 넘어간 A의 업무를 회수하고 B의 인계 목록에서 제거한다', async t => {
  const f = await fixture(t);
  const carol = f.app.store.createUser({
    name: '제3 대리인 캐롤',
    email: 'carol@synk.example.test',
    role: 'member',
    teamId: 'team-ops',
  });
  f.app.store.put('users', carol.id, {
    ...carol,
    workspaceProfile: { version: 1, revision: 1, memberships: [{ company: 'PULSE', role: 'producer' }], duties: ['clients'] },
  });
  const projA = f.app.clientProjects.save(f.users.admin, {
    title: 'A의 원래 프로젝트',
    customerName: '고객 A',
    ownerId: f.users.alice.id,
  }).project;
  const projB = f.app.clientProjects.save(f.users.admin, {
    title: 'B의 원래 프로젝트',
    customerName: '고객 B',
    ownerId: f.users.bob.id,
  }).project;

  const hA = await f.req(`/api/members/${f.users.alice.id}/handoff`, { body: { toUserId: f.users.bob.id, scopes: ['projects'] } });
  assert.equal(hA.status, 200);
  const hB = await f.req(`/api/members/${f.users.bob.id}/handoff`, { body: { toUserId: carol.id, scopes: ['projects'] } });
  assert.equal(hB.status, 200);
  assert.equal(f.app.store.get('clientProjects', projA.id).ownerId, carol.id);

  // A 먼저 복귀 → A의 프로젝트는 C에게서 바로 A로 복원되고, B의 인계 기록에서 제거됨
  const resA = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: {} });
  assert.equal(resA.status, 200);
  assert.equal(f.app.store.get('clientProjects', projA.id).ownerId, f.users.alice.id);

  // 뒤이어 B 복귀 → B는 자기 원래 프로젝트(projB)만 되돌려 받고 A의 프로젝트는 건드리지 않음
  const resB = await f.req(`/api/members/${f.users.bob.id}/handoff/restore`, { body: {} });
  assert.equal(resB.status, 200);
  assert.equal(f.app.store.get('clientProjects', projA.id).ownerId, f.users.alice.id);
  assert.equal(f.app.store.get('clientProjects', projB.id).ownerId, f.users.bob.id);
});

test('부재 중 비활성화된 계정은 자동 복귀 원복을 차단(409)하고, releaseAbsenceOnly로 부재 상태만 안전하게 해제한다', async t => {
  const f = await fixture(t);
  const proj = f.app.clientProjects.save(f.users.admin, {
    title: '중요 프로젝트',
    customerName: '고객사',
    ownerId: f.users.alice.id,
  }).project;
  const h = await f.req(`/api/members/${f.users.alice.id}/handoff`, { body: { toUserId: f.users.bob.id, scopes: ['projects'] } });
  assert.equal(h.status, 200);

  // 부재 중 앨리스 계정 비활성화
  const aliceDoc = f.app.store.get('users', f.users.alice.id);
  f.app.store.put('users', f.users.alice.id, { ...aliceDoc, active: false });

  const blocked = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: {} });
  assert.equal(blocked.status, 409);
  assert.equal(f.app.store.get('clientProjects', proj.id).ownerId, f.users.bob.id, '비활성 계정으로 프로젝트가 역이관되면 안 됨');

  const released = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: { releaseAbsenceOnly: true } });
  assert.equal(released.status, 200);
  assert.equal(released.data.releasedOnly, true);
  assert.equal(f.app.store.get('clientProjects', proj.id).ownerId, f.users.bob.id, '부재 해제만 할 때도 프로젝트는 대리인 유지');
});

test('트랜잭션 도중 저장 오류가 나면 인계 변경 전체가 롤백된다', async t => {
  const f = await fixture(t);
  const proj = f.app.clientProjects.save(f.users.admin, {
    title: '원자성 시험 프로젝트',
    customerName: '테스트 고객',
    ownerId: f.users.alice.id,
  }).project;
  const origPut = f.app.store.put.bind(f.app.store);
  let tripped = false;
  f.app.store.put = (kind, id, doc) => {
    if (kind === 'memberAbsences' && !tripped) {
      tripped = true;
      throw new Error('simulated disk error');
    }
    return origPut(kind, id, doc);
  };
  try {
    const failed = await f.req(`/api/members/${f.users.alice.id}/handoff`, { body: { toUserId: f.users.bob.id, scopes: ['projects'] } });
    assert.equal(failed.status, 500);
  } finally {
    f.app.store.put = origPut;
  }
  assert.equal(f.app.store.get('clientProjects', proj.id).ownerId, f.users.alice.id, '롤백 후 원래 담당자가 그대로 유지되어야 함');
});

test('직원 하루 마감 10초 요약과 관리자 통합 운영 현황 요약을 검증한다', async t => {
  const f = await fixture(t);
  f.app.clientProjects.save(f.users.alice, {
    title: '오늘 작업한 광고',
    customerName: '카페 주인',
    ownerId: f.users.alice.id,
  });

  const wrap = await f.req('/api/workspace/daily-wrapup', { user: 'alice' });
  assert.equal(wrap.status, 200);
  assert.equal(wrap.data.date, f.todayKst);
  assert.ok(wrap.data.doneCount >= 1);
  assert.match(wrap.data.summaryText, /하루 마감 요약/);

  // 통합 운영 현황은 관리자 전용
  const opsMember = await f.req('/api/ops-health/summary', { user: 'alice' });
  assert.equal(opsMember.status, 403);
  const opsAdmin = await f.req('/api/ops-health/summary', { user: 'admin' });
  assert.equal(opsAdmin.status, 200);
  assert.ok(Array.isArray(opsAdmin.data.cards) && opsAdmin.data.cards.length >= 1);
});

test('연쇄 인계(공동 소유 채널 [A,B]→B→C 및 하위 홉 검토자 정리) 시 A 먼저 복귀해도 공동 소유·검토자가 유실되지 않는다', async t => {
  const f = await fixture(t);
  const charlie = f.app.store.createUser({
    name: '찰리',
    email: 'charlie@synk.test',
    role: 'member',
    teamId: f.users.alice.teamId,
    password: 'Password1234!',
  });
  f.app.store.put('users', charlie.id, {
    ...charlie,
    workspaceProfile: { memberships: [{ company: 'PULSE', role: 'producer' }], duties: ['pages'], revision: 1 },
  });

  // A와 B가 공동 소유한 채널 + A 담당 / C 검토자 프로젝트
  f.app.store.put('channels', 'ch-co', {
    id: 'ch-co',
    platform: 'instagram',
    handle: '@co_brand',
    name: '공동 브랜드 채널',
    ownerIds: [f.users.alice.id, f.users.bob.id],
    active: true,
    createdAt: f.nowIso,
  });
  const proj = f.app.clientProjects.save(f.users.admin, {
    title: '검토자 연쇄 프로젝트',
    customerName: '연쇄 고객',
    ownerId: f.users.alice.id,
    reviewerId: charlie.id,
  }).project;

  // 1) A -> B 인계: 채널은 B 단독(이미 공동 소유), 프로젝트는 B 담당 / C 검토자 유지
  assert.equal((await f.req(`/api/members/${f.users.alice.id}/handoff`, { body: { toUserId: f.users.bob.id, scopes: ['projects', 'channels'] } })).status, 200);
  assert.deepEqual(f.app.store.get('channels', 'ch-co').ownerIds, [f.users.bob.id]);
  assert.equal(f.app.store.get('clientProjects', proj.id).ownerId, f.users.bob.id);
  assert.equal(f.app.store.get('clientProjects', proj.id).reviewerId, charlie.id);

  // 1-b) 이미 부재 중인 A를 C의 대리 담당자로 지정하려 하면 409 BACKUP_ABSENT 거절
  const absentBackup = await f.req(`/api/members/${charlie.id}/handoff`, { body: { toUserId: f.users.alice.id, scopes: ['projects'] } });
  assert.equal(absentBackup.status, 409);

  // 2) B -> C 인계: 채널은 C 단독, 프로젝트는 C 담당이 되면서 자기 검토 방지로 reviewerId가 정리됨
  assert.equal((await f.req(`/api/members/${f.users.bob.id}/handoff`, { body: { toUserId: charlie.id, scopes: ['projects', 'channels'] } })).status, 200);
  assert.deepEqual(f.app.store.get('channels', 'ch-co').ownerIds, [charlie.id]);
  assert.equal(f.app.store.get('clientProjects', proj.id).ownerId, charlie.id);
  assert.equal(f.app.store.get('clientProjects', proj.id).reviewerId, null);

  // 3) A가 먼저 복귀 → 프로젝트 담당은 A로 복구되고 하위 홉에서 지워졌던 검토자 C도 복원, 채널은 A와 C(B 대리)가 함께 소유
  const resA = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: {} });
  assert.equal(resA.status, 200);
  assert.equal(f.app.store.get('clientProjects', proj.id).ownerId, f.users.alice.id);
  assert.equal(f.app.store.get('clientProjects', proj.id).reviewerId, charlie.id, '하위 홉에서 정리된 검토자도 복원되어야 함');
  const chAfterA = f.app.store.get('channels', 'ch-co').ownerIds;
  assert.ok(chAfterA.includes(f.users.alice.id), 'A가 공동 소유자로 돌아와야 함');
  assert.ok(chAfterA.includes(charlie.id), 'B의 대리인 C의 공동 소유 몫이 유지되어야 함');

  // 4) 이어서 B 복귀 → 채널은 원래 [A, B]로 완전 복원
  const resB = await f.req(`/api/members/${f.users.bob.id}/handoff/restore`, { body: {} });
  assert.equal(resB.status, 200);
  const chAfterB = f.app.store.get('channels', 'ch-co').ownerIds;
  assert.ok(chAfterB.includes(f.users.alice.id) && chAfterB.includes(f.users.bob.id) && !chAfterB.includes(charlie.id), '최종 공동 소유자가 [A, B]로 복원되어야 함');
});

test('업무량 조회는 호출자 도메인 권한에 없는 항목을 노출하지 않으며, 권한이 없는 PATH 상담은 검색·업무량 모두에서 격리된다', async t => {
  const f = await fixture(t);
  f.app.clientProjects.save(f.users.admin, {
    title: '비밀 광고 프로젝트',
    customerName: 'VIP 고객사',
    ownerId: f.users.alice.id,
  });
  f.app.store.put('pathCases', 'case-secret-1', {
    id: 'case-secret-1',
    synkUserId: '11111111-2222-4333-8444-555555555555',
    kind: 'act',
    status: 'new',
    urgent: true,
    urgentWhy: 'danger',
    assigneeId: f.users.alice.id,
    createdAt: '2026-12-07T00:00:00.000Z',
    updatedAt: '2026-12-07T00:00:00.000Z',
    revision: 1,
    payload: f.app.store.encrypt({
      version: 1,
      mode: 'handoff',
      lang: 'mn',
      age: 'adult',
      deadline: '2026-12-20',
      brief_ko: { wants: '몽골어학당비자비밀토큰' },
      tasks: [],
      messages: [],
    }),
  });
  // 관리자 업무량 양성 대조: 프로젝트와 PATH 상담 모두 실제로 집계됨
  const adminWl = await f.req(`/api/members/${f.users.alice.id}/workload`, { user: 'admin' });
  assert.equal(adminWl.status, 200);
  assert.ok(adminWl.data.items.projects.length >= 1, '관리자 업무량 조회 양성 대조(프로젝트)');
  assert.ok(adminWl.data.items.pathCases.length >= 1, '관리자 업무량 조회 양성 대조(PATH 상담)');
  // 같은 팀 manager지만 clients/PATH 권한이 없는 계정
  const labMgr = f.app.store.createUser({
    name: '아카데미팀장',
    email: 'labmgr@synk.test',
    role: 'manager',
    teamId: f.users.alice.teamId,
    password: 'Password1234!',
  });
  f.app.store.put('users', labMgr.id, {
    ...labMgr,
    workspaceProfile: { memberships: [{ company: 'LAB', role: 'teacher' }], duties: [], revision: 1 },
  });
  const labToken = f.app.store.mint('session', labMgr.id, { csrfToken: 'csrf-labmgr' }, 60);
  const wlRes = await fetch(`${f.base}/api/members/${f.users.alice.id}/workload`, { headers: { Cookie: 'synk_company_session=' + labToken } });
  assert.equal(wlRes.status, 200);
  const wl = await wlRes.json();
  assert.equal(wl.items.projects.length, 0, 'clients 권한 없는 매니저에게 광고 프로젝트 고객명·제목이 노출되면 안 됨');
  assert.equal(wl.items.pathCases.length, 0, 'PATH 권한 없는 매니저에게 유학 상담이 노출되면 안 됨');

  // clients 권한 없는 매니저는 projects 단독 인계를 실행할 수 없음 (403)
  const deniedHandoff = await fetch(`${f.base}/api/members/${f.users.alice.id}/handoff`, {
    method: 'POST',
    headers: { Cookie: 'synk_company_session=' + labToken, Origin: f.base, 'X-CSRF-Token': 'csrf-labmgr', 'Content-Type': 'application/json' },
    body: JSON.stringify({ toUserId: f.users.bob.id, scopes: ['projects'] }),
  });
  assert.equal(deniedHandoff.status, 403, '도메인 권한 없는 매니저의 프로젝트 인계는 403이어야 함');

  // scopes: [] 빈 배열 전송 시 전체 인계로 풀리지 않고 400 거절
  const emptyScopes = await f.req(`/api/members/${f.users.alice.id}/handoff`, { body: { toUserId: f.users.bob.id, scopes: [] } });
  assert.equal(emptyScopes.status, 400);

  // 멤버 검색은 가시성 범위 내(본인 또는 관리자의 전사 직원)만 반환하고, 무권한 PATH/광고 항목은 격리됨 (관리자 양성 대조 포함)
  const selfSearch = await f.req('/api/workspace/search?q=' + encodeURIComponent(f.users.teacherOnly.name), { user: 'teacherOnly' });
  assert.equal(selfSearch.status, 200);
  assert.ok(selfSearch.data.items.some(i => i.kind === 'member'));
  const adminMemberSearch = await f.req('/api/workspace/search?q=' + encodeURIComponent(f.users.alice.name), { user: 'admin' });
  assert.equal(adminMemberSearch.status, 200);
  assert.ok(adminMemberSearch.data.items.some(i => i.kind === 'member'));
  const adminProjSearch = await f.req('/api/workspace/search?q=' + encodeURIComponent('비밀 광고'), { user: 'admin' });
  assert.equal(adminProjSearch.data.items.some(i => i.kind === 'project'), true, '관리자는 프로젝트 검색 양성 대조 통과');
  const secretSearch = await f.req('/api/workspace/search?q=' + encodeURIComponent('비밀 광고'), { user: 'teacherOnly' });
  assert.equal(secretSearch.status, 200);
  assert.equal(secretSearch.data.items.some(i => i.kind === 'project'), false);
  const adminPathSearch = await f.req('/api/workspace/search?q=' + encodeURIComponent('몽골어학당비자비밀토큰'), { user: 'admin' });
  assert.equal(adminPathSearch.data.items.some(i => i.kind === 'path'), true, '관리자는 PATH 상담 검색 양성 대조 통과');
  const pathSearch = await f.req('/api/workspace/search?q=' + encodeURIComponent('몽골어학당비자비밀토큰'), { user: 'teacherOnly' });
  assert.equal(pathSearch.status, 200);
  assert.equal(pathSearch.data.items.some(i => i.kind === 'path'), false);
});

test('겹치는 공동 채널 인계([A,D]→A→B, D→B)와 중간 대리인 closed_without_restore 연쇄 복귀에서도 소유권이 유실되지 않는다', async t => {
  const f = await fixture(t);
  const dave = f.app.store.createUser({ name: '데이브', email: 'dave@synk.test', role: 'member', teamId: f.users.alice.teamId, password: 'Password1234!' });
  f.app.store.put('users', dave.id, { ...dave, workspaceProfile: { memberships: [{ company: 'PULSE', role: 'producer' }], duties: ['clients', 'pages'], revision: 1 } });

  // 1) [A, D] 공동 채널을 비소유자 B에게 차례로 인계 → A 먼저 복귀 → D 나중 복귀
  f.app.store.put('channels', 'ch-overlap', { id: 'ch-overlap', platform: 'instagram', handle: '@overlap', name: '겹침채널', ownerIds: [f.users.alice.id, dave.id], active: true, createdAt: f.nowIso });
  assert.equal((await f.req(`/api/members/${f.users.alice.id}/handoff`, { body: { toUserId: f.users.bob.id, scopes: ['channels'] } })).status, 200);
  assert.equal((await f.req(`/api/members/${dave.id}/handoff`, { body: { toUserId: f.users.bob.id, scopes: ['channels'] } })).status, 200);
  assert.deepEqual(f.app.store.get('channels', 'ch-overlap').ownerIds, [f.users.bob.id]);

  // A 복귀: D의 대리인 B가 유지되어 [A, B]
  assert.equal((await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: {} })).status, 200);
  const afterA = f.app.store.get('channels', 'ch-overlap').ownerIds;
  assert.ok(afterA.includes(f.users.alice.id) && afterA.includes(f.users.bob.id), 'A 복귀 시 D의 대리인 B가 유지되어야 함');

  // D 복귀: 비소유자 B가 제거되고 원래 [A, D]로 완전 복원
  assert.equal((await f.req(`/api/members/${dave.id}/handoff/restore`, { body: {} })).status, 200);
  const afterD = f.app.store.get('channels', 'ch-overlap').ownerIds;
  assert.ok(afterD.includes(f.users.alice.id) && afterD.includes(dave.id) && !afterD.includes(f.users.bob.id), 'D 복귀 후 비소유자 B가 빠지고 [A, D]가 복원되어야 함');

  // 2) A→B→D 연쇄 인계 후 중간 대리인 B가 releaseAbsenceOnly(closed_without_restore)로 부재만 해제해도 A 복귀 시 D에서 정상 회수
  const proj = f.app.clientProjects.save(f.users.admin, { title: '중간해제 프로젝트', customerName: '연쇄고객', ownerId: f.users.alice.id }).project;
  assert.equal((await f.req(`/api/members/${f.users.alice.id}/handoff`, { body: { toUserId: f.users.bob.id, scopes: ['projects'] } })).status, 200);
  assert.equal((await f.req(`/api/members/${f.users.bob.id}/handoff`, { body: { toUserId: dave.id, scopes: ['projects'] } })).status, 200);
  assert.equal((await f.req(`/api/members/${f.users.bob.id}/handoff/restore`, { body: { releaseAbsenceOnly: true } })).status, 200);
  assert.equal(f.app.store.get('clientProjects', proj.id).ownerId, dave.id);

  const resA2 = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: {} });
  assert.equal(resA2.status, 200);
  assert.equal(resA2.data.restoredTotal, 1);
  assert.equal(f.app.store.get('clientProjects', proj.id).ownerId, f.users.alice.id, '중간 대리인이 closed_without_restore여도 A 복귀 시 D에서 회수되어야 함');

  // 3) 설계검토 P1-b: A→B, B→C(closed_without_restore), C→B, B→D 순환 재인계 후에도 소유권 원장이 D에서 A로 정확히 회수
  const carol = f.app.store.createUser({ name: '캐롤', email: 'carol@synk.test', role: 'member', teamId: f.users.alice.teamId, password: 'Password1234!' });
  f.app.store.put('users', carol.id, { ...carol, workspaceProfile: { memberships: [{ company: 'PULSE', role: 'producer' }], duties: ['clients', 'pages'], revision: 1 } });
  const cycProj = f.app.clientProjects.save(f.users.admin, { title: '순환원장 프로젝트', customerName: '순환고객', ownerId: f.users.alice.id }).project;
  assert.equal((await f.req(`/api/members/${f.users.alice.id}/handoff`, { body: { toUserId: f.users.bob.id, scopes: ['projects'] } })).status, 200);
  assert.equal((await f.req(`/api/members/${f.users.bob.id}/handoff`, { body: { toUserId: carol.id, scopes: ['projects'] } })).status, 200);
  assert.equal((await f.req(`/api/members/${f.users.bob.id}/handoff/restore`, { body: { releaseAbsenceOnly: true } })).status, 200);
  assert.equal((await f.req(`/api/members/${carol.id}/handoff`, { body: { toUserId: f.users.bob.id, scopes: ['projects'] } })).status, 200);
  assert.equal((await f.req(`/api/members/${f.users.bob.id}/handoff`, { body: { toUserId: dave.id, scopes: ['projects'] } })).status, 200);
  assert.equal(f.app.store.get('clientProjects', cycProj.id).ownerId, dave.id);

  const resCycle = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: {} });
  assert.equal(resCycle.status, 200);
  assert.equal(resCycle.data.restoredTotal, 2);
  assert.equal(f.app.store.get('clientProjects', proj.id).ownerId, f.users.alice.id);
  assert.equal(f.app.store.get('clientProjects', cycProj.id).ownerId, f.users.alice.id, 'A→B→C(closed_wr)→B→D 순환 재인계도 원장으로 D에서 A로 회수되어야 함');
  await f.req(`/api/members/${f.users.bob.id}/handoff/restore`, { body: { releaseAbsenceOnly: true } });
  await f.req(`/api/members/${carol.id}/handoff/restore`, { body: { releaseAbsenceOnly: true } });

  // 4) R4 CA2/GA5: 채널 [A, D]에서 A→B 인계 후 관리자가 B를 수동 회수([D])하고 D→C 인계해도 회수된 B가 부활하면 안 됨
  f.app.store.put('channels', 'ch-revoked', { id: 'ch-revoked', platform: 'instagram', handle: '@revoked', name: '회수채널', ownerIds: [f.users.alice.id, dave.id], active: true, createdAt: f.nowIso });
  assert.equal((await f.req(`/api/members/${f.users.alice.id}/handoff`, { body: { toUserId: f.users.bob.id, scopes: ['channels'] } })).status, 200);
  // 관리자가 수동으로 B의 채널 권한 회수
  f.app.store.put('channels', 'ch-revoked', { ...f.app.store.get('channels', 'ch-revoked'), ownerIds: [dave.id] });
  assert.equal((await f.req(`/api/members/${dave.id}/handoff`, { body: { toUserId: carol.id, scopes: ['channels'] } })).status, 200);
  const ownersAfterManualRevoke = f.app.store.get('channels', 'ch-revoked').ownerIds;
  assert.deepEqual(ownersAfterManualRevoke, [carol.id], '수동 회수된 대리인 B가 후속 인계에서 소유자로 부활하면 안 됨');
  // 정리: A·D 부재 해제
  await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: { releaseAbsenceOnly: true } });
  await f.req(`/api/members/${dave.id}/handoff/restore`, { body: {} });

  // 5) R4 CA1/GA1: 원장 도입 전 생성된 레거시 연쇄 인계(A→B→C, 원장 문서 없음)도 자동 하이드레이션으로 C에서 A로 정상 복구
  const legProj = f.app.clientProjects.save(f.users.admin, { title: '레거시 원장 프로젝트', customerName: '레거시고객', ownerId: carol.id }).project;
  f.app.store.put('memberHandoffs', 'leg-h1', {
    id: 'leg-h1', status: 'active', fromUserId: f.users.alice.id, fromUserName: '앨리스', toUserId: f.users.bob.id, toUserName: '밥',
    scopes: ['projects'], moved: { projects: [legProj.id], pathCases: [], companyWork: [], channels: [], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T01:00:00.000Z', restoredAt: null,
  });
  f.app.store.put('memberHandoffs', 'leg-h2', {
    id: 'leg-h2', status: 'active', fromUserId: f.users.bob.id, fromUserName: '밥', toUserId: carol.id, toUserName: '캐롤',
    scopes: ['projects'], moved: { projects: [legProj.id], pathCases: [], companyWork: [], channels: [], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T02:00:00.000Z', restoredAt: null,
  });
  f.app.store.put('memberAbsences', f.users.alice.id, { userId: f.users.alice.id, active: true, backupUserId: f.users.bob.id, handoffId: 'leg-h1', counts: { projects: 1 } });
  const legRestore = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: { handoffId: 'leg-h1' } });
  assert.equal(legRestore.status, 200);
  assert.equal(legRestore.data.restoredTotal, 1);
  assert.equal(f.app.store.get('clientProjects', legProj.id).ownerId, f.users.alice.id, '원장 도입 전 레거시 A→B→C 연쇄 인계도 C에서 A로 복구되어야 함');

  // 6) R5 GA7: 원장 문서에 B→C만 기록된 상태에서 누락된 레거시 A→B 활성 인계가 섞여 있어도 A 복귀 시 C에서 A로 병합 복구
  const mixProj = f.app.clientProjects.save(f.users.admin, { title: '혼합 원장 프로젝트', customerName: '혼합고객', ownerId: carol.id }).project;
  f.app.store.put('memberHandoffs', 'mix-h1', {
    id: 'mix-h1', status: 'active', fromUserId: f.users.alice.id, fromUserName: '앨리스', toUserId: f.users.bob.id, toUserName: '밥',
    scopes: ['projects'], moved: { projects: [mixProj.id], pathCases: [], companyWork: [], channels: [], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T03:00:00.000Z', restoredAt: null,
  });
  f.app.store.put('memberHandoffs', 'mix-h2', {
    id: 'mix-h2', status: 'active', fromUserId: f.users.bob.id, fromUserName: '밥', toUserId: carol.id, toUserName: '캐롤',
    scopes: ['projects'], moved: { projects: [mixProj.id], pathCases: [], companyWork: [], channels: [], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T04:00:00.000Z', restoredAt: null,
  });
  f.app.store.put('workspaceOwnershipLedger', `projects:${mixProj.id}`, {
    key: `projects:${mixProj.id}`, kind: 'projects', itemId: mixProj.id, directOwnerIds: [],
    delegations: [{ handoffId: 'mix-h2', rootOwnerId: f.users.bob.id, currentHolderId: carol.id, hops: ['mix-h2'], status: 'active', createdAt: '2026-12-06T04:00:00.000Z' }],
  });
  f.app.store.put('memberAbsences', f.users.alice.id, { userId: f.users.alice.id, active: true, backupUserId: f.users.bob.id, handoffId: 'mix-h1', counts: { projects: 1 } });
  const mixRestore = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: { handoffId: 'mix-h1' } });
  assert.equal(mixRestore.status, 200);
  assert.equal(mixRestore.data.restoredTotal, 1);
  assert.equal(f.app.store.get('clientProjects', mixProj.id).ownerId, f.users.alice.id, '혼합 원장 상태에서도 누락된 레거시 A→B를 병합해 C에서 A로 복구되어야 함');

  // 7) R6 A2: 채널 혼합 원장(배포 전 A→B h1 + 배포 후 B→C h2가 superseded 후 C가 직접 소유자로 재추가된 [X, C])에서 A 복귀 시 C의 고유 소유권이 박탈되면 안 됨
  f.app.store.put('channels', 'ch-mix-sup', { id: 'ch-mix-sup', platform: 'instagram', handle: '@mixsup', name: '혼합채널', ownerIds: [dave.id, carol.id], active: true, createdAt: f.nowIso });
  f.app.store.put('memberHandoffs', 'ch-mix-h1', {
    id: 'ch-mix-h1', status: 'active', fromUserId: f.users.alice.id, fromUserName: '앨리스', toUserId: f.users.bob.id, toUserName: '밥',
    scopes: ['channels'], moved: { projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch-mix-sup', previousOwnerIds: [f.users.alice.id, dave.id], backupWasAlreadyOwner: false }], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T05:00:00.000Z', restoredAt: null,
  });
  f.app.store.put('memberHandoffs', 'ch-mix-h2', {
    id: 'ch-mix-h2', status: 'active', fromUserId: f.users.bob.id, fromUserName: '밥', toUserId: carol.id, toUserName: '캐롤',
    scopes: ['channels'], moved: { projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch-mix-sup', previousOwnerIds: [f.users.bob.id, dave.id], backupWasAlreadyOwner: false }], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T06:00:00.000Z', restoredAt: null,
  });
  f.app.store.put('workspaceOwnershipLedger', 'channels:ch-mix-sup', {
    key: 'channels:ch-mix-sup', kind: 'channels', itemId: 'ch-mix-sup', directOwnerIds: [dave.id, carol.id],
    delegations: [{ handoffId: 'ch-mix-h2', rootOwnerId: f.users.bob.id, currentHolderId: carol.id, hops: ['ch-mix-h2'], status: 'superseded', createdAt: '2026-12-06T06:00:00.000Z', supersededAt: '2026-12-06T07:00:00.000Z' }],
  });
  f.app.store.put('memberAbsences', f.users.alice.id, { userId: f.users.alice.id, active: true, backupUserId: f.users.bob.id, handoffId: 'ch-mix-h1', counts: { channels: 1 } });
  const mixChRestore = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: { handoffId: 'ch-mix-h1' } });
  assert.equal(mixChRestore.status, 200);
  assert.equal(mixChRestore.data.restoredTotal, 0, 'superseded된 연쇄 위임은 복귀 대상이 아니어야 함');
  const ownersAfterMixCh = f.app.store.get('channels', 'ch-mix-sup').ownerIds;
  assert.ok(ownersAfterMixCh.includes(carol.id) && ownersAfterMixCh.includes(dave.id), 'C의 재부여된 고유 채널 소유권이 박탈되면 안 됨');

  // 8) R7 A1 재현 1(공유 후속 hop 부분 복귀): [A, D]에서 배포 전 A→B(h1), 구 원장에 D→B→C(restored) + B→C(active) 공존 시 A 복귀가 정상 성공해야 함
  f.app.store.put('channels', 'ch-mix-part', { id: 'ch-mix-part', platform: 'instagram', handle: '@mixpart', name: '부분복귀채널', ownerIds: [dave.id, carol.id], active: true, createdAt: f.nowIso });
  f.app.store.put('memberHandoffs', 'ch-part-h1', {
    id: 'ch-part-h1', status: 'active', fromUserId: f.users.alice.id, fromUserName: '앨리스', toUserId: f.users.bob.id, toUserName: '밥',
    scopes: ['channels'], moved: { projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch-mix-part', previousOwnerIds: [f.users.alice.id, dave.id], backupWasAlreadyOwner: false }], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T08:00:00.000Z', restoredAt: null,
  });
  f.app.store.put('memberHandoffs', 'ch-part-h3', {
    id: 'ch-part-h3', status: 'active', fromUserId: f.users.bob.id, fromUserName: '밥', toUserId: carol.id, toUserName: '캐롤',
    scopes: ['channels'], moved: { projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch-mix-part', previousOwnerIds: [f.users.bob.id], backupWasAlreadyOwner: false }], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T09:00:00.000Z', restoredAt: null,
  });
  f.app.store.put('workspaceOwnershipLedger', 'channels:ch-mix-part', {
    key: 'channels:ch-mix-part', kind: 'channels', itemId: 'ch-mix-part', directOwnerIds: [dave.id],
    delegations: [
      { handoffId: 'ch-part-h2', rootOwnerId: dave.id, currentHolderId: carol.id, hops: ['ch-part-h2', 'ch-part-h3'], status: 'restored', createdAt: '2026-12-06T08:30:00.000Z', restoredAt: '2026-12-06T10:00:00.000Z' },
      { handoffId: 'ch-part-h3', rootOwnerId: f.users.bob.id, currentHolderId: carol.id, hops: ['ch-part-h3'], status: 'active', createdAt: '2026-12-06T09:00:00.000Z' },
    ],
  });
  f.app.store.put('memberAbsences', f.users.alice.id, { userId: f.users.alice.id, active: true, backupUserId: f.users.bob.id, handoffId: 'ch-part-h1', counts: { channels: 1 } });
  const partRestore = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: { handoffId: 'ch-part-h1' } });
  assert.equal(partRestore.status, 200);
  assert.equal(partRestore.data.restoredTotal, 1, '공유 hop h3가 D에서 restored였더라도 A의 활성 위임 h1→h3는 정상 복구되어야 함');
  const ownersAfterPart = f.app.store.get('channels', 'ch-mix-part').ownerIds;
  assert.ok(ownersAfterPart.includes(f.users.alice.id) && ownersAfterPart.includes(dave.id) && !ownersAfterPart.includes(carol.id));

  // 9) R7 A1 재현 2(superseded 뒤 고유 소유자 C→E 후속 인계): h1(A→B) 레거시 + h2(B→C superseded) + h3(C→E active) 공존 시 h3가 보존되어 C 복귀 성공
  const erin = f.app.store.createUser({ name: '에린', email: 'erin@synk.test', role: 'member', teamId: f.users.alice.teamId, password: 'Password1234!' });
  f.app.store.put('users', erin.id, { ...erin, workspaceProfile: { memberships: [{ company: 'PULSE', role: 'producer' }], duties: ['clients', 'pages'], revision: 1 } });
  f.app.store.put('channels', 'ch-mix-seq', { id: 'ch-mix-seq', platform: 'instagram', handle: '@mixseq', name: '후속인계채널', ownerIds: [dave.id, erin.id], active: true, createdAt: f.nowIso });
  f.app.store.put('memberHandoffs', 'ch-seq-h1', {
    id: 'ch-seq-h1', status: 'active', fromUserId: f.users.alice.id, fromUserName: '앨리스', toUserId: f.users.bob.id, toUserName: '밥',
    scopes: ['channels'], moved: { projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch-mix-seq', previousOwnerIds: [f.users.alice.id, dave.id], backupWasAlreadyOwner: false }], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T11:00:00.000Z', restoredAt: null,
  });
  f.app.store.put('memberHandoffs', 'ch-seq-h2', {
    id: 'ch-seq-h2', status: 'active', fromUserId: f.users.bob.id, fromUserName: '밥', toUserId: carol.id, toUserName: '캐롤',
    scopes: ['channels'], moved: { projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch-mix-seq', previousOwnerIds: [f.users.bob.id, dave.id], backupWasAlreadyOwner: false }], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T12:00:00.000Z', restoredAt: null,
  });
  f.app.store.put('memberHandoffs', 'ch-seq-h3', {
    id: 'ch-seq-h3', status: 'active', fromUserId: carol.id, fromUserName: '캐롤', toUserId: erin.id, toUserName: '에린',
    scopes: ['channels'], moved: { projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch-mix-seq', previousOwnerIds: [dave.id, carol.id], backupWasAlreadyOwner: false }], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T13:00:00.000Z', restoredAt: null,
  });
  f.app.store.put('workspaceOwnershipLedger', 'channels:ch-mix-seq', {
    key: 'channels:ch-mix-seq', kind: 'channels', itemId: 'ch-mix-seq', directOwnerIds: [dave.id],
    delegations: [
      { handoffId: 'ch-seq-h2', rootOwnerId: f.users.bob.id, currentHolderId: carol.id, hops: ['ch-seq-h2'], status: 'superseded', createdAt: '2026-12-06T12:00:00.000Z', supersededAt: '2026-12-06T12:30:00.000Z' },
      { handoffId: 'ch-seq-h3', rootOwnerId: carol.id, currentHolderId: erin.id, hops: ['ch-seq-h3'], status: 'active', createdAt: '2026-12-06T13:00:00.000Z' },
    ],
  });
  f.app.store.put('memberAbsences', carol.id, { userId: carol.id, active: true, backupUserId: erin.id, handoffId: 'ch-seq-h3', counts: { channels: 1 } });
  const seqRestoreC = await f.req(`/api/members/${carol.id}/handoff/restore`, { body: { handoffId: 'ch-seq-h3' } });
  assert.equal(seqRestoreC.status, 200);
  assert.equal(seqRestoreC.data.restoredTotal, 1, 'superseded된 h2 뒤의 활성 위임 h3(C→E)는 소실되지 않고 C로 복구되어야 함');
  const ownersAfterSeqC = f.app.store.get('channels', 'ch-mix-seq').ownerIds;
  assert.ok(ownersAfterSeqC.includes(carol.id) && ownersAfterSeqC.includes(dave.id) && !ownersAfterSeqC.includes(erin.id));

  // 10) R8 A1(중첩 레거시 위임 동시 연결): [A, D]에서 배포 전 A→B(h1), D→B(h2) 후 원장에 B→C(h3 active)가 있을 때 A·D 모두 C에서 정상 복귀
  f.app.store.put('channels', 'ch-mix-dup', { id: 'ch-mix-dup', platform: 'instagram', handle: '@mixdup', name: '중첩채널', ownerIds: [carol.id], active: true, createdAt: f.nowIso });
  f.app.store.put('memberHandoffs', 'ch-dup-h1', {
    id: 'ch-dup-h1', status: 'active', fromUserId: f.users.alice.id, fromUserName: '앨리스', toUserId: f.users.bob.id, toUserName: '밥',
    scopes: ['channels'], moved: { projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch-mix-dup', previousOwnerIds: [f.users.alice.id, dave.id], backupWasAlreadyOwner: false }], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T14:00:00.000Z', restoredAt: null,
  });
  f.app.store.put('memberHandoffs', 'ch-dup-h2', {
    id: 'ch-dup-h2', status: 'active', fromUserId: dave.id, fromUserName: '데이브', toUserId: f.users.bob.id, toUserName: '밥',
    scopes: ['channels'], moved: { projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch-mix-dup', previousOwnerIds: [f.users.bob.id, dave.id], backupWasAlreadyOwner: true }], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T14:10:00.000Z', restoredAt: null,
  });
  f.app.store.put('memberHandoffs', 'ch-dup-h3', {
    id: 'ch-dup-h3', status: 'active', fromUserId: f.users.bob.id, fromUserName: '밥', toUserId: carol.id, toUserName: '캐롤',
    scopes: ['channels'], moved: { projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch-mix-dup', previousOwnerIds: [f.users.bob.id], backupWasAlreadyOwner: false }], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T14:20:00.000Z', restoredAt: null,
  });
  f.app.store.put('workspaceOwnershipLedger', 'channels:ch-mix-dup', {
    key: 'channels:ch-mix-dup', kind: 'channels', itemId: 'ch-mix-dup', directOwnerIds: [],
    delegations: [{ handoffId: 'ch-dup-h3', rootOwnerId: f.users.bob.id, currentHolderId: carol.id, hops: ['ch-dup-h3'], status: 'active', createdAt: '2026-12-06T14:20:00.000Z' }],
  });
  f.app.store.put('memberAbsences', f.users.alice.id, { userId: f.users.alice.id, active: true, backupUserId: f.users.bob.id, handoffId: 'ch-dup-h1', counts: { channels: 1 } });
  f.app.store.put('memberAbsences', dave.id, { userId: dave.id, active: true, backupUserId: f.users.bob.id, handoffId: 'ch-dup-h2', counts: { channels: 1 } });
  const dupRestoreA = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: { handoffId: 'ch-dup-h1' } });
  assert.equal(dupRestoreA.status, 200);
  assert.equal(dupRestoreA.data.restoredTotal, 1);
  assert.ok(f.app.store.get('channels', 'ch-mix-dup').ownerIds.includes(carol.id), 'A 먼저 복귀 시 미복귀 D의 대리인 C가 유지되어야 함');
  const dupRestoreD = await f.req(`/api/members/${dave.id}/handoff/restore`, { body: { handoffId: 'ch-dup-h2' } });
  assert.equal(dupRestoreD.status, 200);
  assert.equal(dupRestoreD.data.restoredTotal, 1);
  const dupFinal = f.app.store.get('channels', 'ch-mix-dup').ownerIds;
  assert.ok(dupFinal.includes(f.users.alice.id) && dupFinal.includes(dave.id) && !dupFinal.includes(carol.id));

  // 11) R8 A2(임시 대리인 directOwnerIds 오염 제거): [A, D]에서 배포 전 A→B 후 원장에 D→E만 저장돼 B가 raw.directOwnerIds에 남아 있어도 A 복귀 시 B가 회수됨
  f.app.store.put('channels', 'ch-mix-tmp', { id: 'ch-mix-tmp', platform: 'instagram', handle: '@mixtmp', name: '임시대리채널', ownerIds: [f.users.bob.id, erin.id], active: true, createdAt: f.nowIso });
  f.app.store.put('memberHandoffs', 'ch-tmp-h1', {
    id: 'ch-tmp-h1', status: 'active', fromUserId: f.users.alice.id, fromUserName: '앨리스', toUserId: f.users.bob.id, toUserName: '밥',
    scopes: ['channels'], moved: { projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch-mix-tmp', previousOwnerIds: [f.users.alice.id, dave.id], backupWasAlreadyOwner: false }], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T15:00:00.000Z', restoredAt: null,
  });
  f.app.store.put('workspaceOwnershipLedger', 'channels:ch-mix-tmp', {
    key: 'channels:ch-mix-tmp', kind: 'channels', itemId: 'ch-mix-tmp', directOwnerIds: [f.users.bob.id],
    delegations: [{ handoffId: 'ch-tmp-h2', rootOwnerId: dave.id, currentHolderId: erin.id, hops: ['ch-tmp-h2'], status: 'active', createdAt: '2026-12-06T15:10:00.000Z' }],
  });
  f.app.store.put('memberAbsences', f.users.alice.id, { userId: f.users.alice.id, active: true, backupUserId: f.users.bob.id, handoffId: 'ch-tmp-h1', counts: { channels: 1 } });
  const tmpRestoreA = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: { handoffId: 'ch-tmp-h1' } });
  assert.equal(tmpRestoreA.status, 200);
  const tmpFinal = f.app.store.get('channels', 'ch-mix-tmp').ownerIds;
  assert.ok(tmpFinal.includes(f.users.alice.id) && tmpFinal.includes(erin.id) && !tmpFinal.includes(f.users.bob.id), '임시 대리인 B가 영구 소유자로 남으면 안 됨');

  // 12) R8 A3(배포 전 superseded 레거시 위임이 후속 고유 소유자 B→F 위임을 덮어쓰지 않음)
  f.app.store.put('channels', 'ch-mix-sup2', { id: 'ch-mix-sup2', platform: 'instagram', handle: '@mixsup2', name: '만료격리채널', ownerIds: [erin.id, carol.id], active: true, createdAt: f.nowIso });
  f.app.store.put('memberHandoffs', 'ch-sup2-h1', {
    id: 'ch-sup2-h1', status: 'active', fromUserId: f.users.alice.id, fromUserName: '앨리스', toUserId: f.users.bob.id, toUserName: '밥',
    scopes: ['channels'], moved: { projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch-mix-sup2', previousOwnerIds: [f.users.alice.id, dave.id], backupWasAlreadyOwner: false }], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T16:00:00.000Z', restoredAt: null,
  });
  f.app.store.put('memberHandoffs', 'ch-sup2-h2', {
    id: 'ch-sup2-h2', status: 'active', fromUserId: dave.id, fromUserName: '데이브', toUserId: erin.id, toUserName: '에린',
    scopes: ['channels'], moved: { projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch-mix-sup2', previousOwnerIds: [dave.id], backupWasAlreadyOwner: false }], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T16:10:00.000Z', restoredAt: null,
  });
  f.app.store.put('workspaceOwnershipLedger', 'channels:ch-mix-sup2', {
    key: 'channels:ch-mix-sup2', kind: 'channels', itemId: 'ch-mix-sup2', directOwnerIds: [],
    delegations: [{ handoffId: 'ch-sup2-h3', rootOwnerId: f.users.bob.id, currentHolderId: carol.id, hops: ['ch-sup2-h3'], status: 'active', createdAt: '2026-12-06T16:20:00.000Z' }],
  });
  f.app.store.put('memberHandoffs', 'ch-sup2-h3', {
    id: 'ch-sup2-h3', status: 'active', fromUserId: f.users.bob.id, fromUserName: '밥', toUserId: carol.id, toUserName: '캐롤',
    scopes: ['channels'], moved: { projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch-mix-sup2', previousOwnerIds: [erin.id, f.users.bob.id], backupWasAlreadyOwner: false }], clearedReviewers: {}, projectPrevTeamIds: {} },
    movedTotal: 1, createdAt: '2026-12-06T16:20:00.000Z', restoredAt: null,
  });
  f.app.store.put('memberAbsences', f.users.bob.id, { userId: f.users.bob.id, active: true, backupUserId: carol.id, handoffId: 'ch-sup2-h3', counts: { channels: 1 } });
  const sup2RestoreB = await f.req(`/api/members/${f.users.bob.id}/handoff/restore`, { body: { handoffId: 'ch-sup2-h3' } });
  assert.equal(sup2RestoreB.status, 200);
  assert.equal(sup2RestoreB.data.restoredTotal, 1, '배포 전 superseded된 h1이 고유 소유자 B의 h3 위임을 가로채면 안 됨');
  assert.ok(f.app.store.get('channels', 'ch-mix-sup2').ownerIds.includes(f.users.bob.id));
});

// ── 판 129 최종 검수(ws-overhaul-rel129) 회귀 시험 ──
import { createWorkspaceOpsService } from './workspace-ops.mjs';
import { PATH_CASE_KINDS } from './path-cases.mjs';

function memoryStore() {
  const rows = new Map();
  const key = (kind, id) => kind + '\u0000' + id;
  return {
    get: (kind, id) => (rows.has(key(kind, id)) ? structuredClone(rows.get(key(kind, id))) : null),
    put: (kind, id, body) => { rows.set(key(kind, id), structuredClone(body)); },
    all: kind => [...rows.entries()].filter(([k]) => k.startsWith(kind + '\u0000')).map(([, v]) => structuredClone(v)),
    transaction: fn => fn(),
  };
}

function directOps({ now = '2026-12-07T05:00:00.000Z', pathRole = () => 'staff', pathItems = null, projectVisible = () => true, audit, rsiHealthRead, seed = null } = {}) {
  const store = memoryStore();
  const users = {
    admin: { id: 'adm', name: '관리자', role: 'admin', teamId: 't1', active: true },
    mgr: { id: 'mgr', name: '팀장', role: 'manager', teamId: 't1', active: true },
    a: { id: 'ua', name: '에이', role: 'member', teamId: 't1', active: true },
    b: { id: 'ub', name: '비', role: 'member', teamId: 't1', active: true },
  };
  for (const u of Object.values(users)) store.put('users', u.id, u);
  // 서비스 초기화 전에 넣어 둘 기록(초기화 시 이관 경로 시험용)
  if (seed) seed(store, users);
  const clientProjects = {
    workspace: user => ({ projects: store.all('clientProjects').filter(p => p.stage !== 'archived' && projectVisible(user, p)) }),
  };
  const pathCases = {
    roleOf: user => pathRole(user),
    list: () => ({ items: pathItems ? pathItems(store) : store.all(PATH_CASE_KINDS.cases).map(c => ({ ...c, deadline: null })) }),
  };
  const ops = createWorkspaceOpsService({
    store,
    clientProjects,
    pathCases,
    channelsFor: () => store.all('channels'),
    clock: () => now,
    ...(audit ? { audit } : {}),
    ...(rsiHealthRead ? { rsiHealthRead } : {}),
  });
  return { store, users, ops };
}

test('GE3: 인계 뒤 관리자가 채널 담당을 회수했다가 다시 지정하면 복귀 원복이 새 직접 담당을 빼앗지 않는다', async t => {
  const f = await fixture(t);
  f.app.store.put('channels', 'ch-ge3', {
    id: 'ch-ge3', name: '검수 채널', displayName: '검수 채널', platform: 'youtube', active: true, teamId: 'team-ops',
    ownerIds: [f.users.alice.id], updatedAt: '2026-12-07T01:00:00.000Z',
  });
  const handoff = await f.req(`/api/members/${f.users.alice.id}/handoff`, { body: { toUserId: f.users.bob.id, scopes: ['channels'] } });
  assert.equal(handoff.status, 200);
  assert.deepEqual(f.app.store.get('channels', 'ch-ge3').ownerIds, [f.users.bob.id]);
  const handoffEvents = f.app.store.all('ownershipEvents').filter(e => e.channelId === 'ch-ge3' && !e.baseline);
  assert.equal(handoffEvents.length, 1, '인계도 담당 변경 이벤트로 남아야 이후 수동 변경이 어긋나지 않음');

  // 1) 관리자가 B를 회수 → 2) 다시 B를 직접 지정
  const revoke = await f.req('/api/channels/ch-ge3/owners', { body: { userIds: [f.users.admin.id], reason: '담당 회수' } });
  assert.equal(revoke.status, 200, JSON.stringify(revoke.data));
  const reassign = await f.req('/api/channels/ch-ge3/owners', { body: { userIds: [f.users.admin.id, f.users.bob.id], reason: '다시 지정' } });
  assert.equal(reassign.status, 200, JSON.stringify(reassign.data));

  const restore = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: { handoffId: handoff.data.handoff.id } });
  assert.equal(restore.status, 200, JSON.stringify(restore.data));
  const owners = f.app.store.get('channels', 'ch-ge3').ownerIds;
  assert.ok(owners.includes(f.users.bob.id), 'B의 새 직접 담당 권한은 복귀 뒤에도 남아야 함');
  assert.ok(owners.includes(f.users.admin.id));
  assert.equal(restore.data.restoredTotal, 0, '수동 회수로 끝난 위임은 되돌릴 대상이 아님');
});

test('GC1: 화면에 보이던 인계 ID가 지금 활성 인계와 다르거나 이미 끝났으면 복귀를 409로 거절한다', async t => {
  const f = await fixture(t);
  f.app.clientProjects.save(f.users.admin, { title: 'GC1 프로젝트', customerName: '고객', ownerId: f.users.alice.id });
  const handoff = await f.req(`/api/members/${f.users.alice.id}/handoff`, { body: { toUserId: f.users.bob.id, scopes: ['projects'] } });
  assert.equal(handoff.status, 200);
  const wrong = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: { handoffId: 'stale-handoff-id' } });
  assert.equal(wrong.status, 409);
  const wrongRelease = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: { handoffId: 'stale-handoff-id', releaseAbsenceOnly: true } });
  assert.equal(wrongRelease.status, 409);
  const ok = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: { handoffId: handoff.data.handoff.id } });
  assert.equal(ok.status, 200);
  const again = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: { handoffId: handoff.data.handoff.id } });
  assert.equal(again.status, 409, '이미 끝난 인계는 다시 되돌릴 수 없음');
});

test('GE4: 복귀 때 비활성화된 옛 검토자는 되살리지 않는다', async t => {
  const f = await fixture(t);
  const carol = f.app.store.createUser({ name: '검토자 캐롤', email: 'carol-ge4@ops.example.test', role: 'member', teamId: 'team-ops' });
  f.app.store.put('users', carol.id, { ...f.app.store.get('users', carol.id), workspaceProfile: { version: 1, revision: 1, memberships: [{ company: 'PULSE', role: 'producer' }], duties: ['clients'] } });
  const proj = f.app.clientProjects.save(f.users.admin, { title: 'GE4 프로젝트', customerName: '고객', ownerId: f.users.alice.id, reviewerId: carol.id }).project;
  const handoff = await f.req(`/api/members/${f.users.alice.id}/handoff`, { body: { toUserId: carol.id, scopes: ['projects'] } });
  assert.equal(handoff.status, 200, JSON.stringify(handoff.data));
  assert.equal(f.app.store.get('clientProjects', proj.id).reviewerId, null);
  // 부재 중 캐롤 계정이 정지되면 원복 때 검토자로 되살리면 안 된다(담당은 원래 직원에게 돌아온다)
  f.app.store.put('users', carol.id, { ...f.app.store.get('users', carol.id), active: false });
  const restore = await f.req(`/api/members/${f.users.alice.id}/handoff/restore`, { body: { handoffId: handoff.data.handoff.id } });
  assert.equal(restore.status, 200, JSON.stringify(restore.data));
  const back = f.app.store.get('clientProjects', proj.id);
  assert.equal(back.ownerId, f.users.alice.id);
  assert.equal(back.reviewerId, null);
});

test('GE6: 미분리 옛 형식 일정 합계는 PATH·SHIFT 일정을 모두 볼 수 있을 때만 보인다', async t => {
  const f = await fixture(t);
  f.app.store.put('memberAbsences', f.users.alice.id, { userId: f.users.alice.id, active: true, backupUserId: f.users.bob.id, backupUserName: '밥', handoffId: 'legacy-ge6', counts: { companyWork: 3 } });
  const asAlice = await f.req('/api/state', { user: 'alice' });
  const aliceSelf = asAlice.data.members.find(m => m.id === f.users.alice.id);
  assert.equal(aliceSelf.absence.counts.companyWork, 0, 'SHIFT 강의 권한만 있는 직원에게 옛 합계가 섞여 보이면 안 됨');
  const asAdmin = await f.req('/api/state', { user: 'admin' });
  assert.equal(asAdmin.data.members.find(m => m.id === f.users.alice.id).absence.counts.companyWork, 3);
});

test('GE5: 권한 없는 범위는 항목 유무와 관계없이 같은 안내로 건너뛰고, 복귀 거절도 도메인을 드러내지 않는다', () => {
  const run = withCase => {
    const { store, users, ops } = directOps({ pathRole: user => (user.id === 'mgr' ? null : 'staff') });
    store.put('clientProjects', 'p1', { id: 'p1', title: '프로젝트', ownerId: users.a.id, teamId: 't1', stage: 'received' });
    if (withCase) store.put(PATH_CASE_KINDS.cases, 'c1', { id: 'c1', status: 'open', assigneeId: users.a.id });
    const res = ops.handoffMember(users.mgr, users.a.id, { toUserId: users.b.id, scopes: ['projects', 'pathCases'] });
    return { skippedScopes: res.skippedScopes, warnings: res.warnings };
  };
  assert.deepEqual(run(true), run(false));
  assert.deepEqual(run(false).skippedScopes, ['pathCases']);

  // 관리자가 상담까지 넘긴 인계를 상담 권한 없는 팀장이 되돌리려 하면 일반 문구로 거절
  const { store, users, ops } = directOps({ pathRole: user => (user.id === 'mgr' ? null : 'staff') });
  store.put(PATH_CASE_KINDS.cases, 'c1', { id: 'c1', status: 'open', assigneeId: users.a.id });
  ops.handoffMember(users.admin, users.a.id, { toUserId: users.b.id, scopes: ['pathCases'] });
  assert.throws(() => ops.restoreHandoff(users.mgr, users.a.id, {}), err => err.status === 403 && err.message === '권한이 없는 업무 범위가 포함된 인계는 복귀 처리할 수 없어요.');
});

test('GE1: 비관리자는 그사이 열람 범위 밖으로 옮겨진 프로젝트가 남은 인계를 되돌릴 수 없다', () => {
  let hidden = false;
  const { store, users, ops } = directOps({ projectVisible: () => !hidden });
  store.put('clientProjects', 'p1', { id: 'p1', title: '프로젝트', ownerId: users.a.id, teamId: 't1', stage: 'received' });
  const handoff = ops.handoffMember(users.mgr, users.a.id, { toUserId: users.b.id, scopes: ['projects'] });
  assert.equal(handoff.movedTotal, 1);
  hidden = true;
  assert.throws(() => ops.restoreHandoff(users.mgr, users.a.id, {}), err => err.status === 403);
  assert.equal(store.get('clientProjects', 'p1').ownerId, users.b.id, '거절된 복귀는 아무것도 바꾸지 않음');
  hidden = false;
  assert.equal(ops.restoreHandoff(users.mgr, users.a.id, {}).restoredTotal, 1);
});

test('GE2·GE7: 업무량 조회는 기록 단위 열람 범위로 거르고 복호화된 상담 기한을 쓴다', () => {
  const { store, users, ops } = directOps({
    projectVisible: (user, p) => user.role === 'admin' || p.id !== 'p-hidden',
    pathItems: s => s.all(PATH_CASE_KINDS.cases).map(c => ({ id: c.id, deadline: '2026-12-20' })),
  });
  store.put('clientProjects', 'p-ok', { id: 'p-ok', title: '보이는 일', ownerId: users.a.id, teamId: 't1', stage: 'received' });
  store.put('clientProjects', 'p-hidden', { id: 'p-hidden', title: '타 팀 일', ownerId: users.a.id, teamId: 't2', stage: 'received' });
  store.put(PATH_CASE_KINDS.cases, 'c1', { id: 'c1', status: 'open', assigneeId: users.a.id, payload: 'encrypted' });
  const forMgr = ops.memberWorkload(users.mgr, users.a.id);
  assert.deepEqual(forMgr.items.projects.map(p => p.id), ['p-ok']);
  const forAdmin = ops.memberWorkload(users.admin, users.a.id);
  assert.equal(forAdmin.items.projects.length, 2);
  assert.equal(forAdmin.items.pathCases[0].deadline, '2026-12-20', '암호화 본문 대신 복호화된 목록의 기한을 보여 줌');
  // 인계 기록의 moved 목록에서도 열람 밖 항목 ID는 빠진다
  ops.handoffMember(users.admin, users.a.id, { toUserId: users.b.id, scopes: ['projects'] });
  const after = ops.memberWorkload(users.mgr, users.a.id);
  assert.deepEqual(after.activeHandoff.moved.projects, ['p-ok']);
  assert.equal(after.absence.reason, '');
});

test('GE10: 감사 기록이 실패해도 이미 커밋된 인계·복귀는 성공으로 끝난다', () => {
  const { store, users, ops } = directOps({ audit: () => { throw new Error('감사 저장 실패'); } });
  store.put('clientProjects', 'p1', { id: 'p1', title: '프로젝트', ownerId: users.a.id, teamId: 't1', stage: 'received' });
  assert.equal(ops.handoffMember(users.admin, users.a.id, { toUserId: users.b.id, scopes: ['projects'] }).ok, true);
  assert.equal(ops.restoreHandoff(users.admin, users.a.id, {}).ok, true);
  assert.equal(store.get('clientProjects', 'p1').ownerId, users.a.id);
});

test('GE9: 아직 한 번도 받지 못한 시스템 건강 판은 정상으로 세지 않는다', () => {
  const { users, ops } = directOps({ rsiHealthRead: () => ({ proposals: [] }) });
  const summary = ops.opsHealthSummary(users.admin);
  assert.equal(summary.cards.find(c => c.id === 'rsi').status, 'off');
  assert.equal(summary.healthyCount, 0);
});

test('GE8: 인계받기 전에 다른 사람이 답한 상담은 대리인의 하루 마감에 세지 않는다', () => {
  const { store, users, ops } = directOps({
    pathItems: s => s.all(PATH_CASE_KINDS.cases).map(c => ({ ...c })),
  });
  store.put(PATH_CASE_KINDS.cases, 'c-before', { id: 'c-before', wants: '인계 전 답한 상담', status: 'answered', assigneeId: users.b.id, answeredAt: '2026-12-07T02:00:00.000Z' });
  store.put(PATH_CASE_KINDS.cases, 'c-after', { id: 'c-after', wants: '인계 뒤 답한 상담', status: 'answered', assigneeId: users.b.id, answeredAt: '2026-12-07T04:00:00.000Z' });
  store.put('memberHandoffs', 'h-ge8', { id: 'h-ge8', status: 'active', fromUserId: users.a.id, toUserId: users.b.id, createdAt: '2026-12-07T03:00:00.000Z', moved: { pathCases: ['c-before', 'c-after'] } });
  for (const id of ['c-before', 'c-after']) {
    store.put('workspaceOwnershipLedger', 'pathCases:' + id, { key: 'pathCases:' + id, kind: 'pathCases', itemId: id, directOwnerIds: [], delegations: [{ handoffId: 'h-ge8', rootOwnerId: users.a.id, currentHolderId: users.b.id, hops: ['h-ge8'], status: 'active', createdAt: '2026-12-07T03:00:00.000Z' }] });
  }
  const wrap = ops.dailyWrapup(users.b);
  const titles = wrap.doneItems.filter(i => i.kind === 'path').map(i => i.title);
  assert.deepEqual(titles, ['인계 뒤 답한 상담']);
});

// ── 판 129 2차 검수(ws-overhaul-rel129-r2) GA1 · GA13 · GA11 · GA12 · GA14 · GA4 회귀 시험 ──
test('GA1: 타 팀으로 넘어간 프로젝트가 남아 있어도 「부재 상태만 해제」는 담당을 건드리지 않고 부재만 푼다', () => {
  let hidden = false;
  const { store, users, ops } = directOps({ projectVisible: () => !hidden });
  store.put('users', 'other-mgr', { id: 'other-mgr', name: '다른 팀장', role: 'manager', teamId: 't2', active: true });
  store.put('clientProjects', 'p1', { id: 'p1', title: '프로젝트', ownerId: users.a.id, teamId: 't1', stage: 'received' });
  const handoff = ops.handoffMember(users.mgr, users.a.id, { toUserId: users.b.id, scopes: ['projects'] });
  hidden = true;
  // 일반 복귀는 여전히 기록 단위 범위로 거절된다(GE1)
  assert.throws(() => ops.restoreHandoff(users.mgr, users.a.id, {}), err => err.status === 403);
  // 관리 권한·인계 ID 검사는 부재 해제에도 그대로다
  assert.throws(() => ops.restoreHandoff(store.get('users', 'other-mgr'), users.a.id, { releaseAbsenceOnly: true }), err => err.status === 403);
  assert.throws(() => ops.restoreHandoff(users.mgr, users.a.id, { handoffId: 'stale', releaseAbsenceOnly: true }), err => err.status === 409);
  const released = ops.restoreHandoff(users.mgr, users.a.id, { handoffId: handoff.handoff.id, releaseAbsenceOnly: true });
  assert.equal(released.ok, true);
  assert.equal(released.releasedOnly, true);
  assert.equal(store.get('clientProjects', 'p1').ownerId, users.b.id, '담당은 대리인에게 그대로');
  assert.equal(store.get('memberAbsences', users.a.id).active, false);
  assert.equal(store.get('memberHandoffs', handoff.handoff.id).status, 'closed_without_restore');
});

test('GA13: 복귀 거절은 인계 기록의 범위로 정해져, 남은 상담 유무가 403/200 차이로 새지 않는다', () => {
  const attempt = closeCase => {
    const { store, users, ops } = directOps({ pathRole: user => (user.id === 'mgr' ? null : 'staff') });
    store.put('clientProjects', 'p1', { id: 'p1', title: '프로젝트', ownerId: users.a.id, teamId: 't1', stage: 'received' });
    store.put(PATH_CASE_KINDS.cases, 'c1', { id: 'c1', status: 'open', assigneeId: users.a.id });
    ops.handoffMember(users.admin, users.a.id, { toUserId: users.b.id, scopes: ['projects', 'pathCases'] });
    if (closeCase) store.put(PATH_CASE_KINDS.cases, 'c1', { ...store.get(PATH_CASE_KINDS.cases, 'c1'), status: 'closed' });
    try {
      ops.restoreHandoff(users.mgr, users.a.id, {});
      return { status: 200, owner: store.get('clientProjects', 'p1').ownerId };
    } catch (err) {
      return { status: err.status, message: err.message, owner: store.get('clientProjects', 'p1').ownerId };
    }
  };
  const withRemaining = attempt(false);
  const withoutRemaining = attempt(true);
  assert.equal(withRemaining.status, 403);
  assert.deepEqual(withoutRemaining, withRemaining, '상담이 남았든 끝났든 같은 403 · 같은 문구 · 아무것도 바뀌지 않음');
  assert.equal(withRemaining.message, '권한이 없는 업무 범위가 포함된 인계는 복귀 처리할 수 없어요.');

  // 권한이 없어 인계 때 건너뛴 범위는 기록 범위에 남지 않아, 같은 매니저가 자기 인계를 되돌릴 수 있다
  const { store, users, ops } = directOps({ pathRole: user => (user.id === 'mgr' ? null : 'staff') });
  store.put('clientProjects', 'p1', { id: 'p1', title: '프로젝트', ownerId: users.a.id, teamId: 't1', stage: 'received' });
  const res = ops.handoffMember(users.mgr, users.a.id, { toUserId: users.b.id });
  assert.ok(res.skippedScopes.includes('pathCases'));
  const record = store.get('memberHandoffs', res.handoff.id);
  assert.ok(!record.scopes.includes('pathCases'));
  assert.ok(record.requestedScopes.includes('pathCases'), '요청 원문은 따로 남긴다');
  assert.equal(ops.restoreHandoff(users.mgr, users.a.id, {}).restoredTotal, 1);

  // 범위 기록이 없는 옛 인계는 실제로 옮긴 목록으로 판단한다
  const legacy = directOps({ pathRole: user => (user.id === 'mgr' ? null : 'staff') });
  legacy.store.put(PATH_CASE_KINDS.cases, 'c9', { id: 'c9', status: 'closed', assigneeId: legacy.users.b.id });
  legacy.store.put('memberHandoffs', 'h-old', { id: 'h-old', status: 'active', fromUserId: legacy.users.a.id, toUserId: legacy.users.b.id, createdAt: '2026-12-06T00:00:00.000Z', moved: { projects: [], pathCases: ['c9'], companyWork: [], channels: [] } });
  legacy.store.put('memberAbsences', legacy.users.a.id, { userId: legacy.users.a.id, active: true, handoffId: 'h-old', backupUserId: legacy.users.b.id, counts: {} });
  assert.throws(() => legacy.ops.restoreHandoff(legacy.users.mgr, legacy.users.a.id, {}), err => err.status === 403);
});

test('GA11: 업무량 조회의 부재 합계도 호출자가 볼 수 있는 기록만 센다', () => {
  const { store, users, ops } = directOps({ projectVisible: (user, p) => user.role === 'admin' || p.id !== 'p-hidden' });
  store.put('clientProjects', 'p-ok', { id: 'p-ok', title: '보이는 일', ownerId: users.a.id, teamId: 't1', stage: 'received' });
  store.put('clientProjects', 'p-hidden', { id: 'p-hidden', title: '타 팀 일', ownerId: users.a.id, teamId: 't2', stage: 'received' });
  ops.handoffMember(users.admin, users.a.id, { toUserId: users.b.id, scopes: ['projects'] });
  const forMgr = ops.memberWorkload(users.mgr, users.a.id);
  assert.deepEqual(forMgr.activeHandoff.moved.projects, ['p-ok']);
  assert.equal(forMgr.absence.counts.projects, 1, '2건 중 1건만 보이면 부재 합계도 1건');
  const forAdmin = ops.memberWorkload(users.admin, users.a.id);
  assert.equal(forAdmin.absence.counts.projects, 2);
});

test('GA12: 옛 원장도 가장 이른 위임 이후의 회수·재지정을 재생해 A→B 위임을 만료시키고 B의 직접 담당을 지킨다', () => {
  const { store, users, ops } = directOps();
  for (const id of ['uc', 'ud']) store.put('users', id, { id, name: id, role: 'member', teamId: 't1', active: true });
  const A = users.a.id, B = users.b.id, C = 'uc', D = 'ud';
  const T1 = '2026-12-06T01:00:00.000Z', T2 = '2026-12-06T02:00:00.000Z', T3 = '2026-12-06T03:00:00.000Z', T4 = '2026-12-06T04:00:00.000Z';
  store.put('channels', 'ch1', { id: 'ch1', name: '채널', platform: 'youtube', active: true, ownerIds: [B, D] });
  store.put('memberHandoffs', 'h1', { id: 'h1', status: 'active', fromUserId: A, toUserId: B, scopes: ['channels'], createdAt: T1, moved: { projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch1', previousOwnerIds: [A, C], backupWasAlreadyOwner: false }] } });
  store.put('memberHandoffs', 'h4', { id: 'h4', status: 'active', fromUserId: C, toUserId: D, scopes: ['channels'], createdAt: T4, moved: { projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch1', previousOwnerIds: [C, B], backupWasAlreadyOwner: false }] } });
  store.put('memberAbsences', A, { userId: A, active: true, handoffId: 'h1', backupUserId: B, counts: { channels: 1 } });
  // 재생 기록(reconciledEventIds)이 없는 옛 원장: 그때의 현재 소유자 동기화만으로는 B가 대리인으로 남아 있었다
  store.put('workspaceOwnershipLedger', 'channels:ch1', { key: 'channels:ch1', kind: 'channels', itemId: 'ch1', directOwnerIds: [], delegations: [
    { handoffId: 'h1', rootOwnerId: A, currentHolderId: B, hops: ['h1'], status: 'active', createdAt: T1 },
    { handoffId: 'h4', rootOwnerId: C, currentHolderId: D, hops: ['h4'], status: 'active', createdAt: T4 },
  ] });
  // T2 관리자가 B 회수 → T3 B 직접 재지정 → T4 C→D 공동 담당자 인계
  store.put('ownershipEvents', 'e2', { id: 'e2', channelId: 'ch1', afterOwnerIds: [C], effectiveAt: T2, sequence: 2 });
  store.put('ownershipEvents', 'e3', { id: 'e3', channelId: 'ch1', afterOwnerIds: [C, B], effectiveAt: T3, sequence: 3 });
  store.put('ownershipEvents', 'e4', { id: 'e4', channelId: 'ch1', afterOwnerIds: [B, D], effectiveAt: T4, sequence: 4 });
  const res = ops.restoreHandoff(users.admin, A, { handoffId: 'h1' });
  assert.equal(res.restoredTotal, 0, '수동 회수로 끝난 A→B 위임은 되돌릴 대상이 아님');
  const owners = store.get('channels', 'ch1').ownerIds;
  assert.ok(owners.includes(B), 'B의 직접 담당 권한이 남아야 함');
  assert.ok(owners.includes(D), 'T4 이후 생긴 C→D 위임은 T2·T3 이벤트로 만료되지 않음');
  // 이후 C가 복귀하면 D에게서 C로 돌아오고 B는 여전히 직접 담당이다
  store.put('memberAbsences', C, { userId: C, active: true, handoffId: 'h4', backupUserId: D, counts: { channels: 1 } });
  assert.equal(ops.restoreHandoff(users.admin, C, { handoffId: 'h4' }).restoredTotal, 1);
  const after = store.get('channels', 'ch1').ownerIds;
  assert.ok(after.includes(B) && after.includes(C) && !after.includes(D), JSON.stringify(after));
});

test('GA14: 답장 · 종료자 ID가 없는 상담은 그 시점의 실제 담당자 하루 마감으로 센다', () => {
  const { store, users, ops } = directOps({ pathItems: s => s.all(PATH_CASE_KINDS.cases).map(c => ({ ...c })) });
  const A = users.a.id, B = users.b.id;
  const T1 = '2026-12-07T01:00:00.000Z', T6 = '2026-12-07T04:30:00.000Z';
  // A→B 인계(T1) 뒤 A 복귀(T6). 지금 담당은 모두 A다.
  store.put('memberHandoffs', 'h-ga14', { id: 'h-ga14', status: 'restored', fromUserId: A, toUserId: B, createdAt: T1, restoredAt: T6, moved: { pathCases: ['c-early', 'c-mid', 'c-close', 'c-late'] } });
  const put = (id, row) => {
    store.put(PATH_CASE_KINDS.cases, id, { id, wants: id, assigneeId: A, ...row });
    store.put('workspaceOwnershipLedger', 'pathCases:' + id, { key: 'pathCases:' + id, kind: 'pathCases', itemId: id, directOwnerIds: [], delegations: [{ handoffId: 'h-ga14', rootOwnerId: A, currentHolderId: B, hops: ['h-ga14'], status: 'restored', createdAt: T1, restoredAt: T6 }] });
  };
  put('c-early', { status: 'answered', answeredAt: '2026-12-07T00:30:00.000Z', lastReplyAt: '2026-12-07T00:30:00.000Z' }); // 인계 전: A
  put('c-mid', { status: 'answered', answeredAt: '2026-12-07T02:00:00.000Z', lastReplyAt: '2026-12-07T02:00:00.000Z' }); // 대리 중: B
  // 종료자 ID 없이 대리 중 종료 — 마지막 답장이 A라도 종료는 그때 담당이던 B의 실적
  put('c-close', { status: 'closed', lastReplyBy: A, lastReplyAt: '2026-12-07T00:40:00.000Z', closedAt: '2026-12-07T03:00:00.000Z' });
  put('c-late', { status: 'answered', answeredAt: '2026-12-07T04:45:00.000Z', lastReplyAt: '2026-12-07T04:45:00.000Z' }); // 복귀 뒤: A
  const titles = user => ops.dailyWrapup(user).doneItems.filter(i => i.kind === 'path').map(i => i.title).sort();
  assert.deepEqual(titles(users.b), ['c-close', 'c-mid']);
  assert.deepEqual(titles(users.a), ['c-early', 'c-late']);

  // 대리 중 다시 만료(superseded)된 위임도 구간 끝까지만 B로 본다
  const s2 = directOps({ pathItems: s => s.all(PATH_CASE_KINDS.cases).map(c => ({ ...c })) });
  s2.store.put(PATH_CASE_KINDS.cases, 'c-sup', { id: 'c-sup', wants: 'c-sup', assigneeId: 'adm', status: 'answered', answeredAt: '2026-12-07T03:00:00.000Z', lastReplyAt: '2026-12-07T03:00:00.000Z' });
  s2.store.put('workspaceOwnershipLedger', 'pathCases:c-sup', { key: 'pathCases:c-sup', kind: 'pathCases', itemId: 'c-sup', directOwnerIds: [], delegations: [{ handoffId: 'h-x', rootOwnerId: A, currentHolderId: B, hops: ['h-x'], status: 'superseded', createdAt: T1, supersededAt: '2026-12-07T02:00:00.000Z' }] });
  assert.deepEqual(s2.ops.dailyWrapup(s2.users.b).doneItems.filter(i => i.kind === 'path').length, 0, '만료 뒤 답장은 B 실적이 아님');
});

test('GA4: 감사 기록 실패는 응답을 깨지 않되 운영 로그에 남긴다', t => {
  const logged = [];
  t.mock.method(console, 'error', (...args) => { logged.push(args.join(' ')); });
  const { store, users, ops } = directOps({ audit: () => { throw new Error('감사 저장 실패'); } });
  store.put('clientProjects', 'p1', { id: 'p1', title: '프로젝트', ownerId: users.a.id, teamId: 't1', stage: 'received' });
  assert.equal(ops.handoffMember(users.admin, users.a.id, { toUserId: users.b.id, scopes: ['projects'] }).ok, true);
  assert.equal(ops.restoreHandoff(users.admin, users.a.id, {}).ok, true);
  ops.handoffMember(users.admin, users.a.id, { toUserId: users.b.id, scopes: ['projects'] });
  assert.equal(ops.restoreHandoff(users.admin, users.a.id, { releaseAbsenceOnly: true }).ok, true);
  assert.equal(logged.filter(line => line.includes('[workspace-ops] audit failed:') && line.includes('감사 저장 실패')).length, 4);
});

// ── 판 129 3차 검수(ws-overhaul-rel129-20261207-r3) GA1 · GA2+GA12 · GA3 · GA4+GA13 회귀 시험 ──
test('R3 GA1: 「부재 상태만 해제」 응답도 호출자 열람 범위 밖 프로젝트 ID를 내려보내지 않는다', () => {
  let hideP2 = false;
  const { store, users, ops } = directOps({ projectVisible: (user, p) => user.role === 'admin' || !(hideP2 && p.id === 'p2') });
  store.put('clientProjects', 'p1', { id: 'p1', title: '보이는 일', ownerId: users.a.id, teamId: 't1', stage: 'received' });
  store.put('clientProjects', 'p2', { id: 'p2', title: '타 팀으로 갈 일', ownerId: users.a.id, teamId: 't1', stage: 'received' });
  const handoff = ops.handoffMember(users.mgr, users.a.id, { toUserId: users.b.id, scopes: ['projects'] });
  assert.deepEqual([...handoff.handoff.moved.projects].sort(), ['p1', 'p2']);
  hideP2 = true; // 그사이 p2가 타 팀으로 넘어감
  const released = ops.restoreHandoff(users.mgr, users.a.id, { handoffId: handoff.handoff.id, releaseAbsenceOnly: true });
  assert.equal(released.releasedOnly, true);
  assert.deepEqual(released.handoff.moved.projects, ['p1'], '권한 밖 프로젝트 ID는 응답에 없어야 함');
  assert.ok(!JSON.stringify(released).includes('p2'));
  assert.deepEqual([...store.get('memberHandoffs', handoff.handoff.id).moved.projects].sort(), ['p1', 'p2'], '저장 기록은 그대로');
});

test('R3 GA2+GA12: 새 인계는 건너뛴 범위를 기록하고, 옛 인계 복귀는 숨은 상담 유무와 무관하게 판정한다', () => {
  const noPathMgr = { pathRole: user => (user.id === 'mgr' ? null : 'staff') };
  // 새 인계: 실제 범위 + 건너뛴 범위 모두 저장
  {
    const { store, users, ops } = directOps(noPathMgr);
    store.put('clientProjects', 'p1', { id: 'p1', title: '프로젝트', ownerId: users.a.id, teamId: 't1', stage: 'received' });
    const res = ops.handoffMember(users.mgr, users.a.id, { toUserId: users.b.id });
    const record = store.get('memberHandoffs', res.handoff.id);
    assert.deepEqual(record.skippedScopes, res.skippedScopes);
    assert.ok(record.skippedScopes.includes('pathCases'));
    assert.ok(record.skippedScopes.every(s => !record.scopes.includes(s)));
    assert.equal(ops.restoreHandoff(users.mgr, users.a.id, {}).restoredTotal, 1);
  }
  // 새 스키마인데 scopes에 건너뛴 범위가 섞여 있어도 skippedScopes로 빼고 판정한다
  {
    const { store, users, ops } = directOps(noPathMgr);
    store.put('clientProjects', 'p1', { id: 'p1', title: '프로젝트', ownerId: users.b.id, teamId: 't1', stage: 'received' });
    store.put('memberHandoffs', 'h-new', { id: 'h-new', status: 'active', fromUserId: users.a.id, toUserId: users.b.id, actorId: users.mgr.id, scopes: ['projects', 'pathCases'], requestedScopes: ['projects', 'pathCases'], skippedScopes: ['pathCases'], createdAt: '2026-12-06T00:00:00.000Z', moved: { projects: ['p1'], pathCases: [], companyWork: [], channels: [] } });
    store.put('memberAbsences', users.a.id, { userId: users.a.id, active: true, handoffId: 'h-new', backupUserId: users.b.id, counts: {} });
    assert.equal(ops.restoreHandoff(users.mgr, users.a.id, {}).restoredTotal, 1);
    assert.equal(store.get('clientProjects', 'p1').ownerId, users.a.id);
  }
  // (a) 이전 판 스키마(scopes=요청 원문, requestedScopes 없음): 만든 본인은 자기 권한 범위만 정상 복귀
  const legacySchema = ({ actorId, withCase }) => {
    const env = directOps(noPathMgr);
    const { store, users } = env;
    store.put('clientProjects', 'p1', { id: 'p1', title: '프로젝트', ownerId: users.b.id, teamId: 't1', stage: 'received' });
    if (withCase) store.put(PATH_CASE_KINDS.cases, 'c1', { id: 'c1', status: 'open', assigneeId: users.b.id });
    store.put('memberHandoffs', 'h-old', { id: 'h-old', status: 'active', fromUserId: users.a.id, toUserId: users.b.id, actorId, scopes: ['projects', 'pathCases', 'companyWork', 'channels'], createdAt: '2026-12-06T00:00:00.000Z', moved: { projects: ['p1'], pathCases: withCase ? ['c1'] : [], companyWork: [], channels: [] } });
    store.put('memberAbsences', users.a.id, { userId: users.a.id, active: true, handoffId: 'h-old', backupUserId: users.b.id, counts: {} });
    return env;
  };
  {
    const { store, users, ops } = legacySchema({ actorId: 'mgr', withCase: false });
    const res = ops.restoreHandoff(users.mgr, users.a.id, {});
    assert.equal(res.restoredTotal, 1, '본인이 만든 옛 인계는 403 없이 열람 가능한 프로젝트를 되돌린다');
    assert.equal(store.get('clientProjects', 'p1').ownerId, users.a.id);
  }
  {
    // 타인(관리자)이 만든 옛 스키마 인계는 비관리자에게 상담 유무와 관계없이 같은 403
    const outcome = withCase => {
      const { store, users, ops } = legacySchema({ actorId: 'adm', withCase });
      try { ops.restoreHandoff(users.mgr, users.a.id, {}); return { status: 200 }; } catch (err) { return { status: err.status, message: err.message, owner: store.get('clientProjects', 'p1').ownerId }; }
    };
    assert.equal(outcome(true).status, 403);
    assert.deepEqual(outcome(false), outcome(true));
    const admin = legacySchema({ actorId: 'adm', withCase: true });
    assert.equal(admin.ops.restoreHandoff(admin.users.admin, admin.users.a.id, {}).restoredTotal, 2, '관리자는 옛 인계를 모두 되돌린다');
  }
  // (b) 관리자가 만든 범위 기록 없는 옛 인계: 작성자 권한(전체 범위)으로 이관되므로 PATH 없는 팀장은 숨은 상담이 있든 없든 늘 같은 403 (오라클 없음)
  const noScopes = withCase => {
    const env = directOps(noPathMgr);
    const { store, users } = env;
    store.put('clientProjects', 'p1', { id: 'p1', title: '프로젝트', ownerId: users.b.id, teamId: 't1', stage: 'received' });
    if (withCase) store.put(PATH_CASE_KINDS.cases, 'c1', { id: 'c1', status: 'open', assigneeId: users.b.id });
    store.put('memberHandoffs', 'h-old', { id: 'h-old', status: 'active', fromUserId: users.a.id, toUserId: users.b.id, actorId: 'adm', createdAt: '2026-12-06T00:00:00.000Z', moved: { projects: ['p1'], pathCases: withCase ? ['c1'] : [], companyWork: [], channels: [] } });
    store.put('memberAbsences', users.a.id, { userId: users.a.id, active: true, handoffId: 'h-old', backupUserId: users.b.id, counts: {} });
    return env;
  };
  const tryRestore = env => { try { env.ops.restoreHandoff(env.users.mgr, env.users.a.id, {}); return { status: 200 }; } catch (err) { return { status: err.status, message: err.message, owner: env.store.get('clientProjects', 'p1').ownerId }; } };
  const hidden = tryRestore(noScopes(true));
  const none = tryRestore(noScopes(false));
  assert.equal(hidden.status, 403);
  assert.deepEqual(none, hidden, '숨은 상담 유무가 403/200 차이로 새지 않음');
  const adminEnv = noScopes(true);
  assert.equal(adminEnv.ops.restoreHandoff(adminEnv.users.admin, adminEnv.users.a.id, {}).restoredTotal, 2);
});

test('R3 GA3: 옛 원장 재생은 위임의 현재 보유자가 받은 시각(마지막 홉) 이후 이벤트만 만료 판정에 쓴다', () => {
  const { store, users, ops } = directOps();
  for (const id of ['uc', 'ud', 'ue']) store.put('users', id, { id, name: id, role: 'member', teamId: 't1', active: true });
  const A = users.a.id, B = users.b.id, C = 'uc', D = 'ud', E = 'ue';
  const T1 = '2026-12-06T01:00:00.000Z', T2 = '2026-12-06T02:00:00.000Z', T3 = '2026-12-06T03:00:00.000Z', T4 = '2026-12-06T04:00:00.000Z';
  const ch = (prev) => ({ projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch1', previousOwnerIds: prev, backupWasAlreadyOwner: false }] });
  store.put('channels', 'ch1', { id: 'ch1', name: '채널', platform: 'youtube', active: true, ownerIds: [C, E] });
  store.put('memberHandoffs', 'h1', { id: 'h1', status: 'active', fromUserId: A, toUserId: B, scopes: ['channels'], createdAt: T1, moved: ch([A]) });
  store.put('memberHandoffs', 'h3', { id: 'h3', status: 'active', fromUserId: B, toUserId: C, scopes: ['channels'], createdAt: T3, moved: ch([B, D]) });
  store.put('memberHandoffs', 'h4', { id: 'h4', status: 'active', fromUserId: D, toUserId: E, scopes: ['channels'], createdAt: T4, moved: ch([D, C]) });
  store.put('memberAbsences', A, { userId: A, active: true, handoffId: 'h1', backupUserId: B, counts: { channels: 1 } });
  // 재생 기록 없는 옛 원장: A→B→C 연쇄 위임 + D→E 위임
  store.put('workspaceOwnershipLedger', 'channels:ch1', { key: 'channels:ch1', kind: 'channels', itemId: 'ch1', directOwnerIds: [], delegations: [
    { handoffId: 'h1', rootOwnerId: A, currentHolderId: C, hops: ['h1', 'h3'], status: 'active', createdAt: T1 },
    { handoffId: 'h4', rootOwnerId: D, currentHolderId: E, hops: ['h4'], status: 'active', createdAt: T4 },
  ] });
  // T2 D 추가([B,D]) — 이때 C는 아직 보유자가 아니므로 C의 위임을 만료시키면 안 된다
  store.put('ownershipEvents', 'e2', { id: 'e2', channelId: 'ch1', afterOwnerIds: [B, D], effectiveAt: T2, sequence: 2 });
  store.put('ownershipEvents', 'e3', { id: 'e3', channelId: 'ch1', afterOwnerIds: [D, C], effectiveAt: T3, sequence: 3 });
  store.put('ownershipEvents', 'e4', { id: 'e4', channelId: 'ch1', afterOwnerIds: [C, E], effectiveAt: T4, sequence: 4 });
  const res = ops.restoreHandoff(users.admin, A, { handoffId: 'h1' });
  assert.equal(res.restoredTotal, 1, 'T2 이벤트가 T3부터 보유한 C의 유효한 위임을 만료시키지 않아야 A에게 되돌아온다');
  const owners = store.get('channels', 'ch1').ownerIds;
  assert.ok(owners.includes(A), JSON.stringify(owners));
  assert.ok(!owners.includes(C), JSON.stringify(owners));
  assert.ok(owners.includes(E), 'D→E 위임은 그대로');
});

test('R3 GA4+GA13: 원복 뒤 직접 재배정된 상담의 작성자 없는 답변은 지금 담당자의 하루 마감으로 센다', () => {
  const { store, users, ops } = directOps({ pathItems: s => s.all(PATH_CASE_KINDS.cases).map(c => ({ ...c })) });
  store.put('users', 'uc', { id: 'uc', name: '씨', role: 'member', teamId: 't1', active: true });
  const A = users.a.id, B = users.b.id, C = 'uc';
  const T1 = '2026-12-07T01:00:00.000Z', T6 = '2026-12-07T03:00:00.000Z';
  store.put('memberHandoffs', 'h-r3', { id: 'h-r3', status: 'restored', fromUserId: A, toUserId: B, createdAt: T1, restoredAt: T6, moved: { pathCases: ['c-reassigned', 'c-kept'] } });
  const put = (id, assigneeId, extra = {}) => {
    store.put(PATH_CASE_KINDS.cases, id, { id, wants: id, assigneeId, status: 'answered', answeredAt: '2026-12-07T04:00:00.000Z', lastReplyAt: '2026-12-07T04:00:00.000Z', updatedAt: '2026-12-07T04:00:00.000Z', ...extra });
    store.put('workspaceOwnershipLedger', 'pathCases:' + id, { key: 'pathCases:' + id, kind: 'pathCases', itemId: id, directOwnerIds: [], delegations: [{ handoffId: 'h-r3', rootOwnerId: A, currentHolderId: B, hops: ['h-r3'], status: 'restored', createdAt: T1, restoredAt: T6 }] });
  };
  put('c-reassigned', C, { assignedAt: '2026-12-07T03:30:00.000Z' }); // 원복 뒤 03:30에 C로 직접 재배정 → 04:00 C 답변
  put('c-kept', A); // 재배정 없음 → A 답변
  const titles = user => ops.dailyWrapup(user).doneItems.filter(i => i.kind === 'path').map(i => i.title).sort();
  assert.deepEqual(titles(store.get('users', C)), ['c-reassigned']);
  assert.deepEqual(titles(users.a), ['c-kept']);
  assert.deepEqual(titles(users.b), []);
});

// ── 판 129 4차 검수(ws-overhaul-rel129-20261207-r4) GA1+GA4 · GA2 · GA3+GA5+GA6 회귀 시험 ──
test('R4 GA1+GA4: 옛 원장 재생은 이벤트 시각의 실제 홉 보유자로 만료를 판정해, 중간에 회수된 위임이 나중 홉 보유자를 빼앗지 않는다', () => {
  const { store, users, ops } = directOps();
  for (const id of ['uc', 'ud']) store.put('users', id, { id, name: id, role: 'member', teamId: 't1', active: true });
  const A = users.a.id, B = users.b.id, C = 'uc', D = 'ud';
  const T1 = '2026-12-06T01:00:00.000Z', T2 = '2026-12-06T02:00:00.000Z', T3 = '2026-12-06T03:00:00.000Z', T4 = '2026-12-06T04:00:00.000Z';
  const ch = prev => ({ projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch1', previousOwnerIds: prev, backupWasAlreadyOwner: false }] });
  store.put('channels', 'ch1', { id: 'ch1', name: '채널', platform: 'youtube', active: true, ownerIds: [D, C] });
  store.put('memberHandoffs', 'h1', { id: 'h1', status: 'active', fromUserId: A, toUserId: B, scopes: ['channels'], createdAt: T1, moved: ch([A, D]) });
  store.put('memberHandoffs', 'h2', { id: 'h2', status: 'active', fromUserId: B, toUserId: C, scopes: ['channels'], createdAt: T4, moved: ch([D, B]) });
  store.put('memberAbsences', A, { userId: A, active: true, handoffId: 'h1', backupUserId: B, counts: { channels: 1 } });
  // 재생 기록(reconciledEventIds)이 없는 옛 원장: A→B→C 연쇄 위임이 활성으로 남아 있다
  store.put('workspaceOwnershipLedger', 'channels:ch1', { key: 'channels:ch1', kind: 'channels', itemId: 'ch1', directOwnerIds: [D], delegations: [
    { handoffId: 'h1', rootOwnerId: A, currentHolderId: C, hops: ['h1', 'h2'], status: 'active', createdAt: T1 },
  ] });
  // T2 B 제거([D]) → T3 B 직접 재추가([D, B]) → T4 B→C 인계([D, C])
  store.put('ownershipEvents', 'e2', { id: 'e2', channelId: 'ch1', afterOwnerIds: [D], effectiveAt: T2, sequence: 2 });
  store.put('ownershipEvents', 'e3', { id: 'e3', channelId: 'ch1', afterOwnerIds: [D, B], effectiveAt: T3, sequence: 3 });
  store.put('ownershipEvents', 'e4', { id: 'e4', channelId: 'ch1', afterOwnerIds: [D, C], effectiveAt: T4, sequence: 4 });
  const res = ops.restoreHandoff(users.admin, A, { handoffId: 'h1' });
  assert.equal(res.restoredTotal, 0, 'T2에 그때 보유자 B가 빠졌으므로 A→B 위임은 그때 만료된다');
  const owners = store.get('channels', 'ch1').ownerIds;
  assert.ok(owners.includes(C), 'C의 채널 담당이 A로 바뀌면 안 됨: ' + JSON.stringify(owners));
  assert.ok(owners.includes(D), JSON.stringify(owners));
  assert.ok(!owners.includes(A), JSON.stringify(owners));
});

test('R4 GA2 · R5 GA1+GA6: 범위 없는 옛 인계는 작성자 현재 권한으로 이관하지 않고 관리자만 전체 복귀하며, 명시 범위 옛 인계는 작성자와 무관하게 다룰 수 있으면 복귀한다', () => {
  const noPathMgr = { pathRole: user => (user.id === 'mgr' ? null : 'staff') };
  const putLegacy = (store, users, { actorId, scopes, withCase = false, closedCase = false }) => {
    store.put('clientProjects', 'p1', { id: 'p1', title: '프로젝트', ownerId: users.b.id, teamId: 't1', stage: 'received' });
    if (withCase) store.put(PATH_CASE_KINDS.cases, 'c1', { id: 'c1', status: closedCase ? 'closed' : 'open', assigneeId: users.b.id });
    store.put('memberHandoffs', 'h-old', { id: 'h-old', status: 'active', fromUserId: users.a.id, toUserId: users.b.id, actorId, ...(scopes ? { scopes } : {}), createdAt: '2026-12-06T00:00:00.000Z', moved: { projects: ['p1'], pathCases: withCase ? ['c1'] : [], companyWork: [], channels: [] } });
    store.put('memberAbsences', users.a.id, { userId: users.a.id, active: true, handoffId: 'h-old', backupUserId: users.b.id, counts: {} });
  };
  // 1) (GA1) PATH 권한이 있던 팀장이 p1·c1을 인계한 뒤 PATH 권한을 잃고 서비스가 재시작돼도
  //    범위 없는 옛 기록은 훼손되지 않고, 관리자가 p1·c1 2건을 모두 되돌린다.
  {
    const { store, users, ops } = directOps({ ...noPathMgr, seed: (s, u) => putLegacy(s, u, { actorId: 'mgr', withCase: true }) });
    const kept = store.get('memberHandoffs', 'h-old');
    assert.equal(Object.hasOwn(kept, 'scopes'), false, '작성자 현재 권한으로 범위를 덮어쓰지 않음');
    assert.equal(Object.hasOwn(kept, 'requestedScopes'), false);
    assert.equal(Object.hasOwn(kept, 'migratedLegacyScopes'), false);
    assert.throws(() => ops.restoreHandoff(users.mgr, users.a.id, {}), err => err.status === 403);
    assert.equal(ops.restoreHandoff(users.admin, users.a.id, {}).restoredTotal, 2, '관리자는 p1·c1 모두 되돌린다');
    assert.equal(store.get('clientProjects', 'p1').ownerId, users.a.id);
    assert.equal(store.get(PATH_CASE_KINDS.cases, 'c1').assigneeId, users.a.id);
  }
  // 2) 타인(mgr2 · adm)이 만든 scopes: ['projects'] 명시 옛 기록(requestedScopes 없음)은 clients 권한이 있는 팀장이 복귀
  for (const actorId of ['mgr2', 'adm']) {
    const { store, users, ops } = directOps(noPathMgr);
    store.put('users', 'mgr2', { id: 'mgr2', name: '다른 팀장', role: 'manager', teamId: 't1', active: true });
    putLegacy(store, users, { actorId, scopes: ['projects'] });
    const res = ops.restoreHandoff(users.mgr, users.a.id, {});
    assert.equal(res.restoredTotal, 1, actorId);
    assert.equal(store.get('clientProjects', 'p1').ownerId, users.a.id);
  }
  // 3) 범위 없는 옛 기록: 작성자(본인·타 팀장·관리자)·호출자 PATH 권한(GA6)·숨은 상담(열린·종료) 유무와 무관하게
  //    비관리자에게는 늘 같은 403이고 담당은 그대로다. 관리자는 모두 되돌린다.
  const outcome = (opts, { early = false, mgrHasPath = false } = {}) => {
    const roleOpts = mgrHasPath ? {} : noPathMgr;
    const env = early
      ? directOps({ ...roleOpts, seed: (s, u) => putLegacy(s, u, opts) })
      : directOps(roleOpts);
    if (!early) putLegacy(env.store, env.users, opts);
    try { env.ops.restoreHandoff(env.users.mgr, env.users.a.id, {}); return { status: 200 }; } catch (err) { return { status: err.status, message: err.message, owner: env.store.get('clientProjects', 'p1').ownerId }; }
  };
  let base = null;
  for (const actorId of ['mgr', 'mgr2', 'adm', undefined]) {
    for (const early of [false, true]) {
      for (const mgrHasPath of [false, true]) {
        for (const caseOpts of [{ withCase: false }, { withCase: true }, { withCase: true, closedCase: true }]) {
          const got = outcome({ actorId, ...caseOpts }, { early, mgrHasPath });
          assert.equal(got.status, 403, JSON.stringify({ actorId, early, mgrHasPath, caseOpts }));
          assert.equal(got.owner, 'ub', '거절 시 담당은 그대로');
          base ??= got;
          assert.deepEqual(got, base, '작성자·권한·숨은 상담 유무가 새지 않음');
        }
      }
    }
  }
  for (const actorId of ['mgr', 'adm']) {
    for (const withCase of [false, true]) {
      const { store, users, ops } = directOps(noPathMgr);
      putLegacy(store, users, { actorId, withCase });
      assert.equal(ops.restoreHandoff(users.admin, users.a.id, {}).restoredTotal, withCase ? 2 : 1, '관리자는 모두 되돌린다');
      assert.equal(store.get('clientProjects', 'p1').ownerId, users.a.id);
    }
  }
});

test('R4 GA3+GA5+GA6: 작성자 ID 없는 PATH 답변은 직접 재배정 시점으로 귀속을 확정하고, 확정 못 하면 자동 집계에서 뺀다', () => {
  const { store, users, ops } = directOps({ pathItems: s => s.all(PATH_CASE_KINDS.cases).map(c => ({ ...c })) });
  store.put('users', 'uc', { id: 'uc', name: '씨', role: 'member', teamId: 't1', active: true });
  const A = users.a.id, B = users.b.id, C = 'uc';
  const T1 = '2026-12-07T01:00:00.000Z', T6 = '2026-12-07T03:00:00.000Z', T7 = '2026-12-07T04:00:00.000Z', T8 = '2026-12-07T04:30:00.000Z';
  const ids = ['r1-c-after', 'r2-a-before', 'r2-history-aca', 'r3-unknown', 'r4-a-kept', 'r6-history', 'r7-history-then-delegation', 'r8-stale-assigned'];
  store.put('memberHandoffs', 'h-r4', { id: 'h-r4', status: 'restored', fromUserId: A, toUserId: B, createdAt: T1, restoredAt: T6, moved: { pathCases: ids } });
  const put = (id, row, { delegated = true } = {}) => {
    store.put(PATH_CASE_KINDS.cases, id, { id, wants: id, status: 'answered', answeredAt: T7, lastReplyAt: T7, ...row });
    if (delegated) store.put('workspaceOwnershipLedger', 'pathCases:' + id, { key: 'pathCases:' + id, kind: 'pathCases', itemId: id, directOwnerIds: [], delegations: [{ handoffId: 'h-r4', rootOwnerId: A, currentHolderId: B, hops: ['h-r4'], status: 'restored', createdAt: T1, restoredAt: T6 }] });
  };
  // 1) 원복(03:00) → C 재배정(03:30) → C 답변(04:00)
  put('r1-c-after', { assigneeId: C, assignedAt: '2026-12-07T03:30:00.000Z', updatedAt: T7 });
  // 2) 이력 없이 마지막 assignedAt(04:30)만 남은 C 담당 상담의 04:00 답변: 「원복 → A 답변 → C 재배정」과
  //    「원복 → C 배정 → C 답변 → D→C 재변경」을 구분할 수 없으므로 원래 소유자 A로 추정하지 않고 자동 집계에서 뺀다(R5 GA4·GA8).
  put('r2-a-before', { assigneeId: C, assignedAt: T8, updatedAt: T8 });
  // 2') 00:30 A 최초 배정 → 01:00–03:00 A→B 위임 원복 → 04:00 A 답변 → 04:30 A→C → 05:00 C→A 이력이 남았으면
  //     다음 재배정의 직전 담당자(fromAssigneeId: A)로 확정한다(R5 GA3·GA7).
  put('r2-history-aca', { assigneeId: A, updatedAt: '2026-12-07T05:00:00.000Z', assignmentHistory: [
    { at: '2026-12-07T00:30:00.000Z', assigneeId: A },
    { at: T8, assigneeId: C, fromAssigneeId: A },
    { at: '2026-12-07T05:00:00.000Z', assigneeId: A, fromAssigneeId: C },
  ] });
  // 3) 원복 뒤 재배정 시각·이력 없이 C로 바뀐 상태의 답변 → 미확정
  put('r3-unknown', { assigneeId: C, updatedAt: T7 });
  // 4) 원복 뒤 A 유지 + 답변
  put('r4-a-kept', { assigneeId: A, updatedAt: T7 });
  // (이력) 명시적 재배정 이력이 있으면 그것으로 확정: A 답변 뒤 04:30에 A→C
  put('r6-history', { assigneeId: C, updatedAt: T8, assignmentHistory: [{ at: T8, assigneeId: C, fromAssigneeId: A }] });
  // 5) 위임 없는 상담: A 답변(04:00) 뒤 C 재배정 — updatedAt만 / assignedAt만 / 명시적 lastReplyBy
  put('r5-updated', { assigneeId: C, updatedAt: T8 }, { delegated: false });
  put('r5-assigned', { assigneeId: C, assignedAt: T8 }, { delegated: false });
  put('r5-explicit', { assigneeId: C, updatedAt: T8, lastReplyBy: A }, { delegated: false });
  // 배정·수정 시각이 모두 답변 이전으로 확인되고 그 뒤 변동 없음 → 지금 담당 C
  put('r5-stable', { assigneeId: C, assignedAt: '2026-12-07T00:10:00.000Z', updatedAt: T7 }, { delegated: false });
  // (R5 GA9) 위임·이력·assignedAt·updatedAt이 모두 없는 구형 상담 → 처리 시점 담당을 증명할 수 없어 자동 집계 제외
  put('r5-bare-legacy', { assigneeId: C }, { delegated: false });
  put('r5-bare-legacy-a', { assigneeId: A }, { delegated: false });
  // 수정 시각만 있고 배정 시각이 없는 상담도 배정 시점을 증명할 수 없어 제외
  put('r5-updated-only', { assigneeId: C, updatedAt: T7 }, { delegated: false });
  // 7) 00:30 A 최초 배정 이력 → 01:00–03:00 A→B 위임 중 02:00 작성자 ID 없이 답변 → 초기 배정 이력이 나중 위임을 덮어쓰지 않고 B
  put('r7-history-then-delegation', { assigneeId: A, answeredAt: '2026-12-07T02:00:00.000Z', lastReplyAt: '2026-12-07T02:00:00.000Z', updatedAt: T6, assignmentHistory: [{ at: '2026-12-07T00:30:00.000Z', assigneeId: A }] });
  // 8) 00:30 옛 assignedAt만 남은 채 원복(03:00) 뒤 재배정 시각 갱신 없이 C로 바뀐 상태의 04:00 답변 → 귀속 미확정
  put('r8-stale-assigned', { assigneeId: C, assignedAt: '2026-12-07T00:30:00.000Z', updatedAt: T7 });
  const titles = user => ops.dailyWrapup(user).doneItems.filter(i => i.kind === 'path').map(i => i.title).sort();
  assert.deepEqual(titles(store.get('users', C)), ['r1-c-after', 'r5-stable']);
  assert.deepEqual(titles(users.a), ['r2-history-aca', 'r4-a-kept', 'r5-explicit', 'r6-history']);
  assert.deepEqual(titles(users.b), ['r7-history-then-delegation']);
});

// ── 판 129 5차 검수(ws-overhaul-rel129-20261207-r5) GA2 · GA5 회귀 시험 ──
test('R5 GA2: 옛 원장 재생은 지금은 복귀했어도 이벤트 당시 유효했던 위임의 보유자를 직접 담당으로 편입하지 않는다', () => {
  const { store, users, ops } = directOps();
  for (const id of ['uc', 'ud']) store.put('users', id, { id, name: id, role: 'member', teamId: 't1', active: true });
  const A = users.a.id, C = 'uc', D = 'ud';
  const T1 = '2026-12-06T01:00:00.000Z', T1e = '2026-12-06T01:00:01.000Z', T2 = '2026-12-06T02:00:00.000Z', T3 = '2026-12-06T03:00:00.000Z';
  const ch = prev => ({ projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch1', previousOwnerIds: prev, backupWasAlreadyOwner: false }] });
  // [A, D] → T1 D→C 인계([A, C]) → T2 A→C 인계([C]) → T3 D 복귀([C, D])
  store.put('channels', 'ch1', { id: 'ch1', name: '채널', platform: 'youtube', active: true, ownerIds: [C, D] });
  store.put('memberHandoffs', 'hD', { id: 'hD', status: 'restored', fromUserId: D, toUserId: C, scopes: ['channels'], createdAt: T1, restoredAt: T3, moved: ch([A, D]) });
  store.put('memberHandoffs', 'hA', { id: 'hA', status: 'active', fromUserId: A, toUserId: C, scopes: ['channels'], createdAt: T2, moved: ch([A, C]) });
  store.put('memberAbsences', A, { userId: A, active: true, handoffId: 'hA', backupUserId: C, counts: { channels: 1 } });
  // 재생 기록(reconciledEventIds)이 없는 옛 원장
  store.put('workspaceOwnershipLedger', 'channels:ch1', { key: 'channels:ch1', kind: 'channels', itemId: 'ch1', directOwnerIds: [D], delegations: [
    { handoffId: 'hD', rootOwnerId: D, currentHolderId: C, hops: ['hD'], status: 'restored', createdAt: T1, restoredAt: T3 },
    { handoffId: 'hA', rootOwnerId: A, currentHolderId: C, hops: ['hA'], status: 'active', createdAt: T2 },
  ] });
  store.put('ownershipEvents', 'e1', { id: 'e1', channelId: 'ch1', afterOwnerIds: [A, C], effectiveAt: T1e, sequence: 1, reason: '부재 인계 (D → C)' });
  store.put('ownershipEvents', 'e2', { id: 'e2', channelId: 'ch1', afterOwnerIds: [C], effectiveAt: T2, sequence: 2, reason: '부재 인계 (A → C)' });
  store.put('ownershipEvents', 'e3', { id: 'e3', channelId: 'ch1', afterOwnerIds: [C, D], effectiveAt: T3, sequence: 3, reason: '부재 복귀 원복 (C → D)' });
  const res = ops.restoreHandoff(users.admin, A, { handoffId: 'hA' });
  assert.equal(res.restoredTotal, 1);
  const owners = store.get('channels', 'ch1').ownerIds;
  assert.deepEqual([...owners].sort(), [A, D].sort(), 'C가 직접 담당으로 남으면 안 됨: ' + JSON.stringify(owners));
  const ledger = store.get('workspaceOwnershipLedger', 'channels:ch1');
  assert.ok(!ledger.directOwnerIds.includes(C), JSON.stringify(ledger.directOwnerIds));
});

test('R5 GA5: 같은 밀리초의 공동 담당 추가와 중간 홉 인계는 이벤트 순번으로 가려 정상 위임을 만료시키지 않는다', () => {
  const { store, users, ops } = directOps();
  for (const id of ['uc', 'ud', 'ue']) store.put('users', id, { id, name: id, role: 'member', teamId: 't1', active: true });
  const A = users.a.id, B = users.b.id, C = 'uc', D = 'ud', E = 'ue';
  const T1 = '2026-12-06T01:00:00.000Z', T2 = '2026-12-06T02:00:00.000Z', T4 = '2026-12-06T04:00:00.000Z';
  const ch = prev => ({ projects: [], pathCases: [], companyWork: [], channels: [{ id: 'ch1', previousOwnerIds: prev, backupWasAlreadyOwner: false }] });
  store.put('channels', 'ch1', { id: 'ch1', name: '채널', platform: 'youtube', active: true, ownerIds: [D, E] });
  store.put('memberHandoffs', 'h1', { id: 'h1', status: 'active', fromUserId: A, toUserId: B, scopes: ['channels'], createdAt: T1, moved: ch([A]) });
  store.put('memberHandoffs', 'h2', { id: 'h2', status: 'active', fromUserId: B, toUserId: C, scopes: ['channels'], createdAt: T2, moved: ch([B, D]) });
  store.put('memberHandoffs', 'h4', { id: 'h4', status: 'active', fromUserId: C, toUserId: E, scopes: ['channels'], createdAt: T4, moved: ch([D, C]) });
  store.put('memberAbsences', A, { userId: A, active: true, handoffId: 'h1', backupUserId: B, counts: { channels: 1 } });
  // 재생 기록 없는 옛 원장: A→B→C→E 연쇄 위임
  store.put('workspaceOwnershipLedger', 'channels:ch1', { key: 'channels:ch1', kind: 'channels', itemId: 'ch1', directOwnerIds: [], delegations: [
    { handoffId: 'h1', rootOwnerId: A, currentHolderId: E, hops: ['h1', 'h2', 'h4'], status: 'active', createdAt: T1 },
  ] });
  // T2 같은 밀리초: D 공동 담당 추가([B, D], 순번 2) → B→C 인계([D, C], 순번 3)
  store.put('ownershipEvents', 'e2', { id: 'e2', channelId: 'ch1', afterOwnerIds: [B, D], effectiveAt: T2, sequence: 2, reason: '공동 담당 추가' });
  store.put('ownershipEvents', 'e3', { id: 'e3', channelId: 'ch1', afterOwnerIds: [D, C], effectiveAt: T2, sequence: 3, reason: '부재 인계 (B → C)' });
  store.put('ownershipEvents', 'e4', { id: 'e4', channelId: 'ch1', afterOwnerIds: [D, E], effectiveAt: T4, sequence: 4, reason: '부재 인계 (C → E)' });
  const res = ops.restoreHandoff(users.admin, A, { handoffId: 'h1' });
  assert.equal(res.restoredTotal, 1, '순번 2 이벤트 당시 보유자는 B이므로 위임이 만료되지 않아야 함');
  const owners = store.get('channels', 'ch1').ownerIds;
  assert.deepEqual([...owners].sort(), [A, D].sort(), JSON.stringify(owners));
});
