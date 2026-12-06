// 가치 경영 체험(workday/sim)의 직종 시나리오 규격과 검사.
// 장면표(job.json)와 같은 금지 낱말 목록을 쓰려고 job-schema.mjs의 FORBIDDEN_RECORD_WORDS를 그대로 가져온다.
// validateSimJob()은 찾은 문제를 모두 한국어로 돌려준다: { ok, errors }. 브라우저와 서버가 같은 파일을 쓴다.
import { FORBIDDEN_RECORD_WORDS } from '../engine/job-schema.mjs';

export { FORBIDDEN_RECORD_WORDS };
export const SIM_SCHEMA_VERSION = 1;
export const HINT_LANGUAGES = Object.freeze(['en', 'mn', 'vi']);
export const METRIC_COLOR_KEYS = Object.freeze(['customer', 'trust', 'energy']);
export const STANCES = Object.freeze(['value', 'shortcut', 'overreach']);
export const LIGHTINGS = Object.freeze(['morning', 'rush', 'night', 'peak']);
export const MIRROR_RULES = Object.freeze(['balanced', 'value-guardian', 'speed-pragmatist', 'empathy-overreach']);
export const RECOVERY_RULE = Object.freeze({ triggerBelow: 25, maxPerAct: 1, maxPerRun: 2, minLift: 18 });
export const ACT_COUNT = 4;

/**
 * 공개 글에 나오면 안 되는 특정 고용주 상호. tools/path일터현장/schema.mjs의 목록과 같다(시험이 둘을 맞대 본다).
 * 브라우저가 tools/ 아래를 읽을 수 없어서 여기 한 벌을 둔다.
 */
export const BLOCKED_ENTITY_PATTERNS = Object.freeze([
  { label: '법인 표기', re: /\(주\)|㈜|주식회사|유한회사/ },
  { label: '국내 호텔 브랜드', re: /롯데\s*호텔|시그니엘|신라\s*(호텔|스테이)|호텔\s*신라|조선\s*(호텔|팰리스)|그랜드\s*조선|웨스틴\s*조선|워커힐|파라다이스|엘시티|켄싱턴|글래드\s*호텔|앰배서더|플라자\s*호텔|반얀트리|라한\s*호텔|한화\s*리조트|소노\s*(호텔|캄|벨)|호텔\s*스카이파크|베니키아|토요코인/ },
  { label: '글로벌 호텔 브랜드', re: /하얏트|Hyatt|힐튼|Hilton|메리어트|Marriott|인터컨티넨탈|InterContinental|쉐라톤|Sheraton|노보텔|Novotel|(?:^|[^가-힣])이비스|\bibis\b|포시즌스|Four\s*Seasons|리츠\s*칼튼|\bRitz\b|(?:^|[^가-힣])라마다|\bRamada\b|콘래드|\bConrad\b|페어몬트|Fairmont|소피텔|Sofitel|머큐어|Mercure|\bIHG\b|아코르|\bAccor\b|코트야드|\bCourtyard\b/i },
  { label: '국내 대기업 상호', re: /삼성|현대\s*(자동차|모비스|글로비스|백화점|그룹|건설|중공업|상선|제철)|\bLG\s*(전자|화학|에너지|유플러스)|\bSK\s*(하이닉스|텔레콤|이노베이션|네트웍스|그룹)|롯데|신세계|한화|포스코|POSCO|\bCJ\b|CJ\s*대한통운|\bGS\s*(칼텍스|리테일|건설)|두산|효성|코오롱|대한항공|아시아나|한진|\bHMM\b|판토스|현대글로비스/i },
  { label: '소프트웨어 공급사 상호', re: /산하정보기술|오라클\s*코리아/ },
]);

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** 이메일 주소. sim-engine.mjs의 cleanSelfText()가 stripContacts()로 같은 정규식을 쓴다. */
export const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const EMAIL = EMAIL_PATTERN;
/**
 * 전화번호. 구형 Safari(iOS 16.3 이하)는 후방 탐색 문법을 읽지 못해 모듈 전체가 멈추므로 쓰지 않는다.
 * 대신 번호 바로 앞 한 글자를 첫 캡처 묶음으로 잡고(글 맨 앞이거나 숫자, +, 하이픈이 아닌 글자), 지울 때는 그 글자를 되돌려 놓는다.
 * 구분자는 하이픈, 점, 빈칸을 섞어 세 글자까지 받는다(010 - 1234 - 5678).
 *   국제: +82 10-1234-5678, (+82) 10-1234-5678, +82 (0)10 1234 5678, +976 9911 2233
 *   국내와 베트남: 010-1234-5678, (02) 123-4567, 0912 345 678, 0912.345.678
 *   몽골 휴대폰 8자리: 9911 2233, 9911-2233, 99112233
 *   한국 대표번호: 1588-1234처럼 실제로 쓰는 국번만
 * 몽골 휴대폰과 대표번호 꼴은 뒤에 금액이나 수량 단위가 붙으면 번호로 보지 않는다.
 * 날짜(2026-12-06), 연도(1998-2003), 금액(월 1800-2000 달러), 수량(1,200 CTNS)은 통과한다.
 */
