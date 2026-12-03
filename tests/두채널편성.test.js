'use strict';
// tools/두채널편성.js — LAB 두 채널(샤오훙수 간체 · 버마어 틱톡) 자동 편성 시험. 모두 임시 폴더의 가짜 편 · 원장으로 돌린다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

// 돌림표의 영상 지문 곳간을 시험 폴더로 돌린다(모듈을 읽기 전에 정해야 한다)
const CACHE = fs.mkdtempSync(path.join(os.tmpdir(), '두채널편성-곳간-'));
process.env.SYNK_ROTATION_DIR = CACHE;

const TOOL = path.join(__dirname, '..', 'tools', '두채널편성.js');
const 편성 = require('../tools/두채널편성.js');
const 음악층관문 = require('../tools/lib/음악층관문.js');

const roots = [];
test.after(() => { for (const d of [...roots, CACHE]) fs.rmSync(d, { recursive: true, force: true }); });

const NOW = '2026-12-10T09:00:00+09:00';
const PLATFORM = { CN: 'xiaohongshu', MM: 'tiktok' };
const LANG = { CN: 'zh-Hans', MM: 'my' };
const CAPTION = { CN: '물고기 = 鱼. 两个小词合成一个新词。\n\nSYNK LAB', MM: '물고기 = ငါး။ စကားလုံးနှစ်လုံး ပေါင်းရင် စကားလုံးအသစ်။\n\nSYNK LAB' };

const LEDGER = {
  labRotation: { 판본검수: ['뜻', '글자'] },
  accounts: {
    'lab-cn-xiaohongshu': { brand: 'LAB', platform: 'xiaohongshu', countryCode: 'CN', language: 'zh-Hans', timeZone: 'Asia/Shanghai', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'], dailyTimesFrom: '미정', dailyLine: 'LAB 두 채널', rotationSeed: true, postRouteVerified: true },
    'lab-mm-tiktok': { brand: 'LAB', platform: 'tiktok', countryCode: 'MM', language: 'my', timeZone: 'Asia/Yangon', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'], dailyTimesFrom: '미정', dailyLine: 'LAB 두 채널', rotationSeed: true, postRouteVerified: true },
    'lab-tiktok': { brand: 'LAB', platform: 'tiktok', countryCode: 'MN', language: 'mn', timeZone: 'Asia/Ulaanbaatar', dailyLine: 'LAB 몽골' },
  },
};

const writeJson = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n'); };
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function makeRoot(ledger = LEDGER) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '두채널편성-'));
  roots.push(root);
  writeJson(path.join(root, 'sns-계정.json'), ledger);
  return root;
}

// 돌림 원본(이야기) 편 하나 — CN · MM 판본(영상 · 표지 · 글 · 원고 · 검수 통과). opt로 판본을 하나씩 망가뜨린다.
function makePiece(root, name, opt = {}) {
  const dir = path.join(root, name);
  const 판본 = {};
  for (const key of opt.keys || ['CN', 'MM']) {
    const base = `게시/판본/${key}`;
    fs.mkdirSync(path.join(dir, base), { recursive: true });
    fs.writeFileSync(path.join(dir, base, 'video.mp4'), `video ${name} ${key}`);
    fs.writeFileSync(path.join(dir, base, 'cover.png'), `cover ${name} ${key}`);
    writeJson(path.join(dir, base, '글.json'), { 꼴: '판본글/1', 줄: [] });
    const manuscript = `${base}/원고_${PLATFORM[key]}.json`;
    if (!(opt.noManuscript || []).includes(key)) writeJson(path.join(dir, manuscript), { brand: 'LAB', platform: PLATFORM[key], language: LANG[key], caption: CAPTION[key] });
    판본[key] = {
      언어: LANG[key], 파일: `${base}/video.mp4`, 표지: `${base}/cover.png`, 글: `${base}/글.json`, 원고: { [PLATFORM[key]]: manuscript },
      검수: {
        뜻: { 결과: '통과', 지문: sha(path.join(dir, base, '글.json')) },
        글자: { 결과: (opt.fail || []).includes(key) ? '고칠 것' : '통과', 지문: sha(path.join(dir, base, 'video.mp4')) },
      },
    };
  }
  const 돌림 = { 형식: '이야기', 쓸날: opt.쓸날 === undefined ? '2026-11-01' : opt.쓸날, 멈춤: opt.멈춤 || null, 예비: false, ...(opt.돌림 || {}), 판본 };
  writeJson(path.join(dir, '게시', '준비.json'), { 브랜드: 'LAB', 상태: opt.상태 || '완성', 판: opt.판 || [], 돌림 });
  if (opt.결과) writeJson(path.join(dir, '게시', '게시결과.json'), { 판: opt.결과 });
  return dir;
}

// 돌림 원본이 아닌 LAB 편(손으로 단 판만)
function makePlain(root, name, { 판 = [], 결과 = null, 돌림 = undefined } = {}) {
  const dir = path.join(root, name);
  writeJson(path.join(dir, '게시', '준비.json'), { 브랜드: 'LAB', 상태: '완성', 판, ...(돌림 ? { 돌림 } : {}) });
  if (결과) writeJson(path.join(dir, '게시', '게시결과.json'), { 판: 결과 });
  return dir;
}

