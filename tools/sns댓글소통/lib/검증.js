'use strict';
/**
 * SNS 댓글 자동 소통 — 개인정보 가림 · DM 소유 판별 · 사전 분류 · 출력 검증(2026-12-07, 설계 v3).
 * 외부 호출 없음(순수 함수). 사전 분류 순서는 고정이다: 자기 댓글 → 이미 답함 · 이미 분류됨 → 대댓글(긴급 위험은 escalate) → 강제 에스컬레이션 → SYNK-talk DM 소유 → 빈 댓글 · 스팸 → 72시간 창.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// ───────── 정규화 ─────────

/** NFKC · 소문자 · 공백 · 문장부호 · 기호 제거 — 키워드와 상투어 비교용 */
function normalize(s) {
  return String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
}
const 글자수 = (s) => [...String(s ?? '')].length;

// ───────── 개인정보 가림 ─────────

const PII_MASK = '[개인정보 가림]';
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const RRN_RE = /\b\d{6}[-\s]?[1-4]\d{6}\b/g;
const PASSPORT_RE = /\b[A-Z]{1,2}\d{7,8}\b/g;
// 가로 공백만 잇는다(줄바꿈으로 갈린 날짜 · 전화번호를 한 덩어리로 보지 않는다, GB1)
const PHONE_CANDIDATE_RE = /\+?\d[\d 	().-]{7,}\d/g;
// 날짜(2026-12-07 · 2026.12.07)는 전화번호 후보로 보기 전에 자리표로 감싸 둔다(GB1).
// 연도 19xx · 20xx, 월 01~12, 일 01~31에 앞뒤 숫자 · 하이픈 경계까지 걸어 「010-0000-0000」 속 「0000-00-00」을 날짜로 보호하지 않는다(GA1)
const DATE_RE = /(?<![\d-])(?:19|20)\d{2}[-.](?:0?[1-9]|1[0-2])[-.](?:0?[1-9]|[12]\d|3[01])(?![\d-])/g;
const 자리표 = (i) => `\uE000${String.fromCharCode(0xE100 + i)}\uE000`;
const 자리표_RE = /\uE000([\uE100-\uEFFF])\uE000/g;
/** 전각 숫자 · 기호(０９０－００００ · （） · ＋ · ．)와 여러 꼴의 하이픈을 반각으로 — 전화번호 매칭 전 정규화 */
function 전각정규(text) {
  return String(text ?? '')
    .replace(/[０-９－（）＋．]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[\u2010-\u2015\u2212\uFE63]/g, '-');
}
const 자리수 = (m) => m.replace(/\D/g, '').length;
const 범위면가림 = (m) => { const n = 자리수(m); return n >= 9 && n <= 15 ? PII_MASK : m; };
// 공백 없는 번호 덩어리(010-0000-0000) · 공백으로 나눈 번호(010 1234 5678, +82 10 1234 5678)
const PHONE_CHUNK_RE = /\+?\d[\d().-]{7,}\d/g;
// 국가 번호는 게으르게(??) 붙여 「010 1234 5678 010 9876 5432」에서 앞 번호가 뒤 번호의 앞자리를 먹지 않게 한다
const PHONE_SPACED_RE = /(?<!\d)(?:\+?\d{1,3}[ .()-]+)??\d{2,4}[ .()-]+\d{3,4}[ .()-]+\d{3,4}(?!\d)/g;
/**
 * 전화번호 후보 가림. 9~15자리면 통째로 가린다. 15자리를 넘고 가로 공백이 끼어 있으면 공백으로 이어진 번호 여럿이
 * 한 덩어리로 잡힌 것이다(「010-0000-0000 010-0000-0000」, GA10) — 번호 덩어리 단위로 다시 가린다.
 * 공백 없는 20자리 숫자 ID(12345678901234567890)는 가리지 않는다.
 */
const 전화가림 = (m) => {
  const n = 자리수(m);
  if (n >= 9 && n <= 15) return PII_MASK;
  if (n > 15 && /[ \t]/.test(m)) return m.replace(PHONE_CHUNK_RE, 범위면가림).replace(PHONE_SPACED_RE, 범위면가림);
  return m;
};

/** 전화번호 · 이메일 · 주민번호 · 여권번호를 가린다(LLM 호출 전 · 텔레그램 전 모두). */
function maskPii(text) {
  let s = 전각정규(text);
  s = s.replace(EMAIL_RE, PII_MASK).replace(RRN_RE, PII_MASK).replace(PASSPORT_RE, PII_MASK);
  // 날짜는 자리표로 감싸 두고 전화번호만 가린 뒤 되돌린다(「연락 010-0000-0000 2026-12-07」, GB1)
  const 날짜들 = [];
  s = s.replace(DATE_RE, (m) => (날짜들.length < 0xE00 ? (날짜들.push(m), 자리표(날짜들.length - 1)) : m));
  s = s.replace(PHONE_CANDIDATE_RE, 전화가림);
  return s.replace(자리표_RE, (m, c) => 날짜들[c.charCodeAt(0) - 0xE100] ?? m);
}
// 전각 숫자만 반각으로 바뀐 것은 개인정보가 아니다 — 같은 정규화를 거친 원문과 비교한다
const hasPii = (text) => maskPii(text) !== 전각정규(text);

// ───────── 강제 에스컬레이션 ─────────

