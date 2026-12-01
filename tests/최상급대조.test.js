'use strict';
// 최상급 대조(tools/최상급대조.py · 2026-11-18 유호님 「최상급과 겨룰만한지 검수도 추가하자」) — 판 · 적기 · 보기가 정답과 맞춰 통과를 가른다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 도구 = path.join(__dirname, '..', 'tools', '최상급대조.py');
const 그림됨 = spawnSync('python', ['-I', '-X', 'utf8', '-c', 'import PIL'], { encoding: 'utf8' }).status === 0;
const ffmpeg = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' }).status === 0;
const 건너뜀 = { skip: !(그림됨 && ffmpeg) && '파이썬 PIL · ffmpeg 없음' };
const 돌리기 = (...args) => spawnSync('python', ['-I', '-X', 'utf8', 도구, ...args], { encoding: 'utf8' });

function 재료() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '최상급-'));
  const 편 = path.join(d, '편_20261119'); fs.mkdirSync(편);
  spawnSync('python', ['-I', '-X', 'utf8', '-c', `
from PIL import Image
import sys
for n, c in [("우리1", (200, 120, 90)), ("기준1", (40, 60, 90)), ("기준2", (220, 220, 210)), ("기준3", (90, 160, 90))]:
    Image.new("RGB", (360, 640), c).save(sys.argv[1] + "/" + n + ".png")
`, d]);
  spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=12', '-t', '2', '-pix_fmt', 'yuv420p', path.join(d, '최종.mp4'), '-y']);
  return { d, 편, f: (n) => path.join(d, n) };
}

test('판 — 우리 영상 + 기준 둘이면 판 셋 · 질문 · 카본 작업 · 정답이 생기고, 정답의 우리만 우리다', 건너뜀, () => {
  const { 편, f } = 재료(); const 밖 = path.join(편, '검수', '최상급_가');
  const r = 돌리기('판', 편, '--우리', f('최종.mp4'), '--기준', f('기준1.png'), f('기준2.png'), '--씨', '3', '--출력', 밖);
  assert.equal(r.status, 0, r.stderr);
  for (const x of ['판_A.jpg', '판_B.jpg', '판_C.jpg', '질문.md', '카본작업.json', '정답.json']) assert.ok(fs.existsSync(path.join(밖, x)), `${x}가 없다`);
  const 정답 = JSON.parse(fs.readFileSync(path.join(밖, '정답.json'), 'utf8'));
  assert.deepEqual(Object.values(정답.판).map((x) => x.누구).sort(), ['기준1', '기준2', '우리']);
  const 질문 = fs.readFileSync(path.join(밖, '질문.md'), 'utf8');
  assert.match(질문, /순위: 비싸=/); assert.doesNotMatch(질문, /우리|기준1|최종\.mp4/, '질문에 어느 판이 우리인지 새면 안 된다');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(밖, '카본작업.json'), 'utf8')).files, ['판_A.jpg', '판_B.jpg', '판_C.jpg']);
});

test('판 — 기준이 하나뿐이거나 판이 넷을 넘으면 만들지 않는다', 건너뜀, () => {
  const { 편, f } = 재료();
  assert.equal(돌리기('판', 편, '--우리', f('우리1.png'), '--기준', f('기준1.png')).status, 3);
  const 넷넘음 = 돌리기('판', 편, '--우리', f('우리1.png'), '--기준', f('기준1.png'), f('기준2.png'), f('기준3.png'), f('최종.mp4'));
  assert.equal(넷넘음.status, 3); assert.match(넷넘음.stderr, /판은 4장까지/);
});