function cli(root, args) {
  const r = spawnSync(process.execPath, [TOOL, '--폴더', root, ...args], { encoding: 'utf8', env: { ...process.env, SYNK_ROTATION_DIR: CACHE } });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}
const plan = (root, extra = {}) => 편성.planTwoChannel({ root, from: '2026-12-10', days: 1, now: Date.parse(NOW), ...extra });
const cellOf = (p, account, day) => p.cells.find((c) => c.account === account && c.day === day);

// JSON 출력에 개인 폴더 경로가 실리지 않았는가(12-03 교차 검수 GA4) — 날 문자열 · 슬래시로 바꾼 꼴 · JSON 안에서 역슬래시가 겹쳐진 꼴을 모두 찾고,
// 파싱한 값의 모든 문자열이 절대 경로도 드라이브 글자(C:\ · C:/)도 아닌지 본다.
function stringsOf(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) for (const x of v) stringsOf(x, out);
  else if (v && typeof v === 'object') for (const x of Object.values(v)) stringsOf(x, out);
  return out;
}
function assertNoLocalPath(stdout, parsed, root) {
  for (const needle of [root, root.replace(/\\/g, '/'), JSON.stringify(root).slice(1, -1)]) {
    assert.ok(!stdout.includes(needle), `JSON에 개인 폴더 경로가 실렸다(${needle})`);
  }
  const strings = stringsOf(parsed);
  assert.ok(strings.length > 0);
  for (const s of strings) {
    assert.ok(!path.isAbsolute(s), `JSON 값에 절대 경로가 실렸다: ${s}`);
    assert.ok(!/[A-Za-z]:[\\/]/.test(s), `JSON 값에 드라이브 글자 경로가 실렸다: ${s}`);
  }
}

test('미리보기는 준비.json을 건드리지 않고, --쓰기는 「돌림」 없이 「두채널자동」 · 지문을 단 판을 더한다', () => {
  const root = makeRoot();
  const dir = makePiece(root, 'LAB_가_mn_20261101', { 판: [{ 계정: 'lab-tiktok', 파일: '게시/01/video.mp4', 시각: '2026-11-02T20:00:00+08:00', AI표시: false }] });
  const file = path.join(dir, '게시', '준비.json');
  const before = fs.readFileSync(file, 'utf8');

  const dry = cli(root, ['--부터', '2026-12-10', '--일수', '1', '--지금', NOW, '--json']);
  assert.equal(dry.status, 0, dry.stderr);
  const out = JSON.parse(dry.stdout);
  assert.equal(out.mode, '미리보기');
  assert.equal(out.assigned.length, 2);
  assert.equal(fs.readFileSync(file, 'utf8'), before, '미리보기가 준비.json을 바꿨다');

  const wet = cli(root, ['--부터', '2026-12-10', '--일수', '1', '--지금', NOW, '--json', '--쓰기']);
  assert.equal(wet.status, 0, wet.stderr);
  assert.deepEqual(JSON.parse(wet.stdout).write.written, [{ piece: 'LAB_가_mn_20261101', added: 2, accounts: ['lab-cn-xiaohongshu', 'lab-mm-tiktok'] }]);
  const prep = readJson(file);
  assert.equal(prep.판.length, 3);
  const mm = prep.판.find((p) => p.계정 === 'lab-mm-tiktok');
  const cn = prep.판.find((p) => p.계정 === 'lab-cn-xiaohongshu');
  for (const p of [mm, cn]) {
    assert.ok(!('돌림' in p), '「돌림」을 달면 돌림표 --다시가 지운다');
    assert.equal(p.두채널자동, true);
    assert.equal(p.AI표시, false);
  }
  assert.deepEqual(mm, {
    계정: 'lab-mm-tiktok', 파일: '게시/판본/MM/video.mp4', 시각: '2026-12-10T21:00:00+06:30', 언어: 'my', 표지: '게시/판본/MM/cover.png',
    원고: '게시/판본/MM/원고_tiktok.json', AI표시: false, 지문: sha(path.join(dir, '게시/판본/MM/video.mp4')), 두채널자동: true,
  });
  assert.equal(cn.시각, '2026-12-10T21:00:00+08:00');
  assert.equal(cn.지문, sha(path.join(dir, '게시/판본/CN/video.mp4')));
  assert.equal(cn.원고, '게시/판본/CN/원고_xiaohongshu.json');
  assert.ok(!fs.readdirSync(path.join(dir, '게시')).some((f) => f.endsWith('.tmp')), '임시 파일이 남았다');
});

