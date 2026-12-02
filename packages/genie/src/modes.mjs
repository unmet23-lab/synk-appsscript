// 지니 4가지 모드 판정과 캐릭터 대사·표정. 대사는 대화 화면에만 쓰며 내보낸 지침에는 절대 들어가지 않는다.
// 말투 정본: docs/캐릭터/가이드_정본.md §2, §2-0, §2-1, §2-3.

import { CHARACTERS, CHARACTER_NAMES, GENIE_MODES } from './schema.mjs';
import { oneLine } from './text.mjs';

export const EXPRESSION_DIR = 'docs/캐릭터/화면_1024';

/** 몽글 메인 표정 9종(설계 §2-4). */
export const MONGLE_EXPRESSIONS = Object.freeze(['본체', '궁금함', '집중', '눈웃음', '응원', '감동', '놀람', '안도', '별눈']);

/**
 * 표정 키(몽글 9종 이름) → 캐릭터별 실제 파일 표정.
 * 까몽과 마린에는 별눈 그림이 없어 성격에 맞는 표정으로 바꾼다
 * (까몽은 진짜 기쁠 때 허세 대신 으쓱, 마린은 몰래기쁨).
 */
export const EXPRESSION_MAP = Object.freeze({
  mongle: Object.freeze(Object.fromEntries(MONGLE_EXPRESSIONS.map((e) => [e, e]))),
  kkamong: Object.freeze({
    본체: '본체', 궁금함: '궁금함', 집중: '집중', 눈웃음: '눈웃음', 응원: '응원', 감동: '감동', 놀람: '놀람', 안도: '안도', 별눈: '으쓱',
  }),
  marine: Object.freeze({
    본체: '본체', 궁금함: '궁금함', 집중: '집중', 눈웃음: '눈웃음', 응원: '응원', 감동: '감동', 놀람: '놀람', 안도: '안도', 별눈: '몰래기쁨',
  }),
});

/** 표정 파일 이름(예: 몽글_별눈.webp). */
export function expressionFileName(character, expressionKey) {
  const map = EXPRESSION_MAP[character];
  if (!map) throw new TypeError(`알 수 없는 캐릭터 ${character}`);
  const expr = map[expressionKey] ?? map.본체;
  return `${CHARACTER_NAMES[character]}_${expr}.webp`;
}

export function expressionPath(character, expressionKey) {
  return `${EXPRESSION_DIR}/${expressionFileName(character, expressionKey)}`;
}

/** 모든 캐릭터가 쓰는 표정 파일 이름 목록(시험용). */
export function allExpressionFiles() {
  const files = new Set();
  for (const c of CHARACTERS) for (const key of MONGLE_EXPRESSIONS) files.add(expressionFileName(c, key));
  return [...files].sort();
}

// ─── 모드 판정 ──────────────────────────────────────────────────────

/** 깊은 지침 신호: 공감에 머문다(즉시 낙관 반전 금지). */
const HEAVY_DISTRESS = ['번아웃', '우울', '너무 힘들', '죽겠', '울고', '눈물', '아무것도 못', '무너', '지쳐서', '지쳤어', '버티기', '다 그만'];
/**
 * 가벼운 막막함 신호: 공감 뒤 조심스럽게 앞을 본다.
 * 「지침」은 「AI 지침 만들기」처럼 보통 낱말로 많이 쓰여 신호에서 뺐다.
 */
const MILD_DISTRESS = ['막막', '답답', '힘들', '지친', '지쳤', '모르겠', '어렵', '좌절', '스트레스', '자신이 없', '자신 없', '걱정', '불안', '헤매'];
/** 「포기」는 가벼운 신호다. 「포기하지 않」, 「포기 안」, 「포기 말」처럼 부정하는 말은 신호가 아니다. */
const GIVE_UP = /포기(?!\s*(?:하지\s*않|안|말|않))/u;

export function detectDistress(text) {
  const t = oneLine(text);
  if (!t) return 'none';
  if (HEAVY_DISTRESS.some((w) => t.includes(w))) return 'heavy';
  if (MILD_DISTRESS.some((w) => t.includes(w)) || GIVE_UP.test(t)) return 'mild';
  return 'none';
}

