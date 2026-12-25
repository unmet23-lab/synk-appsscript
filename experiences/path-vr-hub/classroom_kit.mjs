// Classroom pack for language schools and universities: a 4-week course of 8 workplaces (24 phrases),
// a big-screen presentation mode with real scene audio, and a print-friendly white A4 worksheet PNG
// (1240x1754) with two scannable workplace QR codes. Drawn locally with Canvas 2D; nothing is uploaded.
import { COPY, CARDS, pickLang, withLang } from './copy.mjs?v=6';
import { PHRASES } from './phrases_data.mjs?v=6';
import { drawQrToCanvas } from './qr_svg.mjs?v=6';
import { roundRect, fitFont, fitWrappedLines, isoStamp, canvasToPngBlob } from './canvas_text.mjs?v=6';

export const WORKSHEET_W = 1240;
export const WORKSHEET_H = 1754;
export const SITE_ORIGIN = 'https://synk.im';

const FONT = "SUIT, 'Apple SD Gothic Neo', 'Noto Sans KR', 'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC', sans-serif";
const LATIN = "InterTight, SUIT, 'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC', sans-serif";

const INK = '#141820';
const NAVY = '#1e3a5f';
const OCHRE = '#9a6b24';
const SOFT_INK = '#3d4655';
const RULE = '#d3d8e0';

const WEEK_PLAN = [
  { id: 'week1', weekNo: 1, workplaces: ['hotel', 'cafe'] },
  { id: 'week2', weekNo: 2, workplaces: ['kbeauty', 'medical'] },
  { id: 'week3', weekNo: 3, workplaces: ['trade', 'startup'] },
  { id: 'week4', weekNo: 4, workplaces: ['airport', 'care'] },
];

export const CLASSROOM_WEEKS = Object.freeze(WEEK_PLAN.map((w) => Object.freeze({
  id: w.id,
  weekNo: w.weekNo,
  workplaces: Object.freeze([...w.workplaces]),
  phraseIds: Object.freeze(w.workplaces.flatMap((job) => PHRASES.filter((p) => p.workplace === job).map((p) => p.id))),
})));