test('--쓰기를 두 번 돌리면 두 번째는 더하는 판이 없다', () => {
  const root = makeRoot();
  makePiece(root, 'LAB_가_mn_20261101');
  makePiece(root, 'LAB_나_mn_20261102', { 쓸날: '2026-11-02' });
  const args = ['--부터', '2026-12-10', '--일수', '2', '--지금', NOW, '--json', '--쓰기'];
  const first = JSON.parse(cli(root, args).stdout);
  assert.equal(first.write.written.reduce((n, w) => n + w.added, 0), 4);
  const snapshot = ['LAB_가_mn_20261101', 'LAB_나_mn_20261102'].map((n) => fs.readFileSync(path.join(root, n, '게시', '준비.json'), 'utf8'));
  const second = cli(root, args);
  assert.equal(second.status, 0, second.stderr);
  const out = JSON.parse(second.stdout);
  assert.equal(out.assigned.length, 0);
  assert.deepEqual(out.write.written, []);
  assert.ok(out.cells.every((c) => c.taken), '첫 쓰기가 채운 날은 모두 이미 찬 칸이어야 한다');
  assert.deepEqual(['LAB_가_mn_20261101', 'LAB_나_mn_20261102'].map((n) => fs.readFileSync(path.join(root, n, '게시', '준비.json'), 'utf8')), snapshot);
});

test('이미 판이 찬 현지 날짜는 taken으로 건너뛰고, 지나간 시각은 채우지 않으며, 나가지 않는 판은 칸을 차지하지 않는다', () => {
  const root = makeRoot();
  makePiece(root, 'LAB_가_mn_20261101');
  makePiece(root, 'LAB_나_mn_20261102', { 쓸날: '2026-11-02' });
  makePlain(root, 'LAB_손판_mn_20261105', { 판: [{ 계정: 'lab-mm-tiktok', 파일: 'a.mp4', 시각: '2026-12-11T21:00:00+06:30' }] });
  makePlain(root, 'LAB_취소판_mn_20261106', { 판: [{ 계정: 'lab-mm-tiktok', 파일: 'b.mp4', 시각: '2026-12-12T21:00:00+06:30' }], 결과: [{ 계정: 'lab-mm-tiktok', 상태: '취소됨' }] });
  // 양곤 12-10 21:00이 지난 때
  const p = 편성.planTwoChannel({ root, from: '2026-12-10', days: 3, now: Date.parse('2026-12-10T23:00:00+06:30'), accounts: ['lab-mm-tiktok'] });
  const d1 = cellOf(p, 'lab-mm-tiktok', '2026-12-10');
  const d2 = cellOf(p, 'lab-mm-tiktok', '2026-12-11');
  const d3 = cellOf(p, 'lab-mm-tiktok', '2026-12-12');
  assert.equal(d1.piece, null);
  assert.equal(d1.why, '지나간 시각');
  assert.equal(d2.taken, true);
  assert.equal(d2.takenBy, 'LAB_손판_mn_20261105');
  assert.equal(d3.taken, false, '취소된 판은 칸을 차지하지 않는다');
  assert.equal(d3.piece, 'LAB_가_mn_20261101');
  assert.equal(p.assigned.length, 1);
  assert.ok(p.cells.every((c) => c.account === 'lab-mm-tiktok'));
});

test('「같은이야기」 쌍둥이(정방향 · 역방향)가 그 계정에 나갔으면 후보에서 뺀다 — 취소된 쌍둥이 판은 막지 않는다', () => {
  const root = makeRoot();
  // 정방향: 가가 쌍둥이A를 적었고, 쌍둥이A는 샤오훙수에 나갔다(틱톡 판은 취소됨)
  makePiece(root, 'LAB_가_mn_20261101', { 돌림: { 같은이야기: ['LAB_쌍둥이A_20261030'] } });
  makePlain(root, 'LAB_쌍둥이A_20261030', {
    판: [{ 계정: 'lab-cn-xiaohongshu', 파일: 'x.mp4', 시각: '2026-11-20T21:00:00+08:00' }, { 계정: 'lab-mm-tiktok', 파일: 'y.mp4', 시각: '2026-11-21T21:00:00+06:30' }],
    결과: [{ 계정: 'lab-cn-xiaohongshu', 상태: '게시됨' }, { 계정: 'lab-mm-tiktok', 상태: '취소됨' }],
  });
  // 역방향: 쌍둥이B가 나를 적었고, 쌍둥이B는 버마어 틱톡에 판 없이 게시결과 줄만 있다
  makePiece(root, 'LAB_나_mn_20261102');
  makePlain(root, 'LAB_쌍둥이B_20261029', { 돌림: { 같은이야기: ['LAB_나_mn_20261102'] }, 결과: [{ 계정: 'lab-mm-tiktok', 상태: '게시됨', 시각: '2026-11-22T21:00:00+06:30' }] });
  const p = plan(root);
  assert.equal(cellOf(p, 'lab-cn-xiaohongshu', '2026-12-10').piece, 'LAB_나_mn_20261102');
  assert.equal(cellOf(p, 'lab-mm-tiktok', '2026-12-10').piece, 'LAB_가_mn_20261101');
  assert.ok(p.rejected['lab-cn-xiaohongshu'].some((r) => r.piece === 'LAB_가_mn_20261101' && r.code === 'twin'));
  assert.ok(p.rejected['lab-mm-tiktok'].some((r) => r.piece === 'LAB_나_mn_20261102' && r.code === 'twin'));

  // 둘 다 막히면 칸이 빈다(같은 이야기를 두 번 내지 않는다)
  const root2 = makeRoot();
  makePiece(root2, 'LAB_다_mn_20261103', { 돌림: { 같은이야기: ['LAB_쌍둥이C_20261030'] } });
  makePlain(root2, 'LAB_쌍둥이C_20261030', { 판: [{ 계정: 'lab-mm-tiktok', 파일: 'z.mp4', 시각: '2026-11-25T21:00:00+06:30' }] });
  const p2 = plan(root2, { accounts: ['lab-mm-tiktok'] });
  assert.equal(p2.assigned.length, 0);
  assert.equal(cellOf(p2, 'lab-mm-tiktok', '2026-12-10').whyCode, 'none');
});