const PET_STAGES = new Set(['loading', 'idle', 'waiting', 'proofLoading']);

/**
 * 지니 모드를 고른다.
 * @param profile foldEvents 결과(없어도 된다)
 * @param signal { text?, frustration?, stage?, distress?: 'heavy'|'mild'|'none', explicitMode? }
 * @returns {{ mode, branch: 'stay'|'gentle_lift'|null, reason, expression }}
 */
export function selectGenieMode(profile, signal = {}) {
  if (GENIE_MODES.includes(signal.explicitMode)) {
    return { mode: signal.explicitMode, branch: signal.explicitMode === 'comforter' ? 'stay' : null, reason: 'explicit', expression: '본체' };
  }
  const distress = signal.distress ?? detectDistress([signal.text, signal.frustration].filter(Boolean).join(' '));
  if (distress === 'heavy') {
    return { mode: 'comforter', branch: 'stay', reason: 'heavy_distress', expression: '안도' };
  }
  if (distress === 'mild') {
    // 위로를 먼저 바란 사람은 가벼운 막막함에도 공감에 머문다.
    const prefersComfort = profile?.collabPreference === 'comforter';
    return { mode: 'comforter', branch: prefersComfort ? 'stay' : 'gentle_lift', reason: 'mild_distress', expression: prefersComfort ? '안도' : '응원' };
  }
  if (PET_STAGES.has(signal.stage)) {
    return { mode: 'pet', branch: null, reason: 'waiting_stage', expression: '집중' };
  }
  if (profile?.collabPreference === 'teacher') {
    return { mode: 'teacher', branch: null, reason: 'declared_teacher', expression: '집중' };
  }
  return { mode: 'friend', branch: null, reason: profile?.collabPreference ? 'declared_friend' : 'default', expression: '눈웃음' };
}

// ─── 대사 ───────────────────────────────────────────────────────────
// 몽글: 감탄 먼저, 물음표나 느낌표 필수, 「같이」 입버릇, 부정문 대신 긍정문.
// 까몽: 「이 몸」, 당연하다는 마침표, 허세 3박자, 다정은 퉁명스럽게.
// 마린: 느낌표·물음표 0, 브리핑체, 보고 표식, 「…」 뒤 짧은 진심.
// 위로 모드는 느낌표를 줄인 차분한 말투이고, 'stay' 분기는 낙관 반전(곧·내일·쉬워질…)을 넣지 않는다.

export const STAGES = Object.freeze([
  'greeting', 'askContext', 'listening', 'loading', 'idle', 'waiting', 'abIntro', 'abChosen',
  'predictionSealed', 'predictionSealedTie', 'predictionHit', 'predictionMiss', 'predictionTie', 'missFollowupThanks',
  'dilemmaIntro', 'dilemmaNext', 'proofLoading', 'proofIntro', 'proofRevealGenie', 'proofRevealBaseline', 'correctionSaved',
  'exportReady', 'retracted', 'error', 'comfortStay', 'comfortLift', 'comfortAbIntro',
]);

/** 화면 고지(캐릭터 대사가 아닌 화면 문구). 기본은 몽글이고, 화면은 sealedNotice(캐릭터)를 쓴다. */
export const SEALED_NOTICE = '몽글이가 봉투에 예측을 적어 뒀어요';

/** 고른 캐릭터 이름을 부르는 꼴(받침이 있으면 「몽글이가」, 없으면 「○○가」). */
export function characterSubject(character) {
  const name = CHARACTER_NAMES[character] ?? CHARACTER_NAMES.mongle;
  const code = name.charCodeAt(name.length - 1);
  const batchim = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0;
  return batchim ? `${name}이가` : `${name}가`;
}

export function sealedNotice(character) {
  return `${characterSubject(character)} 봉투에 예측을 적어 뒀어요`;
}

