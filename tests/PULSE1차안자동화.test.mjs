import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { main, 분류판정 } from '../tools/PULSE1차안자동화.mjs';

const 번호 = 'P-2026-AB01';
const 읽기 = 파일 => JSON.parse(fs.readFileSync(파일, 'utf8'));
const 실행옵션 = { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' };
const 실패 = () => assert.fail('예상하지 않은 외부 호출');
function 임시집(t) {
  const 집 = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-test-')));
  t.after(() => fs.rmSync(집, { recursive: true, force: true }));
  // 격리 워커가 /tmp 바로 아래에 붙인 빈 읽기 전용 마운트만 가린다. 실제 주문 경로 검사는 유지한다.
  const 표시 = path.join(path.dirname(집), '.git');
  const stat = fs.lstatSync;
  if (stat(표시, { throwIfNoEntry: false })?.isDirectory() && fs.readdirSync(표시).length === 0) {
    t.mock.method(fs, 'lstatSync', (파일, 옵션) => 파일 === 표시 ? undefined : stat(파일, 옵션));
  }
  return 집;
}

test('실제 업종과 잘못 분류된 전자책을 구분하고 화면 합성 원칙을 보존한다', () => {
  for (const [kind, name, 분류] of [
    ['food', '우유', 'product'], ['living', '가전', 'product'], ['app', '웹 서비스', 'app'],
    ['place', '카페', 'store'], ['store', '', 'store'], ['book', '종이책', 'book'],
    ['living', '온라인 강의', 'course'], ['digital', '템플릿', 'digital'], ['app', '전자책', 'book'],
  ]) assert.equal(분류판정({ 답: { kind, name } }).분류, 분류);
  const 책 = 분류판정({ 답: { kind: 'living', name: '매뉴얼', useNote: '태블릿으로 읽는 전자책' } });
  assert.ok(책.전자책 && 책.종이책소품금지 && 책.화면합성);
  assert.match(책.원칙, /태블릿.*단색/);
  assert.equal(분류판정({ kind: 'book', name: '종이책' }).화면합성, false);
});

test('저장소 내부는 목록과 받기 전에 종료 코드 2로 막는다', async t => {
  const 도구 = path.resolve(import.meta.dirname, '../tools/PULSE1차안자동화.mjs');
  for (const args of [['준비', 번호, '--보관폴더', '없음', '--실행'], ['대기', '--보관폴더', '.'], ['조립', '.'],
    ['자동준비', '--보관폴더', '없음', '--실행']]) {
    const r = spawnSync(process.execPath, [도구, ...args, '--json'], { ...실행옵션, cwd: import.meta.dirname });
    assert.equal(r.status, 2);
    assert.match(JSON.parse(r.stdout).오류, /Git/);
  }
  const 집 = 임시집(t);
  const 방 = path.join(집, 번호);
  fs.mkdirSync(방);
  fs.writeFileSync(path.join(방, '.git'), 'gitdir: elsewhere');
  const 준비 = () => main(['준비', 번호, '--실행', '--보관폴더', 집], { ws: { get: 실패 } });
  await assert.rejects(준비, { exitCode: 2 });
  fs.unlinkSync(path.join(방, '.git'));
  fs.symlinkSync(import.meta.dirname, path.join(방, '손님자료'), 'junction');
  await assert.rejects(준비, { exitCode: 2 });
});

test('대기는 보관, 삭제, 이미 편이 있는 의뢰를 제외하고 확인순과 접수순으로 정렬한다', async t => {
  const 집 = 임시집(t);
  const rows = Array.from({ length: 6 }, (_, i) => ({
    번호: 'P-2026-000' + i, 상태: i === 1 ? 'received' : 'confirmed', 받은때: '2026-12-0' + (6 - i), 고객: '비공개',
  }));
  rows[0].단계 = 'archived';
  rows[3].상태 = 'retired';
  fs.mkdirSync(path.join(집, rows[4].번호, '편_20261220'), { recursive: true });
  const r = await main(['대기', '--보관폴더', 집], { 목록: () => rows });
  assert.deepEqual(r.대기.map(x => x.번호), [5, 2, 1].map(i => rows[i].번호));
  assert.ok(!JSON.stringify(r).includes('비공개'));
});

test('자동준비 미리보기는 기존 초안과 편을 빼고 최대 건수만 고르며 쓰지 않는다', async t => {
  const 집 = 임시집(t);
  const rows = Array.from({ length: 14 }, (_, i) => ({ 번호: 'P-2026-' + String(i).padStart(4, '0'), 고객: '비공개' }));
  rows[0].단계 = 'archived';
  rows[13].상태 = 'confirmed';
  const 폴더 = path.join(집, rows[1].번호, '1차안_준비');
  fs.mkdirSync(폴더, { recursive: true });
  fs.writeFileSync(path.join(폴더, '방향2안.json'), '보존');
  fs.mkdirSync(path.join(집, rows[2].번호, '편_20261220'), { recursive: true });
  const 이전 = fs.readdirSync(집, { recursive: true });
  const args = ['자동준비', '--보관폴더', 집, '--json'];
  const deps = { 목록: () => rows, ws: { get: 실패 }, 컷표명령: 실패 };
  const r = await main(args, deps);
  assert.deepEqual(r.targets, [rows[13].번호, rows[3].번호]);
  assert.equal(r.alreadyPreparedSkipped, 2);
  assert.ok(!JSON.stringify(r).includes('비공개'));
  for (const n of [1, 10]) assert.equal((await main([...args, '--미리보기', '--최대', String(n)], deps)).targets.length, n);
  for (const n of ['0', '11', '1.5', 'NaN']) await assert.rejects(main([...args, '--최대', n], deps), /최대/);
  await assert.rejects(main([...args, '--미리보기', '--실행'], deps), /옵션/);
  assert.deepEqual(fs.readdirSync(집, { recursive: true }), 이전);
  assert.equal(fs.readFileSync(path.join(폴더, '방향2안.json'), 'utf8'), '보존');
});

test('자동준비는 실패도 한 건으로 세고 다음 의뢰를 준비하며 재실행 때 기존 방향을 보존한다', async t => {
  const 집 = 임시집(t), 호출 = [];
  const projects = ['A001', 'A002', 'A003'].map(id => ({ id, studio: {
    request: { number: 'P-2026-' + id, status: 'received', answers: { name: '제품' } },
  } }));
  const ws = { fetch: 실패, post: 실패, get(url) {
    if (url === '/api/client-projects') return { projects };
    호출.push(url);
    if (url.endsWith('A001/studio')) throw Error('비공개 응답');
    return { project: projects.find(p => url.endsWith(p.id + '/studio')) };
  } };
  const run = () => main(['자동준비', '--보관폴더', 집, '--실행'], { ws, 컷표명령: 실패 });
  const first = await run();
  assert.equal(first.ok, false);
  assert.deepEqual(first.errors.map(x => x.번호), ['P-2026-A001']);
  assert.ok(!JSON.stringify(first).includes('비공개'));
  assert.deepEqual(first.prepared, [{ 번호: 'P-2026-A002', status: 'waiting_direction_choice' }]);
  assert.deepEqual(호출, ['/api/client-projects/A001/studio', '/api/client-projects/A002/studio']);
  const 방향 = path.join(집, 'P-2026-A002/1차안_준비/방향2안.json');
  assert.ok(읽기(방향).A안);
  fs.writeFileSync(방향, '사람이 고친 방향');
  projects.shift();
  const second = await run();
  assert.equal(second.ok, true);
  assert.equal(second.alreadyPreparedSkipped, 1);
  assert.deepEqual(second.targets, ['P-2026-A003']);
  assert.equal(fs.readFileSync(방향, 'utf8'), '사람이 고친 방향');
  assert.deepEqual((await run()).targets, []);
});

test('자동준비 CLI는 일부 의뢰만 실패해도 종료 코드 1과 실패 번호를 돌려준다', t => {
  const 집 = 임시집(t);
  const 도구 = path.resolve(import.meta.dirname, '../tools/PULSE1차안자동화.mjs');
  const mock = `
    const projects = ['A001', 'A002'].map(id => ({
      id, studio: { request: { number: 'P-2026-' + id, status: 'received', answers: {} } },
    }));
    globalThis.fetch = async (url, init) => {
      if (init.method && init.method !== 'GET') throw Error('unexpected write');
      const route = new URL(url).pathname;
      if (route === '/api/me') return Response.json({ csrfToken: 'test' });
      if (route === '/api/client-projects') return Response.json({ projects });
      if (route.endsWith('A002/studio')) return Response.json({ project: projects[1] });
      return Response.json({ error: 'private' }, { status: 403 });
    };`;
  const r = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(mock),
    도구, '자동준비', '--실행', '--최대', '2', '--보관폴더', 집, '--json'], { ...실행옵션,
    env: { ...process.env, SYNK_PULSE_COMPANY_ORIGIN: 'http://127.0.0.1:1', SYNK_WORKSPACE_SESSION: 'test' } });
  assert.equal(r.status, 1, r.stderr);
  const result = JSON.parse(r.stdout);
  assert.deepEqual(result.errors.map(x => x.번호), ['P-2026-A001']);
  assert.deepEqual(result.prepared.map(x => x.번호), ['P-2026-A002']);
  assert.doesNotMatch(r.stdout + r.stderr, /private/);
});

