// Native language hint mode shared by the export trade desk and the hotel front (ko, mn, en, vi, zh, uz).
// People keep speaking Korean on film; the chosen language adds a second caption line, a speaking helper
// above the mic and translated screen chrome. Korean stays the source key: every translation is looked up
// by the Korean text the screen already shows. Each workplace keeps only its own words (src/i18n_hints.mjs).

export const LANGS = Object.freeze(['ko', 'mn', 'en', 'vi', 'zh', 'uz']);
export const LANG_BUTTONS = Object.freeze({ ko: 'KO', mn: 'MN', en: 'EN', vi: 'VI', zh: 'ZH', uz: 'UZ' });
/** Translation languages (every language but Korean). */
export const HINT_LANGS = Object.freeze(LANGS.filter((l) => l !== 'ko'));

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

/** Same link with ?lang= kept for every hint language, and dropped for ko. Hash and other params survive. */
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
  },
  zh: {
    hubTab: '职场大厅', hotelTab: '酒店前台', tradeTab: '海外贸易', medicalTab: '医疗协调员', kbeautyTab: 'K-Beauty顾问', cafeTab: '咖啡师', startupTab: 'IT初创办公室', airportTab: '仁川机场值机',
    cc: '字幕', sound: '声音', mute: '静音',
    speakHintLabel: '试着用韩语这样说',
    micStart: '开始说话', micStop: '结束说话', micOpening: '正在打开麦克风', micBusy: '正在识别',
    saveRecord: '保存体验记录', shareRecord: '立即分享卡片', recordSaved: '已保存体验记录卡片', recordShared: '已分享体验记录卡片', recordSavedCopied: '已保存卡片并复制链接',
    replay: '重新体验', reserve: '预约2027年2月正式上线',
    notice: '体验预览 | 预计2027年2月正式上线',
    methodVoice: '语音直接应答', methodHand: '直接递交',
    otherJobsLink: '浏览其他职场体验'
  },
  uz: {
    hubTab: 'Ish lobbisi', hotelTab: 'Mehmonxona', tradeTab: 'Eksport savdo', medicalTab: 'Tibbiy koordinator', kbeautyTab: 'K-Beauty maslahatchi', cafeTab: 'Kafe barista', startupTab: 'IT startap ofisi', airportTab: 'Incheon roʻyxatga olish',
    cc: 'Subtitr', sound: 'Ovoz', mute: 'Ovozsiz',
    speakHintLabel: 'Koreys tilida shunday aytib koʻring',
    micStart: 'Gapirishni boshlash', micStop: 'Gapirishni tugatish', micOpening: 'Mikrofon ochilmoqda', micBusy: 'Aniqlanmoqda',
    saveRecord: 'Tajriba kartasini saqlash', shareRecord: 'Kartani ulashish', recordSaved: 'Tajriba kartasi rasm sifatida saqlandi', recordShared: 'Tajriba kartasi ulashildi', recordSavedCopied: 'Karta saqlandi va havola nusxalandi',
    replay: 'Qayta sinash', reserve: '2027-yil fevral ochilishiga yozilish',
    notice: 'Sinov versiyasi | 2027-yil fevralda rasmiy ochiladi',
    methodVoice: 'Ovoz orqali javob berildi', methodHand: 'Qoʻlda topshirildi',
    otherJobsLink: 'Boshqa ish joylarini koʻrish'
  }
});

/** One common word in the chosen language. */
export function common(lang, key) {
  return COMMON_I18N[normalizeLang(lang)]?.[key] ?? COMMON_I18N.ko[key] ?? '';
}

/** Korean "3분 20초" style time in another language. */
export function durationText(lang, koDuration) {
  const code = normalizeLang(lang);
  const text = String(koDuration || '');
  if (code === 'ko') return text;
  const m = /^(?:(\d+)분)?\s*(?:(\d+)초)?$/.exec(text.trim());
  if (!m || (!m[1] && !m[2])) return text;
  const unit = { mn: ['мин', 'сек'], en: ['min', 's'], vi: ['phút', 'giây'], zh: ['分', '秒'], uz: ['daqiqa', 'soniya'] }[code];
  const sep = code === 'zh' ? '' : ' ';
  return [m[1] ? `${m[1]}${sep}${unit[0]}` : '', m[2] ? `${m[2]}${sep}${unit[1]}` : ''].filter(Boolean).join(sep);
}