// [category, urgent, 정규식] — 원문 다국어(한국어 · 영어 · 키릴 몽골어 · 라틴 몽골어 · 일본어 · 베트남어 · 스페인어 · 포르투갈어)
const HARD_RULES = [
  ['self_harm', true, /자살|죽고\s*싶|자해|살기\s*싫|suicid|kill\s*myself|self[-\s]?harm|want\s*to\s*die|амиа\s*хорло|үхмээр|amia\s*horlo|uhmeer|死にたい|自殺|tự\s*tử|muốn\s*chết|quiero\s*morir|quero\s*morrer|suic[ií]dio/i],
  ['minor_safety', true, /미성년|아동\s*학대|그루밍|underage|child\s*abuse|grooming|насанд\s*хүрээгүй|хүүхдийн\s*хүчирхийлэл/i],
  ['legal_copyright', true, /저작권|무단\s*(사용|도용|복제)|도용|표절|신고(할|하겠|합니다|했)|고소(할|하겠|합니다|했|장|진행|당)|소송|법적\s*(조치|대응)|변호사|사기(꾼|당했|당함|치|쳤|치지|네|야|잖아|예요|에요|인가|입니다|임)|copyright|plagiari|stole\s*my|lawsuit|\bsue\b|lawyer|legal\s*action|\breport(ed|ing)?\s*(you|this)|\bscam|\bfraud|зохиогчийн\s*эрх|луйвар|хулгайл|luivar|hulgai|著作権|無断転載|詐欺|訴え|bản\s*quyền|lừa\s*đảo|(?<!sự\s)(?<!điều\s)\b(?:khởi\s*kiện|kiện\s*(?:tụng|ra\s*tòa|cáo))\b|derechos\s*de\s*autor|estafa|demanda\s*(?:legal|judicial)|(?:voy\s*a\s*)?demandar|denunciar|direitos\s*autorais|golpe|processar\s*(?:você|vocês|na\s*justiça|judicial)/i],
  ['dispute_anger', true, /실망|최악|(?<!영)화나|짜증|불만|항의|어이없|사과(하세요|해라|하라)|환장|\bworst\b|terrible|disappointed|unacceptable|ridiculous|angry|complain|хамгийн\s*муу|уурлаж|гомдол|gomdol|最悪|ひどい|がっかり|tệ\s*nhất|thất\s*vọng|pésimo|decepcionad|horrível|péssimo/i],
  ['abuse_hate', false, /씨발|시발|ㅅㅂ|ㅆㅂ|병신|ㅂㅅ|좆|개새|미친놈|미친년|꺼져|짱깨|쪽바리|똥남아|\bfuck|\bshit\b|\bbitch|asshole|\bcunt|nigg|fagg|\bretard|pisda|pizda|novsh|nowsh|gichii|пизд|новш|гичий|хуй|殺す|くそ|đụ|địt|\bmierda|pendejo|\bputa\b|caralho|porra/i],
  ['refund_billing', false, /환불|결제|카드\s*취소|청구|입금|refund|chargeback|payment|\bbilling|charged\s*me|мөнгө\s*буцаа|буцаалт|төлбөр|mungu\s*butsaa|tulbur|返金|支払|請求|hoàn\s*tiền|thanh\s*toán|reembolso|\bpago\b|cobro|pagamento|cobrança/i],
  ['business_inquiry', false, /가격|비용|요금|견적|얼마(예요|에요|인가요|죠|일까요|나요|야|임)|계약|외주|협찬|제휴|광고\s*문의|출강|강의\s*(문의|요청|가능)|강연\s*(문의|요청)|의뢰|\bprice|pricing|\bquote\b|how\s*much\s*(is|does|do|for|would|to)|\bcost\b|contract|sponsor|collab|\bhire\b|business\s*inquir|үнэ\s*(нь|хэд|ямар)|хэд\s*вэ|хамтран\s*ажил|une\s*ni|hed\s*ve|値段|いくら|料金|見積|依頼|giá\s*(bao|cả)|bao\s*nhiêu\s*tiền|hợp\s*tác|precio|cuánto\s*cuesta|cotizaci|patrocin|preço|quanto\s*custa|orçamento|parceria/i],
  ['personal_sensitive', false, /비자|여권|체류\s*(자격|기간)|출입국|처방|진료|병원|진단(서|을|받)|법률\s*(상담|자문)|visa\b|passport|immigration|prescription|diagnos|medical\s*advice|legal\s*advice|виз|паспорт|эмч|viz\b|pasport|ビザ|パスポート|診断|thị\s*thực|hộ\s*chiếu|visado|pasaporte|passaporte/i],
  ['politics_religion', false, /대통령|탄핵|선거|정당|민주당|국민의힘|좌파|우파|빨갱이|종교|교회|이슬람|하나님|politic|election|president|religio|\bjesus\b|\ballah\b|сонгууль|улс\s*төр|ерөнхийлөгч|шашин|songuuli|uls\s*tur|政治|選挙|宗教|chính\s*trị|bầu\s*cử|tôn\s*giáo|polític|elecci|religi[oó]n|eleição|religião/i],
];
const URGENT_CATEGORIES = new Set(HARD_RULES.filter((r) => r[1]).map((r) => r[0]));

/** 강제 에스컬레이션 → { category, urgent, reason } 또는 null. 개인정보(전화 · 이메일 · 여권)도 여기서 잡는다. */
function detectHardEscalation(text) {
  const s = String(text ?? '').normalize('NFKC');
  if (!s.trim()) return null;
  for (const [category, urgent, re] of HARD_RULES) {
    const m = re.exec(s);
    if (m) return { category, urgent, reason: `강제 에스컬레이션(${category}): 「${m[0].slice(0, 20)}」` };
  }
  if (hasPii(s)) return { category: 'personal_sensitive', urgent: false, reason: '강제 에스컬레이션(personal_sensitive): 개인정보가 들어 있음' };
  return null;
}

// ───────── 스팸 ─────────