export const CLASSROOM_COPY = Object.freeze({
  ko: {
    openBtn: '교실 수업',
    partnersBtn: '기관 안내',
    modalTitle: '어학당과 대학 교실 수업 자료',
    modalSub: '4주 실전 한국어 수업에 맞춰 큰 화면 발표 모드와 학생용 A4 인쇄 워크시트를 바로 열어 쓸 수 있습니다.',
    weekLabel: '{n}주차',
    weekPickLabel: '수업 주차',
    langPickLabel: '번역 언어',
    previewHead: '이번 주 6문장',
    weekTitles: {
      week1: '1주차: 환대와 첫 응대 (호텔과 카페)',
      week2: '2주차: 상담과 세심한 케어 (K-뷰티와 국제진료실)',
      week3: '3주차: 비즈니스와 팀 협업 (무역과 IT 스타트업)',
      week4: '4주차: 긴급 대응과 면접 마무리 (인천공항과 돌봄 면접)'
    },
    weekFlow: '45분 수업 흐름: 10분 표현 듣기 → 10분 0.8배속 따라 말하기 → 15분 스마트폰 실사 VR 체험 → 10분 기록 카드 공유',
    presentBtn: '큰 화면 수업 발표 시작',
    worksheetBtn: 'A4 과제 워크시트 저장 (흰 바탕 인쇄용)',
    worksheetSavedToast: '{n}주차 A4 과제 워크시트를 저장했습니다',
    partnersLink: '기관 도입 안내 보기',
    closeBtn: '닫기',
    presentLabel: '교실 수업 발표 화면',
    slideStep: '문장 {i} / {n}',
    slidePlayBtn: '장면 음성 재생',
    slideSlowBtn: '0.8배속 천천히',
    slideToggleTrBtn: '모국어 번역 보이기',
    slideHideTrBtn: '모국어 번역 숨기기',
    slidePrevBtn: '이전 문장',
    slideNextBtn: '다음 문장',
    slideQrHint: '학생 스마트폰으로 찍어 지금 일터 바로 열기',
    slideExitBtn: '발표 마치기',
    slideKeysHint: '좌우 화살표로 넘기고 Space로 재생하며 Esc로 마칩니다',
    wsHeader: 'SYNK PATH 교실 실전 과제 워크시트',
    wsCheckLabels: ['듣기', '0.8배속 따라 말하기', '실사 VR 완주'],
    wsQrLabel: '스마트폰으로 찍어 실사 VR 체험하기',
    wsHomeworkNote: '과제 제출: 실사 VR 체험을 마친 뒤 저장한 기록 카드 그림을 반 단체방에 올려 주세요.',
    wsNameLabel: '이름',
    wsDateLabel: '날짜'
  },
  mn: {
    openBtn: 'Ангийн хичээл',
    partnersBtn: 'Байгууллагад',
    modalTitle: 'Хэлний сургууль ба их сургуулийн ангийн хичээлийн багц',
    modalSub: '4 долоо хоногийн бодит солонгос хэлний хичээлд зориулсан том дэлгэцийн танилцуулга болон оюутны A4 хэвлэх даалгаврыг шууд нээж ашиглаарай.',
    weekLabel: '{n}-р долоо хоног',
    weekPickLabel: 'Хичээлийн долоо хоног',
    langPickLabel: 'Орчуулгын хэл',
    previewHead: 'Энэ долоо хоногийн 6 хэллэг',
    weekTitles: {
      week1: '1-р долоо хоног: Найрсаг угтах ба анхны үйлчилгээ (Зочид буудал ба кафе)',
      week2: '2-р долоо хоног: Зөвлөгөө ба нямбай халамж (K-Beauty ба олон улсын эмнэлэг)',
      week3: '3-р долоо хоног: Бизнес ба багийн хамтын ажил (Худалдаа ба IT стартап)',
      week4: '4-р долоо хоног: Яаралтай үйлчилгээ ба ярилцлагын төгсгөл (Инчон нисэх буудал ба асрагчийн ярилцлага)'
    },
    weekFlow: '45 минутын хичээл: 10 минут хэллэг сонсох → 10 минут 0.8 хурдаар дагаж хэлэх → 15 минут утсаар бодит VR туршлага → 10 минут картаа хуваалцах',
    presentBtn: 'Том дэлгэцийн хичээл эхлүүлэх',
    worksheetBtn: 'A4 даалгавар хадгалах (цагаан дэвсгэр, хэвлэхэд)',
    worksheetSavedToast: '{n}-р долоо хоногийн A4 даалгаврыг хадгаллаа',
    partnersLink: 'Байгууллагад нэвтрүүлэх заавар',
    closeBtn: 'Хаах',
    presentLabel: 'Ангийн танилцуулгын дэлгэц',
    slideStep: 'Хэллэг {i} / {n}',
    slidePlayBtn: 'Үзэгдлийн яриа сонсох',
    slideSlowBtn: '0.8 хурдаар удаан',
    slideToggleTrBtn: 'Орчуулга харуулах',
    slideHideTrBtn: 'Орчуулга нуух',
    slidePrevBtn: 'Өмнөх хэллэг',
    slideNextBtn: 'Дараах хэллэг',
    slideQrHint: 'Оюутнууд утсаараа уншуулж энэ ажлын байрыг шууд нээнэ',
    slideExitBtn: 'Танилцуулга дуусгах',
    slideKeysHint: 'Сумаар шилжүүлж, Space дарж тоглуулж, Esc дарж дуусгана',
    wsHeader: 'SYNK PATH ангийн бодит даалгаврын хуудас',
    wsCheckLabels: ['Сонсох', '0.8 хурдаар дагаж хэлэх', 'Бодит VR дуусгах'],
    wsQrLabel: 'Утсаар уншуулж бодит VR турших',
    wsHomeworkNote: 'Даалгавар илгээх: Бодит VR туршлагаа дуусгаад хадгалсан картын зургаа ангийн групп чатад оруулаарай.',
    wsNameLabel: 'Нэр',
    wsDateLabel: 'Огноо'
  },
  en: {
    openBtn: 'Classroom',
    partnersBtn: 'For schools',
    modalTitle: 'Classroom Pack for Language Schools and Universities',
    modalSub: 'Open a big-screen presentation mode and printable A4 student worksheets that follow a 4-week hands-on Korean course.',
    weekLabel: 'Week {n}',
    weekPickLabel: 'Course week',
    langPickLabel: 'Translation language',
    previewHead: "This week's 6 phrases",
    weekTitles: {
      week1: 'Week 1: Hospitality and first service (Hotel and Cafe)',
      week2: 'Week 2: Consultation and careful care (K-Beauty and International Clinic)',
      week3: 'Week 3: Business and teamwork (Trade and IT Startup)',
      week4: 'Week 4: Urgent service and interview wrap-up (Incheon Airport and Care Interview)'
    },
    weekFlow: '45-minute lesson: 10 min listen to phrases → 10 min shadow at 0.8x → 15 min live VR on phones → 10 min share record cards',
    presentBtn: 'Start big-screen lesson',
    worksheetBtn: 'Save A4 worksheet (white, print-ready)',
    worksheetSavedToast: 'Saved the Week {n} A4 worksheet',
    partnersLink: 'Guide for schools and institutions',
    closeBtn: 'Close',
    presentLabel: 'Classroom presentation',
    slideStep: 'Phrase {i} / {n}',
    slidePlayBtn: 'Play scene audio',
    slideSlowBtn: 'Slow 0.8x',
    slideToggleTrBtn: 'Show translation',
    slideHideTrBtn: 'Hide translation',
    slidePrevBtn: 'Previous phrase',
    slideNextBtn: 'Next phrase',
    slideQrHint: 'Students scan to open this workplace now',
    slideExitBtn: 'End presentation',
    slideKeysHint: 'Arrow keys to move, Space to play, Esc to finish',
    wsHeader: 'SYNK PATH Classroom Practice Worksheet',
    wsCheckLabels: ['Listen', 'Shadow at 0.8x', 'Finish live VR'],
    wsQrLabel: 'Scan with your phone to try live VR',
    wsHomeworkNote: 'Homework: after the live VR shift, post your saved record card image in the class group chat.',
    wsNameLabel: 'Name',
    wsDateLabel: 'Date'
  },
  vi: {
    openBtn: 'Lớp học',
    partnersBtn: 'Cho cơ sở',
    modalTitle: 'Gói bài giảng cho trường tiếng và đại học',
    modalSub: 'Mở ngay chế độ trình chiếu màn hình lớn và phiếu bài tập A4 in cho học viên theo khóa tiếng Hàn thực hành 4 tuần.',
    weekLabel: 'Tuần {n}',
    weekPickLabel: 'Tuần học',
    langPickLabel: 'Ngôn ngữ dịch',
    previewHead: '6 câu của tuần này',
    weekTitles: {
      week1: 'Tuần 1: Đón tiếp và phục vụ đầu tiên (Khách sạn và Cà phê)',
      week2: 'Tuần 2: Tư vấn và chăm sóc tỉ mỉ (K-Beauty và Phòng khám quốc tế)',
      week3: 'Tuần 3: Kinh doanh và làm việc nhóm (Xuất nhập khẩu và IT Startup)',
      week4: 'Tuần 4: Xử lý khẩn cấp và phỏng vấn cuối khóa (Sân bay Incheon và Phỏng vấn chăm sóc)'
    },
    weekFlow: 'Bài học 45 phút: 10 phút nghe câu → 10 phút nói theo tốc độ 0.8x → 15 phút trải nghiệm VR thực cảnh trên điện thoại → 10 phút chia sẻ thẻ ghi nhận',
    presentBtn: 'Bắt đầu trình chiếu bài học',
    worksheetBtn: 'Lưu phiếu bài tập A4 (nền trắng để in)',
    worksheetSavedToast: 'Đã lưu phiếu bài tập A4 tuần {n}',
    partnersLink: 'Hướng dẫn dành cho cơ sở đào tạo',
    closeBtn: 'Đóng',
    presentLabel: 'Màn hình trình chiếu lớp học',
    slideStep: 'Câu {i} / {n}',
    slidePlayBtn: 'Nghe âm thanh cảnh',
    slideSlowBtn: 'Chậm 0.8x',
    slideToggleTrBtn: 'Hiện bản dịch',
    slideHideTrBtn: 'Ẩn bản dịch',
    slidePrevBtn: 'Câu trước',
    slideNextBtn: 'Câu tiếp',
    slideQrHint: 'Học viên quét để mở ngay nơi làm việc này',
    slideExitBtn: 'Kết thúc trình chiếu',
    slideKeysHint: 'Phím mũi tên để chuyển, Space để phát, Esc để kết thúc',
    wsHeader: 'Phiếu bài tập thực hành lớp học SYNK PATH',
    wsCheckLabels: ['Nghe', 'Nói theo 0.8x', 'Hoàn thành VR thực cảnh'],
    wsQrLabel: 'Quét bằng điện thoại để trải nghiệm VR thực cảnh',
    wsHomeworkNote: 'Nộp bài: sau khi hoàn thành trải nghiệm VR thực cảnh, hãy đăng ảnh thẻ ghi nhận đã lưu vào nhóm chat của lớp.',
    wsNameLabel: 'Họ tên',
    wsDateLabel: 'Ngày'
  },
  zh: {
    openBtn: '课堂教学',
    partnersBtn: '机构合作',
    modalTitle: '语学堂与大学课堂教学包',
    modalSub: '配合 4 周实战韩语课程，可直接打开大屏授课模式和学生用 A4 打印练习单。',
    weekLabel: '第 {n} 周',
    weekPickLabel: '课程周次',
    langPickLabel: '翻译语言',
    previewHead: '本周 6 句',
    weekTitles: {
      week1: '第 1 周：热情接待与首次服务（酒店与咖啡店）',
      week2: '第 2 周：咨询与细致关怀（K-Beauty 与国际诊疗室）',
      week3: '第 3 周：商务与团队协作（贸易与 IT 初创公司）',
      week4: '第 4 周：紧急应对与面试收尾（仁川机场与护理面试）'
    },
    weekFlow: '45 分钟课程流程：10 分钟听表达 → 10 分钟 0.8 倍速跟读 → 15 分钟手机实景 VR 体验 → 10 分钟分享记录卡',
    presentBtn: '开始大屏授课',
    worksheetBtn: '保存 A4 练习单（白底打印版）',
    worksheetSavedToast: '已保存第 {n} 周 A4 练习单',
    partnersLink: '查看机构合作指南',
    closeBtn: '关闭',
    presentLabel: '课堂授课画面',
    slideStep: '第 {i} 句 / 共 {n} 句',
    slidePlayBtn: '播放场景语音',
    slideSlowBtn: '0.8 倍速慢放',
    slideToggleTrBtn: '显示母语翻译',
    slideHideTrBtn: '隐藏母语翻译',
    slidePrevBtn: '上一句',
    slideNextBtn: '下一句',
    slideQrHint: '学生用手机扫码，立即打开这个职场',
    slideExitBtn: '结束授课',
    slideKeysHint: '左右方向键翻页，Space 播放，Esc 结束',
    wsHeader: 'SYNK PATH 课堂实战练习单',
    wsCheckLabels: ['听', '0.8 倍速跟读', '完成实景 VR'],
    wsQrLabel: '用手机扫码体验实景 VR',
    wsHomeworkNote: '作业提交：完成实景 VR 体验后，请把保存的记录卡图片发到班级群。',
    wsNameLabel: '姓名',
    wsDateLabel: '日期'
  },
  uz: {
    openBtn: 'Dars rejimi',
    partnersBtn: 'Tashkilotlar uchun',
    modalTitle: 'Til markazlari va universitetlar uchun dars toʻplami',
    modalSub: '4 haftalik amaliy koreys tili kursiga mos katta ekran taqdimoti va talabalar uchun A4 bosma ish varaqlarini darhol oching.',
    weekLabel: '{n}-hafta',
    weekPickLabel: 'Dars haftasi',
    langPickLabel: 'Tarjima tili',
    previewHead: 'Bu haftaning 6 iborasi',
    weekTitles: {
      week1: '1-hafta: Mehmondoʻstlik va birinchi xizmat (Mehmonxona va kafe)',
      week2: '2-hafta: Maslahat va eʼtiborli parvarish (K-Beauty va xalqaro klinika)',
      week3: '3-hafta: Biznes va jamoaviy ish (Savdo va IT startap)',
      week4: '4-hafta: Shoshilinch xizmat va suhbat yakuni (Incheon aeroporti va parvarish suhbati)'
    },
    weekFlow: '45 daqiqalik dars: 10 daqiqa iboralarni tinglash → 10 daqiqa 0.8x tezlikda takrorlash → 15 daqiqa telefonda jonli VR → 10 daqiqa natija kartasini ulashish',
    presentBtn: 'Katta ekranda darsni boshlash',
    worksheetBtn: 'A4 ish varagʻini saqlash (oq fon, bosish uchun)',
    worksheetSavedToast: '{n}-hafta A4 ish varagʻi saqlandi',
    partnersLink: 'Tashkilotlar uchun qoʻllanma',
    closeBtn: 'Yopish',
    presentLabel: 'Dars taqdimoti ekrani',
    slideStep: 'Ibora {i} / {n}',
    slidePlayBtn: 'Sahna ovozini tinglash',
    slideSlowBtn: '0.8x sekin',
    slideToggleTrBtn: 'Tarjimani koʻrsatish',
    slideHideTrBtn: 'Tarjimani yashirish',
    slidePrevBtn: 'Oldingi ibora',
    slideNextBtn: 'Keyingi ibora',
    slideQrHint: 'Talabalar telefonda skanerlab shu ish joyini darhol ochadi',
    slideExitBtn: 'Taqdimotni tugatish',
    slideKeysHint: 'Strelkalar bilan oʻting, Space bilan tinglang, Esc bilan tugating',
    wsHeader: 'SYNK PATH dars uchun amaliy ish varagʻi',
    wsCheckLabels: ['Tinglash', '0.8x takrorlash', 'Jonli VRni tugatish'],
    wsQrLabel: 'Telefonda skanerlab jonli VRni sinang',
    wsHomeworkNote: 'Topshiriq: jonli VR tajribasidan soʻng saqlangan natija kartasi rasmini guruh chatiga joylang.',
    wsNameLabel: 'Ism',
    wsDateLabel: 'Sana'
  }
});