/** Seconds as a short time in the chosen language. */
export function formatDuration(lang, sec) {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return durationText(lang, m ? `${m}분 ${s}초` : `${s}초`);
}

export const EXAMPLE_PREFIX = '예시 한국어: ';

// Screen words both workplaces show, keyed by the Korean text.
const SHARED_TEXT = {
  mn: {
    '직무 선택': 'Ажил сонгох',
    '근무 방식': 'Ээлжийн төрөл',
    '언어 선택': 'Хэл сонгох',
    '기본 근무': 'Энгийн ээлж',
    '자막 켜기': 'Хадмал асаах',
    '자막 끄기': 'Хадмал унтраах',
    '소리 켜기': 'Дуу нээх',
    '소리 끄기': 'Дуу хаах',
    '마이크 없이 사과 전하기': 'Микрофонгүй уучлал гуйх',
    '마이크를 쓸 수 없어요. 아래 버튼으로 이어가 주세요': 'Микрофон ашиглах боломжгүй. Доорх товчоор үргэлжлүүлээрэй',
    '마이크를 찾지 못했어요. 아래 버튼으로 이어가 주세요': 'Микрофон олдсонгүй. Доорх товчоор үргэлжлүүлээрэй',
    '이 화면에서는 마이크를 열 수 없어요. 아래 버튼으로 이어가 주세요': 'Энэ хуудсанд микрофон нээх боломжгүй. Доорх товчоор үргэлжлүүлээрэй',
    '음성 인식을 준비하고 있어요. 아래 버튼으로 바로 이어가도 돼요': 'Яриа танихыг бэлдэж байна. Доорх товчоор шууд үргэлжлүүлж болно',
    '음성 인식을 열지 못했어요. 아래 버튼으로 이어가 주세요': 'Яриа танихыг нээж чадсангүй. Доорх товчоор үргэлжлүүлээрэй',
    '잘 들리지 않았어요. 한 번 더 말씀해 주세요': 'Сайн сонсогдсонгүй. Дахин нэг хэлээрэй',
    '다급함에서 안도로': 'Яаралтайгаас тайвшрал руу',
    '강한 항의에서 신뢰로': 'Хүчтэй гомдлоос итгэл рүү',
    '강한 항의에서 아쉬운 수긍으로': 'Хүчтэй гомдлоос дурамжхан зөвшөөрөл рүү',
    '기본 근무로 돌아가기': 'Энгийн ээлж рүү буцах',
    '화면을 불러오지 못했어요. 새로 고침해 주세요': 'Хуудсыг ачаалж чадсангүй. Дахин ачаалаарай'
  },
  en: {
    '직무 선택': 'Choose a job',
    '근무 방식': 'Shift type',
    '언어 선택': 'Choose language',
    '기본 근무': 'Standard shift',
    '자막 켜기': 'Turn on captions',
    '자막 끄기': 'Turn off captions',
    '소리 켜기': 'Turn sound on',
    '소리 끄기': 'Mute sound',
    '마이크 없이 사과 전하기': 'Apologize without the mic',
    '마이크를 쓸 수 없어요. 아래 버튼으로 이어가 주세요': 'The mic is not available. Please continue with the button below',
    '마이크를 찾지 못했어요. 아래 버튼으로 이어가 주세요': 'No mic was found. Please continue with the button below',
    '이 화면에서는 마이크를 열 수 없어요. 아래 버튼으로 이어가 주세요': 'The mic cannot open on this page. Please continue with the button below',
    '음성 인식을 준비하고 있어요. 아래 버튼으로 바로 이어가도 돼요': 'Speech recognition is getting ready. You can continue with the button below',
    '음성 인식을 열지 못했어요. 아래 버튼으로 이어가 주세요': 'Speech recognition could not start. Please continue with the button below',
    '잘 들리지 않았어요. 한 번 더 말씀해 주세요': 'We could not hear you well. Please say it once more',
    '다급함에서 안도로': 'From rushed to relieved',
    '강한 항의에서 신뢰로': 'From angry to trusting',
    '강한 항의에서 아쉬운 수긍으로': 'From angry to reluctantly accepting',
    '기본 근무로 돌아가기': 'Back to standard shift',
    '화면을 불러오지 못했어요. 새로 고침해 주세요': 'The page could not load. Please refresh'
  },
  vi: {
    '직무 선택': 'Chọn công việc',
    '근무 방식': 'Loại ca',
    '언어 선택': 'Chọn ngôn ngữ',
    '기본 근무': 'Ca thường',
    '자막 켜기': 'Bật phụ đề',
    '자막 끄기': 'Tắt phụ đề',
    '소리 켜기': 'Bật âm thanh',
    '소리 끄기': 'Tắt âm thanh',
    '마이크 없이 사과 전하기': 'Xin lỗi không dùng micro',
    '마이크를 쓸 수 없어요. 아래 버튼으로 이어가 주세요': 'Không dùng được micro. Hãy tiếp tục bằng nút bên dưới',
    '마이크를 찾지 못했어요. 아래 버튼으로 이어가 주세요': 'Không tìm thấy micro. Hãy tiếp tục bằng nút bên dưới',
    '이 화면에서는 마이크를 열 수 없어요. 아래 버튼으로 이어가 주세요': 'Trang này không mở được micro. Hãy tiếp tục bằng nút bên dưới',
    '음성 인식을 준비하고 있어요. 아래 버튼으로 바로 이어가도 돼요': 'Đang chuẩn bị nhận diện giọng nói. Bạn có thể tiếp tục bằng nút bên dưới',
    '음성 인식을 열지 못했어요. 아래 버튼으로 이어가 주세요': 'Không mở được nhận diện giọng nói. Hãy tiếp tục bằng nút bên dưới',
    '잘 들리지 않았어요. 한 번 더 말씀해 주세요': 'Chưa nghe rõ. Hãy nói lại một lần nữa',
    '다급함에서 안도로': 'Từ vội vàng sang yên tâm',
    '강한 항의에서 신뢰로': 'Từ phàn nàn gay gắt sang tin tưởng',
    '강한 항의에서 아쉬운 수긍으로': 'Từ phàn nàn gay gắt sang miễn cưỡng chấp nhận',
    '기본 근무로 돌아가기': 'Quay lại ca thường',
    '화면을 불러오지 못했어요. 새로 고침해 주세요': 'Không tải được trang. Hãy tải lại'
  },
  zh: {
    '직무 선택': '选择职业',
    '근무 방식': '工作模式',
    '언어 선택': '选择语言',
    '기본 근무': '标准班次',
    '자막 켜기': '打开字幕',
    '자막 끄기': '关闭字幕',
    '소리 켜기': '打开声音',
    '소리 끄기': '关闭声音',
    '마이크 없이 사과 전하기': '不用麦克风直接致歉',
    '마이크를 쓸 수 없어요. 아래 버튼으로 이어가 주세요': '无法使用麦克风，请点击下方按钮继续',
    '마이크를 찾지 못했어요. 아래 버튼으로 이어가 주세요': '未找到麦克风，请点击下方按钮继续',
    '이 화면에서는 마이크를 열 수 없어요. 아래 버튼으로 이어가 주세요': '此页面无法打开麦克风，请点击下方按钮继续',
    '음성 인식을 준비하고 있어요. 아래 버튼으로 바로 이어가도 돼요': '正在准备语音识别，也可以直接点击下方按钮继续',
    '음성 인식을 열지 못했어요. 아래 버튼으로 이어가 주세요': '无法启动语音识别，请点击下方按钮继续',
    '잘 들리지 않았어요. 한 번 더 말씀해 주세요': '没有听清楚，请再说一遍',
    '다급함에서 안도로': '从着急到安心',
    '강한 항의에서 신뢰로': '从强烈不满到信任',
    '강한 항의에서 아쉬운 수긍으로': '从强烈不满到勉强接受',
    '기본 근무로 돌아가기': '返回标准班次',
    '화면을 불러오지 못했어요. 새로 고침해 주세요': '页面加载失败，请刷新'
  },
  uz: {
    '직무 선택': 'Kasbni tanlash',
    '근무 방식': 'Smena turi',
    '언어 선택': 'Tilni tanlash',
    '기본 근무': 'Oddiy smena',
    '자막 켜기': 'Subtitrni yoqish',
    '자막 끄기': 'Subtitrni oʻchirish',
    '소리 켜기': 'Ovozni yoqish',
    '소리 끄기': 'Ovozni oʻchirish',
    '마이크 없이 사과 전하기': 'Mikrofonsiz uzr soʻrash',
    '마이크를 쓸 수 없어요. 아래 버튼으로 이어가 주세요': 'Mikrofondan foydalanib boʻlmaydi. Pastdagi tugma bilan davom eting',
    '마이크를 찾지 못했어요. 아래 버튼으로 이어가 주세요': 'Mikrofon topilmadi. Pastdagi tugma bilan davom eting',
    '이 화면에서는 마이크를 열 수 없어요. 아래 버튼으로 이어가 주세요': 'Bu sahifada mikrofonni ochib boʻlmaydi. Pastdagi tugma bilan davom eting',
    '음성 인식을 준비하고 있어요. 아래 버튼으로 바로 이어가도 돼요': 'Nutqni aniqlash tayyorlanmoqda. Pastdagi tugma bilan darhol davom etishingiz mumkin',
    '음성 인식을 열지 못했어요. 아래 버튼으로 이어가 주세요': 'Nutqni aniqlashni ishga tushirib boʻlmadi. Pastdagi tugma bilan davom eting',
    '잘 들리지 않았어요. 한 번 더 말씀해 주세요': 'Yaxshi eshitilmadi. Yana bir bor ayting',
    '다급함에서 안도로': 'Shoshilishdan xotirjamlikka',
    '강한 항의에서 신뢰로': 'Keskin eʼtirozdan ishonchga',
    '강한 항의에서 아쉬운 수긍으로': 'Keskin eʼtirozdan noiloj rozilikka',
    '기본 근무로 돌아가기': 'Oddiy smenaga qaytish',
    '화면을 불러오지 못했어요. 새로 고침해 주세요': 'Sahifani yuklab boʻlmadi. Sahifani yangilang'
  }
};

