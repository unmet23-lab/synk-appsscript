import test from 'node:test';
import assert from 'node:assert/strict';
import { StoryGame, LEGACY_ACTOR, migrateLegacyActors, migrateNote } from './core.mjs';
import { EPISODE, INITIAL_SCENE, ACTOR_IDS, PROP_IDS, DESTINATION_IDS, STORY_VERSION } from './story.mjs';
import { VOICE_LINES, VOICE_LINE_BY_ID, voiceForDialogue, voiceForMission } from './voice-lines.mjs';

function reachPlay(game) {
  let remaining = 100;
  while (game.phase !== 'play' && remaining-- > 0) assert.equal(game.advance(), true);
  assert.equal(game.phase, 'play');
  return game;
}
function place(game, mission, changes = {}) {
  assert.equal(game.selectActor(changes.actor ?? mission.actor), true);
  assert.equal(game.selectObject(changes.object ?? mission.object), true);
  return game.place(changes.destination ?? mission.destination);
}
function finishStory(game) {
  for (const act of EPISODE.acts) {
    reachPlay(game);
    assert.equal(game.currentAct.id, act.id);
    for (const mission of act.missions) assert.equal(place(game, mission).correct, true);
    assert.equal(game.phase, 'outro');
    while (game.phase === 'outro') game.advance();
  }
  assert.equal(game.phase, 'ending');
  return game;
}

test('authored items have valid scene IDs, one object each, and explicit existing sequence requirements', () => {
  const all = [...EPISODE.acts.flatMap(act => act.missions), ...EPISODE.review];
  assert.equal(new Set(all.map(mission => mission.id)).size, all.length);
  for (const group of [...EPISODE.acts.map(act => act.missions), EPISODE.review]) {
    assert.equal(new Set(group.map(mission => mission.object)).size, group.length);
    for (const mission of group) {
      assert.ok(ACTOR_IDS.includes(mission.actor));
      assert.ok(PROP_IDS.includes(mission.object));
      assert.ok(DESTINATION_IDS.includes(mission.destination));
      assert.ok(mission.text.length && mission.skill.length && mission.explanation.length);
      for (const required of mission.requires ?? []) assert.ok(group.some(item => item.id === required && item.id !== mission.id));
    }
  }
  assert.equal(EPISODE.acts.length, 3);
  assert.equal(EPISODE.review.length, 3);
});

test('dialogue cannot skip a play phase and independent tasks work in either order', () => {
  const game = reachPlay(new StoryGame());
  assert.equal(game.advance(), false);
  const [snacks, paper] = game.missions;
  assert.equal(place(game, paper).correct, true);
  assert.equal(game.phase, 'play');
  assert.equal(place(game, snacks).actComplete, true);
  assert.equal(game.phase, 'outro');
  assert.deepEqual(game.completedIds, [paper.id, snacks.id]);
});

test('wrong actor really moves the prop; undo preserves first failure and retry facts', () => {
  const game = reachPlay(new StoryGame());
  const mission = game.missions[0];
  const result = place(game, mission, { actor: 'noya' });
  assert.equal(result.kind, 'actor');
  assert.equal(result.correct, false);
  assert.equal(game.scene.snacks, 'box');
  assert.deepEqual(game.completedIds, []);
  assert.equal(game.records[0].firstCorrect, false);
  assert.equal(game.undo(), true);
  assert.equal(game.scene.snacks, 'table');
  assert.equal(game.records[0].attempts, 1);
  assert.equal(place(game, mission).correct, true);
  assert.equal(game.records[0].firstCorrect, false);
  assert.equal(game.records[0].attempts, 2);
  assert.equal(game.records[0].corrected, true);
});

test('paper thrown away has story feedback and can be retrieved by another move', () => {
  const game = reachPlay(new StoryGame());
  const mission = game.missions[1];
  const failure = place(game, mission, { destination: 'bin' });
  assert.match(failure.message, /잠깐/);
  assert.equal(game.scene.paper, 'bin');
  assert.equal(place(game, mission).correct, true);
  assert.equal(game.scene.paper, 'drawer');
  assert.equal(game.records[0].firstCorrect, false);
});

