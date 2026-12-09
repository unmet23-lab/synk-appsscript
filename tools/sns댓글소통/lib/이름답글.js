'use strict';
/**
 * 다국어 이름 무LLM 답글 문구 · 이름 게시물 안내 문구(2026-12-09 — LAB VN · JP · UZ · BR · US 손글씨이름 · 댓글참여 확장).
 * mn 30종은 lib/몽골이름답글.js(메타 · 틱톡 공용)에 그대로 두고, 여기에는 나머지 다섯 언어 문구만 둔다.
 * 문구는 네온 확정본(지시문 「확정 다국어 답글 문구표」)을 한 글자도 바꾸지 않고 옮겼다 — 고칠 때는 문구표부터 다시 확정받는다.
 */
const 검증 = require('./검증.js');
const { 이름게시물글_RE: 몽골이름게시물글_RE } = require('./몽골이름답글.js');

// 이름 답글을 받는 페르소나 → 이름 변환 언어(tools/lib/다국어이름한글.js)
const 이름페르소나언어 = Object.freeze({ 'lab-mn': 'mn', 'lab-vn': 'vi', 'lab-jp': 'ja', 'lab-uz': 'uz', 'lab-br': 'pt-BR', 'lab-us': 'en' });

const 이름표시 = (r) => `${r.원래이름 || r.이름} → ${(Array.isArray(r.후보) && r.후보.length ? r.후보 : [r.한글]).slice(0, 2).join(' / ')}`;
const P = 이름표시;

const 다국어이름문구 = Object.freeze({
  vi: Object.freeze([
    (r) => `${P(r)} ✨ Mình ghi lại vào danh sách rồi nhé.`,
    (r) => `${P(r)} ✍️ Trong tiếng Hàn viết như vậy đó.`,
    (r) => `${P(r)} 😊 Tên này viết bằng Hangul nhìn gọn lắm.`,
    (r) => `${P(r)} ✨ Đọc lên nghe khá giống tên gốc luôn đó.`,
    (r) => `${P(r)} ✍️ Lưu lại rồi thử tập viết từng nét xem sao.`,
    (r) => `${P(r)} 😊 Bạn bè người Hàn sẽ gọi tên bạn như vậy đó.`,
    (r) => `${P(r)} ✨ Mình thêm vào danh sách ý tưởng viết tay rồi nhé.`,
    (r) => `${P(r)} 💛 Phát âm mềm và dễ nghe lắm.`,
    (r) => `${P(r)} ✍️ Tách từng âm tiết ra tập viết sẽ dễ nhớ hơn nhiều.`,
    (r) => `Tên đẹp quá, viết sang Hangul là ${P(r)} đó ✨`,
  ]),
  ja: Object.freeze([
    (r) => `${P(r)} ✨ リストにメモしておきました！`,
    (r) => `${P(r)} ✍️ ハングルではこう書きますよ。`,
    (r) => `${P(r)} 😊 ハングルにすると響きがとてもきれいですね。`,
    (r) => `${P(r)} ✨ 声に出して読んでみると元の名前に近いですよ。`,
    (r) => `${P(r)} ✍️ ぜひノートに一画ずつ書いてみてくださいね。`,
    (r) => `${P(r)} 😊 韓国の友達にこう伝えるとすぐ通じますよ。`,
    (r) => `${P(r)} ✨ 手書き動画の候補に入れておきました。`,
    (r) => `${P(r)} 💛 文字の形がとてもバランスよく見えますね。`,
    (r) => `${P(r)} ✍️ 1文字ずつ区切って覚えると書きやすいですよ。`,
    (r) => `素敵な名前ですね、ハングルだと ${P(r)} になります ✨`,
  ]),
  uz: Object.freeze([
    (r) => `${P(r)} ✨ Ismlar ro'yxatiga yozib oldim.`,
    (r) => `${P(r)} ✍️ Koreyscha harflarda mana shunday yoziladi.`,
    (r) => `${P(r)} 😊 Hangulda juda chiroyli ko'rinar ekan.`,
    (r) => `${P(r)} ✨ Talaffuzi asl ismingizga ancha yaqin chiqadi.`,
    (r) => `${P(r)} ✍️ Saqlab olib, o'zingiz ham yozib ko'ring.`,
    (r) => `${P(r)} 😊 Koreys do'stlaringiz sizni shunday chaqiradi.`,
    (r) => `${P(r)} ✨ Qo'lyozma video g'oyalariga qo'shib qo'ydim.`,
    (r) => `${P(r)} 💛 Bo'g'inlab o'qisangiz tezda esda qoladi.`,
    (r) => `${P(r)} ✍️ Chiziqlarni ketma-ket kuzatib mashq qilib ko'ring.`,
    (r) => `Chiroyli ism ekan, Hangulda ${P(r)} deb yoziladi ✨`,
  ]),
  'pt-BR': Object.freeze([
    (r) => `${P(r)} ✨ Já anotei seu nome na nossa lista.`,
    (r) => `${P(r)} ✍️ Em coreano fica escrito assim.`,
    (r) => `${P(r)} 😊 Fica bem bonito escrito em Hangul.`,
    (r) => `${P(r)} ✨ Experimenta falar em voz alta, o som fica bem parecido.`,
    (r) => `${P(r)} ✍️ Salva aí pra treinar os traços no caderno.`,
    (r) => `${P(r)} 😊 É assim que seus amigos coreanos vão chamar você.`,
    (r) => `${P(r)} ✨ Coloquei na fila de ideias de caligrafia.`,
    (r) => `${P(r)} 💛 Separando sílaba por sílaba fica bem fácil de escrever.`,
    (r) => `${P(r)} ✍️ Tenta seguir a ordem dos traços com calma.`,
    (r) => `Nome lindo, em Hangul se escreve ${P(r)} ✨`,
  ]),
  en: Object.freeze([
    (r) => `${P(r)} ✨ Added your name to our handwriting list.`,
    (r) => `${P(r)} ✍️ That's how your name is written in Hangul.`,
    (r) => `${P(r)} 😊 Looks super clean in Korean letters.`,
    (r) => `${P(r)} ✨ Say it out loud and you'll hear how close it sounds.`,
    (r) => `${P(r)} ✍️ Save this and try tracing each block in a notebook.`,
    (r) => `${P(r)} 😊 That's how Korean friends would pronounce your name.`,
    (r) => `${P(r)} ✨ Tucked this into our calligraphy idea queue.`,
    (r) => `${P(r)} 💛 Breaking it into syllable blocks makes it easy to write.`,
    (r) => `${P(r)} ✍️ Follow the stroke order slowly and you'll pick it up fast.`,
    (r) => `Love this name, in Hangul it's ${P(r)} ✨`,
  ]),
});

