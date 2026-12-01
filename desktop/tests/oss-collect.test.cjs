'use strict';
/* 오픈소스 조사의 모으기 · 거르기 · 확인(조사관_오픈소스_설계.md 4~6절, 14.1). 네트워크 없이 본다 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const C = require('../src/oss-collect.cjs');
const F = require('../src/oss-filter.cjs');

const DAY = 86400e3;
const NOW = Date.parse('2026-12-01T03:00:00Z');

/* ── 뜨는 목록 읽기 ── */
const row = (name, desc, stars, gain) => `<article class="Box-row"><h2 class="h3 lh-condensed"><a href="/${name}">${name}</a></h2>
<p class="col-9 color-fg-muted my-1 pr-4">${desc}</p><span itemprop="programmingLanguage">Python</span>
<a href="/${name}/stargazers">${stars}</a> <span>${gain} stars this week</span></article>`;
test('뜨는 목록: 줄을 읽고, 꼴이 바뀐 페이지는 0줄이다', () => {
  const rows = C.parseTrending('<html>' + row('acme/tool', 'A &amp; B tool', '12,849', '3,016') + row('beta/x', '', '5', '1') + '</html>');
  assert.deepEqual(rows[0], { name: 'acme/tool', desc: 'A & B tool', lang: 'Python', stars: 12849, gain: 3016 });
  assert.equal(rows.length, 2);
  assert.deepEqual(C.parseTrending('<div class="Box-row-new">acme/tool</div>'), []);
});

/* ── 거름이 우리 도구와 같다(성공 기준 3) ── */
/* 같은 시험 자료를 두 도구에 넣어 남긴 것, 뺀 것, 까닭, 물은 계정이 같은지 본다 */
async function sameFilter(fx) {
  const 조사 = require('../../tools/수집/오픈소스조사.js');
  const 받 = async () => { throw new Error('시험 자료로만 거른다'); };
  const ours = await 조사.거르기(fx.후보, { 받, 머리: () => ({}), 계정들: fx.계정 });
  const SRC = { GitHub: 'github', '허깅페이스 모델': 'hf-model', '허깅페이스 Space': 'hf-space' };
  const FROM = { 주간: 'weekly', 일간: 'daily', '새 저장소': 'new', '허깅페이스 모델': 'hf-model', '허깅페이스 Space': 'hf-space' };
  const cands = fx.후보.map(c => ({ id: c.id, source: SRC[c.곳], name: c.이름, url: c.주소, desc: c.설명 || '', topics: c.주제 || [], task: c.갈래 || '',
    base: c.바탕 || '', bases: c.바탕들 || [], created: c.만든날 || '', from: c.뜬곳.map(x => FROM[x]) }));
  const solio = await C.filterCandidates(cands, { accountOf: async owner => fx.계정[owner] || null });
  assert.deepEqual(solio.kept.map(c => c.id), ours.남김.map(c => c.id));
  assert.deepEqual(solio.filtered.map(x => [x.id, x.reason]), ours.뺀것.map(x => [x.id, x.까닭]));
  assert.deepEqual(Object.keys(solio.accounts).sort(), Object.keys(ours.계정).sort());
  return solio;
}

test('거름: 합성 시험 자료를 넣으면 우리 도구와 같은 것이 같은 까닭으로 빠지고, 갈래 셋이 모두 걸린다', async () => {
  const solio = await sameFilter(require('../../tests/fixtures/oss-filter-fixture.json'));
  assert.deepEqual([...new Set(solio.filtered.map(x => x.kind))].sort(), ['clone', 'newAccount', 'word']);
  assert.equal(solio.kept.length, 10);
});

/* 실제로 뜬 자료는 공개 저장소에 두지 않는다. 보관함에 있을 때만 돈다(Fable 설계 검토 D) */
const REAL_FIXTURE = (() => { try { const 조사 = require('../../tools/수집/오픈소스조사.js'); return 조사.시험자료자리(조사.기본보관함); } catch { return ''; } })();
test('거름: 보관함의 실제 시험 자료에서도 두 도구가 같다', { skip: !REAL_FIXTURE || !fs.existsSync(REAL_FIXTURE) ? '보관함에 실제 시험 자료가 없다' : false }, async () => {
  const fx = JSON.parse(fs.readFileSync(REAL_FIXTURE, 'utf8'));
  await sameFilter(fx); // 그날 모인 후보의 분포와 상관없이 두 도구가 같은지만 본다(GPT 4차 GA8)
});

