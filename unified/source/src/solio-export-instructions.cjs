'use strict';

const fs = require('node:fs/promises');
const { createHash, randomUUID } = require('node:crypto');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { once } = require('node:events');
const { isDeepStrictEqual } = require('node:util');
const { setTimeout: delay } = require('node:timers/promises');

const START = '<!-- SYNK-SOLIO-EXPORT:START -->';
const END = '<!-- SYNK-SOLIO-EXPORT:END -->';
const MANIFEST = 'export-manifest.json';
const MASK = '[REDACTED]';
// A short credential and its following Korean particle occupy one written word.
// Keep the particle and require its far boundary, so an unrelated longer noun survives.
const wordChar = /[\p{L}\p{N}_]/u;
const koreanSuffix = /^(?:(?:으?로(?:부터|서|써)?|에게서?|한테서?|에서|에|부터|까지|처럼|보다|이랑|랑|과|와|의|이|가|을|를|이?라고)(?:은|는|만|도)?|이?(?:라는|란)|은|는|만|도|입니다|이다|이에요|예요)(?![\p{L}\p{N}_])/u;
const degreeNounStem = /^(?:신뢰|정확|만족|선호|유사|완성|숙련|민감|인지|충성|난이)$/u;
const metricDescription = /^도[\t\p{Zs}]+(?:점수|지표|수치|척도)(?:을|를|은|는|이|가|의|로)?(?![\p{L}\p{N}_])/u;
const fieldNounStem = /^(?:검색|입력|기입|서명|제목|주소|비고|댓글|메모)$/u;
const fieldLayout = /^란(?:의)?[\t\p{Zs}]+(?:너비|높이|가로|세로|크기|폭|길이|간격|여백|위치|배치|정렬|테두리|외곽선|모서리|(?:배경|테두리|글자|텍스트)\s*색(?:상)?)(?:을|를|은|는|이|가|의|로)?(?![\p{L}\p{N}_])/u;
const sections = [
  ['businessPlan', 'business-plan', '사업계획서 요약'],
  ['departments', 'departments', '부서별 역할과 일하는 방식'],
  ['prohibitions', 'prohibitions', '금지 사항'],
  ['activeTasks', 'active-tasks', '진행 중인 일감'],
  ['recentDecisions', 'recent-decisions', '최근 결정'],
  ['folders', 'folders', '자주 쓰는 폴더 구조'],
];

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

function layout(options = {}) {
  const target = typeof options === 'string' ? options : options.target ?? 'claude';
  if (target !== 'claude' && target !== 'codex') throw new Error('Unsupported export target');
  const claude = target === 'claude';
  const refs = sections.map(([, slug]) => claude ? '.claude/rules/solio-' + slug + '.md' : 'solio-references/' + slug + '.md');
  return { target, root: claude ? 'CLAUDE.md' : 'AGENTS.md', refs };
}

const credentialLabel = /(?:^|[_\s.-])(?:api[_\s-]?key|password|passwd|pwd|(?:oauth|access|refresh|auth|session|id|bearer|github)[_\s-]?token|token|client[_\s-]?secret|(?:secret(?:[_\s-]?access)?|private|signing)[_\s-]?key|access[_\s-]?key[_\s-]?id|secret|session[_\s-]?id|credentials?|authorization|(?:set[_\s-]?)?cookies?|(?:bank[_\s-]?)?account[_\s-]?(?:no|number)|bank[_\s-]?account|rrn|ssn)$|(?:비밀번호|패스워드|암호|인증토큰|토큰|쿠키|주민(?:등록)?번호|계좌(?:번호)?|API키)$/iu;
function secretField(key) {
  return credentialLabel.test(key.normalize('NFKC').replace(/([a-z])([A-Z])/g, '$1_$2').trim());
}