test('PULSE 예약은 매시간 두 건만 자동준비하며 운영 사본 없이 설치와 제거를 미리 본다', () => {
  const file = path.resolve(import.meta.dirname, '../tools/PULSE1차안_예약설치.ps1');
  const source = fs.readFileSync(file, 'utf8');
  assert.match(source, /\[synk-managed: pulse-first-draft v1\]/);
  assert.match(source, /-Once -At \(Get-Date\).AddMinutes\(2\) -RepetitionInterval \(New-TimeSpan -Hours 1\)/);
  assert.match(source, /Resolve-SynkHiddenRunAction -RepoRoot \$ops .* -LimitSeconds 1200/);
  if (process.platform !== 'win32') return;
  for (const remove of [false, true]) {
    const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file,
      ...(remove ? ['-Remove'] : []), '-DryRun'], { ...실행옵션, windowsHide: true, env: { ...process.env, LOCALAPPDATA: '' } });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.startsWith(remove ? '제거 ' : '설치 '));
    assert.match(r.stdout, /SYNK PULSE 1차안 자동준비 .*매시간.*PULSE1차안자동화\.mjs 자동준비 --실행 --최대 2 --json/);
  }
});

test('실제 받기 export로 자료를 받고 방향을 고른 뒤에만 편을 만든다', async t => {
  const 집 = 임시집(t), 호출 = [];
  const request = { number: 번호, status: 'confirmed', directionProposal: { status: 'sent' },
    answers: { name: '전자책', audience: '직장인', kind: 'living', email: 'private@example.invalid' } };
  const project = { id: 'test', studio: { request, assets: [{ id: '12345678', fileName: '앞.png' }] } };
  const ws = { get: url => url === '/api/client-projects' ? { projects: [project] } : { project },
    base: 'https://example.invalid', headers: () => ({}), fetch: () => new Response('synthetic') };
  const deps = { ws, 컷표명령: (...args) => 호출.push(args) };
  const args = ['준비', 번호, '--보관폴더', 집];
  await assert.rejects(main(['준비', '../', '--보관폴더', 집], deps), /번호/);
  await assert.rejects(main([...args, '--실행', '--미리보기'], deps), /옵션/);
  await main(args, { ws: { get: 실패 } });
  assert.deepEqual(fs.readdirSync(집), []);
  const r = await main([...args, '--실행'], deps);
  assert.equal(r.status, 'waiting_direction_choice');
  assert.equal(호출.length, 0);
  assert.equal(fs.readFileSync(path.join(집, 번호, '손님자료/12345678_앞.png'), 'utf8'), 'synthetic');
  assert.equal(fs.readdirSync(r.폴더).length, 3);
  const 방향 = 읽기(path.join(r.폴더, '방향2안.json'));
  assert.ok(방향.종이책소품금지);
  for (const 안 of [방향.A안, 방향.B안]) {
    assert.ok(안.콘셉트 && 안.타겟 && 안.첫2초훅);
    assert.equal(안.컷.length, 6);
  }
  assert.ok(!JSON.stringify(방향).includes('private@'));
  assert.ok(읽기(path.join(r.폴더, '원고청취점검.json')).화면없이);
  const 파일 = path.join(r.폴더, '컷표초안.json');
  assert.equal(읽기(파일).detail.length, 6);
  fs.writeFileSync(파일, '{"편집":true}');
  request.directionProposal.status = 'chosen';
  await main([...args, '--실행'], deps);
  assert.deepEqual(호출, [[['만들기', 번호, '--실행'], 집]]);
  assert.ok(읽기(파일).편집);
});

