// PATH 채널 자료. 글마다 공식 출처와 확인한 날이 붙는다. 순수 자료와 함수만 둔다(창, DOM, 저장소를 쓰지 않는다).
// 「대학 소식」 글은 손으로 적지 않고 study-data.mjs의 실제 과정 접수 차수에서 만든다(같은 날을 두 곳에 적지 않는다).
// 검사(validateChannelData)는 공개 묶음 도구와 시험이 부른다. 날짜에 따라 바뀌는 조건(90일, 지난 날)은 검사에 넣지 않는다.
import { daysUntil } from './study-data.mjs';
import { deadlineDates } from './docs-data.mjs';

const L = (ko, en) => Object.freeze({ ko, en });

export const DATE_KINDS = Object.freeze(['apply', 'exam', 'result', 'deadline']);
export const FOR_YOU = Object.freeze(['topikExam', 'finance', 'gksGrade', 'program']);
export const POST_STATUS = Object.freeze(['official', 'announced']);
export const CHANNEL_TONES = Object.freeze(['lapis', 'meadow', 'ink', 'coral']);
export const STALE_DAYS = 90;
export const NEW_DAYS = 14;

export const CHANNELS = Object.freeze([
  { id: 'topik', tone: 'lapis', name: L('TOPIK', 'TOPIK'), sub: L('시험 일정, 접수, 성적 쓰는 법', 'Test dates, registration and using your score') },
  { id: 'visa', tone: 'ink', name: L('비자와 서류', 'Visas and documents'), sub: L('유학 비자, 잔고 증명, 서류 확인', 'Student visas, proof of funds and document checks') },
  { id: 'scholarship', tone: 'meadow', name: L('장학금', 'Scholarships'), sub: L('정부 장학금, 대학 장학금, 모집 시기', 'Government and university scholarships and when they open') },
  { id: 'scam', tone: 'coral', name: L('사기 주의', 'Scam alerts'), sub: L('가짜 유학원 가리는 법, 공식 창구', 'Spotting fake agencies and finding the official desks') },
  { id: 'univ', tone: 'lapis', name: L('대학 소식', 'University news'), sub: L('공개 모집 요강의 접수 일정', 'Application dates from published admissions guides') },
  // 취업(2026-11-27): 유학생 · 졸업생이 일할 수 있는 규칙과 공식 행사. 개별 채용 공고는 싣지 않는다(공고 연동은 법 확인 전 끔, 결정 11-10 BM v1.16 ⑤).
  { id: 'jobs', tone: 'meadow', name: L('취업', 'Jobs'), sub: L('유학생 · 졸업생이 일할 수 있는 규칙', 'Work rules for students and graduates') }
].map(Object.freeze));

/** 글이 모이기 전인 채널. 목록에 한 줄로만 둔다. channel이 있는 것은 그 채널에 글이 생기면 화면이 목록에서 뺀다. */
export const COLLECTING = Object.freeze([L('한국 생활', 'Life in Korea'), Object.freeze({ channel: 'jobs', ko: '취업', en: 'Jobs' }), L('선배 이야기', 'Stories from seniors'), L('부모님 방', 'For parents')]);

/**
 * 손으로 적는 글. 사실과 날은 공식 쪽에서 직접 읽은 것만 쓴다(2026-11-21 확인).
 * 재정 금액과 잔고 증명 기간은 study-data.mjs의 RULES에만 두고 글에 다시 적지 않는다(「내게 해당되나요?」가 RULES를 읽는다).
 */
