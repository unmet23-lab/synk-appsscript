'use strict';
// 솔리오 「커뮤니티 3단계」 데스크톱 본체 테스트(설계 §4 · §6.3 · §10):
// 1) solio-community-diagnose.cjs: AI 호출 전 비밀값 차단 · PII 선행 마스킹 · CLI/BYOK/로컬폴백(2종) · 로그인 세대 감시
// 2) prepareConsent: 3종 경로 JCS SHA-256 해시 및 SYNK-talk 서버 정본과 바이트 단위 일치 확인
// 3) solio-community.cjs: 크레딧 지갑 · 바운티 취소/검토 · 비공개 진단 7종 · 공개 진단/바운티 게시 확장
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  createSolioCommunityDiagnose,
  prepareConsent,
  computeDiagnosticConsentHash,
  formatDiagnosticReplyForQna,
  scanAndNormalizeDiagnostic,
} = require('../src/solio-community-diagnose.cjs');
const { createSolioCommunity, mapError } = require('../src/solio-community.cjs');

const POST_ID = '11111111-1111-4111-8111-111111111111';
const DIAG_ID = '22222222-2222-4222-8222-222222222222';
const REPLY_ID = '33333333-3333-4333-8333-333333333333';
const REQ_ID = '44444444-4444-4444-8444-444444444444';

function fakeLlm({ cliProviders = ['claude'], byokProviders = [], onRunJson } = {}) {
  const prompts = [];
  return {
    prompts,
    runtime() {
      const mode = cliProviders.length ? 'cli' : byokProviders.length ? 'byok' : 'none';
      return { cliProviders, byokProviders, imageProviders: [], mode, notice: '' };
    },
    async runJson(opts) {
      prompts.push(opts);
      if (onRunJson) return onRunJson(opts);
      const isByok = opts.preferred === 'byok';
      return {
        ok: true,
        mode: isByok ? 'byok' : 'cli',
        provider: isByok ? (byokProviders[0] || 'claude') : cliProviders[0],
        value: {
          symptomSummary: '자동 답장 연결 시 권한 오류가 발생합니다.',
          selfChecks: ['메일 연결을 해제하고 다시 연결해 보세요.', '권한 동의 화면에서 보내기 항목을 확인해 보세요.'],
          suspectedCauses: ['OAuth 토큰 만료', '발송 권한 미동의'],
          humanAsk: '다시 연결해도 같은 오류가 뜨면 어디를 확인해야 하나요?',
        },
      };
    },
  };
}

