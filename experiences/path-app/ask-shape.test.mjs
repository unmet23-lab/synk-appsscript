import test from 'node:test';
import assert from 'node:assert/strict';
import {
  maskAsk, hasIdNumber, numbersIn, strayNumbers, checkProfile, validateAskRequest, checkAskOutput, settleAnswer,
  checkVetOutput, unknownCount, answerSigPayload, checkBriefOutput, validateBriefRequest, checkEdits, ticketPayload, checkTicket,
  briefHashInput, validateCaseRequest, cleanText, ASK_CONSENT_VERSION, CASE_CONSENT_VERSION, MASK_TOKEN,
  validateBriefEditRequest, checkBriefEditOutput, validateAskReply, profileText
} from './ask-shape.mjs';

const UUID = '6f1c2a7e-3b4d-4c5e-8f90-1a2b3c4d5e6f';
const SUB = '0b6f7a1e-2c3d-4e5f-9a0b-1c2d3e4f5a6b';
const SIG = 'A'.repeat(43);
const ai = (o = {}) => ({ role: 'ai', text: '전북대 학부는 TOPIK 3급이 필요해요.', sig: SIG, at: 1764200000000, type: 'fact', found: true, ask_where: null, rechecking: false, kind: 'none', ...o });
const ask = (o = {}) => ({ request_id: UUID, lang: 'ko', age: 'adult', consent: ASK_CONSENT_VERSION, question: '전북대 학부 한국어 조건이 뭐예요?', history: [], ...o });

const index = new Map([
  ['prog-jbnu-ug', { id: 'prog-jbnu-ug', kind: 'program', lines: { ko: ['전북대학교 학부는 TOPIK 3급 이상이 필요하다.', '한 학기 등록금은 2,345,000원이다.'], en: ['TOPIK level 3'] }, dates: [{ date: '2027-01-15' }], ask: { ko: '전북대 국제협력부 063-270-0000', en: 'JBNU' } }],
  ['rule-d2-local', { id: 'rule-d2-local', kind: 'rule', lines: { ko: ['지방 대학 D-2 재정 증명은 16,000,000원이다.'], en: [] }, dates: [], ask: null }],
  ['help-delete', { id: 'help-delete', kind: 'help', lines: { ko: ['내 정보에서 계정의 유학 준비 자료를 지울 수 있다.'], en: [] }, dates: [], ask: null }]
]);

test('번호 가리기: 몽골 등록번호 · 여권번호 · 한국 등록번호를 ⟦R0⟧로, 다시 가려도 같다', () => {
  const s = '제 번호는 УБ99010112 이고 여권은 E1234567, 외국인등록번호 990101-5123456 이에요. TOPIK 3급, 2027년.'; // 공개허용: 지어낸 시험 번호(가리기 시험)
  const m = maskAsk(s);
  assert.ok(!/УБ99010112|E1234567|990101-5123456/.test(m)); // 공개허용: 지어낸 시험 번호(가리기 시험)
  assert.equal((m.match(/⟦R0⟧/g) || []).length, 3);
  assert.equal(maskAsk(m), m);
  assert.match(m, /TOPIK 3급, 2027년/);
  assert.equal(hasIdNumber(s), true);
  assert.equal(hasIdNumber(m), false);
  assert.equal(MASK_TOKEN, '⟦R0⟧');
});

