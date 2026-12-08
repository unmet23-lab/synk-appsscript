// Native language hint mode for international students (ko, mn, en, vi).
// The guests keep speaking Korean on film; the chosen language adds a second caption line,
// a speaking helper above the mic and translated screen chrome. Korean stays the source key:
// every translation is looked up by the Korean text the screen already shows.

export const LANGS = Object.freeze(['ko', 'mn', 'en', 'vi']);
export const LANG_BUTTONS = Object.freeze({ ko: 'KO', mn: 'MN', en: 'EN', vi: 'VI' });

/** A supported language code, or ko. */
export function normalizeLang(value) {
  const v = String(value || '').trim().toLowerCase();
  return LANGS.includes(v) ? v : 'ko';
}

/** The language asked for in a query string such as ?lang=mn, or ko. */
export function langFromSearch(search) {
  try {
    return normalizeLang(new URLSearchParams(String(search || '')).get('lang'));
  } catch {
    return 'ko';
  }
}

/** Same link with ?lang= kept for mn, en and vi, and dropped for ko. Hash and other params survive. */
export function withLang(href, lang) {
  const code = normalizeLang(lang);
  const raw = String(href || '');
  const hashAt = raw.indexOf('#');
  const hash = hashAt >= 0 ? raw.slice(hashAt) : '';
  const noHash = hashAt >= 0 ? raw.slice(0, hashAt) : raw;
  const qAt = noHash.indexOf('?');
  const base = qAt >= 0 ? noHash.slice(0, qAt) : noHash;
  const params = new URLSearchParams(qAt >= 0 ? noHash.slice(qAt + 1) : '');
  if (code === 'ko') params.delete('lang');
  else params.set('lang', code);
  const q = params.toString();
  return `${base}${q ? `?${q}` : ''}${hash}`;
}

/** Shared words for every SYNK PATH live VR workplace. */
export const COMMON_I18N = Object.freeze({
  ko: {
    hubTab: '일터 로비', hotelTab: '호텔 프런트', tradeTab: '해외영업과 무역', medicalTab: '의료 코디네이터', kbeautyTab: 'K-뷰티 어드바이저', cafeTab: '카페 바리스타', startupTab: 'IT 스타트업 오피스', airportTab: '인천공항 체크인',
    cc: '자막', sound: '소리', mute: '음소거',
    speakHintLabel: '한국어로 말해 보세요',
    micStart: '말하기 시작', micStop: '말하기 마침', micOpening: '마이크 여는 중', micBusy: '인식하는 중',
    saveRecord: '체험 기록 저장', shareRecord: '카드 바로 공유', recordSaved: '체험 기록 카드를 저장했습니다', recordShared: '체험 기록 카드를 공유했습니다', recordSavedCopied: '카드를 저장하고 링크를 복사했습니다',
    replay: '다시 체험하기', reserve: '2027년 2월 출시 사전예약',
    notice: '체험 시안 | 2027년 2월 정식 출시 예정',
    methodVoice: '직접 음성 응대', methodHand: '직접 전달',
    otherJobsLink: '다른 일터 체험 보러 가기'
  },
  mn: {
    hubTab: 'Ажлын лобби', hotelTab: 'Зочид буудал', tradeTab: 'Гадаад худалдаа', medicalTab: 'Эмнэлгийн зохицуулагч', kbeautyTab: 'K-Beauty зөвлөх', cafeTab: 'Кафе бариста', startupTab: 'IT стартап оффис', airportTab: 'Инчон нисэх буудал',
    cc: 'Хадмал', sound: 'Дуу', mute: 'Дуугүй',
    speakHintLabel: 'Солонгосоор хэлж үзээрэй',
    micStart: 'Ярьж эхлэх', micStop: 'Яриа дуусгах', micOpening: 'Микрофон нээж байна', micBusy: 'Таниж байна',
    saveRecord: 'Туршлагын карт хадгалах', shareRecord: 'Шууд хуваалцах', recordSaved: 'Туршлагын картыг зургаар хадгаллаа', recordShared: 'Туршлагын картыг хуваалцлаа', recordSavedCopied: 'Картыг хадгалж, холбоосыг хууллаа',
    replay: 'Дахин турших', reserve: '2027 оны 2 сарын нээлтэд бүртгүүлэх',
    notice: 'Туршилтын хувилбар | 2027 оны 2 сард албан ёсоор нээгдэнэ',
    methodVoice: 'Дуу хоолойгоор хариулсан', methodHand: 'Шууд гардуулсан',
    otherJobsLink: 'Өөр ажлын байр сонгох'
  },
  en: {
    hubTab: 'VR Lobby', hotelTab: 'Hotel Front Desk', tradeTab: 'Export Trade', medicalTab: 'Medical Coordinator', kbeautyTab: 'K-Beauty Advisor', cafeTab: 'Cafe Barista', startupTab: 'IT Startup Office', airportTab: 'Incheon Check-in',
    cc: 'Captions', sound: 'Sound', mute: 'Muted',
    speakHintLabel: 'Try saying in Korean',
    micStart: 'Start speaking', micStop: 'Finish speaking', micOpening: 'Opening mic', micBusy: 'Recognizing',
    saveRecord: 'Save record card', shareRecord: 'Share card now', recordSaved: 'Saved your shift record card', recordShared: 'Shared your shift record card', recordSavedCopied: 'Saved card and copied link',
    replay: 'Try again', reserve: 'Pre-register for Feb 2027',
    notice: 'Preview | Launching February 2027',
    methodVoice: 'Spoken in Korean', methodHand: 'Handed over',
    otherJobsLink: 'Explore other workplaces'
  },
  vi: {
    hubTab: 'Sảnh trải nghiệm', hotelTab: 'Lễ tân khách sạn', tradeTab: 'Xuất nhập khẩu', medicalTab: 'Điều phối y tế', kbeautyTab: 'Cố vấn K-Beauty', cafeTab: 'Pha chế cà phê', startupTab: 'Văn phòng IT Startup', airportTab: 'Check-in sân bay Incheon',
    cc: 'Phụ đề', sound: 'Âm thanh', mute: 'Tắt tiếng',
    speakHintLabel: 'Thử nói bằng tiếng Hàn',
    micStart: 'Bắt đầu nói', micStop: 'Dừng nói', micOpening: 'Đang mở micro', micBusy: 'Đang nhận diện',
    saveRecord: 'Lưu thẻ trải nghiệm', shareRecord: 'Chia sẻ ngay', recordSaved: 'Đã lưu ảnh thẻ trải nghiệm', recordShared: 'Đã chia sẻ thẻ trải nghiệm', recordSavedCopied: 'Đã lưu thẻ và sao chép liên kết',
    replay: 'Trải nghiệm lại', reserve: 'Đăng ký trước ra mắt 02/2027',
    notice: 'Bản trải nghiệm | Dự kiến ra mắt tháng 2/2027',
    methodVoice: 'Trả lời bằng giọng nói', methodHand: 'Trao trực tiếp',
    otherJobsLink: 'Xem các công việc khác'
  }
});

