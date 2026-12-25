// PATH 「내 길」 서류 자료. 대학 요강과 KVAC 몽골 누리집에서 2026-11-22에 직접 읽은 것만 적는다.
// 확인하지 못한 것은 적지 않고, 요강이 둘로 읽히는 곳은 unclear로 그대로 보인다. 학생의 「준비했어요」는 확인이 아니다.
import { isDay } from './study-shape.mjs';
import { PROGRAMS } from './study-data.mjs';

const L = (ko, en) => Object.freeze({ ko, en });
const freeze = (o) => Object.freeze(o);

export const DOC_STAGES = Object.freeze(['apply', 'admitted', 'visa']);

const KVAC_D2 = freeze({ title: L('KVAC 몽골 「유학(D-2-1~D-2-4)」 서류 목록', 'KVAC Mongolia student visa (D-2) document list'), url: 'https://www.visaforkorea.mn/ko/study-visa-d-2-1d-2-4' });
const KVAC_D4 = freeze({ title: L('KVAC 몽골 「한국어연수(D-4-1)」 서류 목록', 'KVAC Mongolia language trainee visa (D-4-1) document list'), url: 'https://www.visaforkorea.mn/ko/korean-language-trainee-d-4-1' });

// only: 출처가 「해당자만」이나 「가진 사람만」이라고 적은 서류({ cond: 원문 조건 }). 화면은 그 묶음 안에 접어 둔다.
// unclear: 학생이 물어봐야 하는 것 한두 문장. 화면이 「대학에 물어볼 것」(비자 서류는 「KVAC에 물어볼 것」)을 앞에 붙인다.
// paper · due · brief: 준비 탭의 짧은 줄(prep-ui). 원본인지 사본인지, 날짜 조건, 한두 문장이다. 셋이 모두 없으면 준비 탭이 from · when · note를 그대로 보인다.
//   내 길과 서류 점검 · 물어보기는 늘 when · note의 온 글을 쓴다. 짧은 줄의 숫자는 온 글에 있는 숫자여야 검사를 지난다.
//   brief는 대학이 수도권인지에 따라 값이 다르면 { local, metro }로 나눠 적는다.
const doc = (id, stage, name, extra = {}) => freeze({ id, stage, name, from: null, when: null, note: null, unclear: null, only: null, paper: null, due: null, brief: null, ...extra });
const only = (ko, en) => freeze({ cond: L(ko, en) });
const ORIGINAL = L('원본', 'Original'), COPY = L('사본', 'Copy'), BOTH = L('원본과 사본', 'Original and copy'), SCAN = L('원본을 스캔', 'Scan of the original');
const APOSTILLE = L('아포스티유는 서류를 뗀 나라의 정부가 진짜라고 확인해 주는 인증이에요.', 'An apostille is the issuing country’s official proof that a document is genuine.');
const tag = (ko, en) => freeze([L(ko, en)]);

/* ── 과정별 원서 · 합격 뒤 서류 ── */

const JBNU_UG = freeze({
  source: freeze({ title: L('전북대학교 2027학년도 전기 학부 외국인특별전형 모집요강', 'Jeonbuk National University, Spring 2027 undergraduate international admissions guide'), url: 'https://ioffice.jbnu.ac.kr/bbs/ioffice/5310/401304/artclView.do' }),
  id: 'docs-jbnu-ug',
  intake: '2027-spring',
  checkedAt: '2026-12-25',
  term: L('2027학년도 전기 요강 기준', 'Based on the Spring 2027 guide'),
  ask: L('전북대 국제협력과(admissionu@jbnu.ac.kr, 요강 15쪽)', 'JBNU Office of International Affairs (admissionu@jbnu.ac.kr, guide p. 15)'), // 공개허용: 대학이 공개 요강에 적은 입학 업무 연락처
  how: L('UWAY에서 온라인으로 접수하고(성적증명서와 사진 파일을 올려요), 서류는 우편이나 방문으로 국제협력과에 내요. 전형료는 80,000원이에요.', 'Apply online on UWAY (you upload your transcript and photo), then send the documents to the Office of International Affairs by post or in person. The application fee is ₩80,000.'),
  howShort: L('UWAY에서 온라인으로 접수하고 서류는 우편이나 방문으로 내요.', 'Apply online on UWAY, then send the documents by post or in person.'),
  mail: L('54896 전북 전주시 덕진구 백제대로 567 JBNU 인터내셔널센터 3층 국제협력과', 'Office of International Affairs, 3rd Floor, JBNU International Center, 567 Baekje-daero, Deokjin-gu, Jeonju-si, Jeollabuk-do 54896, Republic of Korea'),
  rules: [
    L('원본을 내는 것이 원칙이에요. 원본을 다시 받을 수 없으면 발급기관의 원본대조필 사본이나 공증본 원본을 내요.', 'Originals are the rule. If you cannot get another original, submit a copy certified by the issuing office or a notarized copy.'),
    L('한국어나 영어가 아닌 서류는 번역본이 꼭 필요해요. 공증받지 않은 번역본에는 번역자확인서와 번역자 졸업증을 더 내요.', 'Documents not in Korean or English need a translation. An unnotarized translation also needs the translator confirmation form and the translator’s diploma.')
  ],
  unclear: [L('번역 형식이 요강의 두 곳에서 달라요. 앞쪽은 공증 없는 번역에 번역자확인서를 붙이면 된다고 하고, 서류 표는 「번역회사의 번역본」을 말해요. 개인 번역을 받아 주는지 대학에 먼저 물어보세요.', 'The guide describes translations in two ways: one part accepts an unnotarized translation with the translator form, the document table asks for a translation by a translation company. Ask the university whether a personal translation is accepted.')],
  docs: [
    doc('jbnu-ug-forms', 'apply', L('입학지원서, 유학경비부담서약서, 개인정보이용동의서', 'Application form, financial guarantee pledge, privacy consent'), { note: L('온라인 접수에서 작성한 뒤 출력해 서명해요.', 'Fill them in during online application, then print and sign.') }),
    doc('jbnu-ug-grad', 'apply', L('고등학교 졸업(예정)증명서', 'High school (expected) graduation certificate'), {
      paper: ORIGINAL,
      brief: L('졸업예정자는 졸업예정증명서를 먼저 내고, 졸업증명서는 2월 19일까지 내요.', 'If you are about to graduate, submit the expected-graduation certificate first and the graduation certificate by Feb 19.'),
      note: L('원본이 원칙이에요. 졸업예정자는 졸업예정증명서를 먼저 내고, 졸업증명서는 2027-02-19까지 내요.', 'Original as a rule. If you are about to graduate, submit the expected-graduation certificate first and the graduation certificate by 2027-02-19.'),
      unclear: L('졸업증명서에도 아포스티유를 받아야 하는지, 아래 학력인증서만 내면 되는지 모집요강에 없어요.', 'The guide does not say whether the graduation certificate itself needs an apostille or whether the diploma verification below is enough.')
    }),
    doc('jbnu-ug-transcript', 'apply', L('고등학교 전 과정 성적증명서', 'High school transcript (all years)'), {
      paper: L('원본과 번역본', 'Original and translation'),
      brief: L('온라인 접수 때 파일로도 올려요. 졸업예정자는 지금까지의 성적표를 먼저 내고, 졸업한 뒤 최종본을 더 내요.', 'Also upload it during online application. If you are about to graduate, submit your current transcript first and the final one after graduation.'),
      note: L('원본과 번역회사 번역본, 또는 공증받은 사본이에요. 온라인 접수 때 파일로도 올려요. 졸업예정자는 지금까지의 성적표를 내고 졸업 뒤 최종본을 더 내요.', 'The original with a translation company’s translation, or a notarized copy. Also upload it during online application. If you are about to graduate, submit your current transcript and the final one after graduation.'),
      unclear: L('성적증명서에도 아포스티유가 필요한지 모집요강의 두 곳이 달라요. 서류 표에는 없고 학력인증 안내에는 있어요.', 'The guide differs on whether the transcript needs an apostille: the document table does not mention it, but the verification section does.')
    }),
    doc('jbnu-ug-verify', 'apply', L('고등학교 졸업 학력인증서(아포스티유)', 'High school diploma verification (apostille)'), {
      paper: ORIGINAL, brief: L(`${APOSTILLE.ko} 졸업예정자는 2월 19일까지 내요.`, `${APOSTILLE.en} If you are about to graduate, submit it by Feb 19.`),
      note: L('원본을 내요. 몽골은 아포스티유 협약국이라 아포스티유 확인서를 받아요. 졸업예정자는 2027-02-19까지 내요.', 'Submit the original. Mongolia is an apostille country, so you get an apostille certificate. If you are about to graduate, submit it by 2027-02-19.')
    }),
    doc('jbnu-ug-family', 'apply', L('가족관계증명서와 부모 여권 사본', 'Family relation certificate and parents’ passport copies'), { paper: L('증명서는 원본과 번역본', 'Certificate: original and translation'), brief: L('부모 두 사람의 여권 사본을 내요. 여권이 없으면 신분증 사본을 내요. 본인과 부모의 이름과 국적이 보여야 해요.', 'Copies of both parents’ passports, or ID cards if they have no passport. Your and your parents’ names and nationalities must be visible.'), note: L('증명서는 원본과 번역회사 번역본, 또는 공증받은 사본이에요. 부모 두 사람의 여권 사본(여권이 없으면 신분증 사본)을 내고, 본인과 부모의 이름과 국적이 보여야 해요.', 'The certificate as an original with a translation company’s translation, or a notarized copy. Add copies of both parents’ passports (or ID cards if they have no passport); names and nationalities must be visible.') }),
    doc('jbnu-ug-language', 'apply', L('한국어 성적 서류(TOPIK 성적표나 한국어학당 수료증)', 'Language proof (TOPIK score report or language institute certificate)'), {
      due: tag('최근 2년 안 발급', 'Issued within two years'),
      brief: L('한국어 트랙은 TOPIK 2급 이상 같은 조건이 있어요. 시험에 접수만 했으면 접수증을 먼저 내고 성적표는 2월 19일까지 내요. 장학금은 12월 23일까지 낸 성적만 반영해요(이미 지났어요).', 'The Korean track needs TOPIK level 2 or similar. If you have only registered for the test, submit the registration slip first and the score report by Feb 19. Scholarships count only scores submitted by Dec 23, which has passed.'),
      when: L('원서 접수일 기준 최근 2년 안에 발급된 것', 'Issued within the last two years as of the application date'),
      note: L('한국어 트랙은 TOPIK 2급 이상 같은 조건이 있어요. 시험에 접수만 했으면 접수증을 먼저 내고 성적표는 2027-02-19까지 내요. 장학금은 2026-12-23까지 낸 성적만 반영해요(이미 지났어요).', 'The Korean track needs TOPIK level 2 or similar. If you have only registered for the test, submit the registration slip first and the score report by 2027-02-19. Scholarships count only scores submitted by 2026-12-23, which has passed.')
    }),
    doc('jbnu-ug-bank', 'apply', L('은행잔고증명서', 'Bank balance certificate'), {
      paper: ORIGINAL, due: tag('제출 전 30일 안 발급', 'Issued within 30 days'),
      brief: L('본인이나 부모 계좌로 1,600만 원 이상이에요. 합격한 뒤에 내도 되지만 비자를 신청하기 전에는 내야 해요.', 'From your own or a parent’s account, ₩16,000,000 or more. You may submit it after admission, but before the visa application.'),
      when: L('제출일 기준 30일 안에 발급된 것', 'Issued within 30 days of submission'),
      note: L('원본이에요. 본인이나 부모 계좌로 1,600만 원(약 13,000달러) 이상이에요. 원서를 낼 때나 합격 뒤에 내도 되고, 늦어도 비자 신청 전에 내요. 비자 묶음의 예치증명서와는 명의 · 기한 · 부수가 다를 수 있어요.', 'Original, from your own or a parent’s account, ₩16,000,000 (about USD 13,000) or more. You may submit it with the application or after admission, but before the visa application at the latest. Owner, validity and copies can differ from the visa deposit certificate.')
    }),
    doc('jbnu-ug-passport', 'apply', L('여권 사본', 'Passport copy')),
    doc('jbnu-ug-arc', 'apply', L('외국인등록증 사본', 'Alien registration card copy'), { only: only('한국에 살고 있는 사람만', 'Only if you live in Korea') }),
    doc('jbnu-ug-portfolio', 'apply', L('작품집(포트폴리오, USB 등)', 'Portfolio (USB etc.)'), { only: only('예술대학 지원자만', 'Only for College of Arts applicants') })
  ],
  // 서류 기한은 그 차수(시작 날)에 매단다: 날짜가 바뀌어도 id가 그대로라 넣어 둔 학생은 「날짜가 바뀌었어요」를 본다. anyRound는 어느 차수에 냈든 같은 기한이다.
  deadlines: [
    freeze({ round: '2026-11-09', key: 'docs', start: '2026-11-27', label: L('2차 서류 제출 마감(2차 원서를 낸 사람만)', 'Round 2 document deadline (only if you applied in round 2)'), say: L('서류를 대학에 내요.', 'Submit your documents to the university.') }),
    freeze({ round: '2026-11-09', key: 'originals', anyRound: true, start: '2027-02-19', label: L('아직 내지 않은 원본, 졸업 서류, 어학 성적표 마감', 'Remaining originals, graduation documents and test scores due'), say: L('아직 내지 않은 원본, 졸업 서류, 어학 성적표가 있으면 이날까지 내요.', 'Submit any originals, graduation documents or test scores you have not sent yet.') })
  ]
});

