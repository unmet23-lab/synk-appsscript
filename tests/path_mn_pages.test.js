'use strict';
// 몽골어 유학 쪽(tools/build-path-mn-pages.js)과 주간 변경(tools/lib/path주간변경.js), 단추 행동 모듈의 시험
// (장 261214-MARKETING-path-mn-search-pages).
//   node --test tests/path_mn_pages.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const TOOL = path.join(ROOT, 'tools', 'build-path-mn-pages.js');
const mn = require(TOOL);
const week = require('../tools/lib/path주간변경.js');
const DATA = path.join(ROOT, 'experiences', 'path-app', 'study-data.mjs');
const SHAPE = path.join(ROOT, 'experiences', 'path-app', 'study-shape.mjs');
const PUBLIC = path.join(ROOT, 'experiences', 'synk-home-v2', 'public');
const FREE = ['requiresNote', 'costsNote', 'applyNote', 'majors', 'term', 'scholarshipNote', 'dormLabel'];

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const tmpDir = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'path-mn-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const gitIn = (dir, args, date) => execFileSync('git', ['-c', 'user.name=시험', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], {
  cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}) },
});
const mainOf = (html) => html.slice(html.indexOf('<main'), html.indexOf('</main>'));

/** 실제 자료 두 파일을 담은 합성 저장소. 커밋마다 (자료 글 → 고친 글) 함수와 날짜를 준다 */
function fakeRepo(t, steps) {
  const dir = tmpDir(t);
  const rel = 'experiences/path-app';
  fs.mkdirSync(path.join(dir, rel), { recursive: true });
  gitIn(dir, ['init', '-q']);
  let data = fs.readFileSync(DATA, 'utf8');
  fs.writeFileSync(path.join(dir, rel, 'study-shape.mjs'), fs.readFileSync(SHAPE));
  for (const [date, change] of steps) {
    data = change(data);
    fs.writeFileSync(path.join(dir, rel, 'study-data.mjs'), data);
    gitIn(dir, ['add', '-A']);
    gitIn(dir, ['commit', '-q', '-m', `자료 ${date}`, '--allow-empty'], `${date}T10:00:00+09:00`);
  }
  return { dir, rel, file: path.join(dir, rel, 'study-data.mjs') };
}
const sameData = (s) => s;
const loadFile = (f) => import(pathToFileURL(f).href);
const wonText = (n) => '₩' + n.toLocaleString('en-US');
/** 자료 글에서 그 과정 블록 안의 첫 `lead` 바로 뒤 자리를 고친다(자료 회차가 값을 바꿔도 그 과정만 건드린다) */
function editIn(s, id, lead, fn) {
  const i = s.indexOf(`id: '${id}'`);
  assert.ok(i >= 0, `과정 ${id}가 자료에 없습니다`);
  const next = s.indexOf("\n    id: '", i + 1);
  const j = s.indexOf(lead, i);
  assert.ok(j > i && (next < 0 || j < next), `${id} 안에 ${lead}가 없습니다`);
  const k = j + lead.length;
  const out = s.slice(0, k) + fn(s.slice(k));
  assert.notEqual(out, s, `${id}의 ${lead} 뒤를 고치지 못했습니다`);
  return out;
}
const bumpNumber = (rest) => { const m = /^\d+/.exec(rest); assert.ok(m, '숫자가 없습니다'); return String(Number(m[0]) + 81000) + rest.slice(m[0].length); };

let realCache = null;
async function real() {
  if (!realCache) {
    const rec = mn.recorded();
    realCache = await mn.render({ date: rec?.date || undefined, base: rec?.base || undefined });
  }
  return realCache;
}

