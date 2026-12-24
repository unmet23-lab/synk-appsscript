'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 시스템건강 = require('../tools/시스템건강.js');
const 자기관문 = require('../tools/lib/자기개선관문.js');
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

// ── 2026-12-03 성능 최적화 · GC25 · GC26 · GC27 · GA5 · CA1 ─────────────────────────

const { execFileSync: 시험실행 } = require('node:child_process');
const 시험Git환경 = (() => {
  const e = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CEILING_DIRECTORIES']) delete e[k];
  return e;
})();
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

test('blob해시일괄 — git 저장소에서는 --stdin-paths를 정확히 한 번 불러 단건 git hash-object와 같은 해시를 내고, 줄바꿈 경로는 단건(--path --stdin) · 비-git 저장소는 LF 해시로 돌아간다(rsi-opt GA5)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-blob-'));
  try {
    const repo = path.join(tmp, 'repo');
    fs.mkdirSync(repo, { recursive: true });
    const g = (args) => 시험실행('git', args, { cwd: repo, env: 시험Git환경, encoding: 'utf8', windowsHide: true });
    g(['init', '-b', 'master']);
    파일쓰기(path.join(repo, '.gitattributes'), 'docs/현장노트/줄끝.md text eol=lf\n');
    const 파일들 = {
      'docs/현장노트/가.md': '# 가\n\n- 한 줄\n',
      'docs/현장노트/줄끝.md': '# 줄끝\r\n\r\n- CRLF 줄\r\n',
      'docs/마케팅/기획장부/제작절차.md': '# 제작 절차\n',
    };
    for (const [rel, 글] of Object.entries(파일들)) 파일쓰기(path.join(repo, rel), 글);
    const rels = [...Object.keys(파일들), 'docs/현장노트/없는파일.md'];
    // 실행 주입으로 git 호출 인자를 남겨 어느 분기를 탔는지 확정한다(rsi-opt GA5)
    let 호출 = [];
    const 실행 = (cmd, args, opts) => { 호출.push({ cmd, args: [...args], input: opts?.input }); return 시험실행(cmd, args, { ...opts, env: 시험Git환경 }); };
    const 일괄인가 = (c) => c.cmd === 'git' && c.args.includes('hash-object') && c.args.includes('--stdin-paths');
    const 단건인가 = (c) => c.cmd === 'git' && c.args[0] === 'hash-object' && c.args[1] === '--path' && c.args[3] === '--stdin';
    const 일괄 = 시스템건강.blob해시일괄(repo, rels, { 실행 });
    assert.equal(호출.length, 1, '정상 경로 여럿은 git을 한 번만 부른다');
    assert.equal(일괄인가(호출[0]), true, '그 한 번은 hash-object --stdin-paths다');
    assert.deepEqual(String(호출[0].input).split('\n').filter(Boolean), Object.keys(파일들), '읽을 수 있는 파일만 한 줄씩 넘긴다');
    assert.deepEqual(Object.keys(일괄).sort(), Object.keys(파일들).sort(), '읽을 수 없는 파일은 단건처럼 뺀다');
    for (const rel of Object.keys(파일들)) {
      const 단건 = 시험실행('git', ['hash-object', '--path', rel, '--stdin'], { cwd: repo, env: 시험Git환경, input: fs.readFileSync(path.join(repo, rel)), encoding: 'utf8', windowsHide: true }).trim();
      assert.match(일괄[rel], /^[0-9a-f]{40}$/);
      assert.equal(일괄[rel], 단건, rel);
      assert.equal(일괄[rel], 시스템건강.blob해시(path.join(repo, rel), repo, rel), rel);
    }
    // 줄바꿈이 든 경로가 섞이면 --stdin-paths를 부르지 않고 읽히는 경로마다 단건(--path --stdin)으로 잰다(같은 답).
    // Windows 파일 이름에는 줄바꿈을 쓸 수 없으므로 그 경로 파일은 없고, 분기는 호출 인자로 확정한다.
    호출 = [];
    const 줄바꿈경로 = 'docs/현장노트/줄\n바꿈.md';
    assert.deepEqual(시스템건강.blob해시일괄(repo, [...rels, 줄바꿈경로], { 실행 }), 일괄);
    assert.equal(호출.some(일괄인가), false, '줄바꿈 경로가 있으면 --stdin-paths를 부르지 않는다');
    assert.equal(호출.every(단건인가), true, '모든 호출이 단건 hash-object --path --stdin이다');
    assert.deepEqual(호출.map((c) => c.args[2]), Object.keys(파일들), '읽히는 파일마다 한 번씩, 없는 파일 · 줄바꿈 경로는 부르지 않는다');
    for (const c of 호출) assert.deepEqual(c.input, fs.readFileSync(path.join(repo, c.args[2])), c.args[2]);
    호출 = [];
    assert.deepEqual(시스템건강.blob해시일괄(repo, [], { 실행 }), {});
    assert.equal(호출.length, 0);

    // 비-git 저장소: LF로 맞춘 sha1 blob 해시(단건 fallback)
    const plain = path.join(tmp, 'plain');
    파일쓰기(path.join(plain, 'docs/현장노트/줄끝.md'), '# 줄끝\r\n- CRLF 줄\r\n');
    const 비git = 시스템건강.blob해시일괄(plain, ['docs/현장노트/줄끝.md', 'docs/현장노트/없음.md']);
    const lf = Buffer.from('# 줄끝\n- CRLF 줄\n', 'utf8');
    const 기대 = require('node:crypto').createHash('sha1').update(`blob ${lf.length}\0`).update(lf).digest('hex');
    assert.deepEqual(비git, { 'docs/현장노트/줄끝.md': 기대 });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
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

test('CA1 — 때는 반영 뒤라도 편시작때가 반영 전인 옛 편 넘김은 유지, 반영 뒤 시작한 편의 막기뒤 넘김이 둘이면 되돌리기필요', () => {
  const 앞 = {
    version: 2,
    지침: { 머리커밋: 'a'.repeat(40), 작업본깨끗: true, 낡은곳: { 상태: '측정됨' }, 문서해시: {} },
    완성도: { 상태: '측정됨', 평균첫판통과율: 80, 길: { 컷표영상: { 넘김: 0, 막기뒤넘김: 0, 넘김시각들: [] } } },
  };
  const 고친기록 = { 경로들: ['docs/마케팅/기획장부/제작절차.md'], 반영시각: '2026-11-24T00:00:00Z' };
  const 옛편 = structuredClone(앞);
  옛편.완성도.길.컷표영상 = {
    넘김: 2, 막기뒤넘김: 2,
    넘김시각들: [
      { 때: '2026-11-25T01:00:00Z', 편시작때: '2026-11-20T00:00:00Z', 막은뒤: true },
      { 때: '2026-11-26T01:00:00Z', 편시작때: '2026-11-21T00:00:00Z', 막은뒤: true },
    ],
  };
  const r옛 = 시스템건강.비교하기(앞, 옛편, 고친기록);
  assert.equal(r옛.판정, '유지');
  assert.equal(r옛.변화.반영이후영상넘김, 0);
  assert.equal(r옛.변화.반영이후막기뒤넘김, 0);

  const 새편 = structuredClone(옛편);
  새편.완성도.길.컷표영상.넘김시각들 = [
    { 때: '2026-11-25T01:00:00Z', 편시작때: '2026-11-24T06:00:00Z', 막은뒤: true },
    { 때: '2026-11-26T01:00:00Z', 편시작때: '2026-11-25T00:00:00Z', 막은뒤: true },
    { 때: '2026-11-26T02:00:00Z', 편시작때: '2026-11-20T00:00:00Z', 막은뒤: true },
  ];
  const r새 = 시스템건강.비교하기(앞, 새편, 고친기록);
  assert.equal(r새.판정, '되돌리기필요');
  assert.equal(r새.변화.반영이후막기뒤넘김, 2);
  assert.equal(r새.변화.반영이후영상넘김, 2);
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
