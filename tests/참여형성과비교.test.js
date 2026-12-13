'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { 포맷키, summarizeInteractive, renderInteractiveComparison } = require('../tools/lib/참여형성과비교.js');
const 도구 = require('../tools/게시성과.js');

const first = 'LAB_참여그래픽_AB투표_mn_20261208';
const second = 'LAB_참여그래픽_AB투표2_mn_20261209';
const title = '## 참여형 포맷별 4채널 성과 비교';

function line(folder, platform, point, views, comments, ratio, verdict = '보통') {
  return {
    kind: '판정', post: `${platform}:${folder}`, folder, platform, account: 'lab-' + platform, point,
    metrics: { views, comments, shares: 3, saves: 2, likes: 10 }, multiple: { value: ratio }, verdict,
  };
}

test('연재 번호는 떼고 주제 앞 숫자는 살리며 댓글 사연은 등록한 포맷으로 묶는다', () => {
  assert.equal(포맷키(second), 'AB투표');
  assert.equal(포맷키('LAB_참여그래픽_AB투표3_mn', { 참여포맷: '댓글한줄한글' }), 'AB투표');
  assert.equal(포맷키('LAB_참여그래픽_발음퀴즈3_vi', { 포맷: '3초발음퀴즈' }), '발음퀴즈');
  for (const name of ['생일한국이름', '12간지성격', '한국드라마역할', '한국행운문장', '한국소울푸드', '한국어줄임말', '서울동네추천']) {
    assert.equal(포맷키(`LAB_참여그래픽_${name}_mn_20261211`, { 포맷: '조합표참여' }), name);
  }
  assert.equal(포맷키('LAB_손글씨이름_노민_mn_20261209'), '손글씨이름');
  assert.equal(포맷키('LAB_댓글참여_사연한줄_mn', { 참여포맷: '댓글사연풀이', 포맷: '다른 값' }), '댓글사연풀이');
  assert.equal(포맷키('LAB_댓글참여_사연한줄_mn', { 포맷: '댓글한줄한글2' }), '댓글한줄한글');
  assert.equal(포맷키('LAB_댓글참여_사연한줄_mn'), '사연한줄');
  assert.equal(포맷키('LAB_다른편', { 형식: '참여그래픽', 참여포맷: 'AB투표3' }), 'AB투표');
  assert.equal(포맷키('LAB_다른편', { 포맷: 'AB투표' }), null);
});

test('계정별로 가장 늦은 시점 한 줄만 남기고 4채널 수치와 포맷별 평균, 배수, 판정 비율을 계산한다', () => {
  const judgments = [
    line(first, 'instagram', '72h', 100, 10, 2, '상위 25%'),
    line(first, 'instagram', '24h', 999, 999, 99),
    line(first, 'facebook', '24h', 200, 20, 1),
    line(first, 'tiktok', '72h', 50, 5, 0.5),
    line(first, 'tiktok', '7d', 300, 30, 4, '상위 25%'),
    line(first, 'youtube', '24h', 400, 40, null, '자료 부족'),
    line(second, 'facebook', '24h', 100, 10, 0, '하위 25%'),
    line(first, 'threads', '7d', 999, 999, 100),
  ];
  const summary = summarizeInteractive({ judgments });
  const [b, a] = summary.episodes;
  assert.equal(b.folder, second);
  assert.equal(a.channels.length, 4);
  assert.deepEqual(a.channels[0], {
    platform: 'instagram', account: 'lab-instagram', point: '72h', views: 100, comments: 10,
    shares: 3, saves: 2, likes: 10, ratio: 2, verdict: '상위 25%',
  });
  assert.equal(a.views, 1000);
  assert.equal(a.comments, 100);
  assert.equal(a.sharesAndSaves, 20);
  assert.deepEqual(summary.formats, [{
    language: 'mn', format: 'AB투표', episodeCount: 2, channelCount: 5, totalViews: 1100, avgViews: 550,
    totalComments: 110, avgComments: 55, sharesAndSaves: 25, medianRatio: 1.5, maxRatio: 4,
    ratedCount: 4, top25Rate: 0.5, bestFolder: first,
  }]);
  const md = renderInteractiveComparison(summary);
  assert.ok(md.startsWith(title));
  assert.ok(md.includes('| mn | AB투표 | 2 | 550 | 55 | 25 | 1.5배 / 4배 | 50% |'));
  assert.ok(md.includes('| 인스타 | 페북 | 틱톡 | 유튜브 | 합계 조회/댓글 |'));
  assert.ok(md.includes('| 100/10 (72h) | 200/20 (24h) | 300/30 (7d) | 400/40 (24h) | 1,000/100 |'));
});

