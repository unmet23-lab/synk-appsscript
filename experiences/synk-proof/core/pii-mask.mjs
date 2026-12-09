// SYNK Proof 개인정보 패턴 가림 (한국어 9종, 결정적, 원문 충돌 없는 고유 센티넬)
//
// 9종: 회사명, 대표 / 사람 이름, 고객사명, 이메일, 전화번호, 주민번호, 사업자번호, 계좌번호, 도로명 / 지번 주소.
// 규칙은 desktop/renderer/solio-mentor-model.mjs(솔리오 멘토 익명화, desktop/src/solio-mentor-anonymizer.cjs 정본)와
// 같은 9종을 같은 우선순위로 잡는다. 이 웹앱은 혼자 배포되므로 규칙을 옮겨 적었다(외부 파일 import 없음).
//
// - 결정적: 같은 원문이면 같은 가림 결과, 같은 토큰 번호가 나온다(난수 없음, 넌스도 원문 해시에서 결정).
// - 센티넬: ⟪PII:회사:1⟫. 원문에 「⟪PII」나 「PII:」가 이미 있으면 ⟪PII_<4hex>:회사:1⟫로 넌스를 붙이고, 그 접두가 원문에 없음을 확인한다.
// - unmaskStrict: 응답의 토큰이 하나라도 훼손 / 누락 / 추가 / 중복되거나 등장 순서가 원문과 다르면 { ok:false, brokenTokens }.
//   호출한 쪽(finisher-engine)은 그 세그먼트를 즉시 원문으로 되돌린다.
// - 정규식은 선형이다: 중첩 반복 없음, 길이 상한이 있는 문자 묶음만 쓴다(ReDoS 방지).

export const PII_KINDS = Object.freeze(['company', 'person', 'client', 'email', 'phone', 'rrn', 'bizno', 'account', 'address']);
export const PII_LABEL = Object.freeze({
  company: '회사', client: '고객사', person: '사람', email: '이메일', phone: '연락처',
  rrn: '주민번호', bizno: '사업자번호', account: '계좌', address: '주소',
});
export const PII_ERROR = Object.freeze({ SENTINEL_BROKEN: 'PII_SENTINEL_BROKEN' });

const BANKS = '국민|신한|우리|하나|농협|기업|산업|수협|카카오뱅크|토스뱅크|케이뱅크|SC제일|제일|씨티|대구|부산|경남|광주|전북|제주|새마을금고|신협|우체국|IBK|KB|NH';
const SIDO = '서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|충청북도|충청남도|전북|전남|전라북도|전라남도|경북|경남|경상북도|경상남도|제주';
/* 비즈니스 글의 복합 조사(께서는, 과의, 으로부터 등)도 이름 뒤 경계로 본다. 앞뒤 순서는 결과에 영향이 없다(전방 탐색 안에서 되짚는다) */
const JOSA = '(?:님|씨|께서는|께서|께는|에서는|에게서|에게는|에게|한테서|한테|으로부터|로부터|으로는|로는|과의|와의|과는|와는|이라고|라고|은|는|이|가|의|와|과|을|를|도|에서|에|께|으로|로|랑|까지|부터|만|처럼|보다|입니다|이며|이고|이다|였다|이었다)';
const NAME_END = `(?=${JOSA}?(?:$|[^가-힣A-Za-z0-9]))`;
/* 칸 이름과 값 사이는 같은 줄의 빈칸만 허용한다(줄바꿈 너머 다음 줄 낱말을 이름으로 잡지 않는다) */
const GAP = '(?:[ \\t]{0,3}[:：][ \\t]{0,3}|[ \\t]{1,3})';
/* 고객사 칸은 「납품처는 다온」처럼 주제 조사 뒤에도 이름이 온다 */
const CLIENT_GAP = '(?:[ \\t]{0,3}[:：][ \\t]{0,3}|(?:은|는|이|가)?[ \\t]{1,3})';
const LATIN_PERSON = '[A-Z][a-z]+(?:-[A-Za-z]+)?(?:[ \\t]+[A-Z][a-z]+(?:-[A-Za-z]+)?){1,2}(?![A-Za-z])';
const LATIN_MULTI = '[A-Z][A-Za-z0-9&]{0,30}(?:[ \\t](?:(?:of|the|and|&)[ \\t])?[A-Z][A-Za-z0-9&]{0,30}){1,6}(?:,?[ \\t]*(?:Co\\.,?[ \\t]*Ltd\\.?|Inc\\.?|Corp\\.?|Ltd\\.?|LLC))?';
/* 한국 성씨(복성 남궁, 제갈, 선우, 황보, 독고의 첫 글자 포함) */
const SURNAMES = '김이박최정강조윤장임한오서신권황안송류전홍고문양손배백허유남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예봉경나라목태사계피감형호부복빈음독';
const COMPOUND_SURNAMES = '남궁|제갈|선우|황보|독고|사공|서문';
/* 일반 낱말 첫 글자와 자주 겹치는 확장 성씨. 직함 규칙(나영수 대표)에서는 정확히 3자(성 1자 + 이름 2자)만 받고(부모님, 형사 책임 차단),
 * 쌍점 없는 칸의 2자 후보는 입니다, 님, 씨, 직함이 붙을 때만 받는다(대표 사진은, 대표 음식은 차단) */
const EXTENDED_SURNAMES = '나라목태사계피감형호부복빈음독';
const CORE_SURNAMES = [...SURNAMES].filter((c) => !EXTENDED_SURNAMES.includes(c)).join('');
/* 정본(solio-mentor-model.mjs)의 직함과 맞춘다. 같은 첫머리는 긴 직함을 앞에 둔다(부회장 → 회장, 지점장 → 점장) */
const TITLES = '대표이사|대표님|대표|부회장|회장|사장|본부장|센터장|지점장|점장|파트장|부장님|부장|과장님|과장|팀장님|팀장|차장|실장|소장|국장|원장|'
  + '전무|상무|이사님|이사|교수님|교수|박사|수석|책임|선임|대리|주임|사원|매니저|연구원|위원|변호사|회계사|노무사|세무사|선생님|님|씨';
/* 3자 성씨 이름이 조사로 쪼개지지 않고 통째로 잡히는 뒤 경계: 줄 끝(\r?\n, $), 탭(\t), 닫는 따옴표·괄호·구두점,
 * 직함(+주격·여격·호격 조사, 목적격 을/를과 로/으로 서술은 제외), 전화번호, 띄어 쓴 입니다, 쉼표 뒤 줄 끝·전화번호·소속 부서 */