test('an unrelated object movement is reversible without diagnosing an arbitrary reading item', () => {
  const game = reachPlay(new StoryGame());
  const result = place(game, game.missions[0], { object: 'flowers', destination: 'bin' });
  assert.equal(result.kind, 'object');
  assert.equal(game.scene.flowers, 'bin');
  assert.equal(game.records.length, 0);
  assert.equal(game.events[0].type, 'extra-move');
  assert.equal(game.undo(), true);
  assert.equal(game.scene.flowers, INITIAL_SCENE.flowers);
});

test('sequence is checked from the text even when the final location is correct', () => {
  const game = reachPlay(new StoryGame());
  for (const mission of game.missions) place(game, mission);
  while (game.phase === 'outro') game.advance();
  reachPlay(game);
  const [flowers, letter] = game.missions;
  const result = place(game, letter);
  assert.equal(result.correct, false);
  assert.equal(result.kind, 'order');
  assert.equal(game.scene.letter, 'board');
  assert.match(result.message, /먼저.*꽃.*그다음.*편지/);
  assert.equal(game.records.find(record => record.id === letter.id).firstCorrect, false);
  assert.equal(place(game, flowers).correct, true);
  assert.equal(game.completedIds.includes(letter.id), false);
  assert.equal(game.records.find(record => record.id === letter.id).completed, false);
  assert.equal(game.phase, 'play');
  assert.equal(place(game, letter).actComplete, true);
});

test('help before the first answer is distinguishable from help after a first answer', () => {
  const game = reachPlay(new StoryGame());
  const [snacks, paper] = game.missions;
  assert.equal(game.help(snacks.id).kind, 'help');
  place(game, snacks);
  const first = game.records.find(record => record.id === snacks.id);
  assert.equal(first.firstCorrect, true);
  assert.equal(first.helpBeforeFirst, true);
  assert.equal(first.firstHelpUsed, true);
  place(game, paper, { destination: 'bin' });
  game.help(paper.id);
  place(game, paper);
  const second = game.records.find(record => record.id === paper.id);
  assert.equal(second.firstCorrect, false);
  assert.equal(second.helpBeforeFirst, false);
  assert.equal(second.firstHelpUsed, false);
  assert.equal(second.helpUsed, true);
  assert.equal(second.corrected, true);
});

test('undo of the last successful action reopens play while keeping its original first answer', () => {
  const game = reachPlay(new StoryGame());
  const [first, second] = game.missions;
  place(game, first);
  place(game, second);
  assert.equal(game.phase, 'outro');
  assert.equal(game.undo(), true);
  assert.equal(game.phase, 'play');
  assert.equal(game.completedIds.includes(second.id), false);
  const record = game.records.find(item => item.id === second.id);
  assert.equal(record.firstCorrect, true);
  assert.equal(record.completed, false);
  assert.equal(record.undoneCount, 1);
  place(game, second);
  assert.equal(record.attempts, 2);
  assert.equal(record.corrected, false);
});

test('a completed task moved wrongly reopens its completion and the correction is recorded', () => {
  const game = reachPlay(new StoryGame());
  const mission = game.missions[0];
  place(game, mission);
  const ignoredRepeat = place(game, mission);
  assert.equal(ignoredRepeat.kind, 'already');
  assert.equal(game.records[0].attempts, 1);
  place(game, mission, { destination: 'bin' });
  assert.equal(game.completedIds.includes(mission.id), false);
  assert.equal(game.records[0].completed, false);
  place(game, mission);
  assert.equal(game.records[0].firstCorrect, true);
  assert.equal(game.records[0].corrected, true);
});

test('the complete story leads to three new reading items and a separate review result', () => {
  const game = finishStory(new StoryGame());
  const endingScene = { ...game.scene };
  while (game.phase === 'ending') game.advance();
  assert.equal(game.phase, 'review');
  assert.deepEqual(game.scene, endingScene);
  const [snacks, paper, cake] = game.missions;
  assert.equal(game.currentAct.id, 'review');
  assert.equal(place(game, paper).correct, true);
  assert.equal(place(game, snacks).correct, true);
  assert.equal(place(game, cake).actComplete, true);
  assert.equal(game.phase, 'complete');
  assert.equal(game.records.filter(record => record.mode === 'story').length, 6);
  assert.equal(game.records.filter(record => record.mode === 'review').length, 3);
  assert.equal(game.advance(), false);
  assert.equal(game.undo(), true);
  assert.equal(game.phase, 'review');
});

