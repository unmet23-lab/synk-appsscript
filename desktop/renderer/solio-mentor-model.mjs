/* 솔리오 「사람 멘토 피드백」 1단계의 순수 모델(정본 설계 docs/디자인/솔리오_추가기능_20261130/커뮤니티_사람멘토_설계.md 2절).
   화면(solio-mentor-room.mjs)과 본체(desktop/src/solio-mentor-anonymizer.cjs가 이 파일을 그대로 다시 내보낸다)가 같은 규칙을 쓴다. DOM · Node 모듈이 없다.
   - 결정적 익명화: 같은 입력이면 늘 같은 가린 글과 같은 항목 번호가 나온다. 손님 PC에서만 돈다.
   - 동의 해시: packet_sha256 = SHA-256(익명화 요약의 UTF-8 바이트),
     consent_hash = SHA-256(canonical_json({ allow_reassign, packet_sha256, question, title, unmasked_fields })) — RFC 8785(JCS) 꼴(설계 2.1 ⑤).
   - 서버로 나가는 것은 다섯 가지뿐이다: 익명화 요약(packet), 가림을 푼 칸(unmasked_fields), 의뢰 제목(title, 관점은 끝 괄호), 질문(question), 다시 배정 동의(allow_reassign). note 칸은 없다 */

export const MENTOR_PRICE = Object.freeze({ amountKrw: 49000, platformFeeKrw: 14700, mentorPayoutKrw: 34300, feeRate: 0.3 });
export const PERSPECTIVES = Object.freeze(['사업성', '시장', '재무', '발표']);
export const LIMITS = Object.freeze({ title: 120, questionLines: 3, questionLine: 200, packetChars: 60000, planChars: 200000, extraMasks: 20, extraMask: 80, disputeReason: 1000 });
const HOUR = 3600 * 1000, DAY = 24 * HOUR;
/* 파기: 예약은 동의 시각 + 29일 23시간, 열람은 동의 시각 + 30일을 절대 넘기지 않는다(설계 2.4). 이의 제기는 제출부터 7일 */
export const RETENTION = Object.freeze({ purgeAfterMs: 29 * DAY + 23 * HOUR, hardLimitMs: 30 * DAY, disputeMs: 7 * DAY });
export const CONSENT_VERSION = 'mentor-consent-v1';
export const FEEDBACK_DECISIONS = Object.freeze(['apply', 'later', 'disagree']);

/* 동의 문구(설계 2.1 ④의 정직한 글을 그대로 담는다) */
export const CONSENT_TEXT = Object.freeze({
  sends: '보내는 것: 위 익명화 요약 본문, 가림을 푼 칸의 이름과 값, 의뢰 제목 원문, 질문 원문입니다.',
  notSent: '보내지 않는 것: 계획서 원본 파일, 별도로 놓은 회사 자료(매출 장부 등), 가림을 풀지 않은 회사 이름 · 대표 이름 · 연락처입니다. 본문에 직접 붙여 넣은 민감한 수치는 3단계 「더 가릴 말」에서 가려 주세요.',
  retention: '열람 권한은 동의 시각부터 30일이 지나면(또는 「지금 지우기」 요청 시 그 즉시) 차단되며, 서버 파일은 즉시 파기합니다(저장소 일시 장애 시 자동 재시도로 완료 시점까지 파기).',
  reassign: '처음 배정된 멘토가 수락하지 않거나 기한을 넘기면 다른 멘토에게 다시 배정되고, 새 멘토도 같은 자료를 볼 수 있습니다. 원하지 않으시면 「다시 배정하지 않고 취소」를 고르세요. 그때는 다시 배정하지 않고 바로 취소하고 전액 환불합니다.',
  price: `한 건에 ${MENTOR_PRICE.amountKrw.toLocaleString('ko-KR')}원입니다. 멘토가 피드백을 내기 전에 취소하면 전액 돌려드립니다.`,
  once: '이 동의는 이번 한 건에만 쓰이고, 다음 의뢰 때 다시 여쭙니다.',
  check: '위 내용을 확인했고, 이 한 건의 익명화 요약을 사람 멘토에게 보내는 데 동의합니다.',
  button: '동의하고 보내기',
});
/* 사전 점검 안내(설계 2.2 1번). 1단계는 저장된 결과만 외부 전송 없이 다시 읽고(READ), 새 심사는 사업계획서 방에서 따로 동의받아 돈다(AI) */
export const PRECHECK_READ_NOTICE = '이 PC에 이미 저장된 AI 심사 결과를 외부 전송 없이 다시 봅니다.';
export const PRECHECK_AI_NOTICE = '새 멘토 사전 점검은 계획서 본문만 SYNK 서버를 거쳐 Anthropic(Claude)으로 보내고, 함께 놓은 회사 자료는 보내지 않습니다(SYNK 서버는 저장하지 않습니다). 기존 사업계획서 방에서 회사 자료를 붙여 심사할 때는 별도로 목록 전체를 확인하고 동의받습니다.';

// ───────────── SHA-256 (동기, 순수 JS) ─────────────
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
export function utf8(text) { return new TextEncoder().encode(String(text)); }
export function sha256Hex(input) {
  const bytes = typeof input === 'string' ? utf8(input) : input instanceof Uint8Array ? input : utf8(String(input));
  const len = bytes.length, padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(bytes); padded[len] = 0x80;
  const view = new DataView(padded.buffer), bits = len * 8;
  view.setUint32(padded.length - 8, Math.floor(bits / 0x100000000)); view.setUint32(padded.length - 4, bits >>> 0);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const W = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3), s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  return Array.from(H, x => x.toString(16).padStart(8, '0')).join('');
}

// ───────────── RFC 8785(JCS) ─────────────
/* 키는 UTF-16 코드 단위 사전 순, 빈칸 없음, 글은 ECMAScript JSON.stringify 꼴, 숫자는 ECMAScript Number 직렬화(JCS 3.2.2.3).
   유한하지 않은 수 · undefined · 함수는 받지 않는다 */
export function canonicalJson(value) {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') { if (!Number.isFinite(value)) throw new TypeError('JCS: non-finite number'); return Object.is(value, -0) ? '0' : JSON.stringify(value); }
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (typeof value === 'object') {
    const keys = Object.keys(value).filter(k => value[k] !== undefined).sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
  }
  throw new TypeError('JCS: unsupported value');
}
/* 가림을 푼 칸: [{field, value}]를 field(같으면 value) 순으로 정렬한다(설계 2.1 ⑤) */
export function sortUnmasked(list) {
  return (Array.isArray(list) ? list : []).filter(x => x && typeof x.field === 'string' && typeof x.value === 'string').map(x => ({ field: x.field, value: x.value }))
    .sort((a, b) => (a.field < b.field ? -1 : a.field > b.field ? 1 : a.value < b.value ? -1 : a.value > b.value ? 1 : 0));
}
export function packetSha256(packet) { return sha256Hex(utf8(String(packet))); }
export function consentPayload({ packetSha256: digest, title, question, unmaskedFields, allowReassign }) {
  return { allow_reassign: allowReassign === true, packet_sha256: String(digest), question: String(question), title: String(title), unmasked_fields: sortUnmasked(unmaskedFields) };
}
export function consentHash(input) { return sha256Hex(canonicalJson(consentPayload(input))); }

