'use strict';
// 경쟁사, 시장 수요, 오픈소스, 홈페이지 제작의 원문 열기(12-16, desktop/src/notice-link.cjs를 함께 쓴다).
// 화면은 번호만 보내고, 본체가 지금 목록과 기록에서 주소를 다시 꺼내 그 기능이 주소를 얻은 곳의 도메인일 때만 기본 브라우저로 넘긴다.
// 앱 창의 링크 규칙(externalDestination)은 그대로다. 실제 브라우저, 네트워크, 사용자 폴더는 쓰지 않는다. 모두 임시 폴더와 가짜 openExternal이다.
const test = require('node:test');
const {after} = test;
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const {createNoticeOpener} = require('../src/notice-link.cjs');
const {externalDestination} = require('../src/security.cjs');
const {createOfficeFeatures, createFeatureStore} = require('../src/office-features.cjs');
const {createMarketDemand} = require('../src/office-feature-market-demand.cjs');
const {extractProfile} = require('../src/bizplan-profile-extractor.cjs');

const YUHO = {synk_user_id: 'owner-1234567890', display_name: '유호', sessionGeneration: 1};
const DEPTS = [{id: 'mkt01', name: '마케팅부'}, {id: 'plan01', name: '기획부'}, {id: 'dev01', name: '개발부'}];
const made = [];
after(() => { for (const dir of made) fs.rmSync(dir, {recursive: true, force: true, maxRetries: 5}); });

function fixture({openExternal = async () => {}, withOpener = true} = {}) {
  const userData = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'source-open-'));
  made.push(userData);
  const opened = [], given = [];
  const opener = createNoticeOpener({openExternal: async url => { opened.push(url); return openExternal(url); }});
  const f = createOfficeFeatures({userData, now: () => Date.UTC(2026, 11, 4), departments: async () => DEPTS,
    tasks: {featureRows: async () => ({ok: true, tasks: []}), submitFeature: (_a, spec) => ({ok: true, id: spec.id})},
    openNotice: withOpener ? (url, sources) => { given.push(sources); return opener(url, sources); } : null});
  const act = (feature, dept, action, args) => f.act(YUHO, {feature, departmentId: dept, action, args});
  const dir = (feature, dept) => createFeatureStore(userData).dir(YUHO.synk_user_id, feature, dept);
  const put = (file, value) => { fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  return {userData, f, act, opened, given, dir, put};
}

/* ── 경쟁사: 손님이 등록한 가게 페이지의 사이트만 연다. 읽기 기록에서 나온 주소로 허락을 넓히지 않는다 ── */
const REF = '20261204T010000Z-00000000-0000-4000-8000-0000000000a1';
const LIST = {v: 1, weekly: {on: false, day: 1, hour: 9, since: 0},
  own: {name: '우리 가게', pages: [{id: 'op1', url: 'https://our-shop.example.kr/item', kind: 'product', label: '우리 상품'}]},
  rivals: [{id: 'r1', name: '꽃집A', pages: [
    {id: 'p1', url: 'https://shop-a.example.kr/item/1', kind: 'product', label: '장미'},
    {id: 'p2', url: 'http://shop-b.example.kr/notice', kind: 'posts', label: '공지'},
    {id: 'p3', url: 'https://moved.example.kr/item', kind: 'product', label: '튤립'}]}]};
const RESULT = {readAt: '2026-12-04T01:00:00.000Z', counted: true,
  changes: [
    {owner: 'r1', page: 'p1', field: 'price', was: 32000, now: 28000},
    {owner: 'r1', page: 'p2', field: 'posts', count: 1, items: [{title: '연말 할인'}]},
    {owner: 'r1', page: 'p3', field: 'price', was: 1000, now: 900},
    {owner: 'r1', page: 'gone', field: 'price', was: 1, now: 2}],
  pages: [
    {owner: 'r1', page: 'p1', status: 'ok', finalUrl: 'https://www.shop-a.example.kr/item/1?ref=x'},
    {owner: 'r1', page: 'p2', status: 'ok', finalUrl: 'https://shop-b.example.kr/notice'},
    {owner: 'r1', page: 'p3', status: 'ok', finalUrl: 'https://evil.example.com/landing'}]};
