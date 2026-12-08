// Companion module for the live-action care worker interview rehearsal.
// Adds 6-language hints (ko, mn, en, vi, zh, uz), a 1080x1350 PNG interview record card,
// local completion stamping for the VR lobby passport, and lobby / pre-registration links
// without altering rehearsal.mjs's core voice, film, or keyboard harnesses.

export const LANGS = Object.freeze(['ko', 'mn', 'en', 'vi', 'zh', 'uz']);
export const STAMP_STORAGE_KEY = 'synk-path-vr-stamps';
export const CARD_W = 1080;
export const CARD_H = 1350;
// Canvas text falls back to a Simplified Chinese face so Chinese and Uzbek Latin lines never show boxes.
export const CARD_FONT = '"PATH Sans UI", "Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif';

export const COPY = Object.freeze({
  ko: Object.freeze({
    htmlLang: 'ko',
    lobbyLink: '일터 로비',
    langLabel: '언어 선택',
    title: '면접관 3명 앞에서 미리 답해 보세요',
    intro: '요양보호사 지원 이유를 말이나 글로 답하세요. 첫 답변을 바탕으로 면접관이 후속 질문을 합니다.',
    exampleLabel: '한국어로 말해 보세요',
    saveRecord: '면접 기록 저장',
    shareRecord: '카드 바로 공유',
    recordSaved: '면접 기록 카드를 저장했습니다',
    recordShared: '면접 기록 카드를 공유했습니다',
    recordSavedCopied: '카드를 저장하고 주소를 복사했습니다',
    recordShareError: '카드를 공유하지 못했습니다. 다시 시도하세요',
    reserve: '2027년 2월 출시 사전예약',
    backLobby: '일터 실사 VR 로비로 돌아가기',
    cardTitle: '요양보호사 실전 면접 기록',
    cardBadge: '실전 면접 완주',
    cardQ1: '첫 답변 기록',
    cardFollowup: '면접관 후속 질문',
    cardTipLabel: '현장 한국어 표현',
    cardTip: '어르신들과 따뜻하게 소통하며 안전 수칙을 지켜 성실히 돌보겠습니다.',
    notice: '사전 체험판 | 2027년 2월 정식 출시 예정'
  }),
  mn: Object.freeze({
    htmlLang: 'mn',
    lobbyLink: 'Ажлын лобби',
    langLabel: 'Хэл сонгох',
    title: 'Гурван ярилцлага авагчийн өмнө эхэлж хариулаад үзээрэй.',
    intro: 'Асрагчаар ажилд орох шалтгааныг асуухад яриа эсвэл бичгээр хариулна. Эхний хариултыг сонсоод ярилцлага авагч дахин нэг асуулт асууна.',
    exampleLabel: 'Солонгосоор ингэж хариулаад үзээрэй',
    saveRecord: 'Ярилцлагын карт хадгалах',
    shareRecord: 'Шууд хуваалцах',
    recordSaved: 'Ярилцлагын картыг зургаар хадгаллаа',
    recordShared: 'Ярилцлагын картыг хуваалцлаа',
    recordSavedCopied: 'Картыг хадгалж, холбоосыг хууллаа',
    recordShareError: 'Хуваалцаж чадсангүй. Дахин дарна уу',
    reserve: '2027 оны 2 сарын нээлтэд бүртгүүлэх',
    backLobby: 'Ажлын VR лобби руу буцах',
    cardTitle: 'Асрагчийн бодит ярилцлагын тэмдэглэл',
    cardBadge: 'Бодит ярилцлага дуусгасан',
    cardQ1: 'Эхний хариулт',
    cardFollowup: 'Дараагийн асуулт',
    cardTipLabel: 'Ажлын байрны солонгос хэллэг',
    cardTip: 'Ахмадуудтай дулаан харилцаж, аюулгүй ажиллагааны дүрмийг сахин чин сэтгэлээсээ асарна.',
    notice: 'Туршилтын хувилбар | 2027 оны 2 сард албан ёсоор нээгдэнэ'
  }),
  en: Object.freeze({
    htmlLang: 'en',
    lobbyLink: 'VR Lobby',
    langLabel: 'Choose language',
    title: 'Practice answering in front of three interviewers first.',
    intro: 'Answer why you applied to be a care worker by voice or text. After listening to your first answer, the interviewer asks one follow-up question.',
    exampleLabel: 'Try answering in Korean like this',
    saveRecord: 'Save interview card',
    shareRecord: 'Share card now',
    recordSaved: 'Saved your interview record card',
    recordShared: 'Shared your interview record card',
    recordSavedCopied: 'Saved card and copied link',
    recordShareError: 'Could not share right now. Please try again',
    reserve: 'Pre-register for Feb 2027',
    backLobby: 'Back to VR workplace lobby',
    cardTitle: 'Care Worker Interview Record',
    cardBadge: 'Live interview finished',
    cardQ1: 'First answer',
    cardFollowup: 'Follow-up question',
    cardTipLabel: 'Workplace Korean phrase',
    cardTip: 'I will communicate warmly with older adults and care for them safely and faithfully.',
    notice: 'Preview | Launching February 2027'
  }),
  vi: Object.freeze({
    htmlLang: 'vi',
    lobbyLink: 'Sảnh trải nghiệm',
    langLabel: 'Chọn ngôn ngữ',
    title: 'Hãy thử trả lời trước ba người phỏng vấn trước nhé.',
    intro: 'Hãy trả lời lý do ứng tuyển nhân viên chăm sóc bằng giọng nói hoặc gõ chữ. Nghe xong câu đầu, người phỏng vấn sẽ hỏi thêm một câu tiếp theo.',
    exampleLabel: 'Hãy thử trả lời bằng tiếng Hàn như sau',
    saveRecord: 'Lưu thẻ phỏng vấn',
    shareRecord: 'Chia sẻ ngay',
    recordSaved: 'Đã lưu ảnh thẻ phỏng vấn',
    recordShared: 'Đã chia sẻ thẻ phỏng vấn',
    recordSavedCopied: 'Đã lưu thẻ và sao chép liên kết',
    recordShareError: 'Không thể chia sẻ lúc này. Hãy bấm lại',
    reserve: 'Đăng ký trước ra mắt 02/2027',
    backLobby: 'Quay lại sảnh VR nơi làm việc',
    cardTitle: 'Nhật ký phỏng vấn nhân viên chăm sóc',
    cardBadge: 'Hoàn thành phỏng vấn thực tế',
    cardQ1: 'Câu trả lời đầu tiên',
    cardFollowup: 'Câu hỏi tiếp theo',
    cardTipLabel: 'Mẫu câu tiếng Hàn thực tế',
    cardTip: 'Tôi sẽ giao tiếp ấm áp với người cao tuổi và tuân thủ quy tắc an toàn để chăm sóc tận tâm.',
    notice: 'Bản trải nghiệm | Dự kiến ra mắt tháng 2/2027'
  }),
  zh: Object.freeze({
    htmlLang: 'zh-Hans',
    lobbyLink: '职场大厅',
    langLabel: '选择语言',
    title: '先在三位面试官面前试着回答看看。',
    intro: '请用语音或文字回答申请照护师的原因。听完第一段回答后，面试官会再追问一个问题。',
    exampleLabel: '试着用韩语这样回答',
    saveRecord: '保存面试记录',
    shareRecord: '立即分享卡片',
    recordSaved: '已保存面试记录卡片',
    recordShared: '已分享面试记录卡片',
    recordSavedCopied: '已保存卡片并复制链接',
    recordShareError: '暂时无法分享，请再试一次',
    reserve: '预约2027年2月正式上线',
    backLobby: '返回职场实景VR大厅',
    cardTitle: '照护师实景面试记录',
    cardBadge: '实景面试完成',
    cardQ1: '首轮回答记录',
    cardFollowup: '面试官追问',
    cardTipLabel: '现场韩语表达',
    cardTip: '我会与长辈温暖沟通，遵守安全规范，认真细致地照顾好每一位老人。',
    notice: '体验预览 | 预计2027年2月正式上线'
  }),
  uz: Object.freeze({
    htmlLang: 'uz',
    lobbyLink: 'Ish lobbisi',
    langLabel: 'Tilni tanlash',
    title: 'Avval uch nafar suhbatdosh oldida javob berib koʻring.',
    intro: 'Parvarishchi lavozimiga ariza topshirish sababini ovoz yoki matn bilan ayting. Birinchi javobingizdan keyin suhbatdosh yana bitta savol beradi.',
    exampleLabel: 'Koreys tilida shunday javob berib koʻring',
    saveRecord: 'Suhbat kartasini saqlash',
    shareRecord: 'Kartani ulashish',
    recordSaved: 'Suhbat kartasi rasm sifatida saqlandi',
    recordShared: 'Suhbat kartasi ulashildi',
    recordSavedCopied: 'Karta saqlandi va havola nusxalandi',
    recordShareError: 'Ulashib boʻlmadi. Qayta bosing',
    reserve: '2027-yil fevral ochilishiga yozilish',
    backLobby: 'VR ish lobbisiga qaytish',
    cardTitle: 'Parvarishchi amaliy suhbat yozuvi',
    cardBadge: 'Amaliy suhbat yakunlandi',
    cardQ1: 'Birinchi javob',
    cardFollowup: 'Keyingi savol',
    cardTipLabel: 'Ish joyi koreyscha iborasi',
    cardTip: 'Keksalarga mehr bilan munosabatda boʻlib, xavfsizlik qoidalariga amal qilgan holda sidqidildan gʻamxoʻrlik qilaman.',
    notice: 'Sinov versiyasi | 2027-yil fevralda rasmiy ochiladi'
  })
});

