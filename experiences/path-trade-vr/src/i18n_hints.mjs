// Export trade words for the native language hint mode. Helpers and common words live in path-vr-shared/i18n_common.mjs.
import { defineJobI18n, durationText, normalizeLang } from '../../path-vr-shared/i18n_common.mjs?v=1';

export {
  LANGS, HINT_LANGS, LANG_BUTTONS, normalizeLang, langFromSearch, withLang,
  COMMON_I18N, common, durationText, formatDuration, EXAMPLE_PREFIX
} from '../../path-vr-shared/i18n_common.mjs?v=1';

// ---------- captions (Korean stays on the first line) ----------
export const CAPTION_I18N = Object.freeze({
  t01_orient: {
    mn: 'Анхны ажлын өдөр тавтай морил. Ширээн дээрх экспортын бичиг баримт, Trade ERP дэлгэцээ хараад баруун талын утсыг нэг дарж үзэх үү?',
    en: 'Welcome to your first day. Look over the export documents and Trade ERP monitor, then press the office phone on your right.',
    vi: 'Chào mừng ngày làm việc đầu tiên. Hãy xem chứng từ xuất khẩu và màn hình Trade ERP, rồi bấm thử điện thoại bên phải nhé.',
    zh: '欢迎你第一天上班。先看看桌上的出口单据和 Trade ERP 屏幕，然后按一下右边的电话好吗？',
    uz: 'Birinchi ish kuningizga xush kelibsiz. Avval stol ustidagi eksport hujjatlari va Trade ERP ekranini koʻrib chiqing, soʻng oʻng tomondagi telefonni bir bosib koʻring.'
  },
  t02_handover: {
    mn: 'Сайн байна. Яг 3 цагийн Хо Ши Мин экспортын асуудлаар Ган Минжэ ажилтан ирж байна. Бичиг баримтад үсгийн алдаа байгаа эсэхийг заавал шалгаад батлаарай.',
    en: 'Good. Assistant Manager Kang Minjae is here for the 3 PM Ho Chi Minh shipment. Check carefully for any typos before approving.',
    vi: 'Tốt lắm. Anh Kang Minjae đang tới với lô hàng xuất đi Hồ Chí Minh lúc 3 giờ. Hãy kiểm tra kỹ lỗi chính tả trước khi duyệt nhé.',
    zh: '很好。正好 Kang Minjae 为三点发往胡志明的出口货过来了。请务必确认单据上没有错字后再批准。',
    uz: 'Yaxshi. Aynan soat uchdagi Xoshimin eksporti boʻyicha Kang Minjae kelyapti. Hujjatlarda xato yoʻqligini albatta tekshirib, keyin tasdiqlang.'
  },
  t03_minjae_in: {
    mn: 'Ахлах аа, хэцүүдлээ! Өнөөдөр 3 цагт Хо Ши Мин рүү гаргах хугацаа дуусах гээд байна, бичиг баримт шалгаад зөвшөөрлийн тамга хурдан дарж өгөх үү?',
    en: 'Senior, we have an emergency! The 3 PM Ho Chi Minh export cutoff is approaching. Could you check the paperwork and stamp approval quickly?',
    vi: 'Tiền bối ơi, gấp quá! Sắp đến hạn chót xuất hàng Hồ Chí Minh 3 giờ chiều nay, kiểm tra chứng từ rồi đóng dấu duyệt gấp giúp em nhé?',
    zh: '前辈，出大事了！今天下午三点是胡志明出口的截止时间，能帮我快点核对单据、盖上批准章吗？',
    uz: 'Ustoz, katta muammo! Bugun soat 15:00 da Xoshimin eksporti muddati tugaydi. Hujjatlarni tekshirib, tasdiq muhrini tezroq bosib bera olasizmi?'
  },
  c1_impatient: {
    mn: 'Уучлаарай, 3 цагийн хаалт хүртэл хугацаа бага үлдлээ! Бичиг баримтаа жаахан хурдан шалгаж өгөх боломжтой юу?',
    en: 'Sorry, there is very little time left until the 3 PM cutoff! Could you check the documents a little faster?',
    vi: 'Xin lỗi, sắp hết giờ chốt 3 giờ rồi! Anh chị xem chứng từ nhanh hơn một chút được không?',
    zh: '不好意思，离三点截止没剩多少时间了！核对单据能稍微快一点吗？',
    uz: 'Kechirasiz, soat uchdagi muddatga oz vaqt qoldi! Hujjatlarni biroz tezroq tekshirib bera olasizmi?'
  },
  t03w_minjae_warn: {
    mn: 'Хүлээгээрэй! Тэр захиалгын компанийн нэрийн үсэг буруу бичигдсэн биш үү? Ингэж явуулбал гааль дээр саатна. Дахиад шалгаарай!',
    en: 'Wait a moment! Isn\'t the company name misspelled on that entry? Customs will hold the cargo if we send it like that. Please check again!',
    vi: 'Khoan đã! Mã đó bị sai chính tả tên công ty phải không? Gửi thế sẽ bị giữ ở hải quan đấy. Kiểm tra lại giúp em!',
    zh: '等一下！那一单的公司名称是不是拼错了？就这样发出去会被海关扣下的。请再核对一下！',
    uz: 'Shoshmang! U buyurtmada kompaniya nomi xato yozilmaganmi? Shundayligicha yuborsak, bojxonada ushlanib qoladi. Qayta tekshirib koʻring!'
  },
  t04_minjae_happy: {
    mn: 'Хөөх, үсгийн алдаа хүртэл яг олж зассанд аврагдлаа! Ачаар нь Вьетнамын экспортыг цагтаа аюулгүй явуулах боллоо. Маш их баярлалаа!',
    en: 'Wow, catching that typo saved us! Thanks to you the Vietnam shipment goes out safely before cutoff. Thank you so much!',
    vi: 'May quá, bắt đúng cả lỗi chính tả luôn! Nhờ vậy lô hàng Việt Nam kịp xuất an toàn trước giờ chốt. Cảm ơn rất nhiều!',
    zh: '哇，连错字都准确地挑出来了，真是救了我！多亏了你，越南的货能在截止前顺利发出。太感谢了！',
    uz: 'Voy, hatto imlo xatosini ham aniq topib, meni qutqardingiz! Sizning tufayli Vyetnam eksportini muddatidan oldin bemalol joʻnatamiz. Katta rahmat!'
  },
  c2_in: {
    mn: 'Хөөе, өмнөх Вьетнамын нийлүүлэлтээс 200 ширхэг дутуу ирсэн шүү дээ! Энэ захиалга бас хойшилбол нийлүүлэгчээ шууд солино!',
    en: 'Excuse me, our last Vietnam delivery arrived short by 200 units! If this order is delayed too, we are switching suppliers immediately!',
    vi: 'Này, đợt giao hàng Việt Nam trước bị thiếu hẳn 200 chiếc đấy! Đơn này mà chậm nữa là chúng tôi đổi nhà cung cấp ngay!',
    zh: '喂，上次发往越南的货整整少了两百个！这次订单要是再拖延，我们马上换供应商！',
    uz: 'Qarang, oʻtgan safar Vyetnamga yetkazilgan mahsulotdan ikki yuz dona kam keldi-ku! Bu buyurtma ham kechiksa, darhol yetkazib beruvchini almashtiramiz!'
  },
  c2_impatient: {
    mn: 'Та миний хэлснийг сонсож байна уу? Төв оффисын хуваарь давчуу байгаа тул шийдлээ эхлээд хурдан хэлнэ үү.',
    en: 'Are you even listening to me? Headquarters is on a tight schedule, so tell me your solution right now.',
    vi: 'Bạn có đang nghe tôi nói không? Lịch trụ sở chính rất gấp, hãy nói ngay phương án giải quyết đi.',
    zh: '您现在有在听我说话吗？总部的日程很紧，请先快点告诉我解决方案。',
    uz: 'Gapimni eshityapsizmi oʻzi? Bosh ofis jadvali shoshilinch, avval yechimni tezroq ayting.'
  },
  c2_happy: {
    mn: 'Шууд уучлалт гуйгаад агаарын шуурхай тээврээр хариуцлага хүлээж байгаад итгэл төрлөө. Энэ нөхцөлөөр дараагийн улирлын гэрээгээ үргэлжлүүлье!',
    en: 'Apologizing right away and covering express air freight earns my trust. On these terms, let\'s keep working together next quarter!',
    vi: 'Xin lỗi ngay và chịu trách nhiệm gửi chuyển phát nhanh hàng không khiến tôi rất tin tưởng. Với điều kiện này, quý sau chúng ta tiếp tục hợp tác!',
    zh: '您马上道歉，还用航空快递负责到底，让我很信任。按这个条件，下个季度的合同我们也继续合作吧！',
    uz: 'Darhol uzr soʻrab, tezkor havo yetkazmasi bilan masʼuliyatni oʻz zimmangizga olganingiz ishonch uygʻotdi. Shu shartlar bilan keyingi chorak shartnomasini ham davom ettiramiz!'
  },
  c2_cold: {
    mn: 'За ойлголоо. Гэхдээ дараагийн нийлүүлэлт дээр дахиад асуудал гарвал үнэхээр үргэлжлүүлэх боломжгүй.',
    en: 'Understood for now. However, if another issue occurs on the next delivery, we really cannot continue.',
    vi: 'Tạm thời tôi hiểu rồi. Nhưng lần giao tới mà còn trục trặc nữa thì thật sự rất khó hợp tác tiếp.',
    zh: '这次先这样吧。但如果下次交货再出问题，那就真的很难继续合作了。',
    uz: 'Hozircha tushundim. Lekin keyingi yetkazishda yana muammo chiqsa, unda haqiqatan ham davom ettirish qiyin boʻladi.'
  },
  c3_in: {
    mn: 'Сайн байна уу, Юна байна. Энэ тогтмол захиалгын үнийг тааруулж, гарал үүслийн гэрчилгээ болон англи савлагааны өөрчлөлтийг өнөөдөр заавал баталгаажуулаарай.',
    en: 'Hello, I am Yuna. For this regular order, please match our regular price and confirm both the certificate of origin and English packaging today.',
    vi: 'Xin chào, tôi là Yuna. Đơn định kỳ này hãy khớp giá quen, đồng thời chốt ngay giấy chứng nhận xuất xứ và đổi bao bì tiếng Anh hôm nay nhé.',
    zh: '您好，我是 Yuna。这次的定期订单请按原来的单价，原产地证书和英文包装变更也请今天一定确定下来。',
    uz: 'Assalomu alaykum, men Yunaman. Bu doimiy buyurtmada narxni avvalgidek moslang, kelib chiqish sertifikati va inglizcha qadoqqa oʻzgartirishni ham bugun albatta tasdiqlang.'
  },
  c3_happy: {
    mn: 'Энэ баг үнэхээр нямбай юм аа. Гарал үүслийн гэрчилгээ, англи савлагааг хүртэл бэлдэж өгсөнд баярлалаа. Өнөөдөр шууд захиалгаа өгье!',
    en: 'Your team is always so thorough. Thank you for covering the certificate of origin and English packaging too. I will place the order today!',
    vi: 'Nhóm bạn đúng là rất chu đáo. Cảm ơn đã lo cả giấy chứng nhận xuất xứ và bao bì tiếng Anh. Hôm nay tôi đặt đơn ngay!',
    zh: '你们团队果然很细心。连原产地证书和英文包装都安排好了，谢谢。我今天就下单！',
    uz: 'Bu jamoa haqiqatan ham juda puxta. Kelib chiqish sertifikati va inglizcha qadoqni ham hisobga olganingiz uchun rahmat. Bugunoq buyurtma beraman!'
  },
  t05_debrief: {
    mn: 'Анхны бодит ажлаа үнэхээр сайн хийлээ! Сандрам хугацаа ба худалдан авагчийн хэлэлцээг тайван шийдэх нь жинхэнэ гадаад худалдааны эхлэл юм.',
    en: 'You did a wonderful job on your first shift! Handling tight cutoffs and tough buyer negotiations calmly is where real export sales begins.',
    vi: 'Bạn đã làm rất tốt ca thực chiến đầu tiên! Bình tĩnh xử lý giờ chốt gấp và đàm phán với khách hàng chính là khởi đầu của kinh doanh xuất khẩu.',
    zh: '第一次实战工作做得真棒！面对紧张的截止时间和买家谈判也能沉着应对，这才是真正海外销售的开始。',
    uz: 'Birinchi amaliy smenangizni juda yaxshi oʻtkazdingiz! Tigʻiz muddat va xaridor bilan muzokarani xotirjam hal qilish haqiqiy eksport savdosining boshlanishidir.'
  }
});