const JBNU_LANG = freeze({
  source: freeze({ title: L('전북대학교 한국어학당 입학신청 · 제출서류', 'Jeonbuk National University Korean Language Institute: application and documents'), url: 'https://wz3.jbnu.ac.kr/lec_korean/10899/subview.do' }),
  id: 'docs-jbnu-lang',
  intake: '2027-spring',
  checkedAt: '2026-12-25',
  term: L('2027 봄학기 접수 기준(학당 누리집)', 'Based on the spring 2027 intake (institute pages)'),
  how: L('온라인으로 접수하고 서류는 스캔해서 올려요. 전형료는 70,000원이에요(2027년 봄학기부터 오른 금액). 낸 서류와 전형료는 돌려주지 않아요.', 'Apply online and upload scanned documents. The application fee is ₩70,000 (raised from spring 2027). Documents and the fee are not returned.'),
  howShort: L('온라인으로 접수하고 서류는 스캔해서 올려요.', 'Apply online and upload scanned documents.'),
  site: 'https://wz3.jbnu.ac.kr/sites/lec_korean/index.do',
  rules: [L('모든 서류에 국문이나 영문 번역본, 또는 공증본을 붙여요. 번역본이면 번역자 확인서를 더 내요.', 'Attach a Korean or English translation, or a notarized copy, to every document. With a translation, add the translator confirmation form.')],
  unclear: [],
  docs: [
    doc('jbnu-lang-photo', 'apply', L('사진(3.5 × 4.5cm 컬러)', 'Photo (3.5 × 4.5 cm, colour)')),
    doc('jbnu-lang-passport', 'apply', L('여권 사본', 'Passport copy')),
    doc('jbnu-lang-grad', 'apply', L('마지막으로 다닌 학교의 졸업증명서', 'Graduation certificate from your last school'), {
      paper: SCAN,
      note: L('원본을 스캔해 올려요.', 'Upload a scan of the original.'),
      unclear: L('한국어 안내에는 「(중국)」이라고 붙어 있고 영어 안내에는 모든 지원자 서류로 적혀 있어요. 졸업예정자가 무엇을 내는지도 누리집에 없어요.', 'The Korean page marks this line “(China)”, while the English page lists it for all applicants. The page also does not say what students who have not yet graduated submit.')
    }),
    doc('jbnu-lang-transcript', 'apply', L('마지막으로 다닌 학교의 성적증명서', 'Transcript from your last school'), { paper: SCAN, note: L('원본을 스캔해 올려요.', 'Upload a scan of the original.') }),
    doc('jbnu-lang-verify', 'apply', L('학력 인증 서류(아포스티유)', 'Diploma verification (apostille)'), { paper: ORIGINAL, brief: L(`${APOSTILLE.ko} 영사인증을 받아도 돼요.`, `${APOSTILLE.en} Consular confirmation is also accepted.`), note: L('원본이에요. 아포스티유나, 한국 영사관 · 주한 자국 공관의 영사인증을 받아요.', 'Original, with an apostille or consular confirmation.') }),
    doc('jbnu-lang-bank', 'apply', L('은행잔고증명서', 'Bank balance certificate'), { due: tag('신청 전 30일 안 발급', 'Issued within 30 days'), brief: L('본인이나 부모 명의로 800만 원 이상이에요.', 'In your own or a parent’s name, ₩8,000,000 or more.'), when: L('신청일 기준 30일 안에 발급된 것', 'Issued within 30 days of applying'), note: L('본인이나 부모 명의로 800만 원 이상이에요. 비자 묶음의 예치증명서와는 명의 · 기한 · 부수가 다를 수 있어요.', 'In your own or a parent’s name, ₩8,000,000 or more. Owner, validity and copies can differ from the visa deposit certificate.') }),
    doc('jbnu-lang-family', 'apply', L('가족관계증명서', 'Family relation certificate'), { note: L('가족 구성원이 모두 나와야 해요.', 'All family members must be listed.') })
  ],
  deadlines: []
});

