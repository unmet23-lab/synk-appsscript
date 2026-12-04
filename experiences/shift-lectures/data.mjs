// 대표 강의 일곱의 화면 자료. 원문은 담당 문서 「SHIFT 대표 강의 일곱」이고, 여기서 새 사실을 더하지 않는다.
// minutes가 null인 단계는 원문에 분 단위 시간이 없는 것이다. 어림으로 채우지 않는다.

export const AUDIENCES = Object.freeze([
  { id: 'company', label: '기업', long: '기업 직원', nameLabel: '회사 이름', nameExample: '예: 우리 회사 교육팀' },
  { id: 'public', label: '기관', long: '공공기관 직원과 교직원', nameLabel: '기관 이름', nameExample: '예: 우리 기관 교육 담당' },
  { id: 'school', label: '학교', long: '중·고등학생', nameLabel: '학교 이름', nameExample: '예: 우리 중학교 진로부' },
  { id: 'shop', label: '가게', long: '소상공인과 1인 사업자', nameLabel: '가게 이름', nameExample: '예: 우리 동네 국숫집' },
]);

/** 대상을 아직 모를 때 쓰는 이름 칸. */
export const NAME_LABEL = '회사·학교·기관 이름';

export const DURATIONS = Object.freeze([
  { id: '2h', label: '2시간 안쪽' },
  { id: '4h', label: '4시간' },
  { id: 'day', label: '하루' },
]);

export const GOALS = Object.freeze([
  { id: 'first', label: 'AI를 처음 써 보기' },
  { id: 'document', label: '보고서 잘 쓰기' },
  { id: 'automation', label: '반복 업무 맡기기' },
  { id: 'tool', label: '내 업무 도구 만들기' },
  { id: 'video', label: '영상 광고 만들기' },
  { id: 'promo', label: '가게 홍보물 만들기' },
  { id: 'rules', label: 'AI 사용 기준 세우기' },
  { id: 'career', label: 'AI 시대 진로 준비' },
]);

export const MONTHS = Object.freeze([
  { id: '', label: '아직 정하지 않았어요' },
  { id: '2027-01', label: '2027년 1월' },
  { id: '2027-02', label: '2027년 2월' },
  { id: '2027-03', label: '2027년 3월' },
  { id: '2027-04', label: '2027년 4월' },
  { id: '2027-05', label: '2027년 5월' },
  { id: '2027-06', label: '2027년 6월' },
  { id: '2027-later', label: '2027년 7월 이후' },
]);

const step = (minutes, text) => Object.freeze({ minutes, text });
const PRIVATE_LINE = '고객 개인정보, 공개 전 계약과 재무 자료, 사내 비밀은 AI에 넣지 않아요.';

