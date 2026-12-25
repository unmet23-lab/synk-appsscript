'use strict';

// 자기 검수 차단(tools/lib/자기검수차단.js). 편집, 대본, 카피에 참여한 모델은 그 영상을 판정하는 눈이 되지 못한다.
// 같은 규칙이 tools/최상급대조.py에도 있어 tests/fixtures/영상모델판정.json 한 벌로 둘을 함께 잰다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 관문 = require('../tools/lib/자기검수차단.js');

const 때 = (ms) => new Date(Date.now() + ms).toISOString();
function 판(t) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '자기검수-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  return (name, prep = {}, 컷표 = null) => {
    const dir = path.join(뿌리, name);
    fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
    if (컷표) fs.writeFileSync(path.join(dir, '컷표.json'), JSON.stringify(컷표), 'utf8');
    return { name, dir, prep };
  };
}
const 쓰기 = (b, 파일, body) => fs.writeFileSync(path.join(b.dir, '게시', 파일), JSON.stringify(body));

test('2026-12-07 네온·카본 모델 분리: 공통 시험표가 JS 쪽에서 모두 일치한다', (t) => {
  const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', '영상모델판정.json'), 'utf8'));
  assert.ok(fixture.케이스.length >= 25);
  const 편 = 판(t);
  for (let i = 0; i < fixture.케이스.length; i++) {
    const c = fixture.케이스[i];
    const b = 편(c.날짜 ? `모델표_${i}_${c.날짜}` : `모델표_${i}_무날짜`, c.준비 || {});
    if (c.준비 && Object.keys(c.준비).length) 쓰기(b, '준비.json', c.준비);
    if (c.컷표 && Object.keys(c.컷표).length) fs.writeFileSync(path.join(b.dir, '컷표.json'), JSON.stringify(c.컷표), 'utf8');
    const 모델들 = [...관문.편집참여모델들(b)].sort();
    assert.deepEqual(모델들, [...c.기대모델].sort(), `[JS 모델] ${c.이름}`);
    assert.equal(관문.카본편집인가(b), c.카본차단, `[JS 카본차단] ${c.이름}`);
    if (c.미확인컷) {
      assert.equal(관문.편집참여확인(b).미확인컷, true, `[JS 미확인컷] ${c.이름}`);
    } else {
      assert.equal(관문.편집참여확인(b).미확인컷 && 관문.편집참여확인(b).엄격대상, false, `[JS 미확인차단아님] ${c.이름}`);
      assert.equal(관문.눈차단됨('아르곤', 관문.편집참여모델들(b)), c.카본차단, `[JS 아르곤] ${c.이름}`);
      assert.equal(관문.눈차단됨('네온', 관문.편집참여모델들(b)), c.네온차단, `[JS 네온] ${c.이름}`);
      assert.equal(관문.눈차단됨('gpt', 관문.편집참여모델들(b)), c.GPT차단, `[JS GPT] ${c.이름}`);
      assert.equal(관문.눈차단됨('opus', 관문.편집참여모델들(b)), c.클로드차단, `[JS 클로드] ${c.이름}`);
    }
  }
  // 조사 붙여쓰기 '네온과 제미나이'·'제미나이와 네온' · 영문 'Neon and Gemini' · 화살표 '네온 → 제미나이' 모두 카본 차단(GB4 · CB2)
  for (const 표기 of ['네온과 제미나이', '제미나이와 네온', 'Neon and Gemini', '네온 → 제미나이', '네온 그리고 제미나이', '네온 - 제미나이 공동']) {
    assert.equal(관문.카본편집인가(편(`연결_${표기.length}_20261207`, { 편집주전: 표기 })), true, 표기);
  }
  // 한글 GPT 모델명 '아스트라' · '지피티'도 GPT 자기 검수 차단(B1 · GB3)
  assert.equal(관문.눈차단됨('gpt', 관문.문자열모델들('카본 + 아스트라')), true);
  assert.equal(관문.눈차단됨('gpt', 관문.문자열모델들('지피티')), true);
  // 네온이 혼자 편집한 편은 카본이 볼 수 있고, 누가 편집했는지 모르는 컷이 남으면 카본에게 묻지 않는다
  assert.equal(관문.카본편집인가(편('네온단독_20261207', { 편집주전: 'gemini-4-neon' }, { 컨셉: '코믹', 편: { 편집주전: '네온' } })), false);
  assert.equal(관문.카본편집인가(편('부분미기재_20261207', {}, { 편: {}, 컷: [{ 번호: 'C1', 편집주전: '네온' }, { 번호: 'C2' }] })), true);
  const 미확인 = (이름, prep, 컷표) => 관문.편집참여확인(편(이름, prep, 컷표)).미확인컷;
  const 네온컷 = { 편: {}, 컷: [{ 번호: 'C1', 편집주전: '네온' }] };
  assert.equal(미확인('대본만카본_20261207', { 대본작성자: '카본' }), true, '편집주전과 컨셉 없이 대본작성자만 있다');
  assert.equal(미확인('공동미정_20261207', { 편집주전: '네온' }, { 편: {}, 컷: [{ 번호: 'C1', 편집주전: ['네온', '미정'] }] }), true, '공동 편집자에 미정이 섞였다');
  assert.equal(미확인('쉼표미정_20261207', { 편집주전: '네온' }, { 편: {}, 컷: [{ 번호: 'C1', 편집주전: '네온, 미정' }] }), true, '쉼표로 나열한 공동 편집자도 같다');
  assert.equal(미확인('추론만_20261207', { 편집주전: 'high / max' }, 네온컷), true, '모델 이름 없이 추론 수준만 적었다');
  assert.equal(미확인('완전빈신규_20261207', {}), true, '아무것도 적지 않은 새 편이다');
  assert.equal(미확인('빈배열컷네온_20261207', { 편집주전: [] }, 네온컷), false, '빈 배열은 적지 않은 것이라 컷의 네온을 따른다');
  assert.equal(미확인('추론표기_20261207', { 편집주전: 'GPT 6.2 Sol · max' }), false, '모델 이름 뒤의 추론 수준은 편집자가 아니다');
  assert.equal(미확인('괄호쉼표_20261207', { 편집주전: '네온 (본 계정, CLI)' }), false, '괄호 안 쉼표는 공동 편집자를 가르지 않는다');
  assert.equal(미확인('표식문자_20261207', { 편집주전: '네온 (\uE0000\uE001, \uE00099\uE001)' }), false, '사설 영역 글자가 있어도 끝없이 돌지 않는다');
  // 실행 도구 표기('Opus (Antigravity CLI)')는 claude 단일 모델, 명시 복합('Opus + Antigravity' · '카본 (Claude 창)')은 양쪽 차단(GD4 · Carbon C4)
  assert.equal(관문.눈차단됨('Opus (Antigravity CLI)', new Set(['claude'])), true);
  assert.equal(관문.눈차단됨('Opus (Antigravity CLI)', new Set(['gemini-carbon'])), false);
  assert.equal(관문.눈차단됨('Opus + Antigravity', new Set(['gemini-carbon'])), true);
  assert.equal(관문.눈차단됨('카본 (Claude 창)', new Set(['gemini-carbon'])), true);
});

