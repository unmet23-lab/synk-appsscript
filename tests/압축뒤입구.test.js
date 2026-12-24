'use strict';
// 압축 뒤 영상 입구(tools/압축뒤입구.js, SessionStart 훅 matcher "compact") — 영상 일을 하던 SYNK 세션이 압축된 바로 그 자리에만
// synk-video 한 장을 넣고, 그 밖(첫 시작 · 다른 저장소 · 영상 일 없는 세션 · 깨진 입력)에는 아무것도 내지 않는지. 끝 코드는 늘 0.
// 영상 일은 어시스턴트가 부른 도구의 입력에서만 찾는다 — 기록에 늘 들어 있는 스킬 목록 · 메모 주입 글로는 판정하지 않는다(11-13 Fable 검수 1).
// 영상 낱말을 찾거나 기록만 올린 세션도 넘긴다. 편이나 영상 도구를 다섯 번 이상 만졌거나 synk-video를 불러야 영상 세션이다(12-24).
// tools/영상세션재기.js가 이 주입을 「압축 뒤 스킬 다시 부름」으로 세는지도 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { contextFor, didVideoWork, touchesVideo, inferVideoStage, MARK, ENOUGH } = require('../tools/압축뒤입구.js');

const repo = path.join(__dirname, '..');
const shared = require('../tools/lib/공용작업본.js').원문작업본(repo);
const skill = fs.readFileSync(path.join(shared, '.claude', 'skills', 'synk-video', 'SKILL.md'), 'utf8');
const j = (o) => JSON.stringify(o) + '\n';
const bash = (command) => j({ type: 'assistant', timestamp: '2026-11-13T10:00:00.000Z', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command } }] } });
const 도구 = (name, input) => j({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } });
const 거듭 = (줄, 번 = ENOUGH) => 줄.repeat(번);   // 영상 세션으로 볼 만큼 되풀이한다
// 실제 기록처럼 스킬 목록 · 메모가 든 주입(첨부) 줄 — 「synk-video」 · 「시댄스」 · 「최종.mp4」 · 편 폴더 이름이 다 들어 있다
const listing = j({ type: 'attachment', attachment: { type: 'skill_listing', content: '- synk-video: AI 광고 영상 … 시댄스 Seedance … yuhobuilds_떨어뜨린영상_20261111/최종.mp4' } })
  + j({ type: 'user', message: { content: '메모: 포트폴리오 영상은 시댄스 · synkbrief_없는판결_20261111' } });

function log(t, text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '압축뒤입구-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 's.jsonl');
  fs.writeFileSync(file, text);
  return file;
}

test('영상 도구를 부른 SYNK 세션이 압축되면 synk-video 한 장 본문을 넣는다', (t) => {
  const transcript = log(t, listing + 거듭(bash('python -I -X utf8 tools/최종본검사.py docs/마케팅/synkbrief_없는판결_20261111/게시/b39_master.mp4')));
  const text = contextFor({ source: 'compact', cwd: path.join(repo, 'tools'), transcript_path: transcript });
  assert.ok(text && text.startsWith(MARK));
  const body = skill.replace(/^---[\s\S]*?\n---\r?\n/, '').trim();
  assert.ok(text.endsWith(body), '머리말을 뺀 한 장 본문 그대로');
  assert.ok(!/^name:/m.test(text.slice(0, 400)), '머리말(name · description)은 넣지 않는다');
  // synk-video 스킬을 부른 것도 영상 일이다
  assert.equal(didVideoWork(도구('Skill', { skill: 'synk-video' })), true, '스킬은 한 번이면 된다');
});

