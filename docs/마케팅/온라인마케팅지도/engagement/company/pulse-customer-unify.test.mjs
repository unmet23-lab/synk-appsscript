import test from 'node:test';
import assert from 'node:assert/strict';
import { setLocale } from './public/pulse-app/i18n.mjs';
import { shareView } from './public/pulse-app/share-view.mjs';
import { feedbackRoundsColumn, feedbackRoundsPanel } from './public/pulse-app/feedback-rounds-view.mjs';
import { roomModel } from './public/pulse-app/room-view.mjs';
import { roomView, shareCard, addonsCard } from './public/pulse-app/film-views.mjs';
import { marketingScreen } from './public/pulse-app/marketing-view.mjs';

// 줄 끝에서 갈라지지 않게 묶은 조각(12-24)은 걷어 내고 글만 견준다.
const whole=html=>html.replace(/<span class="sx-nw">([^<]*)<\/span>/g,'$1').replaceAll('\u00a0· ',' · ');

test('shareView: loading, error, ready states render cleanly with zero PII or write controls', async () => {
  const prevLocation = globalThis.location;
  globalThis.location = { origin: 'https://workspace.synk.im' };
  try {
    await setLocale('ko');
    const loading = shareView({ status: 'loading' });
    assert.match(loading, /공유된 결과물을 불러오고 있어요/);

    const err = shareView({ status: 'error', error: '공유 링크가 만료되었거나 닫혔어요.' });
    assert.match(err, /이 공유 링크는 열 수 없어요/);
    assert.match(err, /만료되었거나 닫혔어요/);

    const ready = shareView({
      status: 'ready',
      data: {
        project: {
          title: '우리밀 쿠키 15초 광고',
          packageLabel: '15초 세로 광고',
          stage: 'delivered',
          ownerName: '유호',
          expiresAt: '2026-12-31T00:00:00Z',
          finals: [
            {
              id: 'ver_1',
              label: '최종 9:16 마스터',
              mimeType: 'video/mp4',
              mediaUrl: '/pulse/api/shared/media/ver_1',
              guide: '릴스 · 쇼츠 바로 올리기용',
            },
          ],
          sales: [
            {
              checkedAt: '2026-12-07T01:00:00Z',
              film: { title: '우리밀 쿠키 15초', postedAt: '2026-11-20' },
              total: { buyers: 42, items: 55, amount: 1850000 },
              channels: [{ name: '인스타 릴스', buyers: 28 }, { name: '유튜브 쇼츠', buyers: 14 }],
            },
          ],
          memo: {
            title: '12월 한 장 정리',
            headline: '앞 3초 제품 컷 반응이 가장 좋았어요',
            body: ['릴스에서 유입된 결제 고객이 28명이었어요.'],
            nextActions: ['후속 3초 변형본 테스트'],
          },
        },
      },
    });
    assert.match(ready, /우리밀 쿠키 15초 광고/);
    assert.match(ready, /\/pulse\/api\/shared\/media\/ver_1/);
    assert.match(ready, /<video controls playsinline/);
    assert.match(ready, /최소<\/span><b>42<\/b>/);
    assert.match(ready, /인스타 릴스/);
    assert.match(ready, /앞 3초 제품 컷 반응이 가장 좋았어요/);
    assert.ok(!ready.includes('style='), 'no inline style');
    assert.ok(!/<form\b/i.test(ready), 'read-only view has no forms');
    assert.ok(!/data-mutate|계좌|수정 요청/.test(ready), 'no bank/write controls');

    // EN locale check
    await setLocale('en');
    const enReady = shareView({
      status: 'ready',
      data: {
        project: {
          title: 'Wheat Cookie 15s',
          stage: 'delivered',
          latestPreview: { id: 'p1', label: 'Preview', mimeType: 'image/png', mediaUrl: '/pulse/api/shared/media/p1' },
        },
      },
    });
    assert.match(enReady, /Shared read-only view/);
    assert.match(enReady, /Delivered/);
    assert.match(enReady, /<img src="https:\/\/workspace\.synk\.im\/pulse\/api\/shared\/media\/p1"/);
  } finally {
    await setLocale('ko');
    if (prevLocation === undefined) delete globalThis.location;
    else globalThis.location = prevLocation;
  }
});