/** One common word in the chosen language. */
export function common(lang, key) {
  return COMMON_I18N[normalizeLang(lang)]?.[key] ?? COMMON_I18N.ko[key] ?? '';
}

// ---------- hotel front: captions (Korean stays on the first line) ----------
export const CAPTION_I18N = Object.freeze({
  c01_orient: {
    mn: 'Анхны ажлын өдөр тавтай морил. Ширээн дээрх өрөөний дэлгэц, карт олгогчийг шалгаад баруун талын хонхыг дарж үзэх үү?',
    en: 'Welcome to your first shift. Take a look at the room monitor and keycard encoder, then tap the bell on your right.',
    vi: 'Chào mừng ngày làm việc đầu tiên. Hãy xem màn hình phòng và máy tạo thẻ, rồi bấm thử chuông bên phải nhé.'
  },
  c02_handover: {
    mn: 'Сайн байна. Яг одоо анхны зочин ирж байна. Тайван инээмсэглээд паспортыг нь эхэлж шалгаарай.',
    en: 'Great. Your first guest is arriving now. Keep a calm smile and check their passport first.',
    vi: 'Tốt lắm. Vị khách đầu tiên đang tới. Hãy giữ nụ cười bình tĩnh và kiểm tra hộ chiếu trước nhé.'
  },
  c03_junho_in: {
    mn: 'Сайн байна уу, Ким Жүнху байна. 15 минутын дараа видео хуралтай тул чимээгүй дээд давхрын өрөө хурдан өгч болох уу?',
    en: 'Hello, I am Kim Junho. I have a video call in 15 minutes, so could you quickly assign a quiet high-floor room?',
    vi: 'Xin chào, tôi là Kim Junho. Tôi có cuộc họp trực tuyến sau 15 phút, bạn xếp nhanh giúp tôi phòng tầng cao yên tĩnh nhé?'
  },
  g1_impatient: {
    mn: 'Уучлаарай, хурал эхлэхэд хугацаа бага үлдлээ. Бүртгэлээ жаахан хурдасгаж болох уу?',
    en: 'Excuse me, my meeting is about to start. Could we speed up check-in a little?',
    vi: 'Xin lỗi, sắp đến giờ họp rồi. Bạn có thể làm thủ tục nhanh hơn một chút không?'
  },
  g1_warn: {
    mn: 'Хүлээгээрэй, 805 тоот лифтний яг өмнө биш үү? Хурлын үеэр чимээтэй байх тул чимээгүй өрөөгөөр сольж өгөх үү?',
    en: 'Wait, is room 805 right in front of the elevator? It will be noisy during my call. Could you change it to a quiet room?',
    vi: 'Khoan đã, phòng 805 ngay trước thang máy phải không? Họp sẽ ồn lắm, bạn đổi sang phòng yên tĩnh giúp tôi được không?'
  },
  c04_junho_happy: {
    mn: 'Хөөх, үнэхээр хурдан юм! Чимээгүй дээд давхрын өрөөнд баярлалаа. Хурлаа сайн хийгээд ирье.',
    en: 'Wow, that was fast! Thank you for the quiet high-floor room. My meeting will go smoothly.',
    vi: 'Ôi nhanh thật đấy! Cảm ơn bạn đã xếp phòng tầng cao yên tĩnh. Tôi sẽ họp thật tốt.'
  },
  g2_in: {
    mn: 'Хөөе, сая 604 тоот руу орсон чинь огт цэвэрлээгүй байна шүү дээ! Нисэх буудлаас шууд ирсэн байхад тоглоод байгаа юм уу?',
    en: 'Excuse me, I just went up to room 604 and it has not been cleaned at all! I came straight from the airport. Are you kidding me?',
    vi: 'Này, tôi vừa lên phòng 604 mà phòng chưa dọn chút nào cả! Tôi vừa từ sân bay tới đây, các bạn đang đùa tôi à?'
  },
  g2_impatient: {
    mn: 'Хөөе, миний хэлснийг сонсож байна уу? Хариуцлагатай хүнээ дуудах уу, эсвэл хурдан шийдэж өгөөч.',
    en: 'Hello, are you listening to me? Either call a manager or fix this right away.',
    vi: 'Này, bạn có đang nghe tôi nói không? Gọi quản lý ra đây hoặc giải quyết ngay đi.'
  },
  g2_happy: {
    mn: 'За, шууд ингэж цэгцтэй шийдэж өгсөнд сэтгэл тайвширлаа. Анхны өдөр гэхэд маш тайван шийдлээ. Баярлалаа.',
    en: 'Thank you for handling this so promptly and cleanly. Very calm response for your first day. I appreciate it.',
    vi: 'Cảm ơn bạn đã xử lý gọn gàng và nhanh chóng như vậy. Ngày đầu đi làm mà rất bình tĩnh. Cảm ơn bạn.'
  },
  g2_cold: {
    mn: 'Ойлголоо. Дараагийн удаа зочин оруулахаасаа өмнө заавал урьдчилж шалгаарай.',
    en: 'Understood. Please make sure to inspect the room before check-in next time.',
    vi: 'Tôi hiểu rồi. Lần sau nhớ kiểm tra kỹ phòng trước khi nhận khách nhé.'
  },
  g3_in: {
    mn: 'Сайн байна уу, Хан Сожин байна. Өмнө нь бууж байсан Намсан харагдах дээд давхрын өрөө, өглөөний цайны купон өгөөрэй. Өдөр 2 цаг хүртэл сунгаж болох уу?',
    en: 'Hello, I am Han Seojin. I would like a high-floor Namsan view room like last time with a breakfast coupon. Can I check out at 2 PM?',
    vi: 'Xin chào, tôi là Han Seojin. Cho tôi phòng tầng cao hướng Namsan như lần trước kèm phiếu ăn sáng nhé. Tôi trả phòng lúc 2 giờ chiều được không?'
  },
  g3_happy: {
    mn: 'Энэ газрын үйлчилгээ үнэхээр нарийн нямбай шүү. Өдөр 2 цагийн гаралт хүртэл анхаарч өгсөнд баярлалаа. Тухтай амраад явъя!',
    en: 'The service here is always so thoughtful. Thank you for arranging the 2 PM checkout too. I will have a wonderful stay!',
    vi: 'Dịch vụ ở đây lúc nào cũng chu đáo. Cảm ơn bạn đã xếp cả giờ trả phòng 2 giờ chiều. Tôi sẽ nghỉ ngơi thật thoải mái!'
  },
  c05_debrief: {
    mn: 'Анхны бодит ээлжээ маш сайн дуусгалаа! Саяных шиг сандрам мөчид тайван хариулах мэдрэмж бол жинхэнэ зочид буудлын ажилтны эхлэл шүү.',
    en: 'Great work on your first live shift! Staying calm under pressure just like that is the true start of a hotelier.',
    vi: 'Bạn đã hoàn thành ca làm đầu tiên rất xuất sắc! Giữ bình tĩnh trong khoảnh khắc căng thẳng chính là bước khởi đầu của nhân viên khách sạn.'
  }
});