const WKU_UG = freeze({
  source: freeze({ title: L('원광대학교 2027학년도 1학기(3월) 외국인 학부 신(편)입학 모집요강(안)', 'Wonkwang University, Spring 2027 undergraduate international admissions guide (draft)'), url: 'https://ipsi.wku.ac.kr/detail.do?menuurl=qBExJT7yxTZkr1QAFxkj1g%3D%3D&board_seq=9786' }),
  id: 'docs-wku-ug',
  intake: '2027-spring',
  checkedAt: '2026-12-25',
  term: L('2027학년도 1학기 요강 기준', 'Based on the Spring 2027 guide'),
  ask: L('원광대 국제교류과(063-850-5843, 요강 문의처)', 'Wonkwang University Office of International Affairs (+82-63-850-5843, from the guide)'),
  how: L('요강에 적힌 접수 방법은 국제교류과 방문과 우편이에요. 전형료는 100,000원이고 돌려주지 않아요.', 'The guide lists two ways to submit: in person or by post to the Office of International Affairs. The fee is ₩100,000 and is not refunded.'),
  howShort: L('방문이나 우편으로 내요.', 'Submit in person or by post.'),
  mail: L('54538 전북 익산시 익산대로 460 원광대학교 국제교류과', 'Office of International Affairs, Wonkwang University, 460 Iksan-daero, Iksan, Jeonbuk 54538, South Korea'),
  status: L('요강 파일 이름에 「(안)」이 붙어 있어 바뀔 수 있어요.', 'The guide file is marked as a draft, so it may change.'),
  rules: [L('서류는 한국어나 영어만 받아요. 다른 언어면 번역본에 번역자 확인서와 번역자 신분증 사본을 붙여요. 요강에는 번역 공증 이야기가 없어요.', 'Only Korean or English documents are accepted. Other languages need a translation with the translator confirmation form and a copy of the translator’s ID. The guide says nothing about notarizing the translation.')],
  unclear: [L('우편으로 보내면 접수 마지막 날까지 도착해야 하는지, 그날까지 부치면 되는지 모집요강에 없어요. 보내기 전에 물어보세요.', 'The guide does not say whether mailed documents must arrive by the last day of the application period or only be posted by then. Ask before you send them.')],
  docs: [
    doc('wku-ug-forms', 'apply', L('입학원서와 개인정보 동의서', 'Application form and privacy consent'), { from: L('대학의 모집요강 쪽에서 서식을 내려받아요.', 'Download the forms from the university’s guide page.') }),
    doc('wku-ug-grad', 'apply', L('고등학교 졸업(예정)증명서', 'High school (expected) graduation certificate'), {
      paper: ORIGINAL,
      brief: L('이미 졸업했으면 졸업증명서를 내요. 졸업예정자는 졸업예정증명서를 먼저 내고, 졸업증명서와 고교 학력인증은 입학 전까지 내요.', 'If you have graduated, submit the graduation certificate. If you are about to, submit the expected-graduation certificate first, then the graduation certificate and diploma verification before entry.'),
      note: L('원본이에요. 이미 졸업했으면 졸업증명서를 내요. 졸업한 지 1년이 넘었으면 표준입학허가서가 나오기 전에 꼭 내야 해요. 졸업예정자는 졸업예정증명서를 먼저 낼 수 있고, 졸업증명서와 학력인증 서류는 입학 전까지 내요.', 'Original. If you have graduated, submit the graduation certificate. If that was more than 1 year ago, it must arrive before the admission letter is issued. If you are about to graduate you may submit the expected-graduation certificate first, then the graduation certificate and verification before entry.')
    }),
    doc('wku-ug-transcript', 'apply', L('고등학교 전체 성적증명서', 'High school transcript (all years)'), { paper: COPY, note: L('사본이에요.', 'A copy.') }),
    doc('wku-ug-verify', 'apply', L('고교 학력인증(아포스티유)', 'High school diploma verification (apostille)'), {
      paper: ORIGINAL, due: tag('3개월 안 발급', 'Issued within 3 months'),
      brief: L(`${APOSTILLE.ko} 2월 비자 발급 때는 6개월 안에 뗀 것도 인정될 수 있어요.`, `${APOSTILLE.en} At visa time (February), one issued within 6 months may be accepted.`),
      when: L('3개월 안에 발급된 것이 원칙이에요. 비자 발급 때(2월) 6개월 안이면 인정될 수 있어요.', 'Issued within 3 months as a rule; within 6 months at visa time (February) may be accepted.'),
      note: L('원본이에요.', 'Original.'),
      unclear: L('졸업증명서에만 받으면 되는지 성적증명서에도 받아야 하는지 모집요강에 없어요.', 'The guide does not say whether the apostille is needed only for the graduation certificate or also for the transcript.')
    }),
    doc('wku-ug-passport', 'apply', L('여권 사본', 'Passport copy'), { due: tag('6개월 이상 남은 여권', 'At least 6 months left'), when: L('여권이 6개월 이상 남아 있어야 해요.', 'At least 6 months of passport validity.') }),
    doc('wku-ug-family', 'apply', L('가족관계증명서', 'Family relation certificate'), { paper: COPY, note: L('사본이에요.', 'A copy.') }),
    doc('wku-ug-parents-id', 'apply', L('부모 신분증 사본', 'Copies of parents’ ID cards')),
    doc('wku-ug-translator', 'apply', L('번역자 확인서와 번역자 신분증 사본', 'Translator confirmation form and translator’s ID copy'), { only: only('번역본을 내는 사람만', 'Only if you submit translations') }),
    doc('wku-ug-arc', 'apply', L('외국인등록증 사본', 'Alien registration card copy'), { only: only('한국에 살고 있는 사람만', 'Only if you live in Korea') }),
    doc('wku-ug-language', 'apply', L('한국어나 영어 성적 서류', 'Language proof (Korean or English)'), { only: only('한국어나 영어 성적이 있는 사람만', 'Only if you have a Korean or English score'), note: L('입학할 때는 필수가 아니에요.', 'It is not required for admission.') }),
    doc('wku-ug-bank', 'admitted', L('재정능력 입증서류(잔고증명서)', 'Proof of funds (bank balance certificate)'), {
      paper: L('원본 2부', 'Two originals'), due: tag('1개월 안 발급', 'Issued within 1 month'),
      brief: L('합격 통보를 받고 등록 기간 안에 발급받아요. 본인 명의로 1,600만 원 이상이고, 통장 앞뒤 사본과 은행 연락처가 있는 서식이 필요해요.', 'Get it after the admission notice, during registration. In your own name, ₩16,000,000 or more, with copies of both sides of the bankbook and a bank form showing the bank’s contact.'),
      when: L('발급일부터 1개월 안. 합격 통보 뒤 등록 기간 안에 발급받아요.', 'Within 1 month of issue; get it after the admission notice, during registration.'),
      note: L('원본 2부(출입국 · 재외공관용과 대학용)예요. 본인 명의로 1,600만 원 이상이고, 통장 앞뒤 사본과 은행 연락처가 있는 서식이 필요해요. 비자 묶음의 예치증명서와는 명의 · 기한 · 부수가 다를 수 있어요.', 'Two originals (one for immigration, one for the university), in your own name, ₩16,000,000 or more, with copies of both sides of the bankbook and a bank form showing the bank’s contact. Owner, validity and copies can differ from the visa deposit certificate.')
    })
  ],
  deadlines: []
});

