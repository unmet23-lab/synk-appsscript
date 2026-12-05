// 캠퍼스 카페 7일 내용. 글과 규칙만 있고 실행 중에 글을 만들지 않는다(G5).
// 한국어 줄은 { ko, en }(ko가 배울 말, en이 뜻), 화면 글은 { en, ko }(화면 언어대로 하나를 보인다).
// 정본: ../설계.md 3-2 표, 4절 대화 규칙, 5절 돈, 13절 검토 반영
import { L, T, C } from './content/cafe-common.mjs';
import { CONVS_A } from './content/cafe-convs-a.mjs';
import { CONVS_B } from './content/cafe-convs-b.mjs';
import { RETURNS } from './content/cafe-returns.mjs';
import { DAYS } from './content/cafe-days.mjs';
import { attachMn } from './content/cafe-mn.mjs';

export const CONTENT_VERSION = '2026-12-04.2';

const fig = (hair, prop, build = 1, height = 1) => ({ hair, prop, build, height });

export const CONTENT = {
  version: CONTENT_VERSION,

  chip: {
    label: T('From the drama', '드라마에서 온 말'),
    ko: '높임말',
    desc: T('At the counter, who you talk to and where you are decide how polite you sound.', '카운터에서는 누구에게, 어디에서 말하는지에 따라 말의 높이가 달라져요.'),
  },
  coachIntro: T('I’m the coach. I help with words from outside the story.', '이야기 밖에서 말을 도와주는 코치예요.'),
  defaultReask: L('네? 다시 한번 말해 주세요.', 'Sorry? Say that once more, please.'),
  idleLine: L('천천히 하세요.', 'Take your time.'),
  idleLineAfter: L('천천히 해.', 'Take your time.'),
  writingMiss: T('Not quite. Try another piece.', '조금 달라요. 다른 조각을 골라 보세요.'),
  orderMiss: T('The pieces are right. Try a different order.', '조각은 맞아요. 차례를 바꿔 보세요.'),

  menu: {
    americano: { ...L('아메리카노', 'Americano'), price: 2500 },
    latte: { ...L('카페라테', 'Cafe latte'), price: 3000 },
    yuja: { ...L('유자차', 'Yuja tea'), price: 3000 },
    icetea: { ...L('아이스티', 'Iced tea'), price: 3000 },
    milktea: { ...L('밀크티', 'Milk tea'), price: 3500 },
    ginger: { ...L('생강차', 'Ginger tea'), price: 3000 },
    strawberry: { ...L('딸기라테', 'Strawberry latte'), price: 3500 },
    choco: { ...L('핫초코', 'Hot chocolate'), price: 3500 },
    lemonade: { ...L('레몬에이드', 'Lemonade'), price: 3500 },
  },
  promos: {
    quiet: L('조용히 공부할 자리 있어요', 'Quiet seats for studying'),
    warm: L('비 오는 날엔 따뜻한 차', 'Warm tea for a rainy day'),
    group: L('단체 모임 환영해요', 'Groups welcome'),
    grouporder: L('단체 주문 받아요', 'We take group orders'),
    indoor: L('실내 자리 넉넉해요', 'Plenty of seats inside'),
    takeout: L('가지고 가기 좋아요', 'Easy to take with you'),
    cold: L('시원한 음료 있어요', 'Cold drinks here'),
  },
  seats: {
    study: L('공부석', 'Study seats'),
    group: L('모임석', 'Group seats'),
  },
  modes: {
    speak: T('Speak aloud', '소리 내어 말하기'),
    tap: T('Tap to build', '눌러서 만들기'),
  },
  crowd: [null, T('Calm', '여유 있어요'), T('Busy', '손님이 꽤 있어요'), T('Packed', '자리가 거의 찼어요')],
  families: {
    confirm: L('조건 확인', 'Checking the order'),
    honorverb: L('높임 낱말', 'Honorific words'),
    serve: L('사물은 안 높임', 'Raise people, not things'),
    request: L('부탁하기', 'Asking a favor'),
    apology: L('사과하고 안내하기', 'Apologizing and explaining'),
    level: L('말의 높이', 'Speech level'),
    casual: L('문 닫은 뒤 반말', 'Casual after closing'),
    notice: L('안내하는 글', 'Writing a notice'),
  },

  // 얼굴 없는 역광 실루엣. 머리 모양과 소품만으로 알아본다(설계 8-5). 안경처럼 고리 꼴인 소품은 쓰지 않는다.
  people: {
    minjae: { ko: '민재 씨', en: 'Minjae', tag: 'MINJAE', arrive: L('민재 씨 차례예요', 'Minjae is at the counter'), about: T('Senior, studying for a mock exam', '4학년, 모의고사 준비 중'), figure: fig('short', 'backpack', 1.02, 1.02) },
    moon: { ko: '문 교수님', en: 'Prof. Moon', tag: 'PROF. MOON', drama: true, arrive: L('문 교수님 차례예요', 'Professor Moon is at the counter'), about: T('Your professor', '수업 교수님'), figure: fig('neat', 'cardigan', 1.05, 1.0) },
    erden: { ko: '에르덴 씨', en: 'Erden', tag: 'ERDEN', arrive: L('에르덴 씨 차례예요', 'Erden is at the counter'), about: T('First-year from Mongolia', '몽골에서 온 1학년'), figure: fig('beanie', 'scarf', 1.04, 1.03) },
    park: { ko: '박 주무관님', en: 'Park', tag: 'PARK', arrive: L('박 주무관님 차례예요', 'Park from Student Support is at the counter'), about: T('Student Support office', '학생지원팀'), figure: fig('neat', 'lanyard', 1.0, 0.98) },
    sua: { ko: '수아 씨', en: 'Sua', tag: 'SUA', arrive: L('수아 씨 차례예요', 'Sua is at the counter'), about: T('Second-year, dance club', '댄스 동아리 2학년'), figure: fig('ponytail', 'bag', 0.92, 0.97) },
    lin: { ko: '린 씨', en: 'Lin', tag: 'LIN', arrive: L('린 씨 차례예요', 'Lin is at the counter'), about: T('PhD student from Vietnam', '베트남에서 온 박사과정'), figure: fig('long', 'tote', 0.92, 0.96) },
    yoon: { ko: '윤 선생님', en: 'Yoon', tag: 'YOON', arrive: L('윤 선생님 차례예요', 'Yoon from the library is at the counter'), about: T('Librarian at the central library', '중앙도서관 사서'), figure: fig('bun', 'books', 0.96, 1.0) },
    jung: { ko: '정 실장님', en: 'Director Jung', tag: 'JUNG', drama: true, arrive: L('정 실장님 차례예요', 'Director Jung is at the counter'), about: T('Audition judge from an agency', '오디션 심사를 맡은 기획사 실장'), figure: fig('cap', 'coat', 1.06, 1.02) },
    jiho: { ko: '지호 씨', en: 'Jiho', tag: 'JIHO', drama: true, arrive: L('지호 씨 차례예요', 'Jiho is at the counter'), about: T('Student council', '학생회'), figure: fig('neat', 'clipboard', 0.98, 1.0) },
    harin: { ko: '하린', en: 'Harin', tag: 'HARIN', drama: true, arrive: L('하린 차례예요', 'Harin is at the counter'), about: T('Your classmate, same age', '동갑 동기'), figure: fig('bob', 'headphones', 0.9, 0.96) },
    taeo: { ko: '태오 선배', en: 'Taeo', tag: 'TAEO', drama: true, arrive: L('태오 선배 차례예요', 'Taeo is at the counter'), about: T('Your tutor senior', '튜터 선배'), figure: fig('messy', 'tube', 1.08, 1.06) },
    seoha: { ko: '서하 선배', en: 'Seoha', tag: 'SEOHA', drama: true, about: T('Cafe club senior, keeps the books', '카페 동아리 선배, 장부 담당'), figure: fig('bun', 'apron', 0.94, 0.98) },
  },

  convs: { ...CONVS_A, ...CONVS_B },
  returnSteps: RETURNS,
  days: DAYS,

  // 마감 쓰기는 1, 3, 7일에만. 모두 가게에 실제로 붙는 글이고, 빈칸 하나는 내가 고르는 내용이다(설계 2-3).
  writing: {
    menuboard: {
      title: L('메뉴판', 'Menu board'), frame: 'chalk',
      intro: T('Write the board by the door. Pick today’s recommendation, then finish the line.', '문 옆 메뉴판을 써요. 오늘의 추천을 고르고 남은 줄을 채워요.'),
      lines: [
        { ko: ['캠퍼스 카페'], en: 'Campus Cafe' },
        { ko: ['오늘의 추천: ', { blank: 'rec' }], en: 'Today’s pick: ___' },
        { ko: ['시험 기간에는 ', { blank: 'a' }], en: 'During exams, ___' },
      ],
      blanks: {
        rec: { taste: true, task: T('Pick today’s recommendation. Any is fine.', '오늘의 추천을 골라요. 무엇이든 좋아요.'), options: [
          { ...L('아메리카노', 'Americano'), set: { 'cafe.rec': 'americano' } },
          { ...L('유자차', 'Yuja tea'), set: { 'cafe.rec': 'yuja' } },
          { ...L('밀크티', 'Milk tea'), set: { 'cafe.rec': 'milktea' } },
        ] },
        a: { family: 'notice', key: ['10시까지', '문을 열어요'],
          task: T('Tell guests the cafe stays open until 10 p.m.', '손님께 문 닫는 시간을 알려 드려요. 밤 열 시예요.'),
          chunks: ['문을 열어요', '밤 10시에', '문을 열어', '밤 10시까지'],
          answers: [['밤 10시까지', '문을 열어요']],
          misses: [
            { has: '문을 열어', coach: C.notice },
            { has: '밤 10시에', coach: T('“At 10” is the time you open. Pick the words for when you close.', '「10시에」는 문을 여는 시각이에요. 문 닫는 시각을 알리는 말을 골라요.') },
          ],
          model: L('밤 10시까지 문을 열어요.', 'we stay open until 10 p.m.') },
      },
    },
    groupnotice: {
      title: L('단체 예약 안내', 'Group booking notice'), frame: 'paper',
      intro: T('Write the notice for the door. One line is your call.', '문에 붙일 안내문을 써요. 한 줄은 내가 정해요.'),
      lines: [
        { ko: ['다섯 명 이상 오시는 모임은 ', { blank: 'a' }], en: 'Groups of five or more: ___' },
        { ko: ['조용한 자리가 필요하신 분은 ', { blank: 'quiet' }], en: 'If you need a quiet seat, ___' },
      ],
      blanks: {
        a: { family: 'notice', key: ['하루 전에', '예약해 주세요'],
          task: T('Ask groups to book a day ahead.', '모임은 하루 앞서 예약하도록 부탁해요.'),
          chunks: ['예약해 줘', '하루 뒤에', '예약해 주세요', '하루 전에'],
          answers: [['하루 전에', '예약해 주세요']],
          misses: [
            { has: '예약해 줘', coach: C.notice },
            { has: '하루 뒤에', coach: T('Booking comes before the visit.', '예약은 오기 전에 해요.') },
          ],
          model: L('하루 전에 예약해 주세요.', 'please book a day ahead.') },
        quiet: { taste: true, task: T('Choose how to guide quiet-seat guests. Any is fine.', '조용한 자리 안내를 골라요. 무엇이든 좋아요.'), options: [
          { ...L('안쪽 자리를 이용해 주세요.', 'please use the inner seats.'), set: { 'cafe.quiet': 'inside' } },
          { ...L('창가 공부석을 이용해 주세요.', 'please use the window study seats.'), set: { 'cafe.quiet': 'window' } },
          { ...L('오후 2시 전에 오세요.', 'please come before 2 p.m.'), set: { 'cafe.quiet': 'early' } },
        ] },
      },
    },
    grant: {
      title: L('동아리 공간 지원금 신청서', 'Club space grant application'), frame: 'form', grant: 'terrace',
      intro: T('Fill in the grant form with Jiho’s tip: formal written endings. The first line follows your week.', '지호 씨 말대로 격식 있는 글로 채워요. 첫 줄은 이번 주에 한 일에서 골라요.'),
      lines: [
        { ko: ['1. 이번 주에 한 일: ', { blank: 'did' }], en: '1. What we did this week: ___' },
        { ko: ['2. 필요한 까닭: 손님이 늘어서 ', { blank: 'a' }], en: '2. Why we need it: more guests came, so ___' },
        { ko: ['3. 지원금으로 ', { blank: 'b' }], en: '3. With the grant, ___' },
      ],
      blanks: {
        did: { taste: true, task: T('Choose what the cafe did this week. Any is fine.', '이번 주에 한 일을 골라요. 무엇이든 좋아요.'), options: [
          { if: { 'erden.party': true }, ...L('몽골 유학생회 환영회 음료를 준비했습니다.', 'we made the drinks for the Mongolian students’ welcome party.'), set: { 'cafe.did': 'party' } },
          { if: { 'seat.d1': 'study' }, ...L('시험 기간에 공부 자리를 열었습니다.', 'we opened study seats during exams.'), set: { 'cafe.did': 'study' } },
          { if: { 'sua.group': true }, ...L('댄스 동아리 단체 손님을 받았습니다.', 'we hosted the dance club as a group.'), set: { 'cafe.did': 'dance' } },
          { if: { 'yoon.shelf': true }, ...L('도서관과 함께 학생들이 읽을 책을 두었습니다.', 'we set out books for students with the library.'), set: { 'cafe.did': 'books' } },
          { ...L('비 오는 날에도 따뜻한 차를 팔았습니다.', 'we served warm tea even on rainy days.'), set: { 'cafe.did': 'rain' } },
        ] },
        a: { family: 'notice', key: ['부족합니다'],
          task: T('Write that there are not enough seats.', '앉을 곳이 모자라다고 써요.'),
          chunks: ['자리를', '부족해', '부족합니다', '자리가'],
          answers: [['자리가', '부족합니다']],
          misses: [
            { has: '부족해', coach: C.form },
            { has: '자리를', coach: T('Seats are what is lacking, so they are the subject.', '모자란 것이 자리라서 자리가 문장의 주인이에요.') },
          ],
          model: L('자리가 부족합니다.', 'there are not enough seats.') },
        b: { family: 'notice', key: ['열고 싶습니다'],
          task: T('Write that you want to open a terrace.', '테라스를 열고 싶다고 써요.'),
          chunks: ['열고 싶어', '테라스를', '테라스가', '열고 싶습니다'],
          answers: [['테라스를', '열고 싶습니다']],
          misses: [
            { has: '열고 싶어', coach: C.form },
            { has: '테라스가', coach: T('You open the terrace, so it takes the object marker.', '테라스는 내가 여는 것이라 목적어 조사를 붙여요.') },
          ],
          model: L('테라스를 열고 싶습니다.', 'we want to open a terrace.') },
      },
    },
  },
  writingSkip: L('이번에는 서하 선배에게 맡길게요', 'Let Seoha fill it in this time'),
  grantResult: L('신청서 잘 냈어요. 테라스를 열 수 있게 됐어요!', 'The application is in. The terrace can open!'),

  shop: {
    slots: {
      sign: { ...L('간판', 'Sign'), options: [
        { id: 'sign-chalk', ...L('분필 간판', 'Chalk sign'), price: 0, start: true },
        { id: 'sign-wood', ...L('나무 간판', 'Wooden sign'), price: 40000 },
        { id: 'sign-brass', ...L('놋쇠 글자 간판', 'Brass letter sign'), price: 70000 },
      ] },
      light: { ...L('조명', 'Lights'), options: [
        { id: 'light-bulb', ...L('알전구', 'Bare bulbs'), price: 0, start: true },
        { id: 'light-paper', ...L('한지 등', 'Paper lanterns'), price: 50000 },
        { id: 'light-pendant', ...L('긴 펜던트 등', 'Long pendants'), price: 80000 },
      ] },
      chair: { ...L('의자', 'Chairs'), options: [
        { id: 'chair-fold', ...L('접이 의자', 'Folding chairs'), price: 0, start: true },
        { id: 'chair-wood', ...L('원목 의자', 'Wooden chairs'), price: 45000 },
        { id: 'chair-sofa', ...L('낮은 소파', 'Low sofas'), price: 90000 },
      ] },
      plant: { ...L('화분', 'Plants'), options: [
        { id: 'plant-small', ...L('작은 화분', 'Small pot'), price: 0, start: true },
        { id: 'plant-rubber', ...L('고무나무', 'Rubber plant'), price: 40000 },
        { id: 'plant-olive', ...L('올리브 나무', 'Olive tree'), price: 60000 },
      ] },
      wall: { ...L('벽', 'Wall'), options: [
        { id: 'wall-plain', ...L('흰 벽', 'Plain wall'), price: 0, start: true },
        { id: 'wall-cork', ...L('코르크 게시판', 'Cork board'), price: 50000 },
        { id: 'wall-shelf', ...L('책 선반', 'Book shelf'), price: 85000 },
      ] },
      terrace: { ...L('테라스', 'Terrace'), needs: 'terrace', options: [
        { id: 'terrace-basic', ...L('접이 탁자', 'Folding tables'), price: 0, start: true },
        { id: 'terrace-parasol', ...L('파라솔', 'Parasols'), price: 60000 },
        { id: 'terrace-planter', ...L('화단', 'Planters'), price: 50000 },
      ] },
    },
    lockedTerrace: T('Opens with the grant application on day 7.', '7일째 지원금 신청서를 내면 열려요.'),
    upstairs: T('Upstairs opens with the next grant.', '2층은 다음 지원금으로 열 수 있어요.'),
  },

  week: {
    title: L('한 주가 끝났어요', 'The week is done'),
    seoha: L('한 주 동안 고마웠어요. 다음엔 테라스에서 봐요.', 'Thank you for this week. See you on the terrace next time.'),
    next: L('다음 주는 준비 중이에요.', 'Next week is on its way.'),
    ladder: T('Cafe shift, then manager, then club board. A manager decides cafe matters with the club board.', '카페 당번에서 매니저, 그다음 운영진. 매니저는 동아리 운영진과 함께 가게 일을 정하는 자리예요.'),
  },
};

// 몽골어 뜻은 따로 둔 표(content/cafe-mn.mjs)에서 붙인다. 열쇠가 한국어와 영어 쌍이라 글을 고치면 그 줄이 빠지고,
// 빠지거나 남는 줄은 시험이 막는다. 엔진과 저장은 mn을 읽지 않으니 내용 판(CONTENT_VERSION)은 바꾸지 않는다.
export const MN_COVERAGE = attachMn(CONTENT);