// ---------- screen words, keyed by the Korean text ----------
const TEXT = {
  mn: {
    '서울 강남 수출 회사, 세 건의 실전 무역 업무': 'Сөүлийн Гангнам дахь экспортын компани, гурван бодит худалдааны ажил',
    '선적 마감 러시': 'Ачилтын хаалтын яаруу цаг',
    '출근하기': 'Ажилдаа гарах',
    '사내 전화기 누르기': 'Ажлын утсыг дарах',
    '선적 서류 확인하기': 'Ачилтын бичиг баримт шалгах',
    '무역 ERP 열기': 'Trade ERP нээх',
    '승인 도장 찍기': 'Зөвшөөрлийн тамга дарах',
    '요청서 확인하기': 'Хүсэлтийн хуудас шалгах',
    '선적 서류를 먼저 확인해 주세요': 'Эхлээд ачилтын бичиг баримтыг шалгаарай',
    '단골 바이어 요청서를 먼저 확인해 주세요': 'Эхлээд байнгын худалдан авагчийн хүсэлтийг шалгаарай',
    '무역 ERP 선적 현황': 'Trade ERP ачилтын төлөв',
    '무역 ERP 긴급 보충 방안': 'Trade ERP яаралтай нөхөн нийлүүлэлт',
    '무역 ERP 정기 견적': 'Trade ERP тогтмол үнийн санал',
    '필수 조건': 'Заавал биелүүлэх нөхцөл',
    '선적 서류 원본': 'Ачилтын эх бичиг баримт',
    '단골 바이어 요청서': 'Байнгын худалдан авагчийн хүсэлт',
    '서류 확인': 'Бичиг баримт батлах',
    '요청서 확인': 'Хүсэлт батлах',
    '지난주 출항이 끝난 선적 건이에요': 'Өнгөрсөн долоо хоногт аль хэдийн явсан ачилт',
    '수하인 철자가 MINH RETAL로 잘못 적혀 있어요': 'Хүлээн авагчийн нэр MINH RETAL гэж буруу бичигдсэн',
    '인보이스와 포장 명세서 수량이 달라 승인할 수 없어요': 'Нэхэмжлэх ба савлагааны жагсаалтын тоо зөрүүтэй тул батлах боломжгүй',
    '이백 개가 빠져서 항의가 들어온 기존 주문이에요': '200 ширхэг дутуу ирж гомдол гарсан анхны захиалга',
    '단골 바이어 정기 단가 할인이 빠진 견적이에요': 'Байнгын худалдан авагчийн хөнгөлөлт ороогүй үнийн санал',
    '다른 바이어에게 배정된 물량이에요': 'Өөр худалдан авагчид хуваарилагдсан бараа',
    '원산지 증명서와 영문 포장 변경 두 가지 모두 챙겨 주세요': 'Гарал үүслийн гэрчилгээ, англи савлагаа хоёуланг нь оруулаарай',
    '선적 완료': 'Ачигдсан',
    '수하인 오타': 'Хүлээн авагчийн алдаа',
    '수량 불일치': 'Тоо зөрүүтэй',
    '서류 일치': 'Бичиг баримт таарсан',
    '누락 원주문': 'Дутуу анхны захиалга',
    '해상 일반 보충': 'Далайн энгийн нөхөлт',
    '항공 특송 긴급 보충': 'Агаарын шуурхай нөхөлт',
    '신규 단가 견적': 'Шинэ үнийн санал',
    '정기 단가 확정': 'Тогтмол үнэ баталсан',
    '타 바이어 물량': 'Өөр худалдан авагчийн бараа',
    '지난주 출항': 'Өнгөрсөн долоо хоногт явсан',
    'MINH RETAL 표기': 'MINH RETAL гэж бичсэн',
    'MINH RETAIL, 1,000개, FOB 부산': 'MINH RETAIL, 1,000 ширхэг, FOB Пусан',
    '이백 개 미납 건': '200 ширхэг нийлүүлээгүй',
    '7일 소요, 추가 비용 없음': '7 хоног, нэмэлт зардалгүй',
    '48시간 도착, 당사 부담': '48 цагт хүрнэ, манай зардлаар',
    '정기 할인 미적용': 'Тогтмол хөнгөлөлтгүй',
    '3,000개, FOB 부산': '3,000 ширхэг, FOB Пусан',
    '예약 배정 완료': 'Захиалгаар хуваарилсан',
    '원산지 증명서 포함': 'Гарал үүслийн гэрчилгээтэй',
    '영문 포장 변경': 'Англи савлагаа',
    'EX-1204 승인 완료를 직접 말씀해 주세요': 'EX-1204 баталгаажсаныг өөрөө хэлээрэй',
    '먼저 납품 누락으로 불편을 드려 죄송하다고 진심을 담아 사과해 주세요': 'Эхлээд дутуу нийлүүлэлтийн төлөө чин сэтгэлээсээ уучлал гуйгаарай',
    '선택한 긴급 보충 방안을 직접 말씀해 주세요': 'Сонгосон яаралтай нөхөлтөө өөрөө тайлбарлаарай',
    'EX-1402 정기 단가와 두 가지 조건 확정을 직접 말씀해 주세요': 'EX-1402 тогтмол үнэ, хоёр нөхцөлийг баталснаа өөрөө хэлээрэй',
    '마이크 없이 서류 건네기': 'Микрофонгүй бичиг баримт өгөх',
    '마이크 없이 확인서 건네기': 'Микрофонгүй баталгаа өгөх',
    '마이크 없이 견적서 건네기': 'Микрофонгүй үнийн санал өгөх',
    '첫 해외영업 실전 근무를 마쳤습니다': 'Анхны гадаад худалдааны бодит ээлжээ дуусгалаа',
    '획득 배지': 'Авсан тэмдэг',
    '오타 차단': 'Алдааг илрүүлсэн',
    '위기 수습': 'Хямралыг зохицуулсан',
    '클레임 해결': 'Гомдлыг шийдсэн',
    '단골 조건 완벽': 'Байнгын худалдан авагчийн нөхцөл бүрэн',
    '직접 브리핑': 'Өөрөө танилцуулсан',
    '마감 러시 완주': 'Яаруу цагийг дуусгасан',
    '세심한 요청에서 본 발주로': 'Нарийн хүсэлтээс бодит захиалга руу',
    '직접 음성 브리핑': 'Дуу хоолойгоор хариулсан',
    '서류 직접 전달': 'Шууд гардуулсан',
    '마감 러시로 도전': 'Яаруу цагаар турших',
    '호텔 프런트 실사 VR 체험하기': 'Зочид буудлын бодит VR турших',
    '박소연 팀장': 'Багийн ахлагч Пак Соён',
    '강민재 대리': 'Ган Минжэ ажилтан',
    '이안 바이어': 'Худалдан авагч Иан',
    '유나 바이어': 'Худалдан авагч Юна'
  },
  en: {
    '서울 강남 수출 회사, 세 건의 실전 무역 업무': 'An export company in Gangnam, Seoul, with three live trade tasks',
    '선적 마감 러시': 'Shipping cutoff rush',
    '출근하기': 'Start work',
    '사내 전화기 누르기': 'Press the office phone',
    '선적 서류 확인하기': 'Check the shipping documents',
    '무역 ERP 열기': 'Open Trade ERP',
    '승인 도장 찍기': 'Stamp the approval',
    '요청서 확인하기': 'Check the request form',
    '선적 서류를 먼저 확인해 주세요': 'Please check the shipping documents first',
    '단골 바이어 요청서를 먼저 확인해 주세요': 'Please check the regular buyer request first',
    '무역 ERP 선적 현황': 'Trade ERP shipment status',
    '무역 ERP 긴급 보충 방안': 'Trade ERP urgent resupply options',
    '무역 ERP 정기 견적': 'Trade ERP regular quote',
    '필수 조건': 'Required terms',
    '선적 서류 원본': 'Original shipping documents',
    '단골 바이어 요청서': 'Regular buyer request',
    '서류 확인': 'Confirm documents',
    '요청서 확인': 'Confirm request',
    '지난주 출항이 끝난 선적 건이에요': 'This shipment already sailed last week',
    '수하인 철자가 MINH RETAL로 잘못 적혀 있어요': 'The consignee is misspelled as MINH RETAL',
    '인보이스와 포장 명세서 수량이 달라 승인할 수 없어요': 'Invoice and packing list quantities differ, so it cannot be approved',
    '이백 개가 빠져서 항의가 들어온 기존 주문이에요': 'This is the original order that arrived 200 units short',
    '단골 바이어 정기 단가 할인이 빠진 견적이에요': 'This quote is missing the regular buyer discount',
    '다른 바이어에게 배정된 물량이에요': 'This stock is assigned to another buyer',
    '원산지 증명서와 영문 포장 변경 두 가지 모두 챙겨 주세요': 'Please include both the certificate of origin and English packaging',
    '선적 완료': 'Shipped',
    '수하인 오타': 'Consignee typo',
    '수량 불일치': 'Quantity mismatch',
    '서류 일치': 'Documents match',
    '누락 원주문': 'Original short order',
    '해상 일반 보충': 'Standard sea resupply',
    '항공 특송 긴급 보충': 'Express air resupply',
    '신규 단가 견적': 'New price quote',
    '정기 단가 확정': 'Regular price confirmed',
    '타 바이어 물량': 'Another buyer stock',
    '지난주 출항': 'Sailed last week',
    'MINH RETAL 표기': 'Written as MINH RETAL',
    'MINH RETAIL, 1,000개, FOB 부산': 'MINH RETAIL, 1,000 units, FOB Busan',
    '이백 개 미납 건': '200 units undelivered',
    '7일 소요, 추가 비용 없음': '7 days, no extra cost',
    '48시간 도착, 당사 부담': 'Arrives in 48 hours at our cost',
    '정기 할인 미적용': 'Regular discount missing',
    '3,000개, FOB 부산': '3,000 units, FOB Busan',
    '예약 배정 완료': 'Already reserved',
    '원산지 증명서 포함': 'Certificate of origin included',
    '영문 포장 변경': 'English packaging',
    'EX-1204 승인 완료를 직접 말씀해 주세요': 'Tell Minjae yourself that EX-1204 is approved',
    '먼저 납품 누락으로 불편을 드려 죄송하다고 진심을 담아 사과해 주세요': 'First, sincerely apologize for the missing delivery',
    '선택한 긴급 보충 방안을 직접 말씀해 주세요': 'Explain the resupply option you chose',
    'EX-1402 정기 단가와 두 가지 조건 확정을 직접 말씀해 주세요': 'Confirm EX-1402 at the regular price with both terms yourself',
    '마이크 없이 서류 건네기': 'Hand over the documents without the mic',
    '마이크 없이 확인서 건네기': 'Hand over the confirmation without the mic',
    '마이크 없이 견적서 건네기': 'Hand over the quote without the mic',
    '첫 해외영업 실전 근무를 마쳤습니다': 'You finished your first export sales shift',
    '획득 배지': 'Badges earned',
    '오타 차단': 'Typo caught',
    '위기 수습': 'Crisis handled',
    '클레임 해결': 'Claim resolved',
    '단골 조건 완벽': 'Regular buyer terms covered',
    '직접 브리핑': 'Briefed in Korean',
    '마감 러시 완주': 'Cutoff rush finished',
    '세심한 요청에서 본 발주로': 'From detailed requests to a firm order',
    '직접 음성 브리핑': 'Spoken in Korean',
    '서류 직접 전달': 'Handed over',
    '마감 러시로 도전': 'Try the cutoff rush',
    '호텔 프런트 실사 VR 체험하기': 'Try the Hotel Front Desk live VR',
    '박소연 팀장': 'Team Lead Park Soyeon',
    '강민재 대리': 'Kang Minjae',
    '이안 바이어': 'Buyer Ian',
    '유나 바이어': 'Buyer Yuna'
  },
  vi: {
    '서울 강남 수출 회사, 세 건의 실전 무역 업무': 'Công ty xuất khẩu ở Gangnam, Seoul với ba nhiệm vụ thương mại thực tế',
    '선적 마감 러시': 'Cao điểm chốt lô hàng',
    '출근하기': 'Bắt đầu làm việc',
    '사내 전화기 누르기': 'Bấm điện thoại văn phòng',
    '선적 서류 확인하기': 'Kiểm tra chứng từ giao hàng',
    '무역 ERP 열기': 'Mở Trade ERP',
    '승인 도장 찍기': 'Đóng dấu duyệt',
    '요청서 확인하기': 'Kiểm tra phiếu yêu cầu',
    '선적 서류를 먼저 확인해 주세요': 'Hãy kiểm tra chứng từ giao hàng trước',
    '단골 바이어 요청서를 먼저 확인해 주세요': 'Hãy kiểm tra phiếu yêu cầu của khách quen trước',
    '무역 ERP 선적 현황': 'Trade ERP tình trạng giao hàng',
    '무역 ERP 긴급 보충 방안': 'Trade ERP phương án bổ sung gấp',
    '무역 ERP 정기 견적': 'Trade ERP báo giá định kỳ',
    '필수 조건': 'Điều kiện bắt buộc',
    '선적 서류 원본': 'Bản gốc chứng từ giao hàng',
    '단골 바이어 요청서': 'Phiếu yêu cầu khách quen',
    '서류 확인': 'Xác nhận chứng từ',
    '요청서 확인': 'Xác nhận yêu cầu',
    '지난주 출항이 끝난 선적 건이에요': 'Lô hàng này đã xuất bến tuần trước',
    '수하인 철자가 MINH RETAL로 잘못 적혀 있어요': 'Tên người nhận bị viết sai thành MINH RETAL',
    '인보이스와 포장 명세서 수량이 달라 승인할 수 없어요': 'Số lượng trên hóa đơn và phiếu đóng gói khác nhau nên không thể duyệt',
    '이백 개가 빠져서 항의가 들어온 기존 주문이에요': 'Đây là đơn gốc bị thiếu 200 chiếc và đã bị khiếu nại',
    '단골 바이어 정기 단가 할인이 빠진 견적이에요': 'Báo giá này thiếu chiết khấu định kỳ cho khách quen',
    '다른 바이어에게 배정된 물량이에요': 'Lô hàng này đã giao cho khách khác',
    '원산지 증명서와 영문 포장 변경 두 가지 모두 챙겨 주세요': 'Hãy kèm cả giấy chứng nhận xuất xứ và đổi bao bì tiếng Anh',
    '선적 완료': 'Đã giao',
    '수하인 오타': 'Sai tên người nhận',
    '수량 불일치': 'Lệch số lượng',
    '서류 일치': 'Chứng từ khớp',
    '누락 원주문': 'Đơn gốc bị thiếu',
    '해상 일반 보충': 'Bổ sung đường biển',
    '항공 특송 긴급 보충': 'Bổ sung gấp hàng không',
    '신규 단가 견적': 'Báo giá mới',
    '정기 단가 확정': 'Chốt giá định kỳ',
    '타 바이어 물량': 'Hàng của khách khác',
    '지난주 출항': 'Xuất bến tuần trước',
    'MINH RETAL 표기': 'Ghi là MINH RETAL',
    'MINH RETAIL, 1,000개, FOB 부산': 'MINH RETAIL, 1.000 chiếc, FOB Busan',
    '이백 개 미납 건': 'Thiếu 200 chiếc',
    '7일 소요, 추가 비용 없음': '7 ngày, không phụ phí',
    '48시간 도착, 당사 부담': 'Đến trong 48 giờ, công ty chịu phí',
    '정기 할인 미적용': 'Chưa áp dụng chiết khấu',
    '3,000개, FOB 부산': '3.000 chiếc, FOB Busan',
    '예약 배정 완료': 'Đã giữ chỗ',
    '원산지 증명서 포함': 'Kèm giấy chứng nhận xuất xứ',
    '영문 포장 변경': 'Đổi bao bì tiếng Anh',
    'EX-1204 승인 완료를 직접 말씀해 주세요': 'Hãy tự nói rằng EX-1204 đã được duyệt',
    '먼저 납품 누락으로 불편을 드려 죄송하다고 진심을 담아 사과해 주세요': 'Trước hết hãy chân thành xin lỗi vì giao hàng thiếu',
    '선택한 긴급 보충 방안을 직접 말씀해 주세요': 'Hãy tự trình bày phương án bổ sung đã chọn',
    'EX-1402 정기 단가와 두 가지 조건 확정을 직접 말씀해 주세요': 'Hãy tự xác nhận EX-1402 với giá định kỳ và hai điều kiện',
    '마이크 없이 서류 건네기': 'Trao chứng từ không dùng micro',
    '마이크 없이 확인서 건네기': 'Trao xác nhận không dùng micro',
    '마이크 없이 견적서 건네기': 'Trao báo giá không dùng micro',
    '첫 해외영업 실전 근무를 마쳤습니다': 'Bạn đã hoàn thành ca kinh doanh xuất khẩu đầu tiên',
    '획득 배지': 'Huy hiệu đạt được',
    '오타 차단': 'Chặn lỗi chính tả',
    '위기 수습': 'Xử lý khủng hoảng',
    '클레임 해결': 'Giải quyết khiếu nại',
    '단골 조건 완벽': 'Đủ điều kiện khách quen',
    '직접 브리핑': 'Tự báo cáo',
    '마감 러시 완주': 'Hoàn thành cao điểm chốt hàng',
    '세심한 요청에서 본 발주로': 'Từ yêu cầu tỉ mỉ sang đặt hàng chính thức',
    '직접 음성 브리핑': 'Trả lời bằng giọng nói',
    '서류 직접 전달': 'Trao trực tiếp',
    '마감 러시로 도전': 'Thử cao điểm chốt hàng',
    '호텔 프런트 실사 VR 체험하기': 'Trải nghiệm VR Lễ tân khách sạn',
    '박소연 팀장': 'Trưởng nhóm Park Soyeon',
    '강민재 대리': 'Anh Kang Minjae',
    '이안 바이어': 'Khách hàng Ian',
    '유나 바이어': 'Khách hàng Yuna'
  },
  zh: {
    '서울 강남 수출 회사, 세 건의 실전 무역 업무': '首尔江南的出口公司，三项实战贸易业务',
    '선적 마감 러시': '装运截止高峰',
    '출근하기': '开始上班',
    '사내 전화기 누르기': '按下办公室电话',
    '선적 서류 확인하기': '核对装运单据',
    '무역 ERP 열기': '打开 Trade ERP',
    '승인 도장 찍기': '盖批准章',
    '요청서 확인하기': '查看需求单',
    '선적 서류를 먼저 확인해 주세요': '请先核对装运单据',
    '단골 바이어 요청서를 먼저 확인해 주세요': '请先查看老客户买家的需求单',
    '무역 ERP 선적 현황': 'Trade ERP 装运状态',
    '무역 ERP 긴급 보충 방안': 'Trade ERP 紧急补货方案',
    '무역 ERP 정기 견적': 'Trade ERP 定期报价',
    '필수 조건': '必要条件',
    '선적 서류 원본': '装运单据原件',
    '단골 바이어 요청서': '老客户买家需求单',
    '서류 확인': '确认单据',
    '요청서 확인': '确认需求单',
    '지난주 출항이 끝난 선적 건이에요': '这批货上周已经出港了',
    '수하인 철자가 MINH RETAL로 잘못 적혀 있어요': '收货人拼写错写成了 MINH RETAL',
    '인보이스와 포장 명세서 수량이 달라 승인할 수 없어요': '发票和装箱单的数量不一致，无法批准',
    '이백 개가 빠져서 항의가 들어온 기존 주문이에요': '这是少发两百个而被投诉的原订单',
    '단골 바이어 정기 단가 할인이 빠진 견적이에요': '这份报价漏掉了老客户的定期单价折扣',
    '다른 바이어에게 배정된 물량이에요': '这批货已分配给其他买家',
    '원산지 증명서와 영문 포장 변경 두 가지 모두 챙겨 주세요': '请把原产地证书和英文包装变更两项都安排好',
    '선적 완료': '已装运',
    '수하인 오타': '收货人错字',
    '수량 불일치': '数量不符',
    '서류 일치': '单据一致',
    '누락 원주문': '短缺的原订单',
    '해상 일반 보충': '海运普通补货',
    '항공 특송 긴급 보충': '航空快递紧急补货',
    '신규 단가 견적': '新单价报价',
    '정기 단가 확정': '定期单价已确定',
    '타 바이어 물량': '其他买家的货',
    '지난주 출항': '上周已出港',
    'MINH RETAL 표기': '写成了 MINH RETAL',
    'MINH RETAIL, 1,000개, FOB 부산': 'MINH RETAIL，1,000个，FOB 釜山',
    '이백 개 미납 건': '两百个未交货',
    '7일 소요, 추가 비용 없음': '需7天，无额外费用',
    '48시간 도착, 당사 부담': '48小时送达，由我方承担费用',
    '정기 할인 미적용': '未享受定期折扣',
    '3,000개, FOB 부산': '3,000个，FOB 釜山',
    '예약 배정 완료': '已预留分配',
    '원산지 증명서 포함': '含原产地证书',
    '영문 포장 변경': '改为英文包装',
    'EX-1204 승인 완료를 직접 말씀해 주세요': '请亲口告诉他 EX-1204 已批准',
    '먼저 납품 누락으로 불편을 드려 죄송하다고 진심을 담아 사과해 주세요': '请先为交货短缺带来的不便真诚道歉',
    '선택한 긴급 보충 방안을 직접 말씀해 주세요': '请亲口说明你选择的紧急补货方案',
    'EX-1402 정기 단가와 두 가지 조건 확정을 직접 말씀해 주세요': '请亲口确认 EX-1402 的定期单价和两项条件',
    '마이크 없이 서류 건네기': '不用麦克风直接递交单据',
    '마이크 없이 확인서 건네기': '不用麦克风直接递交确认书',
    '마이크 없이 견적서 건네기': '不用麦克风直接递交报价单',
    '첫 해외영업 실전 근무를 마쳤습니다': '你完成了第一次海外销售实战工作',
    '획득 배지': '获得的徽章',
    '오타 차단': '拦下错字',
    '위기 수습': '化解危机',
    '클레임 해결': '解决投诉',
    '단골 조건 완벽': '老客户条件全部落实',
    '직접 브리핑': '亲口汇报',
    '마감 러시 완주': '完成截止高峰',
    '세심한 요청에서 본 발주로': '从细致要求到正式下单',
    '직접 음성 브리핑': '语音直接应答',
    '서류 직접 전달': '直接递交',
    '마감 러시로 도전': '挑战截止高峰',
    '호텔 프런트 실사 VR 체험하기': '也来体验酒店前台实景 VR',
    '박소연 팀장': '组长 Park Soyeon',
    '강민재 대리': 'Kang Minjae',
    '이안 바이어': '买家 Ian',
    '유나 바이어': '买家 Yuna'
  },
  uz: {
    '서울 강남 수출 회사, 세 건의 실전 무역 업무': 'Seul Gangnamdagi eksport kompaniyasi, uchta amaliy savdo vazifasi',
    '선적 마감 러시': 'Yuklash muddati tigʻizligi',
    '출근하기': 'Ishni boshlash',
    '사내 전화기 누르기': 'Ofis telefonini bosish',
    '선적 서류 확인하기': 'Yuk hujjatlarini tekshirish',
    '무역 ERP 열기': 'Trade ERP ni ochish',
    '승인 도장 찍기': 'Tasdiq muhrini bosish',
    '요청서 확인하기': 'Soʻrov varaqasini tekshirish',
    '선적 서류를 먼저 확인해 주세요': 'Avval yuk hujjatlarini tekshiring',
    '단골 바이어 요청서를 먼저 확인해 주세요': 'Avval doimiy xaridorning soʻrov varaqasini tekshiring',
    '무역 ERP 선적 현황': 'Trade ERP yuk holati',
    '무역 ERP 긴급 보충 방안': 'Trade ERP shoshilinch toʻldirish variantlari',
    '무역 ERP 정기 견적': 'Trade ERP doimiy narx taklifi',
    '필수 조건': 'Majburiy shartlar',
    '선적 서류 원본': 'Yuk hujjatlarining asl nusxasi',
    '단골 바이어 요청서': 'Doimiy xaridor soʻrov varaqasi',
    '서류 확인': 'Hujjatlarni tasdiqlash',
    '요청서 확인': 'Soʻrovni tasdiqlash',
    '지난주 출항이 끝난 선적 건이에요': 'Bu yuk oʻtgan hafta joʻnab ketgan',
    '수하인 철자가 MINH RETAL로 잘못 적혀 있어요': 'Qabul qiluvchi nomi MINH RETAL deb xato yozilgan',
    '인보이스와 포장 명세서 수량이 달라 승인할 수 없어요': 'Hisob-faktura va qadoq roʻyxatidagi miqdor mos emas, shuning uchun tasdiqlab boʻlmaydi',
    '이백 개가 빠져서 항의가 들어온 기존 주문이에요': 'Bu ikki yuz dona kam kelib, eʼtiroz bildirilgan asl buyurtma',
    '단골 바이어 정기 단가 할인이 빠진 견적이에요': 'Bu narx taklifida doimiy xaridor chegirmasi yoʻq',
    '다른 바이어에게 배정된 물량이에요': 'Bu mahsulot boshqa xaridorga ajratilgan',
    '원산지 증명서와 영문 포장 변경 두 가지 모두 챙겨 주세요': 'Kelib chiqish sertifikati va inglizcha qadoq, ikkalasini ham kiriting',
    '선적 완료': 'Joʻnatilgan',
    '수하인 오타': 'Qabul qiluvchi nomida xato',
    '수량 불일치': 'Miqdor mos emas',
    '서류 일치': 'Hujjatlar mos',
    '누락 원주문': 'Kam kelgan asl buyurtma',
    '해상 일반 보충': 'Dengiz orqali oddiy toʻldirish',
    '항공 특송 긴급 보충': 'Tezkor havo yoʻli bilan shoshilinch toʻldirish',
    '신규 단가 견적': 'Yangi narx taklifi',
    '정기 단가 확정': 'Doimiy narx tasdiqlandi',
    '타 바이어 물량': 'Boshqa xaridor mahsuloti',
    '지난주 출항': 'Oʻtgan hafta joʻnagan',
    'MINH RETAL 표기': 'MINH RETAL deb yozilgan',
    'MINH RETAIL, 1,000개, FOB 부산': 'MINH RETAIL, 1 000 dona, FOB Pusan',
    '이백 개 미납 건': 'Ikki yuz dona yetkazilmagan',
    '7일 소요, 추가 비용 없음': '7 kun, qoʻshimcha xarajatsiz',
    '48시간 도착, 당사 부담': '48 soatda yetadi, xarajat bizdan',
    '정기 할인 미적용': 'Doimiy chegirma qoʻllanmagan',
    '3,000개, FOB 부산': '3 000 dona, FOB Pusan',
    '예약 배정 완료': 'Allaqachon band qilingan',
    '원산지 증명서 포함': 'Kelib chiqish sertifikati bilan',
    '영문 포장 변경': 'Inglizcha qadoq',
    'EX-1204 승인 완료를 직접 말씀해 주세요': 'EX-1204 tasdiqlanganini oʻzingiz ayting',
    '먼저 납품 누락으로 불편을 드려 죄송하다고 진심을 담아 사과해 주세요': 'Avval yetkazib berishdagi kamchilik uchun samimiy uzr soʻrang',
    '선택한 긴급 보충 방안을 직접 말씀해 주세요': 'Tanlagan shoshilinch toʻldirish variantingizni oʻzingiz tushuntiring',
    'EX-1402 정기 단가와 두 가지 조건 확정을 직접 말씀해 주세요': 'EX-1402 doimiy narxi va ikki shart tasdiqlanganini oʻzingiz ayting',
    '마이크 없이 서류 건네기': 'Mikrofonsiz hujjatlarni topshirish',
    '마이크 없이 확인서 건네기': 'Mikrofonsiz tasdiqnomani topshirish',
    '마이크 없이 견적서 건네기': 'Mikrofonsiz narx taklifini topshirish',
    '첫 해외영업 실전 근무를 마쳤습니다': 'Birinchi eksport savdosi amaliy smenangizni yakunladingiz',
    '획득 배지': 'Olingan nishonlar',
    '오타 차단': 'Xato aniqlandi',
    '위기 수습': 'Inqiroz hal qilindi',
    '클레임 해결': 'Eʼtiroz hal qilindi',
    '단골 조건 완벽': 'Doimiy xaridor shartlari toʻliq',
    '직접 브리핑': 'Shaxsan bayon qilindi',
    '마감 러시 완주': 'Tigʻiz muddat yakunlandi',
    '세심한 요청에서 본 발주로': 'Batafsil talablardan rasmiy buyurtmaga',
    '직접 음성 브리핑': 'Ovoz orqali javob berildi',
    '서류 직접 전달': 'Qoʻlda topshirildi',
    '마감 러시로 도전': 'Tigʻiz muddatda sinab koʻrish',
    '호텔 프런트 실사 VR 체험하기': 'Mehmonxona qabulxonasi VR tajribasini ham sinash',
    '박소연 팀장': 'Jamoa rahbari Park Soyeon',
    '강민재 대리': 'Kang Minjae',
    '이안 바이어': 'Xaridor Ian',
    '유나 바이어': 'Xaridor Yuna'
  }
};