const WHOLE3_TITLE_JOSA = '(?:께서는|께서|께는|에게서|에게는|에게|한테서|한테|은|는|이|가|와|과|의|께)';
const WHOLE3_END_BODY = '(?:\\r?\\n|$|\\t|["”\'’」』.;:()\\[\\]—–-]|,[ \\t]*(?:$|\\r?\\n|0\\d|\\+82|\\(0\\d|(?!일부|결과|전부|외부|내부|효과|성과|사과|통과|초과|경과|부과)[가-힣A-Za-z0-9]{1,8}(?:팀|부|실|과|국|본부|센터|지점|연구소|법인|주식회사|㈜)(?:$|[^가-힣]))|[ \\t]+(?:(?:' + TITLES + ')(?:님|씨)?' + WHOLE3_TITLE_JOSA + '?(?=$|[^가-힣A-Za-z0-9])|0\\d{1,2}[-.\\s]|\\+82|\\(0\\d|입니다))';
/* 쌍점 칸 값: 성씨로 시작하는 3자·복성 4자 이름이 바로 서명 끝(줄 끝, 탭, 닫는 따옴표, 직함, 구두점, 괄호, 전화번호, 띄어 쓴 입니다)에 닿으면 조사로 쪼개지 않고 통째로 잡는다.
 * 뒤에 한글 문장(담당자: 이솔은 이번 주 휴가입니다)이 이어지면 게으른 갈래가 2자 이름(이솔)만 잡아 재등장(이솔에게)도 놓치지 않는다 */
const PERSON_VALUE = '["“\'‘「『]?((?:' + COMPOUND_SURNAMES + ')[가-힣]{2}(?=(?:님|씨)?' + JOSA + '?(?:$|[^가-힣A-Za-z0-9]))|[' + SURNAMES + '][가-힣]{2}(?=[ \\t]*' + WHOLE3_END_BODY + ')|[가-힣]{2,4}?(?=(?:님|씨)?' + JOSA + '?(?:$|[^가-힣A-Za-z0-9]))|' + LATIN_PERSON + ')';

const COLON = '[ \\t]{0,3}[:：][ \\t]{0,3}';

const PERSON_STOP = new Set(['키워드', '특징', '가격', '매장', '고객층', '기술', '제품군', '분야', '연락처', '성함', '상품', '메뉴', '제품', '서비스',
  '이사', '사례', '기업', '브랜드', '고객', '업종', '사업', '아이템', '모델', '성과', '지표', '번호', '전화', '메일', '주소', '경력', '약력', '소개',
  '인사', '역할', '직함', '본인', '자신', '혼자', '이력', '포함', '선임', '직속', '이번', '정도', '전체', '우리', '소속', '담당', '신임', '해당', '주요',
  '전임', '현직', '공동', '부서', '각자', '모든', '이전', '다음', '여러', '고객님', '회원', '여러분', '선생', '사장', '회장', '임원', '직원', '전무', '상무', '직접', '바로', '함께', '이미', '다시', '모두', '역시', '또한', '명의', '인사말', '취임', '선출', '선임됨',
  // 성씨 글자로 시작하는 흔한 일반 명사(국내 대표, 대표 기능은, 대표 이미지는)
  '국내', '한국', '국가', '지역', '신입', '구매', '기획', '연구', '경영', '유명', '확인', '기능', '이미지', '작품', '한명', '한분', '기존', '신규', '대표',
  // 직함 앞에 붙는 일반 명사(심사위원, 공인회계사, 마케팅 매니저, 편의점 사장님, 현장 소장, 명예회장, 경제연구원)
  '심사', '전문', '공인', '현장', '마케팅', '편의점', '고객사', '명예', '정책', '경제', '국책', '민간', '주임', '고문', '편집', '조사', '전담', '공장',
  '영업', '재무', '개발', '디자인', '운영', '총괄', '수석', '책임', '대리', '사원', '본부', '센터', '지점', '파트', '연구소', '협회', '위원회', '자문', '외부',
  '내부', '사외', '상임', '비상임', '감사', '법무', '홍보', '기술', '품질', '생산', '교육', '대외', '전략', '사업부', '전무이사', '부사장', '나머지',
  // 담당자 칸 뒤에 흔한 일 낱말(담당자 배정 후, 담당자 지정 시)
  '배정', '지정', '변경', '부재', '연락', '문의', '미정', '교체', '선정', '안내']);
/* 직함 규칙의 후보 자체가 직함, 호칭, 관계, 법률 낱말이면 이름이 아니다(박사님, 선배님, 부모님, 형사 책임, 연대 책임, 노조 대표) */
const TITLE_RULE_STOP = new Set([...PERSON_STOP,
  '차장', '박사', '기사', '강사', '선배', '후배', '변호사', '연구원', '부장', '부회장', '사장', '회장', '대표', '위원', '소장', '매니저', '부모', '선생',
  '계열사', '노조', '배상', '연대', '민사', '형사', '교수', '과장', '팀장', '실장', '원장', '국장', '이사', '감사', '고문', '기자', '작가', '의사',
  '간호사', '조교', '반장', '구청장', '도지사', '시장', '군수', '장모', '장인', '조모', '조부', '고모', '이모', '어머', '주인', '도련', '제수', '형수', '사모',
  '목사', '신부', '수녀', '스님', '판사', '검사', '노무사', '세무사', '회계사', '법무사', '변리사', '장관', '차관', '총장', '학장', '단장', '관장', '부원장',
  '공동', '단독', '무한', '유한', '법적', '형사적', '대리', '주임', '사원', '책임', '수석', '선임', '전무', '상무', '본부장', '센터장', '지점장', '점장',
  // 확장 성씨 글자로 시작하는 3자 일반 명사(부동산 대표, 호스트님, 부대표님, 사용자 책임, 형사상 책임)
  '부동산', '호스트', '라이더', '부대표', '부팀장', '부사장', '사용자', '계약직', '감사인', '형사상', '사업자', '계약자', '부서장', '사무장',
  '피의자', '피고인', '피해자', '사망자', '사법상', '사실상', '사무직', '사무원', '계정주', '계승자', '감정인', '감리자', '감독관', '감독자',
  '부양자', '복무자', '목격자', '독점자', '참고인', '신청인', '대리인', '발주자', '수급인', '보증인', '임차인', '임대인', '관리자', '책임자',
  '근로자', '소비자', '관계자', '당사자', '참여자', '이용자', '구매자', '판매자', '제공자', '정규직', '임시직', '관리직', '전문직', '기술직',
  '연구직', '생산직', '영업직', '외국인', '한국인', '직장인', '건물주', '임대주', '세대주', '계약상', '민사상', '법률상', '업무상',
  '음식점', '사무실', '사업부', '사무국', '편집실', '사업주', '사용주', '사회자', '형식상', '사업상', '부상자',
  '피부과', '호프집', '피자집', '사진관', '독서실', '목욕탕', '사무소', '사업팀', '부속실', '사내팀', '라멘집', '감사실', '보안팀', '기획실', '관리실', '경비실', '상담실']);