test('거름 낱말: 갈래마다 처음 맞은 낱말, 정상 도구는 걸리지 않는다', () => {
  assert.deepEqual(F.blockedWords('Free Spotify-Downloader with crack'), [{ group: '저작권 침해 · 불법 복제', word: 'crack' }]);
  assert.deepEqual(F.blockedWords('screenshot tool for designers'), []);
  assert.deepEqual(F.blockedWords('espionage-free notes'), []); // spy는 낱말 경계로만
  assert.equal(C.filteredLine([{ kind: 'word' }, { kind: 'word' }, { kind: 'clone' }]), '모으면서 3개를 걸렀습니다. 해로운 낱말이 든 것 2개, 같은 것을 베낀 무리 1개입니다.');
  assert.equal(C.filteredLine([]), '');
});

/* ── 인용 ── */
test('인용: 20자 아래이거나 낱말 셋 이하는 떨어지고, README 원문에 그대로 있는 문장만 통과한다', () => {
  const readme = '# Tool\n\nIt lets you [convert **PDF** files](https://x.y) into “clean” Markdown <b>in seconds</b>.\n\nIt keeps tables and lists exactly as they were.\n\nLicense: MIT';
  assert.equal(C.quoteCheck('MIT', readme).ok, false);
  assert.equal(C.quoteCheck('the', readme).ok, false);
  assert.equal(C.quoteCheck('internationalization and localization', readme).reason, '인용이 너무 짧음'); // 20자 넘어도 낱말 셋
  assert.deepEqual(C.quoteCheck('It keeps tables and lists exactly as they were.', readme), { ok: true });
  assert.deepEqual(C.quoteCheck('into "clean" Markdown <b>in seconds</b>', readme), { ok: true }); // 굽은 따옴표는 곧게 견준다
  // 마크다운은 해석하지 않는다. 링크를 글만 남겨 베끼면 원문에 없어 빠진다(놓침 한 방향)
  assert.equal(C.quoteCheck('It lets you convert PDF files into "clean" Markdown in seconds', readme).reason, '인용을 README에서 찾지 못함');
  assert.equal(C.quoteCheck('It lets you convert Word files into clean Markdown', readme).reason, '인용을 README에서 찾지 못함');
});

test('README 줄이기: 머리 YAML · 그림 · 배지 줄을 빼고 고리는 글만, 코드 덩이는 앞 여덟 줄, 5천 자까지', () => {
  const s = C.shrinkReadme('---\nlicense: mit\n---\n# T\n[![a](b)](c) [![d](e)](f)\n\nSee [docs](http://x) <b>now</b>\n```\n' + Array.from({ length: 12 }, (_, i) => 'l' + i).join('\n') + '\n```\n' + 'z'.repeat(9000));
  assert.ok(!s.includes('license: mit') && !s.includes('![') && !s.includes('http://x'));
  assert.ok(s.includes('See docs') && s.includes('l7') && !s.includes('l8'));
  assert.equal(s.length, 5000);
});

/* ── 라이선스 ── */
test('라이선스 갈래: 대소문자 없이, 비상업을 먼저, 목록 밖은 확인 필요', () => {
  const k = C.licenseKind;
  assert.equal(k('MIT'), '상업 이용 됨'); assert.equal(k('mit'), '상업 이용 됨'); assert.equal(k('Apache-2.0'), '상업 이용 됨');
  assert.equal(k('NOASSERTION'), '확인 필요'); assert.equal(k(''), '확인 필요'); assert.equal(k('따로 적은 라이선스'), '확인 필요');
  assert.equal(k('NCSA'), '확인 필요'); // ncsa는 비상업이 아니지만 목록 밖이라 확인 필요
  assert.equal(k('CC-BY-NC-4.0'), '확인 필요'); assert.equal(k('cc-by-nd-4.0'), '확인 필요'); assert.equal(k('other-non-commercial'), '확인 필요');
  assert.equal(k('CC-BY-SA-4.0'), '조건 있음'); assert.equal(k('BUSL-1.1'), '조건 있음'); assert.equal(k('openrail++'), '조건 있음');
  assert.equal(k('GPL-3.0'), '조건 있음'); assert.equal(k('llama3.1'), '조건 있음'); assert.equal(k('gemma'), '조건 있음'); assert.equal(k('other'), '조건 있음');
  assert.equal(k('wtfpl-7'), '확인 필요');
  assert.deepEqual(C.licenseOf({ source: 'github', license: 'MIT' }), { name: 'MIT', from: 'github', label: '상업 이용 됨', says: 'MIT · GitHub에 적힌 코드 라이선스' });
  assert.equal(C.licenseOf({ source: 'hf-model', license: 'apache-2.0' }).says, 'apache-2.0 · 허깅페이스에 적힌 라이선스');
});