test('번호 가리기 경계: 물어보기 경로(설계 검토 path-mask-boundary-20261130의 21 · 40 · 43 · 44)', () => {
  assert.equal(maskAsk(cleanText('Нэр\tАБ01010123\tУБ гэж байна')), 'Нэр ⟦R0⟧ УБ гэж байна', '21: 탭은 빈칸이 되고 붙은 번호를 가린다');
  assert.equal(cleanText('Оноо\t72\t96'), 'Оноо 72 96', '탭은 빈칸이라 점수가 붙지 않는다');
  assert.equal(maskAsk('РД\nУБ\n\n96031511'), 'РД\nУБ\n\n⟦R0⟧', '40: 낱말이 있으면 빈 줄을 건너뛴다');
  const twice = maskAsk('E1234567УБ96031511 гэж бичсэн');
  assert.equal(twice, '⟦R0⟧⟦R0⟧ гэж бичсэн', '43: 앞 번호를 가린 뒤에 보이는 번호까지 가린다');
  assert.equal(maskAsk(twice), twice);
  assert.equal(hasIdNumber(twice), false);
  for (const s of ['apply by 20250315', 'Is it 20250315?', 'ok\n99112233']) assert.equal(maskAsk(s), s, `44: 영어 문장의 날짜와 줄바꿈 — ${JSON.stringify(s)}`);
  assert.equal(maskAsk('Passport M 12345678'), 'Passport ⟦R0⟧', '날짜 꼴이 아닌 여권 번호는 가린다');
  for (const s of ['Passport M 20190512', 'Passport M 20250315', 'Passport M\u202F12345678', '여권번호: M\u202F12345678', '여권번호: M\n12345678', '여권번호:\nM12345678',
    'Passport M1234 5678', 'Паспорт дугаар: E1234 567', '여권번호 M 2019 0512']) {
    assert.ok(!/\d{3}/.test(maskAsk(s)), `여권 낱말 뒤의 번호: ${s}`);
  }
  assert.equal(maskAsk('By 20250315'), '⟦R0⟧', '대문자로 시작한 두 자는 날짜 예외가 아니다(더 가리는 쪽)');
  assert.equal(maskAsk('Passport E1234 567 2 adults'), 'Passport ⟦R0⟧ 2 adults', '여권번호 다음 칸의 숫자는 남긴다');
  assert.equal(maskAsk('참여권 안내 (apply by 20250315)'), '참여권 안내 (apply by 20250315)', '낱말 속의 「여권」은 여권 낱말이 아니다');
  assert.equal(maskAsk('Passport M12345678. Please apply by 20250315'), 'Passport ⟦R0⟧. Please apply by 20250315', '여권 낱말의 범위는 문장 끝에서 끊긴다');
  assert.equal(maskAsk('여권번호: M\n12345678 2명'), '여권번호: ⟦R0⟧ 2명', '첫 묶음이 여덟 자이면 거기서 끝낸다');
  assert.equal(maskAsk('Passport E1234567 2 adults'), 'Passport ⟦R0⟧ 2 adults', '첫 묶음이 일곱 자이면 다음 칸 숫자를 남긴다');
  assert.equal(maskAsk('Please renew your passport\nby 20250315'), 'Please renew your passport\n⟦R0⟧', '여권 낱말 뒤는 날짜 꼴이어도 가린다(더 가리는 쪽)');
  for (const [s, want] of [['전자여권번호: M\n12345678', '전자여권번호: ⟦R0⟧'], ['Passport M12 34 5678', 'Passport ⟦R0⟧'], ['Passport E1234567-8', 'Passport ⟦R0⟧'],
    ['여권\nab 20250315', '여권\n⟦R0⟧'], ['Passport: E1234567, ab 20250315', 'Passport: ⟦R0⟧, ⟦R0⟧'], ['여권  번호: M\n12345678', '여권  번호: ⟦R0⟧'],
    ['Passport (as shown on the document)\nab 20250315', 'Passport (as shown on the document)\n⟦R0⟧'], ['여권번호: M1234567 1부', '여권번호: ⟦R0⟧ 1부'],
    ['passport (M123-4567) B2', 'passport (⟦R0⟧) B2'], ['passport ab2024-0101', 'passport ⟦R0⟧'], ['passport no. M1234567-8', 'passport no. ⟦R0⟧'],
    ['Passport ab 2025 0315', 'Passport ⟦R0⟧'], ['Passport (old passport M1234 5678): E12345678', 'Passport (old passport ⟦R0⟧): ⟦R0⟧'],
    ['Passport (adults): E12345678 ab 20250315', 'Passport (adults): ⟦R0⟧ ⟦R0⟧'], ['Passport no. (primary): ab 20250315', 'Passport no. (primary): ⟦R0⟧'],
    ['Passport no. E1234567, ab 20250315', 'Passport no. ⟦R0⟧, ⟦R0⟧']]) {
    assert.equal(maskAsk(s), want, `여권 낱말 뒤의 번호: ${JSON.stringify(s)}`);
  }
  assert.ok(!/1234567/.test(maskAsk('900101 1 900101-1234567')), '줄표가 있는 온전한 주민번호를 먼저'); // 공개허용: 지어낸 시험 번호(가리기 시험)
  assert.ok(!/900101-1|234567 -/.test(maskAsk('900101-1 234567 - 1234567')), '줄표 꼴은 왼쪽부터'); // 공개허용: 지어낸 시험 번호(가리기 시험)
  assert.ok(!/4567/.test(maskAsk('900101 1 900101-123 4567')), '줄표 꼴의 뒷자리 빈칸'); // 공개허용: 지어낸 시험 번호(가리기 시험)
  for (const [s, want] of [['접수번호 123456-1 900101-1234567', '접수번호 ⟦R0⟧'], ['접수번호 123456-1 900101-\n1234567', '접수번호 ⟦R0⟧'], ['900101-1 234567 - 7654321', '⟦R0⟧'],
    ['900101 1 900101-1 234567', '⟦R0⟧'], ['Passport M12 345678 1 900101-1234567', 'Passport ⟦R0⟧'], ['Passport M1 900101-1234567', 'Passport ⟦R0⟧'], ['AB 900101-1234567', 'AB ⟦R0⟧'],
    ['Passport (ref. 900101-\n1234567) E1234567-8', 'Passport (ref. ⟦R0⟧) ⟦R0⟧'], ['E1234567-8', '⟦R0⟧']]) { // 공개허용: 지어낸 시험 번호(가리기 시험)
    assert.equal(maskAsk(s), want, `겹치는 번호 후보는 합쳐 가린다: ${JSON.stringify(s)}`);
  }
  for (const [s, want] of [['Passport (2 adults): M1234 5678', 'Passport (2 adults): ⟦R0⟧'], ['passport (2024년 발급) M123-4567', 'passport (2024년 발급) ⟦R0⟧'],
    ['passport (no. M123-4567) B2', 'passport (no. ⟦R0⟧) B2'], ['Passport (previous M1234 5678): E12345678', 'Passport (previous ⟦R0⟧): ⟦R0⟧'],
    ['passport no. (current) ab 20240101', 'passport no. (current) ⟦R0⟧'], ['Passport: (current) M1234 567', 'Passport: (current) ⟦R0⟧'],
    ['Passport (adults) no. E12345678 ab 20250315', 'Passport (adults) no. ⟦R0⟧ ⟦R0⟧'], ['Passport no. M123A4567, ab 20250315', 'Passport no. ⟦R0⟧, ⟦R0⟧'],
    ['passport [no. M123-4567]', 'passport [no. ⟦R0⟧]'], ['passport [old] M123-4567', 'passport [old] ⟦R0⟧'], ['여권번호는 M123-4567', '여권번호는 ⟦R0⟧'],
    ['여권의 번호는 M123-4567', '여권의 번호는 ⟦R0⟧'], ['여권 번호가 M12 34567', '여권 번호가 ⟦R0⟧'], ["my passport's number is M123-4567", "my passport's number is ⟦R0⟧"],
    ['Passport（旧 M123-4567）E1234567', 'Passport（旧 ⟦R0⟧）⟦R0⟧'], ['passport (see note [1]) M123-4567', 'passport (see note [1]) ⟦R0⟧'],
    ['여권은 다음 주에 나와요', '여권은 다음 주에 나와요'], ['passport (current)M123-4567', 'passport (current)⟦R0⟧'], ['Passport:M123-4567', 'Passport:⟦R0⟧'],
    ['Passport notes M123-4567', 'Passport notes ⟦R0⟧'], ['passport for my son: M12 345 678', 'passport for my son: ⟦R0⟧'],
    ['Passport (여권번호M1234 5678): E12345678', 'Passport (여권번호⟦R0⟧): ⟦R0⟧'], ['Passport: (이전 여권번호M1234 5678) E12345678', 'Passport: (이전 여권번호⟦R0⟧) ⟦R0⟧'],
    ['여권번호(구)M1234 5678', '여권번호(구)⟦R0⟧'], ['Passport (adults)M1234 5678', 'Passport (adults)⟦R0⟧'], ['Passport no.is M123A4567, ab 20250315', 'Passport no.is ⟦R0⟧, ⟦R0⟧'],
    ['Passport (primary)no. ab 20250315', 'Passport (primary)no. ⟦R0⟧'], ['Passport (primary)no. E1234567, ab 20250315', 'Passport (primary)no. ⟦R0⟧, ⟦R0⟧'],
    ['Passport [PassportM123-4567] A1', 'Passport [Passport⟦R0⟧] A1'], ['Passport [old passportM1234 5678]: E12345678', 'Passport [old passport⟦R0⟧]: ⟦R0⟧'],
    ['Passport (old no. （2024）) M123-4567', 'Passport (old no. （2024）) ⟦R0⟧'],
    ['Passport (old（No. M123-4567）): E12345678', 'Passport (old（No. ⟦R0⟧）): ⟦R0⟧'], ['Passport [old passportM123-4567]: E12345678', 'Passport [old passport⟦R0⟧]: ⟦R0⟧'],
    ['Passport E12345678, ID 900101-1234567, family members on the same form: ab 20250315 cd 20250315 ef 20250315', 'Passport ⟦R0⟧, ID ⟦R0⟧, family members on the same form: ⟦R0⟧ ⟦R0⟧ ⟦R0⟧'],
    [`Passport${' '.repeat(301)}no. E12345678 ab 20250315`, `Passport${' '.repeat(301)}no. ⟦R0⟧ ⟦R0⟧`],
    ['Passport (E\n1234567-8) A1', 'Passport (⟦R0⟧) A1'], ['Passport (M\n12345678): E12345678', 'Passport (⟦R0⟧): ⟦R0⟧'], ['Passport:      NO1234-567', 'Passport:      ⟦R0⟧'], ['Паспортын дугаарM123-4567', 'Паспортын дугаар⟦R0⟧'], ['Паспортын дугаарNo. M123-4567', 'Паспортын дугаарNo. ⟦R0⟧'], ['Паспортын дугаарM\n123-4567', 'Паспортын дугаар⟦R0⟧'],
    [`Паспортын${' '.repeat(55)}дугаарM123-4567`, `Паспортын${' '.repeat(55)}дугаар⟦R0⟧`], ['ПаспортM123-4567', 'Паспорт⟦R0⟧'],
    ['Passport (M\n76543210): E12345678', 'Passport (⟦R0⟧): ⟦R0⟧'], ['Passport copy attached 📎 for the upcoming flight, and the number is M123-4567', 'Passport copy attached 📎 for the upcoming flight, and the number is ⟦R0⟧'],
    ['Passport 📎 Please see the previous number on the scanned document 👉 M123-4567', 'Passport 📎 Please see the previous number on the scanned document 👉 ⟦R0⟧'], ['Passport 📌 printed on the previous application form under reference M123-4567', 'Passport 📌 printed on the previous application form under reference ⟦R0⟧'],
    ['Passport (current（renewed） issued in the original application as shown: M123-4567)', 'Passport (current（renewed） issued in the original application as shown: ⟦R0⟧)']]) {
    assert.equal(maskAsk(s), want, `여권 표제 뒤 괄호 설명: ${JSON.stringify(s)}`);
    assert.equal(maskAsk(want), want, `다시 가려도 같다: ${JSON.stringify(s)}`);
  }
  // 붙여 쓴 몽골어 표제를 여러 갈래로 나눠 읽으면 시간이 표제 수의 거듭제곱으로 는다(마흔이면 몇 시간). 1초 안에 끝나야 한다.
  for (const s of ['Паспортын ' + 'дугаар'.repeat(40) + ' ABC123', 'паспорт'.repeat(40) + ' x', 'Passport' + ': - # '.repeat(3000) + 'x']) {
    const started = Date.now();
    maskAsk(s);
    assert.ok(Date.now() - started < 1000, `표제가 길어도 금방 끝난다: ${s.slice(0, 30)}…`);
  }
  assert.equal(maskAsk('Passport no. is ab 20250315'), 'Passport no. is ⟦R0⟧', '번호 칸 표시가 있으면 날짜 꼴이어도 가린다');
  assert.equal(maskAsk('여권 번호: M\n12345678'), '여권 번호: ⟦R0⟧', '띄어 쓴 여권 번호 표제');
  assert.equal(maskAsk('Passport (as shown on the document): ab 20250315'), 'Passport (as shown on the document): ⟦R0⟧', '표제 뒤의 괄호 설명');
  assert.ok(!/234567/.test(maskAsk('주민등록번호: 900101-1 234567')), '뒷자리 첫 숫자 뒤의 빈칸'); // 공개허용: 지어낸 시험 번호(가리기 시험)
  assert.equal(maskAsk('Регистрийн дугаар: АБ0101\n0123 2025-03-15'), 'Регистрийн дугаар: АБ⟦R0⟧\n⟦R0⟧ 2025-03-15', '다음 줄은 남은 자릿수만 읽는다');
  assert.ok(!/4567/.test(maskAsk(cleanText('주민등록번호: 900101-123\t4567'))), '뒷자리 사이의 탭(빈칸)'); // 공개허용: 지어낸 시험 번호(가리기 시험)
});
test('숫자 대조: 쉼표 · 만 · сая를 같은 금액으로 세고, 0과 1은 보지 않는다', () => {
  assert.ok(numbersIn('1,600만 원').has('16000000'));
  assert.ok(numbersIn('16 сая төгрөг').has('16000000'));
  assert.ok(numbersIn('16,000,000원').has('16000000'));
  assert.deepEqual(strayNumbers('재정 증명은 1,600만 원이고 1년 단위예요.', ['지방 대학 D-2 재정 증명은 16,000,000원이다.']), []);
  assert.deepEqual(strayNumbers('재정 증명은 2,000만 원이에요.', ['16,000,000원']), ['20000000']);
});