export const QUESTION_HINTS = Object.freeze({
  '요양보호사로 지원한 이유를 말씀해 주세요.': Object.freeze({
    tr: Object.freeze({
      mn: 'Асрагчаар ажилд орохоор өргөдөл гаргасан шалтгаанаа хэлнэ үү.',
      en: 'Please tell us why you applied to work as a care worker.',
      vi: 'Hãy cho biết lý do bạn ứng tuyển vị trí nhân viên chăm sóc.',
      zh: '请说说您申请做照护师的原因。',
      uz: 'Parvarishchi lavozimiga nima uchun ariza topshirganingizni aytib bering.'
    }),
    exampleKo: '어르신들과 따뜻하게 소통하며 도움이 되는 일을 하고 싶어 요양보호사에 지원했습니다.',
    exampleTr: Object.freeze({
      mn: 'Ахмадуудтай дулаан харилцаж туслах ажил хийхийг хүссэн тул асрагчаар өргөдөл өгсөн.',
      en: 'I applied as a care worker because I want to communicate warmly with older adults and help them.',
      vi: 'Tôi ứng tuyển nhân viên chăm sóc vì muốn giao tiếp ấm áp và giúp đỡ người cao tuổi.',
      zh: '我想和长辈们温暖地沟通，做对他们有帮助的工作，所以申请了照护师。',
      uz: 'Keksalar bilan mehr bilan muloqot qilib, ularga foydali ish qilishni istaganim uchun parvarishchi lavozimiga ariza topshirdim.'
    })
  }),
  '그 경험에서 직접 맡았던 일과 그 결과를 구체적으로 말씀해 주세요.': Object.freeze({
    tr: Object.freeze({
      mn: 'Тэр туршлага дээр өөрөө хариуцсан ажил болон үр дүнгээ тодорхой ярина уу.',
      en: 'Please describe specifically what you handled in that experience and the result.',
      vi: 'Hãy kể cụ thể công việc bạn trực tiếp đảm nhận trong trải nghiệm đó và kết quả đạt được.',
      zh: '请具体说说您在那段经历中亲自负责的工作以及结果。',
      uz: 'Oʻsha tajribada oʻzingiz bajargan ishlar va ularning natijasi haqida aniq gapirib bering.'
    }),
    exampleKo: '식사와 이동을 도우며 어르신 상태를 매일 기록해 안전하게 돌본 경험이 있습니다.',
    exampleTr: Object.freeze({
      mn: 'Хооллолт, шилжилт хөдөлгөөнд тусалж, биеийн байдлыг өдөр бүр тэмдэглэн аюулгүй асарсан туршлагатай.',
      en: 'I helped with meals and mobility and logged their condition daily to care for them safely.',
      vi: 'Tôi từng hỗ trợ ăn uống, di chuyển và ghi chép tình trạng hằng ngày để chăm sóc an toàn.',
      zh: '我曾协助老人用餐和移动，每天记录他们的身体状况，安全地照顾他们。',
      uz: 'Ovqatlanish va harakatlanishda yordam berib, keksalarning holatini har kuni qayd etgan holda ularni xavfsiz parvarish qilganman.'
    })
  }),
  '현장에 투입되기 전에 무엇을 어떻게 준비하실 겁니까.': Object.freeze({
    tr: Object.freeze({
      mn: 'Ажлын талбарт гарахаасаа өмнө юуг хэрхэн бэлдэх вэ?',
      en: 'What will you prepare, and how, before stepping into the workplace?',
      vi: 'Trước khi vào làm thực tế, bạn sẽ chuẩn bị những gì và như thế nào?',
      zh: '正式上岗前，您打算准备什么，又会怎样准备？',
      uz: 'Ishga kirishishdan oldin nimani va qanday tayyorlaysiz?'
    }),
    exampleKo: '현장 한국어 표현과 안전 수칙을 미리 익히고, 기본 돌봄 절차를 반복 연습하겠습니다.',
    exampleTr: Object.freeze({
      mn: 'Ажлын байрны солонгос хэллэг, аюулгүй ажиллагааны дүрмийг урьдчилан сурч, үндсэн асаргаагаа давтан бэлдэнэ.',
      en: 'I will learn workplace Korean and safety rules in advance and practice core care routines repeatedly.',
      vi: 'Tôi sẽ học trước tiếng Hàn thực tế cùng quy tắc an toàn và luyện tập kỹ quy trình chăm sóc cơ bản.',
      zh: '我会提前熟悉现场韩语表达和安全规范，并反复练习基本的照护流程。',
      uz: 'Ish joyida kerak boʻladigan koreyscha iboralar va xavfsizlik qoidalarini oldindan oʻrganaman, asosiy parvarish tartiblarini qayta-qayta mashq qilaman.'
    })
  })
});

