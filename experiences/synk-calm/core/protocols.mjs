// SYNK Calm 정본 프로토콜과 확정 문구표. 문구는 한 글자도 바꾸지 않는다.
// 문구는 효과나 치료를 단정하지 않는다. 앱 소개서 13쪽 「약속하지 않는 것」과 맞추고, 연구 요약에는 그 연구가 살핀 것만 적는다(2026-12-18).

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
  headline: '일을 잠깐 멈추고 화면의 곡선을 따라 숨을 고릅니다.',
  subheadline: '상황에 맞는 네 가지 장면에서 숨 곡선과 남은 초로 들숨과 날숨을 안내하고 여섯 가지 소리를 섞어 들려줍니다.',
});

export const LAYER_KEYS = Object.freeze(['brown', 'rain', 'wind', 'train', 'pad', 'breathWave']);

export const LAYER_META = deepFreeze({
  brown: '깊은 폭포 저음',
  rain: '처마 위 빗소리',
  wind: '새벽 숲 바람',
  train: '심야 열차 진동',
  pad: '따뜻한 화음',
  breathWave: '호흡 물결 소리',
});

export const INTENSITY_LEVELS = deepFreeze({
  gentle: { id: 'gentle', label: '약하게', amMultiplier: 0.62, breathMultiplier: 0.72 },
  balanced: { id: 'balanced', label: '보통', amMultiplier: 1.0, breathMultiplier: 1.0 },
  deep: { id: 'deep', label: '강하게', amMultiplier: 1.38, breathMultiplier: 1.25 },
});
export const INTENSITY_IDS = Object.freeze(['gentle', 'balanced', 'deep']);

export const NSDR_GUIDES = deepFreeze([
  '눈꺼풀에 들어간 힘을 천천히 뺍니다',
  '미간을 넓히고 이마의 긴장을 내려놓습니다',
  '어금니 사이에 작은 틈을 두고 턱을 이완합니다',
  '양쪽 어깨를 1센티미터 아래로 떨어뜨립니다',
  '키보드를 쥐던 손가락과 손바닥의 힘을 뺍니다',
  '배가 부드럽게 부풀었다 가라앉는 움직임만 느낍니다',
  '화면 밖의 소음을 배경의 빗소리에 맡겨 둡니다',
  '아무것도 판단하지 않고 지금의 호흡에 머뭅니다',
]);

export function getCurrentNsdrGuide(elapsedSec = 0) {
  const sec = Number.isFinite(elapsedSec) && elapsedSec >= 0 ? elapsedSec : 0;
  const idx = Math.floor(sec / 40) % NSDR_GUIDES.length;
  return NSDR_GUIDES[idx];
}

export const RATING_LABELS = deepFreeze({
  1: '아직 묵직함',
  2: '조금 풀림',
  3: '한결 편함',
  4: '차분해짐',
  5: '맑고 가벼움',
});