test('지은 쪽 일곱이 자료와 바이트까지 같다(--check)', () => {
  const r = spawnSync(process.execPath, [TOOL, '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /몽골어 유학 쪽 7개가 자료와 같습니다/);
});

test('라이브와 대 보면 같음, 공개 밀림, 못 읽음, 라이브가 더 새 판을 가린다', async (t) => {
  const page = (day, body = '2.7') => `<main id="main" data-built="${day}">${body}</main>`;
  const of = (local, live) => mn.liveState([{ route: '/a/', local, live }]);
  assert.deepEqual([of(page('2026-12-19'), page('2026-12-19')).state, of(page('2026-12-19'), page('2026-12-19')).code], ['같음', 0]);
  assert.equal(of(page('2026-12-19') + '\n', page('2026-12-19') + '\r\n').state, '같음', '줄끝만 다른 것은 같은 판');
  assert.deepEqual([of(page('2026-12-19'), page('2026-12-17')).state, of(page('2026-12-19'), page('2026-12-17')).code], ['밀림', 3]);
  assert.equal(of(page('2026-12-19'), page('2026-12-19', '2.68')).state, '밀림', '지은 날이 같아도 값이 다르면 밀린 것');
  assert.deepEqual([of(page('2026-12-17'), page('2026-12-19')).state, of(page('2026-12-17'), page('2026-12-19')).code], ['라이브가새것', 5]);
  assert.deepEqual([of(page('2026-12-19'), null).state, of(page('2026-12-19'), null).code], ['못읽음', 4]);
  assert.equal(of(page('2026-12-19'), '<title>502</title>').state, '못읽음', '오류 화면을 옛 판으로 보지 않는다');
  assert.equal(mn.liveState([]).state, '못읽음');
  assert.equal(mn.liveState([{ route: '/a/', local: page('2026-12-19'), live: page('2026-12-17') }, { route: '/b/', local: page('2026-12-19'), live: null }]).state, '못읽음', '한 쪽이라도 못 읽으면 단정하지 않는다');

  const dir = tmpDir(t);
  fs.mkdirSync(path.join(dir, 'jj-ug')); fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'index.html'), page('2026-12-19'));
  fs.writeFileSync(path.join(dir, 'jj-ug', 'index.html'), page('2026-12-19'));
  const asked = [];
  const get = (body) => async (url) => { asked.push(new URL(url).pathname); return { ok: true, text: async () => body, headers: { 'last-modified': '방금' } }; };
  const late = await mn.checkLive({ outDir: dir, get: get(page('2026-12-17')) });
  assert.equal(late.state, '밀림', '응답 시각이 방금이어도 본문이 옛 판이면 밀린 것');
  assert.deepEqual(asked.sort(), ['/study-abroad/mn/', '/study-abroad/mn/jj-ug/']);
  let n = 0;
  const flaky = async () => { n += 1; if (n === 1) throw new Error('끊김'); return { ok: true, text: async () => 'ok' }; };
  assert.equal(await mn.fetchLive('/a/', { get: flaky }), 'ok');
  assert.equal(await mn.fetchLive('/a/', { get: async () => ({ ok: false, text: async () => '' }) }), null);
});

test('과정 쪽은 실제 과정만, 값은 자료와 칸마다 같고 자유 글이 한 글자도 없다', async () => {
  const { PROGRAMS, MNT_RATE, mntRateAt } = await loadFile(DATA);
  const r = await real();
  const live = PROGRAMS.filter((p) => p.example === false);
  const examples = PROGRAMS.filter((p) => p.example !== false);
  const names = readJson(mn.NAMES).programs;
  assert.ok(examples.length > 0);
  for (const p of examples) assert.ok(![...r.files.keys()].some((f) => f.includes(path.sep + p.id + path.sep)), `예시 과정 쪽: ${p.id}`);
  const built = (await real()).built;
  const rate = mntRateAt(MNT_RATE, new Date(`${built}T03:00:00Z`));
  const won = (n) => '₩' + n.toLocaleString('en-US');
  for (const p of live) {
    const html = r.files.get(path.join(mn.OUT_DIR, p.id, 'index.html'));
    assert.ok(html, `과정 쪽 없음: ${p.id}`);
    const body = mainOf(html);
    // 학비 · 기숙사비 · 처음 한 번 드는 비용 · 합계(장학금은 빼지 않는다)
    const total = p.costs.tuition + (p.costs.dorm || 0) + (p.oneTimeCosts || []).reduce((s, x) => s + x.won, 0);
    for (const n of [p.costs.tuition, p.costs.dorm, ...(p.oneTimeCosts || []).map((x) => x.won), total].filter((x) => x !== null)) assert.ok(body.includes(won(n)), `${p.id} ${n}`);
    if (rate) assert.ok(body.includes(Math.round(total * rate.perWon).toLocaleString('en-US') + ' ₮'), `${p.id} 투그릭 합계`);
    assert.ok(body.includes(p.checkedAt), `${p.id} 확인일`);
    assert.ok(body.includes(MNT_RATE.rateDate), `${p.id} 환율 날짜`);
    assert.ok(html.includes(`href="${p.source.url.replace(/&/g, '&amp;')}"`), `${p.id} 원문 링크`);
    assert.ok(body.includes(p.requires.topik ? `TOPIK ${p.requires.topik}` : 'Байхгүй'), `${p.id} 급수`);
    for (const [a, z] of p.applyRounds || []) assert.ok(body.includes(`${a} – ${z}`), `${p.id} 접수 ${a}`);
    assert.ok(body.includes(names[p.id].name.mn) && body.includes(names[p.id].name.ko));
  }
  // 자유 글(한국어 · 영어)은 어느 쪽에도 없다. 쪽 안의 한글은 과정의 한국어 이름과 머리의 「한글」뿐이다
  const allowed = new Set(['한글', ...Object.values(names).map((n) => n.name.ko)]);
  for (const [f, html] of r.files) {
    for (const p of PROGRAMS) for (const k of FREE) for (const s of [p[k]?.ko, p[k]?.en]) {
      if (typeof s === 'string' && s.length > 8) assert.ok(!html.includes(s) && !html.includes(s.slice(0, 24)), `${path.relative(ROOT, f)}에 ${p.id}.${k}`);
    }
    for (const run of mainOf(html).match(/[가-힣][가-힣\s]*[가-힣]|[가-힣]/g) || []) assert.ok(allowed.has(run.trim()), `${path.relative(ROOT, f)}의 한글 「${run}」`);
  }
});

