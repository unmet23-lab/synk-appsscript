'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

const repo = path.resolve(__dirname, '..');
const cli = path.join(repo, 'tools/영상세션재기.js');
const 시각 = '2026-11-20T03:00:00.000Z'; // 한국 12시
const 맡기기 = 'docs/마케팅/제작양식/영상양식/단계별_맡기기.md';
const 대답 = (...content) => ({ type: 'assistant', timestamp: 시각, message: { content } });
const 호출 = (name, input) => ({ type: 'tool_use', name, input });
const 말 = text => ({ type: 'text', text });
const 제미나이답 = (content, ...tool_calls) => ({ type: 'PLANNER_RESPONSE', source: 'MODEL', created_at: 시각, content, tool_calls });

function 자료(t) {
  const 홈 = fs.mkdtempSync(path.join(os.tmpdir(), 'video-session-audit-'));
  t.after(() => fs.rmSync(홈, { recursive: true, force: true }));
  const projects = path.join(홈, '.claude', 'projects');
  const gemini = path.join(홈, '.gemini');
  function 쓰기(p, 글) {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, 글);
    return p;
  }
  function 로그(p, 줄) {
    return 쓰기(p, 줄.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join('\n') + '\n');
  }
  function 클로드(id, 줄) {
    return 로그(path.join(projects, 'C--과거이름-SYNK-appsscript', id + '.jsonl'), 줄);
  }
  function 안티(n, 줄, { 앱 = 'antigravity', 이름 = 'transcript_full.jsonl', 작업 = repo, 부모 = '' } = {}) {
    const id = String(n).padStart(8, '0') + '-0000-4000-8000-000000000000';
    const 앱홈 = path.join(gemini, 앱);
    const 파일 = 로그(path.join(앱홈, 'brain', id, '.system_generated', 'logs', 이름), 줄);
    const db = new DatabaseSync(path.join(앱홈, 'conversation_summaries.db'));
    try {
      db.exec('CREATE TABLE IF NOT EXISTS conversation_summaries(conversation_id TEXT, workspace_uris TEXT, parent_conversation_id TEXT)');
      db.prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?)').run(id, JSON.stringify([pathToFileURL(작업).href]), 부모);
    } finally { db.close(); }
    return 파일;
  }
  function 편(이름, ...회차들) {
    const 폴더 = path.join(홈, 'docs', '마케팅', 이름);
    쓰기(path.join(폴더, '컷표.json'), '{}');
    for (const 회차 of 회차들) 쓰기(path.join(폴더, '검수', 회차, '결과.json'), '{}');
    return 폴더;
  }
  function 실행(...옵션) {
    const r = spawnSync(process.execPath, [cli, '--부터', '2026-11-20', '--까지', '2026-11-21', ...옵션], {
      env: { ...process.env, USERPROFILE: 홈, HOME: 홈, SYNK_RETRO_PROJECTS: projects, SYNK_RETRO_GEMINI_HOME: gemini },
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr || r.error?.message);
    return 옵션.includes('--json') ? JSON.parse(r.stdout) : r.stdout;
  }
  return { 홈, 클로드, 안티, 편, 실행, 로그, 쓰기 };
}

test('두 로그에서 HappyWan 실제 제출만 세고 꾸러미, 폴더, 스펙으로 마감 누락을 찾는다', t => {
  const f = 자료(t);
  const 편 = f.편('해피완 편', '굽기전_20261120-0900');
  const 꾸러미 = 'python -X utf8 tools/해피완내기.py "' + path.join(편, '꾸러미') + '"';
  const 원본 = 'python tools/오리지널5종제작.py submit-happywan ';
  const 명령 = [
    'python tools/해피완내기.py preview-pack && node 다른명령.js --실행', 원본 + '--드라이런', 원본 + '--미리보기',
    'node tools/영상직시청관문.mjs', 'node tools/영상관문대조.js',
  ];
  for (const [i, 제출] of [꾸러미 + ' --실행', 원본 + '--폴더 "' + 편 + '"', 원본 + '"' + path.join(편, '스펙.json') + '"'].entries()) {
    const 전체 = [...명령, 제출];
    f.클로드('happy00' + i, [...전체.map(command => 대답(호출('Bash', { command }))), 대답(말('최종 영상을 전달드립니다.'))]);
    f.안티(100 + i, [...전체.map(CommandLine => 제미나이답('', { name: 'run_command', args: { CommandLine } })), 제미나이답('완성본입니다.')]);
  }
  const out = f.실행('--json');
  assert.equal(out.합.제출, 6);
  assert.equal(out.관문감사.length, 6);
  for (const r of out.줄) {
    assert.equal(r.제출, 1);
    assert.deepEqual(r.검사, { 직시청: 1, 관문대조: 1 });
    assert.deepEqual(r.경고, [{ 편, 때: 시각, 사유: '관문 누락', 누락: ['마감'] }]);
  }
});