export function normalizeLang(value) {
  const v = String(value || '').trim().toLowerCase().slice(0, 2);
  return LANGS.includes(v) ? v : 'ko';
}

export function langFromSearch(search) {
  try {
    return normalizeLang(new URLSearchParams(String(search || '')).get('lang'));
  } catch {
    return 'ko';
  }
}

export function withLang(href, lang) {
  const code = normalizeLang(lang);
  const raw = String(href || '');
  const qAt = raw.indexOf('?');
  const base = qAt >= 0 ? raw.slice(0, qAt) : raw;
  const params = new URLSearchParams(qAt >= 0 ? raw.slice(qAt + 1) : '');
  if (code === 'ko') params.delete('lang');
  else params.set('lang', code);
  const q = params.toString();
  return `${base}${q ? `?${q}` : ''}`;
}

export function reserveHref(lang) {
  const code = normalizeLang(lang);
  return `/reserve/path/?from=path-care-interview&lang=${code === 'ko' ? 'ko' : 'en'}`;
}

export function questionHintView(questionText, lang) {
  const code = normalizeLang(lang);
  if (code === 'ko') return null;
  const q = String(questionText || '').trim();
  const hit = QUESTION_HINTS[q];
  if (!hit) return null;
  return {
    label: COPY[code].exampleLabel,
    questionTr: hit.tr[code] || '',
    exampleKo: hit.exampleKo,
    exampleTr: hit.exampleTr[code] || ''
  };
}

