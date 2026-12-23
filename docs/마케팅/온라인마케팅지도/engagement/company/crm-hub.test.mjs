import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { createCompanyApp } from './server.mjs';
import { customerKeyFor, createCrmHubService } from './crm-hub.mjs';
import { recordWorkspaceOwner } from './workspace-owner.mjs';
import { createClientProjectsService } from './client-projects.mjs';

async function fixture(t, { mailFetch = null, extraResponses = [] } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'synk-crm-hub-'));
  let nowMs = Date.now();
  let nowIso = new Date(nowMs).toISOString();
  const isoShift = hours => new Date(nowMs + hours * 3600000).toISOString();
  const kstDayShift = days => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nowMs + days * 86400000));
  const reader = {
    configured: () => true,
    verify: async () => ({ connected: true, verifiedAt: nowIso }),
    async readPage() {
      return {
        items: [
          {
            responseId: 'resp-crm-001',
            email: 'owner@hanok-bakery.example.test',
            type: 'PULSE · 제작 협업·작품 이용·광고',
            message: '카페 신메뉴 숏폼 광고 제작 견적과 일정을 알고 싶습니다.',
            consent: '위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.',
            createdAt: isoShift(-50),
            submittedAt: isoShift(-50),
          },
          {
            responseId: 'resp-crm-002',
            email: 'student@ub-path.example.test',
            type: 'PATH · 유학·취업 연계',
            message: '한국 어학당 입학 및 비자 서류 상담 부탁드립니다.',
            consent: '위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.',
            createdAt: isoShift(-4),
            submittedAt: isoShift(-4),
          },
          ...extraResponses.map(row => ({
            consent: '위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.',
            ...row,
            createdAt: isoShift(row.hoursAgo ? -row.hoursAgo : -1),
            submittedAt: isoShift(row.hoursAgo ? -row.hoursAgo : -1),
          })),
        ],
        nextPageToken: null,
      };
    },
    responseState: async () => 'present',
  };

  const app = createCompanyApp({
    dataDir: root,
    port: 0,
    allowTestHost: true,
    schedule: false,
    clock: () => nowIso,
    websiteInquiryReader: reader,
    ...(mailFetch ? { pulseMailFetch: mailFetch } : {}),
  });
  const addr = await app.start();
  const base = 'http://127.0.0.1:' + addr.port;
  const team = { id: 'team-pulse', name: '마케팅팀', active: true, createdAt: nowIso };
  app.store.put('teams', team.id, team);

  const users = {};
  const tokens = {};
  const makeUser = (key, spec) => {
    const created = app.store.createUser(spec);
    if (spec.workspaceProfile) {
      app.store.put('users', created.id, { ...created, workspaceProfile: spec.workspaceProfile });
    }
    users[key] = app.store.get('users', created.id);
    tokens[key] = app.store.mint('session', created.id, { csrfToken: 'csrf-' + key }, 60);
  };

  makeUser('admin', { name: '관리자 유호', email: 'admin@synk.example.test', role: 'admin', teamId: team.id });
  makeUser('pulse', {
    name: '제작자 지민',
    email: 'jimin@synk.example.test',
    role: 'member',
    teamId: team.id,
    workspaceProfile: { version: 1, revision: 1, memberships: [{ company: 'PULSE', role: 'producer' }], duties: ['clients'] },
  });
  // 고객 화면은 열 수 있지만 이 고객들의 담당은 아닌 직원. 오프라인 학원(LAB) 교사였던 자리를 2026-12-16부터 ACADEMY(SHIFT) 강사로 둔다.
  makeUser('teacher', {
    name: '강사 소라',
    email: 'sora@synk.example.test',
    role: 'member',
    workspaceProfile: { version: 1, revision: 1, memberships: [{ company: 'SHIFT', role: 'instructor' }], duties: [] },
  });
  makeUser('viewer', { name: '열람자 민수', email: 'viewer@synk.example.test', role: 'viewer' });
  const teamB = { id: 'team-pulse-b', name: '마케팅 B팀', active: true, createdAt: nowIso };
  app.store.put('teams', teamB.id, teamB);
  makeUser('pulse2', {
    name: '제작자 하늘',
    email: 'haneul@synk.example.test',
    role: 'member',
    teamId: teamB.id,
    workspaceProfile: { version: 1, revision: 1, memberships: [{ company: 'PULSE', role: 'producer' }], duties: ['clients'] },
  });

  t.after(async () => {
    await app.stop();
    assert.equal(dirname(resolve(root)), resolve(tmpdir()));
    await rm(root, { recursive: true, force: true });
  });

  async function req(path, { body, user = 'admin', csrf = true, origin = app.origin } = {}) {
    const res = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(user ? { Cookie: 'synk_company_session=' + tokens[user] } : {}),
        ...(body === undefined ? {} : {
          ...(origin ? { Origin: origin } : {}),
          ...(csrf && user ? { 'X-CSRF-Token': 'csrf-' + user } : {}),
          'Content-Type': 'application/json',
        }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  }

  // 강한 식별자(email:/synk:)나 구 키로 현재 정규 고객 UUID(crm:<uuid>)를 찾는다(동기화 후 호출)
  const customerId = spec => {
    const legacy = typeof spec === 'string' ? spec : customerKeyFor(spec);
    const doc = app.store.get('crmIdentityIndex', legacy);
    return doc ? app.crmHub.resolveCustomerId(doc.customerId) : '';
  };
  const projectCustomerId = projectId => {
    const link = app.store.get('crmEntityLinks', 'project:' + projectId);
    return link ? app.crmHub.resolveCustomerId(link.customerId) : '';
  };

  // 쓰기는 정규 불변 키(crm:<uuid>)만 받는다: 구 형식 키(email: · synk: · proj: · inq:)를 화면이 받은 정규 키로 바꾼다(동기화 후 조회)
  const canon = rawKey => {
    app.crmHub.syncAllEntities();
    const key = String(rawKey || ''), lower = key.toLowerCase(), id = key.slice(key.indexOf(':') + 1);
    const viaLink = entityKey => {
      const link = app.store.get('crmEntityLinks', entityKey);
      return link ? app.crmHub.resolveCustomerId(link.customerId) : '';
    };
    const viaIndex = k => {
      const idx = app.store.get('crmIdentityIndex', k);
      return idx ? app.crmHub.resolveCustomerId(idx.customerId) : '';
    };
    if (lower.startsWith('crm:')) return app.crmHub.resolveCustomerId(lower);
    if (lower.startsWith('email:')) return viaIndex(lower) || key;
    if (lower.startsWith('synk:')) return viaIndex(lower) || viaLink('path:' + id) || key;
    if (lower.startsWith('proj:')) return viaLink('project:' + id) || key;
    if (lower.startsWith('inq:')) return viaLink('inquiry:' + id) || viaLink('path:' + id) || key;
    return key;
  };

  return { app, users, req, kstDayShift, customerId, projectCustomerId, canon, nowIso: () => nowIso, setClock: iso => { nowIso = iso; } };
}