test('셸 안에서 실행한 검사와 제출을 순서대로 세고 검색이나 출력은 제외한다', t => {
  const f = 자료(t);
  const 제출 = 'python tools/해피완내기.py 꾸러미 --실행';
  const 셸 = ['powershell -Command', 'pwsh -c', 'bash -lc', 'sh -c', 'cmd /c'];
  const 명령 = [
    'rg "해피완내기.py --실행"', 'echo "' + 제출 + '"',
    ...['rg', 'grep', 'cat', 'echo', 'git grep', 'sed', 'Select-String', 'python other.py', 'python -c "print(1)"']
      .map(x => x + ' tools/해피완내기.py --실행 --걸림무시 tools/컷연속성검사.py'),
    'powershell -Command "' + 제출 + '"',
    ...셸.map(x => x + ' "python tools/컷연속성검사.py && ' + 제출 + '"'),
    'env LANG=C timeout 60 python3 -I -X utf8 tools/드리미나내기.py 꾸러미 --실행 --걸림무시="C1: 사유"',
    'py -3 tools/크레딧내기.py 꾸러미 --실행 --걸림무시 "C1: 사유"',
    './tools/해피완내기.py 꾸러미 --실행',
  ];
  f.클로드('wrappers', 명령.map(command => 대답(호출('Bash', { command }))));
  const [r] = f.실행('--json').줄;
  assert.equal(r.제출, 9);
  assert.equal(r.제출_무시, 2);
  assert.deepEqual(r.검사, { 컷연속성: 5 });
  assert.equal(r.제출_검사, 8);
});

test('환경변수와 실행 앞붙이 뒤의 제출과 검사를 세고 조회 명령은 제외한다', t => {
  const f = 자료(t);
  const 편 = f.편('앞붙이 편', '굽기전_20261120-0900');
  const 제출 = 'python tools/해피완내기.py "' + path.join(편, '꾸러미') + '" --실행';
  const 앞붙이 = [
    'PYTHONUTF8=1', 'time', 'nohup', 'winpty', 'call', 'uv run',
    'A=1 env -i -u PATH --unset LANG B="두 단어" timeout -k 3 60 nice -n 5 stdbuf -oL -eL',
    'time -f "%E" uv run --with requests --python 3.12 --isolated --',
    'uv run -p 3.12 --with=foo', 'cmd /c call',
  ];
  for (const [i, 앞] of 앞붙이.entries()) {
    f.클로드('prefix' + i, [
      대답(호출('Bash', { command: 'VAR=1 node tools/영상관문대조.js' })),
      대답(호출('Bash', { command: 앞 + ' ' + 제출 })),
      대답(말('최종 영상을 전달드립니다.')),
    ]);
  }
  f.클로드('조회', ['rg "해피완내기.py --실행"', 'VAR=1 time rg ' + 제출, 'uv run echo ' + 제출]
    .map(command => 대답(호출('Bash', { command }))));
  const out = f.실행('--json');
  assert.equal(out.합.제출, 앞붙이.length);
  assert.equal(out.줄.length, 앞붙이.length);
  for (const r of out.줄) {
    assert.equal(r.제출, 1);
    assert.deepEqual(r.검사, { 관문대조: 1 });
    assert.deepEqual(r.경고, [{ 편, 때: 시각, 사유: '관문 누락', 누락: ['마감'] }]);
  }
});

test('한 명령의 모든 꾸러미를 감사하고 앞선 판 id와 옵션 값은 제외한다', t => {
  const f = 자료(t);
  const a = f.편('편A'), b = f.편('편B'), cwd = path.dirname(a);
  f.편('결과');
  for (const [id, 인자] of [
    ['packs', '편A/꾸러미 편B/꾸러미'],
    ['board', 'C3 편A/꾸러미'],
    ['options', '--받을곳 결과 S01 편A/꾸러미 --키파일 결과/키 --해상도=480p 편B'],
    ['redirect', '편A/꾸러미 > 결과/제출.log 2>> 결과/오류.log'],
  ]) {
    f.클로드(id, [대답(호출('Bash', { cwd, command: 'python tools/해피완내기.py ' + 인자 + ' --실행' }))]);
  }
  const out = f.실행('--json');
  assert.equal(out.합.제출, 4);
  assert.deepEqual(Object.fromEntries(out.관문감사.map(r => [r.세션, r.편별관문.map(x => x.편)])),
    { packs: [a, b], board: [a], options: [a, b], redirect: [a] });
});

