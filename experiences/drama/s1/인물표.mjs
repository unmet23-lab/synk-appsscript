// WORLD 시즌 1 인물표(2026-12-08, 장 261207-ACADEMY-world-idol-joins-group · 설계 docs/WORLD_그룹합류_설계_20261207.md 3-6, 4절).
// 대본은 두 팀 여덟 멤버의 이름과 두 팀 이름을 쓰지 않고 자리 키로 쓴다. 이 표가 팀(team: opalin | swell)마다 그 자리의 이름, PULSE 번호,
// 목소리를 고른다. 기념 영상 틀과 학생이 고를 멤버 색이 팀을 따른다는 규칙도 이 표 한 곳에만 둔다(설계 3-6).
// · 말하는 사람(누가) 자리 키: 리더 · 비주얼 · 막내 · 상대역(내 팀), 다른팀리더(다른 팀).
// · 한국어 글 자리: {리더} {비주얼} {막내} {상대역} {팀} {다른팀리더} {다른팀}. 영어 뜻 자리: {leader} {visual} {maknae} {partner} {team} {otherLeader} {otherTeam}.
//   학생 이름 자리는 지금 대본 그대로 {이름}(한국어)과 {name}(영어)이고, 채우는 쪽이 따로 넘긴다.
// · 멤버 색은 PULSE 명부(docs/마케팅/PULSE_AI모델_캐스팅_20260930/catalog.json의 groups)의 색이다. 학생이 고를 색은 그 넷과 겹치지 않는다.
// · 목소리는 아직 정하지 않았다(설계 10절). 실제 사람 목소리를 복제하지 않는 범위에서 정해 이 칸을 채운다.

export const 팀값 = Object.freeze(['opalin', 'swell']);
export const 멤버자리 = Object.freeze(['리더', '비주얼', '막내', '상대역']);
export const 다른팀자리 = Object.freeze(['다른팀리더']);
export const 말하는자리 = Object.freeze([...멤버자리, ...다른팀자리]);

const 멤버 = (자리, 이름, 영어, pulse, 색이름, 색) => Object.freeze({ 자리, 이름, 영어, pulse, 목소리: null, 색이름, 색 });
const 고를색 = Object.freeze([
  Object.freeze({ id: 'coral', 이름: '코랄', 영어: 'Coral', 색: '#FB7185' }),
  Object.freeze({ id: 'lemon', 이름: '레몬', 영어: 'Lemon', 색: '#FDE047' }),
  Object.freeze({ id: 'lime', 이름: '라임', 영어: 'Lime', 색: '#A3E635' }),
]);

export const 인물표 = Object.freeze({
  opalin: Object.freeze({
    team: 'opalin', 이름: '오팔린', 영어: 'OPALIN',
    틀: Object.freeze({ 이름: '오팔린 틀', 영어: 'OPALIN frame' }),
    고를색,
    멤버: Object.freeze({
      리더: 멤버('리더', '윤슬', 'Yunseul', 'F08', '오팔 펄 화이트', '#E2E8F0'),
      비주얼: 멤버('비주얼', '세린', 'Serin', 'F09', '실버 라벤더', '#C4B5FD'),
      상대역: 멤버('상대역', '미아', 'Mia', 'F10', '허니 스카이', '#7DD3FC'),
      막내: 멤버('막내', '소이', 'Soyi', 'F11', '아이스 스카이', '#BAE6FD'),
    }),
  }),
  swell: Object.freeze({
    team: 'swell', 이름: '스웰', 영어: 'SWELL',
    틀: Object.freeze({ 이름: '스웰 틀', 영어: 'SWELL frame' }),
    고를색,
    멤버: Object.freeze({
      리더: 멤버('리더', '노아', 'Noah', 'M07', '선라이트 데님', '#3B82F6'),
      비주얼: 멤버('비주얼', '시우', 'Siwoo', 'M08', '글레이셔 블루', '#93C5FD'),
      상대역: 멤버('상대역', '재윤', 'Jaeyun', 'M09', '일렉트릭 코발트', '#1D4ED8'),
      막내: 멤버('막내', '유찬', 'Yuchan', 'M10', '스모키 네이비', '#334155'),
    }),
  }),
});

export const 다른팀 = team => (team === 'opalin' ? 'swell' : team === 'swell' ? 'opalin' : null);

function 팀줄(team) {
  const 줄 = 인물표[team];
  if (!줄) throw new Error(`인물표에 없는 팀: ${team}`);
  return 줄;
}

/** 말하는 자리 키(리더 · 비주얼 · 막내 · 상대역 · 다른팀리더)를 그 팀 판의 멤버 줄로 바꾼다. 자리 키가 아니면 null. */
export function 자리사람(team, 자리) {
  const 내팀 = 팀줄(team);
  if (멤버자리.includes(자리)) return 내팀.멤버[자리];
  if (자리 === '다른팀리더') return 팀줄(다른팀(team)).멤버.리더;
  return null;
}

const 한국어자리 = Object.freeze({ 리더: '리더', 비주얼: '비주얼', 막내: '막내', 상대역: '상대역', 다른팀리더: '다른팀리더' });
const 영어자리 = Object.freeze({ leader: '리더', visual: '비주얼', maknae: '막내', partner: '상대역', otherLeader: '다른팀리더' });

/** 글 속 자리를 팀 판의 이름으로 채운다. lang은 'ko'(말 · 지문 · 쓴글)나 'en'(뜻). 학생 이름 자리({이름} · {name})는 건드리지 않는다. */
export function 자리채우기(text, team, lang = 'ko') {
  if (typeof text !== 'string' || !text.includes('{')) return text;
  const 내팀 = 팀줄(team), 남의팀 = 팀줄(다른팀(team));
  if (lang === 'en') {
    return text.replace(/\{(leader|visual|maknae|partner|otherLeader|team|otherTeam)\}/g, (_, key) =>
      key === 'team' ? 내팀.영어 : key === 'otherTeam' ? 남의팀.영어 : 자리사람(team, 영어자리[key]).영어);
  }
  return text.replace(/\{(리더|비주얼|막내|상대역|다른팀리더|팀|다른팀)\}/g, (_, key) =>
    key === '팀' ? 내팀.이름 : key === '다른팀' ? 남의팀.이름 : 자리사람(team, 한국어자리[key]).이름);
}

/** 학생이 고를 수 있는 멤버 색(그 팀 넷의 색과 겹치지 않는다). */
export const 고를멤버색 = team => 팀줄(team).고를색;
/** 기념 영상 틀(팀의 속성). */
export const 기념틀 = team => 팀줄(team).틀;