const LINES = Object.freeze({
  mongle: {
    greeting: ['우와! 반가워! 오늘은 어떤 일을 같이 해볼까?', '오! 왔구나! 같이 시작해 보자!'],
    askContext: ['어? 지금 제일 막힌 일이 뭐야? 한 줄이면 충분해!'],
    listening: ['응응! 끝까지 듣고 있을게!'],
    loading: ['음음! 열심히 만드는 중이야!'],
    idle: ['왔구나! 반가워! 이어서 해 볼까?'],
    waiting: ['여기서 기다리고 있을게! 천천히 해도 돼!'],
    abIntro: ['오! 두 글이 도착했어! 어느 쪽이 더 너 같아?'],
    abChosen: ['우와! 그쪽이구나! 기억해 둘게!'],
    predictionSealed: ['히히! 봉투에 적어 뒀어! 골라 보면 알려 줄게!'],
    predictionSealedTie: ["이번엔 '반반'이라고 적었어! 마음 가는 쪽을 골라 줘!"],
    predictionHit: ['우와!! 봤어?! 내 봉투가 맞혔어!'],
    predictionMiss: ['어? 내가 빗나갔네! 저쪽에서 뭐가 더 끌렸어?'],
    predictionTie: ["오! 봉투엔 '반반'이라고 적었지! 네 선택으로 하나 더 배웠어!"],
    missFollowupThanks: ['아하! 그거였구나! 다음엔 더 잘 맞혀 볼게!'],
    dilemmaIntro: ['오! 이제 짧은 질문 세 개! 마음 가는 쪽을 톡 눌러 줘!'],
    dilemmaNext: ['좋아! 다음 질문이야! 이번에도 마음 가는 쪽으로!'],
    proofLoading: ['두 답을 나란히 준비하는 중이야! 조금만 기다려 줘!'],
    proofIntro: ['어? 답변이 두 개 왔어! 이름표는 가려 뒀어! 어느 쪽이 더 너 같아?'],
    proofRevealGenie: ['우와! 네가 고른 쪽이 너를 아는 답이었어!'],
    proofRevealBaseline: ['오! 이번엔 보통 답이 더 끌렸구나! 어디가 아쉬웠는지 같이 고쳐 볼까?'],
    correctionSaved: ['오! 고친 거 바로 넣었어! 다시 비교해 볼까?'],
    exportReady: ['우와! 너만의 지침이 완성됐어! 원하는 곳에 붙여 넣어 봐!'],
    retracted: ['응! 그 기억은 지웠어! 다시 넣고 싶으면 언제든 말해 줘!'],
    error: ['어? 잠깐 길이 막혔네! 다시 해보자!'],
    comfortStay: ['음… 그랬구나. 많이 지쳤겠다… 지금은 그냥 옆에 같이 있을게!', '응… 그 마음 그대로 들었어. 서두르지 않아도 돼!'],
    comfortLift: ['그랬구나… 막막했겠다. 하나씩 천천히 같이 풀어 볼까?'],
    comfortAbIntro: ['막막했겠다… 내가 두 가지로 써 봤어! 마음 가는 쪽만 골라 줘.'],
  },
  kkamong: {
    greeting: ['훗. 왔군. 이 몸이 오늘 할 일을 봐 주지.'],
    askContext: ['막힌 게 뭐야. 이 몸한테만 특별히 말해 봐.'],
    listening: ['…듣고 있어. 이 몸은 원래 귀가 밝거든.'],
    loading: ['이 몸이 만드는 중이야. 원래 천재는 조금 걸리지.'],
    idle: ['왔군. …이 몸이 기다린 건 아니야.'],
    waiting: ['…기다리는 중이야. 이 몸은 원래 참을성이 좋거든.'],
    abIntro: ['두 개 준비했지. 이 몸 눈엔 이미 보이지만, 네가 골라 봐.'],
    abChosen: ['그쪽이군. …뭐, 이 몸도 그거 고를 생각이었어.'],
    predictionSealed: ['이 몸의 예언은 봉투 안에 있지. 고르고 나서 열어 주지.'],
    predictionSealedTie: ["이번엔 이 몸도 '반반'이라고 적었어. 네가 골라 봐."],
    predictionHit: ['훗. 이 몸이 맞혔지. …봤어? …봤지?'],
    predictionMiss: ['이 몸이 틀렸ㅇ… 아니, 시험해 본 거야! 근데 그쪽은 뭐가 좋았던 거야?'],
    predictionTie: ["봉투엔 '반반'이라고 적어 뒀지. 이 몸도 이번엔 고민했거든."],
    missFollowupThanks: ['접수. …뭐, 이 몸도 그럴 거라 생각했어.'],
    dilemmaIntro: ['이제 질문 셋이야. 이 몸이 특별히 짧게 준비했지.'],
    dilemmaNext: ['다음이야. 이 몸이 준비한 질문, 하나 더.'],
    proofLoading: ['이 몸이 두 답을 나란히 준비하는 중이야. 조금만.'],
    proofIntro: ['답이 둘이야. 이름표는 이 몸이 가렸지. 네 눈으로 골라 봐.'],
    proofRevealGenie: ['훗. 이 몸이 가르친 쪽이 이겼군.'],
    proofRevealBaseline: ['…이번엔 저쪽이군. 이 몸이 어디를 손볼지 알려 줘.'],
    correctionSaved: ['고친 거 넣었어. 이 몸은 원래 빠르거든.'],
    exportReady: ['완성이야. 이 몸이 다듬은 지침이니 아껴 쓰라고.'],
    retracted: ['지웠어. 이 몸은 비밀을 지키는 용이거든.'],
    error: ['무, 무슨 문제가… 아니, 이 몸이 일부러 멈춘 거야. 다시 해 보지.'],
    comfortStay: ['…뭐, 오늘은 이 몸이 옆에 있어 주지. 그냥.'],
    comfortLift: ['나도 처음엔 막혔ㅇ… 아니, 이 몸은 아니었어. 그래도 하나씩 풀면 돼.'],
    comfortAbIntro: ['…막막했겠네. 이 몸이 두 가지로 써 봤어. 마음 가는 쪽만 골라.'],
  },
  marine: {
    greeting: ['합류 확인. 오늘의 임무, 하나씩 정리한다.'],
    askContext: ['보고 요청. 지금 막힌 일, 한 줄.'],
    listening: ['수신 중. …끝까지 듣는다.'],
    loading: ['작성 중. 대기.'],
    idle: ['복귀 확인. …반갑다.'],
    waiting: ['대기 중. 신호를 기다린다.'],
    abIntro: ['시안 둘, 도착. 선택은 네 몫이다.'],
    abChosen: ['선택 기록. 확인.'],
    predictionSealed: ['예측 봉인 완료. 선택 뒤 개봉한다.'],
    predictionSealedTie: ["예측 기록. 이번엔 '반반'."],
    predictionHit: ['예측 적중. 기록한다. …훌륭하다.'],
    predictionMiss: ['예측 이탈. 보고 요청. 저쪽의 결정 요인은 무엇인가.'],
    predictionTie: ['판정 보류. 봉투에는 반반으로 기록했다.'],
    missFollowupThanks: ['보고 접수. 다음 예측에 반영한다.'],
    dilemmaIntro: ['질문, 셋. 한 번씩 고른다.'],
    dilemmaNext: ['다음 질문. 한 번 더 고른다.'],
    proofLoading: ['답변 둘, 준비 중. 대기.'],
    proofIntro: ['답변 둘. 이름표 가림. 판정은 네 몫이다.'],
    proofRevealGenie: ['판정 기록. 네 기준에 맞춘 답. …임무 성공.'],
    proofRevealBaseline: ['판정 기록. 보통 답 우세. 보완 지점 보고 요청.'],
    correctionSaved: ['정정 반영. 확인.'],
    exportReady: ['지침 작성 완료. 붙여 넣을 곳, 선택.'],
    retracted: ['기록 삭제 완료. 복구는 요청 시에만.'],
    error: ['통신 장애. 재시도한다.'],
    comfortStay: ['보고 접수. …무리하지 않는다. 나는 여기 있다.'],
    comfortLift: ['재정비. 진 것이 아니다. …하나씩 다시 정리한다.'],
    comfortAbIntro: ['보고 접수. …막막했겠다. 시안 둘, 마음 가는 쪽만 고른다.'],
  },
});