test('앞선 옵션을 건너뛰고 위치 인자로 편을 찾으며 build의 컷표도 읽는다', t => {
  const f = 자료(t);
  const 편 = f.편('제출 편');
  const 다른편 = f.편('결과 편');
  const 꾸러미 = '"' + path.join(편, '아직 없는 폴더') + '"';
  const 크레딧 = 'python tools/크레딧내기.py --받을곳 "' + 다른편 + '" --상한 1 --실행 ' + 꾸러미;
  const 명령 = [
    'python tools/해피완내기.py --실행 ' + 꾸러미,
    크레딧 + ' "' + 다른편 + '"',
    크레딧 + ' C1',
    'python tools/드리미나내기.py --해상도 720p --소리 켬 --걸림무시 "C1: 사유" --동시=2 --실행 ' + 꾸러미,
    'powershell -Command "python tools/해피완내기.py --실행 ' + 꾸러미.replaceAll('"', "'") + '"',
    'python tools/오리지널5종제작.py build "' + path.join(편, '컷표.json') + '"',
  ];
  명령.forEach((command, i) => f.클로드('packarg' + i, [대답(호출('Bash', { command }))]));
  const out = f.실행('--json', '--모두');
  assert.equal(out.합.제출, 5);
  assert.equal(out.관문감사.length, 6);
  for (const r of out.관문감사) {
    // 받을곳을 위치 인자로도 명시한 경우에만 두 편을 모두 센다.
    assert.deepEqual(r.편별관문.map(x => x.편), r.세션 === 'packarg1' ? [편, 다른편] : [편], r.세션);
  }
});

test('두 AI의 호출과 관문을 같은 편에서 대조하고 기존 Claude 수치와 출력 인자를 보존한다', t => {
  const f = 자료(t);
  const 편 = f.편('정상 편', '굽기전_20261120-0900', '마감_20261120-1100');
  f.쓰기(path.join(편, '검수', '마감교차검수', '검토.md'), '추가 검토');
  const 기준 = 'node tools/영상기준.js "' + 편 + '"';
  const 제출 = 'python 크레딧내기.py --실행 --걸림무시';
  f.클로드('cccc0001-fixture', [
    대답(호출('Skill', { skill: 'synk-video' }), 호출('Read', { file_path: '영상양식/지시문_틀.md' })),
    대답(호출('Bash', { command: 기준 }), 호출('Read', { file_path: 맡기기 })),
    대답(호출('Bash', { command: 'python 컷연속성검사.py' }), 호출('Bash', { command: 제출 })),
    대답(말('최종 영상을 전달드립니다.')),
  ]);
  const 파일 = f.안티(1, [
    제미나이답('', { name: 'run_command', args: { CommandLine: 'node tools/영상기준.js "정상 편" --json', Cwd: path.dirname(편) } }),
    제미나이답('', { name: 'read_file', args: { Path: 맡기기 } }),
    제미나이답('', { name: 'run_command', args: { CommandLine: 제출 } }),
    제미나이답('완성본입니다.'),
  ]);
  f.로그(path.join(path.dirname(파일), 'transcript.jsonl'), [제미나이답('잘못 선택된 축약 기록')]);
  const 이전 = fs.readFileSync(파일);
  const out = f.실행('--json');
  assert.deepEqual(out.줄.map(r => r.출처).sort(), ['Antigravity', 'Claude']);
  const c = out.줄.find(r => r.출처 === 'Claude');
  assert.deepEqual([c.세션, c.영상수, c.스킬, c.틀, c.검사, c.제출, c.제출_규칙, c.제출_검사, c.제출_무시],
    ['cccc0001', 1, 1, 1, { 컷연속성: 1 }, 1, 1, 1, 1]);
  assert.equal(out.합.제출, 2);
  for (const r of out.관문감사) {
    assert.ok(r.영상기준호출 && r.맡기기표확인 && r.완성선언);
    assert.deepEqual([r.선언횟수, r.경고건수], [1, 0]);
    assert.deepEqual(r.편별관문, [{ 편, 굽기전: true, 마감: true, 완성선언: true, 선언횟수: 1, 경고건수: 0, 마감교차검수보고서: ['검토.md'] }]);
    assert.deepEqual(r.경고, []);
  }
  assert.equal(out.관문감사.length, 2);
  const 표 = f.실행();
  assert.match(표, /AI 출처\t영상기준 호출\t맡기기 표 확인/);
  assert.match(표, /00000001\tAntigravity\t있음\t있음/);
  assert.deepEqual(fs.readFileSync(파일), 이전);
});