const WKU_LANG = freeze({
  source: freeze({ title: L('2027학년도 원광대학교 한국문화교육센터 모집요강', 'Wonkwang University Korean Culture Education Center admissions guide, 2027'), url: 'https://kocult.wku.ac.kr/?page_id=842' }),
  id: 'docs-wku-lang',
  intake: '2027-spring',
  checkedAt: '2026-12-25',
  term: L('2027학년도 요강의 봄학기 일정', 'Spring term dates from the 2027 guide'),
  ask: L('원광대 한국문화교육센터(063-850-5504, 요강 문의처)', 'Wonkwang University Korean Culture Education Center (+82-63-850-5504, from the guide)'),
  how: L('원본과 사본을 나눠 우편이나 방문으로 내요. 전형료 · 교재비는 100,000원이고 처음 입학할 때 한 번 내요.', 'Submit originals and copies by post or in person. The application and textbook fee of ₩100,000 is paid once, at first entry.'),
  howShort: L('우편이나 방문으로 내요.', 'Submit by post or in person.'),
  mail: L('54538 전북 익산시 익산대로 460 원광대학교 국제교류처 한국문화교육센터', 'Center for Korean Language & Cultures, Wonkwang University, 460 Iksan-daero, Iksan, Jeonbuk 54538, South Korea'),
  status: L('2027학년도 요강이에요. 원문은 센터 누리집에 그림으로 올라와 있어요.', 'This is the 2027 guide. The original is posted as images on the center’s website.'),
  rules: [L('한국어나 영어가 아닌 서류는 한국어나 영어 번역본을 함께 내요.', 'Documents not in Korean or English need a Korean or English translation.')],
  unclear: [],
  docs: [
    doc('wku-lang-form', 'apply', L('입학지원서(사진 3.5 × 4.5cm)', 'Application form (photo 3.5 × 4.5 cm)'), { from: L('한국문화교육센터 누리집의 「지원 서류」에서 서식을 내려받아요.', 'Download the form from “Application Documents” on the center’s website.') }),
    doc('wku-lang-essay', 'apply', L('자기소개서(학업계획 포함)', 'Self-introduction (with study plan)')),
    doc('wku-lang-passport', 'apply', L('여권 사본', 'Passport copy'), { due: tag('6개월 이상 남은 여권', 'At least 6 months left'), when: L('여권이 6개월 이상 남아 있어야 해요.', 'At least 6 months of passport validity.') }),
    doc('wku-lang-family', 'apply', L('가족관계증명서', 'Family relation certificate'), { paper: BOTH, brief: L('지원자와 부모(또는 배우자)가 모두 나오지 않으면 공증을 붙여요.', 'If you and your parents (or spouse) are not all listed, attach a notarization.'), note: L('원본과 사본이에요. 지원자와 부모(또는 배우자)가 모두 나오지 않으면 공증을 붙여요.', 'Original and copy. If you and your parents (or spouse) are not all listed, attach a notarization.') }),
    doc('wku-lang-parents-id', 'apply', L('부모 신분증 사본', 'Copies of parents’ ID cards')),
    doc('wku-lang-grad', 'apply', L('마지막으로 다닌 학교의 졸업증명서(고등학교 이상)', 'Graduation certificate (high school or higher)'), { paper: BOTH, note: L('원본과 사본이에요.', 'Original and copy.') }),
    doc('wku-lang-transcript', 'apply', L('마지막으로 다닌 학교의 성적증명서', 'Transcript from your last school'), { paper: BOTH, note: L('원본과 사본이에요.', 'Original and copy.') }),
    doc('wku-lang-verify', 'apply', L('학력인증보고서(아포스티유)', 'Diploma verification report (apostille)'), { paper: ORIGINAL, due: tag('비자 신청 전 3개월 안 발급', 'Within 3 months of the visa application'), brief: APOSTILLE, when: L('비자 신청일부터 3개월 안에 발급된 것', 'Issued within 3 months of the visa application'), note: L('아포스티유 원본이에요.', 'Original apostille.') }),
    doc('wku-lang-bank', 'admitted', L('은행잔고증명서', 'Bank balance certificate'), { paper: ORIGINAL, due: tag('비자 신청 전 30일 안 발급', 'Within 30 days of the visa application'), brief: L('본인 명의로 800만 원 이상이에요.', 'In your own name, ₩8,000,000 or more.'), when: L('비자 신청일 기준 30일 안에 발급된 것', 'Issued within 30 days of the visa application'), note: L('원본이에요. 본인 명의로 800만 원(6,500달러) 이상이에요. 합격한 뒤에 내요. 비자 묶음의 예치증명서와는 명의 · 기한 · 부수가 다를 수 있어요.', 'Original, in your own name, ₩8,000,000 (USD 6,500) or more. Submit after admission. Owner, validity and copies can differ from the visa deposit certificate.') })
  ],
  deadlines: []
});