export function formatCardDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}.${m}.${day}`;
}

export function isoDate(date = new Date()) {
  return formatCardDate(date).replace(/\./g, '-');
}

export function recordCompletionStamp(jobId, meta = {}, storage = null) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store || !jobId) return null;
  try {
    const raw = store.getItem(STAMP_STORAGE_KEY);
    const data = raw ? JSON.parse(raw) : {};
    const next = data && typeof data === 'object' && !Array.isArray(data) ? { ...data } : {};
    next[jobId] = { doneAt: isoDate(), ...meta };
    store.setItem(STAMP_STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return null;
  }
}

function clipText(text, max = 96) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  const chars = [...s];
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : s;
}

export function buildInterviewRecordModel({ lang = 'ko', answerQuote = '', followupQuestion = '', date = new Date() } = {}) {
  const code = normalizeLang(lang);
  const t = COPY[code];
  const dateText = formatCardDate(date);
  const ymd = dateText.replace(/\./g, '');
  return {
    width: CARD_W,
    height: CARD_H,
    lang: code,
    pill: 'SYNK PATH',
    title: t.cardTitle,
    dateText,
    badge: t.cardBadge,
    filename: `synk-path-care-${ymd}.png`,
    blocks: [
      { label: t.cardQ1, body: answerQuote ? clipText(answerQuote, 120) : t.cardTip },
      { label: t.cardFollowup, body: followupQuestion ? clipText(followupQuestion, 120) : '현장에 투입되기 전에 무엇을 어떻게 준비하실 겁니까.' },
      { label: t.cardTipLabel, body: COPY.ko.cardTip, sub: code === 'ko' ? '' : t.cardTip }
    ],
    footer: ['실전 일터 체험 기록 | synk.im/path/vr/', t.notice]
  };
}

export function wrapLines(ctx, text, maxWidth, maxLines = 4) {
  const fits = (s) => ctx.measureText(s).width <= maxWidth;
  // A run without spaces (Chinese) wider than the line breaks by characters instead of being squeezed.
  const words = String(text || '').split(/\s+/).filter(Boolean).flatMap((w) => {
    if (fits(w)) return [w];
    const parts = [];
    let run = '';
    for (const ch of [...w]) {
      if (run && !fits(run + ch)) { parts.push(run); run = ch; } else run += ch;
    }
    if (run) parts.push(run);
    return parts;
  });
  if (!words.length) return [''];
  const lines = [];
  let cur = '';
  let truncated = false;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      cur = test;
    } else if (lines.length < maxLines - 1) {
      if (cur) lines.push(cur);
      cur = w;
    } else {
      truncated = true;
      break;
    }
  }
  if (cur) {
    if (truncated) {
      let trimmed = cur;
      while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
        trimmed = trimmed.slice(0, -1).trimEnd();
      }
      lines.push(`${trimmed}…`);
    } else {
      lines.push(cur);
    }
  }
  return lines.length ? lines : [''];
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function renderInterviewRecordCanvas(model, doc = document) {
  const canvas = doc.createElement('canvas');
  canvas.width = model.width;
  canvas.height = model.height;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, model.height);
  grad.addColorStop(0, '#181316');
  grad.addColorStop(1, '#261d22');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, model.width, model.height);

  // Subtle gold frame
  ctx.strokeStyle = 'rgba(232, 198, 128, 0.35)';
  ctx.lineWidth = 2;
  roundRect(ctx, 40, 40, model.width - 80, model.height - 80, 32);
  ctx.stroke();

  // Brand pill
  ctx.fillStyle = 'rgba(232, 198, 128, 0.14)';
  roundRect(ctx, 84, 88, 196, 48, 24);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232, 198, 128, 0.65)';
  ctx.stroke();
  ctx.fillStyle = '#e8c680';
  ctx.font = `700 20px ${CARD_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(model.pill, 182, 119, 170);

  // Date
  ctx.fillStyle = '#d9cdb8';
  ctx.font = '600 22px "DM Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(model.dateText, model.width - 84, 120, 260);

  // Title
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f6efe2';
  ctx.font = `800 50px ${CARD_FONT}`;
  ctx.fillText(model.title, 84, 214, model.width - 168);

  // Badge chip
  ctx.fillStyle = 'rgba(232, 198, 128, 0.18)';
  roundRect(ctx, 84, 246, 320, 50, 25);
  ctx.fill();
  ctx.fillStyle = '#f3dfb1';
  ctx.font = `700 22px ${CARD_FONT}`;
  ctx.fillText(model.badge, 112, 279, 270);

  // Content blocks
  let y = 344;
  for (const blk of model.blocks) {
    const h = blk.sub ? 256 : 216;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    roundRect(ctx, 84, y, model.width - 168, h, 24);
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 198, 128, 0.22)';
    ctx.stroke();

    ctx.fillStyle = '#e8c680';
    ctx.font = `700 22px ${CARD_FONT}`;
    ctx.fillText(blk.label, 120, y + 48, model.width - 240);

    ctx.fillStyle = '#f6efe2';
    ctx.font = `600 28px ${CARD_FONT}`;
    const lines = wrapLines(ctx, blk.body, model.width - 240, 3);
    lines.forEach((line, idx) => {
      ctx.fillText(line, 120, y + 98 + idx * 42, model.width - 240);
    });

    if (blk.sub) {
      ctx.fillStyle = '#c8d6d3';
      ctx.font = `500 22px ${CARD_FONT}`;
      const subLines = wrapLines(ctx, blk.sub, model.width - 240, 2);
      subLines.forEach((line, idx) => {
        ctx.fillText(line, 120, y + 190 + idx * 32, model.width - 240);
      });
    }
    y += h + 28;
  }

  // Footer
  ctx.strokeStyle = 'rgba(232, 198, 128, 0.25)';
  ctx.beginPath();
  ctx.moveTo(84, model.height - 150);
  ctx.lineTo(model.width - 84, model.height - 150);
  ctx.stroke();
  ctx.fillStyle = '#e8c680';
  ctx.font = `700 24px ${CARD_FONT}`;
  ctx.fillText(model.footer[0], 84, model.height - 106, model.width - 168);
  ctx.fillStyle = '#bdb2a0';
  ctx.font = `500 20px ${CARD_FONT}`;
  ctx.fillText(model.footer[1], 84, model.height - 70, model.width - 168);
  return canvas;
}

