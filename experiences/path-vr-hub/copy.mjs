// SYNK PATH live VR lobby: fixed wording in four languages (ko, mn, en, vi).
// Every language carries the same keys; card order and links live in CARDS.

export const LANGS = Object.freeze(['ko', 'mn', 'en', 'vi']);
export const DEFAULT_LANG = 'ko';

export const LANG_BUTTONS = Object.freeze([
  { lang: 'ko', label: 'KO' },
  { lang: 'mn', label: 'MN' },
  { lang: 'en', label: 'EN' },
  { lang: 'vi', label: 'VI' }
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
    title: 'SYNK PATH | 한국 일터 실사 VR',
    langLabel: '언어 선택',
    gridLabel: '일터 체험 목록',
    tag: 'SYNK PATH 실전 일터 체험',
    h1: '한국 일터의 첫 출근을 미리 겪어 보세요',
    lead: '읽고 고르는 설문이 아니라 실제 사람이 연기한 손님, 바이어, 환자를 마주 보고 한국어로 직접 말하며 응대하는 실사 VR 체험입니다. 상단에서 모국어를 고르면 힌트 자막과 함께 체험할 수 있습니다.',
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
      subEmpty: '실사 일터를 마칠 때마다 이 기기에 완료 도장이 자동으로 찍힙니다.',
      subCareOnly: '요양보호사 지원 면접 도장을 받았습니다. 실사 일터 일곱 곳도 이어서 채워 보세요.',
      subProgress: '{n}개 일터를 마쳤습니다. 일곱 일터를 모두 돌면 완주 여권이 완성됩니다.',
      subFull: '한국 일터 실사 체험 일곱 곳을 모두 완주했습니다!',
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
    bannerTitle: '2027년 2월 정식 출시를 가장 먼저 받아 보세요',
    bannerDesc: '한국 유학 준비부터 실사 VR 일터 체험과 취업 연계까지, 이메일 한 줄로 출시 알림을 받으실 수 있습니다.',
    bannerCta: '2027년 2월 출시 사전예약',
    notice: '체험 시안 | 2027년 2월 정식 출시 예정'
  },
  mn: {
    htmlLang: 'mn',
    title: 'SYNK PATH | Солонгос ажлын байрны бодит VR',
    langLabel: 'Хэл сонгох',
    gridLabel: 'Ажлын байрны туршлагын жагсаалт',
    tag: 'SYNK PATH бодит ажлын туршлага',
    h1: 'Солонгос дахь анхны ажлын өдрөө урьдчилан мэдэрч үзээрэй',
    lead: 'Уншаад сонгодог асуулга биш, жинхэнэ жүжигчдийн тоглосон зочин, худалдан авагч, өвчтөнтэй нүүр тулан солонгосоор өөрөө ярьж үйлчилдэг бодит VR туршлага юм. Дээд хэсгээс эх хэлээ сонговол туслах хадмалтай хамт туршиж болно.',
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
    title: 'SYNK PATH | Live VR Korean Workplaces',
    langLabel: 'Choose language',
    gridLabel: 'Workplace VR experiences',
    tag: 'SYNK PATH live workplace shifts',
    h1: 'Live your first day at a Korean workplace before it begins',
    lead: 'Skip multiple-choice quizzes. Face guests, buyers and patients played by real actors, and respond in your own Korean voice in live-action VR. Pick your language at the top to play with hint captions.',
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
    title: 'SYNK PATH | VR thực cảnh nơi làm việc Hàn Quốc',
    langLabel: 'Chọn ngôn ngữ',
    gridLabel: 'Danh sách trải nghiệm nơi làm việc',
    tag: 'SYNK PATH trải nghiệm nơi làm việc thực tế',
    h1: 'Trải nghiệm trước ngày đi làm đầu tiên tại Hàn Quốc',
    lead: 'Không phải bài khảo sát đọc rồi chọn, mà là trải nghiệm VR thực cảnh nơi bạn đối diện khách hàng, người mua và bệnh nhân do diễn viên thật thể hiện, rồi tự nói tiếng Hàn để phục vụ. Chọn tiếng mẹ đẻ ở phía trên để trải nghiệm cùng phụ đề gợi ý.',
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
      subCareOnly: 'Bạn đã nhận dấu phỏng vấn điều dưỡng. Hãy tiếp tục trải nghiệm bảy nơi làm việc thực cảnh nhé.',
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
        title: 'Phỏng vấn điều dưỡng chăm sóc',
        place: 'Phòng phỏng vấn cơ sở chăm sóc',
        desc: 'Luyện phỏng vấn thực cảnh, tự trả lời bằng tiếng Hàn trước ba người phỏng vấn về động lực ứng tuyển và các tình huống chăm sóc.',
        cta: 'Mở luyện phỏng vấn'
      }
    },
    bannerTitle: 'Nhận tin ra mắt chính thức tháng 2/2027 sớm nhất',
    bannerDesc: 'Từ chuẩn bị du học Hàn Quốc đến trải nghiệm nơi làm việc bằng VR thực cảnh và kết nối việc làm, chỉ cần một dòng email để nhận thông báo ra mắt.',
    bannerCta: 'Đăng ký trước ra mắt 02/2027',
    notice: 'Bản trải nghiệm | Dự kiến ra mắt tháng 2/2027'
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