test('쪽마다 몽골어, 방문 셈 태그, 60초 확인 단추 하나가 있고 PATH 사전예약 링크와 대학 로고가 없다', async () => {
  const r = await real();
  assert.equal(r.files.size, 7);
  for (const [f, html] of r.files) {
    const name = path.relative(ROOT, f);
    assert.match(html, /^<!doctype html>\n<html lang="mn">/, name);
    assert.match(html, /<script type="module" src="\/assets\/v10\/visit-count\.js\?v=[0-9a-f]+"><\/script>/, name);
    assert.match(html, /<script type="module" src="\/study-abroad\/mn\/assets\/check-action\.js\?v=[0-9a-f]{12}"><\/script>/, name);
    assert.equal((html.match(/data-mn-check/g) || []).length, 1, name);
    assert.ok(html.includes(`<a class="btn" href="${mn.CHECK_URL}" hreflang="mn" data-mn-check>${mn.TEXT.cta.mn}`), name);
    assert.ok(html.includes('Энэ нь их сургуулийн албан ёсны вэбсайт биш.'), name);
    // 한국어와 영어 유학 안내는 몽골어 짝으로 이 목록 쪽을 가리킨다. 짝은 서로 가리켜야 하므로 목록 쪽에만 돌아가는 표시를 둔다(12-25).
    const list = /study-abroad[\\/]mn[\\/]index\.html$/.test(f);
    for (const [lang, url] of [['ko', '/study-abroad/'], ['en', '/en/study-abroad/'], ['x-default', '/study-abroad/']]) {
      assert.equal(html.includes(`<link rel="alternate" hreflang="${lang}" href="https://synk.im${url}">`), list, `${name}: ${lang}`);
    }
    assert.doesNotMatch(html, /href="\/reserve\/path|path-reserve|<img(?![^>]*synk-master)/, name);
    assert.doesNotMatch(mainOf(html), /албан ёсны(?! вэбсайт биш)|баталгаа/, name);
  }
});

/** 고정 글 key의 몽골어에서 {date} 앞 머리 + 날짜(TH는 날짜를 <span class="nw">로 감싼다) */
const datedText = (key, date) => `${mn.TEXT[key].mn.split('{date}')[0]}<span class="nw">${date}`;
/** 쪽 본문의 바깥 원문 링크(새 탭) 주소들 */
const sourceLinks = (body) => [...body.matchAll(/<a [^>]*href="(https?:\/\/[^"]+)"[^>]*target="_blank" rel="noopener"/g)].map((m) => m[1]);

test('쪽마다 공유 그림은 몽골어 그림 하나이고, 꼬리표가 그 그림의 지문이며, 크기는 1200x630이다', () => {
  const file = path.join(mn.ASSET_DIR, mn.SHARE_IMAGE);
  const bytes = fs.readFileSync(file);
  const v = require('node:crypto').createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  for (const f of mn.existingPages()) {
    const og = [...fs.readFileSync(f, 'utf8').matchAll(/<meta property="og:image" content="([^"]*)">/g)].map((m) => m[1]);
    assert.deepEqual(og, [`https://synk.im/study-abroad/mn/assets/${mn.SHARE_IMAGE}?v=${v}`], path.relative(ROOT, f));
  }
  let at = 2;
  while (![0xc0, 0xc1, 0xc2].includes(bytes[at + 1])) at += 2 + bytes.readUInt16BE(at + 2);
  assert.deepEqual([bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)], [1200, 630]);
});