test('「이미받음」에 그 계정이 적힌 편은 후보에서 뺀다', () => {
  const root = makeRoot();
  makePiece(root, 'LAB_가_mn_20261101', { 돌림: { 이미받음: ['lab-mm-tiktok'] } });
  makePiece(root, 'LAB_나_mn_20261102', { 돌림: { 이미받음: [{ 계정: 'lab-cn-xiaohongshu', 때: '2026-11-15T21:00:00+08:00' }] } });
  const p = plan(root);
  assert.equal(cellOf(p, 'lab-mm-tiktok', '2026-12-10').piece, 'LAB_나_mn_20261102');
  assert.equal(cellOf(p, 'lab-cn-xiaohongshu', '2026-12-10').piece, 'LAB_가_mn_20261101');
  assert.ok(p.rejected['lab-mm-tiktok'].some((r) => r.piece === 'LAB_가_mn_20261101' && r.code === 'already'));
});

test('같은 이야기의 다른 틱톡 판과 20시간 안이면 그 후보를 피하고 다음 후보를 고른다', () => {
  const root = makeRoot();
  // 가: 몽골 틱톡 판이 양곤 21:00 칸보다 10시간 앞(쓸날이 더 일러 먼저 고를 후보)
  makePiece(root, 'LAB_가_mn_20261101', { 쓸날: '2026-11-01', 판: [{ 계정: 'lab-tiktok', 파일: 'm.mp4', 시각: '2026-12-10T11:00:00+06:30' }] });
  makePiece(root, 'LAB_나_mn_20261102', { 쓸날: '2026-11-02' });
  const p = plan(root);
  const mm = cellOf(p, 'lab-mm-tiktok', '2026-12-10');
  assert.equal(mm.piece, 'LAB_나_mn_20261102');
  // 다른 플랫폼(샤오훙수)은 막지 않는다
  assert.equal(cellOf(p, 'lab-cn-xiaohongshu', '2026-12-10').piece, 'LAB_가_mn_20261101');

  // 30시간 떨어져 있으면 막지 않는다
  const root2 = makeRoot();
  makePiece(root2, 'LAB_가_mn_20261101', { 쓸날: '2026-11-01', 판: [{ 계정: 'lab-tiktok', 파일: 'm.mp4', 시각: '2026-12-09T15:00:00+06:30' }] });
  makePiece(root2, 'LAB_나_mn_20261102', { 쓸날: '2026-11-02' });
  assert.equal(cellOf(plan(root2, { accounts: ['lab-mm-tiktok'] }), 'lab-mm-tiktok', '2026-12-10').piece, 'LAB_가_mn_20261101');

  // 후보가 하나뿐이면 칸은 비고 까닭에 20시간 겹침이 보인다
  const root3 = makeRoot();
  makePiece(root3, 'LAB_가_mn_20261101', { 판: [{ 계정: 'lab-tiktok', 파일: 'm.mp4', 시각: '2026-12-11T05:00:00+06:30' }] });
  const c3 = cellOf(plan(root3, { accounts: ['lab-mm-tiktok'] }), 'lab-mm-tiktok', '2026-12-10');
  assert.equal(c3.piece, null);
  assert.match(c3.why, /20시간 겹침 1/);
});

