'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { 준비, 이어하기, 기록경로 } = require('../tools/lib/tmp-내려놓기복구.cjs');

function 시험방(t, 모음 = true) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-transfer-receipt-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 원래날 = path.join(방, '가까운', '20260101'), 목적날 = path.join(방, '먼', '20260101');
  const 이름 = 모음 ? path.join('검수', 'a') : 'a', 실제이름 = 이름 + '__2';
  const 원 = path.join(원래날, 이름), 중 = path.join(목적날, 모음 ? path.join('검수.옮기는중', 'a') : 'a.옮기는중');
  const 기존 = path.join(목적날, 이름), 끝 = path.join(목적날, 실제이름);
  const 장부 = path.join(방, '장부', '자동.jsonl'), 기록 = 기록경로(장부, 목적날);
  const 연결대상 = path.join(방, '연결 대상'), 연결 = path.join(원, '연결');
  for (const p of [원, 중, 기존, 연결대상]) fs.mkdirSync(p, { recursive: true });
  fs.writeFileSync(path.join(중, '내용'), '새 자료');
  fs.writeFileSync(path.join(기존, '내용'), '먼저 온 자료');
  fs.writeFileSync(path.join(연결대상, '내용'), '연결 대상');
  fs.symlinkSync(연결대상, 연결, process.platform === 'win32' ? 'junction' : 'dir');
  const 시작 = () => 준비(장부, 원래날, 목적날, 이름, 실제이름, 중);
  const 복구 = (콜백, 필터, 확인) => 이어하기(장부, 원래날, 목적날, 콜백, 필터, 확인);
  return { 방, 장부, 원래날, 목적날, 이름, 실제이름, 원, 중, 끝, 기존, 연결, 연결대상, 기록, 시작, 복구 };
}

for (const 모음 of [true, false]) {
  test((모음 ? '검수 묶음' : '일반 폴더') + '의 끝 번호를 보존하고 정산 실패나 강제 종료 후 같은 원본만 잇는다', (t) => {
    const f = 시험방(t, 모음);
    assert.equal(f.시작(), true);
    assert.ok(fs.existsSync(f.기록));
    assert.throws(f.시작, /먼저 마칠/);
    fs.renameSync(f.중, f.끝);
    assert.throws(() => f.복구(() => { throw new Error('정산 중단'); }), /정산 중단/);
    assert.ok(fs.existsSync(f.기록));
    assert.ok(fs.lstatSync(f.연결).isSymbolicLink());
    assert.throws(() => f.복구(() => true), /끝나지 않음/);
    assert.equal(f.복구((원래이름, 실제이름) => {
      assert.equal(원래이름, f.이름);
      assert.equal(실제이름, f.실제이름);
      assert.equal(fs.readFileSync(path.join(f.끝, '내용'), 'utf8'), '새 자료');
      fs.unlinkSync(f.연결);
      fs.rmdirSync(f.원);
      return { 뿌리지움: true };
    }), true);
    assert.equal(f.복구(() => assert.fail('이중 정산')), false);
    assert.equal(fs.readFileSync(path.join(f.기존, '내용'), 'utf8'), '먼저 온 자료');
    assert.equal(fs.readFileSync(path.join(f.연결대상, '내용'), 'utf8'), '연결 대상');
  });
}

test('이름을 확정하기 전 중단된 기록은 원래 링크와 중간 자료를 그대로 두고 닫는다', (t) => {
  const f = 시험방(t);
  f.시작();
  assert.equal(f.복구(() => assert.fail('rename 전 정산')), false);
  assert.equal(fs.existsSync(f.기록), false);
  assert.ok(fs.lstatSync(f.연결).isSymbolicLink());
  assert.equal(fs.readFileSync(path.join(f.중, '내용'), 'utf8'), '새 자료');
});

test('정산이 C 원본 제거까지 끝난 뒤 중단되었으면 같은 D 목적지 번호를 확인하고 기록만 닫는다', (t) => {
  const f = 시험방(t);
  f.시작();
  fs.renameSync(f.중, f.끝);
  fs.unlinkSync(f.연결);
  fs.rmdirSync(f.원);
  assert.equal(f.복구(() => assert.fail('완료한 정산')), false);
  assert.equal(fs.existsSync(f.기록), false);
});

