'use strict';

// CI 넓은 시험 — 목록·TAP 읽기·기준선 견주기만 잰다(묶음 전체를 돌리지는 않는다).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 넓은 = require('../tools/ci넓은시험.js');

test('목록 — 묶음마다 제 자리의 추적 시험만, node_modules·루트 .js·없는 파일은 뺀다', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ci넓은시험-'));
  try {
    const 추적 = ['tests/a.test.js', 'tests/b.test.mjs', 'tests/c.test.cjs', 'tests/lib/d.test.mjs', 'desktop/tests/e.test.cjs', 'desktop/tests/f.test.js',
      'desktop/tests/esm.test.mjs', 'desktop/tests/helper.mjs', 'desktop/tests/nested/ignored.test.mjs', 'desktop/tests/node_modules/ignored.test.mjs',
      'docs/마케팅/온라인마케팅지도/engagement/company/g.test.mjs', 'experiences/x/node_modules/y.test.js', 'experiences/x/h.test.js', 'tools/lib/i.test.cjs', 'tools/없음.test.js'];
    for (const p of 추적.filter((p) => p !== 'tools/없음.test.js')) { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), ''); }
    const 목록 = (묶음) => 넓은.목록(묶음, root, 추적);
    assert.deepEqual(목록('루트'), ['tests/b.test.mjs', 'tests/c.test.cjs'], '루트 .js 는 syntax-check 가 엄격하게 돈다');
    assert.deepEqual(목록('desktop'), ['desktop/tests/e.test.cjs', 'desktop/tests/esm.test.mjs'], 'desktop/package.json 처럼 CJS·ESM 시험만, helper·하위 폴더는 제외');
    assert.deepEqual(목록('회사'), ['docs/마케팅/온라인마케팅지도/engagement/company/g.test.mjs']);
    assert.deepEqual(목록('experiences'), ['experiences/x/h.test.js']);
    assert.deepEqual(목록('tools'), ['tools/lib/i.test.cjs']);
    assert.throws(() => 목록('없는묶음'), /모르는 묶음/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('실패읽기 — not ok 이름과 저장소 기준 파일을 짝짓고, 같은 줄은 한 번만', () => {
  const root = path.join(os.tmpdir(), '저장소');
  const tap = [
    'TAP version 13',
    'not ok 3 - real PostgreSQL export: deleted',
    '  ---',
    `  location: '${path.join(root, 'tests', 'pg.test.mjs').replace(/\\/g, '\\\\')}:40:3'`,
    '  ...',
    'not ok 3 - real PostgreSQL export: deleted',
    `  location: '${path.join(root, 'tests', 'pg.test.mjs').replace(/\\/g, '\\\\')}:40:3'`,
    'not ok 9 - 파일 모르는 실패',
    'not ok 10 - 할 일 # TODO',
    '# tests 10', '# pass 7', '# fail 2', '# skipped 1',
  ].join('\n');
  const r = 넓은.실패읽기(tap, root);
  assert.deepEqual(r.실패, [{ 파일: 'tests/pg.test.mjs', 시험: 'real PostgreSQL export: deleted' }, { 파일: null, 시험: '파일 모르는 실패' }]);
  assert.equal(r.시험, 10);
  assert.equal(r.실패수, 2);
  assert.equal(r.건너뜀, 1);
});

test('견주기 — 기준선 밖 실패만 새 실패, 기준선에 있는데 통과한 것은 풀린 것', () => {
  const 기준 = [{ 파일: 'tests/pg.test.mjs', 시험: 'A', 까닭: 'CI에 PostgreSQL이 없다' }, { 파일: 'tests/port.test.mjs', 시험: 'B', 까닭: '고정 포트' }];
  const r = 넓은.견주기([{ 파일: 'tests/pg.test.mjs', 시험: 'A' }, { 파일: 'tests/new.test.mjs', 시험: 'C' }], 기준);
  assert.deepEqual(r.새, [{ 파일: 'tests/new.test.mjs', 시험: 'C' }]);
  assert.deepEqual(r.남은, [{ 파일: 'tests/pg.test.mjs', 시험: 'A' }]);
  assert.deepEqual(r.풀린.map((x) => x.시험), ['B']);
  assert.deepEqual(넓은.견주기([], null), { 새: [], 남은: [], 풀린: [], 좁힐: [] });
});

test('기준선읽기 — 까닭 없는 줄은 받지 않고, 파일이 없으면 null', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ci넓은시험-'));
  try {
    const 파일 = path.join(방, '기준선.json');
    assert.equal(넓은.기준선읽기(파일), null);
    fs.writeFileSync(파일, JSON.stringify({ 묶음: { 루트: [{ 파일: 'tests/a.test.mjs', 시험: 'x', 까닭: ' ' }] } }));
    assert.throws(() => 넓은.기준선읽기(파일), /까닭/);
    fs.writeFileSync(파일, JSON.stringify({ 묶음: { 루트: [{ 파일: 'tests/a.test.mjs', 시험: 'x', 까닭: '고정 포트' }] } }));
    assert.equal(넓은.기준선읽기(파일).묶음.루트.length, 1);
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
});

test('같은 describe 안의 새 실패는 기준선의 다른 잎에 묻히지 않는다(아르곤 10-22 P1)', () => {
  const tap = [
    '# Subtest: API', '    # Subtest: 알던 실패', '    not ok 1 - 알던 실패', '      ---', "      failureType: 'testCodeFailure'", "      error: 'x'", '      ...',
    '    # Subtest: 새 실패', '    not ok 2 - 새 실패', '      ---', "      failureType: 'testCodeFailure'", "      error: 'y'", '      ...',
    'not ok 1 - API', '  ---', "  failureType: 'subtestsFailed'", '  ...',
  ].join('\n');
  const r = 넓은.실패읽기(tap);
  assert.deepEqual(r.실패.map((x) => x.시험), ['API › 알던 실패', 'API › 새 실패']);
  const 기준 = [{ 파일: '(파일 모름)', 시험: 'API › 알던 실패', 까닭: '알던 것' }];
  assert.deepEqual(넓은.견주기(r.실패, 기준).새.map((x) => x.시험), ['API › 새 실패']);
});

test('종료판정 — 기준선에 실패가 있어도 못 읽은 실패·요약 없는 실행·시험 밖 실패는 빨강(아르곤 10-22 재확인 P1)', () => {
  const 기준 = [{ 파일: 'tests/a.test.mjs', 시험: 'A', 까닭: '알던 것' }];
  const 알던 = [{ 파일: 'tests/a.test.mjs', 시험: 'A' }];
  assert.equal(넓은.종료판정({ 파일: 3, 시험: 10, 실패수: 1, 셈: 1, 종료: 1, 실패: 알던 }, 기준).코드, 0, '알던 실패뿐이면 초록');
  const 못읽음 = 넓은.종료판정({ 파일: 3, 시험: 10, 실패수: 2, 셈: 1, 종료: 1, 실패: 알던 }, 기준);
  assert.equal(못읽음.코드, 1);
  assert.match(못읽음.줄들.join('\n'), /2개 가운데 1개를 못 읽었다/);
  assert.equal(넓은.종료판정({ 파일: 3, 시험: 0, 실패수: 0, 셈: 0, 종료: 1, 실패: [] }, 기준).코드, 1, '요약 없음');
  assert.equal(넓은.종료판정({ 파일: 3, 시험: 10, 실패수: 0, 셈: 0, 종료: 1, 실패: [] }, []).코드, 1, '시험 밖 실패');
  assert.equal(넓은.종료판정({ 파일: 3, 시험: 10, 실패수: 1, 셈: 1, 종료: 1, 실패: [{ 파일: 'tests/b.test.mjs', 시험: 'B' }] }, 기준).코드, 1, '새 실패');
  // 하나도 돌지 않은 몫, 알던 실패 뒤에 숨은 취소, 신호로 멈춘 실행도 통과가 아니다(12-24)
  const 알던판 = { 파일: 3, 시험: 10, 실패수: 1, 셈: 1, 종료: 1, 실패: 알던 };
  for (const [판, 글] of [[{ 파일: 0, 시험: 0, 실패수: 0, 실패: [] }, /하나도 없다/], [{ ...알던판, 취소: 1 }, /취소된 시험 1개/], [{ ...알던판, 종료: null }, /신호로 멈췄다/]]) {
    const r = 넓은.종료판정(판, 기준);
    assert.equal(r.코드, 1); assert.match(r.줄들.join('\n'), 글);
  }
});

test('기준선줄이기 — 그 run에서 통과한 줄만 빠지고, 새 실패는 안 들어오고, 후보 없는 묶음은 그대로다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ci넓은시험-'));
  try {
    const 파일 = path.join(방, '기준선.json');
    fs.writeFileSync(파일, JSON.stringify({ 묶음: {
      루트: [{ 파일: 'tests/a.test.mjs', 시험: 'A', 까닭: 'ffmpeg 없음' }, { 파일: 'tests/b.test.mjs', 시험: 'B', 까닭: 'ffmpeg 없음' }],
      회사: [{ 파일: 'x/c.test.mjs', 시험: 'C', 까닭: '포트' }],
    } }));
    const 받은 = { 루트: [{ 파일: 'tests/a.test.mjs', 시험: 'A' }, { 파일: 'tests/새.test.mjs', 시험: '새 실패' }] };
    const r = 넓은.기준선줄이기(7, { 받은, 파일 });
    assert.deepEqual(r.뺀, { 루트: 1 });
    const 새 = JSON.parse(fs.readFileSync(파일, 'utf8'));
    assert.deepEqual(새.묶음.루트.map((x) => x.시험), ['A'], 'B는 통과해 빠지고, 새 실패는 들어오지 않는다');
    assert.deepEqual(새.묶음.회사.map((x) => x.시험), ['C'], '후보가 없는 묶음은 못 본 것이라 그대로');
    assert.equal(새.묶음.루트[0].까닭, 'ffmpeg 없음', '남는 줄의 까닭은 그대로');
    assert.equal(새.줄인run, 7);
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
});

