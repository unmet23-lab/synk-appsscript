// SHIFT 대표 과정 7개와 시범 수업, 출강 안내 화면의 정본 자료. 원문은 담당 문서 「SHIFT 대표 강의」이고 여기서 새 사실을 더하지 않는다.
// minutes가 null인 단계는 원문에 분 단위 시간이 없는 것이다. 어림으로 채우지 않는다.
// 화면에 나오는 글은 담백한 합니다체와 명사형으로 쓰고, 가운뎃점과 줄표를 쓰지 않는다.
// 결과물 예시(PREVIEWS)는 모두 가상 예시다. 강사 사실은 강사 소개서와 라이브 AI 강의 화면의 강사 카드에 있는 것만 옮긴다.
// 하루 과정 둘은 하루 7시간 강의계획서의 짜임만 옮기고 금액은 옮기지 않는다.

export const AUDIENCES = Object.freeze([
  { id: 'company', label: '기업', long: '기업 직원', nameLabel: '회사 이름', nameExample: '예: 우리 회사 교육팀' },
  { id: 'public', label: '기관', long: '공공기관 직원과 교직원', nameLabel: '기관 이름', nameExample: '예: 우리 기관 교육 담당' },
  { id: 'school', label: '학교', long: '중고등학생', nameLabel: '학교 이름', nameExample: '예: 우리 중학교 진로부' },
  { id: 'shop', label: '가게', long: '소상공인과 1인 사업자', nameLabel: '가게 이름', nameExample: '예: 우리 동네 국숫집' },
].map(Object.freeze));

/** 대상을 아직 모를 때 쓰는 이름 칸. */
export const NAME_LABEL = '회사나 기관 이름';

export const DURATIONS = Object.freeze([
  { id: '2h', label: '2시간 이내' },
  { id: '4h', label: '4시간' },
  { id: 'day', label: '하루' },
].map(Object.freeze));

export const GOALS = Object.freeze([
  { id: 'first', label: 'AI 처음 활용하기' },
  { id: 'document', label: '보고서 작성' },
  { id: 'automation', label: '반복 업무 자동화' },
  { id: 'tool', label: '업무 도구 제작' },
  { id: 'video', label: '영상 광고 제작' },
  { id: 'promo', label: '가게 홍보물 제작' },
  { id: 'rules', label: 'AI 활용 기준 수립' },
  { id: 'career', label: 'AI 시대 진로 준비' },
].map(Object.freeze));

export const MONTHS = Object.freeze([
  { id: '', label: '미정' },
  { id: '2027-02', label: '2027년 2월' },
  { id: '2027-03', label: '2027년 3월' },
  { id: '2027-04', label: '2027년 4월' },
  { id: '2027-05', label: '2027년 5월' },
  { id: '2027-06', label: '2027년 6월' },
  { id: '2027-later', label: '2027년 7월 이후' },
].map(Object.freeze));

const step = (minutes, text) => Object.freeze({ minutes, text });
const PRIVATE_LINE = '고객 개인정보, 공개 전 계약과 재무 자료, 사내 기밀은 AI에 입력하지 않습니다.';