export function pickWeek(weekId) {
  return CLASSROOM_WEEKS.find((w) => w.id === weekId) || CLASSROOM_WEEKS[0];
}

export function weekPhrases(weekId) {
  const week = pickWeek(weekId);
  const byId = new Map(PHRASES.map((p) => [p.id, p]));
  return week.phraseIds.map((id) => byId.get(id)).filter(Boolean);
}

export function workplaceSiteUrl(workplace, lang) {
  const card = CARDS.find((c) => c.id === workplace);
  return `${SITE_ORIGIN}${withLang(card ? card.href : '/path/vr/', lang)}`;
}

export function partnersHref(lang) {
  return withLang('/path/partners/', lang);
}

export function buildPresentSlides({ weekId = 'week1', lang = 'ko' } = {}) {
  const code = pickLang(lang);
  const hub = COPY[code];
  return weekPhrases(weekId).map((p, i, arr) => ({
    index: i,
    total: arr.length,
    id: p.id,
    workplace: p.workplace,
    jobName: hub.cards[p.workplace]?.title || p.workplace,
    speaker: p.speaker[code] || p.speaker.ko,
    ko: p.ko,
    translation: p.meaning[code] || p.meaning.ko,
    audio: p.audio,
    qrUrl: workplaceSiteUrl(p.workplace, code),
  }));
}