// 각 문구의 고정 본문 지문(이름 표시 자리로 나눈 정규화 조각) — 이름이 가운데 드는 문구도 최근 답글과 겹침을 가른다
const 지문만들기 = (문구들) => Object.freeze(문구들.map((fn) => {
  const sample = fn({ 원래이름: '@@A@@', 이름: '@@A@@', 한글: '@@B@@', 후보: ['@@B@@'] });
  return Object.freeze(sample.split(/@@A@@\s*→\s*@@B@@/).map((part) => 검증.normalize(part)).filter(Boolean));
}));
const 다국어이름지문 = Object.freeze(Object.fromEntries(Object.entries(다국어이름문구).map(([lang, list]) => [lang, 지문만들기(list)])));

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

// 몽골어 · 한국어 이름 모집 정규식(몽골이름게시물글_RE)의 정본은 lib/몽골이름답글.js다 — 여기서는 부정 · 금지 문맥 판정과 함께 쓰도록 다시 내보낸다
// 몽골어 이름 변환 전용 안내 답글 문구(실행.js 이름안내답글 · 검증.js GE4 이름 예외가 같이 쓴다)
const 몽골이름안내답글_RE = /Нэрсийн\s*жагсаалтдаа|гар\s*бичмэлээр\s*хийх|Гоё\s*нэр\s*байна|таны\s*нэр\s*хангылаар|Нэрээ\s*(?:үлдээсэнд|бичсэнд)\s*баярлалаа|Нэр\s*чинь\s*хангылаар|Энэ\s*нэрийг\s*хангылаар|Гар\s*бичмэлийн\s*санаандаа/i;

// 게시물 제목 · 본문의 이름 요청 안내(다섯 언어 — 지시문 확정 정규식 그대로)
const 다국어이름게시물글_RE = /(?:tên\s+(?:của\s+)?bạn\s+[^\n]{0,25}(?:tiếng\s*hàn|hangul|bình\s*luận|comment)|(?:để\s*lại|comment|bình\s*luận)\s+tên\s+(?:của\s+)?bạn)|(?:(?:あなたの|自分の)?名前を[^\n]{0,20}(?:ハングル|韓国語|コメント)|コメント(?:欄)?に[^\n]{0,15}名前)|(?:ismingizni\s+[^\n]{0,25}(?:koreyscha|hangul|izoh|komment)|(?:izohda|kommentda)\s+ismingizni)|(?:seu\s+nome\s+[^\n]{0,25}(?:coreano|hangul|coment[aá]rio)|comente\s+seu\s+nome|deixe\s+seu\s+nome)|(?:comment\s+your\s+name|your\s+name\s+in\s+(?:korean|hangul)|drop\s+your\s+name)/iu;

