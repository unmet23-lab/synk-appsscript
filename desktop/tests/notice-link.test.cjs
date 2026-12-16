'use strict';
// 모은 공고의 원문 열기(12-16, desktop/src/notice-link.cjs). 공고 주소는 https이고 그 출처 목록의 도메인이며 계정 정보와 다른 포트가 없을 때만
// 기본 브라우저로 넘어가고, 화면은 번호만 보낸다. 앱 창의 링크 규칙(externalDestination)은 그대로 공고 주소를 막는다.
// 실제 브라우저, 네트워크, 사용자 폴더는 쓰지 않는다. 모두 임시 폴더와 가짜 openExternal이다.
const test = require('node:test');
const {after} = test;
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const {BIZINFO_SOURCES, hostKey, noticeLink, createNoticeOpener} = require('../src/notice-link.cjs');
const {externalDestination} = require('../src/security.cjs');
const {createOfficeFeatures, createFeatureStore} = require('../src/office-features.cjs');

const DETAIL = 'https://www.bizinfo.go.kr/sii/siia/selectSIIA200Detail.do?pblancId=PBLN_000000000000002';
const MSS_SOURCE = 'https://www.mss.go.kr/rss/smba/board/310.do';

test('공고 주소: 출처 목록의 도메인(www가 붙든 떼든)인 https 주소만 고른 꼴로 돌려준다', () => {
  assert.equal(noticeLink(DETAIL, BIZINFO_SOURCES), DETAIL);
  assert.equal(noticeLink('https://bizinfo.go.kr/sii/x.do?a=1', BIZINFO_SOURCES), 'https://bizinfo.go.kr/sii/x.do?a=1', 'www를 뗀 같은 곳');
  assert.equal(noticeLink('https://WWW.BIZINFO.GO.KR/sii/x.do', BIZINFO_SOURCES), 'https://www.bizinfo.go.kr/sii/x.do', '대문자 도메인은 소문자로');
  assert.equal(noticeLink('https://www.bizinfo.go.kr:443/sii/x.do', BIZINFO_SOURCES), 'https://www.bizinfo.go.kr/sii/x.do', '기본 포트는 떼고 연다');
  assert.equal(noticeLink('https://www.mss.go.kr/site/smba/ex/bbs/View.do?cbIdx=310&bcIdx=1', [MSS_SOURCE]), 'https://www.mss.go.kr/site/smba/ex/bbs/View.do?cbIdx=310&bcIdx=1');
  assert.equal(noticeLink('https://www.bizinfo.go.kr/sii/x.do?q=창업 지원'.replace(' ', '%20'), BIZINFO_SOURCES), 'https://www.bizinfo.go.kr/sii/x.do?q=%EC%B0%BD%EC%97%85%20%EC%A7%80%EC%9B%90',
    '한글이 든 공고 주소는 보이지 않는 글자가 아니라 연다');
  assert.equal(hostKey('WWW.Bizinfo.go.kr.'), 'bizinfo.go.kr');
  assert.equal(hostKey(null), '');
});