for (const 교체 of ['원래', '최종', '중간', '최종 부모 정션', '원래 부모 정션', '다른 묶음', '경로 이탈']) {
  test('준비한 복구 기록과 다른 자리에는 정산을 적용하지 않는다 (' + 교체 + ')', (t) => {
    const f = 시험방(t);
    f.시작();
    if (교체 !== '중간') fs.renameSync(f.중, f.끝);
    if (['원래', '최종', '중간'].includes(교체)) {
      const p = { 원래: f.원, 최종: f.끝, 중간: f.중 }[교체];
      fs.renameSync(p, path.join(f.방, '이전'));
      fs.mkdirSync(p);
    } else if (교체.endsWith('정션')) {
      const 부모 = path.dirname(교체.startsWith('원래') ? f.원 : f.끝);
      const 이전 = path.join(f.방, '이전 부모');
      fs.renameSync(부모, 이전);
      fs.symlinkSync(이전, 부모, process.platform === 'win32' ? 'junction' : 'dir');
    } else {
      const 기록 = JSON.parse(fs.readFileSync(f.기록, 'utf8'));
      기록.실제이름 = 교체 === '경로 이탈' ? path.join('..', '외부') : path.join('검수', 'b');
      fs.writeFileSync(f.기록, JSON.stringify(기록));
    }
    let 호출 = 0;
    assert.throws(() => f.복구(() => { 호출++; }), /복구 보류/);
    assert.equal(호출, 0);
    assert.ok(fs.existsSync(f.기록));
    assert.equal(fs.readFileSync(path.join(f.연결대상, '내용'), 'utf8'), '연결 대상');
  });
}

test('C 잔여가 없는 폴더에는 기록을 만들지 않는다', (t) => {
  const f = 시험방(t);
  fs.renameSync(f.원, path.join(f.방, '다른 원본'));
  assert.equal(f.시작(), false);
  assert.equal(fs.existsSync(f.기록), false);
});

test('원래 날짜가 없어도 대기 뿌리와 확정된 목적지 번호가 맞으면 C에 손대지 않고 기록을 닫는다', (t) => {
  const f = 시험방(t);
  f.시작();
  fs.renameSync(f.중, f.끝);
  const 이전 = path.join(f.방, '먼저 치운 날짜');
  fs.renameSync(f.원래날, 이전);
  assert.equal(f.복구(() => assert.fail('사라진 날짜 정산')), false);
  assert.equal(fs.existsSync(f.기록), false);
  assert.ok(fs.lstatSync(path.join(이전, f.이름, '연결')).isSymbolicLink());
});

for (const 상황 of ['날짜 교체', '대기 뿌리 교체', 'rename 전 원래 날짜 소실']) {
  test('원래 날짜가 달라져 복구를 확정할 수 없으면 기록과 링크를 보존한다 (' + 상황 + ')', (t) => {
    const f = 시험방(t);
    f.시작();
    if (상황 !== 'rename 전 원래 날짜 소실') fs.renameSync(f.중, f.끝);
    const 원래 = 상황 === '대기 뿌리 교체' ? path.dirname(f.원래날) : f.원래날;
    fs.renameSync(원래, path.join(f.방, '원래 위치'));
    if (상황 !== 'rename 전 원래 날짜 소실') fs.mkdirSync(원래);
    assert.throws(() => f.복구(() => assert.fail('다른 날짜 정산')), /복구 보류/);
    assert.ok(fs.existsSync(f.기록));
  });
}

test('되돌릴 실제 이름이 다르면 다른 묶음의 영수증과 C의 연결을 그대로 유지한다', (t) => {
  const f = 시험방(t);
  f.시작();
  assert.equal(f.복구(() => assert.fail('다른 이름'), f.이름), false);
  assert.ok(fs.existsSync(f.기록));
  fs.renameSync(f.중, f.끝);
  assert.equal(f.복구(() => assert.fail('다른 이름'), f.이름), false);
  assert.ok(fs.lstatSync(f.연결).isSymbolicLink());
  assert.equal(f.복구(() => { fs.unlinkSync(f.연결); fs.rmdirSync(f.원); return { 뿌리지움: true }; }, f.실제이름), true);
  assert.equal(fs.existsSync(f.기록), false);
});