// GD3 · E3 · GE13: 부정 · 금지 문맥 — 매치 바로 앞 같은 절(문장부호 [.!?,\n;] 뒤부터 매치 직전까지, 최대 32자)에서만 본다.
// 「Comment your name below! Don't forget to follow」 · 「…, but do not include your surname.」처럼 다른 절의 부정은 모집을 끄지 않는다.
// 베트남어 의문문 끝 「không?」은 부정이 아니다 — 「không viết · không bình luận」 같은 명시 금지만 본다.
const 부정금지_RE = /(?<![\p{L}])(?:do\s+not|don['’]t|never|please\s+don['’]t|no\s+names?|avoid|stop|không\s+(?:viết|bình\s*luận|comment|để\s*lại)|đừng|chớ|não|nao|nunca|evite)(?![\p{L}])|しないで|書かないで|コメントしないで|禁止|やめて|yozmang|qoldirmang|бичихгүй|битгий/iu;
// 매치 바로 뒤(12자 안) 부정 어미 — 「名前を書かないでください」 · 「нэрээ бичихгүй」
const 뒤부정_RE = /ないで|書かないで|禁止|やめて|бичихгүй|битгий|yozmang|qoldirmang/iu;
const 앞절길이 = 32;
const 뒤길이 = 12;
/** 매치 앞 같은 절(최대 32자) 조각 */
function 앞절(s, at) {
  const 앞 = s.slice(Math.max(0, at - 앞절길이), at);
  const 끊음 = Math.max(...['.', '!', '?', ',', '\n', ';', '。', '！', '？', '、', '，', '；'].map((c) => 앞.lastIndexOf(c)));
  return 끊음 >= 0 ? 앞.slice(끊음 + 1) : 앞;
}
// GF8(2026-12-10): 「Don't forget to …」 같은 긍정 리마인더는 부정이 아니다 — 같은 길이 빈칸으로 지우고 본다(자리 셈 유지)
const 긍정리마인더_RE = /(?:do\s+not|don['’]t)\s+(?:forget|hesitate)\s+to|n[ãa]o\s+esque[çc]a\s+de|đừng\s+quên|dung\s+quen|忘れないで/giu;
// GF7: 매치 자리와 무관한 독립 금지 문구 — 하나라도 있으면 모집글이 아니다
// r5 GA4 · GA26: share도 금지로 보되 운영자 안내(We never share names)는 아래 독립금지있음이 뺀다. 名前は書かないで · 名前も書かないで도 금지다
const 독립금지_RE = /(?:do\s+not|don['’]t|never)\s+(?:comment|write|share|post)\s+(?:your\s+)?names?|(?:コメント(?:欄)?に)?名前[をはも]?書かないで|không\s+(?:viết|bình\s*luận|comment)\s+tên|n[ãa]o\s+(?:comente|escreva)\s+seu\s+nome|ismingizni\s+yozmang/iu;
// r6 GA12: 운영자 1인칭 주어(we · I, 사이 부사 허용 — We personally never share names)
const 운영자1인칭_RE = /\b(?:we|i)(?:['’]ll)?(?:\s+(?:will|would|personally|also|always|strictly|really))*\s*$/i;
/** 독립 금지 문구가 있는가 — 바로 앞 주어가 운영자면 시청자에게 하는 금지가 아니다 */
const 독립금지있음 = (s) => [...s.matchAll(new RegExp(독립금지_RE.source, 'giu'))].some((m) => !운영자1인칭_RE.test(앞절(s, m.index)));
/** 정규식 re가 text에서 부정 · 금지 문맥 없이 맞는가 → { 맞음, 금지 }(금지: 모집 꼴은 맞았지만 부정 · 금지 문맥이라 거른 매치가 있었다)
 *  GF7: 첫 긍정 매치에서 멈추지 않고 끝까지 본다 — 금지 매치 · 독립 금지 문구가 하나라도 있으면 { 맞음: false, 금지: true } */
function 모집판정(re, text) {
  const s = String(text || '').replace(긍정리마인더_RE, (x) => ' '.repeat(x.length));
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  let 금지 = false;
  let 맞음 = false;
  for (const m of s.matchAll(g)) {
    const at = m.index;
    // GF8: 뒤는 매치 끝에서 첫 문장 경계까지만(名前をコメント！住所は禁止의 「禁止」는 다른 문장)
    const 뒤 = s.slice(at + m[0].length, at + m[0].length + 뒤길이).split(/[.!?\n;。！？、,，]/)[0]; // r3 GA21 · r5 GA5: 、 · , · ，도 절 경계
    // 매치 안쪽 끝의 부정 어미(「コメントしないで」처럼 매치에 걸친 꼴)도 뒤로 본다
    // 앞 절에 매치 자체를 이어 본다 — 「Không bình luận tên của bạn」처럼 금지 동사가 매치 첫머리에 걸친 꼴
    if (부정금지_RE.test(앞절(s, at) + m[0]) || 뒤부정_RE.test(뒤) || 뒤부정_RE.test(m[0].slice(-4) + 뒤)) 금지 = true;
    else 맞음 = true;
  }
  if (독립금지있음(s)) 금지 = true;
  return 금지 ? { 맞음: false, 금지: true } : { 맞음, 금지: false };
}
/** 정규식 re가 text에서 부정 · 금지 문맥 없이 한 번이라도 맞는가 */
const 부정없이맞음 = (re, text) => 모집판정(re, text).맞음;
/** 게시물 제목 · 본문이 다섯 언어 이름 모집글인가(부정 · 금지 문맥 제외) */
const 다국어이름게시물인가 = (text) => 부정없이맞음(다국어이름게시물글_RE, text);
/** GE14: 모집 꼴은 맞았지만 부정 · 금지 문맥으로 거른 매치만 있는가(「do not comment your name」 · 「名前を書かないで」) */
const 금지모집글인가 = (re, text) => { const r = 모집판정(re, text); return !r.맞음 && r.금지; };

/** GE3: config.autoAllowedLanguages(문서 허용 언어)가 있으면 그 안의 언어만 무LLM 이름 답글을 쓴다(pt ↔ pt-BR · 대소문자 같게) */
function 자동허용언어인가(config, 언어) {
  const 목록 = config?.autoAllowedLanguages;
  // GF2 · F6(2026-12-10): 칸이 없을 때만 모두 허용 — 빈 배열 · 배열 아닌 손상 값은 fail-closed
  if (목록 === undefined) return true; // r3 GA17: null도 손상 값으로 fail-closed
  if (!Array.isArray(목록) || 목록.length === 0) return false;
  const 다국어 = require('../../lib/다국어이름한글.js');
  const 열쇠 = (x) => (typeof x === 'string' ? (다국어.언어정규화(x) || x.trim().toLowerCase().replace(/_/g, '-')) : null);
  const k = 열쇠(언어);
  return Boolean(k) && 목록.some((x) => 열쇠(x) === k);
}

/** 이 계정이 단 답글이 다섯 언어 이름 변환 문구(「… → 한글」 + 문구 지문)인가 */
function 다국어이름안내답글인가(text) {
  const s = String(text || '');
  if (!/\S+\s*→\s*[가-힣]/.test(s)) return false;
  const norm = 검증.normalize(s);
  return Object.values(다국어이름지문).some((list) => list.some((parts) => 지문일치(norm, parts)));
}

/**
 * 다섯 언어 이름 결과(다국어이름한글.변환하기 허용 결과)로 답글 문구를 고른다 — 최근 답글 지문과 안 겹치는 문구를 먼저,
 * checkReplyQuality(그 페르소나 언어)를 통과한 첫 문구. 추가 조건(틱톡 150자 등)은 accept로 거른다. 없으면 null.
 */
function 문구고르기({ 언어, 결과, persona, row, recentReplies = [], dmKeywords = [], config = {}, keyHash = '', accept = () => true } = {}) {
  const 문구들 = 다국어이름문구[언어];
  if (!문구들 || !결과?.허용) return null;
  const 지문 = 다국어이름지문[언어];
  const seed = Number.parseInt(String(keyHash || '0').slice(0, 8), 16);
  const start = Number.isFinite(seed) ? Math.abs(seed) % 문구들.length : 0;
  const recentWindow = Number.isFinite(Number(config?.recentRepliesWindow)) && Number(config.recentRepliesWindow) > 0 ? Number(config.recentRepliesWindow) : 20;
  const 최근정규 = (recentReplies || []).slice(0, recentWindow).map((t) => 검증.normalize(t));
  for (const pass of ['fresh', 'fallback']) {
    for (let i = 0; i < 문구들.length; i += 1) {
      const idx = (start + i) % 문구들.length;
      if (pass === 'fresh' && 지문[idx].length && 최근정규.some((r) => 지문일치(r, 지문[idx]))) continue;
      const text = 문구들[idx](결과);
      if (!accept(text)) continue;
      const q = 검증.checkReplyQuality(text, { persona, comment: { text: row?.text || '', author: row?.author || '' }, replyLanguage: 언어, recentReplies, dmKeywords, config });
      if (q.ok) return text;
    }
  }
  return null;
}

module.exports = { 이름페르소나언어, 이름표시, 다국어이름문구, 다국어이름지문, 몽골이름게시물글_RE, 몽골이름안내답글_RE, 다국어이름게시물글_RE, 부정금지_RE, 뒤부정_RE, 부정없이맞음, 모집판정, 금지모집글인가, 다국어이름게시물인가, 다국어이름안내답글인가, 자동허용언어인가, 문구고르기, 지문일치 };