test('검수 미통과 · 원고 없음 · 멈춤 · 쓸날 미정 · 아직 안 온 쓸날의 판본은 받지 않는다', () => {
  const root = makeRoot();
  makePiece(root, 'LAB_검수전_mn_20261020', { 쓸날: '2026-10-01', fail: ['MM'] });
  makePiece(root, 'LAB_원고없음_mn_20261021', { 쓸날: '2026-10-01', noManuscript: ['MM'] });
  makePiece(root, 'LAB_멈춤_mn_20261022', { 쓸날: '2026-10-01', 멈춤: { 날: '2026-12-01', 까닭: '시험' } });
  makePiece(root, 'LAB_미정_mn_20261023', { 쓸날: '미정' });
  makePiece(root, 'LAB_좋음_mn_20261101', { 쓸날: '2026-11-01' });
  makePiece(root, 'LAB_나중_mn_20261124', { 쓸날: '2026-12-12' });
  const p = 편성.planTwoChannel({ root, from: '2026-12-10', days: 3, now: Date.parse(NOW), accounts: ['lab-mm-tiktok'] });
  assert.equal(cellOf(p, 'lab-mm-tiktok', '2026-12-10').piece, 'LAB_좋음_mn_20261101');
  const d2 = cellOf(p, 'lab-mm-tiktok', '2026-12-11');
  assert.equal(d2.piece, null);
  assert.match(d2.why, /쓸날 전 1/);
  assert.equal(cellOf(p, 'lab-mm-tiktok', '2026-12-12').piece, 'LAB_나중_mn_20261124');
  const codes = Object.fromEntries(p.rejected['lab-mm-tiktok'].map((r) => [r.piece, r.code]));
  assert.deepEqual(codes, { LAB_검수전_mn_20261020: 'version', LAB_원고없음_mn_20261021: 'manuscript', LAB_멈춤_mn_20261022: 'stopped', LAB_미정_mn_20261023: 'pending' });
  // 샤오훙수 판본은 멀쩡한 편(검수전 · 원고없음의 CN)은 그 계정에서는 받을 수 있다
  const cn = 편성.planTwoChannel({ root, from: '2026-12-10', days: 1, now: Date.parse(NOW), accounts: ['lab-cn-xiaohongshu'] });
  assert.equal(cellOf(cn, 'lab-cn-xiaohongshu', '2026-12-10').piece, 'LAB_검수전_mn_20261020');
});

test('--json은 JSON만 내고, 음악층.json이 없거나 입력지문이 없으면 음악층필요, 최신 입력지문이면 아니다', () => {
  const root = makeRoot();
  makePiece(root, 'LAB_없음_mn_20261101', { 쓸날: '2026-11-01' });
  const old = makePiece(root, 'LAB_옛기록_mn_20261102', { 쓸날: '2026-11-02' });
  writeJson(path.join(old, '게시', '음악층.json'), { 만든때: '2026-11-03T00:00:00Z', 꺼짐: [], 낮음: [], 바닥차: 3 });
  const fresh = makePiece(root, 'LAB_최신_mn_20261103', { 쓸날: '2026-11-03' });
  fs.mkdirSync(path.join(fresh, 'remotion', 'src'), { recursive: true });
  fs.writeFileSync(path.join(fresh, 'remotion', 'src', 'Root.tsx'), 'export const Root = () => null;\n');
  writeJson(path.join(fresh, '게시', '음악층.json'), { 만든때: '2026-11-04T00:00:00Z', 입력지문: 음악층관문.소리입력지문(fresh), 꺼짐: [], 낮음: [], 바닥차: 3 });

  const r = cli(root, ['--부터', '2026-12-10', '--일수', '3', '--지금', NOW, '--계정', 'lab-mm-tiktok', '--json']);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout); // 표준 출력 전체가 JSON 하나여야 한다
  const byPiece = Object.fromEntries(out.assigned.map((c) => [c.piece, c]));
  assert.deepEqual(Object.keys(byPiece).sort(), ['LAB_없음_mn_20261101', 'LAB_옛기록_mn_20261102', 'LAB_최신_mn_20261103']);
  assert.equal(byPiece.LAB_없음_mn_20261101.음악층필요, true);
  assert.equal(byPiece.LAB_옛기록_mn_20261102.음악층필요, true);
  assert.equal(byPiece.LAB_최신_mn_20261103.음악층필요, false);
  assert.deepEqual(out.음악층필요.map((m) => m.piece), ['LAB_없음_mn_20261101', 'LAB_옛기록_mn_20261102']);
  assert.deepEqual(out.검사필요, ['LAB_없음_mn_20261101', 'LAB_옛기록_mn_20261102', 'LAB_최신_mn_20261103']);
  assertNoLocalPath(r.stdout, out, root);

  // 사람이 읽는 출력에는 다시 잴 명령과 올리기 전 검사 목록이 보인다
  const human = cli(root, ['--부터', '2026-12-10', '--일수', '3', '--지금', NOW, '--계정', 'lab-mm-tiktok']);
  assert.equal(human.status, 0, human.stderr);
  assert.match(human.stdout, /음악층을 다시 잴 편 2/);
  assert.match(human.stdout, /올리기 전 검사를 다시 돌릴 편 3/);
  assert.match(human.stdout, /미리보기다/);
});

test('잘못된 인자는 종료 코드 2로 멈춘다', () => {
  const root = makeRoot();
  makePiece(root, 'LAB_가_mn_20261101');
  for (const args of [
    ['--부터', '2026-02-30'],
    ['--부터', '2026-1-3'],
    ['--지금', '어제'],
    ['--지금', '2026-02-30T10:00:00+09:00'],
    ['--일수', '다섯'],
    ['--부터'],
    ['--모르는옵션'],
    ['--계정', 'lab-tiktok'],
    ['--계정', 'lab-mm-tiktok,lab-없는계정'],
    ['--원장', path.join(root, '없는원장.json')],
  ]) {
    const r = cli(root, args.includes('--지금') ? args : [...args, '--지금', NOW]);
    assert.equal(r.status, 2, `${args.join(' ')} → ${r.status}\n${r.stderr}`);
    assert.ok(r.stderr.trim(), `${args.join(' ')}: 까닭이 표준 오류에 없다`);
  }
  assert.throws(() => 편성.parseArgs(['--부터', '2026-13-01']), (e) => e instanceof 편성.UsageError && e.exitCode === 2);
});

