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
    // 12-17 기본 감동 콘티는 제미나이와 GPT 공동 제작이다. 두 회사 모두 자기 검수를 거절한다.
    const 공동편 = path.join(d, '공동감동_20261217');
    fs.mkdirSync(공동편);
    fs.writeFileSync(path.join(공동편, '컷표.json'), JSON.stringify({ 컨셉: '감동' }));
    const 공동콘티 = path.join(공동편, '검수', '최상급_콘티');
    const 판 = 돌리기('판', 공동편, '--우리', f('우리1.png'), '--기준', f('기준1.png'), f('기준2.png'), '--씨', '7', '--출력', 공동콘티);
    assert.equal(판.status, 0, 판.stderr);
    const 그림 = JSON.parse(fs.readFileSync(path.join(공동콘티, '정답.json'))).판;
    const 앞 = Object.keys(그림).find(n => 그림[n].누구 === '우리');
    const 차례 = [앞, ...Object.keys(그림).filter(n => n !== 앞)].join(',');
    for (const 눈 of ['카본', 'gpt', 'Fable 5.2']) {
      const 적기 = 돌리기('적기', 공동콘티, '--누가', 눈, '--비싸', 차례, '--다시', 차례, '--AI', '없음');
      assert.equal(적기.status, 눈 === 'Fable 5.2' ? 0 : 3, 적기.stdout + 적기.stderr);
    }

    fs.writeFileSync(path.join(공동편, '컷표.json'), JSON.stringify({ 컨셉: '감동', 편: { 지시문작성자: 'claude' } }));
    const 명시콘티 = path.join(공동편, '검수', '최상급_명시');
    assert.equal(돌리기('판', 공동편, '--우리', f('우리1.png'), '--기준', f('기준1.png'), f('기준2.png'), '--씨', '7', '--출력', 명시콘티).status, 0);
    for (const 눈 of ['Fable 5.2', 'gpt']) {
      const 적기 = 돌리기('적기', 명시콘티, '--누가', 눈, '--비싸', 차례, '--다시', 차례, '--AI', '없음');
      assert.equal(적기.status, 눈 === 'gpt' ? 0 : 3, 적기.stdout + 적기.stderr);
    }

    // 1) 개편 전 감동 편은 작성자를 따로 적지 않아도 클로드 단독이다.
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
    assert.equal(돌리기('적기', 콘티회차, '--누가', 'Fable 5.2', '--비싸', `${콘티남[0]},${콘티우리},${콘티남[1]}`, '--다시', `${콘티우리},${콘티남[0]},${콘티남[1]}`, '--AI', '없음').status, 3, '콘티를 만든 claude는 그림 회차에서 제외');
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

    // 4) 2026-12-07 개편: 네온 단독 편집 편(컨셉 기본값이 gemini여도 실측 우선)은 카본 눈 적기와 보기를 모두 허용하고, 네온 자기 검수만 거절한다
    const 네온편 = path.join(d, '네온편집_20261207');
    fs.mkdirSync(path.join(네온편, '게시'), { recursive: true });
    fs.writeFileSync(path.join(네온편, '게시', '준비.json'), JSON.stringify({ 편집주전: 'gemini-4-neon' }), 'utf8');
    fs.writeFileSync(path.join(네온편, '컷표.json'), JSON.stringify({ 컨셉: '뮤직', 편: { 편집주전: '네온' } }), 'utf8');
    const 네온회차 = path.join(네온편, '검수', '최상급_네온');
    const 판실행 = 돌리기('판', 네온편, '--우리', f('최종.mp4'), '--기준', f('기준1.png'), f('기준2.png'), '--씨', '21', '--출력', 네온회차);
    assert.equal(판실행.status, 0);
    assert.match(판실행.stdout, /눈 하나\(카본\)/, '네온 단독 편집 편은 카본 눈 안내를 출력한다');
    const 네온정답 = JSON.parse(fs.readFileSync(path.join(네온회차, '정답.json'), 'utf8'));
    const 네온우리 = Object.keys(네온정답.판).find((k) => 네온정답.판[k].누구 === '우리');
    const 네온남 = Object.keys(네온정답.판).filter((k) => k !== 네온우리);
    assert.equal(돌리기('적기', 네온회차, '--누가', '네온', '--비싸', `${네온남[0]},${네온우리},${네온남[1]}`, '--다시', `${네온우리},${네온남[0]},${네온남[1]}`, '--AI', '없음').status, 3, '네온 편집 편은 네온 자기 검수를 거절한다');
    assert.equal(돌리기('적기', 네온회차, '--누가', '카본', '--비싸', `${네온남[0]},${네온우리},${네온남[1]}`, '--다시', `${네온우리},${네온남[0]},${네온남[1]}`, '--AI', '없음').status, 0, '네온 편집 편은 카본 눈 적기를 허용한다');
    assert.equal(돌리기('적기', 네온회차, '--누가', 'Fable 5.2', '--비싸', `${네온남[0]},${네온우리},${네온남[1]}`, '--다시', `${네온우리},${네온남[0]},${네온남[1]}`, '--AI', '없음').status, 0);
    assert.equal(돌리기('보기', 네온편, '--최종', f('최종.mp4')).status, 0, '네온 편집 편에서 카본 + Fable 5.2 두 독립 눈으로 통과');

    // 5) 2026-12-07 사후 검수 회귀: 콘티 카피작성자(네온)·미기재 컷(GC9)·오푸스 신원(GC6)·gemini 미상 신원 중복/적기 차단(GC7)·조사 붙여쓰기(GC8)·동사 공동 주전(GC10)
    const 콘티편 = path.join(d, '콘티카피_20261207');
    fs.mkdirSync(path.join(콘티편, '게시'), { recursive: true });
    fs.writeFileSync(path.join(콘티편, '게시', '준비.json'), JSON.stringify({ 카피작성자: '네온' }), 'utf8');
    fs.writeFileSync(path.join(콘티편, '컷표.json'), JSON.stringify({ 컨셉: '비주얼', 편: {} }), 'utf8');
    const 코믹콘티편 = path.join(d, '코믹콘티카피_20261207');
    fs.mkdirSync(path.join(코믹콘티편, '게시'), { recursive: true });
    fs.writeFileSync(path.join(코믹콘티편, '게시', '준비.json'), JSON.stringify({ 카피작성자: '네온' }), 'utf8');
    fs.writeFileSync(path.join(코믹콘티편, '컷표.json'), JSON.stringify({ 컨셉: '코믹', 편: {} }), 'utf8');
    const 미기재편 = path.join(d, '미기재편집_20261207');
    fs.mkdirSync(path.join(미기재편, '게시'), { recursive: true });
    fs.writeFileSync(path.join(미기재편, '게시', '준비.json'), JSON.stringify({ 대본작성자: '카본' }), 'utf8');
    fs.writeFileSync(path.join(미기재편, '컷표.json'), JSON.stringify({ 편: {} }), 'utf8');
    const 부분컷편 = path.join(d, '부분컷미기재_20261207');
    fs.mkdirSync(path.join(부분컷편, '게시'), { recursive: true });
    fs.writeFileSync(path.join(부분컷편, '컷표.json'), JSON.stringify({ 편: {}, 컷: [{ 번호: 'C1', 편집주전: '네온' }, { 번호: 'C2' }] }), 'utf8');
    const 구부분컷편 = path.join(d, '구부분컷_20261130');
    fs.mkdirSync(path.join(구부분컷편, '게시'), { recursive: true });
    fs.writeFileSync(path.join(구부분컷편, '컷표.json'), JSON.stringify({ 편: {}, 컷: [{ 번호: 'C1', 편집주전: '네온' }, { 번호: 'C2' }] }), 'utf8');
    const 동사공동사전 = path.join(d, '동사공동_컨셉주전.json');
    fs.writeFileSync(동사공동사전, JSON.stringify({ 컨셉: { 동사공동: { 방식: '네온 + 카본 공동', 지시문주전: ['네온', '카본'] } } }), 'utf8');
    const 동사공동편 = path.join(d, '동사공동편_20261207');
    fs.mkdirSync(동사공동편, { recursive: true });
    fs.writeFileSync(path.join(동사공동편, '컷표.json'), JSON.stringify({ 컨셉: '동사공동', 편: { 전반주전: '네온' } }), 'utf8');
    const pyCheck = spawnSync('python', [
      '-X', 'utf8', '-c',
      'import importlib.util, json, pathlib, sys; spec=importlib.util.spec_from_file_location("m", sys.argv[1]); mod=importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); '
      + 'orig=mod.컨셉주전경로; '
      + 'seq1=mod.독립눈목록([{"누가":"네온","통과":False},{"누가":"gemini","통과":True},{"누가":"opus","통과":True}], {"gpt"}, 타사필수=True); '
      + 'seq2=mod.독립눈목록([{"누가":"gemini","통과":True},{"누가":"네온","통과":False},{"누가":"opus","통과":True}], {"gpt"}, 타사필수=True); '
      + 'seq3=mod.독립눈목록([{"누가":"gemini","통과":True},{"누가":"opus","통과":True}], {"gpt"}, 타사필수=True); '
      + 'seq4=mod.독립눈목록([{"누가":"opus","통과":True},{"누가":"카본","통과":True},{"누가":"Claude","통과":False}], {"gpt"}, 타사필수=True); '
      + 'res={"비주얼": sorted(mod.콘티참여모델(sys.argv[2])), "코믹": sorted(mod.콘티참여모델(sys.argv[3])), "미기재": sorted(mod.편집참여모델(sys.argv[4])), "부분컷": sorted(mod.편집참여모델(sys.argv[5])), "구부분컷": sorted(mod.편집참여모델(sys.argv[8])), '
      + '"gemini신원": mod.눈신원("Gemini"), "카본신원": mod.눈신원("카본"), "네온신원": mod.눈신원("네온"), "오푸스신원": mod.눈신원("오푸스"), "opus신원": mod.눈신원("opus"), '
      + '"조사모델": sorted(mod.문자열모델들("네온과 제미나이")), '
      + '"중복카본": len(mod.독립눈목록([{"누가":"gemini","통과":True},{"누가":"카본","통과":True}], {"gpt"}, 타사필수=True)), '
      + '"중복네온": len(mod.독립눈목록([{"누가":"gemini","통과":True},{"누가":"네온","통과":True}], {"gpt"}, 타사필수=True)), '
      + '"중복오푸스": len(mod.독립눈목록([{"누가":"오푸스","통과":True},{"누가":"opus","통과":True}], {"gpt"}, 타사필수=True)), '
      + '"순서1통과": all(x["통과"] for x in seq1), "순서2통과": all(x["통과"] for x in seq2), "순서1눈": [x["누가"] for x in seq1], "순서2눈": [x["누가"] for x in seq2], '
      + '"기존단독gemini수": len(seq3), "기존단독gemini통과": all(x["통과"] for x in seq3), "클로드미상탈락통과": all(x["통과"] for x in seq4)}; '
      + 'mod.컨셉주전경로=pathlib.Path(sys.argv[6]); res["동사공동"]=sorted(mod.콘티참여모델(sys.argv[7])); mod.컨셉주전경로=orig; '
      + 'print(json.dumps(res))',
      path.join(__dirname, '..', 'tools', '최상급대조.py'), 콘티편, 코믹콘티편, 미기재편, 부분컷편, 동사공동사전, 동사공동편, 구부분컷편,
    ], { encoding: 'utf8' });
    assert.equal(pyCheck.status, 0, pyCheck.stderr);
    const pyOut = JSON.parse(pyCheck.stdout.trim());
    assert.deepEqual(pyOut.비주얼, ['gemini-unknown', 'gpt'], `카피작성자 네온이 비주얼 컨셉 기본 gemini+gpt를 지우지 않아야 한다: ${JSON.stringify(pyOut.비주얼)}`);
    assert.deepEqual(pyOut.코믹, ['claude'], '개편 전 코믹 콘티의 클로드 배정은 카피작성자 네온과 별개다');
    assert.deepEqual(pyOut.미기재, [], '편집 주전 미기재 편은 대본작성자만으로 편집 확인됨 처리되지 않는다');
    assert.deepEqual(pyOut.부분컷, [], '12-01 이후 일부 컷 편집 미기재 + 컨셉 없음은 편집 확인됨 처리되지 않는다(GC9)');
    assert.deepEqual(pyOut.구부분컷, ['gemini-neon'], '12-01 이전 일부 컷 편집 미기재 편은 확인된 네온 차단을 유지한다');
    assert.equal(pyOut.gemini신원, 'gemini-unknown');
    assert.equal(pyOut.카본신원, 'gemini-carbon');
    assert.equal(pyOut.네온신원, 'gemini-neon');
    assert.equal(pyOut.오푸스신원, pyOut.opus신원, '오푸스와 opus는 같은 claude-opus 신원이다(GC6)');
    assert.deepEqual(pyOut.조사모델, ['gemini-neon', 'gemini-unknown'], '조사 붙여쓰기 네온과 제미나이를 분리한다(GC8)');
    assert.equal(pyOut.중복카본, 1, 'gemini와 카본은 중복 1눈(GC7)');
    assert.equal(pyOut.중복네온, 1, 'gemini와 네온은 중복 1눈(GC7)');
    assert.equal(pyOut.중복오푸스, 1, '오푸스와 opus는 중복 1눈(GC6)');
    assert.equal(pyOut.순서1통과, false, '미상 gemini 통과가 앞선 네온 탈락 판정을 덮지 못한다');
    assert.equal(pyOut.순서2통과, false, '기록 순서와 무관하게 네온 탈락 판정이 유지된다');
    assert.deepEqual(pyOut.순서1눈, ['네온', 'opus']);
    assert.deepEqual(pyOut.순서2눈, ['네온', 'opus']);
    assert.equal(pyOut.기존단독gemini수, 2, '기존 회차의 단독 gemini + opus는 타사 독립 2눈으로 보존한다');
    assert.equal(pyOut.기존단독gemini통과, true);
    assert.equal(pyOut.클로드미상탈락통과, false, '미상 Claude 탈락은 명시 opus 통과가 있어도 버리지 않고 통과를 보류한다');
    assert.deepEqual(pyOut.동사공동, ['gemini-carbon', 'gemini-neon'], '동사 공동 주전 [네온, 카본]은 둘 다 유지한다(GC10)');
    // 적기에서 모델 미상 --누가 gemini · --누가 claude는 거절한다(GC7 · r3 P1#3)
    const GPT편 = path.join(d, 'GPT편_20261207');
    fs.mkdirSync(GPT편, { recursive: true });
    fs.writeFileSync(path.join(GPT편, '컷표.json'), JSON.stringify({ 편: { 편집주전: 'gpt' } }), 'utf8');
    const GPT회차 = path.join(GPT편, '검수', '최상급_gpt');
    assert.equal(돌리기('판', GPT편, '--우리', f('최종.mp4'), '--기준', f('기준1.png'), f('기준2.png'), '--씨', '31', '--출력', GPT회차).status, 0);
    const g정답 = JSON.parse(fs.readFileSync(path.join(GPT회차, '정답.json'), 'utf8'));
    const g우리 = Object.keys(g정답.판).find((k) => g정답.판[k].누구 === '우리');
    const g남 = Object.keys(g정답.판).filter((k) => k !== g우리);
    assert.equal(돌리기('적기', GPT회차, '--누가', 'gemini', '--비싸', `${g남[0]},${g우리},${g남[1]}`, '--다시', `${g우리},${g남[0]},${g남[1]}`, '--AI', '없음').status, 3, '모델 미상 --누가 gemini는 거절한다');
    assert.equal(돌리기('적기', GPT회차, '--누가', 'Claude', '--비싸', `${g남[0]},${g우리},${g남[1]}`, '--다시', `${g우리},${g남[0]},${g남[1]}`, '--AI', '없음').status, 3, '모델 미상 --누가 Claude는 거절한다');
    // GD3: 'Flash와 네온'처럼 두 모델이 섞인 이름은 단일 신원으로 축약하지 않고 거절한다
    assert.equal(돌리기('적기', GPT회차, '--누가', 'Flash와 네온', '--비싸', `${g남[0]},${g우리},${g남[1]}`, '--다시', `${g우리},${g남[0]},${g남[1]}`, '--AI', '없음').status, 3, '복합 모델 이름 Flash와 네온은 거절한다(GD3)');

    // GD1/GD2/GD4/GD5/GD6/GD7/GD8/D1/D2/D3/CD3 통합 회귀
    const 무날짜빈편 = path.join(d, '무날짜_빈편');
    fs.mkdirSync(path.join(무날짜빈편, '게시'), { recursive: true });
    fs.writeFileSync(path.join(무날짜빈편, '컷표.json'), JSON.stringify({ 편: {}, 컷: [] }), 'utf8');
    const 무날짜회차 = path.join(무날짜빈편, '검수', '최상급_빈');
    const 판빈 = 돌리기('판', 무날짜빈편, '--우리', f('최종.mp4'), '--기준', f('기준1.png'), f('기준2.png'), '--씨', '32', '--출력', 무날짜회차);
    assert.equal(판빈.status, 0);
    assert.match(판빈.stdout, /제작 모델을 모두 확인할 수 없다/, '판()도 미확인 회차에 안내를 출력한다(D3/GD9)');
    const b정답 = JSON.parse(fs.readFileSync(path.join(무날짜회차, '정답.json'), 'utf8'));
    const b우리 = Object.keys(b정답.판).find((k) => b정답.판[k].누구 === '우리');
    const b남 = Object.keys(b정답.판).filter((k) => k !== b우리);
    assert.equal(돌리기('적기', 무날짜회차, '--누가', '눈1', '--비싸', `${b남[0]},${b우리},${b남[1]}`, '--다시', `${b우리},${b남[0]},${b남[1]}`, '--AI', '없음').status, 3, '날짜·제작자 없는 영상 편은 엄격 차단(D1/GD2)');

    // D1/D2/CD3: 날짜 없는 그림 편(컨셉만 있음 → 콘티 폴백 작동 / 컨셉도 없음 → 그림 안내 문구로 차단)
    const 무날짜그림빈 = path.join(d, '무날짜_그림빈');
    fs.mkdirSync(무날짜그림빈, { recursive: true });
    fs.writeFileSync(path.join(무날짜그림빈, '컷표.json'), JSON.stringify({ 편: {} }), 'utf8');
    const 그림빈회차 = path.join(무날짜그림빈, '검수', '최상급_그림빈');
    assert.equal(돌리기('판', 무날짜그림빈, '--우리', f('우리1.png'), '--기준', f('기준1.png'), f('기준2.png'), '--씨', '33', '--출력', 그림빈회차).status, 0);
    const p정답 = JSON.parse(fs.readFileSync(path.join(그림빈회차, '정답.json'), 'utf8'));
    const p우리 = Object.keys(p정답.판).find((k) => p정답.판[k].누구 === '우리');
    const p남 = Object.keys(p정답.판).filter((k) => k !== p우리);
    const 그림적기 = 돌리기('적기', 그림빈회차, '--누가', '카본', '--비싸', `${p남[0]},${p우리},${p남[1]}`, '--다시', `${p우리},${p남[0]},${p남[1]}`, '--AI', '없음');
    assert.equal(그림적기.status, 3, '날짜 없는 그림 편 제작자 미확인 차단(D1/GD2)');
    assert.match(그림적기.stderr, /전반주전 · 지시문작성자/, '그림 회차 오류 문구 분기(CD3)');

    const 무날짜그림컨셉 = path.join(d, '무날짜_그림컨셉');
    fs.mkdirSync(무날짜그림컨셉, { recursive: true });
    fs.writeFileSync(path.join(무날짜그림컨셉, '컷표.json'), JSON.stringify({ 컨셉: '비주얼', 편: {} }), 'utf8');

    const 깨진컷편 = path.join(d, '깨진컷_20261207');
    fs.mkdirSync(깨진컷편, { recursive: true });
    fs.writeFileSync(path.join(깨진컷편, '컷표.json'), JSON.stringify({ 편: { 편집주전: '네온' }, 컷: [null] }), 'utf8');

    const 공동미정컷편 = path.join(d, '공동미정컷_20261207');
    fs.mkdirSync(공동미정컷편, { recursive: true });
    fs.writeFileSync(path.join(공동미정컷편, '컷표.json'), JSON.stringify({ 편: { 편집주전: '네온' }, 컷: [{ 편집주전: ['네온', '미정'] }] }), 'utf8');

    const 쉼표미정편 = path.join(d, '쉼표미정_20261207');
    fs.mkdirSync(쉼표미정편, { recursive: true });
    fs.writeFileSync(path.join(쉼표미정편, '컷표.json'), JSON.stringify({ 편: { 편집주전: '네온' }, 컷: [{ 편집주전: '네온, 미정' }] }), 'utf8');

    const 추론만편 = path.join(d, '추론만_20261207');
    fs.mkdirSync(추론만편, { recursive: true });
    fs.writeFileSync(path.join(추론만편, '컷표.json'), JSON.stringify({ 편: { 편집주전: 'high / max' }, 컷: [{ 편집주전: '네온' }] }), 'utf8');

    const 빈배열허용편 = path.join(d, '빈배열허용_20261207');
    fs.mkdirSync(빈배열허용편, { recursive: true });
    fs.writeFileSync(path.join(빈배열허용편, '컷표.json'), JSON.stringify({ 편: { 편집주전: [] }, 컷: [{ 편집주전: 'GPT 6.2 Sol · max' }] }), 'utf8');

    const 구대본카본편 = path.join(d, '구대본카본_20261130');
    fs.mkdirSync(path.join(구대본카본편, '게시'), { recursive: true });
    fs.writeFileSync(path.join(구대본카본편, '게시', '준비.json'), JSON.stringify({ 대본작성자: '카본' }), 'utf8');

    const pyExtra = spawnSync('python', [
      '-X', 'utf8', '-c',
      'import importlib.util, json, sys; spec=importlib.util.spec_from_file_location("m", sys.argv[1]); mod=importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); '
      + 'same_ans=mod.독립눈목록([{"누가":"Opus","답":"x.md","통과":True},{"누가":"Claude","답":"x.md","통과":False},{"누가":"카본","답":"y.md","통과":True}], {"gpt"}, 타사필수=True); '
      + 'resolved_same_ans=mod.독립눈목록([{"누가":"Claude","답":"x.md","통과":False},{"누가":"Opus","답":"x.md","통과":True},{"누가":"카본","답":"y.md","통과":True}], {"gpt"}, 타사필수=True); '
      + 'cross_company_same_ans=mod.독립눈목록([{"누가":"Claude","답":"x.md","통과":False},{"누가":"GPT","답":"x.md","통과":True},{"누가":"카본","답":"y.md","통과":True}], {"gemini-neon"}, 타사필수=True); '
      + 'ag_opus=mod.독립눈목록([{"누가":"Opus (Antigravity CLI)","통과":False},{"누가":"Fable","통과":True},{"누가":"카본","통과":True}], {"gpt"}, 타사필수=True); '
      + 'print(json.dumps({'
      + '"같은답탈락유지": not all(x["통과"] for x in same_ans),'
      + '"같은답후속통과해소": all(x["통과"] for x in resolved_same_ans) and len(resolved_same_ans) == 2,'
      + '"타사같은답탈락유지": not all(x["통과"] for x in cross_company_same_ans),'
      + '"실행도구오푸스유지": not all(x["통과"] for x in ag_opus),'
      + '"flash네온신원": mod.눈신원("Flash와 네온"),'
      + '"아스트라모델": sorted(mod.문자열모델들("네온 + 아스트라")),'
      + '"영문and모델": sorted(mod.문자열모델들("Neon and Gemini")),'
      + '"무날짜그림컨셉": sorted(mod.콘티참여모델(sys.argv[2])),'
      + '"깨진컷미확인": mod.편집참여확인(sys.argv[3])[1],'
      + '"공동미정컷미확인": mod.편집참여확인(sys.argv[4])[1],'
      + '"쉼표미정미확인": mod.편집참여확인(sys.argv[5])[1],'
      + '"추론만미확인": mod.편집참여확인(sys.argv[6])[1],'
      + '"빈배열추론표기허용": not mod.편집참여확인(sys.argv[7])[1],'
      + '"괄호쉼표허용": not mod.미확인항목있음("네온 (본 계정, CLI)"),'
      + '"표식문자안전": not mod.미확인항목있음("네온 (\\uE0000\\uE001, \\uE00099\\uE001)"),'
      + '"구대본카본": sorted(mod.편집참여모델(sys.argv[8])),'
      + '"공동미정미확인": mod.미확인항목있음(["네온", "미정"])'
      + '}))',
      path.join(__dirname, '..', 'tools', '최상급대조.py'), 무날짜그림컨셉, 깨진컷편, 공동미정컷편, 쉼표미정편, 추론만편, 빈배열허용편, 구대본카본편,
    ], { encoding: 'utf8' });
    assert.equal(pyExtra.status, 0, pyExtra.stderr);
    const ex = JSON.parse(pyExtra.stdout.trim());
    assert.equal(ex.같은답탈락유지, true, '같은 답 파일의 최신 미상 Claude 탈락이 앞선 Opus 통과에 가려지지 않는다(GD1)');
    assert.equal(ex.같은답후속통과해소, true, '같은 답 파일의 앞선 미상 Claude 탈락은 더 나중 Opus 통과로 해소된다(#5)');
    assert.equal(ex.타사같은답탈락유지, true, '타사(GPT) 후속 통과가 같은 답 파일의 앞선 Claude 탈락을 해소하지 못한다(GF2)');
    assert.equal(ex.공동미정미확인, true, '공동 편집 목록의 미정 항목을 미확인으로 잡는다(GF3)');
    assert.equal(ex.실행도구오푸스유지, true, 'Opus (Antigravity CLI)의 탈락 신원이 유지된다(GD4)');
    assert.equal(ex.flash네온신원, '', 'Flash와 네온은 단일 신원으로 확정하지 않는다(GD3)');
    assert.deepEqual(ex.아스트라모델, ['gemini-neon', 'gpt'], '한글 아스트라 GPT 인식(GD6)');
    assert.deepEqual(ex.영문and모델, ['gemini-neon', 'gemini-unknown'], 'Neon and Gemini 분리(GD5)');
    assert.deepEqual(ex.무날짜그림컨셉, ['gemini-unknown', 'gpt'], '날짜 없는 그림 편도 컨셉 기본값 폴백 적용(D2)');
    assert.equal(ex.깨진컷미확인, true, 'null 컷만 있는 편 미확인 컷으로 처리(GD7/r3 CA2)');
    assert.equal(ex.공동미정컷미확인, true, '편 기본값이 있어도 컷 [네온, 미정] 단독 차단(r3 CA2/GA8)');
    assert.equal(ex.쉼표미정미확인, true, '쉼표 구분 공동 편집자 네온, 미정 차단(r3 CA1/GA2/A2)');
    assert.equal(ex.추론만미확인, true, '모델명 없는 추론 수준 표기(high / max) 차단(r3 GA3/A2)');
    assert.equal(ex.빈배열추론표기허용, true, '빈 배열 편집주전과 GPT 6.2 Sol · max 컷 허용(r3 CA2)');
    assert.equal(ex.괄호쉼표허용, true, '괄호 안 쉼표 설명(네온 (본 계정, CLI))은 미확인으로 오인하지 않는다(r4 GA5)');
    assert.equal(ex.표식문자안전, true, '사설 영역 표식 문자가 있어도 무한 반복·IndexError 없이 처리한다(r5 GA5)');
    assert.deepEqual(ex.구대본카본, ['gemini-carbon'], '구판 편집자 미기재 편에서도 대본작성자 카본 차단을 누락하지 않는다(GD8)');
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});


