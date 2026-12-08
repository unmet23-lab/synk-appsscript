// Today's 5-minute shift mission and the 7-day Korean shift streak card.
// One live workplace rotates every day; three short steps (shadow 3 phrases, 3 blind listening
// questions, one live shift) fill a browser-local streak calendar. Nothing is sent to any server:
// the record lives only in localStorage on this device and the 1080x1350 card is drawn locally.
import { COPY, pickLang, withLang, CARDS } from './copy.mjs?v=6';
import { PHRASES } from './phrases_data.mjs?v=6';
import { drawQrToCanvas } from './qr_svg.mjs?v=6';
import { roundRect, fitFont, fitWrappedLines, isoStamp, canvasToPngBlob } from './canvas_text.mjs?v=6';

export const DAILY_STORAGE_KEY = 'synk-path-vr-daily';
export const DAILY_WORKPLACES = Object.freeze(['hotel', 'trade', 'medical', 'kbeauty', 'cafe', 'startup', 'airport']);
export const DAILY_STEPS = Object.freeze(['phrases', 'quiz', 'shift']);
export const DAILY_QUIZ_TARGET = 3;
export const DAILY_CARD_W = 1080;
export const DAILY_CARD_H = 1350;
const KEEP_DAYS = 21;
const DAY_MS = 86400000;

const FONT = "SUIT, 'Apple SD Gothic Neo', 'Noto Sans KR', 'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC', sans-serif";
const LATIN = "InterTight, SUIT, 'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC', sans-serif";