function competitors(o, {list = LIST, result = RESULT, dept = 'mkt01'} = {}) {
  const d = o.dir('competitors', dept);
  o.put(path.join(d, 'list.json'), list);
  o.put(path.join(d, 'reads', REF + '.json'), result);
}
const cmp = (o, args, dept = 'mkt01') => o.act('competitors', dept, 'open', args);

test('경쟁사 open: 바뀐 것은 같은 사이트의 마지막 주소를, 다른 사이트로 넘어갔으면 등록한 주소를 연다. 허락은 등록한 가게 사이트뿐이다', async () => {
  const o = fixture();
  competitors(o);
  assert.deepEqual(await cmp(o, {ref: REF, index: 0}), {ok: true});
  assert.deepEqual(await cmp(o, {ref: REF, index: 1}), {ok: true}, 'http로 넣은 가게도 같은 사이트의 https 페이지는 연다');
  assert.deepEqual(await cmp(o, {ref: REF, index: 2}), {ok: true}, '다른 사이트로 넘어갔으면 그 주소가 아니라 등록한 주소를 연다');
  assert.deepEqual(o.opened, ['https://www.shop-a.example.kr/item/1?ref=x', 'https://shop-b.example.kr/notice', 'https://moved.example.kr/item']);
  assert.deepEqual([...o.given[0]].sort(), ['https://moved.example.kr/', 'https://our-shop.example.kr/', 'https://shop-a.example.kr/', 'https://shop-b.example.kr/'],
    '허락은 등록한 가게 사이트뿐이고, 기록에서 나온 주소(evil.example.com)는 들지 않는다');
  // 「전체 가게」의 페이지 열기는 가게와 페이지 번호로 등록한 주소를 연다. http 주소는 열지 않는다
  assert.deepEqual(await cmp(o, {owner: 'own', page: 'op1'}), {ok: true});
  assert.deepEqual(await cmp(o, {owner: 'r1', page: 'p2'}), {ok: false, code: 'OFF_SOURCE'});
  assert.deepEqual(o.opened.slice(3), ['https://our-shop.example.kr/item']);
});

test('경쟁사 open: 칸의 꼴, 지어낸 번호, 목록에서 뺀 페이지, 바꿔 쓴 기록, 깨진 목록, 여는 길 없음, 브라우저 실패를 가른다', async () => {
  const o = fixture();
  competitors(o);
  for (const args of [{ref: '../x', index: 0}, {ref: REF, index: -1}, {ref: REF, index: 100}, {ref: REF, index: '0'}, {ref: REF}, {index: 0},
    {ref: REF, index: 0, url: 'https://evil.example.com/'}, {owner: 'r1'}, {owner: 'r1', page: 'p1', ref: REF}, {url: 'https://shop-a.example.kr/'}, {}, null])
    assert.deepEqual(await cmp(o, args), {ok: false, code: 'VALUE'}, JSON.stringify(args));
  assert.deepEqual(await cmp(o, {ref: REF, index: 3}), {ok: false, code: 'NOT_FOUND'}, '목록에 없는 페이지의 바뀐 것');
  assert.deepEqual(await cmp(o, {ref: REF, index: 9}), {ok: false, code: 'NOT_FOUND'}, '없는 차례');
  assert.deepEqual(await cmp(o, {ref: '20261204T010000Z-00000000-0000-4000-8000-0000000000a9', index: 0}), {ok: false, code: 'NOT_FOUND'}, '없는 읽기');
  assert.deepEqual(await cmp(o, {owner: 'r9', page: 'p1'}), {ok: false, code: 'NOT_FOUND'});
  assert.equal(o.opened.length, 0);
  // 기록의 마지막 주소를 다른 사이트로 바꿔 써도 그 주소는 열지 않고 등록한 주소를 연다
  competitors(o, {result: {...RESULT, pages: [{owner: 'r1', page: 'p1', status: 'ok', finalUrl: 'https://evil.example.com/x'}]}});
  assert.deepEqual(await cmp(o, {ref: REF, index: 0}), {ok: true});
  assert.deepEqual(o.opened, ['https://shop-a.example.kr/item/1']);
  // 목록에서 그 페이지를 빼면 앞서 읽은 바뀐 것도 열지 않는다
  competitors(o, {list: {...LIST, rivals: [{...LIST.rivals[0], pages: LIST.rivals[0].pages.slice(1)}]}});
  assert.deepEqual(await cmp(o, {ref: REF, index: 0}), {ok: false, code: 'NOT_FOUND'});
  // 깨진 목록은 열지 않는다
  o.put(path.join(o.dir('competitors', 'mkt01'), 'list.json'), '{broken');
  assert.equal((await cmp(o, {ref: REF, index: 0})).ok, false);
  assert.equal(o.opened.length, 1);

  const none = fixture({withOpener: false});
  competitors(none);
  assert.deepEqual(await cmp(none, {ref: REF, index: 0}), {ok: false, code: 'NOT_AVAILABLE'});
  const broken = fixture({openExternal: async () => { throw new Error('no browser'); }});
  competitors(broken);
  assert.deepEqual(await cmp(broken, {ref: REF, index: 0}), {ok: false, code: 'OPEN_FAILED'});
});

