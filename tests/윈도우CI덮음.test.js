'use strict';
// tools/lib/윈도우CI덮음.cjs — 이번 push에서 GitHub 윈도우 CI(.github/workflows/windows-stage.yml)가 실제로 파일째 도는 시험만 이 PC 몫에서 빼고,
// push 바로 앞에서 실제로 올릴 커밋으로 다시 센다(12-17).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const 덮 = require('../tools/lib/윈도우CI덮음.cjs');

const ROOT = path.join(__dirname, '..');
const 실제 = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const 창 = 덮.흐름파일, 도구 = 덮.도구파일, 목록 = 덮.목록파일;
const 무대파일 = JSON.parse(실제(목록)).파일.map((x) => x.경로).sort();

/** 올릴 커밋의 파일 읽개 — 덧이 실제 파일을 덮고, null은 없는 파일이다. */
const 읽개 = (덧 = {}) => (rel) => {
  const 글 = rel in 덧 ? 덧[rel] : 실제(rel);
  if (글 === null) throw Object.assign(new Error(`${rel}가 없다`), { code: 'ENOENT' });
  return 글;
};
const 공개 = { 켜짐: true, 비공개: false, 변수: null, 흐름: { 'windows-stage.yml': 'active' } };
const 판정 = (덧 = {}) => 덮.덮음판정({ 가지: 'master', 저장소: 덮.저장소이름, 바뀐: { 전체: 1, 경로: ['tools/일꾼서버.js'] }, 커밋글: ['일꾼 서버 고침\n'],
  상태: 공개, 글읽기: 읽개(), ...덧 });
const 빔 = (r) => r.파일.size === 0;

test('실제 파일 — 워크플로 · 실행 도구 · 목록 JSON이 덮음 틀의 지문과 같다(줄끝이 CRLF여도 같다)', () => {
  // 이것이 깨지면 windows-stage.yml, tools/윈도우무대시험.js, tools/윈도우무대시험.json 가운데 하나를 고친 것이다. 고친 것이 이 PC 몫을 빼도
  // 되는 꼴인지(동시 실행 묶음 없이 push마다 돌고, 목록의 파일을 다 돌고, 건너뜀 · 실패 · 늦음이 빨간불이 되는지, 허용건너뜀의 까닭이
  // 이 PC에서도 똑같이 건너뛰는 것인지) 사람이 보고 틀의 지문을 아래 값으로 새로 적는다
  const 지금 = { 흐름: 덮.지문(실제(창)), 도구: 덮.지문(실제(도구)), 목록: 덮.지문(실제(목록)) };
  assert.equal(덮.틀어긋남({ 흐름글: 실제(창), 도구글: 실제(도구), 목록글: 실제(목록) }), null,
    `지금 지문 — 흐름지문 ${지금.흐름}, 도구지문 ${지금.도구}, 목록지문 ${지금.목록}`);
  assert.equal(덮.지문(실제(창).replace(/\r?\n/g, '\r\n')), 지금.흐름);
  assert.equal(덮.지문(실제(도구).replace(/\r?\n/g, '\n')), 지금.도구);
  assert.equal(덮.지문(실제(목록).replace(/\r?\n/g, '\r\n')), 지금.목록);
  assert.equal(덮.틀.흐름, path.posix.basename(창));
});

test('덮음판정 — master · 공개 · Actions 켜짐 · 워크플로 켜짐 · 경로 걸러내기에 걸리면 무대 목록의 파일을 모두 덮는다', () => {
  const r = 판정();
  assert.equal(r.모름, null);
  assert.deepEqual([...r.파일].sort(), 무대파일);
  assert.deepEqual(r.흐름, [{ 흐름: 'windows-stage.yml', 뜸: true, 파일: 무대파일.length }]);
  // 워크플로의 vars.SYNK_HOSTED_CI == 'on'은 글자 크기를 가리지 않는다
  for (const 변수 of ['on', 'ON', 'On']) assert.equal(판정({ 상태: { ...공개, 비공개: true, 변수 } }).파일.size, 무대파일.length, 변수);
  // 저장소 상태는 경로 걸러내기에 걸릴 때만 묻는다
  let 부름 = 0;
  판정({ 바뀐: { 전체: 1, 경로: ['docs/_ops/트랙.md'] }, 상태: () => { 부름++; return 공개; } });
  assert.equal(부름, 0);
});

