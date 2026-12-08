// SYNK PATH partners page: fixed wording in six languages (ko, mn, en, vi, zh, uz).
// Every language carries the same keys. Card names, places and one-line situations
// are copied from the live VR lobby so the two pages describe the workplaces the same way.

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

export const SITE_ORIGIN = 'https://synk.im';
export const PAGE_PATH = '/path/partners/';
export const LOBBY_PATH = '/path/vr/';
export const RESERVE_PATH = '/reserve/path/';
export const RESERVE_FROM = 'path-partners';

export const CARDS = Object.freeze([
  { id: 'hotel', href: '/path/workday/', img: 'assets/cards/hotel.webp' },
  { id: 'trade', href: '/path/trade/', img: 'assets/cards/trade.webp' },
  { id: 'medical', href: '/path/medical/', img: 'assets/cards/medical.webp' },
  { id: 'kbeauty', href: '/path/kbeauty/', img: 'assets/cards/kbeauty.webp' },
  { id: 'cafe', href: '/path/cafe/', img: 'assets/cards/cafe.webp' },
  { id: 'startup', href: '/path/startup/', img: 'assets/cards/startup.webp' },
  { id: 'airport', href: '/path/airport/', img: 'assets/cards/airport.webp' },
  { id: 'care', href: '/path/interview/film/rehearsal.html', img: 'assets/cards/care.webp' }
]);

export const SAMPLES = Object.freeze([
  { id: 'hotel', audio: 'assets/audio/hotel_01.mp3' },
  { id: 'airport', audio: 'assets/audio/airport_01.mp3' }
]);

export const SLOW_RATE = 0.8;