export const PHONE_PATTERN = /(^|[^\d+])(?:\(?\+\d{1,3}\)?[-.\s]{0,3}(?:\(0\)[-.\s]{0,3})?\(?\d{1,4}\)?[-.\s]{0,3}\d{3,4}(?:[-.\s]{0,3}\d{3,4})?(?!(?:\d|-\d))|(?:82|84|976)[-.\s]{1,3}(?:\(0\)[-.\s]{0,3})?(?:\(?\d{1,4}\)?[-.\s]{1,3}\d{3,4}[-.\s]{1,3}\d{3,4}|\d{4}[-.\s]{1,3}\d{4}|\d{8,10})(?!(?:\d|-\d))|\(?0\d{1,3}\)?[-.\s]{0,3}\d{3,4}[-.\s]{0,3}\d{3,4}(?!(?:\d|-\d))|[789]\d{3}[-.\s]{0,3}\d{4}(?!(?:\d|-\d))(?!\s*(?:(?:달러|원|만|천|억|명|개|건|년|박스)(?![가-힣])|(?:CTNS|USD|KRW|MNT|VND)(?![A-Za-z])|[%$]))|1(?:5(?:44|66|77|88|99)|6(?:00|44|6[0168]|70|88)|8(?:00|33|55|77|99))[-.\s]{0,3}\d{4}(?!(?:\d|-\d))(?!\s*(?:(?:달러|원|만|천|억|명|개|건|년|박스)(?![가-힣])|(?:CTNS|USD|KRW|MNT|VND)(?![A-Za-z])|[%$])))/;
const PHONE = PHONE_PATTERN;
const PHONE_ALL = new RegExp(PHONE_PATTERN.source, 'g');
const EMAIL_ALL = new RegExp(EMAIL_PATTERN.source, 'gi');

/** 글에서 이메일과 전화번호를 지운다. 번호 앞 글자는 남긴다. */
export const stripContacts = (value) => String(value ?? '').replace(EMAIL_ALL, '').replace(PHONE_ALL, '$1');

const text = (value) => typeof value === 'string' && value.trim().length > 0;
const plain = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const list = (value) => (Array.isArray(value) ? value : []);

/** 금지 낱말을 품어도 쓸 수 있는 공식 제도명. 이 목록과 정확히 같은 낱말만 예외로 둔다. */
export const OFFICIAL_ALLOWED_TERMS = Object.freeze(['고용추천', '호텔업 등급결정 요령']);

/** 금지 낱말을 품은 공식 제도명 전체만 예외로 둔다. 금지 낱말보다 길기만 한 임의의 말은 받지 않는다. */
export const wholeTerm = (term) => text(term) && OFFICIAL_ALLOWED_TERMS.includes(term.trim()) && FORBIDDEN_RECORD_WORDS.some((word) => term.includes(word));

