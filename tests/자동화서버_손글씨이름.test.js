'use strict';
// 서버가 모은 손글씨 이름 후보를 이 PC가 받는 자리를 본다. 서버 읽기 프로그램(tools/자동화서버/bin/내보내기읽기.py), 항목 검증과 올리기 실패 뒤 재시도, 이름 사본이 어긋나면 보류하는 것이다.
// 언어별 장부에 합치는 쪽은 이름 끝에 _장부가 붙은 파일에 있다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { AUTO, imp, tmp, write, 읽, sha, git, 번들, 세상, 받기모듈, 파이썬찾기, 읽기글 } = require('./lib/자동화서버받기판.cjs');

// ---------- 손글씨 이름 후보 ----------

test('손글씨이름 후보 연동(12-08): 내보내기읽기.py는 name-queue/requests.json만 읽고, sns-comment-auto는 SYNK_HANDWRITING_EXPORT_DIR을 넘긴다', async (t) => {
  const python = 파이썬찾기();
  assert.ok(python, '이 시험에는 python이 있어야 한다');
  const d = tmp(t, 'name-export-read'), 뿌리 = path.join(d, 'exports');
  const 본문 = JSON.stringify({ schema: 'synk-handwriting-export/v1', updatedAt: '2026-12-08T00:00:00Z', items: [{ keyHash: '0123456789abcdef', date: '2026-12-08', 이름: 'Анужин', 한글: '아누진', 음절: ['아', '누', '진'] }] }) + '\n';
  write(path.join(뿌리, 'name-queue', 'requests.json'), 본문);
  write(path.join(뿌리, 'name-queue', 'other.json'), '{"x":1}');
  write(path.join(뿌리, 'name-queue', 'sub', 'requests.json'), '{"x":2}');
  const 돌림 = (입력) => {
    const r = spawnSync(python, ['-I', 읽기글], { input: JSON.stringify(입력), encoding: 'utf8', env: { ...process.env, SYNK_AUTO_EXPORTS_DIR: 뿌리 } });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const 목 = 돌림({ mode: 'list' });
  assert.deepEqual(목.entries.map((e) => e.rel), ['name-queue/requests.json'], 'requests.json만 목록에 노출');
  const 읽음 = 돌림({ mode: 'read', rels: ['name-queue/requests.json', 'name-queue/other.json', 'name-queue/sub/requests.json'], fileLimit: 1 << 20, cap: 1 << 20 }).files;
  assert.equal(Buffer.from(읽음[0].body, 'base64').toString('utf8'), 본문);
  assert.equal(읽음[1].error, 'BAD_PATH');
  assert.equal(읽음[2].error, 'BAD_PATH');

  // 작업표['sns-comment-auto']가 exports/name-queue 폴더를 만들고 SYNK_HANDWRITING_EXPORT_DIR을 자식에 넘긴다
  const { 맥락, 작업표 } = await imp('lib/작업.mjs');
  const root = tmp(t, 'sns-name-env');
  const p = { etc: path.join(root, 'etc'), state: path.join(root, 'state'), repo: path.join(root, 'repo'), cred: path.join(root, 'cred'), exports: path.join(root, 'exports') };
  for (const x of [p.etc, p.state, p.repo, p.exports]) fs.mkdirSync(x, { recursive: true });
  write(path.join(p.cred, 'claude-keys.json'), JSON.stringify(번들()));
  write(path.join(p.cred, 'workspace.json'), '{}');
  write(path.join(p.cred, 'telegram.env'), 'X=1\n');
  let 받은환경 = null;
  const c = 맥락({
    p, env: {}, log: () => {}, sync: () => ({ ok: true, head: 'abc123' }),
    run: async (_cmd, _args, o) => { 받은환경 = o.env; return { code: 0, out: JSON.stringify({ status: 'ok', counts: {} }), err: '' }; },
  });
  const r = await 작업표['sns-comment-auto'](c);
  assert.equal(r.status, 'ok');
  assert.equal(받은환경.SYNK_HANDWRITING_EXPORT_DIR, path.join(p.exports, 'name-queue'));
  assert.ok(fs.existsSync(path.join(p.exports, 'name-queue')));

  // exports/name-queue 준비 실패(파일이 자리 차지)여도 sns-comment-auto 본 실행은 비차단 통과
  const rootBad = tmp(t, 'sns-name-env-bad');
  const pBad = { etc: path.join(rootBad, 'etc'), state: path.join(rootBad, 'state'), repo: path.join(rootBad, 'repo'), cred: path.join(rootBad, 'cred'), exports: path.join(rootBad, 'exports') };
  for (const x of [pBad.etc, pBad.state, pBad.repo, pBad.exports]) fs.mkdirSync(x, { recursive: true });
  write(path.join(pBad.cred, 'claude-keys.json'), JSON.stringify(번들()));
  write(path.join(pBad.cred, 'workspace.json'), '{}');
  write(path.join(pBad.cred, 'telegram.env'), 'X=1\n');
  write(path.join(pBad.exports, 'name-queue'), 'blocking-file');
  let 받은환경2 = null;
  const cBad = 맥락({
    p: pBad, env: {}, log: () => {}, sync: () => ({ ok: true, head: 'abc123' }),
    run: async (_cmd, _args, o) => { 받은환경2 = o.env; return { code: 0, out: JSON.stringify({ status: 'ok', counts: {} }), err: '' }; },
  });
  const rBad = await 작업표['sns-comment-auto'](cBad);
  assert.equal(rBad.status, 'ok');
  assert.equal(받은환경2.SYNK_HANDWRITING_EXPORT_DIR, undefined, '폴더 준비 실패 시 env 생략 후 본 작업 진행');

  // 서버준비.sh deploy_all에서 ensure_dirs(tmpfiles --create)가 install_units보다 앞선다
  const sh = 읽(path.join(AUTO, '서버준비.sh'));
  const deployFn = sh.slice(sh.indexOf('deploy_all()'));
  assert.ok(deployFn.indexOf('ensure_dirs') >= 0 && deployFn.indexOf('install_units') > deployFn.indexOf('ensure_dirs'), 'tmpfiles 디렉터리 생성이 단위 설치보다 먼저');
});

test('손글씨이름 후보 받기(12-08): 엄격 검증 · 멱등 병합 · 올리기 실패 시 미룸 재시도 · 깨진 이력 파일 fail-closed', async (t) => {
  const { 받을칸인가, 이름내보내기검증, 기본이름합치기, 설정, 받기 } = 받기모듈();
  assert.equal(받을칸인가('name-queue/requests.json'), true);
  assert.equal(받을칸인가('name-queue/other.json'), false);
  assert.equal(받을칸인가('name-queue/sub/requests.json'), false);
  const 좋은항목 = { keyHash: 'aaaaaaaaaaaaaaaa', date: '2026-12-08', 이름: 'Анужин', 한글: '아누진', 음절: ['아', '누', '진'] };
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: [좋은항목] }), true);
  assert.equal(이름내보내기검증({ schema: 'wrong/v1', items: [좋은항목] }), false);
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', extra: 1, items: [좋은항목] }), false, '상위 추가 키 거절');
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: [{ ...좋은항목, author: 'pii' }] }), false, '허용 5키 외 PII 키 거절');
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: [{ ...좋은항목, keyHash: ['aaaaaaaaaaaaaaaa'] }] }), false, '배열 강제 변환 우회 거절');
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: [{ ...좋은항목, keyHash: 'short' }] }), false);
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: [{ ...좋은항목, date: '2026-02-30' }] }), false, '없는 달력 날짜 거절');
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: [{ ...좋은항목, 이름: 'А'.repeat(41) }] }), false);
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: [{ ...좋은항목, 음절: ['아', '누'] }] }), false, '음절·한글 불일치 거절');
  const 오백일 = Array.from({ length: 501 }, (_, i) => ({ ...좋은항목, keyHash: i.toString(16).padStart(16, '0') }));
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: 오백일 }), true, 'GA3: 500건 초과(501건) 정상 허용');
  const 오천 = Array.from({ length: 5000 }, (_, i) => ({ ...좋은항목, keyHash: i.toString(16).padStart(16, '0') }));
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: 오천 }), true, 'GA8: 정확히 5000건 상한 허용');
  const 오천일 = Array.from({ length: 5001 }, (_, i) => ({ ...좋은항목, keyHash: i.toString(16).padStart(16, '0') }));
  assert.equal(이름내보내기검증({ schema: 'synk-handwriting-export/v1', items: 오천일 }), false, 'GA3/GA8: 5000건 상한 초과(5001건) 거절');

  // 임시 origin 저장소로 E2E 병합 · 푸시 실패 미룸 · 깨진 이력 fail-closed 검증
  const 초기장부 = JSON.stringify({ schema: 'synk-handwriting-name-queue/v1', 설명: '시험', 갱신: '2026-12-07', 후보: [] }, null, 2) + '\n';
  const w = await 세상(t, { 'docs/마케팅/기획장부/손글씨이름_후보.json': 초기장부 });
  const 집 = path.join(w.d, 'home'), 로컬 = path.join(w.d, 'local');
  const 올려진 = [];
  const 페이로드1 = Buffer.from(JSON.stringify({
    schema: 'synk-handwriting-export/v1', updatedAt: '2026-12-08T01:00:00Z',
    items: [
      { keyHash: '1111111111111111', date: '2026-12-08', 이름: 'Анужин', 한글: '아누진', 음절: ['아', '누', '진'] },
      { keyHash: '1111111111111111', date: '2026-12-08', 이름: 'Анужин', 한글: '아누진', 음절: ['아', '누', '진'] }, // 배치 내 중복
      { keyHash: '2222222222222222', date: '2026-12-07', 이름: 'Батбаяр', 한글: '바트바야르', 음절: ['바', '트', '바', '야', '르'] },
    ],
  }, null, 2) + '\n');
  let 원격본문 = 페이로드1;
  const 읽기목 = async (req) => {
    if (req.mode === 'list') return { present: true, entries: [{ rel: 'name-queue/requests.json', size: 원격본문.length, mtime: Date.now() }] };
    return { files: [{ rel: 'name-queue/requests.json', size: 원격본문.length, sha256: sha(원격본문), mtime: Date.now(), body: 원격본문.toString('base64') }] };
  };
  let 푸시실패 = true;
  const 올리기목 = (사본, 파일들, 메시지) => {
    if (푸시실패) return { ok: false, error: 'ETIMEDOUT' };
    const 내용 = JSON.parse(읽(path.join(사본, 'docs', '마케팅', '기획장부', '손글씨이름_후보.json')));
    올려진.push({ 파일들, 메시지, 내용 });
    // origin에 실제로 반영해 다음 회차가 최신 장부를 보게 한다
    w.커밋('docs/마케팅/기획장부/손글씨이름_후보.json', JSON.stringify(내용, null, 2) + '\n', 메시지);
    return { ok: true, error: null };
  };
  const 받기돌림 = () => 받기({ 작업본: w.p.repo, 집, 로컬, 읽기: 읽기목, 올리기: 올리기목, 알림: () => ({ ok: true }), 대기패치안함: true });

  // 1) 올리기 일시 실패 → 미룸(이력 · 지문 미기록, 다음 회차 자동 재시도)
  const rFail = await 받기돌림();
  assert.equal(rFail.코드, 1);
  assert.deepEqual(rFail.요약.미룸, ['name-queue/requests.json(PUSH_RETRY)']);
  const cfg = 설정({ 작업본: w.p.repo, 집, 로컬 });
  assert.equal(fs.existsSync(cfg.자리.이름이력), false);
  assert.equal(fs.existsSync(cfg.자리.이름지문), false);

  // 2) 올리기 복구 → 병합 · 푸시 성공, 배치 중복 1건 제거(요청수 각 1) + 장부에 반영이력 함께 커밋
  푸시실패 = false;
  const rOk = await 받기돌림();
  assert.equal(rOk.코드, 0, JSON.stringify(rOk));
  assert.equal(올려진.length, 1);
  assert.deepEqual(올려진[0].파일들, ['docs/마케팅/기획장부/손글씨이름_후보.json']);
  assert.deepEqual(올려진[0].내용.후보.map((x) => [x.이름, x.요청수, x.최근요청일]), [['Анужин', 1, '2026-12-08'], ['Батбаяр', 1, '2026-12-07']]);
  // GF2: 날짜마다 받아들인 키를 그 날짜 반영과 함께 적으니 순서는 날짜순(12-07 → 12-08)
  assert.deepEqual([...올려진[0].내용.반영이력].sort(), ['1111111111111111', '2222222222222222']);
  assert.deepEqual([...JSON.parse(읽(cfg.자리.이름이력)).seen].sort(), ['mn:1111111111111111', 'mn:2222222222222222'], 'GF1 — 로컬 캐시는 언어:키');

  // 3) 같은 내용 재실행 → 지문 일치로 그대로(올리기 추가 호출 0)
  const rSame = await 받기돌림();
  assert.equal(rSame.코드, 0);
  assert.equal(rSame.요약.그대로, 1);
  assert.equal(올려진.length, 1);

  // 3b) 로컬 이력 · 지문 파일을 모두 지워도 원격 장부의 반영이력 덕분에 중복 가산 0 · 푸시 0 · 로컬 이력 자동 복구
  fs.rmSync(cfg.자리.이름이력, { force: true });
  fs.rmSync(cfg.자리.이름지문, { force: true });
  const rAfterWipe = await 받기돌림();
  assert.equal(rAfterWipe.코드, 0, JSON.stringify(rAfterWipe));
  assert.equal(rAfterWipe.요약.그대로, 1);
  assert.equal(올려진.length, 1, '원격 반영이력으로 중복 가산 · 불필요 푸시 차단');
  assert.deepEqual([...JSON.parse(읽(cfg.자리.이름이력)).seen].sort(), ['mn:1111111111111111', 'mn:2222222222222222'], 'GF1 — 로컬 캐시는 언어:키');

  // 4) 새 요청 1건 추가(기존 2건 유지) → 새 1건만 반영(중복 가산 없음)
  원격본문 = Buffer.from(JSON.stringify({
    schema: 'synk-handwriting-export/v1', updatedAt: '2026-12-08T02:00:00Z',
    items: [
      { keyHash: '1111111111111111', date: '2026-12-08', 이름: 'Анужин', 한글: '아누진', 음절: ['아', '누', '진'] },
      { keyHash: '2222222222222222', date: '2026-12-07', 이름: 'Батбаяр', 한글: '바트바야르', 음절: ['바', '트', '바', '야', '르'] },
      { keyHash: '3333333333333333', date: '2026-12-08', 이름: 'Анужин', 한글: '아누진', 음절: ['아', '누', '진'] },
    ],
  }, null, 2) + '\n');
  const rAdd = await 받기돌림();
  assert.equal(rAdd.코드, 0, JSON.stringify(rAdd));
  assert.equal(올려진.length, 2);
  assert.deepEqual(올려진[1].내용.후보.map((x) => [x.이름, x.요청수]), [['Анужин', 2], ['Батбаяр', 1]]);

  // 5) 이력 파일이 깨졌을 때(스키마 불일치 · 비문자 원소)는 지문이 같아도 건너뛰지 않고 fail-closed(SEEN_UNREADABLE)
  write(cfg.자리.이름이력, JSON.stringify({ schema: 'wrong', seen: [null, {}] }));
  const rBadSeenSameSha = await 받기돌림();
  assert.equal(rBadSeenSameSha.코드, 1);
  assert.deepEqual(rBadSeenSameSha.요약.미룸, ['name-queue/requests.json(SEEN_UNREADABLE)']);
  write(cfg.자리.이름이력, '{broken json');
  const rCorrupt = 기본이름합치기(cfg, { schema: 'synk-handwriting-export/v1', items: [{ keyHash: '4444444444444444', date: '2026-12-08', 이름: 'Хулан', 한글: '훌란', 음절: ['훌', '란'] }] });
  assert.deepEqual(rCorrupt, { 결과: '미룸', 까닭: 'SEEN_UNREADABLE' });

  // 6) 영구 푸시 오류(hook declined)는 미룸이 아니라 실패로 기록한다
  fs.rmSync(cfg.자리.이름이력, { force: true });
  fs.rmSync(cfg.자리.이름지문, { force: true });
  원격본문 = Buffer.from(JSON.stringify({
    schema: 'synk-handwriting-export/v1', updatedAt: '2026-12-08T03:00:00Z',
    items: [{ keyHash: '5555555555555555', date: '2026-12-08', 이름: 'Хулан', 한글: '훌란', 음절: ['훌', '란'] }],
  }, null, 2) + '\n');
  const rPermFail = await 받기({ 작업본: w.p.repo, 집, 로컬, 읽기: 읽기목, 올리기: () => ({ ok: false, error: 'remote: hook declined' }), 알림: () => ({ ok: true }), 대기패치안함: true });
  assert.equal(rPermFail.코드, 1);
  assert.equal(rPermFail.요약.미룸.length, 0);
  assert.ok(rPermFail.요약.실패.some((x) => x.includes('PUSH_FAILED')));
});