test('스킬 목록 · 메모 주입만 있는 세션 · 첫 시작 · 다시 열기 · 다른 저장소에는 아무것도 내지 않는다', (t) => {
  const plain = log(t, listing + bash('node tools/결정.js --추가 "…"'));
  const video = log(t, 거듭(bash('node tools/올리기전검사.js docs/마케팅/yuhobuilds_떨어뜨린영상_20261111')));
  assert.equal(contextFor({ source: 'compact', cwd: repo, transcript_path: plain }), null, '주입 글의 영상 낱말로는 판정하지 않는다');
  assert.equal(contextFor({ source: 'startup', cwd: repo, transcript_path: video }), null);
  assert.equal(contextFor({ source: 'resume', cwd: repo, transcript_path: video }), null);
  assert.equal(contextFor({ source: 'compact', cwd: os.tmpdir(), transcript_path: video }), null);
  assert.equal(contextFor({ source: 'compact', cwd: repo }), null);
  assert.equal(contextFor(null), null);
  // 앞 압축에서 넣은 한 장(MARK가 든 줄)은 영상 일의 증거가 아니다 · 잘린 첫 줄 · 깨진 줄은 건너뛴다
  const marked = 거듭(bash(`node tools/올리기전검사.js yuhobuilds_x/최종.mp4 "${MARK}"`));
  assert.equal(didVideoWork('{"type":"assi' + '\n' + marked + '{깨짐\n'), false);
});

test('훅으로 부르면 SessionStart 꼴 JSON을 내고, 깨진 입력에도 끝 코드 0', (t) => {
  const transcript = log(t, 거듭(bash('npx remotion render remotion/src/index.ts')));
  const tool = path.join(repo, 'tools', '압축뒤입구.js');
  const ok = spawnSync(process.execPath, [tool], { input: JSON.stringify({ source: 'compact', cwd: repo, transcript_path: transcript }), encoding: 'utf8' });
  assert.equal(ok.status, 0);
  const out = JSON.parse(ok.stdout);
  assert.equal(out.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.ok(out.hookSpecificOutput.additionalContext.startsWith(MARK));
  const broken = spawnSync(process.execPath, [tool], { input: '{깨짐', encoding: 'utf8' });
  assert.equal(broken.status, 0);
  assert.equal(broken.stdout, '');
});

test('영상세션재기는 압축 뒤 훅이 넣은 한 장을 「압축 뒤 스킬 다시 부름」으로 센다', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), '영상세션재기-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dir = path.join(home, '.claude', 'projects', 'C--x-SYNK-appsscript');
  fs.mkdirSync(dir, { recursive: true });
  const at = (m) => `2026-11-13T10:${String(m).padStart(2, '0')}:00.000Z`;
  fs.writeFileSync(path.join(dir, 'aaaa1111-0000.jsonl'),
    j({ type: 'user', timestamp: at(0), message: { content: '시작' } })
    + j({ type: 'user', timestamp: at(1), message: { content: 'This session is being continued from a previous conversation that ran out of context.' } })
    + j({ type: 'attachment', timestamp: at(2), attachment: { type: 'hook_additional_context', content: [`${MARK} 문맥이 방금 압축됐다`] } })
    + j({ type: 'assistant', timestamp: at(3), message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'python 크레딧내기.py --실행' } }] } }));
  const r = spawnSync(process.execPath, [path.join(repo, 'tools', '영상세션재기.js'), '--부터', '2026-11-12', '--까지', '2026-11-15', '--json'],
    { encoding: 'utf8', env: { ...process.env, USERPROFILE: home, HOME: home } });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.합.압축, 1);
  assert.equal(out.합.압축뒤스킬, 1);
  assert.equal(out.합.제출_규칙, 1, '그 문맥의 굽기 제출은 규칙이 있던 제출로 센다');
});

test('1~3단계 신규 영상 도구(AE 조립 · 마감 레일 · 색 연속성 · 직시청 관문 · 비트 그리드 · 맞대결 심사) 부름도 영상 일로 잡는다', () => {
  for (const command of [
    'node tools/vfx/에펙_조립.mjs --계획 a.json --밖 out --모드 ai직결',
    'node tools/vfx/마감레일.mjs a.mp4',
    'node tools/모션색연속성.js final.mp4',
    'node tools/영상직시청관문.mjs final.mp4',
    'node tools/비트그리드.mjs song.wav',
    'node tools/맞대결심사.mjs a.mp4 b.mp4',
  ]) assert.equal(didVideoWork(거듭(bash(command))), true, command);
});