test('몽골 우선, 언어, 편당 조회, 편당 댓글 순으로 정렬하고 측정하지 못한 값은 비워 둔다', () => {
  const judgments = ['다른편', 'LAB_참여그래픽_발음퀴즈_pt-BR', 'LAB_참여그래픽_발음퀴즈_en', first,
    'LAB_참여그래픽_한국드라마역할', 'LAB_손글씨이름_가'].map((folder, i) =>
    line(folder, 'youtube', '7d', [999, 200, 10, 20, 20, 30][i], i, null, '자료 부족'));
  const index = { folders: new Map([['다른편', { prep: { 형식: '손글씨이름', 언어: 'vi' } }]]) };
  const { formats } = summarizeInteractive({ judgments, index });
  assert.deepEqual(formats.map(f => f.language), ['mn', 'mn', 'mn', 'en', 'pt-BR', 'vi']);
  assert.deepEqual(formats.slice(0, 3).map(f => f.format), ['손글씨이름', '한국드라마역할', 'AB투표']);
  assert.equal(formats[0].top25Rate, null);
  assert.equal(formats[0].medianRatio, null);
  assert.equal(formats[0].maxRatio, null);
});

test('최근 표는 게시일 기준 20편만 싣고 포맷 합계는 전체 편으로 낸다', () => {
  const judgments = Array.from({ length: 21 }, (_, i) => ({
    ...line('LAB_손글씨이름_이름' + i, 'facebook', '24h', 5, 0, 1),
    publishedAt: new Date(Date.UTC(2026, 11, i + 1, 16)).toISOString(),
  }));
  const summary = summarizeInteractive({ judgments });
  assert.equal(summary.formats[0].episodeCount, 21);
  const md = renderInteractiveComparison(summary);
  assert.equal(md.match(/^\| 2026-/gm).length, 20);
  assert.ok(md.includes('| 2026-12-22 | LAB_손글씨이름_이름20 |'));
  assert.ok(!md.includes('| 2026-12-02 |'));
});

test('같은 날에도 게시 시각 순으로 정렬하며 조회나 댓글이 없는 편은 해당 평균에서 제외한다', () => {
  const { episodes, formats } = summarizeInteractive({ judgments: [
    { ...line(first, 'facebook', '24h', 0, null, null), publishedAt: '2026-12-10T00:00:00Z' },
    { ...line(second, 'facebook', '24h', null, 5, null), publishedAt: '2026-12-10T01:00:00Z' },
  ] });
  assert.equal(episodes[0].folder, second);
  assert.equal(episodes[0].views, null);
  assert.equal(formats[0].avgViews, 0);
  assert.equal(formats[0].avgComments, 5);
  assert.equal(formats[0].bestFolder, first);
});

test('참여형이 없으면 빈 문자열이고 기존 요약에 절을 추가하지 않는다', () => {
  const judgments = [line('LAB_다른편', 'instagram', '24h', 1, 2, 3)];
  assert.equal(renderInteractiveComparison(summarizeInteractive({ judgments })), '');
  assert.ok(!도구.summarize({ ledger: judgments, now: Date.now() }).includes(title));
});

