'use strict';
// 견적 답장 「메일에 넣어 열기」의 mailto 짓기(src/quote-mailto.cjs, 솔리오 첫 화면 12-02). 자료는 지어낸 것이다(공개 저장소).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { quoteMailto, quoteAddress, MAILTO_MAX } = require('../src/quote-mailto.cjs');

const draft = extra => ({ id: 'q1', status: 'completed', quoteOutcome: 'draft', answer: '안녕하세요.\n견적을 보내 드립니다.', quoteSource: { parentId: 'p1', subject: '12월 행사 촬영 견적', from: '"한가람" <gaeram@example.com>' }, ...extra });

test('a quote draft becomes a mailto with the sender, a Re: subject and the draft body in CRLF lines', () => {
  const m = quoteMailto(draft());
  assert.equal(m.body, true);
  const u = new URL(m.url);
  assert.equal(u.protocol, 'mailto:');
  assert.equal(u.pathname, 'gaeram@example.com');
  assert.equal(u.searchParams.get('subject'), 'Re: 12월 행사 촬영 견적');
  assert.equal(u.searchParams.get('body'), '안녕하세요.\r\n견적을 보내 드립니다.');
  assert.equal(new URL(quoteMailto(draft({ quoteSource: { from: 'a@example.com', subject: 'RE: 다시' } })).url).searchParams.get('subject'), 'RE: 다시', '이미 답장 제목이면 Re:를 더 붙이지 않는다');
  assert.equal(new URL(quoteMailto(draft({ quoteSource: { from: 'a@example.com', subject: '' } })).url).searchParams.get('subject'), '견적 문의 답장');
  assert.equal(new URL(quoteMailto(draft({ quoteSource: { from: 'a@example.com', subject: '첫 줄\r\nBcc: x@example.com' } })).url).searchParams.get('subject'), 'Re: 첫 줄 Bcc: x@example.com', '제목의 줄바꿈은 머리를 만들지 못한다');
});

test('too long for the Windows URL limit: only the recipient and subject go in, and the screen copies the body', () => {
  const m = quoteMailto(draft({ answer: '견적'.repeat(400) }));
  assert.equal(m.body, false);
  assert.ok(m.url.length <= MAILTO_MAX);
  assert.equal(new URL(m.url).searchParams.get('body'), null);
});

test('no draft, no address, or an address that could smuggle headers: no mailto', () => {
  assert.equal(quoteMailto(null), null);
  assert.equal(quoteMailto(draft({ quoteOutcome: 'held' })), null);
  assert.equal(quoteMailto(draft({ status: 'running' })), null);
  assert.equal(quoteMailto(draft({ answer: '  ' })), null);
  assert.equal(quoteMailto(draft({ quoteSource: null })), null);
  for (const from of ['한가람', 'a%3Fcc%3Dx@example.com', 'a@example.com?cc=b@example.com', 'a@b', '<a@example.com', 'a b@example.com']) assert.equal(quoteAddress(from), '', from);
  assert.equal(quoteAddress('<buyer@example.com>'), 'buyer@example.com');
});

test('main opens the mail program only through this builder, from the task record, and the bridge passes only the task id', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  assert.match(main, /'synk:office-task-action':\(id,action,text\)=>officeCall\(\(_service,account\)=>action==='mailDraft'\?officeMailDraft\(account,id\)/);
  assert.match(main, /const mail=quoteMailto\(\(history\.tasks\|\|\[\]\)\.find\(t=>t&&String\(t\.id\)===String\(id\)\)\);/);
  assert.match(main, /try\{await shell\.openExternal\(mail\.url\);\}catch\{return \{ok:false,code:'OPEN_FAILED'\};\}/);
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.cjs'), 'utf8');
  assert.match(preload, /\['cancel','resume','terminal','mailDraft'\]\.includes\(action\)\?ipcRenderer\.invoke\('synk:office-task-action',id,action\)/);
});

test('a subject with emoji is cut by characters, so the mailto never breaks on half an emoji (review C5)', () => {
  const subject = '가'.repeat(199) + '😀😀';
  const m = quoteMailto(draft({ quoteSource: { from: 'a@example.com', subject } }));
  assert.equal(new URL(m.url).searchParams.get('subject'), 'Re: ' + '가'.repeat(199) + '😀');
  const lone = quoteMailto(draft({ quoteSource: { from: 'a@example.com', subject: '견적 \uD83D 문의' } }));
  assert.match(new URL(lone.url).searchParams.get('subject'), /^Re: 견적 .+ 문의$/);
});