const CLOSING = Object.freeze({ mn: 'дүгнэлт', en: 'wrap-up', vi: 'tổng kết', zh: '总结', uz: 'yakuni' });

// Inside a Chinese sentence a Latin name keeps a space on its Latin side only: 对买家 Ian 的.
const zhInline = (s) => String(s).replace(/^(?=[A-Za-z0-9])/, ' ').replace(/(?<=[A-Za-z0-9])$/, ' ');

// Korean lines with a number or a name inside: [pattern, (lang, match) => text].
const PATTERNS = [
  [/^승인한 (\S+) 건으로 다시 말씀해 주세요$/, (lang, m) => ({
    mn: `Баталсан ${m[1]} захиалгаа дахин хэлээрэй`,
    en: `Please say the approved order ${m[1]} again`,
    vi: `Hãy nói lại đơn ${m[1]} đã duyệt`,
    zh: `请再说一遍已批准的 ${m[1]}`,
    uz: `Tasdiqlangan ${m[1]} buyurtmasini qayta ayting`
  }[lang])],
  [/^근무 시간 (.+)$/, (lang, m) => ({
    mn: `Ээлжийн хугацаа ${durationText('mn', m[1])}`,
    en: `Shift time ${durationText('en', m[1])}`,
    vi: `Thời gian ca ${durationText('vi', m[1])}`,
    zh: `工作时长 ${durationText('zh', m[1])}`,
    uz: `Smena vaqti ${durationText('uz', m[1])}`
  }[lang])],
  [/^소요 시간 (.+)$/, (lang, m) => ({
    mn: `Хугацаа ${durationText('mn', m[1])}`,
    en: `Time ${durationText('en', m[1])}`,
    vi: `Thời gian ${durationText('vi', m[1])}`,
    zh: `用时 ${durationText('zh', m[1])}`,
    uz: `Vaqt ${durationText('uz', m[1])}`
  }[lang])],
  [/^승인 (EX-\d+)(?: (.+))?$/, (lang, m, tr) => {
    const head = { mn: `${m[1]} баталсан`, en: `Approved ${m[1]}`, vi: `Đã duyệt ${m[1]}`, zh: `已批准 ${m[1]}`, uz: `${m[1]} tasdiqlandi` }[lang];
    return m[2] ? `${head} ${tr(lang, m[2])}` : head;
  }],
  [/^(\d+) \/ (\d+) {2}(.+?)( 마무리)?$/, (lang, m, tr) => `${m[1]} / ${m[2]}  ${tr(lang, m[3])}${m[4] ? ` ${CLOSING[lang]}` : ''}`],
  [/^(.+) 응대를 마쳤어요$/, (lang, m, tr) => {
    const name = tr(lang, m[1]);
    return { mn: `${name}-д хариулж дууслаа`, en: `You finished with ${name}`, vi: `Bạn đã xử lý xong với ${name}`, zh: `已完成对${zhInline(name)}的接待`, uz: `${name} bilan ish yakunlandi` }[lang];
  }]
];

