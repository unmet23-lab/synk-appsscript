'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { 열기 } = require('../tools/lib/tmp-연결보관.cjs');

function 시험방(t) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-park-link-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 뿌리 = path.join(방, '원본'), 부모 = path.join(뿌리, '자료'), 대상 = path.join(방, '목표');
  fs.mkdirSync(부모, { recursive: true });
  fs.mkdirSync(대상);
  fs.writeFileSync(path.join(대상, '내용'), '대상 원본');
  const 상대 = path.join('자료', '링크'), p = path.join(뿌리, 상대), 실제 = path.join('검수', 'a__2');
  const 링크만들기 = (곳) => fs.symlinkSync(대상, 곳, process.platform === 'win32' ? 'junction' : 'dir');
  링크만들기(p);
  const 번호 = (q) => { const st = fs.lstatSync(q, { bigint: true }); return String(st.dev) + '/' + String(st.ino); };
  const 링크번호 = 번호(p), 연결 = { 자리: 상대, 가리킨: fs.readlinkSync(p) }, 파일 = path.join(방, '장부.json');
  fs.writeFileSync(파일, '[]');
  const 읽기 = () => JSON.parse(fs.readFileSync(파일, 'utf8'));
  const 기록 = (행) => {
    const 다음 = 읽기().filter((r) => r.자리 !== 행.자리).concat(행);
    fs.writeFileSync(파일 + '.tmp', JSON.stringify(다음));
    fs.renameSync(파일 + '.tmp', 파일);
  };
  const 열어 = (적기 = 기록) => 열기(뿌리, 실제, 읽기, 적기, () => 번호(뿌리));
  const 임시 = () => path.join(부모, 읽기()[0].보관이름);
  const 준비 = (모듈) => 모듈.준비(연결, 링크번호);
  return { 방, 뿌리, 부모, 대상, p, 상대, 실제, 연결, 번호, 링크번호, 파일, 링크만들기, 읽기, 기록, 열어, 임시, 준비 };
}

test('완료 기록의 rename 실패가 계속돼도 동일한 원본 링크를 보관하고 재시도 성공 뒤 한 번만 해제한다', (t) => {
  const f = 시험방(t), 저장 = fs.renameSync;
  const 거절 = t.mock.method(fs, 'renameSync', (a, b) => {
    if (b === f.파일 && JSON.parse(fs.readFileSync(a, 'utf8'))[0].단계 === '끊음') throw Object.assign(new Error('완료 저장 거절'), { code: 'EACCES' });
    return 저장(a, b);
  });
  let 직전 = 0;
  assert.throws(() => f.준비(f.열어()).분리(f.p, () => { 직전++; }), /완료 저장 거절/);
  assert.equal(직전, 1);
  assert.equal(f.읽기()[0].단계, '예정');
  assert.equal(fs.lstatSync(f.p, { throwIfNoEntry: false }), undefined);
  assert.equal(f.번호(f.임시()), f.링크번호);
  assert.throws(() => f.열어().이어하기(), /완료 저장 거절/);
  assert.equal(f.번호(f.임시()), f.링크번호);
  거절.mock.restore();
  assert.deepEqual(f.열어().이어하기(), [f.연결]);
  assert.equal(f.읽기()[0].단계, '끊음');
  assert.equal(f.읽기()[0].자리, path.join(f.실제, f.상대));
  assert.equal(fs.lstatSync(f.임시(), { throwIfNoEntry: false }), undefined);
  assert.deepEqual(f.열어().이어하기(), []);
  assert.equal(fs.readFileSync(path.join(f.대상, '내용'), 'utf8'), '대상 원본');
});

test('예정 저장 후 rename까지 못 갔어도 다음 회차가 같은 링크를 식별해 마친다', (t) => {
  const f = 시험방(t);
  f.준비(f.열어());
  assert.equal(f.번호(f.p), f.링크번호);
  assert.deepEqual(f.열어().이어하기(), [f.연결]);
  assert.deepEqual(f.열어().이어하기(), []);
});