/** Two caption lines: the Korean line as spoken on film and, for mn, en and vi, its translation. */
export function captionLines(clipKey, koText, lang) {
  const code = normalizeLang(lang);
  const ko = String(koText || '');
  if (!ko) return { ko: '', tr: '' };
  const tr = code === 'ko' ? '' : CAPTION_I18N[clipKey]?.[code] || '';
  return { ko, tr };
}

// ---------- hotel front: screen words, keyed by the Korean text ----------
const TEXT = {
  mn: {
    '보고 듣고 직접 말하며 손님 세 분을 맞이해 보세요': 'Гурван зочныг харж, сонсож, өөрөө ярьж угтаарай',
    '직무 선택': 'Ажил сонгох',
    '근무 방식': 'Ээлжийн төрөл',
    '언어 선택': 'Хэл сонгох',
    '기본 근무': 'Энгийн ээлж',
    '러시아워': 'Ачаалалтай цаг',
    '근무 시작': 'Ээлж эхлүүлэх',
    '자막 켜기': 'Хадмал асаах',
    '자막 끄기': 'Хадмал унтраах',
    '소리 켜기': 'Дуу нээх',
    '소리 끄기': 'Дуу хаах',
    '프런트 벨 누르기': 'Хонх дарах',
    '여권 확인하기': 'Паспорт шалгах',
    '객실 모니터 열기': 'Өрөөний дэлгэц нээх',
    '키카드 발급하기': 'Түлхүүр карт гаргах',
    '단골 카드 확인하기': 'Байнгын зочны карт шалгах',
    '여권을 먼저 확인해 주세요': 'Эхлээд паспортыг шалгаарай',
    '단골 카드를 먼저 확인해 주세요': 'Эхлээд байнгын зочны картыг шалгаарай',
    '여권': 'Паспорт',
    '단골 카드': 'Байнгын зочны карт',
    '확인': 'Батлах',
    '객실 배정': 'Өрөө хуваарилах',
    '함께 챙길 요청': 'Хамт анхаарах хүсэлт',
    '정비 중이라 지금은 배정할 수 없어요': 'Засвартай тул одоо өгөх боломжгүй',
    '다른 손님이 머물고 계신 방이에요': 'Өөр зочин байрлаж буй өрөө',
    '승강기 앞이라 회의 중 소음이 들릴 수 있어요': 'Лифтний өмнө тул хурлын үеэр чимээ сонсогдож болно',
    '손님이 방금 항의하신 그 방이에요': 'Зочны сая гомдол гаргасан өрөө',
    '지난번 묵으신 남산 뷰가 아니에요': 'Өмнө нь байсан Намсан харагдах өрөө биш',
    '조식 쿠폰과 오후 2시 체크아웃도 부탁하셨어요': 'Өглөөний цайны купон, өдөр 2 цагийн гаралтыг бас хүссэн',
    '먼저 진심을 담아 사과하고 바로 확인하겠다고 말씀해 주세요': 'Эхлээд чин сэтгэлээсээ уучлал гуйж, шууд шалгана гэж хэлээрэй',
    '새 객실 안내를 직접 말씀해 주세요': 'Шинэ өрөөг өөрөө танилцуулаарай',
    '마이크 없이 키 전달하기': 'Микрофонгүй түлхүүр өгөх',
    '마이크 없이 사과 전하기': 'Микрофонгүй уучлал гуйх',
    '마이크를 쓸 수 없어요. 아래 버튼으로 이어가 주세요': 'Микрофон ашиглах боломжгүй. Доорх товчоор үргэлжлүүлээрэй',
    '마이크를 찾지 못했어요. 아래 버튼으로 이어가 주세요': 'Микрофон олдсонгүй. Доорх товчоор үргэлжлүүлээрэй',
    '이 화면에서는 마이크를 열 수 없어요. 아래 버튼으로 이어가 주세요': 'Энэ хуудсанд микрофон нээх боломжгүй. Доорх товчоор үргэлжлүүлээрэй',
    '음성 인식을 준비하고 있어요. 아래 버튼으로 바로 이어가도 돼요': 'Яриа танихыг бэлдэж байна. Доорх товчоор шууд үргэлжлүүлж болно',
    '음성 인식을 열지 못했어요. 아래 버튼으로 이어가 주세요': 'Яриа танихыг нээж чадсангүй. Доорх товчоор үргэлжлүүлээрэй',
    '잘 들리지 않았어요. 한 번 더 말씀해 주세요': 'Сайн сонсогдсонгүй. Дахин нэг хэлээрэй',
    '첫 출근 실전 근무를 마쳤습니다': 'Анхны бодит ээлжээ дуусгалаа',
    '얻은 실전 감각': 'Олж авсан бодит мэдрэмж',
    '신속한 첫 응대': 'Шуурхай анхны үйлчилгээ',
    '오배정 침착 수습': 'Буруу өрөөг тайван зассан',
    '클레임 진정 성공': 'Гомдлыг тайвшруулсан',
    '단골 세부 요청 반영': 'Байнгын зочны хүсэлтийг биелүүлсэн',
    '직접 음성 응대': 'Дуу хоолойгоор хариулсан',
    '러시아워 완주': 'Ачаалалтай цагийг дуусгасан',
    '다급함에서 안도로': 'Яаралтайгаас тайвшрал руу',
    '강한 항의에서 신뢰로': 'Хүчтэй гомдлоос итгэл рүү',
    '강한 항의에서 아쉬운 수긍으로': 'Хүчтэй гомдлоос дурамжхан зөвшөөрөл рүү',
    '세심한 요청에서 만족으로': 'Нарийн хүсэлтээс сэтгэл ханамж руу',
    '조식 쿠폰 포함': 'Өглөөний цайны купонтой',
    '오후 2시 체크아웃': 'Өдөр 2 цагт гарах',
    '직접 음성 안내': 'Дуу хоолойгоор хариулсан',
    '현장 키카드 전달': 'Шууд гардуулсан',
    '러시아워로 도전': 'Ачаалалтай цагаар турших',
    '기본 근무로 돌아가기': 'Энгийн ээлж рүү буцах',
    '해외영업과 무역 실사 VR도 체험하기': 'Гадаад худалдааны бодит VR-ийг бас турших',
    '정비 중': 'Засвартай',
    '투숙 중': 'Зочинтой',
    '빈방': 'Сул өрөө',
    '고층 안쪽': 'Дээд давхар, дотор тал',
    '승강기 앞': 'Лифтний өмнө',
    '청소 안 됨': 'Цэвэрлээгүй',
    '일반 디럭스': 'Энгийн делюкс',
    '코너 스위트': 'Булангийн люкс',
    '남산 뷰 고층': 'Намсан харагдах дээд давхар',
    '도심 뷰': 'Хотын харагдац',
    '화면을 불러오지 못했어요. 새로 고침해 주세요': 'Хуудсыг ачаалж чадсангүй. Дахин ачаалаарай'
  },
  en: {
    '보고 듣고 직접 말하며 손님 세 분을 맞이해 보세요': 'See, listen and speak for yourself as you welcome three guests',
    '직무 선택': 'Choose a job',
    '근무 방식': 'Shift type',
    '언어 선택': 'Choose language',
    '기본 근무': 'Standard shift',
    '러시아워': 'Rush hour',
    '근무 시작': 'Start shift',
    '자막 켜기': 'Turn on captions',
    '자막 끄기': 'Turn off captions',
    '소리 켜기': 'Turn sound on',
    '소리 끄기': 'Mute sound',
    '프런트 벨 누르기': 'Ring the front bell',
    '여권 확인하기': 'Check the passport',
    '객실 모니터 열기': 'Open the room monitor',
    '키카드 발급하기': 'Issue the keycard',
    '단골 카드 확인하기': 'Check the regular guest card',
    '여권을 먼저 확인해 주세요': 'Please check the passport first',
    '단골 카드를 먼저 확인해 주세요': 'Please check the regular guest card first',
    '여권': 'Passport',
    '단골 카드': 'Regular guest card',
    '확인': 'Confirm',
    '객실 배정': 'Room assignment',
    '함께 챙길 요청': 'Extra requests',
    '정비 중이라 지금은 배정할 수 없어요': 'Under maintenance, so it cannot be assigned now',
    '다른 손님이 머물고 계신 방이에요': 'Another guest is staying in this room',
    '승강기 앞이라 회의 중 소음이 들릴 수 있어요': 'It faces the elevator, so the call may be noisy',
    '손님이 방금 항의하신 그 방이에요': 'This is the room the guest just complained about',
    '지난번 묵으신 남산 뷰가 아니에요': 'This is not the Namsan view from last time',
    '조식 쿠폰과 오후 2시 체크아웃도 부탁하셨어요': 'She also asked for a breakfast coupon and 2 PM checkout',
    '먼저 진심을 담아 사과하고 바로 확인하겠다고 말씀해 주세요': 'Apologize sincerely first, then say you will check right away',
    '새 객실 안내를 직접 말씀해 주세요': 'Tell the guest about the new room yourself',
    '마이크 없이 키 전달하기': 'Hand over the key without the mic',
    '마이크 없이 사과 전하기': 'Apologize without the mic',
    '마이크를 쓸 수 없어요. 아래 버튼으로 이어가 주세요': 'The mic is not available. Please continue with the button below',
    '마이크를 찾지 못했어요. 아래 버튼으로 이어가 주세요': 'No mic was found. Please continue with the button below',
    '이 화면에서는 마이크를 열 수 없어요. 아래 버튼으로 이어가 주세요': 'The mic cannot open on this page. Please continue with the button below',
    '음성 인식을 준비하고 있어요. 아래 버튼으로 바로 이어가도 돼요': 'Speech recognition is getting ready. You can continue with the button below',
    '음성 인식을 열지 못했어요. 아래 버튼으로 이어가 주세요': 'Speech recognition could not start. Please continue with the button below',
    '잘 들리지 않았어요. 한 번 더 말씀해 주세요': 'We could not hear you well. Please say it once more',
    '첫 출근 실전 근무를 마쳤습니다': 'You finished your first live shift',
    '얻은 실전 감각': 'Skills you showed',
    '신속한 첫 응대': 'Quick first welcome',
    '오배정 침착 수습': 'Calm fix after a wrong room',
    '클레임 진정 성공': 'Complaint calmed down',
    '단골 세부 요청 반영': 'Regular guest details covered',
    '직접 음성 응대': 'Spoken in Korean',
    '러시아워 완주': 'Rush hour finished',
    '다급함에서 안도로': 'From rushed to relieved',
    '강한 항의에서 신뢰로': 'From angry to trusting',
    '강한 항의에서 아쉬운 수긍으로': 'From angry to reluctantly accepting',
    '세심한 요청에서 만족으로': 'From detailed requests to satisfied',
    '조식 쿠폰 포함': 'Breakfast coupon',
    '오후 2시 체크아웃': '2 PM checkout',
    '직접 음성 안내': 'Spoken in Korean',
    '현장 키카드 전달': 'Handed over',
    '러시아워로 도전': 'Try rush hour',
    '기본 근무로 돌아가기': 'Back to standard shift',
    '해외영업과 무역 실사 VR도 체험하기': 'Try the Export Trade live VR too',
    '정비 중': 'Maintenance',
    '투숙 중': 'Occupied',
    '빈방': 'Vacant',
    '고층 안쪽': 'High floor, inner side',
    '승강기 앞': 'By the elevator',
    '청소 안 됨': 'Not cleaned',
    '일반 디럭스': 'Standard deluxe',
    '코너 스위트': 'Corner suite',
    '남산 뷰 고층': 'High floor Namsan view',
    '도심 뷰': 'City view',
    '화면을 불러오지 못했어요. 새로 고침해 주세요': 'The page could not load. Please refresh'
  },
  vi: {
    '보고 듣고 직접 말하며 손님 세 분을 맞이해 보세요': 'Xem, nghe và tự nói để đón ba vị khách',
    '직무 선택': 'Chọn công việc',
    '근무 방식': 'Loại ca',
    '언어 선택': 'Chọn ngôn ngữ',
    '기본 근무': 'Ca thường',
    '러시아워': 'Giờ cao điểm',
    '근무 시작': 'Bắt đầu ca',
    '자막 켜기': 'Bật phụ đề',
    '자막 끄기': 'Tắt phụ đề',
    '소리 켜기': 'Bật âm thanh',
    '소리 끄기': 'Tắt âm thanh',
    '프런트 벨 누르기': 'Bấm chuông lễ tân',
    '여권 확인하기': 'Kiểm tra hộ chiếu',
    '객실 모니터 열기': 'Mở màn hình phòng',
    '키카드 발급하기': 'Tạo thẻ phòng',
    '단골 카드 확인하기': 'Kiểm tra thẻ khách quen',
    '여권을 먼저 확인해 주세요': 'Hãy kiểm tra hộ chiếu trước',
    '단골 카드를 먼저 확인해 주세요': 'Hãy kiểm tra thẻ khách quen trước',
    '여권': 'Hộ chiếu',
    '단골 카드': 'Thẻ khách quen',
    '확인': 'Xác nhận',
    '객실 배정': 'Xếp phòng',
    '함께 챙길 요청': 'Yêu cầu kèm theo',
    '정비 중이라 지금은 배정할 수 없어요': 'Phòng đang bảo trì nên chưa thể xếp',
    '다른 손님이 머물고 계신 방이에요': 'Phòng này đang có khách khác ở',
    '승강기 앞이라 회의 중 소음이 들릴 수 있어요': 'Phòng trước thang máy nên có thể ồn khi họp',
    '손님이 방금 항의하신 그 방이에요': 'Đây là phòng khách vừa phàn nàn',
    '지난번 묵으신 남산 뷰가 아니에요': 'Đây không phải phòng hướng Namsan như lần trước',
    '조식 쿠폰과 오후 2시 체크아웃도 부탁하셨어요': 'Khách còn nhờ phiếu ăn sáng và trả phòng lúc 2 giờ chiều',
    '먼저 진심을 담아 사과하고 바로 확인하겠다고 말씀해 주세요': 'Hãy xin lỗi chân thành trước rồi nói sẽ kiểm tra ngay',
    '새 객실 안내를 직접 말씀해 주세요': 'Hãy tự giới thiệu phòng mới cho khách',
    '마이크 없이 키 전달하기': 'Trao chìa khóa không dùng micro',
    '마이크 없이 사과 전하기': 'Xin lỗi không dùng micro',
    '마이크를 쓸 수 없어요. 아래 버튼으로 이어가 주세요': 'Không dùng được micro. Hãy tiếp tục bằng nút bên dưới',
    '마이크를 찾지 못했어요. 아래 버튼으로 이어가 주세요': 'Không tìm thấy micro. Hãy tiếp tục bằng nút bên dưới',
    '이 화면에서는 마이크를 열 수 없어요. 아래 버튼으로 이어가 주세요': 'Trang này không mở được micro. Hãy tiếp tục bằng nút bên dưới',
    '음성 인식을 준비하고 있어요. 아래 버튼으로 바로 이어가도 돼요': 'Đang chuẩn bị nhận diện giọng nói. Bạn có thể tiếp tục bằng nút bên dưới',
    '음성 인식을 열지 못했어요. 아래 버튼으로 이어가 주세요': 'Không mở được nhận diện giọng nói. Hãy tiếp tục bằng nút bên dưới',
    '잘 들리지 않았어요. 한 번 더 말씀해 주세요': 'Chưa nghe rõ. Hãy nói lại một lần nữa',
    '첫 출근 실전 근무를 마쳤습니다': 'Bạn đã hoàn thành ca làm thực tế đầu tiên',
    '얻은 실전 감각': 'Kỹ năng bạn đã thể hiện',
    '신속한 첫 응대': 'Đón khách nhanh chóng',
    '오배정 침착 수습': 'Bình tĩnh sửa phòng xếp nhầm',
    '클레임 진정 성공': 'Xoa dịu được khiếu nại',
    '단골 세부 요청 반영': 'Đáp ứng yêu cầu khách quen',
    '직접 음성 응대': 'Trả lời bằng giọng nói',
    '러시아워 완주': 'Hoàn thành giờ cao điểm',
    '다급함에서 안도로': 'Từ vội vàng sang yên tâm',
    '강한 항의에서 신뢰로': 'Từ phàn nàn gay gắt sang tin tưởng',
    '강한 항의에서 아쉬운 수긍으로': 'Từ phàn nàn gay gắt sang miễn cưỡng chấp nhận',
    '세심한 요청에서 만족으로': 'Từ yêu cầu tỉ mỉ sang hài lòng',
    '조식 쿠폰 포함': 'Kèm phiếu ăn sáng',
    '오후 2시 체크아웃': 'Trả phòng lúc 2 giờ chiều',
    '직접 음성 안내': 'Trả lời bằng giọng nói',
    '현장 키카드 전달': 'Trao trực tiếp',
    '러시아워로 도전': 'Thử giờ cao điểm',
    '기본 근무로 돌아가기': 'Quay lại ca thường',
    '해외영업과 무역 실사 VR도 체험하기': 'Trải nghiệm thêm VR Xuất nhập khẩu',
    '정비 중': 'Đang bảo trì',
    '투숙 중': 'Có khách',
    '빈방': 'Phòng trống',
    '고층 안쪽': 'Tầng cao phía trong',
    '승강기 앞': 'Trước thang máy',
    '청소 안 됨': 'Chưa dọn',
    '일반 디럭스': 'Deluxe thường',
    '코너 스위트': 'Suite góc',
    '남산 뷰 고층': 'Tầng cao hướng Namsan',
    '도심 뷰': 'Hướng thành phố',
    '화면을 불러오지 못했어요. 새로 고침해 주세요': 'Không tải được trang. Hãy tải lại'
  }
};

