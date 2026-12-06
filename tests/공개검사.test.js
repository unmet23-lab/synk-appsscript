'use strict';
// 공개 검사(tools/공개검사.js)의 미발표 공모작 규칙 시험.
// 기존 규칙(주민번호 · 휴대폰 · 개인 메일 · 명세서 · 명단 · 대외비)의 시험은 tests/내커밋.test.js · tests/바로올리기_관문.test.js에 그대로 있다.
// 이 PC의 실제 목록(%LOCALAPPDATA%\synk\private-contests.json)을 읽지 않는다. 목록은 늘 옵션(미발표목록글 · 미발표목록파일)이나
// 임시 파일로 준다. 시험 작품명은 지어낸 말이다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 공개검사 = require('../tools/공개검사.js');
const 도구경로 = path.join(__dirname, '..', 'tools', '공개검사.js');

const 작품명 = '은하수정원사';
const 슬로건 = 'Moonlit Garden Keeper';
const 목록 = (contests) => JSON.stringify({ version: 1, contests });
const 기본목록 = () => 목록([
  { id: 'contest-2026-a', status: 'unannounced', terms: [작품명, 슬로건, 'x', '  '], allowPaths: ['docs/마케팅/허용예외/**'] },
  { id: 'contest-2025-old', status: 'announced', terms: ['발표끝난작품'] },
  { id: 'contest-2025-pub', status: 'published', terms: ['게시끝난작품'] },
]);

function 임시폴더(t, 이름) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `public-check-${이름}-`));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}

/** 공개 검사가 켜지는(tools/공개검사_허용.json이 있는) 임시 저장소. 바탕 커밋 하나를 둔다. */
function 새저장소(t) {
  const 곳 = 임시폴더(t, 'repo');
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(곳, '.no-global') };
  for (const k of Object.keys(env)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR)$/i.test(k)) delete env[k];
  const git = (...args) => {
    const r = spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'user.name=시험', '-c', 'user.email=test@example.com', ...args], { cwd: 곳, env, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const 쓰기 = (상대, 글) => {
    const p = path.join(곳, ...상대.split('/'));
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, 글);
  };
  git('init', '-q', '-b', 'master');
  쓰기('tools/공개검사_허용.json', `${JSON.stringify({ 판: 1, 설명: '시험', 허용: [] }, null, 2)}\n`);
  쓰기('docs/a.md', '# a\n');
  git('add', '-A');
  git('commit', '-q', '-m', '바탕');
  const 바탕 = git('rev-parse', 'HEAD');
  const 커밋 = (파일들, 메시지 = '변경') => {
    for (const [상대, 글] of Object.entries(파일들)) 쓰기(상대, 글);
    git('add', '-A');
    git('commit', '-q', '-m', 메시지);
    return git('rev-parse', 'HEAD');
  };
  return { 곳, git, 쓰기, 바탕, 커밋, env };
}

const 검사 = (저장, 머리, 덧 = {}) => 공개검사.범위검사({ 저장소: 저장.곳, 바탕: 저장.바탕, 머리, 공개판: 저장.바탕, env: 저장.env, ...덧 });
const 표시글 = (r) => JSON.stringify(r) + r.걸림.map(공개검사.걸림글).join('\n') + (공개검사.요약글(r) || '');

test('미발표 공모작: 목록 파일이 없으면(ENOENT) 이 규칙은 꺼지고 결과는 예전과 같다', async (t) => {
  const 저장 = 새저장소(t);
  const 머리 = 저장.커밋({ 'docs/a.md': `# a\n- ${작품명} 소개 초안\n` }, `${작품명} 초안`);
  const 없는 = path.join(임시폴더(t, 'none'), 'private-contests.json');
  const r = await 검사(저장, 머리, { 미발표목록파일: 없는 });
  assert.equal(r.켜짐, true);
  assert.deepEqual(r.걸림, []);
  assert.equal(r.미발표, undefined, '목록이 없으면 결과에 미발표 칸도 없다');
  assert.deepEqual(Object.keys(r).sort(), ['걸림', '공개판', '정책', '켜짐', '허용', '훑은'].sort());
  // 환경 변수로 준 없는 경로도 같다
  const 전 = process.env.SYNK_PRIVATE_CONTESTS_FILE;
  process.env.SYNK_PRIVATE_CONTESTS_FILE = 없는;
  t.after(() => { if (전 === undefined) delete process.env.SYNK_PRIVATE_CONTESTS_FILE; else process.env.SYNK_PRIVATE_CONTESTS_FILE = 전; });
  const r2 = await 검사(저장, 머리);
  assert.deepEqual(r2.걸림, []);
});

