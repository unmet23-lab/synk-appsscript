'use strict';
// 현장 지식 카드 자동 주입 및 최신화 점검기(tools/현장주입.js · tools/lib/현장주입.py · docs/현장카드/*.json) 시험.
// 주의: CI 읽기 대조(tools/ci읽기대조.cjs)가 기록 전용 경로(docs/현장노트/**) 열기를 막으므로
//   저장소 원장 점검은 노트확인: false로 돌리고, 현장노트 비대화 점검은 임시 폴더에서만 시험한다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { 뽑기, 줄글, 도구안내, 훅처리, 점검, 훅설치, MARK } = require('../tools/현장주입.js');

const 뿌리 = path.join(__dirname, '..');
const 도구 = path.join(뿌리, 'tools', '현장주입.js');
const 파이썬도우미 = path.join(뿌리, 'tools', 'lib', '현장주입.py');
const 파이썬 = spawnSync('python', ['-I', '-X', 'utf8', '-c', 'import sys; print(sys.version_info[0])'], { encoding: 'utf8' }).status === 0;

test('실제 docs/현장카드/*.json 네 원장이 스키마, 활성 스택, 유통기한(2026-12-01 기준)을 통과한다', () => {
  const r = 점검({ 뿌리, 기준일: '2026-12-01', 노트확인: false });
  assert.equal(r.원장수 >= 4, true, `원장수 부족: ${r.원장수}`);
  assert.equal(r.활성수 >= 70, true, `활성수 부족: ${r.활성수}`);
  assert.equal(r.코드승격수 >= 3, true);
  assert.equal(r.은퇴수 >= 4, true);
  assert.deepEqual(r.오류, [], `스키마 오류: ${r.오류.join(' / ')}`);
  assert.deepEqual(r.스택충돌, [], `스택 충돌: ${JSON.stringify(r.스택충돌)}`);
  assert.deepEqual(r.만료, [], `기준일 만료: ${JSON.stringify(r.만료)}`);
});

test('영상·브라우저·배포·운영 문맥마다 딱 필요한 5장(1,500자 안쪽)만 뽑고, 무관한 작업은 빈 목록을 낸다', () => {
  const 시드림 = 뽑기({ 뿌리, 명령: 'python -I -X utf8 tools/시드림그림.py C1 prompt.txt --밖 정지', 기준일: '2026-12-01' });
  assert.ok(시드림.length >= 3 && 시드림.length <= 5);
  assert.ok(시드림.every((c) => c.스택 === 'seedream_5.5'));
  assert.ok(줄글(시드림).length <= 1650);

  const 시댄스 = 뽑기({ 뿌리, 파일: 'docs/마케팅/편/영상지시문/C11b.txt', 기준일: '2026-12-01' });
  assert.ok(시댄스.length >= 3 && 시댄스.length <= 5);
  assert.ok(시댄스.some((c) => c.id === 'VID-SDC-01'));

  const 플로우 = 뽑기({ 뿌리, 명령: 'node tools/플로우영상.js 점검 docs/마케팅/편', 기준일: '2026-12-01' });
  assert.ok(플로우.length >= 2);
  assert.ok(플로우.every((c) => c.스택 === 'omni_1.2_flash'));

  const 마감검수 = 뽑기({ 뿌리, 단계: ['마감검수'], 도구: ['영상관문판.py'], 기준일: '2026-12-01' });
  assert.ok(마감검수.some((c) => c.id === 'VID-REV-01'));
  assert.ok(마감검수.some((c) => c.id === 'VID-REV-02'));

  const 에고 = 뽑기({ 뿌리, 명령: 'ego-browser nodejs < run.js', 기준일: '2026-12-01' });
  assert.ok(에고.length >= 3 && 에고.length <= 5);
  assert.ok(에고.some((c) => c.id === 'BRW-EGO-01'));
  assert.ok(에고.some((c) => c.id === 'BRW-EGO-02'));

  const 돌림표 = 뽑기({ 뿌리, 명령: 'node tools/돌림표.js --부터 2026-12-01 --다시 --쓰기', 기준일: '2026-12-01' });
  assert.equal(돌림표[0].id, 'BRW-SNS-02');

  const 딥리서치 = 뽑기({ 뿌리, 명령: 'node tools/카본조사.js 보내기', 기준일: '2026-12-01' });
  assert.ok(딥리서치.some((c) => c.id === 'BRW-WEB-02'));

  const 공개실행 = 뽑기({ 뿌리, 명령: 'node tools/공개.js 올리기 --실행', 기준일: '2026-12-01' });
  assert.ok(공개실행.some((c) => c.id === 'DEP-WEB-01'));
  assert.notEqual(공개실행[0].id, 'OPS-CLI-01');

  const 보호파일수정 = 뽑기({ 뿌리, 파일: 'C:/Users/q1212/Documents/SYNK-appsscript/tools/공개.js', 기준일: '2026-12-01' });
  assert.equal(보호파일수정[0].id, 'OPS-CLI-01');

  const 앱스배포 = 뽑기({ 뿌리, 명령: 'node tools/deploy-security-check.js', 기준일: '2026-12-01' });
  assert.ok(앱스배포.some((c) => c.id === 'DEP-GAS-01'));

  const 회사배포 = 뽑기({ 뿌리, 명령: 'node .tmp/company-release/train.cjs', 기준일: '2026-12-01' });
  assert.ok(회사배포.some((c) => c.id === 'DEP-CMP-01'));

  const 피씨배포 = 뽑기({ 뿌리, 명령: 'node desktop/tools/publish-platform-release.cjs', 기준일: '2026-12-01' });
  assert.ok(피씨배포.some((c) => c.id === 'DEP-PC-01'));

  const 바로올리기 = 뽑기({ 뿌리, 명령: 'node tools/바로올리기.js docs/a.md --실행', 기준일: '2026-12-01' });
  assert.ok(바로올리기.some((c) => c.id === 'OPS-GIT-01'));
  assert.ok(바로올리기.some((c) => c.id === 'OPS-GIT-02'));

  const 검수묶음 = 뽑기({ 뿌리, 명령: 'node tools/검수묶음.mjs 준비 test', 기준일: '2026-12-01' });
  assert.ok(검수묶음.some((c) => c.id === 'OPS-CLI-07'));
  assert.ok(검수묶음.some((c) => c.id === 'OPS-CLI-02'));

  const 자동시험 = 뽑기({ 뿌리, 명령: 'node --test tests/현장주입.test.js', 기준일: '2026-12-01' });
  assert.ok(자동시험.some((c) => c.id === 'OPS-TST-01'));
  assert.ok(자동시험.some((c) => c.id === 'OPS-TST-02'));

  assert.deepEqual(뽑기({ 뿌리, 명령: 'git status', 기준일: '2026-12-01' }), []);
  assert.deepEqual(뽑기({ 뿌리, 명령: 'echo hello', 기준일: '2026-12-01' }), []);
});