const JJ_UG = freeze({
  source: freeze({ title: L('2027학년도 전주대학교 전기 외국인 신 · 편입학 특별전형 모집요강', 'Jeonju University, Spring 2027 international admissions guide'), url: 'https://www.jj.ac.kr/global/admission/guidelines.do' }),
  id: 'docs-jj-ug',
  intake: '2027-spring',
  checkedAt: '2026-12-25',
  term: L('2027학년도 전기 요강 기준', 'Based on the Spring 2027 guide'),
  how: L('oia.jj.ac.kr에서 온라인 원서를 내고 서류와 면접 동영상을 올린 뒤, 서류는 기한까지 국제교육관에 도착하게 보내요. 이메일로는 받지 않아요. 전형료는 120,000원이에요.', 'Apply online at oia.jj.ac.kr and upload the documents and interview video, then send the documents so they arrive at the International Education Center by the deadline. Email is not accepted. The fee is ₩120,000.'),
  howShort: L('온라인으로 접수하고 서류는 대학으로 보내요.', 'Apply online, then send the documents to the university.'),
  site: 'https://oia.jj.ac.kr',
  mail: L('55069 전북 전주시 완산구 천잠로 303 전주대학교 국제교육관 202호', 'Room 202, Global Education Center, Jeonju University, 303 Cheonjam-ro, Wansan-gu, Jeonju-si, Jeonbuk-do 55069, Republic of Korea'),
  rules: [
    L('모든 서류는 원본을 내거나, 번역과 공증을 거쳐 영사인증이나 아포스티유를 받은 것을 내요.', 'Submit originals, or documents that have been translated, notarized and apostilled (or confirmed by a consulate).'),
    L('원서 사진은 최근 3개월 안에 찍은 3 × 4cm 컬러사진을 스캔해 올려요.', 'For the photo, upload a scan of a 3 × 4 cm colour photo taken within the last 3 months.')
  ],
  unclear: [L('제출 방법이 요강 두 곳에서 달라요. 일정표(13쪽)는 방문, 택배, 우편을 모두 적고 지원자 유의사항(27쪽)은 방문이나 우편만 적어요. 택배로 보내기 전에 국제처에 먼저 물어보세요.', 'The guide gives two answers on how to send the documents. The schedule (p. 13) says in person, by courier or by post; the applicant notes (p. 27) say in person or by post only. Ask the Office of International Affairs before using a courier.')],
  docs: [
    doc('jj-ug-form', 'apply', L('입학원서', 'Application form'), { note: L('인터넷 접수 뒤 출력해 원본 1부를 내요.', 'Print after online application and submit one original.') }),
    doc('jj-ug-passports', 'apply', L('지원자와 부모 여권 사본', 'Passport copies for you and your parents'), { due: tag('입학 예정일에 유효한 여권', 'Valid on the entry date'), when: L('입학 예정일에 유효한 여권', 'Valid on the planned entry date') }),
    doc('jj-ug-family', 'apply', L('가족관계 증명서류', 'Family relation documents'), {
      paper: ORIGINAL,
      brief: L('부모가 이혼하거나 돌아가셨으면 정부가 발행한 증명서를 더 내요.', 'If your parents are divorced or deceased, add the government certificate.'),
      note: L('원본 1부예요. 부모가 이혼하거나 돌아가셨으면 정부 발행 증명서를 더 내요.', 'One original. If your parents are divorced or deceased, add the government certificate.'),
      unclear: L('가족관계증명서 원본에 번역과 공증이 필요한지 모집요강에 없어요. 대신 내는 서류에만 공증이 적혀 있어요.', 'The guide does not say whether the original needs a translation or notarization. Only substitute documents mention notarization.')
    }),
    doc('jj-ug-grad', 'apply', L('고등학교 졸업(예정)증명서(아포스티유 또는 영사확인)', 'High school (expected) graduation certificate (apostille or consular confirmation)'), {
      paper: ORIGINAL,
      brief: L(`${APOSTILLE.ko} 졸업예정자는 입학 전에 졸업하고, 아포스티유를 받은 졸업증명서와 최종 성적증명서를 내야 해요.`, `${APOSTILLE.en} If you are about to graduate, you must graduate before entry and submit the apostilled certificate and final transcript.`),
      note: L('원본 1부예요. 졸업예정자는 입학 전에 졸업하지 못하면 입학 허가가 취소돼요. 졸업 뒤 아포스티유를 받은 졸업증명서와 최종 성적증명서를 내요.', 'One original. If you do not graduate before entry, admission is cancelled. After graduating, submit the apostilled graduation certificate and the final transcript.'),
      unclear: L('몽골어 증명서에 번역공증이 필요한지 모집요강의 이 서류 줄에는 없고 앞쪽 일반 규칙에만 있어요.', 'This line does not say whether a Mongolian certificate needs a notarized translation; only the general rule at the front of the guide does.')
    }),
    doc('jj-ug-transcript', 'apply', L('고등학교 성적증명서(아포스티유 또는 영사확인, 번역공증)', 'High school transcript (apostille or consular confirmation, notarized translation)'), { paper: ORIGINAL, note: L('원본 1부예요.', 'One original.') }),
    doc('jj-ug-language', 'apply', L('한국어나 영어 성적 서류', 'Language proof'), { due: tag('접수 시작일에 유효한 것', 'Valid when applications open'), brief: L('한국어 트랙은 TOPIK 2급 이상이나 세종학당 초급2 이상 같은 조건이 있어요. 온라인 세종학당은 안 돼요.', 'The Korean track needs TOPIK level 2, King Sejong Institute Beginner 2 or similar. Online King Sejong courses do not count.'), when: L('원서 접수 시작일에 유효한 것', 'Valid on the first day of applications'), note: L('한국어 트랙은 TOPIK 2급 이상, 세종학당 초급2 이상(온라인 세종학당은 안 됨), 사회통합프로그램 2단계 같은 조건이에요.', 'The Korean track needs TOPIK level 2 or higher, King Sejong Institute Beginner 2 or higher (not online), Social Integration Program level 2 or similar.') }),
    doc('jj-ug-arc', 'apply', L('외국인등록증 앞뒤 사본', 'Alien registration card copy (front and back)'), { only: only('한국에 살고 있는 사람만', 'Only if you live in Korea') }),
    doc('jj-ug-video', 'apply', L('면접 동영상', 'Interview video'), { note: L('3분 안, 100MB 이하로 원서 접수 기간에 올려요. 한국어 트랙은 한국어로 답해요.', 'Up to 3 minutes and 100 MB, uploaded during the application period. Korean-track applicants answer in Korean.') }),
    doc('jj-ug-bank', 'admitted', L('재정능력 입증서류(잔고증명서)', 'Proof of funds (bank balance certificate)'), { paper: ORIGINAL, due: tag('원서를 낸 뒤 발급', 'Issued after you applied'), brief: L('본인이나 부모 명의로 1,600만 원 이상이에요. 영어나 중국어가 아니면 번역공증도 내요. 내는 기한은 대학이 합격자에게 따로 알려요.', 'In your own or a parent’s name, ₩16,000,000 or more. If it is not in English or Chinese, add a notarized translation. The university tells admitted students the deadline.'), when: L('원서 접수 뒤에 발급된 것만', 'Issued after you applied'), note: L('원본 1부예요. 최종 합격자만 내요. 본인이나 부모 명의로 1,600만 원(13,000달러) 이상이에요. 기한은 대학이 따로 알려요. 영어 · 중국어가 아닌 말로 발급된 잔고증명서는 원본과 번역공증 원본을 함께 내요. 비자 묶음의 예치증명서와는 명의 · 기한 · 부수가 다를 수 있어요.', 'One original, final admits only, in your own or a parent’s name, ₩16,000,000 (USD 13,000) or more. The university sets the deadline separately. A balance certificate issued in a language other than English or Chinese needs the original and a notarized translation. Owner, validity and copies can differ from the visa deposit certificate.') })
  ],
  deadlines: [
    freeze({ round: '2026-12-01', key: 'docs', start: '2026-12-18', label: L('2차 서류 도착 기한(2차 원서를 낸 사람만, 대학 도착 기준)', 'Round 2 documents must arrive (round 2 applicants only, arrival at the university)'), say: L('서류가 대학에 도착해야 해요.', 'Your documents must reach the university.') }),
    freeze({ round: '2027-01-04', key: 'docs', start: '2027-01-15', label: L('3차 서류 도착 기한(3차 원서를 낸 사람만, 대학 도착 기준)', 'Round 3 documents must arrive (round 3 applicants only, arrival at the university)'), say: L('서류가 대학에 도착해야 해요.', 'Your documents must reach the university.') })
  ]
});

export const PROGRAM_DOCS = freeze({ 'jbnu-ug': JBNU_UG, 'jbnu-lang': JBNU_LANG, 'wku-ug': WKU_UG, 'wku-lang': WKU_LANG, 'jj-ug': JJ_UG });

/* ── 비자 서류(KVAC 몽골, 번호대로) ── */