test('완료행 저장 후 보관 링크 삭제가 실패하면 완료행과 실물을 함께 확인하고 재개한다', (t) => {
  const f = 시험방(t), 원래삭제 = fs.unlinkSync;
  const 거절 = t.mock.method(fs, 'unlinkSync', (p) => { if (p === f.임시()) throw new Error('삭제 거절'); return 원래삭제(p); });
  assert.throws(() => f.준비(f.열어()).분리(f.p, () => {}), /삭제 거절/);
  assert.equal(f.읽기()[0].단계, '끊음');
  assert.equal(f.번호(f.임시()), f.링크번호);
  거절.mock.restore();
  assert.deepEqual(f.열어().이어하기(), [f.연결]);
  fs.rmdirSync(f.부모);
  assert.deepEqual(f.열어().이어하기(), []);
});

for (const 경우 of ['둘 다 없음', '원래가 새 링크', '양쪽 있음', '보관 번호 교체', '보관 대상 변경 기록', '부모 정션', '경로 이탈', '레거시 예정']) {
  test('확정 근거가 달라진 예정 행은 보류한다 (' + 경우 + ')', (t) => {
    const f = 시험방(t);
    f.준비(f.열어());
    const 행 = f.읽기()[0], 임시 = f.임시();
    if (경우 === '둘 다 없음') fs.renameSync(f.p, path.join(f.방, '밖'));
    if (경우 === '원래가 새 링크') { fs.renameSync(f.p, path.join(f.방, '밖')); f.링크만들기(f.p); }
    if (경우 === '양쪽 있음') fs.writeFileSync(임시, '사용자 파일');
    if (경우 === '보관 번호 교체') { fs.renameSync(f.p, path.join(f.방, '밖')); f.링크만들기(임시); }
    if (경우 === '보관 대상 변경 기록') { fs.renameSync(f.p, 임시); 행.가리킨 += '-다른'; }
    if (경우 === '부모 정션') {
      const 이전 = path.join(f.방, '이전');
      fs.renameSync(f.부모, 이전);
      fs.symlinkSync(이전, f.부모, process.platform === 'win32' ? 'junction' : 'dir');
    }
    if (경우 === '경로 이탈') 행.자리 = [f.실제, '..', '밖'].join(path.sep);
    if (경우 === '레거시 예정') delete 행.보관이름;
    fs.writeFileSync(f.파일, JSON.stringify([행]));
    assert.throws(() => f.열어().이어하기(), /보류/);
    assert.equal(f.읽기()[0].단계, '예정');
    if (경우 === '양쪽 있음') assert.equal(fs.readFileSync(임시, 'utf8'), '사용자 파일');
    assert.equal(fs.readFileSync(path.join(f.대상, '내용'), 'utf8'), '대상 원본');
  });
}

test('이름이 비슷한 다른 묶음과 기존 완료행은 건드리지 않는다', (t) => {
  const f = 시험방(t);
  const 행 = { 자리: path.join(f.실제 + '다른', f.상대), 단계: '예정', 가리킨: '다른 곳' };
  const 이전 = { 자리: path.join(f.실제, '옛 링크'), 가리킨: '이전 대상' };
  fs.writeFileSync(f.파일, JSON.stringify([행, 이전]));
  assert.deepEqual(f.열어().이어하기(), []);
  assert.deepEqual(f.읽기(), [행, 이전]);
  assert.equal(f.번호(f.p), f.링크번호);
});

test('상위 모음과 하위 묶음은 자기 원본 번호와 실제 묶음 이름에 해당하는 기록만 잇는다', (t) => {
  const f = 시험방(t), 상위원본 = path.join(f.방, '다른 원본'), 상위실제 = path.dirname(f.실제);
  fs.mkdirSync(상위원본);
  const p = path.join(상위원본, '다른 링크');
  f.링크만들기(p);
  f.준비(f.열어());
  const 상위 = 열기(상위원본, 상위실제, f.읽기, f.기록);
  const 연결 = { 자리: '다른 링크', 가리킨: fs.readlinkSync(p) };
  상위.준비(연결, f.번호(p));
  assert.deepEqual(상위.이어하기(), [연결]);
  assert.equal(f.번호(f.p), f.링크번호);
  assert.deepEqual(f.열어().이어하기(), [f.연결]);
  assert.ok(f.읽기().every((r) => r.단계 === '끊음'));
});