const freezePost = (p) => Object.freeze({ ...p, points: Object.freeze([...p.points]), dates: Object.freeze((p.dates || []).map(Object.freeze)) });
const KVAC_D2 = 'https://www.visaforkorea.mn/ko/study-visa-d-2-1d-2-4';
export const POSTS = Object.freeze([
  // 2026-12-25 자료 회차: 몽골 시행처 topik.mn의 2027년 시험 일정 표에서 직접 읽었다. 시험일과 성적 발표일은 TOPIK 누리집의 국외 일정(2026-11-11)과도 같다.
  {
    id: 'topik-mn-2027', channel: 'topik', status: 'official',
    title: L('2027년 몽골 TOPIK PBT(종이 시험), 첫 접수는 1월 18일부터 22일까지예요', '2027 paper-based TOPIK (PBT) in Mongolia: first registration is January 18–22'),
    points: [
      L('2027년 몽골에서 보는 TOPIK PBT(종이 시험) 일정이에요. 모두 네 번 열려요. 접수 기간은 회차마다 닷새이고, 한국에서 보는 시험의 접수일과 달라요. 어디서 접수하는지도 나라마다 달라서, 몽골에서는 시행처인 topik.mn에서 해요.',
        'In 2027 the paper-based TOPIK (PBT) is held four times in Mongolia. Each registration period lasts five days and differs from the dates for tests in Korea. Where you register also depends on the country: in Mongolia, it is the local organizer, topik.mn.'),
      L('TOPIK 제111회는 1월 18일부터 22일까지 접수하고 4월 11일에 시험을 봐요. 제112회는 2월 15일부터 19일까지 접수하고 5월 16일에 봐요. 제114회는 6월 28일부터 7월 2일까지 접수하고 10월 17일에 봐요. 제115회는 8월 16일부터 20일까지 접수하고 11월 14일에 봐요. 시험 날짜는 모두 일요일이에요.',
        'TOPIK round 111: register January 18 to 22, test on April 11. Round 112: register February 15 to 19, test on May 16. Round 114: register June 28 to July 2, test on October 17. Round 115: register August 16 to 20, test on November 14. All test days are Sundays.'),
      L('TOPIK 성적 발표일도 정해졌어요. 1월에 접수하는 제111회는 5월 31일, 2월에 접수하는 제112회는 6월 24일, 6월에 접수하는 제114회는 12월 9일, 8월에 접수하는 제115회는 12월 23일에 시험 결과가 나와요. 원서에 쓸 성적이면 원서 마감까지 결과가 나오는 회차를 고르세요.',
        'TOPIK results come out on May 31 for round 111 (register in January), June 24 for round 112 (February), December 9 for round 114 (June) and December 23 for round 115 (August). If you need the score for an application, choose a round whose results come out before the application deadline.')
    ],
    note: L('불가피한 사정이 생기면 일정이 바뀔 수 있으니 접수하기 전에 topik.mn에서 다시 확인하세요. 제110회와 제113회는 몽골 일정에 없어요. 문의 전화는 +976 7755-0855이고 월요일부터 금요일까지 받아요(접수 기간에는 09:00~17:00, 다른 때는 11:00~17:00).',
      'The schedule may change if something unavoidable happens, so check topik.mn again before you register. Rounds 110 and 113 are not on the Mongolia schedule. For questions, call +976 7755-0855, Monday to Friday (09:00–17:00 during registration, 11:00–17:00 at other times).'),
    source: { title: L('몽골 TOPIK 시행처(topik.mn) 2027년 시험 일정', 'TOPIK organizer in Mongolia (topik.mn): 2027 test schedule'), url: 'https://topik.mn/Home/Content/3' },
    checkedAt: '2026-12-25', postedAt: '2026-12-25',
    dates: [
      { id: 'topik-pbt111-apply-mn', kind: 'apply', start: '2027-01-18', end: '2027-01-22', label: L('PBT 제111회 접수(몽골)', 'PBT round 111 registration (Mongolia)') },
      { id: 'topik-pbt112-apply-mn', kind: 'apply', start: '2027-02-15', end: '2027-02-19', label: L('PBT 제112회 접수(몽골)', 'PBT round 112 registration (Mongolia)') },
      { id: 'topik-pbt111-exam-mn', kind: 'exam', start: '2027-04-11', label: L('PBT 제111회 시험(몽골)', 'PBT round 111 test (Mongolia)') },
      { id: 'topik-pbt112-exam-mn', kind: 'exam', start: '2027-05-16', label: L('PBT 제112회 시험(몽골)', 'PBT round 112 test (Mongolia)') },
      { id: 'topik-pbt111-result', kind: 'result', start: '2027-05-31', label: L('PBT 제111회 성적 발표', 'PBT round 111 results') },
      { id: 'topik-pbt112-result', kind: 'result', start: '2027-06-24', label: L('PBT 제112회 성적 발표', 'PBT round 112 results') },
      { id: 'topik-pbt114-apply-mn', kind: 'apply', start: '2027-06-28', end: '2027-07-02', label: L('PBT 제114회 접수(몽골)', 'PBT round 114 registration (Mongolia)') },
      { id: 'topik-pbt115-apply-mn', kind: 'apply', start: '2027-08-16', end: '2027-08-20', label: L('PBT 제115회 접수(몽골)', 'PBT round 115 registration (Mongolia)') },
      { id: 'topik-pbt114-exam-mn', kind: 'exam', start: '2027-10-17', label: L('PBT 제114회 시험(몽골)', 'PBT round 114 test (Mongolia)') },
      { id: 'topik-pbt115-exam-mn', kind: 'exam', start: '2027-11-14', label: L('PBT 제115회 시험(몽골)', 'PBT round 115 test (Mongolia)') },
      { id: 'topik-pbt114-result', kind: 'result', start: '2027-12-09', label: L('PBT 제114회 성적 발표', 'PBT round 114 results') },
      { id: 'topik-pbt115-result', kind: 'result', start: '2027-12-23', label: L('PBT 제115회 성적 발표', 'PBT round 115 results') }
    ],
    forYou: 'topikExam', action: { label: L('몽골 TOPIK 접수처(topik.mn)', 'TOPIK registration in Mongolia (topik.mn)'), url: 'https://topik.mn/' }
  },
  {
    id: 'topik-mn-2026-results', channel: 'topik', status: 'official',
    title: L('2026년 하반기 몽골 TOPIK 성적 발표 일정', 'TOPIK score release schedule for Mongolia, second half of 2026'),
    points: [
      L('PBT 제108회(10월 18일 시험) 성적 발표 예정일은 12월 10일, 제109회(11월 15일 시험)는 12월 22일이었어요.', 'Scores for PBT round 108 (October 18) were scheduled for December 10 and those for round 109 (November 15) for December 22.'),
      L('IBT 제16회(11월 28일 몽골국립대학교 시험) 성적 발표 예정일은 12월 18일이었어요.', 'Scores for IBT round 16 (November 28 at the National University of Mongolia) were scheduled for December 18.'),
      L('TOPIK 성적은 성적 발표일로부터 2년 동안 유효해요.', 'TOPIK scores are valid for two years from the results date.')
    ],
    source: { title: L('TOPIK 누리집 시험 일정', 'TOPIK official test schedule'), url: 'https://www.topik.go.kr/TWGUID/TWGUID0020.do?searchGubun=ALL' },
    checkedAt: '2026-12-25', postedAt: '2026-11-21',
    dates: [
      { id: 'topik-ibt16-exam-mn', kind: 'exam', start: '2026-11-28', label: L('IBT 제16회 시험(몽골)', 'IBT round 16 test (Mongolia)'), url: 'https://topik.mn/ibt/Home/Content/3' },
      { id: 'topik-pbt108-result', kind: 'result', start: '2026-12-10', label: L('PBT 제108회 성적 발표', 'PBT round 108 results') },
      { id: 'topik-ibt16-result', kind: 'result', start: '2026-12-18', label: L('IBT 제16회 성적 발표', 'IBT round 16 results') },
      { id: 'topik-pbt109-result', kind: 'result', start: '2026-12-22', label: L('PBT 제109회 성적 발표', 'PBT round 109 results') }
    ],
    forYou: 'topikExam', action: { label: L('TOPIK 누리집 열기', 'Open the TOPIK site'), url: 'https://www.topik.go.kr/' }
  },
  {
    id: 'topik-2027-plan', channel: 'topik', status: 'official',
    title: L('2027년 TOPIK, 몽골과 한국의 접수일을 구분해 주세요', '2027 TOPIK registration dates differ in Mongolia and Korea'),
    points: [
      L('2027년에는 PBT가 제110회부터 제115회까지 여섯 번, IBT가 제17회부터 제22회까지 여섯 번 열려요(교육부 공고 제2026-419호).', 'In 2027 there are six PBT rounds (110–115) and six IBT rounds (17–22), under Ministry of Education notice 2026-419.'),
      L('몽골에서 보는 제111회 PBT는 2027년 1월 18일부터 22일까지 접수해요. 다른 회차의 날짜는 이 주제의 「2027년 몽골 TOPIK PBT(종이 시험)」 글에 있어요.', 'For PBT round 111 in Mongolia, registration runs from January 18 to 22, 2027. Dates for the other rounds are in the “2027 paper-based TOPIK (PBT) in Mongolia” post in this topic.'),
      L('제111회 PBT 한국 국내 접수는 2027년 1월 26일부터 2월 1일까지예요. 이 기간은 몽골 접수에 적용되지 않아요.', 'Registration for PBT round 111 in Korea runs from January 26 to February 1, 2027. These dates apply only to tests in Korea.')
    ],
    source: { title: L('TOPIK 누리집 「2027년 한국어능력시험 시행계획 공고」', 'TOPIK site: 2027 TOPIK administration plan'), url: 'https://www.topik.go.kr/TWINFO/TWINFO0011.do?bbsId=BBSMSTR00076&nttId=140003' },
    checkedAt: '2026-12-25', postedAt: '2026-11-21', dates: [],
    forYou: null, action: { label: L('몽골 TOPIK 접수처(topik.mn)', 'TOPIK registration in Mongolia (topik.mn)'), url: 'https://topik.mn/' }
  },
  // 2026-12-01 자료 회차: TOPIK 누리집 공지 본문에서 직접 읽었다. 한국 안에서 보는 시험의 접수만 다룬다.
  {
    id: 'topik-110-kr-apply', channel: 'topik', status: 'official',
    title: L('한국에서 보는 제110회 TOPIK 접수는 12월 14일에 끝났어요', 'TOPIK round 110 in Korea: registration closed on Dec 14'),
    points: [
      L('제110회 TOPIK은 2027년 1월 10일 일요일에 한국에서 열려요. 접수는 2026년 12월 14일 16시에 끝났고 추가 접수는 없어요. 성적은 2027년 2월 4일 15시에 발표돼요.',
        'TOPIK round 110 is held in Korea on Sunday, Jan 10, 2027. Registration closed at 16:00 on Dec 14, 2026, and there is no extra registration. Results come out at 15:00 on Feb 4, 2027.'),
      L('수험표는 12월 28일 10시부터 시험이 시작되기 전까지 출력할 수 있어요.', 'You can print your test ticket from 10:00 on Dec 28 until the test starts.'),
      L('환불을 신청하면 12월 21일까지는 응시료의 50%, 12월 22일부터 2027년 1월 9일 13시까지는 40%를 돌려받아요. 매일 9~10시는 누리집 점검 시간이고, 밤 11시~아침 7시는 은행 점검으로 신청에 오류가 날 수 있어요.', 'Refunds are 50% of the fee through Dec 21, then 40% from Dec 22 until 13:00 on Jan 9, 2027. The site is down 9:00–10:00 daily, and bank maintenance (23:00–7:00) can cause errors.')
    ],
    // 2026-12-14 17 자료 회차: 접수가 끝나 같은 공지 본문의 정정 · 수험표 · 환불 · 성적 발표 날짜로 바꿨다.
    // 2026-12-15 17 자료 회차: 지나간 환불 신청 불가 시간(12-14 18시~12-15 9시) 문장을 뺐다.
    note: L('시험 날 가져갈 신분증의 영문 성명이 수험표의 영문 성명과 일부라도 다르면 시험을 볼 수 없고, 모바일 신분증은 인정되지 않아요. 이 글은 한국에서 보는 시험 안내이고, 시각은 모두 한국 시간이에요. 몽골에서 보는 시험은 topik.mn에서 따로 접수해요.',
      'If the English name on your ID differs at all from the one on your test ticket, you cannot take the test, and mobile IDs are not accepted. This post covers the test held in Korea; all times are Korean time (KST). Tests taken in Mongolia are registered separately at topik.mn.'),
    source: { title: L('TOPIK 누리집 「제110회 한국어능력시험(TOPIK) 접수 안내[대한민국]」(2026-12-01)', 'TOPIK site: Round 110 TOPIK registration notice for Korea (2026-12-01)'), url: 'https://www.topik.go.kr/TWINFO/TWINFO0011.do?bbsId=BBSMSTR00076&nttId=140265' },
    checkedAt: '2026-12-25', postedAt: '2026-12-01',
    dates: [
      { id: 'topik-110-kr-reg', kind: 'apply', start: '2026-12-08', end: '2026-12-14', label: L('제110회 TOPIK 접수(한국)', 'TOPIK round 110 registration (Korea)') },
      { id: 'topik-110-kr-exam', kind: 'exam', start: '2027-01-10', label: L('제110회 TOPIK 시험(한국)', 'TOPIK round 110 test (Korea)') },
      { id: 'topik-110-kr-result', kind: 'result', start: '2027-02-04', label: L('제110회 TOPIK 성적 발표(한국)', 'TOPIK round 110 results (Korea)') }
    ],
    forYou: null, action: { label: L('TOPIK 누리집 열기', 'Open the TOPIK site'), url: 'https://www.topik.go.kr/' }
  },
  {
    id: 'visa-funds-proof', channel: 'visa', status: 'official',
    title: L('유학 비자 잔고 증명, 얼마를 얼마 동안', 'Proof of funds for a student visa: how much, and for how long'),
    points: [
      L('유학(D-2)과 어학연수(D-4) 비자를 신청할 때 은행 잔고 증명이 필요해요. 금액은 비자 종류와 대학이 수도권인지에 따라 달라요.', 'Student (D-2) and language training (D-4) visas need proof of funds. The amount depends on the visa and on whether the school is in the Seoul area.'),
      L('몽골에서 신청할 때는 예치증명서와 함께, 유학(D-2)은 본인이나 부모의 몽골 은행 계좌 거래내역서를, 어학연수(D-4)는 본인이나 부모의 몽골 은행잔고증명서를 내요. 언제 발급받는지와 얼마 동안 유지하는지에도 조건이 있어요.', 'In Mongolia you submit a deposit certificate plus, for a student (D-2) visa, the statement of your own or a parent’s Mongolian bank account, or, for language training (D-4), a Mongolian bank balance certificate. There are rules on when it is issued and how long the money is kept.'),
      L('법무부가 2026-10-07에 TOPIK 4급(또는 사회통합프로그램 4단계)이 있으면 이 증명을 면제하는 계획을 발표했어요. 계획표에는 2026년 하반기로 적혀 있지만 시행 공지는 아직 없어요. 지금은 증명이 필요해요.', 'On 2026-10-07 the Ministry of Justice announced a plan to waive this proof for TOPIK level 4 (or KIIP level 4). The plan says the second half of 2026, but no start has been announced yet. For now the proof is required.')
    ],
    // KVAC에서 읽은 사실은 출처 줄(법무부)과 따로 적는다. 원문장부에 KVAC 두 쪽을 함께 걸어 두어 이 글의 확인일이 두 목록까지 덮는다(2026-11-28 검수 B3).
    note: L('KVAC 몽골 유학(D-2) 서류 목록 7번 칸: 예치증명서와 본인 또는 부모의 몽골 은행 계좌 거래내역서. 같은 칸에 「우수 인증 대학은 해당되지 않음」이라고 적혀 있어요. 어학연수(D-4) 서류 목록에는 본인 또는 부모의 몽골 은행잔고증명서가 적혀 있어요. 두 목록도 이 글의 확인일에 함께 확인했어요. 내 학교가 해당되는지는 아래 KVAC 서류 목록에서 확인하세요.', 'KVAC Mongolia student visa (D-2) list, item 7: a deposit certificate and the transaction statement of your own or a parent’s Mongolian bank account. The same item says it does not apply to top-certified universities. The language training (D-4) list asks for a Mongolian bank balance certificate in your own or a parent’s name. Both lists were checked on this post’s check date. Check whether your school counts in the KVAC list below.'),
    source: { title: L('법무부 2026-10-07 보도자료(별첨의 현행 기준)', 'Ministry of Justice press release, 2026-10-07 (current rules in the annex)'), url: 'https://www.moj.go.kr/bbs/moj/182/611170/artclView.do' },
    checkedAt: '2026-12-25', postedAt: '2026-11-21', dates: [],
    forYou: 'finance', action: { label: L('KVAC 유학 비자 서류 목록', 'KVAC student visa document list'), url: KVAC_D2 }
  },
  {
    id: 'visa-docs-mn', channel: 'visa', status: 'official',
    title: L('몽골에서 유학 비자를 낼 때 챙길 서류', 'Documents for a student visa applied for in Mongolia'),
    points: [
      L('KVAC 서류 목록에는 학력 서류를 「아포스티유 확인을 받은 서류」로 내라고 적혀 있어요. 몽골 학교 졸업자는 원본으로 되는지 문구가 분명하지 않으니 KVAC에 먼저 물어보세요.', 'The KVAC list asks for academic documents “with an Apostille”. The wording on whether graduates of Mongolian schools may submit originals is unclear, so ask KVAC first.'),
      L('결핵진단서가 필요해요. 대사관이 지정한 울란바토르 병원 아홉 곳에서 받을 수 있고, 병원 목록은 KVAC 누리집에 있어요.', 'A tuberculosis certificate is required. You can get it at nine Ulaanbaatar hospitals designated by the embassy; the list is on the KVAC site.'),
      L('몽골어 서류에는 번역본과 번역자 신분증 사본, 「번역자 확인서」를 함께 내요. 심사는 20일 걸리고, KVAC에 본인이 직접 접수할 수 있어요.', 'Mongolian-language documents need a translation, a copy of the translator’s ID and a translator’s confirmation form. Review takes 20 days, and you can apply at KVAC yourself.')
    ],
    source: { title: L('KVAC 몽골 「유학(D-2-1~D-2-4)」 서류 목록', 'KVAC Mongolia: Study visa (D-2-1 to D-2-4) documents'), url: KVAC_D2 },
    checkedAt: '2026-12-25', postedAt: '2026-11-21', dates: [],
    forYou: null, action: { label: L('KVAC 유학 비자 서류 목록', 'KVAC student visa document list'), url: KVAC_D2 }
  },
  // 2026-12-25 자료 회차: KVAC 「주요 공지사항」의 영어, 한국어, 몽골어 쪽과 온라인 예약 안내 쪽에서 직접 읽었다.
  {
    id: 'visa-kvac-jan-2027', channel: 'visa', status: 'official',
    title: L('2027년 1월 4일부터 비자센터(KVAC) 온라인 예약이 열리고, 비자 결과는 이메일로 알려 줘요', 'From January 4, 2027, the visa center (KVAC) opens online booking and emails visa result notices'),
    points: [
      L('2027년 1월 4일부터 한국비자신청센터(KVAC) 방문 예약을 온라인으로 할 수 있어요. 2027년에 KVAC에 낸 신청은 비자 심사 결과가 나오면 온라인 예약 때 적은 이메일로 알려 줘요. 자주 확인하는 이메일을 정확하게 적으세요.',
        'From January 4, 2027 you can book an appointment to visit the Korea Visa Application Center (KVAC) online. For applications filed at KVAC in 2027, KVAC emails you when the visa result is out, using the address you gave when booking online. Enter an address you check often, and type it correctly.'),
      L('KVAC 안내로는 유학(D-2)과 어학연수(D-4-1) 비자의 심사 기간이 20일이고, 심사가 끝나면 결과가 나와요. 결과는 비자포털(visa.go.kr)에서 직접 조회할 수도 있지만, 이제 회원가입을 해야 해요. 1월 4일부터는 KVAC에 직접 가서 낸 신청에 결과를 인쇄한 종이를 더 주지 않아요. 종이가 필요하면 KVAC의 출력 서비스를 이용하세요.',
        'KVAC lists a 20-day processing period for D-2 and D-4-1 visas. You can also check the result yourself on the Korea Visa Portal (visa.go.kr), but you now need an account. From January 4, KVAC no longer gives a printed result for applications filed in person; use its printing service if you need one.'),
      L('한국 비자를 어디서 어떤 방법으로 신청하는지도 달라져요. 2027년 1월 1일부터 모두 KVAC에서 접수해요. 다른 사람에게 맡기려면 KVAC나 대사관에 등록한 업체인지 먼저 확인하세요. F 계열 비자와 사증발급인정서로 신청하는 비자는 업체에 맡길 수 없고, 1월 4일부터 반드시 KVAC에 내야 해요.',
        'From January 1, 2027, you apply for a Korean visa only at KVAC. Before hiring anyone, check that it is an agency registered with KVAC or the embassy. F-series visas and visas applied for with a visa issuance certificate cannot go through an agency: from January 4 you must file them at KVAC.')
    ],
    note: L('직접 낼 때 서비스 수수료는 창구에서 서류를 내면서 KVAC 공식 계좌로 이체해요. 미리 보내지 않아도 돼요. 영수증을 받지 못했으면 달라고 하고, KVAC를 나가기 전에 금액과 적힌 내용이 맞는지 확인하세요. 비자포털은 2026년 12월 22일에, 개인회원은 12월 말쯤부터 가입할 수 있을 예정이라고 알렸어요. 그전에 진행 상황이나 비자 발급확인서가 필요하면 비자센터(KVAC)에 물어보세요. 전화번호는 7766-8888, 이메일은 kvacmninfo@iom.int예요.',
      'When you file in person, you pay the service fee by transfer to KVAC’s official account as you hand in your documents at the counter. There is no need to pay in advance. Ask for a receipt if you do not get one, and check the amount and details before you leave KVAC. On December 22, 2026 the Korea Visa Portal said individuals should be able to sign up from around the end of December. If you need your application status or visa grant notice before then, contact KVAC: phone number 7766-8888, email kvacmninfo@iom.int.'),
    source: { title: L('KVAC 몽골 「주요 공지사항」', 'KVAC Mongolia: Important Notices'), url: 'https://www.visaforkorea.mn/important-notices' },
    checkedAt: '2026-12-25', postedAt: '2026-12-25', dates: [],
    forYou: null, action: { label: L('KVAC 공식 누리집', 'KVAC official site'), url: 'https://www.visaforkorea.mn/' }
  },
  // 2026-12-25 자료 회차: 하이코리아 공지사항 2026-12-24, 2026-12-21 글에서 직접 읽었다. 90일 기한은 출입국관리법 제31조다.
  {
    id: 'visa-hikorea-visit-2026', channel: 'visa', status: 'official',
    title: L('외국인등록을 아직 안 했다면, 지금은 하이코리아 예약 없이 출입국관서에 가면 돼요', 'Not registered as a foreign resident yet? For now, go to the immigration office without a HiKorea booking'),
    points: [
      L('하이코리아는 2026년 12월 24일에, 외국인등록을 하지 않은 외국인의 방문예약을 잠시 멈춘다고 알렸어요. 한국에 막 도착해 외국인등록증을 신청해야 하는 유학생도 여기에 들어가요. 이렇게 예약이 막힌 사람은 예약 없이 내가 사는 곳을 맡는 출입국관서(흔히 출입국관리사무소라고 해요)에 가서 신청하면 돼요. 다시 여는 날은 하이코리아가 따로 알릴 예정이에요.',
        'On December 24, 2026, HiKorea said visit bookings (appointments, reservations) are paused for anyone who has not registered for a residence card, including new students. If this is you, apply at the immigration office for your area without an appointment. HiKorea will say when bookings reopen.'),
      L('외국인등록증 신청 기한은 입국한 날부터 90일까지예요. 한국에 90일 넘게 머물 유학생은 꼭 그 안에 해야 해요. 이미 해 둔 예약은 그대로 유효하니 예약한 날에 가면 돼요. 외국인등록을 마친 사람은 하이코리아에 회원가입을 해야 방문예약을 할 수 있어요.',
        'If you will stay more than 90 days, the deadline to complete residence registration and apply for your residence card is 90 days from arrival. A booking you already have is still valid, so go on the booked day. If you have already registered, sign up as a HiKorea member before booking a visit.'),
      L('체류기간이 끝나는 날(체류만료일) 조회, 외국인등록증 유효확인, 전자민원 허가서 발급확인 같은 일부 조회는 2026년 12월 31일까지 점검으로 쓸 수 없어요. 급하게 확인할 일이 있으면 외국인종합안내센터 1345에 물어보세요. 몽골어 상담은 평일 오전 9시부터 오후 6시까지예요. 공휴일은 쉬고, 통화료가 들어요.',
        'Some look-ups are down until December 31, 2026, such as your stay expiry date, residence card validity and permits issued online. If it is urgent, call the Immigration Contact Center at 1345. Mongolian support runs 9:00 to 18:00 on weekdays, except public holidays. Call charges apply.')
    ],
    note: L('외국인등록증을 어디서 신청하는지 모르면, 아래 단추를 눌러 내가 사는 곳을 맡는 출입국관서를 찾으세요. 90일 기한은 출입국관리법 제31조에 있어요. 회원가입을 하지 않고 해 둔 예약을 확인하거나 취소하려면, 가입한 뒤 하이코리아 질의응답(Q&A) 게시판에 신청하세요.',
      'If you do not know where to apply for your residence card (also called the alien registration card, ARC), use the button below to find the immigration office for your area. The 90-day deadline is in the Immigration Act, Article 31. To check or cancel a booking you made without signing up, sign up first and then post a request on HiKorea’s Q&A board.'),
    source: { title: L('하이코리아 「단기체류자 방문예약 서비스 이용 제한 안내」(2026-12-24)', 'HiKorea: Limits on visit bookings for short-term visitors (2026-12-24)'), url: 'https://www.hikorea.go.kr/board/BoardNtcDetailR.pt?BBS_SEQ=1&BBS_GB_CD=BS10&NTCCTT_SEQ=2048&page=1' },
    checkedAt: '2026-12-25', postedAt: '2026-12-25', dates: [],
    forYou: null, action: { label: L('관할 출입국관서 찾기', 'Find your immigration office'), url: 'https://www.hikorea.go.kr/gvrnsrch/GvrnSrchPageR.pt' }
  },
  // 2026-11-30 자료 회차: 대사관 공지 본문과 첨부 공고문(hwp)에서 직접 읽었다.
  {
    id: 'visa-kvac-only-2027', channel: 'visa', status: 'official',
    title: L('2027년 1월부터 몽골에서 한국 비자는 KVAC에서만 접수해요', 'From January 2027, Korean visas in Mongolia are filed only at KVAC'),
    points: [
      L('주몽골 한국대사관은 2027년 1월 1일부터 한국 비자 신청서를 KVAC 한 곳에서만 받는다고 공고했어요(2026-11-23). 원칙적으로 본인이 KVAC에 직접 가서 신청해요.', 'The Korean Embassy in Mongolia announced on 2026-11-23 that from Jan 1, 2027, Korean visa applications will be accepted only at KVAC. In principle, you apply in person at KVAC.'),
      L('다른 사람에게 맡기려면 KVAC나 대사관에 등록한 업체를 통해야 해요. 유학원도 등록할 수 있어요. 업체에 맡기는 일은 본인이나 대사관이 지정한 사람만 할 수 있어요. F 계열 비자는 대리신청이 안 돼요. 사증발급인정서로 신청하는 비자도 대리신청이 안 되고 KVAC에 직접 가야 해요.', 'Anyone applying for you must be an agency registered with KVAC or the embassy; study agencies can register. Only you or someone the embassy designates may hire the agency. F-series visas cannot be filed by an agency, nor can visas applied for with a visa issuance certificate: go to KVAC yourself.'),
      L('대사관은 2026년 12월 16일에 등록 업체 19곳의 명단을 발표했어요. 이 업체들은 2027년 1월 1일부터 대리신청을 맡고, 등록은 2027년 12월 31일까지예요. 맡기기 전에 명단에 있는 업체인지 꼭 확인하세요. 등록 업체는 표준 수수료를 지키고 공개해야 하며, KVAC 수수료는 따로 내요.', 'On Dec 16, 2026 the embassy posted its list of 19 registered agencies. They may file for you from Jan 1, 2027, and registration runs to Dec 31, 2027. Check that an agency is on the list before hiring it. Registered agencies must keep to and publish standard fees; KVAC fees are separate.')
    ],
    note: L('업체가 등록하려면 몽골 법인으로 3년 이상, 한국 비자 관련 실적 3년 이상, 한국어 능통 직원(TOPIK 4급 이상 등) 1명 이상 같은 요건을 갖춰야 해요. 허위 · 위조 서류를 내면 업무가 정지되거나 등록이 취소돼요. 등록 업체는 과장 광고를 할 수 없어요. 등록 업체 명단은 대사관 공지사항의 「사증 대리신청업체 등록 결과 공고」(2026-12-16) 첨부 파일에 있어요.', 'To register, an agency needs, among other things, 3 or more years as a Mongolian company, 3 or more years of Korean visa work, and at least one staff member fluent in Korean (such as TOPIK level 4). Agencies that submit false or forged documents can be suspended or removed. Registered agencies may not use exaggerated advertising. The list of registered agencies is attached to the embassy notice “Results of visa application agency registration” (2026-12-16).'),
    source: { title: L('주몽골 한국대사관 「사증 대리신청 업체 등록 공고」(2026-11-23)', 'Korean Embassy in Mongolia: Registration of visa application agencies (2026-11-23)'), url: 'https://overseas.mofa.go.kr/mn-ko/brd/m_373/view.do?seq=1339567' },
    checkedAt: '2026-12-25', postedAt: '2026-11-30',
    dates: [{ id: 'visa-agent-list-20261216', kind: 'result', start: '2026-12-16', label: L('대사관 비자 대리신청 등록 업체 발표', 'Embassy list of registered visa agencies') }],
    forYou: null, action: { label: L('KVAC 공식 누리집', 'KVAC official site'), url: 'https://www.visaforkorea.mn/' }
  },
  {
    id: 'gks-2027-u', channel: 'scholarship', status: 'official',
    title: L('2027 GKS 학부 대사관 전형 접수가 끝났어요. 최종 결과는 1월 7일 발표 예정이에요', '2027 GKS undergraduate embassy applications have closed. Final results are expected on January 7'),
    points: [
      L('2027 학부 장학생 대사관 전형은 몽골에서 4명을 뽑아요. 일반 전형 2명, 지방 대학에만 지원하는 R-GKS 전형 2명이에요. 접수는 2026년 9월 15~30일에 끝났어요.', 'The 2027 undergraduate embassy track selects 4 students from Mongolia: 2 in the general track and 2 in R-GKS, which applies to regional universities only. Applications ran Sep 15–30, 2026 and have closed.'),
      L('지원 조건은 만 25세 미만(2002년 3월 1일 이후 출생), 고등학교 졸업 또는 졸업 예정, 본인과 부모 모두 외국 국적이에요. TOPIK 3급 이상이면 가산점이 있어요.', 'You must be under 25 (born on or after Mar 1, 2002), have finished or be finishing high school, and you and both parents must hold non-Korean nationality. TOPIK level 3 or higher earns extra points.'),
      L('장학생은 한국어연수 1년과 학위 과정 동안 등록금(학기당 500만 원 한도), 왕복 항공료, 학업장려금(학위 기간 한 해 1,440만 원)을 받아요. 최종 합격 발표는 2027년 1월 7일 예정이에요.', 'Scholars get one year of Korean training plus the degree, with tuition (up to ₩5,000,000 a semester), round-trip airfare and a stipend (₩14,400,000 a year during the degree). Final results are planned for Jan 7, 2027.')
    ],
    source: { title: L('주몽골 한국대사관 「2027 정부초청 외국인(몽골국적) 학부 장학생 모집」', 'Korean Embassy in Mongolia: 2027 GKS undergraduate call'), url: 'https://overseas.mofa.go.kr/mn-ko/brd/m_373/view.do?seq=1339551' },
    checkedAt: '2026-12-25', postedAt: '2026-11-21',
    dates: [{ id: 'gks-2027-u-final', kind: 'result', start: '2027-01-07', label: L('GKS 학부 최종 합격 발표(예정)', 'GKS undergraduate final results (planned)') }],
    forYou: 'gksGrade', criteria: { gradePct: 80, of: L('고등학교 전 학년 성적', 'all high school years'), other: L('또는 석차 상위 20% 안, 또는 CGPA 2.64/4.0 이상', 'or the top 20% of your class, or a CGPA of 2.64/4.0 or higher') },
    action: null
  },
  {
    id: 'gks-2027-u-university-round2', channel: 'scholarship', status: 'official',
    title: L('2027 GKS 학부 대학 전형 2차 결과가 나왔어요', 'The 2027 GKS Undergraduate University Track Round 2 results are out'),
    points: [
      L('한국 시간 2026년 12월 24일 게시된 Study in Korea 공지의 첫 번째 첨부 명단에서 본인 이름을 찾아 2차 합격 여부를 확인해 주세요. 합격자는 두 번째 첨부 안내문도 꼭 읽어야 해요.', 'Please check whether you passed Round 2 by finding your name in the first attached list of the Study in Korea notice posted on December 24, 2026 Korea time. Successful applicants must also read the second attached guide.'),
      L('2차 합격자 가운데 지원한 뒤에 TOPIK 5급이나 6급을 땄거나, 유효한 5급이나 6급이 있는데 아직 알리지 않은 사람은 한국 시간 2026년 12월 29일까지 성적증명서를 PDF로 만들어 이메일(gksselection@korea.kr)로 내세요. 유효한 5급이나 6급이면 한국어연수 1년을 면제받아요. 이미 낸 급수가 그대로면 다시 내지 않아도 돼요.', 'If you passed Round 2 and earned TOPIK level 5 or 6 after applying, or hold a valid one you have not reported, email the PDF certificate to gksselection@korea.kr by December 29, 2026 (KST). It exempts you from the one-year Korean program. If your reported level is unchanged, do not resend it.'),
      L('2차 합격자 가운데 졸업예정증명서나 임시 졸업증명서로 지원한 사람은 한국 시간 2026년 12월 31일까지 정식 졸업증명서(또는 졸업장)와 최종 성적증명서를 국립국제교육원에 내야 해요. 서류는 아포스티유나 영사 확인을 받아야 하고, 한국어나 영어가 아니면 인증 번역문을 붙여요.', 'If you passed Round 2 with an expected or provisional graduation certificate, send the official certificate or diploma and final transcript to NIIED by December 31, 2026 (KST), apostilled or consular-confirmed, with a certified translation if not in Korean or English.')
    ],
    note: L('2차 합격은 최종 선발 전 단계예요. 최종 결과는 2027년 1월 7일에 Study in Korea 누리집에서 발표할 예정이에요.', 'Passing Round 2 is a step before final selection. Final results are planned for January 7, 2027 on the Study in Korea website.'),
    source: { title: L('국립국제교육원 Study in Korea 2027 GKS 학부 대학 전형 2차 결과 공지', 'NIIED Study in Korea 2027 GKS Undergraduate University Track Round 2 Results Notice'), url: 'https://www.studyinkorea.go.kr/ko/notice/scholarshipsRead.do?nttId=4552&bbsId=BBSMSTR_000000000461&boardSort=3' },
    checkedAt: '2026-12-25', postedAt: '2026-12-24',
    dates: [{ id: 'gks-2027-u-university-topik', kind: 'deadline', start: '2026-12-29', label: L('GKS 학부 대학 전형 TOPIK 5급, 6급 성적증명서 제출 마감', 'GKS undergraduate university track: TOPIK level 5 or 6 certificate due') }, { id: 'gks-2027-u-university-grad-cert', kind: 'deadline', start: '2026-12-31', label: L('GKS 학부 대학 전형 졸업 서류 제출 마감', 'GKS undergraduate university track: graduation documents due') }],
    forYou: null, action: { label: L('결과 공지 보기', 'View Results Notice'), url: 'https://www.studyinkorea.go.kr/ko/notice/scholarshipsRead.do?nttId=4552&bbsId=BBSMSTR_000000000461&boardSort=3' }
  },
  // 2026-12-02 자료 회차: Study in Korea 장학금 공지 본문과 첨부 안내문(PDF, 2026-12-02 자)에서 직접 읽었다.
  {
    id: 'gks-2027-u-round2', channel: 'scholarship', status: 'official',
    title: L('2027 GKS 학부 대사관 전형 2차 결과가 나왔어요', 'Round 2 results are out for the 2027 GKS undergraduate embassy track'),
    points: [
      L('국립국제교육원이 2026년 12월 2일에 2027 GKS 학부 대사관 전형의 2차 선발 결과를 발표했어요. 2차 대상자는 Study in Korea 누리집에 로그인해 마이페이지에서 결과를 확인하세요.',
        'On Dec 2, 2026, NIIED announced the round 2 results for the 2027 GKS undergraduate embassy track. Round 2 candidates should log in to the Study in Korea site and check the result on My Page.'),
      L('국립국제교육원 Study in Korea에 2027 GKS 학부 대사관 전형 3차 대학 심사 결과 안내 배너가 게시됐어요. 마이페이지에서 결과를 확인하고 합격자는 “Select University”를 눌러 주세요.', 'A notice banner for the 2027 GKS Undergraduate Embassy Track Round 3 university review results has been posted on NIIED Study in Korea. Please check your result on My Page. If you passed, click “Select University”.'),
      L('3차에 붙으면 12월 29일 18시(한국 시간)까지 마이페이지에서 갈 대학 한 곳을 골라야 해요. 한 곳에만 붙었어도 꼭 골라야 하고, 한 번 확정하면 바꿀 수 없어요. 고른 뒤 상태가 「Selection Completed」로 바뀌었는지 확인하세요. 최종 합격 발표는 2027년 1월 7일 예정이에요.',
        'If you pass round 3, choose one university on My Page by 18:00 KST on Dec 29, even if only one accepted you. The choice cannot be changed once confirmed; check that the status shows "Selection Completed". Final results are planned for Jan 7, 2027.')
    ],
    note: L('졸업예정 증명서나 임시 졸업증명서로 지원했다면 정식 졸업증명서(또는 졸업장)와 최종 성적증명서를 12월 31일까지 국립국제교육원에 내야 해요. 서류는 아포스티유나 영사 확인을 받아야 하고, 한국어나 영어가 아니면 인증 번역문을 붙여요. 기한까지 내지 않으면 탈락하거나 장학금이 취소될 수 있어요. 지원한 뒤 TOPIK 5급이나 6급을 땄거나, 유효한 5 · 6급이 이미 있는데 알리지 않았다면 12월 24일까지 성적증명서를 이메일로 내야 했어요. 유효한 5 · 6급이면 한국어연수 1년을 면제받고 2027년 3월에 바로 학위 과정을 시작해요. 제109회 PBT와 제16회 IBT 성적까지 인정돼요. 졸업 서류를 보낼 우편 주소와 성적증명서를 보낼 이메일 주소는 공지에 첨부된 안내문에 있어요.',
      'If you applied with an expected or provisional graduation certificate, send your official graduation certificate (or diploma) and final transcript to NIIED by Dec 31, apostilled or consular-confirmed, with a certified translation if not in Korean or English. Missing the deadline may lead to disqualification or cancellation. Unreported valid TOPIK level 5 or 6 scores had to be emailed by Dec 24; they let you skip the one-year Korean program and start your degree in March 2027. Scores up to PBT round 109 and IBT round 16 count. The mailing and email addresses are in the attached notice.'),
    source: { title: L('Study in Korea 장학금 공지 「[Embassy Track-2nd Round Result] 2027 GKS Undergraduate Degree Program」(2026-12-02)', 'Study in Korea scholarship notice: [Embassy Track-2nd Round Result] 2027 GKS Undergraduate Degree Program (2026-12-02)'), url: 'https://www.studyinkorea.go.kr/ko/notice/scholarshipsRead.do?nttId=4546&bbsId=BBSMSTR_000000000461&boardSort=3' },
    checkedAt: '2026-12-25', postedAt: '2026-12-02',
    dates: [
      { id: 'gks-2027-u-round3-result', kind: 'result', start: '2026-12-24', label: L('GKS 학부 대사관 전형 3차 결과 확인', 'GKS Undergraduate Embassy Track Round 3 Result Check') },
      { id: 'gks-2027-u-topik-cert', kind: 'deadline', start: '2026-12-24', label: L('GKS 학부 대사관 전형 TOPIK 5급, 6급 성적증명서 제출 마감', 'GKS undergraduate embassy track: TOPIK level 5 or 6 certificate due') },
      { id: 'gks-2027-u-univ-choice', kind: 'deadline', start: '2026-12-29', label: L('GKS 학부 대사관 전형 최종 대학 고르기 마감', 'GKS undergraduate embassy track: final university choice due') },
      { id: 'gks-2027-u-grad-cert', kind: 'deadline', start: '2026-12-31', label: L('GKS 학부 대사관 전형 정식 졸업증명서 제출 마감', 'GKS undergraduate embassy track: official graduation certificate due') }
    ],
    forYou: null, action: { label: L('Study in Korea 열기', 'Open Study in Korea'), url: 'https://www.studyinkorea.go.kr/' }
  },
  {
    id: 'gks-2027-g', channel: 'scholarship', status: 'official',
    title: L('2027 GKS 대학원 장학생은 아직 공고 전이에요', '2027 GKS graduate scholarships have not been announced yet'),
    points: [
      L('2027 대학원 장학생 요강은 아직 Study in Korea에 올라오지 않았어요. 2026년에는 2월 2일에 요강이 올라왔어요.', 'The 2027 graduate guidelines are not on Study in Korea yet. In 2026 they were posted on Feb 2.'),
      L('2026년 몽골 대사관 전형은 2월 12~25일에 접수했고 일반과정 13명을 뽑았어요.', 'In 2026 the Mongolia embassy track took applications Feb 12–25 and selected 13 students for the general program.'),
      L('2026년 기준 지원 조건은 40세 미만, 학사 또는 석사 졸업, 직전 과정 평균 80% 이상이에요. 2027년 요강이 나오면 다시 확인하세요.', 'The 2026 requirements were: under 40, a bachelor’s or master’s degree, and an average of 80% or higher in your last program. Check again when the 2027 guidelines come out.')
    ],
    source: { title: L('Study in Korea 「정부초청 장학금」 안내', 'Study in Korea: Government scholarships'), url: 'https://www.studyinkorea.go.kr/ko/plan/scholarship.do' },
    checkedAt: '2026-12-25', postedAt: '2026-11-21', dates: [], forYou: null, action: null
  },
  {
    id: 'scam-studyinkorea-leak-2026', channel: 'scam', status: 'official',
    title: L('Study in Korea 회원이면 내 정보가 유출됐는지 확인하세요', 'If you have a Study in Korea account, check whether your data was leaked'),
    points: [
      L('국립국제교육원은 2026년 12월 18일에 Study in Korea(한국유학종합시스템)가 외부 공격(해킹)을 받아 일부 회원의 개인정보가 유출된 것을 확인했어요. 모든 회원이 해당되지는 않아요. 유출이 확인된 회원에게는 12월 21일에 가입할 때 적은 이메일로 알렸어요.', 'On December 18, 2026, NIIED confirmed that Study in Korea was hacked and the personal data of some members was leaked. Not every member is affected. On December 21, NIIED emailed the members whose data was leaked, at the address they signed up with.'),
      L('메일을 못 받았으면 해당되지 않을 가능성이 높지만, 스팸함에 들어갔을 수도 있어요. 아래 공식 조회 쪽에 Study in Korea에서 쓰는 이메일을 넣고 그 메일로 온 확인 번호를 적으면, 내 정보 가운데 무엇이 유출됐는지 볼 수 있어요. 조회 쪽 위의 Language에서 몽골어를 고르면 자동 번역으로 읽을 수 있어요.', 'If you got no email, you are probably not affected, but it may be in your spam folder. On the official check page below, enter the email you use for Study in Korea and the code sent to it to see which of your details were leaked. For a machine translation, pick Mongolian under Language.'),
      L('Study in Korea와 같은 비밀번호를 쓰는 다른 누리집이 있으면 그 비밀번호를 바꾸세요. 출입국외국인사무소, 대학, 은행, 자기 나라 대사관, 국립국제교육원이라고 속이는 전화도 조심하세요. 의심스러운 전화나 문자를 받으면 그 기관 공식 누리집에 적힌 연락처로 맞는지 물어보세요.', 'If you use your Study in Korea password on other websites, change it there. Beware of callers pretending to be an immigration office, a university, a bank, your embassy or NIIED. If you get a suspicious call or message, check it using the contact details on that organization’s official website.')
    ],
    note: L('유출이 확인된 회원은 Study in Korea 비밀번호가 초기화돼요. 임시 비밀번호와 바꾸는 방법은 국립국제교육원이 따로 메일로 보내 줘요. 궁금한 것은 국립국제교육원 한국유학지원팀에 물어보세요. 이메일 studyinkorea@korea.kr, 전화 +82-2-3668-1490이나 1491이에요.', 'If your data was leaked, NIIED will reset your Study in Korea password and send a temporary password with instructions in a separate email. For questions, contact the Study in Korea Team at NIIED: studyinkorea@korea.kr, +82-2-3668-1490 or 1491.'),
    source: { title: L('Study in Korea 「개인정보 유출 안내 및 사과문」(2026-12-22)', 'Study in Korea: Notice and Apology Regarding a Personal Information Breach (2026-12-22)'), url: 'https://www.studyinkorea.go.kr/ko/notice/newsRead.do?nttId=4550&bbsId=BBSMSTR_000000000431&boardSort=1' },
    checkedAt: '2026-12-25', postedAt: '2026-12-25', dates: [],
    forYou: null, action: { label: L('Study in Korea 유출 조회', 'Study in Korea data check'), url: 'https://www.studyinkorea.go.kr/leaks/check.do' }
  },
  // 2026-12-25 자료 회차: 비자포털 공지사항 2026-12-15, 2026-12-23 글과 하이코리아 공지사항 2026-12-15, 2026-12-23 글에서 직접 읽었다. 비자포털 글은 목록에서 눌러야 열린다.
  {
    id: 'scam-visa-portal-leak-2026', channel: 'scam', status: 'official',
    title: L('비자포털과 하이코리아에서 개인정보가 유출됐어요. 출입국기관인 척하는 연락을 조심하세요', 'Personal data was leaked from the Korea Visa Portal and HiKorea. Beware of calls and messages posing as immigration authorities'),
    points: [
      L('법무부는 2026년 12월 23일에, 누군가 비자포털(visa.go.kr)과 하이코리아에 무단으로 접근해 저장된 개인정보를 조회한 것을 확인했다고 알렸어요. 비자포털은 12월 14일, 하이코리아는 12월 14일과 19일이에요. 공지에는 몇 명이 해당하는지도, 내 정보가 유출됐는지 어떻게 알아보는지도 적혀 있지 않아요.',
        'On December 23, 2026, the Ministry of Justice said stored personal data had been viewed without permission on the Korea Visa Portal (visa.go.kr) on December 14, and on HiKorea on December 14 and 19. The notices do not say how many people are affected or how to check if you are one of them.'),
      L('비자포털에서는 이름, 생년월일, 여권번호, 여권 인적면(얼굴과 이름이 나온 면), 본국 신분증 번호, 주소, 전화번호, 이메일 같은 정보가 조회됐어요. 초청자와 비상연락인의 이름과 연락처도 들어 있어요. 하이코리아에서는 여권번호, 국적, 생년월일, 체류자격, 체류기간 만료일이 조회됐어요.',
        'Viewed on the Visa Portal: name, date of birth, passport number, passport ID page, national ID number, address, phone, email and more, plus names and contact details of inviters and emergency contacts. On HiKorea: passport number, nationality, date of birth, stay status and stay expiry date.'),
      L('의심스러운 문자나 이메일에 든 링크와 첨부파일은 열지 마세요. 출입국기관이라며 개인정보, 금융정보, 비밀번호나 돈을 달라고 하면 응하지 마세요. 정말 그 기관인지는 공식 누리집에 적힌 연락처로 확인하세요.',
        'Do not open links or attachments in suspicious messages or emails. If someone claiming to be immigration asks for personal or financial details, a password or money, do not give it. Check whether it is really that office using the contact details on its official website.')
    ],
    note: L('내 정보가 해킹됐거나 유출됐다는 연락이 와도 링크부터 누르지 말고, 외국인종합안내센터 1345(해외에서는 +82-2-1345)에 맞는지 물어보세요. 몽골어 상담은 한국 시간으로 평일 오전 9시부터 오후 6시까지이고, 공휴일은 쉬어요. 개인정보 침해 신고와 상담은 한국에서 국번 없이 118이에요. 비자포털의 공지는 아래 단추를 누르면 나오는 목록에 있어요.',
      'If someone contacts you to say the Visa Portal or HiKorea was hacked, or that your data was leaked, do not tap any link first. Call the Immigration Contact Center at 1345 (from abroad, +82-2-1345) and ask whether it is genuine. Mongolian support is available on weekdays from 9:00 to 18:00 Korea time, except public holidays. In Korea, call 118 to report a personal data violation or get advice. The Visa Portal’s notices are in the list that opens with the button below.'),
    source: { title: L('하이코리아 「개인정보 유출등 추가 안내」(2026-12-23)', 'HiKorea: Further notice on the personal data leak (2026-12-23)'), url: 'https://www.hikorea.go.kr/board/BoardNtcDetailR.pt?BBS_SEQ=1&BBS_GB_CD=BS10&NTCCTT_SEQ=2047&page=1' },
    checkedAt: '2026-12-25', postedAt: '2026-12-25', dates: [],
    forYou: null, action: { label: L('비자포털 공지사항', 'Korea Visa Portal notices'), url: 'https://www.visa.go.kr/openPage.do?MENU_ID=10501' }
  },
  {
    id: 'scam-visa-guarantee', channel: 'scam', status: 'official',
    title: L('「비자를 받아 준다」는 말은 믿지 마세요', 'Do not trust anyone who promises you a visa'),
    points: [
      L('비자는 대사관이 심사해서 내줘요. KVAC는 어떤 개인이나 제3자도 비자 발급을 보장할 수 없다고 공지했어요(2026-01-23).', 'Visas are reviewed and issued by the embassy. KVAC has announced that no individual or third party can guarantee a visa (2026-01-23).'),
      L('KVAC 예약은 무료예요. 이메일과 전화로 받고, 2027년 1월 4일부터는 온라인 예약도 열려요. 비자 수수료와 서비스 수수료는 신청할 때 KVAC에서 내요.', 'KVAC appointments are free. They are taken by email and phone, and online booking opens on January 4, 2027. Visa and service fees are paid at KVAC when you apply.'),
      L('대사관은 정해진 수수료보다 많은 돈을 요구하면 사기라고 경고했어요(2026-02-06 취업비자 안내). 의심스러우면 대사관이나 KVAC에 알리세요.', 'The embassy has warned that asking for more than the set fee is a scam (2026-02-06, work visa notice). If something seems wrong, tell the embassy or KVAC.')
    ],
    source: { title: L('KVAC 몽골 「Important Notices」', 'KVAC Mongolia: Important Notices'), url: 'https://www.visaforkorea.mn/important-notices' },
    checkedAt: '2026-12-25', postedAt: '2026-11-21', dates: [],
    forYou: null, action: { label: L('KVAC 공식 누리집', 'KVAC official site'), url: 'https://www.visaforkorea.mn/' }
  },
  {
    id: 'scam-check-university', channel: 'scam', status: 'official',
    title: L('지원하기 전에 인증 대학인지 확인하세요', 'Check that the university is certified before you apply'),
    points: [
      L('교육부와 법무부가 교육국제화역량을 인증한 대학은 학위과정 181곳, 어학연수과정 123곳이에요. 인증 기간은 2026년 3월부터 2030년 2월까지지만, 해마다 점검해 기준에 못 미치면 인증이 취소되니 지원할 때 명단을 다시 확인하세요.', 'The Ministry of Education and the Ministry of Justice have certified 181 universities for degree programs and 123 for language programs, from Mar 2026 to Feb 2030. Certification is checked every year and can be withdrawn, so check the list again when you apply.'),
      L('2026년 2학기부터 1년 동안 비자 발급이 제한되는 대학이 학위과정 16곳, 어학연수과정 4곳 있어요. 같은 대학도 과정마다 따로 정해지니 내가 갈 과정으로 확인하세요.', 'For one year from the second semester of 2026, visas are restricted at 16 universities for degree programs and 4 for language programs. Degree and language tracks are judged separately, so check the track you plan to join.'),
      L('KVAC도 학생비자를 신청하기 전에 Study in Korea의 인증 대학 명단에서 학교를 확인하라고 안내해요.', 'KVAC also tells students to check the school against the certified list on Study in Korea before applying for a student visa.')
    ],
    source: { title: L('법무부 · 교육부 「2025년 교육국제화역량 인증 결과」 보도자료(2026-02-12)', 'Ministries of Justice and Education: 2025 certification results (2026-02-12)'), url: 'https://www.moj.go.kr/bbs/moj/182/603491/artclView.do' },
    checkedAt: '2026-12-25', postedAt: '2026-11-21', dates: [],
    forYou: null, action: { label: L('Study in Korea 인증 대학 명단', 'Study in Korea certified list'), url: 'https://www.studyinkorea.go.kr/ko/plan/certifiedUniversity.do' }
  },
  {
    id: 'scam-agency-registration', channel: 'scam', status: 'announced',
    title: L('해외 유학원 등록제는 아직 계획이에요', 'Registration of overseas study agencies is still only a plan'),
    points: [
      L('법무부는 2026-10-07에 재외공관과 함께 요건을 갖춘 현지 유학원을 골라 공개하고 관리하는 「해외 유학원 등록제」 계획을 발표했어요.', 'On 2026-10-07 the Ministry of Justice announced a plan to select, publish and manage qualified local study agencies together with embassies.'),
      L('추진 일정은 「2027년 하반기까지」로 적혀 있고 시행일은 정해지지 않았어요. 시범 운영할 공관도 공개되지 않았어요.', 'The plan says “by the second half of 2027”; no start date has been set, and the pilot embassies have not been named.'),
      L('법무부는 도입 이유로 유학원의 과도한 수수료, 부정확한 정보, 허위 서류 작성을 들었어요. 시행 전인 지금은 대학 요강과 KVAC 안내를 직접 확인하세요.', 'The ministry cited excessive agency fees, inaccurate information and false documents. Until it starts, check university guides and KVAC notices yourself.')
    ],
    source: { title: L('법무부 2026-10-07 보도자료', 'Ministry of Justice press release, 2026-10-07'), url: 'https://www.moj.go.kr/bbs/moj/182/611170/artclView.do' },
    checkedAt: '2026-12-25', postedAt: '2026-11-21', dates: [], forYou: null, action: null
  },
  // 취업 채널 첫 글(2026-11-27, 자료갱신 설계): 하이코리아 체류민원 자격별 안내 매뉴얼(2026-11-16 판, 2026-12-25에 2026-12-04 판과 다시 대조) · Study in Korea 시간제 취업 안내에서 직접 읽었다.
  // 개별 채용 공고는 싣지 않는다(결정 11-10 BM v1.16 ⑤).
  {
    id: 'jobs-parttime-d2-d4', channel: 'jobs', status: 'official',
    title: L('아르바이트는 허가부터: 유학생 · 어학연수생이 한 주에 일할 수 있는 시간', 'Part-time work starts with a permit: weekly hours for students and language trainees'),
    points: [
      L('유학(D-2) · 어학연수(D-4) 학생은 아르바이트를 시작하기 전에 시간제 취업 허가를 받아야 해요. 근로계약서와 대학 유학생 담당자의 확인서를 갖춰 온라인이나 방문으로 신청해요. 허가 없이 일하면 법에 따라 처벌받아요. 건설업에서 허가 없이 일하다 걸리면 처음이라도 한국을 떠나야 해요.',
        'D-2 and D-4 students need a part-time work permit before starting a job. Apply online or in person with a work contract and a form from your school’s international office. Working without a permit is punished. If caught in construction work without one, you must leave Korea, even the first time.'),
      L('학위과정 학생은 한국어 기준을 채우면 학기 중 주중에 전문학사 · 학사 25시간, 석 · 박사 30시간까지 일할 수 있어요. 이때 주말 · 방학에는 시간 제한이 없어요. 기준을 못 채우면 10시간(석 · 박사 15시간)이에요. 기준은 전문학사 · 학사 1~2학년 TOPIK 3급, 학사 3~4학년 · 석 · 박사 TOPIK 4급 등이에요.',
        'Degree students meeting the Korean requirement may work 25 hours a week on weekdays in term (graduate: 30), unlimited on weekends and vacations. Otherwise 10 hours (graduate: 15). Requirement: TOPIK 3 for associate and bachelor’s years 1–2, TOPIK 4 for years 3–4 and graduate, or equivalent.'),
      L('어학연수생은 자격을 받은 날(비자로 들어왔으면 입국일)부터 6개월이 지나야 신청할 수 있어요. TOPIK 2급 등 기준을 채우면 주 20시간, 못 채우면 10시간이에요. 일을 구하기 전에 학교 유학생 담당자와 하이코리아(1345)에 본인 조건을 확인하세요.',
        'Language trainees can apply 6 months after getting their status (or after entry, if they came on a visa). With TOPIK 2 or equivalent they can work 20 hours a week; otherwise 10. Before looking for work, check your case with your school’s international office and HiKorea (1345).')
    ],
    note: L('하이코리아 체류 매뉴얼(2026-12-04 판)에는 더 자세한 기준이 있어요. 허가 없이 일하다 두 번째로 걸리면 강제퇴거돼요. 건설업 · 배달업 · 유흥업에서 걸리면 횟수와 상관없이 원칙적으로 강제퇴거나 출국명령을 받아요. 배달 라이더 · 택배 기사 · 대리기사 일은 허가되지 않고, 제조업은 한국어 4급 이상일 때만 돼요. 일하는 곳이 바뀌면 미리 새로 허가를 받아야 해요. 한국어 기준을 채운 인증대학 재학생과 성적 · 한국어 우수자는 주중 5시간을 더 받아요. 법무부가 2026-10-07에 발표한 허가 기준 변경 계획은 이 매뉴얼에 아직 들어 있지 않아요.',
      'The HiKorea stay manual (Dec 4, 2026) has more detail. A second catch for working without a permit means deportation. A catch in construction, delivery or adult entertainment means deportation or an order to leave in principle, even the first time. Delivery rider, courier and designated driver jobs are not allowed; factory work needs Korean level 4. If you change workplaces, get a new permit first. Certified-university students and top performers who meet the Korean requirement get 5 more weekday hours. The Ministry of Justice’s plan announced on 2026-10-07 is not in the manual yet.'),
    source: { title: L('Study in Korea 「거주 자격 및 체류 기간」 시간제 취업 안내', 'Study in Korea: Residence status and period of stay (part-time work)'), url: 'https://www.studyinkorea.go.kr/ko/life/residenceAndStayInfo.do' },
    checkedAt: '2026-12-25', postedAt: '2026-11-27', dates: [],
    // 설명 칸은 하이코리아 매뉴얼에서 왔다. 단추로 그 공지에 가게 한다(2026-11-29 최종 검수 F4).
    forYou: null, action: { label: L('하이코리아 체류 매뉴얼 공지(2026-12-04 판)', 'HiKorea stay manual notice (Dec 4, 2026 edition)'), url: 'https://www.hikorea.go.kr/board/BoardNtcDetailR.pt?BBS_SEQ=1&BBS_GB_CD=BS10&NTCCTT_SEQ=1062&page=1' }
  },
  {
    id: 'jobs-jobseeker-d10', channel: 'jobs', status: 'official',
    title: L('졸업 뒤 한국에서 일자리를 찾을 때: 구직(D-10) 자격', 'Looking for work in Korea after graduation: job-seeker status (D-10)'),
    points: [
      L('한국 대학에서 유학(D-2)으로 전문학사 이상 학위를 받으면 구직(D-10-1) 자격으로 바꿔 일자리를 찾을 수 있어요. 졸업 뒤 처음 바꿀 때는 점수제 심사 없이 1년을 받을 수 있어요. 졸업 뒤 출국했어도 졸업일로부터 1년 안에 구직 비자를 받으면 같은 특례를 받아요.',
        'With an associate degree or higher earned on D-2 at a Korean university, you can switch to job-seeker status (D-10-1). Your first switch after graduation can give 1 year with no points test. If you left Korea, the same rule applies when you get a job-seeker visa within 1 year of graduating.'),
      L('1년 뒤 연장할 때는 점수제를 적용해요. 졸업 3년 안이고 유효한 TOPIK 4급 이상(또는 사회통합프로그램 4단계 중간평가 합격)이 있으면 점수제 없이 연장할 수 있어요. 이때 구직 자격으로 머무는 기간은 모두 합해 최대 3년이고, 한 번에 1년씩 받아요.',
        'Extensions after the first year use the points test. If you are within 3 years of graduating and hold a valid TOPIK level 4 or higher (or passed the KIIP level 4 midterm test), you can extend without it. You can then stay on job-seeker status for up to 3 years in total, 1 year at a time.'),
      L('구직 자격으로는 구직활동과 「정식 취업 전에 연수비를 받고 행하는 단기 인턴과정」을 할 수 있어요. 인턴은 교수(E-1)~특정활동(E-7)에 해당하는 분야여야 하고, 시작한 날부터 15일 안에 출입국 · 외국인관서에 신고해요. 같은 회사에서 하는 인턴은 모두 합해 1년까지예요.',
        'On job-seeker status you may look for work and do “a short internship, paid a training allowance, before formal employment”. Internships must be in E-1 to E-7 fields, and you report one to immigration within 15 days of starting. Internships at one company are capped at 1 year in total.')
    ],
    note: L('졸업 3년 안이고 TOPIK 4급 이상이나 사회통합프로그램 4단계 이상을 이수했으며 전문 취업 자격(E-1~E-7)으로 머문 적이 없다면 시간제 취업 허가를 받아 아르바이트를 할 수 있어요. 주중 25시간(사회통합프로그램 5단계 이상은 30시간)까지 일할 수 있고, 주말 · 공휴일에는 시간 제한이 없어요. 제조업은 사회통합프로그램 4단계 이상만 돼요. 허가 수수료는 12만 원이에요. 허가 전에 일하면 구직자와 고용주 모두 처벌될 수 있어요. 점수제로 연장하면 점수에 따라 상한이 1년 또는 3년이에요. Study in Korea 안내에는 옛 기준(한 번에 6개월씩 최대 2년, 한 회사 인턴 6개월)이 남아 있어요. 본인 상황은 하이코리아(1345)나 출입국 · 외국인청에 확인하세요.',
      'Within 3 years of graduating, with TOPIK 4 or KIIP level 4 and no past stay on E-1 to E-7 work status, you can get a part-time work permit. You may work up to 25 weekday hours (30 with KIIP level 5), with no limit on weekends and public holidays. Factory work needs KIIP level 4. The permit fee is ₩120,000. Working before the permit can get you and the employer punished. Under the points test, the cap is 1 or 3 years by score. Study in Korea still lists old limits (6 months at a time, 2 years max, 6-month internships per company). Check your case with HiKorea (1345) or your immigration office.'),
    source: { title: L('하이코리아 「체류자격별 통합 안내 매뉴얼」(2026-12-04 체류민원 매뉴얼)', 'HiKorea: Stay manual by status (Dec 4, 2026 edition)'), url: 'https://www.hikorea.go.kr/board/BoardNtcDetailR.pt?BBS_SEQ=1&BBS_GB_CD=BS10&NTCCTT_SEQ=1062&page=1' },
    checkedAt: '2026-12-25', postedAt: '2026-11-27', dates: [],
    forYou: null, action: { label: L('하이코리아 전자민원 안내', 'HiKorea e-applications'), url: 'https://www.hikorea.go.kr/cvlappl/CvlapplInfoPageR.pt' }
  },
  // 2026-11-30 법무부 보도자료와 그 첨부(hwpx)에서 직접 읽었다. 적발 수와 플랫폼 요청 사항은 첨부에만 있다.
  {
    id: 'jobs-delivery-crackdown', channel: 'jobs', status: 'official',
    title: L('외국인 불법 배달 단속과 계정 · 계좌 빌려주기 수사가 늘어요', 'More checks on illegal delivery work by foreigners and on lending accounts'),
    points: [
      L('법무부는 2026년 11월 27일 배달 플랫폼 업체 여섯 곳과 간담회를 열고, 경찰청 등과 함께 외국인 불법 배달을 합동 단속하겠다고 밝혔어요(2026-11-30 보도자료). 2026년 1~10월에 취업 자격 없이 배달 일을 하다 적발된 외국인은 1,347명으로, 2025년 한 해 67명의 약 20배예요.',
        'On Nov 27, 2026 the Ministry of Justice met six delivery platforms and announced joint checks on illegal delivery work by foreigners with police and others (press release, Nov 30). In Jan–Oct 2026, 1,347 foreigners were caught delivering without work status, about 20 times the 67 in all of 2025.'),
      L('불법 배달에 쓰이는 배달 계정이나 배달 대금을 받는 계좌를 빌려주는 일과, 이를 조직적으로 알선하는 일은 경찰과 함께 수사해요. 배달 계정이나 통장을 빌려 달라는 부탁은 거절하세요.',
        'Lending a delivery account, or the bank account that receives delivery pay, for illegal delivery work, and organizing such lending, will be investigated together with the police. Say no if someone asks to borrow your delivery account or bank account.'),
      L('법무부는 2026년 12월 17일, 12월 21일부터 2027년 2월 26일까지 경찰청, 국토교통부 등과 함께 외국인 불법 배달을 집중 합동 단속한다고 밝혔어요. 배달 일을 하다 적발된 유학생은 적발 횟수와 관계없이 원칙적으로 강제퇴거 등 출국 조치를 받아요.',
        'On Dec 17, 2026 the Ministry of Justice announced joint checks on illegal delivery work by foreigners with the police and other agencies, from Dec 21, 2026 to Feb 26, 2027. Students caught doing delivery work will in principle be made to leave Korea, even if it is the first time.')
    ],
    note: L('유학생과 어학연수생은 시간제 취업 허가를 받아도 배달 라이더 일은 할 수 없어요(하이코리아 체류 매뉴얼 2026-12-04 판). 집중 단속 기간과 처분은 법무부 2026-12-17 보도자료 「외국인 불법 배달라이더 관계기관 집중 단속·점검 실시」에 있어요. 할 수 있는 아르바이트와 허가 받는 법은 이 주제의 「아르바이트는 허가부터」 글에 있어요.', 'Students and language trainees may not work as delivery riders even with a part-time work permit (HiKorea stay manual, Dec 4, 2026 edition). The crackdown dates and penalties are in the Ministry of Justice press release of Dec 17, 2026 on joint checks against illegal delivery riders. For the part-time work they may do and how to get a permit, see “Part-time work starts with a permit” in this topic.'),
    source: { title: L('법무부 2026-11-30 보도자료 「외국인 불법 배달라이더 근절을 위해 배달 플랫폼 업체와 간담회 개최」', 'Ministry of Justice press release, 2026-11-30: meeting with delivery platforms to stop illegal delivery work by foreigners'), url: 'https://www.moj.go.kr/bbs/moj/182/612783/artclView.do' },
    checkedAt: '2026-12-25', postedAt: '2026-11-30', dates: [], forYou: null, action: null
  }
].map((p) => freezePost(p)));


