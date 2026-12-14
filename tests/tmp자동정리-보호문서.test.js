'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 자동 = require('../tools/tmp자동정리.js');
const 목록도구 = require('../tools/tmp정리목록.js');

function 시험방(t) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-guard-docs-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 자리 = (...조각) => path.join(방, ...조각);
  const 문서들 = ['트랙.md', '관문_자동화.md', 'AGENTS.md', 'AI_운영원칙.md'].map((이름) => 자리(이름));
  for (const p of 문서들) fs.writeFileSync(p, '');
  const 옵션 = { 임시: 자리('.tmp'), 대기: 자리('대기'), 먼대기: 자리('먼대기'), 장부: 자리('장부', '자동.jsonl'),
    저장소: 자리('코드'), 문서들, 명령줄들: () => '', 다시고르기: 0 };   // 한 번 고른 판의 보류를 본다(다시 고르기는 아래 12-13 시험)
  fs.mkdirSync(옵션.저장소);
  const 옛날 = new Date(Date.now() - 21 * 86400000);
  function 옛폴더(...조각) {
    const p = 자리(...조각);
    fs.mkdirSync(p, { recursive: true });
    const 파일 = path.join(p, 'a.txt');
    fs.writeFileSync(파일, '합성 자료');
    fs.utimesSync(파일, 옛날, 옛날);
    fs.utimesSync(p, 옛날, 옛날);
    return p;
  }
  const 첫째 = 옛폴더('.tmp', 'old-a'), 둘째 = 옛폴더('.tmp', 'old-b');
  const 대기폴더 = 옛폴더('대기', '20260101', 'pending');
  const 고아 = 옛폴더('먼대기', '20260102', 'orphan.옮기는중');
  return { 자리, 문서들, 옵션, 옛폴더, 첫째, 둘째, 대기폴더, 고아 };
}

function 집계중(행동) {
  return ({ 구간 }) => { if (구간 === '임시') 행동(); };
}

function 실제회차(옵션, 끝코드) {
  let 결과;
  assert.equal(자동.실행(['--실행', '--json'], { 옵션, 기기모델: () => 목록도구.기본.기기,
    찍기: (글) => { 결과 = JSON.parse(글); } }), 끝코드);
  return 결과;
}

function 보류확인(방, 결과, 첫자료 = '합성 자료') {
  assert.ok(결과.멈춤);
  assert.equal(결과.옮길GB, 0);
  assert.deepEqual(결과.옮김, []);
  assert.deepEqual(결과.내려놓음, []);
  assert.equal(fs.readFileSync(path.join(방.첫째, 'a.txt'), 'utf8'), 첫자료);
  for (const p of [방.둘째, 방.대기폴더, 방.고아]) assert.equal(fs.readFileSync(path.join(p, 'a.txt'), 'utf8'), '합성 자료');
  assert.ok(!fs.existsSync(방.자리('먼대기', '20260102', 'orphan')));
}

test('집계 중 보호 문서가 폴더를 추가하면 두 이동과 고아 이름붙이기를 보류하고 다음 안정 회차에 다시 처리한다', (t) => {
  const 방 = 시험방(t);
  const 첫회 = 실제회차({ ...방.옵션, 집계기록: 집계중(() => fs.writeFileSync(방.문서들[0], '.tmp/old-a')) }, 1);
  보류확인(방, 첫회);
  const 안정 = 실제회차(방.옵션, 0);
  assert.deepEqual(안정.옮김.map((e) => e.이름), ['old-b']);
  assert.ok(fs.existsSync(방.첫째));
  assert.ok(!fs.existsSync(방.둘째));
  if (process.platform === 'win32') {
    assert.ok(!fs.existsSync(방.대기폴더));
    assert.ok(fs.existsSync(방.자리('먼대기', '20260101', 'pending', 'a.txt')));
    assert.ok(!fs.existsSync(방.고아));
    assert.ok(fs.existsSync(방.자리('먼대기', '20260102', 'orphan', 'a.txt')));
  }
});

test('검수 ID 보호 해제와 읽었던 문서의 소실은 보류하고 본문과 파일이 달라도 보호 집합이 같으면 선별한다', (t) => {
  const 방 = 시험방(t);
  방.옛폴더('.tmp', '검수', 'qa-bundle');
  fs.writeFileSync(방.문서들[2], '검수 ID qa-bundle');
  const 해제 = 자동.고르기({ ...방.옵션, 집계기록: 집계중(() => fs.writeFileSync(방.문서들[2], '완료')) });
  assert.equal(해제.보호변경, true);
  assert.deepEqual(해제.옮길, []);
  assert.ok(자동.고르기(방.옵션).옮길.some((e) => e.이름 === '검수/qa-bundle'));

  fs.writeFileSync(방.문서들[1], '확인 .tmp/old-a');
  const 문안만 = 자동.고르기({ ...방.옵션, 집계기록: 집계중(() => {
    fs.writeFileSync(방.문서들[1], '옛 문안 정리');
    fs.writeFileSync(방.문서들[3], '현재 .tmp/old-a/a.txt 확인.');
  }) });
  assert.equal(문안만.멈춤, null);
  assert.deepEqual(문안만.지킨, ['old-a']);
  assert.ok(문안만.옮길.some((e) => e.이름 === 'old-b'));

  const 소실 = 실제회차({ ...방.옵션, 집계기록: 집계중(() => fs.unlinkSync(방.문서들[0])) }, 1);
  assert.match(소실.멈춤, /트랙\.md/);
  보류확인(방, 소실);
});

test('목록을 다 고른 뒤 실행 잠금을 얻을 때 문서 보호가 바뀌어도 첫 이동 전에 보류한다', (t) => {
  const 방 = 시험방(t);
  const 쓰기 = fs.writeFileSync;
  t.mock.method(fs, 'writeFileSync', function (p, ...나머지) {
    const 결과 = 쓰기.call(fs, p, ...나머지);
    if (p === path.join(path.dirname(방.옵션.장부), '자동.lock')) 쓰기(방.문서들[3], '다시 확인 .tmp/old-b');
    return 결과;
  });
  보류확인(방, 실제회차(방.옵션, 1));
});

test('목록 내부 보호 보류도 두 이동을 모두 막고 기존 참조 상한만 닿은 회차는 대기 폴더를 처리한다', (t) => {
  const 방 = 시험방(t);
  const 참조상한 = { 후보: [], 참조잘림: true };
  보류확인(방, 실제회차({ ...방.옵션, 목록만들기: () => ({ ...참조상한, 보호변경: true }) }, 1));
  const 기존 = 실제회차({ ...방.옵션, 목록만들기: () => 참조상한 }, 1);
  assert.match(기존.멈춤, /참조/);
  assert.deepEqual(기존.옮김, []);
  if (process.platform === 'win32') assert.ok(fs.existsSync(방.자리('먼대기', '20260101', 'pending', 'a.txt')));
});