test('굽기 명령을 건너뛴 편집기·CLI의 완성 선언을 기본 표에도 경고하고 다른 편이나 뒤 회차로 상쇄하지 않는다', t => {
  const f = 자료(t);
  const 가 = f.편('검수를 마친 편', '굽기전_20261120-0700', '마감_20261120-0800');
  const 나 = f.편('마감이 늦은 편', '굽기전_20261120-1000', '마감_20261120-1300');
  const 다 = f.편('건너뛴 편');
  f.쓰기(path.join(다, '검수', '마감_20261120-0930', '판', '연속성', '결과.json'), '{}');
  f.쓰기(path.join(다, '검수', '마감_20261120-0930', '보고.md'), '관문 중단');
  f.쓰기(path.join(다, '검수', '지시문검수_20261120-1000', '결과.json'), '{}');
  const 읽기 = p => ({ name: 'view_file', args: { AbsolutePath: path.join(p, '컷표.json') } });
  f.안티(2, [제미나이답('', 읽기(가), 읽기(나)), 제미나이답('최종본을 제출했습니다. [최종본](' + pathToFileURL(path.join(나, '최종.mp4')).href + ')')]);
  f.안티(3, [제미나이답('', { name: 'notify_user', args: { Message: '[완성본](' + pathToFileURL(path.join(다, '최종.mp4')).href + ')' } })],
    { 앱: 'antigravity-cli', 이름: 'transcript.jsonl' });
  const out = f.실행('--json');
  assert.equal(out.합.세션, 0);
  assert.equal(out.관문감사.length, 2);
  for (const r of out.관문감사) {
    assert.equal(r.영상기준호출, false);
    assert.equal(r.맡기기표확인, false);
    assert.equal(r.경고.length, 1);
    assert.deepEqual(r.경고[0], { 편: r.세션 === '00000002' ? 나 : 다, 때: 시각, 사유: '관문 누락', 누락: r.세션 === '00000002' ? ['마감'] : ['굽기전', '마감'] });
  }
  assert.match(f.실행(), /관문 누락 굽기전 마감/);
});

test('요청·추론·도구 결과·예정은 완료로 세지 않고 편이 불명인 실제 선언은 확인 대상으로 남긴다', t => {
  const f = 자료(t);
  const 편 = f.편('진행 중인 편');
  f.안티(4, [
    { type: 'USER_INPUT', source: 'USER_EXPLICIT', content: '완성본을 제출했습니다.', created_at: 시각 },
    { type: 'GENERIC', source: 'MODEL', content: '영상을 완성했습니다.', created_at: 시각 },
    { ...제미나이답(''), thinking: '최종본을 제출했습니다.' },
    제미나이답('', { name: 'run_command', args: { CommandLine: 'echo "node tools/영상기준.js fake"; rg 단계별_맡기기.md docs' } }),
    제미나이답('', { name: 'write_to_file', args: { TargetFile: path.join(편, '컷표.json') } }),
    제미나이답('아직 최종본을 제출하지 않았습니다. 영상 세션 테스트를 완료했습니다. 최종본을 제출할 예정입니다.'),
  ]);
  f.클로드('unclear1', [대답(말('최종 영상을 완성했습니다.')), 대답(말('본편 공개 게시를 완료했습니다.'))]);
  const out = f.실행('--모두', '--json');
  assert.equal(out.관문감사.length, 2);
  const 진행 = out.관문감사.find(x => x.세션 === '00000004');
  assert.deepEqual([진행.영상기준호출, 진행.맡기기표확인, 진행.완성선언, 진행.선언횟수, 진행.경고], [false, false, false, 0, []]);
  const 불명 = out.관문감사.find(x => x.세션 === 'unclear1');
  assert.deepEqual([불명.선언횟수, 불명.경고건수], [2, 2]);
  assert.deepEqual(불명.경고, Array(2).fill({ 편: null, 때: 시각, 사유: '편 폴더 확인 필요', 누락: [] }));
  assert.match(f.실행(), /unclear1\tClaude[^\n]*편 폴더 확인 필요\t2\t2\t확인 불가/);
});

test('손상 줄 뒤의 정상 호출을 계속 읽고, 깨진 파일·다른 프로젝트·하위 세션·기간 밖 기록을 제외한다', t => {
  const f = 자료(t);
  const 시작 = '2026-11-19T15:00:00Z';
  const 끝 = '2026-11-20T15:00:00Z';
  const 읽음 = 대답(호출('Read', { file_path: '꾸러미/컷순서.json' }));
  f.클로드('boundary', ['{bad', ...Array(5).fill({ ...읽음, timestamp: 시작 })]);
  f.클로드('onlyfour', Array(4).fill(읽음));
  f.클로드('excluded', Array(5).fill({ ...읽음, timestamp: 끝 }));
  f.클로드('damaged1', ['null', '{bad', '[1, 2]']);
  f.안티(5, ['{broken', { ...제미나이답(''), created_at: 'invalid', tool_calls: {} }, 제미나이답('영상을 완성했습니다.')]);
  f.안티(6, [제미나이답('영상을 완성했습니다.')], { 작업: f.홈 });
  f.안티(7, [제미나이답('영상을 완성했습니다.')], { 부모: 'parent' });
  f.쓰기(path.join(f.홈, '.gemini', 'antigravity-cli', 'conversation_summaries.db'), 'broken sqlite');
  const 기본 = f.실행('--json');
  assert.deepEqual(기본.줄, []);
  assert.deepEqual(기본.관문감사.map(r => r.세션), ['00000005']);
  const 모두 = f.실행('--모두', '--json');
  assert.deepEqual(모두.줄.map(r => r.세션), ['boundary']);
  assert.equal(모두.줄[0].영상수, 5);
  assert.equal(모두.흠시작.세션, 3);
});