// ───────────── 의뢰서 ─────────────
/* 관점(1~3개)은 제목 끝 괄호로 합친다. 따로 저장하는 칸이 없다(설계 2.1 ③) */
export function composeTitle(base, perspectives = []) {
  const picks = PERSPECTIVES.filter(p => (perspectives || []).includes(p)).slice(0, 3);
  const head = String(base ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return picks.length ? `${head} (${picks.join(', ')})` : head;
}
/* 질문은 세 줄까지, 줄마다 앞뒤 빈칸을 걷고 빈 줄을 뺀다 */
export function normalizeQuestion(text) {
  return String(text ?? '').replace(/\r\n?/g, '\n').split('\n').map(l => l.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()).filter(Boolean).slice(0, LIMITS.questionLines).join('\n');
}
/* 의뢰서 꼴 검사. 틀리면 code 하나 */
export function checkRequestForm({ titleBase, perspectives, question }) {
  const picks = (perspectives || []).filter(p => PERSPECTIVES.includes(p));
  if (!String(titleBase ?? '').trim()) return 'TITLE_REQUIRED';
  if (picks.length < 1 || picks.length > 3 || new Set(picks).size !== picks.length) return 'PERSPECTIVE_COUNT';
  if (composeTitle(titleBase, picks).length > LIMITS.title) return 'TITLE_TOO_LONG';
  const lines = String(question ?? '').replace(/\r\n?/g, '\n').split('\n').map(l => l.trim()).filter(Boolean);
  if (!lines.length) return 'QUESTION_REQUIRED';
  if (lines.length > LIMITS.questionLines) return 'QUESTION_LINES';
  if (lines.some(l => l.length > LIMITS.questionLine)) return 'QUESTION_TOO_LONG';
  return null;
}

// ───────────── 결정적 익명화 ─────────────
const BANKS = '국민|신한|우리|하나|농협|기업|산업|수협|카카오뱅크|토스뱅크|케이뱅크|SC제일|제일|씨티|대구|부산|경남|광주|전북|제주|새마을금고|신협|우체국|IBK|KB|NH';
const SIDO = '서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|충청북도|충청남도|전북|전남|전라북도|전라남도|경북|경남|경상북도|경상남도|제주';
const NAME_END = '(?=(?:님|씨|은|는|이|가|의|와|과|을|를|도|에게|에서|에|께|으로|로|랑|까지|부터|만|처럼|보다|한테)?(?:$|[^가-힣A-Za-z0-9]))';
/* 사람 · 고객사 칸 뒤에 흔히 오는 보통 낱말(이름이 아니다) */
const PERSON_STOP = new Set(['키워드', '특징', '가격', '매장', '고객층', '기술', '제품군', '분야', '연락처', '성함', '상품', '메뉴', '제품', '서비스', '이사', '사례', '기업', '브랜드', '고객', '업종', '사업', '아이템', '작품', '모델', '성과', '지표', '이미지', '번호', '전화', '메일', '주소', '경력', '약력', '소개', '인사', '역할', '직함', '한명', '한분', '본인', '자신', '혼자', '이력', '포함']);
const CLIENT_STOP = new Set(['확보', '발굴', '관리', '유치', '만족', '확대', '다변화', '리스트', '목록', '수', '수가', '수는', '수를', '이탈', '유지', '계약', '정보', '대상', '현황', '명단', '후보', '요구', '반응', '사례', '중', '모두', '전체', '다수', '일부']);
const COMPANY_STOP = new Set(['설립', '전환', '형태', '법인', '입니다', '이며', '이고', '예정', '등기', '설립예정', '등록', '형태로', '으로', '로',
  '사업계획서', '계획서', '제안서', '보고서', '소개서', '문서', '대표', '대표이사', '대표자', '담당자', '창업자', '임원', '직원', '팀장', '이사',
  '개요', '소개', '현황', '전략', '계획', '내용', '목차', '요약', '당사', '본사', '자사', '귀사', '우리',
  // 5차 CA1 · GA1: 법인 표기 뒤에 흔히 오는 보통 낱말(「한빛 (주) 임직원」 「다온 주식회사 계약을 체결했습니다」)
  '임직원', '관계자', '구성원', '계약', '협약', '체결', '연혁', '일동', '임원진', '직원들', '관련', '소속', '명의', '측']);
/* 사람 칸 값 뒤에 이어 적은 다음 칸 이름(「대표자: 홍길동 / 연락처: …」). 이름으로 잇지 않고 멈춘다 */
const FIELD_LABEL_STOP = new Set(['연락처', '전화', '전화번호', '이메일', '메일', '업종', '업태', '종목', '주소', '소재지', '회사명', '상호', '직위', '직책', '소속', '부서', '설립일', '사업자번호', '계좌',
  '기업명', '상호명', '업체명', '법인명', '성명', '담당자', '대표', '대표자', '대표이사', '휴대폰', '핸드폰', '팩스', '홈페이지', '웹사이트', '생년월일', '학력', '경력', '매출', '자본금', '직원수', '비고', '역할', '담당',
  // 6차 CA2: 짧은 프로필 · 개요 칸 이름(「대표: 김민수 / 지분: 60%」 「대표자: 홍길동, 전공: 경영학」)
  '지분', '전공', '지역', '나이', '성별', '국적', '특기', '분야', '인원', '규모', '위치', '국가', '도시', '언어', '예산', '기간', '일정', '목표', '성과', '현황', '상태', '등급', '점수', '비율']);
/* 5차 GA3 · GA15: 이어 적은 낱말 뒤에 쌍점이 오면 다음 칸 이름일 수 있다. 칸 이름처럼 끝나는 낱말(「사업자등록번호:」 「설립일자:」)은 사람으로 잡지 않는다 */
const LABELISH_END = /(?:번호|주소|일자|기간|분야|목표|금액|규모|현황|계획|정보|사항|내용|연도|일시|구분|형태|업무)$/;
/* 칸 이름과 이름 사이: 쌍점이 있거나 빈칸이 하나 이상이다(「대표님께」 「고객사로」는 칸이 아니다) */
const GAP = '(?:\\s*[:：]\\s*|\\s+)';
/* 사람 칸의 이름 자리: 따옴표는 받아 두고, 한글은 낱말 끝(경계)까지 통째로 잡은 뒤 splitName이 조사를 뗀다.
   영문 이름은 대문자로 시작하는 두세 낱말(「Jane Doe」 「Kim Min-su」) */
const PERSON_VALUE = `["“'‘「『]?([가-힣]{2,10}(?=$|[^가-힣A-Za-z0-9])|[A-Z][a-z]+(?:-[A-Za-z]+)?(?:[ \\t]+[A-Z][a-z]+(?:-[A-Za-z]+)?){1,2}(?![A-Za-z]))`;
/* 이름 뒤에 붙는 호칭 · 조사(이름 낱말 끝에서만 뗀다) */
const NAME_SUFFIX = /^(?:님|씨)?(?:은|는|이|가|의|와|과|을|를|도|에게|에서|에|께|으로|로|랑|까지|부터|만|처럼|보다|한테)?$/;
/* 칸 이름 뒤 영문 여러 낱말 상호: 대문자로 시작하는 낱말 둘 이상(사이에 소문자 연결어 「of」 「the」 「&」 …를 받는다. 「The Bank of Korea」).
   뒤에 영문 법인 접미사(「LLC」 「Inc.」 「Co., Ltd.」)가 붙으면 한 낱말 상호도 받고 접미사까지 통째로 잡는다(「Hanbit Inc.」) */
/* 5차 GA29 · CA8: 숫자로만 된 낱말 바로 뒤에 한글이 붙은 것(「2020년」 「1분기」 「3차」)은 상호 낱말로 받지 않는다.
   6차 GA7: 4자리 연도는 뒤에 상호 낱말(대문자로 시작)이 더 이어지지 않는 끝자리(「Hanbit Tech 2020」 「Hanbit Tech 2020 founded」)만 뺀다
   (「Studio 2000 Labs」는 통째로 받는다).
   6차 GA8: 바로 뒤에 쌍점이 오는 낱말(「CEO:」 「Phone:」)은 다음 칸 이름이라 받지 않는다 */
const LATIN_WORD = '[A-Z][A-Za-z0-9&]*', LATIN_NEXT = '(?:[ \\t]+(?:of|the|and|for|in|on|at|to|de|la|da|von|van|&))*[ \\t]+(?!\\d+(?=[가-힣]))(?!(?:19|20)\\d{2}(?![A-Za-z]|[ \\t]+[A-Z]))(?![A-Z0-9][A-Za-z0-9&]*[ \\t]*[:：])[A-Z0-9][A-Za-z0-9&]*';
const LATIN_SUFFIX = '(?:(?:,[ \\t]*|[ \\t]+)(?:Co\\.?,?[ \\t]*Ltd\\.?|Inc\\.?|Corp\\.?|Corporation|Ltd\\.?|LLC|LLP|GmbH|PLC|Pte\\.?[ \\t]*Ltd\\.?)(?![A-Za-z0-9&]))';
/* 5차 GA14 · 6차 GA15: 긴 영문 상호(「National Bank of New York Mellon Trust Company Asset Management Services」)도 통째로 가리게 이어지는 낱말을 스물넷까지 받는다 */
const LATIN_MULTI = `(?:${LATIN_WORD}(?:${LATIN_NEXT}){0,24}${LATIN_SUFFIX}+|${LATIN_WORD}(?:${LATIN_NEXT}){1,24}(?![A-Za-z0-9&]))`;
const LABEL = { email: '이메일', rrn: '주민번호', bizno: '사업자번호', account: '계좌', phone: '연락처', address: '주소', company: '회사', client: '고객사', person: '대표', name: '사람', extra: '가림' };
/* 우선순위 차례. 앞 규칙이 잡은 자리와 겹치는 뒤 규칙은 버린다 */
const RULES = [
  { kind: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g },
  { kind: 'rrn', re: /(?<![\d-])\d{6}-[1-8]\d{6}(?![\d-])/g },
  /* 칸 이름이 붙은 하이픈 없는 주민번호(「주민등록번호: 9001011234567」). 칸 이름은 두고 번호만 가린다 */
  { kind: 'rrn', group: true, digits: true, re: /(?:주민등록번호|주민번호)\s*[:：]?\s*(\d{6}[1-8]\d{6})(?!\d)/dg },
  { kind: 'account', re: new RegExp(`(?:${BANKS})(?:은행)?\\s*(?:계좌(?:번호)?)?\\s*[:：]?\\s*\\d[\\d-]{8,}\\d(?![\\d-])`, 'g') },
  /* 은행 이름 없이 계좌 칸 이름만 있는 번호(「계좌번호: 123-456-789012」). 칸 이름은 두고 번호만 가린다 */
  { kind: 'account', group: true, digits: true, re: /(?:입금계좌|정산계좌|계좌번호|계좌)\s*[:：]?\s*(\d[\d-]{8,}\d)(?![\d-])/dg },
  { kind: 'bizno', re: /(?<![\d-])\d{3}-\d{2}-\d{5}(?![\d-])/g },
  /* 칸 이름이 붙은 하이픈 없는 사업자번호(「사업자등록번호: 1234567890」) */
  { kind: 'bizno', group: true, digits: true, re: /사업자(?:등록)?번호\s*[:：]?\s*(\d{10})(?!\d)/dg },
  { kind: 'phone', re: /(?<![\d+-])(?:\+82[-\s.]?(?:0?1[016789]|0?2|0?[3-6]\d|0?70)[-\s.]?\d{3,4}[-\s.]?\d{4}|0(?:1[016789]|2|[3-6]\d|70|50\d?)[-\s.]?\d{3,4}[-\s.]?\d{4}|\(0(?:1[016789]|2|[3-6]\d|70|50\d?)\)[-\s.]?\d{3,4}[-\s.]?\d{4}|0(?:1[016789]|2|[3-6]\d|70|50\d?)\)[-\s.]?\d{3,4}[-\s.]?\d{4}|\+(?!82)\d{1,3}[-\s.]\d{1,4}[-\s.]\d{3,4}[-\s.]?\d{3,4})(?![\d-])/g },
  { kind: 'address', re: new RegExp(`(?:${SIDO})(?:특별자치시|특별자치도|특별시|광역시|도|시)?(?:\\s+[가-힣0-9]+(?:시|군|구|읍|면))*\\s+(?:[가-힣0-9.]+(?:로|길)(?:\\s*\\d+(?:번길|번안길))?\\s*\\d+(?:-\\d+)?|[가-힣0-9]+(?:동|리|가)\\s*\\d+(?:-\\d+)?(?:번지)?)(?:,?\\s*\\d+층)?(?:\\s*\\d+호)?`, 'g') },
  /* 칸 이름(주소 · 소재지 · 사업장) 뒤 시 · 도를 뺀 주소(「주소: 강남구 테헤란로 123」 「소재지: 분당구 판교역로 235」) */
  { kind: 'address', group: true, re: /(?:주소|소재지|사업장)[ \t]*[:：]?[ \t]*((?:[가-힣]+(?:시|군|구)[ \t]+)+(?:[가-힣0-9.]+(?:로|길)(?:[ \t]*\d+(?:번길|번안길))?[ \t]*\d+(?:-\d+)?|[가-힣0-9]+(?:동|리|가)[ \t]*\d+(?:-\d+)?(?:번지)?)(?:,?[ \t]*\d+층)?(?:[ \t]*\d+호)?)/dg },
  /* 칸 이름 뒤 빈칸이 든 영문 여러 낱말 상호(「거래처: Blue Ocean Labs」 「회사명: Green River Systems」)는 통째로 잡는다 */
  { kind: 'client', group: true, re: new RegExp(`(?:고객사|거래처|협력사|납품처)${GAP}(${LATIN_MULTI})`, 'dg') },
  { kind: 'company', group: true, re: new RegExp(`(?:(?:회사명|기업명|상호명|업체명|법인명)${GAP}|상호\\s*[:：]\\s*)(${LATIN_MULTI})`, 'dg') },
  { kind: 'client', group: true, re: new RegExp(`(?:고객사|거래처|협력사|납품처)${GAP}((?:주식회사|㈜|\\(주\\))?\\s*[가-힣A-Za-z0-9&]{2,20}?)${NAME_END}`, 'dg'), stop: CLIENT_STOP },
  /* 한국어 법인 표기는 모호하지 않은 차례로 세 번 돈다.
     1) 붙여 쓴 뒤 표기(「한빛(주)」 「한빛주식회사」): 빈칸이 없으니 앞 낱말이 이름이다(「한빛(주) 사업계획서」의 「한빛」을 먼저 잡는다) */
  { kind: 'company', re: new RegExp(`(?<![가-힣A-Za-z0-9&])([가-힣A-Za-z0-9&]{2,20})(?:㈜|\\(주\\)|주식회사|유한회사)${NAME_END}`, 'dg'), key: 1 },
  /* 2) 앞 표기(「(주)한빛」 「주식회사 한빛」): 앞에 글자가 붙어 있지 않고, 표기와 이름 사이는 가로 빈칸만(줄을 넘지 않는다).
     잡힌 이름이 보통 낱말(「(주) 사업계획서」 「주식회사 대표」)이면 건너뛰고 3)에 맡긴다 */
  { kind: 'company', re: new RegExp(`(?<![가-힣A-Za-z0-9])(?:주식회사|유한회사|㈜|\\(주\\))[ \\t]*([가-힣A-Za-z0-9&]{2,20}?)${NAME_END}`, 'dg'), key: 1,
    // 5차 CA1 · 6차 GA6: 숫자 날짜 · 수량 낱말(「주식회사 2026년도 사업계획서」의 「2026년도」)만 이름이 아니다. 3)이 앞 낱말을 잡게 둔다.
    // 숫자로 시작하는 상호(「(주)11번가」 「㈜29CM」 「주식회사 365플러스」)는 가린다
    skip: name => /^\d+(?:년|년도|월|일|분기|차|회|호|개|명|원|%)?$/.test(name) },
  /* 3) 띄어 쓴 뒤 표기(「한빛 주식회사 대표」): 앞 낱말이 보통 낱말 · 숫자 날짜(「2023년」) · 조사로 끝나는 낱말(「우리는」 「한빛과」)이면 이름이 아니다 */
  { kind: 'company', re: new RegExp(`(?<![가-힣A-Za-z0-9&])([가-힣A-Za-z0-9&]{2,20})[ \\t]+(?:㈜|\\(주\\)|주식회사|유한회사)${NAME_END}`, 'dg'), key: 1,
    skip: name => /^\d+(?:년|월|일|분기|차|회|호|개|명|원)?$/.test(name) || /[은는을를의와과도에이가]$/.test(name) },
  { kind: 'company', re: /\b([A-Z][A-Za-z0-9&]*(?:\s+[A-Z][A-Za-z0-9&]*){0,3})\s*,?\s*(?:Co\.,?\s*Ltd\.?|Inc\.?|Corp\.?|Ltd\.?|LLC)(?![A-Za-z])/dg, key: 1 },
  /* 법인 표기 없이 칸 이름으로 적은 회사(「회사명: 한빛상점」). 「상호」만은 쌍점이 있어야 칸으로 본다(「상호 협력」은 칸이 아니다) */
  { kind: 'company', group: true, re: new RegExp(`(?:(?:회사명|기업명|상호명|업체명|법인명)${GAP}|상호\\s*[:：]\\s*)((?:주식회사|㈜|\\(주\\))?\\s*[가-힣A-Za-z0-9&]{2,20}?)${NAME_END}`, 'dg'), stop: COMPANY_STOP },
  { kind: 'person', group: true, human: true, re: new RegExp(`(?:대표이사명|대표이사|대표자명|대표자|공동대표명|공동대표|창업자명|창업자|대표명|대표)${GAP}${PERSON_VALUE}`, 'dg'), stop: PERSON_STOP },
  { kind: 'name', group: true, human: true, re: new RegExp(`(?:성명|담당자명|담당자)${GAP}${PERSON_VALUE}`, 'dg'), stop: PERSON_STOP },
];
/* 두 글자 이름이 다시 나온 자리: 앞은 글 시작 · 빈칸 · 문장부호, 뒤는 흔한 조사나 빈칸 · 문장부호여야 한다(「김봄이 맡습니다」는 잡고 「김봄날」은 두지 않는다) */
const SHORT_NAME_END = '(?=(?:씨|님|대표)?(?:이|가|은|는|을|를|의|와|과|도|만|께|에게|에서|으로|로|랑|한테)?(?:$|[^가-힣A-Za-z0-9]))';
const SEP = '\n\u0000\n';
/* 사람 칸 값 뒤에 이어 적은 다음 이름: 가로 빈칸 · 구분 기호(쉼표 · 빗금 · 가운뎃점) 뒤 이름 자리 */
/* 「및」 「와」 「과」로 이은 공동대표(「공동대표: 김민수 및 박지훈」)도 받는다. 앞 이름 끝의 「와」 「과」를 splitName이 뗐으면(「김민수와 박지훈」) 빈칸 뒤 이름(NAME_AFTER_JOIN)도 잇는다 */
const NAME_CONT = new RegExp(`^[ \\t]*(?:[,，/·・ㆍ][ \\t]*|(?:및|와|과)[ \\t]+)${PERSON_VALUE}`, 'd');
const NAME_AFTER_JOIN = new RegExp(`^[ \\t]+${PERSON_VALUE}`, 'd');
const NAME_CONT_STOP = new Set(['그리고', '및', '또는', '또한', '그외', '이하', '외', '함께', '같이']);
const letterOf = n => { let s = ''; for (let k = n; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + ((k - 1) % 26)) + s; return s; };
/* 반복 검색 키: 빈칸을 걷되 영문 · 숫자 낱말 사이 빈칸은 하나로 남긴다(「Blue Ocean Labs」가 「BlueOceanLabs」가 되면 다시 나온 자리를 못 찾는다) */
/* 뒤 영문 법인 접미사(「Blue Ocean Labs LLC」 「Hanbit Inc.」 「Hanbit Co., Ltd.」)는 키에서 떼어 꾸밈말 없이 다시 나온 「Blue Ocean Labs가」 「Hanbit은」도 찾는다(가림 구간은 접미사까지 통째) */
const LATIN_SUFFIX_END = /(?:(?:,\s*|\s+)(?:Co\.?,?\s*Ltd\.?|Inc\.?|Corp\.?|Corporation|Ltd\.?|LLC|LLP|GmbH|PLC|Pte\.?\s*Ltd\.?))+$/i;
const keyNorm = s => {
  const k = String(s).trim().replace(/\s+/g, (sp, i, str) => (/[A-Za-z0-9&.]/.test(str[i - 1] || '') && /[A-Za-z0-9&]/.test(str[i + sp.length] || '') ? ' ' : ''))
    .replace(/^(?:주식회사|유한회사|㈜|\(주\))\s?|\s?(?:㈜|\(주\)|주식회사|유한회사)$/g, '');
  const bare = k.replace(LATIN_SUFFIX_END, '').trim();
  return bare || k;
};
/* 한글 이름 낱말(경계까지 통째)에서 이름만 남긴다. 낱말 끝에 바로 경계가 오면 2~3자 전체가 이름이다(「박지은」을 「박지」+「은」으로 자르지 않는다).
   4자 이상이면 뒤의 호칭 · 조사를 떼어 3자, 다음 2자 순으로 본다(「홍길동이」 → 홍길동, 「김봄에게」 → 김봄). 떼어 낼 것이 없으면 4자 이름 그대로.
   돌려주는 것: { name, prefixes }. prefixes는 조사를 뗄 수 있는 모든 앞부분(보통 낱말 걸러내기용) */
