'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 시스템건강 = require('../tools/시스템건강.js');
const 자기관문 = require('../tools/lib/자기개선관문.js');

test('다듬기 — 홈 경로, 토큰, 이메일을 가린다', () => {
  const 집 = os.homedir();
  const 입력 = `${집}\\secret\\a.txt user@example.com sk-ant-api03-secretvalue123456`;
  const 출력 = 시스템건강.다듬기(입력, 300);
  assert.equal(출력.includes(집), false);
  assert.equal(출력.includes('user@example.com'), false);
  assert.equal(출력.includes('sk-ant-api03'), false);
});

test('만료범위인가 — 단순 과거 사건 기록은 건너뛰고 한시 규칙만 잡는다', () => {
  const 기준날 = '2026-12-01';
  assert.equal(자기관문.만료범위인가('- 증상: 11-08~12 실험에서 오류가 났다.', 기준날, 'docs/현장노트/AI_CLI.md'), false);
  assert.equal(자기관문.만료범위인가('- 11-15~18에 16회차가 멈췄다.', 기준날, 'docs/현장노트/AI_CLI.md'), false);
  assert.equal(자기관문.만료범위인가('- 슬롯 11-10~14 편에만 미흡 시 다시 검수한다.', 기준날, 'docs/마케팅/기획장부/제작절차.md'), true);
  assert.equal(자기관문.만료범위인가('- 슬롯 11-10~14 편을 실행한다.', 기준날, 'docs/마케팅/기획장부/제작절차.md'), false);
  assert.equal(자기관문.만료범위인가('- 11-10~14 적용한 우회는 지금도 반드시 유지한다.', 기준날, 'docs/마케팅/기획장부/제작절차.md'), false);
  assert.equal(자기관문.만료범위인가('- 11-10~14 적용함. 결과 기록을 함께 남겼다.', 기준날, 'docs/마케팅/기획장부/제작절차.md'), false);
  assert.equal(자기관문.만료범위인가('- 2026-07-02~01-15까지만 임시로 적용한다.', '2026-07-03', 'docs/마케팅/기획장부/제작절차.md'), false);
  assert.equal(자기관문.만료범위인가('- 2026-07-02~01-15까지 적용한다.', '2026-07-03', 'docs/마케팅/기획장부/제작절차.md'), false);
  assert.equal(자기관문.만료범위인가('- 2026-07-02~01-15전까지만 예외로 둔다.', '2026-07-03', 'docs/마케팅/기획장부/제작절차.md'), false);
  assert.equal(자기관문.만료범위인가('- 2025-12-20~01-05 한정 규칙이다.', '2025-12-25', 'docs/마케팅/기획장부/제작절차.md'), false);
  assert.equal(자기관문.만료범위인가('- 2025-12-20~01-05 한정 규칙이다.', '2026-01-10', 'docs/마케팅/기획장부/제작절차.md'), true);
  assert.equal(자기관문.만료범위인가('- 13-40까지만 임시 예외로 둔다.', 기준날, 'docs/마케팅/기획장부/제작절차.md'), false);
  assert.equal(자기관문.만료범위인가('- 11-20까지만 임시 예외로 둔다.', 기준날, 'docs/마케팅/기획장부/제작절차.md'), true);
  assert.equal(자기관문.만료범위인가('- 12-01~05 편만 예외다.', 기준날, 'docs/마케팅/기획장부/제작절차.md'), false);
  // CC1/GC12: 소수(10.5~11만·버전 1.2) 및 유효기간 혼재 줄 제외
  assert.equal(자기관문.만료범위인가('- 조회 10.5~11만 넘는 편만 참고한다.', '2026-12-02', 'docs/현장노트/a.md'), false);
  assert.equal(자기관문.만료범위인가('- 버전 1.2까지만 쓰던 옵션이다.', '2026-12-02', 'docs/현장노트/a.md'), false);
  assert.equal(자기관문.만료범위인가('- 2026-11-20까지만 A, 2026-12-10까지만 B 게시.', '2026-12-02', 'docs/현장노트/a.md'), false);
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

test('비교하기 — v2 판번호·미커밋·조상아님 보류, 영상 넘김 귀속 자동되돌리기, 외부 변화 전역경고 분리', () => {
  const 앞 = {
    version: 2,
    지침: {
      머리커밋: 'a'.repeat(40),
      작업본깨끗: true,
      물러난표해시: 'a1b2c3d4e5f60708',
      읽히는해시: '1122334455667788',
      문서해시: { 'docs/현장노트/a.md': 'blob-a1', 'docs/현장노트/b.md': 'blob-b1', 'docs/마케팅/기획장부/제작절차.md': 'blob-p1' },
      낡은곳: { 상태: '측정됨', 읽히는수: 10, 물러남수: 1, 사라짐수: 0, 저장소물러남수: 1, 저장소사라짐수: 0, 문서별: { 'docs/현장노트/a.md': 0, 'docs/현장노트/b.md': 0 } },
      만료문구: [],
      허용깨진길: [],
    },
    완성도: {
      상태: '측정됨',
      평균첫판통과율: 80,
      전체넘김: 2,
      막기뒤넘김: 0,
      길: { 컷표영상: { 넘김: 2, 막기뒤넘김: 0 }, 그래픽: { 넘김: 0, 막기뒤넘김: 0 }, LAB: { 넘김: 0, 막기뒤넘김: 0 } },
    },
  };
  assert.equal(시스템건강.비교하기(앞, structuredClone(앞), { 경로들: ['docs/현장노트/a.md'] }).판정, '유지');

  // B-3: 옛 판(version 1) 스냅샷과 비교 시 관찰중 보류
  const 옛판 = { ...structuredClone(앞), version: 1 };
  assert.equal(시스템건강.비교하기(옛판, structuredClone(앞), { 경로들: ['docs/마케팅/기획장부/제작절차.md'] }).판정, '관찰중');

  // B: 미커밋 변경, 작업본 상태 불명(null), 머리커밋 누락, 또는 반영 커밋 조상 아님 시 관찰중 보류(GB10/CB4)
  const 더러운앞 = structuredClone(앞);
  더러운앞.지침.작업본깨끗 = false;
  assert.equal(시스템건강.비교하기(더러운앞, structuredClone(앞), { 경로들: ['docs/마케팅/기획장부/제작절차.md'] }).판정, '관찰중');
  const 더러운뒤 = structuredClone(앞);
  더러운뒤.지침.작업본깨끗 = false;
  assert.equal(시스템건강.비교하기(앞, 더러운뒤, { 경로들: ['docs/마케팅/기획장부/제작절차.md'] }).판정, '관찰중');
  const 불명뒤 = structuredClone(앞);
  불명뒤.지침.작업본깨끗 = null;
  assert.equal(시스템건강.비교하기(앞, 불명뒤, { 경로들: ['docs/마케팅/기획장부/제작절차.md'] }).판정, '관찰중');
  const 머리없음뒤 = structuredClone(앞);
  머리없음뒤.지침.머리커밋 = null;
  assert.equal(시스템건강.비교하기(앞, 머리없음뒤, { 경로들: ['docs/마케팅/기획장부/제작절차.md'] }).판정, '관찰중');
  assert.equal(시스템건강.비교하기(앞, structuredClone(앞), { 경로들: ['docs/마케팅/기획장부/제작절차.md'], 커밋이조상아님: true }).판정, '관찰중');

  // B-1: 고친 문서 해시가 후blob 그대로인데 외부 변경으로 깨진 길이 늘면 전역경고 + 유지(자동 되돌리기 없음)
  const 외부깨짐 = structuredClone(앞);
  외부깨짐.지침.허용깨진길 = [{ 경로: 'docs/현장노트/a.md', 줄: 4, 길: 'moved.md' }];
  const r외부 = 시스템건강.비교하기(앞, 외부깨짐, { 경로들: ['docs/현장노트/a.md'], 후blob: { 'docs/현장노트/a.md': 'blob-a1' } });
  assert.equal(r외부.판정, '유지');
  assert.equal(r외부.전역경고, true);

  // 다른 커밋이 후blob을 바꿨으면 유지(GA4: 변화.뒤에바뀐문서 및 까닭 검증)
  const 사람수정 = structuredClone(앞);
  사람수정.지침.문서해시['docs/현장노트/a.md'] = 'blob-human';
  const r사람 = 시스템건강.비교하기(앞, 사람수정, { 경로들: ['docs/현장노트/a.md'], 후blob: { 'docs/현장노트/a.md': 'blob-a1' } });
  assert.equal(r사람.판정, '유지');
  assert.deepEqual(r사람.변화.뒤에바뀐문서, ['docs/현장노트/a.md']);
  assert.match(r사람.까닭, /이미 변경됨/);

  // GB11: 함께 고친 현장노트만 외부 변경되고 제작절차.md는 후blob 그대로면 영상 넘김 검증을 건너뛰지 않는다
  const 혼합외부 = structuredClone(앞);
  혼합외부.지침.문서해시['docs/현장노트/a.md'] = 'blob-human';
  혼합외부.완성도.길.컷표영상 = {
    넘김: 4,
    막기뒤넘김: 0,
    넘김시각들: [
      { 때: '2026-11-25T01:00:00Z', 막은뒤: false },
      { 때: '2026-11-26T01:00:00Z', 막은뒤: false },
    ],
  };
  const r혼합 = 시스템건강.비교하기(앞, 혼합외부, {
    경로들: ['docs/마케팅/기획장부/제작절차.md', 'docs/현장노트/a.md'],
    후blob: { 'docs/마케팅/기획장부/제작절차.md': 'blob-p1', 'docs/현장노트/a.md': 'blob-a1' },
    끝: '2026-11-24T00:00:00Z',
  });
  assert.equal(r혼합.판정, '되돌리기필요');

  // 측정 체크아웃이 바탕blob과 같고 아직 반영 커밋을 받지 않았다면 관찰중
  assert.equal(시스템건강.비교하기(앞, 앞, {
    경로들: ['docs/현장노트/a.md'],
    바탕blob: { 'docs/현장노트/a.md': 'blob-a1' },
    후blob: { 'docs/현장노트/a.md': 'blob-a2' },
  }).판정, '관찰중');

  // 낡은곳이 확인불가인 현장노트 스냅샷은 관찰중을 돌려줘 8~9일차 재검증 기회를 남긴다
  const 확인불가스냅샷 = structuredClone(앞);
  확인불가스냅샷.지침.낡은곳 = { 상태: '확인불가' };
  assert.equal(시스템건강.비교하기(앞, 확인불가스냅샷, { 경로들: ['docs/현장노트/a.md'] }).판정, '관찰중');

  // 제작절차 수정 뒤 그래픽·LAB 넘김 증가는 무시하고 컷표영상 넘김 귀속만 되돌린다
  const 그래픽넘김만증가 = structuredClone(앞);
  그래픽넘김만증가.완성도.전체넘김 = 6;
  그래픽넘김만증가.완성도.길.컷표영상.넘김시각들 = [];
  그래픽넘김만증가.완성도.길.그래픽.넘김 = 4;
  그래픽넘김만증가.완성도.길.LAB.넘김 = 3;
  assert.equal(시스템건강.비교하기(앞, 그래픽넘김만증가, { 경로들: ['docs/마케팅/기획장부/제작절차.md'], 끝: '2026-11-24T00:00:00Z' }).판정, '유지');

  // GC6/GC7/GC8: 제작절차 삭제 시 유지, 시각목록 부재 시 관찰중 보류, 측정 이후(12-15) 넘김 제외
  const 절차삭제 = structuredClone(앞);
  delete 절차삭제.지침.문서해시['docs/마케팅/기획장부/제작절차.md'];
  assert.equal(시스템건강.비교하기(앞, 절차삭제, {
    경로들: ['docs/마케팅/기획장부/제작절차.md'], 후blob: { 'docs/마케팅/기획장부/제작절차.md': 'blob-p1' }, 끝: '2026-11-24T00:00:00Z',
  }).판정, '유지');
  assert.equal(시스템건강.비교하기(앞, structuredClone(앞), { 경로들: ['docs/마케팅/기획장부/제작절차.md'], 끝: '2026-11-24T00:00:00Z' }).판정, '관찰중');
  const 측정이후영상 = structuredClone(앞);
  측정이후영상.기준날 = '2026-12-09';
  측정이후영상.시각 = '2026-12-09T03:40:00+09:00';
  측정이후영상.완성도.길.컷표영상 = {
    넘김: 4, 막기뒤넘김: 0,
    넘김시각들: [{ 때: '2026-12-15T01:00:00Z', 막은뒤: false }, { 때: '2026-12-16T01:00:00Z', 막은뒤: false }],
  };
  assert.equal(시스템건강.비교하기(앞, 측정이후영상, { 경로들: ['docs/마케팅/기획장부/제작절차.md'], 끝: '2026-12-02T00:00:00Z' }).판정, '유지');

  const 영상넘김증가 = structuredClone(앞);
  영상넘김증가.완성도.길.컷표영상.넘김 = 4;
  const 반영전영상넘김 = structuredClone(영상넘김증가);
  반영전영상넘김.완성도.길.컷표영상.넘김시각들 = [
    { 때: '2026-11-20T01:00:00Z', 막은뒤: false },
    { 때: '2026-11-21T01:00:00Z', 막은뒤: false },
  ];
  assert.equal(시스템건강.비교하기(앞, 반영전영상넘김, { 경로들: ['docs/마케팅/기획장부/제작절차.md'], 끝: '2026-11-24T00:00:00Z' }).판정, '유지');

  const 반영후영상넘김 = structuredClone(영상넘김증가);
  반영후영상넘김.완성도.길.컷표영상.넘김시각들 = [
    { 때: '2026-11-25T01:00:00Z', 막은뒤: false },
    { 때: '2026-11-26T01:00:00Z', 막은뒤: false },
  ];
  assert.equal(시스템건강.비교하기(앞, 반영후영상넘김, { 경로들: ['docs/마케팅/기획장부/제작절차.md'], 끝: '2026-11-24T00:00:00Z' }).판정, '되돌리기필요');

  // GB3: 옛 넘김(11-20/11-21)에 뒤늦은 이력첫때(12-05)가 달려도 더 이른 때를 우선해 유지한다
  const 늦은이력영상 = structuredClone(영상넘김증가);
  늦은이력영상.완성도.길.컷표영상.넘김시각들 = [
    { 때: '2026-11-20T01:00:00Z', 편시작때: '2026-12-05T00:00:00Z', 막은뒤: false },
    { 때: '2026-11-21T01:00:00Z', 편시작때: '2026-12-05T00:00:00Z', 막은뒤: false },
  ];
  assert.equal(시스템건강.비교하기(앞, 늦은이력영상, { 경로들: ['docs/마케팅/기획장부/제작절차.md'], 끝: '2026-11-24T00:00:00Z' }).판정, '유지');

  // CB1: 앞·뒤 넘김 총합 차가 0이어도 반영 이후 넘김 2건이 있으면 되돌리기필요
  const 순증영영상넘김 = structuredClone(반영후영상넘김);
  순증영영상넘김.완성도.길.컷표영상.넘김 = 2;
  assert.equal(시스템건강.비교하기(앞, 순증영영상넘김, { 경로들: ['docs/마케팅/기획장부/제작절차.md'], 끝: '2026-11-24T00:00:00Z' }).판정, '되돌리기필요');

  const 전역급락 = structuredClone(앞);
  전역급락.완성도.평균첫판통과율 = 60;
  const r = 시스템건강.비교하기(앞, 전역급락, { 경로들: ['docs/현장노트/a.md'] });
  assert.equal(r.판정, '유지');
  assert.equal(r.전역경고, true);
});

test('재기 — 기록.jsonl 없을 때 기록없음 오탐을 내지 않고 --비교 전역 경고를 출력한다', () => {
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
    assert.equal(r.지침.작업본깨끗, true);
    assert.match(r.지침.머리커밋, /^[0-9a-f]{40}$/);

    // 무관한 마케팅 md와 결정.md 행이 추가되어도 읽히는해시·물러난표해시는 변하지 않는다
    const 앞읽히는해시 = r.지침.읽히는해시;
    const 앞물러난표해시 = r.지침.물러난표해시;
    fs.mkdirSync(path.join(repo, 'docs', '마케팅', '일지'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'docs', '마케팅', '일지', '2026-12-01.md'), '# 일지\n');
    fs.appendFileSync(path.join(repo, 'docs', '_ops', '결정.md'), '| 2026-12-01 | 결정 행 추가 |\n');
    git(['add', 'docs/마케팅/일지/2026-12-01.md', 'docs/_ops/결정.md']);
    git(['commit', '-m', 'marketing log and decision row']);
    const r2 = 시스템건강.재기({ 저장소: repo, 공용: common, 운영: path.join(tmp, 'ops'), 보관함: path.join(tmp, 'vault'), 기준날: '2026-12-01' });
    assert.equal(r2.지침.읽히는해시, 앞읽히는해시);
    assert.equal(r2.지침.물러난표해시, 앞물러난표해시);

    const 앞파일 = path.join(tmp, 'front.json');
    const 앞스냅 = structuredClone(r2);
    앞스냅.지침.낡은곳.저장소물러남수 = 0;
    앞스냅.지침.낡은곳.저장소사라짐수 = 0;
    fs.writeFileSync(앞파일, JSON.stringify(앞스냅));
    const out = execFileSync(process.execPath, [
      path.join(__dirname, '..', 'tools', '시스템건강.js'),
      '--저장소', repo,
      '--공용', common,
      '--운영', path.join(tmp, 'ops'),
      '--보관함', path.join(tmp, 'vault'),
      '--기준날', '2026-12-01',
      '--비교', 앞파일,
    ], { env: 깨끗한Git환경, encoding: 'utf8' });
    assert.match(out, /## 비교 판정/);
    assert.match(out, /- 전역 경고:/);
    assert.match(out, /- 참고:/);

    // GB13: CLI --비교에 --기록을 함께 넘기면 경로별 국소 비교 분기로 판정한다
    const 기록파일 = path.join(tmp, 'rec.json');
    fs.writeFileSync(기록파일, JSON.stringify({
      경로들: ['docs/마케팅/기획장부/제작절차.md'],
      반영시각: '2026-11-24T00:00:00Z',
    }));
    앞스냅.완성도 = { 상태: '측정됨', 평균첫판통과율: 80, 길: { 컷표영상: { 넘김: 0, 막기뒤넘김: 0 } } };
    fs.writeFileSync(앞파일, JSON.stringify(앞스냅));
    const recOut = execFileSync(process.execPath, [
      path.join(__dirname, '..', 'tools', '시스템건강.js'),
      '--저장소', repo,
      '--공용', common,
      '--운영', path.join(tmp, 'ops'),
      '--보관함', path.join(tmp, 'vault'),
      '--기준날', '2026-12-01',
      '--비교', 앞파일,
      '--기록', 기록파일,
    ], { env: 깨끗한Git환경, encoding: 'utf8' });
    assert.match(recOut, /관찰중: 제작절차 수정 뒤 영상 완성도 지표가 아직 측정되지 않았다/);

    // GC11: --저장과 --비교가 같은 경로이면 기존 파일을 덮지 않고 오류 종료한다
    const { spawnSync } = require('node:child_process');
    const sameRes = spawnSync(process.execPath, [
      path.join(__dirname, '..', 'tools', '시스템건강.js'),
      '--저장소', repo, '--공용', common, '--운영', path.join(tmp, 'ops'), '--보관함', path.join(tmp, 'vault'),
      '--저장', 앞파일, '--비교', 앞파일,
    ], { env: 깨끗한Git환경, encoding: 'utf8' });
    assert.equal(sameRes.status, 1);

    // GB10: 미추적 현장노트 파일이 있으면 작업본깨끗=false로 기록한다
    fs.mkdirSync(path.join(repo, 'docs', '현장노트'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'docs', '현장노트', 'untracked.md'), '# 미추적\n');
    const rUntracked = 시스템건강.재기({
      저장소: repo,
      공용: common,
      운영: path.join(tmp, 'ops'),
      보관함: path.join(tmp, 'vault'),
      기준날: '2026-12-01',
    });
    assert.equal(rUntracked.지침.작업본깨끗, false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('재기 흠측정 — 20편 굴림 창 밖 옛 편과 뒤늦은 이력첫때에서도 누적 넘김과 더 이른 시각을 반영한다', () => {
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
    assert.equal(cut.넘김시각들.length, 3);
    const ep1Skip = cut.넘김시각들.find((x) => x.때 === '2026-11-20T02:00:00Z');
    assert.ok(ep1Skip, '20편 굴림 창 밖 옛 편 넘김도 누락되면 안 된다');
    assert.equal(ep1Skip.편시작때, '2026-11-20T01:00:00Z');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