// Korean lines with a number inside: [pattern, { lang: (match) => text }].
const PATTERNS = [
  [/^(\d+)호 안내를 직접 말씀해 주세요$/, {
    mn: (m) => `${m[1]} тоот өрөөг өөрөө танилцуулаарай`,
    en: (m) => `Tell the guest about room ${m[1]} yourself`,
    vi: (m) => `Hãy tự giới thiệu phòng ${m[1]} cho khách`
  }],
  [/^배정한 (\d+)호로 다시 말씀해 주세요$/, {
    mn: (m) => `Хуваарилсан ${m[1]} тоот өрөөгөө дахин хэлээрэй`,
    en: (m) => `Please say the assigned room ${m[1]} again`,
    vi: (m) => `Hãy nói lại phòng ${m[1]} đã xếp`
  }],
  [/^근무 시간 (.+)$/, {
    mn: (m) => `Ээлжийн хугацаа ${durationText('mn', m[1])}`,
    en: (m) => `Shift time ${durationText('en', m[1])}`,
    vi: (m) => `Thời gian ca ${durationText('vi', m[1])}`
  }],
  [/^(\S+) 님 응대를 마쳤어요$/, {
    mn: (m) => guestDoneText('mn', idByKoName(m[1]), m[1]),
    en: (m) => guestDoneText('en', idByKoName(m[1]), m[1]),
    vi: (m) => guestDoneText('vi', idByKoName(m[1]), m[1])
  }],
  [/^손님 (\d+) \/ (\d+)$/, {
    mn: (m) => `Зочин ${m[1]} / ${m[2]}`,
    en: (m) => `Guest ${m[1]} / ${m[2]}`,
    vi: (m) => `Khách ${m[1]} / ${m[2]}`
  }]
];

