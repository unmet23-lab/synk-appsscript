// 화면 글 전부. 한국어 · 영어 · 몽골어. 날짜 글은 앱과 같은 keepDate를 쓴다.
import { keepDate } from './engine.mjs';

export const LANGS = Object.freeze(['ko', 'en', 'mn']);
export const LANG_NAMES = Object.freeze({ ko: '한국어', en: 'English', mn: 'Монгол' });

export const COPY = Object.freeze({
  title: { ko: 'TOPIK 성적 만료일 확인, 다음 시험 접수일까지 | SYNK', en: 'When does my TOPIK score expire? | SYNK', mn: 'TOPIK-ийн дүнгийн хугацаа хэзээ дуусах вэ? | SYNK' },
  language: { ko: '화면 언어', en: 'Language', mn: 'Хэл' },
  ask1: { ko: 'TOPIK 성적 발표일이', en: 'When were your TOPIK', mn: 'TOPIK-ийн дүн тань' },
  ask2: { ko: '언제였나요?', en: 'results released?', mn: 'хэзээ гарсан бэ?' },
  help: { ko: '성적표의 발표일을 적어 주세요. 몇 급이든 세는 법은 같아요.', en: 'Enter the release date on your score report. It works the same for every level.', mn: 'Онооны хуудсан дээрх дүн гарсан өдрийг оруулна уу. Бүх түвшинд адилхан.' },
  dateLabel: { ko: '성적 발표일', en: 'Results release date', mn: 'Дүн гарсан өдөр' },
  privacy: { ko: '적은 날짜는 이 기기 밖으로 보내지 않아요.', en: 'The date you enter never leaves this device.', mn: 'Оруулсан огноог тань энэ төхөөрөмжөөс гадагш илгээхгүй.' },
  errPartial: { ko: '2010년 이후의 날짜를 연도 네 자리까지 모두 적어 주세요.', en: 'Enter a full date from 2010 or later, with a four-digit year.', mn: '2010 оноос хойших огноог бүтэн оруулна уу. Оныг дөрвөн оронтой тоогоор бичээрэй.' },
  errFuture: { ko: '아직 오지 않은 날이에요. 이미 발표된 날짜를 적어 주세요.', en: 'That day hasn’t come yet. Enter a date that has already passed.', mn: 'Энэ өдөр хараахан болоогүй байна. Дүн тань гарсан өдрийг оруулна уу.' },

  idle1: { ko: 'TOPIK 성적은', en: 'A TOPIK score lasts', mn: 'TOPIK-ийн дүн гарсан өдрөөсөө' },
  idle2: { ko: '발표일부터 2년', en: 'two years', mn: '2 жил хүчинтэй' },
  idleNote: { ko: '발표일을 적으면 끝나는 날이 여기에 보여요.', en: 'Enter your date and the last day appears here.', mn: 'Огноогоо оруулбал сүүлийн өдөр энд гарна.' },
  ends: { ko: '성적이 끝나는 날', en: 'Your score is valid through', mn: 'Дүн хүчинтэй байх сүүлийн өдөр' },
  ended: { ko: '성적이 끝난 날', en: 'Your score ended on', mn: 'Дүнгийн хугацаа дууссан өдөр' },
  through: { ko: '이날까지 쓸 수 있어요.', en: 'You can use it until the end of this day.', mn: 'Энэ өдрийг дуустал ашиглаж болно.' },
  lastDay: { ko: '오늘까지 쓸 수 있어요.', en: 'Today is the last day you can use it.', mn: 'Өнөөдрийг дуустал л ашиглаж болно.' },
  usual: { ko: '아직 여유가 있어요.', en: 'You still have time.', mn: 'Танд хугацаа хангалттай бий.' },
  check: { ko: '이제 다시 볼 시험을 정할 때예요.', en: 'Now is the time to choose your next test.', mn: 'Одоо дараагийн шалгалтаа сонгох үе боллоо.' },
  prepare: { ko: '지금은 시험을 준비할 때예요.', en: 'Now is the time to prepare for the test.', mn: 'Одоо шалгалтдаа бэлдэх үе боллоо.' },
  near: { ko: '끝나는 날이 가까워졌어요.', en: 'That day is getting close.', mn: 'Хугацаа дуусах өдөр ойртжээ.' },
  endedNote: { ko: '새 성적이 필요해요. 다음 시험 일정은 TOPIK 누리집에서 볼 수 있어요.', en: 'You need a new score. You can see the next test dates on the TOPIK website.', mn: 'Шинэ дүн хэрэгтэй. Дараагийн шалгалтын хуваарийг TOPIK-ийн сайтаас харж болно.' },

  site: { ko: '시험 볼 곳', en: 'Where you’ll take it', mn: 'Шалгалт өгөх газар' },
  kr: { ko: '한국', en: 'Korea', mn: 'Солонгос' },
  mn: { ko: '몽골', en: 'Mongolia', mn: 'Монгол' },
  roundLead: { ko: '그 전에 새 성적이 나오는 시험', en: 'A test with results before then', mn: 'Энэ өдрөөс өмнө дүн нь гарах шалгалт' },
  registerStart: { ko: '접수 시작', en: 'Registration opens', mn: 'Бүртгэл эхлэх' },
  registerEnd: { ko: '접수 마감', en: 'Registration closes', mn: 'Бүртгэл дуусах' },
  exam: { ko: '시험일', en: 'Test day', mn: 'Шалгалтын өдөр' },
  siteKr: { ko: '한국 시험장 날짜예요. 다른 나라는 날짜가 달라요.', en: 'These dates are for test sites in Korea. Other countries have different dates.', mn: 'Эдгээр нь Солонгос дахь шалгалтын өдрүүд. Бусад оронд өөр байдаг.' },
  siteMn: { ko: '몽골 시험장 날짜예요.', en: 'These dates are for test sites in Mongolia.', mn: 'Эдгээр нь Монгол дахь шалгалтын өдрүүд.' },
  sourceMn: { ko: '공고 보기', en: 'See the notice', mn: 'Зарлалыг харах' },
  loading: { ko: '시험 일정을 불러오고 있어요.', en: 'Loading the test dates.', mn: 'Шалгалтын хуваарийг ачаалж байна.' },
  calendarMissing: { ko: '지금은 시험 일정을 불러오지 못했어요. 날짜는 TOPIK 누리집에서 볼 수 있어요.', en: 'We couldn’t load the test dates right now. You can see them on the TOPIK website.', mn: 'Шалгалтын хуваарийг одоогоор ачаалах боломжгүй байна. Шалгалтын өдрүүдийг TOPIK-ийн сайтаас харж болно.' },
  noneLeft: { ko: '끝나는 날 전에 새 성적이 나오는 종이 시험은 지금 접수할 수 있는 것이 없어요. 컴퓨터로 보는 시험(IBT)은 TOPIK 누리집에서 확인해 보세요.', en: 'No paper test that gives results before then is still open for registration. Check the TOPIK website for the computer-based test (IBT).', mn: 'Энэ өдрөөс өмнө дүн нь гарах, одоо бүртгүүлэх боломжтой бичгийн шалгалт алга. Компьютерээр өгөх шалгалтыг (IBT) TOPIK-ийн сайтаас шалгаарай.' },
  noneLeftMn: { ko: '끝나는 날 전에 새 성적이 나오는 몽골 종이 시험은 지금 접수할 수 있는 것이 없어요. 다른 시험은 TOPIK 누리집에서 확인해 보세요.', en: 'No paper test in Mongolia that gives results before then is still open for registration. Check the TOPIK website for other tests.', mn: 'Энэ өдрөөс өмнө дүн нь гарах, Монголд одоо бүртгүүлэх боломжтой бичгийн шалгалт алга. Бусад шалгалтыг TOPIK-ийн сайтаас шалгаарай.' },
  notAnnouncedMn: { ko: '그 무렵 몽골 시험장의 날짜는 아직 확인하지 못했어요. 새 공고는 TOPIK 누리집에서 볼 수 있어요.', en: 'We haven’t confirmed the Mongolia test dates for that period yet. New notices are posted on the TOPIK website.', mn: 'Тэр үеийн Монгол дахь шалгалтын өдрийг хараахан баталгаажуулаагүй байна. Шинэ зарлалыг TOPIK-ийн сайтаас харж болно.' },
  laterUnknownMn: { ko: '그 뒤의 몽골 시험 날짜는 아직 확인하지 못했어요.', en: 'We haven’t confirmed later Mongolia test dates yet.', mn: 'Үүнээс хойших Монгол дахь шалгалтын өдрийг хараахан баталгаажуулаагүй байна.' },
  notAnnounced: { ko: '그 무렵의 시험 날짜는 아직 발표되지 않았어요. 발표되면 TOPIK 누리집에 올라와요.', en: 'Test dates for that period haven’t been announced yet. They will be posted on the TOPIK website.', mn: 'Тэр үеийн шалгалтын өдрийг хараахан зарлаагүй байна. Зарласны дараа TOPIK-ийн сайтаас харж болно.' },
  laterUnknown: { ko: '그 뒤의 시험 날짜는 아직 발표되지 않았어요.', en: 'Later test dates haven’t been announced yet.', mn: 'Үүнээс хойших шалгалтын өдрийг хараахан зарлаагүй байна.' },
  home: { ko: 'TOPIK 누리집', en: 'TOPIK website', mn: 'TOPIK-ийн сайт' },

  save1: { ko: '잊지 않게', en: 'So you don’t forget,', mn: 'Мартахгүйн тулд' },
  save2: { ko: '달력에 넣어 두세요', en: 'put it in your calendar', mn: 'хуанлидаа нэмээрэй' },
  save: { ko: '휴대폰 달력에 넣기', en: 'Add to phone calendar', mn: 'Утасны хуанлид нэмэх' },
  saved: { ko: '받은 파일을 열면 아래 날짜가 달력에 들어가요.', en: 'Open the downloaded file to add the dates below.', mn: 'Татсан файлаа нээхэд доорх өдрүүд хуанлид нэмэгдэнэ.' },
  inApp: { ko: '휴대폰 달력에 직접 적거나, 기본 브라우저로 열면 한 번에 넣을 수 있어요.', en: 'Write these in your phone calendar, or open this page in your default browser to add them all at once.', mn: 'Эдгээрийг утасныхаа хуанлид өөрөө тэмдэглэх эсвэл энэ хуудсыг үндсэн хөтчөөрөө нээж нэг дор нэмж болно.' },
  dayExpires: { ko: 'TOPIK 성적이 끝나는 날', en: 'Last day of my TOPIK score', mn: 'TOPIK-ийн дүн хүчинтэй байх сүүлийн өдөр' },
  dayCheck: { ko: 'TOPIK 성적이 끝나기 6개월 전', en: 'Six months before my TOPIK score ends', mn: 'TOPIK-ийн дүнгийн хугацаа дуусахаас 6 сарын өмнө' },
  icsNote: { ko: '내가 적은 성적 발표일로 센 날짜예요. 시험 일정은 바뀔 수 있으니 TOPIK 누리집에서 한 번 더 확인하세요.', en: 'Counted from the results date I entered. Test dates can change, so check the TOPIK website.', mn: 'Дүн гарсан өдрөөс тооцсон огноо. Шалгалтын өдөр өөрчлөгдөж болзошгүй тул TOPIK-ийн сайтаас дахин шалгаарай.' },

  next: { ko: '다음 시험을 볼 거라면 하루 몇 분 공부할지 먼저 볼 수 있어요.', en: 'If you plan to take the test again, you can start by checking how many minutes to study each day.', mn: 'Дахин шалгалт өгөх бол өдөрт хэдэн минут хичээллэхээ эхлээд харж болно.' },
  level: { ko: '하루 공부 시간 보러 가기', en: 'See my daily study time', mn: 'Өдөрт хичээллэх хугацаагаа харах' },

  how: { ko: '끝나는 날은 이렇게 세요', en: 'How the last day is counted', mn: 'Сүүлийн өдрийг ингэж тооцно' },
  howBody: { ko: 'TOPIK 성적은 발표일부터 2년 동안 유효해요. 2025년 5월 29일에 발표된 성적이라면 2027년 5월 28일이 마지막 날이에요.', en: 'A TOPIK score is valid for two years from its release date. A score released on 29 May 2025 has 28 May 2027 as its last day.', mn: 'TOPIK-ийн дүн гарсан өдрөөсөө хойш 2 жил хүчинтэй. 2025 оны 5-р сарын 29-нд гарсан дүн 2027 оны 5-р сарын 28-ныг дуустал хүчинтэй.' },
});

