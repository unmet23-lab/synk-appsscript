'use strict';
/**
 * lab-mn 몽골어 생일 · 날짜 댓글 무LLM 결정적 답글 모듈(12-11).
 * 시청자가 생일 · 날짜만 적은 댓글(「6сарын6」 · 「10 sarin 21」 · 「9/25」 · 「0326」)에 그 날짜의 한국어 표기와 읽는 법을
 * 12종 확정 몽골어 문구로 알려 준다. 자유형 LLM 답글의 날짜 약속 차단(검증.unverifiedPromise)은 그대로 두고,
 * 순수 숫자 날짜(「9/25」 · 「0326」)는 평점(「9/10」)과 꼴이 같아 날짜 게시물로 확인된 곳에서만 받는다(GA1).
 * 날짜 게시물 판별은 실행.js의 날짜게시물인가가 두 가지 비모호 근거(명시 메타 · 서로 다른 작성자의 명시적 날짜 2건)로만 한다(Fable 5.2).
 * 이 모듈이 만든 문구는 생성된 달력 표기 한 번 말고는 날짜 · 가격 · 할인이 없음을 실행 때 다시 확인한다.
 */
const 검증 = require('./검증.js');

// ───────── 단독 날짜 댓글 파서 ─────────

// 생일이라 2/29는 받는다(2/30 · 4/31 · 12/34는 거절)
const 달최대일 = Object.freeze([0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);
/** 달력에 있는 월 · 일인가 */
function 유효월일(month, day) {
  return Number.isInteger(month) && Number.isInteger(day) && month >= 1 && month <= 12 && day >= 1 && day <= 달최대일[month];
}

const 키캡_RE = /[0-9#*]︎?️?⃣/u;

// 현지 숫자 → ASCII(버마 · 데바나가리 · 태국 · 크메르 · 싱할라) — 검증.js 전각정규와 같은 규칙. 폭 없는 문자는 지우지 않는다(숨은 문자 fail-closed)
const 현지숫자_0 = [0x1040, 0x0966, 0x0E50, 0x17E0, 0x0DE6];
const 현지숫자_RE = /[၀-၉०-९๐-๙០-៩෦-෯]/g;
function 숫자정규(text) {
  return String(text ?? '')
    .replace(현지숫자_RE, (ch) => {
      const c = ch.charCodeAt(0);
      return String(c - 현지숫자_0.find((b) => c >= b && c <= b + 9));
    })
    .replace(/[０-９－（）＋．]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[‐-―−﹣]/g, '-')
    .replace(/[   -   　]/g, ' ');
}

// 앞뒤 가장자리에서만 걷어 낼 안전한 반응 이모지(통화 · 전화 · 꼬리표 · 점수 이모지는 넣지 않는다)
const 안전이모지 = '🎂🎉🎈🎁🎊🎀🕯🥳🌸🌷🌼🌺🌹🌻💐🍀🌿🍁🍂❄⭐🌟✨💫☀🌙❤🧡💛💚💙💜🖤🤍🤎🩷🩵🩶💕💞💓💗💖💘💝🫶👏🙌👍👌😊😄🥰😍🙂🤗🥺😭🔥';
const 안전이모지_조각 = `(?:[${안전이모지}]\\p{Emoji_Modifier}?\\uFE0F?|[\\u{1F1E6}-\\u{1F1FF}]{2})`;
const 앞가장자리_RE = new RegExp(`^(?:\\s|${안전이모지_조각})+`, 'u');
const 뒤가장자리_RE = new RegExp(`(?:\\s|${안전이모지_조각})+$`, 'u');
/** 앞뒤 가장자리의 공백과 허용 목록 이모지만 걷는다(가운데 이모지는 그대로 남아 파싱에서 떨어진다) */
const 앞뒤안전이모지걷기 = (s) => String(s ?? '').replace(앞가장자리_RE, '').replace(뒤가장자리_RE, '');

const 일 = '(0?[1-9]|[12]\\d|3[01])';
const 월 = '(0?[1-9]|1[0-2])';
// 월 · 일 낱말이 붙은 명시적 날짜 — 어느 게시물에서든 날짜로 읽는다
const 명시날짜꼴 = Object.freeze([
  ['mn', new RegExp(`^${월}\\s*(?:-\\s*)?(?:р|дугаар|дүгээр)?\\s*сар(?:ын|ийн)?\\s*${일}(?:\\s*(?:-\\s*)?(?:нд|н|д))?$`, 'iu')],
  ['mn', new RegExp(`^${월}\\s*(?:-\\s*)?sar(?:iin|in|yn|y|n)?\\s*${일}(?:\\s*(?:-\\s*)?nd)?$`, 'iu')],
  ['ko', new RegExp(`^${월}\\s*월\\s*${일}\\s*일$`, 'u')],
]);
// 숫자만 있는 날짜(구분자 꼴 · 4자리 MMDD) — 평점 · 번호와 헷갈려 날짜 게시물에서만 읽는다
const 구분자날짜꼴 = new RegExp(`^${월}\\s*([./,-])\\s*${일}$`, 'u');
const 네자리날짜꼴 = /^(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/u;

/**
 * 생일 · 날짜만 적은 댓글 → { month, day, kind: 'explicit' | 'numeric', lang: 'ko' | 'mn' | 'und' } | null.
 * lang은 댓글이 적힌 언어다(「6월 6일」 ko · 「6сарын6」 mn · 숫자만 있으면 und).
 * numeric은 날짜게시물 === true일 때만 돌려준다.
 * 숨은 문자 · 키캡 숫자 · 개인정보(전화번호 꼴) · 허용 밖 이모지 · 문장부호 · 여분 낱말이 있으면 모두 null(fail-closed).
 */
function 단독날짜댓글파싱(text, { 날짜게시물 = false } = {}) {
  if (typeof text !== 'string') return null;
  const 원 = text;
  // GA2: JS의 \s는 \uFEFF도 공백으로 보므로 먼저 막는다. ZERO_WIDTH_RE는 g 플래그라 test()가 lastIndex를 남긴다 — search로 본다
  if (원.search(검증.ZERO_WIDTH_RE) >= 0) return null;
  if (키캡_RE.test(원)) return null;
  if (검증.hasPii(원) || 원.includes(검증.PII_MASK)) return null;
  const s = 앞뒤안전이모지걷기(숫자정규(원));
  if (!s) return null;
  const 결과 = (mo, da, 나머지) => {
    const month = Number(mo), day = Number(da);
    return 유효월일(month, day) ? { month, day, ...나머지 } : null;
  };
  for (const [lang, re] of 명시날짜꼴) {
    const m = re.exec(s);
    if (m) return 결과(m[1], m[2], { kind: 'explicit', lang });
  }
  if (날짜게시물 !== true) return null;
  const 구분 = 구분자날짜꼴.exec(s);
  if (구분) return 결과(구분[1], 구분[3], { kind: 'numeric', lang: 'und' });
  const 네자리 = 네자리날짜꼴.exec(s);
  return 네자리 ? 결과(네자리[1], 네자리[2], { kind: 'numeric', lang: 'und' }) : null;
}

// ───────── 날짜 게시물 메타(dateRequestPost) ─────────

/**
 * dateRequestPost 메타가 거절인가(Fable 5.2 통과 조건 4) — 시트 · JSON을 거친 「"FALSE"」 · 「"0"」 · 0 · off · no도 거절로 읽는다(fail-closed).
 * 활성은 엄격 불리언 true만 인정한다(이 함수 밖에서 === true로 본다).
 */
function 날짜게시물거절메타인가(v) {
  return v === false || v === 0 || (typeof v === 'string' && /^(?:false|0|off|no)$/i.test(v.trim()));
}

// ───────── 한국어 날짜 읽기 ─────────

const 월한글 = Object.freeze(['', '일월', '이월', '삼월', '사월', '오월', '유월', '칠월', '팔월', '구월', '시월', '십일월', '십이월']);
const 월몽골발음 = Object.freeze(['', 'ируол', 'иуол', 'самуол', 'сауол', 'оуол', 'юуол', 'чируол', 'паруол', 'гууол', 'шиуол', 'шибируол', 'шибиуол']);
const 숫자한글 = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
/** 1~31일의 한자어 읽기(10 → 십일, 11 → 십일일, 20 → 이십일, 31 → 삼십일일) */
function 일한글(day) {
  const 십 = Math.floor(day / 10);
  const 하나 = day % 10;
  return `${십 ? `${십 === 1 ? '' : 숫자한글[십]}십` : ''}${숫자한글[하나]}일`;
}
// 1~31일의 몽골어 키릴 발음(한국어 연음 · ㄴ첨가 · 비음화 반영)
const 일몽골발음 = Object.freeze([
  '',
  'ириль', 'ииль', 'самиль', 'саиль', 'оиль', 'югиль', 'чириль', 'париль', 'гүиль', 'шибиль',
  'шибириль', 'шибииль', 'шипсамиль', 'шипсаиль', 'шибоиль', 'шимнюгиль', 'шипчириль', 'шиппариль', 'шипгүиль', 'ишибиль',
  'ишибириль', 'ишибииль', 'ишипсамиль', 'ишипсаиль', 'ишибоиль', 'ишимнюгиль', 'ишипчириль', 'ишиппариль', 'ишипгүиль', 'самшибиль',
  'самшибириль',
]);

/** 월 · 일 → { month, day, 표기, 한글읽기, 몽골발음 } | null */
function 한국어날짜읽기(month, day) {
  if (!유효월일(month, day)) return null;
  return {
    month,
    day,
    표기: `${month}월 ${day}일`,
    한글읽기: `${월한글[month]} ${일한글(day)}`,
    몽골발음: `${월몽골발음[month]} ${일몽골발음[day]}`,
  };
}

// ───────── 12종 확정 몽골어 문구 ─────────

const 몽골날짜문구 = Object.freeze([
  (r) => `${r.month} сарын ${r.day} 🌿 Солонгосоор «${r.표기}» гэж бичээд «${r.한글읽기}» (${r.몽골발음}) гэж уншдаг шүү.`,
  (r) => `«${r.표기}» → «${r.한글읽기}» (${r.몽골발음}) ✨ Солонгосоор энэ огноог яг ингэж дууддаг юм.`,
  (r) => `Солонгосоор «${r.표기}» гэж бичнэ, дуудлага нь «${r.한글읽기}» (${r.몽골발음}) 😊`,
  (r) => `Гоё өдөр байна шүү 🌸 «${r.표기}» гэдгийг «${r.한글읽기}» (${r.몽골발음}) гэж дууддаг.`,
  (r) => `${r.month} сарын ${r.day} нь солонгосоор «${r.표기}» бөгөөд «${r.한글읽기}» (${r.몽골발음}) гэж уншдаг ✍️`,
  (r) => `«${r.표기}» буюу «${r.한글읽기}» (${r.몽골발음}) 💛 Чангаар нэг давтаад хэлж үзээрэй.`,
  (r) => `Энэ огноог солонгосоор «${r.표기}» гэж бичээд «${r.한글읽기}» (${r.몽골발음}) гэж уншдаг юм шүү ✨`,
  (r) => `«${r.표기}» → «${r.한글읽기}» (${r.몽골발음}) 🌼 Солонгос найздаа огноо хэлэхдээ ингэж хэлээрэй.`,
  (r) => `«${r.표기}» гэдгийг уншихдаа «${r.한글읽기}» (${r.몽골발음}) гэж хэлнэ 😊`,
  (r) => `${r.month} сарын ${r.day} юм байна! Солонгосоор «${r.표기}», дуудлага нь «${r.한글읽기}» (${r.몽골발음}) 🌿`,
  (r) => `«${r.표기}» гэж бичээд «${r.한글읽기}» (${r.몽골발음}) гэж дуудна ✍️ Хадгалаад нэг дагаж уншаарай.`,
  (r) => `Солонгос хэлээр «${r.표기}» гэж бичээд «${r.한글읽기}» (${r.몽골발음}) гэж дууддаг шүү 🌸`,
]);
const 생일한국이름문구 = Object.freeze([
  (r) => `Хүснэгтээр харвал чиний солонгос нэр «${r.ko}»${r.발음} гэж гарч байна 🌸`,
  (r) => `Энэ хүснэгтээр чиний солонгос нэр «${r.ko}»${r.발음} юм байна ✨`,
  (r) => `Төрсөн өдрөөр чинь харвал «${r.ko}»${r.발음} гэдэг солонгос нэр гарна 😊`,
  (r) => `Чиний солонгос нэр «${r.ko}»${r.발음} гэж гарлаа шүү 💛`,
  (r) => `Хөөх, хүснэгтийн дагуу «${r.ko}»${r.발음} гэдэг гоё солонгос нэр таарлаа 🌿`,
  (r) => `Солонгос нэр чинь «${r.ko}»${r.발음} болж таарч байна шүү 🙌`,
  (r) => `«${r.ko}»${r.발음} их гоё сонсогдож байна шүү, хүснэгтээр ингэж гарлаа ✨`,
  (r) => `Төрсөн өдрийг чинь тулгаж үзвэл «${r.ko}»${r.발음} гэдэг нэр гарч байна 🌼`,
  (r) => `Хөөх, «${r.ko}»${r.발음} болчихлоо! Өөрөө нэг хэлээд үзээрэй 😊`,
  (r) => `Төрсөн өдрөөр чинь бол чамд «${r.ko}»${r.발음} гэдэг сонсголонтой нэр оногдлоо 💛`,
  (r) => `«${r.ko}»${r.발음} гэдэг их хөөрхөн нэр таарчихлаа ✍️`,
  (r) => `Бичлэг дээрх хүснэгтээр бол «${r.ko}»${r.발음} юм байна шүү 🌿`,
]);
// 날짜와 이름, 발음 자리를 빼고 고정 본문만 지문으로 쓴다.
function 지문목록(문구, 자리) {
  return Object.freeze(문구.map((fn) => Object.freeze(fn(자리).split('@@').map((part) => 검증.normalize(part)).filter(Boolean))));
}
const 몽골날짜지문목록 = 지문목록(몽골날짜문구, { month: '@@', day: '@@', 표기: '@@', 한글읽기: '@@', 몽골발음: '@@' });
const 생일한국이름지문목록 = 지문목록(생일한국이름문구, { ko: '@@', 발음: '@@' });
const 지문일치 = (normReply, parts) => {
  if (!parts?.length) return false;
  let pos = 0;
  for (const part of parts) {
    const idx = normReply.indexOf(part, pos);
    if (idx < 0) return false;
    pos = idx + part.length;
  }
  return true;
};

// 최근 지문을 먼저 피하고, 새 문구가 모두 탈락하면 지문 제한만 푼다.
function* 문구후보(문구, 지문들, keyHash, recentReplies, config) {
  const seed = Number.parseInt(String(keyHash || '0').slice(0, 8), 16);
  const start = Number.isFinite(seed) ? Math.abs(seed) % 문구.length : 0;
  const 창 = Number(config?.recentRepliesWindow);
  const recentWindow = Number.isFinite(창) && 창 > 0 ? 창 : 20;
  const 최근정규 = (recentReplies || []).slice(0, recentWindow).map((t) => 검증.normalize(t));
  for (const pass of ['fresh', 'fallback']) {
    for (let i = 0; i < 문구.length; i += 1) {
      const idx = (start + i) % 문구.length;
      if (pass === 'fresh' && 최근정규.some((r) => 지문일치(r, 지문들[idx]))) continue;
      yield 문구[idx];
    }
  }
}

/** lab-mn 날짜 댓글을 품질 검사를 통과한 12종 문구 중 하나로 바꾼다. */
function 몽골날짜답글만들기({ persona, row, recentReplies = [], dmKeywords = [], config = {}, keyHash = '', 날짜게시물 = false } = {}) {
  if (persona?.id !== 'lab-mn' || 검증.languageKey(persona?.language) !== 'mn') return null;
  const parsed = 단독날짜댓글파싱(row?.text, { 날짜게시물: 날짜게시물 === true });
  if (!parsed) return null;
  const info = 한국어날짜읽기(parsed.month, parsed.day);
  if (!info) return null;
  let chosen = null;
  for (const fn of 문구후보(몽골날짜문구, 몽골날짜지문목록, keyHash, recentReplies, config)) {
    const text = fn(info);
    const q = 검증.checkReplyQuality(text, {
      persona,
      comment: { text: row?.text || '', author: row?.author || '' },
      replyLanguage: 'mn',
      recentReplies,
      dmKeywords,
      config,
    });
    // 생성한 달력 표기가 내는 date_promise 말고는 어떤 품질 탈락도 받지 않는다
    if (q.issues.some((x) => x !== 'date_promise')) continue;
    // 생성된 한국어 달력 표기(「6월 6일」)는 정확히 한 번, 몽골어 표기(「6 сарын 6」)는 0~1번만 허용하고,
    // 둘을 뺀 나머지에는 다른 날짜 표현 · 상대 날짜 · 가격 · 할인이 하나도 없어야 한다(GA3)
    if (text.split(info.표기).length !== 2) continue;
    const 몽골표기 = `${info.month} сарын ${info.day}`;
    if (text.split(몽골표기).length > 2) continue;
    const 나머지 = text.replace(info.표기, '').replace(몽골표기, '');
    if (/\d{1,2}\s*(?:월\s*\d{1,2}\s*일|сар(?:ын|ийн)?\s*\d{1,2})/i.test(나머지)) continue;
    if (검증.unverifiedPromise(나머지, persona?.verifiedFacts || [], { language: 'mn', currencyLanguage: persona?.language }) !== null) continue;
    chosen = text;
    break;
  }
  if (!chosen) return null;
  return {
    action: 'reply',
    reason: 'mongolian_date_auto',
    replyText: chosen,
    replyLanguage: 'mn',
    detectedLanguage: parsed.lang,
    commentKo: `몽골 날짜 ${info.표기} 한국어 읽기 안내(${info.한글읽기})`,
    reasonKo: '몽골어 생일·날짜 한국어 읽기 자동 안내',
    confidence: 1,
    source: 'mongolian_date_auto',
    model: 'deterministic:mongolian_date_auto',
    dateInfo: info,
  };
}

// 생일 이름표에서 댓글에 해당하는 두 칸만 사용한다. 표에 없는 이름이나 발음은 추측하지 않는다.
function 생일표이름(table, { month, day }) {
  const 칸찾기 = (부분, 키) => 부분 && typeof 부분 === 'object' && !Array.isArray(부분) && Object.hasOwn(부분, 키) ? 부분[키] : null;
  const 성 = 칸찾기(table?.months, month);
  const 이름 = 칸찾기(table?.days, day) ?? 칸찾기(table?.lastDigits, day % 10);
  const 유효칸 = (칸) => typeof 칸?.ko === 'string' && /^[가-힣]{1,2}$/.test(칸.ko)
    && (칸.mn === undefined || (typeof 칸.mn === 'string' && /^[а-яёөү]{1,16}$/iu.test(칸.mn)));
  return 유효칸(성) && 유효칸(이름) ? { 성, 이름 } : null;
}

function 생일한국이름답글만들기({ persona, row, table = row?.post?.birthdayKoreanNameTable, 표들 = [], recentReplies = [], dmKeywords = [], config = {}, keyHash = '' } = {}) {
  if (persona?.id !== 'lab-mn' || 검증.languageKey(persona.language) !== 'mn') return null;
  const parsed = 단독날짜댓글파싱(row?.text, { 날짜게시물: true });
  if (!parsed) return null;
  // 현재 행을 먼저 보고, 유효한 두 칸이 없으면 같은 게시물의 다른 표를 찾는다. 표끼리 섞지 않는다.
  let 결과 = 생일표이름(table, parsed);
  for (const 후보 of 표들) {
    if (결과) break;
    if (후보 !== table) 결과 = 생일표이름(후보, parsed);
  }
  if (!결과) return null;
  const { 성, 이름 } = 결과;
  const ko = 성.ko + 이름.ko;
  const 발음 = 성.mn && 이름.mn ? ' (' + 성.mn + ' ' + 이름.mn + ')' : '';
  let replyText = null;
  for (const fn of 문구후보(생일한국이름문구, 생일한국이름지문목록, keyHash, recentReplies, config)) {
    const text = fn({ ko, 발음 });
    const q = 검증.checkReplyQuality(text, {
      persona, comment: { text: row.text, author: row.author || '' }, replyLanguage: 'mn', recentReplies, dmKeywords, config,
    });
    if (!q.ok) continue;
    replyText = text;
    break;
  }
  if (!replyText) return null;
  return {
    action: 'reply', reason: 'korean_birthday_name_auto', source: 'korean_birthday_name_auto',
    model: 'deterministic:korean_birthday_name_auto', replyText, replyLanguage: 'mn', detectedLanguage: parsed.lang,
    commentKo: '생일로 찾은 한국 이름 ' + ko, reasonKo: '게시물의 생일표에 따른 이름 안내', confidence: 1,
  };
}

module.exports = {
  달최대일, 유효월일, 앞뒤안전이모지걷기, 단독날짜댓글파싱, 날짜게시물거절메타인가,
  월한글, 월몽골발음, 일한글, 일몽골발음, 한국어날짜읽기,
  몽골날짜문구, 몽골날짜지문목록, 몽골날짜답글만들기,
  생일한국이름문구, 생일한국이름지문목록, 생일한국이름답글만들기,
};