test('missionsAhead counts the requests this round can still ask — the set length the Atlas new path passes', () => {
  const ids = game => game.missionsAhead().map(m => m.id);
  const story = [...EPISODE.acts.flatMap(act => act.missions), ...EPISODE.review].map(m => m.id);
  const game = new StoryGame();
  assert.deepEqual(ids(game), story, 'a fresh story asks 9 in scene order');
  reachPlay(game);
  assert.equal(game.missionsAhead().length, 9);
  for (const mission of EPISODE.acts[0].missions) place(game, mission);
  assert.equal(game.phase, 'outro');
  assert.deepEqual(ids(game), story, 'the outro still counts its scene — undo reopens it');
  while (game.phase === 'outro') game.advance();
  assert.deepEqual(ids(game), story.slice(2));
  const ending = finishStory(new StoryGame());
  assert.deepEqual(ids(ending), EPISODE.review.map(m => m.id));
  ending.startReview();
  assert.equal(ending.missionsAhead().length, 3);
  for (const mission of EPISODE.review) place(ending, mission);
  assert.equal(ending.phase, 'complete');
  assert.deepEqual(ids(ending), []);
  // Assigned rounds are shorter: only the scenes holding the reading, and the review only when assigned.
  const one = new StoryGame(); one.startPractice([EPISODE.acts[1].missions[1].id]);
  assert.deepEqual(ids(one), EPISODE.acts[1].missions.map(m => m.id));
  const apart = new StoryGame(); apart.startPractice([EPISODE.acts[0].missions[0].id, EPISODE.acts[2].missions[0].id]);
  assert.deepEqual(ids(apart), [...EPISODE.acts[0].missions, ...EPISODE.acts[2].missions].map(m => m.id));
  const withReview = new StoryGame(); withReview.startPractice([EPISODE.acts[1].missions[0].id, EPISODE.review[0].id]);
  assert.deepEqual(ids(withReview), [...EPISODE.acts[1].missions, ...EPISODE.review].map(m => m.id));
  const reviewOnly = new StoryGame(); reviewOnly.startPractice([EPISODE.review[2].id]);
  assert.deepEqual(ids(reviewOnly), EPISODE.review.map(m => m.id));
  // The count matches what the round really asks: walk the assigned round and collect each scene's requests.
  const walk = new StoryGame(); walk.startPractice([EPISODE.acts[0].missions[1].id, EPISODE.acts[2].missions[1].id, EPISODE.review[1].id]);
  const expected = ids(walk), asked = [];
  while (walk.phase !== 'complete') {
    if (['play', 'review'].includes(walk.phase)) {
      asked.push(...walk.missions.map(m => m.id));
      for (const mission of walk.missions) place(walk, mission);
    } else walk.advance();
  }
  assert.deepEqual(asked, expected);
});

test('new review text rejects the memorized actor or location from the first scene', () => {
  const game = finishStory(new StoryGame());
  game.startReview();
  const mission = game.missions[0];
  const oldMission = EPISODE.acts[0].missions[0];
  assert.notEqual(mission.actor, oldMission.actor);
  assert.notEqual(mission.destination, oldMission.destination);
  assert.equal(place(game, mission, { actor: oldMission.actor, destination: oldMission.destination }).correct, false);
  assert.equal(place(game, mission).correct, true);
  assert.equal(game.records.find(record => record.id === mission.id).firstCorrect, false);
});

test('serialized progress restores dialogue, help, wrong moves, selection, records and undo', () => {
  const game = reachPlay(new StoryGame());
  const mission = game.missions[0];
  game.help(mission.id);
  place(game, mission, { destination: 'bin' });
  game.selectObject('paper');
  const saved = JSON.parse(JSON.stringify(game.snapshot()));
  const restored = new StoryGame();
  assert.equal(restored.restore(saved), true);
  assert.deepEqual(restored.snapshot(), saved);
  assert.equal(restored.undo(), true);
  assert.equal(restored.scene.snacks, 'table');
  assert.equal(restored.records[0].firstCorrect, false);
  assert.equal(restored.records[0].helpBeforeFirst, true);
  restored.restart();
  assert.equal(restored.phase, 'opening');
  assert.equal(restored.actor, null);
  assert.equal(restored.held, null);
  assert.deepEqual(restored.scene, INITIAL_SCENE);
  assert.deepEqual(restored.records, []);
  assert.equal(restored.canUndo, false);
});

