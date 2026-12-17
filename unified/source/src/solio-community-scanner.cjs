'use strict';
// 솔리오 커뮤니티 공용 검사기 (데스크톱 본체 판).
// 네 판: 서버(SYNK-talk/lib/solio-community-scanner.js), 웹(experiences/solio-community/src/scanner.mjs),
// 데스크톱 본체(desktop/src/solio-community-scanner.cjs), 데스크톱 화면(desktop/renderer/solio-community-scanner.mjs).
// 「공용 검사기 본문」 두 표시 줄 사이는 네 판이 바이트 단위로 같고, 머리말과 내보내기 줄만 다르다(시험이 본문과 결과를 맞춰 본다).
//  · 비밀값(기존 솔리오 SECRET 전체 · JWT · sbp_ · sb_secret_ · Bearer · 비밀번호 대입 · 40자 이상 긴 무작위 글자)은 올리지 않는다.
//  · 메일 · 전화 · 사업자 번호 · 주민번호는 ●●●로 가린다. 로컬 홈 경로는 사용자 이름 자리만 가린다.
//  · 바깥 링크와 「실명 + 연락처」 조합은 알려 준다(새 계정 링크 검토 · 운영 검토 줄).
// desktop/src/solio-member-file.cjs의 hasSecret은 바꾸지 않는다(설계 1.2절).

// <공용 검사기 본문> 이 줄부터 닫는 줄까지는 네 판(서버 · 웹 · 데스크톱 본체 · 데스크톱 화면)이 글자 하나까지 같다. 고칠 때는 네 곳을 함께 고친다.
const MASK = '●●●';

/** 솔리오 기존 비밀값 규칙(desktop/src/solio-member-file.cjs의 SECRET)과 같은 원문이다. 그 파일은 바꾸지 않는다. */
const SOLIO_SECRET_SOURCE = String.raw`(?:^|[^A-Za-z0-9])(?:sk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10,})|-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----`;
const SOLIO_SECRET = new RegExp(SOLIO_SECRET_SOURCE);
/** 커뮤니티에서 더하는 JWT 규칙(설계 1.2절). */
const JWT = /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/;