export const PROTOCOLS = deepFreeze([
  {
    id: 'reset',
    name: '급속 진정',
    cardTitle: '과열 식히기',
    cardFeeling: '머리가 뜨겁고 팽팽할 때',
    cardImage: './assets/state-reset.webp',
    shortTag: '깊은 한숨과 10초 호흡',
    situation: 'AI 작업으로 머리가 지끈거리고 긴장이 올라올 때',
    mechanism: '두 번 마시고 길게 내쉬는 숨부터 세 단계로 흐르며, 깊은 폭포 저음과 따뜻한 화음, 호흡 물결 소리를 들려줍니다.',
    scienceLine: '순환 한숨 + 0.1Hz 호흡 공명 + 8.5Hz 알파 변조',
    citations: [
      { authors: 'Balban et al.', year: 2023, journal: 'Cell Reports Medicine', summary: '성인 108명에게 한 달간 매일 5분씩 순환 한숨 등 세 호흡법이나 마음챙김 명상을 하게 하고 기분과 불안, 호흡수, 심박, 심박변이도를 쟀습니다.' },
      { authors: 'Lehrer & Gevirtz', year: 2014, journal: 'Frontiers in Psychology', summary: '심박변이도 바이오피드백이 작용하는 가능한 원리와 분당 약 6회 호흡의 공명 현상, 그 공명과 혈압반사의 관계, 공명 속도의 개인차를 총설로 정리했습니다.' },
    ],
    durationsSec: [180, 300, 600],
    defaultDurationSec: 180,
    breathProfile: 'reset-3stage',
    audioPreset: { noiseType: 'brown', noiseLevel: 0.58, padLevel: 0.42, breathWaveLevel: 0.72, amRateHz: 8.5, amEndRateHz: 9.5, amDepth: 0.22, lowpassStartHz: 460, lowpassEndHz: 620, binauralBeatHz: 8.0, binauralCarrierHz: 150, chordHz: [65.41, 130.81, 164.81, 196.0] },
    defaultLayers: { brown: 0.62, rain: 0.20, wind: 0.0, train: 0.0, pad: 0.42, breathWave: 0.72 },
    accentHex: '#3D6BC9',
    darkGlowHex: '#5B8DEF',
    coolColorHex: '#6BA4FF',
    heatColorHex: '#3658A6',
  },
  {
    id: 'focus',
    name: '산만함 정리',
    cardTitle: '초점 모으기',
    cardFeeling: '생각이 여러 갈래로 흩어질 때',
    cardImage: './assets/state-focus.webp',
    shortTag: '집중을 돕는 리듬과 저음 노이즈',
    situation: '생각이 여러 갈래로 흩어져 한 가지 일에 붙지 않을 때',
    mechanism: '5초 들숨과 7초 날숨을 안내하며, 높은 소리를 걸러 낸 저음 노이즈에 일정한 빠르기의 진폭 리듬을 얹어 들려줍니다.',
    scienceLine: '14Hz 베타 진폭 변조 + 브라운과 핑크 혼합 노이즈',
    citations: [
      { authors: 'Woods, Loui et al.', year: 2024, journal: 'Communications Biology', summary: '진폭 변조 빠르기와 깊이를 바꾼 음악, 핑크 노이즈를 배경으로 주의력 어려움 정도별 성인의 지속 주의 과제 수행과 대학생의 fMRI와 뇌파 반응을 살폈습니다.' },
    ],
    durationsSec: [600, 1500, 2700],
    defaultDurationSec: 600,
    breathProfile: 'steady-focus',
    audioPreset: { noiseType: 'hybrid', noiseLevel: 0.52, padLevel: 0.46, breathWaveLevel: 0.25, amRateHz: 14.0, amEndRateHz: 14.0, amDepth: 0.25, lowpassStartHz: 780, lowpassEndHz: 780, binauralBeatHz: 14.0, binauralCarrierHz: 170, chordHz: [98.0, 130.81, 146.83, 196.0] },
    defaultLayers: { brown: 0.42, rain: 0.32, wind: 0.0, train: 0.16, pad: 0.44, breathWave: 0.22 },
    accentHex: '#24448C',
    darkGlowHex: '#7DA6FF',
    coolColorHex: '#7DA6FF',
    heatColorHex: '#4C7BD9',
  },
  {
    id: 'recover',
    name: '깊은 휴식',
    cardTitle: '깊은 이완',
    cardFeeling: '눈과 머리가 묵직하게 지쳤을 때',
    cardImage: './assets/state-recover.webp',
    shortTag: '빗소리 결 노이즈와 느린 호흡',
    situation: '긴 화면 작업 뒤 눈과 머리가 묵직하게 지쳤을 때',
    mechanism: '5초 들숨과 5초 날숨에 맞춰 빗소리 결의 핑크 노이즈와 처마 위 빗소리, 새벽 숲 바람을 중심으로 들려줍니다.',
    scienceLine: '0.1Hz 호흡 공명 + 1/f 핑크 노이즈 + 6.5Hz 변조',
    citations: [
      { authors: 'Lehrer et al.', year: 2020, journal: 'Applied Psychophysiology and Biofeedback', summary: '심박변이도 바이오피드백 무작위 대조 연구 58편의 체계적 문헌고찰과 메타분석으로 불안, 우울, 수면 등 증상과 운동, 인지, 예술 수행을 분석했습니다.' },
    ],
    durationsSec: [600, 900, 1200],
    defaultDurationSec: 900,
    breathProfile: 'resonance-0.1hz',
    audioPreset: { noiseType: 'pink', noiseLevel: 0.55, padLevel: 0.48, breathWaveLevel: 0.65, amRateHz: 6.5, amEndRateHz: 6.5, amDepth: 0.20, lowpassStartHz: 540, lowpassEndHz: 460, binauralBeatHz: 6.5, binauralCarrierHz: 142, chordHz: [65.41, 98.0, 146.83, 196.0] },
    defaultLayers: { brown: 0.18, rain: 0.56, wind: 0.34, train: 0.0, pad: 0.46, breathWave: 0.64 },
    accentHex: '#3E6B58',
    darkGlowHex: '#6EC4A4',
    coolColorHex: '#6EC4A4',
    heatColorHex: '#4E8C75',
  },
  {
    id: 'sleep',
    name: '수면 전환',
    cardTitle: '밤의 전환',
    cardFeeling: '잠들기 전 뇌가 깨어 있을 때',
    cardImage: './assets/state-sleep.webp',
    shortTag: '점점 느려지는 밤 호흡',
    situation: '밤늦은 작업 뒤 뇌가 깨어 있어 잠이 오지 않을 때',
    mechanism: '긴 날숨 리듬과 함께 소리의 속도와 밝기가 서서히 낮아지다가 마지막에 조용히 꺼집니다.',
    scienceLine: '4초 들숨과 7초 날숨 + 7Hz에서 2.5Hz 하강 변조',
    citations: [
      { authors: 'Zaccaro et al.', year: 2018, journal: 'Frontiers in Human Neuroscience', summary: '건강한 성인의 분당 10회보다 느린 호흡법 연구 15편을 체계적 문헌고찰로 모아 자율신경 반응과 뇌 활동, 마음 상태가 어떻게 달라지는지 살폈습니다.' },
    ],
    durationsSec: [900, 1200, 1800],
    defaultDurationSec: 1200,
    breathProfile: 'sleep-descent',
    audioPreset: { noiseType: 'brown', noiseLevel: 0.62, padLevel: 0.40, breathWaveLevel: 0.55, amRateHz: 7.0, amEndRateHz: 2.5, amDepth: 0.18, lowpassStartHz: 620, lowpassEndHz: 240, binauralBeatHz: 3.0, binauralCarrierHz: 136, chordHz: [65.41, 98.0, 130.81] },
    defaultLayers: { brown: 0.54, rain: 0.22, wind: 0.18, train: 0.24, pad: 0.38, breathWave: 0.54 },
    accentHex: '#9C6B32',
    darkGlowHex: '#E0A96D',
    coolColorHex: '#E0A96D',
    heatColorHex: '#B87234',
  },
]);