/** Translate a Korean screen line, or return it unchanged for ko and unknown lines. */
export function tr(lang, ko) {
  const code = normalizeLang(lang);
  const text = String(ko ?? '');
  if (code === 'ko' || !text) return text;
  const hit = TEXT[code]?.[text];
  if (hit) return hit;
  const commonKey = Object.keys(COMMON_I18N.ko).find((k) => COMMON_I18N.ko[k] === text);
  if (commonKey) return COMMON_I18N[code][commonKey];
  for (const [re, by] of PATTERNS) {
    const m = re.exec(text);
    if (m && by[code]) return by[code](m);
  }
  return text;
}

/** Korean "3분 20초" style time in another language. */
export function durationText(lang, koDuration) {
  const code = normalizeLang(lang);
  const text = String(koDuration || '');
  if (code === 'ko') return text;
  const m = /^(?:(\d+)분)?\s*(?:(\d+)초)?$/.exec(text.trim());
  if (!m || (!m[1] && !m[2])) return text;
  const unit = { mn: ['мин', 'сек'], en: ['min', 's'], vi: ['phút', 'giây'] }[code];
  return [m[1] ? `${m[1]} ${unit[0]}` : '', m[2] ? `${m[2]} ${unit[1]}` : ''].filter(Boolean).join(' ');
}