test('미발표 공모작: 기본 경로는 SYNK_PRIVATE_CONTESTS_FILE → Windows LOCALAPPDATA → ~/.local/share 차례다', () => {
  const 기본 = 공개검사.미발표목록경로기본;
  assert.equal(기본({ SYNK_PRIVATE_CONTESTS_FILE: path.join(os.tmpdir(), 'x.json') }, 'linux'), path.join(os.tmpdir(), 'x.json'));
  assert.equal(기본({ SYNK_PRIVATE_CONTESTS_FILE: '  ', LOCALAPPDATA: path.join(os.tmpdir(), 'LAD') }, 'win32'), path.join(os.tmpdir(), 'LAD', 'synk', 'private-contests.json'));
  assert.equal(기본({ LOCALAPPDATA: path.join(os.tmpdir(), 'LAD') }, 'win32'), path.join(os.tmpdir(), 'LAD', 'synk', 'private-contests.json'));
  assert.equal(기본({}, 'linux'), path.join(os.homedir(), '.local', 'share', 'synk', 'private-contests.json'));
});

test('미발표 공모작: 더한 줄의 작품명을 막고, 걸림 · 결과 · 콘솔 어디에도 작품명 원문을 싣지 않는다', async (t) => {
  const 저장 = 새저장소(t);
  const 머리 = 저장.커밋({
    'docs/a.md': `# a\n- 이번 출품작 「${작품명}」 기획\n- 띄어 쓴 꼴 은하수 정원사도 잡는다\n- 영문 슬로건 moonlit   garden keeper\n`,
    'docs/b.md': '[대외비] 은하수정원사 메모\n', // 공개허용 — 공개검사 비공개표시 가림 단위 시험 입력
  });
  const r = await 검사(저장, 머리, { 미발표목록글: 기본목록() });
  const 미발표 = r.걸림.filter((x) => x.규칙 === '미발표공모작');
  assert.deepEqual(미발표.map((x) => `${x.경로}:${x.줄}`), ['docs/a.md:2', 'docs/a.md:3', 'docs/a.md:4', 'docs/b.md:1']);
  assert.equal(미발표[0].값, 'contest-2026-a(길이6자 · 은…)');
  assert.equal(미발표[2].값, 'contest-2026-a(길이21자 · M…)');
  assert.equal(미발표[0].설명, '발표 전 공모작 이름·키워드');
  // 다른 규칙(비공개표시)의 값에 섞인 작품명도 가린다
  const 표시 = r.걸림.find((x) => x.규칙 === '비공개표시');
  assert.ok(표시, JSON.stringify(r.걸림));
  assert.match(표시.값, /contest-2026-a\(길이6자 · 은…\)/);
  assert.deepEqual(r.미발표, { 출처: '주어진 목록', 항목: 1, 발표됨: 2, 버린낱말: 2 });
  const 글 = 표시글(r);
  for (const 원문 of [작품명, '은하수 정원사', 슬로건, 슬로건.toLowerCase(), 'moonlit']) assert.ok(!글.toLowerCase().includes(원문.toLowerCase()), `원문 노출: ${원문}`);

  // 명령줄도 같다(파일로 준 목록, 종료 코드 1, 표준 출력 · 오류에 원문 없음)
  const 목록파일 = path.join(임시폴더(t, 'list'), 'private-contests.json');
  fs.writeFileSync(목록파일, 기본목록());
  for (const 덧 of [[], ['--json']]) {
    const c = spawnSync(process.execPath, [도구경로, '--저장소', 저장.곳, '--바탕', 저장.바탕, '--머리', 머리, '--공개판', 저장.바탕, '--미발표목록', 목록파일, ...덧], { encoding: 'utf8', env: 저장.env });
    assert.equal(c.status, 1, c.stderr);
    assert.match(c.stdout, /contest-2026-a\(길이6자 · 은…\)/);
    const 출력 = `${c.stdout}\n${c.stderr}`.toLowerCase();
    for (const 원문 of [작품명, 슬로건.toLowerCase(), 'moonlit']) assert.ok(!출력.includes(원문.toLowerCase()), `콘솔에 원문 노출: ${원문}`);
  }
});