const SPONSOR_CHECK = L('KVAC 누리집에 「우수 인증 대학은 해당되지 않음」이라고 적혀 있어요. 내 대학이 여기에 들어가는지, 97만 원이 한 달 소득인지 다른 기준인지 물어보세요.', 'KVAC says this does not apply to top-certified universities. Ask whether your university counts, and whether ₩970,000 is a monthly income or another measure.');
const EXEMPT = L('KVAC 누리집에 「우수 인증 대학은 해당되지 않음」이라고 적혀 있어요. 내 대학이 여기에 들어가는지 물어보세요.', 'KVAC says this does not apply to top-certified universities. Ask whether your university counts.');
// KVAC가 「우수 인증 대학은 해당되지 않음」이라고 적은 비자 서류에 top을 단다. rest는 우수 인증 여부를 풀고도 남는 물음이다(없으면 null).
// scholar: KVAC가 전액 장학생도 빼 준다고 적은 서류(자기소개서). 인증 대학이면 「전액 장학생이 아니면 내야 해요」로 풀린다.
// 과정의 인증 값(study-data의 accreditation)을 알면 visaDocsFor가 이 물음을 그 대학에 맞게 풀어 준다.
const top = (rest = null, scholar = false) => freeze({ rest, scholar });
const SPONSOR_REST = L('KVAC 누리집에는 재정능력 총액이 97만 원 이상이라고만 적혀 있어요. 한 달 소득을 말하는지 물어보세요.', 'KVAC only says the total must be at least ₩970,000. Ask whether that means monthly income.');
const KVAC_FORM = L('KVAC 누리집에서 서식을 내려받아요.', 'Download the form from the KVAC website.');
const EXEMPT_D4 = L('KVAC 누리집에 「* 우수인증대학 제외」라고 적혀 있어요. 내 대학이 여기에 들어가는지 물어보세요.', 'KVAC says this does not apply to top-certified universities. Ask whether your university counts.');
const visaCommon = (p, src) => [
  doc(`${p}-form`, 'visa', L('사증발급신청서(비자 신청서)', 'Visa application form'), { from: KVAC_FORM }),
  doc(`${p}-photo`, 'visa', L('컬러사진(3.5 × 4.5cm)', 'Colour photo (3.5 × 4.5 cm)'), { due: tag('최근 6개월 안', 'Last 6 months'), brief: L('흰색이나 황백색 배경에 정면으로 찍어요. 모자와 선글라스를 벗고 눈과 귀가 보여야 해요.', 'White or off-white background, facing forward. No hat or sunglasses; eyes and ears visible.'), when: L('최근 6개월 안에 찍은 것', 'Taken within the last 6 months'), note: L('흰색이나 황백색 배경, 정면, 선글라스 · 모자 없이 눈과 귀가 보여야 해요.', 'White or off-white background, facing forward, no sunglasses or hat, eyes and ears visible.') }),
  doc(`${p}-passport`, 'visa', L('여권과 여권 사본 1장', 'Passport and one copy'), { due: tag('접수일부터 6개월 이상', '6 months or more left'), when: L('접수일부터 6개월 이상 남아 있어야 해요.', 'At least 6 months of validity from the application date.') }),
  doc(`${p}-essay`, 'visa', L('자기소개서(KVAC 서식, 본인 서명)', 'Self-introduction (KVAC form, signed by you)'), { from: KVAC_FORM, unclear: L('KVAC 누리집에 「전액 장학생 및 우수 인증 대학은 해당되지 않음」이라고 적혀 있어요. 내가 여기에 들어가는지 물어보세요.', 'KVAC says this does not apply to full scholarship holders and top-certified universities. Ask whether that includes you.'), top: top(null, true) }),
  doc(`${p}-admission`, 'visa', L('표준입학허가서', 'Standard certificate of admission'), { due: tag('유효기간 3개월', 'Valid for 3 months'), brief: L('합격하면 대학이 보내 주는 비자용 입학 허가서예요.', 'The admission letter for your visa, sent by the university after admission.'), from: L('합격한 대학이 보내 줘요.', 'Sent by the university after admission.'), when: L('유효기간 3개월', 'Valid for 3 months') }),
  doc(`${p}-bizreg`, 'visa', L('교육기관 사업자등록증 사본', 'Copy of the school’s business registration'), { due: tag('최근 6개월 안 발급', 'Issued in the last 6 months'), brief: L('대학에서 받아요.', 'From the university.'), from: L('대학에서 받아요.', 'From the university.'), when: L('최근 6개월 안에 발급된 것', 'Issued within the last 6 months') })
];
const visaTail = (p) => [
  doc(`${p}-sponsor`, 'visa', L('유학경비 부담능력 입증자료', 'Proof that your sponsor can pay'), { brief: L('부모가 학비와 생활비를 댈 수 있다는 서류예요. 유학경비 지원확인서, 신분증, 관계 증명에 소득 서류를 붙여요. 직장인은 사회보험료 납부확인서와 재직증명서 원본, 사업자는 납세증명서와 법인상세조회서, 그 밖에는 최근 3개월 은행 거래내역이에요.', 'Shows that your parents can pay: a support confirmation, IDs, proof of relationship and income papers. Employees: social insurance record and original employment certificate. Business owners: tax certificate and company record. Others: 3 months of bank statements.'), note: L('기본은 부모가 입증해요(부모가 없을 때만 형제자매). 유학경비 지원확인서, 신분증과 관계 증명, 사업자는 납세증명서(etax.mta.mn 영문)와 법인상세조회서(E-Mongolia), 직장인은 사회보험료 납부확인서와 재직증명서 원본, 그 밖에는 최근 3개월 은행거래내역서예요. KVAC 누리집에는 「재정능력 총액이 97만 원(250만 투그릭) 이상」이고 최근 6개월 사회보험료 납부내역으로 월평균 소득을 계산한다고 적혀 있어요. 입증하는 사람의 소득 조건으로 읽혀요. KVAC 누리집에서 예치증명서가 아니라 이 서류에 적힌 조건이에요.', 'Usually your parents (siblings only if there are no parents): a support confirmation, IDs and proof of relationship; business owners add a tax certificate (English, etax.mta.mn) and a company record (E-Mongolia); employees add social insurance records and an original employment certificate; otherwise 3 months of bank statements. KVAC says the “total financial ability” must be at least ₩970,000 (MNT 2,500,000), with average monthly income taken from 6 months of social insurance. This reads as the sponsor’s income. It is listed separately from the deposit.'), unclear: SPONSOR_CHECK, top: top(SPONSOR_REST) }),
  doc(`${p}-civil`, 'visa', L('혼인관계증명서(만 19세 미만은 출생등록증명서)', 'Marriage record (under 19: birth registration certificate)'), { from: L('E-Mongolia에서 외국어로 발급해요.', 'Issued in a foreign language from E-Mongolia.') }),
  doc(`${p}-birth`, 'visa', L('출생증명서', 'Birth certificate')),
  doc(`${p}-crime`, 'visa', L('범죄경력증명서', 'Criminal record certificate'), { from: L('E-Mongolia에서 외국어로 발급해요.', 'Issued in a foreign language from E-Mongolia.'), only: only('만 18세 이상이고 처음 신청하는 사람만', 'Only if you are 18 or older and applying for the first time') }),
  doc(`${p}-tb`, 'visa', L('결핵진단서', 'Tuberculosis test certificate'), { due: tag('신청 전 3개월 안', 'Within 3 months before'), brief: L('주몽골 대한민국 대사관이 지정한 병원에서 받아요. 병원 목록은 KVAC 누리집에 있어요.', 'From a clinic designated by the Korean Embassy in Mongolia. The list is on the KVAC website.'), note: L('주몽골 대한민국 대사관이 지정한 병원에서 받아요. 지정병원 목록은 KVAC 누리집 「Important Notices」에 있고, 비자 신청일 전 3개월 안에 발급된 것만 받아요.', 'From a clinic designated by the Korean Embassy in Mongolia. The list is under “Important Notices” on the KVAC site, and only certificates issued within 3 months before you apply are accepted.') }),
  doc(`${p}-school`, 'visa', L('마지막으로 다닌 학교의 졸업증명서와 성적증명서', 'Graduation certificate and transcript from your last school'), { paper: ORIGINAL, brief: L('아포스티유나 영사확인을 받아요. 대학에 다니고 있거나 그만뒀으면 고등학교 졸업장, 대학 재학증명서, 전 학년 성적증명서를 내요.', 'With an apostille or consular confirmation. If you are in or left university: high school diploma, university enrolment certificate and transcripts for all years.'), note: L('아포스티유나 영사확인을 받은 원본이에요. 대학에 다니고 있거나 그만둔 사람은 고등학교 졸업장, 대학 재학증명서, 전 학년 성적증명서를 내요.', 'Originals with an apostille or consular confirmation. If you are in university or left before graduating, submit your high school diploma, university enrolment certificate and transcripts for all years.'), unclear: L('KVAC 누리집에 「한∙몽 졸업자의 경우 원본 가능」이라고도 적혀 있어요. 몽골에서 졸업했으면 아포스티유 없이 원본만 내도 되는지 물어보세요.', 'KVAC also says originals are allowed for “Korea–Mongolia graduates” (「한∙몽 졸업자의 경우 원본 가능」). Ask whether graduates in Mongolia can submit originals without an apostille.') }),
  doc(`${p}-language`, 'visa', L('어학능력 입증서류', 'Language proof'), { only: only('어학능력 요건이 있는 대학에 가는 사람만', 'Only if your university has a language requirement') })
];

const VISA_TRANSLATION = L('몽골어 서류는 번역본 원본에 번역자 신분증 사본과 번역자 확인서를 붙여요.', 'Mongolian documents need an original translation with the translator’s ID copy and the translator confirmation form.');
// 신청하는 곳(KVAC 안내와 주몽골 한국대사관 「사증 대리신청 업체 등록 공고」 2026-11-23, 소식 글 visa-kvac-only-2027과 같은 원문).
// rule은 내 길과 물어보기가 읽는 온 글이다. 준비 탭은 short와 say를 보인다: 고른 과정의 비자는 모두 2027년에 신청한다.
// 비자 묶음의 rules는 준비 탭의 「신청하는 곳 → 번역」과 같은 순서로, 날짜가 든 신청하는 곳을 먼저 둔다.
const VISA_PLACE = freeze({
  rule: L('신청은 본인이 직접 가는 것이 원칙이에요. 2026년 12월 31일까지는 비자신청센터(KVAC)나 공인대행법인이 받고, 2027년 1월 1일부터는 KVAC에서만 받아요. 그때부터 남에게 맡길 때는 KVAC나 대사관에 등록한 업체만 쓸 수 있어요(주몽골 한국대사관 2026-11-23 공고).',
    'You apply in person as a rule. Until Dec 31, 2026 the visa center (KVAC) or an authorized agency takes applications; from Jan 1, 2027, only KVAC does. From then on, anyone filing for you must be an agency registered with KVAC or the embassy (Korean Embassy in Mongolia notice, 2026-11-23).'),
  short: L('비자신청센터(KVAC)에 직접 가서 내요', 'In person at the visa center (KVAC)'),
  say: L('2027년 1월 1일부터 비자신청센터(KVAC)에서만 받아요. 직접 가는 것이 원칙이고, 남에게 맡길 때는 KVAC나 대사관에 등록한 업체만 쓸 수 있어요.',
    'From Jan 1, 2027, only at the visa center (KVAC). You apply in person as a rule; anyone filing for you must be an agency registered with KVAC or the embassy.')
});