export function buildWeekWorksheetModel({ weekId = 'week1', lang = 'ko', date = new Date() } = {}) {
  const code = pickLang(lang);
  const cc = CLASSROOM_COPY[code];
  const hub = COPY[code];
  const week = pickWeek(weekId);
  return {
    width: WORKSHEET_W,
    height: WORKSHEET_H,
    lang: code,
    weekId: week.id,
    weekNo: week.weekNo,
    filename: `synk-path-week${week.weekNo}-worksheet-${code}-${isoStamp(date)}.png`,
    header: cc.wsHeader,
    weekLabel: cc.weekLabel.replace('{n}', String(week.weekNo)),
    weekTitle: cc.weekTitles[week.id],
    flow: cc.weekFlow,
    nameLabel: cc.wsNameLabel,
    dateLabel: cc.wsDateLabel,
    checkLabels: [...cc.wsCheckLabels],
    items: buildPresentSlides({ weekId: week.id, lang: code }).map((s) => ({
      no: s.index + 1,
      workplace: s.workplace,
      jobName: s.jobName,
      speaker: s.speaker,
      ko: s.ko,
      translation: s.translation,
    })),
    qrs: week.workplaces.map((job) => ({
      workplace: job,
      title: hub.cards[job]?.title || job,
      url: workplaceSiteUrl(job, code),
    })),
    qrLabel: cc.wsQrLabel,
    homework: cc.wsHomeworkNote,
    footer: 'synk.im/path/vr/',
  };
}