/* 쌍점 없는 칸 뒤 3자 이상 후보에서 거르는 일반 명사(담당자 전화번호는, 대표 콘텐츠는) */
const FIELD_NOUN_STOP = new Set([...PERSON_STOP,
  '전화번호', '휴대폰', '핸드폰', '연락처', '이메일', '메일주소', '콘텐츠', '데이터', '이미지', '대시보드', '프로젝트', '일정표', '제안서', '보고서', '설명회',
  '체크리스트', '홈페이지', '웹사이트', '사이트', '프로필', '포트폴리오', '프로그램', '플랫폼', '캐릭터', '마스코트', '사업자', '회사명', '주소지', '담당자',
  '대표자', '작성자', '발표자', '신청자', '계약서', '신청서', '이력서', '계획서', '소개서', '결과물', '자료집', '상품명', '제품명', '메뉴판', '인터뷰', '메시지',
  '사진들', '이메일로', '아이디', '비밀번호', '서명란', '연락망', '업무량', '업무들', '담당업무', '의견서', '확인서', '증명서', '견적서', '목록표', '안내문',
  // 칸 값 자리에 흔한 자리 낱말(이름은 비공개입니다, 연락처는 아래입니다, 대표는 공석입니다)
  '비공개', '미기재', '미확정', '미입력', '아래', '다음', '이상', '이하', '공석', '공란', '별도', '추후', '없음', '익명', '미상', '동일', '상동', '회사', '저희',
  '당사', '귀사', '개인', '아래와', '위와', '다음과',
  // 쌍점 없는 칸 뒤 2자 일반 명사(핵심 성씨 글자로 시작해도 이름이 아니다: 담당자 정보는, 담당자 서명을, 대표 이름은)
  '정보', '서명', '서류', '이름', '업무', '자료', '의견', '음식', '사진', '목표', '기능', '색상', '전화', '번호', '내용', '결과', '일정', '확인', '배정',
  '담당', '연락', '안내', '문의', '보고', '제안', '계약', '결제', '회사', '제품', '브랜드', '메뉴', '매출', '비용', '시간', '방법', '과정', '단계', '문제',
  '과제', '기준', '원칙', '방식', '현황', '계획', '전략', '효과', '성과', '선수', '주자', '공약', '연설', '강연', '경력', '성함', '직함', '조건', '구성',
  '구조', '진행', '지원', '지시', '공지', '공유', '공개', '송부', '신청', '신고', '한도', '오류', '오늘', '장소', '장점', '인원', '인력', '명칭', '명단',
  '홍보', '위치', '용도', '예산', '예정', '경우', '경로', '주소', '주제', '차량', '차이', '최근', '최종', '강점', '고유', '표시', '표기', '마감', '소개',
  '유형', '유의', '전달', '금액', '국적', '민원', '반영', '변경', '서비스', '상품', '이력', '이후', '이전', '이상', '이하', '이외', '이번', '이유', '이용',
  '이메일', '연락처', '정리', '정도', '조치', '지정', '지급', '진단', '채널', '최대', '최소', '한마디', '한줄', '인사', '인터뷰', '인증', '서식', '선택',
  '성명', '성별', '연령', '연도', '연봉', '임기', '임명', '위임', '권한', '권리', '전체', '전원', '전용', '주의', '주문', '원본', '원문', '문서', '문구',
  '신규', '방문', '방향', '도움', '도장', '설명', '설정', '손님', '송금', '노트', '모집', '모델', '모습', '배송', '백업', '하루', '허가', '허락',
  '황금', '은행', '계좌', '여부', '추가', '추천', '피드백', '편의', '시기', '교체', '선정', '부재', '미정', '기간', '기한', '기록', '기타', '고객', '고지',
  '지난해', '프루프', '국밥', '정신']);
/* 칸 뒤 조사가 없는 경우 관형형 꼬리(대표 메뉴인 국밥은)는 이름이 아니다. 성씨로 시작하는 후보(김유진, 이정인, 김지한)는 이름으로 보고,
 * 이름 끝으로 드문 된, 면, 는 끝만 성씨와 상관없이 건너뛴다 */
const LABEL_BARE_SKIP_END = /[인한된진면는]$/;
const LABEL_BARE_RARE_END = /[된면는]$/;
/* 2자 일반 명사 + 관형 어미(선정한, 확정된)는 성씨로 시작해도 이름이 아니다 */
const nounPlusEnding = (name) => name.length === 3 && /[인한진]$/.test(name) && FIELD_NOUN_STOP.has(name.slice(0, 2));
/* 꼬리 없는 3자 「는다」 끝(뽑는다, 찾는다)과 한국어 동사 어간 「ㄴ다」 끝(바뀐다, 모른다, 남긴다)은 개조식 서술어다.
 * 외국 이름(아만다, 미란다, 브랜다, 멜린다, 루신다)의 「만다, 란다, 랜다, 린다, 신다」는 서술어로 보지 않는다 */
const NDA_VERB_TAIL_RE = /(?:는다|끝난다|나뉜다|만난다|나선다|내린다|올린다|열린다|알린다|버린다|돌린다|불린다|들린다|느낀다|살린다|말린다|가린다|그린다|[긴뀐킨힌진인른낸운눈룬둔든친핀쓴끈꾼춘간온본]다)$/;
const isNdaPredicate = (name) => name.length === 3 && NDA_VERB_TAIL_RE.test(name);
/* 2자 후보를 칸 뒤 조사 꼬리만으로 받는 상위 10대 성씨 */
const TOP_SURNAMES = '김이박최정강조윤장임';
/* 서술어 끝(왔습니다, 했다, 됩니다)은 이름이 아니다. 「다」 한 글자 끝은 이름(아만다)과 겹쳐 두 글자 이상 어미만 본다 */
const VERB_END_RE = /(?:니다|습니|었|았|였|했|됩|합|겠|였다|했다|한다|된다|이다|갔다|왔다|본다|준다|받는다|났다|졌다|렸다|섰다|뒀다|겠다|었다|았다)$/;
const CLIENT_STOP = new Set(['확보', '발굴', '관리', '유치', '만족', '확대', '다변화', '리스트', '목록', '이탈', '유지', '계약', '정보', '대상', '현황',
  '명단', '후보', '요구', '반응', '사례', '모두', '전체', '다수', '일부', '선정', '변경', '확정', '미정', '협의', '추가', '없음', '없다', '있다']);