test('적기 · 보기 — 꼴찌거나 우리만 AI로 꼽히면 못 넘고, 눈 둘이 모두 넘어야 회차 통과, 보기는 최종본 해시로 회차를 찾는다', 건너뜀, () => {
  const { 편, f } = 재료(); const 밖 = path.join(편, '검수', '최상급_나');
  assert.equal(돌리기('판', 편, '--우리', f('최종.mp4'), '--기준', f('기준1.png'), f('기준2.png'), '--출력', 밖).status, 0);
  const 정답 = JSON.parse(fs.readFileSync(path.join(밖, '정답.json'), 'utf8'));
  const 우리 = Object.keys(정답.판).find((k) => 정답.판[k].누구 === '우리'); const 남 = Object.keys(정답.판).filter((k) => k !== 우리);
  // 눈 하나: 우리 2등 · AI 없음 — 답 파일 끝 줄을 읽는다
  fs.writeFileSync(path.join(밖, '답_카본.md'), `1. 까닭…\n순위: 비싸=${남[0]},${우리},${남[1]}; 다시=${우리},${남[0]},${남[1]}; AI=없음\n`);
  assert.equal(돌리기('적기', 밖, '--누가', '카본', '--답', path.join(밖, '답_카본.md')).status, 0);
  assert.equal(돌리기('보기', 편, '--최종', f('최종.mp4')).status, 1, '눈 하나로는 회차 통과가 아니다');
  // 눈 둘: 우리만 AI로 꼽힘 → 못 넘음
  const 못 = 돌리기('적기', 밖, '--누가', '오퍼스', '--비싸', `${우리},${남[0]},${남[1]}`, '--다시', `${남[0]},${우리},${남[1]}`, '--AI', 우리);
  assert.equal(못.status, 1); assert.match(못.stdout, /우리 판만 AI · CG로 꼽힘/);
  assert.equal(돌리기('보기', 편, '--최종', f('최종.mp4')).status, 1);
  // 같은 눈이 다시 답하면 덮는다 — 꼴찌 아님 · 남도 AI로 꼽힘 → 통과
  assert.equal(돌리기('적기', 밖, '--누가', '오퍼스', '--비싸', `${남[0]},${우리},${남[1]}`, '--다시', `${남[1]},${우리},${남[0]}`, '--AI', `${우리},${남[0]}`).status, 0);
  assert.equal(돌리기('보기', 편, '--최종', f('최종.mp4')).status, 0);
  assert.equal(돌리기('보기', 편, '--최종', f('우리1.png')).status, 2, '다른 파일로 만든 회차는 없다');
  // 순서가 판을 다 세우지 않으면 적지 않는다
  assert.equal(돌리기('적기', 밖, '--누가', '셋째', '--비싸', `${우리},${남[0]}`, '--다시', `${우리},${남[0]},${남[1]}`, '--AI', '없음').status, 3);
  // 꼴찌
  const 꼴 = 돌리기('적기', 밖, '--누가', '넷째', '--비싸', `${남[0]},${남[1]},${우리}`, '--다시', `${우리},${남[0]},${남[1]}`, '--AI', '없음');
  assert.equal(꼴.status, 1); assert.match(꼴.stdout, /비싸 보이는 순서 꼴찌\(3\/3\)/);
});