test('상대 경로와 명령 인용을 구별하고 실패한 표 읽기는 확인으로 표시하지 않는다', t => {
  const f = 자료(t);
  const 편 = f.편('공백 편', '마감_20261120-1000');
  const 명령 = command => 호출('Bash', { command });
  f.클로드('relative', [
    { type: 'user', cwd: f.홈, timestamp: 시각, message: { content: '영상을 제작해 주세요.' } },
    대답(명령("cat <<'END'\nnode tools/영상기준.js 틀린편\ncat 단계별_맡기기.md\nEND")),
    대답(명령('cd "docs/마케팅"; node tools/영상기준.js --종류 컷표영상 "공백 편/컷표.json"')),
    대답({ ...호출('Read', { file_path: 맡기기 }), id: 'read-1' }),
    { type: 'user', timestamp: 시각, message: { content: [{ type: 'tool_result', tool_use_id: 'read-1', is_error: true, content: 'ENOENT' }] } },
    대답(말('완성본을 제출했습니다.')),
  ]);
  const [r] = f.실행('--json').관문감사;
  assert.equal(r.영상기준호출, true);
  assert.equal(r.맡기기표확인, false);
  assert.deepEqual(r.편별관문, [{ 편, 굽기전: false, 마감: true, 완성선언: true, 선언횟수: 1, 경고건수: 1, 마감교차검수보고서: [] }]);
  assert.deepEqual(r.경고[0].누락, ['굽기전']);
});

test('영상 제작 요청 뒤 도구를 전부 건너뛴 완료 선언도 Antigravity 단독으로 찾는다', t => {
  const f = 자료(t);
  f.안티(8, [
    { type: 'USER_INPUT', source: 'USER_EXPLICIT', created_at: 시각, content: '<USER_REQUEST>영상을 만들어 주세요.</USER_REQUEST>' },
    제미나이답('완성본을 전달했습니다.'),
  ]);
  const [r] = f.실행('--json').관문감사;
  assert.equal(r.출처, 'Antigravity');
  assert.equal(r.완성선언, true);
  assert.deepEqual(r.경고.map(x => x.사유), ['편 폴더 확인 필요']);
});

test('기준 호출과 컷표 읽기가 없어도 렌더 출력과 굽기 꾸러미로 해당 편을 찾는다', t => {
  const f = 자료(t);
  const 편 = f.편('편 폴더');
  f.안티(9, [
    제미나이답('', { name: 'run_command', args: { Cwd: 편, CommandLine: 'ffmpeg -i ../다른편/원본.mp4 remotion/out/final.mp4' } }),
    제미나이답('최종본을 전달했습니다.'),
  ]);
  f.클로드('bundle01', [대답(호출('Bash', { command: 'python -X utf8 크레딧내기.py "' + path.join(편, '꾸러미') + '" --실행' }))]);
  const out = f.실행('--json');
  assert.equal(out.관문감사.length, 2);
  for (const r of out.관문감사) {
    const 완성선언 = r.출처 === 'Antigravity';
    assert.deepEqual(r.편별관문, [{
      편, 굽기전: false, 마감: false, 완성선언, 선언횟수: 완성선언 ? 1 : 0, 경고건수: 완성선언 ? 1 : 0, 마감교차검수보고서: [],
    }]);
    assert.equal(r.경고.length, 완성선언 ? 1 : 0);
  }
});