test('혼합 회차는 익명 영상과 모든 판을 직접 시청해 GPT 표를 적고 교체되거나 사라진 원본을 거부한다', 건너뜀, t => {
  const { d, 편, f } = 재료();
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 밖 = path.join(편, '검수', '최상급_영상');
  const 기준 = f('다른광고.mp4');
  fs.copyFileSync(f('최종.mp4'), 기준);
  const r = 돌리기('판', 편, '--우리', f('최종.mp4'), '--기준', 기준, f('기준2.png'), '--출력', 밖);
  assert.equal(r.status, 0, r.stderr);
  const 정답 = JSON.parse(fs.readFileSync(path.join(밖, '정답.json')));
  const 순서 = Object.keys(정답.판).sort((a, b) => Number(정답.판[b].누구 === '우리') - Number(정답.판[a].누구 === '우리')).join(',');
  const log = f('log.json');
  const run = () => spawnSync('python', ['-I', '-B', '-X', 'utf8', 도구, '눈gpt', 밖], { encoding: 'utf8', env: { ...process.env,
    SYNK_ASTRA_VIDEO_FAKE: path.resolve(__dirname, 'fixtures/astra-codex.cjs'), SYNK_ASTRA_VIDEO_FAKE_ALLOW: '1', ASTRA_TEST_LOG: log,
    ASTRA_TEST_REPLY: `1. 첫 장면의 빛\n순위: 비싸=${순서}; 다시=${순서}; AI=없음` } });
  const result = run();
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const sent = JSON.parse(fs.readFileSync(log));
  assert.deepEqual(sent.videos, Object.keys(정답.판).filter(k => 정답.판[k].종류 === '영상').sort().map(k => `판_${k}.mp4`));
  assert.deepEqual(sent.images, ['판_A.jpg', '판_B.jpg', '판_C.jpg']);
  assert.doesNotMatch(JSON.stringify(sent), /우리|다른광고|최종\.mp4|정답\.json/);
  assert.match(sent.input, /video_understanding.*오디오/s);
  assert.ok(sent.input.includes(fs.readFileSync(path.join(밖, '질문.md'), 'utf8').replace(/\r\n/g, '\n')));
  const 기록 = JSON.parse(fs.readFileSync(path.join(밖, '기록.json')));
  assert.equal(기록.눈[0].누가, 'gpt');
  assert.equal(기록.판지문, 정답.판지문);
  assert.ok(fs.readFileSync(path.join(밖, '답_gpt.md'), 'utf8').includes('순위:'));
  fs.unlinkSync(log);
  fs.appendFileSync(기준, '변조');
  assert.match(run().stderr, /원본 영상이 바뀌었다/);
  fs.unlinkSync(기준);
  assert.match(run().stderr, /원본 영상이 없/);
  assert.ok(!fs.existsSync(log));
});