function 교체준비(방) {
  const 새폴더 = 방.옛폴더('교체본');
  const 파일 = path.join(새폴더, 'a.txt');
  fs.writeFileSync(파일, '교체본 자료');
  const 오래전 = new Date(Date.now() - 60 * 86400000);
  fs.utimesSync(파일, 오래전, 오래전);
  fs.utimesSync(새폴더, 오래전, 오래전);
  const 물리기 = () => fs.renameSync(방.첫째, 방.자리('원래old-a'));
  const 채우기 = () => fs.renameSync(새폴더, 방.첫째);
  return { 물리기, 채우기 };
}

test('잠금 확인에서 사라진 독립 후보가 계속 없으면 그 행과 용량만 빼고 다른 정상 후보를 옮긴다', (t) => {
  const 방 = 시험방(t);
  const 고친때 = fs.statSync(방.첫째).mtime;
  const 큰파일 = path.join(방.첫째, 'size.bin');
  fs.writeFileSync(큰파일, '');
  fs.truncateSync(큰파일, 24 * 1024 * 1024);
  fs.utimesSync(큰파일, 고친때, 고친때);
  fs.utimesSync(방.첫째, 고친때, 고친때);
  const { 물리기 } = 교체준비(방);
  const 잠금 = path.join(path.dirname(방.옵션.장부), '자동.lock');
  const 쓰기 = fs.writeFileSync;
  t.mock.method(fs, 'writeFileSync', function (p, ...인자) {
    const 값 = 쓰기.call(fs, p, ...인자);
    if (p === 잠금) 물리기();
    return 값;
  });
  const 결과 = 실제회차(방.옵션, 0);
  assert.deepEqual(결과.옮김.map((행) => 행.이름), ['old-b']);
  assert.equal(결과.옮길GB, 0);
  assert.equal(결과.재기.폴더, 0);
  assert.ok(!fs.existsSync(방.첫째));
  assert.equal(fs.readFileSync(방.자리('원래old-a', 'a.txt'), 'utf8'), '합성 자료');
});

for (const 시점 of ['마지막 제외 파일 읽기', '후보별 신원 대조 끝']) {
  test(`첫 이동 전에 이미 소실을 확인한 이름에 다른 실폴더가 돌아오면 회차 전체를 보류한다 (${시점})`, (t) => {
    const 방 = 시험방(t);
    const { 물리기, 채우기 } = 교체준비(방);
    const 잠금 = path.join(path.dirname(방.옵션.장부), '자동.lock');
    const 제외 = 방.자리('.tmp', '_정리제외.txt');
    fs.writeFileSync(제외, '');
    const 쓰기 = fs.writeFileSync, 읽기 = fs.readFileSync;
    let 물림 = false, 복귀 = false;
    t.mock.method(fs, 'writeFileSync', function (p, ...인자) {
      const 값 = 쓰기.call(fs, p, ...인자);
      if (p === 잠금 && !물림) { 물리기(); 물림 = true; }
      return 값;
    });
    let 목록만들기 = 목록도구.목록만들기;
    if (시점 === '마지막 제외 파일 읽기') {
      t.mock.method(fs, 'readFileSync', function (p, ...인자) {
        const 값 = 읽기.call(fs, p, ...인자);
        if (p === 제외 && 물림 && !복귀) { 채우기(); 복귀 = true; }
        return 값;
      });
    } else {
      const 확인한 = new Set();
      목록만들기 = (설정) => 목록도구.목록만들기({ ...설정, 목록보호확인등록(보호, 후보, 소실) {
        설정.목록보호확인등록(보호, (이름) => {
          const 상태 = 후보(이름);
          확인한.add(이름);
          if (!복귀 && 확인한.has('old-a') && 확인한.has('old-b')) { 채우기(); 복귀 = true; }
          return 상태;
        }, 소실);
      } });
    }
    보류확인(방, 실제회차({ ...방.옵션, 목록만들기 }, 1), '교체본 자료');
    assert.ok(복귀);
    assert.deepEqual(실제회차(방.옵션, 0).옮김.map((행) => 행.이름).sort(), ['old-a', 'old-b']);
  });
}

test('다시 잰 뒤 목적지 이름을 정하는 동안 들어온 더 오래된 동명 폴더도 옮기지 않는다', (t) => {
  const 방 = 시험방(t);
  const { 물리기, 채우기 } = 교체준비(방);
  const 있음 = fs.existsSync;
  let 교체함 = false;
  t.mock.method(fs, 'existsSync', function (p) {
    if (!교체함 && typeof p === 'string' && p.startsWith(방.옵션.대기 + path.sep) && path.basename(p) === 'old-a') {
      물리기(); 채우기(); 교체함 = true;
    }
    return 있음.call(fs, p);
  });
  const 결과 = 실제회차(방.옵션, 1);
  assert.ok(교체함);
  assert.ok(!결과.옮김.some((행) => 행.이름 === 'old-a'));
  assert.match(결과.멈춤, /old-a/);
  assert.deepEqual(결과.내려놓음, []);
  assert.ok(fs.existsSync(방.대기폴더));
  assert.equal(fs.readFileSync(path.join(방.첫째, 'a.txt'), 'utf8'), '교체본 자료');
});

for (const 종류 of ['실폴더', 'junction']) {
  test(`최종 제외 파일을 읽을 때 후보를 교체하면 첫 이동 전에 회차 전체를 보류한다 (${종류})`, (t) => {
    const 방 = 시험방(t);
    const { 물리기, 채우기 } = 교체준비(방);
    const 잠금 = path.join(path.dirname(방.옵션.장부), '자동.lock');
    const 제외 = 방.자리('.tmp', '_정리제외.txt');
    fs.writeFileSync(제외, '');
    const 읽기 = fs.readFileSync;
    let 교체함 = false;
    t.mock.method(fs, 'readFileSync', function (p, ...인자) {
      const 값 = 읽기.call(fs, p, ...인자);
      if (p === 제외 && !교체함 && fs.existsSync(잠금)) {
        물리기();
        if (종류 === 'junction') fs.symlinkSync(방.자리('교체본'), 방.첫째, 'junction');
        else 채우기();
        교체함 = true;
      }
      return 값;
    });
    const 결과 = 실제회차(방.옵션, 1);
    assert.ok(교체함);
    보류확인(방, 결과, '교체본 자료');
    assert.match(결과.멈춤, /실행 직전.*old-a/);
    assert.equal(fs.lstatSync(방.첫째).isSymbolicLink(), 종류 === 'junction');
    const 안정 = 실제회차(방.옵션, 0);
    assert.deepEqual(안정.옮김.map((행) => 행.이름).sort(), 종류 === 'junction' ? ['old-b'] : ['old-a', 'old-b']);
  });
}