/** Seconds as a short time in the chosen language. */
export function formatDuration(lang, sec) {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return durationText(lang, m ? `${m}분 ${s}초` : `${s}초`);
}

// ---------- hotel front: people, rooms and the field phrase ----------
export const PEOPLE_I18N = Object.freeze({
  g1: { ko: '김준호', latin: 'Kim Junho', mn: 'Ким Жүнху' },
  g2: { ko: '박태준', latin: 'Park Taejun', mn: 'Пак Тэжүн' },
  g3: { ko: '한서진', latin: 'Han Seojin', mn: 'Хан Сожин' }
});

function idByKoName(name) {
  return Object.keys(PEOPLE_I18N).find((id) => PEOPLE_I18N[id].ko === name) || '';
}

/** A guest name for the chosen language (Korean name with the honorific for ko). */
export function personName(lang, id, koName) {
  const code = normalizeLang(lang);
  if (code === 'ko') return `${koName} 님`;
  const p = PEOPLE_I18N[id];
  if (!p) return koName;
  return code === 'mn' ? p.mn : p.latin;
}

/** One line when a guest leaves the desk. */
export function guestDoneText(lang, id, koName) {
  const code = normalizeLang(lang);
  if (code === 'ko') return `${koName} 님 응대를 마쳤어요`;
  const name = personName(code, id, koName);
  return { mn: `${name}-д үйлчилж дууслаа`, en: `You finished helping ${name}`, vi: `Bạn đã phục vụ xong ${name}` }[code];
}