// [서버 이름, 앱 무리, 규칙]. 기존 SECRET의 모양을 하나씩 나누고 sbp_ · sb_secret_ · Bearer · 대입 · JWT를 더했다. 첫 괄호가 값이 시작하는 자리다.
const SECRET_RULES = Object.freeze([
  ['anthropic_key', 'api-key', /(?:^|[^A-Za-z0-9])(sk-ant-[A-Za-z0-9_-]{16,})/g],
  ['openai_key', 'api-key', /(?:^|[^A-Za-z0-9])(sk-(?:proj-)?[A-Za-z0-9_-]{16,})/g],
  ['google_key', 'api-key', /(?:^|[^A-Za-z0-9])(AIza[0-9A-Za-z_-]{30,})/g],
  ['github_token', 'api-key', /(?:^|[^A-Za-z0-9])(gh[pousr]_[A-Za-z0-9]{20,})/g],
  ['github_pat', 'api-key', /(?:^|[^A-Za-z0-9])(github_pat_[A-Za-z0-9_]{20,})/g],
  ['slack_token', 'api-key', /(?:^|[^A-Za-z0-9])(xox[abprs]-[A-Za-z0-9-]{10,})/g],
  ['aws_key', 'api-key', /(?:^|[^A-Za-z0-9])(AKIA[0-9A-Z]{16})/g],
  ['supabase_token', 'api-key', /(?:^|[^A-Za-z0-9])(sbp_[A-Za-z0-9]{20,})/g],
  ['supabase_secret', 'api-key', /(?:^|[^A-Za-z0-9])(sb_secret_[A-Za-z0-9_-]{10,})/g],
  ['private_key', 'private-key', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/g],
  ['jwt', 'jwt', new RegExp(JWT.source, 'g')],
  ['bearer_token', 'jwt', /\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/gi],
  ['secret_assignment', 'password', /\b(?:password|passwd|pwd|api[_-]?key|secret|token|client[_-]?secret|access[_-]?token)\b["']?\s*[:=]\s*["']?[A-Za-z0-9_\-./+=!@#$%^&*~]{6,}/gi],
]);

/** 「긴 무작위 글자」: 40자 이상, 대 · 소문자와 숫자가 섞이고 글자 분포가 고른 덩어리(16진 해시 · 낱말은 걸리지 않게). 찾은 자리만 돌려준다. */
function randomTokens(text) {
  const found = [];
  if (typeof text !== 'string') return found;
  for (const m of text.matchAll(/[A-Za-z0-9_+=-]{40,}/g)) {
    const token = m[0];
    if (!/[A-Z]/.test(token) || !/[a-z]/.test(token) || !/[0-9]/.test(token)) continue;
    const counts = new Map();
    for (const ch of token) counts.set(ch, (counts.get(ch) || 0) + 1);
    let entropy = 0;
    for (const n of counts.values()) { const p = n / token.length; entropy -= p * Math.log2(p); }
    if (entropy >= 4.2) found.push(m.index);
  }
  return found;
}

/** 구분자 없는 10자리 사업자등록번호: 국세청 검증 공식(가중치 1,3,7,1,3,7,1,3,5 · 9번째 자리 ×5의 십의 자리 더하기)을 통과할 때만 사업자 번호로 본다.
 *  같은 숫자 열 개 · 0으로 시작(전화 · 세무서 코드 없음) · 연월일시 10자리(YYYYMMDDHH)는 사업자 번호로 보지 않는다. */
function validBizno(raw) {
  const digits = String(raw);
  if (!/^\d{10}$/.test(digits) || /^(\d)\1{9}$/.test(digits) || /^0/.test(digits)
    || /^(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:[01]\d|2[0-3])$/.test(digits)) return false;
  const d = [...digits].map(Number), w = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += d[i] * w[i];
  sum += Math.floor((d[8] * 5) / 10);
  return (10 - (sum % 10)) % 10 === d[9];
}

// [앱 이름, 서버 이름, 규칙, 앞부분을 남기는가, (있으면) 찾은 글이 맞는지 다시 보는 검사]. 가리는 순서가 뜻을 가진다: 주민 · 사업자 번호를 먼저 가려야 전화 규칙이 그 일부를 집지 않는다.
// 경로는 사용자 이름 칸만 가린다. 이미 가린 자리(●)와 C:/Users/의 「:」 뒤는 다시 세지 않는다.
// 하이픈 없는 주민번호는 생년월일 꼴(월 01~12 · 일 01~31)일 때만 잡는다. 사업자 번호는 - · 점 · 빈칸 구분을 모두 잡고, 구분자 없는 10자리는 검증 공식을 통과할 때만 잡는다.
// 경로 뒤에 구분자(/ · \)가 오면 빈칸이 든 사용자 폴더 이름 전체를 가리고, 끝에 이름만 있으면 빈칸 없는 규칙이 가린다.
const MASK_RULES = Object.freeze([
  ['email', 'email', /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g, false],
  ['rrn', 'resident_number', /(?<!\d)\d{6}\s?-\s?[1-8]\d{6}(?!\d)/g, false],
  ['rrn', 'resident_number', /(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[1-8]\d{6}(?!\d)/g, false],
  ['bizno', 'business_number', /(?<!\d)\d{3}[-.\s]\d{2}[-.\s]\d{5}(?!\d)/g, false],
  ['bizno', 'business_number', /(?<!\d)\d{10}(?!\d)/g, false, validBizno],
  ['phone', 'phone', /(?<![\w+])\+\d{1,3}[-. ]?(?:\(?\d{1,4}\)?[-. ]?){1,3}\d{3,4}(?!\d)/g, false],
  ['phone', 'phone', /(?<!\d)01[016789][-. ]?\d{3,4}[-. ]?\d{4}(?!\d)/g, false],
  ['phone', 'phone', /(?<!\d)0(?:2|[3-6][1-5]|70|50[0-9]?|80)[-. )]?\s?\d{3,4}[-. ]?\d{4}(?!\d)/g, false],
  ['path', 'home_path', /([A-Za-z]:[\\/]+Users[\\/]+)(?!●)([^\\/"'<>|:*?\r\n]+?)(?=[\\/])/gi, true],
  ['path', 'home_path', /((?:^|[^A-Za-z0-9_.~:-])\/(?:Users|home)\/)(?!●)([^/"'<>:\r\n]+?)(?=\/)/g, true],
  ['path', 'home_path', /([A-Za-z]:[\\/]+Users[\\/]+)(?!●)([^\\/\s"'<>|:*?]+)/gi, true],
  ['path', 'home_path', /((?:^|[^A-Za-z0-9_.~:-])\/(?:Users|home)\/)(?!●)([^/\s"'<>]+)/g, true],
]);
const SERVER_MASK_KIND = Object.freeze(Object.fromEntries(MASK_RULES.map(([app, server]) => [app, server])));
const CONTACT_KINDS = Object.freeze(['email', 'phone']);

// 프로토콜 없는 대표 단축 링크(bit.ly · tinyurl.com · t.me · han.gl · me2.do)도 링크로 센다(새 계정 링크 검토에서 빠지지 않게).
const LINK = /\bhttps?:\/\/[^\s<>"'()]+|\bwww\.[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+[^\s<>"'()]*|\b(?:bit\.ly|tinyurl\.com|t\.me|han\.gl|me2\.do)\/[^\s<>"'()]+/gi;
// 흔한 성씨로 시작하는 이름에 호칭이 붙었거나(김민수 님 · 박 대표), 이름 칸(이름: · 성함 · 담당자) 뒤의 이름. 또는 영문 「이름 성」.
// 연락처 앞뒤 40자 안에 있으면 「실명 + 연락처」로 보고 운영 검토에 세운다. 「문의는」 같은 낱말은 이름으로 잡지 않는다.
const SURNAMES = '김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예봉경사부';
const KOREAN_NAME = new RegExp(`(?:^|[^가-힣])[${SURNAMES}][가-힣]{0,2}\\s*(?:님|씨|선생님?|대표님?|사장님?|과장님?|부장님?|팀장님?|실장님?|원장님?|매니저님?)(?![가-힣])`
  + `|(?:이름|성함|담당자?)\\s*[:：]?\\s*[${SURNAMES}][가-힣]{1,2}(?![가-힣])`);
const LATIN_NAME = /\b[A-Z][a-z]{1,15}\s+[A-Z][a-z]{1,20}\b/;
// 호칭 없는 실명: 연락처(메일 · 전화 · ●●●) 앞뒤 20자 안에 흔한 성씨로 시작하는 2~3자 한글 낱말이 홀로 선 어절로 있으면 이름으로 본다.
// 연락처 둘레에 흔히 오는 낱말(문의 · 전화 · 담당 · 예약 …)과 그 낱말로 시작하는 3자 낱말(연락처 · 전화로), 말끝(-요 · -다 · -까 · -죠 · -네 · -게)은 이름이 아니다.
const BARE_NAME = new RegExp(`(?<![가-힣])[${SURNAMES}][가-힣]{1,2}(?![가-힣])`, 'g');
const BARE_NAME_STOP = new Set(['문의', '연락', '전화', '메일', '이메일', '담당', '관리', '고객', '안내', '사용', '주소', '번호', '대표', '사장', '원장', '선생', '직원', '부서',
  '규칙', '지침', '자동', '답장', '예약', '리뷰', '댓글', '게시', '신고', '삭제', '확인', '공유', '복사', '저장', '입력', '미리', '보기', '솔리오',
  '정리', '주문', '배송', '방문', '지금', '오늘', '이번', '이거', '이제', '이걸', '이름', '성함', '안녕', '하루', '변경', '문자', '손님', '우리', '나중', '제가', '제게',
  '어제', '어디', '여기', '모두', '모든', '구매', '기타', '기존', '사진', '사업', '부탁', '경우', '예시', '도움', '소개', '설정', '설명', '마감', '명함', '반드시', '금일',
  '위치', '편하게', '천천히', '방법', '공지', '현재', '함께', '추가', '진짜', '지난', '민원', '하고', '하면', '이나', '이랑', '정보', '연락처', '전화번호', '휴대폰', '오후', '오전',
  '주말', '평일', '영업', '매장', '가게', '상담', '접수', '회신', '연결', '대신', '바로', '언제', '아무', '전체', '정도', '사항', '내용', '주세', '부터', '까지',
  '이야기', '이용', '이상', '이하', '이후', '이전', '이미', '이건', '이런', '이렇', '이메', '이유', '이벤', '전부', '전에', '전달', '정말', '정상', '조금', '조회', '최근', '최대', '최소',
  '한번', '한테', '안에', '안쪽', '오면', '오시', '유지', '유선', '우선', '임시', '장소', '서비', '신청', '신규', '권한', '황금', '홍보', '고정', '문서', '양식', '손쉽', '배달', '백업',
  '남은', '심사', '노출', '하나', '하지', '하시', '하는', '하여', '성공', '차례', '주소지', '주로', '주의', '우편', '구글', '진행', '나머', '지원', '지역', '채널', '원래', '천원', '방금',
  '공식', '현장', '변동', '여러', '추천', '도착', '소식', '석달', '선택', '설치', '마지', '길게', '연동', '표시', '명의', '기본', '반환', '왕복', '금액', '인증', '맹점', '제출', '모바',
  '어떤', '어떻', '은행', '용도', '예전', '봉투', '경로', '사용자', '부재', '부분']);
const bareName = word => !BARE_NAME_STOP.has(word) && !BARE_NAME_STOP.has(word.slice(0, 2)) && !/[요다까죠네게]$/.test(word);

const SECRET_KIND_LABELS = Object.freeze({ 'api-key': 'API 키', jwt: '접속 토큰', 'private-key': '개인 키', password: '비밀번호나 키 값', 'random-token': '긴 무작위 글자' });
const MASK_KIND_LABELS = Object.freeze({ email: '메일 주소', phone: '전화번호', bizno: '사업자 번호', rrn: '주민등록번호', path: '내 컴퓨터 사용자 이름' });

const asText = value => (typeof value === 'string' ? value : '');
function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

/** 비밀값 모양과 그 줄을 찾는다. 찾은 글자 자체는 돌려주지 않는다(화면에 다시 띄우지 않기 위해). */
function findSecrets(input) {
  const text = asText(input);
  if (!text) return [];
  const found = [], seen = new Set();
  const add = (kind, index) => {
    const line = lineOf(text, index), key = kind + ':' + line;
    if (!seen.has(key)) { seen.add(key); found.push({ kind, line }); }
  };
  for (const [, group, rule] of SECRET_RULES) {
    for (const m of text.matchAll(rule)) add(group, m.index + (m[1] === undefined ? 0 : m[0].indexOf(m[1])));
  }
  for (const index of randomTokens(text)) add('random-token', index);
  return found.sort((a, b) => a.line - b.line);
}

/** 서버가 SECRET_DETECTED와 함께 알리는 이름들. */
function secretKindsOf(input) {
  const text = asText(input), kinds = [];
  for (const [kind, , rule] of SECRET_RULES) if (!kinds.includes(kind) && text.match(rule)) kinds.push(kind);
  if (randomTokens(text).length) kinds.push('random_token');
  if (!kinds.length && SOLIO_SECRET.test(text)) kinds.push('solio_secret');
  return kinds;
}

/** 기존 SECRET 전체 + 커뮤니티가 더한 규칙 + 긴 무작위 글자. 네 판이 같은 판정을 쓴다. */
function hasCommunitySecret(input) {
  const text = asText(input);
  return !!text && (SOLIO_SECRET.test(text) || SECRET_RULES.some(([, , rule]) => text.match(rule) !== null) || randomTokens(text).length > 0);
}

/** 개인정보와 로컬 경로를 ●●●로 가린다. */
function maskPrivate(input) {
  const counts = {};
  const text = asText(input);
  if (!text) return { text, counts, total: 0 };
  let out = text;
  for (const [kind, , rule, keep, check] of MASK_RULES) {
    out = out.replace(rule, (...m) => {
      if (check && !check(m[0])) return m[0];
      counts[kind] = (counts[kind] || 0) + 1;
      return keep ? m[1] + MASK : MASK;
    });
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { text: out, counts, total };
}

function findLinks(input) {
  return [...asText(input).matchAll(LINK)].map(m => m[0]);
}

/** 연락처(메일 · 전화) 앞뒤 40자 안에 실명이 있는가. 가리기 전 원문으로 본다.
 *  앱이 먼저 가려 보낸 자리(●●●)도 앞뒤 40자 안에 정밀한 실명 꼴(KOREAN_NAME · LATIN_NAME)이 있으면 같은 조합으로 본다. 평범한 낱말 + ●●●는 잡지 않는다.
 *  호칭 없는 실명(김민수 010-…)은 연락처 앞뒤 20자 안에 홀로 선 성씨 낱말(BARE_NAME, 흔한 낱말 제외)이 있을 때 잡는다. 어절 경계는 원문 전체에서 본다. */
function nameNearContact(input) {
  const text = asText(input);
  const spans = [];
  for (let at = text.indexOf(MASK); at >= 0; at = text.indexOf(MASK, at + MASK.length)) spans.push([at, at + MASK.length]);
  for (const [kind, , rule] of MASK_RULES) {
    if (!CONTACT_KINDS.includes(kind)) continue;
    for (const m of text.matchAll(rule)) spans.push([m.index, m.index + m[0].length]);
  }
  if (!spans.length) return false;
  const bare = [...text.matchAll(BARE_NAME)].filter(m => bareName(m[0])).map(m => [m.index, m.index + m[0].length]);
  for (const [from, to] of spans) {
    const around = text.slice(Math.max(0, from - 40), from) + ' ' + text.slice(to, to + 40);
    if (KOREAN_NAME.test(around) || LATIN_NAME.test(around)) return true;
    if (bare.some(([start, end]) => end <= from && end >= from - 20 || start >= to && start <= to + 20)) return true;
  }
  return false;
}

/** 글 한 덩어리를 검사한다(앱 꼴). 막힌 글이어도 미리보기를 위해 가린 글을 함께 돌려준다. */
function scanText(input) {
  const source = asText(input);
  const secrets = findSecrets(source);
  const mask = maskPrivate(source);
  return {
    blocked: secrets.length > 0 || hasCommunitySecret(source),
    secrets,
    masked: mask.text,
    maskCounts: mask.counts,
    maskTotal: mask.total,
    links: findLinks(source),
    nameContact: nameNearContact(source),
  };
}

// meta는 짧은 글이나 글 목록만 담는다(업종 · 기능 같은 칸). 글마다 같은 검사를 돌리고 글이 아닌 값은 그대로 둔다.
function mapStrings(value, fn, at) {
  if (typeof value === 'string') return fn(value, at);
  if (Array.isArray(value)) return value.map((item, i) => mapStrings(item, fn, at + '.' + i));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn, at + '.' + k)]));
  return value;
}

/** 제목 · 본문 · meta를 한 번에 본다. 빠진 칸(undefined · null)은 그대로 둔다. 실명 + 연락처는 제목과 본문을 이어서도 본다. */
function inspectPost({ title, body, meta } = {}) {
  const fields = [];
  const run = (value, field) => { const r = scanText(value); fields.push([field, r, value]); return r.masked; };
  const masked = {
    title: title === undefined || title === null ? title : run(title, 'title'),
    body: body === undefined || body === null ? body : run(body, 'body'),
    meta: meta === undefined || meta === null ? meta : mapStrings(meta, run, 'meta'),
  };
  const maskCounts = {};
  for (const [, r] of fields) for (const [k, n] of Object.entries(r.maskCounts)) maskCounts[k] = (maskCounts[k] || 0) + n;
  return {
    blocked: fields.some(([, r]) => r.blocked),
    secrets: fields.flatMap(([field, r]) => r.secrets.map(s => ({ ...s, field }))),
    secretKinds: [...new Set(fields.flatMap(([, , value]) => secretKindsOf(value)))],
    maskCounts,
    maskTotal: fields.reduce((a, [, r]) => a + r.maskTotal, 0),
    links: fields.flatMap(([, r]) => r.links),
    nameContact: fields.some(([, r]) => r.nameContact) || nameNearContact(asText(title) + '\n' + asText(body)),
    masked,
  };
}

/** 글 묶음 검사(앱 꼴). 올릴 때는 masked 쪽만 보낸다. */
function scanPost({ title = '', body = '', meta = {} } = {}) {
  const r = inspectPost({ title, body, meta: meta || {} });
  return { blocked: r.blocked, secrets: r.secrets, maskCounts: r.maskCounts, maskTotal: r.maskTotal, links: r.links, nameContact: r.nameContact, masked: r.masked };
}

/** 앱 화면이 쓰는 입구. 글 하나(string)면 scanText, 글 묶음이면 scanPost와 같은 답에 사람 말 이름표를 더한다. */
function scanWithLabels(input) {
  const result = typeof input === 'string' || input == null ? scanText(input == null ? '' : input) : scanPost(input);
  const maskLabels = Object.keys(result.maskCounts).filter(kind => MASK_KIND_LABELS[kind]).map(kind => MASK_KIND_LABELS[kind]);
  const secretLabels = [...new Set(result.secrets.map(s => SECRET_KIND_LABELS[s.kind]).filter(Boolean))];
  return { ...result, maskLabels, secretLabels };
}

const serverKinds = counts => [...new Set(Object.keys(counts).map(kind => SERVER_MASK_KIND[kind]))];

/** 글 한 덩어리 검사(서버 꼴). 비밀값이면 글을 돌려주지 않는다. */
function scanCommunityText(input) {
  const text = asText(input);
  const r = scanText(text);
  const linkCount = r.links.length;
  if (r.blocked) return { blocked: true, secretKinds: secretKindsOf(text), text: null, maskedKinds: [], hasLink: linkCount > 0, linkCount, needsReview: false, reviewReasons: [] };
  const reviewReasons = r.nameContact ? ['name_with_contact'] : [];
  return { blocked: false, secretKinds: [], text: r.masked, maskedKinds: serverKinds(r.maskCounts), hasLink: linkCount > 0, linkCount, needsReview: reviewReasons.length > 0, reviewReasons };
}

/** meta 안의 칸 이름(키)들. 칸 이름에 숨긴 비밀값도 막는다. */
function metaKeys(value, out = []) {
  if (Array.isArray(value)) for (const item of value) metaKeys(item, out);
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) { out.push(k); metaKeys(v, out); }
  return out;
}

/** 글 · 댓글 한 건의 모든 칸을 한 번에 본다(서버 꼴). 한 칸이라도(meta 칸 이름 포함) 비밀값이면 전체를 막는다. */
function scanCommunityContent(fields = {}) {
  const r = inspectPost(fields || {});
  const linkCount = r.links.length;
  const keySecrets = metaKeys((fields || {}).meta).filter(hasCommunitySecret);
  if (keySecrets.length) {
    r.blocked = true;
    r.secretKinds = [...new Set([...r.secretKinds, ...keySecrets.flatMap(k => { const kinds = secretKindsOf(k); return kinds.length ? kinds : ['solio_secret']; })])];
  }
  if (r.blocked) return { blocked: true, secretKinds: r.secretKinds, maskedKinds: [], masked: false, hasLink: linkCount > 0, linkCount, needsReview: false, reviewReasons: [], title: null, body: null, meta: null };
  const maskedKinds = serverKinds(r.maskCounts), reviewReasons = r.nameContact ? ['name_with_contact'] : [];
  return { blocked: false, secretKinds: [], maskedKinds, masked: maskedKinds.length > 0, hasLink: linkCount > 0, linkCount, needsReview: reviewReasons.length > 0, reviewReasons, ...r.masked };
}
// </공용 검사기 본문>

module.exports = { MASK, validBizno, SOLIO_SECRET_SOURCE, SOLIO_SECRET, JWT, SECRET_RULES, MASK_RULES, SECRET_KIND_LABELS, MASK_KIND_LABELS, randomTokens, findSecrets, hasCommunitySecret, maskPrivate, findLinks, nameNearContact, scanText, scanPost, scanWithLabels, scanCommunityText, scanCommunityContent };