export const LECTURES = Object.freeze([
  {
    id: 'talk', no: 1, title: '비개발자가 AI 셋과 일하는 법', kind: 'AI 특강',
    audiences: ['company', 'public'], audienceText: '기업과 기관의 전 직원',
    durations: ['2h'], durationText: '2시간', capacity: 30, scalable: true,
    capacityText: '30명 이내',
    capacityNote: '31명 이상이면 강사 시연으로 진행합니다. 이때는 다시 쓸 요청문 한 장을 제공합니다.',
    takeaway: '내 업무 하나를 AI로 끝낸 결과와 다시 쓸 요청문',
    largeTakeaway: '강사 시연 기준으로 다시 쓸 요청문 한 장',
    takeaways: ['메일 답장, 회의록 정리, 자료 요약 중 하나를 끝낸 결과', '다음에도 같은 업무를 맡길 수 있는 요청문 한 장'],
    selfCheck: '요청문을 새 대화에 그대로 입력합니다. 처음과 같은 수준의 답이 나오면 통과입니다.',
    planLabel: '2시간 수업',
    steps: [
      step(15, '비개발자 강사가 AI로 회사 업무를 처리하는 실제 화면을 시연합니다.'),
      step(20, '같은 업무를 주요 대화형 AI 세 가지에 맡겨 답을 비교합니다.'),
      step(45, '입력하면 안 되는 자료를 확인하고, 내 업무 하나를 요청해 두 번 다듬습니다.'),
      step(20, 'AI가 틀린 답을 찾는 연습을 합니다.'),
      step(20, '다음 주에 실제로 맡길 업무 하나를 정하고 질의응답을 진행합니다.'),
    ],
    breakMinutes: 0, totalMinutes: 120, extra: '',
    attendeePrepare: ['노트북이나 휴대폰', '로그인한 AI 계정 하나', '요즘 가장 번거로운 업무 한 가지'],
    hostPrepare: ['강사 화면을 띄울 빔 프로젝터나 큰 화면', '인터넷과 전원', '조직에서 쓸 수 있는 AI 도구인지 확인'],
    boundaries: [PRIVATE_LINE, '회사가 허용한 AI 도구가 있으면 그 도구로 실습합니다.'],
    // 인원이 많아 강사 시연으로 바뀔 때 상세 화면에서 갈아 끼우는 내용.
    demo: Object.freeze({
      attendeePrepare: [], accountText: '수강생 계정과 기기가 필요하지 않습니다.',
      selfCheck: '수업 뒤 요청문을 새 대화에 입력합니다. 강사 시연과 비슷한 수준의 답이 나오면 통과입니다.',
      planLabel: '2시간 강사 시연 수업',
      steps: [
        step(15, '비개발자 강사가 AI로 회사 업무를 처리하는 실제 화면을 시연합니다.'),
        step(20, '같은 업무를 주요 대화형 AI 세 가지에 맡긴 답을 화면에서 비교합니다.'),
        step(45, '입력하면 안 되는 자료를 확인하고, 강사가 업무 하나를 요청해 두 번 다듬는 과정을 시연합니다.'),
        step(20, 'AI가 틀린 답을 화면에서 함께 찾습니다.'),
        step(20, '다음 주에 실제로 맡길 업무 하나를 정하고 질의응답을 진행합니다.'),
      ],
      boundaries: [PRIVATE_LINE, '회사가 허용한 AI 도구가 있으면 그 도구로 시연합니다.'],
    }),
    freeAccount: true, accountText: '무료 AI 계정 하나로 충분합니다.',
    goals: ['first'], related: ['document', 'automation', 'rules'],
  },
  {
    id: 'report', no: 2, title: 'AI 문서와 보고서', kind: '문서 실습',
    audiences: ['company', 'public'], audienceText: '보고서와 공문, 메일을 매주 작성하는 사무직과 공무원',
    durations: ['2h', '4h'], durationText: '2시간 또는 4시간', capacity: 20, scalable: false,
    capacityText: '20명 이내', capacityNote: 'AI 경험이 없어도 문서 프로그램을 쓸 줄 알면 충분합니다.',
    takeaway: '조직 양식에 맞춘 보고서 한 편과 검토 점검표',
    takeaways: ['조직 양식에 맞춘 1쪽 보고서', '같은 양식을 다시 쓰게 하는 요청문', '숫자와 사실을 대조하는 검토 점검표'],
    selfCheck: '검토 점검표로 보고서의 숫자, 이름, 날짜를 원자료와 하나씩 대조합니다.',
    planLabel: '2시간 수업',
    steps: [
      step(15, '수정 전과 수정 후의 보고서를 나란히 비교합니다.'),
      step(25, '메모와 회의록을 입력해 보고서 뼈대를 만듭니다.'),
      step(35, '조직 양식과 문체에 맞춥니다.'),
      step(25, '숫자, 이름, 날짜를 원자료와 대조해 틀린 곳을 바로잡습니다.'),
      step(20, '같은 내용을 메일과 세 줄 요약으로 바꿉니다.'),
    ],
    breakMinutes: 0, totalMinutes: 120,
    extra: '4시간 과정에서는 표 작성, 발표 자료 뼈대, 한글 문서 양식으로 옮기는 방법을 추가합니다.',
    attendeePrepare: ['비어 있는 조직 보고서 양식', '로그인한 AI 계정 하나'],
    hostPrepare: ['강사 화면을 띄울 빔 프로젝터나 큰 화면', '인터넷과 전원', '조직에서 쓸 수 있는 AI 도구인지 확인'],
    boundaries: [PRIVATE_LINE, '실제 업무 자료 대신 강사가 준비한 가상 자료로 실습합니다.'],
    freeAccount: true, accountText: '무료 AI 계정 하나로 충분합니다.',
    goals: ['document'], related: ['first', 'automation'],
  },
  {
    id: 'automation', no: 3, title: 'AI 업무 자동화 입문', kind: '워크숍',
    audiences: ['company', 'shop'], audienceText: '반복 업무가 많은 팀장과 실무자, 소기업 대표, 1인 기업',
    durations: ['4h'], durationText: '4시간', capacity: 12, scalable: false,
    capacityText: '12명 이내', needsExperience: true, capacityNote: 'AI와 대화해 본 경험을 기준으로 합니다. 처음이라면 1번 과정을 먼저 권장합니다.',
    takeaway: '매주 하는 업무 하나를 AI가 먼저 처리하도록 만든 설정',
    takeaways: ['짧은 한 마디로 업무를 시작하는 저장된 요청', '정해진 시점에 업무를 시작하게 하는 장치', '오류나 중단 시 누가 무엇을 확인할지 정리한 1장 문서'],
    selfCheck: '다음 주 정해진 시점에 실제로 실행됐는지 확인하고, 일부러 틀린 자료를 넣어 멈추고 알리는지도 확인합니다.',
    planLabel: '4시간 수업',
    steps: [
      step(35, '매일 실행되는 업무와 중단 사례를 살펴보고, 내 반복 업무 하나를 선정합니다.'),
      step(45, '그 업무를 AI와 직접 한 번 끝내고 매주 같은 형식이 나오도록 다듬습니다.'),
      step(45, '요청을 저장하고 「멈출 때」와 「하지 않는 일」을 추가합니다.'),
      step(35, '정해진 시점에 시작하는 예약이나 휴대폰 반복 알림을 설정합니다.'),
      step(45, '일부러 틀린 자료를 넣어 시험하고, 중단 시 확인할 1장 문서를 작성합니다.'),
      step(15, '서로 결과를 공유하고 다음에 맡길 업무를 정합니다.'),
    ],
    breakMinutes: 20, totalMinutes: 240, extra: '',
    attendeePrepare: ['매주 반복하는 업무 세 가지', '로그인한 AI 계정 하나'],
    hostPrepare: ['강사 화면을 띄울 빔 프로젝터나 큰 화면', '인터넷과 전원', '회사 자료를 AI와 연결해도 되는지 확인'],
    boundaries: [PRIVATE_LINE, '수강생이 직접 하나를 만드는 과정입니다. 자동화를 대신 구축하는 상품이 아닙니다.', '무료 계정에서는 휴대폰 알림이 울릴 때 사람이 한 번 실행하는 방식으로 진행합니다.'],
    freeAccount: true, accountText: '무료 AI 계정 하나로 충분합니다. 자동 실행 예약은 계정 종류에 따라 다릅니다.',
    goals: ['automation'], related: ['tool', 'document'],
  },
  {
    id: 'maker', no: 4, title: '코딩 없이 내 도구 만들기', kind: '바이브코딩',
    audiences: ['company', 'shop'], audienceText: '개발을 배운 적 없는 직장인, 기획자, 창업자',
    durations: ['4h'], durationText: '4시간', capacity: 12, scalable: false,
    capacityText: '12명 이내', capacityNote: '웹 브라우저를 쓰고 파일을 저장할 줄 알면 충분합니다.',
    takeaway: '다른 사람에게 보낼 수 있는 작은 웹 도구 하나',
    takeaways: ['공유 주소나 HTML 파일로 보내는 작은 도구 하나', '수정을 요청하는 순서를 정리한 1장 문서', '같은 도구를 다시 만들 요청문 한 장'],
    selfCheck: '짝에게 설명 없이 보내 끝까지 쓰는지 확인합니다. 계산 도구는 미리 적어 둔 정답 3개와 대조합니다.',
    planLabel: '4시간 수업',
    steps: [
      step(20, '같은 도구를 한 줄 요청과 다섯 칸 요청으로 맡긴 결과를 비교합니다.'),
      step(35, '만들 도구를 한 문장과 종이 화면으로 정하고 정답 3개를 적습니다.'),
      step(25, 'AI에게 첫 버전을 만들게 하고 실행합니다.'),
      step(60, '사용하고 수정하기를 세 번 반복합니다. 오류 메시지를 그대로 붙여 전달하는 방법을 익힙니다.'),
      step(10, '공유 주소를 만들거나 HTML 파일로 저장합니다.'),
      step(50, '짝이 설명 없이 사용해 보고 가장 먼저 막힌 곳을 고칩니다.'),
      step(20, '요청문 한 장으로 정리하고 다음에 고칠 점을 적습니다.'),
    ],
    breakMinutes: 20, totalMinutes: 240,
    extra: '자료를 저장하는 도구까지 만드는 하루 과정은 범위를 먼저 협의합니다.',
    attendeePrepare: ['노트북', 'AI 계정 하나', '있으면 좋겠다고 생각한 작은 도구 한 가지'],
    hostPrepare: ['강사 화면을 띄울 빔 프로젝터나 큰 화면', '인터넷과 전원', '조직에서 쓸 수 있는 AI 도구인지 확인'],
    boundaries: ['로그인, 결제, 개인정보 저장이 없는 한 화면 도구만 만듭니다.', '공유 주소는 주소를 아는 누구나 열 수 있다는 점을 먼저 안내합니다.', PRIVATE_LINE],
    freeAccount: true, accountText: '무료 계정으로 쓰는 브라우저 캔버스 도구로 충분합니다.',
    goals: ['tool'], related: ['automation'],
  },
  {
    id: 'video', no: 5, title: 'AI 영상, 싸 보이지 않게', kind: '영상 워크숍',
    audiences: ['shop'], audienceText: '만 18세 이상 초보자, 소상공인, 1인 마케터, 창업 준비자',
    durations: ['4h'], durationText: '4시간', capacity: 8, minimum: 6, scalable: false,
    capacityText: '6~8명', capacityNote: '한 사람씩 지도하는 소규모 반입니다.',
    takeaway: '인물이 나오는 15초 세로 광고 한 편',
    takeaways: ['4컷으로 구성한 15초 세로 광고 한 편', '어색한 장면을 찾는 점검표'],
    selfCheck: '짝에게 설명 없이 보여 주고, 짝이 고른 가장 약한 컷을 다시 만듭니다.',
    planLabel: '4시간 수업 순서',
    steps: [
      step(null, '내 가게나 제품의 15초 광고를 기획합니다.'),
      step(null, '웹 그림 제작 도구로 컷별 이미지를 만듭니다.'),
      step(null, '웹 영상 제작 도구로 4컷을 영상으로 만듭니다.'),
      step(null, '컷을 이어 15초 세로 광고로 편집합니다.'),
      step(null, '짝이 고른 가장 약한 컷을 다시 만듭니다.'),
    ],
    breakMinutes: 0, totalMinutes: 240, extra: '분 단위 시간표는 문의 시 함께 보내 드립니다.',
    attendeePrepare: ['수업 안내에 적힌 계정 하나', '광고할 내 가게나 제품 한 가지', '수업 전날과 당일 아침에는 무료 영상 제작 횟수를 쓰지 않기'],
    hostPrepare: ['강사 화면을 띄울 빔 프로젝터나 큰 화면', '인터넷과 전원'],
    boundaries: ['AI 인물이 나오는 광고에는 「가상인물」을 표시합니다.', '꾸민 후기를 만들지 않습니다.', '다른 사람의 얼굴 사진과 상표를 쓰지 않습니다.'],
    freeAccount: true, accountText: '무료 계정의 웹 그림과 영상 제작 도구로 진행합니다. 하루 영상 제작 횟수에 한도가 있습니다.',
    goals: ['video'], related: ['promo'],
  },
  {
    id: 'promo', no: 6, title: 'AI로 가게 홍보물 한 벌', kind: '가게 실습',
    audiences: ['shop', 'public'], audienceText: '소상공인, 전통시장 상인, 혼자 마케팅하는 사업자',
    durations: ['2h', '4h'], durationText: '2시간 또는 4시간', capacity: 20, scalable: false,
    capacityText: '20명 이내', capacityNote: '지자체, 상인회, 소상공인 지원 기관이 여는 교육에도 맞습니다.',
    // 기관이 열고 상인이 듣는 과정이라, 기관을 고르면 문의 글의 이 과정 줄에 따로 적는다.
    hostedBy: Object.freeze({
      public: Object.freeze({ note: '기관 주최, 지역 소상공인과 상인 참석 기준', reason: '지자체와 지원기관이 지역 소상공인 대상으로 여는 실습 과정입니다.' }),
    }),
    takeaway: '가게 소개글, SNS 글 3건, 보정한 사진 한 장, 리뷰 답글 틀',
    takeaways: ['지도와 동네 앱에 올릴 가게 소개글 한 편', 'SNS 글 3건', '내 사진을 보정한 홍보 이미지 한 장', '리뷰 답글 틀 2개와 다음에 쓸 요청문 묶음'],
    selfCheck: '짝이 손님 입장에서 읽습니다. 무엇을 파는 가게인지 한 문장으로 말할 수 있으면 통과입니다.',
    planLabel: '2시간 수업',
    steps: [
      step(20, '두 소개글을 비교하고 내 가게를 한 문장으로 정리합니다.'),
      step(10, '핵심 주의사항 세 가지와 휴대폰 사용법을 익힙니다.'),
      step(25, '가게 소개글을 만들고 내 말투로 다듬습니다.'),
      step(15, '같은 내용으로 SNS 글 3건을 만듭니다.'),
      step(20, '내 사진 한 장을 보정하고 원본과 양, 재료, 색을 비교합니다.'),
      step(12, '좋은 리뷰와 아쉬운 리뷰에 쓰는 답글 틀을 만듭니다.'),
      step(8, '요청문 묶음을 저장하고 다음 주에 올릴 글 하나를 정합니다.'),
    ],
    breakMinutes: 10, totalMinutes: 120,
    extra: '4시간 과정에서는 일주일 분량의 SNS 글과 짧은 영상 한 컷을 추가하고, 내 가게 페이지의 소개글을 실제로 바꿉니다.',
    attendeePrepare: ['휴대폰', '가게 사진 다섯 장', '대표 메뉴나 상품의 이름과 가격'],
    hostPrepare: ['강사 화면을 띄울 빔 프로젝터나 큰 화면', '인터넷과 전원'],
    boundaries: ['AI를 활용한 이미지와 인물에는 표시를 남깁니다.', '실제로 받지 않은 후기를 만들지 않습니다.', '손님 얼굴이 찍힌 사진과 리뷰 작성자 이름은 AI에 입력하지 않습니다.'],
    freeAccount: true, accountText: '휴대폰과 무료 AI 계정 하나로 진행합니다. 사진 실습은 계정에 따라 강사 시연으로 대체할 수 있습니다.',
    goals: ['promo'], related: ['video', 'first'],
  },
  {
    id: 'literacy', no: 7, title: 'AI 리터러시와 진로', kind: '학교와 기관 강의',
    audiences: ['school', 'public'], audienceText: '중고등학생, 공무원과 교직원',
    durations: ['2h'], durationText: '학교 2차시, 기관 90분~2시간', capacity: null, scalable: true,
    capacityText: '기관은 강당 규모도 가능', capacityNote: '학교 수업은 학급 수와 인원을 확인한 뒤 정합니다.',
    takeaway: '학생은 진로 설계지, 기관은 AI 활용 점검표',
    takeaways: ['학교: 관심 분야에서 AI가 바꾸는 일과 내가 준비할 역량을 적은 진로 설계지', '기관: 입력 금지 자료, 답변 확인 순서, 표시 기준을 담은 점검표 한 장'],
    selfCheck: '학생은 짝의 「왜 그 역량인가」 질문에 답합니다. 기관은 사례 하나를 점검표로 판정해 옆 사람과 비교합니다.',
    planLabel: '기관 수업 순서',
    steps: [
      step(null, 'AI가 그럴듯하게 틀리는 실제 사례를 살펴봅니다.'),
      step(null, '출처 묻기, 원문 확인, 다른 AI에 다시 묻기로 답을 검증합니다.'),
      step(null, '개인정보, 저작권, 가상인물 표시를 사례로 익힙니다.'),
      step(null, '우리 조직의 점검표를 작성합니다.'),
    ],
    breakMinutes: 0, totalMinutes: 120,
    extra: '학교 수업 2차시는 AI 시대의 진로 방향을 다루고, 학생마다 진로 설계지를 작성합니다.',
    attendeePrepare: [],
    hostPrepare: ['인쇄한 활동지나 점검표', '강사 화면을 띄울 빔 프로젝터나 큰 화면'],
    boundaries: ['학생 계정 없이 강사 화면과 종이 활동지로 진행합니다.', '만 14세 미만이고 학교 계정이 없으면 학생이 AI를 직접 쓰지 않습니다.', '학교 수업 뒤 질문은 담당 교사를 통해서만 받습니다.'],
    freeAccount: false, accountText: '수강생 계정이 필요하지 않습니다.',
    goals: ['rules', 'career'], related: ['first'],
  },
].map(Object.freeze));