const COMPANY_STOP = new Set(['설립', '전환', '형태', '법인', '입니다', '이며', '이고', '예정', '등기', '등록', '사업계획서', '계획서', '제안서', '보고서',
  '소개서', '문서', '대표', '대표이사', '대표자', '담당자', '창업자', '임원', '직원', '팀장', '이사', '개요', '소개', '현황', '전략', '계획', '내용',
  '목차', '요약', '당사', '본사', '자사', '귀사', '우리', '임직원', '관계자', '구성원', '계약', '협약', '체결', '연혁', '일동', '관련', '소속', '명의', '측']);

/* 주소 상세: 동, 층, 호(101동 201호, 3층, B102호) */
const ADDR_DETAIL = '(?:,?[ \\t]?[A-Za-z]?\\d{1,4}동(?![가-힣]))?(?:,?[ \\t]?[A-Za-z]?\\d{1,3}층)?(?:,?[ \\t]?[A-Za-z]?\\d{1,5}호)?';
const PHONE_SEP = '(?:[ \\t]{0,2}[-.][ \\t]{0,2}|[ \\t])?';
const QUOTE_OPEN = '["“\'‘「『]';
const QUOTE_BODY = '([^"”\'’」』\\n]{1,30})';
const QUOTE_CLOSE = '["”\'’」』]';
const CLIENT_LABEL = '(?:고객사|거래처|협력사|납품처|발주처)';
/* 값 끝에 붙은 조사, 서술어를 뗀다(남는 글자가 2자 이상일 때만) */
const VALUE_TAIL = /(?:입니다|이었다|이에요|예요|이며|이고|이다|였다|과의|와의|으로|에서|에게|은|는|이|가|을|를|과|와|의|에|로|도)$/;
function trimTail(value) {
  const words = value.split(/[ \t]+/);
  const last = words[words.length - 1];
  const m = VALUE_TAIL.exec(last);
  if (m && last.length - m[0].length >= 2) words[words.length - 1] = last.slice(0, -m[0].length);
  return words.join(' ');
}

const isNumberish = (name) => /^\d+(?:년|년도|월|일|분기|차|회|호|개|명|원|%)?$/.test(name);