/**
 * 모드별 덧씌움 대사. 없는 단계는 기본 대사를 쓴다.
 * - teacher: 공개·내보내기·정정에서 기준을 하나 짚어 준다.
 * - friend: 같이 고르고 이유를 묻는다.
 * - pet: 기다림 꼬리표와 맞는 기다리는 대사.
 * - comforter: 위로 단계로 옮기는 규칙은 getGenieSpeech가 맡는다.
 */
const MODE_LINES = Object.freeze({
  teacher: {
    mongle: {
      abChosen: ['좋아! 여기서 하나만 짚어 줄게! 고르지 않은 글의 아쉬운 점을 눌러 주면 더 정확해져!'],
      correctionSaved: ['여기서 하나만 짚어 줄게! 방금 고친 기준은 다음 답부터 바로 들어가!'],
      proofRevealBaseline: ['여기서 하나만 짚어 줄게! 보통 답이 더 나았던 이유를 한 줄로 적으면 기준이 단단해져!'],
      exportReady: ['여기서 하나만 짚어 줄게! 붙여 넣은 뒤 첫 답이 네 기준대로 나오는지 꼭 확인해 봐!'],
    },
    kkamong: {
      abChosen: ['이 몸이 하나만 짚어 주지. 고르지 않은 쪽의 아쉬운 점도 눌러 둬.'],
      correctionSaved: ['이 몸이 하나만 짚어 주지. 고친 기준은 다음 답부터 들어가.'],
      proofRevealBaseline: ['이 몸이 하나만 짚어 주지. 보통 답이 나았던 이유를 한 줄로 적어.'],
      exportReady: ['이 몸이 하나만 짚어 주지. 붙여 넣고 첫 답이 기준대로 나오는지 봐.'],
    },
    marine: {
      abChosen: ['요점 하나. 고르지 않은 쪽의 아쉬운 점도 표시한다.'],
      correctionSaved: ['요점 하나. 고친 기준은 다음 답부터 적용된다.'],
      proofRevealBaseline: ['요점 하나. 보통 답 우세의 이유, 한 줄 보고 바란다.'],
      exportReady: ['요점 하나. 붙여 넣은 뒤 첫 답이 기준대로인지 확인한다.'],
    },
  },
  friend: {
    mongle: {
      abChosen: ['오! 나도 그쪽이 좋았어! 어디가 제일 끌렸어?'],
      dilemmaIntro: ['이제 같이 고를 질문 세 개! 너라면 어느 쪽이야?'],
    },
    kkamong: {
      abChosen: ['그쪽이군. 이 몸도 같은 생각이었어. 어디가 끌렸는지 말해 봐.'],
      dilemmaIntro: ['질문 셋이야. 이 몸이랑 같이 골라 보지. 넌 어느 쪽이야.'],
    },
    marine: {
      abChosen: ['선택 확인. 끌린 지점, 한 줄 보고 바란다.'],
      dilemmaIntro: ['질문, 셋. 같이 고른다. 네 판단을 듣는다.'],
    },
  },
  pet: {
    mongle: { loading: ['음음! 꼬리 흔들며 옆에서 기다리는 중이야!'] },
    kkamong: { loading: ['…기다리는 중이야. 이 몸은 꼬리만 흔들고 있지.'] },
    marine: { loading: ['대기 중. 꼬리 신호 유지.'] },
  },
  comforter: {},
});

