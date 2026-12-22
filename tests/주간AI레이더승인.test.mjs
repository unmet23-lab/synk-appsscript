import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { 올리기, 반영 } from '../tools/주간AI레이더승인.mjs';
import 승인 from '../tools/시안승인.js';
import 동기 from '../tools/lib/워크스페이스승인동기.js';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const 묶음 = 'weekly-radar-20261221';
const token = '123abc456d';

test('레이더 예약은 운영 사본으로만 실행하고 설치와 제거를 미리 볼 수 있다', () => {
  const file = path.resolve(import.meta.dirname, '../tools/주간AI레이더승인_예약설치.ps1');
  const source = fs.readFileSync(file, 'utf8');
  assert.match(source, /\[synk-managed: weekly-radar-approval v1\]/);
  assert.match(source, /-Weekly -DaysOfWeek Sunday -At '23:20'/);
  assert.match(source, /-Weekly -DaysOfWeek Monday -At '07:30'/);
  assert.match(source, /Resolve-SynkHiddenRunAction -RepoRoot \$ops .* -LimitSeconds 600/);
  if (process.platform !== 'win32') return;
  for (const remove of [false, true]) {
    const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file,
      ...(remove ? ['-Remove'] : []), '-DryRun'], { encoding: 'utf8', windowsHide: true, env: { ...process.env, LOCALAPPDATA: '' } });
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.trim().split(/\r?\n/);
    assert.equal(lines.length, 2);
    assert.ok(lines.every(line => line.startsWith(remove ? '제거 ' : '설치 ')));
    assert.match(lines[0], /SYNK 주간AI레이더 승인올리기 .*일요일 23:20.*주간AI레이더승인\.mjs 올리기 --실행 --json/);
    assert.match(lines[1], /SYNK 주간AI레이더 승인반영 .*월요일 07:30.*주간AI레이더승인\.mjs 반영 --실행 --json/);
  }
});

function 편만들기(t) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'weekly-radar-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const 편폴더 = path.join(폴더, 'synkbrief_주간AI레이더_20261221');
  const 파일 = 이름 => path.join(편폴더, 이름);
  fs.mkdirSync(파일('out'), { recursive: true });
  for (let i = 1; i <= 8; i++) fs.writeFileSync(파일('out/0' + i + '.png'), png);
  fs.writeFileSync(파일('out/sheet.png'), png);
  fs.writeFileSync(파일('데이터.json'), JSON.stringify({ issue: 3, publishDate: '2026-12-21' }));
  fs.writeFileSync(파일('캡션과전체목록.md'), '# 가상 자료');
  const 읽기 = 이름 => JSON.parse(fs.readFileSync(파일('게시/' + 이름 + '.json'), 'utf8'));
  const 호출 = ([명령, , id]) => {
    assert.equal(명령, '보내기');
    return { ok: true, 묶음: id, token, channel: 'workspace', 첨부: 'workspace-media' };
  };
  return { 폴더, 편폴더, 파일, 읽기, 호출, 실행: true };
}

function 상태(판정 = '승인', 출처 = '워크스페이스') {
  return { 묶음, 항목: [{ token, status: 'closed', 판정 }],
    피드백: [{ token, 판정, 출처, 지적: '표지 수정 비공개' }] };
}

function 올리기CLI(폴더, args, 종료) {
  const file = path.join(폴더, 'cli.txt');
  const fd = fs.openSync(file, 'w');
  try {
    const cli = spawnSync(process.execPath, [path.resolve(import.meta.dirname, '../tools/주간AI레이더승인.mjs'), '올리기', ...args],
      { env: { ...process.env, SYNK_RADAR_BASE: 폴더 }, stdio: ['ignore', fd, fd] });
    assert.equal(cli.status, 종료);
  } finally { fs.closeSync(fd); }
  return fs.readFileSync(file, 'utf8');
}

test('기본 미리보기는 제작 도구와 같은 월요일을 찾고 대표 그림만 보여 준다', async t => {
  const { 폴더, 편폴더, 파일 } = 편만들기(t);
  const cli = 올리기CLI(폴더, ['--날짜', '2026-12-20', '--json'], 0);
  const 결과 = JSON.parse(cli);
  assert.equal(결과.묶음ID, 묶음);
  assert.equal(결과.미리보기, 파일('out/sheet.png'));
  fs.unlinkSync(결과.미리보기);
  assert.equal((await 올리기({ 편폴더, 호출: assert.fail })).미리보기, 파일('out/01.png'));
  assert.equal(fs.existsSync(파일('게시')), false);
  await assert.rejects(올리기({ 편폴더, 날짜: '2026-12-28' }), /월요일/);
  fs.writeFileSync(파일('out/01.png'), '잘못된 그림');
  await assert.rejects(올리기({ 편폴더 }), /PNG/);
});

