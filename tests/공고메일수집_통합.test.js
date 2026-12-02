'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const { prepareNotice, dispatchNotice } = require('../tools/수집/공고메일.js');

const folder = path.join(__dirname, 'fixtures', 'notice-mail');

// Korea-specific notice titles in 01, 05 and 15 also occur in the existing contest-map tests.
// All mailbox addresses, credentials and other personal data below are invented test values.
// MIME shapes include CPython 3.14.10 Lib/test/test_email/data cases msg_15 (nested alternative),
// msg_17 (wrong boundary), msg_25 (return report without a boundary), msg_43 (quarantine)
// and msg_46 (forwarded message/rfc822). The original headers, attachments and private correspondence
// were not imported. These local EML fixtures model delivery formats, not an actual user's inbox.
const notices = [
  ['01-contest-contacts', 'contest', '응답하라 제천 AI영상 공모전',
    { eligibility: '만 14세 이상 제천시민', deadline: '2026-12-18', deliverables: /영상 1편/ }],
  ['02-grant-html', 'support', '[모집 공고] 겨울 창업 지원사업', { eligibility: '창업 3년 이내 기업' }],
  ['03-euckr-base64', 'contest', '지역 기록사진 공모전', { deliverables: '흑백 사진 두 장' }],
  ['04-grant-quoted-printable', 'support', '시제품 제작 지원사업', { summary: '초기 창업 팀의 시제품 제작을 지원합니다.' }],
  ['05-nested-alternative', 'contest', '세라믹 AI 영상 공모전', { deliverables: '가로 영상 한 편' }],
  ['06-attachment-links', 'contest', '지역 경관 사진 공모전', { deliverables: /풍경 사진/, summary: /사진을 공모합니다/ }],
  ['07-text-attachment', 'contest', '함께 걷는 길 영상 공모전', { organizer: '예시교통센터', deliverables: '보행 영상' }],
  ['08-attached-message', 'support', '청년 예술 지원사업', { organizer: '예시청년재단', eligibility: '독립 예술 단체' }],
  ['09-html-hidden', 'contest', '숲길 포스터 공모전', { eligibility: '전국 학생' }],
  ['10-forwarded-public', 'support', '창작자 입주 지원사업 안내', { organizer: '예시창작지원센터', eligibility: '지역 창작자' }],
  ['11-financial-fields', 'support', '지역 상점 지원사업 모집 공고', { eligibility: /지역 소상공인/, summary: /판로 개척/ }],
  ['12-auth-fields', 'contest', '청년 애니메이션 공모전',
    { deliverables: /짧은 애니메이션/, summary: /지역 이야기를 모집/, aiPolicy: '출품 시 도구를 기재합니다.' }],
  ['13-unclosed-html', 'contest', '어린이 안전 포스터 공모전', { deliverables: '어린이 안전 포스터', deadline: '2026-12-21' }],
  ['14-html-related', 'support', '주말 작가 지원사업', { eligibility: '신인 작가' }],
  ['15-contest-allowlist', 'contest', '문경시 관광 AI 영상 공모전', { summary: '지역 풍경을 영상에 담습니다.' }],
];
const exclusions = [
  ['16-personal-reply', 'private'], ['17-personal-message', 'unrecognized'],
  ['18-login-code', 'private'], ['19-payment', 'private'], ['20-quarantine', 'private'],
  ['21-bounce-missing-boundary', 'unreadable'], ['22-mime-broken', 'unreadable'],
  ['23-euckr-invalid', 'unreadable'], ['24-base64-invalid', 'unreadable'], ['25-enclosed-private', 'unreadable'],
];
const allowed = new Set(['title', 'kind', 'organizer', 'eligibility', 'deliverables', 'deadline', 'summary', 'aiPolicy']);
const privateValues = [
  'example.test', 'Dispatch Fixture', 'Inbox Fixture', 'trace-', '010-1234-5678', '02-876-5432',
  '980-76-54321', '555-123456-777', '654321', 'fixture-token-12', 'DoNotShare',
  'opaque06', 'secret06', '첨부전용비밀일곱', 'private-07', '내부분리비밀여덟',
  'script-secret09', 'head-secret09', 'comment-secret09', 'secret09', '숨은내용아홉',
  'secret14', 'attachment-secret-14', '병력별도보관열다섯', '열다섯내부회원', '신청인 개인 사유',
];

function checkPublic(value) {
  const json = JSON.stringify(value);
  assert.doesNotMatch(json, /@|https?:\/\/|Content-Type|Content-Disposition|Message-ID|Forwarded message/i);
  for (const secret of privateValues) assert.ok(!json.includes(secret), `공개하지 않는 값: ${secret}`);
}

test('픽스처 목록은 서로 다른 EML 25종과 정확히 일치한다', () => {
  const expected = [...notices, ...exclusions].map(([id]) => id + '.eml').sort();
  assert.equal(new Set(expected).size, 25);
  assert.deepEqual(fs.readdirSync(folder).filter(name => name.endsWith('.eml')).sort(), expected);
});

for (const [id, kind, title, fields] of notices) {
  test(id + ' 공개 공고 칸만 한 번 전달', async () => {
    const raw = fs.readFileSync(path.join(folder, id + '.eml'));
    const first = prepareNotice(raw);
    assert.equal(first.status, 'notice');
    const calls = [];
    const next = await dispatchNotice(raw, (...args) => calls.push(args));
    assert.deepEqual(next, first);
    assert.deepEqual(calls, [[first.notice]]);
    const notice = calls[0][0];
    checkPublic(calls[0]);
    assert.deepEqual(Object.keys(notice).filter(key => !allowed.has(key)), []);
    assert.equal(notice.kind, kind);
    assert.equal(notice.title, title);
    for (const [key, expected] of Object.entries(fields)) {
      if (expected instanceof RegExp) assert.match(notice[key], expected, key);
      else assert.equal(notice[key], expected, key);
    }
  });
}
for (const [id, reason] of exclusions) {
  test(id + ' 외부 호출 0회', async () => {
    const raw = fs.readFileSync(path.join(folder, id + '.eml'));
    const result = await dispatchNotice(raw, () => assert.fail('보류된 메일을 전송했습니다.'));
    assert.deepEqual(result, { status: 'skipped', reason });
  });
}

test('폴더 CLI에서 메일 원문, 경로, 첨부와 비공개 정보가 출력되지 않는다', () => {
  const cli = path.resolve(__dirname, '../tools/수집/공고메일.js');
  const result = spawnSync(process.execPath, [cli, folder], { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const { results } = JSON.parse(result.stdout);
  assert.equal(results.length, 25);
  assert.deepEqual(results.filter(item => item.status === 'notice').map(item => item.notice.title),
    notices.map(([, , title]) => title));
  checkPublic(results);
  assert.ok(!result.stdout.includes(folder));
});