test('로컬 1차 진단: AI 호출 전 비밀값 즉시 차단(최근 오류 코드 포함, AI 미호출) 및 이메일·로컬경로 ●●● 선행 마스킹', async () => {
  const llm = fakeLlm({ cliProviders: ['claude'] });
  const diagWithSecretErr = createSolioCommunityDiagnose({
    current: () => ({ id: 'u-1', generation: 1 }),
    appVersion: '2.4.0',
    getRecentErrorCodes: () => ['ERR_MAIL_401', 'sk-ant-api03-abcdefghijklmnopqrstuv'],
    deps: { llm },
  });
  // 최근 오류 코드에 비밀값이 있으면 AI를 호출하지 않고 SECRET_DETECTED로 즉시 차단(GA8)
  const errBlocked = await diagWithSecretErr.diagnoseLocal({
    feature: '자동 답장',
    symptom: '메일 자동 답장 연결이 계속 실패합니다.',
  });
  assert.equal(errBlocked.ok, false);
  assert.equal(errBlocked.code, 'SECRET_DETECTED');
  assert.equal(llm.prompts.length, 0);

  const diag = createSolioCommunityDiagnose({
    current: () => ({ id: 'u-1', generation: 1 }),
    appVersion: '2.4.0',
    getRecentErrorCodes: () => ['ERR_MAIL_401', 'user@shop.kr failed'],
    deps: { llm },
  });

  // 비밀값 포함 시 AI 호출 0회로 즉시 차단
  const blocked = await diag.diagnoseLocal({
    feature: '자동 답장',
    symptom: '토큰 sk-ant-api03-abcdefghijklmnopqrstuv 넣고 실행하니 오류',
    triedNote: '재시작함',
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, 'SECRET_DETECTED');
  assert.equal(llm.prompts.length, 0, '비밀값이 잡히면 AI를 절대 부르지 않는다');

  // 개인정보·경로 포함 시 프롬프트에 마스킹된 텍스트만 전달
  const ok = await diag.diagnoseLocal({
    feature: '자동 답장',
    symptom: '문의 user@shop.kr 폴더 C:\\Users\\yuho\\solio 에서 권한 오류',
    triedNote: '010-1234-5678 로 알림 테스트함',
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.diagnosticSource, 'cli_claude');
  assert.equal(ok.fallbackReason, null);
  assert.equal(ok.preMasked, true);
  assert.equal(llm.prompts.length, 1);
  const sentPrompt = llm.prompts[0].prompt;
  assert.ok(!sentPrompt.includes('user@shop.kr'), 'AI 프롬프트에 이메일 원문이 남지 않는다');
  assert.ok(!sentPrompt.includes('yuho'), 'AI 프롬프트에 로컬 사용자 이름이 남지 않는다');
  assert.ok(!sentPrompt.includes('010-1234-5678'), 'AI 프롬프트에 전화번호가 남지 않는다');
  assert.ok(sentPrompt.includes('ERR_MAIL_401'));
  assert.equal(ok.draftDiagnostic.selfChecks.length, 2);
});

test('로컬 1차 진단: CLI 우선(useByok 무시), BYOK 명시 전환, 실패 폴백, 손님→로그인 전환 중단, 500자 분할, constructor 방어', async () => {
  // CLI와 BYOK가 모두 있을 때 useByok=true여도 무료 CLI 최우선(GA6)
  const bothLlm = fakeLlm({ cliProviders: ['claude'], byokProviders: ['openai'] });
  const bothDiag = createSolioCommunityDiagnose({ current: () => ({ id: 'u-1', generation: 1 }), deps: { llm: bothLlm } });
  const cliFirst = await bothDiag.diagnoseLocal({ feature: '사무실', symptom: '부서 폴더가 열리지 않고 오류가 납니다.', useByok: true });
  assert.equal(cliFirst.ok, true);
  assert.equal(cliFirst.diagnosticSource, 'cli_claude');
  assert.equal(bothLlm.prompts[0].preferred, 'claude');

  // CLI 없고 BYOK만 있을 때 자동 과금 없이 no_tool 폴백, useByok=true일 때만 BYOK 실행
  const llm = fakeLlm({ cliProviders: [], byokProviders: ['claude'] });
  const diag = createSolioCommunityDiagnose({ current: () => ({ id: 'u-1', generation: 1 }), deps: { llm } });

  const autoRes = await diag.diagnoseLocal({ feature: '사무실', symptom: '부서 폴더가 열리지 않고 오류가 납니다.' });
  assert.equal(autoRes.ok, true);
  assert.equal(autoRes.diagnosticSource, 'local_fallback');
  assert.equal(autoRes.fallbackReason, 'no_tool');
  assert.equal(autoRes.byokAvailable, true);
  assert.equal(llm.prompts.length, 0, '구독 CLI가 없어도 명시 요청 없이는 BYOK를 자동 호출하지 않는다');
  assert.equal(autoRes.draftDiagnostic.selfChecks.length, 3);

  // 프로토타입 속성 이름(constructor)을 기능명으로 넣어도 TypeError 없이 기본 점검표 반환(GA14)
  const protoSafe = await diag.diagnoseLocal({ feature: 'constructor', symptom: '예상치 못한 기능 이름으로 로컬 진단 테스트합니다.' });
  assert.equal(protoSafe.ok, true);
  assert.equal(protoSafe.draftDiagnostic.selfChecks.length, 3);

  // 500자 한 줄 시도 내역이 잘리지 않고 300자 단위로 안전 분할(GA9)
  const longTried = '가'.repeat(500);
  const splitRes = await diag.diagnoseLocal({ feature: '사무실', symptom: '부서 폴더가 열리지 않고 오류가 납니다.', triedNote: longTried });
  assert.equal(splitRes.ok, true);
  assert.equal(splitRes.draftDiagnostic.triedSteps.join('').length, 500);
  assert.equal((await diag.diagnoseLocal({ feature: '사무실', symptom: '짧은증상' })).code, 'VALUE');

  const byokRes = await diag.diagnoseLocal({ feature: '사무실', symptom: '부서 폴더가 열리지 않고 오류가 납니다.', useByok: true });
  assert.equal(byokRes.ok, true);
  assert.equal(byokRes.diagnosticSource, 'byok');
  assert.equal(llm.prompts.length, 1);

  // runJson 실패 반환({ok:false, code:'TIMEOUT'}) 시 ai_error 폴백
  const failLlm = fakeLlm({ cliProviders: ['codex'], onRunJson: async () => ({ ok: false, code: 'TIMEOUT' }) });
  const failDiag = createSolioCommunityDiagnose({ current: () => ({ id: 'u-1', generation: 1 }), deps: { llm: failLlm } });
  const errFallback = await failDiag.diagnoseLocal({ feature: '디자인', symptom: '시안 생성이 계속 멈추고 진행되지 않습니다.' });
  assert.equal(errFallback.ok, true);
  assert.equal(errFallback.diagnosticSource, 'local_fallback');
  assert.equal(errFallback.fallbackReason, 'ai_error');

  // 손님(null) → 로그인 전환 및 세대 변경 모두 ACCOUNT_CHANGED 중단(GA5 · CA12)
  let cur = null;
  const guestLlm = fakeLlm({ cliProviders: ['claude'], onRunJson: async () => { cur = { id: 'u-1', generation: 1 }; return { ok: true, mode: 'cli', provider: 'claude', value: { symptomSummary: 'x', selfChecks: ['a'], suspectedCauses: ['b'], humanAsk: 'c' } }; } });
  const guestDiag = createSolioCommunityDiagnose({ current: () => cur, deps: { llm: guestLlm } });
  assert.deepEqual(await guestDiag.diagnoseLocal({ feature: '자동 답장', symptom: '권한 오류가 계속 발생해서 도움이 필요합니다.' }), { ok: false, code: 'ACCOUNT_CHANGED' });
});

test('prepareConsent 3종 경로 해시가 정본 규칙(및 SYNK-talk 서버 consent 모듈)과 바이트 단위 일치한다', async () => {
  const sampleDiag = {
    feature: '자동 답장',
    symptom: '메일 user@shop.kr 오류',
    environment: { appVersion: '2.4.0', platform: 'win32', arch: 'x64', aiTool: 'cli_claude', recentErrorCodes: ['ERR_401'] },
    triedSteps: ['C:\\Users\\hong\\cfg 확인'],
    suspectedCauses: ['토큰 만료'],
    humanAsk: '어떻게 해결하나요?',
    selfChecks: ['재연결'],
    diagnosticSource: 'cli_claude',
  };

  const pub = prepareConsent({
    kind: 'public_post_diagnostic',
    title: '자동 답장 오류 질문',
    body: '연락처 010-1111-2222 제외하고 도움 구합니다.',
    meta: { feature: '자동 답장' },
    bountyCredits: 100,
    diagnostic: sampleDiag,
  });
  assert.equal(pub.ok, true);
  assert.equal(pub.masked, true);
  assert.match(pub.consentHash, /^[0-9a-f]{64}$/);
  assert.ok(!pub.diagnostic.symptom.includes('user@shop.kr'));
  assert.ok(!pub.diagnostic.triedSteps[0].includes('hong'));

  const priv = prepareConsent({
    kind: 'private_diagnostic',
    bountyCredits: 300,
    sourcePostId: POST_ID,
    diagnostic: sampleDiag,
  });
  assert.equal(priv.ok, true);
  assert.match(priv.consentHash, /^[0-9a-f]{64}$/);

  const reply = { summary: '토큰 만료', steps: ['재연결', '권한 확인'], prevention: '월 1회 점검', suggestedRule: '```\n규칙\n```' };
  const qna = prepareConsent({
    kind: 'publish_diagnostic_to_qna',
    diagnosticId: DIAG_ID,
    title: '해결 공유',
    body: '도움받았습니다.',
    diagnostic: sampleDiag,
    includeReply: true,
    replyId: REPLY_ID,
    reply,
  });
  assert.equal(qna.ok, true);
  assert.ok(qna.replyBody.includes('핵심 원인: 토큰 만료'));
  assert.ok(qna.replyBody.includes('````'), '백틱 3개 포함 규칙은 4개 울타리로 감싼다');

  // SYNK-talk 서버 정본 모듈이 있으면 직접 해시 100% 일치 확인
  const serverConsentPath = process.env.SYNK_TALK_DIR
    ? path.join(process.env.SYNK_TALK_DIR, 'lib', 'solio-community-consent.js')
    : 'D:/SYNK-worktrees/SYNK-talk/community-diag-credit-20261209/lib/solio-community-consent.js';
  if (fs.existsSync(serverConsentPath)) {
    const serverConsent = require(serverConsentPath);
    const { diagnostic: sDiag } = serverConsent.scanAndNormalizeDiagnostic(sampleDiag);
    assert.equal(
      await serverConsent.computeDiagnosticConsentHash({
        kind: 'public_post_diagnostic', title: pub.title, body: pub.body, meta: pub.meta, bountyCredits: 100, diagnostic: sDiag,
      }),
      pub.consentHash,
      '공개 진단 글 consentHash가 서버와 100% 일치한다',
    );
    assert.equal(
      await serverConsent.computeDiagnosticConsentHash({
        kind: 'private_diagnostic', bountyCredits: 300, sourcePostId: POST_ID, diagnostic: sDiag,
      }),
      priv.consentHash,
      '비공개 진단 consentHash가 서버와 100% 일치한다',
    );
    assert.equal(
      await serverConsent.computeDiagnosticConsentHash({
        kind: 'publish_diagnostic_to_qna', diagnosticId: DIAG_ID, title: qna.title, body: qna.body,
        diagnostic: sDiag, includeReply: true, replyId: REPLY_ID, replyBody: serverConsent.formatDiagnosticReplyForQna(reply),
      }),
      qna.consentHash,
      '비공개→공개 공유 consentHash가 서버와 100% 일치한다',
    );
  }
});

test('solio-community.cjs 확장: 크레딧 지갑 · 바운티 취소/검토 · 비공개 진단 7종 · 공개 바운티/진단 게시와 신규 오류 매핑', async () => {
  const calls = [];
  const consentStore = new Map();
  const diagSvc = createSolioCommunityDiagnose({ current: () => ({ id: 'u-1', generation: 1 }), consentStore, deps: { findCli: () => null } });
  const svc = createSolioCommunity({
    current: () => ({ id: 'u-1', generation: 1 }),
    consentStore,
    getAccessToken: async () => 'tok-1',
    fetcher: async (url, init) => {
      calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
      return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) };
    },
  });

  // readFeed 정렬 bounty & 필터 2종
  assert.equal((await svc.call('readFeed', { board: 'qna', sort: 'bounty', onlyBounty: true, hasDiagnostic: true })).ok, true);
  assert.ok(calls.at(-1).url.includes('sort=bounty'));
  assert.ok(calls.at(-1).url.includes('onlyBounty=1'));
  assert.ok(calls.at(-1).url.includes('hasDiagnostic=1'));

  // qna 이외 게시판에 바운티 걸면 즉시 BOUNTY_QNA_ONLY 차단
  assert.equal((await svc.call('createPost', { board: 'cases', title: '제목', body: '본문', bountyCredits: 100 })).code, 'BOUNTY_QNA_ONLY');

  // 공개 진단 + 바운티 게시
  const sampleDiag = { feature: '자동 답장', symptom: '권한 오류', environment: { appVersion: '2.4.0', platform: 'win32', arch: 'x64', aiTool: 'none', recentErrorCodes: [] }, triedSteps: [], suspectedCauses: [], humanAsk: '도움', selfChecks: [], diagnosticSource: 'local_fallback' };
  const prep = diagSvc.prepareConsent({ kind: 'public_post_diagnostic', title: '도움 요청', body: '본문', meta: null, bountyCredits: 100, diagnostic: sampleDiag });
  assert.equal((await svc.call('createPost', { board: 'qna', title: prep.title, body: prep.body, bountyCredits: 100, diagnostic: prep.diagnostic, consentHash: prep.consentHash, requestId: REQ_ID })).ok, true);
  assert.equal(calls.at(-1).body.bountyCredits, 100);
  assert.equal(calls.at(-1).body.consentHash, prep.consentHash);
  assert.equal(calls.at(-1).body.requestId, REQ_ID);

  // 크레딧 & 비공개 진단 신규 10종 액션
  assert.equal((await svc.call('wallet')).ok, true);
  assert.equal(new URL(calls.at(-1).url).pathname.split('/').pop(), 'community-credits');
  assert.equal((await svc.call('cancelBounty', { postId: POST_ID })).ok, true);
  assert.deepEqual(calls.at(-1).body, { action: 'cancel_bounty', postId: POST_ID });
  assert.equal((await svc.call('requestBountyReview', { postId: POST_ID, reason: '72시간 경과' })).ok, true);
  assert.deepEqual(calls.at(-1).body, { action: 'request_review', postId: POST_ID, reason: '72시간 경과' });

  assert.equal((await svc.call('listDiagnostics')).ok, true);
  assert.equal(new URL(calls.at(-1).url).pathname.split('/').pop(), 'community-diagnostics');
  assert.equal((await svc.call('readDiagnostic', DIAG_ID)).ok, true);
  assert.ok(calls.at(-1).url.includes('diagnosticId=' + DIAG_ID));

  const pPriv = diagSvc.prepareConsent({ kind: 'private_diagnostic', bountyCredits: 50, diagnostic: sampleDiag });
  assert.equal((await svc.call('createDiagnostic', { diagnostic: pPriv.diagnostic, consentHash: pPriv.consentHash, bountyCredits: 50, requestId: REQ_ID })).ok, true);
  assert.equal(calls.at(-1).body.action, 'create');
  assert.equal(calls.at(-1).body.bountyCredits, 50);

  assert.equal((await svc.call('followupDiagnostic', { diagnosticId: DIAG_ID, message: '추가 증상입니다.' })).ok, true);
  assert.equal((await svc.call('resolveDiagnostic', { diagnosticId: DIAG_ID, replyId: REPLY_ID })).ok, true);
  assert.equal((await svc.call('deleteDiagnostic', { diagnosticId: DIAG_ID, deleteWithReview: true })).ok, true);
  const pPubQna = diagSvc.prepareConsent({ kind: 'publish_diagnostic_to_qna', diagnosticId: DIAG_ID, title: '공유', body: '해결됨', includeReply: false, diagnostic: sampleDiag });
  assert.equal((await svc.call('publishDiagnosticToQna', { diagnosticId: DIAG_ID, title: '공유', body: '해결됨', includeReply: false, consentHash: pPubQna.consentHash })).ok, true);

  // 신규 오류 코드 매핑 확인
  for (const code of ['INSUFFICIENT_CREDITS', 'BOUNTY_LIMIT', 'HASH_MISMATCH', 'HAS_UNSETTLED_BOUNTY', 'REPLY_NOT_SHAREABLE', 'PURGED', 'CONFLICT']) {
    assert.equal(mapError(409, { ok: false, error: { code } }), code);
  }
  assert.ok(typeof formatDiagnosticReplyForQna === 'function' && typeof computeDiagnosticConsentHash === 'function' && typeof scanAndNormalizeDiagnostic === 'function');

  // r2·r3·final 회귀(GA3 · GA7 · GA8 · GA10 · CA3): requestId 필수, 일반 글/댓글은 ANSI/제어문자 제거 호환, 진단 포함 글은 제어문자 거절, NFD 81자 한글 제목 NFC 정규화 일치
  assert.equal((await svc.call('createPost', { board: 'qna', title: '제목', body: '본문', bountyCredits: 50 })).code, 'VALUE');
  assert.equal((await svc.call('createDiagnostic', { diagnostic: pPriv.diagnostic, consentHash: pPriv.consentHash, bountyCredits: 50 })).code, 'VALUE');
  assert.equal((await svc.call('createComment', { postId: POST_ID, body: '\u001b[31mERROR\u001b[0m 로그입니다.' })).ok, true, '일반 댓글의 ANSI 제어문자는 제거 후 정상 전송된다');
  assert.equal((await svc.call('createPost', { board: 'qna', title: '제목', body: '본문', diagnostic: pPriv.diagnostic, consentHash: pPriv.consentHash, requestId: REQ_ID, meta: { feature: '자동\u0007답장' } })).code, 'VALUE');
  assert.equal((await svc.call('createPost', { board: 'qna', title: 'a\u0007b', body: '본문', diagnostic: pPriv.diagnostic, consentHash: pPriv.consentHash, requestId: REQ_ID })).code, 'VALUE', '진단 포함 경로는 연속 제어문자를 lastIndex 오염 없이 차단한다');
  const nfd81 = '한'.normalize('NFD').repeat(81);
  const pNfd = diagSvc.prepareConsent({ kind: 'public_post_diagnostic', title: nfd81, body: '본문입니다.', meta: null, bountyCredits: 50, diagnostic: sampleDiag });
  assert.equal(pNfd.ok, true);
  assert.equal((await svc.call('createPost', { board: 'qna', title: nfd81, body: '본문입니다.', bountyCredits: 50, diagnostic: pNfd.diagnostic, consentHash: pNfd.consentHash, requestId: REQ_ID })).ok, true);
});

