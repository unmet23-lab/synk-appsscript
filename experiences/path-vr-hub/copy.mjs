// SYNK PATH live VR lobby: fixed wording in six languages (ko, mn, en, vi, zh, uz).
// Every language carries the same keys; card order and links live in CARDS.

export const LANGS = Object.freeze(['ko', 'mn', 'en', 'vi', 'zh', 'uz']);
export const DEFAULT_LANG = 'ko';

export const LANG_BUTTONS = Object.freeze([
  { lang: 'ko', label: 'KO' },
  { lang: 'mn', label: 'MN' },
  { lang: 'en', label: 'EN' },
  { lang: 'vi', label: 'VI' },
  { lang: 'zh', label: 'ZH' },
  { lang: 'uz', label: 'UZ' }
]);

export const CARDS = Object.freeze([
  { id: 'hotel', href: '/path/workday/', img: 'assets/cards/hotel.webp', wide: false },
  { id: 'trade', href: '/path/trade/', img: 'assets/cards/trade.webp', wide: false },
  { id: 'medical', href: '/path/medical/', img: 'assets/cards/medical.webp', wide: false },
  { id: 'kbeauty', href: '/path/kbeauty/', img: 'assets/cards/kbeauty.webp', wide: false },
  { id: 'cafe', href: '/path/cafe/', img: 'assets/cards/cafe.webp', wide: false },
  { id: 'startup', href: '/path/startup/', img: 'assets/cards/startup.webp', wide: false },
  { id: 'airport', href: '/path/airport/', img: 'assets/cards/airport.webp', wide: false },
  { id: 'care', href: '/path/interview/film/rehearsal.html', img: 'assets/cards/care.webp', wide: false }
]);

export const RESERVE_BASE = '/reserve/path/';
export const RESERVE_FROM = 'path-vr-hub';

