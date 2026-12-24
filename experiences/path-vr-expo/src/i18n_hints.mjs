// Hotel front words for the native language hint mode. Helpers and common words live in path-vr-shared/i18n_common.mjs.
import { defineJobI18n, durationText, normalizeLang } from '../../path-vr-shared/i18n_common.mjs?v=1';

export {
  LANGS, HINT_LANGS, LANG_BUTTONS, normalizeLang, langFromSearch, withLang,
  COMMON_I18N, common, durationText, formatDuration, EXAMPLE_PREFIX
} from '../../path-vr-shared/i18n_common.mjs?v=1';

// ---------- captions (Korean stays on the first line) ----------
export const CAPTION_I18N = Object.freeze({
  c01_orient: {
    mn: 'Тавтай морил, анхны ажлын өдөр чинь биз дээ? Эргэн тойрноо хараад эхлээд баруун талын гуулин хонхыг нэг дарж үзэх үү?',
    en: 'Welcome, it is your first shift, right? Look around, then tap the brass bell on your right first.',
    vi: 'Chào mừng bạn, hôm nay là ca làm đầu tiên phải không? Hãy nhìn quanh rồi bấm thử chiếc chuông đồng bên phải trước nhé.',
    zh: '欢迎，今天是第一天上班吧？先看看四周，然后按一下右边的黄铜铃好吗？',
    uz: 'Xush kelibsiz, bugun birinchi ish kuningizmi? Atrofga qarab chiqing, keyin oʻng tomondagi jez qoʻngʻiroqni bir bosib koʻring.'
  },
  c02_handover: {
    mn: 'Сайн байна, маш хурдан ойлголоо. Яг одоо анхны зочин ирж байна, паспортыг нь шалгаад сул өрөө хуваарилж өөрөө хэлж үзээрэй.',
    en: 'Nice, you caught on fast. Your first guest is arriving now, so check their passport, assign an open room, and greet them in your own voice.',
    vi: 'Tốt lắm, bạn nắm bắt rất nhanh. Vị khách đầu tiên đang tới, hãy kiểm tra hộ chiếu, xếp phòng trống rồi trực tiếp nói với khách nhé.',
    zh: '很好，反应真快。第一位客人来了，请查看护照、分配空房，再亲口告诉客人。',
    uz: 'Yaxshi, tez ilgʻab olar ekansiz. Birinchi mehmon kelyapti: pasportni tekshiring, boʻsh xona ajrating va oʻzingiz aytib bering.'
  },
  c03_junho_in: {
    mn: 'Сайн байна уу, Ким Жүнху байна. 15 минутын дараа видео хуралтай тул чимээгүй дээд давхрын өрөө хурдан өгч болох уу?',
    en: 'Hello, I am Kim Junho. I have a video call in 15 minutes, so could you quickly assign a quiet high-floor room?',
    vi: 'Xin chào, tôi là Kim Junho. Tôi có cuộc họp trực tuyến sau 15 phút, bạn xếp nhanh giúp tôi phòng tầng cao yên tĩnh nhé?',
    zh: '您好，我用Kim Junho的名字预订了。15分钟后有视频会议，能尽快给我一间安静的高层房间吗？',
    uz: 'Assalomu alaykum, Kim Junho nomiga bron qilganman. 15 daqiqadan soʻng onlayn yigʻilishim bor, tinch, yuqori qavatdagi xonani tezroq bera olasizmi?'
  },
  g1_impatient: {
    mn: 'Уучлаарай, хурал эхлэхэд хугацаа бага үлдлээ. Бүртгэлээ жаахан хурдасгаж болох уу?',
    en: 'Excuse me, my meeting is about to start. Could we speed up check-in a little?',
    vi: 'Xin lỗi, sắp đến giờ họp rồi. Bạn có thể làm thủ tục nhanh hơn một chút không?',
    zh: '不好意思，我的视频会议马上就要开始了。分配房间能稍微快一点吗？',
    uz: 'Kechirasiz, onlayn yigʻilishim hozir boshlanadi. Xona ajratishni biroz tezlashtira olasizmi?'
  },
  g1_warn: {
    mn: 'Хүлээгээрэй, 805 тоот лифтний яг өмнө биш үү? Хурлын үеэр чимээтэй байх тул чимээгүй өрөөгөөр сольж өгөх үү?',
    en: 'Wait, is room 805 right in front of the elevator? It will be noisy during my call. Could you change it to a quiet room?',
    vi: 'Khoan đã, phòng 805 ngay trước thang máy phải không? Họp sẽ ồn lắm, bạn đổi sang phòng yên tĩnh giúp tôi được không?',
    zh: '等一下，805号房不是就在电梯门口吗？开会时会很吵，能换一间安静的房间吗？',
    uz: 'Toʻxtang, 805-xona liftning roppa-rosa roʻparasida emasmi? Yigʻilish paytida shovqin boʻladi, tinchroq xonaga almashtirib bera olasizmi?'
  },
  c04_junho_happy: {
    mn: 'Хөөх, үнэхээр хурдан юм! Чимээгүй дээд давхрын өрөөнд баярлалаа. Хурлаа сайн хийгээд ирье.',
    en: 'Wow, that was fast! Thank you for the quiet high-floor room. My meeting will go smoothly.',
    vi: 'Ôi nhanh thật đấy! Cảm ơn bạn đã xếp phòng tầng cao yên tĩnh. Tôi sẽ họp thật tốt.',
    zh: '哇，真快！谢谢您安排安静的高层房间。我会顺利开完会的。',
    uz: 'Voy, juda tez boʻldi! Tinch, yuqori qavatdagi xona uchun rahmat. Yigʻilishni yaxshi oʻtkazaman.'
  },
  g2_in: {
    mn: 'Хөөе, сая 604 тоот руу орсон чинь огт цэвэрлээгүй байна шүү дээ! Нисэх буудлаас шууд ирсэн байхад тоглоод байгаа юм уу?',
    en: 'Excuse me, I just went up to room 604 and it has not been cleaned at all! I came straight from the airport. Are you kidding me?',
    vi: 'Này, tôi vừa lên phòng 604 mà phòng chưa dọn chút nào cả! Tôi vừa từ sân bay tới đây, các bạn đang đùa tôi à?',
    zh: '喂，我刚上去604号房，根本就没打扫！我从机场直接过来的，你们是在开玩笑吗？',
    uz: 'Qarang, hozirgina 604-xonaga chiqdim, umuman yigʻishtirilmagan-ku! Aeroportdan toʻgʻri keldim, hazillashyapsizmi?'
  },
  g2_impatient: {
    mn: 'Хөөе, миний хэлснийг сонсож байна уу? Хариуцлагатай хүнээ дуудах уу, эсвэл хурдан шийдэж өгөөч.',
    en: 'Hello, are you listening to me? Either call a manager or fix this right away.',
    vi: 'Này, bạn có đang nghe tôi nói không? Gọi quản lý ra đây hoặc giải quyết ngay đi.',
    zh: '喂，您在听我说话吧？要么叫负责人来，要么赶紧解决。',
    uz: 'Qarang, gapimni eshityapsizmi? Masʼul xodimni chaqiring yoki tezroq hal qiling.'
  },
  g2_happy: {
    mn: 'За, шууд ингэж цэгцтэй шийдэж өгсөнд сэтгэл тайвширлаа. Анхны өдөр гэхэд маш тайван шийдлээ. Баярлалаа.',
    en: 'Thank you for handling this so promptly and cleanly. Very calm response for your first day. I appreciate it.',
    vi: 'Cảm ơn bạn đã xử lý gọn gàng và nhanh chóng như vậy. Ngày đầu đi làm mà rất bình tĩnh. Cảm ơn bạn.',
    zh: '唉，这么快就处理得干净利落，我的气也消了。听说是第一天上班，应对却非常沉着。谢谢您。',
    uz: 'Mana, shunday tez va puxta hal qilganingizdan koʻnglim joyiga tushdi. Birinchi ish kuni boʻlsa ham juda xotirjam harakat qildingiz. Rahmat.'
  },
  g2_cold: {
    mn: 'Ойлголоо. Дараагийн удаа зочин оруулахаасаа өмнө заавал урьдчилж шалгаарай.',
    en: 'Understood. Please make sure to inspect the room before check-in next time.',
    vi: 'Tôi hiểu rồi. Lần sau nhớ kiểm tra kỹ phòng trước khi nhận khách nhé.',
    zh: '知道了。下次请务必在客人入住前先检查好。',
    uz: 'Tushunarli. Keyingi safar mehmon kirishidan oldin albatta oldindan tekshirib qoʻying.'
  },
  g3_in: {
    mn: 'Сайн байна уу, Хан Сожин байна. Өмнө нь бууж байсан Намсан харагдах дээд давхрын өрөө, өглөөний цайны купон өгөөрэй. Өдөр 2 цаг хүртэл сунгаж болох уу?',
    en: 'Hello, I am Han Seojin. I would like a high-floor Namsan view room like last time with a breakfast coupon. Can I check out at 2 PM?',
    vi: 'Xin chào, tôi là Han Seojin. Cho tôi phòng tầng cao hướng Namsan như lần trước kèm phiếu ăn sáng nhé. Tôi trả phòng lúc 2 giờ chiều được không?',
    zh: '您好，我是Han Seojin。请给我上次住过的南山景观高层房间和早餐券。退房可以延到下午2点吗？',
    uz: 'Assalomu alaykum, men Han Seojinman. Oldingi safar qolgan Namsan manzarali yuqori qavat xonasi va nonushta kuponini bering. Xonani tushdan keyin soat 2 da boʻshatsam boʻladimi?'
  },
  g3_happy: {
    mn: 'Энэ газрын үйлчилгээ үнэхээр нарийн нямбай шүү. Өдөр 2 цагийн гаралт хүртэл анхаарч өгсөнд баярлалаа. Тухтай амраад явъя!',
    en: 'The service here is always so thoughtful. Thank you for arranging the 2 PM checkout too. I will have a wonderful stay!',
    vi: 'Dịch vụ ở đây lúc nào cũng chu đáo. Cảm ơn bạn đã xếp cả giờ trả phòng 2 giờ chiều. Tôi sẽ nghỉ ngơi thật thoải mái!',
    zh: '这里的服务果然一直很周到。连下午2点退房都帮我安排好了，谢谢。我会好好休息的！',
    uz: 'Bu yerning xizmati har doimgidek eʼtiborli. Tushdan keyin soat 2 dagi chiqishni ham hisobga olganingiz uchun rahmat. Yaxshi dam olaman!'
  },
  c05_debrief: {
    mn: 'Анхны бодит ээлжээ маш сайн дуусгалаа! Саяных шиг сандрам мөчид тайван хариулах мэдрэмж бол жинхэнэ зочид буудлын ажилтны эхлэл шүү.',
    en: 'Great work on your first live shift! Staying calm under pressure just like that is the true start of a hotelier.',
    vi: 'Bạn đã hoàn thành ca làm đầu tiên rất xuất sắc! Giữ bình tĩnh trong khoảnh khắc căng thẳng chính là bước khởi đầu của nhân viên khách sạn.',
    zh: '第一次实战值班辛苦了！像刚才那样在紧张时刻也能沉着应对，正是真正酒店人的起点。',
    uz: 'Birinchi amaliy smenada zoʻr ishladingiz! Hozirgidek hayajonli paytda ham xotirjam xizmat koʻrsatish haqiqiy mehmonxonachining boshlanishidir.'
  }
});

