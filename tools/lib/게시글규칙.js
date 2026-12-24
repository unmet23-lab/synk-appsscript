'use strict';
/* 게시글(캡션·제목·첫 댓글·고정 댓글·블로그 원고) 규칙 검사(2026-10-21). 글을 바꾸지 않고 걸린 곳만 돌려준다.
 *
 * 근거: 제작 방식 v2 §2-4 「게시 캡션 첫 125자」(인스타 피드가 「더 보기」 전에 보여 주는 길이 — 해시태그·링크·인사로 쓰지 않는다),
 * 07시 예약 작업 지시문 「인스타는 캡션과 첫 댓글 합쳐 해시태그 5개」·「시청자에게 보일 글에 내부 번호·상대 날짜·AI 도구 이름을
 * 쓰지 않는다」(도구 이름은 LAB만 — synkbrief·yuhobuilds는 AI 도구 쓰는 법이 내용이라 제작 도구 이름만 본다), 결정 표 10-02
 * 「어떤 AI로 만들었는지 쓰지 않는다」, Fable 완성본 검수 10-21 P1(티스토리 글의 옛 숫자) → 영상·게시글·블로그의 숫자 대조.
 * 각 항목은 { level: '고칠 것'|'확인할 것', code, message }다. 플랫폼 한도(인스타 2,200자·해시태그 30개, 유튜브 제목 100자·
 * 설명 5,000바이트·제목의 < >, 틱톡 캡션 4,000자)는 서버·API가 거절하는 값이라 「고칠 것」이다. 틱톡 캡션의 DM 약속도 「고칠 것」이다
 * (10-26 — 틱톡엔 키워드 DM 자동 답이 없다).
 */
const { isDay } = require('./계정시간');

const FIX = '고칠 것';
const LOOK = '확인할 것';
const FIRST = 125;
const FB_EXTERNAL_URL_FIX_FROM = '20261212';
// 2026-12-22 유호님 「본문에 넣기」: 페이스북도 우리 주소(synk.im)는 본문에 둔다. 본문에서 빼 첫 댓글에 두던 12-07 시험은 첫날 조회가 늘지 않았고, 첫 댓글은 늦게 달리거나 빠졌다.
// 이 날짜 이후 편 폴더는 주소를 첫 댓글에만 둔 글을 막는다. 다른 사이트 주소는 전처럼 본문에서 뺀다.
const FB_OWN_URL_IN_BODY_FROM = '20261223';
// 본문에 우리 주소가 하나도 없는 글에서만 쓴다. 「링크」와 「첫 댓글」이 함께 있으면 주소를 첫 댓글로 미룬 글로 본다(몽골어 · 한국어 · 영어). 문장 뜻은 따지지 않는다.
const LINK_WORD = /линк|холбоос|링크|주소|\blinks?\b/iu;
const FIRST_COMMENT_WORD = /эхний\s+(?:сэтгэгд|коммент)|첫\s*(?:번째\s*)?댓글|\bfirst\s+comment/iu;
// 2026-12-24 유호님 「검사 넣기」: 몽골 네 계정의 본문에는 그 계정의 사전예약 주소가 있어야 한다(docs/마케팅/기획장부/LAB.md 「사전예약 한 줄」).
// 틱톡은 문장을 줄여 쓰므로 문장이 아니라 주소와 계정 꼬리표(from)만 본다. 이 날짜 이후 편 폴더부터 본다.
const RESERVE_ACCOUNTS = new Set(['lab-instagram', 'lab-facebook', 'lab-youtube', 'lab-tiktok']);
const RESERVE_FROM = '20261223';
// 정식으로 여는 날이 아직 정해지지 않아, 2027년 2월에 올리는 판은 알리기만 하고 3월부터는 보지 않는다. 날이 정해지면 둘 다 그날로 고친다.
const RESERVE_LOOK_AT = Date.parse('2027-02-01T00:00:00+09:00');
const RESERVE_END_AT = Date.parse('2027-03-01T00:00:00+09:00');
const ZONED_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/;