export const BREATH_COPY = deepFreeze({
  idle: '준비가 되면 시작합니다',
  inhale: '천천히 들이마십니다',
  inhale2: '한 번 더 짧게 들이마십니다',
  exhale: '길게 내쉽니다',
  hold: '잠시 머뭅니다',
  focus: '한 가지 생각에 머뭅니다',
});

export const STAGE_COPY = deepFreeze({
  'cyclic-sigh': '1단계 순환 한숨',
  'resonance-0.1hz': '2단계 0.1Hz 호흡 공명',
  'gentle-return': '3단계 맑게 마무리',
  'steady-focus': '14Hz 집중 유지',
  'sleep-descent': '델타 하강 전환',
});

export const UI_COPY = deepFreeze({
  start: '시작하기',
  pause: '잠시 멈춤',
  resume: '이어서 듣기',
  stop: '마치기',
  restart: '다시 시작하기',
  otherMode: '다른 모드 고르기',
  tuningTitle: '사운드 튜닝',
  noiseLabel: '배경 노이즈',
  noiseTypes: { brown: '브라운', pink: '핑크', hybrid: '저역 균형' },
  breathWaveLabel: '호흡 파동',
  padLabel: '따뜻한 패드',
  binauralLabel: '이어폰 입체 주파수',
  binauralHint: '이어폰 착용 시 좌우 귀에 미세한 주파수 차이를 더합니다',
  detailTuningOpen: '소리 세부 조절',
  detailTuningClose: '세부 조절 접기',
  scienceButton: '작동 원리와 논문 근거',
  doneTitle: '뇌 식히기를 마쳤습니다.',
  todayRecoveryLabel: '오늘 회복 시간',
  sessionsUnit: '회',
  minutesUnit: '분',
});

export const UX_COPY = deepFreeze({
  homePrompt: '지금 무엇이 필요할까요',
  backToHome: '다른 장면 고르기',
  soundSpace: '사운드 공간',
  records: '회복 기록',
  presets: '저장한 소리',
  previewSound: '미리듣기 소리',
  touchBreath: '직접 호흡 맞추기',
  touchBreathHint: '화면을 누르는 동안 들이마시고, 떼면 길게 내쉽니다',
  autoCooldown: '끝나면 3분 뇌 식히기',
  autoCooldownNotice: '집중을 마치고 3분 뇌 식히기로 넘어갑니다.',
  nsdrGuide: '신체 이완 안내',
  intensityLabel: '소리 리듬 세기',
  intensityHint: '귀에 들리는 파동과 리듬의 깊이를 조절합니다',
  layersLabel: '공간 소리 조합',
  presetPlaceholder: '조합 이름 입력',
  presetSave: '저장하기',
  presetEmpty: '저장한 소리 조합이 아직 없습니다.',
  doneHeading: '회복을 마쳤습니다.',
  doneQuestion: '지금 머리가 얼마나 차분해졌나요',
  bestComboLabel: '가장 잘 맞은 조합',
  bestComboEmpty: '세션을 30초 넘게 이어 간 뒤 끝 화면에서 안정감 점수를 고르면 평균이 가장 높은 장면과 소리 조합이 기록됩니다.',
  weeklyMinutesLabel: '이번 주 회복 시간',
  avgCalmLabel: '평균 안정감',
  recent7DaysLabel: '최근 7일 회복 시간',
  recentHistoryLabel: '최근 기록',
  scienceFooter: '위 논문들은 장면 설계에 참고한 외부 연구이며, SYNK Calm 자체를 시험한 것이 아닙니다.',
});

export const PROTOCOL_IDS = Object.freeze(PROTOCOLS.map((p) => p.id));
export const DEFAULT_PROTOCOL_ID = 'reset';

export function getProtocol(id) {
  return PROTOCOLS.find((p) => p.id === id) || null;
}