test('덮음판정 — 뜨지 않거나 뜨는지 모르면 아무것도 덮지 않는다', () => {
  const 안뜸 = (r, 까닭) => { assert.ok(빔(r)); assert.equal(r.모름, null); assert.equal(r.흐름[0].뜸, false); assert.match(r.흐름[0].까닭, 까닭); };
  const 모름 = (r, 까닭) => { assert.ok(빔(r)); assert.match(r.모름 || '', 까닭); };
  안뜸(판정({ 가지: 'claude/가지' }), /master가 아니다/);
  안뜸(판정({ 저장소: 'someone/fork' }), /push 주소가 .*\(someone\/fork\)/);
  안뜸(판정({ 저장소: null }), /\(모름\)/);
  // GitHub Actions 안에서 GITHUB_TOKEN으로 올린 push는 워크플로를 띄우지 않는다(12-17 검수)
  모름(판정({ 액션: true }), /GitHub Actions 안에서 올리는 push다/);
  모름(판정({ 바뀐: { 전체: 301, 경로: ['tools/일꾼서버.js'] } }), /301개 — .*1~300개 밖/);
  모름(판정({ 바뀐: { 전체: 0, 경로: [] } }), /1~300개 밖/);
  모름(판정({ 바뀐: null }), /못 셌다/);
  모름(판정({ 커밋글: null }), /커밋 글을 못 읽었다/);
  모름(판정({ 커밋글: [] }), /커밋 글을 못 읽었다/);
  // 올리는 커밋 가운데 하나라도 건너뛰기 글이 있으면 뜨지 않는다고 본다
  for (const 글 of ['고침 [skip ci]', '[CI SKIP] 고침', '고침 [no ci]', '고침 [skip actions]', '[actions skip]', '고침\n\nskip-checks: true\n']) {
    안뜸(판정({ 커밋글: ['맨 위 커밋', 글] }), /건너뛴다/);
  }
  // 기록만 바꾼 push와 지운 것뿐인 push는 경로 걸러내기에 걸리지 않는다고 본다
  안뜸(판정({ 바뀐: { 전체: 1, 경로: ['docs/_ops/트랙.md'] } }), /걸러내기에 안 걸린다/);
  안뜸(판정({ 바뀐: { 전체: 1, 경로: [] } }), /걸러내기에 안 걸린다/);
  // 저장소 상태 — 변수는 빈칸까지 그대로 비교한다(워크플로의 비교가 빈칸을 남긴다, 12-17 검수)
  안뜸(판정({ 상태: { ...공개, 켜짐: false } }), /GitHub Actions가 꺼져 있다/);
  for (const 변수 of [null, '', 'off', 'on ', ' on', 'on\n', 'yes']) 안뜸(판정({ 상태: { ...공개, 비공개: true, 변수 } }), /SYNK_HOSTED_CI/);
  안뜸(판정({ 상태: { ...공개, 흐름: { 'windows-stage.yml': 'disabled_manually' } } }), /켜져 있지 않다\(disabled_manually\)/);
  안뜸(판정({ 상태: { ...공개, 흐름: { 'windows-check.yml': 'active' } } }), /켜져 있지 않다\(없음\)/);
  모름(판정({ 상태: () => ({ 못씀: 'gh 실패' }) }), /^gh 실패$/);
  // 올릴 커밋에 워크플로가 없거나 도구 · 목록을 못 읽었으면
  안뜸(판정({ 글읽기: 읽개({ [창]: null }) }), /워크플로가 없다/);
  모름(판정({ 글읽기: 읽개({ [도구]: null }) }), /윈도우무대시험\.js을 못 읽었다/);
  모름(판정({ 글읽기: 읽개({ [목록]: '{' }) }), /못 읽었다/);
});