test('코드승격, 은퇴스택, 유통기한 만료 카드는 자동 주입에서 빠지고 점검에서 잡힌다', (t) => {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'field-cards-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  fs.mkdirSync(path.join(임시, 'docs', '현장카드'), { recursive: true });
  fs.mkdirSync(path.join(임시, 'docs', '현장노트'), { recursive: true });
  fs.writeFileSync(path.join(임시, 'docs', '현장노트', '샘플.md'), '# 샘플\n\n## 먼저 볼 것\n' + Array.from({ length: 18 }, (_, i) => `- 항목 ${i + 1}`).join('\n') + '\n');
  fs.writeFileSync(path.join(임시, 'docs', '현장카드', '테스트.json'), JSON.stringify({
    판: 1,
    기본유통일: 30,
    활성스택: { 영상: 'seedance_2.5' },
    은퇴스택: ['minimax_h3'],
    카드: [
      { id: 'T-OK', 단계: ['시댄스'], 도구: ['드리미나내기.py'], 스택: 'seedance_2.5', 상태: '활성', 중요도: '높음', 확인일: '2026-11-20', 제목: '살아있는 카드', 행동: '지금 지킬 행동.', 원문: 'docs/현장노트/샘플.md' },
      { id: 'T-EXP', 단계: ['시댄스'], 도구: ['드리미나내기.py'], 스택: 'seedance_2.5', 상태: '활성', 중요도: '높음', 확인일: '2026-09-01', 제목: '만료 카드', 행동: '오래된 행동.', 원문: 'docs/현장노트/샘플.md' },
      { id: 'T-RET', 단계: ['시댄스'], 도구: ['드리미나내기.py'], 스택: 'minimax_h3', 상태: '활성', 중요도: '높음', 확인일: '2026-11-25', 제목: '은퇴스택 카드', 행동: '옛 모델 행동.', 원문: 'docs/현장노트/샘플.md' },
      { id: 'T-PRO', 단계: ['시댄스'], 도구: ['드리미나내기.py'], 스택: 'seedance_2.5', 상태: '코드승격', 중요도: '낮음', 확인일: '2026-11-25', 제목: '승격 카드', 행동: '도구가 막는다.', 원문: 'docs/현장노트/샘플.md' },
    ],
  }, null, 2));

  const 뽑힌것 = 뽑기({ 뿌리: 임시, 단계: ['시댄스'], 기준일: '2026-12-01' });
  assert.deepEqual(뽑힌것.map((c) => c.id), ['T-OK']);

  const 진 = 점검({ 뿌리: 임시, 기준일: '2026-12-01', 노트확인: true });
  assert.deepEqual(진.오류, []);
  assert.deepEqual(진.스택충돌.map((x) => x.id), ['T-RET']);
  assert.deepEqual(진.만료.map((x) => x.id), ['T-EXP']);
  assert.equal(진.노트경보.length, 1);
  assert.equal(진.노트경보[0].먼저볼것항목수, 18);
});

