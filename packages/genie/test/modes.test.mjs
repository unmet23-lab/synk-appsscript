import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CHARACTERS, EXPRESSION_MAP, MONGLE_EXPRESSIONS, STAGES, allExpressionFiles, allSpeechLines, detectDistress, foldEvents,
  getGenieSpeech, selectGenieMode,
} from '../src/index.mjs';
import { standardSession, builder } from './helpers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const FACE_DIR = join(ROOT, 'docs/캐릭터/화면_1024');
const OPTIMISM = ['곧', '내일', '다음엔', '쉬워질', '금방', '괜찮아질', '잘될', '잘 될'];

test('몽글 표정은 설계의 9종 그대로다', () => {
  assert.deepEqual([...MONGLE_EXPRESSIONS], ['본체', '궁금함', '집중', '눈웃음', '응원', '감동', '놀람', '안도', '별눈']);
});

test('세 캐릭터의 표정 파일이 docs/캐릭터/화면_1024에 실제로 있다', () => {
  const onDisk = new Set(readdirSync(FACE_DIR));
  const files = allExpressionFiles();
  assert.equal(files.length, 27);
  for (const f of files) assert.ok(onDisk.has(f), `없는 파일: ${f}`);
  for (const c of CHARACTERS) {
    for (const key of MONGLE_EXPRESSIONS) assert.ok(EXPRESSION_MAP[c][key], `${c} ${key}`);
  }
});

test('모든 단계 대사의 표정 경로가 실제 파일을 가리킨다', () => {
  for (const c of CHARACTERS) {
    for (const stage of STAGES) {
      const s = getGenieSpeech(c, stage);
      assert.ok(existsSync(join(ROOT, s.expressionPath)), `${c} ${stage} ${s.expressionPath}`);
      assert.ok(s.text.length > 0);
    }
  }
});

test('몽글 대사는 물음표나 느낌표가 있고 금지어를 쓰지 않는다', () => {
  for (const { text, stage } of allSpeechLines().filter((l) => l.character === 'mongle')) {
    assert.match(text, /[!?]/, `${stage}: ${text}`);
    for (const bad of ['안 돼', '싫어', '틀렸어', '몰라']) assert.ok(!text.includes(bad), `${stage}: ${text}`);
  }
  assert.equal(getGenieSpeech('mongle', 'predictionMiss').text, '어? 내가 빗나갔네! 저쪽에서 뭐가 더 끌렸어?');
});

test('까몽 대사는 자기를 말하고, 마린 대사는 느낌표와 물음표가 없다', () => {
  for (const { text, stage } of allSpeechLines().filter((l) => l.character === 'kkamong')) {
    assert.match(text, /이 몸|나|내/, `${stage}: ${text}`);
  }
  for (const { text, stage } of allSpeechLines().filter((l) => l.character === 'marine')) {
    assert.doesNotMatch(text, /[!?]/, `${stage}: ${text}`);
    assert.match(text, /[.…]$/, `${stage}: ${text}`);
  }
});

test('깊은 지침 신호는 위로 모드의 공감에 머무는 분기로 간다', () => {
  const m = selectGenieMode(null, { text: '요즘 번아웃이라 다 포기하고 싶어' });
  assert.deepEqual([m.mode, m.branch], ['comforter', 'stay']);
  for (const c of CHARACTERS) {
    const s = getGenieSpeech(c, 'abIntro', m);
    // 1라운드 도착은 공감과 지금 할 일을 함께 담은 위로용 안내로 바뀐다.
    assert.equal(s.stage, 'comfortAbIntro');
    assert.equal(getGenieSpeech(c, 'greeting', m).stage, 'comfortStay');
    for (const w of OPTIMISM) assert.ok(!s.text.includes(w), `${c}: ${s.text}`);
  }
  for (const { text, character } of allSpeechLines().filter((l) => l.stage === 'comfortStay')) {
    for (const w of OPTIMISM) assert.ok(!text.includes(w), `${character}: ${text}`);
  }
});

test('가벼운 막막함은 공감 뒤 조심스럽게 앞을 보고, 위로를 고른 사람은 공감에 머문다', () => {
  const plain = selectGenieMode(null, { frustration: '첫 문단이 늘 막막해요' });
  assert.deepEqual([plain.mode, plain.branch], ['comforter', 'gentle_lift']);
  assert.equal(getGenieSpeech('mongle', 'greeting', plain).text, '그랬구나… 막막했겠다. 하나씩 천천히 같이 풀어 볼까?');
  const b = builder();
  b.dilemma('dilemma_collab_mode', 'comforter');
  const comfortFirst = selectGenieMode(foldEvents(b.events), { frustration: '첫 문단이 늘 막막해요' });
  assert.equal(comfortFirst.branch, 'stay');
  assert.equal(detectDistress('오늘 점심 뭐 먹지'), 'none');
});

test('신호가 없으면 선언한 협업 방식으로, 기다리는 단계에서는 펫 모드로 간다', () => {
  const teacher = foldEvents(standardSession().events);
  assert.equal(selectGenieMode(teacher, { text: '보도자료 첫 문단 봐 줘' }).mode, 'teacher');
  assert.equal(selectGenieMode(null, {}).mode, 'friend');
  assert.equal(selectGenieMode(teacher, { stage: 'loading' }).mode, 'pet');
  assert.equal(selectGenieMode(teacher, { explicitMode: 'pet' }).mode, 'pet');
});

test('알 수 없는 캐릭터나 단계는 오류를 낸다', () => {
  assert.throws(() => getGenieSpeech('pikachu', 'greeting'));
  assert.throws(() => getGenieSpeech('mongle', 'nope'));
});
