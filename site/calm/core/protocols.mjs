// SYNK Calm 정본 장면과 확정 문구표. 화면에 나온 문구는 까닭 없이 바꾸지 않는다.
// 문구는 효과나 치료를 단정하지 않는다. 앱 소개서 13쪽 「약속하지 않는 것」과 맞추고, 연구 요약에는 그 연구가 살핀 것만 적는다(2026-12-18).
// 장면 이름은 cardTitle, 쓰는 때는 cardFeeling 한 칸씩만 둔다. 세 방을 담으면서 숨과 소리가 달라진 자리의 설명을 새 사실에 맞췄다(2026-12-25).

const deepFreeze = (obj) => {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const key of Object.keys(obj)) deepFreeze(obj[key]);
  }
  return obj;
};

export const BRAND = deepFreeze({
  name: 'SYNK Calm',
  division: 'SYNK SHIFT',
});

export const LAYER_KEYS = Object.freeze(['brown', 'rain', 'wind', 'train', 'pad', 'breathWave']);

export const LAYER_META = deepFreeze({
  brown: '깊은 폭포 저음',
  rain: '처마 위 빗소리',
  wind: '새벽 숲 바람',
  train: '심야 열차 진동',
  pad: '따뜻한 화음',
  breathWave: '방의 소리',
});

// \u00a0은 그 자리에서 줄을 바꾸지 않는 띄어쓰기다. 두 줄이 될 때 뜻이 끊기는 곳에서 갈라지지 않게 한다
export const NSDR_GUIDES = deepFreeze([
  '눈꺼풀에 들어간 힘을 천천히 뺍니다',
  '미간을 넓히고 이마의\u00a0긴장을 내려놓습니다',
  '어금니 사이에 작은\u00a0틈을\u00a0두고 턱을 이완합니다',
  '양쪽 어깨를 1센티미터\u00a0아래로 떨어뜨립니다',
  '키보드를 쥐던 손가락과 손바닥의 힘을 뺍니다',
  '배가 부드럽게 부풀었다 가라앉는 움직임만 느낍니다',
  '화면 밖의 소음은 방 안의\u00a0소리에 맡겨 둡니다',
  '아무것도 판단하지 않고 지금의 호흡에 머뭅니다',
]);

export function getCurrentNsdrGuide(elapsedSec = 0) {
  const sec = Number.isFinite(elapsedSec) && elapsedSec >= 0 ? elapsedSec : 0;
  const idx = Math.floor(sec / 40) % NSDR_GUIDES.length;
  return NSDR_GUIDES[idx];
}