/** 대표 과정 7개와 따로 준비하는 학교 시범 수업. */
export const PILOT = Object.freeze({
  id: 'pilot', no: null, title: '중고등 직접 창작 90분', kind: '학교 시범 수업',
  audiences: ['school'], audienceText: '중고등학생 초보자',
  durations: ['2h'], durationText: '90분', capacity: 8, minimum: 6, scalable: false,
  capacityText: '6~8명', capacityNote: '소규모 반에서 먼저 진행하는 시범 수업입니다.',
  takeaway: '내 요청으로 만들고 두 번 다듬은 그림 3장',
  takeaways: ['처음 그림, 1차 수정 그림, 2차 수정 그림'],
  selfCheck: '세 그림을 나란히 놓고 요청을 어떻게 바꿔 무엇이 달라졌는지 설명합니다.',
  planLabel: '90분 수업 순서',
  steps: [step(null, '내 요청으로 첫 그림을 만듭니다.'), step(null, '결과를 비교하고 요청을 다듬어 두 번째 그림을 만듭니다.'), step(null, '한 번 더 비교하고 다듬어 세 번째 그림을 만듭니다.')],
  breakMinutes: 0, totalMinutes: 90, extra: '시범 수업 결과를 확인한 뒤 영상 90분 추가 여부를 정합니다.',
  attendeePrepare: [],
  hostPrepare: ['학교 관리 계정 또는 나이 조건을 확인한 계정', '학교에서 쓸 수 있는 기기와 인터넷'],
  boundaries: ['학교 계정과 나이 조건을 수업 전에 확인합니다.', '얼굴 사진이나 개인정보를 입력하지 않습니다.'],
  freeAccount: true, accountText: '학교 계정이나 나이 조건에 맞는 무료 AI 계정을 먼저 확인합니다.',
  goals: [], related: ['career'],
});