test('영상 낱말을 찾거나 문서와 기록만 만진 세션은 열 번을 해도 영상 세션이 아니다', () => {
  // 12-24: 공통 기준 글을 cat으로 고쳐 쓴 명령 하나 때문에 기억을 정리하던 세션이 일곱 번 압축에 여섯 번 영상 규칙을 받았다
  for (const command of [
    "cat > 공통작업선호.md <<'E'\n공용 `tools/첫컷검사.py`에는 편의 절대경로를 준다\nnode tools/영상기준.js 편\nE\nwc -c 공통작업선호.md",
    'git show origin/master:docs/a.md | grep -n "드리미나내기\\|시댄스\\|컷표.json"',
    'cd docs && grep -rn "영상기준.js" . | head -5',
    'git log --oneline -5 -- docs/마케팅/yuhobuilds_떨어뜨린영상_20261111',
    'node tools/기록찾기.js 영상직시청관문',
    'node tools/바로올리기.js docs/마케팅/PULSE_포트폴리오_제작준비_20261012/README.md -m "드리미나내기.py; 컷표.json 고침" --실행',
    'node --test tests/드리미나내기.test.js',
    'node --check tools/영상직시청관문.mjs && echo 최종.mp4',
    "timeout 60 ssh synk-worker 'bash -l -s' <<'E'\npython3 tools/컷연속성검사.py 컷표.json\nE",
  ]) assert.equal(didVideoWork(거듭(bash(command), 10)), false, command);
  for (const [name, input] of [
    ['Edit', { file_path: 'D:/x/tools/영상직시청관문.mjs' }],   // 도구의 코드를 고친 것
    ['Grep', { pattern: '컷표.json', path: 'docs/마케팅/yuhobuilds_떨어뜨린영상_20261111' }],
    ['Glob', { pattern: '**/영상지시문/*.txt' }],
  ]) assert.equal(didVideoWork(거듭(도구(name, input), 10)), false, name);
});

test('편을 한두 번 스친 세션은 넘기고, 다섯 번부터 영상 세션으로 본다', () => {
  const 한번 = bash('python -X utf8 tools/컷연속성검사.py docs/마케팅/synkbrief_없는판결_20261111/컷표.json');
  assert.equal(didVideoWork(거듭(한번, 2)), false);
  assert.equal(didVideoWork(거듭(한번, ENOUGH - 1)), false);
  assert.equal(didVideoWork(거듭(한번, ENOUGH)), true);
});

test('손수 짠 스크립트로 일하거나 편 폴더만 만져도 영상 세션을 놓치지 않는다', () => {
  for (const command of [
    "python -X utf8 - <<'PY'\nimport json\njson.load(open('편/컷표.json'))\nPY",
    'S=C:/x; cd "$S" && (time timeout 110 python tools/드리미나내기.py 꾸러미) > a.log 2>&1',
    'for f in a b; do PYTHONUTF8=1 python tools/최종본검사.py $f; done',
    '& "C:\\Program Files\\nodejs\\node.exe" tools/비트그리드.mjs a.wav',
    'E="docs/마케팅/LAB_됐어요_mn_20261219"; ls "$E/편집"',
    'ls "C:/x/pulse-orders/P-1/편_20261220"',
  ]) assert.equal(touchesVideo({ name: 'Bash', input: { command } }), true, command);
  assert.equal(touchesVideo({ name: 'Write', input: { file_path: 'C:/편/영상지시문/C01.txt' } }), true);
  // 편 폴더에서 일했더라도 영상 낱말이 한 번도 없으면(글과 그림만 있는 편) 넣지 않고, 찾기 명령에라도 나오면 넣는다
  const 편 = 거듭(bash('ffmpeg -i docs/마케팅/LAB_됐어요_mn_20261219/a.png b.jpg'), 10);
  assert.equal(didVideoWork(편), false);
  assert.equal(didVideoWork(bash('grep -n "컷표.json" a.md') + 편), true);
});