test('공고 주소: http, 다른 도메인, 다른 하위 도메인, 계정 정보, 다른 포트, IP, 다른 꼴, 숨은 글자, 너무 긴 주소는 막는다', () => {
  const bad = [
    'http://www.bizinfo.go.kr/sii/x.do',
    'https://evil.example.com/sii/x.do',
    'https://other.bizinfo.go.kr/sii/x.do',
    'https://www.bizinfo.go.kr.evil.example.com/x',
    'https://evilbizinfo.go.kr/x',
    'https://user:pw@www.bizinfo.go.kr/x',
    'https://user@www.bizinfo.go.kr/x',
    'https://www.bizinfo.go.kr@evil.example.com/x',
    'https://evil.example.com\\@www.bizinfo.go.kr/x',
    'https://evil.example.com/#https://www.bizinfo.go.kr/',
    'https://www.bizinfo.go.kr:8443/x',
    'https://www.bızinfo.go.kr/x',
    'javascript:alert(1)', 'file:///C:/Windows/notepad.exe', 'data:text/html,<p>x</p>', 'synk-desktop://platform/index.html',
    ' https://www.bizinfo.go.kr/x', 'https://www.bizinfo.go.kr/x ', 'https://www.bizinfo.go.kr/\nx', 'https://www.bizinfo.go.kr/\tx',
    'https://www.bizinfo.go.kr/\u200bx', 'https://www.bizinfo.go.kr/\u202ex', 'https://www.bizinfo.go.kr/\ufeffx',
    // 검수 GA3: 아랍 글자 표시, 한글 채움 글자, 변이 선택자, 태그 글자, 짝 없는 대리 글자도 보이지 않는 글자다
    'https://www.bizinfo.go.kr/\u061cx', 'https://www.bizinfo.go.kr/\u3164x', 'https://www.bizinfo.go.kr/\u115fx', 'https://www.bizinfo.go.kr/\ufe0fx',
    'https://www.bizinfo.go.kr/\u{e0041}x', 'https://www.bizinfo.go.kr/\ud800x', 'https://www.bizinfo.go.kr/\u2066x',
    'https://www.bizinfo.go.kr/' + 'a'.repeat(2048),
    '', null, undefined, 123, {}, new URL(DETAIL),
  ];
  for (const value of bad) assert.equal(noticeLink(value, BIZINFO_SOURCES), null, String(value).slice(0, 80));
  assert.equal(noticeLink('https://1.2.3.4/x', ['https://1.2.3.4/']), null, 'IP 주소는 출처에 있어도 열지 않는다');
  assert.equal(noticeLink('https://[::1]/x', ['https://[::1]/']), null);
  assert.equal(noticeLink('https://localhost/x', ['https://localhost/']), null, '점 없는 이름');
  assert.equal(noticeLink(DETAIL, []), null, '출처가 없으면 아무것도 열지 않는다');
  assert.equal(noticeLink(DETAIL, null), null);
  assert.equal(noticeLink(DETAIL, ['http://www.bizinfo.go.kr/', 'not a url', 'https://user:pw@www.bizinfo.go.kr/', 42]), null, '꼴에 맞지 않는 출처는 허락에 들지 않는다');
});

test('여는 길: 거른 주소만 openExternal로 넘기고, 막힌 주소는 넘기지 않고 BLOCKED로 거절한다', async () => {
  assert.throws(() => createNoticeOpener({}), TypeError);
  const opened = [];
  const openNotice = createNoticeOpener({openExternal: async url => { opened.push(url); }});
  assert.equal(await openNotice('https://WWW.bizinfo.go.kr/sii/x.do', BIZINFO_SOURCES), 'https://www.bizinfo.go.kr/sii/x.do');
  assert.deepEqual(opened, ['https://www.bizinfo.go.kr/sii/x.do']);
  for (const value of ['https://evil.example.com/x', 'http://www.bizinfo.go.kr/x', 'https://user:pw@www.bizinfo.go.kr/x']) {
    await assert.rejects(openNotice(value, BIZINFO_SOURCES), e => e.code === 'BLOCKED', value);
  }
  assert.equal(opened.length, 1, '막힌 주소는 브라우저로 가지 않는다');
  const failing = createNoticeOpener({openExternal: async () => { throw new Error('no browser'); }});
  await assert.rejects(failing(DETAIL, BIZINFO_SOURCES), e => e.message === 'no browser' && e.code !== 'BLOCKED');
});

test('앱 창의 링크 규칙은 그대로다: 공고 주소와 그 밖의 바깥 주소는 창에서 열리지 않는다', () => {
  const entry = 'synk-desktop://platform/index.html';
  for (const url of [DETAIL, 'https://www.mss.go.kr/site/smba/ex/bbs/View.do?cbIdx=310&bcIdx=1', 'https://k-startup.example.kr/notice/101', 'https://evil.example.com/'])
    for (const mode of ['release', 'development']) assert.equal(externalDestination(url, entry, 'platform', mode), null, url + ' ' + mode);
});