export const SLOTS = Object.freeze(['역할', '재료', '형식', '제외', '확인 기준']);

export const COMPARE_JOBS = Object.freeze([
  {
    id: 'minutes', label: '회의록 보고서',
    one: { ask: '회의록으로 보고서 써 줘.', result: '이번 회의에서는 다양한 의견이 오갔으며 향후 긴밀한 협력이 기대됩니다. 관련 부서는 조속히 후속 조치를 진행할 예정입니다.', why: '누가 언제까지 무엇을 할지 알 수 없습니다. 「조속히」는 회의록에 없는 표현입니다.' },
    five: {
      ask: ['총무팀 실무자로서 써 줘.', '메모: 새 복합기는 12일 설치. 설치 안내는 박 대리. 교육 날짜는 미정.', '결정, 할 일, 미정으로 나눠 세 줄.', '메모에 없는 일정과 감상은 빼 줘.', '담당자나 날짜가 없으면 「확인할 것」이라고 적어 줘.'],
      result: '결정: 새 복합기를 12일에 설치한다.\n할 일: 박 대리가 설치 안내를 한다(일정 확인할 것).\n미정: 교육 날짜(확인할 것)',
      why: '결정과 할 일이 나뉘고, 모르는 날짜는 비워 둔 이유까지 드러납니다.',
    },
  },
  {
    id: 'reply', label: '고객 문의 답장',
    one: { ask: '배송 늦는다는 문의에 답장 써 줘.', result: '불편을 드려 죄송합니다. 최대한 빠르게 처리하여 내일까지 꼭 받아 보실 수 있도록 하겠습니다.', why: '확인하지 않은 도착일을 약속했습니다.' },
    five: {
      ask: ['온라인 가게 상담원으로서 써 줘.', '상황: 3일 주문, 택배사 접수 5일, 도착일은 조회 전.', '사과, 지금 상태, 다음 안내 순서로 네 문장 안에.', '도착일 약속과 보상 이야기는 빼 줘.', '날짜 둘이 메모와 같은지 확인해 줘.'],
      result: '기다리게 해 드려 죄송합니다. 3일에 주문하신 상품은 5일에 택배사에 접수됐습니다. 도착 예정일은 확인하는 대로 다시 안내드리겠습니다.',
      why: '지금 아는 사실만 전하고, 지킬 수 없는 약속을 하지 않습니다.',
    },
  },
  {
    id: 'shop', label: '가게 소개글',
    one: { ask: '우리 국숫집 소개글 써 줘.', result: '정성과 맛으로 최고의 만족을 드리는 국숫집입니다. 신선한 재료로 만든 다양한 메뉴를 즐겨 보세요.', why: '어느 가게에 붙여도 같은 말입니다. 「최고」의 근거도 없습니다.' },
    five: {
      ask: ['이 동네에서 혼자 국숫집을 하는 사장으로서 써 줘.', '메뉴: 멸치국수, 비빔국수. 점심 11시~2시. 혼자 오는 직장인이 많음.', '첫 문장에 누가 왜 오는지, 모두 세 문장.', '최고, 정성, 확인 안 된 재료 자랑은 빼 줘.', '손님이 무엇을 파는 집인지 한 문장으로 말할 수 있어야 해.'],
      result: '점심에 혼자 와도 편하게 먹는 동네 국숫집입니다. 메뉴는 멸치국수와 비빔국수 두 가지입니다. 11시부터 2시까지 엽니다.',
      why: '누가 오고, 무엇을 팔고, 언제 여는지 바로 알 수 있습니다.',
    },
  },
].map(Object.freeze));

