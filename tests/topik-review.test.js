'use strict';
// TOPIK 문항 AI 2중 검수 도구(tools/topik-review.mjs)의 요청 꼴·합치기·반영. 네트워크와 실제 키는 쓰지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const tool = () => import(pathToFileURL(path.join(root, 'tools/topik-review.mjs')));
const validate = () => import(pathToFileURL(path.join(root, 'experiences/topik-items/validate.mjs')));

const view = (answer = 1, extra = {}) => ({ existing: false, exam: 'topik-i', officialType: { id: 'TI-R-43' }, skillId: 'ko.reading.detail', difficulty: 1,
  passage: '글', script: null, question: '물음', choices: ['가', '나', '다', '라'], answer, explanation: { ko: '해설', en: 'why', mn: 'яагаад' }, choiceNotes: ['a', 'b', 'c', 'd'], ...extra });
const packet = units => ({ name: 'p', rubric: { id: 'topik-review-r1', sha: '0'.repeat(16) }, units });
const criteria = Object.fromEntries(['answer_unique', 'distractors', 'type_fit', 'level_fit', 'naturalness', 'explanation', 'culture_bias', 'exam_similarity', 'skill_fit', 'difficulty_fit'].map(c => [c, { ok: true, note: '' }]));
const review = (verdict, solved = 1, extra = {}) => ({ solved, verdict, criteria, fixes: [], suggestedSkillId: null, suggestedDifficulty: null, summary: verdict, ...extra });
const blind = (solved = 1, alsoDefensible = []) => ({ solved, confidence: 'high', alsoDefensible, reason: '근거' });
const succeeded = (custom_id, value, extra = {}) => ({ custom_id, result: { type: 'succeeded', message: { model: 'claude-opus-5-5', stop_reason: 'end_turn',
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(value) }], usage: { input_tokens: 10, output_tokens: 10 }, ...extra } } });

test('Claude 일괄 요청: 문항마다 블라인드 풀이와 기준 검수 둘, 기준은 1시간 캐시, 블라인드에는 정답·해설이 없다', async () => {
  const { claudeRequests, BLIND_SCHEMA, REVIEW_SCHEMA } = await tool();
  const requests = claudeRequests(packet([{ ref: 'u001', view: view() }, { ref: 'u002', view: view(2) }]), { text: '기준', sha: 'x' });
  assert.deepEqual(requests.map(r => r.custom_id), ['u001-blind', 'u001-review', 'u002-blind', 'u002-review']);
  for (const r of requests) {
    assert.equal(r.params.model, 'claude-opus-5-5');
    assert.deepEqual(r.params.system[0].cache_control, { type: 'ephemeral', ttl: '1h' });
    assert.equal(r.params.thinking, undefined); // Opus 5.5는 적응형 생각이 기본이고 끌 수 없다
    assert.equal('fallbacks' in r.params, false); // 일괄은 fallbacks를 거절한다
  }
  assert.deepEqual(requests[0].params.output_config.format.schema, BLIND_SCHEMA);
  assert.deepEqual(requests[1].params.output_config.format.schema, REVIEW_SCHEMA);
  const blindBody = requests[0].params.messages[0].content;
  assert.equal(blindBody.includes('"answer"'), false);
  assert.equal(blindBody.includes('"explanation"'), false);
  assert.equal(requests[1].params.messages[0].content.includes('"answer": 1'), true);
  // 같은 기준 글이면 모든 요청의 system이 바이트까지 같다(캐시 앞부분).
  assert.equal(new Set(requests.map(r => JSON.stringify(r.params.system))).size, 1);
});

test('합치기: 둘 다 통과만 통과, 블라인드 풀이·역번역이 어긋나면 고침, 하나만 통과면 엇갈림 → 판정이 결론', async () => {
  const { parseClaudeResults, merge } = await tool();
  const units = ['u001', 'u002', 'u003', 'u004', 'u005'].map(ref => ({ ref, view: view() }));
  const p = packet(units);
  const claude = parseClaudeResults(p, [
    succeeded('u001-blind', blind()), succeeded('u001-review', review('pass')),
    succeeded('u002-blind', blind(2)), succeeded('u002-review', review('pass')),
    succeeded('u003-blind', blind()), succeeded('u003-review', review('pass')),
    succeeded('u004-blind', blind()), succeeded('u004-review', review('drop')),
    succeeded('u005-blind', blind()), { custom_id: 'u005-review', result: { type: 'errored', error: { type: 'overloaded_error' } } },
  ]);
  const argonRow = (ref, verdict, ok = true) => ({ ref, ...review(verdict), backTranslation: { en: '왜', mn: '왜' }, translation_match: { ok, note: ok ? '' : '근거가 다름' } });
  const argon = { results: { u001: argonRow('u001', 'pass'), u002: argonRow('u002', 'pass'), u003: argonRow('u003', 'pass', false), u004: argonRow('u004', 'drop'), u005: argonRow('u005', 'pass') } };
  const merged = merge(p, claude, argon);
  assert.deepEqual(Object.fromEntries(Object.entries(merged).map(([ref, m]) => [ref, m.outcome])),
    { u001: 'pass', u002: 'split', u003: 'split', u004: 'drop', u005: 'incomplete' });
  assert.match(merged.u002.claude.notes, /블라인드 풀이 2/);
  assert.match(merged.u003.argon.notes, /역번역 불일치/);
  const judged = merge(p, claude, argon, { u002: { verdict: 'fix', reason: '정답이 둘' }, u003: { verdict: 'pass', reason: '사소함' } });
  assert.deepEqual([judged.u002.outcome, judged.u003.outcome], ['fix', 'pass']);
});

