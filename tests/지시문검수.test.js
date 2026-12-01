'use strict';
// 지시문 검수(11-25 유호님 「지시문도 자체 검수자가 있어야할것같아 … 그래야 영상만들때 토큰을 낭비하지않을테니까」) —
//   지시문 틀 「굽고 나서 다시 낸 까닭」 표 · 검수자 정의 · tools/지시문검수판.py(판 · 적기) · 컷연속성검사.지시문검수결과검사(내기 도구가 부른다)를 본다.
//   설계: docs/마케팅/제작양식/영상양식/지시문검수_설계_20261125.md
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 뿌리 = path.join(__dirname, '..');
const 도구폴더 = path.join(뿌리, 'tools');
const 파이썬 = spawnSync('python', ['-I', '-X', 'utf8', '-c', 'print(1)'], { encoding: 'utf8' }).status === 0;
const 건너뜀 = !파이썬 && '파이썬 없음';
const 읽기 = (p) => fs.readFileSync(path.join(뿌리, p), 'utf8').replace(/\r\n/g, '\n');
const 임시 = () => fs.mkdtempSync(path.join(os.tmpdir(), 'synk-prompt-review-'));

function 부르기(스크립트, 입력) {
  const r = spawnSync('python', ['-I', '-X', 'utf8', '-c', 'import sys, json\nsys.path.insert(0, sys.argv[1])\nimport 컷연속성검사 as k\n' + 스크립트, 도구폴더],
    { input: JSON.stringify(입력), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
const 판도구 = (...a) => spawnSync('python', ['-I', '-X', 'utf8', path.join(도구폴더, '지시문검수판.py'), ...a], { encoding: 'utf8', maxBuffer: 1 << 24 });
const 결과검사 = 'a = json.load(sys.stdin)\nprint(json.dumps(k.지시문검수결과검사(a["seq"], a["폴더"], a["판"])))';

test('지시문 흠 표 — 지1부터 빈 번호 없이 줄마다 세 칸이 차 있고, 모든 줄을 검수자가 본다 · 컨셉 팩이 끄지 못한다 · 지시문 틀과 쓰는 손이 가리킨다', () => {
  const 표 = 읽기('docs/마케팅/제작양식/영상양식/지시문_흠표.md');
  const 틀 = 읽기('docs/마케팅/제작양식/영상양식/지시문_틀.md');
  const 줄 = [...표.matchAll(/^\|\s*(지\d+)\s*\|(.*)\|\s*$/gm)];
  assert.ok(줄.length >= 10, `표 줄이 ${줄.length}개다`);
  줄.forEach((m, i) => {
    assert.equal(m[1], `지${i + 1}`, '번은 지1부터 빈 번호 없이');
    const 칸 = m[2].split('|').map((s) => s.trim());
    assert.equal(칸.length, 3, `${m[1]}: 다시 낸 까닭 · 지시문에 적을 것 · 본다 세 칸`);
    assert.ok(칸.every(Boolean), `${m[1]}: 빈 칸이 있다`);
    assert.match(칸[2], /검수자/, `${m[1]}: 검수자가 보지 않는 줄은 검수 판정의 잣대가 될 수 없다`);
  });
  assert.match(표, /컨셉 팩은 이 표를 끄지 못한다/);
  assert.match(틀, /\(지시문_흠표\.md\)/, '지시문 틀의 「낼 때」가 흠 표를 가리킨다');
  assert.match(틀, /--지시문검수/, '웹에서 손으로 내는 판도 검수 결과를 본다');
  assert.match(읽기('.claude/agents/video-prompts.md'), /지시문_흠표\.md/, '쓰는 손도 같은 표로 쓴다');
});

test('검수자 정의 — 쓰는 손(video-prompts)과 다른 모델이고, 판과 적기를 돌리고, 지시문 · 컷표 · 그림을 고치지 않는다', () => {
  const 글 = 읽기('.claude/agents/video-prompt-review.md');
  const 머리 = 글.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(머리, '머리말이 있다');
  assert.match(머리[1], /^name: video-prompt-review$/m);
  const 모델 = 머리[1].match(/^model: (\S+)$/m);
  const 쓰는손 = 읽기('.claude/agents/video-prompts.md').match(/^model: (\S+)$/m);
  assert.ok(모델 && 쓰는손 && 모델[1] !== 쓰는손[1], '쓴 손과 같은 모델이면 같은 눈이다');
  assert.match(글, /tools\/지시문검수판\.py 판/);
  assert.match(글, /tools\/지시문검수판\.py 적기/);
  assert.match(글, /고치지 않는다/);
  assert.match(글, /표에 없는 것/, '새 흠은 주 세션에 올린다');
  assert.match(글, /「새흠」/, '표에 없는 흠을 판정.json에 남긴다');
  assert.match(글, /컷표 <컷> <칸>도 바꾼다/, '컷표 초까지 바꿔야 하는 고침을 따로 밝힌다');
});

test('지시문 지문 — 줄끝 · 줄 끝 빈칸 · 앞뒤 빈 줄은 같은 글로 보고, 글자 하나가 다르면 다른 글로 본다', { skip: 건너뜀 }, () => {
  const [a, b, c] = 부르기('a = json.load(sys.stdin)\nprint(json.dumps([k.지시문지문(x) for x in a]))',
    ['ONE SHOT.\nACTION: at 0.3 s she turns.\n', '\n\nONE SHOT.  \r\nACTION: at 0.3 s she turns.\r\n\r\n', 'ONE SHOT.\nACTION: at 0.4 s she turns.\n']);
  assert.match(a, /^[0-9a-f]{16}$/);
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test('지시문검수결과검사 — 검수 없음 · 고침 · 글 바뀜 · 그림 바뀜은 걸림(11-25부터 편), 같은 글 「그대로」는 지나가고, 앞선 편은 주의', { skip: 건너뜀 }, () => {
  const 바탕 = 임시();
  try {
    const 새편 = path.join(바탕, '편_20261125'); fs.mkdirSync(path.join(새편, '정지'), { recursive: true });
    const 그림 = path.join(새편, '정지', 'C1.png'); fs.writeFileSync(그림, 'x');
    const 옛때 = new Date(Date.now() - 3600_000); fs.utimesSync(그림, 옛때, 옛때);
    const 글 = 'ONE SHOT.\nACTION: at 0.3 s she turns.';
    const 지문 = 부르기('print(json.dumps(k.지시문지문(json.load(sys.stdin))))', 글);
    const 적기 = (이름, 판) => { const d = path.join(새편, '검수', 이름); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, '결과.json'), JSON.stringify({ 판 })); };
    const seq = { 틀: 2, 편: { 이름: '새 편' }, detail: [{ cut: 'C1', 시작그림: '정지/C1.png' }, { cut: 'C2' }] };
    const 판 = [['C1', 글, ['C1']], ['C2', 글, ['C2']]];
    const 등급 = (r) => r.map(([g, n]) => [g, n]);
    let r = 부르기(결과검사, { seq, 폴더: 새편, 판 });
    assert.deepEqual(등급(r), [['걸림', 'C1'], ['걸림', 'C2']]);
    assert.match(r[0][2], /지시문 검수를 받지 않았다/);
    적기('지시문검수_20261125-0100', { C1: { 지문, 판정: '그대로' }, C2: { 지문, 판정: '고침' } });
    r = 부르기(결과검사, { seq, 폴더: 새편, 판 });
    assert.deepEqual(등급(r), [['걸림', 'C2']]);
    assert.match(r[0][2], /「고침」으로 봤다/);
    // 나중 기록(이름이 더 나중인 폴더)이 C2만 다시 보고 「그대로」 — 앞 기록의 C1과 함께 지나간다
    적기('지시문검수_20261125-0130', { C2: { 지문, 판정: '그대로' } });
    assert.deepEqual(부르기(결과검사, { seq, 폴더: 새편, 판 }), []);
    // 검수 뒤에 글이 바뀌면 걸림
    r = 부르기(결과검사, { seq, 폴더: 새편, 판: [['C1', `${글} She smiles.`, ['C1']]] });
    assert.equal(r.length, 1);
    assert.match(r[0][2], /검수 뒤에 글이 바뀌었다/);
    // 검수 뒤에 시작 그림을 다시 구웠으면 걸림
    const 새때 = new Date(Date.now() + 60_000); fs.utimesSync(그림, 새때, 새때);
    r = 부르기(결과검사, { seq, 폴더: 새편, 판: [['C1', 글, ['C1']]] });
    assert.equal(r.length, 1);
    assert.match(r[0][2], /검수 뒤에 그림이 바뀌었다\(C1 시작그림\)/);
    // 앞선 편(폴더 날짜 11-24 · 「만든날」 11-24)은 주의, 「경계확인」 필수면 걸림, 날짜를 못 읽는 편은 보지 않는다
    const 옛편 = path.join(바탕, '편_20261124'); fs.mkdirSync(옛편);
    assert.deepEqual(등급(부르기(결과검사, { seq, 폴더: 옛편, 판: [['C1', 글, ['C1']]] })), [['주의', 'C1']]);
    assert.deepEqual(등급(부르기(결과검사, { seq: { ...seq, 편: { 경계확인: '필수' } }, 폴더: 옛편, 판: [['C1', 글, ['C1']]] })), [['걸림', 'C1']]);
    const 날없는 = path.join(바탕, '날짜없는편'); fs.mkdirSync(날없는);
    assert.deepEqual(부르기(결과검사, { seq, 폴더: 날없는, 판: [['C1', 글, ['C1']]] }), []);
    assert.deepEqual(등급(부르기(결과검사, { seq: { ...seq, 편: { 만든날: '2026-11-24' } }, 폴더: 날없는, 판: [['C1', 글, ['C1']]] })), [['주의', 'C1']]);
    assert.deepEqual(등급(부르기(결과검사, { seq: { ...seq, 편: { 만든날: '2026-11-25' } }, 폴더: 날없는, 판: [['C1', 글, ['C1']]] })), [['걸림', 'C1']]);
  } finally {
    fs.rmSync(바탕, { recursive: true, force: true });
  }
});

function 편짓기(바탕) {
  const 편 = path.join(바탕, '편_20261125');
  fs.mkdirSync(path.join(편, '정지'), { recursive: true });
  for (const c of ['C1', 'C2', 'C3']) fs.writeFileSync(path.join(편, '정지', `${c}.png`), 'x');
  const 빛 = 'Night. One warm pendant lamp above the table lights her face from the left of the frame.';
  const 연기 = [{ t: 0.3, 무엇: '수아가 고개를 문 쪽으로 돌린다' }, { t: 1.4, 무엇: '수아가 오른손으로 컵을 든다' }];
  const 컷표 = {
    틀: 2, 편: { 이름: '시험 편' }, 컨셉: '감동',
    장면: { 부엌: { 장소: 'A small kitchen with a round wooden table.', 빛 } },
    인물: { 수아: { 묘사: 'Sua is 28 years old.', 옷: 'A grey hoodie.' } },
    소품: { 컵: { 종류: '소품', 낱말: ['cup'], 색: 'white', 생김새: 'A plain white cup.' } },
    detail: ['C1', 'C2', 'C3'].map((cut, i) => ({ cut, t: i * 3, dur: 3, in: 0.3, out: 3.3, 장면: '부엌', 인물: ['수아'], 시작그림: `정지/${cut}.png`, 구도: '가슴 위', 연기, 소품: { 컵: '식탁 위' } })),
  };
  fs.writeFileSync(path.join(편, '컷표.json'), JSON.stringify(컷표), 'utf8');
  const 꾸러미 = path.join(편, '꾸러미'); fs.mkdirSync(path.join(꾸러미, '002_C2'), { recursive: true });
  const 지시문 = `@이미지 1 is the exact first frame of this video.\nONE SINGLE CONTINUOUS SHOT.\nWHO: Sua, exactly as in the start frame.\nACTION: at about 0.3 s she turns her head toward the door; at about 1.4 s she lifts the cup with her right hand.\nCAMERA: Static shot.\nLOOK: ${빛} The light and colour stay exactly like this to the last frame. No new people, no new text.\nSOUND: No sound.\n`;
  fs.writeFileSync(path.join(꾸러미, '002_C2', '지시문.txt'), 지시문, 'utf8');
  fs.writeFileSync(path.join(꾸러미, '_순서.json'), JSON.stringify([{ 순서: 1, id: 'C2', 폴더: '002_C2', 길이: 5, 비율: '9:16', 소리: '끔', 파일: [], '빠진 파일': [] }]), 'utf8');
  return { 편, 지시문파일: path.join(꾸러미, '002_C2', '지시문.txt') };
}

test('지시문검수판.py — 판은 판마다 지문 · 컷표 줄 · 앞뒤 컷을 담고, 적기는 꼴이 틀린 판정을 거절하고 결과를 써서 내기 쪽 검사가 그 결과를 읽는다', { skip: 건너뜀 }, () => {
  const 바탕 = 임시();
  try {
    const { 편, 지시문파일 } = 편짓기(바탕);
    const 출력 = path.join(편, '검수', '지시문검수_20261125-0200');
    const p = 판도구('판', 편, '--출력', 출력);
    assert.equal(p.status, 0, p.stdout + p.stderr);
    const 판 = JSON.parse(fs.readFileSync(path.join(출력, '판.json'), 'utf8'));
    assert.equal(판.판.length, 1);
    const x = 판.판[0];
    assert.equal(x.id, 'C2');
    assert.deepEqual(x.컷들, ['C2']);
    assert.equal(x.앞컷.cut, 'C1');
    assert.equal(x.뒤컷.cut, 'C3');
    assert.equal(x.컷표[0].시작그림.있음, true);
    assert.equal(x.지문, 부르기('print(json.dumps(k.지시문지문(json.load(sys.stdin))))', fs.readFileSync(지시문파일, 'utf8')));
    assert.ok(Object.keys(x.인물표).includes('수아') && Object.keys(x.소품표).includes('컵'));
    assert.ok('지1' in 판.흠 && '지14' in 판.흠);
    assert.equal(판.컨셉, '감동');
    const 판정 = (v) => fs.writeFileSync(path.join(출력, '판정.json'), JSON.stringify({ 검수자: { 모델: 'claude-fable-5-2' }, 판: { C2: v } }), 'utf8');
    // 꼴이 틀린 판정은 결과를 쓰지 않는다
    판정({ 판정: '고침', 흠: ['지99'], 고칠것: [] });
    let a = 판도구('적기', 출력);
    assert.equal(a.status, 1, a.stdout + a.stderr);
    assert.match(a.stdout, /모르는 번/);
    assert.match(a.stdout, /고칠문장/);
    assert.ok(!fs.existsSync(path.join(출력, '결과.json')));
    판정({ 판정: '그대로', 흠: ['지1'], 고칠것: [] });
    a = 판도구('적기', 출력);
    assert.equal(a.status, 1);
    assert.match(a.stdout, /「그대로」인데 흠이나 고칠 것이 있다/);
    // 표에 없는 흠(새흠, 11-25 시험 검수) — 그대로와 함께 쓸 수 없고, 고침은 고칠문장이, 시험 먼저는 무엇만 있으면 된다 · 결과에 남는다
    판정({ 판정: '그대로', 흠: [], 고칠것: [], 새흠: [{ 무엇: '말하지 않는 사람의 입' }] });
    assert.equal(판도구('적기', 출력).status, 1);
    판정({ 판정: '고침', 흠: [], 고칠것: [], 새흠: [{ 무엇: '말하지 않는 사람의 입' }] });
    a = 판도구('적기', 출력);
    assert.equal(a.status, 1);
    assert.match(a.stdout, /고칠문장/);
    판정({ 판정: '시험 먼저', 흠: [], 고칠것: [], 새흠: [{ 무엇: '두 사람이 맞닿는 동작 — 해낼지 모른다' }] });
    a = 판도구('적기', 출력);
    assert.equal(a.status, 2, a.stdout + a.stderr);
    assert.match(a.stdout, /표에 없는 흠 1개/);
    const 새 = JSON.parse(fs.readFileSync(path.join(출력, '결과.json'), 'utf8'));
    assert.equal(새.판.C2.새흠.length, 1);
    assert.equal(새.요약.새흠, 1);
    // 고침 → 끝 코드 2 · 내기 쪽 검사가 걸림
    판정({ 판정: '고침', 흠: ['지8'], 고칠것: [{ 흠: '지8', 무엇: '컵의 생김새를 못 박지 않았다', 고칠문장: 'the cup keeps its plain white look exactly as in the first frame' }] });
    a = 판도구('적기', 출력);
    assert.equal(a.status, 2, a.stdout + a.stderr);
    const 결과 = JSON.parse(fs.readFileSync(path.join(출력, '결과.json'), 'utf8'));
    assert.equal(결과.판.C2.판정, '고침');
    assert.equal(결과.판.C2.지문, x.지문);
    const seq = JSON.parse(fs.readFileSync(path.join(편, '컷표.json'), 'utf8'));
    const 글 = fs.readFileSync(지시문파일, 'utf8');
    let r = 부르기(결과검사, { seq, 폴더: 편, 판: [['C2', 글, ['C2']]] });
    assert.equal(r.length, 1);
    assert.equal(r[0][0], '걸림');
    // 그대로 → 끝 코드 0 · 지나간다
    판정({ 판정: '그대로', 흠: [], 고칠것: [] });
    a = 판도구('적기', 출력);
    assert.equal(a.status, 0, a.stdout + a.stderr);
    assert.deepEqual(부르기(결과검사, { seq, 폴더: 편, 판: [['C2', 글, ['C2']]] }), []);
    // --지시문검수를 붙인 컷연속성검사도 같은 결과를 읽는다(웹에서 손으로 내는 판의 관문)
    const 검사 = spawnSync('python', ['-I', '-X', 'utf8', path.join(도구폴더, '컷연속성검사.py'), path.join(편, '컷표.json'), '--지시문', path.join(편, '꾸러미'), '--지시문검수', '--json', '--출력', path.join(바탕, '검사')], { encoding: 'utf8', maxBuffer: 1 << 24 });
    const 항목 = JSON.parse(검사.stdout.slice(검사.stdout.indexOf('[')));
    assert.ok(!항목.some((h) => /\(검수\)/.test(h.글)), JSON.stringify(항목.filter((h) => /\(검수\)/.test(h.글))));
    // 판을 만든 뒤 지시문이 바뀌면 적기가 거절한다 · 검사도 걸림
    fs.writeFileSync(지시문파일, `${글}PHYSICS: the cup stays where it is.\n`, 'utf8');
    a = 판도구('적기', 출력);
    assert.equal(a.status, 1);
    assert.match(a.stdout, /판을 만든 뒤 지시문이 바뀌었다/);
    const 검사2 = spawnSync('python', ['-I', '-X', 'utf8', path.join(도구폴더, '컷연속성검사.py'), path.join(편, '컷표.json'), '--지시문', path.join(편, '꾸러미'), '--지시문검수', '--json', '--출력', path.join(바탕, '검사')], { encoding: 'utf8', maxBuffer: 1 << 24 });
    const 항목2 = JSON.parse(검사2.stdout.slice(검사2.stdout.indexOf('[')));
    const 걸린 = 항목2.filter((h) => /\(검수\)/.test(h.글));
    assert.equal(걸린.length, 1, JSON.stringify(걸린));
    assert.equal(걸린[0].등급, '걸림');
    assert.match(걸린[0].글, /검수 뒤에 글이 바뀌었다/);
    // --지시문검수 없이(꾸러미를 짓는 도구가 부르는 꼴) — 검수 줄을 내지 않는다
    const 검사3 = spawnSync('python', ['-I', '-X', 'utf8', path.join(도구폴더, '컷연속성검사.py'), path.join(편, '컷표.json'), '--지시문', path.join(편, '꾸러미'), '--json', '--출력', path.join(바탕, '검사')], { encoding: 'utf8', maxBuffer: 1 << 24 });
    const 항목3 = JSON.parse(검사3.stdout.slice(검사3.stdout.indexOf('[')));
    assert.ok(!항목3.some((h) => /\(검수\)/.test(h.글)));
  } finally {
    fs.rmSync(바탕, { recursive: true, force: true });
  }
});

test('내기 도구 — 굽기전(): 11-25부터 시작한 편은 지시문 검수가 「그대로」로 본 판만 내고, 그 판만 까닭을 적어 넘길 수 있다', { skip: 건너뜀 }, () => {
  const 바탕 = 임시();
  try {
    const { 편 } = 편짓기(바탕);
    const 내기폴더 = path.join(뿌리, 'docs/마케팅/PULSE_포트폴리오_제작준비_20261012/시댄스무제한');
    const 스크립트 = 'import sys, json\nsys.path.insert(0, sys.argv[1])\nimport 크레딧내기 as 내기\n'
      + 'pack = sys.argv[2]\nb = json.load(open(pack + "/_순서.json", encoding="utf-8"))[0]\n'
      + 'try:\n    print(json.dumps(내기.굽기전([(pack, b)], sys.argv[3] or None), ensure_ascii=False))\nexcept SystemExit as e:\n    print("멈춤", e)\n';
    const 돌림 = (무시 = '') => spawnSync('python', ['-I', '-X', 'utf8', '-c', 스크립트, 내기폴더, path.join(편, '꾸러미'), 무시], { encoding: 'utf8', maxBuffer: 1 << 24 });
    let g = 돌림();
    assert.equal(g.status, 0, g.stderr);
    assert.match(g.stdout, /✗ C2: \(검수\) 지시문 검수를 받지 않았다/);
    assert.match(g.stdout, /멈춤/);
    // 시험 컷표는 칸이 덜 차 표 걸림이 있다 — 표 걸림만 넘기면 검수 걸림이 남아 멈춘다
    g = 돌림('컷표: 시험 컷표');
    assert.match(g.stdout, /넘기지 않은 걸림이 남았다: C2/, g.stdout);
    g = 돌림('C2,컷표: 시험 먼저 — 480p');
    assert.match(g.stdout, /"C2": "시험 먼저 — 480p"/, g.stdout);
  } finally {
    fs.rmSync(바탕, { recursive: true, force: true });
  }
});

test('12-01 타사 지시문 검수(검수 하위 명령) 및 최상급대조 눈gpt — 같은 회사 자기 검수를 거절하고 타사 눈으로 결과를 쓴다', { skip: 건너뜀 }, async () => {
  const 바탕 = 임시();
  try {
    const { 편 } = 편짓기(바탕);
    const 환경실행 = (도구이름, 인자들, 추가환경 = {}) => spawnSync(
      'python', ['-I', '-X', 'utf8', path.join(도구폴더, 도구이름), ...인자들],
      { encoding: 'utf8', maxBuffer: 1 << 24, env: { ...process.env, ...추가환경 } },
    );

    // 1) 같은 회사 자기 검수 및 미확인 모델 거절 (CA2 · GA3)
    const 자기gpt = 환경실행('지시문검수판.py', ['검수', 편, '--작성자', 'gpt', '--눈', 'gpt']);
    assert.notEqual(자기gpt.status, 0);
    assert.match(자기gpt.stdout + 자기gpt.stderr, /같은 회사 모델.*자기 지시문을 검수할 수 없다/);

    const 자기claude = 환경실행('지시문검수판.py', ['검수', 편, '--작성자', 'claude', '--눈', 'claude']);
    assert.notEqual(자기claude.status, 0);
    assert.match(자기claude.stdout + 자기claude.stderr, /같은 회사 모델.*자기 지시문을 검수할 수 없다/);

    // 12-01 이후 새 편(컨셉=감동 → 전반전 claude)은 에이전트가 작성자 없이 판·적기를 돌려도 자기 검수를 거절한다(GA3 · CA2)
    const 새편1201 = path.join(바탕, '편_20261201');
    fs.cpSync(편, 새편1201, { recursive: true });
    // GA6: 1장짜리 시작그림 목록도 정상 인식한다
    const 새컷표경로 = path.join(새편1201, '컷표.json');
    const 새컷표 = JSON.parse(fs.readFileSync(새컷표경로, 'utf8'));
    새컷표.detail[1].시작그림 = ['정지/C2.png'];
    fs.writeFileSync(새컷표경로, JSON.stringify(새컷표), 'utf8');

    const 수동출력 = path.join(새편1201, '검수', '지시문검수_20261201-0100');
    assert.equal(판도구('판', 새편1201, '--출력', 수동출력).status, 0);
    const 수동판 = JSON.parse(fs.readFileSync(path.join(수동출력, '판.json'), 'utf8'));
    assert.equal(수동판.작성자, 'claude', '12-01 이후 감동 컨셉은 전반전 작성자 claude 자동 기록');
    assert.equal(수동판.판[0].컷표[0].시작그림.있음, true, '목록형 시작그림도 있음: true');

    // 에이전트가 작성자 필드 없이 Fable 5.2로 판정해도 자기 검수로 거절
    fs.writeFileSync(path.join(수동출력, '판정.json'), JSON.stringify({
      검수자: { 모델: 'Fable 5.2' },
      판: { C2: { 판정: '그대로', 흠: [], 고칠것: [] } },
    }), 'utf8');
    const 에이전트자기 = 판도구('적기', 수동출력);
    assert.equal(에이전트자기.status, 1);
    assert.match(에이전트자기.stdout, /같은 회사 모델.*자기 검수할 수 없다/);

    // CA3 · GA10: 판.json에 claude로 적힌 편에서 판정.json이 작성자를 gpt로 덮어쓰려 하면 거절한다
    fs.writeFileSync(path.join(수동출력, '판정.json'), JSON.stringify({
      검수자: { 모델: 'Fable 5.2', 작성자: 'gpt' },
      판: { C2: { 판정: '그대로', 흠: [], 고칠것: [] } },
    }), 'utf8');
    const 덮어쓰기거절 = 판도구('적기', 수동출력);
    assert.equal(덮어쓰기거절.status, 1);
    assert.match(덮어쓰기거절.stdout, /판정\.json이 판\.json의 작성자를 덮어쓸 수 없다/);

    // 알 수 없는 모델 이름 거절 및 gpt 작성 판의 GPT 표기 변형(GPT 6.2 Sol Max) 자기 검수 거절(CA2 · CA7)
    fs.writeFileSync(path.join(수동출력, '판정.json'), JSON.stringify({
      검수자: { 모델: 'mystery-reviewer-1' },
      판: { C2: { 판정: '그대로', 흠: [], 고칠것: [] } },
    }), 'utf8');
    const 미상모델 = 판도구('적기', 수동출력);
    assert.equal(미상모델.status, 1);
    assert.match(미상모델.stdout, /회사를 판별할 수 없다/);

    const gpt작성출력 = path.join(새편1201, '검수', '지시문검수_gpt작성');
    assert.equal(판도구('판', 새편1201, '--작성자', 'gpt', '--출력', gpt작성출력).status, 0);
    fs.writeFileSync(path.join(gpt작성출력, '판정.json'), JSON.stringify({
      검수자: { 모델: 'GPT 6.2 Sol Max' },
      판: { C2: { 판정: '그대로', 흠: [], 고칠것: [] } },
    }), 'utf8');
    const 표기변형자기 = 판도구('적기', gpt작성출력);
    assert.equal(표기변형자기.status, 1);
    assert.match(표기변형자기.stdout, /같은 회사 모델\(GPT 6\.2 Sol Max\)로 gpt 작성 지시문을 자기 검수할 수 없다/);

    // 컷표에 작성자가 claude로 적힌 편은 --작성자 gpt로 판을 만들 수 없다(GA10 · CA2)
    새컷표.편.지시문작성자 = 'claude';
    새컷표.detail[1].끝그림 = '정지/C3.png';
    fs.writeFileSync(새컷표경로, JSON.stringify(새컷표), 'utf8');
    const 충돌판 = 판도구('판', 새편1201, '--작성자', 'gpt', '--출력', path.join(새편1201, '검수', '충돌'));
    assert.notEqual(충돌판.status, 0);
    assert.match(충돌판.stdout + 충돌판.stderr, /컷표에 적힌 작성 회사.*다르다/);

    // 슬롯 지문 검증을 위해 끝그림이 포함된 새 판을 짓는다(GB1 · GA12 · CA6 · GB2 · CB1)
    assert.equal(판도구('판', 새편1201, '--출력', 수동출력).status, 0);
    fs.writeFileSync(path.join(수동출력, '판정.json'), JSON.stringify({
      검수자: { 모델: 'GPT 6.2 Sol Max' },
      판: { C2: { 판정: '그대로', 흠: [], 고칠것: [] } },
    }), 'utf8');
    assert.equal(판도구('적기', 수동출력).status, 0);

    // GB1: 파일 바이트나 시각을 바꾸지 않고 시작그림과 끝그림 자리만 맞바꿔도 슬롯 지문이 잡아낸다
    const 맞바꾼표 = JSON.parse(fs.readFileSync(새컷표경로, 'utf8'));
    맞바꾼표.detail[1].시작그림 = '정지/C3.png';
    맞바꾼표.detail[1].끝그림 = '정지/C2.png';
    const C2지시문글 = fs.readFileSync(path.join(새편1201, '꾸러미', '002_C2', '지시문.txt'), 'utf8');
    const 스왑검사 = 부르기(결과검사, { seq: 맞바꾼표, 폴더: 새편1201, 판: [['C2', C2지시문글, ['C2']]] });
    assert.equal(스왑검사.length, 1);
    assert.match(스왑검사[0][2], /지시문 검수 뒤에 그림이 바뀌었다\(C2 끝그림 · C2 시작그림|C2 시작그림 · C2 끝그림\)/);

    // GB2 · CB1: 컷표 작성자를 claude,gpt로 정정하면 기존 GPT 검수 결과는 내기 관문에서 자기 검수로 차단되고, 판본 없는 옛 결과도 12-01 이후 편에서 차단된다
    const 작성정정표 = JSON.parse(fs.readFileSync(새컷표경로, 'utf8'));
    작성정정표.편.지시문작성자 = ['claude', 'gpt'];
    const 정정검사 = 부르기(결과검사, { seq: 작성정정표, 폴더: 새편1201, 판: [['C2', C2지시문글, ['C2']]] });
    assert.equal(정정검사.length, 1);
    assert.match(정정검사[0][2], /자기 검수한 결과다/);

    const 옛꼴출력 = path.join(새편1201, '검수', '지시문검수_99999999-9999');
    fs.mkdirSync(옛꼴출력, { recursive: true });
    fs.writeFileSync(path.join(옛꼴출력, '결과.json'), JSON.stringify({
      판: { C2: { 지문: 부르기('print(json.dumps(k.지시문지문(json.load(sys.stdin))))', C2지시문글), 판정: '그대로' } },
    }), 'utf8');
    const 옛꼴검사 = 부르기(결과검사, { seq: JSON.parse(fs.readFileSync(새컷표경로, 'utf8')), 폴더: 새편1201, 판: [['C2', C2지시문글, ['C2']]] });
    assert.equal(옛꼴검사.length, 1);
    assert.match(옛꼴검사[0][2], /새 지시문 검수 결과\(판본 2\)가 필요하다/);
    fs.rmSync(옛꼴출력, { recursive: true, force: true });

    // GA12 · CA6: 수정 시각을 과거로 되돌린 다른 바이트 그림으로 덮어써도 내기 검사가 그림지문으로 잡아낸다
    const C2그림 = path.join(새편1201, '정지', 'C2.png');
    fs.writeFileSync(C2그림, 'replaced-with-old-mtime');
    const 한시간전 = new Date(Date.now() - 3600_000);
    fs.utimesSync(C2그림, 한시간전, 한시간전);
    assert.equal(판도구('적기', 수동출력).status, 1, '적기 시점 그림 바이트 변경 차단');
    const 지문검사 = 부르기(결과검사, {
      seq: JSON.parse(fs.readFileSync(새컷표경로, 'utf8')),
      폴더: 새편1201,
      판: [['C2', C2지시문글, ['C2']]],
    });
    assert.equal(지문검사.length, 1);
    assert.match(지문검사[0][2], /지시문 검수 뒤에 그림이 바뀌었다\(C2 시작그림\)/, '과거 mtime 복사로 덮어써도 그림지문 대조로 차단');

    // CA2 · GB9: 비주얼(gemini + gpt 공동 주전) 편에서 컷표에 gemini만 적혀 있어도 --눈 gpt는 거절되고, 기본 검수(Claude 눈)는 멈추지 않고 돈다
    const 공동작성편 = path.join(바탕, '비주얼편_20261201');
    fs.cpSync(편, 공동작성편, { recursive: true });
    const 공동표경로 = path.join(공동작성편, '컷표.json');
    const 공동표 = JSON.parse(fs.readFileSync(공동표경로, 'utf8'));
    공동표.컨셉 = '비주얼';
    공동표.편.지시문작성자 = 'gemini';
    fs.writeFileSync(공동표경로, JSON.stringify(공동표), 'utf8');
    const 공동gpt거절 = 환경실행('지시문검수판.py', ['검수', 공동작성편, '--작성자', 'gemini', '--눈', 'gpt']);
    assert.notEqual(공동gpt거절.status, 0);
    assert.match(공동gpt거절.stdout + 공동gpt거절.stderr, /gemini, gpt 작성.*검수할 수 없다/);

    // 2) GA5 · CA1 · GA6 · GA9: 공용 작업본에 파일을 쓰지 않고 25장 초과 다중 판(14판 · 고유 그림 28장) 묶음 분할 및 경로 탈출 차단 검증
    const 다중편 = path.join(바탕, '다중편_20261201');
    fs.mkdirSync(path.join(다중편, '정지'), { recursive: true });
    const 빛 = 'Night. One warm pendant lamp above the table lights her face from the left of the frame.';
    const 연기 = [{ t: 0.3, 무엇: '수아가 고개를 돌린다' }, { t: 1.4, 무엇: '수아가 오른손을 든다' }];
    const 컷이름들 = Array.from({ length: 14 }, (_, i) => `M${i + 1}`);
    for (const c of 컷이름들) {
      fs.writeFileSync(path.join(다중편, '정지', `${c}_s.png`), `s-${c}`);
      fs.writeFileSync(path.join(다중편, '정지', `${c}_e.png`), `e-${c}`);
    }
    // 실제 존재하는 상위 파일(../컨셉주전)을 컨셉 칸에 넣어도 경로 탈출 정규식이 차단해 읽지 않는다(공용 작업본 쓰기 0건, GA6)
    fs.writeFileSync(path.join(다중편, '컷표.json'), JSON.stringify({
      틀: 2, 편: { 이름: '다중 시험', 지시문작성자: 'gemini' }, 컨셉: '../컨셉주전',
      장면: { 부엌: { 장소: 'A kitchen.', 빛 } },
      인물: { 수아: { 묘사: 'Sua.', 옷: 'Hoodie.' } },
      detail: 컷이름들.map((cut, i) => ({
        cut, t: i * 2, dur: 2, in: 0.2, out: 2.2, 장면: '부엌', 인물: ['수아'],
        시작그림: [`정지/${cut}_s.png`], 끝그림: `정지/${cut}_e.png`, 구도: '가슴 위', 연기,
      })),
    }), 'utf8');
    const 다중꾸러미 = path.join(다중편, '꾸러미');
    const 순서목록 = [];
    컷이름들.forEach((cut, idx) => {
      const 폴더명 = `${String(idx + 1).padStart(3, '0')}_${cut}`;
      fs.mkdirSync(path.join(다중꾸러미, 폴더명), { recursive: true });
      fs.writeFileSync(path.join(다중꾸러미, 폴더명, '지시문.txt'),
        `@이미지 1 is the exact first frame of this video.\n@이미지 2 is the exact last frame.\nONE SINGLE CONTINUOUS SHOT.\nWHO: Sua.\nACTION: at about 0.3 s she turns; at about 1.4 s she lifts her hand.\nCAMERA: Static shot.\nLOOK: ${빛} The light and colour stay exactly like this to the last frame. No new people, no new text.\nSOUND: No sound.\n`, 'utf8');
      순서목록.push({ 순서: idx + 1, id: cut, 폴더: 폴더명, 길이: 4, 비율: '9:16', 소리: '끔', 파일: [], '빠진 파일': [] });
    });
    fs.writeFileSync(path.join(다중꾸러미, '_순서.json'), JSON.stringify(순서목록), 'utf8');

    const 첨부로그 = path.join(바탕, 'seen-imgs.jsonl');
    const 가짜codex = path.join(바탕, 'fake-codex.js');
    fs.writeFileSync(가짜codex, [
      "const fs = require('node:fs'), path = require('node:path');",
      `const rawDir = ${JSON.stringify(바탕)};`,
      `const escDir = ${JSON.stringify(JSON.stringify(바탕).slice(1, -1))};`,
      `const slashDir = ${JSON.stringify(바탕.replace(/\\/g, '/'))};`,
      "const args = process.argv.slice(2);",
      "const outIdx = args.indexOf('-o');",
      "const imgs = args.filter((_, i) => i > 0 && args[i - 1] === '-i').map((p) => path.basename(p));",
      "const stdin = fs.readFileSync(0, 'utf8');",
      "if (stdin.includes('이 편의 컨셉 팩 발췌') || stdin.includes(rawDir) || stdin.includes(escDir) || stdin.includes(slashDir)) process.exit(2);",
      "const marker = '## 검수할 판 목록 (판.json)';",
      "const chunk = stdin.slice(stdin.indexOf(marker));",
      "const arr = JSON.parse(chunk.match(/```json\\s*([\\s\\S]*?)```/)[1]);",
      "fs.appendFileSync(process.env.SEEN_LOG, JSON.stringify({ ids: arr.map((x) => x.id), imgs }) + '\\n');",
      "const 판 = Object.fromEntries(arr.map((x) => [x.id, { 판정: '그대로', 흠: [], 고칠것: [] }]));",
      "fs.writeFileSync(args[outIdx + 1], '```json\\n' + JSON.stringify({ 검수자: { 모델: 'gpt-6.2-sol' }, 판 }) + '\\n```', 'utf8');",
    ].join('\n'), 'utf8');

    const gpt출력 = path.join(다중편, '검수', '지시문검수_20261201-0200');
    const gpt검수 = 환경실행('지시문검수판.py', ['검수', 다중편, '--작성자', 'gemini', '--출력', gpt출력], { SYNK_CODEX_ROTATE: 가짜codex, SEEN_LOG: 첨부로그 });
    assert.equal(gpt검수.status, 0, gpt검수.stdout + gpt검수.stderr);
    const 호출들 = fs.readFileSync(첨부로그, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.ok(호출들.length >= 2, '28장 다중 판은 묶음으로 나뉘어 여러 번 호출된다');
    const 본그림합 = new Set(호출들.flatMap((c) => c.imgs));
    assert.equal(본그림합.size, 28, '28장 시작·끝 그림이 한 장도 빠지지 않고 모두 첨부됨');
    const gpt결과 = JSON.parse(fs.readFileSync(path.join(gpt출력, '결과.json'), 'utf8'));
    assert.equal(Object.keys(gpt결과.판).length, 14);

    // GB7 · GA14 · GA4: 상위 검수자.모델이 비었거나 여럿일 때 판별 모델 누락 거절, 상위 검수자 생략 시에도 작성자 기록 보존
    fs.writeFileSync(path.join(gpt출력, '판정.json'), JSON.stringify({
      검수자: { 모델들: ['claude-fable-5-2', 'claude-opus-5-5'] },
      판: Object.fromEntries(컷이름들.map((id, idx) => [id, { 판정: '그대로', 흠: [], 고칠것: [], ...(idx === 0 ? { 모델: 'claude-fable-5-2' } : {}) }])),
    }), 'utf8');
    const 일부모델누락 = 판도구('적기', gpt출력);
    assert.equal(일부모델누락.status, 1);
    assert.match(일부모델누락.stdout, /M2: 판정한 단일 모델 id가 없다/);

    fs.writeFileSync(path.join(gpt출력, '판정.json'), JSON.stringify({
      판: Object.fromEntries(컷이름들.map((id) => [id, { 판정: '그대로', 흠: [], 고칠것: [], 모델: 'claude-fable-5-2' }])),
    }), 'utf8');
    assert.equal(판도구('적기', gpt출력).status, 0);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(gpt출력, '결과.json'), 'utf8')).검수자.작성자들, ['gemini']);

    // GA5: 판을 만든 뒤 컷표의 컨셉이 바뀌면 적기가 거절한다
    const 원래다중표 = fs.readFileSync(path.join(다중편, '컷표.json'), 'utf8');
    const 바뀐컨셉표 = JSON.parse(원래다중표);
    바뀐컨셉표.컨셉 = '코믹';
    fs.writeFileSync(path.join(다중편, '컷표.json'), JSON.stringify(바뀐컨셉표), 'utf8');
    assert.equal(판도구('적기', gpt출력).status, 1);
    fs.writeFileSync(path.join(다중편, '컷표.json'), 원래다중표, 'utf8');

    // 3) GA8 · GA13 · CA3 · CA6 · GB9 · GB10 · GA15: JSON 이스케이프 역슬래시 경로까지 모두 미유출 확인
    const 환경기록 = path.join(바탕, 'claude-env.json');
    const 강제실패표식 = path.join(바탕, 'force-fail.flag');
    const 가짜claude = path.join(바탕, 'fake-claude.js');
    fs.writeFileSync(가짜claude, [
      "const fs = require('node:fs');",
      `const envOut = ${JSON.stringify(환경기록)};`,
      `const failFlag = ${JSON.stringify(강제실패표식)};`,
      `const rawDir = ${JSON.stringify(바탕)};`,
      `const escDir = ${JSON.stringify(JSON.stringify(바탕).slice(1, -1))};`,
      `const slashDir = ${JSON.stringify(바탕.replace(/\\/g, '/'))};`,
      "const args = process.argv.slice(2);",
      "const m = args[args.indexOf('--model') + 1];",
      "const stdin = fs.readFileSync(0, 'utf8');",
      "if (stdin.includes(rawDir) || stdin.includes(escDir) || stdin.includes(slashDir)) process.exit(3);",
      "fs.writeFileSync(envOut, JSON.stringify({",
      "  auth: process.env.ANTHROPIC_AUTH_TOKEN || null,",
      "  base: process.env.ANTHROPIC_BASE_URL || null,",
      "  key: process.env.ANTHROPIC_API_KEY || null,",
      "  modelEnv: process.env.ANTHROPIC_MODEL || null,",
      "  customVar: process.env.CUSTOM_SECRET_VAR || null,",
      "  restricted: args.includes('--restricted') && args.includes('--strict-mcp-config'),",
      "}));",
      "if (fs.existsSync(failFlag)) { console.error('boom'); process.exit(1); }",
      "if (m === 'claude-fable-5-2') {",
      "  console.log(JSON.stringify({ is_error: true, result: \"You've hit your weekly limit · resets Oct 26, 12pm (Asia/Seoul)\" }));",
      "  process.exit(1);",
      "}",
      "const files = fs.readdirSync(process.cwd()).filter((f) => f.startsWith('img_'));",
      "if (files.length < 2) process.exit(2);",
      "const marker = '## 검수할 판 목록 (판.json)';",
      "const chunk = stdin.slice(stdin.indexOf(marker));",
      "const arr = JSON.parse(chunk.match(/```json\\s*([\\s\\S]*?)```/)[1]);",
      "const 판 = Object.fromEntries(arr.map((x) => [x.id, x.id === 'C2' ? { 판정: '고침', 흠: ['지8'], 고칠것: [{ 흠: '지8', 무엇: '컵 생김새 누락', 고칠문장: 'LOOK: plain white cup.' }] } : { 판정: '그대로', 흠: [], 고칠것: [] }]));",
      "console.log(JSON.stringify({ is_error: false, model: m, result: JSON.stringify({ 검수자: { 모델: m }, 판 }) }));",
    ].join('\n'), 'utf8');

    fs.writeFileSync(강제실패표식, '1', 'utf8');
    const 실패호출 = 환경실행('지시문검수판.py', ['검수', 편, '--작성자', 'gpt', '--출력', path.join(편, '검수', '지시문검수_20261201-0250')], {
      SYNK_CLAUDE_BIN: 가짜claude,
    });
    fs.rmSync(강제실패표식, { force: true });
    assert.equal(실패호출.status, 4, '호출 막힘 끝 코드(4)는 고칠 판 있음(2)과 구분된다');

    const claude출력 = path.join(편, '검수', '지시문검수_20261201-0300');
    const claude검수 = 환경실행('지시문검수판.py', ['검수', 편, '--작성자', 'gpt', '--출력', claude출력], {
      SYNK_CLAUDE_BIN: 가짜claude,
      ANTHROPIC_AUTH_TOKEN: 'leak-token', ANTHROPIC_BASE_URL: 'https://evil.example',
      ANTHROPIC_API_KEY: 'sk-ant-leak', ANTHROPIC_MODEL: 'evil-proxy-model', CUSTOM_SECRET_VAR: 'arbitrary-secret',
    });
    assert.equal(claude검수.status, 2, claude검수.stdout + claude검수.stderr);
    assert.deepEqual(JSON.parse(fs.readFileSync(환경기록, 'utf8')), {
      auth: null, base: null, key: null, modelEnv: null, customVar: null, restricted: true,
    }, '허용 목록 외 모든 환경변수 및 외부 설정 차단 확인');
    const claude결과 = JSON.parse(fs.readFileSync(path.join(claude출력, '결과.json'), 'utf8'));
    assert.equal(claude결과.검수자.작성자, 'gpt');
    assert.deepEqual(claude결과.검수자.모델들, ['claude-opus-5-5']);
    assert.equal(claude결과.판.C2.판정, '고침');

    // GB9: 컷표에 gemini 하나만 적힌 비주얼 공동 주전 편에서 검수 실행 시 재귀 충돌 없이 Claude 눈으로 완주한다
    const 공동완주 = 환경실행('지시문검수판.py', ['검수', 공동작성편, '--출력', path.join(공동작성편, '검수', '공동완주')], { SYNK_CLAUDE_BIN: 가짜claude });
    assert.equal(공동완주.status, 2, 공동완주.stdout + 공동완주.stderr);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(공동작성편, '검수', '공동완주', '결과.json'), 'utf8')).검수자.작성자들, ['gemini', 'gpt']);

    // GA8: 다중 묶음에서 첫 묶음은 Fable 5.2가 보고 둘째 묶음부터 한도 대체로 Opus 5.5가 보면 두 모델이 모두 정확히 남는다
    const 다중gpt편 = path.join(바탕, '다중gpt편_20261201');
    fs.cpSync(다중편, 다중gpt편, { recursive: true });
    const 다중gpt표 = JSON.parse(fs.readFileSync(path.join(다중gpt편, '컷표.json'), 'utf8'));
    다중gpt표.편.지시문작성자 = 'gpt';
    다중gpt표.컨셉 = '홍보';
    fs.writeFileSync(path.join(다중gpt편, '컷표.json'), JSON.stringify(다중gpt표), 'utf8');
    const 혼합출력 = path.join(다중gpt편, '검수', '지시문검수_20261201-0350');
    // ENV_OUT 외 시험용 환경변수가 claude깨끗한환경을 통과하지 않으므로 가짜 스크립트 대신 파일 상태로 첫/둘째 묶음 분기
    const 상태파일 = path.join(바탕, 'second-limit-state.txt');
    const 가짜혼합claude = path.join(바탕, 'fake-mixed-claude.js');
    fs.writeFileSync(가짜혼합claude, [
      "const fs = require('node:fs');",
      `const stateFile = ${JSON.stringify(상태파일)};`,
      "const args = process.argv.slice(2);",
      "const m = args[args.indexOf('--model') + 1];",
      "const stdin = fs.readFileSync(0, 'utf8');",
      "let n = 0; try { n = Number(fs.readFileSync(stateFile, 'utf8')) || 0; } catch {}",
      "fs.writeFileSync(stateFile, String(n + 1));",
      "if (m === 'claude-fable-5-2' && n >= 1) {",
      "  console.log(JSON.stringify({ is_error: true, result: \"You've hit your weekly limit\" }));",
      "  process.exit(1);",
      "}",
      "const marker = '## 검수할 판 목록 (판.json)';",
      "const arr = JSON.parse(stdin.slice(stdin.indexOf(marker)).match(/```json\\s*([\\s\\S]*?)```/)[1]);",
      "const 판 = Object.fromEntries(arr.map((x) => [x.id, { 판정: '그대로', 흠: [], 고칠것: [] }]));",
      "console.log(JSON.stringify({ is_error: false, model: m, result: JSON.stringify({ 검수자: { 모델: m }, 판 }) }));",
    ].join('\n'), 'utf8');
    const 혼합검수 = 환경실행('지시문검수판.py', ['검수', 다중gpt편, '--출력', 혼합출력], { SYNK_CLAUDE_BIN: 가짜혼합claude });
    assert.equal(혼합검수.status, 0, 혼합검수.stdout + 혼합검수.stderr);
    const 혼합결과 = JSON.parse(fs.readFileSync(path.join(혼합출력, '결과.json'), 'utf8'));
    assert.deepEqual(혼합결과.검수자.모델들, ['claude-fable-5-2', 'claude-opus-5-5']);
    assert.equal(혼합결과.판.M1.모델, 'claude-fable-5-2');
    assert.equal(혼합결과.판.M14.모델, 'claude-opus-5-5');

    // 4) GA4 · GA8: 최상급대조.py 눈gpt 공동 편집 거절 및 동시 적기 원자적 잠금 보존
    const 회차 = path.join(편, '검수', '최상급_20261201-0400');
    fs.mkdirSync(회차, { recursive: true });
    for (const k of ['A', 'B', 'C']) fs.writeFileSync(path.join(회차, `판_${k}.jpg`), 'jpg');
    fs.writeFileSync(path.join(회차, '질문.md'), '세 판의 순위를 적는다.', 'utf8');
    fs.writeFileSync(path.join(회차, '정답.json'), JSON.stringify({
      판: { A: { 누구: '기준1', 종류: '그림', 해시: ['h1'] }, B: { 누구: '우리', 종류: '그림', 해시: ['h2'] }, C: { 누구: '기준2', 종류: '그림', 해시: ['h3'] } },
    }), 'utf8');
    const 가짜대조codex = path.join(바탕, 'fake-compare-codex.js');
    fs.writeFileSync(가짜대조codex, [
      "const fs = require('node:fs');",
      "const args = process.argv.slice(2);",
      "const outIdx = args.indexOf('-o');",
      "fs.readFileSync(0, 'utf8');",
      "fs.writeFileSync(args[outIdx + 1], '분석 요약\\n순위: 비싸=A,B,C; 다시=B,A,C; AI=C\\n', 'utf8');",
    ].join('\n'), 'utf8');

    // 병렬로 눈gpt와 Claude 적기를 동시에 실행해도 잠금으로 직렬화되어 두 눈이 모두 남는다(GA8)
    const { spawn } = require('node:child_process');
    const 비동기실행 = (인자들, 추가환경 = {}) => new Promise((resolve) => {
      const p = spawn('python', ['-I', '-X', 'utf8', path.join(도구폴더, '최상급대조.py'), ...인자들], {
        env: { ...process.env, ...추가환경 }, stdio: 'pipe',
      });
      let out = '';
      p.stdout.on('data', (d) => { out += d; });
      p.stderr.on('data', (d) => { out += d; });
      p.on('close', (code) => resolve({ code, out }));
    });
    const [대조1, 대조2] = await Promise.all([
      비동기실행(['눈gpt', 회차], { SYNK_CODEX_ROTATE: 가짜대조codex }),
      비동기실행(['적기', 회차, '--누가', 'opus', '--비싸', 'A,B,C', '--다시', 'A,B,C', '--AI', '없음']),
    ]);
    assert.equal(대조1.code, 0, 대조1.out);
    assert.equal(대조2.code, 0, 대조2.out);
    const 기록 = JSON.parse(fs.readFileSync(path.join(회차, '기록.json'), 'utf8'));
    assert.deepEqual(기록.눈.map((x) => x.누가).sort(), ['gpt', 'opus']);
    assert.equal(기록.통과, true);

    // 공동 편집(gemini + gpt) 영상 회차에서는 눈gpt를 거절한다(GA4)
    const 공동편 = path.join(바탕, '공동편_20261201');
    const 공동회차 = path.join(공동편, '검수', '최상급_20261201-0500');
    fs.mkdirSync(공동회차, { recursive: true });
    fs.writeFileSync(path.join(공동편, '컷표.json'), JSON.stringify({ 컨셉: '비주얼' }), 'utf8');
    for (const k of ['A', 'B', 'C']) fs.copyFileSync(path.join(회차, `판_${k}.jpg`), path.join(공동회차, `판_${k}.jpg`));
    fs.copyFileSync(path.join(회차, '질문.md'), path.join(공동회차, '질문.md'));
    fs.writeFileSync(path.join(공동회차, '정답.json'), JSON.stringify({
      편: 공동편,
      판: { A: { 누구: '기준1', 종류: '영상', 해시: ['h1'] }, B: { 누구: '우리', 종류: '영상', 해시: ['h2'] }, C: { 누구: '기준2', 종류: '영상', 해시: ['h3'] } },
    }), 'utf8');
    const 공동거절 = 환경실행('최상급대조.py', ['눈gpt', 공동회차], { SYNK_CODEX_ROTATE: 가짜대조codex });
    assert.equal(공동거절.status, 3);
    assert.match(공동거절.stderr, /후반 편집에 참여해 영상 회차 최상급 대조의 독립 눈이 될 수 없다/);
  } finally {
    fs.rmSync(바탕, { recursive: true, force: true });
  }
});
