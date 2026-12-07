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
  { id: 'hotel', href: '/path/workday/', img: 'assets/cards/hotel.webp' },
  { id: 'trade', href: '/path/trade/', img: 'assets/cards/trade.webp' },
  { id: 'medical', href: '/path/medical/', img: 'assets/cards/medical.webp' },
  { id: 'care', href: '/path/interview/film/rehearsal.html', img: 'assets/cards/care.webp' }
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

/** A supported language code, or the default when the value is missing or unknown. */
export function pickLang(value) {
  const v = String(value || '').trim().toLowerCase();
  return LANGS.includes(v) ? v : DEFAULT_LANG;
}

/** Link to a workplace with ?lang= kept; Korean stays a clean address. */
export function withLang(href, lang) {
  const l = pickLang(lang);
  if (l === DEFAULT_LANG) return href;
  return `${href}${href.includes('?') ? '&' : '?'}lang=${l}`;
}

/** Pre-registration link that always names where the visitor came from and the language. */
export function reserveHref(lang) {
  return `${RESERVE_BASE}?from=${RESERVE_FROM}&lang=${pickLang(lang)}`;
}

/** Address of this lobby itself after a language change (search part only). */
export function lobbySearch(search, lang) {
  const params = new URLSearchParams(search || '');
  const l = pickLang(lang);
  if (l === DEFAULT_LANG) params.delete('lang');
  else params.set('lang', l);
  const s = params.toString();
  return s ? `?${s}` : '';
}
