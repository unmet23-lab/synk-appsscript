// Solio Pick 렌더러 순수 모델(WaveA_정밀계약_20261209.md 1.4절 확정 문구표와 상태 전이). DOM이 없다. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PICK_COPY, PICK_DOMAINS, PICK_REASON_CHIPS, PICK_ATTR_WHITELIST, pickErrorText, pickProgressText, arenaReduce, arenaOutcome, initialArenaState, canConfirmWinner,
  candidatesFromBranding, candidatesFromHomepage, candidatesFromIdea, candidatesFromTexts, toWireCandidates, sanitizePickAttrs, textAttrs, pickScope, suggestionActions, ruleActions, motifNotice,
} from '../renderer/solio-pick-model.mjs';

const BANNED = /[·—]|Claude\s*Code/;
const walk = (v, out = []) => { if (typeof v === 'string') out.push(v); else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x, out); return out; };

test('PICK_COPY holds the 1.4 table word for word and no banned marks', () => {
  assert.equal(PICK_COPY.entry, '블라인드로 30초 만에 고르기');
  assert.equal(PICK_COPY.matchLead, '출처를 가렸습니다. 직관적으로 더 나은 쪽을 골라 주세요.');
  assert.deepEqual([PICK_COPY.progressCurrent, PICK_COPY.progressRemaining, PICK_COPY.progressTiebreak], ['비교 {current}회', '남은 비교 약 {remaining}회', '공동 1위 결승 비교']);
  assert.deepEqual([PICK_COPY.chooseLeft, PICK_COPY.chooseRight, PICK_COPY.chooseBothBad], ['왼쪽이 더 좋음', '오른쪽이 더 좋음', '둘 다 아쉬움']);
  assert.deepEqual({ ...PICK_COPY.reasonChips }, { clean: '군더더기 없음', impact: '눈에 확 들어옴', trust: '신뢰감 있음', voice: '내 말투와 닮음' });
  assert.equal(PICK_COPY.doneTitle, '가장 마음에 드는 안을 찾았습니다.');
  assert.equal(PICK_COPY.doneSub, '가려 두었던 시안 이름과 최근 선택에서 드러난 취향 기준을 확인하세요.');
  assert.equal(PICK_COPY.noWinnerTitle, '선택할 만한 안을 찾지 못했습니다.');
  assert.equal(PICK_COPY.noWinnerSubCommon, '두 후보의 공통으로 아쉬운 특징만 기준표에 참고로 남겼습니다. 조건을 바꿔 다시 만들어 보세요.');
  assert.equal(PICK_COPY.noWinnerSubNone, '이번 비교에서는 선택한 안이 없습니다. 조건을 바꿔 다시 만들어 보세요.');
  assert.equal(PICK_COPY.unplayed, '아직 비교하지 않은 후보가 1개 남아 있습니다. 바로 확인해 보세요.');
  assert.deepEqual(Object.values(PICK_COPY.buttons), ['취향 기준표에 반영', '이번 선택만 쓰기', '기준 고정', '기준 삭제', '모티프에 함께 반영', '모티프 연동만 해제', '이 안으로 확정', '닫기']);
  assert.deepEqual({ ...PICK_COPY.errors }, {
    AUTH_CHANGED: '로그인 계정이 바뀌어 비교 화면을 닫았습니다.',
    ACCOUNT_CHANGED: '로그인 계정이 바뀌어 비교 화면을 닫았습니다.',
    TOO_FEW: '비교할 후보가 2개 이상 필요합니다.',
    TOO_MANY: '한 번에 16개까지 비교할 수 있습니다.',
    SECRET_DETECTED: 'API 키나 비밀번호 같은 비밀값이 감지되어 진행하지 않았습니다.',
    PROJECT_SCOPE_ISOLATED: '고객사 전용 프로젝트의 기준은 내 모티프에 섞지 않습니다.',
    SLOT_USER_CONTENT_FULL: '모티프에 직접 적어 두신 내용이 길어 덮어쓰지 않았습니다. Pick 기준표에는 정상 저장되었습니다.',
    SLOT_USER_MODIFIED: '모티프에서 직접 수정하신 내용이 있어 덮어쓰지 않고 그대로 두었습니다.',
    VALUE: '입력 형식을 확인한 뒤 다시 시도해 주세요.',
  });
  for (const s of walk(PICK_COPY)) assert.ok(!BANNED.test(s), s);
  assert.ok(Object.isFrozen(PICK_COPY) && Object.isFrozen(PICK_COPY.errors));
});

test('error codes map to the table; ACCOUNT_CHANGED is the AUTH_CHANGED alias and unknown codes read as VALUE', () => {
  assert.equal(pickErrorText('ACCOUNT_CHANGED'), pickErrorText('AUTH_CHANGED'));
  assert.equal(pickErrorText('NOT_QUALIFIED'), PICK_COPY.errors.VALUE);
  assert.equal(pickErrorText(undefined), PICK_COPY.errors.VALUE);
  assert.equal(motifNotice('OK'), '');
  assert.equal(motifNotice('PENDING'), '');
  assert.equal(motifNotice('SLOT_USER_MODIFIED'), PICK_COPY.errors.SLOT_USER_MODIFIED);
});