test('보관된 의뢰와 경로를 포함한 자료 번호는 내려받기 전에 막는다', async t => {
  const 집 = 임시집(t);
  const project = { stage: 'archived', id: 'test', studio: { request: { number: 번호, answers: {} }, assets: [] } };
  const ws = { get: url => url === '/api/client-projects' ? { projects: [project] } : { project }, fetch: 실패 };
  const 받기 = () => main(['준비', 번호, '--실행', '--보관폴더', 집], { ws });
  await assert.rejects(받기, /보관/);
  project.stage = 'planning';
  project.studio.assets.push({ id: '../../x', fileName: 'x.png' });
  await assert.rejects(받기, { exitCode: 2 });
  assert.deepEqual(fs.readdirSync(집), []);
});

function 장면(t) {
  const 집 = 임시집(t), 편 = path.join(집, 번호, '편_20261220');
  fs.mkdirSync(path.join(편, '정지'), { recursive: true });
  const detail = Array.from({ length: 6 }, (_, i) => {
    const cut = 'C' + (i + 1), 시작그림 = '정지/' + cut + '.png';
    fs.writeFileSync(path.join(편, 시작그림), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
    return { cut, 시작그림, dur: 2.5, line: cut, 손님글: cut };
  });
  const 표 = { 의뢰: { 번호, 답: { 제품: '전자책', 종류: '생활용품' } }, detail };
  const 저장 = () => fs.writeFileSync(path.join(편, '컷표.json'), JSON.stringify(표));
  저장();
  return { 편, 집, 표, 저장, detail };
}

test('전수 검사에서 누락, 빈 파일, 확장자, 용량, 시간 오류가 있으면 올리지 않는다', async t => {
  const { 편, detail, 저장 } = 장면(t);
  const args = ['조립', 편, '--실행'];
  const deps = { 컷표명령: 실패 };
  detail[0].dur = 10;
  저장();
  await assert.rejects(main(args, deps), /14초/);
  fs.unlinkSync(path.join(편, detail[0].시작그림));
  fs.truncateSync(path.join(편, detail[1].시작그림));
  fs.truncateSync(path.join(편, detail[2].시작그림), 101 << 20);
  detail[3].시작그림 = '컷표.json';
  저장();
  const r = await main(args, deps);
  assert.equal(r.오류.length, 4);
  assert.match(r.경고.join(' '), /단색/);
  assert.ok(!fs.existsSync(path.join(편, '가편집_계획.json')));
  detail[4].시작그림 = '../위험.png';
  저장();
  await assert.rejects(main(args, deps), { exitCode: 2 });
});

test('미리보기는 쓰지 않고 소리 없음과 건너뜀은 계획과 앱 장면만 처리한다', async t => {
  const { 편, 집, detail, 저장 } = 장면(t);
  const 호출 = [], deps = { 컷표명령: (...args) => 호출.push(args) };
  const args = ['조립', 편];
  await main(args, deps);
  assert.deepEqual(호출[0], [['올리기', 편, '--그림'], 집]);
  const 계획 = path.join(편, '가편집_계획.json');
  assert.ok(!fs.existsSync(계획));
  delete detail[0].시작그림;
  detail[1].단색합성대상 = '태블릿';
  detail[1].이미지 = '다른.png';
  fs.renameSync(path.join(편, detail[1].시작그림), path.join(편, '다른.png'));
  delete detail[1].시작그림;
  저장();
  const r = await main([...args, '--실행'], deps);
  assert.equal(r.가편집, false);
  assert.equal(읽기(계획).총초, 15);
  assert.equal(읽기(path.join(편, '컷표.json')).detail[1].시작그림, '정지/다른.png');
  fs.writeFileSync(path.join(편, '소리.wav'), 'synthetic');
  const 건너뜀 = await main([...args, '--실행', '--가편집건너뜀'], deps);
  assert.deepEqual(건너뜀.경고, []);
  assert.equal(건너뜀.가편집, false);
  assert.deepEqual(호출[2], [['올리기', 편, '--그림', '--실행'], 집]);
});

test('실제 FFmpeg로 6장과 짧은 음성을 15초로 이어 붙인다', async t => {
  if (['ffmpeg', 'ffprobe'].some(x => spawnSync(x, ['-version'], 실행옵션).error?.code === 'ENOENT')) return t.skip('FFmpeg 미설치');
  const { 편 } = 장면(t);
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=1', path.join(편, '음성.wav')], 실행옵션);
  const r = await main(['조립', 편, '--실행'], { 컷표명령: () => '확인' });
  assert.ok(r.가편집);
  const 정보 = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', path.join(편, '가편집_15s.mp4')], 실행옵션));
  assert.deepEqual(정보.streams.map(x => x.codec_type), ['video', 'audio']);
  for (const stream of 정보.streams) assert.ok(Math.abs(Number(stream.duration) - 15) < 0.05);
});