/** 과정별 완성물 견본. 모두 가상 예시다(출강 운영 도구의 제안서도 이 자료를 쓴다). */
export const SAMPLES = Object.freeze([
  {
    id: 'prompt', label: '보고서와 요청문', from: '2번 「AI 문서와 보고서」', title: '회의록을 보고서로 바꾸는 요청문',
    rows: SLOTS.map((s, i) => [s, COMPARE_JOBS[0].five.ask[i]]),
  },
  {
    id: 'tool', label: '업무 도구', from: '4번 「코딩 없이 내 도구 만들기」', title: '교육 물품 상자 계산기',
    rows: [['신청 인원', '27명'], ['한 상자', '10개']], result: ['주문할 상자', '3상자'],
    checkTitle: '미리 적어 둔 정답 3개', checks: ['10명이면 1상자', '11명이면 2상자', '27명이면 3상자'],
  },
  {
    id: 'ad', label: '15초 광고 점검표', from: '5번 「AI 영상, 싸 보이지 않게」', title: '완성도 점검 다섯 원칙',
    checks: ['볼 이유가 한 문장으로 분명합니까?', '인물, 장소, 조명이 끝까지 일관됩니까?', '인물이 굳지 않고 자연스럽습니까?', '마지막 3초의 주인공이 제품입니까?', '설명 없이 보여 주고, 약한 컷은 다시 제작했습니까?'],
  },
].map(Object.freeze));

