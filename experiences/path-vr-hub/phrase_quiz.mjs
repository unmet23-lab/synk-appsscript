// Commute auto-play helper & non-evaluative blind listening drill for the SYNK PATH phrasebook.
// Uses only baked cast MP3 clips with zero device TTS and zero server storage.
import { pickLang } from './copy.mjs?v=6';

export const AUTOPLAY_GAP_MS = 2000;
export const QUIZ_ROUND_SIZE = 5;

export const QUIZ_COPY = Object.freeze({
  ko: {
    autoPlayBtn: '연속 듣기',
    autoPlayStopBtn: '연속 듣기 멈추기',
    autoPlayStatus: '연속 재생 중 {cur} / {total} ({speed}배속)',
    autoPlayDoneToast: '선택한 일터 표현을 끝까지 들었습니다',
    modeBrowseBtn: '표현 목록',
    modeQuizBtn: '블라인드 듣기 퀴즈',
    quizEyebrow: '듣고 상황 맞히기',
    quizTitle: '자막을 가리고 한국어 장면 음성만 들어 보세요',
    quizSub: '일터 장면 음성을 듣고 어떤 상황의 말인지 고르면 바로 한국어 문장과 0.8배속 따라 말하기가 열립니다.',
    quizStep: '문제 {cur} / {total}',
    quizHits: '맞힌 표현 {hits} / {answered}',
    quizPlayBtn: '장면 음성 듣기',
    quizSlowBtn: '0.8배속으로 듣기',
    quizReplayBtn: '한 번 더 듣기',
    quizPrompt: '방금 들은 한국어 문장은 어떤 상황인가요?',
    quizRight: '정확하게 들었습니다! 아래 문장으로 바로 따라 말해 보세요.',
    quizWrong: '아쉽지만 괜찮습니다. 아래 정답 문장을 0.8배속으로 한 번 더 들어 보세요.',
    quizNextBtn: '다음 문장 듣기',
    quizRestartBtn: '새 문제 다시 풀기',
    quizShadowBtn: '이 문장 따라 말하기',
    quizDoneTitle: '오늘의 듣기 복습을 마쳤습니다',
    quizDoneBody: '{total}문장 가운데 {hits}문장을 바로 알아들었습니다. 다시 풀거나 표현 목록에서 0.8배속으로 따라 말해 보세요.',
  },
  mn: {
    autoPlayBtn: 'Дараалан сонсох',
    autoPlayStopBtn: 'Автомат тоглуулалт зогсоох',
    autoPlayStatus: 'Дараалан тоглуулж байна {cur} / {total} ({speed}x)',
    autoPlayDoneToast: 'Сонгосон ажлын бүх хэллэгийг сонсож дууслаа',
    modeBrowseBtn: 'Хэллэгийн жагсаалт',
    modeQuizBtn: 'Сонсох дасгал',
    quizEyebrow: 'Сонсоод нөхцөлийг таах',
    quizTitle: 'Бичвэрийг нуугаад солонгос яриаг дангаар нь сонсоорой',
    quizSub: 'Ажлын байрны үзэгдлийн яриаг сонсоод аль нөхцөлд хэлсэн үг болохыг сонговол солонгос өгүүлбэр ба 0.8x дагаж хэлэх хэсэг шууд нээгдэнэ.',
    quizStep: 'Асуулт {cur} / {total}',
    quizHits: 'Зөв таасан {hits} / {answered}',
    quizPlayBtn: 'Яриа сонсох',
    quizSlowBtn: '0.8x удаанаар сонсох',
    quizReplayBtn: 'Дахин сонсох',
    quizPrompt: 'Сая сонссон солонгос өгүүлбэр ямар нөхцөлийн үг вэ?',
    quizRight: 'Яг зөв сонслоо! Доорх өгүүлбэрийг дагаж хэлээд давтаарай.',
    quizWrong: 'Зүгээр ээ. Доорх зөв өгүүлбэрийг 0.8x хурдаар дахин сонсоод үзээрэй.',
    quizNextBtn: 'Дараагийн өгүүлбэр',
    quizRestartBtn: 'Шинээр дахин эхлүүлэх',
    quizShadowBtn: 'Энэ өгүүлбэрийг дагаж хэлэх',
    quizDoneTitle: 'Өнөөдрийн сонсох давтлага дууслаа',
    quizDoneBody: 'Нийт {total} өгүүлбэрээс {hits} өгүүлбэрийг шууд ойлголоо. Дахин давтах эсвэл жагсаалтаас 0.8x хурдаар дагаж хэлээрэй.',
  },
  en: {
    autoPlayBtn: 'Auto-play all',
    autoPlayStopBtn: 'Stop auto-play',
    autoPlayStatus: 'Auto-playing {cur} / {total} ({speed}x)',
    autoPlayDoneToast: 'Finished listening to all phrases in this filter',
    modeBrowseBtn: 'Phrase list',
    modeQuizBtn: 'Blind listening drill',
    quizEyebrow: 'Listen and match',
    quizTitle: 'Hide the script and listen to the Korean line',
    quizSub: 'Hear the scene audio without subtitles, pick the matching workplace situation, then unlock the Korean script and 0.8x shadowing.',
    quizStep: 'Item {cur} / {total}',
    quizHits: 'Matched {hits} / {answered}',
    quizPlayBtn: 'Play scene audio',
    quizSlowBtn: 'Play at 0.8x',
    quizReplayBtn: 'Replay audio',
    quizPrompt: 'Which workplace situation matches the Korean line you heard?',
    quizRight: 'Spot on! Try shadowing the revealed line below.',
    quizWrong: 'Good practice. Play the revealed line again at 0.8x below.',
    quizNextBtn: 'Next clip',
    quizRestartBtn: 'Start a new round',
    quizShadowBtn: 'Shadow this line',
    quizDoneTitle: 'Listening review complete',
    quizDoneBody: 'You matched {hits} of {total} lines by ear. Start another round or return to the phrase list for 0.8x shadowing.',
  },
  vi: {
    autoPlayBtn: 'Phát liên tiếp',
    autoPlayStopBtn: 'Dừng phát liên tiếp',
    autoPlayStatus: 'Đang phát {cur} / {total} ({speed}x)',
    autoPlayDoneToast: 'Đã nghe hết các câu trong mục đã chọn',
    modeBrowseBtn: 'Danh sách câu nói',
    modeQuizBtn: 'Luyện nghe ẩn chữ',
    quizEyebrow: 'Nghe và đoán tình huống',
    quizTitle: 'Ẩn phụ đề và chỉ nghe giọng tiếng Hàn trong cảnh',
    quizSub: 'Nghe câu thoại trong cảnh rồi chọn đúng tình huống làm việc để mở ngay câu tiếng Hàn và phần đọc nhại 0.8x.',
    quizStep: 'Câu {cur} / {total}',
    quizHits: 'Nghe đúng {hits} / {answered}',
    quizPlayBtn: 'Nghe âm thanh cảnh',
    quizSlowBtn: 'Nghe chậm 0.8x',
    quizReplayBtn: 'Nghe lại',
    quizPrompt: 'Câu tiếng Hàn vừa nghe thuộc tình huống nào?',
    quizRight: 'Bạn nghe rất chuẩn! Hãy đọc nhại ngay câu bên dưới.',
    quizWrong: 'Không sao đâu. Hãy nghe lại câu đáp án bên dưới ở tốc độ 0.8x nhé.',
    quizNextBtn: 'Câu tiếp theo',
    quizRestartBtn: 'Luyện lượt mới',
    quizShadowBtn: 'Đọc nhại câu này',
    quizDoneTitle: 'Đã xong lượt luyện nghe hôm nay',
    quizDoneBody: 'Bạn đã nghe đúng {hits} trong {total} câu. Hãy làm lượt mới hoặc quay lại danh sách để đọc nhại 0.8x.',
  },
  zh: {
    autoPlayBtn: '连续收听',
    autoPlayStopBtn: '停止连续收听',
    autoPlayStatus: '连续播放中 {cur} / {total}（{speed}倍速）',
    autoPlayDoneToast: '已听完所选职场的全部表达',
    modeBrowseBtn: '表达列表',
    modeQuizBtn: '盲听练习',
    quizEyebrow: '听声音猜情境',
    quizTitle: '遮住字幕，只听场景里的韩语语音',
    quizSub: '听职场场景的语音，选出是哪种情境说的话，马上就能看到韩语原句并用0.8倍速跟读。',
    quizStep: '第 {cur} / {total} 题',
    quizHits: '听懂的表达 {hits} / {answered}',
    quizPlayBtn: '收听场景语音',
    quizSlowBtn: '用0.8倍速收听',
    quizReplayBtn: '再听一遍',
    quizPrompt: '刚才听到的韩语句子是哪种情境？',
    quizRight: '听得很准！马上跟着下面的句子说一说吧。',
    quizWrong: '没关系，用0.8倍速再听一遍下面的正确句子吧。',
    quizNextBtn: '听下一句',
    quizRestartBtn: '开始新一轮',
    quizShadowBtn: '跟读这一句',
    quizDoneTitle: '今天的听力复习完成了',
    quizDoneBody: '{total}句中有{hits}句一听就懂。可以再来一轮，或回到表达列表用0.8倍速跟读。',
  },
  uz: {
    autoPlayBtn: 'Ketma-ket tinglash',
    autoPlayStopBtn: 'Ketma-ket tinglashni toʻxtatish',
    autoPlayStatus: 'Ketma-ket ijro {cur} / {total} ({speed}x)',
    autoPlayDoneToast: 'Tanlangan ish joyidagi barcha iboralar tinglandi',
    modeBrowseBtn: 'Iboralar roʻyxati',
    modeQuizBtn: 'Matnsiz tinglash mashqi',
    quizEyebrow: 'Tinglab vaziyatni toping',
    quizTitle: 'Matnni yashirib, sahnadagi koreyscha ovozni tinglang',
    quizSub: 'Ish joyi sahnasining ovozini tinglab, qaysi vaziyatga tegishli ekanini tanlang. Shunda koreyscha gap va 0.8x takrorlash darhol ochiladi.',
    quizStep: 'Savol {cur} / {total}',
    quizHits: 'Topilgan iboralar {hits} / {answered}',
    quizPlayBtn: 'Sahna ovozini tinglash',
    quizSlowBtn: '0.8x tezlikda tinglash',
    quizReplayBtn: 'Yana bir bor tinglash',
    quizPrompt: 'Hozir eshitgan koreyscha gap qaysi vaziyatga tegishli?',
    quizRight: 'Juda aniq eshitdingiz! Quyidagi gapni darhol takrorlab koʻring.',
    quizWrong: 'Hechqisi yoʻq. Quyidagi toʻgʻri gapni 0.8x tezlikda yana tinglab koʻring.',
    quizNextBtn: 'Keyingi gap',
    quizRestartBtn: 'Yangi bosqichni boshlash',
    quizShadowBtn: 'Bu gapni takrorlash',
    quizDoneTitle: 'Bugungi tinglash takrori tugadi',
    quizDoneBody: '{total} ta gapdan {hits} tasini darhol tushundingiz. Yana bir bosqichdan oʻting yoki roʻyxatga qaytib 0.8x tezlikda takrorlang.',
  },
});