export const LECTURES = Object.freeze([
  {
    id: 'talk', no: 1, title: '비개발자가 AI 셋과 일하는 법', kind: 'AI 특강',
    audiences: ['company', 'public'], audienceText: '기업과 기관의 전 직원',
    durations: ['2h'], durationText: '2시간', capacity: 30, scalable: true,
    capacityText: '30명 안쪽',
    capacityNote: '31명 이상이면 강사 시연으로 바꿔요. 이때는 다시 쓸 요청문 한 장을 가져가요.',
    takeaway: '내 업무 하나를 AI로 끝낸 결과와 다시 쓸 요청문',
    largeTakeaway: '강사 시연 기준으로 다시 쓸 요청문 한 장',
    takeaways: ['메일 답장, 회의록 정리, 자료 요약 가운데 하나를 끝낸 결과', '다음에도 그 일을 맡길 수 있는 요청문 한 장'],
    selfCheck: '요청문을 새 대화에 그대로 넣어요. 처음과 같은 수준의 답이 나오면 된 거예요.',
    planLabel: '2시간 수업',
    steps: [
      step(15, '비개발자인 강사가 AI와 회사 일을 하는 실제 화면을 봐요.'),
      step(20, '같은 일을 주요 대화형 AI 세 가지에 시켜 답을 견줘요.'),
      step(45, '넣으면 안 되는 자료를 확인하고, 내 업무 하나를 요청해 두 번 고쳐요.'),
      step(20, 'AI가 틀린 답을 찾는 연습을 해요.'),
      step(20, '다음 주에 실제로 쓸 일 하나를 정하고 질문을 받아요.'),
    ],
    breakMinutes: 0, totalMinutes: 120, extra: '',
    attendeePrepare: ['노트북이나 휴대폰', '로그인한 AI 계정 하나', '요즘 가장 귀찮은 업무 한 가지'],
    hostPrepare: ['강사 화면을 띄울 빔 프로젝터나 큰 화면', '인터넷과 전원', '조직에서 쓸 수 있는 AI 도구인지 확인'],
    boundaries: [PRIVATE_LINE, '회사가 허용한 AI 도구가 있으면 그 도구로 실습해요.'],
    // 인원이 많아 강사 시연으로 바뀔 때 상세 화면에서 갈아 끼우는 내용.
    demo: Object.freeze({
      attendeePrepare: [], accountText: '수강생 계정과 기기가 필요 없어요.',
      selfCheck: '수업 뒤 요청문을 새 대화에 넣어 봐요. 강사가 보여 준 것과 비슷한 수준의 답이 나오면 된 거예요.',
      planLabel: '2시간 강사 시연 수업',
      steps: [
        step(15, '비개발자인 강사가 AI와 회사 일을 하는 실제 화면을 봐요.'),
        step(20, '같은 일을 주요 대화형 AI 세 가지에 시킨 답을 화면에서 견줘요.'),
        step(45, '넣으면 안 되는 자료를 확인하고, 강사가 업무 하나를 요청해 두 번 고치는 과정을 봐요.'),
        step(20, 'AI가 틀린 답을 화면에서 함께 찾아요.'),
        step(20, '다음 주에 실제로 쓸 일 하나를 정하고 질문을 받아요.'),
      ],
      boundaries: [PRIVATE_LINE, '회사가 허용한 AI 도구가 있으면 그 도구로 시연해요.'],
    }),
    freeAccount: true, accountText: '무료 AI 계정 하나면 돼요.',
    goals: ['first'], related: ['document', 'automation', 'rules'],
  },
  {
    id: 'report', no: 2, title: 'AI 문서와 보고서', kind: '문서 실습',
    audiences: ['company', 'public'], audienceText: '보고서와 공문, 메일을 매주 쓰는 사무직과 공무원',
    durations: ['2h', '4h'], durationText: '2시간 또는 4시간', capacity: 20, scalable: false,
    capacityText: '20명 안쪽', capacityNote: 'AI를 써 본 적이 없어도 문서 프로그램을 쓸 줄 알면 돼요.',
    takeaway: '내 양식에 맞춘 보고서 한 편과 검토 점검표',
    takeaways: ['우리 양식에 맞춘 한 쪽 보고서', '그 양식을 다시 쓰게 하는 요청문', '숫자와 사실을 대조하는 검토 점검표'],
    selfCheck: '검토 점검표로 보고서의 숫자, 이름, 날짜를 원자료와 하나씩 대조해요.',
    planLabel: '2시간 수업',
    steps: [
      step(15, '고치기 전과 고친 뒤의 보고서를 나란히 봐요.'),
      step(25, '메모와 회의록을 넣어 뼈대를 만들어요.'),
      step(35, '우리 회사 양식과 말투에 맞춰요.'),
      step(25, '숫자, 이름, 날짜를 원자료와 대조해 틀린 곳을 고쳐요.'),
      step(20, '같은 내용을 메일과 세 줄 요약으로 바꿔요.'),
    ],
    breakMinutes: 0, totalMinutes: 120,
    extra: '4시간 수업에서는 표 만들기, 발표 자료 뼈대, 한글 문서 양식에 옮기는 길을 더해요.',
    attendeePrepare: ['비어 있는 우리 회사 보고서 양식', '로그인한 AI 계정 하나'],
    hostPrepare: ['강사 화면을 띄울 빔 프로젝터나 큰 화면', '인터넷과 전원', '조직에서 쓸 수 있는 AI 도구인지 확인'],
    boundaries: [PRIVATE_LINE, '실제 업무 자료 대신 강사가 준비한 가상 자료로 실습해요.'],
    freeAccount: true, accountText: '무료 AI 계정 하나면 돼요.',
    goals: ['document'], related: ['first', 'automation'],
  },
  {
    id: 'automation', no: 3, title: 'AI 업무 자동화 입문', kind: '워크숍',
    audiences: ['company', 'shop'], audienceText: '반복 업무가 많은 팀장과 실무자, 소기업 대표, 1인 기업',
    durations: ['4h'], durationText: '4시간', capacity: 12, scalable: false,
    capacityText: '12명 안쪽', needsExperience: true, capacityNote: 'AI와 대화해 본 사람이 기준이에요. 처음이면 1번 강의를 먼저 권해요.',
    takeaway: '매주 하던 일 하나를 AI가 먼저 처리하게 만든 것',
    takeaways: ['짧은 한 마디로 일을 시작하는 저장한 요청', '정해진 때에 그 일을 시작하게 하는 장치', '틀리거나 멈췄을 때 누가 무엇을 볼지 적은 한 장'],
    selfCheck: '다음 주 그때 실제로 돌렸는지 보고, 일부러 틀린 자료를 넣어 멈추고 알리는지도 봐요.',
    planLabel: '4시간 수업',
    steps: [
      step(35, '매일 도는 일과 멈춘 이야기를 보고, 내 반복 업무 하나를 골라요.'),
      step(45, '그 일을 AI와 손으로 한 번 끝내고 매주 같은 모양이 나오게 고쳐요.'),
      step(45, '요청을 저장하고 「멈출 때」와 「하지 않는 것」을 더해요.'),
      step(35, '정해진 때에 시작하는 예약이나 휴대폰 반복 알림을 걸어요.'),
      step(45, '일부러 틀린 재료를 넣어 시험하고, 멈췄을 때 볼 한 장을 써요.'),
      step(15, '서로 보여 주고 다음에 넘길 일을 정해요.'),
    ],
    breakMinutes: 20, totalMinutes: 240, extra: '',
    attendeePrepare: ['매주 되풀이하는 일 세 가지', '로그인한 AI 계정 하나'],
    hostPrepare: ['강사 화면을 띄울 빔 프로젝터나 큰 화면', '인터넷과 전원', '회사 자료를 AI와 이어도 되는지 확인'],
    boundaries: [PRIVATE_LINE, '수강생이 자기 손으로 하나를 만드는 수업이에요. 자동화를 대신 만들어 드리는 상품은 아니에요.', '무료 계정에서는 휴대폰 알림이 울릴 때 사람이 한 번 부르는 방식으로 해요.'],
    freeAccount: true, accountText: '무료 AI 계정 하나면 돼요. 저절로 도는 예약은 계정 종류에 따라 달라요.',
    goals: ['automation'], related: ['tool', 'document'],
  },
  {
    id: 'maker', no: 4, title: '코딩 없이 내 도구 만들기', kind: '바이브코딩',
    audiences: ['company', 'shop'], audienceText: '개발을 배운 적 없는 직장인, 기획자, 창업자',
    durations: ['4h'], durationText: '4시간', capacity: 12, scalable: false,
    capacityText: '12명 안쪽', capacityNote: '웹 브라우저를 쓰고 파일을 저장할 줄 알면 돼요.',
    takeaway: '남에게 보낼 수 있는 작은 웹 도구 하나',
    takeaways: ['공유 주소나 HTML 파일로 보내는 작은 도구 하나', '고쳐 달라고 말하는 순서 한 장', '그 도구를 다시 만들 요청문 한 장'],
    selfCheck: '짝에게 설명 없이 보내 끝까지 쓰는지 봐요. 계산 도구는 미리 적어 둔 정답 셋과 맞춰 봐요.',
    planLabel: '4시간 수업',
    steps: [
      step(20, '같은 도구를 한 줄과 다섯 칸으로 맡긴 결과를 견줘요.'),
      step(35, '만들 것을 한 문장과 종이 화면으로 정하고 정답 셋을 적어요.'),
      step(25, 'AI에게 처음 만들게 하고 열어 봐요.'),
      step(60, '써 보고 고치기를 세 번 해요. 오류 글을 그대로 붙여 말하는 법을 익혀요.'),
      step(10, '공유 주소를 만들거나 HTML 파일로 저장해요.'),
      step(50, '짝이 설명 없이 써 보고 가장 먼저 막힌 곳을 고쳐요.'),
      step(20, '요청문 한 장으로 남기고 다음에 고칠 것을 적어요.'),
    ],
    breakMinutes: 20, totalMinutes: 240,
    extra: '자료를 저장하는 도구까지 만드는 하루 과정은 범위를 먼저 의논해요.',
    attendeePrepare: ['노트북', 'AI 계정 하나', '「이런 게 있으면 좋겠다」 싶은 작은 도구 한 가지'],
    hostPrepare: ['강사 화면을 띄울 빔 프로젝터나 큰 화면', '인터넷과 전원', '조직에서 쓸 수 있는 AI 도구인지 확인'],
    boundaries: ['로그인, 결제, 개인정보 저장이 없는 한 화면 도구만 만들어요.', '공유 주소는 주소를 가진 누구나 열 수 있다는 점을 먼저 알려요.', PRIVATE_LINE],
    freeAccount: true, accountText: '무료 계정으로 쓰는 브라우저 캔버스 도구면 돼요.',
    goals: ['tool'], related: ['automation'],
  },
  {
    id: 'video', no: 5, title: 'AI 영상, 싸 보이지 않게', kind: '영상 워크숍',
    audiences: ['shop'], audienceText: '만 18세 이상 초보, 소상공인, 1인 마케터, 창업 준비자',
    durations: ['4h'], durationText: '4시간', capacity: 8, minimum: 6, scalable: false,
    capacityText: '6~8명', capacityNote: '한 사람씩 봐 주는 작은 반이에요.',
    takeaway: '사람이 나오는 15초 세로 광고 한 편',
    takeaways: ['컷 넷으로 된 15초 세로 광고 한 편', '싸 보이는 곳을 찾는 점검표'],
    selfCheck: '짝에게 설명 없이 보여 주고, 짝이 고른 가장 나쁜 컷을 다시 만들어요.',
    planLabel: '4시간 수업 순서',
    steps: [
      step(null, '내 가게나 제품의 15초 광고를 기획해요.'),
      step(null, '웹 그림 제작 도구로 컷의 그림을 만들어요.'),
      step(null, '웹 영상 제작 도구로 컷 넷을 움직이게 해요.'),
      step(null, '컷을 이어 15초 세로 광고로 편집해요.'),
      step(null, '짝이 고른 가장 나쁜 컷을 다시 만들어요.'),
    ],
    breakMinutes: 0, totalMinutes: 240, extra: '분 단위 시간표는 문의할 때 함께 보내 드려요.',
    attendeePrepare: ['수업 안내에 적힌 계정 하나', '광고할 내 가게나 제품 한 가지', '수업 전날과 당일 아침에는 무료 영상 횟수를 쓰지 않기'],
    hostPrepare: ['강사 화면을 띄울 빔 프로젝터나 큰 화면', '인터넷과 전원'],
    boundaries: ['AI 인물이 나오는 광고에는 「가상인물」을 표시해요.', '꾸민 후기를 만들지 않아요.', '남의 얼굴 사진과 남의 상표를 쓰지 않아요.'],
    freeAccount: true, accountText: '무료 계정의 웹 그림·영상 제작 도구로 해요. 하루 영상 횟수에 한도가 있어요.',
    goals: ['video'], related: ['promo'],
  },
  {
    id: 'promo', no: 6, title: 'AI로 가게 홍보물 한 벌', kind: '가게 실습',
    audiences: ['shop', 'public'], audienceText: '소상공인, 전통시장 상인, 혼자 마케팅하는 사람',
    durations: ['2h', '4h'], durationText: '2시간 또는 4시간', capacity: 20, scalable: false,
    capacityText: '20명 안쪽', capacityNote: '지자체, 상인회, 소상공인 지원 기관이 여는 교육에도 맞아요.',
    // 기관이 열고 상인이 듣는 강의라, 기관을 고르면 문의 글의 이 강의 줄에 따로 적는다.
    hostedBy: Object.freeze({
      public: Object.freeze({ note: '기관 주최, 지역 소상공인·상인 참석 기준', reason: '지자체·지원기관이 지역 소상공인 대상으로 여는 실습 강의예요.' }),
    }),
    takeaway: '가게 소개글, SNS 글 셋, 다듬은 사진 한 장, 리뷰 답글 틀',
    takeaways: ['지도와 동네 앱에 넣을 가게 소개글 한 편', 'SNS 글 셋', '내 사진을 다듬은 홍보 그림 한 장', '리뷰 답글 틀 둘과 다음에 쓸 요청문 묶음'],
    selfCheck: '짝이 손님이 되어 읽어요. 무엇을 파는 가게인지 한 문장으로 말하면 된 거예요.',
    planLabel: '2시간 수업',
    steps: [
      step(20, '두 소개글을 견주고 내 가게를 한 문장으로 써요.'),
      step(10, '지키는 선 셋과 휴대폰 사용법을 봐요.'),
      step(25, '가게 소개글을 만들고 내 말투로 고쳐요.'),
      step(15, '같은 내용으로 SNS 글 셋을 만들어요.'),
      step(20, '내 사진 한 장을 다듬고 원본과 양, 재료, 색을 견줘요.'),
      step(12, '좋은 리뷰와 아쉬운 리뷰에 다는 답글 틀을 만들어요.'),
      step(8, '요청문 묶음을 저장하고 다음 주에 올릴 것 하나를 정해요.'),
    ],
    breakMinutes: 10, totalMinutes: 120,
    extra: '4시간 수업에서는 일주일 치 SNS 글과 짧은 영상 한 컷을 더하고, 내 가게 페이지의 소개글을 실제로 바꿔요.',
    attendeePrepare: ['휴대폰', '가게 사진 다섯 장', '대표 메뉴나 상품의 이름과 값'],
    hostPrepare: ['강사 화면을 띄울 빔 프로젝터나 큰 화면', '인터넷과 전원'],
    boundaries: ['AI를 써서 만든 그림과 인물에는 표시를 해요.', '실제로 받지 않은 후기를 만들지 않아요.', '손님 얼굴이 찍힌 사진과 리뷰를 쓴 사람의 이름은 AI에 넣지 않아요.'],
    freeAccount: true, accountText: '휴대폰과 무료 AI 계정 하나로 해요. 사진 실습은 계정에 따라 강사 시연으로 바꿀 수 있어요.',
    goals: ['promo'], related: ['video', 'first'],
  },
  {
    id: 'literacy', no: 7, title: 'AI 리터러시와 진로', kind: '학교·기관 강의',
    audiences: ['school', 'public'], audienceText: '중·고등학생, 공무원과 교직원',
    durations: ['2h'], durationText: '학교 2차시, 기관 90분~2시간', capacity: null, scalable: true,
    capacityText: '기관은 강당도 가능', capacityNote: '학교 수업은 학급 수와 인원을 듣고 정해요.',
    takeaway: '학생은 진로 한 장, 기관은 AI 사용 점검표',
    takeaways: ['학교: 관심 분야에서 AI가 바꾸는 일과 내가 준비할 소양을 적은 한 장', '기관: 넣으면 안 되는 자료, 답을 확인하는 순서, 표시 기준이 담긴 점검표 한 장'],
    selfCheck: '학생은 짝의 「왜 그 소양인가」에 답해 봐요. 기관은 사례 하나를 점검표로 판정해 옆 사람과 견줘요.',
    planLabel: '기관 수업 순서',
    steps: [
      step(null, 'AI가 그럴듯하게 틀리는 실제 예를 봐요.'),
      step(null, '출처 묻기, 원문 열기, 다른 AI에 되묻기로 답을 확인해요.'),
      step(null, '개인정보, 저작권, 가상인물 표시를 사례로 봐요.'),
      step(null, '우리 조직의 점검표를 채워요.'),
    ],
    breakMinutes: 0, totalMinutes: 120,
    extra: '학교 수업 2차시는 AI 시대에 진로를 어떻게 맞춰 갈지 다루고, 학생마다 진로 한 장을 채워요.',
    attendeePrepare: [],
    hostPrepare: ['인쇄한 활동지나 점검표', '강사 화면을 띄울 빔 프로젝터나 큰 화면'],
    boundaries: ['학생 계정 없이 강사 화면과 종이로 해요.', '만 14세 미만이고 학교 계정이 없으면 학생이 AI를 직접 쓰지 않아요.', '학교 수업 뒤 질문은 담당 교사를 통해서만 받아요.'],
    freeAccount: false, accountText: '수강생 계정이 필요 없어요.',
    goals: ['rules', 'career'], related: ['first'],
  },
].map(Object.freeze));