/** 낱말 끝 글자에 받침이 있으면 앞 조사, 없으면 뒤 조사를 고른다. 한글이 아닌 끝 글자는 받침 없음으로 본다. */
export function particle(word, withFinal, withoutFinal) {
  const code = String(word ?? '').trim().slice(-1).charCodeAt(0) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0 ? withFinal : withoutFinal;
}
export const josa = (word, withFinal, withoutFinal) => `${word}${particle(word, withFinal, withoutFinal)}`;

/** 글 하나에서 금지 낱말, 이메일, 전화번호, 특정 상호를 찾는다. 화면 고정 문구와 기록지 줄 검사에도 쓴다. */
export function textProblems(value, allowedTerms = []) {
  const problems = [];
  if (typeof value !== 'string') return problems;
  const allowed = list(allowedTerms).filter(wholeTerm);
  const bare = allowed.reduce((rest, term) => rest.split(term).join(' '), value);
  for (const word of FORBIDDEN_RECORD_WORDS) if (bare.includes(word)) problems.push(`「${word}」${particle(word, '을', '를')} 쓰지 않아요`);
  if (EMAIL.test(value)) problems.push('이메일 주소가 들어 있어요');
  if (PHONE.test(value)) problems.push('전화번호로 보이는 숫자가 들어 있어요');
  for (const { label, re } of BLOCKED_ENTITY_PATTERNS) if (re.test(value)) problems.push(`특정 회사 이름(${label})이 들어 있어요`);
  return problems;
}

/** 학생이나 고용주가 읽을 수 있는 모든 글과 그 자리. allowedTerms 칸만 뺀다. */
export function simTexts(data) {
  const out = [];
  const walk = (value, where) => {
    if (typeof value === 'string') out.push({ where, value });
    else if (Array.isArray(value)) value.forEach((item, index) => walk(item, `${where}[${index}]`));
    else if (plain(value)) for (const [key, item] of Object.entries(value)) if (key !== 'allowedTerms') walk(item, where ? `${where}.${key}` : key);
  };
  walk(data, '');
  return out;
}

export function validateSimJob(data) {
  const errors = [];
  const fail = (where, message) => errors.push(`${where}: ${message}`);
  if (!plain(data)) return { ok: false, errors: ['sim: 시나리오가 객체가 아니에요.'] };
  try { check(data, fail); }
  catch { errors.push('sim: 꼴이 맞지 않아 끝까지 읽지 못했어요. 위 항목부터 고쳐 주세요.'); }
  return { ok: errors.length === 0, errors };
}

function hints(value, where, fail) {
  if (!plain(value)) { fail(where, `en, mn, vi 도움말 묶음이 필요해요.`); return; }
  for (const code of HINT_LANGUAGES) if (!text(value[code])) fail(`${where}.${code}`, '도움말이 비었어요.');
}

function delta(value, where, fail, metricIds, extra = []) {
  if (!plain(value)) { fail(where, '지표 변화(delta) 객체가 필요해요.'); return; }
  for (const [key, amount] of Object.entries(value)) {
    if (!metricIds.includes(key) && !extra.includes(key)) fail(where, `모르는 지표 「${key}」예요.`);
    if (!Number.isInteger(amount) || amount < -100 || amount > 100) fail(where, `「${key}」 변화는 -100부터 100까지의 정수예요.`);
  }
}

