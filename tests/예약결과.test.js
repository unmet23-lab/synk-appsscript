/* SYNK Windows 예약 결과 이력과 연속 실패 점검(tools/예약결과.js, 2026-12-12).
 * 12-08 ~ 12-12 서버 자동화 받기 · 운영 사본 갱신 · 예약큐 · 코텍스 원장드레인이 회차마다 실패했는데 아침 점검이 보지 못했다(작업 스케줄러는 마지막 결과만 남긴다). */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 예약 = require('../tools/예약결과.js');

const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-sched-result-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const 받기동작 = 'C:\\Users\\u\\AppData\\Local\\SYNK\\hidden-run\\synk-hidden-run.exe --한도 540 "C:\\Users\\u\\AppData\\Local\\synk\\ops\\SYNK-appsscript\\tools\\서버자동화\\받기.cjs"';
const 갱신동작 = 'C:\\Python\\pythonw.exe -X utf8 -B "C:\\ops\\tools\\숨김실행.py" --한도 900 "C:\\ops\\tools\\운영사본.js" 갱신 --실행';
const 큐동작 = 'C:\\Python\\pythonw.exe -X utf8 -B "C:\\ops\\tools\\예약큐예약\\run-hidden.py"';
const 클로드 = (id) => `C:\\ops\\hidden-run.exe --한도 9000 "C:\\ops\\tools\\클로드예약\\실행.cjs" ${id}`;

test('결과 판정: 성공 · 준비 · 도는 중 · 사용 안 함 · 아직 안 돎 · 더 돌 일 없음 · 대기는 실패가 아니고, 종료 코드와 끊김은 실패다', () => {
  for (const ok of [0, 0x41300, 0x41301, 0x41302, 0x41303, 0x41304, 0x41325]) assert.equal(예약.실패인가(ok), false, ok.toString(16));
  for (const bad of [1, 2, 124, 0x41306, 0x800710e0, 0xc000013a]) assert.equal(예약.실패인가(bad), true, bad.toString(16));
  assert.equal(예약.결과글(124), '종료 124(시간 초과)');
  assert.equal(예약.결과글(1), '종료 1');
  assert.equal(예약.결과글(0xc000013a), '0xC000013A');
});

test('이력: 같은 실행은 한 번만 적고(도는 중 → 끝이면 고침), 연달아 실패한 예약만 고른다 · 한 번 실패 뒤 된 예약 · 사용 안 함 · 이틀 넘게 안 돈 예약은 뺀다', () => {
  const 지금 = new Date('2026-12-12T13:30:00.000Z');
  const 때 = (h) => new Date(지금.getTime() - h * 3_600_000).toISOString();
  let 이력 = { 작업: {} };
  // 같은 실행을 두 번 읽는다(처음엔 도는 중, 다음엔 실패로 끝남) — 한 번으로 센다
  이력 = 예약.덧붙이기(이력, [{ name: 'SYNK 서버 자동화 받기', state: 'Running', lastRun: 때(3), lastResult: 0x41301, action: 받기동작 }], new Date(때(2.9)));
  이력 = 예약.덧붙이기(이력, [{ name: 'SYNK 서버 자동화 받기', state: 'Ready', lastRun: 때(3), lastResult: 1, action: 받기동작 }], new Date(때(2.5)));
  assert.deepEqual(이력.작업['SYNK 서버 자동화 받기'].실행, [{ 때: 때(3), 결과: 1 }]);
  assert.equal('동작' in 이력.작업['SYNK 서버 자동화 받기'], false, '실행 줄(인자)은 이력에 남기지 않는다(GPT GA8)');
  assert.deepEqual(예약.연속실패(이력, { 지금 }), [], '실패 한 번은 알리지 않는다');
  const 회차 = (h, 받기, 갱신, 큐, 원장) => 예약.덧붙이기(이력, [
    { name: 'SYNK 서버 자동화 받기', state: 'Ready', lastRun: 때(h), lastResult: 받기, action: 받기동작 },
    { name: 'SYNK 운영 사본 갱신', state: 'Ready', lastRun: 때(h), lastResult: 갱신, action: 갱신동작 },
    { name: 'SYNK 예약큐', state: 'Ready', lastRun: 때(h), lastResult: 큐, action: 큐동작 },
    { name: 'SYNK 꺼진 예약', state: 'Disabled', lastRun: 때(h), lastResult: 원장, action: '' },
  ], new Date(때(h - 0.1)));
  이력 = 회차(2, 1, 1, 0, 1);
  이력 = 회차(1, 1, 0, 1, 1);
  이력 = 회차(0.5, 1, 0, 1, 1);
  const 실패 = 예약.연속실패(이력, { 지금 });
  assert.deepEqual(실패.map((x) => [x.이름, x.연속, x.처음]), [['SYNK 서버 자동화 받기', 4, 때(3)], ['SYNK 예약큐', 2, 때(1)]],
    '운영 사본 갱신은 다시 됐고, 꺼진 예약은 보지 않는다');
  // 이틀 넘게 안 돈 예약은 지금 실패로 보지 않는다
  assert.deepEqual(예약.연속실패(이력, { 지금: new Date(지금.getTime() + 49 * 3_600_000) }), []);
  // 이력은 예약마다 20회까지 · 30일 동안 안 보인 예약은 지운다
  for (let i = 0; i < 25; i++) 이력 = 예약.덧붙이기(이력, [{ name: 'SYNK 서버 자동화 받기', state: 'Ready', lastRun: new Date(지금.getTime() + i * 60_000).toISOString(), lastResult: 1, action: 받기동작 }], 지금);
  assert.equal(이력.작업['SYNK 서버 자동화 받기'].실행.length, 20);
  assert.equal(예약.연속실패(이력, { 지금 })[0].보관넘침, true);
  const 나중 = 예약.덧붙이기(이력, [], new Date(지금.getTime() + 31 * 86_400_000));
  assert.deepEqual(Object.keys(나중.작업), []);
});