test('파일째 죽은 시험 — 그 파일 앞에 찍힌 stderr에서 오류 줄을 찾아 오류로 삼고 출력으로 붙인다', () => {
  const root = path.join(os.tmpdir(), '저장소');
  const tap = [
    'TAP version 13',
    '# a의 잡음',
    '# Subtest: 잘 도는 시험',
    'ok 1 - 잘 도는 시험',
    '# node:internal/modules/cjs/loader:1564',
    "# Error: Cannot find module '../../SYNK-talk/lib/x.js'",
    '#     at Module._resolveFilename (node:internal/modules/cjs/loader:1564:15)',
    '# Node.js v24.21.0',
    '# Subtest: tests/b.test.mjs',
    'not ok 2 - tests/b.test.mjs',
    '  ---', "  error: 'test failed'", '  ...',
    '# tests 2', '# pass 1', '# fail 1',
  ].join('\n');
  const [x] = 넓은.실패읽기(tap, root).실패;
  assert.equal(x.시험, 'tests/b.test.mjs');
  assert.equal(x.오류, "Error: Cannot find module '../../SYNK-talk/lib/x.js'");
  assert.deepEqual(x.출력, ['node:internal/modules/cjs/loader:1564', "Error: Cannot find module '../../SYNK-talk/lib/x.js'"], '앞 파일의 잡음·스택·Node 판 줄은 빼고');
  const 그냥 = 넓은.실패읽기(['not ok 1 - tests/c.test.mjs', '  ---', "  error: 'test failed'", '  ...', '# tests 1', '# fail 1'].join('\n'), root).실패[0];
  assert.equal(그냥.오류, 'test failed', 'stderr가 없으면 그대로');
  assert.equal(그냥.출력, undefined);
});

