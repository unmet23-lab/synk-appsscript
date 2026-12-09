/* SYNK 공용 개인정보 9종 가림 규칙 (순수 ESM 정본, DOM · Node 내장 모듈 없음)
   - 규칙 원문은 desktop/renderer/solio-mentor-model.mjs의 anonymize와 같다(그 파일은 고치지 않고, 시험에서 출력 20건 동등성으로 100% 일치를 강제한다).
   - 9종: 이메일, 주민번호(외국인등록번호 포함), 사업자번호, 계좌, 연락처, 주소, 회사, 고객사, 사람(대표 · 담당자 칸).
   - Filter 전용 덧붙임: maskFilterText(사람 표기 가림 + 신원 번호 검출 시 sensitive_raw), hasPlainIdNumber(저장 전 R3 차단).
   - 브라우저 사본: experiences/synk-filter/vendor/synk-pii-rules.mjs는 이 파일과 바이트 단위로 같아야 한다. */

const LIMITS = Object.freeze({ extraMasks: 20, extraMask: 80 });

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

/* 가림을 푼 칸: [{field, value}]를 field(같으면 value) 순으로 정렬한다(설계 2.1 ⑤) */
export function sortUnmasked(list) {
  return (Array.isArray(list) ? list : []).filter(x => x && typeof x.field === 'string' && typeof x.value === 'string').map(x => ({ field: x.field, value: x.value }))
    .sort((a, b) => (a.field < b.field ? -1 : a.field > b.field ? 1 : a.value < b.value ? -1 : a.value > b.value ? 1 : 0));
}