/* ── 시장 수요: 조사기가 실제로 읽은 세계은행 지표 페이지만 연다 ── */
const WB = code => 'https://data.worldbank.org/indicator/' + code + '?locations=KR';
const reading = (seriesId, kind, year, value, unit, metricId) => ({seriesId, ...(metricId ? {metricId} : {}), kind, year, value, unit});
const statPage = (sourceUrl, observations) => ({country: 'KR', access: 'public', sourceUrl, observations});
const answer = ({country}) => ({country, pages: [
  statPage(WB('SP.POP.TOTL'), [reading('past', 'demand', 2024, 100, 'households', 'buying-households'), reading('buyers', 'demand', 2025, 120, 'households', 'buying-households')]),
  statPage('https://statistics.example/sales', [reading('size', 'marketSize', 2025, 100, 'USD')]),
], estimates: [{seriesId: 'change', kind: 'growthRate', operation: 'growth', inputs: ['past', 'buyers']}]});
async function surveyed(o, dept = 'plan01') {
  const api = createMarketDemand({root: path.join(o.dir('market-demand', dept), 'surveys'), readCountry: async brief => answer(brief), now: () => Date.UTC(2026, 11, 3)});
  const {snapshot} = await api.run({member: YUHO.synk_user_id, current: () => true, profile: extractProfile('업종: 교육 서비스\n대상 고객: 직장인'), selectedCountries: ['한국']});
  const row = id => snapshot.rows.find(r => r.country === 'KR' && r.seriesId === id);
  return {revision: snapshot.revision, row};
}
const mkt = (o, args, dept = 'plan01') => o.act('market-demand', dept, 'open', args);