/** 모드 꼬리표(화면 이름표). 펫은 기다리는 단계와 반기는 단계를 나눈다. */
function modeTagOf(mode, stage) {
  if (mode === 'pet') {
    if (stage === 'idle' || stage === 'greeting') return '반기는 중';
    return '기다리는 중';
  }
  if (mode === 'teacher') return '기준을 짚는 중';
  if (mode === 'friend') return '같이 고르는 중';
  if (mode === 'comforter') return '곁에 있는 중';
  return null;
}

const STAGE_EXPRESSION = Object.freeze({
  greeting: '눈웃음', askContext: '궁금함', listening: '궁금함', loading: '집중', idle: '눈웃음', waiting: '집중',
  abIntro: '궁금함', abChosen: '눈웃음',
  predictionSealed: '집중', predictionSealedTie: '궁금함', predictionHit: '별눈', predictionMiss: '놀람', predictionTie: '궁금함', missFollowupThanks: '감동',
  dilemmaIntro: '궁금함', dilemmaNext: '궁금함', proofLoading: '집중', proofIntro: '궁금함', proofRevealGenie: '별눈', proofRevealBaseline: '응원',
  correctionSaved: '응원', exportReady: '감동', retracted: '안도', error: '놀람', comfortStay: '안도', comfortLift: '응원', comfortAbIntro: '안도',
});