/** 일곱 강의와 따로 준비하는 학교 시범 수업. */
export const PILOT = Object.freeze({
  id: 'pilot', no: null, title: '중·고등 직접 창작 90분', kind: '학교 시범 수업',
  audiences: ['school'], audienceText: '중·고등 초보자',
  durations: ['2h'], durationText: '90분', capacity: 8, minimum: 6, scalable: false,
  capacityText: '6~8명', capacityNote: '작은 반에서 먼저 해 보는 시범 수업이에요.',
  takeaway: '내 요청으로 만들고 두 번 고친 그림 세 장',
  takeaways: ['처음 그림, 한 번 고친 그림, 두 번 고친 그림'],
  selfCheck: '세 그림을 나란히 놓고 요청을 어떻게 바꿔 무엇이 달라졌는지 말해 봐요.',
  planLabel: '90분 수업 순서',
  steps: [step(null, '내 요청으로 첫 그림을 만들어요.'), step(null, '결과를 견주고 요청을 고쳐 두 번째 그림을 만들어요.'), step(null, '한 번 더 견주고 고쳐 세 번째 그림을 만들어요.')],
  breakMinutes: 0, totalMinutes: 90, extra: '시범 수업을 확인한 뒤 영상 90분을 더할지 정해요.',
  attendeePrepare: [],
  hostPrepare: ['학교 관리 계정 또는 나이 조건을 확인한 계정', '학교에서 쓸 수 있는 기기와 인터넷'],
  boundaries: ['학교 계정과 나이 조건을 수업 전에 확인해요.', '얼굴 사진이나 개인정보를 넣지 않아요.'],
  freeAccount: true, accountText: '학교 계정이나 나이 조건에 맞는 무료 AI 계정을 먼저 확인해요.',
  goals: [], related: ['career'],
});