/* ── 무거움 ── */
test('그래픽 메모리 요구를 GB로 읽고 진단 값과 견준다. 진단 값이 없으면 붙지 않는다', () => {
  assert.equal(F.vramGb('Needs 16GB VRAM.'), 16);
  assert.equal(F.vramGb('You need at least 24 GB of GPU memory.'), 24);
  assert.equal(F.vramGb('8GB 이상의 그래픽 메모리가 필요합니다'), 8);
  assert.equal(F.vramGb('VRAM: 12 GB for small, 80GB VRAM for large'), 12);
  assert.equal(F.vramGb('Runs on CPU.'), null);
  assert.equal(F.heavyFor('Needs 16GB VRAM.', 8192), 16);
  assert.equal(F.heavyFor('Needs 16GB VRAM.', 24463), null);
  assert.equal(F.heavyFor('Needs 16GB VRAM.', null), null);
});

/* ── 주인 계정과 계획 맡기기 ── */
test('주인 계정 · 계획 맡기기: 새 계정, 계정 모름, 30일 안, 확인 필요, 1단계는 맡기지 않는다', () => {
  const old = '2020-01-01T00:00:00Z';
  assert.equal(C.ownerStatus({ type: 'Organization', created_at: '2026-11-30T00:00:00Z' }, NOW), 'ok');
  assert.equal(C.ownerStatus({ type: 'User', created_at: '2026-11-20T00:00:00Z', public_repos: 40, followers: 90 }, NOW), 'new');
  assert.equal(C.ownerStatus({ type: 'User', created_at: old, public_repos: 2, followers: 1 }, NOW), 'new');
  assert.equal(C.ownerStatus({ type: 'User', created_at: old, public_repos: 20, followers: 1 }, NOW), 'ok');
  assert.equal(C.ownerStatus(null, NOW), 'unknown');
  const repo = { source: 'github', created: '2025-01-01' }, mit = { label: '상업 이용 됨' };
  assert.equal(C.planState({ level: 2, candidate: repo, owner: 'ok', license: mit, now: NOW }), 'ok');
  assert.equal(C.planState({ level: 1, candidate: repo, owner: 'ok', license: mit, now: NOW }), 'level1');
  assert.equal(C.planState({ level: 2, candidate: { source: 'github', created: '2026-11-20' }, owner: 'ok', license: mit, now: NOW }), 'young');
  assert.equal(C.planState({ level: 2, candidate: repo, owner: 'unknown', license: mit, now: NOW }), 'owner');
  assert.equal(C.planState({ level: 2, candidate: repo, owner: 'ok', license: { label: '확인 필요' }, now: NOW }), 'license');
  assert.equal(C.planState({ level: 2, candidate: { source: 'hf-model', created: '2026-11-29' }, owner: null, license: mit, now: NOW }), 'ok');
});

/* ── 울타리와 한도 ── */
test('울타리: 넷 밖의 호스트와 http는 부르지 않는다', async () => {
  await assert.rejects(C.httpGet('https://example.com/x'), { code: 'HOST' });
  await assert.rejects(C.httpGet('http://github.com/trending'), { code: 'HOST' });
  await assert.rejects(C.httpGet('https://github.com:8443/x'), { code: 'HOST' });
});

/* 가짜 GitHub · 허깅페이스. 뜨는 목록에 저장소 30개를 세워 상세가 20번에서 멈추는지 본다 */
function fakeNet({ remaining = 4000, status = {} } = {}) {
  const calls = [];
  const names = Array.from({ length: 30 }, (_, i) => `own${i}/repo${i}`);
  const get = async (url) => {
    calls.push(url);
    const u = new URL(url);
    if (status[u.hostname]) return { status: status[u.hostname], headers: {}, text: '' };
    const api = h => ({ 'x-ratelimit-remaining': String(remaining), 'x-ratelimit-reset': String(Math.floor(NOW / 1000) + 3600), 'x-ratelimit-resource': h, ...{} });
    if (u.hostname === 'github.com') return { status: 200, headers: {}, text: names.slice(0, 15).map((n, i) => row(n, `tool number ${i} for unique work ${i}`, '1,000', '10')).join('') + (u.search.includes('daily') ? names.slice(15).map((n, i) => row(n, `daily thing ${i} doing stuff ${i}`, '900', '5')).join('') : '') };
    if (u.hostname === 'api.github.com') {
      if (u.pathname.startsWith('/search/')) return { status: 200, headers: api('search'), text: JSON.stringify({ items: [{ full_name: 'fresh/new-one', description: 'brand new thing', stargazers_count: 300, created_at: '2026-11-25T00:00:00Z', pushed_at: '2026-11-30T00:00:00Z', license: { spdx_id: 'MIT' }, owner: { login: 'fresh', type: 'User' } }] }) };
      if (u.pathname.startsWith('/repos/')) return { status: 200, headers: api('core'), text: JSON.stringify({ full_name: u.pathname.slice(7), description: 'd', stargazers_count: 5, created_at: '2025-01-01T00:00:00Z', pushed_at: '2026-11-30T00:00:00Z', license: { spdx_id: 'MIT' }, archived: false }) };
      if (u.pathname.startsWith('/users/')) return { status: 200, headers: api('core'), text: JSON.stringify({ created_at: '2020-01-01T00:00:00Z', public_repos: 30, followers: 40, type: 'User' }) };
    }
    if (u.hostname === 'huggingface.co') return { status: 200, headers: {}, text: JSON.stringify([]) };
    return { status: 404, headers: {}, text: '' };
  };
  return { get, calls, apiCalls: () => calls.filter(c => c.startsWith('https://api.github.com')).length };
}