test('조건 사본: 고른 칸만 받고 범위를 넘으면 거절', () => {
  assert.deepEqual(checkProfile({ topik: 3, target: 'jbnu-ug' }), { topik: 3, target: 'jbnu-ug' });
  assert.equal(checkProfile(null), null);
  assert.throws(() => checkProfile({ topik: 9 }), { code: 'ASK_BAD_PROFILE' });
  assert.throws(() => checkProfile({ compare: [] }), { code: 'ASK_BAD_PROFILE' });
  assert.throws(() => checkProfile({}), { code: 'ASK_BAD_PROFILE' });
});

test('물어보기 요청: 18세 이상 · 동의 판 · 가리지 않은 번호 · 대화 꼴을 본다', () => {
  const ok = validateAskRequest(ask({ history: [{ role: 'student', text: '안녕하세요' }, ai()], profile: { topik: 3 }, topic: 'jbnu-ug' }));
  assert.equal(ok.history.length, 2);
  assert.throws(() => validateAskRequest(ask({ age: 'teen' })), { code: 'ASK_AGE' });
  assert.throws(() => validateAskRequest(ask({ consent: 0 })), { code: 'ASK_CONSENT' });
  assert.throws(() => validateAskRequest(ask({ question: '제 여권 E1234567 이에요' })), { code: 'ASK_UNMASKED' });
  assert.throws(() => validateAskRequest(ask({ question: ' 앞 빈칸' })), { code: 'ASK_BAD_QUESTION' });
  assert.throws(() => validateAskRequest(ask({ history: [ai({ sig: 'short' })] })), { code: 'ASK_BAD_HISTORY' });
  assert.throws(() => validateAskRequest(ask({ history: Array.from({ length: 17 }, () => ({ role: 'student', text: '네' })) })), { code: 'ASK_BAD_HISTORY' });
  assert.throws(() => validateAskRequest(ask({ extra: 1 })), { code: 'ASK_BAD_REQUEST' });
});