test('2026-12-07 네온·카본 모델 분리: 공통 시험표가 Python 최상급대조와 완전히 일치한다', (t) => {
  const pyCmd = ['python', 'python3', 'py'].find((cmd) => spawnSync(cmd, ['--version'], { encoding: 'utf8' }).status === 0);
  if (!pyCmd) return t.skip('python 실행기 없음 — JS·Python 대조 생략');
  const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', '영상모델판정.json'), 'utf8'));
  const 편 = 판(t);
  for (let i = 0; i < fixture.케이스.length; i++) {
    const c = fixture.케이스[i];
    const b = 편(c.날짜 ? `모델표_py_${i}_${c.날짜}` : `모델표_py_${i}_무날짜`, c.준비 || {});
    if (c.준비 && Object.keys(c.준비).length) 쓰기(b, '준비.json', c.준비);
    if (c.컷표 && Object.keys(c.컷표).length) fs.writeFileSync(path.join(b.dir, '컷표.json'), JSON.stringify(c.컷표), 'utf8');
    const py = spawnSync(pyCmd, [
      '-X', 'utf8', '-c',
      'import importlib.util, json, sys; spec=importlib.util.spec_from_file_location("m", sys.argv[1]); mod=importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); p=mod.편집참여모델(sys.argv[2]); _, miss, strict = mod.편집참여확인(sys.argv[2]); print(json.dumps({"모델": sorted(p), "미확인": bool(miss and strict), "카본": mod.눈차단됨("카본", p), "네온": mod.눈차단됨("네온", p), "GPT": mod.눈차단됨("gpt", p), "클로드": mod.눈차단됨("opus", p)}))',
      path.join(__dirname, '..', 'tools', '최상급대조.py'),
      b.dir,
    ], { encoding: 'utf8' });
    assert.equal(py.status, 0, `[PY 실행] ${c.이름}: ${py.stderr}`);
    const out = JSON.parse(py.stdout.trim());
    assert.deepEqual(out.모델, [...c.기대모델].sort(), `[PY 모델] ${c.이름}`);
    if (c.미확인컷) {
      assert.equal(out.미확인, true, `[PY 미확인] ${c.이름}`);
    } else {
      assert.equal(out.미확인, false, `[PY 미확인아님] ${c.이름}`);
      assert.equal(out.카본, c.카본차단, `[PY 카본차단] ${c.이름}`);
      assert.equal(out.네온, c.네온차단, `[PY 네온차단] ${c.이름}`);
      assert.equal(out.GPT, c.GPT차단, `[PY GPT차단] ${c.이름}`);
      assert.equal(out.클로드, c.클로드차단, `[PY 클로드차단] ${c.이름}`);
    }
  }
});