/* 쌍점 없는 칸 이름. 뒤에 주제 조사(는, 은, 이, 가)가 붙어도 칸으로 본다(담당자는 박지훈입니다) */
const FIELD_LABEL_RE = /(?:대표이사명|대표이사|대표자명|대표자|공동대표|창업자|대표명|대표|성명|담당자명|담당자|작성자|발표자|신청자|연락처|이름)(은|는|이|가)?[ \t]{1,3}/g;
/* 칸 이름 바로 앞 낱말이 사물 명사면(제품 이름은, 브랜드 대표는) 사람 칸이 아니다 */
/* 이름, 성명 칸에만 쓴다(회사 대표 김민수, 매장 담당자 김유나는 사람 칸이다) */
const THING_BEFORE_LABEL_RE = /(?:^|[^가-힣])(?:제품|상품|브랜드|회사|서비스|메뉴|매장|가게|파일|프로젝트|모델|앱|사이트|도메인|팀|부서|계열사|노조|단체)[ \t]{0,2}$/;
/* 칸 뒤 조사가 붙은 3자 후보(성씨 + 이름 2자) 뒤에 올 수 있는 종결, 나열 꼬리(대표는 김민수이며, 발표자는 이서연과) */
const SURNAME3_TAIL_RE = /^(?:이며|이고|이다|였다|이었다|이에요|예요|이라고|라고|과|와)?$/;
/* 꼬리가 빈 후보 바로 뒤가 끝, 구두점, 숫자, 괄호인가(대표 허준, 담당자 허준, 010-…, 대표는 김민수 010-…) */
const SIGN_END_RE = /^(?:[ \t]*$|[ \t]*[^가-힣A-Za-z \t])/;
const SPACED_IMNIDA_RE = /^[ \t]{1,3}입니다/;
/* 이름 뒤 꼬리가 낱말 경계인가(조사, 님, 씨, 입니다, 붙은 직함) */
const NAME_TAIL_RE = new RegExp(`^(?:(?:님|씨)?${JOSA}?|(?:${TITLES})(?:님|씨)?${JOSA}?)$`);
/* 2자 후보는 이 꼬리일 때만 이름이다: 입니다, 님, 씨, 직함(조사 단독은 일반 명사로 본다: 대표 사진으로, 담당자 업무는) */
const TWO_CHAR_TAIL_RE = new RegExp(`^(?:입니다|(?:님|씨)${JOSA}?|(?:${TITLES})(?:님|씨)?${JOSA}?)$`);
const NEXT_TITLE_RE = new RegExp(`^[ \\t]{1,3}(?:${TITLES})(?:님|씨)?${JOSA}?(?:$|[^가-힣A-Za-z0-9])`);
const LATIN_PERSON_AT = new RegExp(LATIN_PERSON, 'y');
const HANGUL_RUN_AT = /[가-힣]{2,12}/y;
const QUOTE_AT = /["“'‘「『]/y;

/**
 * 쌍점 없는 칸(대표 김민수, 담당자는 박지훈입니다) 이름 찾기. 정규식으로 길이를 강제하지 않고 매칭한 뒤 판정한다.
 * 1) 칸 뒤 한글 덩어리를 짧은 이름부터(2 → 4자) 잘라, 꼬리가 낱말 경계(조사, 님, 씨, 입니다, 직함)인 첫 자리에서 나눈다
 *    (「사진으로」는 사진 + 으로, 「나민수는」은 나민수 + 는. 조사를 이름에 삼키지 않는다).
 * 2) 2자 후보는 꼬리가 입니다, 님, 씨, 직함이거나 바로 뒤 낱말이 직함일 때만 가린다(대표 음식은, 담당자 업무는은 그대로).
 * 3) 3자 이상 후보(김민수, 다니엘, 남궁민수)는 일반 명사 목록(전화번호, 콘텐츠, PERSON_STOP)에 없으면 가린다.
 */
function scanFieldNames(src) {
  const spans = [];
  FIELD_LABEL_RE.lastIndex = 0;
  for (const m of src.matchAll(FIELD_LABEL_RE)) {
    let at = m.index + m[0].length;
    QUOTE_AT.lastIndex = at;
    if (QUOTE_AT.test(src)) at += 1;
    LATIN_PERSON_AT.lastIndex = at;
    const latin = LATIN_PERSON_AT.exec(src);
    if (latin) { spans.push({ start: at, end: at + latin[0].length }); continue; }
    HANGUL_RUN_AT.lastIndex = at;
    const run = HANGUL_RUN_AT.exec(src);
    if (!run) continue;
    const word = run[0];
    const after = src.slice(at + word.length, at + word.length + 24);
    let name = '';
    let tail = '';
    // 서명 끝·줄바꿈·탭·닫는 따옴표·직함·전화번호·소속 부서 앞의 3자 성씨 이름(김지은, 한지은, 김영도)만 통째로 잡고,
    // 쉼표 뒤 한글 문장(담당자 이솔은, 이번 주 휴가)은 2자+조사로 남겨 재등장(이솔에게)을 놓치지 않는다
    const WHOLE3_AFTER_RE = new RegExp(`^[ \\t]*${WHOLE3_END_BODY}`);
    const wholeSurname3 = word.length === 3 && (CORE_SURNAMES.includes(word[0]) || EXTENDED_SURNAMES.includes(word[0]))
      && WHOLE3_AFTER_RE.test(after)
      && !FIELD_NOUN_STOP.has(word) && !FIELD_NOUN_STOP.has(word.slice(0, 2));
    if (wholeSurname3) {
      name = word;
      tail = '';
    } else {
      for (let len = 2; len <= Math.min(4, word.length); len++) {
        const t = word.slice(len);
        if (NAME_TAIL_RE.test(t)) { name = word.slice(0, len); tail = t; break; }
      }
    }
    if (!name) continue;
    if (FIELD_NOUN_STOP.has(name) || VERB_END_RE.test(name)) continue;
    if (tail === '' && isNdaPredicate(name)) continue;
    const label = m[0].trimEnd().slice(0, m[0].trimEnd().length - (m[1] ? m[1].length : 0));
    if ((label === '이름' || label === '성명') && THING_BEFORE_LABEL_RE.test(src.slice(Math.max(0, m.index - 12), m.index))) continue;
    const strongTail = TWO_CHAR_TAIL_RE.test(tail) || (tail === '' && NEXT_TITLE_RE.test(after));
    if (m[1]) {
      // 칸 뒤 조사(대표가, 담당자는): 입니다, 님, 씨, 직함이 붙었거나, 핵심 성씨 3자 이름 뒤가 종결, 나열 꼬리이거나
      // 끝, 구두점, 숫자, 괄호, 띄어 쓴 입니다일 때만 이름(대표가 설립한 회사, 대표는 지난해 매출은 그대로)
      const surname3 = name.length === 3 && CORE_SURNAMES.includes(name[0]) && !name.endsWith('적') && SURNAME3_TAIL_RE.test(tail)
        && (tail !== '' || SIGN_END_RE.test(after) || SPACED_IMNIDA_RE.test(after));
      if (!strongTail && !surname3) continue;
    } else {
      // 칸 뒤 조사 없음(대표 허준, 담당자 이솔은): 성씨로 시작하지 않는 관형형 꼬리(대표 메뉴인 국밥)와 된, 면, 는 끝은 건너뛴다
      const surnameStart = CORE_SURNAMES.includes(name[0]) || EXTENDED_SURNAMES.includes(name[0]);
      if (!strongTail && (LABEL_BARE_RARE_END.test(name) || (LABEL_BARE_SKIP_END.test(name) && (!surnameStart || nounPlusEnding(name))))) continue;
      // 2자 후보: 입니다, 님, 씨, 직함이 붙거나, 서명 줄 꼴(대표 허준, 대표 이솔.)이거나, 상위 10대 성씨 + 조사(담당자 이솔은)일 때만 이름
      if (name.length === 2 && !strongTail) {
        const signLine = tail === '' && CORE_SURNAMES.includes(name[0]) && SIGN_END_RE.test(after);
        const topJosa = TOP_SURNAMES.includes(name[0]) && /^(?:은|는|이|가|과|와)$/.test(tail);
        if (!signLine && !topJosa) continue;
      }
    }
    spans.push({ start: at, end: at + name.length });
  }
  return spans;
}

/* 우선순위 차례. 앞 규칙이 잡은 자리와 겹치는 뒤 규칙은 버린다. group:true면 1번 무리만 가린다(칸 이름은 남긴다) */
const RULES = [
  { kind: 'email', re: /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){0,8}\.[A-Za-z]{2,24}/g },
  { kind: 'rrn', re: /(?<![\d-])\d{6}-[1-8]\d{6}(?![\d-])/g },
  { kind: 'rrn', group: true, re: /(?:주민등록번호|주민번호)\s{0,3}[:：]?\s{0,3}(\d{6}[1-8]\d{6})(?!\d)/dg },
  /* 은행, 계좌 낱말 없이 은행 이름(대구, 부산) 뒤에 온 날짜꼴(2026-01-15)은 계좌가 아니다 */
  { kind: 'account', re: new RegExp(`(?:${BANKS})(?:은행)?\\s{0,3}(?:계좌(?:번호)?)?\\s{0,3}[:：]?\\s{0,3}\\d[\\d-]{8,30}\\d(?![\\d-])`, 'g'),
    reject: (m) => !/은행|계좌/.test(m) && /(?<![\d-])\d{4}-\d{2}-\d{2}$/.test(m) },
  { kind: 'account', group: true, re: /(?:입금계좌|정산계좌|계좌번호|계좌)\s{0,3}[:：]?\s{0,3}(\d[\d-]{8,30}\d)(?![\d-])/dg },
  { kind: 'bizno', re: /(?<![\d-])\d{3}-\d{2}-\d{5}(?![\d-])/g },
  { kind: 'bizno', group: true, re: /사업자[ \t]{0,2}(?:등록[ \t]{0,2})?번호[ \t]{0,3}[:：]?[ \t]{0,3}(\d{10}|\d{3}[ \t]{1,2}\d{2}[ \t]{1,2}\d{5})(?!\d)/dg },
  { kind: 'phone', re: new RegExp(`(?<![\\d+-])(?:\\+82${PHONE_SEP}(?:0?1[016789]|0?2|0?[3-6]\\d|0?70)${PHONE_SEP}\\d{3,4}${PHONE_SEP}\\d{4}|0(?:1[016789]|2|[3-6]\\d|70|50\\d?)${PHONE_SEP}\\d{3,4}${PHONE_SEP}\\d{4}|\\(0(?:1[016789]|2|[3-6]\\d|70|50\\d?)\\)${PHONE_SEP}\\d{3,4}${PHONE_SEP}\\d{4})(?![\\d-])`, 'g') },
  { kind: 'address', re: new RegExp(`(?:${SIDO})(?:특별자치시|특별자치도|특별시|광역시|도|시)?(?:[ \\t][가-힣0-9]{1,10}(?:시|군|구|읍|면)){0,3}[ \\t](?:[가-힣0-9.]{1,20}(?:로|길)(?:[ \\t]?\\d{1,5}(?:번길|번안길))?[ \\t]?\\d{1,5}(?:-\\d{1,5})?|[가-힣0-9]{1,10}(?:동|리|가)[ \\t]?\\d{1,5}(?:-\\d{1,5})?(?:번지)?)${ADDR_DETAIL}`, 'g') },
  /* 주소 칸 뒤에서는 시, 군, 구 없이 도로명만 있어도 주소다(주소: 새봄로 123, 101동 201호) */
  { kind: 'address', group: true, re: new RegExp(`(?:주소|소재지|사업장)[ \\t]{0,3}[:：]?[ \\t]{0,3}((?:[가-힣]{1,10}(?:시|군|구)[ \\t]){0,3}(?:[가-힣0-9.]{1,20}(?:로|길)(?:[ \\t]?\\d{1,5}(?:번길|번안길))?[ \\t]?\\d{1,5}(?:-\\d{1,5})?|[가-힣0-9]{1,10}(?:동|리|가)[ \\t]?\\d{1,5}(?:-\\d{1,5})?(?:번지)?)${ADDR_DETAIL})`, 'dg') },
  /* 인용부호로 감싼 거래처(거래처: ‘새봄기획’, 납품처: "다온 테크")는 따옴표 안 전체를 가린다 */
  { kind: 'client', group: true, re: new RegExp(`${CLIENT_LABEL}${CLIENT_GAP}${QUOTE_OPEN}${QUOTE_BODY}${QUOTE_CLOSE}`, 'dg') },
  { kind: 'client', group: true, re: new RegExp(`${CLIENT_LABEL}${CLIENT_GAP}(${LATIN_MULTI})`, 'dg') },
  /* 칸 표시(:) 뒤 2~3어절 상호(거래처: 서울 새봄스튜디오)는 줄 끝, 쉼표, 마침표까지 통째로 가린다 */
  { kind: 'client', group: true, trim: trimTail, re: new RegExp(`${CLIENT_LABEL}[ \\t]{0,3}[:：][ \\t]{0,3}((?:주식회사|㈜|\\(주\\))?[ \\t]?[가-힣A-Za-z0-9&]{1,20}(?:[ \\t][가-힣A-Za-z0-9&]{1,20}){1,2})(?=[ \\t]{0,3}(?:$|[,.;\\n]))`, 'dgm'), stop: CLIENT_STOP },
  { kind: 'company', group: true, re: new RegExp(`(?:(?:회사명|기업명|상호명|업체명|법인명)${GAP}|상호[ \\t]?[:：][ \\t]?)(${LATIN_MULTI})`, 'dg') },
  { kind: 'client', group: true, re: new RegExp(`${CLIENT_LABEL}${CLIENT_GAP}(?:주식회사|㈜|\\(주\\))?[ \\t]?([가-힣A-Za-z0-9&]{2,20}?)${NAME_END}`, 'dg'), stop: CLIENT_STOP },
  { kind: 'company', group: true, re: new RegExp(`(?<![가-힣A-Za-z0-9&])([가-힣A-Za-z0-9&]{2,20}?)(?:㈜|\\(주\\)|주식회사|유한회사)${NAME_END}`, 'dg'), stop: COMPANY_STOP },
  { kind: 'company', group: true, re: new RegExp(`(?<![가-힣A-Za-z0-9])(?:주식회사|유한회사|㈜|\\(주\\))[ \\t]?([가-힣A-Za-z0-9&]{2,20}?)${NAME_END}`, 'dg'), stop: COMPANY_STOP, skip: isNumberish },
  { kind: 'company', group: true, re: new RegExp(`(?<![가-힣A-Za-z0-9&])([가-힣A-Za-z0-9&]{2,20})[ \\t](?:㈜|\\(주\\)|주식회사|유한회사)${NAME_END}`, 'dg'), stop: COMPANY_STOP,
    skip: (name) => isNumberish(name) || /[은는을를의와과도에이가]$/.test(name) },
  { kind: 'company', group: true, re: /(?<![A-Za-z0-9])([A-Z][A-Za-z0-9&]{0,30}(?:[ \t][A-Z][A-Za-z0-9&]{0,30}){0,3}),?[ \t]?(?:Co\.,?[ \t]?Ltd\.?|Inc\.?|Corp\.?|Ltd\.?|LLC)(?![A-Za-z])/dg },
  { kind: 'company', group: true, re: new RegExp(`(?:(?:회사명|기업명|상호명|업체명|법인명)${GAP}|상호[ \\t]?[:：][ \\t]?)(?:주식회사|㈜|\\(주\\))?[ \\t]?([가-힣A-Za-z0-9&]{2,20}?)${NAME_END}`, 'dg'), stop: COMPANY_STOP },
  // 상호 접미사가 붙은 회사(「한빛전자」 「다온상사」 「미래건설」)
  { kind: 'company', group: true, re: new RegExp(`(?<![가-힣A-Za-z0-9])([가-힣A-Za-z0-9]{2,12}(?:상사|전자|건설|물산|테크|솔루션즈|솔루션|컴퍼니|랩스|코리아|산업))${NAME_END}`, 'dg'), stop: COMPANY_STOP },
  { kind: 'person', group: true, re: new RegExp(`(?:대표이사명|대표이사|대표자명|대표자|공동대표|창업자|대표명|대표)${COLON}${PERSON_VALUE}`, 'dg'), stop: PERSON_STOP,
    skip: (name) => name.length === 3 && FIELD_NOUN_STOP.has(name.slice(0, 2)) && /[은는이가의와과을를도만랑에로]$/.test(name) },
  /* 쌍점 없는 칸(대표 김민수, 담당자는 박지훈입니다)은 정규식 길이 강제가 아니라 매칭 뒤 길이로 판정한다(scanFieldNames) */
  { kind: 'person', scan: (src) => scanFieldNames(src) },
  { kind: 'person', group: true, re: new RegExp(`(?:성명|담당자명|담당자|작성자|발표자|신청자|이름)${COLON}${PERSON_VALUE}`, 'dg'), stop: PERSON_STOP,
    skip: (name) => name.length === 3 && FIELD_NOUN_STOP.has(name.slice(0, 2)) && /[은는이가의와과을를도만랑에로]$/.test(name) },
  // 성씨 + 이름 뒤 직함(「김민수 대표」 「박지훈 과장님」 「남궁민수 대표」 「나현주 대표」).
  // 일반 명사 후보는 끝글자 일괄 건너뛰기 없이 TITLE_RULE_STOP 정확 일치와 「적」 끝(도의적 책임)으로만 거른다
  { kind: 'person', group: true, re: new RegExp(`(?<![가-힣A-Za-z0-9])((?:${COMPOUND_SURNAMES})[가-힣]{2}|[${CORE_SURNAMES}][가-힣]{1,2}|[${EXTENDED_SURNAMES}][가-힣]{2})[ \\t]?(?:${TITLES})(?:님|씨)?(?=${JOSA}?(?:$|[^가-힣A-Za-z0-9]))`, 'dg'),
    stop: TITLE_RULE_STOP,
    skip: (name) => name.endsWith('적') },
];