/* 이름 뒤에 붙는 서술격 어미(「홍길동입니다」 「김철수이며」 「대표께서」). 떼고 남은 2자 이상만 이름으로 본다 */
const PRED_END = /(?:이었습니다|였습니다|이십니다|입니다|이시며|이시고|이며|이고|이신|이시|께서는|께서|에서는|에서도|이라는|이라고|으로서|로서)$/;
/* 조사로 끝나는 3자 낱말(「박지은」 「김봄이」)이 3자 이름인지 2자 이름 + 조사인지 문서 전체로 가린다.
   A) 문서 어딘가에 3자 낱말 뒤 조사 · 호칭이 붙은 자리(「박지은이」 「김하은은」)가 있으면 3자 이름
   B) 앞 2자가 문서 어딘가에서 다른 조사 · 호칭 · 경계로 나오면(「김봄은」 「김봄,」 「김봄 」) 2자 이름
   C) 그 밖에는 칸에 쌍점이 있으면(「대표자: 박지은 경영 총괄」) 3자 이름. 쌍점이 없으면 뒤에 빈칸 · 줄바꿈을 두고 직함 · 칸 · 끝맺음이 아닌 한글 낱말이 올 때만 2자로 자른다
   after: 낱말 바로 뒤 글(줄바꿈 포함 24자), all: 문서 전체, hasColon: 칸 이름 뒤 쌍점 유무 */