test('이름 사본의 상태, 복원, 범위, 장부 중 하나라도 어긋나면 올리기와 이력 기록을 보류한다', async (t) => {
  const 상대 = 'docs/마케팅/기획장부/손글씨이름_후보.json';
  const w = await 세상(t, { [상대]: JSON.stringify({ schema: 'synk-handwriting-name-queue/v1', 후보: [] }) });
  const 작업본 = w.p.repo;
  // 시험용 모듈만 별도로 읽어 자식 호출 결과를 바꾼다. 원래 모듈과 실행기는 호출 전에 복원한다.
  const id = require.resolve('../tools/자동화서버/받기.cjs'), 기존 = require.cache[id];
  let 받기판, 실패, checkout, 올림 = 0;
  const 목 = t.mock.method(require('node:child_process'), 'spawnSync', (exe, args, 옵션) => {
    const r = spawnSync(exe, args, 옵션);
    if (args.includes('checkout')) checkout = exe;
    if (args.includes('status') && 실패 === '상태') r.stdout = ' M src/a.js\0';
    if (args.includes('sparse-checkout') && args.includes('set') && 옵션.input.startsWith('/*\n') && 실패 === '복원') r.status = 1;
    if (args.includes('sparse-checkout') && args.includes('list')) {
      if (실패 === '범위') r.stdout = '/docs/\n';
      if (실패 === '장부') fs.appendFileSync(path.join(args[args.indexOf('-C') + 1], 상대), ' ');
    }
    return r;
  });
  try { delete require.cache[id]; 받기판 = 받기모듈(); } finally {
    목.mock.restore();
    if (기존) require.cache[id] = 기존; else delete require.cache[id];
  }
  const c = 받기판.설정({ 작업본, 집: w.d, 로컬: w.d, 올리기: () => { 올림++; return { ok: true }; } });
  const 본체 = process.platform === 'win32' && !process.env.GIT_EXEC_PATH
    ? require('../tools/git-storage-check.cjs').gitExecutable(process.env, false, 작업본) : 'git';
  for (실패 of ['상태', '복원', '범위', '장부']) {
    if (실패 === '장부') git(작업본, 'config', 'remote.origin.promisor', 'false');
    checkout = null;
    const r = 받기판.기본이름합치기(c, { items: [{ keyHash: '1111111111111111', date: '2026-12-08', 이름: 'Анужин', 한글: '아누진', 음절: ['아', '누', '진'] }] });
    assert.deepEqual(r, { 결과: '미룸', 까닭: 실패 === '상태' ? 'GIT_STATUS_FAILED' : 'CHECKOUT_FAILED' }, 실패);
    assert.equal(checkout, 실패 === '장부' ? 'git' : 본체, '부분 복제 설정이 있으면 기존 실행기를 유지한다');
    assert.equal(올림, 0);
    assert.equal(fs.existsSync(c.자리.이름이력), false);
  }
});