// goal은 닿을 숨(초). 지금 숨에서 출발해 한 번에 10분의 1씩 늘려 간다(core/course.mjs).
// audioPreset은 손님이 켜는 곁 소리(깊은 폭포 저음, 따뜻한 화음, 이어폰 입체 주파수)의 높이와 떨림이다.
export const PROTOCOLS = deepFreeze([
  {
    id: 'reset',
    cardTitle: '과열 식히기',
    cardFeeling: '머리가 뜨겁고 팽팽할 때',
    scienceLine: '지금 숨에서 출발해 들숨 3.6초, 날숨 5.9초까지 늘려 갑니다',
    mechanism: '한 번에 10분의 1씩만 길어지고, 날숨을 들숨보다 길게 둡니다. 지금 숨이 이미 이보다 길면 줄이지 않고 그대로 이어 갑니다.',
    citations: [
      { authors: 'Leslie et al.', year: 2019, journal: 'arXiv 1907.08844', summary: '일정한 빠르기로 커졌다 작아지는 음악과 듣는 사람의 숨 빠르기에 맞춘 음악을 들려주고, 과제에 집중하는 동안 호흡수와 피부 전기 활동, 심박, 뇌파가 어떻게 달라지는지 쟀습니다.' },
      { authors: 'Lehrer & Gevirtz', year: 2014, journal: 'Frontiers in Psychology', summary: '심박변이도 바이오피드백이 작용하는 가능한 원리와 분당 약 6회 호흡의 공명 현상, 그 공명과 혈압반사의 관계, 공명 속도의 개인차를 총설로 정리했습니다.' },
    ],
    goal: { inn: 3.6, out: 5.9 },
    durationsSec: [60, 180, 300],
    defaultDurationSec: 180,
    audioPreset: { amRateHz: 8.5, amEndRateHz: 9.5, amDepth: 0.22, lowpassStartHz: 460, lowpassEndHz: 620, binauralBeatHz: 8.0, binauralCarrierHz: 150, chordHz: [65.41, 130.81, 164.81, 196.0] },
  },
  {
    id: 'focus',
    cardTitle: '초점 모으기',
    cardFeeling: '생각이 여러 갈래로 흩어질 때',
    scienceLine: '지금 숨에서 출발해 들숨 5초, 날숨 7초까지 늘려 갑니다',
    mechanism: '한 번에 10분의 1씩만 길어집니다. 사운드 공간에서 따뜻한 화음을 켜면 1초에 열네 번 잘게 떨리는 화음이 함께 깔립니다.',
    citations: [
      { authors: 'Woods, Loui et al.', year: 2024, journal: 'Communications Biology', summary: '진폭 변조 빠르기와 깊이를 바꾼 음악, 핑크 노이즈를 배경으로 주의력 어려움 정도별 성인의 지속 주의 과제 수행과 대학생의 fMRI와 뇌파 반응을 살폈습니다.' },
    ],
    goal: { inn: 5, out: 7 },
    durationsSec: [180, 600, 1500],
    defaultDurationSec: 600,
    audioPreset: { amRateHz: 14.0, amEndRateHz: 14.0, amDepth: 0.25, lowpassStartHz: 780, lowpassEndHz: 780, binauralBeatHz: 14.0, binauralCarrierHz: 170, chordHz: [98.0, 130.81, 146.83, 196.0] },
  },
  {
    id: 'recover',
    cardTitle: '깊은 이완',
    cardFeeling: '눈과 머리가 묵직하게 지쳤을 때',
    scienceLine: '지금 숨에서 출발해 들숨 5초, 날숨 5초까지 늘려 갑니다',
    mechanism: '한 번에 10분의 1씩만 길어집니다. 닿은 뒤에는 1분에 여섯 번쯤 고르게 쉽니다.',
    citations: [
      { authors: 'Lehrer et al.', year: 2020, journal: 'Applied Psychophysiology and Biofeedback', summary: '심박변이도 바이오피드백 무작위 대조 연구 58편의 체계적 문헌고찰과 메타분석으로 불안, 우울, 수면 등 증상과 운동, 인지, 예술 수행을 분석했습니다.' },
    ],
    goal: { inn: 5, out: 5 },
    guided: true, // 신체 이완 안내를 켤 수 있는 장면
    durationsSec: [180, 600, 1200],
    defaultDurationSec: 600,
    audioPreset: { amRateHz: 6.5, amEndRateHz: 6.5, amDepth: 0.20, lowpassStartHz: 540, lowpassEndHz: 460, binauralBeatHz: 6.5, binauralCarrierHz: 142, chordHz: [65.41, 98.0, 146.83, 196.0] },
  },
  {
    id: 'sleep',
    cardTitle: '밤의 전환',
    cardFeeling: '잠들기 전 머리가 깨어 있을 때',
    scienceLine: '지금 숨에서 출발해 들숨 4초, 날숨 7초까지 늘려 갑니다',
    mechanism: '한 번에 10분의 1씩만 길어집니다. 끝이 가까워지면 소리가 서서히 작아지다가 조용히 꺼집니다.',
    citations: [
      { authors: 'Zaccaro et al.', year: 2018, journal: 'Frontiers in Human Neuroscience', summary: '건강한 성인의 분당 10회보다 느린 호흡법 연구 15편을 체계적 문헌고찰로 모아 자율신경 반응과 뇌 활동, 마음 상태가 어떻게 달라지는지 살폈습니다.' },
    ],
    goal: { inn: 4, out: 7 },
    fades: true, // 끝나기 전에 소리가 잦아든다
    durationsSec: [300, 900, 1800],
    defaultDurationSec: 900,
    audioPreset: { amRateHz: 7.0, amEndRateHz: 2.5, amDepth: 0.18, lowpassStartHz: 620, lowpassEndHz: 240, binauralBeatHz: 3.0, binauralCarrierHz: 136, chordHz: [65.41, 98.0, 130.81] },
  },
]);