test('PreToolUse 훅은 세션 중복 주입을 막고, 문맥 압축 뒤에는 다시 주입하며, 깨진 입력에도 끝 코드 0이다', (t) => {
  const 상태 = fs.mkdtempSync(path.join(os.tmpdir(), 'field-state-'));
  const 기록파일 = path.join(상태, 'transcript.jsonl');
  t.after(() => fs.rmSync(상태, { recursive: true, force: true }));
  fs.writeFileSync(기록파일, '{"type":"user","timestamp":"2026-12-01T10:00:00Z"}\n');

  const 입력 = {
    hook_event_name: 'PreToolUse',
    session_id: 'sess-001',
    cwd: 뿌리,
    transcript_path: 기록파일,
    tool_name: 'Bash',
    tool_input: { command: 'python -I -X utf8 tools/꾸러미만들기.py docs/마케팅/편 --실행' },
  };
  const 첫 = 훅처리(입력, { 뿌리, 상태폴더: 상태, 기준일: '2026-12-01', 현재ms: 1_700_000_000_000 });
  assert.ok(첫 && 첫.additionalContext.startsWith(MARK));
  assert.ok(첫.ids.length >= 3);

  // 5분 뒤 같은 명령: 이미 주입한 카드는 중복 스킵
  const 중복 = 훅처리(입력, { 뿌리, 상태폴더: 상태, 기준일: '2026-12-01', 현재ms: 1_700_000_300_000 });
  assert.equal(중복, null);

  // 문맥 압축 경계가 생기면 같은 카드도 다시 주입
  fs.appendFileSync(기록파일, JSON.stringify({ type: 'system', subtype: 'compact_boundary', timestamp: '2026-12-01T10:10:00Z' }) + '\n');
  const 압축뒤 = 훅처리(입력, { 뿌리, 상태폴더: 상태, 기준일: '2026-12-01', 현재ms: 1_700_000_600_000 });
  assert.ok(압축뒤 && 압축뒤.ids.length >= 3);

  // 발동 로그(기록.jsonl)가 남았는지 확인
  const 로그줄 = fs.readFileSync(path.join(상태, '기록.jsonl'), 'utf8').trim().split('\n');
  assert.equal(로그줄.length, 2);

  // CLI 훅 실행 — 깨진 입력과 무관한 도구 모두 끝 코드 0 · 빈 출력
  const 깨짐 = spawnSync(process.execPath, [도구, '훅'], { input: '{깨짐', encoding: 'utf8' });
  assert.equal(깨짐.status, 0);
  assert.equal(깨짐.stdout, '');

  const 꺼짐 = spawnSync(process.execPath, [도구, '뽑기', '--단계', '시댄스'], {
    encoding: 'utf8',
    env: { ...process.env, SYNK_FIELD_CARDS: 'off' },
  });
  assert.equal(꺼짐.status, 0);
  assert.equal(꺼짐.stdout.trim(), '');
});