/* ── 공모전 조사관의 open: 화면은 번호 둘만, 본체가 기록의 주소를 출처 목록과 견준 뒤 연다 ── */
const YUHO = {synk_user_id: 'owner-1234567890', display_name: '유호', sessionGeneration: 1};
const made = [];
after(() => { for (const dir of made) fs.rmSync(dir, {recursive: true, force: true, maxRetries: 5}); });
const sha = v => crypto.createHash('sha256').update(v).digest('hex');
const CID = url => sha(new URL(url).href).slice(0, 16);
const ROWS = [
  {title: '2027 예비창업패키지', url: 'https://k-startup.example.kr/notice/101', deadline: '2027-01-20', organizer: '창업진흥원'},
  {title: '에듀테크 혁신 공모전', url: 'https://edutech.example.org/contest?id=7', deadline: '2026-12-30', organizer: '교육청'},
  {title: '중소기업 지원사업 공고', url: 'https://www.mss.go.kr/site/smba/ex/bbs/View.do?cbIdx=310&bcIdx=1', deadline: '2026-12-28', organizer: '중소벤처기업부'},
];
const turn = async (_prompt, schema) => ({picks: schema.properties.picks.items.properties.id.enum.map(id => ({id, fit: 80, why: '우리 사업과 맞습니다.', scale: '최대 1억 원',
  eligibility: ['예비 창업자'], checklist: ['사업계획서'], pros: ['지원금이 큼'], cons: ['경쟁이 셈']}))});
function fixture({openExternal = async () => {}, withOpener = true, fetcher = null} = {}) {
  const userData = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'notice-link-'));
  made.push(userData);
  const opened = [], given = [];
  const opener = createNoticeOpener({openExternal: async url => { opened.push(url); return openExternal(url); }});
  const f = createOfficeFeatures({userData, now: () => Date.UTC(2026, 11, 4),
    departments: async () => [{id: 'plan01', name: '기획부', folder: path.join(userData, 'plan')}],
    tasks: {featureRows: async () => ({ok: true, tasks: []}), submitFeature: (_a, spec) => ({ok: true, id: spec.id})},
    fetchContests: fetcher ? null : async () => ROWS, contestsTurn: turn, ...(fetcher ? {fetcher} : {}),
    openNotice: withOpener ? (url, sources) => { given.push(sources); return opener(url, sources); } : null});
  const act = (action, args, dept = 'plan01', feature = 'contests') => f.act(YUHO, {feature, departmentId: dept, action, args});
  const dir = createFeatureStore(userData).dir(YUHO.synk_user_id, 'contests', 'plan01');
  return {userData, f, act, opened, given, dir};
}
async function scanned(o) {
  assert.equal((await o.act('about-save', {work: '교육 서비스', target: '직장인', strength: '1:1 코칭'})).ok, true);
  const r = await o.act('scan', {});
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.readId;
}

test('공모전 조사관 open: 추천 꾸러미와 넣어 둔 출처의 도메인인 공고만 열고, 그 밖의 공고는 OFF_SOURCE로 열지 않는다', async () => {
  const o = fixture();
  const readId = await scanned(o);
  // 출처를 넣기 전: 추천 꾸러미(중기부)의 공고는 열고, 어느 출처에도 없는 사이트의 공고는 열지 않는다
  assert.deepEqual(await o.act('open', {readId, contestId: CID(ROWS[2].url)}), {ok: true});
  assert.deepEqual(await o.act('open', {readId, contestId: CID(ROWS[0].url)}), {ok: false, code: 'OFF_SOURCE'});
  assert.deepEqual(o.opened, [ROWS[2].url]);
  assert.ok(o.given[0].includes(MSS_SOURCE), '추천 꾸러미의 출처가 허락 목록에 든다');
  // 그 사이트를 출처로 넣으면(www가 붙어 있어도) 그 공고가 열린다
  assert.equal((await o.act('source-add', {url: 'https://www.k-startup.example.kr/rss', label: 'K-스타트업'})).ok, true);
  assert.deepEqual(await o.act('open', {readId, contestId: CID(ROWS[0].url)}), {ok: true});
  assert.deepEqual(await o.act('open', {readId, contestId: CID(ROWS[1].url)}), {ok: false, code: 'OFF_SOURCE'});
  assert.deepEqual(o.opened, [ROWS[2].url, ROWS[0].url]);
});

