'use strict';
// 수집 서버 받기(12-03, 12-04 고침) — tools/수집서버/받기.cjs가 자동화 노드 synk-auto-1(옛 예비 노드) exports/의 파일마다 회차마다 지금 PC 자리를 보고
// 끝 · 받을것 · 충돌 · 꼴틀림 · 못봄을 정해, 받을 것만 PC 일이 읽는 자리에 두는지 본다.
// 설계: docs/수집서버_24시간_설계.md 6-11. 서버 대신 임시 폴더를, ssh 대신 가짜 실행 파일(이 PC의 파이썬으로 같은 원격 원문을 돌림)을 끼운다.
// 받기 예약 스크립트(tools/수집서버/받기예약.ps1)는 pwsh로 돌리되 예약 명령을 가짜로 바꿔 끼워, 진짜 예약은 읽지도 바꾸지도 않는다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const 받기모듈 = path.join(REPO, 'tools', '수집서버', '받기.cjs');
const { 받기, 원격원문, 인자읽기, 넣기, 할일, PC상태읽기, 자리정하기, 검사판 } = require(받기모듈);
const 그록 = require(path.join(REPO, 'tools', 'lib', 'grok-contests.cjs'));
const { acquireLock } = require(path.join(REPO, 'tools', 'lib', 'backup-primitives.cjs'));
const python = process.platform === 'win32' ? 'python' : 'python3';
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
// 공모 보고서의 PC 이름: 공모 지도가 읽는 report-<본문 sha256>.json.
const 공모이름 = (본문) => `report-${sha256(본문)}.json`;
// 시험이 잠시 바꿔 끼우는 fs 함수의 진짜(시험이 끝나면 되돌린다). 받기.cjs도 fs 모듈 객체를 거쳐 부르므로 바꿔 끼운 것을 쓴다.
const 진짜 = Object.fromEntries(['openSync', 'writeSync', 'linkSync', 'mkdirSync', 'mkdtempSync', 'writeFileSync', 'lstatSync', 'fstatSync', 'unlinkSync'].map((k) => [k, fs[k]]));
const 오류 = (code, 뜻 = '') => Object.assign(new Error(`${code}: ${뜻}`), { code });
const 같은자리 = (a, b) => path.resolve(String(a)) === path.resolve(b);

