// 화면에 뜨는 글. 노랫말과 판정(딱, 빨라, 늦어), 「꾹」은 어느 말에서나 한국어 그대로 둔다. 그것이 이 게임의 재료다. mean은 그 옆에 처음 두 번만 붙는 뜻이다.
const TEXT = {
  ko: {
    pause: '잠깐 멈추기', resume: '이어서', again: '처음부터', more: '한 번 더', keep: '목소리 늘 들리기', tune: '박자 다시 맞추기', leave: '나가기', done: '끝내기', save: '저장하기', saveAs: '그림으로 저장',
    start: '누르면 시작해요', songs: '노래', lanes: (n) => ({ 2: '두 줄', 4: '네 줄', 7: '일곱 줄' })[n], word0: '보고 치기', word1: '골라 치기', word2: '외워 치기', hand0: '느긋하게', hand1: '보통 빠르기', hand2: '빠르게',
    tap: '여덟 번 들리는 소리에 맞춰 눌러요', sum: (a, b) => `${b}글자 가운데 ${a}글자를 불렀어요`, knew: (a, b) => `알아듣고 고른 말 ${b}번 가운데 ${a}번`, refill: (a, b) => `지난번에 빈 ${b}글자 가운데 ${a}글자를 채웠어요`,
    noStage: '이 기기에서는 게임을 열 수 없어요', noSound: '노래를 받지 못했어요. 한 번 더 눌러 주세요',
  },
  en: {
    pause: 'Pause', resume: 'Keep going', again: 'From the top', more: 'Again', keep: 'Always hear the singer', tune: 'Match the beat again', leave: 'Leave', done: 'Done', save: 'Save', saveAs: 'Save as picture',
    start: 'Press to start', songs: 'Songs', lanes: (n) => `${n} lanes`, word0: 'Read and tap', word1: 'Pick by ear', word2: 'By heart', hand0: 'Easy pace', hand1: 'Normal pace', hand2: 'Fast pace', mean: ['On the beat', 'Early', 'Late', 'Press and hold'],
    tap: 'Listen for eight beats and tap along', sum: (a, b) => `You sang ${a} of ${b} syllables`, knew: (a, b) => `${a} of ${b} words chosen by ear`, refill: (a, b) => `You filled ${a} of the ${b} gaps from last time`,
    noStage: "This device can't open the game", noSound: "The song didn't load. Press again",
  },
  mn: {
    pause: 'Түр зогсоох', resume: 'Үргэлжлүүлэх', again: 'Эхнээс нь', more: 'Дахин', keep: 'Дуучны хоолойг үргэлж сонсох', tune: 'Хэмнэлээ дахин тааруулах', leave: 'Гарах', done: 'Дуусгах', save: 'Хадгалах', saveAs: 'Зургаар хадгалах',
    start: 'Дарж эхлүүлээрэй', songs: 'Дуу', lanes: (n) => `${n} эгнээ`, word0: 'Хараад дарах', word1: 'Сонгож дарах', word2: 'Цээжлээд дарах', hand0: 'Удаан', hand1: 'Хэвийн хурд', hand2: 'Хурдан', mean: ['Яг таарлаа', 'Эртэдлээ', 'Хоцорлоо', 'Удаан дараарай'],
    tap: 'Найман цохилтыг дагаж дараарай', sum: (a, b) => `${b} үеэс ${a} үеийг дууллаа`, knew: (a, b) => `Сонсоод зөв сонгосон үг: ${a} / ${b}`, refill: (a, b) => `Өмнө хоосон үлдсэн ${b} үеэс ${a} үеийг дүүргэлээ`,
    noStage: 'Энэ төхөөрөмж дээр тоглоомыг нээх боломжгүй байна', noSound: 'Дууг ачаалж чадсангүй. Дахин дарж оролдоорой',
  },
};
export const say = (lang) => TEXT[lang] ?? TEXT.en;