test('여러 회사가 함께 편집한 편에서 JS와 Python이 같은 참여 회사를 낸다', (t) => {
  const pyCmd = ['python', 'python3', 'py'].find((cmd) => spawnSync(cmd, ['--version'], { encoding: 'utf8' }).status === 0);
  if (!pyCmd) return t.skip('python 실행기 없음 — JS·Python 대조 생략');
  const 편 = 판(t);
  const 사전공동 = 편('사전공동_20261201', {}, { 컨셉: '비주얼' });
  const 공동편집 = 편('공동편집_20261201', { 편집주전: 'gemini' }, { 컨셉: '비주얼', 편: { 편집주전: ['gemini', 'gpt'] } });
  const 세출처 = 편('세출처_20261201', { 편집주전: 'claude' }, { 컨셉: '비주얼', 편: { 편집주전: 'GPT와 제미나이' } });
  for (const b of [공동편집, 세출처]) 쓰기(b, '준비.json', b.prep);
  assert.deepEqual([...관문.편집참여회사들(공동편집)].sort(), ['gemini', 'gpt'], '준비.json의 값 하나가 컷표의 공동 편집을 가리지 않는다');
  assert.deepEqual([...관문.편집참여회사들(세출처)].sort(), ['claude', 'gemini', 'gpt']);
  for (const 대상 of [사전공동, 공동편집, 세출처]) {
    const r = spawnSync(pyCmd, ['-I', '-X', 'utf8', '-c',
      'import sys, json; sys.path.insert(0, sys.argv[1]); import 최상급대조 as c; print(json.dumps(sorted(c.편집참여회사(sys.argv[2]))))',
      path.join(__dirname, '..', 'tools'), 대상.dir], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout.trim()), [...관문.편집참여회사들(대상)].sort());
  }
});

