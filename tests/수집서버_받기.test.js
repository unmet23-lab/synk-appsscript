'use strict';
// 수집 서버 받기(12-03) — tools/수집서버/받기.cjs가 예비 노드 exports/에서 새 파일만 읽어 지금 PC 자리에 두는지 본다.
// 설계: docs/수집서버_24시간_설계.md 6-11. 서버 대신 임시 폴더를, ssh 대신 가짜 실행 파일(이 PC의 파이썬으로 같은 원격 원문을 돌림)을 끼운다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const 받기모듈 = path.join(REPO, 'tools', '수집서버', '받기.cjs');
const { 받기, 원격원문, 인자읽기, 넣기 } = require(받기모듈);
const 그록 = require(path.join(REPO, 'tools', 'lib', 'grok-contests.cjs'));
const python = process.platform === 'win32' ? 'python' : 'python3';
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
// 공모 보고서의 PC 이름: 공모 지도가 읽는 report-<본문 sha256>.json.
const 공모이름 = (본문) => `report-${sha256(본문)}.json`;

// 가짜 ssh: 넘겨받은 인자와 원격 원문의 짐(mode · rels)을 적고, 원격 명령이 맞으면 이 PC의 파이썬으로 원문을 돌린다. 'fail'이면 ssh처럼 255로 끝난다.
const 가짜원문 = `'use strict';
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const [log, how, ...ssh] = process.argv.slice(2);
const input = fs.readFileSync(0, 'utf8');
const m = /b64decode\\('([A-Za-z0-9+/=]+)'\\)/.exec(input);
const payload = m ? JSON.parse(Buffer.from(m[1], 'base64').toString('utf8')) : {};
fs.appendFileSync(log, JSON.stringify({ ssh, mode: payload.mode, rels: payload.rels }) + '\\n');
if (how === 'fail') { process.stderr.write('ssh: connect to host port 22: Connection timed out\\n'); process.exit(255); }
if (ssh[ssh.length - 1] !== 'python3 -I -') process.exit(254);
const r = spawnSync(${JSON.stringify(python)}, ['-I', '-'], { input, encoding: 'utf8' });
process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || ''); process.exit(r.status === null ? 1 : r.status);
`;