const CARD_TEXT = Object.freeze({
  "ko": {
    "hotel": {
      "title": "호텔 프런트",
      "place": "서울 5성급 호텔 로비",
      "line": "화상회의 앞둔 출장객, 객실 항의 손님, 세심한 단골까지 세 분의 체크인을 직접 말로 응대합니다."
    },
    "trade": {
      "title": "해외영업과 무역",
      "place": "서울 강남 수출 회사",
      "line": "선적 마감 서류 오타 차단, 납품 누락 바이어 클레임 사과, 단골 바이어 조건 확정을 실전처럼 처리합니다."
    },
    "medical": {
      "title": "의료 코디네이터",
      "place": "서울 강남 국제진료실",
      "line": "시술 전 알레르기 차트 대조, 대기 지연 환자 진정과 우선 진료 연결, 재방문 처방 안내까지 직접 응대합니다."
    },
    "kbeauty": {
      "title": "K-뷰티 어드바이저",
      "place": "서울 성수 플래그십 스토어",
      "line": "민감성 피부 성분 대조, 면세 영수증과 사은품 누락 항의 수습, 단골 선물 세트 주문까지 직접 응대합니다."
    },
    "cafe": {
      "title": "카페 바리스타",
      "place": "서울 연남동 스페셜티 카페",
      "line": "우유 알레르기 오트밀크 디카페인 주문 확인, 텀블러 할인 누락 재결제, 단골 원두 분쇄와 포장까지 직접 응대합니다."
    },
    "startup": {
      "title": "IT 스타트업 오피스",
      "place": "서울 성수 프로덕트 스튜디오",
      "line": "오전 스탠드업 API와 다국어 시안 확인, 배포 30분 전 결제 중복 클릭 오류 차단, 파트너 시연 준비까지 직접 협업합니다."
    },
    "airport": {
      "title": "인천공항 체크인",
      "place": "인천공항 제2여객터미널",
      "line": "보조배터리 기내 분리와 무게 확인, 환승 음향 장비 태그 누락 수습, VIP 라운지 수속까지 직접 응대합니다."
    },
    "care": {
      "title": "요양보호사 지원 면접",
      "place": "요양기관 면접실",
      "line": "면접관 세 분 앞에서 지원 동기와 돌봄 상황 질문에 한국어로 직접 답해 보는 실사 면접 연습입니다."
    }
  },
  "mn": {
    "hotel": {
      "title": "Зочид буудлын хүлээн авах",
      "place": "Сөүлийн 5 одтой зочид буудлын лобби",
      "line": "Видео хурал хүлээж буй томилолтын зочин, өрөөний талаар гомдол гаргасан зочин, нямбай байнгын зочин гурвын бүртгэлийг өөрийн яриагаар хийнэ."
    },
    "trade": {
      "title": "Гадаад борлуулалт ба худалдаа",
      "place": "Сөүлийн Каннам дахь экспортын компани",
      "line": "Ачилтын хугацааны бичиг баримтын алдааг зогсоож, дутуу нийлүүлэлтийн гомдолд уучлалт гуйж, байнгын худалдан авагчийн нөхцөлийг бодитоор батална."
    },
    "medical": {
      "title": "Эмнэлгийн зохицуулагч",
      "place": "Сөүлийн Каннам дахь олон улсын эмнэлэг",
      "line": "Эмчилгээний өмнө харшлын картыг тулгаж, удаан хүлээсэн өвчтөнийг тайвшруулж түрүүлж үзүүлэх, давтан ирэлтийн жорын зааварчилгааг өөрөө хийнэ."
    },
    "kbeauty": {
      "title": "K-Beauty зөвлөх",
      "place": "Сөүлийн Сонсү дахь салбар дэлгүүр",
      "line": "Эмзэг арьсны найрлага шалгах, татварын баримт болон бэлгийн гомдлыг шийдэх, байнгын зочны захиалгыг өөрөө хийнэ."
    },
    "cafe": {
      "title": "Кафе бариста",
      "place": "Сөүлийн Ённамдон кофе шоп",
      "line": "Сүүний харшлын овъёосны сүүтэй захиалга шалгах, хувийн аяганы хөнгөлөлт дахин тооцох, кофены үр нунтаглаж боох ажлыг өөрөө хийнэ."
    },
    "startup": {
      "title": "IT стартап оффис",
      "place": "Сөүлийн Сонсү бүтээгдэхүүний студи",
      "line": "Өглөөний уулзалтын API ба олон хэлний загвар шалгах, гаргалтын өмнөх алдааг зогсоох, түншийн танилцуулга бэлдэх хамтын ажиллагааг өөрөө хийнэ."
    },
    "airport": {
      "title": "Инчон нисэх буудлын бүртгэл",
      "place": "Инчон нисэх буудал 2-р терминал",
      "line": "Зөөврийн цэнэглэгчийг гар тээшинд шилжүүлэх, дамжин нисэх төхөөрөмжийн шошго сэргээх, VIP бүртгэлийг өөрөө хийнэ."
    },
    "care": {
      "title": "Асрагчийн ажлын ярилцлага",
      "place": "Асрамжийн байгууллагын ярилцлагын өрөө",
      "line": "Гурван ярилцлага авагчийн өмнө ажилд орох шалтгаан, асаргааны нөхцөл байдлын асуултад солонгосоор өөрөө хариулж үзэх бодит ярилцлагын дасгал юм."
    }
  },
  "en": {
    "hotel": {
      "title": "Hotel Front Desk",
      "place": "Five-star hotel lobby in Seoul",
      "line": "Check in three guests by speaking to them yourself: a business traveler with a video call, a guest with a room complaint, and a detail-minded regular."
    },
    "trade": {
      "title": "Export Sales and Trade",
      "place": "Export company in Gangnam, Seoul",
      "line": "Catch a typo before the shipping cutoff, apologize to a buyer over a short delivery, and confirm terms with a regular buyer, just like a real shift."
    },
    "medical": {
      "title": "Medical Coordinator",
      "place": "International clinic in Gangnam, Seoul",
      "line": "Match an allergy chart before a procedure, calm a patient kept waiting and arrange priority care, and explain a return visit prescription yourself."
    },
    "kbeauty": {
      "title": "K-Beauty Advisor",
      "place": "Flagship beauty store in Seongsu, Seoul",
      "line": "Check skincare ingredients for sensitive skin, calm a missing tax-refund claim, and handle a regular gift order in your own Korean voice."
    },
    "cafe": {
      "title": "Cafe Barista",
      "place": "Specialty cafe in Yeonnam, Seoul",
      "line": "Confirm an oat-milk decaf allergy order, fix a missed tumbler discount and shot error, and grind and gift-wrap beans for a regular."
    },
    "startup": {
      "title": "IT Startup Office",
      "place": "Product studio in Seongsu, Seoul",
      "line": "Sync morning standup API fields, halt a pre-release duplicate payment click bug, and lock in four-language demo prep with your team."
    },
    "airport": {
      "title": "Incheon Airport Check-in",
      "place": "Incheon Airport Terminal 2",
      "line": "Guide power-bank carry-on safety, fix missing fragile tags on tight transfers, and arrange VIP lounge passes in Korean."
    },
    "care": {
      "title": "Care Worker Job Interview",
      "place": "Care facility interview room",
      "line": "Face three interviewers and answer questions about your motivation and real care situations in your own Korean words."
    }
  },
  "vi": {
    "hotel": {
      "title": "Lễ tân khách sạn",
      "place": "Sảnh khách sạn 5 sao tại Seoul",
      "line": "Tự nói để làm thủ tục cho ba vị khách: người đi công tác sắp họp trực tuyến, khách phàn nàn về phòng và khách quen tinh tế."
    },
    "trade": {
      "title": "Kinh doanh quốc tế và xuất nhập khẩu",
      "place": "Công ty xuất khẩu tại Gangnam, Seoul",
      "line": "Chặn lỗi chính tả trong chứng từ trước giờ chốt xuất hàng, xin lỗi người mua vì giao thiếu hàng và chốt điều kiện với người mua quen như ca làm thật."
    },
    "medical": {
      "title": "Điều phối y tế",
      "place": "Phòng khám quốc tế tại Gangnam, Seoul",
      "line": "Tự mình đối chiếu hồ sơ dị ứng trước thủ thuật, trấn an bệnh nhân chờ lâu và sắp xếp khám ưu tiên, rồi hướng dẫn đơn thuốc khi tái khám."
    },
    "kbeauty": {
      "title": "Cố vấn K-Beauty",
      "place": "Cửa hàng chính hãng tại Seongsu, Seoul",
      "line": "Tự mình đối chiếu thành phần cho da nhạy cảm, xử lý khiếu nại thiếu hoàn thuế và quà tặng, chốt đơn quà tặng cho khách quen."
    },
    "cafe": {
      "title": "Nhân viên pha chế cà phê",
      "place": "Quán cà phê đặc sản tại Yeonnam, Seoul",
      "line": "Kiểm tra đơn sữa yến mạch decaf cho khách dị ứng sữa, xử lý sót giảm giá bình cá nhân và pha nhầm shot, xay hạt và gói quà cho khách quen."
    },
    "startup": {
      "title": "Văn phòng IT Startup",
      "place": "Studio sản phẩm tại Seongsu, Seoul",
      "line": "Kiểm tra trường API họp sáng, chặn lỗi bấm đúp thanh toán trước giờ phát hành và chốt chuẩn bị demo 4 ngôn ngữ cùng đồng đội."
    },
    "airport": {
      "title": "Quầy thủ tục sân bay Incheon",
      "place": "Nhà ga số 2 sân bay quốc tế Incheon",
      "line": "Hướng dẫn tách pin dự phòng xách tay, xử lý thiếu thẻ dễ vỡ khi nối chuyến và chuẩn bị thẻ phòng chờ VIP bằng tiếng Hàn."
    },
    "care": {
      "title": "Phỏng vấn nhân viên chăm sóc",
      "place": "Phòng phỏng vấn cơ sở chăm sóc",
      "line": "Luyện phỏng vấn thực cảnh cho vị trí nhân viên chăm sóc, tự trả lời bằng tiếng Hàn trước ba người phỏng vấn về động lực ứng tuyển và các tình huống chăm sóc."
    }
  },
  "zh": {
    "hotel": {
      "title": "酒店前台",
      "place": "首尔五星级酒店大堂",
      "line": "亲口为三位客人办理入住：赶着开视频会议的商务客、对房间不满的客人，还有细心的老顾客。"
    },
    "trade": {
      "title": "海外销售与贸易",
      "place": "首尔江南的出口公司",
      "line": "在装船截止前揪出单据错字，为漏发货向买家致歉，再与老买家敲定条件，就像真的在上班一样。"
    },
    "medical": {
      "title": "医疗协调员",
      "place": "首尔江南国际诊疗中心",
      "line": "术前核对过敏记录，安抚久等的患者并安排优先就诊，再亲自说明复诊处方。"
    },
    "kbeauty": {
      "title": "K-Beauty 美妆顾问",
      "place": "首尔圣水旗舰店",
      "line": "为敏感肌核对成分，处理免税单和赠品漏给的投诉，再为老顾客下礼盒订单。"
    },
    "cafe": {
      "title": "咖啡师",
      "place": "首尔延南洞精品咖啡馆",
      "line": "确认牛奶过敏客人的燕麦奶低因订单，补上漏掉的自带杯折扣重新结账，再为老顾客磨豆打包。"
    },
    "startup": {
      "title": "IT 初创公司办公室",
      "place": "首尔圣水产品工作室",
      "line": "在晨会上核对 API 和多语言设计稿，发布前 30 分钟拦下重复付款的点击错误，再和团队一起准备合作方演示。"
    },
    "airport": {
      "title": "仁川机场值机",
      "place": "仁川机场第二航站楼",
      "line": "提醒旅客随身携带充电宝并确认重量，补上转机音响设备漏贴的标签，再为 VIP 办理贵宾室手续。"
    },
    "care": {
      "title": "护理员求职面试",
      "place": "养老机构面试室",
      "line": "面对三位面试官，用韩语亲口回答求职动机和护理情境问题的实景面试练习。"
    }
  },
  "uz": {
    "hotel": {
      "title": "Mehmonxona qabulxonasi",
      "place": "Seuldagi besh yulduzli mehmonxona zali",
      "line": "Uch mehmonni oʻzingiz gapirib joylashtirasiz: videoqoʻngʻiroq kutayotgan xizmat safaridagi mehmon, xonadan norozi mehmon va eʼtiborli doimiy mijoz."
    },
    "trade": {
      "title": "Xorijiy savdo va eksport",
      "place": "Seul Gangnamdagi eksport kompaniyasi",
      "line": "Yuk joʻnatish muddatidan oldin hujjatdagi xatoni toping, kam yetkazilgan yuk uchun xaridordan uzr soʻrang va doimiy xaridor bilan shartlarni kelishing."
    },
    "medical": {
      "title": "Tibbiy koordinator",
      "place": "Seul Gangnamdagi xalqaro klinika",
      "line": "Muolajadan oldin allergiya kartasini solishtiring, uzoq kutgan bemorni tinchlantirib navbatsiz qabulga yoʻllang va takroriy tashrif retseptini tushuntiring."
    },
    "kbeauty": {
      "title": "K-Beauty maslahatchisi",
      "place": "Seul Seongsudagi flagman doʻkon",
      "line": "Sezgir teri uchun tarkibni tekshiring, soliq qaytarish cheki va sovgʻa tushib qolgani haqidagi shikoyatni hal qiling, doimiy mijozning sovgʻa toʻplami buyurtmasini oling."
    },
    "cafe": {
      "title": "Kafe baristasi",
      "place": "Seul Yeonnamdongdagi maxsus kofexona",
      "line": "Sutga allergiyasi bor mijozning suli suti va kofeinsiz buyurtmasini tekshiring, unutilgan termos chegirmasini qayta hisoblang, doimiy mijozga kofe donini maydalab qadoqlang."
    },
    "startup": {
      "title": "IT startap ofisi",
      "place": "Seul Seongsudagi mahsulot studiyasi",
      "line": "Ertalabki yigʻilishda API va koʻp tilli maketlarni tekshiring, chiqarishdan 30 daqiqa oldin ikki marta toʻlov xatosini toʻxtating va hamkorlar taqdimotini jamoa bilan tayyorlang."
    },
    "airport": {
      "title": "Incheon aeroportida roʻyxatdan oʻtish",
      "place": "Incheon aeroporti 2-terminal",
      "line": "Powerbankni qoʻl yukiga ajratib ogʻirlikni tekshiring, tranzit audio uskunadagi tushib qolgan yorliqni tiklang va VIP zal rasmiyatini bajaring."
    },
    "care": {
      "title": "Parvarish xodimi ish suhbati",
      "place": "Parvarish muassasasining suhbat xonasi",
      "line": "Uch nafar suhbatdosh oldida ishga kirish sababingiz va parvarish holatlari haqidagi savollarga koreys tilida oʻzingiz javob beradigan jonli suhbat mashqi."
    }
  }
});