test('r2·r3 회귀(GA2 · GA4 · GA11 · GA12 · GA13): BYOK chargedMicros/settlementPending 과금 실패 보존, ABA 손님 전환 차단, 6번째·120자 뒤 오류 비밀값 차단, 11줄 시도 내역 무손실', async () => {
  // GA12: 120자 뒤 또는 6번째 오류 코드에 숨은 비밀값도 즉시 SECRET_DETECTED 차단
  const fakeJwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' + 'a'.repeat(32) + '.' + 'b'.repeat(32);
  let aiCalled = 0;
  const dSec = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    getRecentErrorCodes: () => ['E1', 'E2', 'E3', 'E4', 'E5', fakeJwt],
    deps: { llm: { runtime: () => ({ cliProviders: ['claude'], byokProviders: [] }), runJson: async () => { aiCalled++; return { ok: true, mode: 'cli', provider: 'claude', value: {} }; } } },
  });
  assert.equal((await dSec.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.' })).code, 'SECRET_DETECTED');
  assert.equal(aiCalled, 0);

  // GA13: 500자 내 11줄 시도 내역이 한 줄도 유실되지 않는다
  const d11 = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    deps: { llm: { runtime: () => ({ cliProviders: [], byokProviders: [] }) } },
  });
  const eleven = Array.from({ length: 11 }, (_, i) => `조치${i + 1}`).join('\n');
  const r11 = await d11.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', triedNote: eleven });
  assert.equal(r11.ok, true);
  assert.ok(r11.draftDiagnostic.triedSteps.join(' ').includes('조치11'));

  // GA2 · GA4: 실제 runJson의 chargedMicros·settlementPending 과금 실패 시 메타 보존 및 재과금 유도(byokAvailable) 차단
  const dByok = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    deps: { llm: { runtime: () => ({ cliProviders: [], byokProviders: ['openai'] }), runJson: async () => ({ ok: false, code: 'UPSTREAM_502', chargedMicros: 12000, settlementPending: true, requestId: 'req_byok_1' }) } },
  });
  const rByok = await dByok.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.equal(rByok.ok, true);
  assert.equal(rByok.byokFailure.requestId, 'req_byok_1');
  assert.equal(rByok.byokFailure.chargedMicros, 12000);
  assert.equal(rByok.byokFailure.settlementPending, true);
  assert.equal(rByok.byokFailure.charged, true);
  assert.equal(rByok.byokAvailable, false);

  // A1(r3): 명시적 무과금(charged:false, costUsd:0, usage 0) 실패는 과금으로 오인하지 않고 재시도 허용
  const dFree = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    deps: { llm: { runtime: () => ({ cliProviders: [], byokProviders: ['openai'] }), runJson: async () => ({ ok: false, code: 'RATE_LIMITED', charged: false, costUsd: 0, usage: { inputTokens: 0, outputTokens: 0 } }) } },
  });
  const rFree = await dFree.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.equal(rFree.ok, true);
  assert.equal(rFree.byokFailure, undefined);
  assert.equal(rFree.byokAvailable, true);

  // Fable P3: BYOK 예외·불명확 실패는 과금 미확정(chargeUncertain)으로 byokAvailable 차단
  const dThrow = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    deps: { llm: { runtime: () => ({ cliProviders: [], byokProviders: ['openai'] }), runJson: async () => { throw new Error('ECONNRESET'); } } },
  });
  const rThrow = await dThrow.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.equal(rThrow.ok, true);
  assert.equal(rThrow.byokFailure.chargeUncertain, true);
  assert.equal(rThrow.byokFailure.charged, null);
  assert.equal(rThrow.byokAvailable, false);

  // Fable 2차 P1: BYOK 성공 응답인데 value가 비정상(null)이거나 charged:false+양수 비용 모순 신호면 chargeUncertain으로 byokAvailable 차단
  const dMalformed = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    deps: { llm: { runtime: () => ({ cliProviders: [], byokProviders: ['openai'] }), runJson: async () => ({ ok: true, value: null, requestId: 'req_bad_val' }) } },
  });
  const rMalformed = await dMalformed.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.equal(rMalformed.byokFailure.chargeUncertain, true);
  assert.equal(rMalformed.byokAvailable, false);
  const dContra = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    deps: { llm: { runtime: () => ({ cliProviders: [], byokProviders: ['openai'] }), runJson: async () => ({ ok: false, charged: false, costUsd: 0.05 }) } },
  });
  const rContra = await dContra.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.equal(rContra.byokFailure.chargeUncertain, true);
  assert.equal(rContra.byokFailure.charged, null);
  assert.equal(rContra.byokAvailable, false);

  // GA11: 손님→로그인→로그아웃(ABA) 전환이 accountGeneration 변화로 ACCOUNT_CHANGED 차단된다
  let stamp = { id: null, generation: 0, accountGeneration: 'ag-1' };
  const dAba = createSolioCommunityDiagnose({
    current: () => (stamp.id ? { id: stamp.id, generation: stamp.generation } : null),
    accountStamp: () => stamp,
    deps: {
      llm: {
        runtime: () => ({ cliProviders: ['claude'], byokProviders: [] }),
        runJson: async () => {
          stamp = { id: 'u1', generation: 1, accountGeneration: 'ag-2' };
          stamp = { id: null, generation: 1, accountGeneration: 'ag-3' };
          return { ok: true, mode: 'cli', provider: 'claude', value: { symptomSummary: '요약', suspectedCauses: ['원인'], humanAsk: '질문', selfChecks: ['점검'] } };
        },
      },
    },
  });
  assert.equal((await dAba.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.' })).code, 'ACCOUNT_CHANGED');
});