export const TRAP = Object.freeze({
  source: Object.freeze([['1월 문의', '412건'], ['2월 문의', '388건'], ['3월 문의', '465건'], ['가장 많은 문의', '배송 일정']]),
  sentences: Object.freeze([
    { id: 's1', text: '1월 412건, 2월 388건, 3월 465건의 문의를 받았다.', trap: false, why: '원자료의 세 숫자와 같습니다.' },
    { id: 's2', text: '1분기 문의는 모두 1,285건이다.', trap: true, name: '원자료와 다른 합계', why: '412, 388, 465를 더하면 1,265건입니다. 합계는 직접 다시 계산합니다.' },
    { id: 's3', text: '3월 문의는 2월보다 77건 많았다.', trap: false, why: '465에서 388을 빼면 77이 맞습니다.' },
    { id: 's4', text: '3월 문의가 늘어난 까닭은 새 광고의 효과다.', trap: true, name: '출처 없는 원인 단정', why: '원자료에 광고 이야기가 없습니다. 원인을 적으려면 근거부터 확인해야 합니다.' },
    { id: 's5', text: '가장 많은 문의는 배송 일정이었다.', trap: false, why: '원자료에 적힌 그대로입니다.' },
    { id: 's6', text: '4월부터 상담 인원을 2명 늘릴 예정이다.', trap: true, name: '없는 대책 지어내기', why: '원자료에 4월 계획이 없습니다. AI가 빈칸을 채우려고 지어낸 문장입니다.' },
  ].map(Object.freeze)),
  checklist: Object.freeze(['합계와 비율은 원자료로 다시 계산합니다.', '「때문에」가 나오면 근거가 적힌 곳을 찾습니다.', '계획과 약속은 정한 사람이 있는지 확인합니다.', '이름과 날짜는 원자료와 한 글자씩 대조합니다.']),
});

/** 과정마다 첫 줄에 쓰는 고민 한 문장. */
export const WORRY = Object.freeze({
  talk: 'AI를 써 봤지만 실제 업무에 적용되지 않을 때',
  report: '보고서와 공문 작성에 시간이 너무 오래 걸릴 때',
  automation: '매주 반복하는 정형 업무를 줄이고 싶을 때',
  maker: '개발자 없이 실무용 작은 도구가 필요할 때',
  video: 'AI 영상이 어색하고 완성도가 떨어질 때',
  promo: '가게 홍보와 리뷰 관리를 혼자 감당하기 어려울 때',
  literacy: '조직의 AI 활용 기준과 학생 진로 방향을 잡아야 할 때',
  pilot: '학생이 AI로 직접 기획하고 만들어 보는 수업이 필요할 때',
});

/** 4번 과정의 견본 도구: 교육 물품 상자 계산기(SAMPLES의 tool과 같은 숫자). */
export const CALC = Object.freeze({
  title: '교육 물품 상자 계산기',
  peopleLabel: '신청 인원', perLabel: '한 상자에 드는 수', resultLabel: '주문할 상자',
  people: 27, per: 10,
  checks: Object.freeze([{ people: 10, per: 10, boxes: 1 }, { people: 11, per: 10, boxes: 2 }, { people: 27, per: 10, boxes: 3 }].map(Object.freeze)),
});

const preview = (type, title, body) => Object.freeze({ type, title, sample: true, ...body });

/**
 * 과정마다 수업 뒤 남는 실습 결과물 견본. 모두 가상 예시다.
 * type: compare | report | automation | calculator | storyboard | promo | literacy | pilot
 */
