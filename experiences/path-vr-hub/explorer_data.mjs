// 30-second non-evaluative first-workplace explorer in 6 languages (ko, mn, en, vi, zh, uz).
// Zero evaluative/banned wording; helps newcomers pick 2 workplaces to open first.

export const EXPLORER_WORKPLACES = Object.freeze([
  'hotel',
  'trade',
  'medical',
  'kbeauty',
  'cafe',
  'startup',
  'airport',
  'care',
]);

export const EXPLORER_QUESTIONS = Object.freeze([
  {
    id: 'who',
    options: [
      { id: 'guests', weights: { hotel: 3, airport: 3, cafe: 3, kbeauty: 3 } },
      { id: 'team', weights: { startup: 3, trade: 3, hotel: 1 } },
      { id: 'care', weights: { medical: 3, care: 3, kbeauty: 1 } },
    ],
  },
  {
    id: 'moment',
    options: [
      { id: 'detail', weights: { kbeauty: 3, cafe: 3, medical: 2, airport: 2 } },
      { id: 'solve', weights: { startup: 3, trade: 3, airport: 3, hotel: 2 } },
      { id: 'listen', weights: { care: 3, hotel: 2, medical: 3 } },
    ],
  },
  {
    id: 'space',
    options: [
      { id: 'seongsu', weights: { startup: 3, kbeauty: 3, cafe: 3 } },
      { id: 'gangnam', weights: { airport: 3, hotel: 3, trade: 3, medical: 3 } },
      { id: 'warm', weights: { care: 3, cafe: 2, hotel: 2 } },
    ],
  },
]);

export function matchWorkplaces(answers = {}) {
  const tallies = Object.fromEntries(EXPLORER_WORKPLACES.map((id) => [id, 0]));
  let answered = 0;
  for (const q of EXPLORER_QUESTIONS) {
    const picked = answers?.[q.id];
    const opt = q.options.find((o) => o.id === picked);
    if (!opt) continue;
    answered += 1;
    for (const [jobId, w] of Object.entries(opt.weights)) {
      if (jobId in tallies) tallies[jobId] += w;
    }
  }
  if (answered < EXPLORER_QUESTIONS.length) {
    return { complete: false, answered, total: EXPLORER_QUESTIONS.length, picks: [] };
  }
  const ranked = [...EXPLORER_WORKPLACES].sort((a, b) => {
    const diff = tallies[b] - tallies[a];
    if (diff !== 0) return diff;
    return EXPLORER_WORKPLACES.indexOf(a) - EXPLORER_WORKPLACES.indexOf(b);
  });
  return {
    complete: true,
    answered,
    total: EXPLORER_QUESTIONS.length,
    picks: ranked.slice(0, 2),
  };
}