// ───────────── 결정적 익명화 ─────────────
const BANKS = '국민|신한|우리|하나|농협|기업|산업|수협|카카오뱅크|토스뱅크|케이뱅크|SC제일|제일|씨티|대구|부산|경남|광주|전북|제주|새마을금고|신협|우체국|IBK|KB|NH';
const SIDO = '서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|충청북도|충청남도|전북|전남|전라북도|전라남도|경북|경남|경상북도|경상남도|제주';
const NAME_END = '(?=(?:님|씨|은|는|이|가|의|와|과|을|를|도|에게|에서|에|께|으로|로|랑|까지|부터|만|처럼|보다|한테)?(?:$|[^가-힣A-Za-z0-9]))';
/* 사람 · 고객사 칸 뒤에 흔히 오는 보통 낱말(이름이 아니다) */
const PERSON_STOP = new Set(['키워드', '특징', '가격', '매장', '고객층', '기술', '제품군', '분야', '연락처', '성함', '상품', '메뉴', '제품', '서비스', '이사', '사례', '기업', '브랜드', '고객', '업종', '사업', '아이템', '작품', '모델', '성과', '지표', '이미지', '번호', '전화', '메일', '주소', '경력', '약력', '소개', '인사', '역할', '직함', '한명', '한분', '본인', '자신', '혼자', '이력', '포함']);
const ID_LABELS = ['주민등록번호', '주민번호', '외국인등록번호', '외국인번호'];
const CLIENT_STOP = new Set([...ID_LABELS, '확보', '발굴', '관리', '유치', '만족', '확대', '다변화', '리스트', '목록', '수', '수가', '수는', '수를', '이탈', '유지', '계약', '정보', '대상', '현황', '명단', '후보', '요구', '반응', '사례', '중', '모두', '전체', '다수', '일부']);
const COMPANY_STOP = new Set([...ID_LABELS, '설립', '전환', '형태', '법인', '입니다', '이며', '이고', '예정', '등기', '설립예정', '등록', '형태로', '으로', '로',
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
/* 회사 · 고객사 칸: 쌍점이 있든 없든 바로 다음 줄의 값(「고객사⏎한빛상점」 「상호:⏎한빛상점」)까지 본다.
   다음 줄이 또 다른 칸(「외국인등록번호:」 「대표자:」)이면 넘지 않는다. 쌍점이 든 값(「한빛상점: 주요 거래처」)은 칸 이름이 아니라 가린다 */
const NEXT_FIELD = '(?![ \\t]*(?:(?:주민|외국인|담당자|성명|연락처|전화|이메일|계좌|주소)[^\\n:：]*|(?:회사명|기업명|상호명?|업체명|법인명|대표(?:자|이사)?명?|사업자(?:등록)?번호|생년월일|휴대폰|핸드폰|팩스|메일|업종)[ \\t]*)[:：])';
const NEXT_LINE = `(?:\\r?\\n(?:[ \\t]*\\r?\\n)*${NEXT_FIELD}[ \\t]*)`;
const COLON_GAP = `[ \\t]*[:：][ \\t]*${NEXT_LINE}?`;
const FIRM_GAP = `(?:${COLON_GAP}|[ \\t]*${NEXT_LINE}|[ \\t]+)`;
const ID_LABEL = '(?:주민|외국인)[ \\t]*(?:등록)?[ \\t]*번호', ID_BODY = '\\d{6}[ \\t]*-?[ \\t]*[1-8]\\d{6}(?!\\d)';
/* 사람 칸의 이름 자리: 따옴표는 받아 두고, 한글은 낱말 끝(경계)까지 통째로 잡은 뒤 splitName이 조사를 뗀다.
   영문 이름은 대문자로 시작하는 두세 낱말(「Jane Doe」 「Kim Min-su」) */
/* 대문자로만 적은 이름(「JANE DOE」 「J. DOE」)은 쌍점이 있는 칸에서만 받고(takeValue), 뒤에 이어 적은 영문 칸 이름 앞에서 멈춘다 */
const UPPER_WORD = "(?!(?:E-?MAIL|PHONE|TEL|MOBILE|FAX|ROLE|TITLE|COMPANY|ADDRESS|DEPT)\\b)[A-Z](?:\\.|[A-Za-z'’-]*)";
const PERSON_VALUE = `["“'‘「『]?([가-힣]{2,10}(?=$|[^가-힣A-Za-z0-9])|[A-Z][a-z]+(?:-[A-Za-z]+)?(?:[ \\t]+[A-Z][a-z]+(?:-[A-Za-z]+)?){1,2}(?![A-Za-z])|${UPPER_WORD}(?:[ \\t]+${UPPER_WORD}){1,3}(?![A-Za-z])(?![ \\t]*[:：]))`;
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
/* 칸 이름 없는 신원 번호: 하이픈 꼴, 또는 앞 6자리가 생년월일이고 빈칸으로 나눈 꼴 */
const ID_PLAIN = /(?<![\d-])(?:\d{6}-|\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:[ \t]*-[ \t]*|[ \t]+))[1-8]\d{6}(?![\d-])/g;
const RULES = [
  { kind: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g },
  { kind: 'rrn', re: ID_PLAIN },
  /* 칸 이름이 붙은 주민 · 외국인등록번호(하이픈 · 빈칸 · 무구분). 칸 이름은 두고 번호만 가린다 */
  { kind: 'rrn', group: true, digits: true, re: new RegExp(`${ID_LABEL}\\s*[:：]?\\s*(${ID_BODY})`, 'dg') },
  { kind: 'account', re: new RegExp(`(?:${BANKS})(?:은행)?\\s*(?:계좌(?:번호)?)?\\s*[:：]?\\s*\\d[\\d-]{8,}\\d(?![\\d-])`, 'g') },
  /* 은행 이름 없이 계좌 칸 이름만 있는 번호(「계좌번호: 123-456-789012」). 칸 이름은 두고 번호만 가린다 */
  { kind: 'account', group: true, digits: true, re: /(?:입금계좌|정산계좌|계좌번호|계좌)\s*[:：]?\s*(\d[\d-]{8,}\d)(?![\d-])/dg },
  { kind: 'bizno', re: /(?<![\d-])\d{3}-\d{2}-\d{5}(?![\d-])/g },
  /* 칸 이름이 붙은 하이픈 없는 사업자번호(「사업자등록번호: 1234567890」) */
  { kind: 'bizno', group: true, digits: true, re: /사업자(?:등록)?번호\s*[:：]?\s*(\d{10})(?!\d)/dg },
  { kind: 'phone', re: /(?<![\d+-])(?:\+82[-\s.]?(?:0?1[016789]|0?2|0?[3-6]\d|0?70)[-\s.]?\d{3,4}[-\s.]?\d{4}|0(?:1[016789]|2|[3-6]\d|70|50\d?)[-\s.]?\d{3,4}[-\s.]?\d{4}|\(0(?:1[016789]|2|[3-6]\d|70|50\d?)\)[-\s.]?\d{3,4}[-\s.]?\d{4}|0(?:1[016789]|2|[3-6]\d|70|50\d?)\)[-\s.]?\d{3,4}[-\s.]?\d{4}|\+(?!82)\d{1,3}[-\s.]\d{1,4}[-\s.]\d{3,4}[-\s.]?\d{3,4}|\+[1-9]\d{7,14})(?![\d-])/g },
  { kind: 'address', re: new RegExp(`(?:${SIDO})(?:특별자치시|특별자치도|특별시|광역시|도|시)?(?:\\s+[가-힣0-9]+(?:시|군|구|읍|면))*\\s+(?:[가-힣0-9.]+(?:로|길)(?:\\s*\\d+(?:번길|번안길))?\\s*\\d+(?:-\\d+)?|[가-힣0-9]+(?:동|리|가)\\s*\\d+(?:-\\d+)?(?:번지)?)(?:,?\\s*\\d+층)?(?:\\s*\\d+호)?`, 'g') },
  /* 칸 이름(주소 · 소재지 · 사업장) 뒤 시 · 도를 뺀 주소(「주소: 강남구 테헤란로 123」 「소재지: 분당구 판교역로 235」) */
  { kind: 'address', group: true, re: /(?:주소|소재지|사업장)[ \t]*[:：]?[ \t]*((?:[가-힣]+(?:시|군|구)[ \t]+)+(?:[가-힣0-9.]+(?:로|길)(?:[ \t]*\d+(?:번길|번안길))?[ \t]*\d+(?:-\d+)?|[가-힣0-9]+(?:동|리|가)[ \t]*\d+(?:-\d+)?(?:번지)?)(?:,?[ \t]*\d+층)?(?:[ \t]*\d+호)?)/dg },
  /* 칸 이름 뒤 빈칸이 든 영문 여러 낱말 상호(「거래처: Blue Ocean Labs」 「회사명: Green River Systems」)는 통째로 잡는다 */
  { kind: 'client', group: true, re: new RegExp(`(?:고객사|거래처|협력사|납품처)${FIRM_GAP}(${LATIN_MULTI})`, 'dg') },
  { kind: 'company', group: true, re: new RegExp(`(?:(?:회사명|기업명|상호명|업체명|법인명)${FIRM_GAP}|상호${COLON_GAP})(${LATIN_MULTI})`, 'dg') },
  { kind: 'client', group: true, re: new RegExp(`(?:고객사|거래처|협력사|납품처)${FIRM_GAP}((?:주식회사|㈜|\\(주\\))?[ \\t]*[가-힣A-Za-z0-9&]{2,20}?)${NAME_END}`, 'dg'), stop: CLIENT_STOP },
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
  { kind: 'company', group: true, re: new RegExp(`(?:(?:회사명|기업명|상호명|업체명|법인명)${FIRM_GAP}|상호${COLON_GAP})((?:주식회사|㈜|\\(주\\))?[ \\t]*[가-힣A-Za-z0-9&]{2,20}?)${NAME_END}`, 'dg'), stop: COMPANY_STOP },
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
/* r1 GB23: 쌍점 없는 칸(「공동대표 김가람과 이나래」)에서 쉼표 · 및 · 와 · 과 뒤 낱말은 흔한 성으로 시작하는 2~4자 한글 이름 꼴일 때만 잇는다
   (「대표 홍길동과 회의했다」의 「회의했다」, 「대표 홍길동과 이번에」의 「이번에」는 잇지 않는다) */
const SURNAME = new Set([...'김이박최정강조윤장임한오서신권황안송류유홍전고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예봉경사부황보남궁제갈선우독고']);
const JOIN_NOT_NAME = new Set(['이번', '이후', '이제', '이미', '이런', '이와', '이를', '이에', '이는', '정말', '정도', '조금', '오늘', '전부', '전체', '한번', '최근', '최대', '최소', '고객', '공동', '유지', '함께', '모두', '다른', '각각', '서로', '하나', '두명', '세명', '나머지', '주요', '기존', '신규', '현재', '장기', '단기', '김에', '이사', '임원', '직원', '사원', '방법', '안내', '연락', '진행', '확인']);
const joinNameLike = (v) => {
  if (!/^[가-힣]{2,4}$/.test(v) || !SURNAME.has(v[0])) return false;
  const { name } = splitName(v);
  for (let p = 2; p <= v.length; p += 1) if (JOIN_NOT_NAME.has(v.slice(0, p))) return false;
  return !!name && name.length >= 2 && name.length <= 3 && !PERSON_STOP.has(name) && !FIELD_LABEL_STOP.has(name) && !COMPANY_STOP.has(name);
};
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
    if (rule.human && !hasColon && /^[A-Z](?:\.|[A-Z])/.test(value)) return false;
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
          for (;;) {
            const rest = all.slice(at, at + 40);
            let c = NAME_CONT.exec(rest), afterJoin = false;
            if (!c && joined) { c = NAME_AFTER_JOIN.exec(rest); afterJoin = !!c; }
            if (!c || (!colon && (afterJoin || /^[ \t]*(?:[,，]|및|와|과)/.test(c[0])) && !joinNameLike(c[1]))) break;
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


// ───────────── Filter 덧붙임 ─────────────
const ID_PLAIN_ONE = new RegExp(ID_PLAIN.source);
const ID_LABELED = new RegExp(`${ID_LABEL}\\s*[:：]?\\s*${ID_BODY}`);

/** 평문 신원 번호(주민번호 · 외국인등록번호)가 남아 있으면 참. 저장 전 R3 검사에 쓴다. */
export function hasPlainIdNumber(text) {
  const s = String(text ?? '');
  return ID_PLAIN_ONE.test(s) || ID_LABELED.test(s);
}

/** Filter 화면 · 서버 공용 가림. 사람이 읽는 고정 표기([연락처 1] 등)로 바꾸고, 신원 번호가 있었으면 sensitive_raw로 올린다. */
export function maskFilterText(text) {
  const raw = String(text ?? '');
  if (!raw) return { text: '', hasIdNumber: false, sensitivity: null, kinds: [] };
  const hadId = hasPlainIdNumber(raw);
  const a = anonymize({ text: raw });
  const kinds = [...new Set(a.detections.filter((d) => d.masked).map((d) => d.kind))].sort();
  const hasIdNumber = hadId || kinds.includes('rrn');
  return { text: a.packet, hasIdNumber, sensitivity: hasIdNumber ? 'sensitive_raw' : null, kinds };
}

/* 연락 · 신원 · 금융처럼 사람을 바로 가리키는 값과, 담당자 · 성명 칸에 적힌 실명(name). 회사 · 대표 칸 낱말(「Kakao Corp.」 「대표 리더십」)은 평문 개인정보로 치지 않는다 */
const PLAIN_PII = new Set(['phone', 'email', 'account', 'address', 'rrn', 'name']);
/* 담당자 · 성명 칸에 와도 실명이 아닌 값: 직함 · 부서 · 빈칸 표시와 매체명 */
const NOT_PERSON = new Set([...PERSON_STOP, ...FIELD_LABEL_STOP, ...COMPANY_STOP, '실장', '본부장', '부장', '과장', '차장', '대리', '사원', '주임', '매니저', '책임', '선임', '연구원', '교수', '박사', '기자', '편집장', '에디터', '작가',
  '미정', '없음', '공석', '확인', '안내', '교육', '배정', '지정', '변경', '마케팅', '디자인', '개발', '영업', '총무', '기획', '홍보', '재무', '회계', '운영', '편집', '고객지원']);
const NOT_PERSON_END = /(?:[가-힣]{2}(?:일보|신문|뉴스|방송|경제|타임스|타임즈|저널|투데이|데일리|미디어|통신|닷컴)|팀|부서|본부|센터|그룹|팀장|실장|부장|과장|차장|대리|기자|매니저|담당)$/;
const NOT_PERSON_LATIN = /\b(?:news|times|post|today|daily|journal|media|press|team|manager|director|editor|corp|inc|ltd|llc)\b/i;
const NAME_FIELD = /(성명|담당자명|담당자)([ \t]*[:：\t]\s*|\s+)["“'‘「『]?$/;
/* name 검출이 칸에서 나온 실명인가. 쌍점 · 탭 칸은 직함 · 부서 · 매체명이 아니면 실명, 쌍점 없는 칸(「담당자 교육」)은 흔한 성으로 시작하는 이름 꼴이나 영문 이름만 */
function isFieldName(text, name) {
  if (NOT_PERSON.has(name) || NOT_PERSON_END.test(name) || (latinKey(name) && NOT_PERSON_LATIN.test(name))) return false;
  for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
    const m = NAME_FIELD.exec(text.slice(Math.max(0, at - 24), at));
    if (m && (/[:：\t]/.test(m[2]) || latinKey(name) || joinNameLike(name))) return true;
  }
  return false;
}
const CARD_NO = /(?<![\d-])\d{4}([- ]?)\d{4}\1\d{4}\1\d{4}(?![\d-])/;
/** 밖으로 나가면 안 되는 평문 개인정보가 남아 있으면 참(화면 출구 · 서버 관문 공용) */
export function hasPlainPii(text) {
  const s = String(text ?? '');
  if (!s) return false;
  if (CARD_NO.test(s) || hasPlainIdNumber(s)) return true;
  return anonymize({ text: s }).detections.some((d) => d.masked && PLAIN_PII.has(d.kind) && (d.kind !== 'name' || isFieldName(s, d.original)));
}