function check(data, fail) {
  if (data.schemaVersion !== SIM_SCHEMA_VERSION) fail('schemaVersion', `${SIM_SCHEMA_VERSION}이어야 해요.`);
  if (!ID.test(data.jobId || '')) fail('jobId', '소문자, 숫자, 하이픈으로 적은 직종 id가 필요해요.');
  for (const key of ['title', 'role']) if (!text(data[key])) fail(key, '빈 글이에요.');
  if (!Number.isInteger(data.minutes) || data.minutes < 1 || data.minutes > 15) fail('minutes', '1부터 15까지의 정수(분)예요.');
  if (!DATE.test(data.updatedAt || '')) fail('updatedAt', 'YYYY-MM-DD 꼴의 날짜가 필요해요.');

  const vp = data.valueProposition;
  if (!plain(vp)) fail('valueProposition', '가치 선언 묶음이 없어요.');
  else {
    for (const key of ['headline', 'customerGets', 'myGrowth', 'myAttitude', 'moneyWarning']) if (!text(vp[key])) fail(`valueProposition.${key}`, '빈 글이에요.');
    hints(vp.hints, 'valueProposition.hints', fail);
  }

  const metrics = data.metrics;
  if (!Array.isArray(metrics) || metrics.length !== 3) fail('metrics', '지표는 정확히 3개예요.');
  const metricIds = [];
  list(metrics).forEach((metric, index) => {
    const where = `metrics[${index}]`;
    if (!plain(metric)) { fail(where, '객체여야 해요.'); return; }
    if (!ID.test(metric.id || '')) fail(where, 'id는 소문자, 숫자, 하이픈으로 적어요.');
    else if (metricIds.includes(metric.id)) fail(where, `id 「${metric.id}」가 겹쳐요.`);
    else metricIds.push(metric.id);
    for (const key of ['label', 'role']) if (!text(metric[key])) fail(`${where}.${key}`, '빈 글이에요.');
    if (!METRIC_COLOR_KEYS.includes(metric.colorKey)) fail(`${where}.colorKey`, `${METRIC_COLOR_KEYS.join(', ')} 가운데 하나예요.`);
    if (!Number.isInteger(metric.start) || metric.start < 0 || metric.start > 100) fail(`${where}.start`, '0부터 100까지의 정수예요.');
    hints(metric.hints, `${where}.hints`, fail);
  });
  const colors = list(metrics).map((metric) => metric?.colorKey);
  for (const key of METRIC_COLOR_KEYS) if (colors.filter((color) => color === key).length !== 1) fail('metrics', `colorKey 「${key}」는 정확히 한 번 나와야 해요.`);

  const tower = data.careerTower;
  if (!Array.isArray(tower) || tower.length !== ACT_COUNT) fail('careerTower', `성장 타워는 정확히 ${ACT_COUNT}층이에요.`);
  list(tower).forEach((floor, index) => {
    const where = `careerTower[${index}]`;
    if (!plain(floor)) { fail(where, '객체여야 해요.'); return; }
    if (floor.floor !== index + 1) fail(`${where}.floor`, `${index + 1}이어야 해요.`);
    for (const key of ['title', 'years', 'payNote', 'paySourceNote', 'authority', 'deskUpgrade', 'coreSkill']) if (!text(floor[key])) fail(`${where}.${key}`, '빈 글이에요.');
    if (floor.isPeak !== (index === ACT_COUNT - 1)) fail(`${where}.isPeak`, index === ACT_COUNT - 1 ? '4층은 고점(isPeak: true)이에요.' : '고점은 4층 하나뿐이에요.');
    if (floor.peakExtension !== undefined && !text(floor.peakExtension)) fail(`${where}.peakExtension`, '빈 글이에요.');
    hints(floor.hints, `${where}.hints`, fail);
  });

  const acts = data.acts;
  if (!Array.isArray(acts) || acts.length !== ACT_COUNT) fail('acts', `막은 정확히 ${ACT_COUNT}개예요.`);
  const seen = new Set();
  const uniqueId = (value, where) => { if (!ID.test(value || '')) fail(where, 'id는 소문자, 숫자, 하이픈으로 적어요.'); else if (seen.has(value)) fail(where, `id 「${value}」가 겹쳐요.`); else seen.add(value); };
  list(acts).forEach((act, index) => {
    const where = `acts[${index}]`;
    if (!plain(act)) { fail(where, '객체여야 해요.'); return; }
    uniqueId(act.id, `${where}.id`);
    if (act.floor !== index + 1) fail(`${where}.floor`, `${index + 1}층과 짝이어야 해요.`);
    for (const key of ['title', 'shiftLabel', 'pressureTag']) if (!text(act[key])) fail(`${where}.${key}`, '빈 글이에요.');
    if (!LIGHTINGS.includes(act.lighting)) fail(`${where}.lighting`, `${LIGHTINGS.join(', ')} 가운데 하나예요.`);

    const task = act.task;
    if (!plain(task)) fail(`${where}.task`, '실무 확인 턴이 하나 필요해요.');
    else {
      uniqueId(task.id, `${where}.task.id`);
      for (const key of ['toolTitle', 'toolKind', 'prompt', 'recordLabel']) if (!text(task[key])) fail(`${where}.task.${key}`, '빈 글이에요.');
      if (task.note !== undefined && !text(task.note)) fail(`${where}.task.note`, '빈 글이에요.');
      if (!Array.isArray(task.rows) || task.rows.length < 2 || task.rows.some((row) => !Array.isArray(row) || row.length < 2 || row.some((cell) => !text(cell)))) fail(`${where}.task.rows`, '두 칸 이상인 줄이 둘 이상 필요해요.');
      hints(task.hints, `${where}.task.hints`, fail);
      const options = list(task.options);
      if (options.length < 2 || options.length > 4) fail(`${where}.task.options`, '선택지는 2개부터 4개까지예요.');
      if (options.filter((option) => option?.correct === true).length !== 1) fail(`${where}.task.options`, '맞는 선택지는 정확히 하나예요.');
      options.forEach((option, at) => {
        const spot = `${where}.task.options[${at}]`;
        if (!plain(option)) { fail(spot, '객체여야 해요.'); return; }
        uniqueId(option.id, `${spot}.id`);
        for (const key of ['label', 'feedback']) if (!text(option[key])) fail(`${spot}.${key}`, '빈 글이에요.');
        if (typeof option.correct !== 'boolean') fail(`${spot}.correct`, 'true 또는 false예요.');
        delta(option.delta, `${spot}.delta`, fail, metricIds);
        hints(option.hints, `${spot}.hints`, fail);
      });
    }

    const dilemma = act.dilemma;
    if (!plain(dilemma)) fail(`${where}.dilemma`, '가치 딜레마 턴이 하나 필요해요.');
    else {
      uniqueId(dilemma.id, `${where}.dilemma.id`);
      for (const key of ['speaker', 'role', 'situation', 'quote', 'recordLabel']) if (!text(dilemma[key])) fail(`${where}.dilemma.${key}`, '빈 글이에요.');
      hints(dilemma.hints, `${where}.dilemma.hints`, fail);
      const options = list(dilemma.options);
      if (options.length !== 3) fail(`${where}.dilemma.options`, '선택지는 3개예요.');
      const stances = options.map((option) => option?.stance);
      for (const stance of STANCES) if (!stances.includes(stance)) fail(`${where}.dilemma.options`, `「${stance}」 선택지가 빠졌어요.`);
      options.forEach((option, at) => {
        const spot = `${where}.dilemma.options[${at}]`;
        if (!plain(option)) { fail(spot, '객체여야 해요.'); return; }
        uniqueId(option.id, `${spot}.id`);
        if (!STANCES.includes(option.stance)) fail(`${spot}.stance`, `${STANCES.join(', ')} 가운데 하나예요.`);
        for (const key of ['label', 'sayExample', 'feedback', 'consequenceTag', 'customerImpact', 'growthNote']) if (!text(option[key])) fail(`${spot}.${key}`, '빈 글이에요.');
        if (option.nextNote !== undefined && !text(option.nextNote)) fail(`${spot}.nextNote`, '빈 글이에요.');
        delta(option.delta, `${spot}.delta`, fail, metricIds);
        hints(option.hints, `${spot}.hints`, fail);
      });
    }
  });

  const recovery = data.recovery;
  if (!plain(recovery)) fail('recovery', '긴급 수습 묶음이 없어요.');
  else {
    for (const key of ['triggerBelow', 'maxPerAct', 'maxPerRun']) if (recovery[key] !== RECOVERY_RULE[key]) fail(`recovery.${key}`, `${RECOVERY_RULE[key]}이어야 해요.`);
    for (const key of ['title', 'situation']) if (!text(recovery[key])) fail(`recovery.${key}`, '빈 글이에요.');
    if (recovery.situations !== undefined) {
      if (!plain(recovery.situations)) fail('recovery.situations', '지표 id를 열쇠로 하는 글 묶음이에요.');
      else for (const [key, value] of Object.entries(recovery.situations)) if (!metricIds.includes(key) || !text(value)) fail(`recovery.situations.${key}`, '지표 id와 빈 글이 아닌 상황이 필요해요.');
    }
    const options = list(recovery.options);
    if (options.length < 2) fail('recovery.options', '수습 선택지는 2개 이상이에요.');
    options.forEach((option, at) => {
      const spot = `recovery.options[${at}]`;
      if (!plain(option)) { fail(spot, '객체여야 해요.'); return; }
      uniqueId(option.id, `${spot}.id`);
      for (const key of ['label', 'feedback']) if (!text(option[key])) fail(`${spot}.${key}`, '빈 글이에요.');
      delta(option.delta, `${spot}.delta`, fail, metricIds, ['focus']);
      if (option.hints !== undefined) hints(option.hints, `${spot}.hints`, fail);
    });
    if (!options.some((option) => plain(option?.delta) && Number.isInteger(option.delta.focus) && option.delta.focus >= RECOVERY_RULE.minLift)) fail('recovery.options', `focus를 ${RECOVERY_RULE.minLift} 이상 되살리는 선택지가 하나 이상 필요해요.`);
  }

  const profiles = data.mirrorProfiles;
  if (!Array.isArray(profiles) || profiles.length !== MIRROR_RULES.length) fail('mirrorProfiles', `태도 거울은 정확히 ${MIRROR_RULES.length}개예요.`);
  list(profiles).forEach((profile, index) => {
    const where = `mirrorProfiles[${index}]`;
    if (!plain(profile)) { fail(where, '객체여야 해요.'); return; }
    uniqueId(profile.id, `${where}.id`);
    if (!MIRROR_RULES.includes(profile.rule)) fail(`${where}.rule`, `${MIRROR_RULES.join(', ')} 가운데 하나예요.`);
    for (const key of ['title', 'summary', 'strength', 'watchOut']) if (!text(profile[key])) fail(`${where}.${key}`, '빈 글이에요.');
    if (profile.hints !== undefined) hints(profile.hints, `${where}.hints`, fail);
  });
  const rules = list(profiles).map((profile) => profile?.rule);
  for (const rule of MIRROR_RULES) if (rules.filter((item) => item === rule).length !== 1) fail('mirrorProfiles', `「${rule}」 규칙은 정확히 한 번 나와야 해요.`);

  const disclaimer = data.disclaimer;
  if (!plain(disclaimer)) fail('disclaimer', '고지 묶음이 없어요.');
  else for (const key of ['notice1', 'notice2', 'reviewNote']) if (!text(disclaimer[key])) fail(`disclaimer.${key}`, '빈 글이에요.');

  if (data.allowedTerms !== undefined && (!Array.isArray(data.allowedTerms) || data.allowedTerms.some((term) => !text(term)))) fail('allowedTerms', '허용하는 낱말은 글의 배열이에요.');
  const terms = list(data.allowedTerms).filter(text);
  for (const term of terms) if (!wholeTerm(term)) fail('allowedTerms', `「${term}」${particle(term, '은', '는')} 공식 제도명 전체로 정한 낱말(${OFFICIAL_ALLOWED_TERMS.join(', ')}) 가운데 하나여야 해요.`);
  for (const { where, value } of simTexts(data)) for (const problem of textProblems(value, terms)) fail(where || 'sim', `${problem}: ${value}`);
}
