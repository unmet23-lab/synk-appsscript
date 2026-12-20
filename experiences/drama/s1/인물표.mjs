// WORLD 시즌 1 인물표(2026-12-08, 장 261207-ACADEMY-world-idol-joins-group · 설계 docs/WORLD_그룹합류_설계_20261207.md 3-6, 4절).
// 대본은 두 팀 여덟 멤버의 이름과 두 팀 이름을 쓰지 않고 자리 키로 쓴다. 이 표가 팀(team: rivet | noctin)마다 그 자리의 이름, PULSE 번호,
// 목소리를 고른다. 기념 영상 틀과 학생이 고를 멤버 색이 팀을 따른다는 규칙도 이 표 한 곳에만 둔다(설계 3-6).
// · 두 팀은 리벳(여)과 녹틴(남)이다(12-09 유호님 「서울 드라마는 녹틴이랑 리벳으로 가야해」. 12-08까지는 오팔린과 스웰이었다).
// · 리벳의 막내 자리는 윤슬이다(12-15 PULSE 10인 재편에서 보니가 퇴역하고 윤슬이 리벳에 들어왔다. 12-20까지 공개된 4화와 5화는 보니였다).
// · 말하는 사람(누가) 자리 키: 리더 · 비주얼 · 막내 · 상대역(내 팀), 다른팀리더(다른 팀).
//   리벳은 카린이 캐스팅북에서 리더와 비주얼을 겸하므로, 이 이야기의 비주얼 자리(대본을 봐 주는 멤버)는 루이가 맡는다. 자리 키 이름은 그대로다.
//   녹틴 막내 자리의 제이든은 이 이야기 안의 자리이고, 캐스팅북의 포지션은 바꾸지 않는다. 상대역은 옥상 장면의 주원 역이다.
// · 한국어 글 자리: {리더} {비주얼} {막내} {상대역} {팀} {다른팀리더} {다른팀}. 영어 뜻 자리: {leader} {visual} {maknae} {partner} {team} {otherLeader} {otherTeam}.
//   학생 이름 자리는 지금 대본 그대로 {이름}(한국어)과 {name}(영어)이고, 채우는 쪽이 따로 넘긴다.
// · 멤버 색은 PULSE 명부(docs/마케팅/PULSE_AI모델_캐스팅_20260930/catalog.json의 groups RIVET · NOCTIN)의 색이다. 학생이 고를 색은 두 팀 여덟의 색과 겹치지 않는다.
// · 목소리는 PULSE 공식 보이스(docs/마케팅/PULSE_AI모델_캐스팅_20260930/voices.json)의 첫 판 이름이다. 녹틴 넷은 녹틴 인사 편
//   (docs/마케팅/LAB_녹틴인사_mn_20261208/기획.md)의 화자와 같다.

export const 팀값 = Object.freeze(['rivet', 'noctin']);
export const 멤버자리 = Object.freeze(['리더', '비주얼', '막내', '상대역']);
export const 다른팀자리 = Object.freeze(['다른팀리더']);
export const 말하는자리 = Object.freeze([...멤버자리, ...다른팀자리]);

const 멤버 = (자리, 이름, 영어, pulse, 색이름, 색) => Object.freeze({ 자리, 이름, 영어, pulse, 목소리: `${pulse}-voice-1`, 색이름, 색 });
const 고를색 = Object.freeze([
  Object.freeze({ id: 'coral', 이름: '코랄', 영어: 'Coral', 색: '#FB7185' }),
  Object.freeze({ id: 'lemon', 이름: '레몬', 영어: 'Lemon', 색: '#FDE047' }),
  Object.freeze({ id: 'lime', 이름: '라임', 영어: 'Lime', 색: '#A3E635' }),
]);

export const 인물표 = Object.freeze({
  rivet: Object.freeze({
    team: 'rivet', 이름: '리벳', 영어: 'RIVET',
    틀: Object.freeze({ 이름: '리벳 틀', 영어: 'RIVET frame' }),
    고를색,
    멤버: Object.freeze({
      리더: 멤버('리더', '카린', 'Karin', 'F12', '아이스 플래티넘', '#CBD5E1'),
      비주얼: 멤버('비주얼', '루이', 'Rui', 'F14', '로우 인디고', '#1E3A8A'),
      상대역: 멤버('상대역', '레아', 'Rea', 'F13', '옵시디언 블랙', '#18181B'),
      막내: 멤버('막내', '윤슬', 'Yunseul', 'F08', '코발트 리벳', '#2563EB'),
    }),
  }),
  noctin: Object.freeze({
    team: 'noctin', 이름: '녹틴', 영어: 'NOCTIN',
    틀: Object.freeze({ 이름: '녹틴 틀', 영어: 'NOCTIN frame' }),
    고를색,
    멤버: Object.freeze({
      리더: 멤버('리더', '태혁', 'Taehyuk', 'M11', '딥 옵시디언', '#0F172A'),
      비주얼: 멤버('비주얼', '카일', 'Kyle', 'M12', '문라이트 실버', '#CBD5E1'),
      상대역: 멤버('상대역', '도하', 'Doha', 'M14', '사파이어 미스트', '#60A5FA'),
      막내: 멤버('막내', '제이든', 'Jayden', 'M13', '아이스 플래티넘', '#E2E8F0'),
    }),
  }),
});

export const 다른팀 = team => (team === 'rivet' ? 'noctin' : team === 'noctin' ? 'rivet' : null);

function 팀줄(team) {
  // constructor, toString 같은 Object.prototype의 이름을 팀으로 읽지 않는다(카본 검수 A7).
  const 줄 = typeof team === 'string' && Object.hasOwn(인물표, team) ? 인물표[team] : null;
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