test('corrupt or incompatible saved state cannot erase valid live progress', () => {
  const game = reachPlay(new StoryGame());
  place(game, game.missions[0]);
  const before = game.snapshot();
  for (const mutate of [
    saved => { saved.storyVersion = 'old'; },
    saved => { saved.scene.snacks = 'unknown'; },
    saved => { saved.phase = 'complete'; },
    saved => { saved.records[0].firstCorrect = false; },
    saved => { saved.history[0].phase = 'opening'; },
    saved => { saved.records = []; },
    saved => { saved.records = [null]; },
    saved => { saved.history = [null]; },
  ]) {
    const saved = JSON.parse(JSON.stringify(before));
    mutate(saved);
    assert.equal(game.restore(saved), false);
    assert.deepEqual(game.snapshot(), before);
  }
});

test('every valid dialogue and action phase can be restored as local progress', () => {
  const game = new StoryGame();
  let step = 0;
  while (game.phase !== 'complete' && step++ < 150) {
    const restored = new StoryGame();
    assert.equal(restored.restore(game.snapshot()), true, `${game.phase}, act ${game.actIndex}, line ${game.dialogueIndex}`);
    assert.deepEqual(restored.snapshot(), game.snapshot());
    if (game.phase === 'play' || game.phase === 'review') {
      const mission = game.missions.find(item => !game.completedIds.includes(item.id));
      place(game, mission);
    } else game.advance();
  }
  assert.equal(game.phase, 'complete');
  const restored = new StoryGame();
  assert.equal(restored.restore(game.snapshot()), true);
  assert.deepEqual(restored.snapshot(), game.snapshot());
});

test('semantic speech before the first answer is separate from the written explanation help', () => {
  const game = reachPlay(new StoryGame());
  const mission = game.missions[0];
  assert.deepEqual(game.markAudioHelp(mission.id, { source: 'mission', voiceId: `mission-${mission.id}` }), [mission.id]);
  const record = game.records[0];
  assert.equal(record.helpUsed, false);
  assert.equal(record.helpBeforeFirst, false);
  assert.equal(record.audioBeforeFirst, true);
  assert.equal(place(game, mission).correct, true);
  assert.equal(record.firstCorrect, true);
  assert.equal(record.firstHelpUsed, false);
  assert.equal(record.firstAudioHelpUsed, true);
  assert.equal(record.responses[0].audioHelpUsed, true);
  assert.equal(record.responses[0].helpUsed, false);
  assert.deepEqual(record.audioHelps[0], { source: 'mission', voiceId: `mission-${mission.id}`, beforeFirst: true, afterAttempts: 0 });
});

test('speech after the first answer never retroactively changes that answer independence', () => {
  const game = reachPlay(new StoryGame());
  const mission = game.missions[0];
  place(game, mission);
  const record = game.records[0];
  game.markAudioHelp(mission.id, { source: 'feedback', voiceId: `feedback-${mission.id}-success` });
  assert.equal(record.audioHelpUsed, true);
  assert.equal(record.audioBeforeFirst, false);
  assert.equal(record.firstAudioHelpUsed, false);
  assert.equal(record.responses[0].audioHelpUsed, false);
  assert.equal(game.undo(), true);
  place(game, mission);
  assert.equal(record.responses[1].audioHelpUsed, true);
  assert.equal(record.firstAudioHelpUsed, false);
});

test('intro speech maps task clues, while an empty mapping cannot mark every visible item', () => {
  const game = new StoryGame();
  while (game.phase === 'opening') game.advance();
  game.advance();
  game.advance();
  assert.equal(game.phase, 'intro');
  const line = game.currentVoiceLine;
  assert.equal(line.id, 'dialogue-cleanup-intro-03');
  assert.deepEqual(line.assistanceMissionIds, ['cleanup-paper']);
  assert.deepEqual(game.markAudioHelp(line.assistanceMissionIds, { source: 'dialogue', voiceId: line.id }), ['cleanup-paper']);
  assert.equal(game.records[0].audioBeforeFirst, true);
  assert.equal(game.records.some(record => record.id === 'cleanup-snacks'), false);
  assert.deepEqual(game.markAudioHelp([], { source: 'dialogue' }), []);
  assert.deepEqual(game.markAudioHelp(['unknown'], { source: 'mission' }), []);
});