function 격리승인(t) {
  const 편 = 편만들기(t);
  const { 폴더 } = 편;
  const 장부 = path.join(폴더, '기록.jsonl');
  const 상태파일 = path.join(폴더, 'state.json');
  const env = { SYNK_PREVIEW_APPROVAL_STATE: 상태파일, SYNK_OPS_APPROVAL_CHANNEL: 'workspace', LOCALAPPDATA: path.join(폴더, 'local') };
  const 호출 = args => {
    if (args[0] === '보내기') return 승인.보내기({ ...승인.인자(args), 장부, env });
    assert.equal(args[0], '상태');
    return 승인.상태보기(args[1], { env });
  };
  return { ...편, 호출, 장부, 상태파일, env };
}

test('실제 시안승인 도구의 격리 장부에서 실물 카드 등록부터 승인 반영까지 확인한다', async t => {
  const 옵션 = 격리승인(t);
  const { 파일, 읽기, 호출, 장부, 상태파일, env } = 옵션;
  assert.equal((await 올리기(옵션)).결과, '승인 요청함');
  const 요청 = 읽기('승인요청');
  assert.match(요청.지문, /^[0-9a-f]{64}$/);
  assert.equal((await 올리기({ ...옵션, 호출: args => {
    assert.deepEqual(args, ['상태', 묶음]);
    return 호출(args);
  } })).결과, '이미 요청함');
  assert.equal((await 반영(옵션)).결과, '승인 대기');
  const [카드] = Object.values(승인.상태읽기(상태파일).items);
  assert.ok(!JSON.stringify(요청).includes(카드.token));
  assert.equal(카드.첨부경로, 파일('out/sheet.png'));
  const fingerprint = 동기.시안카드지문(카드, { env });
  const 결정 = await 승인.외부결정적용({ token: 카드.token, decision: 'approve', decisionId: 'radar-test', fingerprint }, { 장부, env });
  assert.equal(결정.ok, true);
  assert.equal((await 반영({ ...옵션, 실행: false })).결과, '미리보기');
  assert.equal(fs.existsSync(파일('게시/발행대기.json')), false);
  await 반영(옵션);
  const 대기 = 읽기('발행대기');
  assert.equal(대기.승인근거, '워크스페이스: 좋아');
  assert.equal(대기.예약시각, '2026-12-21T08:00:00+09:00');
  assert.equal(대기.지문, 요청.지문);
  assert.equal(대기.채널.length, 3);
  assert.equal(대기.이미지.length, 8);
  assert.equal(대기.캡션, '캡션과전체목록.md');
  assert.doesNotMatch(JSON.stringify(대기), /sheet|비공개/);
});

test('격리 장부에서 반려 직후 같은 시안을 다시 보내고 새 카드의 승인만 반영한다', async t => {
  const 옵션 = 격리승인(t);
  const { 파일, 읽기, 장부, 상태파일, env } = 옵션;
  await 올리기(옵션);
  for (const [id, decision] of [[묶음, 'reject'], [묶음 + '-r2', 'approve']]) {
    const 카드 = Object.values(승인.상태읽기(상태파일).items).find(x => x.묶음 === id);
    assert.equal(카드.status, 'pending');
    const fingerprint = 동기.시안카드지문(카드, { env });
    const 결정 = await 승인.외부결정적용({ token: 카드.token, decision, decisionId: id, fingerprint }, { 장부, env });
    assert.equal(결정.ok, true);
    if (decision === 'reject') {
      assert.equal((await 올리기(옵션)).묶음ID, 묶음 + '-r2');
      assert.equal((await 반영(옵션)).결과, '승인 대기');
      assert.equal(fs.existsSync(파일('게시/발행대기.json')), false);
    }
  }
  await 반영(옵션);
  assert.equal(읽기('발행대기').묶음ID, 묶음 + '-r2');
  assert.equal(fs.existsSync(파일('게시/승인반려.json')), false);
});

test('요청 누락과 토큰 불일치, 잘못된 출처, 대체된 승인, 승인 없는 응답은 대기를 만들지 않는다', async t => {
  const 옵션 = 편만들기(t);
  assert.equal((await 반영(옵션)).결과, '승인 요청 없음');
  await assert.rejects(올리기({ ...옵션, 호출: () => ({ ok: true }) }), /실물/);
  assert.equal(fs.existsSync(옵션.파일('게시/승인요청.json')), false);
  await 올리기(옵션);
  for (const 값 of [{}, { ...상태(), 묶음: 'other' }, { ...상태(), 피드백: [] }, 상태('승인', '답장'),
    { ...상태(), 항목: [{ token: 'other', status: 'pending' }, ...상태().항목] },
    { ...상태(), 항목: [{ token, status: 'rejected', 판정: '승인' }] },
    { ...상태(), 항목: [{ token, status: 'approved', 판정: '승인' }] },
    { ...상태(), 피드백: [...상태().피드백, ...상태('반려').피드백] }]) {
    assert.equal((await 반영({ ...옵션, 호출: () => 값 })).결과, '승인 대기');
    assert.equal(fs.existsSync(옵션.파일('게시/발행대기.json')), false);
  }
});