/* 한 번 잡힌 이름이 다시 나온 자리(조사 뒤 붙음 허용) */
const BARE_END = `(?=(?:님|씨|대표)?${JOSA}?(?:$|[^가-힣A-Za-z0-9]))`;
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/* 접두가 원문과 겹치지 않는지: 접두 자체와, 훼손 검사에 쓰는 「몸통:」(PII:) 꼴이 모두 원문에 없어야 한다 */
const prefixFree = (src, prefix) => !src.includes(prefix) && !src.includes(`${prefix.slice(1)}:`);

/** 원문에 절대 없는 센티넬 접두를 고른다. 원문에 「⟪PII」나 「PII:」가 있으면 넌스를 붙인다(원문 해시로 결정). */
export function chooseSentinelPrefix(text) {
  const src = String(text ?? '');
  if (prefixFree(src, '⟪PII')) return '⟪PII';
  for (let i = 0; i < 4096; i++) {
    const hex = (fnv1a(`${src.length}:${i}:${src}`) & 0xffff).toString(16).padStart(4, '0');
    const prefix = `⟪PII_${hex}`;
    if (prefixFree(src, prefix)) return prefix;
  }
  throw Object.assign(new Error('SENTINEL_EXHAUSTED'), { code: 'SENTINEL_EXHAUSTED' });
}

