// 「여기서도 쓸까요?」 카드. 처음으로 다른 SYNK 앱을 여실 때 한 번만 나온다. 답하신 뒤에는 앱의 맨 아래나 메뉴에서 켜고 끈다.
// 무엇을 가져오는지만 말한다. 어떻게 쓰이는지는 바로 다음 화면이 보여 준다. 앱마다 글꼴과 모양이 달라도 같은 카드가 나오도록 그늘 나무(shadow) 안에 그린다.
// 글을 고치면 fonts.py로 글꼴을 다시 굽는다. 빠진 글자가 있으면 me.test.mjs가 알린다.

export const FROM = {
  ko: { level: 'LEVEL에서', mock: '모의시험에서', cost: '유학 비용 확인에서', path: '유학 앱에서', world: '학교에서', travel: '서울 하루에서' },
  en: { level: 'from LEVEL', mock: 'from the mock test', cost: 'from the cost check', path: 'from PATH', world: 'from the LEVEL school', travel: 'from Seoul Day' },
  mn: { level: 'SYNK LEVEL дээр', mock: 'Жишиг шалгалтад', cost: 'Зардлын тооцоон дээр', path: 'PATH дээр', world: '«LEVEL сургууль» дээр', travel: '«Сөүл хотод нэг өдөр» дээр' },
};
export const WHAT = {
  ko: { grade: '알려 주신 급수를', exam: '정하신 시험 날을', aim: '고르신 목표를', fund: '적으신 돈을', weak: '아쉬웠던 영역을', words: '놓치신 말을', trip: '정하신 날을', place: '알려 주신 곳을', script: '알려 주신 것을', name: '적으신 이름을' },
  en: { grade: 'Your TOPIK level', exam: 'Your test date', aim: 'Your goal', fund: 'Your budget', weak: 'Your weakest section', words: 'The words you missed', trip: 'Your travel date', place: 'Where you live now', script: 'What you told us', name: 'Your name' },
  mn: { grade: 'оруулсан TOPIK түвшнээ', exam: 'сонгосон шалгалтын өдрөө', aim: 'сонгосон зорилгоо', fund: 'оруулсан төсвийн дүнгээ', weak: 'оноо бага гарсан хэсгээ', words: 'буруу хариулсан үгсээ', trip: 'сонгосон очих өдрөө', place: 'оруулсан амьдарч буй газраа', script: 'оруулсан мэдээллээ', name: 'оруулсан нэрээ' }, // 돈은 төсвийн дүн(예산 금액)으로 적는다. мөнгө(돈)를 여기서도 쓰냐고 여쭈면 돈이 나가는 말로 읽힌다
};
export const SAY = {
  ko: {
    ask: '여기서도 쓸까요?', yes: '네, 함께 쓸게요', no: '아니요, 따로 쓸게요', too: '적어 주신 이름도 함께 가져와요. ',
    why: { page: '알려 주신 것은 SYNK 앱끼리만 쓰고, 이 화면 맨 아래에서 언제든 끄실 수 있어요.', menu: '알려 주신 것은 SYNK 앱끼리만 쓰고, 메뉴에서 언제든 끄실 수 있어요.', set: '알려 주신 것은 SYNK 앱끼리만 쓰고, 설정에서 언제든 끄실 수 있어요.', mine: '알려 주신 것은 SYNK 앱끼리만 쓰고, 내 정보에서 언제든 끄실 수 있어요.' }, // set은 학교, mine은 유학 앱의 자리다. 유학 앱에는 몽골어가 없다
    name: 'SYNK 앱끼리 함께 쓰기', on: '다른 SYNK 앱에서 알려 주신 것도 함께 쓰고 있어요', off: '이 앱에서 알려 주신 것만 쓰고 있어요', stop: '따로 쓰기', join: '함께 쓰기', undo: '원래대로',
  },
  en: {
    ask: 'Use it here too?', yes: 'Yes, use it here', no: 'No, keep it separate', too: 'We’ll bring your name along too. ',
    why: { page: 'Only SYNK apps use what you tell us. You can turn this off anytime at the bottom of this page.', menu: 'Only SYNK apps use what you tell us. You can turn this off anytime in the menu.', set: 'Only SYNK apps use what you tell us. You can turn this off anytime in Settings.', mine: 'Only SYNK apps use what you tell us. You can turn this off anytime in Profile.' },
    name: 'Share across SYNK apps', on: 'Also using what you told other SYNK apps', off: 'Using only what you told this app', stop: 'Turn off', join: 'Turn on', undo: 'Undo',
  },
  mn: {
    ask: 'энд бас ашиглах уу?', yes: 'Тийм, энд бас ашиглая', no: 'Үгүй, тусад нь байлгая', too: 'Бичсэн нэрийг тань энд бас ашиглана. ',
    why: { page: 'Таны оруулсан мэдээллийг зөвхөн SYNK\u2011ийн аппууд ашиглана. Хүссэн үедээ үүнийг энэ хуудасны хамгийн доод хэсгээс унтрааж болно.', menu: 'Таны оруулсан мэдээллийг зөвхөн SYNK\u2011ийн аппууд ашиглана. Хүссэн үедээ үүнийг цэсээс унтрааж болно.', set: 'Таны оруулсан мэдээллийг зөвхөн SYNK\u2011ийн аппууд ашиглана. Хүссэн үедээ үүнийг тохиргооноос унтрааж болно.' },
    name: 'Мэдээллээ SYNK-ийн аппуудад хамтад нь ашиглах', on: 'SYNK-ийн бусад апп дээр оруулсан мэдээллийг тань энд мөн ашиглаж байна', off: 'Зөвхөн энэ апп дээр оруулсан мэдээллийг тань ашиглаж байна', stop: 'Унтраах', join: 'Асаах', undo: 'Буцаах',
  },
};