const privateKey = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY-----|$)/g;
const knownTokens = /(?<![A-Za-z0-9])(?:gh[pousr]_[a-zA-Z0-9_]{8,}|github_pat_[a-zA-Z0-9_]{8,}|ya29\.[a-zA-Z0-9._-]+|1\/\/[a-zA-Z0-9._-]+|eyJ[a-zA-Z0-9_-]*\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]*)/g;
const skCandidate = /(?<![A-Za-z0-9])sk-([a-zA-Z0-9_-]{8,})/g;
const projectTag = /^(?:[vV]|[A-Z]{2,4})\d{1,2}$/;
function skCredential(body, embedded, inUrl) {
  const payload = body.replace(/^(?:ant-(?:api\d+-)?|proj-|svcacct-|admin-|or-v\d+-|lf-|none-)/i, '');
  // A standalone provider token has no enclosing project name. Count its
  // whole payload before treating date-like segments as path components.
  if ((!embedded || inUrl) && payload !== body && payload.length >= 20) return true;
  // Date components identify many project slugs. They do not constitute key
  // material, even when the prefix itself is also used by a real provider.
  const withoutDates = payload.replace(/(^|[-_])(?:19|20)\d\d(?:-?\d\d){2}(?:T?\d{6}Z?)?(?=$|[-_])/gi, '$1');
  const parts = withoutDates.split(/[_-]/).filter(Boolean);
  const material = parts.join('-');
  if (material.length < 8) return false;
  if (/^[0-9a-f-]{24,}$/i.test(material)) return true;
  // A path or an organisation prefix may introduce a sequence of project
  // words. Parse case boundaries instead of treating all alphabetic payloads
  // as names. Long opaque runs and repeated fragments like "IjKlMn" stay private.
  const named = embedded || (parts.length > 1 && (/^[a-z]+$/.test(parts[0]) || projectTag.test(parts[0])));
  if (!named && material.length >= 20) return true;
  const namedParts = parts.filter(part => /^[A-Za-z]+$/.test(part) && /[a-z]{3}/.test(part) && /[aeiouy]/i.test(part)).length;
  const shortTags = parts.filter(part => projectTag.test(part)).length;
  // A series of opaque letter/digit groups is sensitive even when an
  // organisation name precedes it. Require project words to support the tags.
  const projectWords = named && (embedded || parts.length >= 3) && namedParts >= Math.max(1, shortTags);
  return parts.some(part => {
    if (named && /^(?:19|20)\d{2}$/.test(part)) return false;
    // Short version or department tags qualify the surrounding project words.
    // The other segments are still checked individually for opaque material.
    if (projectWords && projectTag.test(part)) return false;
    if (!embedded && material.length >= 20 && /[a-z]/i.test(part) && /\d/.test(part)) return true;
    const words = part.match(/[A-Z]+(?=[A-Z][a-z]|\d|$)|[A-Z]?[a-z]+|[A-Z]|\d+/g);
    // Short version numbers can delimit words in a project name, e.g. Phase2Plan.
    if (/\d/.test(part) && (!named || !/^[A-Za-z]+(?:\d{1,2}[A-Z][a-z]+|\d{1,2})$/.test(part) ||
        !words.some(word => word.length >= 3 && /[aeiouy]/i.test(word)))) return true;
    if (words.some(word => word.length > 18 ||
        (/^[A-Z]+$/.test(word) ? word.length > 8 : word.length >= 6 && !/[aeiouy]/i.test(word)))) return true;
    const fragments = words.filter(word => word.length < 3 && /[a-z]/.test(word));
    // A project word can include short words (GoToMarket). Repeated short
    // fragments without an ordinary word boundary still resemble key material.
    return fragments.length > 1 && (!embedded || fragments.length * 3 > words.length * 2 ||
      !words.some(word => /^[A-Z]?[a-z]{3,}$/.test(word)));
  });
}
const serviceKeys = /(?<![A-Za-z0-9])(?:AIza[A-Za-z0-9_-]{30,}|[sr]k_(?:live|test)_[A-Za-z0-9]{12,}|xox[baprs]-[A-Za-z0-9-]{12,}|(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Z0-9]))/g;
const compactSignature = /(?<![A-Za-z0-9_-])([A-Za-z0-9_-]{5,})\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(?![A-Za-z0-9_-])/g;
const urlPassword = /\b[a-z][a-z0-9+.-]*:\/\/[^/:@?#\s]*:([^/@?#\s]+)(?=@)/gi;
const bearer = /\bBearer[ \t]+([A-Za-z0-9+/_=.~:-]+)/gi;
const personalNumber = /(?<!\d)(?:\d{6}[ -]?[1-8]\d{6}|\d{10,16})(?!\d)/g;
// Account formatting differs among Korean banks. Check digit count independently of grouping.
const groupedNumber = /(?<!\d)\d{2,6}(?:[ -]\d{1,8}){1,4}(?!\d)/g;
const headers = /(?:^|[^\p{L}\p{N}_-])(cookie|set-cookie|authorization|쿠키)["']?[ \t]*[:=][ \t]*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\r\n]+)/giu;
// Korean topic particles introduce ordinary prose, not credential assignments.
const assignment = /(?<![\p{L}\p{N}_-])(["']?)([\p{L}\p{N}_.-]+(?:[ \t]+(?:key|token|secret|number))?)\1[ \t]*[:=：][ \t]*/giu;
const fieldValue = /^(?:"(?:\\.|[^"\\])*(?:"|$)|'(?:\\.|[^'\\])*(?:'|$)|[^\r\n]+)/;
const nextField = /[ \t]*[;,][ \t]+["']?[\p{L}\p{N}_.-]+(?:[ \t]+[\p{L}\p{N}_-]+)?["']?\s*[:=：]/u;
const topicLabel = /(?:비밀\s*번호|패스워드|암호|토큰|API\s*키|쿠키)(?:은|는)[^\S\r\n]+/giu;
const emptyMarker = /^(?:없음|미(?:설정|등록|입력)|null|none|n\/a|unset|[-–—])$/iu;
const storagePolicy = /^(?:(?:is|must be|should be)\s+)?(?:stored|kept|managed)\s+(?:only\s+)?in\s+(?:(?:a|the|our)\s+)?(?:vault|keychain|secrets? manager)\s*[.!]?$/i;
// Decode labels as syntax before deciding whether a Korean sentence is a rule.
// A structured/assigned value can be arbitrary text. In prose we can recognize
// quoted values and credential-shaped atoms without discarding adjacent grammar.
const quotedText = /"((?:\\.|[^"\\])+)"|'((?:\\.|[^'\\])+)'|“([^”]+)”|‘([^’]+)’/gu;
const versionedMenu = /^(?<family>[\p{L}][\p{L}\p{N}._ -]*?)\s+v?(?<version>\d+(?:\.\d+)*)$/iu;
function menuVersion(name) {
  const match = versionedMenu.exec(name);
  if (!match) return null;
  return { family: match.groups.family.toLowerCase().trimEnd().replace(/\s+/gu, ' '), version: match.groups.version };
}
const asciiAtom = /[\x21-\x7e]+/g;
const protocol = /^(?:JWT|JWE|JWS|PASETO|OIDC|OpenID\s+Connect|SAML(?:2(?:\.0)?)?|OAuth(?:[\t ]*2(?:\.0)?)?|UUID|GUID|ULID)$/i;
const cookieAttribute = /^(?:HttpOnly|SameSite|Secure)$/i;
const cryptoAlgorithm = /^(?:bcrypt|scrypt|Argon2(?:id|i|d)?|PBKDF2|AES(?:-?(?:128|192|256))?|SHA-?(?:1|224|256|384|512)|RSA(?:-?\d+)?|HMAC)$/i;
const storageProduct = /(?<![\x21-\x7e])(?:1Password|Vault|Bitwarden|KeePass(?:XC)?|Keychain)(?:[-_.][A-Za-z]+|[-_.]\d+)*(?:\s+\d+(?:\.\d+){1,3})?(?=\s*(?:[A-Za-z]+(?:\s+[A-Za-z]+)*(?:의)?\s+)?(?:금고|앱|키체인|파일|으?로|에서|에))/gi;
const grammaticalEnd = /(?:[\p{Script=Hangul}](?:다|요|음|됨|함|기)|(?:할|될|말|쓸|둘)\s*것)[\s.!?…。]*$/u;
// A connective or a timing/means particle can relate two clauses even when a
// Korean outline uses nouns at the end of the line (e.g. approval then issue).
const relatedClauses = /(?:[\p{Script=Hangul}](?:마다|으면|하면|되면|으로)|(?:^|\s)(?:(?:직|이)?[전후]|시|때|뒤))\s+\S/u;
const securityDirective = /(?:보관|저장|공유|커밋|교체|변경|갱신|전달|발급|관리|노출|폐기|암호화|유출|생성|복사|공개|전송)(?:을|를)?\s*(?:한다|합니다|하세요|할\s*것|하지\s*(?:않습니다|않는다|말\s*것|마세요)|금지|권장|불가|필수)[.!?。]*$/u;
const directedProhibition = /(?:에서|에게|한테|으로|로)\s+(?:보내|전하|건네|올리|남기|쓰)지\s*(?:않는다|않습니다|말\s*것|마세요)[.!?。]*$/u;
const resourceAction = /(?:만든다|둔다|읽는다|가져온다|설정한다|생성한다|생성합니다)[.!?。]*$/u;
const restriction = /(?:금지|권장|불가|필수|제한|한도)[\s.!?。]*$/u;
const quantity = /\d+(?:\.\d+)?\s*(?:%|자리|자|일|회|분|시간|개|명|층|[kKmMgG](?:[bB])?)(?=\s|[가-힣.,!?。]|$)/u;
const quantityContext = /^\s*(?:토큰|한도|제한|까지|부터|사이|범위|버전|이상|이하|미만|초과|이내|이외|년|월|일|초|분|시간|자(?:리|로|씩)|개|층|원|회|당|씩|%|으?로\s+(?:제한|설정|유지|책정))/u;
const measuredRange = /^\d+(?:\.\d+)?[kKmMgG]?(?:(?:-|~|\.\.)\d+(?:\.\d+)?[kKmMgG]?)+$/u;
const fileRole = /(?<![\w.-])(?:[a-z\d_./\\-]*\.[a-z][a-z\d]{0,9})(?=\s+(?:설정에서|(?:설정\s+)?(?:파일|폴더|경로|문서)(?=[\s가-힣]|$)))/gi;
const resourceLocation = /(?:금고|키체인|앱|파일)(?:에서|에)\s+/u;
const valueChange = /^\s*(?:(?:금고|앱|파일)(?:에|에서)\s+)?(?:으?로\s*)?(?:(?:다시|새로|바로|즉시)\s+)*(?:(?:변경|설정|교체|지정|유지|갱신)(?:한다|합니다|하세요|됨|함|$)|바(?:꾸|꿔|꾼|꿉))/u;
const clockValue = /^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/u;
const timeObject = /(?:시각|시간|일시|일정)(?:을|를|은|는|이|가)?\s+(?<recurrence>(?:(?:[\p{L}\d_ -]+(?:\s+때)?마다|매일|매주|매월|매번|당일)\s+)?)(?:(?:오전|오후)\s+)?$/u;
const timeCheckAction = /(?:^|\s)(?:확인|검토|점검|조회|기록|저장|확정|대조|검증|측정|정|결정)[하해했][가-힣]*(?<!하는|하던|했던|해진|할|한)(?=\s)(?!\s+(?:때|날)마다)/u;
const timeStep = /(?:^|\s)([가-힣]+)\s+(?:뒤|직?후|다음)(?:엔|(?:에)?(?:는|도|만)?)(?=\s|$)/gu;
const timeStepAction = /^(?:[가-힣]+[은한]|한|확인|검토|조회|기록|저장|확정)$/u;
const directTimeRead = /^(?:(?:먼저|다시)\s+)*(?:보고|읽고|적고|쓰고)(?=\s)/u;
const credentialObject = /(?:^|\s)(?:(?:기존|이전|현재|새|다음)\s+)?(?:(?:API\s*키|키|토큰|암호|비밀번호)(?:\s+값)?|값)(?:을|를)(?=\s)/u;
const quantitySubject = /토큰|tokens?/iu;
const publicStatus = /^(?:(?:유|무)(?:료|제한)|필수|선택(?:\s*사항)?|(?:비)?공개|공용|전용|미(?:설정|등록|입력)|없음)$/u;
const policyAction = /(?:인계|발급|갱신|변경|과금|만료|교체|처리|허용|금지|확인|생성|삭제|등록|승인|재시작|실행|설정|회수|공유|전달|보관|폐기|안내)[.!?。]*$/u;
const scopedKey = /^\s*(?:(?<object>각각을|모두를|양쪽을|을|를)\s*)?(?<scope>(?:(?:각각|모두|양쪽|별로|[\p{L}\d_-]+별(?:로|의)?)\s+)*)?(?:(?:전용|별도(?:의)?)\s+)?키(?<particle>를|로)(?=\s|$)\s*/u;
const keyPartition = /(?:^|\s)[\p{L}\d_-]+별(?:로|의)?(?=\s|$)/u;
const keyUse = /^(?:(?:사용|등록|적용|저장)(?:한다|합니다|하세요|할\s*것|함|됨)|쓴다|씁니다|쓰세요)/u;
const keyIssuance = /^(?:(?:자동|따로|순차|별도|개별)\s+)*발급(?=한다|합니다|하세요|함|됨|[\s.!?。]|$)/u;
const scopeName = /^\p{L}+(?:[-_]\p{L}+)*(?:-\d{1,2})?$/u;
const explicitlyNamedScope = /^\p{L}+(?:[-_]\p{L}+)*[-_]?\d{1,3}$/u;
const valueListIntro = /(?:다음|아래)(?:의)?\s+(?:(?<count>한|두|세|네|여러|\d+)(?:\s*(?:개의|개|가지(?:의)?))?\s+)?(?<kind>(?:후보\s*)?(?:값|문자열|키|토큰|비밀번호)|후보)(?:을|를|은|는)?\s*[:：]?\s*$/u;
const valueCounts = { 한: 1, 두: 2, 세: 3, 네: 4, 여러: Infinity };
const notationUse = /^\s*(?:형식|표기법|규격|형태)(?:으?로|에(?:서)?)\s+(?:집계|계산|표시|정규화|분류)(?:한다|합니다|하세요|됨|함|할\s+것|해\s*주(?:세요|십시오|시기\s+바랍니다))?[\s.!?。]*$/u;
const scopeListIntro = /(?:환경|리전|지역|도구|대상)(?:은|는|의)?\s*[:：]?\s*$/u;
const menuListIntro = /(?:설정|선택|전환|구성)(?:의|에서)\s*$/u;
const osMenuIntro = /(?:운영\s*체제|\bOS)\s+(?:목록|선택|메뉴)(?:의|에서)\s*$/iu;
const osMenuFamily = /^(?:windows|macos|linux|ubuntu|debian|fedora)$/u;
const osMenuVersion = /^\d{1,2}(?:\.\d{1,2}){0,2}$/u;
const securityScreen = /^(?:2FA|MFA|FIDO2|OTP|SSO)$/iu;
const quotedValueUse = /^(?:(?:따옴표\s*(?:안|속)(?:의)?\s*(?:문자열|값|내용)?|(?:이|위의|앞의|해당|인용한)\s*(?:문자열|값|내용))(?:을|를)?\s*(?:그대로\s*)?|그대로\s+)(?:(?:비밀번호|암호|키|토큰)(?:으?로)\s+)?(?:입력|붙여\s*넣|넣|사용|설정)/u;

function keyListRole(tail, listedValues, listedScopes) {
  if (listedValues) return 'values';
  const prefix = scopedKey.exec(tail);
  if (!prefix) return null;
  if (prefix.groups.object) return 'values';
  if (listedScopes) return 'scopes';
  const { scope = '', particle } = prefix.groups;
  const operation = tail.slice(prefix[0].length);
  const partitioned = keyPartition.test(scope);
  const includesAll = /(?:^|\s)모두(?=\s|$)/u.test(scope);
  const issuesSeparateKeys = particle === '를' && partitioned && keyIssuance.test(operation);
  if (valueChange.test(operation) || (includesAll && !issuesSeparateKeys)) return 'values';
  // "Use as a key" names a value unless a scope or a partition supplies
  // the recipients. "Use a key" can still describe issued keys.
  if (particle === '로' && keyUse.test(operation) && !partitioned) return 'values';
  return scope ? 'scopes' : null;
}

function isScopeName(value, listedScopes) {
  return scopeName.test(value) || (listedScopes && explicitlyNamedScope.test(value));
}

function timeObjectApplies(before) {
  const recurrence = timeObject.exec(before)?.groups.recurrence;
  if (recurrence === undefined) return false;
  const recurringObject = /(?:을|를)\s/u.exec(recurrence);
  const nextValue = credentialObject.exec(recurrence);
  const objectBoundary = nextValue ? nextValue.index + nextValue[0].length : recurringObject?.index ?? recurrence.length;
  const beforeObject = recurrence.slice(0, objectBoundary);
  // Only a completed clause about the clock itself ends its binding. An
  // action inside a recurrence can have an object and contain "하고".
  if (/대신\s/u.test(beforeObject) || timeCheckAction.test(beforeObject) ||
      (recurringObject && directTimeRead.test(beforeObject))) return false;
  for (const [, operation] of beforeObject.matchAll(timeStep)) {
    // Before a new credential object, a completed verb can end in ㄴ
    // even without a separate "은" or "한", as in "살핀 다음".
    const finalConsonant = (operation.charCodeAt(operation.length - 1) - 0xac00) % 28;
    if (timeStepAction.test(operation) || (nextValue && finalConsonant === 4)) return false;
  }
  if (!nextValue) return true;
  if (/는\s+(?:때|날)마다\s*$/u.test(recurrence)) return true;
  const trigger = /([가-힣])\s+때마다\s*$/u.exec(recurrence)?.[1];
  return !!trigger && (trigger.charCodeAt(0) - 0xac00) % 28 === 8;
}

function rhsSpans(rhs, mode, label) {
  const spans = [];
  const add = (start, value) => {
    if (value && !value.includes(MASK)) spans.push({ start, end: start + value.length, value, kind: 'credential field' });
  };
  function maskRemainder(text = rhs, offset = 0) {
    for (const part of text.split(MASK)) {
      const value = part.trim().replace(/^["'“‘]+|["'”’]+$/gu, '').trim();
      if (value && !/^[\s.,;!?:()[\]{}。]+$/u.test(value)) add(offset + part.indexOf(value), value);
      offset += part.length + MASK.length;
    }
  }
  if (!rhs || maskedValue(rhs) || emptyMarker.test(rhs.trim())) return spans;
  const topic = mode === 'topic';
  const line = rhs.trim();
  const scheduledAction = /(?:^|\s)(?:매일|매주|매월|당일)\s+(?:[01]?\d|2[0-3]):[0-5]\d\b/u.test(line);
  const clauseInstruction = (relatedClauses.test(line) || scheduledAction) && (grammaticalEnd.test(line) || policyAction.test(line));
  const hasMarker = rhs.includes(MASK);
  const blank = value => ' '.repeat(value.length);
  // These two kinds of reference have a grammatical role: a named product
  // used as a location/instrument or a path immediately identifying a file.
  const inProse = rhs.replace(storageProduct, (word, index) => {
    const tail = rhs.slice(index + word.length);
    return /^\s*으?로/u.test(tail) && valueChange.test(tail) ? word : blank(word);
  }).replace(fileRole, blank);
  const storageInstruction = (inProse !== rhs || resourceLocation.test(line)) && resourceAction.test(line);
  const directive = securityDirective.test(line) || directedProhibition.test(line) || storageInstruction;
  if (mode === 'colon' && storagePolicy.test(line)) return spans;
  // The role label binds the contents of the parentheses. Consume only the
  // completed binding, leaving the next instruction to be examined separately.
  const initialClause = /(\s*(?:초기값|기본값)(?:은|는|이|가|을|를)?\s*\()([^()\r\n]+)\)\s*(?:(?:입니다|이다|이에요|예요)|으?로\s*(?:설정|교체|지정|변경|유지|갱신)(?:한다|합니다|하세요|함|됨))?(?:[.!?。;,]+\s*|\s*$)/uy;
  let consumed = 0;
  if (mode !== 'field') {
    let initial;
    while ((initial = initialClause.exec(rhs))) {
      consumed = initialClause.lastIndex;
      const content = initial[2].trim();
      const valueLabel = /^(?:값|value)\s*[:：=]\s*(?=\S)/iu.exec(content);
      const prefixLength = valueLabel?.[0].length ?? 0;
      const candidate = content.slice(prefixLength);
      if (!candidate || emptyMarker.test(candidate) || publicStatus.test(candidate) || quantity.exec(candidate)?.[0] === candidate) continue;
      const quoted = candidate.matchAll(quotedText).next().value;
      const literal = quoted?.[0] === candidate ? quoted.slice(1).find(part => part !== undefined) : candidate;
      const start = initial.index + initial[1].length + initial[2].indexOf(content) + prefixLength + (literal === candidate ? 0 : 1);
      if (literal.includes(MASK)) maskRemainder(literal, start);
      else add(start, literal);
    }
  }
  if (consumed) {
    const rest = rhs.slice(consumed);
    for (const hit of rhsSpans(rest, 'topic', label)) {
      spans.push({ ...hit, start: consumed + hit.start, end: consumed + hit.end });
    }
    return spans;
  }
  if (mode === 'field' || (mode === 'colon' && !directive)) {
    // Bind an opaque value without reinterpreting every word in it as another
    // credential. Remember both the complete field and its value before a
    // separated parenthetical comment. Never propagate the comment by itself.
    if (hasMarker) {
      if (/^["'“‘]?\[REDACTED\]["'”’]?(?:\s*(?:입니다|이다|이에요|예요))?[\s.,;!?。]*$/u.test(line)) return spans;
      // Already hidden fragments can occur beside another unknown value.
      // Learn the remaining literal, keeping each sentinel indivisible.
      maskRemainder();
      return spans;
    }
    add(0, rhs);
    const comment = /(?:\s+\([^()\r\n]*\))+\s*$/u.exec(rhs);
    if (comment && comment.index) add(0, rhs.slice(0, comment.index));
    return spans;
  }
  const quotes = [...rhs.matchAll(quotedText)];
  const passwordLabel = /비밀\s*번호|암호|password|패스워드/iu.test(label);
  // A list which *supplies* the initial value differs from a list used by
  // validation of that value. Match the operation attached to the list.
  const suppliesValue = /^\s*(?:(?:을|를|모두|각각(?:을|를)?)\s*)*(?:[\p{L}\d_-]+별(?:의)?\s+)?(?:(?:초기값|기본값|값|키|암호)(?:으?로|이다|입니다)|중\s*(?:하나|한\s*개)|중에서\s*(?:선택|택))/u;
  // Coordinated quoted candidates share the grammatical role of their last
  // item. Stop at any intervening content other than a list connector.
  const quoteGroups = [];
  const menuLabels = quotes.map(item => menuVersion(item[0].slice(1, -1)));
  for (let i = quotes.length - 1; i >= 0; i--) {
    const next = quotes[i + 1];
    const item = quotes[i];
    const previous = quotes[i - 1];
    const gap = next && rhs.slice(item.index + item[0].length, next.index);
    const group = next && /^\s*(?:[,、]|이?나|혹은|또는|와|과|및)\s*$/u.test(gap) ? quoteGroups[i + 1]
      : { end: item, size: 0, versions: new Map(), valueList: null, namesScopes: false, namesMenu: false, namesOs: false };
    quoteGroups[i] = group;
    group.size++;
    const menu = menuLabels[i];
    if (menu) {
      const versions = group.versions.get(menu.family) ?? new Set();
      versions.add(menu.version);
      group.versions.set(menu.family, versions);
    }
    const intro = rhs.slice(previous ? previous.index + previous[0].length : 0, item.index);
    const valueIntro = valueListIntro.exec(intro);
    if (valueIntro) {
      const { count, kind } = valueIntro.groups;
      group.valueList = { start: i, count: count === undefined ? null : valueCounts[count] ?? Math.max(1, Number(count)), kind };
    }
    group.namesScopes ||= scopeListIntro.test(intro);
    group.namesMenu ||= menuListIntro.test(intro);
    group.namesOs ||= osMenuIntro.test(intro);
  }
  for (const [index, match] of quotes.entries()) {
    const value = match.slice(1).find(part => part !== undefined);
    if (value === MASK) continue;
    const tail = rhs.slice(match.index + match[0].length);
    // A quoted value can be declared and then followed by a separate rule.
    // A coordinated term, criterion or modifier within a rule keeps its text.
    const declarative = /^\s*(?:(?:입니다|이다|이에요|예요)|[.!?。](?:\s|$)|$)/u;
    const group = quoteGroups[index];
    const { end } = group;
    const groupTail = rhs.slice(end.index + end[0].length);
    const list = group.valueList;
    // A format named for counting is descriptive, even when introduced as
    // several strings. A list that supplies keys binds every listed item.
    if (!passwordLabel && list?.kind === '문자열' && notationUse.test(groupTail)) continue;
    const valueCount = list?.count ?? (list && scopedKey.test(groupTail) ? Infinity : 1);
    const introducedValue = list && index >= list.start && index < list.start + valueCount;
    const role = keyListRole(groupTail, introducedValue, group.namesScopes);
    const distinctive = /^\d{4,}$/u.test(value) ||
      (/[a-z]/i.test(value) && /[\d\x21-\x2e\x3a-\x40\x5b-\x60\x7b-\x7e]/.test(value));
    if (!passwordLabel && role === 'scopes' && isScopeName(value, group.namesScopes)) continue;
    const uiLocation = /^\s*(?<named>이?라는\s*)?(?<surface>메뉴|필드|화면|탭|입력란|항목|버튼|대화\s*상자)(?:에서|에)(?:만|도|는)?(?=\s|$)/u.exec(groupTail);
    const namedTerm = uiLocation || /^\s*(?:(?:이?라는)\s*(?:말|용어|이름|범주)|(?:(?:이?라는)\s*)?(?:기준|형식|방식|표기법|버튼|메뉴|레이블|표시|항목|범주|용어|이름))/u.test(groupTail);
    const term = namedTerm ||
      (quotes.length > 1 && /^(?:[,、]|과|와|을|를|의|만|도)\s/u.test(tail) && grammaticalEnd.test(line)) ||
      (/^(?:절대|반드시|오직|항상)$/u.test(value) && /^\s+\S/u.test(tail) && /(?:지\s*(?:않는다|않습니다|말\s*것)|금지)[.!?。]*$/u.test(tail));
    // A comma can introduce a new phrase naming the menu or field where
    // a credential is used. That role belongs to the later quoted item.
    const beforeLocation = end !== match && /^\s*[,、]/u.test(tail) && uiLocation;
    const explicitEntry = uiLocation && quotedValueUse.test(groupTail.slice(uiLocation[0].length).trimStart());
    const binding = role === 'values' || explicitEntry || valueChange.test(groupTail) ||
      /^\s*으?로\s*(?:설정|교체|지정|변경|갱신)/u.test(groupTail);
    // A pair of product versions can name one menu. A single quoted value
    // with the same shape may be the credential entered there.
    const menu = menuLabels[index];
    const followsValue = end === match && list && index >= list.start + valueCount;
    const explicitlyNamed = uiLocation && end === match && uiLocation.groups.named;
    const namedLabel = uiLocation && (group.namesMenu || explicitlyNamed);
    const choiceSurface = uiLocation && !/^(?:필드|입력란)$/u.test(uiLocation.groups.surface);
    const versionedChoices = choiceSurface && menu &&
      ((group.namesMenu && group.size > 1) || (group.versions.get(menu.family)?.size ?? 0) > 1);
    const namedOs = uiLocation && uiLocation.groups.surface !== '입력란' && group.namesOs &&
      menu && osMenuFamily.test(menu.family) && osMenuVersion.test(menu.version);
    const versionedLabels = uiLocation && menu && (explicitlyNamed || followsValue || versionedChoices || namedOs);
    const lastName = end[0].slice(1, -1);
    const protocolMenu = uiLocation && /토큰|token|API\s*키/iu.test(label) && protocol.test(value) && protocol.test(lastName);
    const menuLabel = versionedLabels || protocolMenu || (namedLabel && securityScreen.test(value));
    const credentialInLocation = uiLocation && distinctive && !menuLabel;
    const precedesOtherLocation = beforeLocation && !menuLabel;
    if (binding || credentialInLocation || precedesOtherLocation || declarative.test(tail) ||
        (!namedTerm && (distinctive || suppliesValue.test(groupTail) || !term))) add(match.index + 1, value);
  }
  // Printable ASCII is one lexeme, including internal ^, &, ?, parentheses
  // and commas. Splitting at unlisted punctuation leaks the rest of passwords.
  // Quoted spans have already been classified; mask markers are lexical units.
  const codePath = /\x60(?:[a-z]:)?[\\/\p{L}\d_. -]*\.[a-z][\w.-]*\x60(?=\s*(?:에서|파일|경로|폴더|문서|설정에서|설정\s+파일))/giu;
  const source = inProse.replace(codePath, blank).replace(quotedText, blank)
    .replaceAll(MASK, (marker, offset, text) => (
      text[offset - 1] === '/' || text[offset + marker.length] === '/' ? marker : blank(marker)
    ));
  for (const match of source.matchAll(asciiAtom)) {
    const word = match[0], tail = rhs.slice(match.index + word.length);
    // A password changed *to* a value differs from a limit measured *in*
    // tokens. An explicit count unit is meaningful for either label.
    const before = rhs.slice(0, match.index);
    const capComparison = /^\s*(?:을|를)?\s*넘기지\s*(?:않|못|말)/u.test(tail) &&
      /(?:당|마다|횟수|한도|사용량|허용량|상한)(?:을|를|은|는)?\s*(?:최대\s*)?$/u.test(before);
    const measuredContext = (quantityContext.test(tail) &&
      (quantitySubject.test(label) || /(?:횟수|한도|사용량|수량|크기)(?:를|을|는|은)?\s*$/u.test(before) || !/^\s*으?로/u.test(tail))) ||
      /^\s*(?:을|를)?\s*(?:초과|넘(?:으|지|는|었|어|을|다)|웃돌|미달|밑돌)/u.test(tail);
    if (clockValue.test(word)) {
      const replacement = /^\s*으?로/u.test(tail) && valueChange.test(tail);
      const scheduled = /^\s*(?:에(?!서)|부터|까지|경|에서\s+\S+\s*(?:시간|분|초|일)\s*(?:지난|후|뒤|경과))/u.test(tail) ||
        /(?:매일|매주|매월|매번|마다|당일)\s*$/u.test(before);
      if (timeObjectApplies(before) || (scheduled && !replacement)) continue;
    }
    const numericText = /^\(([^()]*)\)[.,;:!?]*$/u.exec(word)?.[1] || word;
    const formattedCount = /^(?:\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(?:[kKmMgG])?$/u.test(numericText);
    if (formattedCount && (measuredContext || capComparison || /^\s*배(?:로|수|까지)?/u.test(tail))) continue;
    const pin = /^[([{]*([0-9]{4,})[)\]}\s.,;:!?]*$/u.exec(word);
    if (pin) {
      const measured = (word === pin[1] || /^\(\d+\)$/u.test(word)) && measuredContext;
      if (!measured) add(match.index + word.indexOf(pin[1]), pin[1]);
      continue;
    }
    if (/^(?:[A-Za-z][\w-]*|\[REDACTED\])(?:\/(?:[A-Za-z][\w-]*|\[REDACTED\]))+$/u.test(word)) {
      const listedScopes = scopeListIntro.test(before);
      const role = keyListRole(tail, valueListIntro.test(before), listedScopes);
      const scopeList = !passwordLabel && role === 'scopes';
      const entries = word.split('/');
      const candidates = role === 'values' || suppliesValue.test(tail);
      if (!passwordLabel && !scopeList && !candidates && entries.every(item => isScopeName(item, listedScopes)) &&
          /^(?:\s+(?:환경|모두|각각|별로|양쪽|도구)|\s*으?로\s+분리)/u.test(tail)) continue;
      if (scopeList || candidates || /^\s*각각/u.test(tail)) {
        let pos = match.index;
        for (const item of entries) {
          if (!scopeList || !isScopeName(item, listedScopes)) add(pos, item);
          pos += item.length + 1;
        }
        if (scopeList) continue;
      }
    }
    if (/^https?:\/\/[^/@?#\s]+(?:\/[^?#@\s]*)?$/i.test(word) && /^\s*(?:에서|으로|사이트|주소|페이지|콘솔)/u.test(tail)) continue;
    if (measuredRange.test(numericText) && measuredContext) continue;
    const bare = /^[A-Za-z][A-Za-z._-]*$/.test(word) && (valueChange.test(tail) ||
      (mode !== 'annotation' && match.index === rhs.search(/\S/u) && /^\s*(?:입니다|이다|이에요|예요)?[\s.!?。]*$/u.test(tail)));
    const letters = /[A-Za-z]/.test(word);
    const punctuatedCode = /^[(\[]?(\d+(?:[^a-z\d\s]+\d+)+)[)\].,;:!?]*$/i.exec(word);
    if (punctuatedCode) {
      add(match.index + word.indexOf(punctuatedCode[1]), punctuatedCode[1]);
      continue;
    }
    const mixed = (letters && (/\d/.test(word) || /[^A-Za-z0-9_.\-,;:]/.test(word) || /[a-z][,;:][a-z]/i.test(word))) ||
      /^\d+(?:[^a-z\d\s]+\d+)+$/i.test(word);
    const numeric = /^\d+(?:\.\d+)?(?:[kKmMgG](?:i?[bB])?)?$/.test(word);
    if (numeric && measuredContext) continue;
    if (!bare && !mixed && !/^\d{4,}$/.test(word)) continue;
    const otherStore = /^(?:의\s+|(?:이?나|와|과)\s+(?:1Password|Bitwarden|KeePass(?:XC)?|Keychain|Vault)(?:[-_.][\w.-]+)?(?:의)?\s+)(?:[\p{Script=Hangul}]+\s+){0,2}(?:금고|키체인|앱|파일)(?:에|에서)/iu.test(tail);
    if (/^(?:1Password|Bitwarden|KeePass(?:XC)?|Keychain|Vault)$/i.test(word) && storageInstruction &&
        !valueChange.test(tail) && (otherStore || !/^\p{Script=Hangul}/u.test(tail))) continue;
    const name = word.replace(/[.,;:]+$/u, '');
    const type = (protocol.test(name) && /토큰|token|API\s*키/iu.test(label)) ||
      (cookieAttribute.test(name) && /쿠키|cookie/iu.test(label)) ||
      (cryptoAlgorithm.test(name) && (/(?:암호|비밀\s*번호|password|패스워드)/iu.test(label) || /^\s*(?:으?로|형식|방식|알고리즘)/u.test(tail)));
    if (type) continue;
    // Preserve outer delimiters, and remember the entire mixed-script value
    // when an ASCII password suffix is attached to its Korean prefix.
    if (numericText !== word) {
      add(match.index + 1, numericText);
      continue;
    }
    const prefix = valueChange.test(tail) ? /[\p{Script=Hangul}]+$/u.exec(before)?.[0] || '' : '';
    add(match.index - prefix.length, prefix + word);
    // A trailing sentence separator can be adjacent to a bare copy elsewhere.
    if (name.length >= 4 && name !== word) add(match.index - prefix.length, prefix + name);
  }
  const name = /^([A-Za-z][A-Za-z\d.-]*?)(?:입니다|이다|이에요|예요)?[.!?。]*$/u.exec(line)?.[1];
  const declaration = /^(.+?)\s*(?:입니다|이다|이에요|예요)[.!?。]*$/u.exec(line);
  const tokenKind = declaration && /^([a-z][\w.-]*)\s+(?:(?:액세스|접근|리프레시|갱신|인증|ID|access|refresh)\s+)?토큰$/iu.exec(declaration[1]);
  if (tokenKind && /토큰|token|API\s*키/iu.test(label) && protocol.test(tokenKind[1])) return spans;
  if (topic && declaration && !spans.length && !quotes.length && !quantity.test(line) && !clauseInstruction &&
      !publicStatus.test(declaration[1]) && !/\s+(?:전용|공용|단위|권한|예정|방식|항목)$/u.test(declaration[1]) &&
      !(name && (protocol.test(name) || cookieAttribute.test(name) || cryptoAlgorithm.test(name)))) {
    const candidate = declaration[1];
    const offset = rhs.indexOf(candidate);
    let start = 0;
    for (const part of candidate.split(MASK)) {
      const value = part.trim();
      const qualifier = candidate.includes(MASK) && start === 0 && /(?:용|후|앞|뒤|때|시)$/u.test(value);
      if (value && !qualifier && !/^[\s"'“”‘’.,!?()]+$/u.test(value)) add(offset + start + part.indexOf(value), value);
      start += part.length + MASK.length;
    }
    return spans;
  }
  if (spans.length || !topic || clauseInstruction || restriction.test(line) ||
      grammaticalEnd.test(line) || quantity.test(line) || (name && (protocol.test(name) || cookieAttribute.test(name) || cryptoAlgorithm.test(name)))) return spans;
  if (hasMarker) {
    // Parenthetical notes and grammatical links can surround a redaction.
    if (/^(?:(?:[\p{Script=Hangul}\s]+용|변경\s+후)\s+)?\[REDACTED\](?:\s+\([^()]*\)|\s*이고\s+[\p{Script=Hangul}\s]+)?[\s.!?。]*$/u.test(line)) return spans;
    maskRemainder();
  } else {
    const comment = /\s+(?:\([^()\r\n]*\)\s*)+$/u.exec(rhs);
    add(0, comment && comment.index > 0 ? rhs.slice(0, comment.index) : rhs);
  }
  return spans;
}
const operationalNumberKey = /^(?:createdAt|updatedAt|completedAt|startedAt|timestamp(?:Ms)?|(?:total)?(?:budget|cost|price|revenue|amount)(?:Krw|Usd|Cents)?|bytes|size|(?:input|output|cacheRead|total)?Tokens|durationMs|예산|비용|금액|매출|타임스탬프)$/i;
const operationalId = /\b(?:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}|[0-9a-f]{32}|[0-9a-f]{40}|[0-9a-f]{64})\b/gi;
const calendarDate = /(?<![\d-])(\d{4})([-/.])(0[1-9]|1[0-2])\2(0[1-9]|[12]\d|3[01])(?![\d-])(?:(?:T|[\t\p{Zs}]+)(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:[.,]\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?(?![\d:]))?/giu;
const compactTimestamp = /(?<!\d)(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:[01]\d|2[0-3])[0-5]\d[0-5]\d(?!\d)/g;
const operationalLabel = /(?:예산|금액|비용|가격|매출|기한|마감|일시|타임스탬프|\b(?:budget|cost|amount|price|revenue|deadline|timestamp|due(?:At)?))\s*(?:은|는|이|가)?\s*[:=：]?\s*[$₩€]?\s*$/iu;
const currencyUnit = /^\s*(?:원(?:[^\p{L}]|$)|(?:KRW|USD|EUR)\b)/iu;
const personalLabel = /(?:주민\s*(?:등록\s*)?번호|계좌(?:\s*번호)?|RRN|SSN|bank\s*account(?:\s*number)?)\s*(?:은|는|이|가)?\s*[:=：]?\s*$/iu;
const labelledNumber = /(?:주민[\t\p{Zs}]*(?:등록[\t\p{Zs}]*)?번호|계좌(?:[\t\p{Zs}]*번호)?|\bRRN|\bSSN|\bbank[\t\p{Zs}]*account(?:[\t\p{Zs}]*number)?)[\t\p{Zs}]*(?:은|는|이|가)?[\t\p{Zs}]*[:=：]?[\t\p{Zs}]*(?=\d)/giu;
// Read complete numeric groups before considering whether the prefix is a date.
// An unfamiliar separator between digits in an explicit account is sensitive.
const numberGroups = /^\d+(?:[\t\p{Zs}\p{P}\p{S}]+\d+)*/u;
const numberSeparator = /^[\t\p{Zs}\p{P}\p{S}]+(?=\d)/u;
const trailingNumberGroup = /[\t\p{Zs}\p{P}\p{S}]+\d{1,4}$/u;
const trailingAmount = /(?:[,;(（][\t\p{Zs}]*|[\t\p{Zs}]+(?:\/[\t\p{Zs}]*)?|\/[\t\p{Zs}]+)\d+(?:,\d{3})*(?:\.\d+)?$/u;
const calendarUnit = /^(?:년|월|일)(?=$|[\s\d.,)]|부터|까지|에)/u;
const calendarNote = /^(?:[\t\p{Zs}]*[,;/（(][\t\p{Zs}]*|[\t\p{Zs}]+)(?:(?:\d{4}년(?:[\t\p{Zs}]*(?:0?[1-9]|1[0-2])월)?|(?:0?[1-9]|1[0-2])월)(?:[\t\p{Zs}]*(?:0?[1-9]|[12]\d|3[01])일)?|(?:0?[1-9]|[12]\d|3[01])일(?![\t\p{Zs}]+경우))(?=$|[\s,.)）!?。]|부터|까지|에)/u;
const amountNote = /^[\t\p{Zs}\p{P}\p{S}]+\d+(?:,\d{3})*(?:\.\d+)?[\t\p{Zs}]*(?:원|KRW|USD|EUR)(?![\p{L}\p{N}_])/iu;
const amountInNote = /(?<![\d.,/-])\d+(?:,\d{3})*(?:\.\d+)?[\t\p{Zs}]*(?:원|KRW|USD|EUR)(?![\p{L}\p{N}_])|\b(?:KRW|USD|EUR)[\t\p{Zs}]+\d+(?:,\d{3})*(?:\.\d+)?(?![\p{L}\p{N}_])/giu;
const paymentNoun = /(?:(?:매[일주월년달]|정기(?:적으로)?|자동)[\t\p{Zs}]*)*(?:송금|입금|출금|납부|지급|결제|이체)/u;
// Account titles may contain bare descriptors ("payment account"). A
// prepositional phrase ("into the payment account") instead describes where
// an amount goes.
const englishAccountTitle = /(?:(?!(?:as|at|in|into|on|for|from|to|with|of|by|and|or|then|per|via|through|across|each|every|before|after|during|upon|following|pending)\b)[a-z]+(?:-[a-z]+)*[\t\p{Zs}]+){0,3}account\b(?![\t\p{Zs}]+(?:(?:maintenance|service|management|processing|annual|monthly|transaction|verification)[\t\p{Zs}]+){0,2}(?:fees?|charges?|payments?|transfers?)\b)/iu;
const accountTitle = '(?:계좌|통장|' + englishAccountTitle.source + ')';
const currencyAccountNoun = new RegExp('(?:[-–]denominated)?(?:[\\t\\p{Zs}]+(?:표시|표기|기준|' +
  paymentNoun.source + '(?:[\\t\\p{Zs}]*(?:용|할|하는))?))*[\\t\\p{Zs}]+' + accountTitle, 'iu');
const accountDenomination = new RegExp('^[\\t\\p{Zs}]*(?:KRW|USD|EUR|원화)' + currencyAccountNoun.source, 'iu');
const afterCurrencyAccount = new RegExp('^' + currencyAccountNoun.source, 'iu');
const koreanAccountPayment = new RegExp('^' + paymentNoun.source + '[\\t\\p{Zs}]*(?:할|하는)[\\t\\p{Zs}]+(?:계좌|통장)', 'u');
const accountRole = /(?:is|as)[\t\p{Zs}]+(?:(?:the|a|an)[\t\p{Zs}]+)?/iu;
const accountAnnotation = /\([\t\p{Zs}]*(?:(?:receiving|sending|recipient|beneficiary|destination|source|payment|bank|checking|savings)[\t\p{Zs}]+)?account(?:[\t\p{Zs}]+number)?[\t\p{Zs}]*\)/iu;
const leadingAccountAnnotation = new RegExp('^' + accountAnnotation.source + '[\\t\\p{Zs}]*', 'iu');
const accountDesignation = '(?:' + accountRole.source + accountTitle + '|' + accountAnnotation.source + ')';
const numberIsAccount = new RegExp('^' + accountDesignation, 'iu');
const attachedAccountAnnotation = new RegExp('(?<=\\d|\\x00|\\[REDACTED\\])[\\t\\p{Zs}]*' + accountAnnotation.source, 'giu');
const noteNumberSeparator = /[-–—/.\t\p{Zs}]+/u;
const precedingNoteGroup = new RegExp('\\d' + noteNumberSeparator.source + '$', 'u');
const noteNumberGroups = new RegExp('\\d+(?:' + noteNumberSeparator.source + '\\d+)*', 'gu');
const accountNumberContinues = /^(?:,|[\t\p{Zs}]*[-–—./][\t\p{Zs}]*|[\t\p{Zs}]+)\d/u;
const accountAfterAmount = new RegExp('^(?:[\\t\\p{Zs}]*[,/][\\t\\p{Zs}]*|[\\t\\p{Zs}]+[-–—][\\t\\p{Zs}]+)' +
  '(?<number>\\d+(?:[-./\\t\\p{Zs}]+\\d+)*)[\\t\\p{Zs}]+(?:(?<role>' + accountDesignation + ')|' + accountTitle + ')', 'iu');
const paymentSeparator = /^[\t\p{Zs}]+([-–—/])[\t\p{Zs}]+/u;
const replacesAccount = /\b(?:use|using|enter|(?:switch(?:ing)?|chang(?:e|ing))\s+to|(?:replace|replacement|replacing)\s+with)\s+(?:(?:the|a|an)\s+)?$/iu;
const paymentEnding = /(?:[\t\p{Zs}]*(?:한다|합니다|하세요|하십시오|된다|됩니다|함|됨|(?:할[\t\p{Zs}]+)?(?:예정|계획|완료)(?:이다|입니다)?|(?:해[\t\p{Zs}]*)?(?:주(?:세요|십시오|시기[\t\p{Zs}]+바랍니다)|바랍니다|부탁(?:합니다|드립니다))|해))?(?=[\t\p{Zs}]*(?:$|[.,!?;:/。]))/u;
const paymentContinuation = /[\t\p{Zs}]*(?:하고(?:서)?|하며|하여|해서)[\t\p{Zs}]+(?![^.;!?\r\n。]*(?:계좌|통장)(?:\s*번호)?[\t\p{Zs}]*(?:$|[.;!?。]))/u;
const paymentAction = new RegExp('^(?:' + paymentNoun.source + '(?:' + paymentEnding.source + '|' +
  paymentContinuation.source + ')|paid\\b|payment\\b|remit\\b|transfer\\b)', 'iu');
const paymentCommand = /\b(?:remit|pay|debit|deposit|withdraw|transfer)\s+$/iu;
const paymentAmountRole = /^(?:(?:as|in|into)\s+(?:(?:the|a|an)\s+)?(?:(?:payment|transfer|deposit)\s+)?amount)\b/iu;
const paymentFeeRole = /^(?:as|for)\s+(?:(?:the|a|an)\s+)?(?:(?:account|maintenance|service|management|processing|annual|monthly)\s+){0,3}(?:fees?|charges?)\b/iu;
const paymentPurpose = new RegExp('^for\\s+(?:(?:the|a|an)\\s+)?(?:payment|deposit|transfer)\\b' +
  '(?![\\t\\p{Zs}]+' + englishAccountTitle.source + ')', 'iu');
// Bare transfer can name the scheduled work ("bank transfer on Friday").
// An explicit connective, punctuation or an unambiguous command starts a new clause.
const scheduleLink = /(?:(?:and|then|followed by|before|after|please|to)[\t\p{Zs}]+)+/u;
const fundsTask = /(?:send|transfer|remit|move|wire|pay|deposit|withdraw)[\t\p{Zs}]+(?:the[\t\p{Zs}]+)?(?:funds|money|payments?)[\t\p{Zs}]+/u;
const datedFundsIntro = new RegExp('^(?:to[\\t\\p{Zs}]+)?' + fundsTask.source + 'from[\\t\\p{Zs}]+', 'iu');
const scheduleBoundary = new RegExp('[;,]|[\\t\\p{Zs}]+(?=(?:' + scheduleLink.source + ')?' +
  '(?:(?:use|replace|switch to|enter)\\b|' + fundsTask.source + '(?:from|to)\\b)|' + scheduleLink.source +
  '(?:using|replacement|replacing|switch|switching|change|changing|remit|send|transfer)\\b)', 'iu');
const scheduleWords = /^\p{L}+(?:-\p{L}+)*(?: \p{L}+(?:-\p{L}+)*)*$/u;
const scheduleDate = /^(\d{4})([-/.])(0[1-9]|1[0-2])\2(0[1-9]|[12]\d|3[01])(?: (?:at )?(\S+(?: [AP]M)?))?$/iu;
const meridiemClock = /^(?:0?[1-9]|1[0-2]):[0-5]\d(?::[0-5]\d)? [AP]M$/iu;
const scheduleZone = / (?:(?:UTC|GMT)(?:[+-](?:0?\d|1[0-4])(?::?[0-5]\d)?)?|KST|JST|CET|CEST|EST|EDT|PST|PDT|ET|PT)(?=$| at )/iu;
const scheduleSuffix = / (?:onwards?|inclusive|(?:at )?end of day|EOD|COB)$/iu;
const scheduleQualifier = / (?:after|before|following|upon|pending|subject to) (\S.*)$/iu;
const periodBoundary = /^[\t\p{Zs}]*(부터|까지)(?:는|도|만)?(?=$|[^\p{L}\p{N}_])/u;
const accountCondition = /^(?:일|인)[\t\p{Zs}]+경우(?=$|[\s,.)）!?。])/u;
const weekdayAnnotation = /^[\t\p{Zs}]*\((?:([일월화수목금토])(?:요일)?|(Sun(?:day)?|Mon(?:day)?|Tue(?:sday)?|Wed(?:nesday)?|Thu(?:rsday)?|Fri(?:day)?|Sat(?:urday)?))\)/iu;
function matchingWeekdayLength(date, following) {
  const weekday = weekdayAnnotation.exec(following);
  if (!weekday) return 0;
  const day = new Date(date.replace(/[/.]/g, '-') + 'T00:00:00Z').getUTCDay();
  const matches = weekday[1] ? weekday[1] === '일월화수목금토'[day]
    : weekday[2].slice(0, 3).toLowerCase() === ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][day];
  return matches ? weekday[0].length : -1;
}
function isScheduledDate(date, following) {
  const weekdayLength = matchingWeekdayLength(date, following);
  return weekdayLength >= 0 && scheduleDescription(following.slice(weekdayLength));
}
function isScheduleClock(value) {
  return clockValue.test(value) || meridiemClock.test(value) || /^(?:noon|midnight)$/iu.test(value);
}
function schedulePoint(label) {
  let timing = label.replace(/(?<=\d) ([AP])\.M\.?(?= |$)/giu, ' $1M');
  timing = timing.replace(scheduleSuffix, '').replace(scheduleZone, '').replace(scheduleSuffix, '');
  if (isScheduleClock(timing)) return 'time';
  const clockFirst = /^(.+) on (\S+)$/iu.exec(timing);
  if (clockFirst) {
    const clock = clockFirst[1].replace(scheduleZone, '');
    if (!isScheduleClock(clock)) return null;
    timing = clockFirst[2] + ' at ' + clock;
  }
  const date = scheduleDate.exec(timing);
  if (!date || (date[5] && !isScheduleClock(date[5])) ||
      new Date(Date.UTC(+date[1], +date[3] - 1, +date[4])).getUTCDate() !== +date[4]) return null;
  return date[5] ? 'date-time' : 'date';
}
function scheduleDescription(following) {
  // 에/에서 can also describe the source or destination of a bank transfer.
  // Examine the complete annotation on this line, not a prefix of "이체번호".
  if (periodBoundary.test(following)) return true;
  const note = following.split(/[\r\n]/u, 1)[0].trim().replace(/[.!?。]+$/u, '').trimEnd();
  if (/^(?:변경|(?:(?:확인|검토|변경|이체|입금|출금)[\t\p{Zs}]+)?(?:예정|마감|기한)(?:이다|입니다|됨)?|회의|이후|이전)$/u.test(note)) return true;
  const detail = /^(?:scheduled (?:for|on|at)|(?:effective|due) (?:on|from|at|by)) (.+)$/iu.exec(note.replace(/[\t\p{Zs}]+/gu, ' '))?.[1];
  if (!detail) return false;
  const at = detail.search(/\d/u);
  if (at < 0) return scheduleWords.test(detail);
  const prefix = detail.slice(0, at).trimEnd();
  // Numeric text belongs to the schedule only in a date or time position.
  if (prefix && (!scheduleWords.test(prefix) ||
      !/\b(?:at|on|from|until|through|Mon(?:day)?|Tue(?:sday)?|Wed(?:nesday)?|Thu(?:rsday)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?)$/iu.test(prefix))) return false;
  const timing = withoutScheduleQualifier(detail.slice(at));
  return timing.split(/ (?:and|or|to|until|through) /iu).every(point => schedulePoint(point) !== null);
}

function withoutScheduleQualifier(timing) {
  const qualifier = scheduleQualifier.exec(timing);
  return qualifier && scheduleWords.test(qualifier[1]) ? timing.slice(0, qualifier.index) : timing;
}

function accountScheduleBoundary(note) {
  const first = scheduleBoundary.exec(note);
  if (!first) return null;
  const boundary = { index: first.index, end: first.index + first[0].length };
  const intro = datedFundsIntro.exec(note.slice(boundary.end));
  if (!intro) return boundary;

  // A transfer may be the scheduled activity. Keep the interval only when
  // both endpoints contain an explicit date and time, then scan the next clause.
  const intervalStart = boundary.end + intro[0].length;
  const rest = note.slice(intervalStart);
  const next = scheduleBoundary.exec(rest);
  const calendarEnd = next ? intervalStart + next.index : note.length;
  const interval = note.slice(intervalStart, calendarEnd).trim().replace(/[.!?。]+$/u, '').replace(/[\t\p{Zs}]+/gu, ' ');
  const endpoints = withoutScheduleQualifier(interval).split(/ (?:through|until|to) /iu);
  const weekdayLength = weekdayAnnotation.exec(note)?.[0].length ?? 0;
  if (endpoints.length !== 2 || !endpoints.every(point => schedulePoint(point) === 'date-time') ||
      !scheduleDescription(note.slice(weekdayLength, calendarEnd))) return boundary;
  return next ? { index: calendarEnd, end: calendarEnd + next[0].length } : null;
}
const scheduleUnit = /^(?:명|호|층|개|건|회|일|시|분|초|원)(?:까지|부터|에|의|은|는|을|를)?(?![\p{L}\p{N}])/u;
function maskedValue(value) {
  return typeof value === 'string' && /^(?:\[REDACTED\]|"\[REDACTED\]"|'\[REDACTED\]')$/u.test(value.trim());
}

function operationalNumber(text, key) {
  if (!/^[-+]?\d+(?:\.\d+)?$/.test(text)) return false;
  const name = String(key);
  // Store timestamps use camelCase (...At); older/imported records may use _at.
  return /(?:[a-z0-9]At|[_-]at)$/.test(name) || operationalNumberKey.test(name.replace(/[_\s-]/g, ''));
}

function unquote(value) {
  return /^["']/.test(value) && value[0] === value.at(-1) ? value.slice(1, -1) : value;
}

function detect(text, key = '') {
  const hits = [];
  function add(match, value, kind, header) {
    if (maskedValue(value) || value === '') return;
    const end = match.index + match[0].length;
    hits.push({ start: end - value.length, end, kind, value, header });
  }
  for (const match of text.matchAll(privateKey)) add(match, match[0], 'private key');
  for (const match of text.matchAll(knownTokens)) add(match, match[0], 'provider token');
  const urlPaths = text.matchAll(/:\/\/[^\s<>"']+/g);
  let url;
  for (const match of text.matchAll(skCandidate)) {
    let value = match[0];
    const emphasis = /(?:^|[^\p{L}\p{N}_])(_{1,3})$/u.exec(text.slice(Math.max(0, match.index - 4), match.index));
    if (emphasis && value.endsWith(emphasis[1])) value = value.slice(0, -emphasis[1].length);
    const before = text.slice(Math.max(0, match.index - 2), match.index);
    // Keep descriptive project paths in links, but treat a long provider
    // namespace in a URL as a potential credential even after a slash.
    while (url === undefined || (url && url.index + url[0].length <= match.index)) url = urlPaths.next().value || null;
    const inUrl = url && url.index < match.index;
    const embedded = /(?:[\p{L}\p{N}][_-]|[/\\])$/u.test(before);
    if (skCredential(value.slice(3), embedded, inUrl)) hits.push({ start: match.index, end: match.index + value.length, kind: 'provider token', value });
  }
  for (const match of text.matchAll(serviceKeys)) add(match, match[0], 'provider token');
  for (const match of text.matchAll(compactSignature)) {
    try {
      const header = JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8'));
      if (typeof header?.alg === 'string' && header.alg.trim()) add(match, match[0], 'signed token');
    } catch { /* Ordinary dotted filenames also match the compact serialization shape. */ }
  }
  for (const match of text.matchAll(urlPassword)) add(match, match[1], 'URL credential');
  for (const match of text.matchAll(bearer)) add(match, match[1], 'bearer token');
  // Index complete calendar spans before splitting account groups. In a time
  // such as 14:30 the colon must not terminate an apparent account at "14".
  const blank = value => '\0'.repeat(value.length);
  const dateEnds = new Map();
  const classifiedNumberStarts = new Set();
  const protectedNumbers = text.replace(operationalId, blank).replace(calendarDate, (value, year, _, month, day, start) => {
    if (new Date(Date.UTC(+year, +month - 1, +day)).getUTCDate() !== +day) return value;
    dateEnds.set(start, start + value.length);
    return blank(value);
  });
  function scanAccountNote(note, offset) {
    const before = hits.length;
    // A protected payment is a boundary between accounts, never whitespace
    // that could join numeric groups on both sides into one replacement.
    const source = note.replace(amountInNote, (value, index) => {
      const end = index + value.length;
      const suffix = note.slice(end);
      const after = suffix.trimStart();
      const prefix = note.slice(0, index);
      const unitFirst = /^[a-z]/i.test(value);
      const withinGroup = !unitFirst && /\d[\t\p{Zs}]+$/u.test(prefix);
      // A single won amount can be what is transferred. An amount-shaped
      // final group in an account remains part of that account.
      const amountToTransfer = !unitFirst && /(?:원|KRW)$/iu.test(value) &&
        !precedingNoteGroup.test(prefix) && koreanAccountPayment.test(after);
      const role = after.replace(leadingAccountAnnotation, '');
      const declaredAmount = paymentAmountRole.test(role) || paymentFeeRole.test(role);
      if ((!amountToTransfer && afterCurrencyAccount.test(suffix)) || (!declaredAmount && numberIsAccount.test(after))) return value;
      const hasCents = /\.\d{2}(?:\s+(?:KRW|USD|EUR))?$/iu.test(value);
      const paying = amountToTransfer || declaredAmount || paymentCommand.test(prefix) || paymentAction.test(after) ||
        (hasCents && paymentPurpose.test(after));
      if (unitFirst) {
        // Remitting money does not turn the first group of an account
        // into a payment. Require a separate amount and a named account.
        if (accountNumberContinues.test(suffix)) {
          const nextAccount = paying && accountAfterAmount.exec(suffix);
          const separator = paymentSeparator.exec(suffix)?.[1];
          const number = nextAccount?.groups?.number;
          const separateInteger = nextAccount?.groups?.role && separator &&
            (/^\d+$/u.test(number) || (/^[–—]$/u.test(separator) && !number.includes(separator)));
          if (!nextAccount || (!hasCents && !separateInteger)) return value;
        }
        if (!paying && replacesAccount.test(prefix)) return value;
      }
      return withinGroup && !paying ? value : blank(value);
    }).replace(attachedAccountAnnotation, blank);
    for (const match of source.matchAll(noteNumberGroups)) {
      const value = match[0];
      if (value.replace(/\D/g, '').length < 6) continue;
      const start = offset + match.index;
      hits.push({ start, end:start + value.length, value, kind:'personal identifier' });
    }
    // A replacement account can be followed by a second, shorter credential.
    // Scan the full annotation in prose mode while leaving the instruction intact.
    for (const hit of rhsSpans(source, 'annotation', 'bank account number')) {
      hits.push({ ...hit, start: offset + hit.start, end: offset + hit.end });
    }
    return source !== note || hits.length !== before;
  }
  function scanAfterAnnotation(note, offset) {
    const prefix = amountNote.exec(note) || calendarNote.exec(note) || accountCondition.exec(note) || accountDenomination.exec(note);
    if (!prefix) return false;
    // Only the verified amount, date or connective is public. Inspect whatever
    // follows, including a new account or PIN after an otherwise ordinary remark.
    scanAccountNote(note.slice(prefix[0].length), offset + prefix[0].length);
    return true;
  }
  function scanAfterPeriod(note, offset) {
    const boundary = periodBoundary.exec(note);
    if (!boundary) return false;
    let end = boundary[0].length;
    if (boundary[1] === '부터') {
      // A bare "...부터 YYYY-MM-DD까지" is one period. Read any subsequent
      // account instruction independently of its dates.
      const gap = /^[\t\p{Zs}]*/u.exec(note.slice(end))[0];
      const rangeStart = offset + end + gap.length;
      const rangeEnd = dateEnds.get(rangeStart);
      if (rangeEnd !== undefined) {
        const following = note.slice(rangeEnd - offset);
        const weekday = matchingWeekdayLength(text.slice(rangeStart, rangeStart + 10), following);
        const limit = weekday >= 0 && periodBoundary.exec(following.slice(weekday));
        if (limit && limit[1] === '까지') end = rangeEnd - offset + weekday + limit[0].length;
      }
    }
    scanAccountNote(note.slice(end), offset + end);
    return true;
  }
  function scanWeekdayNote(note, offset, mode, label) {
    const weekday = weekdayAnnotation.exec(note);
    if (!weekday) return false;
    // The date can already be redacted or can be the first value on this pass.
    // In both cases only the weekday and a recognized schedule are descriptive.
    let tail = note.slice(weekday[0].length).trimStart();
    if (!tail || /^(?:확인|검토|이체번호)?[\s.,!?。]*$/u.test(tail)) return true;
    if (scanAfterPeriod(tail, offset + note.length - tail.length)) return true;
    const boundary = accountScheduleBoundary(tail);
    if (boundary && scheduleDescription(tail.slice(0, boundary.index))) tail = tail.slice(boundary.end);
    else if (scheduleDescription(tail)) return true;
    const start = offset + note.length - tail.length;
    if (!scanAccountNote(tail, start) && !(tail.includes(MASK) && /^[\p{L}\s.,;!?-]+$/u.test(tail.replaceAll(MASK, ' ')))) {
      for (const hit of rhsSpans(tail, mode, label)) hits.push({ ...hit, start: start + hit.start, end: start + hit.end });
    }
    return true;
  }
  for (const match of text.matchAll(labelledNumber)) {
    const start = match.index + match[0].length;
    let groupStart = start;
    const dateEnd = dateEnds.get(start);
    if (dateEnd !== undefined) {
      const following = text.slice(dateEnd).split(/[\r\n]/u, 1)[0];
      const separator = numberSeparator.exec(following);
      // A date-shaped value following a personal label can itself be the
      // account. A clock or an explicit schedule identifies a calendar entry.
      // An unrelated annotation does not make an account public.
      if (!separator) {
        // We classify the numeric span here, retaining the remainder of the
        // annotation. The generic assignment scanner must not absorb its suffix.
        classifiedNumberStarts.add(start);
        const boundary = accountScheduleBoundary(following);
        const scheduled = isScheduledDate(text.slice(start, start + 10), boundary ? following.slice(0, boundary.index) : following);
        if (dateEnd - start === 10 && !scheduled) {
          hits.push({ start, end: dateEnd, value: text.slice(start, dateEnd), kind: 'personal identifier' });
        }
        if (!scanWeekdayNote(following, dateEnd, 'colon', match[0]) && !scanAfterPeriod(following, dateEnd)) {
          if (boundary && scheduled) {
            scanAccountNote(following.slice(boundary.end), dateEnd + boundary.end);
          }
        }
        continue;
      }
      groupStart = dateEnd + separator[0].length;
    }
    const groups = numberGroups.exec(text.slice(groupStart))[0];
    let end = groupStart + groups.length;
    if (currencyUnit.test(text.slice(end)) && !accountDenomination.test(text.slice(end))) {
      // Find the full amount (including thousands separators) before treating
      // digits on either side of a comma or space as one bank account.
      const boundary = trailingAmount.exec(text.slice(dateEnd ?? start, end));
      let noteStart = boundary ? (dateEnd ?? start) + boundary.index : dateEnd;
      if (noteStart < groupStart) noteStart = dateEnd;
      const prefix = text.slice(start, noteStart ?? start);
      const note = noteStart === undefined ? '' : text.slice(noteStart).split(/[\r\n]/u, 1)[0];
      // Splitting "110 123 456789" before its last group would expose part of
      // an account. Require a standalone number, a complete grouping, or an
      // explicit annotation delimiter before interpreting a group as money.
      const complete = noteStart === dateEnd || /^\d{6,}$/u.test(prefix) ||
        prefix.replace(/\D/g, '').length >= 10 || /^[,;(（][\t\p{Zs}]/u.test(note);
      const amount = amountNote.exec(note);
      const separate = /[,;/（(]/u.test(note.slice(0, note.search(/\d/u))) ||
        (amount && paymentAction.test(note.slice(amount[0].length).trimStart()));
      if (complete && amount && separate) {
        end = noteStart;
        if (end === dateEnd) {
          classifiedNumberStarts.add(start);
          if (end - start === 10) hits.push({ start, end, value:text.slice(start, end), kind:'personal identifier' });
          scanAfterAnnotation(note, end);
          continue;
        }
      }
    }
    if (dateEnd !== undefined && /^[\t\p{Zs}]+$/u.test(text.slice(dateEnd, groupStart)) &&
        /^\d+$/.test(groups) && scheduleUnit.test(text.slice(end))) {
      classifiedNumberStarts.add(start);
      continue;
    }
    // In a note such as ", 3월 5일 개설", the final digit starts a date
    // annotation. Register the complete preceding account for repeated copies.
    if (calendarUnit.test(text.slice(end))) {
      const annotation = trailingNumberGroup.exec(groups);
      if (annotation && calendarNote.test(text.slice(groupStart + annotation.index)) &&
          text.slice(start, groupStart + annotation.index).replace(/\D/g, '').length >= 6) {
        end = groupStart + annotation.index;
      }
    }
    const value = text.slice(start, end);
    const digits = value.replace(/\D/g, '').length;
    if (digits >= 10 || (digits >= 6 && /번호|RRN|SSN|number/i.test(match[0]))) {
      if (scanAfterAnnotation(text.slice(end).split(/[\r\n]/u, 1)[0], end) || end < groupStart + groups.length) classifiedNumberStarts.add(start);
      hits.push({ start, end, value, kind: 'personal identifier' });
    }
  }
  if (!operationalNumber(text, key)) {
    // Replace only protected spans with equal-length non-digits. The scanner
    // can then find a full account *after* a date without merging the two.
    const numberSource = protectedNumbers.replace(compactTimestamp, (value, start) => {
      if (personalLabel.test(text.slice(Math.max(0, start - 64), start))) return value;
      const year = Number(value.slice(0, 4)), month = Number(value.slice(4, 6)), day = Number(value.slice(6, 8));
      return new Date(Date.UTC(year, month - 1, day)).getUTCDate() === day ? blank(value) : value;
    });
    for (const match of numberSource.matchAll(personalNumber)) add(match, match[0], 'personal number');
    for (const match of numberSource.matchAll(groupedNumber)) {
      const digits = match[0].replace(/\D/g, '').length;
      if (digits >= 10 && digits <= 16) add(match, match[0], 'personal number');
    }
  }
  for (const match of text.matchAll(headers)) {
    // Korean cookie notes use the same sentence grammar as other policy notes.
    // A cookie pair or an HTTP header is data, including all attributes.
    if (match[1] !== '쿠키' || match[2].includes('=')) add(match, match[2], 'credential header', match[1]);
  }
  function inspectRhs(start, rhs, mode, label) {
    if ((personalLabel.test(label) || /^(?:bank)?account(?:number|no)?$/iu.test(label.replace(/[\s_.-]/g, ''))) && rhs.startsWith(MASK)) {
      const note = rhs.slice(MASK.length), offset = start + MASK.length;
      if (scanAfterAnnotation(note, offset) || scanAfterPeriod(note, offset) || scanWeekdayNote(note, offset, mode, label)) return;
    }
    for (const hit of rhsSpans(rhs, mode, label)) {
      hits.push({ ...hit, start: start + hit.start, end: start + hit.end });
    }
  }
  for (const match of text.matchAll(topicLabel)) {
    const start = match.index + match[0].length;
    const rhs = text.slice(start).split(/[\r\n]/, 1)[0].trimEnd();
    inspectRhs(start, rhs, 'topic', match[0]);
  }
  for (const match of text.matchAll(assignment)) {
    if (!secretField(match[2])) continue;
    const start = match.index + match[0].length;
    if (classifiedNumberStarts.has(start)) continue;
    const query = /[?&]$/.test(text.slice(0, match.index));
    let value = (query ? /^[^&#\s]+/ : fieldValue).exec(text.slice(start))?.[0];
    if (value && !query && !/^["']/.test(value)) {
      const separator = nextField.exec(value);
      if (separator) value = value.slice(0, separator.index);
    }
    if (value) {
      const mode = query || match[0].includes('=') || /^["'“‘]/u.test(value) ? 'field' : 'colon';
      inspectRhs(start, value, mode, match[2]);
    }
  }
  return hits.filter(hit => {
    if (hit.kind !== 'personal number') return true;
    if (classifiedNumberStarts.has(hit.start)) return false;
    const before = text.slice(Math.max(0, hit.start - 64), hit.start);
    if (personalLabel.test(before)) {
      hit.kind = 'personal identifier';
      return true;
    }
    return !operationalLabel.test(before) && !currencyUnit.test(text.slice(hit.end));
  });
}

function plainObject(value) {
  return value !== null && typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

// Input is plain JSON data. Reject representations JSON would silently erase or coerce.
function children(value) {
  const array = Array.isArray(value);
  if (!array && !plainObject(value)) throw new Error('Expected plain JSON data');
  const keys = Object.keys(value);
  if (!array) keys.sort();
  if (Reflect.ownKeys(value).length !== keys.length + Number(array) ||
      (array && (keys.length !== value.length || keys.some(k => !/^(?:0|[1-9]\d*)$/.test(k) || Number(k) >= value.length)))) {
    throw new Error('Expected JSON properties');
  }
  return keys.map(key => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!Object.hasOwn(descriptor, 'value')) throw new Error('Expected JSON values');
    return [key, descriptor.value];
  });
}

function createSanitizer(input) {
  const literals = new Set();
  const operationalValues = new Set();
  const counts = new Map();
  const visiting = new Set();
  // Imports repeat status labels and field names across thousands of records.
  // Cache only context-specific pattern matches, never masked output or counts.
  const patternCache = new Map();
  function patterns(text, key = '') {
    if (text.length > 256 || key.length > 128) return detect(text, key);
    const cacheKey = JSON.stringify([key, text]);
    const cached = patternCache.get(cacheKey);
    if (cached) return cached;
    const matches = detect(text, key);
    if (patternCache.size < 1024) patternCache.set(cacheKey, matches);
    return matches;
  }
  function remember(value) {
    if (value && value !== MASK) literals.add(value);
  }
  // An authentication record can contain both a token and public descriptive
  // fields. Opaque scalar credentials remain sensitive regardless of their text.
  function fieldMode(key, child, parentMode) {
    const compound = Array.isArray(child) || plainObject(child);
    if (compound && /(?:^|[_ .-])credentials?$/i.test(key)) return 'container';
    if (secretField(key)) return 'secret';
    if (parentMode === 'data' || (!compound && /^(?:type|kind|version|scheme|provider|algorithm|scope|scopes|domain|path|expires|expiresAt|createdAt|updatedAt|name)$/i.test(key))) return 'data';
    return compound ? 'container' : 'secret';
  }
  function rememberHeader(value, key) {
    const setCookie = /set[_ -]?cookie/i.test(key);
    for (const pair of value.matchAll(/(?:^|;)\s*[^=;\s]+=(?:"([^"]+)"|([^;]+))/g)) {
      remember((pair[1] ?? pair[2]).trim());
      // Set-Cookie carries a single cookie followed by public metadata such as Path=/.
      if (setCookie) break;
    }
    const auth = /^(?:Basic|Bearer)\s+(\S+)/i.exec(value);
    if (auth) remember(auth[1]);
  }
  function scan(text, key) {
    for (const hit of patterns(text, key)) {
      const value = unquote(hit.value);
      // A number can be sensitive in one note and an unrelated measurement in
      // another. Only explicit credentials and distinctive token shapes are global.
      if (hit.kind !== 'personal number') remember(value);
      if (hit.kind === 'credential header') rememberHeader(value, hit.header);
    }
  }
  function collect(value, mode = 'data', depth = 0, key = '') {
    if (depth > 128 || visiting.has(value)) throw new Error('Cyclic or excessively nested export data');
    if (value === null || typeof value === 'boolean') return;
    if (typeof value === 'number' && (!Number.isFinite(value) || Object.is(value, -0))) throw new Error('Invalid JSON number');
    if (typeof value === 'string' || typeof value === 'number') {
      if (mode === 'secret' && !emptyMarker.test(String(value).trim())) remember(String(value));
      if (mode === 'data' && operationalNumber(String(value), key)) operationalValues.add(String(value));
      if (/cookie|authorization|쿠키/i.test(key)) rememberHeader(String(value), key);
      scan(String(value), key);
      return;
    }
    visiting.add(value);
    const array = Array.isArray(value);
    for (const [childKey, child] of children(value)) {
      if (!array) scan(childKey);
      const field = array ? key : childKey;
      collect(child, fieldMode(field, child, mode), depth + 1, field);
    }
    visiting.delete(value);
  }
  collect(input);

  // Start with an inexpensive first-character lookup. Use longer prefixes
  // only when many literals share that first character. Short literals get
  // their own length so a prefix match never hides an overlapping match.
  const byFirst = new Map();
  for (const value of literals) {
    let bucket = byFirst.get(value[0]);
    if (!bucket) {
      bucket = [];
      byFirst.set(value[0], bucket);
    }
    bucket.push(value);
  }
  for (const [first, bucket] of byFirst) {
    if (bucket.length < 16) continue;
    const byLength = new Map();
    for (const value of bucket) {
      const length = Math.min(value.length, 32);
      let prefixes = byLength.get(length);
      if (!prefixes) {
        prefixes = new Map();
        byLength.set(length, prefixes);
      }
      const prefix = value.slice(0, length);
      const values = prefixes.get(prefix);
      if (values) values.push(value);
      else prefixes.set(prefix, [value]);
    }
    byFirst.set(first, byLength);
  }
  function mask(text, key) {
    const hits = patterns(text, key).filter(hit => hit.kind !== 'personal number' || !operationalValues.has(hit.value));
    function matchCandidates(start, candidates) {
      for (const value of candidates) {
        if (!text.startsWith(value, start)) continue;
        const end = start + value.length;
        if (value.length < 4) {
          if (wordChar.test(text[start - 1] || '')) continue;
          if (wordChar.test(text[end] || '')) {
            const tail = text.slice(end);
            if (!koreanSuffix.test(tail) || (degreeNounStem.test(value) && metricDescription.test(tail)) ||
                (fieldNounStem.test(value) && fieldLayout.test(tail))) continue;
          }
        }
        hits.push({ start, end, kind: 'repeated credential' });
      }
    }
    if (byFirst.size) {
      for (let start = 0; start < text.length; start++) {
        const bucket = byFirst.get(text[start]);
        if (text[start] === '[' && text.startsWith(MASK, start)) {
          start += MASK.length - 1;
          continue;
        }
        if (!bucket) continue;
        if (Array.isArray(bucket)) {
          matchCandidates(start, bucket);
          continue;
        }
        for (const [length, prefixes] of bucket) {
          const candidates = prefixes.get(text.slice(start, start + length));
          if (candidates) matchCandidates(start, candidates);
        }
      }
    }
    hits.sort((a, b) => a.start - b.start || b.end - a.end);
    let output = '', cursor = 0;
    for (let index = 0; index < hits.length;) {
      const hit = hits[index++];
      let end = hit.end;
      while (index < hits.length && hits[index].start < end) end = Math.max(end, hits[index++].end);
      output += text.slice(cursor, hit.start) + MASK;
      counts.set(hit.kind, (counts.get(hit.kind) ?? 0) + 1);
      cursor = end;
    }
    return output + text.slice(cursor);
  }
  function sanitize(value, field = '', mode = 'data') {
    if (mode === 'secret' && value !== null && value !== '' && value !== MASK) {
      counts.set('credential field', (counts.get('credential field') ?? 0) + 1);
      return MASK;
    }
    if (typeof value === 'string') return mask(value, field);
    if (typeof value === 'number') return mask(String(value), field) === String(value) ? value : MASK;
    if (value === null || typeof value === 'boolean') return value;
    if (Array.isArray(value)) return value.map(item => sanitize(item, field, fieldMode(field, item, mode)));
    const result = Object.create(null);
    const entries = children(value);
    const reserved = new Set(entries.map(([key]) => key));
    for (const [key, child] of entries) {
      const clean = mask(key);
      let name = clean, suffix = 2;
      while (Object.hasOwn(result, name) || (clean !== key && reserved.has(name))) name = clean + ' (' + suffix++ + ')';
      result[name] = sanitize(child, key, fieldMode(key, child, mode));
    }
    return result;
  }
  function report() {
    return {
      redactedCount: [...counts.values()].reduce((sum, n) => sum + n, 0),
      warnings: [...counts.keys()].sort().map(kind => kind + ': ' + counts.get(kind)),
    };
  }
  return { sanitize, mask, report };
}


const manifestText = manifest => JSON.stringify(manifest, null, 2) + '\n';
function makeManifest(target, files) {
  return {
    version: 1, target,
    files: Object.keys(files).sort().map(name => ({
      path: name, bytes: Buffer.byteLength(files[name]), sha256: digest(files[name]),
    })),
  };
}

function managed(lines) {
  return [START, ...lines, END, ''].join('\n');
}

// Use a separate destination for each target; both formats own export-manifest.json.
// Six optional JSON fields preserve arrays,
// objects, line breaks and missing vs. null. Reference paths never contain user input.
function prepare(input, options) {
  if (!plainObject(input) || Object.keys(input).some(key => !sections.some(([field]) => key === field))) {
    throw new Error('Unsupported export input fields');
  }
  const { target, root, refs } = layout(options);
  const sanitizer = createSanitizer(input);
  const files = {};
  const links = [];
  const inline = [];
  // Codex loads AGENTS.md at startup. Keep small, complete sections usable
  // even in a session without file-reading tools. Leave room for user prose.
  for (const [index, [key, , title]] of sections.entries()) {
    const section = Object.hasOwn(input, key) ? { [key]: sanitizer.sanitize(input[key]) } : {};
    // Escaping '<' inside JSON strings keeps user-supplied marker lines inert.
    const json = JSON.stringify(section, null, 2).replace(/</g, '\\u003c');
    files[refs[index]] = managed(['# ' + title, '', '~~~json', json, '~~~']);
    links.push('- [' + title + '](' + refs[index] + ')');
    if (target === 'codex' && Object.hasOwn(input, key)) {
      inline.push(['','## ' + title, '', '~~~json', json, '~~~'].join('\n'));
    }
  }
  function renderRoot(newline) {
    let remaining = 8 * 1024;
    const selected = inline.filter(block => {
      const bytes = Buffer.byteLength(('\n' + block).replace(/\n/g, newline));
      if (bytes > remaining) return false;
      remaining -= bytes;
      return true;
    });
    return managed(['# 솔리오에서 이어 할 일', '', '작업을 시작할 때 아래 자료에서 목표와 지침을 확인하세요.', '', ...links, ...selected]);
  }
  files[root] = renderRoot('\n');
  const manifest = makeManifest(target, files);
  files[MANIFEST] = manifestText(manifest);
  return { bundle: { files, manifest, report: sanitizer.report() }, sanitizer, renderRoot };
}

function buildExportBundle(input, options) {
  return prepare(input, options).bundle;
}

function verifyReproducibility(input, options) {
  const first = buildExportBundle(input, options);
  const second = buildExportBundle(input, options);
  return JSON.stringify(first) === JSON.stringify(second);
}

// One helper owns directory handles for the lifetime of one publication or verification.
// Only the fixed program is encoded on the command line. Paths and bytes travel as JSON on stdin.
function windowsPublicationCommand() {
  const systemRoot = process.env.SystemRoot || 'C:\\Windows';
  if (!path.win32.isAbsolute(systemRoot)) throw new Error('Invalid Windows system directory');
  const command = path.win32.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
try {
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using Microsoft.Win32.SafeHandles;

public static class SolioPublication {
    const uint ReadAttributes = 0x80, GenericRead = 0x80000000;
    const uint ShareRead = 1, ShareAll = 7, OpenExisting = 3;
    const uint NoFollow = 0x00200000, DirectoryHandle = 0x02000000;
    const uint DirectoryBit = 0x10, ReparseBit = 0x400;
    static readonly Dictionary<string,SafeFileHandle> Pins =
        new Dictionary<string,SafeFileHandle>(StringComparer.OrdinalIgnoreCase);
    static readonly Dictionary<string,FileStream> Anchors =
        new Dictionary<string,FileStream>(StringComparer.OrdinalIgnoreCase);
    static readonly HashSet<string> SharedParents = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

    [StructLayout(LayoutKind.Sequential)]
    struct Info {
        public uint Attributes;
        public System.Runtime.InteropServices.ComTypes.FILETIME Creation, Access, Write;
        public uint Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
    }
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
    static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security,
        uint disposition, uint flags, IntPtr template);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool GetFileInformationByHandle(SafeFileHandle file, out Info info);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool SetFileInformationByHandle(SafeFileHandle file, int kind, ref byte flag, uint size);
    [DllImport("advapi32.dll", SetLastError=true)]
    static extern bool SetKernelObjectSecurity(SafeFileHandle file, uint fields, byte[] descriptor);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
    static extern uint GetFinalPathNameByHandleW(SafeFileHandle file, StringBuilder output, uint count, uint flags);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
    static extern bool CreateDirectoryW(string path, IntPtr security);
    [StructLayout(LayoutKind.Sequential)]
    struct SecurityAttributes {
        public int Size;
        public IntPtr Descriptor;
        public int Inherit;
    }
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
    static extern bool CreateDirectoryW(string path, ref SecurityAttributes security);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
    static extern bool CreateHardLinkW(string destination, string existing, IntPtr security);

    static Exception Failure(int error) {
        switch (error) {
        case 2: case 3: return new IOException("ENOENT");
        case 5: return new IOException("EACCES");
        case 32: case 33: return new IOException("EBUSY");
        case 80: case 183: return new IOException("EEXIST");
        default: return new IOException("WINDOWS_IO");
        }
    }
    static string Absolute(string input) {
        if (String.IsNullOrEmpty(input) || input.Length < 3 ||
            input[1] != ':' || (input[2] != '\\' && input[2] != '/') ||
            input.Substring(2).IndexOf(':') >= 0)
            throw new IOException("UNSAFE_EXPORT_PATH");
        string full = Path.GetFullPath(input);
        foreach (string part in input.Substring(3).Split('\\', '/')) {
            if (part == "." || part == ".." || part.EndsWith(".") || part.EndsWith(" "))
                throw new IOException("UNSAFE_EXPORT_PATH");
        }
        string root = Path.GetPathRoot(full);
        return full.Length > root.Length ? full.TrimEnd('\\') : root;
    }
    // The final component is opened as the reparse point itself. Inspect attributes
    // from that handle; a second stat by path could describe another object.
    static SafeFileHandle Open(string name, uint access, uint share, bool directory, bool missingOK) {
        SafeFileHandle handle = CreateFileW(name, access, share, IntPtr.Zero,
            OpenExisting, NoFollow | DirectoryHandle, IntPtr.Zero);
        if (handle.IsInvalid) {
            int error = Marshal.GetLastWin32Error();
            handle.Dispose();
            if (missingOK && (error == 2 || error == 3)) return null;
            throw Failure(error);
        }
        try {
            Info info;
            if (!GetFileInformationByHandle(handle, out info)) throw Failure(Marshal.GetLastWin32Error());
            if ((info.Attributes & ReparseBit) != 0 || ((info.Attributes & DirectoryBit) != 0) != directory)
                throw new IOException("UNSAFE_EXPORT_PATH");
            return handle;
        } catch { handle.Dispose(); throw; }
    }
    static void PinOne(string directory, bool create) {
        if (Pins.ContainsKey(directory)) return;
        // Attribute-only opens are exempt from Windows share checks. Request
        // directory list access so denying DELETE/WRITE actually pins the entry.
        var handle = Open(directory, 1 | ReadAttributes, ShareRead, true, create);
        if (handle == null) {
            // The parent is already pinned; this creates exactly one component.
            if (!CreateDirectoryW(directory, IntPtr.Zero)) {
                int error = Marshal.GetLastWin32Error();
                if (error != 183) throw Failure(error);
            }
            handle = Open(directory, 1 | ReadAttributes, ShareRead, true, false);
        }
        Pins.Add(directory, handle);
    }
    static void AllowSiblingWrites(string directory) {
        if (SharedParents.Contains(directory)) return;
        // The caller already owns a nondeletable child. Its parent cannot become
        // empty, so keeping DELETE denied is enough to hold its name and identity.
        var next = Open(directory, 1 | ReadAttributes, ShareRead | 2, true, false);
        var original = Pins[directory];
        Pins[directory] = next;
        SharedParents.Add(directory);
        original.Dispose();
    }
    public static void Pin(string directory, bool create) {
        string full = Absolute(directory), current = Path.GetPathRoot(full);
        PinOne(current, false);
        foreach (string part in full.Substring(current.Length).Split(new char[]{'\\'}, StringSplitOptions.RemoveEmptyEntries)) {
            string parent = current;
            current = Path.Combine(current, part);
            PinOne(current, create);
            AllowSiblingWrites(parent);
        }
    }
    static string Leaf(string file) {
        string full = Absolute(file), parent = Path.GetDirectoryName(full);
        if (String.IsNullOrEmpty(parent)) throw new IOException("UNSAFE_EXPORT_PATH");
        Pin(parent, false);
        return full;
    }
    static string FinalPath(SafeFileHandle file, uint volumeFormat = 0) {
        var name = new StringBuilder(512);
        uint count = GetFinalPathNameByHandleW(file, name, (uint)name.Capacity, volumeFormat);
        if (count >= name.Capacity) {
            name = new StringBuilder(checked((int)count + 1));
            count = GetFinalPathNameByHandleW(file, name, (uint)name.Capacity, volumeFormat);
        }
        if (count == 0) throw Failure(Marshal.GetLastWin32Error());
        string actual = name.ToString();
        if (actual.StartsWith(@"\\?\UNC\", StringComparison.OrdinalIgnoreCase))
            throw new IOException("UNSAFE_EXPORT_PATH");
        if (actual.StartsWith(@"\\?\")) actual = actual.Substring(4);
        return actual;
    }
    static bool ContainsDirectory(string parent, string child) {
        return (child.TrimEnd('\\') + "\\").StartsWith(parent.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase);
    }
    static void CheckRecoveryLocation(string root, string candidate) {
        int end = root.IndexOf('}');
        if (!root.StartsWith("Volume{", StringComparison.OrdinalIgnoreCase) || end < 0)
            throw new IOException("UNSAFE_EXPORT_PATH");
        if (!candidate.StartsWith(root.Substring(0, end + 1) + "\\", StringComparison.OrdinalIgnoreCase))
            throw new IOException("EXDEV");
        if (ContainsDirectory(root, candidate) || ContainsDirectory(candidate, root))
            throw new IOException("UNSAFE_EXPORT_PATH");
    }
    static void CreatePrivateDirectory(string directory, SecurityIdentifier user, bool reuse) {
        var acl = new DirectorySecurity();
        acl.SetAccessRuleProtection(true, false);
        acl.SetOwner(user);
        acl.AddAccessRule(new FileSystemAccessRule(user, FileSystemRights.FullControl,
            InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
        var bytes = GCHandle.Alloc(acl.GetSecurityDescriptorBinaryForm(), GCHandleType.Pinned);
        try {
            var security = new SecurityAttributes { Size = Marshal.SizeOf(typeof(SecurityAttributes)), Descriptor = bytes.AddrOfPinnedObject() };
            if (!CreateDirectoryW(directory, ref security)) {
                int error = Marshal.GetLastWin32Error();
                if (!reuse || error != 183) throw Failure(error);
            }
        } finally { bytes.Free(); }
        PinOne(directory, false);
        AllowSiblingWrites(Path.GetDirectoryName(directory));
        var actual = Directory.GetAccessControl(directory, AccessControlSections.Access | AccessControlSections.Owner);
        var raw = new RawSecurityDescriptor(actual.GetSecurityDescriptorBinaryForm(), 0);
        if (!user.Equals(raw.Owner) || raw.DiscretionaryAcl == null || !actual.AreAccessRulesProtected)
            throw new IOException("EACCES");
        foreach (GenericAce entry in raw.DiscretionaryAcl) {
            var ace = entry as CommonAce;
            if (ace == null || ace.AceQualifier != AceQualifier.AccessAllowed || ace.IsCallback)
                throw new IOException("EACCES");
            var sid = ace.SecurityIdentifier;
            if (!(sid.Equals(user) || sid.IsWellKnown(WellKnownSidType.LocalSystemSid) ||
                sid.IsWellKnown(WellKnownSidType.BuiltinAdministratorsSid))) throw new IOException("EACCES");
        }
    }
    static readonly HashSet<string> RecoveryTransactions = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    public static void Recovery(string directory, string transaction, string root) {
        directory = Absolute(directory); transaction = Absolute(transaction); root = Absolute(root);
        string parent = Path.GetDirectoryName(directory), name = Path.GetFileName(transaction);
        Guid id;
        if (String.IsNullOrEmpty(parent) || !String.Equals(Path.GetDirectoryName(transaction), directory, StringComparison.OrdinalIgnoreCase) ||
            !name.StartsWith("export-", StringComparison.Ordinal) || !Guid.TryParseExact(name.Substring(7), "D", out id))
            throw new IOException("UNSAFE_EXPORT_PATH");
        Pin(root, false); Pin(parent, false);
        string actualRoot = FinalPath(Pins[root], 1);
        CheckRecoveryLocation(actualRoot, Path.Combine(FinalPath(Pins[parent], 1), Path.GetFileName(directory)));
        using (var identity = WindowsIdentity.GetCurrent()) {
            CreatePrivateDirectory(directory, identity.User, true);
            CheckRecoveryLocation(actualRoot, FinalPath(Pins[directory], 1));
            CreatePrivateDirectory(transaction, identity.User, false);
        }
        RecoveryTransactions.Add(transaction);
    }
    public static string RetainPrivate(string file, string transaction) {
        file = Absolute(file); transaction = Absolute(transaction);
        if (!RecoveryTransactions.Contains(transaction) ||
            !String.Equals(Path.GetDirectoryName(file), transaction, StringComparison.OrdinalIgnoreCase))
            throw new IOException("UNSAFE_EXPORT_PATH");
        file = WritableLeaf(file);
        // Seal the displaced object's DACL only after deciding that it will
        // never be restored. Do not alter the ACL of another hard-link name.
        try {
            using (var handle = Open(file, 0x40000 | GenericRead, ShareRead, false, false)) {
                Info info;
                if (!GetFileInformationByHandle(handle, out info)) throw Failure(Marshal.GetLastWin32Error());
                if (info.Links == 1) {
                    var acl = new FileSecurity();
                    acl.SetAccessRuleProtection(true, false);
                    using (var identity = WindowsIdentity.GetCurrent()) {
                        var owner = File.GetAccessControl(file, AccessControlSections.Owner).GetOwner(typeof(SecurityIdentifier));
                        if (identity.User.Equals(owner)) {
                            acl.AddAccessRule(new FileSystemAccessRule(identity.User, FileSystemRights.FullControl, AccessControlType.Allow));
                            if (!SetKernelObjectSecurity(handle, 0x80000004, acl.GetSecurityDescriptorBinaryForm()))
                                throw Failure(Marshal.GetLastWin32Error());
                            return file;
                        }
                    }
                }
            }
        } catch (IOException error) { if (error.Message != "EACCES") throw; }
        // For a foreign owner or another link, copy the bytes while holding a
        // deny-write, deny-delete handle. Unlink only this name, by handle, once
        // its private copy is durable. Existing writers cause a sharing error.
        string copy = Path.Combine(transaction, ".solio-private-" + Guid.NewGuid().ToString("N") + ".bak");
        using (var source = Open(file, GenericRead | 0x10000, ShareRead, false, false))
        using (var input = new FileStream(source, FileAccess.Read))
        using (var output = new FileStream(copy, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
            try {
                input.CopyTo(output); output.Flush(true);
                byte remove = 1;
                if (!SetFileInformationByHandle(source, 4, ref remove, 1)) throw Failure(Marshal.GetLastWin32Error());
            } catch { output.Dispose(); File.Delete(copy); throw; }
        }
        return copy;
    }
    static void ConfirmPath(SafeFileHandle file, string expected) {
        // Both paths come from handles. A selected ancestor may have been opened
        // through an 8.3 name or a local SUBST drive.
        string parent = FinalPath(Pins[Path.GetDirectoryName(expected)]);
        string canonical = Path.Combine(parent, Path.GetFileName(expected));
        if (!String.Equals(FinalPath(file), canonical, StringComparison.OrdinalIgnoreCase))
            throw new IOException("UNSAFE_EXPORT_PATH");
    }
    static string WritableLeaf(string file) {
        string full = Leaf(file), parent = Path.GetDirectoryName(full);
        if (SharedParents.Contains(parent)) return full;
        // Hard-link and replace operations need directory write-sharing. First pin
        // a child against removal while the original directory still denies writes.
        // A nonempty NTFS directory cannot become a junction. Overlap directory
        // handles so the directory can never be renamed while changing share mode.
        string anchor = Path.Combine(parent, ".solio-pin-" + Guid.NewGuid().ToString("N") + ".tmp");
        var guard = new FileStream(anchor, FileMode.CreateNew, FileAccess.ReadWrite,
            FileShare.Read, 4096, FileOptions.DeleteOnClose);
        try {
            ConfirmPath(guard.SafeFileHandle, anchor);
            AllowSiblingWrites(parent);
            Anchors.Add(parent, guard);
        } catch { guard.Dispose(); throw; }
        return full;
    }
    static void Regular(string file) {
        using (Open(file, ReadAttributes, ShareAll, false, false)) {}
    }
    static void Absent(string file) {
        using (var existing = Open(file, ReadAttributes, ShareAll, false, true)) {
            if (existing != null) throw new IOException("EEXIST");
        }
    }
    public static string Read(string file) {
        using (var handle = Open(Leaf(file), GenericRead, ShareRead, false, true)) {
            if (handle == null) return null;
            using (var stream = new FileStream(handle, FileAccess.Read))
            using (var buffer = new MemoryStream()) {
                stream.CopyTo(buffer);
                return Convert.ToBase64String(buffer.ToArray());
            }
        }
    }
    public static void Stage(string file, string data) {
        byte[] bytes = Convert.FromBase64String(data);
        file = Leaf(file);
        // Request DELETE when exclusively creating this file, so an error can
        // discard this exact object by handle without reopening its pathname.
        using (var handle = CreateFileW(file, 0x40000000 | 0x10000, 0, IntPtr.Zero, 1, NoFollow, IntPtr.Zero)) {
            if (handle.IsInvalid) throw Failure(Marshal.GetLastWin32Error());
            using (var stream = new FileStream(handle, FileAccess.Write)) {
                try {
                    ConfirmPath(handle, file);
                    stream.Write(bytes, 0, bytes.Length);
                    stream.Flush(true);
                } catch {
                    byte deleteFile = 1;
                    if (!SetFileInformationByHandle(handle, 4, ref deleteFile, 1))
                        throw Failure(Marshal.GetLastWin32Error());
                    throw;
                }
            }
        }
    }
    public static void Install(string file, string tmp) {
        file = WritableLeaf(file); tmp = Leaf(tmp);
        Regular(tmp);
        if (!CreateHardLinkW(file, tmp, IntPtr.Zero)) throw Failure(Marshal.GetLastWin32Error());
    }
    public static void Replace(string file, string tmp, string backup) {
        file = WritableLeaf(file); tmp = Leaf(tmp); backup = WritableLeaf(backup);
        Regular(tmp); Regular(file); Absent(backup);
        File.Replace(tmp, file, backup, false);
    }
    public static void Drop(string file, string backup) {
        file = WritableLeaf(file); backup = WritableLeaf(backup);
        Regular(file);
        // File.Move on .NET Framework never overwrites an existing backup.
        File.Move(file, backup);
    }
    public static void Unlink(string file) {
        file = WritableLeaf(file);
        using (var handle = Open(file, ReadAttributes, ShareAll, false, true)) {
            if (handle == null) return;
        }
        File.Delete(file);
    }
    public static void Release() {
        foreach (var guard in Anchors.Values) guard.Dispose();
        Anchors.Clear();
        foreach (var handle in Pins.Values) handle.Dispose();
        Pins.Clear();
        SharedParents.Clear();
    }
}
'@
} catch { exit 1 }
try {
  while ($null -ne ($line = [Console]::ReadLine())) {
    try {
      $request = ConvertFrom-Json -InputObject $line
      $response = @{ok=$true}
      switch -CaseSensitive -Exact ($request.op) {
        'pin'     { [SolioPublication]::Pin($request.dir, $request.create -eq $true) }
        'recovery' { [SolioPublication]::Recovery($request.dir, $request.subdir, $request.root) }
        'retainPrivate' { $response.file = [SolioPublication]::RetainPrivate($request.file, $request.subdir) }
        'read'    { $response.data = [SolioPublication]::Read($request.file) }
        'stage'   { [SolioPublication]::Stage($request.file, $request.data) }
        'install' { [SolioPublication]::Install($request.file, $request.tmp) }
        'replace' { [SolioPublication]::Replace($request.file, $request.tmp, $request.backup) }
        'restore' { [SolioPublication]::Replace($request.file, $request.tmp, $request.backup) }
        'drop'    { [SolioPublication]::Drop($request.file, $request.backup) }
        'unlink'  { [SolioPublication]::Unlink($request.file) }
        default   { throw 'INVALID_REQUEST' }
      }
    } catch {
      $reason = $_.Exception.GetBaseException()
      $code = $reason.Message
      if ($code -notin @('ENOENT','EACCES','EBUSY','EEXIST','EXDEV','UNSAFE_EXPORT_PATH','INVALID_REQUEST')) {
        $code = switch ($reason.HResult -band 65535) {
          2 { 'ENOENT' }; 3 { 'ENOENT' }; 5 { 'EACCES' }; 32 { 'EBUSY' }; 33 { 'EBUSY' }
          80 { 'EEXIST' }; 183 { 'EEXIST' }; default { 'WINDOWS_IO' }
        }
      }
      $response = @{ok=$false;code=$code}
    }
    [Console]::WriteLine((ConvertTo-Json -InputObject $response -Compress))
  }
} finally { [SolioPublication]::Release() }
`;
  // Bind the first private stdin frame to this exact program. Subsequent frames
  // contain only RPC data. A large native helper never approaches CreateProcess's
  // command-line limit, and changing a frame cannot turn user input into code.
  const loader = [
    "$ErrorActionPreference='Stop'",
    "[Console]::InputEncoding=[Text.UTF8Encoding]::new($false,$true)",
    "$boot=ConvertFrom-Json -InputObject ([Console]::ReadLine())",
    "if($boot.op -cne 'boot' -or $boot.script -isnot [string]){exit 1}",
    "$sha=[Security.Cryptography.SHA256]::Create()",
    "$hash=[BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($boot.script))).Replace('-','').ToLowerInvariant()",
    "$sha.Dispose()",
    "if($hash -cne '" + digest(script) + "'){exit 1}",
    "& ([ScriptBlock]::Create($boot.script))",
  ].join(';');
  return { command, args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', loader], bootstrap: script };
}

function destination(directory) {
  if (typeof directory !== 'string' || !directory.trim() || directory.includes('\0') ||
      directory.split(/[\\/]/).includes('..') || /^[a-z]:(?![\\/])/i.test(directory) || /^[/\\]{2}[?.][/\\]/.test(directory)) {
    throw new Error('Unsafe export directory');
  }
  const absolute = path.resolve(directory);
  const root = path.parse(absolute).root;
  const parts = absolute.slice(root.length).split(path.sep);
  if (absolute === root || parts.some(part => /[:<>|"?*\\]|[. ]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) {
    throw new Error('Unsafe export directory');
  }
  return absolute;
}

// Node 24 has no renameat2 flags. The entire Linux helper is this static ELF64
// with two syscalls: renameat2(3, argv[1], 4, argv[2], fixedFlag); exit(-result).
// There is no interpreter, dynamic linker, stack execution, libc or build step.
// Atomic replacement/rollback supports Linux little-endian x64 and arm64.
// Other architectures, including 32-bit Linux, fail closed on those operations.
function linuxRenameExecutable(arch, flag) {
  if (![1, 2].includes(flag) || !['x64', 'arm64'].includes(arch)) {
    throw Object.assign(new Error('Unsupported Linux rename ABI'), { code: 'ENOTSUP' });
  }
  let code;
  if (arch === 'x64') {
    code = Buffer.from([
      0xbf, 3, 0, 0, 0,                  // mov edi, 3           (old dirfd)
      0x48, 0x8b, 0x74, 0x24, 0x10,      // mov rsi, [rsp+16]    (argv[1])
      0xba, 4, 0, 0, 0,                  // mov edx, 4           (new dirfd)
      0x4c, 0x8b, 0x54, 0x24, 0x18,      // mov r10, [rsp+24]    (argv[2])
      0x41, 0xb8, flag, 0, 0, 0,         // mov r8d, flag
      0xb8, 0x3c, 1, 0, 0, 0x0f, 0x05,  // mov eax, 316; syscall (renameat2)
      0xf7, 0xd8, 0x89, 0xc7,            // neg eax; mov edi, eax
      0xb8, 60, 0, 0, 0, 0x0f, 0x05,    // mov eax, 60; syscall (exit)
    ]);
  } else {
    const mov = (register, immediate) => (0xd2800000 | (immediate << 5) | register) >>> 0;
    const words = [
      mov(0, 3), 0xf9400be1,             // mov x0,#3; ldr x1,[sp,#16]
      mov(2, 4), 0xf9400fe3,             // mov x2,#4; ldr x3,[sp,#24]
      mov(4, flag), mov(8, 276), 0xd4000001, // mov x4,#flag; mov x8,#renameat2; svc 0
      0xcb0003e0, mov(8, 93), 0xd4000001,   // neg x0,x0; mov x8,#exit; svc 0
    ];
    code = Buffer.alloc(words.length * 4);
    words.forEach((word, i) => code.writeUInt32LE(word, i * 4));
  }
  const headerSize = 64, segmentSize = 56, entry = headerSize + 2 * segmentSize;
  const image = Buffer.alloc(entry + code.length);
  image.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1]); // ELF64 little-endian, System V ABI
  image.writeUInt16LE(3, 16);                     // ET_DYN: position-independent
  image.writeUInt16LE(arch === 'x64' ? 62 : 183, 18);
  image.writeUInt32LE(1, 20);
  image.writeBigUInt64LE(BigInt(entry), 24);
  image.writeBigUInt64LE(BigInt(headerSize), 32);
  image.writeUInt16LE(headerSize, 52);
  image.writeUInt16LE(segmentSize, 54);
  image.writeUInt16LE(2, 56);
  image.writeUInt32LE(1, 64);                     // PT_LOAD spanning the entire image
  image.writeUInt32LE(5, 68);                     // PF_R | PF_X
  image.writeBigUInt64LE(BigInt(image.length), 96);
  image.writeBigUInt64LE(BigInt(image.length), 104);
  image.writeBigUInt64LE(65536n, 112);
  image.writeUInt32LE(0x6474e551, 120);           // PT_GNU_STACK
  image.writeUInt32LE(6, 124);                    // PF_R | PF_W
  code.copy(image, entry);
  return image;
}

// Execute only the exact verified image, with two pinned directory fds and two
// basenames. The private scratch file contains no document content or paths.
async function runLinuxRename(directoryHandle, fromName, toName, flag, targetHandle = directoryHandle) {
  const { constants } = require('node:fs');
  const os = require('node:os');
  const { getSystemErrorName } = require('node:util');
  for (const name of [fromName, toName]) {
    if (!name || name === '.' || name === '..' || name.includes('/') || name.includes('\0')) throw new Error('Unsafe rename');
  }
  const image = linuxRenameExecutable(process.arch, flag);
  function checkExit([status, signal]) {
    if (status === 0) return;
    // A signalled process may have committed. Never retry an ambiguous rename.
    const code = !signal && status > 0 ? getSystemErrorName(-status) : 'EIO';
    throw Object.assign(new Error('Linux atomic rename failed'), { code });
  }
  const candidates = new Set([os.tmpdir(), process.env.XDG_RUNTIME_DIR, process.env.XDG_CACHE_HOME,
    path.join(os.homedir(), '.cache'), os.homedir()].filter(dir => dir && path.isAbsolute(dir)));
  let setupError;
  for (const base of candidates) {
    let scratchDir, scratchHandle, executable, imagePath, result;
    try {
      scratchDir = await fs.mkdtemp(path.join(base, '.solio-rename-'));
      scratchHandle = await fs.open(scratchDir, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
      const dirInfo = await scratchHandle.stat();
      if (dirInfo.uid !== process.geteuid() || (dirInfo.mode & 0o077)) throw new Error('Unsafe helper directory');
      const freshPath = '/proc/self/fd/' + scratchHandle.fd + '/rename';
      const writer = await fs.open(freshPath, 'wx', 0o500);
      imagePath = freshPath;
      try {
        await writer.writeFile(image);
        await writer.chmod(0o500);
        executable = await fs.open(imagePath, constants.O_RDONLY | constants.O_NOFOLLOW);
        if (!(await executable.readFile()).equals(image)) throw new Error('Invalid helper image');
      } finally { await writer.close(); }
      await fs.unlink(imagePath);
      imagePath = null;
      // Kernel resolves descriptor 5 after libuv maps both inherited dirfds.
      // Losing execute permission (for example on noexec /tmp) is a setup
      // error; only that case is retried in an executable per-user location.
      const child = spawn('/proc/self/fd/5', [fromName, toName], {
        stdio: ['ignore', 'ignore', 'ignore', directoryHandle.fd, targetHandle.fd, executable.fd], env: {},
      });
      result = await once(child, 'close');
    } catch (error) {
      if (!['EACCES', 'EPERM', 'ENOENT', 'EROFS'].includes(error.code)) throw error;
      setupError = error;
      continue;
    } finally {
      if (imagePath) await fs.unlink(imagePath).catch(() => {});
      if (executable) await executable.close();
      if (scratchHandle) await scratchHandle.close();
      if (scratchDir) await fs.rmdir(scratchDir).catch(() => {});
    }
    return checkExit(result);
  }
  // All writable locations can be mounted noexec. A system-installed Perl
  // can issue the same renameat2 on the inherited dirfd without creating or
  // executing a file on such a mount. There is no PATH lookup or shell.
  const syscallNumber = process.arch === 'x64' ? 316 : 276;
  const script = 'use strict; my ($from, $to) = @ARGV; exit(syscall(' +
    syscallNumber + ', 3, $from, 4, $to, ' + flag + ') < 0 ? 0+$! : 0);';
  let result;
  try {
    const child = spawn('/usr/bin/perl', ['-e', script, '--', fromName, toName], {
      stdio: ['ignore', 'ignore', 'ignore', directoryHandle.fd, targetHandle.fd], env: {},
    });
    result = await once(child, 'close');
  } catch (error) {
    throw Object.assign(new Error('No executable location or system rename helper available', {
      cause: setupError || error,
    }), { code: 'EACCES' });
  }
  return checkExit(result);
}

async function linuxPublicationIO(directory, create, action) {
  const { constants } = require('node:fs');
  const dirFlags = constants.O_DIRECTORY | constants.O_RDONLY | constants.O_NOFOLLOW;
  const pins = new Map();
  const stats = { bigint: true };
  const same = (a, b) => a.dev === b.dev && a.ino === b.ino;
  const fail = code => { throw Object.assign(new Error('Unsafe or changed export entry'), { code }); };
  const procName = (handle, name) => '/proc/self/fd/' + handle.fd + '/' + name;
  async function pin(dir, make) {
    if (!path.isAbsolute(dir) || path.normalize(dir) !== dir) fail('UNSAFE_ENTRY');
    let current = '/';
    for (const part of dir.split('/').filter(Boolean)) {
      const parent = pins.get(current);
      const childName = procName(parent, part);
      current = path.join(current, part);
      if (pins.has(current)) {
        if (!same(await fs.lstat(childName, stats), await pins.get(current).stat(stats))) fail('ESTALE');
        continue;
      }
      let child;
      try { child = await fs.open(childName, dirFlags); }
      catch (error) {
        if (error.code !== 'ENOENT' || !make) throw error;
        try { await fs.mkdir(childName, { mode: 0o700 }); await parent.sync(); }
        catch (mkdirError) { if (mkdirError.code !== 'EEXIST') throw mkdirError; }
        child = await fs.open(childName, dirFlags);
      }
      pins.set(current, child);
    }
  }
  async function entry(filename) {
    if (!path.isAbsolute(filename) || path.normalize(filename) !== filename) fail('UNSAFE_ENTRY');
    const dir = path.dirname(filename), name = path.basename(filename);
    const handle = pins.get(dir);
    if (!name || !handle) fail('UNSAFE_ENTRY');
    await pin(dir, false);
    return { handle, name, anchored: procName(handle, name) };
  }
  async function regular(file) {
    const info = await fs.lstat(file.anchored, stats);
    if (!info.isFile()) fail('UNSAFE_ENTRY');
    return info;
  }
  async function read(filename) {
    const file = await entry(filename);
    let first, handle;
    try {
      first = await regular(file);
      handle = await fs.open(file.anchored, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    try {
      const before = await handle.stat(stats);
      if (!before.isFile() || !same(first, before)) fail('ESTALE');
      const bytes = await handle.readFile();
      const after = await regular(file);
      if (!same(before, after) || before.size !== BigInt(bytes.length) || before.size !== after.size ||
          before.mtimeNs !== after.mtimeNs || before.ctimeNs !== after.ctimeNs) fail('ESTALE');
      await pin(path.dirname(filename), false);
      return bytes;
    } finally { await handle.close(); }
  }
  async function link(source, target) {
    const expected = await regular(source);
    await fs.link(source.anchored, target.anchored);
    const linked = await regular(target);
    if (!same(expected, linked)) fail('ESTALE');
    return linked;
  }
  async function prepareRecovery({ dir, subdir, root }) {
    const parent = path.dirname(dir);
    await pin(parent, false);
    const rootHandle = pins.get(root);
    const rootStat = await rootHandle.stat(stats);
    async function mountId(handle) {
      const info = await fs.readFile('/proc/self/fdinfo/' + handle.fd, 'utf8');
      const match = /^mnt_id:\s*(\d+)$/m.exec(info);
      if (!match) fail('UNSAFE_ENTRY');
      return match[1];
    }
    const rootMount = await mountId(rootHandle);
    const ensureDevice = async handle => {
      if ((await handle.stat(stats)).dev !== rootStat.dev || await mountId(handle) !== rootMount) fail('EXDEV');
    };
    await ensureDevice(pins.get(parent));
    async function rejectAncestor(directory, ancestorStat) {
      for (let current = directory; ; current = path.dirname(current)) {
        if (same(await pins.get(current).stat(stats), ancestorStat)) fail('UNSAFE_ENTRY');
        if (current === '/') break;
      }
    }
    await rejectAncestor(parent, rootStat);
    for (const current of [dir, subdir]) {
      if (current === subdir) {
        // A fresh random transaction isolates this call from other exports.
        const parentHandle = pins.get(dir);
        await fs.mkdir(procName(parentHandle, path.basename(subdir)), { mode: 0o700 });
        await parentHandle.sync();
      }
      await pin(current, current === dir);
      const handle = pins.get(current);
      const info = await handle.stat(stats);
      if (info.uid !== BigInt(process.geteuid()) || (info.mode & 0o077n)) fail('UNSAFE_ENTRY');
      await ensureDevice(handle);
      if (current === dir) await rejectAncestor(root, info);
    }
    return { ok: true };
  }
  async function discardFailedStage(filename, file, created, expected, error) {
    // A writer can replace the name even while our exclusive-create descriptor
    // remains open. Capture the actual entry with NOREPLACE before deleting it.
    const recoveryName = '.solio-' + randomUUID() + '.bak';
    const recoveryPath = path.join(path.dirname(filename), recoveryName);
    let surviving = filename;
    try {
      if (!same(created, await regular(file)) || !(await read(filename))?.equals(expected)) return;
      await runLinuxRename(file.handle, file.name, recoveryName, 1);
      surviving = recoveryPath;
      const recovery = await entry(recoveryPath);
      if (same(created, await regular(recovery)) && (await read(recoveryPath))?.equals(expected)) {
        await fs.unlink(recovery.anchored);
        surviving = null;
      } else {
        // Return a competing writer's file to its original name, if still free.
        await runLinuxRename(file.handle, recoveryName, file.name, 1);
        surviving = filename;
      }
      await file.handle.sync();
    } catch { /* On uncertain I/O preserve the remaining entry and the original failure. */ }
    finally { if (surviving) error.backups = [...(error.backups || []), surviving]; }
  }
  async function rpc(op, fields) {
    if (op === 'recovery') return prepareRecovery(fields);
    const file = await entry(fields.file);
    if (op === 'stage') {
      const bytes = Buffer.from(fields.data, 'base64');
      const handle = await fs.open(file.anchored, constants.O_WRONLY | constants.O_CREAT |
        constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      let created, written = 0;
      try {
        created = await handle.stat(stats);
        while (written < bytes.length) {
          const { bytesWritten } = await handle.write(bytes, written, bytes.length - written, written);
          if (!bytesWritten) fail('EIO');
          written += bytesWritten;
        }
        await handle.sync();
        await file.handle.sync();
      } catch (error) {
        if (created) await discardFailedStage(fields.file, file, created, bytes.subarray(0, written), error);
        throw error;
      } finally { await handle.close(); }
      return { ok: true };
    } else if (op === 'unlink') {
      try { await regular(file); await fs.unlink(file.anchored); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    } else if (op === 'install') {
      await link(await entry(fields.tmp), file);
    } else if (op === 'restore') {
      const saved = await entry(fields.tmp);
      await regular(file);
      await regular(saved);
      // Atomically move the user's inode back to its sole original name. The
      // same exchange captures the publicly visible replacement at the old
      // backup name for any editor that still holds that replacement open.
      await runLinuxRename(saved.handle, saved.name, file.name, 2, file.handle);
      await saved.handle.sync();
      await file.handle.sync();
      return { exchanged: true };
    } else if (op === 'replace' || op === 'drop') {
      await regular(file);
      const backup = await entry(fields.backup);
      if (op === 'drop') {
        await runLinuxRename(file.handle, file.name, backup.name, 1, backup.handle);
      } else {
        const source = await entry(fields.tmp);
        const staged = await link(source, backup);
        try { await runLinuxRename(backup.handle, backup.name, file.name, 2, file.handle); }
        catch (error) {
          if (['EINVAL', 'ENOSYS', 'ENOTSUP', 'EOPNOTSUPP', 'EXDEV', 'EACCES', 'EPERM'].includes(error.code)) {
            const kept = await regular(backup);
            if (same(staged, kept) && same(kept, await regular(source)) && !same(kept, await regular(file)) &&
                staged.ctimeNs === kept.ctimeNs && staged.mtimeNs === kept.mtimeNs && staged.size === kept.size) {
              await fs.unlink(backup.anchored);
            }
          }
          throw error;
        }
      }
      await regular(backup);
      await backup.handle.sync();
    } else fail('UNSAFE_ENTRY');
    await file.handle.sync();
    return { ok: true };
  }
  let server;
  try {
    pins.set('/', await fs.open('/', dirFlags));
    await pin(directory, create);
    const root = await pins.get(directory).stat(stats);
    const endpoint = '\0solio-export-' + digest(root.dev + ':' + root.ino);
    for (let attempt = 0; ; attempt++) {
      const listener = net.createServer(socket => socket.destroy());
      try {
        await new Promise((resolve, reject) => {
          listener.once('error', reject);
          listener.listen(endpoint, resolve);
        });
        server = listener;
        break;
      } catch (error) {
        if (error.code !== 'EADDRINUSE' || attempt >= 100) throw error;
        await delay(20);
      }
    }
    return await action({ pin, read, rpc });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await Promise.all([...pins.values()].map(handle => handle.close()));
  }
}

// macOS ships Perl's core filesystem APIs and the JavaScript OSA component.
// The native bridge checks the directory ACL and publishes between two pinned
// descriptors. The fixed ABI is the same on Apple Silicon and Intel.
function darwinPublicationCommand() {
  const code = String.raw`
use strict;
use warnings;
use Fcntl qw(:DEFAULT :mode :flock F_SETFD);
use Errno qw(ENOENT EEXIST EACCES EPERM ELOOP ENOTDIR EINVAL ENOSYS ENOTSUP EOPNOTSUPP EXDEV EINTR);
use Encode qw(encode FB_CROAK LEAVE_SRC);
use IO::Handle;
use JSON::PP;
use MIME::Base64 qw(encode_base64 decode_base64);
use Time::HiRes ();
use POSIX ();
use constant { RENAME_SWAP => 0x02, RENAME_EXCL => 0x04 }; # Darwin sys/stdio.h

%ENV = (PATH => '/usr/bin:/bin', LC_ALL => 'C');
binmode STDIN, ':raw'; binmode STDOUT, ':raw'; STDOUT->autoflush(1);
my %codes = (ENOENT()=>'ENOENT', EEXIST()=>'EEXIST', EACCES()=>'EACCES', EPERM()=>'EPERM',
  ELOOP()=>'ELOOP', ENOTDIR()=>'ENOTDIR', EINVAL()=>'EINVAL', ENOSYS()=>'ENOSYS',
  ENOTSUP()=>'ENOTSUP', EOPNOTSUPP()=>'EOPNOTSUPP', EXDEV()=>'EXDEV');
sub failure { my ($n) = @_; die(($codes{$n} || 'IO_ERROR') . "\n") }
sub os_error { failure(0+$!) }
sub unsafe { die "UNSAFE_ENTRY\n" }
sub changed { die "ESTALE\n" }

# Work in a dedicated process. fchdir pins the lookup root even when its path is
# renamed. File operations below accept a single basename under that handle.
my $dir_flags = O_RDONLY | O_DIRECTORY | O_NOFOLLOW;
sysopen(my $root, '/', $dir_flags) or os_error();
my %pins = ('/' => $root);
my %private_dirs;
sub absolute {
  my ($input) = @_;
  defined($input) && !ref($input) or unsafe();
  my $bytes = encode('UTF-8', $input, FB_CROAK | LEAVE_SRC);
  my ($path) = $bytes =~ m{\A(/[^\0]*)\z}s;
  defined($path) && ($path eq '/' || $path !~ m{//|/\.\.?(?:/|\z)|/\z}) or unsafe();
  return $path;
}
sub same_id { $_[0]->[0] == $_[1]->[0] && $_[0]->[1] == $_[1]->[1] }
sub same_revision {
  return same_id(@_) && $_[0]->[7] == $_[1]->[7] && $_[0]->[9] == $_[1]->[9] && $_[0]->[10] == $_[1]->[10];
}
sub hstat { my @s = Time::HiRes::stat($_[0]); @s or os_error(); return \@s }
sub named_stat {
  my ($name, $optional) = @_;
  my @s = Time::HiRes::lstat($name);
  return \@s if @s;
  return undef if $optional && $! == ENOENT;
  os_error();
}
sub sync_dir { $_[0]->sync() or os_error() }
sub sync_dirs {
  my ($from, $to) = @_;
  my $first = eval { sync_dir($from); 1 } ? '' : $@;
  sync_dir($to) unless same_id(hstat($from), hstat($to));
  die $first if $first;
}
sub private_dir {
  my ($handle, $device) = @_;
  my $s = hstat($handle);
  $s->[0] == $device or failure(EXDEV);
  $s->[4] == $> && !($s->[2] & 0077) or failure(EACCES);
  # Mode, timestamps and a stable inode do not prove that the ACL is unchanged.
  publish_at($handle);
}
sub pin {
  my ($path, $create, $outside, $device) = @_;
  my $full = '/'; my $parent = $pins{$full};
  for my $part (grep { length } split m{/}, $path) {
    # Catch physical aliases of the export root (including case-folded names)
    # before making any directory beneath it.
    unsafe() if $outside && same_id($outside, hstat($parent));
    chdir($parent) or os_error();
    $full = ($full eq '/' ? '/' : "$full/") . $part;
    my $child = $pins{$full};
    if (!$child) {
      unless (sysopen($child, $part, $dir_flags)) {
        $create && $! == ENOENT or os_error();
        failure(EXDEV) if defined($device) && hstat($parent)->[0] != $device;
        if (mkdir($part, 0700)) { sync_dir($parent) } elsif ($! != EEXIST) { os_error() }
        sysopen($child, $part, $dir_flags) or os_error();
      }
      $pins{$full} = $child;
    }
    my $named = named_stat($part, 0);
    S_ISDIR($named->[2]) && same_id($named, hstat($child)) or changed();
    private_dir($child, $private_dirs{$full}) if exists $private_dirs{$full};
    $parent = $child;
  }
  return $parent;
}
sub recovery {
  my ($q) = @_;
  my $export = absolute($q->{root});
  my $base = absolute($q->{dir});
  my $sub = absolute($q->{subdir});
  exists($pins{$export}) && $export ne '/' && $base ne '/' or unsafe();
  my ($parent, $leaf) = $sub =~ m{\A(.*)/([^/]+)\z}s;
  defined($parent) && $parent eq $base or unsafe();
  my $origin = hstat(pin($export, 0));
  my $device = $origin->[0];
  my $store = pin($base, 1, $origin, $device);
  my $saved = hstat($store);
  # The recovery base must also not be a physical ancestor of the export.
  for (my $p = $export; length($p); $p =~ s{/[^/]+\z}{}) {
    unsafe() if same_id($saved, hstat($pins{$p}));
  }
  private_dir($store, $device);
  $private_dirs{$base} = $device;
  chdir($store) or os_error();
  mkdir($leaf, 0700) or os_error();
  sync_dir($store);
  private_dir(pin($sub, 0, $origin, $device), $device);
  $private_dirs{$sub} = $device;
}
sub entry {
  my $path = absolute($_[0]);
  my ($dir, $name) = $path =~ m{\A(.*)/([^/]+)\z}s;
  defined($name) or unsafe();
  $dir = '/' unless length($dir);
  exists($pins{$dir}) or unsafe();
  my $parent = pin($dir, 0);
  chdir($parent) or os_error();
  return ($parent, $name);
}
sub sibling {
  my ($parent, $path) = @_;
  my ($other, $name) = entry($path);
  same_id(hstat($parent), hstat($other)) or unsafe();
  return $name;
}
sub regular {
  my ($name, $optional) = @_;
  my $s = named_stat($name, $optional);
  return undef unless $s;
  S_ISREG($s->[2]) or unsafe();
  return $s;
}
sub regular_at {
  my ($parent, $name, $optional) = @_;
  chdir($parent) or os_error();
  return regular($name, $optional);
}
my $rename_js = <<'JXA';
function run(argv) {
  const src = Number(argv[0]);
  if (argv.length === 1) {
    // Darwin filesec_query_property(FILESEC_ACL) returns an explicit presence
    // bit after a successful stat. No errno crosses the bridge on this path.
    ObjC.import('Foundation');
    ObjC.bindFunction('filesec_init', ['void *', []]);
    ObjC.bindFunction('filesec_query_property', ['int', ['void *', 'int', 'int *']]);
    const signature = ['int', ['int', 'void *', 'void *']];
    let stat = 'fstatx64_np'; // Intel's 64-bit inode ABI.
    try { ObjC.bindFunction(stat, signature); }
    catch (_) { stat = 'fstatx_np'; ObjC.bindFunction(stat, signature); } // Apple Silicon.
    const security = $.filesec_init(), buffer = $.NSMutableData.dataWithLength(1024);
    const present = Ref();
    if (!security || $[stat](src, buffer.mutableBytes, security) !== 0 ||
        $.filesec_query_property(security, 5, present) !== 0) return '13';
    return present[0] === 0 ? '0' : '13';
  }
  ObjC.bindFunction('__error', ['int *', []]);
  const errno = $.__error();
  ObjC.bindFunction('linkat', ['int', ['int','string','int','string','int']]);
  ObjC.bindFunction('renameatx_np', ['int', ['int','string','int','string','unsigned int']]);
  const dst = Number(argv[2]), flags = Number(argv[4]);
  const rc = flags === 0 ? $.linkat(src, argv[1], dst, argv[3], 0)
                         : $.renameatx_np(src, argv[1], dst, argv[3], flags);
  return String(rc === 0 ? 0 : (errno[0] || -1));
}
JXA
sub publish_at {
  my ($from, $source, $to, $dest, $flags) = @_;
  @_ == 1 || (@_ == 5 && ($flags == 0 || $flags == RENAME_SWAP || $flags == RENAME_EXCL)) or unsafe();
  my $pid = open(my $result, '-|');
  defined($pid) or os_error();
  if (!$pid) {
    open(STDIN, '<', '/dev/null') or POSIX::_exit(126);
    open(STDERR, '>', '/dev/null') or POSIX::_exit(126);
    # Leave just the two pinned directory handles available across exec. Data is never
    # placed inside the fixed JXA program or sent to another application's UI.
    fcntl($from, F_SETFD, 0) or POSIX::_exit(126);
    my @args = (fileno($from));
    if ($to) {
      fcntl($to, F_SETFD, 0) or POSIX::_exit(126);
      push @args, $source, fileno($to), $dest, $flags;
    }
    exec('/usr/bin/osascript', '-l', 'JavaScript', '-e', $rename_js, @args)
      or POSIX::_exit(127);
  }
  my $answer = do { local $/; <$result> };
  close($result) && defined($answer) && $answer =~ /\A(-?\d+)\s*\z/ or die "UNSUPPORTED_PLATFORM\n";
  my $number = 0 + $1; failure($number) if $number;
}
sub execute {
  my ($q) = @_;
  my $op = $q->{op} || '';
  if ($op eq 'recovery') { recovery($q); return {} }
  if ($op eq 'pin' || $op eq 'lock') {
    my $dir = pin(absolute($q->{dir}), $op eq 'pin' && $q->{create});
    if ($op eq 'lock') { flock($dir, LOCK_EX) or os_error() }
    return {};
  }
  my ($parent, $file) = entry($q->{file});
  if ($op eq 'read') {
    my $first = regular($file, 1);
    return {data=>undef} unless $first;
    sysopen(my $in, $file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK) or os_error();
    my $before = hstat($in);
    same_id($first, $before) && S_ISREG($before->[2]) or changed();
    my $bytes = '';
    while (1) {
      my $n = sysread($in, my $chunk, 65536);
      if (!defined($n)) { next if $! == EINTR; os_error() }
      last unless $n; $bytes .= $chunk;
    }
    same_revision($before, regular($file, 0)) && length($bytes) == $before->[7] or changed();
    return {data=>encode_base64($bytes, '')};
  } elsif ($op eq 'stage') {
    my $b64 = $q->{data};
    defined($b64) && !ref($b64) && $b64 =~ /\A[A-Za-z0-9+\/]*={0,2}\z/ or unsafe();
    my $bytes = decode_base64($b64);
    encode_base64($bytes, '') eq $b64 or unsafe();
    sysopen(my $out, $file, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0600) or os_error();
    my $created = hstat($out);
    my $written = eval {
      for (my $offset = 0; $offset < length($bytes);) {
        my $n = syswrite($out, $bytes, length($bytes)-$offset, $offset);
        if (!defined($n)) { next if $! == EINTR; os_error() }
        $n > 0 or die "IO_ERROR\n"; $offset += $n;
      }
      $out->sync() or os_error();
      same_id($created, regular($file, 0)) or changed();
      close($out) or os_error(); 1;
    };
    if (!$written) {
      my $error = $@;
      my $current = named_stat($file, 1);
      unlink($file) if $current && same_id($created, $current);
      die $error;
    }
  } elsif ($op eq 'unlink') {
    if (regular($file, 1)) { unlink($file) or os_error() }
  } elsif ($op eq 'install') {
    my $source = sibling($parent, $q->{tmp});
    my $staged = regular($source, 0);
    link($source, $file) or os_error();
    same_id($staged, regular($file, 0)) or changed();
  } elsif ($op eq 'replace') {
    my ($stage_dir, $source) = entry($q->{tmp});
    my $staged = regular($source, 0);
    regular_at($parent, $file, 0);
    my ($store, $target) = entry($q->{backup});
    # Link only the known staged inode. The editor's displaced open inode lands
    # in the private directory in the same syscall that publishes its replacement.
    publish_at($stage_dir, $source, $store, $target, 0);
    my $linked = regular_at($store, $target, 0);
    same_id($staged, $linked) or changed();
    eval { publish_at($store, $target, $parent, $file, RENAME_SWAP); 1 } or do {
      my $error = $@;
      my $dest = regular_at($parent, $file, 1); my $saved = regular_at($store, $target, 1);
      if ($dest && $saved && !same_id($dest, $linked) && same_revision($saved, $linked)
          && same_id($saved, regular_at($stage_dir, $source, 0))) {
        chdir($store) or os_error(); unlink($target) or os_error(); sync_dir($store);
      }
      die $error;
    };
    sync_dirs($parent, $store);
    return {};
  } elsif ($op eq 'restore') {
    my ($store, $saved) = entry($q->{tmp});
    regular($saved, 0); regular_at($parent, $file, 0);
    publish_at($store, $saved, $parent, $file, RENAME_SWAP);
    sync_dirs($parent, $store);
    return {exchanged=>JSON::PP::true};
  } elsif ($op eq 'drop') {
    regular($file, 0);
    my ($store, $backup) = entry($q->{backup});
    publish_at($parent, $file, $store, $backup, RENAME_EXCL);
    sync_dirs($parent, $store);
    return {};
  } else { unsafe() }
  sync_dir($parent);
  return {};
}
while (defined(my $line = <STDIN>)) {
  my $response = eval {
    $line =~ /\n\z/ or unsafe();
    my $q = decode_json($line);
    ref($q) eq 'HASH' or unsafe();
    +{ok=>JSON::PP::true, %{execute($q)}};
  };
  if (!$response) {
    my ($code) = $@ =~ /\A([A-Z_]+)\n\z/;
    $response = {ok=>JSON::PP::false, code=>($code || 'UNSAFE_ENTRY')};
  }
  print encode_json($response), "\n" or last;
}
`;
  return { command: '/usr/bin/perl', args: ['-T', '-e', code] };
}

function sameBytes(a, b) {
  return a === null || b === null ? a === b : a.equals(b);
}

function decode(bytes) {
  // ignoreBOM keeps the original BOM as a character for byte-for-byte round trips.
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}

function occurrences(text, needle) {
  return text.split(needle).length - 1;
}

function literalBlockAtEnd(prefix) {
  const blank = /^[ \t]*$/;
  // CommonMark type 7 needs a single complete tag, including valid attributes.
  // An opening tag followed by text or another tag does not start this kind of block.
  const completeTag = /^ {0,3}(?:<\/[a-z][a-z\d-]*[ \t]*>|<(?!(?:pre|script|style|textarea)(?=[ \t/>]))[a-z][a-z\d-]*(?:[ \t]+[a-z_:][a-z\d_.:-]*(?:[ \t]*=[ \t]*(?:[^\x00-\x20"'=<>\x60]+|"[^"]*"|'[^']*'))?)*[ \t]*\/?>)[ \t]*$/i;
  const blockTag = /^ {0,3}<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?=[ \t>]|\/>|$)/i;
  const ends = { raw: /<\/(?:pre|script|style|textarea)>/i, '<!--': /-->/, '<?': /\?>/,
    '<![CDATA[': /\]\]>/, declaration: />/, blank };
  const outside = { paragraph: false };
  let states = [outside];
  const lines = prefix.replace(/^\uFEFF/, '').split(/\r\n|[\r\n]/);
  if (lines.at(-1) === '') lines.pop(); // A terminating newline is not a blank line.
  for (const raw of lines) {
    const line = raw.replace(/^[ \t]*\t[ \t]*/, indent => {
      let columns = 0;
      for (const ch of indent) columns += ch === '\t' ? 4 - columns % 4 : 1;
      return ' '.repeat(columns);
    });
    const marker = /^ {0,3}(<!--|<\?|<!\[CDATA\[|<![a-z]|<(pre|script|style|textarea)(?=[ \t>]|$))/i.exec(line);
    const fenceLine = /^ {0,3}(\x60{3,}|~{3,})(.*)$/;
    const match = fenceLine.exec(line);
    const listFence = /^( {0,3}(?:[-+*]|(\d{1,9})[.)]) {1,4})(\x60{3,}|~{3,})(.*)$/.exec(line);
    const next = [];
    function keep(state) {
      if (!next.some(s => s.fence === state.fence && s.indent === state.indent && s.html === state.html && s.paragraph === state.paragraph)) next.push(state);
    }
    for (let state of states) {
      // An unindented block ends the list item even if its code fence is open.
      if (state.indent && !blank.test(line) && !line.startsWith(' '.repeat(state.indent))) state = outside;
      if (state.html) {
        keep(ends[state.html].test(line) ? outside : state);
      } else if (state.fence) {
        const delimiter = state.indent ? fenceLine.exec(line.slice(state.indent)) : match;
        const closes = delimiter && delimiter[1][0] === state.fence[0] && delimiter[1].length >= state.fence.length && blank.test(delimiter[2]);
        keep(closes ? outside : state);
      } else if (marker && (!marker[1].startsWith('<![') || marker[1] === '<![CDATA[')) {
        const html = marker[2] ? 'raw' : (Object.hasOwn(ends, marker[1]) ? marker[1] : 'declaration');
        keep(ends[html].test(line) ? outside : { html });
      } else if (blockTag.test(line)) {
        keep({ html: 'blank' }); // Type 6 can interrupt a paragraph.
      } else if (completeTag.test(line)) {
        // If a nested list/quotation might have ended with a paragraph, protect
        // examples in either interpretation. Both states converge once the block ends.
        if (state.paragraph !== true) keep({ html: 'blank' });
        if (state.paragraph !== false) keep({ paragraph: true });
      } else if (match && (match[1][0] !== '\x60' || !match[2].includes('\x60'))) {
        keep({ fence: match[1] });
      } else if (listFence && (!state.paragraph || !listFence[2] || Number(listFence[2]) === 1) &&
          (listFence[3][0] !== '\x60' || !listFence[4].includes('\x60'))) {
        keep({ fence: listFence[3], indent: listFence[1].length });
      } else if (blank.test(line) || /^ {0,3}#{1,6}(?:[ \t]|$)/.test(line) ||
          (state.paragraph === true && /^ {0,3}(?:=+|-+)[ \t]*$/.test(line)) ||
          /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:_[ \t]*){3,}|(?:-[ \t]*){3,})$/.test(line)) {
        keep(outside);
      } else if (/^ {0,3}(?:>|(?:[-+*]|\d{1,9}[.)])(?:[ \t]|$))/.test(line)) {
        keep({ paragraph: 'container' });
      } else if (/^(?: {4}| {0,3}\t)/.test(line)) {
        keep(state);
      } else {
        keep({ paragraph: true });
      }
    }
    states = next;
  }
  if (states.some(state => (state.fence && !state.indent) || (state.html && state.html !== 'blank'))) return 'literal';
  return states.some(state => state.html === 'blank') ? 'until-blank' : null;
}

function checkManagedData(block, sanitizer, checkText) {
  // Both the reference files and AGENTS.md can contain generated JSON fences.
  // Check their decoded field values independently of Markdown punctuation.
  const fences = /^~~~json\r?\n([\s\S]*?)\r?\n~~~(?=\r?$)/gm;
  let checked = 0;
  for (const match of block.matchAll(fences)) {
    checkText(block.slice(checked, match.index));
    let parsed;
    try { parsed = JSON.parse(match[1]); }
    catch { throw new Error('Invalid existing reference data'); }
    const json = JSON.stringify(parsed);
    // JSON.parse discards shadowed object members. The original bytes can be
    // backed up, so never accept a fence containing an uninspected member.
    if (countJsonMembers(json) !== countJsonMembers(match[1])) throw new Error('Duplicate existing reference field');
    for (const detector of [sanitizer, createSanitizer(parsed)]) {
      const clean = JSON.parse(JSON.stringify(detector.sanitize(parsed)));
      if (!isDeepStrictEqual(clean, parsed)) throw new Error('Existing reference contains a credential');
    }
    checked = match.index + match[0].length;
  }
  checkText(block.slice(checked));
}

function countJsonMembers(json) {
  let count = 0;
  for (const token of json.matchAll(/"(?:\\.|[^"\\])*"(\s*:)?/g)) if (token[1]) count++;
  return count;
}

function mergeMarkdown(old, fresh, sanitizer) {
  if (old === null) return { text: fresh, backup: false };
  const previous = decode(old);
  const newline = previous.includes('\r\n') ? '\r\n' : '\n';
  const generated = fresh.replace(/\n/g, newline);
  const checkUser = text => {
    if (sanitizer.mask(text) !== text) throw new Error('Existing user content contains a credential');
  };
  const starts = occurrences(previous, START), ends = occurrences(previous, END);
  if (!starts && !ends) {
    const block = literalBlockAtEnd(previous);
    if (block !== 'literal') {
      checkUser(previous);
      let separator = previous && !previous.endsWith('\n') && previous !== '\uFEFF' ? newline : '';
      if (block === 'until-blank') separator += newline;
      return { text: previous + separator + generated, backup: false };
    }
  }
  const start = previous.indexOf(START), end = previous.indexOf(END);
  const before = previous.slice(0, start), after = previous.slice(end + END.length);
  if (starts === 1 && ends === 1 && start < end && !literalBlockAtEnd(before) && !literalBlockAtEnd(previous.slice(0, end)) &&
      (!before || before === '\uFEFF' || before.endsWith('\n')) &&
      /^(?:\r?\n)/.test(previous.slice(start + START.length)) &&
      previous[end - 1] === '\n' && (!after || /^\r?\n/.test(after))) {
    checkUser(before);
    checkUser(after);
    // Native replacement captures the actual displaced file, including its old
    // managed range. Refuse to retain a second copy of an earlier plaintext
    // credential. Decode our reference data so typed dates and amounts stay typed.
    checkManagedData(previous.slice(start + START.length, end), sanitizer, checkUser);
    return { text: before + generated.slice(0, -newline.length) + after, backup: false };
  }
  checkUser(previous);
  return { text: previous, backup: true };
}

function manifestMatches(value, options) {
  const { root, refs, target } = layout(options);
  const expected = new Set([root, ...refs]);
  if (!value || value.version !== 1 || value.target !== target || !Array.isArray(value.files) ||
      value.files.length !== expected.size) return false;
  for (const row of value.files) {
    if (!row || !expected.delete(row.path) || !Number.isSafeInteger(row.bytes) || row.bytes < 0 ||
        typeof row.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(row.sha256)) return false;
  }
  return expected.size === 0;
}

// This named pipe is only a mutex. It never carries exported content.
async function lockWindows(directory) {
  async function resolvedName(dir) {
    try { return await fs.realpath(dir); }
    catch (error) {
      const parent = path.dirname(dir);
      if (error.code !== 'ENOENT' || parent === dir) throw error;
      return path.join(await resolvedName(parent), path.basename(dir));
    }
  }
  const canonical = await resolvedName(directory);
  const key = digest(canonical.toLowerCase());
  const endpoint = '\\\\.\\pipe\\synk-solio-export-' + key;
  for (let attempt = 0; ; attempt++) {
    const server = net.createServer(socket => socket.destroy());
    try {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(endpoint, resolve);
      });
      return () => new Promise(resolve => server.close(resolve));
    } catch (error) {
      if (error.code !== 'EADDRINUSE' || attempt >= 100) throw new Error('Export destination is busy');
      await delay(20);
    }
  }
}

async function verifyUnlocked(dir, options, io) {
  const bytes = await io.read(path.join(dir, MANIFEST));
  if (!bytes) return { ok: false, errors: ['Missing manifest'] };
  const manifest = JSON.parse(decode(bytes));
  // Check the complete fixed allowlist before opening even one manifest entry.
  if (!manifestMatches(manifest, options ?? { target: manifest.target })) return { ok: false, errors: ['Invalid manifest'] };
  const errors = [];
  for (const row of manifest.files) {
    await io.pin(path.dirname(path.join(dir, row.path)), false);
    const data = await io.read(path.join(dir, row.path));
    if (!data || data.length !== row.bytes || digest(data) !== row.sha256) errors.push(row.path);
  }
  if (!sameBytes(bytes, await io.read(path.join(dir, MANIFEST)))) errors.push('Manifest changed');
  return { ok: errors.length === 0, errors };
}

async function verifyExportBundle(directory, options) {
  try {
    const dir = destination(directory);
    return await withDirectory(dir, false, io => verifyUnlocked(dir, options, io));
  } catch {
    return { ok: false, errors: ['Unreadable or unsafe export'] };
  }
}


// Node's path-based rename cannot return the file an editor saved during the swap.
// Keep one native filesystem worker for the transaction. It pins directories and
// performs atomic replacement with capture of the actual displaced file. Only the
// fixed helper program appears in argv. Document bytes travel over private pipes.
async function withDirectory(dir, create, action) {
  if (process.platform === 'linux') return linuxPublicationIO(dir, create, action);
  if (!['darwin', 'win32'].includes(process.platform)) throw new Error('Unsupported export platform');
  const { command, args, bootstrap } = process.platform === 'win32' ? windowsPublicationCommand() : darwinPublicationCommand();
  const worker = spawn(command, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
  const closed = once(worker, 'close').catch(() => {});
  // An unlaunchable helper or a broken pipe must reject the active request.
  worker.stdin.on('error', () => {});
  const output = createInterface({ input: worker.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
  async function send(message) {
    if (!worker.stdin.writable) throw new Error('Export filesystem helper unavailable');
    await new Promise((resolve, reject) => {
      worker.stdin.write(JSON.stringify(message) + '\n', error => error ? reject(error) : resolve());
    });
  }
  async function rpc(op, fields) {
    await send({ op, ...fields });
    const { value, done } = await output.next();
    if (done) throw new Error('Export filesystem helper unavailable');
    const answer = JSON.parse(value);
    if (answer.ok !== true) {
      const error = new Error('Export filesystem operation failed: ' + op);
      error.code = answer.code;
      throw error;
    }
    return answer;
  }
  const io = {
    rpc,
    async pin(dir, create) {
      // An unrelated writer on a shared ancestor can briefly prevent Windows
      // from opening the directory guard. Pinning revalidates every component
      // and is idempotent. Never replay a publication or a replacement here.
      for (let attempt = 0; ; attempt++) {
        try { return await rpc('pin', { dir, create }); }
        catch (error) {
          if (process.platform !== 'win32' || error.code !== 'EBUSY' || attempt >= 3) throw error;
          await delay(25 * (attempt + 1));
        }
      }
    },
    async read(file) {
      const { data } = await rpc('read', { file });
      return data === null ? null : Buffer.from(data, 'base64');
    },
  };
  let unlock;
  try {
    if (bootstrap) await send({ op: 'boot', script: bootstrap });
    if (process.platform === 'win32') unlock = await lockWindows(dir);
    await io.pin(dir, create);
    if (process.platform !== 'win32') await io.rpc('lock', { dir });
    return await action(io);
  } finally {
    worker.stdin.end();
    await closed;
    if (unlock) await unlock();
  }
}

const scratch = (file, suffix) => path.join(path.dirname(file), '.solio-' + randomUUID() + suffix);
function containsPath(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep));
}

function recoveryLocation(dir, setting) {
  const os = require('node:os');
  if (setting !== undefined && (typeof setting !== 'string' || !path.isAbsolute(setting))) {
    throw new Error('Recovery directory must be absolute');
  }
  const base = destination(setting ?? (process.platform === 'win32'
    ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'SolioExportRecovery')
    : path.join(os.homedir(), '.solio-export-recovery')));
  if (containsPath(base, dir) || containsPath(dir, base)) throw new Error('Overlapping recovery and export directories');
  return base;
}

async function reserveVolumeRecovery(dir, reserve) {
  const user = typeof process.geteuid === 'function' ? String(process.geteuid())
    : digest((process.env.USERDOMAIN || '') + '\\' + require('node:os').userInfo().username).slice(0, 24);
  const leaf = '.solio-export-recovery-' + user;
  const disk = (await fs.stat(dir, { bigint: true })).dev;
  const parents = [];
  let mount = dir;
  for (let current = dir; path.dirname(current) !== current;) {
    current = path.dirname(current);
    const info = await fs.stat(current, { bigint: true });
    if (info.dev !== disk) break;
    mount = current;
    if (process.platform !== 'win32') {
      // Another account must not be able to rename the whole recovery folder.
      // A sticky system temp directory allows writes while protecting each
      // user's entries. A group-writable unprotected directory does not.
      const owned = info.uid === 0n || info.uid === BigInt(process.geteuid());
      const sticky = (info.mode & 0o1000n) !== 0n;
      if (!owned || ((info.mode & 0o022n) !== 0n && !sticky)) continue;
    }
    parents.push(current);
  }
  // Reuse the volume-root convention first. If that location is unavailable,
  // try only siblings of the export or its ancestors on the same device.
  // Native reservation pins and validates both directories before use.
  if (parents.at(-1) === mount) parents.unshift(parents.pop());
  for (const parent of parents) {
    const candidate = path.join(parent, leaf);
    if (containsPath(dir, candidate) || containsPath(candidate, dir)) continue;
    try { return await reserve(recoveryLocation(dir, candidate)); }
    catch (error) {
      if (!['EACCES','EPERM','EROFS','EXDEV','ENOTDIR','ELOOP','UNSAFE_ENTRY','UNSAFE_EXPORT_PATH'].includes(error.code)) {
        throw error;
      }
    }
  }
  throw Object.assign(new Error('Choose a private recoveryDirectory outside the export on the same filesystem'),
    { code: 'EXPORT_RECOVERY_REQUIRED' });
}

function reportedFiles(dir, paths) {
  const backups = [], recoveryFiles = [];
  for (const filename of new Set(paths)) {
    if (containsPath(dir, filename)) backups.push(path.relative(dir, filename));
    else recoveryFiles.push(filename);
  }
  return { backups, recoveryFiles };
}

function editConflict(paths) {
  const error = new Error('A document changed during publication. Concurrent edits were preserved.');
  error.code = 'EXPORT_CONCURRENT_EDIT';
  error.backups = paths;
  return error;
}

async function reportSurviving(error, io, candidates) {
  const paths = new Set(error.backups || []);
  for (const file of candidates) {
    // If a competing writer prevents inspection, give the caller the recovery
    // path rather than dropping the only pointer to the uncertain contents.
    if (await io.read(file).then(bytes => bytes !== null, () => true)) paths.add(file);
  }
  error.backups = [...paths];
}

async function publish(io, file, previous, next) {
  // For a replacement, both names of the staged inode live in private storage.
  // A second editor can change the public inode immediately after the exchange.
  const stagingBase = previous === null ? file : path.join(await io.recovery(), 'entry');
  const tmp = scratch(stagingBase, '.tmp');
  await io.rpc('stage', { file: tmp, data: next.toString('base64') });
  // A failed native exchange can leave recovery files behind. Only clean up
  // when the helper has acknowledged where it put the displaced file.
  let removable = true;
  const possibleBackups = [];
  let failure;
  try {
    if (!sameBytes(previous, await io.read(file))) throw editConflict([]);
    if (previous === null) {
      await io.rpc('install', { file, tmp });
      return;
    }
    const backup = scratch(stagingBase, '.bak');
    possibleBackups.push(backup);
    removable = false;
    try { await io.rpc('replace', { file, tmp, backup }); }
    catch (error) {
      // The helper can distinguish an unopened destination from an interrupted
      // replacement. Preserve uncertain recovery bytes, clean up ordinary refusals.
      if (process.platform !== 'win32' || ['EBUSY', 'EACCES', 'EEXIST', 'ENOENT'].includes(error.code)) {
        removable = await io.read(tmp).then(bytes => sameBytes(next, bytes), () => false);
      }
      throw error;
    }
    removable = true;
    if (!sameBytes(previous, await io.read(backup))) {
      // Restore the concurrent editor's exact file. Capture any second edit made
      // during restoration as well. Leave every disputed version recoverable.
      if (!sameBytes(next, await io.read(file))) throw editConflict([backup]);
      const second = scratch(stagingBase, '.bak');
      possibleBackups.push(second);
      const restored = await io.rpc('restore', { file, tmp: backup, backup: second });
      // The native POSIX exchange consumes the old backup name for the other
      // inode. Windows ReplaceFile consumes its source and writes the other
      // inode to a separate name. Neither creates an alias of the user's memo.
      const displaced = restored.exchanged ? backup : second;
      if (process.platform !== 'win32') throw editConflict([displaced]);
      if (!sameBytes(next, await io.read(second))) throw editConflict([second]);
      await io.rpc('unlink', { file: second });
      throw editConflict([]);
    }
    // POSIX allows an editor to keep writing its original open inode after a
    // rename. Retain the actual displaced inode, even when its bytes match now.
    if (process.platform !== 'win32') return backup;
    await io.rpc('unlink', { file: backup });
  } catch (error) {
    failure = error;
    await reportSurviving(error, io, removable ? possibleBackups : [...possibleBackups, tmp]);
    throw error;
  } finally {
    if (removable) {
      try { await io.rpc('unlink', { file: tmp }); }
      catch (error) {
        await reportSurviving(failure || error, io, [...possibleBackups, tmp]);
        if (!failure) throw error;
      }
    }
  }
}

async function undoNewFile(io, file, expected) {
  const backup = scratch(path.join(await io.recovery(), 'entry'), '.bak');
  try {
    await io.rpc('drop', { file, backup });
    if (!sameBytes(expected, await io.read(backup))) {
      // Restore without replacing any subsequent save. Its old inode still has
      // the backup name if the destination has been claimed in the meantime.
      // Move the saved inode back without overwriting a newer destination or
      // leaving the user's concurrent edit hard-linked into an export backup.
      try { await io.rpc('drop', { file: backup, backup: file }); }
      catch { throw editConflict([backup]); }
      return;
    }
    if (process.platform !== 'win32') return backup;
    await io.rpc('unlink', { file: backup });
  } catch (error) {
    await reportSurviving(error, io, [backup]);
    throw error;
  }
}

// Rebuild with the same input after interruption. Each file is atomically
// replaced; the manifest is the last commit record and covers actual merged bytes.
// backups names safe copies inside the destination. recoveryFiles contains
// absolute private paths to displaced inodes. Editors may still save to those
// inodes after return; retain them until the editors finish.
// options.recoveryDirectory selects a private directory outside the export on
// the same filesystem. Its parent must exist. By default use per-user storage,
// or a private directory on the export volume if user storage is on another
// filesystem. Fresh installs and unchanged exports need no such folder.
async function writeExportBundle(directory, input, options) {
  const { bundle, sanitizer, renderRoot } = prepare(input, options);
  const { target, root, refs } = layout(options);
  const dir = destination(directory);
  // Validate an explicit destination even for a no-op, but only allocate
  // recovery storage when an existing or newly edited inode may be displaced.
  const explicitRecovery = options?.recoveryDirectory === undefined ? null : recoveryLocation(dir, options.recoveryDirectory);
  const secureRetainedWindowsFiles = process.platform === 'win32';
  return withDirectory(dir, true, async native => {
    let transaction;
    const io = { ...native, async recovery() {
      if (!transaction) {
        const base = explicitRecovery || recoveryLocation(dir);
        async function reserve(location) {
          const subdir = path.join(location, 'export-' + randomUUID());
          await native.rpc('recovery', { dir: location, subdir, root: dir });
          return subdir;
        }
        try { transaction = await reserve(base); }
        catch (error) {
          if (explicitRecovery || error.code !== 'EXDEV') throw error;
          transaction = await reserveVolumeRecovery(dir, reserve);
        }
      }
      return transaction;
    } };
    async function finishRecovery(paths, failure) {
      const result = reportedFiles(dir, paths);
      if (secureRetainedWindowsFiles) {
        const unprotected = [];
        for (let i = 0; i < result.recoveryFiles.length; i++) {
          const file = result.recoveryFiles[i];
          try {
            if (!transaction || path.dirname(file) !== transaction) throw new Error('Unrecognized recovery path');
            const retained = await native.rpc('retainPrivate', { file, subdir: transaction });
            if (retained?.file !== undefined) {
              if (path.dirname(retained.file) !== transaction) throw new Error('Invalid recovery path');
              result.recoveryFiles[i] = retained.file;
            }
          } catch { unprotected.push(file); }
        }
        if (unprotected.length) {
          failure ||= Object.assign(new Error('Could not secure all retained recovery files'), { code:'EXPORT_RECOVERY_PRIVACY' });
          failure.recoveryProtectionFailed = unprotected;
        }
      }
      if (failure) throw Object.assign(failure, result);
      return result;
    }
    const manifestFile = path.join(dir, MANIFEST);
    const oldManifest = await io.read(manifestFile);
    if (oldManifest !== null) {
      let valid;
      try { valid = manifestMatches(JSON.parse(decode(oldManifest)), { target }); } catch { valid = false; }
      if (!valid) throw new Error('Conflicting export manifest');
    }
    const merged = {};
    const changes = [], backups = [];
    for (const name of [...refs, root]) {
      const file = path.join(dir, name);
      await io.pin(path.dirname(file), true);
      const previous = await io.read(file);
      const fresh = name === root && previous?.includes('\r\n') ? renderRoot('\r\n') : bundle.files[name];
      const result = mergeMarkdown(previous, fresh, sanitizer);
      merged[name] = result.text;
      const next = Buffer.from(result.text);
      if (!sameBytes(previous, next)) changes.push({ file, previous, next });
      if (result.backup) {
        const backupName = name + '.' + digest(previous) + '.bak';
        backups.push({ name: backupName, file: path.join(dir, backupName), contents: previous });
      }
    }
    for (const backup of backups) {
      const existing = await io.read(backup.file);
      if (existing === null) await publish(io, backup.file, null, backup.contents);
      else if (!existing.equals(backup.contents)) throw new Error('Conflicting export backup');
    }
    if (backups.length) {
      const error = new Error('Ambiguous instruction markers; original files preserved');
      error.code = 'EXPORT_MARKER_CONFLICT';
      error.backups = backups.map(backup => backup.name);
      throw error;
    }
    const manifest = makeManifest(target, merged);
    const nextManifest = Buffer.from(manifestText(manifest));
    if (!sameBytes(oldManifest, nextManifest)) changes.push({ file: manifestFile, previous: oldManifest, next: nextManifest });
    const applied = [], displaced = [];
    try {
      if (changes.some(change => change.previous !== null)) await io.recovery();
      for (const change of changes) {
        const kept = await publish(io, change.file, change.previous, change.next);
        if (kept) displaced.push(kept);
        applied.push(change);
      }
      const check = await verifyUnlocked(dir, { target }, io);
      if (!check.ok) throw new Error('Export changed during verification');
    } catch (error) {
      // A reversible write error should leave the previous bundle usable.
      // Never roll back a file another writer has edited in the meantime.
      for (const change of applied.reverse()) {
        try {
          if (!sameBytes(change.next, await io.read(change.file))) continue;
          const kept = change.previous === null ? await undoNewFile(io, change.file, change.next)
            : await publish(io, change.file, change.next, change.previous);
          if (kept) displaced.push(kept);
        } catch (rollbackError) {
          if (rollbackError.backups?.length) displaced.push(...rollbackError.backups);
        }
      }
      const all = [...displaced, ...(error.backups || [])];
      await finishRecovery(all, error);
    }
    return { manifest, report: bundle.report, ...await finishRecovery(displaced) };
  });
}

module.exports = { buildExportBundle, writeExportBundle, verifyExportBundle, verifyReproducibility };