function mulberry32(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleDeterministic(items, seed = 1) {
  const arr = [...items];
  const rand = mulberry32(seed);
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function buildQuizRound({
  phrases = [],
  workplace = 'all',
  lang = 'ko',
  seed = 1,
  count = QUIZ_ROUND_SIZE,
} = {}) {
  const code = pickLang(lang);
  const all = Array.isArray(phrases) ? phrases.filter((p) => p && p.id && p.audio) : [];
  if (!all.length) return [];
  const filtered = workplace === 'all' ? all : all.filter((p) => p.workplace === workplace);
  const source = filtered.length ? filtered : all;
  const picked = shuffleDeterministic(source, seed).slice(0, Math.min(count, source.length));

  return picked.map((phrase, idx) => {
    const othersDiff = all.filter((p) => p.id !== phrase.id && p.workplace !== phrase.workplace);
    let distractors;
    if (workplace !== 'all') {
      // One workplace chosen: wrong choices come from the same workplace first, other workplaces only fill the gap.
      const sameWorkplace = all.filter((p) => p.id !== phrase.id && p.workplace === phrase.workplace);
      distractors = shuffleDeterministic(sameWorkplace, seed + (idx + 1) * 97).slice(0, 2);
      if (distractors.length < 2) {
        distractors = distractors.concat(shuffleDeterministic(othersDiff, seed + (idx + 1) * 131).slice(0, 2 - distractors.length));
      }
    } else {
      const othersAny = all.filter((p) => p.id !== phrase.id);
      const pool = othersDiff.length >= 2 ? othersDiff : othersAny;
      distractors = shuffleDeterministic(pool, seed + (idx + 1) * 97).slice(0, 2);
    }
    const rawChoices = [phrase, ...distractors].map((p) => ({
      id: p.id,
      workplace: p.workplace,
      label: p.meaning?.[code] || p.meaning?.ko || p.ko,
    }));
    const choices = shuffleDeterministic(rawChoices, seed + (idx + 1) * 313);
    return {
      index: idx,
      phrase,
      correctId: phrase.id,
      choices,
    };
  });
}

export function evaluateQuizPick(question, chosenId) {
  if (!question || !chosenId) return { correct: false, correctId: question?.correctId || null, chosenId: null };
  return {
    correct: question.correctId === chosenId,
    correctId: question.correctId,
    chosenId,
  };
}
