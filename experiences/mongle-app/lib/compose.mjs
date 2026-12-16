// 미리 서울 — 한글을 낱자로 가르고 짓는다 (2026-12-15)
//
// 글자판(펠트 레터보드)과 앱 안 자판은 누른 낱자의 차례만 갖고 있고, 글자는 여기서 짓는다.
// 짓는 법은 두벌식 자판과 같다: 모음 뒤의 자음은 받침으로 붙었다가, 다음에 모음이 오면 다음 글자의 첫소리로 넘어간다.
export const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
export const JUNG = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'];
export const JONG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
const VOWEL_PAIR = { ㅗㅏ: 'ㅘ', ㅗㅐ: 'ㅙ', ㅗㅣ: 'ㅚ', ㅜㅓ: 'ㅝ', ㅜㅔ: 'ㅞ', ㅜㅣ: 'ㅟ', ㅡㅣ: 'ㅢ' };
const TAIL_PAIR = { ㄱㅅ: 'ㄳ', ㄴㅈ: 'ㄵ', ㄴㅎ: 'ㄶ', ㄹㄱ: 'ㄺ', ㄹㅁ: 'ㄻ', ㄹㅂ: 'ㄼ', ㄹㅅ: 'ㄽ', ㄹㅌ: 'ㄾ', ㄹㅍ: 'ㄿ', ㄹㅎ: 'ㅀ', ㅂㅅ: 'ㅄ' };

export const isVowel = (j) => JUNG.includes(j);
export const isConsonant = (j) => CHO.includes(j);
export const isSyllable = (ch) => ch >= '가' && ch <= '힣';

// 음절 → [첫소리, 가운뎃소리, (받침)]. 한글 음절이 아니면 그 글자 하나
export function split(ch) {
  if (!isSyllable(ch)) return [ch];
  const k = ch.charCodeAt(0) - 0xac00;
  const tail = JONG[k % 28];
  return [CHO[Math.floor(k / 588)], JUNG[Math.floor((k % 588) / 28)], ...(tail ? [tail] : [])];
}
export function join(cho, jung, jong = '') {
  const i = CHO.indexOf(cho), v = JUNG.indexOf(jung), f = JONG.indexOf(jong);
  if (i < 0 || v < 0 || f < 0) throw new RangeError(`글자가 되지 않는다: ${cho}${jung}${jong}`);
  return String.fromCharCode(0xac00 + i * 588 + v * 28 + f);
}
// 낱말 → 누를 낱자의 차례
export const keysOf = (word) => [...word].flatMap(split);

// 누른 낱자의 차례 → 지금까지 지어진 글
export function assemble(keys) {
  let out = '';
  let i = 0;
  const n = keys.length;
  while (i < n) {
    const k = keys[i];
    if (!isConsonant(k) || i + 1 >= n || !isVowel(keys[i + 1])) { out += k; i += 1; continue; }
    let jung = keys[i + 1];
    i += 2;
    while (i < n && VOWEL_PAIR[jung + keys[i]]) { jung = VOWEL_PAIR[jung + keys[i]]; i += 1; }
    let jong = '';
    const opens = (at) => at + 1 < n && isVowel(keys[at + 1]); // 다음이 모음이면 그 자음은 다음 글자의 첫소리다
    if (i < n && JONG.includes(keys[i]) && keys[i] && !opens(i)) {
      jong = keys[i]; i += 1;
      if (i < n && TAIL_PAIR[jong + keys[i]] && !opens(i)) { jong = TAIL_PAIR[jong + keys[i]]; i += 1; }
    }
    out += join(k, jung, jong);
  }
  return out;
}

// 낱말 word를 want개의 낱자까지 지었을 때의 모습. 자판과 달리, 뒤 글자의 첫소리가 앞 글자의 받침으로 붙어 보이지 않는다
export function built(word, count) {
  let left = count;
  let out = '';
  for (const ch of word) {
    if (left <= 0) break;
    const parts = split(ch);
    const take = parts.slice(0, left);
    left -= parts.length;
    out += take.length === parts.length ? ch : take.length === 2 ? join(take[0], take[1]) : take[0];
  }
  return out;
}

/* ── 자판으로 치기 ── */
const PLAIN = { ㅃ: 'ㅂ', ㅉ: 'ㅈ', ㄸ: 'ㄷ', ㄲ: 'ㄱ', ㅆ: 'ㅅ', ㅒ: 'ㅐ', ㅖ: 'ㅔ' };
const PARTS = Object.fromEntries([...Object.entries(VOWEL_PAIR), ...Object.entries(TAIL_PAIR)].map(([two, one]) => [one, [...two]]));
// ⇧을 눌러야 나오는 낱자면 그 글쇠의 본래 낱자
export const unshift = (j) => PLAIN[j] ?? null;
// 낱자 하나를 치는 글쇠의 차례: ㅘ → ㅗ ㅏ, ㄲ → ⇧ ㄲ
const strokes = (j) => (PARTS[j] ?? [j]).flatMap((k) => (PLAIN[k] ? ['⇧', k] : [k]));
const isLetter = (ch) => isSyllable(ch) || /[ㄱ-ㅣ]/.test(ch);
export const strokesOf = (word) => [...word].filter(isLetter).flatMap((ch) => split(ch).flatMap(strokes));

// 글쇠를 count번 눌렀을 때 글자마다 지어진 모습. 아직 치지 않은 글자는 빈 글. 빈칸과 문장부호는 치지 않아도 제자리에 있다
export function typedAt(word, count) {
  let left = count;
  return [...word].map((ch) => {
    if (!isLetter(ch)) return ch;
    const got = [];
    for (const j of split(ch)) {
      const need = strokes(j);
      if (left >= need.length) { got.push(j); left -= need.length; continue; }
      const part = need.slice(0, left).filter((k) => k !== '⇧'); // 겹모음의 앞 글쇠만 친 모습
      left = 0;
      if (part.length) got.push(part[0]);
      break;
    }
    if (!got.length) return '';
    if (got.length === 1) return got[0];
    return join(got[0], got[1], got[2] ?? '');
  });
}