test('다시 요청은 비공개 원문을 빼고 기록하고 이전 발행 대기도 거둔다', async t => {
  const 옵션 = 편만들기(t);
  await 올리기(옵션);
  await 반영({ ...옵션, 호출: () => 상태('승인', '버튼') });
  assert.equal(옵션.읽기('발행대기').승인근거, '텔레그램 버튼: 좋아');
  await 반영({ ...옵션, 호출: () => 상태('반려') });
  assert.equal(fs.existsSync(옵션.파일('게시/발행대기.json')), false);
  const 반려 = 옵션.읽기('승인반려');
  assert.match(반려.피드백요약, /표지/);
  assert.doesNotMatch(JSON.stringify(반려), /비공개/);
});

test('이미지와 캡션 변경은 각각 기존 승인을 무효로 만들고 수정본은 새 묶음으로 보낸다', async t => {
  const 옵션 = 편만들기(t);
  await 올리기(옵션);
  fs.appendFileSync(옵션.파일('out/08.png'), png);
  assert.match((await 반영(옵션)).결과, /재승인/);
  assert.equal((await 올리기(옵션)).묶음ID, 묶음 + '-r2');
  fs.appendFileSync(옵션.파일('캡션과전체목록.md'), '변경');
  assert.match((await 반영(옵션)).결과, /재승인/);
  assert.equal(fs.existsSync(옵션.파일('게시/발행대기.json')), false);
});

test('제작 도구의 _시트와 4x5 사본을 인식하고 중복 장은 예약하지 않는다', async t => {
  const 옵션 = 편만들기(t);
  fs.renameSync(옵션.파일('out/sheet.png'), 옵션.파일('out/_시트.png'));
  for (let i = 1; i <= 8; i++) fs.writeFileSync(옵션.파일('out/0' + i + '_feed34_표지_4x5.png'), png);
  assert.equal((await 올리기(옵션)).미리보기, 옵션.파일('out/_시트.png'));
  await 반영({ ...옵션, 호출: () => 상태() });
  assert.equal(옵션.읽기('발행대기').이미지.length, 8);
  assert.ok(옵션.읽기('발행대기').이미지.every(x => x.endsWith('_4x5.png')));
});

test('반복 반영은 같은 대기 파일을 다시 쓰지 않고 자료 손상 시 이전 대기를 거둔다', async t => {
  const 옵션 = 편만들기(t);
  await 올리기(옵션);
  const 적용 = () => 반영({ ...옵션, 호출: () => 상태() });
  const 대기 = 옵션.파일('게시/발행대기.json');
  await 적용();
  fs.utimesSync(대기, 100, 100);
  await 적용();
  assert.equal(fs.statSync(대기).mtimeMs, 100000);
  fs.writeFileSync(옵션.파일('데이터.json'), '{');
  await assert.rejects(적용(), /JSON/);
  assert.equal(fs.existsSync(대기), false);
});

test('누락, 중복, 잘못된 번호는 카드 전송 전에 막고 CLI도 종료 1로 알린다', async t => {
  for (const replacement of [null, '09.png', '07_copy.png', '8.png']) {
    const 옵션 = 편만들기(t);
    fs.unlinkSync(옵션.파일('out/08.png'));
    if (replacement) fs.writeFileSync(옵션.파일('out/' + replacement), png);
    let calls = 0;
    await assert.rejects(올리기({ ...옵션, 호출: () => { calls++; } }), /01~08번 8장/);
    assert.equal(calls, 0);
    assert.match(올리기CLI(옵션.폴더, [옵션.편폴더, '--미리보기'], 1), /01~08번 8장/);
    assert.match((await 반영(옵션)).결과, /8장/);
    assert.equal(fs.existsSync(옵션.파일('게시')), false);
  }
});

test('승인 조회 실패, 미확정 응답과 요청 누락은 같은 지문의 발행 대기를 변경하지 않는다', async t => {
  const 옵션 = 편만들기(t);
  const 대기 = 옵션.파일('게시/발행대기.json');
  const 오류 = async () => { throw new Error('비공개 timeout'); };
  await 올리기(옵션);
  await assert.rejects(반영({ ...옵션, 호출: 오류 }), /timeout/);
  await 반영({ ...옵션, 호출: () => 상태() });
  const 원본 = fs.readFileSync(대기, 'utf8');
  fs.utimesSync(대기, 100, 100);
  for (const 호출 of [오류, () => ({}), () => 상태('반려', '답장'), () => ({ ...상태(), 피드백: [] })]) {
    const 결과 = await 반영({ ...옵션, 호출 });
    assert.equal(결과.결과, '발행 대기');
    assert.match(결과.경고, /유지/);
    assert.doesNotMatch(결과.경고, /비공개/);
    assert.equal(fs.statSync(대기).mtimeMs, 100000);
    assert.equal(fs.readFileSync(대기, 'utf8'), 원본);
  }
  fs.unlinkSync(옵션.파일('게시/승인요청.json'));
  await 반영({ ...옵션, 호출: assert.fail });
  assert.equal(fs.readFileSync(대기, 'utf8'), 원본);
});

