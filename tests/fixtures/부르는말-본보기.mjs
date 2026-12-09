// 부르는 말 판정의 본보기(2026-12-08, WORLD 그룹 합류 설계 docs/WORLD_그룹합류_설계_20261207.md 3-5 원칙 표 · 7절 「부르는 말 판정」).
// tests/드라마판정.test.mjs(판정기)와 tests/드라마talk사본.test.mjs(talk 은행과 판정 사본)가 같은 두 표와 문을 적은 예를 돌린다.
// 대본(experiences/drama/s1/ep0*.mjs)에 기대지 않게 본보기 줄을 여기 둔다. 꼴은 대본과 맞춘 계약 3이다: 학생 줄의 원문 명세 안에 받는 사람(상대)과
// 부르는 말 표(부르는말: {규칙판, 아이돌|배우: {rivet|noctin: {언니|형|선배: {calls, wrongCalls}}}})를 두고, 받는 말이 있는 줄의 모범 대사와
// 허용 변형은 맨 앞에 호칭 자리 하나({호칭}, 뒤에 쉼표)를 둔다. 받는 말이 없는 막내 줄에는 호칭 자리가 없다.

export const 여섯호칭 = Object.freeze(['언니', '형', '누나', '오빠', '선배', '선배님']);
export const 조사 = Object.freeze(['아', '야', '이', '가', '은', '는', '을', '를', '도', '께', '께서', '한테', '에게', '랑', '이랑', '하고', '요']);
// 본보기의 상대 이름(설계 3-6 인물표). talk 은행은 인물표에서 찾으므로, talk 시험이 인물표와 이 표가 같은지 먼저 본다.
export const 이름 = Object.freeze({
  rivet: Object.freeze({ 리더: '카린', 비주얼: '루이', 상대역: '레아', 막내: '보니' }),
  noctin: Object.freeze({ 리더: '태혁', 비주얼: '카일', 상대역: '도하', 막내: '제이든' }),
});

// 설계 3-5 원칙 표의 네 줄.
const 칸 = (calls, wrongCalls) => ({ calls, wrongCalls });
const 아이돌 = () => ({
  rivet: { 언니: 칸(['언니'], ['형', '누나', '오빠']), 선배: 칸(['선배', '선배님'], ['형', '오빠']) },
  noctin: { 형: 칸(['형'], ['언니', '누나', '오빠']), 선배: 칸(['선배', '선배님'], ['언니', '누나']) },
});
const 배우첫답 = () => {
  const 첫답 = () => 칸(['선배님'], ['언니', '형', '누나', '오빠', '선배']);
  return { rivet: { 언니: 첫답(), 선배: 첫답() }, noctin: { 형: 첫답(), 선배: 첫답() } };
};
const 배우뒤 = () => ({
  rivet: { 언니: 칸(['언니'], ['형', '누나', '오빠', '선배님']), 선배: 칸(['선배'], ['형', '오빠', '선배님']) },
  noctin: { 형: 칸(['형'], ['언니', '누나', '오빠', '선배님']), 선배: 칸(['선배'], ['언니', '누나', '선배님']) },
});
const 막내 = () => {
  const 없음 = () => 칸([], [...여섯호칭]);
  return { rivet: { 언니: 없음(), 선배: 없음() }, noctin: { 형: 없음(), 선배: 없음() } };
};
export const 표 = (아이돌표, 배우표, 규칙판 = 'call-rules-1') => ({ 규칙판, 아이돌: 아이돌표, 배우: 배우표 });

/**
 * 본보기 대본 줄(5화 방 첫 대화의 꼴, 학생 줄 꼴 그대로). 부를 때마다 새로 만든다(시험이 고쳐도 다른 시험에 새지 않게).
 * 리더 첫 답 둘(약속 확인과 인사): 아이돌 문은 언니 · 형 · 선배, 배우 문은 네 칸 모두 선배님으로 시작한다.
 * 비주얼 답: 배우 문은 리더가 편하게 부르라고 한 뒤라 선배님을 받지 않는다. 막내 답: 호칭 없는 반말(두 문).
 */