/** Room line for the closing card. */
export function roomText(lang, no, upgrade) {
  if (!no) return '';
  const code = normalizeLang(lang);
  if (code === 'mn') return `${no} тоот${upgrade ? ' дэвшүүлсэн' : ''}`;
  if (code === 'en') return `Room ${no}${upgrade ? ' upgrade' : ''}`;
  if (code === 'vi') return `Phòng ${no}${upgrade ? ' nâng hạng' : ''}`;
  return `${no}호${upgrade ? ' 업그레이드' : ''}`;
}

/** What the field phrase (the Korean tip under each guest) means. */
export const TIP_I18N = Object.freeze({
  g1: {
    mn: 'Хуралд саад болохгүйн тулд лифтнээс хол, дээд давхрын дотор талын 802 тоот өрөөг бэлдлээ. Хурлаа амжилттай хийгээрэй.',
    en: 'We prepared room 802, a quiet high-floor room away from the elevator, so nothing disturbs your call. Good luck with your meeting.',
    vi: 'Chúng tôi đã chuẩn bị phòng 802 tầng cao, xa thang máy để không ảnh hưởng cuộc họp. Chúc anh họp thật suôn sẻ.'
  },
  g2: {
    mn: 'Эхлээд таныг бухимдуулсанд үнэхээр уучлаарай. Шууд шалгаад одоо тухтай амрах өрөө рүү шилжүүлье.',
    en: 'First, I am truly sorry for the trouble. I will check right away and move you to a room where you can rest now.',
    vi: 'Trước hết thành thật xin lỗi vì sự bất tiện. Tôi sẽ kiểm tra ngay và chuyển anh sang phòng có thể nghỉ ngơi thoải mái.'
  },
  g3: {
    mn: 'Дахин ирсэнд баярлалаа. Өмнөх шигээ Намсан харагдах 1102 тоот, өглөөний цайны купон, өдөр 2 цагийн гаралтыг бэлдлээ.',
    en: 'Thank you for coming back. Like last time, we prepared Namsan view room 1102 with a breakfast coupon and 2 PM checkout.',
    vi: 'Cảm ơn chị đã quay lại. Như lần trước, chúng tôi đã chuẩn bị phòng 1102 hướng Namsan, phiếu ăn sáng và trả phòng lúc 2 giờ chiều.'
  }
});