// 골라 두거나 건너뛴 까닭 한 줄. 하신 일만 말하고, 온 앱이 하나면 {}에 그 이름이 든다. 앱의 자리에 맞는 글이 없으면 무엇인지만 말한다
export const WHY = {
  ko: {
    grade: '{}알려 주신 급수예요', aim: '{}고르신 목표예요', fund: '{}적으신 돈이에요', exam: '{}정하신 시험 날이에요', trip: '{}정하신 날이에요', name: '{}적으신 이름이에요', script: '{}한글은 읽으신다고 하셔서 묻지 않았어요',
    'level|시작 자리': '{}알려 주신 급수에 맞춰 골라 두었어요', 'level|볼 시험': '{}정하신 시험 날에 맞춰 골라 두었어요', 'mock|볼 시험': '{}알려 주신 급수에 맞춰 골라 두었어요', 'mock|먼저 볼 영역': '{}아쉬웠던 영역부터 골라 두었어요',
    'reserve|먼저 권할 앱': '{}알려 주신 급수에 맞춰 골랐어요', 'path|성적이 나오는 날': '{}정하신 시험의 성적이 나오는 날이에요',
  },
  en: {
    grade: 'Your TOPIK level{}', aim: 'Your goal{}', fund: 'Your budget{}', exam: 'Your test date{}', trip: 'Your travel date{}', name: 'Your name{}', script: 'You can already read Hangul, so we didn’t ask again',
    'level|시작 자리': 'Picked to match your TOPIK level{}', 'level|볼 시험': 'Picked to match your test date{}', 'mock|볼 시험': 'Picked to match your TOPIK level{}', 'mock|먼저 볼 영역': 'Picked your weakest section{}',
    'reserve|먼저 권할 앱': 'Picked to match your TOPIK level{}', 'path|성적이 나오는 날': 'Results day for your test{}',
  },
  mn: {
    grade: '{}оруулсан TOPIK түвшин тань', aim: '{}сонгосон зорилго тань', fund: '{}оруулсан төсвийн дүн тань', exam: '{}сонгосон шалгалтын өдөр тань', trip: '{}сонгосон очих өдөр тань', name: '{}оруулсан нэр тань', script: 'Хангыль уншиж чаддаг гэсэн тул дахин асуусангүй',
    'level|시작 자리': '{}оруулсан TOPIK түвшинд тань тааруулж сонголоо', 'level|볼 시험': '{}сонгосон шалгалтын өдөрт тань тааруулж сонголоо', 'mock|볼 시험': '{}оруулсан TOPIK түвшинд тань тааруулж сонголоо', 'mock|먼저 볼 영역': '{}оноо бага гарсан хэсгээс тань эхлэхээр тохирууллаа',
    'reserve|먼저 권할 앱': '{}оруулсан TOPIK түвшинд тань тааруулж сонголоо',
  },
};
const upper = (s) => s[0].toUpperCase() + s.slice(1);
export function because(lang, { app, slot, axis, from }) {
  const l = WHY[lang] ? lang : 'en', line = WHY[l][`${app}|${slot}`] ?? WHY[l][axis], via = from.length === 1 ? FROM[l][from[0]] : '';
  return upper(line.replace('{}', !via ? '' : l === 'en' ? ` ${via}` : `${via} `));
}