export const EXPLORER_COPY = Object.freeze({
  ko: {
    eyebrow: '30초 첫 일터 탐색기',
    title: '어디부터 들어가 볼지 30초 만에 골라 보세요',
    sub: '간단한 질문 세 가지를 탭하면 지금 고른 취향과 가장 닮은 한국 일터 두 곳을 바로 열어 볼 수 있습니다.',
    stepHint: '질문 {n} / 3 선택됨',
    resetBtn: '다시 고르기',
    resultLabel: '내 선택과 닮은 첫 체험 일터 2곳',
    resultSub: '둘 중 마음이 끌리는 공간부터 눌러서 한국어 대화를 직접 겪어 보세요.',
    openBtn: '바로 체험 열기',
    saveCardBtn: '한국 첫 출근 카드 저장',
    shareCardBtn: '첫 출근 카드 공유',
    cardTitle: '나의 한국 첫 출근 카드',
    cardSub: '30초 탐색으로 고른 첫 한국 일터',
    cardPicksHead: '먼저 열어 볼 한국 일터 2곳',
    cardChoicesHead: '내가 고른 일터 분위기',
    cardSavedToast: '한국 첫 출근 카드를 저장했습니다',
    cardSharedToast: '한국 첫 출근 카드를 공유했습니다',
    cardSavedCopiedToast: '첫 출근 카드를 저장하고 주소를 복사했습니다',
    cardFooter: '30초 첫 일터 탐색기',
    questions: {
      who: {
        prompt: '1. 누구와 마주 서는 자리가 편한가요?',
        options: {
          guests: '손님과 여행객을 환대하는 자리',
          team: '바이어나 팀 동료와 일정을 맞추는 자리',
          care: '환자나 어르신을 차분히 돕는 자리',
        },
      },
      moment: {
        prompt: '2. 어떤 순간에 더 몰입되나요?',
        options: {
          detail: '성분, 알레르기, 주문 옵션을 꼼꼼히 챙길 때',
          solve: '마감 일정, 오류, 클레임을 침착하게 풀 때',
          listen: '상대 이야기를 끝까지 듣고 따뜻하게 안내할 때',
        },
      },
      space: {
        prompt: '3. 먼저 걸어 들어가 보고 싶은 한국 공간은?',
        options: {
          seongsu: '성수나 연남의 감각적인 오피스, 뷰티, 카페',
          gangnam: '강남의 호텔, 무역, 국제진료실과 인천공항',
          warm: '따뜻한 돌봄 기관 면접실과 사람 중심 공간',
        },
      },
    },
    reasons: {
      hotel: '환대와 침착한 상황 수습을 5성급 서울 호텔 로비에서 바로 겪어 볼 수 있습니다.',
      trade: '수출 서류 확인과 해외 바이어 협의를 강남 무역 사무실에서 실전처럼 연습합니다.',
      medical: '환자 알레르기 확인과 차분한 통역 연결을 강남 국제진료실에서 직접 체험합니다.',
      kbeauty: '민감성 피부 성분 확인과 세심한 매장 응대를 성수 플래그십에서 경험합니다.',
      cafe: '알레르기 대체 주문과 피크타임 응대를 연남동 스페셜티 카페에서 익힙니다.',
      startup: '오전 스탠드업과 배포 직전 오류 대응을 성수 IT 스타트업에서 직접 협업합니다.',
      airport: '안전 규정 안내와 긴급 환승 수습, VIP 탑승 수속을 인천공항 체크인 카운터에서 직접 겪어 봅니다.',
      care: '진정성 있는 돌봄 동기와 현장 대응을 면접관 세 분 앞에서 차분히 말해 봅니다.',
    },
  },
  mn: {
    eyebrow: '30 секундын анхны ажил хайгч',
    title: 'Аль ажлаас эхлэхээ 30 секундэд сонгоорой',
    sub: 'Гурван энгийн асуултад дарж хариулахад таны сонголттой хамгийн ойр хоёр Солонгос ажлын байрыг шууд харуулна.',
    stepHint: 'Асуулт {n} / 3 сонгогдлоо',
    resetBtn: 'Дахин сонгох',
    resultLabel: 'Таны сонголттой ойр анхны 2 ажлын байр',
    resultSub: 'Аль таалагдсанаа дарж солонгос ярианы туршлагаа шууд эхлүүлээрэй.',
    openBtn: 'Шууд турших',
    saveCardBtn: 'Солонгосын анхны ажлын карт хадгалах',
    shareCardBtn: 'Карт хуваалцах',
    cardTitle: 'Миний Солонгосын анхны ажлын карт',
    cardSub: '30 секундын хайлтаар сонгосон ажлын байр',
    cardPicksHead: 'Эхлээд нээж үзэх 2 ажлын байр',
    cardChoicesHead: 'Миний сонгосон орчин',
    cardSavedToast: 'Солонгосын анхны ажлын картыг хадгаллаа',
    cardSharedToast: 'Солонгосын анхны ажлын картыг хуваалцлаа',
    cardSavedCopiedToast: 'Картыг хадгалж, холбоосыг хууллаа',
    cardFooter: '30 секундын ажил хайгч',
    questions: {
      who: {
        prompt: '1. Хэнтэй нүүр тулан харилцах нь танд илүү тухтай вэ?',
        options: {
          guests: 'Зочид, аялагчдыг угтан үйлчлэх',
          team: 'Худалдан авагч, багийн гишүүдтэй ажил зохицуулах',
          care: 'Өвчтөн, ахмадуудад тайван туслах',
        },
      },
      moment: {
        prompt: '2. Ямар мөчид илүү анхаарал төвлөрдөг вэ?',
        options: {
          detail: 'Найрлага, харшил, захиалгын нарийн сонголтыг шалгах',
          solve: 'Хугацаа, алдаа, гомдлыг тайван шийдвэрлэх',
          listen: 'Яриаг анхааралтай сонсоод дулаан чиглүүлэх',
        },
      },
      space: {
        prompt: '3. Солонгосын ямар орон зайд эхлээд орж үзмээр байна вэ?',
        options: {
          seongsu: 'Сонсү, Ённамын орчин үеийн оффис, гоо сайхан, кафе',
          gangnam: 'Каннамын зочид буудал, худалдаа, эмнэлэг ба Инчон нисэх буудал',
          warm: 'Асаргааны ярилцлагын дулаан орчин',
        },
      },
    },
    reasons: {
      hotel: 'Сөүлийн 5 одтой зочид буудлын лоббид угталт ба тайван зохицуулалтыг туршина.',
      trade: 'Каннамын экспортын оффист баримт шалгах ба худалдан авагчийн хэлэлцээ хийнэ.',
      medical: 'Олон улсын эмнэлэгт харшил шалгах ба орчуулгын зохицуулалт хийнэ.',
      kbeauty: 'Сонсү дэлгүүрт арьсны найрлага зөвлөж, нарийн үйлчилгээг туршина.',
      cafe: 'Ённамын тусгай кофе шопт харшлын захиалга ба ачааллын зохицуулалт хийнэ.',
      startup: 'Сонсү IT стартапд өглөөний уулзалт ба гаргалтын өмнөх алдааг хамтран шийднэ.',
      airport: 'Инчон нисэх буудлын 2-р терминалд аюулгүй тээш, дамжин нисэх гомдол, VIP бүртгэлийг өөрөө хийнэ.',
      care: 'Гурван ярилцлага авагчийн өмнө асаргааны зорилгоо тайван илэрхийлж дадлагажина.',
    },
  },
  en: {
    eyebrow: '30-second first workplace finder',
    title: 'Pick where to start in 30 seconds',
    sub: 'Tap three quick choices to see two Korean workplaces closest to the style you picked and jump straight in.',
    stepHint: '{n} of 3 picked',
    resetBtn: 'Pick again',
    resultLabel: 'Two workplaces closest to your choices',
    resultSub: 'Open either space first and try speaking Korean in a live scene.',
    openBtn: 'Start this shift',
    saveCardBtn: 'Save Korea First-Day Card PNG',
    shareCardBtn: 'Share First-Day Card',
    cardTitle: 'My Korea First-Day Card',
    cardSub: 'First Korean workplaces picked in 30 seconds',
    cardPicksHead: 'Two workplaces to open first',
    cardChoicesHead: 'Vibe I picked',
    cardSavedToast: 'Saved your Korea First-Day Card',
    cardSharedToast: 'Shared your Korea First-Day Card',
    cardSavedCopiedToast: 'Saved your card and copied the link',
    cardFooter: '30-second workplace finder',
    questions: {
      who: {
        prompt: '1. Who do you feel most comfortable talking with?',
        options: {
          guests: 'Welcoming guests, shoppers, and cafe regulars',
          team: 'Coordinating specs and terms with teammates or buyers',
          care: 'Supporting patients or seniors calmly one-on-one',
        },
      },
      moment: {
        prompt: '2. Which moment draws your focus most?',
        options: {
          detail: 'Double-checking ingredients, allergies, and custom options',
          solve: 'Solving deadlines, bugs, or claims calmly under pressure',
          listen: 'Listening carefully and guiding someone warmly',
        },
      },
      space: {
        prompt: '3. Which Korean space do you want to step into first?',
        options: {
          seongsu: 'Creative Seongsu or Yeonnam studio, beauty flagship, cafe',
          gangnam: 'Gangnam hotel, export office, clinic, or Incheon Airport',
          warm: 'Warm care interview room and people-first space',
        },
      },
    },
    reasons: {
      hotel: 'Step behind a five-star Seoul hotel front desk for warm hospitality and calm recovery.',
      trade: 'Review export cutoffs and negotiate buyer claims inside a Gangnam trading office.',
      medical: 'Verify allergy charts and coordinate interpretation at a Gangnam international clinic.',
      kbeauty: 'Guide sensitive-skin ingredients and flagship service in trendy Seongsu.',
      cafe: 'Handle oat-milk allergy swaps and peak-hour rushes at a Yeonnam specialty roastery.',
      startup: 'Join morning standups and stop a pre-release bug inside a Seongsu tech studio.',
      airport: 'Handle power-bank safety, tight transfer recovery, and VIP check-in at Incheon Terminal 2.',
      care: 'Practice calm, sincere Korean answers in front of three care facility interviewers.',
    },
  },
  vi: {
    eyebrow: 'Tìm nơi làm việc đầu tiên trong 30 giây',
    title: 'Chọn nơi bắt đầu chỉ trong 30 giây',
    sub: 'Chạm ba câu hỏi ngắn để xem hai nơi làm việc tại Hàn Quốc gần với lựa chọn của bạn nhất và mở trải nghiệm ngay.',
    stepHint: 'Đã chọn {n} / 3 câu',
    resetBtn: 'Chọn lại',
    resultLabel: 'Hai nơi làm việc gần với lựa chọn của bạn',
    resultSub: 'Hãy bấm vào không gian bạn thích trước để thử đối đáp tiếng Hàn trực tiếp.',
    openBtn: 'Mở trải nghiệm ngay',
    saveCardBtn: 'Lưu thẻ ngày đầu tại Hàn Quốc',
    shareCardBtn: 'Chia sẻ thẻ',
    cardTitle: 'Thẻ ngày đầu đi làm tại Hàn Quốc',
    cardSub: 'Hai nơi làm việc đầu tiên chọn trong 30 giây',
    cardPicksHead: 'Hai nơi làm việc nên thử trước',
    cardChoicesHead: 'Không khí bạn đã chọn',
    cardSavedToast: 'Đã lưu thẻ ngày đầu tại Hàn Quốc',
    cardSharedToast: 'Đã chia sẻ thẻ ngày đầu tại Hàn Quốc',
    cardSavedCopiedToast: 'Đã lưu thẻ và sao chép liên kết',
    cardFooter: 'Tìm nơi làm việc trong 30 giây',
    questions: {
      who: {
        prompt: '1. Bạn thấy thoải mái nhất khi trò chuyện với ai?',
        options: {
          guests: 'Đón tiếp khách hàng, du khách và khách quen',
          team: 'Phối hợp tiến độ với đồng nghiệp hoặc đối tác mua hàng',
          care: 'Lắng nghe và hỗ trợ bệnh nhân hoặc người cao tuổi',
        },
      },
      moment: {
        prompt: '2. Khoảnh khắc nào khiến bạn tập trung nhất?',
        options: {
          detail: 'Kiểm tra kỹ thành phần, dị ứng và tùy chọn chi tiết',
          solve: 'Bình tĩnh xử lý hạn chốt, lỗi kỹ thuật hoặc khiếu nại',
          listen: 'Lắng nghe trọn vẹn và hướng dẫn tận tình',
        },
      },
      space: {
        prompt: '3. Bạn muốn bước vào không gian nào tại Hàn Quốc trước tiên?',
        options: {
          seongsu: 'Văn phòng sáng tạo, cửa hàng K-Beauty, quán cà phê Seongsu và Yeonnam',
          gangnam: 'Khách sạn, công ty xuất khẩu, phòng khám Gangnam và sân bay Incheon',
          warm: 'Phòng phỏng vấn chăm sóc ấm áp và gần gũi con người',
        },
      },
    },
    reasons: {
      hotel: 'Trải nghiệm đón tiếp và xử lý tình huống bình tĩnh tại sảnh khách sạn 5 sao Seoul.',
      trade: 'Kiểm tra chứng từ xuất khẩu và thương lượng với đối tác tại văn phòng Gangnam.',
      medical: 'Đối chiếu hồ sơ dị ứng và kết nối thông dịch tại phòng khám quốc tế Gangnam.',
      kbeauty: 'Tư vấn thành phần da nhạy cảm và chăm sóc khách hàng tại cửa hàng Seongsu.',
      cafe: 'Xử lý đơn dị ứng sữa yến mạch và giờ cao điểm tại quán rang xay Yeonnam.',
      startup: 'Họp sáng và chặn lỗi trước giờ phát hành tại văn phòng IT Startup Seongsu.',
      airport: 'Xử lý an toàn pin dự phòng, sự cố nối chuyến và thủ tục VIP tại nhà ga số 2 sân bay Incheon.',
      care: 'Tập trả lời chân thành bằng tiếng Hàn trước ba người phỏng vấn cơ sở chăm sóc.',
    },
  },
  zh: {
    eyebrow: '30 秒找到第一个职场',
    title: '30 秒选好先从哪里开始',
    sub: '轻点三个简单问题，就能马上打开与您的喜好最接近的两个韩国职场。',
    stepHint: '已选 {n} / 3 题',
    resetBtn: '重新选择',
    resultLabel: '与您的选择最接近的 2 个职场',
    resultSub: '先点开您更感兴趣的那个，亲口试试韩语对话吧。',
    openBtn: '马上开始体验',
    saveCardBtn: '保存韩国首日上班卡',
    shareCardBtn: '分享首日上班卡',
    cardTitle: '我的韩国首日上班卡',
    cardSub: '30 秒选出的第一个韩国职场',
    cardPicksHead: '先打开看看的 2 个韩国职场',
    cardChoicesHead: '我选的职场氛围',
    cardSavedToast: '已保存韩国首日上班卡',
    cardSharedToast: '已分享韩国首日上班卡',
    cardSavedCopiedToast: '已保存上班卡并复制链接',
    cardFooter: '30 秒第一职场探索',
    questions: {
      who: {
        prompt: '1. 和谁面对面交流让您更自在？',
        options: {
          guests: '热情接待客人和游客',
          team: '与买家或团队同事协调日程',
          care: '耐心帮助患者或长辈',
        },
      },
      moment: {
        prompt: '2. 哪种时刻让您更投入？',
        options: {
          detail: '仔细核对成分、过敏和订单选项时',
          solve: '冷静处理截止日期、故障和投诉时',
          listen: '耐心听完对方的话并温暖引导时',
        },
      },
      space: {
        prompt: '3. 最想先走进哪种韩国空间？',
        options: {
          seongsu: '圣水或延南有格调的办公室、美妆店和咖啡馆',
          gangnam: '江南的酒店、贸易公司、国际诊疗中心和仁川机场',
          warm: '温暖的护理机构面试室和以人为本的空间',
        },
      },
    },
    reasons: {
      hotel: '在五星级酒店大堂亲身体验热情接待和冷静处理突发情况。',
      trade: '在江南贸易办公室实战练习出口单据核对和海外买家沟通。',
      medical: '在江南国际诊疗中心亲自核对患者过敏信息并安排翻译。',
      kbeauty: '在圣水旗舰店核对敏感肌成分，体验细致的门店接待。',
      cafe: '在延南洞精品咖啡馆学会过敏替换订单和高峰时段接待。',
      startup: '在圣水 IT 初创公司亲身参与晨会和发布前的故障处理。',
      airport: '在仁川机场值机柜台亲自处理安全规定说明、紧急转机和 VIP 值机。',
      care: '在三位面试官面前，冷静说出真诚的护理动机和应对方法。',
    },
  },
  uz: {
    eyebrow: '30 soniyada birinchi ish joyini topish',
    title: 'Qayerdan boshlashni 30 soniyada tanlang',
    sub: 'Uchta oddiy savolga bosing, didingizga eng yaqin ikkita Koreya ish joyini darhol ochasiz.',
    stepHint: '{n} / 3 savol tanlandi',
    resetBtn: 'Qayta tanlash',
    resultLabel: 'Tanlovingizga eng yaqin 2 ta ish joyi',
    resultSub: 'Qaysi biri koʻproq yoqsa, oʻshani bosib koreyscha suhbatni oʻzingiz sinab koʻring.',
    openBtn: 'Hoziroq boshlash',
    saveCardBtn: 'Koreyadagi birinchi ish kuni kartasini saqlash',
    shareCardBtn: 'Birinchi ish kuni kartasini ulashish',
    cardTitle: 'Mening Koreyadagi birinchi ish kunim kartasi',
    cardSub: '30 soniyada tanlangan birinchi Koreya ish joylari',
    cardPicksHead: 'Avval ochib koʻradigan 2 ta ish joyi',
    cardChoicesHead: 'Men tanlagan muhit',
    cardSavedToast: 'Koreyadagi birinchi ish kuni kartasi saqlandi',
    cardSharedToast: 'Koreyadagi birinchi ish kuni kartasi ulashildi',
    cardSavedCopiedToast: 'Karta saqlandi, havola nusxalandi',
    cardFooter: '30 soniyada ish joyi topish',
    questions: {
      who: {
        prompt: '1. Kim bilan yuzma-yuz gaplashish sizga qulayroq?',
        options: {
          guests: 'Mehmon va sayyohlarni samimiy kutib olish',
          team: 'Xaridor yoki jamoadoshlar bilan ishni kelishish',
          care: 'Bemor yoki keksalarga xotirjam yordam berish',
        },
      },
      moment: {
        prompt: '2. Qaysi lahzada koʻproq berilib ketasiz?',
        options: {
          detail: 'Tarkib, allergiya va buyurtma tafsilotlarini sinchiklab tekshirganda',
          solve: 'Muddat, xato va shikoyatlarni xotirjam hal qilganda',
          listen: 'Suhbatdoshni oxirigacha tinglab, iliq yoʻl koʻrsatganda',
        },
      },
      space: {
        prompt: '3. Koreyaning qaysi joyiga birinchi boʻlib kirib koʻrmoqchisiz?',
        options: {
          seongsu: 'Seongsu yoki Yeonnamdagi zamonaviy ofis, goʻzallik doʻkoni va kafe',
          gangnam: 'Gangnamdagi mehmonxona, savdo ofisi, klinika va Incheon aeroporti',
          warm: 'Iliq parvarish suhbati xonasi va insonga yaqin muhit',
        },
      },
    },
    reasons: {
      hotel: 'Besh yulduzli mehmonxona zalida samimiy kutib olish va vaziyatni xotirjam hal qilishni sinaysiz.',
      trade: 'Gangnamdagi savdo ofisida eksport hujjatlarini tekshirish va xorijiy xaridor bilan kelishuvni mashq qilasiz.',
      medical: 'Gangnamdagi xalqaro klinikada bemor allergiyasini tekshirib, tarjimonni ulaysiz.',
      kbeauty: 'Seongsudagi flagman doʻkonda sezgir teri tarkibini tekshirib, eʼtiborli xizmat koʻrsatasiz.',
      cafe: 'Yeonnamdongdagi maxsus kofexonada allergiya buyurtmasi va gavjum soatlarni boshqarishni oʻrganasiz.',
      startup: 'Seongsudagi IT startapda ertalabki yigʻilish va chiqarish oldidagi xatoni jamoa bilan hal qilasiz.',
      airport: 'Incheon aeroporti peshtaxtasida xavfsizlik qoidalari, shoshilinch tranzit va VIP rasmiyatini oʻzingiz bajarasiz.',
      care: 'Uch nafar suhbatdosh oldida samimiy parvarish maqsadingizni xotirjam aytib koʻrasiz.',
    },
  },
});
