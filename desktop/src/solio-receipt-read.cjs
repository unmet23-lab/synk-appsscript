'use strict';
// 종이 영수증 읽기(2026-12-24). 글자 인식이 준 낱말과 그 자리에서 날짜, 가게, 사업자번호, 합계, 부가세, 면세 금액, 승인번호, 무엇으로 냈는지를 뽑는다. 그림과 파일, 장부는 모른다.
// 한 사진을 크기와 손질을 달리해 여러 번 읽은 것(looks)을 받는다. 같은 값이 거듭 나왔는지와 금액끼리 맞는지로 확실한 것(sure)과 여쭐 것을 나눈다. 확실하지 않은 값도 버리지 않고 칸에 채워 보인다.
// look: {words: [[글, 왼쪽, 위, 너비, 높이, 인식기가 묶은 줄의 번호]]}

const pad = n => String(n).padStart(2, '0');
const flat = s => String(s || '').normalize('NFKC').replace(/[‐‑‒–—―−ㅡ]/g, '-').replace(/[•·ㆍ∙●]/g, '*').replace(/[：;]/g, ':').replace(/[₩￦]/g, '₩').replace(/\s+/g, ' ').trim();

/* ── 줄 세우기 ── */
/* 인식기는 왼쪽의 「합계」와 오른쪽 끝의 금액을 다른 줄로 가른다. 낱말의 자리로 종이의 줄을 다시 세운다.
   종이는 조금 기울고 휘어 찍힌다. 인식기가 한 줄로 묶은 낱말들이 스스로 말하는 기울기를 길잡이로 삼고, 그 둘레에서 이름표와 값이 가장 가지런히 모이는 기울기를 찾는다.
   길잡이가 없으면 한 줄씩 밀린 자리도 똑같이 가지런해 보인다 */
const median = list => { const l = [...list].sort((a, b) => a - b); return l.length ? l[l.length >> 1] : 0; };
const mid = w => w.x + w.w / 2, sum = (list, f) => list.reduce((a, x) => a + f(x), 0);
/* 위에서 아래로 천천히 바뀌는 기울기 a + b·t(t는 맨 위 -1, 맨 아래 1) */
function tiltOf(lines, parts, size, at) {
  const told = [];
  for (const list of lines) {
    const l = list.filter(w => w.h > size * .5), x = sum(l, w => mid(w) * w.w) / (sum(l, w => w.w) || 1), y = sum(l, w => (w.y + w.h / 2) * w.w) / (sum(l, w => w.w) || 1), xx = sum(l, w => w.w * (mid(w) - x) ** 2), wide = l.length > 1 ? Math.max(...l.map(w => w.x + w.w)) - Math.min(...l.map(w => w.x)) : 0;
    if (wide > size * 4) told.push({t: at(y), k: sum(l, w => w.w * (mid(w) - x) * (w.y + w.h / 2 - y)) / xx, w: Math.min(wide, size * 20)});
  }
  // 한 줄일 수 있는 두 칸(서로 겹치지 않는 칸)이 얼마나 가까이 모이는지를 센다. 넓은 칸이라고 더 치지 않는다. 더 치면 줄이 적은 영수증에서 한 줄 밀린 자리가 이긴다
  const near = size * .5, pairs = []; for (const [i, p] of parts.entries()) for (const q of parts.slice(i + 1)) if (Math.min(p.r, q.r) - Math.max(p.x, q.x) < size * .4 && Math.abs(p.y - q.y) < Math.abs(p.mid - q.mid) * .11 + near) pairs.push([p.y - q.y, p.mid - q.mid, (p.t + q.t) / 2]);
  // 길잡이가 없으면 바로 선 쪽으로 더 당긴다
  const all = sum(told, x => x.w) || 1, pull = told.length ? .1 : .3; let best = {a: 0, b: 0, n: -Infinity};
  for (let i = -28; i <= 28; i++) for (let j = -8; j <= 8; j++) {
    const a = i / 400, b = j / 200; let n = 0; for (const [y, x, t] of pairs) { const d = Math.abs(y - x * (a + b * t)); if (d < near) n += 1 - d / near; }
    n = n * 2 / parts.length - .5 * sum(told, x => x.w * Math.min(1, Math.abs(a + b * x.t - x.k) / .03)) / all - pull * (Math.abs(a) / .07 + Math.abs(b) / .04);
    if (n > best.n) best = {a, b, n};
  }
  return best;
}
/* → 줄마다 {text, h, y, cells: [{text, x, r, h}]}. 위에서 아래로, 칸은 왼쪽에서 오른쪽으로 */
function rowsOf(words) {
  const by = new Map();
  for (const [t, x, y, w, h, line] of words) { const text = flat(t); if (!text || !(w > 0) || !(h > 0)) continue; const l = by.get(line); if (l) l.push({text, x, y, w, h}); else by.set(line, [{text, x, y, w, h}]); }
  const lines = [...by.values()], size = median(lines.flat().map(w => w.h)) || 1, parts = [];
  for (const list of lines) {
    list.sort((a, b) => a.x - b.x);
    // 인식기가 한 줄로 묶었어도 사이가 넓게 벌어졌으면 다른 칸이다
    let cur = null;
    for (const w of list) { if (cur && w.x - cur.r < size * 2.2) { cur.words.push(w); cur.r = Math.max(cur.r, w.x + w.w); } else parts.push(cur = {words: [w], x: w.x, r: w.x + w.w}); }
  }
  if (!parts.length) return [];
  const left = Math.min(...parts.map(p => p.x)), center = (left + Math.max(...parts.map(p => p.r))) / 2;
  // 「-」나 「.」처럼 납작한 글자는 높이와 자리가 줄과 어긋난다
  for (const p of parts) { const tall = p.words.filter(w => w.h > size * .5), l = tall.length ? tall : p.words; p.h = median(l.map(w => w.h)); p.y = sum(l, w => (w.y + w.h / 2) * w.w) / sum(l, w => w.w); p.w = p.r - p.x; p.mid = (p.x + p.r) / 2 - center; p.text = p.words.map(w => w.text).join(' '); }
  const top = Math.min(...parts.map(p => p.y)), tall = Math.max(1, Math.max(...parts.map(p => p.y)) - top), at = y => (y - top) / tall * 2 - 1;
  for (const p of parts) p.t = at(p.y);
  const {a, b} = tiltOf(lines, parts, size, at); for (const p of parts) { p.at = p.y - p.mid * (a + b * p.t); p.row = [p]; }
  // 가까운 짝부터 한 줄로 묶는다. 같은 자리에 이미 다른 칸이 있으면 다른 줄이다
  const pairs = []; for (const [i, p] of parts.entries()) for (const q of parts.slice(i + 1)) { const d = Math.abs(p.at - q.at); if (d < Math.min(Math.max(p.h, size * .7), Math.max(q.h, size * .7)) * .6) pairs.push([d, p, q]); }
  for (const [, p, q] of pairs.sort((x, y) => x[0] - y[0])) if (p.row !== q.row && !p.row.some(c => q.row.some(d => Math.min(c.r, d.r) - Math.max(c.x, d.x) > size * .4))) { const row = p.row.concat(q.row); for (const c of row) c.row = row; }
  return [...new Set(parts.map(p => p.row))].map(row => { const cells = row.sort((x, y) => x.x - y.x).map(({text, x, r, h}) => ({text, x, r, h})); return {text: cells.map(c => c.text).join('  '), h: Math.max(...cells.map(c => c.h)), y: sum(row, c => c.at * c.w) / sum(row, c => c.w), cells}; }).sort((x, y) => x.y - y.y);
}