export const VISA_DOCS = freeze({
  'D-2': freeze({
    id: 'docs-visa-d2', name: L('유학(D-2)', 'Student (D-2)'), source: KVAC_D2, checkedAt: '2026-12-25',
    rules: [VISA_PLACE.rule, VISA_TRANSLATION], place: VISA_PLACE,
    docs: [
      ...visaCommon('visa-d2'),
      doc('visa-d2-deposit', 'visa', L('예치증명서와 몽골 계좌 거래내역서', 'Deposit certificate and Mongolian bank statement'), {
        due: freeze([L('신청일 14일 안 발급', 'Issued within 14 days'), L('30일 이상 유지', 'Kept for 30 days or more')]),
        brief: freeze({ local: L('본인이나 부모 계좌에 1,600만 원 이상 있어야 해요(수도권 밖 대학).', 'At least ₩16,000,000 in your own or a parent’s account (university outside the Seoul area).'), metro: L('본인이나 부모 계좌에 2,000만 원 이상 있어야 해요(수도권 대학).', 'At least ₩20,000,000 in your own or a parent’s account (university in the Seoul area).') }),
        when: L('비자 신청일 기준 14일 안에 발급, 같은 금액을 30일 이상 유지', 'Issued within 14 days of the visa application; keep the amount for at least 30 days'), note: L('수도권 대학 2,000만 원, 비수도권 대학 1,600만 원 이상이에요. 본인이나 부모의 몽골 은행 계좌 거래내역서를 함께 내요. 대학에 내는 잔고 증명과는 명의 · 기한 · 부수가 다를 수 있어요.', '₩20,000,000 for Seoul-area universities, ₩16,000,000 elsewhere, plus the statement of your own or a parent’s Mongolian bank account. Owner, validity and copies can differ from the bank certificate the university asks for.'), unclear: EXEMPT, top: top() }),
      ...visaTail('visa-d2')
    ]
  }),
  'D-4-1': freeze({
    id: 'docs-visa-d4-1', name: L('어학연수(D-4-1)', 'Language trainee (D-4-1)'), source: KVAC_D4, checkedAt: '2026-12-25',
    rules: [VISA_PLACE.rule, VISA_TRANSLATION], place: VISA_PLACE,
    docs: [
      ...visaCommon('visa-d4'),
      doc('visa-d4-plan', 'visa', L('연수계획서와 연수과정 운영 현황', 'Training plan and program overview'), { from: L('대학이 준비해요.', 'Prepared by the university.') }),
      doc('visa-d4-deposit', 'visa', L('예치증명서와 몽골 은행잔고증명서', 'Deposit certificate and Mongolian bank balance certificate'), {
        due: freeze([L('신청일 2주 안 발급', 'Issued within 2 weeks'), L('30일 이상 유지', 'Kept for 30 days or more')]),
        brief: freeze({ local: L('본인이나 부모 계좌에 800만 원 이상 있어야 해요(수도권 밖 대학).', 'At least ₩8,000,000 in your own or a parent’s account (university outside the Seoul area).'), metro: L('본인이나 부모 계좌에 1,000만 원 이상 있어야 해요(수도권 대학).', 'At least ₩10,000,000 in your own or a parent’s account (university in the Seoul area).') }),
        when: L('비자 신청일 기준 2주 안에 발급, 같은 금액을 30일 이상 유지', 'Issued within 2 weeks of the visa application; keep the amount for at least 30 days'), note: L('수도권 대학 1,000만 원, 비수도권 대학 800만 원 이상이에요. 본인이나 부모의 몽골 은행 잔고증명서를 함께 내요. KVAC 누리집의 문장이 「800만원 이상(비」에서 끊겨 있어요. 대학에 내는 잔고 증명과는 명의 · 기한 · 부수가 다를 수 있어요.', '₩10,000,000 for Seoul-area universities, ₩8,000,000 elsewhere, plus the balance certificate of your own or a parent’s Mongolian bank account. The KVAC sentence is cut off after “₩8,000,000 or more (non-”. Owner, validity and copies can differ from the bank certificate the university asks for.'), unclear: EXEMPT_D4, top: top() }),
      ...visaTail('visa-d4')
    ]
  })
});

/**
 * 「번역 초안 만들기」 단추를 다는 서류 줄과 처음 고를 종류(grad 졸업증명서 · transcript 성적증명서).
 * 학교가 몽골어로 내는 졸업 · 성적증명서만 연다. 가족관계 · 출생 증명서는 가족 동의 문장을 갖춘 뒤 연다(번역초안_설계.md).
 * 비자 묶음의 「졸업증명서와 성적증명서」 줄은 KVAC 규칙(몽골어 서류는 번역본을 붙임)이 있어 단다. 두 서류를 함께 가리키므로 'either'로 두고
 * 화면에서 종류를 고르게 한다(처음은 졸업증명서).
 */
export const TRANSLATE_DOCS = freeze({
  'jbnu-ug-grad': 'grad', 'jbnu-ug-transcript': 'transcript', 'jbnu-lang-grad': 'grad', 'jbnu-lang-transcript': 'transcript',
  'wku-ug-grad': 'grad', 'wku-ug-transcript': 'transcript', 'wku-lang-grad': 'grad', 'wku-lang-transcript': 'transcript',
  'jj-ug-grad': 'grad', 'jj-ug-transcript': 'transcript', 'visa-d2-school': 'either', 'visa-d4-school': 'either'
});
const translateEntry = (docId) => (Object.hasOwn(TRANSLATE_DOCS, docId) ? TRANSLATE_DOCS[docId] : null);
/** 그 줄에서 처음 쓸 종류. 번역 단추가 없는 줄은 null. */
export const translateKindOf = (docId) => { const k = translateEntry(docId); return k === 'either' ? 'grad' : k; };
/** 졸업 · 성적증명서를 함께 가리키는 줄이라 화면에서 종류를 골라야 하는가. */
export const translateKindChoice = (docId) => translateEntry(docId) === 'either';

/** 과정의 비자: 학부는 D-2, 어학연수는 D-4-1. */
export const visaFor = (program) => (program && program.level === 'language' ? 'D-4-1' : 'D-2');

const THIS_UNIV = L('이 대학은', 'This university is');
const NOT_NEEDED = L('우수 인증 대학이라 KVAC 안내대로면 내지 않아요.', 'Top-certified university: not needed, by the KVAC list.');
const UNLESS_SCHOLAR = L('전액 장학생이 아니면 내야 해요.', 'Required unless you have a full scholarship.');
const COURSE = freeze({ language: L('어학연수과정', 'language program'), undergraduate: L('학위과정', 'degree program') });

/**
 * 과정의 비자 서류 묶음. 과정의 인증 값(accreditation)이 인증 · 우수 인증이면 KVAC의 「우수 인증 대학은 해당되지 않음」 물음을
 * 그 대학에 맞게 풀어 준다. 인증 값이 없거나 명단에 없으면 VISA_DOCS 그대로다(KVAC에 물어보라는 글이 남는다).
 * 푼 묶음에는 그 인증 값(accreditation)을 함께 싣는다(VISA_DOCS 그대로인 묶음에는 없다).
 * who는 그 문장의 주어다. 과정 하나의 화면은 「이 대학은」이고, 물어보기 근거처럼 여러 과정이 함께 쓰는 자리는 주어를 넘긴다.
 */
export function visaDocsFor(program, who = THIS_UNIV) {
  const vd = VISA_DOCS[visaFor(program)];
  const a = program ? program.accreditation : null;
  if (!a || (a.status !== 'top' && a.status !== 'certified')) return vd;
  const isTop = a.status === 'top', course = COURSE[program.level] || COURSE.undergraduate;
  const why = (d) => (isTop
    ? L(`${who.ko} ${a.round}년 평가의 우수 인증 대학이라 KVAC 안내대로면 이 서류를 내지 않아요.`, `${who.en} top-certified in the ${a.round} review, so by the KVAC list you do not need this document.`)
    : d.top.scholar
      ? L(`${who.ko} ${a.round}년 평가에서 ${course.ko} 인증 대학이지만 우수 인증 대학은 아니라서, 전액 장학생이 아니면 이 서류를 내야 해요.`, `${who.en} certified for its ${course.en} in the ${a.round} review but is not top-certified, so you need this document unless you have a full scholarship.`)
      : L(`${who.ko} ${a.round}년 평가에서 ${course.ko} 인증 대학이지만 우수 인증 대학은 아니라서 이 서류를 내야 해요.`, `${who.en} certified for its ${course.en} in the ${a.round} review but is not top-certified, so you need this document.`));
  const docs = vd.docs.map((d) => (!d.top ? d : freeze({
    ...d,
    note: d.note ? L(`${d.note.ko} ${why(d).ko}`, `${d.note.en} ${why(d).en}`) : why(d),
    // 우수 인증 대학이면 서류를 내지 않으니 남는 물음(97만 원 기준)도 물을 까닭이 없다.
    unclear: isTop ? null : d.top.rest,
    ...(isTop ? { paper: null, due: null, brief: NOT_NEEDED } : d.top.scholar ? { brief: UNLESS_SCHOLAR } : {}),
    only: isTop ? (d.only || only('우수 인증 대학이 아닌 대학에 가는 사람만', 'Only if your university is not top-certified')) : d.only
  })));
  // 푼 문장의 근거인 인증 값을 묶음에 싣는다: 인증 확인일이 90일을 넘으면 내 길 · 준비 탭이 알린다(accreditationStale).
  return freeze({ ...vd, docs: freeze(docs), accreditation: a });
}

