// PATH 초기 프론트 콘텐츠. 모든 기회(OPPORTUNITIES)는 데모 예시이며 실재 기관·공고가 아닙니다.
// 금액·마감·체류자격 조건은 의도적으로 포함하지 않습니다.

export const GOALS = [
  {
    id: 'study',
    label: { ko: '해외에서 한국 유학 준비', en: 'Preparing for Korea from abroad' },
    description: { ko: '학교, 유학', en: 'Schools, study abroad' },
    homeTitle: { ko: '과정을 비교하고 지원 자료를 준비합니다', en: 'Compare programs and prepare your application' },
    note: { ko: '학교와 과정을 비교하고 지원 서류와 문의할 질문을 정리하는 화면으로 시작합니다.', en: 'Start by comparing schools and programs, then organize documents and questions.' },
    steps: [
      { ko: '대학이 공개한 모집요강으로 과정을 비교합니다.', en: 'Compare programs using the guides universities publish.' },
      { ko: '선택한 과정의 지원 서류를 하나씩 챙깁니다.', en: 'Gather the application documents your program asks for, one by one.' },
      { ko: '접수와 발표, 일정은 학교 공식 창구에서 직접 확인합니다.', en: 'Check applications, results and next dates on the school’s official channels yourself.' }
    ],
    homeAction: { ko: '과정 비교하기', en: 'Compare programs' },
    defaultLocation: 'abroad',
    interests: [
      { id: 'school', label: { ko: '학교·과정 고르기', en: 'Choosing a school or program' } },
      { id: 'scholarship', label: { ko: '장학 정보', en: 'Scholarships' } },
      { id: 'language', label: { ko: '한국어 준비', en: 'Korean language prep' } },
      { id: 'documents', label: { ko: '지원 서류 정리', en: 'Organizing application documents' } }
    ]
  },
  {
    id: 'student',
    label: { ko: '한국에서 유학 중', en: 'Studying in Korea now' },
    description: { ko: '생활, 졸업', en: 'Campus life, graduation' },
    homeTitle: { ko: '학교생활과 졸업 이후를 함께 준비합니다', en: 'Plan campus life and what comes after graduation' },
    note: { ko: '학교생활과 졸업 후 진로를 함께 설계하는 화면으로 시작합니다.', en: 'Start with campus life and what comes after graduation.' },
    steps: [
      { ko: '학교생활과 졸업 준비 예시를 둘러봅니다.', en: 'Browse campus life and graduation examples.' },
      { ko: '남은 학기 계획과 문의할 질문을 정리합니다.', en: 'Write your remaining-term plan and questions.' },
      { ko: '직접 확인하고 실제 요건은 소속 학교에서 다시 확인합니다.', en: 'Review it yourself and confirm requirements with your school.' }
    ],
    homeAction: { ko: '준비할 것 고르기', en: 'Pick what to prepare' },
    defaultLocation: 'korea',
    interests: [
      { id: 'campus', label: { ko: '학교생활 적응', en: 'Settling into campus life' } },
      { id: 'graduation', label: { ko: '졸업 준비', en: 'Graduation planning' } },
      { id: 'career', label: { ko: '진로 탐색', en: 'Exploring career paths' } },
      { id: 'parttime', label: { ko: '학업과 일 병행 고민', en: 'Balancing study and work' } }
    ]
  },
  {
    id: 'job',
    label: { ko: '취업 준비 중', en: 'Preparing for a job' },
    description: { ko: '공고, 지원, 면접', en: 'Postings, applications, interviews' },
    homeTitle: { ko: '공고를 비교하고 지원 자료를 준비합니다', en: 'Compare postings and prepare your application' },
    note: { ko: '채용 공고와 연습 예시를 비교하고 나만의 언어로 지원 자료를 정리하는 화면으로 시작합니다.', en: 'Start by comparing postings and practice examples, then prepare your materials in your own words.' },
    steps: [
      { ko: '채용 공고와 연습 예시를 구분해 비교합니다.', en: 'Browse real postings and practice examples, clearly labeled.' },
      { ko: '나만의 언어로 답변 초안을 작성합니다.', en: 'Draft your answers in your own words.' },
      { ko: '직접 검토한 뒤 실제 제출은 공식 경로로 진행합니다.', en: 'Review it yourself; submit only through official channels.' }
    ],
    homeAction: { ko: '공고 비교하기', en: 'Compare postings' },
    defaultLocation: 'unknown',
    interests: [
      { id: 'resume', label: { ko: '이력서 정리', en: 'Resume' } },
      { id: 'interview', label: { ko: '면접 연습', en: 'Interview practice' } },
      { id: 'compare', label: { ko: '공고 조건 비교', en: 'Comparing postings' } },
      { id: 'korean', label: { ko: '업무 한국어', en: 'Workplace Korean' } }
    ]
  }
];