test('2026-12-07 미학맹검 회귀(GC5/GC6/GC7/CC9): 다른 영상 해시 제외 금지 · 카본 정지 콘티 비이어받기 · 같은 컷 교체 차단 · opus받기 왕복', async (t) => {
  const 맹검 = require('../tools/미학맹검.js');
  const crypto = require('node:crypto');
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '미학맹검-회귀-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 편폴더 = path.join(뿌리, '편_20261207');
  fs.mkdirSync(path.join(편폴더, '게시'), { recursive: true });
  fs.writeFileSync(path.join(편폴더, '게시', '준비.json'), JSON.stringify({ 편집주전: '네온' }));
  const imgA = path.join(뿌리, 'cutA.png');
  const imgB = path.join(뿌리, 'cutB.png');
  fs.writeFileSync(imgA, Buffer.from('IMG_A_OLD_BYTES'));
  fs.writeFileSync(imgB, Buffer.from('IMG_B_BYTES'));
  const hashA = crypto.createHash('sha1').update(fs.readFileSync(imgA)).digest('hex');
  const hashB = crypto.createHash('sha1').update(fs.readFileSync(imgB)).digest('hex');
  const vid1 = path.join(뿌리, 'v1.mp4');
  const vid2 = path.join(뿌리, 'v2.mp4');
  fs.writeFileSync(vid1, Buffer.from('VIDEO_ONE_BYTES'));
  fs.writeFileSync(vid2, Buffer.from('VIDEO_TWO_BYTES'));
  const v1Hash = crypto.createHash('sha256').update(fs.readFileSync(vid1)).digest('hex');

  // GC6: 영상 없는 정지 콘티 카본 기록은 최종 영상 카본 맹검에서 이어받지 않는다
  fs.writeFileSync(path.join(편폴더, '게시', 관문.기록이름), JSON.stringify({
    판: 3, 만든때: 때(-60_000), 눈: '아르곤',
    화면: [{ 번호: '01', 컷: 'cutA', 지문: hashA }],
    낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }], 빠짐: [],
  }));
  const 작업뿌리 = path.join(뿌리, 'work');
  const stub = {
    작업뿌리,
    격자: () => null,
    영상정보: () => ({ 길이: 10 }),
    ffmpeg: (args) => { fs.writeFileSync(args[args.length - 1], Buffer.from('IMG_A_OLD_BYTES')); return { status: 0 }; },
    줄꺼짐: async () => null,
    아르곤부르기: async (작업들) => {
      for (const w of 작업들) fs.writeFileSync(w.답, JSON.stringify({ 낱장: w.번호들.map(n => ({ 번호: n, 판정: '그대로 냄', 점수: 8, 강점: '좋음', 약점: [] })), 쌍: [] }));
      return '';
    },
    검사불러오기: () => ({ 안올라가는지: () => ({ ok: true }) }),
  };
  let 부름수 = 0;
  const code6 = await 맹검.main(['--영상', vid1, '--순간', '1::첫', '--순간', '5::중간', '--순간', '9::끝', '--편', 편폴더, '--이름', 'gc6-run'], {
    ...stub,
    아르곤부르기: async (작업들) => { 부름수 = 작업들.length; return stub.아르곤부르기(작업들); },
  });
  assert.equal(code6, 0);
  assert.equal(부름수, 1, '정지 콘티 카본 기록은 최종 영상 카본 맹검에서 이어받지 않고 새로 보낸다(GC6)');

  // GC5: v1.mp4의 카본 기록으로는 해시가 다른 v2.mp4의 컷을 타사(opus) 대체 검수에서 제외하지 않는다
  fs.writeFileSync(path.join(편폴더, '게시', 관문.기록이름), JSON.stringify({
    판: 3, 만든때: 때(-30_000), 눈: '아르곤',
    영상: [{ 파일: 'v1.mp4', 이름: 'v1.mp4', 크기: 15, 해시: v1Hash }],
    화면: [{ 번호: '01', 컷: '순간@1.00', 지문: hashA }, { 번호: '02', 컷: '순간@5.00', 지문: hashA }, { 번호: '03', 컷: '순간@9.00', 지문: hashA }],
    낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }, { 번호: '02', 판정: '그대로 냄', 점수: 8 }, { 번호: '03', 판정: '그대로 냄', 점수: 8 }], 빠짐: [],
  }));
  const code5 = await 맹검.main(['--영상', vid2, '--순간', '1::첫', '--순간', '5::중간', '--순간', '9::끝', '--편', 편폴더, '--눈', 'opus', '--이름', 'gc5-opus'], stub);
  assert.equal(code5, 4);
  const gc5묶음 = JSON.parse(fs.readFileSync(path.join(작업뿌리, 'gc5-opus', '묶음.json'), 'utf8'));
  assert.deepEqual(gc5묶음.아르곤본, [], '다른 영상 해시(v1 vs v2)의 카본 기록으로 컷을 제외하지 않는다(GC5)');

  // Q16: 해시가 없는 구판 영상 기록(이름만 일치)은 현재 --영상 해시 기준에서 타사 컷 제외에 쓰지 않는다
  fs.writeFileSync(path.join(편폴더, '게시', 관문.기록이름), JSON.stringify({
    판: 3, 만든때: 때(-25_000), 눈: '아르곤',
    영상: [{ 파일: 'v2.mp4', 이름: 'v2.mp4' }],
    화면: [{ 번호: '01', 컷: '순간@1.00', 지문: hashA }],
    낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }], 빠짐: [],
  }));
  const code16 = await 맹검.main(['--영상', vid2, '--순간', '1::첫', '--순간', '5::중간', '--순간', '9::끝', '--편', 편폴더, '--눈', 'opus', '--이름', 'q16-opus'], stub);
  assert.equal(code16, 4);
  const q16묶음 = JSON.parse(fs.readFileSync(path.join(작업뿌리, 'q16-opus', '묶음.json'), 'utf8'));
  assert.deepEqual(q16묶음.아르곤본, [], '해시 없는 구판 영상 기록으로 새 영상 컷을 제외하지 않는다(Q16)');

  // GC7 & CC9: 같은 그림 cutA를 카본이 본 뒤 opus 재료 준비(아르곤본=['01']) → 정상 opus받기 통과 vs cutA 그림 교체 + cutB에 옛 hashA 이동 시 받기 차단
  fs.writeFileSync(path.join(편폴더, '게시', 관문.기록이름), JSON.stringify({
    판: 3, 만든때: 때(-20_000), 눈: '아르곤',
    화면: [{ 번호: '01', 컷: 'cutA', 지문: hashA }],
    낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }], 빠짐: [],
  }));
  const code7Prep = await 맹검.main([imgA, imgB, '--편', 편폴더, '--눈', 'opus', '--이름', 'gc7-opus'], stub);
  assert.equal(code7Prep, 4);
  const gc7폴더 = path.join(작업뿌리, 'gc7-opus');
  const gc7묶음 = JSON.parse(fs.readFileSync(path.join(gc7폴더, '묶음.json'), 'utf8'));
  assert.deepEqual(gc7묶음.아르곤본, ['01']);
  const w0 = gc7묶음.묶음[0];
  fs.writeFileSync(path.join(gc7폴더, w0.답), JSON.stringify({ 재료: w0.꼬리, 낱장: w0.번호들.map(n => ({ 번호: n, 판정: '그대로 냄', 점수: 8, 강점: '좋음', 약점: [] })), 쌍: [] }));
  // CC9 정상 왕복 통과
  const codeCC9 = await 맹검.main(['--눈', 'opus', '--받기', gc7폴더, '--편', 편폴더], stub);
  assert.equal(codeCC9, 0, '아르곤본이 있는 정상 opus 재료는 --받기 왕복 통과(CC9)');
  // GC7: cutA의 그림을 새 지문으로 바꾸고 cutB에 옛 hashA를 남기면 받기 차단
  fs.writeFileSync(path.join(편폴더, '게시', 관문.기록이름), JSON.stringify({
    판: 3, 만든때: 때(-10_000), 눈: '아르곤',
    화면: [{ 번호: '01', 컷: 'cutA', 지문: 'NEW_CHANGED_HASH_A' }, { 번호: '02', 컷: 'cutB', 지문: hashA }],
    낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }, { 번호: '02', 판정: '그대로 냄', 점수: 8 }], 빠짐: [],
  }));
  await assert.rejects(
    () => 맹검.main(['--눈', 'opus', '--받기', gc7폴더, '--편', 편폴더], stub),
    /제외한 화면\(01\)의 현재 유효한 카본 기록이 사라졌거나/,
    'cutA 그림이 바뀐 뒤 다른 컷(cutB)의 옛 지문으로 대체 통과를 차단한다(GC7)',
  );
  // #7: 같은 컷 이름(cutA)의 지문이 이미 다른 상태에서는 이어받기가 cutB의 hashA를 끌어오지 않고, 준비 단계 재료엇갈림이 즉시 차단한다
  const 지난변경 = 맹검.지난기록읽기(편폴더, 관문.기록이름);
  const 옮김차단 = 맹검.이어받기([{ 번호: '01', 컷: 'cutA', 지문: hashA }], 지난변경, { 눈: '아르곤' });
  assert.equal(옮김차단.size, 0, '이어받기도 같은 컷 이름이 바뀐 경우 다른 컷 지문으로 대체하지 않는다(#7)');
  await assert.rejects(
    () => 맹검.main([imgA, imgB, '--편', 편폴더, '--눈', 'opus', '--이름', 'gc7-prep-check'], stub),
    /같은 컷과 다른 그림이다/,
    '이어받기가 cutA를 제외하지 않아 준비 단계 재료엇갈림이 즉시 차단한다(#7)',
  );
  // F1: 미확인 컷이 남은 12-07 편에서는 --눈 opus도 사전 차단한다
  const 미확인편 = path.join(뿌리, '미확인차단_20261207');
  fs.mkdirSync(path.join(미확인편, '게시'), { recursive: true });
  fs.writeFileSync(path.join(미확인편, '컷표.json'), JSON.stringify({ 편: {}, 컷: [{ 번호: 'C1', 편집주전: '네온' }, { 번호: 'C2' }] }));
  await assert.rejects(
    () => 맹검.main([imgA, '--편', 미확인편, '--눈', 'opus', '--이름', 'f1-opus'], stub),
    /제작 참여 모델을 확정할 수 없다/,
    '미확인 컷 편은 카본뿐 아니라 opus·gpt도 차단한다(F1)',
  );
});
