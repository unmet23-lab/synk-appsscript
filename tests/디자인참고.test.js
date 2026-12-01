'use strict';
/* 디자인 참고 사흘 수집(12-01). 바깥 사이트 · 조사관 · 서버는 부르지 않는다 — 글과 임시 보관함으로 본다. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 디 = require('../tools/수집/디자인참고.js');

const RSS = `<?xml version="1.0"?><rss><channel><title>Awwwards - Sites of the day</title><link>https://www.awwwards.com</link>
<item><title>Daddy Yankee</title><description><![CDATA[<div><img src='https://www.awwwards.com/x.png'/></div>Official website &amp; story.]]></description><pubDate>Tue, 01 Dec 2026 00:00:00 +0000</pubDate><link>https://www.awwwards.com/sites/daddy-yankee</link></item>
<item><title>Bad</title><description>x</description><pubDate>Mon, 30 Nov 2026 00:00:00 +0000</pubDate><link>https://evil.example/sites/bad</link></item>
<item><title>Arc's Portfolio</title><description>VHS</description><pubDate>Sun, 29 Nov 2026 00:00:00 +0000</pubDate><link>https://www.awwwards.com/sites/arcs-portfolio</link></item>
</channel></rss>`;

test('Awwwards 공식 RSS에서 카드만 읽는다 — 소개 쪽을 열지 않고, 다른 곳 주소는 버린다', () => {
  const 카드 = 디.오늘의사이트(RSS);
  assert.deepEqual(카드.map((a) => [a.id, a.날짜, a.주소]), [
    ['awwwards:daddy-yankee', '2026-12-01', 'https://www.awwwards.com/sites/daddy-yankee'],
    ['awwwards:arcs-portfolio', '2026-11-29', 'https://www.awwwards.com/sites/arcs-portfolio'],
  ]);
  assert.equal(카드[0].소개글, 'Official website & story.');
  assert.equal(카드[0].측정주소, undefined);
});

test('Recent 글은 열람 수 · 태그 · 올린 사람을 사실 칸으로, 주소가 없으면 줄을 만들지 않는다', () => {
  const r = 디.리센트줄({ id: 'abc', title: 'Footer', category: { name: 'Web' }, stats: { opens: 3960 }, tags: [{ name: 'Dark' }], source: { url: 'https://x.com/a/status/1', account: { name: 'Pranav' } } });
  assert.equal(r.id, 'recent:abc');
  const 사실 = Object.fromEntries(디.사실칸(r, null).map((f) => [f.label, f.value]));
  assert.equal(사실['Recent 열람'], '3,960'); assert.equal(사실['태그'], 'Dark'); assert.equal(사실['올린 사람'], 'Pranav');
  assert.equal(디.리센트줄({ id: 'z', source: { url: 'javascript:1' } }).주소, '');
});

test('잰 값은 사실 칸에 실측 그대로 싣고, 조사관 답은 모르는 id를 버린다', () => {
  const 사실 = 디.사실칸({ 곳: 'Awwwards 오늘의 사이트' }, { 제목: { 글꼴: 'Inter', 크기: 72, 굵기: 700, 화면비: 5, 자간em: -0.02 }, 바탕: 'rgb(10, 10, 10)', 단추모서리: 0 });
  assert.ok(사실.some((f) => f.label === '제목 글꼴' && f.value === 'Inter 72px · 굵기 700 · 화면 너비의 5% · 자간 -0.02em'));
  assert.ok(사실.some((f) => f.label === '단추 모서리' && f.value === '0px'));
  const 답 = 디.답고르기({ sites: [{ id: 'awwwards:a', when: '랜딩 첫 화면', take: '큰 제목', skip: '' }, { id: 'awwwards:ghost', when: 'x', take: 'y' }] }, new Set(['awwwards:a']));
  assert.deepEqual(Object.keys(답), ['awwwards:a']);
});

test('판은 지난 30일 회차를 새것부터 모으고, 두 조사관의 말을 「볼 때 · 가져올 것 · 빼 둘 것」으로 나눠 싣는다', (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-design-collect-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 쓰기 = (날, 이름, 값) => { fs.mkdirSync(path.join(뿌리, 날), { recursive: true }); fs.writeFileSync(path.join(뿌리, 날, 이름), JSON.stringify(값)); };
  쓰기('2026-12-01', '모음.json', { 어워즈: 디.오늘의사이트(RSS).slice(0, 1), 리센트: [] });
  쓰기('2026-12-01', '답_sol.json', { 결과: '받음', 고른답: { 'awwwards:daddy-yankee': { when: '랜딩 첫 화면', take: '사진 위 큰 제목', skip: '' } } });
  쓰기('2026-12-01', '답_carbon.json', { 결과: '받음', 고른답: { 'awwwards:daddy-yankee': { when: '발표 표지', take: '검정 바탕', skip: '큰 움직임' } } });
  쓰기('2026-11-28', '모음.json', { 어워즈: 디.오늘의사이트(RSS), 리센트: [] });
  쓰기('2026-10-01', '모음.json', { 어워즈: [{ id: 'awwwards:old', 곳: 'Awwwards 오늘의 사이트', 이름: 'Old', 주소: 'https://www.awwwards.com/sites/old' }], 리센트: [] });
  const rows = 디.디자인판(뿌리, { 오늘: '2026-12-01' });
  assert.deepEqual(rows.map((r) => [r.id, r.collectedAt]), [['awwwards:daddy-yankee', '2026-12-01'], ['awwwards:arcs-portfolio', '2026-11-28']]);
  assert.equal(rows[0].take.where, '랜딩 첫 화면');
  assert.equal(rows[0].take.how, '사진 위 큰 제목 / 검정 바탕');
  assert.equal(rows[0].take.risk, '큰 움직임');
  assert.deepEqual(rows[0].reviewers, ['SOL', '카본']);
  assert.equal(rows[0].readme, null);
});