function 판(바탕 = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-receive-test-'));
  const 원격뿌리 = path.join(dir, 'server', 'exports');
  const pc = path.join(dir, 'pc');
  const 열쇠 = path.join(dir, 'key'), 알려진 = path.join(dir, 'known'), 가짜 = path.join(dir, 'fake-ssh.js'), 기록 = path.join(dir, 'ssh.log');
  fs.writeFileSync(열쇠, 'not a key');
  fs.writeFileSync(알려진, 'synk-argon-standby ssh-ed25519 AAAA');
  fs.writeFileSync(가짜, 가짜원문);
  const put = (rel, body) => {
    const f = path.join(원격뿌리, ...rel.split('/'));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, body);
    return f;
  };
  const 옵션 = (how = 'ok', 더 = {}) => ({
    상태파일: path.join(pc, 'state', '받기상태.json'), 공모폴더: path.join(pc, 'grants'), path뿌리: path.join(pc, 'path자료'), 수요뿌리: path.join(pc, '수요스캔'), 오리진뿌리: path.join(pc, '오리진'),
    원격뿌리, 주소: async () => '203.0.113.5', ssh: { 명령: process.execPath, 앞인자: [가짜, 기록, how] }, 열쇠, 알려진, 시한ms: 60000, ...바탕, ...더,
  });
  const 부름 = () => (fs.existsSync(기록) ? fs.readFileSync(기록, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const 상태 = () => JSON.parse(fs.readFileSync(path.join(pc, 'state', '받기상태.json'), 'utf8'));
  return { dir, pc, put, 옵션, 부름, 상태, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

function 나무(dir, 앞 = '') {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? 나무(path.join(dir, e.name), 앞 + e.name + '/') : [앞 + e.name])).sort();
}

const 항목 = (더 = {}) => ({
  title: '제5회 AI 영상 공모전', organizer: '예시재단', edition: '', noticeId: '', video: true,
  discoveryUrl: 'https://example.org/contest/5', officialUrl: 'https://example.org/contest/5',
  ai: { status: 'allowed', url: 'https://example.org/contest/5', quote: 'AI 생성 영상 출품 가능' },
  deadline: { date: '2026-12-20', kst: '', url: 'https://example.org/contest/5', quote: '12월 20일 마감' },
  deliverables: { items: ['영상'], url: '', quote: '' }, rights: '', ...더,
});
const 공모 = (finder, 더 = {}) => JSON.stringify({
  schema: 'synk-grok-contests-v1', reportId: `2026-12-03_1030-${finder}`, finder, reports: ['수집 서버 contest 2026-12-03 10:30'], items: [항목()], ...더,
}, null, 2) + '\n';
const 글 = (f) => fs.readFileSync(f, 'utf8');

test('새 파일만 받아 지금 PC 자리에 두고, 글 이름 앞에 서버_를 붙이며, 오리진 스냅샷이 아닌 벤치마킹 파일과 쓰는 중인 임시 파일은 받지 않는다', async () => {
  const t = 판();
  try {
    const 공모본 = 공모('sol');
    t.put('contest/report-20261203-1030-server-sol.json', 공모본);
    t.put('info/2026-12-03/서버_path-gpt-0230.md', '# PATH 조사\n');
    t.put('content/2026-12-03/demand-grok-1930.md', '# 콘텐츠\n');
    t.put('benchmark/2026-12-03/서버_bench-0900.md', '# 벤치마킹\n');
    t.put('info/2026-12-03/.서버_path-gpt-0300.md.4242.ab12.tmp', '반쯤 쓴 것');
    const 셋 = ['contest/report-20261203-1030-server-sol.json', 'content/2026-12-03/demand-grok-1930.md', 'info/2026-12-03/서버_path-gpt-0230.md'];

    const r1 = await 받기(t.옵션());
    assert.equal(r1.코드, 0, r1.알림.join('\n'));
    assert.deepEqual(r1.요약.받음.map((x) => x.rel).sort(), [...셋].sort());
    assert.equal(글(path.join(t.pc, 'grants', '그록공모전', 공모이름(공모본))), 공모본, '공모 보고서는 본문 sha256 이름으로, 본문은 그대로');
    assert.deepEqual(그록.보고서읽기(path.join(t.pc, 'grants')).map((r) => [r.reportId, r.finder, r.items.length]), [['2026-12-03_1030-sol', 'sol', 1]],
      'PC 공모 지도의 보고서 읽기가 받은 보고서를 읽는다');
    assert.equal(글(path.join(t.pc, 'path자료', '2026-12-03', '서버_path-gpt-0230.md')), '# PATH 조사\n', '이미 서버_로 시작하면 두 번 붙이지 않는다');
    assert.equal(글(path.join(t.pc, '수요스캔', '2026-12-03', '서버_demand-grok-1930.md')), '# 콘텐츠\n', '서버_가 없으면 붙인다');
    assert.deepEqual(나무(t.pc).filter((f) => !f.startsWith('state/')), [
      `grants/그록공모전/${공모이름(공모본)}`, 'path자료/2026-12-03/서버_path-gpt-0230.md', '수요스캔/2026-12-03/서버_demand-grok-1930.md',
    ], '벤치마킹 · 임시 파일 · 임시 이름은 PC에 남지 않는다');
    assert.deepEqual(Object.keys(t.상태().received).sort(), [...셋].sort());
    assert.equal(t.상태().received['contest/report-20261203-1030-server-sol.json'].자리, path.join(t.pc, 'grants', '그록공모전', 공모이름(공모본)));

    const r2 = await 받기(t.옵션());
    assert.equal(r2.코드, 0);
    assert.deepEqual(r2.요약.받음, []);
    const 부름 = t.부름();
    assert.deepEqual(부름.map((c) => c.mode), ['list', 'read', 'list'], '두 번째는 목록만 읽는다');
    assert.deepEqual([...부름[1].rels].sort(), [...셋].sort());
    const a = 부름[0].ssh;
    assert.deepEqual(a.slice(-2), ['synk@203.0.113.5', 'python3 -I -'], 'synk 사용자, sudo 없이 읽기 원문만');
    for (const o of ['BatchMode=yes', 'StrictHostKeyChecking=yes', 'HostKeyAlias=synk-argon-standby', 'CheckHostIP=no']) assert.ok(a.includes(o), o);
    assert.ok(a.some((x) => x.startsWith('UserKnownHostsFile=')) && a.includes('-i'));

    t.put('info/2026-12-04/서버_path-gpt-0230.md', '# 다음 날\n');
    const r3 = await 받기(t.옵션());
    assert.deepEqual(r3.요약.받음.map((x) => x.rel), ['info/2026-12-04/서버_path-gpt-0230.md']);
    assert.deepEqual(t.부름().at(-1).rels, ['info/2026-12-04/서버_path-gpt-0230.md'], '새 파일 하나만 본문을 읽는다');
    assert.equal(fs.existsSync(path.join(t.pc, 'state', '받기상태.json.lock')), false, '잠금은 풀고 끝난다');
  } finally {
    t.done();
  }
});

test('같은 이름이 PC에 이미 있으면 덮지 않는다: 크기와 sha256이 같을 때만 이미있음이고, 다르면 EXISTS_DIFFERENT로 한 번 알린다', async () => {
  const t = 판();
  try {
    const 공모본 = 공모('grok');
    t.put('info/2026-12-03/서버_path-gpt-0230.md', '# 서버 판\n');
    t.put('info/2026-12-03/서버_path-gpt-1430.md', '# 서버 판 B\n');
    t.put('content/2026-12-03/서버_demand-grok-1930.md', '# 같은 글\n');
    t.put('contest/report-20261203-1030-server-grok.json', 공모본);
    const pc = {
      반쯤: path.join(t.pc, 'path자료', '2026-12-03', '서버_path-gpt-0230.md'), // 크기가 다르다(반쯤 쓴 사본 꼴) → 본문을 읽지 않고 알린다
      다른글: path.join(t.pc, 'path자료', '2026-12-03', '서버_path-gpt-1430.md'), // 크기는 같고 내용이 다르다 → 본문을 받아 견주고 알린다
      같은글: path.join(t.pc, '수요스캔', '2026-12-03', '서버_demand-grok-1930.md'), // 똑같다 → 이미있음
      공모: path.join(t.pc, 'grants', '그록공모전', 공모이름(공모본)), // 같은 본문의 보고서 → 이미있음
    };
    const 처음 = { 반쯤: '# 서버', 다른글: '# 서버 판 C\n', 같은글: '# 같은 글\n', 공모: 공모본 };
    for (const [k, f] of Object.entries(pc)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 처음[k]); }

    const r = await 받기(t.옵션());
    assert.equal(r.코드, 3, r.알림.join('\n'));
    for (const [k, f] of Object.entries(pc)) assert.equal(글(f), 처음[k], `${k}: PC 파일은 그대로`);
    assert.deepEqual(r.요약.이미있음.map((x) => x.rel).sort(), ['content/2026-12-03/서버_demand-grok-1930.md', 'contest/report-20261203-1030-server-grok.json']);
    assert.deepEqual(r.요약.받음, []);
    assert.deepEqual(Object.fromEntries(r.요약.꼴틀림.map((x) => [x.rel, x.까닭])), {
      'info/2026-12-03/서버_path-gpt-0230.md': 'EXISTS_DIFFERENT', 'info/2026-12-03/서버_path-gpt-1430.md': 'EXISTS_DIFFERENT',
    });
    const 부름 = t.부름();
    assert.deepEqual(부름.map((c) => c.mode), ['list', 'read']);
    assert.deepEqual([...부름[1].rels].sort(), ['content/2026-12-03/서버_demand-grok-1930.md', 'contest/report-20261203-1030-server-grok.json', 'info/2026-12-03/서버_path-gpt-1430.md'],
      '크기가 다른 같은 이름은 본문을 읽지 않는다');
    const 받은 = t.상태().received;
    assert.deepEqual([받은['info/2026-12-03/서버_path-gpt-0230.md'].결과, 받은['info/2026-12-03/서버_path-gpt-1430.md'].까닭], ['꼴틀림', 'EXISTS_DIFFERENT']);
    assert.deepEqual([받은['contest/report-20261203-1030-server-grok.json'].결과, 받은['contest/report-20261203-1030-server-grok.json'].자리], ['이미있음', pc.공모]);
    assert.equal(fs.readdirSync(path.dirname(pc.공모)).length, 1, '같은 본문의 보고서를 하나 더 두지 않는다');

    const r2 = await 받기(t.옵션());
    assert.equal(r2.코드, 0, '같은 충돌은 다시 알리지 않는다');
    assert.deepEqual(t.부름().at(-1).mode, 'list');

    // 넣기: 크기와 sha256이 같을 때만 이미있음, 다르면 덮지 않고 다름. 새 이름에는 임시 파일 없이 온전한 본문만 남긴다.
    assert.equal(넣기(pc.같은글, Buffer.from('# 같은 글\n')), '이미있음');
    assert.equal(넣기(pc.같은글, Buffer.from('# 다른 글\n')), '다름');
    assert.equal(넣기(pc.반쯤, Buffer.from('# 서버 판\n')), '다름');
    assert.deepEqual([글(pc.같은글), 글(pc.반쯤)], ['# 같은 글\n', '# 서버']);
    const 새 = path.join(t.pc, 'fresh', 'new.md');
    assert.equal(넣기(새, Buffer.from('새것')), '받음');
    assert.equal(글(새), '새것');
    assert.deepEqual(fs.readdirSync(path.dirname(새)), ['new.md']);
  } finally {
    t.done();
  }
});

