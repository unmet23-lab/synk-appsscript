'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const S = require('../tools/네이버클립/lib/설정.js');
const G = require('../tools/네이버클립/lib/스크립트생성.js');

const ROOT = path.resolve(__dirname, '..');
const TOOL_DIR = path.join(ROOT, 'tools', '네이버클립');
const PLAN = path.join(ROOT, ...S.PLAN_DIR_REL.split('/'));
const UUID_ACCOUNT = /u[0-9]:[0-9a-f-]{36}/i;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

test('1. 장부 시드: 8건(카드 4 · 예약 4)이고 비밀값이 없다', () => {
  const text = fs.readFileSync(S.LEDGER_PATH, 'utf8');
  const ledger = JSON.parse(text);
  assert.equal(ledger.version, 1);
  assert.deepEqual(ledger.excludePrefixes, ['전광판', '무료줌', '파일럿']);
  assert.equal(ledger.items.length, 8);
  assert.equal(ledger.items.filter((i) => i.status === 'card_embedded').length, 4);
  assert.equal(ledger.items.filter((i) => i.status === 'clip_scheduled').length, 4);
  assert.deepEqual(ledger.items.map((i) => i.id), ['shift-01', 'shift-02', 'shift-03', 'brief-01', 'brief-02', 'shift-04', 'shift-05', 'shift-06']);
  for (const it of ledger.items) {
    assert.ok(['shift', 'brief'].includes(it.channel), it.id);
    assert.match(it.scheduledAt, /^2026-12-\d{2}T\d{2}:00:00\+09:00$/, it.id);
    assert.match(it.blogLogNo, /^\d{12}$/, it.id);
    if (it.status === 'card_embedded') assert.match(it.clipShareUrl, /^https:\/\/naver\.me\/\w+$/, it.id);
    else {
      assert.equal(it.clipShareUrl, '', it.id);
      assert.ok(it.introEnd && it.expectedSectionTitles > 0 && it.expectedImages === 2, it.id);
    }
  }
  const s5 = ledger.items.find((i) => i.id === 'shift-05');
  assert.equal(s5.draftId, '2359055');
  assert.equal(s5.expectedSectionTitles, 7);
  assert.equal(ledger.items.find((i) => i.id === 'shift-06').expectedSectionTitles, 8);
  assert.doesNotMatch(text, UUID_ACCOUNT);
  assert.doesNotMatch(text, EMAIL);
  assert.doesNotMatch(text, /password|비밀번호|asideAccount/i);
});