test('덮음판정 — 워크플로가 한 글자라도(주석까지) 바뀌거나 실행 도구가 바뀌면(지문) 덮지 않는다(12-17 설계 검토 · 검수)', () => {
  const 창글 = 실제(창).replace(/\r\n/g, '\n');
  const 도구글 = 실제(도구).replace(/\r\n/g, '\n');
  const 바꿈 = (글, 옛, 새) => { assert.equal(글.split(옛).length, 2, 옛); return 글.replace(옛, 새); };
  const 흐름들 = [
    // 동시 실행 묶음이 생기면 기다리던 앞 run을 새 run이 바꿔 치운다
    바꿈(창글, '\njobs:\n', '\nconcurrency:\n  group: stage\n  cancel-in-progress: false\njobs:\n'),
    바꿈(창글, '\npermissions:\n', '\nenv:\n  SYNK_SKIP_STAGE: "1"\npermissions:\n'),
    바꿈(창글, '    timeout-minutes: 120\n', '    timeout-minutes: 30\n'),
    바꿈(창글, '        timeout-minutes: 25\n', '        timeout-minutes: 200\n'),
    바꿈(창글, '    runs-on: windows-latest\n', '    runs-on: windows-latest\n    continue-on-error: true\n'),
    바꿈(창글, '/${{ strategy.job-total }}\n', '/${{ strategy.job-total }} --목록\n'),
    바꿈(창글, '# 단계마다 시간 한도를 둔다', '# 단계마다 시간 한도를 둔다(설명만 고침)'),
    `${창글}\n`,
  ];
  for (const [i, 글] of 흐름들.entries()) {
    const r = 판정({ 글읽기: 읽개({ [창]: 글 }) });
    assert.ok(빔(r), `${i}번 바뀐 워크플로에도 덮었다`);
    assert.match(r.모름 || '', /windows-stage\.yml이 아는 꼴과 다르다\(지문/, `${i}번`);
  }
  // 도구가 목록만 찍고 0으로 끝나게 바뀌어도 워크플로와 목록은 같다 — 도구 지문이 잡는다(12-17 검수)
  const 도구들 = [
    바꿈(도구글, 'if (옵션.목록만 || !몫.파일.length) return 0;', 'if (!옵션.목록만 || !몫.파일.length) return 0;'),
    바꿈(도구글, "return 깨진.length ? 1 : 0;\n}", 'return 0;\n}'),
  ];
  for (const [i, 글] of 도구들.entries()) {
    const r = 판정({ 글읽기: 읽개({ [도구]: 글 }) });
    assert.ok(빔(r), `${i}번 바뀐 도구에도 덮었다`);
    assert.match(r.모름 || '', /tools\/윈도우무대시험\.js이 아는 판과 다르다\(지문/, `${i}번`);
  }
  // 줄끝만 다르면 같은 판이다
  assert.equal(판정({ 글읽기: 읽개({ [창]: 창글.replace(/\n/g, '\r\n'), [도구]: 도구글.replace(/\n/g, '\r\n') }) }).파일.size, 무대파일.length);
});

test('덮음판정 — 목록 JSON이 한 글자라도(허용건너뜀 · 무게 · 파일 · 설명) 바뀌면 덮지 않고, 줄끝만 다르면 같은 판이다(12-17 검수 · 설계 검토)', () => {
  const 글 = 실제(목록).replace(/\r\n/g, '\n');
  const 원 = JSON.parse(글);
  const 바뀐목록들 = [
    // CI가 환경 탓 건너뜀을 통과로 치게 되면 이 PC가 뺀 시험을 아무도 끝까지 보지 않는다
    { ...원, 허용건너뜀: [...원.허용건너뜀, 'bash가 없다'] },
    { ...원, 허용건너뜀: 원.허용건너뜀.slice(1) },
    { ...원, 부하건너뜀: ['바쁜 판'] },
    { ...원, 파일: 원.파일.map((x, i) => (i ? x : { ...x, 무게: x.무게 + 1 })) },
    { ...원, 파일: 원.파일.slice(1) },
    { ...원, 설명: '고친 설명' },
  ];
  for (const [i, j] of 바뀐목록들.entries()) {
    const r = 판정({ 글읽기: 읽개({ [목록]: JSON.stringify(j, null, 2) }) });
    assert.ok(빔(r), `${i}번 바뀐 목록에도 덮었다`);
    assert.match(r.모름 || '', /tools\/윈도우무대시험\.json이 아는 판과 다르다\(지문/, `${i}번`);
  }
  assert.ok(빔(판정({ 글읽기: 읽개({ [목록]: `${글}\n` }) })), '끝 줄바꿈 하나를 더해도 다른 판이다');
  assert.equal(판정({ 글읽기: 읽개({ [목록]: 글.replace(/\n/g, '\r\n') }) }).파일.size, 무대파일.length, '줄끝만 다르면 같은 판이다');
  // 목록이 풀리지 않으면 지문을 보기 전에 모른다
  for (const 깨진 of ['[]', 'null', '{"파일": []}']) assert.match(판정({ 글읽기: 읽개({ [목록]: 깨진 }) }).모름 || '', /윈도우무대시험\.json을 못 읽었다/, 깨진);
});

test('저장소꼴 — GitHub https · ssh 주소만 주인/이름(작은 글자)으로 뽑고, 다른 호스트를 가리키는 주소는 null이다(12-17 검수)', () => {
  for (const 주소 of ['https://github.com/unmet23-lab/synk-appsscript.git\n', 'https://github.com/unmet23-lab/synk-appsscript', 'https://someone@github.com/unmet23-lab/synk-appsscript.git',
    'https://x-access-token:abc.DEF_1@github.com/unmet23-lab/synk-appsscript.git', 'git@github.com:unmet23-lab/synk-appsscript.git',
    'ssh://git@github.com/unmet23-lab/synk-appsscript', 'ssh://git@github.com:22/unmet23-lab/synk-appsscript.git', 'https://GitHub.com/Unmet23-Lab/SYNK-appsscript/']) {
    assert.equal(덮.저장소꼴(주소), 'unmet23-lab/synk-appsscript', 주소);
  }
  // 사용자 정보 자리에 ? # / 가 들면 그 앞이 호스트다 — github.com이 아니다
  for (const 주소 of ['https://gitlab.com/a/b.git', 'https://evil.example/github.com/unmet23-lab/synk-appsscript.git', 'https://github.com.evil.example/unmet23-lab/synk-appsscript',
    'https://evil.example/x?github.com:unmet23-lab/synk-appsscript', 'https://other.example?x=@github.com/unmet23-lab/synk-appsscript.git',
    'https://other.example#@github.com/unmet23-lab/synk-appsscript.git', 'https://other.example/a@github.com/unmet23-lab/synk-appsscript.git',
    'https://github.com/unmet23-lab/synk-appsscript/extra', 'D:/repos/synk-appsscript', '']) {
    assert.equal(덮.저장소꼴(주소), null, 주소);
  }
});

test('상태읽기 — github.com에 물은 Actions 켜짐 · 공개 여부 · 워크플로 켜짐을 공용 git 폴더에 한 시간 두고, 새로 물으라면 묻고, 실패하면 둔 것도 지운다(12-17 검수)', (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-윈도우CI-상태-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const 둔곳 = path.join(폴더, 'synk-윈도우CI', '저장소상태.json');
  let 부름 = [], 답 = {};
  const 실행 = (명령, 인자) => {
    부름.push([명령, ...인자].join(' '));
    if (명령 === 'git') return { ok: true, out: `${폴더}\n` };
    const 끝 = 인자[3];
    const 열쇠 = 끝.endsWith('/permissions') ? '켜짐' : 끝.includes('/variables/') ? '변수' : 끝.includes('/workflows') ? '흐름' : '공개';
    const 값 = 답[열쇠];
    return 값 instanceof Error ? { ok: false, 사유: 값.message } : 값 === undefined ? { ok: false, 사유: `${열쇠} 답 없음` } : { ok: true, out: 값 };
  };
  const gh들 = () => 부름.filter((x) => x.startsWith('gh '));
  const 흐름답 = (상태) => `.github/workflows/windows-stage.yml\t${상태}\n.github/workflows/conditional-qa.yml\tdisabled_manually\n`;
  답 = { 켜짐: 'true\n', 공개: 'false\n', 흐름: 흐름답('active') };
  const 첫 = 덮.상태읽기({ root: 폴더, 실행, 지금: 1000 });
  assert.deepEqual([첫.켜짐, 첫.비공개, 첫.변수, 첫.흐름], [true, false, null, { 'windows-stage.yml': 'active', 'conditional-qa.yml': 'disabled_manually' }]);
  assert.equal(gh들().length, 3, '공개 저장소는 변수를 묻지 않는다');
  // GH_HOST 같은 환경이 다른 호스트를 가리켜도 github.com에 묻는다(12-17 검수)
  assert.ok(gh들().every((x) => x.startsWith('gh api --hostname github.com repos/unmet23-lab/synk-appsscript')), gh들().join('\n'));
  assert.ok(fs.existsSync(둔곳));
  부름 = [];
  assert.deepEqual(덮.상태읽기({ root: 폴더, 실행, 지금: 1000 + 59 * 60e3 }).흐름, 첫.흐름);
  assert.equal(gh들().length, 0, '한 시간 안에는 다시 묻지 않는다');
  // push 바로 앞 확인은 둔 것을 읽지 않고 묻는다 — 그사이 꺼진 워크플로를 근거로 빼지 않게
  답 = { 켜짐: 'true\n', 공개: 'false\n', 흐름: 흐름답('disabled_manually') };
  const 새로 = 덮.상태읽기({ root: 폴더, 실행, 지금: 1000 + 60e3, 새로: true });
  assert.deepEqual([gh들().length, 새로.흐름['windows-stage.yml']], [3, 'disabled_manually']);
  // 꺼진 Actions도 답이다(못씀이 아니다)
  답 = { 켜짐: 'false\n', 공개: 'false\n', 흐름: 흐름답('active') };
  assert.equal(덮.상태읽기({ root: 폴더, 실행, 지금: 1000 + 61e3, 새로: true }).켜짐, false);
  // 비공개면 변수를 JSON 글로 받아 빈칸까지 그대로 둔다
  답 = { 켜짐: 'true\n', 공개: 'true\n', 흐름: 흐름답('active'), 변수: '"on "\n' };
  const 빈칸 = 덮.상태읽기({ root: 폴더, 실행, 지금: 1000 + 120 * 60e3 });
  assert.deepEqual([빈칸.비공개, 빈칸.변수], [true, 'on ']);
  assert.ok(gh들().some((x) => x.endsWith("actions/variables/SYNK_HOSTED_CI --jq .value | tojson")));
  // 실패면 못씀이고, 그전에 둔 성공 답도 지워 다음 push가 옛 답으로 빼지 않는다(12-17 검수)
  for (const [i, 틀린] of [{ 켜짐: new Error('네트워크 없음') }, { 켜짐: 'null\n' }, { 켜짐: 'true\n', 공개: new Error('HTTP 502') },
    { 켜짐: 'true\n', 공개: 'false\n', 흐름: new Error('HTTP 500') }, { 켜짐: 'true\n', 공개: 'true\n', 흐름: 흐름답('active'), 변수: new Error('HTTP 403') },
    { 켜짐: 'true\n', 공개: 'true\n', 흐름: 흐름답('active'), 변수: 'on\n' }, { 켜짐: 'true\n', 공개: 'true\n', 흐름: 흐름답('active'), 변수: '1\n' }].entries()) {
    답 = { 켜짐: 'true\n', 공개: 'false\n', 흐름: 흐름답('active') };
    덮.상태읽기({ root: 폴더, 실행, 지금: 1000 + (200 + i) * 60e3 });
    assert.ok(fs.existsSync(둔곳), `${i}번 앞의 성공 답을 두었다`);
    답 = 틀린;
    const r = 덮.상태읽기({ root: 폴더, 실행, 지금: 1000 + (200 + i) * 60e3 + 1, 새로: true, 쉬기: () => {} });
    assert.match(r.못씀 || '', /못 물었다/, `${i}번`);
    assert.equal(fs.existsSync(둔곳), false, `${i}번 실패한 뒤에도 둔 답이 남았다`);
  }
  답 = { 켜짐: 'true\n', 공개: 'false\n', 흐름: '' };
  부름 = [];
  덮.상태읽기({ root: 폴더, 실행, 지금: 1000 + 300 * 60e3 });
  assert.equal(gh들().length, 3, '지운 뒤에는 다시 묻는다');
});

test('상태읽기 — push 바로 앞에서는 GitHub가 잠깐 막히면 쉬었다 다시 묻고, 다시 물어도 같은 까닭이면 곧바로 멈춘다(12-23)', (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-윈도우CI-다시-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  // 공개 여부를 묻는 물음만 까닭들을 차례로 내며 지고, 다 쓰면 답한다
  const 묻기 = (까닭들, 새로 = true) => {
    const 쉰 = [];
    let 물음 = 0;
    const 실행 = (명령, 인자) => {
      if (명령 === 'git') return { ok: true, out: `${폴더}\n` };
      if (인자[3].endsWith('/permissions')) return { ok: true, out: 'true\n' };
      if (인자[3].includes('/workflows')) return { ok: true, out: '.github/workflows/windows-stage.yml\tactive\n' };
      const 까닭 = 까닭들[물음++];
      return 까닭 ? { ok: false, 사유: 까닭 } : { ok: true, out: 'false\n' };
    };
    const r = 덮.상태읽기({ root: 폴더, 실행, 새로, 쉬기: (ms) => 쉰.push(ms) });
    return { 쉰, 물음, 못씀: r.못씀 || null, 공개: r.비공개 === false };
  };
  // 시험을 고를 때는 못 물어도 이 PC가 그 시험을 돌 뿐이라 기다리지 않는다
  const 고를때 = 묻기(['gh: HTTP 503'], false);
  assert.deepEqual([고를때.쉰, 고를때.물음], [[], 1]);
  assert.match(고를때.못씀, /공개 여부를 못 물었다\(gh: HTTP 503\)/);
  // 12-23 00:17에 겪은 503과 gh가 내는 다른 통신 실패
  for (const 까닭 of ['gh: HTTP 503', 'gh: Service Unavailable (HTTP 503)', 'gh: Bad Gateway (HTTP 502)', 'gh 실행 불가(ETIMEDOUT)', 'error connecting to api.github.com',
    'Get "https://api.github.com/repos/unmet23-lab/synk-appsscript": net/http: TLS handshake timeout']) {
    assert.deepEqual(묻기([까닭]), { 쉰: [5000], 물음: 2, 못씀: null, 공개: true }, 까닭);
  }
  assert.deepEqual(묻기(['gh: HTTP 503', 'gh: HTTP 502', 'gh: HTTP 503']), { 쉰: [5000, 15000, 30000], 물음: 4, 못씀: null, 공개: true });
  // 다시 물어도 같은 까닭
  for (const 까닭 of ['gh: Bad credentials (HTTP 401)', 'gh: API rate limit exceeded for user ID 5031. (HTTP 403)', 'gh: Not Found (HTTP 404)', 'gh 실행 불가(ENOENT)', 'gh 종료 1']) {
    const r = 묻기([까닭]);
    assert.deepEqual([r.쉰, r.물음], [[], 1], 까닭);
    assert.ok(r.못씀.includes(`(${까닭})`), r.못씀);
  }
  // 잠깐이 아니면 3분 안에 그만두고, 몇 번 물었는지 남긴다
  const 오래 = 묻기(Array(20).fill('gh: HTTP 503'));
  assert.equal(오래.물음, 6);
  assert.ok(오래.쉰.reduce((a, b) => a + b, 0) <= 180e3, 오래.쉰.join(' '));
  assert.match(오래.못씀, /공개 여부를 못 물었다\(gh: HTTP 503 · 6번 물었다\)/);
});

test('덮음계산 — 바탕과 올릴 커밋의 두 점 비교 · 그 사이 모든 커밋 글 · push 주소 · GitHub Actions 안인지로 가른다(12-17 검수)', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-윈도우CI-계산-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const g = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
  const 쓰기 = (p, 글) => { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), 글); };
  const 커밋 = (...글) => { g('add', '-A'); g('-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', 'commit', '-q', ...글.flatMap((x) => ['-m', x])); return g('rev-parse', 'HEAD'); };
  g('init', '-q', '-b', 'master');
  g('remote', 'add', 'origin', 'git@github.com:unmet23-lab/synk-appsscript.git');
  for (const p of [창, 도구, 목록]) 쓰기(p, 실제(p));
  쓰기('tools/일꾼서버.js', '1\n'); 쓰기('docs/기록.md', '1\n'); 쓰기('tools/옛이름.js', '1\n');
  const 바탕 = 커밋('처음');
  쓰기('tools/일꾼서버.js', '2\n'); 쓰기('docs/기록.md', '2\n');
  const 고침 = 커밋('일꾼 서버 고침', '본문 둘째 단락');
  쓰기('tools/일꾼서버.js', '1\n');
  const 되돌림 = 커밋('일꾼 서버 되돌림');
  // 이 시험이 GitHub Actions 안에서 돌아도 같은 답을 내게 환경을 비운다
  const 계산 = (머리, 덧 = {}) => 덮.덮음계산({ root, 머리, 앞: 바탕, 가지: 'master', 상태: 공개, 환경: {}, ...덧 });
  // 두 점 비교 — 중간 커밋에서 바꿨다가 되돌린 경로는 세지 않는다(GitHub push 경로 걸러내기와 같다)
  assert.deepEqual(덮.바뀐셈({ root, 앞: 바탕, 머리: 고침 }), { 전체: 2, 경로: ['docs/기록.md', 'tools/일꾼서버.js'] });
  assert.deepEqual(덮.바뀐셈({ root, 앞: 바탕, 머리: 되돌림 }), { 전체: 1, 경로: ['docs/기록.md'] });
  const 뜸 = 계산(고침);
  assert.deepEqual([뜸.모름, 뜸.파일.size], [null, 무대파일.length], JSON.stringify(뜸.흐름));
  assert.equal(계산(되돌림).파일.size, 0, '되돌린 경로로는 뜨지 않는다');
  // GitHub Actions 안에서 올리는 push(GITHUB_TOKEN)는 워크플로를 띄우지 않는다
  for (const 값 of ['true', 'TRUE']) assert.match(계산(고침, { 환경: { GITHUB_ACTIONS: 값 } }).모름 || '', /GitHub Actions 안에서/);
  assert.equal(계산(고침, { 환경: { GITHUB_ACTIONS: 'false' } }).파일.size, 무대파일.length);
  // 바탕..머리의 모든 커밋 글(본문까지, 새것부터)
  assert.deepEqual(덮.커밋글들({ root, 앞: 바탕, 머리: 되돌림 }).map((x) => x.trim()), ['일꾼 서버 되돌림', '일꾼 서버 고침\n\n본문 둘째 단락']);
  assert.equal(덮.커밋글들({ root, 앞: 고침, 머리: 고침 }), null, '올릴 커밋이 없다');
  // 이름 바꿈은 옛 이름 지움과 새 이름 더함 — 걸러내기에는 새 이름만 대고, 한도에는 둘 다 센다
  g('mv', 'tools/옛이름.js', 'tools/새이름.js');
  const 이름바꿈 = 커밋('이름 바꿈');
  assert.deepEqual(덮.바뀐셈({ root, 앞: 되돌림, 머리: 이름바꿈 }), { 전체: 2, 경로: ['tools/새이름.js'] });
  // 중간 커밋 하나에만 [skip ci]가 있어도 뜨지 않는다고 본다. 그 커밋이 바탕 밖이면 뜬다
  쓰기('tools/일꾼서버.js', '3\n');
  const 건너뜀 = 커밋('고침 [skip ci]');
  쓰기('tools/일꾼서버.js', '4\n');
  const 그위 = 커밋('그 위 고침');
  assert.equal(계산(그위).파일.size, 0);
  assert.match(계산(그위).흐름[0].까닭, /건너뛴다/);
  assert.equal(계산(그위, { 앞: 건너뜀 }).파일.size, 무대파일.length);
  // push 주소 — 가져오기 주소가 같아도 push 주소가 하나라도 남의 저장소면 덮지 않는다
  g('remote', 'set-url', '--push', 'origin', 'https://github.com/someone/fork.git');
  assert.equal(덮.push저장소({ root, 원격: 'origin' }), 'someone/fork');
  assert.equal(계산(고침).파일.size, 0);
  g('remote', 'set-url', '--push', 'origin', 'https://github.com/Unmet23-Lab/synk-appsscript.git');
  assert.equal(덮.push저장소({ root, 원격: 'origin' }), 덮.저장소이름);
  g('remote', 'set-url', '--add', '--push', 'origin', 'https://github.com/someone/fork.git');
  assert.equal(덮.push저장소({ root, 원격: 'origin' }), 'someone/fork');
  assert.equal(계산(고침).파일.size, 0, 'push 주소 둘 가운데 하나가 남의 저장소다');
  g('config', '--unset-all', 'remote.origin.pushurl');
  assert.equal(덮.push저장소({ root, 원격: 'origin' }), 덮.저장소이름);
  assert.equal(덮.push저장소({ root, 원격: '없는원격' }), null);
  // 올릴 커밋의 도구가 바뀌었으면 덮지 않는다(바탕은 [skip ci] 커밋 뒤)
  쓰기(도구, `${실제(도구)}\n// 고침\n`);
  const 도구바꿈 = 커밋('도구 고침');
  assert.match(계산(도구바꿈, { 앞: 그위 }).모름 || '', /윈도우무대시험\.js이 아는 판과 다르다/);
  // 첫 판에서 무대 파일 하나를 뺐는데, 실제로 올릴 커밋에서 목록의 허용건너뜀이 늘었으면 push 직전 확인이 멈춘다(12-17 설계 검토)
  쓰기(도구, 실제(도구));
  const 원목록 = JSON.parse(실제(목록));
  쓰기(목록, JSON.stringify({ ...원목록, 허용건너뜀: [...원목록.허용건너뜀, 'bash가 없다'] }, null, 2));
  const 목록바꿈 = 커밋('목록 고침');
  const 확인 = 덮.덮음확인({ root, 기록: { 뺀: [무대파일[0]], 수: 1 }, 앞: 그위, 머리: 목록바꿈, 가지: 'master', 원격: 'origin',
    계산: (o) => 덮.덮음계산({ ...o, 상태: 공개, 환경: {} }) });
  assert.deepEqual([확인.맞음, 확인.빠짐], [false, [무대파일[0]]]);
  assert.match(확인.까닭, /윈도우무대시험\.json이 아는 판과 다르다/);
  // 모르는 것
  assert.equal(계산(null).모름, '올릴 커밋을 모른다');
  assert.equal(계산(고침, { 앞: null }).모름, '올릴 바탕(원격 master)을 모른다');
  const 없는커밋 = 계산('0'.repeat(40));
  assert.ok(빔(없는커밋) && 없는커밋.모름, JSON.stringify(없는커밋));
  // 일괄읽개 — 한글 경로 · 없는 파일 · 폴더
  const 읽기 = 덮.일괄읽개(root, 고침);
  읽기.미리([목록, 'tests/없음.test.js']);
  assert.equal(읽기(목록).replace(/\r\n/g, '\n'), 실제(목록).replace(/\r\n/g, '\n'));
  assert.throws(() => 읽기('tests/없음.test.js'), (e) => e.code === 'ENOENT');
  assert.throws(() => 읽기('tools'), /파일이 아니다/);
});