test('Python 헬퍼(tools/lib/현장주입.py)도 -I 격리 모드에서 같은 활성 카드를 뽑는다', { skip: !파이썬 && '파이썬 없음' }, () => {
  const 스크립트 = [
    'import importlib.util, json',
    `spec = importlib.util.spec_from_file_location("현장주입", ${JSON.stringify(파이썬도우미)})`,
    'mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)',
    'ids = [c["id"] for c in mod.뽑기(단계=["마감검수"], 도구=["영상관문판.py"], 기준일="2026-12-01")]',
    'print(json.dumps(ids, ensure_ascii=False))',
  ].join('\n');
  const r = spawnSync('python', ['-I', '-X', 'utf8', '-c', 스크립트], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const ids = JSON.parse(r.stdout);
  assert.ok(ids.includes('VID-REV-01'));
  assert.ok(ids.includes('VID-REV-02'));
});

test('훅설치는 운영 사본 존재 확인, 미리보기, 백업 후 등록(autoMode 보존), 멱등성을 지킨다', (t) => {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'field-hook-install-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  const 운영사본 = path.join(임시, 'ops');
  const 설정 = path.join(임시, 'settings.json');
  const 원본객체 = {
    hooks: {
      PreToolUse: [
        { matcher: 'Artifact', hooks: [{ type: 'command', command: 'echo art', timeout: 30 }] },
      ],
    },
    autoMode: { allow: ['keep-me'] },
  };
  const 원본글 = JSON.stringify(원본객체, null, 2) + '\n';
  fs.writeFileSync(설정, 원본글, 'utf8');

  const 없음 = 훅설치({ 설정, 운영사본, 실행: true });
  assert.equal(없음.상태, '스크립트없음');
  assert.equal(없음.적용됨, false);
  assert.equal(fs.readFileSync(설정, 'utf8'), 원본글);

  fs.mkdirSync(path.join(운영사본, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(운영사본, 'tools', '현장주입.js'), '// stub\n', 'utf8');

  const 미리 = 훅설치({ 설정, 운영사본, 실행: false });
  assert.equal(미리.상태, '미리보기');
  assert.equal(미리.적용됨, false);
  assert.equal(fs.readFileSync(설정, 'utf8'), 원본글);

  const 설치 = 훅설치({ 설정, 운영사본, 실행: true });
  assert.equal(설치.상태, '설치됨');
  assert.equal(설치.적용됨, true);
  assert.ok(설치.백업경로 && fs.existsSync(설치.백업경로));
  assert.equal(fs.readFileSync(설치.백업경로, 'utf8'), 원본글);

  const 바뀐객체 = JSON.parse(fs.readFileSync(설정, 'utf8'));
  assert.equal(바뀐객체.hooks.PreToolUse.length, 2);
  assert.equal(바뀐객체.hooks.PreToolUse[0].matcher, 'Artifact');
  assert.equal(바뀐객체.hooks.PreToolUse[1].matcher, 'Bash|Write|Edit');
  assert.ok(바뀐객체.hooks.PreToolUse[1].hooks[0].command.includes('현장주입.js'));
  assert.deepEqual(바뀐객체.autoMode, { allow: ['keep-me'] });

  const 두번째 = 훅설치({ 설정, 운영사본, 실행: true });
  assert.equal(두번째.상태, '이미설치됨');
  assert.equal(두번째.적용됨, false);
  assert.equal(JSON.parse(fs.readFileSync(설정, 'utf8')).hooks.PreToolUse.length, 2);
});

test('도구안내는 시험 문맥·json에서 생략하고, 실제 실행에서는 30분 중복 억제와 발동 기록을 남긴다', (t) => {
  const 상태폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'field-cli-guide-'));
  t.after(() => fs.rmSync(상태폴더, { recursive: true, force: true }));

  // NODE_TEST_CONTEXT 안에서는 기본(테스트생략: true)으로 출력하지 않는다
  const 생략 = 도구안내({ 뿌리, 단계: ['공개'], 도구: ['공개.js'], 상태폴더, 출력: false, 기준일: '2026-12-01' });
  assert.equal(생략, '');

  // --json이면 테스트생략: false여도 생략한다
  const 제이슨 = 도구안내({ 뿌리, 단계: ['공개'], 도구: ['공개.js'], json: true, 테스트생략: false, 상태폴더, 출력: false, 기준일: '2026-12-01' });
  assert.equal(제이슨, '');

  // 첫 호출은 카드를 돌려주고 기록.jsonl에 남긴다
  const 기준ms = Date.parse('2026-12-01T10:00:00.000Z');
  const 첫글 = 도구안내({
    뿌리, 단계: ['공개', '배포'], 도구: ['공개.js'], 최대: 3, 머리말: 'synk.im 공개 주의',
    테스트생략: false, 출력: false, 상태폴더, 현재ms: 기준ms, 기준일: '2026-12-01',
  });
  assert.match(첫글, /\[현장 지식 카드\] synk\.im 공개 주의/);
  assert.match(첫글, /DEP-WEB-/);
  const 기록파일 = path.join(상태폴더, '기록.jsonl');
  assert.ok(fs.existsSync(기록파일));
  assert.match(fs.readFileSync(기록파일, 'utf8'), /"source":"cli"/);

  // 10분 뒤 같은 도구 재호출은 중복 억제
  const 십분뒤 = 도구안내({
    뿌리, 단계: ['공개', '배포'], 도구: ['공개.js'], 최대: 3,
    테스트생략: false, 출력: false, 상태폴더, 현재ms: 기준ms + 10 * 60 * 1000, 기준일: '2026-12-01',
  });
  assert.equal(십분뒤, '');

  // 31분 뒤 재호출은 다시 띄운다
  const 삼십일분뒤 = 도구안내({
    뿌리, 단계: ['공개', '배포'], 도구: ['공개.js'], 최대: 3,
    테스트생략: false, 출력: false, 상태폴더, 현재ms: 기준ms + 31 * 60 * 1000, 기준일: '2026-12-01',
  });
  assert.match(삼십일분뒤, /DEP-WEB-/);
});