const URL = /\bhttps?:\/\/[^\s)>\]」』"']+|\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:im|com|net|org|kr|me|io|co|ly|gg|app|dev|page)(?:\/[^\s)>\]」』"']*)?/gi;
// 숫자만인 「#5」(퀴즈 번호)는 해시태그가 아니다.
const HASHTAG = /(?:^|[^\p{L}\p{N}_&#])#(?=[\p{N}_]*\p{L})([\p{L}\p{N}_]+)/gu;
const TIKTOK_DM = /\bDMs?\b|디엠|(?:다이렉트\s?)?메시지로\s?(?:보내|드려|드릴)|direct message|私信|мессежээр/i;
const GREETING = /^\s*(안녕하세요|안녕|반가워요|반갑습니다|여러분 안녕|hello\b|hi\b|hey\b|сайн байна уу|сайн уу|大家好|你好|မင်္ဂလာပါ)/i;

// 상대 날짜: 게시일은 승인 뒤에 정해지므로 「어제·오늘」은 틀린 말이 된다(메모 10-12, 지시문 「날짜를 쓴다」).
// 낱말 경계가 있는 글자(라틴 · 키릴 · 데바나가리 · 싱할라)의 상대 날짜 무늬 — 앞뒤가 글자가 아닐 때만(힌디어 आज가 आज़ादी 속에서 잡히지 않게).
const 낱말 = (alts) => new RegExp(`(?<![\\p{L}\\p{M}])(?:${alts})(?![\\p{L}\\p{M}])`, 'giu');
const RELATIVE = {
  // 낱말 가운데(「제작일」의 작일, 「지원금일」의 금일)와 다른 낱말(오늘날·그제야·내일배움카드)은 빼려고 앞은 한글이 아니어야 하고 금일·작일·명일은 보지 않는다.
  ko: /(?<![가-힣])(그저께|그제(?!서야|야)|어제|오늘(?!날)|내일(?!배움)|모레|이번\s?주|지난\s?주|다음\s?주|이번\s?달|지난\s?달|다음\s?달|방금)/g,
  en: /\b(yesterday|today|tonight|tomorrow|this week|last week|next week|this month|last month|next month|just now)\b/gi,
  mn: /(өнөөдөр|өчигдөр|маргааш|уржигдар|нөгөөдөр|энэ долоо хоног|өнгөрсөн долоо хоног|ирэх долоо хоног)/gi,
  // 這禮拜 · 這星期(대만 입말 「이번 주」)는 11-14 판본 회차가 「화날때」 대만판 고정 댓글에서 찾았다 — 무늬에 없어 지나갔다.
  zh: /(今天|昨天|明天|前天|后天|後天|今晚|本周|本週|上周|上週|下周|下週|这周|這週|这个星期|這個星期|這禮拜|这礼拜|這星期|这星期|这个月|這個月|刚刚|剛剛)/g,
  my: /(ယနေ့|မနေ့က|မနက်ဖြန်|ဒီနေ့)/g,
  // 11-11 LAB 나라 판본(언어 21개) — 「화날때」 판본 열여섯의 고정 댓글 · 본문에 「이번 주 · 오늘」이 있었는데 규칙이 그 말들을 몰랐다(Fable 검수 P2).
  // 띄어 쓰지 않는 글자(태국 · 크메르 · 가나 · 한자)는 그대로 찾는다. 다른 뜻으로 잘못 잡힐 낱말(스페인어 mañana = 아침,
  // 필리핀어 bukas = 열린 · ngayon = 지금, 우즈베크어 kecha = 밤 — xayrli kecha는 밤 인사, 키르기스어 эртең — эртең менен은 「아침에」)은 넣지 않았다. 일본어는 띄어 쓰지 않아 가나 꼴
  // (きょう · あした · きのう)을 넣으면 べんきょう(공부) · きょうしつ(교실) 속에서 잡힌다 — 한자 꼴만 본다.
  // 열쇠는 언어 코드의 앞 토막이다(pt-BR → pt, zh-Hans · zh-Hant → zh).
  es: 낱말('hoy(?! en d[ií]a)|ayer|anoche|esta noche|esta semana|la semana pasada|la pr[oó]xima semana|la semana que viene|este mes|el mes pasado'),
  pt: 낱말('hoje|ontem|amanh[ãa]|esta semana|essa semana|semana passada|semana que vem|pr[oó]xima semana|este m[eê]s|esse m[eê]s'),
  fil: 낱말('ngayong araw|ngayong linggo|ngayong buwan|ngayong gabi|kahapon|kagabi|noong nakaraang linggo|sa susunod na linggo'),
  // 말레이 입말 줄임(minggu ni · hari ni …)도 본다 — 11-14 판본 회차가 「화날때」 말레이시아판 고정 댓글 「minggu ni」에서 찾았다.
  ms: 낱말('hari ini|hari ni|semalam|esok|minggu ini|minggu ni|minggu lepas|minggu depan|bulan ini|bulan ni|malam ini|malam ni'),
  id: 낱말('hari ini|kemarin|besok|minggu ini|minggu lalu|minggu depan|bulan ini|malam ini'),
  ru: 낱말('сегодня|вчера|завтра|на этой неделе|на прошлой неделе|на следующей неделе|в этом месяце'),
  kk: 낱말('бүгін|кеше|ертең|осы аптада|өткен аптада|келесі аптада|осы айда'),
  ky: 낱말('бүгүн|кечээ|ушул жумада|бул жумада|өткөн жумада|кийинки жумада'),
  uz: 낱말("bugun|ertaga|shu hafta|bu hafta|o[‘ʻ']tgan hafta|keyingi hafta|shu oyda"),
  vi: 낱말('hôm nay|hôm qua|ngày mai|tối nay|tuần này|tuần trước|tuần sau|tháng này'),
  hi: 낱말('आज|कल|परसों|इस हफ्ते|इस हफ़्ते|इस सप्ताह|पिछले हफ्ते|पिछले हफ़्ते|अगले हफ्ते|अगले हफ़्ते|इस महीने'),
  ne: 낱말('आज|हिजो|भोलि|यो हप्ता|गएको हप्ता|अर्को हप्ता|यो महिना'),
  si: 낱말('අද|ඊයේ|හෙට|මේ සතියේ|පසුගිය සතියේ|ලබන සතියේ|මේ මාසයේ'),
  th: /(?:วันนี้|เมื่อวาน|พรุ่งนี้|คืนนี้|สัปดาห์นี้|อาทิตย์นี้|สัปดาห์ที่แล้ว|อาทิตย์ที่แล้ว|สัปดาห์หน้า|อาทิตย์หน้า|เดือนนี้)/gu,
  km: /(?:ថ្ងៃនេះ|ម្សិលមិញ|ថ្ងៃស្អែក|យប់នេះ|សប្តាហ៍នេះ|សប្ដាហ៍នេះ|អាទិត្យនេះ|សប្តាហ៍មុន|សប្តាហ៍ក្រោយ|ខែនេះ)/gu,
  ja: /(?:今日|昨日|明日|今夜|今週|先週|来週|今月)/gu,
};

// 내부 번호: 판 번호(v6·v4b), 자료 번호(D0008), 저장소 경로, 내부 용어. 장부 사례(S17)·검수 등급(P1)·코드 파일 이름은
// 실제 낱말(갤럭시 S23 등)과 겹칠 수 있어 확인만. 「내영상.mp4」처럼 따라 하는 법에 든 파일 이름은 보지 않는다.
const INTERNAL_STRONG = [
  [/(?<![\p{L}\p{N}])v\d{1,2}[a-d]?(?![\p{L}\p{N}])/giu, '판 번호'],
  [/(?<![\p{L}\p{N}])D\d{4}(?![\p{L}\p{N}])/gu, '자료 번호'],
  [/(?<![\p{L}\p{N}])(?:docs|tools|remotion|\.tmp)\/[^\s]+/g, '저장소 경로'],
  [/(준비\.json|게시결과|편 폴더|결정 표|트랙 §|만족 사례|장부 S\d)/g, '내부 용어'],
];
const INTERNAL_WEAK = [
  [/(?<![\p{L}\p{N}])S\d{1,2}(?![\p{L}\p{N}])/gu, '장부 사례 번호 같음'],
  [/(?<![\p{L}\p{N}])P[0-3](?![\p{L}\p{N}])/gu, '검수 등급 같음'],
  [/[\p{L}\p{N}_-]+\.(?:json|mjs|cjs|tsx)(?![\p{L}\p{N}])/giu, '코드 파일 이름 같음'],
];

// 만든 도구 이름(어떤 AI로 만들었는지). 모든 브랜드에서 쓰지 않는다. LAB은 일반 AI 이름도 쓰지 않는다(지시문).
const MAKER_TOOLS = /(suno|수노|typecast|타입캐스트|higgsfield|힉스필드|nano\s?banana|나노\s?바나나|seedance|시댄스|kling|클링|\bveo\s?\d|remotion|리모션|hyperframes|하이퍼프레임|elevenlabs|일레븐랩스|midjourney|미드저니|gpt[\s-]?image|gpt\s?이미지|gemini\s?tts|wan\s?\d\.\d|stable diffusion|flux)/gi;
const AI_NAMES = /(chat\s?gpt|챗\s?gpt|챗지피티|\bgpt[\s-]?\d|\bclaude\b|클로드|\bgemini\b|제미나이|\bcopilot\b|코파일럿|perplexity|퍼플렉시티|\bgrok\b)/gi;

function list(re, text) {
  return [...String(text || '').matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))].map((m) => m[0]);
}