test('쪽마다 원문 링크, 확인일, 환율 날짜가 있고 몽골은행 링크는 목록 쪽과 이번 주 쪽의 환율 줄에 붙는다', async (t) => {
  const data = await loadFile(DATA);
  const rateUrl = data.MNT_RATE.source.url;
  const r = await real();
  const ids = new Set(data.PROGRAMS.filter((p) => p.example === false).map((p) => p.id));
  for (const [f, html] of r.files) {
    const body = mainOf(html);
    const name = path.relative(ROOT, f);
    assert.ok(sourceLinks(body).length >= 1, `${name}: 원문 링크가 없습니다`);
    assert.ok(body.includes(data.MNT_RATE.rateDate), `${name}: 환율 날짜가 없습니다`);
    const id = path.basename(path.dirname(f));
    // 확인일은 환율 날짜와 따로, 쪽 종류마다 그 글과 실제 값으로 본다
    const prog = data.PROGRAMS.find((x) => x.id === id);
    if (prog) assert.ok(body.includes(datedText('checkedLine', prog.checkedAt)), `${name}: 원문과 대조한 날(${prog.checkedAt})이 없습니다`);
    else if (id === 'this-week') assert.ok(body.includes(mn.TEXT.changedOn.mn.split('{date}')[0]) || body.includes(mn.TEXT.lastChecked.mn.split('{date}')[0]), `${name}: 고친 날이나 마지막으로 대조한 날이 없습니다`);
    else for (const x of data.PROGRAMS.filter((q) => ids.has(q.id))) {
      assert.ok(body.includes(`<span class="lab">${mn.TEXT.colChecked.mn}</span>${x.checkedAt}</span>`), `${name}: ${x.id}의 확인한 날(${x.checkedAt})이 없습니다`);
    }
    const rateSrc = (body.match(/class="mn-rate-src"/g) || []).length;
    if (ids.has(id)) {
      assert.equal(rateSrc, 0, `${name}: 과정 쪽은 원문 목록에 몽골은행 링크가 따로 있다`);
      assert.ok(sourceLinks(body).includes(rateUrl), name);
    } else {
      assert.equal(rateSrc, 1, `${name}: 환율 줄 끝 몽골은행 링크가 하나여야 한다`);
      assert.ok(body.includes(`<a class="mn-rate-src" href="${rateUrl}" target="_blank" rel="noopener">${mn.TEXT.srcRate.mn}`), name);
    }
  }
  // 바뀐 것이 하나도 없는 주의 이번 주 쪽도 원문 링크와 환율 날짜를 싣는다
  const repo = fakeRepo(t, [['2026-12-01', sameData], ['2026-12-05', sameData]]);
  const out = await mn.render({ root: repo.dir, dataRel: repo.rel, date: '2026-12-08', outDir: path.join(repo.dir, 'out') });
  const empty = mainOf(out.files.get(path.join(repo.dir, 'out', 'this-week', 'index.html')));
  assert.ok(empty.includes(mn.TEXT.none.mn), '바뀐 것이 없다는 줄이 있어야 한다');
  const latest = (await loadFile(repo.file)).PROGRAMS.filter((p) => p.example === false).reduce((m, p) => (p.checkedAt > m ? p.checkedAt : m), '');
  assert.ok(empty.includes(datedText('lastChecked', latest)), `마지막으로 대조한 날(${latest})이 없습니다`);
  assert.ok(sourceLinks(empty).includes(rateUrl));
  assert.ok(empty.includes(data.MNT_RATE.rateDate));
});

test('짓는 주소가 행동 목록, 공개 측정 범위, sitemap의 몽골어 유학 주소와 꼭 같다', async () => {
  const r = await real();
  const routes = [...r.routes].sort();
  assert.deepEqual(routes.length, 7);
  const actions = readJson(path.join(ROOT, 'tools', '사이트방문', '핵심행동목록.json'));
  const mine = Object.keys(actions).filter((k) => k.startsWith(mn.LIST_ROUTE));
  assert.deepEqual(mine.sort(), routes);
  for (const k of mine) assert.deepEqual(actions[k], ['path_mn_to_check'], k);
  const scope = readJson(path.join(PUBLIC, 'site-visit-scope.json'));
  assert.deepEqual(scope.measured.filter((x) => x.startsWith(mn.LIST_ROUTE)).sort(), routes);
  const sitemap = fs.readFileSync(path.join(PUBLIC, 'sitemap.xml'), 'utf8');
  const locs = [...sitemap.matchAll(/<loc>https:\/\/synk\.im(\/study-abroad\/mn\/[^<]*)<\/loc>/g)].map((m) => m[1]).sort();
  assert.deepEqual(locs, routes);
});