export const 본보기줄 = () => [
  { 누가: '학생', id: 'x-call-leader', 능력: 'ko.speaking.greet', 말: '{호칭}, 내일 3시에 갈게요.', 뜻: 'I\'ll be there tomorrow at three.',
    명세: { to: 'senior', keys: [{ word: '내일' }, { word: '갈게요' }], 상대: '리더', 부르는말: 표(아이돌(), 배우첫답()) }, 방: true },
  { 누가: '학생', id: 'x-call-greet', 능력: 'ko.speaking.greet', 말: '{호칭}, 잘 부탁드려요.', 뜻: 'I look forward to working with you.',
    명세: { to: 'senior', keys: [{ word: '부탁드려요' }], 상대: '리더', 부르는말: 표(아이돌(), 배우첫답()) }, 방: true },
  { 누가: '학생', id: 'x-call-visual', 능력: 'ko.speaking.greet', 말: '{호칭}, 내일 대본을 읽어 올게요.', 뜻: 'I\'ll read the script before tomorrow.',
    명세: { to: 'senior', keys: [{ word: '대본' }, { word: '읽어 올게요' }], 상대: '비주얼', 부르는말: 표(아이돌(), 배우뒤()) }, 방: true },
  { 누가: '학생', id: 'x-call-maknae', 능력: 'ko.speaking.greet', 말: '그래, 우리 말 놓자.', 뜻: 'Sure, let\'s talk casually.',
    명세: { to: 'friend', ending: ['plain'], keys: [{ word: '말 놓자' }], 상대: '막내', 부르는말: 표(막내(), 막내()) }, 방: true },
];
/** 원문 명세(drama-spec-review-unit.mjs dramaSpecOf와 같은 꼴). 리더 줄 둘은 편하게 부르라고 하기 전의 첫 답이다. */
export const 원문명세 = (id) => { const row = 본보기줄().find((r) => r.id === id); return { id: row.id, line: row.말, ...row.명세, ...(row.명세.상대 === '리더' ? { 부르는때: '첫답' } : {}) }; };
/** 본보기 줄을 넣은 한 편(talk 은행 빌더에 넘긴다). 멤버 줄은 학생 줄 앞말이다. */
export const 본보기편 = (rows = 본보기줄()) => ({
  id: 's1e05', 촬영일: [{ 줄: rows.flatMap((row) => [{ 누가: row.명세.상대, 말: '{이름}, 왔어?' }, row]) }], 처음보는대사: [],
});

// 설계 7절 첫 표(어절 꼴) — 호칭 h, 상대 카린. [받아 적은 글, 그 호칭으로 세나]. 다른 호칭도 같은 꼴로 돌린다.
export const 어절꼴 = (h, 상대 = '카린') => [
  [h, true],
  ...조사.map((p) => [h + p, true]),
  [상대 + h, true], [상대 + h + '가', true], [상대 + h + '요', true],
  [`${h}, 내일 3시에 갈게요.`, true], [`내일 ${h}${조사[3]} 같이 가요.`, true],
  // 다른 말이 앞이나 뒤에 붙음(설계의 예: 대선배님 · 형광펜으로 · 형이야 · 언니들 · 언니한테는).
  ['대' + h, false], [h + '광펜으로', false], [h + '이야', false], [h + '들', false], [h + '한테는', false], [h + '님', false],
  ['하린' + h, false], [상대 + h + '한테는', false], [`내일 ${h}들이랑 같이 가요.`, false],
];

// 설계 7절 둘째 표(칸) — 여섯 호칭과 세 칸(받는 말, 받지 않는 말, 어느 쪽도 아님) 모두. 모범 대사는 받는 말의 첫 호칭으로 시작한다.
// [호칭, 칸, 셈, 명세의 calls, 명세의 wrongCalls, 받아 적은 글, 기대(pass | call-wrong | call-unheard), 견줄 글(어느 쪽도 아님: 그 호칭만 뺀 글)]
export function 칸표경우() {
  const out = [];
  for (const h of 여섯호칭) {
    const [c, w] = 여섯호칭.filter((x) => x !== h);
    out.push([h, '받는 말', true, [h], [w], `${h}, 내일 3시에 갈게요.`, 'pass']);
    out.push([h, '받는 말', false, [h], [w], '내일 3시에 갈게요.', 'call-unheard']);
    out.push([h, '받지 않는 말', true, [c], [h], `${h}, 내일 3시에 갈게요.`, 'call-wrong']);
    out.push([h, '받지 않는 말', true, [c], [h], `${c}, ${h}, 내일 3시에 갈게요.`, 'call-wrong']); // 받는 말을 함께 불렀어도
    out.push([h, '받지 않는 말', false, [c], [h], `${c}, 내일 3시에 갈게요.`, 'pass']);
    out.push([h, '받지 않는 말', true, [], [h], `${h}, 내일 3시에 갈게요.`, 'call-wrong']); // 받는 말이 없는 칸(막내)
    out.push([h, '받지 않는 말', false, [], [h], '내일 3시에 갈게요.', 'pass']);
    out.push([h, '어느 쪽도 아님', true, [c], [w], `${c}, ${h}, 내일 3시에 갈게요.`, 'pass', `${c}, 내일 3시에 갈게요.`]);
    out.push([h, '어느 쪽도 아님', true, [c], [w], `${h}, 내일 3시에 갈게요.`, 'call-unheard', '내일 3시에 갈게요.']);
    out.push([h, '어느 쪽도 아님', false, [c], [w], `${c}, 내일 3시에 갈게요.`, 'pass']);
  }
  return out;
}