test('같은 본문의 공모 보고서는 서버 이름이 달라도 PC에 한 번만 들어가고, 공모 지도의 보고서 읽기가 읽는다', async () => {
  const t = 판();
  try {
    const 본 = 공모('sol');
    t.put('contest/report-20261203-1030-server-sol.json', 본);
    t.put('contest/report-20261203-1030-server-sol-2.json', 본);
    const r = await 받기(t.옵션());
    assert.equal(r.코드, 0, r.알림.join('\n'));
    assert.deepEqual([r.요약.받음.length, r.요약.이미있음.length], [1, 1]);
    assert.deepEqual([...r.요약.받음, ...r.요약.이미있음].map((x) => x.rel).sort(), ['contest/report-20261203-1030-server-sol-2.json', 'contest/report-20261203-1030-server-sol.json']);
    assert.deepEqual(나무(path.join(t.pc, 'grants')), [`그록공모전/${공모이름(본)}`]);
    assert.deepEqual(그록.보고서읽기(path.join(t.pc, 'grants')).map((x) => x.reportId), ['2026-12-03_1030-sol']);
  } finally {
    t.done();
  }
});

test('넣기: 하드 링크가 안 되는 곳에서도 임시 이름에 다 쓴 뒤 이름을 바꾸고, 쓰다 멈추면 제 이름에 아무것도 남기지 않는다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-put-'));
  const 원래 = { linkSync: fs.linkSync, writeFileSync: fs.writeFileSync };
  const 모자람 = () => Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
  try {
    // 하드 링크가 막힌 곳(FAT · 일부 공유 폴더). 제 이름에 바로 쓰다가 멈추면 반쯤 쓴 파일이 남으므로, 제 이름에는 쓰지 않아야 한다.
    const a = path.join(dir, 'a', '서버_a-0100.md');
    fs.linkSync = () => { throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' }); };
    fs.writeFileSync = (file, data, ...rest) => {
      if (path.resolve(String(file)) === path.resolve(a)) { 원래.writeFileSync(file, data.subarray(0, 3), ...rest); throw 모자람(); }
      return 원래.writeFileSync(file, data, ...rest);
    };
    assert.equal(넣기(a, Buffer.from('# 온전한 본문\n')), '받음');
    assert.equal(글(a), '# 온전한 본문\n');
    assert.deepEqual(fs.readdirSync(path.dirname(a)), ['서버_a-0100.md'], '임시 파일이 남지 않는다');
    assert.equal(넣기(a, Buffer.from('# 다른 본문 끝\n')), '다름', '링크가 막혀도 같은 이름은 덮지 않는다');
    assert.equal(넣기(a, Buffer.from('# 온전한 본문\n')), '이미있음');
    assert.equal(글(a), '# 온전한 본문\n');
    // 임시 파일을 다 쓴 사이에 다른 쪽이 같은 이름을 만들었으면 이름 바꾸기로 덮지 않는다.
    const c = path.join(dir, 'c', '서버_c-0300.md');
    fs.linkSync = () => { 원래.writeFileSync(c, '다른 쪽이 먼저 둔 것'); throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' }); };
    assert.equal(넣기(c, Buffer.from('# 받은 본문\n')), '다름');
    assert.equal(글(c), '다른 쪽이 먼저 둔 것');
    assert.deepEqual(fs.readdirSync(path.dirname(c)), ['서버_c-0300.md']);

    // 임시 파일을 쓰다 자리가 모자라 멈추면 제 이름에는 아무것도 없고 임시 파일도 지운다(다음 회차가 다시 받는다).
    fs.linkSync = 원래.linkSync;
    fs.writeFileSync = (file, data, ...rest) => {
      if (path.basename(String(file)).startsWith('.받기-')) { 원래.writeFileSync(file, data.subarray(0, 3), ...rest); throw 모자람(); }
      return 원래.writeFileSync(file, data, ...rest);
    };
    const b = path.join(dir, 'b', '서버_b-0200.md');
    assert.throws(() => 넣기(b, Buffer.from('# 끝까지 못 쓴 본문\n')), /ENOSPC/);
    fs.writeFileSync = 원래.writeFileSync;
    assert.deepEqual(fs.readdirSync(path.dirname(b)), [], '반쯤 쓴 파일이 제 이름에도 임시 이름에도 남지 않는다');
    assert.equal(넣기(b, Buffer.from('# 끝까지 쓴 본문\n')), '받음');
    assert.equal(글(b), '# 끝까지 쓴 본문\n');
  } finally {
    Object.assign(fs, 원래);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('공모 보고서가 보고서 읽기 꼴 검사에 걸리면 넣지 않고 끝 코드 3으로 알리며, 한 번만 알린다', async () => {
  const t = 판();
  try {
    const 맞는것 = 공모('sol');
    t.put('contest/report-20261203-1030-server-sol.json', 맞는것);
    t.put('contest/report-20261203-1100-server-grok.json', 공모('grok', { schema: 'other' }));
    t.put('contest/report-20261203-1130-server-gemini.json', 공모('gemini', { items: [항목({ title: '' })] }));
    t.put('contest/report-20261203-1200-server-grok.json', 공모('grok', { items: [항목({ ai: undefined })] }));
    t.put('contest/report-20261203-1230-server-grok.json', 공모('grok', { reportId: 'server-latest' }));
    t.put('contest/report-20261203-1300-server-grok.json', '{"schema": "synk-grok-contests-v1",');
    t.put('contest/report-latest.json', 공모('sol'));
    t.put('info/2026-12-03/서버_bin-0100.md', Buffer.from([0x23, 0x00, 0x41]));
    t.put('info/2026-13-01/서버_path-gpt-0230.md', '# 없는 날\n');
    let 링크 = false;
    try { fs.symlinkSync(path.join(t.dir, 'key'), path.join(t.dir, 'server', 'exports', 'contest', 'report-20261203-1400-server-sol.json')); 링크 = true; } catch (e) { if (!['EPERM', 'EACCES'].includes(e.code)) throw e; }

    const r = await 받기(t.옵션());
    assert.equal(r.코드, 3);
    assert.deepEqual(나무(path.join(t.pc, 'grants')), [`그록공모전/${공모이름(맞는것)}`], '꼴이 맞는 보고서만 들어간다');
    assert.deepEqual(Object.fromEntries(r.요약.꼴틀림.map((x) => [x.rel, x.까닭])), {
      'contest/report-20261203-1100-server-grok.json': 'REPORT_INVALID',
      'contest/report-20261203-1130-server-gemini.json': 'REPORT_INVALID',
      'contest/report-20261203-1200-server-grok.json': 'ITEM_AI',
      'contest/report-20261203-1230-server-grok.json': 'REPORT_ID',
      'contest/report-20261203-1300-server-grok.json': 'REPORT_INVALID',
      'contest/report-latest.json': 'NAME',
      'info/2026-12-03/서버_bin-0100.md': 'BINARY',
      'info/2026-13-01/서버_path-gpt-0230.md': 'DATE_FOLDER',
      ...(링크 && { 'contest/report-20261203-1400-server-sol.json': 'LINK' }),
    });
    assert.match(r.알림.join('\n'), new RegExp(`꼴이 틀린 파일 ${링크 ? 9 : 8}개는 넣지 않았습니다`));
    assert.equal(fs.existsSync(path.join(t.pc, 'path자료')), false);

    const r2 = await 받기(t.옵션());
    assert.equal(r2.코드, 0, '같은 파일은 다시 알리지 않는다');
    assert.deepEqual(r2.요약.꼴틀림, []);
    assert.equal(t.부름().at(-1).mode, 'list');
    assert.equal(t.상태().received['contest/report-latest.json'].결과, '꼴틀림');
  } finally {
    t.done();
  }
});

test('한 번에 받는 크기 상한을 넘는 것은 다음 회차로 미루고, 파일 하나의 상한을 넘는 것은 본문을 읽지 않고 알린다', async () => {
  const t = 판({ 상한바이트: 1000, 파일상한: 600 });
  try {
    const 이름 = (n) => `info/2026-12-03/서버_path-gpt-${n}.md`;
    for (const n of ['0100', '0200', '0300']) t.put(이름(n), '#'.repeat(399) + '\n');
    const r1 = await 받기(t.옵션());
    assert.equal(r1.코드, 0);
    assert.deepEqual(r1.요약.받음.map((x) => x.rel), [이름('0100'), 이름('0200')]);
    assert.equal(r1.요약.다음에, 1);
    const r2 = await 받기(t.옵션());
    assert.deepEqual(r2.요약.받음.map((x) => x.rel), [이름('0300')]);
    assert.equal(r2.요약.다음에, 0);

    t.put('content/2026-12-03/서버_big-0400.md', 'x'.repeat(700));
    const r3 = await 받기(t.옵션());
    assert.equal(r3.코드, 3);
    assert.deepEqual(r3.요약.꼴틀림, [{ rel: 'content/2026-12-03/서버_big-0400.md', 까닭: 'TOO_LARGE' }]);
    assert.equal(t.부름().at(-1).mode, 'list', '상한을 넘는 파일은 본문을 읽지 않는다');
    await assert.rejects(받기(t.옵션('ok', { 파일상한: 2000 })), /LIMIT_INVALID/, '파일 하나의 상한은 한 번의 상한보다 클 수 없다');
  } finally {
    t.done();
  }
});

test('서버에 못 붙으면 끝 코드 2이고 받은 목록과 PC 자리를 건드리지 않는다', async () => {
  const t = 판();
  try {
    t.put('info/2026-12-03/서버_path-gpt-0230.md', '# PATH\n');
    const r1 = await 받기(t.옵션('fail'));
    assert.equal(r1.코드, 2);
    assert.match(r1.알림.join('\n'), /예비 노드에 붙지 못했습니다\(SSH_FAILED\)/);
    const r2 = await 받기(t.옵션('ok', { 주소: async () => { throw new Error('GCE_READ_FAILED 403'); } }));
    assert.equal(r2.코드, 2);
    assert.match(r2.알림.join('\n'), /예비 노드 주소를 읽지 못했습니다/);
    const r3 = await 받기(t.옵션('ok', { 열쇠: path.join(t.dir, 'no-key') }));
    assert.equal(r3.코드, 2);
    assert.match(r3.알림.join('\n'), /SSH_FILE_MISSING/);
    const r4 = await 받기(t.옵션('ok', { 원격뿌리: path.join(t.dir, 'key') }));
    assert.equal(r4.코드, 1, '붙었지만 내보내기 꼴이 아니면 그 밖의 실패');
    assert.match(r4.알림.join('\n'), /수집 서버 내보내기를 읽지 못했습니다\(EXPORTS_NOT_FOLDER\)/);
    assert.deepEqual(나무(t.pc), [], '받은 목록 · 잠금 · PC 자리 모두 그대로');
  } finally {
    t.done();
  }
});

test('--확인은 받을 것만 보이고 받지도, 받은 목록을 쓰지도 않는다. 내보내기 폴더가 아직 없으면 받을 것 없음으로 끝난다', async () => {
  const t = 판(), 빈 = 판();
  try {
    t.put('info/2026-12-03/서버_path-gpt-0230.md', '# PATH\n');
    t.put('contest/report-x.json', '{}');
    const r = await 받기(t.옵션('ok', { 확인: true }));
    assert.equal(r.코드, 3, '이름 꼴이 틀린 파일은 확인에서도 알린다');
    assert.deepEqual(r.요약.받을것, [{ rel: 'info/2026-12-03/서버_path-gpt-0230.md', 자리: path.join(t.pc, 'path자료', '2026-12-03', '서버_path-gpt-0230.md'), 크기: 7 }]);
    assert.deepEqual(r.요약.꼴틀림, [{ rel: 'contest/report-x.json', 까닭: 'NAME' }]);
    assert.deepEqual(t.부름().map((c) => c.mode), ['list'], '본문을 읽지 않는다');
    assert.equal(fs.existsSync(t.pc), false, 'PC 쪽에 아무것도 만들지 않는다(잠금 · 받은 목록 포함)');

    const 없음 = await 받기(빈.옵션());
    assert.equal(없음.코드, 0);
    assert.equal(없음.요약.없음, true);
    assert.deepEqual(나무(빈.pc), []);

    assert.deepEqual(인자읽기([]), { 확인: false });
    assert.deepEqual(인자읽기(['--확인']), { 확인: true });
    for (const 틀린 of [['--확인', '--확인'], ['--check'], ['--실행'], ['constructor']]) assert.throws(() => 인자읽기(틀린), /USAGE/, 틀린.join(' '));
    const cli = spawnSync(process.execPath, [받기모듈, '--모름'], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
    assert.equal(cli.status, 1);
    assert.match(cli.stderr, /쓰임: node tools\/수집서버\/받기\.cjs \[--확인\]/);
  } finally {
    t.done();
    빈.done();
  }
});

test('원격 원문은 서버에 쓰지 않고, 정해진 네 칸만 읽으며, 링크 · 위로 가는 경로 · 상한을 넘는 본문은 돌려주지 않는다', () => {
  const 원문 = 원격원문({ mode: 'list', root: '/srv/synk-collect/exports' });
  assert.match(원문, /^FLAGS = os\.O_RDONLY \| getattr\(os, 'O_NOFOLLOW', 0\)/m);
  assert.doesNotMatch(원문, /O_WRONLY|O_RDWR|O_CREAT|O_TRUNC|O_APPEND|open\([^)]*['"][wax+]|os\.(remove|unlink|rename|replace|mkdir|makedirs|rmdir|chmod|chown|symlink|link|truncate|utime|write)\b|shutil|subprocess|sudo/);
  assert.match(원문, /^KINDS = \{'benchmark': 2, 'contest': 1, 'content': 2, 'info': 2\}$/m);
  assert.equal((원문.match(/__PAYLOAD__/g) || []).length, 0);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-remote-'));
  try {
    const root = path.join(dir, 'exports');
    const 돌림 = (짐) => {
      const r = spawnSync(python, ['-I', '-'], { input: 원격원문({ root, ...짐 }), encoding: 'utf8', windowsHide: true, timeout: 60000 });
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(r.stdout);
    };
    assert.deepEqual(돌림({ mode: 'list' }), { present: false, entries: [] });
    const put = (rel, body) => { const f = path.join(root, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
    put('contest/report-20261203-1030-server-sol.json', '{}');
    put('contest/sub/deep.json', 'x');
    put('info/2026-12-03/서버_a-0100.md', 'a'.repeat(40));
    put('info/2026-12-03/서버_b-0200.md', 'b'.repeat(40));
    put('info/stray.md', 's');
    put('info/2026-12-03/.서버_c-0300.md.1.tmp', 'c');
    put('benchmark/2026-12-03/서버_bench-0900.md', 'n');
    put('../outside.md', 'o');
    const 목록 = 돌림({ mode: 'list' });
    assert.deepEqual(목록.entries.map((e) => [e.rel, e.type, e.size]), [
      ['benchmark/2026-12-03/서버_bench-0900.md', 'file', 1], ['contest/report-20261203-1030-server-sol.json', 'file', 2], ['contest/sub', 'folder', 0],
      ['info/2026-12-03/서버_a-0100.md', 'file', 40], ['info/2026-12-03/서버_b-0200.md', 'file', 40], ['info/stray.md', 'file', 1],
    ]);
    const 본문 = 돌림({ mode: 'read', fileLimit: 100, cap: 60, rels: ['info/2026-12-03/서버_a-0100.md', 'info/2026-12-03/서버_b-0200.md', '../outside.md', 'info/../../outside.md', 'benchmark/../서버_bench-0900.md', 'other/2026-12-03/서버_x-0900.md', 'info/2026-12-03/서버_gone-0400.md'] }).files;
    assert.equal(Buffer.from(본문[0].body, 'base64').toString(), 'a'.repeat(40));
    assert.deepEqual(본문.slice(1).map((x) => x.error), ['OVER_CAP', 'BAD_PATH', 'BAD_PATH', 'BAD_PATH', 'BAD_PATH', 'GONE']);
    assert.ok(본문.slice(1).every((x) => x.body === undefined));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('원격 원문: 파일 링크와 위 폴더(칸 · 날짜) 링크는 read에 바로 넘겨도 본문을 돌려주지 않는다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-remote-link-'));
  try {
    const root = path.join(dir, 'exports'), 밖 = path.join(dir, 'outside');
    const put = (f, body) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
    put(path.join(root, 'info', '2026-12-03', '서버_a-0100.md'), 'a'.repeat(10));
    put(path.join(밖, '2026-12-05', '서버_x-0600.md'), '내보내기 밖의 글');
    try {
      fs.symlinkSync(path.join(root, 'info', '2026-12-03', '서버_a-0100.md'), path.join(root, 'info', '2026-12-03', '서버_link-0500.md'), 'file');
      fs.symlinkSync(path.join(밖, '2026-12-05'), path.join(root, 'info', '2026-12-05'), 'dir');
      fs.symlinkSync(밖, path.join(root, 'content'), 'dir');
    } catch (e) {
      if (!['EPERM', 'EACCES', 'ENOTSUP'].includes(e.code)) throw e;
      t.skip(`이 PC에서는 링크를 만들 수 없다(${e.code})`);
      return;
    }
    const r = spawnSync(python, ['-I', '-'], {
      input: 원격원문({ root, mode: 'read', fileLimit: 100, cap: 1000, rels: ['info/2026-12-03/서버_a-0100.md', 'info/2026-12-03/서버_link-0500.md', 'info/2026-12-05/서버_x-0600.md', 'content/2026-12-05/서버_x-0600.md'] }),
      encoding: 'utf8', windowsHide: true, timeout: 60000,
    });
    assert.equal(r.status, 0, r.stderr);
    const 본문 = JSON.parse(r.stdout).files;
    assert.equal(Buffer.from(본문[0].body, 'base64').toString(), 'a'.repeat(10), '링크가 없는 길은 읽는다');
    assert.deepEqual(본문.slice(1).map((x) => [x.rel, x.error]), [
      ['info/2026-12-03/서버_link-0500.md', 'LINK'], ['info/2026-12-05/서버_x-0600.md', 'LINK'], ['content/2026-12-05/서버_x-0600.md', 'LINK'],
    ]);
    assert.ok(본문.slice(1).every((x) => x.body === undefined && x.sha256 === undefined), '링크 너머의 본문은 돌려주지 않는다');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