test('대상 계정은 LAB 두 채널 · 막힘 아님 · status 없음이나 active — 칸 시각은 그날 열린 첫 칸', () => {
  const accounts = {
    ...LEDGER.accounts,
    'lab-x-tiktok': { ...LEDGER.accounts['lab-mm-tiktok'], dailyBlocked: '경고' },
    'lab-y-tiktok': { ...LEDGER.accounts['lab-mm-tiktok'], status: 'paused' },
    'lab-z-tiktok': { ...LEDGER.accounts['lab-mm-tiktok'], status: 'active', dailyTimesFrom: '2026-12-01' },
  };
  const targets = 편성.loadTargetAccounts(accounts);
  assert.deepEqual(targets.map((t) => t.key), ['lab-cn-xiaohongshu', 'lab-mm-tiktok', 'lab-z-tiktok']);
  const z = targets.find((t) => t.key === 'lab-z-tiktok');
  const mm = targets.find((t) => t.key === 'lab-mm-tiktok');
  assert.equal(mm.versionKey, 'MM');
  assert.equal(편성.slotTimeOn(mm, '2026-12-10'), '21:00', '앞 칸이 닫힌 계정은 열린 21:00 칸');
  assert.equal(편성.slotTimeOn(z, '2026-12-10'), '13:00', '칸이 다 열리면 dailyTimes[0]');
  assert.throws(() => 편성.loadTargetAccounts(accounts, ['lab-x-tiktok']), 편성.UsageError);

  // dailyFrom 「미정」 계정은 건너뛰고, 날짜면 그날부터 채운다
  const root = makeRoot({ ...LEDGER, accounts: { ...LEDGER.accounts, 'lab-mm-tiktok': { ...LEDGER.accounts['lab-mm-tiktok'], dailyFrom: '2026-12-11' }, 'lab-cn-xiaohongshu': { ...LEDGER.accounts['lab-cn-xiaohongshu'], dailyFrom: '미정' } } });
  makePiece(root, 'LAB_가_mn_20261101');
  makePiece(root, 'LAB_나_mn_20261102', { 쓸날: '2026-11-02' });
  const p = 편성.planTwoChannel({ root, from: '2026-12-10', days: 2, now: Date.parse(NOW) });
  assert.equal(cellOf(p, 'lab-mm-tiktok', '2026-12-10').whyCode, 'beforeStart');
  assert.equal(cellOf(p, 'lab-mm-tiktok', '2026-12-11').piece, 'LAB_가_mn_20261101');
  assert.ok(p.cells.filter((c) => c.account === 'lab-cn-xiaohongshu').every((c) => c.whyCode === 'notStarted' && !c.piece));
});

// ── 12-03 교차 검수(lab-automation-4tracks-20261203) 회귀 ─────────────────────────────────────────────

test('GB2 — 쓰기는 준비.json.lock을 잡는다: 잠근 사이 다른 회차는 건너뛰고, 남의 새 잠금은 지우지 않고, 쓰다 죽은 잠금은 치우며, 오류가 나도 잠금을 푼다', () => {
  const root = makeRoot();
  const dir = makePiece(root, 'LAB_가_mn_20261101');
  const file = path.join(dir, '게시', '준비.json');
  const lock = `${file}.lock`;
  const p = plan(root);
  assert.equal(p.assigned.length, 2);

  // 1) 한 회차가 잠근 사이(같은 편) 다른 회차가 셈하고 쓰려 하면 잠금을 못 잡아 건너뛰고, 먼저 잡은 회차의 판만 남는다
  let inner = null;
  const outer = 편성.writeTwoChannel(p, { onLocked: () => {
    assert.ok(fs.existsSync(lock), '잠근 안인데 잠금 파일이 없다');
    inner = 편성.writeTwoChannel(plan(root), { lockWaitMs: 30 });
  } });
  assert.deepEqual(inner.written, []);
  assert.equal(inner.skipped.length, 2);
  assert.ok(inner.skipped.every((s) => /다른 회차가 LAB_가_mn_20261101의 준비\.json을 쓰는 중이다/.test(s.why)), JSON.stringify(inner.skipped));
  assert.deepEqual(outer.written, [{ piece: 'LAB_가_mn_20261101', added: 2, accounts: ['lab-cn-xiaohongshu', 'lab-mm-tiktok'] }]);
  assert.deepEqual(readJson(file).판.map((x) => x.계정), ['lab-cn-xiaohongshu', 'lab-mm-tiktok'], '판이 두 번 붙거나 지워졌다');
  assert.ok(!fs.existsSync(lock), '다 쓴 뒤 잠금이 남았다');

  // 2) 남의 새 잠금이 있으면 기다리다 건너뛰고, 준비.json도 그 잠금도 건드리지 않는다
  const root2 = makeRoot();
  const dir2 = makePiece(root2, 'LAB_가_mn_20261101');
  const file2 = path.join(dir2, '게시', '준비.json');
  fs.writeFileSync(`${file2}.lock`, '');
  const before2 = fs.readFileSync(file2, 'utf8');
  const busy = 편성.writeTwoChannel(plan(root2), { lockWaitMs: 50 });
  assert.deepEqual(busy.written, []);
  assert.equal(busy.skipped.length, 2);
  assert.ok(busy.skipped.every((s) => !path.isAbsolute(s.why) && !s.why.includes(root2)), '건너뛴 까닭에 개인 폴더 경로가 실렸다');
  assert.equal(fs.readFileSync(file2, 'utf8'), before2);
  assert.ok(fs.existsSync(`${file2}.lock`), '남의 새 잠금을 지웠다');

  // 3) 쓰다 죽은 회차의 잠금(60초보다 오래됨)은 치우고 쓴다
  const old = new Date(Date.now() - 120000);
  fs.utimesSync(`${file2}.lock`, old, old);
  const stale = 편성.writeTwoChannel(plan(root2));
  assert.deepEqual(stale.written.map((w) => w.added), [2]);
  assert.equal(readJson(file2).판.length, 2);
  assert.ok(!fs.existsSync(`${file2}.lock`), '오래된 잠금을 치운 뒤 내 잠금이 남았다');

  // 4) 잠근 안에서 오류가 나도 잠금은 풀리고 준비.json은 그대로다
  const root3 = makeRoot();
  const dir3 = makePiece(root3, 'LAB_가_mn_20261101');
  assert.throws(() => 편성.writeTwoChannel(plan(root3), { onLocked: () => { throw new Error('쓰다 죽음'); } }), /쓰다 죽음/);
  assert.ok(!fs.existsSync(path.join(dir3, '게시', '준비.json.lock')), '오류 뒤 잠금이 남았다');
  assert.equal(readJson(path.join(dir3, '게시', '준비.json')).판.length, 0);
});