test('visible unfinished speech marking deduplicates IDs and preserves aid through save/undo/restart', () => {
  const game = reachPlay(new StoryGame());
  const [first, second] = game.missions;
  place(game, first);
  assert.deepEqual(game.markAudioHelp(), [second.id]);
  assert.deepEqual(game.markAudioHelp([second.id, second.id], { source: 'explanation', voiceId: `help-${second.id}` }), [second.id]);
  const record = game.records.find(item => item.id === second.id);
  assert.equal(record.audioHelpCount, 2);
  assert.equal(record.helpUsed, false);
  place(game, second, { destination: 'bin' });
  const restored = new StoryGame();
  assert.equal(restored.restore(game.snapshot()), true);
  assert.equal(restored.undo(), true);
  assert.equal(restored.records.find(item => item.id === second.id).audioBeforeFirst, true);
  restored.restart();
  assert.deepEqual(restored.records, []);
});

test('the fixed voice text catalogue covers every authored line and runtime feedback combination', () => {
  assert.equal(new Set(VOICE_LINES.map(line => line.id)).size, VOICE_LINES.length);
  assert.ok(VOICE_LINES.length <= 168);
  for (const [phase, actId, dialogue] of [
    ['opening', null, EPISODE.opening], ['ending', null, EPISODE.ending],
    ...EPISODE.acts.flatMap(act => [['intro', act.id, act.intro], ['outro', act.id, act.outro]]),
  ]) {
    dialogue.forEach((line, index) => {
      const spoken = voiceForDialogue(phase, actId, index);
      assert.equal(spoken.text, line.text);
      assert.equal(spoken.speaker, line.speaker);
    });
  }
  const validate = result => {
    const line = VOICE_LINE_BY_ID[result.voiceId];
    assert.ok(line, result.voiceId);
    assert.equal(result.message, line.text);
    assert.equal(result.speaker, line.speaker);
  };
  const game = new StoryGame();
  validate(game.place('box'));
  for (let group = 0; group < 4; group += 1) {
    if (group < 3) reachPlay(game);
    else while (game.phase === 'ending') game.advance();
    const snapshot = game.snapshot();
    validate(game.place('box'));
    validate(game.place('unknown'));
    for (const mission of game.missions) {
      assert.equal(voiceForMission(mission.id).text, mission.text);
      assert.equal(voiceForMission(mission.id, 'explanation').text, mission.explanation);
      validate(game.help(mission.id));
    }
    for (const actor of ACTOR_IDS) for (const object of PROP_IDS) for (const destination of DESTINATION_IDS) {
      const trial = new StoryGame();
      assert.equal(trial.restore(snapshot), true);
      trial.selectActor(actor);
      trial.selectObject(object);
      validate(trial.place(destination));
    }
    for (const mission of game.missions) validate(place(game, mission));
    if (group < 3) while (game.phase === 'outro') game.advance();
  }
  assert.equal(game.phase, 'complete');
});

test('character speech in the text master keeps the three distinct voices and removes broken syllables', () => {
  for (const line of VOICE_LINES) {
    assert.doesNotMatch(line.text, /[가-힣][ㄱ-ㅎ](?:…|$)/);
    const sentences = line.text.split(/[.?!…]+/).map(part => part.trim()).filter(Boolean);
    // 유주: 포근한 해요체로만 말하고, 재촉하거나 목소리를 높이지 않는다.
    if (line.speaker === 'yuzu') {
      for (const sentence of sentences) assert.match(sentence, /[요죠]$/, `${line.id}: ${sentence}`);
      assert.doesNotMatch(line.text, /[!！]|빨리|얼른|당장|밤새/, line.id);
    }
    if (line.speaker === 'mongle') assert.match(line.text, /[!?！？]/);
    // 노야: 호들갑 없는 나른한 반말. 앞 감탄이나 여운 있는 어미, 「내가」 가운데 하나는 늘 있다.
    if (line.speaker === 'noya') {
      for (const sentence of sentences) assert.doesNotMatch(sentence, /(?:[요죠]|니다)$/, `${line.id}: ${sentence}`);
      assert.doesNotMatch(line.text, /[!！]|우와|최고야|대박|시끄러워/, line.id);
      assert.match(line.text, /^(?:어머,|음…|후후,|뭐…)|내가|네[.?]|지[.?]|잖아/, line.id);
    }
  }
});