export const DAILY_COPY = Object.freeze({
  ko: {
    eyebrow: '매일 5분 실전 루틴',
    title: '오늘의 5분 출근 미션',
    sub: '매일 바뀌는 일터 한 곳을 5분만 연습하고 7일 연속 출근 달력을 채워 보세요. 기록은 이 기기에만 남습니다.',
    streakBadge: '연속 출근 {n}일 / 7일',
    todayJobLabel: '오늘의 일터',
    step1Title: '1. 오늘의 표현 3문장 따라 말하기',
    step1Btn: '0.8배속 연습 열기',
    step2Title: '2. 블라인드 듣기 퀴즈 3문항 풀기',
    step2Btn: '듣기 퀴즈 열기',
    step3Title: '3. 오늘의 실사 일터 1곳 체험하기',
    step3Btn: '오늘의 일터 열기',
    stepDone: '완료',
    stepTodo: '도전 전',
    dayPrefix: '{d}일차',
    calendarLabel: '7일 연속 출근 달력',
    saveCardBtn: '출근 인증 카드 저장',
    shareCardBtn: '출근 인증 카드 공유',
    savedToast: '오늘의 한국어 출근 인증 카드를 저장했습니다',
    sharedToast: '오늘의 한국어 출근 인증 카드를 공유했습니다',
    savedCopiedToast: '출근 인증 카드를 저장하고 주소를 복사했습니다',
    cardTitle: '나의 한국어 출근 인증 카드',
    cardFullTitle: '7일 연속 한국어 출근 완주 카드',
    cardSub: '매일 5분 실사 일터 한국어 루틴',
    cardStreakLine: '연속 출근 {n}일',
    cardTodayLine: '오늘 미션 {done} / 3 완료',
    cardFooter: '매일 5분 실전 루틴 | synk.im/path/vr/'
  },
  mn: {
    eyebrow: 'Өдөр бүр 5 минутын бодит дадлага',
    title: 'Өнөөдрийн 5 минутын ажилд гарах даалгавар',
    sub: 'Өдөр бүр солигдох нэг ажлын байрыг 5 минут дадлагажуулж, 7 өдрийн тасралтгүй ажилд гарах хуанлигаа дүүргээрэй. Тэмдэглэл зөвхөн энэ төхөөрөмжид үлдэнэ.',
    streakBadge: 'Тасралтгүй {n} өдөр / 7 өдөр',
    todayJobLabel: 'Өнөөдрийн ажлын байр',
    step1Title: '1. Өнөөдрийн 3 хэллэгийг дагаж хэлэх',
    step1Btn: '0.8 хурдаар дадлага нээх',
    step2Title: '2. Хадмалгүй сонсголын 3 асуулт',
    step2Btn: 'Сонсголын асуулт нээх',
    step3Title: '3. Өнөөдрийн бодит ажлын байрыг турших',
    step3Btn: 'Өнөөдрийн ажлын байр нээх',
    stepDone: 'Дууссан',
    stepTodo: 'Эхлээгүй',
    dayPrefix: '{d}-р өдөр',
    calendarLabel: '7 өдрийн тасралтгүй ажилд гарах хуанли',
    saveCardBtn: 'Ажилд гарсан карт хадгалах',
    shareCardBtn: 'Ажилд гарсан карт хуваалцах',
    savedToast: 'Өнөөдрийн солонгос хэлний ажилд гарсан картыг хадгаллаа',
    sharedToast: 'Өнөөдрийн солонгос хэлний ажилд гарсан картыг хуваалцлаа',
    savedCopiedToast: 'Ажлын картыг хадгалж, холбоосыг хууллаа',
    cardTitle: 'Миний солонгос хэлний ажилд гарсан карт',
    cardFullTitle: '7 өдөр тасралтгүй ажилд гарсан карт',
    cardSub: 'Өдөр бүр 5 минут бодит ажлын байрны солонгос хэл',
    cardStreakLine: 'Тасралтгүй {n} өдөр',
    cardTodayLine: 'Өнөөдрийн даалгавар {done} / 3',
    cardFooter: 'Өдөр бүр 5 минутын дадлага | synk.im/path/vr/'
  },
  en: {
    eyebrow: 'Daily 5-minute real-work routine',
    title: "Today's 5-Minute Shift Mission",
    sub: 'Practice one workplace that changes every day for just 5 minutes and fill your 7-day shift calendar. Your record stays on this device only.',
    streakBadge: '{n} / 7 days in a row',
    todayJobLabel: "Today's workplace",
    step1Title: '1. Shadow 3 phrases of the day',
    step1Btn: 'Open 0.8x practice',
    step2Title: '2. Answer 3 blind listening questions',
    step2Btn: 'Open listening quiz',
    step3Title: "3. Try today's live workplace",
    step3Btn: "Open today's workplace",
    stepDone: 'Done',
    stepTodo: 'Not started',
    dayPrefix: 'Day {d}',
    calendarLabel: '7-day shift calendar',
    saveCardBtn: 'Save shift card',
    shareCardBtn: 'Share shift card',
    savedToast: "Saved today's Korean shift card",
    sharedToast: "Shared today's Korean shift card",
    savedCopiedToast: 'Saved your shift card and copied the link',
    cardTitle: 'My Korean Shift Card',
    cardFullTitle: '7-Day Korean Shift Streak Card',
    cardSub: 'A daily 5-minute Korean routine in live workplaces',
    cardStreakLine: '{n}-day streak',
    cardTodayLine: 'Today {done} / 3 done',
    cardFooter: 'Daily 5-minute routine | synk.im/path/vr/'
  },
  vi: {
    eyebrow: 'Thói quen thực hành 5 phút mỗi ngày',
    title: 'Nhiệm vụ đi làm 5 phút hôm nay',
    sub: 'Mỗi ngày luyện một nơi làm việc khác nhau chỉ trong 5 phút và lấp đầy lịch đi làm 7 ngày liên tiếp. Dữ liệu chỉ lưu trên thiết bị này.',
    streakBadge: 'Đi làm liên tiếp {n} / 7 ngày',
    todayJobLabel: 'Nơi làm việc hôm nay',
    step1Title: '1. Nói theo 3 câu của hôm nay',
    step1Btn: 'Mở luyện tốc độ 0.8x',
    step2Title: '2. Làm 3 câu đố nghe không phụ đề',
    step2Btn: 'Mở câu đố nghe',
    step3Title: '3. Trải nghiệm nơi làm việc thực cảnh hôm nay',
    step3Btn: 'Mở nơi làm việc hôm nay',
    stepDone: 'Xong',
    stepTodo: 'Chưa làm',
    dayPrefix: 'Ngày {d}',
    calendarLabel: 'Lịch đi làm 7 ngày liên tiếp',
    saveCardBtn: 'Lưu thẻ đi làm',
    shareCardBtn: 'Chia sẻ thẻ đi làm',
    savedToast: 'Đã lưu thẻ đi làm tiếng Hàn hôm nay',
    sharedToast: 'Đã chia sẻ thẻ đi làm tiếng Hàn hôm nay',
    savedCopiedToast: 'Đã lưu thẻ đi làm và sao chép liên kết',
    cardTitle: 'Thẻ đi làm tiếng Hàn của tôi',
    cardFullTitle: 'Thẻ hoàn thành 7 ngày đi làm liên tiếp',
    cardSub: 'Thói quen tiếng Hàn 5 phút mỗi ngày tại nơi làm việc thực cảnh',
    cardStreakLine: 'Liên tiếp {n} ngày',
    cardTodayLine: 'Hôm nay xong {done} / 3',
    cardFooter: 'Thói quen 5 phút mỗi ngày | synk.im/path/vr/'
  },
  zh: {
    eyebrow: '每天 5 分钟实战练习',
    title: '今日 5 分钟上班任务',
    sub: '每天换一个职场，只练 5 分钟，填满 7 天连续上班日历。记录只保存在这台设备上。',
    streakBadge: '连续上班 {n} 天 / 7 天',
    todayJobLabel: '今日职场',
    step1Title: '1. 跟读今日 3 句表达',
    step1Btn: '打开 0.8 倍速练习',
    step2Title: '2. 完成 3 道无字幕听力题',
    step2Btn: '打开听力测验',
    step3Title: '3. 体验 1 个今日实景职场',
    step3Btn: '打开今日职场',
    stepDone: '已完成',
    stepTodo: '未开始',
    dayPrefix: '第 {d} 天',
    calendarLabel: '7 天连续上班日历',
    saveCardBtn: '保存上班打卡卡片',
    shareCardBtn: '分享上班打卡卡片',
    savedToast: '已保存今日韩语上班打卡卡片',
    sharedToast: '已分享今日韩语上班打卡卡片',
    savedCopiedToast: '已保存上班卡片并复制链接',
    cardTitle: '我的韩语上班打卡卡片',
    cardFullTitle: '连续 7 天韩语上班完成卡',
    cardSub: '每天 5 分钟实景职场韩语练习',
    cardStreakLine: '连续上班 {n} 天',
    cardTodayLine: '今日完成 {done} / 3',
    cardFooter: '每天 5 分钟实战练习 | synk.im/path/vr/'
  },
  uz: {
    eyebrow: 'Har kuni 5 daqiqalik amaliy mashq',
    title: 'Bugungi 5 daqiqalik ishga chiqish vazifasi',
    sub: 'Har kuni almashadigan bitta ish joyini atigi 5 daqiqa mashq qiling va 7 kunlik ketma-ket ishga chiqish taqvimini toʻldiring. Maʼlumotlar faqat shu qurilmada saqlanadi.',
    streakBadge: 'Ketma-ket {n} kun / 7 kun',
    todayJobLabel: 'Bugungi ish joyi',
    step1Title: '1. Bugungi 3 iborani takrorlang',
    step1Btn: '0.8x mashqni ochish',
    step2Title: '2. Subtitrsiz tinglash boʻyicha 3 savol',
    step2Btn: 'Tinglash testini ochish',
    step3Title: '3. Bugungi jonli ish joyini sinab koʻring',
    step3Btn: 'Bugungi ish joyini ochish',
    stepDone: 'Bajarildi',
    stepTodo: 'Boshlanmagan',
    dayPrefix: '{d}-kun',
    calendarLabel: '7 kunlik ketma-ket ishga chiqish taqvimi',
    saveCardBtn: 'Ishga chiqish kartasini saqlash',
    shareCardBtn: 'Ishga chiqish kartasini ulashish',
    savedToast: 'Bugungi koreys tili ishga chiqish kartasi saqlandi',
    sharedToast: 'Bugungi koreys tili ishga chiqish kartasi ulashildi',
    savedCopiedToast: 'Karta saqlandi va havola nusxalandi',
    cardTitle: 'Mening koreys tili ishga chiqish kartam',
    cardFullTitle: '7 kun ketma-ket ishga chiqish kartasi',
    cardSub: 'Har kuni 5 daqiqa jonli ish joyida koreys tili',
    cardStreakLine: 'Ketma-ket {n} kun',
    cardTodayLine: 'Bugun {done} / 3 bajarildi',
    cardFooter: 'Har kuni 5 daqiqalik mashq | synk.im/path/vr/'
  }
});

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatLocalDateKey(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function isDateKey(v) {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

// Whole days since 1970-01-01 for a 'YYYY-MM-DD' key, independent of the device time zone.
export function dayNumber(dateKey) {
  if (!isDateKey(dateKey)) return NaN;
  const [y, m, d] = dateKey.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

function keyFromDayNumber(n) {
  const d = new Date(n * DAY_MS);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function shiftDateKey(dateKey, deltaDays) {
  return keyFromDayNumber(dayNumber(dateKey) + deltaDays);
}

// Same day always gives the same workplace; the next day moves on to the next one in the list.
export function pickDailyWorkplace(dateKey = formatLocalDateKey()) {
  const n = dayNumber(isDateKey(dateKey) ? dateKey : formatLocalDateKey());
  const idx = ((n % DAILY_WORKPLACES.length) + DAILY_WORKPLACES.length) % DAILY_WORKPLACES.length;
  return DAILY_WORKPLACES[idx];
}

export function dailyPhraseIds(workplace) {
  return PHRASES.filter((p) => p.workplace === workplace).map((p) => p.id);
}

function resolveStore(storage) {
  return storage || (typeof localStorage !== 'undefined' ? localStorage : null);
}

function emptyState() {
  return { days: {}, completedDates: [] };
}

function cleanDay(dateKey, entry) {
  const src = entry && typeof entry === 'object' && !Array.isArray(entry) ? entry : {};
  const workplace = DAILY_WORKPLACES.includes(src.workplace) ? src.workplace : pickDailyWorkplace(dateKey);
  const valid = new Set(dailyPhraseIds(workplace));
  const plays = Array.isArray(src.plays) ? [...new Set(src.plays.filter((id) => valid.has(id)))] : [];
  const quizCount = Number.isFinite(Number(src.quizCount)) ? Math.max(0, Math.floor(Number(src.quizCount))) : 0;
  return {
    workplace,
    phrases: src.phrases === true,
    quiz: src.quiz === true,
    shift: src.shift === true,
    quizCount,
    plays,
  };
}

export function readDailyState(storage = null) {
  const store = resolveStore(storage);
  if (!store) return emptyState();
  try {
    const raw = store.getItem(DAILY_STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return emptyState();
    const days = {};
    if (parsed.days && typeof parsed.days === 'object' && !Array.isArray(parsed.days)) {
      for (const [key, entry] of Object.entries(parsed.days)) {
        if (isDateKey(key)) days[key] = cleanDay(key, entry);
      }
    }
    const completedDates = Array.isArray(parsed.completedDates)
      ? [...new Set(parsed.completedDates.filter(isDateKey))].sort()
      : [];
    return { days, completedDates };
  } catch {
    return emptyState();
  }
}

export function writeDailyState(state, storage = null) {
  const store = resolveStore(storage);
  if (!store) return false;
  try {
    const days = state?.days && typeof state.days === 'object' ? state.days : {};
    const keys = Object.keys(days).filter(isDateKey).sort();
    const latest = keys.length ? dayNumber(keys[keys.length - 1]) : 0;
    const keptDays = {};
    for (const key of keys) {
      if (latest - dayNumber(key) < KEEP_DAYS) keptDays[key] = days[key];
    }
    const completed = Array.isArray(state?.completedDates)
      ? [...new Set(state.completedDates.filter(isDateKey))].sort().slice(-60)
      : [];
    store.setItem(DAILY_STORAGE_KEY, JSON.stringify({ days: keptDays, completedDates: completed }));
    return true;
  } catch {
    return false;
  }
}

// Consecutive completed days ending today, or ending yesterday while today is still open.
export function computeStreak(completedDates = [], todayKey = formatLocalDateKey()) {
  const set = new Set((Array.isArray(completedDates) ? completedDates : []).filter(isDateKey));
  if (!isDateKey(todayKey)) return 0;
  let cursor = dayNumber(todayKey);
  if (!set.has(keyFromDayNumber(cursor))) cursor -= 1;
  let streak = 0;
  while (set.has(keyFromDayNumber(cursor))) {
    streak += 1;
    cursor -= 1;
  }
  return streak;
}

function summarize(state, dateKey) {
  const day = state.days[dateKey] || cleanDay(dateKey, null);
  const steps = { phrases: day.phrases, quiz: day.quiz, shift: day.shift };
  const doneCount = DAILY_STEPS.filter((k) => steps[k]).length;
  const streak = computeStreak(state.completedDates, dateKey);
  return {
    dateKey,
    workplace: day.workplace,
    phraseIds: dailyPhraseIds(day.workplace),
    steps,
    doneCount,
    allDone: doneCount === DAILY_STEPS.length,
    quizCount: day.quizCount,
    plays: day.plays,
    streak,
    calendarActive: Math.min(7, streak),
    canSave: doneCount >= 1 || streak >= 1,
  };
}

export function dailySummary({ dateKey = formatLocalDateKey(), storage = null } = {}) {
  return summarize(readDailyState(storage), dateKey);
}

function updateDay(dateKey, storage, mutate) {
  const state = readDailyState(storage);
  const day = state.days[dateKey] || cleanDay(dateKey, null);
  mutate(day);
  if (DAILY_STEPS.every((k) => day[k]) && !state.completedDates.includes(dateKey)) {
    state.completedDates = [...state.completedDates, dateKey].sort();
  }
  state.days[dateKey] = day;
  writeDailyState(state, storage);
  return summarize(state, dateKey);
}

export function markDailyStep(stepKey, { dateKey = formatLocalDateKey(), storage = null, workplace = null } = {}) {
  if (!DAILY_STEPS.includes(stepKey)) return dailySummary({ dateKey, storage });
  return updateDay(dateKey, storage, (day) => {
    if (workplace && DAILY_WORKPLACES.includes(workplace) && !day.phrases && !day.quiz && !day.shift) {
      day.workplace = workplace;
    }
    day[stepKey] = true;
  });
}

// A heard or shadowed phrase of today's workplace counts toward step 1; all three complete it.
export function recordDailyPhrasePlay(phraseId, { dateKey = formatLocalDateKey(), storage = null } = {}) {
  const current = dailySummary({ dateKey, storage });
  if (!current.phraseIds.includes(phraseId)) return current;
  return updateDay(dateKey, storage, (day) => {
    if (!day.plays.includes(phraseId)) day.plays = [...day.plays, phraseId];
    if (dailyPhraseIds(day.workplace).every((id) => day.plays.includes(id))) day.phrases = true;
  });
}

// Every answered blind listening question counts; the third one completes step 2.
export function recordDailyQuizAnswer({ dateKey = formatLocalDateKey(), storage = null } = {}) {
  return updateDay(dateKey, storage, (day) => {
    day.quizCount += 1;
    if (day.quizCount >= DAILY_QUIZ_TARGET) day.quiz = true;
  });
}

// Reads the other local records (practiced phrases and passport stamps) and ticks steps 1 and 3.
// Only phrases spoken on this date count: a workplace that comes back a week later starts step 1 fresh.
export function syncDailyAuto({ dateKey = formatLocalDateKey(), storage = null, stamps = {}, practiced = {} } = {}) {
  const current = dailySummary({ dateKey, storage });
  const phrasesReady = current.phraseIds.length > 0 && current.phraseIds.every((id) => practiced?.[id]?.at === dateKey);
  const shiftReady = stamps?.[current.workplace]?.doneAt === dateKey;
  const needPhrases = phrasesReady && !current.steps.phrases;
  const needShift = shiftReady && !current.steps.shift;
  if (!needPhrases && !needShift) return current;
  return updateDay(dateKey, storage, (day) => {
    if (needPhrases) day.phrases = true;
    if (needShift) day.shift = true;
  });
}

export function dailyLobbyUrl(lang) {
  const l = pickLang(lang);
  return l === 'ko' ? 'https://synk.im/path/vr/#daily-mission' : `https://synk.im/path/vr/?lang=${l}#daily-mission`;
}

export function dailyWorkplaceHref(workplace, lang) {
  const card = CARDS.find((c) => c.id === workplace);
  return card ? withLang(card.href, lang) : '/path/vr/';
}

export function buildDailyCardModel({ summary, lang = 'ko', date = new Date() } = {}) {
  const code = pickLang(lang);
  const dc = DAILY_COPY[code];
  const hub = COPY[code];
  const s = summary || dailySummary({ dateKey: formatLocalDateKey(date) });
  const full = s.streak >= 7;
  const stepTitles = [dc.step1Title, dc.step2Title, dc.step3Title];
  return {
    width: DAILY_CARD_W,
    height: DAILY_CARD_H,
    lang: code,
    filename: `synk-path-streak-${isoStamp(date)}.png`,
    canSave: Boolean(s.canSave),
    title: full ? dc.cardFullTitle : dc.cardTitle,
    sub: dc.cardSub,
    streak: s.streak,
    // Day one has no streak yet, so the card shows today's progress instead of a zero-day streak.
    streakLine: s.streak > 0
      ? dc.cardStreakLine.replace('{n}', String(s.streak))
      : dc.cardTodayLine.replace('{done}', String(DAILY_STEPS.filter((key) => s.steps?.[key]).length)),
    calendarLabel: dc.calendarLabel,
    calendar: Array.from({ length: 7 }, (_, i) => ({
      label: dc.dayPrefix.replace('{d}', String(i + 1)),
      active: i < s.calendarActive,
    })),
    workplaceLabel: dc.todayJobLabel,
    workplaceTitle: hub.cards[s.workplace]?.title || s.workplace,
    workplacePlace: hub.cards[s.workplace]?.place || '',
    steps: DAILY_STEPS.map((key, i) => ({
      key,
      title: stepTitles[i],
      done: Boolean(s.steps?.[key]),
      status: s.steps?.[key] ? dc.stepDone : dc.stepTodo,
    })),
    dateLabel: s.dateKey || formatLocalDateKey(date),
    footer: dc.cardFooter,
    qrUrl: dailyLobbyUrl(code),
  };
}

function drawCheck(ctx, cx, cy, size, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(3, size * 0.16);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.32, cy + size * 0.02);
  ctx.lineTo(cx - size * 0.08, cy + size * 0.26);
  ctx.lineTo(cx + size * 0.34, cy - size * 0.24);
  ctx.stroke();
  ctx.restore();
}

export function renderDailyCardCanvas(model, doc = globalThis.document) {
  const canvas = doc.createElement('canvas');
  canvas.width = model.width;
  canvas.height = model.height;
  const ctx = canvas.getContext('2d');
  const W = model.width;
  const H = model.height;
  const L = 80;
  const innerW = W - L * 2;

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0b0b0b');
  bg.addColorStop(1, '#0a0a0a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.78, 120, 30, W * 0.78, 120, 560);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.06)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 620);
  roundRect(ctx, 32, 32, W - 64, H - 64, 30);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#fed027';
  ctx.font = `700 26px ${LATIN}`;
  ctx.fillText('SYNK PATH', L, 112);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#a8a8a8';
  ctx.font = `600 24px ${LATIN}`;
  ctx.fillText(model.dateLabel, W - L, 112);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#ffffff';
  const titleFit = fitWrappedLines(ctx, model.title, 800, 62, 38, FONT, innerW, 2);
  let y = 196;
  for (const line of titleFit.lines) {
    ctx.font = `800 ${titleFit.px}px ${FONT}`;
    ctx.fillText(line, L, y);
    y += Math.round(titleFit.px * 1.24);
  }
  ctx.fillStyle = '#d4d4d4';
  const subFit = fitWrappedLines(ctx, model.sub, 500, 28, 20, FONT, innerW, 2);
  y += 2;
  for (const line of subFit.lines) {
    ctx.font = `500 ${subFit.px}px ${FONT}`;
    ctx.fillText(line, L, y);
    y += Math.round(subFit.px * 1.4);
  }

  // Streak headline
  y = Math.max(y + 34, 340);
  roundRect(ctx, L, y, innerW, 96, 26);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#fed027';
  fitFont(ctx, model.streakLine, 800, 50, 30, FONT, innerW - 56);
  ctx.fillText(model.streakLine, L + 28, y + 64);

  // 7-day calendar
  y += 150;
  ctx.fillStyle = '#ffffff';
  fitFont(ctx, model.calendarLabel, 700, 24, 18, FONT, innerW);
  ctx.fillText(model.calendarLabel, L, y);
  y += 26;
  const cellGap = 14;
  const cellW = Math.floor((innerW - cellGap * 6) / 7);
  model.calendar.forEach((cell, i) => {
    const x = L + i * (cellW + cellGap);
    roundRect(ctx, x, y, cellW, 112, 18);
    ctx.fillStyle = cell.active ? '#fed027' : 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.strokeStyle = cell.active ? '#fed027' : 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    if (cell.active) drawCheck(ctx, x + cellW / 2, y + 44, 40, '#0a0a0a');
    ctx.textAlign = 'center';
    ctx.fillStyle = cell.active ? '#0a0a0a' : '#a8a8a8';
    fitFont(ctx, cell.label, 700, 20, 12, FONT, cellW - 12);
    ctx.fillText(cell.label, x + cellW / 2, y + 96);
    ctx.textAlign = 'left';
  });

  // Today's workplace
  y += 158;
  ctx.fillStyle = '#fed027';
  fitFont(ctx, model.workplaceLabel, 700, 22, 16, FONT, innerW);
  ctx.fillText(model.workplaceLabel, L, y);
  ctx.fillStyle = '#ffffff';
  fitFont(ctx, model.workplaceTitle, 800, 40, 26, FONT, innerW);
  ctx.fillText(model.workplaceTitle, L, y + 50);
  ctx.fillStyle = '#a8a8a8';
  fitFont(ctx, model.workplacePlace, 500, 22, 16, FONT, innerW);
  ctx.fillText(model.workplacePlace, L, y + 86);

  // Three steps
  y += 118;
  const stepW = innerW - 250;
  for (const st of model.steps) {
    roundRect(ctx, L, y, stepW, 76, 18);
    ctx.fillStyle = st.done ? 'rgba(254, 208, 39, 0.12)' : 'rgba(255, 255, 255, 0.04)';
    ctx.fill();
    ctx.strokeStyle = st.done ? 'rgba(254, 208, 39, 0.65)' : 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    roundRect(ctx, L + 16, y + 18, 40, 40, 10);
    ctx.fillStyle = st.done ? '#ffffff' : 'rgba(255, 255, 255, 0.06)';
    ctx.fill();
    if (st.done) drawCheck(ctx, L + 36, y + 38, 30, '#0a0a0a');
    ctx.fillStyle = '#ffffff';
    fitFont(ctx, st.title, 600, 23, 15, FONT, stepW - 200);
    ctx.fillText(st.title, L + 72, y + 47);
    ctx.textAlign = 'right';
    ctx.fillStyle = st.done ? '#ffffff' : '#a8a8a8';
    fitFont(ctx, st.status, 700, 20, 14, FONT, 110);
    ctx.fillText(st.status, L + stepW - 18, y + 46);
    ctx.textAlign = 'left';
    y += 90;
  }

  // QR and footer
  const qrBox = 226;
  const qrX = W - L - qrBox;
  const qrY = H - 84 - qrBox - 40;
  roundRect(ctx, qrX, qrY, qrBox, qrBox + 40, 20);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  drawQrToCanvas(ctx, model.qrUrl, qrX + 14, qrY + 14, qrBox - 28, { dark: '#0a0a0a', light: '#ffffff' });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0a0a0a';
  ctx.font = `700 16px ${LATIN}`;
  ctx.fillText('synk.im/path/vr/', qrX + qrBox / 2, qrY + qrBox + 24);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#a8a8a8';
  fitFont(ctx, model.footer, 600, 22, 14, FONT, innerW - qrBox - 30);
  ctx.fillText(model.footer, L, H - 92);
  return canvas;
}

export async function renderDailyCardBlob(model, doc = globalThis.document) {
  if (!doc?.createElement) return null;
  try {
    if (doc.fonts?.ready) await doc.fonts.ready;
    return await canvasToPngBlob(renderDailyCardCanvas(model, doc));
  } catch {
    return null;
  }
}