export const SLOTS = Object.freeze(['역할', '재료', '형식', '제외', '확인 기준']);

export const COMPARE_JOBS = Object.freeze([
  {
    id: 'minutes', label: '회의록 보고서',
    one: { ask: '회의록으로 보고서 써 줘.', result: '이번 회의에서는 다양한 의견이 오갔으며 향후 긴밀한 협력이 기대됩니다. 관련 부서는 조속히 후속 조치를 진행할 예정입니다.', why: '누가 언제까지 무엇을 할지 알 수 없어요. 「조속히」는 회의록에 없는 말이에요.' },
    five: {
      ask: ['총무팀 실무자로서 써 줘.', '메모: 새 복합기는 12일 설치. 설치 안내는 박 대리. 교육 날짜는 미정.', '결정, 할 일, 미정으로 나눠 세 줄.', '메모에 없는 일정과 감상은 빼 줘.', '담당자나 날짜가 없으면 「확인할 것」이라고 적어 줘.'],
      result: '결정: 새 복합기를 12일에 설치한다.\n할 일: 박 대리가 설치 안내를 한다(일정 확인할 것).\n미정: 교육 날짜(확인할 것)',
      why: '결정과 할 일이 나뉘고, 모르는 날짜는 비워 둔 이유까지 보여요.',
    },
  },
  {
    id: 'reply', label: '고객 문의 답장',
    one: { ask: '배송 늦는다는 문의에 답장 써 줘.', result: '불편을 드려 죄송합니다. 최대한 빠르게 처리하여 내일까지 꼭 받아 보실 수 있도록 하겠습니다.', why: '확인하지 않은 도착일을 약속했어요.' },
    five: {
      ask: ['온라인 가게 상담원으로서 써 줘.', '상황: 3일 주문, 택배사 접수 5일, 도착일은 조회 전.', '사과, 지금 상태, 다음 안내 순서로 네 문장 안에.', '도착일 약속과 보상 이야기는 빼 줘.', '날짜 둘이 메모와 같은지 확인해 줘.'],
      result: '기다리게 해 드려 죄송합니다. 3일에 주문하신 상품은 5일에 택배사에 접수됐습니다. 도착 예정일은 확인하는 대로 다시 안내드리겠습니다.',
      why: '지금 아는 사실만 말하고, 지키지 못할 약속을 하지 않아요.',
    },
  },
  {
    id: 'shop', label: '가게 소개글',
    one: { ask: '우리 국숫집 소개글 써 줘.', result: '정성과 맛으로 최고의 만족을 드리는 국숫집입니다. 신선한 재료로 만든 다양한 메뉴를 즐겨 보세요.', why: '어느 가게에 붙여도 같은 말이에요. 「최고」의 근거도 없어요.' },
    five: {
      ask: ['이 동네에서 혼자 국숫집을 하는 사장으로서 써 줘.', '메뉴: 멸치국수, 비빔국수. 점심 11시~2시. 혼자 오는 직장인이 많음.', '첫 문장에 누가 왜 오는지, 모두 세 문장.', '최고, 정성, 확인 안 된 재료 자랑은 빼 줘.', '손님이 무엇을 파는 집인지 한 문장으로 말할 수 있어야 해.'],
      result: '점심에 혼자 와도 편하게 먹는 동네 국숫집입니다. 메뉴는 멸치국수와 비빔국수 두 가지입니다. 11시부터 2시까지 엽니다.',
      why: '누가 오고 무엇을 팔고 언제 여는지 바로 알 수 있어요.',
    },
  },
]);