test('최종 제외 파일을 읽은 다음 후보의 신원을 읽을 수 없어도 첫 이동 전에 회차 전체를 보류한다', (t) => {
  const 방 = 시험방(t);
  const 잠금 = path.join(path.dirname(방.옵션.장부), '자동.lock');
  const 제외 = 방.자리('.tmp', '_정리제외.txt');
  fs.writeFileSync(제외, '');
  const 읽기 = fs.readFileSync, 상태 = fs.lstatSync;
  let 마지막조회 = false, 거절함 = false;
  t.mock.method(fs, 'readFileSync', function (p, ...인자) {
    const 값 = 읽기.call(fs, p, ...인자);
    if (p === 제외 && fs.existsSync(잠금)) 마지막조회 = true;
    return 값;
  });
  t.mock.method(fs, 'lstatSync', function (p, ...인자) {
    if (마지막조회 && !거절함 && p === 방.첫째) { 거절함 = true; throw Object.assign(new Error('합성 조회 거절'), { code: 'EACCES' }); }
    return 상태.call(fs, p, ...인자);
  });
  보류확인(방, 실제회차(방.옵션, 1));
  assert.ok(거절함);
  assert.deepEqual(실제회차(방.옵션, 0).옮김.map((행) => 행.이름).sort(), ['old-a', 'old-b']);
});

test('첫 후보를 옮긴 다음 다른 후보가 교체되면 완료한 이동을 기록하고 남은 이동과 내려놓기를 중단한다', (t) => {
  const 방 = 시험방(t);
  const { 물리기, 채우기 } = 교체준비(방);
  const 셋째 = 방.옛폴더('.tmp', 'old-c');
  // 크기순으로 old-b → old-a → old-c를 처리한다.
  for (const [p, 크기] of [[방.둘째, 2 * 1024 ** 2], [방.첫째, 1024 ** 2]]) {
    const 때 = fs.statSync(p).mtime, 파일 = path.join(p, 'size.bin');
    fs.writeFileSync(파일, '');
    fs.truncateSync(파일, 크기);
    fs.utimesSync(파일, 때, 때);
    fs.utimesSync(p, 때, 때);
  }
  const 옮김 = fs.renameSync;
  let 교체함 = false;
  t.mock.method(fs, 'renameSync', function (원래, 목적) {
    const 값 = 옮김.call(fs, 원래, 목적);
    if (!교체함 && 원래 === 방.둘째) {
      교체함 = true;
      물리기(); 채우기();
    }
    return 값;
  });
  const 결과 = 실제회차(방.옵션, 1);
  assert.ok(교체함);
  assert.match(결과.멈춤, /이동 중.*old-a/);
  assert.deepEqual(결과.옮김.map((행) => 행.이름), ['old-b']);
  assert.ok(결과.옮기기남김.some((행) => 행.이름 === 'old-a'));
  assert.equal(fs.readFileSync(path.join(방.첫째, 'a.txt'), 'utf8'), '교체본 자료');
  assert.ok(fs.existsSync(셋째));
  assert.ok(fs.existsSync(방.대기폴더));
  assert.deepEqual(결과.내려놓음, []);
  assert.ok(fs.existsSync(path.join(결과.위치, 'old-b', 'a.txt')));
  if (process.platform === 'win32') {
    assert.equal(결과.고아이름붙임, 1);
    assert.ok(fs.existsSync(방.자리('먼대기', '20260102', 'orphan', 'a.txt')));
  }
});

test('실행 잠금 뒤 외부 문서를 확인하는 사이 제외 이름이 추가되면 그 회차의 두 이동과 이름 변경을 보류한다', (t) => {
  const 방 = 시험방(t);
  const 잠금 = path.join(path.dirname(방.옵션.장부), '자동.lock');
  const 읽기 = fs.readFileSync;
  let 추가함 = false;
  t.mock.method(fs, 'readFileSync', function (p, ...나머지) {
    const 글 = 읽기.call(fs, p, ...나머지);
    if (!추가함 && p === 방.문서들[3] && fs.existsSync(잠금)) {
      fs.writeFileSync(방.자리('.tmp', '_정리제외.txt'), 'old-a\n');
      추가함 = true;
    }
    return 글;
  });
  보류확인(방, 실제회차(방.옵션, 1));
  assert.ok(추가함);
  const 안정 = 실제회차(방.옵션, 0);
  assert.deepEqual(안정.옮김.map((e) => e.이름), ['old-b']);
  assert.ok(fs.existsSync(방.첫째));
  if (process.platform === 'win32') {
    assert.ok(fs.existsSync(방.자리('먼대기', '20260101', 'pending', 'a.txt')));
    assert.ok(fs.existsSync(방.자리('먼대기', '20260102', 'orphan', 'a.txt')));
  }
});

test('처음부터 .tmp가 없는 회차는 기존 대기와 고아 폴더를 처리하고 .tmp를 새로 만들지 않는다', (t) => {
  const 방 = 시험방(t);
  fs.renameSync(방.옵션.임시, 방.자리('다른자리'));
  const 결과 = 실제회차(방.옵션, 0);
  assert.equal(결과.멈춤, null);
  assert.deepEqual(결과.옮김, []);
  assert.ok(!fs.existsSync(방.옵션.임시));
  if (process.platform === 'win32') {
    assert.ok(fs.existsSync(방.자리('먼대기', '20260101', 'pending', 'a.txt')));
    assert.ok(fs.existsSync(방.자리('먼대기', '20260102', 'orphan', 'a.txt')));
  }
});

test('문서가 적은 계량 전용 폴더가 사라져도 다른 보호 근거와 그 회차 이동을 유지한다', (t) => {
  const 방 = 시험방(t);
  const 보존 = 방.옛폴더('.tmp', '보존_작업');
  방.옛폴더('.tmp', '검수', '보존묶음');
  fs.writeFileSync(방.문서들[0], '.tmp/보존_작업 및 .tmp/검수/보존묶음, .tmp/old-a');
  const 결과 = 실제회차({ ...방.옵션, 집계기록: 집계중(() => {
    fs.renameSync(보존, 방.자리('보존_작업'));
  }) }, 0);
  assert.equal(결과.멈춤, null);
  assert.equal(결과.문서가지킴, 3);
  assert.deepEqual(결과.옮김.map((e) => e.이름), ['old-b']);
  assert.ok(fs.existsSync(방.첫째));
  assert.ok(fs.existsSync(방.자리('.tmp', '검수', '보존묶음', 'a.txt')));
  if (process.platform === 'win32') assert.ok(fs.existsSync(방.자리('먼대기', '20260101', 'pending', 'a.txt')));
});