export const COPY = Object.freeze({
  ko: {
    htmlLang: 'ko',
    heroDown: "8개 일터 체험 보기",
    nextTitle: "기관 도입 안내",
    nextSub: "별도 VR 장비 없이 교실과 박람회에서 바로 여는 한국 일터 실사 VR 회화",
    footAsk: "무엇이든 물어보세요",
    footPartners: "기관 안내",
    footReserve: "사전예약",
    footStudy: "유학 안내",
    title: 'SYNK PATH | 한국 일터 실사 VR',
    langLabel: '언어 선택',
    gridLabel: '일터 체험 목록',
    tag: 'SYNK PATH 일터 실사 VR 체험',
    h1: '한국 일터의 첫 출근을 실전처럼 경험하세요',
    lead: '객관식 설문이 아닌 실사 VR 회화입니다. 한국 일터의 말씨로 말을 거는 가상 고객, 바이어, 환자를 마주 보고 한국어로 직접 응대하세요. 상단에서 모국어를 선택하면 힌트 자막이 함께 제공됩니다.',
    qr: {
      openBtn: '현장 QR',
      title: '박람회 현장 접속 QR',
      sub: '휴대폰 카메라로 찍으면 지금 고른 언어 그대로 일터 실사 VR 로비가 열립니다.',
      scanHint: '카메라로 QR을 찍어 바로 시작하세요',
      copyBtn: '주소 복사',
      copiedToast: '로비 주소를 복사했습니다',
      posterBtn: 'QR 포스터 저장',
      posterSavedToast: '현장용 QR 포스터를 저장했습니다',
      closeBtn: '닫기'
    },
    passport: {
      title: '내 한국 일터 체험 여권',
      subEmpty: '일터 체험을 완료할 때마다 이 기기에 완주 도장이 자동으로 찍힙니다.',
      subCareOnly: '요양보호사 지원 면접 도장을 획득했습니다. 나머지 7개 일터 체험도 이어서 완주하세요.',
      subProgress: '{n}개 일터를 완료했습니다. 7개 일터 체험을 모두 마치면 완주 여권이 완성됩니다.',
      subFull: '7개 한국 일터 체험을 모두 완주했습니다!',
      chipsLabel: '일터 완주 도장',
      careTag: '면접',
      doneBadge: '체험 완료',
      pendingBadge: '체험 전',
      saveBtn: '여권 카드 저장',
      shareBtn: '여권 바로 공유',
      savedToast: '일터 여권 카드를 저장했습니다',
      sharedToast: '일터 여권 카드를 공유했습니다',
      savedAndCopiedToast: '여권 카드를 저장하고 주소를 복사했습니다',
      cardTitle: '한국 일터 체험 여권',
      cardFullTitle: '한국 일터 7종 완주 여권'
    },
    cards: {
      hotel: {
        badge: '관광 서비스',
        title: '호텔 프런트',
        place: '서울 5성급 호텔 로비',
        desc: '화상회의 앞둔 출장객, 객실 항의 손님, 세심한 단골까지 세 분의 체크인을 직접 말로 응대합니다.',
        cta: '호텔 프런트 체험하기'
      },
      trade: {
        badge: '해외영업과 무역',
        title: '해외영업과 무역',
        place: '서울 강남 수출 회사',
        desc: '선적 마감 서류 오타 차단, 납품 누락 바이어 클레임 사과, 단골 바이어 조건 확정을 실전처럼 처리합니다.',
        cta: '해외영업 체험하기'
      },
      medical: {
        badge: '국제진료실',
        title: '의료 코디네이터',
        place: '서울 강남 국제진료실',
        desc: '시술 전 알레르기 차트 대조, 대기 지연 환자 진정과 우선 진료 연결, 재방문 처방 안내까지 직접 응대합니다.',
        cta: '의료 코디네이터 체험하기'
      },
      kbeauty: {
        badge: '뷰티 플래그십',
        title: 'K-뷰티 어드바이저',
        place: '서울 성수 플래그십 스토어',
        desc: '민감성 피부 성분 대조, 면세 영수증과 사은품 누락 항의 수습, 단골 선물 세트 주문까지 직접 응대합니다.',
        cta: 'K-뷰티 어드바이저 체험하기'
      },
      cafe: {
        badge: '스페셜티 카페',
        title: '카페 바리스타',
        place: '서울 연남동 스페셜티 카페',
        desc: '우유 알레르기 오트밀크 디카페인 주문 확인, 텀블러 할인 누락 재결제, 단골 원두 분쇄와 포장까지 직접 응대합니다.',
        cta: '카페 바리스타 체험하기'
      },
      startup: {
        badge: 'IT 프로덕트 팀',
        title: 'IT 스타트업 오피스',
        place: '서울 성수 프로덕트 스튜디오',
        desc: '오전 스탠드업 API와 다국어 시안 확인, 배포 30분 전 결제 중복 클릭 오류 차단, 파트너 시연 준비까지 직접 협업합니다.',
        cta: 'IT 스타트업 체험하기'
      },
      airport: {
        badge: '항공 지상직',
        title: '인천공항 체크인',
        place: '인천공항 제2여객터미널',
        desc: '보조배터리 기내 분리와 무게 확인, 환승 음향 장비 태그 누락 수습, VIP 라운지 수속까지 직접 응대합니다.',
        cta: '인천공항 체크인 체험하기'
      },
      care: {
        badge: '돌봄 면접',
        title: '요양보호사 지원 면접',
        place: '요양기관 면접실',
        desc: '면접관 세 분 앞에서 지원 동기와 돌봄 상황 질문에 한국어로 직접 답해 보는 실사 면접 연습입니다.',
        cta: '면접 연습 열기'
      }
    },
    bannerTitle: '2027년 2월 정식 출시 소식을 가장 먼저 받으세요',
    bannerDesc: '한국 유학 준비부터 일터 실사 VR 체험, 취업 연계까지. 이메일을 등록하면 출시 즉시 안내합니다.',
    bannerCta: '2027년 2월 출시 사전예약',
    notice: '사전 체험판 | 2027년 2월 정식 출시 예정'
  },
  mn: {
    htmlLang: 'mn',
    heroDown: "Найман бодит ажлын байр харах",
    nextTitle: "Байгууллагын танилцуулга",
    nextSub: "Тусгай VR төхөөрөмжгүйгээр анги болон үзэсгэлэнд шууд нээх Солонгос ажлын байрны бодит яриа",
    footAsk: "Асуух зүйл байвал холбогдоорой",
    footPartners: "Байгууллагын танилцуулга",
    footReserve: "Урьдчилсан бүртгэл",
    footStudy: "Суралцах гарын авлага",
    title: 'SYNK PATH | Солонгос ажлын байрны бодит VR',
    langLabel: 'Хэл сонгох',
    gridLabel: 'Ажлын байрны туршлагын жагсаалт',
    tag: 'SYNK PATH бодит ажлын туршлага',
    h1: 'Солонгос дахь анхны ажлын өдрөө урьдчилан мэдэрч үзээрэй',
    lead: 'Уншаад сонгодог асуулга биш, Солонгосын ажлын байрны хэллэгээр ярих виртуал зочин, худалдан авагч, өвчтөнтэй нүүр тулан солонгосоор өөрөө ярьж үйлчилдэг бодит VR туршлага юм. Дээд хэсгээс эх хэлээ сонговол туслах хадмалтай хамт туршиж болно.',
    qr: {
      openBtn: 'QR нээх',
      title: 'Үзэсгэлэнгийн шууд QR',
      sub: 'Утасны камераар уншуулахад сонгосон хэл дээрээ шууд ажлын VR лобби нээгдэнэ.',
      scanHint: 'Камераар уншуулаад шууд эхлээрэй',
      copyBtn: 'Холбоос хуулах',
      copiedToast: 'Лоббийн холбоосыг хууллаа',
      posterBtn: 'QR зураг хадгалах',
      posterSavedToast: 'QR постерыг хадгаллаа',
      closeBtn: 'Хаах'
    },
    passport: {
      title: 'Миний Солонгос ажлын туршлагын паспорт',
      subEmpty: 'Бодит ажлын байр бүрийг дуусгахад энэ төхөөрөмжид тамга автоматаар дарагдана.',
      subCareOnly: 'Асрагчийн ярилцлагын тамга авлаа. Долоон бодит ажлын байраа үргэлжлүүлэн дүүргээрэй.',
      subProgress: '{n} ажлын байр дуусгалаа. Долоог нь дуусгавал бүрэн паспорт нээгдэнэ.',
      subFull: 'Солонгосын долоон бодит ажлын байрыг бүгдийг нь амжилттай дуусгалаа!',
      chipsLabel: 'Ажлын байрны тамга',
      careTag: 'ярилцлага',
      doneBadge: 'Дуусгасан',
      pendingBadge: 'Хүлээгдэж буй',
      saveBtn: 'Паспорт хадгалах',
      shareBtn: 'Шууд хуваалцах',
      savedToast: 'Ажлын паспортын картыг хадгаллаа',
      sharedToast: 'Ажлын паспортын картыг хуваалцлаа',
      savedAndCopiedToast: 'Паспортыг хадгалж, холбоосыг хууллаа',
      cardTitle: 'Солонгос ажлын туршлагын паспорт',
      cardFullTitle: 'Солонгос 7 ажлын байрны бүрэн паспорт'
    },
    cards: {
      hotel: {
        badge: 'Аялал жуулчлалын үйлчилгээ',
        title: 'Зочид буудлын хүлээн авах',
        place: 'Сөүлийн 5 одтой зочид буудлын лобби',
        desc: 'Видео хурал хүлээж буй томилолтын зочин, өрөөний талаар гомдол гаргасан зочин, нямбай байнгын зочин гурвын бүртгэлийг өөрийн яриагаар хийнэ.',
        cta: 'Зочид буудлыг турших'
      },
      trade: {
        badge: 'Гадаад худалдаа',
        title: 'Гадаад борлуулалт ба худалдаа',
        place: 'Сөүлийн Каннам дахь экспортын компани',
        desc: 'Ачилтын хугацааны бичиг баримтын алдааг зогсоож, дутуу нийлүүлэлтийн гомдолд уучлалт гуйж, байнгын худалдан авагчийн нөхцөлийг бодитоор батална.',
        cta: 'Гадаад худалдааг турших'
      },
      medical: {
        badge: 'Олон улсын эмнэлэг',
        title: 'Эмнэлгийн зохицуулагч',
        place: 'Сөүлийн Каннам дахь олон улсын эмнэлэг',
        desc: 'Эмчилгээний өмнө харшлын картыг тулгаж, удаан хүлээсэн өвчтөнийг тайвшруулж түрүүлж үзүүлэх, давтан ирэлтийн жорын зааварчилгааг өөрөө хийнэ.',
        cta: 'Эмнэлгийн зохицуулагчийг турших'
      },
      kbeauty: {
        badge: 'Гоо сайхны салбар',
        title: 'K-Beauty зөвлөх',
        place: 'Сөүлийн Сонсү дахь салбар дэлгүүр',
        desc: 'Эмзэг арьсны найрлага шалгах, татварын баримт болон бэлгийн гомдлыг шийдэх, байнгын зочны захиалгыг өөрөө хийнэ.',
        cta: 'K-Beauty зөвлөхийг турших'
      },
      cafe: {
        badge: 'Тусгай кофе шоп',
        title: 'Кафе бариста',
        place: 'Сөүлийн Ённамдон кофе шоп',
        desc: 'Сүүний харшлын овъёосны сүүтэй захиалга шалгах, хувийн аяганы хөнгөлөлт дахин тооцох, кофены үр нунтаглаж боох ажлыг өөрөө хийнэ.',
        cta: 'Кафе баристаг турших'
      },
      startup: {
        badge: 'IT бүтээгдэхүүний баг',
        title: 'IT стартап оффис',
        place: 'Сөүлийн Сонсү бүтээгдэхүүний студи',
        desc: 'Өглөөний уулзалтын API ба олон хэлний загвар шалгах, гаргалтын өмнөх алдааг зогсоох, түншийн танилцуулга бэлдэх хамтын ажиллагааг өөрөө хийнэ.',
        cta: 'IT стартап турших'
      },
      airport: {
        badge: 'Агаарын тээврийн ажилтан',
        title: 'Инчон нисэх буудлын бүртгэл',
        place: 'Инчон нисэх буудал 2-р терминал',
        desc: 'Зөөврийн цэнэглэгчийг гар тээшинд шилжүүлэх, дамжин нисэх төхөөрөмжийн шошго сэргээх, VIP бүртгэлийг өөрөө хийнэ.',
        cta: 'Инчон нисэх буудал турших'
      },
      care: {
        badge: 'Асаргааны ярилцлага',
        title: 'Асрагчийн ажлын ярилцлага',
        place: 'Асрамжийн байгууллагын ярилцлагын өрөө',
        desc: 'Гурван ярилцлага авагчийн өмнө ажилд орох шалтгаан, асаргааны нөхцөл байдлын асуултад солонгосоор өөрөө хариулж үзэх бодит ярилцлагын дасгал юм.',
        cta: 'Ярилцлагын дасгал нээх'
      }
    },
    bannerTitle: '2027 оны 2 сарын албан ёсны нээлтийг хамгийн түрүүнд аваарай',
    bannerDesc: 'Солонгост суралцах бэлтгэлээс эхлээд бодит VR ажлын туршлага, ажилд орох холбоос хүртэл, нэг имэйлээр нээлтийн мэдэгдэл авах боломжтой.',
    bannerCta: '2027 оны 2 сарын нээлтэд бүртгүүлэх',
    notice: 'Туршилтын хувилбар | 2027 оны 2 сард албан ёсоор нээгдэнэ'
  },
  en: {
    htmlLang: 'en',
    heroDown: "Explore all eight live workplaces",
    nextTitle: "For schools and agencies",
    nextSub: "Open live Korean workplace speaking in classrooms and fairs with no VR headset",
    footAsk: "Ask us anything",
    footPartners: "For schools",
    footReserve: "Pre-register",
    footStudy: "Study in Korea",
    title: 'SYNK PATH | Live VR Korean Workplaces',
    langLabel: 'Choose language',
    gridLabel: 'Workplace VR experiences',
    tag: 'SYNK PATH live workplace shifts',
    h1: 'Live your first day at a Korean workplace before it begins',
    lead: 'Skip multiple-choice quizzes. Come face to face with virtual guests, buyers and patients who speak the way people do at Korean workplaces, and answer out loud in Korean. Pick your language at the top to play with hint captions.',
    qr: {
      openBtn: 'Event QR',
      title: 'Booth QR Quick Entry',
      sub: 'Scan with any phone camera to open the live VR lobby directly in your chosen language.',
      scanHint: 'Scan with your phone camera to start now',
      copyBtn: 'Copy link',
      copiedToast: 'Copied lobby link',
      posterBtn: 'Save QR poster PNG',
      posterSavedToast: 'Saved booth QR poster',
      closeBtn: 'Close'
    },
    passport: {
      title: 'My Korean Workplace Passport',
      subEmpty: 'Each live shift you finish automatically stamps your passport on this device.',
      subCareOnly: 'You earned the Care Worker Interview stamp. Try the seven live workplaces next to fill your passport.',
      subProgress: 'You completed {n} of 7 workplaces. Finish all seven to complete your passport.',
      subFull: 'You completed all seven live Korean workplace shifts!',
      chipsLabel: 'Workplace completion stamps',
      careTag: 'Interview',
      doneBadge: 'Completed',
      pendingBadge: 'Not yet',
      saveBtn: 'Save passport',
      shareBtn: 'Share passport',
      savedToast: 'Saved your workplace passport card',
      sharedToast: 'Shared your workplace passport card',
      savedAndCopiedToast: 'Saved passport card and copied link',
      cardTitle: 'Korean Workplace Passport',
      cardFullTitle: 'All 7 Korean Workplaces Completed'
    },
    cards: {
      hotel: {
        badge: 'Hospitality',
        title: 'Hotel Front Desk',
        place: 'Five-star hotel lobby in Seoul',
        desc: 'Check in three guests by speaking to them yourself: a business traveler with a video call, a guest with a room complaint, and a detail-minded regular.',
        cta: 'Try the hotel front desk'
      },
      trade: {
        badge: 'Export Trade',
        title: 'Export Sales and Trade',
        place: 'Export company in Gangnam, Seoul',
        desc: 'Catch a typo before the shipping cutoff, apologize to a buyer over a short delivery, and confirm terms with a regular buyer, just like a real shift.',
        cta: 'Try export sales'
      },
      medical: {
        badge: 'International Clinic',
        title: 'Medical Coordinator',
        place: 'International clinic in Gangnam, Seoul',
        desc: 'Match an allergy chart before a procedure, calm a patient kept waiting and arrange priority care, and explain a return visit prescription yourself.',
        cta: 'Try medical coordination'
      },
      kbeauty: {
        badge: 'K-Beauty Flagship',
        title: 'K-Beauty Advisor',
        place: 'Flagship beauty store in Seongsu, Seoul',
        desc: 'Check skincare ingredients for sensitive skin, calm a missing tax-refund claim, and handle a regular gift order in your own Korean voice.',
        cta: 'Try K-Beauty advisor'
      },
      cafe: {
        badge: 'Specialty Cafe',
        title: 'Cafe Barista',
        place: 'Specialty cafe in Yeonnam, Seoul',
        desc: 'Confirm an oat-milk decaf allergy order, fix a missed tumbler discount and shot error, and grind and gift-wrap beans for a regular.',
        cta: 'Try cafe barista'
      },
      startup: {
        badge: 'IT Product Team',
        title: 'IT Startup Office',
        place: 'Product studio in Seongsu, Seoul',
        desc: 'Sync morning standup API fields, halt a pre-release duplicate payment click bug, and lock in four-language demo prep with your team.',
        cta: 'Try IT startup office'
      },
      airport: {
        badge: 'Aviation Ground Staff',
        title: 'Incheon Airport Check-in',
        place: 'Incheon Airport Terminal 2',
        desc: 'Guide power-bank carry-on safety, fix missing fragile tags on tight transfers, and arrange VIP lounge passes in Korean.',
        cta: 'Try Incheon check-in'
      },
      care: {
        badge: 'Care Interview',
        title: 'Care Worker Job Interview',
        place: 'Care facility interview room',
        desc: 'Face three interviewers and answer questions about your motivation and real care situations in your own Korean words.',
        cta: 'Open interview practice'
      }
    },
    bannerTitle: 'Be the first to hear about the February 2027 launch',
    bannerDesc: 'From preparing to study in Korea to live VR workplace shifts and job connections, one email gets you the launch notice.',
    bannerCta: 'Pre-register for Feb 2027',
    notice: 'Preview | Launching February 2027'
  },
  vi: {
    htmlLang: 'vi',
    heroDown: "Xem tất cả tám nơi làm việc thực tế",
    nextTitle: "Hướng dẫn cho trường và trung tâm",
    nextSub: "Mở hội thoại nơi làm việc Hàn Quốc ngay trong lớp học và hội chợ mà không cần kính VR",
    footAsk: "Liên hệ với chúng tôi",
    footPartners: "Cho trường học",
    footReserve: "Đăng ký trước",
    footStudy: "Du học Hàn Quốc",
    title: 'SYNK PATH | VR thực cảnh nơi làm việc Hàn Quốc',
    langLabel: 'Chọn ngôn ngữ',
    gridLabel: 'Danh sách trải nghiệm nơi làm việc',
    tag: 'SYNK PATH trải nghiệm nơi làm việc thực tế',
    h1: 'Trải nghiệm trước ngày đi làm đầu tiên tại Hàn Quốc',
    lead: 'Không phải bài khảo sát đọc rồi chọn, mà là trải nghiệm VR thực cảnh nơi các nhân vật ảo vào vai khách hàng, người mua và bệnh nhân, trò chuyện theo lối nói ở nơi làm việc Hàn Quốc, còn bạn tự đáp lại bằng tiếng Hàn. Chọn tiếng mẹ đẻ ở phía trên để trải nghiệm cùng phụ đề gợi ý.',
    qr: {
      openBtn: 'Mã QR',
      title: 'Mã QR truy cập tại sự kiện',
      sub: 'Quét bằng camera điện thoại để mở ngay sảnh VR thực cảnh theo ngôn ngữ bạn chọn.',
      scanHint: 'Quét mã QR bằng điện thoại để bắt đầu ngay',
      copyBtn: 'Sao chép liên kết',
      copiedToast: 'Đã sao chép liên kết sảnh',
      posterBtn: 'Lưu poster QR PNG',
      posterSavedToast: 'Đã lưu poster QR sự kiện',
      closeBtn: 'Đóng'
    },
    passport: {
      title: 'Hộ chiếu trải nghiệm nơi làm việc Hàn Quốc',
      subEmpty: 'Mỗi ca thực cảnh hoàn thành sẽ tự động đóng dấu trên thiết bị này.',
      subCareOnly: 'Bạn đã nhận dấu phỏng vấn nhân viên chăm sóc. Hãy tiếp tục trải nghiệm bảy nơi làm việc thực cảnh nhé.',
      subProgress: 'Bạn đã hoàn thành {n} trên 7 nơi làm việc. Hoàn thành cả bảy để đủ dấu hộ chiếu.',
      subFull: 'Bạn đã hoàn thành trọn vẹn cả bảy nơi làm việc thực cảnh tại Hàn Quốc!',
      chipsLabel: 'Dấu hoàn thành nơi làm việc',
      careTag: 'Phỏng vấn',
      doneBadge: 'Đã hoàn thành',
      pendingBadge: 'Chưa thử',
      saveBtn: 'Lưu hộ chiếu',
      shareBtn: 'Chia sẻ ngay',
      savedToast: 'Đã lưu ảnh thẻ hộ chiếu trải nghiệm',
      sharedToast: 'Đã chia sẻ thẻ hộ chiếu trải nghiệm',
      savedAndCopiedToast: 'Đã lưu thẻ hộ chiếu và sao chép liên kết',
      cardTitle: 'Hộ chiếu trải nghiệm nơi làm việc',
      cardFullTitle: 'Hoàn thành trọn vẹn 7 nơi làm việc'
    },
    cards: {
      hotel: {
        badge: 'Dịch vụ du lịch',
        title: 'Lễ tân khách sạn',
        place: 'Sảnh khách sạn 5 sao tại Seoul',
        desc: 'Tự nói để làm thủ tục cho ba vị khách: người đi công tác sắp họp trực tuyến, khách phàn nàn về phòng và khách quen tinh tế.',
        cta: 'Trải nghiệm lễ tân khách sạn'
      },
      trade: {
        badge: 'Xuất nhập khẩu',
        title: 'Kinh doanh quốc tế và xuất nhập khẩu',
        place: 'Công ty xuất khẩu tại Gangnam, Seoul',
        desc: 'Chặn lỗi chính tả trong chứng từ trước giờ chốt xuất hàng, xin lỗi người mua vì giao thiếu hàng và chốt điều kiện với người mua quen như ca làm thật.',
        cta: 'Trải nghiệm kinh doanh quốc tế'
      },
      medical: {
        badge: 'Phòng khám quốc tế',
        title: 'Điều phối y tế',
        place: 'Phòng khám quốc tế tại Gangnam, Seoul',
        desc: 'Tự mình đối chiếu hồ sơ dị ứng trước thủ thuật, trấn an bệnh nhân chờ lâu và sắp xếp khám ưu tiên, rồi hướng dẫn đơn thuốc khi tái khám.',
        cta: 'Trải nghiệm điều phối y tế'
      },
      kbeauty: {
        badge: 'Cửa hàng K-Beauty',
        title: 'Cố vấn K-Beauty',
        place: 'Cửa hàng chính hãng tại Seongsu, Seoul',
        desc: 'Tự mình đối chiếu thành phần cho da nhạy cảm, xử lý khiếu nại thiếu hoàn thuế và quà tặng, chốt đơn quà tặng cho khách quen.',
        cta: 'Trải nghiệm cố vấn K-Beauty'
      },
      cafe: {
        badge: 'Quán cà phê đặc sản',
        title: 'Nhân viên pha chế cà phê',
        place: 'Quán cà phê đặc sản tại Yeonnam, Seoul',
        desc: 'Kiểm tra đơn sữa yến mạch decaf cho khách dị ứng sữa, xử lý sót giảm giá bình cá nhân và pha nhầm shot, xay hạt và gói quà cho khách quen.',
        cta: 'Trải nghiệm pha chế cà phê'
      },
      startup: {
        badge: 'Đội ngũ sản phẩm IT',
        title: 'Văn phòng IT Startup',
        place: 'Studio sản phẩm tại Seongsu, Seoul',
        desc: 'Kiểm tra trường API họp sáng, chặn lỗi bấm đúp thanh toán trước giờ phát hành và chốt chuẩn bị demo 4 ngôn ngữ cùng đồng đội.',
        cta: 'Trải nghiệm IT Startup'
      },
      airport: {
        badge: 'Mặt đất hàng không',
        title: 'Quầy thủ tục sân bay Incheon',
        place: 'Nhà ga số 2 sân bay quốc tế Incheon',
        desc: 'Hướng dẫn tách pin dự phòng xách tay, xử lý thiếu thẻ dễ vỡ khi nối chuyến và chuẩn bị thẻ phòng chờ VIP bằng tiếng Hàn.',
        cta: 'Trải nghiệm sân bay Incheon'
      },
      care: {
        badge: 'Phỏng vấn chăm sóc',
        title: 'Phỏng vấn nhân viên chăm sóc',
        place: 'Phòng phỏng vấn cơ sở chăm sóc',
        desc: 'Luyện phỏng vấn thực cảnh, tự trả lời bằng tiếng Hàn trước ba người phỏng vấn về động lực ứng tuyển và các tình huống chăm sóc.',
        cta: 'Mở luyện phỏng vấn'
      }
    },
    bannerTitle: 'Nhận tin ra mắt chính thức tháng 2/2027 sớm nhất',
    bannerDesc: 'Từ chuẩn bị du học Hàn Quốc đến trải nghiệm nơi làm việc bằng VR thực cảnh và kết nối việc làm, chỉ cần một dòng email để nhận thông báo ra mắt.',
    bannerCta: 'Đăng ký trước ra mắt 02/2027',
    notice: 'Bản trải nghiệm | Dự kiến ra mắt tháng 2/2027'
  },
  zh: {
    htmlLang: 'zh-Hans',
    heroDown: "查看全部八个实景职场",
    nextTitle: "机构与学校引入指南",
    nextSub: "无需专用VR设备，在教室与展会直接开启韩国职场实景会话",
    footAsk: "欢迎随时咨询",
    footPartners: "机构指南",
    footReserve: "预约上线通知",
    footStudy: "韩国留学指南",
    title: 'SYNK PATH | 韩国职场实景 VR',
    langLabel: '选择语言',
    gridLabel: '职场体验列表',
    tag: 'SYNK PATH 实战职场体验',
    h1: '提前体验在韩国职场上班的第一天',
    lead: '这不是看题选答案的问卷，而是实景 VR 会话。虚拟客人、买家和患者用韩国职场的说话方式与您面对面交谈，您亲口用韩语接待。在上方选择母语，就能带着提示字幕开始体验。',
    qr: {
      openBtn: '现场二维码',
      title: '展会现场扫码入口',
      sub: '用手机相机扫一扫，就能直接以您所选的语言打开职场实景 VR 大厅。',
      scanHint: '用相机扫描二维码，马上开始',
      copyBtn: '复制链接',
      copiedToast: '已复制大厅链接',
      posterBtn: '保存二维码海报',
      posterSavedToast: '已保存现场二维码海报',
      closeBtn: '关闭'
    },
    passport: {
      title: '我的韩国职场体验护照',
      subEmpty: '每完成一个实景职场，本设备都会自动为您盖上完成章。',
      subCareOnly: '您已获得护理员面试印章。接着把七个实景职场也一一盖满吧。',
      subProgress: '您已完成 {n} 个职场。走完全部七个职场，就能集齐整本护照。',
      subFull: '您已走完全部七个韩国实景职场！',
      chipsLabel: '职场完成印章',
      careTag: '面试',
      doneBadge: '已完成',
      pendingBadge: '未体验',
      saveBtn: '保存护照卡',
      shareBtn: '马上分享护照',
      savedToast: '已保存职场护照卡',
      sharedToast: '已分享职场护照卡',
      savedAndCopiedToast: '已保存护照卡并复制链接',
      cardTitle: '韩国职场体验护照',
      cardFullTitle: '韩国 7 大职场全部完成'
    },
    cards: {
      hotel: {
        badge: '旅游服务',
        title: '酒店前台',
        place: '首尔五星级酒店大堂',
        desc: '亲口为三位客人办理入住：赶着开视频会议的商务客、对房间不满的客人，还有细心的老顾客。',
        cta: '体验酒店前台'
      },
      trade: {
        badge: '海外销售与贸易',
        title: '海外销售与贸易',
        place: '首尔江南的出口公司',
        desc: '在装船截止前揪出单据错字，为漏发货向买家致歉，再与老买家敲定条件，就像真的在上班一样。',
        cta: '体验海外销售'
      },
      medical: {
        badge: '国际诊疗中心',
        title: '医疗协调员',
        place: '首尔江南国际诊疗中心',
        desc: '术前核对过敏记录，安抚久等的患者并安排优先就诊，再亲自说明复诊处方。',
        cta: '体验医疗协调员'
      },
      kbeauty: {
        badge: '美妆旗舰店',
        title: 'K-Beauty 美妆顾问',
        place: '首尔圣水旗舰店',
        desc: '为敏感肌核对成分，处理免税单和赠品漏给的投诉，再为老顾客下礼盒订单。',
        cta: '体验 K-Beauty 美妆顾问'
      },
      cafe: {
        badge: '精品咖啡馆',
        title: '咖啡师',
        place: '首尔延南洞精品咖啡馆',
        desc: '确认牛奶过敏客人的燕麦奶低因订单，补上漏掉的自带杯折扣重新结账，再为老顾客磨豆打包。',
        cta: '体验咖啡师'
      },
      startup: {
        badge: 'IT 产品团队',
        title: 'IT 初创公司办公室',
        place: '首尔圣水产品工作室',
        desc: '在晨会上核对 API 和多语言设计稿，发布前 30 分钟拦下重复付款的点击错误，再和团队一起准备合作方演示。',
        cta: '体验 IT 初创公司'
      },
      airport: {
        badge: '航空地勤',
        title: '仁川机场值机',
        place: '仁川机场第二航站楼',
        desc: '提醒旅客随身携带充电宝并确认重量，补上转机音响设备漏贴的标签，再为 VIP 办理贵宾室手续。',
        cta: '体验仁川机场值机'
      },
      care: {
        badge: '护理面试',
        title: '护理员求职面试',
        place: '养老机构面试室',
        desc: '面对三位面试官，用韩语亲口回答求职动机和护理情境问题的实景面试练习。',
        cta: '打开面试练习'
      }
    },
    bannerTitle: '抢先获取 2027 年 2 月正式上线的消息',
    bannerDesc: '从准备赴韩留学，到实景 VR 职场体验和就业对接，留下一个邮箱就能收到上线通知。',
    bannerCta: '预约 2027 年 2 月上线',
    notice: '体验版 | 预计 2027 年 2 月正式上线'
  },
  uz: {
    htmlLang: 'uz',
    heroDown: "Sakkizta jonli ish joyini koʻrish",
    nextTitle: "Muassasalar uchun qoʻllanma",
    nextSub: "Maxsus VR qurilmasiz sinf va koʻrgazmalarda darhol ochiladigan koreys ish joyi suhbati",
    footAsk: "Savolingiz boʻlsa yozing",
    footPartners: "Muassasalar uchun",
    footReserve: "Oldindan roʻyxatdan oʻtish",
    footStudy: "Koreyada oʻqish",
    title: 'SYNK PATH | Koreya ish joylari jonli VR',
    langLabel: 'Tilni tanlang',
    gridLabel: 'Ish joyi tajribalari roʻyxati',
    tag: 'SYNK PATH jonli ish joyi tajribasi',
    h1: 'Koreyadagi birinchi ish kuningizni oldindan sinab koʻring',
    lead: 'Bu oʻqib belgilanadigan soʻrovnoma emas, jonli VR tajribasi. Virtual qahramonlar mehmon, xaridor va bemor rolida Koreya ish joylariga xos uslubda gapiradi, siz esa yuzma-yuz koreyscha javob berasiz. Yuqorida ona tilingizni tanlasangiz, yordamchi subtitrlar bilan sinab koʻrasiz.',
    qr: {
      openBtn: 'QR kod',
      title: 'Koʻrgazma uchun tezkor QR',
      sub: 'Telefon kamerasi bilan skanerlang, ish joyi VR zali siz tanlagan tilda darhol ochiladi.',
      scanHint: 'QR kodni kamera bilan skanerlab, hoziroq boshlang',
      copyBtn: 'Havolani nusxalash',
      copiedToast: 'Zal havolasi nusxalandi',
      posterBtn: 'QR posterni saqlash',
      posterSavedToast: 'Koʻrgazma QR posteri saqlandi',
      closeBtn: 'Yopish'
    },
    passport: {
      title: 'Mening Koreya ish joyi pasportim',
      subEmpty: 'Har bir jonli ish joyini tugatganingizda, bu qurilmada avtomatik muhr bosiladi.',
      subCareOnly: 'Parvarish xodimi suhbati muhrini oldingiz. Endi yetti jonli ish joyini ham toʻldirib chiqing.',
      subProgress: '{n} ta ish joyini tugatdingiz. Yettitasini ham tugatsangiz, toʻliq pasport tayyor boʻladi.',
      subFull: 'Koreyadagi yetti jonli ish joyining hammasini tugatdingiz!',
      chipsLabel: 'Ish joyi muhrlari',
      careTag: 'Suhbat',
      doneBadge: 'Tugatildi',
      pendingBadge: 'Hali emas',
      saveBtn: 'Pasportni saqlash',
      shareBtn: 'Pasportni ulashish',
      savedToast: 'Ish joyi pasport kartasi saqlandi',
      sharedToast: 'Ish joyi pasport kartasi ulashildi',
      savedAndCopiedToast: 'Pasport kartasi saqlandi, havola nusxalandi',
      cardTitle: 'Koreya ish joyi pasporti',
      cardFullTitle: 'Koreyadagi 7 ish joyi toʻliq tugatildi'
    },
    cards: {
      hotel: {
        badge: 'Turizm xizmati',
        title: 'Mehmonxona qabulxonasi',
        place: 'Seuldagi besh yulduzli mehmonxona zali',
        desc: 'Uch mehmonni oʻzingiz gapirib joylashtirasiz: videoqoʻngʻiroq kutayotgan xizmat safaridagi mehmon, xonadan norozi mehmon va eʼtiborli doimiy mijoz.',
        cta: 'Mehmonxona qabulxonasini sinash'
      },
      trade: {
        badge: 'Xorijiy savdo',
        title: 'Xorijiy savdo va eksport',
        place: 'Seul Gangnamdagi eksport kompaniyasi',
        desc: 'Yuk joʻnatish muddatidan oldin hujjatdagi xatoni toping, kam yetkazilgan yuk uchun xaridordan uzr soʻrang va doimiy xaridor bilan shartlarni kelishing.',
        cta: 'Xorijiy savdoni sinash'
      },
      medical: {
        badge: 'Xalqaro klinika',
        title: 'Tibbiy koordinator',
        place: 'Seul Gangnamdagi xalqaro klinika',
        desc: 'Muolajadan oldin allergiya kartasini solishtiring, uzoq kutgan bemorni tinchlantirib navbatsiz qabulga yoʻllang va takroriy tashrif retseptini tushuntiring.',
        cta: 'Tibbiy koordinatorni sinash'
      },
      kbeauty: {
        badge: 'K-Beauty doʻkoni',
        title: 'K-Beauty maslahatchisi',
        place: 'Seul Seongsudagi flagman doʻkon',
        desc: 'Sezgir teri uchun tarkibni tekshiring, soliq qaytarish cheki va sovgʻa tushib qolgani haqidagi shikoyatni hal qiling, doimiy mijozning sovgʻa toʻplami buyurtmasini oling.',
        cta: 'K-Beauty maslahatchisini sinash'
      },
      cafe: {
        badge: 'Maxsus kofexona',
        title: 'Kafe baristasi',
        place: 'Seul Yeonnamdongdagi maxsus kofexona',
        desc: 'Sutga allergiyasi bor mijozning suli suti va kofeinsiz buyurtmasini tekshiring, unutilgan termos chegirmasini qayta hisoblang, doimiy mijozga kofe donini maydalab qadoqlang.',
        cta: 'Kafe baristasini sinash'
      },
      startup: {
        badge: 'IT mahsulot jamoasi',
        title: 'IT startap ofisi',
        place: 'Seul Seongsudagi mahsulot studiyasi',
        desc: 'Ertalabki yigʻilishda API va koʻp tilli maketlarni tekshiring, chiqarishdan 30 daqiqa oldin ikki marta toʻlov xatosini toʻxtating va hamkorlar taqdimotini jamoa bilan tayyorlang.',
        cta: 'IT startapni sinash'
      },
      airport: {
        badge: 'Aviatsiya yer xizmati',
        title: 'Incheon aeroportida roʻyxatdan oʻtish',
        place: 'Incheon aeroporti 2-terminal',
        desc: 'Powerbankni qoʻl yukiga ajratib ogʻirlikni tekshiring, tranzit audio uskunadagi tushib qolgan yorliqni tiklang va VIP zal rasmiyatini bajaring.',
        cta: 'Incheon aeroportini sinash'
      },
      care: {
        badge: 'Parvarish suhbati',
        title: 'Parvarish xodimi ish suhbati',
        place: 'Parvarish muassasasining suhbat xonasi',
        desc: 'Uch nafar suhbatdosh oldida ishga kirish sababingiz va parvarish holatlari haqidagi savollarga koreys tilida oʻzingiz javob beradigan jonli suhbat mashqi.',
        cta: 'Suhbat mashqini ochish'
      }
    },
    bannerTitle: '2027-yil fevraldagi rasmiy ochilish xabarini birinchilardan boʻlib oling',
    bannerDesc: 'Koreyada oʻqishga tayyorgarlikdan tortib jonli VR ish joyi tajribasi va ishga joylashishgacha, bitta email bilan ochilish xabarini olasiz.',
    bannerCta: '2027-yil fevral uchun oldindan roʻyxatdan oʻtish',
    notice: 'Sinov versiyasi | 2027-yil fevralda rasmiy ochiladi'
  }
});

export function pickLang(value) {
  const v = String(value || '').trim().toLowerCase();
  return LANGS.includes(v) ? v : DEFAULT_LANG;
}

export function withLang(href, lang) {
  const l = pickLang(lang);
  if (l === DEFAULT_LANG) return href;
  return `${href}${href.includes('?') ? '&' : '?'}lang=${l}`;
}

export function reserveHref(lang) {
  return `${RESERVE_BASE}?from=${RESERVE_FROM}&lang=${pickLang(lang)}`;
}

export function lobbySearch(search, lang) {
  const params = new URLSearchParams(search || '');
  const l = pickLang(lang);
  if (l === DEFAULT_LANG) params.delete('lang');
  else params.set('lang', l);
  const s = params.toString();
  return s ? `?${s}` : '';
}