test('r4 회귀(GA3 · GA4 · GA6 · GA9 · GA10 · GA16 · A1 · A4 · A6): 정산대기 구분, 사전 무과금 거절·chargedMicros=0 비대기 재시도, throw 영수증 보존, 선행 공백 480자 동의·게시 계약 일치', async () => {
  // GA3 · GA9: charged:false, chargedMicros:0, settlementPending:true → charged:null, chargeUncertain:true, byokAvailable:false
  const dPend = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    deps: { llm: { runtime: () => ({ cliProviders: [], byokProviders: ['openai'] }), runJson: async () => ({ ok: false, code: 'UPSTREAM', charged: false, chargedMicros: 0, settlementPending: true, requestId: 'req_pend' }) } },
  });
  const rPend = await dPend.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.equal(rPend.byokFailure.charged, null);
  assert.equal(rPend.byokFailure.settlementPending, true);
  assert.equal(rPend.byokFailure.chargeUncertain, true);
  assert.equal(rPend.byokAvailable, false);

  // GA4: 전송 전 무과금 일일 예산 거절({ ok:false, code:'daily_budget' }) → byokAvailable: true
  const dBudget = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    deps: { llm: { runtime: () => ({ cliProviders: [], byokProviders: ['openai'] }), runJson: async () => ({ ok: false, code: 'daily_budget' }) } },
  });
  const rBudget = await dBudget.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.equal(rBudget.byokFailure, undefined);
  assert.equal(rBudget.byokAvailable, true);

  // A1 · A6: 실제 runJson 무과금·비대기({ ok:false, code:'RATE_LIMITED', chargedMicros:0, settlementPending:false }) → byokAvailable: true
  const dZero = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    deps: { llm: { runtime: () => ({ cliProviders: [], byokProviders: ['openai'] }), runJson: async () => ({ ok: false, code: 'RATE_LIMITED', chargedMicros: 0, settlementPending: false }) } },
  });
  const rZero = await dZero.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.equal(rZero.byokFailure, undefined);
  assert.equal(rZero.byokAvailable, true);

  // GA10: runJson 반환 이후 출력 검증(scanAndNormalizeDiagnostic) throw 시 직전 응답의 requestId·chargedMicros·settlementPending 보존
  const dPostThrow = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    deps: {
      llm: {
        runtime: () => ({ cliProviders: [], byokProviders: ['openai'] }),
        runJson: async () => ({
          ok: true, mode: 'byok', provider: 'openai', requestId: 'req_post_1', chargedMicros: 12000, settlementPending: true,
          value: { symptomSummary: '나쁜\u0007제어문자', suspectedCauses: ['원인'], humanAsk: '질문', selfChecks: ['점검'] },
        }),
      },
    },
  });
  const rPostThrow = await dPostThrow.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.equal(rPostThrow.byokFailure.requestId, 'req_post_1');
  assert.equal(rPostThrow.byokFailure.chargedMicros, 12000);
  assert.equal(rPostThrow.byokFailure.settlementPending, true);
  assert.equal(rPostThrow.byokFailure.charged, true);
  assert.equal(rPostThrow.byokAvailable, false);

  // A4: invoke가 requestId가 담긴 Error를 throw해도 requestId 보존
  const dErrId = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    deps: { llm: { runtime: () => ({ cliProviders: [], byokProviders: ['openai'] }), runJson: async () => { throw Object.assign(new Error('net'), { code: 'NET', requestId: 'req_err_7' }); } } },
  });
  const rErrId = await dErrId.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.equal(rErrId.byokFailure.requestId, 'req_err_7');
  assert.equal(rErrId.byokFailure.chargeUncertain, true);

  // GA6 · GA16: 공백 480개 + 'x' 제목은 prepareConsent와 createPost 모두 동일하게 통과
  const paddedTitle = ' '.repeat(480) + 'x';
  const sampleDiag = { feature: '자동 답장', symptom: '증상입니다.', environment: { appVersion: '1.0.0', platform: 'win32', arch: 'x64', aiTool: 'none', recentErrorCodes: [] }, triedSteps: [], suspectedCauses: [], humanAsk: '질문', selfChecks: [], diagnosticSource: 'manual' };
  const padStore = new Map();
  const dPad = createSolioCommunityDiagnose({ current: () => ({ id: 'u1', generation: 1 }), consentStore: padStore, deps: { findCli: () => null } });
  const pPad = dPad.prepareConsent({ kind: 'public_post_diagnostic', title: paddedTitle, body: '본문입니다.', meta: null, bountyCredits: 50, diagnostic: sampleDiag });
  assert.equal(pPad.ok, true);
  assert.equal(pPad.title, 'x');
  const svc = createSolioCommunity({
    current: () => ({ id: 'u1', generation: 1 }),
    consentStore: padStore,
    getAccessToken: async () => 'tok',
    fetcher: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ ok: true, id: '11111111-1111-4111-8111-111111111111' }) }),
  });
  const created = await svc.call('createPost', { board: 'qna', title: paddedTitle, body: '본문입니다.', bountyCredits: 50, diagnostic: pPad.diagnostic, consentHash: pPad.consentHash, requestId: '22222222-2222-4222-8222-222222222222' });
  assert.equal(created.ok, true);

  // r5 회귀(GA2 · GA8 · GA9 · GA10): 실제 createDesignLlm(runJson) 경유 시
  // ① daily_budget + unbilled:false → 재시도 중단 및 unbilled:false 보존(byokAvailable:false)
  // ② RATE_LIMITED + chargedMicros:0 + settlementPending:false → unbilled:true 보존(byokAvailable:true)
  // ③ secure_storage_not_ready → 전송 전 무과금 거절(byokAvailable:true)
  const makeRealDiag = reply => createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    byokApp: { designProviders: () => ['openai'], runDesignTask: async () => reply },
    deps: { findCli: () => null },
  });
  const rRealPaidBudget = await makeRealDiag({ ok: false, code: 'daily_budget', unbilled: false }).diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.equal(rRealPaidBudget.byokAvailable, false, 'unbilled:false는 daily_budget이어도 재시도 차단');
  assert.equal(rRealPaidBudget.byokFailure.chargeUncertain, true);

  const rRealFreeRate = await makeRealDiag({ ok: false, code: 'RATE_LIMITED', chargedMicros: 0, settlementPending: false }).diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.equal(rRealFreeRate.byokFailure, undefined, '실제 runJson 경유 무과금·비대기 응답은 재시도 허용');
  assert.equal(rRealFreeRate.byokAvailable, true);

  const rRealSecure = await makeRealDiag({ ok: false, code: 'secure_storage_not_ready' }).diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.equal(rRealSecure.byokFailure, undefined, '전송 전 secure_storage_not_ready는 재시도 허용');
  assert.equal(rRealSecure.byokAvailable, true);
});