const out = (o = {}) => ({ type: 'fact', answer: '전북대 학부는 TOPIK 3급 이상이 필요해요.', cites: ['prog-jbnu-ug'], found: true, ask_where: null, rechecking: false, kind: 'none', kind_reason: '', ...o });
const settle = (o, ctx = {}) => settleAnswer(checkAskOutput(out(o)), { index, history: [], question: '조건이 뭐예요?', ...ctx });

test('서버 검사: 사실 답은 아는 근거가 있어야 하고 모르는 id는 지운다', () => {
  assert.equal(settle({}).blocked, null);
  assert.deepEqual(settle({ cites: ['prog-jbnu-ug', 'nope'] }).answer.cites, ['prog-jbnu-ug']);
  assert.equal(settle({ cites: ['nope'] }).blocked, 'no_source');
  assert.equal(settle({ type: 'clarify', cites: [], answer: '어느 대학을 생각하세요?' }).blocked, null);
});

test('서버 검사: 근거에 없는 숫자는 막고, 질문 · 조건의 숫자는 되풀이해도 된다', () => {
  assert.equal(settle({ answer: '전북대 학부는 TOPIK 4급이 필요해요.' }).blocked, 'stray_number');
  assert.equal(settle({ answer: '학생님은 5급이니 전북대 학부 조건(TOPIK 3급)을 넘어요.' }, { profile: { topik: 5 } }).blocked, null);
  assert.equal(settle({ answer: '등록금은 한 학기 234만 5천 원(2,345,000원)이에요.' }).blocked, null, '「234만 5천 원」 = 2,345,000');
  assert.equal(settle({ answer: '등록금은 한 학기 235만 원이에요.' }).blocked, 'stray_number');
});

test('서버 검사: 물을 곳 · 앱 도움말 · 급함 · 번호', () => {
  assert.equal(settle({ type: 'refer', cites: [], found: false, ask_where: 'prog-jbnu-ug', answer: '전북대 국제협력부에 물어보세요.' }).blocked, null);
  assert.equal(settle({ type: 'refer', cites: [], found: false, ask_where: 'rule-d2-local', answer: '물어보세요.' }).blocked, 'bad_refer');
  assert.equal(settle({ type: 'app_help', cites: ['help-delete'], answer: '내 정보에서 지울 수 있어요.' }).blocked, null);
  assert.equal(settle({ type: 'app_help', cites: ['rule-d2-local'], answer: '내 정보에서 지울 수 있어요.' }).blocked, 'no_help');
  const urgent = settle({ type: 'clarify', kind: 'urgent', cites: [], answer: '지금 안전한가요?' });
  assert.equal(urgent.blocked, null);
  assert.equal(urgent.answer.type, 'safety');
  assert.equal(settle({ answer: '여권 E1234567로 내세요.' }).blocked, 'id_number');
});

test('stuck: 사실을 못 찾은 답이 이 대화에서 두 번째일 때만, 다시 확인 중과 물을 곳 답은 세지 않는다', () => {
  const unknown = { found: false, cites: [], answer: '자료에 없어요.', kind: 'stuck' };
  assert.equal(settle(unknown).answer.kind, 'none');
  const prior = [ai({ found: false, text: '자료에 없어요.' })];
  assert.equal(unknownCount(prior), 1);
  assert.equal(settle(unknown, { history: prior }).answer.kind, 'stuck');
  assert.equal(settle(unknown, { history: [ai({ found: false, rechecking: true })] }).answer.kind, 'none');
  assert.equal(settle(unknown, { history: [ai({ type: 'refer', found: false, ask_where: 'prog-jbnu-ug' })] }).answer.kind, 'none');
  assert.equal(settle({ ...unknown, rechecking: true }, { history: prior }).answer.kind, 'none');
});

test('모델 출력 꼴과 검사 부르기 출력', () => {
  assert.throws(() => checkAskOutput({ ...out(), extra: 1 }), { code: 'ASK_BAD_OUTPUT' });
  assert.throws(() => checkAskOutput(out({ answer: '   ' })), { code: 'ASK_BAD_OUTPUT' });
  assert.deepEqual(checkVetOutput({ allowed: true, reason: 'none' }), { allowed: true, reason: 'none' });
  assert.deepEqual(checkVetOutput({ allowed: true, reason: 'promise' }), { allowed: false, reason: 'promise' });
  assert.throws(() => checkVetOutput({ allowed: 'yes', reason: 'none' }), { code: 'ASK_BAD_VET' });
});

test('답 서명 문자열은 칸이 하나만 달라도 달라진다', () => {
  const a = answerSigPayload(SUB, ai());
  assert.notEqual(a, answerSigPayload(SUB, ai({ found: false })));
  assert.notEqual(a, answerSigPayload(SUB, ai({ text: '전북대 학부는 TOPIK 4급이 필요해요.' })));
  assert.notEqual(a, answerSigPayload('other', ai()));
});

const body = (o = {}) => ({ situation: '몽골 고3, 전북대 학부 2027년 3월 입학 희망.', wants: '원서를 함께 준비해 주세요.', ai_done: [{ text: 'TOPIK 3급 조건 안내', cites: ['prog-jbnu-ug', 'x'] }], open: ['추천서를 누구에게 받을지'], tasks: [{ do: '원서 서류 목록 같이 점검', why: '학생이 실제로 지원을 진행한다', by: '2027-01-15' }], ...o });

test('넘김 요약: 할 일 날짜는 근거 날짜만, 두 벌 날짜가 다르면 둘 다 비우고, 까닭 없는 할 일은 거절', () => {
  const r = checkBriefOutput({ kind: 'act', student: body(), ko: body() }, { allowedDates: ['2027-01-15'], index });
  assert.equal(r.ko.tasks[0].by, '2027-01-15');
  assert.deepEqual(r.ko.ai_done[0].cites, ['prog-jbnu-ug']);
  assert.equal(r.deadline, '2027-01-15');
  const made = checkBriefOutput({ kind: 'act', student: body(), ko: body({ tasks: [{ do: '점검', why: '진행', by: '2027-02-30' }] }) }, { allowedDates: ['2027-01-15'], index });
  assert.equal(made.ko.tasks[0].by, null);
  assert.equal(made.student.tasks[0].by, null);
  assert.throws(() => checkBriefOutput({ kind: 'act', student: body(), ko: body({ tasks: [{ do: '점검', why: ' ', by: null }] }) }, { allowedDates: [], index }), { code: 'BRIEF_NO_WHY' });
  assert.throws(() => checkBriefOutput({ kind: 'urgent', student: body(), ko: body() }, { allowedDates: [], index }), { code: 'BRIEF_BAD_OUTPUT' });
  assert.equal(checkBriefOutput({ kind: 'act', student: body(), ko: body() }, { allowedDates: [], index }).deadline, null);
});