test('통합 고객 360도 프로필 병합, 메모/브랜드킷 저장, 권한 격리를 검증한다', async t => {
  const f = await fixture(t);
  // 1) 문의 수집
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });
  const inqRes = await f.req('/api/website-inquiries');
  assert.equal(inqRes.status, 200);
  assert.equal(inqRes.data.items.length, 2);

  // 2) 같은 이메일로 PULSE 프로젝트 생성 (지민 담당)
  const createdProj = f.app.clientProjects.save(f.users.admin, {
    title: '한옥베이커리 겨울 신메뉴 숏폼',
    customerName: '한옥베이커리',
    contact: 'owner@hanok-bakery.example.test',
    ownerId: f.users.pulse.id,
    dueDate: f.kstDayShift(5),
    nextContactDate: f.kstDayShift(-1),
    summary: '크리스마스 시즌 숏폼 3편',
  });

  // 3) 관리자 통합 고객 목록: 같은 이메일의 문의 + 프로젝트가 한 사람으로 병합
  const listAdmin = await f.req('/api/crm/customers');
  assert.equal(listAdmin.status, 200);
  const bakeryKey = customerKeyFor({ email: 'owner@hanok-bakery.example.test' });
  const bakeryId = f.customerId({ email: 'owner@hanok-bakery.example.test' });
  assert.match(bakeryId, /^crm:[a-f0-9-]{36}$/, '정규 고객 키는 불변 crm:<uuid>여야 함');
  const bakery = listAdmin.data.items.find(row => row.key === bakeryId);
  assert.ok(bakery, '이메일 기준 고객이 병합되어야 함');
  assert.equal(bakery.counts.inquiries, 1);
  assert.equal(bakery.counts.projects, 1);
  assert.equal(bakery.journey.track, 'business');
  // 학생 여정은 LIFE 유학 상담부터 시작하고, 걷어 낸 「한국어 교육」 단계는 없다(2026-12-16 최종 검수 F1)
  const student = listAdmin.data.items.find(row => row.email === 'student@ub-path.example.test');
  assert.equal(student.journey.track, 'student');
  assert.deepEqual(student.journey.stages.map(stage => stage.id), ['path', 'settle']);
  assert.ok(bakery.waitingHours >= 48, '미답변 문의 경과 시간이 계산되어야 함');

  // 4) 일반 제작 담당자(pulse)는 자기 프로젝트 고객은 보지만 홈페이지 문의 원문은 절대 볼 수 없음
  const listPulse = await f.req('/api/crm/customers', { user: 'pulse' });
  assert.equal(listPulse.status, 200);
  const bakeryPulse = listPulse.data.items.find(row => row.key === bakeryId);
  assert.ok(bakeryPulse);
  assert.equal(bakeryPulse.counts.inquiries, 0, '일반 직원에게 관리자 전용 문의가 노출되면 안 됨');
  assert.equal(bakeryPulse.counts.projects, 1);
  assert.equal(listPulse.data.items.some(row => row.email === 'student@ub-path.example.test'), false, '권한 없는 학생 문의 비노출');

  // 5) 메모 & Brand Kit 저장 + https URL 검증 + viewer 차단
  const noteRes = await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(bakeryKey))}/notes`, {
    user: 'pulse',
    body: { text: '사장님이 따뜻한 우드 톤 영상을 선호하세요.', tags: ['단골후보', '카페'] },
  });
  assert.equal(noteRes.status, 201);
  assert.equal(noteRes.data.note.text, '사장님이 따뜻한 우드 톤 영상을 선호하세요.');

  const badBrand = await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(bakeryKey))}/brand-kit`, {
    user: 'pulse',
    body: { consented: true, brandName: '한옥베이커리', logoUrl: 'javascript:alert(1)' },
  });
  assert.equal(badBrand.status, 400);

  const okBrand = await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(bakeryKey))}/brand-kit`, {
    user: 'pulse',
    body: { consented: true, brandName: '한옥베이커리', logoUrl: 'https://cdn.example.test/logo.png', colors: ['#FED027', '#1C1B18'], mascotNote: '몽글 베이커' },
  });
  assert.equal(okBrand.status, 200);
  assert.equal(okBrand.data.brandKit.consented, true);
  assert.deepEqual(okBrand.data.brandKit.colors, ['#FED027', '#1C1B18']);

  // viewer는 쓰기 차단, CSRF 없는 요청도 차단
  const viewerWrite = await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(bakeryKey))}/notes`, { user: 'viewer', body: { text: '시도' } });
  assert.equal(viewerWrite.status, 403);
  const noCsrf = await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(bakeryKey))}/notes`, { user: 'pulse', csrf: false, body: { text: '시도' } });
  assert.equal(noCsrf.status, 403);

  // 상세 조회에 타임라인·메모·Brand Kit 반영
  const detail = await f.req(`/api/crm/customers/${encodeURIComponent(bakeryKey)}`, { user: 'admin' });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.customer.brandKit.brandName, '한옥베이커리');
  assert.ok(detail.data.customer.timeline.length >= 3);
  assert.ok(createdProj.project.id);
});

test('답장이 필요 없는 사전예약 대기 등록은 긴급 큐 · 지연 리마인더 · 고객 응답 대기에 오르지 않고, 메모가 있는 등록은 그대로 오른다', async t => {
  const f = await fixture(t, {
    extraResponses: [
      { responseId: 'resp-reserve-wait', hoursAgo: 72, email: 'wait@reserve.example.test', type: '출시 소식 문의', message: '[SYNK 사전예약]\n관심: 몽글 앱\n들어온 곳: ig-synkmn · 화면 언어 몽골어' },
      { responseId: 'resp-reserve-note', hoursAgo: 72, email: 'note@reserve.example.test', type: '출시 소식 문의', message: '[SYNK 사전예약]\n관심: SYNK WORLD\n들어온 곳: ig-synkmn · 화면 언어 몽골어\n궁금한 점: 언제 나와요?' },
    ],
  });
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });
  const rows = (await f.req('/api/website-inquiries')).data.items;
  const wait = rows.find(row => row.email === 'wait@reserve.example.test');
  const note = rows.find(row => row.email === 'note@reserve.example.test');
  assert.equal(wait.status, 'new');
  assert.equal(wait.registration.waitlistOnly, true, '시험 전제: 질문 없는 사전예약은 대기만');
  assert.equal(note.registration.waitlistOnly, false, '시험 전제: 궁금한 점을 적은 사전예약은 사람이 읽는다');

  const urgentIds = (await f.req('/api/crm/urgent-queue')).data.items.map(row => row.id);
  assert.equal(urgentIds.includes('crm-inq:' + wait.id), false, '대기만 사전예약은 긴급 큐에 오르지 않는다');
  assert.ok(urgentIds.includes('crm-inq:' + note.id), '메모가 있는 사전예약은 긴급 큐에 남는다');
  assert.ok(urgentIds.some(id => id.startsWith('crm-inq:') && id !== 'crm-inq:' + note.id), '일반 문의도 그대로 오른다');

  const reminderIds = (await f.req('/api/crm/reminders')).data.items.map(row => row.id);
  assert.equal(reminderIds.includes('inquiry-overdue:' + wait.id), false, '대기만 사전예약은 답변 지연 리마인더가 없다');
  assert.ok(reminderIds.includes('inquiry-overdue:' + note.id), '메모가 있는 사전예약은 72시간 지연 리마인더가 있다');

  const customers = (await f.req('/api/crm/customers')).data.items;
  const waitCustomer = customers.find(row => row.key === f.customerId({ email: 'wait@reserve.example.test' }));
  const noteCustomer = customers.find(row => row.key === f.customerId({ email: 'note@reserve.example.test' }));
  assert.ok(waitCustomer, '대기만 사전예약도 통합 고객에는 남는다');
  assert.equal(waitCustomer.waitingSince, null, '대기만 사전예약은 응답 대기로 세지 않는다');
  assert.equal(waitCustomer.counts.inquiries, 1);
  assert.ok(noteCustomer.waitingHours >= 72, '메모가 있는 사전예약은 응답 대기로 센다');

  await f.req('/api/website-inquiries/' + encodeURIComponent(wait.id), { body: { status: 'reviewing', replyDraft: wait.replyDraft || '', revision: wait.revision } });
  const moved = (await f.req('/api/website-inquiries')).data.items.find(row => row.id === wait.id);
  assert.equal(moved.status, 'reviewing', '시험 전제: 검토 중으로 옮겨졌다');
  assert.ok((await f.req('/api/crm/urgent-queue')).data.items.some(row => row.id === 'crm-inq:' + wait.id), '사람이 검토 중으로 옮긴 사전예약은 다시 일로 센다');
});

test('홈페이지 문의 직접 메일 발송(중계 꺼짐 vs 켜짐), 솔리오 거절, 원클릭 전환 및 멱등성을 검증한다', async t => {
  const f = await fixture(t);
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });
  const inquiries = (await f.req('/api/website-inquiries')).data.items;
  const bakeryInq = inquiries.find(item => item.email === 'owner@hanok-bakery.example.test');
  assert.ok(bakeryInq);

  // 1) 발송 확인(confirmSend) 누락 거절
  const missingConfirm = await f.req(`/api/website-inquiries/${encodeURIComponent(bakeryInq.id)}/send-reply`, {
    body: { subject: '답변드립니다', body: '안녕하세요', revision: bakeryInq.revision },
  });
  assert.equal(missingConfirm.status, 400);

  // 2) 메일 중계가 꺼져 있으면 relayOff: true + mailtoUrl 정직 반환, 상태 유지
  const relayOff = await f.req(`/api/website-inquiries/${encodeURIComponent(bakeryInq.id)}/send-reply`, {
    body: { confirmSend: true, subject: '한옥베이커리 문의 답변', body: '안녕하세요, SYNK입니다.', revision: bakeryInq.revision },
  });
  assert.equal(relayOff.status, 200);
  assert.equal(relayOff.data.ok, false);
  assert.equal(relayOff.data.relayOff, true);
  assert.ok(relayOff.data.mailtoUrl.startsWith('mailto:owner@hanok-bakery.example.test'));

  // 3) 일반 직원은 메일 발송/전환 불가 (403)
  const forbidden = await f.req(`/api/website-inquiries/${encodeURIComponent(bakeryInq.id)}/convert`, {
    user: 'pulse',
    body: { target: 'pulse_project' },
  });
  assert.equal(forbidden.status, 403);

  // 4) 원클릭 PULSE 프로젝트 전환 + 중복 호출 멱등성
  const conv1 = await f.req(`/api/website-inquiries/${encodeURIComponent(bakeryInq.id)}/convert`, {
    body: { target: 'pulse_project', title: '한옥베이커리 숏폼 제작', ownerId: f.users.pulse.id },
  });
  assert.equal(conv1.status, 200);
  assert.equal(conv1.data.alreadyConverted, false);
  assert.equal(conv1.data.convertedTo.target, 'pulse_project');

  const conv2 = await f.req(`/api/website-inquiries/${encodeURIComponent(bakeryInq.id)}/convert`, {
    body: { target: 'pulse_project', title: '중복 제목' },
  });
  assert.equal(conv2.status, 200);
  assert.equal(conv2.data.alreadyConverted, true);
  assert.equal(conv2.data.convertedTo.id, conv1.data.convertedTo.id);

  // 5) PATH 일정 전환도 독립적으로 동작
  const studentInq = inquiries.find(item => item.email === 'student@ub-path.example.test');
  const convPath = await f.req(`/api/website-inquiries/${encodeURIComponent(studentInq.id)}/convert`, {
    body: { target: 'path_work', title: '어학당 비자 초기 상담', dueDate: '2026-12-10' },
  });
  assert.equal(convPath.status, 200);
  assert.equal(convPath.data.convertedTo.target, 'path_work');

  // 6) 솔리오 피드백(이메일 없음)에 메일 발송 시도 시 400
  f.app.websiteInquiries.receiveSolio({
    account: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    requestId: '11111111-2222-4333-8444-555555555551',
    kind: 'bug',
    text: '저장 버튼이 가끔 느려요',
    appVersion: '1.4.0',
  });
  const afterSolio = (await f.req('/api/website-inquiries')).data.items;
  const solioRow = afterSolio.find(item => item.source === 'solio-app');
  assert.ok(solioRow);
  const solioSend = await f.req(`/api/website-inquiries/${encodeURIComponent(solioRow.id)}/send-reply`, {
    body: { confirmSend: true, subject: '안내', body: '확인했습니다' },
  });
  assert.equal(solioSend.status, 400);
});

test('방치/마감 다국어 리마인더, 긴급 큐, 성과 한 장 라운지 공유, 메신저 클립, AI 도우미를 검증한다', async t => {
  const f = await fixture(t);
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });

  // 다음 연락일이 지난 프로젝트 생성
  const proj = f.app.clientProjects.save(f.users.admin, {
    title: '모티프 카페 홍보영상',
    customerName: '모티프 사장님',
    contact: 'motif@example.test',
    ownerId: f.users.pulse.id,
    nextContactDate: f.kstDayShift(-1),
    summary: '매장 오픈 홍보',
  }).project;

  // 1) 리마인더 감지 & 다국어 초안 & 숨기기(snooze)
  const remAdmin = await f.req('/api/crm/reminders');
  assert.equal(remAdmin.status, 200);
  assert.ok(remAdmin.data.items.some(r => r.kind === 'inquiry_overdue'), '24시간 넘은 문의 리마인더 감지');
  const followRem = remAdmin.data.items.find(r => r.kind === 'pulse_followup_due');
  assert.ok(followRem, '연락 예정일 도래 리마인더 감지');
  assert.ok(followRem.drafts.ko && followRem.drafts.mn && followRem.drafts.en);

  const dismissRes = await f.req(`/api/crm/reminders/${encodeURIComponent(followRem.id)}/dismiss`, {
    user: 'pulse',
    body: { snoozeDays: 3 },
  });
  assert.equal(dismissRes.status, 200);
  const remAfter = await f.req('/api/crm/reminders', { user: 'pulse' });
  assert.equal(remAfter.data.items.some(r => r.id === followRem.id), false, 'snooze한 리마인더는 숨겨져야 함');

  // 2) 사무실 긴급 큐
  const urgent = await f.req('/api/crm/urgent-queue');
  assert.equal(urgent.status, 200);
  assert.ok(urgent.data.items.length >= 2);
  assert.equal(urgent.data.items[0].priority, 0, '24시간+ 지연 건이 0순위로 올라와야 함');

  // 3) 마케팅 성과 한 장 미리보기 & 고객 라운지(/pulse-app/) 발행
  const prevRes = await f.req(`/api/crm/projects/${proj.id}/performance-preview`, { user: 'pulse' });
  assert.equal(prevRes.status, 200);
  assert.equal(prevRes.data.project.id, proj.id);

  const shareRes = await f.req(`/api/crm/projects/${proj.id}/share-performance-report`, {
    user: 'pulse',
    body: {
      title: '모티프 오픈 1주차 성과',
      headline: '1주일 동안 조회 18,400회와 매장 문의 24건이 들어왔어요',
      periodDays: 7,
      views: 18400,
      reactions: 920,
      inquiries: 24,
      orders: 11,
      highlights: ['릴스 초반 3초 커피 추출 장면에서 저장 수가 높았어요'],
      nextActions: ['후속 메뉴 소개 숏폼에도 같은 오프닝 구성을 유지해요'],
    },
  });
  assert.equal(shareRes.status, 200);
  assert.equal(shareRes.data.ok, true);
  assert.equal(shareRes.data.share.views, 18400);

  // 4) 메신저 말풍선 원클릭 클립 (기존 contact/terms 보존 확인)
  const clipRes = await f.req('/api/crm/messenger-clip', {
    user: 'pulse',
    body: {
      targetType: 'project',
      targetId: proj.id,
      channelName: '제작실',
      authorName: '지민',
      messageText: '고객님이 배경음악 볼륨을 조금만 낮춰 달라고 하셨어요.',
    },
  });
  assert.equal(clipRes.status, 201);
  assert.match(clipRes.data.project.internalNotes, /메신저 클립/);
  assert.equal(clipRes.data.project.contact, 'motif@example.test', '기존 연락처가 보존되어야 함');

  // 5) 문맥형 AI 도우미 (polish, translate, summarize)
  const polish = await f.req('/api/crm/assist', {
    user: 'pulse',
    body: { mode: 'polish', lang: 'ko', tone: 'polite', text: '내일 오후 3시에 수정본 보내드릴게요' },
  });
  assert.equal(polish.status, 200);
  assert.match(polish.data.result, /안녕하세요/);

  const transMn = await f.req('/api/crm/assist', {
    user: 'pulse',
    body: { mode: 'translate', lang: 'mn', text: '서류가 모두 확인되었습니다.' },
  });
  assert.equal(transMn.status, 200);
  assert.equal(transMn.data.needsReview, true);

  const summary = await f.req('/api/crm/assist', {
    user: 'pulse',
    body: {
      mode: 'summarize',
      messages: [
        { author: '고객', text: '첫 시안 잘 봤습니다. 5초 장면 자막만 키워 주세요.' },
        { author: '담당자', text: '네, 내일 오전까지 반영해 드리겠습니다.' },
      ],
    },
  });
  assert.equal(summary.status, 200);
  assert.equal(summary.data.lines.length, 3);

  // 6) 권한 범위 밖 고객 프로필/메모/브랜드킷 직접 접근 차단 (가시성 격리)
  const studentKey = customerKeyFor({ email: 'student@ub-path.example.test' });
  const adminNote = await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(studentKey))}/notes`, {
    user: 'admin',
    body: { text: '관리자 전용 상담 메모' },
  });
  assert.equal(adminNote.status, 201);
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(studentKey)}`, { user: 'teacher' })).status, 404);
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(studentKey))}/notes`, { user: 'teacher', body: { text: '우회 쓰기' } })).status, 404);
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(studentKey))}/brand-kit`, { user: 'teacher', body: { consented: true, brandName: '변조' } })).status, 404);

  // 7) 프로젝트 내부 메모 2,950자 초과 시 기존 메모 절단 대신 400 거절
  const fullProj = f.app.clientProjects.save(f.users.admin, {
    title: '메모 가득 찬 프로젝트',
    customerName: '보존 고객',
    ownerId: f.users.pulse.id,
    internalNotes: '초기 합의사항 보존 텍스트 ' + '가'.repeat(2880),
  }).project;
  const clipOver = await f.req('/api/crm/messenger-clip', {
    user: 'pulse',
    body: { targetType: 'project', targetId: fullProj.id, messageText: '추가 클립 내용 '.repeat(12) },
  });
  assert.equal(clipOver.status, 400);
  assert.match(f.app.store.get('clientProjects', fullProj.id).internalNotes, /^초기 합의사항 보존 텍스트/);

  // 8) 메일 제목 CR/LF 주입 거절
  const inqs = (await f.req('/api/website-inquiries')).data.items;
  const crlfSend = await f.req(`/api/website-inquiries/${encodeURIComponent(inqs[0].id)}/send-reply`, {
    body: { confirmSend: true, subject: '제목\r\nBcc: attacker@evil.test', body: '본문', revision: inqs[0].revision },
  });
  assert.equal(crlfSend.status, 400);
});

test('메일 중계 켜짐 시 직접 발송 성공(상태 replied 및 replySentAt 기록)과 중계 실패(502)를 검증한다', async t => {
  const sentPayloads = [];
  let failSend = false;
  const mailFetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}'));
    if (body.op === 'ping') {
      return new Response(JSON.stringify({ status: 'ok', version: 1, remaining: 50 }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    sentPayloads.push(body);
    if (failSend) {
      return new Response(JSON.stringify({ ok: false, error: 'quota' }), { status: 500, headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify({ ok: true, status: 'sent', version: 1 }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const f = await fixture(t, { mailFetch });
  const relayUrl = 'https://script.google.com/macros/s/AKfycb123456789012345678901234/exec';
  assert.equal((await f.req('/api/settings/pulse-mail', { body: { relayUrl } })).status, 200);
  assert.equal((await f.req('/api/settings/pulse-mail/ping', { body: {} })).status, 200);
  assert.equal((await f.req('/api/settings/pulse-mail', { body: { enabled: true } })).status, 200);

  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });
  const inqs = (await f.req('/api/website-inquiries')).data.items;
  const bakery = inqs.find(i => i.email === 'owner@hanok-bakery.example.test');
  const student = inqs.find(i => i.email === 'student@ub-path.example.test');
  assert.ok(bakery && student);

  const okRes = await f.req(`/api/website-inquiries/${encodeURIComponent(bakery.id)}/send-reply`, {
    body: { confirmSend: true, subject: '견적 안내드립니다', body: '안녕하세요, 확인 후 답변드립니다.', revision: bakery.revision },
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.data.ok, true);
  assert.equal(sentPayloads.length, 1);
  assert.equal(sentPayloads[0].to, 'owner@hanok-bakery.example.test');

  const meta = (await f.req('/api/crm/inquiry-meta')).data.byId[bakery.id];
  assert.ok(meta?.replySentAt, 'replySentAt이 저장되어야 함');
  const updatedInq = (await f.req('/api/website-inquiries')).data.items.find(i => i.id === bakery.id);
  assert.equal(updatedInq.status, 'replied');

  // 중계 실패 시 502 반환
  failSend = true;
  const failRes = await f.req(`/api/website-inquiries/${encodeURIComponent(student.id)}/send-reply`, {
    body: { confirmSend: true, subject: '상담 안내', body: '서류 안내드립니다.', revision: student.revision },
  });
  assert.equal(failRes.status, 502);
});

test('문의 메일 보내기는 받는 분마다 한 줄로 서고, 보내는 쪽이 본 발송 기록이 그사이 바뀌었으면 보내기 전에 409로 거절한다(문의 답장 GD2)', async t => {
  const sentPayloads = [];
  let hold = null;
  const mailFetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}'));
    if (body.op === 'ping') {
      return new Response(JSON.stringify({ status: 'ok', version: 1, remaining: 50 }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    sentPayloads.push(body);
    if (hold) await hold;
    return new Response(JSON.stringify({ ok: true, status: 'sent', version: 1 }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  // 같은 분(빵집)이 문의를 하나 더 냈다
  const f = await fixture(t, { mailFetch, extraResponses: [{ responseId: 'resp-crm-901', email: 'Owner@Hanok-Bakery.example.test', type: 'PULSE · 제작 협업·작품 이용·광고', message: '견적서 파일도 함께 받을 수 있을까요?', hoursAgo: 2 }] });
  const relayUrl = 'https://script.google.com/macros/s/AKfycb123456789012345678901234/exec';
  assert.equal((await f.req('/api/settings/pulse-mail', { body: { relayUrl } })).status, 200);
  assert.equal((await f.req('/api/settings/pulse-mail/ping', { body: {} })).status, 200);
  assert.equal((await f.req('/api/settings/pulse-mail', { body: { enabled: true } })).status, 200);
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });
  const 목록 = async () => (await f.req('/api/website-inquiries')).data.items;
  const inqs = await 목록();
  const [a, b] = inqs.filter(i => i.email.toLowerCase() === 'owner@hanok-bakery.example.test').sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  assert.ok(a && b && a.id !== b.id, '같은 분의 문의 두 건');
  const 보내기 = (row, extra = {}) => f.req(`/api/website-inquiries/${encodeURIComponent(row.id)}/send-reply`, {
    body: { confirmSend: true, subject: '견적 안내드립니다', body: `안녕하세요, ${row.id.slice(0, 6)} 문의에 답변드립니다.`, revision: row.revision, ...extra },
  });

  // ① 담당자가 b로 먼저 직접 답장했다. 자동화가 b의 발송 기록을 「없음」으로 본 채 a로 보내면 메일을 내지 않고 409로 거절한다
  assert.equal((await 보내기(b)).status, 200);
  assert.equal(sentPayloads.length, 1);
  const 늦음 = await 보내기(a, { expectSent: { [a.id]: null, [b.id]: null } });
  assert.equal(늦음.status, 409);
  // 일반 오류 응답은 SYNK_로 시작하는 코드만 싣는다. 문의 답장이 이 코드로 「그사이 다른 답장이 나감」을 알아본다
  assert.equal(늦음.data?.code, 'SYNK_INQUIRY_SENT_MEANWHILE');
  assert.equal(sentPayloads.length, 1, '거절한 보내기는 메일을 내지 않는다');
  assert.equal((await 목록()).find(i => i.id === a.id).status, a.status, '거절한 문의의 상태는 그대로다');

  // ② 보내는 쪽이 본 기록이 지금과 같으면 보낸다
  const meta = (await f.req('/api/crm/inquiry-meta')).data.byId;
  const b때 = Date.parse(meta[b.id].replySentAt);
  assert.ok(Number.isFinite(b때));
  assert.equal((await 보내기(a, { expectSent: { [a.id]: null, [b.id]: b때 } })).status, 200);
  assert.equal(sentPayloads.length, 2);

  // ③ 꼴이 다른 확인 값은 보내지 않고 400이다(배열, 글 시각, 이상한 문의 id)
  const 지금a = (await 목록()).find(i => i.id === a.id);
  // 발송한 b를 「없음」으로 본 항목 뒤에 꼴이 틀린 항목이 있어도 409가 아니라 400이다. Date가 나타낼 수 없는 시각도 꼴이 틀린 값이다(11회차 GPT)
  for (const expectSent of [[], { [b.id]: String(b때) }, { '../x': null }, { [b.id]: null, '../x': null }, { [a.id]: 8640000000000001 }]) {
    const 틀림 = await 보내기(지금a, { expectSent });
    assert.equal(틀림.status, 400, JSON.stringify(expectSent));
    assert.equal(틀림.data?.code, 'SYNK_INQUIRY_BAD_EXPECT_SENT');
  }
  assert.equal(sentPayloads.length, 2);

  // ④ 같은 분께 두 보내기가 겹치면 뒤 보내기는 앞 보내기가 끝나기를 기다렸다가 바뀐 번호를 보고 409로 거절한다(줄이 없으면 둘 다 나간다)
  const 학생 = (await 목록()).find(i => i.email === 'student@ub-path.example.test');
  let 풀기;
  hold = new Promise(resolve => { 풀기 = resolve; });
  const 앞 = 보내기(학생, { body: '안녕하세요, 서류 안내드립니다.' });
  const 뒤 = 보내기(학생, { body: '안녕하세요, 다른 안내드립니다.' });
  try {
    for (let i = 0; i < 50 && sentPayloads.length < 3; i++) await new Promise(r => setTimeout(r, 10));
    assert.equal(sentPayloads.length, 3, '앞 보내기가 중계에 닿았다');
    await new Promise(r => setTimeout(r, 30));
    assert.equal(sentPayloads.length, 3, '뒤 보내기는 줄에서 기다린다');
  } finally {
    // 단정이 깨져도 붙잡은 중계를 풀어 서버가 닫히게 한다(시험이 멈추지 않고 실패로 끝난다)
    풀기();
    hold = null;
  }
  const [앞답, 뒤답] = await Promise.all([앞, 뒤]);
  assert.equal(앞답.status, 200);
  assert.equal(뒤답.status, 409);
  assert.equal(sentPayloads.length, 3, '같은 분께 한 통만 나갔다');
});

test('보내는 쪽이 마지막으로 읽은 뒤 같은 분의 새 문의가 들어오면 확인 값에 없는 문의로 보고 보내기 전에 409로 돌려보낸다. 사람이 그 새 문의로 먼저 답했으면 그사이 발송이다(13회차 GPT)', async t => {
  const sentPayloads = [];
  const mailFetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}'));
    if (body.op === 'ping') {
      return new Response(JSON.stringify({ status: 'ok', version: 1, remaining: 50 }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    sentPayloads.push(body);
    return new Response(JSON.stringify({ ok: true, status: 'sent', version: 1 }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  // 시험 도중 같은 분의 문의를 하나 더 받으려고 받을 목록을 쥐고 있다(읽을 때마다 이 목록을 다시 본다)
  const 더받을 = [];
  const f = await fixture(t, { mailFetch, extraResponses: 더받을 });
  const relayUrl = 'https://script.google.com/macros/s/AKfycb123456789012345678901234/exec';
  assert.equal((await f.req('/api/settings/pulse-mail', { body: { relayUrl } })).status, 200);
  assert.equal((await f.req('/api/settings/pulse-mail/ping', { body: {} })).status, 200);
  assert.equal((await f.req('/api/settings/pulse-mail', { body: { enabled: true } })).status, 200);
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });
  const 목록 = async () => (await f.req('/api/website-inquiries')).data.items;
  const 빵집 = i => i.email.toLowerCase() === 'owner@hanok-bakery.example.test';
  const 처음 = (await 목록()).filter(빵집);
  assert.equal(처음.length, 1, '처음에는 같은 분의 문의가 하나다');
  const [a] = 처음;
  const 보내기 = (row, extra = {}) => f.req(`/api/website-inquiries/${encodeURIComponent(row.id)}/send-reply`, {
    body: { confirmSend: true, subject: '견적 안내드립니다', body: '안녕하세요, 문의에 답변드립니다.', revision: row.revision, ...extra },
  });
  // 자동 답장은 a 하나만 읽었다
  const 본기록 = { [a.id]: null };
  // 그 뒤 같은 분(주소의 대소문자만 다름)의 새 문의가 들어왔다
  더받을.push({ responseId: 'resp-crm-a1new', email: 'OWNER@Hanok-Bakery.example.test', type: 'PULSE · 제작 협업·작품 이용·광고', message: '촬영 날짜도 함께 여쭙니다.', hoursAgo: 1 });
  await f.req('/api/website-inquiries/collect', { body: {} });
  const b = (await 목록()).find(i => 빵집(i) && i.id !== a.id);
  assert.ok(b, '같은 분의 새 문의');
  // ① 아무도 답하지 않은 새 문의: 다시 읽어 함께 답하게 409(문의가 바뀜)다
  const 새문의 = await 보내기(a, { expectSent: 본기록 });
  assert.equal(새문의.status, 409);
  assert.equal(새문의.data?.code, 'SYNK_INQUIRY_ROWS_CHANGED');
  assert.equal(sentPayloads.length, 0);
  // ② 담당자가 새 문의(b)로 먼저 직접 답했다(확인 값 없는 화면 보내기는 그대로 나간다): 자동 답장은 그사이 발송(409)이다
  assert.equal((await 보내기(b)).status, 200);
  assert.equal(sentPayloads.length, 1);
  const 늦음 = await 보내기(a, { expectSent: 본기록 });
  assert.equal(늦음.status, 409);
  assert.equal(늦음.data?.code, 'SYNK_INQUIRY_SENT_MEANWHILE');
  assert.equal(sentPayloads.length, 1, '거절한 보내기는 메일을 내지 않는다');
  // ③ 새 문의의 기록을 읽을 수 없으면 보내지 않는다
  const 옛meta = f.app.store.get('crmInquiryMeta', b.id);
  f.app.store.put('crmInquiryMeta', b.id, { ...(옛meta || { id: b.id }), replySentAt: 'invalid-date' });
  const 못읽음 = await 보내기(a, { expectSent: 본기록 });
  assert.equal(못읽음.status, 409);
  assert.equal(못읽음.data?.code, 'SYNK_INQUIRY_SENT_UNREADABLE');
  f.app.store.put('crmInquiryMeta', b.id, 옛meta);
  // ④ 새 문의와 그 발송 기록까지 읽고 보내면 나간다
  const b때 = Date.parse((await f.req('/api/crm/inquiry-meta')).data.byId[b.id].replySentAt);
  assert.ok(Number.isFinite(b때));
  assert.equal((await 보내기(a, { expectSent: { [a.id]: null, [b.id]: b때 } })).status, 200);
  assert.equal(sentPayloads.length, 2);
});

test('같은 분의 다른 문의끼리도 한 줄이라 자동 답장과 담당자 직접 보내기 가운데 어느 쪽이 먼저 서도 한 통만 나가고, 줄을 기다린 사이 주소가 지워진 문의는 바뀜(409)으로 돌려보낸다(문의 답장 11회차 GPT)', async t => {
  const sentPayloads = [];
  let hold = null;
  const mailFetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}'));
    if (body.op === 'ping') {
      return new Response(JSON.stringify({ status: 'ok', version: 1, remaining: 50 }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    sentPayloads.push(body);
    if (hold) await hold;
    return new Response(JSON.stringify({ ok: true, status: 'sent', version: 1 }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const 같은분 = 'twin@pair-studio.example.test';
  // 둘째 문의는 주소의 대소문자만 다르게 적었다. 받는 분의 줄은 정규화한 주소라 같은 줄이다(11회차 카본 A)
  const 문의 = (n, message, hoursAgo, email = 같은분) => ({ responseId: `resp-crm-91${n}`, email, type: 'PULSE · 제작 협업·작품 이용·광고', message, hoursAgo });
  const f = await fixture(t, {
    mailFetch,
    extraResponses: [
      문의(1, '짧은 광고 영상 견적이 궁금합니다.', 7),
      문의(2, '촬영 일정도 함께 여쭙니다.', 6, 'Twin@Pair-Studio.example.test'),
      문의(3, '자막 언어도 고를 수 있나요?', 5),
      문의(4, '납품 파일 형식도 알려 주세요.', 4),
    ],
  });
  const relayUrl = 'https://script.google.com/macros/s/AKfycb123456789012345678901234/exec';
  assert.equal((await f.req('/api/settings/pulse-mail', { body: { relayUrl } })).status, 200);
  assert.equal((await f.req('/api/settings/pulse-mail/ping', { body: {} })).status, 200);
  assert.equal((await f.req('/api/settings/pulse-mail', { body: { enabled: true } })).status, 200);
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });
  const 목록 = async () => (await f.req('/api/website-inquiries')).data.items;
  const [p, q, r, s] = (await 목록()).filter(i => i.email.toLowerCase() === 같은분).sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  assert.notEqual(q.email, 같은분, '둘째 문의는 대소문자가 다른 주소다');
  assert.ok(p && q && r && s, '같은 분의 문의 네 건');
  const 보내기 = (row, extra = {}) => f.req(`/api/website-inquiries/${encodeURIComponent(row.id)}/send-reply`, {
    body: { confirmSend: true, subject: '답변드립니다', body: `안녕하세요, ${row.id.slice(0, 6)} 문의에 답변드립니다.`, revision: row.revision, ...extra },
  });
  const 그분기록 = async () => {
    const byId = (await f.req('/api/crm/inquiry-meta')).data.byId;
    return Object.fromEntries([p, q, r, s].map(i => [i.id, byId[i.id]?.replySentAt ? Date.parse(byId[i.id].replySentAt) : null]));
  };
  // 서버가 문의를 몇 번 읽었는지 센다. 보내기는 첫 읽기 바로 뒤 같은 흐름에서 받는 분의 줄에 선다
  const 원래get = f.app.websiteInquiries.get;
  const 읽음 = new Map();
  let 바꿔읽기 = null;
  f.app.websiteInquiries.get = (user, id, ...rest) => {
    const got = 원래get(user, id, ...rest);
    읽음.set(id, (읽음.get(id) || 0) + 1);
    return 바꿔읽기 ? 바꿔읽기(id, got, 읽음.get(id)) : got;
  };
  t.after(() => { f.app.websiteInquiries.get = 원래get; });
  const 기다리기 = async (조건, 글) => {
    for (let i = 0; i < 300 && !조건(); i++) await new Promise(res => setTimeout(res, 10));
    assert.ok(조건(), 글);
  };

  // ① 자동 답장(p, 발송 기록 확인 값을 줌)이 중계에 닿은 사이 담당자가 같은 분의 다른 문의(q)로 확인 값 없이 직접 보낸다.
  // 문의마다 따로 줄을 서면 q가 바로 나가고, 같은 줄이어도 앞 보내기를 세지 않으면 줄에서 나온 q가 그대로 나간다
  let 풀기;
  hold = new Promise(res => { 풀기 = res; });
  const 자동 = 보내기(p, { expectSent: await 그분기록() });
  let 직접 = null;
  try {
    await 기다리기(() => sentPayloads.length === 1, '자동 답장이 중계에 닿았다');
    읽음.delete(q.id);
    직접 = 보내기(q);
    await 기다리기(() => (읽음.get(q.id) || 0) >= 1, '담당자 보내기가 줄에 섰다');
    assert.equal(sentPayloads.length, 1, '담당자 보내기는 같은 분의 줄에서 기다린다');
  } finally {
    // 단정이 깨져도 붙잡은 중계를 풀어 서버가 닫히게 한다(시험이 멈추지 않고 실패로 끝난다)
    풀기();
    hold = null;
  }
  const [자동답, 직접답] = await Promise.all([자동, 직접]);
  assert.equal(자동답.status, 200);
  assert.equal(직접답.status, 409);
  assert.equal(직접답.data?.code, 'SYNK_INQUIRY_SENT_MEANWHILE');
  assert.equal(sentPayloads.length, 1, '같은 분께 한 통만 나갔다');

  // ② 반대 순서: 담당자가 q로 먼저 직접 보내 중계에 닿은 사이, 자동 답장(r)이 그 전에 읽은 발송 기록을 들고 줄에 선다
  const 앞기록 = await 그분기록();
  const 지금q = (await 목록()).find(i => i.id === q.id);
  hold = new Promise(res => { 풀기 = res; });
  const 직접2 = 보내기(지금q);
  let 자동2 = null;
  try {
    await 기다리기(() => sentPayloads.length === 2, '담당자 보내기가 중계에 닿았다');
    읽음.delete(r.id);
    자동2 = 보내기(r, { expectSent: 앞기록 });
    await 기다리기(() => (읽음.get(r.id) || 0) >= 1, '자동 답장이 줄에 섰다');
  } finally {
    풀기();
    hold = null;
  }
  const [직접2답, 자동2답] = await Promise.all([직접2, 자동2]);
  assert.equal(직접2답.status, 200);
  assert.equal(자동2답.status, 409);
  assert.equal(자동2답.data?.code, 'SYNK_INQUIRY_SENT_MEANWHILE');
  assert.equal(sentPayloads.length, 2, '같은 분께 한 통만 더 나갔다');

  // ③ 줄이 비면 다음 보내기는 평소대로 새 발송 기록을 보고 나간다(앞 줄에서 센 수가 남지 않는다)
  assert.equal((await 보내기((await 목록()).find(i => i.id === r.id), { expectSent: await 그분기록() })).status, 200);
  assert.equal(sentPayloads.length, 3);

  // ④ 줄을 기다린 사이(첫 읽기 뒤) 바뀐 문의는 「보낼 주소 없음」(400)도, 바뀐 주소로의 발송도 아닌 「바뀜」(409)이다. 주소만 지워짐, 주소만 다른 분으로 바뀜,
  // 번호만 바뀜을 따로 보고(한 번에 둘을 바꾸면 한쪽 확인을 지워도 다른 쪽이 409를 내 시험이 통과한다), 번호를 주지 않는 보내기(화면의 직접 보내기)도 본다.
  // 앞 보내기가 모두 끝나 줄이 빈 뒤라 그사이 발송 거절(relayedWhileWaiting)이 섞이지 않는다(12회차 GPT · 카본)
  const 넷째기록 = await 그분기록();
  const 다른분 = 'someone-else@other-studio.example.test';
  for (const [글, 바꿈, 번호줌] of [
    ['주소만 지워짐', item => ({ ...item, email: '' }), true],
    ['주소만 다른 분으로', item => ({ ...item, email: 다른분 }), true],
    ['번호만 바뀜', item => ({ ...item, revision: item.revision + 1 }), true],
    ['번호 없이 주소만 지워짐', item => ({ ...item, email: '' }), false],
    ['번호 없이 주소만 다른 분으로', item => ({ ...item, email: 다른분 }), false],
    // 번호를 주지 않는 보내기도 첫 읽기의 번호를 쥐고 줄 안에서 견준다(13회차 GPT)
    ['번호 없이 번호만 바뀜', item => ({ ...item, revision: item.revision + 1 }), false],
  ]) {
    읽음.delete(s.id);
    바꿔읽기 = (id, got, n) => {
      if (id !== s.id || n < 2) return got;
      const item = got?.item || got;
      const 바뀐 = 바꿈(item);
      return got?.item ? { ...got, item: 바뀐 } : 바뀐;
    };
    const 바뀜 = await 보내기(s, 번호줌 ? { expectSent: 넷째기록 } : { expectSent: 넷째기록, revision: undefined });
    바꿔읽기 = null;
    assert.equal(바뀜.status, 409, 글);
    assert.equal(sentPayloads.length, 3, 글);
  }
});

test('브랜드 킷 동의 강제/철회 정리, 100건 초과 메모 보존, 시안 고객응답/납품 리마인더 제외, 이메일 추출 및 성과 빈 기간 기본값을 검증한다', async t => {
  const f = await fixture(t);
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });

  // 접두 라벨/구분자가 붙은 연락처에서도 동일 이메일로 병합
  const proj = f.app.clientProjects.save(f.users.admin, {
    title: '베이커리 리뉴얼',
    customerName: '한옥베이커리',
    contact: '이메일:owner@hanok-bakery.example.test/010-9999-8888',
    ownerId: f.users.pulse.id,
  }).project;
  const bakeryKey = customerKeyFor({ email: 'owner@hanok-bakery.example.test' });
  const detail0 = await f.req(`/api/crm/customers/${encodeURIComponent(bakeryKey)}`, { user: 'admin' });
  assert.equal(detail0.status, 200);
  assert.ok(detail0.data.customer.counts.projects >= 1, '접두/구분자 포함 연락처도 이메일 키로 병합되어야 함');

  // 미동의 상태에서 브랜드 자산 저장 시도 → 400 거절
  const deniedBrand = await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(bakeryKey))}/brand-kit`, {
    user: 'pulse',
    body: { consented: false, brandName: '미동의브랜드', logoUrl: 'https://cdn.example.test/x.png', colors: ['#112233'] },
  });
  assert.equal(deniedBrand.status, 400);

  // 동의 후 저장 → 철회(consented: false) 시 브랜드 자산이 비워짐
  const grantedBrand = await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(bakeryKey))}/brand-kit`, {
    user: 'pulse',
    body: { consented: true, brandName: '한옥베이커리', logoUrl: 'https://cdn.example.test/ok.png', colors: ['#FED027'], mascotNote: '호빵이', toneNote: '따뜻하게' },
  });
  assert.equal(grantedBrand.status, 200);
  const revokedBrand = await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(bakeryKey))}/brand-kit`, {
    user: 'pulse',
    body: { consented: false, brandName: '남기면안됨', logoUrl: 'https://cdn.example.test/ok.png', colors: ['#FED027'] },
  });
  assert.equal(revokedBrand.status, 200);
  assert.equal(revokedBrand.data.brandKit.consented, false);
  assert.equal(revokedBrand.data.brandKit.logoUrl, '');
  assert.deepEqual(revokedBrand.data.brandKit.colors, []);
  assert.equal(revokedBrand.data.brandKit.brandName, '');

  // 105건 메모 저장 시 초기 메모가 절단되지 않고 모두 보존
  for (let i = 1; i <= 105; i++) {
    const r = await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(bakeryKey))}/notes`, { user: 'pulse', body: { text: `메모번호-${i}` } });
    assert.equal(r.status, 201);
  }
  const storedProfile = f.app.store.get('crmCustomerProfiles', f.customerId(bakeryKey));
  assert.equal(storedProfile.notes.length, 105);
  assert.equal(storedProfile.notes[0].text, '메모번호-105', '최신 메모가 맨 앞에 있어야 함');
  assert.equal(storedProfile.notes.at(-1).text, '메모번호-1', '오래된 메모가 유실되면 안 됨');

  // 시안 업로드 후 96시간 경과했더라도 고객이 이미 메시지를 보냈거나 납품 완료(delivered)면 pulse_preview_idle 리마인더 제외
  const repliedProj = f.app.clientProjects.save(f.users.admin, {
    title: '고객응답 완료 프로젝트',
    customerName: '응답고객',
    ownerId: f.users.pulse.id,
  }).project;
  const deliveredProj = f.app.clientProjects.save(f.users.admin, {
    title: '납품완료 프로젝트',
    customerName: '납품고객',
    ownerId: f.users.pulse.id,
  }).project;
  const oldPreviewAt = new Date(Date.now() - 96 * 3600000).toISOString();
  const afterCustomerAt = new Date(Date.now() - 80 * 3600000).toISOString();
  const rDoc = f.app.store.get('clientProjects', repliedProj.id);
  f.app.store.put('clientProjects', repliedProj.id, {
    ...rDoc,
    versions: [{ id: 'v-replied', kind: 'preview', label: '1차 시안', createdAt: oldPreviewAt, approvedAt: null }],
    messages: [{ id: 'm-cust', author: 'customer', visibility: 'customer', text: '3초 자막 수정 부탁해요', at: afterCustomerAt, resolved: false }],
  });
  const dDoc = f.app.store.get('clientProjects', deliveredProj.id);
  f.app.store.put('clientProjects', deliveredProj.id, {
    ...dDoc,
    stage: 'delivered',
    versions: [{ id: 'v-deliv', kind: 'preview', label: '1차 시안', createdAt: oldPreviewAt, approvedAt: null }],
  });
  const idleProj = f.app.clientProjects.save(f.users.admin, {
    title: '무응답 시안 프로젝트',
    customerName: '무응답고객',
    ownerId: f.users.pulse.id,
  }).project;
  const iDoc = f.app.store.get('clientProjects', idleProj.id);
  f.app.store.put('clientProjects', idleProj.id, {
    ...iDoc,
    versions: [{ id: 'v-idle', kind: 'preview', label: '1차 시안', createdAt: oldPreviewAt, approvedAt: null }],
  });
  const remItems = (await f.req('/api/crm/reminders', { user: 'pulse' })).data.items;
  assert.equal(remItems.some(r => r.projectId === idleProj.id && r.kind === 'pulse_preview_idle'), true, '무응답 시안 대조군은 리마인더가 생성되어야 함');
  assert.equal(remItems.some(r => r.projectId === repliedProj.id), false, '고객이 이미 응답한 시안은 무응답 독촉 제외');
  assert.equal(remItems.some(r => r.projectId === deliveredProj.id), false, '이미 납품된 프로젝트는 무응답 독촉 제외');

  // 성과 공유에서 periodDays 빈 문자열은 1일이 아닌 기본값 14일 적용, Infinity는 0 처리
  const shareEmpty = await f.req(`/api/crm/projects/${proj.id}/share-performance-report`, {
    user: 'pulse',
    body: { title: '빈 기간 성과', periodDays: '', views: Infinity, reactions: 12 },
  });
  assert.equal(shareEmpty.status, 200);
  assert.equal(shareEmpty.data.share.periodDays, 14);
  assert.equal(shareEmpty.data.share.views, 0);
  assert.equal(shareEmpty.data.share.reactions, 12);

  // 관리자 전용 문의 고객 메모는 나중에 동일 이메일 프로젝트가 생겨도 비관리자 PULSE 직원에게 노출되지 않아야 함
  const studentKey = customerKeyFor({ email: 'student@ub-path.example.test' });
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(studentKey))}/notes`, { user: 'admin', body: { text: '관리자 비밀 문의 메모' } })).status, 201);
  f.app.clientProjects.save(f.users.admin, {
    title: '나중에 연결된 프로젝트',
    customerName: '학생고객',
    contact: 'student@ub-path.example.test',
    ownerId: f.users.pulse.id,
  });
  const pulseView = await f.req(`/api/crm/customers/${encodeURIComponent(studentKey)}`, { user: 'pulse' });
  assert.equal(pulseView.status, 200);
  assert.equal(pulseView.data.customer.notes.some(n => n.text.includes('관리자 비밀 문의 메모')), false, '문의 전용 관리자 메모는 비관리자에게 숨겨져야 함');

  // 이메일 없이 만든 프로젝트에 메모·브랜드킷을 저장한 뒤 이메일을 추가해도 프로필이 승계 병합되어야 함
  const noMailProj = f.app.clientProjects.save(f.users.admin, {
    title: '무이메일 프로젝트',
    customerName: '초기상호',
    ownerId: f.users.pulse.id,
  }).project;
  const projKey = customerKeyFor({ projectId: noMailProj.id });
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(projKey))}/notes`, { user: 'pulse', body: { text: '이메일 추가 전 메모' } })).status, 201);
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(projKey))}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: '초기브랜드' } })).status, 200);
  const noMailDoc = f.app.store.get('clientProjects', noMailProj.id);
  f.app.store.put('clientProjects', noMailProj.id, { ...noMailDoc, contact: 'later@brand.example.test' });
  const newMailKey = customerKeyFor({ email: 'later@brand.example.test' });
  const migrated = await f.req(`/api/crm/customers/${encodeURIComponent(newMailKey)}`, { user: 'pulse' });
  assert.equal(migrated.status, 200);
  assert.equal(migrated.data.customer.notes.some(n => n.text === '이메일 추가 전 메모'), true, '이메일 추가 후 기존 proj:<id> 메모가 승계되어야 함');
  assert.equal(migrated.data.customer.brandKit.brandName, '초기브랜드', '이메일 추가 후 기존 브랜드 킷이 승계되어야 함');
  // 이전 proj:<id> 키로 열어도 404 대신 승계된 고객 프로필을 반환해야 함
  const oldKeyView = await f.req(`/api/crm/customers/${encodeURIComponent(projKey)}`, { user: 'pulse' });
  assert.equal(oldKeyView.status, 200);
  assert.equal(oldKeyView.data.customer.key, migrated.data.customer.key);
  assert.equal(migrated.data.customer.key, f.projectCustomerId(noMailProj.id), '이메일을 추가해도 불변 고객 UUID가 유지되어야 함');
  // 이메일 추가 후 메모 저장 시 링크가 기록되고, 이후 이메일 오타를 수정해도 기존 프로필이 이어져야 함
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(newMailKey))}/notes`, { user: 'pulse', body: { text: '이메일 정정 전 메모' } })).status, 201);
  f.app.store.put('clientProjects', noMailProj.id, { ...f.app.store.get('clientProjects', noMailProj.id), contact: 'fixed@brand.example.test' });
  const fixedMailKey = customerKeyFor({ email: 'fixed@brand.example.test' });
  const afterFix = await f.req(`/api/crm/customers/${encodeURIComponent(fixedMailKey)}`, { user: 'pulse' });
  assert.equal(afterFix.status, 200);
  assert.equal(afterFix.data.customer.notes.some(n => n.text === '이메일 정정 전 메모'), true, '이메일 오타 정정 후에도 기존 메모가 승계되어야 함');
  assert.equal(afterFix.data.customer.brandKit.brandName, '초기브랜드', '이메일 오타 정정 후에도 브랜드 킷이 승계되어야 함');

  // 실명이 없는 문의에 브랜드 킷을 저장하면 대표 이름이 이메일 앞자리('owner') 대신 브랜드명으로 표시되어야 함 (A2)
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(bakeryKey))}/brand-kit`, {
    user: 'admin',
    body: { consented: true, brandName: '한옥베이커리' },
  })).status, 200);
  const bakeryAfterKit = await f.req(`/api/crm/customers/${encodeURIComponent(bakeryKey)}`, { user: 'admin' });
  assert.equal(bakeryAfterKit.status, 200);
  assert.equal(bakeryAfterKit.data.customer.displayName, '한옥베이커리', '브랜드 킷 저장 후 고객 대표 이름이 이메일 로컬파트로 망가지면 안 됨');

  // 설계검토 P1-a: 프로젝트 연락처가 관리자 전용 문의 고객 이메일에서 다른 이메일로 바뀔 때, 비관리자가 새 이메일에 메모를 써도 기존 문의 고객 프로필이 병합·삭제되면 안 됨
  const linkedToStudent = f.app.clientProjects.save(f.users.admin, {
    title: '연락처 변경 프로젝트',
    customerName: '변경고객',
    contact: 'student@ub-path.example.test',
    ownerId: f.users.pulse.id,
  }).project;
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(studentKey))}/notes`, { user: 'pulse', body: { text: '변경 전 프로젝트 메모' } })).status, 201);
  f.app.store.put('clientProjects', linkedToStudent.id, { ...f.app.store.get('clientProjects', linkedToStudent.id), contact: 'newcontact@other.example.test' });
  const newOtherKey = customerKeyFor({ email: 'newcontact@other.example.test' });
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(newOtherKey))}/notes`, { user: 'pulse', body: { text: '새 담당자 메모' } })).status, 201);
  const studentStillIntact = await f.req(`/api/crm/customers/${encodeURIComponent(studentKey)}`, { user: 'admin' });
  assert.equal(studentStillIntact.status, 200);
  assert.equal(studentStillIntact.data.customer.notes.some(n => n.text.includes('관리자 비밀 문의 메모')), true, '타 고객 프로필이 비관리자 저장으로 삭제되면 안 됨');

  // 설계검토 P1-b: 브랜드 킷 동의 철회(withdrawnAt 묘비) 후 남아 있는 과거 proj:<id> 동의 키트가 부활하면 안 됨
  const p2 = f.app.clientProjects.save(f.users.admin, { title: '묘비 검증 프로젝트', customerName: '묘비고객', ownerId: f.users.pulse.id }).project;
  const p2Key = customerKeyFor({ projectId: p2.id });
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(p2Key))}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: '구브랜드' } })).status, 200);
  f.app.store.put('clientProjects', p2.id, { ...f.app.store.get('clientProjects', p2.id), contact: 'tomb@brand.example.test' });
  const tombKey = customerKeyFor({ email: 'tomb@brand.example.test' });
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(tombKey))}/brand-kit`, { user: 'pulse', body: { consented: false } })).status, 200);
  const tombCustomerId = f.projectCustomerId(p2.id);
  const afterTomb = await f.req(`/api/crm/customers/${encodeURIComponent(tombKey)}`, { user: 'admin' });
  assert.equal(afterTomb.data.customer.key, tombCustomerId);
  assert.equal(afterTomb.data.customer.brandKit.consented, false, '동의 철회 묘비가 있는 경우 구 proj 브랜드 킷이 부활하면 안 됨');

  // 설계검토 P1-c: 스코프 없는 레거시 메모는 fail-closed로 비관리자에게 숨겨져야 함
  const tombId = afterTomb.data.customer.key;
  const legacyRaw = f.app.store.get('crmCustomerProfiles', tombId);
  f.app.store.put('crmCustomerProfiles', tombId, {
    ...legacyRaw,
    notes: [{ id: 'legacy-unscoped-1', text: '스코프없는구메모', authorId: f.users.admin.id, authorName: '관리자', at: '2026-01-02T00:00:00.000Z' }, ...(legacyRaw.notes || [])],
  });
  const pulseSeeLegacy = await f.req(`/api/crm/customers/${encodeURIComponent(tombKey)}`, { user: 'pulse' });
  assert.equal(pulseSeeLegacy.data.customer.notes.some(n => n.id === 'legacy-unscoped-1'), false, '스코프 없는 레거시 메모는 비관리자에게 숨겨져야 함');
  const adminSeeLegacy = await f.req(`/api/crm/customers/${encodeURIComponent(tombKey)}`, { user: 'admin' });
  assert.equal(adminSeeLegacy.data.customer.notes.some(n => n.id === 'legacy-unscoped-1'), true, '관리자는 레거시 메모를 계속 열람할 수 있어야 함');

  // R4 A1/GA3 & A2: 저장 응답에서 tagScopes·linkedProjectIds 내부 메타 제거 + 동일 태그 재입력 시 스코프 병합
  const adminTagRes = await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(studentKey))}/notes`, {
    user: 'admin',
    body: { text: '관리자 태그 부여', tags: ['관리자비밀태그', 'VIP'] },
  });
  assert.equal(adminTagRes.status, 201);
  assert.equal(Object.hasOwn(adminTagRes.data.profile, 'tagScopes'), false, '저장 응답에 tagScopes가 노출되면 안 됨');
  assert.equal(Object.hasOwn(adminTagRes.data.profile, 'linkedProjectIds'), false, '저장 응답에 linkedProjectIds가 노출되면 안 됨');
  // 비관리자 PULSE 직원이 같은 고객(프로젝트 연결됨)에 같은 이름 태그 'VIP' 저장 시 스코프가 병합되어 즉시 보이고, 비밀 태그는 미노출
  const pulseTagProj = f.app.clientProjects.save(f.users.admin, {
    title: '태그 병합 프로젝트',
    customerName: '학생고객',
    contact: 'student@ub-path.example.test',
    ownerId: f.users.pulse.id,
  }).project;
  const pulseTagRes = await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(studentKey))}/notes`, {
    user: 'pulse',
    body: { text: '직원 VIP 태그 추가', tags: ['VIP'] },
  });
  assert.equal(pulseTagRes.status, 201);
  assert.equal(Object.hasOwn(pulseTagRes.data.profile, 'tagScopes'), false);
  assert.equal(pulseTagRes.data.profile.tags.includes('VIP'), true, '동일 태그 재입력 시 호출자 스코프가 병합되어 보여야 함');
  assert.equal(pulseTagRes.data.profile.tags.includes('관리자비밀태그'), false, '타 도메인 비공개 태그는 숨겨져야 함');
  // R5 A2: 비관리자 직원이 자기 태그 목록을 비워도(tags: []) 관리자가 먼저 달아 둔 동명 'VIP' 태그는 삭제되면 안 됨
  const pulseClearTags = await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(studentKey))}/notes`, {
    user: 'pulse',
    body: { text: '직원 태그 해제', tags: [] },
  });
  assert.equal(pulseClearTags.status, 201);
  assert.equal(pulseClearTags.data.profile.tags.includes('VIP'), false, '직원 화면에서는 VIP가 빠짐');
  const adminStillHasVip = await f.req(`/api/crm/customers/${encodeURIComponent(studentKey)}`, { user: 'admin' });
  assert.equal(adminStillHasVip.data.customer.tags.includes('VIP'), true, '관리자의 동명 VIP 태그는 비관리자 해제로 삭제되면 안 됨');
  assert.ok(pulseTagProj.id);

  // 공유 고객(P1 · P2)에서 P1 · P2가 각각 F · G로 갈라져도 F 저장이 남은 G 고객의 공유 메모를 지우면 안 됨
  const sp1 = f.app.clientProjects.save(f.users.admin, { title: '공유P1', customerName: '공유고객', contact: 'shared@split.example.test', ownerId: f.users.pulse.id }).project;
  const sp2 = f.app.clientProjects.save(f.users.admin, { title: '공유P2', customerName: '공유고객', contact: 'shared@split.example.test', ownerId: f.users.pulse.id }).project;
  const sharedKey = customerKeyFor({ email: 'shared@split.example.test' });
  // 같은 이메일의 두 프로젝트는 한 불변 고객에 묶이고, 두 프로젝트를 함께 가리키는 공유 메모를 남긴다
  const sharedId = f.canon(sharedKey);
  assert.match(sharedId, /^crm:[a-f0-9-]{36}$/);
  assert.equal(f.projectCustomerId(sp1.id), sharedId);
  assert.equal(f.projectCustomerId(sp2.id), sharedId);
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(sharedId)}/notes`, { user: 'pulse', body: { text: '공유원본메모' } })).status, 201);
  f.app.store.put('clientProjects', sp1.id, { ...f.app.store.get('clientProjects', sp1.id), contact: 'split-f@split.example.test' });
  f.app.store.put('clientProjects', sp2.id, { ...f.app.store.get('clientProjects', sp2.id), contact: 'split-g@split.example.test' });
  const keyF = customerKeyFor({ email: 'split-f@split.example.test' });
  const keyG = customerKeyFor({ email: 'split-g@split.example.test' });
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(keyF))}/notes`, { user: 'pulse', body: { text: 'F쪽 새 메모' } })).status, 201);
  const viewG = await f.req(`/api/crm/customers/${encodeURIComponent(keyG)}`, { user: 'pulse' });
  assert.equal(viewG.status, 200);
  assert.equal(viewG.data.customer.notes.some(n => n.text === '공유원본메모'), true, 'P1이 F로 갈라진 뒤에도 G(P2)는 공유 메모를 그대로 봐야 함');
  assert.equal(f.canon(keyG), sharedId, '남은 P2는 원래 불변 UUID를 유지');

  // R6 A1/GA1/CA1: 호출자가 보지 못하는 타 팀 프로젝트 P2가 E 프로필을 쓰다가 F로 연락처를 바꾼 상태에서, F의 다른 프로젝트 P1에 저장해도 P2→E 링크가 덮어써지면 안 됨
  const otherTeam = { id: 'team-other-r7', name: '타팀', active: true, createdAt: f.nowIso() };
  f.app.store.put('teams', otherTeam.id, otherTeam);
  const p2Other = f.app.clientProjects.save(f.users.admin, {
    title: '타팀 프로젝트 P2',
    customerName: '타팀고객',
    contact: 'old-e@r7.example.test',
    teamId: otherTeam.id,
    ownerId: f.users.admin.id,
  }).project;
  const keyE7 = customerKeyFor({ email: 'old-e@r7.example.test' });
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(keyE7))}/notes`, { user: 'admin', body: { text: 'P2 기존 E 메모' } })).status, 201);
  const idE7 = f.customerId(keyE7);
  // P2 연락처를 F로 변경, P1(pulse 가시)은 이미 F에 있음
  f.app.store.put('clientProjects', p2Other.id, { ...f.app.store.get('clientProjects', p2Other.id), contact: 'target-f@r7.example.test' });
  f.app.clientProjects.save(f.users.admin, {
    title: '우리팀 프로젝트 P1',
    customerName: '우리팀고객',
    contact: 'target-f@r7.example.test',
    ownerId: f.users.pulse.id,
  });
  const keyF7 = customerKeyFor({ email: 'target-f@r7.example.test' });
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(f.canon(keyF7))}/notes`, { user: 'pulse', body: { text: 'P1 F 메모' } })).status, 201);
  // P2의 기존 링크(E)가 덮어써지지 않았으므로 관리자가 F를 열 때 P2의 기존 E 메모가 그대로 승계되어야 함
  const idF7 = f.customerId(keyF7);
  assert.equal(f.projectCustomerId(p2Other.id), idF7, 'P2 단독 고객 E는 같은 이메일 F 고객으로 병합되어야 함');
  assert.equal(f.app.store.get('crmCustomerProfiles', idE7)?.mergedInto, idF7, '병합된 구 UUID는 리디렉션 툼스톤으로 남아야 함');
  const adminViewF7 = await f.req(`/api/crm/customers/${encodeURIComponent(keyF7)}`, { user: 'admin' });
  assert.equal(adminViewF7.data.customer.notes.some(n => n.text === 'P2 기존 E 메모'), true, '타 팀 프로젝트 P2의 E 메모가 F에서 정상 승계되어야 함');
});

// ── 불변 고객 UUID(crm:<uuid>) 1차 키 전환 시나리오 ─────────────────────────────

const CRM_ID = /^crm:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const enc = encodeURIComponent;

// 저장 정본(R3): 프로필 문서의 브랜드 킷은 권한 범위별 brandKits 배열 하나뿐이다(구 brandKit · brandKitScope · brandKitAlternates는 쓰지 않음)
const storedKitEntries = doc => (Array.isArray(doc?.brandKits) ? doc.brandKits : []);
// 저장 정본 전체에서 동의 중인 킷 중 가장 늦은 동의(없으면 최신 철회만 담은 빈 킷) — 범위와 무관한 저장소 수준 확인용
function storedKit(doc) {
  const entries = storedKitEntries(doc);
  const live = entries.filter(e => e?.brandKit?.consented === true);
  if (live.length) return live.reduce((a, b) => (String(b.brandKit.consentedAt || '') > String(a.brandKit.consentedAt || '') ? b : a)).brandKit;
  const withdrawnAt = entries.map(e => e?.brandKit?.withdrawnAt || '').filter(Boolean).sort().at(-1) || null;
  return { consented: false, consentedAt: null, withdrawnAt, brandName: '', logoUrl: '', colors: [], mascotNote: '', toneNote: '' };
}
const storedKitNamed = (doc, brandName) => storedKitEntries(doc).find(e => e?.brandKit?.brandName === brandName) || null;

function setContact(f, projectId, contact) {
  const row = f.app.clientProjects.project(f.users.admin, projectId, true);
  return f.app.clientProjects.save(f.users.admin, {
    revision: row.revision,
    title: row.title,
    customerName: row.customerName,
    contact,
    ownerId: row.ownerId,
    reviewerId: row.reviewerId || '',
    stage: row.stage,
    dueDate: row.dueDate || '',
    nextContactDate: row.nextContactDate || '',
    nextStep: row.nextStep || '',
    summary: row.summary || '',
    terms: row.terms || '',
    internalNotes: row.internalNotes || '',
  }, row.id).project;
}

function newProject(f, { title, contact = '', owner = 'pulse', customerName = '테스트 고객' }) {
  return f.app.clientProjects.save(f.users.admin, { title, customerName, contact, ownerId: f.users[owner].id }).project;
}

// 같은 저장소로 고객관리 서비스를 다시 띄운다(기동 이관 · 동기화 재현)
function restartCrm(f, extra = {}) {
  return createCrmHubService({
    store: f.app.store,
    clientProjects: f.app.clientProjects,
    websiteInquiries: f.app.websiteInquiries,
    pathCases: f.app.pathCases,
    clock: () => f.nowIso(),
    ...extra,
  });
}

test('런타임 신규 프로젝트의 연락처 오타를 CRM 저장 없이 고쳐도 불변 crm:<uuid>가 유지되고 구 이메일 색인이 정리된다', async t => {
  const f = await fixture(t);
  const p = newProject(f, { title: '런타임 오타 프로젝트', contact: 'typo@runtime.example.test' });
  const id0 = f.projectCustomerId(p.id);
  assert.match(id0, CRM_ID, '프로젝트 저장 훅이 즉시 불변 고객 UUID를 발급해야 함');
  const typoKey = customerKeyFor({ email: 'typo@runtime.example.test' });
  const fixedKey = customerKeyFor({ email: 'fixed@runtime.example.test' });
  assert.equal(f.app.store.get('crmIdentityIndex', typoKey)?.customerId, id0);
  assert.equal(f.app.store.get('crmCustomerProfiles', id0), null, 'CRM 저장 전에는 프로필 문서가 없어야 함');

  setContact(f, p.id, 'fixed@runtime.example.test');
  assert.equal(f.projectCustomerId(p.id), id0, '단독 프로젝트의 오타 정정은 고객 UUID를 바꾸지 않아야 함');
  assert.equal(f.app.store.get('crmEntityLinks', 'project:' + p.id).lastIdentityKey, fixedKey);
  assert.equal(f.app.store.get('crmIdentityIndex', typoKey), null, '다른 엔티티가 쓰지 않는 구 이메일 색인은 정리되어야 함');
  assert.equal(f.app.store.get('crmIdentityIndex', fixedKey)?.customerId, id0);

  const viaNewEmail = await f.req(`/api/crm/customers/${enc(fixedKey)}`, { user: 'pulse' });
  assert.equal(viaNewEmail.status, 200);
  assert.equal(viaNewEmail.data.customer.key, id0);
  assert.equal((await f.req(`/api/crm/customers/${enc(typoKey)}`, { user: 'pulse' })).status, 404, '정리된 구 이메일 키로는 더 열리지 않아야 함');
});

test('런타임 신규 프로젝트에 메모·브랜드킷을 저장한 뒤 연락처를 정정하거나 비워도 UUID·메모·브랜드킷·revision이 유지된다', async t => {
  const f = await fixture(t);
  const p = newProject(f, { title: '메모 유지 프로젝트', contact: 'first@keep.example.test' });
  const id0 = f.projectCustomerId(p.id);
  const note = await f.req(`/api/crm/customers/${enc(f.canon(id0))}/notes`, { user: 'pulse', body: { text: '첫 상담 메모', tags: ['유지태그'], revision: 0 } });
  assert.equal(note.status, 201);
  assert.equal(note.data.profile.key, id0);
  assert.equal(note.data.profile.revision, 1, '첫 저장은 revision 0에서 1로 올라야 함');
  const kit = await f.req(`/api/crm/customers/${enc(f.canon(id0))}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: '유지브랜드', revision: 1 } });
  assert.equal(kit.status, 200);
  const stale = await f.req(`/api/crm/customers/${enc(f.canon(id0))}/notes`, { user: 'pulse', body: { text: '낡은 화면 저장', revision: 1 } });
  assert.equal(stale.status, 409, '낙관적 잠금이 유지되어야 함');

  for (const contact of ['second@keep.example.test', '010-1234-5678']) {
    setContact(f, p.id, contact);
    assert.equal(f.projectCustomerId(p.id), id0);
    const detail = await f.req(`/api/crm/customers/${enc(id0)}`, { user: 'pulse' });
    assert.equal(detail.status, 200);
    assert.equal(detail.data.customer.key, id0);
    assert.equal(detail.data.customer.notes.some(n => n.text === '첫 상담 메모'), true);
    assert.equal(detail.data.customer.tags.includes('유지태그'), true);
    assert.equal(detail.data.customer.brandKit.brandName, '유지브랜드');
    assert.equal(detail.data.customer.revision, 2, '연락처 정정만으로 revision이 오르면 안 됨');
  }
  assert.equal(f.app.store.get('crmIdentityIndex', customerKeyFor({ email: 'second@keep.example.test' })), null, '이메일을 비우면 구 색인이 정리되어야 함');
  assert.equal(f.app.store.get('crmEntityLinks', 'project:' + p.id).lastIdentityKey, '');
});