test('몽골어 이름이 없는 과정은 그 쪽만 빠지고 알림이 나오며 실패하지 않는다', async (t) => {
  const dir = tmpDir(t);
  const names = readJson(mn.NAMES);
  delete names.programs['wku-lang'];
  const file = path.join(dir, 'names.json');
  fs.writeFileSync(file, JSON.stringify(names));
  const rec = mn.recorded();
  const r = await mn.render({ namesFile: file, outDir: path.join(dir, 'out'), date: rec?.date, base: rec?.base });
  assert.deepEqual(r.missing, ['wku-lang']);
  assert.equal(r.files.size, 6);
  assert.ok(!r.routes.includes('/study-abroad/mn/wku-lang/'));
  for (const html of r.files.values()) assert.ok(!html.includes('/study-abroad/mn/wku-lang/'));
  assert.ok(!fs.existsSync(path.join(dir, 'out')), 'render는 파일을 쓰지 않는다');
});

test('검문 파일이 도구의 고정 글과 몽골어 이름 파일 그대로다', () => {
  assert.equal(fs.readFileSync(mn.CHECK_FILE, 'utf8').replace(/\r\n/g, '\n'), mn.checkFileText());
  const text = mn.checkFileText();
  const [ko, mnBlock] = text.split('\n---\n');
  assert.equal(ko.split('\n').length, mnBlock.trim().split('\n').length);
  for (const v of Object.values(mn.TEXT)) assert.ok(mnBlock.includes(v.mn));
  // 60초 확인의 링크 글은 검문받은 글과 같다
  const i18n = fs.readFileSync(path.join(ROOT, 'experiences', 'study-cost-check', 'i18n.mjs'), 'utf8');
  assert.ok(i18n.includes(`mnPagesLink: '${mn.TEXT.checkLink.mn}'`));
});

// ── 주간 변경 ──

test('확인일만 바뀐 주는 바뀐 값이 없다', async (t) => {
  const repo = fakeRepo(t, [
    ['2026-12-01', sameData],
    ['2026-12-05', (s) => { const out = s.replace(/checkedAt: '[\d-]+'/g, "checkedAt: '2000-01-01'"); assert.notEqual(out, s, '확인일을 바꾸지 못했습니다'); return out; }],
  ]);
  const r = await week.weekChanges({ root: repo.dir, dataRel: repo.rel, buildDate: '2026-12-08', now: await loadFile(repo.file) });
  assert.equal(r.baseDate, '2026-12-01');
  assert.deepEqual(r.programs, []);
  assert.equal(r.rate, null);
});

test('환율만 바뀐 주는 환율 한 줄, 기숙사비가 바뀐 주는 그 과정에 전과 후가 나온다', async (t) => {
  // 값은 지금 자료에서 읽고 거기서 바꾼다(자료 회차가 환율이나 기숙사비를 고쳐도 시험이 거짓으로 깨지거나 통과하지 않게)
  const live = await loadFile(DATA);
  const before = live.MNT_RATE.perWon;
  const after = Math.round((before + 0.37) * 100) / 100;
  const dormBefore = live.PROGRAMS.find((p) => p.id === 'jj-ug').costs.dorm;
  const repo = fakeRepo(t, [
    ['2026-12-01', sameData],
    ['2026-12-04', (s) => { const out = s.replace(/perWon: [\d.]+, rateDate: '[\d-]+'/, `perWon: ${after}, rateDate: '2026-12-04'`); assert.notEqual(out, s); return out; }],
    ['2026-12-06', (s) => editIn(s, 'jj-ug', 'dorm: annualizeWon(', bumpNumber)],
  ]);
  const dormAfter = (await loadFile(repo.file)).PROGRAMS.find((p) => p.id === 'jj-ug').costs.dorm;
  assert.ok(Number.isFinite(dormBefore) && dormAfter > dormBefore);
  const r = await week.weekChanges({ root: repo.dir, dataRel: repo.rel, buildDate: '2026-12-08', now: await loadFile(repo.file) });
  assert.deepEqual(r.rate, { before, after, changedOn: '2026-12-04' });
  assert.equal(r.programs.length, 1);
  assert.equal(r.programs[0].id, 'jj-ug');
  assert.deepEqual(r.programs[0].fields, [{ key: 'dorm', before: dormBefore, after: dormAfter }]);
  assert.equal(r.programs[0].changedOn, '2026-12-06');
  // 쪽에도 전과 후가 나온다
  const out = await mn.render({ root: repo.dir, dataRel: repo.rel, date: '2026-12-08', outDir: path.join(repo.dir, 'out') });
  const html = out.files.get(path.join(repo.dir, 'out', 'this-week', 'index.html'));
  assert.ok(html.includes(`<s>${wonText(dormBefore)}</s> → ${wonText(dormAfter)}`));
  assert.ok(html.includes(`1 вон = ${before} төгрөг → ${after} төгрөг`));
  assert.match(html, new RegExp(`data-base="${gitIn(repo.dir, ['rev-list', '--max-parents=0', 'HEAD']).trim()}" data-base-date="2026-12-01"`));
});