for (const 진입 of ['고르기', '실행']) {
  test(`첫 보호 문서의 이름 열거 직후 같은 이름을 가진 다른 임시 루트로 연결되면 보류한다 (${진입})`, (t) => {
    const 방 = 시험방(t);
    const 임시 = 방.옵션.임시, 첫대상 = 방.자리('첫대상'), 새대상 = 방.자리('새대상');
    fs.renameSync(임시, 첫대상);
    for (const 이름 of ['old-a', 'old-b']) 방.옛폴더('새대상', 이름);
    fs.symlinkSync(첫대상, 임시, 'junction');
    fs.writeFileSync(방.문서들[0], '보호할 폴더 .tmp/old-a');
    const 읽기 = fs.readdirSync;
    let 바꿈 = false;
    t.mock.method(fs, 'readdirSync', (p, ...인자) => {
      const 항목 = 읽기(p, ...인자);
      if (p === 임시 && !바꿈) {
        바꿈 = true;
        fs.renameSync(임시, 방.자리('이전연결'));
        fs.symlinkSync(새대상, 임시, 'junction');
      }
      return 항목;
    });
    if (진입 === '고르기') {
      const 결과 = 자동.고르기(방.옵션);
      assert.ok(결과.멈춤);
      assert.equal(결과.보호변경, true);
      assert.deepEqual(결과.옮길, []);
    } else {
      보류확인(방, 실제회차(방.옵션, 1));
    }
    assert.ok(바꿈);
    const 안정 = 실제회차(방.옵션, 0);
    assert.deepEqual(안정.옮김.map((행) => 행.이름), ['old-b']);
    assert.ok(fs.existsSync(방.자리('새대상', 'old-a', 'a.txt')));
    assert.ok(!fs.existsSync(방.자리('새대상', 'old-b')));
    for (const 이름 of ['old-a', 'old-b']) assert.ok(fs.existsSync(방.자리('첫대상', 이름, 'a.txt')));
    if (process.platform === 'win32') {
      assert.ok(fs.existsSync(방.자리('먼대기', '20260101', 'pending', 'a.txt')));
      assert.ok(fs.existsSync(방.자리('먼대기', '20260102', 'orphan', 'a.txt')));
    }
  });
}

test('고아 모음의 두 묶음 중 하나만 끝 이름이 붙은 뒤 회차가 멈추면 실제 개수와 실패한 이름을 장부에 남긴다', (t) => {
  const 방 = 시험방(t);
  fs.renameSync(방.고아, 방.자리('기존고아'));
  const 날 = '20260102', 모음 = '검수', 미완료 = 방.자리('먼대기', 날, 모음 + '.옮기는중');
  for (const 이름 of ['bundle-a', 'bundle-b']) 방.옛폴더('먼대기', 날, 모음 + '.옮기는중', 이름);
  if (process.platform !== 'win32') {
    const 결과 = 실제회차(방.옵션, 0);
    assert.equal(결과.내려놓기건너뜀, 'Windows가 아님');
    assert.deepEqual(fs.readdirSync(미완료).sort(), ['bundle-a', 'bundle-b']);
    return;
  }
  const { 물리기, 채우기 } = 교체준비(방);
  const 원래변경 = fs.renameSync;
  let 성공, 실패;
  t.mock.method(fs, 'renameSync', (원본, 목적) => {
    if (path.dirname(원본) !== 미완료) return 원래변경(원본, 목적);
    if (성공 === undefined) {
      원래변경(원본, 목적);
      성공 = path.basename(원본);
      return;
    }
    실패 = path.basename(원본);
    fs.mkdirSync(목적);
    fs.writeFileSync(path.join(목적, '다른자료.txt'), '다른 묶음');
    물리기();
    채우기();
    return 원래변경(원본, 목적);
  });
  const 결과 = 실제회차(방.옵션, 1);
  assert.ok(성공 && 실패 && 성공 !== 실패);
  assert.equal(결과.고아이름붙임, 1);
  assert.deepEqual(결과.내려놓음, []);
  assert.ok(fs.existsSync(방.대기폴더));
  assert.equal(결과.내려놓기남김.length, 1);
  assert.equal(결과.내려놓기남김[0].이름, 날);
  assert.ok(결과.내려놓기남김[0].이유.includes(실패));
  assert.deepEqual(JSON.parse(fs.readFileSync(방.옵션.장부, 'utf8')), 결과);
  assert.deepEqual(fs.readdirSync(미완료), [실패]);
  assert.equal(fs.readFileSync(방.자리('먼대기', 날, 모음, 성공, 'a.txt'), 'utf8'), '합성 자료');
  assert.equal(fs.readFileSync(path.join(미완료, 실패, 'a.txt'), 'utf8'), '합성 자료');
  assert.equal(fs.readFileSync(방.자리('먼대기', 날, 모음, 실패, '다른자료.txt'), 'utf8'), '다른 묶음');
});

test('이동 직전 후보 안을 다시 읽지 못하면 해당 행과 남은 정리를 보류하고 다음 회차에 다시 잰다', (t) => {
  const 방 = 시험방(t);
  const 안 = 방.옛폴더('.tmp', 'old-a', '하위');
  const 파일 = path.join(안, 'a.txt'), 옛날 = fs.statSync(파일).mtime;
  fs.truncateSync(파일, 1024 ** 2);
  for (const p of [파일, 안, 방.첫째]) fs.utimesSync(p, 옛날, 옛날);
  const 잠금 = path.join(path.dirname(방.옵션.장부), '자동.lock');
  const 원래읽기 = fs.readdirSync;
  let 거절 = false;
  const 읽기 = t.mock.method(fs, 'readdirSync', (p, ...인자) => {
    if (p === 안 && fs.existsSync(잠금)) {
      거절 = true;
      throw Object.assign(new Error('열람 거부'), { code: 'EACCES', path: p });
    }
    return 원래읽기(p, ...인자);
  });
  const 회차 = 실제회차(방.옵션, 1);
  assert.ok(거절);
  assert.match(회차.멈춤, /old-a/);
  assert.deepEqual(회차.옮김, []);
  assert.ok(회차.옮기기남김.some((행) => 행.이름 === 'old-a' && 행.이유.includes('확인')));
  assert.deepEqual(회차.내려놓음, []);
  for (const p of [방.첫째, 방.둘째, 방.대기폴더]) assert.ok(fs.existsSync(path.join(p, 'a.txt')));
  if (process.platform === 'win32') {
    assert.equal(회차.고아이름붙임, 1);
    assert.ok(fs.existsSync(방.자리('먼대기', '20260102', 'orphan', 'a.txt')));
  }
  읽기.mock.restore();
  assert.deepEqual(실제회차(방.옵션, 0).옮김.map((행) => 행.이름).sort(), ['old-a', 'old-b']);
});