test('같은 이메일을 쓰던 P1·P2 중 P2 이메일만 바뀌면 단독 메모·태그만 옮기고 공유 메모에서 P2 참조를 떼며 브랜드킷은 복제하지 않는다', async t => {
  const f = await fixture(t);
  const p2 = newProject(f, { title: '공유 P2', contact: 'shared@split2.example.test', owner: 'pulse2' });
  const id0 = f.projectCustomerId(p2.id);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(id0))}/notes`, { user: 'pulse2', body: { text: 'P2 전용 메모', tags: ['P2단독'] } })).status, 201);
  const p1 = newProject(f, { title: '공유 P1', contact: 'shared@split2.example.test', owner: 'pulse' });
  assert.equal(f.projectCustomerId(p1.id), id0, '같은 이메일의 새 프로젝트는 기존 고객 UUID에 묶여야 함');
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(id0))}/notes`, { user: 'admin', body: { text: '공유 메모', tags: ['P2단독', '공유태그'] } })).status, 201);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(id0))}/brand-kit`, { user: 'admin', body: { consented: true, brandName: '원래고객브랜드' } })).status, 200);

  setContact(f, p2.id, 'moved@split2.example.test');
  const destId = f.projectCustomerId(p2.id);
  assert.match(destId, CRM_ID);
  assert.notEqual(destId, id0, '공유 고객에서 갈라진 프로젝트는 새 고객으로 분리되어야 함');
  assert.equal(f.projectCustomerId(p1.id), id0, '남은 동료 프로젝트는 원래 고객에 그대로 있어야 함');
  assert.equal(f.app.store.get('crmIdentityIndex', customerKeyFor({ email: 'shared@split2.example.test' }))?.customerId, id0, 'P1이 쓰는 구 이메일 색인은 유지되어야 함');

  const cur = f.app.store.get('crmCustomerProfiles', id0);
  const dest = f.app.store.get('crmCustomerProfiles', destId);
  assert.equal(cur.notes.some(n => n.text === 'P2 전용 메모'), false);
  assert.equal(dest.notes.some(n => n.text === 'P2 전용 메모'), true, 'P2 단독 메모는 새 고객으로 옮겨야 함');
  const shared = cur.notes.find(n => n.text === '공유 메모');
  assert.deepEqual(shared.refs.projects, [p1.id], '공유 메모에서 분리된 P2 참조를 떼야 함');
  assert.equal(dest.notes.some(n => n.text === '공유 메모'), false);
  assert.equal(cur.tags.includes('P2단독'), false);
  assert.equal(dest.tags.includes('P2단독'), true);
  assert.deepEqual(cur.tagScopes['공유태그'].refs.projects, [p1.id]);
  assert.equal(storedKit(dest).consented === true, false, '원래 고객 브랜드 킷을 분리된 고객에 복제하면 안 됨');
  assert.equal(storedKit(cur).brandName, '원래고객브랜드');
  assert.equal(Object.hasOwn(cur, 'brandKit'), false, '구 단일 슬롯(brandKit)은 저장하지 않음(이중 정본 금지)');
  assert.equal(Object.hasOwn(cur, 'brandKitScope'), false);
  assert.equal(Object.hasOwn(cur, 'brandKitAlternates'), false);

  const p2View = await f.req(`/api/crm/customers/${enc(destId)}`, { user: 'pulse2' });
  assert.equal(p2View.status, 200);
  assert.equal(p2View.data.customer.notes.some(n => n.text === 'P2 전용 메모'), true);
  assert.equal(p2View.data.customer.notes.some(n => n.text === '공유 메모'), false);
  assert.equal(p2View.data.customer.brandKit.consented, false);
  assert.equal((await f.req(`/api/crm/customers/${enc(id0)}`, { user: 'pulse2' })).status, 404, '분리된 P2 담당자는 예전 고객 카드를 더 볼 수 없어야 함');
  assert.equal((await f.req(`/api/crm/customers/${enc(destId)}`, { user: 'pulse' })).status, 404, 'P1 담당자에게 분리된 고객이 새면 안 됨');
  const p1View = await f.req(`/api/crm/customers/${enc(id0)}`, { user: 'pulse' });
  assert.equal(p1View.data.customer.notes.some(n => n.text === '공유 메모'), true);
  assert.equal(p1View.data.customer.notes.some(n => n.text === 'P2 전용 메모'), false);
  assert.equal(p1View.data.customer.brandKit.brandName, '원래고객브랜드');
});

test('P1·P2 순차 오타 정정은 자동 재병합되고 구 UUID는 mergedInto로 이어지며 공유 메모·태그·브랜드킷이 모두 보존된다', async t => {
  const f = await fixture(t);
  const p1 = newProject(f, { title: '순차 P1', contact: 'tpyo@seq.example.test' });
  const p2 = newProject(f, { title: '순차 P2', contact: 'tpyo@seq.example.test' });
  const id0 = f.projectCustomerId(p1.id);
  assert.equal(f.projectCustomerId(p2.id), id0);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(id0))}/notes`, { user: 'pulse', body: { text: '순차 공유 메모', tags: ['순차태그'] } })).status, 201);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(id0))}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: '순차브랜드', colors: ['#112233'] } })).status, 200);

  setContact(f, p1.id, 'typo@seq.example.test');
  const destId = f.projectCustomerId(p1.id);
  assert.notEqual(destId, id0);
  setContact(f, p2.id, 'typo@seq.example.test');
  assert.equal(f.projectCustomerId(p2.id), destId, '마지막 프로젝트도 같은 새 이메일로 고치면 자동 병합되어야 함');
  assert.equal(f.app.store.get('crmCustomerProfiles', id0).mergedInto, destId, '구 UUID에는 리디렉션 툼스톤이 남아야 함');
  assert.equal(f.app.crmHub.resolveCustomerId(id0), destId);
  assert.equal(f.app.store.get('crmIdentityIndex', customerKeyFor({ email: 'tpyo@seq.example.test' })), null);

  const viaOld = await f.req(`/api/crm/customers/${enc(id0)}`, { user: 'pulse' });
  assert.equal(viaOld.status, 200);
  assert.equal(viaOld.data.customer.key, destId, '구 UUID 링크는 병합된 고객으로 해소되어야 함');
  assert.equal(viaOld.data.customer.counts.projects, 2);
  assert.equal(viaOld.data.customer.notes.some(n => n.text === '순차 공유 메모'), true);
  assert.equal(viaOld.data.customer.tags.includes('순차태그'), true);
  assert.equal(viaOld.data.customer.brandKit.brandName, '순차브랜드');
  assert.deepEqual(viaOld.data.customer.brandKit.colors, ['#112233']);
  const list = await f.req('/api/crm/customers', { user: 'pulse' });
  assert.equal(list.data.items.some(row => row.key === id0), false, '병합된 구 UUID가 목록에 따로 남으면 안 됨');
});

test('단독 프로젝트가 기존 홈페이지 문의 이메일과 같아지면 원자 병합되고 철회 툼스톤·메모 범위·구 UUID 권한이 지켜진다', async t => {
  const f = await fixture(t);
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });
  const bakeryKey = customerKeyFor({ email: 'owner@hanok-bakery.example.test' });
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(bakeryKey))}/notes`, { user: 'admin', body: { text: '관리자 문의 메모' } })).status, 201);
  const inquiryId = f.customerId(bakeryKey);
  assert.match(inquiryId, CRM_ID);

  const t0 = Date.parse(f.nowIso());
  const p1 = newProject(f, { title: '단독 P1', contact: 'solo@merge.example.test' });
  const projId = f.projectCustomerId(p1.id);
  assert.notEqual(projId, inquiryId);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(projId))}/notes`, { user: 'pulse', body: { text: 'P1 담당자 메모' } })).status, 201);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(projId))}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: '부활금지브랜드' } })).status, 200);
  f.setClock(new Date(t0 + 3600000).toISOString());
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(inquiryId))}/brand-kit`, { user: 'admin', body: { consented: false } })).status, 200);
  f.setClock(new Date(t0 + 7200000).toISOString());

  setContact(f, p1.id, 'owner@hanok-bakery.example.test');
  assert.equal(f.projectCustomerId(p1.id), inquiryId, '단독 프로젝트는 기존 문의 고객으로 병합되어야 함');
  assert.equal(f.app.store.get('crmCustomerProfiles', projId).mergedInto, inquiryId);
  assert.equal(f.app.store.get('crmIdentityIndex', customerKeyFor({ email: 'solo@merge.example.test' })), null);
  const merged = f.app.store.get('crmCustomerProfiles', inquiryId);
  assert.equal(merged.notes.length, 2);
  assert.equal(storedKit(merged).consented, false, '관리자의 더 늦은 동의 철회(withdrawnAt)가 있으면 이전 동의 키트가 부활하면 안 됨');
  assert.ok(storedKit(merged).withdrawnAt);
  assert.equal(storedKitNamed(merged, '부활금지브랜드'), null, '철회로 덮인 이전 동의 엔트리는 병합 결과에서 빠짐');
  const adminMerged = await f.req(`/api/crm/customers/${enc(inquiryId)}`, { user: 'admin' });
  assert.equal(adminMerged.data.customer.brandKit.consented, false);
  assert.ok(adminMerged.data.customer.brandKit.withdrawnAt);
  const pNote = merged.notes.find(n => n.text === 'P1 담당자 메모');
  assert.deepEqual(pNote.scopes, ['clients']);
  assert.deepEqual(pNote.refs.projects, [p1.id]);

  const pulseView = await f.req(`/api/crm/customers/${enc(projId)}`, { user: 'pulse' });
  assert.equal(pulseView.status, 200, '구 UUID는 열람 권한이 있는 담당자에게 병합된 고객으로 열려야 함');
  assert.equal(pulseView.data.customer.key, inquiryId);
  assert.equal(pulseView.data.customer.notes.some(n => n.text === 'P1 담당자 메모'), true);
  assert.equal(pulseView.data.customer.notes.some(n => n.text === '관리자 문의 메모'), false, '관리자 문의 메모는 비관리자에게 숨겨져야 함');
  assert.equal(pulseView.data.customer.counts.inquiries, 0);
  assert.equal((await f.req(`/api/crm/customers/${enc(projId)}`, { user: 'pulse2' })).status, 404, '구 UUID 툼스톤으로 권한 밖 고객을 열 수 없어야 함');
  assert.equal((await f.req(`/api/crm/customers/${enc(projId)}`, { user: 'teacher' })).status, 404);
  // 병합 전 툼스톤 UUID를 그대로 보내 서버의 리디렉션 · 권한 판정을 검증한다
  assert.equal(f.app.store.get('crmCustomerProfiles', projId)?.mergedInto, inquiryId);
  assert.equal((await f.req(`/api/crm/customers/${enc(projId)}/notes`, { user: 'pulse2', body: { text: '우회 쓰기' } })).status, 404);
  const adminView = await f.req(`/api/crm/customers/${enc(inquiryId)}`, { user: 'admin' });
  assert.equal(adminView.data.customer.notes.length, 2);
  assert.equal(adminView.data.customer.counts.projects, 1);
  assert.equal(adminView.data.customer.counts.inquiries, 1);

  const clip = await f.req('/api/crm/messenger-clip', { user: 'pulse', body: { targetType: 'customer', targetId: projId, messageText: '병합 뒤 클립' } });
  assert.equal(clip.status, 201);
  assert.equal(clip.data.targetId, inquiryId, '메신저 클립은 정규 고객 키를 돌려줘야 함');
  assert.match(clip.data.href, new RegExp(enc(inquiryId)));
});

test('직접 store.put 수정, 90일 의뢰 은퇴, PATH 상담 파기가 고객 연결과 색인에 반영된다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const direct = newProject(f, { title: '직접 수정 프로젝트', contact: 'before@direct.example.test' });
  const directId = f.projectCustomerId(direct.id);
  store.put('clientProjects', direct.id, { ...store.get('clientProjects', direct.id), contact: 'after@direct.example.test' });
  const afterKey = customerKeyFor({ email: 'after@direct.example.test' });
  assert.equal((await f.req('/api/crm/customers', { user: 'pulse' })).status, 200);
  assert.equal(f.projectCustomerId(direct.id), directId);
  assert.equal(store.get('crmEntityLinks', 'project:' + direct.id).lastIdentityKey, afterKey);
  assert.equal(store.get('crmIdentityIndex', customerKeyFor({ email: 'before@direct.example.test' })), null);

  const r1 = newProject(f, { title: '은퇴 R1', contact: 'retire@direct.example.test' });
  const r2 = newProject(f, { title: '은퇴 R2', contact: 'retire@direct.example.test' });
  const retireId = f.projectCustomerId(r1.id);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(retireId))}/notes`, { user: 'pulse', body: { text: '은퇴 전 공유 메모' } })).status, 201);
  const retireKey = customerKeyFor({ email: 'retire@direct.example.test' });
  f.app.clientProjects.retireRequest(r1.id, { request: { number: 'REQ-R1' } });
  assert.equal(store.get('crmEntityLinks', 'project:' + r1.id), null, '은퇴한 익명 의뢰는 고객 연결에서 빠져야 함');
  assert.equal(f.projectCustomerId(r2.id), retireId);
  assert.equal(store.get('crmIdentityIndex', retireKey)?.customerId, retireId, '남은 프로젝트가 쓰는 색인은 유지되어야 함');
  assert.equal(store.get('crmCustomerProfiles', retireId).notes.length, 1, '공유 고객 프로필을 손상하면 안 됨');
  const afterRetire = await f.req(`/api/crm/customers/${enc(retireId)}`, { user: 'pulse' });
  assert.equal(afterRetire.data.customer.counts.projects, 1);
  assert.equal((await f.req('/api/crm/customers', { user: 'pulse' })).data.items.some(row => row.projects.some(p => p.id === r1.id)), false);
  f.app.store.transaction(() => f.app.clientProjects.retireRequestWithin(r2.id, { request: { number: 'REQ-R2' } }));
  assert.equal(store.get('crmEntityLinks', 'project:' + r2.id), null, '바깥 트랜잭션 안의 은퇴도 중첩 오류 없이 반영되어야 함');
  assert.equal(store.get('crmIdentityIndex', retireKey), null, '쓰는 엔티티가 없어진 색인은 정리되어야 함');
  assert.equal(store.get('crmCustomerProfiles', retireId).notes.length, 1);

  const caseId = 'case-crm-uuid-0001';
  store.put('pathCases', caseId, { id: caseId, synkUserId: 'synk-student-0001', status: 'new', kind: 'visa', wants: '비자 상담', createdAt: f.nowIso(), updatedAt: f.nowIso() });
  assert.equal((await f.req('/api/crm/customers', { user: 'admin' })).status, 200);
  assert.match(store.get('crmEntityLinks', 'path:' + caseId)?.customerId || '', CRM_ID);
  assert.ok(store.get('crmIdentityIndex', 'synk:synk-student-0001'));
  store.remove('pathCases', caseId);
  assert.equal((await f.req('/api/crm/customers', { user: 'admin' })).status, 200);
  assert.equal(store.get('crmEntityLinks', 'path:' + caseId), null, '파기된 PATH 상담의 고아 링크는 정리되어야 함');
  assert.equal(store.get('crmIdentityIndex', 'synk:synk-student-0001'), null);
});

test('비관리자에게 저장 프로필 이메일과 내부 필드(mergedInto·tagScopes·linkedProjectIds)가 응답에 나가지 않는다', async t => {
  const f = await fixture(t);
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });
  const p = newProject(f, { title: '이메일 없는 프로젝트', contact: '010-2222-3333' });
  const id = f.projectCustomerId(p.id);
  const saved = await f.req(`/api/crm/customers/${enc(f.canon(id))}/notes`, { user: 'admin', body: { text: '관리자 메모', tags: ['내부태그'] } });
  assert.equal(saved.status, 201);
  f.app.store.put('crmCustomerProfiles', id, { ...f.app.store.get('crmCustomerProfiles', id), email: 'secret@hidden.example.test', linkedProjectIds: [p.id] });
  const forbidden = ['mergedInto', 'tagScopes', 'linkedProjectIds', 'schemaVersion', '_rawNotes', '_tagScopes', '_seedNames'];
  const noInternal = (obj, label) => {
    for (const k of forbidden) assert.equal(Object.hasOwn(obj, k), false, `${label}에 ${k}가 노출되면 안 됨`);
  };
  const list = await f.req('/api/crm/customers', { user: 'pulse' });
  const row = list.data.items.find(r => r.key === id);
  assert.ok(row);
  assert.equal(row.email, '', '비관리자에게 저장 프로필 이메일이 새면 안 됨');
  assert.equal(JSON.stringify(list.data).includes('secret@hidden.example.test'), false);
  assert.equal(JSON.stringify(list.data).includes('owner@hanok-bakery.example.test'), false, '관리자 전용 문의 이메일이 비관리자 목록에 새면 안 됨');
  for (const item of list.data.items) noInternal(item, '목록 항목');
  const detail = await f.req(`/api/crm/customers/${enc(id)}`, { user: 'pulse' });
  assert.equal(detail.data.customer.email, '');
  noInternal(detail.data.customer, '상세');
  const note = await f.req(`/api/crm/customers/${enc(f.canon(id))}/notes`, { user: 'pulse', body: { text: '직원 메모' } });
  assert.equal(note.status, 201);
  noInternal(note.data.profile, '메모 저장 응답');
  assert.equal(JSON.stringify(note.data).includes('secret@hidden.example.test'), false);
  const kit = await f.req(`/api/crm/customers/${enc(f.canon(id))}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: '노출검사' } });
  noInternal(kit.data.profile, '브랜드 킷 저장 응답');
  const adminList = await f.req('/api/crm/customers', { user: 'admin' });
  for (const item of adminList.data.items) noInternal(item, '관리자 목록 항목');
});

test('문의와 공유된 프로젝트가 분리될 때 마지막 프로젝트 참조가 빠진 관리자 메모·태그가 clients 와일드카드로 열리지 않는다', async t => {
  const f = await fixture(t);
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });
  const p1 = newProject(f, { owner: 'pulse', title: '공유 프로젝트 1', contact: 'owner@hanok-bakery.example.test' });
  const sharedId = f.projectCustomerId(p1.id);
  const adminNote = await f.req(`/api/crm/customers/${enc(f.canon(sharedId))}/notes`, {
    user: 'admin',
    body: { text: '관리자+프로젝트1 공유 메모', tags: ['관리자공유태그'] },
  });
  assert.equal(adminNote.status, 201);
  // p1이 다른 이메일로 분리됨 → sharedId에는 홈페이지 문의만 남고 p1 참조는 제거됨
  setContact(f, p1.id, 'split-away@example.test');
  // 이후 다른 팀 프로젝트 p2가 같은 문의 이메일로 들어와도, 이전 p1 기준 메모·태그가 clients 와일드카드로 열리면 안 됨
  newProject(f, { owner: 'pulse2', title: '뒤늦은 프로젝트 2', contact: 'owner@hanok-bakery.example.test' });
  const bDetail = await f.req(`/api/crm/customers/${enc(sharedId)}`, { user: 'pulse2' });
  assert.equal(bDetail.status, 200);
  assert.equal(bDetail.data.customer.notes.some(n => n.text === '관리자+프로젝트1 공유 메모'), false, '분리 후 clients 와일드카드로 관리자 메모가 새면 안 됨');
  assert.equal(bDetail.data.customer.tags.includes('관리자공유태그'), false, '분리 후 clients 와일드카드로 관리자 태그가 새면 안 됨');
  const aDetail = await f.req(`/api/crm/customers/${enc(sharedId)}`, { user: 'admin' });
  assert.equal(aDetail.data.customer.notes.some(n => n.text === '관리자+프로젝트1 공유 메모'), true, '관리자는 계속 볼 수 있어야 함');
});

// ── 3중 교차 검수(crm-uuid-20261207) 회귀 시험 ─────────────────────────────

const PAST_AT = '2026-11-01T00:00:00.000Z';

test('GA1: 연락처 정정 뒤 90일 의뢰 은퇴 시 프로필 문서에 평문 이메일 사본이 남지 않는다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const p = newProject(f, { title: '은퇴 이메일 프로젝트', contact: 'first@ga1.example.test' });
  const id = f.projectCustomerId(p.id);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(id))}/notes`, { user: 'pulse', body: { text: '은퇴 전 메모' } })).status, 201);
  setContact(f, p.id, 'fixed@ga1.example.test');
  assert.equal(f.projectCustomerId(p.id), id);
  const leaks = () => /@ga1\.example\.test/.test(JSON.stringify(store.get('crmCustomerProfiles', id)));
  assert.equal(leaks(), false, '연락처 정정이 프로필에 평문 이메일을 적으면 안 됨');
  assert.equal(Object.hasOwn(store.get('crmCustomerProfiles', id), 'email'), false);
  // 예전 구조가 남긴 평문 사본도 은퇴 연결 해제 때 지워진다
  store.put('crmCustomerProfiles', id, { ...store.get('crmCustomerProfiles', id), email: 'fixed@ga1.example.test' });
  f.app.clientProjects.retireRequest(p.id, { request: { number: 'REQ-GA1' } });
  assert.equal(store.get('crmEntityLinks', 'project:' + p.id), null);
  assert.equal(leaks(), false, '익명화 은퇴 뒤 프로필에 정정한 평문 이메일이 남으면 안 됨');
  assert.equal(store.get('crmCustomerProfiles', id).notes.length, 1, '메모는 보존되어야 함');
});

test('GA3: 병합은 내용이 늘지 않아도 revision을 올려 구 UUID · 구 revision 덮어쓰기를 409로 막는다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const p1 = newProject(f, { title: 'GA3 P1', contact: 'keep@ga3.example.test' });
  const p2 = newProject(f, { title: 'GA3 P2', contact: 'other@ga3.example.test' });
  const u1 = f.projectCustomerId(p1.id), u2 = f.projectCustomerId(p2.id);
  assert.notEqual(u1, u2);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(u1))}/notes`, { user: 'pulse', body: { text: 'GA3 메모', revision: 0 } })).status, 201);
  setContact(f, p2.id, 'keep@ga3.example.test');
  assert.equal(f.projectCustomerId(p2.id), u1);
  assert.equal(store.get('crmCustomerProfiles', u2).mergedInto, u1);
  assert.equal(store.get('crmCustomerProfiles', u1).revision, 2, '내용이 늘지 않은 병합도 revision을 올려야 함');
  const staleKit = await f.req(`/api/crm/customers/${enc(f.canon(u1))}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: '낡은화면', revision: 1 } });
  assert.equal(staleKit.status, 409, '병합 전 revision으로 브랜드 킷을 덮으면 안 됨');
  const staleOld = await f.req(`/api/crm/customers/${enc(u2)}/notes`, { user: 'pulse', body: { text: '구 UUID 낡은 저장', revision: 0 } });
  assert.equal(staleOld.status, 409, '구 UUID · 구 revision 저장도 막혀야 함');
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(u1))}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: '새화면', revision: 2 } })).status, 200);
});