test('미발표 공모작: 커밋 메시지와 파일 경로에 든 작품명도 막고, 경로 표시도 가린다', async (t) => {
  const 저장 = 새저장소(t);
  const 머리 = 저장.커밋({ [`docs/${작품명}/개요.md`]: '# 개요\n' }, `feat: ${작품명} 출품 준비`);
  const r = await 검사(저장, 머리, { 미발표목록글: 기본목록() });
  const 미발표 = r.걸림.filter((x) => x.규칙 === '미발표공모작');
  assert.equal(미발표.length, 2, JSON.stringify(r.걸림));
  assert.ok(미발표.some((x) => /^커밋 메시지 [0-9a-f]{9}$/.test(x.경로) && x.줄 === 1));
  assert.ok(미발표.some((x) => x.경로 === 'docs/contest-2026-a(길이6자 · 은…)/개요.md' && x.줄 === null));
  assert.ok(!표시글(r).includes(작품명));
  // 도구가 넘기는 커밋 메시지(메시지들)도 본다 — allowPaths는 메시지에 쓰지 않는다
  const 저장2 = 새저장소(t);
  const 머리2 = 저장2.커밋({ 'docs/마케팅/허용예외/a.md': '# 허용\n' });
  const r2 = await 검사(저장2, 머리2, { 미발표목록글: 기본목록(), 범위메시지: false, 메시지들: [`메모 — ${슬로건.toUpperCase()}`] });
  assert.deepEqual(r2.걸림.map((x) => `${x.경로}:${x.줄}:${x.규칙}`), ['커밋 메시지:1:미발표공모작']);
  assert.ok(!표시글(r2).toLowerCase().includes('moonlit'));
});

test('미발표 공모작: status가 announced · published인 항목은 대조하지 않는다', async (t) => {
  const 저장 = 새저장소(t);
  const 머리 = 저장.커밋({ 'docs/a.md': '# a\n- 발표끝난작품 후기\n- 게시끝난작품 링크\n' }, '발표끝난작품 후기');
  const r = await 검사(저장, 머리, { 미발표목록글: 기본목록() });
  assert.deepEqual(r.걸림, []);
  // status가 없거나 draft면 미발표로 본다
  const r2 = await 검사(저장, 머리, { 미발표목록글: 목록([{ id: 'd1', status: 'draft', terms: ['발표끝난작품'] }, { id: 'd2', terms: ['게시끝난작품'] }]) });
  assert.deepEqual(r2.걸림.map((x) => x.값).sort(), ['d1(길이6자 · 발…)', 'd1(길이6자 · 발…)', 'd2(길이6자 · 게…)'].sort());
});

test('미발표 공모작: allowPaths glob에 맞는 경로만 지나가고 다른 경로는 막는다 · 줄 표식과 허용 목록도 따른다', async (t) => {
  const 저장 = 새저장소(t);
  const 머리 = 저장.커밋({
    'docs/마케팅/허용예외/출품/소개.md': `# ${작품명}\n`,
    'docs/마케팅/허용예외.md': `# ${작품명}\n`,
    'docs/마케팅/다른곳/소개.md': `# ${작품명}\n`,
    'docs/표식.md': `# ${작품명} 공개허용 — 발표 뒤 공개(시험)\n`,
  });
  const r = await 검사(저장, 머리, { 미발표목록글: 기본목록() });
  assert.deepEqual(r.걸림.map((x) => `${x.경로}:${x.줄}`).sort(), ['docs/마케팅/다른곳/소개.md:1', 'docs/마케팅/허용예외.md:1']);
  assert.equal(r.허용.표식, 1);
  assert.ok(r.허용.목록 >= 1);
  // 허용 목록(tools/공개검사_허용.json)의 규칙 이름으로도 풀 수 있다
  const 정책글 = JSON.stringify({ 판: 1, 허용: [{ 경로: 'docs/마케팅/다른곳/**', 규칙: ['미발표공모작'], 까닭: '시험용 허용 경로' }] });
  const r2 = await 검사(저장, 머리, { 미발표목록글: 기본목록(), 정책글 });
  assert.deepEqual(r2.걸림.map((x) => x.경로), ['docs/마케팅/허용예외.md']);
});

