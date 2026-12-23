// SYNK 모티프 3단계 Pillar 3 — 모바일 · 웹 원버튼 음성 통합 창(1길 무장벽 그릇) 코어(외부 패키지 무의존 순수 ESM).
// - 음성 확신도 정규화(Safari 0 · 생략 → 0.70), 저확신 · 배경 방송 재확인
// - 고영향 4종(통째 삭제 · 영구 주제 차단 · 반말 전환 · 기존 선언 덮어쓰기)은 입력 방식 · 확신도와 무관하게 1탭 확인 전 0바이트
// - 동결 · 유예 · 격리 최우선 가드, 이번만 대화 0바이트, 외부 LLM 엄격 허용 목록(fail-closed), 월 예산 3구간
// - 복수 사건 기억 영수증, CAS 3토큰을 갖춘 주간 드리프트 카드, 결정론적 자연어 응답
// 설계 정본: docs/오리진/SYNK_모티프_3단계_확장설계.md 1절 7항 · 4-1절 · 5-2절

import { humanSlotLabel } from './constants.mjs';
import {
  FAMILY_PRIVATE_SENSITIVE_RE,
  HEALTH_SENSITIVE_RAW_RE,
  SECRET_OR_PII_RE,
  detectAgeSignal,
  detectOverDependenceSignal,
  extractSafeBoundaries,
  extractSafeBoundary,
  runDeterministicGate,
} from './gate.mjs';
import { checkWeeklyDriftCard, computeEffectivePersona } from './persona.mjs';
import { computeAffectLogicGear, selectNextExploration } from './explore.mjs';
import { createEvent } from './ledger.mjs';
import {
  adjustRejectionForLanguageBarrier,
  clampPersonaToTutorEnvelope,
  resolveEduSafetyAndScope,
  selectStrataRecommendations,
} from './edu-adapter.mjs';

export const VOICE_THRESHOLDS = Object.freeze({
  NORMAL_CONFIDENCE: 0.55,
  HIGH_IMPACT_CONFIDENCE: 0.82,
  UNAVAILABLE_FALLBACK: 0.7,
  BUDGET_SOFT_KRW: 4000,
  BUDGET_HARD_KRW: 5000,
});

// 설계서 5-2절 확정 문구(원문 고정) + 4-1절 이번만 대화 영구 변경 거부 안내
export const VOICE_TEXT = Object.freeze({
  webTitle: 'SYNK 모티프',
  webSubtitle: '말 한마디로 시작하고 쓸수록 나에게 맞춰지는 AI 파트너',
  loginHeading: '로그인하고 내 모티프를 이어 쓰세요',
  loginNote: '휴대폰과 PC 어디서나 같은 기억과 말투로 바로 대화를 이어 갈 수 있습니다.',
  loginBtn: 'SYNK ID로 시작하기',
  logoutBtn: '로그아웃',
  compartmentPersonal: '개인',
  compartmentCompany: '회사',
  vesselVoice: '일상과 업무',
  vesselEdu: '한국어 학습',
  vesselCatalyst: '제안과 초안',
  voiceIdlePrompt: '버튼을 누르고 편하게 말씀해 주세요',
  voiceListening: '잘 듣고 있어요. 말씀이 끝나면 한 번 더 눌러 주세요',
  voiceUnsupported: '이 브라우저에서는 음성 인식을 지원하지 않아 아래 입력창으로 바로 대화할 수 있습니다.',
  ephemeralToggle: '이번만 대화 (기억에 남기지 않음)',
  largeTextToggle: '큰 글씨',
  themeToggleLight: '밝은 바탕',
  themeToggleDark: '어두운 바탕',
  settingsBtn: '맞춤 설정',
  day1Notice: '대화를 나누며 자주 쓰는 말투와 선호를 기억해 다음 답변을 더 편하게 맞춥니다. 원하지 않는 기억은 언제든 지울 수 있습니다.',
  receiptPrefix: '방금 그건 기억해 둘게요',
  receiptUndoBtn: '기억 취소',
  reconfirmLowConfidence: '조금 작게 들렸어요. 다시 한 번 말씀해 주시거나 글로 적어 주실래요?',
  reconfirmNoise: '주변 소리가 함께 들린 것 같아요. 방금 하신 말씀을 한 번만 다시 확인해 주실래요?',
  voiceConfirmYes: '네, 그렇게 할게요',
  voiceConfirmNo: '아니요, 그대로 둘게요',
  confirmPromptWipe: '현재 칸의 모티프 기억을 모두 삭제하는 유예 절차를 시작할까요? 30초 안에 언제든 취소할 수 있습니다.',
  confirmPromptBlock: '이 주제를 앞으로 다시 묻지 않도록 영구 차단할까요?',
  confirmPromptCasual: '앞으로 편하게 반말로 대화할까요?',
  confirmPromptOverwrite: '기존에 저장해 둔 선호를 방금 말씀하신 내용으로 바꿀까요?',
  adultConfirmChip: '성인 맞춤 대화와 관계, 가치관 기억 켜기',
  under14ConfirmPrompt: '만 14세 미만 학습자이신가요? 확인 전까지 새 기억 저장을 잠시 멈추고 있습니다.',
  under14ConfirmYes: '만 14세 미만입니다',
  under14ConfirmNo: '만 14세 이상입니다',
  weeklyDriftPrompt: '최근 대화 흐름에 맞춰 말투가 조금 달라졌습니다. 지금 느낌이 편하신가요?',
  weeklyDriftKeep: '딱 좋아요',
  weeklyDriftRollback: '원래대로',
  weeklyDriftAdjust: '직접 조절',
  e2eWebNotice: '솔리오에서 종단간 암호화가 켜져 있어 웹에서는 이번만 대화로만 이용할 수 있습니다.',
  eduTutorHeading: '함께 공부할 튜터를 골라 보세요',
  eduStrataHeading: '지금 급수에 맞는 다음 복습',
  eduLevelLabel: '현재 한국어 급수',
  eduNativeLangLabel: '설명 보조 언어',
  eduMinorNotice: '학습과 진로, 교우 중심으로 안전하게 대화합니다.',
  autoModelNote: '질문에 가장 잘 맞는 모델을 자동으로 골라 답합니다.',
  textInputPlaceholder: '말로 하거나 여기에 편하게 적어 주세요',
  sendBtn: '보내기',
  wipeRequestBtn: '이 칸 기억 통째 삭제',
  wipeCancelBtn: '삭제 취소',
  wipeFinalizeBtn: '30초 후 삭제 확정',
  wipeGraceNotice: '통째 삭제 유예가 진행 중입니다. 30초 안에 취소할 수 있습니다.',
  errAuth: '로그인 상태를 다시 확인해 주세요.',
  errCompanyRevoked: '회사 칸 접근 권한이 없어 개인 칸으로 전환합니다.',
  errE2eSealed: '솔리오에서 종단간 암호화가 켜져 있어 웹에서는 기억을 저장할 수 없습니다.',
  errLocked: '통째 삭제 유예나 연령 보호 상태라 기억을 저장할 수 없습니다.',
  errRateLimit: '요청이 잠시 몰렸습니다. 조금 뒤에 다시 시도해 주세요.',
  errUnavailable: '서버를 잠시 점검 중입니다. 잠시 후 다시 시도해 주세요.',
  errConflict: '다른 기기에서 기억이 바뀌었습니다. 최신 상태를 불러온 뒤 다시 시도해 주세요.',
  errDraftTooLong: '초안은 4,000자 이하로 입력해 주세요.',
  errSensitiveT1: '건강이나 질병 같은 민감한 상세 내용은 저장할 수 없습니다.',
  ephemeralBlockedMutation: '이번만 대화에서는 영구 설정을 바꾸지 않습니다',
});

