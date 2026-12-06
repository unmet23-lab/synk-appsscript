// 일터 체험 현장 데이터(experiences/path-vr/workday/reality/<id>.json)의 규격과 검사.
// 장면표(job.json)와 같은 금지 낱말 규칙을 쓰려고 job-schema.mjs의 FORBIDDEN_RECORD_WORDS를 그대로 가져온다.
// validateReality()는 찾은 문제를 모두 한국어로 돌려준다: { ok, errors }.
import { FORBIDDEN_RECORD_WORDS } from '../../experiences/path-vr/workday/engine/job-schema.mjs';

export { FORBIDDEN_RECORD_WORDS };
export const REALITY_SCHEMA_VERSION = 1;
export const REALITY_STATUSES = Object.freeze(['pilot', 'reviewed']);

/** 묶음마다 필요한 최소 개수와, 줄 하나가 반드시 가져야 하는 글 칸. */
export const REALITY_SECTIONS = Object.freeze({
  marketSignals: { min: 6, keys: ['id', 'label', 'meaning'], name: '채용공고 신호' },
  stresses: { min: 5, keys: ['id', 'title', 'body', 'scene', 'cope'], name: '현장 스트레스' },
  rookieMistakes: { min: 5, keys: ['id', 'title', 'what', 'cost', 'prevent'], name: '신입 실수' },
  toolkitTerms: { min: 12, keys: ['term', 'plain', 'inUse'], name: '현장 용어' },
  survivalScripts: { min: 5, keys: ['id', 'situation', 'avoid', 'say', 'why'], name: '생존 화법' },
  foreignerHurdles: { min: 4, keys: ['id', 'title', 'body', 'prepare'], name: '유학생 장벽' },
  interviewQuestions: { min: 5, keys: ['id', 'question', 'intent', 'answerFrame'], name: '면접 질문' },
});

/**
 * 공개 글에 나오면 안 되는 특정 고용주 상호. 학생이 알아야 할 도구와 판매 채널 이름(OPERA, WINGS, 아고다, SAP 같은)은
 * 일터 용어로 보고 막지 않는다. 막는 것은 호텔 브랜드, 대기업 집단, 물류 회사처럼 「어느 회사 이야기인지」 드러나는 이름이다.
 */
export const BLOCKED_ENTITY_PATTERNS = Object.freeze([
  { label: '법인 표기', re: /\(주\)|㈜|주식회사|유한회사/ },
  { label: '국내 호텔 브랜드', re: /롯데\s*호텔|시그니엘|신라\s*(호텔|스테이)|호텔\s*신라|조선\s*(호텔|팰리스)|그랜드\s*조선|웨스틴\s*조선|워커힐|파라다이스|엘시티|켄싱턴|글래드\s*호텔|앰배서더|플라자\s*호텔|반얀트리|라한\s*호텔|한화\s*리조트|소노\s*(호텔|캄|벨)|호텔\s*스카이파크|베니키아|토요코인/ },
  { label: '글로벌 호텔 브랜드', re: /하얏트|Hyatt|힐튼|Hilton|메리어트|Marriott|인터컨티넨탈|InterContinental|쉐라톤|Sheraton|노보텔|Novotel|(?<![가-힣])이비스|\bibis\b|포시즌스|Four\s*Seasons|리츠\s*칼튼|\bRitz\b|(?<![가-힣])라마다|\bRamada\b|콘래드|\bConrad\b|페어몬트|Fairmont|소피텔|Sofitel|머큐어|Mercure|\bIHG\b|아코르|\bAccor\b|코트야드|\bCourtyard\b/i },
  { label: '국내 대기업 상호', re: /삼성|현대\s*(자동차|모비스|글로비스|백화점|그룹|건설|중공업|상선|제철)|\bLG\s*(전자|화학|에너지|유플러스)|\bSK\s*(하이닉스|텔레콤|이노베이션|네트웍스|그룹)|롯데|신세계|한화|포스코|POSCO|\bCJ\b|CJ\s*대한통운|\bGS\s*(칼텍스|리테일|건설)|두산|효성|코오롱|대한항공|아시아나|한진|\bHMM\b|판토스|현대글로비스/i },
  { label: '소프트웨어 공급사 상호', re: /산하정보기술|오라클\s*코리아/ },
]);

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE = /(?<![\d-])(?:\+82[-.\s]?)?0\d{1,2}[-.\s)]?\d{3,4}[-.\s]?\d{4}(?![\d-])|(?<![\d-])1[5-9]\d{2}-\d{4}(?![\d-])/;