export const t = (lang, key) => COPY[key][lang];

const ordinal = n => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
export const roundName = (lang, n) => (lang === 'en' ? `${ordinal(n)} TOPIK` : lang === 'mn' ? `${n}-р TOPIK` : `제${n}회 TOPIK`);

/** 달력에 넣는 날의 이름. 화면의 날짜 줄과 달력 일정 제목이 같은 글을 쓴다. */
export function dayLabel(lang, { kind, round }) {
  if (kind === 'expires') return t(lang, 'dayExpires');
  if (kind === 'check') return t(lang, 'dayCheck');
  const name = roundName(lang, round);
  if (kind === 'registerSoon') return lang === 'en' ? `${name}: registration opens in 3 days` : lang === 'mn' ? `${name}: бүртгэл 3 хоногийн дараа эхэлнэ` : `${name} 접수가 사흘 뒤에 열려요`;
  if (kind === 'registerStart') return lang === 'en' ? `${name}: registration opens` : lang === 'mn' ? `${name}: бүртгэл эхэлнэ` : `${name} 접수 시작`;
  return lang === 'en' ? `${name}: registration closes` : lang === 'mn' ? `${name}: бүртгэлийн сүүлийн өдөр` : `${name} 접수 마감`;
}

export const dateText = (lang, day) => keepDate(day, lang);
/** 크게 세우는 날짜: 해는 가늘게, 달과 날은 굵게. 읽는 차례는 그 말의 차례 그대로다. */
export function dateParts(lang, day) {
  const text = keepDate(day, lang), year = day.slice(0, 4);
  if (lang === 'en') return [{ text: text.slice(0, -5), main: true }, { text: year, main: false }];
  const head = lang === 'mn' ? `${year} оны` : `${year}년`;
  return [{ text: head, main: false }, { text: text.slice(head.length + 1), main: true }];
}
/** 확인한 날 한 줄. */
export const checkedText = (lang, day) => (lang === 'en' ? `Checked ${keepDate(day, lang)}` : lang === 'mn' ? `${keepDate(day, lang)}-нд шалгасан` : `${keepDate(day, lang)} 확인`);
