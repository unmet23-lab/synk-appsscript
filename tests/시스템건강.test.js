'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 시스템건강 = require('../tools/시스템건강.js');
const { 만료범위인가, 문서군살점검, 트리폴더집합만들기 } = require('../tools/lib/문서군살.js');
const bridge = require('../tools/lib/cortex-native-bridge.cjs');
const testPin = require('./lib/cortex-test-pin.cjs');

test('검수반복은 새 검수가 남긴 장부에서 닫힌 검수의 회차를 센다', t => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'health-ledger-')));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const 방 = path.join(tmp, 'common', '.tmp', '깨보기'), 때 = '2026-12-01T03:00:00.000Z';
  fs.mkdirSync(방, { recursive: true });
  fs.writeFileSync(path.join(방, '장부.jsonl'), [{ 때, 이름: 'solio-order', 회차: 1, 지적: [] }, { 때, 이름: 'solio-order', 닫힘: true, 회차: 2 }, { 때, 이름: 'solio-one', 닫힘: true, 회차: 1 },
    { 때: '2026-10-01T03:00:00.000Z', 이름: 'solio-old', 닫힘: true, 회차: 3 }].map(x => `${JSON.stringify(x)}\n`).join('') + '{"때":"2026-12-01T03:0\n\0\0\n'); // 쓰다 끊긴 줄이 남아도 나머지를 센다
  const 옛 = path.join(tmp, 'common', '.tmp', '검수', 'Solio-One', '묶음.json'), 옛때 = Date.parse(때) / 1000; // 옛 도구로 한 번 보고 새 도구로 이어 본 것은 한 줄이다
  fs.mkdirSync(path.dirname(옛), { recursive: true }); fs.writeFileSync(옛, '{}'); fs.utimesSync(옛, 옛때, 옛때);
  const 속도 = 시스템건강.재기({ 공용: path.join(tmp, 'common'), 저장소: path.join(tmp, 'repo'), 운영: tmp, 보관함: tmp, 기준시각: '2026-12-01T12:00:00.000+09:00', 일수: 1, 윈도예약조회: () => null }).속도;
  assert.deepEqual(속도.검수반복, { 상태: '측정됨', 사슬2회이상: 2, 목록: [{ 이름: 'Solio-One', 회차: 2 }, { 이름: 'solio-order', 회차: 2 }] });
});

test('검수반복은 Rust와 JS에서 경계 시각, 누락, 동률과 링크를 같게 처리한다', t => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'health-review-')));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const pin = testPin(tmp);
  const 공용 = path.join(tmp, 'common');
  const root = path.join(공용, '.tmp', '검수');
  const 기준시각 = '2026-12-01T12:00:00.000+09:00';
  const 컷 = Date.parse(기준시각) - 864e5;
  const 추가 = (이름, ms) => {
    const file = path.join(root, 이름, '묶음.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{}');
    fs.utimesSync(file, ms / 1000, ms / 1000);
    assert.equal(Math.sign(fs.statSync(file).mtimeMs - 컷), Math.sign(ms - 컷));
  };
  for (const 이름 of ['ｱ', '😀', '반복', '하나']) {
    추가(이름, 컷);
    추가(이름 + '-r1', 이름 === '하나' ? 컷 - 1 : 컷 + 1);
  }
  추가('반복-끝판', 컷);
  fs.mkdirSync(path.join(root, '하나-r2'));
  fs.mkdirSync(path.join(root, '하나-r3', '묶음.json'), { recursive: true });
  fs.writeFileSync(path.join(root, '하나-r4'), '');

  let mode = 'off';
  const 원본 = bridge.reviewBundles;
  const scan = t.mock.method(bridge, 'reviewBundles', opts =>
    원본({ ...opts, ...pin, env: { ...process.env, SYNK_CORTEX_NATIVE: mode } }));
  const 재기 = () => 시스템건강.재기({ 공용, 저장소: path.join(tmp, 'repo'), 운영: tmp, 보관함: tmp,
    기준시각, 일수: 1, 윈도예약조회: () => null }).속도;
  const exists = t.mock.method(fs, 'existsSync');
  const lstat = t.mock.method(fs, 'lstatSync');
  const 조회수 = spy => spy.mock.calls.filter(c => path.basename(c.arguments[0]) === '묶음.json').length;
  const js = 재기();
  assert.deepEqual(js.검수반복, { 상태: '측정됨', 사슬2회이상: 3,
    목록: [{ 이름: '반복', 회차: 3 }, { 이름: '😀', 회차: 2 }, { 이름: 'ｱ', 회차: 2 }] });
  assert.equal(조회수(exists), 0);
  assert.equal(조회수(lstat), 11);
  mode = 'require';
  assert.deepEqual(재기(), js);
  assert.equal(조회수(lstat), 11);
  assert.deepEqual(scan.mock.calls.map(c => c.arguments[0]), [{ root, cutoffMs: 컷 }, { root, cutoffMs: 컷 }]);
  assert.deepEqual(scan.mock.calls.map(c => c.result?.engine), [undefined, 'rust']);
  fs.symlinkSync(path.join(root, '하나'), path.join(root, '하나-r5'), process.platform === 'win32' ? 'junction' : 'dir');
  for (mode of ['require', 'auto', 'off']) {
    assert.deepEqual(재기().검수반복, { 상태: '확인불가', 사슬2회이상: 0, 목록: [] });
  }
});