test('미발표 공모작: 짧은 ASCII 낱말은 낱말 경계로만, 대소문자 · 띄어쓰기 차이는 같게 본다', () => {
  const T = 공개검사._시험;
  const L = T.미발표목록풀기(목록([{ id: 'k', terms: ['ZQ', 'Blue Moon', '별빛 정원'] }]), '시험');
  const 걸림 = (글) => T.미발표찾기(L, 글).length > 0;
  assert.equal(걸림('ZQX 코드와 aZQ'), false);
  assert.equal(걸림('작품 zq 공개'), true);
  assert.equal(걸림('bluemoon 시안'), true);
  assert.equal(걸림('BLUE   MOON 시안'), true);
  assert.equal(걸림('별빛정원 시안'), true);
  assert.equal(걸림('별빛 공원'), false);
  assert.equal(T.낱말정규식('a.b*(c)').test('A.B*(C)'), true);
  assert.equal(T.낱말정규식('a.b').test('axb'), false);
});

test('미발표 공모작: 파일이 있는데 깨진 JSON · 틀린 꼴 · 읽기 실패면 검사 전체가 오류로 멈춘다(fail-closed)', async (t) => {
  const 저장 = 새저장소(t);
  const 머리 = 저장.커밋({ 'docs/a.md': '# a\n- 아무 줄\n' });
  const 틀린 = [
    ['{ version: 1,', /JSON으로 풀리지 않는다/],
    ['[]', /맨 위가 객체가 아니다/],
    [JSON.stringify({ version: 2, contests: [] }), /version은 1/],
    [JSON.stringify({ version: 1, contests: {} }), /contests가 배열이 아니다/],
    [목록([{ id: 'a', terms: '은하수' }]), /terms는 글 배열/],
    [목록([{ id: 'a', terms: ['좋은말', 3] }]), /terms는 글 배열/],
    [목록([{ terms: ['좋은말'] }]), /id는 빈 글이 아닌 글/],
    [목록([{ id: 'a', terms: ['좋은말'] }, { id: 'a', terms: ['다른말'] }]), /겹친다/],
    [목록([{ id: 'a', status: 1, terms: ['좋은말'] }]), /status는 글/],
    [목록([{ id: 'a', terms: ['좋은말'], allowPaths: 'docs/**' }]), /allowPaths/],
    [목록(['문자열']), /객체가 아니다/],
  ];
  for (const [글, 말] of 틀린) {
    await assert.rejects(검사(저장, 머리, { 미발표목록글: 글 }), (e) => 말.test(e.message) && /공개 검사가 통과하지 않는다/.test(e.message), 글);
  }
  // 파일로 준 깨진 목록 · 파일 대신 폴더(읽기 실패)
  const 폴더 = 임시폴더(t, 'bad');
  const 깨진 = path.join(폴더, 'private-contests.json');
  fs.writeFileSync(깨진, '{ "version": 1, "contests": [ ');
  await assert.rejects(검사(저장, 머리, { 미발표목록파일: 깨진 }), /JSON으로 풀리지 않는다/);
  const 폴더목록 = path.join(폴더, 'dir.json');
  fs.mkdirSync(폴더목록);
  await assert.rejects(검사(저장, 머리, { 미발표목록파일: 폴더목록 }), /있는데 읽지 못했다/);
  // 명령줄은 종료 코드 2로 멈춘다
  const c = spawnSync(process.execPath, [도구경로, '--저장소', 저장.곳, '--바탕', 저장.바탕, '--머리', 머리, '--미발표목록', 깨진], { encoding: 'utf8', env: 저장.env });
  assert.equal(c.status, 2, c.stdout);
  assert.match(c.stderr, /\[실패\] 미발표 공모작 목록/);
  // 한 글자 · 빈 낱말은 꼴 오류가 아니라 버리고 센다
  const L = 공개검사._시험.미발표목록풀기(목록([{ id: 'a', terms: ['가', ' ', '좋은말'] }]), '시험');
  assert.equal(L.경고, 2);
  assert.equal(L.항목[0].낱말.length, 1);
});

test('미발표 공모작: 공개 검사가 꺼진 저장소(정책 파일 없음)에서는 목록을 읽지 않는다', async (t) => {
  const 곳 = 임시폴더(t, 'off');
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(곳, '.no-global') };
  for (const k of Object.keys(env)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR)$/i.test(k)) delete env[k];
  const git = (...a) => spawnSync('git', ['-c', 'user.name=시험', '-c', 'user.email=test@example.com', ...a], { cwd: 곳, env, encoding: 'utf8' }).stdout.trim();
  git('init', '-q');
  fs.writeFileSync(path.join(곳, 'a.md'), '# a\n');
  git('add', '-A'); git('commit', '-q', '-m', 'a');
  const 바탕 = git('rev-parse', 'HEAD');
  const r = await 공개검사.범위검사({ 저장소: 곳, 바탕, 머리: 바탕, env, 미발표목록글: '깨진' });
  assert.deepEqual(r, { 켜짐: false });
});