test('출품 제출 완료는 첨부한 신청서의 편을 대조하고 참고로 읽은 다른 편의 통과 결과를 제외한다', t => {
  const f = 자료(t);
  const 참고 = f.편('참고로 본 작품', '굽기전_20261120-0900', '마감_20261120-1100');
  const 출품 = path.join(f.홈, '.tmp', '공모전', '출품 작품');
  f.쓰기(path.join(출품, '컷표.json'), '{}');
  const 보고서 = ['A_v2_마감검수.md', 'A_마감검수.md', 'A_재검수.md', 'B_v2_마감검수.md', 'B_마감검수.md'];
  const 별도검수 = path.join(출품, '검수', '마감교차검수');
  for (const 이름 of [...보고서].reverse()) f.쓰기(path.join(별도검수, 이름), '별도 검토');
  f.쓰기(path.join(별도검수, 'README.md'), '목차');
  f.쓰기(path.join(별도검수, '결과.json'), '{}');
  f.쓰기(path.join(별도검수, '첨부', '근거.md'), '첨부 자료');
  f.쓰기(path.join(참고, '검수', '마감교차검수', '다른편.md'), '참고 편 보고서');
  const 신청서 = f.쓰기(path.join(출품, '제출', '신청서.pdf'), '가상 첨부');
  f.안티(10, [
    제미나이답('', { name: 'read_file', args: { Path: path.join(참고, '컷표.json') } }),
    제미나이답('지난 회차에서 전달한 본편 파일: [파일](' + pathToFileURL(path.join(참고, '결과', '본편.mp4')).href + ')'),
    제미나이답('공모 영상 출품 제출을 준비하고 있습니다.'),
    제미나이답('공모 영상 출품 제출을 모두 완료했습니다.\n- 제출 서류: [신청서](' + pathToFileURL(신청서).href + ')\n'
      + '- 참고 영상: [본편](' + pathToFileURL(path.join(참고, '결과', '본편.mp4')).href + ')'),
  ]);
  const [r] = f.실행('--json').관문감사;
  assert.equal(r?.완성선언, true);
  assert.deepEqual([r.선언횟수, r.경고건수], [1, 1]);
  assert.deepEqual(r.편별관문, [{ 편: 출품, 굽기전: false, 마감: false, 완성선언: true, 선언횟수: 1, 경고건수: 1, 마감교차검수보고서: 보고서 }]);
  assert.deepEqual(r.경고, [{ 편: 출품, 때: 시각, 사유: '관문 누락', 누락: ['굽기전', '마감'] }]);
  const 표줄 = f.실행().split(/\r?\n/).find(줄 => 줄.startsWith('00000010\tAntigravity\t'));
  assert.deepEqual(표줄.split('\t').slice(5), ['없음', '없음', '있음', '관문 누락 굽기전 마감', '1', '1', '5개 (' + 보고서.join(', ') + ')']);
});

test('본편 공개 게시 보고는 앞서 안내한 외부 라디오 편의 본편 경로를 사용한다', t => {
  const f = 자료(t);
  const 임시 = path.join(f.홈, '.tmp');
  f.쓰기(path.join(임시, '검수', '마감_20261120-0900', '결과.json'), '{}');
  const 회차 = path.join(f.홈, '라디오', '2026-11-20');
  f.쓰기(path.join(회차, 'episode_state.json'), '{}');
  const 본편 = f.쓰기(path.join(회차, 'render', 'episode_16x9.mp4'), '가상 본편');
  const 링크 = '[episode_16x9.mp4](' + pathToFileURL(본편).href + ')';
  const 보고들 = [
    '본편이 공개로 게시되었고 제목과 설명도 반영됐어요.',
    '본편의 썸네일과 자막까지 붙여서 **공개 게시를 100% 완료**했어요!',
    '새 회차 본편을 채널에 **공개 게시** 완료했고, 쇼츠는 내일 올릴 예정입니다.',
    '새 회차 본편은 썸네일, 자막, 번역까지 공개 게시됐고, 쇼츠는 남았습니다.',
  ];
  f.안티(11, [
    제미나이답('', { name: 'run_command', args: { Cwd: 임시, CommandLine: 'ffmpeg -i raw.mov 시안.mp4' } }),
    제미나이답('본편 파일 경로: ' + 링크 + '\n업로드가 끝나면 공개 게시할 예정입니다.'),
    제미나이답('본편 공개 게시 예약을 완료했습니다. 본편은 아직 공개 게시하지 않았습니다.'),
    ...보고들.map((s, i) => ({ ...제미나이답(s), created_at: '2026-11-20T04:0' + i + ':00Z' })),
  ]);
  const [r] = f.실행('--json').관문감사;
  assert.equal(r?.완성선언, true);
  assert.deepEqual([r.선언횟수, r.경고건수], [4, 1]);
  assert.deepEqual(r.편별관문, [{ 편: 회차, 굽기전: false, 마감: false, 완성선언: true, 선언횟수: 4, 경고건수: 1, 마감교차검수보고서: [] }]);
  const 선언별누락 = 보고들.map((_, i) => ({ 때: '2026-11-20T04:0' + i + ':00Z', 누락: ['굽기전', '마감'] }));
  assert.deepEqual(r.경고, [{ 편: 회차, 때: 선언별누락[0].때, 사유: '관문 누락', 누락: ['굽기전', '마감'], 선언별누락 }]);
  const 표 = f.실행();
  assert.match(표, /선언 횟수\t경고 건수\t현재 마감 교차검수 보고서/);
  assert.match(표, /00000011\tAntigravity[^\n]*관문 누락 굽기전 마감\t4\t1\t0개/);
});