export async function shareInterviewRecord(model, shareUrl = '', { doc = document, nav = navigator, urlApi = URL } = {}) {
  try {
    await doc.fonts?.ready;
    const canvas = renderInterviewRecordCanvas(model, doc);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return { ok: false, mode: 'error' };
    if (typeof File === 'function' && nav && typeof nav.share === 'function' && typeof nav.canShare === 'function') {
      try {
        const file = new File([blob], model.filename, { type: 'image/png' });
        const payload = { files: [file], title: model.title, text: model.badge };
        if (shareUrl) payload.url = shareUrl;
        const shareData = nav.canShare(payload)
          ? payload
          : nav.canShare({ files: [file] })
            ? { files: [file] }
            : null;
        if (shareData) {
          await nav.share(shareData);
          return { ok: true, mode: 'file-share' };
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return { ok: false, mode: 'cancelled' };
      }
    }
    if (urlApi?.createObjectURL) {
      const href = urlApi.createObjectURL(blob);
      const a = doc.createElement('a');
      a.href = href;
      a.download = model.filename;
      a.style.display = 'none';
      doc.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => { try { urlApi.revokeObjectURL(href); } catch {} }, 1500);
    }
    let copied = false;
    if (shareUrl && nav?.clipboard?.writeText) {
      try { await nav.clipboard.writeText(shareUrl); copied = true; } catch { copied = false; }
    }
    return { ok: true, mode: copied ? 'download-and-copy' : 'download-only' };
  } catch {
    return { ok: false, mode: 'error' };
  }
}