test('파일째 기준선 줄은 그 파일의 실패를 모두 덮고, 파일이 안 죽고 안의 시험만 깨지면 좁힐 줄로 알린다', () => {
  const 기준 = [{ 파일: 'tests/b.test.mjs', 시험: 'tests/b.test.mjs', 까닭: '형제 저장소 없음' }, { 파일: 'tests/c.test.mjs', 시험: 'tests/c.test.mjs', 까닭: '포트' }];
  const r = 넓은.견주기([{ 파일: 'tests/b.test.mjs', 시험: '안의 시험' }, { 파일: 'tests/d.test.mjs', 시험: 'tests/d.test.mjs' }], 기준);
  assert.deepEqual(r.새.map((x) => x.파일), ['tests/d.test.mjs'], '파일째 줄이 없는 파일은 그대로 새 실패');
  assert.deepEqual(r.남은.map((x) => x.시험), ['안의 시험']);
  assert.deepEqual(r.좁힐.map((x) => x.파일), ['tests/b.test.mjs']);
  assert.deepEqual(r.풀린.map((x) => x.파일), ['tests/c.test.mjs'], '실패가 하나도 없는 파일만 풀린다');
  assert.deepEqual(넓은.견주기([{ 파일: 'tests/b.test.mjs', 시험: 'tests/b.test.mjs' }], 기준).좁힐, [], '여전히 파일째 죽으면 좁히지 않는다');
});