test('시장 수요 open: 세계은행 지표 페이지만 열고, 다른 곳의 출처는 OFF_SOURCE로 열지 않는다. 산식의 원문도 같은 규칙이다', async () => {
  const o = fixture();
  const {revision, row} = await surveyed(o);
  assert.match(row('buyers').evidence.sourceUrl, /^https:\/\/data\.worldbank\.org\//);
  assert.deepEqual(await mkt(o, {revision, country: 'KR', seriesId: 'buyers'}), {ok: true});
  assert.deepEqual(await mkt(o, {revision, country: 'KR', seriesId: 'size'}), {ok: false, code: 'OFF_SOURCE'}, '세계은행이 아닌 출처');
  const operands = row('change').evidence.calculation.operands;
  assert.equal(operands.length, 2);
  assert.deepEqual(await mkt(o, {revision, country: 'KR', seriesId: 'change', operand: 1}), {ok: true});
  assert.deepEqual(o.opened, [row('buyers').evidence.sourceUrl, operands[1].sourceUrl]);
  assert.deepEqual(o.given[0], ['https://data.worldbank.org/'], '허락은 세계은행 지표 페이지 한 곳뿐이다');
  // 지난 판 번호, 없는 지표, 없는 나라, 없는 산식 차례는 열지 않는다
  assert.deepEqual(await mkt(o, {revision: revision + 1, country: 'KR', seriesId: 'buyers'}), {ok: false, code: 'NOT_FOUND'});
  assert.deepEqual(await mkt(o, {revision, country: 'KR', seriesId: 'nope'}), {ok: false, code: 'NOT_FOUND'});
  assert.deepEqual(await mkt(o, {revision, country: 'JP', seriesId: 'buyers'}), {ok: false, code: 'NOT_FOUND'});
  assert.deepEqual(await mkt(o, {revision, country: 'KR', seriesId: 'change', operand: 5}), {ok: false, code: 'NOT_FOUND'});
  for (const args of [{revision, country: 'KR', seriesId: 'buyers', url: WB('X')}, {revision: 0, country: 'KR', seriesId: 'buyers'}, {revision: '1', country: 'KR', seriesId: 'buyers'},
    {revision, country: 'kr', seriesId: 'buyers'}, {revision, country: 'KR', seriesId: '../x'}, {revision, country: 'KR', seriesId: 'buyers', operand: 100}, {revision, country: 'KR'}, {}, null])
    assert.deepEqual(await mkt(o, args), {ok: false, code: 'VALUE'}, JSON.stringify(args));
  assert.equal(o.opened.length, 2);
  // 조사를 아직 하지 않은 부서
  assert.deepEqual(await mkt(o, {revision: 1, country: 'KR', seriesId: 'buyers'}, 'mkt01'), {ok: false, code: 'NOT_FOUND'});

  const none = fixture({withOpener: false});
  const n = await surveyed(none);
  assert.deepEqual(await mkt(none, {revision: n.revision, country: 'KR', seriesId: 'buyers'}), {ok: false, code: 'NOT_AVAILABLE'});
  const broken = fixture({openExternal: async () => { throw new Error('no browser'); }});
  const b = await surveyed(broken);
  assert.deepEqual(await mkt(broken, {revision: b.revision, country: 'KR', seriesId: 'buyers'}), {ok: false, code: 'OPEN_FAILED'});
});

/* ── 오픈소스: 이 기능이 모으는 GitHub와 허깅페이스 페이지만 연다 ── */
const OSS_READ = '20261204T020000Z-00000000-0000-4000-8000-0000000000b1';
const OSS = {id: OSS_READ, at: 1, status: 'ok', level: 2, fit: [
  {id: 'gh:kaji/ffmpeg-skill', name: 'kaji/ffmpeg-skill', url: 'https://github.com/kaji/ffmpeg-skill'},
  {id: 'hf:space:lab/voice-demo', name: 'lab/voice-demo', url: 'https://huggingface.co/spaces/lab/voice-demo'},
  {id: 'gh:evil/redirect', name: 'evil/redirect', url: 'https://evil.example.com/x'},
  {id: 'gh:plain/http', name: 'plain/http', url: 'http://github.com/plain/http'}]};
const ossOpen = (o, args, dept = 'dev01') => o.act('oss', dept, 'open', args);

test('오픈소스 open: 결과 기록의 카드 주소가 GitHub나 허깅페이스일 때만 열고, 그 밖은 OFF_SOURCE로 열지 않는다', async () => {
  const o = fixture();
  const reads = path.join(o.dir('oss', 'dev01'), 'reads');
  o.put(path.join(reads, OSS_READ + '.json'), OSS);
  assert.deepEqual(await ossOpen(o, {id: OSS_READ, repo: 'gh:kaji/ffmpeg-skill'}), {ok: true});
  assert.deepEqual(await ossOpen(o, {id: OSS_READ, repo: 'hf:space:lab/voice-demo'}), {ok: true});
  assert.deepEqual(await ossOpen(o, {id: OSS_READ, repo: 'gh:evil/redirect'}), {ok: false, code: 'OFF_SOURCE'});
  assert.deepEqual(await ossOpen(o, {id: OSS_READ, repo: 'gh:plain/http'}), {ok: false, code: 'OFF_SOURCE'});
  assert.deepEqual(o.opened, ['https://github.com/kaji/ffmpeg-skill', 'https://huggingface.co/spaces/lab/voice-demo']);
  assert.deepEqual(o.given[0], ['https://github.com/', 'https://huggingface.co/']);
  assert.deepEqual(await ossOpen(o, {id: OSS_READ, repo: 'gh:no/such'}), {ok: false, code: 'NOT_FOUND'});
  assert.deepEqual(await ossOpen(o, {id: '20261204T020000Z-00000000-0000-4000-8000-0000000000b9', repo: 'gh:kaji/ffmpeg-skill'}), {ok: false, code: 'NOT_FOUND'}, '없는 결과');
  for (const args of [{id: OSS_READ, repo: 'gh:kaji/ffmpeg-skill', url: 'https://evil.example.com/'}, {id: '../x', repo: 'gh:kaji/ffmpeg-skill'}, {id: OSS_READ, repo: 'https://github.com/kaji/ffmpeg-skill'},
    {id: OSS_READ}, {repo: 'gh:kaji/ffmpeg-skill'}, {}, null])
    assert.deepEqual(await ossOpen(o, args), {ok: false, code: 'VALUE'}, JSON.stringify(args));
  // 실패한 결과, 번호가 맞지 않는 기록, 깨진 기록은 열지 않는다
  o.put(path.join(reads, OSS_READ + '.json'), {...OSS, status: 'failed'});
  assert.deepEqual(await ossOpen(o, {id: OSS_READ, repo: 'gh:kaji/ffmpeg-skill'}), {ok: false, code: 'NOT_FOUND'});
  o.put(path.join(reads, OSS_READ + '.json'), {...OSS, id: '20261204T020000Z-00000000-0000-4000-8000-0000000000b2'});
  assert.deepEqual(await ossOpen(o, {id: OSS_READ, repo: 'gh:kaji/ffmpeg-skill'}), {ok: false, code: 'NOT_FOUND'});
  o.put(path.join(reads, OSS_READ + '.json'), '{broken');
  assert.deepEqual(await ossOpen(o, {id: OSS_READ, repo: 'gh:kaji/ffmpeg-skill'}), {ok: false, code: 'NOT_FOUND'});
  assert.equal(o.opened.length, 2);

  const none = fixture({withOpener: false});
  none.put(path.join(none.dir('oss', 'dev01'), 'reads', OSS_READ + '.json'), OSS);
  assert.deepEqual(await ossOpen(none, {id: OSS_READ, repo: 'gh:kaji/ffmpeg-skill'}), {ok: false, code: 'NOT_AVAILABLE'});
  const broken = fixture({openExternal: async () => { throw new Error('no browser'); }});
  broken.put(path.join(broken.dir('oss', 'dev01'), 'reads', OSS_READ + '.json'), OSS);
  assert.deepEqual(await ossOpen(broken, {id: OSS_READ, repo: 'gh:kaji/ffmpeg-skill'}), {ok: false, code: 'OPEN_FAILED'});
});

/* ── 솔리오 자리(모은 자료): 경쟁사, 시장 수요, 오픈소스도 같은 규칙으로 그 자리의 기록에서 연다 ── */
test('솔리오 자리: 모은 자료의 경쟁사, 시장 수요, 오픈소스 원문도 그 자리의 기록에서 같은 규칙으로 연다', async () => {
  const o = fixture();
  competitors(o, {dept: 'solio'});
  const {revision} = await surveyed(o, 'solio');
  o.put(path.join(o.dir('oss', 'solio'), 'reads', OSS_READ + '.json'), OSS);
  assert.deepEqual(await cmp(o, {ref: REF, index: 0}, 'solio'), {ok: true});
  assert.deepEqual(await mkt(o, {revision, country: 'KR', seriesId: 'buyers'}, 'solio'), {ok: true});
  assert.deepEqual(await ossOpen(o, {id: OSS_READ, repo: 'gh:kaji/ffmpeg-skill'}, 'solio'), {ok: true});
  assert.deepEqual(await ossOpen(o, {id: OSS_READ, repo: 'gh:evil/redirect'}, 'solio'), {ok: false, code: 'OFF_SOURCE'});
  assert.equal(o.opened.length, 3);
  // 다른 동작은 여전히 막는다
  assert.deepEqual(await o.act('oss', 'solio', 'hide', {repo: 'gh:kaji/ffmpeg-skill'}), {ok: false, code: 'NOT_ALLOWED'});
  assert.deepEqual(await o.act('competitors', 'solio', 'response-draft', {ref: REF, index: 0}), {ok: false, code: 'NOT_ALLOWED'});
});

/* ── 홈페이지 제작: 손님이 등록한 참고 사이트만 그 번호로 연다 ── */
const home = (o, action, args) => o.act('homepage', 'dev01', action, args);

test('홈페이지 제작 source-open: 등록한 참고 사이트를 번호로 열고, 바꿔 쓴 목록과 지어낸 번호는 열지 않는다', async () => {
  const o = fixture();
  const a = await home(o, 'source-add', {url: 'https://linear.app', label: 'Linear'});
  const b = await home(o, 'source-add', {url: 'https://resend.com/', label: 'Resend'});
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.deepEqual(await home(o, 'source-open', {id: a.source.id}), {ok: true});
  assert.deepEqual(o.opened, ['https://linear.app/']);
  assert.deepEqual([...o.given[0]].sort(), ['https://linear.app/', 'https://resend.com/'], '허락은 등록한 참고 사이트뿐이다');
  assert.deepEqual(await home(o, 'source-open', {id: 'ffffffffffff'}), {ok: false, code: 'NOT_FOUND'});
  for (const args of [{id: 'xyz'}, {id: a.source.id, url: 'https://evil.example.com/'}, {url: 'https://linear.app/'}, {}])
    assert.deepEqual(await home(o, 'source-open', args), {ok: false, code: 'VALUE'}, JSON.stringify(args));
  // 목록 파일의 주소를 바꿔 써도 번호와 맞지 않으면 열지 않는다
  const file = path.join(o.dir('homepage', 'dev01'), 'list.json');
  const list = JSON.parse(fs.readFileSync(file, 'utf8'));
  list.sources.find(s => s.id === b.source.id).url = 'https://evil.example.com/';
  fs.writeFileSync(file, JSON.stringify(list));
  assert.notEqual((await home(o, 'source-open', {id: b.source.id})).ok, true);
  assert.deepEqual(o.opened, ['https://linear.app/']);

  const none = fixture({withOpener: false});
  const c = await home(none, 'source-add', {url: 'https://linear.app', label: 'Linear'});
  assert.deepEqual(await home(none, 'source-open', {id: c.source.id}), {ok: false, code: 'NOT_AVAILABLE'});
  const broken = fixture({openExternal: async () => { throw new Error('no browser'); }});
  const d = await home(broken, 'source-add', {url: 'https://linear.app', label: 'Linear'});
  assert.deepEqual(await home(broken, 'source-open', {id: d.source.id}), {ok: false, code: 'OPEN_FAILED'});
});

/* ── 앱 창의 링크 규칙과 다리 ── */
test('앱 창의 링크 규칙은 그대로다: 원문 주소들은 창에서 열리지 않는다', () => {
  const entry = 'synk-desktop://platform/index.html';
  for (const url of ['https://shop-a.example.kr/item/1', WB('SP.POP.TOTL'), 'https://github.com/kaji/ffmpeg-skill', 'https://huggingface.co/spaces/lab/voice-demo', 'https://linear.app/'])
    for (const mode of ['release', 'development']) assert.equal(externalDestination(url, entry, 'platform', mode), null, url + ' ' + mode);
});

test('다리: 원문 열기는 번호만 건너가고, 주소나 다른 칸은 건너가지 않는다', async () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.cjs'), 'utf8');
  const exposed = [], calls = [];
  const ipcRenderer = {invoke: async (...a) => { calls.push(a); return {ok: true}; }, send: () => {}, on: () => {}, removeListener: () => {}};
  vm.runInNewContext(source, {require: () => ({contextBridge: {exposeInMainWorld: (name, value) => exposed.push([name, value])}, ipcRenderer, webUtils: {getPathForFile: () => ''}}), process: {argv: []}});
  const {office} = exposed[0][1];
  calls.length = 0;
  const good = [
    ['competitors', {ref: REF, index: 0}], ['competitors', {owner: 'r1', page: 'p1'}],
    ['market-demand', {revision: 3, country: 'KR', seriesId: 'buyers'}], ['market-demand', {revision: 3, country: 'KR', seriesId: 'change', operand: 1}],
    ['oss', {id: OSS_READ, repo: 'gh:kaji/ffmpeg-skill'}], ['oss', {id: OSS_READ, repo: 'hf:space:lab/voice-demo'}],
  ];
  for (const [feature, args] of good) await office.featureAction(feature, 'solio', 'open', args);
  await office.featureAction('homepage', 'dev01', 'source-open', {id: 'abcdef012345'});
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [...good.map(([feature, args]) => ['synk:office-feature-action', feature, 'solio', 'open', args]),
    ['synk:office-feature-action', 'homepage', 'dev01', 'source-open', {id: 'abcdef012345'}]]);
  const bad = [
    ['competitors', 'open', {ref: REF, index: 0, url: 'https://evil.example.com/'}], ['competitors', 'open', {owner: 'r1', page: 'p1', ref: REF}],
    ['competitors', 'open', {ref: '../x', index: 0}], ['competitors', 'open', {url: 'https://evil.example.com/'}], ['competitors', 'open', {owner: 'r1'}],
    ['market-demand', 'open', {revision: 3, country: 'KR', seriesId: 'buyers', url: WB('X')}], ['market-demand', 'open', {revision: 0, country: 'KR', seriesId: 'buyers'}],
    ['market-demand', 'open', {revision: 3, country: 'kr', seriesId: 'buyers'}], ['market-demand', 'open', {revision: 3, country: 'KR', seriesId: 'buyers', operand: 100}],
    ['oss', 'open', {id: OSS_READ, repo: 'gh:kaji/ffmpeg-skill', url: 'https://evil.example.com/'}], ['oss', 'open', {id: OSS_READ, repo: 'https://github.com/kaji/ffmpeg-skill'}],
    ['oss', 'open', {id: '../x', repo: 'gh:kaji/ffmpeg-skill'}], ['oss', 'open', {url: 'https://github.com/'}],
    ['homepage', 'source-open', {id: 'abcdef012345', url: 'https://evil.example.com/'}], ['homepage', 'source-open', {url: 'https://linear.app/'}], ['homepage', 'source-open', {id: 'xyz'}],
  ];
  for (const [feature, action, args] of [...bad, ...['competitors', 'market-demand', 'oss'].map(f => [f, 'open', null]), ...['competitors', 'oss'].map(f => [f, 'open', 'x'])]) {
    const r = await office.featureAction(feature, 'solio', action, args);
    assert.deepEqual(JSON.parse(JSON.stringify(r)), {ok: false, code: 'VALUE'}, feature + ' ' + JSON.stringify(args));
  }
  assert.equal(calls.length, good.length + 1, '막힌 칸은 본체로 건너가지 않는다');
});