/** What the field phrase (the Korean tip under each case) means. */
export const TIP_I18N = Object.freeze({
  c1: {
    mn: 'EX-1204 дээрх хүлээн авагчийн нэр, тоо хэмжээ таарч байгааг шалгалаа. Зөвшөөрлийн тамга дарсан тул Хо Ши Мин рүү ачилтаа шууд явуулаарай.',
    en: 'I confirmed the consignee spelling and quantity on EX-1204 match. I stamped the approval, so please go ahead with the Ho Chi Minh shipment.',
    vi: 'Tôi đã kiểm tra tên người nhận và số lượng của EX-1204 đều khớp. Đã đóng dấu duyệt, em tiến hành xuất hàng đi Hồ Chí Minh ngay nhé.',
    zh: '我已核对 EX-1204 的收货人拼写和数量一致。批准章已经盖好，请马上安排发往胡志明的装运。',
    uz: 'EX-1204 dagi qabul qiluvchi nomi va miqdor mosligini tekshirdim. Tasdiq muhrini bosdim, Xoshiminga yuklashni darhol boshlang.'
  },
  c2: {
    mn: 'Эхлээд дутуу нийлүүлэлтээр төвөг удсанд үнэхээр уучлаарай. Манай зардлаар агаарын шуурхай тээвэр EX-1302-оор 48 цагийн дотор нөхөж өгнө.',
    en: 'First, I am truly sorry for the missing delivery. We will resupply within 48 hours by express air freight EX-1302 at our own cost.',
    vi: 'Trước hết thành thật xin lỗi vì giao hàng bị thiếu. Chúng tôi sẽ bổ sung trong 48 giờ bằng chuyển phát nhanh hàng không EX-1302, công ty chịu phí.',
    zh: '首先，交货短缺给您带来不便，真的非常抱歉。我们将通过航空快递 EX-1302 在48小时内为您补货，费用由我方承担。',
    uz: 'Avvalo, yetkazib berishdagi kamchilik uchun chin dildan uzr soʻraymiz. Xarajatni oʻzimiz koʻtarib, EX-1302 tezkor havo yetkazmasi orqali 48 soat ichida toʻldirib beramiz.'
  },
  c3: {
    mn: 'Үргэлж хамтран ажилладагт баярлалаа. Тогтмол үнийн EX-1402 нөхцөл дээр гарал үүслийн гэрчилгээ, англи савлагааны өөрчлөлтийг өнөөдөр бүгдийг баталлаа.',
    en: 'Thank you for always working with us. On regular price order EX-1402, we have confirmed both the certificate of origin and the English packaging change today.',
    vi: 'Cảm ơn chị đã luôn đồng hành. Với đơn giá định kỳ EX-1402, hôm nay chúng tôi đã chốt cả giấy chứng nhận xuất xứ và đổi bao bì tiếng Anh.',
    zh: '感谢您一直以来的合作。按定期单价 EX-1402 的条件，原产地证书的开具和英文包装变更今天都已全部确定。',
    uz: 'Doim biz bilan hamkorlik qilganingiz uchun rahmat. EX-1402 doimiy narx shartida kelib chiqish sertifikati va inglizcha qadoqqa oʻzgartirishni bugun toʻliq tasdiqladik.'
  }
});