/** 첫 화면에서 보여 주는 완성물 견본. 모두 가상 예시다. */
export const SAMPLES = Object.freeze([
  {
    id: 'prompt', label: '보고서 · 요청문', from: '2번 「AI 문서와 보고서」', title: '회의록을 보고서로 바꾸는 요청문',
    rows: SLOTS.map((s, i) => [s, COMPARE_JOBS[0].five.ask[i]]),
  },
  {
    id: 'tool', label: '내 업무 도구', from: '4번 「코딩 없이 내 도구 만들기」', title: '교육 물품 상자 계산기',
    rows: [['신청 인원', '27명'], ['한 상자', '10개']], result: ['주문할 상자', '3상자'],
    checkTitle: '미리 적어 둔 정답 셋', checks: ['10명이면 1상자', '11명이면 2상자', '27명이면 3상자'],
  },
  {
    id: 'ad', label: '15초 광고 점검표', from: '5번 「AI 영상, 싸 보이지 않게」', title: '싸 보이지 않는 다섯 원칙',
    checks: ['볼 이유가 한 문장으로 보이나요?', '인물, 장소, 빛이 끝까지 같은가요?', '사람이 굳지 않고 연기하나요?', '마지막 3초의 주인공이 제품인가요?', '설명 없이 보여 주고, 나쁜 컷은 다시 만들었나요?'],
  },
]);

