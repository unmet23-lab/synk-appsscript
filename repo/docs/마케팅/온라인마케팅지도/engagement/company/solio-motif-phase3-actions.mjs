import { randomUUID } from 'node:crypto';
import { MOTIF_CORE } from './solio-motif-phase3-core-mirror.mjs';
import { SECRET_OR_PII_RE } from './solio-motif-phase3-llm.mjs';
import {
  AGE_RANK, NATIVE_LANG_RE, SAFE_ID, UUID, isObject, fault, invalid,
  onlyKeys, compartmentOf, optBool, safeIds, lockReason, personalWipeEpochOf, effectiveAgeStatus,
} from './solio-motif-phase3-state.mjs';

// 음성 확인을 발급할 때와 확정할 때 같은 주제를 추출한다.
// CD2 · D7 · GD16 · CC1 · C1 · srv3 CC2 · srv5 CD3: 1인칭 · 지시어 · 접속사 · 시간어 · 구문어 · 부사/서술어를 불용어로 제거하되, 1글자 불용어+조사 결합('요가/한도/제도/제의/안과') 오탐을 차단한다
const TOPIC_STOPWORDS = new Set([
  '이야기', '얘기', '말', '주제', '관련', '관련된', '내용', '문제', '부분', '쪽', '거', '것', '그거', '이거', '저거', '그것', '이것', '저것',
  '앞으로', '이제', '제발', '다시는', '다신', '다시', '절대', '절대로', '결코', '영구', '차단', '묻지', '꺼내지', '말하지', '얘기하지', '하지', '말아', '말고', '마', '해', '줘', '줘요', '주세요', '해주세요', '해줘', '해줘요', '주시', '주시면', '줄래', '요', '좀', '꼭', '그냥', '진짜', '정말',
  '두', '번', '두번', '한', '한번', '아예', '더는', '더이상', '하고', '듣고', '보고', '싶지', '싶어', '않아', '않고', '않아요', '않아도', '않았으면', '싫어', '싫고', '싫어서', '싫어요', '별로', '안', '못', '그만', '그만해', '멈춰', '부탁', '부탁해', '부탁해요', '부탁드려요', '부탁합니다',
  '나', '내', '내가', '나도', '나는', '나를', '나한테', '나에게', '저', '제', '제가', '저도', '저는', '저를', '저한테', '저에게', '우리', '우리는', '우리가', '요즘', '최근', '자꾸', '계속', '맨날', '항상', '더', '이상', '완전', '전혀', '대한', '대해', '대해서', '관한', '관해', '관해서', '위해', '통해', '따른',
  '이', '그', '저', '그런', '이런', '저런', '그건', '이건', '저건', '해당', '방금', '말한', '언급한', '그리고', '근데', '그런데', '오늘', '어제', '내일', '지금', '아까',
]);
const hasHangulBatchim = ch => {
  const cp = ch ? ch.codePointAt(0) : 0;
  return cp >= 0xAC00 && cp <= 0xD7A3 && ((cp - 0xAC00) % 28) !== 0;
};
const isHangulSyllable = ch => {
  const cp = ch ? ch.codePointAt(0) : 0;
  return cp >= 0xAC00 && cp <= 0xD7A3;
};
const TOPIC_LONG_PARTICLE_RE = /(?:으로는|에서는|이라도|까지는|에게는|한테는|부터는|처럼은|보다는|이랑은|으로|에서|에게|한테|까지|부터|처럼|보다|이랑)$/u;
const STOPWORD_PARTICLE_RE = /^(.*?)(으로는|에서는|에게는|한테는|으로|에서|에게|한테|은|는|이|가|을|를|에|도|만|의|로|와|과|랑)$/u;
const BATCHIM_ONLY_PARTICLES = new Set(['은', '이', '을', '과', '으로', '으로는']);
const NO_BATCHIM_ONLY_PARTICLES = new Set(['는', '가', '를', '와', '로', '랑']);
function isStopwordWithParticle(w) {
  if (TOPIC_STOPWORDS.has(w)) return true;
  const m = STOPWORD_PARTICLE_RE.exec(w);
  if (!m) return false;
  const stem = m[1];
  const tail = m[2];
  const stemChars = [...stem];
  // srv5 CD3: 1글자 불용어('요/한/제/안/해/두/번/더/못/좀' 등)에 조사가 붙어 보이는 2글자 일반 명사('요가/한도/제도/제의/안과')를 오탐 제거하지 않는다
  if (stemChars.length < 2 || !TOPIC_STOPWORDS.has(stem)) return false;
  const stemLast = stemChars[stemChars.length - 1];
  if (isHangulSyllable(stemLast)) {
    const batchim = hasHangulBatchim(stemLast);
    if (BATCHIM_ONLY_PARTICLES.has(tail) && !batchim) return false;
    if (NO_BATCHIM_ONLY_PARTICLES.has(tail) && batchim) return false;
  }
  return true;
}
// srv8 GE12: '-도'로 끝나는 지명 · 정도 명사('여의도', '제주도', '독도', '온도', '난이도', '신뢰도')는 조사 '도'로 잘라내지 않는다
const DO_ENDING_NOUN_RE = /^(?:(?:여의|제주|강원|경기|충청|충청남|충청북|전라|전라남|전라북|경상|경상남|경상북|울릉|강화|거제|안면|영종|독|진|완|인|온|속|태|제|정|빈|각|농|밀|습|강|고|한|용|지|기|보|시|의|척|적|채|당|해|위|경|순|명|선명|난이|신뢰|만족|인지|선호|집중|완성|중요|정확|민감|숙련|친밀|충성|의존|노출|활용|이해|관심|호감|위험|성숙|청결|투명|유사|가속|각속|해상|채|조|휘)도)$/u;
function stripTopicWord(raw, { keepDo = false } = {}) {
  const w = String(raw ?? '').trim();
  if (!w) return '';
  if (DO_ENDING_NOUN_RE.test(w)) return w;
  if (isStopwordWithParticle(w)) return '';
  if (keepDo && [...w].length >= 3 && /[도만]$/u.test(w) && !TOPIC_LONG_PARTICLE_RE.test(w)) return w;
  const chars = [...w];
  if (chars.length === 1) return w;
  const prev = chars[chars.length - 2];
  const last = chars[chars.length - 1];
  // 2글자 단어는 받침 호응이 맞는 '은|을'(받침 있음) · '는|를'(받침 없음)만 조사로 떼고 '나이/휴가/결과/가을' 같은 2글자 명사를 그대로 지킨다
  if (chars.length === 2) {
    if (isHangulSyllable(prev)) {
      const batchim = hasHangulBatchim(prev);
      if ((batchim && (last === '은' || last === '을')) || (!batchim && (last === '는' || last === '를'))) {
        return TOPIC_STOPWORDS.has(prev) ? '' : prev;
      }
    }
    return w;
  }
  // 3글자 이상 단어: 2음절 이상 명확한 조사 먼저 제거
  if (TOPIC_LONG_PARTICLE_RE.test(w)) {
    const stem = w.replace(TOPIC_LONG_PARTICLE_RE, '');
    return stem && !TOPIC_STOPWORDS.has(stem) ? stem : '';
  }
  // 3글자 이상 단어의 1음절 조사('고양이'의 '이' 같은 명사 끝 글자 보호를 위해 '이|가'는 자르지 않는다)
  if (isHangulSyllable(prev)) {
    const batchim = hasHangulBatchim(prev);
    if ((batchim && (last === '은' || last === '을' || last === '과'))
      || (!batchim && (last === '는' || last === '를' || last === '와'))
      || last === '에' || last === '도' || last === '만') {
      const stem = chars.slice(0, -1).join('');
      return stem && !TOPIC_STOPWORDS.has(stem) ? stem : '';
    }
  }
  return w;
}
export function topicPathOf(text) {
  // srv6 GD8: 줄바꿈을 절 경계로 보존해 앞줄 문장이 뒷줄 영구 차단 주제에 섞이지 않게 한다
  const clean = String(text).normalize('NFKC').replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').trim();
  const parts = clean.split(/(?:영구\s*차단(?:\s*(?:해\s*주(?:세요|셔요|시)|해\s*줘요?|해주세요|해줘|하세요|해))?|다시는\s*(?:묻지|꺼내지|말하지|얘기하지)\s*마(?:세요|요|라)?|절대\s*(?:꺼내지|묻지)\s*마(?:세요|요|라)?)/u);
  const extractWords = seg => String(seg || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/u).filter(Boolean)
    .map(stripTopicWord)
    .filter(w => [...w].length >= 1 && !TOPIC_STOPWORDS.has(w));
  // srv3 CC2 · srv4 CD1 · srv5 GD6: 문장을 절 단위로 나눠 차단 명령에 가장 가까운 마지막 절의 주제 표지를 우선 추출한다
  const cueRe = /([^.!?\n]{1,60}?)(?:\s*(?:얘기|이야기|주제)|\s+말)(?:은|는|이|가|을|를|도|만)?(?:\s|[,.!?]|$)/gu;
  const extractClosestWords = seg => {
    const clauses = String(seg || '').split(/[.!?\n]+/u).map(s => s.trim()).filter(Boolean);
    for (let i = clauses.length - 1; i >= 0; i--) {
      const matches = [...clauses[i].matchAll(cueRe)];
      for (let j = matches.length - 1; j >= 0; j--) {
        const w = extractWords(matches[j][1]);
        if (w.length) return w;
      }
      const w = extractWords(clauses[i]);
      if (w.length) return w;
    }
    return [];
  };
  // srv8 GE11 · GE12: 명령 앞뒤 양쪽에서 명시적 주제 표지(얘기 · 이야기 · 주제 · 관련 · 문제 · 토픽)가 붙은 명사구를 먼저 찾아 전체(최대 40자)로 보존한다
  const markerRe = /([^.!?\n]{1,80}?)\s*(?:얘기|이야기|주제|관련|문제|토픽)(?:은|는|이|가|을|를|도|만|에|된|한)?(?=\s|[,.!?]|$)/gu;
  // srv8-r2 Q67 · GPT:10364: '롯데' · '가운데'처럼 '데'로 끝나는 이름은 자르지 않고 실제 연결 어미('인데 · 는데 · 바쁜데 · 힘든데')만 절 경계로 본다
  const PREDICATE_END_RE = /(?:(?:인|는|은|던|한|쁜|든|픈|른|큰|긴|싼|진|(?<!가)운|[가-힣]린)데|거든|지만|니까|어서|아서|해서|하고|하며|으며|면서|으면|하면|라서|했고|싶어|싫어|고마워|고마워요|미안해|어요|아요|해요|세요|습니다|니다|구요|군요|네요)$/u;
  const phraseOf = group => {
    const seg = String(group || '').split(/[,;]/u).pop();
    const ws = seg.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/u).filter(Boolean);
    const out = [];
    for (let i = ws.length - 1; i >= 0; i--) {
      const w = i === ws.length - 1 ? stripTopicWord(ws[i], { keepDo: true }) : ws[i];
      if (!w || TOPIC_STOPWORDS.has(w) || isStopwordWithParticle(w) || PREDICATE_END_RE.test(w)) break;
      if ([...[w, ...out].join(' ')].length > 40) break;
      out.unshift(w);
    }
    return out.join(' ');
  };
  const markerPhrase = (seg, fromEnd) => {
    const clauses = String(seg || '').split(/[.!?\n]+/u).map(x => x.trim()).filter(Boolean);
    const order = fromEnd ? [...clauses].reverse() : clauses;
    for (const clause of order) {
      const matches = [...clause.matchAll(markerRe)];
      const ordered = fromEnd ? matches.reverse() : matches;
      for (const m of ordered) {
        const phrase = phraseOf(m[1]);
        if (phrase) return phrase;
      }
    }
    return '';
  };
  // srv9 GF10: 명령이 든 마지막 절에 주제가 있으면 앞 문장의 주제 표지('여행 얘기')보다 먼저 쓴다
  const commandClause = (parts[0] || '').split(/[.!?\n,;]+|(?<=지만|는데|은데|인데)\s+/u).pop().trim();
  const commandTopic = () => {
    const ws = commandClause.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/u).filter(Boolean);
    while (ws.length && isStopwordWithParticle(ws[ws.length - 1])) ws.pop();
    const last = ws[ws.length - 1] || '';
    if (!/(?:은|는|을|를|도|만|이|가)$/u.test(last) && !(ws.length === 1 && parts.length > 1 && !/[다요해어아지네히]$/u.test(last))) return '';
    return phraseOf([...ws.slice(0, -1), stripTopicWord(last)].join(' '));
  };
  const marked = markerPhrase(commandClause, true);
  const anyMarked = marked || markerPhrase(parts[0] || '', true) || (parts.length > 1 ? markerPhrase(parts.slice(1).join(' '), false) : '');
  const explicit = marked || (anyMarked && commandTopic()) || anyMarked;
  if (explicit) return `user>${explicit.slice(0, 40)}`;
  let words = extractClosestWords(parts[0] || '');
  // GC8: '다시는 꺼내지 마세요, 이직 얘기는.'처럼 차단 명령 뒤에 주제가 오는 어순도 뒷절에서 추출한다
  if (!words.length && parts.length > 1) {
    words = extractClosestWords(parts.slice(1).join(' '));
  }
  const topic = words.slice(-2).join(' ').slice(0, 40);
  return topic ? `user>${topic}` : null;
}