/* ── 카본 A2 · A3(12-16): 경쟁사의 마지막 주소 고르기와 www 짝 ── */
test('경쟁사 open: www로 등록한 가게가 루트 주소로 넘어가도 열고, 마지막 주소에 포트가 붙었으면 등록한 주소를 연다', async () => {
  const o = fixture();
  const list = {...LIST, rivals: [{id: 'r1', name: '꽃집A', pages: [
    {id: 'p1', url: 'https://www.shop-a.example.kr/item/1', kind: 'product', label: '장미'},
    {id: 'p3', url: 'https://moved.example.kr/item', kind: 'product', label: '튤립'}]}]};
  const result = {...RESULT,
    changes: [{owner: 'r1', page: 'p1', field: 'price', was: 32000, now: 28000}, {owner: 'r1', page: 'p3', field: 'price', was: 1000, now: 900}],
    pages: [{owner: 'r1', page: 'p1', status: 'ok', finalUrl: 'https://shop-a.example.kr/item/1'},
      {owner: 'r1', page: 'p3', status: 'ok', finalUrl: 'https://moved.example.kr:8443/item'}]};
  competitors(o, {list, result});
  assert.deepEqual(await cmp(o, {ref: REF, index: 0}), {ok: true}, 'notice-link.cjs는 출처에도 www.를 떼어 www 등록과 루트 주소를 같은 곳으로 본다');
  assert.deepEqual(await cmp(o, {ref: REF, index: 1}), {ok: true}, '포트가 붙은 마지막 주소 대신 등록한 주소를 연다');
  assert.deepEqual(o.opened, ['https://shop-a.example.kr/item/1', 'https://moved.example.kr/item']);
});