test('미발표 공모작: 여러 커밋 범위에서 중간 커밋이 더했다가 뒤 커밋이 지운 작품명도 막고 원문은 가린다', async (t) => {
  const 저장 = 새저장소(t);
  const A = 저장.커밋({ 'docs/a.md': `# a\n- 출품작 ${작품명} 초안\n`, [`docs/${작품명}.md`]: '# 메모\n' }, '초안');
  const B = 저장.커밋({ 'docs/a.md': '# a\n- 출품작 초안\n' }, '정리');
  fs.rmSync(path.join(저장.곳, 'docs', `${작품명}.md`));
  const C = 저장.커밋({}, '파일 정리');
  // 끝점 diff에는 이름이 없다 — 그래도 A의 줄과 A가 더한 파일 경로가 걸린다
  const r = await 검사(저장, C, { 미발표목록글: 기본목록() });
  const 미발표 = r.걸림.filter((x) => x.규칙 === '미발표공모작');
  const 짧은A = A.slice(0, 9);
  assert.deepEqual(미발표.map((x) => `${x.경로}:${x.줄}`).sort(), [
    `docs/a.md (커밋 ${짧은A}):2`, `docs/contest-2026-a(길이6자 · 은…).md (커밋 ${짧은A}):null`,
  ].sort(), JSON.stringify(r.걸림));
  assert.ok(!표시글(r).includes(작품명));
  // 끝점에도 남은 이름은 한 번만 보고한다(커밋마다 훑기에서 겹쳐 세지 않는다)
  const D = 저장.커밋({ 'docs/b.md': `${작품명}\n` }, '다시');
  const E = 저장.커밋({ 'docs/c.md': '# c\n' }, '덧');
  const r2 = await 검사(저장, E, { 미발표목록글: 기본목록() });
  const b줄 = r2.걸림.filter((x) => x.규칙 === '미발표공모작' && x.경로.startsWith('docs/b.md'));
  assert.deepEqual(b줄.map((x) => `${x.경로}:${x.줄}`), ['docs/b.md:1']);
  // 커밋 하나 범위 · 범위메시지 false는 예전처럼 끝점만 본다
  const r3 = await 검사({ ...저장, 바탕: B }, C, { 미발표목록글: 기본목록() });
  assert.deepEqual(r3.걸림, []);
  const r4 = await 검사(저장, C, { 미발표목록글: 기본목록(), 범위메시지: false });
  assert.deepEqual(r4.걸림, []);
  void D;
});

test('미발표 공모작: id가 작품명과 같아도 걸림 · 경로 · 콘솔 어디에도 원문이 없고 이중 치환도 없다', async (t) => {
  const 저장 = 새저장소(t);
  const 머리 = 저장.커밋({ [`docs/${작품명}/a.md`]: `[대외비] ${작품명} 그리고 ${슬로건}\n` }, '메모'); // 공개허용 — 공개검사 비공개표시 가림 단위 시험 입력
  const 목록글 = 목록([{ id: 작품명, terms: [작품명] }, { id: 'contest-b', terms: [슬로건, '정원사'] }]);
  const r = await 검사(저장, 머리, { 미발표목록글: 목록글 });
  const 글 = 표시글(r);
  for (const 원문 of [작품명, '정원사', 슬로건.toLowerCase()]) assert.ok(!글.toLowerCase().includes(원문.toLowerCase()), `원문 노출: ${원문}\n${글}`);
  const 미발표 = r.걸림.filter((x) => x.규칙 === '미발표공모작');
  assert.ok(미발표.some((x) => x.값 === 'contest#1(길이6자)'), JSON.stringify(미발표));
  for (const x of r.걸림) assert.ok(!/\(길이\d+자[^)]*\([^)]*길이/.test(`${x.경로} ${x.값}`), `이중 치환: ${x.경로} ${x.값}`);
  const T = 공개검사._시험;
  const L = T.미발표목록풀기(목록글, '시험');
  assert.equal(L.항목[0].표시id, 'contest#1');
  assert.equal(L.항목[1].표시id, 'contest-b');
  assert.equal(T.미발표가리기(L, `${작품명}`), 'contest#1(길이6자)');
  // 명령줄 출력에도 없다
  const 목록파일 = path.join(임시폴더(t, 'idlist'), 'private-contests.json');
  fs.writeFileSync(목록파일, 목록글);
  for (const 덧 of [[], ['--json']]) {
    const c = spawnSync(process.execPath, [도구경로, '--저장소', 저장.곳, '--바탕', 저장.바탕, '--머리', 머리, '--공개판', 저장.바탕, '--미발표목록', 목록파일, ...덧], { encoding: 'utf8', env: 저장.env });
    assert.equal(c.status, 1, c.stderr);
    assert.ok(!`${c.stdout}${c.stderr}`.includes(작품명) && !`${c.stdout}${c.stderr}`.includes('정원사'));
  }
  // 꼴이 틀린 목록의 오류에도 id 원문을 싣지 않는다
  await assert.rejects(검사(저장, 머리, { 미발표목록글: 목록([{ id: 작품명, terms: '틀림' }]) }), (e) => !e.message.includes(작품명));
});