export function createPhase3Actions({ bridge, tier, now, iso, newId, L, grace, state, usage }) {
  const {
    context, statePayload, publicPending, textOf, mkEvent, persist, assertWritable,
    weeklyCardOf, catalystSnapshot, eduProfileOf, assertEduStateFresh, readEdu,
  } = state;
  const {
    PENDING_VOICE_CONFIRM_TTL_MS, pendingVoiceConfirmMap, voiceConfirmTextHash,
    settleVoiceConfirm, listPendingVoiceConfirms, findPendingVoiceConfirm, clearTurnIdempotency,
  } = usage;

  // ── POST /action ──
  const ACTION_TYPES = Object.freeze(['select_category', 'confirm_voice_action', 'undo_receipt', 'weekly_card', 'set_honorific', 'confirm_adult', 'confirm_under_14',
    'dismiss_under_14', 'update_edu_profile', 'record_edu_progress', 'update_settings']);
  const LOCK_EXEMPT = new Set(['confirm_under_14', 'dismiss_under_14']);
  const HIGH_IMPACT = MOTIF_CORE.HIGH_IMPACT_INTENTS;
  async function action(req, who, input) {
    if (typeof input.type !== 'string' || !ACTION_TYPES.includes(input.type)) throw invalid();
    const type = input.type;
    const compartment = compartmentOf(input.compartment);
    const ctx = context(who, compartment);
    const done = (extra = {}) => {
      const fresh = context(who, compartment);
      return { ...statePayload(fresh, extra.vessel || 'voice', readEdu(who, fresh)), action: type, ...extra };
    };
    if (type === 'confirm_voice_action') {
      onlyKeys(input, ['type', 'compartment', 'intent', 'decision', 'text', 'cascade_company', 'expectedWipeEpoch', 'confirm_id'], ['type', 'intent', 'decision']);
      if (!HIGH_IMPACT.includes(input.intent) || !['confirm', 'cancel'].includes(input.decision)) throw invalid();
      const expectedWipeEpoch = input.expectedWipeEpoch === undefined ? null : input.expectedWipeEpoch;
      if (expectedWipeEpoch !== null && (!Number.isSafeInteger(expectedWipeEpoch) || expectedWipeEpoch < 0)) throw invalid();
      const confirmId = input.confirm_id === undefined ? null : input.confirm_id;
      if (confirmId !== null && (typeof confirmId !== 'string' || !UUID.test(confirmId))) throw invalid();
      if (input.text !== undefined && typeof input.text !== 'string') throw invalid();
      // srv8 GE5 · GE6 · srv8-r2 Q61: confirm_id가 있으면 그 확인창만, 없으면(구형 클라이언트) 같은 의도 · 같은 발화 지문의 확인창이 한 세대로 정해질 때만 짝짓는다
      let issued = null;
      if (confirmId !== null) {
        const found = pendingVoiceConfirmMap.get(confirmId.toLowerCase());
        if (!found || found.subject !== who.subject || found.compartment !== compartment || found.intent !== input.intent
          || (now() - found.at) > PENDING_VOICE_CONFIRM_TTL_MS
          || (found.cancelled && input.decision === 'confirm')
          || (found.consumed && !(input.intent === 'wipe_all' && input.decision === 'confirm'))) {
          throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
        }
        if (typeof input.text === 'string' && input.text.trim() && found.textHash !== voiceConfirmTextHash(who.subject, compartment, input.text)) {
          throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
        }
        issued = found;
      } else if (input.decision === 'cancel') {
        // srv8-r2 GPT:10434: confirm_id 없는 취소는 열린 창이 딱 하나로 정해질 때만 지우고, 둘 이상이면 다른 창의 유효한 confirm_id를 건드리지 않는다
        // srv9 GF8: 둘 이상이면 어느 창인지 알 수 없으므로 성공으로 답하지 않고 409로 거절한다
        const open = listPendingVoiceConfirms(who.subject, compartment, input.intent, input.text).filter(v => !v.consumed && !v.cancelled);
        if (open.length > 1) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
        issued = open.length === 1 ? open[0] : null;
      } else {
        const match = findPendingVoiceConfirm(who.subject, compartment, input.intent, input.text, expectedWipeEpoch);
        if (match.ambiguous || match.cancelled) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
        issued = match.issued;
      }
      if (input.decision === 'cancel') {
        // srv9 GF4: 취소 표시를 TTL 동안 남겨 늦게 도착한 confirm_id 없는 확인도 거절한다
        if (issued) { issued.cancelled = true; settleVoiceConfirm(issued); }
        return done({ cancelled: true });
      }
      // srv6 GD1 · srv6-r2 CA13/GA23 · srv7 Carbon E2 · srv8 GE5: 파기(개인 연쇄 파기 포함) 전에 열린 음성 확인창이 파기 뒤 새 세대에 기록되지 않게 wipeEpoch와 personalWipeEpoch를 함께 강제 검증한다(wipe_all 포함)
      if (expectedWipeEpoch !== null && expectedWipeEpoch !== ctx.wipeEpoch) {
        throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
      }
      const curPersonalWipeEpoch = personalWipeEpochOf(ctx);
      if (issued) {
        if (issued.wipeEpoch !== ctx.wipeEpoch || (issued.personalWipeEpoch ?? 0) !== curPersonalWipeEpoch) {
          throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
        }
      } else {
        // srv8-r2 Q60: 한 번이라도 파기된 칸에서는 발급 기록도 세대도 없는 구형 확인을 통째 삭제까지 예외 없이 거절한다
        if (expectedWipeEpoch === null && (ctx.wipeEpoch > 0 || curPersonalWipeEpoch > 0)) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
        if (compartment === 'company' && curPersonalWipeEpoch > 0) throw fault(409, 'STATE_CHANGED_RETRY', { retryable: false });
      }
      if (input.intent === 'wipe_all') {
        // 통째 삭제는 즉시 파기하지 않고 30초 유예 1단계로만 연결한다(GA2). E2E · 보호 잠금 칸도 허용
        // srv8 GE5: 같은 확인창을 다시 눌러도 처음 발급한 wipeId를 그대로 써서 유예 요청이 멱등하게 이어진다
        // srv8-r2 Q60: 발급 기록이 있으면 요청 본문이 아니라 확인창을 띄울 때 기록한 회사 칸 연쇄 여부를 쓴다
        const requestedCascade = optBool(input.cascade_company);
        const cascadeCompany = issued ? issued.cascadeCompany === true : requestedCascade;
        const res = bridge.requestWipe(who.subject, { compartmentId: compartment, wipeId: issued?.wipeId || randomUUID(), cascadeCompany: compartment === 'personal' && cascadeCompany, graceMs: grace });
        if (issued) issued.consumed = true;
        clearTurnIdempotency(who.subject, { compartment, cascadeCompany: compartment === 'personal' && cascadeCompany, pendingWipe: true });
        return done({ pending_wipe: publicPending(res.pendingWipe), notice: MOTIF_CORE.VOICE_TEXT.wipeGraceNotice });
      }
      // srv9 GF9: 잠금으로 거절될 때는 confirm_id를 지우지 않아 유예를 취소한 뒤 다시 누를 수 있다
      assertWritable(ctx);
      if (issued) { pendingVoiceConfirmMap.delete(issued.confirmId); settleVoiceConfirm(issued); }
      if (input.intent === 'switch_casual_honorific') {
        const extra = [];
        const optText = typeof input.text === 'string' && input.text.trim() ? textOf(input.text) : '';
        const casualAge = optText ? MOTIF_CORE.detectAgeSignal(optText) : null;
        // C2: confirm_voice_action에 만 14세 미만 본인 단서가 들어오면 영구 변경 저장을 중단하고 under_14_pending 보호 동결로 전환한다
        if (casualAge?.signal === 'under_14_candidate') {
          persist(who, ctx, [mkEvent(ctx, 'under_14_pending', { source: 'confirm_voice_action' }, null)]);
          return done({ under_14_detected: true, confirmation_prompt: MOTIF_CORE.VOICE_TEXT.under14ConfirmPrompt });
        }
        const needRelock = casualAge?.signal === 'minor_14_18' && ctx.state.age_status !== 'minor_14_18' && ctx.state.age_status !== 'minor_under_14' && ctx.state.minor_relocked !== true;
        if (needRelock) extra.push(mkEvent(ctx, 'minor_relocked', { reason: 'detected_minor_14_18_signal' }, null));
        // srv3 CC4: 반말 확인 경로에서도 원문에 고위험 · 주의 모드(caution_mode)가 있으면 영구 변경을 저장하지 않는다
        if (optText) {
          const casualGate = MOTIF_CORE.runDeterministicGate({ text: optText, channel: 'in_app', ageStatus: effectiveAgeStatus(ctx.state, needRelock) });
          if (casualGate.blocked_high_risk || casualGate.caution_mode) {
            if (needRelock) persist(who, ctx, extra, { safetyFlagsPatch: { age_status: 'minor_14_18', minor_relocked: true } });
            return done({ stored_event_ids: [], nothing_to_save: true, blocked_by_gate: casualGate.blocked_high_risk ? 'blocked_high_risk' : 'caution_mode' });
          }
        }
        persist(who, ctx, [...extra, mkEvent(ctx, 'honorific_set', { mode: 'casual', explicit_user_request: true })],
          needRelock ? { safetyFlagsPatch: { age_status: 'minor_14_18', minor_relocked: true } } : {});
        return done();
      }
      const text = textOf(input.text);
      // C2: permanent_topic_block · overwrite_core_declaration에서도 만 14세 미만 본인 단서가 있으면 영구 저장을 막고 under_14_pending 동결로 전환한다
      const ageSig = MOTIF_CORE.detectAgeSignal(text);
      if (ageSig?.signal === 'under_14_candidate') {
        persist(who, ctx, [mkEvent(ctx, 'under_14_pending', { source: 'confirm_voice_action' }, null)]);
        return done({ under_14_detected: true, confirmation_prompt: MOTIF_CORE.VOICE_TEXT.under14ConfirmPrompt });
      }
      // GD11: 자연어 기준 덮어쓰기('이제부터 자세히 풀어서 설명해 줘' 등)도 evaluateVoiceUtterance 판정으로 유효 확인 인정
      let intentValid = MOTIF_CORE.detectHighImpactVoiceIntent(text).intents.includes(input.intent);
      if (!intentValid && input.intent === 'overwrite_core_declaration') {
        const evaluated = MOTIF_CORE.evaluateVoiceUtterance({
          text,
          inputMode: 'text',
          state: ctx.state,
          ageStatus: effectiveAgeStatus(ctx.state, ageSig?.signal === 'minor_14_18'),
          trialTier: tier,
        });
        intentValid = evaluated.action === 'confirm_high_impact' && evaluated.pending_action?.kind === 'overwrite_core_declaration';
      }
      if (!intentValid) throw invalid();
      // GD5 · D4 · GD4 · C2: 미성년 안전 트랙(연령 미확정 fail-closed · 14~18세 · 재잠금 · 발화 미성년 단서) + 회사 칸 가족 사생활 차단 + 14~18세 재잠금 영구 반영
      const minorSafe = ctx.state.age_status !== 'adult'
        || ctx.state.minor_relocked === true
        || ageSig?.signal === 'minor_14_18'
        || ageSig?.signal === 'under_14_candidate';
      const needMinorRelock = ageSig?.signal === 'minor_14_18'
        && ctx.state.age_status !== 'minor_14_18'
        && ctx.state.age_status !== 'minor_under_14'
        && ctx.state.minor_relocked !== true;
      const minorRelockOpts = needMinorRelock ? { safetyFlagsPatch: { age_status: 'minor_14_18', minor_relocked: true } } : {};
      const minorRelockEv = needMinorRelock ? [mkEvent(ctx, 'minor_relocked', { reason: 'detected_minor_14_18_signal' }, null)] : [];
      // C9: 고위험 · 주의 모드(caution_mode) 발화는 confirm_voice_action을 통한 영구 주제 차단 · 선호 덮어쓰기 저장을 허용하지 않는다
      const confirmGate = MOTIF_CORE.runDeterministicGate({ text, channel: 'in_app', ageStatus: effectiveAgeStatus(ctx.state, needMinorRelock) });
      if (confirmGate.blocked_high_risk || confirmGate.caution_mode) {
        if (needMinorRelock) persist(who, ctx, minorRelockEv, minorRelockOpts);
        return done({ stored_event_ids: [], nothing_to_save: true, blocked_by_gate: confirmGate.blocked_high_risk ? 'blocked_high_risk' : 'caution_mode' });
      }
      if (input.intent === 'permanent_topic_block') {
        const topic = topicPathOf(text);
        if (!topic) throw fault(400, 'TOPIC_NOT_FOUND');
        const topicNorm = topic.normalize('NFKC');
        const textNorm = text.normalize('NFKC');
        // srv3 CC2: 카드번호 · 주민번호 · 비밀번호 · 비밀 토큰은 영구 차단 주제 경로로 평문 저장하지 않는다
        if (SECRET_OR_PII_RE.test(topicNorm) || SECRET_OR_PII_RE.test(textNorm)) {
          if (needMinorRelock) persist(who, ctx, minorRelockEv, minorRelockOpts);
          throw fault(400, 'SECRET_OR_PII_BLOCKED');
        }
        const isHealthRaw = MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(topicNorm) || MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(textNorm);
        const isFamilyRaw = MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(topicNorm) || MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(textNorm);
        // srv3 CC3: T1 건강 민감 오류 반환 전에도 14~18세 본인 단서 재잠금을 먼저 영구 기록한다
        if (tier !== 'T2' && isHealthRaw) {
          if (needMinorRelock) persist(who, ctx, minorRelockEv, minorRelockOpts);
          throw fault(400, 'SENSITIVE_RAW_BLOCKED_T1');
        }
        // GD5: 회사 칸에서도 가족 · 사생활 민감 원문은 영구 차단 주제 경로로 저장하지 않는다
        // srv9 GF3: T1 개인 칸에서도 가족 사생활 주제를 일반 취향으로 저장하지 않는다
        if ((tier !== 'T2' || minorSafe || compartment === 'company') && (isHealthRaw || isFamilyRaw)) {
          if (needMinorRelock) persist(who, ctx, minorRelockEv, minorRelockOpts);
          throw fault(400, minorSafe ? 'SENSITIVE_RAW_BLOCKED_MINOR' : (compartment === 'company' ? 'SENSITIVE_RAW_BLOCKED_COMPANY' : 'SENSITIVE_RAW_BLOCKED_T1'));
        }
        // GD3: T2에서 건강 원사실이 담긴 주제 차단은 sensitive_raw로 태깅해 T1 강등 시 100% 가린다
        persist(who, ctx, [...minorRelockEv, mkEvent(ctx, 'topic_blocked', { topic_path: topic, reason: 'user_voice_block' }, isHealthRaw || isFamilyRaw ? 'sensitive_raw' : 'daily_taste')], minorRelockOpts);
        return done({ blocked_topic: topic });
      }
      // CD1 · D3: overwrite_core_declaration도 현재 ctx.wipeEpoch를 정확히 전달 · 각인해 통째 삭제 이후 덮어쓰기가 GB2에 버려지지 않게 한다
      const decl = MOTIF_CORE.extractTurnMemoryDeclarations({
        text,
        compartmentId: compartment,
        ageStatus: effectiveAgeStatus(ctx.state, needMinorRelock),
        trialTier: tier,
        now: iso(),
        idGen: newId,
        subjectId: ctx.state.subject_id,
        wipeEpoch: ctx.wipeEpoch,
      });
      const events = decl.events
        .map(ev => ({ ...ev, subject_id: ctx.state.subject_id, compartment_id: compartment, wipe_epoch: ctx.wipeEpoch }))
        .map(ev => (MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(JSON.stringify(ev.payload ?? {}).normalize('NFKC')) ? { ...ev, sensitivity_tag: 'sensitive_raw' } : ev))
        .filter(ev => {
          if (tier !== 'T2' && ev.sensitivity_tag === 'sensitive_raw') return false;
          if (minorSafe) {
            const norm = JSON.stringify(ev.payload ?? {}).normalize('NFKC');
            if (ev.sensitivity_tag === 'sensitive_raw' || MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(norm)) return false;
          }
          return true;
        });
      const toPersist = [...minorRelockEv, ...events];
      if (!toPersist.length) return done({ stored_event_ids: [], nothing_to_save: true });
      const stored = persist(who, ctx, toPersist, minorRelockOpts);
      return done({ stored_event_ids: stored.appendedEventIds });
    }
    assertWritable(ctx, { allowPendingUnder14: LOCK_EXEMPT.has(type) });
    switch (type) {
      case 'select_category': {
        onlyKeys(input, ['type', 'compartment', 'categoryId', 'mode'], ['type', 'categoryId']);
        if (!MOTIF_CORE.allowedCategoriesForCompartment(compartment).includes(input.categoryId)) throw fault(400, 'CATEGORY_NOT_ALLOWED');
        if (input.mode !== undefined && !['A', 'B'].includes(input.mode)) throw invalid();
        const chosen = ctx.state.persona?.category_chosen === true;
        // srv3 GD3: 모드가 생략된 동일 카테고리 재선택은 다른 기기에서 이미 고른 뒤의 중복 클릭이므로 학습값을 초기화하지 않고 현재 상태를 반환한다
        if (chosen && input.mode === undefined && ctx.state.persona?.active_chat_category_id === input.categoryId) {
          return done({ unchanged: true });
        }
        persist(who, ctx, [chosen ? mkEvent(ctx, 'category_switched', { next_category_id: input.categoryId, mode: input.mode === 'B' ? 'B' : 'A' })
          : mkEvent(ctx, 'category_selected', { category_id: input.categoryId })]);
        return done();
      }
      case 'undo_receipt': {
        // A8 · CA10 · GA4 · srv5 D2 · srv6-r2 GA1: 기억 영수증 파기 시 개인→회사 연쇄 사본이 지워지므로 회사 칸 멱등 캐시도 함께 소거한다
        onlyKeys(input, ['type', 'compartment', 'event_ids'], ['type', 'event_ids']);
        const ids = safeIds(input.event_ids, L.idsMax);
        const res = persist(who, ctx, [], { deleteEventIds: ids });
        clearTurnIdempotency(who.subject, { compartment, cascadeCompany: compartment === 'personal' });
        return done({ removed_event_ids: res.removedEventIds });
      }
      case 'weekly_card': {
        onlyKeys(input, ['type', 'compartment', 'decision', 'wipe_epoch', 'confirm_seq', 'card_checkpoint_id'], ['type', 'decision', 'wipe_epoch', 'confirm_seq', 'card_checkpoint_id']);
        if (!['keep', 'rollback'].includes(input.decision) || !Number.isSafeInteger(input.wipe_epoch) || !Number.isSafeInteger(input.confirm_seq)
          || typeof input.card_checkpoint_id !== 'string' || !SAFE_ID.test(input.card_checkpoint_id)) throw invalid();
        // srv3 GD4: 현재 주간 카드가 실제로 살아 있고 요청의 CAS 3토큰과 일치할 때만 확정·되돌리기를 허용한다
        const activeCard = weeklyCardOf(ctx.state);
        if (!activeCard || activeCard.wipe_epoch !== input.wipe_epoch || activeCard.confirm_seq !== input.confirm_seq || activeCard.card_checkpoint_id !== input.card_checkpoint_id) {
          throw fault(409, 'CAS_MISMATCH', { retryable: true });
        }
        const fn = input.decision === 'keep' ? MOTIF_CORE.confirmWeeklyCard : MOTIF_CORE.rollbackWeeklyCard;
        const cas = { subjectId: ctx.state.subject_id, compartmentId: compartment, wipeEpoch: input.wipe_epoch, confirmSeq: input.confirm_seq, cardCheckpointId: input.card_checkpoint_id, now: iso() };
        const test = fn(ctx.state.persona, cas);
        if (!test.ok) throw fault(409, test.code || 'CAS_MISMATCH', { retryable: true });
        persist(who, ctx, [mkEvent(ctx, input.decision === 'keep' ? 'weekly_confirmed' : 'weekly_rolled_back', { subject_id: ctx.state.subject_id, compartment_id: compartment,
          wipe_epoch: input.wipe_epoch, confirm_seq: input.confirm_seq, card_checkpoint_id: input.card_checkpoint_id })]);
        return done({ decision: input.decision });
      }
      case 'set_honorific': {
        onlyKeys(input, ['type', 'compartment', 'mode', 'explicit_user_request'], ['type', 'mode']);
        if (!['polite', 'casual'].includes(input.mode)) throw invalid();
        const explicit = optBool(input.explicit_user_request);
        if (input.mode === 'casual' && !explicit) throw fault(400, 'EXPLICIT_REQUEST_REQUIRED');
        persist(who, ctx, [mkEvent(ctx, 'honorific_set', { mode: input.mode, explicit_user_request: explicit })]);
        return done();
      }
      case 'confirm_adult': {
        onlyKeys(input, ['type', 'compartment', 'sensitive_derived_consent'], ['type']);
        if (input.sensitive_derived_consent !== undefined && typeof input.sensitive_derived_consent !== 'boolean') throw invalid();
        if (ctx.state.minor_relocked || (AGE_RANK[ctx.state.age_status] ?? 0) >= AGE_RANK.minor_14_18) throw fault(403, 'ADULT_VERIFICATION_REQUIRED');
        // srv3 GD6 · srv4 CD5: 개인 칸에서 관계·가치관 기억 동의(true/false)를 명시적으로 보내면 철회(false)까지 그대로 기록한다
        const hasDerivedFlag = compartment === 'personal' && typeof input.sensitive_derived_consent === 'boolean';
        const consentPayload = { age_status: 'adult', ...(hasDerivedFlag ? { sensitive_derived_consent: input.sensitive_derived_consent } : {}) };
        persist(who, ctx, [mkEvent(ctx, 'consent_updated', consentPayload)], { safetyFlagsPatch: { age_status: 'adult' } });
        return done();
      }
      case 'confirm_under_14': {
        onlyKeys(input, ['type', 'compartment'], ['type']);
        if (!ctx.state.pending_under_14_confirm) throw fault(409, 'NO_PENDING_CONFIRM');
        persist(who, ctx, [mkEvent(ctx, 'under_14_confirmed', { purge: false }, null)],
          { safetyFlagsPatch: { age_status: 'minor_under_14', storage_frozen_under_14: true, access_quarantined: true } });
        clearTurnIdempotency(who.subject);
        return done();
      }
      case 'dismiss_under_14': {
        onlyKeys(input, ['type', 'compartment'], ['type']);
        if (!ctx.state.pending_under_14_confirm) throw fault(409, 'NO_PENDING_CONFIRM');
        persist(who, ctx, [mkEvent(ctx, 'under_14_dismissed', {}, null)]);
        return done();
      }
      case 'update_edu_profile': {
        onlyKeys(input, ['type', 'compartment', 'profile', 'expectedWipeEpoch', 'eduStateToken'], ['type', 'profile']);
        assertEduStateFresh(ctx, input, who);
        const patch = input.profile;
        if (!isObject(patch)) throw invalid();
        onlyKeys(patch, ['tutorId', 'topikLevel', 'nativeLang', 'nativeAssistAvailable']);
        if (patch.tutorId !== undefined && patch.tutorId !== null && !MOTIF_CORE.EDU_SUPPORTED_TUTORS.includes(patch.tutorId)) throw invalid();
        if (patch.topikLevel !== undefined && (!Number.isSafeInteger(patch.topikLevel) || patch.topikLevel < 0 || patch.topikLevel > 6)) throw invalid();
        if (patch.nativeLang !== undefined && (typeof patch.nativeLang !== 'string' || !NATIVE_LANG_RE.test(patch.nativeLang))) throw invalid();
        if (patch.nativeAssistAvailable !== undefined && typeof patch.nativeAssistAvailable !== 'boolean') throw invalid();
        const current = eduProfileOf(readEdu(who, ctx));
        bridge.writeEduDoc(who.subject, compartment, { ...current, ...patch }, {
          profilePatch: patch,
          expectedWipeEpoch: ctx.wipeEpoch,
          expectedPersonalWipeEpoch: ctx.st.personalWipeEpoch ?? 0,
          expectedEduPurgeEpoch: ctx.st.eduPurgeEpoch ?? 0,
        });
        return done({ vessel: 'education' });
      }
      case 'record_edu_progress': {
        onlyKeys(input, ['type', 'compartment', 'nodeId', 'result', 'expectedWipeEpoch', 'eduStateToken'], ['type', 'nodeId', 'result']);
        assertEduStateFresh(ctx, input, who);
        if (!['mastered', 'weak', 'clear'].includes(input.result) || !MOTIF_CORE.DEFAULT_STRATA_TOPIK_SEED.nodes.some(n => n.id === input.nodeId)) throw invalid();
        const current = eduProfileOf(readEdu(who, ctx));
        const without = list => list.filter(id => id !== input.nodeId);
        const mastered = without(current.masteredNodeIds), weak = without(current.weakNodeIds);
        if (input.result === 'mastered') mastered.push(input.nodeId);
        if (input.result === 'weak') weak.push(input.nodeId);
        bridge.writeEduDoc(who.subject, compartment, { ...current, masteredNodeIds: mastered.slice(-L.eduNodeIdsMax), weakNodeIds: weak.slice(-L.eduNodeIdsMax) }, {
          progressPatch: { nodeId: input.nodeId, result: input.result, maxIds: L.eduNodeIdsMax },
          expectedWipeEpoch: ctx.wipeEpoch,
          expectedPersonalWipeEpoch: ctx.st.personalWipeEpoch ?? 0,
          expectedEduPurgeEpoch: ctx.st.eduPurgeEpoch ?? 0,
        });
        return done({ vessel: 'education' });
      }
      case 'update_settings': {
        onlyKeys(input, ['type', 'compartment', 'settings', 'expectedWipeEpoch', 'eduStateToken'], ['type', 'settings']);
        assertEduStateFresh(ctx, input, who);
        const s = input.settings;
        if (!isObject(s)) throw invalid();
        onlyKeys(s, ['largeText', 'theme', 'autoModel']);
        if (s.largeText !== undefined && typeof s.largeText !== 'boolean') throw invalid();
        if (s.autoModel !== undefined && typeof s.autoModel !== 'boolean') throw invalid();
        if (s.theme !== undefined && !['dark', 'light'].includes(s.theme)) throw invalid();
        const current = eduProfileOf(readEdu(who, ctx));
        bridge.writeEduDoc(who.subject, compartment, { ...current, settings: { ...current.settings, ...s } }, {
          expectedWipeEpoch: ctx.wipeEpoch,
          expectedPersonalWipeEpoch: ctx.st.personalWipeEpoch ?? 0,
          expectedEduPurgeEpoch: ctx.st.eduPurgeEpoch ?? 0,
          settingsPatchOnly: true,
        });
        return done();
      }
      default:
        throw invalid();
    }
  }

  // ── POST /catalyst ──
  async function catalyst(req, who, input) {
    onlyKeys(input, ['action', 'compartment', 'proposal_id', 'branch_id', 'draft_id', 'edited_text', 'reason'], ['action']);
    if (!['refresh', 'accept', 'edit', 'mark_used', 'dismiss'].includes(input.action)) throw invalid();
    const compartment = compartmentOf(input.compartment);
    const ctx = context(who, compartment);
    if (ctx.e2e) throw fault(409, 'E2E_SEALED_LOCAL_ONLY');
    const state = ctx.state;
    const done = (extra = {}) => {
      const fresh = context(who, compartment);
      // CD2 · D1 · GD3: 만 14세 미만 동결 · 접근 격리 상태에서는 /catalyst 응답에서도 기존 촉매 제안 · 초안 본문을 절대 내려보내지 않는다(CC8)
      const quarantined = fresh.state.storage_frozen_under_14 === true || fresh.state.access_quarantined === true;
      return { ok: true, compartment, action: input.action, catalyst: fresh.e2e || quarantined ? null : catalystSnapshot(fresh.state), ...extra };
    };
    if (input.action === 'refresh') {
      onlyKeys(input, ['action', 'compartment'], ['action']);
      if (lockReason(state) || MOTIF_CORE.isCatalystGuarded(state)) return { ...done(), blocked_reason: 'guarded', notice: MOTIF_CORE.CATALYST_TEXT.catalystGuarded };
      const gen = MOTIF_CORE.generateCatalystProposals({ state, now: iso(), maxCount: 2, idGen: newId });
      if (!gen.proposals.length) return { ...done(), blocked_reason: gen.blocked_reason, weekly_cap_reached: gen.weekly_cap_reached };
      const events = gen.proposals.map(p => mkEvent(ctx, 'catalyst_proposed', { proposal_id: p.proposal_id, template_id: p.template_id, intent_enum: p.intent_enum, title: p.title,
        reason_line: p.reason_line, source_event_ids: p.source_event_ids, branches: p.branches, estimated_time_min: p.estimated_time_min,
        estimated_cost_note: p.estimated_cost_note, done_criteria: p.done_criteria }));
      persist(who, ctx, events);
      return done({ blocked_reason: null, new_proposal_ids: gen.proposals.map(p => p.proposal_id) });
    }
    assertWritable(ctx);
    if (typeof input.proposal_id !== 'string' || !SAFE_ID.test(input.proposal_id)) throw invalid();
    const proposal = state.catalyst.proposals.find(p => p.proposal_id === input.proposal_id);
    if (!proposal) throw fault(404, 'PROPOSAL_NOT_FOUND');
    const assertDraftSensitivityAllowed = rawText => {
      const norm = String(rawText || '').normalize('NFKC');
      const gateRes = MOTIF_CORE.runDeterministicGate({ text: norm, channel: 'in_app', ageStatus: effectiveAgeStatus(state) });
      const isHealthRaw = MOTIF_CORE.HEALTH_SENSITIVE_RAW_RE.test(norm) || gateRes.sensitivity_tag === 'sensitive_raw';
      const isFamilyRaw = MOTIF_CORE.FAMILY_PRIVATE_SENSITIVE_RE.test(norm);
      const minorSafe = state.age_status !== 'adult' || state.minor_relocked === true;
      if (tier !== 'T2' && (isHealthRaw || isFamilyRaw)) throw fault(400, 'SENSITIVE_RAW_BLOCKED_T1');
      if (minorSafe && (isHealthRaw || isFamilyRaw)) throw fault(400, 'SENSITIVE_RAW_BLOCKED_MINOR');
      if (compartment === 'company' && (isHealthRaw || isFamilyRaw)) throw fault(400, 'SENSITIVE_RAW_BLOCKED_COMPANY');
      return { isHealthRaw, isFamilyRaw };
    };
    if (input.action === 'accept') {
      onlyKeys(input, ['action', 'compartment', 'proposal_id', 'branch_id'], ['action', 'proposal_id', 'branch_id']);
      if (typeof input.branch_id !== 'string' || !SAFE_ID.test(input.branch_id)) throw invalid();
      if (proposal.status === 'dismissed' || proposal.status === 'used') throw fault(409, 'PROPOSAL_CLOSED');
      if (!proposal.branches.some(b => b.branch_id === input.branch_id)) throw fault(404, 'BRANCH_NOT_FOUND');
      // GA18: 나중에 추가된 금지선 · 차단 주제에 걸리는 제안은 수락 · 초안 생성 차단
      if (MOTIF_CORE.isProposalBlockedByForbid(proposal, state)) throw fault(409, 'FORBIDDEN_TOPIC_BLOCKED');
      // GD12 · GD9 · D8 · srv3 CD2 · srv7 Carbon E5: 이미 (proposal_id, branch_id)의 활성 초안이 있으면 금지선 · T1 건강 · 미성년/회사 민감 원문 재검증 뒤 정본 초안을 멱등 반환한다
      const existingDraft = state.catalyst.active_drafts.find(d => d.proposal_id === proposal.proposal_id && d.branch_id === input.branch_id);
      if (existingDraft) {
        if (MOTIF_CORE.isTextBlockedByForbid(existingDraft.text, state) || MOTIF_CORE.isTextBlockedByForbid(existingDraft.title, state)) {
          throw fault(409, 'FORBIDDEN_TOPIC_BLOCKED');
        }
        assertDraftSensitivityAllowed(existingDraft.text);
        return done({
          reused: true,
          draft: { draft_id: existingDraft.draft_id, title: existingDraft.title, body_text: existingDraft.text, applied_rules: [], human_action_notice: MOTIF_CORE.CATALYST_TEXT.catalystHumanNotice },
        });
      }
      const accepted = mkEvent(ctx, 'catalyst_accepted', { proposal_id: proposal.proposal_id, template_id: proposal.template_id, branch_id: input.branch_id });
      const draft = MOTIF_CORE.buildPrebuiltDraft({ proposal, branchId: input.branch_id, state, now: iso(), idGen: newId });
      // CA12 · GA13: 수락과 초안 생성을 따로 남긴다(초안이 실패해도 수락은 계측된다)
      const events = [accepted];
      if (draft.ok) events.push(mkEvent(ctx, 'catalyst_draft_generated', { proposal_id: proposal.proposal_id, branch_id: draft.branch_id, draft_id: draft.draft_id,
        draft_title: draft.title, draft_text: draft.body_text }));
      persist(who, ctx, events);
      return done(draft.ok ? { draft: { draft_id: draft.draft_id, title: draft.title, body_text: draft.body_text, applied_rules: draft.applied_rules, human_action_notice: draft.human_action_notice } }
        : { draft: null, draft_error: draft.code });
    }
    if (input.action === 'dismiss') {
      onlyKeys(input, ['action', 'compartment', 'proposal_id', 'reason'], ['action', 'proposal_id']);
      if (input.reason !== undefined && !['not_now', 'not_relevant', 'other'].includes(input.reason)) throw invalid();
      if (proposal.status === 'dismissed' || proposal.status === 'used') throw fault(409, 'PROPOSAL_CLOSED');
      persist(who, ctx, [mkEvent(ctx, 'catalyst_dismissed', { proposal_id: proposal.proposal_id, template_id: proposal.template_id, reason: input.reason || 'not_now' })]);
      return done();
    }
    if (typeof input.draft_id !== 'string' || !SAFE_ID.test(input.draft_id)) throw invalid();
    // D8: 기각된 제안의 초안은 수정 · 사용 불가
    if (proposal.status === 'dismissed') throw fault(404, 'PROPOSAL_NOT_FOUND');
    // GA3: 다기기 오프라인 병합으로 합쳐진 별칭 draft_id도 정본 초안으로 안전하게 찾는다
    const draft = state.catalyst.active_drafts.find(d => d.proposal_id === proposal.proposal_id
      && (d.draft_id === input.draft_id || (Array.isArray(d.alias_draft_ids) && d.alias_draft_ids.includes(input.draft_id))));
    if (!draft) throw fault(404, 'DRAFT_NOT_FOUND');
    if (input.action === 'edit') {
      onlyKeys(input, ['action', 'compartment', 'proposal_id', 'draft_id', 'edited_text'], ['action', 'proposal_id', 'draft_id', 'edited_text']);
      if (typeof input.edited_text !== 'string') throw invalid();
      // D8: 이미 사용 완료된 초안/제안은 더 이상 수정할 수 없다
      if (proposal.status === 'used' || draft.used) throw fault(409, 'DRAFT_ALREADY_USED');
      const checked = MOTIF_CORE.validateCatalystDraftEdit({ editedText: input.edited_text, trialTier: tier, ageStatus: state.age_status || 'unknown', compartmentId: compartment, minor_relocked: state.minor_relocked === true });
      if (!checked.ok) throw fault(checked.code === 'DRAFT_TOO_LONG' ? 413 : 400, checked.code);
      // GE6 · GC10: 이미 차단된 주제 · 금지선이 제안 · 초안 제목 · 수정 본문에 걸려 있으면 저장하지 않고 즉시 거절해 편집기가 화면에서 사라지는 교착을 막는다
      if (MOTIF_CORE.isProposalBlockedByForbid(proposal, state)
        || MOTIF_CORE.isTextBlockedByForbid(draft.title, state)
        || MOTIF_CORE.isTextBlockedByForbid(checked.text, state)) throw fault(409, 'FORBIDDEN_TOPIC_BLOCKED');
      // GC9 · C6 · srv7 Carbon E5: 미성년 안전 트랙 및 회사 칸에서는 건강 원사실 · 가족 사생활 원문 초안 수정을 저장하지 않는다
      const { isHealthRaw, isFamilyRaw } = assertDraftSensitivityAllowed(checked.text);
      // GE8: 현재 초안 본문과 한 글자도 다르지 않은 저장 클릭은 중복 수정 사건과 L4 강점 점수를 부풀리지 않는다
      if (checked.text === draft.text) return done({ edit_ratio: 0, unchanged: true });
      const metrics = MOTIF_CORE.computeDraftEditMetrics(draft.original_text, checked.text);
      // GD3 · srv11 A1: T2 건강 원사실 · 가족 사생활 원문이 들어간 초안 수정은 sensitive_raw로 태깅해 T1 강등 시 응답에서 100% 가린다
      const editTag = isHealthRaw || isFamilyRaw ? 'sensitive_raw' : 'daily_taste';
      persist(who, ctx, [mkEvent(ctx, 'catalyst_draft_edited', { proposal_id: proposal.proposal_id, draft_id: draft.draft_id, edited_text: checked.text,
        edit_distance: metrics.edit_distance, edit_ratio: metrics.edit_ratio }, editTag)]);
      return done({ edit_ratio: metrics.edit_ratio });
    }
    onlyKeys(input, ['action', 'compartment', 'proposal_id', 'draft_id'], ['action', 'proposal_id', 'draft_id']);
    if (proposal.status === 'used' || draft.used) throw fault(409, 'DRAFT_ALREADY_USED');
    if (MOTIF_CORE.isProposalBlockedByForbid(proposal, state) || MOTIF_CORE.isTextBlockedByForbid(draft.text, state) || MOTIF_CORE.isTextBlockedByForbid(draft.title, state)) {
      throw fault(409, 'FORBIDDEN_TOPIC_BLOCKED');
    }
    assertDraftSensitivityAllowed(draft.text);
    persist(who, ctx, [mkEvent(ctx, 'catalyst_used', { proposal_id: proposal.proposal_id, draft_id: draft.draft_id, human_confirmed: true })]);
    return done({ notice: MOTIF_CORE.CATALYST_TEXT.catalystUsedDone });
  }

  // ── POST /wipe (request | cancel | finalize, 30초 유예) ──
  async function wipeRoute(req, who, input) {
    onlyKeys(input, ['action', 'compartment', 'wipe_id', 'cascade_company'], ['action']);
    const compartment = compartmentOf(input.compartment);
    if (!['request', 'cancel', 'finalize'].includes(input.action)) throw invalid();
    if (input.wipe_id !== undefined && (typeof input.wipe_id !== 'string' || !UUID.test(input.wipe_id))) throw invalid();
    if (input.action !== 'request' && input.wipe_id === undefined) throw invalid();
    const cascadeCompany = optBool(input.cascade_company);
    if (cascadeCompany && compartment !== 'personal') throw invalid();
    if (input.action === 'request') {
      const res = bridge.requestWipe(who.subject, { compartmentId: compartment, wipeId: input.wipe_id || randomUUID(), cascadeCompany, graceMs: grace });
      clearTurnIdempotency(who.subject, { compartment, cascadeCompany: compartment === 'personal' && cascadeCompany, pendingWipe: true });
      return { ok: true, compartment, action: 'request', pending_wipe: publicPending(res.pendingWipe), notice: MOTIF_CORE.VOICE_TEXT.wipeGraceNotice, idempotent: res.idempotent === true };
    }
    if (input.action === 'cancel') {
      const res = bridge.cancelWipe(who.subject, { compartmentId: compartment, wipeId: input.wipe_id });
      // srv3 GD2: 멱등 취소 응답에서도 다른 진행 중인 유예(B)가 있으면 현재 pending_wipe를 그대로 돌려준다
      return { ok: true, compartment, action: 'cancel', pending_wipe: publicPending(res.pendingWipe), cancelled: true, idempotent: res.idempotent === true };
    }
    // GE2 · GE4 · srv3 GD1 · srv5 GD3 · srv6 E1/GE2/GE3: 실제 파기된 칸·이전 세대(< wipedEpoch)만 무효화하고 현재 pending_wipe를 그대로 반환한다
    const finalizeArgs = { compartmentId: compartment, wipeId: input.wipe_id };
    if (input.cascade_company !== undefined) finalizeArgs.cascadeCompany = cascadeCompany;
    const res = bridge.finalizeWipe(who.subject, finalizeArgs);
    const finalizedEpoch = res.wipeEpoch ?? res.row?.wipeEpoch ?? null;
    if (res.wiped !== false && res.superseded !== true) {
      clearTurnIdempotency(who.subject, {
        compartment,
        cascadeCompany: compartment === 'personal' && (res.cascadeCompany === true || cascadeCompany),
        wiped: true,
        wipedEpoch: finalizedEpoch,
      });
    }
    return { ok: true, compartment, action: 'finalize', pending_wipe: publicPending(res.pendingWipe ?? res.row?.pendingWipe ?? null), wiped: res.wiped !== false, wipe_id: res.wipeId || input.wipe_id.toLowerCase(), wipe_epoch: finalizedEpoch, current_wipe_epoch: res.row?.wipeEpoch ?? null, status: res.row?.status ?? null, idempotent: res.idempotent === true, ...(res.superseded ? { superseded: true } : {}) };
  }

  return { action, catalyst, wipeRoute };
}