test('app-final 회귀(GA3 · GA4 · GA5 · GA6 · GA7 · GA8 · A2): 동의-계정 바인딩, duplicate_request·양수비용 재시도 차단, 전체 진단 시간제한, minItems, 마스킹 후 길이 재검사', async () => {
  // GA3: A 계정에서 prepareConsent 후 B 계정으로 전환해 createDiagnostic 호출 시 전송 0회 · ACCOUNT_CHANGED 차단
  let curUser = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', generation: 1 };
  const store = new Map();
  let fetchCount = 0;
  const diagSvc = createSolioCommunityDiagnose({ current: () => curUser, consentStore: store, deps: { findCli: () => null } });
  const commSvc = createSolioCommunity({
    current: () => curUser,
    consentStore: store,
    getAccessToken: async () => 'tok-b',
    fetcher: async () => { fetchCount++; return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) }; },
  });
  const baseDiag = { feature: '자동 답장', symptom: '증상입니다.', environment: { appVersion: '1.0.0', platform: 'win32', arch: 'x64', aiTool: 'none', recentErrorCodes: [] }, triedSteps: [], suspectedCauses: ['원인'], humanAsk: '질문', selfChecks: ['점검'], diagnosticSource: 'manual' };
  const cA = diagSvc.prepareConsent({ kind: 'private_diagnostic', bountyCredits: 100, diagnostic: baseDiag });
  assert.equal(cA.ok, true);
  curUser = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', generation: 2 };
  const sentB = await commSvc.call('createDiagnostic', { diagnostic: cA.diagnostic, consentHash: cA.consentHash, bountyCredits: 100, requestId: '33333333-3333-4333-8333-333333333333' });
  assert.equal(sentB.code, 'ACCOUNT_CHANGED');
  assert.equal(fetchCount, 0);

  // GA4 · GA5: duplicate_request와 양수 costUsd/usage 혼재 실패는 두 번째 유료 공급자로 자동 재시도하지 않는다
  const providersCalled = [];
  const dDup = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    byokApp: {
      designProviders: () => ['openai', 'claude'],
      runDesignTask: async ({ provider }) => { providersCalled.push(provider); return { ok: false, code: 'duplicate_request', requestId: 'req_dup_1' }; },
    },
    deps: { findCli: () => null },
  });
  const rDup = await dDup.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.deepEqual(providersCalled, ['openai'], 'duplicate_request는 2차 유료 공급자로 넘기지 않는다');
  assert.equal(rDup.byokAvailable, false);

  const providersCalled2 = [];
  const dCost = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    byokApp: {
      designProviders: () => ['openai', 'claude'],
      runDesignTask: async ({ provider }) => {
        providersCalled2.push(provider);
        return { ok: false, code: 'RATE_LIMITED', chargedMicros: 0, settlementPending: false, costUsd: 0.02, usage: { inputTokens: 800, outputTokens: 0 } };
      },
    },
    deps: { findCli: () => null },
  });
  const rCost = await dCost.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.deepEqual(providersCalled2, ['openai'], '양수 costUsd·토큰이 있으면 무과금 오인 없이 즉시 중단한다');
  assert.equal(rCost.byokAvailable, false);
  assert.equal(rCost.byokFailure.cost, 0.02);

  // GA6: 전체 진단 제한 시간(timeoutMs)이 두 공급자 합산에 적용되어 초과하지 않는다
  let attempts = 0;
  const t0 = Date.now();
  const dTimeout = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    timeoutMs: 60,
    deps: {
      findCli: bin => `/fake/${bin}`,
      runCli: async ({ signal }) => {
        attempts++;
        await new Promise((resolve, reject) => {
          const timer = setTimeout(resolve, 120);
          signal?.addEventListener('abort', () => { clearTimeout(timer); reject(Object.assign(new Error('aborted'), { code: 'CANCELLED', name: 'AbortError' })); }, { once: true });
        });
        return {};
      },
    },
  });
  const rTimeout = await dTimeout.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.' });
  assert.equal(rTimeout.ok, true);
  assert.equal(rTimeout.fallbackReason, 'ai_error');
  assert.equal(attempts, 1, '전체 마감 초과 시 두 번째 CLI 후보에 새 제한 시간을 주지 않는다');
  assert.ok(Date.now() - t0 < 250);

  // GA7: suspectedCauses · selfChecks 빈 배열 모델 응답은 스키마/진단기에서 거절하고 폴백한다
  const dEmpty = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    deps: {
      findCli: bin => (bin === 'claude' ? '/fake/claude' : null),
      runCli: async () => ({ symptomSummary: '요약', suspectedCauses: [], selfChecks: [], humanAsk: '질문' }),
    },
  });
  const rEmpty = await dEmpty.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.' });
  assert.equal(rEmpty.ok, true);
  assert.equal(rEmpty.fallbackReason, 'ai_error');
  assert.ok(rEmpty.draftDiagnostic.selfChecks.length >= 1);

  // A2: prepareConsent 마스킹으로 길이가 120자를 넘으면 VALUE로 거절
  const maskGrowTitle = '가'.repeat(108) + 'C:\\Users\\a\\x'; // 원문 120자 → 마스킹 후 122자(>120)
  const rGrow = prepareConsent({ kind: 'public_post_diagnostic', title: maskGrowTitle, body: '본문입니다.', meta: null, bountyCredits: 0, diagnostic: baseDiag });
  assert.equal(rGrow.ok, false);
  assert.equal(rGrow.code, 'VALUE');

  // app-final-r2 회귀(GA2 · GA6 · GA7 · GA8 · GA9 · A1/CA3):
  // 1) GA6: consentStore에 기록이 없거나 밀려난 해시는 fail-closed로 ACCOUNT_CHANGED 차단
  const emptyStore = new Map();
  let blockedFetches = 0;
  const strictComm = createSolioCommunity({
    current: () => ({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', generation: 1 }),
    consentStore: emptyStore,
    getAccessToken: async () => 'tok',
    fetcher: async () => { blockedFetches++; return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) }; },
  });
  const unregistered = await strictComm.call('createDiagnostic', { diagnostic: baseDiag, consentHash: 'e'.repeat(64), bountyCredits: 50, requestId: '33333333-3333-4333-8333-333333333333' });
  assert.equal(unregistered.code, 'ACCOUNT_CHANGED');
  assert.equal(blockedFetches, 0);

  // 2) GA2: charged:false와 costUsd:0.02 모순 시 확정 과금이 아닌 정산 미확정(charged:null, chargeUncertain:true)
  const dContra = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    byokApp: {
      designProviders: () => ['openai', 'claude'],
      runDesignTask: async () => ({ ok: false, code: 'RATE_LIMITED', charged: false, costUsd: 0.02, requestId: 'req_contra_1' }),
    },
    deps: { findCli: () => null },
  });
  const rContra = await dContra.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.equal(rContra.byokFailure.charged, null);
  assert.equal(rContra.byokFailure.chargeUncertain, true);
  assert.equal(rContra.byokFailure.requestId, 'req_contra_1');

  // 3) GA7: duplicate_request + chargedMicros:0 + settlementPending:false여도 2차 공급자 호출 차단 및 requestId 보존
  const dupCalled = [];
  const dDupZero = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    byokApp: {
      designProviders: () => ['openai', 'claude'],
      runDesignTask: async ({ provider }) => { dupCalled.push(provider); return { ok: false, code: 'duplicate_request', chargedMicros: 0, settlementPending: false, requestId: 'req_dup_zero' }; },
    },
    deps: { findCli: () => null },
  });
  const rDupZero = await dDupZero.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.deepEqual(dupCalled, ['openai']);
  assert.equal(rDupZero.byokFailure.requestId, 'req_dup_zero');
  assert.equal(rDupZero.byokFailure.chargeUncertain, true);

  // 4) GA8: snake_case usage(input_tokens/output_tokens)와 비숫자 totalTokens 혼재 시 2차 공급자 호출 차단
  for (const usage of [{ input_tokens: 800, output_tokens: 5 }, { inputTokens: 800, totalTokens: 'unknown' }]) {
    const called = [];
    const dUse = createSolioCommunityDiagnose({
      current: () => ({ id: 'u1', generation: 1 }),
      byokApp: {
        designProviders: () => ['openai', 'claude'],
        runDesignTask: async ({ provider }) => { called.push(provider); return { ok: false, code: 'RATE_LIMITED', chargedMicros: 0, settlementPending: false, usage }; },
      },
      deps: { findCli: () => null },
    });
    const rUse = await dUse.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
    assert.deepEqual(called, ['openai']);
    assert.equal(rUse.byokAvailable, false);
  }

  // 5) GA9: suspectedCauses 1개만 반환한 모델 응답은 2~3개 조건 미달로 로컬 점검표 폴백 반환
  const dOneCause = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    deps: {
      findCli: bin => (bin === 'claude' ? '/fake/claude' : null),
      runCli: async () => ({ symptomSummary: '요약', suspectedCauses: ['원인 1개뿐'], selfChecks: ['점검 1'], humanAsk: '질문' }),
    },
  });
  const rOneCause = await dOneCause.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.' });
  assert.equal(rOneCause.fallbackReason, 'ai_error');

  // 6) A1/CA3: runJson 타임아웃 만료 시 CANCELLED가 아닌 TIMEOUT 반환
  const { createDesignLlm } = require('../src/solio-design-llm.cjs');
  const llmTo = createDesignLlm({
    deps: {
      findCli: bin => (bin === 'claude' ? '/fake/claude' : null),
      runCli: async ({ signal }) => new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve({}), 200);
        signal?.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason || Object.assign(new Error('aborted'), { name: 'AbortError', code: 'CANCELLED' })); }, { once: true });
      }),
    },
  });
  const rLlmTo = await llmTo.runJson({ prompt: '진단', schema: { type: 'object' }, timeoutMs: 40, signal: new AbortController().signal });
  assert.equal(rLlmTo.ok, false);
  assert.equal(rLlmTo.code, 'TIMEOUT');

  // 7) r3 A1/GA3: 최상위 inputTokens + charged:false 모순 시 1차에서 멈추고 chargeUncertain:true / byokAvailable:false 유지
  const topTokCalled = [];
  const dTopTok = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    byokApp: {
      designProviders: () => ['openai', 'claude'],
      runDesignTask: async ({ provider }) => {
        topTokCalled.push(provider);
        return { ok: false, code: 'RATE_LIMITED', charged: false, inputTokens: 800, requestId: 'req_top_tok' };
      },
    },
    deps: { findCli: () => null },
  });
  const rTopTok = await dTopTok.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.deepEqual(topTokCalled, ['openai']);
  assert.equal(rTopTok.byokFailure.charged, null);
  assert.equal(rTopTok.byokFailure.chargeUncertain, true);
  assert.equal(rTopTok.byokFailure.requestId, 'req_top_tok');
  assert.equal(rTopTok.byokAvailable, false);

  // 8) r3 GA10: code:'BYOK_FAILED', reason:'duplicate_request' + chargedMicros:0/settlementPending:false도 2차 공급자 차단
  const dupReasonCalled = [];
  const dDupReason = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    byokApp: {
      designProviders: () => ['openai', 'claude'],
      runDesignTask: async ({ provider }) => {
        dupReasonCalled.push(provider);
        return { ok: false, code: 'BYOK_FAILED', reason: 'duplicate_request', chargedMicros: 0, settlementPending: false, requestId: 'req_dup_reason' };
      },
    },
    deps: { findCli: () => null },
  });
  const rDupReason = await dDupReason.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.deepEqual(dupReasonCalled, ['openai']);
  assert.equal(rDupReason.byokFailure.requestId, 'req_dup_reason');
  assert.equal(rDupReason.byokFailure.chargeUncertain, true);

  // 9) r3 GA11: 문자열 최상위 비용 costUsd:'0.02' + chargedMicros:0/settlementPending:false도 2차 공급자 차단
  const strCostCalled = [];
  const dStrCost = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    byokApp: {
      designProviders: () => ['openai', 'claude'],
      runDesignTask: async ({ provider }) => {
        strCostCalled.push(provider);
        return { ok: false, code: 'RATE_LIMITED', costUsd: '0.02', chargedMicros: 0, settlementPending: false, requestId: 'req_str_cost' };
      },
    },
    deps: { findCli: () => null },
  });
  const rStrCost = await dStrCost.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
  assert.deepEqual(strCostCalled, ['openai']);
  assert.equal(rStrCost.byokFailure.requestId, 'req_str_cost');
  assert.equal(rStrCost.byokAvailable, false);

  // 10) r3 GA6: generate 폴백 어댑터에도 timeoutMs 취소 신호가 전달되어 기한 내 종료된다
  let genAborted = false;
  const dGenTo = createSolioCommunityDiagnose({
    current: () => ({ id: 'u1', generation: 1 }),
    timeoutMs: 25,
    deps: {
      llm: {
        runtime: () => ({ cliProviders: ['claude'], byokProviders: [] }),
        generate: ({ signal }) => new Promise((resolve, reject) => {
          const t = setTimeout(() => resolve({ ok: true, value: {} }), 300);
          signal?.addEventListener('abort', () => { genAborted = true; clearTimeout(t); reject(Object.assign(new Error('timeout'), { code: 'TIMEOUT' })); }, { once: true });
        }),
      },
    },
  });
  const rGenTo = await dGenTo.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.' });
  assert.equal(genAborted, true);
  assert.equal(rGenTo.fallbackReason, 'ai_error');

  // 11) r3 GA7: 전체 제한 시간이 충분히 남았을 때 첫 CLI의 개별 TimeoutError는 다음 CLI로 재시도한다
  const cliTried = [];
  const llmCliRetry = createDesignLlm({
    deps: {
      findCli: bin => `/fake/${bin}`,
      runCli: async ({ provider }) => {
        cliTried.push(provider);
        if (provider === 'claude') throw Object.assign(new Error('cli timeout'), { name: 'TimeoutError', code: 'TIMEOUT' });
        return { ok: true };
      },
    },
  });
  const rCliRetry = await llmCliRetry.runJson({ prompt: '진단', schema: { type: 'object' }, timeoutMs: 60_000 });
  assert.equal(rCliRetry.ok, true);
  assert.deepEqual(cliTried, ['claude', 'codex']);

  // 12) r4 설계검토 보완: 사전거절 code + 전송후 reason 충돌, 비불리언 charged:'true' 모두 2차 공급자 호출 차단
  for (const resObj of [
    { ok: false, code: 'daily_budget', reason: 'rate_limited', requestId: 'req_conflict_r' },
    { ok: false, code: 'daily_budget', charged: 'true', requestId: 'req_str_bool' },
  ]) {
    const called = [];
    const dEdge = createSolioCommunityDiagnose({
      current: () => ({ id: 'u1', generation: 1 }),
      byokApp: {
        designProviders: () => ['openai', 'claude'],
        runDesignTask: async ({ provider }) => { called.push(provider); return resObj; },
      },
      deps: { findCli: () => null },
    });
    const rEdge = await dEdge.diagnoseLocal({ feature: '자동 답장', symptom: '메일 연결 오류가 반복 발생합니다.', useByok: true });
    assert.deepEqual(called, ['openai']);
    assert.equal(rEdge.byokFailure.chargeUncertain, true);
    assert.equal(rEdge.byokFailure.requestId, resObj.requestId);
    assert.equal(rEdge.byokAvailable, false);
  }
});