export const OPPORTUNITIES = [
  {
    id: 'demo-study-a',
    goal: 'study',
    title: { ko: '예시대학A · 학부 과정', en: 'Example University A · Undergraduate' },
    summary: { ko: '학부 과정을 가정한 데모 예시입니다. 실제 모집 요강은 학교 공식 안내에서 확인하세요.', en: 'A demo example of an undergraduate program. Check the school’s official guide for real admission details.' },
    source: 'demo',
    requirements: [
      { ko: '지원하려는 이유를 내 말로 정리', en: 'Put your reason for applying in your own words' },
      { ko: '지금까지의 학업 경험 정리', en: 'Summarize your academic background' },
      { ko: '확인이 필요한 질문 목록 만들기', en: 'List questions you still need to confirm' }
    ],
    prompt: { ko: '이 과정을 고려하는 이유와 지금까지의 학업 경험을 적어 보세요.', en: 'Write why you are considering this program and your academic experience so far.' }
  },
  {
    id: 'demo-study-b',
    goal: 'study',
    title: { ko: '예시대학B · 어학 과정', en: 'Example University B · Language program' },
    summary: { ko: '한국어 어학 과정을 가정한 데모 예시입니다. 기간과 비용은 표시하지 않습니다.', en: 'A demo example of a Korean language program. Duration and costs are not shown.' },
    source: 'demo',
    requirements: [
      { ko: '현재 한국어 수준을 솔직하게 기록', en: 'Note your current Korean level honestly' },
      { ko: '어학 과정 이후 계획 정리', en: 'Outline your plan after the language program' }
    ],
    prompt: { ko: '지금 한국어 수준과 어학 과정 이후의 계획을 적어 보세요.', en: 'Describe your current Korean level and your plan after the program.' }
  },
  {
    id: 'demo-student-a',
    goal: 'student',
    title: { ko: '예시 졸업 준비 점검', en: 'Example graduation checklist' },
    summary: { ko: '졸업 전에 스스로 점검할 항목을 정리하는 데모 예시입니다. 실제 요건은 소속 학교에 확인하세요.', en: 'A demo checklist for reviewing before graduation. Confirm real requirements with your school.' },
    source: 'demo',
    requirements: [
      { ko: '남은 학기와 이수 상황을 내 기록으로 정리', en: 'Record your remaining terms and credits yourself' },
      { ko: '학과 사무실에 물어볼 질문 적기', en: 'Write questions for your department office' }
    ],
    prompt: { ko: '남은 학기 계획과 학교에 확인할 질문을 적어 보세요.', en: 'Write your plan for the remaining terms and questions for your school.' }
  },
  {
    id: 'demo-student-b',
    goal: 'student',
    title: { ko: '예시 진로 탐색 노트', en: 'Example career exploration note' },
    summary: { ko: '졸업 후 진로를 생각해 보는 데모 예시입니다. 특정 기관이나 프로그램이 아닙니다.', en: 'A demo note for thinking about life after graduation. Not a specific organization or program.' },
    source: 'demo',
    requirements: [
      { ko: '관심 분야 두세 가지 적기', en: 'List two or three fields of interest' },
      { ko: '관련 수업·활동 경험 정리', en: 'Summarize related classes or activities' }
    ],
    prompt: { ko: '관심 있는 분야와 관련된 수업이나 활동 경험을 적어 보세요.', en: 'Write fields you are interested in and related classes or activities.' }
  },
  {
    id: 'demo-job-a',
    goal: 'job',
    title: { ko: '예시공고A · 사무 지원 직무', en: 'Example Posting A · Office support role' },
    summary: { ko: '사무 지원 직무를 가정한 데모 공고입니다. 급여·마감·자격 조건은 포함하지 않습니다.', en: 'A demo posting for an office support role. No pay, deadline, or eligibility conditions included.' },
    source: 'demo',
    requirements: [
      { ko: '직무와 관련된 경험 한 가지 구체적으로 적기', en: 'Describe one relevant experience in detail' },
      { ko: '지원 동기 짧게 정리', en: 'Summarize your motivation briefly' }
    ],
    prompt: { ko: '이 직무와 관련된 경험 하나와 지원 동기를 적어 보세요.', en: 'Write one related experience and why you want this role.' }
  },
  {
    id: 'demo-job-b',
    goal: 'job',
    title: { ko: '예시공고B · 돌봄 서비스 직무', en: 'Example Posting B · Care service role' },
    summary: { ko: '돌봄 서비스 직무를 가정한 데모 공고입니다. 실제 채용 조건은 공식 공고에서 확인하세요.', en: 'A demo posting for a care service role. Check official postings for real hiring conditions.' },
    source: 'demo',
    requirements: [
      { ko: '사람을 돕거나 돌본 경험 정리', en: 'Summarize experience helping or caring for people' },
      { ko: '어려웠던 상황과 대처 방법 적기', en: 'Describe a difficult situation and how you handled it' }
    ],
    prompt: { ko: '누군가를 돕거나 돌본 경험과 어려웠던 순간의 대처를 적어 보세요.', en: 'Write about helping or caring for someone and how you handled a hard moment.' }
  }
];

