#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { readMail, readMailBatch, MAX_MAIL_BYTES, MAX_BATCH_MAILS, MAX_BATCH_BYTES } = require('./공고메일MIME.js');

const MASK = '[가림]';
const contest = /공모전|공모\s*(?:안내|공고|요강)|(?:작품|영상|아이디어|디자인|콘텐츠)\s*공모|경진\s*대회|\b(?:competition|contest|call for entries)\b/i;
const support = /지원\s*(?:사업|프로그램|공고)|정부\s*지원|모집\s*공고|보조금|창업\s*지원|\b(?:grant|funding (?:opportunity|call))\b/i;
// 금융 낱말은 공모 주제일 수 있어 따로 판정한다. 결과 통보·인증·로그인·영수증 같은 개인 메일 표지는 제목 주제와 관계없이 막는다.
const personalSubject = /^(?:\s*\[외부\]\s*)?(?:re\s*:|답장\s*:|회신\s*:)|개인\s*(?:메일|상담)|보안\s*(?:알[림람]|경고|안내)|로그인|인증\s*(?:번호|코드|요청)|본인\s*확인|비밀번호|일회용\s*(?:번호|코드)|영수증|거래\s*(?:내역|명세)|심사\s*결과|선정\s*결과|합격|개별\s*안내|참가\s*확인|접수\s*(?:완료|확인)|\b(?:receipt|password|verification code|security (?:alert|notice)|sign[ -]?in|login|one.time (?:code|password)|application (?:received|status))\b/i;
const paymentSubject = /결제|청구서|송금|입금\s*확인|\b(?:invoice|billing|payment|transaction)\b/i;
const privateSubject = new RegExp(personalSubject.source + '|' + paymentSubject.source, 'i');
const privateBody = /(?:결제|송금|이체)(?:가|를|이)?\s*(?:완료되었|승인되었|처리되었)|(?:인증번호|인증\s*코드)(?:는|를|을)\s*.{0,25}(?:입력하|입력해|입니다)|\b(?:your (?:verification|sign[ -]?in|one.time) code is|we (?:received|processed) your payment)\b/i;
const quoteStart = /^\s*(?:>{1,}|--\s*$|[-=]{2,}\s*(?:original message|forwarded message|전달된 메시지|원본 메일)|(?:from|sent|to|cc|보낸\s*(?:사람|날짜)|받는\s*사람|숨은\s*참조)\s*:|on .+ wrote:)/i;
const forwardPrefix = /^(?:fwd?|전달)\s*:\s*/i;
const forwardMarker = /^\s*(?:[-=]{2,}\s*(?:forwarded message|original message|전달(?:된)?\s*(?:메일|메시지)|원본\s*(?:메일|메시지))\s*[-=]*|_{5,})\s*$/i;
const fromHeader = /^\s*(?:from|보낸\s*사람|보낸\s*이|발신자)\s*:/i;
const envelopeHeader = /^\s*(from|sender|sent|date|to|cc|bcc|reply-to|subject|보낸\s*(?:사람|이|날짜)|발신자|받는\s*사람|날짜|일시|숨은\s*참조|참조|제목)\s*:\s*(.*)$/i;

// 제목과, 한 줄 안에 라벨과 값이 함께 있는 공개 공고 항목만 모델 입력으로 보낸다.
const bodyFields = [
  ['organizer', /^(?:주최(?:\s*\/\s*주관)?(?:\s*기관)?|주관(?:\s*기관)?|시행\s*기관|organizer|organiser|sponsor)$/i],
  ['deadline', /^(?:접수\s*(?:기한|마감(?:일시?)?|기간)|마감(?:일시?|일자)?|신청\s*(?:기간|마감(?:일시?)?|기한)|공모\s*기간|모집\s*기간|deadline|application (?:period|deadline))$/i],
  ['eligibility', /^(?:(?:신청|응모|참가|지원)\s*(?:자격|대상)|모집\s*대상|대상|자격|eligibility|eligible applicants)$/i],
  ['deliverables', /^(?:제출\s*(?:물|서류|자료|형식)|공모\s*부문|deliverables|submission requirements)$/i],
  ['aiPolicy', /^(?:AI\s*(?:사용|활용)|AI\s*(?:(?:사용|활용)\s*)?(?:조항|허용(?:\s*여부)?|여부|규정|기준|정책)|AI (?:policy|rules))$/i],
  ['summary', /^(?:(?:공고|사업|공모|모집)\s*(?:개요|내용)|공모\s*주제|개요|summary|overview)$/i],
];

