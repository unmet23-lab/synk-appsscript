// SYNK 지니 엔진 공개 API. 정본 설계: docs/지니/설계_v1.md (v1.1)

export {
  SCHEMA_VERSION, LAYERS, LAYER_LABELS, AXES, AXIS_LABELS, DOMAINS, DOMAIN_LABELS, GENIE_MODES, CHARACTERS, CHARACTER_NAMES,
  ORIGINS, SOURCES, SOURCE_LABELS, SKILL_LEVELS, EVENT_TYPES, DEFAULT_SOURCE, TENSION_RESOLUTIONS, TENSION_DIMENSIONS,
  TIE_THRESHOLD, TASK_KEY_PATTERN, EXCERPT_MAX, CHATGPT_MAX_CHARS, REJECT_TAGS, DILEMMAS, DILEMMA_IDS, MASCOT_SIGNATURES,
  validateEvent, assertValidEvent, findForbiddenFields, isKnownRejectTag, findDilemma, findDilemmaOption, hasKey, containsMascotVoice,
} from './schema.mjs';

export {
  LEDGER_FORMAT, createLedger, deriveEventId, appendEvent, recordMissFollowup, retractMemory, reviveMemory, editMemory,
  resolveTension, exportLedger, restoreLedger, applyRedactions,
} from './ledger.mjs';

export {
  SOURCE_STEP, WEIGHT_MIN, WEIGHT_MAX, applyAdditiveUpdate, computeAxisDetails, computeAxisWeights, predictChoice,
  evaluatePredictions, formatPredictionLabel, buildTradeoffPairSpec, REJECT_TAG_AXIS_BONUS, NO_PREDICTION_LABEL,
} from './predict.mjs';

export { TASK_CONDITION, AXIS_RULE_THRESHOLD, foldEvents, computeProofStats, isLayerEmpty } from './profile.mjs';

export {
  EXPRESSION_DIR, MONGLE_EXPRESSIONS, EXPRESSION_MAP, STAGES, SEALED_NOTICE, sealedNotice, characterSubject, expressionFileName, expressionPath,
  allExpressionFiles, detectDistress, selectGenieMode, getGenieSpeech, allSpeechLines,
} from './modes.mjs';

export {
  EXEMPLAR_GUARDRAIL, MAX_EXEMPLARS, TASK_PLACEHOLDER, LIVE_MAX_CHARS, compileAll, compileForLive, allocateBudget,
} from './compiler.mjs';

export { clipExcerpt, escapeXml, charCount, josa, isValidDateString } from './text.mjs';

export { taskKey, legacyTaskKey, taskKeyMatches, taskRedactionScope, redactEventsForKey } from './events.mjs';