// What to do at the mic, in the student's language.
const SPEAK_GUIDE = Object.freeze({
  approval: {
    mn: 'Шийдвэрээ солонгосоор товч хэлээрэй',
    en: 'Brief them in Korean on what you decided',
    vi: 'Hãy báo lại quyết định bằng tiếng Hàn',
    zh: '用韩语简要说明你的决定',
    uz: 'Qaroringizni koreys tilida qisqacha ayting'
  },
  apology: {
    mn: 'Эхлээд чин сэтгэлээсээ уучлал гуйгаарай',
    en: 'Start with a sincere apology',
    vi: 'Hãy bắt đầu bằng lời xin lỗi chân thành',
    zh: '先真诚地道歉',
    uz: 'Avval samimiy uzr soʻrang'
  }
});

// Context-specific Korean speaking examples when a case has two speaking steps or selectable orders.
const SPEAK_EXAMPLES = Object.freeze({
  c2_apology: {
    ko: '납품 누락으로 큰 불편을 드려 정말 죄송합니다. 바로 보충 방안을 확인하겠습니다.',
    mn: 'Дутуу нийлүүлэлтээр их төвөг удсанд үнэхээр уучлаарай. Одоо нөхөн нийлүүлэх аргаа шууд шалгая.',
    en: 'I am truly sorry for the trouble caused by the short delivery. I will check our resupply option right away.',
    vi: 'Thành thật xin lỗi vì đã giao thiếu hàng gây phiền phức. Tôi sẽ kiểm tra phương án bổ sung ngay.',
    zh: '交货短缺给您带来了很大不便，真的非常抱歉。我马上确认补货方案。',
    uz: 'Yetkazib berishdagi kamchilik katta noqulaylik tugʻdirgani uchun chin dildan uzr soʻrayman. Toʻldirish variantini darhol tekshiraman.'
  },
  c2_EX1301: {
    ko: 'EX-1301 해상 일반 보충으로 추가 비용 없이 7일 안에 보내 드리겠습니다.',
    mn: 'EX-1301 далайн энгийн нөхөлтөөр нэмэлт зардалгүй 7 хоногт илгээнэ.',
    en: 'We will send the shortage via standard sea resupply EX-1301 within 7 days at no extra cost.',
    vi: 'Chúng tôi sẽ bổ sung theo đơn đường biển EX-1301 trong 7 ngày, không phát sinh phụ phí.',
    zh: '我们将通过海运普通补货 EX-1301 在7天内发货，不收额外费用。',
    uz: 'Kam kelgan mahsulotni EX-1301 dengiz orqali oddiy toʻldirish bilan 7 kun ichida qoʻshimcha xarajatsiz yuboramiz.'
  }
});