test('다듬기 — 홈 경로, 토큰, 이메일을 가린다', () => {
  const 집 = os.homedir();
  const 입력 = `${집}\\secret\\a.txt user@example.com sk-ant-${'api03-secretvalue123456'}`;
  const 출력 = 시스템건강.다듬기(입력, 300);
  assert.equal(출력.includes(집), false);
  assert.equal(출력.includes('user@example.com'), false);
  assert.equal(출력.includes('sk-ant-api03'), false);
});

test('만료범위인가 — 단순 과거 사건 기록은 건너뛰고 한시 규칙만 잡는다', () => {
  const 기준날 = '2026-12-01';
  assert.equal(만료범위인가('- 증상: 11-08~12 실험에서 오류가 났다.', 기준날, 'docs/현장노트/AI_CLI.md'), false);
  assert.equal(만료범위인가('- 11-15~18에 16회차가 멈췄다.', 기준날, 'docs/현장노트/AI_CLI.md'), false);
  assert.equal(만료범위인가('- 슬롯 11-10~14 편에만 미흡 시 다시 검수한다.', 기준날, 'docs/마케팅/기획장부/제작절차.md'), true);
  assert.equal(만료범위인가('- 슬롯 11-10~14 편을 실행한다.', 기준날, 'docs/마케팅/기획장부/제작절차.md'), false);
  assert.equal(만료범위인가('- 11-10~14 적용한 우회는 지금도 반드시 유지한다.', 기준날, 'docs/마케팅/기획장부/제작절차.md'), false);
  assert.equal(만료범위인가('- 11-10~14 적용함. 결과 기록을 함께 남겼다.', 기준날, 'docs/마케팅/기획장부/제작절차.md'), false);
  assert.equal(만료범위인가('- 2026-07-02~01-15까지만 임시로 적용한다.', '2026-07-03', 'docs/마케팅/기획장부/제작절차.md'), false);
  assert.equal(만료범위인가('- 2026-07-02~01-15까지 적용한다.', '2026-07-03', 'docs/마케팅/기획장부/제작절차.md'), false);
  assert.equal(만료범위인가('- 2026-07-02~01-15전까지만 예외로 둔다.', '2026-07-03', 'docs/마케팅/기획장부/제작절차.md'), false);
  assert.equal(만료범위인가('- 2025-12-20~01-05 한정 규칙이다.', '2025-12-25', 'docs/마케팅/기획장부/제작절차.md'), false);
  assert.equal(만료범위인가('- 2025-12-20~01-05 한정 규칙이다.', '2026-01-10', 'docs/마케팅/기획장부/제작절차.md'), true);
  assert.equal(만료범위인가('- 13-40까지만 임시 예외로 둔다.', 기준날, 'docs/마케팅/기획장부/제작절차.md'), false);
  assert.equal(만료범위인가('- 11-20까지만 임시 예외로 둔다.', 기준날, 'docs/마케팅/기획장부/제작절차.md'), true);
  assert.equal(만료범위인가('- 12-01~05 편만 예외다.', 기준날, 'docs/마케팅/기획장부/제작절차.md'), false);
  // CC1/GC12: 소수(10.5~11만·버전 1.2) 및 유효기간 혼재 줄 제외
  assert.equal(만료범위인가('- 조회 10.5~11만 넘는 편만 참고한다.', '2026-12-02', 'docs/현장노트/a.md'), false);
  assert.equal(만료범위인가('- 버전 1.2까지만 쓰던 옵션이다.', '2026-12-02', 'docs/현장노트/a.md'), false);
  assert.equal(만료범위인가('- 2026-11-20까지만 A, 2026-12-10까지만 B 게시.', '2026-12-02', 'docs/현장노트/a.md'), false);
});

test('문서군살점검 — 제목과 코드, 주석은 빼고 기한 지난 규칙, 물러난 말, 사라진 길, 한 구역에서 되풀이된 문단을 센다', t => {
  const 저장소 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-flab-'));
  t.after(() => fs.rmSync(저장소, { recursive: true, force: true }));
  const 경로 = 'docs/현장노트/a.md';
  const 긴문단 = '한 구역에 똑같은 설명이 두 번 들어가면 한 번은 군살로 세고, 다른 구역에 있으면 세지 않는다.';
  const 줄들 = [
    '# 11-20까지만 쓰는 제목',
    긴문단, '', 긴문단, '',
    '```', '- 11-20까지만 아르곤이 본다. `tools/없다.js`', '```',
    '<!-- - 11-20까지만 아르곤이 본다. -->', '',
    '    11-20까지만 들여쓴 코드', '',
    '11-20까지만 밑줄 제목', '---',
    긴문단, '',
    '- 11-20까지만 임시로 쓴다.',
    '- 11-20까지만 쓰고 반드시 되돌린다.',
    '- 아르곤이 본다. `tools/있다.js`, `tools/폴더.d`, `tools/없다.js`',
  ];
  fs.mkdirSync(path.join(저장소, path.dirname(경로)), { recursive: true });
  fs.writeFileSync(path.join(저장소, 경로), 줄들.join('\n'));
  const 파일목록 = ['tools/있다.js', 'tools/폴더.d/안.js'];
  const r = 문서군살점검({
    저장소, 경로, 기준날: '2026-12-01',
    물러남표: [{ 꼴: '아르곤', 틀: /아르곤/, 까닭: '이전 이름' }],
    트리: { 트리집합: new Set(파일목록), 트리폴더집합: 트리폴더집합만들기(파일목록) },
  });
  assert.deepEqual(r.만료.map((x) => [x.줄, x.의무어포함]), [[17, false], [18, true]]);
  assert.deepEqual(r.물러남, [{ 줄: 19, 낱말: '아르곤', 의무어포함: false }]);
  assert.deepEqual(r.사라진길, [{ 줄: 19, 길: 'tools/없다.js', 의무어포함: false }]);
  assert.equal(r.중복수, 1);
});