test('날짜 폴더의 _이어하기.json 메모와 이름이 같은 업무 폴더를 그대로 보존한다', (t) => {
  const f = 시험방(t);
  const 메모 = path.join(f.목적날, '_이어하기.json');
  fs.writeFileSync(메모, '사람이 쓴 메모');
  assert.equal(f.복구(() => assert.fail('업무 메모를 영수증으로 읽음')), false);
  f.시작();
  assert.match(path.basename(f.기록), /^[a-f0-9]{64}\.json$/);
  assert.equal(path.dirname(path.dirname(f.기록)), path.dirname(f.장부));
  assert.notEqual(f.기록, 기록경로(f.장부, path.join(f.방, '다른 대기', '20260101')));
  assert.equal(f.복구(() => assert.fail('rename 전')), false);
  assert.equal(fs.readFileSync(메모, 'utf8'), '사람이 쓴 메모');

  fs.renameSync(메모, path.join(f.방, '보관한 메모'));
  const 이름 = '_이어하기.json', 원래 = path.join(f.원래날, 이름), 중간 = path.join(f.목적날, 이름 + '.옮기는중');
  fs.renameSync(f.원, 원래);
  fs.renameSync(f.중, 중간);
  assert.equal(준비(f.장부, f.원래날, f.목적날, 이름, 이름, 중간), true);
  fs.renameSync(중간, 메모);
  assert.equal(f.복구((원래이름, 실제이름, 원본확인) => {
    assert.equal(원래이름, 이름);
    assert.equal(실제이름, 이름);
    assert.equal(원본확인(), JSON.parse(fs.readFileSync(f.기록)).원래번호);
    fs.unlinkSync(path.join(원래, '연결'));
    fs.rmdirSync(원래);
    return { 뿌리지움: true };
  }), true);
  assert.equal(fs.readFileSync(path.join(메모, '내용'), 'utf8'), '새 자료');
});

for (const 상황 of ['보호 검사 중 원본', '보호 검사 중 목적지', '정산 중 원본', '보호 보류']) {
  test('마지막 검사 이후에 같은 번호를 확인한 자료만 정산한다 (' + 상황 + ')', (t) => {
    const f = 시험방(t);
    f.시작();
    fs.renameSync(f.중, f.끝);
    const 교체 = () => {
      const p = 상황.endsWith('목적지') ? f.끝 : f.원;
      fs.renameSync(p, path.join(f.방, '확인할 때 있던 폴더'));
      fs.mkdirSync(p);
      fs.symlinkSync(f.연결대상, path.join(p, '새 연결'), process.platform === 'win32' ? 'junction' : 'dir');
    };
    let 정산호출 = 0;
    assert.throws(() => f.복구((원래, 실제, 원본확인) => {
      정산호출++;
      if (상황 === '정산 중 원본') 교체();
      원본확인();
      assert.fail('다른 폴더에 손대지 않는다');
    }, f.실제이름, () => {
      if (상황.startsWith('보호 검사 중')) 교체();
      return 상황 !== '보호 보류';
    }), /복구 보류/);
    assert.equal(정산호출, 상황 === '정산 중 원본' ? 1 : 0);
    assert.ok(fs.existsSync(f.기록));
    if (상황 !== '보호 보류') assert.ok(fs.lstatSync(path.join(상황.endsWith('목적지') ? f.끝 : f.원, '새 연결')).isSymbolicLink());
  });
}

test('정산 중 원본이 없어져도 뿌리를 직접 지운 증거가 없으면 복구 기록을 유지한다', (t) => {
  const f = 시험방(t);
  f.시작();
  fs.renameSync(f.중, f.끝);
  assert.throws(() => f.복구(() => {
    fs.renameSync(f.원, path.join(f.방, '다른 작업이 옮긴 원본'));
    return null;
  }), /끝나지 않음/);
  assert.ok(fs.existsSync(f.기록));
});