test('승인 상태 조회 도중 원고가 바뀌면 조회 실패 시에도 이전 대기를 회수한다', async t => {
  const 옵션 = 편만들기(t);
  await 올리기(옵션);
  await 반영({ ...옵션, 호출: () => 상태() });
  const 결과 = await 반영({ ...옵션, 호출: () => {
    fs.appendFileSync(옵션.파일('캡션과전체목록.md'), '변경');
    throw new Error('timeout');
  } });
  assert.match(결과.결과, /재승인/);
  assert.equal(fs.existsSync(옵션.파일('게시/발행대기.json')), false);
});

test('올리기 실행은 자료를 읽지 못하거나 캐러셀이 미완성이면 예외 전에 이전 발행 대기를 거둔다', async t => {
  for (const [손상, 이유] of [
    [파일 => fs.writeFileSync(파일('데이터.json'), '{'), /JSON/],
    [파일 => fs.unlinkSync(파일('캡션과전체목록.md')), /ENOENT/],
    [파일 => fs.unlinkSync(파일('out/08.png')), /01~08번/],
  ]) {
    const 옵션 = 편만들기(t);
    await 올리기(옵션);
    await 반영({ ...옵션, 호출: () => 상태() });
    const 대기 = 옵션.파일('게시/발행대기.json');
    손상(옵션.파일);
    await assert.rejects(올리기({ ...옵션, 실행: false }), 이유);
    assert.ok(fs.existsSync(대기));
    await assert.rejects(올리기({ ...옵션, 호출: assert.fail }), 이유);
    assert.equal(fs.existsSync(대기), false);
  }
});

test('반려된 같은 시안을 새 회차로 보내고 등록 성공 뒤에만 반려 기록을 지운다', async t => {
  const 옵션 = 편만들기(t);
  const 반려파일 = 옵션.파일('게시/승인반려.json');
  await 올리기(옵션);
  const 지문 = 옵션.읽기('승인요청').지문;
  for (const 회차 of [2, 3]) {
    const 이전 = 옵션.읽기('승인요청').묶음ID;
    await 반영({ ...옵션, 호출: () => ({ ...상태('반려'), 묶음: 이전 }) });
    await assert.rejects(올리기({ ...옵션, 호출: () => ({ ok: false }) }), /실물/);
    assert.equal(옵션.읽기('승인반려').묶음ID, 이전);
    const 결과 = await 올리기(옵션);
    assert.equal(결과.묶음ID, 묶음 + '-r' + 회차);
    assert.equal(결과.결과, '승인 요청함');
    assert.equal(옵션.읽기('승인요청').지문, 지문);
    assert.equal(fs.existsSync(반려파일), false);
  }
});

test('반영 전이라도 시안승인에서 현재 요청의 반려가 확인되면 재상정한다', async t => {
  const 옵션 = 편만들기(t);
  await 올리기(옵션);
  await 반영({ ...옵션, 호출: () => 상태() });
  const 대기 = 옵션.파일('게시/발행대기.json');
  const 다른토큰 = { ...상태('반려'), 항목: [{ token: 'old', status: 'closed', 판정: '반려' }] };
  assert.equal((await 올리기({ ...옵션, 호출: () => 다른토큰 })).결과, '이미 요청함');
  assert.ok(fs.existsSync(대기));
  const 결과 = await 올리기({ ...옵션, 호출: args => {
    if (args[0] === '보내기') return 옵션.호출(args);
    assert.deepEqual(args, ['상태', 묶음]);
    return 상태('반려');
  } });
  assert.equal(결과.묶음ID, 묶음 + '-r2');
  assert.equal(fs.existsSync(대기), false);
  const 반려파일 = 옵션.파일('게시/승인반려.json');
  fs.writeFileSync(반려파일, JSON.stringify({ 묶음ID: 묶음, 지문: 옵션.읽기('승인요청').지문 }));
  await 반영({ ...옵션, 호출: () => ({ ...상태(), 묶음: 결과.묶음ID }) });
  assert.equal(옵션.읽기('발행대기').묶음ID, 결과.묶음ID);
  assert.equal(fs.existsSync(반려파일), false);
});