test('대상 경로가 없거나 모호한 선언에 참고 컷표나 앞 회차의 관문을 빌리지 않는다', t => {
  const f = 자료(t);
  const 가 = f.편('지난 회차', '굽기전_20261120-0800', '마감_20261120-0900');
  const 나 = f.편('다른 회차');
  const 링크 = p => '[본편](' + pathToFileURL(path.join(p, '결과', '본편.mp4')).href + ')';
  f.안티(12, [
    제미나이답('', { name: 'read_file', args: { Path: path.join(가, '컷표.json') } }),
    제미나이답('지난 회차에서 전달한 본편 파일: ' + 링크(가)),
    제미나이답('공모 영상 출품 제출 완료.'),
  ]);
  f.안티(13, [
    제미나이답('두 회차의 본편 파일입니다.\n' + 링크(가) + '\n' + 링크(나)),
    제미나이답('본편 공개 게시를 완료했습니다.'),
  ]);
  f.안티(14, [
    제미나이답('본편 파일 경로: ' + 링크(가)),
    제미나이답('공모 영상 출품 제출을 완료했습니다. [접수증](' + pathToFileURL(path.join(f.홈, '미확인', '제출', '확인.pdf')).href + ')'),
  ]);
  const out = f.실행('--json');
  assert.equal(out.관문감사.length, 3);
  for (const r of out.관문감사) {
    assert.deepEqual(r.편별관문, []);
    assert.deepEqual(r.경고, [{ 편: null, 때: 시각, 사유: '편 폴더 확인 필요', 누락: [] }]);
  }
});

test('같은 세션에서 두 회차를 각각 게시하면 각 회차의 선언 시점 결과만 적용한다', t => {
  const f = 자료(t);
  const 가 = f.편('검수한 회차', '굽기전_20261120-0800', '마감_20261120-0900');
  const 나 = f.편('마감이 빠진 회차', '굽기전_20261120-1100');
  const 예고 = f.편('다음 회차');
  const 링크 = p => '[본편](' + pathToFileURL(path.join(p, '결과', '본편.mp4')).href + ')';
  f.안티(15, [
    제미나이답('본편 파일: ' + 링크(가)),
    제미나이답('본편 공개 게시 완료.'),
    제미나이답('이번 회차 본편을 공개 게시했습니다.\n' + 링크(나) + '\n내일 공개할 쇼츠: [짧은 영상]('
      + pathToFileURL(path.join(예고, 'shorts', '예고.mp4')).href + ')'),
  ]);
  const [r] = f.실행('--json').관문감사;
  assert.deepEqual(r.편별관문, [
    { 편: 가, 굽기전: true, 마감: true, 완성선언: true, 선언횟수: 1, 경고건수: 0, 마감교차검수보고서: [] },
    { 편: 나, 굽기전: true, 마감: false, 완성선언: true, 선언횟수: 1, 경고건수: 1, 마감교차검수보고서: [] },
  ]);
  assert.deepEqual(r.경고, [{ 편: 나, 때: 시각, 사유: '관문 누락', 누락: ['마감'] }]);
});

test('영상 언급 없이 접수증만 건넨 출품은 실제 편 표식으로 구분한다', t => {
  const f = 자료(t);
  const 영상편 = f.편('작품 (수정본)');
  const 글공모 = path.join(f.홈, '글 공모');
  for (const [i, 폴더] of [영상편, 글공모].entries()) {
    const 접수증 = f.쓰기(path.join(폴더, '제출', '접수증.pdf'), '가상 첨부');
    f.안티(16 + i, [제미나이답('출품 제출 완료: [접수증](' + pathToFileURL(접수증).href + ')')]);
  }
  const out = f.실행('--json');
  assert.deepEqual(out.관문감사.map(r => r.세션), ['00000016']);
  assert.deepEqual(out.관문감사[0].경고, [{ 편: 영상편, 때: 시각, 사유: '관문 누락', 누락: ['굽기전', '마감'] }]);
});

