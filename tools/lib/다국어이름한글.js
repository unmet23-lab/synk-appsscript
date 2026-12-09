'use strict';
/**
 * 다국어 이름 → 한글 표기(무의존 순수 모듈, 2026-12-09 — LAB 몽골 · VN · JP · UZ · BR · US 손글씨이름 · 댓글참여 확장).
 *
 *   const 다국어 = require('./다국어이름한글');
 *   다국어.변환하기('My name is Emma', { 언어: 'en' })
 *     // → { 허용: true, 언어: 'en', 원래이름: 'Emma', 이름: 'Emma', 한글: '엠마', 후보: ['엠마'], 음절: ['엠','마'], 음절분해: [...], 출처: '사전' }
 *   다국어.변환하기('さくら', { 언어: 'ja', 이름게시물: true })   // → 사쿠라(가나 결정 변환표)
 *   다국어.변환하기('Анужин бичиж өгөөч', { 언어: 'mn' })      // mn은 tools/lib/몽골이름한글.js에 그대로 맡긴다(결과에 언어: 'mn'만 더한다)
 *   다국어.답글문구(결과)                                        // → 'Emma → 엠마 ✍️'
 *
 * 반환 꼴은 몽골이름한글.변환하기와 같다: { 허용: true, 언어, 원래이름, 이름, 한글, 후보, 음절, 음절분해, 출처: '사전' | '규칙' } 또는 { 허용: false, 언어, 사유 }.
 *
 * 안전 규칙(몽골이름한글과 같은 원칙 — 자기 이름 하나를 적은 댓글에만 답한다):
 *   연락처(숫자 · 전각 숫자 · 전화 · 메일 · 주소 · @핸들) · 욕설 · 유명인 · 남의 이름(my friend · bạn tôi · 友達 · do'stim · meu amigo …) ·
 *   전체 이름(채움말 · 요청 신호어를 뺀 뒤 2어절 이상 — 하이픈으로 붙인 한 낱말만 받는다) · 일반 감상 · 인사말은 거절한다.
 *   이름게시물: false(기본)는 이름 요청 신호어가 있거나, 댓글 전체가 정본 사전에 정확히 맞는 한 낱말일 때만 받는다.
 *   이름게시물: true는 신호어 없는 단독 한 낱말도 받지만 그 언어의 비이름 일반어(감상 · 인사 · 영어 일반 낱말)는 거절한다.
 *   규칙 변환기가 그 언어의 소리로 읽지 못하는 낱말(베트남어 음절 꼴이 아님 · 로마자가 일본어 음절로 끊기지 않음 · 확인 안 된 한자)은 거절한다(fail-closed).
 * 표기: 정본 사전(실제 인기 이름 · 관례 표기)이 먼저, 없으면 언어별 규칙 음차.
 *   vi 성조 벗김 + 초성 · 중성 · 종성 음절 분해(ng → 응 · nh/ch 끝 → 인/익 · t 끝 → ㅅ), ja 가나 50음도 · 탁음 · 반탁음 · 요음 · 촉음 · 장음 · ん 결정표
 *   (로마자는 헵번 · 훈령식으로 가나에 옮긴 뒤 같은 표), uz 라틴(oʻ · gʻ · sh · ch · ng) · 키릴, pt-BR(lh · nh · rr/어두 r → ㅎ · ão → 앙 · ti/di → 치/지 · 끝 e/o → 이/우),
 *   en(영어 철자 규칙 근사 — 사전 밖 이름은 관례와 다를 수 있다).
 */
const 몽골 = require('./몽골이름한글.js');

// ─────────────────────────────── 언어 ───────────────────────────────
const 지원언어 = Object.freeze(['mn', 'vi', 'ja', 'uz', 'pt-BR', 'en']);
// GE17: 프로토타입 없는 표 — 언어정규화('constructor') · ('__proto__')가 Object.prototype 값을 돌려주지 않는다
const 언어별칭 = Object.freeze(Object.assign(Object.create(null), { mn: 'mn', mon: 'mn', vi: 'vi', vn: 'vi', vie: 'vi', ja: 'ja', jp: 'ja', jpn: 'ja', uz: 'uz', uzb: 'uz', 'pt-br': 'pt-BR', pt: 'pt-BR', br: 'pt-BR', por: 'pt-BR', en: 'en', us: 'en', 'en-us': 'en', eng: 'en' }));
/** 언어 코드 정규화(pt → pt-BR · jp → ja · vn → vi · us → en). 모르면 null */
function 언어정규화(lang) {
  const k = String(lang ?? '').trim().toLowerCase().replace(/_/g, '-');
  return 언어별칭[k] || null;
}

// ─────────────────────────────── 한글 조합 ───────────────────────────────
const 초성 = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const 중성 = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
const 종성 = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
function 조합(초, 중, 종 = '') {
  const a = 초성.indexOf(초), b = 중성.indexOf(중), c = 종성.indexOf(종);
  if (a < 0 || b < 0 || c < 0) return null;
  return String.fromCharCode(0xac00 + (a * 21 + b) * 28 + c);
}
const Y글라이드 = Object.freeze({ ㅏ: 'ㅑ', ㅓ: 'ㅕ', ㅗ: 'ㅛ', ㅜ: 'ㅠ', ㅐ: 'ㅒ', ㅔ: 'ㅖ' });
const W글라이드 = Object.freeze({ ㅏ: 'ㅘ', ㅐ: 'ㅙ', ㅓ: 'ㅝ', ㅔ: 'ㅞ', ㅣ: 'ㅟ', ㅗ: 'ㅝ' });

/**
 * 소리 단위 → 한글 음절. 단위: { t: 'V', v: 모음자모, 종? } | { t: 'C', c: 초성자모, 받침?: 홀로일 때 앞 음절 받침, 홀?: 홀로일 때 붙일 모음, l?: ㄹ 겹침, y?: 다음 모음 y 글라이드, 묵?: 홀로면 버림 }
 * 몽골이름한글 음절로와 같은 셈: 자음+모음은 한 음절, 홀로 남은 자음은 받침(열린 앞 음절) 또는 「ㅡ」(sh · ch · j 류는 「ㅣ」)를 붙인다.
 */
function 음절짓기(단위들) {
  const 음 = [];
  const 끝 = () => 음[음.length - 1];
  for (let i = 0; i < 단위들.length; i += 1) {
    const u = 단위들[i];
    const n = 단위들[i + 1];
    if (u.t === 'V') { 음.push({ 초: 'ㅇ', 중: u.v, 종: u.종 || '' }); continue; }
    if (n && n.t === 'V') {
      if (u.l && 음.length && !끝().종) 끝().종 = 'ㄹ';
      음.push({ 초: u.c, 중: u.y ? (Y글라이드[n.v] || n.v) : n.v, 종: n.종 || '' });
      i += 1;
      continue;
    }
    const p = 끝();
    const 열림 = p && !p.종 && !p.삽입;
    if (u.받침 && 열림) { p.종 = u.받침; continue; }
    if (u.l && p && !p.종) { p.종 = 'ㄹ'; continue; }
    if (u.l && p && p.종 === 'ㄹ') continue;   // 끝 ll(Michelle · Mullo) — 이미 ㄹ 받침
    if (u.묵) continue;
    음.push({ 초: u.c, 중: u.홀 || 'ㅡ', 종: '', 삽입: true });
  }
  const out = 음.map((e) => 조합(e.초, e.중, e.종));
  return out.every(Boolean) ? out : null;
}

// ─────────────────────────────── 공통 정규화 · 필터 ───────────────────────────────
const 이모지 = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{FE0F}\u{200D}\u{20E3}]/gu;
const 벗김 = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').normalize('NFC');
const 성조벗김 = (s) => String(s).normalize('NFD').replace(/[̣̀́̃̉]/g, '').normalize('NFC');