/* ── 숫자 ── */
/* 인식기가 숫자 대신 자주 적는 글자. 숫자가 더 많은 토막에서만 고쳐 읽고, 고친 값은 확실한 것으로 치지 않는다 */
const DIGIT = {O: '0', o: '0', Q: '0', D: '0', '○': '0', '〇': '0', l: '1', I: '1', '|': '1', '!': '1', i: '1', ']': '1', '[': '1', Z: '2', z: '2', S: '5', s: '5', b: '6', T: '7', B: '8', g: '8', q: '9', '이': '01', '기': '21', '예': '04'};
const mend = s => [...s].map(c => DIGIT[c] ?? c).join('');
/* 숫자로 볼 수 있게 고친 글. fixed: 고친 것이 있는가 */
function digits(s) {
  const n = (s.match(/\d/g) || []).length, odd = (s.match(/[OoQD○〇lI|!i[\]ZzSsbTBgq이기예]/g) || []).length;
  return odd && n >= odd && !/[가-힣a-zA-Z]/.test(mend(s).replace(/[원년월일]/g, '')) ? {text: mend(s), fixed: true} : {text: s, fixed: false};
}
const DATE = /(?<![\d*])(20\d\d|\d\d)\s?(?:[-./*]|년)\s?(1[0-2]|0?[1-9])\s?(?:[-./*]|월)\s?(3[01]|[12]\d|0?[1-9])(?!\d)\s?일?/, TIME = /(?<!\d)([01]?\d|2[0-3])\s?:\s?([0-5]\d)(?:\s?:\s?([0-5]\d))?(?!\d)/;
const PHONE = /(?<!\d)(?:0\d{1,2}|1[5-9]\d\d)\s?[-)]\s?\d{3,4}(?:\s?-\s?\d{4})?(?!\d)/g, MASKED = /[\d*]{4}[\s-]?[\d*]{4}[\s-]?[\d*]{4}[\s-]?[\d*]{3,4}/g, HIDDEN = /(?<![\d*-])(?:[\d*]{4}[\s-]?[\d*]{4}[\s-]?[\d*]{4}[\s-]?[\d*]{3,4}(?![\d*-])|\d{4}[\s-]?\d\d\*)/, SERIAL = /\d{8}\s?[-*.]\s?\d{8}/, BIZ = /(?<!\d)(\d{3})\s?[-*~_.]\s?(\d\d)\s?[-*~_.]\s?(\d{5})(?!\d)/;
const MONEY = /(?<![\d,.])([-△▲]?)\s?₩?\s?(\d{1,3}(?:\s?[,.]\s?\d{3})+|\d{1,3}(?: \d{3})+|\d{1,9})(?![\d%])(?!\s?[,.]\s?\d)\s?(원)?/g;
const every = (re, flags = 'g') => new RegExp(re.source, flags), DATES = every(DATE), TIMES = every(TIME), NUMBERS = every(BIZ);
/* 국세청이 쓰는 사업자등록번호의 확인 숫자. 한 글자라도 잘못 읽으면 거의 여기서 걸린다 */
function validNo(no) {
  if (!/^\d{10}$/.test(no) || /^0{3}/.test(no)) return false;
  const d = [...no].map(Number), s = [1, 3, 7, 1, 3, 7, 1, 3, 5].reduce((a, w, i) => a + w * d[i], 0) + Math.floor(d[8] * 5 / 10);
  return (10 - s % 10) % 10 === d[9];
}
/* 부가세가 맞는 금액인가. 물건마다 버린 끝수가 모여 몇 원까지 어긋난다 */
const taxNear = (vat, base) => Math.abs(vat - base / 11) <= Math.max(3, Math.min(30, base / 20000));
/* 숫자로 시작해 쉼표마다 세 자리씩 끊긴 것은 금액이다. 「3O,OOO」처럼 0이 모두 글자로 읽혔어도 되찾는다 */
const LIMIT = /^\s?(?:이상|이하|미만|초과|부터|까지|마다|씩|당(?![가-힣]))/;
const ZEROS = /(?<![\w,.])\d[\dOo]{0,2}(?:[,.][\dOo]{3})+(?![\dOo])/g;
/* 한 칸에 적힌 금액들과 저마다 바로 앞에 적힌 글(own). 날짜, 전화번호, 카드번호, 「A4」「18L」 같은 물건 이름의 숫자는 뺀다.
   shut: 「33,000-」이나 「(33,000)」으로 닫은 금액. 손글씨에서는 금액 뒤에 다른 숫자를 못 적게 닫은 것이고, 단말기에서는 음수다.
   loose: 「합계 - 50,000원」처럼 줄표가 금액에서 떨어져 섰는가. 음수인지, 이름표와 금액을 이은 줄인지 모른다. 「합계 ------ 50,000」은 이은 줄이다. upto: 「30,000원 이상」처럼 조건으로 적은 금액인가 */
function moneyIn(cell) {
  const bare = cell.text.replace(/-(?:\s?-)+/g, ' ').replace(MASKED, ' ').replace(NUMBERS, ' ').replace(PHONE, ' ').replace(DATES, ' ').replace(TIMES, ' ');
  const out = []; let own = '';
  for (const piece of bare.split(/(?<=[가-힣a-zA-Z)\]:])\s+(?=[-△▲₩\dOoIl|g])|\s{2,}/)) {
    const tied = piece.replace(/(?<=[\dOo])\s?[,.]\s?(?=[\dOo]{3})/g, ','), whole = tied.replace(ZEROS, m => m.replace(/[Oo]/g, '0')), {text, fixed: odd} = digits(whole), fixed = odd || whole !== tied; let from = 0;
    for (const m of text.matchAll(MONEY)) {
      const v = Number(m[2].replace(/\D/g, '')), before = text[m.index - 1] || '', after = text.slice(m.index + m[0].length);
      if (/[a-zA-Z#№*/]/.test(before) || (before === ':' && !m[3] && !/[,.]/.test(m[2])) || (!m[3] && /^\s?(?:[a-zA-Z]|개|장|매|입|번|호|층|동|월|일|년|분|시|건)/.test(after)) || !Number.isSafeInteger(v) || v > 1e9) continue;
      out.push({v: m[1] ? -v : v, loose: !!m[1] && /^\D\s/.test(m[0]), upto: LIMIT.test(after), split: /[,. ]/.test(m[2]) || !!m[3], wide: !/[,.]/.test(m[2]) && !m[3], fixed, shut: /^\s?-(?!\s?\d)/.test(after) || (before === '(' && /^\s?\)/.test(after)), own: own + text.slice(from, m.index)}); own = ''; from = m.index + m[0].length;
    }
    own += text.slice(from) + ' ';
  }
  return out;
}

/* ── 이름표 ── */
/* 글자 인식은 「승인」을 「송인」으로, 「가맹점」을 「가명점」으로 읽는다. 자모로 풀어 견줘 조금 틀린 이름표도 알아본다 */
const PARTS = new Map(), jamo = s => { let v = PARTS.get(s); if (!v) { if (PARTS.size > 4000) PARTS.clear(); PARTS.set(s, v = [...s.normalize('NFD')]); } return v; };
function alike(a, b) {
  const x = jamo(a), y = jamo(b); if (Math.abs(x.length - y.length) > Math.max(x.length, y.length) * .4) return 0;
  let prev = Array.from({length: y.length + 1}, (_, i) => i);
  for (let i = 1; i <= x.length; i++) { const cur = [i]; for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)); prev = cur; }
  return 1 - prev[y.length] / Math.max(x.length, y.length, 1);
}
/* 글자에 든 자모를 서른한 칸에 접은 것과 자모의 수. 한쪽에만 있는 자모는 저마다 적어도 한 번은 고쳐야 하니, 그 수만 보고도 닮을 수 없는 짝을 하나하나 맞춰 보지 않고 거른다. 글이 빽빽한 종이에서도 앱을 붙잡지 않게 한다 */
const FOLDS = new Map(), fold = c => { let f = FOLDS.get(c); if (!f) { if (FOLDS.size > 4000) FOLDS.clear(); const l = [...c.normalize('NFD')]; FOLDS.set(c, f = {m: l.reduce((m, x) => m | 1 << x.codePointAt(0) % 31, 0), n: l.length}); } return f; };
const bits = v => { v -= v >>> 1 & 0x55555555; v = (v & 0x33333333) + (v >>> 2 & 0x33333333); return Math.imul(v + (v >>> 4) & 0x0f0f0f0f, 0x01010101) >>> 24; };
const letters = s => s.replace(/[^가-힣a-zA-Z]/g, '');
/* 글에서 글자만 남긴 것(t)과 그 글자마다의 표(f). 한 줄을 낱말을 바꿔 가며 수십 번 찾는다 */
const SPELT = new Map(), spelt = text => { let s = SPELT.get(text); if (!s) { if (SPELT.size > 4000) SPELT.clear(); const t = letters(text); SPELT.set(text, s = {t, f: Array.from(t, fold)}); } return s; };
/* 글의 i번째부터가 이 낱말을 닮았는가 */
function fits(t, f, i, word, near) {
  const w = spelt(word).f; let m = 0, n = 0, wm = 0, wn = 0; for (let k = 0; k < w.length; k++) { const a = f[i + k], b = w[k]; m |= a.m; n += a.n; wm |= b.m; wn += b.n; }
  const most = Math.max(n, wn) * (1 - near) + 1e-6; return bits(m & ~wm) <= most && bits(wm & ~m) <= most && alike(t.slice(i, i + word.length), word) >= near;
}
/* 줄에 이 낱말이 있는가. 한 글자쯤 틀려도 알아본다 */
const spot = (text, word, near = .8) => { const {t, f} = spelt(text); for (let i = 0; i + word.length <= t.length; i++) if (fits(t, f, i, word, near)) return true; return false; };
/* 줄에서 아는 낱말을 빼고 남는 글. 숫자와 부호는 보지 않는다. 「지출증빙」이 적혔어도 「지출증빙용 현금영수증은 카운터에서」처럼 모르는 말이 남으면, 그렇게 끊었다는 말이 아니라 안내일 수 있다. 세 글자가 넘는 낱말은 한 글자쯤 틀려도 알아본다 */
function left(text, words) {
  let {t, f} = spelt(text);
  for (const w of words) for (let i = 0; i + w.length <= t.length; i++) if (w.length < 3 ? t.startsWith(w, i) : fits(t, f, i, w, .8) && !t.slice(i, i + w.length).includes('|')) { t = `${t.slice(0, i)}|${t.slice(i + w.length)}`; f = [...f.slice(0, i), fold('|'), ...f.slice(i + w.length)]; }
  return t.replace(/\|/g, '');
}
const longest = s => s.split(' ').sort((a, b) => b.length - a.length);
/* 줄 앞머리가 이 이름표들 가운데 하나면 그 뒤의 글. 「상   호」처럼 벌어진 것도 이어서 본다. 이름표에 글이 바로 붙었으면 똑같이 읽힌 것만 믿는다 → {rest, s} */
function headed(text, names, near = .74) {
  let best = null;
  for (const name of names) for (const n of [name.length, name.length - 1, name.length + 1]) {
    let i = 0, k = 0, head = ''; while (i < text.length && k < n) { if (/[가-힣a-zA-Z]/.test(text[i])) { head += text[i]; k++; } i++; }
    if (k < n || n < 2 || /\d/.test(text.slice(0, i))) continue;
    const next = text[i] || '', s = alike(head, name) - (/[가-힣]/.test(next) ? .2 : 0); if (s >= near && (!best || s > best.s + 1e-9 || (s > best.s - 1e-9 && name.length > best.name.length))) best = {rest: text.slice(i).replace(/^[\s:.)\]]+/, ''), s, name};
  }
  return best;
}
/* 줄의 뜻을 바꾸지 않고 이름표를 꾸미기만 하는 말. 「할인 후 결제금액」은 할인이 아니라 결제금액이고 「합계(보증금포함)」은 합계다. 떼고 나서 이름표를 본다. 「할인금액」, 「할인 합계」, 「(면세)」, 금액이 든 괄호는 그대로 둔다 */
const OFFS = '(?:할\\s*인|쿠\\s*폰|에누리|절사|포\\s*인\\s*트|마일리지|적립금|상품권|보증금|봉사료|배송비|배달비|수수료|예약금|계약금|선금|선결제|부가\\s*세|VAT)', DRESS = [/\((?:[^()\d]|(?<!\d)\d{1,2}(?!\d))*(?:포함|제외|적용|차감|공제|반영|개월|할부)(?:[^()\d]|(?<!\d)\d{1,2}(?!\d))*\)/g, new RegExp(`${OFFS}(?:\\s*금액)?\\s*(?:사용|적용|차감|공제|제외|포함|반영|합산)?\\s*후(?=\\s*[가-힣])`, 'gi'), new RegExp(`${OFFS}\\s*(?:적용|차감|공제|제외|포함|반영)(?:\\s*(?:된|한))?(?=\\s*(?:총|최종|합|결제|받을|청구|금액|승인|실))`, 'gi'), /할부\s*(?:개월\s*)?:?\s*\d{1,2}(?!\d|\s?[,.]\s?\d)\s*(?:개월)?|(?<!\d)\d{1,2}\s*개월/g, /[전당]\s*월\s*(?:이\s*용\s*)?실\s*적(?:\s*(?:충\s*족|달\s*성|인\s*정|반\s*영|적\s*용))*/g];
const undress = s => DRESS.reduce((a, re) => a.replace(re, ' '), s);
/* 카드를 말하는 이름. 간편결제(「네이버페이」)와 「KB국민  45,000」처럼 카드사만 적은 것도 카드로 낸 돈이다. 「페이퍼타올」은 아니다 */
const BANKS = '신한|삼성|현대|롯데|KB\\s?국민|국민|비씨|BC|하나|외환|우리|NH\\s?농협|농협|씨티|카카오뱅크|토스뱅크|케이뱅크|IBK|기업|수협|광주|전북|제주|신협|우체국', CARDS = new RegExp(`(${BANKS})[\\s-]?(?:[카가]드|체크)`, 'i'), ABROAD = /(?<![a-z])(?:visa|master\s?card|amex|union\s?pay|jcb)(?![a-z])/i;
const EASY = /(?:네이버|카카오|토스|제로|애플|삼성|엘지|스마일|쿠팡|구글|서울|알리|위챗|쓱|SSG|LG|(?<![a-z])L)\s*페이(?!퍼|스|크|지)|페이코|간편\s*결제|(?<![a-z])(?:naver|kakao|toss|zero|apple|samsung|google|smile|ssg|ali|wechat|lg?)\s*pay(?![a-z])/i;
/* 낸 방법만 적은 줄. 「신용승인  45,000」, 「일시불  45,000」, 「승인  45,000」 */
const BYCARD = new RegExp(`^(?:IC\\s*)?(?:신용|체크|직불)?\\s*(?:승인|구매|일\\s*시\\s*불)?(?:\\s*(?:승인|결제))?$|^(?:${BANKS})$|^(?:card|credit)$`, 'i'), BYHAND = /^(?:총\s*)?(?:최종\s*)?(?:결제|납부|수납|지불|잔금|차액|나머지|현장\s*(?:결제|수납|납부)|계좌\s*이체|무통장\s*입금|입금)$/;
/* 이름표 → 갈래와 무게. 앞의 것부터 본다. 「면세합계」는 합계가 아니라 면세다. add: 물건값에 더해 받는 돈 */
const LABELS = [
  ['net', 2, /(?:합\s*계|금\s*액|총\s*액|^계)\s*(?:부가\s*세|VAT|세액)\s*(?:별도|제외|불포함|미포함)|(?:부가\s*세|VAT|세액)\s*(?:별도|제외|불포함|미포함)\s*(?:합\s*계|금\s*액|총\s*액)/i],
  ['add', 2, /배송\s*[비료]|배달\s*(?:비|료|팁)|택배\s*[비료]|퀵\s*(?:서비스|비|배송)|포장\s*비(?!닐)|운송\s*비|수수료|보증금|설치\s*비|출장\s*비/],
  ['skip', 1, /(?<![가-힣])(?:선|가)\s*(?:승인|결제)|거스름|잔돈|^change|받은\s*(?:돈|금액|현금)|내신|투입|예수금|포인트|마일리지|적립|상품권|캐[시쉬]백|잔액|누적|할인|쿠폰|에누리|절사|단가|수량|품목수|건수|할부|미수|사용가능|행사|(?<![가-힣])(?:예약금|계약금|선금|선입금|착수금|기\s*(?:납부|결제|수납))|점수|실적|한도|충전/i],
  ['tip', 2, /봉사료|팁/],
  ['free', 3, /면세|비과세|면\s*세/],
  ['vat', 3, /부가\s*(?:세|가치세)|부\s*가\s*세|세액|(?<![가-힣])세\s*금(?!\s*계)|VAT|V\.A\.T/i],
  ['vat', 2, /^가\s*세$/], // 띄어 쓴 「부 가 세」의 첫 글자를 놓치기도 한다
  ['net', 3, /공급\s*가(?!\s*맹)|과세|과\s*세|물품가액|SUB[\s-]?TOTAL/i],
  ['all', 3, /총\s*(?:합\s*계|액|금액|계|결제|지불|납부|수납|요금)|합\s*계|결제\s*(?:대상\s*)?금액|승인\s*금액|받을\s*(?:금액|돈)|청구\s*금액|거래\s*금액|카드\s*결제|공급대가|(?:영수|납부|수납)\s*금액|판매\s*총액|매출\s*(?:합계|금액)|이용\s*금액|(?<!SUB[\s-]?)TOTAL(?!\s*(?:QTY|ITEM|DISC|POINT|TAX))/i],
  ['all', 2, /판매\s*금액|실\s*결\s*제|현금\s*\(|지출\s*증빙|신용\s*카드|체크\s*카드|카드\s*승인|결제\s*액|금\s*액\s*$|^계$/],
  ['all', 1, /소\s*계|현금|카드|^cash$/i], ['all', 1, BYCARD], ['all', 1, BYHAND], ['all', 1, EASY], ['all', 1, ABROAD],
];
const NEARLY = [['vat', 3, ['부가세', '부가세액', '부가가치세']], ['net', 3, ['공급가액', '과세물품가액', '과세물품', '과세금액']], ['free', 3, ['면세물품가액', '면세물품', '면세금액', '면세합계']], ['all', 3, ['합계', '총합계', '합계금액', '결제금액', '승인금액', '결제대상금액', '받을금액', '공급대가총액']]];
function labelOf(line) {
  // 한 줄에 함께 적힌 「총수량 3」은 그 줄의 금액과 상관없다
  const text = undress(line.replace(/(?:부가\s*세|VAT)\s*포함/gi, ' ')).replace(/(?:총\s*)?(?:판매\s*)?(?:수\s*량|품목\s*수|건\s*수)\s*:?\s*\d{1,4}(?!\d|\s?[,.]\s?\d)\s*(?:개|건|점|EA)?/gi, ' '), bare = text.replace(/[-₩\d,.*:()[\]/%]+/g, ' ').replace(/\s+/g, ' ').trim(), word = letters(text);
  if (!word) return null;
  for (const [kind, weight, re] of LABELS) if (re.test(bare) || re.test(word)) return {kind, weight};
  if (word.length < 2 || word.length > 9) return null;
  let best = null; for (const [kind, weight, words] of NEARLY) for (const w of words) { const s = alike(word.replace(/원$/, ''), w); if (s >= .74 && (!best || s > best.s)) best = {kind, weight: weight - 1, s}; }
  return best;
}

/* ── 한 번 읽은 것에서 후보 모으기 ── */
/* 합계에서 빠지는 돈. cut: 깎아 준 것, use: 포인트나 상품권, 앞서 낸 예약금으로 낸 것(아직 안 낸 미수금도), cash: 현금으로 낸 것(나머지를 카드로 냈을 때). 쌓아 준 포인트와 남은 포인트는 빠지는 돈이 아니다. 「포 인 트」처럼 띄어 쓴 것도 본다 */
const tight = s => s.replace(/\s/g, '');
function offOf(line) {
  const t = tight(line); if (/예약금|계약금|선금|선결제|선입금|착수금|기(?:납부|결제|수납)|미수/.test(t)) return 'use'; if (/할인|쿠폰|에누리|절사|행사/.test(t)) return 'cut';
  if (/포인트|마일리지|적립금|상품권|캐[시쉬]백|충전금/.test(t)) return /사용(?!가능)|차감|결제/.test(t) || !/누적|잔여|잔액|잔고|가용|보유|예정|발생|가능|적립(?!금)/.test(t) ? 'use' : '';
  return /현금(?!영)|^cash(?!back)/i.test(t) ? 'cash' : '';
}
const LONE = new RegExp(`^[^가-힣a-zA-Z]*(?:${BANKS})[^가-힣a-zA-Z]*$`, 'i'), cardIn = line => { const t = tight(line); return (/카드|승인|신용|체크|일시불|직불/.test(t) || EASY.test(line) || ABROAD.test(line) || LONE.test(line)) && !/현금|계좌/.test(t); };
const paidIn = line => /결제|승인|카드|받을|청구|이용금액|영수금액|납부|수납|잔금|차액|나머지|이체|입금/.test(tight(line)) || cardIn(line);
/* 금액이 든 안내 문장. 「30,000원 이상 구매 시 주차 무료」. 「쿠폰할인  5,000」은 안내가 아니라 정말 깎은 것일 수 있어 따로 둔다. 합계나 낸 돈의 이름표가 붙은 금액은 줄에 이런 말이 섞였어도 안내가 아니다(「결제금액(전월실적 할인 적용)  45,000」) */
const TOLD = /이상|이하|미만|초과|구매\s*시|응모|당첨|절약|(?:이번|지난)\s*달|다음\s*(?:에|방문|구매|주문|번)|전월|당월|월간|연간|올해/, TALK = new RegExp(`${TOLD.source}|무료|증정|한도|[천만]\\s*원|행사|이벤트|까지|쿠폰`);
/* 줄 끝에 깎은 돈을 적은 줄. 「전월실적 할인  5,000」 */
const CUTS = /(?:할\s*인|쿠\s*폰|에누리|절사|행\s*사)(?:\s*금?\s*액)?\s*[:(]?\s*-?\s*₩?\s?\d[\d,.\s]*원?\s*\)?$/;
/* 낸 돈을 문장으로 적은 줄. 「45,000원이 결제되었습니다」 */
const SPENT = /\d\s*원?\s*[을이가]?\s*(?:정\s*히\s*)?(?:결\s*제|승\s*인|영\s*수|입\s*금|출\s*금|이\s*체|납\s*부|수\s*납|지\s*불)/;
/* 「쿠폰적용금액」은 쿠폰을 쓴 뒤의 금액이기도, 쿠폰으로 깎은 금액이기도 하다. 합계의 반도 안 되면 깎은 금액이다 */
const EITHER = new RegExp(`${OFFS}\\s*(?:적용|차감|공제|반영)\\s*(?:된|한)?\\s*금액`, 'i'), PAYS = /(?:결제|승인|청구|받을|카드)금?액|(?:신용|체크|신한|삼성|현대|롯데|국민|비씨|하나|우리|농협|씨티)카드|카드결제/;
/* 낸 돈의 이름표와 함께 적혀도 이번에 낸 돈이 아닌 것. 「누적 결제금액」, 「카드 결제한도」, 「가승인금액」 */
const HOLD = /누적|한도|잔액|단가|수량|건수|[선가](?:승인|결제)|거스름|잔돈|예수금|미수|예약금|계약금|선금|선입금|착수금|충전/;
/* 합계나 낸 돈의 이름표에 적히는 말. 여기 없는 말이 붙은 금액은 낸 돈이라고 확실히 말하지 않는다. 「합계(부가세 제외)」처럼 무엇을 뺐다고 적힌 것도 낸 돈이 아니다 */
const SUMS = longest('총합계금액 총합계 합계금액 공급대가총액 결제대상금액 총결제금액 최종결제금액 카드승인금액 신용카드금액 결제금액 승인금액 받을금액 청구금액 거래금액 이용금액 영수금액 납부금액 수납금액 판매금액 판매총액 매출금액 매출합계 신용카드 체크카드 카드결제 신용승인 일시불 현금영수증 지출증빙 사업자 소득공제 공급대가 계좌이체 무통장입금 간편결제 총액 합계 소계 금액 총 계 결제 승인 대상 최종 실제 실 받을 받으실 내실 낼 청구 거래 이용 영수 납부 수납 판매 매출 지불 구매 주문 상품 품목 물품 전체 요금 대금 대상 잔금 나머지 차액 현장 카드 신용 체크 직불 현금 전표 국세청 부가세포함 부가세 포함 할인 쿠폰 포인트 후 적용 사용 액 돈 원 수량 개 건 점 신한 삼성 현대 롯데 국민 비씨 하나 외환 우리 농협 씨티 카카오뱅크 토스뱅크 케이뱅크 네이버페이 카카오페이 토스페이 제로페이 삼성페이 애플페이 페이코 TOTAL AMOUNT PAID CASH CARD VISA MASTER AMEX JCB VAT IC KB NH BC IBK'), LESS = /제외|별도|미포함|불포함/;
const plainly = line => !LESS.test(tight(line)) && left(undress(line), SUMS).length < 2;
/* 금액: {v, split(쉼표나 원이 적혔는가), kind, weight, big(글자가 큰 정도), off(합계에서 빠지는 까닭), carded(카드로 낸 금액인가), paid(낸 돈이라고 적혔는가), aside(물건을 적은 표나 안내 문장에 든 금액), talk(안내 문장이 분명한가), hand(in 받은 돈, out 거스른 돈, save 쌓였거나 남은 포인트), plain(이름표를 모두 알아들었는가), shut(moneyIn), vague(합계 줄의 어느 금액이 합계인지 모름)}. 이름표는 같은 줄에 있거나, 줄에 이름표만 있고 금액이 없으면 바로 아랫줄의 금액이 그 값이다.
   한 줄에 「과세 10,000  부가세 1,000」처럼 여럿이 서면 저마다 제 이름표를 준다.
   거래명세서의 맨 아랫줄은 「합계  60,000  6,000」이다. 끝의 금액이 그 앞 금액의 10분의 1이면 공급가액과 세액이고, 합계는 둘을 더한 것이다. 11분의 1이면 앞의 것이 합계다.
   세금계산서와 온라인 카드 전표는 「공급가액  세액」을 나란히 적고 아랫줄에 금액을 칸 맞춰 적는다(headsOf). 부가세 칸이 있는 표만 본다. 물건마다 적는 표는 첫 물건값이 합계로 보여 뺀다 */
const ITEMS = /품\s*[명목]|상\s*품|규\s*격|수\s*량|단\s*가|메\s*뉴|적\s*요/, middle = c => (c.x + c.r) / 2;
const headsOf = row => { const l = row.cells.map(c => ({label: labelOf(c.text), text: c.text, x: c.x, r: c.r})); return !ITEMS.test(row.text) && l.filter(h => h.label).length > 1 && l.some(h => h.label?.kind === 'vat') ? l : null; };
/* 아랫줄의 금액마다 제 이름표. 금액과 이름표의 수가 같으면 차례대로, 아니면 가장 가까운 칸이다. 한 칸에 둘이 들면 모르는 것이다.
   「과세」「면세」「합계」가 줄로 선 표에서는 두 이름표가 만나는 자리를 본다. 과세 줄의 합계는 과세한 것만의 합계이고, 합계 줄의 공급가액에는 면세가 섞여 있다 */
function underOf(heads, all, row) {
  const told = heads.filter(h => h.label), got = all.length === told.length ? told : all.map(m => heads.reduce((a, h) => (Math.abs(middle(h) - middle(m)) < Math.abs(middle(a) - middle(m)) ? h : a))); if (new Set(got).size < got.length) return null;
  const at = {net: k => k === 'net' || k === 'vat', all: k => k !== 'net', free: k => k !== 'vat'};
  return got.map(({label, text}) => ({text, label: !row || !label ? label : !at[row.kind](label.kind) ? null : row.kind === 'free' ? row : label}));
}
const UNREAD = new WeakMap(); // 「결제금액」이나 「할인」이라고만 읽히고 금액을 못 읽은 줄
/* 부가세를 더하지 않은 금액이라는 말. 합계와 다른 줄에 적혀 있기도 하다. 부가세를 더한 합계가 따로 서지 않았으면 그 합계는 낸 돈이 아니다. 「부가세 포함, 배송비 별도」는 아니다 */
const TAXOUT = /(?:부\s*가\s*(?:가\s*치\s*)?세|VAT|V\.A\.T|세\s*액|세\s*금(?!\s*계\s*산)|(?<![a-z])TAX(?![a-z]))(?:(?:(?!포\s*함).){0,8}?(?:별\s*도|제\s*외|미\s*포\s*함|불\s*포\s*함|추\s*가|excl|not\s*incl)|[가이는은]?\s*포\s*함[가-힣\s]{0,8}?(?:않|안\s*[됨되함]))|excl\w*\.?\s*(?:of\s*)?(?:vat|tax)/i, TAXLESS = new WeakSet();
function moneyOf(rows) {
  const out = [], unread = [], size = median(rows.map(r => r.h)); let hang = null, table = null, items = false; UNREAD.set(out, unread);
  const add = (m, i, label, text, more) => { const said = undress(text || ''), both = label?.kind === 'skip' && m.v > 0 && offOf(said) !== 'use' && !HOLD.test(tight(said)) && PAYS.test(tight(said)); if (both) label = {kind: 'all', weight: 2}; out.push({v: m.v, fixed: m.fixed, split: m.split, kind: label?.kind || '', weight: label?.weight || 0, big: m.h / (size || 1), row: i, off: !label || both ? '' : label.kind === 'add' ? (m.v < 0 ? 'cut' : '') : offOf(said) || (label.kind === 'skip' && m.v < 0 ? 'cut' : ''), carded: !!label && cardIn(said), paid: !!label && paidIn(said), shut: !!m.shut, loose: !!m.loose, aside: items || m.wide || (m.v >= 0 && (TALK.test(rows[i].text) || (ABOUT.test(rows[i].text) && !SPENT.test(rows[i].text)))), talk: m.v >= 0 && (m.upto || (TOLD.test(rows[i].text) && !CUTS.test(rows[i].text) && label?.kind !== 'all')), called: !label && letters(text || '').length > 1, nil: !m.v && label?.kind === 'all' && label.weight > 1 && !offOf(said) && plainly(text || '') && !/받[을으]|낼|내실|남은|하실|할(?!인)/.test(tight(said)), saved: /포인트|마일리지|적립금|캐[시쉬]백/.test(tight(said)), plain: !!label && plainly(text || ''), hand: /거스름|잔돈|^change/i.test(tight(said)) ? 'out' : /받은(?:돈|금액|현금)|내신|투입|예수금/.test(tight(said)) ? 'in' : /포인트|마일리지|적립/.test(tight(said)) && !offOf(said) ? 'save' : '', ...(both ? {either: offOf(said) || 'none'} : label && EITHER.test(text) ? {either: offOf(text) || 'cut'} : {}), ...more}); };
  if (rows.some(r => TAXOUT.test(r.text))) TAXLESS.add(out);
  for (const [i, row] of rows.entries()) {
    const all = row.cells.flatMap(c => moneyIn(c).map(m => ({...m, x: c.x, r: c.r, h: c.h, label: labelOf(m.own)}))), split = all.filter(m => m.split), label = labelOf(row.text), coded = /번\s*호|\*\s?\*/.test(row.text);
    if (!all.length && row.text.split(ITEMS).length > 2) items = true; else if (label && label.kind !== 'skip' && (label.kind !== 'all' || label.weight > 1)) items = false;
    // 휘어 찍히면 머리글과 금액 사이에 옆 칸의 글이 한 줄 낀다
    const near = !!table && i - table.i < 3, under = all.length > 1 && near && (label ? ['net', 'free', 'all'].includes(label.kind) : table.first) ? underOf(table.heads, all, label) : null, heads = all.length ? null : headsOf(row);
    table = under ? {i, heads: table.heads} : heads ? {i, heads, first: true} : near && !all.length && !label ? table : null;
    if (under) { for (const [k, m] of all.entries()) add(m, i, under[k].label, under[k].text, under[k].label ? {} : {aside: true}); hang = null; continue; }
    // 이름표가 있는 줄은 쉼표 없는 「0」도 금액이다. 이름표가 없는 줄과 카드번호, 승인번호를 적은 줄에서는 쉼표나 원이 적힌 것만 본다
    const pick = l => { const s = l.filter(m => m.split); return s.length ? s : l.slice(-1); }, groups = [];
    // 두 장을 나란히 찍으면 「합계  11,000  합계  22,000」처럼 같은 이름표가 한 줄에 둘 선다
    if (!coded && all.filter(m => m.label).length > 1) { for (const m of all) { if (m.label || !groups.length) groups.push({label: m.label, text: m.own, all: []}); groups.at(-1).all.push(m); } hang = null; for (const g of groups) { const list = g.label ? pick(g.all) : g.all.filter(m => m.split); for (const m of list) add(m, i, m === list.at(-1) ? g.label : null, g.text); } continue; }
    const list = label && !coded ? pick(all) : split, held = !label && hang && hang.i === i - 1 && list.length === 1 && row.cells.length === 1 ? hang : null, [y, z] = list.slice(-2).map(m => Math.abs(m.v));
    if (label?.kind === 'all' && z < y) {
      const [a, b] = list.slice(-2), whole = !z || taxNear(z, y), pair = !whole && taxNear(z, y + z);
      for (const m of list.slice(0, -2)) add(m, i, null, row.text);
      add(a, i, pair ? {kind: 'net', weight: 3} : label, row.text, pair || whole ? {} : {vague: true}); add(b, i, pair || (whole && z) ? {kind: 'vat', weight: 3} : null, row.text);
      if (pair) add({...a, v: a.v + b.v, fixed: a.fixed || b.fixed}, i, label, row.text);
    } else for (const m of list) add(m, i, m === list.at(-1) ? label || held?.label : null, held ? held.text : row.text);
    if (hang && !held && !/별\s*도|무\s*료|포\s*함|착\s*불/.test(hang.text) && (hang.label.kind === 'add' || (hang.label.kind === 'all' && hang.label.weight > 2 && !cardIn(hang.text)))) unread.push(hang.i); if (!all.length && label?.kind === 'skip' && offOf(row.text) === 'cut' && !ABOUT.test(row.text)) unread.push(i); hang = label && label.kind !== 'skip' && !list.length ? {label, i, text: row.text} : null;
  }
  const most = Math.max(0, ...out.filter(m => m.kind === 'all' && m.weight > 1 && !m.either).map(m => Math.abs(m.v)));
  for (const m of out) if (m.either && Math.abs(m.v) * 2 < most) Object.assign(m, {kind: 'skip', weight: 1, off: m.either === 'none' ? '' : m.either, carded: false, paid: false});
  return out;
}
/* 날짜. 「2026년 10월 기일」처럼 숫자를 글자로 읽은 것도 토막마다 고쳐 본다 */
const LOOSE = /(?<![\dOoIl|*])([\dOoIl|]{4}|[\dOoIl|]{2})\s{0,2}(?:[-./*]|년)\s{0,2}([\dOoIl|]{1,2})\s{0,2}(?:[-./*]|월|원(?=\s{0,2}\d\d?\s?일))\s{0,2}([\dOoIl|기이]{1,2})(?![\dOoIl|])\s{0,2}일?/g;
const DAY_WORD = /일\s*시|일\s*자|날\s*짜|판매일|거래일|승인일|작성|구매|결제일|발행일/, NOT_DAY = /(?<!진\s*료\s*)기\s*간|(?<![a-z])(?:ver|version|lot|v)[\s.:]*\d|까지|행사|기한|교환|환불|소비|제조|만료|이내|가능|마감|생산|유통|보증|배송|도착|소멸|만기|납기/i, PAID = /승인|거래|결제|판매|매출/;
/* 물린 전표에는 처음 산 날도 적힌다. 장부에는 물린 날로 선다. 다시 뽑은 날과 카드값이 나가는 날도 산 날이 아니다 */
const FIRST = /(?<![가-힣\d,]\s{0,3})원\s*(?:거\s*래|승\s*인|매\s*출|결\s*제|판\s*매)|최\s*초|당\s*초|재\s*(?:발\s*[행급]|출\s*력|인\s*쇄)|(?:출\s*력|인\s*쇄)\s*(?:일|시)|직\s*전\s*거\s*래|쿠\s*폰|카\s*드\s*결\s*제\s*일(?!\s*[시자])|예\s*정\s*일/;
/* 날 앞에 붙은 이름이 산 날을 말하는가. 1 산 날이다, 0 산 날일 수 있다(「이용일시」), -1 모르는 날이다(「픽업일시」, 「입금일자」, 「그랜드오픈 2026.11.01」). timed: 계산대가 찍은 것처럼 시각이 붙었는가. 시각이 붙었어도 「픽업 2026-12-20 18:00」처럼 모르는 말이 앞에 섰으면 산 날인지 모른다. 한 글자쯤 틀려도 알아본다 */
const DAYS = longest('신용승인 카드승인 매출전표 영수증 취소 반품 환불 승인 거래 판매 결제 매출 발행 작성 구매 구입 주문 영수 영업 계산 수납 납부 출고 납품 공급 발급 처리 접수 카드 현금 전표 등록 출차 하차 진료기간 진료 정상 신용 일시 일자 날짜 시각 시간 매장 테이블 계산대 포스'), MAYBE = /^(?:이용|사용|방문|진료|입장|탑승|승차|입차)$/;
/* 날 뒤에 붙어도 산 날이라는 뜻을 바꾸지 않는 말 */
const BESIDE = longest([...DAYS, '월요일 화요일 수요일 목요일 금요일 토요일 일요일 요일 오전 오후 담당자 담당 계산원 판매원 직원 점원 캐셔 매니저 점장 번호 인원 객수 점포 승인번호 카드번호 거래번호 전표번호 영수번호 가맹점번호 단말기번호 단말기 가맹점 신용카드 체크카드 일시불 할부 체크 고객용 가맹점용 보관용 합계 금액 전화 사업자 해당없음 완료 감사합니다'].join(' '));
const WHEN = /^(?:date|time|datetime|kst|am|pm|(?:mon|tues?|wed|wednes|thu|thurs?|fri|satu?r?|sun)(?:day)?|pos|no|tid|sid|tel|fax|com|net|kr|co|sales?|sold|trans|transaction|trx|order(?:ed)?|paid|pay|payment|purchased?|reg|register|receipt|bill|invoice|issued?|approv[a-z]*|auth[a-z]*|cashier|clerk|staff|table|credit|debit|card|cash|visa|master(?:card)?|amex|jcb|total)$/i;
/* 「담당 김하늘」처럼 일하는 사람의 이름. 흔한 성에 두 글자가 붙은 것만 이름으로 본다. 「포스점검」, 「판매종료일」은 아니다 */
const CLERK = /(?:(?:담\s*당|계\s*산|판\s*매)\s*(?:자|원)?|직\s*원|점\s*원|캐\s*셔|포\s*스|POS|매니저|점\s*장)\s*\d{0,3}\s*[:.]?\s*[김이박최정강조윤장임한오서신권황안송류전홍고문양손배백허유남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연][가-힣]{2}(?<!일)(?![가-힣])/gi;
const knows = (w, words) => w.length > 1 && (left(w, words).length < 2 || words.some(d => alike(w, d) > .8));
const dayKind = (label, timed) => {
  const s = tight(label.replace(CLERK, ' ')), k = s.match(/([가-힣]+?)(?:일[가-힣]?|날짜|시각|시간)[^가-힣\d]*$/)?.[1], e = label.match(/([a-z]{2,})[^a-z가-힣]*$/i)?.[1]; // 「주문일시」는 「주문일세」로도 읽힌다
  if (k) return knows(k, DAYS) ? 1 : MAYBE.test(k) && timed ? 0 : -1;
  if (timed && /입차[^가-힣\d]*$/.test(s)) return 0;
  if (e && !/^[lio]+$/i.test(e)) return WHEN.test(e) ? 1 : -1;
  return !/[가-힣]{2}[^가-힣\d]*$/.test(s) || /(?:일시|일자|날짜|시각|시간|일)[^가-힣\d]*$/.test(s) || knows(s.replace(/[^가-힣]/g, ''), DAYS) ? 1 : -1;
};
/* 날 뒤에 모르는 말이 붙었는가. 「2026-12-20 18:00 픽업」, 「2026-12-20 입금예정」. 금액이 나오기 전의 두 마디만 본다 */
const trailed = rest => { const s = rest.split(/\d{1,3}(?:\s?[,.]\s?\d{3})+/)[0].replace(CLERK, ' '), l = (s.match(/[가-힣]{2,}/g) || []).slice(0, 2), e = s.match(/[a-z]{3,}/i)?.[0]; return l.length ? l.some(w => !knows(w, BESIDE)) : !!e && !WHEN.test(e); };
/* 「2026-12-10 ~ 12-12」처럼 다른 날까지 이어지는 기간인가. 같은 날의 시각만 이은 것은 아니다 */
const spans = (rest, date) => { const to = rest.match(/^[^~]{0,16}(?:~|부\s*터)\s*(.*)$/)?.[1]; if (!to || /^\d{1,2}\s?:/.test(to)) return false; const [m] = to.matchAll(LOOSE); return !m || `${m[1].slice(-2)}-${pad(mend(m[2]))}-${pad(mend(m[3]))}` !== date.slice(2); };
const CLOCK3 = /(?<!\d)([01]?\d|2[0-3])\s?[:.,*]{1,2}\s?([0-5]\d)\s?[:.,*]{0,2}\s?[0-5]\d(?!\d)/, CLOCK = /(?<!\d)([01]?\d|2[0-3])\s{0,3}:\s{0,3}([0-5]\d)(?!\d)/, CLOCK2 = /^\D{0,6}([01]?\d|2[0-3])\s?[.,*]\s?([0-5]\d)(?![\d,.])/, CLOCK4 = /^\D{0,6}([01]\d|2[0-3])([0-5]\d)(?:[0-5]\d)?(?!\d|\s?[-./년])/;
const clockOf = line => { const s = line.split('~')[0], m = s.match(CLOCK3) || s.match(CLOCK) || s.match(CLOCK2) || s.match(CLOCK4); return m ? `${pad(/오후|PM/i.test(s) && +m[1] < 12 ? +m[1] + 12 : /오전|AM/i.test(s) && +m[1] === 12 ? 0 : m[1])}:${m[2]}` : ''; };
function daysOf(rows, today) {
  const out = [], now = Date.parse(today + 'T00:00:00Z');
  for (const [i, row] of rows.entries()) {
    if (NOT_DAY.test(row.text)) continue;
    const first = FIRST.test(row.text);
    for (const m of row.text.matchAll(LOOSE)) {
      const [ys, ms, ds] = m.slice(1).map(mend), date = `${ys.length === 2 ? '20' + ys : ys}-${pad(ms)}-${pad(ds)}`, t = Date.parse(date + 'T00:00:00Z'); if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== date) continue;
      // 앞날의 날짜나 다섯 해가 넘은 것은 잘못 읽은 것이다. 한 해 안의 것을 앞세운다
      const rest = row.text.slice(m.index + m[0].length), time = clockOf(rest), kind = !/진\s*료/.test(row.text) && (spans(rest, date) || trailed(rest)) ? -1 : dayKind(row.text.slice(0, m.index), !!time), far = (now - t) / 86400000, fixed = m.slice(1).join('') !== ys + ms + ds; if (far < -1 || far > 366 * 5) continue;
      out.push({date, time, weight: 2 + (DAY_WORD.test(row.text) ? 1.5 : 0) + (time ? 1.5 : 0) + (PAID.test(row.text) ? 1 : 0) + (ys.length === 4 ? 1 : 0) - (far > 366 ? 2 : 0) - (fixed ? 1.5 : 0) - (first || kind < 0 ? 4 : 0) - i / 1000, row: i, fixed, vague: first || kind < 0, maybe: !kind});
      break;
    }
    // 해는 깨지고 월과 일만 온전하면 가장 가까운 지난 날로 채운다. 확실한 것으로 치지 않는다
    const m = !out.some(x => x.row === i) && row.text.match(/년\s{0,2}(1[0-2]|0?[1-9])\s{0,2}[월원]\s{0,2}(3[01]|[12]\d|0?[1-9]|기|이)\s{0,2}일/); if (!m) continue;
    const md = `-${pad(m[1])}-${pad(mend(m[2]))}`, date = [today.slice(0, 4), String(today.slice(0, 4) - 1)].map(y => y + md).find(d => d <= today && !Number.isNaN(Date.parse(d + 'T00:00:00Z')) && new Date(Date.parse(d + 'T00:00:00Z')).toISOString().slice(0, 10) === d);
    if (date) out.push({date, time: clockOf(row.text.slice(m.index + m[0].length)), weight: 1.5, row: i, vague: true});
  }
  // 「이용일자」는 다른 날이 함께 적혔으면 산 날인지 모른다
  for (const x of out) if (x.maybe && out.some(y => y.date !== x.date)) { x.weight -= 4; x.vague = true; }
  return out;
}
/* 산 쪽(우리)과 다른 회사의 번호를 말하는 이름. 현금영수증을 끊은 번호, 결제를 대신한 회사, 본사, 단말기 회사의 번호가 한 종이에 적힌다. 「온새미로 본사직영점」은 가게 이름이다 */
const MINE = /신분\s*확인|식별|공급\s*받는|고객\s*(?:사업자|등록|번호)|사용자|회원(?!제)|구\s*매\s*자|주\s*문\s*자|받는\s*(?:분|사람|곳)|귀\s*[하중]|납\s*품\s*처|배\s*송\s*지|인\s*도\s*처|수\s*령\s*인|거\s*래\s*처|거\s*래\s*자|(?:발\s*급|확\s*인|증\s*빙|영\s*수\s*증|이\s*용\s*자)\s*번\s*호|계\s*좌|입\s*금/, AGENT = /결\s*제\s*대\s*행|전\s*자\s*결\s*제|(?<![a-z])(?:PG|VAN)(?![a-z])|밴\s*사|(?<![가-힣]\s?)본\s*[사부](?=[\s:(]|$)|가\s*맹\s*본\s*부|발\s*[행급]\s*처|통\s*신\s*판\s*매\s*중\s*개|운\s*영\s*사/i;
/* 그 이름이 붙은 번호까지. 「영수증번호 0012  사업자번호 995-81-13202」의 뒤쪽은 산 곳의 번호다 */
const THEIRS = new RegExp(`(?:${MINE.source}|${AGENT.source})[^\\d]*(?:\\d[\\d\\s*~_.-]*|$)`, 'gi'), SELLER = /판\s*매\s*자|가\s*맹\s*점|상\s*점|매\s*장|점\s*포/;
/* 줄에 다른 회사의 이름만 적혔는가. 번호는 아랫줄에 있다 */
const agentOnly = s => { const m = s?.match(AGENT); if (!m || BIZ.test(s)) return false; const rest = tidy(s.slice(m.index + m[0].length).replace(/^\s*[사자]?\s*(?:상\s*호|명)?(?=[\s:(]|$)/, '')); return !rest || (named(rest) && !dull(rest)); };
/* 자리가 모자라거나 넘쳐 온전하지 않은 번호 */
const SHORN = /(?<![\d-])\d{2,3}\s?[-*~_.]\s?\d{1,2}\s?[-*~_.]\s?\d{3,6}(?![\d-])/;
/* 번호의 이름표. 「사업지번호」처럼 한 글자 틀린 것까지 */
const NUMBER = /사\s*업\s*[자지]\s*(?:등\s*록\s*)?번\s*호|등\s*록\s*번\s*호/;
/* → [{no, row, x, ok: 확인 숫자가 맞는가, told: 이름표가 있는가, cut: 온전하지 않은 번호, none: 이름표만 있고 번호를 못 읽었는가}] */
function numbersOf(rows) {
  const out = [];
  for (const [i, row] of rows.entries()) {
    // 세금계산서는 파는 쪽과 「공급받는 자」의 번호가 한 줄에 나란히 선다. 산 쪽을 말하는 글의 뒤는 우리 번호다
    const text = row.text.replace(THEIRS, '  '), own = text === row.text, told = /사업자|등록|번호|NO/i.test(text); if ((!own && !told) || (agentOnly(rows[i - 1]?.text) && !SELLER.test(row.text))) continue;
    const add = no => { if (!out.some(x => x.no === no && x.row === i)) out.push({no, row: i, x: (row.cells.find(c => c.text.replace(/\D/g, '').includes(no)) || row.cells[0]).x, ok: validNo(no), told}); };
    for (const c of [text, ...(own ? row.cells.map(x => x.text) : [])]) for (const s of [c, digits(c.replace(/[가-힣:]/g, ' ').replace(/(?<=\S)\s(?=-)|(?<=-)\s(?=\S)/g, '')).text]) { const m = s.match(BIZ); if (m) add(m[1] + m[2] + m[3]); }
    if (out.some(x => x.row === i)) continue;
    // 줄표를 놓쳤거나 줄표 없이 적은 곳, 숫자 사이가 벌어진 곳도 있다. 이름표가 있고 확인 숫자가 맞으면 그 번호다
    const label = text.match(NUMBER) || (/사업자|등록/.test(text) && text.match(/사업자|등록/)), rest = text.replace(DATES, ' ').replace(CALL, ' '), solid = label && tight(text.slice(label.index + label[0].length)).match(/^\D{0,8}((?:\d[-*~_.]?){10})(?!\d)/)?.[1].replace(/\D/g, ''); if (solid && validNo(solid)) { add(solid); continue; }
    // 못 읽은 번호의 흔적. 이름표만 읽혔으면 바로 위나 아래의 번호가 그 값일 수 있다
    const shorn = rest.match(label ? SHORN : /(?<![\d-])\d{3}\s?-\s?\d\d\s?-\s?\d{3,6}(?![\d-])/), part = shorn ? shorn[0].replace(/\D/g, '') : solid || (label && rest.replace(/\D/g, '').slice(0, 10)) || ''; if (shorn || (label && part.length > 2 && !MOBILE.test(rest)) || (NUMBER.test(text) && ![rows[i - 1], rows[i + 1]].some(r => r && BIZ.test(r.text)))) out.push({no: '', cut: part, none: !part, row: i, x: row.cells[0].x, ok: false, told});
  }
  return out;
}
/* 세금계산서와 계산서에서 파는 쪽의 번호. 왼쪽이 파는 쪽이다. 휘어 찍히면 오른쪽 번호가 한두 줄 위에 서기도 한다 */
const sellerNo = all => { const l = all.filter(x => !x.none); return l.filter(x => x.row - l[0].row < 3).sort((a, b) => a.x - b.x || a.row - b.row)[0]; };
/* 가게 이름. 이름표(상호, 가맹점명)가 있으면 그 옆이고, 없으면 맨 위에서 글자가 가장 큰 줄이다 */
const SHOP = ['상호', '상호명', '가맹점', '가맹점명', '매장명', '점포명', '업체명', '사업장명', '판매자상호', '판매자명', '회사명', '상호법인명', '가게명', '지점명', '상점명', '음식점명', '판매처명'];
/* 이름에도 들어가는 짧은 이름표. 뒤가 띄어져 있을 때만 이름표다. 「매장식사」는 이름표가 아니다 */
const SHOPS = ['매장', '판매자', '판매처', '상점', '가게'];
/* 이름이 아니라 서식의 이름표인 칸 */
const TAG = /^[^가-힣a-zA-Z\d]*(?:상\s*호|법\s*인\s*명|상\s*호\s*\(?\s*법\s*인\s*명|공\s*급(?:\s*자|\s*받는\s*자)?|(?:등\s*록\s*)?번\s*호|종사업장(?:\s*번호)?|대\s*표(?:\s*자)?(?:\s*성)?(?:\s*명)?|(?:사업장\s*)?주\s*소|전\s*화(?:\s*번호)?|할부(?:\s*개월)?|유효\s*기간|(?:카드|거래|결제|상품|승인|매입)\s*(?:종류|유형|구분|번호|일시|일자|수단|방법|사|명))[^가-힣a-zA-Z\d]*$/;
const DULL = /영\s*수\s*증|작\s*성\s*일|공\s*급\s*가|세\s*액|수\s*정\s*사\s*유|합\s*계|미\s*수\s*금|금\s*액(?!\s*세)|고\s*맙\s*습\s*니\s*다|감\s*사\s*드|안녕하세요|반갑습니다|[가-힣]\s*(?:세요|니다|드려요|해요)[.!~\s]*$|정\s*산\s*[기서]|확\s*인\s*[서증]|내\s*역\s*서|(?:판\s*매|주\s*문|구\s*매|결\s*제)\s*(?:내\s*역|금\s*액|정\s*보)|재\s*출\s*력|재\s*인\s*쇄|키\s*오\s*스\s*크|(?<![a-z])(?:receipt|invoice|kiosk|welcome|thank)|배달의\s*민족|요기요|쿠팡\s*이츠|땡겨요|네이버\s*(?:주문|예약)|^[^가-힣a-zA-Z]*(?:포\s*장|셀\s*프|배\s*달|매\s*장|홀|테이크\s*아웃|take\s*-?\s*out|to\s*go|픽\s*업|드라이브\s*스루|배민|교\s*환\s*권|식\s*권|번\s*호\s*표|진\s*동\s*벨|현\s*금|카\s*드)(?:\s*(?:식\s*사|주\s*문|이\s*용))?[^가-힣a-zA-Z]*$|매\s*장\s*식\s*사|(?:환\s*자|고\s*객|손\s*님|수\s*진\s*자|보\s*호\s*자|주\s*문\s*자)\s*(?:성\s*명|명|번\s*호)?(?![가-힣])|접\s*수\s*증|명\s*세\s*[서표]|매\s*출\s*표|(?:납\s*품|견\s*적|청\s*구|주\s*문)\s*서|매\s*출\s*전\s*표|전\s*표(?![가-힣])|신\s*용\s*승\s*인|(?:승\s*인|주\s*문|대\s*기|교\s*환|테이블|담\s*당)(?:(?![가-힣])|\s*(?:번|일|시|표|금|취|자|명|원|완|및|은|는|을|를|구|종|코|용|내\s*역|전\s*표|정\s*보|안\s*내|상\s*태))|환\s*영(?:(?![가-힣])|\s*합)|고객용|가맹점용|매장용|보관용|공급\s*받는|지출증빙|소득공제|계\s*산\s*서|카드\s*매출|재발행|신\s*용\s*카\s*드|체\s*크\s*카\s*드|(?:결제|거래|이용|사용|승인|매출|구매)\s*(?:상\s*세|내\s*역|정\s*보|완\s*료)|어서\s*오(?:세요|십시)|감사합니다|귀\s*하|귀\s*중|계산원|(?<![a-z])since\s*\d|^[^가-힣a-z]*(?:open|close|영업\s*(?:시간|중|용)|24\s*시간.*|매\s*출|(?:선|후)\s*불|카드\s*결제|본사\s*직영|신상품.*|대한민국.*|(?:nice|kicc|kis|ksnet|kcp)(?:\s*(?:정보\s*통신|van|페이먼츠))?|한국\s*정보\s*통신|스마트로)[^가-힣a-z]*$/i;
/* 가게가 하는 일을 말하는 말. 이름의 끝에 선다 */
const STORES = ('마트 슈퍼 가게 상회 상사 상점 백화점 아울렛 유통 물산 무역 도매 소매 총판 문구 문고 서점 서적 책방 완구 잡화 생활 그릇 주방 철물 공구 건재 자재 목재 페인트 조명 전기 전자 전파사 컴퓨터 통신 모바일 텔레콤 가구 침구 이불 커튼 의류 패션 신발 안경 안경원 시계 보석 금은방 화장품 뷰티 꽃방 꽃 플라워 화원 화훼 조경 농원 농장 목장 종묘 스토어 숍 샵 몰 포장재 지업사 종이 인쇄 인쇄소 프린트 프린팅 복사 기획 디자인 광고 광고사 간판 사진관 스튜디오 공방 공작소 제작소 '
 + '식당 정육 축산 수산 농산 청과 채소 야채 과일 반찬 식품 식자재 푸드 분식 김밥 국밥 국수 칼국수 냉면 면옥 치킨 통닭 피자 버거 족발 보쌈 곱창 갈비 고기 구이 숯불 회관 가든 뷔페 레스토랑 키친 다이닝 비스트로 포차 호프 주점 이자카야 맥주 와인 주류 양조장 카페 커피 로스터스 로스터리 베이커리 빵 제과 제과점 과자점 디저트 아이스크림 다방 스시 초밥 돈까스 돈가스 우동 라멘 마라탕 샐러드 도시락 밥상 방앗간 정미소 푸줏간 편의점 휴게소 '
 + '약국 의원 병원 내과 치과 안과 한의원 미용실 헤어 네일 세탁 세탁소 크리닝 사우나 목욕탕 찜질방 호텔 모텔 펜션 여관 게스트하우스 리조트 주유소 충전소 정비 공업사 카센터 카센타 모터스 오토 자동차 바이크 자전거 타이어 세차장 주차장 택시 운수 렌터카 렌트카 렌탈 여행사 우체국 택배 물류 퀵 학원 교습소 독서실 태권도 피아노 체육관 헬스 골프 수영장 볼링장 당구장 노래방 연습장 PC방 PC 극장 시네마 조합 농협 축협 수협 공사 공단 회사 산업 상공 기업 기계 테크 엔지니어링 건설 설비 인테리어 부동산 공인중개사 법무사 세무회계 사무소 연구소').split(' ');
/* 어느 가게나 쓰는 말. 이것과 하는 일을 빼고 남는 글이 있어야 그 가게만의 이름이다. 「맛있는 커피」, 「무인 편의점」, 「커피 전문점」은 이름이 아니라 자랑이나 알림일 수 있다 */
const USUAL = longest([...STORES, '신선 건강 행복 정직 국내산 국산 수입 유기농 친환경 무농약 한우 먹거리 음식 음식점 요리 한식 중식 일식 양식 용품 생활용품 전문 전문점 지정 지정점 공식 정품 취급 취급점 판매 판매점 할인 할인점 직영 직영점 본사 본점 지점 분점 대리점 가맹점 착한가격 모범 인증 맛집 최고 최저가 명품 프리미엄 원조 정통 수제 특선 종합 대형 소형 중앙 셀프 무인 무료 유료 공영 공용 민영 동네 우리 우리동네 오늘 이달 매일 방문 당일 배달 포장 배송 출장 야간 주간 연중무휴 시간 영업 영업중 개점 신장개업 오픈 그랜드 리뷰 이벤트 행사 세일 특가 쿠폰 적립 회원 멤버십 고객 서비스 안내 문의 예약 주문 결제 계산 매장 관리 포스 온라인 인터넷 카드 현금 제휴 가맹 제로페이 건물 주차 이용 사용 전통 시장 집'].join(' '));
const PLAIN = /(?<![a-z])(?:the|and|of|for|your|our|my|you|we|are|is|it|in|on|at|to|all|new|best|good|great|nice|super|fresh|natural|organic|premium|quality|original|daily|today|every|day|night|life|love|happy|hello|enjoy|delicious|hot|big|open|close|sales?|free|wifi|self|online|mobile|app|pos|system|machine|kiosk|order|table|check|no|number|copy|customer|guest|merchant|receipt|bill|invoice|slip|thanks?|again|welcome|visit|service|center|korea|seoul|coffee|cafe|mart|market|store|shop|shopping|mall|foods?|kitchen|bakery|bread|burger|pizza|chicken|books?|pharmacy|flowers?|salon|studio|hotel|roasters?|dining|beer|wine|bar|pub|ltd|inc|co|corp|company|group|take|out|eat|here|only|iced?|tea|cake|dessert|cheese)(?![a-z])/gi;
const STORE = new RegExp(`[가-힣a-z\\d)]\\s*(?:${STORES.join('|')}|(?<!모|편|(?<!국)수)집)\\s*(?:\\d*|[a-z\\d][a-z\\d &.'-]*|\\([^)]*\\))$|주식회사|[유합]\\S?한?회사|\\([주유합]\\)|(?<![a-z])(?:coffee|cafe|mart|market|store|shop|foods?|kitchen|bakery|bread|burger|pizza|chicken|books?|pharmacy|flowers?|salon|studio|hotel|roasters?|dining|ltd)(?![a-z])`, 'i');
/* 이름표 없이 맨 위에서 고른 글은 그 글이 스스로 가게임을 말할 때만 확실하다고 한다. 이름을 그림으로 찍은 가게에서는 「매니저 김하늘」이나 「연중무휴」가 맨 윗줄이 된다. 처음 보는 이름이면 채워 두고 한 번 여쭌다.
   「별빛커피 다솜역점」처럼 지점까지 적은 것도 이름이다. 「다솜역점」만 적혔으면 무슨 가게의 지점인지 모른다 */
const HOW = /(?<![가-힣])(?!(?:대|신|유|동|서|조)한\s)[가-힣]*(?:한|는|은|운|된|른|의)\s+(?=[가-힣])/g, shopLike = t => {
  const s = t.replace(/\s*\([^)]*\)$/, ''), own = left(s.replace(HOW, ' ').replace(/[a-z]/gi, ' '), USUAL).length > 1 || s.replace(PLAIN, ' ').replace(/[^a-z]/gi, '').length > 2;
  return own && (STORE.test(t) || (/점\s*\d*$/.test(s) && (/[가-힣a-z]{2}\s+\S*점\s*\d*$/i.test(s) || STORES.some(w => s.includes(w)))));
};
const PLACE = /\d{2,4}-\d{3,4}-\d{4}|(?:[시군구읍면동리가]|로|길)\s?\d|(?:특별|광역)시|번길|\d층|전화|TEL|사업자|등록|주소|POS|NO\.|www|http/i, SEAT = new RegExp(PLACE.source.replace(/\|POS.*$/, ''), 'i'), OTHER = ['카드사', '카드종류', '카드번호', '카드명', '거래일시', '단말기번호', '가맹점번호', '대표', '대표자', '성명', '점주', '약사', '원장', '업태', '종목', '사업장', '품명', '상품명'];
/* 카드 단말기와 온라인 결제를 맡는 회사. 전표 맨 위에 그 회사의 이름이 찍히기도 한다 */
const VANS = /^(?:\(주\)|주식회사)?\s*(?:나이스\s*(?:정보\s*통신|페이먼츠)|nice\s*(?:정보\s*통신|pay\w*)|코밴|kovan|(?:kis|키스|케이\s*아이\s*에스)\s*정보\s*통신|한국\s*신용\s*카드\s*결제|koces|다우\s*데이[타터]|퍼스트\s*데이[타터](?:\s*코리아)?|jtnet|제이티\s*넷|스마트로|smartro|ksnet|케이\s*에스\s*넷|kicc|한국\s*정보\s*통신|금융\s*결제원|kftc|섹타나인|(?:kg|케이\s*지)?\s*(?:이니시스|inicis|모빌리언스)|(?:nhn\s*)?kcp|(?:엔에이치엔\s*)?한국\s*사이버\s*결제|토스\s*(?:페이먼츠|플레이스)|toss\s*payments|네이버\s*파이낸셜|네이버\s*페이|카카오\s*페이|다날|danal|헥토\s*파이낸셜|세틀\s*뱅크|갤럭시아\s*머니트리|페이플)\s*(?:\(주\)|주식회사)?$/i;
const dull = s => DULL.test(s) || VANS.test(tidy(s).replace(/^\)+/, '')) || spot(s, '공급받는', .75);
const tidy = s => s.replace(/^(?:(?!\([가-힣]{1,3}\))[\s*:.,\-[\]()|])+|[\s*:.,\-[|]+$/g, '').replace(/\s{2,}/g, ' ').trim();
/* 글자 인식이 늘 똑같이 틀리는 낱말. 「거피팥떡」의 거피는 바른 말이다 */
const WORDS = [[/거피(?!\s*(?:팥|고물|녹두|떡|콩))/g, '커피'], [/우제국/g, '우체국'], [/주자장/g, '주차장'], [/가페/g, '카페']];
const cutName = s => WORDS.reduce((v, [re, to]) => v.replace(re, to), tidy(s.split(/\s*(?:성\s*명|대\s*표(?:\s*자)?(?:\s*명)?|사업자|등록번호|전\s*화|TEL|점주)(?=\s|:|$)/i)[0]));
/* 이름다운 글: 붙어 있는 두 글자가 있거나, 「별 찌 문 구」처럼 한 자씩 띄운 것이 셋 넘게 이어진다 */
const named = s => s.length <= 40 && !/[\^~`{}<>?]|^\d/.test(s) && (/[가-힣]{2}|[a-zA-Z]{3}|[A-Z]{2}/.test(s) || /^(?:[가-힣]\s){2,}[가-힣]$/.test(s));
const tag = s => TAG.test(s) || headed(s, OTHER)?.rest === '';
function shopsOf(rows) {
  const out = [], size = median(rows.map(r => r.h));
  const good = (v, weight) => { if (v && named(v) && !dull(v) && !tag(v)) out.push({name: v, weight}); }, names = l => l.filter(c => named(c.text) && !tag(c.text));
  for (const [i, row] of rows.entries()) {
    // 이름표 앞에 표의 세로글자(「공급자」)가 한 칸 끼기도 한다
    const m = row.cells.slice(0, 4).map((c, i) => { const s = row.cells.slice(i).map(x => x.text).join('  '); return headed(s, SHOP) || headed(s, SHOPS, .9); }).filter(Boolean).sort((a, b) => b.s - a.s)[0];
    // 이름표뿐인 줄이면 이름은 아랫줄에 있다. 칸 수가 같으면 바로 아래 칸이고, 아니면 첫 이름이다. 전자세금계산서는 「상호」와 「(법인명)」을 두 줄로 쌓아 이름이 그 사이에 서고, 파는 쪽이 왼쪽이다
    if (m) { const v = m.rest.split(/\s{2,}/).find(s => named(s) && !tag(s)), under = !v && row.cells.every(c => tag(c.text)) ? rows[i + 1]?.cells || [] : [], next = (under.length === row.cells.length ? under[row.cells.findIndex(c => headed(c.text, SHOP))] : names(under)[0])?.text; if (!/^번호/.test(m.rest)) good(cutName(v || next || ''), 4 + 2 * m.s); row.shop = true; continue; }
    // 간이영수증은 상호와 성명이 한 줄에 선다. 「상호」를 못 읽었어도 「성명」의 왼쪽이 가게 이름이다
    const at = row.cells.findIndex(c => /^성\s*명/.test(c.text)), left = names(row.cells.slice(0, Math.max(0, at))); if (left.length) good(cutName(left[at > 2 ? 0 : left.length - 1].text), 4.5);
  }
  const top = rows.slice(0, 7), stop = top.findIndex(r => /\d{1,3}[,.]\d{3}|품\s*명|상품명|메\s*뉴|단말기/.test(r.text) || r.text.split(ITEMS).length > 2), head = stop < 0 ? top : top.slice(0, stop);
  // 「만든상회 995-81-13202」처럼 이름 뒤에 번호를 이어 적기도 한다. 번호 뒤에 적힌 것은 대표자의 이름이다
  const tops = head.map((r, i) => ({r, i, t: cutName(r.cells.map(c => c.text).slice(r.cells.length > 1 && !named(r.cells[0].text) ? 1 : 0).join(' ').split(BIZ)[0].replace(/^공\s*급\s*자(?:\s*용)?(?=[\s:])/, ''))})).filter(({r, i, t}) => !r.shop && !(i && head[i - 1].cells.every(c => tag(c.text))) && named(t) && !tag(t) && !dull(r.text) && !CARDS.test(r.text) && !PLACE.test(r.text) && !DATE.test(r.text) && !headed(r.text, OTHER));
  // 이름표 없이 고른 이름은 그 위나 바로 아래에 크기가 비슷한 이름이 또 있으면 어느 것이 가게인지 모른다. 회사 이름과 지점 이름, 「재출력」 같은 머리말이 그렇다. 사업자번호나 주소 아래의 글은 견주지 않는다
  const bare = s => s.replace(/\(주\)|주식회사|유한회사/g, ''), shut = (from, to) => head.slice(from + 1, to).some(r => BIZ.test(r.text) || SEAT.test(r.text)), rival = x => tops.some(y => y !== x && y.r.h >= x.r.h * .85 && !shut(x.i, y.i) && !sameName(bare(x.t), bare(y.t)));
  // 「(주)다온생활」 아래에 「다온생활 가온점」이 있으면 지점이 산 곳이다
  const core = s => letters(bare(s)), branch = x => tops.find(y => y !== x && /점$/.test(y.t) && core(x.t).length > 1 && core(y.t).length > core(x.t).length && core(y.t).startsWith(core(x.t)));
  // 가게 이름 아래에는 사업자번호나 주소, 전화, 대표자가 이어진다. 그것 없이 바로 금액이 이어지면 물건 이름일 수 있다. 본문보다 훨씬 큰 글씨면 이름이다
  const seated = x => { if (x.r.h > size * 1.35) return true; for (let k = x.i; k < Math.min(rows.length, x.i + 5); k++) { const s = rows[k].text; if (k > x.i && /\d{1,3}\s?[,.]\s?\d{3}/.test(s)) return false; if (BIZ.test(s) || SEAT.test(s) || /대\s*표|점\s*주/.test(s)) return true; } return false; };
  for (const x of [...tops].sort((a, b) => b.r.h - a.r.h || a.i - b.i).slice(0, 2)) out.push({name: branch(x)?.t || x.t, weight: 2.5 + Math.min(1.5, Math.max(0, x.r.h / (size || 1) - 1) * 3) - x.i * .3, vague: rival(x) || !seated(x) || !shopLike(branch(x)?.t || x.t)});
  return out;
}
const BOSS = /(?:대\s*표\s*(?:이\s*사|자)?\s*명?|성\s*명|점\s*주)\s*:?\s*([가-힣](?:\s?[가-힣]){1,3})(?![가-힣])/, NOBODY = /^(?:전화|번호|자명|이사|업태|종목|상호)/;
const APPROVAL = /^.*?(?:승\s*인\s*(?:번?\s*호|n[o0](?![a-z])\.?)|approv[a-z]*\.?\s*(?:no|code|number)?\.?)/i;
/* 승인번호 옆에는 시각이나 개월, 금액, 단말기 번호도 찍힌다. 이름표 바로 뒤의 한 덩어리만 읽고, 「0041 7266」처럼 띄어 읽힌 것만 여덟 자리가 될 때까지 잇는다 */
function codeOf(s) {
  let out = ''; const whole = s.split(/\s+/).filter(w => /^\d{8}$/.test(w)); if (new Set(whole).size === 1 && !/^\D*\d{8}/.test(s)) return whole[0];
  for (const word of s.replace(DATES, ' ').replace(every(CLOCK3), ' ').replace(TIMES, ' ').replace(/\d{1,3}(?:,\d{3})+\s*원?|\d+\s*(?:원|개월)|(?<!\d)\d{1,2}\s?\/\s?\d{1,2}(?!\d)/g, ' ').split(/[\s:]+/)) {
    const bare = word.replace(/^[[(|]+|[\])|]+$/g, ''), m = (/^\d{8,9}$/.test(bare) ? bare : digits(word).text).match(/^[^A-Z\d]*([A-Z]?\d+)\D*$/); if (!m) { if (out) break; continue; }
    if (out.length >= 8 || (out + m[1]).length > 12) break; out += m[1];
  }
  return /^[A-Z]?\d{6,12}$/.test(out) ? out : '';
}
/* 멤버십과 포인트의 승인번호는 낸 카드의 것이 아니다. 물린 전표의 원승인번호는 새 번호가 없을 때만 쓴다 */
function approvals(rows) {
  const out = [], clubs = clubsOf(rows);
  for (const [i, row] of rows.entries()) {
    if (clubs.has(i) || HELD.test(row.text)) continue;
    // 온라인 전표는 이름표 아래 칸에 번호를 적는다
    const k = /\d/.test(row.text) ? -1 : row.cells.findIndex(c => spot(c.text, '승인번호')), under = k < 0 ? [] : rows[i + 1]?.cells || [];
    const at = under.length ? (under.length === row.cells.length ? under[k] : under.find(c => /^\D{0,2}\d{8}\D{0,2}$/.test(c.text)))?.text : APPROVAL.test(row.text) ? row.text.replace(APPROVAL, '') : headed(row.text, ['승인번호'])?.rest; if (at === undefined || SERIAL.test(at)) continue;
    const v = codeOf(at); if (v) out.push({v, slip: /현\s*금\s*영\s*수\s*증/.test(row.text), weight: /원\s*승\s*인/.test(row.text.match(APPROVAL)?.[0] || '') ? .3 : 1});
  }
  return out;
}

/* ── 무엇으로 냈는가 ── */
/* card: 카드 전표, proof: 현금영수증(지출증빙), home: 현금영수증(소득공제), bill: 세금계산서, note: 계산서(면세), plain: 그 밖의 영수증(간이영수증).
   「현금영수증 문의 126」이나 「신용카드 결제 불가」 같은 안내는 어느 영수증에나 적히는 말이라 근거로 보지 않는다 */
const ABOUT = /불가|아님|아닙|않|안\s*(?:됨|됩|받)|사절|변경|바꾸|전환|신청|문의|요청|안내|홈택스|(?:문화비|도서|공연비?|전통시장|대중교통)[^\n]{0,8}소득공제|경우|주세요|하세요|가능|필요|원하|(?<!입)니다|결제\s*시(?!\s*간)|미\s*발[행급]|(?:영수증|카드)\s*가맹점(?!\s*(?:명|번호|용))|\.\s?kr|http|(?<![\d,.])126(?!\s?[,.]?\d)/i;
/* 「신용카드로 결제하셨습니다」, 「현금영수증이 발급되었습니다」는 「~니다」로 끝나도 안내가 아니라 그렇게 했다는 말이다 */
const MADE = /(?:결\s*제|승\s*인|지\s*불|납\s*부|수\s*납|이\s*체|입\s*금|발\s*[급행])\s*(?:이|가|은|는|을|를)?\s*(?:정상(?:\s*적으로)?\s*)?(?:처리\s*)?(?:되\s*었|됐|되셨|하\s*였|하셨|했|완\s*료)|(?:카\s*드|현\s*금|페\s*이)\s*(?:으로|로)\s*(?:받|냈|내\s*셨|계\s*산)/, about = t => ABOUT.test(t) && !MADE.test(t);
/* 가게나 상담 전화. 손님의 휴대폰 번호(010)는 현금영수증을 끊은 번호다 */
const CALL = /(?<!\d)(?:0(?!1[016789])\d{1,2}|1[5-9]\d\d)\s?[-)]\s?\d{3,4}(?:\s?-\s?\d{4})?(?!\d)/;
/* 휴대폰 번호. 가운데를 가린 것은 언제나 손님의 것이고, 다 적힌 것은 가게의 전화일 수도 있다 */
const MOBILE = /(?<![\d*])01[016789]\s?[-.)]?\s?[\d*]{3,4}\s?[-.]?\s?[\d*]{4}(?![\d*])/;
/* 현금영수증의 줄에 적히는 말 */
const CASH = longest('사업자지출증빙 현금영수증 지출증빙 사업자지출 소득공제 매출전표 자진발급 승인번호 식별번호 확인번호 신분확인 거래구분 발급구분 발급용도 발행용도 거래유형 거래종류 결제수단 결제방법 가맹점용 고객용 국세청 사업자 근로자 개인 법인 승인 번호 용도 구분 유형 종류 현금 영수증 전표 금액 합계 결제 발급 발행 정보 내역 매출 거래 카드 휴대폰 입니다 용 원');
/* 지출증빙용인지 소득공제용인지. 그 말만 적힌 줄에서 본다. hint: 지출증빙을 말하지만 그렇게 끊었다는 말인지 모르는 줄이 있는가 */
const NONE = /^(?:no?|[x×✕✖✗]|-+|0(?:원|건|회|매|장)?|무|부|안함|없음|아님|아니오|해당없음|미발[행급]|[□☐]+)$/i, bareOf = s => s.replace(/[\s:.()[\]{}<>〔〕【】]/g, ''), YES = /^(?:[yovV]|예|네|유|함)$/i; // 「무」, 「(X)」, 「0건」처럼 안 끊었다고 적은 값
const SLOT = /^.*(?:지\s*출\s*증\s*빙|소\s*득\s*공\s*제|사\s*업\s*자\s*지\s*출)\s*(?:용|여\s*부)?/;
/* 끊었는지 적는 칸이 비었거나 안 끊었다고 적혔는가. 「지출증빙  N」, 「지출증빙 ( )」, 「지출증빙 :」, 「지출증빙 발급 : 무」. 이름표 바로 뒤에 모르는 값이 와도 끊었다는 말이 아니다. 「지출증빙 No. 995-81-13202」의 No는 번호다 */
const empty = t => {
  const m = t.match(SLOT), rest = m ? t.slice(m[0].length) : '', l = rest.split(/[\s:.]+/).map(bareOf).filter(Boolean), odd = l.length ? left(l[0], CASH) : ''; if (!m) return false;
  if (!l.length) return /[([{<〔【]\s*[)\]}>〕】]|:\s*$/.test(rest);
  return NONE.test(bareOf(rest)) || (!!odd && !YES.test(odd) && !/^no$/i.test(odd)) || l.some((w, i) => NONE.test(w) && (/^-+$/.test(w) ? i === l.length - 1 : !(/^no?$/i.test(w) && /^\d/.test(l[i + 1] || ''))));
};
const slipOf = (t, ...words) => words.some(w => spot(t, w)) && !empty(t) && !ABOUT.test(t) && !CALL.test(t) && left(t, CASH).length < 2;
const CASHES = new WeakMap(), cashOf = rows => { let c = CASHES.get(rows); if (c) return c; const l = rows.map(r => r.text), proof = l.some(t => slipOf(t, '지출증빙', '사업자지출')); CASHES.set(rows, c = {proof, home: l.some(t => slipOf(t, '소득공제') || (/자진\s*발급/.test(t) && !ABOUT.test(t))), hint: !proof && l.some(t => (spot(t, '지출증빙') || spot(t, '사업자지출')) && !ABOUT.test(t))}); return c; };
/* 적립이나 할인 카드, 상품권의 줄. 여기에도 카드번호와 승인번호가 찍힌다. 그 이름을 적은 줄과, 그 아래에 이어진 번호 줄은 낸 카드의 것이 아니다. 이름을 다 적어 둘 수는 없어, 번호 앞에 카드 전표에 적히는 말(SLIP)이 아닌 것이 붙었으면 그것도 낸 카드가 아니다 */
const CLUB = /멤버[십쉽]|member|포인트|point|적\s*립|회\s*원|고객\s*(?:카드|번호)|CJ\s*ONE|캐시비|캐[시쉬]백|스탬프|마일리지|할\s*인|제\s*휴|보\s*너\s*스|우\s*대|상\s*품\s*권|쿠\s*폰|교\s*환\s*권|기\s*프\s*(?:트|티)/i, CLUBS = new WeakMap();
const SLIP = longest('신용카드 체크카드 현금영수증 매출전표 지출증빙 소득공제 신용승인 승인번호 카드번호 거래번호 전표번호 가맹점번호 단말기번호 유효기간 할부개월 거래일시 승인일시 거래금액 승인금액 결제금액 결제수단 결제방법 카드종류 카드사 카드명 일시불 신용 체크 직불 카드 현금 승인 거래 결제 매출 전표 번호 매입사 발급사 단말기 가맹점 고객용 유효 기간 할부 개월 금액 일시 일자 시간 원 구매 사용 정보 내역 IC 신한 삼성 현대 롯데 국민 비씨 하나 외환 우리 농협 씨티 카카오뱅크 토스뱅크 케이뱅크 KB BC NH IBK TID CATID VISA MASTER 정상 완료 국세청 전체 식별번호 확인번호 원');
const strange = text => { const m = tight(text).match(/^(.*?)(?:카드번호|승인번?호|승인n[o0](?![a-z]))/i); return !!m && left(m[1].replace(/\([^)]*\)/g, ''), SLIP).length > 1; };
function clubsOf(rows) {
  let out = CLUBS.get(rows); if (out) return out; CLUBS.set(rows, out = new Set()); let on = false;
  for (const [i, {text}] of rows.entries()) {
    const card = CARDS.test(text) || /신용|체크|일시불|매입사/.test(tight(text));
    if ((CLUB.test(text) || strange(text)) && !card) { out.add(i); on = /번\s*호/.test(text) || !/\d/.test(text); } else if (on && !card && /(?:카드|승\s*인|거래)\s*번\s*호|잔여|누적|가용|예정/.test(text)) out.add(i); else on = false;
  }
  return out;
}
/* 카드사의 행사를 알리는 줄. 「신한카드 5% 청구할인 행사」 */
const PROMO = /행사|이벤트|청구\s*할인|하시면|이용\s*시|\d\s*%|무이자(?!.*\d[,.]\d{3})/;
/* 마트는 쓰지 않은 것도 「신용카드 0」이라고 적는다 */
const UNUSED = /카드(?:\s*(?:결제|지불|승인|사용|매출))?(?:\s*금?\s*액)?\s*[:\s]\s*0\s*원?(?![\d,.가-힣])/;
/* 세금계산서와 계산서의 서식에만 모여 있는 이름표. 홈택스에서 뽑은 종이는 「공급받는자」가 세로로 서 있어 읽히지 않는다. 셋이 넘게 있으면 그 서식이다. 비고에 카드 이름이 적혀 있어도 카드 전표가 아니다 */
const FORM = ['작성일자', '작성년월일', '수정사유', '외상미수금', '종사업장', '법인명', '공급가액', '합계금액', '공급받는자'];
/* 그 종이의 제목 줄에 적히는 말. 거래명세서에는 「세금계산서 별도 발행」이, 카드 전표에는 「세금계산서 대용」이 적힌다. 제목에 다른 말이 섞였으면 제목이 아니다 */
const TITLE = longest('전자세금계산서 세금계산서 계산서 전자 수정 영세율 위수탁 공급받는자 공급자 보관용 보관 승인번호 일련번호 책번호 관리번호 번호 권 호 용 청구 영수'), OTHER_USE = /별도|발행|발급|예정|월말|익월|대용|대체|겸용|요청|신청|문의|조건|불가|않|안내/;
/* 「세금계산서  무」, 「세금계산서 12/31」은 제목이 아니라 끊었는지를 적는 칸이다 */
const slotted = t => { const v = bareOf(t.match(/계\s*산\s*서(.*)$/)?.[1] || ''); return NONE.test(v) || YES.test(v) || /^(?:yes|\d{1,2}[-/]\d{1,2}|\d+(?:건|매|장|부))$/i.test(v); };
/* 제목 칸에 제목의 말과 번호 말고 남는 것이 있는가. 「세금계산서 ○」, 「세금계산서 후」. 스물네 자리 승인번호가 나란히 적혔으면 그 옆말이 잘못 읽혔어도 제목이 맞다 */
const tailed = t => { if ((t.match(/\d/g) || []).length > 15) return false; const v = TITLE.reduce((s, w) => s.replaceAll(w, ' '), bareOf(t)).replace(/번호|[권호]/.test(t) && /\d/.test(t) ? /[\s\d-]/g : /\s/g, ''); return !!v && !TITLE.some(w => w.length > 2 && alike(v, w) > .7); };
const PAPERS = longest('거래명세서 거래명세표 거래명세 납품서 견적서 청구서 인수증 발주서 주문서 신용카드매출전표 카드매출전표 매출전표 간이영수증 영수증 공급받는자 공급자 고객용 가맹점용 매장용 보관용 보관 신용카드 신용 카드 간이 용 현금');
const PAPER = /거\s*래\s*명\s*세|납\s*품\s*서|견\s*적\s*서|청\s*구\s*서|인\s*수\s*증|발\s*주\s*서|주\s*문\s*서|매\s*출\s*전\s*표|영\s*수\s*증/;
/* 현금이나 계좌이체로 냈다는 말만 적힌 줄. 「현금결제」, 「결제: 현금」, 「계좌이체  50,000」 */
const HAND = /현\s*금(?!\s*영)|계\s*좌\s*이\s*체|무\s*통\s*장/, BYWAY = longest('결제수단 결제방법 결제방식 결제구분 매출구분 거래구분 지불수단 지불방법 납부방법 계좌이체 무통장입금 무통장 입금 이체 현금 결제 지불 납부 수납 매출 거래 판매 수단 방법 방식 구분 종류 유형 형태 금액 완료 원');
const WAY = /(?:결\s*제|지\s*불|납\s*부|수\s*납)\s*(?:수\s*단|방\s*법|방\s*식|구\s*분|종\s*류|유\s*형)/;
/* 아직 사지 않은 종이. 산 것인지 여쭌다 */
const QUOTE = /견\s*적\s*서|발\s*주\s*서|주\s*문\s*서|청\s*구\s*서/;
/* 카드나 현금영수증으로 냈을지 모르는 낌새. 하나라도 있으면 간이영수증이라고 확실히 말하지 않는다 */
const SIGN = /[카가]드|승\s*인|현금\s*영수증|일시불|할부(?!\s*(?:개월\s*)?:?\s*0)|card|debit|credit|approv|매입사|(?<![가-힣])(?:신용|체크)(?=\s*(?:결제|승인|구매)?\s*[:\d₩])/i;
/* → {pay, doubt: 근거가 하나뿐이거나 서로 어긋나 여쭐 것인가, bare: 무엇으로 냈는지 적힌 말이 하나도 없는가} */
function payIn(rows, list = moneyOf(rows)) {
  // 낱말은 칸마다 찾는다. 줄로 이어 찾으면 「보관용)」과 「승인번호」가 만나 「신용승인」처럼 보인다. 한두 글자씩 벌어져 칸이 갈린 줄만 이어서 본다
  const clubs = clubsOf(rows), said = rows.filter((r, i) => !about(r.text) && !UNUSED.test(r.text) && !clubs.has(i) && !PROMO.test(r.text)), page = rows.map(r => tight(r.text)).join('\n'), text = said.map(r => tight(r.text)).join('\n'), cellsOf = l => l.flatMap(r => (r.cells.every(c => letters(c.text).length < 3) ? [r.text] : r.cells.map(c => c.text))), cells = cellsOf(said), near = (...words) => cells.some(t => words.some(w => spot(t, w)));
  // 현금영수증이라고 이름을 단 종이인가. 카드 전표에 함께 적힌 「현금영수증 1544-0000」은 아니다
  const {proof, home, hint} = cashOf(rows), named = rows.some(r => slipOf(r.text, '현금영수증') || /^[^가-힣\d]*현금승인/.test(tight(r.text))), cash = proof || home || named, coded = said.some(r => /승\s*인|식\s*별|확인\s*번호|approv/i.test(r.text));
  // 카드로 냈다는 말, 카드 이름, 카드번호, 승인번호. 현금영수증도 매출전표라고 하고 카드번호와 승인번호를 적는다. 키오스크는 「카드 9,900」과 승인번호만 적기도 한다
  const word = near('신용승인', '신용구매', '카드종류', '카드매출') ? 2 : /일시불|IC승인|체크승인|신용카드|체크카드|삼성페이|credit/i.test(text) || (!cash && (cells.some(t => spot(t, '매출전표') && !/현\s*금/.test(t)) || (/^(?:.*[^가-힣\n])?[카가]드(?:결제|지불|승인|사용)?(?:금액)?[:(]?\d[\d,]{2,}/m.test(text) && /승인|approv/i.test(text)))) ? 1.5 : 0, name = said.some(r => CARDS.test(r.text) || ABROAD.test(r.text)) || near('매입사') ? 1.5 : 0, no = near('카드번호') ? 1.5 : said.some(r => HIDDEN.test(r.text)) ? 1 : 0;
  // 카드 전표에도 세금계산서를 말하는 안내가 적힌다. 그 이름만 적힌 줄이 있어야 제목이다
  const form = FORM.filter(w => near(w)).length > 2, both = /공급받는자/.test(page), title = tax => rows.findIndex(r => !OTHER_USE.test(tight(r.text)) && !slotted(r.text) && cellsOf([r]).some(t => spot(t, tax ? '세금계산서' : '계산서') && (tax || !spot(t, '세금계산서')) && left(t, TITLE).length < 2)), body = rows.findIndex(r => /등\s*록\s*번\s*호|상\s*호|성\s*명|작\s*성/.test(r.text)), low = i => (body >= 0 && i > body) || left(rows[i].text, TITLE).length > 1 || /[□☐■☑]/.test(rows[i].text) || tailed(rows[i].text) || rows.slice(0, i).some(r => /[서증표장]$/.test(letters(r.text)) && letters(r.text).length < 12 && left(r.text, TITLE).length > 1), other = rows.some(r => PAPER.test(r.text) && left(r.text, PAPERS).length < 2), full = form || (both && /공급가액/.test(page) && word + name + no < 2);
  // 거래명세서나 출고증의 비고에도 「세금계산서」라고만 적는다. 제목은 그 말만으로 맨 위에 선다. 다른 자리에 있거나 그 위에 다른 서식의 이름이 섰으면 여쭌다
  const bill = full ? title(true) : -1, note = form || both ? title(false) : -1; if (bill >= 0) return {pay: 'bill', doubt: other || low(bill)};
  if (note >= 0) return {pay: 'note', doubt: other || low(note)};
  // 현금으로 냈다고 적혔는데 카드로 낸 금액은 없는가. 제목이나 카드사 안내 한 줄로 카드 전표라고 하지 않는다. 「받은금액」은 카드로 낸 영수증에도 적힌다
  const some = re => rows.some(r => re.test(r.text) && moneyIn({text: r.text}).some(m => m.v > 0)), change = list.some(m => m.off === 'cash' && m.v > 0) || some(/거\s*스\s*름|잔\s*돈/), carded = list.some(m => m.carded && m.split && m.v > 0), byCash = change && !carded, stated = rows.some(r => { if (!HAND.test(r.text) || left(r.text, BYWAY).length > 1) return false; const l = moneyIn({text: r.text}); return !l.length || (!carded && l.some(m => m.v > 0)); });
  if (cash) {
    if (word && name) return {pay: 'card', doubt: true};
    // 「영수증(지출증빙용)」이라고만 적히고 현금영수증이라는 말도 번호도 없으면 끊은 것인지 모른다
    if (proof && !named && !coded) return {pay: 'plain', doubt: true};
    // 둘 다 적혔거나 어느 쪽인지 적혀 있지 않으면 부가세를 빼지 않는 쪽으로 두고 여쭌다. 휴대폰 번호로 끊은 것은 개인의 것이다
    return proof && !home ? {pay: 'proof', doubt: !!(word || name) || rows.some((r, i) => { const m = r.text.match(MOBILE); return !!m && !ABOUT.test(r.text) && (m[0].includes('*') || i > rows.findIndex(x => slipOf(x.text, '현금영수증', '지출증빙', '사업자지출')) || /식별|확인|거래자|고객|발급/.test(r.text)); })} : {pay: 'home', doubt: !home || proof || hint || !!(word || name || no)};
  }
  // 카드번호와 승인번호만으로는 모른다. 적립 카드에도 둘 다 있다. 카드라는 말이나 카드사의 이름이 함께 있어야 한다
  if (word + name + no >= 1.5) return {pay: 'card', doubt: byCash || stated || !(word + name) || [word, name, no, near('승인번호') || /approv/i.test(text)].filter(Boolean).length < 2};
  // 서식은 세금계산서인데 제목을 못 읽었거나, 다른 것으로 냈을 낌새가 있으면 여쭌다. 적립 카드의 번호가 찍혔으면 낸 카드의 것일 수도 있어, 현금을 받았다는 말이 있어야 안다
  if (hint || (form && !other) || rows.some(r => QUOTE.test(r.text) && left(r.text, PAPERS).length < 2)) return {pay: 'plain', doubt: true};
  const given = change || some(/(?:받\s*은|내\s*신)\s*(?:금\s*액|돈)/), most = list.filter(m => m.kind === 'all' && m.weight > 1 && m.v > 0).sort((a, b) => b.weight - a.weight || b.v - a.v)[0], plain = rows.filter((r, i) => !clubs.has(i) && !about(r.text) && !PROMO.test(r.text));
  if (plain.some(r => /승\s*인|현금\s*영수증|approv/i.test(r.text))) return {pay: 'plain', doubt: true};
  // 합계를 모두 현금으로 받았거나 거스른 돈이 적혔으면 카드 이름이 적혔어도 현금으로 낸 것이다. 그 말이 없으면 합계와 같은 금액에 붙은 모르는 말(「티머니  50,000」)이나 현금이 아닌 결제수단, 현금으로 일부만 낸 것도 여쭌다
  const settled = byCash && (some(/거\s*스\s*름|잔\s*돈/) || list.some(m => m.off === 'cash' && !!most && m.v >= most.v));
  // 무엇으로 냈는지 적혀 있지 않은 것도 여쭌다. 이름을 모르는 간편결제나 「앱에서 결제완료」일 수 있다. 손으로 쓰는 간이영수증은 그 제목이 근거다
  const hand = rows.some(r => /간\s*이\s*영\s*수\s*증|영\s*수\s*증\s*\(?\s*공\s*급|정\s*히\s*영\s*수|영\s*수\s*\(?\s*청\s*구/.test(r.text));
  return {pay: 'plain', bare: !(settled || stated || hand), doubt: !settled && (list.some(m => m.off === 'cash' && m.v > 0 && !!most && m.v < most.v) || plain.some(r => SIGN.test(r.text) || EASY.test(r.text) || ABROAD.test(r.text) || HIDDEN.test(r.text) || CARDS.test(r.text) || LONE.test(r.text) || (WAY.test(r.text) && !HAND.test(r.text)))
    || (!given && ([...clubs].some(i => HIDDEN.test(rows[i].text) || /번\s*호|승\s*인/.test(rows[i].text)) || (!!most && list.some(m => Math.abs(m.v) === most.v && m.row > most.row && (m.off === 'use' || (!m.kind && m.split && !m.aside && letters(rows[m.row].text).length > 1)))))))};
}
const payOf = rows => payIn(rows).pay;
/* PAST: 돌려받은 자취. 「승인이 취소되어 3일 이내 환급됩니다」, 「환불금액 50,000원은 영업일 기준 3일 소요」처럼 안내하는 말이 섞였어도 여쭌다.
   결제를 물린 전표인가. 금액을 양수로 적는 단말기도 있어 「거래구분: 취소」와 「원승인번호」까지 본다. 산 영수증에도 「결제 취소는 7일 이내」 같은 안내와 「취소금액 0원」 같은 빈 칸이 늘 적힌다. 셋으로 가른다: 1 물렸다, 0 안내이거나 빈 칸이다, -1 모르니 여쭌다 */
const BACK = /(?:신용|승인|결제|매출|카드|현금|거래|구매|부분|일부|전체|전액)\s*취소|취소\s*(?:승인|전표|매출|거래|영수증|일시|일자|날짜|시간|시각|금액|등록)|(?:반\s*품|환\s*불)\s*(?:영수증|전표|승인|매출|금액|일시|일자|시각)|\[\s*(?:반품|취소|환불)\s*\]|(?:거래|승인|전표|매출|판매|결제)\s*(?:구분|종류|유형|형태|상태)\s*[:.]?\s*(?:[가-힣]{0,4}\s*)?(?:취소|반품|환불)|(?<![가-힣\d,]\s{0,3})원\s*(?:승인|거래)\s*(?:번호|일)/, ORIGIN = /(?:(?<![가-힣\d,]\s{0,3})원|최\s*초|당\s*초)\s*(?:(?:거\s*래|승\s*인|매\s*출|결\s*제|판\s*매|전\s*표|영\s*수\s*증)\s*(?:승\s*인\s*)?(?:번\s*호|일|날\s*짜)|거\s*래(?=\s*[:.]?\s*\d))/;
const DONE = /(?:취소|반품|환불)\s*(?:이|가|은|는)?\s*(?:정상(?:\s*적으로)?\s*)?(?:처리\s*)?(?:가|이)?\s*(?:(?:되\s*었|됐|되셨|하였|했|하셨|해\s*드렸|받으셨|받았)(?=습|음|다(?!면)|어요|[^가-힣]|$)|완\s*료(?=\s*(?:$|[^가-힣\s]|(?:되\s*었|됐|하였|했)(?=습|음|다(?!면)|어요)|입니다)))/, PAST = /(?:취\s*소|반\s*품|환\s*불|환\s*급)\s*(?:이|가|은|는)?\s*(?:접\s*수\s*)?(?:되어(?!야|도)|돼(?!야|도|지)|(?:되\s*었|됐)(?=습|음|다(?!면)|어요))|(?:취\s*소|반\s*품|환\s*불|환\s*급)\s*(?:된\s*)?(?:금\s*액|총\s*액|합\s*계)?\s*[:.]?\s*-?\s*₩?\s?\d{1,3}(?:[,.]\d{3})+|(?:취\s*소|반\s*품|환\s*불)\s*(?:사\s*유|(?:방\s*법|수\s*단)\s*[:.]?\s*(?:신\s*용|체\s*크|카\s*드|현\s*금|계\s*좌|포\s*인\s*트))/, ENGLISH = /(?<![a-z])(?:void(?:ed)?|refund(?:ed)?|return(?:ed|s)?|cancel(?:l?ed|lation)?)(?![a-z])/i, RULES = /policy|within|days|no\s+(?:\w+\s+)?(?:refund|return)|only|exchange|without|with\s|please|must|not(?![a-z])|final/i, GIVEN = /^[^가-힣a-z]*반\s*환\s*(?:금\s*액?|총?\s*액|합\s*계|영\s*수\s*증|전\s*표|처\s*리|완\s*료)*[^가-힣a-z]*$/i;
const GUIDE = /(?:취소|환불|반품|교환)\s*(?:시(?![간각])|는|은|를|을|및|등(?!록)|가능|불가|기간|기한|규정|안내|문의|요청(?!\s*(?:일|완료))|신청(?!\s*(?:일|완료))|방법|처리\s*(?:는|를|가\s*(?!완료|되었|됐)|기간|방법|안|불|시)|하)|이내|지참|필참|소지|주세요|하세요|바랍니다|부탁|문의|경우|절대|안\s*됩|않|까지|영업일|수수료|소요|당일\s*(?:만|에|한|내|중)|정책|약관|마감|한함|한하|따름|따라|별도|고객\s*센터|상담/;
/* 칸의 이름만 있고 값이 없는 줄과, 값이 없다고 적힌 줄. 「취소일시  -」, 「승인취소여부  N」, 「취소거래  0건」 */
const FIELD = /(?:(?:취\s*소|반\s*품|환\s*불)\s*(?:승인\s*)?(?:거래\s*)?(?:일시|일자|날짜|시간|시각|번호|금액|요청일|신청일|일)|(?:(?<![가-힣])원|최\s*초|당\s*초)\s*(?:승인|거래|매출|결제|판매|전표|영수증)\s*(?:승인\s*)?(?:번호|일시|일자|일))\s*[:.]?\s*$/, BLANK = /(?:취\s*소|반\s*품|환\s*불|(?:(?<![가-힣])원|최\s*초|당\s*초)\s*(?:승인|거래|매출|결제|판매|전표|영수증))[^\d]*?[\s:](?:0\s*(?:원|건|회|개)?|-+|N|NO|없음|해당\s*없음)\s*$/i;
/* 셀프 주유소는 먼저 크게 잡아 둔 승인을 취소하고 넣은 만큼만 다시 승인한다. 돌려받은 것이 아니다. 「선결제 취소」는 미리 낸 돈을 정말 돌려받은 것일 수도 있어 여쭌다 */
const HELD = /(?<![가-힣])(?:선|가)\s*승인/, EARLY = /(?<![가-힣])선\s*결제/, WHERE = /문의|안내|센터|전화|\d{3,4}-\d{4}/;
/* 그 말만 적혀 있을 때만 물린 것이다. 「서명 없는 전표는 무효」 같은 안내에도 적힌다. 바꾼 것과, 물려 달라고 하신 것은 어떻게 됐는지 모른다 */
const VOIDED = /무\s*효|철\s*회|환\s*급(?:\s*금(?!\s*액))?|환\s*출/, ASKED = /교\s*환|(?:취\s*소|반\s*품|환\s*불)\s*(?:요\s*청|신\s*청|접\s*수|(?:해|하여)\s*드(?:립니다|림))/, only = (t, re) => re.test(t) && !left(t.replace(every(re), ' '), UNDONE);
/* 꺾쇠 안에서 물렸다는 말이 아닌 것. 「[무료반품] 종이컵」, 「[반품주소]」, 「[환불계좌]」 */
const ADS = /무\s*료|주\s*소|계\s*좌|비|선|배\s*송|출\s*고|택\s*배/, SHOPTEL = /(?<![a-z])(?:tel|fax|t)\s*[.:]?\s*0\d{1,2}\s?[-)]\s?\d{3,4}\s?-\s?\d{4}(?!\d)/gi, ASK = new RegExp(`(?:전\\s*화)?\\s*[.:]?\\s*${CALL.source}`, 'g');
/* g: 이 영수증의 합계와 낸 돈. 물린 금액이 이것과 다르면 일부만 물렸거나 바꾼 물건이 섞인 것이다 */
function backOf(row, next, g) {
  // 「- 취소 -」처럼 앞뒤를 꾸민 줄은 꾸밈을 뗀다. 「취소금액 -」의 줄표는 값이 없다는 말이라 앞에도 있을 때만 뗀다
  const whole = (/^[*=~#<>|-]/.test(row.text) ? row.text.replace(/^[\s*=~#<>|-]+/, '').replace(/[\s*=~#<>|-]+$/, '') : row.text).replace(/\([^)]*\)/g, s => (WHERE.test(s) ? ' ' : s)), sign = whole.match(/\[([^\]]*(?:취\s*소|반\s*품|환\s*불)[^\]]*)\]/)?.[1], extra = sign ? left(sign, UNDONE) : '', t = extra && ADS.test(extra) ? whole.replace(/\[[^\]]*\]/g, ' ') : whole, english = ENGLISH.test(t);
  if (only(t, ASKED)) return -1;
  if (HELD.test(t) || !(/취\s*소|반\s*품|환\s*불/.test(t) || english || GIVEN.test(t) || BACK.test(t) || ORIGIN.test(t) || only(t, VOIDED)) || BLANK.test(t)) return 0;
  const sums = moneyIn({text: t}).filter(m => m.split || !m.v).map(m => Math.abs(m.v)), other = sums.length > 0 && !sums.some(v => g.includes(v)), told = other || EARLY.test(t) ? -1 : 1;
  if (sums.length && sums.every(v => !v)) return 0;
  if (GIVEN.test(t) || only(t, VOIDED)) return other ? 0 : told;
  if (english && !/취\s*소|반\s*품|환\s*불/.test(t)) return RULES.test(t) ? 0 : letters(t.replace(every(ENGLISH, 'gi'), '').replace(/거래|승인|결제|구분|유형|종류|상태|금액|transaction|receipt|slip|type|amount|total|sales?|credit|card/gi, '')).length < 2 ? told : -1;
  if (sign && t === whole) return extra ? -1 : told;
  if (DONE.test(t)) return /행사|이벤트/.test(t) ? -1 : told;
  // 괄호 안의 말과 가게의 전화를 떼고, 아는 말만 남았으면 그 말 그대로다. 「신용승인취소  TEL 031-000-5678」, 「취소금액  50,000 (3일 이내 입금)」. 「카드취소  1588-0000」은 취소를 묻는 곳일 수도 있다
  const core = t.replace(/\([^)]*\)/g, ' ').replace(SHOPTEL, ' '), unfilled = FIELD.test(core) && !/\d{4}/.test(core), call = CALL.test(core);
  if (!unfilled && BACK.test(core) && !left(core.replace(ASK, ' '), UNDONE)) return call ? -1 : told;
  if (GUIDE.test(t) || call) return PAST.test(t) ? -1 : 0;
  // 값이 아랫줄에 서는 표도 있다. 칸의 이름만 있고 값을 못 찾았으면 비어 있는 것인지 못 읽은 것인지 모른다
  if (FIELD.test(t) && !/\d{4}/.test(t)) return next && (next.text.match(every(DATE)) || []).length >= row.cells.filter(c => /일\s*시|일\s*자|날\s*짜|시\s*각|거래일|승인일/.test(c.text)).length && /\d{4}/.test(next.text) && row.cells.length > 1 ? told : -1;
  if (BACK.test(t)) return left(t, UNDONE).length < 3 ? told : -1;
  // 「취소 요청일  2026-12-08」, 「환불 요청 완료」는 안내가 아니다. 물렸는지는 모른다
  return ABOUT.test(t) && !PAST.test(t) && !/(?:취소|반품|환불)\s*(?:요청|신청|접수)\s*(?:일|완료)/.test(t) ? 0 : -1;
}
const UNDONE = longest('신용승인 승인취소 매출전표 신용카드 체크카드 원승인번호 원거래일자 원거래일시 원거래번호 원거래일 거래구분 승인구분 전표종류 거래유형 거래종류 거래상태 결제상태 승인번호 고객용 가맹점용 매장용 보관용 영수증 전표 취소 반품 환불 부분 일부 전체 전액 정상 처리 완료 승인 신용 결제 매출 카드 현금 거래 구매 일시 일자 날짜 시간 시각 금액 번호 구분 종류 유형 형태 상태 등록 요청 일 원 합계 신한 삼성 현대 롯데 국민 비씨 하나 외환 우리 농협 씨티 일시불 체크 오전 오후 년 월 용');
/* 파는 이가 간이과세자나 면세사업자라고 적었는가. 셋을 다 적은 빈 서식은 아니다 */
function sellerOf(rows) {
  const t = rows.map(r => r.text.replace(/\s/g, '')).join('\n'), simple = /간이과세/.test(t), free = /면세사업자/.test(t);
  return simple && !free && !/일반과세/.test(t) ? 'simple' : free && !simple && !/일반과세/.test(t) ? 'free' : '';
}

/* 식당이나 카페의 영수증인가. 이름만으로는 국숫집인지 모른다. 물건 이름에도 「테이블」이 있어 금액이 없는 줄만 본다 */
const EAT = /테이블\s*(?:번호|명)?\s*[:.]?\s*[A-Z]?-?\d{1,3}(?![\dcm*x])|^[\s*[\]().-]*(?:메\s?뉴(?:\s?명)?|객\s?수)(?=\s|$)|음식점|(?:업\s?태|종\s?목|업\s?종).*(?:음식|한식|중식|일식|분식|커피|카페|주점|제과)/i;
const eats = rows => rows.some(r => EAT.test(r.text) && !/\d[,.]\s?\d{3}/.test(r.text));

/* ── 견주기 ── */
/* 여러 번 읽은 것에서 가장 믿을 값. pick: 후보 → 열쇠, weight가 큰 것과 거듭 나온 것이 이긴다. n: 그 값이 나온 읽기의 수 */
function vote(looks, keyOf) {
  const m = new Map();
  looks.forEach((list, i) => { const seen = new Map(); for (const x of list) { const k = keyOf(x); if (k && (!seen.has(k) || x.weight > seen.get(k).weight)) seen.set(k, x); } for (const [k, x] of seen) { const v = m.get(k) || {key: k, x, score: 0, n: 0, at: i}; v.score += x.weight; v.n++; if (x.weight > v.x.weight) v.x = x; m.set(k, v); } });
  return [...m.values()].sort((a, b) => b.score - a.score || b.n - a.n || a.at - b.at);
}
/* 합계, 부가세, 면세, 공급가액이 서로 맞는 짝을 찾는다. 이름표를 못 읽은 금액도 셈이 맞으면 그 값으로 본다 */
function balance(looks) {
  const seen = new Map();
  looks.forEach((list, i) => { for (const m of list) { const v = Math.abs(m.v), x = seen.get(v) || {v, rows: new Set(), looks: new Set(), of: {}, off: new Set(), split: false, big: 0, fixed: true}; x.rows.add(m.row); x.looks.add(i); if (m.off) x.off.add(m.off); x.split ||= m.split; if (m.kind) x.of[m.kind] = (x.of[m.kind] || 0) + m.weight; x.big = Math.max(x.big, m.big); x.fixed &&= m.fixed; x.vague ||= !!m.vague; x.plain ||= m.plain && m.kind === 'all'; seen.set(v, x); } });
  const all = [...seen.values()], n = looks.length || 1, per = (x, kind) => (x.of[kind] || 0) / n, often = x => x.looks.size * 2 >= n, told = (x, at = 1) => per(x, 'all') >= at && often(x), zero = seen.has(0) && per(seen.get(0), 'vat') > 0;
  // 합계 후보의 무게: 이름표, 거듭 나온 줄, 큰 글자. 거스름돈과 받은 돈은 뺀다
  const base = x => per(x, 'all') + Math.min(2, looks.reduce((a, l) => Math.max(a, l.filter(m => Math.abs(m.v) === x.v && m.kind !== 'skip').length), 0) * .6) + (x.big > 1.15 ? .8 : 0) + (x.fixed ? -1 : 0) - per(x, 'skip') * .8 - (per(x, 'vat') + per(x, 'net') + per(x, 'tip')) * .5 - (x.v < 100 ? 3 : 0);
  const totals = all.filter(x => x.v > 0).map(x => [base(x), x]).sort((a, b) => b[0] - a[0] || b[1].v - a[1].v).slice(0, 10), nets = all.filter(x => per(x, 'net') > 0 && x.v > 0), frees = all.filter(x => per(x, 'free') > 0), tips = all.filter(x => per(x, 'tip') > 0 && x.v > 0), adds = all.filter(x => per(x, 'add') > 0 && x.v > 0);
  const labeled = all.some(u => u.v >= 100 && told(u, 2)); let best = null;
  for (const [score, t] of totals) for (const f of [null, ...frees]) for (const tip of [null, ...tips]) {
    const free = f?.v || 0, more = tip?.v || 0, taxed = t.v - free - more; if (taxed < 0 || (f && !free)) continue;
    // 이름표를 못 읽은 금액은 공급가액과 더해 합계가 될 때만 부가세로 본다. 물건값이나 거스름돈이 우연히 합계의 11분의 1일 때가 있다. 부가세가 0원이라고 적혔으면 짐작하지 않는다
    for (const x of [null, ...all.filter(x => x.v > 0 && x.v < t.v && (per(x, 'vat') > 0 || (!zero && taxNear(x.v, taxed) && !Object.keys(x.of).length && nets.some(s => s.v + x.v === taxed))))]) {
      const vat = x?.v ?? 0, fits = !!x && taxNear(vat, taxed), whole = nets.some(s => s.v + vat === taxed || (!x && s.v === taxed));
      // 다 면세인 영수증: 면세 금액이 합계와 같고 부가세가 없다. 합계라고 적힌 금액이 따로 있으면 면세 금액은 그 일부다
      const free0 = !x && taxed === 0 && free > 0 && (per(t, 'all') > 0 || !labeled), got = score + (fits ? 2.4 : 0) + (whole && x ? 2.4 : 0) + (free0 ? 2.4 : 0) + (x ? per(x, 'vat') * .8 : 0) + (f ? per(f, 'free') * .4 : 0) - (x && !fits ? 1.6 : 0) - (f && !free0 && !(fits || whole) ? 1.5 : 0) - (tip && !(fits && whole) ? 1 : 0) - (labeled && !per(t, 'all') ? 3 : 0);
      if (!best || got > best.got + 1e-9) best = {got, t, x, f, vat, free, more, fits, whole: whole && !!x, free0};
    }
  }
  if (!best) return null;
  // 부가세와 공급가액이 없어 견줄 것이 없는 영수증에 면세 금액이 하나 적혔으면 그대로 채우고 여쭌다
  if (!best.x && !best.f && !nets.length && frees.length === 1 && frees[0].v < best.t.v) best.free = frees[0].v;
  const {t, x: tax} = best, said = all.some(x => per(x, 'vat') > 0);
  /* 한 번 읽은 것을 위에서 아래로 따라가며, 낸 돈까지 가는 길을 모두 아는지 본다. 합계 다음에 다른 합계가 서면 그 사이에서 깎거나 더한 돈(steps)이 꼭 그 차이여야 하고, 마지막에 선 것이 낸 돈이다.
     「카드 45,000  현금 5,000」처럼 뺀 돈이 뒤에 적히기도 한다(owe). 부가세를 더하기 전의 금액과, 다 낸 뒤에 다시 적은 깎기 전의 금액은 길에서 벗어난 것이 아니다. 그 금액이 스스로 부가세와 맞으면(taxed) 더하기 전의 금액이 아니라, 깎은 돈이 마침 부가세만 한 것이다. 배송비나 봉사료를 더하기 전의 금액은 그 뒤에 더한 돈이나 합계가 다시 서야 안다(dip). 합계 아래에 뺀 돈이나 더한 돈이 적혔는데 그 뒤에 낸 돈이 없으면, 합계를 다 냈다는 줄이 있을 때만 안다.
     이름표를 못 읽은 금액은 합계가 나온 뒤의 것만 본다. 그 앞은 물건값이다. 앞에 적힌 배송비와 금액이 같아도 모르는 말이 붙었으면(called) 모르는 금액이다. 합계 아래에 합계나 낸 돈이 0원으로 다시 서면(nil) 포인트나 예약금으로 다 낸 것이다. 「받을 금액  0」은 다 받았다는 말이라 괜찮다. 현금이나 카드로 그 합계를 냈다는 줄(cover)이 없으면 여쭌다. 포인트만으로 다 낸 것도 쓴 돈이 아니라 여쭌다. 여러 번 읽은 것 가운데 한 번만 한 글자 다르게 나온 금액과, 「175,800」에서 쉼표 앞만 읽힌 「175」는 잘못 읽은 것이다 → {ok, end: 마지막에 선 금액, used: 그 길에서 포인트나 상품권, 현금으로 낸 돈, more: 배송비처럼 더한 것이 있는가} */
  const sums = l => new Set(l.slice(0, 6).reduce((a, s) => [...a, ...a.map(v => v + s.v)], [0])), over = sums(all.filter(s => s !== t && s.off.size && s.v > 0)), taxes = all.filter(x => per(x, 'vat') > 0 && x.v > 0), extra = sums([...frees, ...tips, ...adds].filter(x => x.v > 0)), duty = sums([...taxes, ...frees].filter(x => x.v > 0)), untax = sums(frees.filter(x => x.v > 0)), under = sums([...taxes, ...frees, ...tips, ...adds].filter(x => x.v > 0));
  const taxed = v => taxes.some(x => [...extra].some(f => v > f && (taxNear(x.v, v - f) || nets.some(s => s.v + x.v === v - f)))), before = (v, d) => (untax.has(d) || (duty.has(d) && !taxed(v)) ? 1 : extra.has(d) || (under.has(d) && !taxed(v)) ? -1 : 0), after = (v, d) => extra.has(d) || (under.has(d) && taxed(v));
  const beside = (a, b) => a.length === b.length && [...a].filter((c, i) => c !== b[i]).length === 1, slip = v => { const u = seen.get(v); return (u.looks.size === 1 && all.some(x => x.looks.size > 2 && Object.keys(x.of).length && beside(String(v), String(x.v)))) || (v > 99 && !u.split && all.some(x => x.split && Math.floor(x.v / 1000) === v)); };
  const reach = (steps, d) => steps.slice(0, 7).reduce((a, s) => [...a, ...a.map(l => [...l, s])], [[]]).find(l => sum(l, s => s.v) === d);
  const trace = l => {
    const named = l.some(m => Math.abs(m.v) === t.v && m.kind === 'all'); let end = 0, paid = false, card = false, on = false, owe = 0, dip = 0, ok = true, steps = [], gone = [], odd = false, last = 0, zero = false, cover = false; const spend = got => { gone.push(...got); steps = steps.filter(s => !got.includes(s)); };
    for (const m of l) {
      const v = Math.abs(m.v), u = seen.get(v); if (m.nil && end) zero = true; if (m.hand === 'in' && end && v >= end) cover = true; if (m.talk || !v || (v < 100 && !m.off) || slip(v)) continue;
      if (m.off === 'cash' && end && v >= end) { cover = true; if (v === end) { paid = true; odd = false; } continue; }
      if (m.off || m.kind === 'add' || m.kind === 'tip') { if (!end || (!m.off && v === end)) continue; if (!m.off && v === dip) { dip = 0; continue; } steps.push({v: m.off ? -v : v, use: !!m.off && m.off !== 'cut', saved: m.saved}); const got = owe && reach(steps, owe); if (got) { spend(got); owe = 0; } continue; }
      if (m.kind === 'all' ? m.weight > 1 || v === t.v || ((m.carded || m.paid) && (m.split || v % 10 === 0)) : !m.kind && !named && !m.aside && v === t.v) {
        const d = end ? v - end : 0, got = d ? reach(steps, d) : null; if (!d) dip = 0; if (d && !got && d < 0 && !m.carded && !m.paid && before(v, -d)) { if (before(v, -d) < 0) dip = -d; continue; } if (d > 0 && !got && card && over.has(d)) continue;
        if (d) { if (owe) ok = false; if (got) spend(got); else if (d < 0) owe = d; else if (!after(v, d)) ok = false; paid = card = cover = false; }
        end = v; last = m.row; paid ||= m.paid || m.carded; card ||= m.carded; cover ||= m.carded || (m.paid && m.weight < 2); on = true; if (paid) odd = false;
      } else if (m.kind === 'net' || m.kind === 'vat') on = true; else if (on && !m.kind && m.split && !m.aside && u !== best.x && (m.v < 0 ? !u.off.size : !Object.keys(u.of).length || (m.called && extra.has(v) && !duty.has(v))) && !l.some(c => c.hand === 'out' && v - c.v === end)) odd = true;
    }
    return {ok: ok && !owe && !dip && !odd && !(zero && (!cover || reach(steps, -end))) && (paid || !end || !UNREAD.get(l).some(i => i > last)) && !steps.some(s => Math.abs(s.v) >= 100 && (s.use ? (s.saved || Math.abs(s.v) < end) && !card : !paid)), end, used: -sum(gone.filter(s => s.use), s => s.v), more: gone.some(s => s.v > 0)};
  };
  const met = looks.filter(l => l.some(m => Math.abs(m.v) === t.v && (!m.kind || m.kind === 'all'))), ways = met.map(trace).filter(w => w.end), [road] = vote(ways.map(w => (w.ok ? [{...w, weight: 1}] : [])), w => String(w.end));
  // 합계에서 깎거나 포인트, 현금을 섞고 배송비를 더한 뒤의 금액이 낸 돈이다. 카드 내역에는 카드로 낸 금액만 있어, 합계를 그대로 적으면 두 번 센다
  const {end = t.v, used = 0, more = false} = road && road.n * 2 >= n ? road.x : {}, g = seen.get(end), less = g.v < t.v, moved = g !== t;
  // 받은 돈에서 거스른 돈을 뺀 것이 낸 돈과 다르면 어느 하나를 잘못 읽은 것이다. 한 번이라도 길을 잃었거나 다른 데서 끝났으면 이 합계가 낸 돈인지 모른다
  const short = l => { const given = l.find(m => m.hand === 'in' && m.v > 0) || l.find(m => m.off === 'cash' && m.v > t.v), change = l.find(m => m.hand === 'out' && m.v >= 0); return !!given && (change ? given.v - change.v !== g.v : given.v < g.v); }, rival = ways.some(w => !w.ok || w.end !== g.v) || met.some(short);
  // 한 번은 11,000원, 다음에는 77,000원으로 읽었으면 어느 쪽인지 모른다. 그 값을 못 본 읽기 가운데 같은 이름표에서 다른 금액을 본 것이, 본 읽기만큼 많으면 여쭌다. 다른 이름표 옆에서 본 같은 금액은 본 것으로 치지 않는다
  const torn = (v, kind) => { let same = 0, other = 0; for (const l of looks) if (l.some(m => Math.abs(m.v) === v && (m.kind === kind || (v && !m.kind)))) same++; else if (l.some(m => m.kind === kind && m.weight > 1 && (Math.abs(m.v) >= 100 || (kind === 'vat' && !m.v)))) other++; return other >= same; };
  // 부가세가 합계와 맞지 않거나, 공급가액과 부가세를 더한 것이 합계와 조금 어긋나면 셋 가운데 하나를 잘못 읽은 것이다. 글자를 숫자로 고쳐 읽기만 한 금액도 믿지 않는다
  const near = !!tax && !best.whole && nets.some(s => Math.abs(s.v + best.vat + best.free + best.more - t.v) <= t.v * .02), firm = !rival && !near && (best.fits || best.whole || !looks.some(l => TAXLESS.has(l))) && (best.whole || t.plain) && (g === t || g.plain) && !(tax && !best.fits) && !torn(g.v, 'all') && !t.fixed && !g.fixed && !t.vague && g.v >= 100;
  // 부가세가 적혀 있지 않은 합계는 둘로 견준다. 합계를 다시 적은 줄이 있거나(again), 그 앞의 물건값과 배송비를 더하고 깎은 돈을 뺀 것이 꼭 합계다(added). 여러 물건 가운데 하나의 값과 같은 것은 합계를 잘못 읽은 것일 수 있어 치지 않는다. 한 줄에 단가와 금액이 있으면 끝의 것이 물건값이다
  let again = false, added = false;
  for (const l of looks) {
    const top = Math.min(...l.filter(m => Math.abs(m.v) === t.v && m.kind === 'all').map(m => m.row)), lines = new Map();
    for (const m of l) if (m.row < top && !m.talk && Math.abs(m.v) >= 10 && !(m.v % 10 && !(t.v % 10)) && (!m.kind ? m.split : m.kind === 'add' || m.kind === 'tip' || m.off === 'cut')) lines.set(m.row, m.off ? -Math.abs(m.v) : m.v);
    again ||= l.filter(m => Math.abs(m.v) === t.v && m.kind !== 'skip' && (m.kind || m.row > top)).length > 1; added ||= top < Infinity && lines.size > 0 && sum([...lines.values()], v => v) === t.v;
  }
  // 깎은 것은 합계에서 뺀 것이 낸 돈과 꼭 맞으니 셋 다 바르게 읽은 것이다. 끝자리가 0이 아닌 합계는 드물어, 공급가액이나 물건값과 1원까지 맞을 때만 믿는다
  const sure = firm && often(t) && !(g.v % 10 && !best.whole && !added) && !used && (moved ? told(t) && told(g, more ? 2 : 1) : ((best.fits && (best.whole || per(t, 'all') >= 1)) || best.free0 || ((again || added) && per(t, 'all') >= 1)));
  // 부가세 줄이 아예 없으면 null이다. 부가세를 따로 적지 않은 영수증은 부가세를 빼 주지 않는다. 줄은 있는데 값이 셈과 맞지 않으면 여쭌다. 0원이라고 적혔어도 공급가액이 합계보다 적으면 잘못 읽은 것이다
  const vat = tax ? best.vat : best.free0 || zero ? 0 : null, sized = v => (v === t.v ? g.v : Math.floor(v * g.v / t.v)), kept = !moved || !tax || taxNear(best.vat, g.v - best.free);
  return {g: g.v, t: t.v, vat: kept || !less ? vat : sized(vat), free: less ? sized(best.free) : best.free, whole: used ? g.v + used : 0, sure: {
    g: sure, vat: tax ? sure && kept && per(tax, 'vat') > 0 && often(tax) && !tax.fixed && !torn(best.vat, 'vat') : best.free0 ? sure : zero ? !torn(0, 'vat') && (!nets.length || nets.some(s => s.v === t.v - best.free - best.more)) : !said,
    free: best.f ? sure && !less && !best.f.fixed && !torn(best.free, 'free') && (best.free0 || best.whole) : !frees.some(x => x.v > 0 && often(x))}};
}

/* 같은 가게의 이름인가. 한두 글자를 틀리게 읽은 것은 같고, 「2호점」과 「3호점」처럼 숫자가 다르면 다른 곳이다 */
const sameName = (a, b) => { const x = letters(a).toLowerCase(), y = letters(b).toLowerCase(); return a.replace(/\D/g, '') === b.replace(/\D/g, '') && !!x && !!y && (x.includes(y) || y.includes(x) || alike(x, y) >= .75); };

/* 읽은 낱말들에서 영수증 한 장을. today: 오늘 날짜. mine: 사장님의 사업자번호(지출증빙 영수증에 함께 적힌다)
   → {date, time, name, no, boss, g, vat(부가세 줄이 없으면 null), free, whole(포인트나 현금을 섞어 냈으면 영수증의 합계. g는 그 가운데 카드로 낸 금액이다), ap, card, pay, seller, back(물린 전표), own(우리 가게가 준 영수증), eat(식당이나 카페의 영수증), sure: {칸: 참거짓}, blank(아무것도 못 읽음)} */
/* 한 번 읽은 것마다 뽑아 둔 것. 앱은 확실해질 때까지 한 장을 다섯 번까지 이어 읽으며, 그때마다 앞의 것까지 함께 견준다. 뽑아 둔 것은 누구도 고치지 않는다 */
const PAGES = new WeakMap();
function pageOf(look, today) {
  const w = look.words || []; let p = PAGES.get(w); if (!p) PAGES.set(w, p = {rows: rowsOf(w)}); const {rows} = p;
  if (rows.length && p.today !== today) { const money = moneyOf(rows); Object.assign(p, {today, money, days: daysOf(rows, today), kind: payIn(rows, money), nos: numbersOf(rows), shops: shopsOf(rows), codes: approvals(rows), seller: sellerOf(rows), eat: eats(rows)}); }
  return p;
}
function readReceipt(looks, {today, mine = ''} = {}) {
  const seen = looks.map(l => pageOf(l, today)).filter(p => p.rows.length), pages = seen.map(p => p.rows), n = seen.length;
  if (!n) return {date: '', time: '', name: '', no: '', boss: '', g: 0, vat: null, free: 0, whole: 0, ap: '', card: '', pay: 'plain', seller: '', back: false, own: false, eat: false, sure: {}, blank: true};
  const text = (v, weight = 1) => ({v, weight}), key = x => x.v, first = list => list[0]?.key || '', half = x => !!x && x.n * 2 >= n;
  const days = seen.map(p => p.days), [day, day2] = vote(days, x => x.date), time = day ? first(vote(days.map(d => d.filter(x => x.date === day.key && x.time)), x => x.time)) : '';
  const amounts = seen.map(p => p.money), kinds = seen.map(p => p.kind), pay = first(vote(kinds.map(v => [text(v.pay, v.pay === 'plain' ? 1 : 1.5)]), key)) || 'plain', same = kinds.filter(v => v.pay === pay), paper = pay === 'bill' || pay === 'note';
  // 파는 쪽이 우리 번호이고 산 쪽의 번호가 따로 있으면 우리가 끊어 드린 것이다
  const found = seen.map(p => p.nos), ours = paper && !!mine && found.filter(l => sellerNo(l)?.no === mine && l.some(x => x.no !== mine)).length * 2 > n;
  const nos = vote(found.map(l => (paper ? [sellerNo(l)].filter(Boolean) : l).filter(x => x.no !== mine).map(x => ({...x, weight: (x.ok ? 4 : 1) + (x.told ? 2 : 0)}))), x => x.no), no = nos.find(x => x.x.ok);
  // 글자가 같은 이름끼리 묶어 고르고, 그 안에서 「101」과 「202」처럼 숫자가 갈리면 많은 쪽을 쓴다
  // 읽을 때마다 한두 글자씩 다르게 읽은 것은 한 이름으로 모아, 늘 똑같이 읽히는 다른 줄에 밀리지 않게 한다
  const shops = seen.map(p => p.shops), word = x => letters(x.name).toLowerCase(), names = vote(shops, word), like = x => sum(names.filter(y => y === x || sameName(x.x.name, y.x.name)), y => y.score), shop = names.map(x => [like(x), x]).sort((a, b) => b[0] - a[0] || b[1].score - a[1].score)[0]?.[1], [sign] = shop ? vote(shops.map(l => l.filter(x => word(x) === shop.key)), x => '#' + x.name.replace(/\D/g, '')) : [];
  const money = balance(amounts);
  const lines = (re, make) => vote(pages.map(p => p.filter(r => !ABOUT.test(r.text)).map(r => r.text.match(re)).filter(Boolean).map(m => text(make(m[1].replace(/\s/g, '')))).filter(x => x.v)), key);
  const seller = first(vote(seen.map(p => [text(p.seller)]), key));
  // 종류가 갈렸는가: 다른 종류로 읽은 것이 그만큼 많거나, 근거가 모자라거나, 지출증빙과 소득공제가 함께 적혔다
  const mixed = kinds.filter(v => v.pay !== pay && v.pay !== 'plain').length >= same.length || same.filter(v => v.doubt).length * 2 >= same.length || pages.some(p => { const c = cashOf(p); return c.proof && c.home; });
  // 물린 전표인가. 고른 합계가 어디서나 음수로 적혔으면 물린 것이고, 빼기나 괄호로 닫혀 있으면(shut) 여쭌다. 카드사 앱의 화면은 쓴 돈도 「-55,000원」으로 적는다. 공급가액과 부가세가 양수면 쓴 돈이고, 이름표가 없으면 모른다
  const g = money?.g || 0, known = [g, money?.t, money?.whole].filter(Boolean), minus = l => { const sums = l.filter(m => g && Math.abs(m.v) === g && m.off !== 'cut'); return !sums.length || l.some(m => (m.kind === 'net' || m.kind === 'vat') && m.v > 0 && !m.shut) ? 0 : sums.every(m => m.v < 0) ? (sums.some(m => m.kind === 'all') && !sums.every(m => m.loose) ? 1 : -1) : sums.every(m => m.shut) ? -1 : 0; };
  const backs = pages.map((p, i) => { const l = [...p.map((r, k) => backOf(r, p[k + 1], known)), minus(amounts[i])]; return l.includes(1) ? 1 : l.includes(-1) ? -1 : 0; });
  const gone = backs.filter(v => v === 1).length, back = gone * 2 > n, maybe = back ? false : gone > 0 || backs.includes(-1);
  // 닮지 않은 승인번호가 둘이면 어느 결제의 것인지 모른다. 비워 두면 날짜와 금액으로 맞춘다
  const codes = vote(seen.map(p => (pay === 'card' ? p.codes.filter(x => !x.slip) : p.codes)), key), near = (x, no) => alike(x.no || x.cut, no) >= .75;
  // 읽다 만 사업자번호가 고른 번호와 닮지 않았으면 고른 것이 다른 회사의 번호일 수 있다. 우리 번호를 모를 때 세금계산서에서 번호가 하나만 읽혔으면 우리 번호일 수 있다
  const stray = !!no && (found.filter(l => l.some(x => !x.ok && !near(x, no.key) && !(mine && near(x, mine)) && !l.some(y => y.ok && y.row === x.row) && (x.no || x.cut.length > 7 || l.some(y => y.no === no.key)))).length * 3 >= n || (paper && !mine && found.filter(l => new Set(l.filter(x => !x.none).map(x => x.no || x.cut)).size > 1).length * 2 < n));
  const got = {
    date: day?.key || '', time, name: sign?.x.name || '', no: no?.key || '', boss: first(lines(BOSS, v => NOBODY.test(v) ? '' : v)), g: money?.g || 0, vat: money ? money.vat : null, free: money?.free || 0, whole: money?.whole || 0, ap: codes.slice(1).some(x => x.score * 1.5 > codes[0].score && alike(x.key, codes[0].key) < .7) ? '' : first(codes),
    card: pay === 'card' ? first(lines(CARDS, v => v.replace(/^KB국민|^국민/i, 'KB국민').replace(/^BC$/i, '비씨').replace(/^NH농협/i, '농협') + '카드')) : '', pay, seller, back, own: ours || (!paper && pay !== 'proof' && !!mine && !no && found.some(l => l.some(x => x.no === mine)) && !found.some(l => l.some(x => !x.ok && !near(x, mine)))), eat: !paper && seen.filter(p => p.eat).length * 2 >= n,
  };
  // 글자를 또렷이 읽었는가와 그것이 가게의 이름인 줄 아는가는 다른 일이다. 또렷한데 이름인지 모르는 것(vague)은 전에 확인하신 가게인지 장부가 보고 여쭌다
  const legible = half(shop) && shop.n > 1 && sign.n * 2 > shop.n && !/[가-힣](?:[a-z|!\]]{1,2}| 0 )[가-힣]/.test(sign.x.name), unknown = !!shop && shops.filter(l => { const s = l.filter(x => word(x) === shop.key); return s.length && s.every(x => x.vague); }).length * 2 >= shop.n; got.vague = legible && unknown;
  const old = day ? (Date.parse(today) - Date.parse(day.key)) / 86400000 : 0, taxed = pay === 'card' || pay === 'proof' || pay === 'bill';
  got.sure = {
    date: half(day) && !day.x.vague && !day.x.fixed && !(day2 && day2.score > day.score * .6) && old <= 366, name: legible && !unknown,
    // 확인 숫자가 맞는 번호가 둘이면 두 가게의 영수증이 한 사진에 찍힌 것일 수 있다
    no: !!no && !stray && (no.n > 1 || n === 1 || !nos.some(x => x !== no && x.n >= no.n)) && !nos.some(x => x !== no && x.x.ok && half(x)), g: !!money?.sure.g,
    // 카드 전표나 지출증빙 영수증, 세금계산서인데 부가세 줄을 못 찾았으면 여쭌다. 그대로 두면 뺄 수 있는 부가세를 잃는다
    vat: !!money?.sure.vat && (money.vat !== null || !taxed || !!seller), free: !!money?.sure.free,
    pay: !mixed && !maybe && (pay !== 'plain' || (!kinds.some(v => v.doubt) && !same.every(v => v.bare))),
  };
  got.blank = !got.date && !got.g && !got.no;
  return got;
}

module.exports = {readReceipt, rowsOf, moneyOf, labelOf, validNo, payOf, sameName, alike, flat};