function normalize(value) {
  return value.normalize('NFKC')
    .replace(/[\p{Cf}\u115f\u1160\u3164]/gu, '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\r\n?|\u2028|\u2029/g, '\n');
}

// 라벨이 붙은 민감 값은 길이·문자 체계가 임의다. 라벨부터 줄 끝까지 한 번에 가린다.
const sensitiveLabel = new RegExp([
  /담당자|담당\s*[:=]|문의처|문의\s*[:=]|연락처|이메일|전자\s*우편|전화(?:번호)?|휴대폰|핸드폰/,
  /계좌(?:\s*번호)?|예금주|사업자\s*(?:등록)?\s*번호|주민\s*(?:등록)?\s*번호|여권\s*번호|카드\s*번호/,
  /(?:인증|보안|확인)\s*(?:번호|코드|키)|일회용\s*(?:번호|코드|비밀번호)|비밀\s*번호|암호|토큰/,
  /(?:비밀|공유|첨부)\s*(?:주소|링크)|첨부\s*파일|발신자|수신자|보낸\s*사람|받는\s*사람/,
  /성명|생년월일|우편번호|휴대전화|집\s*주소|배송지|거주지|(?:성별|이름|주소)\s*[:=]/,
  /\b(?:bearer|basic (?=[A-Za-z0-9+/=]{8})|cookie|secret|token|pass(?:word|code)|otp|2fa|mfa(?!\s+(?:재학생|졸업생|학생|students?|graduates?|degree))|pin[\s_-]*code)\b/,
  /\b(?:auth(?:orization)?|x-auth|pin)\s*[:=]|\b(?:[a-z]+[_-])*(?:token|secret|api[\s_-]*key|access[\s_-]*key|session[\s_-]*id)\b/,
  /\b(?:(?:access|refresh|id|session)[\s_-]*token|(?:access|verification|authentication|security|confirmation|one[ -]time)[\s_-]*code)\b/,
  /\b(?:account[\s_-]*(?:no\.?|number)|business registration|e-?mail|phone|contact|attachment|home address|date of birth)\b/,
].map(pattern => pattern.source).join('|'), 'i');
const emails = /(?:"[^"\r\n]*"|[\p{L}\p{N}_.!#$%&'*+/=?^{}|~\x60-]+)\s*@\s*[\p{L}\p{N}.-]+/gu;
const linkStart = /(?:[a-z][a-z0-9+.-]*:\/{1,2}|mailto:|cid:|www\.|(?:[a-z\d-]+\.)+[a-z]{2,}(?:[/:?#]|\b)|(?:^|\s)(?:\/\/|\/(?!\s)[\w%-]+\/)|[%][a-f\d]{2}|[?&][\w.-]+=)/i;
const secretTokens = /\b(?:sk[-_][a-z\d_-]+|(?:gh[pousr]_|github_pat_|xox[baprs]-|AKIA|ASIA|eyJ)[\w./+=-]+|[\w+/=-]{20,})\b/gi;
const digitGroups = /\+?(?:\(\d{1,4}\)[ -]*)?\d(?:[ \t()./+\-]*\d){6,}/g;
const phoneNumber = /(?<!\d)(?:\+\d{1,3}[\s().-]*(?:\(0\)[\s.-]*)?\d{1,4}|0\d{1,3})[\s().-]*\d{3,4}[\s().-]*\d{4}(?!\d)/;
const roleContext = /^(?:기획|촬영|영상|선정|팀에|팀별|지자체|SNS|홍보|및)$/i;
const roleDescription = /^(?:(?:멘토|교사|직원)\s+배정|(?:업무\s+)?분담표|(?:교수|공무원|교사|직원|기관|부서|업무)|서포터즈\s+모집(?:\s+공고)?|\d{1,2}\s*명(?:\s+이상\s+포함|(?:과\s+(?:촬영|기획)\s+담당\s+\d{1,2}\s*명의\s+역할표)?))(?:\s+\d{1,2}\s*(?:부|장|편))?$/;
const roleAttachment = /^(?:(?:참가|지원)?신청서|(?:재학|재직|졸업|경력)증명서|(?:사업)?계획서|기획서|(?:(?:지도\s*교수|담임\s*교사|교수|교사|멘토)\s*)?추천서)(?:\s*\d{1,2}\s*(?:부|장))?$/;
const jobAudience = /^(?:(?:기업|기관|공공기관|학교|대학생|청소년|청년)\s+)?(?:개인정보\s*보호|인사|홍보|마케팅|정보\s*보안|교육|총무)\s+담당자?$/u;
// 사람을 기입하는 칸의 값은 '지원'처럼 공고에서 쓰는 낱말과 철자가 같아도 공개 문구가 아니다.
const personRole = /(?:담임(?:\s*(?:교사|선생(?:님)?))?|(?:지도|담당)\s*(?:교사|교수|멘토)|선생님|교수(?:님)?|교사|학부모|보호자|멘토|작성자|추천인|지도자|신청인|신청자|참가자|제출자|서명자|보낸\s*(?:사람|이)|받는\s*(?:사람|이)|발신자|수신자|from|to|cc|bcc|sender|recipient|teacher|advisor|mentor|author|applicant)(?:\s*(?:성명|이름|name))?/u;
const personalNameLabel = new RegExp([
  '(?:^|[^\\p{L}\\p{N}])' + personRole.source + '\\s*[:=]',
  '\\[\\s*' + personRole.source + '\\s*\\](?=\\s*[:=]|\\s+[\\p{L}])',
].join('|'), 'iu');
const teamSizeCondition = /\(\s*(?:참가자|신청자)\s*:\s*(?:팀당\s*)?[1-9]\d{0,2}\s*(?:인|명)\s*(?:이내|이하|이상)\s*(?:인\s*)?(?:팀|단체)?\s*\)\s*$/u;
const teamRepresentative = /\(\s*(?:신청인|신청자|제출자)\s*:\s*(?:팀|단체)\s*대표(?:자)?\s*\)\s*$/u;
const bareStaffRole = /(?<![\p{L}\p{N}])(?:(?:지도|담당|담임)\s*(?:교사|교수|멘토)|담임\s*선생님|교사|교수(?:님)?|멘토|담임|작성자|추천인)\s+(?=["'“‘(\[]?\p{L})/gu;
const publicStaffTask = /^(?:추천서(?:\s*[1-9]\d?\s*(?:부|장))?|배정|(?:대상(?:의)?\s+)?(?:연수|교육|워크숍|세미나|설명회|특강|모집)(?:\s*(?:신청\s*)?(?:안내|공고|접수|예정))?|감사\s+편지\s+공모전)$/u;
const schoolLevel = /^(?:(?:초|중|고)(?:등)?[·/])*(?:초|중|고)(?:등)?(?:학교)?$/u;
const staffModifier = /^(?:현직|전현직|퇴직|예비|전국(?:의)?|지역(?:의)?|일반|초등학교|중학교|고등학교)$/u;
const personalAddress = /(?:아파트|빌라)\s*.{0,15}\d+\s*(?:동|호)|\b\d+\s+[\w .-]{1,50}\s(?:street|road|avenue|drive|lane)\b/i;
const koreanAddressNumber = /([가-힣0-9]+(?:번길|로|길|동|리))\s+\d{1,5}(?!\d)/gu;
const publicHonorific = /^(?:선생|스승|학부모|(?:외|친|시)?(?:부모|조부모|어머|아버|할머|할아버))$/;
const audience = /^(?:(?:초등|중|고등|대|중고등)?학생|대학원생|청소년|청년|어린이|일반인|시민|국민|주민|가족|자녀|교사|학부모|부모|창업기업|중소기업|법인|단체)$/u;
const audienceModifier = /^(?:전국|지역|예비|초기|일반)$/u;
const honorificContext = /^(?:20\d{2}년?|제?\d+(?:회|년|월|일)|공모전|모집|공고|안내|감사|편지(?:를)?|담임|공립|사립|국립|(?:우리|전국|지역)(?:의)?|모든|및|또는|혹은|함께|가정의|달|스승의|스승의날|어버이날|어린이날|날|기념|위한|존경하는|사랑하는|소중한|고마운|함께하는|[가-힣]*(?:학교|학원)(?:의|에서)?)$/;

const contactHeading = /(?:문의(?:처)?|담당자|연락처|contact|(?:e-?mail|이메일|전자\s*우편)(?:\s*(?:접수|제출|문의))?|접수(?:처)?|제출처)\s*[:=]/i;
// 지번 후보를 먼저 찾고 칸 전체의 거주·출입 맥락을 확인한다. '모집'·'작품집'은 집을 가리키지 않는다.
const addressContext = /거주|자택|댁|정문|후문|출입[구문]|현관|번지|수령지|집(?:앞|옆|근처)|(?:^|[^가-힣])(?:우리|본인|자기|이웃|옆)?집(?=$|[^가-힣]|[은는이가에을의앞옆근])/u;
const addressPlace = /주택|도로명|주소|건물|빌딩|아파트|빌라|오피스텔/u;
const delivery = /우편|택배|등기|배송|배달|수령|발송|보내|보낸|보냅|보낼/u;
const buildingUnit = /\d{1,5}\s*(?:호실|호(?!선)|층|동)(?=$|[^가-힣]|에서|으로|부터|까지|만|도|로|에|의|은|는|을|를|입니다)/u;
// 공문 번호는 공고·고시의 명시적 표지, 서식 번호는 뒤의 문서 종류까지 확인한다.
const documentNumber = /(?<![가-힣A-Za-z0-9])(?:공고|고시)\s*제\s*(?:\d{4}\s*-\s*)?\d{1,6}\s*호(?=$|[^가-힣]|에|의|를)/gu;
const formNumber = /제\s*\d{1,4}\s*호(?:\s*(?:부터|에서|[~∼〜–—-])\s*제?\s*\d{1,4}\s*호(?:\s*까지)?(?:의)?)?\s*(?:서식|양식)/gu;
const shippingTarget = /(?:배송|배달|발송|수령|택배|우편)\s*(?:지|처|주소|장소|받을\s*곳)|(?:보내실|보내는|보낼|제출할|받으실|받는|받을)\s*(?:곳|주소|장소)|(?:우편(?:물)?|택배|배송|배달|발송|수령)\s*(?:은|는|[:=])/u;
const recipientLabel = /(?:수령인|수취인|받는\s*(?:분|사람))\s*[:=]\s*\S/u;
// '방' 뒤 서술격(이라서·이며)이나 장소 조사(에서·에선)는 더 활용될 수 있다. '방송·방역'은 다른 명사다.
const privateRoom = /(?:개인|자취|숙소)\s*(?:방|호실)(?=$|[^가-힣]|[이인일임입에엔]|으?로|부터|까지|앞|옆|근처|(?:조차|마저|[은는가을를의과와만도])(?:만|도|는)?(?=$|[^가-힣]))/u;
const deliveryMethod = /(?:우편(?:물)?|등기|택배|배송|배달|발송|수령)\s*(?:은|는|으로는|로는)?\s*(?:(?:접수|제출|발송|수령)\s*(?:불가|금지|제외|하지\s*않)|받지\s*않|(?:(?:반드시|꼭|필히|직접|가급적)\s+)?(?:등기(?:\s*우편)?|택배)(?:으?로)?(?:만|도|는)?\s*(?:제출|접수|발송))/gu;
const formParticle = /^(?:으로(?:써|서|부터)?|부터|까지|대로|처럼|[을를은는이가과와에의로])?(?:만|도)?(?=$|[^가-힣])/u;
const formAction = /^(?:(?:우편|등기(?:\s*우편)?|택배|방문|온라인)(?:으?로)?(?:만|도|는)?\s*)?(?:작성|기재|기입|서명|날인|제출|접수|첨부|동봉)/u;
const formQuantity = /^(?:(?:과|와|및|또는)\s+[가-힣A-Za-z][가-힣A-Za-z\s]{0,35}?\s+)?(?:각\s*)?\d{1,3}\s*(?:부|매|장)(?:씩)?(?:[과와을를이가은는도만])?(?=$|[^가-힣])/u;
// '서·안'은 사람 이름에도 쓰인다. 접수·작성 등에 쓰는 행위 명사와 결합하거나 문서의 종류가 분명해야 한다.
const documentType = /(?:(?:신청|지원|기획|계획|제안|추천|승낙|확인|증명|서약|동의|설명|명세|분석|소개|이력|보고|신고|기록|요약|개요|검토|보완|개선|설계|견적|정산|요청|평가|심사|진술|조사|협약|기술|해설|의향|의도|확약|서술|증빙|결과|내역|지도|운영|강의|실습|수업|안내)(?:서|안)|일지|명부|장부|기록부|항목표|목록표|꾸러미|포트폴리오)/u;
const documentNoun = new RegExp(documentType.source + '$', 'u');
const technicalDocument = /(?:시방|사양|규격|지침)(?:서|안)$/u;
const rightsDocument = /(?:이용|사용|활용|배포|전시|촬영|출판|양도|위임|이전)\s*(?:허락|허가|승인|승낙|동의|약정|계약)(?:서|안)$/u;
// 공모 서류는 앞의 업무 분야와 서류의 형태를 본다. 기관 자체의 이름은 이 검사 전에 분리한다.
const submissionUnit = /(?:팀|그룹|모둠|조|개인|기관|단체|학교|학급|학년|참가자?|신청자|응모자|작품|부문)별/.source;
const publicPlan = /(?:보존|보호|활용|활성화|개선|운영|개발|관리|실행|수행|지원|홍보)\s*방안/u;
const contestTitle = new RegExp('(?:(?:공동|단독|개별|통합|예비|최종|제출용|제?\\d+차|' + submissionUnit +
  ')\\s+)*(?:사업|행사|활동|운영|교육|연구|작품|공모|참가|예산|행정|기술|제작|출품작?|응모작?|참여)\\s*(?:제작\\s+)?' +
  '(?:' + documentType.source + '|' + publicPlan.source + ')', 'u');
const contestDocument = new RegExp('^' + contestTitle.source + '$', 'u');
const officeType = /(?:부서|사무소|사무실|사무국|지원센터|경찰서|소방서|세무서)/u;
const officeLocation = new RegExp(officeType.source + '(?=$|[^가-힣]|에서|으로|로|에)', 'u');
// '개인 사무실 내 접수처'처럼 위치를 잇는 말이 붙어도 같은 사무실이다.
const privateOffice = /(?:개인|자택)\s*사무(?:실|소)(?=$|[^가-힣]|에서|으로|에|로|의|까지|부터|[을를은는이입가도만]|(?:내(?:부|측)?|(?:안|앞|옆|뒤)(?:쪽|편)?)(?=$|[^가-힣]|에서|으로|에|로|의))/u;
const privateOfficePlace = new RegExp(privateOffice.source + '\\s*(에서|으로|에|로|앞|옆)(?:부터|까지)?', 'gu');
// 사무실 앞의 소유자는 뒤에 어떤 조사가 붙든 모든 언급에서 확인한다. 조사는 방문·배송 판정에만 쓴다.
const privateOfficeMention = /(?:개인|자택)\s*사무(?:실|소)/gu;
// 조사가 '까지·을·은'이거나 없이 띄어 써도 같은 장소다. '이니·입니다·의'처럼 목록에 없는 말이 붙으면 조사 없이 뒤 문장을 읽는다.
const officeParticle = /^(?:\s*(에서|으로|에|로|앞|옆)(?:부터|까지)?|(까지|부터|[을를은는이가도만])(?:부터|까지)?[은는도만]?(?![가-힣])|(?![가-힣]))/u;
// 소유자는 '의'로 잇거나 '씨·님·대표'처럼 사람에게 붙는 호칭·직함으로 잇는다.
const ownerTitle = '(?:씨|님|(?:대표|원장|소장|실장|팀장|부장|과장|사장|회장|이사|교수|박사|작가|변호사|세무사|노무사|변리사|회계사|법무사)(?:님)?)';
const officeOwner = new RegExp('(?:^|[\\s\\p{P}])([가-힣A-Za-z]+?)(?:\\s*' + ownerTitle + '(?:의)?|의)\\s*$', 'u');
// '개인 사무실 가구 디자인'처럼 조사 없이 이어 쓴 명사 묶음에서 사무실은 출품물의 주제다.
// 방문·우편 같은 접수 방법이 붙으면 실제 제출 장소일 수 있으니 '디자인을 접수합니다'처럼 받는다는 말만 이어질 때로 한정한다.
const officeCompoundDesign = /^\s+((?:[가-힣A-Za-z]{1,10}\s+){0,3})(?:디자인|시안|도안|아이디어|설계안|작품)(?:[을를은는이가도])?(?=\s|$)/u;
const officeCompoundReceipt = /^\s*(?:접수|모집|공모)(?:합니다|받습니다|하며|하고|중입니다)?\s*$/u;
const genericOfficeOwner = /^(?:여러분|개인|가구|가족|사용자|이용자|신청자|참가자|창작자|디자이너|업무자|근로자|재택근무자|직원|프리랜서|사업자)$/u;
// '김민준 디자이너의', '김민준 매니저'처럼 역할어나 목록 밖 직함 앞에 사람 이름이 오면 그 이름이 소유자다.
// 이름은 흔한 성으로 시작하는 세 글자(복성은 네 글자)로 읽고, '패션·공간 디자이너'의 분야 이름이나 '유능한'처럼 꾸미는 말은 뺀다.
const roleOwner = /(?:^|[\s\p{P}])([가-힣]{3,4})\s+([가-힣]{1,8}?|PD)(?:의)?\s*$/u;
const roleOwnerName = /^(?:(?:남궁|황보|제갈|선우|독고)[가-힣]{2}|[김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연위표명기반라왕금옥육인맹제모탁국어은편용예봉경][가-힣]{2})$/u;
const roleOwnerWord = /(?:자|가|사|원|너|저|트|터|장|관|생|리|임|치|독|서|표|수|님|PD|피디)$/u;
const roleOwnerModifier = /(?:[한던된운적는의을를과와에직층팀실소관국부청처단회]|하는|되는)$|^(?:서비스|마케팅|주니어|시니어|모바일|정보화|한국형|한국인|외국인|장애인|전문가|공무원|고령자|현업자|노동자|소상공|자영업|유학생)$/u;

function namedRoleOwner(before) {
  const match = roleOwner.exec(before);
  if (!match || !roleOwnerName.test(match[1]) || !roleOwnerWord.test(match[2])) return false;
  return !roleOwnerModifier.test(match[1]) && !genericOfficeOwner.test(match[1]) && !audience.test(match[1]);
}
const familyTopic = /(?:(?:(?:이번|본|해당|이|올해|금년|20\d{2}년)\s+)?(?:(?:디자인|아이디어|창작|시각|영상|사진|기획|제품|개선|가구|수납|공간|시설|건축|인테리어)\s+){0,4}(?:공모(?:전)?|과제|주제|모집)(?:의?\s*주제[은는이가]|[은는이가]|에서\s+(?:제안하|다루|모집하|선정하)는\s*(?:주제|과제)[은는이가])\s+)?/u.source;
const familyMembers = /(?:아이|자녀|유아|아동|노부모|부모|노인|반려(?:동물|견|묘|새|조|어|파충류)|개|강아지|고양이)/u.source;
const familyCount = /(?:(?:한|두|세|네|\d{1,2})\s*명의\s+)?(?:(?:어린|미취학|초등학생|중학생|고등학생|미성년인|두|세)\s+)?/u.source;
const familyCareManner = /(?:(?:함께|교대로|공동으로|번갈아)\s+)?/u.source;
const familyCare = familyCareManner + familyCount + familyMembers + '[을를]\\s+' + familyCareManner +
  /(?:키우는|기르는|돌보는|모시는|부양하는|보살피는)/u.source;
const familyWork = /(?:(?:집에서|주로|주기적으로|평소|함께|(?:주중|주말|평일|휴일|저녁|오전|오후)에(?:만|도|는)?|(?:매주|주|일주일에)\s*\d{1,2}\s*일(?:씩|만)?)\s+){0,2}(?:재택\s*근무|맞벌이|공동육아|육아|근무|생활|거주)(?:[을를]\s+)?(?:하는|중인)/u.source;
const publicFamilyDescription = new RegExp('(?:^|[.!?;])\\s*' + familyTopic + '(?:' +
  familyCare + '|' + familyWork + '|(?:' + familyMembers + '[와과]\\s+)?함께\\s+사는)\\s+(?:가족|가구)의\\s*$', 'u');
const familyOwnerModifier = /(?:^|[\s\p{P}])([가-힣A-Za-z]{2,16})(?:\s*(?:씨|님))?\s+(?:가족|가구)의\s*$/u;
const genericFamilyModifier = /^(?:모든|여러|일반|다문화|한부모|조손|신혼|맞벌이|청년|고령|지역|저소득|저소득층|(?:한|두|세|네|몇)인)$/u;
// 앞의 장소가 작품의 용도인지 실제 방문·발급·제출 장소인지 구분한다.
const officeDesignUse = /^\s*(?:[가-힣]{2,12}(?:적으로|하게|되게)\s+)*(?:어울리는|맞는|적합한|필요한|(?:사용|활용|배치|설치|비치|보관)(?:할|하는|하기\s*위한)|놓을|놓는|둘|두는|쓸|쓰는|(?:놓|두|쓰|사용하|배치하|보관하)기\s*(?:좋은|편한|편리한|쉬운|적합한|알맞은|어울리는|적당한))(?=\s|$)/u;
const officeDirectionPurpose = /^\s*(?:(?:효율적으로|지속적으로|일상적으로)\s+)?(?:(?:사용|활용)(?:할|하는|하기\s*위한)|쓸|쓰는|(?:사용하|활용하|쓰|꾸미|만들|전환하|개조하)기\s*(?:좋은|편한|편리한|쉬운|적합한|알맞은|적당한|어울리는))(?=\s|$)/u;
const officePurposeAsObject = /^\s*(?:(?:매일\s+|정기적으로\s+)?(?:출근하는|통근하는|오가는|출퇴근하는)\s+(?:(?:일반|재택|현장|교대)\s+)?(?:직장인|근로자|직원|사용자|사업자|창작자|개발자|디자이너|연구원|연구자|교사|상담원)|(?:개조|조성|전환|활용)(?:한|하는|할)\s+(?:공간|방|집|주택|건물|다락(?:방)?|서재|차고|별채)|(?:꾸민|꾸미는|꾸밀|바꾼|바꾸는|바꿀)\s+(?:공간|방|집|주택|건물|다락(?:방)?|서재|차고|별채))(?=$|[^\p{L}\p{N}]|[은는이가을를에의])/u;
const useEnding = /(?=$|[^\p{L}\p{N}]|[하해한할됩되합예을를은는이가는도만]|부터|까지)/u.source;
const shipmentAction = '(?:보내|부치|부쳐|부칠|부친|부쳤|부칩|(?:송부|발송|배송|전달)' + useEnding + ')';
const officeShipment = new RegExp('(?<![\\p{L}\\p{N}])' + shipmentAction, 'u');
// '같은 사무실로 보낸 출력물'처럼 앞서 말한 장소를 다시 가리킬 때는 이미 보낸 물건도 그 장소로 가는 배송이다.
// 개인 사무실에서 주최 측이 '보냅니다'라고 알리는 안내는 배송 지시가 아니므로 이 넓은 판정은 지시어에만 쓴다.
const referencedShipment = new RegExp('(?<![\\p{L}\\p{N}])(?:보낸|보냅|' + shipmentAction + ')', 'u');
const officeUse = new RegExp('(?<![\\p{L}\\p{N}])(?:(?:방문|발급|수령|제출|접수|(?:(?:QR|NFC|RFID)\\s*)?출입|대기)' + useEnding +
  '|(?:우편|택배)(?=$|[^가-힣]|으?로)|찾아(?:오|가|와|올|갈)|가져(?:오|와|다)|갖다\\s*(?:주|드리|드립|놓|두)|오세요|' +
  '와\\s*(?:주(?:세|시|십|겠|길(?=\\s|$)|기(?:를)?(?=\\s|$))|줘(?=\\s|$))|두고|기다(?:리|려|립|린|릴|렸))', 'iu');
const officeCreativeVerb = /(?<![\p{L}\p{N}])(?:디자인|설계|제작|개발|제안|창작)(?:하|해|합|[은는이가을를도만]{1,2}(?=\s)|(?=\s|$))|(?<![\p{L}\p{N}])공모(?:이며|입니다|이고|로(?=[\s,，]|$))/u;
const officeArtifact = /(?<![\p{L}\p{N}])(?:아이디어|시안|시제품|초안|도안)[은는이가을를도만]{0,2}\s+(?:접수|받)/u;
const officeDesignAction = new RegExp(officeCreativeVerb.source + '|' + officeArtifact.source, 'u');
const officeDesignRelation = /(?:^|\s)[가-힣]{1,18}(?:하는|되는|시키는|할|될|위한)(?=\s+[가-힣A-Za-z])/u;
const hostedOfficeIntro = /(?:(?:임시로|상시|현장에|오늘|어제|당일)\s+){0,2}(?:있는|(?:마련|설치|이전)(?:된|한|해\s*(?:둔|놓은))|옮긴|옮겨\s*(?:둔|놓은)|운영\s*중인|운영하는|자리한|위치한)/u.source;
const arrival = /(?:방문(?:\s*(?:제출|접수|수령|등록)(?:하|해|을\s*(?:요청|부탁)|(?=\s*(?:부탁|요청|바랍니다|$)))|(?:해|하여)\s*(?:주|와|제출|접수)|하(?:십시오|세요|시[기길]|시면|면\s*됩)|을?\s*(?:부탁|바랍니다|요청)|(?=\s*(?:해\s*주|일정\s*확정)))|찾아(?:오(?:세요|십시오|시기|시면)|와\s*(?:주세요|주십시오|주시기|주기)))/u.source;
const inPersonOfficeDelivery = new RegExp('(?<![가-힣])' + arrival, 'u');
const contestArtifact = /(?:(?:디자인|시안|도안|작품|사진|영상)(?:\s*(?:원본|파일|출력본))?|(?:출품|응모|참가)작|아이디어|시제품|제출물|원본)/u.source;
const submissionNoun = /(?:(?:참가|공모|응모|출품|사업|지원|신청)(?:용)?\s*)?/u.source +
  '(?:' + contestArtifact + '|서류|파일|자료|PDF|HWPX?|DOCX?|PPTX?|PNG|JPE?G|' + documentType.source + ')';
const submissionQuantity = /\s*(?:\d{1,3}|한|두|세|네|다섯|여섯)\s*(?:부|장|점|편|개)/u.source;
const countedSubmission = submissionNoun + '(?:' + submissionQuantity + ')?';
const submissionList = countedSubmission + '(?:(?:[와과]\\s*|\\s+(?:및|또는|그리고)\\s+|\\s*[,，]\\s*)' + countedSubmission + '){0,4}';
const submissionManner = /(?:(?:바로|먼저|직접|현장|별도로|신속히|반드시|곧바로)\s+){0,2}/u.source;
const submissionLead = submissionManner + '(?:' + submissionList + '[을를도은는]\\s+' + submissionManner + ')?';
const routeParticle = /(?:에서|으?로|을\s*통해)[은는도만]{0,2}\s+/u.source;
const mailChannel = /(?:이메일|메일|전자\s*우편|e-?mail)/iu.source;
const fileChannel = /(?:(?:공모(?:전)?|공식|주최\s*기관)\s+)?(?:온라인|누리집|홈페이지|접수\s*시스템)/u.source;
const channelBoundary = /(?<![\p{L}\p{N}])/u.source;
const politeRequest = /(?:주세요|주십시오|주시(?:기|길)\s*바랍니다|주시면\s*(?:됩니다|되겠습니다)|주셔야\s*합니다)/u.source;
const directSubmission = '(?:(?:해|하여)\\s*' + politeRequest + '|' +
  /하십시오|하세요|합니다|됩니다|하(?:시)?면\s*(?:됩니다|되겠습니다)|하(?:실|을)\s*수\s*있(?:습니다|어요)/u.source + ')';
const directSend = '(?:보내\\s*(?:' + politeRequest + '|' +
  /세요|십시오|드립니다|드리겠습니다|드려요/u.source + ')|보냅니다)';
const attachmentStep = /(?:첨부(?:해(?:서)?|하여|하고|한\s*(?:후|뒤))\s+)?/u.source;
const siblingClause = /(?:\s*[,，]\s*(?:(?:그리고|또한)\s+)?|\s+(?:그리고|또한)\s+)$/u.source;
const hardCopy = /(?:종이\s*(?:원본|시안|서류|작품)|출력(?:본|물)|인쇄(?:본|물)|현물|실물)/u;
const physicalSubmission = '(?:' + hardCopy.source + '|책자|모형)';
const pendingPhysicalSubmission = new RegExp(channelBoundary + '(?:(?:' + submissionList + ')[을를]|' +
  '(?:' + submissionNoun + ')' + submissionQuantity + '[을를은는도]?|' +
  physicalSubmission + '(?:' + submissionQuantity + ')?[을를은는도]?)' + siblingClause, 'iu');
const electronicQualifier =
  /(?<![\p{L}\p{N}])(?:디지털|전자|가상|온라인)(?:\s+(?:[23]D|[2-4이삼사]\s*차원|VR|AR|CAD|CG|전자|가상|파일|형식)){0,2}\s+$/iu;
const sendOrSubmit = attachmentStep + '(?:' + directSend + '|(?:발송|송부|전달|제출|접수)' + directSubmission + ')';
const remoteSubmission = new RegExp(channelBoundary + '(?:' + mailChannel + '|' + fileChannel + ')' +
  routeParticle + submissionLead + attachmentStep + '(?:접수|제출)' + useEnding, 'giu');
const remoteSend = new RegExp(channelBoundary + '(' + mailChannel + '|' + fileChannel + ')' +
  routeParticle + submissionLead + sendOrSubmit, 'giu');
const publicMailMethod = new RegExp('((?:^|\\s)' + submissionNoun + '[을를은는도]\\s+)(' + mailChannel +
  ')(?=으?로\\s+' + submissionLead + sendOrSubmit + '[.!]?\\s*$)', 'iu');
const publicMailMethodFirst = new RegExp(channelBoundary + mailChannel + '(?=으?로\\s+' + submissionManner +
  submissionNoun + '[을를]\\s+' + submissionManner + sendOrSubmit + '[.!]?\\s*$)', 'iu');
const digitalFile = /(?<![\p{L}\p{N}])(?:파일|전자\s*(?:문서|서류)|디지털\s*(?:작품|시안)|PDF|DOCX?|HWPX?|PPTX?|XLSX?|JPE?G|PNG|ZIP|SVG|MP4|MOV|WAV|MP3)[을를은는도]?(?=\s|$)/iu;
const digitalFileBefore = new RegExp(digitalFile.source + '\\s*' + submissionManner + '$', 'iu');
const publicSiteUnit = /(?:사무국|접수처|접수\s*창구|안내\s*데스크|민원실|행정실|운영\s*본부|센터)/u.source;
const institutionQualifier = /(?:(?:한국|대한|전국|세계|국제|지역|청년|시민|국립|공립|시립|구립|도립|사회|문화|예술|교육|공예|과학)\s+){0,3}/u.source;
const publicSiteOwner = '(?:' + institutionQualifier +
  /[가-힣A-Za-z0-9]{0,28}(?:재단|협회|진흥원|공사|공단|대학교|대학|시청|군청|구청)|(?:주최|주관)\s*(?:기관|측|처)/u.source + ')';
const officeRegion = /(?:(?:서울|부산|인천|대구|대전|광주|울산|세종|제주|동부|서부|남부|북부|중앙|지역|[가-힣]{1,12}(?:시|군|구))\s+)?/u.source;
const publicOfficeSite = '(?:' + publicSiteOwner + '\\s+' + officeRegion + '(?:' + publicSiteUnit +
  '|사무실|사무소)|(?:시민|문화(?:예술)?|청소년(?:지원)?|시립|구립|도립|공립|국립|군립)(?:회관|센터|미술관|박물관|도서관|공연장|전시장)(?:\\s+' + publicSiteUnit +
  ')?|[가-힣A-Za-z0-9]{0,24}(?:학교|대학(?:교)?)\\s+(?:강당|대강당|행정실|접수처))';
const officeCounter = new RegExp('^\\s*' + hostedOfficeIntro + '\\s+(?:' + publicSiteOwner + '\\s+' + officeRegion +
  ')?(?:' + publicSiteUnit + '|사무소)(?:으?로|에|에서)(?=\\s|$)', 'u');
const receptionRequest = submissionLead + '(?:' + arrival + '|(?:방문\\s*(?:(?:하여|해)\\s+)?)?(?:제출|접수|등록)' + useEnding + ')';
const publicReception = new RegExp(channelBoundary + publicOfficeSite + '(?:에서|으로|에|로)\\s+' + receptionRequest, 'gu');
const confirmedReceptionRequest = new RegExp('^\\s*' + receptionRequest, 'u');
const publicArtifactPost = new RegExp('(?:' + channelBoundary + submissionList + '[을를]\\s+)?(?:우편|택배|등기\\s*우편)(?:으?로)\\s+' +
  submissionLead + '(?:' + shipmentAction + '|(?:제출|접수)' + useEnding + ')', 'gu');
const spentDuration = /(?<![\p{L}\p{N}])보낸\s+(?:하루|시간|주말|저녁|오전|오후|계절|일상|나날|(?:(?:한|두|세|네|다섯|여섯|몇|\d{1,3})\s*(?:개월|시간|달|주|해|달간|일간|분)))/u.source;
const durationLead = /^\s*(?:(?:예전에|당시|한때|함께|혼자|직접|처음(?:으로)?|주로|온전히)\s+){0,2}/u.source;
const timeCompanions = /(?:(?:동료|친구|가족|팀원|부모|자녀|참가자)(?:들)?[와과]\s+(?:함께\s+)?)?/u.source;
const timeActivity = /(?:(?:일하|근무하|작업하|공부하|생활하|머물|지내|쉬)(?:며|면서)\s+)?/u.source;
const timeSpentAtPlace = new RegExp(durationLead + timeCompanions + timeActivity + spentDuration +
  /(?=[을를의](?=\s|$))/u.source, 'u');
const timeSpentWhileStaying = new RegExp(/^\s*(?:머물며|머물면서|머무르며|지내며|머물러)\s+/u.source +
  spentDuration + /(?=[을를의](?=\s|$))/u.source, 'u');
const officeLocative = /에서[은는도만]{0,2}$/u;
// 작품명의 '.”의'나 파일명 속 점은 문장 끝이 아니다.
const officeSentenceEnd = /[;。\n]|[.!?](?=$|[\s,，]|["'\p{Pe}\p{Pf}]+(?=$|[\s,，]))/u;
const officeQuotation =
  /“[^”\n]*”|‘[^’\n]*’|「[^」\n]*」|『[^』\n]*』|《[^》\n]*》|〈[^〉\n]*〉|【[^】\n]*】|(?<![\p{L}\p{N}])(?:"[^"\n]+"|'[^'\n]+')/gu;
const beforeOfficeAction = /(?:접수|제출|제작|디자인|설계|응모)(?:한|하신|하고)\s*(?:후|뒤|다음)(?:에)?\s*[,，]?\s*/u;
const dottedOfficeDate = /(?<!\d)(?:(20\d{2})\s*\.\s*)?(\d{1,2})\s*\.\s*(\d{1,2})(?:\s*\.)?(?=$|[\s(월화수목금토일~∼〜–—-]|까지|부터|에)/gu;
const consultationMode = /(?:(?:온라인으로|온라인|비대면으로|비대면|원격으로|원격|상시|화상으로)\s+)?/u.source;
// 명백한 회의명은 상담·일정과 같은 바깥 문법으로 판정한다. '지역사회의'처럼
// 기관 이름의 관형격으로도 읽히는 합성어에만 조사나 일정 서술어를 요구한다.
const shortAssociation = '[총학협사교국의대]';
// '정기계열사회의'는 '정기'부터 한 단어다. '일본사회의' 안에서 '본사'를 떼어내지는 않는다.
const meetingStart = /(?<![가-힣])(?:비?정기|수시|임시|일일|주간|월간|분기별?|반기별?|연간)?/.source;
const meetingModifier = meetingStart + '(?:확대|본사|지사|전사|노사|계열사|(?:자|모)?회사)';
// '협력사회의'는 '협력 사회의'로도 읽혀서 회의 중이라는 단서를 함께 본다.
const partnerInMeeting = '(?<=' + meetingStart + '협력사)회의(?=\\s+중\\s*[,，])';
const schedulePredicate = /(?:합니다|했습니다|하겠습니다|하세요|있습니다|갖습니다|가집니다)|(?:(?:할\s*)?예정|중)(?:입니다|이다|임|(?=\s*(?:$|[.!?;])))|(?:할\s*)?예정(?=\s*[,，])/.source;
// '중,'만으로는 '지역사회의 중, 고등학생'을 회의라고 할 수 없다.
// 앞말이 명백한 '계열사회의 중,'은 참석자가 학생이어도 같은 회의로 읽는다.
const compoundMeetingUse = '(?=[은는이가을를도만]|까지|부터|하|해|합|했|할|\\s*(?:$|[.!?;])|' +
  '\\s+(?:(?:직접|따로|비공개로)\\s+)?(?:(?:진행|시작)\\s*)?(?:' + schedulePredicate + ')(?=$|[^\\p{L}\\p{N}]))';
const meetingWord = '(?<!(?:위원|협의|이사|전시|발표|설명|공청|간담))' +
  '(?:(?<!' + shortAssociation + ')회의|(?<=' + meetingModifier + ')회의|' + partnerInMeeting + '|' +
  '(?<=[가-힣]' + shortAssociation + ')회의' + compoundMeetingUse + ')';
const consultationAsPurpose = new RegExp('^\\s*' + consultationMode +
  /(?:(?:방문객|고객|이용자|참가자|신청자|수강생|관람객)(?:들)?[을를와과]\s+)?/u.source + consultationMode +
  '(?:상담|면담|접견|미팅|[가-힣]{0,4}' + meetingWord + ')(?:하고|하며)(?=\\s)', 'u');
// '위 사무실로', '그 주소로', '그쪽으로'처럼 앞에서 말한 장소를 다시 가리키는 말이다.
const referenceDeterminer = /(?:같은|동일한|해당|이|그|위(?:의)?|상기|앞의|(?:(?:앞서|위에서)\s*)?(?:말한|언급한|안내한|적은))/u.source;
const officeReferenceName = '(?<![\\p{L}\\p{N}])(?:' + referenceDeterminer +
  /\s*(?:사무실|사무소|사무국|접수처|접수\s*창구|곳|장소|(?:우편\s*)?주소)|거기|(?:그|이|저)쪽|그리|이리|그\s+(?:내부|안(?:쪽|편)?)/u.source + ')';
const officeReference = officeReferenceName +
  /(?:\s*(?:(?:앞|옆|안|뒤)(?:쪽|편)?|인근)|(?:의)?\s*(?:우편\s*)?주소)?(?:에서|으로|에|로)[은는도만]{0,2}(?=\s|$|[,，])/u.source;
const locationRelation = /(?:내부|내측|내|(?:바로[ \t]*)?(?:안|앞|옆|뒤)(?:쪽|편)?|건물|구역)/u.source;
// 띄어쓰기는 각 낱말 앞에서 한 번만 읽는다. 연속된 공백 반복자를 겹치면 긴 공백에서 되짚기가 거듭제곱으로 는다.
const hostedPosition = '(?:[ \\t]*' + locationRelation + '){0,3}' +
  /(?:[ \t]*(?:지하[ \t]*)?\d{1,3}[ \t]*(?:층|동|호)){0,2}/u.source;
const hostedOfficeDetail = hostedPosition + /(?:[ \t]*(?:에서|으로|에|로|의))?/u.source +
  '(?:[ \\t]*' + hostedOfficeIntro + ')?[ \\t]*$';
const hostedOfficePrefix = new RegExp('^' + hostedOfficeDetail, 'u');
const hostedOfficeReference = new RegExp('(' + officeReferenceName + ')' + hostedOfficeDetail, 'u');
const exhibitionPlace = /(?:전시장|갤러리|광장|박람회장|공연장|강당|미술관|박물관)/u.source;
const exhibitionQualifier = /(?:기획|특별|상설|야외|제?\d{1,2}(?:관|층))\s+/u.source;
const relativePlaceWord = '(?:' + locationRelation + '|인근)(?:의)?\\s';
const exhibitionOwner = '(?:' + officeRegion + '(?!' + hostedOfficeIntro + '\\s|' +
  relativePlaceWord + ')[가-힣A-Za-z0-9]{2,24}\\s+)';
const exhibitionSite = exhibitionOwner + '?' + '(?:' + exhibitionQualifier + ')?' + exhibitionPlace +
  /에서[은는도만]{0,2}\s+/u.source + '(?=' + submissionLead + '(?:전시|공개|발표|상영|공연|시상|개최|진행|열리|접수|수령))';
const mentionParticle = /(?:에서|으로|에|로)[은는도만]{0,2}(?=\s|$|[,，])/u.source;
const declaredLocation = /(?:입니다(?:만)?|이며|이고|이지만)(?=$|[\s.!?;,，])/u.source;
const officeBuildingName = /(?:사무실|사무소|사무국)/u;
const receptionName = /접수처|접수\s*창구/u;
const officeMentions = new RegExp('(?<private>' + privateOffice.source + ')|(?<reference>' + officeReference +
  ')|' + channelBoundary + '(?:(?<institution>(?:' + publicOfficeSite + ')(?:' + mentionParticle + '|' + declaredLocation + ')' +
  ')|(?<exhibition>' + exhibitionSite + ')|(?<unnamedReception>(?:' + receptionName.source + ')' + mentionParticle + '))', 'gu');
const hostedReceptionDeclaration = new RegExp('^' + hostedPosition + '(?:[ \\t]*(?:에(?:서)?|의))?[ \\t]*' +
  '(?:' + receptionName.source + ')[은는이가]\\s+(?:새로\\s+|이미\\s+)?(?:마련|설치|운영|이전)' + useEnding, 'u');
const receptionTime = /(?:(?:현재|지금(?:부터)?|이제(?:부터)?|오늘(?:부터)?|당분간|우선|임시로|최종적으로)\s+){0,2}/u.source;
const receptionContext = new RegExp(channelBoundary + '(?:접수|제출)(?:\\s*(?:처|장소))?[은는이가]\\s+' + receptionTime + '$', 'u');
const publicReceptionDeclaration = new RegExp(channelBoundary + '(?:접수|제출)(?:\\s*(?:처|장소))?[은는이가]\\s+' + receptionTime +
  '(?:' + publicOfficeSite + ')(?:' + declaredLocation + ')', 'gu');
const receptionSubject = /(?:접수|제출)(?:\s*(?:처|장소))?(?:[은는이가]\s*)?/u.source;
const tentativeSubject = /(?:(?:새(?:로운)?|변경된)\s+)?/u.source + receptionSubject;
const receptionUnderReview = new RegExp(
  '(?:' + /(?:검토|논의|협의)\s*(?:중인|하고\s*있는)\s+/u.source + tentativeSubject +
  '|' + /(?:접수|제출)(?:\s*(?:처|장소))?\s*후보(?:지)?\s*(?:[은는이가:]?\s*)/u.source + ')' + receptionTime + '$', 'u');
const receptionUnsettled = new RegExp(/^\s*(?:[,，]\s*)?(?:(?:다만|아직도|하지만|그러나|단)\s+)?/u.source +
  '(?:' + tentativeSubject + ')?' + /(?:(?:아직|현재|최종적으로|정식으로|공식적으로|여전히)\s+){0,2}/u.source +
  /(?:(?:확정되지|정해지지|결정되지|확정하지|결정하지)\s*않|미확정|(?:검토|논의|협의)\s*중|확정될\s*(?:경우|때))/u.source, 'u');
const receptionAction = new RegExp('^\\s*' + submissionLead + '(?:(?:접수|제출|등록)' + useEnding +
  '|(?<receives>받(?:습니다|았습니다|겠습니다|고\\s*있습니다|을\\s*(?:예정|계획)(?:입니다|이며|이고))))', 'u');
const participantSubject =
  /(?<![\p{L}\p{N}])(?:여러분|(?:참가|참여|응모|신청|출품|선정|수상|방문|이용)\s*(?:자|팀|단체|업체)(?:들)?|(?:각|모든|전체)\s*(?:팀|단체|업체)(?:들)?|개인)[은는이가]{1,2}(?=\s|$|[,，])/u;
const materialCreator = /^\s*(?:(?:직접|미리|먼저|공모전에)\s+){0,2}(?:(?:제작|작성|준비|완성|제출|기획|설계)한|만든|쓰거나\s*제출한|그린|찍은|가져온)\s+$/u;
const formMaterial = /(?:(?:참가|공모|지원|신청|접수)\s*)?(?:신청서|양식|서식)/u.source;
const distributedMaterial = new RegExp(channelBoundary +
  '(?:(?:빈|공란인|미작성|작성\\s*전(?:의)?|배부용|배포용|(?:배부|배포|제공)(?:하는|되는|한|된))\\s+' +
  formMaterial + '|' + /(?:안내|배포|배부|참고|예시|견본)(?:용)?\s*(?:자료|문서|파일|서류|서식|양식|책자|PDF)/iu.source + ')', 'iu');
const receivedEntry = new RegExp(channelBoundary + '(?:' + contestArtifact +
  '|(?:(?:참가|지원)\\s*)?신청서|(?:응모|출품|제출|지원|참가)\\s*(?:서류|자료|문서|파일))(?:' +
  submissionQuantity + ')?[을를은는이가](?=\\s|$)', 'u');
const submissionTopic = new RegExp(channelBoundary + submissionList + '[은는을를]\\s*' + receptionTime + '$', 'iu');
const precedingReceptionClause = /(?:[가-힣]{1,18}(?:했|됐|었|왔|났)고|[가-힣]{1,18}(?:하며|으며|는데|지만))\s*[,，]\s*/u;
const designatedIntakeAgent = /(?:접수|제출)\s*(?:업무|권한|담당)[을를]?\s*(?:위탁받은|맡은|대행하는|위임받은)\s*$/u;
const receptionLocation = new RegExp('^' + hostedPosition + '[ \\t]*(?:(?:에서|에)[은는도만]{0,2}(?=\\s|$)|' + declaredLocation + ')', 'u');
const receptionRole = /(?:접수|제출)(?:\s*(?:처|창구|장소))?[은는이가을를]\s*/u.source;
const receptionDestination = '^' + hostedPosition + /[ \t]*(?:으로|로)[은는도만]{0,2}\s+/u.source;
const relocation =
  /(?:(?:옮(?:겼|겨졌)(?:습니다(?:만)?|으며|고|으니|다)|옮깁니다(?:만)?|(?:변경|이전)(?:(?:했|됐|하였|되었)(?:습니다(?:만)?|으며|고|으니|다)|(?:합|됩)니다(?:만)?))|(?<relocationLink>(?:변경|이전)(?:되어|돼)(?:서)?|옮겨(?:져서?|서)?))(?=$|[\s,，.!?;])/u.source;
const relocationCondition = /^\s*(?:[,，]\s*)?(?:(?:새(?:로운)?\s+)?(?:접수(?:처|장소)?|제출(?:처|장소)?|주소|위치|장소)[은는이가]\s+)?(?:(?:다시|새로|공식(?:적으로)?|최종(?:적으로)?)\s+)?(?:(?:바뀔|바뀐|변경될|변경된|이전될|이전된|확정될|확정된|옮길|옮긴)\s+(?:경우|때)(?:에(?:는|만|도)?|만|라면)?|(?:바뀌|옮기|(?:변경|이전|확정)(?:하|되))면)(?=$|[\s,，.!?;])/u;
const relocationRequest = /^\s*(?:달라(?:는|고)|달랍니다|줘(?:요|야)?|주(?:세|십|시|실|기를|도록))/u;
const receptionBeforeMove = new RegExp(channelBoundary + receptionRole + receptionTime + '$', 'u');
const receptionMoveToOffice = new RegExp(receptionDestination + '(?<explicitReception>' + receptionRole + ')?' + relocation, 'u');
const independentNoticeActivity = /(?:디자인|설계|제작|제안|공모)(?:하며|하고|하는데|이며|이고)\s*[,，]?\s*(?:수상자|선정자|참가자|응모자|출품자|신청자|심사위원)(?:들)?[은는이가](?=\s|$)/u;
const sameOffice = /(?:같은|해당|이|그|(?:앞서\s*)?말한)\s*(?:사무실|사무소)(?:에서|으로|에|로)(?=\s|$)/u;
const officeConversation = new RegExp('(?:(?<![가-힣])(?:상담|면담|접견|미팅|인터뷰)|' + meetingWord + ')' +
  /(?:[은는이가을를도만]|까지)?\s*(?:(?:직접|개별적으로)\s+)?(?:(?:(?:진행|시작)\s*)?(?:합니다|했습니다|하겠습니다|하세요|해\s*주|할\s*예정|하(?:고|며|기로|려고))|받(?:습니다|았습니다|겠습니다|아\s*주)|갖(?:습니다|겠습니다)|가집니다|마칩니다|(?:예정|계획)(?=$|[^가-힣]|[이입])|있(?:습|으|어|고))/.source, 'u');
const officeConversations = new RegExp(officeConversation.source, 'gu');
// 발급 기관과 발급 문서가 붙어 있는 경우만 수식어를 덜어낸다. 다른 사람·장소·호수는 검사본에 남긴다.
const officeHead = officeType.source + '(?:에서|의)?\\s+';
const issuing = /(?:(?:직접|각각|사전에|(?:공식|전자|개별)적으로|(?:서면|온라인|전자\s*문서|직권)(?:으?로))\s+)*(?:발급|발행|교부|작성|추천|날인)(?:한|하는|받은)?\s+/u;
const officeQualifier = /(?:(?:관할|소속|담당|해당|소관)\s*)?(?:(?:행정|운영|사업|문화|교육|연구|청소년|지원|고객\s*경험|인사|학생|학사|국제|교류|협력|총무|기획|홍보|재무|회계|예산|세무)\s*)*/u;
// 붙여 쓴 기관명은 한 덩어리로, 독립된 수식어는 확인된 소속·업무명으로만 읽는다.
const issuerAndDocument = new RegExp('^' + officeQualifier.source + '[가-힣A-Za-z0-9]*' +
  officeHead + '(?:' + issuing.source + ')?(' +
  contestTitle.source + '|[가-힣A-Za-z]{2,})(?=$|[^가-힣A-Za-z])', 'u');
const formDelimiters = { '(': ')', '[': ']', '【': '】', '「': '」', '〈': '〉', '《': '》' };

function isFormDocument(name) {
  const noun = name.replace(/[:=]$/u, '').trimEnd().split(/\s+/u).at(-1);
  return documentNoun.test(noun) || technicalDocument.test(noun) || rightsDocument.test(name) || contestDocument.test(name);
}

function formItemKind(label) {
  if (shippingTarget.test(label) || addressContext.test(label) || privateOffice.test(label)) return 'destination';
  const item = label.trim().replace(issuerAndDocument, (full, noun) => isFormDocument(noun) ? noun : full)
    .replace(extensionDot, '$1');
  if (officeLocation.test(item)) return 'destination';
  const submission = publicSubmissionKind(item);
  if (submission) return submission;
  const name = item.replace(/\s*(?:각\s*)?\d{1,3}\s*(?:부|매|장)$/u, '').trimEnd();
  if (name === '우편') return 'method';
  if (/(?:^|\s)(?:별지|별표|붙임|서식|양식)\s*[:=]?$/u.test(name)) return 'marker';
  if (isFormDocument(name)) return 'document';
  if (!/^[가-힣]{2,15}$/u.test(name)) return 'unknown';
  // 수량이 붙은 미등록 자료는 다음 서류와 독립적이다. 단독 고유명은 배송 호수의 수령인일 수 있다.
  return name === item ? 'unidentified' : 'counted';
}

function stripDocumentReferences(text, key) {
  const inspected = text.replace(documentNumber, ' ').replace(deliveryMethod, ' 우편 ');
  if (!inspected.includes('서식') && !inspected.includes('양식')) return inspected;
  const bodyField = ['deliverables', 'summary', 'eligibility'].includes(key);
  let previous = 'start';
  // 쉼표가 새로운 서류라는 보장은 없다. 앞 항목이 불명확하면 뒤의 독립 서식 번호도 검사에 남긴다.
  return inspected.split(/([,;，；])/u).map((clause, index) => {
    if (index % 2) return clause;
    let kind = formItemKind(clause);
    const result = clause.replace(formNumber, (reference, offset) => {
      const before = clause.slice(0, offset).trimEnd(), after = clause.slice(offset + reference.length);
      const close = formDelimiters[before.at(-1)];
      if (previous === 'destination' || previous === 'unidentified' || !formParticle.test(after) ||
          (close && !after.trimStart().startsWith(close))) return reference;
      const head = (close ? before.slice(0, -1) : before).trimEnd();
      const anchor = head ? formItemKind(head) : previous;
      const tail = (close ? after.trimStart().slice(close.length) : after).trimStart();
      const bare = !head && (anchor === 'start' || (bodyField && anchor === 'method'));
      const named = bodyField && anchor === 'document' && (formAction.test(tail.replace(formParticle, '').trimStart()) ||
        formQuantity.test(tail) || !tail || (close && /^(?:[.]|(?:및|또는)\s+)/u.test(tail)));
      if (previous === 'counted' && !(head && named)) return reference;
      if (!bare && anchor !== 'marker' && !named) return reference;
      if (kind !== 'destination') kind = 'document';
      return ' ';
    });
    if (previous !== 'destination' && previous !== 'unidentified') previous = kind;
    return result;
  }).join('');
}
const residence = /오피스텔|빌라|아파트|맨션/u;
const housingPlan = /^(?:아파트|빌라|오피스텔|맨션)\s+(?:단지\s+)?(?:개선|활용|정비|설계|안전)\s*(?:을\s*위한\s+)?(?:기획서|계획서|제안서)(?:\s*\d{1,3}\s*부)?$/u;
const participationMode = /^(?:(?:온|오프)라인|비?대면|서면|화상)으로$/u;
const selectionStage = /^\s*(?:(?:서류|필기|실기|구술|실무|최종|종합)\s*)?(?:예선|본선|발표|면접|전형|시험|심사|평가)/u;
const topicModifier = /^(?:공공|민간|공동|전통|임대|지역|전국|대상|관련|위한|및|또는)$/u;
const buildingAddress = /(?:오피스텔|기숙사|빌라|아파트|주택|건물|빌딩|맨션|상가|회관|센터)[\s\p{P}]*(?:(?:지하\s*)?\d+\s*(?:층|동)[\s\p{P}]*)?(?:제\s*)?\d{1,5}\s*(?:호(?!선)|층|동)/u;
const housingSupply = /(?:^|[.,;]\s*)((?:[가-힣]+\s+)*)(?:공공|민간|임대|분양|공동|행복){0,2}주택\s+\d{1,5}\s*호(?=\s*(?:를|규모로)?\s*공급(?=$|[^가-힣]|[을은이과도]|하|한|합))/gu;
const publicHallFloor = /(?<![가-힣A-Za-z0-9])(?:시민|문화(?:예술)?|청소년(?:지원)?)(?:회관|센터)\s+(?:지하\s*)?\d{1,2}\s*층(?:\s+(?:(?:대|소)?강당|공연장|전시장))?에서/gu;
const eventLabel = /(?:(?:제?\d+회|공모전|대회|공모|행사|사업)\s+)*/u.source;
const eventKind = /시상식|설명회|발표회|공청회|간담회|전시회/u;
const publicEvent = '(?:' + eventLabel + '(?:' + eventKind.source + '))';
const eventAction = /(?:엽니다|열립니다|열리[는며고게]|열린|열릴|(?:개최|진행)(?!(?:하|되)지)(?:[하되합됩했됐][가-힣]+|[한된할될]|\s*(?:예정|계획)(?:입니다)?))/u;
const scheduledEvent = /(?:예정|계획|(?:개최|진행)[할될])$/u;
const withdrawnSchedule = /^(?:\s*(?:예정|계획))?(?:[은는이가도])?\s*(?:없|취소|무산)/u;
const cancellationCause = /(?:(?:[가-힣0-9]{1,16}\s+){0,2}[가-힣0-9]{1,16}(?:으로|로|상|의\s*영향으로|(?:\s*때문|\s*탓)에)(?:\s*인해)?\s+)/u.source;
const cancellationAdverb = /(?:(?:결국|끝내|마침내|부득이|갑자기|돌연|(?:(?:아무런|별다른|별도의)\s+)?(?:사전\s*)?(?:예고|공지|안내|고지|통보|연락)\s*(?:도\s*)?없이|[가-힣]{1,12}(?:적으로|하게|되게|게도|히))\s+){0,2}/u.source;
const subordinateCause = /[가-힣0-9]{1,16}[이가]\s+(?:[가-힣]{1,16}\s+){0,2}[가-힣]{0,14}(?:아서|어서|여서|와서|해서|져서)\s+/u.source;
const cancellationReview = /(?:(?:취소|무산)\s*(?:여부|가능성)[을를]?\s*(?:검토|논의|확인)(?:(?:한|하고|하던)\s*(?:끝에|결과|후|뒤에?)|(?:했|하였)(?:지만|으나|으며|고|는데)|하(?:여|고)|해(?:서)?)\s*)?/u.source;
const cancellationQualified = /(?:[은는이가도])?\s*(?:없|아[니닌닙])|(?:하지|되지)[은는도만]{0,2}\s*않|(?:하진|되진)\s*않|(?:되|하)면|(?:될|할|되는|하는|됐을|되었을)\s*(?:경우|때|시(?=[\s,，]|$)|수|가능)|\s*(?:여부|가능성|요청|신청|제안|안건|(?:대상|계획|예정)(?:[은는이가도])?\s*(?:아[니닌닙]|않|없))/u.source;
// 확정을 알리는 서술어의 종결형과 연결형을 같은 기준으로 읽는다.
const confirmedEnding =
  /(?:(?:합|됩|드립|받습)니다(?:만)?|(?:했|하였|됐|되었|드렸|받았)(?:습니다(?:만)?|다|으며|고|으니|기에|는데|지만|으나)|드리(?:며|고|오니)|(?:되어|돼|받아)(?:서)?|[함됨])(?=$|[\s,，.!?;])/u.source;
const confirmationAdverb = /(?:(?:최종|공식(?:적으로)?)\s+)?/u.source;
const confirmedNotice = '(?:알립니다|알려\\s*드(?:립니다|리며|리고|렸습니다)|(?:안내|공지|발표|통보|전달|확인)' + confirmedEnding + ')';
const noticeAuthority = '(?:(?:(?:주최|주관)\\s*(?:측|기관)|운영\\s*(?:진|위원회)|담당\\s*(?:팀|부서)|' +
  publicSiteOwner + ')(?:[은는이가]|에서[은는도만]{0,2})\\s+)?';
const announcedApproval = '\\s+' + noticeAuthority + confirmationAdverb + confirmedNotice;
const cancellationApproved =
  /\s*(?:요청|신청|제안|안건)[은는이가을를]?\s*(?:최종\s*)?(?:승인|수락|가결|채택)/u.source +
  '(?:(?:되었|됐|했|하였)(?:습니다|으며|고|으므로|으니|는데|기에|기\\s*때문에|다|음(?=\\s*(?:[.!?;]|$))|음[을이은](?=' +
  announcedApproval + '))|(?:되어|돼)(?:서)?|합니다)(?=$|[\\s,，.!?;])';
const confirmedOutcome = /(?:로|임[이을은])\s*/u.source + confirmationAdverb + '(?:확인|판정|분류)' + confirmedEnding;
const approvalCondition =
  /\s*[,，]?\s*(?:(?:최종|실제로|개최|진행)\s+)*(?:취소|무산)/u.source +
  '(?:(?:될|된|되는|할|한|하는)\\s*(?:(?:경우|때)(?!' + confirmedOutcome +
  ')|시(?=[\\s,，]|$)|수)|(?:되|하)면|(?:가|이)\\s*확정되면)';
const cancellationOutcome = '(?:취소|무산)(?:' + cancellationApproved + '(?!' + approvalCondition +
  ')|(?!' + cancellationQualified + '))';
const cancelEvent = '(?:[은는이가을를])?\\s*' + cancellationAdverb + '(?:' + cancellationCause +
  '|' + subordinateCause + ')?' + cancellationReview + cancellationAdverb +
  '(?:(?:개최|진행)\\s*)?' + cancellationOutcome;
const referencedCancellation = new RegExp('(?:해당|같은|앞서\\s*안내한)\\s*(' + eventKind.source + ')' + cancelEvent, 'gu');
const contrastEnding = /(?:(?:습)?니다만|으나|지만|는데|으되|다가)$/u;
const contrastStart = /^\s*(?:(?:예정|계획)\s*)?(?:했|하였|됐|되었|이었|였|이)?(?:(?:습)?니다만|으나|지만|는데|으되|다가)\s*/u;
const joinedEventClause = /((?:(?:습)?니다만|으나|지만|는데|으되|다가))\s*[,，]\s*/gu;
const joinedCancellationClause = new RegExp('((?:(?:검토|논의|확인)(?:해(?:서)?|하여|하고|한\\s*(?:뒤|후|끝에))|(?:탓|때문)에))\\s*[,，]\\s*(?=' +
  cancellationAdverb + '(?:취소|무산))', 'gu');
const nextCancellation = new RegExp('^\\s*(?:(' + eventKind.source + '))?' + cancelEvent, 'u');
const programTopicEnding = /[은는이가만도][은는만도]?(?=\s|$)/u.source;
const separateEventTopic = new RegExp(/(?:(?:다음|별도|부대|후속|추가|연계)\s*(?:[가-힣]{1,12}\s+){0,2}(?:행사|공연|전시|프로그램|순서|일정|부스|세션)|\d+\s*부(?:\s*(?:행사|공연|전시|프로그램|순서|일정|부스|세션))?)/u.source +
  programTopicEnding, 'u');
// '이날 행사', '당일 일정'은 기존 행사를 가리킨다. 다른 활동이 명시된 경우만 분리한다.
const programActivity = /(?:공연|전시|촬영|낭독|발표|상영|시연|체험|교육|교류|워크숍|멘토링|코칭|연수|자문|상담|토론|관람|네트워킹|특강|축사|오프닝|폐회|간담|부스|세션)/u.source;
const namedCancellationTopic = new RegExp('(' + programActivity + ')(?:\\s+(?:행사|프로그램|일정|순서))?' + programTopicEnding, 'u');
const causalPredicate = new RegExp(/(?:[기던는]\s*(?:때문|탓)에|[가-힣]{1,14}(?:아서|어서|여서|와서|해서|져서))\s+/u.source +
  cancellationAdverb + cancellationOutcome + '$', 'u');
const causalSubject = /(?:^|\s)[가-힣0-9]{1,20}[이가](?=\s)/u;
const eventClaim = /(?:다|이)라는$|다는$/u;
const claimDenial = /(?:사실|공식\s*(?:공지|안내)|확정)(?:[은는이가]|과)?\s*(?:아[니닌닙]|다르(?!지[는도만]?\s*않)|않|없)/u;
const nextReportedClause = /[가-힣]{1,20}(?:으며|하며|[했됐였났왔졌었았]고|으나|지만|는데)(?=\s|$)/u;
const continuedClaimDenial = new RegExp('^\\s*(?:(?:그러나|하지만|다만)\\s+)?' +
  /(?:(?:이|그|해당|위)\s*(?:말|안내|공지|내용|주장|소문)[은는이가]\s+|(?:이는|그것은)\s+)?(?:(?:실제로는|실제로|정확히는|사실은)\s+|(?:(?:사실|추가|공식|최종|현장|독립)\s*)?(?:확인|검증|점검|조회|문의|조사)(?:한)?\s*(?:결과|해\s*보니)\s+){0,2}/u.source +
  claimDenial.source, 'u');
const eventRoleName = /(?:(?:(?:사전에|미리|당일|현장에서|온라인으로|정식으로|(?:행사|공모|접수|시상식)(?:\s*(?:시작|종료|개최|접수|마감))?\s*직?\s*(?:전|후)에?)\s+)?(?:등록|신청|접수|참석|참여|선정|승인|합격|수상)(?:한|된)\s+)?(?:(?:모든|전체|전국)\s+)?(?:참가자|참여자|응모자|신청자|수상자|작가|연사|관객|창작자|감독|배우|심사위원)(?:들)?/.source;
const eventGroup = eventRoleName + '(?:\\s*(?:와|과|및|또는|·)\\s*' + eventRoleName + ')*';
const publicMeetingProgram = eventGroup + '(?:와의|과의|의)?\\s+만남(?:의\\s+시간)?';
const eventSubject = publicEvent + '(?:(?:와|과|\\s+및|\\s*·)\\s*' + publicMeetingProgram + ')?(?:은|는|이|가|을|를)?\\s*';
const eventDescription = /(?:(?:개최|진행)(?:되는|된|될|하는|한|할)|열리는|열린|열릴)/u;
const eventAfterVenue = new RegExp(eventSubject + eventAction.source + '|' +
  eventDescription.source + '\\s+' + publicEvent, 'u');
const subjectBeforeVenue = new RegExp(eventSubject + '$', 'u');
const venueDescription = new RegExp(eventDescription.source + '\\s+$', 'u');
// 공개 행사 전 순서는 목적어와 동작을 한 쌍으로 확인한다. 알 수 없는 수식 이름이나 만남은 검사본에 남긴다.
const programStep = /(?<![가-힣])(?:(?:(?:선정|우수|최종)\s+)?(?:수상작|참가작|출품작|선정작|작품|결과|안건|성과)(?:을|를)\s+(?:발표|공개|전시|상영|소개|심사)하|(?:개회사|폐회사|축사|인사말)(?:을|를)\s+하|(?:공개|행사|공모전|공모|안내)\s*(?:자료|책자|안내문|일정표)(?:을|를)\s+(?:배부|배포|제공|공유|소개)하)(?:고|며|면서)(?=\s|$)/gu;
const eventGuests = '(?:(?:모든|전체|전국)\\s+)?' + eventLabel +
  /(?:(?:시상식|설명회)\s+)?(?:(?:참가|참여|응모|신청|수상)(?:자|팀)|내빈)(?:들)?(?:\s*여러분)?/.source;
const guestList = eventGuests + '(?:\\s*(?:와|과|및|또는)\\s*' + eventGuests + ')*';
const invitation = /(?:모시[고며겠는길][가-힣]*|모[신셔십셨실][가-힣]*|초(?:청|대)(?:하|해|한|할|합)[가-힣]*)/u;
const invitationModifier = /(?:(?:모두|전원|각각|먼저|함께|정중히|차례로|이어서)\s+)*/u.source;
const publicGuestActivity = new RegExp('(?<![가-힣])' + guestList + '(?:[을를]\\s+' + invitationModifier + invitation.source +
  '|[와과]\\s+만(?:나(?:서|고|며|면서)?|난\\s+(?:후|뒤)(?:에)?|납니다))(?=\\s|$)', 'gu');
const publicProgram = new RegExp(programStep.source + '|' + publicGuestActivity.source, 'gu');
const particleTail = /(?:[은는도만]|이라도|라도){0,3}/u.source;
const contactParticle = '(?:[은는이가을를도만에와과]|부터|까지|으?로)' + particleTail;
const meetingDocument = /(?:일정|안내(?:용)?|시간)\s*(?:표|서|문서?|자료|책자|목록)|규정|절차|예약표/u.source;
const meetingVerb = new RegExp('(?<![가-힣])(?:만(?:나|난|날|났|납)[가-힣]*|(?:찾아\\s*)?(?:뵙|뵈|봬|뵐|뵌)[가-힣]*|(?:면담|접견|개별\\s*상담)' +
  '(?:하[가-힣]*|합[가-힣]*|한|할|' + contactParticle + '|(?!\\s+(?:' + meetingDocument + '))))(?=$|[^가-힣])', 'u');
const meetingNoun = /(?<![가-힣])만남(?=$|[^가-힣]|[은는이가을를의도만에과와]|으로|부터|까지)/gu;
const publicMeetingTarget = new RegExp('(?:^|\\s)' + eventGroup + '(?:와의|과의|의|와|과)?\\s*$', 'u');
const invitationAfterVenue = new RegExp('^\\s*' + invitationModifier + invitation.source + '(?=\\s|$)', 'u');
const guestBeforeVenue = new RegExp('^\\s*' + guestList + '[을를]\\s*$', 'u');
const invitationObject = new RegExp('(?:을|를|에게|께)\\s+(?:[가-힣]+\\s+){0,2}' + invitation.source, 'u');
const otherActivity = /(?:[을를와과랑]\s+(?:[가-힣]+\s+){0,3}[가-힣]+(?:고|며|면서|다가|지만)(?=\s|$)|(?:이동|경유|옮겨|옮긴|들러|들른)(?=[가-힣\s]|$))/u;
const differentVenue = /(?:온라인|비대면|화상)(?:으로|에서)|(?:다른|별도)\s*장소|[가-힣A-Za-z0-9]+에서(?=\s|$)|(?:^|\s)(?:실외|야외)\s*$/u;
const outsideDestination = /(?:^|\s)(?:실외|야외)(?:으?로|(?:[가-힣A-Za-z0-9]{1,12}?)?(?:\s+[가-힣A-Za-z0-9]{1,16}?){0,3}?으?로)(?=\s|$)/gu;
const motionTime = /(?:지\s+|(?:직후|직전|이후|이전|뒤|후|다음(?:날)?|날|때|무렵|예정)(?:에(?:는)?|엔|부터|까지)?(?=\s|$))/u.source;
const exhibitSubject = new RegExp('^\\s*([가-힣]{1,24})\\s+(?!(?:그\\s*)?' + motionTime +
  ')[^,.;!?]{1,60}?[을를]\\s*(?:주제|소재)로\\s*(?:한|하는|삼(?:아|은|는|을))(?=\\s|$)', 'u');
const exhibitStructure = /^\s*(?:(?:개조|조성|복원|전환|설치|활용)(?:한|하는)|꾸민|만든|바꾼)\s+(?:(?:건물|상가|주택|공원|공간)의\s+)?(?:옥상|광장|마당|건물|무대|공간|풍경)[을를]\s*(?:담은|찍은|표현한|그린)\s+(?:사진|영상|작품|그림)(?=\s|$)/u;
const exhibitReuse = /^\s*(?:재활용|재사용|재이용|업사이클링|복구|복원)(?:한|하는)\s+(?:사례|과정|기록|모형|성과|작품|사진)(?=\s|$)/u;
const photoMedium = /(?:촬영|녹화|스케치|기록)(?:으?로)$/u;
const photoDevelopment = /^\s*(?:나온|찍힌|만든)\s+(?:그\s+)?(?:뒤|후|날|당일|다음\s*날)(?:에)?\s+(?:인화|현상|편집|보정)한\s+(?:사진|영상|작품)(?=\s|$)/u;
const outdoorsPlace = /(?:야외|실외|무대|광장|공원|정원|마당|잔디밭|잔디|운동장|경기장|행사장|전시장|공연장|야영장|체육관|주차장|장소|입구|출구|카페|테라스|별관|로비|마루|데크)(?:으?로)$/u;
const movementToVenue = new RegExp('^\\s*(?:(?:바로|함께|직접|모두|잠시|먼저|이어서)\\s+)*(?:' +
  '나(?:와|가|(?:온|간)\\s+(?:그\\s*)?' + motionTime + ')|' +
  /(?:이동|경유|향(?:해|하여|하는|한|하[겠였]|한다|합니다)|집결|모여|옮겨)|(?:행사\s*)?(?:장소|무대|행사장|공간)[을를]?\s*(?:바꿔|바꾸어|옮겨|이전|변경)|가(?:서|서부터|고|면)|와서|들러/u.source + ')', 'u');
const eventTime = /(?:^|(?<=\s))(?:(?:오전|오후|저녁|새벽)\s*)?(?:(?:[01]?\d|2[0-3])(?:\s*시(?:\s*[0-5]?\d\s*분)?|:[0-5]\d)|정오|자정)(?:에서\s*(?=\d)|(?:부터|까지|에|경)?(?=\s|$))/gu;
const recurringEventTime = /(?:^|(?<=\s))(?:해마다|정기적으로|매\s*(?:해|년|월|주|일))(?=\s|$)/gu;
const programLink = /^(?:\s|먼저|이어서?|당일|(?:(?:그\s*)?(?:이후|뒤|후|다음)(?:(?:에|으로|부터|까지)(?:는|도)?|엔)?)(?=\s|$)|함께|같이|잠시|부터|별도로|공식적으로|부대\s*(?:행사|프로그램)(?:으로|로))*$/u;
const publicMeetingModifiers = /(?:^|(?<=\s))(?:(?:(?:행사\s*)?(?:시작|마무리|처음|마지막|끝|우선))(?:으?로)|(?:첫|다음|마지막|(?:첫|(?:열|스물|서른|마흔|쉰|예순|일흔|여든|아흔)?(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉)|열|스무|서른|마흔|\d{1,2})\s*번째)\s*순서(?:로|에(?:는)?)|(?:오전|오후|아침|저녁|새벽)(?:에(?:는|도)?|엔|부터|까지)?|특별히|[가-힣]{2,12}(?:적으로|하게))(?=\s|$)/gu;

function stripNoticeSchedule(text) {
  return stripCalendarDates(text).replace(eventTime, ' ');
}

function stripLeadingProgram(text) {
  // 이름이 붙어 있는지 보려면 그 사람을 가리키는 구간까지 확인해야 한다.
  let end = 0;
  for (const step of text.matchAll(publicProgram)) {
    if (!programLink.test(text.slice(end, step.index))) break;
    end = step.index + step[0].length;
  }
  return text.slice(end);
}

function hasPrivateMeeting(text) {
  if (meetingVerb.test(text) || invitationObject.test(text)) return true;
  for (const match of text.matchAll(meetingNoun)) {
    const before = text.slice(0, match.index);
    const target = publicMeetingTarget.exec(before);
    if (!target || !programLink.test(before.slice(0, target.index).replace(publicMeetingModifiers, ' '))) return true;
  }
  return false;
}

// 공개 행사장으로 인정한 자리 앞뒤의 상담·미팅·인터뷰·회의·대기와 물건 전달은 특정인을 만나는 일정이다.
// '상담 예정입니다', '인터뷰가 있습니다'처럼 명사로 맺은 일정과 '뵙다·드리다' 같은 높임말도 같은 일정이다.
// '현장상담·개별미팅·기획회의'처럼 붙여 쓴 명사도 같은 일정이다. '대기'는 앞말에 붙은 다른 낱말을, '회의'는 '위원회의'의 관형격을 피한다.
const errandNounWord = '(?:상담|면담|접견|미팅|인터뷰|' + meetingWord + '|(?<![가-힣])대기)';
// 명사 뒤에 동작이 없어도 '김민준 씨와 상담.'처럼 절이 끝나거나 문장부호·숫자가 오면 일정으로 맺은 것이다.
// 띄어 쓴 다음 낱말이 한글이면 '상담 안내'처럼 다른 명사를 꾸미므로 일정으로 보지 않는다.
const errandNoun = errandNounWord + '(?:(?:[은는이가을를도만]|까지|부터)' + particleTail + ')?\\s*' +
  '(?:(?:직접|개별적으로|따로|별도로|비공개로)\\s+)?(?:(?:진행|시작)\\s*)?' +
  '(?:하|해|합|했|한|할|되|됩|됐|된|될|받|갖|가지|가집|가진|가질|가졌|마치|마칩|마친|마칠|마쳤|있|예정|계획|약속|잡|' +
  '드(?:리|립|려|릴|린|렸)|(?:중|직?(?:후|전)|뒤|이후|다음)(?=$|[^가-힣]|[이입인에])|(?=$|[^\\s가-힣]))';
const errandVerb = '기다(?:리|려|립|린|릴|렸)|(?:찾아\\s*)?(?:뵙|뵈|봬|뵐|뵌)|(?:전달|인계)(?:[하해합했한할되됩드을를도만]|까지)|' +
  '전해|건네|건넨|건넬|건넵|넘겨|맡겨|맡기|맡긴|맡길';
// 물건을 '드리는' 일은 받는 사람이나 물건 뒤에 온다. '안내를 드립니다'처럼 말을 건네는 인사는 뺀다.
const errandGift = '(?<!(?:안내|말씀|감사|축하|인사|부탁|양해|당부|사과|공지|소식|답변|연락|협조|격려|위로|함))' +
  '(?:[을를]|(?:에게|께|한테)(?:는|도|만)?)\\s+(?:(?:직접|따로|별도로|개별적으로|바로|먼저|꼭)\\s+)?드(?:리|립|려|릴|린|렸)';
// 받는 사람을 밝혀 주거나 내는 일만 본다. '에게는·께도'처럼 보조사가 붙어도 같다. '작품을 제출해 주세요'처럼
// 받는 사람이 없는 공개 안내와 '수상자에게 상장을 줍니다'처럼 공개 대상 모두에게 주는 일은 그대로 둔다.
const giveForm = '(?:주(?:세요|십시오|시[기길고며면겠]|실|신|셔|셨|었|겠|는|고(?!받)|며|면|길|기를?)|줍니다|줘|줬|줄(?=$|[^가-힣]|게)|준(?=$|[^가-힣]|다))';
const handOverForm = '(?:(?:(?:제출|송부|발송)(?:해|하여)|내|보내|가져다|갖다)\\s*' + giveForm + '|' + giveForm +
  '|(?:제출|송부|발송)(?:하(?:세요|십시오|시[기길고며면]|고|며|면|겠)|합니다|해야|해\\s*(?:야|요)))';
const publicRecipient = '(?:(?:참가|참여|응모|신청|수상|입상|선정)(?:자|팀)|관객|관람객|방문객|여러분|분들|모두|누구|전원|함)(?:들)?';
const errandHandOver = '(?<!' + publicRecipient + ')(?:에게|께|한테)(?:는|도|만)?\\s+(?:(?:[가-힣A-Za-z0-9]{1,20}\\s+){0,2}[가-힣A-Za-z0-9]{1,20}[을를]\\s+)?' +
  '(?:(?:직접|따로|별도로|개별적으로|바로|먼저|꼭)\\s+)?' + handOverForm;
const venueErrand = new RegExp(errandNoun + '|(?<![가-힣])(?:' + errandVerb + ')|' + errandGift + '|' + errandHandOver, 'u');
// '김민준 씨와 차를 마십니다', '김민준 씨하고는 저녁을 먹습니다'처럼 이름에 '씨'를 붙여 함께하거나 받는 사람으로 밝히면
// 동작 낱말을 목록으로 다 헤아리지 않아도 그 사람과의 사적 일정이다.
const namedCompanion = /(?<![가-힣])[가-힣]{2,4}\s*씨(?:와|과|랑|이랑|하고|에게|께|한테)(?:는|도|만)?(?=\s|$)/u;

function hasPrivateErrand(text) {
  return hasPrivateMeeting(text) || venueErrand.test(text) || namedCompanion.test(text);
}

// 관형절 앞에는 날짜·시각과 '올해·당일' 같은 때의 말만 올 수 있다. 다른 글은 그 장소에서 하는 일일 수 있다.
const scheduleLead = /^[\s\p{P}]*(?:(?:올해|금년|이번|당일|오늘|내일|모레)[\s\p{P}]*)*$/u;
// 행사장은 그 자리에서 하는 일이 모두 아래의 공개 행사 활동일 때만 행사장으로 읽는다(허용 목록).
// 관형절이면 장소 뒤의 말 전체를, 관형절이 아니면 행사 뒤에 이어지는 말을, 쉼표 절은 절마다 확인한다.
// 사람 이름이나 받는 사람, 함께하는 사람이 들어갈 자리는 두지 않는다. 목록에 없는 말은 모두 보류한다.
const clauseJoin = '(?:으며|며|고|면서)';
const venueLink = '(?:(?:먼저|이어서?|함께|같이|잠시|당일|공식적으로|(?:그\\s*)?(?:이후|뒤|후|다음)(?:에|에는|엔|부터)?)\\s+)*';
const venueDocument = '(?:(?:면담|상담|행사|공모전?|시상식|설명회|전시회?|발표회|수상작?|출품작?|심사|공개|안내(?:용)?|일정|참가|프로그램)\\s*){0,3}' +
  '(?:일정표|안내서|안내문|자료|책자|도록|목록|작품|수상작|출품작|전시물|결과)';
const venueVisit = '(?:(?:누구나|일반인|시민|관람객|여러분|' + eventGroup + ')(?:이|가|은|는|도)?\\s+)?(?:' + venueDocument + '[을를]\\s+)?' +
  '(?:(?:모두|많이|꼭|함께)\\s+)?(?:입장|열람|관람|참관|참석|참여|관전)(?:(?:할|하실)\\s*수\\s*있(?:습니다|어요|' + clauseJoin + ')|' +
  '하(?:세요|십시오|' + clauseJoin + ')|합니다|해\\s*주(?:세요|십시오)|\\s*가능(?:합니다|하(?:며|고))|' +
  '(?:해\\s*주시|하시)기\\s*바랍니다)';
const venueMeeting = eventGroup + '(?:와의|과의|의)\\s+만남(?:의\\s+시간)?[을를]\\s+' +
  '(?:엽니다|열' + clauseJoin + '|(?:진행|마련)(?:합니다|했습니다|하' + clauseJoin + ')|갖습니다|가집니다|가지' + clauseJoin + ')';
const venueEvent = publicEvent + '(?:[을를이가은는도])?\\s*(?:엽니다|열립니다|열리?' + clauseJoin +
  '|(?:개최|진행)(?:합니다|됩니다|하' + clauseJoin + '|되' + clauseJoin + '|(?:할|될)\\s*예정입니다))';
const venueAnnouncement = '(?:(?:선정|우수|최종)\\s+)?(?:수상작|참가작|출품작|선정작|작품|결과)[을를]\\s+' +
  '(?:발표|공개|전시|상영|소개)(?:합니다|됩니다|하' + clauseJoin + ')';
const venueGathering = eventGroup + '(?:이|가|은|는)\\s+(?:모입니다|모이' + clauseJoin + '|집결합니다|집결하' + clauseJoin + ')';
const venueGuests = guestList + '(?:[을를]\\s+' + invitationModifier + invitation.source +
  '|[와과]\\s+만(?:나' + clauseJoin + '|납니다))';
const venueNotHeld = '(?:(?:부대|별도|다음|추가|연계|후속)\\s*)?(?:' + eventKind.source + '|행사|공연|전시|프로그램|\\d+\\s*부(?:\\s*행사)?)' +
  '(?:은|는|도)\\s+(?:개최|진행)(?:하|되)지\\s*않(?:습니다|' + clauseJoin + ')';
// '시상식에 초대합니다', '시상식 안내를 드립니다'처럼 행사 이름에 바로 이어지는 초대와 안내
const venueInvite = '에\\s+(?:(?:여러분|' + guestList + ')[을를]\\s+)?' + invitationModifier +
  '(?:초대|초청)(?:합니다|드립니다|하' + clauseJoin + ')';
const venueGuide = '(?:(?:자세한|세부|관련)\\s+)?안내(?:를|도)?\\s*(?:드립니다|드리' + clauseJoin + '|합니다|하' + clauseJoin +
  '|마칩니다|마치' + clauseJoin + ')';
// 받는 사람 없이 내는 제출 안내, 공개 대상 모두에게 주는 상, 행사 부스 운영, 자료 배부
const venueSubmit = '(?:(?:' + venueDocument + '|(?:참가\\s*|응모\\s*)?(?:신청서|서류|원본|사진|영상|시안|제출물))[을를은는도]\\s+)?' +
  '(?:(?:현장에서|현장|미리|함께|직접)\\s+)?(?:제출|접수)(?:해\\s*주(?:세요|십시오|시기\\s*바랍니다)|' +
  '하(?:세요|십시오|시기\\s*바랍니다|' + clauseJoin + ')|합니다|받습니다|받' + clauseJoin + ')';
const venueAward = '(?:(?:수상|입상|선정|참가|참여)(?:자|팀)(?:들)?)(?:\\s*(?:전원|모두))?(?:에게|께)(?:는|도)?\\s+' +
  '(?:(?:상장|상금|상패|트로피|메달|기념품|부상|수료증|인증서|꽃다발)(?:\\s*(?:과|와|및)\\s*)?){1,3}[을를]\\s+' +
  '(?:(?:수여|증정|시상)(?:합니다|됩니다|하' + clauseJoin + ')|줍니다|주' + clauseJoin + ')';
const venueBooth = '(?:(?:진로|체험|상담|홍보|안내|포토|사진|기념|축하|작품|전시|공연|부대|현장|수상작|공모전|행사|먹거리|교육|놀이|창작|만들기)\\s*){0,3}' +
  '(?:부스|프로그램|코너|체험관?|전시관?|공연)[을를]\\s+(?:(?:함께|별도로|따로)\\s+)?(?:운영|마련|진행)' +
  '(?:합니다|됩니다|하' + clauseJoin + '|되' + clauseJoin + ')';
const venueHandout = venueDocument + '[을를]\\s+(?:(?:여러분|누구나|' + guestList + ')(?:에게|께)\\s+)?(?:(?:현장에서|함께|무료로)\\s+)?' +
  '(?:배부|배포|제공|공유|비치)(?:합니다|됩니다|하' + clauseJoin + '|되' + clauseJoin + ')';
// 같은 행사나 다른 순서의 진행·취소 안내와 소문 정정. 행사 자체의 취소는 sameEventCancelled가 먼저 장소를 남긴다.
const venueProgramName = '(?:(?:축하|기념|부대|체험|연계|후속|추가|별도|특별|사전|야외|현장)\\s*(?:공연|촬영|프로그램|행사|전시회?|부스|체험|순서|세션)' +
  '|공연|촬영|프로그램|전시회?|부스|순서|세션|\\d+\\s*부(?:\\s*행사)?)';
const venueTopic = '(?:(?:(?:해당|이|이번|본|같은)\\s*)?' + publicEvent + '|' + venueProgramName + ')';
const venueCause = '(?:(?:우천|폭우|폭설|태풍|기상\\s*악화|안전\\s*문제|내부\\s*사정|주최\\s*측\\s*사정|일정\\s*변경)(?:으로|상)\\s+)?';
const venueOnSchedule = '(?:(?:예정대로|그대로)\\s+)?(?:진행|개최)(?:합니다|됩니다|하' + clauseJoin + '|되' + clauseJoin + ')';
const venueProceeds = '(?:' + venueTopic + '[은는이가도]\\s+)?(?:취소\\s*없이\\s+)?' + venueOnSchedule;
const venueNotCancelled = venueTopic + '[은는]\\s+(?:취소\\s*대상이\\s*아(?:닙니다|니며|니고)|취소되지(?:는|도)?\\s*않(?:습니다|' + clauseJoin + '))';
const venueCancelNotice = venueTopic + '[은는이가]\\s+' + venueCause + '취소(?:될|되는)\\s*(?:경우|때|시)(?:에(?:는)?)?\\s+' +
  '(?:(?:누리집|홈페이지)(?:에|에서|을\\s*통해)\\s+)?(?:공지|안내)(?:합니다|하겠습니다|드립니다|드리겠습니다)';
const venueCancelReview = venueTopic + '[은는]\\s+취소\\s*(?:여부|요청)[을를]\\s*(?:검토|논의)한\\s*(?:끝에|결과|뒤에?|후)\\s+' +
  '(?:취소\\s*요청[을를]\\s*반려(?:해|하여)\\s+)?' + venueOnSchedule;
const venueOtherCancelled = venueProgramName + '(?:[은는이가도]|만)\\s+' + venueCause +
  '(?:취소|중단)(?:합니다|됩니다|되었습니다|했습니다|하' + clauseJoin + '|되' + clauseJoin + ')';
const venueNoticeIssued = '(?:공식\\s*)?(?:안내|공지|발표)(?:가|도)\\s+(?:나왔|있었|올라왔)(?:으며|고|습니다)';
const venueRumorDenied = venueTopic + '(?:이|가)\\s+(?:없|취소(?:된|됐|되었))다는\\s+(?:소문|이야기|말|보도)(?:은|는)\\s+사실이\\s+' +
  '아(?:니라고\\s+(?:밝혔습니다|알렸습니다|전했습니다)|니며|니고|닙니다)';
const publicVenueClause = new RegExp('^' + venueLink + '(?:' + [venueVisit, venueMeeting, venueEvent,
  venueAnnouncement, venueGathering, venueGuests, venueNotHeld, venueInvite, venueGuide, venueSubmit, venueAward,
  venueBooth, venueHandout, venueProceeds, venueNotCancelled, venueCancelNotice, venueCancelReview, venueOtherCancelled,
  venueNoticeIssued, venueRumorDenied].join('|') + ')$', 'u');
// 행사나 순서의 취소 요청·검토·확인과 그에 따른 공지만 말하는 절은 낱말마다 닫힌 목록에서 고른다.
// 사람 이름이나 받는 사람, 다른 장소가 들어갈 빈칸은 두지 않는다. 같은 행사가 실제로 취소됐는지는
// sameEventCancelled가 이 검사보다 먼저 판정하므로 여기서는 취소를 논하는 말투만 허용한다.
const statusTopic = '(?:' + eventKind.source + '|행사|프로그램|공연|일정|순서|세션|부스|체험|멘토링)(?:[은는이가을를도]|만)';
const statusWord = [
  statusTopic, '(?:해당|이|이번|본|같은|별도|추가|부대|연계|후속|특별|기념|축하|체험|멘토링|공식|현장|온라인|주최|주관)',
  '(?:취소|무산|승인|가결|수락|채택|검토|논의|확인|진행|개최|안내|공지|알려|제공)[가-힣]{0,5}',
  '(?:요청|신청|제안|안건)[이은을가]?', '(?:여부|가능성)[을를이가]?', '경우(?:에만|에는|에|라면|로|임이|가)?',
  '때(?:만|에|에는|까지)?', '시', '동안', '끝에', '결과', '중(?:입니다|이며|이고)?', '있습니다', '않(?:고|습니다|으며)',
  '되진', '하진', '못해', '수', '있다고', '그때', '추후', '별도로', '추가로', '예정대로', '그대로', '다음', '단계를',
  '일정을', '자료를', '설명회', '가정할', '부인해', '측(?:이|에서|은)?', '(?:누리집|홈페이지)(?:에|에서|을)?',
  '(?:우천|폭우|폭설|태풍|강풍|기상\\s*악화)(?:으로|로)?', '때문에', '했(?:으며|고)', '사실(?:과|이|은)?', '다르지',
  '아니(?:라고|며|고)', '밝혔습니다', '없다는', '소문(?:은|이)', '나왔(?:고|으며|는데|습니다)', '안내가',
].join('|');
const venueStatusClause = new RegExp('^(?:(?:' + statusWord + ')\\s+){0,24}(?:' + statusWord + ')$', 'u');

function publicVenueActivity(text) {
  // 쉼표는 stripEventVenues가 먼저 나누므로 한 절 안의 '-며·-고'로 이어진 말만 하나씩 확인한다.
  // 한 말이라도 공개 행사 활동이 아니면 장소를 남긴다. 양옆 공백은 나눈 뒤에 덜어 낸다.
  // '사실이 아니라고 밝혔습니다'처럼 인용의 '-라고·-다고'는 뒤 동사와 한 말이다.
  return text.replace(publicMeetingModifiers, ' ').split(/(?<=[가-힣](?:며|(?<![라다])고|면서))\s+/u)
    .map(part => part.trim()).filter(Boolean).every(part => publicVenueClause.test(part) || venueStatusClause.test(part));
}

// 행사 뒤에 이어지는 말과 쉼표 절은 비어 있거나(문장부호·공백뿐) 공개 행사 활동으로만 이루어져야 하고,
// 그 안에 사적 일정 낱말도 없어야 한다. 허용 목록이 본 판정이고 금지 목록은 겹으로 막는다.
function publicVenueTail(text) {
  return (/^[\s\p{P}\p{S}]*$/u.test(text) || publicVenueActivity(text)) && !hasPrivateErrand(text);
}

function withoutSchedule(text) {
  // 쉼표로 나눈 절만 받으므로 '12월 5일, '의 날짜도 절 끝에서 그대로 지워진다.
  return stripNoticeSchedule(text).replace(recurringEventTime, ' ');
}

function hasDifferentVenue(lead) {
  if (differentVenue.test(lead)) return true;
  // 방향을 나타내는 '야외로'가 전시 소재를 꾸밀 때만 장소 후보에서 제외한다.
  for (const place of lead.matchAll(outsideDestination)) {
    const afterPlace = lead.slice(place.index + place[0].length);
    if (exhibitStructure.test(afterPlace) || exhibitReuse.test(afterPlace) ||
        (photoMedium.test(place[0]) && photoDevelopment.test(afterPlace))) continue;
    if (!outdoorsPlace.test(place[0]) && !movementToVenue.test(afterPlace)) continue;
    const theme = exhibitSubject.exec(afterPlace);
    if (!theme || !adnominalEnding(theme[1])) return true;
  }
  return false;
}

function sameEventCancelled(event, following, precedingSubject = '') {
  const kind = eventKind.exec(event + ' ' + precedingSubject)?.[0];
  if (!kind) return false;
  for (const match of following.matchAll(referencedCancellation)) {
    if (match[1] === kind) return true;
  }
  const contrast = contrastStart.exec(following);
  if (!contrast && !contrastEnding.test(event)) return false;
  const adjacent = nextCancellation.exec(contrast ? following.slice(contrast[0].length) : following);
  if (!adjacent) return false;
  if (adjacent[1]) return adjacent[1] === kind;
  const separate = separateEventTopic.exec(adjacent[0]);
  const topic = separate || namedCancellationTopic.exec(adjacent[0]);
  if (!topic || (!separate && kind.startsWith(topic[1]))) return true;
  // ‘공연이 겹치기 때문에’의 공연은 취소 사유 절의 주어다. ‘공연은 비가 와서’의 공연은 취소 대상이다.
  const topicTail = adjacent[0].slice(topic.index + topic[0].length);
  return /[이가](?:[은는만도])?$/u.test(topic[0]) && causalPredicate.test(topicTail) && !causalSubject.test(topicTail);
}

function deniedEventClaim(event, following) {
  if (!eventClaim.test(event)) return false;
  const next = nextReportedClause.exec(following);
  if (!next) return claimDenial.test(following);
  return claimDenial.test(following.slice(0, next.index)) ||
    continuedClaimDenial.test(following.slice(next.index + next[0].length));
}

const hallFloorMention = new RegExp(publicHallFloor.source, 'u');
const aloneInSentence = { earlierSchedule: true, earlierPublic: true, laterPublic: true };

// 한 문장을 쉼표(전각 쉼표 포함)로 나눈 절마다 행사장을 판단하되, 같은 문장의 앞뒤 절도 함께 본다.
// 앞뒤 절은 때의 말이거나 공개 행사 활동일 때만 행사장을 읽는다(관형절의 앞 절은 때의 말만).
// 절마다 한 번만 읽고 앞뒤 절의 사정을 누적하므로 절이 많아도 문장 길이에 비례해 끝난다.
function stripEventVenues(text) {
  return text.replace(/[^.!?;\n]+/gu, sentence => {
    const clauses = sentence.split(/[,，]/u);
    if (clauses.length === 1) return stripEventVenue(sentence, aloneInSentence);
    if (!hallFloorMention.test(sentence)) return sentence;
    const facts = clauses.map(clause => {
      const plain = withoutSchedule(clause);
      const schedule = scheduleLead.test(plain);
      return { schedule, public: schedule || (!otherActivity.test(plain) && publicVenueTail(plain)) };
    });
    const laterPublic = [];
    let publicAfter = true;
    for (let index = clauses.length - 1; index >= 0; index -= 1) {
      laterPublic[index] = publicAfter;
      publicAfter &&= facts[index].public;
    }
    // 나눈 자리의 쉼표는 원문 그대로 되돌린다.
    const commas = sentence.match(/[,，]/gu);
    let earlierSchedule = true, earlierPublic = true;
    return clauses.map((clause, index) => {
      const stripped = stripEventVenue(clause, { earlierSchedule, earlierPublic, laterPublic: laterPublic[index] });
      earlierSchedule &&= facts[index].schedule;
      earlierPublic &&= facts[index].public;
      return (index ? commas[index - 1] : '') + stripped;
    }).join('');
  });
}

function stripEventVenue(clause, sentence) {
  return clause.replace(publicHallFloor, (venue, offset) => {
    const beforeVenue = clause.slice(0, offset);
    const before = withoutSchedule(beforeVenue);
    const after = withoutSchedule(clause.slice(offset + venue.length));
    let afterProgram = stripLeadingProgram(after);
    const splitInvitation = invitationAfterVenue.exec(afterProgram);
    if (splitInvitation) {
      // 장소 앞에 명시된 공개 참가자가 초대 대상인지 확인한다.
      if (!guestBeforeVenue.test(before)) return venue;
      afterProgram = stripLeadingProgram(afterProgram.slice(splitInvitation[0].length));
    }
    // 관형절은 시각을 먼저 지우지 않은 문장에서 장소 바로 앞에 있어야 한다.
    const description = venueDescription.exec(beforeVenue);
    const described = description && withoutSchedule(beforeVenue.slice(0, description.index));
    const describedEvent = described && subjectBeforeVenue.exec(described);
    if (describedEvent) {
      // 관형절 경로는 허용 목록으로 판단한다. 앞에는 때의 말만, 뒤에는 공개 행사 활동만 있어야 하고
      // 쉼표로 끊겨 그 장소에서 하는 일이 절 안에 없으면 장소를 남긴다.
      const publicVenue = sentence.earlierSchedule && scheduleLead.test(described.slice(0, describedEvent.index)) &&
        /[\p{L}\p{N}]/u.test(after) && sentence.laterPublic && publicVenueActivity(afterProgram) &&
        !hasPrivateErrand(afterProgram) && !sameEventCancelled(describedEvent[0], afterProgram);
      return publicVenue ? ' ' : venue;
    }
    const precedingSubject = subjectBeforeVenue.exec(before);
    const event = eventAfterVenue.exec(afterProgram) || (precedingSubject && eventAction.exec(afterProgram));
    if (!event) return venue;
    const lead = afterProgram.slice(0, event.index);
    const tail = afterProgram.slice(event.index + event[0].length);
    // 다른 순서의 취소는 앞에서 확인된 장소–행사 관계를 바꾸지 않는다.
    if ((scheduledEvent.test(event[0]) && withdrawnSchedule.test(tail)) ||
        deniedEventClaim(event[0], tail) ||
        sameEventCancelled(event[0], tail, precedingSubject?.[0])) return venue;
    const remainder = stripLeadingProgram(tail);
    // 행사 뒤에 이어지는 말과 같은 문장의 앞뒤 절은 허용 목록으로 본다. 장소 앞과 행사 이름 사이에
    // 다른 장소나 활동, 사적 일정이 있어도 장소를 남긴다.
    const publicVenue = sentence.earlierPublic && sentence.laterPublic && publicVenueTail(remainder) &&
      !hasDifferentVenue(lead) && !otherActivity.test(lead) && !hasPrivateErrand(lead) &&
      !otherActivity.test(before) && !hasPrivateErrand(before);
    return publicVenue ? ' ' : venue;
  });
}

function publicModifiers(modifiers) {
  return modifiers.trim().split(/\s+/u).filter(Boolean).every(word =>
    audience.test(word.replace(/(?:을|를|의|과|와)$/u, '')) || topicModifier.test(word));
}

function remainingLocations(text) {
  // 항목별 제출물 이름과 주제 구간을 끝까지 확인한다. 실제 건물명이나 미확인 수식어는 검사본에 남긴다.
  return text.split(/[,，、;；·]/u).map(part => {
    if (housingPlan.test(part.trim())) return ' ';
    const topics = part.split(/[을를]\s+주제로(?=\s|$)/u);
    const tail = topics.pop();
    return topics.map(subjects => {
      const remaining = subjects.trim().split(/\s+(?:및|또는|그리고)\s+/u).filter(subject => {
        const words = subject.split(/\s+/u);
        const noun = words.pop();
        return !/^(?:(?:공공|민간|공동|전통|임대|분양|행복)*주택|건물|도로명(?:주소)?|아파트|빌라|오피스텔)$/u.test(noun) ||
          !publicModifiers(words.join(' '));
      });
      return remaining.join(' ');
    }).concat(tail).join(' ');
  }).join(' ');
}
// 수량 단위는 '인·쪽'처럼 주소와 겹칠 수 있다. 단위의 어미와 뒤 경계를 보고 추가 근거가 필요한 경우를 구분한다.
const countedAmount = /^\s*(개월|시간|분량|작품|페이지|학년|학기|회차|글자|단어|문항|문장|문단|바이트|만원|억원|달러|년|월|일|주|분|초|세|살|자|매|면|장|부|편|개|건|명|인|팀|쪽|점|종|회|기|컷|차|원|만|억|곡|권|곳|배|%|KB|MB|GB|dpi)(?:짜리|가량|정도|분량|이[상하내]|미만|내외|씩|간|당)?(?:까지만|까지|부터|만|이[나고]|으로는|으로|로|인|의|은|는|이|가|을|를|과|와)?(?=$|[^가-힣A-Za-z])/iu;
const measureLead = /(?:기준|단위|팀|개인|주제|용지|주최|아이디어)(?:별)?(?:으)?로$|(?:학급|모둠|동아리|단체|부문|기관)별로$|^(?:공동|동아리|활동)$/u;
const quantityLimit = /^\s*[가-힣A-Za-z%]{1,10}\s+(?:이[상하내]|내외|미만|분량|규모)(?=$|[^가-힣]|의|로|인)/u;
const namedDistrict = /(?:^|\s)[가-힣]{2,}(?:시|도|군|구|읍|면)\s+$/u;
function adnominalEnding(word) {
  // '꾸민 무대', '일하는 사람', '쓸 가구'처럼 다음 명사를 꾸미는 활용을 읽는다.
  const final = (word.charCodeAt(word.length - 1) - 0xac00) % 28;
  return word.endsWith('는') || word.endsWith('던') || final === 4 || final === 8;
}

function describesOfficeDesign(use) {
  const creative = officeDesignAction.exec(use);
  if (!creative) return false;
  // 작품을 만들거나 받는 표현 앞에서만 사무실과 작품을 잇는 수식어를 찾는다.
  const description = use.slice(0, creative.index);
  return !officeUse.test(description) && officeDesignRelation.test(description);
}

function sharesPhysicalSubmission(before) {
  const pending = pendingPhysicalSubmission.exec(before);
  return pending !== null && (hardCopy.test(pending[0]) || !electronicQualifier.test(before.slice(0, pending.index)));
}

function withoutPublicSubmission(use, purpose, fromOffice) {
  // 장소 바로 뒤의 체류 시간을 덜어 내고, 다른 목적지로 보낸 물건의 발송 시각은 남긴다.
  const prose = use.replace(fromOffice ? timeSpentAtPlace : timeSpentWhileStaying, ' ');
  const methods = purpose ? prose.replace(publicArtifactPost, ' ') : prose;
  // ‘종이 원본을, 온라인으로 PDF를 보내 주세요’에서 두 목적어에 걸리는 동사는 남긴다.
  return methods.replace(remoteSubmission, (action, offset, line) =>
    !purpose && sharesPhysicalSubmission(line.slice(0, offset)) ? action : ' ').replace(remoteSend, (action, channel, offset, line) => {
    const before = line.slice(0, offset);
    if (!purpose && sharesPhysicalSubmission(before)) return action;
    // 온라인 신청의 물리적 배송과 파일 자체의 전송을 구분한다.
    return /^(?:이?메일|전자\s*우편|e-?mail)$/iu.test(channel) || digitalFile.test(action) ||
      digitalFileBefore.test(before) ? ' ' : action;
  }).replace(publicReception, (action, offset, line) => !purpose && sharesPhysicalSubmission(line.slice(0, offset)) ? action : ' ');
}

function hasOfficeConversation(use, design) {
  const feature = design ? consultationAsPurpose.exec(use)?.[0].length || 0 : 0;
  for (const conversation of use.matchAll(officeConversations)) {
    if (conversation.index < feature) continue;
    if (!independentNoticeActivity.test(use.slice(0, conversation.index))) return true;
  }
  return false;
}

function acceptsSubmissions(before, after) {
  const action = receptionAction.exec(after);
  if (!action) return false;
  if (!action.groups.receives) return true;
  const lead = stripNoticeSchedule(before.split(officeSentenceEnd).at(-1).split(precedingReceptionClause).at(-1));
  const topic = submissionTopic.exec(lead);
  const participant = participantSubject.exec(lead);
  if (distributedMaterial.test(lead + action[0])) return false;
  if (participant) {
    // 참가자가 작품을 만들었거나 업체가 접수를 위탁받은 경우에는 그 사람이 자료를 받아 가는 뜻이 아니다.
    const createdWork = topic && /[이가]$/u.test(participant[0]) &&
      materialCreator.test(lead.slice(participant.index + participant[0].length, topic.index));
    if (!createdWork && !designatedIntakeAgent.test(lead.slice(0, participant.index))) return false;
  }
  return receptionContext.test(lead) || topic !== null || receivedEntry.test(action[0]);
}

function tentativeReception(before, following, nextSentence = '') {
  return receptionUnderReview.test(before.split(officeSentenceEnd).at(-1)) ||
    receptionUnsettled.test(following) || receptionUnsettled.test(nextSentence);
}

function inspectOfficeReferences(text) {
  // 접수처는 접수 장소라고 확인한 말에서 바뀐다. 작품의 용도만 설명하는 사무실과 별개다.
  let lastOfficeIsPrivate;
  let lastPlaceIsPrivate;
  let lastReceptionIsPrivate;
  let privateNameEnd = -1;
  let lastPlaceEnd = 0;
  const confirmedPublicRequests = [];
  const referent = name => receptionName.test(name) ? lastReceptionIsPrivate :
    officeBuildingName.test(name) ? lastOfficeIsPrivate : lastPlaceIsPrivate;
  for (const place of text.matchAll(officeMentions)) {
    const end = place.index + place[0].length;
    const before = text.slice(lastPlaceEnd, place.index);
    if (place.groups.private) {
      lastOfficeIsPrivate = lastPlaceIsPrivate = true;
      const tail = text.slice(end).split(officeSentenceEnd, 1)[0];
      // 실제로 옮겼다는 통지는 작품 용도나 변경 조건과 구분한다.
      const move = receptionMoveToOffice.exec(tail);
      if (move && (move.groups.explicitReception || receptionBeforeMove.test(before))) {
        const rest = tail.slice(move[0].length);
        if (!move.groups.relocationLink || (!relocationCondition.test(rest) && !relocationRequest.test(rest))) return null;
      }
      if (!tentativeReception(before, tail) &&
          (hostedReceptionDeclaration.test(tail) || (receptionContext.test(before) && receptionLocation.test(tail)))) {
        lastReceptionIsPrivate = true;
      }
      privateNameEnd = lastPlaceEnd = end;
      continue;
    }
    if (place.groups.institution || place.groups.exhibition || place.groups.unnamedReception) {
      const [action, nextSentence] = text.slice(end).split(officeSentenceEnd, 2);
      const declaration = place.groups.institution && !officeLocative.test(place[0]) && receptionContext.test(before);
      if (tentativeReception(before, action, declaration ? nextSentence : undefined)) continue;
      const host = hostedOfficeReference.exec(before);
      const attachedToPrivate = lastPlaceEnd === privateNameEnd && hostedOfficePrefix.test(before) &&
        (!place.groups.institution || Boolean(before.trim()));
      lastPlaceIsPrivate = host ? (referent(host[1]) ?? true) :
        attachedToPrivate || (place.groups.unnamedReception ? (lastReceptionIsPrivate ?? true) : false);
      const receives = acceptsSubmissions(before, action);
      if (officeBuildingName.test(place[0])) lastOfficeIsPrivate = lastPlaceIsPrivate;
      if (receptionName.test(place[0]) || receptionContext.test(before) || receives) {
        lastReceptionIsPrivate = lastPlaceIsPrivate;
        if (lastPlaceIsPrivate && receives) return null;
      }
      lastPlaceEnd = end;
      continue;
    }
    const following = text.slice(end).split(officeSentenceEnd, 1)[0];
    if (referent(place[0]) === false) {
      // 실제 접수처로 연결된 제출만 검사본에서 지운다. 동사가 앞 목적어에도 걸리면 남긴다.
      const request = confirmedReceptionRequest.exec(following);
      if (request && !sharesPhysicalSubmission(before)) {
        confirmedPublicRequests.push([place.index, end + request[0].length]);
      }
      continue;
    }
    const purpose = givesOfficeDesignPurpose(following, place[0]);
    const localUse = withoutPublicSubmission(following, purpose, officeLocative.test(place[0]));
    if (referencedShipment.test(localUse) || inPersonOfficeDelivery.test(localUse) || hasOfficeConversation(localUse, false) ||
        (receptionContext.test(before) && acceptsSubmissions(before, following)) ||
        (!purpose && (officeUse.test(localUse) || hasPrivateMeeting(localUse)))) return null;
  }
  if (!confirmedPublicRequests.length) return text;
  let from = 0;
  let remaining = '';
  for (const [start, end] of confirmedPublicRequests) {
    remaining += text.slice(from, start) + ' ';
    from = end;
  }
  return remaining + text.slice(from);
}

function givesOfficeDesignPurpose(use, marker) {
  const direction = /로[은는도만]{0,2}$/u.test(marker);
  return officePurposeAsObject.test(use) || (direction ? officeDirectionPurpose : officeDesignUse).test(use);
}

function privateOfficeUse(use, particle) {
  // 사무실 안에 마련된 접수처는 기관 이름이 붙어 있어도 사무실과 같은 장소다.
  if (officeCounter.test(use) && (officeUse.test(use) || officeShipment.test(use))) return true;
  const purpose = givesOfficeDesignPurpose(use, particle);
  const design = purpose || describesOfficeDesign(use);
  const localUse = withoutPublicSubmission(use, purpose, particle === '에서');
  const shipment = officeShipment.test(localUse);
  const action = officeUse.test(localUse);
  if ((particle !== '에서' && shipment) || (particle.endsWith('로') && !purpose && action) ||
      inPersonOfficeDelivery.test(localUse) || hasOfficeConversation(use, design)) return true;

  const later = beforeOfficeAction.exec(localUse);
  if (!purpose && later && officeUse.test(localUse.slice(later.index + later[0].length))) return true;
  return !design && (shipment || action || hasPrivateMeeting(localUse));
}

function privateOfficeOwner(before) {
  const owner = officeOwner.exec(before);
  if (owner && !genericOfficeOwner.test(owner[1]) && !audience.test(owner[1])) return true;
  if (namedRoleOwner(before)) return true;
  const family = familyOwnerModifier.exec(before);
  return Boolean(family) && !genericFamilyModifier.test(family[1]) && !publicFamilyDescription.test(before);
}

function hasPersonalAddress(text, key) {
  if (personalAddress.test(text) || recipientLabel.test(text)) return true;
  // 소유자와 직함, 가족 검사는 조사 판정과 떼어 원문의 모든 언급에서 먼저 한다.
  for (const office of text.matchAll(privateOfficeMention)) {
    if (privateOfficeOwner(text.slice(0, office.index))) return true;
  }
  // 사무실·접수처를 가리키는 말을 문장 순서대로 따라가 실제 목적지가 개인 사무실인지 확인한다.
  let officeText = text;
  if (privateOffice.test(text)) {
    // 날짜의 점을 문장 경계로 오인하지 않도록 검사본에서만 공백으로 바꾼다.
    const prepared = text.replace(dottedOfficeDate, (date, year, month, day) =>
      calendarDate(year || 2000, month, day) ? ' '.repeat(date.length) : date)
      .replace(officeQuotation, (quotation, offset, line) => {
        const closesSentence = /^(?:$|[\s.!?;,，])/u.test(line.slice(offset + quotation.length));
        return quotation.replace(/[.!?;。]/gu, (mark, index) =>
          closesSentence && index === quotation.length - 2 ? mark : '·');
      });
    officeText = inspectOfficeReferences(prepared);
    if (officeText === null) return true;
    for (const office of officeText.matchAll(privateOfficePlace)) {
      const before = officeText.slice(0, office.index);
      const use = officeText.slice(office.index + office[0].length).split(officeSentenceEnd, 1)[0];
      if ((receptionContext.test(before) && acceptsSubmissions(before, use)) || privateOfficeUse(use, office[1])) return true;
    }
  }
  // 모든 언급의 쓰임은 공개 접수처로 확인한 제출을 덜어 낸 검사본에서 본다.
  for (const office of officeText.matchAll(privateOfficeMention)) {
    const before = officeText.slice(0, office.index);
    // 검사본이 원문과 다를 때만 덜어 낸 뒤 새로 붙은 앞말을 소유자로 다시 확인한다. 같으면 위에서 이미 확인했다.
    if (officeText !== text && privateOfficeOwner(before)) return true;
    const following = officeText.slice(office.index + office[0].length);
    const marker = officeParticle.exec(following);
    const particle = marker?.[1] ?? marker?.[2] ?? '';
    // 쉼표는 같은 사무실에서 할 작업이나 시간의 나열에 쓰일 수 있다.
    const rest = following.slice(marker ? marker[0].length : 0).replace(dottedOfficeDate, (date, year, month, day) =>
      calendarDate(year || 2000, month, day) ? ' ' : date);
    const use = rest.replace(/^\s*[,，]\s*/u, '').split(officeSentenceEnd, 1)[0];
    // '개인 사무실로 출근하는 직장인을 위한'처럼 사무실을 쓰는 사람이나 개조할 공간을 꾸미는 말도 작품의 용도다.
    const purpose = givesOfficeDesignPurpose(use, particle);
    const compound = marker && !particle ? officeCompoundDesign.exec(use) : null;
    const compoundTopic = Boolean(compound) && !officeUse.test(compound[1]) &&
      officeCompoundReceipt.test(stripCalendarDates(use.slice(compound[0].length)));
    const design = purpose || describesOfficeDesign(use) || compoundTopic;
    // 온라인·메일 제출과 공개 접수처 제출은 덜어 내되, 같은 동사가 종이 원본에도 걸리면 남긴다.
    // '최종 접수 장소는 시청 민원실입니다'처럼 공개 기관을 접수처로 밝힌 말은 사무실의 쓰임이 아니다.
    const localUse = withoutPublicSubmission(use, purpose, particle === '에서').replace(publicReceptionDeclaration, ' ');
    const shipment = officeShipment.test(localUse);
    const action = officeUse.test(localUse);
    const destination = (particle.endsWith('로') || particle === '까지') && !purpose;
    const later = beforeOfficeAction.exec(localUse);
    // '사무실에서 쓸 의자를 디자인한 뒤 제출'처럼 사무실이 작품의 용도이면 뒤의 제출은 사무실로 내는 일이 아니다.
    if ((particle !== '에서' && shipment) || (destination && action) || inPersonOfficeDelivery.test(localUse) ||
        (!purpose && later && officeUse.test(localUse.slice(later.index + later[0].length)))) return true;
    const conversation = officeConversation.exec(use);
    const beforeConversation = conversation ? use.slice(0, conversation.index) : '';
    const separateConversation = independentNoticeActivity.test(beforeConversation) && !sameOffice.test(beforeConversation);
    // 상담·회의가 작품의 쓰임이면 그 구간만 덜어낸다. 같은 문장의 앞이나 남은 글에 다른 상담이나 사적 일정이 있으면 보류한다.
    const talkPurpose = design ? consultationAsPurpose.exec(use) : null;
    // 앞쪽도 뒤쪽처럼 점 찍은 날짜를 먼저 지우고, 소수점(3.5평 등)에서는 문장을 끊지 않는다.
    const datelessBefore = before.replace(dottedOfficeDate, (date, year, month, day) =>
      calendarDate(year || 2000, month, day) ? ' ' : date);
    const talkElsewhere = talkPurpose && [datelessBefore.split(/[!?;\n]|(?<!\d)\.|\.(?!\d)/u).at(-1), use.slice(talkPurpose[0].length)]
      .some(part => officeConversation.test(part) || hasPrivateErrand(part));
    if (conversation && !separateConversation && (!talkPurpose || talkElsewhere)) return true;
    // 행사장 앞뒤와 같은 기준으로 사무실에서의 상담·회의·대기와 물건 전달도 실제 사용으로 본다.
    const actualUse = shipment || action || hasPrivateErrand(localUse);
    if (actualUse && (officeCounter.test(use) || !design)) return true;
  }
  // 서식과 똑같이 '제502호'라고 쓰는 건물 호수는 공문 번호를 지우기 전에 원문에서 확인한다.
  if (buildingAddress.test(text)) {
    if (addressContext.test(text) || delivery.test(text) || privateRoom.test(text)) return true;
    // 한 문장 안에서 공급 수량 또는 공개 행사의 장소로 확인한 구절만 검사에서 뺀다.
    // '개최합니다만, 취소되어'처럼 쉼표로 이은 대조·취소 절은 한 절로 읽은 뒤 문장마다 행사장을 판단한다.
    text = stripEventVenues(text.replace(housingSupply, (whole, modifiers) => publicModifiers(modifiers) ? ' ' : whole)
      .replace(joinedEventClause, '$1 ').replace(joinedCancellationClause, '$1 '));
    if (buildingAddress.test(text) || buildingUnit.test(stripDocumentReferences(text, key))) return true;
  }
  // 동·호수 조합은 도로명 없이도 상세 주소다. 배송 문맥에서는 단독 호수·층수나 101-1201 표기도 거른다.
  if (/\d{1,5}\s*동[\s,/-]*\d{1,5}\s*호/u.test(text)) return true;
  text = stripDocumentReferences(text, key);
  if ((shippingTarget.test(text) || officeLocation.test(text)) && buildingUnit.test(text)) return true;
  // 공문·서식 번호는 주제의 수식어나 배송지 호수가 아니다. 이후 판단은 같은 검사본을 쓴다.
  const locations = remainingLocations(text);
  if (delivery.test(text) && residence.test(locations)) return true;
  if (delivery.test(text) && (buildingUnit.test(text) ||
      /(?<!\d)\d{2,4}\s*[-/]\s*\d{3,5}(?=$|[\s\p{P}]|앞|호|으로|로)/u.test(text))) return true;
  for (const match of text.matchAll(koreanAddressNumber)) {
    if (addressContext.test(text)) return true;
    if (addressPlace.test(locations)) return true;
    const before = text.slice(0, match.index);
    const after = text.slice(match.index + match[0].length);
    if (buildingUnit.test(after)) return true;
    const suffix = after.replace(/^\s*[~〜∼–—-]\s*\d{1,5}(?!\d)/u, '');
    const number = countedAmount.exec(suffix);
    const lead = measureLead.test(match[1]);
    if (!number) {
      if (/^\s*(?:번[길지]|호|층|동|단지|입구|인근|근처|앞|옆)/u.test(suffix)) return true;
      if (lead && quantityLimit.test(suffix)) continue;
      return true;
    }
    // '서울시 기준으로 39세'는 수치 기준이고, '강남구 샛별로 12인'은 주소와 경합한다.
    const rest = suffix.slice(number[0].length);
    if (number[1] === '차' && !lead && !/^\s*(?:모집|공모|심사|접수|응모|신청|선[발정]|제출|평가|대회)/u.test(rest)) {
      if (!participationMode.test(match[1]) || !selectionStage.test(rest) || delivery.test(text) || namedDistrict.test(before)) return true;
    }
    if (/^(?:인|쪽|면)$/u.test(number[1]) && !lead) {
      // '정책연구'의 구를 지명으로 오인하지 않도록 활동 + 구성 단위 + 인원 + 참가 동작을 함께 확인한다.
      const studyGroup = number[1] === '인' && /(?:연구|탐구|조사|수업|활동)\s+$/u.test(before) &&
        /^(?:[가-힣]+별로|(?:소?그룹|소?모임|모둠|동아리|팀|조|학급|단체)(?:으)?로)$/u.test(match[1]);
      if (namedDistrict.test(before) && !studyGroup) return true;
      if (number[1] === '인' && /^\s*\d{1,3}\s*(?:조|팀|모둠)\s*(?:구성|편성|운영)/u.test(rest)) continue;
      if (!quantityLimit.test(suffix) && !/^\s*(?:이내|이상|이하|미만|참[가여]|응모|신청|모집|제출|선[발정]|분량)/u.test(rest)) return true;
    }
  }
  return false;
}
function publicSummaryWord(word) {
  return audience.test(word.replace(/(?:을|를|의)$/u, '')) ||
    /^(?:(?:창업|지역|전국|환경|보호|영상|사진|작품|아이디어|공모전|신청서|제안서|감사|편지)(?:을|를|의)?|모집|지원|접수|신청|공모|제출|받습니다|(?:모집|지원|접수|신청|공모|제출|개최|선정|제공)(?:합니다|받습니다))$/.test(word);
}

// 주소가 있는 줄에서는 끝 낱말만으로 앞의 임의 문자열을 공개하지 않는다. 칸에 맞는 전체 어구만 허용한다.
function publicContactPrefix(text, key) {
  const prefix = text.trim().replace(/[.!,;:/\s-]+$/u, '');
  if (key === 'organizer') {
    // 행정기관은 지명과 유형을 함께 확인한다. 이름 뒤 '부', '청' 한 글자만으로는 구분할 수 없다.
    if (/^(?:문화체육관광부|중소벤처기업부|교육부)$/.test(prefix)) return true;
    if (/^(?:서울(?:특별)?시|(?:부산|대구|인천|광주|대전|울산)(?:광역)?시|세종(?:특별자치)?시|(?:강원|전북|제주)(?:특별자치)?도|(?:경기|충청[남북]|경상[남북]|전라[남북])도)(?:\s*교육청)?$/u.test(prefix)) return true;
    // 고유명 한 덩어리 앞에는 확인한 지역명 하나만 올 수 있다. 그 사이의 별도 이름은 남기지 않는다.
    if (/^(?:(?:서울|부산|인천|대구|광주|대전|울산|세종|제주)\s+)?[가-힣A-Za-z0-9]{0,40}(?:대학(?:교)?병원|대학교|대학|공사|공단|재단|협회|위원회|진흥원|센터)$/u.test(prefix)) return true;
    // 띄어 쓴 이름은 지역과 사업 분야, 조직 유형으로 구성된 기관명 전체를 확인한다.
    // '지원 연세대학교'처럼 완성된 고유명 앞에 낱말이 하나 더 있으면 이름과 구별할 수 없다.
    return /^(?:서울|부산|인천|대구|광주|대전|울산|세종|제주|전국|한국|예시|모형)\s*(?:(?:문화|예술|영상|교육|창업|청년|산업|콘텐츠|디자인)\s*)+(?:(?:지원|진흥)\s*)?(?:공사|공단|재단|협회|위원회|진흥원|센터)$/u.test(prefix);
  }
  if (key === 'eligibility') return prefix.split(/\s*(?:및|또는|[,·/])\s*/u).every(group => {
    const words = group.trim().split(/\s+/u);
    return audience.test(words.pop()) && words.every(word => audienceModifier.test(word));
  });
  // 허용된 해상도와 수량 표기만 비교할 때 정규화한다. 출력에는 접수처를 떼기 전의 규격을 쓴다.
  const publicText = key === 'deliverables' ? prefix.replace(resolution, '영상')
    .replace(/(\d{1,3})\s+(부|장|편|개|분|초|쪽|매)(?=$|[\s,/·])/gu, '$1$2') : prefix;
  const words = publicText.split(/[\s,/·]+/u).filter(Boolean);
  if (!words.length) return false;
  if (key === 'title') return /(?:공모전|지원사업|모집\s*공고|competition|contest|grant)$/i.test(prefix) &&
    words.every(word => audience.test(word) || /^(?:20\d\d년?|제\d+회|봄|여름|가을|겨울|창업|전국|지역|환경|보호|문화|영상|사진|아이디어|디자인|작품|공모전|지원사업|모집|공고|contest|competition|grant)$/i.test(word));
  if (key === 'deliverables') return words.every(word =>
    /^(?:PDF|JPE?G|PNG|MP4|HWPX?|DOCX?|PPTX?|사업계획서|기획서|제안서|신청서|작품|사진|영상|신청|제출|파일|형식|또는|및|이내|이하|\d{1,3}(?:부|장|편|개|분|초|쪽|매))$/i.test(word));
  // 연락처 옆 한 낱말('지원' 등)은 공고 문장인지 사람 이름인지 구별할 수 없다.
  if (key !== 'summary' || words.length < 2) return false;
  return words.every(publicSummaryWord);
}

function publicHonorificPrefix(prefix) {
  // 마침표 앞뒤의 공통 대상·호칭에 같은 기준을 쓴다. 앞에 이름이 섞이면 문장째 보류한다.
  const parts = prefix.split(/(?<=[.!?])\s+/u);
  return parts.every((part, index) => {
    const clause = part.replace(/[\p{P}|]+/gu, ' ').trim();
    if (!clause || (index < parts.length - 1 && publicContactPrefix(part, 'summary'))) return true;
    const words = clause.split(/\s+/u);
    const noticeSentence = index < parts.length - 1 && words.length > 1 && /(?:합니다|받습니다)$/u.test(words.at(-1));
    // '일반 시민'의 일반은 바로 뒤에서 확인한 모집 대상의 수식어다.
    let modifiesAudience = false;
    return words.reverse().every(word => {
      if (modifiesAudience && audienceModifier.test(word)) return true;
      const noun = word.replace(/(?:이거나|이든|이나|이랑|하고|거나|든|랑|과|와|나)$/u, '');
      modifiesAudience = audience.test(noun) || (noun.endsWith('님') && publicHonorific.test(noun.slice(0, -1)));
      return modifiesAudience || honorificContext.test(word) || (noticeSentence && publicSummaryWord(word));
    });
  });
}

// 제출 형식에서만 널리 쓰이는 영상 해상도를 보존한다. 인접한 인증번호·연락처는 계속 가린다.
const resolution = /(?<![\w-])((?:1920\s*[x×]\s*1080|1080\s*[x×]\s*(?:1920|1080)|3840\s*[x×]\s*2160|2160\s*[x×]\s*3840|1280\s*[x×]\s*720|720\s*[x×]\s*1280)(?:\s*(?:px|pixels?|픽셀))?)(?![\w-])/i;

const staffDocumentKind = /^(?:추천서|확인서|증명서|동의서|신청서|승낙서)(?=$|[\s,;·.]|\d)/u;
const formatName = /(?:PDF|JPE?G|PNG|MP4|HWPX?|DOCX?|PPTX?)/iu;
const submissionFormat = new RegExp(formatName.source + '(?:\\s*/\\s*' + formatName.source +
  ')*(?:\\s*(?:파일|형식|문서))?', 'iu');
// 독립적인 파일 형식 표기에서만 점을 떼어 검사한다. 파일명 속 점이나 연속된 점은 지우지 않는다.
const extensionDot = new RegExp('(^|[\\s(,;·/])\\.(?=' + formatName.source +
  '(?:$|[\\s),;·/]|\\.(?=\\s|$)))', 'giu');
const submissionMeasure = /[1-9]\d{0,4}(?:\.\d{1,2})?(?:\s*[~∼–-]\s*[1-9]\d{0,4})?\s*(?:시간|페이지|분|초|자|쪽|부|장|매|편|점|컷|곡|권|개|건|종|KB|MB|GB|dpi)(?:\s*(?:분량|이내|이하|이상|미만|내외))?/iu;
const submissionSpec = [submissionFormat.source, submissionMeasure.source, resolution.source, 'A[3-5](?:\\s*용지)?'].join('|');
const leadingSubmissionSpec = new RegExp('^(?:' + submissionSpec + ')(?=\\s|$)\\s*', 'iu');
const trailingSubmissionSpec = new RegExp('(?:\\s+(?:' + submissionSpec + ')|(?<=[가-힣A-Za-z])(?:' +
  submissionMeasure.source + ')|\\s*\\(\\s*(?:' + submissionSpec + ')\\s*\\))$', 'iu');

function publicSubmissionKind(item) {
  // 알려진 제출 방법과 규격만 양끝에서 읽는다. 남은 전부가 서류·출품물 하나여야 한다.
  const method = /(?:^|\s+)(?:(?:우편|등기(?:\s*우편)?|택배|방문|온라인)(?:으?로)?(?:만|도|는)?\s*)?(?:제출|접수)$/u.exec(item);
  let name = method ? item.slice(0, method.index) : item;
  if (!name) return method ? 'method' : '';
  const format = submissionFormat.exec(name);
  if (format?.[0].length === name.length) return 'document';
  while (leadingSubmissionSpec.test(name)) name = name.replace(leadingSubmissionSpec, '');
  while (trailingSubmissionSpec.test(name)) name = name.replace(trailingSubmissionSpec, '');
  if (!name) return format ? 'document' : '';
  if (roleAttachment.test(name)) return 'document';
  const document = name.replace(/^(?:담당\s+)?(?:(?:지도|담임)\s*)?(?:교수|교사|멘토|선생님|추천인|작성자)\s+/u, '');
  const known = /^(?:추천서|확인서|증명서|동의서|신청서|승낙서)$/u.test(document) ||
    /^(?:(?:장편|중편|단편)\s*)?(?:웹\s*)?소설$/u.test(name) ||
    /^(?:(?:단편|홍보|공모|출품)\s*)?(?:영상|동영상|사진|작품|파일|음원|포스터|그림|일러스트(?:레이션)?|원고|수필|에세이|만화|웹\s*툰|애니메이션|대본|시나리오|로고)$/u.test(name);
  return known ? 'document' : '';
}

function publicStaffDocuments(text) {
  // 소수점은 파일 크기나 재생 시간의 일부일 수 있다.
  return text.replace(extensionDot, '$1').trim().replace(/[.!]$/u, '')
    .split(/\s*(?:[,;·]|\.(?!\d)|\s+(?:및|또는)\s+)\s*/u).every(publicSubmissionKind);
}

function publicStaffUse(text, role, key) {
  const before = text.slice(0, role.index).trim();
  const after = text.slice(role.index + role[0].length).trim().replace(/[.!]$/u, '');
  // 자격 칸은 대상 목록과 '개인 또는 팀' 같은 참가 방식을 함께 적는다. 이름이 같은 위치에 들어오면 칸 전체를 보류한다.
  if (key === 'eligibility') {
    const words = (before + ' ' + after).split(/[(),，\s]+/u).filter(Boolean);
    return words.every(word => audience.test(word.replace(/(?:과|와|도)$/u, '')) || staffModifier.test(word) ||
      schoolLevel.test(word) || /^(?:누구나|개인|팀|단체|단위|또는|및|참가|참여|신청|가능)$/u.test(word));
  }
  if (key !== 'summary' || (before && !before.split(/\s+/u).every(word => staffModifier.test(word) || schoolLevel.test(word)))) return false;
  // 직함 바로 뒤의 주어가 단체이고 실제로 행사를 주관하는 문장만 읽는다.
  const hosting = /^(?:연구회|협의회|학회|협회|연구모임)(?:가|이|에서|는|은)\s+(?:주관|주최|개최)하는\s+(.+)$/u.exec(after);
  if (!hosting) return false;
  const topic = hosting[1].split(/\s+/u);
  return /^(?:공모|공모전|경진대회|연수|교육|워크숍|세미나|설명회|특강|대회)$/u.test(topic.pop()) &&
    topic.every(word => publicSummaryWord(word) || /^(?:수업|교육|사례|연구|자료|교과|학습|우수|나눔|교류)$/u.test(word));
}

function safeField(text, max, key) {
  // 길이를 줄인 뒤에 검사하면 접두부나 도메인이 잘려서 민감임을 알아볼 수 없다.
  if (text.length > 8192) return '';
  if (personalNameLabel.test(text) &&
      !(key === 'eligibility' && publicContactPrefix(text.replace(/\[([^\[\]]+)\]/gu, '$1'), key))) {
    // 마지막 괄호의 값과 그 앞의 공개 대상·서류명을 둘 다 확인한다. 다른 역할이나 이름이 섞이면 칸째 보류한다.
    const size = key === 'eligibility' && teamSizeCondition.exec(text);
    const representative = key === 'deliverables' && teamRepresentative.exec(text);
    const condition = size || representative;
    if (!condition) return MASK;
    const before = text.slice(0, condition.index).trim();
    if (size ? !publicContactPrefix(before, key) : !roleAttachment.test(before)) return MASK;
  }
  // 추천서 하나의 수량만 확인하면 쉼표 뒤 이름이 남는다. 접속어를 포함한 목록 전체를 한 번 검사한다.
  const staffDocuments = key === 'deliverables' && publicStaffDocuments(text);
  for (const role of text.matchAll(bareStaffRole)) {
    if (staffDocuments) break;
    // '교사 대상 연수'와 '교사 지원과 함께하는 연수'는 다르다. 직함 뒤의 완성된 서류·활동명이나 대상 목록만 허용한다.
    const rest = text.slice(role.index + role[0].length);
    if (key === 'deliverables' && staffDocumentKind.test(rest)) return MASK;
    const clause = rest.split(/[.,;!?·]/u, 1)[0].trim();
    if (publicStaffTask.test(clause)) continue;
    if (/^(?:및|또는)\s+/u.test(clause) && publicHonorificPrefix(clause)) continue;
    if (publicStaffUse(text, role, key)) continue;
    return MASK;
  }
  // 이메일이 있는 괄호의 앞뒤에 이름이 따라붙을 수 있다. 분리된 공고 문구만 보존한다.
  const aside = /\([^()\n]*@[^()\n]*\)/.exec(text);
  if (aside) {
    const before = text.slice(0, aside.index).trimEnd();
    const addrAt = aside[0].search(emails);
    const marked = addrAt >= 0 && /(?:문의|담당|연락|contact|이메일|메일|전자\s*우편|e-?mail|제출처|접수(?:처|\s*[:=]))/i.test(aside[0].slice(0, addrAt));
    // 사람을 가리키는 말 앞에 붙은 이름이나, 연락처 표지가 없는 개인 서명을 보존하지 않는다.
    const noticeMailbox = key === 'title' && publicContactPrefix(before, key) &&
      aside[0].replace(emails, MASK).trim() === '(' + MASK + ')';
    if (!noticeMailbox && (!marked || !publicContactPrefix(before, key))) return MASK;
    const tail = text.slice(aside.index + aside[0].length);
    const exception = key === 'eligibility' && /^\s*[,，]?\s*단[,\s]/.test(tail) && /제외[.\s]*$/.test(tail);
    const submission = key === 'deliverables' && /^\s*(?:,\s*(?:영상|사진|기획서|신청서|제안서|파일)\s*\d{1,2}\s*(?:편|장|부|개))+\s*$/.test(tail);
    text = before + ' ' + MASK + (exception || submission ? tail : '');
  }
  const phoneAt = text.search(phoneNumber);
  if (phoneAt >= 0) {
    const before = text.slice(0, phoneAt);
    const label = before.search(sensitiveLabel);
    const prefix = (label < 0 ? before : before.slice(0, label)).trimEnd();
    if (!publicContactPrefix(prefix, key)) return MASK;
    text = prefix + ' ' + MASK;
  }
  if (hasPersonalAddress(text, key)) return MASK;
  for (const honorific of text.matchAll(/([\p{L}]+)\s*(님|귀하)/gu)) {
    if (honorific[2] === '귀하' || !publicHonorific.test(honorific[1]) ||
        !publicHonorificPrefix(text.slice(0, honorific.index))) return MASK;
  }
  // 'X is your passcode', 'X가 인증번호입니다'처럼 값이 라벨 앞에 있으면 앞부분도 버린다.
  if (/\b(?:is|was)\s+(?:(?:your|the|our|my|a[n]?)\s+)?(?:passcode|password|otp|pin|token|(?:access|verification|authentication|security|one[ -]time)\s+code)\b|(?:인증\s*(?:번호|코드)|보안\s*코드|비밀번호|토큰)\s*(?:입니다|이며|예요|이에요|임(?=$|[\s\p{P}]))/iu.test(text)) return MASK;
  let field = text;
  const bracket = field.search(/<[^<>]*@[^<>]*>/);
  const firstAddress = field.search(emails);
  const mailbox = bracket < 0 ? firstAddress : firstAddress < 0 ? bracket : Math.min(bracket, firstAddress);
  if (mailbox >= 0) {
    // 이름과 주소를 하나의 구간으로 다룬다. 주소 안 단어를 문의 경계로 쓰면 이름이 남는다.
    const prefix = field.slice(0, mailbox);
    const contact = prefix.search(contactHeading);
    if (contact >= 0 && publicContactPrefix(prefix.slice(0, contact), key)) field = prefix.slice(0, contact) + MASK;
    else if (bracket < 0 && key === 'title' && publicContactPrefix(prefix, key)) field = prefix + MASK;
    else return MASK;
  }
  field = field.replace(emails, MASK);
  const role = /담당(?:자(?=$|[\s:=])|(?=[\s:=]))\s*[:=]?\s*/u.exec(field);
  const audienceRole = role && jobAudience.test(field.slice(0, role.index + role[0].length).trimEnd()) &&
    ((key === 'eligibility' && field.trimEnd() === field.slice(0, role.index + role[0].length).trimEnd()) ||
      (key === 'title' && /^(?:대상\s+(?:우수\s*사례|아이디어|영상|사진|콘텐츠)\s*(?:공모전|경진\s*대회)|서포터즈\s+모집\s*공고)$/u.test(field.slice(role.index + role[0].length))));
  if (role && !audienceRole && !staffDocuments) {
    // 담당자의 이름은 직함 앞이나 뒤에 올 수 있다. 양쪽이 공개 업무 설명으로 확인될 때만 원문을 보존한다.
    const before = field.slice(0, role.index).trimEnd(), tail = field.slice(role.index + role[0].length);
    const documents = value => roleAttachment.test(value) || publicContactPrefix(value, 'deliverables');
    const lead = before.split(/[,;·]+/).map(s => s.trim()).filter(Boolean);
    if (before && !publicContactPrefix(before, key) &&
        !lead.every(s => documents(s) || s.split(/\s+/).every(word => roleContext.test(word)))) return MASK;
    const [description, ...list] = tail.replace(/[.!]\s*$/, '').split(/[.,;·]+/).map(s => s.trim());
    if (/[자:=]/.test(role[0]) || !(roleDescription.test(description) || roleAttachment.test(description)) ||
        !list.every(s => s === '사업화 자금 지원' || documents(s))) {
      field = before && publicContactPrefix(before, key) && /[.!,;]$/u.test(before) ? before + ' ' + MASK : MASK;
    }
  }
  const link = field.search(linkStart);
  if (link >= 0) field = field.slice(0, link) + MASK;
  // 공개 제출물의 뒤에 붙은 전송 수단만 연락처 표시에서 덜어 낸다. 원문 속 주소와 링크는 앞에서 이미 검사했다.
  const contactCheck = key === 'summary' || key === 'deliverables'
    ? field.replace(publicMailMethod, (_, artifact, method) => artifact + ' '.repeat(method.length))
      .replace(publicMailMethodFirst, method => ' '.repeat(method.length))
    : field;
  const label = (audienceRole ? contactCheck.replace('담당자', '   ') : contactCheck).search(sensitiveLabel);
  // 제목 전체가 정보의 종류, 기능, 출품할 제품으로 이루어진 경우에는 실제 금융 값이 없다.
  if (label >= 0) {
    const publicFinance = key === 'title' ? publicFinancialTitle(field) :
      (key === 'summary' || key === 'deliverables') && publicFinanceDescription(field);
    if (!publicFinance) field = field.slice(0, label) + MASK;
  }
  // (at)로 숨긴 이메일, 주소 조각, 이스케이프한 경로는 위치를 복원하지 않고 칸째 가린다.
  if (/@|\[\s*(?:at|골뱅이|dot)\s*\]|\(\s*(?:at|dot)\s*\)|&(?:#\w+|[a-z]+);|\\/i.test(field)) return MASK;
  const parts = key === 'deliverables' ? field.split(resolution) : [field];
  return parts.map((part, index) => index % 2 ? part : part.replace(secretTokens, MASK)
    .replace(/\b[\w-]{12,}\b/g, word => /[a-z]/i.test(word) && /\d/.test(word) ? MASK : word)
    .replace(digitGroups, MASK)
    .replace(/(?<!\d)\d{4,}(?!\d)/g, (value, offset, line) => {
      // 공고 제목 첫머리의 연도(예: 2026 창업지원사업)와 '2026년'은 보존한다.
      const year = /^(?:19|20)\d{2}$/.test(value);
      if (year && (line[offset + 4] === '년' || (key === 'title' && offset === 0 && /\s/.test(line[offset + 4] || '')))) return value;
      // 제출물에 명시한 원고 분량만 보존한다. 다른 칸과 수량 단위·범위 설명이 없는 긴 숫자는 계속 가린다.
      if (key === 'deliverables' && value.length <= 5 && (offset === 0 || /[\s(,]/u.test(line[offset - 1])) &&
          /^\s*자\s*(?:이내|이하|이상|내외|미만|분량)/u.test(line.slice(offset + value.length))) return value;
      return MASK;
    })).join('')
    .replace(/\s+/g, ' ').trim().slice(0, max);
}

// 기한만 날짜로 해석한다. 마감 칸의 문의 정보나 코드가 날짜 옆에 붙어도 원문은 나가지 않는다.
function calendarDate(year, month, day) {
  const date = new Date(Date.UTC(+year, +month - 1, +day));
  if (date.getUTCMonth() + 1 !== +month || date.getUTCDate() !== +day) return '';
  return date.toISOString().slice(0, 10);
}

const noticeCalendarDate = /(?:^|(?<=\s))(?:오는\s+)?(?:(?:(20\d{2})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일|(20\d{2})-(\d{1,2})-(\d{1,2}))(?:\s*(?:\([월화수목금토일](?:요일)?\)|[월화수목금토일]요일))?(?:에|부터|까지)?(?=\s|$)/gu;
function stripCalendarDates(text) {
  return text.replace(noticeCalendarDate, (whole, year, month, day, isoYear, isoMonth, isoDay) =>
    calendarDate(year || isoYear || 2000, month || isoMonth, day || isoDay) ? ' ' : whole);
}

function deadline(value, label) {
  const fullDate = /^(20\d{2})\s*(?:[-./]|년)\s*(\d{1,2})\s*(?:[-./]|월)\s*(\d{1,2})(?!\d)(?:일|\.)?/;
  const shortDate = /^(\d{1,2})\s*(?:[-./]|월)\s*(\d{1,2})(?!\d)(?:일|\.)?/;
  let text = value.trim();
  const firstCome = /^선착순\s*\(\s*최종\s*(.+)\)$/u.exec(text);
  if (firstCome) text = firstCome[1].trim();
  const from = /^from\b/i.test(text);
  const endPrefix = /^(?:공고일\s*(?:부터|[~∼〜–—-])|[~∼〜]|until\b)\s*/i;
  const endOnly = Boolean(firstCome) || endPrefix.test(text);
  text = text.replace(endPrefix, '').replace(/^(?:오는\s+|from\b\s*)/i, '');
  const start = fullDate.exec(text);
  if (!start) return '';
  const first = calendarDate(start[1], start[2], start[3]);
  if (!first) return '';
  const afterDate = tail => tail.replace(/^\s*(?:\([월화수목금토일](?:요일)?\)\s*)?(?:(?:자정|정오|24(?::00|시(?:\s*0{1,2}분)?)|(?:(?:오전|오후)\s*)?(?:[01]?\d|2[0-3])(?::[0-5]\d|시(?:\s*[0-5]?\d분)?))(?:\s*KST\b)?\s*)?/i, '').trim();
  let rest = afterDate(text.slice(start[0].length));
  const range = /^(?:[~∼〜–—-]|부터|to\b|through\b)\s*/i.exec(rest);
  if (from && !range) return '';
  let date = first;
  if (range) {
    const endText = rest.slice(range[0].length);
    const full = fullDate.exec(endText);
    const end = full || shortDate.exec(endText);
    if (!end) return '';
    date = full ? calendarDate(end[1], end[2], end[3]) : calendarDate(start[1], end[1], end[2]);
    if (!date || date < first) return '';
    rest = afterDate(endText.slice(end[0].length));
  }
  const closing = /^(?:(?:까지|도착분|접수분|유효|시간\s*엄수|(?:접수\s*)?마감)\s*)+/.exec(rest);
  if (closing) rest = rest.slice(closing[0].length).trim();
  if (!rest || rest === '.') return date;

  // '접수 기간' 라벨은 시작 날짜일 수도 있다. 날짜의 역할을 확정할 근거가 없으면
  // 뒤의 발표·심사 날짜나 기타 주석에서 마감일을 추론하지 않는다.
  const explicitEnd = Boolean(range || endOnly || closing);
  if (!explicitEnd && !/마감|기한|deadline/i.test(label)) return '';
  const clauses = rest.replace(/\(([^()]*)\)/g, ',$1,');
  if (/[()]/.test(clauses)) return '';
  const notes = clauses.split(',').map(note => note.trim().replace(/[.!。]$/u, '').trim()).filter(Boolean);
  if (!notes.length) return '';
  // 안내처나 결과 통보를 수식하는 '별도', '추후', '예정'은 마감 확정 여부와 독립적이다.
  const instructions = [
    /^(?:(?:마감|마감\s*시간|\d{1,2}(?:시|:[0-5]\d))\s*)?이후(?:에는)?\s*(?:접수|제출)\s*(?:불가|불가능)$/,
    /^(?:(?:(?:공식|공모전|주최\s*기관)\s*)?(?:홈페이지|웹사이트|누리집|접수\s*사이트|구글\s*폼|네이버\s*폼)(?:에서|를\s*통해|을\s*통해|으로|로)?\s*)?(?:(?:e-?mail|이메일|온라인|방문|우편)(?:으로|로)?\s*)?(?:접수|제출)(?:합니다)?$/i,
    /^(?:(?:대한민국|한국)\s*(?:표준시|시간)|KST|UTC\s*\+\s*0?9(?::00)?)(?:\s*기준)?$/i,
    /^(?:(?:우편|등기)\s*접수(?:는)?\s*)?(?:(?:마감일|당일)\s*)?(?:우체국\s*)?(?:소인분?|도착분)(?:까지|만)?\s*(?:유효|인정)$/,
    /^(?:작품|제출물|파일)\s*(?:규격|양식|형식)(?:을|를)?\s*확인(?:하세요|해\s*주세요)$/,
    /^(?:기간|기한|마감일?)?\s*연장\s*(?:없음|불가)$/,
    /^(?:(?:접수|제출)\s*(?:처|방법|장소)|(?:발표|평가|심사)(?:\s*평가)?\s*일정)(?:은|는)?\s*(?:추후\s*)?별도(?:로)?\s*(?:안내|공지)(?:합니다)?$/,
    /^시간\s*엄수$/,
  ];
  // ‘입상자 발표 예정’만 있으면 앞 날짜가 발표일일 수 있다. 마감 끝 또는 후속 통보 시점도 확인한다.
  const announcement = /^(?:(?:(?:선정|수상|심사|평가|최종)\s*)?결과|(?:합격|수상|선정|당선|입상)(?:자|작)|심사)(?:는|은|를|을|에게)?\s*((?:(?:마감\s*(?:직후|이후)|추후|개별(?:로)?)\s*)*)(?:통보|공지|발표|시작)(?:\s*예정)?$/;
  for (const note of notes) {
    if (instructions.some(pattern => pattern.test(note))) continue;
    const followup = announcement.exec(note);
    if (followup && (explicitEnd || followup[1])) continue;
    const resultLabel = /^(?:(?:결과|선정)\s*발표(?:일)?|발표일|results?\s+(?:announcement|date))\s*[:：]?\s*/i.exec(note);
    if (!resultLabel) return '';
    // 별도 발표일의 달력 유효성만 본다. 반환하는 날짜는 앞에서 확인한 마감이다.
    const resultText = note.slice(resultLabel[0].length);
    const full = fullDate.exec(resultText);
    const resultDate = full || shortDate.exec(resultText);
    if (!resultDate || resultText.slice(resultDate[0].length).trim()) return '';
    if (!(full ? calendarDate(...full.slice(1)) : calendarDate(start[1], ...resultDate.slice(1)))) return '';
  }
  return date;
}

// Gmail과 Outlook의 단일 전달 봉투를 벗긴다. 전달자의 머리말·주소·서명은
// 읽을 칸에 들어가지 않는다. 원제목을 확인할 수 없는 봉투와 다단 전달은 보류한다.
function forwardedContent(lines) {
  const start = lines.findIndex(line => forwardMarker.test(line) || fromHeader.test(line));
  if (start === -1) return null;
  let i = start + (forwardMarker.test(lines[start]) ? 1 : 0);
  let innerTitle = '';
  let hasFrom = false;
  const headerEnd = Math.min(lines.length, i + 50);
  for (; i < headerEnd; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const header = envelopeHeader.exec(line);
    if (!header) break;
    if (fromHeader.test(line)) {
      if (hasFrom) return null;
      hasFrom = true;
    }
    if (/^(?:subject|제목)$/i.test(header[1])) {
      if (innerTitle || !header[2].trim()) return null;
      innerTitle = header[2].trim();
    }
  }
  if (!hasFrom || !innerTitle || forwardPrefix.test(innerTitle) || i === headerEnd) return null;
  const rest = lines.slice(i);
  if (rest.some(line => forwardMarker.test(line) || fromHeader.test(line))) return null;
  return { title: innerTitle, lines: rest, preface: lines.slice(0, start) };
}

// 금융 조치의 종결 어미를 추측하지 않는다. 공모 주제·행사명과 이후의 공개 안내가 모두 확인되어야 한다.
const financialSignal = /결제|금융|핀테크|(?:신용|체크)\s*카드|카드\s*(?:번호|정보|대금)|계좌|통장|예금주|송금|이체|입금|출금|납부|청구|대출|수수료|(?:참가|신청|접수)비|\b(?:payments?|billing|invoices?|transactions?|loans?|repayments?|deposits?|fees?|wire\s+transfer|(?:credit|debit|your)\s+card|card\s+(?:numbers?|details?)|(?:bank\s+)?account\s+(?:numbers?|details?))\b/i;
const financialObject = /(?:(?:전자|간편|모바일)\s*)?결제(?:\s*수단)?|(?:신용|체크)\s*카드(?:\s*(?:번호|정보))?|카드\s*(?:정보|번호)|계좌(?:\s*(?:정보|번호))?|금융|핀테크|송금|이체|대출/u;
const financialOperation = /^(?:등록|변경|확인|입력|선택|갱신)(?:\s*(?:[·ㆍ/,]|및)\s*(?:등록|변경|확인|입력|선택|갱신))*(?:을|를|이|가)?/u;
const subjectNoun = /^(?:안내문?|절차|과정|방법|방식|문구|사용자|인터페이스|UX|UI|앱|애플리케이션|프로그램|서비스|도구|기능|화면|디자인|리디자인|혁신|제작|개발|기획|아이디어|제안서?|방안|사례|도입|다양화|개선안?|영상|포스터|카드뉴스|콘텐츠)$/iu;

function publicFinancialTopic(text) {
  const subject = text.trim().replace(/^(?:공모\s*)?주제(?:는|로는)?\s*[:：]?\s*/u, '');
  const object = financialObject.exec(subject);
  if (!object) return false;
  const prefix = subject.slice(0, object.index).replace(/제\s*(\d+)\s*회/gu, '제$1회').trim();
  if (prefix && !prefix.split(/\s+/u).every(word => audience.test(word) || audienceModifier.test(word) ||
    /^(?:20\d{2}(?:년도?)?|제\d+회|대국민|국제|소상공인|중소기업|새로운|안전한|디지털)$/u.test(word))) return false;

  let rest = subject.slice(object.index + object[0].length).trim();
  let purposeObject = /^[을를]/u.test(rest);
  rest = rest.replace(/^[을를의이가]\s*/u, '');
  const operation = financialOperation.exec(rest);
  if (operation) {
    purposeObject = /[을를]$/u.test(operation[0]);
    rest = rest.slice(operation[0].length).trim();
    // '요청하는 바입니다'에는 제품이 없다. 관형절은 뒤의 화면·앱·문구 같은 명사와 함께 읽는다.
    const feature = /^(?:(?:해|하여)\s*(?:주는|주시는|주던|준|줄)|(?:요청|부탁|필요|요구)(?:하는|한|할|드리는)|요청)\s+(?=(?:앱|애플리케이션|프로그램|서비스|도구|기능|화면|문구|사용자\s*인터페이스)(?:\s|$))/u;
    rest = rest.replace(feature, '');
  }
  const parts = rest.split(/\s+/u);
  if (!subjectNoun.test(parts.at(-1))) return false;
  let hasTopic = false;
  for (const part of parts) {
    // '개선을 위한 아이디어'처럼 목적어가 있는 경우만 연결한다. 마지막 낱말은 위에서 출품 주제로 확인했다.
    if (part === '위한' || part === '위해') {
      if (!purposeObject) return false;
      purposeObject = false;
      hasTopic = false;
      continue;
    }
    const noun = part.replace(/(?:하는|한|을|를|의)$/u, '');
    if (!subjectNoun.test(noun)) return false;
    purposeObject = /[을를]$/u.test(part);
    if (!/^(?:안내문?|절차|과정|방법|방식|사용자)$/u.test(noun)) hasTopic = true;
  }
  return hasTopic;
}

const contestAnnouncement = /^(?:(?:작품|참가자?|참가팀|참여자?|응모|출품)\s*)?(?:모집|공모|신청(?:\s*접수)?|접수|개최)(?:\s*(?:안내|공고))?$|^(?:안내|공고)$/u;
const participantInvitation = /^(?:(?:참가|참여|응모|출품)(?:\s*(?:신청|등록))?|신청)(?:해\s*주세요|하여\s*주시기\s*바랍니다|하세요|하십시오)$/u;
const resultsNotice = /^(?:(?:심사|선정|수상)\s*)?(?:결과|발표\s*일정|심사\s*일정)(?:는|은|를|을)?\s*(?:(?:공식\s*)?(?:홈페이지|누리집|웹사이트)에서\s*)?(?:확인(?:해\s*주세요|하세요|할\s*수\s*있습니다)|발표(?:합니다)?|공지합니다|안내합니다)$/u;

function financialSubtitle(clause) {
  const text = clause.replace(/^주제(?:는)?\s*[:：]?\s*/u, '').trim();
  if (!text) return false;
  if (contestAnnouncement.test(text) || participantInvitation.test(text) || resultsNotice.test(text)) return true;
  if (/^(?:참가비|신청비|접수비)(?:는|가)?\s*(?:무료|없음|없습니다)$/u.test(text)) return true;
  // 실제로 제출을 요구하는 대상이 금융 정보인지 개선안·작품 같은 출품물인지 확인한다.
  const submit = /((?:개선|기획|제안)안|제안서|아이디어|디자인|포스터|영상|작품)(?:을|를)\s*(?:제출|출품)(?:해\s*주세요|하세요|하여\s*주시기\s*바랍니다|해\s*주시기\s*바랍니다)$/u.exec(text);
  if (submit) {
    const work = text.slice(0, submit.index) + submit[1];
    return work === submit[1] || publicFinancialTopic(work);
  }
  // '신용카드 입력이 필요합니다'와 달리 개선이 필요한 대상은 명시된 제품이어야 한다.
  const improvement = /(?:은|는)\s*개선이\s*필요합니다$/u.exec(text);
  if (improvement) {
    const product = text.slice(0, improvement.index);
    return /(?:화면|앱|서비스|기능|도구|절차|인터페이스)$/u.test(product) && publicFinancialTopic(product);
  }
  return publicFinancialTopic(text);
}

function publicFinancialTitle(title) {
  if (!financialSignal.test(title)) return false;
  // 영문도 확인된 행사명 전체만 받는다. 공모가 인용된 청구나 카드 정보 요청은 이 문형에 맞지 않는다.
  if (/^(?:20\d{2}\s+)?(?:electronic\s+|mobile\s+|digital\s+)?payments?\s+(?:innovation|design|technology|service\s+design)\s+(?:contest|competition)$/iu.test(title)) return true;
  let text = title.trim();
  let outside = '';
  const group = /^\[([^[\]]+)\]\s*/u.exec(text);
  if (group) {
    const following = text.slice(group[0].length);
    if (/^(?:공고|공지|안내|외부|공모(?:전)?|지원사업|모집(?:\s*공고)?)$/u.test(group[1]) ||
        publicContactPrefix(group[1], 'organizer')) text = following;
    else { text = group[1]; outside = following; }
  }
  const event = /(공모전|경진\s*대회|지원\s*(?:사업|프로그램)|모집\s*공고)/u.exec(text);
  if (!event) return false;
  const primary = text.slice(0, event.index).trim();
  const financialTheme = publicFinancialTopic(primary);
  if (!financialTheme && primary && !primary.split(/\s+/u).every(word => subjectNoun.test(word) || audience.test(word))) return false;

  const suffix = [text.slice(event.index + event[0].length), outside].filter(Boolean).join(': ');
  const clauses = suffix.replace(/(^|[\s:：;；])(?:공모\s*)?주제(?:는)?\s*[:：]\s*/gu, '$1주제는 ')
    .replace(/^[\s:：-]+|[.!。\s]+$/gu, '').split(/\s*(?:[:：;；.!。]|\s[-–—]\s)\s*/u);
  if (clauses.length === 1 && !clauses[0]) return financialTheme;
  return clauses.every(financialSubtitle) && (financialTheme || clauses.some(clause => financialSignal.test(clause)));
}

function privateTitle(title) {
  if (!financialSignal.test(title)) return privateSubject.test(title);
  return personalSubject.test(title) || !publicFinancialTitle(title);
}

const bodyBullets = '-*•▪□■○';
const lineBreakChar = /[\n\r\u2028\u2029]/u;
// 「라벨: 값」 줄을 첫 쌍점에서 한 번만 나눈다. 정규식으로 읽으면 긴 공백 줄에서 앞뒤 공백을 세제곱으로 되짚는다.
// 결과는 /^\s*[-*•▪□■○]?\s*([^:]{1,45}?)\s*:\s*(\S.*)$/u와 같다.
function labeledBodyLine(line) {
  const colon = line.indexOf(':');
  if (colon < 1) return null;
  const value = line.slice(colon + 1).trimStart();
  if (!value || lineBreakChar.test(value)) return null;
  const prefix = line.slice(0, colon);
  let start = prefix.length - prefix.trimStart().length;
  if (start < prefix.length && bodyBullets.includes(prefix[start])) start += 1;
  const rest = prefix.slice(start);
  start += rest.length - rest.trimStart().length;
  const end = prefix.trimEnd().length;
  // 공백과 글머리표만 있으면 정규식은 마지막 한 글자를 라벨로 삼는다.
  const label = end > start ? prefix.slice(start, end) : prefix.at(-1);
  if (label.length > 45 && Array.from(label).length > 45) return null;
  return [line, label, value];
}
const bodyTransaction = /결제|송금|이체|입금|출금|납부|납입|지불|카드\s*(?:번호|정보|대금)|(?:신용|체크)\s*카드|계좌|통장\s*번호|(?:참가|신청|접수|등록)비|수수료|\b(?:pay(?:ment|ments)?|paid|billing|invoices?|remit(?:tance)?|deposits?|withdrawals?|wire\s+(?:the\s+)?(?:money|funds|transfer)|(?:send|transfer)\s+(?:the\s+)?(?:money|funds)|(?:credit|debit|your)\s+card|card\s+(?:numbers?|details?)|bank(?:ing)?\s+account|account\s+(?:numbers?|details?)|(?:application|registration|entry)\s+fees?)\b/iu;
const freeEntry = /^(?:(?:참가비|신청비|접수비|등록비|수수료)\s*(?:[:은는가]\s*)?(?:무료(?:입니다)?|없음|없습니다|면제|0\s*원)|no\s+(?:application|registration|entry)\s+fee)[.!]?$/iu;
// 번호는 줄 끝의 값이어야 한다. 번호 뒤에 송금 방법이나 다른 지시가 붙으면 데이터 예외가 아니다.
const financialData = /(?:계좌(?:\s*번호)?|카드\s*번호|통장\s*번호|\b(?:bank\s+account|account|card)\s+number)(?:\s*[:=])?\s*\d(?:[ -]?\d){3,31}[.)]?$/iu;
const accountAction = /입력|갱신|등록|변경|확인|보내|제공|알려|부탁|요청|\b(?:enter|update|register|change|verify|send|provide|confirm)\b/iu;
const amountTransfer = /(?:(?<!\d)\d[\d,.]{0,18}\s*(?:만\s*)?원|돈|금액)(?:을|를)?\s*(?:보내|부쳐)|\b(?:wire|transfer|send)\s+(?:[$€£₩]\s*)?\d/iu;

function publicFinanceDescription(value) {
  const text = value.trim().replace(/[.!。]$/u, '').trim();
  // 공고라는 설명이 붙어도 앞에 남은 내용 전체가 작품·기능을 가리켜야 한다.
  const topic = text.replace(/(?:을|를)\s*(?:주제로\s*(?:한|하는)\s*(?:작품|영상|아이디어)|작품으로)\s*(?:을|를)?\s*모집합니다$|(?:을|를)\s*(?:모집합니다|공모합니다)$/u, '');
  return (topic !== text && publicFinancialTopic(topic)) || (financialObject.test(text) && financialSubtitle(text));
}

// 금융 낱말이 주최 기관이나 산업 분야의 일부이면 라벨과 고유명/분야명 전체를 함께 확인한다.
const financialIndustry = /^(?:(?:금융|디지털|전자|간편|모바일|온라인|국제|해외|카드|은행)\s*){0,3}(?:금융|핀테크|결제|송금|이체|신용카드|체크카드)(?:\s*(?:산업|서비스|기술|디자인|분야))?$/u;
const awardFund = /(?:상금|지원금|장학금|포상금|보조금)(?:은|는|을|를|이|가)?/.source;
const awardRecipient = /(?:수상자|입상자|선정자|선정\s*(?:팀|기관|업체))(?:의)?\s*(?:본인\s*)?(?:명의(?:의)?\s*)?계좌(?:에|로)/.source;
const awardPayment = /(?:일괄\s*)?(?:지급|(?:지급|송금|입금|이체)(?:합니다|됩니다|\s*예정(?:입니다)?))[.!。]?/.source;
const publicAward = new RegExp('^(?:' + awardFund + '\\s*' + awardRecipient + '|' +
  awardRecipient + '\\s*' + awardFund + ')\\s*' + awardPayment + '$', 'u');
function publicFinanceField(label, value, key) {
  if (key === 'organizer') {
    const agency = /^(?:(?:한국|전국)\s*)?(.{1,35}?)(?:\s*(?:연구원|진흥원|위원회|협회|재단|공단|공사|센터|원))$/u.exec(value);
    return !!agency && financialIndustry.test(agency[1]);
  }
  if (/^(?:(?:공모|지원|모집|사업)\s*)?(?:분야|부문)$/u.test(label)) {
    return value.split(/\s*(?:[,·ㆍ/]|및|또는)\s*/u).every(part => financialIndustry.test(part) || subjectNoun.test(part));
  }
  if (!/^(?:(?:시상|수상|포상|지원|선정)\s*(?:내용|내역|혜택|계획)?|혜택|상금)$/u.test(label) &&
      key !== 'summary' && label) return false;
  // 지급 주체는 공고 기관이고 수혜자는 수상자/선정자다. 송금·등록을 요구하거나 뒤에 다른 지시가 있으면 일치하지 않는다.
  const subsidy = /^(?:(?:카드|결제|송금|이체|카드\s*결제)\s*)?(?:수수료|참가비|신청비|접수비|등록비)(?:의|를|는|은)?\s*(?:최대\s*)?(?:전액|일부|(?:100|\d{1,2})\s*%)(?:를|까지)?\s*(?:지원|환급|감면|보조)(?:합니다|됩니다|\s*예정(?:입니다)?)?[.!。]?$/u;
  return publicAward.test(value) || subsidy.test(value);
}

const accountTarget = /계좌|통장|(?:신용|체크)\s*카드|카드\s*(?:번호|정보|대금)|결제|송금|이체|\b(?:payments?|(?:credit|debit)\s+card|card\s+(?:numbers?|details?)|(?:bank\s+)?account\s+(?:numbers?|details?))\b/iu;
const numberStart = '(?:^|(?<=[\\s\\p{P}]))';
// 번호표·번호판은 물품명이다. 번호대로·번호입니다처럼 문법적으로 이어 쓴 표현은 번호 참조다.
const numberEnd = /(?!표(?!시)|판(?!정)|순)/u.source;
const informationEnd = '(?=$|[^\\p{L}\\p{N}]|(?:[은는이가을를만도와과에의]|처럼|대로|라도|인지|입니다|이라고|이라도|으?로|에서|에게|께|부터|까지)' +
  particleTail + '(?=$|[^\\p{L}\\p{N}]))';
const refersToNumber = new RegExp('(?:이|그|위|해당|앞의|위의)\\s*(?:번호' + numberEnd + '|정보' + informationEnd + ')|' +
  numberStart + '번호' + numberEnd + '|\\b(?:number|(?:this|that|above)\\s+(?:information|details))\\b', 'iu');
const entryIdentifier = '(?:(?:공고|공지|접수|(?:참가|참여|응모|신청|출품)(?:자|팀)?|작품|추첨)(?:별)?|' +
  submissionUnit + ')(?:\\s*(?:배정|부여|관리|식별|고유|접수|심사|평가|선정|결과))?\\s*번호' + numberEnd;
const identifierList = entryIdentifier + '(?:\\s*(?:와|과|및|또는|·|/)\\s*' + entryIdentifier + ')*';
const publicEntryNumber = new RegExp(numberStart + identifierList +
  '(?:\\s*\\(\\s*(?:(?:또는|및)\\s*)?' + identifierList + '(?:\\s*포함)?\\s*\\))?', 'u');
const scopedNumberWithoutPurpose = new RegExp(numberStart + submissionUnit + '\\s*번호' + numberEnd, 'u');
// 실제 계좌가 위에 쓰일 수 있어 '위/앞의 번호'는 공개 번호의 지시어로 단정할 수 없다.
const linkedNumber = /(?:해당|이|그)\s*번호/u;
const numberPredicate = /(?:(?:표시|사용|활용|기재|공개|발표|게시|구분|식별|배정|부여)(?:합니다|됩니다|하며|되며|하고|되고|했습니다|되었습니다|될\s*예정입니다)|쓰(?:입니다|이며|이고))$/u;
const publicPublicationPlace = /^(?:공고|공지|결과|발표|명단|목록)(?:에서|으로|에는|에도|에|로|의|을|를|와|과)?$/u;
// 공시한다는 능동문은 공고·명단처럼 공개되는 자리와 게시·표시 동사가 함께 있어야 한다.
const publicPosting = /(?:^|\s)(?:공고|공지|결과|명단|목록)(?:에서|에는|에도|에)(?=\s|$)/u;
const postNumber = /^(?:표시|기재|공개|발표|게시)/u;
const publicManner = /^(?!개인적|사적|비공개|비밀|별개|별도|무관|대신)[가-힣]{2,3}(?:적으로|하게|되게)$/u;
const numberUseWord = /^(?:함께|같이|각각|자동으로|순서대로|(?:참가|접수|응모|출품|작품|구분|추첨|심사|평가|선정|수상|결과|발표|공고|공지|목록|순서|순번|명단|홈페이지|누리집)(?:에서|으로|에는|에도|에|로|의|을|를|와|과)?)$/u;
const issueEvent = /(?:접수|신청|참가|응모|출품|심사|선정|발표)(?:\s*(?:완료|승인|마감))?/.source;
const issueCondition = new RegExp('(?:^|(?<=\\s))' + issueEvent +
  '(?:\\s*(?:순서|순번|기준|시점|일정)(?:에\\s*따라|대로)|\\s*(?:즉시|직후|이후|전후|후|시))(?=\\s|$)', 'gu');
const issueChannel = /(?:^|(?<=\s))(?:문자(?:\s*메시지)?|메일|전자\s*우편|우편|누리집|홈페이지|안내문|신청서|(?:(?:공식|신청|접수)\s*)?시스템)(?:으로|로|에서|에|[을를]\s+통해(?:서)?)(?=\s|$)/gu;
const issueManner = /(?:^|(?<=\s))(?:자동|수동|일괄|순차|무작위)(?:으?로|적으로)?(?=\s|$)/gu;

function publicNumberIssue(clause, mention) {
  // 공개 번호 자체가 배정·안내의 주어인 수동문이다. 지정된 발급 조건과 통지 수단만 걷어 낸다.
  const tail = clause.slice(mention.index + mention[0].length);
  const issue = /^(?:는|가|도)\s*(.*?)(?:부여|배정|발급|안내|통지)(?:됩니다|되며|되면|되고|되었습니다|될\s*예정입니다)$/u.exec(tail);
  if (!issue) return false;
  const conditions = (clause.slice(0, mention.index) + ' ' + issue[1]).trim();
  return !stripNoticeSchedule(conditions).replace(issueCondition, ' ').replace(issueChannel, ' ').replace(issueManner, ' ').trim();
}

function describesPublicNumber(clause, mention, referring = false) {
  const tail = clause.slice(mention.index + mention[0].length);
  const predicate = numberPredicate.exec(tail);
  if (!predicate) return false;
  const use = tail.slice(0, predicate.index).replace(/^(?:는|가|도|를|로)\s*/u, '');
  // 번호 앞뒤의 용도·장소·부사는 순서를 바꿀 수 있다. '별도로'처럼 다른 대상을 지정하는 말은 남는다.
  const context = (clause.slice(0, mention.index) + ' ' + use).trim();
  // 예비·최종 결과는 하나의 공시 대상으로 읽는다. 다른 명사의 수식어를 덜어 내지는 않는다.
  const resultContext = context.replace(/(?:^|(?<=\s))(?:예비|중간|최종|예선|본선|제?\d{1,2}차)\s*(?=(?:(?:심사|평가|선정|수상|발표)\s*)?결과)/gu, '')
    .replace(/(^|\s)(심사|평가|선정|수상|발표)(?=결과)/gu, '$1$2 ');
  const words = resultContext ? resultContext.split(/\s+/u) : [];
  if (referring && /(?:합니다|하며|하고|했습니다)$/u.test(predicate[0])) {
    const postsResults = postNumber.test(predicate[0]) && publicPosting.test(resultContext);
    const explainsUse = /^(?:사용|활용)/u.test(predicate[0]) && words.some(word => /^(?:추첨|심사|접수)(?:에|에서|의)?$/u.test(word));
    if (!postsResults && !explainsUse) return false;
  }
  // 공개 번호의 용도와 공고의 공시 행위가 이미 확인된 절에서만 부사형 수식을 허용한다.
  const publishing = postNumber.test(predicate[0]) && words.some(word => publicPublicationPlace.test(word));
  return words.every(word => numberUseWord.test(word) || (publishing && publicManner.test(word)));
}

const numberLinkBreak = /(?<=하며|되며|이며|하고|되고|이고)\s+(?=(?:해당|이|그|위|앞의)\s*번호)/u;
function numberClauses(value) {
  // 문장부호로 먼저 나누고 그 양옆 공백만 덜어 낸다. '\s*[,.]\s*'로 나누면 긴 공백을 위치마다 다시 훑는다.
  const parts = value.split(/[,，.;!?。；]/u);
  return parts.flatMap((part, index) => {
    const clause = index < parts.length - 1 ? part.trimEnd() : part;
    return (index ? clause.trimStart() : clause).split(numberLinkBreak);
  });
}

function unresolvedNumberReference(value) {
  if (!refersToNumber.test(value) && !scopedNumberWithoutPurpose.test(value)) return false;
  let explainingEntryNumber = false;
  for (const clause of numberClauses(value)) {
    if (!clause) continue;
    const named = publicEntryNumber.exec(clause);
    if (named) {
      const other = clause.slice(0, named.index) + clause.slice(named.index + named[0].length);
      if (refersToNumber.test(other) || scopedNumberWithoutPurpose.test(other)) return true;
      explainingEntryNumber = publicNumberIssue(clause, named) || describesPublicNumber(clause, named);
      // '개인별'은 대상의 단위다. 번호의 발급·공시·용도가 분명해야 계좌와 분리할 수 있다.
      if (!explainingEntryNumber && scopedNumberWithoutPurpose.test(named[0])) return true;
    } else if (refersToNumber.test(clause) || scopedNumberWithoutPurpose.test(clause)) {
      const reference = linkedNumber.exec(clause);
      if (!explainingEntryNumber || !reference || !describesPublicNumber(clause, reference, true)) return true;
    } else {
      explainingEntryNumber = false;
    }
  }
  return false;
}
const possibleOperation = /(?:입력|갱신|등록|변경|확인)(?=$|\s|[을를이가해하])|\b(?:enter|update|register|change|verify|confirm)\b/iu;
const publicSite = /(?:공식\s*)?(?:홈페이지|누리집|웹사이트)(?:에서|에|를|을)?/u;
function publicNoticeStep(text) {
  const step = /^(.*?)(입력|갱신|등록|변경|확인|신청|제출|출품)\s*(?:(?:해|하여)\s*주(?:세요|십시오)|(?:하|(?:해|하여)\s*주)시(?:기|길)(?:를)?\s*바랍니다|하세요|하십시오|부탁드립니다|할\s*수\s*있습니다)?$/u.exec(text.trim());
  if (!step) return false;
  const before = step[1].trim();
  const object = before.replace(publicSite, '').trim();
  if (/^(?:(?:참가|참여|응모|출품|접수|신청|제출)\s*)?(?:참가|참여|응모|출품|접수|신청|신청서|서류|제출물|작품|영상|제안서)(?:을|를|은|는)?$/u.test(object)) return true;
  if (step[2] !== '확인') return false;
  // '신청 기간', '응모 자격' 등 이미 허용한 공고 항목은 그 자체가 확인 대상이다.
  if (bodyFields.some(([, label]) => label.test(object.replace(/(?:은|는|을|를)$/u, '')))) return true;
  // 확인 대상인 사이트는 목적격 조사를 생략할 수 있다. '에서'나 '에'만 남으면 장소다.
  if (!object) return /^(?:공식\s*)?(?:홈페이지(?:를)?|누리집(?:을)?|웹사이트(?:를)?)$/u.test(before);
  return /^(?:(?:자세한|상세한|상세)\s*)?(?:(?:공모|접수|모집|신청|참가|참여|출품|응모|제출|심사|선정)\s*)?(?:내용|안내|방법|일정|요강|공고|결과|접수|자격|기한)(?:을|를|은|는)?$/u.test(object);
}

const designSpecAt = new RegExp('(?:\\s+(?:' + submissionSpec + ')|\\s*\\(\\s*(?:' + submissionSpec +
  ')\\s*\\)|' + submissionMeasure.source + ')(?=$|\\s|\\()', 'iuy');
function publicDesignArtifact(text) {
  const name = text.trim();
  // 제출할 제품의 종류와 산출물 이름이 어구 끝에 있어야 한다. 그 앞은 채널, 사용자 유형 또는 기능의 대상으로 제한한다.
  const head = /(?:입력|갱신|등록|변경|확인)\s*(?:화면|양식|인터페이스|앱|서비스)(?:\s*(?:시안|디자인|설계서|기획서|모형|프로토타입))?/u.exec(name);
  if (!head) return false;
  // 제품명 뒤의 수량과 형식은 한 번씩 순서대로 읽고, 규격 이외의 문장이 남으면 보류한다.
  let end = head.index + head[0].length;
  while (end < name.length) {
    designSpecAt.lastIndex = end;
    if (!designSpecAt.test(name)) return false;
    end = designSpecAt.lastIndex;
  }
  // '~을 위한'은 목적을 설명한다. 조사를 뗀 뒤 그 대상도 공개 역할·기능인지 확인한다.
  const modifiers = name.slice(0, head.index).trim().replace(/(?:을|를)\s+위한$/u, '').trim();
  if (!modifiers) return true;
  const roles = /^(?:회원|이용자|사용자|관리자|운영자|참가자|참여자|신청자)(?:용|의)?$/u;
  return modifiers.split(/\s+/u).every((word, index, words) => roles.test(word) || subjectNoun.test(word) ||
    publicContactPrefix(word, 'deliverables') || (word === '권한' && index > 0 && roles.test(words[index - 1])) ||
    /^(?:신규|온라인|모바일|디지털|웹|정보|기본|프로필|참가|신청|작품)$/u.test(word));
}

function unclearFinancialAction(value, key) {
  if (!possibleOperation.test(value)) return false;
  return value.split(/[.;!?。；]/u).some(clause => {
    const text = clause.trim();
    if (!possibleOperation.test(text) || financialSubtitle(text)) return false;
    if ((key === 'deliverables' || key === 'summary') && publicDesignArtifact(text)) return false;
    // '참가 등록 후 작품 제출'은 각 단계의 목적어가 모두 확인되어야 한다. 공백은 덩어리의 첫 자리에서만 읽는다.
    return !text.split(/(?:하신|한)?(?<!\s)\s+(?:후|뒤)(?:에)?\s+|하고\s+/u).every(publicNoticeStep);
  });
}

function* currentMessageLines(sections) {
  for (const lines of sections) {
    for (const line of lines) {
      if (/^\s*>/u.test(line)) continue;
      if (quoteStart.test(line)) break;
      if (line.trim()) yield line;
    }
  }
}

function privateFinancialBody(sections, hasFinancialTitle) {
  let hasAccountNumber = false;
  let hasAccountTarget = hasFinancialTitle;
  let hasNumberReference = false;
  let hasUnclearAction = false;
  for (const line of currentMessageLines(sections)) {
    if (privateBody.test(line)) return true;
    const match = labeledBodyLine(line);
    const key = match && bodyFields.find(([, label]) => label.test(match[1]))?.[0];
    const value = (key ? match[2] : line).trim();
    if (amountTransfer.test(value)) return true;
    if (!bodyTransaction.test(value)) {
      const continuation = match ? match[2].trim() : value;
      hasNumberReference ||= unresolvedNumberReference(continuation);
      hasUnclearAction ||= unclearFinancialAction(continuation, key);
      continue;
    }
    // 단독 계좌/카드 번호는 기존 마스킹 대상이다. 같은 줄에 별도 조치가 있으면 보류한다.
    const rest = value.replace(financialData, '');
    if (rest !== value && !bodyTransaction.test(rest) && !accountAction.test(rest)) {
      hasAccountNumber = true;
      hasAccountTarget = true;
      continue;
    }
    if (freeEntry.test(value)) continue;
    if (key !== 'organizer' && accountTarget.test(value)) hasAccountTarget = true;
    if (publicFinanceField(match?.[1] || '', match?.[2].trim() || value, key)) continue;
    if ((key === 'summary' || key === 'deliverables' || !match) && publicFinanceDescription(value)) continue;
    return true;
  }
  // 공고 안내나 빈 줄, 허용 칸의 순서는 이미 얻은 금융 대상과 후속 지시의 관계를 바꾸지 않는다.
  return (hasAccountNumber && hasNumberReference) || (hasAccountTarget && hasUnclearAction);
}

function parseNotice(subject, body) {
  let title = normalize(subject).trim();
  const isForward = forwardPrefix.test(title);
  if (isForward) title = title.replace(forwardPrefix, '');
  if (!title || title.length > 1000 || /\n/.test(title)) return { status: 'skipped', reason: 'unreadable' };
  if (forwardPrefix.test(title) || privateTitle(title)) return { status: 'skipped', reason: 'private' };
  const decoded = normalize(body);
  if (/=\?[a-z0-9_-]+\?[bq]\?|(?:=[\da-f]{2}){2,}|<\s*!doctype|<\/?(?:html|head|body|div|table|span|script|style|form|iframe|input|meta|a|img|p|br)\b/i.test(decoded + '\n' + title)) {
    return { status: 'skipped', reason: 'unreadable' };
  }
  let lines = decoded.split('\n');
  const sections = [];
  let hasFinancialTitle = accountTarget.test(title);
  if (isForward) {
    const forwarded = forwardedContent(lines);
    if (!forwarded) return { status: 'skipped', reason: 'unrecognized' };
    sections.push(forwarded.preface);
    ({ title, lines } = forwarded);
    hasFinancialTitle ||= accountTarget.test(title);
  }
  if (privateTitle(title) || /개인\s*일정|내부\s*회의|(?:내|집)\s*주소|사적인|개인\s*문의|security code|\b(?:otp|2fa|mfa)\b/i.test(title)) {
    return { status: 'skipped', reason: 'private' };
  }
  const kind = contest.test(title) ? 'contest' : support.test(title) ? 'support' : '';
  if (!kind) return { status: 'skipped', reason: 'unrecognized' };
  sections.push(lines);
  if (privateFinancialBody(sections, hasFinancialTitle)) return { status: 'skipped', reason: 'private' };
  const fields = {};
  for (const line of lines) {
    if (quoteStart.test(line)) break;
    const match = labeledBodyLine(line);
    if (!match) continue;
    const key = bodyFields.find(([, label]) => label.test(match[1]))?.[0];
    if (!key || Object.hasOwn(fields, key)) continue;
    const safe = key === 'deadline' ? deadline(match[2], match[1]) : safeField(match[2], key === 'summary' ? 400 : 180, key);
    if (safe && safe !== MASK) fields[key] = safe;
  }
  const safeTitle = safeField(title, 180, 'title');
  if (!safeTitle || safeTitle === MASK || !Object.keys(fields).length) return { status: 'skipped', reason: 'unrecognized' };
  return { status: 'notice', notice: { kind, title: safeTitle, ...fields } };
}

function prepareLocalNotice(read) {
  try {
    const message = read();
    if (message) return parseNotice(message.subject, message.body);
  } catch (error) {
    if (error?.code === 'MAIL_RUNTIME') throw error;
  }
  return { status: 'skipped', reason: 'unreadable' };
}

function prepareNotice(raw) {
  return prepareLocalNotice(() => readMail(raw));
}

async function dispatchNotice(raw, send) {
  const result = prepareNotice(raw);
  if (result.status === 'notice') await send(result.notice);
  return result;
}

async function readLocalFile(file) {
  try {
    const handle = await fs.promises.open(file, 'r');
    try {
      const { size } = await handle.stat();
      if (!size || size > MAX_MAIL_BYTES) return null;
      const bytes = Buffer.alloc(size + 1);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
        if (!bytesRead) break;
        offset += bytesRead;
      }
      return offset === size ? bytes.subarray(0, size) : null;
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}

async function scan(input) {
  const stat = await fs.promises.lstat(input);
  if (stat.isFile() && /\.eml$/i.test(input)) {
    return { results: [prepareNotice(await readLocalFile(input))] };
  }
  if (!stat.isDirectory()) throw new Error('EML_INPUT');

  const entries = await fs.promises.readdir(input, { withFileTypes: true });
  const files = entries.filter(entry => entry.isFile() && /\.eml$/i.test(entry.name))
    .map(entry => path.join(input, entry.name)).sort();
  const results = new Array(files.length);
  let pending = [], bytes = 0;
  function flush() {
    if (!pending.length) return;
    const messages = readMailBatch(pending.map(item => item.raw));
    for (const [offset, message] of messages.entries()) {
      results[pending[offset].index] = prepareLocalNotice(() => message);
    }
    pending = [];
    bytes = 0;
  }
  for (const [index, file] of files.entries()) {
    const raw = await readLocalFile(file);
    if (!raw) {
      results[index] = { status: 'skipped', reason: 'unreadable' };
      continue;
    }
    if (pending.length === MAX_BATCH_MAILS || bytes + raw.length > MAX_BATCH_BYTES) flush();
    pending.push({ index, raw });
    bytes += raw.length;
  }
  flush();
  return { results };
}

if (require.main === module) {
  if (process.argv.length !== 3) {
    console.error('사용법: node tools/수집/공고메일.js <.eml 파일 또는 폴더>');
    process.exitCode = 2;
  } else {
    scan(process.argv[2]).then(result => console.log(JSON.stringify(result)), (error) => {
      console.error(error?.code === 'MAIL_RUNTIME' ? '메일 해석기를 실행할 수 없습니다.' : 'EML 파일 또는 폴더를 열 수 없습니다.');
      process.exitCode = 2;
    });
  }
}

module.exports = { prepareNotice, dispatchNotice, scan };