// 주소 안의 #조각(앵커)만 해시태그에서 뺀다. 문장 시작·공백·여는 괄호·쉼표·콜론 같은 명확한 경계 뒤에서 시작하는
// ASCII 주소(마침표 제외)에 바로 붙은 #조각만 지워, 어떤 언어·결합기호·ZWJ·이모지 해시태그와 주소 뒤 문장부호·이모지 뒤의 #도 절대 놓치지 않는다.
// (비ASCII 경로 주소 뒤의 앵커는 보수적으로 해시태그 검사에 남긴다.)
const ANCHOR_URL = new RegExp(
  String.raw`(?<=^|[\s,;|<>()\[\]{}「」『』【】（）"'“”‘’、，。·…：:])(?:https?:\/\/[A-Za-z0-9._~:/?@&=+%-]*[A-Za-z0-9/_=-]`
  + String.raw`|(?:[a-z0-9\-]+\.)+(?:im|com|net|org|kr|me|io|co|ly|gg|app|dev|page|ai)(?::\d{1,5})?(?:\/(?:[A-Za-z0-9._~:/?@&=+%-]*[A-Za-z0-9/_=-])?)?)`
  + String.raw`#[A-Za-z0-9\p{L}\p{N}_./%&=+-]*`, 'giu');

function hashtags(text) {
  const prose = String(text || '').replace(ANCHOR_URL, ' ');
  return [...prose.matchAll(HASHTAG)].map((m) => '#' + m[1]);
}

