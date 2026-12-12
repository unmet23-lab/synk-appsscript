// LAB 참여그래픽 · 댓글참여 화면 문구 정본(INTERACTIVE_COPY) — 네온 확정 문구표(2026-12-09). 6개국 × 5포맷, 한 글자도 바꾸지 않는다.
// docs/마케팅/LAB_참여그래픽틀/틀/새편.mjs가 이 표를 그대로 읽어 대본 초안 · 준비.json 끝줄을 만든다(문구 사본을 따로 두지 않는다).
export type Lang = 'mn' | 'vi' | 'ja' | 'uz' | 'pt-BR' | 'en';
export type PlayFormat = '생일한국이름' | '댓글한줄한글' | '3초발음퀴즈' | '댓글사연풀이' | '참여한글퀴즈';
export type PlayCopy = { hook: string; sub: string; cta: string };

export const INTERACTIVE_COPY: Record<PlayFormat, Record<Lang, PlayCopy>> = {
  생일한국이름: {
    mn: { hook: 'Төрсөн сараараа солонгос нэрээ олоорой', sub: 'Сар + Өдөр = Таны солонгос нэр', cta: 'Гарсан нэрээ сэтгэгдэлд бичээрэй ↓' },
    vi: { hook: 'Tìm tên tiếng Hàn theo ngày sinh của bạn', sub: 'Tháng sinh + Ngày sinh = Tên Hàn', cta: 'Bình luận tên tiếng Hàn của bạn ↓' },
    ja: { hook: '誕生日から韓国の名前を作ろう', sub: '生まれ月 ＋ 誕生日 ＝ 韓国の名前', cta: 'できた名前をコメントで教えてね ↓' },
    uz: { hook: 'Tugʻilgan kuningiz bilan koreyscha ismingiz', sub: 'Oy + Kun = Koreyscha ismingiz', cta: 'Chiqqan ismingizni izohda yozing ↓' },
    'pt-BR': { hook: 'Descubra seu nome coreano pela data', sub: 'Mês + Dia = Seu nome coreano', cta: 'Comente qual nome saiu pra você ↓' },
    en: { hook: 'Find your Korean name by birthday', sub: 'Birth Month + Day = Korean Name', cta: 'Comment the name you got below ↓' },
  },
  댓글한줄한글: {
    mn: { hook: 'Сэтгэгдлийн энэ үгийг солонгосоор?', sub: 'Бодит амьдралд яг ингэж хэлдэг', cta: 'Дараагийн үгээ доор бичээрэй ↓' },
    vi: { hook: 'Câu bạn hỏi nói tiếng Hàn sao?', sub: 'Cách người Hàn nói thật ngoài đời', cta: 'Bình luận câu bạn muốn học tiếp ↓' },
    ja: { hook: 'コメントのリクエストを韓国語で', sub: 'ネイティブが実際に使う表現', cta: '次に知りたい言葉をコメントしてね ↓' },
    uz: { hook: 'Izohdagi bu ibora koreyschada?', sub: 'Koreyada hayotda shunday aytiladi', cta: 'Keyingi iborani izohda qoldiring ↓' },
    'pt-BR': { hook: 'Como dizer isso em coreano real?', sub: 'Do jeito que coreanos falam de verdade', cta: 'Comente a próxima frase que quer ver ↓' },
    en: { hook: 'How Koreans actually say your request', sub: 'Real everyday Korean, not textbook', cta: 'Comment a phrase for next time ↓' },
  },
  '3초발음퀴즈': {
    mn: { hook: '3 секундийн сонсголын тест', sub: 'Аль нь зөв солонгос дуудлага вэ?', cta: 'Хариултаа 1, 2, 3 гэж бичээрэй ↓' },
    vi: { hook: 'Thử tai nghe tiếng Hàn trong 3 giây', sub: 'Đâu là phát âm đúng nhất?', cta: 'Bình luận số 1, 2 hoặc 3 ↓' },
    ja: { hook: '3秒韓国語リスニングクイズ', sub: '正しい発音はどれでしょう？', cta: '答えを 1・2・3 でコメントしてね ↓' },
    uz: { hook: '3 soniyalik koreyscha talaffuz testi', sub: 'Qaysi biri toʻgʻri talaffuz?', cta: 'Javobni 1, 2 yoki 3 deb yozing ↓' },
    'pt-BR': { hook: 'Teste de ouvido coreano em 3 segundos', sub: 'Qual é a pronúncia correta?', cta: 'Comente 1, 2 ou 3 com sua resposta ↓' },
    en: { hook: '3-second Korean ear test', sub: 'Which pronunciation matches the word?', cta: 'Comment 1, 2, or 3 below ↓' },
  },
  댓글사연풀이: {
    mn: { hook: 'Өдөр бүр хамгийн их асуудаг солонгос үг', sub: 'Яагаад ингэж хэлдэг вэ?', cta: 'Дараагийн дугаарт ямар үг мэдмээр байна вэ? Доор бичээрэй ↓' }, // 12-13 이 편만: 최종 확인 미흡 판정 뒤 네온 확정 문구표(카본 몽골어 대조 통과, 지문 47de685d7f2f) 그대로(틀 원천은 그대로)
    vi: { hook: 'Giải đáp thắc mắc từ bình luận', sub: 'Vì sao người Hàn lại nói như vậy?', cta: 'Còn câu hỏi nào bình luận bên dưới ↓' },
    ja: { hook: 'コメントの疑問をすっきり解決', sub: 'なぜ韓国語ではこう言うの？', cta: '気になる疑問をコメントで送ってね ↓' },
    uz: { hook: 'Izohdagi savolga aniq javob', sub: 'Nega koreyschada shunday aytiladi?', cta: 'Savolingiz boʻlsa izohda yozing ↓' },
    'pt-BR': { hook: 'Respondendo sua dúvida dos comentários', sub: 'Por que se fala assim em coreano?', cta: 'Mande sua próxima dúvida nos comentários ↓' },
    en: { hook: 'Answering your Korean question', sub: 'Why Koreans actually say it this way', cta: 'Drop your next question below ↓' },
  },
  참여한글퀴즈: {
    mn: { hook: 'Энэ үгийн жинхэнэ утга юу вэ?', sub: '3 секунд дотор таагаад үзээрэй', cta: 'Хариултаа сэтгэгдэлд бичээрэй ↓' },
    vi: { hook: 'Từ tiếng Hàn này nghĩa thật là gì?', sub: 'Đoán nhanh trong 3 giây nhé', cta: 'Bình luận đáp án của bạn bên dưới ↓' },
    ja: { hook: 'この韓国語の本当の意味は？', sub: '3秒以内に当ててみてください', cta: '分かった人はコメント欄へ ↓' },
    uz: { hook: 'Bu koreyscha soʻzning asl maʼnosi?', sub: '3 soniya ichida topib koʻring', cta: 'Javobingizni izohda qoldiring ↓' },
    'pt-BR': { hook: 'Qual é o sentido real desta palavra?', sub: 'Tente acertar em 3 segundos', cta: 'Comente sua resposta abaixo ↓' },
    en: { hook: 'What does this Korean word really mean?', sub: 'Guess before the 3-second timer ends', cta: 'Comment your guess below ↓' },
  },
};