// ---------- screen words, keyed by the Korean text ----------
const TEXT = {
  mn: {
    '보고 듣고 직접 말하며 손님 세 분을 맞이해 보세요': 'Гурван зочныг харж, сонсож, өөрөө ярьж угтаарай',
    '러시아워': 'Ачаалалтай цаг',
    '근무 시작': 'Ээлж эхлүүлэх',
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
    '첫 출근 실전 근무를 마쳤습니다': 'Анхны бодит ээлжээ дуусгалаа',
    '얻은 실전 감각': 'Олж авсан бодит мэдрэмж',
    '신속한 첫 응대': 'Шуурхай анхны үйлчилгээ',
    '오배정 침착 수습': 'Буруу өрөөг тайван зассан',
    '클레임 진정 성공': 'Гомдлыг тайвшруулсан',
    '단골 세부 요청 반영': 'Байнгын зочны хүсэлтийг биелүүлсэн',
    '직접 음성 응대': 'Дуу хоолойгоор хариулсан',
    '러시아워 완주': 'Ачаалалтай цагийг дуусгасан',
    '세심한 요청에서 만족으로': 'Нарийн хүсэлтээс сэтгэл ханамж руу',
    '조식 쿠폰 포함': 'Өглөөний цайны купонтой',
    '오후 2시 체크아웃': 'Өдөр 2 цагт гарах',
    '직접 음성 안내': 'Дуу хоолойгоор хариулсан',
    '현장 키카드 전달': 'Шууд гардуулсан',
    '러시아워로 도전': 'Ачаалалтай цагаар турших',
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
    '도심 뷰': 'Хотын харагдац'
  },
  en: {
    '보고 듣고 직접 말하며 손님 세 분을 맞이해 보세요': 'See, listen and speak for yourself as you welcome three guests',
    '러시아워': 'Rush hour',
    '근무 시작': 'Start shift',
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
    '첫 출근 실전 근무를 마쳤습니다': 'You finished your first live shift',
    '얻은 실전 감각': 'Skills you showed',
    '신속한 첫 응대': 'Quick first welcome',
    '오배정 침착 수습': 'Calm fix after a wrong room',
    '클레임 진정 성공': 'Complaint calmed down',
    '단골 세부 요청 반영': 'Regular guest details covered',
    '직접 음성 응대': 'Spoken in Korean',
    '러시아워 완주': 'Rush hour finished',
    '세심한 요청에서 만족으로': 'From detailed requests to satisfied',
    '조식 쿠폰 포함': 'Breakfast coupon',
    '오후 2시 체크아웃': '2 PM checkout',
    '직접 음성 안내': 'Spoken in Korean',
    '현장 키카드 전달': 'Handed over',
    '러시아워로 도전': 'Try rush hour',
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
    '도심 뷰': 'City view'
  },
  vi: {
    '보고 듣고 직접 말하며 손님 세 분을 맞이해 보세요': 'Xem, nghe và tự nói để đón ba vị khách',
    '러시아워': 'Giờ cao điểm',
    '근무 시작': 'Bắt đầu ca',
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
    '첫 출근 실전 근무를 마쳤습니다': 'Bạn đã hoàn thành ca làm thực tế đầu tiên',
    '얻은 실전 감각': 'Kỹ năng bạn đã thể hiện',
    '신속한 첫 응대': 'Đón khách nhanh chóng',
    '오배정 침착 수습': 'Bình tĩnh sửa phòng xếp nhầm',
    '클레임 진정 성공': 'Xoa dịu được khiếu nại',
    '단골 세부 요청 반영': 'Đáp ứng yêu cầu khách quen',
    '직접 음성 응대': 'Trả lời bằng giọng nói',
    '러시아워 완주': 'Hoàn thành giờ cao điểm',
    '세심한 요청에서 만족으로': 'Từ yêu cầu tỉ mỉ sang hài lòng',
    '조식 쿠폰 포함': 'Kèm phiếu ăn sáng',
    '오후 2시 체크아웃': 'Trả phòng lúc 2 giờ chiều',
    '직접 음성 안내': 'Trả lời bằng giọng nói',
    '현장 키카드 전달': 'Trao trực tiếp',
    '러시아워로 도전': 'Thử giờ cao điểm',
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
    '도심 뷰': 'Hướng thành phố'
  },
  zh: {
    '보고 듣고 직접 말하며 손님 세 분을 맞이해 보세요': '看一看、听一听、亲口说一说，接待三位客人',
    '러시아워': '高峰时段',
    '근무 시작': '开始上班',
    '프런트 벨 누르기': '按前台铃',
    '여권 확인하기': '查看护照',
    '객실 모니터 열기': '打开客房显示屏',
    '키카드 발급하기': '制作房卡',
    '단골 카드 확인하기': '查看常客卡',
    '여권을 먼저 확인해 주세요': '请先查看护照',
    '단골 카드를 먼저 확인해 주세요': '请先查看常客卡',
    '여권': '护照',
    '단골 카드': '常客卡',
    '확인': '确认',
    '객실 배정': '分配客房',
    '함께 챙길 요청': '附加要求',
    '정비 중이라 지금은 배정할 수 없어요': '正在维修，现在无法分配',
    '다른 손님이 머물고 계신 방이에요': '这间房有其他客人入住',
    '승강기 앞이라 회의 중 소음이 들릴 수 있어요': '房间在电梯前，开会时可能听到噪音',
    '손님이 방금 항의하신 그 방이에요': '这就是客人刚才投诉的那间房',
    '지난번 묵으신 남산 뷰가 아니에요': '不是客人上次住过的南山景观房',
    '조식 쿠폰과 오후 2시 체크아웃도 부탁하셨어요': '客人还要了早餐券和下午2点退房',
    '먼저 진심을 담아 사과하고 바로 확인하겠다고 말씀해 주세요': '请先真诚道歉，再告诉客人会马上核实',
    '새 객실 안내를 직접 말씀해 주세요': '请亲口向客人介绍新房间',
    '마이크 없이 키 전달하기': '不用麦克风直接递交房卡',
    '첫 출근 실전 근무를 마쳤습니다': '您完成了第一次实战值班',
    '얻은 실전 감각': '这次展现的实战感觉',
    '신속한 첫 응대': '迅速的首次接待',
    '오배정 침착 수습': '沉着纠正错误分配',
    '클레임 진정 성공': '成功平息投诉',
    '단골 세부 요청 반영': '照顾到常客的细节要求',
    '직접 음성 응대': '语音直接应答',
    '러시아워 완주': '坚持完成高峰时段',
    '세심한 요청에서 만족으로': '从细致要求到满意',
    '조식 쿠폰 포함': '含早餐券',
    '오후 2시 체크아웃': '下午2点退房',
    '직접 음성 안내': '语音直接应答',
    '현장 키카드 전달': '直接递交',
    '러시아워로 도전': '挑战高峰时段',
    '해외영업과 무역 실사 VR도 체험하기': '也来体验海外贸易实景VR',
    '정비 중': '维修中',
    '투숙 중': '有客入住',
    '빈방': '空房',
    '고층 안쪽': '高层内侧',
    '승강기 앞': '电梯前',
    '청소 안 됨': '未打扫',
    '일반 디럭스': '普通豪华房',
    '코너 스위트': '转角套房',
    '남산 뷰 고층': '南山景观高层',
    '도심 뷰': '城市景观'
  },
  uz: {
    '보고 듣고 직접 말하며 손님 세 분을 맞이해 보세요': 'Uch mehmonni koʻrib, tinglab va oʻzingiz gapirib kutib oling',
    '러시아워': 'Tigʻiz vaqt',
    '근무 시작': 'Smenani boshlash',
    '프런트 벨 누르기': 'Qabulxona qoʻngʻirogʻini bosish',
    '여권 확인하기': 'Pasportni tekshirish',
    '객실 모니터 열기': 'Xonalar monitorini ochish',
    '키카드 발급하기': 'Kalit kartani chiqarish',
    '단골 카드 확인하기': 'Doimiy mehmon kartasini tekshirish',
    '여권을 먼저 확인해 주세요': 'Avval pasportni tekshiring',
    '단골 카드를 먼저 확인해 주세요': 'Avval doimiy mehmon kartasini tekshiring',
    '여권': 'Pasport',
    '단골 카드': 'Doimiy mehmon kartasi',
    '확인': 'Tasdiqlash',
    '객실 배정': 'Xona ajratish',
    '함께 챙길 요청': 'Qoʻshimcha soʻrovlar',
    '정비 중이라 지금은 배정할 수 없어요': 'Taʼmirda, hozir ajratib boʻlmaydi',
    '다른 손님이 머물고 계신 방이에요': 'Bu xonada boshqa mehmon turibdi',
    '승강기 앞이라 회의 중 소음이 들릴 수 있어요': 'Lift oldida, yigʻilish paytida shovqin eshitilishi mumkin',
    '손님이 방금 항의하신 그 방이에요': 'Bu mehmon hozirgina shikoyat qilgan xona',
    '지난번 묵으신 남산 뷰가 아니에요': 'Bu oldingi safar qolgan Namsan manzarali xona emas',
    '조식 쿠폰과 오후 2시 체크아웃도 부탁하셨어요': 'Mehmon nonushta kuponi va tushdan keyin soat 2 da chiqishni ham soʻragan',
    '먼저 진심을 담아 사과하고 바로 확인하겠다고 말씀해 주세요': 'Avval samimiy uzr soʻrang, keyin darhol tekshirishingizni ayting',
    '새 객실 안내를 직접 말씀해 주세요': 'Yangi xonani mehmonga oʻzingiz tanishtiring',
    '마이크 없이 키 전달하기': 'Mikrofonsiz kalitni topshirish',
    '첫 출근 실전 근무를 마쳤습니다': 'Birinchi amaliy smenangizni yakunladingiz',
    '얻은 실전 감각': 'Koʻrsatgan amaliy koʻnikmalaringiz',
    '신속한 첫 응대': 'Tezkor birinchi kutib olish',
    '오배정 침착 수습': 'Notoʻgʻri xonani xotirjam tuzatish',
    '클레임 진정 성공': 'Shikoyatni tinchitish',
    '단골 세부 요청 반영': 'Doimiy mehmon istaklarini bajarish',
    '직접 음성 응대': 'Ovoz orqali javob berildi',
    '러시아워 완주': 'Tigʻiz vaqtni oxirigacha yakunlash',
    '세심한 요청에서 만족으로': 'Nozik istaklardan mamnuniyatga',
    '조식 쿠폰 포함': 'Nonushta kuponi bilan',
    '오후 2시 체크아웃': 'Tushdan keyin soat 2 da chiqish',
    '직접 음성 안내': 'Ovoz orqali javob berildi',
    '현장 키카드 전달': 'Qoʻlda topshirildi',
    '러시아워로 도전': 'Tigʻiz vaqtni sinab koʻrish',
    '해외영업과 무역 실사 VR도 체험하기': 'Eksport savdo amaliy VR ni ham sinab koʻring',
    '정비 중': 'Taʼmirda',
    '투숙 중': 'Band',
    '빈방': 'Boʻsh xona',
    '고층 안쪽': 'Yuqori qavat, ichki tomon',
    '승강기 앞': 'Lift oldida',
    '청소 안 됨': 'Yigʻishtirilmagan',
    '일반 디럭스': 'Oddiy deluks',
    '코너 스위트': 'Burchak lyuks',
    '남산 뷰 고층': 'Namsan manzarali yuqori qavat',
    '도심 뷰': 'Shahar manzarasi'
  }
};