const words = defineJobI18n({
  captions: CAPTION_I18N,
  text: TEXT,
  patterns: PATTERNS,
  tips: TIP_I18N,
  speakGuide: SPEAK_GUIDE,
  speakExamples: SPEAK_EXAMPLES,
  extraText: Object.values(CLOSING)
});

export const { TEXT_I18N, captionLines, tr, tipTranslation, allTranslatedText } = words;

/** A person's name with their role for the chosen language. */
export function personName(lang, id, koName) {
  return tr(lang, koName);
}

/** Speaking helper under the voice prompt, or null for ko and when no one is waiting for words. */
export function voiceHintView(lang, snap, pilot) {
  const code = normalizeLang(lang);
  if (code === 'ko' || !snap?.voiceOn || !snap?.voiceKind) return null;
  const item = (pilot?.cases || []).find((c) => c.id === snap.caseId);
  const tip = item?.voice?.tip;
  if (!tip) return null;
  const kind = snap.voiceKind === 'apology' ? 'apology' : 'approval';
  let example = '';
  if (item.id === 'c2') example = kind === 'apology' ? 'c2_apology' : snap.approvedOrder === 'EX-1301' ? 'c2_EX1301' : '';
  return words.speakHint(code, kind, { id: item.id, tip }, example);
}