test('덮음확인 — push 바로 앞에서 뺀 파일이 실제로 올릴 커밋의 push에서도 모두 덮이는가(저장소 상태는 새로 묻는다)', () => {
  const 받은 = [];
  const 계산 = (파일들, 덧 = {}) => (o) => { 받은.push(o); return { 파일: new Set(파일들), 흐름: [], 모름: null, ...덧 }; };
  const 기록 = { 뺀: ['tests/가.test.js', 'tests/나.test.js'], 수: 2 };
  const 입력 = { root: 'x', 기록, 앞: 'a', 머리: 'b', 가지: 'master', 원격: 'origin' };
  assert.deepEqual(덮.덮음확인({ ...입력, 계산: 계산(['tests/가.test.js', 'tests/나.test.js', 'tests/다.test.js']) }), { 맞음: true, 빠짐: [] });
  assert.deepEqual(받은[0], { root: 'x', 머리: 'b', 앞: 'a', 가지: 'master', 원격: 'origin', 새로: true });
  assert.deepEqual(덮.덮음확인({ ...입력, 기록: { 뺀: 기록.뺀 }, 계산: 계산(기록.뺀) }), { 맞음: true, 빠짐: [] }, '수가 없으면 목록의 길이다');
  assert.deepEqual(덮.덮음확인({ ...입력, 계산: 계산(['tests/가.test.js'], { 흐름: [{ 흐름: 'windows-stage.yml', 뜸: true, 파일: 1 }] }) }),
    { 맞음: false, 빠짐: ['tests/나.test.js'], 까닭: '올릴 커밋의 목록에 없다' });
  assert.deepEqual(덮.덮음확인({ ...입력, 계산: 계산([], { 흐름: [{ 흐름: 'windows-stage.yml', 뜸: false, 까닭: '워크플로가 켜져 있지 않다(disabled_manually)' }] }) }),
    { 맞음: false, 빠짐: 기록.뺀, 까닭: '워크플로가 켜져 있지 않다(disabled_manually)' });
  assert.deepEqual(덮.덮음확인({ ...입력, 계산: 계산([], { 모름: 'gh 실패' }) }), { 맞음: false, 빠짐: 기록.뺀, 까닭: 'gh 실패' });
  const 터짐 = 덮.덮음확인({ ...입력, 계산: () => { throw new Error('터짐'); } });
  assert.deepEqual([터짐.맞음, 터짐.빠짐], [false, 기록.뺀]);
  assert.match(터짐.까닭, /터짐/);
  // 기록은 받은 그대로 본다 — 뺀 수와 목록이 맞지 않거나 꼴이 이상하면 무엇을 뺐는지 모르니 묻지도 않고 맞지 않다고 본다(12-17 검수 · 설계 검토)
  const 전 = 받은.length;
  const 가 = 'tests/가.test.js';
  for (const [틀린, 까닭] of [[{ 뺀: [], 수: 14 }, /뺀 시험 수\(14\)와 목록\(0개\)이 맞지 않는다/], [{ 수: 3 }, /수\(3\)와 목록\(0개\)/],
    [{ 뺀: [가], 수: 2 }, /수\(2\)와 목록\(1개\)/],
    // 수가 0 이상 정수가 아니면 — 「뺀 것 없음」으로 읽지 않는다
    [{ 뺀: [가], 수: '1' }, /수\(1\)가 0 이상 정수가 아니다/], [{ 수: NaN }, /수\(NaN\)가 0 이상 정수가 아니다/], [{ 수: -1 }, /수\(-1\)가/],
    [{ 수: 1.5 }, /수\(1\.5\)가/], [{ 수: false }, /수\(false\)가/], [{ 수: null }, /수\(null\)가/],
    // 목록이 배열이 아니거나 경로가 아닌 칸이 있으면
    [{ 뺀: 가 }, /목록이 배열이 아니다\(string\)/], [{ 뺀: { 0: 가, length: 1 } }, /목록이 배열이 아니다\(object\)/], [{ 뺀: null, 수: 0 }, /배열이 아니다/],
    [{ 뺀: [가, 3] }, /목록에 경로가 아닌 것이 있다/], [{ 뺀: [' '] }, /경로가 아닌 것/], [{ 뺀: [''], 수: 1 }, /경로가 아닌 것/],
    // 수 2에 목록 [가, 가] — 길이는 맞아도 CI가 가 하나만 덮을 수 있다(12-17 검수)
    [{ 뺀: [가, 가], 수: 2 }, /같은 경로가 두 번 있다\(tests\/가\.test\.js\)/], [{ 뺀: [가, 가] }, /같은 경로가 두 번 있다/],
    // 기록 자체가 객체가 아니면
    [가, /기록이 객체가 아니다/], [[가], /기록이 객체가 아니다/], [3, /기록이 객체가 아니다/]]) {
    const r = 덮.덮음확인({ ...입력, 기록: 틀린, 계산: 계산([가]) });
    assert.equal(r.맞음, false, JSON.stringify(틀린));
    assert.match(r.까닭, 까닭);
    assert.ok(Array.isArray(r.빠짐) && r.빠짐.every((p) => typeof p === 'string'), JSON.stringify(r));
  }
  // 뺀 것이 없으면(뺀이 없거나 빈 배열이고 수가 없거나 0) 묻지 않는다
  for (const 없음 of [undefined, null, {}, { 뺀: [] }, { 뺀: [], 수: 0 }, { 수: 0 }]) {
    assert.deepEqual(덮.덮음확인({ ...입력, 기록: 없음, 계산: 계산([]) }), { 맞음: true, 빠짐: [] }, JSON.stringify(없음));
  }
  assert.equal(받은.length, 전);
});