test('GB3 — 셈한 뒤 그 계정이 같은 이야기(다른 편)나 이 편을 다른 날짜에 받았으면 쓰기 직전에 다시 보고 쓰지 않는다', () => {
  // 1) 같은 이야기 쌍둥이 편이 셈한 뒤 버마어 틱톡 12-14(다른 날)에 달렸다 — 12-10 칸은 여전히 비어 있어 그날 칸만 보면 지나간다
  const root = makeRoot();
  const dir = makePiece(root, 'LAB_가_mn_20261101', { 돌림: { 같은이야기: ['LAB_쌍둥이_20261030'] } });
  const twin = makePlain(root, 'LAB_쌍둥이_20261030');
  const p = plan(root, { accounts: ['lab-mm-tiktok'] });
  assert.equal(cellOf(p, 'lab-mm-tiktok', '2026-12-10').piece, 'LAB_가_mn_20261101');
  const twinFile = path.join(twin, '게시', '준비.json');
  const twinPrep = readJson(twinFile);
  twinPrep.판.push({ 계정: 'lab-mm-tiktok', 파일: 't.mp4', 시각: '2026-12-14T21:00:00+06:30' });
  writeJson(twinFile, twinPrep);
  const file = path.join(dir, '게시', '준비.json');
  const before = fs.readFileSync(file, 'utf8');
  let locked = null;
  const w = 편성.writeTwoChannel(p, { onLocked: () => {
    locked = ['LAB_가_mn_20261101', 'LAB_쌍둥이_20261030'].map((n) => fs.existsSync(path.join(root, n, '게시', '준비.json.lock')));
  } });
  assert.deepEqual(locked, [true, true], '같은 이야기 묶음의 준비.json도 함께 잠근다');
  assert.deepEqual(w.written, []);
  assert.equal(w.skipped.length, 1);
  assert.match(w.skipped[0].why, /같은 이야기 LAB_쌍둥이_20261030가 그 계정에 나갔거나 걸려 있다/);
  assert.equal(fs.readFileSync(file, 'utf8'), before, '같은 이야기를 받은 계정에 또 썼다');
  assert.ok(!fs.existsSync(`${twinFile}.lock`) && !fs.existsSync(`${file}.lock`), '잠금이 남았다');

  // 2) 셈한 뒤 역방향으로 이어진 편(나를 「같은이야기」로 적음)이 그 계정에 다른 날 걸렸다
  const root2 = makeRoot();
  const dir2 = makePiece(root2, 'LAB_가_mn_20261101');
  const p2 = plan(root2, { accounts: ['lab-mm-tiktok'] });
  assert.equal(p2.assigned.length, 1);
  makePlain(root2, 'LAB_역쌍둥이_20261029', { 돌림: { 같은이야기: ['LAB_가_mn_20261101'] }, 결과: [{ 계정: 'lab-mm-tiktok', 상태: '예약됨', 시각: '2026-12-16T21:00:00+06:30' }] });
  const w2 = 편성.writeTwoChannel(p2);
  assert.deepEqual(w2.written, []);
  assert.match(w2.skipped[0].why, /같은 이야기 LAB_역쌍둥이_20261029가 그 계정에 나갔거나 걸려 있다/);
  assert.equal(readJson(path.join(dir2, '게시', '준비.json')).판.length, 0);

  // 3) 이 편 자체를 셈한 뒤 다른 날 받았다(판 없이 게시결과 줄 · 이미받음)
  for (const late of [
    (d) => writeJson(path.join(d, '게시', '게시결과.json'), { 판: [{ 계정: 'lab-mm-tiktok', 상태: '게시됨', 시각: '2026-12-01T21:00:00+06:30' }] }),
    (d) => { const f = path.join(d, '게시', '준비.json'); const x = readJson(f); x.돌림.이미받음 = ['lab-mm-tiktok']; writeJson(f, x); },
  ]) {
    const r = makeRoot();
    const d = makePiece(r, 'LAB_가_mn_20261101');
    const pl = plan(r, { accounts: ['lab-mm-tiktok'] });
    assert.equal(pl.assigned.length, 1);
    late(d);
    const out = 편성.writeTwoChannel(pl);
    assert.deepEqual(out.written, []);
    assert.match(out.skipped[0].why, /쓰기 직전에 다시 보니 (게시결과에 그 계정 줄이 있다|「돌림」\.이미받음에 그 계정이 있다)/);
    assert.equal(readJson(path.join(d, '게시', '준비.json')).판.length, 0);
  }

  // 그새 바뀐 것이 없으면 그대로 쓴다
  const root4 = makeRoot();
  makePiece(root4, 'LAB_가_mn_20261101', { 돌림: { 같은이야기: ['LAB_쌍둥이_20261030'] } });
  makePlain(root4, 'LAB_쌍둥이_20261030');
  assert.deepEqual(편성.writeTwoChannel(plan(root4, { accounts: ['lab-mm-tiktok'] })).written, [{ piece: 'LAB_가_mn_20261101', added: 1, accounts: ['lab-mm-tiktok'] }]);
});