test('넘김 요약 요청: AI가 그 갈래로 연결을 권한 답이 있어야 한다', () => {
  const req = (kind, history) => ({ request_id: UUID, lang: 'mn', age: 'adult', consent: ASK_CONSENT_VERSION, kind, history });
  assert.equal(validateBriefRequest(req('act', [{ role: 'student', text: '같이 준비해 주세요' }, ai({ kind: 'act' })])).kind, 'act');
  assert.throws(() => validateBriefRequest(req('act', [{ role: 'student', text: '같이 준비해 주세요' }])), { code: 'BRIEF_NOT_OFFERED' });
  assert.throws(() => validateBriefRequest(req('act', [ai({ kind: 'none' })])), { code: 'BRIEF_NOT_OFFERED' });
  assert.throws(() => validateBriefRequest(req('synk', [ai({ kind: 'act' })])), { code: 'BRIEF_NOT_OFFERED' });
  assert.throws(() => validateBriefRequest(req('urgent', [ai({ kind: 'urgent' })])), { code: 'BRIEF_BAD_REQUEST' });
});

test('답 서명 문자열은 사람 연결 갈래가 바뀌어도 달라진다', () => {
  assert.notEqual(answerSigPayload(SUB, ai({ kind: 'none' })), answerSigPayload(SUB, ai({ kind: 'act' })));
});

test('근거 없는 답(되묻기 · 못 찾음)은 질문 · 조건 · 대화에 없는 숫자를 말하지 못한다', () => {
  assert.equal(settle({ type: 'clarify', cites: [], answer: '2027년 3월 입학을 생각하세요?' }).blocked, 'stray_number');
  assert.equal(settle({ type: 'clarify', cites: [], answer: '2027년 3월 입학을 생각하세요?' }, { question: '2027년 3월에 가고 싶어요' }).blocked, null);
  assert.equal(settle({ found: false, cites: [], answer: '자료에 없어요. 전에 말한 5급 조건도 확인해 볼게요.' }, { history: [{ role: 'student', text: '저는 5급이에요' }] }).blocked, null);
});

test('고친 줄 옮기기: 요청 꼴과 옮긴 줄의 숫자를 본다', () => {
  const r = validateBriefEditRequest({ request_id: UUID, lang: 'mn', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text: '2027 оны 1-р сарын 15 хүртэл бэлдэх' }] });
  assert.equal(r.edits[0].text_ko, null);
  assert.equal(checkBriefEditOutput({ texts: ['2027년 1월 15일까지 준비'] }, r.edits)[0].text_ko, '2027년 1월 15일까지 준비');
  assert.throws(() => checkBriefEditOutput({ texts: ['2027년 2월 15일까지 준비'] }, r.edits), { code: 'BRIEF_NUMBERS_CHANGED' });
  // 달과 날을 바꾼 번역(3월 7일 → 7월 3일)은 숫자가 같아도 거절한다.
  const swap = validateBriefEditRequest({ request_id: UUID, lang: 'mn', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text: '2027 оны 3-р сарын 7 хүртэл' }] });
  assert.throws(() => checkBriefEditOutput({ texts: ['2027년 7월 3일까지'] }, swap.edits), { code: 'BRIEF_NUMBERS_CHANGED' });
  assert.equal(checkBriefEditOutput({ texts: ['2027년 3월 7일까지'] }, swap.edits)[0].text_ko, '2027년 3월 7일까지');
  // 해가 빠진 날짜도 달 · 날로 맞댄다. 두 날짜 가운데 하나만 해를 적어도 같은 날이면 받는다.
  const noYear = validateBriefEditRequest({ request_id: UUID, lang: 'mn', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text: '3-р сарын 7 хүртэл' }] });
  assert.throws(() => checkBriefEditOutput({ texts: ['7월 3일까지'] }, noYear.edits), { code: 'BRIEF_NUMBERS_CHANGED' });
  const two = validateBriefEditRequest({ request_id: UUID, lang: 'mn', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text: '2027 оны 3-р сарын 7 болон 2027 оны 7-р сарын 3' }] });
  assert.equal(checkBriefEditOutput({ texts: ['2027년 3월 7일과 7월 3일'] }, two.edits).length, 1);
  const en = validateBriefEditRequest({ request_id: UUID, lang: 'en', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text: 'by March 7, 2027' }] });
  assert.throws(() => checkBriefEditOutput({ texts: ['2027년 7월 3일까지'] }, en.edits), { code: 'BRIEF_NUMBERS_CHANGED' });
  // 영어 달 이름은 맞게 옮기면 받는다(달 숫자가 한쪽에만 있어도).
  assert.equal(checkBriefEditOutput({ texts: ['2027년 3월 7일까지'] }, en.edits)[0].text_ko, '2027년 3월 7일까지');
  const en2 = validateBriefEditRequest({ request_id: UUID, lang: 'en', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text: 'by March 7' }] });
  assert.equal(checkBriefEditOutput({ texts: ['3월 7일까지'] }, en2.edits).length, 1);
  // 날짜 하나를 빼면 거절한다. 해는 남은 숫자로 맞대고(어느 날짜의 해인지는 모델 검사), 금액을 해로 읽지 않는다.
  assert.throws(() => checkBriefEditOutput({ texts: ['2027년 7월 3일'] }, two.edits), { code: 'BRIEF_NUMBERS_CHANGED' });
  const years = validateBriefEditRequest({ request_id: UUID, lang: 'mn', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text: '2027 оны 3-р сарын 7 болон 2028 оны 7-р сарын 3' }] });
  assert.equal(checkBriefEditOutput({ texts: ['2027년 3월 7일과 2028년 7월 3일'] }, years.edits).length, 1);
  assert.throws(() => checkBriefEditOutput({ texts: ['2027년 3월 7일과 2029년 7월 3일'] }, years.edits), { code: 'BRIEF_NUMBERS_CHANGED' });
  const range = validateBriefEditRequest({ request_id: UUID, lang: 'en', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text: 'The program runs from March 7 to July 3, 2027.' }] });
  assert.equal(checkBriefEditOutput({ texts: ['프로그램은 2027년 3월 7일부터 7월 3일까지 진행됩니다.'] }, range.edits).length, 1);
  const money = validateBriefEditRequest({ request_id: UUID, lang: 'en', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text: 'By March 7, 2000 won must be paid.' }] });
  assert.equal(checkBriefEditOutput({ texts: ['3월 7일까지 2000원을 내야 합니다.'] }, money.edits).length, 1);
  // 해는 1900~2099만 해로 읽는다. 소수점 앞 숫자는 해로 떼지 않는다.
  const decimal = validateBriefEditRequest({ request_id: UUID, lang: 'en', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text: 'On March 7, 1500.5 thousand won is due.' }] });
  assert.equal(checkBriefEditOutput({ texts: ['3월 7일에 1500500원을 내야 합니다.'] }, decimal.edits).length, 1);
  assert.throws(() => checkBriefEditOutput({ texts: ['3월 7일에 1500원과 5000원을 내야 합니다.'] }, decimal.edits), { code: 'BRIEF_NUMBERS_CHANGED' });
  const decimal2 = validateBriefEditRequest({ request_id: UUID, lang: 'en', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text: 'On March 7, 2000.5 thousand won is due.' }] });
  assert.equal(checkBriefEditOutput({ texts: ['3월 7일에 2000500원을 내야 합니다.'] }, decimal2.edits).length, 1);
  // 일 · 월 · 해 순서도 해와 금액을 나눈다.
  const mdy = validateBriefEditRequest({ request_id: UUID, lang: 'en', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text: 'By March 7, 2027,500 won must be paid.' }] });
  const dmy = validateBriefEditRequest({ request_id: UUID, lang: 'en', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text: 'By 7 March 2027,500 won must be paid.' }] });
  for (const e of [mdy, dmy]) assert.equal(checkBriefEditOutput({ texts: ['2027년 3월 7일까지 500원을 내야 합니다.'] }, e.edits).length, 1);
  // 달 뒤에 쉼표가 오면(「7 March, 2000,500」) 뒤 수는 금액으로 둔다.
  const dmyComma = validateBriefEditRequest({ request_id: UUID, lang: 'en', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text: 'By 7 March, 2000,500 won must be paid.' }] });
  assert.equal(checkBriefEditOutput({ texts: ['3월 7일까지 2000500원을 내야 합니다.'] }, dmyComma.edits).length, 1);
  assert.throws(() => checkBriefEditOutput({ texts: ['3월 7일까지 2000원과 500원을 내야 합니다.'] }, dmyComma.edits), { code: 'BRIEF_NUMBERS_CHANGED' });
  const dmy2 = validateBriefEditRequest({ request_id: UUID, lang: 'en', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text: 'Pay by 7 March 2027.' }] });
  assert.equal(checkBriefEditOutput({ texts: ['2027년 3월 7일까지 내세요.'] }, dmy2.edits).length, 1);
  assert.throws(() => checkBriefEditOutput({ texts: ['2027년 7월 3일까지 내세요.'] }, dmy2.edits), { code: 'BRIEF_NUMBERS_CHANGED' });
  assert.throws(() => checkBriefEditOutput({ texts: [] }, r.edits), { code: 'BRIEF_BAD_OUTPUT' });
  assert.throws(() => validateBriefEditRequest({ request_id: UUID, lang: 'mn', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [] }), { code: 'BRIEF_BAD_REQUEST' });
  assert.throws(() => validateBriefEditRequest({ request_id: UUID, lang: 'mn', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text: 'x', text_ko: '가짜' }] }), { code: 'BRIEF_BAD_REQUEST' });
});