const text = (value) => typeof value === 'string' && value.trim().length > 0;
const plain = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const count = (value) => Number.isInteger(value) && value >= 0;

/** 금지 낱말을 품은 일터 용어 전체만 예외로 둔다(job-schema.mjs의 allowedTerms와 같은 규칙). */
const wholeTerm = (term) => text(term) && FORBIDDEN_RECORD_WORDS.some((word) => term.includes(word) && term.trim().length > word.length) && !FORBIDDEN_RECORD_WORDS.includes(term.trim());

/** 학생이나 고용주가 읽을 수 있는 모든 글과 그 자리. allowedTerms 칸만 뺀다. */
export function realityTexts(data) {
  const out = [];
  const walk = (value, where) => {
    if (typeof value === 'string') out.push({ where, value });
    else if (Array.isArray(value)) value.forEach((item, index) => walk(item, `${where}[${index}]`));
    else if (plain(value)) for (const [key, item] of Object.entries(value)) if (key !== 'allowedTerms') walk(item, where ? `${where}.${key}` : key);
  };
  walk(data, '');
  return out;
}

export function validateReality(data) {
  const errors = [];
  const fail = (where, message) => errors.push(`${where}: ${message}`);
  if (!plain(data)) return { ok: false, errors: ['reality: 현장 데이터가 객체가 아니에요.'] };
  try { check(data, fail); }
  catch { errors.push('reality: 꼴이 맞지 않아 끝까지 읽지 못했어요. 위 항목부터 고쳐 주세요.'); }
  return { ok: errors.length === 0, errors };
}