test('이력 병합: 같은 실행의 끝난 결과를 늦게 읽은 「도는 중」으로 되돌리지 않고(GPT GA2), 이름만 적힌 옛 키는 그 이름의 예약이 하나일 때 경로 키로 옮긴다(GPT GA4)', () => {
  const 지금 = new Date('2026-12-12T13:30:00.000Z');
  const 때 = (h) => new Date(지금.getTime() - h * 3_600_000).toISOString();
  const 큐 = (결과, h = 1) => ({ name: 'SYNK 예약큐', path: '\\SYNK\\SYNK 예약큐', state: 'Ready', lastRun: 때(h), lastResult: 결과 });
  // B가 끝난 실패를 먼저 적고, A가 그 전에 읽은 「도는 중」을 늦게 적는다
  let h = 예약.덧붙이기({ 작업: {} }, [큐(1)], 지금);
  h = 예약.덧붙이기(h, [큐(0x41301)], 지금);
  assert.deepEqual(h.작업['SYNK\\SYNK 예약큐'].실행, [{ 때: 때(1), 결과: 1 }], '끝난 실패를 지킨다');
  h = 예약.덧붙이기({ 작업: {} }, [큐(0x41301)], 지금);
  h = 예약.덧붙이기(h, [큐(1)], 지금);
  assert.deepEqual(h.작업['SYNK\\SYNK 예약큐'].실행, [{ 때: 때(1), 결과: 1 }], '도는 중 → 끝은 고친다');
  // 옛 판이 이름으로 적은 실패 두 번 + 지금 성공 — 한 예약의 이력으로 합쳐 연속 실패가 끊긴다
  const 옛 = { 작업: { 'SYNK 예약큐': { 이름: 'SYNK 예약큐', 상태: 'Ready', 본때: 때(2), 실행: [{ 때: 때(3), 결과: 1 }, { 때: 때(2), 결과: 1 }] } } };
  const 새 = 예약.덧붙이기(옛, [큐(0, 1)], 지금);
  assert.deepEqual(Object.keys(새.작업), ['SYNK\\SYNK 예약큐']);
  assert.deepEqual(새.작업['SYNK\\SYNK 예약큐'].실행.map((x) => x.결과), [1, 1, 0]);
  assert.deepEqual(예약.연속실패(새, { 지금 }), []);
  // 같은 이름의 예약이 둘이면 옮기지 않고, 지금 키로 좁히면 옛 키로 알리지 않는다
  const 둘 = 예약.덧붙이기(옛, [큐(0, 1), { ...큐(0, 1), path: '\\다른\\SYNK 예약큐' }], 지금);
  assert.ok('SYNK 예약큐' in 둘.작업, '어느 예약인지 모르면 옮기지 않는다');
  assert.deepEqual(예약.연속실패(둘, { 지금, 키들: new Set(['SYNK\\SYNK 예약큐', '다른\\SYNK 예약큐']) }), [], '지금 없는 키의 옛 실패로 알리지 않는다');
  assert.equal(예약.연속실패(둘, { 지금 }).length, 1, '키들이 없으면(예약 목록을 못 읽은 날) 이력 전체를 본다');
});