test('2. tools/네이버클립 소스에 Aside UUID · 이메일이 없다', () => {
  const files = walk(TOOL_DIR);
  assert.ok(files.length >= 5);
  for (const f of files) {
    const t = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(t, UUID_ACCOUNT, f);
    assert.doesNotMatch(t, EMAIL, f);
  }
  // 계정 파일은 홈 아래 SYNK_보안에서 읽고, 환경변수로 바꿀 수 있다.
  assert.equal(S.DEFAULT_ACCOUNTS_PATH, path.join(os.homedir(), 'SYNK_보안', 'naver_clip_accounts.json'));
  const prev = process.env.SYNK_NAVER_CLIP_ACCOUNTS;
  process.env.SYNK_NAVER_CLIP_ACCOUNTS = path.join(os.tmpdir(), 'no-such-naver-clip-accounts.json');
  try {
    assert.throws(() => S.loadAccounts(), (e) => e.code === 'ACCOUNTS_MISSING' && /SYNK_NAVER_CLIP_ACCOUNTS/.test(e.message));
  } finally {
    if (prev === undefined) delete process.env.SYNK_NAVER_CLIP_ACCOUNTS; else process.env.SYNK_NAVER_CLIP_ACCOUNTS = prev;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-acc-'));
  const p = path.join(dir, 'a.json');
  fs.writeFileSync(p, JSON.stringify({ channels: { shift: { asideAccount: 'u9', sessionsRoot: '~/x' } } }));
  const acc = S.loadAccounts(p);
  assert.equal(acc.shift.blogId, 'shiftclass');
  assert.equal(acc.shift.sessionsRoot, path.join(os.homedir(), 'x'));
  fs.writeFileSync(p, '{"channels":{"shift":{"asideAccount":"bad","sessionsRoot":"x"}}}');
  assert.throws(() => S.loadAccounts(p), (e) => e.code === 'ACCOUNTS_INVALID');
  fs.writeFileSync(p, '{broken');
  assert.throws(() => S.loadAccounts(p), (e) => e.code === 'ACCOUNTS_INVALID');
});

test('3. nextScheduleSlot: 마지막 예약 12-09 다음 날 12-10 19:00 KST', () => {
  const ledger = S.loadLedger();
  const now = new Date('2026-12-06T12:00:00+09:00');
  const s = S.nextScheduleSlot(ledger, 'shift', now);
  assert.equal(s.iso, '2026-12-10T19:00:00+09:00');
  assert.equal(s.dateLabel, '12월 10일');
  assert.equal(s.dateText, '2026.12.10');
  assert.equal(s.hour, '19');
  assert.equal(s.min, '00');
  assert.equal(S.nextScheduleSlot(ledger, 'brief', now).iso, '2026-12-07T19:00:00+09:00');
  // 오늘이 더 늦으면 오늘의 다음 날(KST 자정 경계: UTC 15시 이후는 KST 다음 날)
  assert.equal(S.nextScheduleSlot(ledger, 'shift', new Date('2026-12-20T16:00:00Z')).iso, '2026-12-22T19:00:00+09:00');
  // 월말 넘김
  assert.equal(S.nextScheduleSlot({ items: [{ channel: 'brief', scheduledAt: '2026-12-31T19:00:00+09:00' }] }, 'brief', now).dateLabel, '1월 1일');
});

test('4. parseBlogMarkdown · parseUploadPackage: 회차05 · 회차06 실제 원고', () => {
  const cases = [
    { dir: '회차05_흐린사진선명', md: '블로그글_05_흐린사진선명.md', titleHas: '흐린 가게 사진 4배', headings: 7, tag0: '#사진화질개선', clipTitle: '흐린 가게 사진 4배 선명하게, 김밥 값이 바뀐 이유' },
    { dir: '회차06_배경지우기', md: '블로그글_06_배경지우기.md', titleHas: '사진 배경 무료로 지우는 법', headings: 8, tag0: '#배경지우기', clipTitle: '사진 배경 무료로 지우는 법, 뒤에 빨래까지 남을 때 고치기' },
  ];
  for (const c of cases) {
    const blog = S.parseBlogMarkdown(fs.readFileSync(path.join(PLAN, c.dir, c.md), 'utf8'));
    assert.ok(blog.title.includes(c.titleHas), c.dir);
    assert.equal(blog.blocks.filter((b) => b.type === 'heading').length, c.headings, c.dir);
    const imgs = blog.blocks.filter((b) => b.type === 'image');
    assert.deepEqual(imgs.map((b) => b.slotIndex), [1, 2], c.dir);
    assert.deepEqual(imgs.map((b) => b.text), ['〔그림1〕', '〔그림2〕'], c.dir);
    for (const b of blog.blocks) {
      assert.doesNotMatch(b.text, /\*\*/, `${c.dir} 볼드 남음`);
      assert.doesNotMatch(b.text, /^>/, `${c.dir} 인용 표시 남음`);
      if (b.type !== 'image') assert.doesNotMatch(b.text, /〔그림/, c.dir);
    }
    assert.equal(blog.blocks[0].type, 'para');

    const pkg = S.parseUploadPackage(fs.readFileSync(path.join(PLAN, c.dir, '클립_업로드_패키지.md'), 'utf8'));
    assert.equal(pkg.title, c.clipTitle);
    assert.match(pkg.description, /^이 영상은 AI 캐릭터 몽글이/);
    assert.match(pkg.description, /SYNK SHIFT 강사가 직접 진행합니다\.$/);
    assert.equal(pkg.hashtags.length, 5);
    assert.equal(pkg.hashtags[0], c.tag0);
    assert.match(pkg.images['1'], /\/시안\/녹화\/단계2_누르기\.jpg$/);
    assert.match(pkg.images['2'], /\/시안\/녹화\/단계3_막대\.jpg$/);
  }
});

test('5. 스크립트 생성: 안전 패턴과 문법', () => {
  const blog = G.buildBlogPublishScript({
    blogId: 'shiftclass',
    title: '제목 "따옴표" `백틱` ${끼워넣기}',
    blocks: [
      { type: 'para', text: '도입 문단' },
      { type: 'heading', text: '1. 소제목' },
      { type: 'image', text: '〔그림1〕', slotIndex: 1 },
      { type: 'para', text: '본문' },
    ],
    imageFiles: [{ slotIndex: 1, dstName: 'blog_img1.jpg', srcPath: 'C:/secret/should-not-appear.jpg' }],
    category: '커리큘럼·수업 자료',
    tags: ['AI실무'],
    markerName: 'm.marker',
  });
  assert.doesNotMatch(blog, /evaluate/, '블로그 발행은 evaluate 0회');
  assert.match(blog, /blog\.naver\.com\/' \+ D\.blogId \+ '\?Redirect=Write/);
  assert.match(blog, /about:blank/);
  assert.match(blog, /button\[data-name="image"\]/);
  assert.match(blog, /force: true/);
  assert.match(blog, /button\[data-name="text-format"\]/);
  assert.match(blog, /sectionTitle-button/);
  assert.match(blog, /keyboard\.insertText/);
  assert.match(blog, /PUBLISHED_LOG_NO: /);
  assert.match(blog, /logNo=\(\\d\+\)/);
  assert.doesNotMatch(blog, /should-not-appear/, '호스트 경로는 스크립트에 넣지 않는다');
  assert.throws(() => G.buildBlogPublishScript({ blogId: 'x', title: 't', blocks: [{ type: 'image', slotIndex: 2 }], imageFiles: [], markerName: 'm' }));

  const clip = G.buildClipScheduleScript({
    mp4Name: 'clip.mp4', mp4Size: 123, markerName: 'c.marker', description: '설명\n둘째 줄',
    blogTitleNeedle: '흐린 가게', clipCat1: '테크', clipCat2: '인터넷, AI', dateLabel: '12월 10일', dateText: '2026.12.10', hour: '19', min: '00',
  });
  assert.match(clip, /clipcreators\.naver\.com\/web\/upload/);
  assert.match(clip, /draft\\\/\(\\d\+\)/);
  assert.match(clip, /AI 활용 설정/);
  assert.match(clip, /rdp-day_button\[aria-label\*="/);
  assert.match(clip, /"dateLabel":"12월 10일"/);
  assert.match(clip, /PRE_SCHEDULE: /);
  assert.match(clip, /\/web\/contents/);
  assert.match(clip, /SCHEDULED_OK: /);

  const embed = G.buildShareAndEmbedScript({
    clipHandle: '@synkshift_ai', knownShareUrls: ['https://naver.me/F05d4BQh', 'https://naver.me/GtYKw9Wm', ''],
    blogId: 'shiftclass', logNo: '224505417338', introEnd: '함께 적었습니다.', minSectionTitles: 7, minImages: 2,
  });
  assert.match(embed, /https:\/\/clip\.naver\.com\/' \+ D\.clipHandle/);
  assert.match(embed, /new Set\(D\.knownShareUrls/);
  assert.match(embed, /known\.has\(found\)/);
  assert.match(embed, /"knownShareUrls":\["https:\/\/naver\.me\/F05d4BQh","https:\/\/naver\.me\/GtYKw9Wm"\]/);
  assert.match(embed, /PostUpdateForm\.naver\?blogId=/);
  assert.match(embed, /DataTransfer/);
  assert.match(embed, /Backspace/);
  assert.match(embed, /Control\+z/);
  assert.match(embed, /parts\.st < D\.minSectionTitles/);
  assert.match(embed, /parts\.marks !== 0/);
  assert.match(embed, /EMBEDDED_OK: /);

  // 세 스크립트 모두 Aside REPL(최상위 await)에서 문법 오류 없이 읽힌다.
  for (const s of [blog, clip, embed]) assert.doesNotThrow(() => new AsyncFunction(s));
  assert.equal(G.readMarker('x\nEMBEDDED_OK: https://naver.me/abc\n', 'EMBEDDED_OK'), 'https://naver.me/abc');
});

test('6. fixAsideLocalState: 멀티 프로필을 ["Default"]로 정리', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-ls-'));
  const p = path.join(dir, 'Local State');
  fs.writeFileSync(p, JSON.stringify({ profile: { last_active_profiles: ['Profile 1', 'Default'], info_cache: { Default: {} } }, other: 1 }));
  const r = S.fixAsideLocalState(p);
  assert.equal(r.changed, true);
  assert.deepEqual(r.before, ['Profile 1', 'Default']);
  const after = JSON.parse(fs.readFileSync(p, 'utf8'));
  assert.deepEqual(after.profile.last_active_profiles, ['Default']);
  assert.deepEqual(after.profile.info_cache, { Default: {} });
  assert.equal(after.other, 1);
  assert.equal(S.fixAsideLocalState(p).changed, false, '두 번째는 바꿀 것 없음');
  assert.equal(S.fixAsideLocalState(path.join(dir, 'none')).reason, 'missing');
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.endsWith('.tmp')), [], '.tmp 찌꺼기 없음');
});

test('7. withClipLock: 동시 실행 차단과 오래된 잠금 회수', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-lock-'));
  const lockPath = path.join(dir, 'synk-naver-clip.lock');
  let release;
  const gate = new Promise((r) => { release = r; });
  const first = S.withClipLock(async () => { await gate; return 'first'; }, { lockPath });
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(fs.existsSync(lockPath));
  await assert.rejects(S.withClipLock(async () => 'second', { lockPath }), (e) => e.code === 'LOCKED');
  release();
  assert.equal(await first, 'first');
  assert.equal(fs.existsSync(lockPath), false, 'finally에서 풀림');

  // 실패해도 풀린다
  await assert.rejects(S.withClipLock(async () => { throw new Error('boom'); }, { lockPath }), /boom/);
  assert.equal(fs.existsSync(lockPath), false);

  // 오래된 잠금은 회수
  fs.writeFileSync(lockPath, '{"pid":1}');
  const old = new Date(Date.now() - 30 * 60 * 1000);
  fs.utimesSync(lockPath, old, old);
  assert.equal(await S.withClipLock(async () => 'reclaimed', { lockPath }), 'reclaimed');
  assert.equal(fs.existsSync(lockPath), false);
});

test('8. CLI 드라이런: 카드삽입 · 자동예약 종료 코드 0', () => {
  const env = { ...process.env, SYNK_NAVER_CLIP_ACCOUNTS: path.join(os.tmpdir(), 'no-such-naver-clip-accounts.json') };
  const before = fs.readFileSync(S.LEDGER_PATH, 'utf8');
  const run = (file, args) => spawnSync(process.execPath, [path.join(TOOL_DIR, file), ...args], { cwd: ROOT, env, encoding: 'utf8', timeout: 60000 });

  const c1 = run('카드삽입.js', ['--드라이런', '--무음', '--지금', '2026-12-08T19:12:00+09:00']);
  assert.equal(c1.status, 0, c1.stderr);
  assert.match(c1.stdout, /카드 삽입 대상 3건/);
  const j1 = JSON.parse(c1.stdout.slice(c1.stdout.indexOf('{')));
  assert.deepEqual(j1.targets.map((t) => t.id).sort(), ['brief-02', 'shift-04', 'shift-05']);
  assert.equal(j1.targets.find((t) => t.id === 'shift-05').minSectionTitles, 7);
  assert.equal(j1.targets.find((t) => t.id === 'shift-05').introEnd, '함께 적었습니다.');
  // 한 채널 안에서는 늦게 예약된 것부터
  const shiftOrder = j1.targets.filter((t) => t.channel === 'shift').map((t) => t.id);
  assert.deepEqual(shiftOrder, ['shift-05', 'shift-04']);

  const c2 = run('카드삽입.js', ['--드라이런', '--무음', '--지금', '2026-12-06T12:00:00+09:00']);
  assert.equal(c2.status, 0, c2.stderr);
  assert.match(c2.stdout, /카드 삽입 대기 항목 없음/);

  const c3 = run('카드삽입.js', ['--드라이런', '--채널', 'shift', '--id', 'shift-06', '--지금', '2026-12-09T19:12:00+09:00']);
  assert.equal(c3.status, 0, c3.stderr);
  assert.match(c3.stdout, /카드 삽입 대상 1건/);

  const a1 = run('자동예약.js', ['--드라이런', '--무음', '--지금', '2026-12-06T12:00:00+09:00']);
  assert.equal(a1.status, 0, a1.stderr);
  assert.match(a1.stdout, /자동 예약 드라이런/);
  assert.match(a1.stdout, /shift: .*다음 19:00 슬롯 12월 10일/);
  assert.match(a1.stdout, /brief: .*다음 19:00 슬롯 12월 7일/);
  const j2 = JSON.parse(a1.stdout.slice(a1.stdout.indexOf('{')));
  assert.equal(j2.channels.shift.nextSlotIfAny, '2026-12-10T19:00:00+09:00');
  for (const ch of Object.values(j2.channels)) {
    for (const c of ch.candidates) {
      assert.ok('mp4' in c.readiness && 'blogMd' in c.readiness && 'images' in c.readiness);
      assert.ok(!/^docs\/마케팅\/(yuhobuilds|synkbrief)_(전광판|무료줌|파일럿)/.test(c.sourceDir), '제외 접두어');
    }
  }

  const bad = run('자동예약.js', ['--드라이런', '--채널', 'nope']);
  assert.equal(bad.status, 2);

  assert.equal(fs.readFileSync(S.LEDGER_PATH, 'utf8'), before, '드라이런은 장부를 바꾸지 않는다');
});

test('9. findReadyCandidates: 통과·작은 흠 포함 · 미흡 차단 · 제외 접두어 · 이미 등록된 편', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-cand-'));
  const mk = (name, verdict) => {
    const d = path.join(root, 'docs', '마케팅', name, '게시');
    fs.mkdirSync(d, { recursive: true });
    if (verdict) fs.writeFileSync(path.join(d, '최종확인.json'), JSON.stringify(verdict));
  };
  mk('yuhobuilds_통과편_20261210', { 결과: '통과' });
  mk('yuhobuilds_판정통과_20261210', { 판정: '통과' });
  mk('synkbrief_패스_20261210', { pass: true });
  mk('yuhobuilds_작은흠_20261211', { 결과: '작은 흠' });
  mk('yuhobuilds_미흡편_20261212', { 결과: '미흡' });
  mk('yuhobuilds_전광판_20261210', { 결과: '통과' });
  mk('synkbrief_파일럿편_20261210', { 결과: '통과' });
  mk('yuhobuilds_등록됨_20261210', { 결과: '통과' });
  mk('yuhobuilds_확인없음_20261210', null);
  const ledger = { excludePrefixes: ['전광판', '무료줌', '파일럿'], items: [{ sourceDir: 'docs/마케팅/yuhobuilds_등록됨_20261210' }] };
  const got = S.findReadyCandidates(root, ledger).map((c) => `${c.channel}:${c.name}`);
  assert.equal(got[0], 'shift:yuhobuilds_작은흠_20261211', '최신 날짜 우선');
  assert.deepEqual([...got].sort(), [
    'brief:synkbrief_패스_20261210',
    'shift:yuhobuilds_작은흠_20261211',
    'shift:yuhobuilds_판정통과_20261210',
    'shift:yuhobuilds_통과편_20261210',
  ].sort());
});