const SAMPLE_KO_LINE = Object.freeze({
  hotel: '15분 뒤에 화상회의가 있어서 조용한 고층 방으로 빨리 될까요?',
  airport: '안녕하세요, 강유찬입니다. 도쿄행 체크인하려는데 캐리어가 25킬로그램이고 안에 보조배터리가 들어 있어요. 그냥 위탁해도 될까요?'
});

export const COPY = Object.freeze({
  ko: {
    title: 'SYNK PATH | 대학 어학당과 유학원을 위한 실사 VR 한국어 도입 안내',
    nextTitle: "8개 실사 체험 로비",
    nextSub: "호텔, 무역, 의료, 뷰티, 카페, 스타트업, 인천공항, 요양 면접을 지금 바로 열어 보세요",
    footAsk: "무엇이든 물어보세요",
    footLobby: "일터 로비",
    footReserve: "도입 신청",
    description: '별도 VR 헤드셋 없이 교실 PC와 학생 스마트폰 브라우저만으로 바로 여는 7개 한국 일터 실사 VR, 6개국어 동시 자막, 4주 수업 자료, 박람회 무인 키오스크 기관 도입 안내와 A4 인쇄 제안서입니다.',
    langLabel: '언어 선택',
    navLobby: '일터 로비 열기',
    navPrint: 'A4 제안서 인쇄',
    printHead: 'SYNK PATH 기관 도입 제안서',
    tag: '대학교 국제처, 한국어 어학당, 유학원 기관 도입 안내',
    h1: '별도 VR 장비 없이 교실과 박람회에서 바로 여는 한국 일터 실사 회화',
    lead: '앱 설치나 회원 가입 없이 학생 스마트폰과 교실 PC 브라우저만으로 7개 한국 실사 일터와 요양보호사 지원 면접을 바로 시작합니다. 한 교실에 모인 6개국 유학생이 각자 자기 모국어 힌트를 켜고 같은 한국어 장면을 동시에 연습합니다.',
    heroPrimaryCta: '시범 수업과 기관 안내 신청',
    heroSecondaryCta: 'A4 제안서 인쇄 및 PDF 저장',
    heroLobbyCta: '8개 실사 체험 직접 열어 보기',
    benefitsTitle: '기관이 바로 얻는 네 가지',
    benefits: [
      { title: '장비 부담 0원', body: '고가 VR 헤드셋이나 전용 앱 설치 없이 교실 PC, 태블릿, 학생 스마트폰 웹 브라우저에서 링크나 QR 한 번으로 바로 열립니다.' },
      { title: '6개국어 동시 수업', body: '한국어, 몽골어, 영어, 베트남어, 중국어, 우즈베크어 힌트 자막을 각자 기기에서 즉시 전환해 다국적 반을 한 번에 지도합니다.' },
      { title: '실제 인물 음성과 말하기', body: '기계 음성이 아닌 실제 출연진의 현장 음성과 영상으로 0.8배속 따라 말하기, 블라인드 듣기 퀴즈, 직접 말로 응대하는 실전 연습까지 이어집니다.' },
      { title: '개인정보 없는 교실 운영', body: '학생 계정 가입이나 음성 서버 업로드 없이 브라우저 안에서만 완주 도장과 체험 기록 카드를 만들어 반 단체방 과제로 바로 확인할 수 있습니다.' }
    ],
    audioSectionTitle: '실제 일터 장면 음성 미리 들어 보기',
    audioSectionSub: '기계 합성음이 아닌 실제 출연진의 현장 한국어 억양을 1.0배속과 0.8배속으로 바로 확인해 보세요.',
    audioPlay: '재생',
    audioStop: '정지',
    audioSlow: '0.8배속',
    audioPlayAria: '{label} 재생',
    audioSlowAria: '{label} 0.8배속',
    cardCtaAria: '{title} 체험 바로 열기',
    samples: {
      hotel: { label: '호텔 프런트 체크인', speaker: '김준호 손님', line: SAMPLE_KO_LINE.hotel },
      airport: { label: '인천공항 체크인 안전 안내', speaker: '강유찬 승객', line: SAMPLE_KO_LINE.airport }
    },
    galleryTitle: '지금 바로 열어 볼 수 있는 8개 실사 체험',
    gallerySub: '카드를 누르면 학생이 보는 실제 화면 그대로 새 창에서 열립니다.',
    cardCta: '체험 바로 열기',
    cards: null,
    scenarioTitle: '현장에서 바로 쓰는 두 가지 운영 방식',
    scenario1Title: '어학당과 대학 4주 실전 한국어 수업',
    scenario1Body: '매주 45분 회화 수업에 맞춰 1주차 호텔과 카페, 2주차 K-뷰티와 의료 코디네이터, 3주차 무역과 IT 스타트업, 4주차 인천공항과 요양보호사 지원 면접을 수업에 바로 활용할 수 있습니다. 로비의 교실 수업 자료에서 큰 화면 발표 모드를 바로 열고, 흰 바탕 A4 학생 과제 워크시트도 무료로 내려받을 수 있습니다.',
    scenario1Cta: '교실 수업 자료 바로 열기',
    scenario2Title: '입학 박람회와 유학 설명회 무인 체험 부스',
    scenario2Body: '태블릿이나 노트북에서 키오스크 모드를 켜 두면 30초 동안 조작이 없을 때 자동으로 앞 손님 기록을 지우고 7개 일터 홍보 대기 화면으로 돌아옵니다. A4 부스 스탠드 포스터와 포켓 미니 QR 카드도 6개 언어로 즉시 출력할 수 있습니다.',
    scenario2Cta: '박람회 키오스크 미리 보기',
    curriculumTitle: '4주 수업 진행표',
    curriculumHead: ['주차', '일터', '수업에서 연습하는 말'],
    curriculum: [
      ['1주차', '호텔 프런트, 카페 바리스타', '손님 맞이, 주문 확인, 정중한 사과'],
      ['2주차', 'K-뷰티 어드바이저, 의료 코디네이터', '성분과 알레르기 확인, 기다리는 분 안내'],
      ['3주차', '해외영업과 무역, IT 스타트업 오피스', '서류 확인, 회의 보고, 문제 상황 공유'],
      ['4주차', '인천공항 체크인, 요양보호사 지원 면접', '안전 규정 안내, 면접 답변 말하기']
    ],
    stepsTitle: '시범 도입은 세 단계로 가볍게 시작합니다',
    steps: [
      { title: '1. 8개 실사 체험 직접 확인', body: '지금 이 페이지에서 담당 선생님과 상담 직원이 스마트폰이나 PC로 직접 체험해 봅니다.' },
      { title: '2. 무상 시범 수업과 부스 키트 적용', body: '로비의 교실 수업 워크시트와 박람회 포스터를 인쇄해 실제 반이나 설명회 부스에서 바로 써 봅니다.' },
      { title: '3. 2027년 2월 정식 출시 기관 우선 안내', body: '사전 문의를 남겨 두시면 2027년 2월 정식 출시 때 기관용 계정과 추가 일터 소식을 가장 먼저 안내해 드립니다.' }
    ],
    qrTitle: '휴대폰 카메라로 바로 열어 보세요',
    qrLobbyLabel: '학생 체험 로비 바로 열기',
    qrReserveLabel: '기관 시범 도입 문의 남기기',
    footerDraft: '체험 시안 | 2027년 2월 정식 출시 예정',
    footerNote: 'SYNK는 입학이나 비자, 취업 결과를 약속하지 않으며, 준비 과정과 현장 체험을 돕습니다.'
  },
  mn: {
    title: 'SYNK PATH | Их сургууль, хэлний төв, сургалтын агентлагт зориулсан бодит VR солонгос хэлний танилцуулга',
    nextTitle: "8 бодит ажлын байрны лобби",
    nextSub: "Зочид буудал, худалдаа, эмнэлэг, гоо сайхан, кафе, стартап, Инчон нисэх буудал, асрагчийн ярилцлагыг одоо нээгээрэй",
    footAsk: "Асуух зүйл байвал холбогдоорой",
    footLobby: "Ажлын байрны лобби",
    footReserve: "Туршилтын хүсэлт",
    description: 'Тусгай VR дуулга шаардлагагүй, ангийн компьютер болон оюутны ухаалаг утасны хөтчөөр шууд нээгддэг Солонгосын 7 ажлын байрны бодит VR, 6 хэлний зэрэгцээ хадмал, 4 долоо хоногийн хичээлийн багц, үзэсгэлэнгийн бие даасан киоскийн байгууллагын танилцуулга ба A4 хэвлэх санал.',
    langLabel: 'Хэл сонгох',
    navLobby: 'Ажлын байрны лобби нээх',
    navPrint: 'A4 санал хэвлэх',
    printHead: 'SYNK PATH байгууллагын нэвтрүүлэх санал',
    tag: 'Их сургуулийн гадаад харилцаа, солонгос хэлний төв, сургалтын агентлагт зориулсан танилцуулга',
    h1: 'Тусгай VR төхөөрөмжгүйгээр анги болон үзэсгэлэнд шууд нээгддэг Солонгосын ажлын байрны бодит харилцан яриа',
    lead: 'Апп суулгах, бүртгүүлэх шаардлагагүй. Оюутны ухаалаг утас болон ангийн компьютерийн хөтчөөр Солонгосын 7 бодит ажлын байр, асрагчийн ажлын ярилцлагыг шууд эхлүүлнэ. Нэг ангид суусан 6 орны оюутан тус бүр өөрийн эх хэлний зөвлөмжийг асааж, ижил солонгос үзэгдлийг зэрэг давтана.',
    heroPrimaryCta: 'Туршилтын хичээл ба байгууллагын танилцуулга хүсэх',
    heroSecondaryCta: 'A4 санал хэвлэх эсвэл PDF хадгалах',
    heroLobbyCta: '8 бодит туршлагыг өөрөө нээж үзэх',
    benefitsTitle: 'Байгууллагад шууд өгөх дөрвөн давуу тал',
    benefits: [
      { title: 'Төхөөрөмжийн зардал 0', body: 'Үнэтэй VR дуулга, тусгай апп суулгахгүйгээр ангийн компьютер, таблет, оюутны ухаалаг утасны хөтчөөс холбоос эсвэл QR-ээр шууд нээгдэнэ.' },
      { title: '6 хэлээр зэрэг хичээллэх', body: 'Солонгос, монгол, англи, вьетнам, хятад, узбек хэлний зөвлөмж хадмалыг тус бүр өөрийн төхөөрөмж дээр шууд сольж, олон үндэстний ангийг нэг дор заана.' },
      { title: 'Жинхэнэ хүний дуу хоолой ба ярих дасгал', body: 'Машины дуу биш, жинхэнэ жүжигчдийн газар дээрх дуу хоолой, бичлэгээр 0.8 хурдаар дагаж ярих, сохор сонсгол асуулт, өөрийн яриагаар үйлчлэх бодит дасгал хүртэл үргэлжилнэ.' },
      { title: 'Хувийн мэдээлэлгүй ангийн ажиллагаа', body: 'Оюутны бүртгэл, дууг сервер рүү илгээх шаардлагагүй. Хөтөч дотроо л дуусгасан тамга, туршлагын картыг үүсгэж, ангийн групп чатад даалгавар болгон шууд шалгана.' }
    ],
    audioSectionTitle: 'Бодит ажлын байрны үзэгдлийн дууг урьдчилан сонсох',
    audioSectionSub: 'Машины нийлэг дуу биш, жинхэнэ жүжигчдийн газар дээрх солонгос аялгыг 1.0 болон 0.8 хурдаар шууд сонсоорой.',
    audioPlay: 'Тоглуулах',
    audioStop: 'Зогсоох',
    audioSlow: '0.8 хурд',
    audioPlayAria: '{label} тоглуулах',
    audioSlowAria: '{label} 0.8 хурдаар',
    cardCtaAria: '{title} туршлагыг шууд нээх',
    samples: {
      hotel: { label: 'Зочид буудлын хүлээн авахын бүртгэл', speaker: 'Зочин Ким Жүнхо', line: SAMPLE_KO_LINE.hotel },
      airport: { label: 'Инчон нисэх буудлын бүртгэлийн аюулгүй байдлын заавар', speaker: 'Зорчигч Кан Юүчан', line: SAMPLE_KO_LINE.airport }
    },
    galleryTitle: 'Одоо шууд нээж болох 8 бодит туршлага',
    gallerySub: 'Карт дээр дарахад оюутны харах дэлгэц яг тэр чигээрээ шинэ цонхонд нээгдэнэ.',
    cardCta: 'Туршлагыг шууд нээх',
    cards: null,
    scenarioTitle: 'Газар дээр шууд хэрэглэх хоёр арга',
    scenario1Title: 'Хэлний төв, их сургуулийн 4 долоо хоногийн бодит солонгос хэлний хичээл',
    scenario1Body: '7 хоног бүрийн 45 минутын ярианы хичээлд 1-р долоо хоногт зочид буудал ба кафе, 2-рт K-Beauty ба эмнэлгийн зохицуулагч, 3-рт худалдаа ба IT стартап, 4-рт Инчон нисэх буудал ба асрагчийн ажлын ярилцлагыг хичээлдээ шууд ашиглаж болно. Лоббигийн ангийн хичээлийн материалаас том дэлгэцийн танилцуулгын горимыг шууд нээж, цагаан дэвсгэртэй A4 оюутны даалгаврын хуудсыг ч үнэгүй татаж авах боломжтой.',
    scenario1Cta: 'Ангийн хичээлийн материалыг шууд нээх',
    scenario2Title: 'Элсэлтийн үзэсгэлэн, гадаадад суралцах танилцуулгын бие даасан туршлагын лангуу',
    scenario2Body: 'Таблет эсвэл зөөврийн компьютер дээр киоскийн горимыг асаахад 30 секунд хөдөлгөөнгүй байвал өмнөх зочны бичлэгийг автоматаар арилгаж, 7 ажлын байрны сурталчилгааны хүлээлгийн дэлгэц рүү буцна. A4 лангууны зурагт хуудас, халаасны жижиг QR картыг 6 хэлээр шууд хэвлэж болно.',
    scenario2Cta: 'Үзэсгэлэнгийн киоскийг урьдчилан үзэх',
    curriculumTitle: '4 долоо хоногийн хичээлийн хуваарь',
    curriculumHead: ['Долоо хоног', 'Ажлын байр', 'Хичээлээр дадлагажих яриа'],
    curriculum: [
      ['1-р долоо хоног', 'Зочид буудлын хүлээн авах, Кафе бариста', 'Зочин угтах, захиалга шалгах, эелдэг уучлалт'],
      ['2-р долоо хоног', 'K-Beauty зөвлөх, Эмнэлгийн зохицуулагч', 'Найрлага ба харшил шалгах, хүлээж буй хүнд заавар өгөх'],
      ['3-р долоо хоног', 'Гадаад борлуулалт ба худалдаа, IT стартап оффис', 'Бичиг баримт шалгах, хурлын тайлан, асуудал хуваалцах'],
      ['4-р долоо хоног', 'Инчон нисэх буудлын бүртгэл, Асрагчийн ажлын ярилцлага', 'Аюулгүй байдлын журам тайлбарлах, ярилцлагын хариулт']
    ],
    stepsTitle: 'Туршилтын нэвтрүүлэлтийг гурван алхмаар хөнгөхөн эхлүүлнэ',
    steps: [
      { title: '1. 8 бодит туршлагыг өөрөө үзэх', body: 'Энэ хуудаснаас хариуцсан багш, зөвлөх ажилтан ухаалаг утас эсвэл компьютерээр өөрөө туршиж үзнэ.' },
      { title: '2. Үнэгүй туршилтын хичээл ба лангууны багц', body: 'Лоббигийн ангийн даалгаврын хуудас, үзэсгэлэнгийн зурагт хуудсыг хэвлэж, бодит анги эсвэл танилцуулгын лангуунд шууд хэрэглэнэ.' },
      { title: '3. 2027 оны 2-р сарын албан ёсны нээлтэд байгууллагад түрүүлж мэдэгдэнэ', body: 'Урьдчилан хүсэлт үлдээвэл 2027 оны 2-р сард албан ёсоор нээгдэхэд байгууллагын бүртгэл, нэмэлт ажлын байрны мэдээг хамгийн түрүүнд хүргэнэ.' }
    ],
    qrTitle: 'Утасны камераар шууд нээгээрэй',
    qrLobbyLabel: 'Оюутны туршлагын лоббиг нээх',
    qrReserveLabel: 'Байгууллагын туршилтын хүсэлт үлдээх',
    footerDraft: 'Туршилтын хувилбар | 2027 оны 2-р сард албан ёсоор нээгдэнэ',
    footerNote: 'SYNK нь элсэлт, виз, ажилд орох үр дүнг амлахгүй бөгөөд бэлтгэл болон газар дээрх туршлагад туслана.'
  },
  en: {
    title: 'SYNK PATH | Live VR Korean for University Language Institutes and Study Abroad Agencies',
    nextTitle: "Eight live workplace lobby",
    nextSub: "Open hotel, trade, medical, beauty, cafe, startup, Incheon airport, and care interview right now",
    footAsk: "Ask us anything",
    footLobby: "Workplace lobby",
    footReserve: "Request pilot",
    description: 'Institution guide and printable A4 proposal for SYNK PATH: seven live Korean workplace VR scenes that open in classroom PC and student phone browsers with no headset, hints in six languages, four-week class materials and an unattended fair kiosk.',
    langLabel: 'Choose language',
    navLobby: 'Open workplace lobby',
    navPrint: 'Print A4 proposal',
    printHead: 'SYNK PATH institution proposal',
    tag: 'For international offices, Korean language institutes and study abroad agencies',
    h1: 'Live Korean workplace conversation that opens in class or at a fair with no VR headset',
    lead: 'No app install and no sign-up. Students start seven live Korean workplaces and the Care Worker Job Interview right in a phone or classroom PC browser. Students from six countries in one room each turn on hints in their own language and practice the same Korean scene together.',
    heroPrimaryCta: 'Request a trial class and institution briefing',
    heroSecondaryCta: 'Print the A4 proposal or save as PDF',
    heroLobbyCta: 'Open all 8 live scenes yourself',
    benefitsTitle: 'Four things your institution gets right away',
    benefits: [
      { title: 'No equipment cost', body: 'No expensive VR headset or dedicated app. It opens from one link or QR code in the web browser of a classroom PC, a tablet or a student phone.' },
      { title: 'One class, six languages', body: 'Each student switches hint subtitles in Korean, Mongolian, English, Vietnamese, Chinese or Uzbek on their own device, so one teacher can guide a multinational class at once.' },
      { title: 'Real voices and real speaking', body: 'Students hear real cast members on location, not machine voices, then shadow at 0.8x speed, take blind listening quizzes and answer customers out loud.' },
      { title: 'A classroom with no personal data', body: 'No student accounts and no voice uploads to a server. Completion stamps and activity cards are made inside the browser, ready to check as homework in the class group chat.' }
    ],
    audioSectionTitle: 'Listen to real workplace scenes',
    audioSectionSub: 'Hear the on-location Korean of real cast members, not synthetic voices, at 1.0x and 0.8x speed.',
    audioPlay: 'Play',
    audioStop: 'Stop',
    audioSlow: '0.8x speed',
    audioPlayAria: 'Play {label}',
    audioSlowAria: '{label} at 0.8x speed',
    cardCtaAria: 'Open the {title} scene',
    samples: {
      hotel: { label: 'Hotel front desk check-in', speaker: 'Guest Junho Kim', line: SAMPLE_KO_LINE.hotel },
      airport: { label: 'Incheon Airport check-in safety guidance', speaker: 'Passenger Kang Yuchan', line: SAMPLE_KO_LINE.airport }
    },
    galleryTitle: '8 live scenes you can open right now',
    gallerySub: 'Tap a card to open exactly what students see in a new window.',
    cardCta: 'Open this scene',
    cards: null,
    scenarioTitle: 'Two ways to run it on site',
    scenario1Title: 'A four-week practical Korean course for language institutes and universities',
    scenario1Body: 'Fit it into a weekly 45-minute conversation class: hotel and cafe in week 1, K-beauty and the medical coordinator in week 2, trade and an IT startup in week 3, and Incheon Airport and the care worker job interview in week 4. From the class materials in the lobby you can open the big-screen presentation mode right in the browser, and download white A4 student worksheets for free.',
    scenario1Cta: 'Open the class materials',
    scenario2Title: 'An unattended booth for admission fairs and study abroad info sessions',
    scenario2Body: 'Turn on kiosk mode on a tablet or laptop. After 30 seconds without input it clears the previous visitor and returns to an attract screen showing the seven workplaces. A4 booth stand posters and pocket QR cards print right away in six languages.',
    scenario2Cta: 'Preview the fair kiosk',
    curriculumTitle: 'Four-week class plan',
    curriculumHead: ['Week', 'Workplaces', 'Speaking practiced in class'],
    curriculum: [
      ['Week 1', 'Hotel Front Desk, Cafe Barista', 'Greeting guests, confirming orders, polite apologies'],
      ['Week 2', 'K-Beauty Advisor, Medical Coordinator', 'Checking ingredients and allergies, guiding people who wait'],
      ['Week 3', 'Export Sales and Trade, IT Startup Office', 'Checking documents, meeting updates, sharing a problem'],
      ['Week 4', 'Incheon Airport Check-in, Care Worker Job Interview', 'Explaining safety rules, answering interview questions']
    ],
    stepsTitle: 'Start a trial in three easy steps',
    steps: [
      { title: '1. Try all 8 live scenes', body: 'Teachers and advisors open them from this page on a phone or PC and try them first hand.' },
      { title: '2. Run a free trial class and booth kit', body: 'Print the lobby class worksheets and fair posters and use them in a real class or info session booth.' },
      { title: '3. Priority notice for the February 2027 launch', body: 'Leave an early inquiry and we will tell you first about institution accounts and new workplaces when we launch in February 2027.' }
    ],
    qrTitle: 'Open with your phone camera',
    qrLobbyLabel: 'Open the student lobby',
    qrReserveLabel: 'Send an institution trial inquiry',
    footerDraft: 'Preview build | Launching February 2027',
    footerNote: 'SYNK does not promise admission, visa or job outcomes. We help with preparation and hands-on practice.'
  },
  vi: {
    title: 'SYNK PATH | Hướng dẫn triển khai tiếng Hàn VR thực cảnh cho viện ngôn ngữ đại học và trung tâm du học',
    nextTitle: "Sảnh tám trải nghiệm thực tế",
    nextSub: "Mở ngay khách sạn, thương mại, y tế, làm đẹp, cà phê, khởi nghiệp, sân bay Incheon và phỏng vấn chăm sóc",
    footAsk: "Liên hệ với chúng tôi",
    footLobby: "Sảnh nơi làm việc",
    footReserve: "Đăng ký dùng thử",
    description: 'Hướng dẫn dành cho tổ chức và bản đề xuất in khổ A4: 7 nơi làm việc Hàn Quốc dạng VR thực cảnh mở ngay trên trình duyệt máy tính lớp học và điện thoại sinh viên mà không cần kính VR, phụ đề gợi ý 6 ngôn ngữ, gói bài học 4 tuần và kiosk tự phục vụ cho hội chợ.',
    langLabel: 'Chọn ngôn ngữ',
    navLobby: 'Mở sảnh nơi làm việc',
    navPrint: 'In đề xuất A4',
    printHead: 'Đề xuất triển khai SYNK PATH cho tổ chức',
    tag: 'Dành cho phòng hợp tác quốc tế, viện tiếng Hàn và trung tâm du học',
    h1: 'Hội thoại thực cảnh tại nơi làm việc Hàn Quốc, mở ngay trong lớp học và hội chợ mà không cần thiết bị VR',
    lead: 'Không cần cài ứng dụng hay đăng ký tài khoản. Chỉ với trình duyệt trên điện thoại sinh viên và máy tính lớp học, các em bắt đầu ngay 7 nơi làm việc thực cảnh và buổi phỏng vấn nhân viên chăm sóc. Du học sinh từ 6 quốc gia trong cùng một lớp tự bật gợi ý bằng tiếng mẹ đẻ và cùng luyện một cảnh tiếng Hàn.',
    heroPrimaryCta: 'Đăng ký lớp học thử và buổi giới thiệu',
    heroSecondaryCta: 'In đề xuất A4 hoặc lưu PDF',
    heroLobbyCta: 'Tự mở 8 trải nghiệm thực cảnh',
    benefitsTitle: 'Bốn lợi ích tổ chức nhận được ngay',
    benefits: [
      { title: 'Không tốn chi phí thiết bị', body: 'Không cần kính VR đắt tiền hay ứng dụng riêng. Chỉ một đường link hoặc mã QR là mở được trên trình duyệt của máy tính lớp học, máy tính bảng và điện thoại sinh viên.' },
      { title: 'Một lớp, sáu ngôn ngữ', body: 'Mỗi em tự chuyển phụ đề gợi ý tiếng Hàn, Mông Cổ, Anh, Việt, Trung hoặc Uzbek trên thiết bị của mình, giúp giáo viên hướng dẫn lớp đa quốc tịch cùng lúc.' },
      { title: 'Giọng người thật và luyện nói', body: 'Không phải giọng máy mà là giọng và video của diễn viên thật tại hiện trường, tiếp nối bằng nói đuổi tốc độ 0.8, câu đố nghe không nhìn và luyện trả lời khách bằng lời nói.' },
      { title: 'Lớp học không cần thông tin cá nhân', body: 'Không đăng ký tài khoản sinh viên, không tải giọng nói lên máy chủ. Con dấu hoàn thành và thẻ trải nghiệm được tạo ngay trong trình duyệt để kiểm tra bài tập qua nhóm chat của lớp.' }
    ],
    audioSectionTitle: 'Nghe thử giọng trong cảnh làm việc thật',
    audioSectionSub: 'Không phải giọng tổng hợp mà là ngữ điệu tiếng Hàn tại hiện trường của diễn viên thật, nghe ngay ở tốc độ 1.0 và 0.8.',
    audioPlay: 'Phát',
    audioStop: 'Dừng',
    audioSlow: 'Tốc độ 0.8',
    audioPlayAria: 'Phát {label}',
    audioSlowAria: '{label} tốc độ 0.8',
    cardCtaAria: 'Mở trải nghiệm {title}',
    samples: {
      hotel: { label: 'Làm thủ tục tại lễ tân khách sạn', speaker: 'Khách hàng Kim Junho', line: SAMPLE_KO_LINE.hotel },
      airport: { label: 'Hướng dẫn an toàn khi làm thủ tục ở sân bay Incheon', speaker: 'Hành khách Kang Yuchan', line: SAMPLE_KO_LINE.airport }
    },
    galleryTitle: '8 trải nghiệm thực cảnh có thể mở ngay',
    gallerySub: 'Bấm vào thẻ để mở đúng màn hình sinh viên nhìn thấy trong cửa sổ mới.',
    cardCta: 'Mở trải nghiệm',
    cards: null,
    scenarioTitle: 'Hai cách vận hành dùng được ngay',
    scenario1Title: 'Khóa tiếng Hàn thực hành 4 tuần cho viện ngôn ngữ và đại học',
    scenario1Body: 'Lồng vào tiết hội thoại 45 phút mỗi tuần: tuần 1 khách sạn và quán cà phê, tuần 2 K-beauty và điều phối y tế, tuần 3 xuất nhập khẩu và IT Startup, tuần 4 sân bay Incheon và phỏng vấn nhân viên chăm sóc. Từ tài liệu lớp học trong sảnh, thầy cô mở ngay chế độ trình chiếu màn hình lớn trên trình duyệt và tải miễn phí phiếu bài tập A4 nền trắng cho sinh viên.',
    scenario1Cta: 'Mở ngay tài liệu lớp học',
    scenario2Title: 'Gian trải nghiệm tự phục vụ tại hội chợ tuyển sinh và hội thảo du học',
    scenario2Body: 'Bật chế độ kiosk trên máy tính bảng hoặc laptop. Sau 30 giây không thao tác, hệ thống tự xóa lượt của khách trước và quay về màn hình chờ giới thiệu 7 nơi làm việc. Áp phích đứng A4 và thẻ QR bỏ túi in được ngay bằng 6 ngôn ngữ.',
    scenario2Cta: 'Xem trước kiosk hội chợ',
    curriculumTitle: 'Lịch học 4 tuần',
    curriculumHead: ['Tuần', 'Nơi làm việc', 'Mẫu câu luyện trong giờ học'],
    curriculum: [
      ['Tuần 1', 'Lễ tân khách sạn, Nhân viên pha chế cà phê', 'Đón khách, xác nhận đơn, xin lỗi lịch sự'],
      ['Tuần 2', 'Cố vấn K-Beauty, Điều phối y tế', 'Hỏi thành phần và dị ứng, hướng dẫn người đang chờ'],
      ['Tuần 3', 'Kinh doanh quốc tế và xuất nhập khẩu, Văn phòng IT Startup', 'Kiểm tra chứng từ, báo cáo họp, chia sẻ sự cố'],
      ['Tuần 4', 'Quầy thủ tục sân bay Incheon, Phỏng vấn nhân viên chăm sóc', 'Giải thích quy định an toàn, trả lời phỏng vấn']
    ],
    stepsTitle: 'Bắt đầu thí điểm nhẹ nhàng trong ba bước',
    steps: [
      { title: '1. Tự xem 8 trải nghiệm thực cảnh', body: 'Giáo viên phụ trách và tư vấn viên mở ngay từ trang này trên điện thoại hoặc máy tính để tự trải nghiệm.' },
      { title: '2. Áp dụng lớp học thử miễn phí và bộ gian hàng', body: 'In phiếu bài tập lớp học và áp phích hội chợ trong sảnh để dùng ngay trong lớp thật hoặc gian hội thảo.' },
      { title: '3. Ưu tiên báo tin khi ra mắt chính thức tháng 2 năm 2027', body: 'Để lại yêu cầu trước, chúng tôi sẽ báo sớm nhất về tài khoản tổ chức và nơi làm việc mới khi ra mắt chính thức vào tháng 2 năm 2027.' }
    ],
    qrTitle: 'Mở ngay bằng camera điện thoại',
    qrLobbyLabel: 'Mở sảnh trải nghiệm cho sinh viên',
    qrReserveLabel: 'Gửi yêu cầu thí điểm cho tổ chức',
    footerDraft: 'Bản thử nghiệm | Dự kiến ra mắt chính thức tháng 2 năm 2027',
    footerNote: 'SYNK không hứa hẹn kết quả nhập học, thị thực hay việc làm. Chúng tôi hỗ trợ quá trình chuẩn bị và trải nghiệm thực tế.'
  },
  zh: {
    title: 'SYNK PATH | 面向大学语言院与留学机构的实景 VR 韩语引进指南',
    nextTitle: "八个实景职场大厅",
    nextSub: "立即体验酒店、贸易、医疗、美妆、咖啡、创业、仁川机场与护理员面试",
    footAsk: "欢迎随时咨询",
    footLobby: "职场大厅",
    footReserve: "申请试课",
    description: '无需 VR 头显，教室电脑和学生手机浏览器即可打开的 7 个韩国职场实景 VR、六种语言同步字幕、四周课程包、展会无人值守自助模式的机构引进指南与 A4 打印提案。',
    langLabel: '选择语言',
    navLobby: '打开职场大厅',
    navPrint: '打印 A4 提案',
    printHead: 'SYNK PATH 机构引进提案',
    tag: '面向大学国际处、韩国语学堂与留学机构的引进指南',
    h1: '无需 VR 设备，在教室和展会直接打开的韩国职场实景会话',
    lead: '无需安装应用，也无需注册。学生用手机或教室电脑的浏览器就能立即开始 7 个韩国实景职场和护理员求职面试。同一间教室里来自六个国家的留学生，各自打开母语提示，同时练习同一段韩语场景。',
    heroPrimaryCta: '申请试听课与机构介绍',
    heroSecondaryCta: '打印 A4 提案或保存为 PDF',
    heroLobbyCta: '亲自打开 8 个实景体验',
    benefitsTitle: '机构马上就能获得的四点',
    benefits: [
      { title: '设备费用为零', body: '无需昂贵的 VR 头显或专用应用，教室电脑、平板和学生手机的网页浏览器扫一次 QR 或点一次链接即可打开。' },
      { title: '一堂课六种语言', body: '韩语、蒙古语、英语、越南语、中文、乌兹别克语提示字幕可在各自设备上即时切换，一位老师就能同时带好多国籍班级。' },
      { title: '真人声音与开口练习', body: '不是机器声音，而是真实演员的现场声音与影像，接着进行 0.8 倍速跟读、盲听小测验，以及亲口应对顾客的实战练习。' },
      { title: '不收集个人信息的课堂', body: '无需学生注册账号，也不把声音上传到服务器。完成印章和体验记录卡只在浏览器内生成，可直接在班级群里作为作业查看。' }
    ],
    audioSectionTitle: '先听一听真实职场场景的声音',
    audioSectionSub: '不是合成语音，而是真实演员在现场的韩语语调，可用 1.0 倍速和 0.8 倍速立即试听。',
    audioPlay: '播放',
    audioStop: '停止',
    audioSlow: '0.8 倍速',
    audioPlayAria: '播放{label}',
    audioSlowAria: '{label} 0.8 倍速',
    cardCtaAria: '立即打开{title}体验',
    samples: {
      hotel: { label: '酒店前台入住办理', speaker: '客人 金俊浩', line: SAMPLE_KO_LINE.hotel },
      airport: { label: '仁川机场值机安全说明', speaker: '乘客 姜裕灿', line: SAMPLE_KO_LINE.airport }
    },
    galleryTitle: '现在就能打开的 8 个实景体验',
    gallerySub: '点击卡片，即可在新窗口中打开学生看到的真实画面。',
    cardCta: '立即打开体验',
    cards: null,
    scenarioTitle: '现场即可使用的两种运营方式',
    scenario1Title: '语学堂与大学的四周实战韩语课',
    scenario1Body: '配合每周 45 分钟的会话课，第一周酒店与咖啡馆，第二周 K-Beauty 与医疗协调员，第三周贸易与 IT 初创公司，第四周仁川机场与护理员求职面试，都能直接用在课堂上。在大厅的课堂教学资料里可以直接在浏览器中打开大屏演示模式，白底 A4 学生作业单也能免费下载。',
    scenario1Cta: '立即打开课堂教学资料',
    scenario2Title: '招生展会与留学说明会的无人值守体验展位',
    scenario2Body: '在平板或笔记本上打开自助模式后，30 秒无人操作时会自动清除上一位访客的记录，回到展示 7 个职场的待机画面。A4 展位立式海报和口袋 QR 小卡也能以六种语言立即打印。',
    scenario2Cta: '预览展会自助模式',
    curriculumTitle: '四周课程安排',
    curriculumHead: ['周次', '职场', '课堂练习的表达'],
    curriculum: [
      ['第 1 周', '酒店前台、咖啡师', '迎接客人、确认点单、礼貌致歉'],
      ['第 2 周', 'K-Beauty 美妆顾问、医疗协调员', '确认成分与过敏、引导等候的人'],
      ['第 3 周', '海外销售与贸易、IT 初创公司办公室', '核对文件、会议汇报、说明问题'],
      ['第 4 周', '仁川机场值机、护理员求职面试', '说明安全规定、回答面试问题']
    ],
    stepsTitle: '试点引进只需轻松三步',
    steps: [
      { title: '1. 亲自打开 8 个实景体验', body: '负责老师和咨询人员现在就可以在本页用手机或电脑亲自体验。' },
      { title: '2. 免费试听课与展位套件', body: '打印大厅里的课堂作业单和展会海报，直接用于真实班级或说明会展位。' },
      { title: '3. 2027 年 2 月正式上线时机构优先通知', body: '提前留下咨询，2027 年 2 月正式上线时我们会第一时间告知机构账号和新增职场的消息。' }
    ],
    qrTitle: '用手机相机直接打开',
    qrLobbyLabel: '打开学生体验大厅',
    qrReserveLabel: '提交机构试点咨询',
    footerDraft: '体验样稿 | 预计 2027 年 2 月正式上线',
    footerNote: 'SYNK 不承诺入学、签证或就业结果，我们帮助的是准备过程与现场体验。'
  },
  uz: {
    title: 'SYNK PATH | Universitet til markazlari va xorijda taʼlim agentliklari uchun jonli VR koreys tili joriy qilish qoʻllanmasi',
    nextTitle: "Sakkizta jonli ish joyi zali",
    nextSub: "Mehmonxona, savdo, tibbiyot, goʻzallik, kafe, startap, Incheon aeroporti va parvarish suhbatini hozir oching",
    footAsk: "Savolingiz boʻlsa yozing",
    footLobby: "Ish joyi zali",
    footReserve: "Sinov soʻrovi",
    description: 'VR shlemsiz sinf kompyuteri va talaba smartfoni brauzerida darhol ochiladigan 7 ta Koreya ish joyi jonli VR sahnasi, 6 tildagi parallel yordam yozuvlari, 4 haftalik dars toʻplami va koʻrgazma uchun avtomatik kiosk haqida muassasa qoʻllanmasi hamda A4 bosma taklif.',
    langLabel: 'Tilni tanlang',
    navLobby: 'Ish joylari lobbisini ochish',
    navPrint: 'A4 taklifni chop etish',
    printHead: 'SYNK PATH muassasa uchun taklif',
    tag: 'Universitet xalqaro boʻlimlari, koreys tili markazlari va xorijda taʼlim agentliklari uchun',
    h1: 'VR uskunasiz sinfda va koʻrgazmada darhol ochiladigan Koreya ish joyi jonli suhbati',
    lead: 'Ilova oʻrnatish ham, roʻyxatdan oʻtish ham shart emas. Talaba smartfoni va sinf kompyuteri brauzerining oʻzida 7 ta jonli Koreya ish joyi va parvarish xodimi ish suhbatini darhol boshlaydi. Bir sinfdagi 6 davlat talabalari har biri oʻz ona tilidagi yordamni yoqib, bitta koreyscha sahnani birga mashq qiladi.',
    heroPrimaryCta: 'Sinov darsi va muassasa taqdimotini soʻrash',
    heroSecondaryCta: 'A4 taklifni chop etish yoki PDF saqlash',
    heroLobbyCta: '8 ta jonli sahnani oʻzingiz ochib koʻring',
    benefitsTitle: 'Muassasa darhol oladigan toʻrt imkoniyat',
    benefits: [
      { title: 'Uskuna xarajati yoʻq', body: 'Qimmat VR shlem yoki maxsus ilova kerak emas. Sinf kompyuteri, planshet va talaba smartfoni brauzerida bitta havola yoki QR orqali darhol ochiladi.' },
      { title: 'Bir sinf, olti til', body: 'Koreys, moʻgʻul, ingliz, vyetnam, xitoy va oʻzbek tilidagi yordam yozuvlarini har kim oʻz qurilmasida darhol almashtiradi, oʻqituvchi koʻp millatli sinfni birga olib boradi.' },
      { title: 'Haqiqiy ovoz va gapirish mashqi', body: 'Mashina ovozi emas, haqiqiy aktyorlarning joyida yozilgan ovozi va videosi bilan 0.8 tezlikda takrorlash, koʻrmasdan tinglash testi va mijozga ogʻzaki javob berish mashqi davom etadi.' },
      { title: 'Shaxsiy maʼlumotsiz sinf', body: 'Talaba hisobi ham, ovozni serverga yuklash ham yoʻq. Tugatish muhrlari va tajriba kartalari faqat brauzer ichida yaratiladi va sinf guruh chatida uy vazifasi sifatida darhol tekshiriladi.' }
    ],
    audioSectionTitle: 'Haqiqiy ish joyi sahnasi ovozini oldindan tinglang',
    audioSectionSub: 'Sintetik ovoz emas, haqiqiy aktyorlarning joyidagi koreyscha ohangini 1.0 va 0.8 tezlikda darhol eshiting.',
    audioPlay: 'Ijro etish',
    audioStop: 'Toʻxtatish',
    audioSlow: '0.8 tezlik',
    audioPlayAria: '{label}: ijro etish',
    audioSlowAria: '{label}: 0.8 tezlik',
    cardCtaAria: '{title}: sahnani ochish',
    samples: {
      hotel: { label: 'Mehmonxona qabulxonasida roʻyxatdan oʻtish', speaker: 'Mehmon Kim Junho', line: SAMPLE_KO_LINE.hotel },
      airport: { label: 'Incheon aeroportida roʻyxatdan oʻtishdagi xavfsizlik yoʻriqnomasi', speaker: 'Yoʻlovchi Kang Yuchan', line: SAMPLE_KO_LINE.airport }
    },
    galleryTitle: 'Hozir ochish mumkin boʻlgan 8 ta jonli sahna',
    gallerySub: 'Kartani bossangiz, talaba koʻradigan ekran aynan shunday yangi oynada ochiladi.',
    cardCta: 'Sahnani ochish',
    cards: null,
    scenarioTitle: 'Joyida darhol ishlatiladigan ikki usul',
    scenario1Title: 'Til markazlari va universitetlar uchun 4 haftalik amaliy koreys tili kursi',
    scenario1Body: 'Haftalik 45 daqiqalik suhbat darsiga moslab, 1-haftada mehmonxona va kafe, 2-haftada K-beauty va tibbiy koordinator, 3-haftada savdo va IT startap, 4-haftada Incheon aeroporti va parvarish xodimi ish suhbatini darsda darhol qoʻllashingiz mumkin. Lobbidagi sinf dars materiallaridan katta ekran taqdimot rejimini brauzerda darhol ochasiz, oq fonli A4 talaba ish varaqlarini esa bepul yuklab olasiz.',
    scenario1Cta: 'Sinf dars materiallarini ochish',
    scenario2Title: 'Qabul koʻrgazmasi va xorijda taʼlim taqdimotlari uchun avtomatik tajriba stendi',
    scenario2Body: 'Planshet yoki noutbukda kiosk rejimini yoqsangiz, 30 soniya harakat boʻlmasa oldingi mehmon yozuvlari avtomatik tozalanadi va 7 ish joyini koʻrsatuvchi kutish ekraniga qaytadi. A4 stend plakati va choʻntak QR kartasini 6 tilda darhol chop etish mumkin.',
    scenario2Cta: 'Koʻrgazma kioskini oldindan koʻrish',
    curriculumTitle: '4 haftalik dars rejasi',
    curriculumHead: ['Hafta', 'Ish joylari', 'Darsda mashq qilinadigan nutq'],
    curriculum: [
      ['1-hafta', 'Mehmonxona qabulxonasi, Kafe baristasi', 'Mehmonni kutib olish, buyurtmani tasdiqlash, xushmuomala uzr'],
      ['2-hafta', 'K-Beauty maslahatchisi, Tibbiy koordinator', 'Tarkib va allergiyani soʻrash, kutayotganlarga yoʻl-yoʻriq'],
      ['3-hafta', 'Xorijiy savdo va eksport, IT startap ofisi', 'Hujjatlarni tekshirish, yigʻilish hisoboti, muammoni bildirish'],
      ['4-hafta', 'Incheon aeroportida roʻyxatdan oʻtish, Parvarish xodimi ish suhbati', 'Xavfsizlik qoidalarini tushuntirish, suhbat savollariga javob']
    ],
    stepsTitle: 'Sinov joriy etishni uch oson qadamda boshlang',
    steps: [
      { title: '1. 8 ta jonli sahnani oʻzingiz koʻring', body: 'Masʼul oʻqituvchi va maslahatchi xodim shu sahifadan smartfon yoki kompyuterda oʻzi sinab koʻradi.' },
      { title: '2. Bepul sinov darsi va stend toʻplami', body: 'Lobbidagi sinf ish varaqlari va koʻrgazma plakatlarini chop etib, haqiqiy sinf yoki taqdimot stendida darhol ishlating.' },
      { title: '3. 2027-yil fevraldagi rasmiy ishga tushirishda muassasalarga birinchi xabar', body: 'Oldindan soʻrov qoldirsangiz, 2027-yil fevralda rasmiy ishga tushganda muassasa hisobi va yangi ish joylari haqida birinchi boʻlib xabar beramiz.' }
    ],
    qrTitle: 'Telefon kamerasi bilan darhol oching',
    qrLobbyLabel: 'Talabalar lobbisini ochish',
    qrReserveLabel: 'Muassasa sinov soʻrovini qoldirish',
    footerDraft: 'Sinov varianti | 2027-yil fevralda rasmiy ishga tushadi',
    footerNote: 'SYNK qabul, viza yoki ishga joylashish natijasini vaʼda qilmaydi, tayyorgarlik va amaliy tajribaga yordam beradi.'
  }
});