function 정규화(원문, 언어) {
  let s = String(원문 ?? '').normalize('NFKC').normalize('NFC')
    .replace(/[‐‑]/g, '-')
    .replace(/\s+[-–—]\s+|\s+[-–—]|[-–—]\s+/g, ' ')
    .replace(이모지, ' ');
  if (언어 === 'uz') s = s.replace(/[ʻʼ’‘`´']/g, "'");
  // GD11: 일본어 로마자 n' + 모음 · y(Shin'ichi · Ken'ichi)는 ん 경계라 아포스트로피를 남긴다 — 지우면 しにち(시니치)가 된다
  else if (언어 === 'ja') s = s.replace(/(n)[’'`´ʻʼ‘](?=[aiueoy])/gi, '$1\uE000').replace(/[’'`´ʻʼ‘]/g, '').replace(/\uE000/g, "'");
  // GE12: 글자 사이 아포스트로피(D’Andre · O'Connor · I'm)는 ASCII 「'」로 남기고, 낱말 가장자리 것만 지운다
  else s = s.replace(/(?<=[\p{L}\p{M}])[’'`´ʻʼ‘](?=\p{L})/gu, '\uE001').replace(/[’'`´ʻʼ‘]/g, '').replace(/\uE001/g, "'");
  s = s.replace(/[^\p{L}\p{M}\s'ー-]+/gu, ' ')
    .replace(/(^|\s)-+|-+(\s|$)/g, ' ');
  s = s.replace(/(^|\s)'+|'+(?=\s|$)/g, '$1');
  return s.replace(/\s+/g, ' ').trim();
}

// 욕설 · 비하 — 부분 문자열(겹칠 낱말이 드문 줄기)
const 금지부분 = ['fuck', 'shit', 'bitch', 'cunt', 'pussy', 'nigg', 'whore', 'slut', 'porn', 'asshole', 'bastard', 'motherf',
  'địt', 'đụ ', 'đéo', 'lồn', 'cặc', 'buồi', 'đĩ ', 'đồ chó', 'chó má', 'óc chó',
  'クソ', 'くそ', '死ね', 'しね', 'バカ', 'ばか', '馬鹿', 'きもい', 'キモい', 'ちんこ', 'まんこ', 'うざい', 'ブス',
  'jalab', 'qanjiq', 'ahmoq', 'itvachcha', 'haromi', 'жалаб', 'қанжиқ', 'аҳмоқ',
  'porra', 'caralho', 'merda', 'buceta', 'arrombad', 'otário', 'otario', 'vagabund', 'piranha',
  '씨발', '시발', '병신', '개새', '좆', '존나', '섹스', 'секс', 'порн', 'хуй', 'пизд', 'бляд', 'сука'];
// 욕설 · 비하 — 낱말 전체가 같을 때만(이름 조각과 겹치는 짧은 줄기)
const 금지낱말 = new Set(['dick', 'sex', 'ass', 'damn', 'ngu', 'đm', 'dm', 'vl', 'vcl', 'cc', 'clm', 'đụ', 'đĩ', 'sik', 'sikay', 'puta', 'puto', 'cu', 'foda', 'fdp', 'viado', 'bosta', 'idiota', 'burro', 'burra']);
// 유명인 · 정치인 · 아이돌(낱말 — 5자 이상은 앞머리도), 여러 낱말 유명인(붙은 구)
const 유명인낱말 = new Set(['trump', 'biden', 'obama', 'putin', 'musk', 'kardashian', 'beyonce', 'rihanna', 'kanye', 'bieber', 'mrbeast', 'lebron', 'kamala', 'hitler', 'stalin', 'zelensky',
  'bts', 'blackpink', 'jungkook', 'jimin', 'taehyung', 'jennie', 'jisoo', 'suga', 'jhope', 'newjeans', 'messi', 'ronaldo', 'neymar', 'ronaldinho',
  'lula', 'bolsonaro', 'pelé', 'pele', 'anitta', 'xuxa', 'mirziyoyev', 'karimov', 'мирзиёев', 'каримов', 'путин', 'трамп',
  'ohtani', 'kishida', 'ishiba', 'takaichi', 'abe', 'chinggis', 'genghis', 'xi', 'jinping']);
const 유명인앞머리 = [...유명인낱말].filter((x) => x.length >= 5);
const 유명인구 = ['taylor swift', 'elon musk', 'donald trump', 'joe biden', 'barack obama', 'kim jong', 'sơn tùng', 'son tung', 'hồ chí minh', 'ho chi minh', 'tô lâm', 'to lam', 'jack j97',
  'shavkat mirziyoyev', 'islom karimov', 'vini jr', 'vinicius junior', 'vinícius júnior', 'shohei ohtani', 'otani shohei',
  '大谷', 'おおたに', 'オオタニ', '岸田', '石破', '高市', '安倍', '木村拓哉', '米津', 'ジョングク', 'ジミン', 'ブラックピンク', '防弾少年団'];
// 남의 이름(가족 · 친구 · 연인) — 구(붙은 꼴)와 낱말
const 남의이름구 = {
  en: ['my friend', 'my mom', 'my mother', 'my dad', 'my father', 'my sister', 'my brother', 'my son', 'my daughter', 'my wife', 'my husband', 'my girlfriend', 'my boyfriend', 'my bestie', 'my bff', 'my crush', 'my baby', 'my kid', 'my grandma', 'my grandpa', 'my aunt', 'my uncle', 'my cousin', 'my teacher', 'my boss', 'my partner', 'my gf', 'my bf'],
  vi: ['bạn tôi', 'bạn mình', 'bạn em', 'bạn thân', 'bạn gái', 'bạn trai', 'mẹ tôi', 'mẹ mình', 'mẹ em', 'bố tôi', 'bố mình', 'bố em', 'ba tôi', 'ba mình', 'ba em', 'má tôi', 'chị tôi', 'chị mình', 'chị em tôi', 'anh tôi', 'anh mình', 'anh trai', 'em tôi', 'em mình', 'em gái', 'em trai', 'con tôi', 'con mình', 'con gái', 'con trai', 'vợ tôi', 'vợ mình', 'chồng tôi', 'chồng mình', 'người yêu', 'ông tôi', 'bà tôi', 'cô giáo', 'thầy giáo', 'của mẹ', 'của bố', 'của bạn tôi',
    // E4: 제3자 관계어(Tên chị em là Linh · Tên chị của em là Linh)
    'chị em', 'chị của em', 'của chị', 'anh em', 'anh của em', 'em của mình', 'con em',
    // 2026-12-10 F2 · GF10: 제3자 지칭(Tên chị là Linh · Tên anh là Nam · Tên em trai …)
    'tên chị', 'ten chi', 'chị là', 'chi la', 'tên anh', 'ten anh', 'anh là', 'anh la', 'tên em trai', 'tên em gái', 'chị linh'],
  uz: ["do'stim", 'dostim', "do'stimni", "do'stimning", 'dugonam', 'onam', 'onamni', 'onamning', 'otam', 'otamni', 'otamning', 'opam', 'akam', 'ukam', 'singlim', 'qizim', "o'g'lim", 'oglim', 'xotinim', 'erim', 'sevgilim', 'buvim', 'bobom', 'ustozim', 'дўстим', 'онам', 'отам', 'опам', 'акам', 'укам', 'синглим', 'қизим', 'ўғлим', 'хотиним', 'эрим', 'севгилим'],
  'pt-BR': ['meu amigo', 'minha amiga', 'minha mãe', 'minha mae', 'meu pai', 'minha irmã', 'minha irma', 'meu irmão', 'meu irmao', 'meu filho', 'minha filha', 'minha esposa', 'meu marido', 'meu namorado', 'minha namorada', 'minha avó', 'minha avo', 'meu avô', 'meu avo', 'meu primo', 'minha prima', 'meu crush', 'minha professora', 'meu professor', 'minha mulher', 'meu bebê',
    // r3 A3 · GA9: 3인칭 소유(Escreve o nome da Júlia · O nome do Pedro)
    'nome da', 'nome do', 'nome de'],
  ja: ['友達', 'ともだち', 'トモダチ', '友人', '親友', 'お母さん', 'おかあさん', 'お父さん', 'おとうさん', '母', '父', 'ママ', 'パパ', '姉', '兄', '妹', '弟', '娘', '息子', '彼氏', '彼女', '旦那', '嫁', '夫', '妻', '子供', '子ども', '祖母', '祖父', 'おばあちゃん', 'おじいちゃん', '先生', '推し'],
};
// 낱말은 언어별(영어 son은 베트남 이름 Sơn의 성조 없는 꼴과 겹친다 — en에서만 본다)
const 남의이름낱말 = {
  en: new Set(['friend', 'friends', 'mom', 'mum', 'mother', 'dad', 'father', 'sister', 'brother', 'son', 'daughter', 'wife', 'husband', 'girlfriend', 'boyfriend', 'bestie', 'grandma', 'grandpa', 'cousin', 'aunt', 'uncle']),
  'pt-BR': new Set(['amigo', 'amiga', 'mãe', 'mae', 'pai', 'irmã', 'irmão', 'filho', 'filha', 'esposa', 'marido', 'namorado', 'namorada']),
  vi: new Set(['mẹ', 'bố', 'vợ', 'chồng']),
  uz: new Set(['onam', 'otam', 'opam', 'akam', 'ukam', 'singlim', 'qizim', 'xotinim', 'erim', 'sevgilim', "do'stim", 'dostim']),
  ja: new Set(),
};

const 낱말나누기 = (s) => String(s).toLowerCase().split(/[^\p{L}\p{M}'-]+/u).filter(Boolean);

// GE2: 폭 없는 공백 · 결합자 · 소프트 하이픈 · 단어 결합자 — 핸들(@\u200Bsakura) · 연락처 검사 전에 지운다
const 폭없음 = /[\u200B-\u200D\uFEFF\u00AD\u2060]/g;
// GE7: 「쓰지 마」 부정 요청(이름을 적어 달라는 글이 아니다)
const 부정요청 = /(?:n[ãa]o\s+escrev|don'?t\s+write|do\s+not\s+write|kh[ôo]ng\s+vi[ếe]t|đ[ừu]ng\s+vi[ếe]t|dung\s+viet|書かないで|かかないで|yozmang|ёзманг)/iu;
function 원문검사(글, 언어) {
  const s = String(글 ?? '').replace(폭없음, '');
  if (!s.trim()) return { 허용: false, 사유: '빈 글' };
  const 호환 = s.normalize('NFKC');
  if ([s, 호환].some((x) => /[@＠][\p{L}\p{N}_.]+/u.test(x))) return { 허용: false, 사유: '연락처 · 핸들 · 주소' };
  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.[a-z]{2,}\b/i.test(호환)) return { 허용: false, 사유: '연락처 · 핸들 · 주소' };
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(호환)) return { 허용: false, 사유: '연락처 · 핸들 · 주소' };
  if (/\p{Nd}/u.test(s) || /\p{Nd}/u.test(호환)) return { 허용: false, 사유: '숫자 · 전화번호' };
  const 낮춤 = 호환.normalize('NFC').toLowerCase();
  const 붙임 = ` ${낮춤.replace(이모지, ' ').replace(/[^\p{L}\p{M}'-]+/gu, ' ').replace(/\s+/g, ' ').trim()} `;
  const 히라낮춤 = 가타가나를히라로(낮춤);
  if (금지부분.some((w) => (w.endsWith(' ') ? 붙임.includes(` ${w}`) : 낮춤.includes(w) || 히라낮춤.includes(가타가나를히라로(w))))) return { 허용: false, 사유: '금지어 · 욕설' };
  const 낱말들 = 낱말나누기(낮춤.replace(이모지, ' '));
  if (낱말들.some((w) => 금지낱말.has(w))) return { 허용: false, 사유: '금지어 · 욕설' };
  if (부정요청.test(낮춤.replace(/[ʻʼ’`‘´]/g, "'"))) return { 허용: false, 사유: '쓰지 말라는 글(부정 요청)' };
  // E2: 일본어 로마자 낱말(chinko · baka · kuso · kimoi · uzai)은 가나로 옮겨 가나 욕설 줄기로 다시 본다
  if (언어 === 'ja' && 낱말들.some((w) => { const 가나 = /^[a-zāīūēōâîûêô'-]+$/.test(w) ? 로마자를가나로(마크론풀기(w)) : null; return Boolean(가나) && (금지부분.some((x) => !x.endsWith(' ') && 가나.includes(x)) || 금지낱말.has(가나)); })) return { 허용: false, 사유: '금지어 · 욕설' };
  const 유명 = 유명인검사(낮춤, 낱말들);
  if (유명) return { 허용: false, 사유: 유명 };
  const 구들 = 언어 === 'ja' ? 남의이름구.ja : [...(남의이름구[언어] || []), ...남의이름구.en];
  if (구들.some((p) => (언어 === 'ja' ? 낮춤.includes(p) : 붙임.includes(` ${p} `)))) return { 허용: false, 사유: '남의 이름' };
  if (낱말들.some((w) => (남의이름낱말[언어] || new Set()).has(w))) return { 허용: false, 사유: '남의 이름' };
  return { 허용: true, 사유: null };
}

function 유명인검사(낮춤, 낱말들) {
  const 붙임 = ` ${낱말들.join(' ')} `;
  const 벗긴붙임 = 벗김(붙임);
  if (유명인구.some((p) => 낮춤.includes(p) || 붙임.includes(` ${p} `) || 벗긴붙임.includes(` ${벗김(p)} `))) return '유명인 · 정치인';
  const 후보 = 낱말들.flatMap((w) => [w, w.replace(/-/g, ''), 벗김(w), w.replace(/([a-z])\1+/g, '$1')]);
  if (후보.some((w) => 유명인낱말.has(w) || 유명인앞머리.some((c) => w.startsWith(c)))) return '유명인 · 정치인';
  return null;
}

// ─────────────────────────────── 언어별 낱말 표 ───────────────────────────────
const 영어채움 = ['my', 'name', 'names', 'is', 'im', 'i', 'am', 'me', 'please', 'pls', 'plz', 'write', 'writing', 'written', 'in', 'korean', 'hangul', 'hi', 'hello', 'hey', 'call', 'called', 'and', 'the', 'do', 'can', 'you', 'could', 'would', 'mine', 'thanks', 'thank', 'its', 'this', 'here', 'what', 'about', 'how', 'to', 'of', 'for', 'letters', 'letter', 'a', 'an', 'it', 'so', 'be', 'next', 'mines', 'pretty', 'try', 'with', 'one', 'like'];
const 표 = {
  vi: {
    채움: ['tên', 'ten', 'của', 'cua', 'tôi', 'toi', 'em', 'là', 'la', 'viết', 'viet', 'giúp', 'giup', 'cho', 'với', 'voi', 'nha', 'nhé', 'nhe', 'ạ', 'ơi', 'oi', 'tiếng', 'tieng', 'hàn', 'hangul', 'chữ', 'được', 'duoc', 'không', 'khong', 'ko', 'k', 'admin', 'ad', 'thử', 'đi', 'di', 'nhá', 'xin', 'dùm', 'giùm', 'hộ', 'xem', 'sao', 'nào', 'nao', 'vậy', 'vay', 'gọi', 'goi', 'mình', 'mik', 'mk', 'shop', 'name', 'is', 'please', 'write', 'korean', 'hi', 'hello', 'cảm', 'ơn', 'làm'],
    // 이름과 겹치는 성조 없는 꼴(Thu · Chi · Han · Lam · My · Nam · Viet)은 채움말 · 감상말에 넣지 않는다
    // ↑ 「mình」은 「나」(자기소개 채움말)라 뺀다 — 이름 Minh(성조 없는 minh)은 채움말에 넣지 않는다
    감상: ['hay', 'quá', 'qua', 'đẹp', 'dep', 'dễ', 'de', 'thương', 'thuong', 'cảm', 'cam', 'ơn', 'on', 'tuyệt', 'tuyet', 'vời', 'voi', 'xinh', 'giỏi', 'gioi', 'xịn', 'xin', 'đỉnh', 'dinh', 'ghê', 'ghe', 'vui', 'thích', 'thich', 'yêu', 'yeu', 'trời', 'troi', 'hihi', 'haha', 'hehe', 'video', 'clip', 'chào', 'chao', 'học', 'hoc', 'quốc', 'quoc', 'cute', 'nice', 'love', 'wow', 'ok', 'oke', 'okela', 'rồi', 'roi', 'nữa', 'nua', 'luôn', 'luon', 'lắm', 'chuẩn', 'chuan', 'siêu', 'sieu', 'bài', 'bai', 'kênh', 'kenh', 'thật', 'that', 'quá trời', 'đáng', 'dang', 'yêu'],
    실명겸감상: ['thương', 'xinh', 'vui', 'hay'],
    신호: ['tên', 'ten', 'viết', 'viet', 'hangul', 'name', 'write', 'gọi', 'goi'],
    신호둘: [['tiếng', 'hàn'], ['tieng', 'han']],
  },
  uz: {
    채움: ['mening', 'menin', 'meni', 'ismim', 'ismimni', 'ismi', 'ism', 'ismni', 'ismingizni', 'yozib', 'yozing', 'yozib', 'yozvoring', 'yozvor', 'yozing', 'yozsangiz', 'bering', 'ber', 'bersangiz', 'iltimos', 'koreyscha', 'koreys', 'koreyschada', 'tilida', 'hangul', 'harflarda', 'harfida', 'harflar', 'bilan', 'men', 'va', 'ham', 'qilib', 'kerak', 'chi', 'deb', 'shu', 'mana', 'bu', 'name', 'my', 'is', 'please', 'write', 'hi', 'hello',
      'менинг', 'исмим', 'исмимни', 'исм', 'исми', 'ёзиб', 'ёзинг', 'беринг', 'илтимос', 'корейсча', 'мен', 'ва', 'ҳам', 'деб'],
    감상: ["zo'r", 'zor', "zo'rku", 'rahmat', 'raxmat', 'salom', 'assalomu', 'alaykum', 'ajoyib', 'chiroyli', 'yaxshi', 'super', 'qoyil', 'barakalla', 'voy', 'juda', 'yoqdi', 'yoqimli', 'omad', 'dars', 'video', 'til', "o'zbekiston", 'uzbekistan', 'mazza', 'judayam', 'gap', "yo'q", 'yoq', 'zor', 'nice', 'love', 'wow', 'cool', 'ok',
      'зўр', 'зур', 'раҳмат', 'рахмат', 'салом', 'ажойиб', 'чиройли', 'яхши', 'жуда', 'ёқди', 'қойил', 'супер', 'видео'],
    실명겸감상: ['omad', 'yaxshi'],
    신호: ['ism', 'ismim', 'ismimni', 'ismi', 'ismni', 'yozib', 'yozing', 'yozvoring', 'koreyscha', 'hangul', 'name', 'write', 'исм', 'исмим', 'исмимни', 'ёзиб', 'ёзинг', 'корейсча'],
    신호둘: [],
  },
  'pt-BR': {
    채움: ['meu', 'nome', 'é', 'e', 'me', 'chamo', 'eu', 'sou', 'escreve', 'escreva', 'escrever', 'escrevem', 'em', 'coreano', 'hangul', 'por', 'favor', 'pfv', 'pf', 'pfvr', 'pls', 'oi', 'olá', 'ola', 'o', 'a', 'do', 'da', 'de', 'faz', 'faça', 'faca', 'fazer', 'como', 'fica', 'ficaria', 'aqui', 'tb', 'também', 'tambem', 'mim', 'pra', 'para', 'comigo', 'ai', 'aí', 'esse', 'meus', 'name', 'my', 'is', 'please', 'write', 'hi', 'hello', 'letras', 'coreanas'],
    감상: ['legal', 'lindo', 'linda', 'obrigado', 'obrigada', 'top', 'demais', 'amei', 'adorei', 'maravilhoso', 'maravilhosa', 'incrível', 'incrivel', 'perfeito', 'perfeita', 'bonito', 'bonita', 'fofo', 'fofa', 'show', 'massa', 'sensacional', 'parabéns', 'parabens', 'kkk', 'kkkk', 'kkkkk', 'haha', 'vídeo', 'video', 'coreia', 'brasil', 'aula', 'muito', 'bom', 'boa', 'bem', 'ótimo', 'otimo', 'gostei', 'amo', 'que', 'isso', 'nossa', 'caramba', 'uau', 'valeu', 'vlw', 'tmj', 'rs', 'nice', 'love', 'wow', 'cool', 'ok', 'cute', 'lindoo', 'lindaa', 'bela'],
    실명겸감상: ['linda', 'bela'],
    신호: ['nome', 'escreve', 'escreva', 'escrever', 'coreano', 'hangul', 'chamo', 'name', 'write'],
    신호둘: [],
  },
  en: {
    채움: 영어채움,
    감상: ['nice', 'cute', 'love', 'great', 'amazing', 'awesome', 'cool', 'wow', 'good', 'beautiful', 'lovely', 'best', 'super', 'video', 'thanks', 'thank', 'hello', 'hi', 'hey', 'omg', 'lol', 'haha', 'so', 'very', 'really', 'this', 'that', 'is', 'it', 'the', 'learn', 'want', 'to', 'much', 'too', 'pretty', 'yes', 'ok', 'okay'],
    실명겸감상: ['grace', 'joy', 'hope', 'faith', 'sunny', 'summer', 'happy', 'lucky'],
    신호: ['name', 'write', 'hangul', 'korean', 'call', 'called'],
    신호둘: [],
  },
  ja: {
    // 가나 · 한자 채움말(붙은 글이라 부분 문자열로 지운다 — 긴 것부터)
    채움: ['私の名前は', 'わたしの名前は', 'わたしのなまえは', '僕の名前は', 'ぼくの名前は', '俺の名前は', '自分の名前は', '名前は', 'なまえは', '名前を', 'なまえを', '名前', 'なまえ',
      '私は', 'わたしは', '僕は', 'ぼくは', '俺は', 'おれは', '私', 'わたし', '僕', 'ぼく',
      'と言います', 'といいます', 'って言います', 'っていいます', 'と申します', 'ともうします', 'って呼んで', 'でーす', 'です', 'だよ', 'だよー', 'ですか',
      'をハングルで', 'をハングルに', 'を韓国語で', 'を韓国語に', 'ハングルで', 'ハングルに', '韓国語で', '韓国語に', 'ハングル', '韓国語',
      'を書いてください', '書いてください', '書いて欲しいです', '書いてほしいです', '書いて欲しい', '書いてほしい', 'を書いて', '書いて', 'かいてください', 'かいて', 'お願いします', 'おねがいします', 'お願い', 'おねがい', 'ください', 'くださ', 'してください', 'どう書く', 'で書くと', 'こんにちは', 'こんばんは', 'はじめまして', 'よろしく', 'よろしくお願いします',
    ],
    라틴채움: ['my', 'name', 'is', 'please', 'write', 'hangul', 'korean', 'in', 'hi', 'hello'],
    // GD5: だいすき · ほんとうに 등 — 긴 것부터 지우므로 「すき」가 「だいすき」를 갈라 「だい」를 남기지 않는다
    감상: ['書いてくれて', 'かいてくれて', 'だいすき', 'ダイスキ', 'ほんとうに', '本当に', 'ありがとうございます', 'うれしい', '嬉しい', 'たのしい', '楽しい', 'さいこう', 'すごい', 'スゴい', 'スゴイ', 'すご', 'かわいい', 'カワイイ', '可愛い', 'かわいー', 'ありがとうございます', 'ありがとう', 'ありがと', 'きれい', '綺麗', 'キレイ', '素敵', 'すてき', 'ステキ', '最高', 'いいね', '大好き', '好き', 'すき', '面白い', 'おもしろい', 'やばい', 'ヤバい', 'ヤバイ', 'おはよう', 'なるほど', '上手', 'じょうず', '感動', '天才', 'うまい', '勉強になります', '勉強', 'かっこいい', 'カッコいい', 'かっこいー', '笑', 'www', 'ww', '草', '動画', 'kawaii', 'sugoi', 'arigato', 'arigatou', 'nice', 'love', 'cute', 'wow'],
    실명겸감상: [],
    신호: ['名前', 'なまえ', 'ハングル', '書いて', 'かいて', '韓国語', 'name', 'write', 'hangul'],
    신호둘: [],
  },
};
const 집합 = Object.fromEntries(Object.entries(표).map(([k, v]) => [k, { 채움: new Set(v.채움), 감상: new Set(v.감상), 실명겸감상: new Set(v.실명겸감상), 신호: new Set(v.신호), 신호둘: v.신호둘 }]));

// ─────────────────────────────── 정본 사전 ───────────────────────────────
const 사전 = {
  vi: {
    Linh: '린', Minh: '민', Anh: '안', Trang: '짱', Huy: '후이', 'Thảo': '타오', Vy: '비', 'Ngọc': '응옥', 'Tuấn': '뚜언', 'Phương': '프엉', Nam: '남', Lan: '란', Mai: '마이', Khoa: '코아', Nhi: '니',
    'Hương': '흐엉', 'Quân': '꾸언', 'Đức': '득', 'Hà': '하', Chi: '찌', My: '미', 'Phúc': '푹', 'Bảo': '바오', 'Khánh': '카인', 'Dũng': '중', 'Tú': '뚜', 'Trâm': '쩜', 'Yến': '옌', 'Hằng': '항', Long: '롱',
    'Hùng': '훙', 'Đạt': '닷', 'Sơn': '선', 'Hải': '하이', 'Thư': '트', 'Ngân': '응언', 'Hiếu': '히에우', 'Kiên': '끼엔', 'Tâm': '떰', 'Quỳnh': '꾸인',
    'Thùy': '투이', 'Hạnh': '하인', Nhung: '늉', 'Tiến': '띠엔', 'Thắng': '탕', 'Hiền': '히엔', Hoa: '호아', 'Lâm': '럼', 'Việt': '비엣', Giang: '장', Thu: '투',
  },
  ja: {
    Haruka: '하루카', Yui: '유이', Sakura: '사쿠라', Ren: '렌', Sora: '소라', Aoi: '아오이', Haruto: '하루토', Yuna: '유나', Hina: '히나', Mei: '메이', Riku: '리쿠', Minato: '미나토', Kaito: '카이토', Hana: '하나', Mio: '미오',
    Koharu: '코하루', Tsumugi: '쓰무기', Hinata: '히나타', Sota: '소타', Itsuki: '이쓰키', Rio: '리오', Yuto: '유토', Asahi: '아사히', Ema: '에마', Natsuki: '나쓰키', Kenji: '켄지', Takumi: '타쿠미', Ayaka: '아야카',
    Misaki: '미사키', Nanami: '나나미', Akari: '아카리', Honoka: '호노카', Shota: '쇼타', Daiki: '다이키', Ryota: '료타',
    Yuki: '유키', Rin: '린', Ichika: '이치카', Akane: '아카네', Kaede: '카에데', Yamato: '야마토', Hayato: '하야토', Tsubasa: '쓰바사', Kotone: '코토네', Ryo: '료',
  },
  uz: {
    Madina: '마디나', Jasur: '자수르', Aziz: '아지즈', Dilnoza: '딜노자', Sardor: '사르도르', Malika: '말리카', Sevara: '세바라', Bekzod: '벡조드', Shohruh: '쇼흐루흐', Gulnora: '굴노라', Farrux: '파루흐', Kamola: '카몰라',
    Timur: '티무르', Nodira: '노디라', Shahzoda: '샤흐조다', "Ulug'bek": '울루그벡', Javohir: '자보히르', Mohira: '모히라', Doston: '도스톤', Zilola: '질롤라', Nilufar: '닐루파르', Sanjar: '산자르', Otabek: '오타벡',
    Feruza: '페루자', Sherzod: '셰르조드', Umida: '우미다', Jamshid: '잠시드', Munisa: '무니사', Laziz: '라지즈', Ruxshona: '루흐쇼나', Bobur: '보부르', Laylo: '라일로', Asal: '아살', Davron: '다브론', Nigora: '니고라',
    Ziyoda: '지요다', Islom: '이슬롬', Muslima: '무슬리마', Abror: '아브로르', Sabina: '사비나',
  },
  'pt-BR': {
    Gabriel: '가브리엘', Lucas: '루카스', Maria: '마리아', Ana: '아나', 'Júlia': '줄리아', Mateus: '마테우스', Beatriz: '베아트리스', Rafael: '하파엘', Pedro: '페드루', Larissa: '라리사', 'Letícia': '레티시아',
    'João': '주앙', Camila: '카밀라', Mariana: '마리아나', Felipe: '펠리피', Gustavo: '구스타부', Amanda: '아만다', Bruna: '브루나', Thiago: '치아구', 'Vitória': '비토리아', Sofia: '소피아', Helena: '엘레나',
    Miguel: '미겔', Arthur: '아르투르', Davi: '다비', Bernardo: '베르나르두', Heitor: '에이토르', Alice: '알리시', Laura: '라우라', Manuela: '마누엘라', Valentina: '발렌치나', Luiza: '루이자', Giovanna: '지오바나',
    Isabela: '이자벨라', 'Cauã': '카우앙', Enzo: '엔주', 'Vinícius': '비니시우스', Rodrigo: '호드리구', Fernanda: '페르난다', Carolina: '카롤리나',
    Guilherme: '길레르미', Matheus: '마테우스', Lorena: '로레나', Yasmin: '야스민', Nicolas: '니콜라스',
  },
  en: {
    Emma: '엠마', Liam: '리암', Olivia: '올리비아', Noah: '노아', Mia: '미아', Sophia: '소피아', Ethan: '이든', Chloe: '클로이', Lucas: '루카스', Hannah: '한나', Grace: '그레이스', Daniel: '다니엘', Ava: '에이바',
    Amelia: '아멜리아', Harper: '하퍼', Evelyn: '에블린', Abigail: '아비게일', Emily: '에밀리', Ella: '엘라', Elizabeth: '엘리자베스', James: '제임스', Benjamin: '벤자민', Elijah: '일라이자', Mason: '메이슨',
    Logan: '로건', Alexander: '알렉산더', Jacob: '제이콥', Michael: '마이클', William: '윌리엄', Henry: '헨리', Jackson: '잭슨', Sebastian: '세바스찬', Jack: '잭', Owen: '오언', Samuel: '새뮤얼', Matthew: '매튜',
    Lily: '릴리', Zoe: '조이', Maya: '마야', Sarah: '사라', Rachel: '레이첼', Jessica: '제시카', Ashley: '애슐리', Taylor: '테일러', Jordan: '조던', Alex: '알렉스', Chris: '크리스', Ryan: '라이언', Kevin: '케빈',
  },
};
// 일본 한자 이름 — 읽기가 확정된 소수만(둘로 읽히면 후보 둘). 이 밖의 한자는 「한자 발음 확인 필요」로 거절한다.
const 한자사전 = Object.freeze({ '桜': '사쿠라', '陽菜': ['히나', '하루나'], '蓮': '렌', '蒼': ['아오이', '소'], '葵': '아오이', '凛': '린', '結衣': '유이', '湊': '미나토', '美咲': '미사키', '七海': '나나미', '翔太': '쇼타' });

const 사전키 = (s) => String(s).normalize('NFC').toLowerCase().replace(/[’`´ʻʼ‘]/g, "'");
const 사전색인 = Object.fromEntries(Object.entries(사전).map(([lang, d]) => {
  const 정확 = new Map(Object.keys(d).map((k) => [사전키(k), k]));
  // 벗긴 꼴(성조 · 악센트 · 아포스트로피 없음) — 둘 이상 모이면 버린다(애매하면 규칙)
  const 벗긴 = new Map();
  for (const k of Object.keys(d)) { const x = 벗김(사전키(k)).replace(/'/g, ''); 벗긴.set(x, 벗긴.has(x) && 벗긴.get(x) !== k ? null : k); }
  for (const [x, k] of 벗긴) if (!k) 벗긴.delete(x);
  // GE6: 성조만 벗긴 꼴(ă · â · ê · ô · ơ · ư · đ 구별자는 남긴다 — Hưng이 Hùng에 붙지 않는다)
  const 성조 = new Map();
  for (const k of Object.keys(d)) { const x = 성조벗김(사전키(k)); 성조.set(x, 성조.has(x) && 성조.get(x) !== k ? null : k); }
  for (const [x, k] of 성조) if (!k) 성조.delete(x);
  return [lang, { 정확, 벗긴, 성조 }];
}));
// ja 가나 색인 — 로마자 사전 이름을 히라가나로 옮긴 꼴(さくら · ハルト → Sakura · Haruto)
let ja가나색인값 = null;
const ja가나색인 = () => {
  if (ja가나색인값) return ja가나색인값;
  const m = new Map();
  for (const k of Object.keys(사전.ja)) { const 가나 = 로마자를가나로(k); if (가나) m.set(가나, m.has(가나) && m.get(가나) !== k ? null : k); }
  for (const [x, k] of m) if (!k) m.delete(x);
  ja가나색인값 = m;
  return m;
};
function 사전찾기(이름, 언어) {
  const 색 = 사전색인[언어];
  if (!색) return null;
  if (언어 === 'ja' && /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(이름)) return ja가나색인().get(가타가나를히라로(이름)) || null;
  // GE10: 우즈베크 키릴(Мадина)은 라틴으로 옮겨 라틴 정본 사전(Madina)과 맞춘다
  if (언어 === 'uz' && /\p{Script=Cyrillic}/u.test(이름)) {
    const 라틴 = 우즈라틴(이름);
    return 라틴 ? 사전찾기(라틴, 'uz') : null;
  }
  const k = 사전키(이름);
  if (색.정확.get(k)) return 색.정확.get(k);
  if (언어 === 'vi') {
    // GE6: ① 정확 ② 성조만 벗긴 꼴 ③ 구별자(ă · â · ê · ô · ơ · ư · đ)가 하나도 없는 순수 ASCII 입력일 때만 전체 벗김
    const 성 = 색.성조.get(성조벗김(k));
    if (성) return 성;
    if (!/^[a-z'\s-]+$/.test(k)) return null; // GF11 · r3 GA24: 전체 벗김은 순수 ASCII 입력만(Tứ ≠ Tú · Tám ≠ Tâm)
  }
  return 색.벗긴.get(벗김(k).replace(/'/g, '')) || null;
}

// ─────────────────────────────── vi 규칙 ───────────────────────────────
const vi초성 = [['ngh', 'NG'], ['ng', 'NG'], ['nh', 'NH'], ['ch', 'ㅉ'], ['tr', 'ㅉ'], ['th', 'ㅌ'], ['ph', 'ㅍ'], ['kh', 'ㅋ'], ['gh', 'ㄱ'], ['gi', 'GI'], ['qu', 'QU'],
  ['b', 'ㅂ'], ['c', 'ㄲ'], ['k', 'ㄲ'], ['d', 'ㅈ'], ['đ', 'ㄷ'], ['g', 'ㄱ'], ['h', 'ㅎ'], ['l', 'ㄹ'], ['m', 'ㅁ'], ['n', 'ㄴ'], ['p', 'ㅃ'], ['r', 'ㄹ'], ['s', 'ㅅ'], ['t', 'ㄸ'], ['v', 'ㅂ'], ['x', 'ㅆ']];
const vi종성 = [['ng', 'ㅇ'], ['nh', 'NH'], ['ch', 'CH'], ['c', 'ㄱ'], ['m', 'ㅁ'], ['n', 'ㄴ'], ['p', 'ㅂ'], ['t', 'ㅅ']];
const vi중성 = {
  a: ['ㅏ'], ă: ['ㅏ'], â: ['ㅓ'], e: ['ㅐ'], ê: ['ㅔ'], i: ['ㅣ'], y: ['ㅣ'], o: ['ㅗ'], ô: ['ㅗ'], ơ: ['ㅓ'], u: ['ㅜ'], ư: ['ㅡ'],
  ai: ['ㅏ', 'ㅣ'], ao: ['ㅏ', 'ㅗ'], au: ['ㅏ', 'ㅜ'], ay: ['ㅏ', 'ㅣ'], âu: ['ㅓ', 'ㅜ'], ây: ['ㅓ', 'ㅣ'], eo: ['ㅐ', 'ㅗ'], êu: ['ㅔ', 'ㅜ'],
  ia: ['ㅣ', 'ㅏ'], iê: ['ㅣ', 'ㅔ'], yê: ['ㅣ', 'ㅔ'], iu: ['ㅣ', 'ㅜ'], iêu: ['ㅣ', 'ㅔ', 'ㅜ'], yêu: ['ㅣ', 'ㅔ', 'ㅜ'],
  oa: ['ㅗ', 'ㅏ'], oă: ['ㅗ', 'ㅏ'], oai: ['ㅗ', 'ㅏ', 'ㅣ'], oay: ['ㅗ', 'ㅏ', 'ㅣ'], oe: ['ㅗ', 'ㅐ'], oi: ['ㅗ', 'ㅣ'], ôi: ['ㅗ', 'ㅣ'], ơi: ['ㅓ', 'ㅣ'], oo: ['ㅗ'],
  ua: ['ㅜ', 'ㅓ'], uâ: ['ㅜ', 'ㅓ'], uô: ['ㅜ', 'ㅗ'], uôi: ['ㅜ', 'ㅗ', 'ㅣ'], ui: ['ㅜ', 'ㅣ'], uy: ['ㅜ', 'ㅣ'], uyê: ['ㅜ', 'ㅖ'], uya: ['ㅜ', 'ㅣ', 'ㅏ'], uê: ['ㅜ', 'ㅔ'], uơ: ['ㅜ', 'ㅓ'],
  ưa: ['ㅡ', 'ㅓ'], ưi: ['ㅡ', 'ㅣ'], ươ: ['ㅡ', 'ㅓ'], ươi: ['ㅡ', 'ㅓ', 'ㅣ'], ươu: ['ㅡ', 'ㅓ', 'ㅜ'], ưu: ['ㅡ', 'ㅜ'],
};
// qu 뒤 중성(u 글라이드를 앞에 붙인 꼴)
const vi꾸중성 = { a: ['ㅜ', 'ㅏ'], ă: ['ㅜ', 'ㅏ'], â: ['ㅜ', 'ㅓ'], e: ['ㅜ', 'ㅐ'], ê: ['ㅜ', 'ㅔ'], i: ['ㅜ', 'ㅣ'], y: ['ㅜ', 'ㅣ'], ơ: ['ㅜ', 'ㅓ'], yê: ['ㅜ', 'ㅖ'], ay: ['ㅜ', 'ㅏ', 'ㅣ'], ai: ['ㅜ', 'ㅏ', 'ㅣ'], ây: ['ㅜ', 'ㅓ', 'ㅣ'], o: ['ㅜ', 'ㅗ'] };

/** 베트남어 음절 하나 → 한글 음절 배열(음절 꼴이 아니면 null) */
function vi음절(원) {
  let s = 성조벗김(원.toLowerCase());
  if (!/^[a-zăâêôơưđ]+$/.test(s)) return null;
  let 초 = '';
  for (const [k, v] of vi초성) if (s.startsWith(k)) { 초 = v; s = s.slice(k.length); break; }
  if (초 === 'GI') { if (!s || !/^[aăâeêioôơuưy]/.test(s)) { 초 = 'ㅈ'; s = `i${s}`; } else 초 = 'ㅈ'; }
  let 끝 = '';
  for (const [k, v] of vi종성) if (s.endsWith(k) && s.length > k.length) { 끝 = v; s = s.slice(0, -k.length); break; }
  let 모음;
  if (초 === 'QU') { 모음 = vi꾸중성[s]; 초 = 'ㄲ'; } else if (!초 && s === 'yê') 모음 = ['ㅖ']; else 모음 = vi중성[s];
  if (!모음 || !모음.length) return null;
  const 음 = [];
  let 첫초 = 초;
  if (초 === 'NG') { 음.push({ 초: 'ㅇ', 중: 'ㅡ', 종: 'ㅇ' }); 첫초 = 'ㅇ'; }
  let 첫중 = 모음[0];
  if (초 === 'NH') { 첫초 = 'ㄴ'; 첫중 = Y글라이드[첫중] || 첫중; }
  음.push({ 초: 첫초 || 'ㅇ', 중: 첫중, 종: '' });
  for (const v of 모음.slice(1)) 음.push({ 초: 'ㅇ', 중: v, 종: '' });
  const 마지막 = 음[음.length - 1];
  if (끝 === 'NH' || 끝 === 'CH') {
    const 받 = 끝 === 'NH' ? 'ㄴ' : 'ㄱ';
    if (마지막.중 === 'ㅣ' || 마지막.중 === 'ㅔ') 마지막.종 = 받; else 음.push({ 초: 'ㅇ', 중: 'ㅣ', 종: 받 });
  } else if (끝) 마지막.종 = 끝;
  const out = 음.map((e) => 조합(e.초, e.중, e.종));
  return out.every(Boolean) ? out : null;
}
function vi규칙(이름) {
  const out = [];
  for (const p of 이름.split('-').filter(Boolean)) { const r = vi음절(p); if (!r) return null; out.push(...r); }
  return out.length ? out : null;
}

// ─────────────────────────────── ja 규칙(가나 결정 변환표) ───────────────────────────────
const 가나표 = {
  あ: '아', い: '이', う: '우', え: '에', お: '오', か: '카', き: '키', く: '쿠', け: '케', こ: '코', が: '가', ぎ: '기', ぐ: '구', げ: '게', ご: '고',
  さ: '사', し: '시', す: '스', せ: '세', そ: '소', ざ: '자', じ: '지', ず: '즈', ぜ: '제', ぞ: '조', た: '타', ち: '치', つ: '쓰', て: '테', と: '토',
  だ: '다', ぢ: '지', づ: '즈', で: '데', ど: '도', な: '나', に: '니', ぬ: '누', ね: '네', の: '노', は: '하', ひ: '히', ふ: '후', へ: '헤', ほ: '호',
  ば: '바', び: '비', ぶ: '부', べ: '베', ぼ: '보', ぱ: '파', ぴ: '피', ぷ: '푸', ぺ: '페', ぽ: '포', ま: '마', み: '미', む: '무', め: '메', も: '모',
  や: '야', ゆ: '유', よ: '요', ら: '라', り: '리', る: '루', れ: '레', ろ: '로', わ: '와', ゐ: '이', ゑ: '에', を: '오', ゔ: '부',
  ぁ: '아', ぃ: '이', ぅ: '우', ぇ: '에', ぉ: '오', ゃ: '야', ゅ: '유', ょ: '요', ゎ: '와',
  きゃ: '캬', きゅ: '큐', きょ: '쿄', ぎゃ: '갸', ぎゅ: '규', ぎょ: '교', しゃ: '샤', しゅ: '슈', しょ: '쇼', じゃ: '자', じゅ: '주', じょ: '조',
  ちゃ: '차', ちゅ: '추', ちょ: '초', ぢゃ: '자', ぢゅ: '주', ぢょ: '조', にゃ: '냐', にゅ: '뉴', にょ: '뇨', ひゃ: '햐', ひゅ: '휴', ひょ: '효',
  びゃ: '뱌', びゅ: '뷰', びょ: '뵤', ぴゃ: '퍄', ぴゅ: '퓨', ぴょ: '표', みゃ: '먀', みゅ: '뮤', みょ: '묘', りゃ: '랴', りゅ: '류', りょ: '료',
  ふぁ: '파', ふぃ: '피', ふぇ: '페', ふぉ: '포', てぃ: '티', でぃ: '디', とぅ: '투', どぅ: '두', うぃ: '위', うぇ: '웨', うぉ: '워',
  ゔぁ: '바', ゔぃ: '비', ゔぇ: '베', ゔぉ: '보', しぇ: '셰', じぇ: '제', ちぇ: '체', つぁ: '차', つぃ: '치', つぇ: '체', つぉ: '초', いぇ: '예', くぁ: '콰',
};
const 가나모음 = {};
for (const [k, v] of Object.entries(가나표)) { const c = v.charCodeAt(0) - 0xac00; 가나모음[k] = 중성[Math.floor((c % 588) / 28)]; }
const 가타가나를히라로 = (s) => String(s).replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
/** 히라가나 · 가타카나 → 한글 음절(가나 밖 글자가 있으면 null). 장음(ー · 오단/우단 뒤 う · 오단 뒤 お)은 적지 않는다. */
function 가나를한글로(가나) {
  const s = 가타가나를히라로(가나);
  const 음 = [];
  let 앞모음 = null;
  for (let i = 0; i < s.length;) {
    const ch = s[i];
    if (ch === 'ー') { i += 1; continue; }
    if (ch === 'ん') { if (!음.length || 음[음.length - 1].종) return null; 음[음.length - 1].종 = 'ㄴ'; i += 1; 앞모음 = null; continue; }
    if (ch === 'っ') { if (음.length && !음[음.length - 1].종) 음[음.length - 1].종 = 'ㅅ'; i += 1; continue; }
    const 둘 = s.slice(i, i + 2);
    const 열쇠 = 가나표[둘] && /[ゃゅょぁぃぅぇぉゎ]/.test(s[i + 1] || '') ? 둘 : 가나표[ch] ? ch : null;
    if (!열쇠) return null;
    // 장음 — 오단 · 우단 음절 뒤 う, 오단 뒤 お는 적지 않는다(ゆうと → 유토 · しょうた → 쇼타 · おおの → 오노)
    if (음.length && !음[음.length - 1].종 && ((열쇠 === 'う' && (앞모음 === 'ㅗ' || 앞모음 === 'ㅜ' || 앞모음 === 'ㅛ' || 앞모음 === 'ㅠ')) || (열쇠 === 'お' && (앞모음 === 'ㅗ' || 앞모음 === 'ㅛ')))) { i += 1; continue; }
    const h = 가나표[열쇠];
    const c = h.charCodeAt(0) - 0xac00;
    음.push({ 초: 초성[Math.floor(c / 588)], 중: 중성[Math.floor((c % 588) / 28)], 종: '' });
    앞모음 = 가나모음[열쇠];
    i += 열쇠.length;
  }
  if (!음.length) return null;
  const out = 음.map((e) => 조합(e.초, e.중, e.종));
  return out.every(Boolean) ? out : null;
}
// 헵번 · 훈령식 로마자 → 히라가나(끊기지 않으면 null)
const 로마자표 = (() => {
  const t = {
    a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お',
    ka: 'か', ki: 'き', ku: 'く', ke: 'け', ko: 'こ', ga: 'が', gi: 'ぎ', gu: 'ぐ', ge: 'げ', go: 'ご',
    sa: 'さ', shi: 'し', si: 'し', su: 'す', se: 'せ', so: 'そ', za: 'ざ', ji: 'じ', zi: 'じ', zu: 'ず', ze: 'ぜ', zo: 'ぞ',
    ta: 'た', chi: 'ち', ti: 'ち', tsu: 'つ', tu: 'つ', te: 'て', to: 'と', da: 'だ', di: 'ぢ', du: 'づ', de: 'で', do: 'ど',
    na: 'な', ni: 'に', nu: 'ぬ', ne: 'ね', no: 'の', ha: 'は', hi: 'ひ', fu: 'ふ', hu: 'ふ', he: 'へ', ho: 'ほ',
    ba: 'ば', bi: 'び', bu: 'ぶ', be: 'べ', bo: 'ぼ', pa: 'ぱ', pi: 'ぴ', pu: 'ぷ', pe: 'ぺ', po: 'ぽ', ma: 'ま', mi: 'み', mu: 'む', me: 'め', mo: 'も',
    ya: 'や', yu: 'ゆ', yo: 'よ', ra: 'ら', ri: 'り', ru: 'る', re: 'れ', ro: 'ろ', wa: 'わ', wo: 'を',
    fa: 'ふぁ', fi: 'ふぃ', fe: 'ふぇ', fo: 'ふぉ', she: 'しぇ', je: 'じぇ', che: 'ちぇ', va: 'ゔぁ', vi: 'ゔぃ', vu: 'ゔ', ve: 'ゔぇ', vo: 'ゔぉ',
    sha: 'しゃ', shu: 'しゅ', sho: 'しょ', sya: 'しゃ', syu: 'しゅ', syo: 'しょ', ja: 'じゃ', ju: 'じゅ', jo: 'じょ', jya: 'じゃ', jyu: 'じゅ', jyo: 'じょ', zya: 'じゃ', zyu: 'じゅ', zyo: 'じょ',
    cha: 'ちゃ', chu: 'ちゅ', cho: 'ちょ', tya: 'ちゃ', tyu: 'ちゅ', tyo: 'ちょ',
  };
  for (const [c, k] of [['k', 'き'], ['g', 'ぎ'], ['n', 'に'], ['h', 'ひ'], ['b', 'び'], ['p', 'ぴ'], ['m', 'み'], ['r', 'り']]) { t[`${c}ya`] = `${k}ゃ`; t[`${c}yu`] = `${k}ゅ`; t[`${c}yo`] = `${k}ょ`; }
  return t;
})();
/** GE1: 헵번 장음 부호를 두 글자로(ō → ou · ū → uu · ā → aa · ē → ee · ī → ii, 곡절 부호도 같게) */
function 마크론풀기(로마자) {
  const 표 = { ā: 'aa', ī: 'ii', ū: 'uu', ē: 'ee', ō: 'ou', â: 'aa', î: 'ii', û: 'uu', ê: 'ee', ô: 'ou' };
  return String(로마자).normalize('NFC').toLowerCase().replace(/[āīūēōâîûêô]/g, (c) => 표[c]);
}
function 로마자를가나로(로마자) {
  let s = String(로마자).toLowerCase().replace(/ā/g, 'a').replace(/ī/g, 'i').replace(/ū/g, 'u').replace(/ē/g, 'e').replace(/ō/g, 'o').replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u').replace(/ê/g, 'e').replace(/ô/g, 'o');
  if (!/^[a-z'-]+$/.test(s)) return null;
  s = s.replace(/-/g, '');
  let out = '';
  for (let i = 0; i < s.length;) {
    if (s[i] === "'") { i += 1; continue; }
    // 촉음(겹자음 · tch)
    if ((s[i] === s[i + 1] && /[kgsztdhbpcfjmr]/.test(s[i]) && s[i] !== 'n') || (s[i] === 't' && s.slice(i + 1, i + 3) === 'ch')) { out += 'っ'; i += 1; continue; }
    // ん: n 뒤가 모음 · y가 아니면(끝 포함), nn, n'
    if (s[i] === 'n' && (i + 1 >= s.length || !/[aiueoy]/.test(s[i + 1]))) { out += 'ん'; i += s[i + 1] === 'n' && !/[aiueoy]/.test(s[i + 2] || '') ? 2 : 1; continue; }
    // 헵번 장음 oh(자음 앞 · 끝)
    if (s[i] === 'h' && /[o]/.test(s[i - 1] || '') && (i + 1 >= s.length || !/[aiueoy]/.test(s[i + 1]))) { i += 1; continue; }
    let 찾음 = false;
    for (const len of [3, 2, 1]) {
      const k = s.slice(i, i + len);
      if (로마자표[k]) { out += 로마자표[k]; i += len; 찾음 = true; break; }
    }
    if (!찾음) return null;
  }
  return out || null;
}

// ─────────────────────────────── uz · pt-BR · en 규칙(소리 단위) ───────────────────────────────
const 모음단 = (v, 종) => ({ t: 'V', v, ...(종 ? { 종 } : {}) });
const 자음단 = (c, o = {}) => ({ t: 'C', c, ...o });
const 비음받침 = (다음) => (/^[gkqx]/.test(다음 || '') ? 'ㅇ' : 'ㄴ');

const 우즈키릴 = { а: 'a', б: 'b', в: 'v', г: 'g', ғ: "g'", д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', қ: 'q', л: 'l', м: 'm', н: 'n', о: 'o', ў: "o'", п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ҳ: 'h', ц: 'ts', ч: 'ch', ш: 'sh', ъ: "'", ь: '', э: 'e', ю: 'yu', я: 'ya' };
function 우즈라틴(낱말) {
  const s = String(낱말).toLowerCase();
  if (!/[а-яёўқғҳ]/.test(s)) return s;
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (ch === 'е' && (i === 0 || /[аеёиоуўэюя]/.test(s[i - 1]))) { out += 'ye'; continue; }
    if (우즈키릴[ch] === undefined) return null;
    out += 우즈키릴[ch];
  }
  return out;
}
function uz단위(낱말) {
  const s0 = 우즈라틴(낱말);
  if (s0 === null || !/^[a-z']+$/.test(s0)) return null;
  // 겹자음은 하나로(ㄹ · ㅁ · ㄴ 겹침은 둔다 — Farrux → 파루흐 · Muhammad → 무함마드)
  const s = s0.replace(/([bcdfghjkpqrstvxz])\1/g, '$1');
  const u = [];
  for (let i = 0; i < s.length;) {
    const 둘 = s.slice(i, i + 2);
    const 다음 = s.slice(i + 2);
    if (둘 === "o'") { u.push(모음단('ㅜ')); i += 2; continue; }
    if (둘 === "g'") { u.push(자음단('ㄱ')); i += 2; continue; }
    if (둘 === 'sh') { u.push(자음단('ㅅ', { y: true, 홀: 'ㅣ' })); i += 2; continue; }
    if (둘 === 'ch') { u.push(자음단('ㅊ', { 홀: 'ㅣ' })); i += 2; continue; }
    if (둘 === 'ts') { u.push(자음단('ㅊ')); i += 2; continue; }
    if (둘 === 'ng' && !/^[aeiou]/.test(다음)) { u.push(자음단('ㄴ', { 받침: 'ㅇ' })); i += 2; continue; }
    const ch = s[i];
    const 뒤 = s.slice(i + 1);
    if (ch === "'") { i += 1; continue; }
    if ('aeiou'.includes(ch)) {
      const v = { a: 'ㅏ', e: 'ㅔ', i: 'ㅣ', o: 'ㅗ', u: 'ㅜ' }[ch];
      const 앞 = u[u.length - 1];
      if (앞 && 앞.glide === 'y') { u.pop(); u.push(모음단(Y글라이드[v] || v)); } else u.push(모음단(v));
      i += 1; continue;
    }
    if (ch === 'y') {
      if (/^[aeiou]/.test(뒤)) u.push({ t: 'G', glide: 'y' });
      else u.push(모음단('ㅣ'));
      i += 1; continue;
    }
    const 표 = { b: 'ㅂ', d: 'ㄷ', f: 'ㅍ', g: 'ㄱ', h: 'ㅎ', j: 'ㅈ', k: 'ㅋ', l: 'ㄹ', m: 'ㅁ', n: 'ㄴ', p: 'ㅍ', q: 'ㅋ', r: 'ㄹ', s: 'ㅅ', t: 'ㅌ', v: 'ㅂ', x: 'ㅎ', z: 'ㅈ', w: 'ㅂ', c: 'ㅋ' };
    if (!표[ch]) return null;
    const o = {};
    if (ch === 'l') o.l = true;
    if (ch === 'm') o.받침 = 'ㅁ';
    if (ch === 'n') o.받침 = 비음받침(뒤);
    if (ch === 'k') o.받침 = 'ㄱ';
    if (ch === 'j') o.홀 = 'ㅣ';
    u.push(자음단(표[ch], o));
    i += 1;
  }
  return u.filter((x) => x.t !== 'G');
}

function pt단위(낱말) {
  let s = String(낱말).toLowerCase().normalize('NFC');
  if (!/^[a-záàâãéêíóôõúüç]+$/.test(s)) return null;
  const V = (c) => /[aáàâãeéêiíoóôõuúü]/.test(c || '');
  const 앞뒤 = (c) => /[eéêiíy]/.test(c || '');
  const u = [];
  const 모음 = { a: 'ㅏ', á: 'ㅏ', à: 'ㅏ', â: 'ㅏ', ã: 'ㅏ', e: 'ㅔ', é: 'ㅔ', ê: 'ㅔ', i: 'ㅣ', í: 'ㅣ', y: 'ㅣ', o: 'ㅗ', ó: 'ㅗ', ô: 'ㅗ', õ: 'ㅗ', u: 'ㅜ', ú: 'ㅜ', ü: 'ㅜ' };
  for (let i = 0; i < s.length;) {
    const ch = s[i];
    const 다음 = s[i + 1];
    const 뒤 = s.slice(i + 1);
    const 끝e = (j) => s.slice(j) === 'e' || s.slice(j) === 'es';
    if (V(ch) || ch === 'y') {
      // 비모음 ão · ã · õe · ãe
      if (ch === 'ã') { u.push(모음단('ㅏ', 'ㅇ')); i += 다음 === 'o' ? 2 : 1; continue; }
      if (ch === 'õ') { u.push(모음단('ㅗ', 'ㅇ')); i += 1; continue; }
      // 끝 무강세 e → 이 · 끝 o → 우(es · os 포함)
      if (ch === 'e' && i > 0 && 끝e(i)) { u.push(모음단('ㅣ')); i += 1; continue; }
      if (ch === 'o' && i > 0 && (뒤 === '' || 뒤 === 's')) { u.push(모음단('ㅜ')); i += 1; continue; }
      u.push(모음단(모음[ch]));
      i += 1; continue;
    }
    const 둘 = s.slice(i, i + 2);
    if (둘 === 'lh') { u.push(자음단('ㄹ', { l: true, y: true })); i += 2; continue; }
    if (둘 === 'nh') { u.push(자음단('ㄴ', { y: true })); i += 2; continue; }
    if (둘 === 'ch') { u.push(자음단('ㅅ', { y: true, 홀: 'ㅣ' })); i += 2; continue; }
    if (둘 === 'rr') { u.push(자음단('ㅎ')); i += 2; continue; }
    if (둘 === 'ss') { u.push(자음단('ㅅ')); i += 2; continue; }
    if (둘 === 'ph') { u.push(자음단('ㅍ')); i += 2; continue; }
    if (둘 === 'th') { const 뒤모음 = s[i + 2]; u.push(자음단(앞뒤(뒤모음) && 뒤모음 !== 'e' ? 'ㅊ' : 'ㅌ')); i += 2; continue; }
    if (둘 === 'qu') { if (앞뒤(s[i + 2])) { u.push(자음단('ㅋ')); i += 2; } else { u.push(자음단('ㅋ')); u.push({ t: 'G', glide: 'w' }); i += 2; } continue; }
    if (둘 === 'gu' && 앞뒤(s[i + 2])) { u.push(자음단('ㄱ')); i += 2; continue; }
    if (ch === 'h') { i += 1; continue; }
    if (ch === 'r') { u.push(자음단(i === 0 || /[nls]/.test(s[i - 1] || '') ? 'ㅎ' : 'ㄹ')); i += 1; continue; }
    if (ch === 's') { u.push(자음단(i > 0 && V(s[i - 1]) && V(다음) ? 'ㅈ' : 'ㅅ')); i += 1; continue; }
    if (ch === 'z') { u.push(자음단(다음 === undefined ? 'ㅅ' : 'ㅈ')); i += 1; continue; }
    if (ch === 'ç') { u.push(자음단('ㅅ')); i += 1; continue; }
    if (ch === 'c') { u.push(자음단(앞뒤(다음) ? 'ㅅ' : 'ㅋ', 앞뒤(다음) ? {} : { 받침: undefined })); i += 1; continue; }
    if (ch === 'g') { u.push(자음단(앞뒤(다음) ? 'ㅈ' : 'ㄱ', 앞뒤(다음) ? { 홀: 'ㅣ' } : {})); i += 1; continue; }
    if (ch === 'j') { u.push(자음단('ㅈ', { 홀: 'ㅣ' })); i += 1; continue; }
    if (ch === 'x') { u.push(자음단('ㅅ', { y: true, 홀: 'ㅣ' })); i += 1; continue; }
    if (ch === 't') { const 치 = 다음 === 'i' || 다음 === 'í' || (다음 === 'e' && 끝e(i + 1)); u.push(자음단(치 ? 'ㅊ' : 'ㅌ')); i += 1; continue; }
    if (ch === 'd') { const 지 = 다음 === 'i' || 다음 === 'í' || (다음 === 'e' && 끝e(i + 1)); u.push(자음단(지 ? 'ㅈ' : 'ㄷ')); i += 1; continue; }
    if (ch === 'w') { u.push({ t: 'G', glide: 'w' }); i += 1; continue; }
    if (ch === 'k') { u.push(자음단('ㅋ')); i += 1; continue; }
    if (ch === 'l') { u.push(자음단('ㄹ', { l: true })); i += 1; continue; }
    if (ch === 'm') { u.push(자음단('ㅁ', { 받침: 다음 === undefined ? 'ㅇ' : 'ㅁ' })); i += 1; continue; }
    if (ch === 'n') { if (다음 === 'n') { i += 1; continue; } u.push(자음단('ㄴ', { 받침: 비음받침(뒤) })); i += 1; continue; }
    const 표 = { b: 'ㅂ', f: 'ㅍ', p: 'ㅍ', v: 'ㅂ' };
    if (!표[ch]) return null;
    u.push(자음단(표[ch]));
    i += 1;
  }
  return 글라이드적용(u);
}

function en단위(낱말) {
  const 원 = String(낱말).toLowerCase();
  if (!/^[a-z]+$/.test(원)) return null;
  let s = 원;
  const V = (c) => /[aeiouy]/.test(c || '');
  const u = [];
  // 끝 묵음 e(자음 + e(s), 4자 이상): 앞 모음을 긴 소리로(Kate · Mike · Grace · James) — le · ee · ie · ye는 아니다
  let 긴모음자리 = -1;
  const 묵e = /[^aeiouy]es?$/.test(s) && s.length >= 4 && !/(?:[^aeiouy]le|ee|ie|ye)s?$/.test(s) && !(s.endsWith('es') && /(?:ch|sh|ss|x|z)es$/.test(s));
  if (묵e) {
    const m = /([aeiouy])[^aeiouy]{1,2}es?$/.exec(s);
    if (m) 긴모음자리 = m.index;
    s = s.endsWith('es') ? `${s.slice(0, -2)}s` : s.slice(0, -1);
  }
  if (/lle$/.test(s)) s = s.slice(0, -1);   // Michelle · Danielle — 끝 lle의 e는 읽지 않는다
  const 뒤글자 = (i) => 원[i + 1];   // c · g의 부드러운 소리는 묵음 e를 지우기 전 글자로 본다(Grace · Page)
  const 긴 = { a: ['ㅔ', 'ㅣ'], e: ['ㅣ'], i: ['ㅏ', 'ㅣ'], o: ['ㅗ'], u: ['ㅠ'] };
  const 짧 = { a: 'ㅐ', e: 'ㅔ', i: 'ㅣ', o: 'ㅗ', u: 'ㅓ', y: 'ㅣ' };
  let 모음수 = 0;
  let 긴뒤 = false;
  const 모음들 = (arr) => { arr.forEach((v) => u.push(모음단(v))); 모음수 += 1; };
  for (let i = 0; i < s.length;) {
    const ch = s[i];
    const 다음 = s[i + 1];
    const 셋 = s.slice(i, i + 3);
    const 둘 = s.slice(i, i + 2);
    const 끝 = i + 1 >= s.length;
    const 닫힌끝 = !V(다음) && 다음 !== undefined && !V(s[i + 2]) && (i + 2 >= s.length || !V(s[i + 3]));
    if (V(ch) && !(ch === 'y' && (i === 0 || !V(s[i - 1])) && V(다음))) {
      if (셋 === 'igh') { 모음들(['ㅏ', 'ㅣ']); i += 3; continue; }
      if (둘 === 'ah' && i + 2 >= s.length) { 모음들(['ㅏ']); i += 2; continue; }
      // r 앞 모음(미국식 — r은 소리 내지 않는다: Harper 하퍼 · Carter 카터 · Taylor 테일러)
      if (/[aeiou]/.test(ch) && 다음 === 'r' && !V(s[i + 2]) && s[i + 2] !== 'r') { 모음들([ch === 'a' && 모음수 === 0 ? 'ㅏ' : ch === 'o' && 모음수 === 0 ? 'ㅗ' : 'ㅓ']); i += 2; continue; }
      if (둘 === 'ee' || 둘 === 'ea') { 모음들(['ㅣ']); i += 2; continue; }
      if (둘 === 'ai' || 둘 === 'ay') { 모음들(['ㅔ', 'ㅣ']); i += 2; continue; }
      if (둘 === 'ey' && i + 2 >= s.length) { 모음들(['ㅣ']); i += 2; continue; }
      if (둘 === 'ie' && i + 2 >= s.length) { 모음들(['ㅣ']); i += 2; continue; }
      if (둘 === 'oo') { 모음들(['ㅜ']); i += 2; continue; }
      if (둘 === 'ou') { 모음들(['ㅏ', 'ㅜ']); i += 2; continue; }
      if (둘 === 'ow' && i + 2 >= s.length) { 모음들(['ㅗ']); i += 2; continue; }
      if ((둘 === 'oa' && s.slice(i + 2) !== 'h') || 둘 === 'au' || 둘 === 'aw') { 모음들(['ㅗ']); i += 2; continue; }
      if (둘 === 'oi' || 둘 === 'oy') { 모음들(['ㅗ', 'ㅣ']); i += 2; continue; }
      if (둘 === 'ew') { 모음들(['ㅠ']); i += 2; continue; }
      if (i === 긴모음자리) { 모음들(긴[ch === 'y' ? 'i' : ch] || ['ㅣ']); 긴뒤 = true; i += 1; continue; }
      // 첫 음절 i · y + 모음(Brian · Bryan) · y + 자음 하나 + 모음(Tyler · Kyle)은 「아이」
      if (모음수 === 0 && i > 0 && ((ch === 'i' && /[ao]/.test(다음 || '') && i >= 2 && !V(s[i - 1]) && !V(s[i - 2])) || (ch === 'y' && !V(다음) && V(s[i + 2]) && 다음 !== undefined))) { 모음들(['ㅏ', 'ㅣ']); i += 1; continue; }
      if (ch === 'y') { 모음들(['ㅣ']); i += 1; continue; }
      if (ch === 'a') {
        // 첫 음절 열린 a(자음 하나 + 모음 — Ava · Mason · Jacob)는 에이, 끝 a · 모음 곁 a는 아, 뒤 음절의 닫힌 a는 어(Logan · Lucas), 그 밖 닫힌 a는 애(Jack · Alex)
        let v;
        if (끝 || V(다음) || (i > 0 && V(s[i - 1]))) v = 'ㅏ';
        else if (모음수 === 0 && !V(다음) && V(s[i + 2]) && !/[rlwhy]/.test(다음) && s[i + 2] !== 'h') v = null;
        else if (모음수 > 0) v = 'ㅓ';
        else v = 'ㅐ';
        if (v === null) 모음들(['ㅔ', 'ㅣ']); else 모음들([v]);
        i += 1; continue;
      }
      if (ch === 'o' && 모음수 > 0 && 다음 === 'n' && i + 2 >= s.length) { 모음들(['ㅡ']); i += 1; continue; }
      if (ch === 'u') { 모음들([V(다음) && i > 0 ? 'ㅠ' : V(s[i + 2]) || 끝 ? 'ㅜ' : 'ㅓ']); i += 1; continue; }
      모음들([짧[ch]]);
      void 닫힌끝;
      i += 1; continue;
    }
    if (ch === 'y') {
      // 첫 자음 뒤 y + 모음은 「아이」(Ryan · Kyan), 그 밖 y + 모음은 반모음
      if (i > 0 && !V(s[i - 1]) && V(다음)) { 모음들(['ㅏ', 'ㅣ']); i += 1; continue; }
      u.push({ t: 'G', glide: 'y' }); i += 1; continue;
    }
    // 겹자음은 하나로(ㄹ · ㅁ · ㄴ 겹침은 앞 음절 받침으로 둔다 — Ella 엘라 · Emma 엠마 · Hannah 한나)
    if (다음 === ch && !'lmn'.includes(ch)) { i += 1; continue; }
    if (셋 === 'tch') { u.push(자음단('ㅊ', { 홀: 'ㅣ' })); i += 3; continue; }
    if (둘 === 'sh') { u.push(자음단('ㅅ', { y: true, 홀: 'ㅣ' })); i += 2; continue; }
    if (둘 === 'ch') { u.push(자음단(/[rl]/.test(s[i + 2] || '') ? 'ㅋ' : 'ㅊ', /[rl]/.test(s[i + 2] || '') ? {} : { 홀: 'ㅣ' })); i += 2; continue; }
    if (둘 === 'th') { u.push(자음단('ㅅ')); i += 2; continue; }
    if (둘 === 'ph') { u.push(자음단('ㅍ')); i += 2; continue; }
    if (둘 === 'ck') { u.push(자음단('ㅋ', { 받침: 'ㄱ' })); i += 2; continue; }
    if (둘 === 'gh') { if (i === 0) u.push(자음단('ㄱ')); i += 2; continue; }
    if (둘 === 'kn' && i === 0) { i += 1; continue; }
    if (둘 === 'wr' && i === 0) { i += 1; continue; }
    if (둘 === 'qu') { u.push(자음단('ㅋ')); u.push({ t: 'G', glide: 'w' }); i += 2; continue; }
    if (ch === 'x') { u.push(자음단('ㅋ', { 받침: 'ㄱ' })); u.push(자음단('ㅅ')); i += 1; continue; }
    if (ch === 'w') { if (V(다음)) u.push({ t: 'G', glide: 'w' }); else u.push(모음단('ㅜ')); i += 1; continue; }
    if (ch === 'h') { if (V(다음)) u.push(자음단('ㅎ')); i += 1; continue; }
    if (ch === 'c') { u.push(자음단(/[eiy]/.test(뒤글자(i) || '') ? 'ㅅ' : 'ㅋ')); i += 1; continue; }
    if (ch === 'g') { u.push(자음단(/[eiy]/.test(뒤글자(i) || '') && i > 0 ? 'ㅈ' : 'ㄱ')); i += 1; continue; }
    if (ch === 'n' && 다음 === 'g') { u.push(자음단('ㄴ', { 받침: 'ㅇ' })); i += 2; continue; }
    if (ch === 'l') { u.push(자음단('ㄹ', { l: true })); i += 1; continue; }
    if (ch === 'm') { u.push(자음단('ㅁ', { 받침: 'ㅁ' })); i += 1; continue; }
    if (ch === 'n') { u.push(자음단('ㄴ', { 받침: 'ㄴ' })); i += 1; continue; }
    if (ch === 'j') { u.push(자음단('ㅈ', { 홀: 'ㅣ' })); i += 1; continue; }
    if (ch === 'k') { u.push(자음단('ㅋ', 끝 && !긴뒤 && V(s[i - 1]) && !V(s[i - 2]) ? { 받침: 'ㄱ' } : {})); i += 1; continue; }
    const 표 = { b: 'ㅂ', d: 'ㄷ', f: 'ㅍ', p: 'ㅍ', q: 'ㅋ', r: 'ㄹ', s: 'ㅅ', t: 'ㅌ', v: 'ㅂ', z: 'ㅈ' };
    if (!표[ch]) return null;
    u.push(자음단(표[ch]));
    i += 1;
  }
  return 글라이드적용(u);
}

/** { t: 'G' } 글라이드 단위를 다음 모음에 붙인다(y → ㅑ · w → ㅘ) */
function 글라이드적용(u) {
  const out = [];
  for (let i = 0; i < u.length; i += 1) {
    const x = u[i];
    if (x.t !== 'G') { out.push(x); continue; }
    const n = u[i + 1];
    if (n && n.t === 'V') { const 표 = x.glide === 'y' ? Y글라이드 : W글라이드; u[i + 1] = { ...n, v: 표[n.v] || n.v }; continue; }
    if (x.glide === 'w') out.push(모음단('ㅜ')); else out.push(모음단('ㅣ'));
  }
  return out;
}

function 단위규칙(이름, 언어) {
  const 조각 = 이름.split('-').filter(Boolean);
  const out = [];
  for (const p of 조각) {
    const u = 언어 === 'uz' ? uz단위(p) : 언어 === 'pt-BR' ? pt단위(p) : en단위(p);
    if (!u || !u.length || !u.some((x) => x.t === 'V')) return null;
    const r = 음절짓기(u);
    if (!r) return null;
    out.push(...r);
  }
  return out.length ? out : null;
}

// ─────────────────────────────── 판정 ───────────────────────────────
const 최대길이 = 24;
const 영어비이름 = 몽골.영어비이름 instanceof Set ? 몽골.영어비이름 : new Set();
const 라틴중복축약 = (s) => String(s).toLowerCase().replace(/([a-z])\1+/g, '$1');
// 우즈베크어 이름에 쓰이지 않는 영어 어두 자음군 · 어미(Brilliant · Fighting 차단 — 몽골이름한글 GC9와 같은 셈)
const 영어꼴 = (w) => /^(?:br|cr|dr|fr|gr|pr|tr|bl|cl|fl|gl|pl|sl|sc|sk|sm|sn|sp|st|sw|tw|wr|kn|qu|ph|th|wh)/i.test(w) || /(?:tion|sion|ment|ness|less|able|ible|ious|ght|dge|tch)$/i.test(w) || (w.length >= 6 && /ing$/i.test(w));

/** ja — 붙은 글에서 채움말 · 감상말을 지우고 남은 낱말들 */
function ja낱말(정규) {
  const 낮춤 = 정규.toLowerCase();
  let s = 낮춤;
  const 채움 = [...표.ja.채움].sort((a, b) => b.length - a.length);
  const 감상 = [...표.ja.감상].sort((a, b) => b.length - a.length);
  let 감상있음 = false;
  // GE9: 가타카나 감상말(アリガトウ · カワイイ · スゴイ)도 히라가나로 맞춰 본다 — 가나 1:1 대응이라 같은 자리를 원문에서 지운다
  let 히라 = 가타가나를히라로(s);
  for (const w of 감상) {
    const wh = 가타가나를히라로(w);
    let at = 히라.indexOf(wh);
    while (at >= 0) {
      감상있음 = true;
      const 빈 = ' '.repeat(wh.length);
      s = s.slice(0, at) + 빈 + s.slice(at + wh.length);
      히라 = 히라.slice(0, at) + 빈 + 히라.slice(at + wh.length);
      at = 히라.indexOf(wh);
    }
  }
  let 채움있음 = false;
  for (const w of 채움) if (s.includes(w)) { 채움있음 = true; s = s.split(w).join(' '); }
  const 라틴채움 = new Set(표.ja.라틴채움);
  const 낱말 = s.split(/[\s・]+/).filter(Boolean).map((w) => w.replace(/って$/, '')).filter((w) => w && !라틴채움.has(w));
  return { 낱말, 감상있음, 채움있음 };
}

// F1 · GF9(2026-12-10): 일반 게시물(이름게시물 false)은 자기소개 꼴이 있어야 신호다 — korean · hangul · write · tiếng hàn · coreano · 書いて 같은 채널 주제어만으로는 켜지 않는다
// r3 A2 · GA5 · GA8: 일반 게시물 신호는 본인 자기소개 · 요청 구만(낱말 name · tên 하나로는 켜지 않는다) — 영어 my name is · call me는 모든 언어에서 받는다
// r5 A1: please write · viết tên은 요청이지 자기소개가 아니다(일반 낱말 번역 요청이 소개로 켜지지 않게)
const 영어소개구 = /\bmy\s+names?\b|\bmy\s+name's\b|\bcall\s+me\b/i;
const vi요청구 = /(?:^|\s)(?:viết\s+tên|viet\s+ten)(?=\s|$)/iu;
const 자기소개꼴 = {
  en: () => false, // I'm X는 아래 GE11(대문자 · 사전 이름)이 따로 본다
  vi: (s) => vi자기소개.test(s.toLowerCase()) || /(?:^|\s)(?:(?:tên|ten)\s+(?:(?:của|cua)\s+)?(?:tôi|toi|mình|em|mik|mk))(?=\s|$)/iu.test(s),
  ja: (s) => /私の名前|わたしの名前|名前は|なまえは|ナマエは|と言います|といいます|と申します|ともうします/.test(s),
  uz: (s) => /(?:^|\s)(?:ismim|ismimni|исмим|исмимни)(?=\s|$)/iu.test(s),
  'pt-BR': (s) => /\bmeu\s+nome\b|\bme\s+chamo\b/i.test(s),
};
// F3: 실명겸감상 낱말 바로 앞이 명시 자기소개인가(My name is Grace · Call me Joy · I'm Hope(대문자) · Meu nome é Bela · Me chamo Bela · Tên em là Thương · Ismim Omad)
function 바로앞소개(낱말, i, 언어) {
  const 앞 = 낱말.slice(0, Math.max(i, 0)).map((w) => w.toLowerCase().replace(/'/g, ''));
  const 끝 = (...xs) => xs.length <= 앞.length && xs.every((x, k) => 앞[앞.length - xs.length + k] === x);
  if (i < 0) return false;
  if (끝('name', 'is') || 끝('my', 'names') || 끝('call', 'me')) return true; // 영어 자기소개는 모든 언어 계정에서
  if (언어 === 'en') return ((끝('im') || 끝('i', 'am')) && /^\p{Lu}/u.test(낱말[i]));
  if (언어 === 'pt-BR') return 끝('nome', 'é') || 끝('nome', 'e') || 끝('me', 'chamo');
  if (언어 === 'vi') return 끝('là') || 끝('la');
  if (언어 === 'uz') return 끝('ismim') || 끝('ismimni');
  return false;
}
const 소개구있음 = (정규, 언어) => 영어소개구.test(정규) || Boolean(자기소개꼴[언어]?.(정규));
function 신호있음(정규, 언어, 이름게시물 = true) {
  const 낮춤 = 정규.toLowerCase();
  if (!이름게시물) return 소개구있음(정규, 언어);
  if (언어 === 'ja') return 표.ja.신호.some((w) => (/^[a-z]+$/.test(w) ? 낮춤.split(/[^a-z]+/).includes(w) : 낮춤.includes(w)));
  const 낱말 = 낮춤.split(' ');
  const 집 = 집합[언어];
  if (낱말.some((w) => 집.신호.has(w))) return true;
  return 집.신호둘.some(([a, b]) => 낱말.some((w, i) => w === a && 낱말[i + 1] === b));
}

function 비이름인가(이름, 언어) {
  const l = 이름.toLowerCase();
  const 집 = 집합[언어];
  const 조각 = [l, l.replace(/-/g, ''), ...l.split('-'), l.replace(/'/g, ''), ...(언어 === 'ja' ? [가타가나를히라로(l)] : [])].filter(Boolean);
  if (조각.some((w) => 집.감상.has(w) || 집.채움.has(w))) return true;
  if (언어 !== 'ja' && 언어 !== 'vi' && /^[a-z'-]+$/i.test(l)) {
    // 라틴 이름은 영어 일반 낱말(인사 · 감상 · SNS 말)도 거절한다 — vi는 음절 꼴(Hay · Mai)이 겹쳐 자기 감상 표만 본다
    if (조각.some((w) => 영어비이름.has(w) || 영어비이름.has(라틴중복축약(w)))) return true;
  }
  return false;
}

function 글자꼴(이름, 언어) {
  if (언어 === 'ja') return /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(이름) || /^\p{Script=Han}+$/u.test(이름) || /^[a-zA-Zāīūēō'-]+$/.test(이름);
  if (언어 === 'uz') return /^(?:[a-zA-Z']+(?:-[a-zA-Z']+)*|[а-яА-ЯёЁўЎқҚғҒҳҲ]+(?:-[а-яА-ЯёЁўЎқҚғҒҳҲ]+)*)$/u.test(이름);
  return /^[\p{Script=Latin}\p{M}]+(?:['-][\p{Script=Latin}\p{M}]+)*$/u.test(이름);
}

// GD2: 일본 주요 성씨(가나 · 한자) — 붙여 쓴 성+이름(やまだたろう · 山田太郎 · yamadataro)을 막는다. 로마자는 가나로 옮겨 가나 표로 견준다.
const ja성씨 = [
  ['さとう', '佐藤'], ['すずき', '鈴木'], ['たかはし', '高橋'], ['たなか', '田中'], ['いとう', '伊藤'], ['わたなべ', '渡辺', '渡邊', '渡部'], ['やまもと', '山本'], ['なかむら', '中村'],
  ['こばやし', '小林'], ['かとう', '加藤'], ['よしだ', '吉田'], ['やまだ', '山田'], ['ささき', '佐々木'], ['やまぐち', '山口'], ['まつもと', '松本'], ['いのうえ', '井上'], ['きむら', '木村'],
  ['はやし', '林'], ['さいとう', '斎藤', '斉藤', '齋藤'], ['しみず', '清水'], ['やまざき', '山崎'], ['もり', '森'], ['いけだ', '池田'], ['はしもと', '橋本'], ['あべ', '阿部'], ['いしかわ', '石川'],
  ['やました', '山下'], ['なかじま', '中島'], ['いしい', '石井'], ['おがわ', '小川'], ['まえだ', '前田'], ['おかだ', '岡田'], ['はせがわ', '長谷川'], ['ふじた', '藤田'], ['ごとう', '後藤'],
  ['こんどう', '近藤'], ['むらかみ', '村上'], ['えんどう', '遠藤'], ['あおき', '青木'], ['さかもと', '坂本'], ['ふくだ', '福田'], ['おおた', '太田'], ['にしむら', '西村'], ['ふじい', '藤井'],
  ['おかもと', '岡本'], ['まつだ', '松田'], ['なかがわ', '中川'], ['なかの', '中野'], ['はらだ', '原田'], ['おの', '小野'], ['たむら', '田村'], ['たけうち', '竹内'], ['かねこ', '金子'],
  ['わだ', '和田'], ['なかやま', '中山'], ['いしだ', '石田'], ['うえだ', '上田'], ['もりた', '森田'], ['こじま', '小島'], ['しばた', '柴田'], ['はら', '原'], ['みやざき', '宮崎'], ['さかい', '酒井'],
  ['くどう', '工藤'], ['よこやま', '横山'], ['みやもと', '宮本'], ['うちだ', '内田'], ['たかぎ', '高木'], ['あんどう', '安藤'], ['たにぐち', '谷口'], ['おおの', '大野'], ['まるやま', '丸山'],
  ['いまい', '今井'], ['たかだ', '高田'], ['こうの', '河野'], ['ふじもと', '藤本'], ['むらた', '村田'], ['たけだ', '武田'], ['うえの', '上野'], ['すぎやま', '杉山'], ['ますだ', '増田'],
  ['こやま', '小山'], ['おおつか', '大塚'], ['ひらの', '平野'], ['すがわら', '菅原'], ['くぼ', '久保'], ['まつい', '松井'], ['ちば', '千葉'], ['いわさき', '岩崎'], ['さくらい', '櫻井', '桜井'],
  ['きのした', '木下'], ['のぐち', '野口'], ['まつお', '松尾'], ['きくち', '菊地', '菊池'], ['のむら', '野村'], ['あらい', '新井'], ['すぎもと', '杉本'], ['おおにし', '大西'],
];
// GF5(2026-12-10): 장음을 적지 않은 로마자 성씨(Sato · Ito · Kato · Kondo · Ota …)도 가나 성씨로 본다
const ja성씨무장음 = ['さと', 'いと', 'かと', 'ごと', 'さいと', 'こんど', 'えんど', 'おた', 'くど', 'この', 'あんど', 'おつか', 'おにし'];
const ja성씨가나 = [...new Set(ja성씨.map((x) => x[0]))].sort((a, b) => b.length - a.length);
// r3 GA6 · r5 GA14: 무장음 꼴은 하이픈 로마자(Sato-Haruka)에만, Satoyuki는 이름이다 — 순수 가나(さとゆき)는 장음 있는 성씨 표만 본다
const ja성씨로마 = [...new Set([...ja성씨가나, ...ja성씨무장음])].sort((a, b) => b.length - a.length);
const ja성씨한자 = [...new Set(ja성씨.flatMap((x) => x.slice(1)))].sort((a, b) => b.length - a.length);
/** 사전에 없는 ja 이름이 성+이름으로 붙어 있는가(성 뒤에 2글자 · 2모라 이상), 또는 순수 가나 6글자 이상인가 */
function ja성명붙음(이름) {
  if (/^\p{Script=Han}+$/u.test(이름)) return ja성씨한자.some((k) => 이름.startsWith(k) && [...이름].length - [...k].length >= 2);
  const 가나만 = /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(이름);
  // GE1: 마크론 · 하이픈 로마자(Yamada-Tōru)도 장음 · 하이픈을 풀어 가나로 옮긴 뒤 성씨를 본다
  const 로마 = 마크론풀기(이름);
  const 가나 = 가나만 ? 가타가나를히라로(이름) : /^[a-z'-]+$/.test(로마) ? 로마자를가나로(로마.replace(/-/g, '')) : null;
  if (!가나) return false;
  // GF5: 하이픈 조각(Yui-Yamada · Sato-Haruka)은 어느 쪽이든 성씨면 성+이름이다
  // r6 GA13: 무장음 성씨는 하이픈 조각이 통째로 같을 때만 — 전체 앞머리는 장음 있는 성씨만 본다(Sa-toyuki는 이름)
  const 조각 = !가나만 && 로마.includes('-') ? 로마.split('-').map((x) => 로마자를가나로(x)) : [];
  if (조각.some((x) => x && ja성씨로마.includes(x))) return true;
  if (가나만 && [...가나].length >= 6) return true;
  return ja성씨가나.some((k) => 가나.startsWith(k) && [...가나].length - [...k].length >= 2);
}
// GD5: 감상 댓글 속 「ハングル」 · 「韓国語」는 이름 요청이 아니다 — 감상말이 있으면 이 명시 지시어가 있어야 이름으로 본다
// E1: 감상말(ありがとう · だいすき …)이 있으면 「書いて」만으로는 이름 지시로 보지 않는다(書いてくれてありがとう는 감사) — 명시 이름 꼴만 받는다
const ja이름지시 = ['名前は', 'なまえは', 'ナマエは', '名前を', 'なまえを', 'をハングル', 'を韓国語', 'と言います', 'といいます', 'って言います', 'っていいます', 'と申します', 'ともうします', 'って呼んで'];
const ja이름지시있음 = (정규) => { const l = 정규.toLowerCase(); return ja이름지시.some((w) => l.includes(w)) || /\b(?:name|write)\b/.test(l); };
// E1: 채움말을 지우고 남은 보조동사 · 조사 조각(이름이 아니다)
const ja조각 = new Set(['くれて', 'くれ', 'ください', 'くださ', 'て', 'で', 'です', 'でした', 'の', 'を', 'は', 'が', 'に', 'も', 'と', 'ね', 'よ', 'な', 'か', 'ほしい', '欲しい', 'もらって', 'もらえ', 'いただけ', 'くれる', 'くれない', 'ませんか', 'ます', 'した', 'して', 'いて', 'って']);

// GE7: 베트남어 칭찬 · 감상말과 1인칭 자기소개
const vi칭찬낱말 = new Set(['đẹp', 'dep', 'quá', 'hay', 'xinh', 'tuyệt', 'tuyet', 'giỏi', 'gioi', 'đỉnh', 'xịn', 'ghê', 'lắm', 'cute']);
const vi칭찬있음 = (정규) => { const l = 정규.toLowerCase(); return l.split(' ').some((w) => vi칭찬낱말.has(w)) || /(?:^|\s)(?:dễ\s+thương|de\s+thuong)(?=\s|$)/u.test(l); };
const vi자기소개 = /(?:^|\s)(?:tên|ten)\s+(?:(?:của|cua)\s+)?(?:tôi|toi|mình|minh|em|mik|mk)\s+(?:là|la)(?=\s|$)/u;
// GE11: 영어 자기소개 — 문장 첫머리 · 문장부호 뒤 · 인사말 뒤의 I'm / Im / I am
const 영어자기소개 = /(?:^|[,.!?;:]|\b(?:hi|hello|hey)\b)\s*(?:i'?m|i\s+am)\s+\p{L}/iu;
// r3 A11: 자기소개 구(이 뒤 첫 마디가 이름 자리) · A1 감상 수식어 · happy · lucky(형용사로 흔해 my name is 뒤에서만 이름)
const 소개구 = /(?<![\p{L}\p{M}\p{N}])(?:(?:tên|ten)\s+(?:(?:của|cua)\s+)?(?:tôi|toi|mình|minh|em|mik|mk)\s+(?:là|la)|(?:(?:mening|менинг)\s+)?(?:ismim(?:ni)?|исмим(?:ни)?)|my\s+name(?:\s+is|'?s)|call\s+me|i'?m|i\s+am|meu\s+nome\s+(?:é|e)|me\s+chamo)(?=[\s\p{P}]|$)/iu;
// r5 A2: 이름 뒤 언어 · 부탁 · 감사 꼬리 — 여기서 보호를 끊는다(성조 없는 viet은 이름 Việt과 겹쳐 넣지 않는다)
// r6 GA6: Viết도 이름이라 혼자서는 꼬리가 아니다(Minh Viết는 두 어절) — 「viết giúp · viết tên · viết bằng tiếng …」 · 「cho em」처럼 부탁 구일 때만 끊는다
const 소개꼬리 = /(?<=^|\s)(?:in\s+(?:korean|hangul)|em\s+(?:coreano|hangul)|(?:(?:bằng|bang)\s+)?(?:tiếng|tieng|chữ)\s+(?:hàn|han|việt|viet)|(?:bằng|bang)\s+(?:hangul|korean)|(?:(?:many|so\s+much|a\s+lot\s+of)\s+)?thanks?(?:\s+(?:so\s+much|a\s+lot))?|thank\s+you(?:\s+(?:so\s+much|very\s+much))?|please|pls|plz|write|(?:can|could)\s+you|nhé|nhe|nha|ạ|viết\s+(?:giúp|giup|hộ|ho|tên|ten|cho\s+(?:em|mình|minh|tôi|toi|mik|mk)|(?:bằng|bang|sang|ra)\s+(?:tiếng|tieng|chữ|hangul|korean))|giúp|giup|cho\s+(?:em|mình|minh|tôi|toi|mik|mk)|với|(?:(?:muito|mt)\s+)?obrigad[oa]|por\s+favor|pfv|escrev[ea]|ra[hx]mat|раҳмат|iltimos|илтимос|yozib|yozing|ёзиб|ёзинг|koreyscha|корейсча|deb|입니다|예요|이에요)(?=\s|$)/iu;
const 감상수식어 = new Set(['so', 'very', 'really', 'too', 'que', 'tão', 'tao', 'muito', 'quá', 'rất', 'juda', 'judayam']);
const 소개만실명 = new Set(['happy', 'lucky']);
// r6 A1 · GA2: 감상 · 채움말과 겹치는 실명 — 명시 자기소개 바로 뒤 대문자일 때만 이름이다(Meu nome é Lindo · Tên em là Sao)
const 대문자소개실명 = { 'pt-BR': new Set(['lindo']), vi: new Set(['sao']) };
// r6 GA10: 느낌표 · 하트 · 별 · 음표 · 이모지 · 글자 이모티콘(:) · <3 · ^^)은 감상 표시다
const 감탄기호 = /[!！♡♥❤❥★☆♪♫~]|\p{Extended_Pictographic}|[:;=]-?[)D(pP]|<3|\^\^/u;
// r6 GA8: 낱말 표기를 묻는 질문 어순(How do you write kimchi in Korean?) — 자기소개가 없으면 이름 게시물에서도 이름 요청이 아니다
const 표기질문 = /^(?:how\s+(?:do\s+you|to|can\s+i)|what\s+(?:is|does)|what's|como\s+(?:escreve|se\s+escreve|fala|diz)|viết\s+.*\s+(?:như\s+thế\s+nào|sao)|qanday\s+yoziladi|どう書|どうやって書)/iu;
const 표기질문꼴 = /^(?:how\s+do\s+you\s+write|como\s+(?:se\s+)?escreve)(?=\s|$)/iu;
// r6 GA7: 1인칭 부탁(giúp mình · cho em)
const vi본인부탁 = /(?:^|\s)(?:giúp|giup|cho)\s+(?:mình|minh|em|tôi|toi|mik|mk)(?=\s|$)/iu;

function 판정(원문, 언어, 이름게시물) {
  const 원 = 원문검사(원문, 언어);
  if (!원.허용) return 원;
  const 정규 = 정규화(원문, 언어);
  if (!정규) return { 허용: false, 사유: '이름을 찾지 못함' };
  // F1 · r3 A10 · GA22: 일반 게시물의 질문(어디든 ? · 의문문 어순)은 자기소개가 없으면 이름 요청이 아니다
  const 소개 = 소개구있음(정규, 언어) || 영어자기소개.test(원문);
  if (!이름게시물 && !소개 && (/[?？]/.test(원문) || /^(?:is|are|was|were|do|does|did|can|could|what|which|who|why|how)\b/i.test(정규))) return { 허용: false, 사유: '질문 글(이름 요청 아님)' };
  if (이름게시물 && !소개 && (표기질문꼴.test(정규) || (/[?？]/.test(원문) && 표기질문.test(정규)))) return { 허용: false, 사유: '질문 글(이름 요청 아님)' };
  let 신호 = 신호있음(정규, 언어, 이름게시물);
  const 집 = 집합[언어];
  let 남은, 감상있음, 한어절;
  let 되살림 = false;
  if (언어 === 'ja') {
    const r = ja낱말(정규);
    감상있음 = r.감상있음;
    남은 = r.낱말.filter((w) => !집.채움.has(w) && !집.감상.has(w));
    // 이름 한 낱말만 쓴 댓글(「さくら」 · 「さくらです」처럼 채움말만 붙은 꼴)
    한어절 = !감상있음 && r.낱말.length === 1 && 정규.split(' ').length <= 2;
    // GD5: 감상말이 있는 댓글은 명시 이름 지시어(名前は · 書いて · をハングル …)가 없으면 감상으로 본다(ハングルだいすき！ → だい 오판 방지)
    if (감상있음 && !ja이름지시있음(정규)) return { 허용: false, 사유: '일반 감상 댓글' };
    // E1: 보조동사 · 조사 조각(くれて · ください · て · です)만 남았으면 이름이 아니다
    if (남은.some((w) => ja조각.has(가타가나를히라로(w)))) return { 허용: false, 사유: 감상있음 ? '일반 감상 댓글' : '이름을 찾지 못함' };
  } else {
    // GE8: 「tiếng hàn · tieng han · tiếng việt」 같은 두 어절 구는 낱말로 나누기 전에 통째로 지운다(han · viet이 혼자 남지 않게)
    // F2: bằng · chữ · thế는 이름(Bằng)과 겹쳐 채움말에서 뺐으니 「bằng tiếng hàn · bằng chữ hàn · thế nào」 구째 지운다
    // GF14: 성조 없는 「tên minh là」의 minh은 대명사 mình이다(단독 Minh은 이름 민)
    const 구지움 = 언어 === 'vi' ? 정규.replace(/(?<=^|\s)(?:(?:bằng|bang)\s+)?(?:(?:tiếng|tieng|chữ|chu)\s+)(?:hàn(?:\s+quốc)?|han(?:\s+quoc)?|việt|viet)(?=\s|$)/giu, ' ')
      .replace(/(?<=^|\s)(?:bằng|bang)\s+(?:hangul|korean)(?=\s|$)/giu, ' ').replace(/(?<=^|\s)(?:thế|the)\s+(?:nào|nao)(?=\s|$)/giu, ' ')
      .replace(/(?<=^|\s)((?:tên|ten)\s+(?:(?:của|cua)\s+)?)minh(?=\s+(?:là|la)(?:\s|$))/giu, '$1mình').replace(/\s+/g, ' ').trim() : 정규;
    const 낱말 = 구지움 ? 구지움.split(' ') : [];
    // GF10: 1인칭 자기소개(tên tôi/mình/em là) 뒤 낱말은 감상말 표로 지우지 않는다(Tên em là Minh Thương은 두 어절 이름)
    // 보호는 자기소개 뒤 첫 마디(쉼표 · 마침표 앞)까지만 — 「Tên em là Linh, đẹp quá」의 감상말은 그대로 지운다
    // r3 A11 · GA23: 모든 언어 자기소개 뒤 첫 마디는 NFC로 맞춘 원문에서 찾고, 그 안 낱말은 대소문자와 무관하게 채움말 · 감상말로 지우지 않는다
    let 소개앞 = -1, 소개뒤 = -1, 소개끝 = -1, 꼬리 = [];
    const 소개찾 = 구지움.toLowerCase().match(소개구);
    const 원본 = String(원문).replace(이모지, ' ').normalize('NFC').replace(/[’‘ʼʻ´`]/g, "'"); // 👋Tên em là … — 앞 이모지를 지운 글에서 찾는다
    const 원소개 = 소개찾 ? 원본.toLowerCase().match(소개구) : null;
    if (소개찾 && 원소개) {
      소개앞 = 구지움.slice(0, 소개찾.index).split(' ').filter(Boolean).length;
      소개뒤 = 구지움.slice(0, 소개찾.index + 소개찾[0].length).split(' ').filter(Boolean).length;
      const 마디 = 원본.slice(원소개.index + 원소개[0].length).replace(/^[\s:：-]+/, '').split(/[,.!?;:\n，。！？、]/)[0];
      const 마디글 = 정규화(마디, 언어);
      소개끝 = 소개뒤 + 마디글.split(소개꼬리)[0].split(' ').filter(Boolean).length;
      꼬리 = (마디글.match(소개꼬리)?.[0] || '').toLowerCase().split(/\s+/).filter(Boolean);
    }
    const 보호 = (i) => i >= 소개뒤 && i < 소개끝;
    // GE12: 아포스트로피를 남긴 낱말(I'm · don't)도 채움말 · 감상말 표와 견줄 때는 뺀 꼴로도 본다
    const 낮춤 = (w) => w.toLowerCase();
    const 꼬리말 = (w, i) => i >= 소개끝 && 소개끝 >= 0 && 꼬리[i - 소개끝] === 낮춤(w); // r6 GA9: many thanks · a lot의 many · lot도 이름 조각이 아니다
    const 표에 = (set, w) => set.has(낮춤(w)) || set.has(낮춤(w).replace(/'/g, ''));
    // 영어 자기소개(「my name is …」)는 어느 언어 댓글에서도 채움말이다 — vi에서 my(이름 My)를 늘 지우지는 않는다
    const 영어소개 = 낱말.map((w, i) => 낮춤(w) === 'my' && 낮춤(낱말[i + 1] || '') === 'name');
    감상있음 = 낱말.some((w) => 표에(집.감상, w));
    // GD10: 성조 없는 「viet」는 동사 viết(쓰다)의 채움말이지만, 「… là Viet」 뒤 · 댓글 한 낱말이면 이름 Việt로 남긴다
    const 이름viet = (w, i) => 언어 === 'vi' && 낮춤(w) === 'viet' && (정규.split(' ').length === 1 || ['là', 'la'].includes(낮춤(낱말[i - 1] || '')));
    남은 = 낱말.filter((w, i) => !영어소개[i] && !(i >= 소개앞 && i < 소개뒤) && !꼬리말(w, i) && (이름viet(w, i) || 보호(i) || (!표에(집.채움, w) && !표에(집.감상, w))));
    // F3 · r3 A1 · A4 · GA10: 실명겸감상(Grace · Thương · Bela)은 이름 게시물 단독 한 낱말이거나 명시 자기소개 뒤일 때만 실명 —
    // 느낌표 · 이모지 · 감상 수식어(so · very · que …)가 있으면 명시 자기소개 뒤에서만 되살리고, happy · lucky는 「my name is」 바로 뒤에서만 받는다
    const 감탄 = 감탄기호.test(원문) || 낱말.some((w) => 감상수식어.has(낮춤(w)));
    // r6 GA10: 혼자 쓴 낱말은 원문이 글자뿐일 때만(Bela · Grace.) 이름이다
    const 순수한낱말 = 낱말.length === 1 && /^[\p{L}\p{M}'’-]+[.,]?$/u.test(String(원문).trim());
    const 대문자실명 = (w) => Boolean(대문자소개실명[언어]?.has(낮춤(w)));
    const 되살릴만 = (w, i) => (대문자실명(w) && 소개 && /^\p{Lu}/u.test(w) && 바로앞소개(낱말, i, 언어)) || 표에(집.실명겸감상, w) && (소개만실명.has(낮춤(w))
      ? /(?:^|\s)my (?:name is|name's|names)$/.test(낱말.slice(Math.max(i - 3, 0), i).map(낮춤).join(' '))
      : (소개 && 바로앞소개(낱말, i, 언어)) || (!감탄 && (바로앞소개(낱말, i, 언어) || (이름게시물 && (순수한낱말 || 낮춤(낱말[i - 1] || '') === 'write')))));
    if (남은.length === 1 && (표에(집.실명겸감상, 남은[0]) || 대문자실명(남은[0]))) {
      if (!되살릴만(남은[0], 낱말.indexOf(남은[0]))) return { 허용: false, 사유: '일반 감상 댓글' };
      되살림 = true;
    }
    if (!남은.length) { 남은 = 낱말.filter((w, i) => 되살릴만(w, i)); 되살림 = 남은.length > 0; }
    if (되살림) 감상있음 = 낱말.some((w) => w !== 남은[0] && 표에(집.감상, w)); // 되살린 이름 자신은 감상으로 세지 않는다
    한어절 = 낱말.length === 1;
    // GE7: 베트남어 감상문(Tên Linh đẹp quá!)은 1인칭 자기소개(tên tôi/mình/em là)가 없으면 이름 요청이 아니다
    if (언어 === 'vi' && vi칭찬있음(정규) && !vi자기소개.test(정규.toLowerCase()) && !영어소개구.test(정규)) return { 허용: false, 사유: '일반 감상 댓글' };
    // GE11: 영어 자기소개 「I'm Emma」 · 「Im Emma」 · 「I am Emma」(문장 첫머리 · 쉼표 뒤)도 이름 요청 신호 — 남은 낱말이 대문자로 시작하거나 사전 이름일 때만
    if (언어 === 'en' && !신호 && 남은.length === 1 && 영어자기소개.test(원문) && (/^\p{Lu}/u.test(남은[0]) || 사전찾기(남은[0], 'en'))) 신호 = true;
    // r5 A1 · r6 GA7: 일반 게시물의 「viết tên Linh … giúp mình」 요청은 1인칭 부탁이 함께 있고 정본 사전 이름일 때만
    if (소개구있음(정규, 언어) || (언어 === 'vi' && vi요청구.test(정규) && vi본인부탁.test(정규) && 남은.length === 1 && 사전찾기(남은[0], 'vi'))) 신호 = true;
  }
  if (!남은.length) return { 허용: false, 사유: 감상있음 ? '일반 감상 댓글' : '이름을 찾지 못함' };
  // r3 A2 · GA8 · r5 A3: 이름 게시물에서도 감상 · 평서 언급(Brayden is a cute name! · I love the name Emma)은 1인칭 자기소개가 있어야 받는다
  if (감상있음 && !소개) return { 허용: false, 사유: '일반 감상 댓글' };
  if (남은.length >= 2) return { 허용: false, 사유: '전체 이름(2어절 이상)' };
  let 뽑은 = 남은[0];
  // ja는 소문자로 채움말을 지웠으므로 원문 꼴(대소문자)을 되찾는다
  if (언어 === 'ja' && /^[a-z'-]+$/.test(뽑은)) { const at = 정규.toLowerCase().indexOf(뽑은); if (at >= 0) 뽑은 = 정규.slice(at, at + 뽑은.length); }
  if ([...뽑은.replace(/-/g, '')].length > 최대길이) return { 허용: false, 사유: `너무 김(${최대길이}자 초과)` };
  const 한자 = 언어 === 'ja' && /\p{Script=Han}/u.test(뽑은);
  if ([...뽑은.replace(/-/g, '')].length < (한자 ? 1 : 2)) return { 허용: false, 사유: '너무 짧음(2자 미만)' };
  if (!글자꼴(뽑은, 언어)) return { 허용: false, 사유: 한자 ? '한자 발음 확인 필요' : '이름 꼴 아님(그 언어 글자가 아님)' };
  if (/(.)\1\1/iu.test(뽑은.replace(/-/g, ''))) return { 허용: false, 사유: '이름 꼴 아님(같은 글자 되풀이)' };
  const 유명 = 유명인검사(뽑은.toLowerCase(), [뽑은.toLowerCase()]);
  if (유명) return { 허용: false, 사유: 유명 };
  // 자기소개 신호어로 되살린 실명(「tên em là Thương」 · 「Me chamo Linda」)은 감상말 표로 다시 막지 않는다
  const 이름viet = 언어 === 'vi' && 뽑은.toLowerCase() === 'viet';
  if (!되살림 && !이름viet && 비이름인가(뽑은, 언어)) return { 허용: false, 사유: '일반 낱말(이름 아님)' };
  const 사전이름 = 한자 ? (한자사전[뽑은] ? 뽑은 : null) : 사전찾기(뽑은, 언어);
  if (언어 === 'ja' && !사전이름 && ja성명붙음(뽑은)) return { 허용: false, 사유: '전체 이름(일본어 성+이름)' };
  if (한자 && !사전이름) return { 허용: false, 사유: '한자 발음 확인 필요' };
  if (언어 === 'uz' && !사전이름 && !신호 && /^[a-z'-]+$/i.test(뽑은) && 영어꼴(뽑은)) return { 허용: false, 사유: '일반 낱말(이름 아님)' };
  // 요청 문맥: 기본은 신호어 또는 「댓글 전체가 정본 사전 한 낱말」, 이름 게시물은 신호어 또는 한 낱말 댓글
  const 단독허용 = 이름게시물 ? 한어절 : Boolean(사전이름 && 한어절);
  if (!신호 && !단독허용) return { 허용: false, 사유: 감상있음 ? '일반 감상 댓글' : '이름 요청 아님(신호어 없는 낱말)' };
  return { 허용: true, 뽑은, 사전이름, 신호 };
}

// GE12: uz 밖 라틴 이름은 한 글자 앞머리 뒤 아포스트로피 다음도 대문자(D'Andre · O'Connor) — uz o' · g'(Ulug'bek · O'tkir)는 그대로
const 첫대문자 = (w, 언어) => w.split('-').map((p) => {
  if (!p) return p;
  const x = p[0].toUpperCase() + p.slice(1).toLowerCase();
  return 언어 !== 'uz' ? x.replace(/^(\p{Lu})'(\p{Ll})/u, (_, a, b) => `${a}'${b.toUpperCase()}`) : x;
}).join('-');
const 음절분해 = (한글) => Array.from(String(한글 || '')).map((글자) => {
  const c = String(글자).codePointAt(0) - 0xac00;
  if (!(c >= 0 && c <= 11171)) return null;
  return { 음절: 글자, 초성: 초성[Math.floor(c / 588)], 중성: 중성[Math.floor((c % 588) / 28)], 종성: 종성[c % 28] };
}).filter(Boolean);

function 규칙변환(이름, 언어) {
  // GE12: 이름 속 아포스트로피(D'Andre · O'Connor)는 소리 계산에서만 뺀다(uz o' · g' · ja n'은 각 규칙이 읽는다)
  if (언어 !== 'uz' && 언어 !== 'ja') 이름 = String(이름).replace(/'/g, '');
  if (언어 === 'vi') return vi규칙(이름);
  if (언어 === 'ja') {
    if (/^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(이름)) return 가나를한글로(이름);
    const 가나 = 로마자를가나로(이름);
    return 가나 ? 가나를한글로(가나) : null;
  }
  return 단위규칙(이름, 언어);
}

/** 원문(댓글 글 · 이름)을 한글로 — 몽골이름한글.변환하기와 같은 꼴(+ 언어) */
function 변환하기(원문, { 언어 = 'mn', 이름게시물 = false } = {}) {
  const lang = 언어정규화(언어);
  if (!lang) return { 허용: false, 언어: null, 사유: '지원하지 않는 언어' };
  if (lang === 'mn') {
    // GE2 · GE7: 폭 없는 글자로 숨긴 핸들 · 다국어 부정 요청은 mn에서도 먼저 막는다
    const 숨김 = String(원문 ?? '');
    if (/[@＠][\p{L}\p{N}_.]+/u.test(숨김.replace(폭없음, '').normalize('NFKC')) && /[\u200B-\u200D\uFEFF\u00AD\u2060]/.test(숨김)) return { 허용: false, 언어: 'mn', 사유: '연락처 · 핸들 · 주소' };
    if (부정요청.test(숨김.normalize('NFC').toLowerCase().replace(/[ʻʼ’`‘´]/g, "'"))) return { 허용: false, 언어: 'mn', 사유: '쓰지 말라는 글(부정 요청)' };
    const r = 몽골.변환하기(원문, { 이름게시물: 이름게시물 === true });
    return { ...r, 언어: 'mn' };
  }
  // GD6: 유니코드 아포스트로피류(Doʻstim U+02BB · Doʼstim · ’)를 먼저 ASCII 「'」로 — 관계어 · 욕설 · 비이름 검사가 같은 꼴로 본다
  // GF6(2026-12-10): 핸들 · 연락처는 폭 없는 글자를 지운 글로 보고(@​sakura), 이름 뽑기는 그 자리를 빈칸으로 본다(Emma​Smith는 두 어절)
  const 곧은 = String(원문 ?? '').replace(/[ʻʼ’`‘´]/g, "'");
  const 원 = 원문검사(곧은.replace(폭없음, ''), lang);
  if (!원.허용) return { 허용: false, 언어: lang, 사유: 원.사유 };
  const 판 = 판정(곧은.replace(폭없음, ' '), lang, 이름게시물 === true);
  if (!판.허용) return { 허용: false, 언어: lang, 사유: 판.사유 };
  const { 뽑은, 사전이름 } = 판;
  let 후보, 출처, 이름;
  if (사전이름) {
    const v = lang === 'ja' && 한자사전[사전이름] ? 한자사전[사전이름] : 사전[lang][사전이름];
    후보 = Array.isArray(v) ? [...v] : [v];
    출처 = '사전';
    이름 = 사전이름;
  } else {
    const 음 = 규칙변환(뽑은, lang);
    if (!음 || !음.length || 음.length > 12) return { 허용: false, 언어: lang, 사유: '이름 꼴 아님(그 언어 소리로 읽지 못함)' };
    후보 = [음.join('')];
    출처 = '규칙';
    // E5: 일본어 가나는 적은 그대로(エリカ는 가타카나로) 남긴다
    이름 = /^[\p{Script=Latin}\p{M}'-]+$/u.test(뽑은) || /^[\p{Script=Cyrillic}-]+$/u.test(뽑은) ? 첫대문자(뽑은, lang) : 뽑은;
  }
  if (!후보[0]) return { 허용: false, 언어: lang, 사유: '한글로 바꾸지 못함' };
  const 한글 = 후보[0];
  const 분해 = 음절분해(한글);
  return { 허용: true, 언어: lang, 원래이름: 뽑은, 이름, 한글, 후보, 음절: 분해.map((x) => x.음절), 음절분해: 분해, 출처 };
}

function 안전검사(글, { 언어 = 'mn', 이름게시물 = false } = {}) {
  const r = 변환하기(글, { 언어, 이름게시물 });
  return r.허용 ? { 허용: true, 사유: null } : { 허용: false, 사유: r.사유 };
}

/** 답글 꼴 — 「{원래이름} → {한글} ✍️」(둘로 갈리면 「{한글1} / {한글2}」) — 몽골이름한글.답글문구와 같다 */
function 답글문구(결과) {
  if (!결과 || !결과.허용) throw new Error('허용된 변환 결과만 답글로 만든다');
  if (결과.언어 === 'mn' || !결과.언어) return 몽골.답글문구(결과);
  const 후보 = Array.isArray(결과.후보) && 결과.후보.length ? 결과.후보 : [결과.한글];
  return `${결과.원래이름} → ${후보.slice(0, 2).join(' / ')} ✍️`;
}

/** 장부 이름 꼴 — mn은 몽골이름한글.이름꼴(키릴 첫 글자 대문자), 라틴 · 키릴은 첫 글자 대문자, 가나 · 한자는 그대로 */
function 이름꼴(이름, 언어 = 'mn') {
  const lang = 언어정규화(언어) || 'mn';
  if (lang === 'mn') return 몽골.이름꼴(이름);
  const s = String(이름 ?? '').trim();
  const 곧은 = s.replace(/(?<=[\p{L}\p{M}])[’`´ʻʼ‘](?=\p{L})/gu, "'");
  return /^[\p{Script=Latin}\p{Script=Cyrillic}\p{M}'-]+$/u.test(곧은) ? 첫대문자(곧은, lang) : s;
}

// r3 GA2: 실명겸감상 표(받기.cjs가 넘긴 서버 확정 이름을 손글씨이름수집이 감상어로 다시 거절하지 않게)
const 실명겸감상 = Object.freeze(Object.fromEntries(Object.entries(표).map(([k, v]) => [k, Object.freeze([...v.실명겸감상])])));

module.exports = { 지원언어, 언어정규화, 변환하기, 안전검사, 답글문구, 이름꼴, 정본사전: 사전, 한자사전, 가나를한글로, 로마자를가나로, 규칙변환, 정규화, 음절분해, 실명겸감상 };
