import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AXES, CHARACTERS, DILEMMAS, DILEMMA_IDS, DOMAINS, GENIE_MODES, LAYERS, REJECT_TAGS, validateEvent, findForbiddenFields,
  containsMascotVoice, clipExcerpt,
} from '../src/index.mjs';

const ok = (over = {}) => ({
  id: 'e1', seq: 1, schemaVersion: 1, origin: 'live', timestamp: '2026-12-02T10:00:00.000Z',
  type: 'session.started', source: 'declared', payload: { character: 'mongle', domain: 'work' }, ...over,
});

test('6개 층은 확정 중요도 순서를 지킨다', () => {
  assert.deepEqual([...LAYERS], ['exemplars', 'philosophy', 'context', 'styleRules', 'collaboration', 'voice']);
});

test('축 5개, 분야 3개, 모드 4개, 캐릭터 3개가 정의된다', () => {
  assert.deepEqual([...AXES], ['directness', 'warmth', 'evidence', 'boldness', 'conciseness']);
  assert.deepEqual([...DOMAINS], ['work', 'creative', 'growth']);
  assert.deepEqual([...GENIE_MODES], ['teacher', 'friend', 'comforter', 'pet']);
  assert.deepEqual([...CHARACTERS], ['mongle', 'kkamong', 'marine']);
});

test('공통 필드를 모두 갖춘 사건은 통과한다', () => {
  assert.deepEqual(validateEvent(ok()), { ok: true, errors: [] });
});

test('공통 필드가 빠지거나 틀리면 거부한다', () => {
  for (const bad of [
    { id: '' }, { seq: 0 }, { schemaVersion: 2 }, { origin: 'prod' }, { timestamp: 'nope' },
    { type: 'unknown.type' }, { source: 'guess' }, { payload: null },
  ]) {
    assert.equal(validateEvent(ok(bad)).ok, false, JSON.stringify(bad));
  }
  assert.equal(validateEvent(ok({ type: 'memory.retracted', source: 'declared', payload: { targetLayer: 'voice', canonicalKey: 'k' } })).ok, false);
});

test('나이·성별·국적 칸은 깊은 곳에 있어도 거부한다', () => {
  for (const key of ['age', 'Gender', 'nationality', '나이', '성별', '국적', 'birth_year']) {
    const e = ok({ type: 'context.stated', payload: { topic: 't', extra: { [key]: 'x' } } });
    const r = validateEvent(e);
    assert.equal(r.ok, false, key);
    assert.match(r.errors.join(), /나이·성별·국적/);
  }
  assert.deepEqual(findForbiddenFields({ stage: 1, page: 2, message: 'age 30' }), []);
});

test('기각 태그 사전은 「~ 대신 ~한다 (이유)」 꼴과 완결된 짧은 꼴을 가진다', () => {
  assert.ok(Object.keys(REJECT_TAGS).length >= 10);
  for (const [tag, def] of Object.entries(REJECT_TAGS)) {
    assert.match(def.ruleText, /대신 .+다 \(.+\)$/, tag);
    assert.match(def.shortText, /다\.$/, tag);
    assert.ok(def.shortText.length <= 60, tag);
    assert.equal(containsMascotVoice(def.ruleText + def.shortText), false, tag);
  }
  assert.equal(REJECT_TAGS.cliche_intro.shortText, '뻔한 서론 없이 첫 문장에 핵심 결론부터 쓴다.');
});

test('3막 딜레마 3개는 각자 한 축만 묻고 층이 정해져 있다', () => {
  assert.deepEqual([...DILEMMA_IDS], ['dilemma_speed_quality', 'dilemma_collab_mode', 'dilemma_voice_format']);
  assert.equal(DILEMMAS.dilemma_speed_quality.layer, 'philosophy');
  assert.equal(DILEMMAS.dilemma_collab_mode.layer, 'collaboration');
  assert.equal(DILEMMAS.dilemma_voice_format.layer, 'voice');
  for (const d of Object.values(DILEMMAS)) {
    assert.equal(typeof d.axis, 'string');
    const dims = new Set(d.options.map((o) => o.dimension.name));
    assert.equal(dims.size, 1, `${d.id}는 한 축만`);
    for (const o of d.options) {
      assert.match(o.ruleText, /대신 .+다 \(.+\)$/);
      assert.equal(containsMascotVoice(o.ruleText + o.shortText), false);
    }
  }
});

test('딜레마 답은 알려진 보기만 받는다', () => {
  const base = { type: 'dilemma.answered', source: 'declared' };
  assert.equal(validateEvent(ok({ ...base, payload: { dilemmaId: 'dilemma_voice_format', choiceId: 'single' } })).ok, true);
  assert.equal(validateEvent(ok({ ...base, payload: { dilemmaId: 'dilemma_voice_format', choiceId: 'teacher' } })).ok, false);
});

test('블라인드 증명 사건은 좌우 배치와 choseGenie가 맞아야 한다', () => {
  const p = { proofId: 'p1', taskPrompt: 't', leftSource: 'genie', chosenSide: 'left', choseGenie: true, blind: true, pairOrigin: 'live', revisionCount: 0 };
  assert.equal(validateEvent(ok({ type: 'proof.judged', source: 'observed', payload: p })).ok, true);
  assert.equal(validateEvent(ok({ type: 'proof.judged', source: 'observed', payload: { ...p, choseGenie: false } })).ok, false);
  assert.equal(validateEvent(ok({ type: 'proof.judged', source: 'observed', payload: { ...p, blind: false } })).ok, false);
});

test('발췌는 160자를 넘지 않고 가능하면 문장 끝에서 자른다', () => {
  const s = '첫 문장은 이렇게 끝난다. '.repeat(20);
  const c = clipExcerpt(s, 160);
  assert.ok([...c].length <= 160);
  assert.match(c, /끝난다\.$/);
  const noStop = '가나다라마바사 '.repeat(40);
  const c2 = clipExcerpt(noStop, 160);
  assert.ok([...c2].length <= 160);
  assert.match(c2, /…$/);
});