const PATTERNS = [
  [/^(\d+)호 안내를 직접 말씀해 주세요$/, (lang, m) => ({
    mn: `${m[1]} тоот өрөөг өөрөө танилцуулаарай`,
    en: `Tell the guest about room ${m[1]} yourself`,
    vi: `Hãy tự giới thiệu phòng ${m[1]} cho khách`,
    zh: `请亲口向客人介绍${m[1]}号房`,
    uz: `${m[1]}-xonani mehmonga oʻzingiz tanishtiring`
  }[lang])],
  [/^배정한 (\d+)호로 다시 말씀해 주세요$/, (lang, m) => ({
    mn: `Хуваарилсан ${m[1]} тоот өрөөгөө дахин хэлээрэй`,
    en: `Please say the assigned room ${m[1]} again`,
    vi: `Hãy nói lại phòng ${m[1]} đã xếp`,
    zh: `请再说一遍分配好的${m[1]}号房`,
    uz: `Ajratilgan ${m[1]}-xonani qayta ayting`
  }[lang])],
  [/^근무 시간 (.+)$/, (lang, m) => ({
    mn: `Ээлжийн хугацаа ${durationText('mn', m[1])}`,
    en: `Shift time ${durationText('en', m[1])}`,
    vi: `Thời gian ca ${durationText('vi', m[1])}`,
    zh: `工作时长 ${durationText('zh', m[1])}`,
    uz: `Smena vaqti ${durationText('uz', m[1])}`
  }[lang])],
  [/^(\S+) 님 응대를 마쳤어요$/, (lang, m) => ({
    mn: guestDoneText('mn', idByKoName(m[1]), m[1]),
    en: guestDoneText('en', idByKoName(m[1]), m[1]),
    vi: guestDoneText('vi', idByKoName(m[1]), m[1]),
    zh: guestDoneText('zh', idByKoName(m[1]), m[1]),
    uz: guestDoneText('uz', idByKoName(m[1]), m[1])
  }[lang])],
  [/^손님 (\d+) \/ (\d+)$/, (lang, m) => ({
    mn: `Зочин ${m[1]} / ${m[2]}`,
    en: `Guest ${m[1]} / ${m[2]}`,
    vi: `Khách ${m[1]} / ${m[2]}`,
    zh: `客人 ${m[1]} / ${m[2]}`,
    uz: `Mehmon ${m[1]} / ${m[2]}`
  }[lang])]
];

