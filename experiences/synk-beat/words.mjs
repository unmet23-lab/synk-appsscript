// 화면에 뜨는 글. 노랫말과 판정(딱, 빨라, 늦어)은 어느 말에서나 한국어 그대로 둔다. 그것이 이 게임의 재료다.
const TEXT = {
  ko: {
    pause: '잠깐 멈추기', resume: '이어서', again: '처음부터', keep: '목소리 늘 들리기', tune: '박자 다시 맞추기', leave: '나가기', done: '끝내기', save: '그림으로 저장', next: '다시',
    lanes: '줄', word: '말', word0: '보고 치기', word1: '골라 치기', word2: '외워 치기', hand: '손', hand0: '느긋하게', hand1: '보통', hand2: '빠르게',
    tap: '여덟 번 들리는 소리에 맞춰 눌러요', sum: (a, b) => `${b}글자 가운데 ${a}글자를 불렀어요`, knew: (a, b) => `알아듣고 고른 말 ${b}번 가운데 ${a}번`,
    noStage: '이 기기에서는 무대를 켤 수 없어요', noSound: '노래를 불러오지 못했어요. 다시 열어 주세요',
  },
  en: {
    pause: 'Pause', resume: 'Keep going', again: 'From the top', keep: 'Always hear the singer', tune: 'Match the beat again', leave: 'Leave', done: 'Done', save: 'Save as picture', next: 'Again',
    lanes: 'Lanes', word: 'Words', word0: 'See and tap', word1: 'Choose', word2: 'By heart', hand: 'Hands', hand0: 'Easy', hand1: 'Normal', hand2: 'Fast',
    tap: 'Listen for eight beats and tap along', sum: (a, b) => `You sang ${a} of ${b} syllables`, knew: (a, b) => `${a} of ${b} words chosen by ear`,
    noStage: "This device can't light the stage", noSound: "The song didn't load. Please open it again",
  },
  mn: {
    pause: 'Түр зогсоох', resume: 'Үргэлжлүүлэх', again: 'Эхнээс нь', keep: 'Дуучны хоолойг үргэлж сонсох', tune: 'Цохилтоо дахин тааруулах', leave: 'Гарах', done: 'Дуусгах', save: 'Зургаар хадгалах', next: 'Дахин',
    lanes: 'Эгнээ', word: 'Үг', word0: 'Хараад дарах', word1: 'Сонгож дарах', word2: 'Цээжээр дарах', hand: 'Гар', hand0: 'Аажуухан', hand1: 'Дунд', hand2: 'Хурдан',
    tap: 'Найман цохилтыг сонсоод хамт дараарай', sum: (a, b) => `${b} үеэс ${a} үеийг дууллаа`, knew: (a, b) => `Сонсоод сонгосон үг: ${b}-аас ${a}`,
    noStage: 'Энэ төхөөрөмж дээр тайзыг асаах боломжгүй байна', noSound: 'Дуу ачаалагдсангүй. Дахин нээнэ үү',
  },
};
export const say = (lang) => TEXT[lang] ?? TEXT.en;