test('미발표 공모작: 「공개허용」은 인용 밖에서 구분자와 까닭이 붙은 명시 표식일 때만 허용한다', async (t) => {
  const 저장 = 새저장소(t);
  const 줄들 = {
    'docs/1.md': `${작품명} — 공개허용 표시를 쓰지 마세요\n`,
    'docs/2.md': `${작품명} 「공개허용」 설명\n`,
    'docs/3.md': `${작품명} "공개허용: 승인됨" 이라고 쓰면 된다\n`,
    'docs/4.md': `${작품명} 공개허용 —\n`,
    'docs/5.md': `이 줄은 공개허용 표시 없이 올리면 안 된다 ${작품명}\n`,
    'docs/ok1.md': `${작품명} 공개허용 — 발표 뒤 공개\n`,
    'docs/ok2.md': `${작품명} 공개허용: 승인됨\n`,
    'docs/ok3.md': `${작품명} 공개허용(발표 완료)\n`,
  };
  const 머리 = 저장.커밋(줄들, '표식 시험');
  const r = await 검사(저장, 머리, { 미발표목록글: 기본목록() });
  assert.deepEqual(r.걸림.filter((x) => x.규칙 === '미발표공모작').map((x) => x.경로).sort(), ['docs/1.md', 'docs/2.md', 'docs/3.md', 'docs/4.md', 'docs/5.md']);
  assert.equal(r.허용.표식, 3);
  const 표식 = 공개검사._시험.미발표표식;
  assert.equal(표식('공개허용 — 발표 뒤 공개(시험)'), true);
  assert.equal(표식('`공개허용` 설명'), false);
  assert.equal(표식("'공개허용' 설명"), false);
});

test('미발표 공모작: 알파벳 낱말은 띄어쓰기 유무를 양쪽으로 같게 보고 숫자가 붙은 자리도 잡는다', () => {
  const T = 공개검사._시험;
  const L = T.미발표목록풀기(목록([{ id: 'k', terms: ['BlueMoon', '별빛정원'] }]), '시험');
  const 걸린id = (글) => T.미발표찾기(L, 글).map((x) => x.항목.id).join(',');
  assert.equal(걸린id('Blue Moon 시안'), 'k');
  assert.equal(걸린id('BLUE   MOON 시안'), 'k');
  assert.equal(걸린id('bluemoon 시안'), 'k');
  assert.equal(걸린id('별빛 정원 시안'), 'k');
  assert.equal(걸린id('docs/BlueMoon2026.md'), 'k');
  assert.equal(걸린id('Blue Moon Project 기획'), 'k');
  assert.equal(걸린id('SuperBlueMoon 기획'), '', '알파벳이 붙은 자리는 다른 낱말로 본다');
  assert.equal(걸린id('Honeymoon 여행 · Moonlight 노래'), '');
  // id에 숫자가 붙어도 낱말에 걸리므로 원문 대신 순번 표시를 쓴다
  const N = T.미발표목록풀기(목록([{ id: 'BlueMoon2026', terms: ['BlueMoon'] }]), '시험');
  assert.equal(N.항목[0].가린id, true);
  assert.equal(N.항목[0].표시id, 'contest#1');
  assert.ok(!T.미발표가리기(N, 'docs/BlueMoon2026.md').includes('BlueMoon'));
});