// ---------- people, rooms and the field phrase ----------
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
  return {
    mn: `${name}-д үйлчилж дууслаа`,
    en: `You finished helping ${name}`,
    vi: `Bạn đã phục vụ xong ${name}`,
    zh: `已完成对${name}的接待`,
    uz: `${name} uchun xizmat yakunlandi`
  }[code];
}

/** Room line for the closing card. */
export function roomText(lang, no, upgrade) {
  if (!no) return '';
  const code = normalizeLang(lang);
  if (code === 'mn') return `${no} тоот${upgrade ? ' дэвшүүлсэн' : ''}`;
  if (code === 'en') return `Room ${no}${upgrade ? ' upgrade' : ''}`;
  if (code === 'vi') return `Phòng ${no}${upgrade ? ' nâng hạng' : ''}`;
  if (code === 'zh') return `${no}号房${upgrade ? ' 升级' : ''}`;
  if (code === 'uz') return `${no}-xona${upgrade ? ' yuqori toifa' : ''}`;
  return `${no}호${upgrade ? ' 업그레이드' : ''}`;
}

/** What the field phrase (the Korean tip under each guest) means. */
export const TIP_I18N = Object.freeze({
  g1: {
    mn: 'Хуралд саад болохгүйн тулд лифтнээс хол, дээд давхрын дотор талын 802 тоот өрөөг бэлдлээ. Хурлаа амжилттай хийгээрэй.',
    en: 'We prepared room 802, a quiet high-floor room away from the elevator, so nothing disturbs your call. Good luck with your meeting.',
    vi: 'Chúng tôi đã chuẩn bị phòng 802 tầng cao, xa thang máy để không ảnh hưởng cuộc họp. Chúc anh họp thật suôn sẻ.',
    zh: '为了不打扰您开会，我们为您准备了远离电梯的高层内侧802号房。祝您会议顺利。',
    uz: 'Yigʻilishingizga xalal bermasligi uchun liftdan uzoqda, yuqori qavatning ichki tomonidagi 802-xonani tayyorladik. Yigʻilishingiz yaxshi oʻtsin.'
  },
  g2: {
    mn: 'Эхлээд таныг бухимдуулсанд үнэхээр уучлаарай. Шууд шалгаад одоо тухтай амрах өрөө рүү шилжүүлье.',
    en: 'First, I am truly sorry for the trouble. I will check right away and move you to a room where you can rest now.',
    vi: 'Trước hết thành thật xin lỗi vì sự bất tiện. Tôi sẽ kiểm tra ngay và chuyển anh sang phòng có thể nghỉ ngơi thoải mái.',
    zh: '首先，给您带来不便，真的非常抱歉。我马上核实，为您换到现在就能好好休息的房间。',
    uz: 'Avvalo, noqulaylik uchun chin dildan uzr soʻraymiz. Hozir tekshirib, sizni bemalol dam oladigan xonaga koʻchirib qoʻyamiz.'
  },
  g3: {
    mn: 'Дахин ирсэнд баярлалаа. Өмнөх шигээ Намсан харагдах 1102 тоот, өглөөний цайны купон, өдөр 2 цагийн гаралтыг бэлдлээ.',
    en: 'Thank you for coming back. Like last time, we prepared Namsan view room 1102 with a breakfast coupon and 2 PM checkout.',
    vi: 'Cảm ơn chị đã quay lại. Như lần trước, chúng tôi đã chuẩn bị phòng 1102 hướng Namsan, phiếu ăn sáng và trả phòng lúc 2 giờ chiều.',
    zh: '感谢您再次光临。和上次一样，我们为您准备了南山景观1102号房、早餐券以及下午2点退房。',
    uz: 'Yana tashrif buyurganingiz uchun rahmat. Oldingi safardagidek Namsan manzarali 1102-xona, nonushta kuponi va tushdan keyin soat 2 da chiqishni tayyorlab qoʻydik.'
  }
});