test('서버 답: 급함 차례는 safety · urgent여야 하고, 한도는 다시 열리는 때를 준다', () => {
  assert.equal(validateAskReply({ status: 'urgent', turn: ai({ type: 'safety', kind: 'urgent', found: false }) }).status, 'urgent');
  assert.throws(() => validateAskReply({ status: 'urgent', turn: ai() }), { code: 'ASK_BAD_REPLY' });
  assert.equal(validateAskReply({ status: 'done', turn: ai({ kind: 'act' }), cites: ['prog-jbnu-ug'], kind: 'act' }).status, 'done');
  assert.throws(() => validateAskReply({ status: 'done', turn: ai({ kind: 'act' }), cites: [], kind: 'none' }), { code: 'ASK_BAD_REPLY' });
  assert.throws(() => validateAskReply({ status: 'limit' }), { code: 'ASK_BAD_REPLY' });
  assert.equal(validateAskReply({ status: 'limit', reopens_at: 1764288000000 }).status, 'limit');
});

test('학생 고침: 상황 · 바라는 것은 새 줄을 못 만들고, 번호는 가린다', () => {
  assert.deepEqual(checkEdits([{ field: 'task', index: null, text: '여권 E1234567 확인', text_ko: null }])[0].text, `여권 ${MASK_TOKEN} 확인`);
  assert.throws(() => checkEdits([{ field: 'wants', index: 0, text: 'x', text_ko: null }]), { code: 'CASE_BAD_EDITS' });
  assert.throws(() => checkEdits([{ field: 'ai_done', index: 0, text: 'x', text_ko: null }]), { code: 'CASE_BAD_EDITS' });
});

test('증표: 꼴 · 만료를 보고, 정해진 문자열은 칸마다 다르다', () => {
  const now = 1764200000000;
  const t = { sub: SUB, kind: 'act', exp: now + 5 * 60000, nonce: UUID, brief_hash: 'a'.repeat(64), sig: SIG };
  assert.equal(checkTicket(t, now).kind, 'act');
  assert.throws(() => checkTicket({ ...t, exp: now - 1 }, now), { code: 'CASE_TICKET_EXPIRED' });
  assert.throws(() => checkTicket({ ...t, exp: now + 60 * 60000 }, now), { code: 'CASE_TICKET_EXPIRED' });
  assert.throws(() => checkTicket({ ...t, kind: 'urgent' }, now), { code: 'CASE_BAD_TICKET' });
  assert.notEqual(ticketPayload(t), ticketPayload({ ...t, kind: 'synk' }));
});