for (const lang of LANGS) COPY[lang].cards = CARD_TEXT[lang];

export function pickLang(value) {
  const v = String(value || '').trim().toLowerCase();
  return LANGS.includes(v) ? v : DEFAULT_LANG;
}

export function withLang(href, lang) {
  const l = pickLang(lang);
  if (l === DEFAULT_LANG) return href;
  const hashAt = href.indexOf('#');
  const base = hashAt === -1 ? href : href.slice(0, hashAt);
  const hash = hashAt === -1 ? '' : href.slice(hashAt);
  return `${base}${base.includes('?') ? '&' : '?'}lang=${l}${hash}`;
}

export function reserveHref(lang) {
  const l = pickLang(lang) === DEFAULT_LANG ? 'ko' : 'en';
  return `${RESERVE_PATH}?from=${RESERVE_FROM}&lang=${l}`;
}

/** Every link the page sets, keyed by data-link name. */
export function pageLinks(lang) {
  const links = {
    lobby: withLang(LOBBY_PATH, lang),
    reserve: reserveHref(lang),
    classroom: withLang(`${LOBBY_PATH}#classroom`, lang),
    booth: withLang(`${LOBBY_PATH}?booth=1&attract=1`, lang)
  };
  for (const card of CARDS) links[`card:${card.id}`] = withLang(card.href, lang);
  return links;
}

export function qrTargets(lang) {
  return {
    lobby: `${SITE_ORIGIN}${withLang(LOBBY_PATH, lang)}`,
    reserve: `${SITE_ORIGIN}${reserveHref(lang)}`
  };
}

/** Look up a dotted key such as "benefits.0.title" or "cards.hotel.place". */
/** Accessible names that tell the two sample players and the eight card links apart. */
export function sampleAria(lang, id) {
  const c = COPY[pickLang(lang)];
  const label = c.samples[id] ? c.samples[id].label : '';
  return {
    article: label,
    play: c.audioPlayAria.replace('{label}', label),
    slow: c.audioSlowAria.replace('{label}', label)
  };
}

export function cardAria(lang, id) {
  const c = COPY[pickLang(lang)];
  const title = c.cards[id] ? c.cards[id].title : '';
  return c.cardCtaAria.replace('{title}', title);
}

export function copyAt(lang, key) {
  let node = COPY[pickLang(lang)];
  for (const part of String(key).split('.')) {
    if (node == null) return undefined;
    node = node[part];
  }
  return node;
}