function urls(text) {
  return [...new Set(list(URL, text).map((u) => u.replace(/[.,!?…·]+$/, '')))]
    .filter((u) => !/^[\d.]+$/.test(u));
}

const parsed = (u) => new globalThis.URL(/^https?:/i.test(u) ? u : `https://${u}`);
// 우리 주소의 쪽(호스트와 경로). 우리 경로는 모두 영문이라 %로 바뀐 글자부터는 뒤에 붙은 조사(「synk.im/name-ээр」)로 보고 뗀다.
const page = (u) => {
  const { hostname, pathname } = parsed(u);
  return hostname.replace(/^www\./, '') + pathname.replace(/%.*$/, '').replace(/[^a-z0-9]+$/i, '');
};
// 글 속 주소를 우리 것(synk.im과 그 하위 도메인)과 남의 것으로 나눈다. 적힌 앞머리가 아니라 실제로 열리는 호스트로 가린다.
// URL 정규식이 이름 중간에서 끊은 주소(「synk.im.info」 · 「synk.im.한국」)는 이어진 글자를 도로 붙이고, 뒤에 붙은 문장부호 · 이모지 · 조사(「synk.im-ээс.」)는 뗀다.
// rest는 우리 주소와 우리 메일만 빈칸으로 지운 글이다. 주소 꼴을 더 넓게 보는 예약 도구(tools/브라우저예약.mjs)가 여기서 남의 주소를 찾는다.
function splitUrls(text) {
  const own = [], other = [], body = String(text || '');
  let rest = body;
  for (const m of body.matchAll(URL)) {
    const tail = body.slice(m.index + m[0].length).match(/^[\p{L}\p{M}\p{N}.-]*/u)[0];
    const u = (m[0] + tail).match(/^[!-~\p{L}\p{M}\p{N}]+/u)[0].replace(/[^\p{L}\p{M}\p{N}/]+$/u, '')
      .replace(/^((?:https?:\/\/)?[a-z0-9.-]*[a-z0-9])-?[^!-~]+$/iu, '$1');
    let host = '';
    try { host = parsed(u).hostname; } catch { /* 열리지 않는 주소는 남의 것으로 둔다 */ }
    if (!/(?:^|\.)synk\.im$/.test(host)) { other.push(u); continue; }
    rest = rest.slice(0, m.index) + ' '.repeat(u.length) + rest.slice(m.index + u.length);
    if (body[m.index - 1] !== '@') own.push(u); // 이메일은 누르는 주소가 아니다
  }
  return { own, other, rest };
}