test('GB4 — 게시됨 판은 예정 시각이 아니라 실제로 나간 시각으로 칸 · 20시간을 센다(예약됨 · 안 건 판은 예정 시각 그대로)', () => {
  const root = makeRoot();
  makePiece(root, 'LAB_가_mn_20261101');
  makePiece(root, 'LAB_나_mn_20261102', { 쓸날: '2026-11-02' });
  // 버마어 틱톡: 12-09 21:00(양곤) 예정이던 판이 칸을 넘겨 12-10 01:30에 나갔다 → 실제로 나간 12-10이 찬 칸
  makePlain(root, 'LAB_늦게나감_mn_20261108', { 판: [{ 계정: 'lab-mm-tiktok', 파일: 'a.mp4', 시각: '2026-12-09T21:00:00+06:30' }], 결과: [{ 계정: 'lab-mm-tiktok', 상태: '게시됨', 시각: '2026-12-10T01:30:00+06:30' }] });
  // 샤오훙수: 12-11 21:00 예정 판이 예약됨이고 줄 시각만 12-10이다 → 예약됨은 예정 시각(12-11)이 찬 칸
  makePlain(root, 'LAB_예약_mn_20261109', { 판: [{ 계정: 'lab-cn-xiaohongshu', 파일: 'b.mp4', 시각: '2026-12-11T21:00:00+08:00' }], 결과: [{ 계정: 'lab-cn-xiaohongshu', 상태: '예약됨', 시각: '2026-12-10T21:00:00+08:00' }] });
  const p = plan(root, { days: 2 });
  const mm10 = cellOf(p, 'lab-mm-tiktok', '2026-12-10');
  assert.equal(mm10.taken, true, '실제로 나간 날(12-10)이 찬 칸이어야 한다');
  assert.equal(mm10.takenBy, 'LAB_늦게나감_mn_20261108');
  assert.ok(cellOf(p, 'lab-mm-tiktok', '2026-12-11').piece, '12-11 칸은 새로 채운다');
  const cn10 = cellOf(p, 'lab-cn-xiaohongshu', '2026-12-10');
  assert.equal(cn10.taken, false, '예약됨 판은 줄 시각이 아니라 예정 시각으로 센다');
  assert.ok(cn10.piece);
  const cn11 = cellOf(p, 'lab-cn-xiaohongshu', '2026-12-11');
  assert.equal(cn11.taken, true);
  assert.equal(cn11.takenBy, 'LAB_예약_mn_20261109');

  // 20시간 셈도 실제로 나간 시각이다 — 예정(12-09 15:00)이면 30시간 떨어지지만 실제(12-10 05:00)는 16시간 안이라 그 후보를 피한다
  const root2 = makeRoot();
  makePiece(root2, 'LAB_가_mn_20261101', { 판: [{ 계정: 'lab-tiktok', 파일: 'm.mp4', 시각: '2026-12-09T15:00:00+06:30' }], 결과: [{ 계정: 'lab-tiktok', 상태: '게시됨', 시각: '2026-12-10T05:00:00+06:30' }] });
  makePiece(root2, 'LAB_나_mn_20261102', { 쓸날: '2026-11-02' });
  assert.equal(cellOf(plan(root2, { accounts: ['lab-mm-tiktok'] }), 'lab-mm-tiktok', '2026-12-10').piece, 'LAB_나_mn_20261102');
});