/** 과정의 서류 묶음. 없으면 null. only가 달린 서류를 따로 둔다(빼지 않는다). */
export function docsFor(program) {
  const pd = program && PROGRAM_DOCS[program.id];
  if (!pd) return null;
  const visa = visaDocsFor(program);
  // 접는 것은 출처가 「해당자만」 · 「가진 사람만」이라고 적은 서류뿐이다. 필수 서류는 내 조건과 상관없이 늘 보인다.
  const fits = (d) => !d.only;
  const all = [...pd.docs, ...visa.docs];
  return { program: pd, visa, all, mine: all.filter(fits), notMine: all.filter((d) => !fits(d)) };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v, max = 600) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const isPair = (v, max) => isObj(v) && isText(v.ko, max) && isText(v.en, max);
export const isIntake = (v) => typeof v === 'string' && /^\d{4}-(spring|summer|fall|winter)$/.test(v);
const isHttps = (v) => { try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; } };
const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const fail = (m) => { throw new TypeError('Invalid docs data: ' + m); };

const numbers = (s) => (s.match(/\d[\d,]*/g) || []).map((x) => Number(x.replace(/,/g, '')));
/** 준비 탭의 짧은 줄(paper · due · brief)의 글 전부. 지역에 따라 갈리는 brief는 둘 다 낸다. */
const isBrief = (v) => isPair(v, 280);
const shortLines = (d) => [d.paper, ...(d.due || []), ...(!d.brief ? [] : isBrief(d.brief) ? [d.brief] : [d.brief.local, d.brief.metro])].filter(Boolean);
/** 짧은 줄은 모양이 맞고, 그 숫자가 같은 말의 온 글(name · from · when · note)에 있어야 한다: 요강이 바뀌어 온 글만 고치고 짧은 줄을 빠뜨리는 일을 막는다. */
function isShort(d) {
  if (!(d.paper === null || isPair(d.paper, 40)) || !(d.due === null || (Array.isArray(d.due) && d.due.length > 0 && d.due.every((x) => isPair(x, 40))))) return false;
  if (!(d.brief === null || isBrief(d.brief) || (isObj(d.brief) && isBrief(d.brief.local) && isBrief(d.brief.metro)))) return false;
  return ['ko', 'en'].every((lang) => {
    const full = new Set([d.name, d.from, d.when, d.note].filter(Boolean).flatMap((x) => numbers(x[lang])));
    return shortLines(d).every((x) => numbers(x[lang]).every((n) => full.has(n)));
  });
}
const isPlace = (v) => isObj(v) && isPair(v.rule) && isPair(v.short, 80) && isPair(v.say);

/** 공개 묶음은 실제로 싣는 programIds를 넘긴다. catalog는 이 id들의 학기와 차수 원문이다. */
export function validateDocsData(programDocs = PROGRAM_DOCS, visaDocs = VISA_DOCS, programIds = Object.keys(programDocs), catalog = PROGRAMS, translations = TRANSLATE_DOCS) {
  const ids = new Set();
  const published = new Map(catalog.filter(p => !p.example && programIds.includes(p.id)).map(p => [p.id, p]));
  for (const p of published.values()) if (!isIntake(p.intake)) fail('program intake ' + p.id);
  const checkDoc = (d, where) => {
    if (!isObj(d) || !ID_RE.test(d.id) || ids.has(d.id) || !DOC_STAGES.includes(d.stage) || !isPair(d.name, 200)) fail('doc ' + where + ' ' + (d && d.id));
    for (const k of ['from', 'when', 'note', 'unclear']) if (!(d[k] === null || isPair(d[k]))) fail('doc text ' + d.id + ' ' + k);
    if (!(d.only === null || (isObj(d.only) && isPair(d.only.cond, 200)))) fail('doc only ' + d.id);
    if (!(d.changedAt === undefined || isDay(d.changedAt))) fail('doc changedAt ' + d.id);
    if (d.top !== undefined && !(d.stage === 'visa' && d.unclear && isObj(d.top) && (d.top.rest === null || isPair(d.top.rest)) && typeof d.top.scholar === 'boolean')) fail('doc top ' + d.id);
    if (!isShort(d)) fail('doc short line ' + d.id);
    ids.add(d.id);
  };
  const checkSet = (set, where, id) => {
    if (!isObj(set) || set.id !== id || !isObj(set.source) || !isPair(set.source.title) || !isHttps(set.source.url) || !isDay(set.checkedAt)) fail('source ' + where);
    if (!Array.isArray(set.docs) || !set.docs.length) fail('docs ' + where);
    if (!(set.rules === undefined || (Array.isArray(set.rules) && set.rules.every((r) => isPair(r))))) fail('rules ' + where);
    if (!(set.unclear === undefined || (Array.isArray(set.unclear) && set.unclear.every((r) => isPair(r))))) fail('unclear ' + where);
  };
  for (const [pid, pd] of Object.entries(programDocs)) {
    if (!programIds.includes(pid)) fail('unknown program ' + pid);
    checkSet(pd, pid, `docs-${pid}`);
    const owner = published.get(pid);
    if (!isIntake(pd.intake) || (owner && pd.intake !== owner.intake)) fail('intake ' + pid);
    if (!isPair(pd.how) || !isPair(pd.howShort, 80) || !(pd.site === undefined || isHttps(pd.site)) || !(pd.mail === undefined || isPair(pd.mail, 200)) || !isPair(pd.term) || !(pd.status === undefined || isPair(pd.status)) || !(pd.ask === undefined || isPair(pd.ask))) fail('program text ' + pid);
    for (const d of pd.docs) { checkDoc(d, pid); if (d.stage === 'visa') fail('visa doc in program ' + d.id); if (!d.id.startsWith(pid + '-')) fail('doc id prefix ' + d.id); }
    if (!Array.isArray(pd.deadlines)) fail('deadlines ' + pid);
    const seen = new Set();
    for (const x of pd.deadlines) {
      const key = `${x && x.round}-${x && x.key}`;
      if (!isObj(x) || !isDay(x.round) || !['docs', 'originals'].includes(x.key) || !(x.anyRound === undefined || x.anyRound === true) || !isDay(x.start) || x.start < x.round || !isPair(x.label) || !isPair(x.say, 120) || seen.has(key)) fail('deadline ' + pid);
      if (owner && !owner.applyRounds?.some(([start]) => start === x.round)) fail('deadline round ' + pid);
      seen.add(key);
    }
  }
  for (const [visa, vd] of Object.entries(visaDocs)) {
    checkSet(vd, visa, `docs-visa-${visa.toLowerCase().replace('-', '')}`);
    if (!isPair(vd.name)) fail('visa name ' + visa);
    if (!isPlace(vd.place) || !vd.rules.includes(vd.place.rule)) fail('visa place ' + visa);
    for (const d of vd.docs) { checkDoc(d, visa); if (d.stage !== 'visa') fail('non-visa doc in visa ' + d.id); }
  }
  // 번역 단추를 다는 줄은 실제로 있는 서류여야 하고, 종류는 첫 판의 둘뿐이다.
  for (const [id, kind] of Object.entries(translations)) if (!ids.has(id) || !['grad', 'transcript', 'either'].includes(kind)) fail('translate doc ' + id);
  return true;
}

/** 서류 기한을 대학 소식 글의 날로. id는 차수의 시작 날에 매단다(univ-<과정>-<차수 시작>-docs · -originals). docsDue는 맨 위 글을 고를 때 빼는 표시다. */
export function deadlineDates(programId) {
  const pd = PROGRAM_DOCS[programId];
  if (!pd) return [];
  return pd.deadlines.map((x) => freeze({ id: `univ-${programId}-${x.round}-${x.key}`, kind: 'deadline', start: x.start, label: x.label, docsDue: true, ...(x.anyRound && { anyRound: true }) }));
}