test('공모전 조사관 open: 다른 도메인으로 넘어간 출처에서 모은 공고는 그 회차에서 열고, 기록의 넘어간 도메인이 엉터리면 쓰지 않는다(Opus 대체 최종 검수 F2)', async () => {
  // 넣어 둔 출처(old.example.kr)를 읽으면 새 도메인(www.newhost.example.kr)으로 넘어가고, 공고 후보는 그 도메인에서 모인다
  const page = '<html><body><ul><li><a href="/notice/9">2027 창업 지원사업 참여 기업 모집 공고</a> 마감 2027-01-20</li></ul></body></html>';
  const reads = [];
  const fetcher = {read: async url => {
    reads.push(url);
    return url.startsWith('https://old.example.kr/') ? {status: 'ok', finalUrl: 'https://www.newhost.example.kr/board', http: 200, contentType: 'text/html', text: page} : {status: 'error'};
  }};
  const o = fixture({fetcher});
  assert.equal((await o.act('source-add', {url: 'https://old.example.kr/board', label: '옛 주소'})).ok, true);
  const readId = await scanned(o);
  assert.equal(reads[0], 'https://old.example.kr/board');
  const moved = 'https://www.newhost.example.kr/notice/9';
  const file = path.join(o.dir, 'reads', readId + '.json');
  const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(rec.reach, ['www.newhost.example.kr'], '넘어간 도메인을 회차 기록에 남긴다');
  assert.ok(rec.picks.some(p => p.url === moved), '공고 후보는 넘어간 도메인의 주소다');
  assert.deepEqual(await o.act('open', {readId, contestId: CID(moved)}), {ok: true});
  assert.deepEqual(o.opened, [moved]);
  assert.ok(o.given[0].includes('https://www.newhost.example.kr/'));
  // 기록의 넘어간 도메인이 엉터리면 쓰지 않는다: 그 공고는 다시 출처 밖이 된다
  rec.reach = ['evil.example.com/x', 42, 'https://www.newhost.example.kr'];
  fs.writeFileSync(file, JSON.stringify(rec));
  assert.deepEqual(await o.act('open', {readId, contestId: CID(moved)}), {ok: false, code: 'OFF_SOURCE'});
  assert.deepEqual(o.opened, [moved]);
});

test('공모전 조사관 open: 번호 꼴, 지어낸 번호, 바꿔 쓴 기록, 여는 길 없음, 브라우저 실패, 깨진 목록을 가른다', async () => {
  const o = fixture();
  const readId = await scanned(o);
  const cid = CID(ROWS[2].url);
  for (const args of [{readId: '../../x', contestId: cid}, {readId, contestId: 'not-an-id'}, {readId}, {contestId: cid}, {readId, contestId: cid, url: DETAIL}, null])
    assert.deepEqual(await o.act('open', args), {ok: false, code: 'VALUE'}, JSON.stringify(args));
  assert.deepEqual(await o.act('open', {readId, contestId: 'ffffffffffffffff'}), {ok: false, code: 'NOT_FOUND'}, '기록에 없는 번호');
  assert.deepEqual(await o.act('open', {readId: '20261204T000000Z-00000000-0000-4000-8000-000000000009', contestId: cid}), {ok: false, code: 'NOT_FOUND'}, '없는 회차');
  assert.equal(o.opened.length, 0);
  // 목록이 깨지면 넣어 둔 출처를 알 수 없어 추천 꾸러미의 도메인만 연다
  fs.writeFileSync(path.join(o.dir, 'list.json'), JSON.stringify({v: 1, sources: 'x'}));
  assert.deepEqual(await o.act('open', {readId, contestId: cid}), {ok: true});
  assert.deepEqual(await o.act('open', {readId, contestId: CID(ROWS[0].url)}), {ok: false, code: 'OFF_SOURCE'});
  // 기록 파일의 주소를 바꿔 써도 번호와 맞지 않으면 열지 않는다
  const file = path.join(o.dir, 'reads', readId + '.json');
  const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
  rec.picks.find(p => p.id === cid).url = 'https://www.mss.go.kr/evil';
  fs.writeFileSync(file, JSON.stringify(rec));
  assert.deepEqual(await o.act('open', {readId, contestId: cid}), {ok: false, code: 'NOT_FOUND'});
  assert.deepEqual(o.opened, [ROWS[2].url]);

  const none = fixture({withOpener: false});
  const r2 = await scanned(none);
  assert.deepEqual(await none.act('open', {readId: r2, contestId: cid}), {ok: false, code: 'NOT_AVAILABLE'});
  const broken = fixture({openExternal: async () => { throw new Error('no browser'); }});
  const r3 = await scanned(broken);
  assert.deepEqual(await broken.act('open', {readId: r3, contestId: cid}), {ok: false, code: 'OPEN_FAILED'});
});