/** 위로 모드에서도 그대로 두는 단계(기다림과 듣기, 위로 단계 자체). */
const COMFORT_PASS = new Set(['comfortStay', 'comfortLift', 'comfortAbIntro', 'loading', 'listening', 'idle', 'waiting', 'proofLoading']);

/** 진행 상황에 맞는 실제 단계: 봉투 보류, 3막 둘째 질문부터, 4막 답을 기다리는 중. */
function progressStage(stage, context) {
  if (stage === 'predictionSealed' && (context.tie === true || context.pick === 'tie')) return 'predictionSealedTie';
  if (stage === 'dilemmaIntro') {
    const index = Number.isInteger(context.questionIndex) ? context.questionIndex : context.variant;
    if (Number.isInteger(index) && index > 0) return 'dilemmaNext';
  }
  if (stage === 'proofIntro' && context.loading === true) return 'proofLoading';
  return stage;
}

/**
 * 캐릭터의 단계별 대사와 표정.
 * context: { mode?, branch?, variant?, tie?, pick?, questionIndex?, loading? }
 * - 위로 모드면 branch에 따라 공감에 머물거나 조심스럽게 앞을 본다. 1라운드 도착은 위로용 안내로 바꾼다.
 * - 봉투가 보류(tie)면 고르기 전 대사도 「반반이라고 적었어」로 맞춘다.
 * - 3막 둘째·셋째 질문, 4막 답을 기다리는 동안은 첫 안내 대사를 되풀이하지 않는다.
 */
export function getGenieSpeech(character, stage, context = {}) {
  if (!CHARACTERS.includes(character)) throw new TypeError(`알 수 없는 캐릭터 ${character}`);
  if (!Object.hasOwn(LINES[character], stage)) throw new TypeError(`알 수 없는 단계 ${stage}`);
  let actualStage = progressStage(stage, context);
  if (context.mode === 'comforter' && !COMFORT_PASS.has(actualStage)) {
    if (actualStage === 'abIntro') actualStage = 'comfortAbIntro';
    else actualStage = context.branch === 'gentle_lift' ? 'comfortLift' : 'comfortStay';
  }
  const overlay = context.mode && Object.hasOwn(MODE_LINES, context.mode) ? MODE_LINES[context.mode][character] ?? {} : {};
  const lines = Object.hasOwn(overlay, actualStage) ? overlay[actualStage] : LINES[character][actualStage];
  if (!lines) throw new TypeError(`알 수 없는 단계 ${stage}`);
  const variant = Number.isInteger(context.variant) && context.variant >= 0 ? context.variant : 0;
  const text = lines[variant % lines.length];
  const expression = STAGE_EXPRESSION[actualStage];
  return {
    character,
    stage: actualStage,
    mode: context.mode ?? null,
    modeTag: modeTagOf(context.mode ?? null, actualStage),
    text,
    expression,
    expressionFile: expressionFileName(character, expression),
    expressionPath: expressionPath(character, expression),
  };
}

/** 캐릭터 대사 전체(유출 시험용). 모드별 덧씌움 대사도 함께 낸다. */
export function allSpeechLines() {
  const out = [];
  for (const c of CHARACTERS) for (const s of Object.keys(LINES[c])) for (const t of LINES[c][s]) out.push({ character: c, stage: s, text: t });
  for (const mode of Object.keys(MODE_LINES)) {
    for (const c of CHARACTERS) {
      const byStage = MODE_LINES[mode][c] ?? {};
      for (const s of Object.keys(byStage)) for (const t of byStage[s]) out.push({ character: c, stage: s, mode, text: t });
    }
  }
  return out;
}