test('첫 고아 처리에서 한 번 실패했다가 정상 종료해도 실제 성공 건수와 처음 실패한 이름을 기록한다', (t) => {
  const 방 = 시험방(t);
  const 두번째 = 방.옛폴더('먼대기', '20260102', 'retry.옮기는중');
  const 변경 = fs.renameSync;
  let 충돌 = false;
  t.mock.method(fs, 'renameSync', (원본, 목적) => {
    if (원본 === 두번째 && !충돌) {
      충돌 = true;
      fs.mkdirSync(목적);
      fs.writeFileSync(path.join(목적, '먼저온.txt'), '다른 폴더');
    }
    return 변경(원본, 목적);
  });
  const 회차 = 실제회차(방.옵션, 0);
  assert.equal(회차.멈춤, null);
  if (process.platform === 'win32') {
    assert.ok(충돌);
    assert.equal(회차.고아이름붙임, 2);
    assert.deepEqual(회차.내려놓기남김.map((행) => 행.이름), ['20260102']);
    assert.match(회차.내려놓기남김[0].이유, /retry/);
    assert.doesNotMatch(자동.글로(회차), /중단 전/);
    for (const 이름 of ['orphan', 'retry__2']) assert.ok(fs.existsSync(방.자리('먼대기', '20260102', 이름, 'a.txt')));
    assert.equal(fs.readFileSync(방.자리('먼대기', '20260102', 'retry', '먼저온.txt'), 'utf8'), '다른 폴더');
    assert.deepEqual(JSON.parse(fs.readFileSync(방.옵션.장부, 'utf8')), 회차);
  } else {
    assert.ok(fs.existsSync(두번째));
    assert.deepEqual(회차.내려놓기남김, []);
  }
});