test('솔리오 자리: 화면은 모은 자료의 본 표시와 원문 열기만 부를 수 있다', async () => {
  const o = fixture();
  const missing = {readId: '20261204T000000Z-00000000-0000-4000-8000-000000000009', contestId: 'aaaaaaaaaaaaaaaa'};
  assert.deepEqual(await o.act('open', missing, 'solio'), {ok: false, code: 'NOT_FOUND'}, '원문 열기는 자리를 지나 기록을 찾는다');
  assert.deepEqual(await o.act('seen', {readId: missing.readId}, 'solio'), {ok: false, code: 'NOT_FOUND'});
  assert.deepEqual(await o.act('hide', {contestId: 'aaaaaaaaaaaaaaaa'}, 'solio'), {ok: false, code: 'NOT_ALLOWED'});
  assert.deepEqual(await o.act('scan', {}, 'solio'), {ok: false, code: 'NOT_ALLOWED'});
  // 경쟁사 · 시장 수요 · 오픈소스의 원문 열기(12-16 후속)도 자리를 지나 그 기능이 번호를 본다. 그 밖의 동작과 홈페이지 제작은 막는다
  assert.deepEqual(await o.act('open', {}, 'solio', 'competitors'), {ok: false, code: 'VALUE'});
  assert.deepEqual(await o.act('open', {}, 'solio', 'market-demand'), {ok: false, code: 'VALUE'});
  assert.deepEqual(await o.act('open', {}, 'solio', 'oss'), {ok: false, code: 'VALUE'});
  assert.deepEqual(await o.act('seen', {}, 'solio', 'market-demand'), {ok: false, code: 'NOT_ALLOWED'});
  assert.deepEqual(await o.act('read', {requestId: '11111111-2222-4333-8444-555555555555'}, 'solio', 'competitors'), {ok: false, code: 'NOT_ALLOWED'});
  assert.deepEqual(await o.act('source-open', {id: 'aaaaaaaaaaaa'}, 'solio', 'homepage'), {ok: false, code: 'NOT_ALLOWED'});
  assert.equal(o.opened.length, 0);
});

test('다리: 공모전 open은 번호 둘만 건너가고, 주소나 다른 칸은 건너가지 않는다', async () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.cjs'), 'utf8');
  const exposed = [], calls = [];
  const ipcRenderer = {invoke: async (...a) => { calls.push(a); return {ok: true}; }, send: () => {}, on: () => {}, removeListener: () => {}};
  vm.runInNewContext(source, {require: () => ({contextBridge: {exposeInMainWorld: (name, value) => exposed.push([name, value])}, ipcRenderer, webUtils: {getPathForFile: () => ''}}), process: {argv: []}});
  const {office} = exposed[0][1];
  calls.length = 0;
  const readId = '20261204T000000Z-00000000-0000-4000-8000-000000000001', contestId = 'aaaaaaaaaaaaaaaa';
  await office.featureAction('contests', 'solio', 'open', {readId, contestId});
  await office.featureAction('contests', 'plan01', 'open', {readId, contestId});
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['synk:office-feature-action', 'contests', 'solio', 'open', {readId, contestId}],
    ['synk:office-feature-action', 'contests', 'plan01', 'open', {readId, contestId}]]);
  for (const args of [{readId, contestId, url: DETAIL}, {readId}, {contestId}, {readId: '../x', contestId}, {readId, contestId: 'ZZ'}, {url: DETAIL}, null, 'x']) {
    const r = await office.featureAction('contests', 'solio', 'open', args);
    assert.deepEqual(JSON.parse(JSON.stringify(r)), {ok: false, code: 'VALUE'}, JSON.stringify(args));
  }
  assert.equal(calls.length, 2);
});