test('correctionOnly rounds are excluded from counted revisions and display exempt badge', () => {
  setLocale('ko');
  const project = {
    id: 'p1',
    stage: 'review',
    versions: [{ id: 'v1', kind: 'preview', label: '1차 시안', approved: false }],
    studio: {
      request: {
        status: 'confirmed',
        answers: { package: 's15', contactName: '김대표' },
        directionProposal: { revisions: 2 },
      },
      feedbackRounds: {
        canDraft: true,
        maxItems: 20,
        latestVersionId: 'v1',
        latestVersionLabel: '1차 시안',
        countedRounds: 1,
        nextNumber: 3,
        drafts: [
          {
            id: 'd1',
            current: true,
            versionId: 'v1',
            versionLabel: '1차 시안',
            items: [{ id: 'di1', text: '마지막 문구 강조', seconds: 10 }],
          },
        ],
        rounds: [
          {
            id: 'r1',
            number: 1,
            versionId: 'v1',
            versionLabel: '1차 시안',
            representativeName: '김대표',
            submittedAt: '2026-12-05T02:00:00Z',
            correctionOnly: true,
            items: [{ id: 'i1', text: '로고 오타 정정', seconds: 2, resolved: true }],
          },
          {
            id: 'r2',
            number: 2,
            versionId: 'v1',
            versionLabel: '1차 시안',
            representativeName: '김대표',
            submittedAt: '2026-12-06T02:00:00Z',
            correctionOnly: false,
            items: [{ id: 'i2', text: '자막 색 변경', seconds: 5, resolved: true, classification: { classification: 'included', label: '합의한 범위 안의 수정', scopeNote: '반영', scheduleNote: '변동 없음' } }],
          },
        ],
      },
    },
  };
  const customerHtml = feedbackRoundsColumn({ project, mode: 'customer', versionId: 'v1' });
  assert.match(customerHtml, /제작 오류 정정 · 수정 횟수 제외/);
  assert.match(customerHtml, /sx-round-exempt/);
  assert.match(whole(customerHtml), /보낸 의견 2회 · 약정 수정 2회 \(제작상 오류 정정은 횟수에서 빼지 않아요\)/);
  assert.match(whole(customerHtml), /약정 수정은 2회예요 \(제작상 오류 정정은 횟수에서 빼지 않아요\)\./);
  assert.doesNotMatch(customerHtml, /다 썼어요/);

  const groupedHtml = feedbackRoundsColumn({ project, mode: 'customer', versionId: 'v1' }, { sheet: false });
  assert.match(groupedHtml, /제작 오류 정정 · 수정 횟수 제외/);
  assert.match(groupedHtml, /sx-round-exempt/);

  const staffHtml = feedbackRoundsPanel({ project, mode: 'staff', canEdit: true, versionId: 'v1' });
  assert.match(staffHtml, /제작 오류 정정 · 수정 횟수 제외/);
});