test('미발표 공모작: 세 자 이하 ASCII 낱말은 띄어쓰기를 대칭으로 보고 앞뒤 영숫자 경계를 건다', () => {
  const T = 공개검사._시험;
  for (const 낱말 of ['ZQ', 'Z Q']) {
    const L = T.미발표목록풀기(목록([{ id: 'z', terms: [낱말] }]), '시험');
    const 걸리나 = (글) => T.미발표찾기(L, 글).length > 0;
    assert.equal(걸리나('ZQ 시안'), true, 낱말);
    assert.equal(걸리나('Z Q 시안'), true, 낱말);
    assert.equal(걸리나('zq'), true, 낱말);
    assert.equal(걸리나('(ZQ)'), true, 낱말);
    assert.equal(걸리나('ZQX 시안'), false, 낱말);
    assert.equal(걸리나('aZQ 시안'), false, 낱말);
  }
});

test('미발표 공모작(r3 GA2 · GA9): 알파벳만인 낱말은 길이와 상관없이 알파벳 경계만 걸고 숫자는 경계로 본다', () => {
  const T = 공개검사._시험;
  const 걸리나 = (낱말, 글) => T.미발표찾기(T.미발표목록풀기(목록([{ id: 'k', terms: [낱말] }]), '시험'), 글).length > 0;
  // Moon: 다른 영어 낱말 속에서는 오탐이 없고, 낱말 자체와 숫자가 붙은 파일 이름은 막는다
  assert.equal(걸리나('Moon', 'Honeymoon 여행'), false);
  assert.equal(걸리나('Moon', 'Moonlight 노래'), false);
  assert.equal(걸리나('Moon', 'Moon 시안'), true);
  assert.equal(걸리나('Moon', 'docs/Moon2026.md'), true);
  // ZQ: 알파벳이 붙으면 통과, 띄어쓰기 · 숫자 접미사는 막는다
  assert.equal(걸리나('ZQ', 'ZQX 시안'), false);
  assert.equal(걸리나('ZQ', 'aZQ 시안'), false);
  assert.equal(걸리나('ZQ', 'ZQ'), true);
  assert.equal(걸리나('ZQ', 'Z Q 시안'), true);
  assert.equal(걸리나('ZQ', 'docs/ZQ2026.md'), true);
  // BlueMoon
  for (const 글 of ['Blue Moon', 'bluemoon', 'docs/BlueMoon2026.md', 'Blue Moon Project']) assert.equal(걸리나('BlueMoon', 글), true, 글);
  assert.equal(걸리나('BlueMoon', 'SuperBlueMoon'), false);
  // 숫자가 섞인 짧은 낱말은 영숫자 경계, 한글은 경계 없음
  assert.equal(걸리나('A1', 'A1 시안'), true);
  assert.equal(걸리나('A1', 'A12 시안'), false);
  assert.equal(걸리나('별빛정원', '별빛정원사'), true);
});

test('미발표 공모작(r3 GA11): id에 낱말이 경계 없이 들어 있기만 해도 원문 id를 가린다', async (t) => {
  const T = 공개검사._시험;
  const Z = T.미발표목록풀기(목록([{ id: 'ZQ2026', terms: ['ZQ'] }]), '시험');
  assert.equal(Z.항목[0].가린id, true);
  assert.equal(Z.항목[0].표시id, 'contest#1');
  const M = T.미발표목록풀기(목록([{ id: 'Honeymoon', terms: ['Moon'] }]), '시험');
  assert.equal(M.항목[0].가린id, true);
  assert.equal(M.항목[0].표시id, 'contest#1');
  // 실제 검사 · 명령줄 출력 어디에도 ZQ · ZQ2026이 나오지 않는다
  const 저장 = 새저장소(t);
  const 머리 = 저장.커밋({ 'docs/b.md': '# b\n- ZQ 시안 메모\n' }, '메모');
  const 목록글 = 목록([{ id: 'ZQ2026', terms: ['ZQ'] }]);
  const r = await 검사(저장, 머리, { 미발표목록글: 목록글 });
  const 미발표 = r.걸림.filter((x) => x.규칙 === '미발표공모작');
  assert.equal(미발표.length, 1, JSON.stringify(r.걸림));
  assert.equal(미발표[0].값, 'contest#1(길이2자)');
  assert.ok(!/zq/i.test(표시글(r)), 표시글(r));
  const 목록파일 = path.join(임시폴더(t, 'idlist2'), 'private-contests.json');
  fs.writeFileSync(목록파일, 목록글);
  for (const 덧 of [[], ['--json']]) {
    const c = spawnSync(process.execPath, [도구경로, '--저장소', 저장.곳, '--바탕', 저장.바탕, '--머리', 머리, '--공개판', 저장.바탕, '--미발표목록', 목록파일, ...덧], { encoding: 'utf8', env: 저장.env });
    assert.equal(c.status, 1, c.stderr);
    // 목록 파일 경로(임시 폴더의 무작위 이름)는 빼고 본다
    const 출력 = `${c.stdout}${c.stderr}`.split(목록파일).join('').split(JSON.stringify(목록파일).slice(1, -1)).join('');
    assert.ok(!/zq/i.test(출력), 출력);
  }
});