function drawBox(ctx, x, y, size) {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 0.5, y + 0.5, size, size);
  ctx.restore();
}

export function renderWeekWorksheetCanvas(model, doc = globalThis.document) {
  const canvas = doc.createElement('canvas');
  canvas.width = model.width;
  canvas.height = model.height;
  const ctx = canvas.getContext('2d');
  const W = model.width;
  const H = model.height;
  const L = 80;
  const innerW = W - L * 2;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = NAVY;
  ctx.fillRect(L, 56, innerW, 4);

  // Header line: worksheet name and week label
  ctx.textAlign = 'left';
  ctx.fillStyle = NAVY;
  fitFont(ctx, model.header, 700, 24, 16, FONT, innerW - 240);
  ctx.fillText(model.header, L, 104);
  ctx.textAlign = 'right';
  ctx.fillStyle = OCHRE;
  fitFont(ctx, model.weekLabel, 800, 26, 16, FONT, 230);
  ctx.fillText(model.weekLabel, W - L, 104);
  ctx.textAlign = 'left';

  ctx.fillStyle = INK;
  const titleFit = fitWrappedLines(ctx, model.weekTitle, 800, 40, 26, FONT, innerW, 2);
  let y = 162;
  for (const line of titleFit.lines) {
    ctx.font = `800 ${titleFit.px}px ${FONT}`;
    ctx.fillText(line, L, y);
    y += Math.round(titleFit.px * 1.26);
  }

  // 45-minute lesson flow box
  y += 4;
  const flowFit = fitWrappedLines(ctx, model.flow, 500, 21, 15, FONT, innerW - 40, 2);
  const flowStep = Math.round(flowFit.px * 1.45);
  const flowH = 30 + flowStep * flowFit.lines.length;
  roundRect(ctx, L, y, innerW, flowH, 14);
  ctx.strokeStyle = OCHRE;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = INK;
  let fy = y + 18 + flowFit.px;
  for (const line of flowFit.lines) {
    ctx.font = `500 ${flowFit.px}px ${FONT}`;
    ctx.fillText(line, L + 20, fy);
    fy += flowStep;
  }
  y += flowH + 48;

  // Name and date blanks
  ctx.fillStyle = INK;
  ctx.font = `600 20px ${FONT}`;
  ctx.fillText(model.nameLabel, L, y);
  const nameW = ctx.measureText(model.nameLabel).width;
  ctx.fillRect(L + nameW + 14, y + 6, 330, 1.5);
  const dateX = L + 560;
  ctx.fillText(model.dateLabel, dateX, y);
  const dateW = ctx.measureText(model.dateLabel).width;
  ctx.fillRect(dateX + dateW + 14, y + 6, W - L - (dateX + dateW + 14), 1.5);
  y += 30;

  // Six phrase rows: text on the left, three check boxes on the right.
  // Rows share whatever height is left above the QR block so long translations keep two lines.
  const bottomBlock = 212 + 30 + 52 + 90;
  const rowH = Math.max(140, Math.min(176, Math.floor((H - bottomBlock - y) / Math.max(1, model.items.length))));
  const checkColW = 290;
  const textW = innerW - checkColW - 70;
  const textX = L + 58;
  const checkX = W - L - checkColW;
  model.items.forEach((item) => {
    ctx.fillStyle = RULE;
    ctx.fillRect(L, y, innerW, 1.5);
    ctx.beginPath();
    ctx.arc(L + 20, y + 36, 19, 0, Math.PI * 2);
    ctx.strokeStyle = NAVY;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = NAVY;
    ctx.font = `800 20px ${LATIN}`;
    ctx.fillText(String(item.no), L + 20, y + 43);
    ctx.textAlign = 'left';

    const tag = `${item.jobName} | ${item.speaker}`;
    ctx.fillStyle = OCHRE;
    fitFont(ctx, tag, 700, 17, 12, FONT, textW);
    ctx.fillText(tag, textX, y + 30);

    ctx.fillStyle = INK;
    const koFit = fitWrappedLines(ctx, item.ko, 700, 25, 17, FONT, textW, 2);
    let ty = y + 60;
    for (const line of koFit.lines) {
      ctx.font = `700 ${koFit.px}px ${FONT}`;
      ctx.fillText(line, textX, ty);
      ty += Math.round(koFit.px * 1.28);
    }
    ctx.fillStyle = SOFT_INK;
    const trFit = fitWrappedLines(ctx, item.translation, 500, 17, 12, FONT, textW, 2);
    for (const line of trFit.lines) {
      ctx.font = `500 ${trFit.px}px ${FONT}`;
      ctx.fillText(line, textX, ty);
      ty += Math.round(trFit.px * 1.32);
    }

    model.checkLabels.forEach((label, ci) => {
      const cy = y + 20 + ci * 40;
      drawBox(ctx, checkX, cy, 24);
      ctx.fillStyle = INK;
      fitFont(ctx, label, 500, 18, 12, FONT, checkColW - 40);
      ctx.fillText(label, checkX + 38, cy + 19);
    });
    y += rowH;
  });
  ctx.fillStyle = RULE;
  ctx.fillRect(L, y, innerW, 1.5);

  // Two scannable workplace QR codes and the homework note
  const qrSize = 212;
  const qrTop = y + 30;
  model.qrs.forEach((qr, i) => {
    const qx = L + i * (qrSize + 40);
    roundRect(ctx, qx, qrTop, qrSize, qrSize, 12);
    ctx.strokeStyle = NAVY;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    drawQrToCanvas(ctx, qr.url, qx + 8, qrTop + 8, qrSize - 16, { margin: 2, dark: INK, light: '#ffffff' });
    ctx.textAlign = 'center';
    ctx.fillStyle = INK;
    const labelFit = fitWrappedLines(ctx, qr.title, 700, 18, 13, FONT, qrSize + 20, 2);
    let ly = qrTop + qrSize + 28;
    for (const line of labelFit.lines) {
      ctx.font = `700 ${labelFit.px}px ${FONT}`;
      ctx.fillText(line, qx + qrSize / 2, ly);
      ly += Math.round(labelFit.px * 1.25);
    }
    ctx.textAlign = 'left';
  });
  const noteX = L + 2 * (qrSize + 40);
  const noteW = W - L - noteX;
  ctx.fillStyle = NAVY;
  const qrLabelFit = fitWrappedLines(ctx, model.qrLabel, 800, 24, 16, FONT, noteW, 2);
  let ny = qrTop + 30;
  for (const line of qrLabelFit.lines) {
    ctx.font = `800 ${qrLabelFit.px}px ${FONT}`;
    ctx.fillText(line, noteX, ny);
    ny += Math.round(qrLabelFit.px * 1.3);
  }
  ny += 14;
  ctx.fillStyle = INK;
  const hwFit = fitWrappedLines(ctx, model.homework, 500, 20, 14, FONT, noteW, 5);
  for (const line of hwFit.lines) {
    ctx.font = `500 ${hwFit.px}px ${FONT}`;
    ctx.fillText(line, noteX, ny);
    ny += Math.round(hwFit.px * 1.45);
  }

  ctx.fillStyle = RULE;
  ctx.fillRect(L, H - 78, innerW, 1.5);
  ctx.fillStyle = SOFT_INK;
  ctx.font = `600 18px ${LATIN}`;
  ctx.fillText(model.footer, L, H - 46);
  ctx.textAlign = 'right';
  ctx.fillText('SYNK PATH', W - L, H - 46);
  ctx.textAlign = 'left';
  return canvas;
}

export async function renderWeekWorksheetBlob(model, doc = globalThis.document) {
  if (!doc?.createElement) return null;
  try {
    if (doc.fonts?.ready) await doc.fonts.ready;
    return await canvasToPngBlob(renderWeekWorksheetCanvas(model, doc));
  } catch {
    return null;
  }
}