// 가짜 ssh: 넘겨받은 인자와 원격 원문의 짐(mode · rels)을 적고, 원격 명령이 맞으면 이 PC의 파이썬으로 원문을 돌린다. 'fail'이면 ssh처럼 255로 끝난다.
// 'race=<base64 JSON { file, body }>'이면 목록을 낸 뒤(본문을 읽기 전에) 그 서버 파일을 다른 본문으로 고치고 수정 시각을 2분 뒤로 옮긴다.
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
if (how.startsWith('race=') && payload.mode === 'list') {
  const { file, body } = JSON.parse(Buffer.from(how.slice(5), 'base64').toString('utf8'));
  fs.writeFileSync(file, body);
  const later = new Date(Date.now() + 120e3);
  fs.utimesSync(file, later, later);
}
process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || ''); process.exit(r.status === null ? 1 : r.status);
`;

function 판(바탕 = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-receive-test-'));
  const 원격뿌리 = path.join(dir, 'server', 'exports');
  const pc = path.join(dir, 'pc');
  const 상태파일 = path.join(pc, 'state', '받기상태.json');
  const 열쇠 = path.join(dir, 'key'), 알려진 = path.join(dir, 'known'), 가짜 = path.join(dir, 'fake-ssh.js'), 기록 = path.join(dir, 'ssh.log');
  fs.writeFileSync(열쇠, 'not a key');
  fs.writeFileSync(알려진, 'synk-auto ssh-ed25519 AAAA');
  fs.writeFileSync(가짜, 가짜원문);
  const put = (rel, body) => {
    const f = path.join(원격뿌리, ...rel.split('/'));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, body);
    return f;
  };
  const 옵션 = (how = 'ok', 더 = {}) => ({
    상태파일, 잠금파일: path.join(pc, 'state', '받기.lock'),
    공모폴더: path.join(pc, 'grants'), path뿌리: path.join(pc, 'path자료'), 수요뿌리: path.join(pc, '수요스캔'), 라디오뿌리: path.join(pc, '라디오소재'), 오리진뿌리: path.join(pc, '오리진'),
    원격뿌리, 주소: async () => '203.0.113.5', ssh: { 명령: process.execPath, 앞인자: [가짜, 기록, how] }, 열쇠, 알려진, 시한ms: 60000, ...바탕, ...더,
  });
  const 부름 = () => (fs.existsSync(기록) ? fs.readFileSync(기록, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const 상태 = () => JSON.parse(fs.readFileSync(상태파일, 'utf8'));
  return { dir, pc, 상태파일, put, 옵션, 부름, 상태, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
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

test('라디오 소재(exports/radio/)는 수요스캔이 아니라 라디오 자리로 받고, 서버_를 붙인다. 같은 이름의 카드 JSON도 같은 자리로 받는다', async () => {
  const t = 판();
  try {
    const 카드JSON = JSON.stringify({ schema: 'synk-collect-radio/v1', job: 'content-radio-gpt', answer: { report: '', unavailable: [], cards: [] } }) + '\n';
    t.put('radio/2026-12-04/서버_content-radio-gpt-0730.md', '# 라디오 본론\n');
    t.put('radio/2026-12-04/서버_content-radio-gpt-0730.json', 카드JSON);
    t.put('radio/2026-12-04/content-radio-grok-1130.md', '# 라디오 도화선\n');
    t.put('content/2026-12-04/서버_content-grok-0630-0630.md', '# 콘텐츠\n');
    const r = await 받기(t.옵션());
    assert.equal(r.코드, 0, r.알림.join('\n'));
    assert.deepEqual(나무(t.pc).filter((f) => !f.startsWith('state/')), [
      '라디오소재/2026-12-04/서버_content-radio-gpt-0730.json', '라디오소재/2026-12-04/서버_content-radio-gpt-0730.md',
      '라디오소재/2026-12-04/서버_content-radio-grok-1130.md', '수요스캔/2026-12-04/서버_content-grok-0630-0630.md',
    ], '라디오 소재는 수요 · 초보 판단이 읽는 수요스캔에 섞이지 않는다');
    assert.equal(글(path.join(t.pc, '라디오소재', '2026-12-04', '서버_content-radio-grok-1130.md')), '# 라디오 도화선\n');
    assert.equal(글(path.join(t.pc, '라디오소재', '2026-12-04', '서버_content-radio-gpt-0730.json')), 카드JSON);
    assert.deepEqual(자리정하기('radio/2026-12-04/a.md', { 라디오뿌리: 'R' }).자리, path.join('R', '2026-12-04', '서버_a.md'));
    assert.deepEqual(자리정하기('radio/2026-12-04/a.json', { 라디오뿌리: 'R' }).자리, path.join('R', '2026-12-04', '서버_a.json'));
    assert.deepEqual(자리정하기('content/2026-12-04/a.json', { 수요뿌리: 'S' }), { 틀림: 'NAME' }, 'JSON은 라디오 자리에서만 받는다');
    assert.deepEqual(자리정하기('radio/2026-12-04/x/a.md', { 라디오뿌리: 'R' }), { 틀림: 'PLACE' });
  } finally { t.done(); }
});

test('라디오 카드 JSON이 꼴(synk-collect-radio/v1, answer.cards 배열)에 맞지 않으면 PC에 두지 않고 BAD_JSON으로 알린다(스키마 이름만 맞고 카드 배열이 없어도)', async () => {
  const t = 판();
  try {
    const 틀린것 = {
      '서버_content-radio-grok-1130.json': '{"schema": "다른 꼴"}\n',
      '서버_content-radio-muse-1600.json': '{깨진\n',
      // 스키마 이름은 맞지만 answer.cards가 없거나(answer째 없음 포함) 배열이 아니다(4회차 GE3).
      '서버_content-radio-gpt-0730.json': '{"schema": "synk-collect-radio/v1", "answer": {"report": "", "unavailable": []}}\n',
      '서버_content-radio-gpt-0800.json': '{"schema": "synk-collect-radio/v1", "answer": {"cards": {"0": {"title": "카드"}}}}\n',
      '서버_content-radio-gpt-0830.json': '{"schema": "synk-collect-radio/v1", "answer": {"cards": "[]"}}\n',
      '서버_content-radio-gpt-0900.json': '{"schema": "synk-collect-radio/v1", "answer": null}\n',
      '서버_content-radio-gpt-0930.json': '{"schema": "synk-collect-radio/v1", "cards": []}\n',
      '서버_content-radio-gpt-1000.json': 'null\n',
    };
    for (const [이름, 본] of Object.entries(틀린것)) t.put(`radio/2026-12-04/${이름}`, 본);
    const r = await 받기(t.옵션());
    assert.equal(r.코드, 3, r.알림.join('\n'));
    assert.deepEqual(r.요약.꼴틀림.map((x) => [x.rel, x.까닭]).sort(), Object.keys(틀린것).map((n) => [`radio/2026-12-04/${n}`, 'BAD_JSON']).sort());
    assert.deepEqual(나무(t.pc).filter((f) => !f.startsWith('state/')), []);
  } finally { t.done(); }
});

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
    const 상 = t.상태();
    assert.equal(상.schemaVersion, 2);
    assert.deepEqual(Object.keys(상.캐시).sort(), [...셋].sort(), '받은 파일마다 서버 신원 → 본문 해시를 캐시로 둔다');
    assert.deepEqual(Object.keys(상.캐시['contest/report-20261203-1030-server-sol.json']).sort(), ['sha256', '검사', '검사판', '수정', '크기']);
    assert.equal(상.캐시['contest/report-20261203-1030-server-sol.json'].sha256, sha256(공모본));
    assert.deepEqual([상.충돌, 상.꼴틀림, 상.못봄], [{}, {}, {}]);

    const r2 = await 받기(t.옵션());
    assert.equal(r2.코드, 0);
    assert.deepEqual([r2.요약.받음, r2.요약.끝], [[], 3], '두 번째는 목록과 지금 PC 자리만 보고 끝난다');
    const 부름 = t.부름();
    assert.deepEqual(부름.map((c) => c.mode), ['list', 'read', 'list'], '두 번째는 목록만 읽는다');
    assert.deepEqual([...부름[1].rels].sort(), [...셋].sort());
    const a = 부름[0].ssh;
    assert.deepEqual(a.slice(-2), ['synk@203.0.113.5', 'python3 -I -'], 'synk 사용자, sudo 없이 읽기 원문만');
    for (const o of ['BatchMode=yes', 'StrictHostKeyChecking=yes', 'HostKeyAlias=synk-auto', 'CheckHostIP=no']) assert.ok(a.includes(o), o);
    assert.ok(a.some((x) => x.startsWith('UserKnownHostsFile=')) && a.includes('-i'));

    t.put('info/2026-12-04/서버_path-gpt-0230.md', '# 다음 날\n');
    const r3 = await 받기(t.옵션());
    assert.deepEqual(r3.요약.받음.map((x) => x.rel), ['info/2026-12-04/서버_path-gpt-0230.md']);
    assert.deepEqual(t.부름().at(-1).rels, ['info/2026-12-04/서버_path-gpt-0230.md'], '새 파일 하나만 본문을 읽는다');
    assert.deepEqual(fs.readdirSync(path.join(t.pc, 'state')), ['받기상태.json'], '잠금은 풀고 끝난다');
  } finally {
    t.done();
  }
});

test('PC 자리에 다른 파일이 있으면 덮지 않고 충돌로 한 번만 알리며(끝 코드 3은 새로 알린 회차에만), 같은 파일이면 이미있음이다. PC 쪽 파일이 또 바뀌면 다시 알리고, 사람이 자리를 비우면 다음 회차가 받는다', async () => {
  const t = 판();
  try {
    const 공모본 = 공모('grok');
    const 반쯤rel = 'info/2026-12-03/서버_path-gpt-0230.md', 다른rel = 'info/2026-12-03/서버_path-gpt-1430.md';
    const 같은rel = 'content/2026-12-03/서버_demand-grok-1930.md', 공모rel = 'contest/report-20261203-1030-server-grok.json';
    t.put(반쯤rel, '# 서버 판\n');
    t.put(다른rel, '# 서버 판 B\n');
    t.put(같은rel, '# 같은 글\n');
    t.put(공모rel, 공모본);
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
    assert.deepEqual(r.요약.이미있음.map((x) => x.rel).sort(), [같은rel, 공모rel].sort());
    assert.deepEqual(r.요약.받음, []);
    assert.deepEqual(r.요약.꼴틀림, [], '충돌은 서버 파일의 꼴틀림이 아니다');
    assert.deepEqual([...r.요약.충돌].sort((x, y) => (x.rel < y.rel ? -1 : 1)), [{ rel: 반쯤rel, 자리: pc.반쯤 }, { rel: 다른rel, 자리: pc.다른글 }]);
    assert.match(r.알림.join('\n'), /PC 자리에 다른 파일이 있어 2개는 받지 않았습니다\(덮지 않음\)\. 그 파일을 치우면 다음 회차가 받습니다/);
    assert.equal(r.요약.새알림, 2);
    const 부름 = t.부름();
    assert.deepEqual(부름.map((c) => c.mode), ['list', 'read']);
    assert.deepEqual([...부름[1].rels].sort(), [같은rel, 공모rel, 다른rel].sort(), '크기가 다른 같은 이름은 본문을 읽지 않는다');
    const 상 = t.상태();
    assert.deepEqual(상.충돌[반쯤rel], { 자리: pc.반쯤, 꼴: '보통', 크기: Buffer.byteLength('# 서버'), sha256: null, 때: 상.충돌[반쯤rel].때 },
      '알린 지문은 PC 쪽 파일의 자리 · 꼴 · 크기(크기가 서버 파일과 다르면 본문을 읽지 않는다)');
    assert.equal(상.충돌[다른rel].sha256, sha256('# 서버 판 C\n'), '크기가 같으면 sha256까지 지문에 넣는다');
    assert.deepEqual(Object.keys(상.캐시).sort(), [같은rel, 공모rel, 다른rel].sort(), '본문을 읽은 것만 캐시에 남는다');
    assert.equal(fs.readdirSync(path.dirname(pc.공모)).length, 1, '같은 본문의 보고서를 하나 더 두지 않는다');

    const r2 = await 받기(t.옵션());
    assert.equal(r2.코드, 0, '같은 충돌은 다시 알리지 않는다');
    assert.deepEqual([r2.알림, r2.요약.새알림, r2.요약.충돌.length], [[], 0, 2], '서 있는 충돌은 요약에만 남는다');
    assert.equal(t.부름().at(-1).mode, 'list', '본문을 아는 충돌은 다시 읽지 않는다');

    // 사람이 반쯤 쓴 사본을 치웠고, 다른 글은 또 고쳤다(지문이 바뀜): 치운 자리는 받고(3회차 GD7), 바뀐 충돌은 다시 알린다.
    fs.rmSync(pc.반쯤);
    fs.writeFileSync(pc.다른글, '# 서버 판 D\n');
    const r3 = await 받기(t.옵션());
    assert.equal(r3.코드, 3, r3.알림.join('\n'));
    assert.deepEqual(r3.요약.받음.map((x) => x.rel), [반쯤rel], '비운 자리는 받는다');
    assert.equal(글(pc.반쯤), '# 서버 판\n');
    assert.deepEqual(r3.요약.충돌, [{ rel: 다른rel, 자리: pc.다른글 }]);
    assert.match(r3.알림.join('\n'), /PC 자리에 다른 파일이 있어 1개는 받지 않았습니다/);
    assert.equal(글(pc.다른글), '# 서버 판 D\n', '바뀐 충돌도 덮지 않는다');
    assert.deepEqual(t.부름().at(-1).rels, [반쯤rel]);
    assert.deepEqual(Object.keys(t.상태().충돌), [다른rel]);
    fs.rmSync(pc.다른글);
    const r4 = await 받기(t.옵션());
    assert.equal(r4.코드, 0, r4.알림.join('\n'));
    assert.deepEqual([r4.요약.다시, r4.요약.받음.map((x) => x.rel), r4.요약.충돌], [[다른rel], [다른rel], []]);
    assert.equal(글(pc.다른글), '# 서버 판 B\n');
    assert.deepEqual(t.상태().충돌, {});

    // 넣기: 크기와 sha256이 같을 때만 이미있음, 다르면 덮지 않고 다름. 새 이름에는 임시 파일 없이 온전한 본문만 남긴다.
    assert.equal(넣기(pc.같은글, Buffer.from('# 같은 글\n')), '이미있음');
    assert.equal(넣기(pc.같은글, Buffer.from('# 다른 글\n')), '다름');
    assert.equal(넣기(pc.다른글, Buffer.from('# 서버 판 C\n')), '다름');
    assert.deepEqual([글(pc.같은글), 글(pc.다른글)], ['# 같은 글\n', '# 서버 판 B\n']);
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

test('넣기: 임시 이름에 다 쓴 뒤 하드 링크로 제 이름을 붙이고, 하드 링크가 안 되는 곳은 배타 만들기로 쓴다. 확인과 붙이기 사이에 다른 쪽이 만든 같은 이름은 덮지 않으며, 쓰다 멈추면 제 이름에 아무것도 남기지 않는다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-put-'));
  const 모자람 = () => 오류('ENOSPC', 'no space left on device, write');
  const 링크막힘 = () => { throw 오류('EPERM', 'operation not permitted, link'); };
  try {
    // 하드 링크가 막힌 곳(FAT · 일부 공유 폴더): 배타 만들기로 제 이름에 쓴다.
    const a = path.join(dir, 'a', '서버_a-0100.md');
    fs.linkSync = 링크막힘;
    assert.equal(넣기(a, Buffer.from('# 온전한 본문\n')), '받음');
    assert.equal(글(a), '# 온전한 본문\n');
    assert.deepEqual(fs.readdirSync(path.dirname(a)), ['서버_a-0100.md'], '임시 파일이 남지 않는다');
    assert.equal(넣기(a, Buffer.from('# 다른 본문 끝\n')), '다름', '링크가 막혀도 같은 이름은 덮지 않는다');
    assert.equal(넣기(a, Buffer.from('# 온전한 본문\n')), '이미있음');
    assert.equal(글(a), '# 온전한 본문\n');

    // 마지막 확인이 끝난 뒤, 제 이름을 붙이는 순간에 다른 쪽이 같은 이름을 만든다. 붙이기(하드 링크 · 배타 만들기)는 같은 이름이 있으면
    // 실패해야 하고, 견주어 다름(같은 본문이면 이미있음)으로 돌려준다. 덮는 이름 바꾸기였다면 다른 쪽 파일이 사라진다.
    for (const 길 of ['링크', '배타']) {
      const c = path.join(dir, 'c-' + 길, '서버_c-0300.md'), c2 = path.join(dir, 'c-' + 길, '서버_c-0310.md');
      const 끼어들기 = [[c, '다른 쪽이 먼저 둔 것'], [c2, '# 같은 본문\n']];
      let 끼어듦 = 0;
      const 붙이기전 = (to) => { for (const [f, 본] of 끼어들기) if (같은자리(to, f)) { 끼어듦 += 1; 진짜.writeFileSync(f, 본); } };
      if (길 === '링크') {
        fs.linkSync = (from, to) => { 붙이기전(to); return 진짜.linkSync(from, to); };
      } else {
        fs.linkSync = 링크막힘;
        fs.openSync = (p, flags, ...rest) => { if (flags === 'wx') 붙이기전(p); return 진짜.openSync(p, flags, ...rest); };
      }
      assert.equal(넣기(c, Buffer.from('# 받은 본문\n')), '다름', 길);
      assert.equal(글(c), '다른 쪽이 먼저 둔 것', `${길}: 다른 쪽이 만든 파일을 덮지 않는다`);
      assert.equal(넣기(c2, Buffer.from('# 같은 본문\n')), '이미있음', `${길}: 끼어든 것이 같은 본문이면 이미있음`);
      assert.equal(끼어듦, 2, `${길}: 확인과 붙이기 사이에 다른 쪽이 같은 이름을 만들었다`);
      assert.deepEqual(fs.readdirSync(path.dirname(c)).sort(), ['서버_c-0300.md', '서버_c-0310.md'], `${길}: 임시 파일이 남지 않는다`);
      Object.assign(fs, 진짜);
    }

    // 배타 만들기로 쓰다 자리가 모자라 멈추면(제 이름에 반쪽이 생긴 뒤) 이 호출이 만든 그 파일을 지우고 오류를 올린다(3회차 GA4).
    const d = path.join(dir, 'd', '서버_d-0400.md');
    let 잡은fd = null, 반쪽 = null;
    fs.linkSync = 링크막힘;
    fs.openSync = (p, flags, ...rest) => { const fd = 진짜.openSync(p, flags, ...rest); if (flags === 'wx' && 같은자리(p, d)) 잡은fd = fd; return fd; };
    fs.writeSync = (fd, buf, ...rest) => {
      if (fd !== 잡은fd) return 진짜.writeSync(fd, buf, ...rest);
      진짜.writeSync(fd, buf, 0, 3);
      반쪽 = fs.statSync(d).size;
      throw 모자람();
    };
    assert.throws(() => 넣기(d, Buffer.from('# 쓰다 멈춘 본문\n')), /ENOSPC/);
    assert.equal(반쪽, 3, '멈춘 때 제 이름에 반쪽이 있었다(모의가 쓰는 도중에 멈췄다)');
    assert.deepEqual(fs.readdirSync(path.dirname(d)), [], '제 이름에도 임시 이름에도 남지 않는다');
    Object.assign(fs, 진짜); // fd 번호는 다시 쓰이므로 잡은 fd의 모의를 바로 걷는다
    // 같은 이름 실패(EEXIST) 밖의 링크 오류는 올리고, 임시 파일은 지운다.
    fs.linkSync = () => { throw 오류('EACCES', 'permission denied, link'); };
    const e = path.join(dir, 'e', '서버_e-0500.md');
    assert.throws(() => 넣기(e, Buffer.from('# 막힌 링크\n')), /EACCES/);
    assert.deepEqual(fs.readdirSync(path.dirname(e)), [], '임시 파일을 지운다');
    Object.assign(fs, 진짜);

    // 임시 파일을 쓰다 자리가 모자라 멈추면 제 이름에는 아무것도 없고 임시 파일도 지운다(다음 회차가 다시 받는다).
    fs.writeFileSync = (file, data, ...rest) => {
      if (path.basename(String(file)).startsWith('.받기-')) { 진짜.writeFileSync(file, data.subarray(0, 3), ...rest); throw 모자람(); }
      return 진짜.writeFileSync(file, data, ...rest);
    };
    const b = path.join(dir, 'b', '서버_b-0200.md');
    assert.throws(() => 넣기(b, Buffer.from('# 끝까지 못 쓴 본문\n')), /ENOSPC/);
    Object.assign(fs, 진짜);
    assert.deepEqual(fs.readdirSync(path.dirname(b)), [], '반쯤 쓴 파일이 제 이름에도 임시 이름에도 남지 않는다');
    assert.equal(넣기(b, Buffer.from('# 끝까지 쓴 본문\n')), '받음');
    assert.equal(글(b), '# 끝까지 쓴 본문\n');
    assert.equal(넣기(d, Buffer.from('# 다시 쓴 본문\n')), '받음', '멈췄던 자리도 다음에는 받는다');
  } finally {
    Object.assign(fs, 진짜);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('넣기: 배타 만들기로 쓰다 멈춘 반쪽을 백신 따위가 잠시 잡아 지우기가 막히면 조금 기다렸다 다시 지운다. 끝내 못 지우면 쓰다 멈춘 오류를 그대로 올리고, 남은 반쪽은 덮지 않는다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-put-busy-'));
  // 하드 링크가 막힌 곳에서 제 이름에 3바이트를 쓴 뒤 자리가 모자라 멈춘다.
  const 쓰다멈춤 = (자리) => {
    let 잡은fd = null;
    fs.linkSync = () => { throw 오류('EPERM', 'operation not permitted, link'); };
    fs.openSync = (p, flags, ...rest) => { const fd = 진짜.openSync(p, flags, ...rest); if (flags === 'wx' && 같은자리(p, 자리)) 잡은fd = fd; return fd; };
    fs.writeSync = (fd, buf, ...rest) => {
      if (fd !== 잡은fd) return 진짜.writeSync(fd, buf, ...rest);
      진짜.writeSync(fd, buf, 0, 3);
      throw 오류('ENOSPC', 'no space left on device, write');
    };
  };
  const 지우기막힘 = (자리, 번) => {
    let 막힌 = 0;
    fs.unlinkSync = (p, ...rest) => {
      if (같은자리(p, 자리) && 막힌 < 번) { 막힌 += 1; throw 오류('EBUSY', 'resource busy or locked, unlink'); }
      return 진짜.unlinkSync(p, ...rest);
    };
    return () => 막힌;
  };
  try {
    const a = path.join(dir, 'a', '서버_a-0100.md');
    쓰다멈춤(a);
    const a막힘 = 지우기막힘(a, 2);
    assert.throws(() => 넣기(a, Buffer.from('# 쓰다 멈춘 본문\n')), /ENOSPC/);
    Object.assign(fs, 진짜);
    assert.equal(a막힘(), 2, '두 번 잡혀 있다가 풀렸다');
    assert.deepEqual(fs.readdirSync(path.dirname(a)), [], '잠시 잡혀 있던 반쪽도 지워 제 이름에 남지 않는다');
    assert.equal(넣기(a, Buffer.from('# 다시 쓴 본문\n')), '받음');

    const b = path.join(dir, 'b', '서버_b-0200.md');
    쓰다멈춤(b);
    const b막힘 = 지우기막힘(b, Infinity);
    assert.throws(() => 넣기(b, Buffer.from('# 쓰다 멈춘 본문\n')), /ENOSPC/, '지우기 오류가 아니라 쓰다 멈춘 오류를 올린다');
    Object.assign(fs, 진짜);
    assert.equal(b막힘(), 5, '다섯 번 해 보고 그만둔다');
    assert.deepEqual(fs.readdirSync(path.dirname(b)), ['서버_b-0200.md'], '끝내 못 지운 반쪽은 남는다(알려진 한계)');
    assert.equal(넣기(b, Buffer.from('# 쓰다 멈춘 본문\n')), '다름', '남은 반쪽을 덮지 않는다(받기는 충돌로 알린다)');

    // 반쪽이 잠시 잡혀 기다리는 사이 다른 쪽이 그 자리에 온전한 파일을 두면, 다시 지울 때 그 파일을 지우지 않는다.
    const c = path.join(dir, 'c', '서버_c-0300.md'), 다른쪽 = path.join(dir, 'c', '다른쪽.md');
    쓰다멈춤(c);
    let c지우기 = 0;
    fs.unlinkSync = (p, ...rest) => {
      if (!같은자리(p, c)) return 진짜.unlinkSync(p, ...rest);
      c지우기 += 1;
      if (c지우기 > 1) return 진짜.unlinkSync(p, ...rest);
      진짜.writeFileSync(다른쪽, '# 다른 쪽이 둔 온전한 본문\n');
      fs.renameSync(다른쪽, c);
      throw 오류('EBUSY', 'resource busy or locked, unlink');
    };
    assert.throws(() => 넣기(c, Buffer.from('# 쓰다 멈춘 본문\n')), /ENOSPC/);
    Object.assign(fs, 진짜);
    assert.equal(c지우기, 1, '자리의 파일이 바뀐 것을 보고 다시 지우지 않는다');
    assert.equal(글(c), '# 다른 쪽이 둔 온전한 본문\n');

    // 만든 파일의 신원을 읽지 못하면 제 이름을 지우지 않는다: 남의 파일로 바뀌었는지 가르지 못한다(GB8).
    const d = path.join(dir, 'd', '서버_d-0400.md');
    쓰다멈춤(d);
    let d지우기 = 0;
    fs.fstatSync = () => { throw 오류('EIO', 'i/o error, fstat'); };
    fs.unlinkSync = (p, ...rest) => { if (같은자리(p, d)) d지우기 += 1; return 진짜.unlinkSync(p, ...rest); };
    assert.throws(() => 넣기(d, Buffer.from('# 쓰다 멈춘 본문\n')), /EIO/);
    Object.assign(fs, 진짜);
    assert.equal(d지우기, 0);
  } finally {
    Object.assign(fs, 진짜);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('할일: 파일마다 서버 신원 · 지금 PC 자리 · 캐시만으로 끝 · 받을것 · 충돌 · 꼴틀림 · 못봄 가운데 하나를 정한다(지난 회차의 판단은 보지 않는다). PC 자리는 없음 · 보통 · 다른종류 · 못읽음으로 읽는다', () => {
  const e = { rel: 'info/2026-12-03/서버_a-0100.md', type: 'file', size: 10, mtime: '1764750000000000000' };
  const 곳 = { 칸: 'info', 이름: '서버_a-0100.md', 자리: path.join(os.tmpdir(), 'x', '서버_a-0100.md') };
  const 해시 = 'a'.repeat(64), 다른해시 = 'b'.repeat(64);
  const 캐시 = { 크기: 10, 수정: e.mtime, sha256: 해시, 검사: null };
  const 보통 = (크기, sha) => ({ 꼴: '보통', 크기, sha256: sha });
  // [이름, 서버 칸 덧, 곳 덧, PC 자리, 캐시, 기대]
  const 표 = [
    ['서버 쪽 링크', { type: 'link' }, {}, 보통(10, 해시), 캐시, { 할: '꼴틀림', 까닭: 'LINK' }],
    ['서버 쪽 폴더', { type: 'folder', size: 0 }, {}, null, undefined, { 할: '꼴틀림', 까닭: 'NOT_FILE' }],
    ['이름 꼴', {}, { 틀림: 'NAME' }, { 꼴: '없음' }, undefined, { 할: '꼴틀림', 까닭: 'NAME' }],
    ['파일 하나 상한', { size: 11 }, {}, { 꼴: '없음' }, undefined, { 할: '꼴틀림', 까닭: 'TOO_LARGE' }],
    ['본문 검사(같은 신원 · 같은 검사판의 캐시)', {}, {}, null, { ...캐시, 검사: 'BINARY', 검사판 }, { 할: '꼴틀림', 까닭: 'BINARY' }],
    ['구판(검사판 없음)이 적은 거절 캐시는 다시 받아 지금 검사기로 본다', {}, {}, null, { ...캐시, 검사: 'SCHEMA' }, { 할: '받을것' }],
    ['옛 검사판이 적은 거절 캐시도 다시 받는다', {}, {}, { 꼴: '없음' }, { ...캐시, 검사: 'SCHEMA', 검사판: 검사판 - 1 }, { 할: '받을것' }],
    ['통과 캐시는 검사판이 없어도 그대로 쓴다', {}, {}, 보통(10, 해시), 캐시, { 할: '끝' }],
    ['서버 쪽 꼴틀림이 PC 오류보다 앞', {}, { 틀림: 'NAME' }, { 꼴: '못읽음', code: 'EBUSY' }, undefined, { 할: '꼴틀림', 까닭: 'NAME' }],
    ['서버에서 고침(수정 시각이 바뀜) → 옛 검사는 쓰지 않는다', { mtime: '1764750000000000001' }, {}, { 꼴: '없음' }, { ...캐시, 검사: 'BINARY' }, { 할: '받을것' }],
    ['자리를 아직 모름(캐시 없는 공모 보고서)', {}, {}, null, undefined, { 할: '받을것' }],
    ['PC 쪽 못 읽음', {}, {}, { 꼴: '못읽음', code: 'EBUSY' }, 캐시, { 할: '못봄', code: 'EBUSY' }],
    ['자리가 빔', {}, {}, { 꼴: '없음' }, 캐시, { 할: '받을것' }],
    ['자리에 폴더 · 링크', {}, {}, { 꼴: '다른종류' }, 캐시, { 할: '충돌' }],
    ['캐시와 같은 파일', {}, {}, 보통(10, 해시), 캐시, { 할: '끝' }],
    ['캐시와 크기만 같음', {}, {}, 보통(10, 다른해시), 캐시, { 할: '충돌' }],
    ['캐시와 크기가 다름(본문은 읽지 않았다)', {}, {}, 보통(9, null), 캐시, { 할: '충돌' }],
    ['캐시 없음 · 같은 크기 → 받아 견준다', {}, {}, 보통(10, 다른해시), undefined, { 할: '받을것' }],
    ['캐시 없음 · 다른 크기', {}, {}, 보통(3, null), undefined, { 할: '충돌' }],
    ['다른 신원(크기)의 캐시는 쓰지 않는다', {}, {}, 보통(10, 다른해시), { ...캐시, 크기: 9 }, { 할: '받을것' }],
    ['깨진 캐시는 없는 것으로', {}, {}, 보통(10, 해시), { ...캐시, sha256: 'zz' }, { 할: '받을것' }],
  ];
  for (const [이름, e덧, 곳덧, PC, 캐, 기대] of 표) assert.deepEqual(할일({ ...e, ...e덧 }, { ...곳, ...곳덧 }, PC, 캐, 10), 기대, 이름);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-pc-'));
  try {
    const f = path.join(dir, 'a.md'), 크기 = Buffer.byteLength('# 본문\n');
    assert.deepEqual(PC상태읽기(f, 크기), { 꼴: '없음' });
    fs.writeFileSync(f, '# 본문\n');
    assert.deepEqual(PC상태읽기(f, 크기), { 꼴: '보통', 크기, sha256: sha256('# 본문\n') });
    assert.deepEqual(PC상태읽기(dir, 0), { 꼴: '다른종류' });
    // 다른 프로그램이 잡고 있음(EBUSY) · 크기를 본 직후 옮겨짐(ENOENT) · lstat 권한: 던지지 않고 그 파일의 모습으로 돌려준다(3회차 GD6).
    const 열기막힘 = (code) => (p, flags, ...rest) => { if (같은자리(p, f)) throw 오류(code, 'open'); return 진짜.openSync(p, flags, ...rest); };
    fs.openSync = 열기막힘('EBUSY');
    assert.deepEqual(PC상태읽기(f, 크기), { 꼴: '못읽음', code: 'EBUSY' });
    // 크기가 서버 파일과 다르면 본문을 열지 않는다(같은 파일일 수 없다) — 한 회차에 해시하는 양은 서버 파일 크기의 합을 넘지 않는다.
    assert.deepEqual(PC상태읽기(f, 크기 + 1), { 꼴: '보통', 크기, sha256: null });
    fs.openSync = 열기막힘('ENOENT');
    assert.deepEqual(PC상태읽기(f, 크기), { 꼴: '없음' });
    fs.openSync = 진짜.openSync;
    fs.lstatSync = (p, ...rest) => { if (같은자리(p, f)) throw 오류('EPERM', 'lstat'); return 진짜.lstatSync(p, ...rest); };
    assert.deepEqual(PC상태읽기(f, 크기), { 꼴: '못읽음', code: 'EPERM' });
  } finally {
    Object.assign(fs, 진짜);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('파일 울타리: PC 쪽 파일 하나를 못 보거나(다른 프로그램이 잡음) 못 넣어도(폴더를 못 만듦 · 임시 폴더 자리 모자람) 그 파일만 이번에 못 봄으로 두고 나머지는 받으며, 같은 파일을 여섯 회차 연달아 못 보면 한 번 알린다', async () => {
  const t = 판();
  try {
    const A = 'info/2026-12-03/서버_path-gpt-0230.md', D = 'content/2026-12-03/서버_demand-grok-1930.md';
    const E = 'content/2026-12-04/서버_demand-grok-0730.md', C = 'contest/report-20261204-0900-server-sol.json';
    t.put(A, '# PATH\n');
    const r1 = await 받기(t.옵션());
    assert.equal(r1.코드, 0, r1.알림.join('\n'));
    const A자리 = path.join(t.pc, 'path자료', '2026-12-03', '서버_path-gpt-0230.md');
    const E폴더 = path.join(t.pc, '수요스캔', '2026-12-04');
    // 받아 둔 A를 다른 프로그램이 잡고 있다(EBUSY). 그 사이 새 파일 D · E · C가 왔고, E는 날짜 폴더를 만들 수 없으며(EACCES),
    // C는 보고서 검사의 임시 폴더를 만들 자리가 모자라다(ENOSPC).
    fs.openSync = (p, flags, ...rest) => { if (같은자리(p, A자리)) throw 오류('EBUSY', 'resource busy or locked, open'); return 진짜.openSync(p, flags, ...rest); };
    fs.mkdirSync = (p, ...rest) => { if (같은자리(p, E폴더)) throw 오류('EACCES', 'permission denied, mkdir'); return 진짜.mkdirSync(p, ...rest); };
    fs.mkdtempSync = (앞, ...rest) => { if (path.basename(String(앞)) === 'synk-collect-receive-') throw 오류('ENOSPC', 'no space left on device, mkdtemp'); return 진짜.mkdtempSync(앞, ...rest); };
    t.put(D, '# 콘텐츠\n');
    t.put(E, '# 아침 콘텐츠\n');
    t.put(C, 공모('sol'));
    const r2 = await 받기(t.옵션());
    assert.equal(r2.코드, 0, '한 회차 못 본 것은 아직 알리지 않는다');
    assert.deepEqual(r2.요약.받음.map((x) => x.rel), [D], '못 본 파일 뒤의 새 파일도 받는다');
    // A는 목록 단계에서, C · E는 본문을 받은 뒤에 못 본다. 같은 갈래(새 것)라 칸 차례대로 공모 보고서 C를 먼저 담는다.
    assert.deepEqual(r2.요약.못봄, [{ rel: A, code: 'EBUSY', 회차: 1 }, { rel: C, code: 'ENOSPC', 회차: 1 }, { rel: E, code: 'EACCES', 회차: 1 }]);
    assert.equal(글(A자리), '# PATH\n');

    // 폴더와 임시 폴더는 풀렸고 A는 계속 잡혀 있다.
    fs.mkdirSync = 진짜.mkdirSync;
    fs.mkdtempSync = 진짜.mkdtempSync;
    const 코드들 = [];
    for (let i = 0; i < 6; i += 1) {
      const r = await 받기(t.옵션());
      코드들.push(r.코드);
      if (i === 0) assert.deepEqual(r.요약.받음.map((x) => x.rel), [C, E], '풀린 것은 다음 회차에 받는다(같은 갈래 · 같은 때라 공모 보고서가 먼저)');
      if (i === 4) {
        assert.deepEqual(r.요약.못봄, [{ rel: A, code: 'EBUSY', 회차: 6 }]);
        assert.match(r.알림.join('\n'), /PC 쪽 파일 1개를 6회차 연달아 보지 못했습니다.*: info\/2026-12-03\/서버_path-gpt-0230\.md\(EBUSY\)$/);
      }
    }
    assert.deepEqual(코드들, [0, 0, 0, 0, 3, 0], '여섯 번째 회차에 한 번만 알린다');
    assert.deepEqual([t.상태().못봄[A].회차, t.상태().못봄[A].알림], [7, true]);

    // 풀리면 그 회차에 끝으로 보고, 못 본 회차 수는 지운다.
    fs.openSync = 진짜.openSync;
    const r9 = await 받기(t.옵션());
    assert.equal(r9.코드, 0, r9.알림.join('\n'));
    assert.deepEqual([r9.요약.못봄, r9.요약.끝], [[], 4]);
    assert.deepEqual(t.상태().못봄, {});
    assert.equal(글(A자리), '# PATH\n', '잡혀 있던 파일은 그대로');
  } finally {
    Object.assign(fs, 진짜);
    t.done();
  }
});

test('받기 상태가 깨졌으면 옆 이름으로 비켜 두고 빈 상태로 이어 가며 한 번 알린다(멈추지 않는다). 읽지 못하면 받지 않고, 옛 판(schemaVersion 1)은 캐시로 쓸 수 없어 버리되 PC 파일은 건드리지 않는다', async () => {
  const t = 판();
  try {
    const 글rel = 'info/2026-12-03/서버_path-gpt-0230.md';
    const 자리 = path.join(t.pc, 'path자료', '2026-12-03', '서버_path-gpt-0230.md');
    t.put(글rel, '# PATH\n');
    const 상태 = t.상태파일, 상태폴더 = path.dirname(t.상태파일);
    const 비킨것 = () => fs.readdirSync(상태폴더).filter((n) => n.startsWith('받기상태.json.깨짐-'));
    const 깨진것들 = [
      '{"schemaVersion": 2, "캐시": {',
      '{"schemaVersion": 3, "캐시": {}, "충돌": {}, "꼴틀림": {}, "못봄": {}}',
      '{"schemaVersion": 2, "캐시": [], "충돌": {}, "꼴틀림": {}, "못봄": {}}',
      '[]',
    ];
    for (const [i, 깨진] of 깨진것들.entries()) {
      fs.mkdirSync(상태폴더, { recursive: true });
      fs.writeFileSync(상태, 깨진);
      const 미리 = await 받기(t.옵션('ok', { 확인: true }));
      assert.equal(미리.코드, 3, 깨진);
      assert.match(미리.알림.join('\n'), /받기 상태 파일이 깨졌습니다/);
      assert.equal(글(상태), 깨진, '확인은 상태 파일을 비키지 않는다');
      const r = await 받기(t.옵션());
      assert.equal(r.코드, 3, `${깨진}: 깨진 상태는 알린다`);
      assert.match(r.알림.join('\n'), /받기 상태 파일이 깨져 받기상태\.json\.깨짐-\S+\(으\)로 비켜 두고 빈 상태로 이어 갔습니다/);
      assert.equal(path.dirname(r.요약.상태깨짐), 상태폴더);
      assert.equal(글(r.요약.상태깨짐), 깨진, '깨진 파일은 지우지 않고 옆 이름으로 둔다');
      assert.equal(t.상태().schemaVersion, 2, '새 상태를 쓴다');
      assert.deepEqual(r.요약[i === 0 ? '받음' : '이미있음'].map((x) => x.rel), [글rel], '이어서 받는다(빈 캐시라 본문을 다시 읽어 견준다)');
      const r2 = await 받기(t.옵션());
      assert.deepEqual([r2.코드, r2.요약.상태깨짐, r2.알림], [0, undefined, []], '다음 회차는 다시 알리지 않는다');
    }
    assert.equal(비킨것().length, 깨진것들.length);

    // 상태 파일을 읽을 수 없으면(폴더 · 권한) 비키지 않고 이번 회차를 멈춘다(끝 코드 1). 잠금은 푼다.
    fs.rmSync(상태);
    fs.mkdirSync(상태);
    await assert.rejects(받기(t.옵션()), /STATE_UNREADABLE/);
    assert.equal(fs.existsSync(path.join(상태폴더, '받기.lock')), false, '잠금은 푼다');
    fs.rmSync(상태, { recursive: true });

    // 옛 판: 받은 목록(schemaVersion 1)은 서버 수정 시각이 없어 버린다. 붙박이 꼴틀림을 따르지 않고 지금 PC 자리와 견주며, PC 파일은 그대로다.
    const 앞때 = fs.statSync(자리).mtimeMs;
    fs.writeFileSync(상태, JSON.stringify({ schemaVersion: 1, received: { [글rel]: { 결과: '꼴틀림', 까닭: 'EXISTS_DIFFERENT', 크기: 7 } } }));
    const 옛 = await 받기(t.옵션());
    assert.equal(옛.코드, 0, 옛.알림.join('\n'));
    assert.equal(옛.요약.옛상태, true);
    assert.deepEqual(옛.요약.이미있음.map((x) => x.rel), [글rel], '지금 PC 자리와 견준다');
    assert.deepEqual([글(자리), fs.statSync(자리).mtimeMs], ['# PATH\n', 앞때], 'PC 파일은 건드리지 않는다');
    const 새 = t.상태();
    assert.deepEqual([새.schemaVersion, 새.received, Object.keys(새.캐시)], [2, undefined, [글rel]], '새 판으로 다시 쓴다');
    assert.equal(비킨것().length, 깨진것들.length, '옛 판은 깨진 것으로 비키지 않는다');
  } finally {
    t.done();
  }
});

test('받기 상태의 캐시 칸 꼴이 틀리면(sha256이 글이 아님 · 크기가 수가 아님 따위) 깨진 상태로 비켜 두고 본문을 다시 읽어 견준다: 같은 PC 파일을 충돌로 보지 않는다', async () => {
  const t = 판();
  try {
    const rel = 'info/2026-12-03/서버_path-gpt-0230.md';
    t.put(rel, '# PATH\n');
    assert.equal((await 받기(t.옵션())).코드, 0);
    const 상 = t.상태(), 캐 = 상.캐시[rel];
    const 틀린것들 = [
      { ...캐, sha256: [캐.sha256] }, // 맞는 해시 하나를 담은 배열(4회차 GL4)
      { ...캐, sha256: 캐.sha256.toUpperCase() },
      { ...캐, 크기: String(캐.크기) },
      { ...캐, 수정: Number(캐.수정) },
      { ...캐, 검사: false },
      [캐.sha256],
      null,
    ];
    for (const [i, 틀린] of 틀린것들.entries()) {
      const 이름 = JSON.stringify(틀린);
      fs.writeFileSync(t.상태파일, JSON.stringify({ ...상, 캐시: { [rel]: 틀린 } }));
      const r = await 받기(t.옵션());
      assert.equal(r.코드, 3, 이름);
      assert.match(r.알림.join('\n'), /받기 상태 파일이 깨져/, 이름);
      assert.deepEqual([r.요약.충돌, r.요약.이미있음.map((x) => x.rel)], [[], [rel]], `${이름}: 본문을 다시 읽어 같은 파일로 본다`);
      assert.deepEqual(t.상태().캐시[rel], 캐, `${이름}: 캐시를 새로 적는다`);
      if (i > 0) continue;
      const r2 = await 받기(t.옵션());
      assert.deepEqual([r2.코드, r2.요약.충돌, r2.요약.끝], [0, [], 1], '다음 회차는 조용히 끝을 본다');
    }
  } finally {
    t.done();
  }
});

test('캐시가 없는 회차(상태를 지웠거나 옛 판을 버림)는 PC에 같은 파일이 있어도 목록 단계에서 해시하지 않고, 본문을 받은 뒤 한 번만 읽어 견준다', async () => {
  const t = 판();
  try {
    const rel = 'content/2026-12-03/서버_demand-grok-1930.md';
    const 본 = '# 콘텐츠\n'.repeat(50);
    t.put(rel, 본);
    const 자리 = path.join(t.pc, '수요스캔', '2026-12-03', '서버_demand-grok-1930.md');
    fs.mkdirSync(path.dirname(자리), { recursive: true });
    fs.writeFileSync(자리, 본);
    let 열기 = 0;
    fs.openSync = (p, ...rest) => { if (같은자리(p, 자리)) 열기 += 1; return 진짜.openSync(p, ...rest); };

    const 미리 = await 받기(t.옵션('ok', { 확인: true }));
    assert.deepEqual([미리.요약.받을것.map((x) => x.rel), 열기], [[rel], 0], '목록 단계는 PC 파일의 꼴과 크기만 본다');
    const r = await 받기(t.옵션());
    assert.equal(r.코드, 0, r.알림.join('\n'));
    assert.deepEqual([r.요약.이미있음.map((x) => x.rel), 열기], [[rel], 1], '본문을 받은 뒤 PC 파일을 한 번만 읽는다(4회차 GL5)');

    fs.writeFileSync(t.상태파일, JSON.stringify({ schemaVersion: 1, received: { [rel]: { 결과: '받음', 크기: Buffer.byteLength(본) } } }));
    열기 = 0;
    const 옛 = await 받기(t.옵션());
    assert.deepEqual([옛.요약.옛상태, 옛.요약.이미있음.map((x) => x.rel), 열기], [true, [rel], 1], '옛 판을 버린 첫 회차도 한 번만 읽는다');

    열기 = 0;
    const r3 = await 받기(t.옵션());
    assert.deepEqual([r3.요약.끝, 열기], [1, 1], '캐시가 맞는 회차는 목록 단계에서 한 번 읽어 끝을 본다');
  } finally {
    Object.assign(fs, 진짜);
    t.done();
  }
});

test('받기는 한 번에 하나만 돈다: 상태 파일과 따로 둔 하나의 잠금을 잡고, 상태 파일을 달리 준 받기도 그 잠금에 막혀 서버에 붙지 않는다', async () => {
  const t = 판();
  try {
    t.put('info/2026-12-03/서버_path-gpt-0230.md', '# PATH\n');
    const 잠금 = path.join(t.pc, 'state', '받기.lock');
    const 다른상태 = path.join(t.pc, 'other-state', '받기상태.json');
    const 풀기 = acquireLock(잠금);
    assert.ok(풀기, '먼저 도는 받기가 잠금을 잡았다');
    // 상태 파일마다 잠금이 따로였다면 이 받기는 막히지 않고 같은 PC 자리에 함께 쓴다.
    const r = await 받기(t.옵션('ok', { 상태파일: 다른상태 }));
    assert.equal(r.코드, 1);
    assert.match(r.알림.join('\n'), /다른 받기가 돌고 있어/);
    assert.deepEqual(t.부름(), [], '서버에 붙지 않는다');
    assert.deepEqual(나무(t.pc), ['state/받기.lock'], '받은 목록도 PC 자리도 쓰지 않는다');
    풀기();

    const r2 = await 받기(t.옵션('ok', { 상태파일: 다른상태 }));
    assert.equal(r2.코드, 0, r2.알림.join('\n'));
    assert.deepEqual(r2.요약.받음.map((x) => x.rel), ['info/2026-12-03/서버_path-gpt-0230.md']);
    assert.equal(fs.existsSync(잠금), false, '잠금은 풀고 끝난다');
  } finally {
    t.done();
  }
});

test('잠금을 따로 주지 않은 받기는 공용 작업본의 기본 잠금 하나를 잡는다: 그것이 도는 동안 상태 파일을 달리 준 받기도 막혀 서버에 붙지 않는다', async () => {
  const t = 판();
  // 임시 공용 작업본(.git이 없어 이 폴더가 공용 작업본이다)에 받기.cjs를 그대로 옮기고, 그것이 부르는 lib은 진짜를 다시 내보낸다.
  const 공용 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-shared-'));
  const 사본 = path.join(공용, 'tools', '수집서버', '받기.cjs');
  const 다시내보냄 = ['backup-primitives.cjs', '공용작업본.js', 'grok-contests.cjs', '오리진스냅샷.cjs'].map((이름) => path.join(공용, 'tools', 'lib', 이름));
  try {
    fs.mkdirSync(path.dirname(사본), { recursive: true });
    fs.copyFileSync(받기모듈, 사본);
    fs.mkdirSync(path.join(공용, 'tools', 'lib'));
    for (const f of 다시내보냄) fs.writeFileSync(f, `module.exports = require(${JSON.stringify(path.join(REPO, 'tools', 'lib', path.basename(f)))});\n`);
    const { 받기: 사본받기 } = require(사본);
    const 기본잠금 = path.join(공용, '.tmp', '수집서버', '받기.lock');
    const rel = 'info/2026-12-03/서버_path-gpt-0230.md';
    t.put(rel, '# PATH\n');
    const 기본으로 = (더) => t.옵션('ok', { 잠금파일: undefined, 별칭: 'synk-auto', ...더 });

    let 주소주기;
    const 첫 = 사본받기(기본으로({ 주소: () => new Promise((풀림) => { 주소주기 = 풀림; }) }));
    assert.equal(fs.existsSync(기본잠금), true, '첫 받기는 공용 작업본의 기본 잠금을 잡고 서버 주소를 기다린다');
    const 다른상태 = path.join(t.pc, 'other-state', '받기상태.json');
    const 둘 = await 사본받기(기본으로({ 상태파일: 다른상태 }));
    assert.equal(둘.코드, 1);
    assert.match(둘.알림.join('\n'), /다른 받기가 돌고 있어/);
    assert.deepEqual(t.부름(), [], '막힌 받기는 서버에 붙지 않는다');
    assert.equal(fs.existsSync(path.dirname(다른상태)), false, '막힌 받기는 상태 파일도 잠금도 만들지 않는다');

    주소주기('203.0.113.5');
    const r = await 첫;
    assert.equal(r.코드, 0, r.알림.join('\n'));
    assert.deepEqual(r.요약.받음.map((x) => x.rel), [rel]);
    assert.equal(fs.existsSync(기본잠금), false, '잠금은 풀고 끝난다');
    assert.deepEqual(fs.readdirSync(path.dirname(t.상태파일)), ['받기상태.json'], '상태 파일 옆에 잠금을 따로 만들지 않는다');
    const r2 = await 사본받기(기본으로({ 상태파일: 다른상태 }));
    assert.deepEqual([r2.코드, r2.요약.이미있음.map((x) => x.rel)], [0, [rel]], '풀린 뒤에는 상태 파일을 달리 준 받기도 돈다');
  } finally {
    for (const f of [사본, ...다시내보냄]) delete require.cache[f];
    t.done();
    fs.rmSync(공용, { recursive: true, force: true });
  }
});

test('캐시는 서버 이름만 믿지 않는다: 지금 PC 자리에 그 파일이 없으면(보관함을 옮김 · 지움) 다시 받고, 다른 파일이 있으면 덮지 않고 한 번만 알리며, 치우면 받는다. --확인은 받기와 같은 판단을 보인다', async () => {
  const t = 판();
  try {
    const 본 = 공모('sol');
    const 공모rel = 'contest/report-20261203-1030-server-sol.json';
    const 글rel = 'info/2026-12-03/서버_path-gpt-0230.md';
    const 수요rel = 'content/2026-12-03/서버_demand-grok-1930.md';
    t.put(공모rel, 본);
    t.put(글rel, '# PATH 조사\n');
    t.put(수요rel, '# 콘텐츠\n');
    const r1 = await 받기(t.옵션());
    assert.equal(r1.코드, 0, r1.알림.join('\n'));
    assert.equal(r1.요약.받음.length, 3);
    assert.deepEqual(r1.요약.다시, []);

    // 공모 보관함을 옮겼다(SYNK_GRANTS_DIR을 바꿈): 캐시가 있어도 새 보관함에 없으므로 다시 받는다.
    const 새보관함 = path.join(t.pc, 'grants-moved');
    const 옮김 = (더 = {}) => t.옵션('ok', { 공모폴더: 새보관함, ...더 });
    const r2 = await 받기(옮김());
    assert.equal(r2.코드, 0, r2.알림.join('\n'));
    assert.deepEqual(r2.요약.다시, [공모rel]);
    assert.deepEqual(r2.요약.받음.map((x) => x.rel), [공모rel]);
    const 새자리 = path.join(새보관함, '그록공모전', 공모이름(본));
    assert.equal(글(새자리), 본);
    assert.equal(t.상태().캐시[공모rel].sha256, sha256(본), '캐시는 자리 대신 본문 해시를 적고, 자리는 회차마다 지금 보관함에서 정한다');
    assert.deepEqual(t.부름().at(-1).rels, [공모rel], '옮긴 것 하나만 본문을 읽는다');
    assert.equal((await 받기(옮김())).요약.다시.length, 0, '새 자리에 있으면 다시 받지 않는다');

    // PC에서 받은 글을 지웠다: 다시 받는다. 확인이 보인 것과 받기가 읽는 것이 같다.
    const 글자리 = path.join(t.pc, 'path자료', '2026-12-03', '서버_path-gpt-0230.md');
    fs.rmSync(글자리);
    const 미리 = await 받기(옮김({ 확인: true }));
    assert.deepEqual([미리.코드, 미리.요약.다시, 미리.요약.받을것.map((x) => x.rel)], [0, [글rel], [글rel]]);
    const r3 = await 받기(옮김());
    assert.equal(r3.코드, 0, r3.알림.join('\n'));
    assert.deepEqual([r3.요약.다시, r3.요약.받음.map((x) => x.rel)], [[글rel], [글rel]]);
    assert.deepEqual(t.부름().at(-1).rels, 미리.요약.받을것.map((x) => x.rel), '확인이 보인 것만 본문을 읽는다');
    assert.equal(글(글자리), '# PATH 조사\n');

    // PC에서 받은 글을 고쳤다(크기가 같게 · 다르게): 캐시로 본문을 알므로 다시 읽지 않고 충돌로 본다. 확인은 보이기만 한다.
    const 수요자리 = path.join(t.pc, '수요스캔', '2026-12-03', '서버_demand-grok-1930.md');
    fs.writeFileSync(수요자리, '# 콘텐트\n');
    assert.equal(fs.statSync(수요자리).size, Buffer.byteLength('# 콘텐츠\n'), '크기는 같고 내용만 다르다');
    fs.writeFileSync(글자리, '# PATH 조사 고침\n');
    const 상태글 = 글(t.상태파일);
    const 확인 = await 받기(옮김({ 확인: true }));
    assert.equal(확인.코드, 3);
    assert.deepEqual([확인.요약.다시, 확인.요약.받을것, 확인.요약.꼴틀림], [[], [], []]);
    assert.deepEqual(확인.요약.충돌.map((x) => x.rel).sort(), [수요rel, 글rel].sort());
    assert.equal(t.부름().at(-1).mode, 'list', '확인은 본문을 읽지 않는다');
    assert.equal(글(t.상태파일), 상태글, '확인은 상태를 쓰지 않는다');

    const r4 = await 받기(옮김());
    assert.equal(r4.코드, 3, r4.알림.join('\n'));
    assert.deepEqual(r4.요약.충돌, 확인.요약.충돌, '확인과 같은 판단');
    assert.deepEqual([글(글자리), 글(수요자리)], ['# PATH 조사 고침\n', '# 콘텐트\n'], 'PC에서 고친 파일을 덮지 않는다');
    assert.equal(t.부름().at(-1).mode, 'list', '본문을 아는 파일은 다시 읽지 않고 견준다');
    const r5 = await 받기(옮김());
    assert.equal(r5.코드, 0, '같은 충돌은 다시 알리지 않는다');
    assert.equal(r5.요약.충돌.length, 2);
    assert.equal(t.부름().at(-1).mode, 'list');

    // 사람이 고친 글을 다른 곳으로 옮겨 자리를 비웠다: 다음 회차가 서버 본문을 받는다(3회차 GD7).
    fs.renameSync(글자리, path.join(t.pc, '옮겨둔_고친글.md'));
    const r6 = await 받기(옮김());
    assert.equal(r6.코드, 0, r6.알림.join('\n'));
    assert.deepEqual([r6.요약.받음.map((x) => x.rel), r6.요약.충돌.map((x) => x.rel)], [[글rel], [수요rel]]);
    assert.equal(글(글자리), '# PATH 조사\n');
  } finally {
    t.done();
  }
});

test('서버 파일의 꼴이 틀리면(보고서 읽기 꼴 · 이름 · 날짜 · 본문 · 링크) 넣지 않고 끝 코드 3으로 한 번만 알리며, 서버에서 고치면(신원이 바뀜) 저절로 다시 본다', async () => {
  const t = 판();
  try {
    const 맞는것 = 공모('sol');
    const 빈rel = 'info/2026-12-03/서버_bin-0100.md';
    t.put('contest/report-20261203-1030-server-sol.json', 맞는것);
    t.put('contest/report-20261203-1100-server-grok.json', 공모('grok', { schema: 'other' }));
    t.put('contest/report-20261203-1130-server-gemini.json', 공모('gemini', { items: [항목({ title: '' })] }));
    t.put('contest/report-20261203-1200-server-grok.json', 공모('grok', { items: [항목({ ai: undefined })] }));
    t.put('contest/report-20261203-1230-server-grok.json', 공모('grok', { reportId: 'server-latest' }));
    t.put('contest/report-20261203-1300-server-grok.json', '{"schema": "synk-grok-contests-v1",');
    t.put('contest/report-latest.json', 공모('sol'));
    t.put(빈rel, Buffer.from([0x23, 0x00, 0x41]));
    t.put('info/2026-13-01/서버_path-gpt-0230.md', '# 없는 날\n');
    let 링크 = false;
    try { fs.symlinkSync(path.join(t.dir, 'key'), path.join(t.dir, 'server', 'exports', 'contest', 'report-20261203-1400-server-sol.json')); 링크 = true; } catch (e) { if (!['EPERM', 'EACCES'].includes(e.code)) throw e; }

    const r = await 받기(t.옵션());
    assert.equal(r.코드, 3);
    assert.deepEqual(나무(path.join(t.pc, 'grants')), [`그록공모전/${공모이름(맞는것)}`], '꼴이 맞는 보고서만 들어간다');
    const 까닭들 = {
      'contest/report-20261203-1100-server-grok.json': 'REPORT_INVALID',
      'contest/report-20261203-1130-server-gemini.json': 'REPORT_INVALID',
      'contest/report-20261203-1200-server-grok.json': 'ITEM_AI',
      'contest/report-20261203-1230-server-grok.json': 'REPORT_ID',
      'contest/report-20261203-1300-server-grok.json': 'REPORT_INVALID',
      'contest/report-latest.json': 'NAME',
      [빈rel]: 'BINARY',
      'info/2026-13-01/서버_path-gpt-0230.md': 'DATE_FOLDER',
      ...(링크 && { 'contest/report-20261203-1400-server-sol.json': 'LINK' }),
    };
    assert.deepEqual(Object.fromEntries(r.요약.꼴틀림.map((x) => [x.rel, x.까닭])), 까닭들);
    assert.match(r.알림.join('\n'), new RegExp(`꼴이 틀린 파일 ${링크 ? 9 : 8}개는 넣지 않았습니다`));
    assert.equal(fs.existsSync(path.join(t.pc, 'path자료')), false);

    const r2 = await 받기(t.옵션());
    assert.equal(r2.코드, 0, '같은 파일은 다시 알리지 않는다');
    assert.deepEqual([r2.알림, r2.요약.새알림], [[], 0]);
    assert.deepEqual(Object.fromEntries(r2.요약.꼴틀림.map((x) => [x.rel, x.까닭])), 까닭들, '서 있는 꼴틀림은 요약에만 남는다');
    assert.equal(t.부름().at(-1).mode, 'list', '서버 신원이 그대로인 동안은 본문을 다시 받지 않는다');
    const 상 = t.상태();
    assert.equal(상.꼴틀림['contest/report-latest.json'].까닭, 'NAME');
    assert.equal(상.캐시[빈rel].검사, 'BINARY', '본문 검사 결과는 서버 신원의 캐시에 둔다');

    // 서버에서 같은 크기로 고쳤다(수정 시각이 바뀜): 다시 읽어 넣는다. 받은 목록의 줄을 사람이 지울 일이 없다.
    const 고친 = t.put(빈rel, Buffer.from('# A'));
    const 뒤 = new Date(Date.now() + 120e3);
    fs.utimesSync(고친, 뒤, 뒤);
    const r3 = await 받기(t.옵션());
    assert.equal(r3.코드, 0, r3.알림.join('\n'));
    assert.deepEqual(r3.요약.받음.map((x) => x.rel), [빈rel]);
    assert.deepEqual(t.부름().at(-1).rels, [빈rel], '바뀐 것 하나만 본문을 읽는다');
    assert.equal(글(path.join(t.pc, 'path자료', '2026-12-03', '서버_bin-0100.md')), '# A');
    assert.equal(t.상태().꼴틀림[빈rel], undefined);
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

test('PC 쪽 오류로 못 넣는 파일(쓸 수 없는 폴더)이 한 번의 상한을 채워도 다른 파일을 밀어내지 못한다: 상한으로 미룬 것을 다음 회차에 먼저 담고, 못 본 것은 맨 뒤에 가장 오래전에 해 본 것부터 담으며, 미룬 회차는 못 본 회차로 세지 않는다', async () => {
  const t = 판({ 상한바이트: 1000, 파일상한: 600 });
  try {
    const A = 'content/2026-12-04/서버_a-0100.md', B = 'content/2026-12-04/서버_b-0200.md', R = 'radio/2026-12-04/서버_r-0300.md';
    t.put(A, 'a'.repeat(449) + '\n');
    t.put(B, 'b'.repeat(449) + '\n');
    t.put(R, 'r'.repeat(299) + '\n');
    const 막힌폴더 = path.join(t.pc, '수요스캔', '2026-12-04');
    fs.mkdirSync = (p, ...rest) => { if (같은자리(p, 막힌폴더)) throw 오류('EACCES', 'permission denied, mkdir'); return 진짜.mkdirSync(p, ...rest); };
    const 줄 = (r) => [r.코드, r.요약.받음.map((x) => x.rel), r.요약.못봄.map((x) => [x.rel, x.회차]), r.요약.다음에];

    const r1 = await 받기(t.옵션());
    assert.deepEqual(줄(r1), [0, [], [[A, 1], [B, 1]], 1], '처음에는 이름 차례로 담은 A · B가 상한을 채우고 R은 미룬다');
    assert.deepEqual(Object.keys(t.상태().미룸), [R]);
    const r2 = await 받기(t.옵션());
    assert.deepEqual(줄(r2), [0, [R], [[A, 2]], 1], '미룬 R을 먼저 담아 받는다(못 넣는 A · B가 상한을 다시 채우지 않는다)');
    assert.deepEqual([t.상태().못봄[B].회차, t.상태().미룸], [1, {}], '상한으로 미룬 B의 못 본 회차는 세지도 지우지도 않는다');
    const r3 = await 받기(t.옵션());
    assert.deepEqual(줄(r3), [0, [], [[B, 2], [A, 3]], 0], '못 본 것끼리는 가장 오래전에 해 본 B부터 담는다');

    fs.mkdirSync = 진짜.mkdirSync;
    const r4 = await 받기(t.옵션());
    assert.deepEqual(줄(r4), [0, [A, B], [], 0], '풀리면 받는다');
    assert.deepEqual([t.상태().못봄, t.상태().미룸], [{}, {}]);
    assert.equal(글(path.join(t.pc, '라디오소재', '2026-12-04', '서버_r-0300.md')), 'r'.repeat(299) + '\n');
  } finally {
    Object.assign(fs, 진짜);
    t.done();
  }
});

test('한 번의 상한으로 미룬 파일은 그 뒤에 온 새 파일보다 먼저 받는다(이름이 앞서는 새 파일이 이어 와도 밀리지 않는다)', async () => {
  const t = 판({ 상한바이트: 1000, 파일상한: 600 });
  try {
    const 이름 = (n) => `info/2026-12-03/서버_path-gpt-${n}.md`;
    const X = 'content/2026-12-04/서버_x-0100.md', Y = 'content/2026-12-04/서버_y-0200.md';
    for (const n of ['0100', '0200', '0300']) t.put(이름(n), '#'.repeat(399) + '\n');
    const r1 = await 받기(t.옵션());
    assert.deepEqual([r1.요약.받음.map((x) => x.rel), r1.요약.다음에], [[이름('0100'), 이름('0200')], 1]);
    t.put(X, 'x'.repeat(399) + '\n');
    t.put(Y, 'y'.repeat(399) + '\n');
    const r2 = await 받기(t.옵션());
    assert.deepEqual([r2.요약.받음.map((x) => x.rel), r2.요약.다음에], [[이름('0300'), X], 1], '미룬 0300을 먼저, 남는 자리에 새 X를 담는다');
    assert.deepEqual(Object.keys(t.상태().미룸), [Y]);
    const r3 = await 받기(t.옵션());
    assert.deepEqual([r3.요약.받음.map((x) => x.rel), r3.요약.다음에], [[Y], 0]);
    assert.deepEqual(t.상태().미룸, {});
  } finally {
    t.done();
  }
});

test('담는 차례: 갈래(미룬 것 → 새 것 → 못 본 것)와 때가 칸보다 먼저라 못 넣는 공모 보고서도 다른 칸의 새 파일을 밀어내지 못하고, 같은 갈래 안에서만 공모 → 정보 → 콘텐츠 → 라디오 → 벤치마킹(새 순번 먼저)이다', () => {
  const { 담는차례 } = require(받기모듈);
  const 것 = (rel, 차례, 순번) => ({ rel, 칸: rel.split('/')[0], 순번, 차례 });
  const 줄 = [
    것('contest/report-20261204-0900-server-gpt.json', [2, '2026-12-04T01:00:00.000Z']),
    것('benchmark/2026-12-04/오리진-000001-aaaaaaaaaaaa.json', [1, ''], '000001'),
    것('radio/2026-12-04/서버_r-0300.md', [1, '']),
    것('benchmark/2026-12-04/오리진-000010-aaaaaaaaaaaa.json', [1, ''], '000010'),
    것('content/2026-12-04/서버_c-0100.md', [0, '2026-12-04T00:30:00.000Z']),
    것('info/2026-12-04/서버_i-0100.md', [1, '']),
    것('contest/report-20261204-1000-server-grok.json', [1, '']),
    것('info/2026-12-03/서버_i-0900.md', [2, '2026-12-04T00:10:00.000Z']),
  ];
  assert.deepEqual(줄.sort(담는차례).map((x) => x.rel), [
    'content/2026-12-04/서버_c-0100.md', // 지난 회차에 미룬 것이 먼저
    'contest/report-20261204-1000-server-grok.json', // 새 것은 칸 차례
    'info/2026-12-04/서버_i-0100.md',
    'radio/2026-12-04/서버_r-0300.md',
    'benchmark/2026-12-04/오리진-000010-aaaaaaaaaaaa.json', // 벤치마킹은 새 순번부터
    'benchmark/2026-12-04/오리진-000001-aaaaaaaaaaaa.json',
    'info/2026-12-03/서버_i-0900.md', // 못 본 것은 맨 뒤에 가장 오래전에 해 본 것부터(칸이 앞선 공모 보고서도 이 차례를 따른다)
    'contest/report-20261204-0900-server-gpt.json',
  ]);
});

test('목록과 본문 사이에 서버 파일이 같은 크기의 다른 본문으로 바뀌면(수정 시각이 바뀜) 이번에는 넣지도 캐시하지도 않고, 다음 회차가 새 신원으로 새 본문을 받는다', async () => {
  const t = 판();
  try {
    const rel = 'info/2026-12-04/서버_path-gpt-0230.md';
    const 옛본문 = '# 옛 본문\n', 새본문 = '# 새 본문\n';
    assert.equal(Buffer.byteLength(옛본문), Buffer.byteLength(새본문), '크기가 같다');
    const f = t.put(rel, 옛본문);
    const 옛수정 = String(fs.statSync(f, { bigint: true }).mtimeNs);
    const 자리 = path.join(t.pc, 'path자료', '2026-12-04', '서버_path-gpt-0230.md');
    const 경주 = 'race=' + Buffer.from(JSON.stringify({ file: f, body: 새본문 })).toString('base64');

    const r1 = await 받기(t.옵션(경주));
    assert.equal(r1.코드, 0, r1.알림.join('\n'));
    assert.deepEqual([r1.요약.바뀜, r1.요약.받음, r1.요약.이미있음], [[rel], [], []], '목록 뒤에 바뀐 본문은 이번에 넣지 않는다');
    assert.deepEqual(t.부름().map((c) => c.mode), ['list', 'read']);
    assert.equal(fs.existsSync(자리), false);
    const 상1 = fs.existsSync(t.상태파일) ? t.상태() : { 캐시: {} };
    assert.equal(상1.캐시[rel], undefined, '새 본문의 해시를 목록의 옛 신원(수정 시각)으로 캐시하지 않는다(4회차 GE4)');

    const r2 = await 받기(t.옵션());
    assert.equal(r2.코드, 0, r2.알림.join('\n'));
    assert.deepEqual(r2.요약.받음.map((x) => x.rel), [rel]);
    assert.equal(글(자리), 새본문);
    const 캐 = t.상태().캐시[rel];
    const 새수정 = String(fs.statSync(f, { bigint: true }).mtimeNs);
    assert.notEqual(새수정, 옛수정);
    assert.deepEqual([캐.수정, 캐.sha256], [새수정, sha256(새본문)], '캐시는 새 본문을 새 수정 시각과 함께 적는다');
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
    assert.match(r1.알림.join('\n'), /자동화 노드 synk-auto-1에 붙지 못했습니다\(SSH_FAILED\)/);
    const r2 = await 받기(t.옵션('ok', { 주소: async () => { throw new Error('GCE_READ_FAILED 403'); } }));
    assert.equal(r2.코드, 2);
    assert.match(r2.알림.join('\n'), /자동화 노드 synk-auto-1 주소를 읽지 못했습니다\(GCE_READ_FAILED\)\. unmet23 clasp 자격/);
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

test('원격 원문은 서버에 쓰지 않고, 정해진 여섯 칸(공모 · 정보 · 콘텐츠 · 라디오 · 레이더 · 벤치마킹)만 읽으며, 링크 · 위로 가는 경로 · 상한을 넘는 본문은 돌려주지 않는다. 목록과 본문은 수정 시각을 함께 낸다', () => {
  const 원문 = 원격원문({ mode: 'list', root: '/srv/synk-collect/exports' });
  assert.match(원문, /^FLAGS = os\.O_RDONLY \| getattr\(os, 'O_NOFOLLOW', 0\)/m);
  assert.doesNotMatch(원문, /O_WRONLY|O_RDWR|O_CREAT|O_TRUNC|O_APPEND|open\([^)]*['"][wax+]|os\.(remove|unlink|rename|replace|mkdir|makedirs|rmdir|chmod|chown|symlink|link|truncate|utime|write)\b|shutil|subprocess|sudo/);
  assert.match(원문, /^KINDS = \{'benchmark': 2, 'contest': 1, 'content': 2, 'info': 2, 'radar': 2, 'radio': 2\}$/m);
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
    assert.ok(목록.entries.every((e) => typeof e.mtime === 'string' && /^\d+$/.test(e.mtime)), '목록은 수정 시각(나노초 정수)을 글로 낸다');
    const 본문 = 돌림({ mode: 'read', fileLimit: 100, cap: 60, rels: ['info/2026-12-03/서버_a-0100.md', 'info/2026-12-03/서버_b-0200.md', '../outside.md', 'info/../../outside.md', 'benchmark/../서버_bench-0900.md', 'other/2026-12-03/서버_x-0900.md', 'info/2026-12-03/서버_gone-0400.md'] }).files;
    assert.equal(Buffer.from(본문[0].body, 'base64').toString(), 'a'.repeat(40));
    assert.equal(본문[0].mtime, 목록.entries.find((e) => e.rel === 'info/2026-12-03/서버_a-0100.md').mtime, '본문도 목록과 같은 수정 시각을 낸다');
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

// 받기 예약 스크립트(tools/수집서버/받기예약.ps1)를 진짜 예약 없이 돌리는 PowerShell 원문. 예약 명령과 git은 전역 별칭으로 가짜에 묶는다
// (별칭은 함수 · 모듈 명령보다 먼저 찾아진다). 진짜 예약 모듈(ScheduledTasks)이 올라와 있으면 시작하지 않고, 끝에 올라왔는지도 돌려준다.
// 등록(-Apply)은 남의 작업에 막히는 길만 돌린다. 그 길은 실행 파일을 아직 만들지 않은 때라, 설령 가짜가 빠져도 등록 앞에서 멈춘다.
const 예약운전 = String.raw`param([string]$Script, [string]$Common, [string]$EmptyCommon, [string]$LocalAppData, [string]$Ops)
$ErrorActionPreference = 'Stop'
if (Get-Module ScheduledTasks) { throw 'ScheduledTasks module is loaded; refusing to run with fakes' }
$env:LOCALAPPDATA = $LocalAppData
$global:FakeCommon = $Common
$global:FakeExisting = $null
$global:FakeCalls = [Collections.Generic.List[object]]::new()
function global:Invoke-FakeGit { $global:LASTEXITCODE = 0; $global:FakeCommon }
function global:Invoke-FakeGetTask { param($TaskPath, $TaskName, $ErrorAction) $global:FakeCalls.Add([ordered]@{ cmd = 'get'; TaskPath = $TaskPath; TaskName = $TaskName }); $global:FakeExisting }
function global:Invoke-FakeUnregister { param($TaskPath, $TaskName, [switch]$Confirm) $global:FakeCalls.Add([ordered]@{ cmd = 'unregister'; TaskPath = $TaskPath; TaskName = $TaskName }) }
function global:Invoke-FakeOther { $global:FakeCalls.Add([ordered]@{ cmd = 'other' }); [pscustomobject]@{} }
$fakes = @{ 'git' = 'Invoke-FakeGit'; 'Get-ScheduledTask' = 'Invoke-FakeGetTask'; 'Unregister-ScheduledTask' = 'Invoke-FakeUnregister' }
foreach ($n in 'Register-ScheduledTask', 'Set-ScheduledTask', 'Start-ScheduledTask', 'Stop-ScheduledTask', 'Enable-ScheduledTask', 'Disable-ScheduledTask',
  'Get-ScheduledTaskInfo', 'New-ScheduledTask', 'New-ScheduledTaskAction', 'New-ScheduledTaskTrigger', 'New-ScheduledTaskPrincipal', 'New-ScheduledTaskSettingsSet') { $fakes[$n] = 'Invoke-FakeOther' }