/**
 * 원문에서 개인정보 패턴 구간을 찾는다.
 * @returns {{ start:number, end:number, kind:string, original:string }[]} 시작 위치 순, 겹침 없음
 */
export function detectPii(text) {
  const src = String(text ?? '');
  const taken = [];
  const overlaps = (s, e) => taken.some((t) => s < t.end && e > t.start);
  const add = (start, end, kind) => {
    if (end <= start || overlaps(start, end)) return false;
    taken.push({ start, end, kind, original: src.slice(start, end) });
    return true;
  };
  for (const rule of RULES) {
    if (rule.scan) { for (const sp of rule.scan(src)) add(sp.start, sp.end, rule.kind); continue; }
    rule.re.lastIndex = 0;
    for (const m of src.matchAll(rule.re)) {
      if (rule.group) {
        if (!m[1] || !m.indices || !m.indices[1]) continue;
        const [gs, ge] = m.indices[1];
        let value = m[1].trim();
        if (rule.trim) value = rule.trim(value).trim();
        if (!value) continue;
        if (rule.stop && rule.stop.has(value)) continue;
        if (rule.skip && rule.skip(value, m)) continue;
        const lead = src.slice(gs, ge).indexOf(value);
        add(gs + lead, gs + lead + value.length, rule.kind);
      } else {
        if (rule.reject && rule.reject(m[0])) continue;
        add(m.index, m.index + m[0].length, rule.kind);
      }
    }
  }
  // 대칭 보충 1 (2자 → 3자, r10 FA1): 2자 사람 이름 바로 뒤에 조사 겹침 한 글자(은, 는, 이, 가, 과, 와, 도, 만, 의, 에, 로)가
  // 낱말 끝으로 붙어 있었으면(예: 김지 + 은) 3자 이름(김지은)도 본문 재등장에서 먼저 가린다
  const extra3 = new Set();
  for (const t of taken) {
    if (t.kind !== 'person' || t.original.length !== 2) continue;
    const nextChar = src[t.end];
    const afterChar = src[t.end + 1] || '';
    if (nextChar && /[은는이가과와도만의에로]/.test(nextChar) && (!afterChar || /[^가-힣A-Za-z0-9]/.test(afterChar))) {
      const cand3 = t.original + nextChar;
      if (!FIELD_NOUN_STOP.has(cand3) && !PERSON_STOP.has(cand3)) extra3.add(cand3);
    }
  }
  for (const cand3 of extra3) {
    const re3 = new RegExp(`(?<![가-힣A-Za-z0-9])${escapeRe(cand3)}${BARE_END}`, 'g');
    for (const m of src.matchAll(re3)) add(m.index, m.index + m[0].length, 'person');
  }
  // 이름형(회사, 고객사, 대표, 사람)은 다시 나온 자리도 가린다(긴 이름부터 먼저 가린다)
  const named = [...new Map(taken.filter((t) => ['company', 'client', 'person'].includes(t.kind)).map((t) => [t.original, t])).values()]
    .sort((a, b) => b.original.length - a.original.length);
  for (const ent of named) {
    const latin = /^[A-Za-z0-9&\s.,]+$/.test(ent.original);
    const re = latin
      ? new RegExp(`(?<![A-Za-z0-9])${escapeRe(ent.original)}(?![A-Za-z0-9])`, 'g')
      : new RegExp(`(?<![가-힣A-Za-z0-9])${escapeRe(ent.original)}${BARE_END}`, 'g');
    for (const m of src.matchAll(re)) add(m.index, m.index + m[0].length, ent.kind);
  }
  // 대칭 보충 2 (3자 → 2자, r9 FA1): 3자 사람 이름의 끝 글자가 한 글자 조사와 겹치면,
  // 긴 이름 전파 뒤 성씨 제한 없이 앞 2글자(비불용어)도 BARE_END 전체로 다시 나온 자리를 가린다
  for (const ent of named) {
    if (ent.kind !== 'person' || ent.original.length !== 3 || !/[은는이가과와도만의에로]$/.test(ent.original)) continue;
    const short2 = ent.original.slice(0, 2);
    if (FIELD_NOUN_STOP.has(short2) || PERSON_STOP.has(short2)) continue;
    const shortRe = new RegExp(`(?<![가-힣A-Za-z0-9])${escapeRe(short2)}${BARE_END}`, 'g');
    for (const m of src.matchAll(shortRe)) add(m.index, m.index + m[0].length, 'person');
  }
  return taken.sort((a, b) => a.start - b.start);
}

/**
 * 가림 장부: 같은 표기는 같은 토큰을 받는다(세그먼트를 건너도 같다).
 */