test('progress text fills the three fixed lines and shows the final only in a tiebreak', () => {
  assert.deepEqual(pickProgressText({ current: 3, remainingEstimate: 4, tiebreak: false }), { current: '비교 3회', remaining: '남은 비교 약 4회', tiebreak: '' });
  assert.deepEqual(pickProgressText({ current: 4, remainingEstimate: 1, tiebreak: true }).tiebreak, '공동 1위 결승 비교');
});

test('arena state: loading, match, chip toggle, completed, no_winner with unplayed, AUTH_CHANGED closes, stale answers keep the match', () => {
  let s = arenaReduce(initialArenaState(), { type: 'start' });
  assert.equal(s.phase, 'loading');
  const match = { matchId: 'm1', leftId: 'a', rightId: 'b' };
  s = arenaReduce(s, { type: 'response', res: { ok: true, status: 'running', sessionId: 'f'.repeat(24), match, progress: { current: 1, remainingEstimate: 1 } } });
  assert.deepEqual([s.phase, s.match, s.sessionId], ['match', match, 'f'.repeat(24)]);
  s = arenaReduce(s, { type: 'chip', chip: 'trust' });
  assert.equal(s.chip, 'trust');
  assert.equal(arenaReduce(s, { type: 'chip', chip: 'trust' }).chip, null, '다시 누르면 푼다');
  assert.equal(arenaReduce(s, { type: 'chip', chip: 'mood' }).chip, null, '닫힌 4종만');
  assert.equal(arenaReduce(s, { type: 'response', res: { ok: false, code: 'STALE_MATCH' } }).phase, 'match');
  const done = arenaReduce(s, { type: 'response', res: { ok: true, status: 'completed', winnerId: 'b', reveal: [] } });
  assert.deepEqual(arenaOutcome(done), { title: PICK_COPY.doneTitle, sub: PICK_COPY.doneSub, winnerId: 'b', canConfirm: true, unplayedId: null });
  const none = arenaReduce(s, { type: 'response', res: { ok: true, status: 'no_winner', winnerId: null, commonBothBad: true } });
  assert.deepEqual([arenaOutcome(none).title, arenaOutcome(none).sub, arenaOutcome(none).canConfirm], [PICK_COPY.noWinnerTitle, PICK_COPY.noWinnerSubCommon, false]);
  const bye = arenaReduce(s, { type: 'response', res: { ok: true, status: 'no_winner', winnerId: null, unplayedCandidateId: 'c', commonBothBad: false } });
  assert.deepEqual([arenaOutcome(bye).sub, arenaOutcome(bye).unplayedId, arenaOutcome(bye).unplayedText], [PICK_COPY.noWinnerSubNone, 'c', PICK_COPY.unplayed]);
  // completed라도 winnerId가 없으면 확정하지 않는다
  assert.equal(arenaReduce(s, { type: 'response', res: { ok: true, status: 'completed', winnerId: null } }).phase, 'no_winner');
  for (const code of ['AUTH_CHANGED', 'ACCOUNT_CHANGED']) {
    const c = arenaReduce(s, { type: 'response', res: { ok: false, code } });
    assert.deepEqual([c.phase, c.closedByAuth, c.error, c.match], ['closed', true, PICK_COPY.errors.AUTH_CHANGED, null]);
  }
  const err = arenaReduce(s, { type: 'response', res: { ok: false, code: 'SECRET_DETECTED' } });
  assert.deepEqual([err.phase, err.error], ['error', PICK_COPY.errors.SECRET_DETECTED]);
  assert.equal(canConfirmWinner({ ok: true, status: 'completed', winnerId: 'a' }), true);
  assert.equal(canConfirmWinner({ ok: true, status: 'no_winner', winnerId: null }), false);
  assert.equal(canConfirmWinner({ ok: true, status: 'completed', winnerId: '' }), false);
});