export function texts(lang, { axis, from, foot = 'page', named = false }) {
  const l = SAY[lang] ? lang : 'en', t = SAY[l], what = WHAT[l][axis], where = FROM[l][from];
  const lead = !where ? what : l === 'en' ? `${what} ${where}` : `${where} ${what}`;
  return { lang: l, lead: upper(lead), ask: t.ask, why: `${named ? t.too : ''}${t.why[foot]}`, yes: t.yes, no: t.no };
}

const FACES = [['me-ko.woff2', 'U+1100-11FF, U+3130-318F, U+AC00-D7AF'], ['me-la.woff2', 'U+0000-04FF, U+2000-206F']];
const cards = new WeakMap(); // 창마다 한 장
/** 다른 창에서 이미 답하셨다. 떠 있는 카드를 거두고 앱에도 그 답을 알린다 */
export const answered = (win, v) => cards.get(win)?.shut?.(v);
/** ask()는 지금 여쭐 글(texts)을 준다. 여쭐 것이 없으면 null이다. 부를 때 한 번, 모양을 다 받아 띄우기 직전에 한 번 더 부른다. 카드를 내기로 했으면 참 */
export function card(win, script, ask, done) {
  const doc = win.document, old = cards.get(win), host = doc.createElement('div'), near = (name) => new URL(name, script).href;
  const el = (tag, cls, ...kids) => { const x = doc.createElement(tag); if (cls) x.className = cls; x.append(...kids); return x; };
  if (old?.shut || !host.attachShadow || !el('dialog').showModal || !ask()) return false; // iOS 15.3까지는 이 창을 모른다. 여쭙지 않고 지금처럼 따로 쓴다
  old?.drop(); // 아직 뜨지 않은 것은 나중에 부른 것으로 바꾼다
  const root = host.attachShadow({ mode: 'open' }), mine = { drop() { host.remove(); if (cards.get(win) === mine) cards.delete(win); } }, sheet = el('link');
  cards.set(win, mine); sheet.rel = 'stylesheet'; sheet.href = near('me.css');
  sheet.onerror = mine.drop; // 모양을 못 받았으면 다음에 여쭙는다
  sheet.onload = () => {
    const t = host.isConnected ? ask() : null; if (!t) { mine.drop(); return; }
    const head = el('h2', '', el('b', '', t.lead), el('span', '', t.ask)), yes = el('button', 'yes', t.yes), no = el('button', 'no', t.no), box = el('dialog', t.calm ? 'calm' : '', head, el('p', '', t.why), yes, no);
    head.id = 'lead'; head.tabIndex = -1; box.setAttribute('aria-labelledby', 'lead'); host.lang = t.lang; yes.type = no.type = 'button';
    for (const [file, unicodeRange] of FACES) try { doc.fonts.add(new win.FontFace('SYNK Me', `url(${near(file)}) format("woff2")`, { weight: '100 900', unicodeRange, display: 'swap' })); } catch { /* 글꼴이 없어도 기기 글꼴로 읽힌다 */ }
    root.append(box); box.showModal(); head.focus({ preventScroll: true });
    const born = win.performance.now(); let over = false;
    mine.shut = (v) => {
      if (over) return; over = true;
      box.close(); box.remove(); root.append(el('div', 'veil')); win.setTimeout(mine.drop, 350); // 두 번 누르신 손가락이 카드 뒤의 단추를 누르지 않게 잠깐 덮어 둔다
      done(v);
    };
    const tap = (v) => { if (win.performance.now() - born >= 400) mine.shut(v); }; // 앞 화면을 누르시던 손이 답이 되지 않게 잠깐 기다린다
    yes.onclick = () => tap(true); no.onclick = () => tap(false);
    box.addEventListener('cancel', (e) => { e.preventDefault(); tap(false); }); // Esc나 뒤로는 따로 쓰시겠다는 답이다. 다시 여쭙지 않는다
    box.addEventListener('close', () => mine.shut(false)); // Esc를 거듭 누르시면 브라우저가 묻지 않고 닫는다
    box.addEventListener('keydown', (e) => e.stopPropagation()); // 앱의 단축키가 카드 뒤에서 눌리지 않게 한다
  };
  root.append(sheet); doc.body.append(host);
  return true;
}