// What to do at the mic, in the student's language.
const SPEAK_GUIDE = Object.freeze({
  checkin: {
    mn: 'Зочинд өрөөг нь солонгосоор танилцуулаарай',
    en: 'Guide the guest to the room in Korean',
    vi: 'Hãy giới thiệu phòng cho khách bằng tiếng Hàn',
    zh: '请用韩语向客人介绍房间',
    uz: 'Mehmonga xonani koreys tilida tanishtiring'
  },
  apology: {
    mn: 'Эхлээд чин сэтгэлээсээ уучлал гуйгаарай',
    en: 'Start with a sincere apology',
    vi: 'Hãy bắt đầu bằng lời xin lỗi chân thành',
    zh: '先真诚地道歉',
    uz: 'Avval samimiy uzr soʻrang'
  }
});

// Context-specific Korean speaking examples for Park Taejun (apology vs. assigned room 704 or 901).
const SPEAK_EXAMPLES = Object.freeze({
  g2_apology: {
    ko: '방 청소 문제로 불편을 드려 정말 죄송합니다. 바로 확인해 드리겠습니다.',
    mn: 'Өрөөний цэвэрлэгээний асуудлаар төвөг удсанд үнэхээр уучлаарай. Одоо шууд шалгаж өгье.',
    en: 'I am truly sorry for the room cleaning issue. I will check right away.',
    vi: 'Thành thật xin lỗi vì sự cố dọn phòng. Tôi sẽ kiểm tra ngay lập tức.',
    zh: '因房间清洁问题给您带来不便，真的非常抱歉。我马上为您核实。',
    uz: 'Xona tozaligi muammosi tufayli noqulaylik tugʻdirganimiz uchun chin dildan uzr soʻraymiz. Hozir darhol tekshirib beraman.'
  },
  g2_704: {
    ko: '불편을 드려 다시 한번 죄송합니다. 일반 디럭스 704호로 새로 배정해 드렸습니다. 편히 쉬세요.',
    mn: 'Төвөг удсанд дахин уучлаарай. Энгийн делюкс 704 тоот өрөөг шинээр бэлдлээ. Тухтай амраарай.',
    en: 'I am sorry again for the trouble. I have assigned you to deluxe room 704. Please get some rest.',
    vi: 'Xin lỗi anh một lần nữa. Tôi đã xếp lại phòng deluxe 704 cho anh. Chúc anh nghỉ ngơi thoải mái.',
    zh: '再次为给您带来的不便致歉。已为您重新安排704号普通豪华房。请好好休息。',
    uz: 'Noqulaylik uchun yana bir bor uzr soʻraymiz. Sizga yangi oddiy deluks 704-xonani ajratdik. Yaxshi dam oling.'
  },
  g2_901: {
    ko: '불편을 드려 다시 한번 죄송합니다. 코너 스위트 901호로 업그레이드해 드렸습니다. 편히 쉬세요.',
    mn: 'Төвөг удсанд дахин уучлаарай. Булангийн люкс 901 тоот өрөө рүү дэвшүүлж бэлдлээ. Тухтай амраарай.',
    en: 'I am sorry again for the trouble. I have upgraded you to corner suite 901. Please get some rest.',
    vi: 'Xin lỗi anh một lần nữa. Tôi đã nâng hạng cho anh lên phòng suite góc 901. Chúc anh nghỉ ngơi thoải mái.',
    zh: '再次为给您带来的不便致歉。已为您升级到901号转角套房。请好好休息。',
    uz: 'Noqulaylik uchun yana bir bor uzr soʻraymiz. Sizga yaxshiroq xona sifatida burchak lyuks 901-xonani ajratdik. Yaxshi dam oling.'
  }
});

const words = defineJobI18n({
  captions: CAPTION_I18N,
  text: TEXT,
  patterns: PATTERNS,
  tips: TIP_I18N,
  speakGuide: SPEAK_GUIDE,
  speakExamples: SPEAK_EXAMPLES,
  extraText: Object.values(PEOPLE_I18N).flatMap((p) => [p.latin, p.mn])
});

export const { TEXT_I18N, captionLines, tr, tipTranslation, allTranslatedText } = words;

/** Speaking helper under the voice prompt, or null for ko and when no one is waiting for words. */
export function voiceHintView(lang, snap, pilot) {
  const code = normalizeLang(lang);
  if (code === 'ko' || !snap?.voiceKind) return null;
  const guest = (pilot?.guests || []).find((g) => g.id === snap.guestId);
  if (!guest?.tip) return null;
  const kind = snap.voiceKind === 'apology' ? 'apology' : 'checkin';
  let example = '';
  if (guest.id === 'g2') example = kind === 'apology' ? 'g2_apology' : snap.assignedRoom === '704' ? 'g2_704' : 'g2_901';
  return words.speakHint(code, kind, guest, example);
}