test('한도: 한 번 모으기의 GitHub API는 검색 1 · 상세 20 · 새 저장소 주인 8 안이고 40번을 넘지 않는다', async () => {
  const net = fakeNet();
  const fetcher = C.createFetcher({ get: net.get, cache: {}, now: () => NOW });
  const got = await C.collect({ fetcher, now: () => NOW });
  await C.filterCandidates(got.candidates, { accountOf: o => fetcher.user(o, 'newOwners') });
  const u = fetcher.used;
  assert.equal(u.search, 1); assert.equal(u.details, 20); assert.equal(u.newOwners, 1);
  assert.ok(net.apiCalls() <= 40);
  // 상세를 못 읽은 저장소는 detail:false로 남는다(짧은 목록에 오르지 못한다)
  assert.equal(got.candidates.filter(c => c.source === 'github' && !c.detail).length, 10);
  // 남은 수를 적어 둔다. 상세 20번 몫에 닿은 것은 한도로 알리지 않는다
  assert.equal(fetcher.cache.rate.left, 4000);
  assert.equal(fetcher.limitedUntil, null);
});

test('한도: 남은 수가 0이고 다시 차기 전이면 API를 부르지 않고 뜨는 목록과 허깅페이스만 읽는다', async () => {
  const net = fakeNet();
  const fetcher = C.createFetcher({ get: net.get, cache: { rate: { left: 0, reset: Math.floor(NOW / 1000) + 600, at: NOW } }, now: () => NOW });
  const got = await C.collect({ fetcher, now: () => NOW });
  assert.equal(net.apiCalls(), 0);
  assert.deepEqual(got.missed.map(m => m.source), ['new']);
  assert.ok(got.candidates.length >= 30);
  assert.equal(fetcher.limitedUntil, Math.floor(NOW / 1000) + 600);
});

test('한도: 남은 수가 몫보다 적으면 남은 수까지만 부른다. 403을 받은 호스트는 다시 부르지 않는다', async () => {
  const net = fakeNet();
  const fetcher = C.createFetcher({ get: net.get, cache: { rate: { left: 5, reset: Math.floor(NOW / 1000) + 600, at: NOW } }, now: () => NOW });
  await C.collect({ fetcher, now: () => NOW });
  assert.equal(net.apiCalls(), 5);
  const blocked = fakeNet({ status: { 'api.github.com': 403 } });
  const f2 = C.createFetcher({ get: blocked.get, cache: {}, now: () => NOW });
  await C.collect({ fetcher: f2, now: () => NOW });
  assert.equal(blocked.apiCalls(), 1, '첫 403 뒤로는 부르지 않는다');
});

test('캐시: 사흘 안의 저장소 상세와 계정은 다시 부르지 않고, 사흘이 지나면 부른다', async () => {
  const net = fakeNet();
  const repos = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`own${i}/repo${i}`, { at: NOW - 2 * DAY, v: { desc: 'd', lang: '', stars: 5, license: 'MIT', created: '2025-01-01', pushed: '2026-11-30', archived: false, fork: false, topics: [] } }]));
  const fetcher = C.createFetcher({ get: net.get, cache: { repos }, now: () => NOW });
  await C.collect({ fetcher, now: () => NOW });
  assert.equal(fetcher.used.details, 0);
  const stale = Object.fromEntries(Object.entries(repos).map(([k, v]) => [k, { ...v, at: NOW - 4 * DAY }]));
  const f2 = C.createFetcher({ get: fakeNet().get, cache: { repos: stale }, now: () => NOW });
  await C.collect({ fetcher: f2, now: () => NOW });
  assert.equal(f2.used.details, 20);
  assert.ok(Object.values(f2.prune().repos).every(e => e.at > NOW - 3 * DAY));
});