function createRegistry(prefix) {
  const bySurface = new Map();
  const counters = Object.create(null);
  const map = Object.create(null);
  const entities = [];
  return {
    prefix,
    map,
    entities,
    tokenFor(kind, original) {
      if (bySurface.has(original)) return bySurface.get(original);
      const label = PII_LABEL[kind];
      counters[label] = (counters[label] || 0) + 1;
      const token = `${prefix}:${label}:${counters[label]}⟫`;
      bySurface.set(original, token);
      map[token] = original;
      entities.push({ token, kind, label, original });
      return token;
    },
  };
}

function applySpans(text, spans, registry, offset = 0) {
  let out = '';
  let cur = 0;
  const order = [];
  for (const sp of spans) {
    const s = sp.start - offset;
    const e = sp.end - offset;
    const token = registry.tokenFor(sp.kind, text.slice(s, e));
    out += text.slice(cur, s) + token;
    order.push(token);
    cur = e;
  }
  return { masked: out + text.slice(cur), order };
}

/**
 * 글 하나를 가린다.
 * @returns {{ masked:string, map:Record<string,string>, order:string[], prefix:string, entities:object[] }}
 */
export function mask(text) {
  const src = String(text ?? '');
  const prefix = chooseSentinelPrefix(src);
  const registry = createRegistry(prefix);
  const { masked, order } = applySpans(src, detectPii(src), registry);
  return { masked, map: { ...registry.map }, order, prefix, entities: registry.entities.slice() };
}

/**
 * 세그먼트 배열을 한 장부로 가린다(외부 어댑터 전송용).
 * 감지는 이어 붙인 전체 글에서 하고(문장을 건너 다시 나온 이름도 잡는다), 세그먼트마다 자기 구간만 가린다.
 * @param {{sid:string,text:string}[]} segments
 * @returns {{ segments:{sid:string,text:string}[], map:Record<string,string>, orders:Record<string,string[]>, prefix:string, entities:object[] }}
 */
export function maskSegments(segments) {
  const list = (segments || []).map((s) => ({ sid: String(s.sid), text: String(s.text ?? '') }));
  const joiner = '\n\n';
  const full = list.map((s) => s.text).join(joiner);
  const prefix = chooseSentinelPrefix(full);
  const registry = createRegistry(prefix);
  const spans = detectPii(full);
  const out = [];
  const orders = Object.create(null);
  let offset = 0;
  for (const seg of list) {
    const end = offset + seg.text.length;
    const mine = [];
    for (const sp of spans) {
      if (sp.end <= offset || sp.start >= end) continue;
      // 경계를 건넌 구간은 세그먼트 안쪽만 가린다
      mine.push({ start: Math.max(sp.start, offset), end: Math.min(sp.end, end), kind: sp.kind });
    }
    const { masked, order } = applySpans(seg.text, mine, registry, offset);
    out.push({ sid: seg.sid, text: masked });
    orders[seg.sid] = order;
    offset = end + joiner.length;
  }
  return { segments: out, map: { ...registry.map }, orders, prefix, entities: registry.entities.slice() };
}

/** 화면 미리 보기용: 가린 글만 돌려준다 */
export function previewMask(text) {
  return mask(text).masked;
}

function prefixOf(map, options) {
  if (options && typeof options.prefix === 'string' && options.prefix) return options.prefix;
  const first = Object.keys(map || {})[0];
  if (!first) return null;
  const i = first.indexOf(':');
  return i > 0 ? first.slice(0, i) : null;
}

/**
 * 엄격 복원. 토큰이 하나라도 훼손 / 누락 / 추가 / 중복되었거나, 등장 순서가 originalOrder와 다르면 실패한다.
 * @param {string} maskedResponse 외부 어댑터가 돌려준 (가린) 문장
 * @param {Record<string,string>} map 토큰 → 원문
 * @param {string[]} [originalOrder] 이 세그먼트를 보낼 때의 토큰 등장 순서
 * @param {{prefix?:string}} [options]
 * @returns {{ ok:true, text:string } | { ok:false, code:string, brokenTokens:string[], reason:string }}
 */
export function unmaskStrict(maskedResponse, map, originalOrder, options = {}) {
  const fail = (brokenTokens, reason) => ({ ok: false, code: PII_ERROR.SENTINEL_BROKEN, brokenTokens: [...new Set(brokenTokens)], reason });
  if (typeof maskedResponse !== 'string') return fail([], 'NOT_TEXT');
  const table = map && typeof map === 'object' ? map : {};
  const expected = Array.isArray(originalOrder) ? originalOrder.map(String) : null;
  const prefix = prefixOf(table, options) || (expected && expected[0] ? expected[0].slice(0, expected[0].indexOf(':')) : null);
  if (!prefix) {
    // 가린 것이 없었다: 응답에 센티넬 꼴이 새로 생겼으면 훼손으로 본다
    if (expected && expected.length) return fail(expected, 'MISSING');
    const stray = maskedResponse.match(/⟪PII(?:_[0-9a-f]{4})?:[^⟫\n]{0,24}⟫/g);
    if (stray) return fail(stray, 'UNKNOWN');
    return { ok: true, text: maskedResponse };
  }
  const tokenRe = new RegExp(`${escapeRe(prefix)}:[가-힣]{1,8}:\\d{1,5}⟫`, 'g');
  const found = maskedResponse.match(tokenRe) || [];
  const unknown = found.filter((t) => !Object.prototype.hasOwnProperty.call(table, t));
  if (unknown.length) return fail(unknown, 'UNKNOWN');
  // 남은 조각(닫힘 꺾쇠가 빠졌거나 대괄호로 바뀐 토큰): 접두 몸통이 토큰 밖에 남았으면 훼손
  const body = prefix.slice(1);
  const rest = maskedResponse.replace(tokenRe, '');
  if (rest.includes(`${body}:`) || rest.includes(prefix)) {
    const frag = rest.match(new RegExp(`.{0,2}${escapeRe(body)}:[^\\s]{0,16}`, 'g')) || [body];
    return fail(frag, 'MANGLED');
  }
  const order = expected || Object.keys(table);
  if (found.length !== order.length || found.some((t, i) => t !== order[i])) {
    const missing = order.filter((t) => !found.includes(t));
    const counts = new Map();
    for (const t of found) counts.set(t, (counts.get(t) || 0) + 1);
    const dup = [...counts].filter(([t, n]) => n > order.filter((o) => o === t).length).map(([t]) => t);
    const reason = missing.length ? 'MISSING' : dup.length ? 'DUPLICATED' : 'ORDER';
    return fail(missing.length ? missing : dup.length ? dup : found, reason);
  }
  const text = maskedResponse.replace(tokenRe, (t) => table[t]);
  return { ok: true, text };
}
