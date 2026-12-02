// 시험 도우미: 결정적인 시각과 id로 원장을 쌓는다.
import { appendEvent, createLedger } from '../src/index.mjs';

export function builder(origin = 'live') {
  let ledger = createLedger();
  let n = 0;
  const ts = () => `2026-12-02T10:${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}.000Z`;
  const api = {
    get ledger() { return ledger; },
    get events() { return ledger.events; },
    set ledger(l) { ledger = l; },
    add(type, payload, extra = {}) {
      n += 1;
      const res = appendEvent(ledger, { id: `${origin}-${n}`, type, origin, timestamp: ts(), payload, ...extra });
      ledger = res.ledger;
      return res;
    },
    nextStamp() { n += 1; return { id: `${origin}-${n}`, timestamp: ts(), origin }; },
    session(domain = 'work', character = 'mongle') { return api.add('session.started', { character, domain }); },
    context(topic, frustration = '', skillLevel = 'beginner') {
      return api.add('context.stated', { topic, frustration, skillLevel, inputMethod: 'text', capturedDate: '2026-12-02' });
    },
    present(roundId, roundIndex, axesA, axesB, { textA, textB, prediction } = {}) {
      const payload = {
        roundId,
        roundIndex,
        axis: 'x',
        optionA: { id: 'A', text: textA ?? `${roundId} 시안 A입니다. 결론부터 말합니다.`, axes: axesA },
        optionB: { id: 'B', text: textB ?? `${roundId} 시안 B입니다. 천천히 설명합니다.`, axes: axesB },
        displayOrder: ['A', 'B'],
      };
      if (prediction) payload.prediction = prediction;
      return api.add('ab.presented', payload);
    },
    choose(roundId, chosenId, rejectTags = [], note = '', missFollowupNote) {
      const payload = { roundId, chosenId, rejectTags, note };
      if (missFollowupNote !== undefined) payload.missFollowupNote = missFollowupNote;
      return api.add('ab.chosen', payload);
    },
    dilemma(dilemmaId, choiceId, note = '') {
      return api.add('dilemma.answered', { dilemmaId, axis: dilemmaId, choiceId, label: choiceId, shortRule: '', note });
    },
  };
  return api;
}

/** 세 라운드와 딜레마 셋을 모두 거친 표준 세션. */
export function standardSession(origin = 'live') {
  const b = builder(origin);
  b.session('work');
  b.context('신제품 출시 보도자료 쓰기', '첫 문단이 늘 막막해요');
  b.present('r1', 1, { directness: 1 }, { warmth: 1 });
  b.choose('r1', 'A', ['cliche_intro'], '');
  b.present('r2', 2, { evidence: 1 }, { conciseness: 1 });
  b.choose('r2', 'B', ['too_long']);
  b.present('r3', 3, { directness: 1, evidence: 1 }, { warmth: 1, conciseness: 1 }, {
    prediction: { sealed: true, pick: 'A', scoreDiff: 0.2, rationale: '시험' },
  });
  b.choose('r3', 'B');
  b.dilemma('dilemma_speed_quality', 'speed');
  b.dilemma('dilemma_collab_mode', 'teacher');
  b.dilemma('dilemma_voice_format', 'single');
  return b;
}