test('기준선줄이기 — 파일째 줄은 그 run에서 실제로 깨진 안의 시험으로 좁히고, 다른 파일의 새 실패는 들이지 않는다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ci넓은시험-'));
  try {
    const 파일 = path.join(방, '기준선.json');
    fs.writeFileSync(파일, JSON.stringify({ 묶음: { 루트: [
      { 파일: 'tests/b.test.mjs', 시험: 'tests/b.test.mjs', 까닭: '형제 저장소 없음' },
      { 파일: 'tests/c.test.mjs', 시험: 'tests/c.test.mjs', 까닭: '포트' },
      { 파일: 'tests/e.test.mjs', 시험: 'tests/e.test.mjs', 까닭: '모듈 없음' },
    ] } }));
    const 받은 = { 루트: [{ 파일: 'tests/b.test.mjs', 시험: '안의 시험', 오류: 'Expected 1' }, { 파일: 'tests/e.test.mjs', 시험: 'tests/e.test.mjs' }, { 파일: 'tests/새.test.mjs', 시험: '새 실패' }] };
    const r = 넓은.기준선줄이기(9, { 받은, 파일, 날: '2026-10-22' });
    assert.deepEqual(r.뺀, { 루트: 1 });
    assert.deepEqual(r.좁힌, { 루트: 1 });
    const 새 = JSON.parse(fs.readFileSync(파일, 'utf8')).묶음.루트;
    assert.deepEqual(새.map((x) => `${x.파일} ${x.시험}`), ['tests/b.test.mjs 안의 시험', 'tests/e.test.mjs tests/e.test.mjs']);
    assert.equal(새[0].까닭, '2026-10-22 run 9에서 파일째 죽던 것이 풀린 뒤 남은 실패 — Expected 1');
    assert.equal(새[1].까닭, '모듈 없음', '여전히 파일째 죽는 줄은 까닭 그대로');
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
});

test('자산받기 — 출시 목록의 해시·크기와 맞을 때만 놓고, 있는 파일은 건드리지 않고, 다르면 놓지 않는다', async () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ci넓은시험-'));
  try {
    const 바이트 = Buffer.from('glTF 가짜'), 해시 = require('node:crypto').createHash('sha256').update(바이트).digest('hex');
    const 목록 = path.join(방, 'experiences/korean-racing/qa/package-manifest.json');
    fs.mkdirSync(path.dirname(목록), { recursive: true });
    fs.writeFileSync(목록, JSON.stringify({ files: [{ path: 'assets/car.glb', bytes: 바이트.length, sha256: 해시 }, { path: 'assets/coastal-rocks-v6.glb', bytes: 3, sha256: 'a'.repeat(64) }] }));
    const 부른 = [];
    const 받기 = async (url) => { 부른.push(url); return { ok: true, status: 200, arrayBuffer: async () => 바이트 }; };
    const 줄들 = await 넓은.공개자산받기('experiences', { root: 방, 받기 });
    assert.match(줄들[0], /^받음 — experiences\/korean-racing\/assets\/car\.glb/);
    assert.match(줄들[1], /^✗ 못 받음 — .*coastal-rocks-v6\.glb: 출시 목록과 다르다/);
    assert.deepEqual(fs.readFileSync(path.join(방, 'experiences/korean-racing/assets/car.glb')), 바이트);
    assert.equal(fs.existsSync(path.join(방, 'experiences/korean-racing/assets/coastal-rocks-v6.glb')), false);
    assert.ok(부른.every((url) => url.startsWith('https://raw.githubusercontent.com/unmet23-lab/synk-policy/main/try/racing/assets/')));
    assert.match((await 넓은.공개자산받기('experiences', { root: 방, 받기 }))[0], /^있음/, '있는 파일은 다시 받지 않는다');
    assert.deepEqual(await 넓은.공개자산받기('회사', { root: 방, 받기 }), [], '받을 것이 없는 묶음');
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
});