test('payCard includes 1-click bank guide copy button, shareCard and addonsCard render all states', () => {
  setLocale('ko');
  const payProject = roomModel({
    id: 'p_pay',
    title: '우리밀 쿠키',
    stage: 'planning',
    studio: {
      request: {
        status: 'confirmed',
        number: 'P-2612-01',
        answers: { name: '우리밀 쿠키', kind: 'food', package: 's15', channels: ['shorts'] },
        paymentFlow: true,
        paymentGuide: true,
        payment: {
          status: 'requested',
          amount: 290000,
          guide: '국민 123-456-7890 (주)싱크',
          requestedAt: '2026-12-06T01:00:00Z',
        },
      },
    },
    versions: [],
    messages: [],
  });
  assert.equal(payProject.pay?.phase, 'open');
  const payHtml = roomView(payProject, { bar: false });
  assert.match(payHtml, /data-room-do="copy-guide"/);
  assert.match(payHtml, /계좌 안내 복사/);
  assert.match(payHtml, /국민 123-456-7890/);

  const shareInactive = shareCard({ active: false, url: '' });
  assert.match(shareInactive, /공유 링크 만들기/);
  const shareActiveNoUrl = shareCard({ active: true, url: '' });
  assert.match(shareActiveNoUrl, /새 공유 링크 만들기/);
  assert.match(shareActiveNoUrl, /공유 닫기/);
  const shareWithUrl = shareCard({ active: true, url: 'https://workspace.synk.im/pulse-app/#share=tok123' });
  assert.match(shareWithUrl, /링크 복사/);
  assert.match(shareWithUrl, /#share=tok123/);

  const deliveredProject = roomModel({
    id: 'p_done',
    title: '우리밀 쿠키',
    stage: 'delivered',
    studio: {
      request: {
        status: 'confirmed',
        answers: { name: '우리밀 쿠키', kind: 'food', package: 's15', pageUrl: 'https://smartstore.naver.com/cookie' },
      },
      addons: {
        requests: [
          { id: 'ad1', addonId: 'detail-boost', status: 'quoted', amount: 0, staffNote: '상단 GIF 시안 준비 완료', note: '이번 주 적용 희망' },
          { id: 'ad2', addonId: 'monthly-hooks', status: 'done', amount: 390000 },
        ],
      },
    },
    versions: [{ id: 'v_final', kind: 'final', label: '최종본', approved: true, mediaUrl: '/x.mp4', mimeType: 'video/mp4' }],
    messages: [],
  });
  assert.equal(deliveredProject.canAddon, true);
  assert.equal(deliveredProject.storeUrl, 'https://smartstore.naver.com/cookie');

  const addonsHtml = addonsCard(deliveredProject, { openAddon: 'sales-tracking' });
  assert.match(addonsHtml, /이 광고로 손님 더 부르기/);
  assert.match(addonsHtml, /무료 판매 추적 세팅/);
  assert.match(addonsHtml, /상세페이지 상단 전환 보강/);
  assert.match(addonsHtml, /인플루언서 채널 확산/);
  assert.match(addonsHtml, /월간 숏폼 훅 변형과 성과 점검/);
  assert.match(addonsHtml, /실물 굿즈와 패키지 마스터 키트/);
  assert.match(addonsHtml, /CS와 SNS 전용 브랜드 스티커 12종 팩/);
  assert.match(addonsHtml, /가상인물 광고 표시 가이드/);
  assert.match(addonsHtml, /인물이 나오는 동안 곁에/);
  assert.match(addonsHtml, /영, 일, 중 다국어 현지화 캠페인 팩/);
  assert.match(addonsHtml, /브랜드 모델 운영 룰북과 30일 튜닝 보장/);
  assert.equal((addonsHtml.match(/data-addon-card="/g) || []).length, 9);
  assert.match(addonsHtml, /안내 도착/);
  assert.match(addonsHtml, /무료 포함/);
  assert.match(addonsHtml, /상단 GIF 시안 준비 완료/);
  assert.match(addonsHtml, /data-room-do="addon-cancel"/);
  assert.match(addonsHtml, /data-form="addon-request"/);
  assert.match(addonsHtml, /value="https:\/\/smartstore\.naver\.com\/cookie"/);
  assert.match(addonsHtml, /다시 요청하기/);
  assert.ok(!addonsHtml.includes('style='));

  // Room view integrates shareCard + addonsCard on delivered stage
  const roomDoneHtml = roomView(deliveredProject, {
    bar: false,
    share: { active: true, url: 'https://workspace.synk.im/pulse-app/#share=abc' },
    addonOpen: 'influencer-spread',
  });
  assert.match(roomDoneHtml, /data-share-card/);
  assert.match(roomDoneHtml, /data-addons/);
  assert.match(roomDoneHtml, /data-form="addon-request" data-id="influencer-spread" data-addon="influencer-spread"/);

  // FE B1/B2/GB5: closed 상태와 안내 메모 표시, 여러 완료 건 중 최신 건 표시, 빈 메타 박스 미출력
  const multiAddonsHtml = addonsCard({
    canAddon: true,
    addons: [
      { id: 'm1', addonId: 'monthly-hooks', status: 'done', amount: 100000, staffNote: '첫 달 완료', at: '2026-11-01T00:00:00Z', updatedAt: '2026-11-05T00:00:00Z' },
      { id: 'm2', addonId: 'monthly-hooks', status: 'done', amount: 200000, staffNote: '둘째 달 완료', at: '2026-12-01T00:00:00Z', updatedAt: '2026-12-05T00:00:00Z' },
      { id: 'c1', addonId: 'detail-boost', status: 'closed', staffNote: '이번 달 마감으로 닫았어요', at: '2026-12-02T00:00:00Z', updatedAt: '2026-12-06T00:00:00Z' },
      { id: 'e1', addonId: 'influencer-spread', status: 'sent', note: '', staffNote: '', amount: null, at: '2026-12-07T00:00:00Z' },
    ],
  });
  assert.match(multiAddonsHtml, /둘째 달 완료/);
  assert.doesNotMatch(multiAddonsHtml, /첫 달 완료/);
  assert.match(multiAddonsHtml, /닫힘/);
  assert.match(multiAddonsHtml, /이번 달 마감으로 닫았어요/);
  assert.doesNotMatch(multiAddonsHtml, /<div class="sx-addon-meta"><\/div>/);

  // GPT GA2: 동시 진행 중 요청 4건 한도에 닿으면 나머지 카드의 요청 버튼과 입력 양식을 닫고 안내를 보인다
  const fullOpenHtml = addonsCard({
    canAddon: true,
    addons: [
      { id: 'o1', addonId: 'sales-tracking', status: 'sent', at: '2026-12-08T01:00:00Z' },
      { id: 'o2', addonId: 'detail-boost', status: 'reviewing', at: '2026-12-08T02:00:00Z' },
      { id: 'o3', addonId: 'influencer-spread', status: 'quoted', at: '2026-12-08T03:00:00Z' },
      { id: 'o4', addonId: 'monthly-hooks', status: 'active', at: '2026-12-08T04:00:00Z' },
    ],
  }, { openAddon: 'goods-print-kit' });
  assert.match(fullOpenHtml, /진행 중인 추가 서비스 요청 4건이 모두 찼어요/);
  assert.doesNotMatch(fullOpenHtml, /data-room-do="addon-open"/);
  assert.doesNotMatch(fullOpenHtml, /data-form="addon-request"/);

  // GPT GA2: 누적 기록 20건(종료 17 + 진행 3)에 닿으면 4건 미만이어도 새 요청을 닫고 누적 한도 안내를 보인다
  const fullTotalList = [
    ...Array.from({ length: 17 }, (_, i) => ({ id: `c${i}`, addonId: 'sales-tracking', status: 'closed', at: `2026-12-08T00:${String(i).padStart(2, '0')}:00Z` })),
    { id: 'a1', addonId: 'detail-boost', status: 'sent', at: '2026-12-08T01:00:00Z' },
    { id: 'a2', addonId: 'influencer-spread', status: 'reviewing', at: '2026-12-08T02:00:00Z' },
    { id: 'a3', addonId: 'monthly-hooks', status: 'quoted', at: '2026-12-08T03:00:00Z' },
  ];
  const fullTotalHtml = addonsCard({ canAddon: true, addons: fullTotalList }, { openAddon: 'goods-print-kit' });
  assert.match(fullTotalHtml, /이 방의 추가 서비스 요청 20건이 모두 찼어요/);
  assert.doesNotMatch(fullTotalHtml, /진행 중인 추가 서비스 요청 4건이 모두 찼어요/);
  assert.doesNotMatch(fullTotalHtml, /data-room-do="addon-open"/);
  assert.doesNotMatch(fullTotalHtml, /data-form="addon-request"/);

  // GPT GA3: 카탈로그 밖 열린 요청 1건 + 현재 카탈로그 3건 = 4건이어도 동시 한도 안내를 보이고 9카드만 유지한다
  const mixedOpenHtml = addonsCard({
    canAddon: true,
    addons: [
      { id: 'u1', addonId: 'legacy-unknown-addon', status: 'sent', at: '2026-12-08T01:00:00Z' },
      { id: 'o2', addonId: 'detail-boost', status: 'reviewing', at: '2026-12-08T02:00:00Z' },
      { id: 'o3', addonId: 'influencer-spread', status: 'quoted', at: '2026-12-08T03:00:00Z' },
      { id: 'o4', addonId: 'monthly-hooks', status: 'active', at: '2026-12-08T04:00:00Z' },
    ],
  }, { openAddon: 'goods-print-kit' });
  assert.match(mixedOpenHtml, /진행 중인 추가 서비스 요청 4건이 모두 찼어요/);
  assert.equal((mixedOpenHtml.match(/data-addon-card="/g) || []).length, 9);
  assert.doesNotMatch(mixedOpenHtml, /data-room-do="addon-open"/);
  assert.doesNotMatch(mixedOpenHtml, /data-form="addon-request"/);
});

test('marketingScreen renders 10-second sales stats upload block only when canUpload is enabled', () => {
  setLocale('ko');
  const base = { status: 'ready', heads: [], picks: {}, reports: {} };
  const withoutUpload = marketingScreen({ ...base, canUpload: false });
  assert.ok(!withoutUpload.includes('data-mk-upload'));

  const withUpload = marketingScreen({
    ...base,
    canUpload: true,
    uploads: [
      { id: 'u1', kind: 'csv', fileName: 'sales-dec.csv', status: 'applied', parsedSummary: { buyers: 18, items: 22, amount: 540000 }, at: '2026-12-07T02:00:00Z' },
      { id: 'u2', kind: 'image', fileName: 'capture.png', status: 'pending', at: '2026-12-07T03:00:00Z' },
    ],
  });
  assert.match(withUpload, /판매 통계 10초 만에 올리기/);
  assert.match(withUpload, /data-mk-upload/);
  assert.match(withUpload, /sales-dec\.csv/);
  assert.match(withUpload, /결제 고객 18명 읽음/);
  assert.match(withUpload, /결과에 반영됨/);
  assert.match(withUpload, /capture\.png/);
  assert.match(withUpload, /정리 대기/);
  assert.ok(!withUpload.includes('style='));
});