export const OFFICIAL_LINKS = [
  {
    id: 'study-in-korea',
    goal: 'study',
    title: { ko: 'Study in Korea', en: 'Study in Korea' },
    summary: { ko: '한국 유학 공식 안내 사이트입니다. 세부 조건은 원문에서 직접 확인하세요.', en: 'Official guide to studying in Korea. Check details on the original site.' },
    source: 'official',
    url: 'https://www.studyinkorea.go.kr/',
    checkedAt: '2026-12-09',
    summaryOnly: true
  },
  {
    id: 'work24',
    goal: 'job',
    title: { ko: '고용24', en: 'Work24' },
    summary: { ko: '고용·채용 관련 공공 서비스입니다. PATH와 연동되어 있지 않습니다.', en: 'Public employment service. Not connected to PATH.' },
    source: 'official',
    url: 'https://www.work24.go.kr/',
    checkedAt: '2026-12-09',
    summaryOnly: true
  },
  {
    id: 'hikorea',
    goal: null,
    title: { ko: '하이코리아', en: 'HiKorea' },
    summary: { ko: '외국인 체류 관련 공공 안내입니다. 본인 상황은 원문과 공식 문의로 확인하세요.', en: 'Public information on stay in Korea for foreign nationals. Confirm your case via the original source and official inquiry.' },
    source: 'official',
    url: 'https://www.hikorea.go.kr/',
    checkedAt: '2026-12-09',
    summaryOnly: true
  }
];