export async function downloadInterviewRecord(model, { doc = document, urlApi = URL } = {}) {
  try {
    await doc.fonts?.ready;
    const canvas = renderInterviewRecordCanvas(model, doc);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return { ok: false, filename: model.filename };
    const href = urlApi.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = href;
    a.download = model.filename;
    a.style.display = 'none';
    doc.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => { try { urlApi.revokeObjectURL(href); } catch {} }, 1500);
    return { ok: true, filename: model.filename };
  } catch {
    return { ok: false, filename: model.filename };
  }
}

function mount() {
  let lang = langFromSearch(location.search);
  let lastQuestion = '';

  const elLobbyTop = document.getElementById('btn-back-lobby');
  const elLangSwitch = document.getElementById('lang-switch');
  const elTitle = document.getElementById('room-title');
  const elIntro = document.querySelector('.hero .intro');
  const elCaption = document.getElementById('question-caption');
  const elCaptionNative = document.getElementById('question-caption-native');
  const elAnswerHint = document.getElementById('answer-hint');
  const elHintLabel = document.getElementById('answer-hint-label');
  const elHintKo = document.getElementById('answer-hint-ko');
  const elHintNative = document.getElementById('answer-hint-native');
  const elAnswerLabel = document.getElementById('answer-label');
  const elSaveBtn = document.getElementById('btn-save-record');
  const elShareBtn = document.getElementById('btn-share-record');
  const elReserve = document.getElementById('btn-reserve-path');
  const elResultLobby = document.getElementById('btn-result-lobby');
  const elToast = document.getElementById('save-record-toast');

  const origTitleHtml = elTitle ? elTitle.innerHTML : '';
  const origIntroText = elIntro ? elIntro.textContent : '';

  function currentQuestionText() {
    const cap = (elCaption?.textContent || '').trim();
    if (cap) { lastQuestion = cap; return cap; }
    const lbl = (elAnswerLabel?.textContent || '').replace(/^질문\s*\u00b7\s*/, '').trim();
    if (QUESTION_HINTS[lbl]) { lastQuestion = lbl; return lbl; }
    return lastQuestion;
  }

  function syncQuestionHints() {
    const q = currentQuestionText();
    const view = questionHintView(q, lang);
    const activeCap = Boolean((elCaption?.textContent || '').trim());
    if (elCaptionNative) {
      elCaptionNative.textContent = activeCap && view ? view.questionTr : '';
      elCaptionNative.lang = activeCap && view ? COPY[lang].htmlLang : '';
      elCaptionNative.hidden = !(activeCap && view && view.questionTr);
    }
    const phase = document.body.dataset.phase || 'idle';
    const showDockHint = Boolean(view && ['listening', 'repair', 'question', 'followup'].includes(phase));
    if (elAnswerHint) {
      elAnswerHint.hidden = !showDockHint;
      if (showDockHint && view) {
        if (elHintLabel) elHintLabel.textContent = view.label;
        if (elHintKo) elHintKo.textContent = view.exampleKo;
        if (elHintNative) {
          elHintNative.textContent = view.exampleTr;
          elHintNative.lang = COPY[lang].htmlLang;
        }
      }
    }
  }

  const BOOTH_SESSION_KEY = 'synk-path-vr-booth';
  const BOOTH_HINT_LANG_KEYS = [
    'synk-path-airport-hint-lang',
    'synk-path-medical-hint-lang',
    'synk-path-kbeauty-hint-lang',
    'synk-path-cafe-hint-lang',
    'synk-path-startup-hint-lang'
  ];
  const boothKiosk = (() => {
    const sp = new URLSearchParams(location.search || '');
    const raw = String(sp.get('booth') || '').trim().toLowerCase();
    if (raw === '0' || raw === 'false' || raw === 'off') {
      try { sessionStorage.removeItem(BOOTH_SESSION_KEY); } catch {}
      return null;
    }
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(BOOTH_SESSION_KEY) || 'null'); } catch {}
    if (raw === '1' || raw === 'true' || raw === 'on') {
      const n = Number(sp.get('idle'));
      const idleSec = Number.isFinite(n) && n > 0 ? Math.min(300, Math.max(10, Math.round(n))) : 30;
      // Keep the kiosk's own language; a visitor arriving with ?lang= must not replace it.
      const baseLang = saved?.enabled && saved?.baseLang
        ? normalizeLang(saved.baseLang)
        : normalizeLang(sp.get('lang') || sp.get('hint') || 'ko');
      try { sessionStorage.setItem(BOOTH_SESSION_KEY, JSON.stringify({ enabled: true, idleSec, baseLang })); } catch {}
      return { enabled: true, idleSec, baseLang };
    }
    if (saved && saved.enabled) {
      const n = Number(saved.idleSec);
      return { enabled: true, idleSec: Number.isFinite(n) && n > 0 ? Math.min(300, Math.max(10, Math.round(n))) : 30, baseLang: normalizeLang(saved.baseLang || 'ko') };
    }
    return null;
  })();

  function lobbyHref(nextLang) {
    let out = withLang('/path/vr/', nextLang);
    if (boothKiosk?.enabled && !/(?:^|[?&])booth=/.test(out)) {
      const extra = boothKiosk.idleSec !== 30 ? `booth=1&idle=${boothKiosk.idleSec}` : 'booth=1';
      out = `${out}${out.includes('?') ? '&' : '?'}${extra}`;
    }
    return out;
  }

  if (boothKiosk?.enabled) {
    let boothIdleTimer = null;
    let lastMoveAt = 0;
    const isBusy = () => Boolean(
      document.body.dataset.phase === 'listening'
      || [...document.querySelectorAll('video')].some((v) => !v.paused && !v.ended && !v.loop)
    );
    const scheduleBoothReturn = () => {
      clearTimeout(boothIdleTimer);
      boothIdleTimer = setTimeout(() => {
        if (isBusy()) { scheduleBoothReturn(); return; }
        try {
          localStorage.removeItem(STAMP_STORAGE_KEY);
          localStorage.removeItem('synk-path-vr-practiced');
          localStorage.removeItem('synk-path-vr-daily');
          for (const key of BOOTH_HINT_LANG_KEYS) localStorage.removeItem(key);
        } catch {}
        const q = new URLSearchParams({ booth: '1', attract: '1' });
        if (boothKiosk.idleSec !== 30) q.set('idle', String(boothKiosk.idleSec));
        if (boothKiosk.baseLang && boothKiosk.baseLang !== 'ko') q.set('lang', boothKiosk.baseLang);
        location.replace(`/path/vr/?${q.toString()}`);
      }, boothKiosk.idleSec * 1000);
    };
    for (const ev of ['pointerdown', 'keydown', 'touchstart', 'wheel']) window.addEventListener(ev, scheduleBoothReturn, { passive: true });
    window.addEventListener('pointermove', () => {
      const now = Date.now();
      if (now - lastMoveAt < 1000) return;
      lastMoveAt = now;
      scheduleBoothReturn();
    }, { passive: true });
    scheduleBoothReturn();
  }

  function applyLang(next, { push = false } = {}) {
    lang = normalizeLang(next);
    const t = COPY[lang];
    document.documentElement.lang = t.htmlLang;
    if (push) {
      const url = new URL(location.href);
      if (lang === 'ko') url.searchParams.delete('lang');
      else url.searchParams.set('lang', lang);
      try { history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`); } catch {}
    }
    if (elLangSwitch) {
      elLangSwitch.setAttribute('aria-label', t.langLabel);
      elLangSwitch.querySelectorAll('[data-lang]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.lang === lang ? 'true' : 'false');
      });
    }
    if (elLobbyTop) {
      elLobbyTop.textContent = t.lobbyLink;
      elLobbyTop.setAttribute('href', lobbyHref(lang));
    }
    if (elTitle) {
      if (lang === 'ko') elTitle.innerHTML = origTitleHtml;
      else elTitle.textContent = t.title;
    }
    if (elIntro) elIntro.textContent = lang === 'ko' ? origIntroText : t.intro;
    if (elSaveBtn) elSaveBtn.textContent = t.saveRecord;
    if (elShareBtn) elShareBtn.textContent = t.shareRecord;
    if (elReserve) {
      elReserve.textContent = t.reserve;
      elReserve.setAttribute('href', reserveHref(lang));
    }
    if (elResultLobby) {
      elResultLobby.textContent = t.backLobby;
      elResultLobby.setAttribute('href', lobbyHref(lang));
    }
    syncQuestionHints();
  }

  function readBranchSummary() {
    const box = document.getElementById('branch-result');
    const answerQuote = box?.querySelector('.answer dd')?.textContent?.replace(/^[“"]|[”"]$/g, '') || '';
    const followupQuestion = box?.querySelector('.followup dd')?.textContent?.replace(/^[“"]|[”"]$/g, '') || '';
    return { answerQuote, followupQuestion };
  }

  if (elLangSwitch) {
    elLangSwitch.querySelectorAll('[data-lang]').forEach((btn) => {
      btn.addEventListener('click', () => applyLang(btn.dataset.lang, { push: true }));
    });
  }

  if (elSaveBtn) {
    elSaveBtn.addEventListener('click', async () => {
      const summary = readBranchSummary();
      const model = buildInterviewRecordModel({ lang, ...summary, date: new Date() });
      const res = await downloadInterviewRecord(model);
      if (res.ok && elToast) {
        elToast.textContent = COPY[lang].recordSaved;
        elToast.hidden = false;
        setTimeout(() => { elToast.hidden = true; }, 2800);
      }
    });
  }

  if (elShareBtn) {
    let sharing = false;
    elShareBtn.addEventListener('click', async () => {
      if (sharing) return;
      sharing = true;
      elShareBtn.disabled = true;
      try {
        const summary = readBranchSummary();
        const model = buildInterviewRecordModel({ lang, ...summary, date: new Date() });
        const shareUrl = 'https://synk.im/path/interview/film/rehearsal.html' + (lang !== 'ko' ? '?lang=' + lang : '');
        const res = await shareInterviewRecord(model, shareUrl);
        if (elToast) {
          if (res.ok) {
            elToast.textContent = res.mode === 'file-share'
              ? COPY[lang].recordShared
              : res.mode === 'download-and-copy'
                ? COPY[lang].recordSavedCopied
                : COPY[lang].recordSaved;
            elToast.hidden = false;
            setTimeout(() => { elToast.hidden = true; }, 2800);
          } else if (res.mode !== 'cancelled') {
            elToast.textContent = COPY[lang].recordShareError;
            elToast.hidden = false;
            setTimeout(() => { elToast.hidden = true; }, 2800);
          }
        }
      } finally {
        sharing = false;
        elShareBtn.disabled = false;
      }
    });
  }

  let stamped = false;
  const bodyObserver = new MutationObserver(() => {
    syncQuestionHints();
    if (document.body.dataset.phase === 'complete' && !stamped) {
      stamped = true;
      const summary = readBranchSummary();
      recordCompletionStamp('care', { followup: summary.followupQuestion });
    } else if (document.body.dataset.phase !== 'complete') {
      stamped = false;
    }
  });
  bodyObserver.observe(document.body, { attributes: true, attributeFilter: ['data-phase'] });

  if (elCaption) {
    const capObserver = new MutationObserver(syncQuestionHints);
    capObserver.observe(elCaption, { childList: true, characterData: true, subtree: true });
  }
  if (elAnswerLabel) {
    const lblObserver = new MutationObserver(syncQuestionHints);
    lblObserver.observe(elAnswerLabel, { childList: true, characterData: true, subtree: true });
  }

  applyLang(lang);
}

if (typeof document !== 'undefined' && typeof location !== 'undefined') mount();