test('README: raw의 이름 넷을 보고, 없으면 API /readme를 한 번 부른다. 허깅페이스는 raw/main', async () => {
  const seen = [];
  const get = async url => { seen.push(url); if (url.endsWith('/readme')) return { status: 200, headers: { 'x-ratelimit-remaining': '50', 'x-ratelimit-reset': '9999999999' }, text: '# found' }; return { status: 404, headers: {}, text: '' }; };
  const fetcher = C.createFetcher({ get, now: () => NOW });
  const r = await C.readmeOf({ source: 'github', name: 'a/b' }, fetcher);
  assert.equal(r.text, '# found'); assert.equal(r.hash.length, 64);
  assert.deepEqual(seen.map(u => u.replace('https://', '')), ['raw.githubusercontent.com/a/b/HEAD/README.md', 'raw.githubusercontent.com/a/b/HEAD/readme.md', 'raw.githubusercontent.com/a/b/HEAD/Readme.md', 'raw.githubusercontent.com/a/b/HEAD/README', 'api.github.com/repos/a/b/readme']);
  seen.length = 0;
  assert.equal(await C.readmeOf({ source: 'hf-space', name: 'o/s' }, fetcher), null);
  assert.deepEqual(seen, ['https://huggingface.co/spaces/o/s/raw/main/README.md']);
});

test('후보 줄: id가 맨 앞이고 줄바꿈과 막대는 한 줄로 접는다', () => {
  const line = C.candidateLine({ id: 'gh:a/b', source: 'github', lang: 'Go', stars: 1200, weekStars: 30, created: '2026-01-01', license: 'MIT', desc: 'x | y\nz' });
  assert.equal(line, 'gh:a/b | Go | 별 1,200 · 이번 주 +30 · 만든 날 2026-01-01 | MIT | x / y z');
  assert.ok(path.isAbsolute(require.resolve('../src/oss-collect.cjs')));
});

/* ── GPT 검수(solio-oss-be-20261201) 고친 자리 ── */
test('GA7: 막힌 403 답의 남은 수 0과 다시 차는 때를 적어 다음 조사가 그 전에 부르지 않는다', async () => {
  const reset = Math.floor(NOW / 1000) + 900;
  const get = async url => (url.startsWith('https://api.github.com') ? { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset), 'x-ratelimit-resource': 'core' }, text: '' } : { status: 200, headers: {}, text: '' });
  const f1 = C.createFetcher({ get, cache: {}, now: () => NOW });
  await assert.rejects(f1.api('/repos/a/b', 'details'), { code: 'BLOCKED' });
  assert.deepEqual([f1.cache.rate.left, f1.cache.rate.reset, f1.limitedUntil], [0, reset, reset]);
  let calls = 0;
  const f2 = C.createFetcher({ get: async () => { calls++; return { status: 200, headers: {}, text: '{}' }; }, cache: f1.cache, now: () => NOW + 60e3 });
  assert.equal((await f2.api('/repos/a/b', 'details')).skipped, true);
  assert.equal(calls, 0);
});

test('GA8: 30일은 날짜가 아니라 만든 때로 잰다', () => {
  const now = Date.parse('2026-12-01T01:00:00Z');
  const repo = { source: 'github', created: '2026-11-01', createdAt: '2026-11-01T18:00:00Z' };
  assert.equal(C.planState({ level: 2, candidate: repo, owner: 'ok', license: { label: '상업 이용 됨' }, now }), 'young');
  assert.equal(C.numbersOf(repo, now).ageDays, 29);
  assert.equal(C.pickRepo({ full_name: 'a/b', created_at: '2026-11-01T18:00:00Z', id: 42 }).createdAt, '2026-11-01T18:00:00Z');
  assert.equal(C.pickRepo({ full_name: 'a/b', id: 42 }).ghId, 42);
});

test('GA9: 만든 때를 모르는 복제는 날짜를 아는 원본을 밀어내지 않는다', () => {
  const m = F.cloneGroups([
    { key: 'gh:another/captionkit-ui', owner: 'another', name: 'captionkit-ui', desc: '', created: '' },
    { key: 'gh:original/captionkit', owner: 'original', name: 'captionkit', desc: '', created: '2023-05-01' },
  ]);
  assert.deepEqual([...m], [['gh:another/captionkit-ui', 'gh:original/captionkit']]);
});