// 완성된 PATH 실사 체험과 별도 페이지 목록. 모두 별도 페이지이고 이 앱의 저장 내용과 분리된다.
const SEPARATE = { ko: '별도 페이지에서 열립니다. 이 앱의 저장 내용과 분리됩니다.', en: 'Opens as a separate page. Kept apart from this app’s saved data.' };
export const EXISTING_TOOLS = [
  {
    id: 'vr-hub',
    title: { ko: '일터 실사 VR 로비와 표현 수첩', en: 'Live VR workplace lobby and phrasebook' },
    summary: { ko: '일곱 실사 일터와 요양보호사 면접 연습, 체험 장면 음성 표현 수첩을 한곳에서 엽니다.', en: 'Open all seven live-action workplaces, care interview practice and the scene-voiced phrasebook in one lobby.' },
    url: 'https://synk.im/path/vr/'
  },
  {
    id: 'workday-vr',
    title: { ko: '호텔 프런트 실사 VR', en: 'Hotel front desk live VR' },
    summary: { ko: '5성급 서울 호텔 로비에서 손님 세 분을 직접 말로 응대합니다.', en: 'Greet three guests by voice in the lobby of a five-star Seoul hotel.' },
    url: 'https://synk.im/path/workday/'
  },
  {
    id: 'trade-vr',
    title: { ko: '해외영업과 무역 실사 VR', en: 'Overseas sales and trade live VR' },
    summary: { ko: '서울 강남 무역 사무실에서 바이어 응대와 발주 상황을 체험합니다.', en: 'Handle buyers and purchase orders in a trading office in Gangnam, Seoul.' },
    url: 'https://synk.im/path/trade/'
  },
  {
    id: 'medical-vr',
    title: { ko: '의료 코디네이터 실사 VR', en: 'Medical coordinator live VR' },
    summary: { ko: '서울 강남 국제진료실에서 외국인 환자 접수와 차트 확인, 통역 연결을 체험합니다.', en: 'Check in international patients, confirm charts and coordinate interpretation at a Gangnam clinic.' },
    url: 'https://synk.im/path/medical/'
  },
  {
    id: 'kbeauty-vr',
    title: { ko: 'K-뷰티 어드바이저 실사 VR', en: 'K-Beauty advisor live VR' },
    summary: { ko: '서울 성수 플래그십 스토어에서 피부 성분 상담과 면세 처리를 직접 말로 응대합니다.', en: 'Consult on skincare ingredients and handle tax-free checkout in a Seongsu flagship store.' },
    url: 'https://synk.im/path/kbeauty/'
  },
  {
    id: 'cafe-vr',
    title: { ko: '카페 바리스타 실사 VR', en: 'Cafe barista live VR' },
    summary: { ko: '서울 연남동 스페셜티 로스터리에서 알레르기 확인과 원두 주문을 말로 응대합니다.', en: 'Handle milk allergy swaps, missing order recovery and coffee bean orders at a Yeonnam-dong roastery.' },
    url: 'https://synk.im/path/cafe/'
  },
  {
    id: 'startup-vr',
    title: { ko: 'IT 스타트업 오피스 실사 VR', en: 'IT startup office live VR' },
    summary: { ko: '서울 성수 프로덕트 스튜디오에서 스탠드업 확인과 배포 직전 오류 대응, 시연 준비를 말로 협업합니다.', en: 'Coordinate standup specs, pre-release bug holds and partner demo prep at a Seongsu tech studio.' },
    url: 'https://synk.im/path/startup/'
  },
  {
    id: 'airport-vr',
    title: { ko: '인천공항 체크인 실사 VR', en: 'Incheon Airport check-in live VR' },
    summary: { ko: '인천공항 제2여객터미널 카운터에서 보조배터리 안전 확인과 환승 누락 수습, VIP 탑승 수속을 말로 응대합니다.', en: 'Handle power-bank safety checks, urgent transfer fixes and VIP lounge requests at Incheon Terminal 2.' },
    url: 'https://synk.im/path/airport/'
  },
  {
    id: 'interview-study',
    title: { ko: '대학 입학 면접 연습', en: 'University admission interview practice' },
    summary: { ko: '실제 입학 면접 질문 여섯 가지를 면접관 앞에서 미리 연습합니다.', en: 'Rehearse six real admission interview questions in front of interviewers.' },
    url: 'https://synk.im/path/interview/study/'
  },
  {
    id: 'study-check',
    title: { ko: '60초 유학 자격과 비용 확인', en: 'Check eligibility and costs in 60 seconds' },
    summary: SEPARATE,
    url: 'https://synk.im/study-abroad/check/'
  },
  {
    id: 'reserve',
    title: { ko: '2027년 2월 정식 출시 사전예약', en: 'Pre-register for the February 2027 launch' },
    summary: SEPARATE,
    url: 'https://synk.im/reserve/path/'
  },
  {
    id: 'travel',
    title: { ko: 'SYNK 여행 체험', en: 'SYNK travel experience' },
    summary: { ko: '별도 페이지에서 열립니다. 이 앱의 저장 내용과 분리됩니다.', en: 'Opens as a separate page. Kept apart from this app’s saved data.' },
    url: 'https://synk.im/try/travel/'
  },
  {
    id: 'interview',
    title: { ko: '면접 리허설 (돌봄 직무 상황)', en: 'Interview rehearsal (care role scenario)' },
    summary: { ko: '현재 돌봄 직무 상황만 다룹니다. 모든 직종을 지원하지 않으며 별도 페이지에서 열립니다.', en: 'Currently covers a care role scenario only, not every job type. Opens as a separate page.' },
    url: 'https://synk.im/path/interview/film/rehearsal.html'
  }
];

