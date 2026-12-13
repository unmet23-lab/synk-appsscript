'use strict';

// .tmp 자동 정리 — 임시 폴더에 가짜 .tmp · 정리 대기 · 먼 정리 대기를 만들어 본다. 실제 .tmp · 정리 대기 · D:는 건드리지 않는다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 자동 = require('../tools/tmp자동정리.js');
const 목록도구 = require('../tools/tmp정리목록.js');

const 윈도우 = process.platform === 'win32';
const 하루 = 24 * 60 * 60 * 1000;
function 옛날로(p, 일) {
  const 시각 = new Date(Date.now() - 일 * 하루);
  // 연결은 따라 들어가지 않고 연결 자체의 시각만 되돌린다(훑기는 연결의 시각도 「마지막 손댄 때」로 센다)
  const 돌기 = (q) => { for (const e of fs.readdirSync(q, { withFileTypes: true })) { const r = path.join(q, e.name); if (e.isSymbolicLink()) { fs.lutimesSync(r, 시각, 시각); continue; } if (e.isDirectory()) 돌기(r); fs.utimesSync(r, 시각, 시각); } };
  if (fs.statSync(p).isDirectory()) 돌기(p);
  fs.utimesSync(p, 시각, 시각);
}
function 방만들기(이름) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), `synk-tmp-auto-${이름}-`));
  const 자리 = { 방, 임시: path.join(방, '저장소', '.tmp'), 대기: path.join(방, '정리대기'), 먼대기: path.join(방, '먼정리대기'),
    트랙: path.join(방, '저장소', 'docs', '_ops', '트랙.md'), 장부: path.join(방, '기록', '자동.jsonl') };
  fs.mkdirSync(자리.임시, { recursive: true });
  const 만들기 = (이름2, 파일들, 일) => {
    for (const [f, 내용] of 파일들) { const p = path.join(자리.임시, 이름2, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 내용); }
    if (일 !== undefined) 옛날로(path.join(자리.임시, 이름2), 일);
  };
  const 문서 = (글) => { fs.mkdirSync(path.dirname(자리.트랙), { recursive: true }); fs.writeFileSync(자리.트랙, 글); };
  const 옵션 = (더 = {}) => ({ 임시: 자리.임시, 대기: 자리.대기, 먼대기: 자리.먼대기, 문서들: [자리.트랙], 장부: 자리.장부, 저장소: path.join(방, '저장소'), 명령줄들: () => '', ...더 });
  const 이름들 = (더) => 자동.고르기(옵션(더)).옮길.map((c) => c.이름).sort();
  return { ...자리, 만들기, 문서, 옵션, 이름들, 치우기: () => fs.rmSync(방, { recursive: true, force: true }) };
}
const 오늘이름 = () => { const d = new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
const 넘는다 = () => { const e = new Error('드라이브를 넘는다'); e.code = 'EXDEV'; throw e; };

test('일일 목록은 실제 집계 폴더 128개부터 Go에 보내고 실패한 묶음 전체를 Node로 다시 잰다', () => {
  const 방 = 방만들기('go-threshold');
  try {
    방.문서('');
    fs.mkdirSync(path.join(방.임시, '검수'));
    fs.mkdirSync(방.대기);
    for (let i = 0; i < 128; i++) {
      fs.mkdirSync(path.join(방.임시, '검수', String(i)));
      if (i < 127) {
        fs.mkdirSync(path.join(방.임시, String(i)));
        fs.mkdirSync(path.join(방.대기, String(i)));
      }
    }
    fs.writeFileSync(path.join(방.임시, '폴더가 아닌 파일'), '');
    fs.writeFileSync(path.join(방.대기, '폴더가 아닌 파일'), '');
    for (let i = 0; i < 5; i++) 방.만들기('보존_' + i, [['자료.txt', 'x']]);
    const 지금 = Date.now();
    const 기준 = () => 자동.고르기(방.옵션({ 지금, 집계: 'node' }));
    const 순서 = [], 확정 = [];
    const 모드 = (실패) => {
      순서.length = 0;
      확정.length = 0;
      return 자동.고르기(방.옵션({ 지금, 집계기록: (e) => 순서.push(e), 집계경로기록: (p) => 확정.push(p), 묶음훑기: (경로들) => {
        assert.equal(경로들.length, 128);
        return 실패 ? null : 경로들.map(목록도구.훑기);
      } }));
    };
    const 첫판 = 모드(false);
    assert.deepEqual(첫판, 기준());
    assert.equal(첫판.목록.잰폴더.filter((f) => f.이름.startsWith('보존_') && f.바이트 === 1).length, 5);
    assert.equal(확정.length, 128);
    assert.ok(확정.every((p) => path.dirname(p) === path.join(방.임시, '검수')));
    assert.deepEqual(순서, [
      { 구간: '임시', 폴더수: 127, 방식: 'node' }, { 구간: '모음/검수', 폴더수: 128, 방식: 'go' },
    ]);
    fs.mkdirSync(path.join(방.임시, '128번째'));
    fs.mkdirSync(path.join(방.대기, '128번째'));
    assert.deepEqual(모드(false), 기준());
    assert.deepEqual(순서.map((e) => e.방식), ['go', 'go']);
    assert.equal(확정.length, 256);
    assert.ok(확정.every((p) => !path.basename(p).startsWith('보존_')));
    assert.deepEqual(모드(true), 기준());
    assert.deepEqual(순서.map((e) => e.방식), ['node-fallback', 'node-fallback']);
    assert.equal(확정.length, 0);
    const 수동 = [];
    목록도구.목록만들기({ 임시: 방.임시, 대기: 방.대기, 집계기록: (e) => 수동.push(e) });
    assert.deepEqual(수동.map((e) => e.방식), ['node', 'node']);
  } finally { 방.치우기(); }
});

test('집계 도중 루트의 종류나 보존 표식이 바뀌면 모든 이동을 보류하고 다음 회차가 다시 고른다', () => {
  const 방 = 방만들기('go-race');
  try {
    방.문서('');
    const 표본 = [방.임시, path.join(방.임시, '검수')];
    fs.mkdirSync(표본[1]);
    const 연결대상 = path.join(방.방, '연결 대상');
    fs.mkdirSync(연결대상);
    for (const 뿌리 of 표본) {
      for (let i = 0; i < 128; i++) {
        const p = path.join(뿌리, String(i));
        fs.mkdirSync(p);
        옛날로(p, 12);
      }
    }
    let 호출 = 0;
    const 결과 = 자동.고르기(방.옵션({ 묶음훑기(경로들) {
      호출++;
      const 값 = 경로들.map(목록도구.훑기);
      const 뿌리 = path.dirname(경로들[0]);
      fs.rmdirSync(path.join(뿌리, '1'));
      fs.symlinkSync(연결대상, path.join(뿌리, '1'), 윈도우 ? 'junction' : 'dir');
      fs.rmdirSync(path.join(뿌리, '2'));
      fs.writeFileSync(path.join(뿌리, '2'), '');
      fs.writeFileSync(path.join(뿌리, '3', '_보존.txt'), '');
      return 값;
    } }));
    assert.equal(호출, 2);
    assert.equal(결과.목록.보호변경, true);
    assert.deepEqual(결과.옮길, []);
    const 잰 = new Set(결과.목록.잰폴더.map((f) => f.이름));
    const 다음 = 자동.고르기(방.옵션({ 집계: 'node' }));
    assert.equal(다음.멈춤, null);
    const 옮길 = new Set(다음.옮길.map((f) => f.이름));
    for (const 앞 of ['', '검수/']) {
      for (const 교체 of ['1', '2']) assert.ok(!잰.has(앞 + 교체));
      for (const 보호 of ['1', '2', '3']) assert.ok(!옮길.has(앞 + 보호));
      assert.ok(옮길.has(앞 + '4'));
    }
  } finally { 방.치우기(); }
});

test('새 실폴더나 끝까지 읽지 못한 실폴더의 참조는 임시·검수 양쪽에서 그 회차 이동을 막는다', (t) => {
  for (const 모음 of ['', '검수']) {
    const 방 = 방만들기(모음 ? 'go-replaced-bundle' : 'go-replaced-folder');
    try {
      방.문서('');
      방.만들기('old-target', [['old.bin', 'x']], 12);
      const 뿌리 = path.join(방.임시, 모음);
      fs.mkdirSync(뿌리, { recursive: true });
      for (let i = 0; i < 128; i++) fs.mkdirSync(path.join(뿌리, String(i)));
      const 교체할곳 = path.join(뿌리, 'was-replaced');
      fs.mkdirSync(교체할곳);
      const 새폴더 = path.join(방.방, '새 실폴더');
      fs.mkdirSync(새폴더);
      fs.writeFileSync(path.join(새폴더, 'config.js'), 'const root = ".tmp/old-target";');
      const 차단확인 = (결과) => {
        assert.equal(결과.목록.참조잘림, true);
        assert.match(결과.멈춤, /참조/);
        assert.deepEqual(결과.옮길, []);
      };
      차단확인(자동.고르기(방.옵션({ 묶음훑기(경로들) {
        const 값 = 경로들.map(목록도구.훑기);
        if (경로들.includes(교체할곳)) {
          fs.rmdirSync(교체할곳);
          fs.renameSync(새폴더, 교체할곳);
        }
        return 값;
      } })));
      const 다시 = 자동.고르기(방.옵션({ 집계: 'node' }));
      assert.deepEqual(다시.목록.참조로남김.find((c) => c.이름 === 'old-target').가리킨,
        [모음 ? '검수/was-replaced' : 'was-replaced']);
      // 폴더가 중간에 안 보였다가 같은 식별자로 돌아온 경우도 훑은 내용이 없다.
      차단확인(자동.고르기(방.옵션({ 묶음훑기: (경로들) => 경로들.map((p) =>
        p === 교체할곳 ? { 최신: 0, 크기: 0, 파일: 0, 없음: true } : 목록도구.훑기(p)) })));
      // 먼저 경로를 모을 때는 있었지만, 묶음 직전 첫 lstat만 실패한 경우.
      const 원래조회 = fs.lstatSync;
      let 처음 = true;
      const 감춤 = t.mock.method(fs, 'lstatSync', (p, 옵션) => {
        if (p === 교체할곳 && 옵션?.bigint && 처음) {
          처음 = false;
          throw Object.assign(new Error('첫 조회 때 경로가 사라짐'), { code: 'ENOENT' });
        }
        return 원래조회(p, 옵션);
      });
      try { 차단확인(자동.고르기(방.옵션({ 묶음훑기: (경로들) => 경로들.map(목록도구.훑기) }))); }
      finally { 감춤.mock.restore(); }
      assert.equal(처음, false);
    } finally { 방.치우기(); }
  }
});

test('임시·검수의 마지막 폴더 조회가 거절되거나 처음 파일·링크가 참조 폴더로 바뀌면 옮기지 않는다', (t) => {
  for (const 모음 of ['', '검수']) {
    for (const 종류 of ['접근 거부', '파일', '링크']) {
      const 방 = 방만들기('go-unconfirmed-reference');
      try {
        방.문서('');
        방.만들기('old-target', [['old.bin', 'x']], 12);
        const 뿌리 = path.join(방.임시, 모음);
        fs.mkdirSync(뿌리, { recursive: true });
        for (let i = 0; i < 128; i++) fs.mkdirSync(path.join(뿌리, String(i)));
        const 볼곳 = path.join(뿌리, 'zz-reference');
        const 만들기 = () => {
          fs.mkdirSync(볼곳);
          fs.writeFileSync(path.join(볼곳, 'config.js'), 'const root = ".tmp/old-target";');
        };
        if (종류 === '파일') fs.writeFileSync(볼곳, '');
        else if (종류 === '링크') {
          const 연결대상 = path.join(방.방, '시험 폴더');
          fs.mkdirSync(연결대상);
          fs.symlinkSync(연결대상, 볼곳, 윈도우 ? 'junction' : 'dir');
        } else 만들기();
        let 집계끝 = false, 거부횟수 = 0;
        const 원래조회 = fs.lstatSync;
        const 조회 = t.mock.method(fs, 'lstatSync', (p, 옵션) => {
          if (종류 === '접근 거부' && 집계끝 && p === 볼곳 && 옵션?.bigint) {
            거부횟수++;
            throw Object.assign(new Error('끝 식별자 조회를 거부함'), { code: 'EACCES' });
          }
          return 원래조회(p, 옵션);
        });
        let 결과;
        try {
          결과 = 자동.고르기(방.옵션({ 묶음훑기(경로들) {
            const 값 = 경로들.map(목록도구.훑기);
            if (path.dirname(경로들[0]) === 뿌리) {
              if (종류 !== '접근 거부') { fs.unlinkSync(볼곳); 만들기(); }
              집계끝 = true;
            }
            return 값;
          } }));
        } finally { 조회.mock.restore(); }
        assert.equal(집계끝, true);
        if (종류 === '접근 거부') assert.ok(거부횟수 > 0);
        assert.equal(결과.목록.참조잘림, true);
        assert.deepEqual(결과.옮길, []);
        assert.match(결과.멈춤, /참조/);
        const 안정 = 자동.고르기(방.옵션({ 집계: 'node' }));
        assert.equal(안정.멈춤, null);
        assert.deepEqual(안정.목록.참조로남김.find((c) => c.이름 === 'old-target').가리킨,
          [모음 ? '검수/zz-reference' : 'zz-reference']);
      } finally { 방.치우기(); }
    }
  }
});

test('큰 예약의 Node 재집계나 참조 본문 읽기에서 접근을 거부하면 정리 후보를 비운다', (t) => {
  const 방 = 방만들기('go-fallback-denied');
  try {
    방.문서('');
    방.만들기('old-target', [['old.bin', 'x']], 12);
    방.만들기('source', [['sub/config.js', 'const root = ".tmp/old-target";']]);
    for (let i = 0; i < 126; i++) fs.mkdirSync(path.join(방.임시, String(i)));
    const 하위 = path.join(방.임시, 'source', 'sub');
    for (const [함수, 대상] of [['readdirSync', 하위], ['lstatSync', path.join(하위, 'config.js')], ['readFileSync', path.join(하위, 'config.js')]]) {
      const 원래 = fs[함수];
      let 거부 = 0;
      const 거절 = t.mock.method(fs, 함수, (p, ...인자) => {
        if (p !== 대상) return 원래(p, ...인자);
        거부++;
        throw Object.assign(new Error('시험 경로 읽기 거절'), { code: 'EACCES' });
      });
      try {
        const 결과 = 자동.고르기(방.옵션({ 묶음훑기: () => null }));
        assert.ok(거부 > 0);
        assert.equal(결과.목록.참조잘림, true);
        assert.deepEqual(결과.옮길, []);
        const 글 = 목록도구.글로(결과.목록);
        assert.match(글, /정리 후보를 비웠어요/);
        assert.doesNotMatch(글, /상한에 걸림/);
      } finally { 거절.mock.restore(); }
    }
  } finally { 방.치우기(); }
});

test('구간에서 사라졌던 참조 폴더가 다음 구간에서 돌아오면 마지막 확인에서 고르기를 멈춘다', (t) => {
  for (const 모음 of ['', '검수']) {
    const 방 = 방만들기('go-back-between-batches');
    try {
      방.문서('');
      방.만들기('old-target', [['old.bin', 'x']], 12);
      방.만들기(모음 ? '검수/source' : 'source', [['config.js', 'const root = ".tmp/old-target";']]);
      const 검수 = path.join(방.임시, '검수');
      fs.mkdirSync(검수, { recursive: true });
      const 뿌리 = 모음 ? 검수 : 방.임시, 다음뿌리 = 모음 ? 방.대기 : 검수;
      for (const p of [뿌리, 다음뿌리]) {
        fs.mkdirSync(p, { recursive: true });
        for (let i = 0; i < 128; i++) fs.mkdirSync(path.join(p, String(i)));
      }
      const 참조폴더 = path.join(뿌리, 'source'), 잠시 = path.join(방.방, '잠시');
      const 원래열거 = fs.readdirSync;
      const 열거 = t.mock.method(fs, 'readdirSync', (p, ...인자) => {
        if (p === 다음뿌리 && fs.existsSync(잠시)) fs.renameSync(잠시, 참조폴더);
        return 원래열거(p, ...인자);
      });
      const 결과 = 자동.고르기(방.옵션({ 묶음훑기(경로들) {
        const 값 = 경로들.map(목록도구.훑기);
        const 부모 = path.dirname(경로들[0]);
        if (부모 === 뿌리) fs.renameSync(참조폴더, 잠시);
        return 값;
      } }));
      열거.mock.restore();
      assert.ok(fs.existsSync(path.join(참조폴더, 'config.js')));
      assert.equal(결과.목록.참조잘림, true);
      assert.deepEqual(결과.옮길, []);
      assert.deepEqual(자동.고르기(방.옵션({ 집계: 'node' })).목록.참조로남김[0].가리킨, [모음 ? '검수/source' : 'source']);
    } finally { 방.치우기(); }
  }
});

test('대기 128개는 Node가 날짜마다 한 번 읽고 그때 읽은 용량을 숫자로 합한다', (t) => {
  const 방 = 방만들기('go-wait-size');
  try {
    방.문서('');
    fs.mkdirSync(방.대기);
    for (let i = 0; i < 127; i++) fs.mkdirSync(path.join(방.대기, String(i)));
    fs.mkdirSync(path.join(방.대기, 'today'));
    const [첫날, 다음날] = fs.readdirSync(방.대기).slice(0, 2).map((이름) => path.join(방.대기, 이름));
    fs.writeFileSync(path.join(첫날, 'data'), Buffer.alloc(1048576));
    let 호출 = 0;
    const 옵션 = 방.옵션({ 묶음훑기: () => { 호출++; return null; } });
    const 결과 = 자동.고르기(옵션);
    assert.equal(결과.목록.대기폴더, 128);
    assert.equal(결과.목록.대기MB, 1);
    const 원래 = fs.lstatSync;
    const 조회 = t.mock.method(fs, 'lstatSync', (p, ...인자) => {
      if (p === 첫날) fs.renameSync(첫날, path.join(방.방, '이전 날짜'));
      if (p === 다음날) {
        fs.mkdirSync(첫날);
        fs.writeFileSync(path.join(첫날, '새 자료'), Buffer.alloc(2 * 1048576));
      }
      return 원래(p, ...인자);
    });
    const 교체중 = 자동.고르기(옵션);
    조회.mock.restore();
    assert.equal(교체중.목록.대기폴더, 128);
    assert.equal(교체중.목록.대기MB, 0);
    assert.equal(교체중.멈춤, null);
    assert.equal(자동.고르기(옵션).목록.대기MB, 2);
    assert.equal(호출, 0);
  } finally { 방.치우기(); }
});

test('보존 접두사는 크기만 재지만 실제 보호 표식이나 제외 목록을 읽을 수 없으면 고르기를 멈춘다', (t) => {
  const 방 = 방만들기('go-protection-only');
  try {
    방.문서('');
    방.만들기('old-target', [['old.txt', 'x']], 12);
    방.만들기('보존_작업', [['겉.txt', 'x'], ['sub/config.js', '".tmp/old-target"']]);
    for (let i = 0; i < 126; i++) fs.mkdirSync(path.join(방.임시, String(i)));
    const 보호 = path.join(방.임시, '보존_작업');
    const 거절 = (함수, 대상) => {
      const 원래 = fs[함수];
      return t.mock.method(fs, 함수, (p, ...인자) => {
        if (p === 대상) throw Object.assign(new Error('시험 자료 접근 거부'), { code: 'EACCES' });
        return 원래(p, ...인자);
      });
    };
    const 구간 = [];
    const 옵션 = 방.옵션({ 묶음훑기: () => null, 집계기록: (e) => 구간.push(e) });
    const 측정 = 거절('readdirSync', path.join(보호, 'sub'));
    for (const 방식 of ['node', 'node-fallback']) {
      const 결과 = 자동.고르기(옵션);
      assert.equal(구간.at(-1).방식, 방식);
      assert.deepEqual(결과.옮길.map((f) => f.이름), ['old-target']);
      assert.equal(결과.목록.잰폴더.find((f) => f.이름 === '보존_작업').바이트, 1);
      if (방식 === 'node') fs.mkdirSync(path.join(방.임시, '128번째'));
    }
    측정.mock.restore();
    for (const [함수, 대상] of [['statSync', path.join(방.임시, 'old-target', '_보존.txt')], ['readFileSync', path.join(방.임시, '_정리제외.txt')]]) {
      const 표식 = 거절(함수, 대상);
      const 결과 = 자동.고르기(옵션);
      표식.mock.restore();
      assert.equal(결과.목록.참조잘림, true);
      assert.deepEqual(결과.옮길, []);
    }
  } finally { 방.치우기(); }
});

test('확정 소실한 독립 후보·검수 묶음 행만 빼고 다른 후보와 보호 근거는 남긴다', (t) => {
  const 방 = 방만들기('go-confirmed-missing');
  try {
    방.문서('');
    fs.mkdirSync(방.대기);
    for (const 이름 of ['old-a', 'old-b', 'old-target', '검수/old-a', '검수/old-b']) 방.만들기(이름, [['old.txt', 'x']], 12);
    방.만들기('recent', [['config.js', '".tmp/old-target"']]);
    const 원래 = fs.readdirSync;
    t.mock.method(fs, 'readdirSync', (p, ...인자) => {
      if (p === 방.대기) {
        for (const 이름 of ['old-a', '검수/old-a']) {
          fs.renameSync(path.join(방.임시, 이름), path.join(방.방, 이름.replace('/', '-')));
        }
      }
      return 원래(p, ...인자);
    });
    const 결과 = 자동.고르기(방.옵션());
    assert.equal(결과.멈춤, null);
    assert.deepEqual(결과.옮길.map((f) => f.이름).sort(), ['old-b', '검수/old-b'].sort());
    assert.deepEqual(결과.목록.잰폴더.map((f) => f.이름).sort(), ['old-b', 'old-target', 'recent', '검수/old-b'].sort());
    assert.deepEqual(결과.목록.참조로남김, [{ 이름: 'old-target', 가리킨: ['recent'] }]);
  } finally { 방.치우기(); }
});

test('남기던 최신 릴리스가 사라지면 대기를 한 번만 재고 보류하며 다음 예약이 승격된 판의 참조를 지킨다', (t) => {
  const 방 = 방만들기('go-release-promoted');
  try {
    방.문서('');
    fs.mkdirSync(방.대기);
    방.만들기('old-target', [['old.txt', 'x']], 12);
    방.만들기('other-old', [['old.txt', 'x']], 12);
    방.만들기('svc-release-20261130', [['config.js', '"latest"']]);
    방.만들기('svc-release-20261129', [['config.js', '"second"']]);
    방.만들기('svc-release-20261128', [['config.js', '".tmp/old-target"']]);
    for (let i = 0; i < 123; i++) fs.mkdirSync(path.join(방.임시, String(i)));
    const 구간 = [], 확정 = [];
    let 대기열거 = 0;
    const 원래 = fs.readdirSync;
    t.mock.method(fs, 'readdirSync', (p, ...인자) => {
      if (p === 방.대기 && ++대기열거 === 1) fs.renameSync(path.join(방.임시, 'svc-release-20261130'), path.join(방.방, '제거된 판'));
      return 원래(p, ...인자);
    });
    const 결과 = 자동.고르기(방.옵션({ 집계기록: (e) => 구간.push(e.방식), 집계경로기록: (p) => 확정.push(p), 묶음훑기: (ps) => ps.map(목록도구.훑기) }));
    assert.deepEqual(구간, ['go']);
    assert.equal(대기열거, 1);
    assert.deepEqual(확정, []);
    assert.equal(결과.목록.보호변경, true);
    assert.deepEqual(결과.옮길, []);
    const 다음 = 자동.고르기(방.옵션({ 집계: 'node' }));
    assert.equal(다음.멈춤, null);
    assert.deepEqual(다음.옮길.map((f) => f.이름), ['other-old']);
    assert.deepEqual(다음.목록.참조로남김, [{ 이름: 'old-target', 가리킨: ['svc-release-20261128'] }]);
  } finally { 방.치우기(); }
});

test('보호 참조 오류·검수 사슬·표식 변경은 127, 128, Node 재집계 모두 보류 후 복구된다', (t) => {
  for (const 방식 of ['node', 'go', 'node-fallback']) {
    const 방 = 방만들기('go-protection-one-pass');
    try {
      방.문서('');
      fs.mkdirSync(방.대기);
      방.만들기('old-target', [['내용.txt', 'x']], 12);
      방.만들기('old-b', [['내용.txt', 'x']], 12);
      방.만들기('a-source', [['config.js', '".tmp/old-target"']], 12);
      방.만들기('keep', [['_보존.txt', ''], ['config.js', '".tmp/old-target"']]);
      방.만들기('보존_작업', [['용량', 'x']]);
      const 이전 = path.join(방.임시, '검수', '이전'), 지금 = path.join(방.임시, '검수', '지금');
      방.만들기('검수/이전', [['묶음.json', '{}']], 12);
      const 묶음 = path.join(지금, '묶음.json');
      const 원래앞 = JSON.stringify({ 앞: { 폴더: 이전, 이름: '이전' } });
      방.만들기('검수/지금', [['묶음.json', 원래앞]]);
      for (let i = 3; i < (방식 === 'node' ? 127 : 128); i++) fs.mkdirSync(path.join(방.임시, String(i)));
      for (let i = 2; i < (방식 === 'node' ? 127 : 128); i++) fs.mkdirSync(path.join(방.임시, '검수', String(i)));
      const 경과 = [], 옵션 = 방.옵션({ 지금: Date.now(), 집계기록: (e) => 경과.push(e.방식), 묶음훑기: (ps) => 방식 === 'node-fallback' ? null : ps.map(목록도구.훑기) });
      const 표식 = path.join(방.임시, 'a-source', '_보존.txt'), 제외 = path.join(방.임시, '_정리제외.txt');
      fs.writeFileSync(제외, '# 시험 주석');
      const 평소 = 자동.고르기(옵션);
      assert.deepEqual(경과, [방식, 방식]);
      assert.equal(평소.멈춤, null);
      assert.deepEqual(평소.옮길.map((x) => x.이름).sort(), ['a-source', 'old-b']);
      const 복구확인 = () => {
        const 다음 = 자동.고르기(옵션);
        assert.equal(다음.멈춤, null);
        assert.deepEqual(다음.옮길.map((f) => f.이름), 평소.옮길.map((f) => f.이름));
        assert.deepEqual(다음.목록.참조로남김, 평소.목록.참조로남김);
      };
      const 보류확인 = () => {
        const 결과 = 자동.고르기(옵션);
        assert.equal(결과.목록.보호변경, true);
        assert.deepEqual(결과.옮길, []);
      };
      // 읽어야 할 보호 본문 또는 앞고리만 공유 거부한다.
      for (const 대상 of [path.join(방.임시, 'keep', 'config.js'), 묶음]) {
        const 원래 = fs.readFileSync;
        const 가림 = t.mock.method(fs, 'readFileSync', (p, ...인자) => {
          if (p === 대상) throw Object.assign(new Error('공유 거부'), { code: 'EACCES' });
          return 원래(p, ...인자);
        });
        try { 보류확인(); } finally { 가림.mock.restore(); }
        복구확인();
      }
      // 오직 측정 중인 합성 폴더에서만 상태를 바꾼다.
      const 잠시 = path.join(방.방, '이전_옮김'), 다른곳 = path.join(방.방, '다른 검수 사본');
      fs.mkdirSync(다른곳);
      fs.writeFileSync(path.join(다른곳, '묶음.json'), '{}');
      for (const [시점, 변경, 복구] of [
        [path.join(방.임시, '보존_작업'), () => fs.writeFileSync(표식, ''), () => { fs.unlinkSync(표식); 옛날로(path.dirname(표식), 12); }],
        [방.대기, () => fs.writeFileSync(제외, 'old-b'), () => fs.writeFileSync(제외, '# 다시 주석')],
        [방.대기, () => fs.writeFileSync(묶음, '{}'), () => fs.writeFileSync(묶음, 원래앞)],
        [방.대기, () => { fs.renameSync(이전, 잠시); fs.symlinkSync(다른곳, 이전, 윈도우 ? 'junction' : 'dir'); }, () => { fs.unlinkSync(이전); fs.renameSync(잠시, 이전); }],
      ]) {
        const 원래 = fs.readdirSync;
        let 바꿈 = 0;
        const 사건 = t.mock.method(fs, 'readdirSync', (p, ...인자) => {
          if (p === 시점 && !바꿈++) 변경();
          return 원래(p, ...인자);
        });
        try { 보류확인(); } finally { 사건.mock.restore(); 복구(); }
        복구확인();
      }
      const 원래 = fs.readdirSync;
      const 무관 = t.mock.method(fs, 'readdirSync', (p, ...인자) => {
        if (p === 방.대기) {
          fs.writeFileSync(path.join(방.임시, 'keep', '_보존.txt'), '표식의 길이만 바뀜');
          fs.writeFileSync(묶음, JSON.stringify({ 메모: '다른 기록', 앞: JSON.parse(원래앞).앞 }));
          fs.writeFileSync(제외, '# 설명만 바뀜');
        }
        return 원래(p, ...인자);
      });
      try { 복구확인(); } finally { 무관.mock.restore(); }
    } finally { 방.치우기(); }
  }
});

test('오래된 독립 릴리스의 확정 소실과 통계용 일반 파일의 복귀는 다른 후보의 보호를 바꾸지 않는다', (t) => {
  for (const 상황 of ['단독 릴리스', '판이 모두 오래됨', '통계 파일', '통계 파일이 실폴더가 됨']) {
    const 방 = 방만들기('go-independent');
    try {
      방.문서('');
      fs.mkdirSync(방.대기);
      방.만들기('old-b', [['내용.txt', 'x']], 12);
      const 판 = 'svc-release-20261130', 로그 = path.join(방.임시, 'scan.log');
      if (상황.includes('릴리스') || 상황.includes('오래됨')) {
        방.만들기(판, [['a', 'x']], 12);
        if (상황.includes('오래됨')) for (const 이름 of ['svc-release-20261129', 'svc-release-20261128']) 방.만들기(이름, [['a', 'x']], 12);
      } else fs.writeFileSync(로그, '');
      const 원래조회 = fs.lstatSync, 원래열거 = fs.readdirSync;
      let 사라짐 = false;
      const 조회 = t.mock.method(fs, 'lstatSync', (p, ...인자) => {
        if (p === 로그 && !사라짐) { fs.unlinkSync(로그); 사라짐 = true; }
        return 원래조회(p, ...인자);
      });
      const 열거 = t.mock.method(fs, 'readdirSync', (p, ...인자) => {
        if (p === 방.대기) {
          if (사라짐) {
            if (상황.includes('실폴더')) fs.mkdirSync(로그);
            else fs.writeFileSync(로그, '두 번째');
          } else fs.renameSync(path.join(방.임시, 판), path.join(방.방, '치운 판'));
        }
        return 원래열거(p, ...인자);
      });
      const 결과 = 자동.고르기(방.옵션());
      조회.mock.restore();
      열거.mock.restore();
      if (상황.includes('실폴더') || 상황.includes('오래됨')) {
        assert.equal(결과.목록.보호변경, true);
        assert.deepEqual(결과.옮길, []);
      } else {
        assert.equal(결과.멈춤, null, 상황);
        assert.ok(결과.옮길.some((f) => f.이름 === 'old-b'));
        assert.ok(!결과.목록.잰폴더.some((f) => f.이름 === 판));
      }
    } finally { 방.치우기(); }
  }
});

test('월간·일일 목록에서 오래된 세 릴리스의 남길 순위가 바뀌면 그 회차 전체를 보류한다', (t) => {
  for (const 일수 of [7, 14]) {
    const 방 = 방만들기('go-release-rank');
    try {
      fs.mkdirSync(방.대기);
      const 맨앞 = 'svc-release-20261130', 셋째 = 'svc-release-20261128';
      for (const 이름 of [맨앞, 'svc-release-20261129', 셋째, 'old-lib']) 방.만들기(이름, [['옛자료', 'x']], 30);
      const 원래 = fs.readdirSync;
      const 사건 = t.mock.method(fs, 'readdirSync', (p, ...인자) => {
        if (p === 방.대기) {
          fs.renameSync(path.join(방.임시, 맨앞), path.join(방.방, '옮긴 맨앞'));
          fs.writeFileSync(path.join(방.임시, 셋째, '새참조.cjs'), '".tmp/old-lib"');
        }
        return 원래(p, ...인자);
      });
      const 옵션 = { 임시: 방.임시, 대기: 방.대기, 일수 };
      const 바뀜 = 목록도구.목록만들기(옵션);
      사건.mock.restore();
      assert.equal(바뀜.보호변경, true);
      assert.deepEqual(목록도구.묶음(바뀜, '릴리스옛판'), []);
      assert.deepEqual(바뀜.후보, []);
      const 안정 = 목록도구.목록만들기(옵션);
      assert.equal(안정.참조잘림, false);
      assert.deepEqual(안정.참조로남김, [{ 이름: 'old-lib', 가리킨: [셋째] }]);
      assert.deepEqual(목록도구.묶음(안정, '릴리스옛판'), []);
    } finally { 방.치우기(); }
  }
});

test('잠금 뒤 확인한 소실 행은 되살아나도 제외하며 남은 일반·검수 후보는 처음 폴더와 대조한다', () => {
  for (const 앞 of ['', '검수/']) {
    const 방 = 방만들기('go-live-candidates');
    try {
      for (const 이름 of ['old-a', 'old-b', 'old-c']) 방.만들기(앞 + 이름, [['data', 'x']], 22);
      let 확인, 후보상태, 소실보호확인;
      목록도구.목록만들기({ 임시: 방.임시, 대기: 방.대기, 재기: true, 목록보호확인등록(전체, 개별, 소실) { 확인 = 전체; 후보상태 = 개별; 소실보호확인 = 소실; } });
      const p = (이름) => path.join(방.임시, 앞 + 이름);
      fs.renameSync(p('old-a'), path.join(방.방, '사라진 첫 폴더'));
      const 제외 = new Set();
      assert.equal(확인(제외), true);
      assert.deepEqual([...제외], [앞 + 'old-a']);
      assert.equal(소실보호확인(), true);
      assert.equal(후보상태(앞 + 'old-a'), '소실');
      fs.mkdirSync(p('old-a'));
      assert.equal(후보상태(앞 + 'old-a'), '변경');
      assert.equal(후보상태(앞 + 'old-b'), '동일');
      fs.renameSync(p('old-b'), path.join(방.방, '교체한 두 번째 폴더'));
      fs.mkdirSync(p('old-b'));
      assert.equal(후보상태(앞 + 'old-b'), '변경');
      fs.renameSync(p('old-c'), path.join(방.방, '사라진 세 번째 폴더'));
      assert.equal(후보상태(앞 + 'old-c'), '소실');
      fs.mkdirSync(p('old-c'));
      assert.equal(후보상태(앞 + 'old-c'), '변경');
      assert.equal(소실보호확인(), false);
    } finally { 방.치우기(); }
  }
});

test('첫 이동 전 개별 확인에서 처음 발견한 릴리스 소실로 남길 순위가 바뀌면 전체 보류한다', () => {
  const 방 = 방만들기('go-last-release-rank');
  try {
    const 맨앞 = 'app-release-20261130';
    for (const 이름 of [맨앞, 'app-release-20261129', 'app-release-20261128', 'old-b']) 방.만들기(이름, [['data', 'x']], 24);
    let 보호확인, 후보상태, 소실보호확인;
    목록도구.목록만들기({ 임시: 방.임시, 대기: 방.대기, 재기: true,
      목록보호확인등록(전체, 개별, 소실) { 보호확인 = 전체; 후보상태 = 개별; 소실보호확인 = 소실; } });
    assert.equal(보호확인(), true);
    fs.renameSync(path.join(방.임시, 맨앞), path.join(방.방, '다른 곳'));
    assert.equal(후보상태(맨앞), '변경');
    assert.equal(소실보호확인(), false);
  } finally { 방.치우기(); }
});

test('목록을 마친 뒤 등록한 보호 검사는 재선별 없이 현재 표식·제외 목록·검수 앞고리·실폴더 교체를 확인한다', () => {
  for (const 종류 of ['표식', '제외 목록', '앞고리', '실폴더 교체']) {
    const 방 = 방만들기('go-last-check');
    try {
      방.만들기('old-a', [['old.txt', 'x']], 12);
      방.만들기('검수/지금', [['묶음.json', '{}']]);
      const 이전 = path.join(방.임시, 'old-a');
      let 확인;
      const 옵션 = { 임시: 방.임시, 대기: 방.대기, 재기: true, 지금: Date.now() };
      const 결과 = 목록도구.목록만들기({ ...옵션, 목록보호확인등록(f) { 확인 = f; } });
      assert.deepEqual(결과, 목록도구.목록만들기(옵션));
      assert.equal(확인(), true);
      if (종류 === '표식') fs.writeFileSync(path.join(이전, '_보존.txt'), '');
      if (종류 === '제외 목록') fs.writeFileSync(path.join(방.임시, '_정리제외.txt'), 'old-a');
      if (종류 === '앞고리') fs.writeFileSync(path.join(방.임시, '검수', '지금', '묶음.json'), JSON.stringify({ 앞: { 이름: '옛 검수' } }));
      if (종류 === '실폴더 교체') { fs.renameSync(이전, path.join(방.방, '옮긴 원래 폴더')); fs.mkdirSync(이전); }
      assert.equal(확인(), false, 종류);
    } finally { 방.치우기(); }
  }
});

test('명시한 임시 루트의 고정 정션은 Node로 재며 실제 예약이 일반 후보 하나를 옮긴다', () => {
  const 방 = 방만들기('go-root-junction');
  try {
    방.문서('');
    const 실경로 = path.join(방.방, '실제 임시');
    fs.renameSync(방.임시, 실경로);
    fs.symlinkSync(실경로, 방.임시, 윈도우 ? 'junction' : 'dir');
    방.만들기('old-a', [['old.txt', 'x']], 21);
    fs.mkdirSync(path.join(방.임시, '검수'));
    for (let i = 0; i < 128; i++) {
      fs.mkdirSync(path.join(방.임시, String(i)));
      fs.mkdirSync(path.join(방.임시, '검수', String(i)));
    }
    let 호출 = 0;
    const 기록 = [], 옵션 = 방.옵션({ 묶음훑기: () => { 호출++; return null; }, 집계기록: (e) => 기록.push([e.구간, e.방식]) });
    assert.deepEqual(자동.돌기(옵션).옮길.map((c) => c.이름), ['old-a']);
    const 실행 = 자동.돌기({ ...옵션, 실행: true });
    assert.equal(실행.멈춤, null);
    assert.deepEqual(실행.옮김.map((c) => c.이름), ['old-a']);
    assert.equal(fs.existsSync(path.join(실경로, 'old-a')), false);
    assert.equal(fs.lstatSync(방.임시).isSymbolicLink(), true);
    assert.equal(호출, 0);
    assert.deepEqual(기록, [['임시', 'node'], ['모음/검수', 'node'], ['임시', 'node'], ['모음/검수', 'node']]);
  } finally { 방.치우기(); }
});

test('예약의 작은 Node 구간과 큰 정션 구간에서 최근 파일이 든 하위 폴더를 읽지 못하면 모든 이동을 보류한다', (t) => {
  for (const [정션, 수] of [[false, 2], [true, 2], [true, 128]]) {
    const 방 = 방만들기('node-unreadable-child');
    try {
      방.문서('');
      if (정션) {
        const 대상 = path.join(방.방, '실제 임시');
        fs.renameSync(방.임시, 대상);
        fs.symlinkSync(대상, 방.임시, 윈도우 ? 'junction' : 'dir');
      }
      방.만들기('old-a', [['안쪽/recent.bin', '최근 파일']], 30);
      방.만들기('old-b', [['old.bin', '오래된 파일']], 30);
      const 안쪽 = path.join(방.임시, 'old-a', '안쪽'), 최근 = path.join(안쪽, 'recent.bin');
      fs.utimesSync(최근, new Date(), new Date());
      for (let i = 2; i < 수; i++) fs.mkdirSync(path.join(방.임시, String(i)));
      const 열거 = fs.readdirSync, 구간 = [];
      const 막기 = t.mock.method(fs, 'readdirSync', (p, ...인자) => {
        if (p === 안쪽) throw Object.assign(new Error('하위 폴더 열람 거부'), { code: 'EACCES' });
        return 열거(p, ...인자);
      });
      const 옵션 = 방.옵션({ 집계기록: (e) => 구간.push(e) });
      const 미리 = 자동.고르기(옵션);
      assert.deepEqual(구간, [{ 구간: '임시', 폴더수: 수, 방식: 'node' }]);
      assert.equal(미리.보호변경, true);
      const 실행 = 자동.돌기({ ...옵션, 실행: true });
      assert.equal(실행.멈춤, 미리.멈춤);
      assert.deepEqual(실행.옮김, []);
      assert.deepEqual(실행.내려놓음, []);
      막기.mock.restore();
      assert.deepEqual(방.이름들(), ['old-b']);
    } finally { 방.치우기(); }
  }
});

test('임시 루트 정션 또는 그 대상이 달라지면 후보 폴더 신원이 그대로여도 이동을 보류한다 — 다시 고르기도 바뀐 루트에서 옮기지 않는다(12-13 GPT GA8)', (t) => {
  for (const [종류, 다시고르기] of [['정션', 0], ['대상', 0], ['끊긴 정션', 0], ['정션', undefined], ['대상', undefined], ['끊긴 정션', undefined]]) {
    const 방 = 방만들기('go-root-replaced');
    try {
      방.문서('');
      fs.mkdirSync(방.대기);
      const 실경로 = path.join(방.방, '실제 임시'), 잠시 = path.join(방.방, '이전');
      방.만들기('old-a', [['old.txt', 'x']], 21);
      fs.renameSync(방.임시, 실경로);
      fs.symlinkSync(실경로, 방.임시, 윈도우 ? 'junction' : 'dir');
      const 원래 = fs.readdirSync;
      let 바꿈 = false;
      const 변경 = t.mock.method(fs, 'readdirSync', (p, ...인자) => {
        if (p === 방.대기 && !바꿈) {
          바꿈 = true;
          if (종류 === '정션') {
            fs.renameSync(방.임시, 잠시);
            fs.symlinkSync(실경로, 방.임시, 윈도우 ? 'junction' : 'dir');
          } else {
            fs.renameSync(실경로, 잠시);
            if (종류 === '대상') { fs.mkdirSync(실경로); fs.renameSync(path.join(잠시, 'old-a'), path.join(실경로, 'old-a')); }
          }
        }
        return 원래(p, ...인자);
      });
      const 실행 = 자동.돌기(방.옵션({ 실행: true, 다시고르기 }));
      변경.mock.restore();
      assert.equal(바꿈, true);
      assert.ok(실행.멈춤, `${종류} · 다시고르기 ${다시고르기}`);
      if (다시고르기 === undefined) assert.ok(실행.다시고름?.length, '기본 실행은 다시 골랐다');
      if (다시고르기 === undefined && 종류 !== '끊긴 정션') assert.match(실행.멈춤, /신원이나 연결 대상이 바뀌었다/);
      assert.deepEqual(실행.옮김, []);
      assert.deepEqual(실행.내려놓음, []);
    } finally { 방.치우기(); }
  }
});

test('파일 번호가 없는 볼륨에서는 큰 묶음을 Node로 읽고 미리보기와 실행에 같은 보호 보류 이유를 알린다', (t) => {
  const 방 = 방만들기('go-volume-without-file-id');
  try {
    방.문서('');
    방.만들기('old-target', [['old.bin', 'x']], 12);
    방.만들기('reference', [['config.js', 'const root = ".tmp/old-target";']]);
    for (let i = 0; i < 126; i++) fs.mkdirSync(path.join(방.임시, String(i)));
    옛날로(path.join(방.임시, '0'), 12);
    const 원래조회 = fs.lstatSync;
    t.mock.method(fs, 'lstatSync', (p, 옵션) => {
      const st = 원래조회(p, 옵션);
      if (옵션?.bigint) st.ino = 0n;
      return st;
    });
    const 구간 = [];
    let 호출 = 0;
    const 결과 = 자동.고르기(방.옵션({ 집계기록: (줄) => 구간.push(줄), 묶음훑기() { 호출++; return null; } }));
    assert.equal(호출, 0);
    assert.deepEqual(구간, [{ 구간: '임시', 폴더수: 128, 방식: 'node-fallback' }]);
    assert.match(결과.멈춤, /폴더 번호/);
    assert.deepEqual(결과.목록.참조로남김, [{ 이름: 'old-target', 가리킨: ['reference'] }]);
    assert.deepEqual(결과.옮길, []);
    const 실행 = 자동.돌기(방.옵션({ 실행: true }));
    assert.equal(실행.멈춤, 결과.멈춤);
    assert.deepEqual(실행.옮김, []);
    assert.deepEqual(실행.내려놓음, []);
  } finally { 방.치우기(); }
});

test('이동 후보가 없어도 임시 루트나 정션 대상의 파일 번호가 없으면 기존 대기 자료도 보류한다', (t) => {
  for (const 정션 of [false, true]) {
    const 방 = 방만들기('no-root-id');
    try {
      방.문서('');
      방.만들기('recent', [['내용.txt', '최근']]);
      if (정션) {
        const 대상 = path.join(방.방, '정션 대상');
        fs.renameSync(방.임시, 대상);
        fs.symlinkSync(대상, 방.임시, 윈도우 ? 'junction' : 'dir');
      }
      const 가까운 = path.join(방.대기, '20260101', '옛것'), 고아 = path.join(방.먼대기, '20260102', '끝.옮기는중');
      for (const p of [가까운, 고아]) { fs.mkdirSync(p, { recursive: true }); fs.writeFileSync(path.join(p, '자료'), '자료'); }
      const 함수 = 정션 ? 'statSync' : 'lstatSync', 조회 = fs[함수];
      const 모의 = t.mock.method(fs, 함수, (p, 옵션) => {
        const st = 조회(p, 옵션);
        if (p === 방.임시 && 옵션?.bigint) st.ino = 0n;
        return st;
      });
      const 미리 = 자동.돌기(방.옵션());
      assert.match(미리.멈춤, /폴더 번호/);
      const 실행 = 자동.돌기(방.옵션({ 실행: true }));
      assert.equal(실행.멈춤, 미리.멈춤);
      assert.deepEqual(실행.옮김, []);
      assert.deepEqual(실행.내려놓음, []);
      for (const p of [가까운, 고아]) assert.equal(fs.readFileSync(path.join(p, '자료'), 'utf8'), '자료');
      모의.mock.restore();
    } finally { 방.치우기(); }
  }
});

test('집계 중 소실한 폴더가 잠금 후 제외 파일을 읽는 도중 돌아오면 다른 후보까지 보류한다', (t) => {
  for (const 종류 of ['원래 폴더', '다른 폴더', '정션', '첫 상태 조회 전 소실']) {
    const 방 = 방만들기('return-after-scan');
    try {
      방.문서('');
      for (const 이름 of ['old-a', 'old-b']) 방.만들기(이름, [['old.bin', 이름]], 30);
      for (let i = 2; i < 128; i++) fs.mkdirSync(path.join(방.임시, String(i)));
      const 첫째 = path.join(방.임시, 'old-a'), 이전 = path.join(방.방, '원래 old-a');
      const 제외 = path.join(방.임시, '_정리제외.txt'), 잠금 = path.join(path.dirname(방.장부), '자동.lock');
      fs.writeFileSync(제외, '');
      let 사라짐 = false, 복귀 = false;
      const 치우기 = () => { fs.renameSync(첫째, 이전); 사라짐 = true; };
      const 조회 = fs.lstatSync, 읽기 = fs.readFileSync;
      const 상태 = t.mock.method(fs, 'lstatSync', (p, ...인자) => {
        if (종류 === '첫 상태 조회 전 소실' && p === 첫째 && !사라짐) 치우기();
        return 조회(p, ...인자);
      });
      const 읽음 = t.mock.method(fs, 'readFileSync', (p, ...인자) => {
        const 값 = 읽기(p, ...인자);
        if (p === 제외 && 사라짐 && !복귀 && fs.existsSync(잠금)) {
          if (종류 === '다른 폴더') fs.mkdirSync(첫째);
          else if (종류 === '정션') fs.symlinkSync(이전, 첫째, 윈도우 ? 'junction' : 'dir');
          else fs.renameSync(이전, 첫째);
          복귀 = true;
        }
        return 값;
      });
      const 결과 = 자동.돌기(방.옵션({ 실행: true, 다시고르기: 0, 묶음훑기: (ps) => ps.map(목록도구.훑기), 집계기록: () => { if (!사라짐) 치우기(); } }));
      읽음.mock.restore();
      상태.mock.restore();
      assert.equal(복귀, true);
      assert.ok(결과.멈춤, 종류);
      assert.deepEqual(결과.옮김, []);
      assert.deepEqual(결과.내려놓음, []);
      assert.ok(fs.existsSync(path.join(방.임시, 'old-b', 'old.bin')));
    } finally { 방.치우기(); }
  }
});

test('잠금 후 제외 파일을 읽는 동안 남기던 최신 릴리스가 사라지면 승격할 판과 나머지 후보를 보류한다', (t) => {
  const 방 = 방만들기('late-release-promotion');
  try {
    방.문서('');
    for (const 날 of ['20261130', '20261129']) 방.만들기('svc-release-' + 날, [['recent.bin', '최근']]);
    방.만들기('svc-release-20261128', [['old.bin', '승격할 판']], 30);
    방.만들기('old-b', [['old.bin', '오래됨']], 30);
    const 잠금 = path.join(path.dirname(방.장부), '자동.lock'), 제외 = path.join(방.임시, '_정리제외.txt');
    fs.writeFileSync(제외, '');
    const 읽기 = fs.readFileSync;
    let 사라짐 = false;
    t.mock.method(fs, 'readFileSync', (p, ...인자) => {
      const 값 = 읽기(p, ...인자);
      if (p === 제외 && !사라짐 && fs.existsSync(잠금)) {
        fs.renameSync(path.join(방.임시, 'svc-release-20261130'), path.join(방.방, '원래 최신판'));
        사라짐 = true;
      }
      return 값;
    });
    const 결과 = 자동.돌기(방.옵션({ 실행: true, 다시고르기: 0 }));
    assert.equal(사라짐, true);
    assert.ok(결과.멈춤);
    assert.deepEqual(결과.옮김, []);
    assert.deepEqual(결과.내려놓음, []);
  } finally { 방.치우기(); }
});

test('맨 위 루트를 재는 동안 검수 부모가 junction으로 바뀌면 하위 묶음을 열지 않고 고르기를 멈춘다', () => {
  const 방 = 방만들기('go-collection-race');
  try {
    방.문서('');
    const 모음 = path.join(방.임시, '검수');
    const 연결대상 = path.join(방.방, '시험 안의 연결 대상');
    fs.mkdirSync(모음);
    fs.mkdirSync(연결대상);
    for (let i = 0; i < 128; i++) fs.mkdirSync(path.join(방.임시, String(i)));
    const 구간들 = [];
    const 결과 = 자동.고르기(방.옵션({ 집계기록: (e) => 구간들.push(e.구간), 묶음훑기(경로들) {
      const 값 = 경로들.map(목록도구.훑기);
      fs.rmdirSync(모음);
      fs.symlinkSync(연결대상, 모음, 윈도우 ? 'junction' : 'dir');
      return 값;
    } }));
    assert.deepEqual(구간들, ['임시']);
    assert.equal(결과.목록.참조잘림, true);
    assert.match(결과.멈춤, /참조/);
    assert.deepEqual(결과.옮길, []);
  } finally { 방.치우기(); }
});

test('이레 넘게 조용한 폴더만 고르고, 살아 있는 문서가 가리키거나 실행 중인 명령줄에 보이는 폴더는 남긴다', () => {
  const 방 = 방만들기('pick');
  try {
    for (const 이름 of ['옛것', '옛것-둘', '문서가가리킴', '조사붙음', 'job-1', '묶은것-끝판', '도는중']) 방.만들기(이름, [['a.txt', 'x']], 10);
    방.만들기('닷새', [['a.txt', 'x']], 5);
    방.만들기('새것', [['a.txt', 'x']]);
    // 이름이 더 긴 폴더(.tmp/옛것-둘-셋)나 같은 이름의 다른 자리(docs/옛것)는 그 폴더를 가리키는 것이 아니다.
    // 조사가 붙거나(…에 · …에서) 문장 끝 마침표가 붙어도, 별표 무늬로 적어도 가리키는 것이다.
    방.문서('- **일:** 증거는 `.tmp/문서가가리킴/shots`. 앞 판은 `.tmp\\옛것-둘-셋` · docs/옛것. 화면은 .tmp/조사붙음에 둔다. .tmp/job-1에서 돌린다.\n- 11-14 뒤 `.tmp/*-끝판` 묶음에서 센다.\n');
    const 명령줄들 = () => 'node c:/repo/.tmp/도는중/serve.js --port 1\nnode c:/x/옛것/run.js';
    const r = 자동.고르기(방.옵션({ 명령줄들 }));
    assert.equal(r.멈춤, null);
    assert.deepEqual(r.옮길.map((c) => c.이름).sort(), ['옛것', '옛것-둘'].sort());
    assert.deepEqual(r.지킨, ['job-1', '묶은것-끝판', '문서가가리킴', '조사붙음'].sort());
    assert.deepEqual(r.남김, [{ 이름: '도는중', 이유: '실행 중인 명령줄에 보임' }]);
    assert.deepEqual(방.이름들({ 일수: 3 }), ['닷새', '도는중', '옛것', '옛것-둘'].sort(), '기준을 줄이면 닷새 된 폴더도 든다(명령줄이 비면 도는중도)');
    // 프로세스 목록을 못 읽으면 그날은 아무것도 옮기지 않는다
    const 멈춘 = 자동.고르기(방.옵션({ 명령줄들: () => null }));
    assert.match(멈춘.멈춤, /프로세스 목록/);
    assert.deepEqual(멈춘.옮길, []);
  } finally { 방.치우기(); }
});

test('가리킴 · 낱말있음 — 뒤에 영문 · 숫자 · 붙임표가 이어지면 다른 이름이고, 한글 조사 · 문장 끝 마침표는 같은 이름이다', () => {
  const 글 = 'a .tmp/job-a/x.js b .tmp/job-ab c .tmp/job-c. d .tmp/job-d.bak e .tmp/끝 f .tmp/job-e에서 g 검수 id 배포대기-20261101로 올린다. 배포대기-20261102-둘';
  assert.equal(자동.가리킴(글, 'job-a'), true);
  assert.equal(자동.가리킴(글, 'job'), false, '.tmp/job-a는 job이 아니다');
  assert.equal(자동.가리킴(글, 'JOB-AB'), true, '대소문자는 가리지 않는다(글은 소문자로 맞춘 것)');
  assert.equal(자동.가리킴(글, 'job-c'), true, '문장 끝 마침표');
  assert.equal(자동.가리킴(글, 'job-d'), false, '.tmp/job-d.bak은 다른 폴더');
  assert.equal(자동.가리킴(글, '끝'), true);
  assert.equal(자동.가리킴(글, 'job-e'), true, '조사가 붙은 언급');
  assert.equal(자동.낱말있음(글, '배포대기-20261101'), true, '조사가 붙은 검수 ID');
  assert.equal(자동.낱말있음(글, '배포대기-20261102'), false, '더 긴 ID의 앞부분');
  assert.equal(자동.낱말있음(글, '대기-20261101'), true, '한글 뒤에 붙은 것은 남기는 쪽으로 본다');
  // 별표 무늬 — 폴더 이름 조각까지 맞으면 가리킨 것(안쪽 경로가 더 붙어 있어도). 별표뿐인 조각은 버린다.
  const 무늬 = 자동.무늬들('본다 .tmp/검수/*-끝판 묶음. `.tmp/x-*/y/z`. .tmp/그냥폴더 .tmp/* 아래. .tmp/검수/* 전부. .tmp/pub-*에서 본다. .tmp/a/b/*.png');
  const 맞음 = (이름) => 무늬.some((r) => 자동.무늬맞음(r, 이름));
  assert.deepEqual(['검수/a-끝판', '검수/a-끝판2', 'x-1', 'x', '그냥폴더', '아무폴더', '검수/아무묶음', 'pub-7', 'a'].map(맞음),
    [true, false, true, false, false, false, false, true, false]);
});

test('문서의 별표 무늬가 너무 넓거나 문서를 못 읽으면 조용히 넘어가지 않고 멈춘다', () => {
  const 방 = 방만들기('wide');
  try {
    for (let i = 0; i < 24; i++) 방.만들기(`old-${i}`, [['a.txt', 'x']], 10);
    방.문서('- 화면은 `.tmp/*` 아래에 둔다. 묶음은 .tmp/검수/* 를 본다.\n');
    assert.equal(자동.고르기(방.옵션()).옮길.length, 24, '별표뿐인 무늬는 아무것도 지키지 않는다');
    방.문서('- 화면은 `.tmp/old-*` 아래에 둔다.\n');
    const 넓은 = 자동.고르기(방.옵션());
    assert.match(넓은.멈춤, /폴더 24곳 가운데 24곳을 가리킨다/);
    assert.deepEqual(넓은.옮길, []);
    fs.rmSync(방.트랙); fs.mkdirSync(방.트랙);   // 읽을 수 없는 문서(폴더)
    assert.match(자동.고르기(방.옵션()).멈춤, /살아 있는 문서를 읽지 못했다\(트랙\.md\)/);
    assert.equal(자동.고르기(방.옵션({ 문서들: [path.join(방.방, '없는문서.md')] })).멈춤, null, '없는 문서는 넘어간다');
  } finally { 방.치우기(); }
});

test('올리지 않은 git 변경이 있는 폴더는 고르지 않고, 릴리스 옛 판도 이레가 지나야 고른다', () => {
  const 방 = 방만들기('git');
  try {
    const 옛 = Date.now() - 30 * 하루;
    const 가짜목록 = () => ({ 후보: [
      { 이름: '깨끗한사본', MB: 1, 파일: 1, 마지막: '2026-10-01', 마지막ms: 옛, git: { 미커밋: 0, 안올린커밋: 0 }, 까닭: ['14일'] },
      { 이름: '고치던사본', MB: 1, 파일: 1, 마지막: '2026-10-01', 마지막ms: 옛, git: { 미커밋: 2, 안올린커밋: 0 }, 까닭: ['14일'] },
      { 이름: '안올린사본', MB: 1, 파일: 1, 마지막: '2026-10-01', 마지막ms: 옛, git: { 미커밋: 0, 안올린커밋: 3 }, 까닭: ['14일'] },
      { 이름: '못읽은사본', MB: 1, 파일: 1, 마지막: '2026-10-01', 마지막ms: 옛, git: { 미커밋: null, 안올린커밋: 0 }, 까닭: ['14일'] },
      { 이름: '그냥폴더', MB: 1, 파일: 1, 마지막: '2026-10-01', 마지막ms: 옛, git: null, 까닭: ['14일'] },
      { 이름: 'x-release-20261101', MB: 1, 파일: 1, 마지막: '2026-11-09', 마지막ms: Date.now() - 하루, git: null, 까닭: ['릴리스옛판'] },
    ], 참조로남김: [], 참조잘림: false, 잰폴더: [] });
    const r = 자동.고르기(방.옵션({ 목록만들기: 가짜목록 }));
    assert.deepEqual(r.옮길.map((c) => c.이름), ['깨끗한사본', '그냥폴더']);
    assert.deepEqual(r.남김.map((x) => x.이름), ['고치던사본', '안올린사본', '못읽은사본', 'x-release-20261101']);
    assert.match(r.남김[3].이유, /릴리스 옛 판이지만 아직 7일이 안 됨/);
    // 참조를 끝까지 못 훑은 목록이면 멈춘다
    assert.match(자동.고르기(방.옵션({ 목록만들기: () => ({ 후보: [], 참조잘림: true }) })).멈춤, /참조/);
  } finally { 방.치우기(); }
});

test('릴리스 옛 판 — 셋째 판이 생겨도 방금 만든 첫 판은 옮기지 않고, 이레가 지난 뒤 옮긴 것을 되돌리면 다시 고르지 않는다', () => {
  const 방 = 방만들기('release');
  try {
    for (const 날 of ['20261001', '20261002', '20261003']) 방.만들기(`x-release-${날}`, [['a.txt', 날]]);
    assert.deepEqual(방.이름들(), [], '방금 만든 폴더는 옛 판이어도 고르지 않는다');
    assert.deepEqual(자동.옮기기([{ 이름: 'x-release-20261001', 까닭: ['릴리스옛판'] }], 방.옵션()).남김.map((x) => x.이유), ['그새 바뀜'], '옮기기도 새 폴더는 두고 본다');
    옛날로(path.join(방.임시, 'x-release-20261001'), 10);
    const 고른 = 자동.고르기(방.옵션());
    assert.deepEqual(고른.옮길.map((c) => c.이름), ['x-release-20261001']);
    assert.deepEqual(자동.옮기기(고른.옮길, 방.옵션()).옮김.map((x) => x.이름), ['x-release-20261001']);
    assert.equal(자동.되돌리기('x-release-20261001', 방.옵션({ 실행: true })).됨, true);
    assert.deepEqual(방.이름들(), [], '되돌린 옛 판은 표식 때문에 새것이라 다시 고르지 않는다');
  } finally { 방.치우기(); }
});

test('옮기기는 직전에 다시 재어 그새 바뀐 폴더를 두고, 같은 이름이 이미 있으면 번호를 붙인다', () => {
  const 방 = 방만들기('move');
  try {
    방.만들기('옛것', [['a.txt', 'x'], ['안/b.txt', 'yy']], 10);
    방.만들기('그새바뀜', [['a.txt', 'x']], 10);
    const 고른 = 자동.고르기(방.옵션());
    assert.deepEqual(고른.옮길.map((c) => c.이름).sort(), ['그새바뀜', '옛것'].sort());
    fs.writeFileSync(path.join(방.임시, '그새바뀜', '새.txt'), '목록을 만든 뒤에 씀');
    fs.mkdirSync(path.join(방.대기, 오늘이름(), '옛것'), { recursive: true });   // 같은 날 같은 이름이 먼저 와 있다
    const r = 자동.옮기기([...고른.옮길, { 이름: '../밖', 까닭: [] }, { 이름: '없는것', 까닭: [] }], 방.옵션());
    assert.deepEqual(r.옮김.map((x) => x.이름), ['옛것']);
    assert.deepEqual(r.남김.map((x) => [x.이름, x.이유]).sort(), [['../밖', '이름이 폴더 하나가 아님'], ['그새바뀜', '그새 바뀜'], ['없는것', '없어졌거나 읽지 못함']].sort());
    assert.ok(fs.existsSync(path.join(방.대기, 오늘이름(), '옛것__2', '안', 'b.txt')), '먼저 온 폴더를 덮지 않는다');
    assert.ok(fs.existsSync(path.join(방.임시, '그새바뀜', '새.txt')));
    assert.equal(r.옮김[0].바이트, 3);
    assert.equal(r.옮김[0].파일, 2);
  } finally { 방.치우기(); }
});

test('검수 묶음을 내려놓다 보류하면 완료한 이름·바이트와 정션을 다음 회차 및 되돌리기까지 보존한다', { skip: !윈도우 }, (t) => {
  const 방 = 방만들기('부분-되돌리기');
  try {
    방.문서('');
    const 날짜 = '20261120', 원 = path.join(방.대기, 날짜, '검수'), 날 = path.join(방.먼대기, 날짜);
    const 외부 = path.join(방.방, '가리킨곳');
    fs.mkdirSync(외부);
    fs.writeFileSync(path.join(외부, '원본'), '밖');
    for (const 이름 of ['a', 'b']) {
      fs.mkdirSync(path.join(원, 이름), { recursive: true });
      fs.writeFileSync(path.join(원, 이름, '내용'), 이름);
    }
    fs.symlinkSync(외부, path.join(원, 'a', '연결'), 'junction');
    fs.mkdirSync(path.join(날, '검수', 'a'), { recursive: true });
    fs.writeFileSync(path.join(날, '검수', 'a', '내용'), '먼저 있던 것');
    const 이름바꾸기 = fs.renameSync;
    const 새 = path.join(날, '검수', 'a__2');
    t.mock.method(fs, 'renameSync', (앞, 뒤) => {
      이름바꾸기(앞, 뒤);
      if (뒤 === 새) fs.rmSync(방.트랙);   // 읽던 보호 문서가 사라진다 — 글만 바뀐 것은 잇는다(12-13)
    });
    const 중단 = 자동.돌기(방.옵션({ 실행: true }));
    assert.ok(중단.멈춤);
    assert.equal(fs.readFileSync(path.join(새, '내용'), 'utf8'), 'a');
    assert.equal(fs.existsSync(path.join(날, '검수', 'b')), false);
    assert.deepEqual(중단.내려놓음[0]?.번호붙임, ['검수/a → a__2']);
    assert.equal(중단.내려놓음[0].파일, 1);
    assert.match(자동.글로(중단), /내려놓은.*1개/);
    const 기록 = JSON.parse(fs.readFileSync(path.join(날, '_끊은연결.json'), 'utf8'));
    assert.deepEqual(기록.map((행) => 행.자리), [path.join('검수', 'a__2', '연결')]);
    const 다음 = 자동.돌기(방.옵션({ 실행: true }));
    assert.equal(다음.멈춤, null);
    assert.deepEqual(다음.내려놓기남김, []);
    assert.equal(fs.readFileSync(path.join(날, '검수', 'b', '내용'), 'utf8'), 'b');
    assert.equal(자동.되돌리기('검수/a', 방.옵션({ 실행: true })).이은연결, 1);
    assert.equal(fs.readFileSync(path.join(방.임시, '검수', 'a', '연결', '원본'), 'utf8'), '밖');
    assert.equal(fs.readFileSync(path.join(날, '검수', 'a', '내용'), 'utf8'), '먼저 있던 것');
  } finally { 방.치우기(); }
});

test('복구 기록을 쓰지 못하면 원본 연결을 지키고 재시도에서 확정한 폴더 하나만 복구한다', { skip: !윈도우 }, (t) => {
  const 방 = 방만들기('기록-재시도');
  try {
    방.문서('');
    const 날짜 = '20261001', 원래 = path.join(방.대기, 날짜, '검수', 'a');
    const 날 = path.join(방.먼대기, 날짜), 존재 = path.join(날, '검수', 'a');
    const 외부 = path.join(방.방, '외부');
    for (const p of [원래, 존재, 외부]) fs.mkdirSync(p, { recursive: true });
    fs.writeFileSync(path.join(원래, '파일'), '새 내용');
    fs.writeFileSync(path.join(존재, '파일'), '기존 내용');
    fs.symlinkSync(외부, path.join(원래, '연결'), 'junction');
    const 적을곳 = path.join(날, '_끊은연결.json');
    const 이름바꾸기 = fs.renameSync;
    let 막기 = true;
    t.mock.method(fs, 'renameSync', (앞, 뒤) => {
      if (막기 && 뒤 === 적을곳) throw Object.assign(Error('쓰기 실패'), { code: 'EACCES' });
      return 이름바꾸기(앞, 뒤);
    });
    const 첫째 = 자동.돌기(방.옵션({ 실행: true }));
    assert.ok(첫째.내려놓기남김.some((x) => x.이유.includes('쓰기 실패')));
    assert.ok(fs.lstatSync(path.join(원래, '연결')).isSymbolicLink());
    const 복구기록 = require('../tools/lib/tmp-내려놓기복구.cjs').기록경로(방.장부, 날);
    assert.ok(fs.existsSync(복구기록));
    막기 = false;
    const 둘째 = 자동.돌기(방.옵션({ 실행: true }));
    assert.equal(둘째.멈춤, null);
    assert.equal(fs.existsSync(복구기록), false);
    assert.deepEqual(fs.readdirSync(path.join(날, '검수')).sort(), ['a', 'a__2']);
    assert.deepEqual(JSON.parse(fs.readFileSync(적을곳)).map((x) => x.자리), [path.join('검수', 'a__2', '연결')]);
    assert.equal(자동.되돌리기('검수/a', 방.옵션({ 실행: true })).이은연결, 1);
  } finally { 방.치우기(); }
});

test('연결을 기록한 뒤 다른 정션이 들어오면 다음 회차도 새 정션을 그대로 둔다', { skip: !윈도우 }, (t) => {
  const 방 = 방만들기('정션-교체-재시도');
  try {
    방.문서('');
    const 날짜 = '20261002', 날 = path.join(방.먼대기, 날짜);
    const 원래 = path.join(방.대기, 날짜, '묶음'), 연결 = path.join(원래, '연결');
    const 첫대상 = path.join(방.방, '처음'), 새대상 = path.join(방.방, '새대상');
    for (const p of [원래, 첫대상, 새대상]) fs.mkdirSync(p, { recursive: true });
    fs.writeFileSync(path.join(원래, '파일'), '내용');
    fs.symlinkSync(첫대상, 연결, 'junction');
    const 이름바꾸기 = fs.renameSync, 적을곳 = path.join(날, '_끊은연결.json');
    let 교체 = false;
    t.mock.method(fs, 'renameSync', (앞, 뒤) => {
      이름바꾸기(앞, 뒤);
      if (뒤 === 적을곳 && !교체) {
        교체 = true;
        이름바꾸기(연결, path.join(방.방, '원래 정션'));
        fs.symlinkSync(새대상, 연결, 'junction');
      }
    });
    for (let 회차 = 0; 회차 < 2; 회차++) {
      const 결과 = 자동.돌기(방.옵션({ 실행: true }));
      assert.ok(결과.내려놓기남김.length);
      assert.equal(fs.realpathSync(연결), 새대상);
      assert.deepEqual(JSON.parse(fs.readFileSync(적을곳)).map((x) => x.가리킨), [fs.readlinkSync(path.join(방.방, '원래 정션'))]);
    }
  } finally { 방.치우기(); }
});

test('업무 자료 이름이 _이어하기.json이어도 대기 정리와 고아 이름 변경이 진행된다', { skip: !윈도우 }, () => {
  const 방 = 방만들기('업무-메모');
  try {
    방.문서('');
    const 원 = path.join(방.대기, '20261002'), 날 = path.join(방.먼대기, '20261002');
    fs.mkdirSync(원, { recursive: true });
    fs.mkdirSync(path.join(날, '고아.옮기는중'), { recursive: true });
    fs.writeFileSync(path.join(원, '업무'), '옮길 메모');
    fs.writeFileSync(path.join(날, '_이어하기.json'), '보존할 메모');
    const 결과 = 자동.돌기(방.옵션({ 실행: true }));
    assert.equal(결과.멈춤, null);
    assert.equal(결과.고아이름붙임, 1);
    assert.equal(fs.readFileSync(path.join(날, '_이어하기.json'), 'utf8'), '보존할 메모');
    assert.equal(fs.readFileSync(path.join(날, '업무'), 'utf8'), '옮길 메모');
  } finally { 방.치우기(); }
});

test('되돌리기는 기존 형식의 완료 연결을 복원하고 끊기 완료가 확인되지 않은 연결을 알린다', { skip: !윈도우 }, () => {
  const 방 = 방만들기('복원-단계');
  try {
    const 날 = path.join(방.먼대기, '20261001'), 외부 = path.join(방.방, '외부');
    fs.mkdirSync(path.join(날, '자료'), { recursive: true });
    fs.mkdirSync(외부);
    fs.writeFileSync(path.join(날, '_끊은연결.json'), JSON.stringify([
      { 자리: path.join('자료', '기존'), 가리킨: 외부 },
      { 자리: path.join('자료', '미확인'), 가리킨: 외부, 단계: '예정' },
    ]));
    const 복원 = 자동.되돌리기('자료', 방.옵션({ 실행: true }));
    assert.equal(복원.이은연결, 1);
    assert.deepEqual(복원.못이은연결.map((행) => 행.자리), ['미확인']);
    assert.equal(fs.realpathSync(path.join(방.임시, '자료', '기존')), 외부);
    assert.equal(fs.existsSync(path.join(방.임시, '자료', '미확인')), false);
  } finally { 방.치우기(); }
});

function 완료기록실패에서복원(t, 재개) {
  const 방 = 방만들기('완료기록-복원');
  try {
    방.문서('');
    const 날짜 = '20261120', 날 = path.join(방.먼대기, 날짜), 원 = path.join(방.대기, 날짜, '자료');
    const 외부 = path.join(방.방, '외부'), 적을곳 = path.join(날, '_끊은연결.json');
    fs.mkdirSync(원, { recursive: true });
    fs.mkdirSync(외부);
    fs.writeFileSync(path.join(원, '파일'), '내용');
    fs.writeFileSync(path.join(외부, '원본'), '그대로');
    fs.symlinkSync(외부, path.join(원, '이음'), 'junction');
    let 막기 = true;
    const 이름바꾸기 = fs.renameSync;
    t.mock.method(fs, 'renameSync', (앞, 뒤) => {
      if (막기 && 뒤 === 적을곳 && JSON.parse(fs.readFileSync(앞)).some((행) => 행.단계 === '끊음')) {
        throw Object.assign(Error('완료 기록 교체 실패'), { code: 'EBUSY' });
      }
      return 이름바꾸기(앞, 뒤);
    });
    const 첫회차 = 자동.돌기(방.옵션({ 실행: true }));
    assert.ok(첫회차.내려놓기남김.some((x) => x.이유.includes('완료 기록 교체 실패')));
    assert.equal(JSON.parse(fs.readFileSync(적을곳))[0].단계, '예정');
    assert.equal(fs.existsSync(path.join(원, '이음')), false);
    막기 = false;
    if (재개 === '예약') {
      assert.equal(자동.돌기(방.옵션({ 실행: true })).멈춤, null);
      assert.equal(JSON.parse(fs.readFileSync(적을곳))[0].단계, '끊음');
    }
    const 복원 = 자동.되돌리기('자료', 방.옵션({ 실행: true }));
    assert.equal(복원.이은연결, 1);
    assert.equal(fs.readFileSync(path.join(방.임시, '자료', '이음', '원본'), 'utf8'), '그대로');
  } finally { 방.치우기(); }
}

test('연결의 완료 기록 교체에 실패해도 예약에서 같은 정션을 복원한다', { skip: !윈도우 }, (t) => 완료기록실패에서복원(t, '예약'));
test('연결의 완료 기록 교체에 실패해도 되돌리기에서 같은 정션을 복원한다', { skip: !윈도우 }, (t) => 완료기록실패에서복원(t, '되돌리기'));

test('돌기 --실행: 옮기고, 정리 대기를 먼 자리로 내려놓고, 장부에 한 줄 — 연결은 끊기만 하고, 되돌리면 다시 잇는다', { skip: !윈도우 && 'robocopy는 Windows에만 있다' }, () => {
  const 방 = 방만들기('run');
  try {
    방.만들기('옛것', [['a.txt', 'x'], ['안/b.bin', Buffer.alloc(2048)]]);
    방.만들기('새것', [['a.txt', 'x']]);
    const 밖 = path.join(방.방, '밖'); fs.mkdirSync(밖); fs.writeFileSync(path.join(밖, '지키는것.txt'), '지우면 안 된다');
    fs.symlinkSync(밖, path.join(방.임시, '옛것', '이음'), 'junction');
    옛날로(path.join(방.임시, '옛것'), 10);
    fs.mkdirSync(path.join(방.대기, '20261001', '지난것'), { recursive: true });
    fs.writeFileSync(path.join(방.대기, '20261001', '지난것', 'x.txt'), '전에 옮겨 둔 것');
    fs.mkdirSync(path.join(방.대기, '_되돌리는중', '남의것'), { recursive: true });   // 도구가 쓰는 자리는 내려놓지 않는다

    const 미리 = 자동.돌기(방.옵션());
    assert.equal(미리.실행, false);
    assert.deepEqual(미리.옮길.map((x) => x.이름), ['옛것']);
    assert.ok(fs.existsSync(path.join(방.임시, '옛것', 'a.txt')), '미리 보기는 아무것도 옮기지 않는다');
    assert.ok(!fs.existsSync(방.장부), '미리 보기는 장부를 쓰지 않는다');

    const r = 자동.돌기(방.옵션({ 실행: true }));
    assert.equal(r.멈춤, null);
    assert.deepEqual(r.옮김.map((x) => x.이름), ['옛것']);
    assert.deepEqual(fs.readdirSync(방.임시).sort(), ['새것']);
    const 내린자리 = path.join(방.먼대기, 오늘이름(), '옛것');
    assert.equal(fs.readFileSync(path.join(내린자리, 'a.txt'), 'utf8'), 'x');
    assert.equal(fs.statSync(path.join(내린자리, '안', 'b.bin')).size, 2048);
    assert.ok(fs.existsSync(path.join(방.먼대기, '20261001', '지난것', 'x.txt')), '전에 옮겨 둔 것도 같이 내려놓는다');
    assert.deepEqual(fs.readdirSync(방.대기), ['_되돌리는중'], '같은 드라이브의 정리 대기는 도구 자리만 남는다');
    assert.equal(fs.readFileSync(path.join(밖, '지키는것.txt'), 'utf8'), '지우면 안 된다', '연결이 가리키던 곳은 그대로');
    assert.ok(!fs.existsSync(path.join(내린자리, '이음', '지키는것.txt')), '연결 안쪽은 복사하지 않는다');
    const 끊은 = JSON.parse(fs.readFileSync(path.join(방.먼대기, 오늘이름(), '_끊은연결.json'), 'utf8'));
    assert.equal(끊은.length, 1);
    assert.match(끊은[0].자리, /옛것.이음$/);
    let 줄들 = fs.readFileSync(방.장부, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(줄들.length, 1);
    assert.equal(줄들[0].옮김[0].이름, '옛것');
    assert.deepEqual(줄들[0].내려놓음.map((x) => x.이름).sort(), ['20261001', 오늘이름()].sort());
    assert.equal(줄들[0].끊은연결.length, 1);
    assert.equal(줄들[0].재기.폴더, 1, '옮긴 폴더는 재기에서 빠진다');
    assert.ok(줄들[0].재기.먼대기GB >= 0 && 줄들[0].재기.여유GB > 0);

    // 같은 날 같은 이름이 한 번 더 내려와도 먼 자리의 앞 것과 합치지 않는다(파일을 덮어쓰지 않는다)
    방.만들기('옛것', [['a.txt', '둘째 판']], 10);
    const 둘째 = 자동.돌기(방.옵션({ 실행: true }));
    assert.deepEqual(둘째.내려놓음.map((x) => x.번호붙임), [['옛것 → 옛것__2']]);
    assert.equal(fs.readFileSync(path.join(내린자리, 'a.txt'), 'utf8'), 'x', '먼저 내려간 것은 그대로');
    assert.equal(fs.readFileSync(path.join(방.먼대기, 오늘이름(), '옛것__2', 'a.txt'), 'utf8'), '둘째 판');

    // 되돌리기 — 가장 늦게 옮긴 것(번호 붙은 것)부터 제자리로, 표식을 남겨 다음 날 다시 옮겨지지 않는다
    const 볼 = 자동.되돌리기('옛것', 방.옵션());
    assert.equal(볼.미리, true);
    assert.match(볼.있는곳, /옛것__2$/);
    assert.equal(볼.다른곳.length, 1);
    assert.equal(자동.되돌리기('옛것', 방.옵션({ 실행: true })).됨, true);
    assert.equal(fs.readFileSync(path.join(방.임시, '옛것', 'a.txt'), 'utf8'), '둘째 판');
    assert.ok(fs.existsSync(path.join(방.임시, '옛것', '_되돌림.txt')));
    assert.deepEqual(방.이름들(), [], '되돌린 폴더는 다시 고르지 않는다');
    assert.equal(자동.되돌리기('옛것', 방.옵션({ 실행: true })).이유, '.tmp에 같은 이름의 폴더가 이미 있음');
    assert.equal(자동.되돌리기('없는이름', 방.옵션({ 실행: true })).이유, '정리 대기에 그 이름이 없음');
    assert.equal(자동.되돌리기('../밖', 방.옵션({ 실행: true })).이유, '이름이 폴더 하나가 아님');

    // 드라이브를 넘는 되돌리기 — 「되돌리는 중」 자리로 다 옮긴 뒤 한 번에 제자리로, 끊었던 연결은 다시 잇는다
    fs.renameSync(path.join(방.임시, '옛것'), path.join(방.방, '치움'));
    const 멈춘 = 자동.되돌리기('옛것', 방.옵션({ 실행: true, 이름바꾸기: 넘는다, 로보옮김: (원래, 목적) => { fs.mkdirSync(목적, { recursive: true }); fs.renameSync(path.join(원래, 'a.txt'), path.join(목적, 'a.txt')); return { 코드: 9, 됨: false }; } }));
    assert.match(멈춘.이유, /robocopy 9 — 옮기다 멈췄다\. 다시 부르면 이어서 한다/);
    assert.ok(!fs.existsSync(path.join(방.임시, '옛것')), '반쯤 옮긴 것은 .tmp에 내놓지 않는다');
    assert.ok(fs.existsSync(path.join(방.대기, '_되돌리는중', '옛것', 'a.txt')));
    const 이은 = 자동.되돌리기('옛것', 방.옵션({ 실행: true, 이름바꾸기: 넘는다 }));
    assert.equal(이은.됨, true);
    assert.equal(이은.이은연결, 1);
    assert.equal(fs.readFileSync(path.join(방.임시, '옛것', 'a.txt'), 'utf8'), 'x');
    assert.equal(fs.statSync(path.join(방.임시, '옛것', '안', 'b.bin')).size, 2048);
    assert.ok(fs.lstatSync(path.join(방.임시, '옛것', '이음')).isSymbolicLink(), '끊었던 연결을 다시 잇는다');
    assert.equal(fs.readFileSync(path.join(방.임시, '옛것', '이음', '지키는것.txt'), 'utf8'), '지우면 안 된다');
    assert.ok(!fs.existsSync(path.join(방.먼대기, 오늘이름(), '_끊은연결.json')), '이은 연결은 기록에서 지운다');
    assert.ok(!fs.existsSync(path.join(방.대기, '_되돌리는중', '옛것')));
    assert.ok(!fs.existsSync(내린자리), '먼 자리에는 남지 않는다');

    // 다른 자동 정리가 돌고 있으면 멈춘다(살아 있는 pid의 새 잠금) — 되돌리기도 기다린다
    const 잠금 = path.join(path.dirname(방.장부), '자동.lock');
    fs.writeFileSync(잠금, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
    assert.match(자동.돌기(방.옵션({ 실행: true })).멈춤, /다른 자동 정리/);
    assert.match(자동.되돌리기('지난것', 방.옵션({ 실행: true })).이유, /정리 대기에 그 이름이 없음|자동 정리가 돌고 있다/);
    assert.ok(fs.existsSync(잠금), '남의 잠금은 지우지 않는다');
    // 죽은 주인의 잠금은 넘겨받는다
    fs.writeFileSync(잠금, JSON.stringify({ pid: 999999, at: new Date().toISOString() }));
    assert.equal(자동.돌기(방.옵션({ 실행: true })).멈춤, null);
    assert.ok(!fs.existsSync(잠금), '끝나면 잠금을 푼다');
    줄들 = 자동.추이(방.옵션());
    assert.equal(줄들.length, 3);
    assert.match(자동.추이글(줄들), /^날짜 /);
  } finally { 방.치우기(); }
});

test('내려놓을 드라이브가 안 보이거나 robocopy가 실패하면 정리 대기에 그대로 둔다', { skip: !윈도우 && 'Windows 경로 시험' }, () => {
  const 방 = 방만들기('far');
  try {
    fs.mkdirSync(path.join(방.대기, '20261001', '지난것'), { recursive: true });
    fs.writeFileSync(path.join(방.대기, '20261001', '지난것', 'x.txt'), 'x');
    const 없는 = 자동.내려놓기(방.옵션({ 먼대기: 'Q:\\없는드라이브\\정리대기' }));
    assert.match(없는.건너뜀, /드라이브/);
    const 실패 = 자동.내려놓기(방.옵션({ 로보옮김: () => ({ 코드: 16, 됨: false }) }));
    assert.deepEqual(실패.남김, [{ 이름: '20261001', 이유: '지난것(robocopy 16 — 다음 회차가 잇는다)' }]);
    assert.deepEqual(실패.내려놓음, []);
    assert.ok(fs.existsSync(path.join(방.대기, '20261001', '지난것', 'x.txt')));
    assert.match(자동.내려놓기(방.옵션({ 먼대기: 방.대기 })).건너뜀, /이미 그 자리/);
    // 시간이 다 되면 남은 폴더는 다음 회차로 넘긴다
    assert.deepEqual(자동.내려놓기(방.옵션({ 한도분: -1 })).남김, [{ 이름: '20261001', 이유: '지난것(시간이 다 돼 다음 회차로)' }]);
  } finally { 방.치우기(); }
});

test('끊긴 내려놓기는 다음 회차가 같은 자리로 이어 옮긴다 — 폴더를 둘로 쪼개지 않고, 먼저 내려간 같은 이름의 다른 폴더와도 합치지 않는다', { skip: !윈도우 && 'robocopy는 Windows에만 있다' }, () => {
  const 방 = 방만들기('resume');
  try {
    const 날 = path.join(방.대기, '20261105'), 먼날 = path.join(방.먼대기, '20261105');
    for (const [f, 글] of [['큰폴더/1.txt', '하나'], ['큰폴더/2.txt', '둘'], ['큰폴더/안/3.txt', '셋'], ['검수/옛묶음/묶음.json', '{}'], ['검수/옛묶음/화면.png', 'png']]) {
      fs.mkdirSync(path.dirname(path.join(날, f)), { recursive: true }); fs.writeFileSync(path.join(날, f), 글);
    }
    fs.mkdirSync(path.join(먼날, '큰폴더'), { recursive: true });   // 같은 날 먼저 내려간, 이름만 같은 다른 폴더
    fs.writeFileSync(path.join(먼날, '큰폴더', '1.txt'), '먼저 내려간 다른 폴더');
    // 첫 회차 — robocopy가 폴더마다 파일 하나만 옮기고 끊긴다
    const 끊김 = (원래, 목적) => { fs.mkdirSync(목적, { recursive: true }); const 첫 = fs.readdirSync(원래, { withFileTypes: true }).find((e) => e.isFile()); if (첫) fs.renameSync(path.join(원래, 첫.name), path.join(목적, 첫.name)); return { 코드: 9, 됨: false }; };
    const 첫회 = 자동.내려놓기(방.옵션({ 로보옮김: 끊김 }));
    assert.equal(첫회.내려놓음.length, 0);
    assert.equal(첫회.남김.length, 2);
    assert.ok(fs.existsSync(path.join(먼날, '큰폴더.옮기는중', '1.txt')), '옮기던 것은 「옮기는 중」 자리에만 있다');
    assert.equal(자동.되돌리기('큰폴더', 방.옵션()).있는곳, path.join(먼날, '큰폴더'), '옮기는 중인 것은 되돌리기가 보지 않는다');
    // 다음 회차 — 진짜 robocopy가 같은 자리로 마저 옮기고 이름을 붙인다
    const 둘째 = 자동.내려놓기(방.옵션());
    assert.deepEqual(둘째.남김, []);
    assert.deepEqual(둘째.내려놓음.map((x) => x.번호붙임), [['큰폴더 → 큰폴더__2']]);
    assert.deepEqual(fs.readdirSync(먼날).sort(), ['검수', '큰폴더', '큰폴더__2'].sort());
    assert.deepEqual(fs.readdirSync(path.join(먼날, '큰폴더__2')).sort(), ['1.txt', '2.txt', '안'].sort(), '한 폴더가 둘로 쪼개지지 않는다');
    assert.equal(fs.readFileSync(path.join(먼날, '큰폴더__2', '안', '3.txt'), 'utf8'), '셋');
    assert.equal(fs.readFileSync(path.join(먼날, '큰폴더', '1.txt'), 'utf8'), '먼저 내려간 다른 폴더', '이름만 같은 다른 폴더는 그대로');
    assert.deepEqual(fs.readdirSync(path.join(먼날, '검수', '옛묶음')).sort(), ['묶음.json', '화면.png'].sort());
    assert.ok(!fs.existsSync(날), '다 옮긴 날짜 폴더는 정리 대기에서 사라진다');
    // 다 옮기고 끝 이름만 못 붙인 채 남은 것(원본이 없는 「옮기는 중」)은 다음 회차가 이름을 붙인다
    fs.mkdirSync(path.join(먼날, '외톨이.옮기는중'), { recursive: true }); fs.writeFileSync(path.join(먼날, '외톨이.옮기는중', 'a.txt'), 'a');
    자동.내려놓기(방.옵션());
    assert.equal(fs.readFileSync(path.join(먼날, '외톨이', 'a.txt'), 'utf8'), 'a');
    // 되돌리기는 가장 늦게 내려간 것(번호가 큰 것)을 통째로 되돌린다
    assert.equal(자동.되돌리기('큰폴더', 방.옵션({ 실행: true })).됨, true);
    assert.deepEqual(fs.readdirSync(path.join(방.임시, '큰폴더')).sort(), ['1.txt', '2.txt', '_되돌림.txt', '안'].sort());
  } finally { 방.치우기(); }
});

test('끝 이름을 못 붙인 채 남은 「옮기는 중」에 같은 날 같은 이름의 새 폴더를 합치지 않는다 — 빈 껍데기 원본으로 빈 번호 폴더도 만들지 않는다', { skip: !윈도우 && 'robocopy는 Windows에만 있다' }, () => {
  const 방 = 방만들기('orphan');
  try {
    const 먼날 = path.join(방.먼대기, 오늘이름()), 날 = path.join(방.대기, 오늘이름());
    // 첫째 폴더는 다 옮겨졌는데 끝 이름을 못 붙였다(가까운 자리에 원본 없음)
    fs.mkdirSync(path.join(먼날, 'foo.옮기는중'), { recursive: true });
    fs.writeFileSync(path.join(먼날, 'foo.옮기는중', 'a.txt'), '첫째 폴더');
    fs.writeFileSync(path.join(먼날, 'foo.옮기는중', '첫째에만.txt'), 'x');
    방.만들기('foo', [['a.txt', '둘째 폴더'], ['둘째에만.txt', 'y']], 10);
    const r = 자동.돌기(방.옵션({ 실행: true }));
    assert.deepEqual(r.옮김.map((x) => x.이름), ['foo']);
    assert.deepEqual(fs.readdirSync(먼날).filter((n) => !n.startsWith('_')).sort(), ['foo', 'foo__2'].sort());
    assert.deepEqual(fs.readdirSync(path.join(먼날, 'foo')).sort(), ['a.txt', '첫째에만.txt'].sort());
    assert.equal(fs.readFileSync(path.join(먼날, 'foo', 'a.txt'), 'utf8'), '첫째 폴더', '첫째의 파일이 덮어써지지 않는다');
    assert.deepEqual(fs.readdirSync(path.join(먼날, 'foo__2')).sort(), ['a.txt', '둘째에만.txt'].sort());
    // 옮기기만 따로 불러도, 먼 자리에 같은 이름의 「옮기는 중」이 있으면 번호를 붙여 놓는다
    fs.mkdirSync(path.join(먼날, 'bar.옮기는중'), { recursive: true });
    방.만들기('bar', [['a.txt', 'b']], 10);
    assert.match(자동.옮기기([{ 이름: 'bar', 까닭: [] }], 방.옵션()).옮김[0].자리, /bar__2$/);
    // 가까운 자리에 빈 껍데기만 남은 폴더(앞 회차가 다 옮기고 폴더를 못 지움)는 다시 옮기지 않고 치운다
    fs.rmSync(path.join(날, 'bar__2'), { recursive: true }); fs.rmSync(path.join(먼날, 'bar.옮기는중'), { recursive: true });
    fs.mkdirSync(path.join(날, 'foo', '빈안'), { recursive: true });
    const 껍데기 = 자동.내려놓기(방.옵션());
    assert.deepEqual(껍데기.남김, []);
    assert.deepEqual(fs.readdirSync(먼날).filter((n) => !n.startsWith('_')).sort(), ['foo', 'foo__2'].sort(), '빈 foo__3이 생기지 않는다');
    assert.ok(!fs.existsSync(날));
    // 번호 붙은 폴더가 먼 자리로 옮겨지는 중이면 되돌리기가 그 반쪽을 고르지 않는다
    fs.mkdirSync(path.join(날, 'foo__3'), { recursive: true }); fs.writeFileSync(path.join(날, 'foo__3', '남은반쪽.txt'), 'x');
    fs.mkdirSync(path.join(먼날, 'foo__3.옮기는중'), { recursive: true }); fs.writeFileSync(path.join(먼날, 'foo__3.옮기는중', '먼저간반쪽.txt'), 'x');
    assert.match(자동.되돌리기('foo', 방.옵션()).있는곳, /먼정리대기.*foo__2$/);
    // 앞 회차의 robocopy가 아직 그 폴더를 옮기는 중이면 건드리지 않는다
    const 도는 = 자동.내려놓기(방.옵션({ 명령줄들: () => `robocopy ${path.join(날, 'foo__3')} d:/x /e /move`.toLowerCase().replace(/\\+/g, '/') }));
    assert.deepEqual(도는.남김, [{ 이름: 오늘이름(), 이유: 'foo__3(앞 회차의 robocopy가 아직 옮기는 중)' }]);
    // 되돌리던 원본 쪽지가 깨졌으면 반쪽을 .tmp에 내놓지 않고 멈춘다
    fs.mkdirSync(path.join(방.대기, '_되돌리는중', 'baz'), { recursive: true }); fs.writeFileSync(path.join(방.대기, '_되돌리는중', 'baz', '반쪽.txt'), 'x');
    fs.writeFileSync(path.join(방.대기, '_되돌리는중', 'baz.원본.json'), '{깨짐');
    assert.match(자동.되돌리기('baz', 방.옵션({ 실행: true })).이유, /쪽지를 읽지 못했다/);
    fs.writeFileSync(path.join(방.대기, '_되돌리는중', 'baz.원본.json'), JSON.stringify({ p: 'Q:\\없는드라이브\\20261001\\baz', 날: '20261001', 날폴더: 'Q:\\없는드라이브\\20261001', 안자리: 'baz' }));
    assert.match(자동.되돌리기('baz', 방.옵션({ 실행: true })).이유, /드라이브가 안 보인다/);
    assert.ok(!fs.existsSync(path.join(방.임시, 'baz')));
  } finally { 방.치우기(); }
});

test('드라이브를 넘는 되돌리기를 이어 할 때 다른 날짜의 같은 이름과 섞지 않는다 — 끝 이름 바꾸기가 막혔으면 다음에 이름만 바꿔 끝낸다', { skip: !윈도우 && 'robocopy는 Windows에만 있다' }, () => {
  const 방 = 방만들기('generations');
  try {
    for (const [날, 파일들] of [['20261001', { 'a.txt': '옛 세대', '옛것에만.txt': 'x' }], ['20261105', { 'a.txt': '새 세대', 'b.txt': 'b' }]]) {
      for (const [f, 글] of Object.entries(파일들)) { const p = path.join(방.먼대기, 날, 'foo', f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 글); }
    }
    const 막힘 = () => { const e = new Error('잡힘'); e.code = 'EPERM'; throw e; };
    const 첫 = 자동.되돌리기('foo', 방.옵션({ 실행: true, 이름바꾸기: 넘는다, 끝이름바꾸기: 막힘 }));
    assert.match(첫.이유, /EPERM — 다시 부르면 이어서 한다/);
    assert.ok(!fs.existsSync(path.join(방.임시, 'foo')));
    assert.ok(!fs.existsSync(path.join(방.먼대기, '20261105', 'foo')), '새 세대는 「되돌리는 중」 자리로 다 넘어갔다');
    const 둘째 = 자동.되돌리기('foo', 방.옵션({ 실행: true, 이름바꾸기: 넘는다 }));
    assert.equal(둘째.됨, true);
    assert.equal(둘째.있던곳, path.join(방.먼대기, '20261105', 'foo'));
    assert.deepEqual(fs.readdirSync(path.join(방.임시, 'foo')).sort(), ['_되돌림.txt', 'a.txt', 'b.txt'].sort(), '옛 세대의 파일이 섞이지 않는다');
    assert.equal(fs.readFileSync(path.join(방.임시, 'foo', 'a.txt'), 'utf8'), '새 세대');
    assert.equal(fs.readFileSync(path.join(방.먼대기, '20261001', 'foo', 'a.txt'), 'utf8'), '옛 세대', '옛 세대는 먼 자리에 그대로');
    assert.deepEqual(fs.readdirSync(path.join(방.대기, '_되돌리는중')), [], '끝나면 「되돌리는 중」 자리와 원본 쪽지를 치운다');
    // 이름은 대소문자를 가리지 않고 찾는다(Windows 폴더 이름)
    fs.renameSync(path.join(방.임시, 'foo'), path.join(방.방, '치움'));
    assert.equal(자동.되돌리기('FOO', 방.옵션()).있는곳, path.join(방.먼대기, '20261001', 'foo'));
  } finally { 방.치우기(); }
});

test('목록은 재기를 켜면 남기는 폴더 · 검수 묶음까지 모든 맨 위 폴더를 잰다 — 평소 목록에는 싣지 않고, 사라진 폴더는 건너뛴다', () => {
  const 방 = 방만들기('all');
  try {
    방.만들기('옛것', [['a.txt', 'xx']], 10);
    방.만들기('새것', [['a.txt', 'x']]);
    방.만들기('보존_작업트리_20261001', [['f.txt', 'xxx']], 30);
    방.만들기('지키는것', [['_보존.txt', 'x'], ['d.txt', 'xxxx']], 30);
    방.만들기('검수/옛묶음', [['묶음.json', '{}']], 30);
    방.만들기('검수/새묶음', [['묶음.json', '{}']]);
    assert.equal('잰폴더' in 목록도구.목록만들기({ 임시: 방.임시, 대기: 방.대기 }), false);
    const 고른 = 자동.고르기(방.옵션());
    assert.deepEqual(고른.목록.잰폴더.map((f) => f.이름).sort(), ['검수/새묶음', '검수/옛묶음', '보존_작업트리_20261001', '새것', '옛것', '지키는것'].sort());
    assert.equal(고른.목록.잰폴더.find((f) => f.이름 === '지키는것').바이트, 5);
    assert.deepEqual(고른.옮길.map((c) => c.이름).sort(), ['검수/옛묶음', '옛것'].sort(), '남기는 폴더는 재기만 하고, 모음은 통째로 두되 옛 묶음만 고른다');
    assert.equal(자동.재기(고른.목록, 방.옵션()).폴더, 6);
    assert.deepEqual(목록도구.훑기(path.join(방.임시, '없는폴더')), { 최신: 0, 크기: 0, 파일: 0, 없음: true }, '훑는 사이 사라진 폴더로 통째 멈추지 않는다');
    // 부르는 쪽이 남기라고 한 이름은 _보존.txt처럼 후보에서 빠진다
    assert.deepEqual(목록도구.목록만들기({ 임시: 방.임시, 대기: 방.대기, 일수: 7, 지킬: ['옛것'] }).후보, []);
  } finally { 방.치우기(); }
});

test('검수 모음의 옛 묶음 — 새 묶음의 사슬 · _보존 · 문서가 검수 ID로 적은 묶음과 그 사슬 · 배포 후보는 남기고, 옮긴 묶음은 제자리로 되돌릴 수 있다', () => {
  const 방 = 방만들기('bundle');
  try {
    방.만들기('검수/옛묶음', [['묶음.json', '{}'], ['화면/a.png', 'png']], 30);
    방.만들기('검수/사슬앞', [['묶음.json', '{}']], 30);
    방.만들기('검수/지키는묶음', [['묶음.json', '{}'], ['_보존.txt', 'x']], 30);
    방.만들기('검수/처음검수-20261020', [['묶음.json', '{}']], 30);
    방.만들기('검수/배포대기-20261101', [['묶음.json', JSON.stringify({ 앞: { 이름: '처음검수-20261020' }, 배포후보: '.tmp/후보-20261101/후보.json' })]], 30);
    방.만들기('후보-20261101', [['후보.json', JSON.stringify({ 앞판: '../후보-20261020/후보.json' })]], 30);
    방.만들기('후보-20261020', [['후보.json', '{}']], 30);
    방.만들기('검수/새묶음', [['묶음.json', JSON.stringify({ 앞: { 이름: '사슬앞' } })]]);
    방.문서('- **배포 대기:** 검수 ID 배포대기-20261101로 올린다. 배포대기-20261101-둘 은 다른 묶음.\n');
    const 고른 = 자동.고르기(방.옵션());
    assert.deepEqual(고른.옮길.map((c) => [c.이름, c.까닭]), [['검수/옛묶음', ['옛묶음']]], '문서가 지킨 묶음의 앞 고리 · 배포 후보 · 그 앞 판까지 남는다');
    assert.deepEqual(고른.지킨, ['검수/배포대기-20261101']);
    const r = 자동.옮기기(고른.옮길, 방.옵션());
    assert.deepEqual(r.옮김.map((x) => x.이름), ['검수/옛묶음']);
    assert.ok(fs.existsSync(path.join(방.대기, 오늘이름(), '검수', '옛묶음', '화면', 'a.png')));
    assert.deepEqual(fs.readdirSync(path.join(방.임시, '검수')).sort(), ['배포대기-20261101', '사슬앞', '새묶음', '지키는묶음', '처음검수-20261020'].sort());
    // 모음이 아닌 폴더의 안쪽 · 위로 올라가는 이름은 받지 않는다
    assert.deepEqual(자동.옮기기([{ 이름: '새것/안', 까닭: [] }, { 이름: '검수/../밖', 까닭: [] }, { 이름: '검수/a/b', 까닭: [] }], 방.옵션()).남김.map((x) => x.이유), ['이름이 폴더 하나가 아님', '이름이 폴더 하나가 아님', '이름이 폴더 하나가 아님']);
    const 돌린 = 자동.되돌리기('검수/옛묶음', 방.옵션({ 실행: true }));
    assert.equal(돌린.됨, true);
    assert.ok(fs.existsSync(path.join(방.임시, '검수', '옛묶음', '화면', 'a.png')));
    assert.deepEqual(방.이름들(), [], '되돌린 묶음은 다시 고르지 않는다');
  } finally { 방.치우기(); }
});

test('재기는 목록이 잰 폴더들로 나이별 합과 큰 폴더를 낸다 — 나이는 꽉 찬 날수로 센다', () => {
  const 방 = 방만들기('measure');
  try {
    const 지금 = Date.now(), 기가 = 1024 ** 3;
    const 목록 = { 잰폴더: [
      { 이름: '오늘', 바이트: 2 * 기가, 마지막ms: 지금 - 0.5 * 하루 }, { 이름: '이틀반', 바이트: 0.25 * 기가, 마지막ms: 지금 - 2.5 * 하루 },
      { 이름: '엿새반', 바이트: 1 * 기가, 마지막ms: 지금 - 6.5 * 하루 }, { 이름: '열흘', 바이트: 3 * 기가, 마지막ms: 지금 - 10 * 하루 },
      { 이름: '검수/옛묶음', 바이트: 0.5 * 기가, 마지막ms: 지금 - 30 * 하루 },
    ] };
    const j = 자동.재기(목록, 방.옵션({ 지금 }));
    assert.equal(j.임시GB, 6.75);
    assert.deepEqual(j.나이GB, { '0-2': 2.25, '3-6': 1, '7-13': 3, '14+': 0.5 }, '6.5일은 아직 이레가 아니다 — 옮길 대상이 아닌 것을 「7일 넘음」에 섞지 않는다');
    assert.deepEqual(j.큰것.map((x) => [x.이름, x.GB, x.일]), [['열흘', 3, 10], ['오늘', 2, 0], ['엿새반', 1, 6], ['검수/옛묶음', 0.5, 30], ['이틀반', 0.25, 2]]);
    assert.equal(j.대기GB, 0);
  } finally { 방.치우기(); }
});

test('인자는 아는 것만 받는다 — 모르는 인자 · 값 없는 선택지 · 안 맞는 짝은 아무것도 하지 않고 2', () => {
  const 빈것 = { 실행: false, 일수: null, 되돌리기: null, 추이: null, json: false };
  for (const [argv, 기대] of [
    [[], {}], [['--실행'], { 실행: true }], [['--실행', '--json'], { 실행: true, json: true }], [['--일수', '3'], { 일수: 3 }],
    [['--되돌리기', '옛것', '--실행'], { 되돌리기: '옛것', 실행: true }], [['--추이'], { 추이: 14 }], [['--추이', '5', '--json'], { 추이: 5, json: true }],
  ]) assert.deepEqual(자동.인자읽기(argv), { ...빈것, ...기대 }, argv.join(' '));
  assert.deepEqual(자동.인자읽기(['--help', '--모름']), { 도움: true });
  for (const argv of [['--모름'], ['--일수'], ['--일수', '0'], ['--되돌리기'], ['--추이', '0'], ['--추이', '--실행'], ['--되돌리기', '옛것', '--일수', '3'], ['옛것']]) {
    assert.ok(자동.인자읽기(argv).오류, argv.join(' '));
  }
  const 찍은 = [], 알린 = [];
  let 기기 = 0;
  const 주입 = { 찍기: (글) => 찍은.push(글), 알리기: (글) => 알린.push(글), 기기모델: () => { 기기++; return '83F5'; } };
  assert.equal(자동.실행(['--help'], 주입), 0);
  assert.equal(찍은[0], 자동.쓰는법);
  assert.equal(자동.실행(['--실행', '--모름'], 주입), 2);
  assert.match(알린[0], /모르는 인자 --모름 — 아무것도 하지 않았다/);
  assert.equal(기기, 0, '쓰는 법이 틀리면 기기 확인에도 닿지 않는다');
  assert.equal(자동.실행([], { ...주입, 기기모델: () => 'X1' }), 2);
  assert.match(알린[1], /새 노트북\(83F5\)이 아니라서 아무것도 하지 않았다/);
});

test('명령 본체 — 미리 보기는 옮길 것을 글로, --json은 JSON으로, 멈추면 끝 코드 1', () => {
  const 방 = 방만들기('cli');
  try {
    방.만들기('옛것', [['a.txt', 'x']], 10);
    const 새로 = (더 = {}) => { const 찍은 = []; return { 찍은, 주입: { 찍기: (글) => 찍은.push(글), 알리기: () => {}, 기기모델: () => '83F5', 옵션: 방.옵션(더) } }; };
    let { 찍은, 주입 } = 새로();
    assert.equal(자동.실행([], 주입), 0);
    assert.match(찍은[0], /^\[미리 보기\] 7일 넘게 조용한 임시 폴더 1개/);
    assert.match(찍은[0], /- 옛것 · /);
    ({ 찍은, 주입 } = 새로());
    assert.equal(자동.실행(['--json', '--일수', '30'], 주입), 0);
    assert.deepEqual(JSON.parse(찍은[0]).옮길, []);
    ({ 찍은, 주입 } = 새로({ 명령줄들: () => null }));
    assert.equal(자동.실행([], 주입), 1);
    assert.match(찍은[0], /^멈춤: 실행 중인 프로세스 목록을 읽지 못했다/);
    ({ 찍은, 주입 } = 새로());
    assert.equal(자동.실행(['--추이'], 주입), 0);
    assert.equal(찍은[0], '장부가 비어 있다.');
    assert.ok(fs.existsSync(path.join(방.임시, '옛것', 'a.txt')), '실행을 붙이지 않으면 아무것도 옮기지 않는다');
  } finally { 방.치우기(); }
});