test('압축 안내는 마지막 영상 도구로 추론한 단계 슬라이스 명령을 준다', (t) => {
  const 안내 = (transcript) => contextFor({ source: 'compact', cwd: repo, transcript_path: transcript });
  const 편집 = 안내(log(t, 거듭(bash('node tools/vfx/에펙_조립.mjs --계획 a.json --밖 out'))));
  assert.ok(편집.includes('<편 폴더> --단계 편집'), '에펙_조립 → 편집');
  const 마감 = 안내(log(t, 거듭(bash('node tools/vfx/에펙_조립.mjs --계획 a.json')) + bash('node tools/영상직시청관문.mjs final.mp4')));
  assert.ok(마감.includes('<편 폴더> --단계 마감'), '마지막 도구가 직시청 관문 → 마감');
  const 모름 = 안내(log(t, 도구('Skill', { skill: 'synk-video' })));
  assert.ok(모름.includes('<편 폴더> --단계 <기획|콘티|그림|굽기|편집|마감>'), '단계 미특정 → 고를 단계 목록');
  for (const text of [편집, 마감, 모름]) {
    assert.ok(text.startsWith(MARK));
    assert.ok(!/<편 폴더>로 기준을/.test(text), '무인자 구형 덤프 명령은 없다');
  }
  // GA2 · GC9(12-08 GPT 6.2 교차 검수) — 컷표 · 컷순서는 모든 단계에서 참고로 읽는다. 조회는 앞의 구체 단계를 덮지 않는다
  assert.equal(inferVideoStage(bash('python tools/시드림그림.py a') + bash('ls 컷표.json')), '그림', '그림 뒤 ls 컷표.json → 그림 유지');
  assert.equal(inferVideoStage(bash('node tools/영상직시청관문.mjs final.mp4') + 도구('Read', { file_path: 'C:/편/컷표.json' })), '마감', '직시청 뒤 Read 컷표.json → 마감 유지');
  assert.equal(inferVideoStage(bash('node tools/vfx/에펙_조립.mjs --계획 a.json') + 도구('Grep', { pattern: 'C3', path: 'C:/편/컷순서.json' })), '편집', '편집 뒤 Grep 컷순서.json → 편집 유지');
  assert.equal(inferVideoStage(bash('python tools/드리미나내기.py') + bash('cat 컷표.json | head -5')), '굽기', '굽기 뒤 cat | head → 굽기 유지');
  assert.equal(inferVideoStage(도구('Write', { file_path: 'C:/편/컷표.json', content: '{}' })), '콘티', 'Write 컷표.json → 콘티');
  assert.equal(inferVideoStage(bash('python tools/시드림그림.py a') + 도구('Edit', { file_path: 'C:/편/컷표.json' })), '콘티', '구체 단계 뒤라도 컷표를 직접 고치면 콘티');
  assert.equal(inferVideoStage(도구('Read', { file_path: 'C:/편/컷표.json' })), '콘티', '구체 단계가 없으면 컷표 조회만으로도 콘티');
  assert.equal(inferVideoStage(bash('python tools/드리미나내기.py --실행')), '굽기');
  assert.equal(inferVideoStage(bash('python tools/시드림그림.py a')), '그림');
  assert.equal(inferVideoStage(bash('node tools/결정.js')), null);
  // GA3(12-08 GPT 6.2 r2) — 출력 리다이렉션이 든 명령은 조회가 아니라 컷표 쓰기다 → 콘티
  const 굽기 = bash('python tools/드리미나내기.py');
  assert.equal(inferVideoStage(굽기 + bash('Get-Content 새파일.json > 컷표.json')), '콘티', '굽기 뒤 Get-Content > 컷표.json → 콘티');
  assert.equal(inferVideoStage(굽기 + bash('cat a.json >> 컷순서.json')), '콘티', '>> 덧쓰기 → 콘티');
  assert.equal(inferVideoStage(굽기 + bash('Get-Content 새파일.json | Set-Content 컷표.json')), '콘티', 'Set-Content → 콘티');
  assert.equal(inferVideoStage(굽기 + bash('Get-Content 새파일.json | Out-File 컷표.json')), '콘티', 'Out-File → 콘티');
  assert.equal(inferVideoStage(굽기 + bash('Get-Content a.json | Add-Content 컷표.json')), '콘티', 'Add-Content → 콘티');
  assert.equal(inferVideoStage(굽기 + bash('cat a.json | tee 컷표.json')), '콘티', 'tee → 콘티');
  assert.equal(inferVideoStage(굽기 + bash('Get-Content 컷표.json')), '굽기', '리다이렉션 없는 조회는 굽기 유지');
  assert.equal(inferVideoStage(굽기 + bash('cat 컷표.json 2>/dev/null | head -5')), '굽기', '오류 흐름 버리기는 쓰기가 아니다');
});