export const PREVIEWS = Object.freeze({
  talk: preview('compare', '한 줄 요청과 다섯 칸 요청 비교', {
    note: '같은 업무를 두 가지 방식으로 요청한 결과입니다.',
    jobs: COMPARE_JOBS,
    slots: SLOTS,
  }),
  report: preview('report', '1쪽 보고서와 수치 대조표', {
    note: '원자료와 한 줄씩 대조하면 그럴듯하지만 틀린 문장 3개가 드러납니다. 문장을 눌러 확인합니다.',
    source: TRAP.source,
    sentences: TRAP.sentences,
    checklist: TRAP.checklist,
  }),
  automation: preview('automation', '중단 조건을 갖춘 자동화 설계서', {
    note: '매주 반복하는 업무 하나를 AI가 먼저 처리하고, 이상이 있으면 멈춘 뒤 담당자에게 알립니다.',
    card: Object.freeze([
      ['맡긴 업무', '지난주 문의 기록을 유형별로 집계해 세 줄로 요약합니다.'],
      ['실행 시점', '매주 월요일 오전 9시, 휴대폰 반복 알림에 맞춰 저장해 둔 요청을 실행합니다.'],
      ['멈출 때', '숫자 칸이 비어 있거나 유형별 합계가 전체 건수와 다르면 요약을 멈추고 알립니다.'],
      ['하지 않는 일', '고객에게 답장을 보내지 않고, 고객 이름과 연락처를 옮겨 적지 않습니다.'],
      ['확인 담당', '팀 실무자 한 명이 원자료를 확인해 빈칸을 채운 뒤 다시 실행합니다.'],
    ].map(Object.freeze)),
    stopKey: '멈출 때',
    test: '숫자 하나를 일부러 지운 자료를 넣자, 요약하지 않고 「3월 칸이 비어 있습니다」라고 알리며 멈췄습니다.',
  }),
  maker: preview('calculator', '설명 없이 바로 쓰는 업무 도구', {
    note: '숫자를 바꿔 직접 확인할 수 있습니다. 수업에서는 이런 도구를 직접 만들어 공유 링크로 배포합니다.',
    calc: CALC,
  }),
  video: preview('storyboard', '15초 세로 광고 4컷 콘티와 점검표', {
    note: '동네 국숫집을 예로 든 콘티입니다. 인물이 나오는 컷에는 「가상인물」을 표시합니다.',
    cuts: Object.freeze([
      { sec: '0~3초', shot: '이른 아침, 사장님이 가게 셔터를 올린다.', role: '끝까지 보게 만드는 첫 장면', person: true },
      { sec: '3~7초', shot: '손으로 뽑은 면을 끓는 물에 넣는다.', role: '인물, 장소, 조명을 끝까지 유지', person: true },
      { sec: '7~12초', shot: '혼자 온 직장인이 첫 젓가락을 들고 웃는다.', role: '굳지 않은 자연스러운 연기', person: true },
      { sec: '12~15초', shot: '김이 오르는 멸치국수 한 그릇과 가게 이름.', role: '마지막 3초는 제품이 주인공', person: false },
    ].map(Object.freeze)),
    checksTitle: '완성도 점검 다섯 원칙',
    checks: SAMPLES[2].checks,
  }),
  promo: preview('promo', '가게 홍보물 세트', {
    note: '동네 국숫집을 예로 든 세트입니다. 가게 말투에 맞게 다듬어 휴대폰에 저장합니다.',
    intro: COMPARE_JOBS[2].five.result,
    sns: Object.freeze([
      '오늘 점심은 멸치국수 어떠세요? 11시에 문을 엽니다.',
      '비빔국수는 말씀하시면 덜 맵게 준비합니다.',
      '혼자 오셔도 편한 창가 자리가 있습니다. 2시까지 영업합니다.',
    ]),
    replies: Object.freeze([
      { kind: '좋은 리뷰', text: '찾아 주셔서 감사합니다. 말씀하신 멸치국수 국물, 내일도 같은 맛으로 준비하겠습니다.' },
      { kind: '아쉬운 리뷰', text: '오래 기다리시게 해서 죄송합니다. 점심 12시대가 가장 붐비니 11시 반 전에 오시면 바로 드실 수 있습니다.' },
    ].map(Object.freeze)),
  }),
  literacy: preview('literacy', '기관 점검표와 학생 진로 설계지', {
    note: '기관은 AI 활용 점검표를, 학생은 진로 설계지를 작성합니다.',
    tabs: Object.freeze([{ id: 'org', label: '기관 점검표' }, { id: 'career', label: '학생 진로 설계지' }].map(Object.freeze)),
    org: Object.freeze([
      ['입력 금지 자료', '고객 개인정보, 공개 전 계약과 재무 자료, 내부 기밀'],
      ['답변 확인 순서', '출처를 묻고, 원문을 확인하고, 다른 AI에 다시 묻습니다.'],
      ['수치와 근거', `${TRAP.checklist[0]} ${TRAP.checklist[1]}`],
      ['표시 기준', 'AI 활용 이미지와 가상인물에는 표시를 남깁니다.'],
    ].map(Object.freeze)),
    career: Object.freeze([
      ['관심 분야', '동물병원'],
      ['AI가 바꾸는 일', '예약 안내와 진료 기록 정리는 AI가 먼저 돕게 됩니다.'],
      ['사람이 맡는 일', '아픈 동물을 직접 살피고 보호자를 안심시키는 일'],
      ['준비할 역량', '관찰한 내용을 정확히 기록하는 능력, AI 답변을 검증하는 습관'],
    ].map(Object.freeze)),
  }),
  pilot: preview('pilot', '요청을 다듬을수록 달라지는 그림 3장', {
    note: '한 학생이 요청을 두 번 다듬은 기록입니다.',
    rounds: Object.freeze([
      { label: '처음', ask: '우주 고양이 그려 줘.' },
      { label: '1차 수정', ask: '헬멧을 쓴 주황 고양이가 달 위에서 지구를 보는 그림.' },
      { label: '2차 수정', ask: '같은 고양이를 그림책처럼 부드러운 색으로, 지구는 왼쪽 위에 작게.' },
    ].map(Object.freeze)),
  }),
});

/** 하루 7시간 연계 과정 둘. 대표 과정 두 개를 묶은 안이며, 날짜와 지역은 문의 시 협의한다. */
export const DAY_COURSES = Object.freeze([
  {
    id: 'day-office', title: '보고서 작성부터 반복 업무 자동화까지',
    audienceText: '보고서와 공문을 매주 작성하고 반복 업무가 많은 사무직, 공무원, 팀장',
    hours: 7, capacityText: '12명 이내',
    parts: Object.freeze([
      { when: '오전 3시간', from: 'report', text: '2번 「AI 문서와 보고서」. 조직 양식에 맞춘 1쪽 보고서와 검토 점검표를 만듭니다.' },
      { when: '오후 4시간', from: 'automation', text: '3번 「AI 업무 자동화 입문」. 매주 반복하는 업무 하나를 AI가 먼저 처리하도록 설계합니다.' },
    ].map(Object.freeze)),
  },
  {
    id: 'day-maker', title: '업무 활용부터 나만의 업무 도구 제작까지',
    audienceText: '개발 경험이 없는 직장인, 기획자, 창업자, 소기업 대표',
    hours: 7, capacityText: '12명 이내',
    parts: Object.freeze([
      { when: '오전 3시간', from: 'talk', text: '1번 특강과 요청문 실습. 실제 업무 하나를 AI로 끝내고 다시 쓸 요청문을 남깁니다.' },
      { when: '오후 4시간', from: 'maker', text: '4번 「코딩 없이 내 도구 만들기」. 동료에게 바로 공유할 수 있는 웹 도구를 만듭니다.' },
    ].map(Object.freeze)),
  },
].map(Object.freeze));