function cliFixture(t) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-interactive-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const root = path.join(repo, 'docs', '마케팅');
  const file = path.join(repo, 도구.LEDGER);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, '게시성과.jsonl'), JSON.stringify(line(second, 'facebook', '24h', 999, 9, 9)));
  const cli = (...args) => execFileSync(process.execPath, [require.resolve('../tools/게시성과.js'),
    '--참여비교', '--저장소', repo, '--캐시', '없는파일', ...args], { encoding: 'utf8' });
  return { repo, root, file, cli };
}

test('요약과 로컬 CLI는 정본 장부의 판정 정정, 콘텐츠 연결과 제외를 함께 적용하고 언어를 처리한다', t => {
  const { repo, root, file, cli } = cliFixture(t);
  const folder = 'LAB_댓글참여_사연_mn_20261208';
  const dir = path.join(root, folder, '게시');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '준비.json'), JSON.stringify({ 언어: 'vi', 참여포맷: '댓글사연풀이' }));
  const link = { kind: '게시연결', post: 'facebook:1880095013200860', url: 'https://www.facebook.com/reel/1880095013200860/',
    folder, account: 'lab-facebook', group: '콘텐츠' };
  const excluded = { ...link, post: 'facebook:1880095013200861', url: 'https://www.facebook.com/reel/1880095013200861/', group: '운영시험' };
  const ledger = [line(first, 'instagram', '24h', 800, 2, 3), line(first, 'instagram', '24h', 12, 1, 1),
    { ...line(null, 'facebook', '72h', 55, 1, 2), post: link.post },
    { ...line(first, 'facebook', '72h', 999, 9, 9), post: excluded.post }, link, excluded];
  const data = ledger.map(l => JSON.stringify(l)).join('\n');
  fs.writeFileSync(file, data);
  const summary = JSON.parse(cli('--언어', 'all', '--json'));
  assert.deepEqual(summary.formats.map(f => [f.language, f.format, f.totalViews]), [['mn', 'AB투표', 12], ['vi', '댓글사연풀이', 55]]);
  assert.equal(JSON.parse(cli('--언어', 'mn', '--json')).episodes.length, 1);
  assert.equal(cli().trim(), renderInteractiveComparison(summary));
  const index = require('../tools/lib/게시성과편.js').buildIndex(root, require('../tools/lib/게시성과연결.js').latest(ledger));
  assert.ok(도구.summarize({ ledger, index, now: Date.now() }).trim().endsWith(renderInteractiveComparison(summary)));
  assert.equal(fs.existsSync(path.join(repo, 'output')), false);
  assert.equal(fs.readFileSync(file, 'utf8'), data);
  assert.throws(() => 도구.인자(['--참여비교', '--언어', 'unknown']), /언어/);
});

test('참여비교는 정본이 없어도 마케팅 장부를 읽지 않고 별도 폴더를 지정한 경우에만 그 장부를 쓴다', t => {
  const { repo, file, cli } = cliFixture(t);
  const dir = path.join(repo, '시험');
  fs.mkdirSync(dir);
  const views = (...args) => JSON.parse(cli('--json', ...args)).episodes.map(e => e.views);
  assert.deepEqual(views(), []);
  fs.writeFileSync(file, JSON.stringify(line(first, 'facebook', '24h', 12, 1, 1)));
  assert.deepEqual(views('--폴더', dir), [12]);
  fs.writeFileSync(path.join(dir, '게시성과.jsonl'), JSON.stringify(line(second, 'facebook', '24h', 55, 1, 2)));
  assert.deepEqual(views('--폴더', dir), [55]);
  assert.deepEqual(views(), [12]);
  assert.throws(() => 도구.인자(['--참여비교', '--폴더', '--json']), /폴더/);
  assert.throws(() => 도구.인자(['--폴더', dir]), /참여비교/);
});