// X 글 칸 수 — 라틴 · 일반 문장부호는 한 칸, 그 밖(한글 · 한자 · 이모지)은 두 칸, 주소는 23칸(X twitter-text 기준).
function xWeight(text) {
  let s = String(text || '');
  let n = 0;
  for (const u of list(URL, s)) { s = s.replace(u, ''); n += 23; }
  for (const ch of s) {
    const c = ch.codePointAt(0);
    n += (c <= 0x10FF || (c >= 0x2000 && c <= 0x200D) || (c >= 0x2010 && c <= 0x201F) || (c >= 0x2032 && c <= 0x2037)) ? 1 : 2;
  }
  return n;
}

// 글 하나(where = '캡션' 등)에 대한 공통 검사. 블로그·링크드인 원고(article)는 만든 과정을 풀어 쓰는 글이라 도구 이름을 확인만 한다.
// 둘째 무늬(11-11 Fable 5.2 끝 판 검수 P3-2) — 상대 날짜일 수도 있고 다른 뜻일 수도 있는 낱말. 「고칠 것」으로 잡으면 헛짚음 하나가 판본을 돌림에서
// 빼니(원고 고칠 것) 위 무늬에서 뺐는데, 그대로 두면 진짜 상대 날짜(「mañana subimos otro」 · 「bukas ulit」)가 지나간다. 「확인할 것」으로만 보인다.
const RELATIVE_MAYBE = {
  // 「a las 3 de la mañana」 · 「por la mañana」(아침에)는 날짜가 아니라 뺀다 — 실물 「화날때」 멕시코판 설명이 날마다 걸렸다
  es: [낱말('(?<!\\b(?:de|por|en) la )mañana'), '내일 · 아침'],
  fil: [낱말('bukas|ngayon'), '내일 · 열린 / 오늘 · 지금'],
  uz: [낱말('kecha'), '어제 · 밤'],
  ky: [낱말('эртең'), '내일 · 「эртең менен」은 아침에'],
  ja: [/(?:きょう|あした|きのう)/gu, '오늘 · 내일 · 어제 — 다른 낱말 속 글자일 수 있다(べんきょう)'],
};

function checkText(text, { where, brand, language, platform, article = false }) {
  const out = [];
  const add = (level, code, message) => out.push({ level, code, where, message });
  const t = String(text || '');
  for (const [lang, re] of Object.entries(RELATIVE)) {
    // 한국어 학습 편(LAB)의 다른 언어판은 한국어 낱말이 교재 내용일 수 있어 그 판의 언어만 본다.
    if (lang === 'ko' && brand === 'LAB' && language && language !== 'ko') continue;
    // 언어 코드는 앞 토막으로 맞춘다(zh-Hans · zh-Hant → zh, pt-BR → pt — 11-11: 꼬리가 붙은 코드는 어느 무늬에도 안 걸렸다)
    const base = language ? String(language).toLowerCase().split('-')[0] : null;
    if (lang !== 'ko' && language && lang !== base && !(lang === 'en' && brand !== 'LAB')) continue;
    const hit = [...new Set(list(re, t).map((x) => x.toLowerCase()))];
    if (hit.length) add(FIX, 'relative-date', `상대 날짜 「${hit.join('·')}」 — 게시일은 승인 뒤에 정해지니 날짜나 날짜와 상관없는 말로`);
  }
  const maybe = RELATIVE_MAYBE[language ? String(language).toLowerCase().split('-')[0] : ''];
  if (maybe) {
    const hit = [...new Set(list(maybe[0], t).map((x) => x.toLowerCase()))];
    if (hit.length) add(LOOK, 'relative-date-maybe', `상대 날짜일 수 있는 말 「${hit.join('·')}」(${maybe[1]}) — 날짜 뜻으로 썼으면 날짜와 상관없는 말로 바꾼다`);
  }
  for (const [re, name] of INTERNAL_STRONG) {
    const hit = [...new Set(list(re, t))];
    if (hit.length) add(article ? LOOK : FIX, 'internal-code', `${name} 「${hit.slice(0, 3).join('·')}」 — 시청자에게 보이는 글에 내부 번호·용어를 쓰지 않는다`);
  }
  for (const [re, name] of INTERNAL_WEAK) {
    const hit = [...new Set(list(re, t))];
    if (hit.length) add(LOOK, 'internal-code-maybe', `「${hit.slice(0, 3).join('·')}」(${name}) — 내부 번호면 뺀다`);
  }
  const makers = [...new Set(list(MAKER_TOOLS, t).map((x) => x.trim()))];
  if (makers.length) add(article ? LOOK : FIX, 'maker-tool', `만든 도구 이름 「${makers.join('·')}」 — 어떤 AI로 만들었는지 쓰지 않는다(결정 표 10-02)${article ? '. 도구 쓰는 법이 글의 내용이면 둔다' : ''}`);
  if (brand === 'LAB' && !article) {
    const names = [...new Set(list(AI_NAMES, t).map((x) => x.trim()))];
    if (names.length) add(FIX, 'ai-name', `AI 도구 이름 「${names.join('·')}」 — LAB 글에는 쓰지 않는다(07시 LAB 지시문)`);
  }
  if (platform === 'youtube' && where === '제목' && /[<>]/.test(t)) add(FIX, 'title-angle', '유튜브 제목에 < > 는 쓸 수 없다(업로드가 거절된다)');
  return out;
}