export function tipTranslation(lang, id) {
  const code = normalizeLang(lang);
  return code === 'ko' ? '' : TIP_I18N[id]?.[code] || '';
}

// What to do at the mic, in the student's language.
const SPEAK_GUIDE = Object.freeze({
  checkin: {
    mn: 'Зочинд өрөөг нь солонгосоор танилцуулаарай',
    en: 'Guide the guest to the room in Korean',
    vi: 'Hãy giới thiệu phòng cho khách bằng tiếng Hàn'
  },
  apology: {
    mn: 'Эхлээд чин сэтгэлээсээ уучлал гуйгаарай',
    en: 'Start with a sincere apology',
    vi: 'Hãy bắt đầu bằng lời xin lỗi chân thành'
  }
});

export const EXAMPLE_PREFIX = '예시 한국어: ';

// Context-specific Korean speaking examples for Park Taejun (apology vs. assigned room 704 or 901).
const SPEAK_EXAMPLES = Object.freeze({
  g2_apology: {
    ko: '방 청소 문제로 불편을 드려 정말 죄송합니다. 바로 확인해 드리겠습니다.',
    mn: 'Өрөөний цэвэрлэгээний асуудлаар төвөг удсанд үнэхээр уучлаарай. Одоо шууд шалгаж өгье.',
    en: 'I am truly sorry for the room cleaning issue. I will check right away.',
    vi: 'Thành thật xin lỗi vì sự cố dọn phòng. Tôi sẽ kiểm tra ngay lập tức.'
  },
  g2_704: {
    ko: '불편을 드려 다시 한번 죄송합니다. 일반 디럭스 704호로 새로 배정해 드렸습니다. 편히 쉬세요.',
    mn: 'Төвөг удсанд дахин уучлаарай. Энгийн делюкс 704 тоот өрөөг шинээр бэлдлээ. Тухтай амраарай.',
    en: 'I am sorry again for the trouble. I have assigned you to deluxe room 704. Please get some rest.',
    vi: 'Xin lỗi anh một lần nữa. Tôi đã xếp lại phòng deluxe 704 cho anh. Chúc anh nghỉ ngơi thoải mái.'
  },
  g2_901: {
    ko: '불편을 드려 다시 한번 죄송합니다. 코너 스위트 901호로 업그레이드해 드렸습니다. 편히 쉬세요.',
    mn: 'Төвөг удсанд дахин уучлаарай. Булангийн люкс 901 тоот өрөө рүү дэвшүүлж бэлдлээ. Тухтай амраарай.',
    en: 'I am sorry again for the trouble. I have upgraded you to corner suite 901. Please get some rest.',
    vi: 'Xin lỗi anh một lần nữa. Tôi đã nâng hạng cho anh lên phòng suite góc 901. Chúc anh nghỉ ngơi thoải mái.'
  }
});

/** Speaking helper under the voice prompt, or null for ko and when no one is waiting for words. */
export function voiceHintView(lang, snap, pilot) {
  const code = normalizeLang(lang);
  if (code === 'ko' || !snap?.voiceKind) return null;
  const guest = (pilot?.guests || []).find((g) => g.id === snap.guestId);
  if (!guest?.tip) return null;
  const kind = snap.voiceKind === 'apology' ? 'apology' : 'checkin';
  let exampleKo = guest.tip;
  let exampleTr = tipTranslation(code, guest.id);
  if (guest.id === 'g2') {
    const key = kind === 'apology' ? 'g2_apology' : snap.assignedRoom === '704' ? 'g2_704' : 'g2_901';
    exampleKo = SPEAK_EXAMPLES[key].ko;
    exampleTr = SPEAK_EXAMPLES[key][code];
  }
  return {
    label: common(code, 'speakHintLabel'),
    guide: SPEAK_GUIDE[kind][code],
    example: `${EXAMPLE_PREFIX}${exampleKo}`,
    exampleTr
  };
}

/** Every translated line, for checks. */
export function allTranslatedText() {
  const out = [];
  for (const lang of LANGS) out.push(...Object.values(COMMON_I18N[lang]));
  for (const row of Object.values(CAPTION_I18N)) out.push(...Object.values(row));
  for (const lang of ['mn', 'en', 'vi']) out.push(...Object.values(TEXT[lang]));
  for (const row of Object.values(TIP_I18N)) out.push(...Object.values(row));
  for (const row of Object.values(SPEAK_GUIDE)) out.push(...Object.values(row));
  for (const row of Object.values(SPEAK_EXAMPLES)) out.push(...Object.values(row));
  for (const p of Object.values(PEOPLE_I18N)) out.push(p.latin, p.mn);
  return out;
}

export const TEXT_I18N = TEXT;