test('GA4/A1/CA2: 미연결 문의 A가 있을 때 프로젝트를 B로 고치면 문의와 프로젝트가 깔끔히 분리된다(저장 훅 · 전체 동기화)', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const ownerKey = customerKeyFor({ email: 'owner@hanok-bakery.example.test' });
  const p = newProject(f, { title: 'GA4 프로젝트', contact: 'owner@hanok-bakery.example.test' });
  const u = f.projectCustomerId(p.id);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(u))}/notes`, { user: 'pulse', body: { text: 'P 전용 메모' } })).status, 201);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(u))}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: 'GA4원래브랜드' } })).status, 200);
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });
  const inqs = (await f.req('/api/website-inquiries')).data.items;
  const ownerInq = inqs.find(i => i.email === 'owner@hanok-bakery.example.test');
  const studentInq = inqs.find(i => i.email === 'student@ub-path.example.test');
  assert.equal(store.get('crmEntityLinks', 'inquiry:' + ownerInq.id), null, '방금 접수된 문의는 아직 미연결이어야 함');

  setContact(f, p.id, 'moved@ga4.example.test');
  const inqOwner = f.app.crmHub.resolveCustomerId(store.get('crmEntityLinks', 'inquiry:' + ownerInq.id)?.customerId);
  assert.equal(inqOwner, u, '같은 이전 이메일의 미연결 문의는 원래 고객에 남아야 함');
  const dest = f.projectCustomerId(p.id);
  assert.notEqual(dest, u, '프로젝트만 새 고객으로 분리되어야 함');
  assert.equal(store.get('crmIdentityIndex', ownerKey)?.customerId, u);
  assert.equal(store.get('crmCustomerProfiles', dest).notes.some(n => n.text === 'P 전용 메모'), true, 'P 전용 메모는 분리된 고객으로 옮겨야 함');
  // GA2: P 담당자가 P만 보고 저장한 브랜드 킷은 권한 범위(refs.projects=[P])가 P에 결속돼 P와 함께 옮겨 간다(문의만 남은 원래 고객에는 빈 킷)
  assert.equal(storedKit(store.get('crmCustomerProfiles', dest)).brandName, 'GA4원래브랜드', 'P 전용 브랜드 킷은 P와 함께 분리된 고객으로 옮겨야 함');
  assert.deepEqual(storedKitNamed(store.get('crmCustomerProfiles', dest), 'GA4원래브랜드').scope.refs.projects, [p.id]);
  assert.equal(storedKit(store.get('crmCustomerProfiles', u)).consented, false, '원래 고객에 P 전용 브랜드 킷 사본이 남으면 안 됨');

  // 전체 동기화 경로: 미연결 문의가 남아 있는 이메일의 프로젝트를 store.put으로 바꿔도 문의가 프로젝트의 새 고객에 끌려가지 않는다
  const p2 = newProject(f, { title: 'GA4 동기화 프로젝트', contact: 'student@ub-path.example.test' });
  const u2 = f.projectCustomerId(p2.id);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(u2))}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: 'GA4동기화브랜드' } })).status, 200);
  // 브랜드 킷 저장 조회가 문의를 이미 묶었으므로, 방금 접수돼 아직 미연결인 상태를 다시 만든다
  store.remove('crmEntityLinks', 'inquiry:' + studentInq.id);
  assert.equal(store.get('crmEntityLinks', 'inquiry:' + studentInq.id), null);
  store.put('clientProjects', p2.id, { ...store.get('clientProjects', p2.id), contact: 'away@ga4.example.test' });
  f.app.crmHub.syncAllEntities();
  // 저장 훅 경로와 같은 귀속: 미연결 문의는 원래 고객 UUID(및 브랜드 킷)에 남고, 이메일이 바뀐 프로젝트만 새 고객으로 분리된다
  const studentOwner = f.app.crmHub.resolveCustomerId(store.get('crmEntityLinks', 'inquiry:' + studentInq.id)?.customerId);
  assert.equal(studentOwner, u2, '같은 이전 이메일의 미연결 문의는 원래 고객에 남아야 함(전체 동기화)');
  const dest2 = f.projectCustomerId(p2.id);
  assert.match(dest2, CRM_ID);
  assert.notEqual(dest2, u2, '이메일이 바뀐 프로젝트만 새 고객으로 분리되어야 함(전체 동기화)');
  assert.equal(store.get('crmIdentityIndex', customerKeyFor({ email: 'student@ub-path.example.test' }))?.customerId, u2);
  assert.equal(storedKit(store.get('crmCustomerProfiles', dest2)).brandName, 'GA4동기화브랜드', 'P2 전용 브랜드 킷은 P2와 함께 옮겨야 함(전체 동기화)');
  assert.equal(storedKit(store.get('crmCustomerProfiles', u2)).consented, false);
  assert.equal(f.app.crmHub.syncAllEntities(), 0, '두 번째 동기화는 바뀐 것이 없어야 함');
});

test('GA5: 두 프로젝트 이메일 A↔B 맞교환(store.put) 뒤 동기화해도 각 고객 UUID와 브랜드 킷이 병합·소실되지 않는다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const p1 = newProject(f, { title: 'GA5 P1', contact: 'a@ga5.example.test' });
  const p2 = newProject(f, { title: 'GA5 P2', contact: 'b@ga5.example.test' });
  const u1 = f.projectCustomerId(p1.id), u2 = f.projectCustomerId(p2.id);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(u1))}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: 'P1브랜드' } })).status, 200);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(u2))}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: 'P2브랜드' } })).status, 200);
  store.put('clientProjects', p1.id, { ...store.get('clientProjects', p1.id), contact: 'b@ga5.example.test' });
  store.put('clientProjects', p2.id, { ...store.get('clientProjects', p2.id), contact: 'a@ga5.example.test' });
  assert.equal((await f.req('/api/crm/customers', { user: 'pulse' })).status, 200);
  assert.equal(f.projectCustomerId(p1.id), u1);
  assert.equal(f.projectCustomerId(p2.id), u2);
  assert.equal(store.get('crmCustomerProfiles', u1).mergedInto, undefined, '맞교환이 병합으로 오판되면 안 됨');
  assert.equal(store.get('crmCustomerProfiles', u2).mergedInto, undefined);
  assert.equal(storedKit(store.get('crmCustomerProfiles', u1)).brandName, 'P1브랜드');
  assert.equal(storedKit(store.get('crmCustomerProfiles', u2)).brandName, 'P2브랜드');
  assert.equal(store.get('crmIdentityIndex', customerKeyFor({ email: 'b@ga5.example.test' }))?.customerId, u1);
  assert.equal(store.get('crmIdentityIndex', customerKeyFor({ email: 'a@ga5.example.test' }))?.customerId, u2);
});

test('GA8: 태그 20개씩 가진 두 고객을 병합해도 태그 40개가 모두 보존된다', async t => {
  const f = await fixture(t);
  const p1 = newProject(f, { title: 'GA8 P1', contact: 'a@ga8.example.test', owner: 'pulse2' });
  const p2 = newProject(f, { title: 'GA8 P2', contact: 'b@ga8.example.test', owner: 'pulse2' });
  const u1 = f.projectCustomerId(p1.id), u2 = f.projectCustomerId(p2.id);
  const tagsOf = prefix => Array.from({ length: 20 }, (_, i) => `${prefix}${i + 1}`);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(u1))}/notes`, { user: 'admin', body: { text: 'A 태그', tags: tagsOf('가태그') } })).status, 201);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(u2))}/notes`, { user: 'admin', body: { text: 'B 태그', tags: tagsOf('나태그') } })).status, 201);
  setContact(f, p2.id, 'a@ga8.example.test');
  assert.equal(f.projectCustomerId(p2.id), u1);
  const stored = f.app.store.get('crmCustomerProfiles', u1);
  assert.equal(stored.tags.length, 40, '병합에서 태그가 20개로 잘리면 안 됨');
  const view = await f.req(`/api/crm/customers/${enc(u1)}`, { user: 'admin' });
  assert.equal(view.data.customer.tags.length, 40);
  for (const t2 of [...tagsOf('가태그'), ...tagsOf('나태그')]) assert.equal(view.data.customer.tags.includes(t2), true, t2 + ' 유실');
  // 비관리자 저장은 새로 더하는 태그만 20개로 제한하고(25개 제출 → 20개) 숨겨진 관리자 태그 40개는 밀어내지 않는다
  // (관리자 태그는 다른 팀 P1 · P2에 결속 — 나중에 합류한 P3 담당자에게는 숨겨진다)
  const p3 = newProject(f, { title: 'GA8 P3', contact: 'a@ga8.example.test', owner: 'pulse' });
  assert.equal(f.projectCustomerId(p3.id), u1);
  const pulseView = await f.req(`/api/crm/customers/${enc(u1)}`, { user: 'pulse' });
  assert.equal(pulseView.status, 200);
  assert.equal(pulseView.data.customer.tags.length, 0, 'P3 담당자에게 관리자 태그 40개는 숨겨져 있어야 함');
  const tags25 = Array.from({ length: 25 }, (_, i) => `다태그${i + 1}`);
  assert.equal((await f.req(`/api/crm/customers/${enc(u1)}/notes`, { user: 'pulse', body: { text: '직원 태그', tags: tags25 } })).status, 201);
  const after = f.app.store.get('crmCustomerProfiles', u1);
  assert.deepEqual(after.tags.filter(tag => tag.startsWith('다태그')), tags25.slice(0, 20));
  for (const t2 of [...tagsOf('가태그'), ...tagsOf('나태그')]) assert.equal(after.tags.includes(t2), true, t2 + ' 관리자 태그 유실');
  assert.equal(after.tags.length, 60);
  // 관리자가 이미 보이는 병합 태그 60개를 그대로 다시 보내도(+ 새 태그 1개) 한 개도 잘리지 않는다(A2)
  const adminView = await f.req(`/api/crm/customers/${enc(u1)}`, { user: 'admin' });
  const resend = await f.req(`/api/crm/customers/${enc(u1)}/notes`, { user: 'admin', body: { text: '그대로 저장', tags: [...adminView.data.customer.tags, '새태그'], revision: adminView.data.customer.revision } });
  assert.equal(resend.status, 201);
  assert.equal(resend.data.profile.tags.length, 61, '이미 보이는 태그는 20개 상한에 걸리지 않음');
});

test('GA9: PATH 상담 2건 중 1건의 SYNK ID가 바뀌면 전용 메모·태그는 옮기고 공유 메모·태그의 참조는 정리한다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const c1 = 'case-ga9-0001', c2 = 'case-ga9-0002';
  const caseDoc = (id, synkUserId) => ({ id, synkUserId, status: 'new', kind: 'visa', wants: '비자 상담 ' + id, createdAt: f.nowIso(), updatedAt: f.nowIso() });
  store.put('pathCases', c1, caseDoc(c1, 'synk-ga9-student'));
  store.put('pathCases', c2, caseDoc(c2, 'synk-ga9-student'));
  f.app.crmHub.syncAllEntities();
  const u = f.app.crmHub.resolveCustomerId(store.get('crmEntityLinks', 'path:' + c1).customerId);
  assert.equal(f.app.crmHub.resolveCustomerId(store.get('crmEntityLinks', 'path:' + c2).customerId), u);
  const meta = (scopes, cases) => ({ scopes, refs: { projects: [], pathCases: cases } });
  store.put('crmCustomerProfiles', u, {
    schemaVersion: 2,
    key: u,
    displayName: '',
    tags: ['c2전용태그', '공유태그'],
    tagScopes: { c2전용태그: meta(['path'], [c2]), 공유태그: meta(['path'], [c1, c2]) },
    notes: [
      { id: 'ga9-only', text: 'c2 전용 메모', ...meta(['path'], [c2]), at: PAST_AT },
      { id: 'ga9-shared', text: '공유 메모', ...meta(['path'], [c1, c2]), at: PAST_AT },
      { id: 'ga9-admin', text: '관리자+c2 메모', ...meta(['admin', 'path'], [c2]), at: PAST_AT },
    ],
    brandKit: { consented: false, consentedAt: null, withdrawnAt: null, brandName: '', logoUrl: '', colors: [], mascotNote: '', toneNote: '' },
    revision: 1,
    createdAt: PAST_AT,
    updatedAt: PAST_AT,
  });
  store.put('pathCases', c2, caseDoc(c2, 'synk-ga9-other'));
  f.app.crmHub.syncAllEntities();
  const dest = f.app.crmHub.resolveCustomerId(store.get('crmEntityLinks', 'path:' + c2).customerId);
  assert.notEqual(dest, u, 'SYNK ID가 바뀐 상담은 새 고객으로 분리되어야 함');
  assert.equal(f.app.crmHub.resolveCustomerId(store.get('crmEntityLinks', 'path:' + c1).customerId), u);
  const cur = store.get('crmCustomerProfiles', u), moved = store.get('crmCustomerProfiles', dest);
  assert.equal(cur.notes.some(n => n.id === 'ga9-only'), false);
  assert.equal(moved.notes.some(n => n.id === 'ga9-only'), true, 'c2 전용 메모는 분리된 고객으로 옮겨야 함');
  assert.deepEqual(cur.notes.find(n => n.id === 'ga9-shared').refs.pathCases, [c1]);
  const adminNote = cur.notes.find(n => n.id === 'ga9-admin');
  assert.deepEqual(adminNote.refs.pathCases, []);
  assert.deepEqual(adminNote.scopes, ['admin'], '마지막 상담 참조가 빠지면 path 스코프도 떼어 와일드카드를 막아야 함');
  assert.equal(cur.tags.includes('c2전용태그'), false);
  assert.equal(moved.tags.includes('c2전용태그'), true);
  assert.deepEqual(cur.tagScopes['공유태그'].refs.pathCases, [c1]);
});

test('GA10/CA4: 서로 다른 팀 프로젝트 2건 순차 오타 정정 시 분리 중에는 공유 메모가 막히고 재병합 뒤에는 양쪽 담당자 모두 다시 본다', async t => {
  const f = await fixture(t);
  const p1 = newProject(f, { title: 'GA10 P1', contact: 'tpyo@ga10.example.test', owner: 'pulse' });
  const p2 = newProject(f, { title: 'GA10 P2', contact: 'tpyo@ga10.example.test', owner: 'pulse2' });
  const u0 = f.projectCustomerId(p1.id);
  assert.equal(f.projectCustomerId(p2.id), u0);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(u0))}/notes`, { user: 'admin', body: { text: '양팀 공유 메모', tags: ['양팀태그'] } })).status, 201);
  // 카드는 열려야 하고(200), 공유 메모 · 태그 노출 여부를 각각 본다 — 404를 「안 보임」으로 오인하지 않게
  const view = async (user, id) => {
    const res = await f.req(`/api/crm/customers/${enc(id)}`, { user });
    assert.equal(res.status, 200, `${user}는 ${id} 카드를 열 수 있어야 함`);
    assert.equal(JSON.stringify(res.data).includes('_detachedRefs'), false, '내부 복원 메타가 응답에 나가면 안 됨');
    return { note: res.data.customer.notes.some(n => n.text === '양팀 공유 메모'), tag: res.data.customer.tags.includes('양팀태그') };
  };
  const sees = async (user, id) => {
    const v = await view(user, id);
    return v.note && v.tag;
  };
  const hidesBoth = async (user, id) => {
    const v = await view(user, id);
    assert.equal(v.note, false, `${user}에게 공유 메모가 열리면 안 됨`);
    assert.equal(v.tag, false, `${user}에게 공유 태그가 열리면 안 됨`);
    return true;
  };
  assert.equal(await sees('pulse', u0), true);
  assert.equal(await sees('pulse2', u0), true);

  setContact(f, p1.id, 'typo@ga10.example.test');
  const d = f.projectCustomerId(p1.id);
  assert.notEqual(d, u0);
  assert.equal(await hidesBoth('pulse', d), true, '분리 중에는 P1 담당자에게 공유 메모·태그가 열리면 안 됨');
  assert.equal((await f.req(`/api/crm/customers/${enc(u0)}`, { user: 'pulse' })).status, 404);
  assert.equal(await sees('pulse2', u0), true);
  const detached = f.app.store.get('crmCustomerProfiles', u0).notes.find(n => n.text === '양팀 공유 메모');
  assert.deepEqual(detached.refs.projects, [p2.id]);
  assert.deepEqual(detached._detachedRefs, { projects: [p1.id], pathCases: [] }, "'clients' 스코프에서 떼어 낸 ID만 단순 배열로 기록");

  setContact(f, p2.id, 'typo@ga10.example.test');
  assert.equal(f.projectCustomerId(p2.id), d);
  assert.equal(f.app.store.get('crmCustomerProfiles', u0).mergedInto, d);
  assert.equal(await sees('pulse', d), true, '재병합 뒤 P1 담당자는 공유 메모·태그를 다시 봐야 함');
  assert.equal(await sees('pulse2', d), true, '재병합 뒤 P2 담당자도 공유 메모·태그를 봐야 함');
  const restored = f.app.store.get('crmCustomerProfiles', d).notes.find(n => n.text === '양팀 공유 메모');
  assert.deepEqual([...restored.refs.projects].sort(), [p1.id, p2.id].sort());
  assert.equal(Object.hasOwn(restored, '_detachedRefs'), false);
  const list = await f.req('/api/crm/customers', { user: 'pulse' });
  assert.equal(JSON.stringify(list.data).includes('_detachedRefs'), false);
});

test('GA12: 문의 복호화가 실패해도 기존 고객 연결과 lastIdentityKey · 색인을 보존한다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });
  f.app.crmHub.syncAllEntities();
  const ownerKey = customerKeyFor({ email: 'owner@hanok-bakery.example.test' });
  const link = store.all('crmEntityLinks').find(l => l.entityType === 'inquiry' && l.lastIdentityKey === ownerKey);
  assert.ok(link);
  const row = store.get('websiteInquiries', link.entityId);
  store.put('websiteInquiries', row.id, { ...row, payload: Buffer.from('broken-payload-for-ga12-test-only').toString('base64') });
  store.put('websiteInquiries', 'ga12-unreadable-new', { id: 'ga12-unreadable-new', payload: 'AAAA', classification: { category: 'other' }, status: 'new', createdAt: f.nowIso() });
  f.app.crmHub.syncAllEntities();
  const after = store.get('crmEntityLinks', 'inquiry:' + row.id);
  assert.equal(after.customerId, link.customerId, '복호화 실패를 이메일 삭제로 보고 연결을 바꾸면 안 됨');
  assert.equal(after.lastIdentityKey, ownerKey);
  assert.equal(store.get('crmIdentityIndex', ownerKey)?.customerId, link.customerId);
  const fresh = store.get('crmEntityLinks', 'inquiry:ga12-unreadable-new');
  assert.match(fresh?.customerId || '', CRM_ID, '새 미연결 행은 단독 고객으로 묶여야 함');
  assert.equal(fresh.lastIdentityKey, '');
  assert.equal(f.app.crmHub.syncAllEntities(), 0);
});

test('GA13/GA14: 구 프로필 없는 SYNK ID 미보유 PATH 상담의 synk:<caseId> 조회와 17회 이상 연속 병합 리디렉션이 풀린다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  // PATH 상담함은 PATH 역할자나 회사 주인만 읽으므로 관리자를 회사 주인으로 둔다
  recordWorkspaceOwner(store, f.users.admin, { at: f.nowIso(), setBy: f.users.admin.id });
  const caseId = 'case-ga13-nosynk1';
  const body = { tasks: [], messages: [], deadline: null, mode: 'chat', lang: 'ko', age: null, brief_ko: { wants: 'SYNK ID 없는 상담' } };
  store.put('pathCases', caseId, { id: caseId, synkUserId: '', status: 'new', kind: 'visa', payload: store.encrypt(body), revision: 1, createdAt: f.nowIso(), updatedAt: f.nowIso() });
  f.app.crmHub.syncAllEntities();
  const caseCustomer = f.app.crmHub.resolveCustomerId(store.get('crmEntityLinks', 'path:' + caseId).customerId);
  const viaSynk = await f.req(`/api/crm/customers/${enc('synk:' + caseId)}`, { user: 'admin' });
  assert.equal(viaSynk.status, 200, 'synk:<caseId> 구 키가 PATH 상담 링크로 풀려야 함');
  assert.equal(viaSynk.data.customer.key, caseCustomer);

  const p = newProject(f, { title: 'GA14 프로젝트', contact: 'chain@ga14.example.test' });
  const finalId = f.projectCustomerId(p.id);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(finalId))}/notes`, { user: 'pulse', body: { text: '사슬 끝 메모' } })).status, 201);
  const chain = Array.from({ length: 20 }, () => 'crm:' + randomUUID());
  chain.forEach((id, i) => store.put('crmCustomerProfiles', id, { key: id, mergedInto: chain[i + 1] || finalId, updatedAt: f.nowIso() }));
  assert.equal(f.app.crmHub.resolveCustomerId(chain[0]), finalId, '20단 리디렉션도 끝까지 풀려야 함');
  store.put('crmEntityLinks', 'project:' + p.id, { ...store.get('crmEntityLinks', 'project:' + p.id), customerId: chain[0] });
  const viaOld = await f.req(`/api/crm/customers/${enc(chain[0])}`, { user: 'pulse' });
  assert.equal(viaOld.status, 200);
  assert.equal(viaOld.data.customer.key, finalId);
  assert.equal(store.get('crmEntityLinks', 'project:' + p.id).customerId, finalId, '동기화가 링크를 최종 고객으로 고쳐야 함');
  // 순환 툼스톤도 무한 반복하지 않는다
  const loopA = 'crm:' + randomUUID(), loopB = 'crm:' + randomUUID();
  store.put('crmCustomerProfiles', loopA, { key: loopA, mergedInto: loopB });
  store.put('crmCustomerProfiles', loopB, { key: loopB, mergedInto: loopA });
  assert.match(f.app.crmHub.resolveCustomerId(loopA), CRM_ID);
});

test('GA15/GA16: 변경 없는 문의 120건 조회는 동기화 단계 복호화 0회이고 같은 이메일 200건 동기화는 선형으로 끝난다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  for (let i = 0; i < 120; i++) {
    const id = 'ga16-inq-' + String(i).padStart(4, '0');
    store.put('websiteInquiries', id, { id, payload: store.encrypt({ email: `buyer${i}@ga16.example.test` }), classification: { category: 'pulse' }, status: 'new', createdAt: f.nowIso() });
  }
  const p = newProject(f, { title: 'GA16 프로젝트', contact: 'buyer0@ga16.example.test' });
  const svc = restartCrm(f, { websiteInquiries: null });
  const projId = f.projectCustomerId(p.id);
  let decrypts = 0;
  const decrypt = store.decrypt;
  store.decrypt = function counted(...args) { decrypts++; return decrypt.apply(this, args); };
  try {
    assert.equal(svc.listCustomers(f.users.admin).items.some(row => row.key === projId), true);
    assert.equal(svc.getCustomer(f.users.pulse, projId).customer.key, projId);
    assert.equal(svc.syncAllEntities(), 0);
  } finally {
    store.decrypt = decrypt;
  }
  assert.equal(decrypts, 0, '원본이 그대로인 문의는 동기화 때 복호화하지 않아야 함');
  const inq0 = store.get('websiteInquiries', 'ga16-inq-0000');
  assert.equal(f.app.crmHub.resolveCustomerId(store.get('crmEntityLinks', 'inquiry:ga16-inq-0000').customerId), projId);
  store.put('websiteInquiries', inq0.id, { ...inq0, payload: store.encrypt({ email: 'changed@ga16.example.test' }) });
  store.decrypt = function counted(...args) { decrypts++; return decrypt.apply(this, args); };
  try {
    assert.ok(svc.syncAllEntities() > 0);
  } finally {
    store.decrypt = decrypt;
  }
  assert.equal(decrypts, 1, '원본이 바뀐 문의만 다시 복호화해야 함');
  assert.equal(store.get('crmEntityLinks', 'inquiry:' + inq0.id).lastIdentityKey, customerKeyFor({ email: 'changed@ga16.example.test' }));

  // GA15: 같은 이메일 프로젝트 200건 동기화는 고객 프로필 조회 수가 엔티티 수에 비례해야 한다(O(N²) 스캔 없음)
  const base = store.get('clientProjects', p.id);
  const bulk = [];
  for (let i = 0; i < 200; i++) {
    const id = randomUUID();
    bulk.push(id);
    store.put('clientProjects', id, { ...base, id, title: 'GA15 대량 ' + i, contact: 'same@ga15.example.test' });
  }
  let profileGets = 0;
  const get = store.get;
  store.get = function counted(kind, ...rest) { if (kind === 'crmCustomerProfiles') profileGets++; return get.call(this, kind, ...rest); };
  const started = Date.now();
  try {
    assert.ok(svc.syncAllEntities() >= 200);
  } finally {
    store.get = get;
  }
  const entityCount = 120 + store.all('clientProjects').length;
  assert.ok(profileGets < entityCount * 20, `프로필 조회 ${profileGets}회는 엔티티 수(${entityCount})에 비례해야 함`);
  assert.ok(Date.now() - started < 10000);
  const owners = new Set(bulk.map(id => f.projectCustomerId(id)));
  assert.equal(owners.size, 1, '같은 이메일 200건은 한 고객으로 묶여야 함');
});

// ── crm-uuid-20261207-r2 재검수 회귀 시험 ─────────────────────────────

test('R2 GA1: 원래 admin 스코프뿐이던 메모 · 태그는 분리 뒤 재병합돼도 clients 권한이 새로 생기지 않는다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const p1 = newProject(f, { title: 'R2GA1 P1', contact: 'shared@r2ga1.example.test' });
  const p2 = newProject(f, { title: 'R2GA1 P2', contact: 'shared@r2ga1.example.test' });
  const u = f.projectCustomerId(p1.id);
  assert.equal(f.projectCustomerId(p2.id), u);
  const at = f.nowIso();
  store.put('crmCustomerProfiles', u, {
    key: u, displayName: '', revision: 1, createdAt: at, updatedAt: at,
    notes: [
      { id: 'r2ga1-admin', text: '관리자 전용 P2 메모', scopes: ['admin'], refs: { projects: [p2.id], pathCases: [] }, at },
      { id: 'r2ga1-clients', text: '담당자 P2 메모', scopes: ['clients'], refs: { projects: [p2.id], pathCases: ['case-x'] }, at },
    ],
    tags: ['관리자태그'],
    tagScopes: { 관리자태그: { scopes: ['admin'], refs: { projects: [p2.id], pathCases: [] } } },
  });
  setContact(f, p2.id, 'moved@r2ga1.example.test');
  assert.notEqual(f.projectCustomerId(p2.id), u);
  const split = store.get('crmCustomerProfiles', u);
  const adminNote = split.notes.find(n => n.id === 'r2ga1-admin');
  assert.deepEqual(adminNote.scopes, ['admin']);
  assert.equal(adminNote._detachedRefs, undefined, "clients 스코프가 없던 관리자 전용 메모는 분리 대상이 아님(정규화하면 참조가 비어 있음)");
  assert.equal(split.notes.some(n => n.id === 'r2ga1-clients'), false, 'P2만 참조하던 clients 메모는 P2 고객으로 옮겨짐(path 스코프 없는 pathCases 참조는 무시)');
  assert.equal(store.get('crmCustomerProfiles', f.projectCustomerId(p2.id)).notes.some(n => n.id === 'r2ga1-clients'), true);
  assert.equal(split.tagScopes['관리자태그']._detachedRefs, undefined);

  setContact(f, p2.id, 'shared@r2ga1.example.test');
  assert.equal(f.projectCustomerId(p2.id), u, '재병합');
  const merged = store.get('crmCustomerProfiles', u);
  const adminAfter = merged.notes.find(n => n.id === 'r2ga1-admin');
  assert.deepEqual(adminAfter.scopes, ['admin'], '재병합이 clients 권한을 승격하면 안 됨');
  assert.deepEqual(adminAfter.refs.projects, [], "불변식 3: 'clients' 스코프가 없는 관리자 전용 메모는 refs.projects가 비어 있어야 함");
  assert.equal(adminAfter._detachedRefs, undefined);
  const clientsAfter = merged.notes.find(n => n.id === 'r2ga1-clients');
  assert.deepEqual(clientsAfter.scopes, ['clients'], '실제로 뗐던 clients는 되돌린다');
  assert.deepEqual(merged.tagScopes['관리자태그'].scopes, ['admin']);
  const pulseView = await f.req(`/api/crm/customers/${enc(u)}`, { user: 'pulse' });
  assert.equal(pulseView.status, 200);
  assert.equal(pulseView.data.customer.notes.some(n => n.id === 'r2ga1-admin'), false, '직원에게 관리자 메모가 열리면 안 됨');
  assert.equal(pulseView.data.customer.tags.includes('관리자태그'), false);
  const adminView = await f.req(`/api/crm/customers/${enc(u)}`, { user: 'admin' });
  assert.equal(adminView.data.customer.notes.every(n => !('_detachedRefs' in n)), true, '_detachedRefs는 응답에 나가면 안 됨');
});

test('R2 GA9/A3: 다른 고객에 묶인 엔티티가 같은 이메일로 대기 중이어도 저장 훅이 떠난 고객의 구 색인을 정리해 오병합하지 않는다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const p = newProject(f, { title: 'R2GA9 P', contact: 'a@r2ga9.example.test' });
  const q = newProject(f, { title: 'R2GA9 Q', contact: 'c@r2ga9.example.test' });
  const uA = f.projectCustomerId(p.id), uC = f.projectCustomerId(q.id);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(uA))}/notes`, { user: 'pulse', body: { text: 'A 고객 메모' } })).status, 201);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(uC))}/notes`, { user: 'pulse', body: { text: 'C 고객 메모' } })).status, 201);
  const keyA = customerKeyFor({ email: 'a@r2ga9.example.test' });
  // Q(C 고객)의 원본만 A로 바뀌어 동기화 대기 중
  store.put('clientProjects', q.id, { ...store.get('clientProjects', q.id), contact: 'a@r2ga9.example.test' });
  setContact(f, p.id, 'b@r2ga9.example.test');
  assert.equal(f.projectCustomerId(p.id), uA);
  assert.equal(store.get('crmIdentityIndex', keyA), null, '다른 고객에 묶인 Q는 A 고객의 구 색인을 붙잡지 못해야 함');
  assert.equal((await f.req('/api/crm/customers', { user: 'admin' })).status, 200);
  assert.equal(f.projectCustomerId(q.id), uC, 'Q는 C 고객에 남아야 함');
  assert.equal(store.get('crmCustomerProfiles', uC).mergedInto, undefined, 'C 고객이 A 고객으로 오병합되면 안 됨');
  assert.equal(store.get('crmCustomerProfiles', uA).mergedInto, undefined);
  assert.equal(store.get('crmIdentityIndex', keyA)?.customerId, uC);
});

test('R2 GA10/A4: 대문자 INQ: 키로도 문의 고객을 찾는다', async t => {
  const f = await fixture(t);
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });
  const inq = (await f.req('/api/website-inquiries')).data.items.find(i => i.email === 'owner@hanok-bakery.example.test');
  const expected = (await f.req(`/api/crm/customers/${enc('inq:' + inq.id)}`, { user: 'admin' })).data.customer.key;
  assert.match(expected, CRM_ID);
  const upper = await f.req(`/api/crm/customers/${enc('INQ:' + inq.id)}`, { user: 'admin' });
  assert.equal(upper.status, 200);
  assert.equal(upper.data.customer.key, expected);
  const allUpper = await f.req(`/api/crm/customers/${enc('INQ:' + inq.id.toUpperCase())}`, { user: 'admin' });
  assert.equal(allUpper.status, 200);
  assert.equal(allUpper.data.customer.key, expected);
});

test('R2 GA12: 양쪽 모두 프로필 문서가 없던 병합도 revision 1로 올라 병합 전 revision 0 쓰기를 409로 막는다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const p1 = newProject(f, { title: 'R2GA12 P1', contact: 'keep@r2ga12.example.test' });
  const p2 = newProject(f, { title: 'R2GA12 P2', contact: 'other@r2ga12.example.test' });
  const u1 = f.projectCustomerId(p1.id), u2 = f.projectCustomerId(p2.id);
  assert.equal(store.get('crmCustomerProfiles', u1), null);
  assert.equal(store.get('crmCustomerProfiles', u2), null);
  setContact(f, p2.id, 'keep@r2ga12.example.test');
  assert.equal(f.projectCustomerId(p2.id), u1);
  assert.equal(store.get('crmCustomerProfiles', u1).revision, 1, '미저장 양쪽 병합도 revision 1');
  assert.equal(store.get('crmCustomerProfiles', u2).mergedInto, u1);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(u1))}/notes`, { user: 'pulse', body: { text: '낡은 저장', revision: 0 } })).status, 409);
  assert.equal((await f.req(`/api/crm/customers/${enc(u2)}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: '낡은', revision: 0 } })).status, 409, '구 툼스톤 UUID · 구 revision 저장도 409');
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(u1))}/notes`, { user: 'pulse', body: { text: '새 저장', revision: 1 } })).status, 201);
});