/** 방 넷. best는 처음 들어왔을 때 골라 둘 장면이다. 커튼은 하루의 때를 따른다. own은 숨을 이끌지 않는 방이라 장면도 기록도 없다(room/own.mjs) */
export const ROOMS = deepFreeze([
  { id: 'curtain', name: '커튼', best: null },
  { id: 'window', name: '유리창', best: null, own: true },
  { id: 'strings', name: '가야금', best: 'focus' },
  { id: 'noya', name: '노야', best: 'sleep' },
]);
export const ROOM_IDS = Object.freeze(ROOMS.map((r) => r.id));
export const getRoom = (id) => ROOMS.find((r) => r.id === id) || null;

/** 하루의 때에 맞는 장면 */
export function sceneOfHour(hour) {
  if (hour >= 21 || hour < 5) return 'sleep';
  if (hour < 12) return 'focus';
  return hour < 17 ? 'reset' : 'recover';
}
/** 「내일은 가볍게」를 고른 다음 날에 놓는 방 하나. 고를 것이 없게 장면과 길이도 정해 둔다. 밤에는 자는 노야다 */
export const LIGHT_DAY = deepFreeze({ room: 'curtain', scene: 'reset', length: 180 });
export const LIGHT_NIGHT = deepFreeze({ room: 'noya', scene: 'sleep', length: 300 });
export const lightOf = (hour) => (sceneOfHour(hour) === 'sleep' ? LIGHT_NIGHT : LIGHT_DAY);
/** 그 장면에 권하는 방 */
export const roomOfScene = (id) => ({ focus: 'strings', sleep: 'noya' }[id] || 'curtain');

export const UI_COPY = deepFreeze({
  pause: '잠시 멈춤',
  resume: '이어서 하기',
  stop: '그만하기',
  binauralLabel: '이어폰 입체 주파수',
  binauralHint: '이어폰 착용 시 좌우 귀에 미세한 주파수 차이를 더합니다',
  scienceButton: '작동 원리와 논문 근거',
});

export const UX_COPY = deepFreeze({
  soundSpace: '사운드 공간',
  records: '지난 일주일',
  presets: '저장한 소리',
  nsdrGuide: '신체 이완 안내',
  nsdrHint: '넷째 숨부터 40초마다 힘을 뺄 곳을 글로 알려 드립니다',
  layersLabel: '곁에 까는 소리',
  presetPlaceholder: '조합 이름 입력',
  presetSave: '저장하기',
  presetEmpty: '저장한 소리 조합이 아직 없습니다.',
  presetFailed: '이 브라우저에 저장하지 못했습니다.',
  soundCredit: '가야금 소리는 국립국악원이 공공누리 제1유형으로 나눈 산조가야금 녹음(국악기 디지털 음원, 2018)을 다듬어 썼습니다. www.gugak.go.kr',
  weekRested: '쉰 날의 물결은 잔잔해요',
  weekEmpty: '30초 넘게 숨을 쉬면 그날의 물결이 놓여요',
  weekKept: '날짜와 방 이름만 이 기기에 남아요',
  scienceFooter: '위 논문들은 장면 설계에 참고한 외부 연구이며, SYNK Calm 자체를 시험한 것이 아닙니다.',
});

/** 내일은 가볍게. 밤에 자는 노야 곁에서 누르는 말과, 다음 날 방 하나만 놓인 화면의 말 */
export const LIGHT_COPY = deepFreeze({
  ask: '내일은 가볍게',
  again: '내일도 가볍게', // 오늘이 그날일 때
  yes: ['내일은 하나만 놓아 둘게요', '고르지 않고 바로 쉬시면 돼요'],
  no: ['내일도 방을 고르실 수 있어요'],
  failed: ['내일까지 기억하지 못해요', '이 브라우저가 저장을 막고 있어요'],
  title: '오늘은 가볍게',
  why: '말씀하신 대로 하나만 놓아 두었어요',
  others: '다른 방 보기',
});

/** 많이 힘든 손님에게 보이는 도움 전화. 두 곳 모두 하루 내내 받는다 */
export const NEAR_COPY = deepFreeze({
  title: '혼자 견디지 않으셔도 돼요',
  calls: [['109', '자살예방 상담전화'], ['1577-0199', '정신건강 위기상담전화']],
  always: '두 곳 모두 밤낮없이 전화를 받아요.',
  limit: '이 앱은 상담이나 치료를 대신하지 않아요.',
});

export const PROTOCOL_IDS = Object.freeze(PROTOCOLS.map((p) => p.id));
export const DEFAULT_PROTOCOL_ID = 'reset';

export function getProtocol(id) {
  return PROTOCOLS.find((p) => p.id === id) || null;
}