test('연속 실패: 48시간 밖의 옛 실패는 세지 않고(GPT GA13), 도는 중 · 대기 결과는 건너뛰며(카본 A2), 다른 폴더의 같은 이름 예약은 따로 본다(GPT GA15)', () => {
  const 지금 = new Date('2026-12-12T13:30:00.000Z');
  const 때 = (h) => new Date(지금.getTime() - h * 3_600_000).toISOString();
  const 이력 = { 작업: {
    오래된: { 이름: '오래된', 상태: 'Ready', 실행: [{ 때: 때(60), 결과: 1 }, { 때: 때(50), 결과: 1 }, { 때: 때(1), 결과: 1 }] },
    도는중: { 이름: '도는중', 상태: 'Running', 실행: [{ 때: 때(3), 결과: 1 }, { 때: 때(2), 결과: 1 }, { 때: 때(0.2), 결과: 0x41301 }] },
    대기: { 이름: '대기', 상태: 'Queued', 실행: [{ 때: 때(3), 결과: 0 }, { 때: 때(2), 결과: 1 }, { 때: 때(1), 결과: 0x41325 }, { 때: 때(0.5), 결과: 1 }] },
  } };
  assert.deepEqual(예약.연속실패(이력, { 지금 }).map((x) => [x.이름, x.연속]), [['대기', 2], ['도는중', 2]]);
  let h = { 작업: {} };
  h = 예약.덧붙이기(h, [
    { name: 'SYNK 예약큐', path: '\\SYNK 예약큐', state: 'Ready', lastRun: 때(1), lastResult: 0 },
    { name: 'SYNK 예약큐', path: '\\SYNK\\SYNK 예약큐', state: 'Ready', lastRun: 때(1), lastResult: 1 },
  ], 지금);
  assert.deepEqual(Object.keys(h.작업).sort(), ['SYNK 예약큐', 'SYNK\\SYNK 예약큐']);
  assert.equal(h.작업['SYNK 예약큐'].실행[0].결과, 0);
  assert.equal(h.작업['SYNK\\SYNK 예약큐'].실행[0].결과, 1);
});

test('기록 자리: 숨김실행 기록 이름 규칙(tools 바로 아래 · 폴더 안), 숨김실행.py 실행기는 건너뛰고, 예약큐는 제 실행 기록을 본다', () => {
  assert.equal(예약.숨김기록이름(받기동작), '서버자동화-받기');
  assert.equal(예약.숨김기록이름(갱신동작), '운영사본');
  assert.equal(예약.숨김기록이름('C:\\x\\synk-hidden-run.exe --한도 280 "C:\\repo\\tools\\원장드레인.mjs" --json'), '원장드레인');
  assert.equal(예약.숨김기록이름(''), null);
  const 큐 = 예약.기록자리(큐동작, 'C:/git/synk-숨김실행');
  assert.equal(큐.꼴, '예약큐');
  assert.equal(path.normalize(큐.파일), path.normalize('C:/ops/output/예약큐/예약실행.log'));
  assert.equal(path.normalize(예약.기록자리(받기동작, 'C:/git/synk-숨김실행').파일), path.normalize('C:/git/synk-숨김실행/서버자동화-받기.log'));
  assert.equal(예약.기록자리(받기동작, null), null);
});