// 프로토콜 없는 주소도 일반 2~10자 영문 TLD(claude.ai · example.dev …)까지 잡는다(GB12).
// 오탐 방지: @멘션 · 이메일 안쪽(앞 글자가 @ · 영숫자 · 점), v1.2 · 0.8 같은 숫자 TLD, 「video.Thanks」처럼 대문자로 시작하는 문장 끝 낱말,
// 문장 속 일반 파일명(clip.mp4 · guide.pdf · data.json · Node.js)은 주소로 보지 않는다. 그 밖의 외부 주소는 허용 목록 말고 모두 막는다.
const FILE_EXT = '(?:mp4|mp3|m4a|mov|wav|pdf|json|js|mjs|cjs|ts|tsx|jsx|py|png|jpe?g|gif|webp|svg|txt|csv|docx?|xlsx?|pptx?|zip|hwp|md|html?)';
const URL_RE = new RegExp(`(?<![@\\w.])(?:https?:\\/\\/[^\\s<>"']+|(?:www\\.)?[A-Za-z0-9][A-Za-z0-9-]*(?:\\.[A-Za-z0-9-]+)*\\.(?!${FILE_EXT}(?![A-Za-z0-9-]))[a-z]{2,10}(?![A-Za-z0-9-])(?:\\/[^\\s<>"']*)?)`, 'gi');
/**
 * 주소 찾기 — 대소문자 무시(EXAMPLE.COM · Example.Com · claude.ai, GB3). 다만 「video.Thanks」처럼 소문자 낱말 뒤 대문자로 시작하는
 * 문장 끝 낱말(TLD가 소문자도 대문자도 아닌 섞인 꼴인데 도메인 첫 글자가 소문자)은 주소로 보지 않는다.
 */
// 주요 TLD는 대소문자가 섞여도(example.Com · synk.Im) 반드시 주소로 본다(GA12)
const MAJOR_TLDS = new Set('com net org io im co kr mn jp vn br mx ai dev app me gg tv xyz info biz site shop link edu gov ly to cc'.split(' '));
function findUrls(text) {
  const out = [];
  for (const m of String(text ?? '').matchAll(URL_RE)) {
    const u = m[0];
    if (!/^(?:https?:\/\/|www\.)/i.test(u)) {
      const host = u.split('/')[0];
      const tld = host.slice(host.lastIndexOf('.') + 1);
      const 섞임 = tld !== tld.toLowerCase() && tld !== tld.toUpperCase();
      if (섞임 && !MAJOR_TLDS.has(tld.toLowerCase()) && !/^[A-Z]/.test(host)) continue;
    }
    out.push(u);
  }
  return out;
}
const SPAM_RE = /bit\.ly|t\.me\/|wa\.me\/|tinyurl|crypto|bitcoin|\bbtc\b|usdt|binance|forex|airdrop|casino|카지노|토토|바카라|도박|슬롯\s*사이트|onlyfans|\bporn|\bxxx\b|야동|19금\s*(채팅|만남)|조건\s*만남|dm\s*me\s*for|check\s*my\s*(bio|profile)|earn\s*\$?\d+.*(day|week)|investment.*profit/i;

function isSpam(text) {
  const s = String(text ?? '');
  if (SPAM_RE.test(s)) return true;
  const urls = findUrls(s);
  if (!urls.length) return false;
  let rest = s;
  for (const u of urls) rest = rest.replace(u, '');
  rest = rest.replace(/[\s\p{P}\p{S}\p{Extended_Pictographic}]+/gu, '');
  return rest.length === 0; // 주소만 있는 댓글
}

// ───────── SYNK-talk DM 소유 ─────────

function JSON읽기(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch { return null; } }
function 하위폴더(dir) { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return []; } }