test('화면의 원문 단추 판정(renderer/source-link-model.mjs)은 본체 notice-link.cjs와 같은 주소에 같은 답을 낸다', async () => {
  const {linkOpenable} = await import('../renderer/source-link-model.mjs');
  const {OSS_OPEN_HOSTS} = await import('../renderer/office-oss-model.mjs');
  const {MARKET_OPEN_HOSTS} = await import('../renderer/office-market-demand-model.mjs');
  const {noticeLink} = require('../src/notice-link.cjs');
  const {PAGE_ORIGIN} = require('../src/office-market-demand-reader.cjs');
  const urls = ['https://shop.example.kr/a', 'https://SHOP.Example.KR./a?b=1#c', 'https://shop.example.kr:443/a', 'https://shop.example.kr:80/a', 'https://shop.example.kr:8443/a',
    'https://u@shop.example.kr/a', 'https://u:p@shop.example.kr/a', 'http://shop.example.kr/a', 'https://1.2.3.4/a', 'https://0x7f.1/a', 'https://[::1]/a',
    'https://[::ffff:1.2.3.4]/', 'https://shop/a', 'https://localhost/', 'https://shop.example.kr/a\u200b', 'https://shop.example.kr/a b', 'https://shop.example.kr/\u00a0',
    'https://www.github.com/kaji/ffmpeg-skill', 'https://github.com/kaji/ffmpeg-skill', 'https://gist.github.com/x', 'https://github.com.evil.example/x',
    'https://huggingface.co/spaces/lab/voice-demo', 'https://data.worldbank.org/indicator/SP.POP.TOTL?locations=KR', 'https://www.data.worldbank.org/x',
    'https://worldbank.org/x', 'https://data.worldbank.org:8443/x', '', 'nope', 'javascript:alert(1)', 'file:///C:/x', 'https://' + 'a'.repeat(2050) + '.kr/'];
  for (const u of urls) {
    const at = JSON.stringify(u.slice(0, 80));
    assert.equal(linkOpenable(u), noticeLink(u, [u]) !== null, `꼴 ${at}`);
    assert.equal(linkOpenable(u, OSS_OPEN_HOSTS), noticeLink(u, ['https://github.com/', 'https://huggingface.co/']) !== null, `오픈소스 ${at}`);
    assert.equal(linkOpenable(u, MARKET_OPEN_HOSTS), noticeLink(u, [PAGE_ORIGIN + '/']) !== null, `시장 수요 ${at}`);
  }
  assert.deepEqual([...MARKET_OPEN_HOSTS], [new URL(PAGE_ORIGIN).hostname], '시장 수요 단추의 도메인은 조사기가 읽는 곳과 같다');
});