test('알림 줄: 기록의 실패 갈래와 기록 이름만 붙이고(글은 옮기지 않는다), 예약큐는 [실행 오류] 기록에서, 여러 예약이 나눠 쓰는 기록은 제 회차일 때만, 켜져 있고 최근에 돈 원장이 자격 없이 쌓이면 알린다', (t) => {
  const d = tmp(t);
  const 기록폴더 = path.join(d, 'synk-숨김실행');
  fs.mkdirSync(기록폴더, { recursive: true });
  fs.writeFileSync(path.join(기록폴더, '서버자동화-받기.log'), '{\n  "장부올리기": "멈춤"\n}\n\n--- stderr ---\n게시 성과 장부를 origin에 올리지 못했습니다(멈춤(origin 위에 얹지 못한 경로가 있다)) — 다음 회차에 다시 올립니다.\n\n--- 종료 1 ---\n');
  fs.writeFileSync(path.join(기록폴더, '클로드예약-실행.log'), '{\n  "id": "synk-daily-threads",\n  "status": "timeout"\n}\n\n--- stderr ---\n\n--- 종료 124 ---\n');
  fs.writeFileSync(path.join(기록폴더, '원장드레인.log'), '{"ok":true,"skipped":true,"reason":"no_credentials","pending":3}\n\n--- stderr ---\n\n--- 종료 0 ---\n');
  const 큐기록 = path.join(d, 'ops', 'output', '예약큐', '예약실행.log');
  fs.mkdirSync(path.dirname(큐기록), { recursive: true });
  fs.writeFileSync(큐기록, '=== 편 요약 보내기 시작 ===\n계정 사업 속성이 빠졌습니다: shift-x\n=== 편 요약 보내기 (종료 1) ===\n[실행 오류] 편 요약 보내기 종료 1\n=== 작업실 게시 주소 (종료 1) ===\n[실행 오류] 작업실 게시 주소 종료 1\n');
  const 큐 = `pythonw.exe -B "${path.join(d, 'ops', 'tools', '예약큐예약', 'run-hidden.py')}"`;
  const 원장 = `hidden-run.exe --한도 280 "${path.join(d, 'repo', 'tools', '원장드레인.mjs')}" --json`;
  const 지금 = new Date('2026-12-12T13:30:00.000Z');
  const 실패들 = [
    { 이름: 'SYNK 서버 자동화 받기', 연속: 5, 처음: '2026-12-12T12:23:44.000Z', 결과: 1, 동작: 받기동작 },
    { 이름: 'SYNK 예약큐', 연속: 3, 처음: '2026-12-12T11:21:13.000Z', 결과: 1, 동작: 큐 },
    { 이름: 'SYNK 클로드예약 synk-daily-synkbrief', 연속: 2, 처음: '2026-12-12T05:05:00.000Z', 결과: 124, 동작: 클로드('synk-daily-synkbrief') },
  ];
  const 작업들 = [
    { name: 'SYNK 클로드예약 synk-daily-threads', state: 'Ready', lastRun: '2026-12-12T12:00:00.000Z', action: 클로드('synk-daily-threads') },
    { name: 'SYNK 코텍스 원장드레인', state: 'Ready', lastRun: '2026-12-12T12:55:00.000Z', action: 원장 },
  ];
  const 줄 = 예약.문제글(실패들, { 기록폴더, 작업들, 지금 });
  assert.deepEqual(줄, [
    'SYNK 서버 자동화 받기: 5회 연속 실패(종료 1, 12-12 21:23부터) — origin에 올리지 못함, 기록 서버자동화-받기.log',
    'SYNK 예약큐: 3회 연속 실패(종료 1, 12-12 20:21부터) — 빠진 설정, 기록 예약실행.log',
    'SYNK 클로드예약 synk-daily-synkbrief: 2회 연속 실패(종료 124(시간 초과), 12-12 14:05부터)',
    'SYNK 코텍스 원장드레인: 자격이 없어 건너뛰는 사이 보낼 조각 3개가 쌓였다',
  ], '나눠 쓰는 클로드예약 기록은 다른 예약(threads)의 회차라 붙이지 않는다');
  assert.doesNotMatch(줄.join('\n'), /shift-x|편 요약 보내기|origin 위에 얹지/, '기록의 글은 옮기지 않는다');
  // 꺼 둔 원장이나 이틀 넘게 안 돈 원장의 옛 기록으로는 매일 알리지 않는다(GPT GA14 · 카본 A3)
  for (const 바꿈 of [{ state: 'Disabled' }, { lastRun: '2026-12-09T12:55:00.000Z' }, { lastRun: '' }]) {
    assert.deepEqual(예약.문제글([], { 기록폴더, 작업들: [{ ...작업들[1], ...바꿈 }], 지금 }), [], JSON.stringify(바꿈));
  }
  // 나눠 쓰는 기록의 예약 이름은 앞뒤가 끊긴 낱말로만 맞춘다 — synk-daily가 synk-daily-threads 안에서 맞지 않는다(GPT GA16)
  const 짧은 = { 이름: 'SYNK 클로드예약 synk-daily', 연속: 2, 처음: '2026-12-12T05:05:00.000Z', 결과: 124, 동작: 클로드('synk-daily') };
  fs.writeFileSync(path.join(기록폴더, '클로드예약-실행.log'), '{\n  "id": "synk-daily-threads"\n}\n\n--- stderr ---\n세 시간 한도에서 끊겼다\n\n--- 종료 124 ---\n');
  assert.deepEqual(예약.문제글([짧은], { 기록폴더, 작업들: 작업들.slice(0, 1), 지금 }), ['SYNK 클로드예약 synk-daily: 2회 연속 실패(종료 124(시간 초과), 12-12 14:05부터)']);
  fs.writeFileSync(path.join(기록폴더, '클로드예약-실행.log'), '{\n  "id": "synk-daily"\n}\n\n--- stderr ---\n세 시간 한도에서 끊겼다\n\n--- 종료 124 ---\n');
  assert.deepEqual(예약.문제글([짧은], { 기록폴더, 작업들: 작업들.slice(0, 1), 지금 }), ['SYNK 클로드예약 synk-daily: 2회 연속 실패(종료 124(시간 초과), 12-12 14:05부터) — 시간 초과, 기록 클로드예약-실행.log']);
});

