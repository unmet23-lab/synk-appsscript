/* SYNK 사전예약 — 화면 글(한국어 · 영어 · 몽골어)과 폼 고정 값.
 * 원본: SYNK-appsscript/experiences/synk-reserve/src/copy.js
 * 2026-11-23 유호님 「온라인 반 계획은 철수하자. 앱 오픈을 집중해서 사전예약 받자」.
 * 2026-11-24 유호님 정정 「게임으로 이동하는 단락 부분만 바꿔달란거였어」: 첫 화면과 폼은 11-23 판 그대로, 맨 아래 단락만 바꾼다.
 * 같은 날 「게임이 하나도 재미없어보여 … 배경 색도 너무 후졌거든」으로 아래 단락을 미색 바탕의 장면 사진 이야기(B안)로, 발은 홈처럼 큰 synk로.
 * 2026-11-26 「지금은 너무 길어 … 시안 3개」 뒤 「다 하나만 해줘」: 아래 단락을 흰 바탕 「학생증」 판으로(꿈을 고르면 실제 게임 학생증이 뒤집힌다),
 * 「더 재밌어보이는 화면이나 공부를 재밌게할수있는 화면」으로 휴대폰 다섯 대(한글 따라 쓰기 · 학생증 · 1화 대답 · 튜터 퀴즈 · 내 팬)와 꿈 무대 띠.
 * 2026-12-07 유호님 「지금 우리 메인홈페이지 단락 3개로 나눠져있는것처럼 2개로 나눠서」 · 「짧은 설명이랑 같이 리디자인」(한쪽은 SYNK WORLD, 다른 쪽은 몽글 앱)
 *   · 「내용도 지금 기준에 맞춰 다시 작성」: 첫 화면을 홈의 세 칸 짜임 그대로 두 칸(SYNK WORLD · 몽글 앱)으로, 폼은 그 아래에서 앱을 고른다.
 *   학생증 · 휴대폰 다섯 대 · 꿈 무대 단락은 내렸다. 글은 결정 12-07 두 행(WORLD는 회화와 재미로 4급을 지키는 앱, 몽글 앱은 한글 0에서 4급까지 한 길)을 따른다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SynkReserveCopy = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // 홈페이지 문의 구글 폼(회사 서버가 5분마다 모아 Workspace 「문의 접수」에 올린다)의 질문 번호와 고정 값.
  // 고정 값은 폼의 선택지 글과 한 글자도 다르면 안 된다(app.test.js가 지킨다). 같은 폼을 /lab/topik4/(철수) · /ub/가 썼다.
  // 받는 쪽: docs/마케팅/온라인마케팅지도/engagement/company/website-inquiry-registration.mjs의 app-reserve 상품.
  const FORM = {
    action: 'https://docs.google.com/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/formResponse',
    email: 'emailAddress',
    type: 'entry.1425474537',
    body: 'entry.1372278933',
    consent: 'entry.1000387687',
    typeValue: '출시 소식 문의',
    consentValue: '위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.',
    marker: '[SYNK 사전예약]',
  };

  // 앱 이름표(12-07 유호님 「몽글 앱이라기보다 몽글의 하루 로 이름을 짓자」 · 「synk world 이름만 바꾸면 되겠다」).
  // 한글 첫걸음 앱은 12-09 유호님 「미리 서울로 해」로 「미리 서울」(Miri Seoul)이 됐다(「몽글하루」 선출원과 겹쳐 「몽글의 하루」를 내려놓음).
  // 회화 앱(옛 SYNK WORLD)은 12-07 유호님이 「나의 서울 드라마」(My Seoul Drama)로 정하셨다(「나의 인서울 드라마는 어떄?」 → 「「나의 서울 드라마」로 할까요?」에 「웅 진행해」).
  // 12-17 유호님이 두 이름을 다시 정하셨다: 미리 서울은 「SYNK HANGUL 365」, 나의 서울 드라마는 「SYNK LEVEL」(「솔리오 빼고 전부 앱 이름이 마음에 안들어서 … 이름좀 지어줄래 ?」).
  // 읽기는 싱크 한글 삼육오(받침 없음), 싱크 레벨(ㄹ 받침)이라 koFinal로 받침을 적는다. 세 언어 모두 라틴 글자 이름을 그대로 쓴다.
  // 화면에 보이는 앱 이름은 여기 한 곳에서만 바꾼다. 아래 글의 {world} · {mongle} 자리에 들어가고, 한국어 조사는 {mongle:과/와}처럼 적으면
  // 받침이 있을 때 앞, 없을 때 뒤를 붙인다(라틴 글자로 끝나는 이름이면 koFinal로 받침을 정해 둔다. 예: 옛 이름 SYNK WORLD는 「월드」라 false).
  // 몽골어 꼴은 {world.gen}(속격 -ын) · {world.acc}(대격 -ыг)처럼 이름마다 적어 둔다. 없는 꼴을 부르면 이 파일을 읽을 때 멈춘다.
  // 몽골어 문장 속 이름 자리(q · qgen · qacc)는 옛 이름이 보통 낱말이라 «» 따옴표로 묶던 자리다(12-08 카본). 지금 이름은 라틴 글자라
  // 따옴표 없이 쓰고 격 어미만 하이픈으로 붙인다(SYNK LEVEL-ийн). 보통 낱말로 된 이름이 다시 오면 따옴표 꼴을 여기에 적는다.
  // 바꾸지 않는 것: 등록 값(APPS record — 회사 서버가 앱마다 세는 열쇠)과 주소. 외부 안내 문서와 기존 배포 링크에 synk.im/world와 synk.im/path/app이
  // 걸려 있어(12-01 제출본) 이름이 바뀌어도 주소는 그대로 둔다(12-07 유호님 「하지만 링크는 그대로여야해」).
  // 마스코트 몽글을 부르는 말(「몽글과 매일」, 「몽글이랑 가자」, 「with Mongle」, 「Монгльтой」)은 앱 이름이 아니라 그대로 둔다.
  // 이름을 바꾸면 og.html(빌드가 채운다)과 1회용 체험의 제목(src/play/play.mjs · index.html 「서울행 · SYNK WORLD」)도 본다(README 「앱 이름 바꾸기」).
  const NAMES = {
    world: { ko: 'SYNK LEVEL', koFinal: true, en: 'SYNK LEVEL', mn: { base: 'SYNK LEVEL', gen: 'SYNK LEVEL-ийн', acc: 'SYNK LEVEL-ийг', q: 'SYNK LEVEL', qgen: 'SYNK LEVEL-ийн', qacc: 'SYNK LEVEL-ийг' } },
    mongle: { ko: 'SYNK HANGUL 365', koFinal: false, en: 'SYNK HANGUL 365', mn: { base: 'SYNK HANGUL 365', q: 'SYNK HANGUL 365' } },
  };
  const koHasFinal = (name, given) => {
    const c = name.charCodeAt(name.length - 1);
    return c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 !== 0 : Boolean(given);
  };
  const NAME_SLOT = /\{(world|mongle)(?:\.([a-z]+))?(?::([^{}/]+)\/([^{}]+))?\}/g;
  function nameIn(text, lang) {
    return text.replace(NAME_SLOT, (slot, id, form, withFinal, noFinal) => {
      const n = NAMES[id], v = n[lang];
      const name = typeof v === 'string' && !form ? v : v && typeof v === 'object' ? v[form || 'base'] : undefined;
      if (typeof name !== 'string' || !name) throw new Error(`앱 이름 꼴이 없어요: ${slot} (${lang})`);
      if (withFinal == null) return name;
      if (lang !== 'ko') throw new Error(`조사 자리는 한국어에만 써요: ${slot} (${lang})`);
      return name + (koHasFinal(name, n.koFinal) ? withFinal : noFinal);
    });
  }
  function fillNames(o, lang) {
    for (const k of Object.keys(o)) {
      if (typeof o[k] === 'string') o[k] = nameIn(o[k], lang);
      else if (o[k] && typeof o[k] === 'object') fillNames(o[k], lang);
    }
    return o;
  }

  // 앱 고르기(12-07 두 칸 판): 고른 앱이 문의 내용의 「관심」 줄에 한국어 등록 값(record)으로 적힌다. 「둘 다」는 두 앱을 목록 순서로 적는다.
  // 받는 쪽(website-inquiry-registration.mjs)이 이 값으로 앱마다 따로 센다. 화면 이름(ko · en · mn)은 위 이름표에서 온다.
  const APPS = [
    { id: 'mongle', record: '몽글 앱', ko: NAMES.mongle.ko, en: NAMES.mongle.en, mn: NAMES.mongle.mn.base },
    { id: 'world', record: 'SYNK WORLD', ko: NAMES.world.ko, en: NAMES.world.en, mn: NAMES.world.mn.base },
  ];
  // 고를 수 있는 세 칸: 앱 하나씩과 둘 다. 칸 이름은 글(app 키)에서 가져온다.
  const PICKS = { mongle: ['mongle'], world: ['world'], both: ['mongle', 'world'] };
  // 관심 값 목록(기록 순서). 솔리오 쪽(/reserve/solio/)은 늘 솔리오 하나를 보낸다(11-30 유호님 「솔리오 관심칸도 만들면 좋지않을까」).
  // 11-23~12-07 판의 한국어 · 유학 · 취업은 이 화면에서 내렸고, 받는 쪽은 앞서 들어온 등록을 읽으려고 그 값도 계속 받는다.
  const INTERESTS = [
    ...APPS,
    { id: 'solio', record: '솔리오', ko: '솔리오 앱', en: 'SOLIO app', mn: 'SOLIO', mainHidden: true },
  ];

  // 「미리 서울」 띠의 첫 주(12-07 「단촐하다」 뒤 두 앱 띠): 몽글 앱 첫 시안(docs/디자인/몽글앱_첫시안_20261204/README.md)의
  // 「첫날 가방 가게 … 일곱째 날 학교」 그대로다. word는 그날 켜지는 간판 낱말(모든 언어에서 한글), letters는 그날 새로 배우는 글자,
  // lit은 그날 켜지는 간판 조각(src/img/ms-<lit>.webp — 둘째 날은 빵과, 첫날 반만 읽던 가방의 「방」이 함께 켜진다).
  const DAYS = [
    { word: '가방', letters: 'ㅏ ㄱ ㄴ', lit: ['ga'] },
    { word: '빵', letters: 'ㅂ ㅇ', lit: ['ppang', 'bang'] },
    { word: '꽃', letters: 'ㅗ ㅊ ㄲ', lit: ['kkot'] },
    { word: '커피', letters: 'ㅓ ㅋ ㅍ ㅣ', lit: ['keopi'] },
    { word: '라면', letters: 'ㅕ ㄹ ㅁ', lit: ['ramyeon'] },
    { word: '책', letters: 'ㅐ', lit: ['chaek'] },
    { word: '학교', letters: 'ㅛ ㅎ', lit: ['hakgyo'] },
  ];

  // 솔리오 전용 사전예약 쪽(/reserve/solio/ — 11-30 유호님 「솔리오도 사전예약 신청 받는 페이지」). 폼과 동작은 이 쪽과 같고,
  // 아래 글만 바꾼다. 관심은 솔리오 하나로 보낸다. 한국어 · 영어만 있다(몽골어 화면은 영어로 연다).
  // 12-07 두 칸 판부터 바탕 글은 두 앱 이야기라서, 솔리오 쪽 첫 화면과 폼 제목 · 완료 글은 모두 여기에 둔다(솔리오 쪽 글은 11-30 판 그대로).
  const SOLIO = {
    ko: {
      title: '솔리오 사전예약 — 2027년 2월 출시',
      tag: '2027년 2월 정식 출시',
      formTitle: '이메일로 사전예약',
      doneBody: '2027년 2월 출시 때 {email} 주소로 알려 드립니다.',
      description: 'AI 1인 기업가를 위한 솔리오가 2027년 2월에 정식으로 문을 엽니다. 이메일을 남기시면 출시 때 가장 먼저 알려 드립니다.',
      h1: '솔리오 사전예약',
      lead: 'AI 1인 기업가에게 필요한 것을 솔리오 하나에 준비하고 있습니다. 2027년 2월에 정식으로 문을 엽니다. 이메일을 남기시면 출시 때 가장 먼저 알려 드립니다.',
      privacy: '모으는 것은 이메일, 솔리오 사전예약이라는 표시, 이 쪽에 들어온 링크 표시와 화면 언어입니다(이메일을 고쳐 다시 보내면 앞서 적은 이메일도). 솔리오 출시 안내 메일을 보내는 데만 쓰고, 안내를 보낸 뒤 지웁니다. 그 전에 지워 달라고 하시면 바로 지웁니다. Google Forms로 접수·보관됩니다. 동의하지 않으면 사전예약하지 않으셔도 됩니다.',
      shareText: 'AI 1인 기업가를 위한 솔리오가 2027년 2월에 출시합니다. 사전예약은 여기서 할 수 있어요.',
      imgAlt: '노랑 바탕 위에 새틴처럼 검은 솔리오 구가 놓여 있다.',
    },
    en: {
      title: 'Pre-register for SOLIO — launching February 2027',
      tag: 'Launching February 2027',
      formTitle: 'Pre-register with your email',
      description: 'SOLIO, the app for one-person AI companies, officially opens in February 2027. Leave your email and we’ll tell you first when it launches.',
      h1: 'Pre-register for SOLIO',
      lead: 'Everything a one-person AI company needs, coming together in SOLIO. It officially opens in February 2027. Leave your email and we’ll tell you first when it launches.',
      privacy: 'We collect your email, a note that this is a SOLIO pre-registration, which link brought you to this page and your screen language (and your earlier email if you correct it and send again). We use them only to send the SOLIO launch email, then delete them. Ask us before then and we’ll delete them right away. Responses are received and stored with Google Forms. If you don’t agree, you don’t have to pre-register.',
      shareText: 'SOLIO, the app for one-person AI companies, launches in February 2027. You can pre-register here.',
      // 바탕 영어 완료 글은 「when SYNK launches」라서 솔리오 이름으로 바꾼다(11-30 검수). 한국어 완료 글은 이름이 없어 그대로다.
      doneBody: 'We’ll email {email} when SOLIO launches in February 2027.',
      imgAlt: 'A satin-black SOLIO orb on a yellow background.',
    },
  };

  // 솔리오 안내(12-07 유호님 「솔리오 마스코트가 처음에 애니메이션 모션그래픽형식으로 나와서 안녕! 반가워 니 한국어 레벨은 머야?」 ·
  // 「솔리오가 몽글앱을 추천할지 synkworld를 추천해주면서 너에겐 이게 맞아」 · 「남은 앱은 옆에 보여주면서 어떤 앱인지 짤막하게 설명」).
  // 같은 날 「니가 만들어준 방식도 너무 마음에 들어」라서 두 칸 판을 버리지 않고 왼쪽에 솔리오 칸을 더한다. on이 false이거나 주소에 ?guide=0이면 두 칸 판 그대로다.
  // 추천: TOPIK 3급부터는 SYNK LEVEL(3급이면 4급을 따고, 4급이면 실력을 지킨다), 그 아래는 HANGUL 365(한글 첫 글자부터 2급까지) — 12-22 재설계(docs/한국어앱_재설계_20261222.md).
  // 대답은 추천을 고르는 데만 쓰고 폼에도 이 기기에도 남기지 않는다(개인정보 안내가 그대로인 까닭). why의 열쇠는 app.js guideWhyKey가 고른다.
  // 다른 SYNK 앱에서 급수를 알려 주시고 함께 쓰기를 켜신 분께는 묻지 않고 known으로 바로 권한다. 「다시 물어보기」를 누르시면 처음부터 묻는다.
  const GUIDE = {
    on: true,
    ko: {
      hello: '안녕! 딱 맞는 앱 골라 줄게. 한국어는 어느 정도야?',
      again: '좋아, 처음부터 다시! 한국어는 어느 정도야?',
      levels: [
        { id: 't0', label: '한글은 처음이야', say: '괜찮아, 다들 처음엔 그래!' },
        { id: 't1', label: '인사 정도는 할 수 있어', say: '좋아, 시작이 반이야!' },
        { id: 't3', label: '일상 대화는 해 (TOPIK 3급)', say: '오, 꽤 하는데?' },
        { id: 't4', label: '한국어 꽤 편해 (TOPIK 4급 이상)', say: '우와, 대단한데!' },
      ],
      where: '지금은 어디에서 지내?',
      places: [
        { id: 'kr', label: '한국에 살아', say: '그럼 매일이 회화 연습이겠다!' },
        { id: 'soon', label: '곧 한국에 가', say: '와, 설레겠다!' },
        { id: 'out', label: '한국 밖에 있어', say: '멀리서도 반가워!' },
      ],
      think: '음… 잠깐만.',
      found: { mongle: '찾았다! {mongle:이야/야}.', world: '찾았다! {world:이야/야}.' },
      known: { mongle: '급수를 알려 줘서 미리 골랐어! {mongle:이야/야}.', world: '급수를 알려 줘서 미리 골랐어! {world:이야/야}.' },
      why: {
        'mongle-t0': '처음이면 글자부터 차근차근 가는 게 제일 빨라.',
        'mongle-t1': '인사를 할 수 있으면 첫걸음은 이미 뗀 거야. 다음 걸음은 몽글이랑 가자.',
        'world-t3': '3급 다음은 4급이야. {world:이/가} 시험 날까지 하루 분량을 정해 줘.',
        'world-t4': '매일 조금씩 쓰면 지금 실력을 지킬 수 있어.',
        'world-kr': 'TOPIK 4급 실력이면 이제 자주 써야 유지돼. 한국 일상이 가장 좋은 연습이야.',
        'world-soon': '곧 한국에서 지낼 거지? 가서 바로 쓸 생활 회화를 놀듯이 미리 익혀 두자.',
        'world-out': '멀리 있어도 매일 조금씩 쓰면 4급 실력을 지킬 수 있어.',
      },
    },
    en: {
      hello: 'Hi! I’ll help pick your app. How’s your Korean?',
      again: 'Okay, from the top! How’s your Korean?',
      levels: [
        { id: 't0', label: 'Hangul is new to me', say: 'That’s okay, everyone starts there!' },
        { id: 't1', label: 'I can say hello', say: 'Nice, you’ve already started!' },
        { id: 't3', label: 'Everyday chats are fine (TOPIK 3)', say: 'Ooh, not bad at all!' },
        { id: 't4', label: 'Comfortable in Korean (TOPIK 4+)', say: 'Wow, impressive!' },
      ],
      where: 'Where are you living now?',
      places: [
        { id: 'kr', label: 'I live in Korea', say: 'So every day is conversation practice!' },
        { id: 'soon', label: 'I’m moving to Korea soon', say: 'How exciting!' },
        { id: 'out', label: 'I’m outside Korea', say: 'Hello from far away!' },
      ],
      think: 'Hmm… one sec.',
      found: { mongle: 'Got it! {mongle} is the one.', world: 'Got it! {world} is the one.' },
      known: { mongle: 'You told us your level, so I picked ahead! {mongle} is the one.', world: 'You told us your level, so I picked ahead! {world} is the one.' },
      why: {
        'mongle-t0': 'When you’re new, going letter by letter is the fastest way.',
        'mongle-t1': 'If you can say hello, you’ve already taken the first step. Take the next one with Mongle.',
        'world-t3': 'After Level 3 comes Level 4. {world} works out how much to study each day until your test.',
        'world-t4': 'A little Korean every day keeps the level you have.',
        'world-kr': 'At TOPIK Level 4, using it often is what keeps it. Life in Korea is your practice ground.',
        'world-soon': 'Moving to Korea soon? Get a head start on the everyday Korean you’ll use there, the fun way.',
        'world-out': 'Even far away, a little Korean every day keeps your Level 4.',
      },
    },
    mn: {
      hello: 'Сайн уу! Чамд тохирох аппыг олж өгье. Солонгос хэл чинь ямар түвшинд байна вэ?',
      again: 'За, дахиад эхнээс нь! Солонгос хэл чинь ямар түвшинд байна?',
      levels: [
        { id: 't0', label: 'Солонгос үсгийг анх удаа сурч байна', say: 'Зүгээр, бүгд л анх ингэж эхэлдэг!' },
        { id: 't1', label: 'Дөнгөж мэндэлж л чадна', say: 'Сайн байна, эхэлсэн нь л чухал!' },
        { id: 't3', label: 'Өдөр тутмын сэдвээр ярилцаж чадна (TOPIK 3)', say: 'Өө, нэлээн сайн байна шүү!' },
        { id: 't4', label: 'Солонгосоор чөлөөтэй ярина (TOPIK 4+)', say: 'Ваа, гайхалтай!' },
      ],
      where: 'Одоо хаана амьдарч байна?',
      places: [
        { id: 'kr', label: 'Солонгост амьдардаг', say: 'Тэгвэл өдөр бүр ярианы дасгал хийж байгаа юм байна!' },
        { id: 'soon', label: 'Удахгүй Солонгос руу явна', say: 'Ваа, сэтгэл догдолж байгаа байх даа!' },
        { id: 'out', label: 'Солонгосоос өөр оронд байна', say: 'Хол байгаа ч танилцсандаа баяртай байна!' },
      ],
      think: 'Хм… түр хүлээгээрэй.',
      found: { mongle: 'Оллоо! Чамд {mongle.q} тохирно.', world: 'Оллоо! Чамд яг тохирох нь {world.q}.' },
      known: { mongle: 'Түвшнээ хэлсэн болохоор чинь урьдчилаад сонгочихлоо! Чамд {mongle.q} тохирно.', world: 'Түвшнээ хэлсэн болохоор чинь урьдчилаад сонгочихлоо! Чамд яг тохирох нь {world.q}.' },
      why: {
        'mongle-t0': 'Шинээр эхэлж байгаа бол үсэг үсгээр нь алхам алхмаар явах нь хамгийн хурдан.',
        'mongle-t1': 'Мэндэлж чаддаг бол эхний алхмаа аль хэдийн хийжээ. Дараагийн алхмаа Монгльтой хамт хийе.',
        'world-t3': '3-р түвшний дараагийн шат бол 4-р түвшин. {world.q} нь шалгалтын өдөр хүртэл өдөрт хэдэн минут хичээллэхийг чинь тооцож өгнө.',
        'world-t4': 'Солонгос хэлээ өдөр бүр жаахан ч гэсэн хэрэглэвэл одоогийн түвшнээ хадгалж чадна.',
        'world-kr': 'TOPIK 4-р түвшинтэй бол хэлээ байнга хэрэглэж байж түвшнээ хадгална. Солонгос дахь өдөр тутмын амьдрал чинь хамгийн сайн дадлага болно.',
        'world-soon': 'Удахгүй Солонгост очиж амьдрах гэж байгаа биз дээ? Тэнд очоод шууд хэрэглэх өдөр тутмын харилцан яриаг тоглонгоо урьдчилан сураарай.',
        'world-out': 'Хол байсан ч өдөр бүр бага багаар хэрэглэвэл 4-р түвшнээ хадгалж чадна.',
      },
    },
  };

  // 바탕 글: 두 칸 첫 화면(SYNK WORLD · 몽글 앱), 앱 고르기 폼, 완료 판, 발. 솔리오 쪽도 폼 · 오류 · 발 글을 여기서 빌려 쓴다.
  // 문구 원칙: 읽는 사람이 얻는 것을 평범한 말로 쓰고, 아직 사실이 아닌 약속(「1년이면 4급」, 몽글 앱 출시 날짜)은 적지 않는다.
  // SYNK LEVEL의 2027년 2월 정식 출시는 결정 11-21 · 12-04 그대로다. 4급 과정의 첫 두 주는 synk.im/level/에서 먼저 열었다(12-22 재설계).
  const ko = {
    htmlLang: 'ko',
    record: '한국어',
    title: '한국어 학습 앱 {mongle:과/와} {world} 사전예약',
    description: '한글 첫 글자부터 토픽 2급까지 배우는 {mongle:과/와} 토픽 4급을 따려는 사람을 위한 {world}. 이메일을 남기면 출시 소식을 알려 드립니다.',
    langLabel: '화면 언어',
    logoLabel: 'SYNK 홈',
    pageLabel: '사전예약',
    h1: '한국어 학습 앱 {mongle:과/와} {world} 사전예약',
    worldKicker: '토픽 4급을 따려는 사람을 위한',
    worldSay: '날마다 듣기, 읽기, 쓰기를 공부하고 K드라마 주인공이 되어 말하기도 연습해요.',
    worldWhen: '2027년 2월 정식 출시',
    worldAlt: '비에 젖은 저녁 서울 골목에서 드라마를 찍는 두 배우가 투명 우산을 함께 쓰고 웃는다. 곁에는 카메라와 붐 마이크, 슬레이트가 있다.',
    mongleKicker: '한글을 처음 배우는 사람을 위한',
    mongleSay: '한글 첫 글자부터 TOPIK 2급까지, 몽글과 매일 한 걸음씩 가요.',
    mongleWhen: '2027년 2월 출시',
    mongleAlt: '분홍빛 새벽 서울 골목에 여행 가방을 든 몽글이 막 도착했고, 옆 가게의 「가방」 간판 글자가 한 자씩 노랗게 켜진다. 펠트로 만든 장면이다.',
    notice: 'TOPIK 4급 온라인 반은 열지 않기로 했습니다. 관심을 보내 주셔서 감사합니다. 대신 준비 중인 두 앱의 출시 소식을 받아 보세요.',
    signTitle: '출시 소식을 가장 먼저 받아 보세요',
    signLead: '이메일을 남기시면 고른 앱이 나올 때 알려 드려요.',
    appLabel: '어느 앱 소식을 받을까요?',
    appBoth: '둘 다',
    emailLabel: '이메일',
    privacyWhatK: '받는 것',
    privacyWhat: '이메일, 고른 앱, 들어온 링크 표시, 화면 언어(이메일을 고쳐 다시 보내면 앞서 적은 이메일도)',
    privacyUseK: '쓰는 곳',
    privacyUse: '고른 앱의 출시 안내 메일에만 씁니다. 광고 메일은 보내지 않습니다.',
    privacyKeepK: '보관',
    privacyKeep: 'Google Forms에 보관하고, 마지막 안내를 보낸 뒤 지웁니다. 그 전이라도 말씀하시면 바로 지웁니다.',
    privacyNo: '동의하지 않으셔도 되며, 그때는 사전예약이 되지 않습니다.',
    privacyLink: '개인정보 처리방침',
    // 화면은 이 쪽의 목적(출시 안내)을 밝힌다. 폼에는 폼에 고정된 동의 선택지 글(FORM.consentValue)이 기록된다 — 영어 · 몽골어 화면과 같은 방식(11-23 검수).
    consent: '위 안내를 읽고, 출시 안내를 위한 개인정보 수집·이용에 동의합니다.',
    submit: '사전예약하기',
    sending: '보내는 중…',
    note: '확인 메일은 따로 보내지 않습니다. 광고 메일도 보내지 않습니다.',
    errApp: '소식을 받을 앱을 골라 주세요.',
    errEmail: '이메일 주소를 다시 확인해 주세요.',
    errConsent: '안내에 동의해야 사전예약할 수 있습니다.',
    errTooFast: '잠시 뒤에 다시 눌러 주세요.',
    errSend: '보내지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요. 계속 안 되면 hello@synk.im으로 메일을 보내 주세요.',
    doneTitle: '사전예약이 접수되었습니다',
    doneMongle: '{mongle:이/가} 나오면 {email} 주소로 알려 드립니다.',
    doneWorld: '{world:이/가} 2027년 2월에 정식으로 열리면 {email} 주소로 알려 드립니다.',
    doneBoth: '두 앱이 나올 때마다 {email} 주소로 알려 드립니다.',
    again: '이메일을 잘못 적었다면 다시 적기',
    share: '친구에게 보내기',
    copied: '주소를 복사했습니다.',
    shareText: '한국어 학습 앱 {mongle:과/와} {world}의 출시 소식을 사전예약으로 먼저 받을 수 있어요.',
    go: '{world} 드라마 회화 미리 해 보기',
    home: 'SYNK 홈',
    footLabel: '바닥 메뉴',
    privacyFoot: '개인정보 처리방침',
    terms: '이용약관',
    // 솔리오 안내 칸의 고정 글(묻고 답하는 글은 위 GUIDE.ko)
    guideLabel: '솔리오가 나한테 맞는 앱을 골라 줘요',
    guideName: '솔리오',
    guidePicked: '너에겐 이게 맞아',
    guideGo: '이 앱 소식 받기',
    guideAgain: '다시 물어보기',
    guideSkip: '질문 없이 볼게',
    // 두 앱 띠(12-07 유호님 「지금 좀 단촐하고 좀 뭔가 아쉬워」): 첫 화면과 폼 사이에서 두 앱을 실제로 보인다. 글은 카본이 짓는다(대외 글쓰기 규칙).
    wiTitle: '직접 말하며 이어\u00a0가는 대학 생활', // 「이어 가는」은 한 덩이로 둔다(휴대폰에서 「이어 / 가는」으로 갈렸다, 12-08 qa42)
    wiLead: '배우를 꿈꾸는 신입생이 되어 캠퍼스 대화를 소리 내어 말하며 첫 주연 시사회 객석을 채워요.',
    wiStep1: '한국에서의 내 모습', wiStep1Say: '얼굴을 골라 사진을 찍으면 새솔대학교 학생증이 나와요.',
    wiStep2: '1화 개강 첫날', wiStep2Say: '영어 뜻을 보며 빈칸을 채워 말하고 녹음을 다시 들어요.',
    wiStep3: '학생 영화 옥상 촬영', wiStep3Say: '친구와 대화를 주고받으며 내 말로 바꿔 대답해도 돼요.',
    wiStep4: '객석에 모이는 내 팬', wiStep4Say: '말한 줄마다 빈 시사회 객석에 팬이 한 사람씩 앉아요.',
    wiNote: '개발 중인 앱을 녹화한 화면이라 출시 때는 달라질 수 있어요.',
    wiTry: '로그인 없이 1화 미리 해 보기',
    wiVideo: '{world} 앱에서 학생증을 받고 캠퍼스 대화를 마이크로 말하며 시사회 객석을 채우는 네 단계 실제 녹화 영상',
    miTitle: '하루에 간판 하나씩 읽는 첫 7일',
    miLead: '글자 조각으로 몽글의 틀린 주문을 고치면 간판에 불이 켜지고, 학교까지 읽으면 길의 색이 살아나요.',
    miDay: '{n}일째',
    miNew: '새 글자',
    miNote: '개발 중인 앱 화면이라 출시 때는 달라질 수 있어요.',
    miAlt: '아래 버스 정류장에서 위 학교까지 일곱 가게가 이어진 펠트 동네 비탈길 그림입니다. 몽글이 하루에 한 가게씩 올라가며 읽게 된 한글 간판 글자에 따뜻한 불이 켜집니다.',
    miGloss: '-',
    bdPause: '멈추기',
    bdPlay: '이어 보기',
  };

  const en = {
    htmlLang: 'en',
    record: '영어',
    title: 'Pre-register for Korean learning apps {mongle} and {world}',
    description: '{mongle} takes you from your first Hangul letter to TOPIK Level 2, and {world} is for people working toward TOPIK Level 4. Leave your email and we’ll let you know when they launch.',
    langLabel: 'Language',
    logoLabel: 'SYNK home',
    pageLabel: 'Pre-register',
    h1: 'Pre-register for Korean learning apps {mongle} and {world}',
    worldKicker: 'For people working toward TOPIK Level 4',
    worldSay: 'Study listening, reading, and writing every day, and practice speaking as the star of a K-drama.',
    worldWhen: 'Officially opens February 2027',
    worldAlt: 'Two actors laugh under a shared clear umbrella while filming a drama on a rain-soaked evening street in Seoul, with a camera, a boom mic and a clapperboard beside them.',
    mongleKicker: 'For people learning Hangul from scratch',
    mongleSay: 'From your first Hangul letter to TOPIK Level 2, one step a day with Mongle.',
    mongleWhen: 'Opens February 2027',
    mongleAlt: 'A pink dawn in a Seoul side street. Mongle has just arrived with a suitcase, and the letters on the 가방 (bag) shop sign next door light up one by one. A scene made of felt.',
    notice: 'We’ve decided not to open the TOPIK Level 4 online class. Thank you for your interest. Instead, get launch news for the two apps we’re building.',
    signTitle: 'Be the first to hear when they launch',
    signLead: 'Leave your email and we’ll let you know when the app you pick launches.',
    appLabel: 'Which app should we tell you about?',
    appBoth: 'Both',
    emailLabel: 'Email',
    privacyWhatK: 'What we collect',
    privacyWhat: 'Your email, the app you pick, which link brought you here and your screen language (and your earlier email if you correct it and send again)',
    privacyUseK: 'What it’s for',
    privacyUse: 'Only the launch email for the app you pick. We don’t send marketing email.',
    privacyKeepK: 'How long',
    privacyKeep: 'Stored with Google Forms and deleted after the last launch email, or right away if you ask us sooner.',
    privacyNo: 'You don’t have to agree, but then we can’t pre-register you.',
    privacyLink: 'Privacy policy (Korean · English)',
    consent: 'I have read the notice above and agree to the collection and use of my personal information.',
    submit: 'Pre-register',
    sending: 'Sending…',
    note: 'We won’t send a confirmation email or any marketing email.',
    errApp: 'Please pick an app.',
    errEmail: 'Please check your email address.',
    errConsent: 'Please agree to the notice to pre-register.',
    errTooFast: 'Please wait a moment and try again.',
    errSend: 'We couldn’t send it. Check your internet connection and try again. If it still fails, email hello@synk.im.',
    doneTitle: 'You’re pre-registered',
    doneMongle: 'We’ll email {email} when {mongle} launches.',
    doneWorld: 'We’ll email {email} when {world} officially opens in February 2027.',
    doneBoth: 'We’ll email {email} when each app launches.',
    again: 'Typed the wrong email? Enter it again',
    share: 'Send to a friend',
    copied: 'Link copied.',
    shareText: 'You can pre-register for launch news about Korean learning apps {mongle} and {world}.',
    go: 'Try {world} scenes now',
    home: 'SYNK home',
    footLabel: 'Footer',
    privacyFoot: 'Privacy',
    terms: 'Terms',
    guideLabel: 'SOLIO helps you find the app that fits you',
    guideName: 'SOLIO',
    guidePicked: 'This one’s for you',
    guideGo: 'Get news for this app',
    guideAgain: 'Ask me again',
    guideSkip: 'Skip the questions',
    wiTitle: 'Campus life, spoken out loud',
    wiLead: 'Start college as an aspiring actor, speak campus conversations out loud, and fill your first premiere.',
    wiStep1: 'My look in Korea', wiStep1Say: 'Pick a face, snap your photo, and get your Saesol University ID.',
    wiStep2: 'Ep. 1: First day', wiStep2Say: 'Read the English meaning, fill blanks out loud, and replay your voice.',
    wiStep3: 'Rooftop film shoot', wiStep3Say: 'Trade lines with a friend on set, or answer in your own words.',
    wiStep4: 'Fans at the premiere', wiStep4Say: 'Every line you speak puts another fan in a seat for your premiere.',
    wiNote: 'Recorded from a build in development, so screens may change before launch.',
    wiTry: 'Try Episode 1 without signing in',
    wiVideo: 'Screen recordings of four steps in {world}: getting a student ID, recording cafeteria dialogue, filming a rooftop scene, and filling premiere seats with fans.',
    miTitle: 'First week: one sign a day',
    miLead: 'Fix Mongle’s wrong orders with letter pieces to light up each sign and restore color all the way to school.',
    miDay: 'Day {n}',
    miNew: 'New letters',
    miNote: 'Based on an app still in development, so details may change at launch.',
    miAlt: 'A felt illustration of a neighborhood hill with seven shops leading from a bus stop at the bottom to a school at the top. As Mongle climbs one shop each day, warm lights turn on in the Hangul sign letters read that day.',
    miGloss: 'bag|bread|flower|coffee|ramen|book|school',
    bdPause: 'Pause',
    bdPlay: 'Play',
  };

  // 몽골어는 tools/몽골어대조.js(역번역 · 문법 · 맞춤법)와 사람 뜻 확인을 거친다. SYNK WORLD는 라틴 글자 그대로다.
  // 몽글은 10-19 결정의 몽골어 이름 「Монгль」로 쓴다(브랜드 오프닝 몽골어 글과 같은 표기). 몽골어 검문의 문법 층이 「Монгол의 오타 같다」고 짚어도 바꾸지 않는다.
  const mn = {
    htmlLang: 'mn',
    record: '몽골어',
    title: 'Солонгос хэл сурах {mongle.q} болон {world.qgen} урьдчилсан бүртгэл',
    description: '{mongle.q} бол солонгос үсгийг анхнаас нь эхлээд TOPIK-ийн 2-р түвшин хүртэл сурах апп, харин {world.q} бол TOPIK-ийн 4-р түвшинд тэнцэхийг зорьж буй хүмүүст зориулсан апп юм. Имэйлээ үлдээвэл нээгдэх үед нь мэдэгдэнэ.',
    langLabel: 'Хэл',
    logoLabel: 'SYNK нүүр хуудас',
    pageLabel: 'Урьдчилсан бүртгэл',
    h1: 'Солонгос хэл сурах {mongle.q} болон {world.qgen} урьдчилсан бүртгэл',
    worldKicker: 'TOPIK-ийн 4-р түвшинд тэнцэхийг зорьж буй хүмүүст зориулсан',
    worldSay: 'Сонсох, унших, бичих хэсэгт өдөр бүр бэлдэж, солонгос олон ангит киноны гол дүр болж ярианы дасгал хийнэ.',
    worldWhen: '2027 оны 2-р сард албан ёсоор нээгдэнэ',
    worldAlt: 'Бороонд норсон оройн Сөүлийн гудамжинд драмын зураг авалтын үеэр хоёр жүжигчин нэг тунгалаг шүхрийн дор инээлдэж байна. Хажууд нь камер, урт иштэй микрофон, зураг авалтын самбар бий.',
    mongleKicker: 'Солонгос үсгийг анх удаа сурч буй хүмүүст зориулсан',
    mongleSay: 'Солонгос цагаан толгойн эхний үсгээс TOPIK 2-р түвшин хүртэл Монгльтой хамт өдөр бүр нэг алхам ахина.',
    mongleWhen: '2027 оны 2-р сард нээгдэнэ',
    mongleAlt: 'Үүрийн ягаан гэгээтэй Сөүлийн гудамжинд аяллын цүнхээ барьсан Монгль дөнгөж ирлээ. Хажуугийн дэлгүүрийн 가방 (цүнх) гэсэн хаягийн үсгүүд нэг нэгээрээ асна. Бүгдийг нь эсгийгээр хийсэн.',
    notice: 'TOPIK 4-р түвшний онлайн ангийг нээхгүй байхаар шийдлээ. Сонирхсонд баярлалаа. Оронд нь бидний бэлтгэж буй хоёр аппын нээлтийн мэдээг аваарай.',
    signTitle: 'Нээлтийн мэдээг хамгийн түрүүнд аваарай',
    signLead: 'Имэйлээ үлдээвэл сонгосон апп тань нээгдэх үед мэдэгдэнэ.',
    appLabel: 'Аль аппын мэдээг авах вэ?',
    appBoth: 'Хоёуланг нь',
    emailLabel: 'Имэйл',
    privacyWhatK: 'Цуглуулах мэдээлэл',
    privacyWhat: 'Имэйл, сонгосон апп, орж ирсэн холбоос, хуудасны хэл (имэйлээ засаад дахин илгээвэл өмнөх имэйл ч багтана)',
    privacyUseK: 'Ашиглах зорилго',
    privacyUse: 'Зөвхөн сонгосон аппын нээлтийн мэдэгдэл илгээхэд ашиглана. Сурталчилгааны имэйл илгээхгүй.',
    privacyKeepK: 'Хадгалах хугацаа',
    privacyKeep: 'Google Forms-д хадгалж, сүүлийн мэдэгдлийг илгээсний дараа устгана. Түүнээс өмнө хүсвэл даруй устгана.',
    privacyNo: 'Зөвшөөрөхгүй байж болно. Энэ тохиолдолд урьдчилсан бүртгэл хийгдэхгүй.',
    privacyLink: 'Хувийн мэдээллийн бодлого (солонгос, англи)',
    consent: 'Дээрх мэдээлэлтэй танилцсан бөгөөд миний хувийн мэдээллийг цуглуулж, ашиглахыг зөвшөөрч байна.',
    submit: 'Урьдчилан бүртгүүлэх',
    sending: 'Илгээж байна…',
    note: 'Баталгаажуулах имэйл болон сурталчилгааны имэйл илгээхгүй.',
    errApp: 'Мэдээ авах аппаа сонгоно уу.',
    errEmail: 'Имэйл хаягаа дахин шалгана уу.',
    errConsent: 'Урьдчилан бүртгүүлэхийн тулд хувийн мэдээлэл цуглуулахыг зөвшөөрнө үү.',
    errTooFast: 'Түр хүлээгээд дахин дарна уу.',
    errSend: 'Илгээж чадсангүй. Интернэт холболтоо шалгаад дахин дарна уу. Болохгүй бол hello@synk.im хаяг руу имэйл бичнэ үү.',
    doneTitle: 'Урьдчилсан бүртгэлийг хүлээн авлаа',
    doneMongle: '{mongle.q} нээгдэхэд {email} хаягаар мэдэгдэнэ.',
    doneWorld: '{world.q} 2027 оны 2-р сард албан ёсоор нээгдэхэд {email} хаягаар мэдэгдэнэ.',
    doneBoth: 'Апп тус бүр нээгдэх үед {email} хаягаар мэдэгдэнэ.',
    again: 'Имэйлээ буруу бичсэн бол дахин оруулах',
    share: 'Найздаа илгээх',
    copied: 'Холбоосыг хуулсан.',
    shareText: 'Урьдчилан бүртгүүлбэл солонгос хэл сурах {mongle.q} болон {world.qgen} нээлтийн мэдээг хамгийн түрүүнд авах боломжтой.',
    go: '{world.qgen} яриаг одоо туршиж үзэх',
    home: 'SYNK нүүр хуудас',
    footLabel: 'Доод цэс',
    privacyFoot: 'Хувийн мэдээллийн бодлого',
    terms: 'Үйлчилгээний нөхцөл',
    guideLabel: 'Чамд тохирох аппыг SOLIO олж өгнө',
    guideName: 'SOLIO',
    guidePicked: 'Чамд яг тохирно',
    guideGo: 'Энэ аппын нээлтийн мэдээг авах',
    guideAgain: 'Дахин асуух',
    guideSkip: 'Асуултгүйгээр үзэх',
    wiTitle: 'Өөрөө ярьж өрнүүлэх оюутны амьдрал',
    wiLead: 'Жүжигчин болох мөрөөдөлтэй шинэ оюутан болж, оюутны хотхонд өрнөх харилцан ярианд дүрийнхээ үгийг чангаар хэлэнгээ гол дүрд нь тоглосон анхны киноныхоо нээлтийн танхимыг фэнүүдээр дүүргэнэ.',
    wiStep1: 'Солонгос дахь миний төрх', wiStep1Say: 'Царайгаа сонгоод зураг дарахад Сэсол их сургуулийн оюутны үнэмлэх гарна.',
    wiStep2: '1-р анги: Эхний өдөр', wiStep2Say: 'Монгол утгыг харж хоосон зайг нөхөн хэлээд бичлэгээ дахин сонсоно.',
    wiStep3: 'Дээвэр дээрх зураг авалт', wiStep3Say: 'Найзтайгаа харилцан ярилцаж, өөрийн үгээр өөрчлөн хариулж болно.',
    wiStep4: 'Танхимд цуглах миний фэнүүд', wiStep4Say: 'Дүрийнхээ үгийн шинэ хэсгийг хэлэх бүрд нэг фэн нээлтийн танхимын хоосон суудалд ирж сууна.',
    wiNote: 'Энэ нь хөгжүүлж буй аппын бичлэг тул албан ёсоор нээгдэхэд харагдах байдал нь өөрчлөгдөж магадгүй.',
    wiTry: 'Нэвтрэхгүйгээр 1-р ангийг туршиж үзэх',
    wiVideo: 'Оюутны үнэмлэх авах, цайны газарт микрофоноор ярих, дээвэр дээрх кино зураг авалтад оролцох, нээлтийн танхимын суудлыг фэнүүдээр дүүргэх дөрвөн алхмыг харуулсан {world.qgen} дэлгэцийн бичлэг.',
    miTitle: 'Өдөрт нэг хаяг унших эхний 7 өдөр',
    miLead: 'Үсэг эвлүүлэн Монглийн андуурсан захиалгыг засахад дэлгүүрийн хаяг гэрэлтэж, сургууль хүртэлх хаягуудыг нэг нэгээр нь уншихад гудамжны өнгө сэргэнэ.',
    miDay: '{n}-р өдөр',
    miNew: 'Шинэ үсэг',
    miNote: 'Энэ нь хөгжүүлж буй аппын дэлгэц тул албан ёсоор нээгдэхэд харагдах байдал нь өөрчлөгдөж магадгүй.',
    miAlt: 'Доод талын автобусны буудлаас дээд талын сургууль хүртэл долоон дэлгүүр эгнэсэн, эсгийгээр хийсэн налуу гудамжны зураг. Монгль өдөрт нэг дэлгүүрээр өгсөхөд тухайн өдөр уншсан солонгос хаягийн үсгүүдэд дулаан гэрэл асна.',
    miGloss: 'цүнх|талх|цэцэг|кофе|гоймон|ном|сургууль',
    bdPause: 'Зогсоох',
    bdPlay: 'Үргэлжлүүлэх',
  };

  const LANGS = ['ko', 'en', 'mn'];
  // 이름 자리를 이 파일을 읽는 순간 채운다(화면 · 시험 · 빌드가 모두 채운 글을 본다). 남은 {world} · {mongle}이 있으면 시험이 막는다.
  for (const l of LANGS) { fillNames({ ko, en, mn }[l], l); fillNames(GUIDE[l], l); }

  return { FORM, NAMES, APPS, PICKS, INTERESTS, SOLIO, GUIDE, DAYS, ko, en, mn, LANGS, LANG_NAMES: { ko: '한국어', en: 'English', mn: 'Монгол' }, nameIn };
});
