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
const { 뽑기, 줄글, 도구안내, 훅처리, 점검, 훅설치, 수확, 원장읽기, 산카드들, 명령머리, 비밀지우기, 지적문장, 문맥추론, 프로젝트폴더이름, MARK } = require('../tools/현장주입.js');
const { 함정하나 } = require('../tools/lib/함정찾기.js');

const 뿌리 = path.join(__dirname, '..');
const 도구 = path.join(뿌리, 'tools', '현장주입.js');
const 파이썬도우미 = path.join(뿌리, 'tools', 'lib', '현장주입.py');
// Windows는 python, 리눅스 일꾼은 python3만 있을 수 있다 — 3판이 도는 첫 이름을 쓴다
const 파이썬 = ['python', 'python3'].find((p) => spawnSync(p, ['-I', '-X', 'utf8', '-c', 'import sys; assert sys.version_info[0] == 3'], { encoding: 'utf8' }).status === 0) || null;

test('실제 docs/현장카드/*.json 다섯 원장이 스키마, 활성 스택, 유통기한을 통과하고, 내려놓은 카드마다 까닭이 적혀 있다', () => {
  const r = 점검({ 뿌리, 기준일: '2026-12-24', 노트확인: false });
  assert.ok(r.원장수 >= 5, `원장수 부족: ${r.원장수}`);
  assert.ok(r.활성수 >= 50, `활성수 부족: ${r.활성수}`);
  assert.deepEqual(r.오류, [], `스키마 오류: ${r.오류.join(' / ')}`);
  assert.deepEqual(r.스택충돌, [], `스택 충돌: ${JSON.stringify(r.스택충돌)}`);
  assert.deepEqual(r.만료, [], `기준일 만료: ${JSON.stringify(r.만료)}`);

  const 카드들 = 원장읽기(뿌리).flatMap(({ 내용 }) => 내용.카드);
  assert.deepEqual(카드들.filter((c) => c.상태 === '은퇴' && !c.까닭).map((c) => c.id), [], '은퇴한 카드에는 까닭을 적는다');
  assert.deepEqual(카드들.filter((c) => c.상태 === '코드승격' && !c.승격곳).map((c) => c.id), [], '코드승격 카드에는 대신 막는 코드를 적는다');
});

test('문맥마다 그 도구의 카드만 고르고, 무관한 명령에는 아무것도 내지 않는다', () => {
  const 고른 = (옵션) => 뽑기({ 뿌리, 기준일: '2026-12-24', 도구만: true, ...옵션 });
  for (const [옵션, 있을것] of [
    [{ 명령: 'python -I -X utf8 tools/시드림그림.py C1 prompt.txt --밖 정지' }, ['VID-SDR-01', 'VID-SDR-02']],
    [{ 파일: 'docs/마케팅/편/영상지시문/C11b.txt' }, ['VID-SDC-01', 'VID-SDC-02']],
    [{ 명령: 'node tools/플로우영상.js 점검 docs/마케팅/편' }, ['VID-FLW-01', 'VID-FLW-02', 'VID-FLW-03']],
    [{ 단계: ['마감검수'], 도구: ['영상관문판.py'] }, ['VID-REV-01', 'VID-REV-02']],
    [{ 명령: 'ego-browser nodejs < run.js' }, ['BRW-EGO-01', 'BRW-EGO-02']],
    [{ 명령: 'node tools/돌림표.js --부터 2026-12-01 --다시 --쓰기' }, ['BRW-SNS-02']],
    [{ 명령: 'node tools/공개.js 올리기 --실행' }, ['DEP-WEB-02', 'DEP-WEB-03']],
    [{ 파일: 'tools/공개.js' }, ['DEP-WEB-02']],
    [{ 명령: 'node .tmp/company-release/train.cjs' }, ['DEP-CMP-01', 'DEP-CMP-03']],
    [{ 명령: 'node desktop/tools/publish-platform-release.cjs' }, ['DEP-PC-01']],
    [{ 파일: 'desktop/installer/Program.cs' }, ['DEP-PC-01']],
    [{ 파일: 'desktop\\src\\main.cjs' }, ['DEP-PC-03']],
    [{ 명령: 'node tools/바로올리기.js docs/a.md --실행' }, ['OPS-GIT-01', 'OPS-GIT-03']],
    [{ 명령: 'node --test tests/현장주입.test.js' }, ['OPS-TST-01', 'OPS-TST-04']],
    [{ 명령: 'node tools/수요스캔/스캔.js lab-mn' }, ['COL-YT-01', 'COL-YT-02']],
    [{ 명령: 'node tools/수요스캔/릴스.js 읽기 lab-mn' }, ['COL-IG-02']],
  ]) {
    const 카드들 = 고른(옵션);
    const 아이디 = 카드들.map((c) => c.id);
    assert.ok(있을것.every((id) => 아이디.includes(id)), `${JSON.stringify(옵션)} → ${아이디}`);
    assert.ok(카드들.length <= 5 && 줄글(카드들).length <= 1650);
  }
  for (const 명령 of ['git status', 'echo hello']) assert.deepEqual(고른({ 명령 }), [], 명령);

  // 단계 이름만 같은 다른 도구의 카드(playwright, taskkill)는 따라오지 않는다.
  assert.deepEqual(고른({ 명령: 'node --test a.test.js' }).filter((c) => !c.도구.includes('node --test')).map((c) => c.id), []);
  assert.deepEqual(고른({ 명령: 'npx foo' }).map((c) => c.id), ['OPS-SHL-04']);
  // Windows 경로로 적혀도 고친 폴더를 적어 둔 카드만 온다.
  for (const [파일, 답] of [['desktop\\src\\main.cjs', ['DEP-PC-03']], ['desktop\\installer\\orb\\orb.hlsl', ['DEP-PC-01']], ['desktop\\tools\\build-child.cjs', ['DEP-PC-01']]]) {
    assert.deepEqual(고른({ 파일 }).map((c) => c.id), 답, 파일);
  }
});