// 판 하나의 글 묶음 검사. texts = { title, caption, firstComment, pinnedComment }.
// firstCommentFile: 판의 「첫댓글」 파일 글. 게시글 지문에는 들지 않아 texts와 따로 받고, 페이스북 주소 자리만 본다.
function checkPlate(texts, { brand, language, platform, account, time, dateYmd, allowFbExternalUrl, firstCommentFile }) {
  const out = [];
  const ctx = { brand, language, platform };
  const add = (level, code, where, message) => out.push({ level, code, where, message });
  const caption = texts.caption || '';
  if (!caption.trim()) add(FIX, 'no-caption', platform === 'youtube' ? '설명' : '캡션', '게시글이 없다(판의 원고.json·게시글 파일에서 찾지 못함)');
  else {
    const head = [...caption.trim()].slice(0, FIRST).join('');
    const tags = hashtags(head), links = urls(head);
    if (tags.length) add(FIX, 'first125-hashtag', '캡션', `첫 ${FIRST}자 안에 해시태그 ${tags.slice(0, 3).join(' ')} — 첫 ${FIRST}자는 훅 자리(v2 §2-4)`);
    if (links.length) add(FIX, 'first125-link', '캡션', `첫 ${FIRST}자 안에 링크 ${links[0]} — 첫 ${FIRST}자는 훅 자리(v2 §2-4)`);
    if (GREETING.test(head)) add(FIX, 'first125-greeting', '캡션', `인사로 시작한다(「${head.slice(0, 12)}…」) — 첫 줄에 이 편이 주는 것을 둔다(v2 §2-4)`);
  }
  // 시간대까지 갖춘 꼴이고 달력에 있는 날일 때만 시각으로 읽는다. 그 밖의 글(없음 · 미정 · 군말이 붙은 날짜)은 NaN이라 아래 두 비교가 거짓이 되고, 막는 쪽으로 남는다.
  const at = ZONED_TIME.test(time) && isDay(time.slice(0, 10)) ? Date.parse(time) : NaN;
  if (RESERVE_ACCOUNTS.has(account) && caption.trim() && (!dateYmd || dateYmd >= RESERVE_FROM) && !(at >= RESERVE_END_AT)
    && !splitUrls(caption).own.some((u) => page(u) === 'synk.im/reserve' && parsed(u).searchParams.get('from') === account)) {
    const launching = at >= RESERVE_LOOK_AT;
    add(launching ? LOOK : FIX, 'reserve-line', platform === 'youtube' ? '설명' : '캡션',
      `본문에 이 계정의 사전예약 주소가 없다 — ${launching ? '정식 출시 전에 올리는 글이면 ' : ''}마무리 소개 줄 다음(없으면 해시태그 바로 앞)에 「📣 SYNK 2027 оны 2-р сард албан ёсоор нээгдэнэ. Урьдчилан бүртгүүлэх: synk.im/reserve/?from=${account}」를 넣는다. 다른 꼬리표가 붙었으면 이 계정 것으로 바꾼다`);
  }
  if (platform === 'instagram' || platform === 'facebook') {
    const n = hashtags(caption).length + hashtags(texts.firstComment).length;
    if (platform === 'instagram' && n > 5) add(FIX, 'hashtag-count', '캡션+첫 댓글', `해시태그 ${n}개 — 인스타는 캡션과 첫 댓글 합쳐 5개(07시 지시문)`);
    if ([...caption].length > 2200) add(FIX, 'caption-length', '캡션', `캡션 ${[...caption].length}자 — 인스타 한도 2,200자`);
    if (hashtags(caption).length > 30) add(FIX, 'hashtag-limit', '캡션', '해시태그 30개 넘음 — 인스타가 거절한다');
  }
  if (platform === 'facebook') {
    const links = splitUrls(caption);
    if (links.other.length) {
      const earlier = dateYmd && dateYmd < FB_EXTERNAL_URL_FIX_FROM;
      add(allowFbExternalUrl || earlier ? LOOK : FIX, 'fb-external-url', '캡션',
        `페이스북 캡션 본문에 다른 사이트 주소(${links.other[0]})가 들어 있다 — 본문에는 우리 주소(synk.im)만 두고 다른 주소는 빼거나 첫 댓글에 둔다(예외 사유는 준비.json 「외부링크판단」)`);
    }
    if (!dateYmd || dateYmd >= FB_OWN_URL_IN_BODY_FROM) {
      const inBody = new Set(links.own.map(page));
      const only = [texts.firstComment, firstCommentFile].flatMap((t) => splitUrls(t).own).find((u) => !inBody.has(page(u)));
      const postponed = !links.own.length && LINK_WORD.test(caption) && FIRST_COMMENT_WORD.test(caption);
      const why = only ? `페이스북 글의 주소(${only})가 첫 댓글에만 있다` : postponed ? '페이스북 본문에 우리 주소가 없고 링크는 첫 댓글에 있다고 적었다' : '';
      if (why) add(FIX, 'fb-link-in-comment', '캡션', `${why} — synk.im 주소를 본문에 적는다(2026-12-22 유호님 「본문에 넣기」)`);
    }
  }
  if (platform === 'tiktok') {
    if ([...caption].length > 4000) add(FIX, 'caption-length', '캡션', `캡션 ${[...caption].length}자 — 틱톡 한도 4,000자`);
    // 틱톡엔 키워드 DM 자동 답이 없다(10-26) — 약속하면 아무도 받지 못한다. 줄 자료는 캡션에 글로 쓴다.
    const dm = caption.match(TIKTOK_DM);
    if (dm) add(FIX, 'tiktok-dm', '캡션', `「${dm[0].trim()}」 — 틱톡엔 키워드 DM 자동 답이 없다. 줄 자료(한 줄 전문 · 주소)는 캡션에 글로 쓴다`);
  }
  // 매일 판에 든 글 플랫폼(10-26). X는 한글 · 한자를 두 칸, 주소를 23칸으로 센다(무료 계정 280칸 — 한글이면 140자 안팎).
  if (platform === 'x' && xWeight(caption) > 280) add(FIX, 'caption-length', '캡션', `캡션 ${xWeight(caption)}칸 — X 한도 280칸(한글은 한 자에 두 칸)`);
  const TEXT_LIMIT = { threads: 500, linkedin: 3000, telegram: 1024 };
  if (TEXT_LIMIT[platform] && [...caption].length > TEXT_LIMIT[platform]) {
    add(FIX, 'caption-length', '캡션', `캡션 ${[...caption].length}자 — ${{ threads: '스레드', linkedin: '링크드인', telegram: '텔레그램 영상 설명' }[platform]} 한도 ${TEXT_LIMIT[platform].toLocaleString('en-US')}자`);
  }
  if (platform === 'youtube') {
    const title = texts.title || '';
    if (!title.trim()) add(FIX, 'no-title', '제목', '유튜브 제목이 없다');
    else if ([...title].length > 100) add(FIX, 'title-length', '제목', `제목 ${[...title].length}자 — 유튜브 한도 100자`);
    if (Buffer.byteLength(caption, 'utf8') > 5000) add(FIX, 'description-length', '설명', `설명 ${Buffer.byteLength(caption, 'utf8')}바이트 — 유튜브 한도 5,000바이트`);
    out.push(...checkText(title, { ...ctx, where: '제목' }));
  }
  out.push(...checkText(caption, { ...ctx, where: platform === 'youtube' ? '설명' : '캡션' }));
  if (texts.firstComment) out.push(...checkText(texts.firstComment, { ...ctx, where: '첫 댓글' }));
  if (texts.pinnedComment) out.push(...checkText(texts.pinnedComment, { ...ctx, where: '고정 댓글' }));
  return out;
}