test('자산받기 — 원본 서버가 잠깐 못 주면 쉬었다 다시 묻고, 없는 파일은 한 번만 묻는다', async () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ci넓은시험-'));
  try {
    const 바이트 = Buffer.from('glTF 가짜'), 해시 = require('node:crypto').createHash('sha256').update(바이트).digest('hex');
    const 목록 = path.join(방, 'experiences/korean-racing/qa/package-manifest.json');
    fs.mkdirSync(path.dirname(목록), { recursive: true });
    fs.writeFileSync(목록, JSON.stringify({ files: ['assets/car.glb', 'assets/coastal-rocks-v6.glb'].map((path) => ({ path, bytes: 바이트.length, sha256: 해시 })) }));
    const 돌리기 = async (답들) => {
      const 쉰 = [], 부른 = [];
      const 받기 = async (url) => {
        부른.push(`${new URL(url).host.split('.')[0]} ${url.split('/').pop()}`);
        const 답 = 답들.shift() ?? 200;
        if (답 instanceof Error) throw 답;
        return { ok: 답 === 200 || Buffer.isBuffer(답), status: Buffer.isBuffer(답) ? 200 : 답, arrayBuffer: async () => (Buffer.isBuffer(답) ? 답 : 바이트) };
      };
      const 줄들 = await 넓은.공개자산받기('experiences', { root: 방, 받기, 쉬기: async (ms) => { 쉰.push(ms); } });
      return { 줄들, 쉰, 부른 };
    };
    const 없음 = await 돌리기([404, 503, 503, 503, 503]);
    assert.match(없음.줄들[0], /^✗ 못 받음 — .*car\.glb: HTTP 404/);
    assert.match(없음.줄들[1], /^✗ 못 받음 — .*coastal-rocks-v6\.glb: HTTP 503/, '끝내 못 주면 그대로 알린다');
    assert.deepEqual(없음.부른, ['raw car.glb', ...['raw', 'synk', 'raw', 'synk'].map((곳) => `${곳} coastal-rocks-v6.glb`)], '원본이 막히면 같은 파일이 실린 synk.im에 번갈아 묻는다');
    assert.deepEqual(없음.쉰, [5000, 10000, 15000]);
    const 잠깐 = await 돌리기([503, new TypeError('fetch failed'), 429]);
    assert.match(잠깐.줄들[0], /^받음 — .*car\.glb/);
    assert.match(잠깐.줄들[1], /^받음 — .*coastal-rocks-v6\.glb/);
    assert.deepEqual(잠깐.부른, [...['raw', 'synk', 'raw', 'synk'].map((곳) => `${곳} car.glb`), 'raw coastal-rocks-v6.glb']);
    for (const p of ['car.glb', 'coastal-rocks-v6.glb']) fs.rmSync(path.join(방, 'experiences/korean-racing/assets', p));
    const 늦은공개 = await 돌리기([503, 404, 200, 503, Buffer.from('옛것'), 200]);
    assert.deepEqual(늦은공개.부른, ['car.glb', 'coastal-rocks-v6.glb'].flatMap((p) => ['raw', 'synk', 'raw'].map((곳) => `${곳} ${p}`)), 'synk.im에 아직 없거나 옛것이면 원본에 마저 묻는다');
    assert.ok(늦은공개.줄들.slice(0, 2).every((줄) => 줄.startsWith('받음')));
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
});

test('자산받기 — WORLD git 밖 자산은 한 벌이 다 맞을 때만 놓고, 하나라도 다르면 한 벌째 놓지 않는다', async () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ci넓은시험-'));
  try {
    const 해시 = (b) => require('node:crypto').createHash('sha256').update(b).digest('hex');
    const 옷감 = Buffer.from('png 가짜'), 마을 = Buffer.from('{"parts":[]}'), 조각 = Buffer.from('glb 가짜');
    const 목록 = path.join(방, 'experiences/synk-world-app/qa/git-outside-assets.json');
    fs.mkdirSync(path.dirname(목록), { recursive: true });
    fs.writeFileSync(목록, JSON.stringify({
      textiles: { files: [{ path: 'wool-colour.png', bytes: 옷감.length, sha256: 해시(옷감) }] },
      district: { files: [{ path: 'townwide-merged.json', bytes: 마을.length, sha256: 해시(마을) }, { path: 'townwide-merged-ring-phone.glb', bytes: 3, sha256: 'b'.repeat(64) }] },
    }));
    const 받기 = async (url) => ({ ok: true, status: 200, arrayBuffer: async () => (url.endsWith('.png') ? 옷감 : url.endsWith('.json') ? 마을 : 조각) });
    const 줄들 = await 넓은.공개자산받기('experiences', { root: 방, 받기 });
    assert.ok(줄들.some((줄) => /^받음 — experiences\/synk-world-home\/assets\/avatar-textiles-v1\/wool-colour\.png/.test(줄)));
    assert.deepEqual(fs.readFileSync(path.join(방, 'experiences/synk-world-home/assets/avatar-textiles-v1/wool-colour.png')), 옷감);
    assert.ok(줄들.some((줄) => /^✗ 못 받음 — .*townwide-merged-ring-phone\.glb: 출시 목록과 다르다/.test(줄)));
    assert.ok(줄들.includes('✗ 한 벌을 다 받지 못해 놓지 않았다 — experiences/synk-town/assets/district'));
    assert.equal(fs.existsSync(path.join(방, 'experiences/synk-town/assets/district')), false, '맞은 townwide-merged.json도 놓지 않아 시험이 이름 대고 건너뛴다');
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
});