test('R2 A1/GA2/GA13: 삭제된 엔티티를 먼저 해제하고 활성 엔티티 0개인 고아 고객의 색인은 새 고객을 가로채지 못한다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const p = newProject(f, { title: 'R2A1 삭제될 P', contact: 'gone@r2a1.example.test' });
  const uP = f.projectCustomerId(p.id);
  assert.equal((await f.req(`/api/crm/customers/${enc(f.canon(uP))}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: '삭제고객브랜드' } })).status, 200);
  const q = newProject(f, { title: 'R2A1 새 Q', contact: 'other@r2a1.example.test' });
  // Q는 아직 미연결이고 원본 이메일이 삭제된 P와 같아진 상태, P는 직접 삭제
  store.remove('crmEntityLinks', 'project:' + q.id);
  store.put('clientProjects', q.id, { ...store.get('clientProjects', q.id), contact: 'gone@r2a1.example.test' });
  store.remove('clientProjects', p.id);
  assert.equal((await f.req('/api/crm/customers', { user: 'admin' })).status, 200);
  assert.equal(store.get('crmEntityLinks', 'project:' + p.id), null, '삭제된 엔티티 링크는 해제');
  const uQ = f.projectCustomerId(q.id);
  assert.match(uQ, CRM_ID);
  assert.notEqual(uQ, uP, '활성 엔티티 0개인 고아 고객이 새 고객을 가로채면 안 됨');
  assert.equal(store.get('crmIdentityIndex', customerKeyFor({ email: 'gone@r2a1.example.test' }))?.customerId, uQ);
  const view = await f.req(`/api/crm/customers/${enc(uQ)}`, { user: 'pulse' });
  assert.equal(view.data.customer.brandKit.consented, false, '삭제 고객 브랜드 킷이 새 고객에 붙으면 안 됨');
  assert.equal(f.app.crmHub.syncAllEntities(), 0);
});

// ── crm-uuid-20261207-r3 4차(설계 관문 반영 최종판) 회귀 시험 ─────────────────────────────

const r3Inquiry = (store, id, email, at) => ({
  id,
  payload: store.encrypt({ email }),
  classification: { category: 'pulse' },
  status: 'new',
  createdAt: at,
  updatedAt: at,
});
// 테스트로 분류돼 숨겨진 문의의 휴면 링크(dormant)는 활성 연결로 보지 않는다(GA5)
const activeLinkOf = (store, entityKey) => {
  const link = store.get('crmEntityLinks', entityKey);
  return link && link.dormant !== true ? link : null;
};
const linkOwnerOf = (f, entityKey) => {
  const link = activeLinkOf(f.app.store, entityKey);
  return link ? f.app.crmHub.resolveCustomerId(link.customerId) : '';
};

test('R3 A4/A6/P1-6: 떼어 둔 참조는 엔티티별 스코프로 유지돼 관리자 전용 P2 복귀가 clients를 승격하지 않고, 순차 분리 뒤 P1만 돌아와도 복원된다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const pa = newProject(f, { title: 'R3A4 PA', contact: 'a@r3a4.example.test', owner: 'admin' });
  const p1 = newProject(f, { title: 'R3A4 P1', contact: 'a@r3a4.example.test', owner: 'pulse' });
  const pb = newProject(f, { title: 'R3A4 PB', contact: 'b@r3a4.example.test', owner: 'admin' });
  const p2 = newProject(f, { title: 'R3A4 P2', contact: 'b@r3a4.example.test', owner: 'pulse2' });
  const uA = f.projectCustomerId(pa.id), uB = f.projectCustomerId(pb.id);
  assert.equal(f.projectCustomerId(p1.id), uA);
  assert.equal(f.projectCustomerId(p2.id), uB);
  const at = PAST_AT;
  const profile = (key, note) => ({ schemaVersion: 2, key, displayName: '', revision: 1, createdAt: at, updatedAt: at, tags: [], tagScopes: {}, notes: [note] });
  // 같은 메모(id: r3a4-mix)의 사본: U_A에서는 P1 담당자용(clients), U_B에서는 P2에 대한 관리자 전용
  store.put('crmCustomerProfiles', uA, profile(uA, { id: 'r3a4-mix', text: '혼합 메모', scopes: ['clients', 'admin'], refs: { projects: [p1.id], pathCases: [] }, at }));
  store.put('crmCustomerProfiles', uB, profile(uB, { id: 'r3a4-mix', text: '혼합 메모', scopes: ['admin'], refs: { projects: [p2.id], pathCases: [] }, at }));
  setContact(f, p1.id, 'p1-away@r3a4.example.test');
  setContact(f, p2.id, 'p2-away@r3a4.example.test');
  assert.deepEqual(store.get('crmCustomerProfiles', uA).notes[0]._detachedRefs, { projects: [p1.id], pathCases: [] });
  assert.equal(store.get('crmCustomerProfiles', uB).notes[0]._detachedRefs, undefined, 'clients 스코프가 없던 관리자 전용 사본은 분리 대상이 아님');
  // 두 고객 병합: 같은 메모 사본은 하나로 합쳐지고 떼어 둔 참조는 엔티티 ID별로 따로 유지된다
  setContact(f, pa.id, 'b@r3a4.example.test');
  assert.equal(store.get('crmCustomerProfiles', uA).mergedInto, uB);
  const mergedNote = store.get('crmCustomerProfiles', uB).notes.filter(n => n.id === 'r3a4-mix');
  assert.equal(mergedNote.length, 1);
  assert.deepEqual(mergedNote[0]._detachedRefs, { projects: [p1.id], pathCases: [] }, "떼어 둔 참조에는 'clients'에서 뗀 P1만 있다");
  assert.deepEqual(mergedNote[0].refs.projects, [], '관리자 전용 사본의 P2 참조는 정규화로 사라진다');
  assert.deepEqual(mergedNote[0].scopes, ['admin']);
  const seesMix = async (user, id) => {
    const res = await f.req(`/api/crm/customers/${enc(id)}`, { user });
    return res.status === 200 && res.data.customer.notes.some(n => n.id === 'r3a4-mix');
  };
  // P2만 돌아옴: 원래 관리자 전용이던 P2가 clients를 승격시키면 안 된다
  setContact(f, p2.id, 'b@r3a4.example.test');
  assert.equal(f.projectCustomerId(p2.id), uB);
  const afterP2 = store.get('crmCustomerProfiles', uB).notes.find(n => n.id === 'r3a4-mix');
  assert.equal((afterP2.scopes || []).includes('clients'), false, 'P2 복귀만으로 clients가 생기면 안 됨');
  assert.equal(await seesMix('pulse2', uB), false, 'P2 담당자에게 관리자 전용 메모가 열리면 안 됨');
  // 이어서 P1도 돌아옴: P1 담당자만 보고 P2 담당자는 여전히 못 본다
  setContact(f, p1.id, 'b@r3a4.example.test');
  assert.equal(f.projectCustomerId(p1.id), uB);
  const afterBoth = store.get('crmCustomerProfiles', uB).notes.find(n => n.id === 'r3a4-mix');
  assert.equal(afterBoth.scopes.includes('clients'), true);
  assert.deepEqual(afterBoth.refs.projects, [p1.id], '원래 관리자 전용이던 P2는 clients 열람 참조에 들어가면 안 됨');
  assert.equal(afterBoth._detachedRefs, undefined);
  assert.equal(await seesMix('pulse', uB), true, 'P1 담당자는 다시 봐야 함');
  assert.equal(await seesMix('pulse2', uB), false, 'P1 → P2 순서로 둘 다 돌아와도 P2 담당자는 못 봐야 함');
  assert.equal(await seesMix('admin', uB), true);

  // P1-6: 순차 분리(Q1 → Q2) 뒤 Q1만 돌아와도 clients가 복원된다
  const q0 = newProject(f, { title: 'R3A6 Q0', contact: 'q@r3a6.example.test', owner: 'admin' });
  const q1 = newProject(f, { title: 'R3A6 Q1', contact: 'q@r3a6.example.test', owner: 'pulse' });
  const q2 = newProject(f, { title: 'R3A6 Q2', contact: 'q@r3a6.example.test', owner: 'pulse2' });
  const uQ = f.projectCustomerId(q0.id);
  assert.equal(f.projectCustomerId(q2.id), uQ);
  store.put('crmCustomerProfiles', uQ, profile(uQ, { id: 'r3a6-seq', text: '순차 메모', scopes: ['clients'], refs: { projects: [q1.id, q2.id], pathCases: [] }, at }));
  setContact(f, q1.id, 'q1-away@r3a6.example.test');
  setContact(f, q2.id, 'q2-away@r3a6.example.test');
  const seqSplit = store.get('crmCustomerProfiles', uQ).notes.find(n => n.id === 'r3a6-seq');
  assert.deepEqual(seqSplit.scopes, []);
  assert.deepEqual(seqSplit._detachedRefs, { projects: [q1.id, q2.id], pathCases: [] });
  setContact(f, q1.id, 'q@r3a6.example.test');
  assert.equal(f.projectCustomerId(q1.id), uQ);
  const seqBack = store.get('crmCustomerProfiles', uQ).notes.find(n => n.id === 'r3a6-seq');
  assert.deepEqual(seqBack.scopes, ['clients'], 'Q1만 돌아와도 clients가 복원되어야 함');
  assert.deepEqual(seqBack.refs.projects, [q1.id]);
  assert.deepEqual(seqBack._detachedRefs, { projects: [q2.id], pathCases: [] });
  const q1View = await f.req(`/api/crm/customers/${enc(uQ)}`, { user: 'pulse' });
  assert.equal(q1View.data.customer.notes.some(n => n.id === 'r3a6-seq'), true);
});


// ── crm-uuid 5차(구조 단순화 최종판) 회귀 시험: 스코프 결속 참조 · 휴면 태그 · 조기 색인 삭제 금지 · 정규 키 쓰기 ─────────────────

// 카드는 반드시 열려야 한다(200) — 비노출 검증이 404를 「안 보임」으로 오인하지 않게 상태를 먼저 단언한다
const seesOn = async (f, user, id, pick) => {
  const res = await f.req(`/api/crm/customers/${enc(id)}`, { user });
  assert.equal(res.status, 200, `${user}는 ${id} 카드를 열 수 있어야 함`);
  return Boolean(pick(res.data.customer));
};

test('A1/GA5: P1 → P2 순차 분리 중 휴면 태그는 관리자 포함 화면에서 숨고 원본에 보존되며, 다른 태그 저장에도 지워지지 않고, P1만 돌아와도 메모와 태그가 복원된다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const p0 = newProject(f, { title: 'A1 P0', contact: 's@a1.example.test', owner: 'pulse2' });
  const p1 = newProject(f, { title: 'A1 P1', contact: 's@a1.example.test', owner: 'pulse' });
  const p2 = newProject(f, { title: 'A1 P2', contact: 's@a1.example.test', owner: 'pulse' });
  const u = f.projectCustomerId(p0.id);
  assert.equal(f.projectCustomerId(p1.id), u);
  assert.equal(f.projectCustomerId(p2.id), u);
  const at = PAST_AT;
  const shared = { scopes: ['clients'], refs: { projects: [p1.id, p2.id], pathCases: [] } };
  store.put('crmCustomerProfiles', u, {
    schemaVersion: 2, key: u, displayName: '', revision: 1, createdAt: at, updatedAt: at,
    notes: [{ id: 'a1-note', text: 'P1 · P2 공유 메모', ...shared, at }],
    tags: ['공유태그'],
    tagScopes: { 공유태그: shared },
  });
  const hasTag = c => c.tags.includes('공유태그');
  const hasNote = c => c.notes.some(n => n.id === 'a1-note');
  assert.equal(await seesOn(f, 'pulse', u, hasTag), true);

  setContact(f, p1.id, 'p1-away@a1.example.test');
  setContact(f, p2.id, 'p2-away@a1.example.test');
  assert.notEqual(f.projectCustomerId(p1.id), u);
  assert.notEqual(f.projectCustomerId(p2.id), u);
  assert.equal(f.projectCustomerId(p0.id), u);
  const dormant = store.get('crmCustomerProfiles', u);
  // R4 A2/A3: 모든 참조가 떨어진 태그는 활성 tags/tagScopes에서 빠져 dormantTagCohorts에 격리 보존된다
  assert.equal(dormant.tags.includes('공유태그'), false, '휴면 태그는 활성 태그 목록에 두지 않음');
  assert.equal(Object.hasOwn(dormant.tagScopes, '공유태그'), false);
  assert.deepEqual(dormant.dormantTagCohorts, [{ tag: '공유태그', refs: { projects: [p1.id, p2.id], pathCases: [] } }], '모든 참조가 떨어져도 휴면 태그는 원본 코호트에 남아야 함');
  assert.deepEqual(dormant.notes.find(n => n.id === 'a1-note')._detachedRefs, { projects: [p1.id, p2.id], pathCases: [] });
  assert.equal(await seesOn(f, 'admin', u, hasTag), false, '휴면 태그는 관리자 화면에서도 숨김');
  assert.equal(await seesOn(f, 'pulse2', u, hasTag), false, 'P0 담당자에게도 숨김');
  assert.equal(await seesOn(f, 'pulse2', u, hasNote), false, 'P0 담당자에게 공유 메모가 열리면 안 됨');
  const list = await f.req('/api/crm/customers', { user: 'admin' });
  assert.equal(list.data.items.find(row => row.key === u).tags.includes('공유태그'), false);

  // updateScopedTags: 관리자 · P0 담당자가 다른 태그를 저장해도 휴면 태그는 보존된다
  const adminSave = await f.req(`/api/crm/customers/${enc(u)}/notes`, { user: 'admin', body: { text: '관리자 태그 저장', tags: ['관리자새태그'] } });
  assert.equal(adminSave.status, 201);
  assert.equal(adminSave.data.profile.tags.includes('공유태그'), false, '저장 응답에도 휴면 태그는 나가지 않음');
  const p0Save = await f.req(`/api/crm/customers/${enc(u)}/notes`, { user: 'pulse2', body: { text: 'P0 태그 저장', tags: [] } });
  assert.equal(p0Save.status, 201);
  const kept = store.get('crmCustomerProfiles', u);
  assert.deepEqual(kept.dormantTagCohorts, [{ tag: '공유태그', refs: { projects: [p1.id, p2.id], pathCases: [] } }], '다른 태그 저장이 휴면 태그를 지우면 안 됨');
  assert.equal(JSON.stringify(adminSave.data).includes('dormantTagCohorts'), false, '휴면 코호트는 응답에 나가지 않음');

  // P1만 돌아와도 메모와 태그가 모두 살아난다(P2는 계속 떼어 둔 상태)
  setContact(f, p1.id, 's@a1.example.test');
  assert.equal(f.projectCustomerId(p1.id), u);
  const back = store.get('crmCustomerProfiles', u);
  assert.equal(Object.hasOwn(back, 'dormantTagCohorts'), false, '복원된 코호트는 정리됨');
  assert.deepEqual(back.tagScopes['공유태그'].scopes, ['clients']);
  assert.deepEqual(back.tagScopes['공유태그'].refs.projects, [p1.id]);
  assert.deepEqual(back.tagScopes['공유태그']._detachedRefs, { projects: [p2.id], pathCases: [] });
  assert.deepEqual(back.notes.find(n => n.id === 'a1-note').refs.projects, [p1.id]);
  assert.equal(await seesOn(f, 'pulse', u, hasTag), true, 'P1 담당자에게 태그가 복원돼야 함');
  assert.equal(await seesOn(f, 'pulse', u, hasNote), true, 'P1 담당자에게 메모가 복원돼야 함');
  assert.equal(await seesOn(f, 'admin', u, hasTag), true);
  assert.equal(await seesOn(f, 'pulse2', u, hasTag), false, 'P0 담당자는 여전히 P1 전용 참조 태그를 못 봄');
});

test('GA7/GA13/GA15: 관리자 전용 메모 · 태그(직접 넣은 refs: [P2] 포함)와 clients 메모 · 태그는 어떤 순서로 분리 · 복귀 · 병합해도 P2 담당자에게 열리지 않는다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const at = PAST_AT;
  const seed = (id, notes, tagMeta) => store.put('crmCustomerProfiles', id, {
    schemaVersion: 2, key: id, displayName: '', revision: 1, createdAt: at, updatedAt: at, notes, tags: ['T'], tagScopes: { T: tagMeta },
  });
  const hasM1 = c => c.notes.some(n => n.id === 'm1');
  const hasT = c => c.tags.includes('T');
  const scenario = async (label, run) => {
    const x1 = `x1-${label}@ga7.example.test`, x2 = `x2-${label}@ga7.example.test`;
    const p1 = newProject(f, { title: `GA7 ${label} P1`, contact: x1, owner: 'pulse' });
    const p2 = newProject(f, { title: `GA7 ${label} P2`, contact: x2, owner: 'pulse2' });
    const pa = newProject(f, { title: `GA7 ${label} PA`, contact: x2, owner: 'admin' });
    const u1 = f.projectCustomerId(p1.id), u2 = f.projectCustomerId(p2.id);
    assert.notEqual(u1, u2);
    assert.equal(f.projectCustomerId(pa.id), u2);
    seed(u1, [{ id: 'm1', text: '혼합 메모', scopes: ['clients'], refs: { projects: [p1.id], pathCases: [] }, at }],
      { scopes: ['clients'], refs: { projects: [p1.id], pathCases: [] } });
    // 저장소에 직접 들어간 비정규 모양(refs 배열 · admin 스코프의 projects 참조)도 정규화로 무시돼야 한다
    seed(u2, [{ id: 'm1', text: '혼합 메모', scopes: ['admin'], refs: [p2.id], at }, { id: 'm1b', text: '관리자 P2 메모', scopes: ['admin'], refs: { projects: [p2.id], pathCases: [] }, at }],
      { scopes: ['admin'], refs: { projects: [p2.id], pathCases: [] } });
    await run({ p1, p2, pa, x1, x2 });
    const final = f.projectCustomerId(p2.id);
    assert.equal(f.projectCustomerId(p1.id), final, label + ': 결국 한 고객으로 병합');
    const doc = store.get('crmCustomerProfiles', final);
    const m1 = doc.notes.filter(n => n.id === 'm1');
    assert.equal(m1.length, 1, label + ': 같은 메모 사본은 하나');
    assert.deepEqual([...m1[0].scopes].sort(), ['admin', 'clients'], label);
    assert.deepEqual(m1[0].refs.projects, [p1.id], label + ': P2가 clients 열람 참조에 들어가면 안 됨');
    assert.deepEqual(doc.tagScopes.T.refs.projects, [p1.id], label);
    assert.equal(await seesOn(f, 'pulse2', final, hasM1), false, label + ': P2 담당자에게 메모가 열리면 안 됨');
    assert.equal(await seesOn(f, 'pulse2', final, hasT), false, label + ': P2 담당자에게 태그가 열리면 안 됨');
    assert.equal(await seesOn(f, 'pulse2', final, c => c.notes.some(n => n.id === 'm1b')), false, label + ': 관리자 전용 P2 메모');
    assert.equal(await seesOn(f, 'pulse', final, hasM1), true, label + ': P1 담당자는 계속 봄');
    assert.equal(await seesOn(f, 'pulse', final, hasT), true, label);
    assert.equal(await seesOn(f, 'admin', final, hasM1), true, label);
  };
  // 직접 병합(P2 쪽 고객이 P1 고객으로)
  await scenario('direct', async ({ p2, pa, x1 }) => {
    setContact(f, p2.id, x1);
    setContact(f, pa.id, x1);
  });
  // P2가 먼저 떠났다 복귀한 뒤 병합
  await scenario('p2-first', async ({ p2, pa, x1, x2 }) => {
    setContact(f, p2.id, 'away-' + x2);
    setContact(f, p2.id, x2);
    setContact(f, p2.id, x1);
    setContact(f, pa.id, x1);
  });
  // P1 → P2 방향 병합(P1 고객이 P2 고객으로)
  await scenario('p1-to-p2', async ({ p1, x2 }) => {
    setContact(f, p1.id, x2);
  });
  // P2 → P1 방향, 분리 · 복귀를 섞은 순서
  await scenario('mixed', async ({ p1, p2, pa, x1, x2 }) => {
    setContact(f, p1.id, 'away-' + x1);
    setContact(f, p1.id, x1);
    setContact(f, pa.id, x1);
    setContact(f, p2.id, x1);
    assert.equal(f.projectCustomerId(p1.id), f.projectCustomerId(p2.id));
    assert.ok(x2);
  });
});

// GA8 공통 준비: 같은 고객 U1에 email:A 문의 I1과 활성 프로젝트 P1(email:A)이 묶여 있다
async function ga8Setup(t, tag) {
  const f = await fixture(t);
  const { store } = f.app;
  const emailA = `a-${tag}@ga8r5.example.test`;
  store.put('websiteInquiries', `ga8-${tag}-i1`, r3Inquiry(store, `ga8-${tag}-i1`, emailA, f.nowIso()));
  const p1 = newProject(f, { title: `GA8 ${tag} P1`, contact: emailA, owner: 'pulse' });
  f.app.crmHub.syncAllEntities();
  const u1 = f.projectCustomerId(p1.id);
  assert.match(u1, CRM_ID);
  assert.equal(linkOwnerOf(f, `inquiry:ga8-${tag}-i1`), u1);
  assert.equal((await f.req(`/api/crm/customers/${enc(u1)}/brand-kit`, { user: 'admin', body: { consented: true, brandName: 'U1브랜드' } })).status, 200);
  const rawI1 = store.get('websiteInquiries', `ga8-${tag}-i1`);
  store.put('websiteInquiries', rawI1.id, { ...rawI1, classification: { ...rawI1.classification, isTest: true } });
  store.put('websiteInquiries', `ga8-${tag}-i2`, r3Inquiry(store, `ga8-${tag}-i2`, emailA, f.nowIso()));
  return { f, store, p1, u1, emailA, keyA: customerKeyFor({ email: emailA }), i2: `ga8-${tag}-i2` };
}

const ga8Expect = async ({ f, store, p1, u1, keyA, i2 }, label) => {
  assert.equal(activeLinkOf(store, 'inquiry:' + i2.replace('-i2', '-i1')), null, label + ': 테스트 분류된 I1 링크는 활성에서 해제(휴면)');
  assert.equal(linkOwnerOf(f, 'inquiry:' + i2), u1, label + ': 새 문의 I2는 U1에 남아야 함');
  const pOwner = f.projectCustomerId(p1.id);
  assert.match(pOwner, CRM_ID);
  assert.notEqual(pOwner, u1, label + ': 이메일이 바뀐 P1만 새 고객으로 분리');
  assert.equal(store.get('crmIdentityIndex', keyA)?.customerId, u1, label + ': email:A 색인은 U1을 유지');
  assert.equal(storedKit(store.get('crmCustomerProfiles', u1)).brandName, 'U1브랜드');
  assert.equal(f.app.crmHub.syncAllEntities(), 0, label + ': 다시 동기화해도 바뀔 것이 없어야 함');
};

test('GA8 일괄 동기화: I1 테스트 분류 + P1 A → B + 새 미연결 I2(email:A)가 한꺼번에 오면 I2는 U1에 남고 P1만 분리된다', async t => {
  const ctx = await ga8Setup(t, 'batch');
  const { store, p1 } = ctx;
  // 저장 훅 없이 원본만 바꾼다(순수 일괄 동기화 경로)
  store.put('clientProjects', p1.id, { ...store.get('clientProjects', p1.id), contact: 'b-batch@ga8r5.example.test' });
  assert.ok(ctx.f.app.crmHub.syncAllEntities() > 0);
  await ga8Expect(ctx, '일괄');
});

test('GA8 저장 훅: I1 테스트 분류 + 새 미연결 I2(email:A) 대기 중 P1을 A → B로 저장하면 I2는 U1에 남고 P1만 분리된다', async t => {
  const ctx = await ga8Setup(t, 'hook');
  setContact(ctx.f, ctx.p1.id, 'b-hook@ga8r5.example.test');
  // 저장 훅만으로 결과가 확정돼야 한다(아래 기대값 확인 전 별도 동기화 없음)
  assert.equal(linkOwnerOf(ctx.f, 'inquiry:' + ctx.i2), ctx.u1, '저장 훅이 I2를 U1에 먼저 묶어야 함');
  assert.notEqual(ctx.f.projectCustomerId(ctx.p1.id), ctx.u1);
  await ga8Expect(ctx, '저장 훅');
});

test('B1 저장 훅: 프로젝트 이메일 변경 직전에 복귀한 휴면 문의의 메모와 태그를 이전 이메일 고객에 병합한다', async t => {
  const f = await fixture(t);
  const { store, crmHub } = f.app;
  const email = 'before@b1-hook.example.test';
  const inquiry = r3Inquiry(store, 'b1-hook-inquiry', email, f.nowIso());
  const key = 'inquiry:' + inquiry.id;
  store.put('websiteInquiries', inquiry.id, inquiry);
  crmHub.syncAllEntities();
  const dormantId = linkOwnerOf(f, key);
  assert.match(dormantId, CRM_ID);
  const saved = await f.req(`/api/crm/customers/${enc(dormantId)}/notes`, {
    user: 'admin', body: { text: '휴면 문의 메모', tags: ['복귀태그'] },
  });
  assert.equal(saved.status, 201);
  store.put('websiteInquiries', inquiry.id, { ...inquiry, classification: { ...inquiry.classification, isTest: true } });
  crmHub.syncAllEntities();
  assert.equal(store.get('crmEntityLinks', key)?.dormant, true);

  const project = newProject(f, { title: 'B1 저장 훅', contact: email });
  const currentId = f.projectCustomerId(project.id);
  assert.match(currentId, CRM_ID);
  assert.notEqual(currentId, dormantId);
  // 문의를 복귀시킨 뒤 전체 동기화 없이 프로젝트 저장 훅만 실행한다.
  store.put('websiteInquiries', inquiry.id, inquiry);
  setContact(f, project.id, 'after@b1-hook.example.test');

  assert.equal(activeLinkOf(store, key)?.customerId, currentId);
  assert.equal(store.get('crmIdentityIndex', customerKeyFor({ email }))?.customerId, currentId);
  assert.notEqual(f.projectCustomerId(project.id), currentId);
  assert.equal(store.get('crmCustomerProfiles', dormantId)?.mergedInto, currentId);
  const profile = store.get('crmCustomerProfiles', currentId);
  assert.ok(profile.notes.some(note => note.text === '휴면 문의 메모'));
  assert.ok(profile.tags.includes('복귀태그'));
  assert.equal(crmHub.syncAllEntities(), 0);
});

// A3/A5/GA10 공통 준비: 무이메일 P0 + email:A 문의 I1이 브랜드 킷 고객 U1에 묶인 뒤 I1이 테스트로 분류된다
async function a3Setup(t, tag) {
  const f = await fixture(t);
  const { store } = f.app;
  const emailA = `a-${tag}@a3r5.example.test`;
  const i1 = `a3-${tag}-i1`;
  store.put('websiteInquiries', i1, r3Inquiry(store, i1, emailA, f.nowIso()));
  const p0 = newProject(f, { title: `A3 ${tag} 전화번호 전용 P0`, contact: '010-5555-0000' });
  f.app.crmHub.syncAllEntities();
  const u1 = linkOwnerOf(f, 'inquiry:' + i1);
  assert.match(u1, CRM_ID);
  store.put('crmEntityLinks', 'project:' + p0.id, { ...store.get('crmEntityLinks', 'project:' + p0.id), customerId: u1 });
  f.app.crmHub.syncAllEntities();
  assert.equal(f.projectCustomerId(p0.id), u1);
  assert.equal((await f.req(`/api/crm/customers/${enc(u1)}/brand-kit`, { user: 'admin', body: { consented: true, brandName: 'U1전용브랜드' } })).status, 200);
  const keyA = customerKeyFor({ email: emailA });
  assert.equal(store.get('crmIdentityIndex', keyA)?.customerId, u1);
  const raw = store.get('websiteInquiries', i1);
  store.put('websiteInquiries', i1, { ...raw, classification: { ...raw.classification, isTest: true } });
  return { f, store, p0, u1, i1, emailA, keyA };
}

test('A3/A5/GA10 저장 훅: 테스트 분류된 문의 I1의 구 색인은 새 프로젝트 P_new(email:A) 저장 때 정리돼 새 UUID를 받는다', async t => {
  const { f, store, p0, u1, i1, emailA, keyA } = await a3Setup(t, 'hook');
  const pNew = newProject(f, { title: 'A3 새 고객 P_new', contact: emailA });
  const uNew = f.projectCustomerId(pNew.id);
  assert.match(uNew, CRM_ID);
  assert.notEqual(uNew, u1, '테스트 분류된 문의의 구 색인이 새 프로젝트를 U1에 붙이면 안 됨');
  assert.equal(activeLinkOf(store, 'inquiry:' + i1), null, '저장 훅이 대상 범위의 사라진 문의 링크를 활성에서 해제(휴면)');
  assert.equal(store.get('crmIdentityIndex', keyA)?.customerId, uNew);
  assert.equal(f.projectCustomerId(p0.id), u1, '무관한 P0 연결은 그대로');
  const view = await f.req(`/api/crm/customers/${enc(uNew)}`, { user: 'pulse' });
  assert.equal(view.status, 200);
  assert.equal(view.data.customer.brandKit.consented, false, 'U1 브랜드 킷이 새 고객에 붙으면 안 됨');
  assert.equal(f.app.crmHub.syncAllEntities(), 0);
});

test('A3/A5/GA10 일괄 동기화: 저장 훅 없이 새 미연결 문의 I2(email:A)가 들어와도 테스트 분류된 I1의 구 색인을 타지 않고 새 UUID를 받는다', async t => {
  const { f, store, p0, u1, i1, emailA, keyA } = await a3Setup(t, 'batch');
  store.put('websiteInquiries', 'a3-batch-i2', r3Inquiry(store, 'a3-batch-i2', emailA, f.nowIso()));
  assert.ok(f.app.crmHub.syncAllEntities() > 0);
  const uI2 = linkOwnerOf(f, 'inquiry:a3-batch-i2');
  assert.match(uI2, CRM_ID);
  assert.notEqual(uI2, u1, '새 문의가 원래 고객 U1과 섞이면 안 됨');
  assert.equal(activeLinkOf(store, 'inquiry:' + i1), null);
  assert.equal(store.get('crmIdentityIndex', keyA)?.customerId, uI2);
  assert.equal(f.projectCustomerId(p0.id), u1);
  assert.equal(storedKit(store.get('crmCustomerProfiles', u1)).brandName, 'U1전용브랜드');
  const view = await f.req(`/api/crm/customers/${enc(uI2)}`, { user: 'admin' });
  assert.equal(view.data.customer.brandKit.consented, false);
  assert.equal(f.app.crmHub.syncAllEntities(), 0);
});

test('GA9: 비정규 키(email: · synk: · proj: · inq: · name:) 쓰기는 권한과 무관하게 항상 400이고, 읽기는 살아 있는 키로 정규 crm:<uuid> 카드를 돌려준다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  recordWorkspaceOwner(store, f.users.admin, { at: f.nowIso(), setBy: f.users.admin.id });
  const p = newProject(f, { title: 'GA9R5 P', contact: 'g@ga9r5.example.test', owner: 'pulse' });
  const u = f.projectCustomerId(p.id);
  store.put('websiteInquiries', 'MixD', r3Inquiry(store, 'MixD', 'g@ga9r5.example.test', f.nowIso()));
  store.put('websiteInquiries', 'mixd', r3Inquiry(store, 'mixd', 'other@ga9r5.example.test', f.nowIso()));
  store.put('websiteInquiries', 'lowonly', r3Inquiry(store, 'lowonly', 'low@ga9r5.example.test', f.nowIso()));
  const caseId = 'case-ga9r5-synk01';
  const body = { tasks: [], messages: [], deadline: null, mode: 'chat', lang: 'ko', age: null, brief_ko: { wants: 'GA9 상담' } };
  store.put('pathCases', caseId, { id: caseId, synkUserId: 'synk-ga9r5-user', status: 'new', kind: 'visa', payload: store.encrypt(body), revision: 1, createdAt: f.nowIso(), updatedAt: f.nowIso() });
  f.app.crmHub.syncAllEntities();
  assert.equal(linkOwnerOf(f, 'inquiry:MixD'), u);
  const uLower = linkOwnerOf(f, 'inquiry:mixd'), uLow = linkOwnerOf(f, 'inquiry:lowonly'), uCase = linkOwnerOf(f, 'path:' + caseId);
  assert.notEqual(uLower, u);

  const nonCanonical = [
    customerKeyFor({ email: 'g@ga9r5.example.test' }),
    'synk:synk-ga9r5-user',
    'proj:' + p.id,
    'inq:MixD',
    'INQ:MixD',
    customerKeyFor({ name: '아무개' }),
    'email:' + '0'.repeat(24),
  ];
  for (const key of nonCanonical) {
    for (const user of ['pulse', 'pulse2', 'teacher', 'admin']) {
      const note = await f.req(`/api/crm/customers/${enc(key)}/notes`, { user, body: { text: '구 키 쓰기' } });
      assert.equal(note.status, 400, `${key} 메모 쓰기(${user})는 400`);
      const kit = await f.req(`/api/crm/customers/${enc(key)}/brand-kit`, { user, body: { consented: true, brandName: '구 키' } });
      assert.equal(kit.status, 400, `${key} 브랜드 킷 쓰기(${user})는 400`);
    }
  }
  assert.equal((store.get('crmCustomerProfiles', u)?.notes || []).length, 0, '비정규 키 쓰기는 아무것도 저장하지 않음');
  assert.equal((await f.req(`/api/crm/customers/${enc('bogus:1234')}/notes`, { user: 'pulse', body: { text: 'x' } })).status, 400);

  // 정규 키 쓰기: 권한 있으면 201, 없으면 404
  assert.equal((await f.req(`/api/crm/customers/${enc(u)}/notes`, { user: 'pulse', body: { text: '정규 키 메모' } })).status, 201);
  assert.equal((await f.req(`/api/crm/customers/${enc(u)}/notes`, { user: 'teacher', body: { text: '권한 밖' } })).status, 404);
  assert.equal((await f.req(`/api/crm/customers/${enc(u.toUpperCase().replace('CRM:', 'crm:'))}/notes`, { user: 'pulse', body: { text: '대문자 UUID' } })).status, 201, '대소문자만 다른 정규 키도 같은 고객');

  // 병합된 구 crm:<uuid> 툼스톤 키로 쓰면(R3 GA13) 툼스톤을 덮지도 최종 고객에 몰래 쓰지도 않고 409 — 새로고침 뒤 정규 키로 다시 쓴다
  const q = newProject(f, { title: 'GA9R5 Q', contact: 'q@ga9r5.example.test', owner: 'pulse' });
  const uq = f.projectCustomerId(q.id);
  setContact(f, q.id, 'g@ga9r5.example.test');
  assert.equal(store.get('crmCustomerProfiles', uq).mergedInto, u);
  const stale = await f.req(`/api/crm/customers/${enc(uq)}/notes`, { user: 'pulse', body: { text: '낡은 화면', revision: 0 } });
  assert.equal(stale.status, 409);
  const viaTomb = await f.req(`/api/crm/customers/${enc(uq)}/notes`, { user: 'pulse', body: { text: '툼스톤 키 메모' } });
  assert.equal(viaTomb.status, 409, '병합 툼스톤 키 쓰기는 409');
  assert.equal(store.get('crmCustomerProfiles', uq).mergedInto, u, '툼스톤은 그대로');
  assert.equal(JSON.stringify(store.get('crmCustomerProfiles', u)).includes('툼스톤 키 메모'), false);
  assert.equal((await f.req(`/api/crm/customers/${enc(uq)}/notes`, { user: 'teacher', body: { text: '권한 밖 툼스톤' } })).status, 404, '권한 밖이면 병합 여부와 무관하게 404');
  const viaCanon = await f.req(`/api/crm/customers/${enc(u)}/notes`, { user: 'pulse', body: { text: '정규 키 재시도' } });
  assert.equal(viaCanon.status, 201);
  assert.equal(viaCanon.data.profile.key, u);

  // 읽기: 살아 있는 키는 정규 카드
  const readAs = async (key, user = 'admin') => {
    const res = await f.req(`/api/crm/customers/${enc(key)}`, { user });
    return res.status === 200 ? res.data.customer.key : res.status;
  };
  assert.equal(await readAs(u), u);
  assert.equal(await readAs(uq), u, '툼스톤 키 읽기는 최종 고객');
  assert.equal(await readAs(customerKeyFor({ email: 'g@ga9r5.example.test' }), 'pulse'), u);
  assert.equal(await readAs('proj:' + p.id, 'pulse'), u);
  assert.equal(await readAs('inq:MixD'), u);
  assert.equal(await readAs('INQ:MixD'), u, '원형 ID가 소문자 동명 문의보다 우선');
  assert.equal(await readAs('inq:mixd'), uLower);
  assert.equal(await readAs('INQ:LOWONLY'), uLow, '원형 ID가 없으면 소문자로 폴백');
  assert.equal(await readAs('synk:synk-ga9r5-user'), uCase);
  assert.equal(await readAs('synk:' + caseId), uCase);
  assert.equal(await readAs(customerKeyFor({ name: '아무개' })), 404, 'name: 키는 조회 대상이 아님');
  assert.equal(await readAs('proj:' + p.id, 'teacher'), 404);
  assert.equal(await readAs('email:' + '0'.repeat(24)), 404);

  // 재기동은 쓰기 0건
  let writes = 0;
  const put = store.put, remove = store.remove;
  store.put = function counted(...args) { writes++; return put.apply(this, args); };
  store.remove = function counted(...args) { writes++; return remove.apply(this, args); };
  try {
    restartCrm(f);
  } finally {
    store.put = put;
    store.remove = remove;
  }
  assert.equal(writes, 0, '이미 맞춰진 저장소의 재기동은 쓰기 0건');
});

test('다른 이메일 프로젝트 200건의 일괄 이메일 정정 동기화는 엔티티 수에 비례하고 각 고객 UUID를 유지한다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const seedProj = newProject(f, { title: '대량 기준', contact: 'seed@bulk.example.test' });
  const base = store.get('clientProjects', seedProj.id);
  const bulk = [];
  for (let i = 0; i < 200; i++) {
    const id = randomUUID();
    bulk.push(id);
    store.put('clientProjects', id, { ...base, id, title: '대량 ' + i, contact: `before${i}@bulk.example.test` });
  }
  assert.ok(f.app.crmHub.syncAllEntities() >= 200);
  const before = new Map(bulk.map(id => [id, f.projectCustomerId(id)]));
  for (let i = 0; i < 200; i++) store.put('clientProjects', bulk[i], { ...store.get('clientProjects', bulk[i]), contact: `after${i}@bulk.example.test` });
  let gets = 0;
  const get = store.get;
  store.get = function counted(...args) { gets++; return get.apply(this, args); };
  const started = Date.now();
  try {
    assert.ok(f.app.crmHub.syncAllEntities() >= 200);
  } finally {
    store.get = get;
  }
  const entityCount = store.all('clientProjects').length + store.all('websiteInquiries').length + store.all('pathCases').length;
  assert.ok(gets < entityCount * 30, `저장소 조회 ${gets}회는 엔티티 수(${entityCount})에 비례해야 함`);
  assert.ok(Date.now() - started < 10000);
  for (const id of bulk) assert.equal(f.projectCustomerId(id), before.get(id), '단독 이메일 정정은 고객 UUID를 유지');
  assert.equal(store.get('crmIdentityIndex', customerKeyFor({ email: 'before7@bulk.example.test' })), null);
  assert.equal(store.get('crmIdentityIndex', customerKeyFor({ email: 'after7@bulk.example.test' }))?.customerId, before.get(bulk[7]));
});

test('성과 초안 미리보기가 publicationPackageId 및 checkpoints[].metrics(72시간 우선)에서 조회와 반응을 읽어 온다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const proj = newProject(f, { title: '성과 관측 프로젝트', contact: 'perf@obs.example.test' });
  store.put('clientProjects', proj.id, { ...store.get('clientProjects', proj.id), publicationPackageId: 'pkg-perf-1' });
  const svc = createCrmHubService({
    store,
    clientProjects: f.app.clientProjects,
    postPerformance: {
      observations: () => ({
        entries: [
          {
            id: 'obs-1',
            publicationPackageId: 'pkg-perf-1',
            checkpoints: [
              { hours: 24, status: 'recorded', metrics: { views: 4200, likes: 120, comments: 15, shares: 9 } },
              { hours: 72, status: 'recorded', metrics: { views: 18400, likes: 510, comments: 40, shares: 22 } },
            ],
          },
        ],
      }),
    },
    clock: () => f.nowIso(),
  });
  const preview = svc.performancePreview(f.users.admin, proj.id);
  assert.equal(preview.observed.matchedPosts, 1);
  assert.equal(preview.observed.views, 18400);
  assert.equal(preview.observed.reactions, 572);
  assert.equal(preview.suggested.views, 18400);
  assert.equal(preview.suggested.reactions, 572);
});

// ── crm-uuid-clean-20261207 r2 회귀 시험(GA1~GA10 · A1 · A2) ─────────────────────────────

test('r2 GA1: 한 트랜잭션에서 두 프로젝트 이메일을 맞교환해도 조기 병합 없이 각 고객 UUID와 브랜드 킷이 유지된다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const p1 = newProject(f, { title: 'r2GA1 P1', contact: 'a@r2ga1tx.example.test' });
  const p2 = newProject(f, { title: 'r2GA1 P2', contact: 'b@r2ga1tx.example.test' });
  const u1 = f.projectCustomerId(p1.id), u2 = f.projectCustomerId(p2.id);
  assert.notEqual(u1, u2);
  assert.equal((await f.req(`/api/crm/customers/${enc(u1)}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: 'r2GA1 A브랜드' } })).status, 200);
  assert.equal((await f.req(`/api/crm/customers/${enc(u2)}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: 'r2GA1 B브랜드' } })).status, 200);

  store.transaction(() => {
    setContact(f, p1.id, 'b@r2ga1tx.example.test');
    setContact(f, p2.id, 'a@r2ga1tx.example.test');
  });
  // 커밋 전 첫 저장(P1 → b)에서 P1이 u2에 조기 병합되지 않아야 한다
  assert.equal(store.get('crmCustomerProfiles', u1).mergedInto, undefined, '바깥 트랜잭션 중 조기 병합 금지');
  assert.equal(store.get('crmCustomerProfiles', u2).mergedInto, undefined);

  const list = await f.req('/api/crm/customers', { user: 'pulse' });
  assert.equal(list.status, 200);
  assert.equal(f.projectCustomerId(p1.id), u1, 'P1은 원래 UUID 유지');
  assert.equal(f.projectCustomerId(p2.id), u2, 'P2는 원래 UUID 유지');
  assert.equal(storedKit(store.get('crmCustomerProfiles', u1)).brandName, 'r2GA1 A브랜드');
  assert.equal(storedKit(store.get('crmCustomerProfiles', u2)).brandName, 'r2GA1 B브랜드');
  assert.equal(store.get('crmIdentityIndex', customerKeyFor({ email: 'b@r2ga1tx.example.test' }))?.customerId, u1);
  assert.equal(store.get('crmIdentityIndex', customerKeyFor({ email: 'a@r2ga1tx.example.test' }))?.customerId, u2);
  assert.equal(f.app.crmHub.syncAllEntities(), 0);

  // 서비스가 스스로 연 트랜잭션(자동 안내 postAutoReply)은 안에서는 훅이 건너뛰고, 커밋 직후 다시 불러 고객 연결을 맞춘다(전체 동기화 없이)
  const row = store.get('clientProjects', p1.id);
  const support = { id: 'r2ga1-support', text: '문의', visibility: 'customer', author: 'customer', action: 'support', at: f.nowIso(), resolved: false };
  store.put('clientProjects', p1.id, { ...row, contact: 'c@r2ga1tx.example.test', messages: [...row.messages, support] });
  const posted = f.app.clientProjects.postAutoReply(p1.id, { messageId: support.id, text: '자동 안내입니다' });
  assert.equal(posted.posted, true);
  assert.equal(store.get('crmEntityLinks', 'project:' + p1.id).lastIdentityKey, customerKeyFor({ email: 'c@r2ga1tx.example.test' }), '커밋 직후 훅이 새 이메일로 맞춰야 함');
  assert.equal(f.projectCustomerId(p1.id), u1, '단독 프로젝트의 이메일 변경은 UUID 유지');
});

test('r2 GA2: 다른 팀 프로젝트가 이메일 오입력으로 합쳐져도 남의 브랜드 킷을 보거나 덮지 못하고, 되돌리면 각자 킷이 온전히 돌아온다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const p1 = newProject(f, { title: 'r2GA2 P1', contact: 'kit@r2ga2.example.test', owner: 'pulse' });
  const pEvil = newProject(f, { title: 'r2GA2 P_evil', contact: 'evil@r2ga2.example.test', owner: 'pulse2' });
  const u1 = f.projectCustomerId(p1.id), uE = f.projectCustomerId(pEvil.id);
  assert.equal((await f.req(`/api/crm/customers/${enc(u1)}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: 'P1원래브랜드', colors: ['#112233'] } })).status, 200);
  assert.equal((await f.req(`/api/crm/customers/${enc(uE)}/brand-kit`, { user: 'pulse2', body: { consented: true, brandName: 'EVIL자기브랜드' } })).status, 200);

  setContact(f, pEvil.id, 'kit@r2ga2.example.test');
  assert.equal(f.projectCustomerId(pEvil.id), u1);
  assert.equal(store.get('crmCustomerProfiles', uE).mergedInto, u1);
  assert.equal(storedKitEntries(store.get('crmCustomerProfiles', u1)).filter(e => e.brandKit.consented).length, 2, '두 팀 킷이 범위별로 모두 보존');

  // P_evil 담당자(pulse2)는 자기 킷만 본다 — P1 킷은 비공개
  const evilView = await f.req(`/api/crm/customers/${enc(u1)}`, { user: 'pulse2' });
  assert.equal(evilView.status, 200);
  assert.equal(evilView.data.customer.brandKit.brandName, 'EVIL자기브랜드', '자기 팀 킷은 그대로 보임');
  assert.notEqual(evilView.data.customer.displayName, 'P1원래브랜드');
  assert.equal(JSON.stringify(evilView.data).includes('P1원래브랜드'), false);
  assert.equal(JSON.stringify(evilView.data).includes('#112233'), false);
  for (const field of ['brandKits', 'brandKitScope', 'brandKitAlternates']) assert.equal(JSON.stringify(evilView.data).includes(field), false, field + ' 내부 필드 비노출');
  const evilList = await f.req('/api/crm/customers?q=' + enc('P1원래브랜드'), { user: 'pulse2' });
  assert.equal(evilList.data.items.length, 0, '숨긴 브랜드 이름으로 검색 오라클이 생기면 안 됨');

  // pulse2의 동의 저장은 403 없이 자기 킷만 고친다(P1 킷 무손상)
  const own = await f.req(`/api/crm/customers/${enc(u1)}/brand-kit`, { user: 'pulse2', body: { consented: true, brandName: 'EVIL수정브랜드' } });
  assert.equal(own.status, 200);
  assert.equal(own.data.brandKit.brandName, 'EVIL수정브랜드');
  assert.equal(JSON.stringify(own.data).includes('P1원래브랜드'), false);
  // 구 툼스톤 키(uE)로 쓰면 409(툼스톤을 덮지 않음)
  assert.equal((await f.req(`/api/crm/customers/${enc(uE)}/brand-kit`, { user: 'pulse2', body: { consented: false } })).status, 409, '구 툼스톤 키로는 철회 · 덮어쓰기 불가');
  assert.equal(store.get('crmCustomerProfiles', uE).mergedInto, u1);
  const p1Kit = storedKitNamed(store.get('crmCustomerProfiles', u1), 'P1원래브랜드');
  assert.ok(p1Kit, 'P1 킷은 저장소에 그대로');
  assert.equal(p1Kit.brandKit.consented, true);
  assert.deepEqual(p1Kit.brandKit.colors, ['#112233']);
  assert.deepEqual(p1Kit.scope.refs.projects, [p1.id], 'P1 킷 범위가 P_evil로 넓어지면 안 됨');

  const ownerView = await f.req(`/api/crm/customers/${enc(u1)}`, { user: 'pulse' });
  assert.equal(ownerView.data.customer.brandKit.brandName, 'P1원래브랜드');
  assert.equal(JSON.stringify(ownerView.data).includes('EVIL수정브랜드'), false, 'P1 담당자에게도 다른 팀 킷은 비공개');
  assert.equal(JSON.stringify(ownerView.data).includes('brandKitScope'), false);
  const adminView = await f.req(`/api/crm/customers/${enc(u1)}`, { user: 'admin' });
  assert.equal(adminView.data.customer.brandKit.consented, true, '관리자는 항상 활성 킷을 본다');

  setContact(f, pEvil.id, 'evil@r2ga2.example.test');
  const dE = f.projectCustomerId(pEvil.id);
  assert.notEqual(dE, u1);
  const kept = store.get('crmCustomerProfiles', u1);
  assert.equal(storedKit(kept).brandName, 'P1원래브랜드', 'P1 브랜드 킷은 온전히 남음');
  assert.deepEqual(storedKit(kept).colors, ['#112233']);
  assert.equal(storedKitEntries(kept).length, 1, 'P_evil 킷은 원래 고객에 남지 않음');
  assert.equal(storedKit(store.get('crmCustomerProfiles', dE)).brandName, 'EVIL수정브랜드', 'P_evil 자기 킷만 돌아옴');
  const evilBack = await f.req(`/api/crm/customers/${enc(dE)}`, { user: 'pulse2' });
  assert.equal(evilBack.data.customer.brandKit.brandName, 'EVIL수정브랜드');
  assert.equal((await f.req(`/api/crm/customers/${enc(u1)}`, { user: 'pulse2' })).status, 404);
});

