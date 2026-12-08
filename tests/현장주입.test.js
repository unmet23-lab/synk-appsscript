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
const { 뽑기, 줄글, 도구안내, 훅처리, 점검, 훅설치, 수확, 명령머리, 비밀지우기, 지적문장, 프로젝트폴더이름, MARK } = require('../tools/현장주입.js');

const 뿌리 = path.join(__dirname, '..');
const 도구 = path.join(뿌리, 'tools', '현장주입.js');
const 파이썬도우미 = path.join(뿌리, 'tools', 'lib', '현장주입.py');
// Windows는 python, 리눅스 일꾼은 python3만 있을 수 있다 — 3판이 도는 첫 이름을 쓴다
const 파이썬 = ['python', 'python3'].find((p) => spawnSync(p, ['-I', '-X', 'utf8', '-c', 'import sys; assert sys.version_info[0] == 3'], { encoding: 'utf8' }).status === 0) || null;

test('실제 docs/현장카드/*.json 다섯 원장이 스키마, 활성 스택, 유통기한(2026-12-02 기준)을 통과한다', () => {
  const r = 점검({ 뿌리, 기준일: '2026-12-02', 노트확인: false });
  assert.equal(r.원장수 >= 5, true, `원장수 부족: ${r.원장수}`);
  assert.equal(r.활성수 >= 85, true, `활성수 부족: ${r.활성수}`);
  assert.equal(r.코드승격수 >= 3, true);
  assert.equal(r.은퇴수 >= 5, true);
  assert.deepEqual(r.오류, [], `스키마 오류: ${r.오류.join(' / ')}`);
  assert.deepEqual(r.스택충돌, [], `스택 충돌: ${JSON.stringify(r.스택충돌)}`);
  assert.deepEqual(r.만료, [], `기준일 만료: ${JSON.stringify(r.만료)}`);
});