test('12-02 회차 종류 분리 · 공동 주전 독립 두 눈 · 바깥 출력 경로 · 판지문 무효화', 건너뜀, () => {
  const { d, f } = 재료();
  try {
    // 1) 12-01 이후 감동 편(전반 claude, 후반 gemini): 그림(콘티) 회차는 카본이 가능하고 클로드는 제외되며, 영상 회차는 반대로 카본이 제외된다(CA1 · GA5)
    const 감동편 = path.join(d, '감동편_20261201');
    fs.mkdirSync(감동편);
    fs.writeFileSync(path.join(감동편, '컷표.json'), JSON.stringify({ 컨셉: '감동' }), 'utf8');

    const 콘티회차 = path.join(감동편, '검수', '최상급_콘티');
    const 콘티판 = 돌리기('판', 감동편, '--우리', f('우리1.png'), '--기준', f('기준1.png'), f('기준2.png'), '--씨', '7', '--출력', 콘티회차);
    assert.equal(콘티판.status, 0, 콘티판.stderr);
    assert.match(콘티판.stdout, /카본작업\.json/, '콘티 그림 회차는 카본 안내를 출력한다');
    const 콘티정답 = JSON.parse(fs.readFileSync(path.join(콘티회차, '정답.json'), 'utf8'));
    const 콘티우리 = Object.keys(콘티정답.판).find((k) => 콘티정답.판[k].누구 === '우리');
    const 콘티남 = Object.keys(콘티정답.판).filter((k) => k !== 콘티우리);
    assert.equal(돌리기('적기', 콘티회차, '--누가', 'opus', '--비싸', `${콘티남[0]},${콘티우리},${콘티남[1]}`, '--다시', `${콘티우리},${콘티남[0]},${콘티남[1]}`, '--AI', '없음').status, 3, '콘티를 만든 claude는 그림 회차에서 제외');
    assert.equal(돌리기('적기', 콘티회차, '--누가', '카본', '--비싸', `${콘티남[0]},${콘티우리},${콘티남[1]}`, '--다시', `${콘티우리},${콘티남[0]},${콘티남[1]}`, '--AI', '없음').status, 0, '후반 편집 예정인 카본은 콘티 그림 회차의 독립 눈으로 허용');
    assert.equal(돌리기('적기', 콘티회차, '--누가', 'gpt', '--비싸', `${콘티남[0]},${콘티우리},${콘티남[1]}`, '--다시', `${콘티우리},${콘티남[0]},${콘티남[1]}`, '--AI', '없음').status, 0);
    assert.equal(JSON.parse(fs.readFileSync(path.join(콘티회차, '기록.json'), 'utf8')).통과, true);

    const 영상회차 = path.join(감동편, '검수', '최상급_영상');
    assert.equal(돌리기('판', 감동편, '--우리', f('최종.mp4'), '--기준', f('기준1.png'), f('기준2.png'), '--씨', '9', '--출력', 영상회차).status, 0);
    const 영상정답 = JSON.parse(fs.readFileSync(path.join(영상회차, '정답.json'), 'utf8'));
    const 영상우리 = Object.keys(영상정답.판).find((k) => 영상정답.판[k].누구 === '우리');
    const 영상남 = Object.keys(영상정답.판).filter((k) => k !== 영상우리);
    assert.equal(돌리기('적기', 영상회차, '--누가', '카본', '--비싸', `${영상남[0]},${영상우리},${영상남[1]}`, '--다시', `${영상우리},${영상남[0]},${영상남[1]}`, '--AI', '없음').status, 3, '영상 회차에서는 후반 편집사 카본 제외');

    // 2) 공동 주전(비주얼: gemini + gpt) 편을 편 바깥 폴더(--출력)로 만들어도 정답.편을 읽어 GPT를 거절하고, Fable + Opus 두 눈은 통과하되 별칭/같은 답 파일 재탕은 막는다(GA4 · GA11)
    const 비주얼편 = path.join(d, '비주얼편_20261201');
    fs.mkdirSync(비주얼편);
    fs.writeFileSync(path.join(비주얼편, '컷표.json'), JSON.stringify({ 컨셉: '비주얼' }), 'utf8');
    const 바깥회차 = path.join(d, '바깥회차');
    assert.equal(돌리기('판', 비주얼편, '--우리', f('최종.mp4'), '--기준', f('기준1.png'), f('기준2.png'), '--씨', '11', '--출력', 바깥회차).status, 0);
    assert.equal(돌리기('눈gpt', 바깥회차).status, 3, '편 바깥 출력 폴더여도 정답.편으로 비주얼 공동 편집사 GPT를 거절');

    const 편안회차 = path.join(비주얼편, '검수', '최상급_공동');
    assert.equal(돌리기('판', 비주얼편, '--우리', f('최종.mp4'), '--기준', f('기준1.png'), f('기준2.png'), '--씨', '11', '--출력', 편안회차).status, 0);
    const 공동정답 = JSON.parse(fs.readFileSync(path.join(편안회차, '정답.json'), 'utf8'));
    const 공동우리 = Object.keys(공동정답.판).find((k) => 공동정답.판[k].누구 === '우리');
    const 공동남 = Object.keys(공동정답.판).filter((k) => k !== 공동우리);
    const 답파일1 = path.join(편안회차, '답_opus.md');
    const 답파일2 = path.join(편안회차, '답_fable.md');
    const 같은합의글 = `순위: 비싸=${공동남[0]},${공동우리},${공동남[1]}; 다시=${공동우리},${공동남[0]},${공동남[1]}; AI=없음\n`;
    fs.writeFileSync(답파일1, 같은합의글, 'utf8');
    fs.writeFileSync(답파일2, 같은합의글, 'utf8');

    // 같은 Opus 모델을 opus와 Opus 5.5로 두 번 적거나, Claude(Fable 5.2)와 Fable 5.2로 적거나, 같은 답 파일을 재탕하면 1건으로만 집계된다(GA4 · GB6)
    assert.equal(돌리기('적기', 편안회차, '--누가', 'opus', '--답', 답파일1).status, 0);
    assert.equal(돌리기('적기', 편안회차, '--누가', 'Opus 5.5', '--답', 답파일1).status, 0);
    assert.equal(돌리기('보기', 비주얼편, '--최종', f('최종.mp4')).status, 1, '같은 모델 별칭 재등록은 독립 눈 둘이 아니다');

    const 같은fable회차 = path.join(비주얼편, '검수', '최상급_괄호별칭');
    assert.equal(돌리기('판', 비주얼편, '--우리', f('최종.mp4'), '--기준', f('기준1.png'), f('기준2.png'), '--씨', '11', '--출력', 같은fable회차).status, 0);
    const 괄호정답 = JSON.parse(fs.readFileSync(path.join(같은fable회차, '정답.json'), 'utf8'));
    const 괄호우리 = Object.keys(괄호정답.판).find((k) => 괄호정답.판[k].누구 === '우리');
    const 괄호남 = Object.keys(괄호정답.판).filter((k) => k !== 괄호우리);
    const 괄호합의 = `순위: 비싸=${괄호남[0]},${괄호우리},${괄호남[1]}; 다시=${괄호우리},${괄호남[0]},${괄호남[1]}; AI=없음\n`;
    const f1 = path.join(같은fable회차, 'f1.md'), f2 = path.join(같은fable회차, 'f2.md');
    fs.writeFileSync(f1, 괄호합의, 'utf8'); fs.writeFileSync(f2, 괄호합의, 'utf8');
    assert.equal(돌리기('적기', 같은fable회차, '--누가', 'Claude Fable(5.2)', '--답', f1).status, 0);
    assert.equal(돌리기('적기', 같은fable회차, '--누가', 'Fable 5.2', '--답', f2).status, 0);
    assert.equal(돌리기('보기', 비주얼편, '--최종', f('최종.mp4')).status, 1, 'Claude Fable(5.2)와 Fable 5.2는 같은 신원 1건으로 합쳐진다');

    // CB2 · GA18 · GA17 · GB3 · GA3 · GA12: 소넷/solo 오판 차단, 잘못된 AI 토큰(B2) 거절, 단독 컨셉 명시 주전 존중, 판 그림 해시 불일치 거절
    assert.equal(돌리기('적기', 콘티회차, '--누가', 'Claude Opus 5.5 (solo)', '--비싸', `${콘티남[0]},${콘티우리},${콘티남[1]}`, '--다시', `${콘티우리},${콘티남[0]},${콘티남[1]}`, '--AI', '없음').status, 3, 'solo의 sol 부분 문자열을 GPT로 오인하지 않고 claude로 거절');
    assert.equal(돌리기('적기', 콘티회차, '--누가', '소넷', '--비싸', `${콘티남[0]},${콘티우리},${콘티남[1]}`, '--다시', `${콘티우리},${콘티남[0]},${콘티남[1]}`, '--AI', '없음').status, 3, '소넷도 claude 소속으로 판별해 콘티 회차에서 제외');
    assert.equal(돌리기('적기', 편안회차, '--누가', '미상별칭', '--비싸', `${공동남[0]},${공동우리},${공동남[1]}`, '--다시', `${공동우리},${공동남[0]},${공동남[1]}`, '--AI', '없음').status, 3, '참여 회사가 있는 편에서 미확인 눈 이름 거절');
    const 깨진ai답 = path.join(편안회차, '답_bad_ai.md');
    fs.writeFileSync(깨진ai답, `순위: 비싸=${공동남[0]},${공동우리},${공동남[1]}; 다시=${공동우리},${공동남[0]},${공동남[1]}; AI=${공동우리},B2\n`, 'utf8');
    assert.equal(돌리기('적기', 편안회차, '--누가', 'Fable 5.2', '--답', 깨진ai답).status, 3, 'AI=A,B2처럼 깨진 판 이름은 잘라 읽지 않고 거절');
    const 중복ai = 돌리기('적기', 편안회차, '--누가', 'Fable 5.2', '--비싸', `${공동남[0]},${공동우리},${공동남[1]}`, '--다시', `${공동우리},${공동남[0]},${공동남[1]}`, '--AI', `${공동우리},${공동우리}`);
    assert.equal(중복ai.status, 1);
    assert.match(중복ai.stdout, /우리 판만 AI · CG로 꼽힘/, 'AI=A,A 중복 표기도 우리만 AI로 꼽힌 것으로 판정');
    assert.equal(돌리기('적기', 편안회차, '--누가', 'Fable 5.2', '--답', 답파일2, '--기대판지문', '0000000000000000').status, 3, '기대 판지문이 다르면 덮어쓰기 레이스로 거절');

    // GA3: 뮤직 컨셉이라도 편.전반주전을 claude로 명시한 그림 회차는 사전 기본값(gemini)을 합치지 않아 카본이 허용된다
    const 예외뮤직편 = path.join(d, '예외뮤직편_20261201');
    fs.mkdirSync(예외뮤직편);
    fs.writeFileSync(path.join(예외뮤직편, '컷표.json'), JSON.stringify({ 컨셉: '뮤직', 편: { 전반주전: 'claude' } }), 'utf8');
    const 예외콘티 = path.join(예외뮤직편, '검수', '최상급_예외콘티');
    assert.equal(돌리기('판', 예외뮤직편, '--우리', f('우리1.png'), '--기준', f('기준1.png'), f('기준2.png'), '--씨', '5', '--출력', 예외콘티).status, 0);
    const 예외정답 = JSON.parse(fs.readFileSync(path.join(예외콘티, '정답.json'), 'utf8'));
    const 예외우리 = Object.keys(예외정답.판).find((k) => 예외정답.판[k].누구 === '우리');
    const 예외남 = Object.keys(예외정답.판).filter((k) => k !== 예외우리);
    assert.equal(돌리기('적기', 예외콘티, '--누가', '카본', '--비싸', `${예외남[0]},${예외우리},${예외남[1]}`, '--다시', `${예외우리},${예외남[0]},${예외남[1]}`, '--AI', '없음').status, 0);

    assert.equal(돌리기('적기', 편안회차, '--누가', 'Fable 5.2', '--답', 답파일1).status, 0);
    assert.equal(돌리기('보기', 비주얼편, '--최종', f('최종.mp4')).status, 1, '같은 답 파일 재등록은 독립 눈 둘이 아니다');

    // 서로 다른 답 파일로 Fable 5.2와 Opus 5.5가 정직하게 같은 순위에 합의하면 통과하며, 다른 편에 복사하고 원래 편을 옮겨도 오인정하지 않는다(GA2)
    assert.equal(돌리기('적기', 편안회차, '--누가', 'Fable 5.2', '--답', 답파일2).status, 0);
    assert.equal(돌리기('보기', 비주얼편, '--최종', f('최종.mp4')).status, 0);
    const 다른편 = path.join(d, '다른편_20261201');
    fs.cpSync(비주얼편, 다른편, { recursive: true });
    const 임시이동 = path.join(d, '보관_비주얼편_20261201');
    fs.renameSync(비주얼편, 임시이동);
    assert.equal(돌리기('보기', 다른편, '--최종', f('최종.mp4')).status, 2, '원래 편이 옮겨져도 다른 편에 복사된 회차를 통과로 인정하지 않는다');
    fs.renameSync(임시이동, 비주얼편);

    // GA12: 판_*.jpg가 정답.json의 판그림해시와 달라지면 적기와 보기가 모두 거절한다
    const 원래판A = fs.readFileSync(path.join(편안회차, '판_A.jpg'));
    fs.writeFileSync(path.join(편안회차, '판_A.jpg'), 'corrupted-panel');
    assert.equal(돌리기('적기', 편안회차, '--누가', 'Fable 5.2', '--답', 답파일2).status, 3);
    assert.equal(돌리기('보기', 비주얼편, '--최종', f('최종.mp4')).status, 1);
    fs.writeFileSync(path.join(편안회차, '판_A.jpg'), 원래판A);

    // 3) 같은 회차 폴더에 판을 다시 뜨면 판지문이 바뀌어 옛 기록.json으로는 통과하지 못한다(GA3)
    assert.equal(돌리기('판', 비주얼편, '--우리', f('최종.mp4'), '--기준', f('기준1.png'), f('기준2.png'), '--씨', '12', '--출력', 편안회차).status, 0);
    assert.equal(돌리기('보기', 비주얼편, '--최종', f('최종.mp4')).status, 1, '판 재실행 뒤 새 답을 적기 전에는 옛 기록이 무효화된다');
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});