test('아르곤: 문항을 묶어 차례로 부르고, 목록 끝을 못 본 답은 버리며, 이미 받은 문항은 다시 부르지 않는다', async () => {
  const { runArgon, argonPrompt } = await tool();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'topik-review-'));
  try {
    const units = ['u001', 'u002', 'u003'].map(ref => ({ ref, view: view() }));
    const prompts = [];
    let round = 0;
    const call = async ({ prompt, schema }) => {
      prompts.push(prompt); round += 1;
      assert.ok(schema.properties.items);
      const refs = [...prompt.matchAll(/## ref (u\d{3})/g)].map(m => m[1]);
      if (round === 1) return { text: JSON.stringify({ seen: [...refs, 'truncated'], items: [] }), selectedModel: 'gemini-4-argon-high' };
      return { text: JSON.stringify({ seen: refs, items: refs.map(ref => ({ ref, ...review('pass'), backTranslation: { en: '', mn: '' }, translation_match: { ok: true, note: '' } })) }), selectedModel: 'gemini-4-argon-high' };
    };
    const quiet = () => {};
    let state = await runArgon(packet(units), dir, { groupSize: 2, parallel: 1, call, log: quiet });
    assert.deepEqual(Object.keys(state.results).sort(), ['u003']);
    assert.match(state.calls[0].error, /잘림/);
    state = await runArgon(packet(units), dir, { groupSize: 2, parallel: 1, call, log: quiet });
    assert.deepEqual(Object.keys(state.results).sort(), ['u001', 'u002', 'u003']);
    assert.equal(prompts.length, 3);
    const { marker, prompt } = argonPrompt(units, { text: '기준', sha: 'x' });
    assert.ok(prompt.trimEnd().endsWith(marker));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('아르곤: --동시 값만큼 묶음을 함께 보내고 결과를 모두 남긴다', async () => {
  const { runArgon } = await tool();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'topik-review-'));
  try {
    const units = ['u001', 'u002', 'u003', 'u004', 'u005'].map(ref => ({ ref, view: view() }));
    let open = 0, most = 0;
    const call = async ({ prompt }) => {
      open += 1; most = Math.max(most, open);
      await new Promise(resolve => setTimeout(resolve, 20));
      open -= 1;
      const refs = [...prompt.matchAll(/## ref (u\d{3})/g)].map(m => m[1]);
      return { text: JSON.stringify({ seen: refs, items: refs.map(ref => ({ ref, ...review('pass'), backTranslation: { en: '', mn: '' }, translation_match: { ok: true, note: '' } })) }), selectedModel: 'gemini-4-carbon-high' };
    };
    const state = await runArgon(packet(units), dir, { groupSize: 1, parallel: 3, call, log: () => {} });
    assert.equal(most, 3);
    assert.deepEqual(Object.keys(state.results).sort(), ['u001', 'u002', 'u003', 'u004', 'u005']);
    assert.equal(state.calls.length, 5);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'argon.json'), 'utf8'));
    assert.equal(Object.keys(saved.results).length, 5);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('아르곤: --줄로 고른 줄의 문항만 보내고, 빠진 문항 알림도 고른 줄만 센다', async () => {
  const { runArgon } = await tool();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'topik-review-'));
  try {
    const units = [['u001', 'a'], ['u002', 'b'], ['u003', 'c']].map(([ref, id]) => ({ ref, id, view: view() }));
    const sent = [], logs = [];
    const call = async ({ prompt }) => {
      const refs = [...prompt.matchAll(/## ref (u\d{3})/g)].map(m => m[1]);
      sent.push(...refs);
      return { text: JSON.stringify({ seen: refs, items: refs.map(ref => ({ ref, ...review('pass'), backTranslation: { en: '', mn: '' }, translation_match: { ok: true, note: '' } })) }), selectedModel: 'gemini-4-carbon-high' };
    };
    const state = await runArgon(packet(units), dir, { groupSize: 4, parallel: 1, call, log: line => logs.push(line), only: ['a', 'c'] });
    assert.deepEqual(sent.sort(), ['u001', 'u003']);
    assert.deepEqual(Object.keys(state.results).sort(), ['u001', 'u003']);
    assert.ok(!logs.some(line => /빠진 문항/.test(line)));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('아르곤: --동시가 없으면 묶음 셋을 함께 보내고, 한 묶음이 실패해도 나머지를 받은 뒤 빠진 문항을 알리며, 다시 부르면 그것만 보낸다', async () => {
  const { runArgon } = await tool();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'topik-review-'));
  try {
    const units = ['u001', 'u002', 'u003', 'u004', 'u005', 'u006', 'u007', 'u008'].map(ref => ({ ref, view: view() }));
    let open = 0, most = 0, failOn = 'u003';
    const sent = [];
    const call = async ({ prompt }) => {
      const refs = [...prompt.matchAll(/## ref (u\d{3})/g)].map(m => m[1]);
      sent.push(refs.join(','));
      open += 1; most = Math.max(most, open);
      await new Promise(resolve => setTimeout(resolve, 20));
      open -= 1;
      if (refs.includes(failOn)) throw new Error('구독 통로 실패(종료 2)');
      return { text: JSON.stringify({ seen: refs, items: refs.map(ref => ({ ref, ...review('pass'), backTranslation: { en: '', mn: '' }, translation_match: { ok: true, note: '' } })) }), selectedModel: 'gemini-4-carbon-high' };
    };
    const logs = [];
    let state = await runArgon(packet(units), dir, { groupSize: 2, call, log: line => logs.push(line) });
    assert.equal(most, 3, '기본 동시 수는 3');
    assert.deepEqual(Object.keys(state.results).sort(), ['u001', 'u002', 'u005', 'u006', 'u007', 'u008']);
    assert.equal(state.calls.filter(c => c.error).length, 1);
    assert.match(state.calls.find(c => c.error).error, /통로 실패/);
    assert.match(logs.at(-1), /빠진 문항 2: u003,u004/);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'argon.json'), 'utf8'));
    assert.equal(Object.keys(saved.results).length, 6, '실패한 묶음 뒤에도 받은 결과는 파일에 남는다');
    assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith('.tmp')), [], '임시 파일은 바꿔 끼운 뒤 남지 않는다');
    failOn = null; sent.length = 0; logs.length = 0;
    state = await runArgon(packet(units), dir, { groupSize: 2, call, log: line => logs.push(line) });
    assert.deepEqual(sent, ['u003,u004'], '이미 받은 문항은 다시 보내지 않는다');
    assert.equal(Object.keys(state.results).length, 8);
    assert.ok(!logs.some(line => /빠진 문항/.test(line)));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('반영: 새 문항에는 그 내용 지문으로 검수 줄을 달고, 검수 뒤 바뀐 문항은 건드리지 않으며, 기존 문항은 허용 목록에 쓴다', async () => {
  const { applyToItems, applyToExisting } = await tool();
  const { contentHash, reviewOutcome } = await validate();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'topik-bank-'));
  try {
    fs.mkdirSync(path.join(dir, 'items')); fs.mkdirSync(path.join(dir, 'review'));
    const base = { rev: 1, exam: 'topik-i', section: 'reading', officialType: 'TI-R-43', targetGrade: 1, skillId: 'ko.reading.detail', difficulty: 1,
      passage: '글', script: null, question: '물음', choices: ['가', '나', '다', '라'], answer: 1, explanation: { ko: '해설', en: 'why', mn: 'яагаад' },
      choiceNotes: ['a', 'b', 'c', 'd'], reviewStatus: 'draft', review: [] };
    const items = [{ id: 't-001', ...base }, { id: 't-002', ...base, passage: '다른 글' }];
    fs.writeFileSync(path.join(dir, 'items/t.json'), JSON.stringify({ schema: 'topik-item-1', batch: 't', author: '시험', items }));
    fs.writeFileSync(path.join(dir, 'review/existing-verdicts.json'), JSON.stringify({ version: 'topik-existing-verdicts-1', items: [] }));
    const units = [
      { ref: 'u001', kind: 'new', file: 'items/t.json', id: 't-001', rev: 1, hash: contentHash(items[0]), view: view() },
      { ref: 'u002', kind: 'new', file: 'items/t.json', id: 't-002', rev: 1, hash: 'ffffffffffffffff', view: view() }, // 그 뒤 바뀐 문항
      { ref: 'u003', kind: 'existing', key: 'blank-slice.p01.v1', source: 'blank-slice', hash: 'aaaaaaaaaaaaaaaa',
        meta: { itemKey: 'blank-slice.p01.v1', familyKey: 'blank-slice.p01.v1', skillId: 'ko.reading.grammar', difficulty: 1, responseFormat: 'single-choice' }, view: view(0, { officialType: { id: 'TI-R-34' } }) },
      { ref: 'u004', kind: 'existing', key: 'synk-town.x.v1', source: 'synk-town', hash: 'bbbbbbbbbbbbbbbb',
        meta: { itemKey: 'synk-town.x.v1', familyKey: 'synk-town.x.v1', skillId: 'ko.reading.detail', difficulty: 1, responseFormat: 'single-choice' }, view: view(0) },
    ];
    const pass = { outcome: 'pass', claude: { verdict: 'pass', notes: 'ok' }, argon: { verdict: 'pass', notes: 'ok' }, judge: null };
    const merged = { u001: pass, u002: pass, u003: pass, u004: { ...pass, claude: { verdict: 'pass', notes: 'ok', suggestedSkillId: 'ko.reading.reason' } } };
    const changed = applyToItems(packet(units), merged, { dir, at: '2026-10-21T00:00:00.000Z' });
    assert.deepEqual(changed, ['t-001']);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'items/t.json'), 'utf8')).items;
    assert.equal(saved[0].reviewStatus, 'ai-reviewed');
    assert.equal(reviewOutcome(saved[0]), 'pass');
    assert.equal(saved[1].reviewStatus, 'draft');
    applyToExisting(packet(units), merged, { dir, at: '2026-10-21T00:00:00.000Z' });
    const rows = JSON.parse(fs.readFileSync(path.join(dir, 'review/existing-verdicts.json'), 'utf8')).items;
    assert.deepEqual(rows.map(r => [r.itemKey, r.verdict, r.skillId, r.suggestedSkillId || null]),
      [['blank-slice.p01.v1', 'pass', 'ko.reading.grammar', null], ['synk-town.x.v1', 'fix', 'ko.reading.detail', 'ko.reading.reason']]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('반영: 판을 올린 기존 문항은 같은 문항의 옛 판 줄을 새 판 줄로 갈아 끼우고, 같은 계열의 다른 문항 줄은 그대로 둔다', async () => {
  const { applyToExisting } = await tool();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'topik-bank-'));
  try {
    fs.mkdirSync(path.join(dir, 'review'));
    const row = (itemKey, familyKey, verdict) => ({ itemKey, familyKey, verdict, source: 'x', skillId: 'ko.reading.grammar', difficulty: 1, responseFormat: 'single-choice', hash: 'h' });
    fs.writeFileSync(path.join(dir, 'review/existing-verdicts.json'), JSON.stringify({ version: 'topik-existing-verdicts-1', items: [
      row('blank-slice.e06.v1', 'blank-slice.e06.v1', 'fix'), row('blank-slice.e07.v2', 'blank-slice.e07.v1', 'fix'),
      row('korean-rhythm:t1q0:v1:claim1', 'korean-rhythm:t1q0:v1', 'fix'), row('korean-rhythm:t1q0:v1:claim0', 'korean-rhythm:t1q0:v1', 'pass')] }));
    const unit = (ref, key, familyKey, source) => ({ ref, kind: 'existing', key, source, hash: 'cccccccccccccccc',
      meta: { itemKey: key, familyKey, skillId: 'ko.reading.grammar', difficulty: 1, responseFormat: 'single-choice' }, view: view(0) });
    const units = [unit('u001', 'blank-slice.e06.v2', 'blank-slice.e06.v1', 'blank-slice'), unit('u002', 'blank-slice.e07.v2', 'blank-slice.e07.v1', 'blank-slice'),
      unit('u003', 'korean-rhythm:t1q0:v1:claim1:v2', 'korean-rhythm:t1q0:v1', 'korean-rhythm')];
    const pass = { outcome: 'pass', claude: { verdict: 'pass', notes: 'ok' }, argon: { verdict: 'pass', notes: 'ok' }, judge: null };
    applyToExisting(packet(units), { u001: pass, u002: pass, u003: pass }, { dir, at: '2026-10-21T00:00:00.000Z' });
    const rows = JSON.parse(fs.readFileSync(path.join(dir, 'review/existing-verdicts.json'), 'utf8')).items;
    assert.deepEqual(rows.map(r => [r.itemKey, r.verdict]), [['blank-slice.e06.v2', 'pass'], ['blank-slice.e07.v2', 'pass'],
      ['korean-rhythm:t1q0:v1:claim0', 'pass'], ['korean-rhythm:t1q0:v1:claim1:v2', 'pass']]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('레이싱 그림 낱말: 공식 자리 없이, 들리는 낱말과 그림마다 그 낱말을 붙여 검수자가 대조한다', async () => {
  const { existingItemView } = await tool();
  const item = { source: 'korean-racing', ask: 'picture', label: '사과', skillId: 'ko.listening.word', difficulty: 1, prompt: null, question: '들리는 낱말의 그림을 고르세요.',
    choices: [{ id: 'w0001', label: '🍎' }, { id: 'w0003', label: '🍇' }, { id: 'w9999', label: '❓' }], correctId: 'w0001', explanation: '들린 낱말은 「사과」예요.' };
  const v = existingItemView(item, [], { 'ko.listening.word': '낱말 듣기' });
  assert.equal(v.officialType, null);
  assert.equal(v.passage, '[소리로 들리는 낱말] 사과');
  assert.deepEqual(v.choices, ['🍎(사과)', '🍇(포도)', '❓']);
  assert.equal(v.answer, 0);
  assert.match(v.format, /공식 시험 자리는 없다/);
});

test('듣기 게임 기존 문항(말 랠리·바람길·리듬): 들리는 글 전체를 대본으로 보이고, 말 랠리는 대답 자리(1~4·5~6번)에 맞춘다', async () => {
  const { existingItemView } = await tool();
  const types = [{ id: 'TI-L-01', numbers: [1, 4], task: '듣고 물음에 맞는 대답 고르기', skills: ['ko.listening.response'] }, { id: 'TI-L-05', numbers: [5, 6], task: '듣고 이어지는 말 고르기', skills: ['ko.listening.response'] }];
  const rally = { source: 'talk-rally', kind: 'follow', skillId: 'ko.listening.response', difficulty: 1, question: null, explanation: '고마울 때 하는 대답이에요.',
    choices: [{ id: 'talk-rally.f01.0', label: '아니에요.' }, { id: 'talk-rally.f01.1', label: '네, 고마워요.' }], correctId: 'talk-rally.f01.0' };
  const v = existingItemView(rally, types, {}, { script: [{ speaker: '몽글', text: '고마워요.' }] });
  assert.equal(v.officialType.id, 'TI-L-05');
  assert.deepEqual(v.script, [{ speaker: '몽글', text: '고마워요.' }]);
  assert.equal(v.passage, null);
  assert.equal(v.answer, 0);
  assert.match(v.format, /대답 카드/);
  assert.equal(existingItemView({ ...rally, kind: 'answer' }, types, {}, { script: [] }).officialType.id, 'TI-L-01');
  const rhythm = existingItemView({ source: 'korean-rhythm', skillId: 'ko.listening.detail', difficulty: 1, question: null, explanation: '내일이에요.',
    choices: [{ id: 'korean-rhythm.o', label: 'O · 맞아요' }, { id: 'korean-rhythm.x', label: 'X · 아니에요' }], correctId: 'korean-rhythm.o' }, types, {}, { script: [{ speaker: '이야기', text: '내일 가요.' }, { speaker: '묻는 말', text: '내일 가나요?' }] });
  assert.equal(rhythm.officialType, null);
  assert.equal(rhythm.script.length, 2);
});

test('--미판정: 지금 지문으로 판정을 받은 문항만 빠지고, 고쳐 rev·지문이 바뀐 문항과 기존 문항의 바뀐 원고는 다시 들어간다', async () => {
  const { alreadyJudged } = await tool();
  const line = (rev, hash, stage = 'claude') => ({ stage, model: 'm', rubric: 'r', at: '2026-10-21T00:00:00.000Z', verdict: 'fix', rev, hash });
  const unit = { kind: 'new', rev: 2, hash: 'bbbbbbbbbbbbbbbb' };
  assert.equal(alreadyJudged(unit, { review: [] }), false);
  assert.equal(alreadyJudged(unit, { review: [line(1, 'aaaaaaaaaaaaaaaa')] }), false); // 판정 뒤 고친 문항
  assert.equal(alreadyJudged(unit, { review: [line(2, 'bbbbbbbbbbbbbbbb', 'author-fix')] }), false); // 고친 기록만으로는 판정이 아니다
  assert.equal(alreadyJudged(unit, { review: [line(2, 'bbbbbbbbbbbbbbbb')] }), true);
  const verdictHash = new Map([['blank-slice.v01.v1', 'cccccccccccccccc']]);
  assert.equal(alreadyJudged({ kind: 'existing', key: 'blank-slice.v01.v1', hash: 'cccccccccccccccc' }, { verdictHash }), true);
  assert.equal(alreadyJudged({ kind: 'existing', key: 'blank-slice.v01.v1', hash: 'dddddddddddddddd' }, { verdictHash }), false);
  assert.equal(alreadyJudged({ kind: 'existing', key: 'blank-slice.v02.v1', hash: 'cccccccccccccccc' }, { verdictHash }), false);
});

// ── 찻집 주문 틀(rubric-compose-r1, W10) ──
test('찻집 주문 틀 — 채운 예마다 정답은 묶음 밖에 두고, 블라인드 풀이가 어긋난 판은 평가 판에서 빠지며, 두 검수자가 다 낸 L1 · L2만 증거에 적는다', async () => {
  const t = await tool();
  const units = await t.teaUnits(['guest.tea.req-same-all.1', 'guest.tea.react-again.1']);
  const [req, line] = units;
  assert.equal(req.role, 'request'); assert.equal(line.role, 'line');
  assert.ok(!JSON.stringify(req.view).includes('"answers"') && !JSON.stringify(req.view).includes('barley'), '풀이에 보이는 글에는 정답 값이 없다');
  assert.ok(req.view.판.L2.every(s => s.앞손님), '「같은 걸로」 틀은 앞 손님 말을 함께 준다');
  assert.equal(new Set(req.answers.L1.map(a => a.tea)).size, 3, '차 셋이 한 번씩');
  const right = Object.entries(req.answers).flatMap(([level, rows]) => rows.map(r => ({ level, ...r })));
  assert.deepEqual(t.composeMisses(req, right), []);
  const wrongL2 = right.map(r => (r.level === 'L2' && r.n === 1 ? { ...r, sweet: 2 } : r));
  assert.deepEqual(t.composeMisses(req, wrongL2), [{ level: 'L2', n: 1, axis: 'sweet' }]);
  req.ref = 'u001'; line.ref = 'u002';
  const p = { name: 'tea', rubric: { id: t.COMPOSE_RUBRIC_ID, sha: '0'.repeat(16) }, units: [req, line] };
  const reqs = t.claudeRequests(p);
  assert.deepEqual(reqs.map(r => r.custom_id), ['u001-blind', 'u001-review', 'u002-review'], '요청 틀은 풀이 + 검수, 손님 줄은 검수만');
  assert.ok(!reqs[0].params.messages[0].content.includes('# 정답'), '블라인드 풀이에는 정답을 주지 않는다');
  assert.ok(!t.argonComposePrompt([req]).prompt.includes('"tea": "barley"'), '아르곤에도 정답을 주지 않는다');
  const ok = levels => ({ verdict: 'pass', criteria: {}, levelsOk: levels, fixes: [], summary: '좋음' });
  const claude = { u001: { blind: { solved: wrongL2, reason: '단맛을 달게로 읽음' }, review: ok(['L1', 'L2', 'L3', 'L4']), errors: [] }, u002: { review: ok(['L1', 'L2', 'L3', 'L4']), errors: [] } };
  const argon = { results: { u001: { ...ok(['L1', 'L2', 'L3']), solved: right }, u002: ok(['L1', 'L2', 'L3', 'L4']) } };
  const merged = t.merge(p, claude, argon);
  assert.equal(merged.u001.outcome, 'split', 'Claude 풀이가 어긋나면 fix — 아르곤 pass와 엇갈림');
  assert.deepEqual(merged.u001.claude.levelsOk, ['L1', 'L3', 'L4']);
  const judged = t.merge(p, claude, argon, { u001: { verdict: 'pass', reason: '「달게요」는 꿀 두 숟가락', fixes: [], levelsOk: ['L1', 'L2', 'L3'] } });
  assert.deepEqual(t.teaEvidenceRows(p, judged), [{ id: req.id, hash: req.hash, verdict: 'pass', levels: ['L1', 'L2'], packet: 'tea' }]);
  assert.deepEqual(t.teaEvidenceRows(p, merged), [], '엇갈린 채로는 증거에 적지 않는다');
});

test('찻집 평가 판 — W10 증거는 기준 · 판정 계약 · 두 검수자가 맞을 때만, 틀 지문이 같은 줄만 받는다', async () => {
  const { teaAssessmentMetadata, teaReviewUnitHash, TEA_JUDGE } = await import(pathToFileURL(path.join(root, 'tools/lib/town-tea-review-unit.mjs')));
  const lines = JSON.parse(fs.readFileSync(path.join(root, 'experiences/synk-town/town/data/lines/tea.json'), 'utf8'));
  const axes = JSON.parse(fs.readFileSync(path.join(root, 'experiences/synk-town/town/data/tea.json'), 'utf8')).axes;
  const frame = lines.find(l => l.id === 'guest.tea.req-mine.1');
  const doc = { task: 'town-w10-tea', rubric: 'rubric-compose-r1', judge: TEA_JUDGE, reviewers: [{ stage: 'claude', model: 'claude-opus-5-5' }, { stage: 'argon', model: 'gemini-4-argon-high' }],
    results: [{ id: frame.id, hash: teaReviewUnitHash(frame, axes), verdict: 'pass', levels: ['L1', 'L2'] }] };
  assert.deepEqual(teaAssessmentMetadata([frame], axes, null, doc)[frame.id].levels, ['L1', 'L2']);
  assert.deepEqual(teaAssessmentMetadata([frame], axes, null, { ...doc, reviewers: [{ stage: 'claude', model: 'x' }] })[frame.id].levels, [], '2차 검수자가 없으면 받지 않는다');
  assert.deepEqual(teaAssessmentMetadata([frame], axes, null, { ...doc, rubric: 'topik-review-r1' })[frame.id].levels, []);
  const changed = { ...frame, levels: { ...frame.levels, L2: frame.levels.L2 + ' ' } };
  assert.deepEqual(teaAssessmentMetadata([changed], axes, null, doc)[frame.id].levels, [], '검수 뒤 바뀐 글은 받지 않는다');
  assert.deepEqual(teaAssessmentMetadata([frame], axes, null, { ...doc, results: [{ ...doc.results[0], verdict: 'drop' }] })[frame.id].levels, []);
});

// ── 드라마 말하기 대사 칸 명세(drama-spec-r1, 결정 10-31 ③) ──
const episodeFile = path.join(root, 'experiences/drama/s1/ep01.mjs');
const freshImport = file => import(`${pathToFileURL(file).href}?t=${Date.now()}-${Math.random().toString(36).slice(2)}`);
test('드라마 대사 — 블라인드 몫에는 명세 · 판정 시험이 없고, 검수 몫에는 도구가 지금 명세로 돌린 판정 시험이 붙으며, 지문은 빌더와 같은 단위로 잰다', async () => {
  const t = await tool();
  const { dramaReviewRows, dramaSpecUnit, dramaSpecHash } = await import(pathToFileURL(path.join(root, 'tools/lib/drama-spec-review-unit.mjs')));
  const ep = (await freshImport(episodeFile)).default;
  const units = await t.dramaUnits(null, { episodes: [ep] });
  assert.deepEqual([units.filter(u => u.role === 'scene').length, units.filter(u => u.role === 'unseen').length], [9, 9]); // 처음 보는 대사 t9는 11-02 시범판 새 상황
  const rows = dramaReviewRows(ep);
  for (const [i, u] of units.entries()) {
    assert.equal(u.hash, dramaSpecHash(dramaSpecUnit(rows[i], ep.id)), u.id);
    assert.ok(!('명세' in u.blind) && !('판정_시험' in u.blind) && !JSON.stringify(u.blind).includes('"alts"'), `${u.id} 블라인드에 명세가 없다`);
    assert.equal(u.view.판정_시험[0].결과, '통과 · 확실', `${u.id} 모범 대사는 자기 명세를 확실히 통과`);
  }
  const yo = units.find(u => u.id === 's1e01-3').view.판정_시험.find(r => r.무엇 === '끝 「요」를 뺌');
  assert.match(yo.결과, /^노트 끝맺음/);
  units.forEach((u, i) => { u.ref = `u${String(i + 1).padStart(3, '0')}`; });
  const p = { name: 'drama', rubric: { id: t.DRAMA_RUBRIC_ID, sha: '0'.repeat(16) }, units };
  const reqs = t.claudeRequests(p);
  assert.equal(reqs.length, 36);
  assert.deepEqual(reqs.slice(0, 2).map(r => r.custom_id), ['u001-blind', 'u001-review']);
  assert.ok(reqs.filter(r => r.custom_id.endsWith('-blind')).every(r => !r.params.messages[0].content.includes('"명세"') && !r.params.messages[0].content.includes('판정_시험')), '블라인드 요청에는 명세를 주지 않는다');
  assert.ok(reqs.every(r => r.params.system[0].text.includes(t.DRAMA_RUBRIC_ID) && !r.params.system[0].cache_control), '드라마 일괄은 캐시를 쓰지 않는다(동시에 돌아 캐시 쓰기만 늘었다)');
  assert.ok(t.claudeRequests({ ...p, rubric: { id: 'drama-spec-r1', sha: '0'.repeat(16) } })[0].params.system[0].text.includes('drama-spec-r1'), '앞 판 묶음은 앞 판 기준 글');
  assert.ok(units.find(u => u.id === 's1e01-t8').blind.듣는_사람.startsWith('professor — 교수') && !units.find(u => u.id === 's1e01-t8').blind.듣는_사람.includes('문지영'), '처음 보는 대사는 장면 인물이 아니다');
  const { prompt } = t.argonDramaPrompt(units.slice(0, 2));
  assert.ok(prompt.includes('### 상황') && prompt.includes('### 명세와 판정 시험') && prompt.indexOf('### 상황') < prompt.indexOf('### 명세와 판정 시험'));
});

test('드라마 대사 — 시험 말은 지금 명세로 판정해 오노트 · 너그러움이 있으면 pass를 fix로 내리고, 엇갈리면 판정이 결론이다', async () => {
  const t = await tool();
  const ep = (await freshImport(episodeFile)).default;
  const [u] = await t.dramaUnits(['s1e01-5'], { episodes: [ep] });
  u.ref = 'u001';
  const probe = (say, expect, kind = expect === 'pass' ? 'none' : 'ending') => ({ say, expect, kind, why: '' });
  const clean = [probe('네, 알겠습니다. 감사합니다.', 'pass'), probe('네, 알겠어요. 감사해요, 교수님.', 'pass'), probe('알겠습니다, 교수님. 고맙습니다.', 'pass'),
    probe('네, 알겠어. 고마워, 교수님', 'note'), probe('감사', 'note', 'length'), probe('네, 알겠어. 감사해.', 'note')];
  const r = t.dramaProbeResults(u, clean);
  assert.deepEqual(r.filter(x => t.DRAMA_SERIOUS.includes(x.problem)), [], JSON.stringify(r));
  const falseNote = t.dramaProbeResults(u, [probe('알겠어요, 교수님. 정말 감사해요.', 'pass'), probe('네', 'pass')]);
  assert.equal(falseNote[1].problem, 'false_note', '「네」 한마디는 길이 노트 — 맞는 말이라고 썼으면 오노트로 잡힌다');
  const falseCredit = t.dramaProbeResults(u, [probe('네, 알겠습니다. 감사합니다, 교수님.', 'note')]);
  assert.equal(falseCredit[0].problem, 'false_credit');
  const review = verdict => ({ verdict, criteria: {}, fixes: [], grammarLevels: [], summary: verdict });
  const p = { name: 'drama', rubric: { id: t.DRAMA_RUBRIC_ID, sha: '0'.repeat(16) }, units: [u] };
  const claude = { u001: { blind: { probes: [...clean, probe('네', 'pass')], reason: '' }, review: review('pass'), errors: [] } };
  const argon = { results: { u001: { ...review('pass'), probes: clean } } };
  const merged = t.merge(p, claude, argon);
  assert.equal(merged.u001.claude.verdict, 'fix', 'Claude 시험 말에 오노트가 있어 fix');
  assert.equal(merged.u001.outcome, 'split');
  assert.match(merged.u001.claude.notes, /오노트 「네」/);
  assert.equal(t.merge(p, claude, argon, { u001: { verdict: 'pass', reason: '「네」 한마디는 대사를 한 것이 아니다 — 검수자가 잘못 쓴 시험 말', fixes: [] } }).u001.outcome, 'pass');
  assert.equal(t.merge(p, { u001: { ...claude.u001, blind: { probes: clean.slice(0, 3), reason: '' } } }, argon).u001.outcome, 'incomplete', '시험 말이 넷보다 적으면 결과 없음');
  // 너그러움(노트 줄 말이 확실한 통과)은 처음 보는 대사만 막는다 — 장면 대사는 평가로 세지 않아 「노트를 못 준 것」으로 적기만 한다.
  const lenient = [...clean, probe('네, 알겠습니다. 감사합니다, 교수님.', 'note', 'missing')];
  assert.equal(t.merge(p, { u001: { ...claude.u001, blind: { probes: lenient, reason: '' } } }, argon).u001.outcome, 'pass', '장면 대사의 너그러움은 막지 않는다');
  const [t7] = await t.dramaUnits(['s1e01-t7'], { episodes: [ep] });
  t7.ref = 'u001';
  const unseen = { name: 'drama', rubric: p.rubric, units: [t7] };
  const credit = [probe('선생님 덕분에 살았어요. 정말 감사합니다.', 'pass'), probe('선생님 덕분에 살았어요. 감사합니다.', 'pass'), probe('정말 감사합니다, 선생님.', 'pass'),
    probe('선생님 덕분에 살았어. 정말 고마워.', 'note'), probe('감사', 'note', 'length'), probe('선생님 덕분에 살았어요. 정말 감사합니다.', 'note', 'missing')];
  assert.equal(t.merge(unseen, { u001: { blind: { probes: credit, reason: '' }, review: review('pass'), errors: [] } }, { results: { u001: { ...review('pass'), probes: credit.slice(0, 5) } } }).u001.claude.verdict, 'fix', '처음 보는 대사의 너그러움은 막는다');
  assert.equal(t.judgeRequest(u, merged.u001, 'drama-spec-r1').system[0].text.includes('drama-spec-r1'), true, '묶음은 만든 때의 기준 판으로 판정한다');
  assert.equal(t.judgeRequest(u, merged.u001).system[0].text.includes(t.DRAMA_RUBRIC_ID), true);
  assert.equal(t.rubricText('drama', 'drama-spec-r1').id, 'drama-spec-r1');
});

test('드라마 대사 — 2~8화 줄의 블라인드 몫에는 줄 갈래 · 꿈 판 상황 · 장면 인물이 붙고(rubric-spec-r8), 여럿 앞에서 하는 말에는 앞에 말한 인물을 붙이지 않는다', async () => {
  const t = await tool();
  const eps = [];
  for (const ep of ['ep05', 'ep06', 'ep08']) eps.push((await freshImport(path.join(root, `experiences/drama/s1/${ep}.mjs`))).default);
  // 12-08 그룹 합류 설계로 5화 꿈 장면은 두 문이 같은 최종 심사(공통 판 · 빈 강의실)가 됐다. 옛 아이돌 판 무대 인사 줄(s1e05-i3)은 없다.
  // 6화 촬영하는 날도 공통 한 판(옥상 S#12)이 됐다. 옛 아이돌 판 줄(s1e06-i*)은 없다.
  const units = await t.dramaUnits(['s1e05-a3', 's1e05-4', 's1e06-a3-c2', 's1e06-a8-b2-yo', 's1e06-a1', 's1e08-i4'], { episodes: eps });
  const by = Object.fromEntries(units.map(u => [u.id, u.blind]));
  assert.match(by['s1e05-a3'].듣는_사람, /^friend — .*장면 인물 하린: /, '최종 심사의 줄은 같이 읽는 하린에게 한다');
  assert.match(by['s1e05-a3'].줄_갈래.join(' '), /고르는 줄 — 학생이 후보 3개 가운데 .*1번째 후보다/);
  assert.match(by['s1e05-a3'].꿈_판, /^공통 판 — 빈 강의실, 최종 심사/);
  assert.match(by['s1e05-4'].줄_갈래.join(' '), /서하를 부르는 말\(누나 · 언니 · 선배\)/);
  assert.match(by['s1e05-4'].듣는_사람, /^senior — 선배 · 장면 인물 서하: /);
  assert.match(by['s1e06-a3-c2'].종류, /새 상황이라 대사 카드 없이/);
  assert.match(by['s1e06-a3-c2'].줄_갈래.join(' '), /2번째 후보다\(화면에 글 없이 고름 그림만 보인다\)/);
  assert.match(by['s1e06-a3-c2'].듣는_사람, /장면 인물 상대역 주원/);
  assert.match(by['s1e06-a3-c2'].꿈_판, /^공통 판 — 학교 영상관 옥상/);
  assert.match(by['s1e06-a8-b2-yo'].줄_갈래.join(' '), /존댓말을 고른 학생만/);
  assert.ok(by['s1e06-a1'].앞_지문 && !('앞_사람_말' in by['s1e06-a1']), '앞 줄이 지문뿐이면 앞_지문으로 보인다');
  // 12-10: 8화 무대 인사는 리더가 나를 소개한 뒤 시작한다. 앞말은 보이지만 듣는 사람은 여전히 객석 전체다.
  assert.ok(by['s1e08-i4'].앞_사람_말, '리더의 소개가 앞말로 보인다');
  assert.ok(/장면 인물 관객/.test(by['s1e08-i4'].듣는_사람) && !/리더/.test(by['s1e08-i4'].듣는_사람), '여럿 앞에서 하는 말에는 앞에 말한 인물을 붙이지 않는다');
  for (const u of units) assert.ok(!('명세' in u.blind) && !JSON.stringify(u.blind).includes('"alts"'), `${u.id} 블라인드에 명세가 없다`);
});

test('드라마 대사 — 부르는 말 표가 있는 줄은 검수 단위 하나로 두고, 판정 시험과 시험 말은 학생 칸 여덟에 펼쳐 판정한다(12-09, GPT 지적 GA6)', async () => {
  const t = await tool();
  const ep05 = (await freshImport(path.join(root, 'experiences/drama/s1/ep05.mjs'))).default;
  const [u] = await t.dramaUnits(['s1e05-8'], { episodes: [ep05] });
  assert.ok(u.spec.부르는말, '원문 명세에 표가 그대로 있다(검수 지문도 원문 하나로 센다)');
  const cells = u.blind.부르는_말_칸;
  assert.equal(cells.length, 8, '블라인드 몫에 학생 칸 여덟이 보인다');
  assert.deepEqual(cells.map(c => c.칸), ['idol.eonni.rivet', 'idol.hyeong.noctin', 'idol.seonbae.rivet', 'idol.seonbae.noctin', 'actor.eonni.rivet', 'actor.hyeong.noctin', 'actor.seonbae.rivet', 'actor.seonbae.noctin']);
  for (const c of cells) assert.ok(!c.모범_대사.includes('{호칭}'), `${c.칸} 칸 모범 대사의 호칭 자리가 채워진다`);
  // 판정 시험: 표가 있어도 던지지 않고(옛 TypeError), 칸마다 모범 대사는 확실한 통과, 받지 않는 호칭은 틀린 호칭 노트다.
  const rows = t.dramaSpecTests(u.spec);
  assert.ok(rows.every(r => Array.isArray(r.칸) && r.칸.length), '줄마다 그 결과가 나온 칸을 적는다');
  for (const r of rows.filter(r => r.무엇 === '모범 대사')) assert.equal(r.결과, '통과 · 확실', `${r.칸.join(',')} 모범 대사`);
  assert.ok(rows.some(r => /^호칭 「언니」 대신 「형」$/.test(r.무엇) && /^노트 틀린 호칭/.test(r.결과)), '받지 않는 호칭 시험');
  assert.ok(rows.some(r => /빼기$/.test(r.무엇) && /^노트 호칭이 들리지 않음/.test(r.결과)), '받는 호칭을 뺀 시험');
  // 시험 말: cell로 고른 칸의 명세로 판정한다. cell이 비었거나 모르는 칸이면 판정하지 않고 막는 문제 bad_cell이다(핵심 검수 GA1 · 카본 A1).
  const probe = (say, expect, kind, cell) => ({ say, expect, kind, why: '', cell });
  const got = t.dramaProbeResults(u, [probe('형, 잘 부탁드려요.', 'pass', 'none', 'idol.hyeong.noctin'), probe('형, 잘 부탁드려요.', 'note', 'call-wrong', 'idol.eonni.rivet'),
    probe('잘 부탁드려요. 내일 세 시에 갈게요.', 'note', 'call-unheard', 'idol.eonni.rivet'), probe('언니, 잘 부탁드려요.', 'pass', 'none', ''), probe('언니, 잘 부탁드려요.', 'pass', 'none', 'actor.seonbae.rivett')]);
  assert.deepEqual(got.map(g => [g.cell, g.problem]), [['idol.hyeong.noctin', null], ['idol.eonni.rivet', null], ['idol.eonni.rivet', null], ['', 'bad_cell'], ['actor.seonbae.rivett', 'bad_cell']]);
  assert.ok(t.DRAMA_SERIOUS.includes('bad_cell') && t.dramaBlocking({ role: 'scene' }).includes('bad_cell'), '모르는 칸은 장면 줄과 처음 보는 대사 모두에서 막는다');
  assert.deepEqual(t.DRAMA_CELL_NAMES, ['none', ...cells.map(c => c.칸)], '검수자 답 꼴의 cell은 none과 여덟 칸 이름만 받는다');
  // 12-10: 제미나이는 enum의 빈 값을 거절한다. 카본에 보내는 틀 어디에도 빈 값이 없어야 한다.
  const 빈값 = node => node && typeof node === 'object' && ((Array.isArray(node.enum) && node.enum.includes('')) || Object.values(node).some(빈값));
  for (const key of Object.keys(t).filter(k => /SCHEMA$/.test(k))) assert.ok(!빈값(t[key]), `${key}에 빈 enum 값이 없다`);
  // 표가 있는 줄의 상대가 멤버 자리 넷 밖이면(오타, 다른팀리더) 검수 단위를 만들지 않는다(카본 A2).
  for (const 상대 of ['비쥬얼', '다른팀리더']) assert.throws(() => t.dramaCellSpecs({ ...u.spec, 상대 }), /상대는 리더, 비주얼, 막내, 상대역/);
  assert.match(got[1].got, /^노트 틀린 호칭\(들은 말 형 · 바라는 말 언니\)/);
  // 표가 없는 줄은 예전 그대로: 칸이 없고 시험 말에 cell을 붙이지 않는다.
  const [plain] = await t.dramaUnits(['s1e05-4'], { episodes: [ep05] });
  assert.ok(!('부르는_말_칸' in plain.blind) && t.dramaSpecTests(plain.spec).every(r => !('칸' in r)));
  assert.ok(t.dramaProbeResults(plain, [probe('선배, 이거 제가 할게요.', 'pass', 'none', '')]).every(r => !('cell' in r)));
});

test('드라마 대사 — 부르는 말 표가 있는 줄은 여덟 칸 모두에 시험 말이 있어야 판정이 된다. 한 칸에 몰리면 결과 없음이다(검수 1209-2 GA5)', async () => {
  const t = await tool();
  const ep05 = (await freshImport(path.join(root, 'experiences/drama/s1/ep05.mjs'))).default;
  const [u] = await t.dramaUnits(['s1e05-8'], { episodes: [ep05] });
  u.ref = 'u001';
  const cells = u.blind.부르는_말_칸, probe = c => ({ say: c.모범_대사, expect: 'pass', kind: 'none', why: '', cell: c.칸 });
  const argon = probes => t.effectiveArgon(u, { results: { u001: { verdict: 'pass', summary: '좋다', fixes: [], grammarLevels: [], probes } } });
  const claude = probes => t.effectiveClaude(u, { u001: { review: { verdict: 'pass', summary: '좋다', fixes: [], grammarLevels: [] }, blind: { probes, reason: '' }, errors: [] } });
  for (const judge of [argon, claude]) {
    assert.equal(judge(cells.map(probe)).verdict, 'pass');
    const 한칸 = judge(Array.from({ length: 4 }, () => probe(cells[0])));
    assert.equal(한칸.verdict, null);
    assert.match(한칸.notes, /시험 말이 없는 칸 idol\.hyeong\.noctin, /);
    assert.match(judge(cells.slice(0, 7).map(probe)).notes, /시험 말이 없는 칸 actor\.seonbae\.noctin\)/);
  }
  assert.equal(t.effectiveArgon(u, { results: {} }).verdict, null);
  // 검수자에게도 같은 규칙을 알린다
  assert.match(t.argonDramaPrompt([u]).prompt, /여덟 칸 모두 시험 말이 하나 이상/);
});

test('드라마 대사 — 꿈판이 있는 줄은 검수 단위 하나에 두 문의 모범 대사와 뜻을 보이고, 두 문의 말이 모두 확실히 통과해야 한다(12-10, 6화 a8)', async () => {
  const t = await tool();
  const ep06 = (await freshImport(path.join(root, 'experiences/drama/s1/ep06.mjs'))).default;
  const 순서 = ['s1e06-a8', 's1e06-a8-yo', 's1e06-11'];
  const units = (await t.dramaUnits(순서, { episodes: [ep06] })).sort((x, y) => 순서.indexOf(x.id) - 순서.indexOf(y.id));
  for (const u of units.slice(0, 2)) {
    const 문별 = u.blind.문별_모범_대사;
    assert.deepEqual(문별.map(d => d.문), ['아이돌', '배우']);
    assert.notEqual(문별[0].모범_대사, 문별[1].모범_대사);
    assert.equal(문별[1].모범_대사, u.blind.모범_대사, '꿈판에 없는 문은 줄의 말 그대로다');
    assert.ok(문별.every(d => d.뜻 && !('명세' in d)));
    const 모범 = u.specView.판정_시험.filter(r => r.무엇.startsWith('모범 대사'));
    assert.deepEqual(모범.map(r => [r.무엇, r.말, r.결과]), 문별.map(d => [`모범 대사(${d.문} 문)`, d.모범_대사, '통과 · 확실']));
    assert.deepEqual(t.dramaModelMisses(u.spec, u.doors), []);
  }
  // 한 문의 말만 명세와 어긋나도 검수자의 pass를 받지 않는다
  const u = { ...units[0], ref: 'u001', doors: units[0].doors.map(d => (d.문 === '아이돌' ? { ...d, 말: '무대에 서요.' } : d)) };
  assert.deepEqual(t.dramaModelMisses(u.spec, u.doors).map(m => m.말), ['무대에 서요.']);
  const say = units[0].blind.모범_대사, probes = Array.from({ length: 4 }, () => ({ say, expect: 'pass', kind: 'none', why: '', cell: '' }));
  const 판정 = unit => t.effectiveArgon(unit, { results: { u001: { verdict: 'pass', summary: '좋다', fixes: [], grammarLevels: [], probes } } });
  assert.equal(판정({ ...units[0], ref: 'u001' }).verdict, 'pass');
  assert.equal(판정(u).verdict, 'fix');
  assert.match(판정(u).notes, /모범 대사가 확실히 통과하지 못함 「무대에 서요\.」/);
  // 꿈판이 없는 줄은 예전 그대로다
  assert.ok(!('문별_모범_대사' in units[2].blind) && !('doors' in units[2]));
});

test('드라마 대사 — 반영: 통과한 줄에만 검수:passed와 검수지문을 달고 못 넘은 줄은 검수 칸을 지우며, 빌더는 지문이 같을 때만 passed로 싣는다(고치면 풀린다)', async () => {
  const t = await tool();
  const { dramaLines } = await import(pathToFileURL(path.join(root, 'tools/build-world-speaking-talk.mjs')));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drama-review-'));
  try {
    const file = path.join(dir, 'ep01.mjs'), evidence = path.join(dir, 'spec-review.json');
    fs.copyFileSync(episodeFile, file);
    const units = await t.dramaUnits(['s1e01-1', 's1e01-t2'], { episodes: [(await freshImport(file)).default] });
    units.forEach((u, i) => { u.ref = `u00${i + 1}`; });
    const p = { name: 'drama-test', rubric: { id: t.DRAMA_RUBRIC_ID, sha: '0'.repeat(16) }, units };
    const side = verdict => ({ verdict, notes: verdict, fixes: verdict === 'pass' ? [] : ['keys[0].alts에 「반납일이」 더함'], grammarLevels: [], probes: [] });
    const merged = { u001: { outcome: 'pass', claude: side('pass'), argon: side('pass'), judge: null }, u002: { outcome: 'fix', claude: side('fix'), argon: side('fix'), judge: null } };
    const out = await t.applyToDrama(p, merged, { at: '2026-10-31T00:00:00Z', file: evidence, episodeFiles: [file] });
    assert.deepEqual([out.passed, out.held, out.skipped], [1, 1, []]);
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(text.includes(`id:'s1e01-1',검수:'passed',검수지문:'${units[0].hash}',`));
    assert.ok(!/id:'s1e01-t2',검수/.test(text));
    const doc = JSON.parse(fs.readFileSync(evidence, 'utf8'));
    assert.deepEqual(doc.results.map(r => [r.id, r.verdict, r.hash]), [['s1e01-1', 'pass', units[0].hash], ['s1e01-t2', 'fix', units[1].hash]]);
    assert.deepEqual(doc.results[1].fixes, ['keys[0].alts에 「반납일이」 더함']);
    const status = lines => Object.fromEntries(lines.map(l => [l.id, l.review.status]));
    const built = status(dramaLines([(await freshImport(file)).default]));
    assert.equal(built['s1e01-1'], 'passed'); assert.equal(built['s1e01-t2'], 'draft');
    // 반영한 두 줄 밖의 줄은 원래 대본의 상태 그대로다.
    const before = status(dramaLines([(await freshImport(episodeFile)).default]));
    for (const id of Object.keys(before).filter(id => !['s1e01-1', 's1e01-t2'].includes(id))) assert.equal(built[id], before[id], id);
    // 통과한 줄을 고치면(명세의 alts 하나 더함) 통과가 풀리고 빌더가 알린다.
    fs.writeFileSync(file, text.replace("'새로 입학한 유학생'", "'새로 입학한 유학생','새로 온 신입생'"));
    const stale = [];
    assert.equal(status(dramaLines([(await freshImport(file)).default], { onStale: id => stale.push(id) }))['s1e01-1'], 'draft');
    assert.deepEqual(stale, ['s1e01-1']);
    // 바뀐 뒤의 판정이 아니면(지문이 다르면) 반영하지 않고 건너뛴다.
    const again = await t.applyToDrama(p, { ...merged, u001: { ...merged.u001, outcome: 'fix' } }, { file: evidence, episodeFiles: [file] });
    assert.deepEqual(again.skipped, ['s1e01-1']);
    assert.equal(t.markReviewed("{id:'a',검수:'passed',검수지문:'x',말:'b'}", 'a', null), "{id:'a',말:'b'}");
    assert.equal(t.markReviewed("{id:'a',말:'b'}", 'a', 'h1'), "{id:'a',검수:'passed',검수지문:'h1',말:'b'}");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