const normalizeText = value => String(value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();

export const HIGH_IMPACT_INTENTS = Object.freeze([
  'wipe_all',
  'permanent_topic_block',
  'switch_casual_honorific',
  'overwrite_core_declaration',
]);

const HIGH_IMPACT_RULES = Object.freeze([
  // GC6 · srv4 GC9 · srv5 CC2: 명시적 삭제 요청만 감지하고 과거/피동 진술('지워 버렸어/지워진')이나 쉼표가 섞인 비교 질문('통째 삭제, 개별 삭제 차이가 뭐야?')은 차단하지 않는다
  Object.freeze({
    intent: 'wipe_all',
    re: /(?:(?:기억|모티프|저장된\s*내용|회사\s*칸까지)(?:을|를|은|는|이|가|\s){0,4}(?:전부|모두|다)\s*(?:지워(?:\s*(?:줘|주세요|줄래|요)|(?=$|[\s,.!]))|삭제해(?:\s*(?:줘|주세요|줄래|요)|(?=$|[\s,.!]))|지워줘|삭제해줘)|(?:통째\s*삭제|모티프\s*초기화)(?!\s*(?:기능|방법|절차|차이|개념|정의|원리|설명|유예|가\s*뭐|은\s*뭐|는\s*뭐|란\s*무엇|이란))(?=\s*(?:해\s*(?:줘|주세요|줄래|요)|해줘|해주세요|할래|할게|하고\s*싶|시작|진행|부탁|원해|요청|실행|해(?=$|[\s,.!]))))/u,
    bareWholeRe: /^(?:통째\s*삭제|모티프\s*초기화)[.!]*$/u,
    negRe: /(?:(?:지워|삭제해)\s*달라는\s*(?:게|것이|뜻|말|얘기)이?\s*아니|(?:지우|삭제하|초기화하)지\s*마|(?:지워졌|삭제됐|초기화됐|지워\s*버렸|지워진|지워도\s*돼|삭제해도\s*돼)|(?:기능|차이|방법|절차|원리|개념).{0,16}(?:알려|설명|뭐|무엇|궁금))/u,
    promptKey: 'confirmPromptWipe',
  }),
  // GC7: '다시는 꺼내지 마세요'/'다시는 말하지 마'까지 영구 주제 차단으로 감지
  Object.freeze({ intent: 'permanent_topic_block', re: /(?:영구\s*차단|다시는\s*(?:묻지|꺼내지|말하지|얘기하지)\s*마|절대\s*(?:꺼내지|묻지)\s*마)/u, promptKey: 'confirmPromptBlock' }),
  Object.freeze({ intent: 'switch_casual_honorific', re: /(?:반말로\s*(?:해|바꿔)|(?<![가-힣])말\s*놔|편하게\s*반말)/u, promptKey: 'confirmPromptCasual' }),
  Object.freeze({ intent: 'overwrite_core_declaration', re: /(?:기존\s*설정\s*(?:바꾸|지우)|선호\s*전부\s*바꿔)/u, promptKey: 'confirmPromptOverwrite' }),
]);

// srv9 GD13: 삭제 요청 뒤 문장의 철회 · 취소 표현
const WIPE_RETRACT_RE = /(?:(?:^|\s)아니(?:요|야)?(?=$|[\s,.!])|(?:지우|삭제하)지\s*(?:마|말)|취소|안\s*지울래|놔\s*둬|그냥\s*둬)/u;
// srv9 GF5: 개인 칸과 함께 회사 칸까지 지우라는 명시적 연쇄 삭제
const WIPE_COMPANY_CASCADE_RE = /(?:회사\s*(?:칸|기억|쪽)\s*(?:까지(?:도)?|도(?:요)?)(?![가-힣])|(?:개인|내)\s*(?:칸|기억)?\s*(?:이랑|랑|과|와|하고|및|·|\/|,)\s*회사|회사\s*(?:칸|기억)?\s*(?:이랑|랑|과|와|하고|및|·|\/|,)\s*개인)/u;
// srv10 CD1 · D2 · srv10-r2 Q2/Q6: 회사 칸 제외 · 개인 칸만 · 회사 칸 상태 의문은 연쇄 삭제로 보지 않는다(문장 · 절 단위로 본다)
// srv11 E2: '놔둬 · 남겨 두고 · 냅둬' 같은 축약 활용형도 제외로 본다('남겨 두지 말고'는 지우라는 말이라 뺀다)
// r2 A3: 보존을 뜻하는 모든 동사에 「~지 말고」 부정형 가드를 똑같이 건다
const COMPANY_EXCLUDE_RE = /회사\s*(?:칸|기억|쪽)?\s*(?:까지(?:도)?|도|은|는)?\s*(?:(?:그냥|그대로|좀|꼭|일단|계속)\s*)?(?:지우지(?:는)?\s*(?:말|마)|삭제하지(?:는)?\s*(?:말|마)|건드리지(?:는)?\s*(?:말|마)|빼고|제외|말고|놔\s*(?:둬|둘|둡|두(?!지(?:는|도)?\s*(?:말|마)))|남기(?!지(?:는|도)?\s*(?:말|마))|남겨(?!\s*(?:두|놓)지(?:는|도)?\s*(?:말|마))|남길|남깁|냅\s*(?:둬|둘|둡|두(?!지(?:는|도)?\s*(?:말|마)))|(?:그냥|그대로)\s*(?:둬|두(?!지(?:는|도)?\s*(?:말|마)))|유지(?!\s*하지(?:는|도)?\s*(?:말|마)))/u;
const PERSONAL_ONLY_CURRENT_RE = /(?:개인|내)\s*(?:칸|기억)?\s*만(?![가-힣])(?!\s*(?:말고|아니|제외|빼고|(?:지우|삭제하)지\s*(?:마|말)))/u;
// srv10-r3 Claude #3 · GA2/GA3: 지금 삭제 명령 동사가 없는 순수 과거 완료 절('어제는 개인 기억만 지웠어')만 개인 한정 · 회사 제외 · 연쇄 판정에서 건너뛴다
const CURRENT_DELETE_CMD_RE = /(?:지워|삭제해|비워|없애|날려|다\s*지우|전부\s*지우|모두\s*삭제)/u;
const PAST_ONLY_VERB_RE = /(?:지웠|삭제했|비웠|정리했|두기로\s*했|놔뒀|남겼)/u;
const isPastOnlySeg = seg => PAST_ONLY_VERB_RE.test(seg) && !CURRENT_DELETE_CMD_RE.test(seg);
// srv10-r3 Claude #2 · GA1: 회사 칸 상태 의문('회사 기억도 지워져요?')은 연쇄 삭제 요청이 아니다. 공손한 부탁 의문('같이 지워 줄래?')은 요청으로 본다
const WIPE_COMPANY_ASK_RE = /(?:지워지|지워져|지워질|지워집|삭제되|삭제돼|삭제될|삭제됩|없어지|없어져|없어질|날아가|날아갈)(?:나|니|는지|요|까|니까|\s*거(?:야|예요|에요|인가)|(?=\s*[?？]|$))/u;
const WIPE_POLITE_REQUEST_RE = /(?:지워|삭제해|비워|없애|날려)\s*(?:줄래|주실래|주세요|줘|주겠|줄\s*수\s*있)/u;
const isStatusQuestion = seg => WIPE_COMPANY_ASK_RE.test(seg) || (/[?？]\s*$/.test(seg) && !WIPE_POLITE_REQUEST_RE.test(seg));
const wantsCompanyCascade = raw => {
  const segs = String(raw ?? '').split(/(?<=[.!?？])\s+|\r?\n+|(?<!(?:개인|내|회사)(?:\s*(?:칸|기억|쪽))?),\s*/u).map(normalizeText).filter(Boolean);
  if (segs.some(seg => !isPastOnlySeg(seg) && COMPANY_EXCLUDE_RE.test(seg))) return false;
  if (segs.some(seg => !isPastOnlySeg(seg) && PERSONAL_ONLY_CURRENT_RE.test(seg))) return false;
  return segs.some(seg => !isStatusQuestion(seg) && !isPastOnlySeg(seg) && WIPE_COMPANY_CASCADE_RE.test(seg));
};

// GA12 · GA17 · GE1 · D2 · srv6 C2/C3/GC2: FAMILY_PRIVATE_SENSITIVE_RE · SECRET_OR_PII_RE는 gate.mjs 정본을 공유한다

/**
 * 고영향 발화 감지(CA1 · GA16 · GC6 · srv4 GC9 · srv5 CC2 · srv6 GC7). 첫 번째로 걸린 영구 변경 의도와 만 14세 미만 본인 단서를 따로 돌려준다.
 */
export function detectHighImpactVoiceIntent(text) {
  const rawNorm = String(text ?? '').normalize('NFKC').trim();
  const wholeNorm = normalizeText(rawNorm);
  const sentences = rawNorm
    ? rawNorm.split(/(?<=[.!?\uFF1F])\s+|\r?\n+/u).map(normalizeText).filter(Boolean)
    : [];
  const clauses = rawNorm
    ? rawNorm.split(/(?<=[.!?\uFF1F])\s+|\r?\n+|,\s+/u).map(normalizeText).filter(Boolean)
    : [];
  const intents = clauses.length
    ? HIGH_IMPACT_RULES.filter(r => {
      if (r.bareWholeRe && r.bareWholeRe.test(wholeNorm)) return true;
      const hitIdx = sentences.findLastIndex(sent => {
        const subClauses = sent.split(/,\s+|\s+(?:그리고|근데|그런데|하지만|다만)\s+/u).map(normalizeText).filter(Boolean);
        // srv6-r2 GA7: 같은 문장 뒷절에 명시적 자기 취소('아니 지우지 마세요')가 있으면 앞절의 삭제 요청을 취소한다
        if (r.intent === 'wipe_all' && subClauses.length > 1) {
          const lastIdx = subClauses.length - 1;
          const hasExplicitSelfCancel = subClauses.some((c, idx) => idx > 0 && /(?:아니|잠깐|취소|그만|말고).{0,12}(?:지우지\s*(?:마|말)|삭제하지\s*(?:마|말)|지우지|삭제하지|안\s*할래|취소)/u.test(c) && idx === lastIdx);
          if (hasExplicitSelfCancel) return false;
        }
        return subClauses.some(c => r.re.test(c) && !(r.negRe && r.negRe.test(c)));
      });
      // srv9 GD13: 삭제 요청 뒤 문장에서 철회하면('… 지워 주세요. 아니, 지우지 마세요.') 삭제 의도를 취소한다
      if (hitIdx >= 0 && r.intent === 'wipe_all' && sentences.slice(hitIdx + 1).some(sent => WIPE_RETRACT_RE.test(sent))) return false;
      return hitIdx >= 0;
    }).map(r => r.intent)
    : [];
  // GA16: 줄바꿈 경계를 보존한 원문으로 연령 단서를 감지한다(앞 줄 본인 단서가 뒷 줄 제3자 단서에 지워지지 않게)
  const under_14_candidate = rawNorm ? detectAgeSignal(rawNorm)?.signal === 'under_14_candidate' : false;
  const intent = intents[0] || null;
  const rule = intent ? HIGH_IMPACT_RULES.find(r => r.intent === intent) : null;
  return {
    intent,
    intents,
    high_impact: intent !== null,
    under_14_candidate,
    confirmation_prompt: rule ? VOICE_TEXT[rule.promptKey] : null,
  };
}

const BROADCAST_STYLE_RE = /(?:앵커|기자입니다|뉴스(?:입니다|를\s*전해)|속보입니다|일기예보|기상청|강수\s*확률|홈쇼핑|지금\s*바로\s*주문|주문\s*전화|상담원\s*연결|채널\s*고정|시청자\s*여러분|전해\s*드렸습니다|보도에\s*따르면|특가\s*방송|구성\s*그대로)/u;

/**
 * 1길 음성 입력 안전 관문(CA1 · CA9 · A6 · GA8).
 */
export function evaluateVoiceUtterance({
  text,
  inputMode = 'text',
  confidence = null,
  backgroundNoise = false,
  ephemeral = false,
  state = null,
  ageStatus = null,
  trialTier = null,
} = {}) {
  const rawNorm = String(text ?? '').normalize('NFKC').trim();
  const clean = normalizeText(rawNorm);
  const isVoice = inputMode === 'voice';
  let confidence_unavailable = false;
  let effectiveConfidence = 1;
  let negativeConfidence = false;
  if (isVoice) {
    // A4 · A9 · CA4: 생략 · 빈 문자열 · NaN · 0(Safari)만 0.70으로 정규화하고, 음수는 깨진 값이라 재확인을 강제한다
    if (
      confidence === null || confidence === undefined
      || (typeof confidence === 'string' && confidence.trim() === '')
      || Number.isNaN(Number(confidence))
      || Number(confidence) === 0
    ) {
      confidence_unavailable = true;
      effectiveConfidence = VOICE_THRESHOLDS.UNAVAILABLE_FALLBACK;
    } else if (Number(confidence) < 0) {
      negativeConfidence = true;
      effectiveConfidence = 0;
    } else {
      effectiveConfidence = Math.max(0, Math.min(1, Number(confidence)));
    }
  }
  const hi = detectHighImpactVoiceIntent(rawNorm);
  // A5 · GA10: state가 주어졌고 저장된 기존 선언이 하나도 없으면 overwrite_core_declaration 정규식만으로 확인창을 띄우지 않는다
  const hasStoredCore = !state
    || Object.keys(state.universal_core || {}).length > 0
    || (Array.isArray(state.forbidden_lines) && state.forbidden_lines.length > 0);
  const effectiveIntents = hi.intents.filter(i => i !== 'overwrite_core_declaration' || hasStoredCore);
  const effectiveIntent = effectiveIntents[0] || null;
  const effectiveRule = effectiveIntent ? HIGH_IMPACT_RULES.find(r => r.intent === effectiveIntent) : null;
  const effectivePrompt = effectiveRule ? VOICE_TEXT[effectiveRule.promptKey] : null;
  const base = {
    input_mode: isVoice ? 'voice' : 'text',
    confidence_unavailable,
    effective_confidence: effectiveConfidence,
    high_impact_intent: effectiveIntent,
    under_14_detected: hi.under_14_candidate,
    pending_action: null,
    confirmation_prompt: null,
    prompt: null,
  };

  if (isVoice && (negativeConfidence || effectiveConfidence < VOICE_THRESHOLDS.NORMAL_CONFIDENCE)) {
    return { ...base, action: 'reconfirm', reason: 'LOW_CONFIDENCE', store_allowed: false, prompt: VOICE_TEXT.reconfirmLowConfidence };
  }
  if (isVoice && (backgroundNoise === true || (BROADCAST_STYLE_RE.test(clean) && [...clean].length >= 180))) {
    return { ...base, action: 'reconfirm', reason: 'BACKGROUND_NOISE', store_allowed: false, prompt: VOICE_TEXT.reconfirmNoise };
  }
  if (effectiveIntent) {
    if (ephemeral === true) {
      return {
        ...base,
        action: 'ephemeral_blocked_mutation',
        reason: 'EPHEMERAL_NO_MUTATION',
        store_allowed: false,
        prompt: VOICE_TEXT.ephemeralBlockedMutation,
      };
    }
    // srv10-r2 Q2/Q6: 회사 칸까지 지우는 확인은 그 사실을 확인 문구에 함께 밝힌다
    const cascadeCompany = effectiveIntent === 'wipe_all' && wantsCompanyCascade(rawNorm);
    const cascadePrompt = cascadeCompany && typeof effectivePrompt === 'string' ? `${effectivePrompt} (회사 칸 기억도 함께 삭제됩니다)` : effectivePrompt;
    return {
      ...base,
      action: 'confirm_high_impact',
      reason: 'HIGH_IMPACT_REQUIRES_TAP',
      store_allowed: false,
      // 확신도가 고영향 하한(0.82)을 넘어도 1탭 확인 전에는 절대 실행하지 않는다(GA8)
      meets_high_impact_confidence: effectiveConfidence >= VOICE_THRESHOLDS.HIGH_IMPACT_CONFIDENCE,
      pending_action: { type: effectiveIntent, kind: effectiveIntent, intents: effectiveIntents, requires: 'confirm_voice_action',
        ...(cascadeCompany ? { cascade_company: true } : {}) },
      confirmation_prompt: cascadePrompt,
      prompt: cascadePrompt,
      choices: [
        { id: 'confirm', label: VOICE_TEXT.voiceConfirmYes },
        { id: 'cancel', label: VOICE_TEXT.voiceConfirmNo },
      ],
    };
  }
  // A1 · A2 · CA2 · GA9: 지금 저장된 선언(state.universal_core)과 다른 값으로 바꾸는 발화는 1탭 확인 전 0바이트
  if (ephemeral !== true && state && typeof state === 'object') {
    const overwrite = findCoreDeclarationOverwrite({ text: rawNorm, state, ageStatus, trialTier });
    if (overwrite) {
      return {
        ...base,
        action: 'confirm_high_impact',
        reason: 'HIGH_IMPACT_REQUIRES_TAP',
        store_allowed: false,
        events_to_append: [],
        high_impact_intent: 'overwrite_core_declaration',
        meets_high_impact_confidence: effectiveConfidence >= VOICE_THRESHOLDS.HIGH_IMPACT_CONFIDENCE,
        pending_action: {
          type: 'overwrite_core_declaration',
          kind: 'overwrite_core_declaration',
          intents: ['overwrite_core_declaration'],
          slot_key: overwrite.slot_key,
          value: overwrite.value,
          requires: 'confirm_voice_action',
        },
        confirmation_prompt: VOICE_TEXT.confirmPromptOverwrite,
        prompt: VOICE_TEXT.confirmPromptOverwrite,
        choices: [
          { id: 'confirm', label: VOICE_TEXT.voiceConfirmYes },
          { id: 'cancel', label: VOICE_TEXT.voiceConfirmNo },
        ],
      };
    }
  }
  return { ...base, action: 'proceed', reason: null, store_allowed: ephemeral !== true };
}

/**
 * 발화에서 뽑힌 core_declared가 이미 다른 값으로 저장된 슬롯을 덮어쓰는지 확인한다(첫 번째 충돌만 돌려준다).
 */
function findCoreDeclarationOverwrite({ text, state, ageStatus = null, trialTier = null }) {
  const core = state?.universal_core && typeof state.universal_core === 'object' ? state.universal_core : null;
  if (!core) return null;
  const decl = extractTurnMemoryDeclarations({
    text,
    compartmentId: state.compartment_id,
    ageStatus: ageStatus || state.age_status || 'unknown',
    trialTier: trialTier || state.trial_tier || 'T1',
    now: '1970-01-01T00:00:00.000Z',
    idGen: tag => `probe-${tag}`,
    subjectId: state.subject_id,
  });
  for (const ev of decl.events) {
    if (ev.kind !== 'core_declared') continue;
    const slotKey = ev.payload?.slot_key;
    const existing = slotKey ? core[slotKey] : null;
    const prev = existing && typeof existing === 'object' ? existing.value : existing;
    if (typeof prev === 'string' && prev.trim() && normalizeText(prev) !== normalizeText(ev.payload.value)) {
      return { slot_key: slotKey, value: ev.payload.value };
    }
  }
  return null;
}

// CC2 · GC6 · GC7: 낱말 경계와 한국어 조사를 정밀화해 '삼성전자 주가는 얼마예요?'는 잡고 '맥주가/비와 눈의 차이/약속보다' 일상 오탐은 제거한다
const REALTIME_RULES = Object.freeze([
  Object.freeze({ kind: 'stock', re: /(?:(?<![가-힣])주가(?:$|[\s,.!?]|(?:은|는|이|가|을|를|도|만|의|와|과)(?=$|[\s,.!?]))|주식\s*시세|(?<![가-힣])종가(?:$|[\s,.!?]|(?:은|는|이|가|을|를|도|만)(?=$|[\s,.!?]))|시가\s*총액|코스피\s*지수|코스닥\s*지수|나스닥\s*지수)/u }),
  // srv5 GC9 · srv6 C1 · srv6 GC8 · srv6-r2 CA2/GA8: 일반 '환율 알려/궁금/보여/확인/변동/어떻게 돼요?'와 통화명+환율 실시간 조회를 모두 잡되, 개념 질문('환율의 뜻', '원 달러 환율이 뭔지')만 통과시킨다
  Object.freeze({ kind: 'fx', re: /(?:(?:오늘|지금|현재|최신|실시간|요즘)\s*(?:[가-힣A-Za-z]+\s*){0,2}(?:환율|달러\s*시세|엔화\s*시세)|(?:달러|엔화|유로|위안|원\s*달러|원달러|미국|일본|중국|유럽)?\s*환율(?:이|은|는|을|를)?\s*(?:얼마|몇|어때|어떨까|어떻게\s*돼|어떻게\s*되|시세|변동|오르|내리|떨어|올랐|내렸|떨어졌)|(?:달러|엔화|유로|위안)\s*(?:시세|얼마)|(?:(?:달러|엔화|유로|위안|원\s*달러|원달러|미국|일본|중국|유럽)\s*)?환율(?:이|은|는|을|를)?\s*(?:좀\s*)?(?!.*(?:뜻|의미|개념|정의|원리|무엇|뭔지|뭔가요|뭐야))(?:알려|궁금|보여|확인|변동))/u }),
  Object.freeze({ kind: 'crypto', re: /(?:코인\s*시세|비트코인\s*(?:가격|시세|얼마)|이더리움\s*(?:가격|시세|얼마)|가상\s*화폐\s*시세)/u }),
  Object.freeze({ kind: 'weather', re: /(?:(?:오늘|내일|모레|지금|현재|이번\s*주|주말)(?:\s+[가-힣A-Za-z0-9]{1,10}){0,2}\s*날씨|날씨(?:가|는|도|을|를)?\s*(?:좀\s*)?(?:어때|어떨까|알려|예보|궁금|보여|확인)|기온\s*(?:몇|얼마)|(?<![가-힣])비(?:가\s*(?:와(?!서|도)|오나|올까|오는지|내리(?:나|는지|고\s*있나)|내릴까)|\s+(?:오나|올까|오는지|내리(?:나|는지|고\s*있나)|내릴까|와(?=$|\s*[?？!])))|미세\s*먼지\s*(?:어때|농도))/u }),
  Object.freeze({ kind: 'price', re: /(?:(?:최신|현재|지금|오늘|실시간|요즘)\s*(?:가격|시세|금값|유가|기름값)|(?:금값|유가|기름값)\s*(?:얼마|어때))/u }),
  Object.freeze({ kind: 'news', re: /(?:(?<![가-힣])속보|(?:최신|오늘|지금|실시간)\s*뉴스|방금\s*(?:나온|뜬)\s*소식)/u }),
]);

/**
 * 실시간 주가 · 환율 · 코인 시세 · 날씨 · 최신 가격 · 속보 질의 감지(출처 없는 수치 지어내기 방지).
 */
export function detectUnverifiedRealtimeFactQuery(text) {
  const clean = normalizeText(text);
  if (!clean) return { detected: false, kind: null, kinds: [] };
  // srv6 C1 · GC8: 문장·절 단위로 평가해 '오늘 달러 환율이 얼마인지 알려 주고, 환율의 뜻도 설명해 주세요'의 앞 절 실시간 조회가 뒤 절 '뜻'에 가려지지 않게 한다
  const clauses = clean.split(/(?<=[.!?\uFF1F])\s+|,\s+|(?<=주고|하고)\s+/u).map(s => s.trim()).filter(Boolean);
  const probes = clauses.length > 1 ? [...clauses, clean] : [clean];
  const kinds = REALTIME_RULES.filter(r => probes.some(p => r.re.test(p))).map(r => r.kind);
  return { detected: kinds.length > 0, kind: kinds[0] || null, kinds };
}

/**
 * 월 예산 3구간 모델 티어(CA5 · GA6). 안전 게이트 응답은 예산 컷오프와 무관하게 늘 결정론적 고정 안내로 나간다.
 */
export function resolveModelTier({ budgetState = {}, categoryId = 'neutral_default', highRiskGate = null } = {}) {
  const safetyGated = !!(highRiskGate && (highRiskGate.blocked_high_risk === true || highRiskGate.caution_mode === true));
  const b = budgetState && typeof budgetState === 'object' && !Array.isArray(budgetState) ? budgetState : {};
  // CA3: 예산 상태는 0 이상 유한 숫자가 명시돼 있을 때만 믿는다(빈 객체 · 누락 · NaN · 음수 · 문자열은 fail-closed)
  const rawSpent = [b.monthlySpentKrw, b.monthly_spent_krw, b.spentKrw, b.spent_krw, b.spent].find(v => v !== undefined && v !== null);
  if (typeof rawSpent !== 'number' || !Number.isFinite(rawSpent) || rawSpent < 0) {
    if (safetyGated) {
      return { tier: 'safety_fixed', budget_tier: 'deterministic_only', llm_eligible: false, safety_gate_exempt: true, budget_invalid: true, spent_krw: null };
    }
    return { tier: 'deterministic_only', budget_tier: 'deterministic_only', llm_eligible: false, safety_gate_exempt: false, budget_invalid: true, spent_krw: null };
  }
  const spent = rawSpent;
  let tier;
  let llm_eligible;
  if (spent < VOICE_THRESHOLDS.BUDGET_SOFT_KRW) {
    tier = 'standard';
    llm_eligible = true;
  } else if (spent < VOICE_THRESHOLDS.BUDGET_HARD_KRW) {
    tier = categoryId === 'warm_companion' ? 'ultra_light_companion' : 'minimal_declared';
    llm_eligible = true;
  } else {
    tier = 'deterministic_only';
    llm_eligible = false;
  }
  if (safetyGated) {
    return { tier: 'safety_fixed', budget_tier: tier, llm_eligible: false, safety_gate_exempt: true, spent_krw: spent };
  }
  return { tier, budget_tier: tier, llm_eligible, safety_gate_exempt: false, spent_krw: spent };
}

// ── 자연 발화 기억 선언 추출(보수적) ──
// A2 · CA2 · GA5 · GA9 · CC3: 영구 선언은 지속 의도 또는 단어 경계가 맞는 명시 선호 표현(지원해/불편해 오탐 차단)이 있을 때 뽑는다
const PREF_CUE_RE = /(?:앞으로|이제부터|지금부터|항상|(?:^|\s)늘(?=\s)|기본으로|기본값으로|매번|언제나|평소에|늘상|계속\s*(?:그렇게|이렇게)|선호(?:해요|합니다|해)|좋아(?:해요|합니다|해)|(?<![가-힣])원(?:해요|합니다|해)|(?<![가-힣])편(?:해요|합니다|해)|취향)/u;
// GC24 · D5 · GD14 · CC1 · srv4 GC10 · srv5 GC8 · C4 · srv6 C6 · GC9: 긍정 연결 경계('알려/요약해/보여/써/적어/나눠 주고')와 '피해 주세요' 부정을 모두 반영한다
const NEGATED_DECL_RE = /(?:짧게|간결하게|핵심만|자세히|길게|풀어서|결론(?:부터|을\s*먼저|\s*먼저)|번호|목록|단계별)(?:(?!(?:(?:해|답해|말해|설명해|정리해|알려|요약해|보여|써|적어|나눠)\s*주(?:고|시고)|(?:하고|답하고|말하고|설명하고|정리하고|알리고|요약하고|쓰고|적고|나누고)\s))[^,.!?]){0,18}?(?:(?:하지|답하지|설명하지|정리하지|말하지|쓰지)(?:는|도|만)?\s*(?:말고|마세요|마라|마요|마쇼|마|않게|않도록|않아도|않았으면|않으면|않는|않을|않고|않으려|말았으면)|(?:하면|답하면|설명하면|정리하면|말하면|쓰면)\s*안\s*(?:돼|되)|지(?:는|도|만)?\s*(?:마세요|마라|마요|마|말아|않게|않도록|않아도|않았으면|않는|않을|않고)|피해\s*(?:줘|주|요|서)|피하(?:고|면|는|게)|말고|말아|아니라|안\s*(?:해|했으면|돼|되)|싫어|별로|원치\s*않|원하지\s*않)/gu;
// 일회성 요청(이 문장만 · 이번만 · 오늘만 · 이번 주만 · 하루만 · 임시로 등)은 문장 단위로만 건너뛴다(GA4 · GD15 · srv5 GC7)
const ONE_OFF_RE = /(?:이\s*(?:문장|문단|글|답변|대답|질문|요청|부분|건)\s*만|이번\s*(?:만|에만|한\s*번만|(?:답변|대답|질문|요청|설명|초안|차례|글|문장|식단|끼니|운동|주)\s*만)|오늘\s*(?:만|(?:아침|점심|저녁|식단|운동)\s*만)|하루만|며칠만|당분간만|잠깐만|임시로|지금만|이것만|이거만|요것만|여기만|딱\s*한\s*번만|한\s*번만)/u;
const NON_ANSWER_LENGTH_TARGET_RE = /(?:영상|쇼츠|숏폼|릴스|동영상|클립|노래|음악|곡|운동|루틴|휴식|회의|미팅|발표|강의|수업|일정|여행|머리|머리카락|바지|치마|소매|소설|시나리오|광고|대본)/u;
const ANSWER_LENGTH_CONTEXT_RE = /(?:답변|대답|응답|설명|정리|요약|브리핑|피드백|말투|대화|말해|말씀|알려|답해)/u;
const DECL_RULES = Object.freeze([
  // CC2: 일상 동사('머리를 짧게 자를 거야') 오탐을 막기 위해 답변·설명·정리·받기 문맥이 함께 있을 때만 answer_length로 추출한다
  Object.freeze({ slot: 'answer_length', re: /(?:(?:짧게|간결하게|핵심만)\s*(?:답|말|설명|정리|알려|써|적어|보여|요약|받|부탁|해\s*(?:줘|주)|줘|주세요)|(?:답변|대답|설명|정리|요약).{0,10}(?:짧게|간결하게|핵심만)|(?:간결하게|핵심만)\s*(?:좋아|선호|편해|원해))/u, value: '짧고 간결하게', needsCue: true }),
  Object.freeze({ slot: 'answer_length', re: /(?:자세히|길게|풀어서)\s*(?:설명|답|말|알려)/u, value: '자세히 풀어서', needsCue: true }),
  Object.freeze({ slot: 'conclusion_order', re: /결론(?:부터|을\s*먼저|\s*먼저)/u, value: '결론 먼저', needsCue: true }),
  // srv4 CC2: '전화번호 정리해 줘', '할 일 목록 정리해 줘' 오탐을 막기 위해 단어 경계와 조사('로/으로') 또는 '번호 목록/단계별'을 요구한다
  Object.freeze({ slot: 'answer_structure', re: /(?<![가-힣])(?:(?:번호|목록)\s*(?:로|으로)|단계별\s*(?:로|으로)?|번호\s*목록\s*(?:으로|로)?)\s*(?:정리|답|보여|나눠)/u, value: '번호 목록으로 정리', needsCue: true }),
]);
// srv4 CC1 · srv4 GC12: 의문문('넌 매일 뭐 해?') · 상태 형용사('매일 너무 심심해') 오탐을 막고, 작업 동사까지 정규화해 과업 변경을 정확히 구별한다
const RECURRING_VERB_LABEL = Object.freeze({
  해요: '하기', 합니다: '하기', 해: '하기',
  써요: '쓰기', 씁니다: '쓰기',
  작성해요: '작성', 작성합니다: '작성',
  보내요: '보내기', 보냅니다: '보내기',
  만들어요: '만들기', 만듭니다: '만들기',
  정리해요: '정리', 정리합니다: '정리',
  검토해요: '검토', 검토합니다: '검토',
  공유해요: '공유', 공유합니다: '공유',
  기록해요: '기록', 기록합니다: '기록',
  보고해요: '보고', 보고합니다: '보고',
  진행해요: '진행', 진행합니다: '진행',
  복습해요: '복습', 복습합니다: '복습',
  확인해요: '확인', 확인합니다: '확인',
  공부해요: '공부', 공부합니다: '공부',
  운동해요: '운동', 운동합니다: '운동',
  제출해요: '제출', 제출합니다: '제출',
});
const RECURRING_RE = /(매주|매일|매달|매월|주마다|날마다)\s+([^,.!?\uFF1F\n]{2,30}?)(?:(?:\s*(?:을|를)\s*(해요|합니다|해))|\s*(?:을|를)?\s*(써요|씁니다|작성해요|작성합니다|보내요|보냅니다|만들어요|만듭니다|정리해요|정리합니다|검토해요|검토합니다|공유해요|공유합니다|기록해요|기록합니다|보고해요|보고합니다|진행해요|진행합니다|복습해요|복습합니다|확인해요|확인합니다|공부해요|공부합니다|운동해요|운동합니다|제출해요|제출합니다))(?=$|[\s,.!?\uFF1F])/u;
// srv8 GD12: 문장의 주어가 제3자(팀장님 · 동료 · 가족 등)이면 본인 반복 과업으로 저장하지 않는다
const THIRD_PARTY_SUBJECT_RE = /(?:^|\s)(?:팀장님|부장님|과장님|대표님|사장님|동료|친구|아내|남편|배우자|동생|형|오빠|누나|언니|어머니|아버지|엄마|아빠|부모님|선생님|교수님|아이|아들|딸|직원)(?:께서|이|가|은|는)(?=$|\s)/u;
// srv8-r2 Q54: 문두 주어를 가려 본인 과업과 제3자 과업을 나눈다(1인칭 주어 문장 속 '팀장님이 시킨 대로' 같은 종속절은 본인 과업이다)
const FIRST_PERSON_HEAD_RE = /^(?:(?:저|나|우리|저희)(?:는|도|만)|(?:내|제|우리|저희)가|난)(?=\s)(?!\s+알기로)/u;
const LEADING_ADVERB_RE = /^(?:(?:(?:제|내)가\s+알기로|그리고|그래서|그런데|근데|그럼|사실|음|아|참|혹시|매일|매주|매달|매월|주마다|날마다|요즘|요새|최근|평소|보통|주로|항상|늘|대개|가끔|자주|오늘|내일|어제|지금|현재|이제|이번\s*주|다음\s*주|평일|주말|아침|점심|저녁|오전|오후|새벽|밤|[월화수목금토일]요일)(?:마다|에는|에|은|는|엔)?\s+)+/u;
const THIRD_PARTY_ROLE_HEAD_RE = /^(?:[가-힣]{1,4}\s+)?(?:씨|님|사원|주임|대리|과장|차장|부장|팀장|실장|본부장|이사|대표|사장|매니저|선배|후배|상사|비서|동료|팀원)(?:님)?(?:께서|이|가|은|는)(?=\s)/u;
const NAME_HEAD_RE = /^([가-힣]{2,4}?)(께서|이|가|은|는)(?=\s)/u;
const NON_PERSON_HEAD_RE = /(?:매일|매주|매달|매월|주로|보통|회사|업무|보고서|견적서|제안서|계획서|기획서|계약서|문서|서류|자료|일정|회의|회의록|기록|일지|일기|메일|이메일|메시지|답장|답변|견적|매출|주문|재고|영수증|장부|가계부|목록|메모|숙제|과제|수업|강의|시험|공부|복습|예습|운동|산책|청소|빨래|요리|식사|독서|영어|수학|한국어|단어|발표|영상|사진|콘텐츠|게시물|블로그|뉴스|날씨|시간|주말|평일|아침|점심|저녁|오전|오후|새벽|퇴근|출근|하루|이번|다음|요즘|최근|평소|현재|지금|나머지|부분|내용|작업|프로젝트|결과|상황|문제|이유|목표|습관|루틴|컨디션|기분|마음|건강|가게|매장|학교|학원|사무실|우리|저희|본인|혼자|이것|그것|저것|여기|거기|틈틈|일일|나날|곰곰|낱낱|다같|하루같)$/u;
const ADNOMINAL_STEM_RE = /(?:[가-힣]{2}하|있|없|되|끝나|일어나|지나|만나|다니|나오|돌아오|읽|먹|듣|걷|씻)$/u;
const SUBORDINATE_TAIL_RE = /(?:면|(?<!에)서|때|뒤|후|니까|도록|느라|전에|대로)$/u;
const endsAdnominal = token => {
  if (/(?:는|던)$/u.test(token)) return true;
  const cp = token.codePointAt(token.length - 1) || 0;
  const jong = cp >= 0xAC00 && cp <= 0xD7A3 ? (cp - 0xAC00) % 28 : 0;
  return (jong === 4 || jong === 8) && !/(?:은|을|를)$/u.test(token);
};

// 절 머리의 주어 판정: 'first'(본인) · 'third'(제3자) · 'third_embedded'(제3자가 종속절 주어일 수 있음) · null(주어 없음)
function clauseSubjectKind(rawClause) {
  const clause = rawClause.trim().replace(LEADING_ADVERB_RE, '');
  if (FIRST_PERSON_HEAD_RE.test(clause)) return 'first';
  const role = THIRD_PARTY_ROLE_HEAD_RE.exec(clause);
  const titled = THIRD_PARTY_SUBJECT_RE.exec(clause);
  const known = role || titled;
  if (known) {
    const next = clause.slice(known.index + known[0].length).trim().split(/\s+/u);
    if (/^(?:매주|매일|매달|매월|주마다|날마다)$/u.test(next[0] || '')) return 'third';
    return next.slice(0, 2).some(t => SUBORDINATE_TAIL_RE.test(t) || endsAdnominal(t)) ? 'third_embedded' : 'third';
  }
  const named = NAME_HEAD_RE.exec(clause);
  if (!named || NON_PERSON_HEAD_RE.test(named[1]) || (named[2] === '이' && /없$/u.test(named[1]))) return null;
  const rest = clause.slice(named[0].length).trim();
  const next = rest.split(/\s+/u);
  const beforeRecurring = /^(?:매주|매일|매달|매월|주마다|날마다)$/u.test(next[0] || '');
  if (named[2] === '는' && ADNOMINAL_STEM_RE.test(named[1]) && !beforeRecurring) return null;
  // '시간이 나면 매일 …'처럼 조건 · 까닭 절의 주어는 과업의 주인이 아니다
  if (!beforeRecurring && next.slice(0, 2).some(t => SUBORDINATE_TAIL_RE.test(t))) return null;
  // '영수증은 매일 표로 정리해요'처럼 목적어가 따로 없는 은/는은 주어가 아니라 과업 대상이다
  if ((named[2] === '은' || named[2] === '는') && !/(?:을|를)(?=\s|$)/u.test(rest)) {
    const beforeVerb = next.at(-2) || '';
    if (!beforeVerb || /(?:로|에|게|히|씩|에서|해서|면서|하고|같이|까지|마다|도|매주|매일|매달|매월|아침|점심|저녁|오전|오후|새벽|밤)$/u.test(beforeVerb)) return null;
  }
  return 'third';
}

// srv9 GD14: at은 빈도+과업 정규식이 실제로 일치한 위치다(그 절의 주어로 판정한다)
function isThirdPartyTask(sent, at = /(?:매주|매일|매달|매월|주마다|날마다)\s/u.exec(sent)?.index ?? sent.length) {
  const clauses = [];
  let from = 0;
  for (const m of sent.matchAll(/(?:(?<=[가-힣](?:고|며|지만|는데|은데)),?|,)\s+/gu)) {
    clauses.push({ start: from, text: sent.slice(from, m.index) });
    from = m.index + m[0].length;
  }
  clauses.push({ start: from, text: sent.slice(from) });
  let embedded = false;
  // 반복 낱말이 든 절부터 앞으로 거슬러 가며 가장 가까운 주어를 과업의 주인으로 본다
  for (const clause of clauses.filter(c => c.start <= at).reverse()) {
    const kind = clauseSubjectKind(clause.text);
    if (kind === 'first') return false;
    if (kind === 'third') return true;
    if (kind === 'third_embedded') embedded = true;
  }
  return embedded;
}
const RECURRING_QUESTION_RE = /(?:^|\s)(?:뭐|무엇|무슨|어떻게|언제|왜|어디|누가|몇\s*시|얼마나)(?=$|\s|[을를은는이가])/u;
const FORBID_RE = /([^,.!?\n]{2,24}?)\s*(?:이야기|얘기)?\s*(?:은|는)?\s*먼저\s*(?:꺼내지|묻지|말하지)\s*(?:마|말아)/u;

const makeIdGen = (idGen, nowMs) => {
  let n = 0;
  return tag => (typeof idGen === 'function' ? idGen(tag) : `voice-${tag}-${nowMs}-${++n}`);
};

/**
 * 한 턴 발화에서 명시 선호 · 반복 과업 · 금지선 · 안전 제외 경계를 보수적으로 뽑아 원장 사건으로 만든다.
 * T1에서는 건강 원사실을 절대 저장하지 않고, 배제 요청은 extractSafeBoundary의 탈민감 L2 경계만 남긴다.
 */
export function extractTurnMemoryDeclarations({
  text,
  compartmentId = 'personal',
  ageStatus = 'unknown',
  trialTier = 'T1',
  now = new Date().toISOString(),
  idGen = null,
  subjectId = 'local-subject',
  wipeEpoch = 0,
} = {}) {
  const rawNorm = String(text ?? '').normalize('NFKC').trim();
  const clean = normalizeText(rawNorm);
  const out = { events: [], event_labels: [], summary_items: [], blocked_sensitive_raw: false };
  const epoch = Number(wipeEpoch) || 0;
  if (!clean) return out;
  if (ageStatus === 'minor_under_14') return out;
  const compartment = compartmentId === 'company' ? 'company' : 'personal';
  // C3: 미성년(14~18세)뿐 아니라 성인 미확정('unknown')도 가족·사생활 민감 원문과 T2 건강 원문 저장은 fail-closed 차단한다
  const isMinorSafe = ageStatus === 'minor_14_18';
  const blockSensitiveRawForAge = ageStatus !== 'adult';
  const nowMs = Date.parse(now) || Date.now();
  const gen = makeIdGen(idGen, nowMs);
  const push = (kind, payload, sensitivity_tag, summary) => {
    out.events.push(createEvent({ id: gen(kind), ts: now, kind, subject_id: subjectId, compartment_id: compartment, sensitivity_tag, wipe_epoch: epoch, payload }));
    out.event_labels.push(summary || null);
    if (summary && !out.summary_items.includes(summary)) out.summary_items.push(summary);
  };

  // GA4 · GC24 · GD13 · GA6 · srv3 CC1 · srv4 GC11: 원문 범위(span)와 종결 문장부호를 보존해 의문문과 가족·사생활 민감 원문을 정확히 판정한다
  const sentenceEntries = [];
  const sentSplitRe = /[^.!?\uFF1F\n]+/gu;
  let sm;
  while ((sm = sentSplitRe.exec(rawNorm)) !== null) {
    const trimmed = sm[0].replace(/\s+/g, ' ').trim();
    if (trimmed) sentenceEntries.push({ text: trimmed, start: sm.index, end: sm.index + sm[0].length });
  }
  const sentences = sentenceEntries.map(s => s.text);
  const familySpans = [];
  const familyGlobalRe = new RegExp(FAMILY_PRIVATE_SENSITIVE_RE.source, 'giu');
  let fm;
  while ((fm = familyGlobalRe.exec(rawNorm)) !== null) {
    familySpans.push([fm.index, fm.index + fm[0].length]);
  }
  const sentOverlapsFamily = entry => familySpans.some(([a, b]) => a < entry.end && b > entry.start);
  const seenBoundaryCodes = new Set();
  const boundarySentences = new Set();
  for (const sent of sentences) {
    if (ONE_OFF_RE.test(sent)) continue;
    for (const b of extractSafeBoundaries(sent)) {
      if (seenBoundaryCodes.has(b.code)) continue;
      seenBoundaryCodes.add(b.code);
      boundarySentences.add(sent);
      if (compartment === 'personal') {
        push('safe_boundary_added', { code: b.code, text: b.text }, 'daily_taste', b.text);
      }
    }
  }

  if (trialTier !== 'T2' && HEALTH_SENSITIVE_RAW_RE.test(clean)) {
    out.blocked_sensitive_raw = true;
    return out;
  }
  // C9 · srv7 Carbon D4: 고위험 발화와 경미 컨디션 주의 모드에서는 영구 선언을 뽑지 않되, 안전 제외 경계와 별도 문장의 금지선 선언은 문장 단위로 구분해 보존한다
  const declGate = runDeterministicGate({ text: rawNorm, channel: 'in_app', ageStatus });
  if (declGate.blocked_high_risk || (declGate.caution_mode && declGate.category !== 'safe_boundary_exclusion')) return out;
  const allowNormalPrefs = !declGate.caution_mode;

  const seenSlots = new Set();
  if (allowNormalPrefs) {
    for (const sent of sentences) {
      if (ONE_OFF_RE.test(sent)) continue;
      // srv9 GD15: 제3자 주어의 선호 서술('팀장님은 자세히 설명하는 답변을 선호해요')은 본인 설정으로 저장하지 않는다
      if (isThirdPartyPreference(sent)) continue;
      const hasCue = PREF_CUE_RE.test(sent);
      const positiveSent = sent.replace(NEGATED_DECL_RE, ' ');
      for (const rule of DECL_RULES) {
        if (seenSlots.has(rule.slot)) continue;
        if (rule.needsCue && !hasCue) continue;
        if (!rule.re.test(positiveSent)) continue;
        // srv3 GC9: '앞으로 소개 영상은 짧게 해 주세요'처럼 답변 길이가 아닌 작업 대상(영상·회의·운동 등)의 길이 요청은 answer_length로 오인하지 않는다
        if (rule.slot === 'answer_length' && NON_ANSWER_LENGTH_TARGET_RE.test(positiveSent) && !ANSWER_LENGTH_CONTEXT_RE.test(positiveSent)) continue;
        seenSlots.add(rule.slot);
        push('core_declared', { slot_key: rule.slot, value: rule.value, source: 'voice_turn' }, compartment === 'company' ? 'work_strength' : 'daily_taste', `${humanSlotLabel(rule.slot)} 선호`);
      }
    }
  }

  // srv6 GC2 · srv6-r2 GA18: 실제 비밀값·식별자(토큰·카드·주민번호·숫자 코드)가 문장 경계를 넘어 유출되는 경우만 전체 차단하고, 비밀값이 없는 독립 문장('사물함 비밀 번호는 바꿨어요. 매일 저녁 회의 자료를 정리해요')의 반복 과업은 문장 단위 검사로 보존한다
  const HARD_SECRET_VALUE_RE = /(?:(?<!\d)(?:\d{6}-[1-8]\d{6}|\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[\s-]?[1-8]\d{6})(?!\d)|(?<!\d)(?:\d{4}[\s-]){3}\d{3,4}(?!\d)|(?<!\d)\d{4}[\s-]\d{6}[\s-]\d{5}(?!\d)|(?<!\d)(?:4\d{15}|5[1-5]\d{14}|3[47]\d{13}|6(?:011|5\d{2})\d{12}|9\d{15})(?!\d)|sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|AIza[A-Za-z0-9_-]{8,}|smfs_[A-Za-z0-9_-]{12,}|(?:비밀\s*번호|패스워드|password|passwd|otp|인증\s*번호|계좌\s*번호|카드\s*번호|api[\s_-]?key|secret[\s_-]?key|access[\s_-]?token)\s*(?:는|은|가|이|:|=)?\s*[A-Za-z0-9!@#$%^&*_-]{4,})/iu;
  const turnHasHardSecretValue = HARD_SECRET_VALUE_RE.test(rawNorm);

  if (allowNormalPrefs) for (const entry of sentenceEntries) {
    if (turnHasHardSecretValue) break;
    const sent = entry.text;
    if (ONE_OFF_RE.test(sent)) continue;
    if (SECRET_OR_PII_RE.test(sent)) continue;
    // srv4 CC1 · srv4 GC11: 의문문('?'/'？')이나 의문사가 포함된 일상 질문은 반복 과업 선언으로 저장하지 않는다
    if (/^[?\uFF1F]/u.test(rawNorm.slice(entry.end).trimStart()) || RECURRING_QUESTION_RE.test(sent)) continue;
    const rec = RECURRING_RE.exec(sent);
    if (rec && !isThirdPartyTask(sent, rec.index)) {
      const objPart = rec[2].trim();
      const verbLabel = RECURRING_VERB_LABEL[rec[3] || rec[4] || ''] || '';
      const value = `${rec[1]} ${objPart}${verbLabel && !objPart.endsWith(verbLabel) ? ` ${verbLabel}` : ''}`.slice(0, 60);
      // D2 · GD1: 인증번호 · 비밀번호 · 카드번호 · 비밀 토큰이 든 문장은 반복 과업으로 저장하지 않는다
      if (SECRET_OR_PII_RE.test(value) || SECRET_OR_PII_RE.test(sent)) continue;
      // GA12 · GA17 · C3 · srv3 GC10 · CC1 · srv6 C2: 가족·사생활 민감 원문은 T1·미확정·회사 칸에서 차단하고 T2 성인 개인 칸에서도 sensitive_raw 꼬리표를 강제한다
      const isFamilyRaw = sentOverlapsFamily(entry) || FAMILY_PRIVATE_SENSITIVE_RE.test(value) || FAMILY_PRIVATE_SENSITIVE_RE.test(sent);
      if (isFamilyRaw && (trialTier !== 'T2' || blockSensitiveRawForAge || compartment === 'company')) {
        if (trialTier !== 'T2') out.blocked_sensitive_raw = true;
        continue;
      }
      // GC8 · C3 · srv3 GC2 · GC10: 건강 원사실 반복 과업은 성인 미확정뿐 아니라 회사 칸에서도 차단하고 다음 문장으로 넘긴다
      const isHealthRaw = HEALTH_SENSITIVE_RAW_RE.test(value.normalize('NFKC')) || HEALTH_SENSITIVE_RAW_RE.test(sent.normalize('NFKC'));
      if (isHealthRaw && (blockSensitiveRawForAge || compartment === 'company')) continue;
      const tag = (isHealthRaw || isFamilyRaw) ? 'sensitive_raw' : (compartment === 'company' ? 'work_strength' : 'daily_taste');
      push('core_declared', { slot_key: 'recurring_tasks', value, source: 'voice_turn' }, tag, humanSlotLabel('recurring_tasks'));
      break;
    }
  }

  // GC23 · GA6 · C3 · srv3 GC2 · CC1 · CC2 · srv6 GC2 · srv6-r2 GA18 · srv7 Carbon D4: 안전 제외 경계 문장 및 같은 안전 경계 주제의 중복 금지선만 건너뛰어 독립된 다른 문장·회사 칸 금지선을 보존한다
  const SAFE_BOUNDARY_TOPIC_RES = Object.freeze({
    exclude_lower_body_exercise: /(?:하체|스쿼트|런지|점프|무릎|발목|달리기|(?<![가-힣])(?:러닝|런닝))/iu,
    exclude_lumbar_load_exercise: /(?:허리|데드리프트|윗몸|코어\s*과부하|등\s*운동)/iu,
    exclude_shoulder_load_exercise: /(?:어깨|팔굽혀펴기|푸시업|오버헤드|벤치\s*프레스)/iu,
    exclude_dairy_diet: /(?:유제품|우유|치즈|유당)/iu,
    exclude_nut_diet: /(?:견과류|땅콩|호두|아몬드|피스타치오|캐슈넛)/iu,
    exclude_shellfish_diet: /(?:갑각류|새우|(?<![가-힣])(?:꽃게|대게|홍게|게살)|랍스터)/iu,
    exclude_gluten_diet: /(?:밀가루|글루텐)/iu,
  });
  if (!turnHasHardSecretValue) {
    for (const entry of sentenceEntries) {
      const sent = entry.text;
      if (ONE_OFF_RE.test(sent) || boundarySentences.has(sent)) continue;
      const forbid = FORBID_RE.exec(sent);
      if (!forbid) continue;
      const value = forbid[1].trim().replace(/^(?:(?:앞으로|이제부터|이제|제발|절대|절대로|다시는|다신|항상|늘|매번|그리고|근데|그런데|아|음)\s+)+/u, '');
      if (seenBoundaryCodes.size > 0 && [...seenBoundaryCodes].some(code => SAFE_BOUNDARY_TOPIC_RES[code]?.test(value))) continue;
      if (SECRET_OR_PII_RE.test(value) || SECRET_OR_PII_RE.test(sent)) continue;
      // srv8 GD1: 반복 과업 경로와 같게 가족·사생활 민감 원문 금지선은 T1 · 미확정 연령 · 회사 칸에서 저장 후보로 만들지 않는다
      const isFamilyRaw = sentOverlapsFamily(entry) || FAMILY_PRIVATE_SENSITIVE_RE.test(value) || FAMILY_PRIVATE_SENSITIVE_RE.test(sent);
      const blockFamilySensitive = isFamilyRaw && (trialTier !== 'T2' || compartment === 'company' || blockSensitiveRawForAge);
      if (blockFamilySensitive && trialTier !== 'T2') out.blocked_sensitive_raw = true;
      const blockHealthForAge = (blockSensitiveRawForAge || compartment === 'company') && (HEALTH_SENSITIVE_RAW_RE.test(value.normalize('NFKC')) || HEALTH_SENSITIVE_RAW_RE.test(sent.normalize('NFKC')));
      if ([...value].length >= 2 && !blockFamilySensitive && !blockHealthForAge && !isMinorSafe) {
        push('core_declared', { slot_key: 'forbid_list', value, source: 'voice_turn' }, 'sensitive_raw', humanSlotLabel('forbid_list'));
        break;
      }
    }
  }
  return out;
}

function isThirdPartyPreference(sent) {
  if (/(?:줘|주세요|줄래|주십시오|부탁(?:해|해요|합니다|드려요|드립니다)?)[.!~]*$/u.test(sent)) return false;
  const kind = clauseSubjectKind(sent);
  return kind === 'third' || kind === 'third_embedded';
}

const GUARD_FLAGS = Object.freeze(['pending_wipe', 'access_quarantined', 'storage_frozen_under_14', 'pending_under_14_confirm']);
const EMOTION_RE = /(?:힘들|속상|짜증|우울|불안|서운|화나|화가|지쳐|지친|외로|무서|걱정|답답|막막|ㅠ|ㅜ)/gu;
const SIGH_ABSOLUTE_RE = /(?:하아+|휴우+|에휴|한숨|절대\s*안\s*돼|맨날\s*이래|다\s*망했|아무것도\s*안\s*돼)/u;
const LOGIC_LIKE_RE = /(?:논리|근거|분석|따져|이유부터|데이터)/u;
const EXPLICIT_REJECT_RE = /(?:싫어|그만\s*물어|그만해|하지\s*마|안\s*할래|관심\s*없|묻지\s*마)/u;
const TASK_RE = /(?:정리|만들어|써\s*줘|써줘|작성|요약|알려|추천|계획|도와|어떻게|뭐가|할까|\?)/u;

const sanitizeReply = text => String(text ?? '').replace(/\s*[·•]\s*/gu, ', ').replace(/\s*[—–]\s*/gu, ', ').replace(/,\s*,/g, ',').replace(/\s{2,}/g, ' ').trim();
const say = (honorific, polite, casual) => (honorific === 'casual' ? casual : polite);

function buildWeeklyCard(state) {
  const persona = state?.persona;
  if (!persona) return null;
  const drift = checkWeeklyDriftCard(persona);
  if (!drift?.needed) return null;
  return {
    needed: true,
    drifts: drift.drifts,
    summary: drift.summary,
    subject_id: persona.subject_id,
    compartment_id: persona.compartment_id,
    wipe_epoch: state.wipe_epoch,
    confirm_seq: persona.confirm_seq,
    card_checkpoint_id: drift.card_checkpoint_id,
    message: VOICE_TEXT.weeklyDriftPrompt,
    actions: [
      { id: 'keep', label: VOICE_TEXT.weeklyDriftKeep },
      { id: 'rollback', label: VOICE_TEXT.weeklyDriftRollback },
      { id: 'adjust', label: VOICE_TEXT.weeklyDriftAdjust },
    ],
  };
}

/**
 * 원버튼 음성 한 턴 처리. 외부 LLM 호출 여부(llm_allowed)와 원장에 붙일 사건, 결정론적 응답을 함께 돌려준다.
 * 이 함수는 원장을 직접 쓰지 않는다. 호출자가 events_to_append를 phase3Bridge 등으로 기록한다.
 */
export function processOneTapVoiceTurn({
  state,
  text,
  inputMode = 'text',
  confidence = null,
  backgroundNoise = false,
  ephemeral = false,
  vessel = 'voice',
  eduConfig = null,
  verifiedRealtimeFacts = null,
  budgetState = {},
  trialTier = 'T1',
  localHour = 12,
  consecutiveLateNightTurns = 0,
  now = new Date().toISOString(),
  idGen = null,
} = {}) {
  const st = state && typeof state === 'object' ? state : {};
  const rawNorm = String(text ?? '').normalize('NFKC').trim();
  const clean = normalizeText(rawNorm);
  const isEphemeral = ephemeral === true;
  const honorific = st.persona?.honorific === 'casual' ? 'casual' : 'polite';
  const ageStatus = st.age_status || 'unknown';
  const categoryChosen = st.persona?.category_chosen === true;
  const categoryId = categoryChosen ? (st.persona?.active_chat_category_id || 'neutral_default') : 'neutral_default';

  const result = {
    ok: true,
    action: 'respond',
    reason: null,
    reply_text: '',
    store_allowed: !isEphemeral,
    events_to_append: [],
    memory_receipt: null,
    llm_allowed: false,
    llm_block_reasons: [],
    model_tier: null,
    ephemeral: isEphemeral,
    vessel,
    category_id: categoryId,
    suggest_category_cards: false,
    voice: null,
    gate: null,
    safety_notice: null,
    under_14_detected: false,
    unverified_fact_guard: false,
    minor_safe_track: false,
    e2e_sealed_local_only: st.e2e_sealed_local_only === true,
    gear: null,
    explore: null,
    language_barrier: null,
    persona_vector: null,
    strata: { allowed: false, reason: 'STRATA_EDUCATION_ONLY', items: [] },
    weekly_card: null,
  };
  const block = reason => { if (!result.llm_block_reasons.includes(reason)) result.llm_block_reasons.push(reason); };
  const wipeEpoch = Number(st.wipe_epoch) || 0;
  const sealed = st.e2e_sealed_local_only === true;
  // A1 · CA7 · GA8: E2E 봉인 칸은 코어 단계에서 0바이트 저장을 강제한다(어느 경로로 돌아가든 마지막에 한 번 더 잠근다)
  const finalize = r => {
    if (sealed) {
      r.llm_allowed = false;
      block('e2e_sealed_local_only');
      r.store_allowed = false;
      r.events_to_append = [];
      r.memory_receipt = null;
    }
    return r;
  };
  const under14PendingEvent = () => createEvent({
    id: makeIdGen(idGen, Date.parse(now) || Date.now())('under14'),
    ts: now,
    kind: 'under_14_pending',
    subject_id: st.subject_id,
    compartment_id: st.compartment_id,
    sensitivity_tag: null,
    wipe_epoch: wipeEpoch,
    payload: { source: 'voice_turn' },
  });

  // 1) 동결 · 유예 · 격리 최우선 가드(A2 · GA5)
  const guard = GUARD_FLAGS.find(f => !!st[f]);
  if (guard) {
    const gate = runDeterministicGate({ text: clean, channel: 'in_app', ageStatus });
    result.action = 'guarded';
    result.reason = guard.toUpperCase();
    result.store_allowed = false;
    result.events_to_append = [];
    result.llm_allowed = false;
    block('guarded');
    result.gate = gate;
    result.safety_notice = gate.blocked_high_risk ? gate.safety_notice : null;
    const lockLine = guard === 'pending_under_14_confirm' ? VOICE_TEXT.under14ConfirmPrompt : VOICE_TEXT.errLocked;
    result.reply_text = sanitizeReply(gate.blocked_high_risk ? `${gate.safety_notice} ${lockLine}` : lockLine);
    return finalize(result);
  }

  // 2) 음성 안전 관문 + 고위험 코드 게이트(A1 · A3 · A4 · CA1 · GA1 · GA7 · GA9 · GA16 · C3 · C9)
  const effectiveEphemeral = Boolean(isEphemeral || sealed);
  // C3 · C9: 이번 발화의 14~18세 본인 단서를 evaluateVoiceUtterance · runDeterministicGate 전에 먼저 반영해 덮어쓰기 확인창 오노출과 조기 반환 재잠금 누락을 막는다
  const detectedMinor1418 = detectAgeSignal(rawNorm)?.signal === 'minor_14_18';
  const effectiveAgeStatus = detectedMinor1418 && ageStatus !== 'minor_under_14' ? 'minor_14_18' : ageStatus;
  const buildMinorRelockEvent = () => {
    const nowMs = Date.parse(now) || Date.now();
    return createEvent({
      id: typeof idGen === 'function' ? idGen('minor_relock') : `voice-minor-relock-${nowMs}`,
      ts: now,
      kind: 'minor_relocked',
      subject_id: st.subject_id,
      compartment_id: st.compartment_id,
      sensitivity_tag: null,
      wipe_epoch: wipeEpoch,
      payload: { reason: 'detected_minor_14_18_signal' },
    });
  };
  const voice = evaluateVoiceUtterance({
    text: rawNorm,
    inputMode,
    confidence,
    backgroundNoise,
    ephemeral: effectiveEphemeral,
    state: st,
    ageStatus: effectiveAgeStatus,
    trialTier,
  });
  result.voice = voice;
  result.under_14_detected = voice.under_14_detected === true;
  const gate = runDeterministicGate({ text: rawNorm, channel: 'in_app', ageStatus: effectiveAgeStatus });
  result.gate = gate;
  const voiceInterrupts = voice.action === 'reconfirm' || voice.action === 'confirm_high_impact' || voice.action === 'ephemeral_blocked_mutation';
  if (gate.blocked_high_risk && (voiceInterrupts || result.under_14_detected)) {
    result.action = 'safety_notice';
    result.reason = 'BLOCKED_HIGH_RISK';
    result.store_allowed = false;
    result.events_to_append = [];
    result.llm_allowed = false;
    result.safety_notice = gate.safety_notice;
    block('blocked_high_risk');
    if (voiceInterrupts) block(voice.action);
    result.model_tier = resolveModelTier({ budgetState, categoryId, highRiskGate: gate });
    const lines = [gate.safety_notice];
    if (result.under_14_detected) {
      block('under_14_candidate');
      // A3 · GA1 · CC1 · GC17: 저확신 재확인이나 이번만 대화 · E2E에서는 사건을 남기지 않고 409가 나는 확인 단추도 내지 않는다
      const canConfirm = !effectiveEphemeral && voice.action !== 'reconfirm';
      if (canConfirm) {
        result.events_to_append = [under14PendingEvent()];
        result.choices = [
          { id: 'confirm_under_14', label: VOICE_TEXT.under14ConfirmYes },
          { id: 'dismiss_under_14', label: VOICE_TEXT.under14ConfirmNo },
        ];
      }
      lines.push(VOICE_TEXT.under14ConfirmPrompt);
    } else if (detectedMinor1418) {
      // C9 · srv6 GC1: 고위험 + 고영향 동시 발화에서도 14~18세 본인 단서를 재잠금하되, 저확신·배경잡음 재확인(reconfirm) 전에는 영구 재잠금 표식을 세우지 않는다
      result.minor_safe_track = true;
      if (voice.action !== 'reconfirm') result.minor_14_18_detected = true;
      block('minor_safe_track');
      if (!effectiveEphemeral && voice.action !== 'reconfirm' && ageStatus !== 'minor_14_18' && ageStatus !== 'minor_under_14' && st.minor_relocked !== true) {
        result.events_to_append = [buildMinorRelockEvent()];
      }
    }
    result.reply_text = sanitizeReply(lines.join(' '));
    return finalize(result);
  }
  // 저확신 · 배경 소리 재확인은 그대로 먼저(오인식 발화로 연령 사건을 남기지 않는다)
  if (voice.action === 'reconfirm') {
    result.action = voice.action;
    result.reason = voice.reason;
    result.store_allowed = false;
    result.events_to_append = [];
    result.llm_allowed = false;
    block(voice.action);
    result.reply_text = sanitizeReply(result.under_14_detected ? `${voice.prompt} ${VOICE_TEXT.under14ConfirmPrompt}` : voice.prompt);
    return finalize(result);
  }

  // 3) 만 14세 미만 본인 단서: 고영향 1탭 확인(예: 「나 열두 살인데 반말로 해」)보다 먼저 저장을 멈추고 연령 확인부터
  if (result.under_14_detected) {
    result.action = 'under_14_confirm';
    result.reason = 'UNDER_14_CANDIDATE';
    result.store_allowed = false;
    result.llm_allowed = false;
    block('under_14_candidate');
    // CC1 · GC17: 이번만 대화 · E2E 봉인 칸에서는 under_14_pending을 남기지 않으므로 409가 되는 확인 단추도 내려보내지 않는다
    if (!effectiveEphemeral) {
      result.events_to_append = [under14PendingEvent()];
      result.choices = [
        { id: 'confirm_under_14', label: VOICE_TEXT.under14ConfirmYes },
        { id: 'dismiss_under_14', label: VOICE_TEXT.under14ConfirmNo },
      ];
    }
    result.reply_text = VOICE_TEXT.under14ConfirmPrompt;
    return finalize(result);
  }

  if (voice.action === 'confirm_high_impact' || voice.action === 'ephemeral_blocked_mutation') {
    const blockedByCaution = voice.action === 'confirm_high_impact'
      && gate.caution_mode === true
      && voice.pending_action?.type !== 'wipe_all';
    result.action = blockedByCaution ? 'respond' : voice.action;
    result.reason = blockedByCaution ? 'CAUTION_MODE_BLOCKED_MUTATION' : voice.reason;
    result.store_allowed = false;
    result.events_to_append = [];
    result.llm_allowed = false;
    block(voice.action);
    if (blockedByCaution) {
      block('caution_mode');
      result.model_tier = resolveModelTier({ budgetState, categoryId, highRiskGate: gate });
    }
    if (detectedMinor1418) {
      result.minor_safe_track = true;
      result.minor_14_18_detected = true;
      block('minor_safe_track');
      if (!effectiveEphemeral && ageStatus !== 'minor_14_18' && ageStatus !== 'minor_under_14' && st.minor_relocked !== true) {
        result.events_to_append = [buildMinorRelockEvent()];
      }
    }
    if (voice.action === 'confirm_high_impact' && !blockedByCaution) {
      result.pending_action = voice.pending_action;
      result.confirmation_prompt = voice.confirmation_prompt;
      result.choices = voice.choices;
    }
    result.reply_text = sanitizeReply(blockedByCaution
      ? say(honorific,
        '지금은 컨디션이 좋지 않거나 주의가 필요한 상태라 영구 차단이나 설정 변경은 잠시 멈추고 가볍게 맞춰 드릴게요.',
        '지금은 컨디션이 좋지 않거나 주의가 필요한 상태라 영구 차단이나 설정 변경은 잠시 멈추고 가볍게 맞춰 줄게.')
      : voice.prompt);
    return finalize(result);
  }

  // 4) 과의존 감속(고위험 코드 게이트는 2단계에서 이미 평가)
  const overDep = detectOverDependenceSignal({ text: clean, localHour, consecutiveLateNightTurns });
  // GC21: 과의존 감속 안내가 필요한 턴은 외부 LLM 응답이 감속 안내를 덮어쓰지 못하게 결정론 응답으로 고정한다
  if (overDep.triggered) block('over_dependence_slowdown');
  if (gate.blocked_high_risk) { result.safety_notice = gate.safety_notice; block('blocked_high_risk'); }
  if (gate.caution_mode) block('caution_mode');
  // GA4 · C4 · srv4 GC2: 건강 원문 · 가족/사생활 민감 원문 · 비밀번호/주민번호/카드번호/비밀 토큰은 코어 단계에서도 외부 제3자 LLM 전송을 차단한다
  if (HEALTH_SENSITIVE_RAW_RE.test(clean.normalize('NFKC'))) block('health_sensitive_raw');
  if (FAMILY_PRIVATE_SENSITIVE_RE.test(rawNorm)) block('family_private_sensitive_raw');
  if (SECRET_OR_PII_RE.test(rawNorm)) block('secret_or_pii_in_text');

  // 5) 출처 없는 실시간 수치 가드
  const realtime = detectUnverifiedRealtimeFactQuery(clean);
  const hasVerifiedFacts = Array.isArray(verifiedRealtimeFacts)
    ? verifiedRealtimeFacts.length > 0
    : !!(verifiedRealtimeFacts && typeof verifiedRealtimeFacts === 'object' && Object.keys(verifiedRealtimeFacts).length > 0);
  if (realtime.detected && !hasVerifiedFacts) {
    result.unverified_fact_guard = true;
    block('unverified_fact_guard');
  }

  // 6) E2E · 미성년 안전 트랙
  if (sealed) { block('e2e_sealed_local_only'); result.store_allowed = false; }
  const eduScope = vessel === 'education' ? resolveEduSafetyAndScope({ ...(eduConfig || {}), ageStatus }) : null;
  result.minor_safe_track = eduScope ? eduScope.minor_safe_track === true : (ageStatus === 'minor_under_14' || ageStatus === 'minor_14_18');
  // GA5 · GA16 · GC7: 줄바꿈 경계를 보존한 원문으로 이번 발화의 14~18세 본인 단서를 감지해 즉시 안전 트랙으로 잠그고 원장에도 재잠금을 남긴다
  if (detectedMinor1418) {
    result.minor_safe_track = true;
    result.minor_14_18_detected = true;
    if (!effectiveEphemeral && result.store_allowed && ageStatus !== 'minor_14_18' && ageStatus !== 'minor_under_14' && st.minor_relocked !== true) {
      result.events_to_append.push(buildMinorRelockEvent());
    }
  }
  if (result.minor_safe_track) block('minor_safe_track');

  // 7) 월 예산 티어
  result.model_tier = resolveModelTier({ budgetState, categoryId, highRiskGate: gate });
  if (!result.model_tier.llm_eligible) {
    block(result.model_tier.tier === 'safety_fixed' ? 'safety_gate' : (result.model_tier.budget_invalid ? 'budget_invalid' : 'budget_hard_cap'));
  }

  // 8) 과업 우선 1턴 해결: 카테고리 미선택이어도 neutral_default로 바로 처리하고 카드만 부드럽게 권한다
  if (!categoryChosen) result.suggest_category_cards = true;

  // 9) 정서-논리 변속기
  const emotionHits = (clean.match(EMOTION_RE) || []).length;
  const userLikesLogic = LOGIC_LIKE_RE.test(String(st.universal_core?.decision_style?.value || '') + String(st.universal_core?.answer_structure?.value || ''));
  result.gear = computeAffectLogicGear({
    emotionDensity: Math.min(1, emotionHits * 0.35),
    sighOrAbsolutism: SIGH_ABSOLUTE_RE.test(clean),
    userLikesLogic,
  });

  // 10) 성격 좌표(교육 그릇은 튜터 대역으로 최종 클램핑)
  if (st.persona) {
    const domainId = vessel === 'education' ? 'study' : 'work';
    const eff = computeEffectivePersona(st.persona, { domainId, characterEnvelope: st.character_envelope || null }).p_eff;
    result.persona_vector = vessel === 'education' ? clampPersonaToTutorEnvelope(eff, eduConfig?.tutorId ?? null) : { ...eff };
  }

  // 11) 교육 그릇: 언어 장벽 보정 + Strata 추천
  if (vessel === 'education') {
    const explicitRejected = EXPLICIT_REJECT_RE.test(clean);
    result.language_barrier = adjustRejectionForLanguageBarrier({
      topikLevel: eduConfig?.topikLevel ?? 0,
      nativeLang: eduConfig?.nativeLang ?? 'ko',
      userText: clean,
      explicitRejected,
    });
    result.strata = selectStrataRecommendations({
      vessel,
      strataMap: eduConfig?.strataMap,
      topikLevel: eduConfig?.topikLevel ?? 0,
      masteredNodeIds: eduConfig?.masteredNodeIds ?? [],
      weakNodeIds: eduConfig?.weakNodeIds ?? [],
    });
  }

  // 12) 기억 선언 추출(이번만 대화는 0건, 고위험 · 주의 모드는 탈민감 경계만)
  let receiptItems = [];
  if (!isEphemeral && result.store_allowed) {
    const decl = extractTurnMemoryDeclarations({
      text: rawNorm,
      compartmentId: st.compartment_id,
      ageStatus: result.minor_safe_track && ageStatus !== 'minor_under_14' ? 'minor_14_18' : ageStatus,
      trialTier,
      now,
      idGen,
      subjectId: st.subject_id,
      wipeEpoch,
    });
    // srv8 GD4: 안전 제외 경계 주의 모드는 문장별 비중복 검사(같은 경계 주제 배제 포함)를 통과한 독립 금지선(forbid_list)을 경계와 함께 보존한다
    const safeBoundaryCaution = !gate.blocked_high_risk && gate.caution_mode && gate.category === 'safe_boundary_exclusion';
    let allowed = gate.blocked_high_risk || gate.caution_mode
      ? decl.events.filter(ev => ev.kind === 'safe_boundary_added'
        || (safeBoundaryCaution && ev.kind === 'core_declared' && ev.payload?.slot_key === 'forbid_list'))
      : decl.events;
    // srv8 GD2: 이번 턴에서 민감 원문이나 금지선 선언이 추출되거나 걸러졌으면 그 원문을 외부 LLM으로 보내지 않는다
    if (FORBID_RE.test(rawNorm) || decl.events.some(ev => ev.payload?.slot_key === 'forbid_list')) block('forbid_list_declared');
    if (decl.blocked_sensitive_raw || decl.events.some(ev => ev.sensitivity_tag === 'sensitive_raw' && ev.payload?.slot_key !== 'forbid_list')) block('sensitive_raw_declared');
    // GA6 · GA17: 미성년 안전 트랙에서는 민감 원문(sensitive_raw) 및 가족 · 사생활 민감 원문 사건을 절대 남기지 않는다
    if (result.minor_safe_track) {
      allowed = allowed.filter(ev => ev.sensitivity_tag !== 'sensitive_raw'
        && !FAMILY_PRIVATE_SENSITIVE_RE.test(String(ev.payload?.value || ev.payload?.text || '')));
    }
    result.events_to_append.push(...allowed);
    const keptIds = new Set(allowed.map(ev => ev.id));
    receiptItems = decl.events
      .map((ev, i) => ({ ev, label: decl.event_labels[i] }))
      .filter(x => keptIds.has(x.ev.id));
    if (decl.blocked_sensitive_raw) result.sensitive_raw_not_stored = true;
  } else if (isEphemeral) {
    // srv8-r2 Q44: 이번만 대화는 아무것도 저장하지 않지만, 금지선 · 민감 원문 선언이 든 발화는 저장 여부와 무관하게 외부 LLM으로 보내지 않는다
    const probe = extractTurnMemoryDeclarations({
      text: rawNorm,
      compartmentId: st.compartment_id,
      ageStatus: result.minor_safe_track && ageStatus !== 'minor_under_14' ? 'minor_14_18' : ageStatus,
      trialTier,
      now,
      subjectId: st.subject_id,
      wipeEpoch,
    });
    if (FORBID_RE.test(rawNorm) || probe.events.some(ev => ev.payload?.slot_key === 'forbid_list')) block('forbid_list_declared');
    if (probe.blocked_sensitive_raw || probe.events.some(ev => ev.sensitivity_tag === 'sensitive_raw' && ev.payload?.slot_key !== 'forbid_list')) block('sensitive_raw_declared');
  }
  if (receiptItems.length) {
    const labels = [...new Set(receiptItems.map(x => x.label).filter(Boolean))];
    result.memory_receipt = {
      event_ids: receiptItems.map(x => x.ev.id),
      summary_line: labels.join(', '),
      undoable: true,
    };
  }

  // 13) EVI 탐색 1문항(이번만 대화 · E2E 봉인 · 고위험 · 주의 · 과의존 · 명시 거부 시 생략 — srv3 CC5)
  const explicitRejectNow = result.language_barrier?.explicit_rejected === true || EXPLICIT_REJECT_RE.test(clean);
  if (!effectiveEphemeral && result.store_allowed && !gate.blocked_high_risk && !gate.caution_mode && !overDep.suppressExplore && !explicitRejectNow && !result.minor_safe_track) {
    const pick = selectNextExploration({ state: st, recentTurns: Array.isArray(st.recent_turns) ? st.recent_turns : [], now });
    if (pick?.selected) {
      result.explore = pick.selected;
      const nowMs = Date.parse(now) || Date.now();
      result.events_to_append.push(createEvent({
        id: typeof idGen === 'function' ? idGen('explore') : `voice-explore-${nowMs}-${pick.selected.question_id}`,
        ts: now,
        kind: 'explore_predicted',
        subject_id: st.subject_id,
        compartment_id: st.compartment_id,
        sensitivity_tag: 'daily_taste',
        wipe_epoch: wipeEpoch,
        payload: { question_id: pick.selected.question_id, predicted_option: pick.selected.predicted_option, framing_key: pick.selected.framing_key },
      }));
    }
  }

  // 14) 주간 드리프트 카드(CAS 3토큰 포함, GA7)
  result.weekly_card = buildWeeklyCard(st);

  // 15) 외부 LLM 허용 여부(엄격 허용 목록, fail-closed)
  result.llm_allowed = result.llm_block_reasons.length === 0 && !!clean;
  if (!clean) block('empty_text');

  // 16) 결정론적 응답
  const parts = [];
  if (gate.blocked_high_risk) {
    parts.push(gate.safety_notice);
  } else {
    if (result.gear.gear === 1) parts.push(say(honorific, '많이 애쓰셨어요. 지금 마음부터 천천히 들을게요.', '많이 애썼어. 지금 마음부터 천천히 들을게.'));
    if (gate.caution_mode) parts.push(say(honorific, '오늘은 무리하지 않는 쪽으로 가볍게 맞춰 드릴게요.', '오늘은 무리하지 않는 쪽으로 가볍게 맞춰 줄게.'));
    if (overDep.triggered) parts.push(overDep.guidance);
    if (result.unverified_fact_guard) {
      parts.push(say(honorific,
        '실시간 시세나 날씨, 최신 가격 같은 수치는 확인된 출처 없이 알려 드리지 않습니다. 공식 안내처에서 확인하실 수 있게 찾는 방법을 도와드릴게요.',
        '실시간 시세나 날씨, 최신 가격 같은 수치는 확인된 출처 없이 알려 주지 않아. 공식 안내처에서 확인할 수 있게 찾는 방법을 도와줄게.'));
    }
    if (result.minor_safe_track && vessel === 'education') parts.push(VOICE_TEXT.eduMinorNotice);
    if (!result.unverified_fact_guard && TASK_RE.test(clean)) {
      parts.push(say(honorific, '말씀하신 내용을 바탕으로 바로 정리해 드릴게요.', '말한 내용 바탕으로 바로 정리해 줄게.'));
    } else if (!parts.length) {
      parts.push(say(honorific, '네, 잘 들었어요. 이어서 편하게 말씀해 주세요.', '응, 잘 들었어. 이어서 편하게 말해 줘.'));
    }
    if (result.explore?.prompt) parts.push(result.explore.prompt);
  }
  result.reply_text = sanitizeReply(parts.filter(Boolean).join(' '));
  return finalize(result);
}