test('미발표 공모작(r3 GA3 · GA10 · GA13): 공개허용 표식은 괄호 짝 · 아포스트로피 · 유니코드 앞 경계를 바로 본다', () => {
  const 표식 = 공개검사._시험.미발표표식;
  assert.equal(표식('별빛정원 공개허용(“공개 검토 (초안)”'), false, '바깥 닫는 괄호가 빠졌다');
  assert.equal(표식('별빛정원 공개허용(“공개 검토 (초안)”)'), true);
  assert.equal(표식('별빛정원 공개허용(발표 (본선) 완료)'), true);
  assert.equal(표식('별빛정원 공개허용(발표 (본선 완료)'), false);
  assert.equal(표식("별빛정원(Director's Cut) 공개허용: '주최 측 승인 완료'"), true);
  assert.equal(표식("별빛정원 don't '공개허용: 시험' 설명"), false);
  assert.equal(표식('별빛정원 非공개허용: 내부 검토만'), false);
  assert.equal(표식('별빛정원 x공개허용: 내부 검토만'), false);
});

test('미발표 공모작: 공개허용 표식은 인용 밖·낱말 경계에서 시작하고 까닭에 글자가 두 자 이상 있어야 한다', () => {
  const 표식 = 공개검사._시험.미발표표식;
  assert.equal(표식('별빛정원 공개허용: “주최 측 승인 완료”'), true);
  assert.equal(표식('별빛정원 공개허용: 「발표 완료」'), true);
  assert.equal(표식('별빛정원 비공개허용: 내부 검토만'), false);
  assert.equal(표식('별빛정원 공개허용: --'), false);
  assert.equal(표식('별빛정원 공개허용: ...'), false);
  assert.equal(표식('별빛정원 공개허용(!!)'), false);
  assert.equal(표식('별빛정원 「공개허용: 테스트」 설명'), false);
  assert.equal(표식('별빛정원 「인용」 공개허용(발표 완료)'), true);
});

test('공용 시험 저장소: 소문자 git_index_file이 있어도 바깥 인덱스에 쓰지 않는다', (t) => {
  const 바깥 = path.join(임시폴더(t, 'outer-index'), 'outer.index');
  const 전 = process.env.git_index_file;
  process.env.git_index_file = 바깥;
  t.after(() => { if (전 === undefined) delete process.env.git_index_file; else process.env.git_index_file = 전; });
  const 저장 = 새저장소(t);
  assert.ok(!Object.keys(저장.env).some((k) => /^GIT_INDEX_FILE$/i.test(k)));
  저장.커밋({ 'docs/z.md': '# z\n' });
  assert.equal(fs.existsSync(바깥), false);
  assert.ok(fs.existsSync(path.join(저장.곳, '.git', 'index')));
});

test('미발표 공모작: 공백 든 파일 이름도 allowPaths에 정확한 경로로 주면 허용한다(diff 머리 끝 탭)', async (t) => {
  const 저장 = 새저장소(t);
  const 머리 = 저장.커밋({ 'docs/마케팅/허용예외/my file.md': `# ${작품명}\n`, 'docs/other file.md': `# ${작품명}\n` });
  const r = await 검사(저장, 머리, { 미발표목록글: 목록([{ id: 'c', terms: [작품명], allowPaths: ['docs/마케팅/허용예외/my file.md'] }]) });
  assert.deepEqual(r.걸림.map((x) => x.경로), ['docs/other file.md']);
  assert.equal(r.허용.목록, 1);
  assert.equal(공개검사._시험.경로풀기('b/dir/my file.md\t'), 'b/dir/my file.md');
});