test('r2 GA3: 파생 키 조회는 호출자에게 보이는 기록 안에서만 찾아 권한 밖 문의 ID는 404다', async t => {
  const f = await fixture(t);
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });
  const inq = (await f.req('/api/website-inquiries')).data.items.find(i => i.email === 'owner@hanok-bakery.example.test');
  const p = newProject(f, { title: 'r2GA3 프로젝트', contact: 'owner@hanok-bakery.example.test', owner: 'pulse' });
  f.app.crmHub.syncAllEntities();
  const u = f.projectCustomerId(p.id);
  assert.equal(linkOwnerOf(f, 'inquiry:' + inq.id), u, '관리자 문의와 담당자 프로젝트가 한 고객');
  assert.equal((await f.req(`/api/crm/customers/${enc('inq:' + inq.id)}`, { user: 'pulse' })).status, 404, '담당자는 관리자 문의 ID로 고객을 찾을 수 없음');
  assert.equal((await f.req(`/api/crm/customers/${enc('inq:no-such-inquiry')}`, { user: 'pulse' })).status, 404);
  const adminRes = await f.req(`/api/crm/customers/${enc('inq:' + inq.id)}`, { user: 'admin' });
  assert.equal(adminRes.status, 200);
  assert.equal(adminRes.data.customer.key, u);
  assert.equal((await f.req(`/api/crm/customers/${enc('proj:' + p.id)}`, { user: 'pulse' })).data.customer.key, u);
  assert.equal((await f.req(`/api/crm/customers/${enc('proj:' + p.id)}`, { user: 'pulse2' })).status, 404);
  assert.equal((await f.req(`/api/crm/customers/${enc(customerKeyFor({ email: 'owner@hanok-bakery.example.test' }))}`, { user: 'pulse' })).data.customer.key, u);
});

test('r2 GA4: 비관리자 응답의 메모 refs에는 호출자가 볼 수 있는 프로젝트 ID만 실린다', async t => {
  const f = await fixture(t);
  const p1 = newProject(f, { title: 'r2GA4 P1', contact: 'refs@r2ga4.example.test', owner: 'pulse' });
  const p2 = newProject(f, { title: 'r2GA4 P2', contact: 'refs@r2ga4.example.test', owner: 'pulse2' });
  const u = f.projectCustomerId(p1.id);
  assert.equal(f.projectCustomerId(p2.id), u);
  assert.equal((await f.req(`/api/crm/customers/${enc(u)}/notes`, { user: 'admin', body: { text: 'r2GA4 공유 메모' } })).status, 201);
  const view = await f.req(`/api/crm/customers/${enc(u)}`, { user: 'pulse' });
  const shared = view.data.customer.notes.find(n => n.text === 'r2GA4 공유 메모');
  assert.deepEqual(shared.refs.projects, [p1.id], '다른 팀 P2 ID가 노출되면 안 됨');
  const list = await f.req('/api/crm/customers', { user: 'pulse' });
  assert.equal(JSON.stringify(list.data).includes(p2.id), false);
  const saved = await f.req(`/api/crm/customers/${enc(u)}/notes`, { user: 'pulse', body: { text: 'r2GA4 P1 메모' } });
  assert.equal(saved.status, 201);
  assert.equal(JSON.stringify(saved.data).includes(p2.id), false, '저장 응답에도 P2 ID가 없어야 함');
  assert.deepEqual(saved.data.profile.notes.find(n => n.text === 'r2GA4 공유 메모').refs.projects, [p1.id]);
  const adminView = await f.req(`/api/crm/customers/${enc(u)}`, { user: 'admin' });
  assert.deepEqual([...adminView.data.customer.notes.find(n => n.text === 'r2GA4 공유 메모').refs.projects].sort(), [p1.id, p2.id].sort());
});

test('r2 GA5: 테스트로 잘못 분류된 단독 문의를 되돌리면 원래 고객 UUID와 메모 · 태그가 돌아온다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const id = 'r2ga5-inq1';
  store.put('websiteInquiries', id, r3Inquiry(store, id, 'solo@r2ga5.example.test', f.nowIso()));
  f.app.crmHub.syncAllEntities();
  const u = linkOwnerOf(f, 'inquiry:' + id);
  assert.match(u, CRM_ID);
  assert.equal((await f.req(`/api/crm/customers/${enc(u)}/notes`, { user: 'admin', body: { text: 'r2GA5 메모', tags: ['r2GA5태그'] } })).status, 201);
  const keyA = customerKeyFor({ email: 'solo@r2ga5.example.test' });

  const raw = store.get('websiteInquiries', id);
  store.put('websiteInquiries', id, { ...raw, classification: { ...raw.classification, isTest: true } });
  assert.ok(f.app.crmHub.syncAllEntities() > 0);
  assert.equal(activeLinkOf(store, 'inquiry:' + id), null, '활성 연결에서는 빠짐');
  assert.equal(store.get('crmEntityLinks', 'inquiry:' + id)?.dormant, true, '휴면 링크로 원래 고객을 기억');
  assert.equal(store.get('crmIdentityIndex', keyA), null, '색인은 즉시 정리');
  const hiddenList = await f.req('/api/crm/customers', { user: 'admin' });
  assert.equal(hiddenList.data.items.some(row => row.key === u), false, '목록에 나오지 않음');
  assert.equal((await f.req(`/api/crm/customers/${enc(u)}`, { user: 'admin' })).status, 404);
  assert.equal(f.app.crmHub.syncAllEntities(), 0);

  store.put('websiteInquiries', id, { ...raw, classification: { ...raw.classification, isTest: false } });
  assert.ok(f.app.crmHub.syncAllEntities() > 0);
  assert.equal(linkOwnerOf(f, 'inquiry:' + id), u, '원래 UUID로 복귀');
  assert.equal(store.get('crmIdentityIndex', keyA)?.customerId, u);
  const back = await f.req(`/api/crm/customers/${enc(u)}`, { user: 'admin' });
  assert.equal(back.status, 200);
  assert.equal(back.data.customer.notes.some(n => n.text === 'r2GA5 메모'), true);
  assert.equal(back.data.customer.tags.includes('r2GA5태그'), true);
  assert.equal(f.app.crmHub.syncAllEntities(), 0);

  // 원본이 아예 삭제되면 휴면 링크도 지운다
  store.put('websiteInquiries', id, { ...raw, classification: { ...raw.classification, isTest: true } });
  f.app.crmHub.syncAllEntities();
  store.remove('websiteInquiries', id);
  assert.ok(f.app.crmHub.syncAllEntities() > 0);
  assert.equal(store.get('crmEntityLinks', 'inquiry:' + id), null);
});

test('r2 A1: 공유 고객의 참조 엔티티가 모두 같은 목적지로 차례로 옮기면 공유 메모 · 태그가 통째로 옮겨 가고 휴면 잔여가 남지 않는다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const email = 'cohort@r2a1.example.test';
  store.put('websiteInquiries', 'r2a1-i1', r3Inquiry(store, 'r2a1-i1', email, f.nowIso()));
  const p1 = newProject(f, { title: 'r2A1 P1', contact: email, owner: 'pulse' });
  const p2 = newProject(f, { title: 'r2A1 P2', contact: email, owner: 'pulse' });
  f.app.crmHub.syncAllEntities();
  const c1 = f.projectCustomerId(p1.id);
  assert.equal(f.projectCustomerId(p2.id), c1);
  assert.equal(linkOwnerOf(f, 'inquiry:r2a1-i1'), c1);
  const at = PAST_AT;
  const shared = { scopes: ['clients'], refs: { projects: [p1.id, p2.id], pathCases: [] } };
  store.put('crmCustomerProfiles', c1, {
    schemaVersion: 2, key: c1, displayName: '', revision: 1, createdAt: at, updatedAt: at,
    notes: [{ id: 'r2a1-note', text: 'P1 · P2 공유 메모', ...shared, at }],
    tags: ['코호트태그'],
    tagScopes: { 코호트태그: shared },
  });

  setContact(f, p1.id, 'b@r2a1.example.test');
  const c2 = f.projectCustomerId(p1.id);
  assert.notEqual(c2, c1);
  setContact(f, p2.id, 'b@r2a1.example.test');
  assert.equal(f.projectCustomerId(p2.id), c2);
  assert.equal(linkOwnerOf(f, 'inquiry:r2a1-i1'), c1, '문의는 C1에 남음');

  const dest = store.get('crmCustomerProfiles', c2);
  const note = dest.notes.find(n => n.id === 'r2a1-note');
  assert.ok(note, '공유 메모가 C2로 옮겨 가야 함');
  assert.deepEqual([...note.refs.projects].sort(), [p1.id, p2.id].sort());
  assert.equal(Object.hasOwn(note, '_detachedRefs'), false);
  assert.deepEqual([...dest.tagScopes['코호트태그'].refs.projects].sort(), [p1.id, p2.id].sort());
  assert.equal(Object.hasOwn(dest.tagScopes['코호트태그'], '_detachedRefs'), false);
  const src = store.get('crmCustomerProfiles', c1);
  assert.equal(src.notes.some(n => n.id === 'r2a1-note'), false, 'C1에 휴면 잔여 메모가 남으면 안 됨');
  assert.equal(src.tags.includes('코호트태그'), false, 'C1에 휴면 잔여 태그가 남으면 안 됨');
  assert.equal(await seesOn(f, 'pulse', c2, c => c.notes.some(n => n.id === 'r2a1-note') && c.tags.includes('코호트태그')), true);
});

test('r2 GA7: 화면 확인과 저장 사이에 고객이 병합되면 revision 없는 메모 · 메신저 클립 · 브랜드 킷 저장도 툼스톤을 덮지 않고 409다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const p1 = newProject(f, { title: 'r2GA7 P1', contact: 'a@r2ga7.example.test' });
  const p2 = newProject(f, { title: 'r2GA7 P2', contact: 'b@r2ga7.example.test' });
  const u1 = f.projectCustomerId(p1.id), u2 = f.projectCustomerId(p2.id);
  assert.notEqual(u1, u2);
  const original = store.transaction;
  t.after(() => { store.transaction = original; });
  // 고객관리 저장(addCustomerNote · saveBrandKit)이 트랜잭션을 여는 순간(화면 확인 뒤)에 P2를 P1 이메일로 바꿔 병합을 끼워 넣는다
  let round = 0;
  const race = async (path, body) => {
    // 매 회 P2를 새 단독 고객으로 다시 떼어 낸 뒤 그 정규 UUID로 저장을 보낸다
    setContact(f, p2.id, `split${++round}@r2ga7.example.test`);
    const target = f.projectCustomerId(p2.id);
    assert.notEqual(target, u1);
    assert.equal(store.get('crmCustomerProfiles', target)?.mergedInto, undefined);
    store.transaction = function patched(fn) {
      if (/addCustomerNote|saveBrandKit/.test(new Error().stack || '')) {
        store.transaction = original;
        setContact(f, p2.id, 'a@r2ga7.example.test');
      }
      return original.call(this, fn);
    };
    try {
      const res = await f.req(path(target), { user: 'pulse', body: body(target) });
      assert.equal(store.get('crmCustomerProfiles', target)?.mergedInto, u1, '리디렉션 툼스톤이 덮이면 안 됨');
      return res;
    } finally {
      store.transaction = original;
    }
  };
  const note = await race(id => `/api/crm/customers/${enc(id)}/notes`, () => ({ text: '경합 메모' }));
  assert.equal(note.status, 409, 'revision 없는 메모 저장도 409');
  const clip = await race(() => '/api/crm/messenger-clip', id => ({ targetType: 'customer', targetId: id, messageText: '경합 클립' }));
  assert.equal(clip.status, 409, '메신저 클립도 409');
  const kit = await race(id => `/api/crm/customers/${enc(id)}/brand-kit`, () => ({ consented: true, brandName: '경합킷' }));
  assert.equal(kit.status, 409, '브랜드 킷도 409');
  assert.equal(JSON.stringify(store.get('crmCustomerProfiles', u1)).includes('경합'), false, '병합된 고객에도 경합 저장이 새지 않음');
});

test('r2 GA8: 성과 미리보기는 관측된 지표만 이전 공유 값을 덮는다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const proj = newProject(f, { title: 'r2GA8 성과', contact: 'perf@r2ga8.example.test' });
  store.put('crmProjectPerformanceShares', proj.id, { projectId: proj.id, views: 800, reactions: 33, periodDays: 14 });
  const svc = createCrmHubService({
    store,
    clientProjects: f.app.clientProjects,
    postPerformance: { observations: () => ({ entries: [{ id: 'obs-r2ga8', projectId: proj.id, views: null, likes: 10 }] }) },
    clock: () => f.nowIso(),
  });
  const preview = svc.performancePreview(f.users.admin, proj.id);
  assert.equal(preview.observed.matchedPosts, 1);
  assert.equal(preview.suggested.views, 800, '관측되지 않은 조회 수는 이전 공유 값을 유지');
  assert.equal(preview.suggested.reactions, 10, '관측된 반응은 새 값');
  const none = createCrmHubService({
    store,
    clientProjects: f.app.clientProjects,
    postPerformance: { observations: () => ({ entries: [{ id: 'obs-r2ga8-b', projectId: proj.id }] }) },
    clock: () => f.nowIso(),
  }).performancePreview(f.users.admin, proj.id);
  assert.equal(none.suggested.views, 800);
  assert.equal(none.suggested.reactions, 33);
});

test('r2 GA10: crm: 키는 엄격한 UUID 형식만 받는다(하이픈 36개 등은 400)', async t => {
  const f = await fixture(t);
  const p = newProject(f, { title: 'r2GA10', contact: 'uuid@r2ga10.example.test' });
  const u = f.projectCustomerId(p.id);
  assert.match(u, CRM_ID);
  for (const bad of ['crm:' + '-'.repeat(36), 'crm:' + 'a'.repeat(36), 'crm:' + u.slice(4).replace(/-/g, '') + '----']) {
    assert.equal((await f.req(`/api/crm/customers/${enc(bad)}`, { user: 'admin' })).status, 400, bad + ' 읽기 400');
    assert.equal((await f.req(`/api/crm/customers/${enc(bad)}/notes`, { user: 'admin', body: { text: 'x' } })).status, 400, bad + ' 쓰기 400');
  }
  assert.equal((await f.req(`/api/crm/customers/${enc(u)}`, { user: 'admin' })).status, 200);
});

// ── crm-uuid-clean-20261207-r2 2차 검수 반영(R3) 회귀 시험 ─────────────────────────────

const kitView = async (f, user, id) => {
  const res = await f.req(`/api/crm/customers/${enc(id)}`, { user });
  assert.equal(res.status, 200, `${user}는 ${id} 카드를 열 수 있어야 함`);
  return res.data.customer.brandKit;
};
const saveKit = (f, user, id, body) => f.req(`/api/crm/customers/${enc(id)}/brand-kit`, { user, body });

test('R3 A1/A5: 팀 B가 브랜드 킷을 철회(T2)한 뒤 P2를 팀 A(T1 < T2 동의) 이메일로 합류시켜도 팀 A 킷은 살아남는다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const t0 = Date.parse(f.nowIso());
  const p1 = newProject(f, { title: 'R3A1 P1', contact: 'a@r3a1.example.test', owner: 'pulse' });
  const p2 = newProject(f, { title: 'R3A1 P2', contact: 'b@r3a1.example.test', owner: 'pulse2' });
  const uA = f.projectCustomerId(p1.id), uB = f.projectCustomerId(p2.id);
  assert.equal((await saveKit(f, 'pulse', uA, { consented: true, brandName: '팀A브랜드', colors: ['#0A0B0C'] })).status, 200);
  f.setClock(new Date(t0 + 3600000).toISOString());
  assert.equal((await saveKit(f, 'pulse2', uB, { consented: true, brandName: '팀B브랜드' })).status, 200);
  f.setClock(new Date(t0 + 7200000).toISOString());
  const withdrawn = await saveKit(f, 'pulse2', uB, { consented: false });
  assert.equal(withdrawn.status, 200);
  assert.equal(withdrawn.data.brandKit.consented, false);
  f.setClock(new Date(t0 + 10800000).toISOString());

  setContact(f, p2.id, 'a@r3a1.example.test');
  assert.equal(f.projectCustomerId(p2.id), uA);
  assert.equal(store.get('crmCustomerProfiles', uB).mergedInto, uA);
  const merged = store.get('crmCustomerProfiles', uA);
  const aKit = storedKitNamed(merged, '팀A브랜드');
  assert.ok(aKit, '팀 B의 철회가 팀 A 킷을 지우면 안 됨');
  assert.equal(aKit.brandKit.consented, true);
  assert.deepEqual(aKit.scope.refs.projects, [p1.id]);
  assert.ok(storedKitEntries(merged).some(e => e.brandKit.consented === false && e.brandKit.withdrawnAt), '팀 B 철회 기록은 그대로 보존');

  const aView = await kitView(f, 'pulse', uA);
  assert.equal(aView.consented, true);
  assert.equal(aView.brandName, '팀A브랜드');
  const bView = await kitView(f, 'pulse2', uA);
  assert.equal(bView.consented, false, '팀 B에게는 자기 철회 상태만 보임');
  assert.ok(bView.withdrawnAt);
  assert.equal((await kitView(f, 'admin', uA)).brandName, '팀A브랜드', '관리자도 살아남은 팀 A 킷을 본다');
});

test('R3 A2/GA2/GA3: 병합 고객에서 각 팀은 403 없이 자기 킷만 저장 · 철회하고 다른 팀 킷은 무손상이며, 분리 뒤 각자 상태로 돌아간다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const t0 = Date.parse(f.nowIso());
  const p1 = newProject(f, { title: 'R3A2 P1', contact: 'a@r3a2.example.test', owner: 'pulse' });
  const p2 = newProject(f, { title: 'R3A2 P2', contact: 'b@r3a2.example.test', owner: 'pulse2' });
  const uA = f.projectCustomerId(p1.id), uB = f.projectCustomerId(p2.id);
  assert.equal((await saveKit(f, 'pulse2', uB, { consented: true, brandName: '팀B킷', colors: ['#BBBBBB'] })).status, 200);
  setContact(f, p2.id, 'a@r3a2.example.test');
  assert.equal(f.projectCustomerId(p2.id), uA);

  // (a) 킷이 없던 팀 A도 403 없이 자기 킷을 저장한다
  f.setClock(new Date(t0 + 60000).toISOString());
  const aSaved = await saveKit(f, 'pulse', uA, { consented: true, brandName: '팀A킷', colors: ['#AAAAAA'] });
  assert.equal(aSaved.status, 200, '다른 팀 비공개 킷이 있어도 403이 아님');
  assert.equal(aSaved.data.brandKit.brandName, '팀A킷');
  assert.equal(JSON.stringify(aSaved.data).includes('팀B킷'), false);
  assert.equal((await kitView(f, 'pulse', uA)).brandName, '팀A킷');
  assert.equal((await kitView(f, 'pulse2', uA)).brandName, '팀B킷', '팀 B 킷은 그대로');
  const both = store.get('crmCustomerProfiles', uA);
  assert.deepEqual(storedKitNamed(both, '팀A킷').scope.refs.projects, [p1.id]);
  assert.deepEqual(storedKitNamed(both, '팀B킷').scope.refs.projects, [p2.id]);

  // (b) 팀 A가 철회해도 팀 B 킷은 무손상, 팀 B도 403 없이 자기 킷을 철회한다
  f.setClock(new Date(t0 + 120000).toISOString());
  const aWithdraw = await saveKit(f, 'pulse', uA, { consented: false });
  assert.equal(aWithdraw.status, 200);
  assert.equal(aWithdraw.data.brandKit.consented, false);
  assert.equal((await kitView(f, 'pulse2', uA)).brandName, '팀B킷', '팀 A 철회가 팀 B 킷을 지우면 안 됨');
  assert.equal(storedKitNamed(store.get('crmCustomerProfiles', uA), '팀B킷').brandKit.consented, true);
  const blockedAsset = await saveKit(f, 'pulse', uA, { consented: false, brandName: '동의없이' });
  assert.equal(blockedAsset.status, 400, '동의 없는 자료 저장은 400(CONSENT_REQUIRED)');
  f.setClock(new Date(t0 + 180000).toISOString());
  const bWithdraw = await saveKit(f, 'pulse2', uA, { consented: false });
  assert.equal(bWithdraw.status, 200, '두 번째 팀 담당자도 403 없이 자기 킷 철회');
  assert.equal((await kitView(f, 'pulse2', uA)).consented, false);
  assert.equal(storedKitEntries(store.get('crmCustomerProfiles', uA)).some(e => e.brandKit.consented), false);

  // 팀 B가 다시 동의하면 자기 범위로 새 킷 — 팀 A는 철회 상태 그대로
  f.setClock(new Date(t0 + 240000).toISOString());
  assert.equal((await saveKit(f, 'pulse2', uA, { consented: true, brandName: '팀B새킷' })).status, 200);
  assert.equal((await kitView(f, 'pulse', uA)).consented, false);
  assert.equal((await kitView(f, 'pulse2', uA)).brandName, '팀B새킷');

  // (c) 분리하면 각자 상태로 돌아간다
  setContact(f, p2.id, 'b2@r3a2.example.test');
  const dB = f.projectCustomerId(p2.id);
  assert.notEqual(dB, uA);
  assert.equal((await kitView(f, 'pulse2', dB)).brandName, '팀B새킷');
  const aBack = await kitView(f, 'pulse', uA);
  assert.equal(aBack.consented, false);
  assert.ok(aBack.withdrawnAt, '팀 A 철회 기록은 원래 고객에 남음');
  assert.equal(JSON.stringify(store.get('crmCustomerProfiles', uA)).includes('팀B'), false, '팀 B 엔트리는 원래 고객에 남지 않음');
});

test('R3 GA1: P1 킷 고객에 P2가 합류한 뒤 관리자가 색상만 고쳐도 킷 범위가 P2로 넓어지지 않아 P2 담당자는 열람 · 수정할 수 없다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const p1 = newProject(f, { title: 'R3GA1 P1', contact: 'a@r3ga1.example.test', owner: 'pulse' });
  const p2 = newProject(f, { title: 'R3GA1 P2', contact: 'b@r3ga1.example.test', owner: 'pulse2' });
  const u = f.projectCustomerId(p1.id);
  assert.equal((await saveKit(f, 'pulse', u, { consented: true, brandName: 'P1킷', colors: ['#111111'] })).status, 200);
  setContact(f, p2.id, 'a@r3ga1.example.test');
  assert.equal(f.projectCustomerId(p2.id), u);

  const adminEdit = await saveKit(f, 'admin', u, { consented: true, brandName: 'P1킷', colors: ['#222222'] });
  assert.equal(adminEdit.status, 200);
  const doc = store.get('crmCustomerProfiles', u);
  assert.equal(storedKitEntries(doc).length, 1, '관리자 수정은 기존 킷 자리만 갱신');
  const kit = storedKitNamed(doc, 'P1킷');
  assert.deepEqual(kit.brandKit.colors, ['#222222']);
  assert.deepEqual(kit.scope.scopes, ['clients']);
  assert.deepEqual(kit.scope.refs.projects, [p1.id], '관리자 수정이 P1 킷 범위를 P2로 넓히면 안 됨');

  const p2View = await f.req(`/api/crm/customers/${enc(u)}`, { user: 'pulse2' });
  assert.equal(p2View.data.customer.brandKit.consented, false);
  assert.equal(JSON.stringify(p2View.data).includes('P1킷'), false);
  assert.equal(JSON.stringify(p2View.data).includes('#222222'), false);
  // P2 담당자의 동의 저장은 자기 범위의 새 킷이 되고 P1 킷은 그대로
  const own = await saveKit(f, 'pulse2', u, { consented: true, brandName: 'P2킷', colors: ['#333333'] });
  assert.equal(own.status, 200);
  assert.equal(own.data.brandKit.brandName, 'P2킷');
  const after = store.get('crmCustomerProfiles', u);
  assert.deepEqual(storedKitNamed(after, 'P1킷').brandKit.colors, ['#222222']);
  assert.deepEqual(storedKitNamed(after, 'P1킷').scope.refs.projects, [p1.id]);
  assert.deepEqual(storedKitNamed(after, 'P2킷').scope.refs.projects, [p2.id]);
  assert.equal((await kitView(f, 'pulse', u)).brandName, 'P1킷');
  // P2 담당자의 철회도 P1 킷을 건드리지 않는다
  assert.equal((await saveKit(f, 'pulse2', u, { consented: false })).status, 200);
  assert.equal(storedKitNamed(store.get('crmCustomerProfiles', u), 'P1킷').brandKit.consented, true);
  assert.equal((await kitView(f, 'pulse', u)).brandName, 'P1킷');
});

test('R3 GA5: 25개 팀 킷을 한 고객으로 병합한 뒤 25번째 프로젝트를 분리해도 25번째 킷이 잘리지 않고 돌아온다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const projects = [];
  for (let i = 1; i <= 25; i++) {
    const p = newProject(f, { title: 'R3GA5 P' + i, contact: `k${i}@r3ga5.example.test`, owner: 'pulse' });
    projects.push(p);
    assert.equal((await saveKit(f, 'pulse', f.projectCustomerId(p.id), { consented: true, brandName: 'GA5킷' + i })).status, 200);
  }
  for (const p of projects) setContact(f, p.id, 'shared@r3ga5.example.test');
  const u = f.projectCustomerId(projects[0].id);
  assert.equal(new Set(projects.map(p => f.projectCustomerId(p.id))).size, 1);
  const merged = store.get('crmCustomerProfiles', u);
  assert.equal(storedKitEntries(merged).filter(e => e.brandKit.consented).length, 25, '병합에서 킷 개수를 자르지 않음');
  assert.ok(storedKitNamed(merged, 'GA5킷25'));

  const last = projects[24];
  setContact(f, last.id, 'solo25@r3ga5.example.test');
  const dest = f.projectCustomerId(last.id);
  assert.notEqual(dest, u);
  const back = storedKitNamed(store.get('crmCustomerProfiles', dest), 'GA5킷25');
  assert.ok(back, '25번째 킷이 분리된 고객으로 돌아와야 함');
  assert.equal(back.brandKit.consented, true);
  assert.deepEqual(back.scope.refs.projects, [last.id]);
  assert.equal(storedKitEntries(store.get('crmCustomerProfiles', u)).length, 24);
  assert.equal(storedKitNamed(store.get('crmCustomerProfiles', u), 'GA5킷25'), null);
  assert.equal((await kitView(f, 'pulse', dest)).brandName, 'GA5킷25');
});

test('R3 GA11: 범위 없는 구판(brandKitScope: null) 동의 킷은 타 팀 프로젝트가 합류해도 비관리자에게 열리지 않고 관리자만 보고 고친다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const p1 = newProject(f, { title: 'R3GA11 P1', contact: 'a@r3ga11.example.test', owner: 'pulse' });
  const p2 = newProject(f, { title: 'R3GA11 P2', contact: 'b@r3ga11.example.test', owner: 'pulse2' });
  const u = f.projectCustomerId(p1.id);
  const legacyKit = { consented: true, consentedAt: PAST_AT, withdrawnAt: null, brandName: '구판킷', logoUrl: '', colors: ['#ABCDEF'], mascotNote: '', toneNote: '' };
  store.put('crmCustomerProfiles', u, {
    schemaVersion: 2, key: u, displayName: '', tags: [], tagScopes: {}, notes: [],
    brandKit: legacyKit, brandKitScope: null, revision: 1, createdAt: PAST_AT, updatedAt: PAST_AT,
  });
  setContact(f, p2.id, 'a@r3ga11.example.test');
  assert.equal(f.projectCustomerId(p2.id), u);
  const doc = store.get('crmCustomerProfiles', u);
  assert.equal(Object.hasOwn(doc, 'brandKit'), false, '병합 저장은 정본 brandKits로만 기록');
  const legacy = storedKitNamed(doc, '구판킷');
  assert.ok(legacy);
  assert.equal(legacy.scope, null, '구판 킷 범위는 넓히지 않고 null 유지');

  for (const user of ['pulse', 'pulse2']) {
    const view = await f.req(`/api/crm/customers/${enc(u)}`, { user });
    assert.equal(view.data.customer.brandKit.consented, false, user + ' 비관리자는 구판 킷을 못 봄(fail-closed)');
    assert.equal(JSON.stringify(view.data).includes('구판킷'), false);
    assert.equal(JSON.stringify(view.data).includes('#ABCDEF'), false);
    const list = await f.req('/api/crm/customers?q=' + enc('구판킷'), { user });
    assert.equal(list.data.items.length, 0, '구판 킷 이름으로 검색 오라클 없음');
  }
  assert.equal((await kitView(f, 'admin', u)).brandName, '구판킷', '관리자는 본다');
  // 관리자 수정은 구판 킷 자리를 그대로 고치고 범위는 null 유지
  assert.equal((await saveKit(f, 'admin', u, { consented: true, brandName: '구판킷', colors: ['#FEDCBA'] })).status, 200);
  const edited = storedKitNamed(store.get('crmCustomerProfiles', u), '구판킷');
  assert.deepEqual(edited.brandKit.colors, ['#FEDCBA']);
  assert.equal(edited.scope, null);
  // 비관리자의 저장 · 철회는 자기 범위 엔트리만 만들고 구판 킷은 건드리지 않는다
  assert.equal((await saveKit(f, 'pulse2', u, { consented: true, brandName: 'P2자기킷' })).status, 200);
  assert.equal((await saveKit(f, 'pulse2', u, { consented: false })).status, 200);
  assert.equal((await saveKit(f, 'pulse', u, { consented: false })).status, 200);
  const after = storedKitNamed(store.get('crmCustomerProfiles', u), '구판킷');
  assert.equal(after.brandKit.consented, true, '비관리자 철회는 구판(관리자 전용) 킷을 무효화하지 못함');
  assert.deepEqual(after.brandKit.colors, ['#FEDCBA']);
  assert.equal((await kitView(f, 'pulse', u)).consented, false);
});