test('저장소의 어느 대본이나 시험 파일을 고치고 돌려도, 이름 일부만 같은 다른 대본은 딸려 오지 않는다', () => {
  const 목록 = spawnSync('git', ['-C', 뿌리, '-c', 'core.quotepath=false', 'ls-files', 'tools', 'tests'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  assert.equal(목록.status, 0, 목록.stderr);
  const 파일들 = 목록.stdout.split('\n').filter((f) => /\.(?:[cm]?js|py)$/.test(f));
  assert.ok(파일들.length > 1000, `파일 ${파일들.length}개`);
  const 대본인가 = (t) => /\.(?:[cm]?js|py)$/.test(t);
  const 어긋남 = 파일들.flatMap((f) => [...문맥추론('', f).도구, ...문맥추론(`node ${f}`).도구].filter((t) => 대본인가(t) && t !== path.posix.basename(f)).map((t) => `${f} → ${t}`));
  assert.deepEqual([...new Set(어긋남)], []);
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

  const 뽑힌것 = 뽑기({ 뿌리: 임시, 단계: ['시댄스'], 도구: ['다른도구.py'], 기준일: '2026-12-01' });
  assert.deepEqual(뽑힌것.map((c) => c.id), ['T-OK'], '도구만을 주지 않으면 단계만 맞아도 고른다');

  const 진 = 점검({ 뿌리: 임시, 기준일: '2026-12-01', 노트확인: true });
  assert.deepEqual(진.오류, []);
  assert.deepEqual(진.스택충돌.map((x) => x.id), ['T-RET']);
  assert.deepEqual(진.만료.map((x) => x.id), ['T-EXP']);
  assert.equal(진.노트경보.length, 1);
  assert.equal(진.노트경보[0].먼저볼것항목수, 18);

  가짜원장(임시, [가짜카드('T-NORULE', ['없는대본.mjs', 'git'], '제목', '행동.'), 가짜카드('T-LATER', ['다른없는대본.py'], '「오류 글」', '행동.', ['실패'])]);
  assert.deepEqual(점검({ 뿌리: 임시 }).오류, ['T-NORULE: 문맥규칙이 없는대본.mjs를 몰라 그 대본을 돌려도 이 카드가 나오지 않는다']);
});

/** 카드와 노트가 든 시험용 저장소와, 거기서 훅을 부르는 손잡이. 폴더 이름에 도구 이름(worktree)을 일부러 넣었다. */
function 훅자리(t, 카드들, 노트 = '') {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'field-hook-worktree-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  const 저장소 = path.join(임시, 'repo');
  가짜원장(저장소, 카드들);
  fs.mkdirSync(path.join(저장소, '.git'));
  fs.writeFileSync(path.join(저장소, 'docs', '현장노트', '도구.md'), 노트);
  const 기록파일 = path.join(임시, 'sess.jsonl');
  fs.writeFileSync(기록파일, '');
  const 상태 = path.join(임시, 'state');
  const 입력 = (바꿈) => ({ hook_event_name: 'PreToolUse', session_id: 'sess', cwd: 저장소, transcript_path: 기록파일, tool_name: 'Bash', ...바꿈 });
  return {
    저장소, 기록파일, 상태, 입력,
    아이디(바꿈, 현재ms = Date.now()) { return (훅처리(입력(바꿈), { 상태폴더: 상태, 현재ms }) || { ids: [] }).ids; },
  };
}

test('실행 직전 훅은 실제로 도는 명령과 고치는 파일에만 두 장, 700자 안에서 카드를 넣는다', (t) => {
  const 긴행동 = '가'.repeat(280);
  const 자리 = 훅자리(t, [
    가짜카드('T-GIT-1', ['git'], '첫째', '짧은 행동.'), 가짜카드('T-GIT-2', ['git'], '둘째', '짧은 행동.'), 가짜카드('T-GIT-3', ['git'], '셋째', '짧은 행동.'),
    가짜카드('T-WT-1', ['worktree'], '제'.repeat(60), 긴행동), 가짜카드('T-WT-2', ['worktree'], '목'.repeat(60), 긴행동),
  ]);
  let 번호 = 0;
  const 부르기 = (도구명, 넣은값) => 훅처리(자리.입력({ session_id: `s${번호 += 1}`, tool_name: 도구명, tool_input: 넣은값 }), { 상태폴더: 자리.상태 });

  const 두장 = 부르기('Bash', { command: 'cd x && git push origin master' });
  assert.deepEqual(두장.ids, ['T-GIT-1', 'T-GIT-2']);
  assert.ok(두장.additionalContext.startsWith(MARK));
  assert.deepEqual(부르기('PowerShell', { command: '& git push' }).ids, ['T-GIT-1', 'T-GIT-2']);
  const 차례 = [1, 2, 3].map(() => 자리.아이디({ tool_input: { command: 'git push' } }));
  assert.deepEqual(차례, [['T-GIT-1', 'T-GIT-2'], ['T-GIT-3'], []], '남은 카드는 그 도구를 다시 쓸 때 들어간다');

  const 긴것 = 부르기('Bash', { command: 'git worktree add ../x' });
  assert.deepEqual(긴것.ids, ['T-WT-1'], '둘을 합쳐 700자를 넘으면 한 장만 넣는다');
  assert.ok(긴것.additionalContext.length <= 700);

  for (const command of ['rg "git push" docs', 'echo "git push"', '# git push', "cat > a.sh <<'EOF'\ngit push\nEOF", 'node a.js -m "git push 고침"']) {
    assert.equal(부르기('Bash', { command }), null, command);
  }
  // 파일은 저장소에서 잰 경로로 본다. 저장소가 놓인 폴더 이름에 걸리지 않는다.
  assert.equal(부르기('Write', { file_path: path.join(자리.저장소, 'a.js') }), null);
  assert.equal(부르기('Edit', { file_path: path.join(자리.저장소, '..', 'worktree', 'a.js') }), null);
  assert.deepEqual(부르기('Edit', { file_path: path.join(자리.저장소, 'worktree', 'a.js') }).ids, ['T-WT-1']);
  assert.equal(부르기('Edit', { file_path: path.join(자리.저장소, 'worktree', 'a.md') }), null, '문서를 고치는 것은 그 도구를 돌리는 것이 아니다');
});

test('카드는 도구 이름이 낱말째 맞을 때만 넣고, 이름 일부만 같은 파일에는 넣지 않는다', (t) => {
  const 자리 = 훅자리(t, [
    { ...가짜카드('T-PUB', ['공개.js'], '공개', '행동.'), 단계: ['공개'] }, { ...가짜카드('T-GATE', ['문지기.js'], '문지기', '행동.'), 단계: ['올리기'] },
    { ...가짜카드('T-QUEUE', ['th-post.mjs'], '예약', '행동.'), 단계: ['SNS게시'] }, { ...가짜카드('T-OMNI', ['omni', '영상칸'], '옴니', '행동.'), 단계: ['플로우'] },
  ]);
  let 번호 = 0;
  const 부르기 = (tool_name, tool_input) => (훅처리(자리.입력({ session_id: `n${번호 += 1}`, tool_name, tool_input }), { 상태폴더: 자리.상태 }) || { ids: [] }).ids;
  const 고침 = (파일) => 부르기('Edit', { file_path: path.join(자리.저장소, 파일) });
  const 명령 = (command) => 부르기('Bash', { command });

  for (const [파일, 답] of [['tools/공개.js', ['T-PUB']], ['tools/lib/링크드인공개.js', []], ['tests/공개.test.js', []], ['판/발매준비.json', []], ['판/준비.json', ['T-QUEUE']], ['영상칸/rec_omni.cjs', ['T-OMNI']], ['tools/rec_omni.cjs', []]]) {
    assert.deepEqual(고침(파일), 답, 파일);
  }
  for (const [글, 답] of [['node tools/문지기.js 올리기', ['T-GATE']], ['cd D:/x && node "tools/문지기.js" 올리기 2>&1 | tail -20', ['T-GATE']], ['node tools/램문지기.js', []], ['node tools/링크드인공개.js', []], ['node tools\\공개.js 올리기', ['T-PUB']]]) {
    assert.deepEqual(명령(글), 답, 글);
  }
});

test('「실패」 단계 카드는 제목에 인용한 오류 글로 저를 찾아낸다', () => {
  const 카드들 = 산카드들(뿌리, { 기준일: '2026-12-24' });
  const 실패카드 = 카드들.filter((c) => c.단계.includes('실패'));
  assert.ok(실패카드.length >= 3);
  for (const c of 실패카드) {
    const 인용 = /「(.+?)」/.exec(c.제목);
    assert.ok(인용, `${c.id} 제목에 오류 글을 「」로 인용한다`);
    const 하나 = 함정하나({ 뿌리: os.tmpdir(), 카드들, 오류: `Exit code 1\nError: ${인용[1]} (x)` });
    assert.equal(하나 && 하나.id, c.id);
  }
});

test('같은 카드는 압축되기 전까지 한 번만 넣고, 하위 에이전트는 따로 센다', (t) => {
  const 자리 = 훅자리(t, [가짜카드('T-GIT-1', ['git'], '첫째', '행동.')]);
  const 올리기 = { tool_input: { command: 'git push' } };
  const 하위 = { ...올리기, agent_id: 'a1' };
  const 압축줄 = `${JSON.stringify({ type: 'system', subtype: 'compact_boundary', timestamp: new Date().toISOString() })}\n`;

  assert.deepEqual(자리.아이디(올리기), ['T-GIT-1']);
  assert.deepEqual(자리.아이디(올리기, Date.now() + 86_400_000), [], '하루가 지나도 다시 넣지 않는다');
  assert.deepEqual(자리.아이디(하위), ['T-GIT-1']);
  assert.deepEqual(자리.아이디(하위), []);

  fs.appendFileSync(자리.기록파일, 압축줄);
  assert.deepEqual(자리.아이디(올리기), ['T-GIT-1'], '압축되면 앞서 넣은 글이 사라져 다시 넣는다');
  assert.deepEqual(자리.아이디(하위), [], '본 세션이 압축돼도 하위 에이전트의 대화는 그대로다');

  const 하위기록 = path.join(자리.기록파일.replace(/\.jsonl$/, ''), 'subagents', 'workflows', 'wf_1', 'agent-a1.jsonl');
  fs.mkdirSync(path.dirname(하위기록), { recursive: true });
  fs.writeFileSync(하위기록, 압축줄);
  assert.deepEqual(자리.아이디(하위), ['T-GIT-1']);
  assert.equal(fs.readFileSync(path.join(자리.상태, '기록.jsonl'), 'utf8').trim().split('\n').length, 4, '넣을 때마다 발동 기록이 한 줄 남는다');

  const 쌓기 = (글) => fs.appendFileSync(자리.기록파일, `${JSON.stringify({ type: 'user', 글 })}\n`);
  fs.appendFileSync(자리.기록파일, 압축줄);
  쌓기('x'.repeat(3 << 20));
  assert.deepEqual(자리.아이디(올리기), ['T-GIT-1'], '압축 뒤로 대화가 많이 쌓여도 찾는다');
  쌓기(압축줄);
  fs.appendFileSync(자리.기록파일, 압축줄.slice(0, 20));
  assert.deepEqual(자리.아이디(올리기), [], '대화에 인용된 말이나 아직 쓰는 중인 줄은 압축이 아니다');
  fs.appendFileSync(자리.기록파일, 압축줄.slice(20));
  assert.deepEqual(자리.아이디(올리기), ['T-GIT-1'], '다 쓴 뒤에는 그 줄을 처음부터 읽는다');
  쌓기('x'.repeat(9 << 20));
  assert.deepEqual(자리.아이디(올리기), []);
  assert.equal(JSON.parse(fs.readFileSync(path.join(자리.상태, 'sess.json'), 'utf8')).읽은곳, fs.statSync(자리.기록파일).size, '많이 읽었으면 넣을 것이 없어도 읽은 자리를 옮겨 적는다');
  fs.writeFileSync(자리.기록파일, '');
  assert.deepEqual(자리.아이디(올리기), ['T-GIT-1'], '기록이 줄었으면 그사이를 알 수 없어 다시 넣는다');

  // 새 하위 에이전트의 첫 명령은 제 기록 파일보다 먼저 돈다.
  const 새것 = { ...올리기, agent_id: 'a2' };
  const 새기록 = path.join(path.dirname(하위기록), 'agent-a2.jsonl');
  assert.deepEqual(자리.아이디(새것), ['T-GIT-1']);
  fs.writeFileSync(새기록, `${JSON.stringify({ type: 'user' })}\n`);
  assert.deepEqual(자리.아이디(새것), [], '기록이 나중에 생겨도 압축이 없었으면 다시 넣지 않는다');
  fs.appendFileSync(새기록, 압축줄);
  assert.deepEqual(자리.아이디(새것), ['T-GIT-1']);
  assert.deepEqual(자리.아이디({ ...올리기, agent_id: 'a3' }), ['T-GIT-1']);
  fs.writeFileSync(path.join(path.dirname(하위기록), 'agent-a3.jsonl'), 압축줄);
  assert.deepEqual(자리.아이디({ ...올리기, agent_id: 'a3' }), ['T-GIT-1'], '나중에 생긴 기록에 압축이 들어 있으면 다시 넣는다');
});

test('실패 직후 훅은 오류 글에 확실히 맞는 고침 하나만 400자 안에서 넣는다', (t) => {
  const 카드 = 가짜카드('T-FAIL', ['python'], "파이썬이 「'cp949' codec can't」 오류로 멈춘다", 'python -X utf8으로 돌린다.', ['실패']);
  카드.원문 = 'docs/현장노트/도구.md#한글이-깨진다-2026-12-24';
  const 자리 = 훅자리(t, [카드, 가짜카드('T-SHORT', ['x'], '「오류」가 난다', '짧은 인용.', ['실패'])], [
    '# 도구', '### 깃 설정 잠금', '- 증상: `could not lock config file .git/config: File exists`가 떴다.', `- 고침: 잠금을 쥔 git이 끝나기를 기다린다. ${'긴 설명이 이어진다. '.repeat(60)}`, '',
    '### 판정기가 막았다', '- 증상: 「Permission for this action was denied by the classifier」가 떴다.', '- 고침: 허락을 받는다.',
    '### 한글이 `깨진다` (2026-12-24)', '- 증상: 글자가 깨진다.', '- 고침: utf8로 돌린다.', '',
  ].join('\n'));
  const 실패 = (error, 바꿈 = {}) => 훅처리(자리.입력({ hook_event_name: 'PostToolUseFailure', tool_input: { command: 'node a.js' }, error, ...바꿈 }), { 상태폴더: 자리.상태 });
  const 잠금 = 'Exit code 255\nerror: could not lock config file .git/config: File exists';

  for (const 읽기 of [{ tool_input: { command: 'cat a.log' } }, { tool_name: 'PowerShell', tool_input: { command: '$x = Get-Content a.log | Select-String error; $x.Count' } }]) {
    assert.equal(실패(잠금, 읽기), null, '읽기만 하는 명령이 찍은 남의 오류 글은 까닭이 아니다');
  }
  assert.ok(실패(`${잠금}\n/usr/bin/bash: eval: line 3: syntax error`, { session_id: 's2', tool_input: { command: 'cat a.log' } }), '셸이 낸 말로 끝났으면 읽기만 하는 명령이어도 이번 실패다');
  assert.equal(실패(잠금, { is_interrupt: true }), null);
  assert.equal(실패('Exit code 1\n모르는 오류'), null, '짧은 인용은 딴 오류에도 맞아 쓰지 않는다');
  assert.equal(실패('Permission for this action was denied by the classifier'), null, '권한 거절은 까닭이 저마다 다르다');

  const 노트 = 실패(잠금);
  assert.match(노트.additionalContext, /깃 설정 잠금 \(docs\/현장노트\/도구\.md:2\)\n고침: 잠금을 쥔 git이 끝나기를 기다린다\./);
  assert.ok(노트.additionalContext.length <= 400);
  assert.equal(실패(잠금), null, '같은 함정은 한 번만 넣는다');
  const 노트자리 = path.join(자리.저장소, 'docs', '현장노트', '도구.md');
  const 노트글 = fs.readFileSync(노트자리, 'utf8');
  fs.writeFileSync(노트자리, 노트글.replace('# 도구\n', '# 도구\n\n새 안내 한 줄.\n'));
  assert.equal(실패(잠금), null, '노트 위에 줄이 늘어도 같은 함정이다');
  fs.writeFileSync(노트자리, 노트글);

  // 「실패」 카드는 실행 직전에는 나오지 않고 오류가 난 뒤에만 나온다.
  assert.deepEqual(자리.아이디({ tool_input: { command: 'python a.py' } }), []);
  assert.match(실패("UnicodeEncodeError: 'cp949' codec can't encode character").additionalContext, /\(docs\/현장노트\/도구\.md:9\)\n고침: python -X utf8으로 돌린다\./, '카드의 원문이 가리키는 항목의 줄까지 보인다');
});

test('CLI 훅은 받은 사건 이름으로 답하고, 깨진 입력과 끈 상태에서는 조용히 끝 코드 0으로 끝난다', (t) => {
  const 자리 = 훅자리(t, [가짜카드('T-FAIL', ['python'], "파이썬이 「'cp949' codec can't」 오류로 멈춘다", 'python -X utf8으로 돌린다.', ['실패'])]);
  const 실패 = JSON.stringify(자리.입력({ hook_event_name: 'PostToolUseFailure', tool_input: { command: 'python a.py' }, error: "'cp949' codec can't encode" }));
  const 훅 = (input, env = {}) => spawnSync(process.execPath, [도구, '훅'], { input, encoding: 'utf8', env: { ...process.env, SYNK_FIELD_CARDS_STATE: 자리.상태, ...env } });

  for (const r of [훅('{깨짐'), 훅(실패, { SYNK_FIELD_CARDS: 'off' })]) assert.deepEqual([r.status, r.stdout], [0, '']);
  const 답 = 훅(실패);
  assert.equal(답.status, 0);
  assert.equal(JSON.parse(답.stdout).hookSpecificOutput.hookEventName, 'PostToolUseFailure');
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
  assert.equal(바뀐객체.hooks.PreToolUse[1].matcher, 'Bash|PowerShell|Write|Edit');
  assert.ok(바뀐객체.hooks.PreToolUse[1].hooks[0].command.includes('현장주입.js'));
  assert.deepEqual(바뀐객체.hooks.PostToolUseFailure, [{ hooks: 바뀐객체.hooks.PreToolUse[1].hooks }], '실패는 도구를 가리지 않고 듣는다');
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
