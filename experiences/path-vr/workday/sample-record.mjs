/** 일터 고르기 아래에 걸린 기록 한 장의 견본. A made-up learner's sheet of the first open job, in the kept record's
 * shape. The page draws it with the same code as a real sheet and always marks it 「견본」. A test holds its fixed
 * sentences against that job's phrase table, so the sample never shows words the job does not have. */
export const SAMPLE_RECORD = Object.freeze({
  job: { id: 'care-home', title: '요양보호사의 하루', role: '요양보호사', edition: '표준판 1.0' },
  serial: 'PW-20261201-H4NW8C',
  issuedAt: '2026-12-01',
  name: '응우옌 티 마이',
  view: '화면',
  speak: '음성과 글',
  completed: { scenes: 5, of: 5, minutes: 16, replayedScenes: 1 },
  korean: { voice: 5, text: 1, example: 1, reported: 0, unaided: 5, replays: 3, hints: 1, turns: ['자기소개 차례 · 말로 답함', '비틀거리신 어르신께 말을 건네는 차례 · 예시 문장을 고름'] },
  choices: [
    { scene: '아침 인계', text: '모르는 말을 되묻는다', how: '말로 답함', reason: '' },
    { scene: '아침 인사', text: '까닭을 여쭙고 조금 뒤에 다시 온다', how: '말로 답함', reason: '어르신이 피곤해 보였어요' },
    { scene: '아침 식사', text: '스스로 드시게 곁에서 기다린다', how: '글로 답함', reason: '' },
    { scene: '오후', text: '마음을 받아 주고 이야기를 듣는다', how: '말로 답함', reason: '' },
    { scene: '저녁 인계', text: '비틀거리신 일을 보고에 넣는다', how: '말로 답함', reason: '넘어질 뻔한 것도 알려야 해요' },
  ],
  tools: [],
  own: [],
  ownForeign: false,
  reflection: { hard: '밤 근무와 몸을 돕는 일이 처음이라 걱정돼요', decision: '이 일을 더 알아보겠다' },
  ladder: [
    { label: 'TOPIK 급수와 성적 날짜', value: '3급, 2026년 10월' },
    { label: '요양보호사 교육과 자격', value: '요양보호사 교육 수료, 자격시험 준비 중' },
    { label: '체류자격', value: 'D-2' },
  ],
  reviewNote: '장면과 대사는 요양 현장 전문가의 검토를 받기 전입니다.',
});