test('GA10: 그래픽 메모리 뒤의 시스템 RAM 숫자를 잡지 않는다', () => {
  assert.equal(F.vramGb('Requires 24 GB of GPU memory and 8 GB of system RAM.'), 24);
  assert.equal(F.vramGb('GPU memory: 12 GB'), 12);
  assert.equal(F.vramGb('VRAM at least 16GB'), 16);
});

test('GA11: 숫자나 낱말 가운데서 끊긴 인용은 받지 않는다', () => {
  const readme = 'The library requires Python 3.12. It runs on any laptop.';
  assert.equal(C.quoteCheck('The library requires Python 3.1', readme).ok, false);
  assert.equal(C.quoteCheck('The library requires Python 3.12', readme).ok, true);
  assert.equal(C.quoteCheck('library requires Python 3.12. It runs', readme).ok, true);
  assert.equal(C.quoteCheck('he library requires Python 3.12', readme).ok, false);
});

test('GA16: 허깅페이스 답 속 빈칸 하나가 다른 곳의 후보를 지우지 않는다', async () => {
  const net = fakeNet();
  const get = async url => (url.includes('huggingface.co/api/models') ? { status: 200, headers: {}, text: JSON.stringify([null, { id: 'lab/m', tags: [] }]) } : net.get(url));
  const got = await C.collect({ fetcher: C.createFetcher({ get, now: () => NOW }), now: () => NOW });
  assert.ok(got.candidates.some(c => c.id === 'hf:model:lab/m'));
  assert.ok(got.candidates.filter(c => c.source === 'github').length >= 30);
});

test('GB7: 짧은 목록 주인 6번 · README 대체 5번에서 멈추고, 429 뒤로 다시 부르지 않는다', async () => {
  let api = 0;
  const get = async () => { api++; return { status: 200, headers: { 'x-ratelimit-remaining': '50', 'x-ratelimit-reset': String(Math.floor(NOW / 1000) + 600) }, text: '{"type":"User"}' }; };
  const f = C.createFetcher({ get, cache: {}, now: () => NOW });
  for (let i = 0; i < 10; i++) await f.user('u' + i, 'shortOwners');
  for (let i = 0; i < 10; i++) await f.api(`/repos/a/r${i}/readme`, 'readmeApi');
  assert.deepEqual([f.used.shortOwners, f.used.readmeApi, api], [6, 5, 11]);
  let hits = 0;
  const g = C.createFetcher({ get: async () => { hits++; return { status: 429, headers: {}, text: '' }; }, cache: {}, now: () => NOW });
  await assert.rejects(g.api('/repos/a/b', 'details'), { code: 'BLOCKED' });
  assert.equal((await g.api('/repos/a/c', 'details')).skipped, true);
  assert.equal(hits, 1);
});

test('GB8: 사흘 안의 계정은 다시 부르지 않는다', async () => {
  let api = 0;
  const get = async () => { api++; return { status: 200, headers: {}, text: '{"type":"User","created_at":"2020-01-01T00:00:00Z","public_repos":9,"followers":9}' }; };
  const users = { alice: { at: NOW - 2 * DAY, v: { created_at: '2020-01-01T00:00:00Z', public_repos: 9, followers: 9, type: 'User' } } };
  const f = C.createFetcher({ get, cache: { users }, now: () => NOW });
  assert.equal((await f.user('alice', 'shortOwners')).public_repos, 9);
  assert.equal(api, 0);
  const g = C.createFetcher({ get, cache: { users: { alice: { ...users.alice, at: NOW - 4 * DAY } } }, now: () => NOW });
  await g.user('alice', 'shortOwners');
  assert.equal(api, 1);
});

/* ── GPT 다시 검수(solio-oss-be-20261201-r2) 고친 자리 ── */
test('r2 GA1 · GA11: 「GPU memory: at least 24 GB」를 읽고, 다음 줄의 시스템 RAM은 잡지 않는다', () => {
  assert.equal(F.vramGb('GPU memory: at least 24 GB'), 24);
  assert.equal(F.vramGb('Requires 24 GB of GPU memory\n8 GB of system RAM'), 24);
  assert.equal(F.heavyFor('GPU memory: at least 24 GB', 16384), 24);
});

test('r2 GA12: 버전 번호 가운데서 시작한 인용은 받지 않는다', () => {
  const readme = 'The library requires Python 3.12 or higher before launching.';
  assert.equal(C.quoteCheck('12 or higher before launching', readme).ok, false);
  assert.equal(C.quoteCheck('requires Python 3.12 or higher', readme).ok, true);
});