/**
 * One workplace's translator.
 * captions, tips: rows by id. text: this workplace's own screen words by language.
 * patterns: [regexp, (lang, match, tr) => text] for Korean lines with a number or a name inside.
 * speakGuide, speakExamples: what to do at the mic. extraText: any other translated words, for checks.
 */
export function defineJobI18n({ captions, text, patterns, tips, speakGuide, speakExamples, extraText = [] }) {
  const TEXT = Object.fromEntries(HINT_LANGS.map((l) => [l, { ...SHARED_TEXT[l], ...text[l] }]));

  /** Two caption lines: the Korean line as spoken on film and, for every hint language, its translation. */
  function captionLines(clipKey, koText, lang) {
    const code = normalizeLang(lang);
    const ko = String(koText || '');
    if (!ko) return { ko: '', tr: '' };
    const tr = code === 'ko' ? '' : captions[clipKey]?.[code] || '';
    return { ko, tr };
  }

  /** Translate a Korean screen line, or return it unchanged for ko and unknown lines. */
  function tr(lang, ko) {
    const code = normalizeLang(lang);
    const text = String(ko ?? '');
    if (code === 'ko' || !text) return text;
    const hit = TEXT[code]?.[text];
    if (hit) return hit;
    const commonKey = Object.keys(COMMON_I18N.ko).find((k) => COMMON_I18N.ko[k] === text);
    if (commonKey) return COMMON_I18N[code][commonKey];
    for (const [re, by] of patterns) {
      const m = re.exec(text);
      if (m) return by(code, m, tr) || text;
    }
    return text;
  }

  /** What the field phrase (the Korean tip under each case or guest) means. */
  function tipTranslation(lang, id) {
    const code = normalizeLang(lang);
    return code === 'ko' ? '' : tips[id]?.[code] || '';
  }

  /** The speaking helper: what to do, one Korean example and its meaning (exampleKey picks a special example). */
  function speakHint(code, kind, { id, tip }, exampleKey = '') {
    const special = exampleKey ? speakExamples[exampleKey] : null;
    return {
      label: common(code, 'speakHintLabel'),
      guide: speakGuide[kind][code],
      example: `${EXAMPLE_PREFIX}${special ? special.ko : tip}`,
      exampleTr: special ? special[code] : tipTranslation(code, id)
    };
  }

  /** Every translated line, for checks. */
  function allTranslatedText() {
    const out = [];
    for (const lang of LANGS) out.push(...Object.values(COMMON_I18N[lang]));
    for (const row of Object.values(captions)) out.push(...Object.values(row));
    for (const lang of HINT_LANGS) out.push(...Object.values(TEXT[lang]));
    for (const table of [tips, speakGuide, speakExamples]) {
      for (const row of Object.values(table)) out.push(...Object.values(row));
    }
    out.push(...extraText);
    return out;
  }

  return { TEXT_I18N: TEXT, captionLines, tr, tipTranslation, speakHint, allTranslatedText };
}