test('건 만들기: 넘김 · 급함 · 14~17세 셋만 받고, 다시 다듬어도 해시 입력이 같다', () => {
  const now = 1764200000000;
  const brief = checkBriefOutput({ kind: 'act', student: body(), ko: body() }, { allowedDates: ['2027-01-15'], index });
  const req = { mode: 'handoff', request_id: UUID, lang: 'mn', consent: CASE_CONSENT_VERSION,
    ticket: { sub: SUB, kind: 'act', exp: now + 60000, nonce: UUID, brief_hash: 'b'.repeat(64), sig: SIG },
    brief_ko: brief.ko, brief_student: brief.student, deadline: brief.deadline, edits: [], note: null, conversation: [{ role: 'student', text: '같이 해 주세요' }] };
  const r = validateCaseRequest(req, now);
  assert.equal(r.kind, 'act');
  assert.equal(briefHashInput(r.brief_ko, r.deadline), briefHashInput(brief.ko, brief.deadline));
  // 기한은 증표가 묶는다: 같은 요약이라도 기한이 다르면 해시 입력이 다르다.
  assert.notEqual(briefHashInput(brief.ko, '2027-01-13'), briefHashInput(brief.ko, '2027-01-14'));
  assert.equal(validateCaseRequest({ mode: 'urgent', request_id: UUID, lang: 'ko', consent: CASE_CONSENT_VERSION, age: 'teen', guardian: true, last: '맞고 있어요' }, now).kind, 'urgent');
  // 14~17세 급함은 보호자 확인이 있어야 받는다.
  assert.throws(() => validateCaseRequest({ mode: 'urgent', request_id: UUID, lang: 'ko', consent: CASE_CONSENT_VERSION, age: 'teen', guardian: false, last: null }, now), { code: 'CASE_BAD_REQUEST' });
  assert.throws(() => validateCaseRequest({ mode: 'urgent', request_id: UUID, lang: 'ko', consent: CASE_CONSENT_VERSION, age: 'adult', last: null }, now), { code: 'CASE_BAD_REQUEST' });
  assert.equal(validateCaseRequest({ mode: 'teen', request_id: UUID, lang: 'mn', consent: CASE_CONSENT_VERSION, age: 'teen', guardian: true, kind: 'act', note: '전북대 지원' }, now).kind, 'act');
  assert.throws(() => validateCaseRequest({ mode: 'teen', request_id: UUID, lang: 'mn', consent: CASE_CONSENT_VERSION, age: 'teen', guardian: false, kind: 'act', note: 'x' }, now), { code: 'CASE_BAD_REQUEST' });
  assert.throws(() => validateCaseRequest({ mode: 'teen', request_id: UUID, lang: 'mn', consent: CASE_CONSENT_VERSION, age: 'teen', guardian: true, kind: 'urgent', note: 'x' }, now), { code: 'CASE_BAD_REQUEST' });
  assert.throws(() => validateCaseRequest({ ...req, mode: 'other' }, now), { code: 'CASE_BAD_REQUEST' });
});

test('글 다듬기는 두 번 해도 같다', () => {
  const s = '  안녕\u200B하세요\r\n\r\n\r\n\r\n둘째 줄   ';
  assert.equal(cleanText(cleanText(s)), cleanText(s));
  assert.equal(cleanText(s), '안녕하세요\n\n둘째 줄');
});

test('숫자 대조는 여덟 개 넘는 근거와 못 찾은 답이 단 근거도 본다', () => {
  const many = new Map(index);
  const ids = [];
  for (let i = 0; i < 10; i++) { const id = 'doc-x-' + i; ids.push(id); many.set(id, { id, kind: 'doc', lines: { ko: [`서류 ${i + 2}0부`], en: [] }, dates: [], ask: null }); }
  const r = settleAnswer(checkAskOutput(out({ answer: '마지막 서류는 110부예요.', cites: ids })), { index: many, history: [], question: '서류?' });
  assert.equal(r.blocked, null);
  assert.equal(r.answer.cites.length, 8);
  const nf = settleAnswer(checkAskOutput(out({ found: false, cites: ['rule-d2-local'], answer: '생활비 자료는 없지만 재정 증명은 1,600만 원이에요.' })), { index, history: [], question: '생활비?' });
  assert.equal(nf.blocked, null);
});

test('가리기: 소문자 여권번호와 차세대 한국 여권(M123A4567)도 가린다', () => {
  for (const t of ['여권은 ab1234567이에요', 'passport m123a4567', '여권 M123A4567']) assert.ok(hasIdNumber(t), t);
  assert.equal(hasIdNumber('TOPIK 3급, 2027년 3월'), false);
});

test('글 다듬기는 두 번 해도 같다(빈칸만 있는 줄 사이)', () => {
  const once = cleanText('첫 줄\n  \n \n\n둘째 줄');
  assert.equal(cleanText(once), once);
});

test('금액: 「82만 500원」은 한 수로 읽어 「82만 원」을 근거로 치지 않는다', () => {
  assert.deepEqual(strayNumbers('장학금은 82만 원이에요.', ['장학금 820,500원(82만 500원)']), ['820000']);
  assert.deepEqual(strayNumbers('장학금은 820,500원이에요.', ['장학금 820,500원(82만 500원)']), []);
  // 소수점 억과 만이 함께 오면 한 수로 읽는다(1.2억 3000만 = 1억 5,000만).
  assert.deepEqual(strayNumbers('1억 5000만 원이에요.', ['예치금 1.2억 3000만 원']), []);
  assert.deepEqual(strayNumbers('2억 3000만 원이에요.', ['예치금 1.2억 3000만 원']), ['230000000']);
});

test('넘김 요약 요청: 학생 글에 가리지 않은 번호가 있으면 받지 않는다', () => {
  const req = { request_id: UUID, lang: 'mn', age: 'adult', consent: ASK_CONSENT_VERSION, kind: 'act', history: [{ role: 'student', text: '여권은 E1234567이에요' }, ai({ kind: 'act' })] };
  assert.throws(() => validateBriefRequest(req), { code: 'BRIEF_BAD_REQUEST' });
});

test('서버 답: 전체가 쉬는 paused도 다시 여는 때를 준다', () => {
  assert.equal(validateAskReply({ status: 'paused', reopens_at: 1764288000000 }).status, 'paused');
  assert.throws(() => validateAskReply({ status: 'paused' }), { code: 'ASK_BAD_REPLY' });
});

/* 설계 검토 path-shapes-company-20261130: 가리기는 더 가리는 쪽, 고친 줄 옮기기는 양쪽 숫자가 서로 다를 때만 거절 */
test('번호 가리기: 한글 뒤에 붙은 번호 · 여러 줄 · 숨은 글자 · 전각 숫자', () => {
  const s = '등록번호АБ12345678입니다\n여권번호E12345678도요\n외국인등록번호 990101-5123456¹'; // 공개허용: 지어낸 시험 번호(가리기 시험)
  const m = maskAsk(s);
  assert.equal((m.match(/⟦R0⟧/g) || []).length, 3, m);
  assert.equal(maskAsk(m), m);
  assert.equal(hasIdNumber('Регистрийн дугаар УК\n96031511 гэсэн'), true, '두 줄로 갈린 번호'); // 공개허용: 지어낸 시험 번호(가리기 시험)
  assert.equal(cleanText('АБ１２\u00AD３４５６７８ \u{E0041}'), 'АБ12345678', '숨은 글자를 지우고 전각 숫자는 반각으로'); // 공개허용: 지어낸 시험 번호(가리기 시험)
  assert.equal(hasIdNumber('TOPIK 3급, 2027년 3월, 1,600만 원'), false);
  assert.equal(maskAsk('여권번호는 ⟦M123A4567⟧예요. 외국인등록번호 010315\u20115234567').includes('4567'), false, '자리표 괄호 안 · 비분리 하이픈'); // 공개허용: 지어낸 시험 번호(가리기 시험)
  assert.equal(cleanText(cleanText('Е\u200B\u0308')), cleanText('Е\u200B\u0308'), '두 번 다듬어도 같다');
});