test('안내 글만 바뀐 주(12-13 실제 커밋 aa12fa5d31)는 한 줄과 원문 링크만, 글 내용은 싣지 않는다', async (t) => {
  const commit = 'aa12fa5d31c771da7a0f18c3a1bdae4ccc0885cc';
  const parent = execFileSync('git', ['rev-parse', `${commit}^1`], { cwd: ROOT, encoding: 'utf8' }).trim();
  const dir = tmpDir(t);
  for (const f of ['study-data.mjs', 'study-shape.mjs']) fs.writeFileSync(path.join(dir, f), execFileSync('git', ['show', `${commit}:experiences/path-app/${f}`], { cwd: ROOT, maxBuffer: 64 << 20 }));
  const now = await loadFile(path.join(dir, 'study-data.mjs'));
  const r = await week.weekChanges({ root: ROOT, dataRel: 'experiences/path-app', buildDate: '2026-12-13', now, base: parent, head: commit });
  const lang = r.programs.find((p) => p.id === 'jbnu-lang');
  assert.ok(lang, '전북대 한국어학당이 바뀐 과정에 있다');
  assert.equal(lang.noteOnly, true);
  assert.deepEqual(lang.fields, []);
  assert.equal(lang.changedOn, '2026-12-13');
  // 합성 저장소에서 같은 꼴(안내 글만 고침)을 쪽으로 지으면 한 줄과 원문 링크만 나온다
  const note = now.PROGRAMS.find((p) => p.id === 'jbnu-lang').costsNote;
  const repo = fakeRepo(t, [
    ['2026-12-01', sameData],
    ['2026-12-05', (s) => editIn(s, 'jbnu-lang', "requiresNote: L('", (rest) => '시험표식 ' + rest)],
  ]);
  const out = await mn.render({ root: repo.dir, dataRel: repo.rel, date: '2026-12-08', outDir: path.join(repo.dir, 'out') });
  assert.deepEqual(out.noteOnly, ['jbnu-lang']);
  const html = out.files.get(path.join(repo.dir, 'out', 'this-week', 'index.html'));
  assert.ok(html.includes('Удирдамжийн мэдээлэл өөрчлөгдсөн байна. Та эх материалаас нь шалгана уу.'));
  assert.ok(html.includes('href="https://wz3.jbnu.ac.kr/lec_korean/10877/subview.do"'));
  assert.ok(!html.includes('시험표식') && !html.includes(note.ko.slice(0, 20)) && !html.includes(note.en.slice(0, 20)));
});

test('환율 날짜가 15일 지나면 투그릭 금액이 빠지고 원과 환율 날짜만 남는다', async (t) => {
  const repo = fakeRepo(t, [['2026-11-25', (s) => s.replace(/rateDate: '[\d-]+'/, "rateDate: '2026-11-20'")]]);
  const out = await mn.render({ root: repo.dir, dataRel: repo.rel, date: '2026-12-05', outDir: path.join(repo.dir, 'out') });
  for (const [f, html] of out.files) {
    const body = mainOf(html);
    assert.doesNotMatch(body, /\d ₮/, f);
    assert.ok(body.includes('2026-11-20'), f);
  }
  const jb = (await loadFile(repo.file)).PROGRAMS.find((p) => p.id === 'jbnu-ug');
  const total = jb.costs.tuition + (jb.costs.dorm || 0) + (jb.oneTimeCosts || []).reduce((n, x) => n + x.won, 0);
  assert.ok(mainOf(out.files.get(path.join(repo.dir, 'out', 'jbnu-ug', 'index.html'))).includes(wonText(total)));
});

test('7일 전 판을 git에서 읽지 못하면 아무것도 짓지 않고 멈춘다', async (t) => {
  const repo = fakeRepo(t, [['2026-12-06', sameData]]);
  await assert.rejects(() => mn.render({ root: repo.dir, dataRel: repo.rel, date: '2026-12-08', outDir: path.join(repo.dir, 'out') }), /7일 전 판을 git에서 찾지 못했습니다/);
  assert.ok(!fs.existsSync(path.join(repo.dir, 'out')));
  // 자료 파일이 두 파일 밖의 것을 부르는 옛 판은 견줄 수 없다
  const odd = fakeRepo(t, [
    ['2026-12-01', (s) => `import './elsewhere.mjs';\n${s}`],
    ['2026-12-05', (s) => s.replace("import './elsewhere.mjs';\n", '')],
  ]);
  await assert.rejects(() => week.weekChanges({ root: odd.dir, dataRel: odd.rel, buildDate: '2026-12-08', now: {} }), /두 파일 밖의 것을 불러 견줄 수 없습니다/);
  // 쪽에 남은 기준 커밋이 저장소에 없으면 짓지 않는다
  await assert.rejects(() => mn.render({ base: '0'.repeat(40) }));
  // 도구 명령도 7일 전 판이 없으면(이 저장소에 1989년 커밋은 없다) 쓰기 전에 0이 아닌 코드로 끝난다
  const before = new Map(mn.existingPages().map((f) => [f, fs.statSync(f).mtimeMs]));
  assert.throws(() => execFileSync(process.execPath, [TOOL, '--날짜', '1990-01-01'], { cwd: ROOT, stdio: 'pipe' }),
    (e) => e.status === 1 && /7일 전 판을 git에서 찾지 못했습니다/.test(String(e.stderr)));
  for (const [f, ms] of before) assert.equal(fs.statSync(f).mtimeMs, ms, `명령이 실패했는데 쪽을 고쳤습니다: ${f}`);
});