// ── 숫자 대조 ──
// 「24초」·「2.5초」·「6%」·「15%」처럼 단위가 붙은 수를 모은다. 한국어 숫자말(「이십사 초」·「이 점 오 초」)도 아라비아 숫자로 바꾼다.
// 주장이 되는 잰 값의 단위만 센다. 날짜(년·월·일)·순서(번·단계)·개수(개·가지)는 글 짜임에 흔해 대조에서 뺀다.
const UNITS = '초|분|시간|개월|퍼센트|%|배|명|원|달러|픽셀|px|LUFS|Mbps|MB|GB|fps|프레임';
// 한국어는 단위 뒤에 조사가 붙는다(「270픽셀로」·「24초가」·「3초간」) — 조사·접미사만 받고 다른 낱말(「1분기」·「1원칙」·「2분할」)은 뺀다.
const AFTER_UNIT = '(?=$|[^가-힣A-Za-z]|[가이를을는은로으에의도만와과씩쯤부까간째])';
const NUMBER = new RegExp(`(\\d+(?:[.,]\\d+)*)\\s?(${UNITS})${AFTER_UNIT}`, 'gu');
const DIGIT = { 영: 0, 공: 0, 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 륙: 6, 칠: 7, 팔: 8, 구: 9 };
const SCALE = { 십: 10, 백: 100, 천: 1000 };