const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 「12월 3일」 · 「Dec 3」. baseYear와 해가 다르면 해를 붙인다. */
export function monthDay(d, en, baseYear) {
  const [y, m, day] = d.split('-').map(Number), yr = baseYear !== undefined && y !== baseYear;
  return en ? `${MON[m - 1]} ${day}${yr ? `, ${y}` : ''}` : `${yr ? `${y}년 ` : ''}${m}월 ${day}일`;
}

/** 대학 소식과 내 길이 함께 쓰는 요강 일정. 차수 시작일로 원서와 서류 기한을 연결한다. */
export function programDates(program) {
  const rounds = program.applyRounds;
  if (program.example || !Array.isArray(rounds) || !rounds.length) return [];
  const who = L(`${program.name.ko}${program.level !== 'language' ? ' 학부' : ''}`, `${program.name.en}${program.level !== 'language' ? ' undergraduate' : ''}`);
  const dates = rounds.map(([start, end], i) => ({
    id: `univ-${program.id}-${start}`, kind: 'apply', start, end,
    label: rounds.length > 1 ? L(`${i + 1}차 원서 접수`, `Round ${i + 1} applications`) : L('원서 접수', 'Applications'), who
  }));
  for (const deadline of deadlineDates(program.id)) dates.push({ ...deadline, who });
  return dates.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

/** 「대학 소식」 글: 접수 차수가 있는 실제 과정마다 한 편. */
export function univPosts(programs) {
  const posts = [];
  programs.forEach((p) => {
    const dates = programDates(p);
    if (!dates.length) return;
    const rounds = p.applyRounds, many = rounds.length > 1, base = Number(rounds[0][0].slice(0, 4));
    const span = (r, en) => `${monthDay(r[0], en, base)} – ${monthDay(r[1], en, base)}`;
    // 차수가 지나도 맞는 말(「접수 기간」)로 쓰고, 첫 해를 밝힌다(이듬해에 열어도 해가 헷갈리지 않게).
    const roundsText = L(
      `접수 기간(${base}년): ${rounds.map((r, i) => `${many ? `${i + 1}차 ` : ''}${span(r, false)}`).join(', ')}.`,
      `Application periods (${base}): ${rounds.map((r, i) => `${many ? `round ${i + 1} ` : ''}${span(r, true)}`).join(', ')}.`);
    const korean = p.requires.topik ? L(`TOPIK ${p.requires.topik}급 이상이 필요해요. 다른 길도 있는지 요강에서 확인하세요.`, `TOPIK level ${p.requires.topik} or higher is required. Check the guide for other ways to qualify.`)
      : L('한국어 성적이 없어도 지원할 수 있어요.', 'You can apply without a Korean test score.');
    const ug = p.level !== 'language';
    posts.push(freezePost({
      id: 'univ-' + p.id, channel: 'univ', status: 'official',
      title: L(`${p.name.ko}${ug ? ' 학부' : ''}${p.term ? ` ${p.term.ko}` : ''} 원서 접수`, `${p.name.en}${ug ? ' undergraduate' : ''}${p.term ? `, ${p.term.en}` : ''}: applications`),
      points: [roundsText, korean, L('대학이 공개한 모집 요강에서 옮겼어요. SYNK와 협약한 대학은 아니에요.', 'Taken from the university’s published admissions guide. Not a SYNK partner university.')],
      // 새 글 판단은 요강을 실은 날로 한다. 확인일(checkedAt)은 하루 두 번 오르므로 쓰지 않는다(자료갱신 설계 검토 D3).
      source: p.source, checkedAt: p.checkedAt, postedAt: p.postedAt,
      dates,
      // 과정 자료에는 요강 주소만 있고 접수처 주소가 없다(원광대 학부는 방문 · 우편 접수). 접수처 단추를 걸지 않는다.
      forYou: 'program', programId: p.id, action: null
    }));
  });
  return posts;
}

/** 화면에 쓰는 글 전부: 손으로 적은 글 + 대학 소식. */
export function allPosts(programs, posts = POSTS) {
  return [...posts, ...univPosts(programs)];
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z'));
const isText = (v, max = 200) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const isPair = (v, max) => isObj(v) && isText(v.ko, max) && isText(v.en, max);
const isHttps = (v) => { try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; } };
const ID_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;
const fail = (m) => { throw new TypeError('Invalid channel data: ' + m); };

/** 자료의 약속을 검사한다. 어기면 던진다. programIds는 실제로 있는 과정 id들이다. */
export function validateChannelData(channels, posts, programIds = []) {
  if (!Array.isArray(channels) || !Array.isArray(posts)) fail('lists');
  const chIds = new Set();
  for (const c of channels) {
    if (!isObj(c) || !ID_RE.test(c.id) || chIds.has(c.id) || !CHANNEL_TONES.includes(c.tone) || !isPair(c.name) || !isPair(c.sub)) fail('channel ' + (c && c.id));
    chIds.add(c.id);
  }
  const postIds = new Set(), dateIds = new Set();
  for (const p of posts) {
    if (!isObj(p) || !ID_RE.test(p.id) || postIds.has(p.id)) fail('post id ' + (p && p.id));
    postIds.add(p.id);
    if (!chIds.has(p.channel) || !POST_STATUS.includes(p.status) || !isPair(p.title)) fail('post text ' + p.id);
    if (!Array.isArray(p.points) || p.points.length !== 3 || !p.points.every((x) => isPair(x, 300))) fail('post points ' + p.id);
    if (!(p.note === undefined || isPair(p.note, 600))) fail('post note ' + p.id);
    if (!isObj(p.source) || !isPair(p.source.title) || !isHttps(p.source.url) || !isDate(p.checkedAt) || !isDate(p.postedAt)) fail('post source ' + p.id);
    if (!(p.forYou === null || FOR_YOU.includes(p.forYou))) fail('post forYou ' + p.id);
    if ((p.forYou === 'program') !== (p.programId !== undefined) || (p.programId !== undefined && !programIds.includes(p.programId))) fail('post program ' + p.id);
    if (!(p.action === null || (isObj(p.action) && isPair(p.action.label) && isHttps(p.action.url)))) fail('post action ' + p.id);
    if (!Array.isArray(p.dates)) fail('post dates ' + p.id);
    for (const d of p.dates) {
      if (!isObj(d) || !ID_RE.test(d.id) || dateIds.has(d.id) || !DATE_KINDS.includes(d.kind) || !isDate(d.start) || !isPair(d.label)) fail('date ' + p.id);
      dateIds.add(d.id);
      if (d.kind === 'apply' ? !(isDate(d.end) && d.end >= d.start) : d.end !== undefined) fail('date span ' + d.id);
      if (!(d.url === undefined || isHttps(d.url)) || !(d.cancelled === undefined || d.cancelled === true) || !(d.who === undefined || isPair(d.who)) || !(d.docsDue === undefined || (d.docsDue === true && d.kind === 'deadline'))) fail('date extra ' + d.id);
    }
    // 규칙마다 필요한 자료: 시험 글은 성적 발표 날, 장학금 성적 글은 기준.
    if (p.forYou === 'topikExam' && !p.dates.some((d) => d.kind === 'result')) fail('topikExam needs a result date ' + p.id);
    if (p.forYou === 'gksGrade' ? !(isObj(p.criteria) && Number.isInteger(p.criteria.gradePct) && p.criteria.gradePct > 0 && p.criteria.gradePct <= 100 && (p.criteria.other === undefined || isPair(p.criteria.other, 300)) && (p.criteria.of === undefined || isPair(p.criteria.of))) : p.criteria !== undefined) fail('post criteria ' + p.id);
  }
  return true;
}

/** 넣은 날의 「그날」: 접수 기간은 끝 날, 나머지는 그날. */
export const dueDay = (d) => (d.kind === 'apply' ? d.end : d.start);
export const endDay = (d) => (d.kind === 'apply' ? d.end : d.start);

/**
 * 날의 지금 상태(한국 날짜로 센다).
 * apply: before(시작 전, days = 시작까지) · open(접수 중, days = 끝까지) · past.
 * 그 밖: soon(days = 그날까지, 오늘이면 0) · past. 취소된 날은 cancelled.
 */
export function dateStatus(d, now = new Date()) {
  if (d.cancelled) return { state: 'cancelled', days: null };
  if (d.kind === 'apply') {
    const toStart = daysUntil(d.start, now);
    if (toStart !== null && toStart > 0) return { state: 'before', days: toStart };
    const toEnd = daysUntil(d.end, now);
    return toEnd === null ? { state: 'past', days: null } : { state: 'open', days: toEnd };
  }
  const days = daysUntil(d.start, now);
  return days === null ? { state: 'past', days: null } : { state: 'soon', days };
}

export function findDate(posts, id) {
  for (const post of posts) for (const date of post.dates) if (date.id === id) return { post, date };
  return null;
}

/**
 * 오늘 화면의 「다가오는 날」. saved는 [{ id, start, end }](넣을 때 본 날)이다.
 * changed는 넣을 때 본 날이 지금 자료와 다를 때 그 옛 날({ start, end }). missing은 자료에서 못 찾은 넣은 날 수.
 */
export function upcomingDates(posts, saved, now = new Date()) {
  const rows = [];
  let missing = 0;
  for (const s of saved) {
    const hit = findDate(posts, s.id);
    if (!hit) { missing++; continue; }
    const d = hit.date, end = endDay(d);
    const changed = s.start !== d.start || s.end !== end ? { start: s.start, end: s.end } : null;
    // 차례는 화면의 날짜 칸과 같은 날로 센다: 시작 전인 접수는 시작 날.
    const status = dateStatus(d, now);
    rows.push({ ...hit, due: status.state === 'before' ? d.start : dueDay(d), status, changed });
  }
  const byDue = (a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0);
  const gone = (r) => r.status.state === 'past' || r.status.state === 'cancelled';
  return { upcoming: rows.filter((r) => !gone(r)).sort(byDue), past: rows.filter(gone).sort(byDue).reverse(), missing };
}

/** 그날부터 오늘(한국 날짜)까지 지난 날 수. */
function daysSince(dateText, now) {
  const t = now instanceof Date ? now.getTime() : new Date(now).getTime();
  return Math.floor((t + 9 * 3600000) / 86400000) - Date.parse(dateText + 'T00:00:00Z') / 86400000;
}

/** 확인한 지 90일을 넘긴 글(공식 안내에서 다시 확인하라고 알린다). 확인한 날부터 90일째까지는 아니다. */
export function isStalePost(post, now = new Date(), days = STALE_DAYS) {
  return daysSince(post.checkedAt, now) > days;
}

/** 올린 지 NEW_DAYS일 안인 글(저장 없이 세는 「새 글」). */
export function isNewPost(post, now = new Date(), days = NEW_DAYS) {
  return daysSince(post.postedAt, now) < days;
}

/** 글에서 가장 가까운(지나지 않은 · 취소되지 않은) 날. 없으면 null. skipDocs면 서류 기한(원서를 낸 사람만의 날)은 세지 않는다. */
export function nextDate(post, now = new Date(), { skipDocs = false } = {}) {
  let best = null;
  for (const d of post.dates) {
    if (skipDocs && d.docsDue) continue;
    const st = dateStatus(d, now);
    if (st.state === 'past' || st.state === 'cancelled') continue;
    const due = st.state === 'before' ? d.start : dueDay(d);
    if (!best || due < best.due) best = { date: d, status: st, due };
  }
  return best;
}

const newest = (a, b) => (a.postedAt < b.postedAt ? 1 : a.postedAt > b.postedAt ? -1 : 0);

/** 채널 화면 맨 위 글: 가장 가까운 날이 있는 글, 없으면 새로 올린 글. */
export function featuredPost(posts, now = new Date()) {
  let best = null;
  for (const p of posts) {
    // 원서가 끝난 차수의 서류 기한이 맨 위 글이 되어 「아직 지원할 수 있다」로 읽히지 않게 서류 기한은 세지 않는다.
    const n = nextDate(p, now, { skipDocs: true });
    if (n && (!best || n.due < best.due)) best = { post: p, due: n.due };
  }
  return best ? best.post : [...posts].sort(newest)[0] || null;
}

/** 새 소식: 보이기로 둔 채널의 글을 새로 올린 순으로. */
export function latestPosts(posts, channelsOff = [], n = 2) {
  return posts.filter((p) => !channelsOff.includes(p.channel)).sort(newest).slice(0, n);
}

export function postById(posts, id) {
  return posts.find((p) => p.id === id) || null;
}