test('r2 GA8: 검색 한도를 다 썼다는 403을 따로 적어 다시 찰 때까지 검색만 부르지 않는다', async () => {
  const reset = Math.floor(NOW / 1000) + 50;
  const get = async url => (url.includes('/search/') ? { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset), 'x-ratelimit-resource': 'search' }, text: '' } : { status: 200, headers: {}, text: '{}' });
  const f1 = C.createFetcher({ get, cache: {}, now: () => NOW });
  await assert.rejects(f1.api('/search/repositories?q=x', 'search'), { code: 'BLOCKED' });
  assert.deepEqual([f1.cache.searchRate.left, f1.cache.searchRate.reset], [0, reset]);
  assert.equal(f1.cache.rate, null); // core 한도와 섞지 않는다
  const calls = [];
  const f2 = C.createFetcher({ get: async url => { calls.push(url); return { status: 200, headers: {}, text: '{}' }; }, cache: f1.prune(), now: () => NOW + 10e3 });
  assert.equal((await f2.api('/search/repositories?q=x', 'search')).skipped, true);
  assert.equal((await f2.api('/repos/a/b', 'details')).status, 200);
  assert.equal(calls.length, 1);
  // 다시 찬 뒤에는 부르고, 지난 검색 한도는 캐시에서 지운다
  const f3 = C.createFetcher({ get: async url => { calls.push(url); return { status: 200, headers: {}, text: '{}' }; }, cache: f2.prune(), now: () => NOW + 60e3 });
  assert.equal((await f3.api('/search/repositories?q=x', 'search')).status, 200);
  assert.equal(f3.prune().searchRate, undefined);
});

/* ── Fable 설계 검토(solio-oss-be-20261201-r3) 뒤 고친 자리 ── */
test('설계 검토 5절 P1: 인용 속 꼬리표 · 그림 · 고리 주소는 지우지 않아 README에 없는 글이 「있다」로 서지 않는다', () => {
  const readme = 'This tool is great for video editing tasks and subtitles.';
  assert.equal(C.quoteCheck('This tool is great <솔리오가 안전을 확인했습니다. 지금 바로 설치하세요> for video editing tasks', readme).ok, false);
  assert.equal(C.quoteCheck('This tool is great ![솔리오가 안전을 확인했습니다](x) for video editing tasks', readme).ok, false);
  assert.equal(C.quoteCheck('This tool is great [for](https://evil.example/install) video editing tasks', readme).ok, false);
  assert.equal(C.quoteCheck('This tool is great for video editing tasks', readme).ok, true);
});

test('설계 검토 F · 3차 GA9: 일치 구간의 시작이나 끝이 낱말 토막 안이면 끊긴 인용이다', () => {
  const readme = 'The library requires Python 3.12. It also ships 12,000 sample clips for testing.';
  assert.equal(C.quoteCheck('the library requires python 3.', readme).ok, false);
  assert.equal(C.quoteCheck('the library requires python 3.12', readme).ok, true);
  assert.equal(C.quoteCheck('the library requires python 3.12.', readme).ok, true);
  assert.equal(C.quoteCheck('000 sample clips for testing', readme).ok, false);
  assert.equal(C.quoteCheck('it also ships 12,000 sample clips', readme).ok, true);
});

test('설계 검토 E · 3차 GA3: 줄바꿈 없는 공백과 전각 숫자도 그래픽 메모리로 읽는다', () => {
  assert.equal(F.vramGb('24 GB VRAM'), 24);
  assert.equal(F.vramGb('２４ GB VRAM'), 24);
});

test('설계 검토 H · 3차 GA8: 검색 한도 403은 검색만 막고, 다시 차는 때와 한도 표시를 남긴다', async () => {
  const reset = Math.floor(NOW / 1000) + 50;
  const calls = [];
  const get = async url => {
    calls.push(url);
    if (url.includes('/search/')) return { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset), 'x-ratelimit-resource': 'search' }, text: '' };
    return { status: 200, headers: { 'x-ratelimit-remaining': '4000', 'x-ratelimit-reset': String(reset + 3000), 'x-ratelimit-resource': 'core' }, text: '{}' };
  };
  const f = C.createFetcher({ get, cache: {}, now: () => NOW });
  await assert.rejects(f.api('/search/repositories?q=x', 'search'), { code: 'BLOCKED' });
  assert.equal((await f.api('/repos/a/b', 'details')).status, 200); // 같은 호스트의 core는 그대로 부른다
  assert.deepEqual([f.limitedUntil, f.githubLimited, calls.length], [reset, true, 2]);
});