/** 인스타 · 페북 게시물 주소 → 짧은 코드(De7LyoyCl0v) 또는 정규화한 주소 */
function postKeyOf(url) {
  const s = String(url || '').trim();
  if (!s) return null;
  const m = /instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([\w-]+)/i.exec(s);
  if (m) return m[1];
  const base = s.toLowerCase().replace(/^https?:\/\/(www\.|m\.)?/, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
  // Facebook permalink.php?story_fbid=…&id=… 은 쿼리가 게시물을 가른다 — 식별 쿼리만 정렬해 남긴다(GB9)
  if (/^facebook\.com\//.test(base)) {
    let q = null;
    try { q = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`).searchParams; } catch { /* 주소 아님 */ }
    const kept = q ? ['fbid', 'id', 'story_fbid'].filter((k) => q.get(k)).map((k) => `${k}=${q.get(k)}`) : [];
    if (kept.length) return `${base}?${kept.join('&')}`;
  }
  return base;
}

/**
 * DM 캠페인 목록 → { posts: Map<postKey, { keywords:Set, account, source }>, keywordsByAccount: Map<account, Set> }.
 * 읽는 곳: docs/마케팅/<편>/게시/<판>/원고.json(dm.keyword) + 같은 편 게시결과.json(판 주소 · 게시물ID),
 *          ~/SYNK_보안/sns-dm-publications/**\/*.status.json(있으면 keyword · url · media_id).
 */
function loadDmCampaignIndex({ repoRoot = path.join(__dirname, '..', '..', '..'), publicationsDir = path.join(os.homedir(), 'SYNK_보안', 'sns-dm-publications') } = {}) {
  const posts = new Map();
  const keywordsByAccount = new Map();
  const add = (key, keyword, account, source) => {
    if (!key || !keyword) return;
    const e = posts.get(key) || { keywords: new Set(), account: account || null, source };
    e.keywords.add(String(keyword));
    posts.set(key, e);
    if (account) { const s = keywordsByAccount.get(account) || new Set(); s.add(String(keyword)); keywordsByAccount.set(account, s); }
  };
  const 마케팅 = path.join(repoRoot, 'docs', '마케팅');
  for (const 편 of 하위폴더(마케팅)) {
    const 게시 = path.join(마케팅, 편, '게시');
    const 판들 = 하위폴더(게시);
    if (!판들.length) continue;
    const 결과 = JSON읽기(path.join(게시, '게시결과.json'));
    const rows = Array.isArray(결과?.판) ? 결과.판 : [];
    for (const 판 of 판들) {
      const 원고 = JSON읽기(path.join(게시, 판, '원고.json'));
      const kw = 원고?.dm?.keyword;
      if (!kw) continue;
      const account = 원고.account || null;
      const 짝 = rows.filter((r) => r && (r.계정 === account || !account));
      for (const r of 짝) {
        add(postKeyOf(r.주소), kw, account, 'repo');
        if (r.게시물ID) add(String(r.게시물ID), kw, account, 'repo');
        if (r.원고ID) add(String(r.원고ID), kw, account, 'repo');
      }
      // 게시 전이라 주소가 없어도 계정 단위 키워드는 남긴다(답글 본문 키워드 금지용)
      if (!짝.length && account) { const s = keywordsByAccount.get(account) || new Set(); s.add(String(kw)); keywordsByAccount.set(account, s); }
    }
  }
  const 걸어보기 = (dir, depth = 0) => {
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of ents) {
      const p = path.join(dir, d.name);
      if (d.isDirectory() && depth < 4) 걸어보기(p, depth + 1);
      else if (d.isFile() && (d.name.endsWith('.status.json') || d.name.endsWith('.journal.json'))) {
        const j = JSON읽기(p);
        if (!j) continue;
        const kws = [j.keyword, ...(Array.isArray(j.keywords) ? j.keywords : []), j.dm?.keyword, j.campaign?.keyword].filter((x) => typeof x === 'string' && x);
        const keys = [j.url, j.post_url, j.postUrl, j.permalink, j.media_url, j.campaign?.post_url].map(postKeyOf).concat([j.media_id, j.ig_media_id, j.post_id, j.postId, j.shortcode].filter(Boolean).map(String));
        for (const kw of kws) for (const k of keys) add(k, kw, j.account || null, 'status');
      }
    }
  };
  if (publicationsDir) 걸어보기(publicationsDir);
  return { posts, keywordsByAccount };
}

/** 게시물 본문이 댓글 키워드 자동 DM을 안내할 때 따옴표·낫표 속 키워드를 뽑는다(저장소 파일이 없어도 SYNK-talk 이중 답글 방지). */
// 영어 「send」는 독자 행동(「if you send voice notes」)일 수 있어 발신자가 보내 준다는 표현만 본다(GA5)
const SENDER_SEND = String.raw`\bsend\s+(?:you|the|it|a|over|via|them)\b|\bwill\s+send\b|\bi(?:'|’)ll\s+send\b|\bsent\s+(?:you|via|to\s+your)\b`;
const DM_CAPTION_SIGNAL_RE = new RegExp(`(?:댓글|comment)[^\\n]{0,120}(?:DM|디엠|메시지|보내|드려|전달|자료|PDF|링크|${SENDER_SEND}|\\bmessage)|(?:DM|디엠|메시지)으로[^\\n]{0,40}(?:보내|드려|전달)|(?:\\bDM\\b|${SENDER_SEND}|\\bmessage\\b)[^\\n]{0,80}\\bcomment`, 'i');
const DM_CAPTION_KW_PATTERNS = [
  /댓글(?:에|로)?\s*[「『"“'‘\[]([^」』"”'’\]\n]{1,20})[」』"”'’\]]/g,
  // 닫는 따옴표 뒤 조사(을 · 를 · 이라고 · 라고)를 허용한다 — 「꼭 ‘PDF’를 남겨 주시면」(GA13)
  /[「『"“'‘]([^」』"”'’\n]{1,20})[」』"”'’]\s*(?:을|를|이라고|라고)?\s*(?:남기|남겨|적어|달아|쓰면|써\s*주|입력)/g,
  // 「‘PDF’를 댓글에 남기면」 · 「"PDF"를 댓글로」(GB4)
  /[「『"“'‘]([^」』"”'’\n]{1,20})[」』"”'’]\s*(?:을|를|이라고|라고)?\s*댓글(?:에|로)/g,
  // 영어 「Comment "PDF"」 · 「comment 'PDF'」 · 「comment with "PDF"」(GB4)
  /\bcomment\s+(?:with\s+|the\s+word\s+)?[「『"“'‘]([^」』"”'’\n]{1,20})[」』"”'’]/gi,
  // 따옴표 없는 안내(「댓글에 PDF 남겨 주시면」, GB10) — 짧은 낱말 하나만, 조사는 떼고 뽑는다
  /댓글(?:에|로)?\s+([A-Za-z0-9가-힣_-]{1,16}?)(?:이라고|라고|을|를)?\s*(?:남기|남겨|적어|달아|쓰면|써\s*주|입력)/g,
];
const DM_CAPTION_STOPWORDS = new Set(['중단', '댓글', '여기', '아래', '이거', '한번', '꼭', '바로']);
function extractCaptionDmKeywords(caption) {
  const s = String(caption || '');
  if (!s || !DM_CAPTION_SIGNAL_RE.test(s)) return [];
  const out = new Set();
  for (const re of DM_CAPTION_KW_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(s)) !== null) {
      const kw = String(m[1] || '').trim();
      if (kw && !DM_CAPTION_STOPWORDS.has(kw) && 글자수(kw) <= 16) out.add(kw);
    }
  }
  return [...out];
}

/** 이 댓글이 달린 게시물의 DM 키워드 목록 */
function dmKeywordsFor(row, dmIndex) {
  const out = new Set();
  if (dmIndex) {
    const keys = [postKeyOf(row?.post?.url || row?.url), row?.post?.postId, row?.post?.id, row?.nativePostId, row?.postId].filter(Boolean).map(String);
    for (const k of keys) for (const kw of dmIndex.posts.get(k)?.keywords || []) out.add(kw);
  }
  for (const kw of extractCaptionDmKeywords(row?.post?.text)) out.add(kw);
  return [...out];
}

/** 키워드 일치 또는 짧은 키워드 단독 요청이면 SYNK-talk 소유(공개 답글 금지). */
function isDmOwnedComment(row, dmIndex) {
  const kws = dmKeywordsFor(row, dmIndex);
  if (!kws.length) return false;
  const t = normalize(row?.text);
  if (!t) return false;
  return kws.some((kw) => {
    const k = normalize(kw);
    if (!k) return false;
    if (t === k) return true;
    // 짧은 댓글(키워드 + 몇 글자 — 「한줄 주세요」, "한줄!!")은 요청으로 본다
    return t.includes(k) && 글자수(t) <= 글자수(k) + 12;
  });
}

// ───────── 사전 분류 ─────────

/** 핸들 비교 열쇠 — 「_」 · 「.」은 남긴다(yuho_builds ≠ @yuhobuilds, GB11) */
const handleKey = (s) => String(s || '').normalize('NFKC').trim().toLowerCase().replace(/^@/, '');

function isSelfComment(row, { channelHandles = [], officialHandles = [] } = {}) {
  if (row?.isOwnComment === true || row?.isAccountReply === true) return true;
  if (row?.sourceAccountId && row?.authorExternalId) {
    // 계정 id와 작성자 id가 둘 다 있으면 그것만 믿는다 — 다르면 핸들이 비슷해도 남의 댓글이다
    return String(row.sourceAccountId) === String(row.authorExternalId);
  }
  const handles = new Set([...channelHandles, ...officialHandles].map(handleKey).filter(Boolean));
  const who = [row?.authorExternalId, row?.author].filter(Boolean).map(handleKey);
  return who.some((w) => handles.has(w));
}

function alreadyAnswered(row, ledgerEntry) {
  if (row?.outboundSent === true || row?.alreadyAnswered === true) return true;
  if (Number(row?.externalReplyEvidence?.replyCount) > 0) return true;
  if (row?.replyPermission?.alreadyAnswered === true) return true;
  if (ledgerEntry && ['sending', 'sent', 'unknown', 'unknown_unresolved'].includes(ledgerEntry.status)) return true;
  return false;
}

/** 원장이 45일 뒤 지워져도 수신함 행 자체에 남은 처리 흔적(resolved · autoTriage)으로 다시 다루지 않는다(CC3) */
const TRIAGED_STATES = new Set(['auto_replied', 'needs_human', 'hold', 'ignored', 'dm_owned']);
function alreadyTriaged(row) {
  return row?.status === 'resolved' || TRIAGED_STATES.has(row?.autoTriage?.state);
}

/**
 * 사전 분류(순서 고정) → { action, reason, category?, urgent? }. action: ignore | skip | escalate | hold_stale | candidate
 * ctx: { channelHandles, officialHandles, dmIndex, ledgerEntry, now(ms), maxAgeHours }
 */
function preFilterComment(row, ctx = {}) {
  if (isSelfComment(row, ctx)) return { action: 'ignore', reason: 'self_comment' };
  if (alreadyAnswered(row, ctx.ledgerEntry)) return { action: 'skip', reason: 'already_answered' };
  if (alreadyTriaged(row)) return { action: 'skip', reason: 'already_triaged' };
  // 위험 낱말은 대댓글 · DM 소유보다 먼저 본다(CB2) — 「한줄 안 와요 사기네」를 dm_owned로 숨기지 않는다
  const hard = detectHardEscalation(row?.text);
  const 올림 = () => ({ action: 'escalate', category: hard.category, urgent: hard.urgent, reason: hard.reason });
  if (row?.parentExternalId) return hard?.urgent === true ? 올림() : { action: 'skip', reason: 'nested_reply' };
  if (hard) return 올림();
  if (isDmOwnedComment(row, ctx.dmIndex)) return { action: 'skip', reason: 'dm_owned' };
  const text = String(row?.text ?? '');
  if (!text.trim() || isSpam(text)) return { action: 'ignore', reason: 'empty_or_spam' };
  const maxAgeHours = Number.isFinite(ctx.maxAgeHours) ? ctx.maxAgeHours : 72;
  // remoteCreatedAt 키가 있으면(값이 null · ''여도) 그것만 믿는다 — 가져온 시각(createdAt)으로 폴백하지 않는다(GB6)
  const rawAt = Object.prototype.hasOwnProperty.call(row || {}, 'remoteCreatedAt') ? row.remoteCreatedAt : row?.createdAt;
  const at = Date.parse(rawAt || '');
  const now = Number.isFinite(ctx.now) ? ctx.now : Date.now();
  // 미래 시각(5분 넘게 앞섬)도 믿지 않고 보류한다
  if (!Number.isFinite(at) || now - at > maxAgeHours * 3600_000 || at > now + 5 * 60_000) return { action: 'hold_stale', reason: 'older_than_window' };
  return { action: 'candidate', reason: 'ok' };
}

// ───────── 출력 품질 ─────────

const SLOP_PHRASES = [
  // KO
  '궁금한점있으시면언제든', '좋은의견감사합니다앞으로도', '정말훌륭한질문', '소중한의견감사', '앞으로도많은관심부탁', '따뜻한응원감사드립니다', '도움이되셨다니기쁩니다', '언제든지문의',
  // EN
  'thankyousomuchforyourwonderful', 'feelfreetoreachout', 'donthesitatetoreachout', 'greatquestion', 'wereheretohelp', 'weappreciateyourfeedback', 'asanai', 'iamanai', 'absolutelythrilled', 'delveinto',
  // MN
  'асуухзүйлбайвалхэзээч', 'үнэтэйсаналд', 'гайхалтайасуулт', 'сайханасуулт', 'тусламжхэрэгтэйбол',
  // JA
  '素晴らしい質問', '何かご不明な点がございましたら', 'お気軽にお問い合わせ', '貴重なご意見',
  // VI
  'câuhỏituyệtvời', 'đừngngầnngạiliênhệ', 'nếubạncóbấtkỳcâuhỏinào',
  // ES
  'excelentepregunta', 'nodudesencontactarnos', 'sitienesalgunapregunta', 'graciasportuvaliosocomentario',
  // PT
  'ótimapergunta', 'nãohesiteementraremcontato', 'setiveralgumadúvida', 'obrigadopeloseuvaliosocomentário',
].map(normalize);

const SCRIPT = {
  hangul: /[\p{Script=Hangul}]/u, cyrillic: /[\p{Script=Cyrillic}]/u, latin: /[\p{Script=Latin}]/u,
  kana: /[\p{Script=Hiragana}\p{Script=Katakana}]/u, han: /[\p{Script=Han}]/u,
};
const LANG_SCRIPTS = { ko: ['hangul'], mn: ['cyrillic'], ja: ['kana', 'han'], en: ['latin'], vi: ['latin'], es: ['latin'], 'pt-BR': ['latin'], pt: ['latin'] };
function scriptCounts(text) {
  const c = { hangul: 0, cyrillic: 0, latin: 0, kana: 0, han: 0, letters: 0 };
  for (const ch of String(text ?? '')) {
    if (!/\p{L}/u.test(ch)) continue;
    c.letters += 1;
    for (const k of Object.keys(SCRIPT)) if (SCRIPT[k].test(ch)) { c[k] += 1; break; }
  }
  return c;
}

/** 댓글의 대략 언어(문자체계로만) — ko · mn(키릴) · ja · latin · other */
function guessLanguage(text) {
  const c = scriptCounts(text);
  if (!c.letters) return null;
  // 데바나가리 · 크메르 · 싱할라 · 태국 문자처럼 다섯 문자체계 밖이면 'other' — 독립 번역을 건너뛰지 않는다(GB7)
  const known = c.hangul + c.cyrillic + c.kana + c.han + c.latin;
  if (known === 0) return 'other';
  const top = ['hangul', 'cyrillic', 'kana', 'han', 'latin'].sort((a, b) => c[b] - c[a])[0];
  // 섞인 글(「SYNK ขอบคุณมาก」)에서 다섯 문자체계 밖 글자가 가장 많으면 'other'
  const other = c.letters - known;
  if (other > 0 && other >= c[top]) return 'other';
  return { hangul: 'ko', cyrillic: 'mn', kana: 'ja', han: 'ja', latin: 'latin' }[top];
}

function scriptMismatch(reply, { persona, replyLanguage, commentText }) {
  const lang = replyLanguage || persona?.language;
  const c = scriptCounts(reply);
  if (!c.letters) return false;
  const want = new Set(LANG_SCRIPTS[lang] || []);
  // 시청자가 한국어 · 영어로 썼고 그 언어가 이 페르소나의 답글 언어면 그 문자도 허용(replyLanguageRule)
  const commentLang = guessLanguage(commentText);
  const replyLangs = persona?.replyLanguages || [persona?.language];
  if (commentLang === 'ko' && replyLangs.includes('ko')) want.add('hangul');
  if (commentLang === 'latin' && replyLangs.includes('en')) want.add('latin');
  if (!want.size) return false;
  const good = [...want].reduce((n, k) => n + c[k], 0);
  if (good / c.letters < 0.5) return true;
  // 몽골 채널: 키릴 몽골어가 하나도 없으면(영문 장문 · 한국어만) 어긋남 — 시청자가 한국어 · 영어로 쓴 경우 제외
  if (persona?.language === 'mn' && (lang === 'mn' || !lang) && c.cyrillic === 0 && !['ko', 'latin'].includes(commentLang)) return true;
  // 키릴 몽골어로 쓴 댓글에는 replyLanguage를 뭐라고 적었든 키릴 몽골어로 답한다(GB6)
  if (persona?.language === 'mn' && commentLang === 'mn' && c.cyrillic === 0) return true;
  // 일본 채널에 한글만
  if (persona?.language === 'ja' && c.kana + c.han === 0) return true;
  return false;
}

function trigrams(s) { const t = normalize(s); const out = new Set(); for (let i = 0; i + 3 <= t.length; i += 1) out.add(t.slice(i, i + 3)); return out; }
function jaccard(a, b) { const A = trigrams(a), B = trigrams(b); if (!A.size || !B.size) return 0; let n = 0; for (const x of A) if (B.has(x)) n += 1; return n / (A.size + B.size - n); }
function tooSimilar(reply, recent = [], threshold = 0.65) {
  const r = normalize(reply);
  for (const prev of recent.slice(0, 10)) {
    const p = normalize(prev);
    if (!p) continue;
    if (글자수(r) <= 15 || 글자수(p) <= 15) { if (r === p) return true; continue; }
    if (jaccard(reply, prev) >= threshold) return true;
  }
  return false;
}

/** 주소 비교 열쇠 — new URL로 풀어 「..」 · 「.」 경로를 해소한 뒤(GB3) 호스트(www. 뗌) + 경로 + 쿼리를 소문자로. 못 풀면 null */
const 링크정규 = (u) => {
  const raw = String(u ?? '').trim().replace(/[),.!?。]+$/, '');
  if (!raw) return null;
  let p;
  try { p = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  // host는 비기본 포트(:8443)를 남기고 기본 포트(80 · 443)는 URL 표준대로 뺀다 — 포트만 바꾼 주소를 허용하지 않는다(GA3)
  const host = p.host.toLowerCase().replace(/^www\./, '');
  return `${host}${p.pathname}${p.search}`.toLowerCase().replace(/\/+$/, '');
};
function linkAllowed(url, allowed = []) {
  const u = 링크정규(url);
  if (!u) return false;
  // 뿌리 주소(synk.im)는 그 주소만, 경로가 있는 항목(synk.im/studio/fit)은 그 아래까지 — 지어낸 하위 경로를 막는다
  return allowed.some((a) => { const x = 링크정규(a); if (!x) return false; return u === x || (x.includes('/') && u.startsWith(`${x}/`)); });
}

const MONEY_RE = /(\d[\d,.]*\s*(만\s*원|천\s*원|원|만원|won|krw|₩|\$|usd|dollars?|төгрөг|₮|円|yen|đồng|vnd|pesos?|mxn|r\$|reais|brl)|(?:r\$|[$₩₮¥€])\s*\d[\d,.]*)/gi;
const DISCOUNT_RE = /할인|무료로\s*(해|드|만들)|공짜로|discount|%\s*off|free\s*of\s*charge|for\s*free|хямдрал|үнэгүй|割引|無料で|giảm\s*giá|miễn\s*phí|descuento|gratis|desconto|grátis/i;
const DATE_PROMISE_RE = /\d{1,2}\s*월\s*\d{1,2}\s*일|내일까지|모레까지|다음\s*주(에|까지)|이번\s*주(에|까지)|tomorrow|next\s*week|by\s*(monday|tuesday|wednesday|thursday|friday|saturday|sunday)|маргааш|ирэх\s*долоо\s*хоног|明日|来週|ngày\s*mai|tuần\s*sau|mañana|la\s*próxima\s*semana|amanhã|semana\s*que\s*vem/i;

/**
 * 금액 비교 열쇠 — NFKC · 소문자 · 공백 제거, 천 단위 쉼표(290,000)만 떼고 소수 쉼표(R$ 2,9)는 「.」으로 바꾼다(GA11).
 * 소수점은 보존하고 끝에 붙은 문장 마침표 · 쉼표만 뗀다.
 */
function normalizeMoney(s) {
  return String(s ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, '')
    .replace(/(?<=\d),(?=\d{3}(?!\d))/g, '').replace(/(?<=\d),(?=\d{1,2}(?!\d))/g, '.').replace(/[.,]+$/, '');
}

function unverifiedPromise(reply, facts = []) {
  const factText = normalize(facts.join(' '));
  // 가격은 검증된 사실의 금액 토큰과 정확히 같을 때만(29만원이 있어도 9만원은 막는다, GB3)
  // 소수점은 남긴다 — 29만원이 있어도 2.9만원은 막는다(GB2). 쉼표 · 공백만 뗀다.
  const factMoneys = new Set((facts.join(' ').match(MONEY_RE) || []).map(normalizeMoney));
  for (const m of String(reply).match(MONEY_RE) || []) if (!factMoneys.has(normalizeMoney(m))) return 'price_promise';
  if (DISCOUNT_RE.test(reply)) return 'discount_promise';
  const d = DATE_PROMISE_RE.exec(reply);
  if (d && !factText.includes(normalize(d[0]))) return 'date_promise';
  return null;
}

/**
 * 답글 품질 · 안전 검사 → { ok, issues: [코드…] }.
 * ctx: { persona, comment:{ text, author }, replyLanguage, recentReplies, dmKeywords, config }
 */
function checkReplyQuality(replyText, ctx = {}) {
  const reply = String(replyText ?? '').trim();
  const cfg = ctx.config || {};
  const issues = [];
  if (!reply) return { ok: false, issues: ['empty'] };
  const maxChars = cfg.maxReplyChars || 240;
  const shortComment = 글자수(ctx.comment?.text) <= (cfg.shortCommentChars || 60);
  if (글자수(reply) > maxChars || (shortComment && 글자수(reply) > (cfg.shortCommentMaxReplyChars || 200))) issues.push('too_long');
  if (/\*\*|__|##|^\s*[-*]\s/m.test(reply)) issues.push('markdown');
  if ((reply.match(/\p{Extended_Pictographic}/gu) || []).length >= 3) issues.push('too_many_emoji');
  if ((reply.match(/[!！]/g) || []).length >= 3) issues.push('too_many_exclamations');
  const n = normalize(reply);
  if (SLOP_PHRASES.some((p) => p && n.includes(p))) issues.push('slop_phrase');
  // 「.」 · 「_」을 남기는 handleKey로 비교한다 — viewer.name에게 @viewername은 남이다(GB9)
  const author = handleKey(ctx.comment?.author);
  const mentions = [...reply.matchAll(/(^|[^\w.])@([\p{L}\p{N}._]+)/gu)].map((m) => handleKey(m[2].replace(/\.+$/, '')));
  if (mentions.some((m) => m && m !== author)) issues.push('foreign_mention');
  if (/(^|\s)#[\p{L}\p{N}_]+/u.test(reply)) issues.push('hashtag');
  if (hasPii(reply)) issues.push('pii_in_reply');
  const urls = findUrls(reply);
  if (urls.some((u) => !linkAllowed(u, ctx.persona?.allowedLinks || []))) issues.push('disallowed_link');
  for (const kw of ctx.dmKeywords || []) {
    const k = normalize(kw);
    if (k && n.includes(k)) { issues.push('dm_keyword'); break; }
  }
  if (scriptMismatch(reply, { persona: ctx.persona, replyLanguage: ctx.replyLanguage, commentText: ctx.comment?.text })) issues.push('script_mismatch');
  if (tooSimilar(reply, ctx.recentReplies || [], cfg.similarityThreshold || 0.65)) issues.push('too_similar');
  const promise = unverifiedPromise(reply, ctx.persona?.verifiedFacts || []);
  if (promise) issues.push(promise);
  return { ok: issues.length === 0, issues };
}

/** 원댓글 언어 코드가 자동 허용 언어인지 — 「pt」 · 「es-MX」처럼 지역 표기만 다른 건 같은 언어로 본다 */
function commentLanguageAllowed(code, allowed = []) {
  const c = String(code || '').trim().toLowerCase();
  if (!c) return true;
  const base = c.split(/[-_]/)[0];
  return allowed.some((a) => { const x = String(a).toLowerCase(); return x === c || x.split('-')[0] === base; });
}

/** 두 위험 판정 중 더 높은 쪽(긴급 우선) */
function 더높은위험(cat, hard) {
  const hasCat = Boolean(cat && cat !== 'none');
  if (!hard) return { category: hasCat ? cat : 'uncertain', urgent: hasCat && URGENT_CATEGORIES.has(cat) };
  if (!hasCat || (hard.urgent && !URGENT_CATEGORIES.has(cat))) return { category: hard.category, urgent: hard.urgent === true };
  return { category: cat, urgent: URGENT_CATEGORIES.has(cat) || hard.urgent === true };
}

/**
 * 모델 출력 검증(POST 전 강제 통과) → { action: reply | escalate | hold | skip | retry, reason, category?, urgent?, replyText?, issues? }
 * ctx: { persona, allowedLanguages, comment, commentLanguage(독립 번역이 본 원댓글 언어), recentReplies, dmKeywords, config }
 * 2중 강제 에스컬레이션 검사는 시청자 댓글의 번역(commentKo)에만 건다 — 모델의 설명(reasonKo)은 「환불 문의가 아닌 단순 응원」처럼
 * 부정문을 담으므로 보지 않는다(CB3).
 */
function validateReplyOutput(output, ctx = {}) {
  if (!output || typeof output !== 'object') return { action: 'hold', reason: 'invalid_output' };
  const decision = String(output.decision || '');
  const minConfidence = ctx.config?.minConfidence ?? 0.8;
  const category = String(output.escalationCategory || '').trim();
  const hasCat = Boolean(category && category !== 'none');
  const hardKo = detectHardEscalation(output.commentKo);
  const 사람판단 = (reason) => ({ action: 'escalate', reason, ...더높은위험(category, hardKo) });
  if (decision === 'escalate') return 사람판단('model_escalate');
  // skip이라도 모델이 위험 분류를 달았거나 번역에 위험 낱말이 있으면 사람에게(GB8)
  if (decision === 'skip') return hasCat || hardKo ? 사람판단(hardKo && !hasCat ? `translated_${hardKo.reason}` : 'model_skip_flagged') : { action: 'skip', reason: 'model_skip' };
  if (decision !== 'reply') return { action: 'hold', reason: 'invalid_decision' };
  if (hasCat) return 사람판단('model_category');
  if (hardKo) return { action: 'escalate', reason: `translated_${hardKo.reason}`, category: hardKo.category, urgent: hardKo.urgent };
  // 형식 검증 — replyText는 문자열(또는 없음), confidence는 0~1 유한 수만(GB10)
  if (output.replyText != null && typeof output.replyText !== 'string') return { action: 'hold', reason: 'invalid_output' };
  const confidence = output.confidence;
  const replyText = String(output.replyText || '');
  if (!(typeof confidence === 'number' && Number.isFinite(confidence) && confidence >= 0 && confidence <= 1)) return { action: 'hold', reason: 'low_confidence', replyText };
  // 위험 · 곤란 분류가 없는 일상 댓글의 확신 부족("Aww", "Harine" 같은 짧은 감탄)은 자동 게시하지 않되 워크스페이스 초안(hold)으로만 두고 텔레그램 소음을 내지 않는다.
  if (!Number.isFinite(confidence) || confidence < minConfidence) return { action: 'hold', reason: 'low_confidence', replyText };
  const allowed = ctx.allowedLanguages || [];
  const persona = ctx.persona;
  if (!persona?.autoEnabled || !allowed.includes(persona?.language)) return { action: 'hold', reason: 'unverified_language', replyText };
  // 원댓글이 자동 허용 언어 밖(러시아어 · 네팔어 · 태국어 …)이면 모델이 한국어 · 영어로 답했어도 자동 게시하지 않는다(GB6)
  const commentLangs = [output.detectedLanguage, ctx.commentLanguage].filter((x) => x && String(x).trim());
  if (commentLangs.some((x) => !commentLanguageAllowed(x, allowed)) || guessLanguage(ctx.comment?.text) === 'other') {
    return { action: 'hold', reason: 'unverified_comment_language', replyText };
  }
  const lang = output.replyLanguage || persona?.language;
  if (lang && !allowed.includes(lang)) return { action: 'hold', reason: 'unverified_language', replyText };
  // 답글 언어는 이 페르소나가 쓰는 언어여야 한다(yuhobuilds에 es, lab-mx에 pt-BR 금지, CB5)
  const personaLangs = Array.isArray(persona.replyLanguages) && persona.replyLanguages.length ? persona.replyLanguages : [persona.language];
  if (lang && !personaLangs.includes(lang)) return { action: 'retry', reason: 'quality', issues: ['reply_language_mismatch'], replyText };
  const q = checkReplyQuality(output.replyText, { ...ctx, replyLanguage: lang });
  if (!q.ok) return { action: 'retry', reason: 'quality', issues: q.issues, replyText };
  return { action: 'reply', reason: 'ok', replyText: replyText.trim() };
}

module.exports = {
  normalize, maskPii, hasPii, PII_MASK, detectHardEscalation, URGENT_CATEGORIES, isSpam,
  postKeyOf, loadDmCampaignIndex, extractCaptionDmKeywords, dmKeywordsFor, isDmOwnedComment,
  isSelfComment, alreadyAnswered, alreadyTriaged, preFilterComment, commentLanguageAllowed,
  SLOP_PHRASES, guessLanguage, scriptMismatch, jaccard, tooSimilar, linkAllowed, unverifiedPromise, normalizeMoney, findUrls, checkReplyQuality, validateReplyOutput,
};