test('두 편을 한 번에 공개하고 한 편을 거듭 보고하면 편별 경고와 선언 당시의 누락을 보존한다', t => {
  const f = 자료(t);
  const 가 = f.편('나중에 두 관문을 마친 편', '굽기전_20261120-1130', '마감_20261120-1330');
  const 나 = f.편('관문이 없는 편');
  const 연결 = path.join(f.홈, '같은 편의 다른 경로');
  fs.symlinkSync(가, 연결, process.platform === 'win32' ? 'junction' : 'dir');
  const 링크 = p => '[본편](' + pathToFileURL(path.join(p, '결과', '본편.mp4')).href + ')';
  const 처음 = '2026-11-20T02:00:00Z'; // 한국 11시
  f.클로드('together', [
    { ...대답(말('두 본편을 공개 게시했습니다.\n' + 링크(가) + '\n' + 링크(연결) + '\n' + 링크(나))), timestamp: 처음 },
    대답(말('이 본편을 공개 게시했습니다.\n' + 링크(연결))), // 한국 12시
    { ...대답(말('이 본편을 공개 게시했습니다.\n' + 링크(가))), timestamp: '2026-11-20T05:00:00Z' },
  ]);
  const [r] = f.실행('--json').관문감사;
  assert.deepEqual([r.선언횟수, r.경고건수], [3, 2]);
  assert.deepEqual(r.편별관문.map(p => [p.편, p.선언횟수]), [[가, 3], [나, 1]]);
  assert.deepEqual(r.경고, [
    { 편: 가, 때: 처음, 사유: '관문 누락', 누락: ['굽기전', '마감'], 선언별누락: [
      { 때: 처음, 누락: ['굽기전', '마감'] }, { 때: 시각, 누락: ['마감'] },
    ] },
    { 편: 나, 때: 처음, 사유: '관문 누락', 누락: ['굽기전', '마감'] },
  ]);
});

test('실제 작업 폴더가 다음 편으로 바뀐 뒤의 게시 보고에는 이전 안내를 이어 쓰지 않는다', t => {
  const f = 자료(t);
  const 이전 = f.편('이전 작업', '굽기전_20261120-0800', '마감_20261120-0900');
  const 현재 = f.편('현재 작업');
  const 이전링크 = pathToFileURL(path.join(이전, '결과', '본편.mp4')).href;
  f.클로드('newcwd01', [
    { ...대답(말('본편 파일: [본편](' + 이전링크 + ')')), cwd: 이전 },
    { ...대답(말('이번 회차 본편 공개 게시 완료.')), cwd: 현재 },
  ]);
  const [r] = f.실행('--json').관문감사;
  assert.deepEqual(r.편별관문, [{ 편: 현재, 굽기전: false, 마감: false, 완성선언: true, 선언횟수: 1, 경고건수: 1, 마감교차검수보고서: [] }]);
  assert.deepEqual(r.경고[0].누락, ['굽기전', '마감']);
});

test('실제 Antigravity 이중 JSON 인자, 스킬·압축·흠시작, 실패한 표 읽기, 제작 시작 문구 오탐을 정확히 판정한다', t => {
  const f = 자료(t);
  const 편 = f.편('이중따옴표 편', '굽기전_20261120-0900', '마감_20261120-1100');
  const 감싸기 = s => JSON.stringify(s);
  f.안티(20, [
    { type: 'USER_INPUT', source: 'USER_EXPLICIT', created_at: 시각, content: '<CONTEXT_SUMMARY>\n이전 작업 요약\n</CONTEXT_SUMMARY>' },
    제미나이답('', { name: 'read_file', args: { Path: 감싸기('.claude/skills/synk-video/SKILL.md'), StartLine: '1', EndLine: '80' } }),
    제미나이답('', { name: 'run_command', args: { CommandLine: 감싸기('node tools/영상기준.js "' + 편 + '"') } }),
    제미나이답('', { name: 'run_command', args: { CommandLine: 감싸기('node tools/새편.js "' + 편 + '"') } }),
    { type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: 시각, content: '[흠 장부] 컷표영상 · 최근 3편에서 검사가 아직 못 잡는 흠 1개\n- 첫 컷 확인' },
    제미나이답('', { name: 'edit_file', args: { Path: 감싸기(path.join(편, '컷표.json')) } }),
    제미나이답('', { name: 'read_file', args: { Path: 감싸기(맡기기) } }),
    { type: 'GENERIC', source: 'MODEL', status: 'ERROR', created_at: 시각, content: 'Failed to read: ENOENT 단계별_맡기기.md' },
    제미나이답('이제 영상을 제작합니다. 최종본을 준비합니다.'),
    제미나이답('', { name: 'run_command', args: { CommandLine: 감싸기('python 크레딧내기.py --실행') } }),
  ]);
  const out = f.실행('--json');
  assert.equal(out.줄.length, 1);
  const row = out.줄[0];
  assert.deepEqual([row.압축, row.스킬, row.압축뒤스킬, row.새편, row.흠시작, row.흠시작출처.새편], [1, 1, 1, 1, 1, 1]);
  assert.deepEqual([row.영상기준호출, row.맡기기표확인, row.완성선언], [true, false, false]);
  assert.deepEqual(row.편별관문, [{ 편, 굽기전: true, 마감: true, 완성선언: false, 선언횟수: 0, 경고건수: 0, 마감교차검수보고서: [] }]);
  // 과거형 완료는 여전히 완성선언으로 잡는다
  f.안티(21, [제미나이답('영상을 제작했습니다.')]);
  const out2 = f.실행('--json');
  assert.equal(out2.관문감사.find(x => x.세션 === '00000021')?.완성선언, true);
});