test('몫 — 나눈 몫을 모으면 빠지거나 겹친 파일이 없고, 틀린 꼴은 통째로 돌지 않고 멈춘다', () => {
  const 파일들 = Array.from({ length: 11 }, (_, i) => `a/${i}.test.js`);
  for (const 수 of [1, 2, 3, 4]) {
    const 몫들 = Array.from({ length: 수 }, (_, i) => 넓은.몫고르기(파일들, 넓은.몫읽기(`${i + 1}/${수}`)));
    assert.deepEqual(몫들.flat().sort(), [...파일들].sort());
    assert.ok(Math.max(...몫들.map((x) => x.length)) - Math.min(...몫들.map((x) => x.length)) <= 1);
  }
  assert.deepEqual(넓은.몫읽기(null), { 번: 1, 수: 1 }, '몫을 안 주면 전부 돈다');
  for (const 글 of ['', '0/3', '4/3', '1', 'a/b', '1/3 ', '-1/3']) assert.throws(() => 넓은.몫읽기(글), /--몫은/, 글);
});

test('몫 — 이 몫이 돌리지 않은 파일의 기준선 줄은 견주지 않고, 파일을 모르는 줄은 남긴다', () => {
  const 줄 = (파일) => ({ 파일, 시험: 't', 까닭: 'x' });
  assert.deepEqual(넓은.몫기준([줄('a.test.js'), 줄('b.test.js'), 줄(null)], ['a.test.js']), [줄('a.test.js'), 줄(null)]);
  assert.deepEqual(넓은.몫기준(undefined, ['a.test.js']), []);
});

test('후보모으기 — 나눠 돈 묶음은 몫이 다 있을 때만 합치고, 하나라도 빠지면 그 묶음은 견주지 않는다', () => {
  const 실패 = (파일) => ({ 파일, 시험: 't', 오류: 'e' });
  const 경고 = console.warn; console.warn = () => {};
  try {
    assert.deepEqual(넓은.후보모으기([
      { 묶음: 'experiences', 몫: '2/2', 완전: true, 실패: [실패('b')] }, { 묶음: 'experiences', 몫: '1/2', 완전: true, 실패: [실패('a')] },
      { 묶음: '루트', 몫: '1/2', 완전: true, 실패: [실패('c')] },
      { 묶음: 'tools', 실행: { 파일: 3, 시험: 9, 통과: 8, 실패수: 1, 취소: 0, 건너뜀: 0 }, 실패: [실패('d')] }, // 나누기 전에 돈 run의 후보에는 몫과 「완전」이 없다
    ]), { experiences: [실패('a'), 실패('b')], tools: [실패('d')] });
    // 못 본 시험을 통과로 치지 않는다: 끝까지 못 간 몫, 나눈 수가 섞인 후보, 같은 몫이 둘인 후보
    for (const 후보들 of [
      [{ 묶음: 'desktop', 완전: false, 실패: [] }], [{ 묶음: 'desktop', 실패: [] }],
      ...[{ 취소: 1 }, { 시험: 0, 통과: 0 }, { 실패수: 1 }].map((x) => [{ 묶음: 'desktop', 실행: { 파일: 3, 시험: 9, 통과: 9, 실패수: 0, 취소: 0, 건너뜀: 0, ...x }, 실패: [] }]), // 옛 후보는 적힌 수로 가린다
      [{ 묶음: 'desktop', 몫: '1/2', 완전: true, 실패: [] }, { 묶음: 'desktop', 몫: '2/3', 완전: true, 실패: [] }],
      [{ 묶음: 'desktop', 몫: '1/2', 완전: true, 실패: [] }, { 묶음: 'desktop', 몫: '1/2', 완전: true, 실패: [] }, { 묶음: 'desktop', 몫: '2/2', 완전: true, 실패: [] }],
    ]) assert.deepEqual(넓은.후보모으기(후보들), {}, JSON.stringify(후보들));
    assert.deepEqual(넓은.후보모으기([{ 묶음: 'desktop', 완전: true, 실행: { 취소: 0 }, 실패: [실패('e')] }]), { desktop: [실패('e')] });
  } finally { console.warn = 경고; }
});
