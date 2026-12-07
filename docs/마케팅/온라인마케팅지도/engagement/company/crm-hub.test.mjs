import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { createCompanyApp } from './server.mjs';
import { customerKeyFor } from './crm-hub.mjs';

async function fixture(t, { mailFetch = null } = {}) {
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
  makeUser('teacher', {
    name: '강사 소라',
    email: 'sora@synk.example.test',
    role: 'member',
    workspaceProfile: { version: 1, revision: 1, memberships: [{ company: 'LAB', role: 'teacher' }], duties: [] },
  });
  makeUser('viewer', { name: '열람자 민수', email: 'viewer@synk.example.test', role: 'viewer' });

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

  return { app, users, req, kstDayShift, setClock: iso => { nowIso = iso; } };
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
  const bakery = listAdmin.data.items.find(row => row.key === bakeryKey);
  assert.ok(bakery, '이메일 기준 고객이 병합되어야 함');
  assert.equal(bakery.counts.inquiries, 1);
  assert.equal(bakery.counts.projects, 1);
  assert.equal(bakery.journey.track, 'business');
  assert.ok(bakery.waitingHours >= 48, '미답변 문의 경과 시간이 계산되어야 함');

  // 4) 일반 제작 담당자(pulse)는 자기 프로젝트 고객은 보지만 홈페이지 문의 원문은 절대 볼 수 없음
  const listPulse = await f.req('/api/crm/customers', { user: 'pulse' });
  assert.equal(listPulse.status, 200);
  const bakeryPulse = listPulse.data.items.find(row => row.key === bakeryKey);
  assert.ok(bakeryPulse);
  assert.equal(bakeryPulse.counts.inquiries, 0, '일반 직원에게 관리자 전용 문의가 노출되면 안 됨');
  assert.equal(bakeryPulse.counts.projects, 1);
  assert.equal(listPulse.data.items.some(row => row.email === 'student@ub-path.example.test'), false, '권한 없는 학생 문의 비노출');

  // 5) 메모 & Brand Kit 저장 + https URL 검증 + viewer 차단
  const noteRes = await f.req(`/api/crm/customers/${encodeURIComponent(bakeryKey)}/notes`, {
    user: 'pulse',
    body: { text: '사장님이 따뜻한 우드 톤 영상을 선호하세요.', tags: ['단골후보', '카페'] },
  });
  assert.equal(noteRes.status, 201);
  assert.equal(noteRes.data.note.text, '사장님이 따뜻한 우드 톤 영상을 선호하세요.');

  const badBrand = await f.req(`/api/crm/customers/${encodeURIComponent(bakeryKey)}/brand-kit`, {
    user: 'pulse',
    body: { consented: true, brandName: '한옥베이커리', logoUrl: 'javascript:alert(1)' },
  });
  assert.equal(badBrand.status, 400);

  const okBrand = await f.req(`/api/crm/customers/${encodeURIComponent(bakeryKey)}/brand-kit`, {
    user: 'pulse',
    body: { consented: true, brandName: '한옥베이커리', logoUrl: 'https://cdn.example.test/logo.png', colors: ['#FED027', '#1C1B18'], mascotNote: '몽글 베이커' },
  });
  assert.equal(okBrand.status, 200);
  assert.equal(okBrand.data.brandKit.consented, true);
  assert.deepEqual(okBrand.data.brandKit.colors, ['#FED027', '#1C1B18']);

  // viewer는 쓰기 차단, CSRF 없는 요청도 차단
  const viewerWrite = await f.req(`/api/crm/customers/${encodeURIComponent(bakeryKey)}/notes`, { user: 'viewer', body: { text: '시도' } });
  assert.equal(viewerWrite.status, 403);
  const noCsrf = await f.req(`/api/crm/customers/${encodeURIComponent(bakeryKey)}/notes`, { user: 'pulse', csrf: false, body: { text: '시도' } });
  assert.equal(noCsrf.status, 403);

  // 상세 조회에 타임라인·메모·Brand Kit 반영
  const detail = await f.req(`/api/crm/customers/${encodeURIComponent(bakeryKey)}`, { user: 'admin' });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.customer.brandKit.brandName, '한옥베이커리');
  assert.ok(detail.data.customer.timeline.length >= 3);
  assert.ok(createdProj.project.id);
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
  const adminNote = await f.req(`/api/crm/customers/${encodeURIComponent(studentKey)}/notes`, {
    user: 'admin',
    body: { text: '관리자 전용 상담 메모' },
  });
  assert.equal(adminNote.status, 201);
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(studentKey)}`, { user: 'teacher' })).status, 404);
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(studentKey)}/notes`, { user: 'teacher', body: { text: '우회 쓰기' } })).status, 404);
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(studentKey)}/brand-kit`, { user: 'teacher', body: { consented: true, brandName: '변조' } })).status, 404);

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
  const deniedBrand = await f.req(`/api/crm/customers/${encodeURIComponent(bakeryKey)}/brand-kit`, {
    user: 'pulse',
    body: { consented: false, brandName: '미동의브랜드', logoUrl: 'https://cdn.example.test/x.png', colors: ['#112233'] },
  });
  assert.equal(deniedBrand.status, 400);

  // 동의 후 저장 → 철회(consented: false) 시 브랜드 자산이 비워짐
  const grantedBrand = await f.req(`/api/crm/customers/${encodeURIComponent(bakeryKey)}/brand-kit`, {
    user: 'pulse',
    body: { consented: true, brandName: '한옥베이커리', logoUrl: 'https://cdn.example.test/ok.png', colors: ['#FED027'], mascotNote: '호빵이', toneNote: '따뜻하게' },
  });
  assert.equal(grantedBrand.status, 200);
  const revokedBrand = await f.req(`/api/crm/customers/${encodeURIComponent(bakeryKey)}/brand-kit`, {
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
    const r = await f.req(`/api/crm/customers/${encodeURIComponent(bakeryKey)}/notes`, { user: 'pulse', body: { text: `메모번호-${i}` } });
    assert.equal(r.status, 201);
  }
  const storedProfile = f.app.store.get('crmCustomerProfiles', bakeryKey);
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
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(studentKey)}/notes`, { user: 'admin', body: { text: '관리자 비밀 문의 메모' } })).status, 201);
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
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(projKey)}/notes`, { user: 'pulse', body: { text: '이메일 추가 전 메모' } })).status, 201);
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(projKey)}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: '초기브랜드' } })).status, 200);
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
  assert.equal(oldKeyView.data.customer.key, newMailKey);
  // 이메일 추가 후 메모 저장 시 링크가 기록되고, 이후 이메일 오타를 수정해도 기존 프로필이 이어져야 함
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(newMailKey)}/notes`, { user: 'pulse', body: { text: '이메일 정정 전 메모' } })).status, 201);
  f.app.store.put('clientProjects', noMailProj.id, { ...f.app.store.get('clientProjects', noMailProj.id), contact: 'fixed@brand.example.test' });
  const fixedMailKey = customerKeyFor({ email: 'fixed@brand.example.test' });
  const afterFix = await f.req(`/api/crm/customers/${encodeURIComponent(fixedMailKey)}`, { user: 'pulse' });
  assert.equal(afterFix.status, 200);
  assert.equal(afterFix.data.customer.notes.some(n => n.text === '이메일 정정 전 메모'), true, '이메일 오타 정정 후에도 기존 메모가 승계되어야 함');
  assert.equal(afterFix.data.customer.brandKit.brandName, '초기브랜드', '이메일 오타 정정 후에도 브랜드 킷이 승계되어야 함');

  // 실명이 없는 문의에 브랜드 킷을 저장하면 대표 이름이 이메일 앞자리('owner') 대신 브랜드명으로 표시되어야 함 (A2)
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(bakeryKey)}/brand-kit`, {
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
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(studentKey)}/notes`, { user: 'pulse', body: { text: '변경 전 프로젝트 메모' } })).status, 201);
  f.app.store.put('clientProjects', linkedToStudent.id, { ...f.app.store.get('clientProjects', linkedToStudent.id), contact: 'newcontact@other.example.test' });
  const newOtherKey = customerKeyFor({ email: 'newcontact@other.example.test' });
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(newOtherKey)}/notes`, { user: 'pulse', body: { text: '새 담당자 메모' } })).status, 201);
  const studentStillIntact = await f.req(`/api/crm/customers/${encodeURIComponent(studentKey)}`, { user: 'admin' });
  assert.equal(studentStillIntact.status, 200);
  assert.equal(studentStillIntact.data.customer.notes.some(n => n.text.includes('관리자 비밀 문의 메모')), true, '타 고객 프로필이 비관리자 저장으로 삭제되면 안 됨');

  // 설계검토 P1-b: 브랜드 킷 동의 철회(withdrawnAt 묘비) 후 남아 있는 과거 proj:<id> 동의 키트가 부활하면 안 됨
  const p2 = f.app.clientProjects.save(f.users.admin, { title: '묘비 검증 프로젝트', customerName: '묘비고객', ownerId: f.users.pulse.id }).project;
  const p2Key = customerKeyFor({ projectId: p2.id });
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(p2Key)}/brand-kit`, { user: 'pulse', body: { consented: true, brandName: '구브랜드' } })).status, 200);
  f.app.store.put('clientProjects', p2.id, { ...f.app.store.get('clientProjects', p2.id), contact: 'tomb@brand.example.test' });
  const tombKey = customerKeyFor({ email: 'tomb@brand.example.test' });
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(tombKey)}/brand-kit`, { user: 'pulse', body: { consented: false } })).status, 200);
  // 다른 팀의 미정리 구 proj 문서가 늦게 발견되더라도 withdrawnAt 이후 동의가 아니므로 부활 금지
  f.app.store.put('crmCustomerProfiles', p2Key, {
    key: p2Key,
    displayName: '',
    email: '',
    tags: [],
    notes: [],
    brandKit: { consented: true, consentedAt: '2026-01-01T00:00:00.000Z', brandName: '부활금지브랜드', logoUrl: '', colors: [], mascotNote: '', toneNote: '' },
    revision: 1,
    updatedAt: '2026-01-01T00:00:00.000Z',
  });
  const afterTomb = await f.req(`/api/crm/customers/${encodeURIComponent(tombKey)}`, { user: 'admin' });
  assert.equal(afterTomb.data.customer.brandKit.consented, false, '동의 철회 묘비가 있는 경우 구 proj 브랜드 킷이 부활하면 안 됨');

  // 설계검토 P1-c: 스코프 없는 레거시 메모는 fail-closed로 비관리자에게 숨겨져야 함
  const legacyRaw = f.app.store.get('crmCustomerProfiles', tombKey);
  f.app.store.put('crmCustomerProfiles', tombKey, {
    ...legacyRaw,
    notes: [{ id: 'legacy-unscoped-1', text: '스코프없는구메모', authorId: f.users.admin.id, authorName: '관리자', at: '2026-01-02T00:00:00.000Z' }, ...(legacyRaw.notes || [])],
  });
  const pulseSeeLegacy = await f.req(`/api/crm/customers/${encodeURIComponent(tombKey)}`, { user: 'pulse' });
  assert.equal(pulseSeeLegacy.data.customer.notes.some(n => n.id === 'legacy-unscoped-1'), false, '스코프 없는 레거시 메모는 비관리자에게 숨겨져야 함');
  const adminSeeLegacy = await f.req(`/api/crm/customers/${encodeURIComponent(tombKey)}`, { user: 'admin' });
  assert.equal(adminSeeLegacy.data.customer.notes.some(n => n.id === 'legacy-unscoped-1'), true, '관리자는 레거시 메모를 계속 열람할 수 있어야 함');

  // R4 A1/GA3 & A2: 저장 응답에서 tagScopes·linkedProjectIds 내부 메타 제거 + 동일 태그 재입력 시 스코프 병합
  const adminTagRes = await f.req(`/api/crm/customers/${encodeURIComponent(studentKey)}/notes`, {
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
  const pulseTagRes = await f.req(`/api/crm/customers/${encodeURIComponent(studentKey)}/notes`, {
    user: 'pulse',
    body: { text: '직원 VIP 태그 추가', tags: ['VIP'] },
  });
  assert.equal(pulseTagRes.status, 201);
  assert.equal(Object.hasOwn(pulseTagRes.data.profile, 'tagScopes'), false);
  assert.equal(pulseTagRes.data.profile.tags.includes('VIP'), true, '동일 태그 재입력 시 호출자 스코프가 병합되어 보여야 함');
  assert.equal(pulseTagRes.data.profile.tags.includes('관리자비밀태그'), false, '타 도메인 비공개 태그는 숨겨져야 함');
  // R5 A2: 비관리자 직원이 자기 태그 목록을 비워도(tags: []) 관리자가 먼저 달아 둔 동명 'VIP' 태그는 삭제되면 안 됨
  const pulseClearTags = await f.req(`/api/crm/customers/${encodeURIComponent(studentKey)}/notes`, {
    user: 'pulse',
    body: { text: '직원 태그 해제', tags: [] },
  });
  assert.equal(pulseClearTags.status, 201);
  assert.equal(pulseClearTags.data.profile.tags.includes('VIP'), false, '직원 화면에서는 VIP가 빠짐');
  const adminStillHasVip = await f.req(`/api/crm/customers/${encodeURIComponent(studentKey)}`, { user: 'admin' });
  assert.equal(adminStillHasVip.data.customer.tags.includes('VIP'), true, '관리자의 동명 VIP 태그는 비관리자 해제로 삭제되면 안 됨');
  assert.ok(pulseTagProj.id);

  // R4 GA4 & R5 GA1/CA2/A3: projectLinks 없이 notes.refs.projects로만 연결된 공유 프로필 E에서 F·G로 분리 시에도 F 저장이 E를 지우면 안 됨
  const sp1 = f.app.clientProjects.save(f.users.admin, { title: '공유P1', customerName: '공유고객', contact: 'shared@split.example.test', ownerId: f.users.pulse.id }).project;
  const sp2 = f.app.clientProjects.save(f.users.admin, { title: '공유P2', customerName: '공유고객', contact: 'shared@split.example.test', ownerId: f.users.pulse.id }).project;
  const sharedKey = customerKeyFor({ email: 'shared@split.example.test' });
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(sharedKey)}/notes`, { user: 'pulse', body: { text: '공유원본메모' } })).status, 201);
  // projectLinks가 없는 상태(refs.projects 역참조만 존재)를 인위적으로 재현
  f.app.store.remove('crmProjectProfileLinks', sp1.id);
  f.app.store.remove('crmProjectProfileLinks', sp2.id);
  f.app.store.put('clientProjects', sp1.id, { ...f.app.store.get('clientProjects', sp1.id), contact: 'split-f@split.example.test' });
  f.app.store.put('clientProjects', sp2.id, { ...f.app.store.get('clientProjects', sp2.id), contact: 'split-g@split.example.test' });
  const keyF = customerKeyFor({ email: 'split-f@split.example.test' });
  const keyG = customerKeyFor({ email: 'split-g@split.example.test' });
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(keyF)}/notes`, { user: 'pulse', body: { text: 'F쪽 새 메모' } })).status, 201);
  const viewG = await f.req(`/api/crm/customers/${encodeURIComponent(keyG)}`, { user: 'pulse' });
  assert.equal(viewG.status, 200);
  assert.equal(viewG.data.customer.notes.some(n => n.text === '공유원본메모'), true, 'projectLinks 없이 refs.projects만 있는 공유 프로필도 F 저장 후 G가 승계해야 함');

  // R6 A1/GA1/CA1: 호출자가 보지 못하는 타 팀 프로젝트 P2가 E 프로필을 쓰다가 F로 연락처를 바꾼 상태에서, F의 다른 프로젝트 P1에 저장해도 P2→E 링크가 덮어써지면 안 됨
  const otherTeam = { id: 'team-other-r7', name: '타팀', active: true, createdAt: f.nowIso };
  f.app.store.put('teams', otherTeam.id, otherTeam);
  const p2Other = f.app.clientProjects.save(f.users.admin, {
    title: '타팀 프로젝트 P2',
    customerName: '타팀고객',
    contact: 'old-e@r7.example.test',
    teamId: otherTeam.id,
    ownerId: f.users.admin.id,
  }).project;
  const keyE7 = customerKeyFor({ email: 'old-e@r7.example.test' });
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(keyE7)}/notes`, { user: 'admin', body: { text: 'P2 기존 E 메모' } })).status, 201);
  // P2 연락처를 F로 변경, P1(pulse 가시)은 이미 F에 있음
  f.app.store.put('clientProjects', p2Other.id, { ...f.app.store.get('clientProjects', p2Other.id), contact: 'target-f@r7.example.test' });
  f.app.clientProjects.save(f.users.admin, {
    title: '우리팀 프로젝트 P1',
    customerName: '우리팀고객',
    contact: 'target-f@r7.example.test',
    ownerId: f.users.pulse.id,
  });
  const keyF7 = customerKeyFor({ email: 'target-f@r7.example.test' });
  assert.equal((await f.req(`/api/crm/customers/${encodeURIComponent(keyF7)}/notes`, { user: 'pulse', body: { text: 'P1 F 메모' } })).status, 201);
  // P2의 기존 링크(E)가 덮어써지지 않았으므로 관리자가 F를 열 때 P2의 기존 E 메모가 그대로 승계되어야 함
  assert.equal(f.app.store.get('crmProjectProfileLinks', p2Other.id)?.profileKey, keyE7, '병합 전 타 팀 프로젝트 링크를 덮어쓰면 안 됨');
  const adminViewF7 = await f.req(`/api/crm/customers/${encodeURIComponent(keyF7)}`, { user: 'admin' });
  assert.equal(adminViewF7.data.customer.notes.some(n => n.text === 'P2 기존 E 메모'), true, '타 팀 프로젝트 P2의 E 메모가 F에서 정상 승계되어야 함');
});