test('candidates: each room maps to closed attrs only, fewer than two gives none, and the wire form drops sourceKey', () => {
  const tab = (key, surface, headline) => ({ key, label: '시안 ' + key, name: '이름 ' + key, palette: { primary: '#112233', secondary: '#223344', accent: '#334455', surface, ink: '#111111' }, hero: { headline, subline: '부제' }, tagline: '슬로건', contrast: [{ key: 'inkOnSurface', grade: 'AA' }] });
  const br = candidatesFromBranding([tab('o1', '#0A0A0A', '첫 문장'), tab('o2', '#FFF4E0', '두 번째'), { key: 'kit' }]);
  assert.equal(br.length, 2);
  assert.deepEqual(br.map(c => [c.id, c.sourceKey, c.kind, c.attrs.surfaceTone, c.attrs.contrastGrade]), [['b1', 'o1', 'palette', 'dark', 'AA'], ['b2', 'o2', 'palette', 'warm', 'AA']]);
  assert.deepEqual(candidatesFromBranding([tab('o1', '#000000', 'x')]), []);
  const hp = candidatesFromHomepage([{ id: 'A', name: '깔끔', html: '<p>a</p>', sections: [] }, { id: 'B', name: '잡지', html: '<p>b</p>', sections: [1, 2, 3, 4, 5, 6] }]);
  assert.deepEqual(hp.map(c => [c.sourceKey, c.kind, c.attrs.layoutStyle]), [['A', 'html', 'minimal'], ['B', 'html', 'dense']]);
  const idea = candidatesFromIdea([{ label: '후보 A', text: '1. 첫째\n2. 둘째', sources: [{ name: '기획 직원', model: 'qwen' }] }, { label: '후보 B', text: '짧게' }]);
  assert.deepEqual(idea.map(c => [c.kind, c.attrs.hasLeadingNumber, c.attrs.bulletBucket]), [['text', 'true', 'few'], ['text', 'false', 'none']]);
  assert.equal(idea[0].revealLabel, '기획 직원');
  assert.ok(!idea[0].content.includes('qwen'));
  assert.equal(candidatesFromTexts(['가', '', '  ', '나']).length, 2);
  const wire = toWireCandidates(br);
  assert.ok(wire.every(c => !('sourceKey' in c)));
  for (const c of [...br, ...hp, ...idea]) for (const [k, v] of Object.entries(c.attrs)) assert.ok(PICK_ATTR_WHITELIST[k].includes(v), k);
  assert.deepEqual(sanitizePickAttrs({ surfaceTone: 'neon', copyTone: 'warm', extra: 'x', hasLeadingNumber: true }), { copyTone: 'warm', hasLeadingNumber: 'true' });
  assert.equal(textAttrs('가'.repeat(700)).charBucket, 'long');
});

test('scope: self or client with a valid non-reserved project id only', () => {
  assert.deepEqual(pickScope(), { compartmentId: 'personal', scopeKind: 'self' });
  assert.deepEqual(pickScope({ compartmentId: 'company', scopeKind: 'client', projectId: 'acme-2' }), { compartmentId: 'company', scopeKind: 'client', projectId: 'acme-2' });
  for (const projectId of ['default', 'self', 'global', 'ACME', '']) assert.equal(pickScope({ scopeKind: 'client', projectId }), null);
  assert.equal(pickScope({ compartmentId: 'team' }), null);
});

test('rubric actions keep unlinking the motif and deleting the rule apart', () => {
  const rule = { key: 'copy_tone|copyTone|concise|adopt', domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'concise', polarity: 'adopt', pinned: false, motifLinked: true };
  const linked = ruleActions(rule, { motifAvailable: true });
  assert.deepEqual(linked.map(a => [a.label, a.action]), [['기준 고정', 'toggleRubricPin'], ['모티프 연동만 해제', 'unlinkMotifRule'], ['기준 삭제', 'deleteRubricRule']]);
  assert.deepEqual(linked[1].input, { key: rule.key });
  assert.deepEqual(linked[0].input, { key: rule.key, pinned: true });
  const unlinked = ruleActions({ ...rule, motifLinked: false, pinned: true }, { motifAvailable: true });
  assert.deepEqual(unlinked.map(a => a.label), ['기준 고정', '모티프에 함께 반영', '기준 삭제']);
  assert.equal(unlinked[0].input.pinned, false);
  assert.deepEqual(ruleActions(rule, { motifAvailable: false }).map(a => a.action), ['toggleRubricPin', 'deleteRubricRule'], '고객사 프로젝트에는 모티프 단추가 없다');
  const sug = suggestionActions({ domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'concise', polarity: 'adopt' }, { motifAvailable: true });
  assert.deepEqual(sug.map(a => [a.label, a.action, a.input?.motif]), [['취향 기준표에 반영', 'applyRubricRule', undefined], ['모티프에 함께 반영', 'applyRubricRule', true], ['이번 선택만 쓰기', null, undefined]]);
  assert.deepEqual([...PICK_DOMAINS], ['design_visual', 'copy_tone', 'biz_strategy', 'reply_voice', 'shortform_hook']);
  assert.deepEqual([...PICK_REASON_CHIPS], ['clean', 'impact', 'trust', 'voice']);
});

test('candidatesFromTexts keeps the typed box number in the title when empty boxes are skipped (B8)', () => {
  const c = candidatesFromTexts(['첫 칸', '', '셋째 칸']);
  assert.deepEqual(c.map(x => x.title), ['후보 1', '후보 3']);
  assert.deepEqual(c.map(x => x.sourceKey), ['0', '2']);
  assert.deepEqual(c.map(x => x.id), ['t1', 't2'], '본체로 가는 id는 차례대로다');
});

test('sanitizePickAttrs ignores prototype keys such as toString and constructor without throwing (B9)', () => {
  assert.deepEqual(sanitizePickAttrs({ toString: 'x', constructor: 'y', hasOwnProperty: 'z', __proto__: { copyTone: 'warm' }, valueOf: 'v', copyTone: 'direct' }), { copyTone: 'direct' });
  assert.deepEqual(sanitizePickAttrs(JSON.parse('{"__proto__":"dark","toString":"short"}')), {});
});