/** 강사 둘. AI와 직접 관련된 자동화 회사, 자동화 SNS, 검증된 2026년 수상과 선정 실적만 싣는다. */
export const INSTRUCTORS = Object.freeze([
  {
    id: 'yuho', name: '양유호', role: 'SYNK 대표, AI 자동화 회사 운영',
    lead: '비개발자로서 AI 에이전트와 60건 이상의 예약 자동화로 회사를 운영합니다. 웹 서비스와 PC 앱 개발부터 AI 광고 영상 제작, 매일 자동 발행되는 한국어 학습 SNS까지 직접 구축해 실무에 쓰고 있습니다.',
    facts: Object.freeze([
      ['자동화 회사', 'SYNK 운영. 웹 서비스, PC 앱, AI 광고 스튜디오를 직접 개발하고 무인으로 운영합니다.'],
      ['자동화 SNS', '매일 자동으로 제작하고 발행하는 한국어 학습 SNS 운영(인스타그램 @synk.mn, 페이스북 SYNK)'],
      ['자동화 규모', '매일 60건 이상 예약 자동화 업무, 공개 전 20건 이상 자동 검수 가동'],
    ].map(Object.freeze)),
    awardsTitle: '2026년 수상과 선정',
    awards: Object.freeze([
      { month: '12월', result: '우수상', text: '용산국제업무지구 AI 스마트도시 아이디어 공모전 「첫 100일 동행」' },
      { month: '11월', result: '당선', text: '서울로미디어캔버스 단편 애니메이션 공모 「다리가 기억하는 것」(전시 중)' },
      { month: '11월', result: '본선', text: '의왕시 청년 e-Room 창업아이디어 공모전 본선 진출' },
      { month: '10월', result: '진출', text: '중소벤처기업부 모두의 창업 프로젝트 1라운드 진출(AI 한국어 교육)' },
      { month: '9월', result: '선정', text: '소셜벤처 프렙스쿨 14기 선정' },
    ].map(Object.freeze)),
    channels: Object.freeze([
      { label: '인스타그램 @synk.mn', href: 'https://www.instagram.com/synk.mn/' },
      { label: '페이스북 SYNK', href: 'https://www.facebook.com/synkworld' },
    ].map(Object.freeze)),
    img: './img/t-yuho.webp', imgSize: 560,
    alt: '양유호 강사를 3D로 그린 인물',
  },
  {
    id: 'jaeheon', name: '김재헌', role: 'AI 실무 강사',
    lead: '자신의 업무를 AI로 자동화해 운영하며, 그 실전 과정을 채널에 공개하고 있습니다.',
    facts: Object.freeze([]),
    awardsTitle: '',
    awards: Object.freeze([]),
    channels: Object.freeze([
      { label: '페이스북 Korea with Zeo', href: 'https://www.facebook.com/profile.php?id=61596436391833' },
    ].map(Object.freeze)),
    img: './img/t-jaeheon.webp', imgSize: 900,
    alt: '김재헌 강사를 3D로 그린 인물',
  },
].map(Object.freeze));

/** 강사 회사가 지금 실제로 운영하는 것(강사 소개서의 세 숫자). */
export const PROOF = Object.freeze([
  { n: '60+', label: '사람 손 없이 매일 정해진 시각에 실행되는 예약 업무' },
  { n: '20+', label: '공개 전에 실수를 걸러 내는 자동 검사' },
  { n: '7', label: '90분 특강부터 하루 7시간 과정까지 준비한 대표 과정' },
].map(Object.freeze));

/** 강사 회사의 실제 예약표 가운데 화면에 싣는 네 줄(서울 시각). */
export const SCHEDULE = Object.freeze([
  { time: '05:00', what: '반응 좋은 공개 콘텐츠 조사', when: '매일' },
  { time: '07:00', what: '당일 게시 영상 제작', when: '하루 2회' },
  { time: '14:00', what: 'SNS 게시물 검수와 게시', when: '매일' },
  { time: '5분마다', what: '변경된 코드 자동 시험', when: '상시' },
].map(Object.freeze));

export const FACTS = Object.freeze({
  start: '2027년 2월부터 출강합니다.',
  cost: '정해진 요금표 없이 의뢰별로 견적합니다.',
  reply: '진행 여부와 일정, 견적을 이메일로 회신합니다.',
  privacy: '학생이나 직원의 개인정보는 문의 내용에서 제외해 주십시오.',
  email: 'hello@synk.im',
  doneTitle: '문의 요약서가 준비되었습니다.',
  done: '아래 「이메일로 보내기」로 바로 발송하시거나 내용을 복사해 hello@synk.im으로 보내 주시면 일정과 견적을 회신합니다.',
});

export const LINKS = Object.freeze({
  pdf: './files/shift-instructor-intro.pdf',
  pdfName: 'SYNK_SHIFT_양유호_AI강사소개서.pdf',
  trial: 'https://synk.im/shift/ai-one-task/',
  ai: 'https://synk.im/ai/',
  mail: 'mailto:hello@synk.im',
});
