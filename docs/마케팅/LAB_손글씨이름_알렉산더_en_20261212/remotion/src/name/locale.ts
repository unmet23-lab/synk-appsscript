// 손글씨이름 다국어 화면 문구 정본(LOCALE_UI)과 변주 머리표(VARIANT_BADGE) — 네온 확정 문구표(2026-12-09). 한 글자도 바꾸지 않는다.
// mn 화면 문구는 Film.tsx의 THEMES · TXT 그대로다(여기에는 mn 변주 머리표만 둔다).
// docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs가 이 파일의 두 표를 그대로 읽어 config 규칙 줄 · 대본 초안 · 준비.json 끝줄을 만든다(문구 사본을 따로 두지 않는다).
export type Lang = 'mn' | 'vi' | 'ja' | 'uz' | 'pt-BR' | 'en';
export type Variant = '단독' | 'TOP3' | '뜻풀이';
export type LocaleUi = {
  title: [string, string];
  hello: string;
  myName: string;
  origSyl: (n: number) => string;
  koSyl: (n: number) => string;
  ruleHot: [string, string];
  rulePlain: [string, string];
  yourName: string;
  ask: [string, string];
  comment: string;
  endTop: string;
  endSub: string;
  link: string;
};

export const VARIANT_BADGE: Record<Lang, Record<Variant, string>> = {
  mn: { 단독: '', TOP3: 'СЭТГЭГДЛИЙН ТОП 3', 뜻풀이: 'НЭРИЙН УТГА' },
  vi: { 단독: '', TOP3: 'TOP 3 BÌNH LUẬN', 뜻풀이: 'Ý NGHĨA TÊN' },
  ja: { 단독: '', TOP3: 'コメント TOP 3', 뜻풀이: '名前の意味' },
  uz: { 단독: '', TOP3: 'IZOHLAR TOP 3', 뜻풀이: 'ISM MAʼNOSI' },
  'pt-BR': { 단독: '', TOP3: 'TOP 3 COMENTÁRIOS', 뜻풀이: 'SIGNIFICADO' },
  en: { 단독: '', TOP3: 'TOP 3 REQUESTS', 뜻풀이: 'NAME MEANING' },
};

export const LOCALE_UI: Record<Exclude<Lang, 'mn'>, LocaleUi> = {
  vi: {
    title: ['Tên tiếng Việt của bạn', 'viết bằng Hangul thế nào?'],
    hello: 'XIN CHÀO',
    myName: 'tên mình là',
    origSyl: (n) => `Tiếng Việt ${n} âm tiết`,
    koSyl: (n) => `→ Tiếng Hàn ${n} chữ!`,
    ruleHot: ['Âm cuối được tách', 'thành một chữ riêng!'],
    rulePlain: ['Mỗi âm tiết viết gọn', 'trong một ô vuông!'],
    yourName: 'Tên của bạn?',
    ask: ['Tên bạn viết bằng Hangul', 'sẽ trông thế nào?'],
    comment: 'Bình luận tên bạn bên dưới ↓',
    endTop: 'LƯỢT BẠN',
    endSub: 'tên tiếng Hàn',
    link: 'synk.im/name',
  },
  ja: {
    title: ['あなたの名前を', 'ハングルで書くと？'],
    hello: 'こんにちは',
    myName: 'わたしの名前',
    origSyl: (n) => `日本語 ${n}文字`,
    koSyl: (n) => `→ ハングル ${n}文字！`,
    ruleHot: ['伸ばす音やパッチムで', '文字数が変わります！'],
    rulePlain: ['1文字ずつ四角の中に', 'きれいに収まります！'],
    yourName: 'あなたの名前',
    ask: ['次は誰の名前を', 'ハングルで書こう？'],
    comment: 'コメント欄に名前を書いてね ↓',
    endTop: '次はあなた',
    endSub: 'ハングル名前',
    link: 'synk.im/name',
  },
  uz: {
    title: ['Ismingiz koreyscha', 'qanday yoziladi?'],
    hello: 'SALOM',
    myName: 'mening ismim',
    origSyl: (n) => `Oʻzbekcha ${n} boʻgʻin`,
    koSyl: (n) => `→ Hangulda ${n} boʻgʻin!`,
    ruleHot: ['Ayrim undoshlar', 'alohida boʻgʻin boʻladi!'],
    rulePlain: ['Har bir boʻgʻin', 'bitta katakka yoziladi!'],
    yourName: 'Sizning ismingiz?',
    ask: ['Keyingi videoda', 'kimning ismini yozamiz?'],
    comment: 'Ismingizni izohda yozing ↓',
    endTop: 'SIZNING NAVBAT',
    endSub: 'koreyscha ism',
    link: 'synk.im/name',
  },
  'pt-BR': {
    title: ['Como fica seu nome', 'escrito em coreano?'],
    hello: 'OLÁ',
    myName: 'meu nome é',
    origSyl: (n) => `Em português ${n} ${n === 1 ? 'sílaba' : 'sílabas'}`,
    koSyl: (n) => `→ Em Hangul ${n} ${n === 1 ? 'bloco' : 'blocos'}!`,
    ruleHot: ['Algumas consoantes', 'viram um bloco extra!'],
    rulePlain: ['Cada sílaba cabe', 'em um bloco coreano!'],
    yourName: 'Seu nome?',
    ask: ['Qual nome você quer ver', 'em Hangul agora?'],
    comment: 'Comente seu nome abaixo ↓',
    endTop: 'SUA VEZ',
    endSub: 'nome em Hangul',
    link: 'synk.im/name',
  },
  en: {
    title: ['How is your name', 'written in Korean?'],
    hello: 'HELLO',
    myName: 'my name is',
    origSyl: (n) => `In English: ${n} ${n === 1 ? 'syllable' : 'syllables'}`,
    koSyl: (n) => `→ In Hangul: ${n} ${n === 1 ? 'block' : 'blocks'}!`,
    ruleHot: ['Extra vowels turn', 'consonants into blocks!'],
    // 12-12 이해 시험(sonnet · haiku 둘 다 「stacks · block이 무슨 뜻인지 모름」): 이 편만 블록 = 음절을 바로 말한다
    rulePlain: ['One Korean block', '= one syllable!'],
    yourName: 'Your name?',
    ask: ['Whose name should we', 'write in Korean next?'],
    comment: 'Drop your name below ↓',
    endTop: 'YOUR TURN',
    endSub: 'in Hangul',
    link: 'synk.im/name',
  },
};