// 설계 7절의 문을 적은 예(316줄 전부)와 장의 완료 조건이 든 예. [줄 id, 문, addr, team, 받아 적은 글, 기대(pass | call-wrong | call-unheard | ending)]
export const 문예 = [
  // 아이돌 문, addr 언니(리벳) — 리더 카린에게.
  ['x-call-leader', 'idol', '언니', 'rivet', '언니, 내일 3시에 갈게요', 'pass'],
  ['x-call-leader', 'idol', '언니', 'rivet', '카린언니, 내일 3시에 갈게요', 'pass'],
  ['x-call-leader', 'idol', '언니', 'rivet', '형, 내일 3시에 갈게요', 'call-wrong'],
  ['x-call-leader', 'idol', '언니', 'rivet', '오빠, 내일 3시에 갈게요', 'call-wrong'],
  ['x-call-leader', 'idol', '언니', 'rivet', '선배님, 내일 3시에 갈게요', 'call-unheard'],
  ['x-call-leader', 'idol', '언니', 'rivet', '내일 3시에 갈게요', 'call-unheard'],
  // 아이돌 문, addr 선배(리벳) — 비주얼에게. 손위에게 낸 「선배님」도 붙는다.
  ['x-call-visual', 'idol', '선배', 'rivet', '선배, 내일 대본을 읽어 올게요', 'pass'],
  ['x-call-visual', 'idol', '선배', 'rivet', '선배님, 내일 대본을 읽어 올게요', 'pass'],
  ['x-call-visual', 'idol', '선배', 'rivet', '형, 내일 대본을 읽어 올게요', 'call-wrong'],
  ['x-call-visual', 'idol', '선배', 'rivet', '언니, 내일 대본을 읽어 올게요', 'call-unheard'],
  ['x-call-visual', 'idol', '선배', 'rivet', '대선배님, 내일 대본을 읽어 올게요', 'call-unheard'],
  // 배우 문, addr 선배(두 팀) — 리더 첫 답은 선배님만, 리더가 편하게 부르라고 한 뒤 비주얼에게는 선배만.
  ...['rivet', 'noctin'].flatMap((team) => [
    ['x-call-greet', 'actor', '선배', team, '선배님, 잘 부탁드려요', 'pass'],
    ['x-call-greet', 'actor', '선배', team, '선배, 잘 부탁드려요', 'call-wrong'],
    ['x-call-greet', 'actor', '선배', team, '언니, 잘 부탁드려요', 'call-wrong'],
    ['x-call-visual', 'actor', '선배', team, '선배, 내일 대본을 읽어 올게요', 'pass'],
    ['x-call-visual', 'actor', '선배', team, '선배 내일 대본을 읽어 올게요', 'pass'],
    ['x-call-visual', 'actor', '선배', team, '선배님, 내일 대본을 읽어 올게요', 'call-wrong'],
    ['x-call-visual', 'actor', '선배', team, '대선배님, 내일 대본을 읽어 올게요', 'call-unheard'],
    ['x-call-visual', 'actor', '선배', team, '내일 대본을 읽어 올게요', 'call-unheard'],
  ]),
  // 배우 문, addr 언니: 출연진 방 첫 답에서 선배님 대신 언니, 편하게 부르라고 한 뒤 비주얼에게 선배님.
  ['x-call-leader', 'actor', '언니', 'rivet', '언니, 내일 3시에 갈게요', 'call-wrong'],
  ['x-call-visual', 'actor', '언니', 'rivet', '선배님, 내일 대본을 읽어 올게요', 'call-wrong'],
  ['x-call-visual', 'actor', '언니', 'rivet', '언니, 내일 대본을 읽어 올게요', 'pass'],
  // addr 형: 출연진 방 첫 답에서 선배님 대신 형, 비주얼에게 낸 「형광펜으로 …」(두 문).
  ['x-call-greet', 'actor', '형', 'noctin', '형, 잘 부탁드려요', 'call-wrong'],
  ['x-call-greet', 'actor', '형', 'noctin', '선배님, 잘 부탁드려요', 'pass'],
  ['x-call-visual', 'idol', '형', 'noctin', '형광펜으로 표시하고 내일 대본을 읽어 올게요', 'call-unheard'],
  ['x-call-visual', 'actor', '형', 'noctin', '형광펜으로 표시하고 내일 대본을 읽어 올게요', 'call-unheard'],
  ['x-call-visual', 'idol', '형', 'noctin', '형, 내일 대본을 읽어 올게요', 'pass'],
  // 막내(두 문): 이름을 부른 반말과 이름 없는 반말은 붙고, 호칭은 틀린 호칭, 높임은 끝맺음.
  ...['idol', 'actor'].flatMap((door) => [
    ['x-call-maknae', door, '형', 'noctin', '제이든아, 우리 말 놓자', 'pass'],
    ['x-call-maknae', door, '형', 'noctin', '그래, 우리 말 놓자', 'pass'],
    ['x-call-maknae', door, '형', 'noctin', '형, 우리 말 놓자', 'call-wrong'],
    ['x-call-maknae', door, '형', 'noctin', '제이든 씨, 우리 말 놓아요', 'ending'],
    ['x-call-maknae', door, '선배', 'noctin', '선배, 우리 말 놓자', 'call-wrong'],
    ['x-call-maknae', door, '언니', 'rivet', '보니야, 우리 말 놓자', 'pass'],
    ['x-call-maknae', door, '언니', 'rivet', '언니, 우리 말 놓자', 'call-wrong'],
  ]),
];