test('재기 — 없는 공용 경로는 확인불가, 의무·상시어 혼합 만료 줄은 자동고침 제외 및 사람차례 집계', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-health-'));
  try {
    fs.mkdirSync(path.join(tmp, 'repo', 'docs', '마케팅', '기획장부'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'repo', 'docs', '현장노트'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, 'repo', 'docs', '마케팅', '기획장부', '제작절차.md'),
      '# 제작 절차\n\n- 슬롯 11-10~14 편에만 임시 적용하며 이후에도 검수한다.\n'
    );
    fs.writeFileSync(
      path.join(tmp, 'repo', 'docs', '현장노트', '노트.md'),
      '# 노트\n\n- 슬롯 11-10~14 편에만 적용한다.\n'
    );
    const r = 시스템건강.재기({
      저장소: path.join(tmp, 'repo'),
      공용: path.join(tmp, 'missing-common'),
      운영: path.join(tmp, 'missing-ops'),
      보관함: path.join(tmp, 'missing-vault'),
      기준날: '2026-12-01',
    });
    assert.equal(r.version, 2);
    assert.equal(r.완성도.상태, '확인불가');
    assert.equal(r.고르심.상태, '확인불가');
    assert.equal(r.속도.관문대조.상태, '확인불가');
    assert.equal(r.지침.만료문구.length, 2);
    assert.equal(r.지침.사람차례수, 1);
    assert.equal(r.후보.자동고침.some((x) => x.경로 === 'docs/마케팅/기획장부/제작절차.md'), false);
    assert.equal(r.후보.자동고침.some((x) => x.경로 === 'docs/현장노트/노트.md'), true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('재기 — 기록.jsonl 없을 때 기록없음 오탐을 내지 않는다', () => {
  const { execFileSync } = require('node:child_process');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-col-'));
  try {
    const repo = path.join(tmp, 'repo');
    const common = path.join(tmp, 'common');
    fs.mkdirSync(path.join(repo, 'tools', '수집'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'tools', 'lib'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'docs', '_ops'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'vault'), { recursive: true });
    fs.mkdirSync(common, { recursive: true });

    fs.writeFileSync(path.join(repo, 'AGENTS.md'), '# A\n' + Array(6).fill('- 옛말 아르곤 참조\n').join(''));
    fs.writeFileSync(path.join(repo, 'docs', '문서_지도.md'), '# 지도\n');
    fs.writeFileSync(path.join(repo, 'docs', '_ops', '결정.md'), '| 날짜 | 항목 |\n|---|---|\n');
    fs.writeFileSync(path.join(repo, 'tools', 'lib', '물러난말.json'), JSON.stringify({
      말: [{ 낱말: '아르곤', 꼴: '아르곤', 플래그: '', 까닭: '이전 이름' }],
    }));
    fs.writeFileSync(path.join(repo, 'tools', '수집', '목록.json'), JSON.stringify({
      수집: [{ id: 's1', 이름: 'C:\\Users\\secret\\feed', 읽는곳: 'docs/테스트.md', 켜짐: true, 주기: { 간격일: 1 }, 마지막: { 수집기록: 'missing-run' } }],
    }));
    const 깨끗한Git환경 = (() => {
      const e = { ...process.env };
      for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CEILING_DIRECTORIES']) delete e[k];
      return e;
    })();
    const git = (args) => execFileSync('git', args, { cwd: repo, env: 깨끗한Git환경, encoding: 'utf8', windowsHide: true });
    git(['init', '-b', 'master']);
    assert.equal(path.resolve(repo, git(['rev-parse', '--git-dir']).trim()), path.resolve(repo, '.git'));
    git(['config', 'user.name', 'tester']);
    git(['config', 'user.email', 'tester@example.invalid']);
    git(['add', '-A']);
    git(['commit', '-m', 'init']);

    const r = 시스템건강.재기({
      저장소: repo,
      공용: common,
      운영: path.join(tmp, 'ops'),
      보관함: path.join(tmp, 'vault'),
      기준날: '2026-12-01',
    });
    assert.equal(r.수집.문제수, 0);
    assert.equal(r.수집.항목[0].상태, '확인불가');
    assert.equal(r.수집.항목[0].이름.includes('secret'), false);
    assert.equal(r.지침.낡은곳.상태, '측정됨');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('재기 흠측정 — 최근 20편 밖의 옛 편도 누적 넘김에 센다', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-hum-'));
  try {
    const repo = path.join(tmp, 'repo');
    const common = path.join(tmp, 'common');
    const mkt = path.join(common, 'docs', '마케팅', '컷표영상');
    fs.mkdirSync(repo, { recursive: true });
    fs.mkdirSync(mkt, { recursive: true });

    // 22편 생성: 1번 편은 11-20에 기계 잡힘 뒤 넘김(20편 굴림 창 밖), 21·22번 편은 11-26 이후 넘김
    for (let i = 1; i <= 22; i++) {
      const n = String(i).padStart(2, '0');
      const epDir = path.join(mkt, `ep-${n}`);
      const postDir = path.join(epDir, '게시');
      fs.mkdirSync(postDir, { recursive: true });
      fs.writeFileSync(path.join(epDir, '컷표.json'), '{}\n');
      fs.writeFileSync(path.join(postDir, '준비.json'), '{}\n');
      const 날짜 = i <= 2 ? '2026-11-20' : i <= 20 ? '2026-11-22' : '2026-11-26';
      const 넘긴편 = i === 1 || i >= 21;
      const 검사줄들 = [
        JSON.stringify({
          때: `${날짜}T01:00:00Z`,
          길: '컷표영상',
          단계: '올리기 전',
          눈: '최종본검사',
          결과: 넘긴편 ? '걸림' : '통과',
          걸림: 넘긴편 ? [{ 등급: '걸림', 번호: 1, 규칙: 'r1', 글: '이유 없음' }] : [],
        }),
      ];
      fs.writeFileSync(path.join(postDir, '검사이력.jsonl'), 검사줄들.join('\n') + '\n');
      const 최종확인줄 = 넘긴편
        ? { 시각: `${날짜}T02:00:00Z`, 판: 'v1', 결과: '반려', 갈래: ['#1'] }
        : { 시각: `${날짜}T02:00:00Z`, 판: 'v1', 결과: '통과', 갈래: [] };
      fs.writeFileSync(path.join(postDir, '최종확인_이력.jsonl'), JSON.stringify(최종확인줄) + '\n');
    }

    const r = 시스템건강.재기({
      저장소: repo,
      공용: common,
      운영: path.join(tmp, 'ops'),
      보관함: path.join(tmp, 'vault'),
      기준날: '2026-12-01',
    });
    assert.equal(r.완성도.상태, '측정됨');
    const cut = r.완성도.길.컷표영상;
    assert.equal(cut.넘김, 3);
    assert.equal(cut.막기뒤넘김, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

const 파일쓰기 = (파일, 글) => { fs.mkdirSync(path.dirname(파일), { recursive: true }); fs.writeFileSync(파일, 글); };
const 시각맞추기 = (파일, iso) => { const t = new Date(iso); fs.utimesSync(파일, t, t); };

test('재기는 공용 마케팅을 한 번 읽고 네이티브를 끈 경우와 같은 전체 결과를 낸다', async t => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'health-marketing-')));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const 공용 = path.join(tmp, 'common');
  const root = path.join(공용, 'docs', '마케팅');
  const rel = 'synkbrief_sample_20261129';
  const 게시 = path.join(root, rel, '게시');
  const prep = { 브랜드: 'synkbrief' };
  const result = { 판: [{ 주소: 'https://instagram.com/p/example', 계정: 'sb-ig' }] };
  const final = { 시각: '2026-11-29T01:00:00Z', 결과: '통과' };
  const firstLine = '# 관문 못 넘음 (재미)';
  파일쓰기(path.join(root, rel, '기획.md'), firstLine);
  파일쓰기(path.join(root, rel, '컷표.json'), '[]');
  파일쓰기(path.join(게시, '준비.json'), JSON.stringify(prep));
  파일쓰기(path.join(게시, '게시결과.json'), JSON.stringify(result));
  파일쓰기(path.join(게시, '최종확인_이력.jsonl'), JSON.stringify(final));
  파일쓰기(path.join(root, 'sns-계정.json'), JSON.stringify({ accounts: { 'sb-ig': { dailyLine: 'synkbrief' } } }));
  파일쓰기(path.join(공용, 'docs', '_ops', '게시성과.jsonl'), JSON.stringify({
    kind: '판정', post: 'instagram:example', platform: 'instagram', point: '72h',
    publishedAt: '2026-11-29T02:00:00Z', multiple: { value: 4 },
  }));
  const 재기 = () => 시스템건강.재기({ 저장소: path.join(tmp, 'repo'), 공용, 운영: tmp, 보관함: tmp,
    기준날: '2026-12-01', 윈도예약조회: () => null });
  const 원본 = bridge.marketingScan;
  const scan = t.mock.method(bridge, 'marketingScan', opts =>
    원본({ ...opts, env: { SYNK_CORTEX_NATIVE: 'off' } }));
  const 기준 = 재기();
  assert.equal(기준.완성도.길.컷표영상.편수, 1);
  assert.equal(기준.속도.관문대조.못넘음3배이상, 1);
  assert.deepEqual(scan.mock.calls.map(c => c.arguments[0].mode), ['both', 'defect-ledger', 'post-perf-index']);
  const 비교 = (t, 스캔) => {
    scan.mock.resetCalls();
    scan.mock.mockImplementation(스캔);
    const read = t.mock.method(fs, 'readFileSync');
    const 실제 = 재기();
    assert.deepEqual(scan.mock.calls.map(c => c.arguments[0]), [{ root, mode: 'both' }]);
    assert.ok(!read.mock.calls.some(c => String(c.arguments[0]).startsWith(게시 + path.sep)));
    assert.deepEqual(실제, 기준);
    assert.equal(JSON.stringify(실제), JSON.stringify(기준));
  };
  await t.test('미리 읽은 두 목록을 그대로 쓴다', t => {
    비교(t, () => ({
      schemaVersion: 1, mode: 'both', root,
      postPerfFolders: [{ rel, prep, result, hasPlan: true, firstLine, urls: [[result.판[0].주소, 2]] }],
      defectLedgerFolders: [{ rel, prep, finals: [final], single: null, checks: null, legacy: {},
        blind: null, alternate: null, hasCuts: true }],
    }));
  });
  await t.test('Rust marketing-scan 실제 바이너리로 한 번만 잰다', t => {
    const pin = testPin(tmp);
    비교(t, opts => 원본({ ...opts, ...pin, env: { ...process.env, SYNK_CORTEX_NATIVE: 'require' } }));
    assert.equal(scan.mock.calls[0].result?.engine, 'rust');
  });
});

/** 수집 목록 하나로 재기를 돌려 id → 항목을 돌려준다. */
function 수집재기({ tmp, 목록, 기준날 = '2026-12-01', ...더 }) {
  const repo = path.join(tmp, 'repo');
  파일쓰기(path.join(repo, 'tools', '수집', '목록.json'), JSON.stringify({ 수집: 목록 }));
  const r = 시스템건강.재기({
    저장소: repo,
    공용: path.join(tmp, 'common'),
    운영: path.join(tmp, 'ops'),
    보관함: path.join(tmp, 'vault'),
    기준날,
    ...더,
  });
  return { r, 항목: Object.fromEntries(r.수집.항목.map((x) => [x.id, x])) };
}

test('GC25 — 엑스 수집은 날짜 폴더 이름이 아니라 기록.jsonl의 엑스 기록(없으면 엑스.json · 엑스.md)으로 가른다', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gc25-'));
  try {
    const 목록 = [{ id: '엑스', 이름: '엑스 수집', 읽는곳: '수요 스캔', 켜짐: true, 마지막: { 엑스기록: true } }];
    const 스캔 = path.join(tmp, 'common', '.tmp', '수요스캔');
    // 1) 당일 폴더만 있고 그 안에 엑스 기록 · 파일이 없으면 기록없음(예전에는 폴더 이름만 보고 정상)
    파일쓰기(path.join(스캔, '2026-12-01', '기록.jsonl'), `${JSON.stringify({ 도구: '유튜브', 때: '2026-12-01T09:00:00+09:00' })}\n`);
    파일쓰기(path.join(스캔, '2026-12-01', '엑스.json'), '');   // 크기 0은 기록으로 치지 않는다
    let { r, 항목 } = 수집재기({ tmp, 목록 });
    assert.equal(항목.엑스.상태, '기록없음');
    assert.equal(r.수집.문제수, 1);

    // 2) 도구가 엑스인 기록이 있으면 그 가장 늦은 유효한 때로 정상
    파일쓰기(path.join(스캔, '2026-11-30', '기록.jsonl'), [
      JSON.stringify({ 도구: '엑스', 때: '2026-11-29T08:00:00+09:00' }),
      JSON.stringify({ 도구: '엑스', 이어씀: true, 때: '2026-11-30T20:00:00+09:00' }),
      JSON.stringify({ 도구: '엑스', 때: '깨진 때' }),
      '깨진 줄',
    ].join('\n'));
    ({ 항목 } = 수집재기({ tmp, 목록 }));
    assert.equal(항목.엑스.상태, '정상');
    assert.equal(항목.엑스.경과일, 0.7);

    // 3) 가장 늦은 엑스 기록이 나흘을 넘으면 지연
    fs.rmSync(스캔, { recursive: true, force: true });
    파일쓰기(path.join(스캔, '2026-12-01', '기록.jsonl'), `${JSON.stringify({ 도구: '릴스', 때: '2026-12-01T09:00:00+09:00' })}\n`);
    파일쓰기(path.join(스캔, '2026-11-25', '기록.jsonl'), `${JSON.stringify({ 도구: '엑스', 때: '2026-11-25T09:00:00+09:00' })}\n`);
    ({ 항목 } = 수집재기({ tmp, 목록 }));
    assert.equal(항목.엑스.상태, '지연');
    assert.equal(항목.엑스.경과일, 6.1);

    // 4) 기록.jsonl에 엑스 기록이 없는 폴더는 비어 있지 않은 엑스.md 수정 시각으로 본다
    파일쓰기(path.join(스캔, '2026-11-29', '엑스.md'), '# 엑스 수집\n- 글 하나\n');
    시각맞추기(path.join(스캔, '2026-11-29', '엑스.md'), '2026-11-29T12:00:00+09:00');
    ({ 항목 } = 수집재기({ tmp, 목록 }));
    assert.equal(항목.엑스.상태, '정상');
    assert.equal(항목.엑스.경과일, 2);

    // 5) 날짜 폴더가 하나도 없으면 예전처럼 파일없음
    fs.rmSync(스캔, { recursive: true, force: true });
    fs.mkdirSync(스캔, { recursive: true });
    ({ 항목 } = 수집재기({ tmp, 목록 }));
    assert.equal(항목.엑스.상태, '파일없음');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('GC26 — 공모 보고서는 finder별 importedAt, Windows 예약은 산출물 · 상태 파일(또는 주입한 예약 조회)로 가르고 PowerShell은 부르지 않는다', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gc26-'));
  try {
    const 일 = (id, 마지막) => ({ id, 이름: id, 읽는곳: '공모 지도', 켜짐: true, 마지막 });
    const 목록 = [
      일('공모-그록', { 보고서: 'grok' }),
      일('공모-제미나이보고', { 보고서: 'gemini' }),
      일('공모-솔보고', { 보고서: 'sol' }),
      일('공모지도', { 윈도예약: 'SYNK 공모 지도 갱신' }),
      일('공모자격', { 윈도예약: 'SYNK 공모 자격 확인' }),
      일('서울하루', { 윈도예약: 'SYNK 서울 하루 자료 재확인' }),
      일('기타A', { 윈도예약: 'SYNK 기타 A' }),
      일('기타B', { 윈도예약: 'SYNK 기타 B' }),
      일('기타C', { 윈도예약: 'SYNK 기타 C' }),
      일('기타D', { 윈도예약: 'SYNK 기타 D' }),
    ];
    const 지원 = path.join(tmp, 'vault', '지원사업');
    const 보고서 = (번호, reportId, importedAt, finder) => 파일쓰기(path.join(지원, '그록공모전', `report-${String(번호).repeat(64)}.json`), JSON.stringify({
      schema: 'synk-grok-contests-v1', reportId, ...(finder ? { finder } : {}), reports: ['원문'], importedAt,
      items: [{ title: `공고 ${번호}`, officialUrl: `https://example.com/${번호}` }],
    }));
    보고서(1, '2026-11-28_0830', '2026-11-28T00:40:00.000Z');
    보고서(2, '2026-11-30_0830', '2026-11-30T01:00:00.000Z');   // grok 최신 → 1.1일
    보고서(3, '2026-11-20_2000', '2026-11-20T12:00:00.000Z', 'gemini');
    파일쓰기(path.join(지원, '공모지도.html'), '<html></html>');
    시각맞추기(path.join(지원, '공모지도.html'), '2026-11-30T12:00:00+09:00');
    파일쓰기(path.join(지원, '자격판정.json'), '{}');
    시각맞추기(path.join(지원, '자격판정.json'), '2026-11-20T12:00:00+09:00');
    const 서울파일 = path.join(tmp, 'ops', 'output', '크레딧작업', '서울하루재확인', '마지막확인.json');
    파일쓰기(서울파일, JSON.stringify({ 이름: '서울하루재확인', 상태: '실패', 이유: '모델 오류', 시각: '2026-12-01T01:30:00.000Z' }));

    const 조회한것 = [];
    const 윈도예약조회 = (이름) => {
      조회한것.push(이름);
      return {
        'SYNK 기타 A': { 마지막: '2026-11-30T20:00:00+09:00', 결과: 0 },
        'SYNK 기타 B': { 없음: true },
        'SYNK 기타 C': { 마지막: '2026-12-01T05:00:00+09:00', 결과: 1 },
        'SYNK 기타 D': { 마지막: '2026-11-20T05:00:00+09:00', 결과: 267009 },
      }[이름];
    };
    let { r, 항목 } = 수집재기({ tmp, 목록, 윈도예약조회 });
    assert.deepEqual([항목['공모-그록'].상태, 항목['공모-그록'].경과일], ['정상', 1.1]);
    assert.equal(항목['공모-제미나이보고'].상태, '지연');
    assert.equal(항목['공모-솔보고'].상태, '기록없음');
    assert.deepEqual([항목.공모지도.상태, 항목.공모지도.경과일], ['정상', 1]);
    assert.equal(항목.공모자격.상태, '지연');
    assert.equal(항목.서울하루.상태, '실패');
    assert.equal(항목.기타A.상태, '정상');
    assert.equal(항목.기타B.상태, '기록없음');
    assert.equal(항목.기타C.상태, '실패');
    assert.equal(항목.기타D.상태, '지연', '267009(아직 도는 중)는 실패로 치지 않는다');
    assert.deepEqual(조회한것.sort(), ['SYNK 기타 A', 'SYNK 기타 B', 'SYNK 기타 C', 'SYNK 기타 D'], '산출물을 아는 예약은 로컬 파일로 먼저 가른다');
    assert.equal(r.수집.문제수, 7);

    // 서울하루: 실패가 아니면 시각으로 정상 · 지연, 상태 파일이 없으면 크레딧 작업 방이 있을 때 기록없음. 예약 조회를 주지 않으면 그 밖의 예약은 확인불가
    파일쓰기(서울파일, JSON.stringify({ 상태: '할일없음', 시각: '2026-12-01T01:30:00.000Z' }));
    fs.rmSync(path.join(지원, '자격판정.json'));
    ({ 항목 } = 수집재기({ tmp, 목록 }));
    assert.deepEqual([항목.서울하루.상태, 항목.서울하루.경과일], ['정상', 0.1]);
    assert.equal(항목.공모자격.상태, '파일없음');
    assert.equal(항목.기타A.상태, '확인불가');
    파일쓰기(서울파일, JSON.stringify({ 상태: '완료', 시각: '2026-11-25T01:30:00.000Z' }));
    ({ 항목 } = 수집재기({ tmp, 목록 }));
    assert.equal(항목.서울하루.상태, '지연');
    fs.rmSync(서울파일);
    ({ 항목 } = 수집재기({ tmp, 목록 }));
    assert.equal(항목.서울하루.상태, '기록없음');

    // 지원사업 · 크레딧 작업 폴더가 없으면 예전처럼 확인불가
    fs.rmSync(path.join(tmp, 'vault'), { recursive: true, force: true });
    fs.rmSync(path.join(tmp, 'ops'), { recursive: true, force: true });
    ({ r, 항목 } = 수집재기({ tmp, 목록 }));
    for (const id of ['공모-그록', '공모-솔보고', '공모지도', '공모자격', '서울하루', '기타A']) assert.equal(항목[id].상태, '확인불가', id);
    assert.equal(r.수집.문제수, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('rsi-opt GA2 — 서울하루 마지막확인.json이 빈 객체 · 상태나 시각이 빈 기록이면 수정 시각만으로 정상을 내지 않고, 주입한 예약 조회의 실패를 따른다', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ga2-'));
  try {
    const 목록 = [{ id: '서울하루', 이름: '서울하루', 읽는곳: '공모 지도', 켜짐: true, 마지막: { 윈도예약: 'SYNK 서울 하루 자료 재확인' } }];
    const 서울파일 = path.join(tmp, 'ops', 'output', '크레딧작업', '서울하루재확인', '마지막확인.json');
    const 조회한것 = [];
    const 실패조회 = (이름) => { 조회한것.push(이름); return { 마지막: '2026-12-01T05:00:00+09:00', 결과: 1 }; };

    // 1) 빈 객체: 파일 수정 시각이 방금이어도 정상이 아니다. 예약 조회가 없으면 확인불가로 남고 문제수에 들지 않는다
    파일쓰기(서울파일, '{}');
    시각맞추기(서울파일, '2026-12-01T09:00:00+09:00');
    let { r, 항목 } = 수집재기({ tmp, 목록 });
    assert.deepEqual([항목.서울하루.상태, 항목.서울하루.경과일], ['확인불가', null]);
    assert.equal(r.수집.문제수, 0);

    // 2) 같은 빈 객체에서 예약 조회가 실패를 돌려주면 실패로 판정하고 문제수에 든다
    ({ r, 항목 } = 수집재기({ tmp, 목록, 윈도예약조회: 실패조회 }));
    assert.equal(항목.서울하루.상태, '실패');
    assert.equal(r.수집.문제수, 1);
    assert.deepEqual(조회한것, ['SYNK 서울 하루 자료 재확인']);

    // 3) 상태가 비었거나 공백뿐인 기록 · 정상 상태인데 시각이 깨진 기록 · 깨진 JSON도 파일로 정하지 않고 예약 조회로 넘긴다
    for (const 글 of [
      JSON.stringify({ 상태: '', 시각: '2026-12-01T01:30:00.000Z' }),
      JSON.stringify({ 상태: '  ', 시각: '2026-12-01T01:30:00.000Z' }),
      JSON.stringify({ 상태: '끝', 시각: '' }),
      JSON.stringify({ 상태: '끝' }),
      JSON.stringify({ 상태: '끝', 시각: '깨진 시각' }),
      '[]',
      '{깨진 JSON',
    ]) {
      파일쓰기(서울파일, 글);
      시각맞추기(서울파일, '2026-12-01T09:00:00+09:00');
      assert.equal(수집재기({ tmp, 목록 }).항목.서울하루.상태, '확인불가', 글);
      assert.equal(수집재기({ tmp, 목록, 윈도예약조회: 실패조회 }).항목.서울하루.상태, '실패', 글);
    }

    // 4) 실패 계열 상태는 시각이 없어도 파일로 실패를 정하고(경과일 null) 예약 조회는 부르지 않는다
    조회한것.length = 0;
    파일쓰기(서울파일, JSON.stringify({ 상태: '키없음' }));
    ({ 항목 } = 수집재기({ tmp, 목록, 윈도예약조회: 실패조회 }));
    assert.deepEqual([항목.서울하루.상태, 항목.서울하루.경과일], ['실패', null]);
    assert.deepEqual(조회한것, []);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('GC27 — 지난 --기준날의 관문 대조는 그 시각 기준 최근 일수 안에 나간 게시물만 넣고, 그 뒤의 게시물은 뺀다', () => {
  const 관문cli = require('../tools/관문대조.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gc27-'));
  const 원래 = 관문cli.판정목록;
  try {
    const common = path.join(tmp, 'common');
    파일쓰기(path.join(common, 'docs', '_ops', '게시성과.jsonl'), '');
    const 마케팅 = path.join(common, 'docs', '마케팅');
    파일쓰기(path.join(마케팅, 'sns-계정.json'), JSON.stringify({ accounts: { 'sb-ig': { dailyLine: 'synkbrief' } } }));
    const 편들 = {
      synkbrief_past_20260925: '2026-09-25T10:00:00+09:00',     // 기준(10-01) 14일 안 → 넣는다
      synkbrief_old_20260901: '2026-09-01T10:00:00+09:00',      // 기준 14일 밖 → 뺀다
      synkbrief_future_20261130: '2026-11-30T10:00:00+09:00',   // 기준 뒤 → 뺀다(예전에는 오늘 기준이라 섞였다)
    };
    const folders = new Map();
    for (const name of Object.keys(편들)) {
      // 미래 편은 못 넘은 자리를 달리 적어, 오늘 기준으로 자르던 예전 계산이면 자리상위가 바뀌어 걸리게 한다
      파일쓰기(path.join(마케팅, name, '기획.md'), name.includes('future') ? '# 편 · 관문 못 넘음 (같아 보임)\n' : '# 편 · 관문 못 넘음 (재미)\n');
      folders.set(name, { dir: path.join(마케팅, name) });
    }
    const judgments = Object.entries(편들).map(([folder, publishedAt], i) => ({
      post: `p${i}`, folder, account: 'sb-ig', platform: 'instagram', point: '72h', publishedAt, multiple: { value: 4 + i },
    }));
    관문cli.판정목록 = () => ({ judgments, index: { folders } });
    const r = 시스템건강.재기({ 저장소: path.join(tmp, 'repo'), 공용: common, 운영: path.join(tmp, 'ops'), 보관함: path.join(tmp, 'vault'), 기준날: '2026-10-01' });
    assert.equal(r.속도.관문대조.상태, '측정됨');
    assert.equal(r.속도.관문대조.전체편수, 1);
    assert.equal(r.속도.관문대조.못넘음3배이상, 1);
    assert.deepEqual(r.속도.관문대조.자리상위, [{ 자리: '재미', 수: 1 }]);
  } finally {
    관문cli.판정목록 = 원래;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('GA5 — 다듬기는 가릴 것이 없는 요약 문구를 빈 글로 버리지 않고 그대로 돌려준다(되풀이 호출도 같다)', () => {
  const 문구들 = [
    '제작절차.md에서 기한이 지난 슬롯 11-10~14 한정 문구 2건을 정리했습니다.',
    'docs/현장노트/AI_CLI.md 중복 문단 1건 정리 (군살 3건 → 1건)',
    '수집 「공모 지도 갱신」 연결 및 복구',
  ];
  for (let 차례 = 0; 차례 < 3; 차례++) {
    for (const s of 문구들) {
      const 나온 = 시스템건강.다듬기(s, 160);
      assert.notEqual(나온, '');
      assert.equal(나온, s);
    }
  }
  assert.equal(시스템건강.다듬기('  여러   칸   공백  ', 40), '여러 칸 공백');
  assert.equal(시스템건강.다듬기('가'.repeat(50), 10), '가'.repeat(10));
});

test('GB8 — 자동화 노드로 옮긴 공모지도 · 공모자격(마지막.보는곳)도 PC 산출물이 없거나 사흘 넘게 낡으면 문제로 센다', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gb8-'));
  try {
    const 일 = (id) => ({ id, 이름: id, 읽는곳: '공모 지도', 켜짐: true, 주기: { 글: '매일' }, 마지막: { 보는곳: `자동화 노드 synk-ops-${id}` } });
    const 목록 = [일('공모지도'), 일('공모자격')];
    const 지원 = path.join(tmp, 'vault', '지원사업');
    fs.mkdirSync(지원, { recursive: true });
    // 1) 둘 다 없음 → 파일없음 2개가 문제수에 잡힌다
    let { r, 항목 } = 수집재기({ tmp, 목록 });
    assert.deepEqual([항목.공모지도.상태, 항목.공모자격.상태], ['파일없음', '파일없음']);
    assert.equal(r.수집.문제수, 2);
    // 2) 지도는 하루 전(정상), 자격판정은 사흘 넘게 낡음(지연)
    파일쓰기(path.join(지원, '공모지도.html'), '<html></html>');
    시각맞추기(path.join(지원, '공모지도.html'), '2026-11-30T12:00:00+09:00');
    파일쓰기(path.join(지원, '자격판정.json'), '{}');
    시각맞추기(path.join(지원, '자격판정.json'), '2026-11-27T12:00:00+09:00');
    ({ r, 항목 } = 수집재기({ tmp, 목록 }));
    assert.deepEqual([항목.공모지도.상태, 항목.공모지도.경과일], ['정상', 1]);
    assert.equal(항목.공모자격.상태, '지연');
    assert.equal(r.수집.문제수, 1);
    // 3) 그 밖의 보는곳 일은 예전처럼 확인불가(문제로 세지 않음)
    ({ r, 항목 } = 수집재기({ tmp, 목록: [{ ...일('다른일'), id: '다른일' }] }));
    assert.equal(항목.다른일.상태, '확인불가');
    assert.equal(r.수집.문제수, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('GC6 — 공모지도 · 공모자격 산출물은 SYNK_GRANTS_DIR이 있으면 그 자리에서 본다(윈도예약 · 보는곳 두 갈래 모두)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gc6-'));
  const 앞값 = process.env.SYNK_GRANTS_DIR;
  try {
    const 일 = (id, 마지막) => ({ id, 이름: id, 읽는곳: '공모 지도', 켜짐: true, 주기: { 글: '매일' }, 마지막 });
    const 따로 = path.join(tmp, 'grants');
    파일쓰기(path.join(따로, '공모지도.html'), '<html></html>');
    시각맞추기(path.join(따로, '공모지도.html'), '2026-11-30T12:00:00+09:00');
    파일쓰기(path.join(따로, '자격판정.json'), '{}');
    시각맞추기(path.join(따로, '자격판정.json'), '2026-11-30T12:00:00+09:00');
    fs.mkdirSync(path.join(tmp, 'vault', '지원사업'), { recursive: true });   // 보관함 기본 자리는 비어 있다
    const 갈래들 = [
      [일('공모지도', { 보는곳: '자동화 노드 synk-ops-contest-map' }), 일('공모자격', { 보는곳: '자동화 노드 synk-ops-contest-elig' })],
      [일('공모지도', { 윈도예약: 'SYNK 공모 지도 갱신' }), 일('공모자격', { 윈도예약: 'SYNK 공모 자격 확인' })],
    ];
    for (const 목록 of 갈래들) {
      delete process.env.SYNK_GRANTS_DIR;
      let { 항목 } = 수집재기({ tmp, 목록, 윈도예약조회: () => undefined });
      assert.deepEqual([항목.공모지도.상태, 항목.공모자격.상태], ['파일없음', '파일없음'], '환경변수가 없으면 보관함 기본 자리');
      process.env.SYNK_GRANTS_DIR = 따로;
      ({ 항목 } = 수집재기({ tmp, 목록, 윈도예약조회: () => undefined }));
      assert.deepEqual([항목.공모지도.상태, 항목.공모지도.경과일, 항목.공모자격.상태], ['정상', 1, '정상']);
    }
  } finally {
    if (앞값 === undefined) delete process.env.SYNK_GRANTS_DIR; else process.env.SYNK_GRANTS_DIR = 앞값;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