const NAME_PARTICLE = '(?:이|가|은|는|을|를|의|와|과|도|만|께|에게|에서|으로|로|랑|한테)';
const NAME_TITLE_NEXT = /^(?:씨|님|대표|이사|팀장|실장|본부장|과장|부장|차장|대리|사원|주임|매니저|책임|선임|연구원|교수|박사|변호사|회계사|노무사|세무사|경영|총괄|직위|직책|소속|연락처|이메일|드림|올림|배상|작성)/;
function threeLetterIsName(word, after, all, hasColon) {
  if (new RegExp(`(?<![가-힣A-Za-z0-9])${word}(?:(?:씨|님)${NAME_PARTICLE}?|${NAME_PARTICLE})(?![가-힣])`).test(all)) return true;
  const stem2 = word.slice(0, 2);
  for (const m of all.matchAll(new RegExp(`(?<![가-힣A-Za-z0-9])${stem2}((?:씨|님)?${NAME_PARTICLE}?)(?![가-힣])`, 'g'))) if (m[1] !== word[2]) return false;
  if (hasColon) return true;
  // 5차 GA2 · CA2: 줄을 넘겨다보지 않는다. 표 줄 끝의 3자 이름(「담당자 김하은⏎영업 총괄」)을 다음 줄 낱말 때문에 자르지 않는다
  const next = /^[ \t]+([가-힣]+)/.exec(after);
  return !next || NAME_TITLE_NEXT.test(next[1]);
}
function splitName(word, after = '', { all = '', hasColon = false } = {}) {
  const pm = word.match(PRED_END);
  if (pm && word.length - pm[0].length >= 2) word = word.slice(0, word.length - pm[0].length);
  const prefixes = [];
  for (let p = Math.min(4, word.length); p >= 2; p--) if (NAME_SUFFIX.test(word.slice(p))) prefixes.push(word.slice(0, p));
  let name = null;
  if (word.length <= 3) {
    if (/[님씨]$/.test(word) && word.length === 3) name = word.slice(0, 2);
    else if (!pm && word.length === 3 && /[이가은는을를의와과도만]$/.test(word) && !threeLetterIsName(word, after, all, hasColon)) name = word.slice(0, 2);
    else name = word;
  } else name = prefixes.find(x => x.length < word.length) || (word.length === 4 ? word : null);
  if (pm && !prefixes.includes(word)) prefixes.push(word);
  return { name, prefixes };
}
/* 영문 이름 · 회사명: 대소문자를 가리지 않고 단어 경계에서만 다시 찾는다(「Hanbit」 → 「HANBIT」도) */
const latinKey = s => /[A-Za-z]/.test(s) && /^[A-Za-z0-9&.\-' ]+$/.test(s);
const overlaps = (spans, s, e) => spans.some(x => s < x.end && e > x.start);
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* 글 셋(계획서 본문 text, 제목 title, 질문 question)을 한 번에 가린다. 같은 값은 셋 어디에 있어도 같은 자리표시가 된다.
   extraMasks: 손님이 더 가릴 구문, unmask: 가림을 풀 항목 id 목록(가림 · 추가 가림은 풀지 않는다).
   항목 id는 차례 번호(phone-2)가 아니라 항목 고유의 안정 키 `${kind}:${SHA-256(kind와 key) 앞 16자}`다. 추가 가림으로 검출 목록이 바뀌어도 이전에 푼 항목이 다른 항목으로 옮겨 붙지 않는다.
   (원문 값을 id에 담지 않아 짧고, 본체 인자 거르기의 길이 한도 안에 든다)
   돌려주는 것: { packet, title, question, detections:[{id, kind, label, original, token, masked, count, locked, warn}], unmaskedFields:[{field, value}],
     extraMasks:[{phrase, matched, overlapped}] } — matched: 글에서 찾았는지, overlapped: 실제로 자동 검출과 겹쳐 그 항목과 함께 가렸는지 */
export function anonymize({ text = '', title = '', question = '', extraMasks = [], unmask = [] } = {}) {
  const parts = [String(text ?? ''), String(title ?? ''), String(question ?? '')].map(p => p.replace(/\u0000/g, ''));
  const all = parts.join(SEP);
  const entities = new Map();
  /* 번호는 마지막에 실제로 남은 항목에만 만든 차례대로 붙인다(겹쳐 합쳐진 잡힘이 번호를 먹지 않게) */
  const entity = (kind, key, original) => {
    const k = kind + '\u0001' + key;
    if (!entities.has(k)) entities.set(k, { kind, original, key, count: 0, locked: false });
    return entities.get(k);
  };
  /* 손님이 더 가린 구문(extraSpans)과 자동 검출(autoSpans)을 따로 모은 뒤 합친다.
     추가 가림과 겹쳤다는 까닭으로 자동 검출(계좌 · 전화 · 메일 …)을 버리지 않는다(버리면 그 PII가 그대로 나간다) */
  const autoSpans = [];
  const add = (start, end, ent) => { if (end <= start || overlaps(autoSpans, start, end)) return false; autoSpans.push({ start, end, ent: typeof ent === 'function' ? ent() : ent }); return true; };
  const extras = [...new Set((Array.isArray(extraMasks) ? extraMasks : []).map(x => String(x ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim()).filter(x => x && x.length <= LIMITS.extraMask))].slice(0, LIMITS.extraMasks);
  /* 추가 가림끼리 겹치면 뒤 구간을 버리지 않는다: 모든 일치 구간을 모아 겹친 것들을 합집합 [가장 이른 시작, 가장 늦은 끝] 하나로 가린다 */
  const hits = [], matched = new Set(), overlappedAuto = new Set();
  for (const phrase of extras) for (const m of all.matchAll(new RegExp(escapeRe(phrase), 'g'))) { hits.push({ start: m.index, end: m.index + m[0].length, phrase }); matched.add(phrase); }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const extraSpans = [];
  for (let i = 0; i < hits.length;) {
    const head = hits[i], phrases = new Set([head.phrase]);
    let end = head.end;
    for (i++; i < hits.length && hits[i].start < end; i++) { phrases.add(hits[i].phrase); end = Math.max(end, hits[i].end); }
    extraSpans.push({ start: head.start, end, phrases, ent: entity('extra', head.phrase, head.phrase) });
  }
  /* 칸이 잡은 값 하나를 가린다. 한글 이름은 낱말 끝까지 잡은 것에서 서술 어미 · 조사를 뗀다. 조사를 뗄 수 있는 앞부분 하나라도 보통 낱말이면(「대표 메뉴는」) 이름이 아니다 */
  /* 돌려주는 것: false(값이 아니다) 또는 { joined }. joined는 이름 낱말 끝의 「와」 「과」 한 자를 뗐는지(「김민수와 박지훈」의 다음 이름을 잇는다) */
  const takeValue = (rule, got, gs, hasColon = false) => {
    let value = got.trim(), joined = false;
    const lead = got.length - got.trimStart().length;
    if (rule.human && /^[가-힣]+$/.test(value)) {
      const end = gs + lead + value.length;
      const { name, prefixes } = splitName(value, all.slice(end, end + 24), { all, hasColon });
      if (!name || prefixes.some(x => rule.stop?.has(x))) return false;
      joined = name.length === value.length - 1 && /[와과]$/.test(value);
      value = name;
    }
    if (!value || rule.stop?.has(value) || rule.stop?.has(keyNorm(value))) return false;
    const key = rule.digits ? value.replace(/[\s.-]/g, '') : keyNorm(value);
    add(gs + lead, gs + lead + value.length, () => entity(rule.kind, key, value));
    return { joined };
  };
  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    for (const m of all.matchAll(rule.re)) {
      if (rule.group) {
        const [gs, ge] = m.indices[1];
        const colon = /[:：]/.test(all.slice(m.index, gs));
        // 5차 GA2 · GA28 · GA31: 칸 이름과 값 사이가 탭인 표(「대표자⏎김하은」의 탭 칸)도 쌍점처럼 3자 이름을 자르지 않는다
        const delim = /[:：\t]/.test(all.slice(m.index, gs));
        const first = takeValue(rule, m[1], gs, delim);
        if (!first) continue;
        // 사람 칸에 쉼표 · 빗금 · 가운뎃점 · 「및」 「와」 「과」로 이어 적은 이름(「공동대표: 김민수, 박지훈」 「대표자: 김민수 / 박지훈」 「공동대표: 김민수 및 박지훈」)도 하나씩 가린다.
        // 쉼표 · 및 · 와 · 과는 칸에 쌍점이 있을 때만 잇는다(「대표 홍길동, 그리고 …」의 보통 말을 이름으로 잡지 않게).
        // 다음 칸 이름(「/ 연락처: …」 「, 업종: …」)이 오면 멈춘다
        if (rule.human) {
          let at = ge, joined = first.joined;
          for (let n = 0; n < 5; n++) {
            const rest = all.slice(at, at + 40);
            let c = NAME_CONT.exec(rest), afterJoin = false;
            if (!c && joined) { c = NAME_AFTER_JOIN.exec(rest); afterJoin = !!c; }
            if (!c || (!colon && (afterJoin || /^[ \t]*(?:[,，]|및|와|과)/.test(c[0])))) break;
            const vs = at + c.indices[1][0], ve = at + c.indices[1][1];
            if (FIELD_LABEL_STOP.has(c[1]) || NAME_CONT_STOP.has(c[1])) break;
            // 5차 GA3 · GA15: 뒤에 쌍점이 와도 사람 이름에 역할을 붙인 것(「박지훈: 개발 총괄」)이면 이름으로 잡고 그 자리에서 멈춘다.
            // 칸 이름처럼 보이는 낱말(「연락처:」 「사업자등록번호:」)이면 잡지 않고 멈춘다
            const labelNext = /^[ \t]*[:：]/.test(all.slice(ve));
            // 6차 CA2: 영문 후보 뒤에 쌍점이 오면(「Phone Number:」 「Email:」 「Role:」) 다음 칸 이름이니 잡지 않고 멈춘다
            if (labelNext && (/^[가-힣]+$/.test(c[1]) ? c[1].length > 4 || LABELISH_END.test(c[1]) || PERSON_STOP.has(c[1]) || COMPANY_STOP.has(c[1]) : true)) break;
            const got = takeValue(rule, c[1], vs, delim);
            if (!got || labelNext) break;
            joined = got.joined;
            at = ve;
          }
        }
      } else if (rule.key) {
        const name = m[rule.key];
        if (!name || COMPANY_STOP.has(name) || rule.skip?.(name)) continue;
        // 꾸밈말과 이름만 가린다. 이름 뒤 조사는 앞보기(NAME_END)라 잡힌 글에 들지 않는다
        add(m.index, m.index + m[0].length, () => entity(rule.kind, keyNorm(name), m[0].trim()));
      } else {
        // 메일은 점 · 하이픈이 주소의 일부라 지우지 않는다(「a-b@」와 「ab@」는 다른 사람이다). 앞 로컬 파트는 대소문자를 지키고 도메인만 소문자로 맞춘다.
        // 전화는 괄호도 걷는다(「02)555-1234」와 「(02)555-1234」 「02-555-1234」는 같은 번호다)
        const key = rule.kind === 'email' ? (([local, domain]) => `${local}@${domain.toLowerCase()}`)(m[0].trim().split('@'))
          : rule.kind === 'phone' ? m[0].replace(/[\s.()-]/g, '') : m[0].replace(/[\s.-]/g, '');
        add(m.index, m.index + m[0].length, () => entity(rule.kind, key, m[0]));
      }
    }
  }
  // 회사 · 고객사 이름(2자 이상)과 사람 이름은 꾸밈말 없이 다시 나온 자리도 가린다. 두 글자 이름은 조사 · 문장부호 경계에서만 다시 찾는다.
  // 영문 이름은 대소문자를 가리지 않고 단어 경계에서 찾는다(낱말 사이 빈칸은 빈칸 여럿도 받는다)
  // 긴 이름부터 찾는다(「한빛」이 「한빛테크」의 앞부분을 먼저 먹으면 「테크」가 남는다). 같은 길이는 만든 차례대로
  for (const ent of [...entities.values()].sort((a, b) => b.key.length - a.key.length)) {
    if (!['company', 'client', 'person', 'name'].includes(ent.kind)) continue;
    const bare = ent.key, human = ent.kind === 'person' || ent.kind === 'name';
    if (bare.length < 2) continue;
    const re = latinKey(bare) ? new RegExp(`(?<![A-Za-z0-9])${escapeRe(bare).replace(/ /g, '\\s+')}(?![A-Za-z0-9])`, 'gi')
      : human && bare.length === 2 ? new RegExp(`(?<![가-힣A-Za-z0-9])${escapeRe(bare)}${SHORT_NAME_END}`, 'g') : new RegExp(escapeRe(bare), 'g');
    const firm = ent.kind === 'company' || ent.kind === 'client';
    for (const m of all.matchAll(re)) {
      const s = m.index, e = s + m[0].length;
      if (add(s, e, ent) || !firm) continue;
      // 긴 상호가 앞서 잡힌 짧은 상호 조각(「Blue Ocean Labs(주)」의 「Labs(주)」)과 겹치면 조각을 걷고 둘을 합친 구간을 긴 상호로 가린다.
      // 조각만 남은 항목은 쓰인 자리가 없어 목록에서 빠진다
      const hit = autoSpans.filter(x => s < x.end && e > x.start);
      if (!hit.every(x => (x.ent.kind === 'company' || x.ent.kind === 'client') && ent.key.length > x.ent.key.length)) continue;
      const ns = Math.min(s, ...hit.map(x => x.start)), ne = Math.max(e, ...hit.map(x => x.end));
      if (autoSpans.some(x => !hit.includes(x) && ns < x.end && ne > x.start)) continue;
      for (const x of hit) autoSpans.splice(autoSpans.indexOf(x), 1);
      autoSpans.push({ start: ns, end: ne, ent });
    }
  }
  // 겹친 덩어리마다 하나로 합친다: 자동 검출이 덩어리를 다 덮으면 그것을, 추가 가림이 다 덮으면 그것을, 아니면 두 구간의 합집합을 하나로 가린다.
  // 추가 가림을 품은 자동 항목은 가림을 풀 수 없게 잠근다(풀면 손님이 가리라고 한 말이 함께 나간다)
  const spans = [];
  const pool = [...autoSpans.map(s => ({ ...s, auto: true })), ...extraSpans.map(s => ({ ...s, auto: false }))].sort((a, b) => a.start - b.start || b.end - a.end);
  for (let i = 0; i < pool.length;) {
    const group = [pool[i]];
    let end = pool[i].end;
    for (i++; i < pool.length && pool[i].start < end; i++) { group.push(pool[i]); end = Math.max(end, pool[i].end); }
    const start = group[0].start;
    if (group.length === 1) { spans.push({ start, end, ent: group[0].ent }); continue; }
    if (group.some(s => s.auto)) for (const s of group) if (!s.auto) for (const ph of s.phrases) overlappedAuto.add(ph);
    const cover = group.find(s => s.auto && s.start === start && s.end === end) || group.find(s => !s.auto && s.start === start && s.end === end);
    const pick = cover || group.find(s => s.auto) || group[0];
    // 추가 가림과 겹친 자동 항목은 덩어리를 누가 덮든 모두 잠근다(덮인 자동 항목을 풀면 그 원문에 든 추가 가림 말이 unmasked_fields로 나간다)
    for (const s of group) if (s.auto) s.ent.locked = true;
    spans.push({ start, end, ent: pick.ent });
  }
  for (const s of spans) s.ent.count++;
  const counters = {};
  for (const ent of entities.values()) {
    if (!ent.count) continue;
    counters[LABEL[ent.kind]] = (counters[LABEL[ent.kind]] || 0) + 1;
    const n = counters[LABEL[ent.kind]], mark = ent.kind === 'client' ? letterOf(n) : String(n);
    Object.assign(ent, { id: `${ent.kind}:${sha256Hex(ent.kind + '\u0001' + ent.key).slice(0, 16)}`, label: `${LABEL[ent.kind]} ${mark}`, token: `[${LABEL[ent.kind]} ${mark}]` });
  }
  const off = new Set((Array.isArray(unmask) ? unmask : []).filter(x => typeof x === 'string'));
  const list = [...entities.values()].filter(e => e.count > 0);
  for (const ent of list) ent.masked = ent.kind === 'extra' || ent.locked || !off.has(ent.id);
  let out = '', at = 0;
  for (const s of spans) { out += all.slice(at, s.start) + (s.ent.masked ? s.ent.token : all.slice(s.start, s.end)); at = s.end; }
  out += all.slice(at);
  const [packet, maskedTitle, maskedQuestion] = out.split(SEP);
  const detections = list.map(e => ({ id: e.id, kind: e.kind, label: e.label, original: e.original, token: e.token, masked: e.masked, count: e.count, locked: e.locked,
    warn: !e.masked ? `가림을 풀면 멘토가 「${e.original}」을(를) 그대로 봅니다.` : e.locked ? '손님이 더 가린 말이 들어 있어 이 항목은 가림을 풀 수 없습니다.' : '' }));
  const unmaskedFields = sortUnmasked(detections.filter(d => !d.masked).map(d => ({ field: d.label, value: d.original })));
  const extraInfo = extras.map(phrase => ({ phrase, matched: matched.has(phrase), overlapped: overlappedAuto.has(phrase) }));
  return { packet, title: maskedTitle, question: maskedQuestion, detections, unmaskedFields, extraMasks: extraInfo };
}

/* 사업계획서 심사 기록(view.read)의 본문을 익명화 전 글로 만든다. 회사 자료(매출 장부 같은 첨부)는 넣지 않는다.
   익명화 전에는 packetChars로 자르지 않는다(자른 자리에서 전화 · 계좌가 반쯤 남거나 뒤쪽 칸 이름을 놓치지 않게). 안전 상한 planChars만 둔다 */
export function planTextOf(view) {
  const paras = Array.isArray(view?.read?.paragraphs) ? view.read.paragraphs : [];
  return paras.map(p => String(p?.text ?? '').trim()).filter(Boolean).join('\n').slice(0, LIMITS.planChars);
}
/* 가린 글을 문단(줄) 경계에서 packetChars 안으로 자른다. 줄 경계가 없으면 그 자리에서 자른다 */
export function cutPacket(packet, max = LIMITS.packetChars) {
  const s = String(packet ?? '');
  if (s.length <= max) return s;
  const at = s.lastIndexOf('\n', max);
  return at > 0 ? s.slice(0, at) : s.slice(0, max);
}

/* 의뢰서 하나를 끝까지 짓는다: 제목(관점 괄호) · 질문 정리 → 익명화(원문 전체) → 문단 경계에서 packetChars로 자르기 → packet_sha256 → consent_hash.
   draft: { planText, titleBase, perspectives, question, extraMasks, unmask, allowReassign } */
export function buildRequest(draft = {}) {
  const fullTitle = composeTitle(draft.titleBase, draft.perspectives);
  const q = normalizeQuestion(draft.question);
  const a = anonymize({ text: String(draft.planText || '').slice(0, LIMITS.planChars), title: fullTitle, question: q, extraMasks: draft.extraMasks, unmask: draft.unmask });
  const packet = cutPacket(a.packet);
  const digest = packetSha256(packet);
  const allowReassign = draft.allowReassign !== false;
  const hash = consentHash({ packetSha256: digest, title: a.title, question: a.question, unmaskedFields: a.unmaskedFields, allowReassign });
  return { packet, title: a.title, question: a.question, unmaskedFields: a.unmaskedFields, allowReassign, packetSha256: digest, consentHash: hash,
    detections: a.detections, extraMasks: a.extraMasks, truncated: packet.length < a.packet.length, original: { text: draft.planText || '', title: fullTitle, question: q } };
}
/* 동의 체크가 아직 살아 있는지: 체크한 때의 해시와 지금 해시가 같아야 한다(가림 해제 · 제목 · 질문 · 다시 배정이 바뀌면 풀린다) */
export function consentStillValid(agreedHash, request) { return typeof agreedHash === 'string' && !!agreedHash && agreedHash === request?.consentHash; }

// ───────────── 사전 점검 ─────────────
/* 저장된 AI 심사 결과(사업계획서 원클릭 판의 view)를 외부 전송 없이 다시 읽는다 */
export function mentorPrecheck(view) {
  const read = view?.read || null, scores = view?.scores || null;
  if (!read || !['ok', 'partial'].includes(read.status)) return { hasResult: false, blanks: [], weak: null, lines: [], warn: '', notice: PRECHECK_AI_NOTICE, readNotice: PRECHECK_READ_NOTICE };
  const blanks = [...new Set([...(Array.isArray(read.items) ? read.items.filter(x => x?.thin && typeof x.item === 'string').map(x => x.item) : []),
    ...(Array.isArray(read.empty) ? read.empty.map(x => (typeof x === 'string' ? x : x?.title || x?.item || '')).filter(Boolean) : [])])].slice(0, 12);
  const judges = (scores?.judges || []).filter(j => j?.status === 'ok' && Array.isArray(j.scores));
  const avg = new Map();
  for (const j of judges) for (const s of j.scores) if (typeof s?.crit === 'string' && Number.isFinite(s.score)) { const r = avg.get(s.crit) || [0, 0]; avg.set(s.crit, [r[0] + s.score, r[1] + 1]); }
  let weak = scores?.sum?.weakest?.crit || null;
  if (!weak && avg.size) weak = [...avg.entries()].map(([c, [t, n]]) => [c, t / n]).sort((a, b) => a[1] - b[1])[0][0];
  const lines = [weak ? `점수가 가장 낮은 항목은 「${weak}」입니다. 보내기 전에 먼저 고치면 멘토 의견을 더 깊게 받을 수 있습니다.` : '',
    blanks.length ? `내용이 비었거나 얇은 칸: ${blanks.map(b => `「${b}」`).join(', ')}` : '빈 칸은 보이지 않습니다.'].filter(Boolean);
  return { hasResult: true, readAt: read.at || null, blanks, weak, lines, warn: blanks.length >= 2 ? '지금 보내면 멘토 시간이 빈칸 지적에 쓰입니다.' : '', notice: PRECHECK_AI_NOTICE, readNotice: PRECHECK_READ_NOTICE };
}

// ───────────── 피드백 · 상태 ─────────────
/* 서버 상태 → 손님 안내(설계 2.4.1 「앱을 다시 켤 때의 안내」). 서버 답으로만 정하고 짐작하지 않는다 */
export function statusText(state, payment = 'none', { ticket = false, expired = false } = {}) {
  if (payment === 'refund_pending' || state === 'refund_pending') return '결제 취소를 처리 중입니다. 결제사 응답이 늦어 자동으로 다시 시도하고 있으며, 끝나면 알려 드립니다.';
  if (payment === 'failed') return '결제가 완료되지 않아 의뢰가 접수되지 않았습니다. 다시 시도해 주세요.';
  if (['voided', 'refunded'].includes(payment) || state === 'refunded') return ticket ? '의뢰를 마치지 못해 티켓을 되돌려 드렸습니다.' : '의뢰를 마치지 못해 결제를 되돌렸습니다.';
  switch (state) {
    case 'authorizing': return '결제 승인을 기다리고 있습니다.';
    // 15분 예약이 지났는데 서버 대조가 아직 돌지 않았으면 이어서 올리라고 권하지 않는다(서버는 그 업로드를 EXPIRED로 거절한다)
    case 'reserved': return expired === true ? '예약 시간이 지나 결제 상태를 확인하고 있습니다. 몇 분 안에 결과를 알려 드립니다.' : '예약했습니다. 이어서 올리면 의뢰가 접수됩니다.';
    case 'open': return '의뢰가 접수되었습니다. 멘토 배정을 기다리고 있습니다.';
    case 'assigned': return '멘토가 의뢰를 맡았습니다. 피드백은 72시간 안에 옵니다.';
    case 'submitted': return '멘토 피드백이 도착했습니다.';
    case 'cancelled': return '의뢰를 취소했습니다.';
    case 'expired': return ticket ? '예약 시간이 지나 티켓을 되돌려 드렸습니다.' : '예약 시간이 지나 의뢰가 접수되지 않았습니다.';
    case 'access_revoked': return '멘토의 열람을 막았습니다.';
    case 'deleting': return '멘토의 열람은 바로 막았고, 서버 파일 삭제는 완료될 때까지 자동으로 끝까지 재시도합니다.';
    case 'unknown': return '결제 상태를 아직 확인하지 못했습니다. 잠시 뒤 다시 확인합니다.';
    default: return '';
  }
}
/* 서버가 끝을 낸 상태(로컬에 저장한 뒤에만 ack를 보낸다) */
export const FINAL_PAYMENTS = Object.freeze(['refunded', 'voided', 'failed']);
export const FINAL_STATES = Object.freeze(['refunded', 'cancelled', 'expired']);
/* 결제가 아직 움직이는 중(승인 · 매입 · 환불 대기)이면 의뢰가 cancelled · expired여도 끝이 아니다(설계 2.4.1: 매입 응답 대기 중 취소) */
export const OPEN_PAYMENTS = Object.freeze(['pending', 'authorized', 'capturing', 'refund_pending']);
export function isFinal(state, payment) { return FINAL_PAYMENTS.includes(payment) || (!OPEN_PAYMENTS.includes(payment) && FINAL_STATES.includes(state)); }
/* 예약 만료 시각: 저장된 값 → 서버가 준 값 → 동의(만든) 시각 + 15분 순으로 쓴다 */
export const RESERVE_MS = 15 * 60 * 1000;

/* 구조화 피드백 꼴 검사(멘토 웹과 앱이 같은 규칙): 강점 3, 보완점 3(칸 이름과 고칠 방향), 심사위원 시선(예상 점수 0~100과 까닭), 한 줄 총평 */
export function checkFeedback(f) {
  const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
  if (!f || typeof f !== 'object') return 'VALUE';
  if (!Array.isArray(f.strengths) || f.strengths.length !== 3 || !f.strengths.every(s => str(s, 400))) return 'STRENGTHS';
  if (!Array.isArray(f.improvements) || f.improvements.length !== 3 || !f.improvements.every(i => i && str(i.section, 60) && str(i.direction, 600))) return 'IMPROVEMENTS';
  if (!f.judgeView || !Number.isInteger(f.judgeView.score) || f.judgeView.score < 0 || f.judgeView.score > 100 || !str(f.judgeView.reason, 600)) return 'JUDGE_VIEW';
  if (!str(f.summary, 120) || /\r|\n/.test(f.summary)) return 'SUMMARY';
  return null;
}
/* 피드백을 칸별 줄로 편다. 열쇠는 s0~s2(강점), i0~i2(보완점), j(심사위원 시선), sum(총평). 반영 상태는 보완점과 심사위원 시선에만 단다 */
export function feedbackRows(feedback, decisions = {}) {
  if (!feedback || checkFeedback(feedback)) return [];
  return [
    ...feedback.strengths.map((t, i) => ({ key: 's' + i, group: 'strength', title: `강점 ${i + 1}`, text: t, decidable: false })),
    ...feedback.improvements.map((x, i) => ({ key: 'i' + i, group: 'improve', title: `보완점 ${i + 1}: ${x.section}`, section: x.section, text: x.direction, decidable: true, decision: decisions['i' + i] || null })),
    { key: 'j', group: 'judge', title: `심사위원 시선 (예상 ${feedback.judgeView.score}점)`, text: feedback.judgeView.reason, decidable: true, decision: decisions.j || null },
    { key: 'sum', group: 'summary', title: '한 줄 총평', text: feedback.summary, decidable: false },
  ];
}
export const FEEDBACK_KEYS = Object.freeze(['i0', 'i1', 'i2', 'j']);
/* 제목 줄: 「# 시장성」 「2. 시장성」 「2) 시장성」 「[시장성]」, 또는 문장부호로 끝나지 않는 30자 이하 단독 소제목 줄 */
const HEAD_MARK = /^(?:#{1,6}\s*|\d+[.)]\s*)/;
function isHeadingLine(line) {
  const t = String(line || '').trim();
  if (!t) return false;
  if (/^#{1,6}\s*\S/.test(t) || /^\d+[.)]\s*\S/.test(t) || /^\[.+\]$/.test(t)) return true;
  // 「본사: 서울 …」 같은 칸 줄(쌍점)과 목록 줄은 소제목이 아니다
  return t.length <= 30 && !/[.。!?,;…'"”’)\]]$/.test(t) && !/[:：]/.test(t) && !/^[-*•·▪◦○●□■※>]/.test(t);
}
/* 명시적 제목 표식(「# 」 「#재무 계획」 「2. 」 「1.사업개요」 「2) 」 「[…]」)이 있는 줄. 「3.5억 원」 같은 소수는 표식이 아니다 */
function isMarkedHeading(line) { const t = String(line || '').trim(); return /^#{1,6}\s*\S/.test(t) || /^\d+[.)](?!\d)\s*\S/.test(t) || /^\[.+\]$/.test(t); }
const isBoundary = (lines, i) => isMarkedHeading(lines[i]) || (i > 0 && !String(lines[i - 1] || '').trim() && isHeadingLine(lines[i]));
const headText = line => String(line || '').trim().replace(HEAD_MARK, '').replace(/^\[(.*)\]$/, '$1').replace(/\s+/g, '');
/* 원문 칸 찾기(나란히 보기용, 이 PC의 원문): 먼저 제목 줄에서 칸 이름을 찾고(같은 이름 → 이름을 품은 제목 순), 그 제목 줄부터 다음 제목 줄 직전까지만 낸다
   (다음 절 「# 재무 계획」이 섞이지 않는다). 제목 줄에 없을 때만 칸 이름이 든 본문 줄과 그 뒤 두 줄(다음 제목 줄 앞까지)로 대신한다 */
export function originalSection(planText, section) {
  const lines = String(planText || '').split('\n'), key = String(section || '').replace(/\s+/g, '');
  if (!key) return '';
  const heads = lines.map(isHeadingLine);
  let at = lines.findIndex((l, i) => heads[i] && headText(l) === key);
  if (at < 0) at = lines.findIndex((l, i) => heads[i] && headText(l).includes(key));
  let end;
  if (at >= 0) {
    // 표식 있는 제목(「# 시장성」 「1.사업개요」)에서 시작하면 다음 표식 제목에서만 끊는다(빈 줄 뒤 짧은 본문 줄을 제목으로 오인하지 않게).
    // 표식 없는 소제목(「시장성」)에서 시작하면 그 문서는 표식 없이 절을 나누니 다음 표식 제목이나 소제목 줄에서 끊는다
    const marked = isMarkedHeading(lines[at]);
    // 5차 GA4 · CA3 · GA16: 표식 없는 소제목에서는 바로 다음 줄(짧은 본문 「수도권 초기 고객 확보」)을 소제목으로 보지 않고,
    // 빈 줄이나 문장 끝(마침표 등) 다음에 오는 소제목 줄에서만 끊는다
    // 6차 GA9 · GA16: 절의 첫 본문 줄(빈 줄 뒤에 와도)은 제목으로 보지 않는다. 그 뒤로는 앞 줄이 비었거나 소제목처럼 보이지 않는 줄
    // (「초기 고객: 수도권 소상공인」 같은 칸 줄 · 문장 끝 줄) 다음에 오는 소제목 줄에서 끊는다
    let firstBody = lines.findIndex((l, i) => i > at && String(l || '').trim().length > 0);
    if (firstBody < 0) firstBody = lines.length;
    end = lines.findIndex((l, i) => i > at && (isMarkedHeading(l)
      || (!marked && i > firstBody && isHeadingLine(l) && (!String(lines[i - 1] || '').trim() || !isHeadingLine(lines[i - 1])))));
    if (end < 0) end = lines.length;
  }
  else {
    at = lines.findIndex(l => l.replace(/\s+/g, '').includes(key));
    if (at < 0) return '';
    end = at + 1;
    while (end < Math.min(lines.length, at + 3) && !isBoundary(lines, end)) end++;
  }
  return lines.slice(at, end).join('\n').trimEnd().slice(0, APPLY_TEXT_MAX);
}
/* 의뢰 한 건의 보완점별 원문(그 의뢰에 쓰인 계획서에서 찾는다. 새로 연 다른 계획서가 아니다) */
export function feedbackOriginals(feedback, planText) {
  const out = {};
  if (!feedback || checkFeedback(feedback)) return out;
  feedback.improvements.forEach((x, i) => { const o = originalSection(planText, x.section); if (o) out['i' + i] = o; });
  return out;
}
/* 「반영」의 수정 제안 초안(AI를 부르지 않는 기본값): 그 칸 원문 아래에 멘토의 보완 방향을 손님이 고쳐 쓸 자리로 붙인다. 손님이 확인해야만 적용된다 */
export const APPLY_TEXT_MAX = 4000;
/* 원문이 길면 원문 쪽을 먼저 줄여(끝에 …) 「→ 보완: …」 줄이 늘 APPLY_TEXT_MAX 안에 온전히 들어가게 한다 */
export function draftRewrite({ original = '', section = '', direction = '' } = {}) {
  const head = String(original || '').trim(), dir = String(direction || '').trim();
  const tail = `→ 보완: ${dir}`;
  if (tail.length >= APPLY_TEXT_MAX) return tail.slice(0, APPLY_TEXT_MAX);
  let body = head || (section ? `[${section}]` : '');
  const room = APPLY_TEXT_MAX - tail.length - 1;
  if (body.length > room) body = room > 1 ? body.slice(0, room - 1).trimEnd() + '…' : '';
  return `${body}${body ? '\n' : ''}${tail}`;
}
/* 파기 날짜(예약 시각)와 이의 마감 */
export function purgeAt(consentedAt) { return Number.isFinite(consentedAt) ? consentedAt + RETENTION.purgeAfterMs : null; }
export function disputeOpen(submittedAt, now) { return Number.isFinite(submittedAt) && now >= submittedAt && now < submittedAt + RETENTION.disputeMs; }
const pad = n => String(n).padStart(2, '0');
export function dateText(t) { if (!Number.isFinite(t)) return ''; const d = new Date(t); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
export function isUuidV4(v) { return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v); }