test('every sentence puts the particles of a name without a final consonant after 유주 and 노야', () => {
  const texts = [...VOICE_LINES.map(line => line.text), EPISODE.title, EPISODE.subtitle, ...EPISODE.acts.flatMap(act => [act.title, act.subtitle])];
  // 받침 없는 이름: 는 · 가 · 를 · 와 · 로 · 야 · 예요 · 라고. 은 · 이 · 을 · 과 · 으로 · 아 · 이에요 · 이라고는 오지 않는다.
  for (const text of texts) assert.doesNotMatch(text, /(?:유주|노야)(?:은|을|과|으로|아|이에요|이라고|이랑|이(?=[\s,.!?…]|$))/, text);
  const named = texts.join('\n').match(/(?:유주|노야)[가-힣]*/g);
  assert.ok(named.length > 20);
  for (const word of named) assert.match(word, /^(?:유주|노야)(?:는|가|를|와|로|야|예요|라고)$/, word);
});

// 2026-12-17 전 저장본: 친구 id가 marin · kkamong이었다. 이야기 판본과 부탁 id는 그대로라 진행이 이어져야 한다.
function asLegacySave(snapshot) {
  const old = Object.fromEntries(Object.entries(LEGACY_ACTOR).filter(([id]) => id !== 'marine').map(([id, now]) => [now, id]));
  return JSON.parse(JSON.stringify(snapshot), (key, value) => (key === 'actor' && old[value]) || value);
}

test('a save made with the former friend ids keeps every answer, mistake and undo under the new ids', () => {
  const game = reachPlay(new StoryGame());
  const [snacks, paper] = game.missions;
  place(game, snacks, { actor: 'noya' });
  place(game, paper, { destination: 'bin' });
  place(game, snacks, { object: 'flowers', destination: 'bin' });
  game.undo();
  game.help(paper.id);
  place(game, snacks);
  game.selectActor('noya');
  const now = game.snapshot(), legacy = asLegacySave(now), before = JSON.stringify(legacy);
  assert.equal(legacy.storyVersion, STORY_VERSION);
  assert.equal(legacy.actor, 'kkamong');
  assert.doesNotMatch(before, /"actor":"(?:yuzu|noya)"/);
  const restored = new StoryGame();
  assert.equal(restored.restore(legacy), true);
  assert.deepEqual(restored.snapshot(), now);
  assert.equal(JSON.stringify(legacy), before, 'the saved copy itself is left as it was');
  // 되돌리기도 새 id로 이어지고, 남은 부탁을 끝까지 할 수 있다.
  assert.equal(restored.undo(), true);
  assert.ok(ACTOR_IDS.includes(restored.actor));
  assert.equal(place(restored, snacks).correct, true);
  assert.equal(place(restored, paper).actComplete, true);
});

test('only the former friend ids are translated; other unknown friends and story versions are still refused', () => {
  const snapshot = reachPlay(new StoryGame()).snapshot();
  for (const [old, now] of Object.entries(LEGACY_ACTOR)) {
    const game = new StoryGame();
    assert.equal(game.restore({ ...snapshot, actor: old }), true, old);
    assert.equal(game.actor, now);
  }
  for (const actor of ['mongle', 'teacher', 'constructor', '', 3]) assert.equal(new StoryGame().restore({ ...snapshot, actor }), false, String(actor));
  assert.equal(new StoryGame().restore({ ...snapshot, actor: 'marin', storyVersion: 'classroom-birthday-1' }), false);
  for (const broken of [null, undefined, 'save', [], { ...snapshot, records: [null] }, { ...snapshot, history: [null] }]) {
    assert.doesNotThrow(() => migrateLegacyActors(broken));
    assert.equal(new StoryGame().restore(broken), false);
  }
});

test('saved notebook lines are reread from the present text master', () => {
  const line = VOICE_LINE_BY_ID['dialogue-opening-05'];
  assert.equal(line.speaker, 'yuzu');
  assert.deepEqual(migrateNote({ speaker: 'marin', text: '옛 글', voiceId: line.id, key: 'opening:0:4' }), { speaker: 'yuzu', text: line.text, voiceId: line.id, key: 'opening:0:4' });
  // 음성 id가 없던 줄은 글을 두고 화자만 옮긴다.
  for (const [old, now] of Object.entries(LEGACY_ACTOR)) assert.deepEqual(migrateNote({ speaker: old, text: '옛 글' }), { speaker: now, text: '옛 글' });
  assert.deepEqual(migrateNote({ speaker: 'mongle', text: '그대로', voiceId: 'gone' }), { speaker: 'mongle', text: '그대로', voiceId: 'gone' });
});