function sinoToNumber(word) {
  let total = 0, digit = null, seen = false;
  for (const ch of word) {
    if (ch in DIGIT) { digit = DIGIT[ch]; seen = true; } else if (ch in SCALE) { total += (digit ?? 1) * SCALE[ch]; digit = null; seen = true; } else return null;
  }
  return seen ? total + (digit ?? 0) : null;
}

function spelledNumbers(text) {
  // 나레이션 대본은 수와 단위 사이를 띄운다(「사십이 초」·「육 퍼센트」) — 띄움을 요구해 「구분」(구+분)·「이분」 같은 낱말을 뺀다. 「이십사 초가」처럼 조사는 붙어도 된다.
  const re = new RegExp(`(?<![가-힣])([영공일이삼사오육륙칠팔구십백천]+)(?:\\s?점\\s?([영공일이삼사오육륙칠팔구]+))?\\s+(초|분|시간|퍼센트|배|프로)${AFTER_UNIT}`, 'g');
  const out = [];
  for (const m of String(text || '').matchAll(re)) {
    const whole = sinoToNumber(m[1]);
    if (whole == null) continue;
    const frac = m[2] ? [...m[2]].map((c) => DIGIT[c]).join('') : '';
    const unit = m[3] === '퍼센트' || m[3] === '프로' ? '%' : m[3];
    out.push(`${whole}${frac ? '.' + frac : ''}${unit}`);
  }
  return out;
}

const SAME_UNIT = { 퍼센트: '%', 픽셀: 'px' };

function numbers(text) {
  const out = [];
  for (const m of String(text || '').matchAll(NUMBER)) {
    const unit = SAME_UNIT[m[2]] || m[2];
    out.push(`${m[1].replace(/,(?=\d{3}\b)/g, '')}${unit}`);
  }
  return [...new Set([...out, ...spelledNumbers(text)])];
}

// 블로그·링크드인·게시글에만 있고 영상(화면 글·나레이션)과 다른 게시글 어디에도 없는 수를 찾는다. 수가 다를 뿐 맞을 수도 있어 「확인할 것」.
function compareNumbers(docs, reference) {
  const known = new Set(reference.flatMap((x) => numbers(x)));
  const out = [];
  for (const doc of docs) {
    const missing = numbers(doc.text).filter((n) => !known.has(n));
    if (missing.length) out.push({ level: LOOK, code: 'number-mismatch', where: doc.name,
      message: `영상·게시글에 없는 수 ${missing.slice(0, 8).join(' · ')}${missing.length > 8 ? ` 외 ${missing.length - 8}` : ''} — 옛 숫자가 남았는지 본다(Fable 10-21 P1)` });
  }
  return out;
}

module.exports = { FIX, LOOK, checkPlate, checkText, hashtags, urls, splitUrls, xWeight, numbers, spelledNumbers, compareNumbers, sinoToNumber };
