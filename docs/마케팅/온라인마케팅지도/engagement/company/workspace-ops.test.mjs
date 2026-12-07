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