test('AE 마감 · 직시청 계측 새 카드(VID-AE-01 · VID-AE-02 · VID-REV-06)는 12-02와 12-07 기준 모두 오류 · 스택충돌 · 만료가 없고 문맥대로 뽑힌다', () => {
  const 새카드 = ['VID-AE-01', 'VID-AE-02', 'VID-REV-06'];
  const 원장 = JSON.parse(fs.readFileSync(path.join(뿌리, 'docs', '현장카드', '영상.json'), 'utf8'));
  for (const id of 새카드) assert.ok(원장.카드.some((c) => c.id === id && c.상태 === '활성'), `${id} 활성 카드 없음`);
  for (const 기준일 of ['2026-12-02', '2026-12-07']) {
    const r = 점검({ 뿌리, 기준일, 노트확인: false });
    const 걸림 = (목록) => 목록.filter((x) => 새카드.some((id) => JSON.stringify(x).includes(id)));
    assert.deepEqual(r.오류, [], `${기준일} 스키마 오류: ${r.오류.join(' / ')}`);
    assert.deepEqual(r.스택충돌, [], `${기준일} 스택 충돌: ${JSON.stringify(r.스택충돌)}`);
    assert.deepEqual(r.만료, [], `${기준일} 만료: ${JSON.stringify(r.만료)}`);
    assert.deepEqual([...걸림(r.오류), ...걸림(r.스택충돌), ...걸림(r.만료)], []);
  }

  const 에펙 = 뽑기({ 뿌리, 명령: 'node tools/vfx/에펙_조립.mjs --계획 a.json --밖 out --모드 ai직결', 기준일: '2026-12-07' });
  assert.ok(에펙.some((c) => c.id === 'VID-AE-01'), JSON.stringify(에펙.map((c) => c.id)));
  assert.ok(에펙.some((c) => c.id === 'VID-AE-02'), JSON.stringify(에펙.map((c) => c.id)));
  assert.ok(에펙.length <= 5);
  assert.ok(줄글(에펙).length <= 1650);

  const 직시청 = 뽑기({ 뿌리, 명령: 'node tools/영상직시청관문.mjs final.mp4', 기준일: '2026-12-07' });
  assert.ok(직시청.some((c) => c.id === 'VID-REV-06'), JSON.stringify(직시청.map((c) => c.id)));
  assert.ok(직시청.length <= 5);
  assert.ok(줄글(직시청).length <= 1650);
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

  const 자동시험 = 뽑기({ 뿌리, 명령: 'node --test tests/현장주입.test.js', 기준일: '2026-12-02' });
  assert.ok(자동시험.some((c) => c.id === 'OPS-TST-01'));
  assert.ok(자동시험.some((c) => c.id === 'OPS-TST-02'));

  const 수요스캔 = 뽑기({ 뿌리, 명령: 'node tools/수요스캔/스캔.js lab-mn', 기준일: '2026-12-02' });
  assert.ok(수요스캔.some((c) => c.id === 'COL-YT-01'));
  assert.ok(수요스캔.some((c) => c.id === 'COL-YT-03'));

  const 릴스수집 = 뽑기({ 뿌리, 명령: 'node tools/수요스캔/릴스.js 읽기 lab-mn', 기준일: '2026-12-02' });
  assert.ok(릴스수집.some((c) => c.id === 'COL-IG-01'));

  const 디자인수집 = 뽑기({ 뿌리, 명령: 'node tools/수집/디자인참고.js 전부', 기준일: '2026-12-02' });
  assert.ok(디자인수집.some((c) => c.id === 'COL-WEB-01'));

  assert.deepEqual(뽑기({ 뿌리, 명령: 'git status', 기준일: '2026-12-02' }), []);
  assert.deepEqual(뽑기({ 뿌리, 명령: 'echo hello', 기준일: '2026-12-02' }), []);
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
  const r = spawnSync(파이썬, ['-I', '-X', 'utf8', '-c', 스크립트], { encoding: 'utf8' });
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

test('훅설치는 Rust 판(synk-field-cards-hook.exe)이 이미 등록된 설정에 Node 훅을 중복 추가하지 않는다', (t) => {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'field-hook-rust-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  const 운영사본 = path.join(임시, 'ops');
  fs.mkdirSync(path.join(운영사본, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(운영사본, 'tools', '현장주입.js'), '// stub\n', 'utf8');
  const 설정 = path.join(임시, 'settings.json');
  const 원본글 = JSON.stringify({
    hooks: {
      PreToolUse: [
        { matcher: 'Bash|Write|Edit', hooks: [{ type: 'command', command: '"C:/Users/u/AppData/Local/SYNK/field-cards-hook/synk-field-cards-hook.exe"', timeout: 10 }] },
      ],
    },
  }, null, 2) + '\n';
  fs.writeFileSync(설정, 원본글, 'utf8');

  const 결과 = 훅설치({ 설정, 운영사본, 실행: true });
  assert.equal(결과.상태, '이미설치됨');
  assert.equal(결과.적용됨, false);
  assert.equal(fs.readFileSync(설정, 'utf8'), 원본글);

  // Windows에서 같은 파일을 가리키는 대문자 경로도 이미 등록된 것으로 본다.
  const 대문자글 = JSON.stringify({
    hooks: {
      PreToolUse: [
        { matcher: 'Bash|Write|Edit', hooks: [{ type: 'command', command: '"C:/USERS/U/APPDATA/LOCAL/SYNK/FIELD-CARDS-HOOK/SYNK-FIELD-CARDS-HOOK.EXE"', timeout: 10 }] },
      ],
    },
  }, null, 2) + '\n';
  fs.writeFileSync(설정, 대문자글, 'utf8');
  const 대문자결과 = 훅설치({ 설정, 운영사본, 실행: true });
  assert.equal(대문자결과.상태, '이미설치됨');
  assert.equal(대문자결과.적용됨, false);
  assert.equal(fs.readFileSync(설정, 'utf8'), 대문자글);
  assert.equal(JSON.parse(fs.readFileSync(설정, 'utf8')).hooks.PreToolUse.length, 1);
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

// ── 수확: 세션 기록의 지적과 반복 오류 → 후보 카드 ─────────────────────────
// 시험은 이 PC의 실제 세션 기록(~/.claude/projects)을 읽지 않는다. 가짜 기록 뿌리를 옵션(기록뿌리)이나
// 환경 변수(SYNK_FIELD_HARVEST_DIR)로 준다.

function KST오늘() {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function 가짜원장(뿌리, 카드들) {
  fs.mkdirSync(path.join(뿌리, 'docs', '현장카드'), { recursive: true });
  fs.mkdirSync(path.join(뿌리, 'docs', '현장노트'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'docs', '현장노트', '샘플.md'), '# 샘플\n');
  fs.writeFileSync(path.join(뿌리, 'docs', '현장카드', '운영.json'), JSON.stringify({
    판: 1, 기본유통일: 60, 활성스택: { git: 'barooligi' }, 은퇴스택: [], 카드: 카드들,
  }, null, 2));
}

function 가짜카드(id, 도구, 제목, 행동, 단계 = ['git']) {
  return { id, 단계, 도구, 스택: 'barooligi', 상태: '활성', 중요도: '높음', 확인일: KST오늘(), 제목, 행동, 원문: 'docs/현장노트/샘플.md' };
}

// 세션 기록 한 줄씩 만드는 도우미. Claude Code 기록과 같은 키 순서(parentUuid · isSidechain · … · type · message)를 지킨다.
function 기록짓기(세션, 시작ms) {
  const 줄들 = [];
  let n = 0;
  const 시각 = (분) => new Date(시작ms + 분 * 60000).toISOString();
  return {
    줄들,
    답(분, 블록들, { 곁가지 = false } = {}) {
      줄들.push(JSON.stringify({ parentUuid: `p${n}`, isSidechain: 곁가지, message: { role: 'assistant', content: 블록들 }, type: 'assistant', uuid: `a${n++}`, timestamp: 시각(분), sessionId: 세션 }));
    },
    부름(분, id, 이름, 입력) {
      this.답(분, [{ type: 'tool_use', id, name: 이름, input: 입력 }]);
    },
    결과(분, id, 글, 오류 = true) {
      줄들.push(JSON.stringify({ parentUuid: `p${n}`, isSidechain: false, promptId: 'q', type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: 글, is_error: 오류 }] }, uuid: `u${n++}`, timestamp: 시각(분), sessionId: 세션 }));
    },
    사람(분, 글, { 출처 = 'human', 곁가지 = false } = {}) {
      줄들.push(JSON.stringify({ parentUuid: `p${n}`, isSidechain: 곁가지, promptId: 'q', type: 'user', message: { role: 'user', content: 글 }, uuid: `h${n++}`, timestamp: 시각(분), origin: { kind: 출처 }, promptSource: 'sdk', sessionId: 세션 }));
    },
    잡줄() {
      줄들.push(JSON.stringify({ type: 'api-request-blob', sessionId: 세션, message: 'x'.repeat(200_000) }));
    },
    쓰기(폴더) {
      fs.mkdirSync(폴더, { recursive: true });
      fs.writeFileSync(path.join(폴더, `${세션}.jsonl`), 줄들.join('\n') + '\n');
    },
  };
}

/** 지적 1건, 반복 오류(바로올리기 3회/2세션 · Grep 2회 · 그림굽기 2회)와 걸러야 할 잡음을 담은 가짜 기록 뿌리. */
function 가짜세션기록(기록뿌리, 접두, 지금) {
  const 시작 = 지금 - 2 * 3600 * 1000; // 분 0 = 두 시간 전
  const s1 = 기록짓기('sess-main-1', 시작);
  // 창(24시간) 밖의 옛 오류는 세지 않는다
  s1.부름(-30 * 60, 'old1', 'Bash', { command: 'node tools/바로올리기.js docs/a.md --실행' });
  s1.결과(-30 * 60 + 1, 'old1', 'Exit code 1\n[멈춤] 올릴 판 검사에 걸렸다');
  s1.잡줄();
  s1.부름(0, 'tu1', 'Bash', { command: 'cd "C:/Users/someone/repo" && node tools/바로올리기.js docs/a.md --실행' });
  s1.결과(1, 'tu1', 'Exit code 1\n[멈춤] 올릴 판 검사에 걸렸다 sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAA');
  s1.부름(10, 'tu2', 'Bash', { command: 'node tools/바로올리기.js docs/a.md --실행' });
  s1.결과(11, 'tu2', 'Exit code 1\n[멈춤] 올릴 판 검사에 걸렸다');
  s1.부름(15, 'tu3', 'Grep', { pattern: 'x', path: 'C:/Users/someone/repo' });
  s1.결과(16, 'tu3', 'Ripgrep search timed out after 20 seconds. The search may have matched files.');
  s1.부름(17, 'tu4', 'Grep', { pattern: 'y' });
  s1.결과(18, 'tu4', 'Ripgrep search timed out after 20 seconds. The search may have matched files.');
  s1.부름(20, 'tu5', 'Bash', { command: 'node tools/그림굽기.js 굽기 C1' });
  s1.결과(21, 'tu5', 'Exit code 1\ncodex 로그인 만료: 다시 로그인하세요');
  s1.부름(22, 'tu6', 'Bash', { command: 'node tools/그림굽기.js 굽기 C2' });
  s1.결과(23, 'tu6', 'Exit code 1\ncodex 로그인 만료: 다시 로그인하세요');
  // 사람이 막은 부름은 실수가 아니다
  s1.부름(25, 'tu7', 'mcp__ccd_session_mgmt__archive_session', { id: 'x' });
  s1.결과(26, 'tu7', "The user doesn't want to proceed with this tool use. The tool use was rejected.");
  s1.부름(27, 'tu8', 'mcp__ccd_session_mgmt__archive_session', { id: 'y' });
  s1.결과(28, 'tu8', "The user doesn't want to proceed with this tool use. The tool use was rejected.");
  // grep 끝 코드 1(찾은 것 없음)은 오류가 아니다
  s1.부름(29, 'tu9', 'Bash', { command: 'grep -n foo a.txt' });
  s1.결과(29, 'tu9', 'Exit code 1');
  s1.부름(29, 'tu10', 'Bash', { command: 'grep -n foo b.txt' });
  s1.결과(29, 'tu10', 'Exit code 1');
  // 지적: 직전 행동은 git push, 기록용 도구(계획표)는 직전 행동으로 치지 않는다
  s1.답(30, [{ type: 'text', text: 'master에 올렸습니다.' }, { type: 'tool_use', id: 'tu11', name: 'Bash', input: { command: 'git push origin master' } }]);
  s1.결과(31, 'tu11', 'ok', false);
  s1.부름(31, 'tu12', 'mcp__ccd_turn__update_plan', { advance: true });
  s1.사람(32, '아니 왜 또 master에 바로 올렸어 비밀번호는 hunter2 메일 me@example.com 토큰 ghp_ABCDEFGHIJKLMNOPQRSTUVWX 몇번말해');
  // 사람 말이 아닌 것들: 작업 알림, 곁가지(하위 에이전트), 앱의 재시도 단추
  s1.답(33, [{ type: 'text', text: '다시 해 보겠습니다.' }]);
  s1.사람(34, '<task-notification>다시 하지마</task-notification> 하지마', { 출처: 'task-notification' });
  s1.사람(35, '하지마 잘못했어', { 곁가지: true });
  s1.사람(36, '다시 시도해 주세요');
  s1.쓰기(path.join(기록뿌리, 접두));

  const s2 = 기록짓기('sess-wt-2', 시작);
  s2.부름(40, 'w1', 'Bash', { command: 'node tools/바로올리기.js docs/b.md --실행' });
  s2.결과(41, 'w1', 'Exit code 1\n[멈춤] 올릴 판 검사에 걸렸다');
  s2.쓰기(path.join(기록뿌리, `${접두}--claude-worktrees-abc`));

  // 다른 프로젝트 폴더는 읽지 않는다
  const s9 = 기록짓기('sess-other-9', 시작);
  for (const id of ['o1', 'o2']) {
    s9.부름(50, id, 'Bash', { command: 'node tools/바로올리기.js docs/c.md --실행' });
    s9.결과(51, id, 'Exit code 1\n[멈춤] 올릴 판 검사에 걸렸다');
  }
  s9.사람(52, '하지마 잘못했어');
  s9.쓰기(path.join(기록뿌리, 'C--Other-project'));
  return { 시작 };
}

test('명령 머리는 cd · timeout · 환경 변수를 벗기고 「프로그램 대본 부명령」만 남기며, 비밀은 지운다', () => {
  assert.equal(명령머리('cd "C:/x y" && python -I -X utf8 tools/시드림그림.py C1 prompt.txt'), 'python 시드림그림.py');
  assert.equal(명령머리('node tools/공개.js 올리기 --실행'), 'node 공개.js 올리기');
  assert.equal(명령머리('node --test --test-name-pattern "11-30" tests/현장주입.test.js'), 'node --test 현장주입.test.js');
  assert.equal(명령머리('timeout 600 node tools/바로올리기.js a.md --실행'), 'node 바로올리기.js');
  assert.equal(명령머리('MSYS_NO_PATHCONV=1 git push origin master'), 'git push');
  assert.equal(명령머리('& "C:\\Program Files\\nodejs\\node.exe" tools/x.js 점검'), 'node x.js 점검');
  assert.equal(명령머리("node - <<'EOF'\nconsole.log(1)\nEOF"), 'node -');

  const 지운 = 비밀지우기('key=abc123 sk-ant-api03-ZZZZZZZZZZZZZZZZZZZZ ghp_ABCDEFGHIJKLMNOPQRSTUV 비밀번호는 hunter2 me@example.com 010-1234-5678 https://x.example.com/a?token=zz C:/Users/someone/Documents/repo/tools/공개.js');
  for (const 샌것 of ['abc123', 'sk-ant', 'ghp_', 'hunter2', 'me@example.com', '1234-5678', 'token=zz', 'someone']) {
    assert.ok(!지운.includes(샌것), `${샌것}이(가) 남음: ${지운}`);
  }
  assert.match(지운, /공개\.js/);
  assert.match(지운, /x\.example\.com/);

  assert.equal(지적문장('이번 주 콘텐츠 만들어줘'), '');
  assert.equal(지적문장('아니면 이걸로 해도 돼'), '');
  assert.equal(지적문장('다시 시도해 주세요'), '');
  assert.equal(지적문장('좋아. 근데 왜 또 master에 올렸어? 고마워'), '근데 왜 또 master에 올렸어?');
});

test('수확은 지적과 같은 명령 머리의 반복 오류만 후보로 만들고, 잡음 · 다른 프로젝트 · 겹치는 카드는 뺀다(미리 보기는 쓰지 않음)', (t) => {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'field-harvest-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  const 원장뿌리 = path.join(임시, 'repo');
  const 기록뿌리 = path.join(임시, 'projects');
  const 상태 = path.join(임시, 'state');
  가짜원장(원장뿌리, [
    가짜카드('OPS-T-01', ['그림굽기.js', 'codex'], 'codex 로그인 만료되면 그림굽기가 멈춘다', 'codex 로그인을 먼저 갱신하고 굽는다.', ['AI_CLI']),
  ]);
  const 지금 = Date.now();
  가짜세션기록(기록뿌리, 'C--fake-SYNK', 지금);

  const r = 수확({ 뿌리: 원장뿌리, 기록뿌리, 접두들: ['C--fake-SYNK'], 상태폴더: 상태, 현재ms: 지금, 시간: 24 });
  assert.equal(r.읽은파일, 2, '공용 작업본과 워크트리 폴더의 두 기록만 읽는다');
  assert.equal(r.실행, false);
  assert.equal(fs.existsSync(path.join(원장뿌리, 'docs', '현장카드', '후보.json')), false, '미리 보기는 후보.json을 만들지 않는다');

  const 지적 = r.후보.filter((c) => c.수확.종류 === '지적');
  assert.equal(지적.length, 1, JSON.stringify(지적.map((c) => c.제목)));
  assert.equal(지적[0].상태, '후보');
  assert.equal(지적[0].수확.직전행동, 'Bash git push');
  assert.ok(지적[0].도구.includes('git'));
  assert.match(지적[0].제목, /왜 또 master/);

  const 반복 = r.후보.filter((c) => c.수확.종류 === '반복오류');
  const 올리기 = 반복.find((c) => c.수확.명령머리 === 'node 바로올리기.js');
  assert.ok(올리기, JSON.stringify(반복.map((c) => c.제목)));
  assert.equal(올리기.수확.횟수, 3, '창 밖 옛 오류와 다른 프로젝트 오류는 세지 않는다');
  assert.equal(올리기.수확.세션수, 2);
  assert.ok(올리기.도구.includes('바로올리기.js'));
  assert.ok(올리기.단계.includes('git'));
  const 검색 = 반복.find((c) => c.수확.도구 === 'Grep');
  assert.ok(검색 && 검색.도구.includes('Grep'));
  assert.equal(반복.length, 2, `사람이 막은 부름과 grep 끝 코드 1은 오류로 세지 않는다: ${반복.map((c) => c.제목).join(' / ')}`);

  assert.deepEqual(r.겹침.map((x) => x.겹친카드), ['OPS-T-01'], '도구와 핵심 낱말이 겹치는 기존 카드가 있으면 넣지 않는다');

  // 후보에는 40자 안쪽 요약 · 도구 이름 · 명령 머리만 남고 비밀과 개인정보는 없다
  const 글 = JSON.stringify(r);
  for (const 샌것 of ['hunter2', 'me@example.com', 'ghp_', 'sk-ant', 'someone', '하지마 잘못했어', '다시 시도해']) {
    assert.ok(!글.includes(샌것), `${샌것}이(가) 후보에 남음`);
  }
  for (const c of r.후보) {
    assert.ok(c.id.startsWith('CAND-'));
    assert.ok(c.행동.length <= 280);
    const 따옴 = /「([^」]*)」/.exec(c.제목);
    if (따옴) assert.ok(따옴[1].length <= 40, `요약이 40자를 넘음: ${따옴[1]}`);
  }
});

test('수확 --실행은 후보.json에 덧붙이고 다시 돌려도 겹쳐 넣지 않으며, 후보 카드는 뽑기와 훅이 꽂지 않는다', (t) => {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'field-harvest-run-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  const 원장뿌리 = path.join(임시, 'repo');
  const 기록뿌리 = path.join(임시, 'projects');
  const 상태 = path.join(임시, 'state');
  가짜원장(원장뿌리, [가짜카드('OPS-T-09', ['ego-browser'], '브라우저 카드', '브라우저 행동.', ['브라우저'])]);
  const 지금 = Date.now();
  가짜세션기록(기록뿌리, 'C--fake-SYNK', 지금);

  const 첫 = 수확({ 뿌리: 원장뿌리, 기록뿌리, 접두들: ['C--fake-SYNK'], 상태폴더: 상태, 현재ms: 지금, 실행: true });
  const 후보파일 = path.join(원장뿌리, 'docs', '현장카드', '후보.json');
  assert.ok(첫.저장 && fs.existsSync(후보파일));
  const 저장된 = JSON.parse(fs.readFileSync(후보파일, 'utf8'));
  assert.equal(저장된.카드.length, 첫.후보.length);
  assert.ok(저장된.카드.every((c) => c.상태 === '후보'));
  assert.ok(!fs.readFileSync(후보파일, 'utf8').includes('hunter2'));

  const 두번째 = 수확({ 뿌리: 원장뿌리, 기록뿌리, 접두들: ['C--fake-SYNK'], 상태폴더: 상태, 현재ms: 지금, 실행: true });
  assert.equal(두번째.후보.length, 0);
  assert.equal(두번째.이미후보, 첫.후보.length);
  assert.equal(JSON.parse(fs.readFileSync(후보파일, 'utf8')).카드.length, 첫.후보.length);

  // 점검은 후보를 오류 없이 센다
  const 진 = 점검({ 뿌리: 원장뿌리, 상태폴더: 상태, 기준일: KST오늘(), 노트확인: true });
  assert.deepEqual(진.오류, []);
  assert.equal(진.후보수, 첫.후보.length);
  assert.equal(진.활성수, 1);

  // 후보 카드의 도구와 딱 맞는 명령이어도 뽑기와 훅은 꽂지 않는다
  const 후보아이디 = new Set(첫.후보.map((c) => c.id));
  const 뽑힌 = 뽑기({ 뿌리: 원장뿌리, 명령: 'node tools/바로올리기.js docs/a.md --실행', 단계: ['git', '미분류', '지적'], 도구: ['Grep', 'git', '바로올리기.js'], 기준일: KST오늘() });
  assert.ok(뽑힌.every((c) => !후보아이디.has(c.id)), JSON.stringify(뽑힌.map((c) => c.id)));
  const 훅 = 훅처리({ session_id: 's', cwd: 원장뿌리, tool_name: 'Bash', tool_input: { command: 'node tools/바로올리기.js docs/a.md --실행' } }, { 뿌리: 원장뿌리, 상태폴더: 상태, 기준일: KST오늘() });
  assert.ok(!훅 || 훅.ids.every((id) => !후보아이디.has(id)));

  // 후보.json 안에서 상태만 활성으로 바꾸면 꽂히지 않으므로 점검이 영역 원장으로 옮기라고 알린다
  const 바꾼 = JSON.parse(fs.readFileSync(후보파일, 'utf8'));
  바꾼.카드[0].상태 = '활성';
  바꾼.카드[0].스택 = 'barooligi';
  fs.writeFileSync(후보파일, JSON.stringify(바꾼, null, 2));
  const 진2 = 점검({ 뿌리: 원장뿌리, 상태폴더: 상태, 기준일: KST오늘(), 노트확인: true });
  assert.equal(진2.오류.length, 1);
  assert.match(진2.오류[0], /영역 원장으로 옮긴다/);
  assert.ok(뽑기({ 뿌리: 원장뿌리, 도구: 바꾼.카드[0].도구, 단계: 바꾼.카드[0].단계, 기준일: KST오늘() }).every((c) => c.id !== 바꾼.카드[0].id));
});

test('점검은 카드별 30일 발동 횟수와, 수확이 잰 재발(발동 뒤 같은 세션의 같은 도구 · 같은 낱말 오류)을 한 칸에 보인다', (t) => {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'field-recur-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  const 원장뿌리 = path.join(임시, 'repo');
  const 기록뿌리 = path.join(임시, 'projects');
  const 상태 = path.join(임시, 'state');
  가짜원장(원장뿌리, [
    가짜카드('OPS-T-01', ['그림굽기.js', 'codex'], 'codex 로그인 만료되면 그림굽기가 멈춘다', 'codex 로그인을 먼저 갱신하고 굽는다.', ['AI_CLI']),
    가짜카드('OPS-T-02', ['ego-browser'], '브라우저 탭을 닫지 않으면 쌓인다', '탭을 닫는다.', ['브라우저']),
    가짜카드('OPS-T-03', ['바로올리기.js'], '가지 작업에 --가지를 빼면 master로 간다', '--가지를 붙인다.'),
    가짜카드('OPS-T-04', ['playwright'], '한 번도 안 꽂힌 카드', '행동.', ['시험']),
  ]);
  const 지금 = Date.now();
  const { 시작 } = 가짜세션기록(기록뿌리, 'C--fake-SYNK', 지금);
  const 분 = (m) => new Date(시작 + m * 60000).toISOString();
  fs.mkdirSync(상태, { recursive: true });
  fs.writeFileSync(path.join(상태, '기록.jsonl'), [
    // 그림굽기 카드가 꽂힌 뒤(19분) 같은 세션에서 codex 로그인 만료 오류가 두 번 났다 → 재발
    { ts: 분(19), session: 'sess-main-1', tool: 'Bash', ids: ['OPS-T-01'] },
    // 브라우저 카드는 꽂힌 뒤 같은 도구 오류가 없다 → 재발 없음
    { ts: 분(19), session: 'sess-main-1', tool: 'Bash', ids: ['OPS-T-02'] },
    // 세션 없는 CLI 발동은 잴 수 없다
    { ts: 분(5), source: 'cli', tool: '바로올리기.js', ids: ['OPS-T-03'] },
  ].map((x) => JSON.stringify(x)).join('\n') + '\n');

  const r = 수확({ 뿌리: 원장뿌리, 기록뿌리, 접두들: ['C--fake-SYNK'], 상태폴더: 상태, 현재ms: 지금 });
  assert.deepEqual(r.재발, { 잰사건: 2, 재발사건: 1 });
  assert.ok(fs.existsSync(path.join(상태, '재발.json')));

  const 진 = 점검({ 뿌리: 원장뿌리, 상태폴더: 상태, 기준일: KST오늘(), 노트확인: false });
  const 칸 = Object.fromEntries(진.카드별.map((c) => [c.id, c]));
  assert.equal(칸['OPS-T-01'].발동, 1);
  assert.equal(칸['OPS-T-01'].재발칸, '1/1');
  assert.equal(칸['OPS-T-02'].재발칸, '0/1');
  assert.equal(칸['OPS-T-03'].발동, 1);
  assert.equal(칸['OPS-T-03'].재발칸, '재지 못함');
  assert.equal(칸['OPS-T-04'].발동, 0);
  assert.equal(칸['OPS-T-04'].재발칸, '재지 못함');
  assert.ok(진.재발측정.갱신);
});

test('CLI 수확은 환경 변수로 받은 가짜 기록만 읽고, 기본은 미리 보기이며 끝 코드 0이다', (t) => {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'field-harvest-cli-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  const 원장뿌리 = path.join(임시, 'repo');
  const 기록뿌리 = path.join(임시, 'projects');
  const 상태 = path.join(임시, 'state');
  가짜원장(원장뿌리, [가짜카드('OPS-T-09', ['ego-browser'], '브라우저 카드', '브라우저 행동.', ['브라우저'])]);
  // 기본 접두는 원장 뿌리(공용 작업본)의 Claude Code 프로젝트 폴더 이름이다
  가짜세션기록(기록뿌리, 프로젝트폴더이름(원장뿌리), Date.now());
  const env = { ...process.env, SYNK_FIELD_HARVEST_DIR: 기록뿌리, SYNK_FIELD_CARDS_ROOT: 원장뿌리, SYNK_FIELD_CARDS_STATE: 상태 };

  const 제이슨 = spawnSync(process.execPath, [도구, '수확', '--시간', '24', '--json'], { encoding: 'utf8', env });
  assert.equal(제이슨.status, 0, 제이슨.stderr);
  const r = JSON.parse(제이슨.stdout);
  assert.equal(r.읽은파일, 2);
  assert.ok(r.후보.length >= 3);
  assert.equal(fs.existsSync(path.join(원장뿌리, 'docs', '현장카드', '후보.json')), false);

  const 글 = spawnSync(process.execPath, [도구, '수확'], { encoding: 'utf8', env });
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /\[현장 카드 수확\] 최근 24시간/);
  assert.match(글.stdout, /미리 보기입니다/);

  const 실행 = spawnSync(process.execPath, [도구, '수확', '--실행'], { encoding: 'utf8', env });
  assert.equal(실행.status, 0, 실행.stderr);
  assert.ok(fs.existsSync(path.join(원장뿌리, 'docs', '현장카드', '후보.json')));

  const 진 = spawnSync(process.execPath, [도구, '점검', '--노트제외'], { encoding: 'utf8', env });
  assert.equal(진.status, 0, 진.stdout + 진.stderr);
  assert.match(진.stdout, /후보 \d+/);
  assert.match(진.stdout, /발동\(30일\)/);
});

test('수확과 회고가 정션 뒤의 대기열, D: 워크트리, 연결한 기록 파일에서 같은 사람 말을 읽는다', (t) => {
  const 회고 = require('../tools/회고뽑기.js');
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'field-retro-shared-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  const 기록뿌리 = path.join(임시, 'projects');
  const 이관 = path.join(임시, 'history');
  const 원장 = path.join(임시, 'repo');
  가짜원장(원장, []);
  fs.mkdirSync(기록뿌리);
  fs.mkdirSync(이관);
  const 기록폴더 = path.join(기록뿌리, 'D--SYNK-worktrees-SYNK-appsscript-sample');
  fs.symlinkSync(이관, 기록폴더, 'junction');
  const 시각 = new Date().toISOString();
  const 답 = { type: 'assistant', message: { content: [{ type: 'text', text: '가상 결과를 만들었습니다.' }] }, timestamp: 시각 };
  const 첨부 = (글, kind) => ({
    attachment: { origin: { kind }, type: 'queued_command', prompt: [{ type: 'text', text: 글 }], timestamp: 시각 },
    type: 'attachment',
  });
  const 글 = '아니 가상 표의 숫자가 틀렸어 다시 고쳐줘';
  const 줄들 = [답, 첨부('다른 AI가 보낸 가상 알림', 'peer'), 첨부(글, 'human')];
  const 파일 = path.join(이관, 'aaaaaaaa-sample.jsonl');
  fs.writeFileSync(파일, 줄들.map((o) => JSON.stringify(o, null, 1).replace(/\n/g, ' ')).join('\r\n') + '\r\n');

  const 코덱스자리 = path.join(기록뿌리, 'D--SYNK-worktrees-codex-sample-SYNK-appsscript');
  fs.mkdirSync(코덱스자리);
  const 원본 = path.join(임시, 'old.jsonl');
  const 둘째 = [답, 첨부('아니 가상 표의 제목이 틀렸어 다시 고쳐줘', 'human')];
  fs.writeFileSync(원본, 둘째.map((o) => JSON.stringify(o)).join('\n') + '\n');
  const 연결 = path.join(코덱스자리, 'bbbbbbbb-sample.jsonl');
  // 파일 심볼릭 링크 권한이 없는 Windows에서도 같은 파일을 두 이름으로 연다.
  try { fs.symlinkSync(원본, 연결, 'file'); }
  catch (e) { if (e.code !== 'EPERM') throw e; fs.linkSync(원본, 연결); }
  const 이웃 = path.join(기록뿌리, 'D--SYNK-worktrees-codex-sample-other');
  fs.mkdirSync(이웃);
  fs.copyFileSync(원본, path.join(이웃, 'other.jsonl'));

  const 옵션 = { 기록뿌리, 뿌리: 원장, 상태폴더: path.join(임시, 'state'), 진행경로: path.join(임시, 'retro', '진행.json'),
    알던줄: path.join(임시, '없는파일'), 출력: path.join(임시, 'out'), 조용: 0 };
  const 발췌 = 회고.뽑기({ ...옵션, 다음: 10 });
  const r = 수확(옵션);
  assert.equal(r.읽은파일, 2);
  assert.equal(r.지적수, 2);
  assert.deepEqual(r.못오름, []);
  assert.deepEqual(발췌.세션.map((x) => x.사람말수), [1, 1]);
  for (const x of 발췌.세션) {
    const 본문 = fs.readFileSync(path.join(옵션.출력, x.발췌[0].이름), 'utf8');
    const 기대 = x.세션.startsWith('aaaaaaaa') ? 글 : 둘째[1].attachment.prompt[0].text;
    assert.ok(본문.includes(기대));
    assert.ok(r.후보.some((c) => c.제목.includes(기대) && 본문.includes(c.수확.직전행동)));
    assert.doesNotMatch(본문, /다른 AI가 보낸/);
  }
});