test('달력에 없는 날짜는 예외 없이 날짜가 아니다', () => {
  for (const v of ['2026-13-01', '2026-02-30', '2026-00-10', '2026-1-01', '', null]) assert.equal(week.isDay(v), false, String(v));
  assert.equal(week.isDay('2028-02-29'), true);
  assert.throws(() => week.addDays('2026-02-30', -7), /날짜 꼴이 아닙니다/);
});

test('학부 과정은 등록금 기준 계열 줄을 비용 표 아래와 머리판에 싣고, 줄이 없거나 기숙사 조건이 바뀌면 짓지 않는다', async (t) => {
  const r = await real();
  const names = JSON.parse(fs.readFileSync(mn.NAMES, 'utf8')).programs;
  const { PROGRAMS } = await loadFile(DATA);
  const live = PROGRAMS.filter((p) => !p.example && names[p.id]);
  for (const p of live) {
    const body = mainOf(r.files.get(path.join(mn.OUT_DIR, p.id, 'index.html')));
    if (p.level === 'undergraduate') {
      assert.ok(body.includes(`<p class="mn-basis">${names[p.id].costBasis.mn}</p>`), `${p.id} 기준 줄`);
      assert.ok(body.includes(`${mn.TEXT.heroCostSub.mn}. ${mn.TEXT.tuitionVaries.mn}</span>`), `${p.id} 머리판`);
    } else {
      assert.ok(!body.includes('class="mn-basis"') && !body.includes(mn.TEXT.tuitionVaries.mn), `${p.id}에는 기준 줄이 없다`);
    }
  }
  assert.ok(mainOf(r.files.get(path.join(mn.OUT_DIR, 'index.html'))).includes(mn.TEXT.listTuitionNote.mn));
  // 기준 줄이 빠지거나 기숙사 조건이 자료와 다르면 멈춘다
  const ug = live.find((p) => p.level === 'undergraduate');
  const dir = tmpDir(t);
  const rec = mn.recorded();
  const without = structuredClone(names);
  delete without[ug.id].costBasis;
  fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify({ programs: without }));
  await assert.rejects(() => mn.render({ namesFile: path.join(dir, 'a.json'), date: rec?.date, base: rec?.base }), new RegExp(`${ug.id}\\.costBasis가 없습니다`));
  const moved = structuredClone(names);
  moved[ug.id].costBasis.dormLabel = '두 학기 · 1인실 · 식비 포함';
  fs.writeFileSync(path.join(dir, 'b.json'), JSON.stringify({ programs: moved }));
  await assert.rejects(() => mn.render({ namesFile: path.join(dir, 'b.json'), date: rec?.date, base: rec?.base }), /기숙사 조건/);
});

test('짓는 날 기준으로 끝난 접수 차수에 표시가 붙고, 모두 끝난 과정에는 한 줄이 나온다', async () => {
  const r = await real();
  const { PROGRAMS } = await loadFile(DATA);
  const names = JSON.parse(fs.readFileSync(mn.NAMES, 'utf8')).programs;
  for (const p of PROGRAMS.filter((x) => !x.example && names[x.id])) {
    const body = mainOf(r.files.get(path.join(mn.OUT_DIR, p.id, 'index.html')));
    const rounds = p.applyRounds || [];
    const ended = rounds.filter(([, z]) => z < r.built);
    assert.equal((body.match(/class="mn-end"/g) || []).length, ended.length, `${p.id} 끝난 차수 수`);
    for (const [a, z] of ended) assert.ok(body.includes(`${a} – ${z} <span class="mn-end">${mn.TEXT.roundEnded.mn}</span>`), `${p.id} ${a}`);
    assert.equal(body.includes(mn.TEXT.applyAllEnded.mn), rounds.length > 0 && ended.length === rounds.length, `${p.id} 모두 끝남 줄`);
  }
});