function check(data, fail) {
  if (data.schemaVersion !== REALITY_SCHEMA_VERSION) fail('schemaVersion', `${REALITY_SCHEMA_VERSION}이어야 해요.`);
  if (!ID.test(data.jobId || '')) fail('jobId', '소문자, 숫자, 하이픈으로 적은 직종 id가 필요해요.');
  for (const key of ['role', 'title', 'disclaimer']) if (!text(data[key])) fail(key, '빈 글이에요.');
  if (!DATE.test(data.updatedAt || '')) fail('updatedAt', 'YYYY-MM-DD 꼴의 날짜가 필요해요.');
  if (!REALITY_STATUSES.includes(data.status)) fail('status', `${REALITY_STATUSES.join(' 또는 ')} 가운데 하나예요.`);

  const evidence = data.evidence;
  if (!plain(evidence)) fail('evidence', '근거 묶음이 없어요.');
  else {
    if (!DATE.test(evidence.collectedAt || '')) fail('evidence.collectedAt', '수집한 날을 YYYY-MM-DD로 적어요.');
    if (!text(evidence.method)) fail('evidence.method', '어떻게 모았는지 한 문장이 필요해요.');
    const postings = Array.isArray(evidence.postings) ? evidence.postings : [];
    if (!postings.length) fail('evidence.postings', '채용공고 출처가 한 곳 이상 필요해요.');
    postings.forEach((row, index) => {
      if (!text(row?.source) || !count(row?.fetched) || !count(row?.withBody) || row.withBody > row.fetched) fail(`evidence.postings[${index}]`, 'source, fetched, withBody(본문 확보 수, fetched 이하)가 필요해요.');
    });
    if (!plain(evidence.videos) || !count(evidence.videos.count) || !text(evidence.videos.kind)) fail('evidence.videos', '현직자 영상의 편 수(count)와 종류(kind)가 필요해요.');
    if (!text(evidence.rawLocation) || !evidence.rawLocation.startsWith('.tmp/')) fail('evidence.rawLocation', '원자료 자리는 git 밖인 .tmp/ 아래여야 해요.');
  }

  for (const [section, rule] of Object.entries(REALITY_SECTIONS)) {
    const items = data[section];
    if (!Array.isArray(items)) { fail(section, `${rule.name} 목록이 없어요.`); continue; }
    if (items.length < rule.min) fail(section, `${rule.name}은 ${rule.min}개 이상이어야 해요(지금 ${items.length}개).`);
    const seen = new Set();
    items.forEach((item, index) => {
      const where = `${section}[${index}]`;
      if (!plain(item)) { fail(where, '객체여야 해요.'); return; }
      for (const key of rule.keys) if (!text(item[key])) fail(where, `${key} 칸이 비었어요.`);
      const key = rule.keys[0];
      if (key === 'id' && text(item.id) && !ID.test(item.id)) fail(where, 'id는 소문자, 숫자, 하이픈으로 적어요.');
      if (text(item[key])) { if (seen.has(item[key])) fail(where, `${key} 「${item[key]}」가 겹쳐요.`); seen.add(item[key]); }
    });
  }
  (Array.isArray(data.marketSignals) ? data.marketSignals : []).forEach((item, index) => {
    const where = `marketSignals[${index}]`;
    if (!plain(item)) return;
    if (!count(item.count) || !count(item.total) || item.total === 0 || item.count > item.total) { fail(where, 'count와 total은 0 이상 정수이고 count가 total 이하여야 해요.'); return; }
    if (!Number.isFinite(item.pct) || Math.abs(item.pct - Math.round((item.count / item.total) * 100)) > 1) fail(where, `pct(${item.pct})가 count/total(${item.count}/${item.total})과 맞지 않아요.`);
  });

  const bridge = data.employerTrustBridge;
  if (!plain(bridge)) fail('employerTrustBridge', '고용주 쪽 확인서 묶음이 없어요.');
  else {
    if (!text(bridge.lead) || !text(bridge.boundary)) fail('employerTrustBridge', 'lead(첫 글)와 boundary(이 기록이 말하지 않는 것)가 필요해요.');
    const checks = Array.isArray(bridge.checks) ? bridge.checks : [];
    if (checks.length < 5) fail('employerTrustBridge.checks', `확인 항목은 5개 이상이어야 해요(지금 ${checks.length}개).`);
    checks.forEach((item, index) => { if (!ID.test(item?.id || '') || !text(item?.label) || !text(item?.detail)) fail(`employerTrustBridge.checks[${index}]`, 'id, label, detail이 필요해요.'); });
  }

  if (data.allowedTerms !== undefined && (!Array.isArray(data.allowedTerms) || data.allowedTerms.some((term) => !text(term)))) fail('allowedTerms', '허용하는 낱말은 글의 배열이에요.');
  const terms = Array.isArray(data.allowedTerms) ? data.allowedTerms.filter(text) : [];
  for (const term of terms) if (!wholeTerm(term)) fail('allowedTerms', `「${term}」는 금지 낱말을 품은 일터 용어 전체로 적어요.`);
  const allowed = terms.filter(wholeTerm);
  for (const { where, value } of realityTexts(data)) {
    const bare = allowed.reduce((rest, term) => rest.split(term).join(' '), value);
    for (const word of FORBIDDEN_RECORD_WORDS) if (bare.includes(word)) fail(where, `「${word}」를 쓰지 않아요: ${value}`);
    if (EMAIL.test(value)) fail(where, `이메일 주소가 들어 있어요: ${value}`);
    if (PHONE.test(value)) fail(where, `전화번호로 보이는 숫자가 들어 있어요: ${value}`);
    for (const { label, re } of BLOCKED_ENTITY_PATTERNS) if (re.test(value)) fail(where, `특정 회사 이름(${label})이 들어 있어요: ${value}`);
  }
}