async function r3DormantSetup(t, tag, { withU2 = false } = {}) {
  const f = await fixture(t);
  const { store } = f.app;
  const emailA = `a-${tag}@r3ga4.example.test`, emailB = `b-${tag}@r3ga4.example.test`;
  const i1 = `r3ga4-${tag}-i1`;
  store.put('websiteInquiries', i1, r3Inquiry(store, i1, emailA, f.nowIso()));
  const p1 = newProject(f, { title: `R3GA4 ${tag} P1`, contact: emailA, owner: 'pulse' });
  const p2 = withU2 ? newProject(f, { title: `R3GA4 ${tag} P2`, contact: emailB, owner: 'pulse' }) : null;
  f.app.crmHub.syncAllEntities();
  const u1 = f.projectCustomerId(p1.id);
  assert.equal(linkOwnerOf(f, 'inquiry:' + i1), u1);
  assert.equal((await f.req(`/api/crm/customers/${enc(u1)}/notes`, { user: 'admin', body: { text: `${tag} U1 메모` } })).status, 201);
  const raw = store.get('websiteInquiries', i1);
  store.put('websiteInquiries', i1, { ...raw, classification: { ...raw.classification, isTest: true } });
  f.app.crmHub.syncAllEntities();
  assert.equal(activeLinkOf(store, 'inquiry:' + i1), null);
  return { f, store, i1, raw, p1, p2, u1, u2: p2 ? f.projectCustomerId(p2.id) : '', emailA, emailB };
}

test('R3 A3/GA4: 휴면 문의 I1(a@)이 돌아올 때 원래 고객의 남은 P1이 b@로 바뀌었으면(단독 유지) 새 a@ 고객으로 복귀해 P1(b@)과 섞이지 않는다', async t => {
  const { f, store, i1, raw, p1, u1, emailA, emailB } = await r3DormantSetup(t, 'solo');
  setContact(f, p1.id, emailB);
  assert.equal(f.projectCustomerId(p1.id), u1, 'P1은 단독이라 U1 유지');
  store.put('websiteInquiries', i1, { ...raw, classification: { ...raw.classification, isTest: false } });
  assert.ok(f.app.crmHub.syncAllEntities() > 0);
  const back = linkOwnerOf(f, 'inquiry:' + i1);
  assert.match(back, CRM_ID);
  assert.notEqual(back, u1, '식별자가 달라진 U1(P1 b@)로 돌아가면 안 됨');
  assert.equal(f.projectCustomerId(p1.id), u1);
  assert.equal(store.get('crmIdentityIndex', customerKeyFor({ email: emailA }))?.customerId, back);
  assert.equal(store.get('crmIdentityIndex', customerKeyFor({ email: emailB }))?.customerId, u1);
  assert.equal(f.app.crmHub.syncAllEntities(), 0);
});

test('R3 A3/GA4: 휴면 문의 I1(a@)이 돌아올 때 원래 고객이 기존 b@ 고객 U2로 병합됐으면 새 a@ 고객으로 복귀한다', async t => {
  const { f, store, i1, raw, p1, p2, u1, u2, emailA, emailB } = await r3DormantSetup(t, 'merge', { withU2: true });
  assert.notEqual(u2, u1);
  setContact(f, p1.id, emailB);
  assert.equal(f.projectCustomerId(p1.id), u2, 'P1(b@)은 U2로 병합');
  assert.equal(store.get('crmCustomerProfiles', u1)?.mergedInto, u2);
  store.put('websiteInquiries', i1, { ...raw, classification: { ...raw.classification, isTest: false } });
  assert.ok(f.app.crmHub.syncAllEntities() > 0);
  const back = linkOwnerOf(f, 'inquiry:' + i1);
  assert.match(back, CRM_ID);
  assert.notEqual(back, u2, 'b@ 고객 U2에 섞이면 안 됨');
  assert.notEqual(back, u1);
  assert.equal(f.projectCustomerId(p2.id), u2);
  assert.equal(store.get('crmIdentityIndex', customerKeyFor({ email: emailA }))?.customerId, back);
  const view = await f.req(`/api/crm/customers/${enc(back)}`, { user: 'admin' });
  assert.equal(view.status, 200);
  assert.equal(view.data.customer.counts.projects, 0);
  assert.equal(f.app.crmHub.syncAllEntities(), 0);
});

async function r3CohortSetup(t, tag) {
  const f = await fixture(t);
  const { store } = f.app;
  const email = `a-${tag}@r3ga9.example.test`;
  const i1 = `r3ga9-${tag}-i1`;
  store.put('websiteInquiries', i1, r3Inquiry(store, i1, email, f.nowIso()));
  const p1 = newProject(f, { title: `R3GA9 ${tag} P1`, contact: email, owner: 'pulse' });
  const p2 = newProject(f, { title: `R3GA9 ${tag} P2`, contact: email, owner: 'pulse' });
  f.app.crmHub.syncAllEntities();
  const c1 = f.projectCustomerId(p1.id);
  assert.equal(f.projectCustomerId(p2.id), c1);
  assert.equal(linkOwnerOf(f, 'inquiry:' + i1), c1);
  assert.equal((await f.req(`/api/crm/customers/${enc(c1)}/notes`, { user: 'pulse', body: { text: `${tag} 공유 메모`, tags: [`${tag}공유태그`] } })).status, 201);
  assert.equal((await saveKit(f, 'pulse', c1, { consented: true, brandName: `${tag}공유킷` })).status, 200);
  const shared = store.get('crmCustomerProfiles', c1);
  assert.deepEqual([...storedKitNamed(shared, `${tag}공유킷`).scope.refs.projects].sort(), [p1.id, p2.id].sort());

  setContact(f, p1.id, `b-${tag}@r3ga9.example.test`);
  const c2 = f.projectCustomerId(p1.id);
  assert.notEqual(c2, c1);
  return { f, store, i1, p1, p2, c1, c2 };
}

const assertCohortReunited = async ({ f, store, p1, p2, c1, c2 }, tag) => {
  const src = store.get('crmCustomerProfiles', c1);
  assert.equal(src.notes.some(n => n.text === `${tag} 공유 메모`), false, 'C1에서 휴면 메모가 정리돼야 함');
  assert.equal(src.tags.includes(`${tag}공유태그`), false, 'C1에서 휴면 태그가 정리돼야 함');
  assert.equal(storedKitNamed(src, `${tag}공유킷`), null, 'C1에서 휴면 브랜드 킷이 정리돼야 함');
  const dest = store.get('crmCustomerProfiles', c2);
  const note = dest.notes.find(n => n.text === `${tag} 공유 메모`);
  assert.ok(note, '휴면 메모가 C2로 복원돼야 함');
  assert.deepEqual(note.scopes, ['clients']);
  assert.deepEqual([...note.refs.projects].sort(), [p1.id, p2.id].sort());
  assert.equal(Object.hasOwn(note, '_detachedRefs'), false);
  assert.deepEqual([...dest.tagScopes[`${tag}공유태그`].refs.projects].sort(), [p1.id, p2.id].sort());
  const kit = storedKitNamed(dest, `${tag}공유킷`);
  assert.ok(kit, '휴면 브랜드 킷이 C2로 복원돼야 함');
  assert.equal(kit.brandKit.consented, true);
  assert.deepEqual(kit.scope.scopes, ['clients']);
  assert.deepEqual([...kit.scope.refs.projects].sort(), [p1.id, p2.id].sort());
  assert.equal(Object.hasOwn(kit.scope, '_detachedRefs'), false);
  assert.equal(await seesOn(f, 'pulse', c2, c => c.notes.some(n => n.text === `${tag} 공유 메모`) && c.tags.includes(`${tag}공유태그`) && c.brandKit.brandName === `${tag}공유킷`), true);
  assert.equal(f.app.crmHub.syncAllEntities(), 0);
};

test('R3 A4/GA9: P1 → C2, P2 → C3로 갈라져 C1에 휴면으로 남은 공유 메모 · 태그 · 브랜드 킷은 C3 → C2 병합 때 C2로 복원되고 C1에서 정리된다', async t => {
  const ctx = await r3CohortSetup(t, 'merge');
  const { f, store, p2, c1, c2 } = ctx;
  setContact(f, p2.id, 'c-merge@r3ga9.example.test');
  const c3 = f.projectCustomerId(p2.id);
  assert.notEqual(c3, c1);
  assert.notEqual(c3, c2);
  const dormant = store.get('crmCustomerProfiles', c1);
  const dormantKit = storedKitNamed(dormant, 'merge공유킷');
  assert.deepEqual(dormantKit.scope.scopes, [], '두 참조가 모두 떨어진 킷은 C1에 휴면으로 남음');
  assert.equal((await kitView(f, 'admin', c1)).consented, false, '휴면 킷은 관리자에게도 숨김');
  assert.equal((await f.req(`/api/crm/customers/${enc(c3)}`, { user: 'pulse' })).data.customer.brandKit.consented, false);

  setContact(f, p2.id, 'b-merge@r3ga9.example.test');
  assert.equal(f.projectCustomerId(p2.id), c2, 'C3(P2 단독)는 C2로 병합');
  assert.equal(store.get('crmCustomerProfiles', c3)?.mergedInto, c2);
  await assertCohortReunited(ctx, 'merge');
});

test('R3 A4/GA9: C3에 다른 문의가 남아 P2만 C2로 이동해도 C1의 휴면 코호트가 C2로 복원된다', async t => {
  const ctx = await r3CohortSetup(t, 'move');
  const { f, store, p2, c1, c2 } = ctx;
  store.put('websiteInquiries', 'r3ga9-move-i3', r3Inquiry(store, 'r3ga9-move-i3', 'c-move@r3ga9.example.test', f.nowIso()));
  f.app.crmHub.syncAllEntities();
  const c3 = linkOwnerOf(f, 'inquiry:r3ga9-move-i3');
  setContact(f, p2.id, 'c-move@r3ga9.example.test');
  assert.equal(f.projectCustomerId(p2.id), c3, 'P2는 I3 고객 C3에 합류');
  assert.deepEqual(storedKitNamed(store.get('crmCustomerProfiles', c1), 'move공유킷').scope.scopes, []);

  setContact(f, p2.id, 'b-move@r3ga9.example.test');
  assert.equal(f.projectCustomerId(p2.id), c2, 'P2만 C2로 이동');
  assert.equal(linkOwnerOf(f, 'inquiry:r3ga9-move-i3'), c3, 'I3는 C3에 남음');
  await assertCohortReunited(ctx, 'move');
});

test('R3 GA10/GA12: 병합으로 520개 태그를 가진 고객에서 관리자가 520개를 그대로(또는 +1, +25) 보내도 기존 태그가 하나도 잘리지 않는다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const p1 = newProject(f, { title: 'R3GA10 P1', contact: 'a@r3ga10.example.test', owner: 'pulse' });
  const p2 = newProject(f, { title: 'R3GA10 P2', contact: 'b@r3ga10.example.test', owner: 'pulse' });
  const u1 = f.projectCustomerId(p1.id), u2 = f.projectCustomerId(p2.id);
  const tagsOf = (prefix, n) => Array.from({ length: n }, (_v, i) => `${prefix}${String(i).padStart(3, '0')}`);
  const doc = (key, tags) => ({ schemaVersion: 2, key, displayName: '', tags, tagScopes: {}, notes: [], brandKits: [], revision: 1, createdAt: PAST_AT, updatedAt: PAST_AT });
  store.put('crmCustomerProfiles', u1, doc(u1, tagsOf('갑태그', 260)));
  store.put('crmCustomerProfiles', u2, doc(u2, tagsOf('을태그', 260)));
  setContact(f, p2.id, 'a@r3ga10.example.test');
  assert.equal(f.projectCustomerId(p2.id), u1);
  const view = await f.req(`/api/crm/customers/${enc(u1)}`, { user: 'admin' });
  const all = view.data.customer.tags;
  assert.equal(all.length, 520);

  const same = await f.req(`/api/crm/customers/${enc(u1)}/notes`, { user: 'admin', body: { text: '520개 그대로', tags: all, revision: view.data.customer.revision } });
  assert.equal(same.status, 201);
  assert.equal(store.get('crmCustomerProfiles', u1).tags.length, 520, '520개 그대로 제출해도 잘리지 않음');
  const plusOne = await f.req(`/api/crm/customers/${enc(u1)}/notes`, { user: 'admin', body: { text: '+1', tags: [...all, '새태그'] } });
  assert.equal(plusOne.status, 201);
  const afterOne = store.get('crmCustomerProfiles', u1).tags;
  assert.equal(afterOne.length, 521);
  assert.equal(all.every(t => afterOne.includes(t)), true, '기존 520개 모두 보존');
  const plus25 = await f.req(`/api/crm/customers/${enc(u1)}/notes`, { user: 'admin', body: { text: '+25', tags: [...afterOne, ...tagsOf('추가', 25)] } });
  assert.equal(plus25.status, 201);
  const after25 = store.get('crmCustomerProfiles', u1).tags;
  assert.equal(after25.length, 541, '새 태그만 한 번에 20개로 제한');
  assert.equal(afterOne.every(t => after25.includes(t)), true);
});

test('R3 GA13: 메모 · 브랜드 킷 저장 트랜잭션 직전에 유일하게 보이던 프로젝트가 다른 팀으로 이관되면 이전 권한으로 저장하지 못하고 404다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const p = newProject(f, { title: 'R3GA13 P', contact: 'a@r3ga13.example.test', owner: 'pulse' });
  const u = f.projectCustomerId(p.id);
  const original = store.transaction;
  t.after(() => { store.transaction = original; });
  const transferOnCommitStart = () => {
    store.transaction = function patched(fn) {
      if (/addCustomerNote|saveBrandKit/.test(new Error().stack || '')) {
        store.transaction = original;
        const row = store.get('clientProjects', p.id);
        store.put('clientProjects', p.id, { ...row, ownerId: f.users.pulse2.id, teamId: 'team-pulse-b', reviewerId: null });
      }
      return original.call(this, fn);
    };
  };
  const giveBack = () => {
    const row = store.get('clientProjects', p.id);
    store.put('clientProjects', p.id, { ...row, ownerId: f.users.pulse.id, teamId: 'team-pulse' });
  };
  assert.equal((await f.req(`/api/crm/customers/${enc(u)}`, { user: 'pulse' })).status, 200, '이관 전에는 보임');

  transferOnCommitStart();
  const note = await f.req(`/api/crm/customers/${enc(u)}/notes`, { user: 'pulse', body: { text: '이관 경합 메모', tags: ['경합태그'] } });
  store.transaction = original;
  assert.equal(note.status, 404, '이관된 프로젝트의 이전 권한으로 메모 저장 불가');
  assert.equal(JSON.stringify(store.get('crmCustomerProfiles', u) || {}).includes('이관 경합'), false);

  giveBack();
  transferOnCommitStart();
  const kit = await saveKit(f, 'pulse', u, { consented: true, brandName: '이관경합킷' });
  store.transaction = original;
  assert.equal(kit.status, 404, '이관된 프로젝트의 이전 권한으로 브랜드 킷 저장 불가');
  assert.equal(JSON.stringify(store.get('crmCustomerProfiles', u) || {}).includes('이관경합킷'), false);
  // 새 담당 팀은 정상 저장
  assert.equal((await saveKit(f, 'pulse2', u, { consented: true, brandName: '새팀킷' })).status, 200);
});

test('R3 GA7(client-projects): 외부 store.transaction 안에서 저장한 프로젝트는 다음 서비스 tx()가 다시 처리하지 않는다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const calls = [];
  const svc = createClientProjectsService({ store, clock: () => f.nowIso(), onStored: row => calls.push(row.id) });
  const base = { customerName: '외부 트랜잭션 고객', ownerId: f.users.pulse.id };
  let pOld;
  store.transaction(() => { pOld = svc.save(f.users.admin, { ...base, title: 'R3GA7 외부 tx 프로젝트', contact: 'old@r3ga7.example.test' }).project; });
  assert.deepEqual(calls, [pOld.id], '외부 트랜잭션 안 저장의 훅은 한 번만');
  const pNew = svc.save(f.users.admin, { ...base, title: 'R3GA7 다음 프로젝트', contact: 'new@r3ga7.example.test' }).project;
  calls.length = 0;
  const row = store.get('clientProjects', pNew.id);
  const support = { id: 'r3ga7-support', text: '문의', visibility: 'customer', author: 'customer', action: 'support', at: f.nowIso(), resolved: false };
  store.put('clientProjects', pNew.id, { ...row, messages: [...row.messages, support] });
  const posted = svc.postAutoReply(pNew.id, { messageId: support.id, text: '자동 안내입니다' });
  assert.equal(posted.posted, true);
  assert.equal(calls.includes(pOld.id), false, '과거 외부 트랜잭션 프로젝트를 재처리하면 안 됨');
  assert.equal(calls.includes(pNew.id), true, '자기 tx에서 저장한 프로젝트는 커밋 뒤 다시 맞춘다');
});

test('R3 GA8: 같은 원본 ID의 홈페이지 문의와 PATH 상담이 서로 다른 고객에 있으면 inq:<id>는 홈페이지 문의 고객을 돌려준다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  // 관리자가 PATH 상담도 볼 수 있어야 같은 ID의 두 기록이 모두 보인다(회사 주인 = PATH 열람)
  recordWorkspaceOwner(store, f.users.admin, { at: f.nowIso(), setBy: f.users.admin.id });
  const sharedId = 'shared-r3ga8-id';
  const body = { tasks: [], messages: [], deadline: null, mode: 'chat', lang: 'ko', age: null, brief_ko: { wants: 'R3GA8 상담' } };
  store.put('pathCases', sharedId, { id: sharedId, synkUserId: 'synk-r3ga8-user', status: 'new', kind: 'visa', payload: store.encrypt(body), revision: 1, createdAt: f.nowIso(), updatedAt: f.nowIso() });
  store.put('websiteInquiries', sharedId, r3Inquiry(store, sharedId, 'inq@r3ga8.example.test', f.nowIso()));
  f.app.crmHub.syncAllEntities();
  const uInq = linkOwnerOf(f, 'inquiry:' + sharedId), uCase = linkOwnerOf(f, 'path:' + sharedId);
  assert.match(uInq, CRM_ID);
  assert.match(uCase, CRM_ID);
  assert.notEqual(uInq, uCase);
  for (const key of ['inq:' + sharedId, 'INQ:' + sharedId.toUpperCase()]) {
    const res = await f.req(`/api/crm/customers/${enc(key)}`, { user: 'admin' });
    assert.equal(res.status, 200);
    assert.equal(res.data.customer.key, uInq, key + '는 홈페이지 문의 우선');
  }
  const viaSynk = await f.req(`/api/crm/customers/${enc('synk:' + sharedId)}`, { user: 'admin' });
  assert.equal(viaSynk.status, 200);
  assert.equal(viaSynk.data.customer.key, uCase, 'synk:<caseId>는 PATH 상담 고객');
});

// ── crm-uuid-clean-20261207-r3 3차 검수 반영(R4) 회귀 시험 ─────────────────────────────

const atPlus = (f, t0, minutes) => f.setClock(new Date(t0 + minutes * 60000).toISOString());
const storedTagNames = doc => (Array.isArray(doc?.tags) ? doc.tags : []);
const cohortsOf = doc => (Array.isArray(doc?.dormantTagCohorts) ? doc.dormantTagCohorts : []);

// P1(pulse) · P2(pulse2)가 한 고객 C1에 있고 관리자가 두 프로젝트 공유 킷 K를 동의한 뒤, P2만 C9로 갈라진다
async function r4SharedKitSetup(t, tag) {
  const f = await fixture(t);
  const { store } = f.app;
  const t0 = Date.parse(f.nowIso());
  const email = `a-${tag}@r4.example.test`;
  const p1 = newProject(f, { title: `R4 ${tag} P1`, contact: email, owner: 'pulse' });
  const p2 = newProject(f, { title: `R4 ${tag} P2`, contact: email, owner: 'pulse2' });
  const c1 = f.projectCustomerId(p1.id);
  assert.equal(f.projectCustomerId(p2.id), c1);
  assert.equal((await saveKit(f, 'admin', c1, { consented: true, brandName: `${tag}공유킷` })).status, 200);
  assert.deepEqual([...storedKitNamed(store.get('crmCustomerProfiles', c1), `${tag}공유킷`).scope.refs.projects].sort(), [p1.id, p2.id].sort());
  return { f, store, t0, email, p1, p2, c1 };
}

test('R4 A1/GA1(병합 복원): 떼어 둔 P2가 다른 고객에서 철회(T2)한 뒤 돌아오면 복원된 공유 킷(T1 동의)을 즉시 다시 판정해 무효화한다', async t => {
  const { f, store, t0, email, p2, c1 } = await r4SharedKitSetup(t, 'ga1m');
  setContact(f, p2.id, 'b-ga1m@r4.example.test');
  const c9 = f.projectCustomerId(p2.id);
  assert.notEqual(c9, c1);
  atPlus(f, t0, 10);
  const w = await saveKit(f, 'pulse2', c9, { consented: false });
  assert.equal(w.status, 200);
  const withdrawnAt = w.data.brandKit.withdrawnAt;
  assert.ok(withdrawnAt);
  atPlus(f, t0, 20);
  setContact(f, p2.id, email);
  assert.equal(f.projectCustomerId(p2.id), c1, 'C9(P2 단독)는 C1로 병합');
  const merged = store.get('crmCustomerProfiles', c1);
  assert.equal(storedKitNamed(merged, 'ga1m공유킷'), null, '복원으로 P2 범위가 되살아난 더 이른 공유 동의는 P2 철회로 무효화');
  const p2View = await kitView(f, 'pulse2', c1);
  assert.equal(p2View.consented, false, 'P2 담당자는 자기 철회 상태를 본다');
  assert.equal(p2View.withdrawnAt, withdrawnAt);
});

test('R4 A1/GA1(restoreDetachedOn): P2가 공유 고객 C9에서 기존 고객 C1로 합류(B2)할 때도 복원 직후 철회를 다시 판정한다', async t => {
  const { f, store, t0, email, p2, c1 } = await r4SharedKitSetup(t, 'ga1r');
  const otherEmail = 'b-ga1r@r4.example.test';
  store.put('websiteInquiries', 'r4-ga1r-i9', r3Inquiry(store, 'r4-ga1r-i9', otherEmail, f.nowIso()));
  f.app.crmHub.syncAllEntities();
  setContact(f, p2.id, otherEmail);
  const c9 = f.projectCustomerId(p2.id);
  assert.notEqual(c9, c1);
  assert.equal(linkOwnerOf(f, 'inquiry:r4-ga1r-i9'), c9, 'C9에는 P2 외에 문의가 남아 있어 단독이 아님');
  atPlus(f, t0, 10);
  assert.equal((await saveKit(f, 'pulse2', c9, { consented: false })).status, 200);
  atPlus(f, t0, 20);
  setContact(f, p2.id, email);
  assert.equal(f.projectCustomerId(p2.id), c1);
  assert.equal(linkOwnerOf(f, 'inquiry:r4-ga1r-i9'), c9, '문의는 C9에 남음(분리 합류)');
  assert.equal(storedKitNamed(store.get('crmCustomerProfiles', c1), 'ga1r공유킷'), null, 'restoreDetachedOn 복원 직후에도 철회 재판정');
  assert.equal((await kitView(f, 'pulse2', c1)).consented, false);
});

test('R4 A1/GA1 안전망: 저장본에 같은 범위 철회(T2)가 덮는 더 이른 동의(T1)가 남아 있어도 visibleBrandKit은 보여 주지 않는다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const p1 = newProject(f, { title: 'R4 net P1', contact: 'a@r4net.example.test', owner: 'pulse' });
  const u = f.projectCustomerId(p1.id);
  const scope = { scopes: ['clients'], refs: { projects: [p1.id], pathCases: [] } };
  store.put('crmCustomerProfiles', u, {
    schemaVersion: 2, key: u, displayName: '', tags: [], tagScopes: {}, notes: [], revision: 1, createdAt: PAST_AT, updatedAt: PAST_AT,
    brandKits: [
      { id: 'net-k', brandKit: { consented: true, consentedAt: '2026-11-01T00:00:00.000Z', withdrawnAt: null, brandName: '남은동의킷', logoUrl: '', colors: [], mascotNote: '', toneNote: '' }, scope },
      { id: 'net-w', brandKit: { consented: false, consentedAt: null, withdrawnAt: '2026-11-02T00:00:00.000Z', brandName: '', logoUrl: '', colors: [], mascotNote: '', toneNote: '' }, scope },
    ],
  });
  for (const user of ['pulse', 'admin']) {
    const view = await kitView(f, user, u);
    assert.equal(view.consented, false, user + ': 철회가 덮은 동의는 화면에 나오지 않음');
    assert.equal(view.withdrawnAt, '2026-11-02T00:00:00.000Z');
    assert.equal(Object.hasOwn(view, 'id'), false, '빈 킷에는 id가 없다');
  }
  const list = await f.req('/api/crm/customers?q=' + enc('남은동의킷'), { user: 'pulse' });
  assert.equal(list.data.items.length, 0, '검색에도 철회된 킷 이름이 걸리지 않음');
});

test('R4 GA7/GA9/GA11: 범위 없는 구판 철회(scope: null)는 병합 때 다른 팀의 더 이른 동의 킷을 지우지 않는다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const t0 = Date.parse(f.nowIso());
  const p1 = newProject(f, { title: 'R4 GA7 P1', contact: 'a@r4ga7.example.test', owner: 'pulse' });
  const p2 = newProject(f, { title: 'R4 GA7 P2', contact: 'b@r4ga7.example.test', owner: 'pulse2' });
  const uA = f.projectCustomerId(p1.id), uB = f.projectCustomerId(p2.id);
  assert.equal((await saveKit(f, 'pulse2', uB, { consented: true, brandName: '팀B킷' })).status, 200);
  const legacyWithdrawnAt = new Date(t0 + 3600000).toISOString();
  store.put('crmCustomerProfiles', uA, {
    schemaVersion: 2, key: uA, displayName: '', tags: [], tagScopes: {}, notes: [],
    brandKit: { consented: false, consentedAt: null, withdrawnAt: legacyWithdrawnAt, brandName: '', logoUrl: '', colors: [], mascotNote: '', toneNote: '' },
    brandKitScope: null, revision: 1, createdAt: PAST_AT, updatedAt: PAST_AT,
  });
  atPlus(f, t0, 120);
  setContact(f, p2.id, 'a@r4ga7.example.test');
  assert.equal(f.projectCustomerId(p2.id), uA);
  const merged = store.get('crmCustomerProfiles', uA);
  const bKit = storedKitNamed(merged, '팀B킷');
  assert.ok(bKit, '구판 무범위 철회가 다른 팀 킷을 전사 삭제하면 안 됨');
  assert.equal(bKit.brandKit.consented, true);
  assert.ok(storedKitEntries(merged).some(e => e.scope === null && e.brandKit.consented === false && e.brandKit.withdrawnAt === legacyWithdrawnAt), '구판 철회 기록은 보존');
  assert.equal((await kitView(f, 'pulse2', uA)).brandName, '팀B킷');
  assert.equal((await kitView(f, 'admin', uA)).brandName, '팀B킷', '관리자 화면에서도 구판 철회가 팀 B 킷을 가리지 않음');
  // 관리자가 새로 저장하는 철회(scope.scopes에 admin 포함)는 여전히 전사 적용된다
  atPlus(f, t0, 130);
  const adminWithdraw = await saveKit(f, 'admin', uA, { consented: false });
  assert.equal(adminWithdraw.status, 200);
  assert.equal(storedKitEntries(store.get('crmCustomerProfiles', uA)).find(e => e.id === bKit.id).brandKit.consented, false, '관리자는 화면에 보이던 팀 B 킷을 철회');
});

test('R4 GA2: 관리자가 표시된 킷(brandKitId)을 철회하면 그 킷 1개만 비우고, 화면에 없던 다른 프로젝트 동의 킷은 그대로 둔다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const t0 = Date.parse(f.nowIso());
  const p1 = newProject(f, { title: 'R4 GA2 P1', contact: 'a@r4ga2.example.test', owner: 'pulse' });
  const p2 = newProject(f, { title: 'R4 GA2 P2', contact: 'a@r4ga2.example.test', owner: 'pulse2' });
  const u = f.projectCustomerId(p1.id);
  assert.equal(f.projectCustomerId(p2.id), u);
  assert.equal((await saveKit(f, 'pulse', u, { consented: true, brandName: 'P1킷' })).status, 200);
  atPlus(f, t0, 1);
  assert.equal((await saveKit(f, 'pulse2', u, { consented: true, brandName: 'P2킷' })).status, 200);
  const doc = store.get('crmCustomerProfiles', u);
  const k1 = storedKitNamed(doc, 'P1킷'), k2 = storedKitNamed(doc, 'P2킷');

  const adminView = await kitView(f, 'admin', u);
  assert.equal(adminView.brandName, 'P2킷');
  assert.equal(adminView.id, k2.id, '활성 동의 킷 투영에는 엔트리 id가 실린다');
  assert.equal((await kitView(f, 'pulse', u)).id, k1.id);
  atPlus(f, t0, 2);
  const withdrawn = await saveKit(f, 'admin', u, { consented: false, brandKitId: adminView.id });
  assert.equal(withdrawn.status, 200);
  const after = store.get('crmCustomerProfiles', u);
  assert.equal(storedKitNamed(after, 'P1킷').brandKit.consented, true, '화면에 없던 P1 킷은 비우지 않음');
  assert.equal(storedKitEntries(after).find(e => e.id === k2.id).brandKit.consented, false, '표시된 P2 킷만 철회');
  assert.equal(withdrawn.data.brandKit.brandName, 'P1킷', '철회 뒤 관리자에게는 남은 P1 킷이 보인다');
  assert.equal((await kitView(f, 'pulse', u)).brandName, 'P1킷');
  assert.equal((await kitView(f, 'pulse2', u)).consented, false);
});

test('R4 GA3: 저장 · 철회 대상은 brandKitId로 1:1 고정 — 바뀐 대상 · 읽을 수 없는 대상 · 그사이 추가된 킷은 409, 같은 대상은 제자리 수정', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const t0 = Date.parse(f.nowIso());
  const p1 = newProject(f, { title: 'R4 GA3 P1', contact: 'a@r4ga3.example.test', owner: 'pulse' });
  const u = f.projectCustomerId(p1.id);
  const empty = await kitView(f, 'pulse', u);
  assert.equal(Object.hasOwn(empty, 'id'), false);
  // 빈 양식(brandKitId: '')에서 첫 저장은 새 킷
  const first = await saveKit(f, 'pulse', u, { consented: true, brandName: '첫킷', brandKitId: '' });
  assert.equal(first.status, 200);
  const kitId = first.data.brandKit.id;
  assert.ok(kitId);
  // 같은 빈 양식을 다시 제출(다른 탭 등)하면 그사이 킷이 생겼으므로 409
  const stale = await saveKit(f, 'pulse', u, { consented: true, brandName: '덮어쓰기', brandKitId: '' });
  assert.equal(stale.status, 409);
  assert.match(JSON.stringify(stale.data), /추가되었어요/, '그사이 킷이 추가됐다는 안내');
  const staleWithdraw = await saveKit(f, 'pulse', u, { consented: false, brandKitId: '' });
  assert.equal(staleWithdraw.status, 409, '빈 양식의 철회도 그사이 생긴 킷을 건드리지 않고 409');
  // 존재하지 않는 대상
  assert.equal((await saveKit(f, 'pulse', u, { consented: true, brandName: 'x', brandKitId: 'brand-kit:nope' })).status, 409);
  // 같은 대상은 제자리 수정
  atPlus(f, t0, 1);
  const edit = await saveKit(f, 'pulse', u, { consented: true, brandName: '고친킷', brandKitId: kitId });
  assert.equal(edit.status, 200);
  assert.equal(storedKitEntries(store.get('crmCustomerProfiles', u)).length, 1);
  assert.equal(storedKitEntries(store.get('crmCustomerProfiles', u))[0].brandKit.brandName, '고친킷');

  // 합류한 다른 팀(P2)은 읽을 수 없는 P1 킷 id로 수정 · 철회할 수 없다(409, P1 킷 무손상)
  const p2 = newProject(f, { title: 'R4 GA3 P2', contact: 'a@r4ga3.example.test', owner: 'pulse2' });
  assert.equal(f.projectCustomerId(p2.id), u);
  assert.equal((await saveKit(f, 'pulse2', u, { consented: false, brandKitId: kitId })).status, 409);
  assert.equal((await saveKit(f, 'pulse2', u, { consented: true, brandName: '가로채기', brandKitId: kitId })).status, 409);
  const kept = storedKitEntries(store.get('crmCustomerProfiles', u)).find(e => e.id === kitId);
  assert.equal(kept.brandKit.consented, true);
  assert.equal(kept.brandKit.brandName, '고친킷');
  // 그사이 철회된 대상 id로 저장해도 409
  atPlus(f, t0, 2);
  assert.equal((await saveKit(f, 'pulse', u, { consented: false, brandKitId: kitId })).status, 200);
  assert.equal((await saveKit(f, 'pulse', u, { consented: true, brandName: '되살리기', brandKitId: kitId })).status, 409);
});