test('실패 갈래: 기록의 글 대신 정해진 말만 고른다 — 메일 · 번호 · 값이 든 줄도, 시각 머리말 줄도 글이 새지 않는다(GPT GA9 · GA5)', () => {
  const 갈래들 = new Set(['', '자격 없음', '잠금 · 바쁨', '시간 초과', 'origin에 올리지 못함', '인증', '사용 한도', '권한', '네트워크', '파일 없음', '빠진 설정', '실행 오류']);
  const 글들 = [
    '{"ok":false}\n\n--- stderr ---\n로그인 실패: someone@example.com 계정, 연락처 010-1234-5678\n{"token":"x"}\n\n--- 종료 1 ---\n',
    '[false,{"phone":"010.1234.5678"}]\n\n--- stderr ---\n\n--- 종료 1 ---\n',
    '수신자 확인 완료\n\n--- stderr ---\n[21:23:44] 전송 실패 ECONNRESET 010-9999-8888\n\n--- 종료 1 ---\n',
  ];
  for (const 글 of 글들) {
    const r = 예약.기록까닭(글);
    assert.ok(갈래들.has(r), r);
    assert.doesNotMatch(r, /@|\d{3,}|phone|token|수신자/, r);
  }
  assert.equal(예약.기록까닭(글들[2]), '네트워크', '시각 머리말 오류 줄도 갈래로 본다(GA5)');
  assert.equal(예약.기록까닭('{"ok":true,"skipped":true,"reason":"no_credentials"}\n\n--- stderr ---\n\n--- 종료 0 ---\n'), '자격 없음');
  assert.equal(예약.기록까닭('\n--- stderr ---\nTypeError: x is not a function\n\n--- 종료 1 ---\n'), '코드 오류(TypeError)');
  assert.equal(예약.기록까닭('다른 판정 실행이 돌고 있다(잠금) — 이번은 건너뛴다(종료 75)\n'), '잠금 · 바쁨', 'stderr가 없으면 출력 끝에서 본다');
  assert.equal(예약.기록까닭(''), '');
  assert.equal(예약.예약큐까닭('[실행 오류] 메일 보내기 실패(a.b@example.co.kr)\n[실행 오류] 문자 01012345678\n'), '실행 오류', '갈래가 없으면 「실행 오류」만');
  assert.equal(예약.예약큐까닭('=== 편 요약 보내기 시작 ===\n정상 끝\n'), '', '[실행 오류]가 없으면 붙이지 않는다');
});