test('기준 커밋 앞 줄기에 기준 날 뒤 시각의 자료 커밋이 있으면 이번 주 변경을 짓지 않는다', async (t) => {
  // 12-05 커밋 뒤에 12-01 시각을 지닌 커밋이 줄기에 올라온 꼴: 시각으로 고르면 12-01 커밋이 기준이 되어 12-05 변경이 빠진다
  const repo = fakeRepo(t, [
    ['2026-12-05', (s) => { const out = s.replace(/perWon: [\d.]+, rateDate: '[\d-]+'/, "perWon: 9.99, rateDate: '2026-12-05'"); assert.notEqual(out, s); return out; }],
    ['2026-12-01', (s) => editIn(s, 'jj-ug', 'dorm: annualizeWon(', bumpNumber)],
  ]);
  await assert.rejects(() => week.weekChanges({ root: repo.dir, dataRel: repo.rel, buildDate: '2026-12-08', now: {} }), /커밋 시각이 차례대로가 아닙니다/);
});

test('견주는 칸에 자유 글 칸이 없고 importsOf가 정적 · 동적 import를 모두 본다', () => {
  for (const k of ['requiresNote', 'costsNote', 'applyNote', 'checkedAt']) assert.ok(!week.FIELDS.includes(k));
  assert.deepEqual(week.importsOf("import { a } from './study-shape.mjs';\nexport { b } from \"./x.mjs\";\nconst c = await import('./y.mjs');\nimport './z.mjs';"), ['./study-shape.mjs', './x.mjs', './y.mjs', './z.mjs']);
});

// ── 단추 행동 모듈 ──

test('60초 확인 단추를 누르면 path_mn_to_check가 그 쪽 주소로 한 번 나가고, 실패해도 이동을 막지 않는다', async () => {
  globalThis.__SYNK_MN_CHECK_TEST__ = true;
  const m = await import(pathToFileURL(path.join(PUBLIC, 'study-abroad', 'mn', 'assets', 'check-action.js')).href);
  for (const p of ['/study-abroad/mn/', '/study-abroad/mn/jbnu-ug/', '/study-abroad/mn/this-week/']) assert.deepEqual(m.payloadFor(p), { 판: 'action-v1', 쪽: p, 행동: 'path_mn_to_check' });
  for (const p of ['/study-abroad/', '/study-abroad/mn', '/study-abroad/mn/a/b/', '/study-abroad/check/', null]) assert.equal(m.payloadFor(p), null, String(p));
  const sent = [];
  const FORM = { action: 'https://example.invalid/form', record: 'entry.1' };
  const ok = { FORM, counting: () => true, pageOf: (href) => new URL(href).pathname };
  const win = { location: { href: 'https://synk.im/study-abroad/mn/jbnu-lang/' } };
  const doc = { prerendering: false };
  assert.equal(await m.sendCheck({ win, doc, load: async () => ok, send: async (url, init) => sent.push([url, init]) }), true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], FORM.action);
  assert.equal(sent[0][1].mode, 'no-cors');
  assert.equal(sent[0][1].credentials, 'omit');
  assert.deepEqual(JSON.parse(new URLSearchParams(sent[0][1].body).get('entry.1')), { 판: 'action-v1', 쪽: '/study-abroad/mn/jbnu-lang/', 행동: 'path_mn_to_check' });
  assert.equal(await m.sendCheck({ win, doc, load: async () => ({ ...ok, counting: () => false }), send: async () => sent.push(1) }), false);
  assert.equal(await m.sendCheck({ win, doc, load: async () => { throw new Error('못 받음'); } }), false);
  assert.equal(await m.sendCheck({ win, doc, load: async () => ok, send: async () => { throw new Error('막힘'); } }), false);
  assert.equal(sent.length, 1);
  // 붙이기: 왼쪽 누름과 가운데 누름만, 단추가 아닌 곳은 보내지 않는다. 기본 동작(이동)을 막지 않는다
  const handlers = {};
  const fakeDoc = { addEventListener: (type, fn) => { handlers[type] = fn; } };
  const calls = [];
  m.attach({ win, doc: fakeDoc, send: (x) => calls.push(x) });
  const link = { closest: (sel) => (sel === 'a[data-mn-check]' ? {} : null) };
  const other = { closest: () => null };
  let prevented = false;
  const ev = (type, target, button = 0) => ({ type, target, button, preventDefault: () => { prevented = true; } });
  handlers.click(ev('click', link));
  handlers.auxclick(ev('auxclick', link, 1));
  handlers.auxclick(ev('auxclick', link, 2));
  handlers.click(ev('click', other));
  assert.equal(calls.length, 2);
  assert.equal(prevented, false);
});