test('R4 GA4: P1 · P2 공유 철회에서 P2가 떨어져 있을 때 P1이 재동의하면 P1 참조만 떼고 P2 철회는 휴면 보존 — P2가 돌아오면 철회 시각이 그대로 복원된다', async t => {
  const { f, store, t0, email, p1, p2, c1 } = await r4SharedKitSetup(t, 'ga4');
  atPlus(f, t0, 10);
  const w = await saveKit(f, 'admin', c1, { consented: false });
  assert.equal(w.status, 200);
  const withdrawnAt = w.data.brandKit.withdrawnAt;
  const w1 = storedKitEntries(store.get('crmCustomerProfiles', c1)).find(e => e.brandKit.consented === false);
  assert.deepEqual([...w1.scope.refs.projects].sort(), [p1.id, p2.id].sort());

  setContact(f, p2.id, 'b-ga4@r4.example.test');
  assert.notEqual(f.projectCustomerId(p2.id), c1);
  atPlus(f, t0, 20);
  const again = await saveKit(f, 'pulse', c1, { consented: true, brandName: 'P1재동의킷' });
  assert.equal(again.status, 200);
  assert.equal(again.data.brandKit.brandName, 'P1재동의킷', 'P1은 새 동의 킷이 즉시 보인다');
  const dormantW1 = storedKitEntries(store.get('crmCustomerProfiles', c1)).find(e => e.id === w1.id);
  assert.ok(dormantW1, '공유 철회는 통째로 지우지 않는다');
  assert.deepEqual(dormantW1.scope.scopes, [], 'P1 참조만 떼어 휴면');
  assert.deepEqual(dormantW1.scope.refs.projects, []);
  assert.deepEqual(dormantW1.scope._detachedRefs.projects, [p2.id], 'P2 떼어 둔 참조는 보존');
  assert.equal(dormantW1.brandKit.withdrawnAt, withdrawnAt);

  atPlus(f, t0, 30);
  setContact(f, p2.id, email);
  assert.equal(f.projectCustomerId(p2.id), c1);
  const back = storedKitEntries(store.get('crmCustomerProfiles', c1)).find(e => e.id === w1.id);
  assert.deepEqual(back.scope.scopes, ['clients']);
  assert.deepEqual(back.scope.refs.projects, [p2.id]);
  const p2View = await kitView(f, 'pulse2', c1);
  assert.equal(p2View.consented, false);
  assert.equal(p2View.withdrawnAt, withdrawnAt, 'P2의 철회 시각이 그대로 복원');
  assert.equal((await kitView(f, 'pulse', c1)).brandName, 'P1재동의킷', 'P1 새 동의는 P2 철회와 무관하게 유지');
});

test('R4 GA5: toString · constructor · valueOf 같은 태그 이름도 프로토타입 속성으로 오인되지 않고 병합 · 휴면 재합류에서 보존된다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const protoTags = ['toString', 'constructor', 'valueOf'];
  // (a) 메타 없는 공개 구 태그는 비관리자에게 보이고, 다른 고객과 병합해도 관리자 전용으로 바뀌지 않는다
  const p1 = newProject(f, { title: 'R4 GA5 P1', contact: 'a@r4ga5.example.test', owner: 'pulse' });
  const p2 = newProject(f, { title: 'R4 GA5 P2', contact: 'b@r4ga5.example.test', owner: 'pulse' });
  const u1 = f.projectCustomerId(p1.id);
  store.put('crmCustomerProfiles', u1, { schemaVersion: 2, key: u1, displayName: '', tags: [...protoTags], tagScopes: {}, notes: [], brandKits: [], revision: 1, createdAt: PAST_AT, updatedAt: PAST_AT });
  const tagsFor = async (user, id) => (await f.req(`/api/crm/customers/${enc(id)}`, { user })).data.customer.tags;
  assert.deepEqual([...(await tagsFor('pulse', u1))].sort(), [...protoTags].sort(), '프로토타입 이름 공개 태그도 보인다');
  setContact(f, p2.id, 'a@r4ga5.example.test');
  assert.equal(f.projectCustomerId(p2.id), u1);
  assert.deepEqual([...(await tagsFor('pulse', u1))].sort(), [...protoTags].sort(), '병합 뒤에도 공개 태그 유지');
  const mergedDoc = store.get('crmCustomerProfiles', u1);
  for (const t of protoTags) assert.equal(Object.hasOwn(mergedDoc.tagScopes, t), false, t + ' 태그에 가짜 메타가 생기면 안 됨');

  // (b) 휴면 코호트 재합류(C1 → C2)에서도 프로토타입 이름 태그가 사라지지 않는다
  const { f: g, store: gs, p1: q1, p2: q2, c1, c2 } = await r3CohortSetup(t, 'proto');
  assert.equal((await g.req(`/api/crm/customers/${enc(c2)}/notes`, { user: 'pulse', body: { text: 'x' } })).status, 201);
  const shared = await g.req(`/api/crm/customers/${enc(c1)}`, { user: 'admin' });
  assert.equal(shared.status, 200);
  // C1에는 P2만 남아 있으므로 P2 범위 태그로 붙인 뒤 P2를 C3로 떼어 휴면을 만든다
  assert.equal((await g.req(`/api/crm/customers/${enc(c1)}/notes`, { user: 'pulse', body: { text: '프로토 태그', tags: ['proto공유태그', ...protoTags] } })).status, 201);
  setContact(g, q2.id, 'c-proto@r3ga9.example.test');
  const c3 = g.projectCustomerId(q2.id);
  assert.notEqual(c3, c1);
  setContact(g, q2.id, 'b-proto@r3ga9.example.test');
  assert.equal(g.projectCustomerId(q2.id), c2);
  const dest = gs.get('crmCustomerProfiles', c2);
  for (const t of protoTags) {
    assert.equal(storedTagNames(dest).includes(t), true, t + ' 태그가 C2로 재합류해야 함');
    assert.equal(Object.hasOwn(dest.tagScopes, t), true);
  }
  assert.equal(await seesOn(g, 'pulse', c2, c => protoTags.every(t => c.tags.includes(t))), true);
  assert.equal(cohortsOf(gs.get('crmCustomerProfiles', c1)).length, 0, 'C1 휴면 코호트 정리');
  assert.ok(q1.id);
});

test('R4 GA6: 휴면 항목 없는 고객 25개를 한 번의 동기화로 병합해도 휴면 코호트 전체 스캔은 1회뿐이다(병합마다 캐시를 비우지 않음)', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const projects = [];
  for (let i = 1; i <= 25; i++) projects.push(newProject(f, { title: 'R4 GA6 P' + i, contact: `k${i}@r4ga6.example.test`, owner: 'pulse' }));
  assert.equal(new Set(projects.map(p => f.projectCustomerId(p.id))).size, 25);
  for (const p of projects) store.put('clientProjects', p.id, { ...store.get('clientProjects', p.id), contact: 'shared@r4ga6.example.test' });
  const originalAll = store.all;
  let profileScans = 0;
  store.all = function patchedAll(kind, ...rest) {
    if (kind === 'crmCustomerProfiles') profileScans++;
    return originalAll.call(this, kind, ...rest);
  };
  try {
    assert.ok(f.app.crmHub.syncAllEntities() > 0);
  } finally {
    store.all = originalAll;
  }
  assert.equal(new Set(projects.map(p => f.projectCustomerId(p.id))).size, 1, '25개가 한 고객으로 병합');
  // 병합 24회의 툼스톤 경로 압축 스캔(24) + 최초 휴면 코호트 스캔(1)만 허용한다(전에는 병합마다 휴면 스캔이 다시 돌아 48회)
  assert.ok(profileScans <= 25, `프로필 전체 스캔 ${profileScans}회 — 휴면 코호트 캐시가 병합마다 비워짐`);
});

test('R4 A2/A3/GA8/GA10: P1 · P2가 떠나 휴면이 된 태그는 코호트로 격리돼 P3가 붙인 동명 태그와 섞이지 않고, P3 단독 이동 · P1 · P2 재합류가 각각 온전하다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const email = 'a@r4ga8.example.test';
  store.put('websiteInquiries', 'r4-ga8-i1', r3Inquiry(store, 'r4-ga8-i1', email, f.nowIso()));
  const p1 = newProject(f, { title: 'R4 GA8 P1', contact: email, owner: 'pulse' });
  const p2 = newProject(f, { title: 'R4 GA8 P2', contact: email, owner: 'pulse' });
  const p3 = newProject(f, { title: 'R4 GA8 P3', contact: email, owner: 'pulse2' });
  f.app.crmHub.syncAllEntities();
  const c1 = f.projectCustomerId(p1.id);
  assert.equal(f.projectCustomerId(p3.id), c1);
  assert.equal((await f.req(`/api/crm/customers/${enc(c1)}/notes`, { user: 'pulse', body: { text: 'P1 · P2 단골', tags: ['단골'] } })).status, 201);
  assert.deepEqual([...store.get('crmCustomerProfiles', c1).tagScopes['단골'].refs.projects].sort(), [p1.id, p2.id].sort());

  setContact(f, p1.id, 'b@r4ga8.example.test');
  const c2 = f.projectCustomerId(p1.id);
  setContact(f, p2.id, 'c@r4ga8.example.test');
  const c3 = f.projectCustomerId(p2.id);
  assert.equal(new Set([c1, c2, c3]).size, 3);
  const dormant = store.get('crmCustomerProfiles', c1);
  assert.equal(storedTagNames(dormant).includes('단골'), false, '휴면 태그는 활성 태그에서 빠진다');
  assert.deepEqual(cohortsOf(dormant), [{ tag: '단골', refs: { projects: [p1.id, p2.id], pathCases: [] } }]);

  // P3 담당자가 동명 태그를 새로 붙이면 순수 P3 범위 태그로 생성(떼어 둔 P1 · P2와 섞이지 않음)
  assert.equal((await f.req(`/api/crm/customers/${enc(c1)}/notes`, { user: 'pulse2', body: { text: 'P3 단골', tags: ['단골'] } })).status, 201);
  const fresh = store.get('crmCustomerProfiles', c1);
  assert.deepEqual(fresh.tagScopes['단골'], { scopes: ['clients'], refs: { projects: [p3.id], pathCases: [] } });
  assert.equal(cohortsOf(fresh).length, 1, 'P1 · P2 코호트는 그대로');

  // P3 단독 이동: P3의 태그가 C4로 온전히 따라간다
  setContact(f, p3.id, 'd@r4ga8.example.test');
  const c4 = f.projectCustomerId(p3.id);
  assert.equal(new Set([c1, c2, c3, c4]).size, 4);
  assert.deepEqual(store.get('crmCustomerProfiles', c4).tagScopes['단골'].refs.projects, [p3.id]);
  assert.equal(Object.hasOwn(store.get('crmCustomerProfiles', c4).tagScopes['단골'], '_detachedRefs'), false);
  assert.equal(await seesOn(f, 'pulse2', c4, c => c.tags.includes('단골')), true, 'P3 담당자는 C4에서 태그를 본다');
  assert.equal(storedTagNames(store.get('crmCustomerProfiles', c1)).includes('단골'), false);

  // C3 → C2 병합: C1 코호트(P1 · P2)가 C2로 온전히 복원된다
  setContact(f, p2.id, 'b@r4ga8.example.test');
  assert.equal(f.projectCustomerId(p2.id), c2);
  const reunited = store.get('crmCustomerProfiles', c2);
  assert.deepEqual([...reunited.tagScopes['단골'].refs.projects].sort(), [p1.id, p2.id].sort());
  assert.equal(Object.hasOwn(reunited.tagScopes['단골'], '_detachedRefs'), false);
  assert.equal(cohortsOf(store.get('crmCustomerProfiles', c1)).length, 0, 'C1 코호트 정리');
  assert.equal(await seesOn(f, 'pulse', c2, c => c.tags.includes('단골')), true);
  assert.equal(await seesOn(f, 'pulse2', c4, c => c.tags.includes('단골')), true);
  const pub = await f.req(`/api/crm/customers/${enc(c1)}`, { user: 'admin' });
  assert.equal(JSON.stringify(pub.data).includes('dormantTagCohorts'), false, '코호트는 응답에 나가지 않음');
  assert.equal(f.app.crmHub.syncAllEntities(), 0);
});

test('R4 GA10(updateScopedTags): 비관리자가 떼어 둔 참조만 남은 태그를 지우면 코호트로 격리되고, 떼어 둔 P2가 돌아오면 P2 범위로 복원된다', async t => {
  const f = await fixture(t);
  const { store } = f.app;
  const email = 'a@r4ga10.example.test';
  store.put('websiteInquiries', 'r4-ga10-i1', r3Inquiry(store, 'r4-ga10-i1', email, f.nowIso()));
  const p1 = newProject(f, { title: 'R4 GA10 P1', contact: email, owner: 'pulse' });
  const p2 = newProject(f, { title: 'R4 GA10 P2', contact: email, owner: 'pulse' });
  f.app.crmHub.syncAllEntities();
  const c1 = f.projectCustomerId(p1.id);
  assert.equal((await f.req(`/api/crm/customers/${enc(c1)}/notes`, { user: 'pulse', body: { text: '공유', tags: ['이탈주의'] } })).status, 201);
  setContact(f, p2.id, 'b@r4ga10.example.test');
  assert.notEqual(f.projectCustomerId(p2.id), c1);
  assert.deepEqual(store.get('crmCustomerProfiles', c1).tagScopes['이탈주의']._detachedRefs, { projects: [p2.id], pathCases: [] });

  assert.equal((await f.req(`/api/crm/customers/${enc(c1)}/notes`, { user: 'pulse', body: { text: '태그 지움', tags: [] } })).status, 201);
  const removed = store.get('crmCustomerProfiles', c1);
  assert.equal(storedTagNames(removed).includes('이탈주의'), false);
  assert.equal(Object.hasOwn(removed.tagScopes, '이탈주의'), false);
  assert.deepEqual(cohortsOf(removed), [{ tag: '이탈주의', refs: { projects: [p2.id], pathCases: [] } }]);

  setContact(f, p2.id, email);
  assert.equal(f.projectCustomerId(p2.id), c1);
  const back = store.get('crmCustomerProfiles', c1);
  assert.deepEqual(back.tagScopes['이탈주의'], { scopes: ['clients'], refs: { projects: [p2.id], pathCases: [] } });
  assert.equal(cohortsOf(back).length, 0);
});

test('문의 메일 보내기는 함께 답하는 그 분의 다른 문의 번호(expectRevisions)가 그사이 바뀌었거나 없거나 다른 분의 것이면 보내기 전에 409로, 꼴이 틀리면 400으로 거절한다(문의 답장 11회차 GPT)', async t => {
  const sentPayloads = [];
  const mailFetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}'));
    if (body.op === 'ping') {
      return new Response(JSON.stringify({ status: 'ok', version: 1, remaining: 50 }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    sentPayloads.push(body);
    return new Response(JSON.stringify({ ok: true, status: 'sent', version: 1 }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const f = await fixture(t, { mailFetch, extraResponses: [{ responseId: 'resp-crm-921', email: 'owner@hanok-bakery.example.test', type: 'PULSE · 제작 협업·작품 이용·광고', message: '견적서 파일도 함께 받을 수 있을까요?', hoursAgo: 2 }] });
  const relayUrl = 'https://script.google.com/macros/s/AKfycb123456789012345678901234/exec';
  assert.equal((await f.req('/api/settings/pulse-mail', { body: { relayUrl } })).status, 200);
  assert.equal((await f.req('/api/settings/pulse-mail/ping', { body: {} })).status, 200);
  assert.equal((await f.req('/api/settings/pulse-mail', { body: { enabled: true } })).status, 200);
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });
  const 목록 = async () => (await f.req('/api/website-inquiries')).data.items;
  const 읽기 = async id => (await 목록()).find(i => i.id === id);
  const [a, b] = (await 목록()).filter(i => i.email.toLowerCase() === 'owner@hanok-bakery.example.test').sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  const 학생 = (await 목록()).find(i => i.email === 'student@ub-path.example.test');
  assert.ok(a && b && 학생);
  const 보내기 = (row, extra = {}) => f.req(`/api/website-inquiries/${encodeURIComponent(row.id)}/send-reply`, {
    body: { confirmSend: true, subject: '견적 안내드립니다', body: '안녕하세요, 문의에 답변드립니다.', revision: row.revision, ...extra },
  });
  // ① 꼴이 틀린 확인 값(배열, 음수, 소수, 글 번호, 이상한 id, 101개)은 400이다
  for (const expectRevisions of [[], { [b.id]: -1 }, { [b.id]: 1.5 }, { [b.id]: String(b.revision) }, { '../x': 1 }, Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`x${i}`, 1]))]) {
    const 틀림 = await 보내기(a, { expectRevisions });
    assert.equal(틀림.status, 400, JSON.stringify(expectRevisions).slice(0, 80));
    assert.equal(틀림.data?.code, 'SYNK_INQUIRY_BAD_EXPECT_REVISIONS');
  }
  assert.equal(sentPayloads.length, 0);
  // ② 보내는 쪽이 읽은 뒤 담당자가 b를 고쳤다(번호가 바뀜) → 메일을 내지 않고 409다
  assert.equal((await f.req('/api/website-inquiries/' + encodeURIComponent(b.id), { body: { status: 'reviewing', replyDraft: '', revision: b.revision } })).status, 200);
  const 바뀜 = await 보내기(a, { expectRevisions: { [a.id]: a.revision, [b.id]: b.revision } });
  assert.equal(바뀜.status, 409);
  assert.equal(바뀜.data?.code, 'SYNK_INQUIRY_ROWS_CHANGED');
  // ③ 없는 문의와 ④ 다른 분의 문의도 409다
  for (const expectRevisions of [{ [a.id]: a.revision, 'resp-none-1': 1 }, { [a.id]: a.revision, [학생.id]: 학생.revision }]) {
    const r = await 보내기(a, { expectRevisions });
    assert.equal(r.status, 409, JSON.stringify(expectRevisions));
    assert.equal(r.data?.code, 'SYNK_INQUIRY_ROWS_CHANGED');
  }
  assert.equal(sentPayloads.length, 0, '거절한 보내기는 메일을 내지 않는다');
  assert.equal((await 읽기(a.id)).status, a.status, '거절한 문의의 상태는 그대로다');
  // ⑤ 지금 번호로 다시 읽고 보내면 나간다
  const 지금b = await 읽기(b.id);
  assert.equal((await 보내기(a, { expectRevisions: { [a.id]: a.revision, [b.id]: 지금b.revision } })).status, 200);
  assert.equal(sentPayloads.length, 1);
  // ⑥ 두 확인 값의 꼴은 줄에 서기 전에 모두 본다. 이미 보낸 a를 「없음」으로 본 expectSent(견주기라면 409)와 꼴이 틀린 expectRevisions를 함께 보내도 400이고,
  // 번호가 옛것인 보내기(줄 안이라면 409)에 꼴이 틀린 expectSent를 보내도 400이다(12회차 GPT · 카본)
  const 보낸a = await 읽기(a.id);
  const 섞임 = await 보내기(보낸a, { expectSent: { [a.id]: null }, expectRevisions: { [a.id]: -1 } });
  assert.equal(섞임.status, 400);
  assert.equal(섞임.data?.code, 'SYNK_INQUIRY_BAD_EXPECT_REVISIONS');
  const 옛번호 = await 보내기({ ...보낸a, revision: 보낸a.revision - 1 }, { expectSent: [] });
  assert.equal(옛번호.status, 400);
  assert.equal(옛번호.data?.code, 'SYNK_INQUIRY_BAD_EXPECT_SENT');
  // ⑦ 기록은 있는데 읽을 수 없는 발송 시각은 「발송 없음」(null)으로 보지 않고 보내기 전에 멈춘다(12회차 GPT)
  const 옛meta = f.app.store.get('crmInquiryMeta', b.id);
  f.app.store.put('crmInquiryMeta', b.id, { ...(옛meta || { id: b.id }), replySentAt: 'invalid-date' });
  const 못읽음 = await 보내기(지금b, { expectSent: { [b.id]: null } });
  assert.equal(못읽음.status, 409);
  assert.equal(못읽음.data?.code, 'SYNK_INQUIRY_SENT_UNREADABLE');
  // 빈 글은 기록이 없는 것이라 그대로 나간다
  f.app.store.put('crmInquiryMeta', b.id, { ...(옛meta || { id: b.id }), replySentAt: '' });
  assert.equal(sentPayloads.length, 1, '읽을 수 없는 기록 앞에서는 메일을 내지 않는다');
  // 확인 값에는 그 분의 모든 문의(이미 보낸 a 포함)를 싣는다(13회차 GPT)
  const a때 = Date.parse((await f.req('/api/crm/inquiry-meta')).data.byId[a.id].replySentAt);
  assert.ok(Number.isFinite(a때));
  assert.equal((await 보내기(await 읽기(b.id), { expectSent: { [a.id]: a때, [b.id]: null } })).status, 200);
  assert.equal(sentPayloads.length, 2);
});

// 사무실 긴급 대기의 문의 줄에 더한 자세히 칸(email · message · channel · inquiryType · classifiedAt · customer) 시험 자료.
// 빵집 사장님은 50시간 전과 2시간 전에 문의했고 프로젝트가 하나 있다. 같은 분이 일곱 번 낸 문의와 솔리오 피드백 하나도 둔다.
// 긴 문의는 4,000번째 글자 자리에 이모지를 두어 짝 글자를 반으로 가르지 않는지 본다
const LONG_INQUIRY = '가'.repeat(3999) + '😀' + '끝'.repeat(1200);
async function urgentDetailFixture(t) {
  const f = await fixture(t, {
    extraResponses: [
      { responseId: 'resp-crm-long', hoursAgo: 2, email: 'owner@hanok-bakery.example.test', type: 'PULSE · 제작 협업·작품 이용·광고', message: LONG_INQUIRY },
      ...Array.from({ length: 7 }, (_, i) => ({ responseId: 'resp-crm-many-' + i, hoursAgo: 30 + i * 24, email: 'many@repeat.example.test', type: 'SHIFT · AI 업무 자동화', message: `자동화 문의 ${i + 1}번째예요.` })),
    ],
  });
  await f.req('/api/website-inquiries/configure', { body: { enabled: true, revision: 0 } });
  await f.req('/api/website-inquiries/collect', { body: {} });
  const project = f.app.clientProjects.save(f.users.admin, { title: '한옥 빵집 신메뉴 숏폼', customerName: '빵집 사장님', contact: 'owner@hanok-bakery.example.test', ownerId: f.users.pulse.id, nextContactDate: f.kstDayShift(-1), summary: '신메뉴 숏폼 3편' }).project;
  f.app.websiteInquiries.receiveSolio({ account: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', requestId: '11111111-2222-4333-8444-555555555561', kind: 'bug', text: '저장 버튼이 가끔 느려요', appVersion: '1.4.0' });
  const rows = (await f.req('/api/website-inquiries')).data.items;
  const inquiries = {
    first: rows.find(row => row.email === 'owner@hanok-bakery.example.test' && !row.message.startsWith('가')),
    long: rows.find(row => row.message.startsWith('가가')),
    solio: rows.find(row => row.source === 'solio-app'),
    many: rows.filter(row => row.email === 'many@repeat.example.test').sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
  assert.ok(inquiries.first && inquiries.long && inquiries.solio && inquiries.many.length === 7, '시험 전제: 문의가 모두 들어왔다');
  const urgent = async (user = 'admin') => {
    const res = await f.req('/api/crm/urgent-queue', { user });
    assert.equal(res.status, 200);
    return res.data.items;
  };
  const itemOf = (items, row) => {
    const item = items.find(entry => entry.id === 'crm-inq:' + row.id);
    assert.ok(item, '긴급 대기에 문의 줄이 있다: ' + row.id);
    return item;
  };
  const kst = iso => new Date(Date.parse(iso) + 9 * 3600000).toISOString().slice(0, 10);
  return { f, project, inquiries, urgent, itemOf, kst };
}

test('긴급 대기 문의 줄 email: 관리자에게 문의 메일 주소를 싣고, 메일이 없는 솔리오 피드백은 빈 글자다', async t => {
  const { inquiries, urgent, itemOf } = await urgentDetailFixture(t);
  const items = await urgent();
  assert.equal(itemOf(items, inquiries.long).email, 'owner@hanok-bakery.example.test');
  assert.equal(itemOf(items, inquiries.first).email, 'owner@hanok-bakery.example.test');
  assert.equal(itemOf(items, inquiries.many[0]).email, 'many@repeat.example.test');
  assert.equal(itemOf(items, inquiries.solio).email, '');
});

test('긴급 대기 문의 줄 message: 문의 전문을 4,000자에서 자르되 짝 글자는 가르지 않고, 짧은 문의는 그대로이며 summary는 180자 그대로다', async t => {
  const { inquiries, urgent, itemOf } = await urgentDetailFixture(t);
  const items = await urgent();
  assert.equal(inquiries.long.message, LONG_INQUIRY, '시험 전제: 문의 자세히는 전문을 준다');
  const long = itemOf(items, inquiries.long);
  assert.equal(long.message, LONG_INQUIRY.slice(0, 3999), '4,000번째 자리의 이모지 반쪽은 버린다');
  assert.equal(long.summary, LONG_INQUIRY.slice(0, 180));
  assert.equal(itemOf(items, inquiries.first).message, inquiries.first.message);
  assert.equal(itemOf(items, inquiries.solio).message, inquiries.solio.message);
});

test('긴급 대기 문의 줄 channel: 고객 기록 타임라인과 같은 말로 홈페이지 문의와 솔리오 피드백을 나눈다', async t => {
  const { f, inquiries, urgent, itemOf } = await urgentDetailFixture(t);
  const items = await urgent();
  assert.equal(itemOf(items, inquiries.long).channel, '홈페이지 문의');
  assert.equal(itemOf(items, inquiries.solio).channel, '솔리오 피드백');
  const timeline = (await f.req('/api/crm/customers')).data.items.flatMap(row => row.timeline);
  for (const row of [inquiries.long, inquiries.first, inquiries.solio]) {
    assert.equal(timeline.find(entry => entry.id === 'inq:' + row.id).source, itemOf(items, row).channel);
  }
});

test('긴급 대기 문의 줄 inquiryType: 분류 이름을 싣는다(없으면 문의 유형)', async t => {
  const { inquiries, urgent, itemOf } = await urgentDetailFixture(t);
  const items = await urgent();
  for (const row of [inquiries.first, inquiries.long, inquiries.solio, ...inquiries.many]) {
    const expected = row.classification?.label || row.type || '';
    assert.ok(expected, '시험 전제: 분류 이름이 있다');
    assert.equal(itemOf(items, row).inquiryType, expected);
  }
  assert.notEqual(itemOf(items, inquiries.long).inquiryType, itemOf(items, inquiries.many[0]).inquiryType, '문의마다 제 분류를 싣는다');
});

test('긴급 대기 문의 줄 classifiedAt: 자동 분류 기록에서 다시 나눈 때, 없으면 처음 나눈 때를 ISO로 싣고 기록이 없으면 빈 글자다', async t => {
  const { f, inquiries, urgent, itemOf } = await urgentDetailFixture(t);
  const meta = id => f.app.store.get('csTriageMeta', id);
  let items = await urgent();
  const imported = meta(inquiries.long.id);
  assert.ok(imported?.triagedAt, '시험 전제: 접수 때 자동 분류가 돌았다');
  assert.equal(itemOf(items, inquiries.long).classifiedAt, new Date(imported.reclassifiedAt || imported.triagedAt).toISOString());
  f.app.store.put('csTriageMeta', inquiries.first.id, { ...meta(inquiries.first.id), triagedAt: '2026-12-01T01:02:03.000Z', reclassifiedAt: '2026-12-02T04:05:06.000Z' });
  f.app.store.put('csTriageMeta', inquiries.long.id, { ...imported, triagedAt: '2026-12-03T00:00:00Z', reclassifiedAt: null });
  items = await urgent();
  assert.equal(itemOf(items, inquiries.first).classifiedAt, '2026-12-02T04:05:06.000Z', '다시 나눈 때가 먼저다');
  assert.equal(itemOf(items, inquiries.long).classifiedAt, '2026-12-03T00:00:00.000Z', '다시 나눈 적이 없으면 처음 나눈 때');
  assert.ok(!meta(inquiries.solio.id), '시험 전제: 솔리오 피드백에는 자동 분류 기록이 없다');
  assert.equal(itemOf(items, inquiries.solio).classifiedAt, '');
});

test('긴급 대기 문의 줄 customer: 합쳐진 고객 기록에서 문의 · 프로젝트 수, 함께한 날 수, 가장 최근 프로젝트 담당, 이 문의를 뺀 최근 기록 5개를 새것부터 싣는다', async t => {
  const { f, project, inquiries, urgent, itemOf, kst } = await urgentDetailFixture(t);
  const days = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000);
  const labelOf = row => row.classification?.label || row.type || '문의';
  const today = kst(f.nowIso());
  // 같은 사장님의 두 번째 프로젝트를 1분 뒤에 관리자가 맡아 만든다: 담당은 가장 최근에 만든 프로젝트의 담당
  const later = new Date(Date.parse(f.nowIso()) + 60000).toISOString();
  f.setClock(later);
  const second = f.app.clientProjects.save(f.users.admin, { title: '한옥 빵집 매장 사진', customerName: '빵집 사장님', contact: 'owner@hanok-bakery.example.test', ownerId: f.users.admin.id, summary: '매장 사진' }).project;
  let items = await urgent();
  const bakery = {
    inquiries: 2,
    projects: 2,
    sinceDays: days(today, kst(inquiries.first.createdAt)),
    ownerName: '관리자 유호',
  };
  assert.ok(bakery.sinceDays >= 2, '시험 전제: 첫 문의는 50시간 전');
  assert.deepEqual(itemOf(items, inquiries.long).customer, {
    ...bakery,
    history: [
      { kind: 'project', title: second.title, date: kst(second.updatedAt) },
      { kind: 'project', title: project.title, date: kst(project.updatedAt) },
      { kind: 'inquiry', title: labelOf(inquiries.first), date: kst(inquiries.first.createdAt) },
    ],
  }, '긴 문의의 기록에는 자기 자신이 없다');
  assert.deepEqual(itemOf(items, inquiries.first).customer.history.map(entry => [entry.kind, entry.date]), [
    ['project', kst(second.updatedAt)],
    ['project', kst(project.updatedAt)],
    ['inquiry', kst(inquiries.long.createdAt)],
  ], '첫 문의의 기록에는 2시간 전 문의가 남고 자기 자신은 빠진다');
  // 같은 분이 일곱 번 문의: 기록은 자기를 뺀 여섯 중 최근 다섯
  for (const [index, row] of inquiries.many.entries()) {
    const customer = itemOf(items, row).customer;
    assert.equal(customer.inquiries, 7);
    assert.equal(customer.projects, 0);
    assert.equal(customer.ownerName, '');
    assert.equal(customer.sinceDays, days(today, kst(inquiries.many.at(-1).createdAt)));
    assert.deepEqual(customer.history, inquiries.many.filter((_, i) => i !== index).slice(0, 5).map(other => ({ kind: 'inquiry', title: labelOf(other), date: kst(other.createdAt) })));
  }
  // 솔리오 피드백은 그 한 건만 있는 고객이다
  assert.deepEqual(itemOf(items, inquiries.solio).customer, { inquiries: 1, projects: 0, sinceDays: 0, ownerName: '', history: [] });
  // 고객 기록 응답에는 고객 요약용 밑줄 칸이 새지 않는다
  const listed = (await f.req('/api/crm/customers')).data.items;
  assert.ok(listed.length && listed.every(row => !Object.keys(row).some(key => key.startsWith('_'))));
  items = await urgent();
  assert.equal(itemOf(items, inquiries.long).customer.ownerName, '관리자 유호', '다시 불러도 같다');
});

test('문의 자세히와 고객 기록을 열 수 없는 계정의 긴급 대기에는 문의 줄이 없고 email · message · customer도 어느 줄에도 없다', async t => {
  const { f, inquiries, urgent } = await urgentDetailFixture(t);
  let seenOtherItems = 0;
  for (const user of ['pulse', 'pulse2', 'teacher', 'viewer']) {
    const items = await urgent(user);
    seenOtherItems += items.length;
    assert.equal(items.some(item => item.kind === 'inquiry'), false, user + ': 문의 줄 없음');
    for (const item of items) {
      for (const key of ['email', 'message', 'customer']) assert.equal(Object.hasOwn(item, key), false, `${user} · ${item.kind} · ${key}`);
    }
    assert.equal((await f.req('/api/website-inquiries/' + encodeURIComponent(inquiries.long.id), { user })).status, 403, user + ': 같은 계정은 문의 자세히도 못 연다');
  }
  assert.ok(seenOtherItems > 0, '시험 전제: 문의가 아닌 줄(연락일 리마인더)은 받는다');
  // 문의 줄이 없으면 고객 기록(고객 연결 동기화)을 계산하지 않는다. 관리자는 미리 한 번 불러 고객 연결을 만들어 둔다
  f.app.crmHub.urgentQueue(f.users.admin);
  const kinds = [];
  const all = f.app.store.all.bind(f.app.store);
  f.app.store.all = kind => { kinds.push(kind); return all(kind); };
  try {
    f.app.crmHub.urgentQueue(f.users.pulse);
    assert.equal(kinds.includes('crmEntityLinks'), false, '문의 줄이 없는 사람은 고객 기록을 만들지 않는다');
    f.app.crmHub.urgentQueue(f.users.admin);
    assert.equal(kinds.filter(kind => kind === 'crmEntityLinks').length, 1, '관리자는 한 번만 만든다');
    assert.equal(kinds.filter(kind => kind === 'websiteInquiries').length, 2, '문의 원본은 긴급 대기 한 번과 고객 연결 동기화 한 번만 읽는다');
  } finally {
    delete f.app.store.all;
  }
  const admin = (await urgent()).filter(item => item.kind === 'inquiry');
  assert.ok(admin.length >= 10 && admin.every(item => typeof item.email === 'string' && typeof item.message === 'string' && Object.hasOwn(item, 'customer')), '관리자는 셋 다 받는다');
});

test('긴급 대기 문의 줄: 분류 기록이나 고객 기록을 못 읽으면 그 칸만 비우고, 운영 기록에는 요청마다 한 줄씩 오류 이름만 남긴다', async t => {
  const { f, inquiries, urgent, itemOf } = await urgentDetailFixture(t);
  const lines = [];
  t.mock.method(console, 'error', (...args) => { lines.push(args.map(String).join(' ')); });
  const get = f.app.store.get.bind(f.app.store);
  // 메일 주소가 든 오류 글로 던져, 운영 기록에 오류 글이 섞이지 않는지도 본다
  t.mock.method(f.app.store, 'get', (kind, ...rest) => {
    if (kind === 'csTriageMeta' || kind === 'crmCustomerProfiles') throw Object.assign(new Error('읽기 실패 owner@hanok-bakery.example.test'), { code: 'EIO' });
    return get(kind, ...rest);
  });
  const items = await urgent();
  const first = itemOf(items, inquiries.first), many = itemOf(items, inquiries.many[0]);
  for (const item of [first, many]) {
    assert.equal(item.classifiedAt, '', '분류 시각만 빈다');
    assert.equal(item.customer, null, '고객 요약만 빈다');
    assert.equal(typeof item.message, 'string');
  }
  const ours = lines.filter(line => line.startsWith('SYNK_CRM_URGENT_')).sort();
  assert.deepEqual(ours, ['SYNK_CRM_URGENT_CUSTOMER_SUMMARY_FAILED EIO', 'SYNK_CRM_URGENT_TRIAGE_META_FAILED EIO'], '문의가 여럿이어도 요청마다 한 줄씩');
  assert.ok(ours.every(line => !line.includes('@')), '메일 주소나 오류 글은 남기지 않는다');
});