test('숫자 읽기: 금액 단위 · 시각 · 「만」(오직)', () => {
  const same = (a, b) => assert.deepEqual([...numbersIn(a)].sort(), [...numbersIn(b)].sort(), `${a} | ${b}`);
  same('2 сая 500 мянган төгрөг', '250만 투그릭');
  same('1,5 сая төгрөг', '150만 투그릭');
  same('30 сая төгрөг', '3천만 투그릭');
  same('120 сая', '1억 2천만 원');
  same('14:00 цагт', '오후 2시에');
  same('09:00 цагт', '9시에');
  same('2 pm', '14시');
  assert.deepEqual([...numbersIn('TOPIK 3만 있어도 되나요')], ['3'], '「만」 뒤에 금액 낱말이 없으면 「오직」');
  assert.deepEqual([...numbersIn('월 50만')], ['500000'], '글 끝의 「만」은 단위');
  assert.deepEqual(strayNumbers('5 000 000 투그릭이 필요해요', ['재정 증명은 5,000,000투그릭이다']), [], '빈칸 천 단위의 이어 읽기');
  assert.deepEqual(strayNumbers('마감은 오후 2시 30분입니다.', ['Deadline 2:30 p.m.']), [], '2:30 p.m. = 14시 30분');
  assert.deepEqual(strayNumbers('마감은 낮 12시입니다.', ['Deadline 12 a.m.']), ['12'], '12 a.m. = 0시');
  assert.deepEqual(strayNumbers('825,000원입니다', ['82만 5천 원']), [], '82만 5천 원');
  assert.deepEqual(strayNumbers('82만 5백 원', ['820,500원']), [], '82만 5백 원');
  assert.deepEqual(strayNumbers('82만 500명', ['820,500 хүн']), [], '82만 500명');
  assert.deepEqual(strayNumbers('비용은 1,5만 원입니다.', ['15,000원']), [], '소수 쉼표 1,5만');
  assert.deepEqual(strayNumbers('접수비와 발급비는 각각\n3만\n4만 원입니다.', ['접수비 30,000원, 발급비 40,000원']), [], '금액은 줄을 넘지 않는다');
  assert.deepEqual(strayNumbers('3만 4만 원', ['30,000원 40,000원']), [], '같은 단위가 다시 나오면 다음 금액');
  assert.deepEqual(strayNumbers('2천 3백만 원', ['23,000,000원']), [], '2천 3백만 원');
  assert.deepEqual(strayNumbers('1억 2천만 원', ['120,000,000원']), [], '1억 2천만 원');
  assert.deepEqual(strayNumbers('접수비 3만 원하고 발급비 4만 원이 듭니다.', ['접수비 30,000원, 발급비 40,000원']), [], '「원하고」는 원 + 하고');
  assert.equal(maskAsk('Төрсөн он: 2008\n2026 онд төгссөн'), 'Төрсөн он: 2008\n2026 онд төгссөн', '두 줄의 해는 번호가 아니다');
  assert.deepEqual(strayNumbers('비용은 4,100원입니다.', [profileText({ topik: 4, gradePct: 100 })]), ['4100'], '조건 값끼리 천 단위로 잇지 않는다');
});

test('고친 줄 옮기기: 학생이 고칠 수 없는 차이는 막지 않고, 양쪽 숫자가 서로 다를 때만 막는다', () => {
  const edit = (text) => validateBriefEditRequest({ request_id: UUID, lang: 'mn', age: 'adult', consent: ASK_CONSENT_VERSION, edits: [{ field: 'task', index: 0, text }] }).edits;
  const pass = (src, ko) => assert.equal(checkBriefEditOutput({ texts: [ko] }, edit(src))[0].text_ko, ko, `${src} | ${ko}`);
  const stop = (src, ko) => assert.throws(() => checkBriefEditOutput({ texts: [ko] }, edit(src)), { code: 'BRIEF_NUMBERS_CHANGED' }, `${src} | ${ko}`);
  pass('хоёр жил суралцсан', '2년 공부했습니다');
  pass('3 удаа өгсөн', '세 번 봤습니다');
  pass('I will arrive in September', '9월에 도착합니다');
  pass('14:00 цагт ирнэ', '오후 2시에 옵니다');
  pass('6.10-нд ирнэ', '6월 10일에 갑니다');
  pass('7th of March', '3월 7일');
  pass('TOPIK II-д тэнцсэн', 'TOPIK II에 합격했습니다');
  pass('TOPIK II-д тэнцсэн', 'TOPIK \u2161에 합격했습니다');
  pass('5 000 000 төгрөг байгаа', '500만 투그릭이 있습니다');
  pass('2 сая 500 мянган төгрөг', '250만 투그릭');
  pass('TOPIK 3 байхад болох уу', 'TOPIK 3만 있어도 되나요');
  pass('For SNU I need TOPIK 4', '서울대는 TOPIK 4가 필요합니다');
  pass("I'm asking about TOPIK. I've taken it twice.", 'TOPIK을 문의합니다. 저는 2번 응시했습니다.');
  pass('I can visit on March 7 or on the ninth.', '3월 7일이나 3월 9일에 방문할 수 있습니다.');
  pass('Sep. 7 for 3 visits', '9월 7일에 세 번 방문');
  pass('My GPA is 3.50.', '평점은 3.5입니다.');
  pass('I only want TOPIK 3.', 'TOPIK 3만 원합니다.');
  stop('I can visit on March 7.', '3월 8일에 방문할 수 있습니다.');
  stop('My interview is on March 7 and my document deadline is on March 7.', '면접은 3월 7일이고 서류 마감은 3월 9일입니다.');
  pass('Төлбөр 5 500 вон', '비용은 5천 500원입니다.');
  pass('I only want TOPIK 3.', 'TOPIK 3만 원한다.');
  pass("Since I only want TOPIK 3, I don't need a higher level.", 'TOPIK 3만 원하므로 더 높은 급수는 필요 없습니다.');
  stop('Математик 85', '수학 58');
  stop('TOPIK 3 байгаа', 'TOPIK 4가 있습니다');
  stop('5 000 000 төгрөг', '50만 투그릭');
});