foreach ($n in $fakes.Keys) { Set-Alias -Name $n -Value $fakes[$n] -Scope Global -Force }
if (@($fakes.Keys | Where-Object { (Get-Alias -Name $_ -Scope Global -ErrorAction SilentlyContinue).Definition -ne $fakes[$_] }).Count) { throw 'fake aliases are not in effect' }

. $Script
$exp = Get-ExpectedAction -Ops $Ops -LocalAppData $LocalAppData
function New-FakeTask {
  param([string]$Exe = $exp.Execute, [string]$Argument = (Get-TaskArguments $exp), [string]$Folder = $exp.WorkingDirectory,
    [string]$About = $description, [string]$TaskFolderPath = $taskFolder, [string]$Named = $name, [int]$Count = 1)
  $act = [pscustomobject]@{ Execute = $Exe; Arguments = $Argument; WorkingDirectory = $Folder }
  [pscustomobject]@{ TaskPath = $TaskFolderPath; TaskName = $Named; Description = $About; Actions = @(foreach ($i in 1..$Count) { $act }) }
}
$r = $exp.Runner; $w = $exp.Worker; $tab = [string][char]9
$cases = [ordered]@{
  owned = New-FakeTask
  caseOnly = New-FakeTask -Exe $exp.Execute.ToUpperInvariant() -Argument ('-X utf8 -B "{0}" "{1}"' -f $r.ToUpperInvariant(), $w.ToLowerInvariant()) -Folder $exp.WorkingDirectory.ToUpperInvariant()
  spacing = New-FakeTask -Argument ($tab + '-X  utf8' + $tab + '-B   "' + $r + '"  "' + $w + '" ')
  backupWorker = New-FakeTask -Argument ('-X utf8 -B "{0}" "{1}-백업.cjs"' -f $r, $w)
  gluedSuffix = New-FakeTask -Argument ('-X utf8 -B "{0}" "{1}"-백업.cjs' -f $r, $w)
  extraArgument = New-FakeTask -Argument ('-X utf8 -B "{0}" "{1}" --확인' -f $r, $w)
  otherRunner = New-FakeTask -Argument ('-X utf8 -B "{0}" "{1}"' -f (Join-Path $Ops 'tools\다른실행.py'), $w)
  otherFlags = New-FakeTask -Argument ('-x utf8 -b "{0}" "{1}"' -f $r, $w)
  swapped = New-FakeTask -Argument ('-X utf8 -B "{0}" "{1}"' -f $w, $r)
  relativeRunner = New-FakeTask -Argument ('-X utf8 -B "tools\숨김실행.py" "{0}"' -f $w)
  consolePython = New-FakeTask -Exe (Join-Path (Split-Path $exp.Execute -Parent) 'python.exe')
  otherFolder = New-FakeTask -Folder $Ops
  noMarker = New-FakeTask -About '수집 서버(예비 노드) exports/의 새 글을 받아 온다'
  textAfterMarker = New-FakeTask -About ($description + ' | custom schedule')
  otherTaskFolder = New-FakeTask -TaskFolderPath '\SYNK\'
  twoActions = New-FakeTask -Count 2
  noArguments = New-FakeTask -Argument ''
}
if ($IsWindows) {
  $cases.slashes = New-FakeTask -Exe ($exp.Execute -replace '\\', '/') -Argument ('-X utf8 -B "{0}" "{1}"' -f ($r -replace '\\', '/'), ($w -replace '\\', '/')) -Folder ($exp.WorkingDirectory -replace '\\', '/')
}
$owned = [ordered]@{}
foreach ($k in $cases.Keys) { $owned[$k] = [bool](Test-OwnedTask $cases[$k] $exp) }
$split = [ordered]@{
  plain = Split-TaskArguments '-X utf8 -B "C:\a b\x.py" "C:\c\y.cjs"'
  backslashesBeforeClosingQuote = Split-TaskArguments '"C:\dir\\" x'
  escapedQuote = Split-TaskArguments 'a\"b'
  doubledQuoteInQuotes = Split-TaskArguments '"a""b"'
  glued = Split-TaskArguments '"C:\x\y.cjs"-b.cjs'
  tabs = Split-TaskArguments ('a' + $tab + 'b')
  emptyQuoted = Split-TaskArguments '"" x'
  empty = Split-TaskArguments ''
}
function Invoke-Flow([hashtable]$Flags, $Existing) {
  $global:FakeExisting = $Existing
  $global:FakeCalls.Clear()
  $result = [ordered]@{ out = @(); err = $null; calls = $null }
  try { $result.out = @(& $Script @Flags) } catch { $result.err = $_.Exception.Message }
  $result.calls = @($global:FakeCalls)
  $result
}
$flows = [ordered]@{}
$flows.removeOthers = Invoke-Flow @{ Remove = $true } $cases.backupWorker
$flows.removeGlued = Invoke-Flow @{ Remove = $true } $cases.gluedSuffix
$flows.applyOthers = Invoke-Flow @{ Apply = $true } $cases.gluedSuffix
$flows.previewOthers = Invoke-Flow @{} $cases.extraArgument
$flows.removeOwned = Invoke-Flow @{ Remove = $true } $cases.owned
$flows.removeNone = Invoke-Flow @{ Remove = $true } $null
$global:FakeCommon = $EmptyCommon
$flows.removeOwnedNoPointer = Invoke-Flow @{ Remove = $true } $cases.owned
$flows.removeNoneNoPointer = Invoke-Flow @{ Remove = $true } $null
$global:FakeCommon = $Common
$roundTrip = $null
if ($IsWindows) {
  foreach ($p in @($exp.Runner, $exp.Worker, $exp.Execute)) { [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($p)); [IO.File]::WriteAllText($p, '') }
  $flows.previewNone = Invoke-Flow @{} $null
  $plan = @($flows.previewNone.out | Where-Object { $_ -is [Collections.IDictionary] })[0]
  $roundTrip = [bool](Test-OwnedTask (New-FakeTask -Exe $plan['실행'] -Argument $plan['인자'] -Folder $plan['폴더'] -About $description) $exp)
}
$report = [ordered]@{
  isWindows = [bool]$IsWindows; marker = $marker; description = $description; owned = $owned; split = $split; flows = $flows
  roundTrip = $roundTrip; moduleLoaded = [bool](Get-Module ScheduledTasks)
}
[Console]::Out.WriteLine('@@JSON@@' + (ConvertTo-Json -InputObject $report -Depth 8 -Compress -EscapeHandling EscapeNonAscii))
`;

test('받기 예약 스크립트는 뿌리 작업 폴더의 그 이름에 표식이 있고 실행기 · 두 스크립트 · 작업 폴더가 정확히 같은 작업만 제 것으로 본다: 비슷한 남의 작업(받기.cjs-백업.cjs를 부름 따위)은 지우지도 덮지도 않는다(진짜 예약은 건드리지 않는다)', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-task-'));
  try {
    const 운전 = path.join(dir, 'driver.ps1');
    fs.writeFileSync(운전, 예약운전);
    const 공용 = path.join(dir, 'common'), 빈공용 = path.join(dir, 'empty-common'), 운영 = path.join(dir, 'ops'), 앱자료 = path.join(dir, 'localappdata');
    for (const d of [공용, 빈공용, 운영, 앱자료]) fs.mkdirSync(d);
    fs.writeFileSync(path.join(공용, 'synk-ops-path'), 운영 + '\n');
    const 인자 = ['-NoProfile', '-NonInteractive', '-File', 운전, '-Script', path.join(REPO, 'tools', '수집서버', '받기예약.ps1'),
      '-Common', 공용, '-EmptyCommon', 빈공용, '-LocalAppData', 앱자료, '-Ops', 운영];
    const r = spawnSync(process.platform === 'win32' ? 'pwsh.exe' : 'pwsh', 인자, { encoding: 'utf8', windowsHide: true, timeout: 180000 });
    if (r.error?.code === 'ENOENT') { t.skip('pwsh(PowerShell 7)가 없다'); return; }
    assert.equal(r.status, 0, `${r.error || ''}\n${r.stdout}\n${r.stderr}`);
    const 줄 = r.stdout.split(/\r?\n/).find((l) => l.startsWith('@@JSON@@'));
    assert.ok(줄, r.stdout);
    const 결과 = JSON.parse(줄.slice('@@JSON@@'.length));
    assert.equal(결과.moduleLoaded, false, '진짜 예약 모듈은 올라오지 않았다(가짜만 불렀다)');
    assert.ok(결과.description.endsWith(결과.marker), '등록하는 작업 설명 끝에 표식이 있다(실행 파일을 치운 뒤에도 알아본다)');

    // 제 것: 똑같은 것과 대소문자 · 빈칸 · 빗금 꼴만 다른 것. 나머지는 하나만 달라도 남의 작업이다(4회차 GL2).
    const 제것 = new Set(['owned', 'caseOnly', 'spacing', 'slashes']);
    assert.ok(Object.keys(결과.owned).length >= 16, Object.keys(결과.owned).join(', '));
    for (const [k, v] of Object.entries(결과.owned)) assert.equal(v, 제것.has(k), `${k}: ${v ? '제 것으로 봤다' : '남의 것으로 봤다'}`);
    if (결과.isWindows) assert.equal(결과.owned.slashes, true);
    assert.deepEqual(결과.split, {
      plain: ['-X', 'utf8', '-B', 'C:\\a b\\x.py', 'C:\\c\\y.cjs'],
      backslashesBeforeClosingQuote: ['C:\\dir\\', 'x'],
      escapedQuote: ['a"b'],
      doubledQuoteInQuotes: ['a"b'],
      glued: ['C:\\x\\y.cjs-b.cjs'],
      tabs: ['a', 'b'],
      emptyQuoted: ['', 'x'],
      empty: [],
    }, '작업 인자는 pythonw가 받는 낱말대로 나눈다');

    const 이름 = 'SYNK 수집 서버 받기';
    const 찾기 = { cmd: 'get', TaskPath: '\\', TaskName: 이름 };
    const f = 결과.flows;
    for (const k of ['removeOthers', 'removeGlued', 'applyOthers', 'previewOthers']) {
      assert.match(String(f[k].err), /같은 이름의 다른 작업이 등록되어 있다/, k);
      assert.deepEqual(f[k].calls, [찾기], `${k}: 뿌리 작업 폴더에서 찾기만 하고 지우지도 덮지도 않는다`);
    }
    assert.deepEqual([f.removeOwned.err, f.removeOwned.out, f.removeOwned.calls],
      [null, [`지움: ${이름}`], [찾기, { cmd: 'unregister', TaskPath: '\\', TaskName: 이름 }]], '제 것만 뿌리 작업 폴더에서 지운다');
    assert.deepEqual([f.removeNone.err, f.removeNone.out, f.removeNone.calls], [null, [`없음: ${이름}`], [찾기]]);
    assert.match(String(f.removeOwnedNoPointer.err), /운영 사본 가리킴이 없어/);
    assert.deepEqual(f.removeOwnedNoPointer.calls, [찾기], '견줄 동작을 정할 수 없으면 지우지 않는다');
    assert.deepEqual([f.removeNoneNoPointer.err, f.removeNoneNoPointer.out], [null, [`없음: ${이름}`]]);
    if (결과.isWindows) {
      assert.equal(f.previewNone.err, null, f.previewNone.err);
      assert.deepEqual(f.previewNone.calls, [찾기], '미리 보기는 읽기만 한다');
      assert.equal(f.previewNone.out.at(-1), '미리 보기만 했다. 등록은 -Apply');
      assert.equal(결과.roundTrip, true, '-Apply가 등록할 실행기 · 인자 · 작업 폴더 · 설명을 제 것으로 알아본다(등록한 뒤 지우거나 덮을 수 있다)');
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('숨김실행: 폴더 안 도구의 기록은 폴더 이름까지 붙어, 이름이 같은 받기 셋(수집서버 · 서버자동화 · 자동화서버)이 서로 덮지 않는다', () => {
  const r = spawnSync(python, ['-X', 'utf8', '-B', '-c', [
    'import importlib.util, json, pathlib, sys',
    's = importlib.util.spec_from_file_location("hidden_run", sys.argv[1])',
    'm = importlib.util.module_from_spec(s)',
    's.loader.exec_module(m)',
    'print(json.dumps([m.log_name(pathlib.Path(x)) for x in sys.argv[2:]]))',
  ].join('\n'), path.join(REPO, 'tools', '숨김실행.py'), 'tools/ci빨간불.js', '운영사본.js', `${REPO.split(path.sep).join('/')}/tools/수집서버/받기.cjs`, 'tools/자동화서버/받기.cjs'], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), ['ci빨간불', '운영사본', '수집서버-받기', '자동화서버-받기']);
});

// ---------- 정본 노드 synk-auto-1(2026-12-04 synk-company-2에서 이전): 받기가 쓰는 scan-read.cjs의 주소 읽기 ----------

const 스캔읽기 = path.join(REPO, 'tools', 'argon-schedules', 'scan-read.cjs');
// 노드.mjs 대신 끼우는 가짜. KNOWN은 임시 폴더라 진짜 ~/.ssh를 읽지도 쓰지도 않는다.
function 가짜노드({ id = '2686786313402650558', ip = '34.47.95.47', name = 'synk-auto-1', project = 'project-8e081299-8708-4cc1-9aa', zone = 'asia-northeast3-a', 토큰 = async () => 'tok-fake', 주소 = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-scan-node-'));
  const KNOWN = path.join(dir, 'known_hosts_synk_auto');
  fs.writeFileSync(KNOWN, 'synk-auto ssh-ed25519 AAAA\n');
  if (id !== null) fs.writeFileSync(`${KNOWN}.id`, `${id}\n`);
  const 부름 = [];
  return { 부름, PROJECT: project, NAME: name, ZONE: zone, KNOWN, 토큰, currentAddress: 주소 || (async (o) => { 부름.push(o); return ip; }) };
}

test('scan-read.cjs(받기 · agy-login이 쓰는 주소 · 신원): synk-auto-1 정본과 synk_auto 열쇠 · known_hosts_synk_auto · 별칭 synk-auto이고 노드.mjs의 값과 같다', async () => {
  const s = require(스캔읽기);
  assert.deepEqual({ ...s.NODE }, { name: 'synk-auto-1', project: 'project-8e081299-8708-4cc1-9aa', zone: 'asia-northeast3-a', id: '2686786313402650558', staticIp: '34.47.95.47' });
  assert.ok(Object.isFrozen(s.NODE));
  assert.equal(s.KEY, path.join(os.homedir(), '.ssh', 'synk_auto'));
  assert.equal(s.KNOWN, path.join(os.homedir(), '.ssh', 'known_hosts_synk_auto'));
  assert.equal(s.ALIAS, 'synk-auto');
  const 노드 = await import(require('node:url').pathToFileURL(path.join(REPO, 'tools', '자동화서버', '노드.mjs')).href);
  assert.deepEqual([노드.PROJECT, 노드.NAME, 노드.ZONE, 노드.KEY, 노드.KNOWN, 노드.ALIAS], [s.NODE.project, s.NODE.name, s.NODE.zone, s.KEY, s.KNOWN, s.ALIAS]);
  const 글 = fs.readFileSync(스캔읽기, 'utf8');
  assert.ok(!/synk-bake-unmet27|8318146427425792493|synk_company_20261008|known_hosts_synk_argon|synk-argon-standby|모델정책/.test(글));
  assert.match(fs.readFileSync(받기모듈, 'utf8'), /require\('\.\.\/argon-schedules\/scan-read\.cjs'\)/);
});

test('scan-read currentAddress(): 정본과 모두 같으면 고정 IP를 주고, IP · .id(없음 · 다름) · 노드 이름 · 프로젝트 · 영역이 하나라도 다르면 STANDBY_IDENTITY_OR_STATE_MISMATCH로 멈춘다', async () => {
  const { currentAddress } = require(스캔읽기);
  const 노드 = 가짜노드();
  assert.equal(await currentAddress({ 노드 }), '34.47.95.47');
  assert.deepEqual(노드.부름, [{ tok: 'tok-fake', known: 노드.KNOWN, expectedId: '2686786313402650558' }]);
  await assert.rejects(currentAddress({ 노드: 가짜노드({ ip: '10.77.0.3' }) }), /^Error: STANDBY_IDENTITY_OR_STATE_MISMATCH$/);
  for (const o of [{ id: null }, { id: '8318146427425792493' }, { name: 'synk-company-2' }, { project: 'synk-bake-unmet27' }, { zone: 'asia-northeast3-b' }]) {
    const 가짜 = 가짜노드(o);
    await assert.rejects(currentAddress({ 노드: 가짜 }), /^Error: STANDBY_IDENTITY_OR_STATE_MISMATCH$/, JSON.stringify(o));
    assert.equal(가짜.부름.length, 0, JSON.stringify(o));
  }
});

test('scan-read currentAddress(): 토큰 실패 · GCE 조회 실패는 비밀값이나 응답 문구 없이 고정 코드로만 던지고, 받기는 그 코드만 알린다', async () => {
  const { currentAddress } = require(스캔읽기);
  const 비밀 = 'refresh_token=1//SECRET-xyz';
  await assert.rejects(currentAddress({ 노드: 가짜노드({ 토큰: async () => { throw new Error(`Unexpected token "${비밀}"`); } }) }), (e) => e.message === 'GCE_TOKEN_FAILED');
  await assert.rejects(currentAddress({ 노드: 가짜노드({ 주소: async () => { throw new Error(`서버 조회 실패 403: ${비밀}`); } }) }), (e) => e.message === 'GCE_READ_FAILED');
  await assert.rejects(currentAddress({ 노드: 가짜노드({ 주소: async () => { throw new Error('HOST_KEY_NOT_PINNED'); } }) }), (e) => e.message === 'HOST_KEY_NOT_PINNED');
});