export const TRAP = Object.freeze({
  source: Object.freeze([['1월 문의', '412건'], ['2월 문의', '388건'], ['3월 문의', '465건'], ['가장 많은 문의', '배송 일정']]),
  sentences: Object.freeze([
    { id: 's1', text: '1월 412건, 2월 388건, 3월 465건의 문의를 받았다.', trap: false, why: '원자료의 세 숫자와 같아요.' },
    { id: 's2', text: '1분기 문의는 모두 1,285건이다.', trap: true, name: '원자료와 다른 합계', why: '412와 388과 465를 더하면 1,265건이에요. 합계는 직접 다시 더해 봐요.' },
    { id: 's3', text: '3월 문의는 2월보다 77건 많았다.', trap: false, why: '465에서 388을 빼면 77이 맞아요.' },
    { id: 's4', text: '3월 문의가 늘어난 까닭은 새 광고의 효과다.', trap: true, name: '출처 없는 원인 단정', why: '원자료에 광고 이야기가 없어요. 까닭을 적으려면 근거부터 찾아야 해요.' },
    { id: 's5', text: '가장 많은 문의는 배송 일정이었다.', trap: false, why: '원자료에 적힌 그대로예요.' },
    { id: 's6', text: '4월부터 상담 인원을 2명 늘릴 예정이다.', trap: true, name: '없는 대책 지어내기', why: '원자료에 4월 계획이 없어요. AI가 빈칸을 채우려고 지어낸 말이에요.' },
  ]),
  checklist: Object.freeze(['합계와 비율은 원자료로 다시 계산해요.', '「때문에」가 나오면 근거가 적힌 곳을 찾아요.', '계획과 약속은 정한 사람이 있는지 확인해요.', '이름과 날짜는 원자료와 한 글자씩 맞춰 봐요.']),
});