/** 시안 A 시네마 스테이지의 실사 장면 9종(히어로 4종 + 체험 카드 8종). 그림은 UI_IMAGES에만 있고 대학 과정 그림과 섞지 않는다. */
export const PATH_SCENES = [
  {
    id: 'hotel', stampId: 'hotel', langParam: true, hero: true, img: './assets/hotel-vr.webp', w: 1920, h: 1080, url: 'https://synk.im/path/workday/', card: true,
    title: { ko: '호텔 프런트 실사 VR', en: 'Hotel front desk live VR' },
    place: { ko: '서울 호텔 로비', en: 'Seoul hotel lobby' },
    desc: { ko: '5성급 서울 호텔 로비에서 손님 세 분을 직접 말로 응대합니다.', en: 'Greet three guests by voice in the lobby of a five-star Seoul hotel.' },
    tags: [{ ko: '실사 16편', en: '16 live clips' }, { ko: '음성 발화', en: 'Voice' }],
    cta: { ko: '호텔 프런트 실사 VR 체험', en: 'Try hotel front desk VR' }
  },
  {
    id: 'trade', stampId: 'trade', langParam: true, hero: true, img: './assets/trade-vr.webp', w: 1920, h: 1080, url: 'https://synk.im/path/trade/', card: true,
    title: { ko: '해외영업과 무역 실사 VR', en: 'Overseas sales and trade live VR' },
    place: { ko: '강남 무역 사무실', en: 'Gangnam trading office' },
    desc: { ko: '서울 강남 무역 사무실에서 바이어 응대와 발주 상황을 체험합니다.', en: 'Handle buyers and purchase orders in a trading office in Gangnam, Seoul.' },
    tags: [{ ko: '실사 16편', en: '16 live clips' }, { ko: '음성 발화', en: 'Voice' }],
    cta: { ko: '해외영업 무역 실사 VR 체험', en: 'Try overseas sales and trade VR' }
  },
  {
    id: 'medical', stampId: 'medical', langParam: true, hero: false, img: './assets/medical-vr.webp', w: 1920, h: 1080, url: 'https://synk.im/path/medical/', card: true,
    title: { ko: '의료 코디네이터 실사 VR', en: 'Medical coordinator live VR' },
    place: { ko: '강남 국제진료실', en: 'Gangnam international clinic' },
    desc: { ko: '서울 강남 국제진료실에서 외국인 환자 접수와 차트 확인, 통역 연결을 체험합니다.', en: 'Verify charts, calm upset patients and arrange interpretation at a Gangnam clinic.' },
    tags: [{ ko: '실사 16편', en: '16 live clips' }, { ko: '음성 발화', en: 'Voice' }],
    cta: { ko: '의료 코디네이터 실사 VR 체험', en: 'Try medical coordinator VR' }
  },
  {
    id: 'kbeauty', stampId: 'kbeauty', langParam: true, hero: false, img: './assets/kbeauty-vr.webp', w: 1920, h: 1080, url: 'https://synk.im/path/kbeauty/', card: true,
    title: { ko: 'K-뷰티 어드바이저 실사 VR', en: 'K-Beauty advisor live VR' },
    place: { ko: '성수 플래그십 스토어', en: 'Seongsu flagship store' },
    desc: { ko: '서울 성수 플래그십 스토어에서 민감성 피부 상담과 면세 처리를 직접 말로 응대합니다.', en: 'Handle sensitive-skin ingredient checks and tax-free checkout in Seongsu.' },
    tags: [{ ko: '실사 16편', en: '16 live clips' }, { ko: '음성 발화', en: 'Voice' }],
    cta: { ko: 'K-뷰티 어드바이저 실사 VR 체험', en: 'Try K-Beauty advisor VR' }
  },
  {
    id: 'cafe', stampId: 'cafe', langParam: true, hero: false, img: './assets/cafe-vr.webp', w: 1920, h: 1080, url: 'https://synk.im/path/cafe/', card: true,
    title: { ko: '카페 바리스타 실사 VR', en: 'Cafe barista live VR' },
    place: { ko: '연남동 스페셜티 로스터리', en: 'Yeonnam specialty roastery' },
    desc: { ko: '서울 연남동 카페에서 우유 알레르기 변경과 누락 주문 대처, 원두 포장을 체험합니다.', en: 'Handle oat-milk allergy swaps, missing orders and bean pickups at a Seoul roastery.' },
    tags: [{ ko: '실사 16편', en: '16 live clips' }, { ko: '음성 발화', en: 'Voice' }],
    cta: { ko: '카페 바리스타 실사 VR 체험', en: 'Try cafe barista VR' }
  },
  {
    id: 'startup', stampId: 'startup', langParam: true, hero: false, img: './assets/startup-vr.webp', w: 1920, h: 1080, url: 'https://synk.im/path/startup/', card: true,
    title: { ko: 'IT 스타트업 오피스 실사 VR', en: 'IT startup office live VR' },
    place: { ko: '성수 프로덕트 스튜디오', en: 'Seongsu product studio' },
    desc: { ko: '서울 성수 스타트업에서 스탠드업 스펙 확인과 배포 직전 오류 대응, 시연 준비를 체험합니다.', en: 'Handle standup spec checks, pre-release bug fixes and demo prep at a Seongsu studio.' },
    tags: [{ ko: '실사 16편', en: '16 live clips' }, { ko: '음성 발화', en: 'Voice' }],
    cta: { ko: 'IT 스타트업 오피스 VR 체험', en: 'Try IT startup office VR' }
  },
  {
    id: 'airport', stampId: 'airport', langParam: true, hero: false, img: './assets/airport-vr.webp', w: 1920, h: 1080, url: 'https://synk.im/path/airport/', card: true,
    title: { ko: '인천공항 체크인 실사 VR', en: 'Incheon Airport check-in live VR' },
    place: { ko: '인천공항 제2여객터미널', en: 'Incheon Airport Terminal 2' },
    desc: { ko: '인천공항 체크인 카운터에서 보조배터리 분리 안내, 환승 누락 클레임 수습, VIP 수속을 체험합니다.', en: 'Handle power-bank checks, urgent transfer fixes and VIP boarding at Incheon Airport.' },
    tags: [{ ko: '실사 16편', en: '16 live clips' }, { ko: '음성 발화', en: 'Voice' }],
    cta: { ko: '인천공항 체크인 VR 체험', en: 'Try Incheon check-in VR' }
  },
  {
    id: 'interview', stampId: null, langParam: false, hero: true, img: './assets/interview-study.webp', w: 1280, h: 960, url: 'https://synk.im/path/interview/study/', card: true,
    title: { ko: '대학 입학 면접 연습', en: 'University admission interview practice' },
    place: { ko: '대학 면접실', en: 'University interview room' },
    desc: { ko: '실제 입학 면접 질문 여섯 가지를 면접관 앞에서 미리 연습합니다.', en: 'Rehearse six real admission interview questions in front of interviewers.' },
    tags: [{ ko: '학부 면접', en: 'Undergraduate' }, { ko: '바로 시작', en: 'Start now' }],
    cta: { ko: '대학 입학 면접 연습', en: 'Practice a university interview' }
  },
  {
    id: 'campus', stampId: null, langParam: false, hero: true, img: './assets/campus-hero.webp', w: 960, h: 640, url: 'https://synk.im/study-abroad/check/', card: false,
    title: { ko: '한국 캠퍼스', en: 'Korean campus' },
    place: { ko: '한국 유학 준비', en: 'Preparing to study in Korea' },
    desc: { ko: '', en: '' },
    tags: [],
    cta: { ko: '60초 유학 자격과 비용 확인', en: 'Check eligibility and costs in 60 seconds' }
  }
];
/** 목표 트랙마다 먼저 세울 장면(첫째가 기본, 둘째는 같은 트랙의 다음 장면). */
export const GOAL_SCENES = { study: ['campus', 'interview'], student: ['interview', 'campus'], job: ['hotel', 'trade'] };
/** 확정 문구표의 목표 트랙 이름과 부제(기존 study · student · job 대응). */
export const TRACK_TEXT = {
  study: { name: { ko: '한국 유학 준비', en: 'Preparing to study in Korea' }, sub: { ko: '대학 비교, 원서 서류, 입학 면접', en: 'University comparison, application documents, admission interview' } },
  student: { name: { ko: '한국 유학 생활', en: 'Student life in Korea' }, sub: { ko: '입국 90일 정착, 체류 일정, 시간제 취업', en: 'First 90 days, stay schedule, part-time work' } },
  job: { name: { ko: '한국 취업 준비', en: 'Preparing to work in Korea' }, sub: { ko: '실사 일터 체험, 실시간 공고, 비자 조건', en: 'Live workplace VR, live postings, visa requirements' } }
};
export const RESERVE_URL = 'https://synk.im/reserve/path/';
export const STUDY_CHECK_URL = 'https://synk.im/study-abroad/check/';
export const VR_HUB_URL = 'https://synk.im/path/vr/';
export const VR_PHRASEBOOK_URL = 'https://synk.im/path/vr/#phrasebook';