test('올리기 — 윈도우 CI 몫으로 이 PC에서 뺀 시험이 있으면 push 바로 앞에서 실제로 올릴 커밋과 그때의 바탕으로 다시 세고, 빠지면 올리지 않는다(12-17 검수)', async (t) => {
  const 관련 = require('../tools/관련시험.js');
  const { 올리기판, 올리기3, 환경되돌림확인 } = require('./lib/희소올리기판.js');
  const { 흐름3, 값읽는시험 } = require('./lib/희소읽기판.js');
  const 시험 = 'tests/값.test.js';
  const 새판 = (st) => {
    const 판 = 올리기판(st, { '.github/workflows/syntax-check.yml': 흐름3(true), [시험]: 값읽는시험(" require('../tools/남.js');"),
      'tools/남.js': 'module.exports = 1;\n', 'src/data-worker.wasm': 'w' });
    판.쓰기(판.워, 'tools/남.js', 'module.exports = 2;\n');
    return 판;
  };
  // 일꾼 서버가 없는 판이라 덮음을 셀 길이 없다 — 첫 판만 윈도우 CI가 뺀 파일을 덮어 이 PC가 돌지 않았다고 꾸민다
  const 꾸민돌리기 = (뺀) => {
    let 첫판 = true;
    return (o) => {
      const r = 관련.돌리기({ ...o, 자리: false });
      if (!첫판) return r;
      첫판 = false;
      return { ...r, 일꾼: { 결과: '통과', 윈도우CI: { 파일: 뺀.length, 흐름: ['windows-stage.yml'], ...(뺀.length ? { 뺀 } : {}) } } };
    };
  };
  await t.test('빠지면 멈춘다', async (st) => {
    const 판 = 새판(st);
    const 전 = 판.원격머리();
    const 받은 = [];
    const r = await 올리기3(판, 판.워, { 관련시험돌리기: 꾸민돌리기([시험]),
      윈도우CI확인: (o) => { 받은.push(o); return { 맞음: false, 빠짐: [시험], 까닭: '올릴 커밋의 목록에 없다' }; } });
    assert.equal(r.결과, '멈춤', JSON.stringify(r));
    assert.match(r.이유, /윈도우 CI 몫으로 이 PC에서 돌지 않은 시험\(1개: tests\/값\.test\.js\)을 이번 push의 윈도우 CI가 모두 돈다고 확인하지 못했다\(올릴 커밋의 목록에 없다\) — 아무것도 올리지 않았다/);
    assert.equal(판.원격머리(), 전, '아무것도 올라가지 않았다');
    assert.deepEqual(받은.map((o) => [o.앞, o.가지, o.원격, o.기록]), [[전, 'master', 'origin', { 뺀: [시험], 수: 1 }]]);
  });
  await t.test('다시 쌓으면 새 바탕과 새 커밋으로 다시 센다', async (st) => {
    const 판 = 새판(st);
    const 받은 = [];
    let 끼어든 = null;
    const r = await 올리기3(판, 판.워, { 관련시험돌리기: 꾸민돌리기([시험]), 윈도우CI확인: (o) => { 받은.push(o); return { 맞음: true, 빠짐: [] }; },
      시험고리: { push직전: (차례) => { if (차례 === 1) 끼어든 = 판.남push({ 'a.txt': '끼어듦\n' }); } } });
    assert.equal(r.결과, '올림', JSON.stringify(r));
    assert.equal(r.다시한수, 1);
    assert.equal(받은.length, 2, '차례마다 push 바로 앞에서 센다');
    assert.equal(받은[1].앞, 끼어든, '둘째 차례는 끼어든 커밋이 바탕이다');
    assert.notEqual(받은[1].머리, 받은[0].머리);
    assert.equal(판.원격머리(), 받은[1].머리, '센 커밋이 올라갔다');
  });
  await t.test('뺀 것이 없으면 묻지 않는다', async (st) => {
    const 판 = 새판(st);
    let 부름 = 0;
    const r = await 올리기3(판, 판.워, { 관련시험돌리기: 꾸민돌리기([]), 윈도우CI확인: () => { 부름++; return { 맞음: false, 빠짐: [] }; } });
    assert.equal(r.결과, '올림', JSON.stringify(r));
    assert.equal(부름, 0);
  });
  환경되돌림확인();
});