test('문서가 20곳 중 11곳을 보호해도 임시 루트 번호를 확인한 회차에만 대기와 고아를 처리한다', (t) => {
  const 방 = 시험방(t);
  const 이름들 = Array.from({ length: 18 }, (_, i) => '보호시험-' + i);
  for (const 이름 of 이름들) 방.옛폴더('.tmp', 이름);
  fs.writeFileSync(방.문서들[0], 이름들.slice(0, 11).map((이름) => '.tmp/' + 이름).join('\n'));
  const 상태 = fs.lstatSync;
  const 번호없음 = t.mock.method(fs, 'lstatSync', (p, 옵션) => {
    const 값 = 상태(p, 옵션);
    if (p === 방.옵션.임시 && 옵션?.bigint) 값.ino = 0n;
    return 값;
  });
  const 미리 = 자동.돌기(방.옵션);
  const 실행 = 실제회차(방.옵션, 1);
  보류확인(방, 실행);
  assert.equal(실행.고아이름붙임, 0);
  assert.match(미리.멈춤, /폴더 번호/);
  assert.equal(실행.멈춤, 미리.멈춤);
  for (const 회차 of [미리, 실행]) {
    assert.equal(회차.재기.임시GB, null);
    assert.equal(회차.재기.폴더, null);
    assert.deepEqual(Object.values(회차.재기.나이GB), [null, null, null, null]);
    assert.match(자동.글로(회차), /\.tmp \?GB\(0~2일 \?/);
  }
  번호없음.mock.restore();
  const 안정 = 실제회차(방.옵션, 1);
  assert.match(안정.멈춤, /20곳 가운데 11곳/);
  assert.deepEqual(안정.옮김, []);
  if (process.platform === 'win32') {
    assert.equal(안정.고아이름붙임, 1);
    assert.ok(fs.existsSync(방.자리('먼대기', '20260101', 'pending', 'a.txt')));
  }
});

for (const 상황 of ['소실 유지', '첫 이동 전 복귀', '한 건 이동 후 복귀']) {
  test(`후보가 이동 직전 사라지고 다음 후보를 다시 잴 때의 소실 상태에 따라 이동과 장부를 결정한다 (${상황})`, (t) => {
    const 방 = 시험방(t);
    fs.renameSync(방.고아, 방.자리('보관한고아'));
    const 먼저 = 상황 === '한 건 이동 후 복귀' ? 방.옛폴더('.tmp', 'old-first') : null;
    const 크기순 = [[방.첫째, 1]];
    if (먼저) 크기순.push([먼저, 12]);
    for (const [p, mb] of 크기순) {
      const 파일 = path.join(p, 'a.txt'), 시각 = fs.statSync(파일).mtime;
      fs.truncateSync(파일, mb * 1024 ** 2);
      fs.utimesSync(파일, 시각, 시각);
      fs.utimesSync(p, 시각, 시각);
    }
    const 물린곳 = 방.자리('잠시물린후보');
    const 있음 = fs.existsSync, 읽기 = fs.readdirSync;
    let 물림 = false, 다음재기 = false;
    t.mock.method(fs, 'existsSync', (p) => {
      if (!물림 && p.startsWith(방.옵션.대기 + path.sep) && path.basename(p) === 'old-a') {
        fs.renameSync(방.첫째, 물린곳);
        물림 = true;
      }
      return 있음(p);
    });
    t.mock.method(fs, 'readdirSync', (p, ...인자) => {
      if (p === 방.둘째 && 물림 && !다음재기) {
        다음재기 = true;
        if (상황 !== '소실 유지') fs.renameSync(물린곳, 방.첫째);
      }
      return 읽기(p, ...인자);
    });
    const 복귀 = 상황 !== '소실 유지';
    const 결과 = 실제회차(방.옵션, 복귀 ? 1 : 0);
    assert.ok(물림 && 다음재기);
    assert.deepEqual(결과.옮김.map((행) => 행.이름), 먼저 ? ['old-first'] : 복귀 ? [] : ['old-b']);
    assert.ok(결과.옮기기남김.some((행) => 행.이름 === 'old-a'));
    assert.deepEqual(JSON.parse(fs.readFileSync(방.옵션.장부, 'utf8')), 결과);
    if (복귀) {
      assert.equal(결과.옮길GB, 먼저 ? 0.01 : 0);
      assert.equal(결과.옮김GB, 결과.옮길GB);
      assert.deepEqual(결과.내려놓음, []);
      for (const p of [방.첫째, 방.둘째, 방.대기폴더]) assert.ok(있음(path.join(p, 'a.txt')));
      if (먼저) assert.ok(있음(path.join(결과.위치, 'old-first', 'a.txt')));
    } else {
      assert.ok(있음(path.join(물린곳, 'a.txt')));
      if (process.platform === 'win32') assert.ok(있음(방.자리('먼대기', '20260101', 'pending', 'a.txt')));
    }
  });
}

for (const 첫작업 of ['고아 이름 변경', '대기 내려놓기']) {
  test(`임시 후보가 없어도 실제 첫 작업 직전 보호 목록이 바뀌면 자료를 보존한다 (${첫작업})`, (t) => {
    const 방 = 시험방(t);
    fs.renameSync(방.첫째, 방.자리('보관-a'));
    fs.renameSync(방.둘째, 방.자리('보관-b'));
    if (첫작업 === '고아 이름 변경') fs.renameSync(방.옵션.대기, 방.자리('옛대기'));
    else fs.renameSync(방.고아, 방.자리('옛고아'));
    if (process.platform !== 'win32') {
      assert.equal(실제회차(방.옵션, 0).내려놓기건너뜀, 'Windows가 아님');
      return;
    }
    let 바꿈 = false;
    const 바꾸기 = () => {
      if (바꿈) return;
      바꿈 = true;
      fs.writeFileSync(방.자리('.tmp', '_정리제외.txt'), '다음후보\n');
    };
    if (첫작업 === '고아 이름 변경') {
      const 있음 = fs.existsSync;
      t.mock.method(fs, 'existsSync', (p) => {
        if (p === 방.자리('먼대기', '20260102', 'orphan')) 바꾸기();
        return 있음(p);
      });
    } else {
      const 열기 = fs.readdirSync;
      t.mock.method(fs, 'readdirSync', (p, ...인자) => {
        const 항목 = 열기(p, ...인자);
        if (p === 방.대기폴더 && fs.existsSync(path.join(path.dirname(방.옵션.장부), '자동.lock'))) 바꾸기();
        return 항목;
      });
    }
    const 결과 = 실제회차(방.옵션, 1);
    assert.ok(바꿈);
    assert.equal(결과.고아이름붙임, 0);
    assert.deepEqual(결과.내려놓음, []);
    const 원본 = 첫작업 === '고아 이름 변경' ? 방.고아 : 방.대기폴더;
    assert.equal(fs.readFileSync(path.join(원본, 'a.txt'), 'utf8'), '합성 자료');
    const 안정 = 실제회차(방.옵션, 0);
    assert.equal(안정.고아이름붙임, 첫작업 === '고아 이름 변경' ? 1 : 0);
    assert.ok(!fs.existsSync(원본));
  });
}

for (const 변화 of ['동명 폴더', '정션', '보존 표식', '표식 읽기 거절', '수정 시각', '변화 없음']) {
  test(`이동 직전 공통 확인을 마칠 때 후보가 바뀌면 다른 후보와 대기 폴더까지 보류한다 (${변화})`, (t) => {
    const 방 = 시험방(t);
    fs.renameSync(방.고아, 방.자리('보관한고아'));
    const { 물리기, 채우기 } = 교체준비(방);
    const 표식 = path.join(방.첫째, '_보존.txt'), 파일 = path.join(방.첫째, 'a.txt');
    const 옛날 = fs.statSync(파일).mtime;
    fs.truncateSync(파일, 1024 ** 2);
    fs.utimesSync(파일, 옛날, 옛날);
    fs.utimesSync(방.첫째, 옛날, 옛날);
    let 이동날생김 = false, 실행함 = false;
    const 만들기 = fs.mkdirSync, 상태 = fs.statSync, 훑기 = 목록도구.훑기;
    let 재기횟수 = 0;
    t.mock.method(목록도구, '훑기', (p, ...인자) => {
      if (p === 방.첫째) 재기횟수++;
      return 훑기(p, ...인자);
    });
    t.mock.method(fs, 'mkdirSync', (p, ...인자) => {
      const 값 = 만들기(p, ...인자);
      if (path.dirname(p) === 방.옵션.대기) 이동날생김 = true;
      return 값;
    });
    t.mock.method(fs, 'statSync', (p, ...인자) => {
      if (p === 표식 && 실행함 && 변화 === '표식 읽기 거절') throw Object.assign(new Error('열람 거부'), { code: 'EACCES' });
      return 상태(p, ...인자);
    });
    const 목록만들기 = (설정) => 목록도구.목록만들기({ ...설정, 목록보호확인등록(보호, 후보, 소실) {
      설정.목록보호확인등록(보호, 후보, (...인자) => {
        const 통과 = 소실(...인자);
        if (통과 && 이동날생김 && !실행함) {
          실행함 = true;
          if (변화 === '동명 폴더' || 변화 === '정션') {
            물리기();
            if (변화 === '정션') fs.symlinkSync(방.자리('교체본'), 방.첫째, 'junction');
            else 채우기();
          } else if (변화 === '보존 표식') {
            fs.writeFileSync(표식, '보호');
            fs.utimesSync(방.첫째, 옛날, 옛날);
          } else if (변화 === '수정 시각') {
            fs.utimesSync(방.첫째, new Date(), new Date());
          }
        }
        return 통과;
      });
    } });
    const 안정 = 변화 === '변화 없음';
    const 결과 = 실제회차({ ...방.옵션, 목록만들기 }, 안정 ? 0 : 1);
    assert.ok(실행함);
    assert.equal(재기횟수, 1);
    assert.deepEqual(결과.옮김.map((행) => 행.이름), 안정 ? ['old-a', 'old-b'] : []);
    if (!안정) {
      assert.match(결과.멈춤, /old-a/);
      assert.ok(결과.옮기기남김.some((행) => 행.이름 === 'old-a'));
      assert.deepEqual(결과.내려놓음, []);
      for (const p of [방.첫째, 방.둘째, 방.대기폴더]) assert.ok(fs.existsSync(path.join(p, 'a.txt')));
      if (변화 === '보존 표식') assert.ok(fs.existsSync(표식));
    }
  });
}

for (const 교체 of ['일반 파일', '다른 정션', '같은 대상을 가리키는 새 정션', '부모 폴더']) {
  test(`연결 복구 예정 행을 쓰는 동안 원본이 바뀌면 새 자료를 지우지 않는다 (${교체})`, (t) => {
    const 방 = 시험방(t);
    const 뿌리 = 방.자리('잔여'), 부모 = path.join(뿌리, '하위'), 연결 = path.join(부모, '이음');
    fs.mkdirSync(부모, { recursive: true });
    const 대상 = 방.옛폴더('외부'), 다른대상 = 방.옛폴더('다른외부');
    fs.symlinkSync(대상, 연결, 'junction');
    const 기록 = 방.자리('_끊은연결.json'), 쓰던곳 = 기록 + '.tmp';
    let 성공횟수 = 0;
    const 적기 = (행) => {
      fs.writeFileSync(쓰던곳, JSON.stringify({ ...행, 단계: '예정' }));
      fs.renameSync(쓰던곳, 기록);
      if (교체 === '부모 폴더') {
        fs.renameSync(부모, 방.자리('이전부모'));
        fs.mkdirSync(부모);
      } else {
        fs.renameSync(연결, 방.자리('이전연결'));
      }
      if (교체 === '일반 파일' || 교체 === '부모 폴더') fs.writeFileSync(연결, '복사 후 새 자료');
      else fs.symlinkSync(교체 === '다른 정션' ? 다른대상 : 대상, 연결, 'junction');
      return () => { 성공횟수++; };
    };
    assert.throws(() => 자동.남은것치우기(뿌리, 적기));
    assert.equal(성공횟수, 0);
    assert.equal(JSON.parse(fs.readFileSync(기록)).단계, '예정');
    if (교체 === '일반 파일' || 교체 === '부모 폴더') assert.equal(fs.readFileSync(연결, 'utf8'), '복사 후 새 자료');
    else assert.equal(fs.realpathSync(연결), fs.realpathSync(교체 === '다른 정션' ? 다른대상 : 대상));
    for (const p of [대상, 다른대상]) assert.equal(fs.readFileSync(path.join(p, 'a.txt'), 'utf8'), '합성 자료');
  });
}

test('안정된 정션·파일 링크·끊긴 정션은 링크만 치운 뒤 완료를 알리며 뿌리 삭제 여부를 돌려준다', (t) => {
  const 방 = 시험방(t);
  const 뿌리 = 방.자리('잔여'), 대상 = 방.옛폴더('외부');
  fs.mkdirSync(뿌리);
  for (const [이름, p, 종류] of [['폴더', 대상, 'junction'], ['파일', path.join(대상, 'a.txt'), 'file'], ['끊김', 방.자리('이미없음'), 'junction']]) {
    fs.symlinkSync(p, path.join(뿌리, 이름), 종류);
  }
  const 순서 = new Map();
  const 결과 = 자동.남은것치우기(뿌리, (행, 링크번호) => {
    assert.match(링크번호, /^\d+\/[1-9]\d*$/);
    const p = path.join(뿌리, 행.자리);
    assert.ok(fs.lstatSync(p).isSymbolicLink());
    순서.set(행.자리, '예정');
    return () => {
      assert.equal(fs.lstatSync(p, { throwIfNoEntry: false }), undefined);
      순서.set(행.자리, '끊음');
    };
  });
  assert.deepEqual([...순서.values()], ['끊음', '끊음', '끊음']);
  assert.equal(결과.끊은.length, 3);
  assert.equal(결과.남은파일, 0);
  assert.equal(결과.뿌리지움, true);
  assert.equal(자동.남은것치우기(뿌리).뿌리지움, false);
  assert.equal(fs.readFileSync(path.join(대상, 'a.txt'), 'utf8'), '합성 자료');
});

test('정션 대상의 속성 조회가 거절되어도 링크 자체를 기록하고 제거한다', (t) => {
  const 방 = 시험방(t);
  const 뿌리 = 방.자리('잔여'), 대상 = 방.옛폴더('외부'), 연결 = path.join(뿌리, '정션');
  fs.mkdirSync(뿌리);
  fs.symlinkSync(대상, 연결, 'junction');
  const 조회 = fs.statSync;
  t.mock.method(fs, 'statSync', (p, ...인자) => {
    if (p === 대상 || p === 연결) throw Object.assign(Error('대상 속성 조회 거절'), { code: 'EACCES' });
    return 조회(p, ...인자);
  });
  assert.throws(() => fs.statSync(연결), { code: 'EACCES' });
  const 완료 = [];
  const 결과 = 자동.남은것치우기(뿌리, (행) => () => 완료.push(행));
  assert.ok(결과.뿌리지움);
  assert.deepEqual(결과.끊은, [{ 자리: '정션', 가리킨: 대상 }]);
  assert.deepEqual(완료, 결과.끊은);
  assert.equal(fs.readFileSync(path.join(대상, 'a.txt'), 'utf8'), '합성 자료');
});

test('빈 폴더를 지우기 직전 원래 폴더가 정션으로 바뀌면 새 정션과 대상 폴더를 그대로 둔다', (t) => {
  const 방 = 시험방(t);
  const 뿌리 = 방.자리('비어있는원본'), 대상 = 방.옛폴더('외부');
  fs.mkdirSync(뿌리);
  const 이전 = fs.lstatSync(뿌리, { bigint: true });
  const 열기 = fs.readdirSync;
  let 열었음 = false, 바꿈 = false;
  t.mock.method(fs, 'readdirSync', (p, ...인자) => {
    const 항목 = 열기(p, ...인자);
    if (p === 뿌리) 열었음 = true;
    return 항목;
  });
  const 원본확인 = () => {
    if (열었음 && !바꿈) {
      바꿈 = true;
      fs.renameSync(뿌리, 방.자리('원래빈폴더'));
      fs.symlinkSync(대상, 뿌리, 'junction');
    }
    return `${이전.dev}/${이전.ino}`;
  };
  assert.throws(() => 자동.남은것치우기(뿌리, undefined, 원본확인));
  assert.ok(바꿈);
  assert.ok(fs.lstatSync(뿌리).isSymbolicLink());
  assert.equal(fs.readFileSync(path.join(뿌리, 'a.txt'), 'utf8'), '합성 자료');
});

test('정션 제거가 한 번 거절되면 예정만 남기고 같은 링크로 재시도해 실제 제거 뒤에만 완료 처리한다', (t) => {
  const 방 = 시험방(t);
  const 뿌리 = 방.자리('잔여'), 대상 = 방.옛폴더('외부'), 연결 = path.join(뿌리, '이음');
  fs.mkdirSync(뿌리);
  fs.symlinkSync(대상, 연결, 'junction');
  const 제거 = fs.unlinkSync;
  let 처음 = true;
  t.mock.method(fs, 'unlinkSync', (p, ...인자) => {
    if (p === 연결 && 처음) { 처음 = false; throw Object.assign(new Error('파일 사용 중'), { code: 'EPERM' }); }
    return 제거(p, ...인자);
  });
  const 예정번호 = [];
  let 완료횟수 = 0;
  const 적기 = (행, 번호) => { 예정번호.push(번호); return () => { 완료횟수++; }; };
  assert.throws(() => 자동.남은것치우기(뿌리, 적기), /파일 사용 중/);
  assert.ok(fs.lstatSync(연결).isSymbolicLink());
  assert.equal(완료횟수, 0);
  assert.ok(자동.남은것치우기(뿌리, 적기).뿌리지움);
  assert.equal(완료횟수, 1);
  assert.equal(예정번호.length, 2);
  assert.equal(예정번호[0], 예정번호[1]);
  assert.equal(fs.readFileSync(path.join(대상, 'a.txt'), 'utf8'), '합성 자료');
});

test('복구 도구가 링크를 분리할 때 원래 링크를 확인한 뒤 한 번만 이동한다', (t) => {
  const 방 = 시험방(t);
  const 뿌리 = 방.자리('잔여'), 대상 = 방.옛폴더('외부'), 연결 = path.join(뿌리, '이음');
  const 분리위치 = 방.자리('분리한링크'), 교체위치 = 방.자리('이전링크');
  fs.mkdirSync(뿌리);
  fs.symlinkSync(대상, 연결, 'junction');
  let 교체 = true, 이동횟수 = 0;
  const 적기 = () => ({ 분리(p, 확인) {
    assert.equal(p, 연결);
    if (교체) {
      fs.renameSync(p, 교체위치);
      fs.writeFileSync(p, '새 자료');
    }
    확인();
    fs.renameSync(p, 분리위치);
    이동횟수++;
  } });
  assert.throws(() => 자동.남은것치우기(뿌리, 적기));
  assert.equal(fs.readFileSync(연결, 'utf8'), '새 자료');
  assert.equal(이동횟수, 0);
  fs.renameSync(연결, 방.자리('보관한새자료'));
  fs.renameSync(교체위치, 연결);
  교체 = false;
  const 결과 = 자동.남은것치우기(뿌리, 적기);
  assert.equal(이동횟수, 1);
  assert.deepEqual(결과.끊은, [{ 자리: '이음', 가리킨: 대상 }]);
  assert.ok(결과.뿌리지움);
  assert.equal(fs.readFileSync(path.join(분리위치, 'a.txt'), 'utf8'), '합성 자료');
});

// ── 12-13 C: 공간 — 바쁜 .tmp에서 보호가 잠깐 바뀌었다고 그날 회차를 통째로 버리지 않는다 ─────────────────

test('집계 중 보호가 바뀌면 처음부터 다시 골라 새로 지킨 폴더는 두고 나머지는 같은 회차에 옮긴다(12-13)', (t) => {
  const 방 = 시험방(t);
  let 번 = 0;
  const 결과 = 실제회차({ ...방.옵션, 다시고르기: undefined, 집계기록: 집계중(() => { 번 += 1; if (번 === 1) fs.writeFileSync(방.문서들[0], '.tmp/old-a'); }) }, 0);
  assert.equal(결과.멈춤, null);
  assert.equal(결과.다시고름.length, 1);
  assert.match(결과.다시고름[0], /바뀌었/);
  assert.deepEqual(결과.옮김.map((e) => e.이름), ['old-b'], '다시 고른 판의 보호(old-a)는 그대로 지킨다');
  assert.equal(fs.readFileSync(path.join(방.첫째, 'a.txt'), 'utf8'), '합성 자료');
  assert.ok(!fs.existsSync(방.둘째));
});

test('다시 골라도 계속 바뀌면 정한 횟수만큼만 다시 하고 아무것도 옮기지 않는다(12-13)', (t) => {
  const 방 = 시험방(t);
  let 번 = 0;
  const 결과 = 실제회차({ ...방.옵션, 다시고르기: 2, 집계기록: 집계중(() => { 번 += 1; fs.writeFileSync(방.문서들[0], 번 % 2 ? '.tmp/old-a' : '.tmp/old-b'); }) }, 1);
  assert.equal(결과.다시고름.length, 2);
  보류확인(방, 결과);
});

test('고르기에 쓴 시간이 한도를 넘을 것 같으면 다시 고르지 않는다(12-13)', (t) => {
  const 방 = 시험방(t);
  // 빠른 디스크에서는 첫 집계가 Date.now() 한 눈금 안에 끝난다. 같은 시간이 한 번 더 들면 한도를 넘도록 한다.
  let 시각 = Date.now();
  t.mock.method(Date, 'now', () => 시각);
  let 번 = 0;
  const 결과 = 실제회차({ ...방.옵션, 다시고르기: 5, 고르기한도분: 1, 집계기록: 집계중(() => {
    시각 += 35_000;
    번 += 1;
    fs.writeFileSync(방.문서들[0], 번 % 2 ? '.tmp/old-a' : '.tmp/old-b');
  }) }, 1);
  assert.equal(번, 1);
  assert.equal(결과.다시고름, undefined);
  보류확인(방, 결과);
});

test('잠금 뒤 첫 확인에서 막히면 아무것도 손대지 않았을 때만 다시 고른다(12-13)', (t) => {
  const 방 = 시험방(t);
  const 쓰기 = fs.writeFileSync;
  let 잠금 = 0;
  t.mock.method(fs, 'writeFileSync', function (p, ...나머지) {
    const 결과 = 쓰기.call(fs, p, ...나머지);
    if (p === path.join(path.dirname(방.옵션.장부), '자동.lock') && ++잠금 === 1) 쓰기(방.문서들[3], '다시 확인 .tmp/old-b');
    return 결과;
  });
  const 결과 = 실제회차({ ...방.옵션, 다시고르기: undefined }, 0);
  assert.equal(결과.다시고름.length, 1);
  assert.deepEqual(결과.옮김.map((e) => e.이름), ['old-a']);
  assert.ok(fs.existsSync(방.둘째), '잠금 뒤 새로 지킨 old-b는 남는다');
});

test('옮기는 중 살아 있는 문서의 글만 바뀌면 지키는 폴더를 다시 재어 잇고, 남은 후보를 새로 지키면 그 앞에서 멈춘다(12-13)', (t) => {
  for (const [바꿀글, 다옮김] of [['다른 세션의 트랙 메모 한 줄', true], ['이제 .tmp/old-a 와 .tmp/old-b 를 쓴다', false]]) {
    const 방 = 시험방(t);
    const 이름바꾸기 = fs.renameSync;
    let 바꿈 = false;
    const 가짜 = t.mock.method(fs, 'renameSync', (앞, 뒤) => {
      이름바꾸기(앞, 뒤);
      if (!바꿈 && String(앞).startsWith(방.옵션.임시 + path.sep)) { 바꿈 = true; fs.writeFileSync(방.문서들[0], 바꿀글); }
    });
    try {
      const 결과 = 실제회차({ ...방.옵션, 다시고르기: undefined }, 다옮김 ? 0 : 1);
      if (다옮김) {
        assert.equal(결과.멈춤, null, 바꿀글);
        assert.deepEqual(결과.옮김.map((e) => e.이름).sort(), ['old-a', 'old-b']);
      } else {
        assert.match(결과.멈춤, /지키는 폴더가 바뀌었다/);
        assert.equal(결과.옮김.length, 1, '먼저 옮긴 하나만 옮기고 새로 지킨 남은 후보는 둔다');
        assert.equal([방.첫째, 방.둘째].filter((p) => fs.existsSync(p)).length, 1);
      }
    } finally { 가짜.mock.restore(); }
  }
});