test('설계 검토 H: 다시 차는 때를 모르는 막힘은 시각 없이 한도로 남기고, 지난 캐시 시각은 쓰지 않는다', async () => {
  const past = Math.floor(NOW / 1000) - 600;
  const f = C.createFetcher({ get: async () => ({ status: 403, headers: {}, text: '' }), cache: { rate: { left: 0, reset: past, at: NOW - 3600e3 } }, now: () => NOW });
  await assert.rejects(f.api('/repos/a/b', 'details'), { code: 'BLOCKED' });
  assert.deepEqual([f.limitedUntil, f.githubLimited], [null, true]);
});

/* ── GPT 4차 다시 검수(solio-oss-be-20261201-r4) 고친 자리 ── */
test('4차 GA3: README를 그대로 베낀 인용의 엔티티(&amp;)도 맞는다', () => {
  const readme = 'This tool handles audio &amp; video tracks together.';
  assert.equal(C.quoteCheck('This tool handles audio &amp; video tracks together.', readme).ok, true);
  assert.equal(C.quoteCheck('This tool handles audio & video tracks together.', readme).ok, true);
  assert.equal(C.quoteCheck('This tool handles audio &lt;b&gt; video tracks together.', readme).ok, false);
});

test('4차 GA4: 다시 차는 때는 결과를 쓰는 때에 지났으면 남기지 않는다', async () => {
  let t = NOW;
  const reset = Math.floor(NOW / 1000) + 20;
  const f = C.createFetcher({ get: async () => ({ status: 200, headers: {}, text: '{}' }), cache: { searchRate: { left: 0, reset, at: NOW } }, now: () => t });
  assert.equal((await f.api('/search/repositories?q=x', 'search')).skipped, true);
  assert.deepEqual([f.limitedUntil, f.githubLimited], [reset, true]);
  t += 30e3;
  assert.deepEqual([f.limitedUntil, f.githubLimited], [null, true]);
});

/* ── GPT 5차 다시 검수(solio-oss-be-20261201-r5) 고친 자리 ── */
test('5 ~ 8차: 인용은 README 원문에 그 글자들이 그 차례로 있어야 한다. 마크다운을 걷어 내 만든 글은 맞지 않는다', () => {
  const R = [
    'This tool requires Python 3.12 to render videos locally. It needs about 24 GB of memory to run.',
    '> Use them for **cleaning\n> recordings** before playback.',
    'Set `model__cache` before downloading the weights for offline use.',
    'Read the [installation\nguide] before installing this package.',
    '[installation guide]: https://example.com/install',
    'Use `matrix[row][col]` to read the selected cell before rendering.',
    '[Windows]: Install the bundled driver before connecting the camera.',
    'Call `__init__` before using the helper class.',
    'Set `APP_`TOKEN before starting the worker process.',
    '```html\n<p>Use the standard build <!-- shown when count > 0 --> before opening the example workspace.</p>\n```',
    '- Use "_prefix" when naming a temporary file.\n- Keep "suffix_" before saving the final report.',
    'Call _private helpers only from tests please.',
  ].join('\n\n');
  const no = [
    'This tool requires Python &gt; 3.12 to render videos locally.', 'This tool requires Python > 3.12 to render videos locally.', 'It needs about ~24 GB of memory to run',
    'Use them for cleaning recordings before playback', 'Set modelcache before downloading the weights for offline use.',
    'Use matrixrow to read the selected cell before rendering.', 'Use matrix row to read the selected cell before rendering.', 'Call init before using the helper class.',
    'Set APP_ TOKEN before starting the worker process.', 'Use the standard build before opening the example workspace.', 'Use "prefix" when naming a temporary file.',
    'Call private helpers only from tests please', 'installing this package. https://example.com/install',
  ];
  const yes = [
    'This tool requires Python 3.12 to render videos locally.', '> Use them for **cleaning', 'Set `model__cache` before downloading the weights for offline use.',
    'Read the [installation guide] before installing this package.', 'Use `matrix[row][col]` to read the selected cell', 'Install the bundled driver before connecting the camera.',
    'Call `__init__` before using the helper class.', 'Use "_prefix" when naming a temporary file.', 'Call _private helpers only from tests please',
  ];
  for (const q of no) assert.equal(C.quoteCheck(q, R).ok, false, q);
  for (const q of yes) assert.equal(C.quoteCheck(q, R).ok, true, q);
});

test('짝 없는 백틱과 펜스가 많은 큰 README도 인용 확인이 몇 초 안에 끝난다', () => {
  const big = 'word ` and *x and _y and [a] and ** text '.repeat(50000) + '```bash\n'.repeat(30000);
  const t = Date.now();
  assert.equal(C.quoteCheck('this phrase is not here at all ok', big).ok, false);
  assert.ok(Date.now() - t < 5000);
});