test('창이 뜨는 예약: 콘솔 프로그램을 바로 건 켜진 예약만 고르고(12-22), 창 없는 실행기 · pythonw · wscript와 꺼 둔 예약은 두고, 아침 점검 줄에 이름을 적는다', (t) => {
  const 꼴 = (name, action, state = 'Ready') => ({ name, path: `\\${name}`, state, lastRun: '', lastResult: 0, action });
  const 뜸 = [
    꼴('가', 'C:\\Program Files\\nodejs\\node.exe "C:\\ops\\tools\\academy-cohort\\daily.cjs"'),
    꼴('나', 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe -NoProfile -WindowStyle Hidden -Command "& node.exe x"'),
    꼴('다', 'cmd.exe /c chcp 65001 >nul & "C:\\Program Files\\nodejs\\node.exe" "tools\\x.js"'),
    꼴('라', '"C:\\Program Files\\PowerShell\\7\\pwsh.exe" -File x.ps1'),
    꼴('마', 'node tools/x.js'),
  ];
  const 안뜸 = [
    꼴('바', 받기동작), 꼴('사', 갱신동작), 꼴('아', 큐동작), 꼴('자', 클로드('회차')),
    꼴('차', 'C:\\Windows\\System32\\wscript.exe "C:\\ops\\run.vbs"'), 꼴('카', 'C:\\Windows\\System32\\conhost.exe --headless node.exe x.js'),
    꼴('타', 뜸[0].action, 'Disabled'), 꼴('파', ''),
  ];
  assert.deepEqual(예약.창뜨는예약([...뜸, ...안뜸]).map((x) => x.name), ['가', '나', '다', '라', '마']);
  const 파일 = path.join(tmp(t), '이력.json');
  const 기록예약 = 꼴(예약.기록예약이름, 받기동작);
  const 보기 = (작업들) => 예약.점검({ 지금: new Date('2026-12-22T00:00:00.000Z'), 상태파일: 파일, 기록폴더: null, 가동초: 600, 조회: () => [기록예약, ...작업들] });
  assert.deepEqual(보기(안뜸), []);
  assert.deepEqual(보기(뜸.slice(0, 2)), ['돌 때마다 검은 창이 뜨는 예약 2개: 가, 나 — tools/lib/숨김실행찾기.ps1로 창 없이 다시 건다']);
});

test('점검은 이력을 쓰지 않고 지금 결과를 더해 보기만 한다(GPT GA6) · 기록이 잠금 안에서 읽고 쓴다(GA2 · GA3) · 이력을 못 읽거나 깨졌을 때(GPT GA7 · GA8) · 기록 예약이 없거나 꺼졌거나 멈췄을 때(GPT GA17 · 카본 A2)', (t) => {
  const d = tmp(t);
  const 파일 = path.join(d, '예약결과', '이력.json');
  const 지금 = new Date('2026-12-12T13:30:00.000Z');
  const 전 = (h) => new Date(지금.getTime() - h * 3_600_000);
  const 기록예약 = (결과 = 0) => ({ name: 예약.기록예약이름, path: `\\${예약.기록예약이름}`, state: 'Ready', lastRun: 전(0.2).toISOString(), lastResult: 결과, action: '' });
  const 갱신 = (h, code) => ({ name: 'SYNK 운영 사본 갱신', path: '\\SYNK 운영 사본 갱신', state: 'Ready', lastRun: 전(h).toISOString(), lastResult: code, action: 갱신동작 });
  const 보기 = (옵션) => 예약.점검({ 지금, 상태파일: 파일, 기록폴더: null, 가동초: 86_400, ...옵션 });
  // 첫 실패는 기록 예약이 적는다 — 실행 줄은 남기지 않는다
  assert.equal(예약.기록({ 지금: 전(1.9), 상태파일: 파일, 조회: () => [갱신(2, 1), 기록예약()] }).작업수, 2);
  const 적힌 = fs.readFileSync(파일, 'utf8');
  assert.doesNotMatch(적힌, /운영사본\.js|pythonw/, '실행 줄(인자)은 이력에 남기지 않는다(GPT GA8)');
  // 점검은 지금 결과(두 번째 실패)를 더해 알리되 파일은 그대로 둔다
  assert.deepEqual(보기({ 조회: () => [갱신(1, 1), 기록예약()] }), ['SYNK 운영 사본 갱신: 2회 연속 실패(종료 1, 12-12 20:30부터)']);
  assert.equal(fs.readFileSync(파일, 'utf8'), 적힌, '점검은 이력을 쓰지 않는다');
  // 기록이 두 번째 실패를 적으면, 예약 목록을 못 읽는 날에도 쌓인 이력으로 알린다
  예약.기록({ 지금, 상태파일: 파일, 조회: () => [갱신(1, 1), 기록예약()] });
  assert.deepEqual(보기({ 조회: () => { throw new Error('COM'); } }), [
    'SYNK 운영 사본 갱신: 2회 연속 실패(종료 1, 12-12 20:30부터)',
    'SYNK 예약 목록을 읽지 못했다(COM) — 쌓인 이력만 봤다',
  ]);
  assert.deepEqual(보기({ 조회: () => [갱신(0.2, 0), 기록예약()] }), [], '다음 회차가 되면 조용하다');
  // 기록 예약이 없거나, 마지막 회차에 실패했거나, PC가 켜져 있는데 이력이 세 시간 넘게 그대로면 알린다
  assert.match(보기({ 조회: () => [갱신(0.2, 0)] }).join('\n'), /「SYNK 예약 결과 기록」 예약이 없어/);
  assert.match(보기({ 조회: () => [갱신(0.2, 0), 기록예약(1)] }).join('\n'), /마지막 회차에 실패했다\(종료 1\)/);
  const 나중 = new Date(지금.getTime() + 4 * 3_600_000);
  assert.match(보기({ 지금: 나중, 조회: () => [갱신(0.2, 0), 기록예약()] }).join('\n'), /4시간 넘게 이력을 적지 않았다/);
  assert.deepEqual(보기({ 지금: 나중, 가동초: 600, 조회: () => [갱신(0.2, 0), 기록예약()] }), [], '막 켠 PC의 아침에는 멈춤으로 보지 않는다');
  // 기록 예약이 꺼져 있거나, 켜져 있는데 이력을 한 번도 적지 않았으면 알린다(카본 A2)
  assert.match(보기({ 조회: () => [갱신(0.2, 0), { ...기록예약(), state: 'Disabled' }] }).join('\n'), /예약이 꺼져 있어 연속 실패가 쌓이지 않는다/);
  const 빈자리 = path.join(d, '빈', '이력.json');
  assert.match(예약.점검({ 지금, 상태파일: 빈자리, 기록폴더: null, 가동초: 86_400, 조회: () => [갱신(0.2, 0), 기록예약()] }).join('\n'), /이력을 아직 한 번도 적지 않았다/);
  assert.deepEqual(예약.점검({ 지금, 상태파일: 빈자리, 기록폴더: null, 가동초: 600, 조회: () => [갱신(0.2, 0), 기록예약()] }), [], '막 켠 PC는 기다린다');
  // 기록은 잠금을 먼저 잡고 그 안에서 예약을 읽는다(GPT GA2) · SYNK 예약을 하나도 못 읽으면 던지고(종료 1) · 잠금을 못 잡으면 LOCKED(종료 75 — GPT GA3)
  // 잠금은 OS가 쥔다(12-13, lib/게시성과잠금.js) — 같은 프로세스가 한 번 더 잡아 보면 기록이 쥐었는지 안다
  const 잠금모듈 = require('../tools/lib/게시성과잠금.js');
  const 잠겼나 = () => { const l = 잠금모듈.잡기(`${파일}.잠금`, { 다시: 1 }); if (!l) return true; l.풀기(); return false; };
  let 읽을때잠금 = null;
  예약.기록({ 지금, 상태파일: 파일, 조회: () => { 읽을때잠금 = 잠겼나(); return [갱신(0.1, 0)]; } });
  assert.equal(읽을때잠금, true, '예약 목록은 잠금 안에서 읽는다');
  assert.throws(() => 예약.기록({ 지금, 상태파일: 파일, 조회: () => [] }), /하나도 읽지 못했다/);
  assert.equal(잠겼나(), false, '던져도 잠금은 푼다');
  const 남 = 잠금모듈.잡기(`${파일}.잠금`);
  try {
    let 불림 = false;
    assert.throws(() => 예약.기록({ 지금, 상태파일: 파일, 조회: () => { 불림 = true; return [갱신(0.1, 0)]; } }), (e) => e.code === 'LOCKED');
    assert.equal(불림, false, '잠금을 못 잡으면 예약도 읽지 않는다');
  } finally { 남.풀기(); }
  // 깨진 이력: 점검은 CORRUPT로 알리고(GPT GA8) 파일은 그대로, 기록은 옮겨 두고 새로 쌓되 옮긴 자리를 돌려주고, 점검이 이틀 동안 알린다
  fs.writeFileSync(파일, '{"판":1,"작업":');
  assert.match(보기({ 조회: () => [갱신(0.2, 0), 기록예약()] }).join('\n'), /이력이 깨졌다 — 다음 기록 회차가 옮겨 두고 새로 쌓는다/);
  assert.equal(fs.readFileSync(파일, 'utf8'), '{"판":1,"작업":', '점검은 깨진 이력도 건드리지 않는다');
  const 깨진기록 = 예약.기록({ 지금, 상태파일: 파일, 조회: () => [갱신(0.1, 0)] });
  assert.match(깨진기록.깨짐, /이력\.json\.깨짐-\d+$/);
  assert.equal(fs.readFileSync(깨진기록.깨짐, 'utf8'), '{"판":1,"작업":', '깨진 원본은 그대로 남긴다');
  assert.equal(fs.readdirSync(path.dirname(파일)).filter((n) => n.startsWith('이력.json.깨짐-')).length, 1);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(파일, 'utf8')).작업), ['SYNK 운영 사본 갱신']);
  const 깨짐때 = new Date(Number(깨진기록.깨짐.split('깨짐-')[1]));
  assert.match(예약.점검({ 지금: 깨짐때, 상태파일: 파일, 기록폴더: null, 가동초: 600, 조회: () => [갱신(0.2, 0), 기록예약()] }).join('\n'), /이력이 깨져 1번 옮겨 두고 새로 쌓았다/);
  assert.doesNotMatch(예약.점검({ 지금: new Date(깨짐때.getTime() + 49 * 3_600_000), 상태파일: 파일, 기록폴더: null, 가동초: 600, 조회: () => [갱신(0.2, 0), 기록예약()] }).join('\n'), /깨져/, '이틀이 지나면 알리지 않는다');
  const 폴더 = path.join(d, '폴더자리');
  fs.mkdirSync(폴더);
  assert.throws(() => 예약.기록({ 지금, 상태파일: 폴더, 조회: () => [갱신(0.1, 0)] }));
  assert.ok(fs.statSync(폴더).isDirectory());
  assert.match(예약.점검({ 지금, 상태파일: 폴더, 조회: () => [갱신(0.1, 0), 기록예약()], 기록폴더: null }).join('\n'), /이력을 읽지 못했다\(EISDIR\)/);
  // 예약 목록 조회가 실패하면(뿌리 폴더를 못 읽음 등) 빈 목록으로 성공하지 않는다
  if (process.platform === 'win32') {
    assert.throws(() => 예약.작업읽기({ 띄우기: () => ({ status: 1, stdout: '' }) }), /예약 목록을 읽지 못했다\(종료 1\)/);
    assert.deepEqual(예약.작업읽기({ 띄우기: () => ({ status: 0, stdout: '[]' }) }), []);
  }
});
